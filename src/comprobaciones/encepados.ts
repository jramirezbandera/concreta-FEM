/**
 * Fase EP (`docs/fem3d/encepados.md` §7): los encepados de micropilotes de los pilares de la obra,
 * comprobados o propuestos, con el micropilote común (EP-c) y las vigas de cimentación que les llegan.
 *
 * - **Quién lleva encepado:** los pilares de `armado.encepados`. Con `todos`, al proponer y si no hay
 *   ninguno escrito, todos los que llegan a la cimentación y no tienen zapata.
 * - **Las vigas** (`armado.vigasCimentacion`) con algún extremo en un encepado se comprueban aquí, no con
 *   las zapatas: el axil de atado de la NCSE-02 y, si el encepado es de dos micropilotes y la viga va de
 *   lado a él, el momento que no aguantan (EP-b), que la viga lleva hasta el otro pilar.
 * - **El cálculo no cambia:** la base del pilar sigue empotrada (EP-h).
 *
 * Todo sale de `Consultas`; aquí no se aplica ningún factor a mano.
 */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ObraProyecto } from "../agente/obra.ts";
import type { Consultas, Respuesta } from "../compilador/consultas.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import { contornoZapata, DATOS_ARMADO, salida, textoVigaCimentacion, type VigaCimentacion, type Zapata } from "./armado.ts";
import { aPlanta, encepadoCompleto, textoEncepado, textoMicropilote, type Encepado, type EncepadoCompleto, type MicropiloteProyecto } from "./armadoEncepados.ts";
import { PLACAS, elegirMicropilote, pesoTubo, proponerEncepado, separacionMinima, type AlternativaMicropilote, type PropuestaEncepado } from "./armar/encepados.ts";
import { comprobarEncepado, type ComprobacionEncepado, type Contexto, type DatosEncepado, type FilaEncepado, type Reaccion, type Transversal } from "./comprobar/encepados.ts";
import { demandasZapata, pilaresConZapata, type DemandasZapata } from "./demandas/zapatas.ts";
import type { DemandasVano, ExtremoViga } from "./demandas/vigas.ts";
import type { EncepadoCorrido } from "./armadoEncepadoCorrido.ts";
import type { PropuestaCorrido } from "./armar/encepadoCorrido.ts";
import { encepadoCorridoCompleto } from "./armadoEncepadoCorrido.ts";
import { Corridos, avisoEmpujeCorridos, murosConEncepado, type CorridoComprobado, type VerEncepado } from "./encepadosCorridos.ts";
import { conFijas, conMarcas, esFija } from "./fijas.ts";
import { capacidadMicropilote, faltaTerreno, obraMicropilotes, type Capacidad, type ObraMicropilotes } from "./micropilotes.ts";
import { agotar, type Paso } from "./pasos.ts";
import { comprobarVigaCimentacion, proponerVigaCimentacion, vigaCompleta, type AxilAtado, type ComprobacionVigaCimentacion, type DemandasVigaCimentacion } from "./vigasAtado.ts";
import { FCK_ZAPATA } from "./zapatas.ts";

type Vec2 = [number, number];

/** Una viga va de lado a un encepado de dos si no se separa de la perpendicular a su fila más que esto, grados. */
export const ANGULO_VIGA = 15;

export interface EncepadoComprobado {
  pilar: string;
  planta: string;
  origen: "proyecto" | "propuesto" | "sin-encepado";
  encepado?: Encepado;
  texto?: string;
  hormigon: string;
  cumple: boolean;
  /** El de la fila que manda; null si falla sin cociente o no se ha comprobado. */
  aprovechamiento: number | null;
  manda?: Omit<FilaEncepado, "aprovechamiento"> & { aprovechamiento: number | null };
  fallan: number;
  pendientes: { motivo: string }[];
  /** Cada micropilote, en planta (m), con la mayor y la menor de sus reacciones de cálculo (kN; negativa, tira). */
  micropilotes?: { punto: Vec2; maxima: number; minima: number }[];
  maxima?: Reaccion;
  minima?: Reaccion;
  /** Lo que resiste cada uno a esa cota, kN. */
  resiste?: { compresion: number; traccion: number | null };
  /** La planta del encepado y sus lados (ejes de la sección del pilar), m. */
  contorno?: Vec2[];
  lados?: [number, number];
  /** Con dos micropilotes: el momento de lado de cálculo, kN·m, y las vigas que se lo llevan. */
  deLado?: { momento: number; vigas: string[] };
  /** EP-b: con dos bastaría si una viga se llevara este momento de lado, kN·m. */
  conVigas?: { momento: number };
  filas?: (Omit<FilaEncepado, "aprovechamiento"> & { aprovechamiento: number | null })[];
  probados?: number;
}

export interface VigaEncepadoComprobada {
  id: string;
  de: string;
  a: string;
  origen: "proyecto" | "propuesto" | "sin-viga";
  viga?: VigaCimentacion;
  texto?: string;
  hormigon: string;
  luz: number;
  cumple: boolean;
  aprovechamiento: number | null;
  manda?: { id: string; descripcion: string; comb?: string };
  fallan: number;
  pendientes: { motivo: string }[];
  axil?: AxilAtado;
  /** kN·m: el mayor que le deja un encepado de dos. */
  momento?: number;
  /** Lo que cada encepado (o zapata) tapa de ella desde el eje de su pilar, y lo que sale por el otro lado, m. */
  caras: [number, number];
  fuera: [number, number];
  planta: string;
  /** Los ejes de sus pilares, en planta, m. */
  eje: [Vec2, Vec2];
  fck: number;
  /** kN: el mayor cortante que le dan los encepados de dos. */
  cortante?: number;
  filas?: ComprobacionVigaCimentacion["filas"];
}

export interface ComprobacionEncepados {
  encepados: EncepadoComprobado[];
  resumen: { encepados: number; cumplen: number; noCumplen: number; sinEncepado: number; micropilotes: number; metros?: number; hormigon: number; /** EP4: los de los muros (van también en los micropilotes, los metros y el hormigón). */ corridos?: { muros: number; cumplen: number; noCumplen: number; sinEncepado: number } };
  /** El micropilote de la obra, con lo que resiste bajo el encepado más alto. */
  micropilote?: { origen: "proyecto" | "propuesto"; micropilote: MicropiloteProyecto; texto: string; capacidad?: Capacidad; kgTubo?: number; alternativas?: AlternativaMicropilote[] };
  vigas?: VigaEncepadoComprobada[];
  /** EP4: los encepados corridos de los muros. */
  corridos?: CorridoComprobado[];
}

