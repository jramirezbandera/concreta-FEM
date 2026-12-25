/**
 * Las viguetas de los paños unidireccionales, comprobadas: las de madera (fase MD2, `docs/fem3d/madera.md` §7),
 * las metálicas y las de hormigón, con su armado (fase UN2, `docs/fem3d/unidireccionales.md` §5). Un resultado
 * por paño, con la peor de cada comprobación.
 *
 * **Las metálicas** van como una viga de acero (`comprobar/vigasAcero.ts`), vigueta a vigueta y vano a vano. Con
 * capa de hormigón encima, el ala superior va arriostrada en continuo. Sus datos, en `armado.acero.<paño>`.
 *
 * **Las de hormigón,** con el armado del proyecto (`armado.viguetas.<paño>`) o el que se propone
 * (`comprobar/viguetas.ts`, `armar/viguetas.ts`).
 *
 * **Las chapas colaborantes** (fase UN4, §6), por franjas, con lo del proyecto (`armado.chapas.<paño>`: los puntales,
 * la malla y los negativos) o lo que se propone (`comprobar/chapas.ts`, `armar/chapas.ts`).
 *
 * La resistencia al fuego de unas y otras no se calcula: vale un sistema ensayado; si no, «sin comprobar».
 *
 * **Las de madera** (CTE DB SE-M), con lo de una viga de madera (`madera/comprobar.ts`): todas las viguetas del paño, en todas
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
 * Lo escrito de un paño va por su id en `armado.madera`, `armado.acero`, `armado.viguetas` y `armado.incendio`.
 *
 * Puro: sin IO.
 */
import { sinT } from "./demandas/viguetas.ts";
import { conjuntoCombinaciones, type ConjuntoCombinaciones } from "../agente/combinaciones.ts";
import type { Consultas, Respuesta } from "../compilador/consultas.ts";
import type { Material, ModeloFisico, PanoUnidireccional, Seccion, Vec2 } from "../compilador/fisico.ts";
import { betaUnoNoVale } from "../compilador/segundoOrden.ts";
import type { Situacion } from "../combinaciones/generador.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import { getKdef } from "./concreta/data/timberGrades.ts";
import type { CheckRow } from "./concreta/lib/calculations/types.ts";
import { materialDePano, seccionDePano } from "../compilador/vigueta.ts";
import { esAcero, perfilAcero, type DatosAceroProyecto } from "./acero/perfil.ts";
import { armarViguetas, type HormigonViguetas } from "./viguetasHormigon.ts";
import { DATOS_ARMADO, textoArmadoChapa, type ArmadoChapa, type ArmadoViguetas, type DatosArmado } from "./armado.ts";
import { AVISO_FABRICANTE } from "../secciones/chapas.ts";
import { proponerChapa } from "./armar/chapas.ts";
import { armadoChapa, comprobarChapa, type ComprobacionChapa } from "./comprobar/chapas.ts";
import { demandasChapa } from "./demandas/chapas.ts";
import type { Pendiente } from "./comprobar/pilares.ts";
import { comprobarVanoAcero } from "./comprobar/vigasAcero.ts";
import { vuelcoVano } from "./demandas/vigasAcero.ts";
import { AGOTAMIENTO } from "./vigas.ts";
import { SITUACIONES_ELU } from "./demandas/pilares.ts";
import { demandasVigueta, flechaDeVano, type ZonaViga } from "./demandas/vigas.ts";
import { CARAS } from "./incendio/datos.ts";
import type { ContextoIncendio } from "./incendio/exigencia.ts";
import { combinacionesIncendio, incendioPendiente, proteccionDe, sinComprobar, type ResultadoIncendio } from "./incendio/resultado.ts";
import { escrito, exigenciaActiva, flechasMadera, longitudes, motivoBetas, recorrerVano } from "./madera/comprobar.ts";
import { incendioMadera, type DemandaIncendio } from "./madera/incendio.ts";
import { claseServicioDe, esMadera, factoresMadera, filaMadera, piezaMadera, RecogerMadera, type ContextoMadera } from "./madera/pieza.ts";
import { prepararSeccion, type SeccionPreparada } from "./madera/seccion.ts";
import { agotar, type Paso } from "./pasos.ts";
import { cifrasDe } from "./cifras.ts";

