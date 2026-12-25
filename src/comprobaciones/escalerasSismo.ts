/**
 * Fase ES4 (`docs/fem3d/escaleras.md` §15): lo que el sismo le hace a una escalera unida a los forjados, y si lo
 * aguanta con su armado.
 *
 * Los esfuerzos salen de los modos calculados con la escalera dentro (`ModoVibracion.anejo`): en cada corte a lo
 * ancho de un tramo o de un rellano, el axil y el momento en el plano de la losa, que dan el tiro por metro de sus
 * barras (`axilDeCorte`), y la flexión y el cortante de losa. Se combinan como los de cualquier pieza (cada variable, con sus modos) y,
 * como el sismo no da signos entre ellas, con los pésimos (VS-o). Se suman a los de la viga quebrada con las cargas de esa
 * situación, que es como se comprueba lo demás.
 *
 * Se comprueba, por metro: la flexión de cada cara con el tiro y con el apretón, a lo largo y a través en los rellanos (con
 * |m12| y |n12| en las barras, Wood–Armer), y el cortante con el tiro. El murete, con lo que el sismo le echa encima.
 *
 * De la auditoría 6 (`docs/fem3d/auditoria-6.md`):
 * - si el rellano se levantaría de su murete, los cortes son los del cálculo con él y los del cálculo sin él;
 * - arriba, en los quiebros que la viga no ve, el q·R²/8 de las demás cargas;
 * - el aprovechamiento es el inverso de lo que se pueden multiplicar las cargas y el sismo hasta agotar la sección;
 * - si la aprieta y es esbelta, el momento va con el segundo orden (CE Anejo 19 §5.8.3.1 y §5.8.7).
 */
import { conjuntoCombinaciones } from "../agente/combinaciones.ts";
import type { Consultas } from "../compilador/consultas.ts";
import type { LaminaEscalera } from "../compilador/escaleraSismo.ts";
import { empotradoEnQuiebro, type EscaleraCalculada, type MureteEscalera, type PisoEscalera } from "../compilador/escaleras.ts";
import type { Material } from "../compilador/fisico.ts";
import { enEsquina } from "../compilador/plantaEscalera.ts";
import { cortante, estacionesViga, momento } from "../compilador/vigaQuebrada.ts";
import { respuestasModales, Superposicion } from "../motor/espectral.ts";
import type { ResultadoModal } from "../motor/modelo.ts";
import { DATOS_ARMADO, type ArmadoEscalera, type BarrasCada, type DatosArmado } from "./armado.ts";
import { estadoCapas } from "./capas.ts";
import { areaCada } from "./comprobar/chapas.ts";
import { vrdcCara } from "./comprobar/losas.ts";
import { capacidadFranja } from "./comprobar/muros.ts";
import { rcElasticModulusMPa } from "./concreta/lib/frame-core/sections.ts";
import { getConcrete } from "./concreta/data/materials.ts";
import type { Combinacion, FilaEscalera, GrupoEscalera } from "./escaleras.ts";
import { apuntar } from "./origenFila.ts";

/** Un corte de un tramo o de un rellano, con lo de las cargas de la situación sísmica y lo del sismo. Por metro de ancho. */
export interface CorteSismo {
  planta: string;
  /** Como en las filas: «1», «2», «3» o «rellano». */
  franja: string;
  /** Dónde, m desde el principio de su franja (en planta). */
  x: number;
  /** Lo arman las barras de los tramos (`principal`) o las del reparto y el rellano. */
  barras: "principal" | "transversal";
  /** De las cargas: el mayor momento abajo y arriba, kN·m/m, y el mayor cortante, kN/m. */
  inferior: number;
  superior: number;
  V: number;
  /** Del sismo, en valor absoluto: el momento con su torsor y el cortante; y en el plano de la losa, el axil medio, el momento (entre b², kN/m) y el rasante. */
  m: number;
  v: number;
  n: number;
  mz: number;
  n12: number;
  /** Lo que mide su tramo por la losa, m, para su pandeo; 0 en un rellano. */
  largo: number;
  comb: string;
}