export interface OpcionesEncepados {
  /** Sólo estos pilares y estos muros. */
  ids?: readonly string[];
  proponer?: boolean;
  /** Al proponer, y si no hay ningún encepado escrito: todos los pilares que llegan a la cimentación sin zapata. */
  todos?: boolean;
  /** Al proponer: lo que el proyecto ya da entero se comprueba y no se propone. */
  conservar?: boolean;
  filas?: boolean;
  /** Al proponer: sólo esta viga de cimentación (los encepados se comprueban como están). */
  soloViga?: string;
  /** JU5: con qué se comprueba cada encepado, muro y viga, con sus filas recién hechas (la justificación). */
  ver?: VerEncepado;
}

export function comprobarEncepados(q: Consultas, armado: ArmadoProyecto | undefined, obra: ObraProyecto | undefined, op: OpcionesEncepados = {}): Respuesta<ComprobacionEncepados> {
  return agotar(pasosEncepados(q, armado, obra, op));
}

const finito = (x: number) => (Number.isFinite(x) ? x : null);
/** La fila que manda: la que falla; si no, la de mayor aprovechamiento de las que tienen combinación. */
function manda(filas: readonly FilaEncepado[]): FilaEncepado | undefined {
  const peso = (f: FilaEncepado) => (f.estado === "fail" ? 2 : !f.informativa && f.comb ? 1 : 0);
  return filas.reduce<FilaEncepado | undefined>((m, f) => (!m || peso(f) > peso(m) || (peso(f) === peso(m) && f.aprovechamiento > m.aprovechamiento) ? f : m), undefined);
}
const fila = (f: FilaEncepado) => ({ ...f, aprovechamiento: finito(f.aprovechamiento) });
const mayor = (t: Transversal): number => Math.max(...t.elu.map((x) => Math.max(Math.abs(x.max), Math.abs(x.min))));
/** En planta, una dirección de los ejes de la sección del pilar. */
const girada = (D: DemandasZapata, v: readonly [number, number]): Vec2 => aPlanta({ punto: [0, 0], giro: D.giro }, v);