/** ksys de un conjunto de viguetas unidas por un sistema continuo de reparto (2.2.1.2(4)). */
export const KSYS = 1.1;

/** Una comprobación de las viguetas de un paño, donde es mayor. */
export interface FilaVigueta {
  id: string;
  descripcion: string;
  articulo: string;
  aprovechamiento: number | null;
  estado: CheckRow["status"];
  /** JU1: lo solicitado y su límite, escritos (`cifras.ts`). */
  valor?: string;
  limite?: string;
  comb: string;
  /** La vigueta («F1:v3») y su vano, desde 0. */
  vigueta: string;
  vano: number;
  /** m a lo largo de la vigueta. */
  s?: number;
  pesimos?: true;
  /** Sólo da un dato (un vuelco que no puede darse). */
  informativa?: true;
}

export interface ViguetasComprobadas {
  pano: string;
  planta: string;
  seccion: string;
  /** De madera o metálicas, sin armado; de hormigón, el del proyecto, el propuesto o ninguno; `no-aplica`, de otro material. */
  origen: "madera" | "acero" | "proyecto" | "propuesto" | "sin-armado" | "no-aplica";
  /** «100 × 200 · C24», «IPE 160 · S275» o el armado de las de hormigón. */
  texto?: string;
  /** Las de hormigón: su armado, y lo que ha puesto el usuario y se queda corto. */
  armado?: ArmadoViguetas;
  /** UN4: es un forjado de chapa colaborante, con sus puntales, su malla y sus negativos (si los tiene). */
  chapa?: { perfil: string; espesor: number; canto: number; armado?: ArmadoChapa };
  aviso?: string;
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
  resumen: { panos: number; viguetas: number; cumplen: number; noCumplen: number; sinArmado: number; /** Las que no se comprueban: ni cumplen ni no cumplen. */ sinComprobar: number; llamadas: number };
}

export interface OpcionesViguetas {
  /** Sólo estos paños (por defecto, todos). */
  ids?: readonly string[];
  filas?: boolean;
  madera?: ContextoMadera;
  incendio?: ContextoIncendio;
  /** El denominador de la flecha de integridad (`obra.armado.flechaActiva`; por defecto, 400). */
  flechaActiva?: number;
  /** Los datos del vuelco de las metálicas (`armado.acero`), por el id del paño. */
  acero?: DatosAceroProyecto;
  /** Las de hormigón: su armado (`armado.viguetas`), los datos de armado de la obra y si se propone. */
  armado?: Record<string, ArmadoViguetas>;
  /** Las chapas colaborantes: lo suyo (`armado.chapas`). */
  chapas?: Record<string, ArmadoChapa>;
  datos?: DatosArmado;
  proponer?: boolean;
  soloSinArmado?: boolean;
  /** JU5: las filas enteras de un paño de madera o metálico, cada una con su vigueta y su vano. */
  ver?: (pano: string, filas: readonly VivaVigueta[]) => void;
}

/** Una fila de unas viguetas con lo que la ha dado (`origenDe`). */
export interface VivaVigueta {
  id: string;
  aprovechamiento: number;
  informativa?: true;
  comb?: string;
  s?: number;
  fila: CheckRow;
  vigueta: string;
  vano: number;
}

/** Los paños con viguetas de madera de un modelo, con su sección y su material. */
export function panosDeMadera(f: ModeloFisico): { pano: PanoUnidireccional; seccion: Seccion; material: Material }[] {
  return (f.panos ?? []).flatMap((pano) => {
    const seccion = f.secciones.find((s) => s.id === pano.seccion);
    const material = seccion && f.materiales.find((m) => m.id === seccion.material);
    return seccion && material && esMadera(material) ? [{ pano, seccion, material }] : [];
  });
}

