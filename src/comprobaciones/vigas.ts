/**
 * Fase CO2 (`docs/fem3d/comprobaciones.md` §4.6): las vigas de un proyecto, comprobadas con el armado
 * que lleva (`armado.vigas`) o con el que se propone de las tablas. Lo que usan `fem comprobar` y
 * `fem armar`, con los pilares (`pilares.ts`).
 *
 * Un vano sin armado no cumple: se dice, y no se inventa uno para comprobarlo.
 */
import { esGenerado } from "./enCalculo.ts";
import type { Consultas, Respuesta } from "../compilador/consultas.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import { armadoViga, DATOS_ARMADO, REFUERZO_DE, textoArmadoViga, type ArmadoVanoViga, type DatosArmado } from "./armado.ts";
import { conFijas, esFija } from "./fijas.ts";
import { proponerVano, unificarApoyo, type LadoApoyo, type ZonasFijas } from "./armar/vigas.ts";
import { comprobarVano, type ComprobacionVano, type FilaViga, type PendienteViga } from "./comprobar/vigas.ts";
import { comprobarVanoAcero } from "./comprobar/vigasAcero.ts";
import { demandasViga, type DemandasVano, type DemandasViga, type ZonaViga } from "./demandas/vigas.ts";
import { vuelcoVano } from "./demandas/vigasAcero.ts";
import { esAcero, perfilAcero, type DatosAceroProyecto } from "./acero/perfil.ts";
import { agotar, type Paso } from "./pasos.ts";
import { avisosSismo } from "./sismoArmado.ts";
import type { ContextoIncendio } from "./incendio/exigencia.ts";
import { incendioVanoAcero } from "./incendio/piezasAcero.ts";
import { incendioVanoHormigon } from "./incendio/piezasHormigon.ts";
import { incendioPendiente, proteccionDe, type ResultadoIncendio } from "./incendio/resultado.ts";
import { comprobarVanoMadera, exigenciaActiva, incendioVanoMadera } from "./madera/comprobar.ts";
import { esMadera, piezaMadera, type ContextoMadera } from "./madera/pieza.ts";
import { mezclarPortico, type VanoPropuesto } from "./armar/mezclaVigas.ts";
import { datosDespiece, porticosDe, type VanoPortico } from "./porticos.ts";
import { cifrasDe } from "./cifras.ts";

/** El armado de las vigas del proyecto: por viga, el de cada vano en su orden (null, el que no lo tiene). */
export type ArmadoVigas = Record<string, (ArmadoVanoViga | null)[]>;

export interface FilaResumenViga {
  id: string;
  zona?: ZonaViga;
  descripcion: string;
  articulo: string;
  /** null si la fila falla sin cociente. */
  aprovechamiento: number | null;
  estado: FilaViga["estado"];
  /** JU1: lo solicitado y su límite, escritos (`cifras.ts`). */
  valor?: string;
  limite?: string;
  comb?: string;
  /** Estación de la demanda a lo largo de la viga, m. */
  s?: number;
  pesimos?: true;
  informativa?: true;
}

export interface VanoComprobado {
  /** El vano, en su orden a lo largo de la viga (desde 0), entre las caras de sus apoyos. */
  vano: number;
  desde: number;
  hasta: number;
  apoyos: [string | null, string | null];
  /** De dónde sale el armado: del proyecto, de las tablas, o no hay. «acero»: un perfil, que no lleva armado (fase AE). «madera»: tampoco (fase MD). */
  origen: "proyecto" | "propuesto" | "sin-armado" | "acero" | "madera";
  armado?: ArmadoVanoViga;
  /** «inf 3Ø16 · sup 2Ø12 (inicio 4Ø16) · cØ8/200»; en un perfil de acero, «IPE 300 · S275». */
  texto?: string;
  cumple: boolean;
  /** El de la fila que manda; null si falla sin cociente o no hay armado. */
  aprovechamiento: number | null;
  /** La fila que falla, si falla alguna; si no, la de agotamiento (flexión, cortante, fisuración, flecha, torsión) de mayor aprovechamiento. */
  manda?: FilaResumenViga;
  pendientes: PendienteViga[];
  /** Todas las filas, si se piden. */
  filas?: FilaResumenViga[];
  /** Con una propuesta: los armados probados. */
  probados?: number;
  /** Con una propuesta: lo que ha puesto el usuario y se queda corto. */
  aviso?: string;
  /** IN: su resistencia al fuego, si se le pide alguna. Aparte de `cumple`. */
  incendio?: ResultadoIncendio;
}