/** `comprobarEncepados`, por pasos: avisa tras cada encepado. */
export function* pasosEncepados(q: Consultas, armado: ArmadoProyecto | undefined, obra: ObraProyecto | undefined, op: OpcionesEncepados = {}): Generator<Paso, Respuesta<ComprobacionEncepados>> {
  const escritos = armado?.encepados ?? {};
  const O = obraMicropilotes(obra);
  const llegan = pilaresConZapata(q);
  const enCombinada = new Set(Object.values(armado?.zapatasCombinadas ?? {}).flatMap((z) => z?.pilares ?? []));
  const enMuro = new Set<string>();
  for (const w of q.fisico.muros ?? []) {
    const r = q.pilaresEnBaseMuro(w.id);
    if (r.valido) for (const p of r.valor) enMuro.add(p.pilar);
  }
  const corridosEscritos = armado?.encepadosCorridos ?? {};
  const nuevos = !!op.proponer && (op.todos ?? false) && (!!op.ids || !(Object.keys(escritos).length || Object.keys(corridosEscritos).length));
  const idsMuros = murosConEncepado(q).filter((id) => (!op.ids || op.ids.includes(id)) && (id in corridosEscritos || (nuevos && !armado?.zapatasCorridas?.[id])));
  const ids = llegan.filter((id) => (!op.ids || op.ids.includes(id)) && (id in escritos || (nuevos && !armado?.zapatas?.[id] && !enCombinada.has(id) && !enMuro.has(id))));
  const diagnosticos: Diagnostico[] = [];
  const valor: ComprobacionEncepados = { encepados: [], resumen: { encepados: 0, cumplen: 0, noCumplen: 0, sinEncepado: 0, micropilotes: 0, hormigon: 0 } };
  if (!ids.length && !idsMuros.length) return { valido: true, valor, diagnosticos };

  const materiales = new Map(q.fisico.materiales.map((m) => [m.id, m]));
  const hormigonDe = (id: string | undefined): { fck: number; nombre: string; defecto: boolean } => {
    const m = materiales.get(id ?? obra?.materiales?.zapatas ?? "");
    return m?.tipo === "hormigon" ? { fck: m.fck, nombre: m.id, defecto: false } : { fck: FCK_ZAPATA, nombre: `HA-${FCK_ZAPATA}`, defecto: true };
  };
  const datosDe = (e: Encepado | EncepadoCorrido | undefined): DatosEncepado => ({
    fck: hormigonDe(e?.material).fck,
    fyk: obra?.armado?.fyk ?? DATOS_ARMADO.fyk,
    recubrimiento: obra?.armado?.recubrimientoZapatas ?? DATOS_ARMADO.recubrimientoZapatas,
    tierras: e?.tierras ?? obra?.terreno?.tierras ?? 0,
    pesoEspecifico: obra?.terreno?.pesoEspecifico ?? 18,
  });
  const demandas = new Map<string, DemandasZapata>();
  const demandasDe = (id: string): DemandasZapata | undefined => {
    if (!demandas.has(id) && llegan.includes(id)) {
      const r = demandasZapata(q, id);
      if (r.valido) demandas.set(id, r.valor);
    }
    return demandas.get(id);
  };
  for (const id of ids) {
    const r = demandasZapata(q, id);
    if (!r.valido) return r;
    demandas.set(id, r.valor);
    for (const x of r.diagnosticos) if (!diagnosticos.some((y) => y.codigo === x.codigo && y.mensaje === x.mensaje)) diagnosticos.push(x);
  }

  // EP4: los de los muros
  const rc = idsMuros.length ? Corridos.de({ q, escritos: corridosEscritos, ids: idsMuros, obra, armadoMuros: armado?.muros, datosDe, hormigonDe, perforacion: O.datos.perforacion }) : null;
  if (rc && !rc.valido) return rc;
  const corridos = rc?.valido ? rc.valor : null;
  for (const x of corridos?.diagnosticos ?? []) if (!diagnosticos.some((y) => y.codigo === x.codigo && y.mensaje === x.mensaje)) diagnosticos.push(x);

  // ─── Las vigas que llegan a un encepado ───────────────────────────────────────────────────────
  const deZapata = new Set(Object.entries(armado?.zapatas ?? {}).flatMap(([e, z]) => (z?.centradoras ?? []).map((i) => [e, i].sort().join("|"))));
  const esEncepado = (id: string) => id in escritos || ids.includes(id);
  const vigas = Object.entries(armado?.vigasCimentacion ?? {}).filter(([, v]) => v && (esEncepado(v.de) || esEncepado(v.a)) && !deZapata.has([v.de, v.a].sort().join("|")));
  const punto = (id: string): Vec2 | null => {
    const D = demandasDe(id);
    if (D) return [D.punto[0]!, D.punto[1]!];
    const p = q.fisico.pilares?.find((x) => x.id === id);
    return p ? [p.x, p.y] : null;
  };
  /** Las vigas que van de lado a un encepado de dos con ese giro, y si van hacia su lado positivo. */
  const deLado = (id: string, giro: 0 | 90): { viga: string; signo: 1 | -1; cos: number }[] => {
    const D = demandasDe(id);
    if (!D) return [];
    const u = girada(D, giro === 90 ? [1, 0] : [0, 1]);
    return vigas.flatMap(([vid, v]) => {
      if (v.de !== id && v.a !== id) return [];
      const [p, o] = [punto(id), punto(v.de === id ? v.a : v.de)];
      if (!p || !o) return [];
      const L = Math.hypot(o[0] - p[0], o[1] - p[1]);
      const c = L > 0 ? ((o[0] - p[0]) * u[0] + (o[1] - p[1]) * u[1]) / L : 0;
      return Math.abs(c) >= Math.cos((ANGULO_VIGA * Math.PI) / 180) ? [{ viga: vid, signo: (c > 0 ? 1 : -1) as 1 | -1, cos: Math.abs(c) }] : [];
    });
  };
  // Con sismo, cada viga ata: la mayor horizontal de sus dos pilares (NCSE-02 §4.3.2)
  const axiles = new Map<string, AxilAtado | null>();
  const axilDe = (id: string): AxilAtado | null => {
    if (axiles.has(id)) return axiles.get(id)!;
    let m: AxilAtado | null = null;
    for (const c of demandasDe(id)?.cargas(0).elu ?? []) {
      const H = c.situacion === "ELU-SIS" ? Math.hypot(c.Hx, c.Hy) : 0;
      if (H > (m?.valor ?? 0)) m = { valor: H, comb: c.comb, pilar: id };
    }
    axiles.set(id, m);
    return m;
  };
  /** Los encepados ya hechos: el suyo y lo que ha salido. */
  const hechos = new Map<string, { D: DemandasZapata; e: Encepado; c: ComprobacionEncepado }>();
  const caraDe = (id: string, d: Vec2): number => {
    const x = hechos.get(id);
    if (x && x.c.contorno.length) return salida(x.c.contorno.map((p) => aPlanta(x.D, p)), x.D.punto, d);
    // Hasta la zapata del otro pilar, si no va sobre micropilotes
    const [z, D] = [armado?.zapatas?.[id], demandasDe(id)];
    return D && z?.B !== undefined && z.L !== undefined ? salida(contornoZapata(D, z as Zapata & { B: number; L: number }), D.punto, d) : 0;
  };
  /** Lo que lleva una viga, con los momentos de lado de los encepados de dos de sus extremos (`de` probar: uno que aún no está hecho). */
  const demandasViga = (vid: string, v: VigaCimentacion, probar?: { pilar: string; giro: 0 | 90; t: Transversal }): DemandasVigaCimentacion | null => {
    const [A, B] = [punto(v.de), punto(v.a)];
    if (!A || !B) return null;
    const luz = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (!(luz > 0)) return null;
    const dir: Vec2 = [(B[0] - A[0]) / luz, (B[1] - A[1]) / luz];
    const [caraA, caraB] = [caraDe(v.de, dir), caraDe(v.a, [-dir[0], -dir[1]])];
    // Lo que da cada extremo: positivo, tracciona arriba (levanta la viga junto al encepado)
    const extremos = [v.de, v.a].flatMap((p) => {
      const x = probar?.pilar === p ? { giro: probar.giro, t: probar.t } : hechos.get(p)?.c.transversal ? { giro: hechos.get(p)!.e.giro ?? 0, t: hechos.get(p)!.c.transversal! } : null;
      if (!x) return [];
      const l = deLado(p, x.giro as 0 | 90);
      const yo = l.find((y) => y.viga === vid);
      // Entre las que van de lado (una a cada lado del pilar), a partes iguales
      return yo ? [{ k: yo.signo / (l.length * yo.cos), t: x.t }] : [];
    });
    const [ax, bx] = [axilDe(v.de), axilDe(v.a)];
    const d: DemandasVigaCimentacion = { id: vid, de: v.de, a: v.a, tipo: "atado", luz, caraDe: caraA, caraA: caraB, conCp: (demandasDe(v.de) ?? demandasDe(v.a))?.combinarEscalar!(new Float64Array(q.casos.length)).cp.length !== 0, axil: (ax?.valor ?? 0) >= (bx?.valor ?? 0) ? ax : bx, pendientes: [] };
    if (!extremos.length) return d;
    const nulo: ExtremoViga = { valor: 0, s: caraA, comb: "", esfuerzos: [0, 0, 0, 0, 0, 0] };
    const de = (g: "elu" | "cp", signo: 1 | -1, solo?: string) => {
      // signo +1, abajo (My > 0); −1, arriba. Los dos extremos no se suman: el momento es lineal entre ellos
      let [M, comb, V] = [0, "", 0];
      const n = extremos[0]!.t[g].length;
      for (let i = 0; i < n; i++) {
        let [m, suma] = [0, 0];
        for (const x of extremos) {
          const c = x.t[g][i]!;
          if (solo && c.situacion !== solo) continue;
          const arriba = Math.max(x.k * c.max, x.k * c.min);
          const abajo = -Math.min(x.k * c.max, x.k * c.min);
          m = Math.max(m, signo > 0 ? abajo : arriba);
          suma += Math.max(arriba, abajo, 0);
        }
        if (m > M) [M, comb] = [m, extremos[0]!.t[g][i]!.comb];
        V = Math.max(V, suma / luz);
      }
      return { M, comb, V };
    };
    const [arriba, abajo] = [de("elu", -1), de("elu", 1)];
    const V = Math.max(arriba.V, abajo.V);
    const ext = (x: { M: number; comb: string }, s: 1 | -1): ExtremoViga => ({ valor: s * x.M, s: caraA, comb: x.comb, esfuerzos: [0, 0, V, 0, s * x.M, 0] });
    const cp = d.conCp ? { inf: ext(de("cp", 1), 1), sup: ext(de("cp", -1), -1) } : null;
    const [desde, hasta] = [caraA, luz - caraB];
    const F = [0, 0.25, 0.75, 1];
    const modelo: DemandasVano = {
      indice: 0,
      desde,
      hasta,
      apoyos: [v.de, v.a],
      torsionEquilibrio: false,
      zonas: (["inicio", "centro", "fin"] as const).map((zona, k) => ({ zona, desde: desde + F[k]! * (hasta - desde), hasta: desde + F[k + 1]! * (hasta - desde), positivo: ext(abajo, 1), negativo: ext(arriba, -1), cortante: { valor: V, s: desde, comb: arriba.M >= abajo.M ? arriba.comb : abajo.comb, esfuerzos: [0, 0, V, 0, arriba.M >= abajo.M ? -arriba.M : abajo.M, 0] }, torsion: nulo, cpPositivo: cp?.inf ?? null, cpNegativo: cp?.sup ?? null })),
      empotramiento: [null, null],
      flecha: null,
    };
    const [ss, si] = [de("elu", -1, "ELU-SIS"), de("elu", 1, "ELU-SIS")];
    if (!(hasta - desde > 0.05)) d.pendientes.push("entre los dos encepados no queda viga (se tocan o se pisan)");
    return { ...d, modelo, flexionSismo: { ...(ss.M > 0 ? { superior: { Md: ss.M, Vd: ss.V, comb: ss.comb } } : {}), ...(si.M > 0 ? { inferior: { Md: si.M, Vd: si.V, comb: si.comb } } : {}) } };
  };
  const vigaDe = new Map(vigas);
  /** ¿Se lleva alguna viga el momento de lado? Con su armado, comprobada; al proponer, la que se propone. */
  const hayViga = (pilar: string, giro: 0 | 90, t: Transversal, proponiendo: boolean): string | null => {
    const l = deLado(pilar, giro);
    if (!l.length) return "ninguna viga de cimentación (armado.vigasCimentacion) va de lado a su fila de dos micropilotes";
    for (const x of l) {
      const v = vigaDe.get(x.viga)!;
      const d = demandasViga(x.viga, v, { pilar, giro, t });
      const fck = hormigonDe(v.material).fck;
      if (!d) return `la viga ${x.viga} no tiene sus dos pilares`;
      if (vigaCompleta(v) && (!proponiendo || !!op.conservar)) {
        if (!comprobarVigaCimentacion(d, v.b, v.h, fck, v.armado, obra?.armado).cumple) return `la viga ${x.viga} no aguanta el momento de lado`;
      } else if (!proponiendo) return `la viga ${x.viga} no tiene su sección o su armado`;
      else if (!proponerVigaCimentacion(d, previaViga(v), fck, obra?.armado).viga) return `ninguna sección de la tabla aguanta en la viga ${x.viga} el momento de lado`;
    }
    return null;
  };

  // ─── El micropilote de la obra ────────────────────────────────────────────────────────────────
  const falta = faltaTerreno(O);
  const previo = armado?.micropilote;
  const conTope = !!O.datos.tope;
  const listo = (m: MicropiloteProyecto | undefined) => !!m && m.placa !== undefined && (conTope || (m.tubo !== undefined && m.longitud !== undefined));
  let micro = previo;
  let origenMicro: "proyecto" | "propuesto" = "proyecto";
  let alternativas: AlternativaMicropilote[] | undefined;
  let motivoMicro: string | undefined;
  let porque: Record<string, string> = {};
  const cache = new Map<string, Capacidad | { motivo: string }>();
  const contexto = (m: MicropiloteProyecto | undefined): Contexto => ({
    O,
    micropilote: m,
    capacidad: (z) => {
      const k = `${m?.tubo?.de}|${m?.tubo?.e}|${m?.longitud}|${Math.round(z * 1000)}`;
      let c = cache.get(k);
      if (!c) cache.set(k, (c = capacidadMicropilote(O, m?.tubo, m?.longitud, z)));
      return c;
    },
  });
  const proponer = (id: string): boolean => !!op.proponer && !op.soloViga && !(op.conservar && encepadoCompleto(escritos[id]));
  const proponerDe = (id: string, cx: Contexto): PropuestaEncepado => {
    const D = demandas.get(id)!;
    // Sin su tubo no hay fuerza horizontal que comprobar: se dice en lo pendiente
    return proponerEncepado(D, escritos[id], cx, datosDe(escritos[id]), { dos: (giro) => deLado(id, giro).length > 0, viga: (t) => hayViga(id, t.hacia[0] ? 90 : 0, t, true) === null });
  };
  const propuestas = new Map<string, PropuestaEncepado>();
  const porProponer = ids.filter(proponer);
  const propuestasMuros = new Map<string, PropuestaCorrido>();
  const murosPorProponer = corridos && op.proponer && !op.soloViga ? corridos.ids.filter((id) => !(op.conservar && encepadoCorridoCompleto(corridosEscritos[id]))) : [];
  if (!falta && op.proponer && (porProponer.length || murosPorProponer.length)) {
    // Con sólo algunos pilares, o si se conserva lo escrito, el que ya hay: los demás dependen de él
    const mantener = listo(previo) && (!!op.ids || !!op.conservar);
    if (!mantener) {
      micro = { ...(conTope ? {} : { ...(O.datos.tubo ? { tubo: O.datos.tubo } : esFija(previo, "tubo") && previo?.tubo ? { tubo: previo.tubo } : {}), ...(esFija(previo, "longitud") && previo?.longitud !== undefined ? { longitud: previo.longitud } : {}) }), ...(esFija(previo, "placa") && previo?.placa !== undefined ? { placa: previo.placa } : {}) };
      if (!conTope) {
        const x = elegirMicropilote(ids.map((id) => demandas.get(id)!), O, conMarcas(micro, previo), (p, g) => deLado(p, g).length > 0, escritos, corridos?.elegir(micro.placa) ?? []);
        if ("motivo" in x) motivoMicro = x.motivo;
        else {
          alternativas = x.alternativas;
          porque = x.porque;
          micro = { ...micro, tubo: x.tubo, longitud: x.longitud };
        }
      }
      if (!motivoMicro) {
        origenMicro = "propuesto";
        // La placa: la menor con la que salen los mismos micropilotes y no más de un 10 % de hormigón de más
        const lista = micro.placa !== undefined ? [micro.placa] : PLACAS.filter((p) => p >= O.datos.perforacion);
        let mejor: { placa: number; p: Map<string, PropuestaEncepado>; w: Map<string, PropuestaCorrido>; sin: number; n: number; V: number } | null = null;
        let vMejor = Infinity;
        for (const placa of [...lista].reverse()) {
          const cx = contexto({ ...micro, placa });
          const p = new Map<string, PropuestaEncepado>();
          for (const id of porProponer) {
            p.set(id, proponerDe(id, cx));
            yield { fase: `propuesta con placa de ${placa} mm (${lista.length - lista.indexOf(placa)} de ${lista.length})`, hecho: p.size, total: porProponer.length, pieza: id };
          }
          const w = corridos && murosPorProponer.length ? yield* corridos.proponer(murosPorProponer, cx) : new Map<string, PropuestaCorrido>();
          const v = [...p.values()];
          const u = [...w].map(([id, y]) => ({ sin: !y.encepado, n: y.planta?.micropilotes.length ?? 0, V: y.encepado && y.planta ? y.planta.b * y.encepado.h * largoMuro(q, id) : 0 }));
          const x = { placa, p, w, sin: v.filter((y) => !y.encepado).length + u.filter((y) => y.sin).length, n: v.reduce((s, y) => s + (y.encepado?.n ?? 0), 0) + u.reduce((s, y) => s + y.n, 0), V: v.reduce((s, y) => s + y.hormigon, 0) + u.reduce((s, y) => s + y.V, 0) };
          if (!mejor || (x.sin <= mejor.sin && x.n <= mejor.n && x.V <= 1.1 * vMejor)) mejor = { ...x, V: vMejor = Math.min(x.V, vMejor) };
          else break;
        }
        micro = conMarcas({ ...micro, placa: mejor!.placa }, previo);
        for (const [id, p] of mejor!.p) propuestas.set(id, p);
        for (const [id, p] of mejor!.w) propuestasMuros.set(id, p);
      }
    }
  }
  const cx = contexto(micro);
  // Con el micropilote del proyecto, los muros que faltan
  if (corridos && murosPorProponer.length && !falta && !motivoMicro && !propuestasMuros.size) for (const [id, p] of yield* corridos.proponer(murosPorProponer, cx)) propuestasMuros.set(id, p);

  // Los encepados del otro lado de una viga que no se han pedido: su cara y su momento de lado cuentan en ella
  for (const [, v] of vigas)
    for (const [yo, otro] of [[v.de, v.a], [v.a, v.de]] as const) {
      const e = escritos[otro];
      if (!ids.includes(yo) || ids.includes(otro) || hechos.has(otro) || !encepadoCompleto(e) || falta || motivoMicro || !listo(micro)) continue;
      const D = demandasDe(otro);
      if (D) hechos.set(otro, { D, e, c: comprobarEncepado(D, e, cx, datosDe(e)) });
    }

  // ─── Cada encepado ────────────────────────────────────────────────────────────────────────────
  const cps = new Map<string, ComprobacionEncepado>();
  for (const id of ids) {
    const D = demandas.get(id)!;
    const escrito = escritos[id];
    const h = hormigonDe(escrito?.material);
    let e = escrito;
    let c: ComprobacionEncepado | null = null;
    let x: Partial<EncepadoComprobado> = {};
    let origen: EncepadoComprobado["origen"] = encepadoCompleto(escrito) ? "proyecto" : "sin-encepado";
    const motivos: { motivo: string }[] = [];
    if (falta) motivos.push({ motivo: falta });
    else if (motivoMicro) motivos.push({ motivo: `sin micropilote: ${motivoMicro}` });
    else if (proponer(id)) {
      const p = propuestas.get(id) ?? proponerDe(id, cx);
      c = p.comprobacion;
      x = { probados: p.probados, ...(p.conVigas ? { conVigas: p.conVigas } : {}) };
      if (p.encepado) [e, origen] = [p.encepado, "propuesto"];
      else {
        motivos.push({ motivo: `sin propuesta: ${p.motivo}` });
        // Lo comprobado es de una de las que se han probado: no es la suya
        if (encepadoCompleto(escrito)) c = comprobarEncepado(D, escrito, cx, datosDe(escrito));
      }
    } else if (!listo(micro)) motivos.push({ motivo: `el micropilote de la obra no tiene ${conTope ? "" : "su tubo, su longitud o "}su placa (armado.micropilote); «fem armar» lo propone` });
    else if (encepadoCompleto(escrito)) c = comprobarEncepado(D, escrito, cx, datosDe(escrito));
    else motivos.push({ motivo: "el encepado del proyecto no tiene su número de micropilotes, su canto o su armado (armado.encepados); «fem armar» lo propone" });
    if (e && c && (origen !== "sin-encepado")) hechos.set(id, { D, e, c });
    if (c) cps.set(id, c);
    const suyo = origen !== "sin-encepado";
    if (enMuro.has(id)) motivos.push({ motivo: "el pilar arranca en la base de un muro: su carga va por el muro y su encepado suelto no se comprueba" });
    if ([...deZapata].some((k) => k.split("|").includes(id))) motivos.push({ motivo: "le llega la viga centradora de una zapata, y lo que descarga en él no se cuenta" });
    let filas = c?.filas ?? [];
    if (suyo && c?.transversal) {
      const giro = e!.giro ?? 0;
      const M = mayor(c.transversal);
      const m = hayViga(id, giro, c.transversal, !!op.proponer);
      x.deLado = { momento: M, vigas: deLado(id, giro).map((v) => v.viga) };
      const comb = c.transversal.elu.reduce((a, b) => (Math.max(Math.abs(b.max), Math.abs(b.min)) > Math.max(Math.abs(a.max), Math.abs(a.min)) ? b : a)).comb;
      const texto = `Momento de lado de los dos micropilotes, con ${Math.round(100 * c.transversal.tolerancia)} cm de desviación en obra`;
      const valorM = `${M.toFixed(1).replace(".", ",")} kN·m`;
      filas = [...filas, m === null ? { id: "momento-lado", descripcion: `${texto}: lo lleva ${x.deLado.vigas.join(" y ")}`, articulo: "DB SE-C 5.4.3", aprovechamiento: 0, estado: "ok", comb, valor: valorM, informativa: true, grupo: "viga" } : { id: "momento-lado", descripcion: `${texto}: ${m}`, articulo: "DB SE-C 5.4.3", aprovechamiento: Infinity, estado: "fail", comb, valor: valorM, grupo: "viga" }];
    }
    if (suyo && c && e) op.ver?.(id, { que: "pilar", D, e: e as EncepadoCompleto, cx, datos: datosDe(e), c, filas });
    const mm = suyo ? manda(filas) : undefined;
    const pendientes = [...(suyo ? (c?.pendientes ?? []) : []), ...motivos];
    valor.encepados.push({
      pilar: id,
      planta: D.planta,
      origen,
      ...(e ? { encepado: e, ...(textoEncepado(e) ? { texto: textoEncepado(e) } : {}) } : {}),
      hormigon: h.nombre,
      cumple: suyo && !!c && !pendientes.length && filas.every((f) => f.estado !== "fail"),
      aprovechamiento: mm ? finito(mm.aprovechamiento) : null,
      ...(mm ? { manda: fila(mm) } : {}),
      fallan: suyo ? filas.filter((f) => f.estado === "fail").length : 0,
      pendientes,
      ...(suyo && c
        ? {
            micropilotes: c.micropilotes.map((p) => ({ punto: aPlanta(D, [p.x, p.y]), maxima: p.max, minima: p.min })),
            ...(c.maxima ? { maxima: c.maxima } : {}),
            ...(c.minima ? { minima: c.minima } : {}),
            ...(c.capacidad ? { resiste: { compresion: c.capacidad.compresion, traccion: c.capacidad.traccion } } : {}),
            contorno: c.contorno.map((p) => aPlanta(D, p)),
            lados: c.lados,
          }
        : {}),
      ...x,
      ...(op.filas && suyo ? { filas: filas.map(fila) } : {}),
    });
    yield { fase: op.proponer ? "propuesta" : "comprobación", hecho: valor.encepados.length, total: ids.length, pieza: id };
  }

  // ─── Las vigas ────────────────────────────────────────────────────────────────────────────────
  const listaVigas: VigaEncepadoComprobada[] = [];
  for (const [id, v] of vigas) {
    if (!ids.includes(v.de) && !ids.includes(v.a)) continue;
    if (!hechos.has(v.de) && !hechos.has(v.a) && !op.filas) continue;
    const d = demandasViga(id, v);
    if (!d) continue;
    const [A, B] = [punto(v.de)!, punto(v.a)!];
    const u: Vec2 = [(B[0] - A[0]) / d.luz, (B[1] - A[1]) / d.luz];
    const hv = hormigonDe(v.material);
    let c: ComprobacionVigaCimentacion | null = null;
    let viga = v;
    let origen: VigaEncepadoComprobada["origen"] = vigaCompleta(v) ? "proyecto" : "sin-viga";
    // Sin alguno de sus encepados no se sabe el momento de lado que le toca
    const motivos: { motivo: string }[] = [v.de, v.a].filter((p) => esEncepado(p) && !hechos.has(p)).map((p) => ({ motivo: `el encepado de ${p} no está completo: no se sabe el momento que le deja a la viga` }));
    if (op.proponer && (op.soloViga ? op.soloViga === id : !(op.conservar && vigaCompleta(v)))) {
      const p = proponerVigaCimentacion(d, previaViga(v), hv.fck, obra?.armado);
      c = p.comprobacion;
      if (p.viga) [viga, origen] = [p.viga, "propuesto"];
      else motivos.push({ motivo: `sin propuesta: ${p.motivo}` });
    } else if (vigaCompleta(v)) {
      c = comprobarVigaCimentacion(d, v.b, v.h, hv.fck, v.armado, obra?.armado);
      op.ver?.(id, { que: "viga", d, viga: v, fck: hv.fck, filas: c.filas });
    } else motivos.push({ motivo: "la viga del proyecto no tiene su sección (b, h) o su armado" });
    const filas = c?.filas ?? [];
    const peso = (f: (typeof filas)[number]) => (f.estado === "fail" ? 2 : f.informativa || !f.comb ? 0 : 1);
    const m = filas.reduce<(typeof filas)[number] | undefined>((a, f) => (!a || peso(f) > peso(a) || (peso(f) === peso(a) && f.aprovechamiento > a.aprovechamiento) ? f : a), undefined);
    const zona = d.modelo?.zonas[0];
    const momento = Math.max(Math.abs(zona?.positivo?.valor ?? 0), Math.abs(zona?.negativo?.valor ?? 0));
    listaVigas.push({ id, de: v.de, a: v.a, origen, viga, ...(vigaCompleta(viga) ? { texto: textoVigaCimentacion(viga) } : {}), hormigon: hv.nombre, luz: d.luz, cumple: !!c?.cumple && !motivos.length, aprovechamiento: m ? finito(m.aprovechamiento) : null, ...(m ? { manda: { id: m.id, descripcion: m.descripcion, ...(m.comb ? { comb: m.comb } : {}) } } : {}), fallan: filas.filter((f) => f.estado === "fail").length, pendientes: [...(c?.pendientes ?? []), ...motivos], ...(d.axil ? { axil: d.axil } : {}), ...(momento > 0 ? { momento } : {}), caras: [d.caraDe, d.caraA], fuera: [caraDe(v.de, [-u[0], -u[1]]), caraDe(v.a, u)], planta: demandasDe(v.de)?.planta ?? demandasDe(v.a)!.planta, eje: [A, B], fck: hv.fck, ...(zona && Math.abs(zona.cortante?.valor ?? 0) > 0 ? { cortante: Math.abs(zona.cortante!.valor) } : {}), ...(op.filas ? { filas } : {}) });
  }
  if (listaVigas.length) valor.vigas = listaVigas;

  // ─── Los muros ────────────────────────────────────────────────────────────────────────────────
  if (corridos) {
    // Con el tubo de la obra no llega, y con ningún otro tampoco: alargarlo no lo arregla
    for (const [id, p] of propuestasMuros) if (!p.encepado && porque[id]) p.motivo = `ningún tubo, a ninguna longitud, aguanta aquí ${porque[id]}${corridosEscritos[id]?.solera || !porque[id].includes("horizontal") ? "" : ": que la solera se lleve el empuje lo aliviaría"}`;
    const motivo = falta ?? (motivoMicro ? `sin micropilote: ${motivoMicro}` : listo(micro) ? null : `el micropilote de la obra no tiene ${conTope ? "" : "su tubo, su longitud o "}su placa (armado.micropilote); «fem armar» lo propone`);
    valor.corridos = yield* corridos.resultados(propuestasMuros, cx, motivo, !!op.filas, op.ver);
  }

  // ─── El resumen y los avisos ──────────────────────────────────────────────────────────────────
  const r = valor.resumen;
  for (const e of valor.encepados) {
    r.encepados++;
    if (e.origen === "sin-encepado") r.sinEncepado++;
    if (e.cumple) r.cumplen++;
    else r.noCumplen++;
    if (e.origen === "sin-encepado") continue;
    r.micropilotes += e.encepado?.n ?? 0;
    const c = cps.get(e.pilar);
    r.hormigon += c?.resultado && e.encepado?.h ? (c.resultado.A_cap / 1e6) * e.encepado.h : 0;
  }
  if (valor.corridos) {
    const s = { muros: valor.corridos.length, cumplen: 0, noCumplen: 0, sinEncepado: 0 };
    for (const x of valor.corridos) {
      if (x.origen === "sin-encepado") s.sinEncepado++;
      if (x.cumple) s.cumplen++;
      else s.noCumplen++;
      if (x.origen === "sin-encepado") continue;
      r.micropilotes += x.micropilotes?.length ?? 0;
      r.hormigon += x.volumen ?? 0;
    }
    r.corridos = s;
  }
  if (!conTope && micro?.longitud !== undefined) r.metros = r.micropilotes * micro.longitud;
  if (micro && !motivoMicro && !falta) {
    const zs = [...[...hechos.values()].map((x) => x.D.punto[2]! - (x.e.h ?? 0)), ...(corridos?.cabezas() ?? [])];
    const cap = zs.length ? cx.capacidad!(Math.max(...zs)) : undefined;
    valor.micropilote = { origen: origenMicro, micropilote: micro, texto: textoMicropilote(micro, O.datos.perforacion), ...(cap && !("motivo" in cap) ? { capacidad: cap } : {}), ...(micro.tubo && !conTope ? { kgTubo: pesoTubo(micro.tubo) } : {}), ...(alternativas ? { alternativas } : {}) };
    for (const n of cap && !("motivo" in cap) ? cap.notas : []) diagnosticos.push({ codigo: "comprobacion/micropilote-pandeo", severidad: "aviso", mensaje: `Del pandeo del micropilote: ${n}` });
  }
  if (falta) diagnosticos.push({ codigo: "comprobacion/micropilotes-sin-terreno", severidad: "aviso", mensaje: `Los encepados no se comprueban ni se proponen: ${falta}. Ningún dato del terreno lleva un valor por defecto.` });
  else {
    diagnosticos.push({ codigo: "comprobacion/micropilotes-hipotesis", severidad: "info", mensaje: `Los micropilotes ${conTope ? "se comparan con el tope dado (valores de cálculo)" : "se calculan con la Guía de Fomento de 2005 (el hundimiento, con la resistencia límite por fuste del estudio geotécnico dividida por 1,65; la punta no cuenta)"}, siempre con las cargas mayoradas. El DB SE-C no da un método para ellos (5.1.1.3 d). Los pilares se calculan empotrados en su encepado, y no se comprueban el asiento, el efecto de grupo ni las cartelas y la soldadura de la placa.` });
    if (!conTope && O.nivelFreatico === null) diagnosticos.push({ codigo: "comprobacion/micropilotes-sin-nivel-freatico", severidad: "aviso", mensaje: "Sin la profundidad del nivel freático (obra.terreno.nivelFreatico), el micropilote se calcula en seco: con agua, un terreno granular uniforme lo hace pandear y la ejecución es peor." });
    if (!conTope && !O.datos.inyeccion) diagnosticos.push({ codigo: "comprobacion/micropilotes-sin-inyeccion", severidad: "aviso", mensaje: "No está escrito a qué inyección (IU, IR o IRS) corresponden las resistencias por fuste de las capas (obra.micropilotes.inyeccion): cambian mucho de una a otra." });
  }
  const conV = valor.encepados.filter((e) => e.conVigas);
  if (conV.length) diagnosticos.push({ codigo: "comprobacion/encepados-con-vigas", severidad: "info", mensaje: `Con vigas de cimentación de lado que se llevaran su momento, ${conV.length === 1 ? "el encepado de" : `${conV.length} encepados podrían ser de dos micropilotes, y se ahorrarían ${conV.reduce((s, e) => s + (e.encepado!.n! - 2), 0)}:`} ${conV.map((e) => `${e.pilar} (${e.conVigas!.momento.toFixed(0)} kN·m)`).join(", ")}${conV.length === 1 ? " podría ser de dos micropilotes" : ""}.`, ids: conV.map((e) => e.pilar) });
  if (valor.corridos?.length) {
    if (!falta) diagnosticos.push({ codigo: "comprobacion/encepados-corridos-hipotesis", severidad: "info", mensaje: "Los encepados corridos no están en el cálculo: cada micropilote lleva el trozo de muro hasta la mitad de la distancia al siguiente, con los pilares que nacen en él. A lo largo, el encepado trabaja solo como viga entre micropilotes, sin contar con el muro; el muro, calculado con su base continua, no se comprueba apoyado en puntos." });
    const empuje = avisoEmpujeCorridos(valor.corridos.filter((x) => !x.encepado?.solera && x.manda?.id === "horizontal" && x.origen !== "sin-encepado").map((x) => x.muro));
    if (empuje) diagnosticos.push(empuje);
  }
  diagnosticos.push(...avisosConjunto(q, armado, obra, valor.encepados, !op.ids));
  return { valido: true, valor, diagnosticos };
}