/** Los paños de un modelo con la sección y el material de sus viguetas. */
export function panosDeViguetas(f: ModeloFisico): { pano: PanoUnidireccional; seccion: Seccion; material: Material }[] {
  return (f.panos ?? []).flatMap((pano) => {
    const [seccion, material] = [seccionDePano(f, pano), materialDePano(f, pano)];
    return seccion && material ? [{ pano, seccion, material }] : [];
  });
}

/** La sección de unas viguetas como se dice en obra: «25+5» las de hormigón, por su bovedilla y su capa; «MT-60/0,75 · 12 cm», una chapa; si no, su id. */
export const nombreSeccionVigueta = (s: Seccion, chapa?: PanoUnidireccional["chapa"]): string => (chapa ? `${chapa.perfil}/${coma(chapa.espesor)} · ${coma(100 * chapa.canto)} cm` : s.forma === "T" ? `${coma(100 * (s.h - s.hf))}+${coma(100 * s.hf)}` : s.id);
const coma = (v: number) => String(Number(v.toFixed(2))).replace(".", ",");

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

/** El bloque `armado.viguetas` con lo propuesto (y lo que ya había, donde no se propone). */
export function armadoPropuestoViguetas(r: ComprobacionViguetas, previo: Record<string, ArmadoViguetas> | undefined): Record<string, ArmadoViguetas> {
  const a = { ...previo };
  for (const p of r.panos) if (p.origen === "propuesto" && p.armado) a[p.pano] = p.armado;
  return a;
}

/** El bloque `armado.chapas` con lo propuesto (y lo que ya había, donde no se propone). */
export function armadoPropuestoChapas(r: ComprobacionViguetas, previo: Record<string, ArmadoChapa> | undefined): Record<string, ArmadoChapa> {
  const a = { ...previo };
  for (const p of r.panos) if (p.origen === "propuesto" && p.chapa?.armado) a[p.pano] = p.chapa.armado;
  return a;
}

export function comprobarViguetas(q: Consultas, op: OpcionesViguetas = {}): Respuesta<ComprobacionViguetas> {
  return agotar(pasosViguetas(q, op));
}

