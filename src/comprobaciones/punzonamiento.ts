/**
 * Fase CO4 (`docs/fem3d/comprobaciones.md` §8.7): el punzonamiento de las losas de un proyecto junto
 * a sus pilares, con el armado de las losas (`armado.forjados`) y la armadura de punzonamiento que
 * lleven (`armado.punzonamiento`) o la que se propone de la tabla. Lo que usan `fem comprobar` y
 * `fem armar`, con los pilares, las vigas y las losas.
 *
 * También en las puntas libres de los muros (CO4-9, §8.63), como si cada una fuera un pilar: su `pilar`
 * es el id de la punta (`<muro>:inicio`, `<muro>:fin`), que es también el de su armadura.
 *
 * Una losa sin armado no se da por comprobada: la resistencia a punzonamiento depende de su armadura
 * de flexión.
 */
import { cimentacionDe, esGenerado } from "./enCalculo.ts";
import type { Consultas, Respuesta } from "../compilador/consultas.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import { DATOS_ARMADO, deIdPunta, textoPlaca, textoPunzonamiento, type ArmadoForjado, type ArmaduraPunzonamiento, type DatosArmado, type PlacaPunzonamiento } from "./armado.ts";
import { conFijas } from "./fijas.ts";
import { proponerPunzonamiento } from "./armar/punzonamiento.ts";
import { armadoPunzonamiento, comprobarPunzonamiento, flexion, type CasoPunzonamiento, type CaraPunzonamiento, type ComprobacionPunzonamiento, type FilaPunzonamiento } from "./comprobar/punzonamiento.ts";
import { demandasPunzonamiento, type DemandaPunzonamiento, type DemandasPunzonamiento, type SinUnionPunzonamiento } from "./demandas/punzonamiento.ts";
import { demandasPuntas, idsPuntas, nombrePunta, type PuntaMuro } from "./demandas/puntasMuro.ts";
import { agotar, type Paso } from "./pasos.ts";
import { ladosPunta } from "./comprobar/puntaMuro.ts";
import { cifrasDe } from "./cifras.ts";

/** La armadura de punzonamiento del proyecto: por pilar (o punta de muro) y por la planta de la losa. */
export type ArmadoPunzonamientos = Record<string, Record<string, ArmaduraPunzonamiento>>;

/** Las placas de los pilares de acero del proyecto (fase PA): por pilar y por la planta de la losa. */
export type PlacasPunzonamiento = Record<string, Record<string, PlacaPunzonamiento>>;

export interface FilaResumenPunzonamiento {
  id: string;
  cara: CaraPunzonamiento;
  descripcion: string;
  articulo: string;
  /** null si la fila falla sin cociente. */
  aprovechamiento: number | null;
  estado: FilaPunzonamiento["estado"];
  /** JU1: lo solicitado y su límite, escritos (`cifras.ts`). */
  valor?: string;
  limite?: string;
  comb?: string;
}

/** La punta de un muro, para dibujarla: dónde está, hacia dónde va el muro, su espesor y lo que cuenta a lo largo de él (m). */
export interface PuntaDibujada {
  muro: string;
  punto: [number, number];
  u: [number, number];
  espesor: number;
  lado: number;
}

const puntaDibujada = (p: PuntaMuro, lado: number): PuntaDibujada => ({ muro: p.muro, punto: [p.p[0], p.p[1]], u: [p.u[0], p.u[1]], espesor: p.espesor, lado });