/**
 * Los avisos que cuentan encepados: los que van con el hormigón por defecto, los que se pisan y, con
 * sismo y con todos (`atado`), los que no están atados en dos direcciones.
 */
export function avisosConjunto(q: Consultas, armado: ArmadoProyecto | undefined, obra: ObraProyecto | undefined, encepados: readonly { pilar: string; contorno?: readonly Vec2[] }[], atado = true): Diagnostico[] {
  const r: Diagnostico[] = [];
  const deHormigon = (id: string | undefined) => q.fisico.materiales.find((m) => m.id === id)?.tipo === "hormigon";
  const porDefecto = encepados.filter((e) => !deHormigon(armado?.encepados?.[e.pilar]?.material ?? obra?.materiales?.zapatas)).length;
  if (porDefecto) r.push({ codigo: "comprobacion/encepados-hormigon-por-defecto", severidad: "aviso", mensaje: `${porDefecto === 1 ? "Un encepado va" : `${porDefecto} encepados van`} con HA-${FCK_ZAPATA}: no tienen hormigón propio ni de la obra (obra.materiales.zapatas).` });
  const cont = encepados.filter((e) => e.contorno?.length);
  const pisan: string[] = [];
  for (let i = 0; i < cont.length; i++) for (let j = i + 1; j < cont.length; j++) if (sePisan(cont[i]!.contorno!, cont[j]!.contorno!)) pisan.push(`${cont[i]!.pilar} y ${cont[j]!.pilar}`);
  if (pisan.length) r.push({ codigo: "comprobacion/encepados-solapados", severidad: "aviso", mensaje: `Se pisan los encepados de ${pisan.join("; ")}: les hace falta un encepado común, que aquí no se comprueba.` });
  // NCSE-02 §4.3.2
  if (!atado) return r;
  const D = new Map<string, DemandasZapata | null>();
  const demandasDe = (id: string) => {
    if (!D.has(id)) {
      const x = demandasZapata(q, id);
      D.set(id, x.valido ? x.valor : null);
    }
    return D.get(id)!;
  };
  const punto = (id: string): Vec2 | null => {
    const x = demandasDe(id);
    if (x) return [x.punto[0]!, x.punto[1]!];
    const p = q.fisico.pilares?.find((y) => y.id === id);
    return p ? [p.x, p.y] : null;
  };
  const vigas = Object.values(armado?.vigasCimentacion ?? {});
  const sueltos = encepados.map((e) => e.pilar).filter((id) => demandasDe(id)?.cargas(0).elu.some((c) => c.situacion === "ELU-SIS" && Math.hypot(c.Hx, c.Hy) > 0) && !atadoEnDos(id, vigas, punto));
  if (sueltos.length) r.push({ codigo: "comprobacion/encepados-sin-atar", severidad: "aviso", mensaje: `Con sismo, cada encepado se ata a los contiguos en dos direcciones (NCSE-02 §4.3.2): no lo están ${sueltos.length === encepados.length ? "ninguno" : sueltos.join(", ")} (armado.vigasCimentacion).`, ids: sueltos });
  return r;
}