/** `comprobarViguetas`, avisando tras cada paño (`pasos.ts`). */
export function* pasosViguetas(q: Consultas, op: OpcionesViguetas = {}): Generator<Paso, Respuesta<ComprobacionViguetas>> {
  const todos = panosDeViguetas(q.fisico);
  const ajeno = op.ids?.find((id) => !todos.some((x) => x.pano.id === id));
  if (ajeno !== undefined) return { valido: false, diagnosticos: [{ codigo: "consulta/no-existe", severidad: "error", mensaje: `«${ajeno}» no es un forjado de viguetas del modelo.`, ids: [ajeno] }] };
  const suyos = op.ids?.length ? op.ids.map((id) => todos.find((x) => x.pano.id === id)!) : todos;
  const resumen = { panos: 0, viguetas: 0, cumplen: 0, noCumplen: 0, sinArmado: 0, sinComprobar: 0, llamadas: 0 };
  const panos: ViguetasComprobadas[] = [];
  const diagnosticos: Diagnostico[] = [];
  if (!suyos.length) return { valido: true, valor: { panos, resumen }, diagnosticos };

  const elu = conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: [...SITUACIONES_ELU] });
  if (!elu.valido) return elu;
  const so = suyos.some((x) => esMadera(x.material)) ? q.segundoOrden({ situaciones: [...SITUACIONES_ELU] }) : null;
  if (so && !so.valido) return so;
  diagnosticos.push(...elu.diagnosticos);
  const els = (s: Situacion): ConjuntoCombinaciones | null => {
    const c = conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: [s] });
    return c.valido ? c.valor : null;
  };
  const [cp, car] = [els("ELS-CP"), els("ELS-C")];

  const contar = (x: ViguetasComprobadas) => {
    panos.push(x);
    resumen.panos++;
    resumen.viguetas += x.viguetas;
    if (x.origen === "sin-armado") resumen.sinArmado++;
    else if (x.origen === "no-aplica") resumen.sinComprobar++;
    else if (x.cumple) resumen.cumplen++;
    else resumen.noCumplen++;
  };
  for (const { pano, seccion, material } of suyos) {
    const ids = viguetasDe(q, pano.id);
    if (!esMadera(material)) {
      const base = { pano: pano.id, planta: pano.planta, seccion: nombreSeccionVigueta(seccion, pano.chapa), intereje: pano.intereje, viguetas: ids.length, combinaciones: elu.valor.factores.length };
      const x = ids.length === 0 ? sinNada(base, "el paño no tiene viguetas en el modelo: no hay nada que comprobar") : pano.chapa ? deChapa(q, pano, seccion, material, ids, base, op) : esAcero(material) ? viguetasAcero(q, pano, seccion, material, ids, base, op) : material.tipo === "hormigon" && seccion.forma !== "T" ? sinNada(base, sinT(seccion.id)) : material.tipo === "hormigon" ? deHormigon(armarViguetas(q, pano.id, ids, seccion, material, op), base, op.filas) : sinNada(base, "las viguetas de este material no se comprueban");
      resumen.llamadas += x.llamadas;
      const inc = op.incendio ? incendioSinCalculo(q, pano, material, ids, op.incendio) : null;
      contar({ ...x.r, ...(inc ? { incendio: inc } : {}) });
      yield { fase: "comprobación", hecho: panos.length, total: suyos.length, pieza: pano.id };
      continue;
    }
    const datos = op.madera?.piezas?.[pano.id];
    const pendientes = new Map<string, number>();
    const pendiente = (motivo: string) => pendientes.set(motivo, (pendientes.get(motivo) ?? 0) + 1);
    const p = piezaMadera(seccion, material);
    const base = { pano: pano.id, planta: pano.planta, seccion: seccion.id, intereje: pano.intereje, viguetas: ids.length };
    /** De cada fila, la mayor, con la sección con que se ha hecho (cada vano tiene la suya). */
    const filas: FilaVigueta[] = [];
    const vivas: VivaVigueta[] = [];
    let [vanos, luz] = [0, 0];
    const mal = motivoBetas(datos, !betaUnoNoVale(so!.diagnosticos));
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
      const fila = (c: CheckRow, u: number, comb: string, vigueta: string, vano: number, s?: number, pesimos?: true): FilaVigueta => (vivas.push({ id: c.id, aprovechamiento: u, comb, ...(s !== undefined ? { s } : {}), fila: c, vigueta, vano }), { id: c.id, descripcion: c.description, articulo: c.article, aprovechamiento: finito(u), estado: c.status, ...cifrasDe(c), comb, vigueta, vano, ...(s !== undefined ? { s } : {}), ...(pesimos ? { pesimos } : {}) });
      for (const w of [...rec.peores.values()].sort((a, b) => a.fila - b.fila)) filas.push(fila(filaMadera(w.lugar.sec, w), w.u, w.comb, w.lugar.vigueta, w.lugar.vano, w.s, w.pesimos));
      for (const x of flechas.values()) filas.push(fila(x.fila, x.fila.utilization, x.comb, x.vigueta, x.vano, x.s));
      if (!filas.length && !pendientes.size) pendiente("ninguna vigueta tiene un vano que comprobar");
      op.ver?.(pano.id, vivas);
    }
    const peso = (f: FilaVigueta) => (f.estado === "fail" ? 1 : 0);
    const u = (f: FilaVigueta) => f.aprovechamiento ?? Infinity;
    let m: FilaVigueta | undefined;
    for (const f of filas) if (!m || peso(f) > peso(m) || (peso(f) === peso(m) && u(f) > u(m))) m = f;
    const x: ViguetasComprobadas = {
      ...base,
      origen: "madera",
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
    contar(x);
    yield { fase: "comprobación", hecho: panos.length, total: suyos.length, pieza: pano.id };
  }
  const no = panos.filter((x) => x.origen === "no-aplica");
  if (no.length) diagnosticos.push({ codigo: "comprobacion/viguetas-sin-comprobar", severidad: "aviso", mensaje: `${no.length === 1 ? `El forjado ${no[0]!.pano} no se comprueba` : `Los forjados ${no.map((x) => x.pano).join(", ")} no se comprueban`}: ${no[0]!.pendientes[0]!.motivo}.`, ids: no.map((x) => x.pano) });
  const chapas = panos.filter((x) => x.chapa);
  if (chapas.length) diagnosticos.push({ codigo: "comprobacion/ficha-del-fabricante", severidad: "aviso", mensaje: `${chapas.length === 1 ? `Forjado ${chapas[0]!.pano}` : `Forjados ${chapas.map((x) => x.pano).join(", ")}`}, de chapa colaborante. ${AVISO_FABRICANTE}.`, ids: chapas.map((x) => x.pano) });
  return { valido: true, valor: { panos, resumen }, diagnosticos };
}