export interface PunzonamientoComprobado {
  /** El pilar o, en la punta de un muro, su id (`<muro>:inicio`, `<muro>:fin`). */
  pilar: string;
  /** CO4-9: la unión es la punta de un muro. */
  punta?: PuntaDibujada;
  planta: string;
  losa: string;
  /** De dónde sale la armadura de punzonamiento: del proyecto, de la tabla, no lleva, o la losa no tiene armado. */
  origen: "proyecto" | "propuesto" | "sin-armadura" | "sin-armado";
  armadura?: ArmaduraPunzonamiento;
  /** Un pilar de acero: su placa, y si es la del proyecto o la que se propone. */
  placa?: PlacaPunzonamiento;
  placaPropuesta?: true;
  /** El área cargada de la cara que manda es la placa. */
  porPlaca?: true;
  /** «placa 400×400×25 · Ø8 2R/150 × 4 perímetros». */
  texto?: string;
  /** Con armadura: los perímetros de cercos y hasta dónde llegan desde la cara del pilar, mm. */
  perimetros?: number;
  alcance?: number;
  /** De la cara que manda: la posición, β, la demanda (kN; lo que la losa y sus vigas planas pasan al pilar), su combinación, el perímetro crítico eficaz y el canto útil (mm). */
  posicion?: "interior" | "borde" | "esquina";
  cara?: CaraPunzonamiento;
  beta?: number;
  VEd?: number;
  /** Como información: lo que de esa demanda le pasan las vigas planas, kN. */
  porVigasPlanas?: number;
  comb?: string;
  u1?: number;
  d?: number;
  cumple: boolean;
  /** El de la fila que manda; null si falla sin cociente o no se ha comprobado. */
  aprovechamiento: number | null;
  /** vEd/vRd,c: por encima de 1 hace falta armadura de punzonamiento. */
  sinArmadura: number | null;
  manda?: FilaResumenPunzonamiento;
  /** Filas que fallan. */
  fallan: number;
  pendientes: { motivo: string }[];
  /** Las vigas planas que le llegan (lo que le pasan cuenta) y las de más canto que la losa (no cuenta). */
  vigasPlanas: string[];
  vigas: string[];
  filas?: FilaResumenPunzonamiento[];
  /** Con las filas: las hipótesis de partida de la comprobación, en palabras. */
  hipotesis?: string[];
  /** Con una propuesta: las armaduras probadas. */
  probados?: number;
}

/** Un pilar que atraviesa una losa sin unión con ella ni vigas planas: no se comprueba (`SinUnionPunzonamiento`). */
export interface PunzonamientoSinUnion {
  pilar: string;
  punta?: PuntaDibujada;
  planta: string;
  losa: string;
  vigas: string[];
  motivo: string;
  /** El canto útil con el que se dibuja su perímetro crítico, como referencia: el del armado de la losa o, sin él, el canto menos el recubrimiento y un Ø12. mm. */
  d: number;
}

export interface ComprobacionPunzonamientos {
  pilares: PunzonamientoComprobado[];
  /** Los pilares que atraviesan una losa sin unión con ella ni vigas planas: no se comprueban. */
  sinUnion: PunzonamientoSinUnion[];
  resumen: { uniones: number; cumplen: number; noCumplen: number; conArmadura: number; sinArmadoLosa: number; pendientes: number; llamadas: number };
}

export interface OpcionesPunzonamiento {
  /** Sólo estos pilares, puntas de muro (`<muro>:inicio`, `<muro>:fin`) o las de estos muros (por defecto, todos). */
  ids?: readonly string[];
  /** Proponer de la tabla en vez de usar la armadura del proyecto. */
  proponer?: boolean;
  /** Las placas de los pilares de acero del proyecto. */
  placas?: PlacasPunzonamiento;
  /** Dar todas las filas. */
  filas?: boolean;
}

const finito = (x: number) => (Number.isFinite(x) ? x : null);
export const AGOTAMIENTO = /\/(punz-ved-(max|vrdc|vrdcs)|placa-(espesor|presion))$/;

const fila = (f: FilaPunzonamiento): FilaResumenPunzonamiento => ({ id: f.id, cara: f.cara, descripcion: f.descripcion, articulo: f.articulo, aprovechamiento: finito(f.aprovechamiento), estado: f.estado, ...cifrasDe(f.fila), ...(f.comb ? { comb: f.comb } : {}) });

/** La fila que manda: la que falla, si falla alguna; si no, la de agotamiento de mayor aprovechamiento. */
function manda(c: ComprobacionPunzonamiento): FilaPunzonamiento | undefined {
  let m: FilaPunzonamiento | undefined;
  const peso = (f: FilaPunzonamiento) => (f.estado === "fail" ? 2 : AGOTAMIENTO.test(f.id) && !f.informativa ? 1 : 0);
  for (const f of c.filas) if (!m || peso(f) > peso(m) || (peso(f) === peso(m) && f.aprovechamiento > m.aprovechamiento)) m = f;
  return m;
}

export function comprobarPunzonamientos(q: Consultas, forjados: Record<string, ArmadoForjado> | undefined, armaduras: ArmadoPunzonamientos | undefined, datos: DatosArmado | undefined, op: OpcionesPunzonamiento = {}): Respuesta<ComprobacionPunzonamientos> {
  return agotar(pasosPunzonamientos(q, forjados, armaduras, datos, op));
}

/** Las demandas de punzonamiento de un pilar ya hechas, por consultas (no dependen del armado). */
const GUARDADAS = new WeakMap<Consultas, Map<string, Respuesta<DemandasPunzonamiento>>>();

