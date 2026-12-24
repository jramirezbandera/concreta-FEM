/**
 * Fase MU3 (`docs/fem3d/muros.md` §4.3 y §10): los muros de hormigón de un proyecto, comprobados con
 * el armado que llevan (`armado.muros`) o con el que se propone (`armar/muros.ts`). Lo que usan
 * `fem comprobar` y `fem armar`, con las demás piezas.
 *
 * Un muro sin armado no cumple: se dice, y no se inventa uno para comprobarlo.
 */
import type { Consultas, Respuesta } from "../compilador/consultas.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import { DATOS_ARMADO, type DatosArmado } from "./armado.ts";
import { textoArmadoMuro, type ArmadoMuro, type CaraMuro, type DireccionMuro } from "./armadoMuros.ts";
import { esFabrica, textoFabrica } from "../compilador/fabrica.ts";
import { comprobarFabrica, type FilaFabrica, type HipotesisFabrica, type SeccionFabrica } from "./fabrica/comprobar.ts";
import type { ContextoFabrica } from "./fabrica/datos.ts";
import { proponerMuro } from "./armar/muros.ts";
import { armadoMuroObra, comprobarMuro, type ComprobacionMuro, type FilaMuro } from "./comprobar/muros.ts";
import { carasTierras, demandasMuro } from "./demandas/muros.ts";
import type { ContextoIncendio } from "./incendio/exigencia.ts";
import { exigenciaMuro, incendioMuroHormigon } from "./incendio/piezasHormigon.ts";
import type { ResultadoIncendio } from "./incendio/resultado.ts";
import { agotar, type Paso } from "./pasos.ts";
import { avisosSismo } from "./sismoArmado.ts";

/** El armado de los muros del proyecto, por su id. */
export type ArmadoMuros = Record<string, ArmadoMuro>;

export interface FilaResumenMuro {
  id: string;
  direccion?: DireccionMuro;
  cara?: CaraMuro;
  descripcion: string;
  articulo: string;
  aprovechamiento: number | null;
  estado: FilaMuro["estado"];
  valor?: string;
  limite?: string;
  franja?: string;
  /** A lo largo de la franja: la cota en una vertical, la estación en una horizontal, m. */
  l?: number;
  comb?: string;
}

export interface MuroComprobado {
  muro: string;
  desde: string;
  hasta: string;
  espesor: number;
  /** «fabrica»: un muro de carga de fábrica, que no lleva armado. */
  origen: "proyecto" | "propuesto" | "sin-armado" | "fabrica";
  armado?: ArmadoMuro;
  texto?: string;
  cumple: boolean;
  aprovechamiento: number | null;
  manda?: FilaResumenMuro;
  fallan: number;
  pendientes: { motivo: string }[];
  combinaciones: number;
  /** Estaciones de sus franjas comprobadas. */
  estaciones: number;
  filas?: FilaResumenMuro[];
  /** Con una propuesta: lo probado y las estaciones que se quedan sin refuerzo. */
  probados?: number;
  sinRefuerzo?: { franja: string; l: number; cara: CaraMuro; motivo: string }[];
  /** D1: si se comprueba como pantalla (NCSE-02, art. 4.5.5), lo que le toca en automático y por qué; sólo si el sismo pide esas reglas. */
  pantalla?: { comprobada: boolean; automatica: boolean; motivo: string };
  /** FA: de un muro de fábrica, con qué se ha comprobado y su sección que manda. */
  fabrica?: { hipotesis: HipotesisFabrica; seccion?: SeccionFabrica };
  /** R4 (F26): por qué lo propuesto no puede cumplir (la base no cabe en el espesor); de un muro de fábrica que falla, qué haría falta. */
  motivo?: string;
  /** IN: su resistencia al fuego, si se le pide alguna. Aparte de `cumple`. */
  incendio?: ResultadoIncendio;
}

export interface ComprobacionMuros {
  muros: MuroComprobado[];
  /** `fabrica`: cuántos de los muros son de fábrica (fase FA). */
  resumen: { muros: number; cumplen: number; noCumplen: number; sinArmado: number; llamadas: number; fabrica?: number };
}