type Base = Pick<ViguetasComprobadas, "pano" | "planta" | "seccion" | "intereje" | "viguetas" | "combinaciones">;
type Hecho = { r: ViguetasComprobadas; llamadas: number };

const sinNada = (base: Base, motivo: string): Hecho => ({ r: { ...base, origen: "no-aplica", vanos: 0, luz: 0, cumple: false, aprovechamiento: null, pendientes: [{ motivo, demandas: 1 }] }, llamadas: 0 });

/** La que manda: la que falla, si falla alguna; si no, la de esfuerzos de mayor aprovechamiento. */
function mandaDe(filas: readonly FilaVigueta[]): FilaVigueta | undefined {
  const peso = (f: FilaVigueta) => (f.estado === "fail" ? 2 : AGOTAMIENTO.test(f.id) ? 1 : 0);
  const u = (f: FilaVigueta) => f.aprovechamiento ?? Infinity;
  let m: FilaVigueta | undefined;
  for (const f of filas) if (!f.informativa && (!m || peso(f) > peso(m) || (peso(f) === peso(m) && u(f) > u(m)))) m = f;
  return m;
}

/** UN2: las viguetas metálicas de un paño, cada vano como el de una viga de acero; de cada comprobación, la peor. */
function viguetasAcero(q: Consultas, pano: PanoUnidireccional, seccion: Seccion, material: Material, ids: readonly string[], base: Base, op: OpcionesViguetas): Hecho {
  const suyos = op.acero?.[pano.id];
  // Con capa encima, el ala superior no se puede mover de lado; escrito, manda lo del usuario
  const conCapa = (pano.capa ?? 0) > 0 && suyos?.lcrSup === undefined;
  const datos = conCapa ? { ...suyos, lcrSup: 0 } : suyos;
  const pendientes = new Map<string, number>();
  const pendiente = (motivo: string) => pendientes.set(motivo, (pendientes.get(motivo) ?? 0) + 1);
  const filas = new Map<string, FilaVigueta>();
  const vivas = new Map<string, VivaVigueta>();
  let [vanos, luz, llamadas] = [0, 0, 0];
  for (const v of ids) {
    const d = demandasVigueta(q, v, seccion, material);
    if (!d.valido) {
      pendiente(`sus esfuerzos no se pueden leer (${d.diagnosticos.map((x) => x.mensaje).join(" ")})`);
      continue;
    }
    for (const va of d.valor.vanos) {
      vanos++;
      luz = Math.max(luz, va.hasta - va.desde);
      const vu = vuelcoVano(q, v, va, datos);
      const c = comprobarVanoAcero(d.valor, va, vu.valido ? (conCapa ? { ...vu.valor, origenSup: "forjado" } : vu.valor) : null, datos, { flechaActiva: op.flechaActiva ?? DATOS_ARMADO.flechaActiva });
      llamadas += c.llamadas;
      for (const p of c.pendientes) pendiente(p.motivo);
      for (const f of c.filas) {
        const previa = filas.get(f.id);
        const u = f.informativa ? -1 : f.aprovechamiento;
        if (previa && !(u > (previa.informativa ? -1 : (previa.aprovechamiento ?? Infinity)))) continue;
        vivas.set(f.id, { id: f.id, aprovechamiento: f.aprovechamiento, ...(f.informativa ? { informativa: true as const } : {}), ...(f.comb !== undefined ? { comb: f.comb } : {}), ...(f.s !== undefined ? { s: f.s } : {}), fila: f.fila, vigueta: v, vano: va.indice });
        filas.set(f.id, { id: f.id, descripcion: f.descripcion, articulo: f.articulo, aprovechamiento: finito(f.aprovechamiento), estado: f.estado, ...cifrasDe(f.fila), comb: f.comb ?? "", vigueta: v, vano: va.indice, ...(f.s !== undefined ? { s: f.s } : {}), ...(f.pesimos ? { pesimos: true as const } : {}), ...(f.informativa ? { informativa: true as const } : {}) });
      }
    }
  }
  if (!vanos && !pendientes.size) pendiente("ninguna vigueta tiene un vano que comprobar");
  op.ver?.(pano.id, [...vivas.values()]);
  const p = perfilAcero(seccion, material);
  const lista = [...filas.values()];
  const m = mandaDe(lista);
  return {
    llamadas,
    r: {
      ...base,
      origen: "acero",
      ...("motivo" in p ? {} : { texto: p.texto }),
      vanos,
      luz,
      cumple: !pendientes.size && lista.length > 0 && lista.every((f) => f.estado !== "fail"),
      aprovechamiento: m ? m.aprovechamiento : null,
      ...(m ? { manda: m } : {}),
      pendientes: [...pendientes].map(([motivo, demandas]) => ({ motivo, demandas })),
      ...(op.filas ? { filas: lista } : {}),
    },
  };
}