/**
 * `demandasPunzonamiento(q, ids)`, pilar a pilar y avisando tras cada uno: las mismas demandas, en el
 * mismo orden (el de los pilares del modelo). Lo que tarda es lo que la losa pasa a cada pilar.
 */
function* demandasPorPilar(q: Consultas, pedidos: readonly string[] | undefined): Generator<Paso, Respuesta<DemandasPunzonamiento>> {
  // CO4-9: las puntas de muro, detrás de los pilares
  const muros = new Set((q.fisico.muros ?? []).map((m) => m.id));
  const esDeMuro = (id: string) => muros.has(id) || (deIdPunta(id) !== null && muros.has(deIdPunta(id)!.muro));
  const hayPuntas = muros.size > 0 && (!pedidos?.length || pedidos.some(esDeMuro));
  const ids = pedidos?.filter((id) => !esDeMuro(id));
  const pilares = pedidos?.length && !ids!.length ? ({ valido: true, valor: { demandas: [], sinUnion: [], combinaciones: 0 }, diagnosticos: [] } satisfies Respuesta<DemandasPunzonamiento>) : yield* demandasDePilares(q, ids);
  if (!pilares.valido || !hayPuntas) return pilares;
  const dePuntas = new Set(pedidos ?? []);
  const puntas = idsPuntas(q).filter((id) => !dePuntas.size || dePuntas.has(id) || dePuntas.has(deIdPunta(id)!.muro));
  let m = GUARDADAS.get(q);
  if (!m) GUARDADAS.set(q, (m = new Map()));
  const junto = { demandas: [...pilares.valor.demandas], sinUnion: [...pilares.valor.sinUnion], combinaciones: pilares.valor.combinaciones };
  let diagnosticos = pilares.diagnosticos;
  for (let i = 0; i < puntas.length; i++) {
    let r = m.get(puntas[i]!);
    if (!r) m.set(puntas[i]!, (r = demandasPuntas(q, [puntas[i]!])));
    if (!r.valido) return r;
    junto.demandas.push(...r.valor.demandas);
    junto.sinUnion.push(...r.valor.sinUnion);
    junto.combinaciones = Math.max(junto.combinaciones, r.valor.combinaciones);
    if (!diagnosticos.length) diagnosticos = r.diagnosticos;
    yield { fase: "lo que la losa pasa a cada punta de muro", hecho: i + 1, total: puntas.length, pieza: puntas[i]! };
  }
  return { valido: true, valor: junto, diagnosticos };
}

function* demandasDePilares(q: Consultas, ids: readonly string[] | undefined): Generator<Paso, Respuesta<DemandasPunzonamiento>> {
  const todos = (q.fisico.pilares ?? []).map((p) => p.id);
  const elegidos = ids?.length ? new Set(ids) : null;
  const lista = elegidos ? todos.filter((id) => elegidos.has(id)) : todos;
  // Sin pilares, o con alguno que no existe: como de una vez (el mismo error)
  if (!lista.length || (ids ?? []).some((id) => !todos.includes(id))) return demandasPunzonamiento(q, ids);
  let m = GUARDADAS.get(q);
  if (!m) GUARDADAS.set(q, (m = new Map()));
  let junto: Respuesta<DemandasPunzonamiento> | undefined;
  for (let i = 0; i < lista.length; i++) {
    const id = lista[i]!;
    let r = m.get(id);
    if (!r) m.set(id, (r = demandasPunzonamiento(q, [id])));
    if (!r.valido) return r;
    // Los avisos son los de las combinaciones: los mismos en todos
    if (!junto) junto = { valido: true, valor: { demandas: [], sinUnion: [], combinaciones: r.valor.combinaciones }, diagnosticos: [...r.diagnosticos] };
    if (junto.valido) {
      junto.valor.demandas.push(...r.valor.demandas);
      junto.valor.sinUnion.push(...r.valor.sinUnion);
    }
    yield { fase: "lo que la losa pasa a cada pilar", hecho: i + 1, total: lista.length, pieza: id };
  }
  return junto!;
}

