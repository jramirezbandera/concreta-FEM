/**
 * Fase MD2 (`docs/fem3d/madera.md` §7): las viguetas de madera de los paños unidireccionales, comprobadas
 * (CTE DB SE-M) con lo de una viga de madera (`madera/comprobar.ts`): todas las viguetas del paño, en todas
 * las estaciones de todos sus vanos y con todas las combinaciones. Un resultado por paño: de cada fila, la
 * vigueta, el vano y la combinación en que es mayor.
 *
 *  - **Los esfuerzos** son los de cada vigueta en el modelo: apoyada en los extremos de su recta y continua
 *    donde sigue en el paño de al lado (MD1-a).
 *  - **El vuelco:** el borde superior, sujeto en continuo por el tablero que lleva encima; el inferior (un
 *    vano continuo, un voladizo), con la luz.
 *  - **La carga compartida** (2.2.1.2(4)): ksys = 1,1 sólo si se dice (`cargaCompartida`).
 *  - **La flecha:** las tres de una viga, de cada vigueta respecto a sus apoyos (la de la viga en la que
 *    apoya se comprueba en ella).
 *  - **El incendio:** por defecto, tres caras (el tablero tapa la superior) y sin contar con que el tablero la
 *    sujete frente al vuelco (IN1-a). La R, la de donde está cada vigueta.
 *
 * Las viguetas de otro material (la T de hormigón de un forjado unidireccional) no se comprueban aquí ni
 * salen en la lista. Lo escrito de un paño va por su id en `armado.madera` y `armado.incendio`.
 *
 * Puro: sin IO.
 */
import { conjuntoCombinaciones, type ConjuntoCombinaciones } from "../agente/combinaciones.ts";
import type { Consultas, Respuesta } from "../compilador/consultas.ts";
import type { Material, ModeloFisico, PanoUnidireccional, Seccion, Vec2 } from "../compilador/fisico.ts";
import { betaUnoNoVale } from "../compilador/segundoOrden.ts";
import type { Situacion } from "../combinaciones/generador.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import { getKdef } from "./concreta/data/timberGrades.ts";
import type { CheckRow } from "./concreta/lib/calculations/types.ts";
import type { Pendiente } from "./comprobar/pilares.ts";
import { SITUACIONES_ELU } from "./demandas/pilares.ts";
import { flechaDeVano, type ZonaViga } from "./demandas/vigas.ts";
import { CARAS } from "./incendio/datos.ts";
import type { ContextoIncendio } from "./incendio/exigencia.ts";
import { combinacionesIncendio, proteccionDe, sinComprobar, type ResultadoIncendio } from "./incendio/resultado.ts";
import { escrito, exigenciaActiva, flechasMadera, longitudes, motivoBetas, recorrerVano } from "./madera/comprobar.ts";
import { incendioMadera, type DemandaIncendio } from "./madera/incendio.ts";
import { claseServicioDe, esMadera, factoresMadera, filaMadera, piezaMadera, RecogerMadera, type ContextoMadera } from "./madera/pieza.ts";
import { prepararSeccion, type SeccionPreparada } from "./madera/seccion.ts";
import { agotar, type Paso } from "./pasos.ts";

/** ksys de un conjunto de viguetas unidas por un sistema continuo de reparto (2.2.1.2(4)). */
export const KSYS = 1.1;

/** Una comprobación de las viguetas de un paño, donde es mayor. */
export interface FilaVigueta {
  id: string;
  descripcion: string;
  articulo: string;
  aprovechamiento: number | null;
  estado: CheckRow["status"];
  comb: string;
  /** La vigueta («F1:v3») y su vano, desde 0. */
  vigueta: string;
  vano: number;
  /** m a lo largo de la vigueta. */
  s?: number;
  pesimos?: true;
}

export interface ViguetasComprobadas {
  pano: string;
  planta: string;
  seccion: string;
  /** «100 × 200 · C24». */
  texto?: string;
  intereje: number;
  viguetas: number;
  vanos: number;
  /** La mayor luz entre caras de apoyos, m. */
  luz: number;
  cumple: boolean;
  aprovechamiento: number | null;
  manda?: FilaVigueta;
  pendientes: Pendiente[];
  filas?: FilaVigueta[];
  combinaciones: number;
  /** IN: el de la vigueta que peor sale, si se les pide alguna R. Aparte de `cumple`. */
  incendio?: ResultadoIncendio & { vigueta?: string };
}