/** Lo que el sismo le hace a donde la escalera se agarra, en valor absoluto, que ni una zapata ni un forjado de este programa miran. */
export interface AgarreSismo {
  /** En su arranque en la cimentación, kN: según X, según Y y hacia arriba o hacia abajo; null si arranca de un forjado. */
  arranque: { x: number; y: number; z: number } | null;
  /** Lo más que tira o aprieta en el borde de un forjado, kN por metro de ancho. */
  entrega: number;
}

export interface SismoEscalera {
  cortes: CorteSismo[];
  /** El murete con lo que le llega en la situación sísmica (como una carga más de cada rellano) y sus combinaciones. */
  murete: MureteEscalera[];
  combinaciones: Combinacion[];
  /** El murete tendría que tirar de la escalera, y no puede: los cortes llevan también los del cálculo sin él. */
  levanta: boolean;
  /** Se levantaría y no hay cálculo sin él. */
  faltaSinMurete: boolean;
  agarre: AgarreSismo;
}

/** La compresión del sismo por encima de la cual la losa trabaja como un muro y no se da por comprobada, en partes de fcd·h (LI5-b). */
export const COMPRESION_ESCALERA = 0.1;
/** La parte del momento del vano que se pide arriba en los forjados, como con las demás cargas. */
const EN_FORJADO = 0.25;

const CASOS = [0, 1, 2] as const;
const suma = (f: readonly number[], v: readonly number[]) => v.reduce((s, y, i) => s + f[i]! * y, 0);

/**
 * El axil por metro que pide un corte a sus barras, repartidas en todo su ancho: el medio y el momento en el plano de la losa, con
 * la sección agotada (las barras de fuera del bloque comprimido, en su límite: CE Anejo 19 §6.1), n + 2·mz·(1 + a/F), con F lo que
 * resiste el hormigón, kN/m; o el medio con el rasante (Wood–Armer), si es más. Infinito si el hormigón no llega.
 */
export function axilDeCorte(c: Pick<CorteSismo, "n" | "mz" | "n12">, h: number, fcd: number): number {
  const F = 0.8 * fcd * h;
  return Math.max(c.n + c.n12, 2 * c.mz < F ? (c.n + 2 * c.mz) / (1 - (2 * c.mz) / F) : Infinity);
}

/** De las láminas de una parte, sus cortes: a lo largo (dirección 1, una fila entera o la de cada tramo) o a través (2). */
interface Corte {
  laminas: { i: number; ancho: number }[];
  dir: 1 | 2;
  /** El centro, en partes de su largo en esa dirección (`total`, m), y lo que mide ahí la lámina, m. */
  s: number;
  largo: number;
  total: number;
  /** En un rellano de ida y vuelta, de cuál de los dos tramos es. */
  tramo?: 0 | 1;
  /** Llega con él a un borde del forjado. */
  borde: boolean;
  /** En un tramo, si llega con él a un rellano. */
  quiebro: boolean;
}