const largoMuro = (q: Consultas, id: string): number => {
  const w = q.fisico.muros?.find((x) => x.id === id);
  return w ? w.puntos.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - w.puntos[i]![0], p[1] - w.puntos[i]![1]), 0) : 0;
};

const previaViga = (v: VigaCimentacion): Pick<VigaCimentacion, "de" | "a" | "b" | "h" | "material" | "armado" | "fijas"> => ({ de: v.de, a: v.a, ...(v.b !== undefined && v.h !== undefined ? { b: v.b, h: v.h } : {}), ...(v.material !== undefined ? { material: v.material } : {}), ...(conFijas(v) ? { ...(v.armado ? { armado: v.armado } : {}), fijas: v.fijas! } : {}) });

/** ¿Tiene vigas en dos direcciones que se cruzan a más de 30 grados? */
function atadoEnDos(id: string, vigas: readonly VigaCimentacion[], punto: (id: string) => Vec2 | null): boolean {
  const a = vigas.flatMap((v) => {
    if (v.de !== id && v.a !== id) return [];
    const [p, o] = [punto(id), punto(v.de === id ? v.a : v.de)];
    return p && o ? [Math.atan2(o[1] - p[1], o[0] - p[0])] : [];
  });
  return a.some((x) => a.some((y) => Math.abs(Math.sin(x - y)) > 0.5));
}