/** UN2: lo de las viguetas de hormigón (`viguetasHormigon.ts`), con la forma de las demás. */
function deHormigon(h: HormigonViguetas, base: Base, conFilas: boolean | undefined): Hecho {
  const filas: FilaVigueta[] = (h.comprobacion?.filas ?? []).map((f) => ({ id: f.id, descripcion: f.descripcion, articulo: f.articulo, aprovechamiento: finito(f.aprovechamiento), estado: f.estado, ...cifrasDe(f.fila), comb: f.de?.comb ?? "", vigueta: f.de?.vigueta ?? "", vano: f.de?.vano ?? 0, ...(f.de?.s !== undefined ? { s: f.de.s } : {}), ...(f.de?.pesimos ? { pesimos: true as const } : {}) }));
  const m = mandaDe(filas);
  return {
    llamadas: h.llamadas,
    r: {
      ...base,
      origen: h.origen,
      ...(h.texto ? { texto: h.texto } : {}),
      ...(h.armado ? { armado: h.armado } : {}),
      ...(h.aviso ? { aviso: h.aviso } : {}),
      vanos: h.vanos,
      luz: h.luz,
      cumple: h.comprobacion?.cumple ?? false,
      aprovechamiento: m ? m.aprovechamiento : null,
      ...(m ? { manda: m } : {}),
      pendientes: h.pendientes.map((motivo) => ({ motivo, demandas: 1 })),
      ...(conFilas ? { filas } : {}),
    },
  };
}