/** `comprobarPunzonamientos`, avisando tras cada pilar (`pasos.ts`). */
export function* pasosPunzonamientos(q: Consultas, forjados: Record<string, ArmadoForjado> | undefined, armaduras: ArmadoPunzonamientos | undefined, datos: DatosArmado | undefined, op: OpcionesPunzonamiento = {}): Generator<Paso, Respuesta<ComprobacionPunzonamientos>> {
  const d0 = yield* demandasPorPilar(q, op.ids);
  if (!d0.valido) return d0;
  // Fase ZT: el pilar sobre su zapata, que va en el cálculo como una losa, se comprueba con la zapata
  const d = cimentacionDe(q) ? { ...d0, valor: { ...d0.valor, demandas: d0.valor.demandas.filter((x) => !esGenerado(q, x.losa)), sinUnion: d0.valor.sinUnion.filter((x) => !esGenerado(q, x.losa)) } } : d0;
  const diagnosticos: Diagnostico[] = [...d.diagnosticos];
  const pilares: PunzonamientoComprobado[] = [];
  const resumen = { uniones: 0, cumplen: 0, noCumplen: 0, conArmadura: 0, sinArmadoLosa: 0, pendientes: 0, llamadas: 0 };
  const conVigas = new Set<string>();
  const conPlanas = new Set<string>();
  const cimentacion = new Set<string>();
  const sinEfecto: string[] = [];
  const sinCarga: SinUnionPunzonamiento[] = [];
  for (const D of d.valor.demandas) {
    const punta = D.punta && puntaDibujada(D.punta, ladosPunta(D.punta.espesor, D.punta.largo, (0.85 * D.espesor)).lado);
    const base = { pilar: D.pilar, ...(punta ? { punta } : {}), planta: D.planta, losa: D.losa, vigasPlanas: D.vigasPlanas, vigas: D.vigas };
    if (D.vigas.length && !D.punta) conVigas.add(D.pilar);
    if (D.vigasPlanas.length && !D.punta) conPlanas.add(D.pilar);
    if (D.cimentacion) cimentacion.add(D.losa);
    const losa = forjados?.[D.losa];
    if (!losa) {
      pilares.push({ ...base, origen: "sin-armado", cumple: false, aprovechamiento: null, sinArmadura: null, fallan: 0, pendientes: [{ motivo: `la losa ${D.losa} no tiene armado en el proyecto (la resistencia a punzonamiento depende de su armadura de flexión)` }] });
      continue;
    }
    const suya = armaduras?.[D.pilar]?.[D.planta];
    let c: ComprobacionPunzonamiento;
    // La placa sólo cuenta en una unión con un pilar de acero
    const deAcero = !!(D.areas.inferior?.perfil || D.areas.superior?.perfil);
    const escrita = op.placas?.[D.pilar]?.[D.planta];
    if (escrita && !deAcero) sinEfecto.push(`${D.pilar} en ${D.planta}`);
    let placa = deAcero ? escrita : undefined;
    let armadura: ArmaduraPunzonamiento | undefined = suya;
    let origen: PunzonamientoComprobado["origen"] = suya ? "proyecto" : "sin-armadura";
    let extra: Partial<PunzonamientoComprobado> = {};
    // Los cercos que ha puesto el usuario no se proponen: se comprueban
    if (op.proponer && !conFijas(suya)) {
      const p = proponerPunzonamiento(D, armadoPunzonamiento(losa, undefined, datos, placa));
      c = p.comprobacion;
      armadura = p.armadura ?? undefined;
      origen = p.armadura || p.placa ? "propuesto" : "sin-armadura";
      extra = { probados: p.probados, ...(p.placa ? { placaPropuesta: true as const } : {}) };
      placa = p.placa ?? placa;
      if (p.motivo && !c.pendientes.length) c = { ...c, pendientes: [{ motivo: `sin propuesta: ${p.motivo}` }], cumple: false };
    } else c = comprobarPunzonamiento(D, armadoPunzonamiento(losa, suya, datos, placa));
    resumen.llamadas += c.llamadas;
    // Sin combinaciones que carguen el pilar no hay nada que comprobar; si le llegan vigas de más canto que
    // la losa, se dice (la huella toca la losa en un nudo de esquina y casi todo va por las vigas)
    if (!c.casos.length && !c.pendientes.length) {
      const x = D.areas.inferior ?? D.areas.superior;
      if (D.vigas.length && x) {
        const motivo = `la losa ${D.losa} no le pasa carga a ${D.punta ? nombrePunta(D.punta.muro, D.punta.p) : `${D.pilar} por su huella`}, así que no hay punzonamiento que comprobar. Lo que le llega es el cortante de ${D.vigas.length === 1 ? "la viga" : "las vigas"} ${D.vigas.join(", ")}, de más canto que la losa, que se comprueba con ${D.vigas.length === 1 ? "ella" : "ellas"} (Vigas)`;
        sinCarga.push({ pilar: D.pilar, planta: D.planta, losa: D.losa, espesor: D.espesor, reticular: D.reticular, ejes: D.ejes, area: x, vigas: D.vigas, motivo, ...(D.punta ? { punta: D.punta } : {}) });
      }
      continue;
    }
    const m = manda(c);
    const caso = c.casos.find((x) => x.cara === m?.cara) ?? c.casos[0];
    if (punta && caso) punta.lado = ladosPunta(D.punta!.espesor, D.punta!.largo, caso.d / 1000).lado;
    if (op.filas) extra = { ...extra, hipotesis: hipotesis(D, caso, armadura, datos, placa) };
    pilares.push({
      ...base,
      origen,
      ...(armadura ? { armadura } : {}),
      ...(placa ? { placa, ...(caso?.presionPlaca !== undefined ? { porPlaca: true as const } : {}) } : {}),
      ...(armadura || placa ? { texto: [...(placa ? [textoPlaca(placa)] : []), ...(armadura ? [`${textoPunzonamiento(armadura)}${caso?.perimetros ? ` × ${caso.perimetros} perímetros` : ""}`] : [])].join(" · ") } : {}),
      ...(armadura && caso?.perimetros ? { perimetros: caso.perimetros, alcance: caso.alcance! } : {}),
      ...(caso ? { posicion: caso.posicion, cara: caso.cara, beta: caso.beta, VEd: caso.VEd, ...(D.vigasPlanas.length ? { porVigasPlanas: caso.vigasPlanas } : {}), comb: caso.comb, u1: caso.u1Eficaz, d: caso.d } : {}),
      cumple: c.cumple,
      aprovechamiento: m ? finito(m.aprovechamiento) : null,
      sinArmadura: c.casos.length ? c.sinArmadura : null,
      ...(m ? { manda: fila(m) } : {}),
      fallan: c.filas.filter((f) => f.estado === "fail").length,
      pendientes: c.pendientes,
      ...(op.filas ? { filas: c.filas.map(fila) } : {}),
      ...extra,
    });
  }
  for (const p of pilares) {
    resumen.uniones++;
    if (p.origen === "sin-armado") resumen.sinArmadoLosa++;
    if (p.armadura) resumen.conArmadura++;
    if (p.pendientes.length) resumen.pendientes++;
    if (p.cumple) resumen.cumplen++;
    else resumen.noCumplen++;
  }
  if (sinEfecto.length) diagnosticos.push({ codigo: "comprobacion/placa-sin-efecto", severidad: "aviso", mensaje: `Hay una placa en ${sinEfecto.join(", ")}, donde el pilar no es de acero: no cuenta (el área cargada es la sección del pilar).` });
  if (resumen.sinArmadoLosa)
    diagnosticos.push({ codigo: "comprobacion/sin-armado", severidad: "aviso", mensaje: `El punzonamiento de ${resumen.sinArmadoLosa} de ${resumen.uniones} uniones de pilar (o punta de muro) y losa no se comprueba: su losa no tiene armado en el proyecto (armado.forjados); «fem armar» propone uno.` });
  if (conVigas.size || conPlanas.size) {
    const todos = [...new Set([...conVigas, ...conPlanas])].sort();
    diagnosticos.push({
      codigo: "comprobacion/punzonamiento-con-vigas",
      severidad: "info",
      mensaje: `A ${todos.length} de los pilares comprobados les llegan vigas${conPlanas.size ? ` (a ${conPlanas.size}, vigas planas)` : ""}: el punzonamiento se comprueba con todo lo que les pasan la losa y sus vigas planas (las del canto de la losa, que el perímetro crítico cruza), sin contar los cercos de esas vigas. Lo que les llega por las vigas de más canto que la losa es el cortante de la viga, que se comprueba con ella; un pilar metido en el ancho de esas vigas, al que la losa no llega, no tiene comprobación de punzonamiento.`,
      ids: todos,
    });
  }
  if (cimentacion.size)
    diagnosticos.push({ codigo: "comprobacion/punzonamiento-cimentacion", severidad: "info", mensaje: `En las losas de cimentación (${[...cimentacion].sort().join(", ")}) no se descuenta la reacción del terreno dentro del perímetro crítico: del lado de la seguridad.`, ids: [...cimentacion].sort() });
  const rec = datos?.recubrimiento ?? DATOS_ARMADO.recubrimiento;
  const sinUnion: PunzonamientoSinUnion[] = [...d.valor.sinUnion, ...sinCarga].map((s) => {
    const losa = forjados?.[s.losa];
    const f = losa ? flexion(s, armadoPunzonamiento(losa, undefined, datos), "superior", s.area) : null;
    const dUtil = f && !("motivo" in f) && f.d > 0 ? f.d : Math.max(1000 * s.espesor - rec - 12, 0.5 * 1000 * s.espesor);
    return { pilar: s.pilar, ...(s.punta ? { punta: puntaDibujada(s.punta, ladosPunta(s.punta.espesor, s.punta.largo, dUtil / 1000).lado) } : {}), planta: s.planta, losa: s.losa, vigas: s.vigas, motivo: s.motivo, d: dUtil };
  });
  return { valido: true, valor: { pilares, sinUnion, resumen }, diagnosticos };
}