export interface ComprobacionViguetas {
  panos: ViguetasComprobadas[];
  resumen: { panos: number; viguetas: number; cumplen: number; noCumplen: number; llamadas: number };
}

export interface OpcionesViguetas {
  /** Sólo estos paños (por defecto, todos los de viguetas de madera). */
  ids?: readonly string[];
  filas?: boolean;
  madera?: ContextoMadera;
  incendio?: ContextoIncendio;
  /** El denominador de la flecha de integridad (`obra.armado.flechaActiva`; por defecto, 400). */
  flechaActiva?: number;
}

/** Los paños con viguetas de madera de un modelo, con su sección y su material. */
export function panosDeMadera(f: ModeloFisico): { pano: PanoUnidireccional; seccion: Seccion; material: Material }[] {
  return (f.panos ?? []).flatMap((pano) => {
    const seccion = f.secciones.find((s) => s.id === pano.seccion);
    const material = seccion && f.materiales.find((m) => m.id === seccion.material);
    return seccion && material && esMadera(material) ? [{ pano, seccion, material }] : [];
  });
}

const finito = (x: number) => (Number.isFinite(x) ? x : null);
const SIN_TRAMO = "consulta/sin-tramo-flexible";

/** Las viguetas de un paño, por su orden. */
export const viguetasDe = (q: Consultas, pano: string): readonly string[] => q.mapeo.panos?.[pano] ?? [];

/** El eje de una vigueta en planta, de su primer nudo al último. */
export function ejeVigueta(q: Consultas, id: string): Vec2[] {
  const bs = q.mapeo.piezas[id] ?? [];
  if (!bs.length) return [];
  const [a, b] = [q.modelo.barras![bs[0]!]!.nudos[0], q.modelo.barras![bs[bs.length - 1]!]!.nudos[1]];
  return [a, b].map((n): Vec2 => [q.modelo.nudos[n]!.x, q.modelo.nudos[n]!.y]);
}

const GRAVEDAD: Record<ResultadoIncendio["estado"], number> = { "necesita-proteccion": 3, "sin-comprobar": 2, protegida: 1, cumple: 0 };
/** ¿Sale b peor parada que a en un incendio? */
function peorIncendio(a: ResultadoIncendio, b: ResultadoIncendio): boolean {
  if (GRAVEDAD[a.estado] !== GRAVEDAD[b.estado]) return GRAVEDAD[b.estado] > GRAVEDAD[a.estado];
  const holgura = (r: ResultadoIncendio) => (r.llega ?? 0) / (r.exigida || 1);
  if (holgura(a) !== holgura(b)) return holgura(b) < holgura(a);
  return (b.manda?.aprovechamiento ?? 0) > (a.manda?.aprovechamiento ?? 0);
}

export function comprobarViguetas(q: Consultas, op: OpcionesViguetas = {}): Respuesta<ComprobacionViguetas> {
  return agotar(pasosViguetas(q, op));
}