function cortesDe(ls: { i: number; l: LaminaEscalera }[], forma: EscaleraCalculada["escalera"]["forma"], ancho: number, ultimo: number): Corte[] {
  const { parte, k, filas, columnas } = ls[0]!.l;
  const en = (f: number, c: number) => ls.find((x) => x.l.fila === f && x.l.columna === c)!;
  const r: Corte[] = [];
  const grupos: { cs: number[]; tramo?: 0 | 1 }[] = [];
  const cs = Array.from({ length: columnas }, (_, c) => c);
  if (parte === "rellano" && forma === "U") {
    let v = 0;
    const centro = cs.map((c) => { const w = en(0, c).l.ancho; v += w; return v - w / 2; });
    grupos.push({ cs: cs.filter((c) => centro[c]! < ancho), tramo: 0 }, { cs: cs.filter((c) => centro[c]! > v - ancho), tramo: 1 });
  } else grupos.push({ cs });
  for (const g of grupos)
    for (let f = 0; f < filas; f++)
      r.push({ laminas: g.cs.map((c) => ({ i: en(f, c).i, ancho: en(f, c).l.ancho })), dir: 1, s: (f + 0.5) / filas, largo: en(f, 0).l.largo, total: filas * en(f, 0).l.largo, quiebro: parte === "tramo" && ((k > 0 && f === 0) || (k < ultimo && f === filas - 1)), ...(g.tramo !== undefined ? { tramo: g.tramo } : {}), borde: parte === "tramo" && ((k === 0 && f === 0) || (k === ultimo && f === filas - 1)) });
  if (parte === "rellano") {
    let v = 0;
    const total = cs.reduce((s, c) => s + en(0, c).l.ancho, 0);
    for (const c of cs) {
      const w = en(0, c).l.ancho;
      r.push({ laminas: Array.from({ length: filas }, (_, f) => ({ i: en(f, c).i, ancho: en(f, c).l.largo })), dir: 2, s: (v + w / 2) / total, largo: w, total, borde: false, quiebro: false });
      v += w;
    }
  }
  return r;
}

/** La franja de la viga quebrada en que cae un corte y su x; null a través de un rellano que no la tiene. */
function enFranja(p: PisoEscalera, l: LaminaEscalera, c: Corte): { id: string; x: number; barras: CorteSismo["barras"] } | null {
  const e = p.escalera;
  const R = e.tabicas.map((n) => (n - 1) * e.huella);
  const de = (id: string) => p.franjas.find((f) => f.id === id);
  const dentro = (id: string, x: number, barras: CorteSismo["barras"] = "principal") => { const f = de(id)!; return { id, x: Math.min(f.viga.largo, Math.max(0, x)), barras }; };
  const mes = p.escalera.forma === "recta" ? de("1")!.viga.largo - R.reduce((a, b) => a + b, 0) : 0;
  if (l.parte === "tramo") {
    if (e.forma === "recta") return dentro("1", l.k ? R[0]! + mes + c.s * R[1]! : c.s * R[0]!);
    if (l.k === 0) return dentro("1", c.s * R[0]!);
    if (e.forma === "C" && l.k === 1) return dentro("2", (de("2")!.viga.largo - R[1]!) / 2 + c.s * R[1]!);
    return dentro(e.forma === "C" ? "3" : "2", (1 - c.s) * R[l.k]!);
  }
  const m = c.dir === 1 || enEsquina(e.forma) ? l.filas * l.largo : 0;
  if (enEsquina(e.forma)) {
    if (e.forma === "L") return c.dir === 1 ? dentro("1", R[0]! + c.s * m) : dentro("2", R[1]! + (1 - c.s) * m);
    if (c.dir === 1) return l.k ? dentro("3", R[2]! + c.s * m) : dentro("1", R[0]! + c.s * m);
    const medio = (de("2")!.viga.largo - R[1]!) / 2;
    return dentro("2", l.k ? medio + R[1]! + c.s * m : medio - (1 - c.s) * m);
  }
  if (c.dir === 2) { const f = de("rellano"); return f ? dentro("rellano", c.s * f.viga.largo, "transversal") : null; }
  return e.forma === "recta" ? dentro("1", R[0]! + c.s * m) : c.tramo ? dentro("2", R[1]! + c.s * m) : dentro("1", R[0]! + c.s * m);
}