export interface VigaComprobada {
  viga: string;
  seccion: string;
  cumple: boolean;
  /** Combinaciones de ELU con las que se ha comprobado. */
  combinaciones: number;
  vanos: VanoComprobado[];
}

export interface ComprobacionVigas {
  vigas: VigaComprobada[];
  resumen: { vigas: number; vanos: number; cumplen: number; noCumplen: number; sinArmado: number; llamadas: number; acero?: number; madera?: number };
}

export interface OpcionesVigas {
  /** Sólo estas vigas (por defecto, todas). */
  ids?: readonly string[];
  /** Proponer de las tablas en vez de usar el armado del proyecto. */
  proponer?: boolean;
  /** Con `proponer`: sólo en los vanos que no tienen armado en el proyecto. */
  soloSinArmado?: boolean;
  /** Dar todas las filas de cada vano. */
  filas?: boolean;
  /** Fase AE: los datos de pandeo y de vuelco de las piezas de acero (`armado.acero`), por el id de la viga. */
  acero?: DatosAceroProyecto;
  /** Fase MD: los datos de la madera (`obra.madera` y `armado.madera`). */
  madera?: ContextoMadera;
  /** Fase IN: la resistencia al fuego (`obra.incendio` y `armado.incendio`). Sin ninguna escrita, no se comprueba. */
  incendio?: ContextoIncendio;
  /** JU5: lo comprobado de cada vano de acero o de madera, con sus filas enteras (`origenDe`). */
  ver?: (viga: string, vano: number, c: ComprobacionVano, d: DemandasViga) => void;
  /** Al proponer, corridas y refuerzos de diámetros distintos (CO2-n). `false`, una armadura por zona, como antes (para medir). */
  mezclar?: boolean;
}

const finito = (x: number) => (Number.isFinite(x) ? x : null);
const fila = (f: FilaViga): FilaResumenViga => ({
  id: f.id,
  ...(f.zona ? { zona: f.zona } : {}),
  descripcion: f.descripcion,
  articulo: f.articulo,
  aprovechamiento: finito(f.aprovechamiento),
  estado: f.estado,
  ...cifrasDe(f.fila),
  ...(f.comb ? { comb: f.comb } : {}),
  ...(f.s !== undefined ? { s: f.s } : {}),
  ...(f.pesimos ? { pesimos: true as const } : {}),
  ...(f.informativa ? { informativa: true as const } : {}),
});

/** Las filas de agotamiento (dependen de la demanda); las demás son reglas de armado: cumplen o no. */
export const AGOTAMIENTO = /(bending|shear|shear-max|cracking|flexotraccion|esviada|cortante-esviado|cortante-lateral-biela|torsion-biela|torsion-cercos|torsion-longitudinal|suspension|interaction|torsion|traccion|NRd|MzRd|Nby|Nbz|int1|int2|cortante-y|rasante)$|^flecha-|^obra\/|^cortante\/|^vuelco|^(flexion|flexocompresion|pandeo-[yz]|cortante-z|cortante-torsion)$/;

/** La fila que manda: la que falla, si falla alguna; si no, la de agotamiento de mayor aprovechamiento. */
function manda(c: ComprobacionVano): FilaViga | undefined {
  let m: FilaViga | undefined;
  const peso = (f: FilaViga) => (f.estado === "fail" ? 2 : AGOTAMIENTO.test(f.id) ? 1 : 0);
  for (const f of c.filas) if (!f.informativa && (!m || peso(f) > peso(m) || (peso(f) === peso(m) && f.aprovechamiento > m.aprovechamiento))) m = f;
  return m;
}