/** `comprobarViguetas`, avisando tras cada paño (`pasos.ts`). */
export function* pasosViguetas(q: Consultas, op: OpcionesViguetas = {}): Generator<Paso, Respuesta<ComprobacionViguetas>> {
  const todos = panosDeMadera(q.fisico);
  const ajeno = op.ids?.find((id) => !todos.some((x) => x.pano.id === id));
  if (ajeno !== undefined) return { valido: false, diagnosticos: [{ codigo: "consulta/no-existe", severidad: "error", mensaje: `«${ajeno}» no es un forjado de viguetas de madera del modelo.`, ids: [ajeno] }] };
  const suyos = op.ids?.length ? op.ids.map((id) => todos.find((x) => x.pano.id === id)!) : todos;
  const resumen = { panos: 0, viguetas: 0, cumplen: 0, noCumplen: 0, llamadas: 0 };
  const panos: ViguetasComprobadas[] = [];
  const diagnosticos: Diagnostico[] = [];
  if (!suyos.length) return { valido: true, valor: { panos, resumen }, diagnosticos };

  const elu = conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: [...SITUACIONES_ELU] });
  if (!elu.valido) return elu;
  const so = q.segundoOrden({ situaciones: [...SITUACIONES_ELU] });
  if (!so.valido) return so;
  diagnosticos.push(...elu.diagnosticos);
  const els = (s: Situacion): ConjuntoCombinaciones | null => {
    const c = conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: [s] });
    return c.valido ? c.valor : null;
  };
  const [cp, car] = [els("ELS-CP"), els("ELS-C")];

  for (const { pano, seccion, material } of suyos) {
    const ids = viguetasDe(q, pano.id);
    const datos = op.madera?.piezas?.[pano.id];
    const pendientes = new Map<string, number>();
    const pendiente = (motivo: string) => pendientes.set(motivo, (pendientes.get(motivo) ?? 0) + 1);
    const p = piezaMadera(seccion, material);
    const base = { pano: pano.id, planta: pano.planta, seccion: seccion.id, intereje: pano.intereje, viguetas: ids.length };
    /** De cada fila, la mayor, con la sección con que se ha hecho (cada vano tiene la suya). */
    const filas: FilaVigueta[] = [];
    let [vanos, luz] = [0, 0];
    const mal = motivoBetas(datos, !betaUnoNoVale(so.diagnosticos));
    if ("motivo" in p) pendiente(p.motivo);
    else if (mal) pendiente(mal);
    else if (!ids.length) pendiente("el paño no tiene viguetas en el modelo: no hay nada que comprobar");
    else {
      const servicio = claseServicioDe(op.madera, pano.id);
      const factor = factoresMadera(q, p.grado, servicio);
      type Lugar = { vigueta: string; vano: number; zona: ZonaViga; sec: SeccionPreparada };
      const rec = new RecogerMadera<Lugar>();
      const flechas = new Map<string, { fila: CheckRow; comb: string; s: number; vigueta: string; vano: number }>();
      const secciones = new Map<number, SeccionPreparada>();
      for (const v of ids) {
        const pv = q.viga(v);
        if (!pv.valido) {
          pendiente(`sus esfuerzos no se pueden leer (${pv.diagnosticos.map((x) => x.mensaje).join(" ")})`);
          continue;
        }
        for (let i = 0; i < pv.valor.vanos.length; i++) {
          const va = pv.valor.vanos[i]!;
          const L = va.hasta - va.desde;
          const [lcrSup, lcrInf] = [escrito(datos?.lcrSup) ? datos.lcrSup : 0, escrito(datos?.lcrInf) ? datos.lcrInf : L];
          let sec = secciones.get(L);
          if (!sec) secciones.set(L, (sec = prepararSeccion({ grado: p.grado, b: p.b, h: p.h, ...longitudes(L, datos, lcrSup, lcrInf, Math.max(lcrSup, lcrInf)), ...(datos?.cargaCompartida ? { ksys: KSYS } : {}) })));
          const de = { vigueta: v, vano: i, sec };
          const lugares = { inicio: { ...de, zona: "inicio" }, centro: { ...de, zona: "centro" }, fin: { ...de, zona: "fin" } } as Record<ZonaViga, Lugar>;
          const r = recorrerVano(q, v, i, elu.valor, pv.valor.axilSinValor, (zona, x) => rec.poner(sec!, factor(x.comb), x, lugares[zona]));
          if (!r.valido) {
            // Un vano entero dentro de sus apoyos no tiene nada que comprobar
            if (!r.diagnosticos.some((x) => x.codigo === SIN_TRAMO)) pendiente(`sus esfuerzos no se pueden leer (${r.diagnosticos.map((x) => x.mensaje).join(" ")})`);
            continue;
          }
          vanos++;
          luz = Math.max(luz, L);
          const { flecha, sinFlecha } = flechaDeVano(q, v, va, material, cp, car);
          if (sinFlecha) pendiente(sinFlecha.replace("la viga no tiene apoyos", "alguna vigueta no tiene apoyos"));
          if (flecha)
            for (const x of flechasMadera(flecha, getKdef(p.grado.type, servicio), op.flechaActiva ?? 400)) {
              const y = flechas.get(x.fila.id);
              if (!y || x.fila.utilization > y.fila.utilization) flechas.set(x.fila.id, { ...x, vigueta: v, vano: i });
            }
        }
      }
      resumen.llamadas += rec.evaluaciones;
      const fila = (c: CheckRow, u: number, comb: string, vigueta: string, vano: number, s?: number, pesimos?: true): FilaVigueta => ({ id: c.id, descripcion: c.description, articulo: c.article, aprovechamiento: finito(u), estado: c.status, comb, vigueta, vano, ...(s !== undefined ? { s } : {}), ...(pesimos ? { pesimos } : {}) });
      for (const w of [...rec.peores.values()].sort((a, b) => a.fila - b.fila)) filas.push(fila(filaMadera(w.lugar.sec, w), w.u, w.comb, w.lugar.vigueta, w.lugar.vano, w.s, w.pesimos));
      for (const x of flechas.values()) filas.push(fila(x.fila, x.fila.utilization, x.comb, x.vigueta, x.vano, x.s));
      if (!filas.length && !pendientes.size) pendiente("ninguna vigueta tiene un vano que comprobar");
    }
    const peso = (f: FilaVigueta) => (f.estado === "fail" ? 1 : 0);
    const u = (f: FilaVigueta) => f.aprovechamiento ?? Infinity;
    let m: FilaVigueta | undefined;
    for (const f of filas) if (!m || peso(f) > peso(m) || (peso(f) === peso(m) && u(f) > u(m))) m = f;
    const x: ViguetasComprobadas = {
      ...base,
      ...("motivo" in p ? {} : { texto: p.texto }),
      vanos,
      luz,
      cumple: !pendientes.size && filas.length > 0 && filas.every((f) => f.estado !== "fail"),
      aprovechamiento: m ? m.aprovechamiento : null,
      ...(m ? { manda: m } : {}),
      pendientes: [...pendientes].map(([motivo, demandas]) => ({ motivo, demandas })),
      ...(op.filas ? { filas } : {}),
      combinaciones: elu.valor.factores.length,
    };
    const inc = op.incendio ? incendioPano(q, pano, seccion, material, ids, op.madera, op.incendio) : null;
    if (inc) x.incendio = inc;
    panos.push(x);
    resumen.panos++;
    resumen.viguetas += ids.length;
    if (x.cumple) resumen.cumplen++;
    else resumen.noCumplen++;
    yield { fase: "comprobación", hecho: panos.length, total: suyos.length, pieza: pano.id };
  }
  return { valido: true, valor: { panos, resumen }, diagnosticos };
}

