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
 */
import { conjuntoCombinaciones } from "../agente/combinaciones.ts";
import type { Consultas } from "../compilador/consultas.ts";
import type { LaminaEscalera } from "../compilador/escaleraSismo.ts";
import type { EscaleraCalculada, MureteEscalera, PisoEscalera } from "../compilador/escaleras.ts";
import type { Material } from "../compilador/fisico.ts";
import { enEsquina } from "../compilador/plantaEscalera.ts";
import { cortante, estacionesViga, momento } from "../compilador/vigaQuebrada.ts";
import { respuestasModales } from "../motor/espectral.ts";
import { DATOS_ARMADO, type ArmadoEscalera, type BarrasCada, type DatosArmado } from "./armado.ts";
import { estadoCapas } from "./capas.ts";
import { areaCada } from "./comprobar/chapas.ts";
import { vrdcCara } from "./comprobar/losas.ts";
import { capacidadFranja } from "./comprobar/muros.ts";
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
  comb: string;
}

export interface SismoEscalera {
  cortes: CorteSismo[];
  /** El murete con lo que le llega en la situación sísmica (como una carga más de cada rellano) y sus combinaciones. */
  murete: MureteEscalera[];
  combinaciones: Combinacion[];
  /** El murete tendría que tirar de la escalera, y no puede. */
  levanta: boolean;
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
  /** El centro, en partes de su largo en esa dirección, y lo que mide ahí la lámina, m. */
  s: number;
  largo: number;
  /** En un rellano de ida y vuelta, de cuál de los dos tramos es. */
  tramo?: 0 | 1;
  /** Llega con él a un borde del forjado. */
  borde: boolean;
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
      r.push({ laminas: g.cs.map((c) => ({ i: en(f, c).i, ancho: en(f, c).l.ancho })), dir: 1, s: (f + 0.5) / filas, largo: en(f, 0).l.largo, ...(g.tramo !== undefined ? { tramo: g.tramo } : {}), borde: parte === "tramo" && ((k === 0 && f === 0) || (k === ultimo && f === filas - 1)) });
  if (parte === "rellano") {
    let v = 0;
    const total = cs.reduce((s, c) => s + en(0, c).l.ancho, 0);
    for (const c of cs) {
      const w = en(0, c).l.ancho;
      r.push({ laminas: Array.from({ length: filas }, (_, f) => ({ i: en(f, c).i, ancho: en(f, c).l.largo })), dir: 2, s: (v + w / 2) / total, largo: w, borde: false });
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

const MEDIDAS = ["inferior", "superior", "V", "m", "v", "n", "mz", "n12"] as const;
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
  const respuestas = respuestasModales(alt);
  const desde = q.nb - respuestas.length;
  // Detrás de lo de sus nudos, las barras y las láminas
  const enBarras = respuestas[0]!.anejo!.length - 12 * de.puntales.length - 8 * de.laminas.length;
  // Las que llevan el sismo con las escaleras: sus cargas y sus factores del sismo, en valor absoluto
  const nc = q.fisico.casos.length;
  const conSismo = cc.valor.factores.flatMap((f, i) => {
    const s = Array.from({ length: 4 }, (_, j) => Math.abs(f[nc - 4 + j]!));
    return s.some((x) => x > 0) ? [{ nombre: cc.valor.nombres[i]!, f: ks.map((k) => f[k]!) as [number, number, number], extraordinaria: true, s }] : [];
  });
  const vistas = new Map<string, (typeof conSismo)[number]>();
  for (const c of conSismo) { const y = `${c.f.join("|")}|${c.s.join("|")}`; if (!vistas.has(y)) vistas.set(y, c); }
  const combinaciones = [...vistas.values()];
  /** El valor de cada uno de los cuatro casos del sismo de unas variables dadas en cada modo, en valor absoluto. */
  const porCaso = (n: number, g: (anejo: Float64Array, r: Float64Array) => void): Float64Array => {
    const porBase = new Float64Array(q.nb * n);
    respuestas.forEach((m, i) => g(m.anejo!, porBase.subarray((desde + i) * n, (desde + i + 1) * n)));
    return q.sup.porLogico(porBase, n).slice((nc - 4) * n).map(Math.abs);
  };
  const mayor = (v: Float64Array, n: number, j: number, c: { s: number[] }) => c.s.reduce((t, f, k) => t + f * v[k * n + j]!, 0);

  // ── Los cortes de la losa ──
  const cortes: CorteSismo[] = [];
  const partes = new Map<string, { i: number; l: LaminaEscalera }[]>();
  de.laminas.forEach((l, i) => {
    if (l.escalera !== E.id) return;
    const clave = `${l.planta}|${l.parte}|${l.k}`;
    const x = partes.get(clave);
    if (x) x.push({ i, l });
    else partes.set(clave, [{ i, l }]);
  });
  const o8 = enBarras + 12 * de.puntales.length;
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
      const base = { planta: l.planta, franja: donde?.id ?? "rellano", x: donde?.x ?? c.s * c.laminas.length, barras: donde?.barras ?? ("transversal" as const) };
      for (const k of combinaciones) {
        const M = suma(k.f, Ms);
        const m = Math.max(mayor(v, N, 0, k), mayor(v, N, 1, k)) + mayor(v, N, 2, k);
        cortes.push({ ...base, inferior: Math.max(0, M), superior: Math.max(0, -M, ...enVano.map((y) => EN_FORJADO * suma(k.f, y))), V: Math.max(...Vs.map((y) => Math.abs(suma(k.f, y)))), m, v: mayor(v, N, 7, k), n: mayor(v, N, 3, k), mz: Math.max(mayor(v, N, 5, k), mayor(v, N, 6, k)), n12: mayor(v, N, 4, k), comb: k.nombre });
      }
    }
  }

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
  return { cortes: sinCubiertos(cortes), murete, combinaciones, levanta };
}