export interface OpcionesMuros {
  ids?: readonly string[];
  proponer?: boolean;
  soloSinArmado?: boolean;
  filas?: boolean;
  /** Fase FA: el control y la ejecución de la fábrica, y los datos de cada muro. */
  fabrica?: ContextoFabrica;
  /** Fase IN: la resistencia al fuego (`obra.incendio` y `armado.incendio`). Sin ninguna escrita, no se comprueba. */
  incendio?: ContextoIncendio;
}

/** La mayor fk de la tabla 4.4 del DB SE-F: por encima, no se propone cambiar la fábrica. */
const FK_CORRIENTE = 10;
const finito = (x: number) => (Number.isFinite(x) ? x : null);
export const AGOTAMIENTO = /\/(flexion|pandeo|cortante|fisuracion)$/;

function resumenFila(f: FilaMuro): FilaResumenMuro {
  return {
    id: f.id,
    ...(f.direccion ? { direccion: f.direccion } : {}),
    ...(f.cara ? { cara: f.cara } : {}),
    descripcion: f.descripcion,
    articulo: f.articulo,
    aprovechamiento: finito(f.aprovechamiento),
    estado: f.estado,
    ...(f.fila.valueStr ? { valor: f.fila.valueStr } : {}),
    ...(f.fila.limitStr ? { limite: f.fila.limitStr } : {}),
    ...(f.franja ? { franja: f.franja } : {}),
    ...(f.l !== undefined ? { l: f.l } : {}),
    ...(f.comb ? { comb: f.comb } : {}),
  };
}

/** La fila que manda: la que falla, si falla alguna; si no, la de agotamiento de mayor aprovechamiento. */
function manda(c: ComprobacionMuro): FilaMuro | undefined {
  let m: FilaMuro | undefined;
  const peso = (f: FilaMuro) => (f.estado === "fail" ? 2 : AGOTAMIENTO.test(f.id) || f.id.startsWith("machon/") ? 1 : 0);
  for (const f of c.filas) if (!m || peso(f) > peso(m) || (peso(f) === peso(m) && f.aprovechamiento > m.aprovechamiento)) m = f;
  return m;
}

export function comprobarMuros(q: Consultas, armado: ArmadoMuros | undefined, datos: DatosArmado | undefined, op: OpcionesMuros = {}): Respuesta<ComprobacionMuros> {
  return agotar(pasosMuros(q, armado, datos, op));
}