/** El incendio de las viguetas de un paño: el de la que peor sale con la R que se pide donde está; null si no se pide ninguna. */
function incendioPano(q: Consultas, pano: PanoUnidireccional, seccion: Seccion, material: Material, ids: readonly string[], ctx: ContextoMadera | undefined, inc: ContextoIncendio): (ResultadoIncendio & { vigueta?: string }) | null {
  const exigidas = ids.flatMap((v) => {
    const e = exigenciaActiva(q, inc, pano.id, { linea: ejeVigueta(q, v) });
    return e ? [{ v, e }] : [];
  });
  if (!exigidas.length) return null;
  const primera = exigidas.reduce((a, b) => (b.e.resistencia > a.e.resistencia ? b : a)).e;
  const p = piezaMadera(seccion, material);
  if ("motivo" in p) return sinComprobar(primera, p.motivo);
  const cj = combinacionesIncendio(q);
  if (!cj.valido) return sinComprobar(primera, `no hay combinaciones de incendio (${cj.diagnosticos.map((x) => x.mensaje).join(" ")})`);
  const prot = proteccionDe(inc, pano.id, "viguetas");
  const caras = inc.piezas?.[pano.id]?.caras ?? CARAS.filter((c) => c !== "superior");
  const datos = ctx?.piezas?.[pano.id];
  let peor: (ResultadoIncendio & { vigueta?: string }) | null = null;
  for (const { v, e } of exigidas) {
    const pv = q.viga(v);
    if (!pv.valido) return sinComprobar(e, "sus esfuerzos no se pueden leer");
    for (let i = 0; i < pv.valor.vanos.length; i++) {
      const va = pv.valor.vanos[i]!;
      const L = va.hasta - va.desde;
      const demandas: DemandaIncendio[] = [];
      const r = recorrerVano(q, v, i, cj.valor, pv.valor.axilSinValor, (_z, x) => demandas.push({ ...x, esfuerzos: Array.from(x.esfuerzos) }));
      if (!r.valido) {
        if (r.diagnosticos.some((x) => x.codigo === SIN_TRAMO)) continue;
        return sinComprobar(e, "sus esfuerzos no se pueden leer");
      }
      const ri = { ...incendioMadera(p, e, caras, prot, longitudes(L, datos, L, L), demandas), vigueta: v };
      if (!peor || peorIncendio(peor, ri)) peor = ri;
    }
  }
  return peor;
}