/** UN4: un forjado de chapa colaborante, con lo del proyecto o lo que se propone. */
function deChapa(q: Consultas, pano: PanoUnidireccional, seccion: Seccion, material: Material, ids: readonly string[], base: Base, op: OpcionesViguetas): Hecho {
  const { perfil, espesor, canto } = pano.chapa!;
  const suyo = op.chapas?.[pano.id];
  const cerrar = (origen: ViguetasComprobadas["origen"], vanos: number, luz: number, llamadas: number, c: ComprobacionChapa | null, pendientes: readonly string[], armado?: ArmadoChapa, aviso?: string): Hecho => {
    const filas: FilaVigueta[] = (c?.filas ?? []).map((f) => ({ id: f.id, descripcion: f.descripcion, articulo: f.articulo, aprovechamiento: finito(f.aprovechamiento), estado: f.estado, ...cifrasDe(f.fila), comb: f.de?.comb ?? "", vigueta: f.de?.vigueta ?? "", vano: f.de?.vano ?? 0, ...(f.de?.s !== undefined ? { s: f.de.s } : {}), ...(f.de?.pesimos ? { pesimos: true as const } : {}) }));
    const m = mandaDe(filas);
    return {
      llamadas,
      r: {
        ...base,
        origen,
        ...(armado ? { texto: textoArmadoChapa(armado) } : {}),
        chapa: { perfil, espesor, canto, ...(armado ? { armado } : {}) },
        ...(aviso ? { aviso } : {}),
        vanos,
        luz,
        cumple: c?.cumple ?? false,
        aprovechamiento: m ? m.aprovechamiento : null,
        ...(m ? { manda: m } : {}),
        pendientes: pendientes.map((motivo) => ({ motivo, demandas: 1 })),
        ...(op.filas ? { filas } : {}),
      },
    };
  };
  const d = demandasChapa(q, pano, ids, seccion, material);
  if ("motivo" in d) return cerrar("sin-armado", 0, 0, 0, null, [d.motivo]);
  if (!d.valido) return cerrar("sin-armado", 0, 0, 0, null, d.diagnosticos.map((x) => x.mensaje));
  const { vanos, luz } = d.valor;
  if (op.proponer && !(op.soloSinArmado && suyo)) {
    const p = proponerChapa(d.valor, op.datos, suyo);
    if (!p.armado) return cerrar("sin-armado", vanos, luz, p.probados, null, [p.motivo!]);
    return cerrar("propuesto", vanos, luz, p.probados, p.comprobacion, p.comprobacion!.pendientes, p.armado, p.aviso);
  }
  if (!suyo) return cerrar("sin-armado", vanos, luz, 0, null, ["el forjado no tiene puntales, malla ni negativos en el proyecto"]);
  const c = comprobarChapa(d.valor, armadoChapa(suyo, op.datos));
  return cerrar("proyecto", vanos, luz, c.llamadas, c, c.pendientes, suyo);
}

/** El incendio de unas viguetas que no se calcula: vale el sistema ensayado que se diga; si no, sin comprobar. null si no se les pide ninguna R. */
function incendioSinCalculo(q: Consultas, pano: PanoUnidireccional, material: Material, ids: readonly string[], inc: ContextoIncendio): ResultadoIncendio | null {
  const e = ids.map((v) => exigenciaActiva(q, inc, pano.id, { linea: ejeVigueta(q, v) })).reduce((a, b) => (b && (!a || b.resistencia > a.resistencia) ? b : a), null);
  return incendioPendiente(e, proteccionDe(inc, pano.id, "viguetas"), material) ?? null;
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
      const r = recorrerVano(q, v, i, cj.valor, pv.valor.axilSinValor, (_z, x) => demandas.push({ ...x, esfuerzos: Array.from(x.esfuerzos), pieza: v, lugar: `${v}${pv.valor.vanos.length > 1 ? `, vano ${i + 1}` : ""}` }));
      if (!r.valido) {
        if (r.diagnosticos.some((x) => x.codigo === SIN_TRAMO)) continue;
        return sinComprobar(e, "sus esfuerzos no se pueden leer");
      }
      const ri = Object.assign(incendioMadera(p, e, caras, prot, longitudes(L, datos, L, L), demandas), { vigueta: v });
      if (!peor || peorIncendio(peor, ri)) peor = ri;
    }
  }
  return peor;
}