/** El bloque `armado.placas` con las propuestas: las escritas se conservan. */
export function placasPropuestas(c: ComprobacionPunzonamientos, previo: PlacasPunzonamiento | undefined): PlacasPunzonamiento {
  const r: PlacasPunzonamiento = {};
  for (const [id, t] of Object.entries(previo ?? {})) r[id] = { ...t };
  for (const p of c.pilares) if (p.placaPropuesta && p.placa) (r[p.pilar] ??= {})[p.planta] ??= p.placa;
  return r;
}

/** La unión de un pilar (o la punta de un muro) con la losa de una planta: su demanda y el armado con el que se comprueba. */
export function unionPunzonamiento(q: Consultas, pilar: string, planta: string, forjados: Record<string, ArmadoForjado> | undefined, armadura: ArmaduraPunzonamiento | undefined, placa: PlacaPunzonamiento | undefined, datos: DatosArmado | undefined): Respuesta<{ demanda: DemandaPunzonamiento; armado: ReturnType<typeof armadoPunzonamiento> } | null> {
  const d = agotar(demandasPorPilar(q, [pilar]));
  if (!d.valido) return d;
  const demanda = d.valor.demandas.find((x) => x.pilar === pilar && x.planta === planta);
  const losa = demanda && forjados?.[demanda.losa];
  if (!demanda || !losa) return { valido: true, valor: null, diagnosticos: [] };
  const deAcero = !!(demanda.areas.inferior?.perfil || demanda.areas.superior?.perfil);
  return { valido: true, valor: { demanda, armado: armadoPunzonamiento(losa, armadura, datos, deAcero ? placa : undefined) }, diagnosticos: [] };
}