/** Dos polígonos convexos que se pisan (más de 1 mm), por ejes separadores. */
function sePisan(a: readonly Vec2[], b: readonly Vec2[]): boolean {
  for (const p of [a, b])
    for (let i = 0; i < p.length; i++) {
      const [u, v] = [p[i]!, p[(i + 1) % p.length]!];
      const L = Math.hypot(v[0] - u[0], v[1] - u[1]);
      if (!(L > 0)) continue;
      const n: Vec2 = [(v[1] - u[1]) / L, (u[0] - v[0]) / L];
      const pr = (q: readonly Vec2[]) => q.map((x) => x[0] * n[0] + x[1] * n[1]);
      const [pa, pb] = [pr(a), pr(b)];
      if (Math.min(Math.max(...pa), Math.max(...pb)) - Math.max(Math.min(...pa), Math.min(...pb)) < 1e-3) return false;
    }
  return true;
}

/** Los bloques del armado con lo propuesto. */
export function armadoPropuestoEncepados(c: ComprobacionEncepados, previo: ArmadoProyecto | undefined): Pick<ArmadoProyecto, "micropilote" | "encepados" | "encepadosCorridos" | "vigasCimentacion"> {
  const encepados: Record<string, Encepado> = { ...(previo?.encepados ?? {}) };
  for (const e of c.encepados) if (e.origen === "propuesto" && e.encepado) encepados[e.pilar] = e.encepado;
  const corridos: Record<string, EncepadoCorrido> = { ...(previo?.encepadosCorridos ?? {}) };
  for (const x of c.corridos ?? []) if (x.origen === "propuesto" && x.encepado) corridos[x.muro] = x.encepado;
  const vigas: Record<string, VigaCimentacion> = { ...(previo?.vigasCimentacion ?? {}) };
  for (const v of c.vigas ?? []) if (v.origen === "propuesto" && v.viga) vigas[v.id] = v.viga;
  return {
    ...(c.micropilote?.origen === "propuesto" ? { micropilote: c.micropilote.micropilote } : previo?.micropilote ? { micropilote: previo.micropilote } : {}),
    ...(Object.keys(encepados).length ? { encepados } : {}),
    ...(Object.keys(corridos).length ? { encepadosCorridos: corridos } : {}),
    ...(Object.keys(vigas).length ? { vigasCimentacion: vigas } : {}),
  };
}

export type { EncepadoCompleto };
export { separacionMinima };
export type { ObraMicropilotes };