const MEDIDAS = ["inferior", "superior", "V", "m", "v", "n", "mz", "n12", "largo"] as const;
/** Los cortes que no quedan por debajo de otro de las mismas barras en todo: los demás no pueden mandar. */
function sinCubiertos(cortes: readonly CorteSismo[]): CorteSismo[] {
  const r: CorteSismo[] = [];
  const cubre = (a: CorteSismo, b: CorteSismo) => a.barras === b.barras && MEDIDAS.every((k) => a[k] >= b[k]);
  for (const c of cortes) {
    if (r.some((x) => cubre(x, c))) continue;
    for (let i = r.length - 1; i >= 0; i--) if (cubre(c, r[i]!)) r.splice(i, 1);
    r.push(c);
  }
  return r;
}

/** Lo del sismo en una escalera; null si no va dentro del cálculo. */
export function sismoDeEscalera(q: Consultas, e: EscaleraCalculada): SismoEscalera | null {
  const E = e.escalera;
  const de = q.mapeo.escalerasSismo;
  const alt = q.modal?.alternativa;
  if (!de?.dentro.includes(E.id) || !alt || !q.sismoCalculado?.conEscaleras) return null;
  const cc = conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: ["ELU-SIS"] });
  if (!cc.valido) return null;
  const ks = e.casos.map((id) => q.fisico.casos.findIndex((x) => x.id === id));
  // Las que llevan el sismo con las escaleras: sus cargas y sus factores del sismo, en valor absoluto
  const nc = q.fisico.casos.length;
  const conSismo = cc.valor.factores.flatMap((f, i) => {
    const s = Array.from({ length: 4 }, (_, j) => Math.abs(f[nc - 4 + j]!));
    return s.some((x) => x > 0) ? [{ nombre: cc.valor.nombres[i]!, f: ks.map((k) => f[k]!) as [number, number, number], extraordinaria: true, s }] : [];
  });
  const vistas = new Map<string, (typeof conSismo)[number]>();
  for (const c of conSismo) { const y = `${c.f.join("|")}|${c.s.join("|")}`; if (!vistas.has(y)) vistas.set(y, c); }
  const combinaciones = [...vistas.values()];
  const mayor = (v: Float64Array, n: number, j: number, c: { s: number[] }) => c.s.reduce((t, f, k) => t + f * v[k * n + j]!, 0);
  const lector = (modal: ResultadoModal, sup: Superposicion, puntales: number) => {
    const respuestas = respuestasModales(modal);
    const desde = sup.nb - respuestas.length;
    // Detrás de lo de sus nudos, las barras y las láminas
    const enBarras = respuestas[0]!.anejo!.length - 12 * puntales - 8 * de.laminas.length;
    return {
      enBarras,
      enLaminas: enBarras + 12 * puntales,
      /** Dónde empiezan las reacciones de sus nudos. */
      enReacciones: enBarras / 2,
      /** El valor de cada uno de los cuatro casos del sismo de unas variables dadas en cada modo, en valor absoluto. */
      porCaso: (n: number, g: (anejo: Float64Array, r: Float64Array) => void): Float64Array => {
        const porBase = new Float64Array(sup.nb * n);
        respuestas.forEach((m, i) => g(m.anejo!, porBase.subarray((desde + i) * n, (desde + i + 1) * n)));
        return sup.porLogico(porBase, n).slice((sup.nl - 4) * n).map(Math.abs);
      },
    };
  };
  type Lector = ReturnType<typeof lector>;

  // ── Los cortes de la losa ──
  const partes = new Map<string, { i: number; l: LaminaEscalera }[]>();
  de.laminas.forEach((l, i) => {
    if (l.escalera !== E.id) return;
    const clave = `${l.planta}|${l.parte}|${l.k}`;
    const x = partes.get(clave);
    if (x) x.push({ i, l });
    else partes.set(clave, [{ i, l }]);
  });
  const arranca = de.arranques.find((x) => x.escalera === E.id)?.nudos;
  const agarre: AgarreSismo = { arranque: null, entrega: 0 };
  const h = 1000 * E.canto;
  const { fcd } = getConcrete((q.fisico.materiales.find((m) => m.id === E.material) as Extract<Material, { tipo: "hormigon" }>).fck);
  const losaDe = ({ porCaso, enLaminas: o8, enReacciones }: Lector): CorteSismo[] => {
    const cortes: CorteSismo[] = [];
    if (arranca) {
      const v = porCaso(3, (a, r) => { for (const n of arranca) for (let k = 0; k < 3; k++) r[k]! += a[enReacciones + 6 * n + k]!; });
      const [x, y, z] = [0, 1, 2].map((k) => Math.max(0, ...combinaciones.map((c) => mayor(v, 3, k, c)))) as [number, number, number];
      const ya = agarre.arranque ?? { x: 0, y: 0, z: 0 };
      agarre.arranque = { x: Math.max(ya.x, x), y: Math.max(ya.y, y), z: Math.max(ya.z, z) };
    }
    for (const ls of partes.values()) {
      const l = ls[0]!.l;
      const p = e.pisos.find((x) => x.arriba === l.planta)!;
      for (const c of cortesDe(ls, p.escalera.forma, p.escalera.ancho, p.escalera.tabicas.length - 1)) {
        const b = c.laminas.reduce((s, x) => s + x.ancho, 0);
        const [n1, m1, v1] = c.dir === 1 ? [0, 3, 6] : [1, 4, 7];
        // [m en un extremo, m en el otro, m12; n media, n12; el momento en el plano en cada extremo, entre b²; v]
        const N = 8;
        const v = porCaso(N, (a, r) => {
          let [Nn, M, V, Mz, T, S, y] = [0, 0, 0, 0, 0, 0, 0];
          for (const x of c.laminas) {
            const w = x.ancho;
            const j = o8 + 8 * x.i;
            Nn += a[j + n1]! * w;
            M += a[j + m1]! * w;
            V += a[j + v1]! * w;
            Mz += a[j + n1]! * w * (y + w / 2 - b / 2);
            T += a[j + 5]! * w;
            S += a[j + 2]! * w;
            y += w;
          }
          const nl = c.laminas.length;
          // Lo que varía dentro de cada lámina, que su centro no ve
          if (nl > 1) Mz /= 1 - 1 / nl ** 2;
          const [dM, dMz] = [(V * c.largo) / 2, (S * c.largo) / 2];
          r.set([(M + dM) / b, (M - dM) / b, T / b, Nn / b, S / b, (Mz + dMz) / b ** 2, (Mz - dMz) / b ** 2, V / b]);
        });
        const donde = enFranja(p, l, c);
        const viga = donde && p.franjas.find((f) => f.id === donde.id)!.viga;
        const Ms = viga ? CASOS.map((k) => momento(viga, k, donde.x)) : [0, 0, 0];
        const Vs = viga ? (["izquierda", "derecha"] as const).map((lado) => CASOS.map((k) => cortante(viga, k, donde.x, lado))) : [[0, 0, 0]];
        const enVano = viga && c.borde ? estacionesViga(viga, 0.25).map((x) => CASOS.map((k) => momento(viga, k, x))) : [];
        const base = { planta: l.planta, franja: donde?.id ?? "rellano", x: donde?.x ?? c.s * c.total, barras: donde?.barras ?? ("transversal" as const), largo: l.parte === "tramo" ? c.total : 0 };
        const quiebro = c.quiebro && donde ? empotradoEnQuiebro(p.escalera, p.franjas.find((f) => f.id === donde.id)!) : null;
        for (const k of combinaciones) {
          const M = suma(k.f, Ms);
          const m = Math.max(mayor(v, N, 0, k), mayor(v, N, 1, k)) + mayor(v, N, 2, k);
          const corte: CorteSismo = { ...base, inferior: Math.max(0, M), superior: Math.max(0, -M, ...enVano.map((y) => EN_FORJADO * suma(k.f, y)), quiebro ? suma(k.f, quiebro.m) : 0), V: Math.max(...Vs.map((y) => Math.abs(suma(k.f, y)))), m, v: mayor(v, N, 7, k), n: mayor(v, N, 3, k), mz: Math.max(mayor(v, N, 5, k), mayor(v, N, 6, k)), n12: mayor(v, N, 4, k), comb: k.nombre };
          cortes.push(corte);
          if (c.borde) agarre.entrega = Math.max(agarre.entrega, axilDeCorte(corte, h, fcd));
        }
      }
    }
    return cortes;
  };
  const con = lector(alt, q.sup, de.puntales.length);
  const { porCaso, enBarras } = con;
  const cortes = losaDe(con);

  // ── El murete: el mayor axil por metro del sismo en cada altura, como una carga muerta más ──
  let levanta = false;
  const murete = e.murete.map((w, iw): MureteEscalera => {
    const suyos = de.puntales.flatMap((p, i) => (p.escalera === E.id && p.murete === iw ? [{ p, i }] : []));
    const A = w.cotas.map((_, rellano) => {
      const aqui = suyos.filter((x) => x.p.rellano === rellano);
      const largo = aqui.reduce((s, x) => s + x.p.largo, 0);
      if (!(largo > 0)) return 0;
      const v = porCaso(1, (a, r) => { r[0] = aqui.reduce((s, x) => s + a[enBarras + 12 * x.i]!, 0) / largo; });
      return Math.max(...combinaciones.map((k) => mayor(v, 1, 0, k)));
    });
    const masDe = (porRellano: number[][]) => porRellano.map((r, i) => r.map((x, k) => (k === 1 ? x + A[i]! - (A[i + 1] ?? 0) : x)));
    // Sin el uso, lo que tiene encima
    let encima = 0;
    for (let i = w.cotas.length - 1; i >= 0; i--) {
      encima += w.porRellano[i]![0]! + w.porRellano[i]![1]!;
      if (A[i]! > encima) levanta = true;
    }
    return { ...w, porRellano: masDe(w.porRellano), mayorPorRellano: masDe(w.mayorPorRellano) };
  });
  // A6-4: la fábrica no tira de él; entonces los tramos trabajan sin su apoyo
  const libre = q.sismoCalculado.conEscaleras.sinMuretes;
  if (levanta && libre && alt.alternativa) cortes.push(...losaDe(lector(alt.alternativa, new Superposicion(libre.casosBase.length, libre.logicos), 0)));
  return { cortes: sinCubiertos(cortes), murete, combinaciones, levanta, faltaSinMurete: levanta && !libre, agarre };
}