const mm = (x: number) => Math.round(x).toLocaleString("es-ES");
const dos = (x: number) => x.toFixed(2).replace(".", ",");

/**
 * Las hipótesis de partida de la comprobación de una unión, en palabras: qué demanda se toma, la
 * posición y por qué, el canto útil, el perímetro crítico, β, la armadura de flexión que cuenta y lo
 * que no se comprueba aquí. Los números son los de la comprobación (la cara que manda).
 */
function hipotesis(D: DemandaPunzonamiento, caso: CasoPunzonamiento | undefined, cercos: ArmaduraPunzonamiento | undefined, datos: DatosArmado | undefined, placa?: PlacaPunzonamiento): string[] {
  if (D.punta) return hipotesisPunta(D, caso, cercos, datos);
  const r: string[] = [];
  const lista = (v: readonly string[]) => `${v.length === 1 ? "la viga" : "las vigas"} ${v.join(", ")}`;
  r.push(`Demanda: lo que la losa ${D.losa}${D.vigasPlanas.length ? ` y ${D.vigasPlanas.length === 1 ? "la viga plana" : "las vigas planas"} ${D.vigasPlanas.join(", ")} pasan` : " pasa"} al pilar (la fuerza vertical y los dos momentos), en cada combinación de ELU; manda la de mayor β·VEd${caso ? ` (${caso.comb}: VEd = ${dos(caso.VEd)} kN)` : ""}.${D.vigasPlanas.length ? ` Las vigas planas tienen el canto de la losa y el perímetro crítico las cruza: su carga cuenta, y sus cercos, no.` : ""}${D.vigas.length ? ` Lo que le llega por ${lista(D.vigas)}, de más canto que la losa, no cuenta: es su cortante, que se comprueba con ${D.vigas.length === 1 ? "ella" : "ellas"}.` : ""}`);
  if (!caso) return r;
  const area = caso.tramo === "inferior" ? (D.areas.inferior ?? D.areas.superior) : (D.areas.superior ?? D.areas.inferior);
  r.push(caso.cara === "superior" ? `La losa cuelga del pilar: tracciona la cara superior y el área cargada es la ${placa && area?.perfil ? "placa" : "sección"} del tramo de debajo${area ? ` (${area.seccion})` : ""}.` : `El pilar carga sobre la losa (apeado o en una losa de cimentación): tracciona la cara inferior y el área cargada es la ${placa && area?.perfil ? "placa" : "sección"} del tramo de encima${area ? ` (${area.seccion})` : ""}.`);
  if (caso.presionPlaca !== undefined && placa) {
    r.push(`El pilar es de acero: el área cargada es su placa (${placa.a} × ${placa.b} × ${placa.t} mm, centrada en el perfil), que carga entera si su espesor basta para la presión que recibe (${dos(caso.presionPlaca)} MPa como mucho). No se comprueban la soldadura del perfil a la placa ni los anclajes que pasan el momento.`);
    const cr = caso.resultado.cruceta;
    if (cr) r.push(`Cruceta UPN ${cr.upnSize} (${cr.steelGrade}): MRd = ${dos(cr.MRd)} kN·m y Vpl,Rd = ${dos(cr.VplRd)} kN por perfil, como dato. La comprobación es la de la placa sola: el reparto de la cruceta no se cuenta.`);
  }
  const nombre = { interior: "interior", borde: "de borde", esquina: "de esquina" }[caso.posicion];
  const caras = area?.caras.map((c) => (Number.isFinite(c.distancia) ? `${mm(1000 * c.distancia)} mm` : "—")).join(", ");
  r.push(`Posición: pilar ${nombre}. Una cara tiene el borde libre si el borde del forjado queda a menos de c∥/2 + π·d de ella (el perímetro que muere en el borde es más corto que el cerrado; CE A19 §6.4.2(4)).${caras ? ` Distancia de cada cara al borde: ${caras}.` : ""}${caso.posicion !== "interior" ? " El área se prolonga hasta el borde, como si el pilar estuviera enrasado." : ""}`);
  r.push(`Canto útil d = ${mm(caso.d)} mm: el canto de la losa (${mm(1000 * D.espesor)} mm) menos el recubrimiento (${mm(datos?.recubrimiento ?? DATOS_ARMADO.recubrimiento)} mm) y las barras de la cara ${caso.cara}, media de las dos direcciones (la Y por dentro de la X).`);
  r.push(`Perímetro crítico a 2·d = ${mm(2 * caso.d)} mm de la cara del pilar: u1 = ${mm(caso.u1)} mm${Math.abs(caso.u1Eficaz - caso.u1) > 1 ? `; sin lo que tapan los huecos a menos de 6·d o cae fuera del forjado, ${mm(caso.u1Eficaz)} mm (entra por β)` : ""}.`);
  r.push(`β = ${dos(caso.beta)}, de la fórmula general (CE A19 §6.4.3) con los momentos que ${D.vigasPlanas.length ? "la losa y sus vigas planas pasan" : "la losa pasa"} al pilar respecto al centro del área${caso.posicion === "interior" ? "" : `; en ${nombre === "de borde" ? "un pilar de borde" : "un pilar de esquina"}, u1/u1* más la excentricidad que no cubre`}.`);
  r.push(`Armadura de flexión que cuenta: la de la cara ${caso.cara}, media en el ancho del pilar más 3·d a cada lado (CE A19 §6.4.4(1)): ${mm(caso.as[0])} mm²/m según X y ${mm(caso.as[1])} mm²/m según Y${D.reticular ? " (la parrilla de los ábacos y los refuerzos de ábaco que pasan por el pilar)" : " (la base y los refuerzos que pasan por el pilar)"}, como una malla de cuantía √(ρx·ρy).`);
  if (D.reticular) r.push("En un reticular el perímetro crítico tiene que caber en el ábaco (y uout, si hace falta armadura). Los nervios a la salida del ábaco se comprueban en Losas.");
  if (D.cimentacion) r.push("En una losa de cimentación no se descuenta la reacción del terreno dentro del perímetro: del lado de la seguridad.");
  const vRdc = caso.resultado.vRdc;
  const vEd = caso.resultado.vEd;
  r.push(cercos ? `Con cercos: ${textoPunzonamiento(cercos)}; mandan vRd,cs (≤ 1,5·vRd,c) y vRd,max en la cara del pilar.` : vEd <= vRdc ? `Sin armadura de punzonamiento: vEd = ${dos(vEd)} MPa ≤ vRd,c = ${dos(vRdc)} MPa, así que no hace falta.` : `Sin armadura de punzonamiento no basta: vEd = ${dos(vEd)} MPa > vRd,c = ${dos(vRdc)} MPa.`);
  return r;
}