/** `comprobarMuros`, avisando tras cada muro (`pasos.ts`). */
export function* pasosMuros(q: Consultas, armado: ArmadoMuros | undefined, datos: DatosArmado | undefined, op: OpcionesMuros = {}): Generator<Paso, Respuesta<ComprobacionMuros>> {
  const todos = q.fisico.muros ?? [];
  const ids = op.ids?.length ? op.ids : todos.map((m) => m.id);
  const diagnosticos: Diagnostico[] = [];
  const vistos = new Set<string>();
  const sinReglas: { id: string; porque: string }[] = [];
  const muros: MuroComprobado[] = [];
  const resumen: ComprobacionMuros["resumen"] = { muros: 0, cumplen: 0, noCumplen: 0, sinArmado: 0, llamadas: 0 };
  const fase = op.proponer ? "armado de las tablas" : "comprobación";
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i]!;
    if (i > 0) yield { fase, hecho: i, total: ids.length, pieza: ids[i - 1]! };
    const muro = todos.find((m) => m.id === id);
    if (!muro) return { valido: false, diagnosticos: [{ codigo: "consulta/no-existe", severidad: "error", mensaje: `No hay ningún muro «${id}» en el modelo.`, ids: [id] }] };
    const mat = q.fisico.materiales.find((m) => m.id === muro.material);
    if (esFabrica(mat)) {
      const fuegoExigido = exigenciaMuro(q.fisico, op.incendio, id);
      const r = comprobarFabrica(q, muro, mat, op.fabrica?.obra, op.fabrica?.muros?.[id]);
      if (!r.valido) return r;
      const v = r.valor;
      for (const x of v.diagnosticos) {
        const clave = `${x.codigo}|${x.mensaje}`;
        if (!vistos.has(clave)) (vistos.add(clave), diagnosticos.push(x));
      }
      const pendientes = [...v.pendientes, ...(fuegoExigido ? [{ motivo: `No se comprueba la resistencia al fuego de ${id} (R ${fuegoExigido.resistencia}): las tablas de la fábrica no están en el programa.` }] : [])];
      const cumple = v.cumple && !pendientes.length;
      const mandaF = v.filas.reduce<FilaFabrica | undefined>((m, x) => (!m || x.aprovechamiento > m.aprovechamiento ? x : m), undefined);
      const falta = v.harianFalta;
      muros.push({
        muro: id,
        desde: muro.desde,
        hasta: muro.hasta,
        espesor: muro.espesor,
        origen: "fabrica",
        texto: textoFabrica(mat),
        cumple,
        aprovechamiento: finito(v.aprovechamiento),
        ...(mandaF ? { manda: { ...mandaF, aprovechamiento: finito(mandaF.aprovechamiento) } } : {}),
        fallan: v.filas.filter((x) => x.estado === "fail").length,
        pendientes,
        combinaciones: v.combinaciones,
        estaciones: v.ventanas,
        ...(op.filas ? { filas: v.filas.map((x) => ({ ...x, aprovechamiento: finito(x.aprovechamiento) })) } : {}),
        ...(falta
          ? {
              motivo: `Haría falta ${falta.fk > FK_CORRIENTE || v.filas.some((x) => x.id.startsWith("esbeltez/") && x.estado === "fail") ? "" : `una fábrica de fk ${falta.fk.toFixed(1).replace(".", ",")} N/mm² como poco con este espesor, o `}${falta.espesor ? `un muro de unos ${falta.espesor} mm con esta fábrica` : "algo más que un muro de 490 mm con esta fábrica"}.`,
            }
          : {}),
        fabrica: { hipotesis: v.hipotesis, ...(v.seccion ? { seccion: v.seccion } : {}) },
      });
      resumen.muros++;
      if (cumple) resumen.cumplen++;
      else resumen.noCumplen++;
      resumen.fabrica = (resumen.fabrica ?? 0) + 1;
      continue;
    }
    const d = demandasMuro(q, id);
    if (!d.valido) return d;
    for (const x of d.diagnosticos) {
      const clave = `${x.codigo}|${x.mensaje}`;
      if (!vistos.has(clave)) (vistos.add(clave), diagnosticos.push(x));
    }
    const escrito = armado?.[id];
    const proponer = op.proponer && !(op.soloSinArmado && escrito);
    const pa = d.valor.pantalla;
    const pantalla = pa ? { comprobada: escrito?.pantalla ?? pa.automatica, automatica: pa.automatica, motivo: pa.motivo } : undefined;
    if (pantalla && !pantalla.comprobada) sinReglas.push({ id, porque: pantalla.automatica ? "no, por decisión del ingeniero" : pantalla.motivo.replace(/\.$/, "").replace(/^./, (x) => x.toLowerCase()) });
    const base = { ...(pantalla ? { pantalla } : {}), muro: id, desde: muro.desde, hasta: muro.hasta, espesor: muro.espesor, combinaciones: d.valor.combinaciones, estaciones: d.valor.franjas.reduce((n, f) => n + f.estaciones.length, 0) };
    const exigida = exigenciaMuro(q.fisico, op.incendio, id);
    const fuego = (a: ArmadoMuro | undefined) => (exigida ? { incendio: incendioMuroHormigon(q, id, a, datos, op.incendio!, exigida) } : {});
    let c: ComprobacionMuro;
    let a: ArmadoMuro | undefined;
    let extra: Partial<MuroComprobado> = {};
    if (proponer) {
      const p = proponerMuro(d.valor, datos, escrito);
      c = p.comprobacion;
      a = p.armado;
      extra = { probados: p.probados, ...(p.sinRefuerzo.length ? { sinRefuerzo: p.sinRefuerzo } : {}), ...(p.motivo ? { motivo: p.motivo } : {}) };
    } else if (escrito) {
      c = comprobarMuro(d.valor, armadoMuroObra(escrito, datos));
      a = escrito;
    } else {
      muros.push({ ...base, origen: "sin-armado", cumple: false, aprovechamiento: null, fallan: 0, pendientes: [{ motivo: `El muro ${id} no tiene armado: escríbalo en armado.muros o propóngalo con fem armar.` }], ...fuego(undefined) });
      resumen.muros++;
      resumen.sinArmado++;
      continue;
    }
    resumen.muros++;
    resumen.llamadas += c.llamadas;
    if (c.cumple) resumen.cumplen++;
    else resumen.noCumplen++;
    if (c.sinEstaciones.length) diagnosticos.push({ codigo: "comprobacion/refuerzo-sin-estaciones", severidad: "aviso", mensaje: `${c.sinEstaciones.length === 1 ? "El refuerzo" : "Los refuerzos"} ${c.sinEstaciones.map((x) => `R${x + 1}`).join(", ")} del muro ${id} no cubre${c.sinEstaciones.length > 1 ? "n" : ""} ninguna estación de sus franjas.`, ids: [id] });
    const m = manda(c);
    muros.push({
      ...base,
      origen: proponer ? "propuesto" : "proyecto",
      armado: a,
      texto: textoArmadoMuro(a!),
      cumple: c.cumple,
      aprovechamiento: c.filas.length ? finito(c.aprovechamiento) : null,
      ...(m ? { manda: resumenFila(m) } : {}),
      fallan: c.filas.filter((f) => f.estado === "fail").length,
      pendientes: c.pendientes,
      ...(op.filas ? { filas: c.filas.map(resumenFila) } : {}),
      ...extra,
      ...fuego(a),
    });
  }
  if (muros.some((m) => m.origen !== "fabrica")) diagnosticos.push(...avisosSismo(q));
  if (sinReglas.length)
    diagnosticos.push({ codigo: "comprobacion/sismo-muro-tierras", severidad: "aviso", mensaje: `Sin comprobar como ${sinReglas.length === 1 ? "pantalla" : "pantallas"} de rigidización: ${sinReglas.map((x) => `${x.id} (${x.porque})`).join("; ")}. Se ${sinReglas.length === 1 ? "comprueba" : "comprueban"} con sus esfuerzos del sismo, pero no con las reglas de armado de la NCSE-02 para las pantallas (art. 4.5.5: espesor, mallas a 15 cm y cercos de borde). Si alguno se lleva buena parte del sismo, márquelo como pantalla en su armado.`, ids: sinReglas.map((x) => x.id) });
  const conTierras = ids.filter((id) => carasTierras(q.fisico, id).length && muros.some((m) => m.muro === id && m.origen !== "fabrica"));
  if (datos?.recubrimientoTierras === undefined && conTierras.length)
    diagnosticos.push({ codigo: "comprobacion/recubrimiento-tierras", severidad: "aviso", mensaje: `${conTierras.length === 1 ? "El muro" : "Los muros"} ${conTierras.join(", ")} ${conTierras.length === 1 ? "tiene" : "tienen"} una cara contra el terreno y la obra no da su recubrimiento: va con el de las demás, ${datos?.recubrimiento ?? DATOS_ARMADO.recubrimiento} mm. Escríbalo en los datos de la obra (recubrimientoTierras), según la clase de exposición y si se hormigona contra el terreno.`, ids: conTierras });
  if (ids.length) yield { fase, hecho: ids.length, total: ids.length, pieza: ids.at(-1)! };
  return { valido: true, valor: { muros, resumen }, diagnosticos };
}

/** El armado de los muros con lo propuesto (lo del proyecto que no se ha tocado se queda). */
export function armadoPropuestoMuros(c: ComprobacionMuros, antes: ArmadoMuros | undefined): ArmadoMuros {
  const r: ArmadoMuros = { ...antes };
  for (const m of c.muros) if (m.origen === "propuesto" && m.armado) r[m.muro] = m.armado;
  return r;
}