/** JU5: con qué se ha sacado una fila (`justificar/escaleras.ts`): su corte, las barras de la cara que tracciona y las de la otra, con su canto útil. mm y kN/m. */
export type OrigenSismoEscalera = { que: "sismo"; c: CorteSismo; h: number; fck: number; fyk: number; tira: { b: BarrasCada; d: number } } & (
  | { fila: "flexion"; abajo: boolean; otra: { b: BarrasCada; d: number }; /** < 0, tira. */ n: number; r: ReturnType<typeof capacidadFranja> | null }
  | { fila: "cortante"; VRd: number }
);

/** Las filas del sismo de la losa con un armado, y lo que no se puede dar por comprobado. */
export function filasSismoEscalera(s: SismoEscalera, canto: number, material: Extract<Material, { tipo: "hormigon" }>, a: ArmadoEscalera, datos?: DatosArmado): { filas: FilaEscalera[]; pendientes: string[] } {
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
    const axil = axilDeCorte(c, h, fcd);
    apriete = Math.max(apriete, c.n);
    const [inf, sup] = [cara(c.barras, true), cara(c.barras, false)];
    const que = c.barras === "principal" ? "a lo largo" : "a través, en el rellano";
    for (const [abajo, tira, otra, M] of [[true, inf, sup, c.inferior + c.m], [false, sup, inf, c.superior + c.m]] as const) {
      const seccion = { b: 1000, h, fck: material.fck, fyk: k.fyk, yComp: h - otra.d, AsComp: areaCada(otra.b), yTens: tira.d, AsTens: areaCada(tira.b) };
      for (const n of [-axil, axil]) {
        const r = Number.isFinite(n) ? capacidadFranja(seccion, n) : { mode: "nd-max", MRd: 0, NtRd: 0 };
        const u = r.mode === "ok" && r.MRd > 0 ? Math.max(M / r.MRd, n < 0 ? -n / r.NtRd : 0) : Infinity;
        poner({ id: `losa/sismo-${c.barras === "principal" ? "" : "rellano-"}${abajo ? "inferior" : "superior"}`, descripcion: `Con el sismo, unida a los forjados: flexión con su ${n < 0 ? "tiro" : "apretón"} en las barras de ${abajo ? "abajo" : "arriba"}, ${que}`, articulo: "CE Anejo 19 §6.1; NCSE-02 4.2.4", valor: Number.isFinite(n) ? `M = ${n1(M)} kN·m/m con N = ${n1(Math.abs(n))} kN/m` : `M = ${n1(M)} kN·m/m, y en su plano más de lo que resiste el hormigón`, limite: `${n1(r.MRd)} kN·m/m`, grupo: tira.grupo }, u, c, { que: "sismo", fila: "flexion", c, h, fck: material.fck, fyk: k.fyk, abajo, tira, otra, n, r: r.mode === "nd-max" && !Number.isFinite(n) ? null : (r as ReturnType<typeof capacidadFranja>) });
      }
    }
    // El cortante sin cercos, con lo que le quita el tiro (CE Anejo 19 §6.2.2)
    const debil = c.inferior + c.m >= c.superior + c.m ? inf : sup;
    const VRd = Math.max(0, vrdcCara({ As: areaCada(debil.b), d: debil.d }, 1000, material.fck) - 0.15 * (c.n / h) * debil.d);
    const V = c.V + c.v;
    poner({ id: "losa/sismo-cortante", descripcion: "Con el sismo, unida a los forjados: cortante sin cercos, con el tiro", articulo: "CE Anejo 19 §6.2.2; NCSE-02 4.2.4", valor: `${n1(V)} kN/m`, limite: `${n1(VRd)} kN/m`, grupo: "seccion" }, VRd > 0 ? V / VRd : Infinity, c, { que: "sismo", fila: "cortante", c, h, fck: material.fck, fyk: k.fyk, tira: debil, VRd });
  }
  const pendientes = apriete > COMPRESION_ESCALERA * fcd * h ? [`el sismo la aprieta entre los forjados con ${Math.round(apriete)} kN/m, más de una décima parte de lo que resiste su hormigón: trabaja como un puntal, y su pandeo no se comprueba`] : [];
  return { filas: [...peor.values()], pendientes };
}