/** Las de la punta de un muro (CO4-9). */
function hipotesisPunta(D: DemandaPunzonamiento, caso: CasoPunzonamiento | undefined, cercos: ArmaduraPunzonamiento | undefined, datos: DatosArmado | undefined): string[] {
  const P = D.punta!;
  const r: string[] = [];
  const lado = caso && ladosPunta(P.espesor, P.largo, caso.d / 1000);
  r.push(`Demanda: lo que la losa ${D.losa}${D.vigasPlanas.length ? ` y las vigas planas ${D.vigasPlanas.join(", ")} dejan` : " deja"} en el muro ${P.muro} desde su punta${lado ? ` hasta ${mm(1000 * lado.lado)} mm de ella` : ""}, en cada combinación de ELU${caso ? ` (${caso.comb}: VEd = ${dos(caso.VEd)} kN)` : ""}. Casi todo entra por la misma punta.${D.vigas.length ? ` Lo que llega por ${D.vigas.length === 1 ? "la viga" : "las vigas"} ${D.vigas.join(", ")}, de más canto que la losa, no cuenta: es su cortante, que se comprueba en Vigas.` : ""}`);
  r.push("El Código Estructural no dice cómo se comprueba la punta de un muro. Se aplica su método (CE A19 §6.4) con las reglas del anejo nacional alemán de la EN 1992-1-1, la norma de la que sale el Anejo 19: qué trozo de muro cuenta y el valor de β.");
  if (!caso || !lado) return r;
  r.push(`Área cargada: el frente del muro (${mm(1000 * lado.frente)} mm, como mucho 3·d) y ${mm(1000 * lado.lado)} mm a cada cara, el menor de su espesor y 3·d menos medio frente.`);
  r.push(`Canto útil d = ${mm(caso.d)} mm: el canto de la losa (${mm(1000 * D.espesor)} mm) menos el recubrimiento (${mm(datos?.recubrimiento ?? DATOS_ARMADO.recubrimiento)} mm) y las barras de la cara ${caso.cara}, media de las dos direcciones.`);
  r.push(`Perímetro crítico a 2·d = ${mm(2 * caso.d)} mm, abierto hacia el muro: ${mm(caso.u1Eficaz)} mm${caso.posicion === "esquina" ? ", con losa sólo por un lado del muro (por el otro, un borde o un hueco)" : ""}, sin lo que cae fuera de la losa o tapa un hueco a menos de 6·d.`);
  r.push(`β = ${dos(caso.beta)}, fijo: ${caso.beta > 1.4 ? "el de un pilar de esquina, porque el muro sólo tiene losa por un lado" : "el de la punta de un muro"}.`);
  r.push(`Armadura de flexión que cuenta: la de la cara ${caso.cara}, media en el ancho del área más 3·d a cada lado (CE A19 §6.4.4(1)): ${mm(caso.as[0])} mm²/m según X y ${mm(caso.as[1])} mm²/m según Y.`);
  if (D.reticular) r.push("En un reticular el perímetro crítico tiene que caber en el ábaco (y uout, si hace falta armadura).");
  const { vRdc, vEd } = caso.resultado;
  r.push(cercos ? `Con cercos: ${textoPunzonamiento(cercos)}, alrededor de la punta.` : vEd <= vRdc ? `Sin armadura de punzonamiento: vEd = ${dos(vEd)} MPa ≤ vRd,c = ${dos(vRdc)} MPa, así que no hace falta.` : `Sin armadura de punzonamiento no basta: vEd = ${dos(vEd)} MPa > vRd,c = ${dos(vRdc)} MPa.`);
  return r;
}

/** El bloque `armado.punzonamiento` con lo propuesto: donde se propone, lo de antes se sustituye (o se quita, si ya no hace falta). */
export function armadoPropuestoPunzonamiento(c: ComprobacionPunzonamientos, previo: ArmadoPunzonamientos | undefined): ArmadoPunzonamientos {
  const r: ArmadoPunzonamientos = {};
  for (const [id, t] of Object.entries(previo ?? {})) r[id] = { ...t };
  for (const p of c.pilares) {
    // (los cercos fijados por el usuario salen como del proyecto: se quedan)
    if (p.origen === "sin-armado" || conFijas(r[p.pilar]?.[p.planta])) continue;
    if (p.origen === "propuesto" && p.armadura) (r[p.pilar] ??= {})[p.planta] = p.armadura;
    else if (r[p.pilar]) delete r[p.pilar]![p.planta];
  }
  for (const id of Object.keys(r)) if (!Object.keys(r[id]!).length) delete r[id];
  return r;
}