export function comprobarVigas(q: Consultas, armado: ArmadoVigas | undefined, datos: DatosArmado | undefined, op: OpcionesVigas = {}): Respuesta<ComprobacionVigas> {
  return agotar(pasosVigas(q, armado, datos, op));
}

/** `comprobarVigas`, avisando tras cada viga (`pasos.ts`). */
export function* pasosVigas(q: Consultas, armado: ArmadoVigas | undefined, datos: DatosArmado | undefined, op: OpcionesVigas = {}): Generator<Paso, Respuesta<ComprobacionVigas>> {
  // Fase ZT: las vigas de cimentación en el cálculo se comprueban con las zapatas
  const todas = (q.fisico.vigas ?? []).map((v) => v.id).filter((id) => !esGenerado(q, id));
  const ids = op.ids?.length ? op.ids : todas;
  const diagnosticos: Diagnostico[] = [];
  const vistos = new Set<string>();
  const vigas: VigaComprobada[] = [];
  const resumen: ComprobacionVigas["resumen"] = { vigas: 0, vanos: 0, cumplen: 0, noCumplen: 0, sinArmado: 0, llamadas: 0 };
  /** Lo de cada vano con armado, antes de resumirlo: el propuesto puede subir al igualar los apoyos (CO2-k). */
  interface Hecho {
    base: Pick<VanoComprobado, "vano" | "desde" | "hasta" | "apoyos">;
    d: DemandasViga;
    v: DemandasVano;
    origen: VanoComprobado["origen"];
    a: ArmadoVanoViga;
    c: ComprobacionVano | null;
    extra: Partial<VanoComprobado>;
  }
  const hechos = new Map<string, Hecho>();
  const porViga: { id: string; seccion: string; combinaciones: number; vanos: (VanoComprobado | Hecho)[] }[] = [];
  for (const id of ids) {
    const d = demandasViga(q, id);
    if (!d.valido) return d;
    for (const x of d.diagnosticos) {
      const clave = `${x.codigo}|${x.mensaje}`;
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      diagnosticos.push(x);
    }
    const suyos = armado?.[id] ?? [];
    if (suyos.length > d.valor.vanos.length)
      diagnosticos.push({ codigo: "armado/vano", severidad: "aviso", mensaje: `El armado de la viga ${id} tiene ${suyos.length} vanos y la viga, ${d.valor.vanos.length}: los que sobran no se usan (los vanos van en su orden a lo largo de la viga, entre las caras de sus apoyos).`, ids: [id] });
    const vanos: (VanoComprobado | Hecho)[] = d.valor.vanos.map((v) => {
      const base = { vano: v.indice, desde: v.desde, hasta: v.hasta, apoyos: v.apoyos };
      // Un perfil de acero no lleva armado: se comprueba tal cual (AE), también al proponer
      if (esAcero(d.valor.material)) {
        const vu = vuelcoVano(q, id, v, op.acero?.[id]);
        const c = comprobarVanoAcero(d.valor, v, vu.valido ? vu.valor : null, op.acero?.[id], { flechaActiva: datos?.flechaActiva ?? DATOS_ARMADO.flechaActiva });
        resumen.llamadas += c.llamadas;
        op.ver?.(id, v.indice, c, d.valor);
        const p = perfilAcero(d.valor.seccion, d.valor.material);
        const m = manda(c);
        return {
          ...base,
          origen: "acero" as const,
          ...("motivo" in p ? {} : { texto: p.texto }),
          cumple: c.cumple,
          aprovechamiento: m ? finito(m.aprovechamiento) : null,
          ...(m ? { manda: fila(m) } : {}),
          pendientes: c.pendientes,
          ...(op.filas ? { filas: c.filas.map(fila) } : {}),
        };
      }
      // Una viga de madera, tampoco (MD)
      if (esMadera(d.valor.material)) {
        const c = comprobarVanoMadera(q, d.valor, v, op.madera, { flechaActiva: datos?.flechaActiva ?? DATOS_ARMADO.flechaActiva });
        resumen.llamadas += c.llamadas;
        op.ver?.(id, v.indice, c, d.valor);
        const p = piezaMadera(d.valor.seccion, d.valor.material);
        const m = manda(c);
        return {
          ...base,
          origen: "madera" as const,
          ...("motivo" in p ? {} : { texto: p.texto }),
          cumple: c.cumple,
          aprovechamiento: m ? finito(m.aprovechamiento) : null,
          ...(m ? { manda: fila(m) } : {}),
          pendientes: c.pendientes,
          ...(op.filas ? { filas: c.filas.map(fila) } : {}),
        };
      }
      const suyo = suyos[v.indice] ?? undefined;
      let a: ArmadoVanoViga | undefined = suyo;
      let c: ComprobacionVano | null;
      let extra: Partial<VanoComprobado> = {};
      let origen: VanoComprobado["origen"] = suyo ? "proyecto" : "sin-armado";
      if (op.proponer && !(op.soloSinArmado && suyo)) {
        const p = proponerVano(d.valor, v, datos, suyo ? { usuario: suyo } : {});
        a = p.armado ?? undefined;
        c = p.comprobacion;
        origen = p.armado ? "propuesto" : "sin-armado";
        extra = { probados: p.probados, ...(p.aviso ? { aviso: p.aviso } : {}) };
        if (!p.armado) return { ...base, origen, cumple: false, aprovechamiento: null, pendientes: [{ motivo: p.motivo ?? "sin propuesta" }], ...extra };
      } else if (suyo) c = comprobarVano(d.valor, v, armadoViga(suyo, datos));
      else return { ...base, origen, cumple: false, aprovechamiento: null, pendientes: [{ motivo: "el vano no tiene armado en el proyecto" }] };
      resumen.llamadas += c?.llamadas ?? 0;
      const h: Hecho = { base, d: d.valor, v, origen, a: a!, c, extra };
      hechos.set(`${id}/${v.indice}`, h);
      return h;
    });
    porViga.push({ id, seccion: d.valor.seccion.id, combinaciones: d.valor.combinaciones, vanos });
    yield { fase: op.proponer ? "armado de las tablas" : "comprobación", hecho: porViga.length, total: ids.length, pieza: id };
  }

  // CO2-k: la misma armadura superior a los dos lados de cada apoyo por el que la viga continúa, para
  // que pase entera. Sólo sube lo que se propone ahora; lo del proyecto no se toca
  if (op.proponer) {
    /** Por vano, las zonas que ya se igualaron con el vecino: no se mueven al igualar la otra. */
    const fijas = new Map<string, ZonasFijas>();
    const zonaDe = (a: ArmadoVanoViga, campo: "superiorInicio" | "superiorFin") => a[campo] ?? a.superior;
    for (const p of porticosDe(q)) {
      const lado = (v: VanoPortico, l: 0 | 1): LadoApoyo | null => {
        const campo = (v.invertida ? l === 0 : l === 1) ? "superiorFin" : "superiorInicio";
        const h = hechos.get(v.clave);
        if (h) return { armado: h.a, campo, ...(h.origen === "propuesto" && !esFija(h.a, campo) && !esFija(h.a, REFUERZO_DE[campo]) ? { libre: { d: h.d, v: h.v, fijas: fijas.get(v.clave) ?? {}, ...(conFijas(h.a) ? { usuario: h.a } : {}) } } : {}) };
        const suyo = armado?.[v.viga]?.[v.vano];
        return suyo ? { armado: suyo, campo } : null;
      };
      for (let i = 0; i < p.apoyos.length; i++) {
        const [vi, vd] = [p.vanos.find((v) => v.apoyos[1] === i), p.vanos.find((v) => v.apoyos[0] === i)];
        if (!vi || !vd || !vi.geometria || !vd.geometria) continue;
        const [li, ld] = [lado(vi, 1), lado(vd, 0)];
        if (!li || !ld) continue;
        // CO2-m: con un refuerzo puesto por el usuario a algún lado no se iguala: la corrida pasa y él se ancla
        if (li.armado[REFUERZO_DE[li.campo]] || ld.armado[REFUERZO_DE[ld.campo]]) continue;
        const r = unificarApoyo(li, ld, datos);
        [vi, vd].forEach((v, k) => {
          const [u, h] = [r[k], hechos.get(v.clave)];
          if (!u || !h) return;
          resumen.llamadas += u.comprobacion.llamadas;
          h.a = u.armado;
          h.c = u.comprobacion;
        });
        // Si quedaron iguales, las dos zonas ya no se mueven
        const [ai, ad] = [hechos.get(vi.clave)?.a ?? li.armado, hechos.get(vd.clave)?.a ?? ld.armado];
        const [zi, zd] = [zonaDe(ai, li.campo), zonaDe(ad, ld.campo)];
        if (zi.n === zd.n && zi.diametro === zd.diametro) {
          fijas.set(vi.clave, { ...fijas.get(vi.clave), [li.campo]: zi });
          fijas.set(vd.clave, { ...fijas.get(vd.clave), [ld.campo]: zd });
        }
      }
      // CO2-n: corridas y refuerzos de diámetros distintos, donde el despiece lleva menos acero
      if (op.mezclar === false) continue;
      const libres = new Map<string, VanoPropuesto>();
      const armados: Record<string, ArmadoVanoViga | null | undefined> = {};
      for (const v of p.vanos) {
        const h = hechos.get(v.clave);
        armados[v.clave] = h?.a ?? armado?.[v.viga]?.[v.vano];
        if (h?.origen === "propuesto" && h.c) libres.set(v.clave, { d: h.d, v: h.v, armado: h.a, comprobacion: h.c, ...(h.extra.aviso ? { aviso: h.extra.aviso } : {}) });
      }
      if (!libres.size) continue;
      resumen.llamadas += mezclarPortico(p, armados, libres, datosDespiece(p, datos), datos);
      for (const [clave, x] of libres) {
        const h = hechos.get(clave)!;
        const { aviso: _a, ...extra } = h.extra;
        [h.a, h.c, h.extra] = [x.armado, x.comprobacion, { ...extra, ...(x.aviso ? { aviso: x.aviso } : {}) }];
      }
    }
  }

  const deLado = new Set<string>();
  for (const g of porViga) {
    for (const x of g.vanos) if ("d" in x && x.c?.filas.some((f) => f.id.endsWith("-esviada") || f.id.endsWith("/cortante-esviado"))) deLado.add(g.id);
    const vanos: VanoComprobado[] = g.vanos.map((x) => {
      if (!("d" in x)) return x;
      const m = x.c ? manda(x.c) : undefined;
      return {
        ...x.base,
        origen: x.origen,
        armado: x.a,
        texto: textoArmadoViga(x.a),
        cumple: x.c?.cumple ?? false,
        aprovechamiento: m ? finito(m.aprovechamiento) : null,
        ...(m ? { manda: fila(m) } : {}),
        pendientes: x.c?.pendientes ?? [],
        ...(op.filas && x.c ? { filas: x.c.filas.map(fila) } : {}),
        ...x.extra,
      };
    });
    // IN: la resistencia al fuego de cada vano, si se le pide alguna
    for (const v of vanos) {
      const e = exigenciaActiva(q, op.incendio, g.id, { desde: v.desde, hasta: v.hasta });
      if (!e) continue;
      const d = demandasViga(q, g.id);
      const dv = d.valido ? d.valor.vanos.find((x) => x.indice === v.vano) : undefined;
      if (!d.valido || !dv) continue;
      const r = esMadera(d.valor.material) ? incendioVanoMadera(q, d.valor, dv, op.madera, op.incendio!, e) : d.valor.material.tipo === "hormigon" ? incendioVanoHormigon(q, d.valor, dv, v.armado, hechos.get(`${g.id}/${v.vano}`)?.c ?? null, datos, op.incendio!, e) : esAcero(d.valor.material) ? incendioVanoAcero(q, d.valor, dv, op.acero?.[g.id], op.incendio!, e) : incendioPendiente(e, proteccionDe(op.incendio, g.id, "vigas"), d.valor.material);
      if (r) v.incendio = r;
    }
    for (const v of vanos) {
      resumen.vanos++;
      if (v.origen === "sin-armado") resumen.sinArmado++;
      if (v.origen === "acero") resumen.acero = (resumen.acero ?? 0) + 1;
      if (v.origen === "madera") resumen.madera = (resumen.madera ?? 0) + 1;
      if (v.cumple) resumen.cumplen++;
      else resumen.noCumplen++;
    }
    resumen.vigas++;
    vigas.push({ viga: g.id, seccion: g.seccion, cumple: vanos.every((v) => v.cumple), combinaciones: g.combinaciones, vanos });
  }
  // Lo que no está escrito en la obra y decide un veredicto: se dice, como el recubrimiento de los pilares (CO1-d)
  const porDefecto = [
    ...(datos?.exposicion === undefined ? [`la clase de exposición ${DATOS_ARMADO.exposicion} (fisura admisible de 0,3 mm)`] : []),
    ...(datos?.flechaActiva === undefined ? [`la flecha activa de L/${DATOS_ARMADO.flechaActiva}`] : []),
  ];
  const deHormigon = resumen.vanos - (resumen.acero ?? 0) - (resumen.madera ?? 0);
  if (deHormigon > 0 && porDefecto.length)
    diagnosticos.push({
      codigo: "comprobacion/vigas-por-defecto",
      severidad: "aviso",
      mensaje: `Las vigas se comprueban con ${porDefecto.join(" y ")}, por defecto: confírmalo o escríbelo en obra.armado (exposicion: XC1 en interiores secos, con 0,4 mm; flechaActiva: 500 con tabiques frágiles, 300 sin tabiquería).`,
    });
  if (deLado.size) {
    const ids = [...deLado];
    diagnosticos.push({
      codigo: "comprobacion/viga-flexion-lateral",
      severidad: "info",
      mensaje: `${ids.length === 1 ? `La viga ${ids[0]} trabaja` : `Las vigas ${ids.join(", ")} trabajan`} también de lado (las empuja un forjado inclinado o una carga horizontal, sin un forjado rígido que la lleve): se comprueban con la flexión y el cortante de las dos direcciones a la vez. La fisuración y la flecha, sólo con la flexión vertical.`,
      ids,
    });
  }
  if (deHormigon > 0) diagnosticos.push(...avisosSismo(q));
  if (resumen.sinArmado && !op.proponer)
    diagnosticos.push({ codigo: "comprobacion/sin-armado", severidad: "aviso", mensaje: `${resumen.sinArmado} de ${resumen.vanos} vanos de viga no tienen armado en el proyecto (armado.vigas) y no se dan por comprobados; «fem armar» propone uno.` });
  return { valido: true, valor: { vigas, resumen }, diagnosticos };
}

/** El bloque `armado.vigas` con lo propuesto (y lo que ya había, donde no se propone). */
export function armadoPropuestoVigas(c: ComprobacionVigas, previo: ArmadoVigas | undefined): ArmadoVigas {
  const r: ArmadoVigas = {};
  for (const [id, vanos] of Object.entries(previo ?? {})) r[id] = [...vanos];
  for (const g of c.vigas) {
    const lista = (r[g.viga] ??= []);
    // Sin huecos: los vanos de antes de uno propuesto que no tienen armado, null
    for (const v of g.vanos) {
      while (lista.length <= v.vano) lista.push(null);
      if (v.armado && v.origen === "propuesto") lista[v.vano] = v.armado;
    }
    while (lista.length && lista[lista.length - 1] === null) lista.pop();
    if (!lista.length) delete r[g.viga];
  }
  return r;
}