/** JU5: con qué se ha sacado una fila (`justificar/escaleras.ts`): su corte, las barras de la cara que tracciona y las de la otra, con su canto útil. mm y kN/m. */
export type OrigenSismoEscalera = { que: "sismo"; c: CorteSismo; h: number; fck: number; fyk: number; tira: { b: BarrasCada; d: number } } & (
  | { fila: "flexion"; abajo: boolean; otra: { b: BarrasCada; d: number }; /** Con la sección agotada: por cuánto se multiplican las cargas y el sismo, el momento y el axil (< 0, tira), y lo que resiste. */ veces: number; M: number; n: number; r: ReturnType<typeof capacidadFranja> }
  | { fila: "cortante"; VRd: number }
);

/** El segundo orden de un tramo apretado con `n` kN/m entre sus forjados, si es más esbelto que el límite: la excentricidad de la imperfección, m, y por cuánto multiplica el momento (Infinity si pandea). */
export function pandeoTramo(n: number, largo: number, h: number, fck: number, fcd: number): { esbeltez: number; limite: number; e0: number; EI: number; NB: number; veces: number } | null {
  if (!(n > 0 && largo > 0)) return null;
  const esbeltez = (largo * Math.sqrt(12)) / (h / 1000);
  // §5.8.3.1: 20·A·B·C/√n, con A = 0,7, B = 1,1 y C = 0,7
  const limite = (20 * 0.7 * 1.1 * 0.7) / Math.sqrt(n / (fcd * h));
  if (esbeltez <= limite) return null;
  // §5.8.7.2(3): 0,3·Ecd·Ic, sin fluencia: la compresión es sólo la del sismo
  const EI = (0.3 * (1000 * rcElasticModulusMPa(fck) / 1.2) * (h / 1000) ** 3) / 12;
  const NB = (Math.PI ** 2 * EI) / largo ** 2;
  return { esbeltez, limite, e0: largo / 400, EI, NB, veces: n < NB ? 1 / (1 - n / NB) : Infinity };
}

/** El momento y el axil de una cara de un corte (`tira`: con el tiro), con todo multiplicado por `veces`. */
function esfuerzos(c: CorteSismo, abajo: boolean, tira: boolean, veces: number, h: number, fck: number, fcd: number): { M: number; n: number } {
  const x = { n: veces * c.n, mz: veces * c.mz, n12: veces * c.n12 };
  const M = veces * ((abajo ? c.inferior : c.superior) + c.m);
  const axil = axilDeCorte(x, h, fcd);
  const p = tira ? null : pandeoTramo(x.n, c.largo, h, fck, fcd);
  return { M: p ? (M + x.n * p.e0) * p.veces : M, n: tira ? -axil : axil };
}

/** Las filas del sismo de la losa con un armado, y lo que no se puede dar por comprobado. */
export function filasSismoEscalera(s: SismoEscalera, canto: number, material: Extract<Material, { tipo: "hormigon" }>, a: ArmadoEscalera, datos?: DatosArmado): { filas: FilaEscalera[]; pendientes: string[] } {
  if (s.faltaSinMurete) return { filas: [], pendientes: ["con el sismo, su rellano se levantaría de su murete, y no se ha podido calcular sin él"] };
  const k = { ...DATOS_ARMADO, ...datos };
  const h = 1000 * canto;
  const fcd = getConcrete(material.fck).fcd;
  /** Las barras de una cara, su canto útil y su grupo. */
  const cara = (barras: CorteSismo["barras"], abajo: boolean): { b: BarrasCada; d: number; grupo: GrupoEscalera } => {
    const ppal = abajo ? a.inferior : a.superior;
    if (barras === "principal") return { b: ppal, d: h - k.recubrimiento - ppal.diametro / 2, grupo: abajo ? "inferior" : "superior" };
    const b = abajo ? (a.rellano ?? a.reparto) : a.reparto;
    return { b, d: h - k.recubrimiento - ppal.diametro - b.diametro / 2, grupo: abajo && a.rellano ? "rellano" : "reparto" };
  };
  const n1 = (x: number) => x.toFixed(1).replace(".", ",");
  const peor = new Map<string, FilaEscalera>();
  const poner = (f: Omit<FilaEscalera, "aprovechamiento" | "estado" | "planta" | "franja" | "x" | "comb">, u: number, c: CorteSismo, origen: OrigenSismoEscalera) => {
    const antes = peor.get(f.id);
    if (antes && (antes.aprovechamiento === null || u <= antes.aprovechamiento)) return;
    const fila: FilaEscalera = { ...f, aprovechamiento: Number.isFinite(u) ? u : null, estado: estadoCapas(u), planta: c.planta, franja: c.franja, x: c.x, comb: c.comb };
    apuntar(fila, origen);
    peor.set(f.id, fila);
  };
  let apriete = 0;
  for (const c of s.cortes) {
    apriete = Math.max(apriete, c.n);
    const [inf, sup] = [cara(c.barras, true), cara(c.barras, false)];
    const que = c.barras === "principal" ? "a lo largo" : "a través, en el rellano";
    for (const [abajo, tira, otra] of [[true, inf, sup], [false, sup, inf]] as const) {
      const seccion = { b: 1000, h, fck: material.fck, fyk: k.fyk, yComp: h - otra.d, AsComp: areaCada(otra.b), yTens: tira.d, AsTens: areaCada(tira.b) };
      const id = `losa/sismo-${c.barras === "principal" ? "" : "rellano-"}${abajo ? "inferior" : "superior"}`;
      for (const tiro of [true, false]) {
        const con = (veces: number) => {
          const x = esfuerzos(c, abajo, tiro, veces, h, material.fck, fcd);
          const r = capacidadFranja(seccion, Number.isFinite(x.n) ? x.n : 1e9);
          return { ...x, r, cabe: r.mode === "ok" && x.M <= r.MRd };
        };
        const ahora = con(1);
        if (!(ahora.M > 1e-9 || Math.abs(ahora.n) > 1e-9)) continue;
        // El inverso de lo que se puede multiplicar todo. Si cabe con lo de la peor hasta ahora, ésta no manda
        const antes = peor.get(id)?.aprovechamiento;
        if (antes !== undefined && antes !== null && antes > 0 && con(1 / antes).cabe) continue;
        let [bien, mal] = [0, 1];
        while (con(mal).cabe && mal < 1e6) [bien, mal] = [mal, 2 * mal];
        for (let i = 0; i < 40; i++) { const m = (bien + mal) / 2; if (con(m).cabe) bien = m; else mal = m; }
        const fin = con(bien);
        poner({ id, descripcion: `Con el sismo, unida a los forjados: flexión con su ${tiro ? "tiro" : "apretón"} en las barras de ${abajo ? "abajo" : "arriba"}, ${que}`, articulo: "CE Anejo 19 §6.1; NCSE-02 4.2.4", valor: Number.isFinite(ahora.n) ? `M = ${n1(ahora.M)} kN·m/m con N = ${n1(Math.abs(ahora.n))} kN/m` : `M = ${n1(ahora.M)} kN·m/m, y en su plano más de lo que resiste el hormigón`, limite: `aguanta ${bien.toFixed(2).replace(".", ",")} veces eso`, grupo: tira.grupo }, bien > 0 ? 1 / bien : Infinity, c, { que: "sismo", fila: "flexion", c, h, fck: material.fck, fyk: k.fyk, abajo, tira, otra, veces: bien, M: fin.M, n: fin.n, r: fin.r });
      }
    }
    // El cortante sin cercos, con lo que le quita el tiro (CE Anejo 19 §6.2.2)
    // El sismo dobla hacia los dos lados: la cara que menos aguanta de las que pueden tirar
    const resiste = (y: typeof inf) => Math.max(0, vrdcCara({ As: areaCada(y.b), d: y.d }, 1000, material.fck) - 0.15 * (c.n / h) * y.d);
    const tiran = [...(c.inferior > 0 || c.m >= c.superior ? [inf] : []), ...(c.superior > 0 || c.m >= c.inferior ? [sup] : [])];
    const debil = tiran.reduce((a, b) => (resiste(b) < resiste(a) ? b : a));
    const VRd = resiste(debil);
    const V = c.V + c.v;
    poner({ id: "losa/sismo-cortante", descripcion: "Con el sismo, unida a los forjados: cortante sin cercos, con el tiro", articulo: "CE Anejo 19 §6.2.2; NCSE-02 4.2.4", valor: `${n1(V)} kN/m`, limite: `${n1(VRd)} kN/m`, grupo: "seccion" }, VRd > 0 ? V / VRd : Infinity, c, { que: "sismo", fila: "cortante", c, h, fck: material.fck, fyk: k.fyk, tira: debil, VRd });
  }
  const pendientes = apriete > COMPRESION_ESCALERA * fcd * h ? [`el sismo la aprieta entre los forjados con ${Math.round(apriete)} kN/m, más de una décima parte de lo que resiste su hormigón: trabaja como un puntal, y su pandeo no se comprueba`] : [];
  return { filas: [...peor.values()], pendientes };
}
