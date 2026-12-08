/**
 * Fase MU2 (`docs/fem3d/muros.md` §4.2): un muro desarrollado (sus tramos uno detrás de otro, en
 * (s, z): s a lo largo de su eje desde su primer punto, z la cota) con sus franjas de armado
 * coloreadas por una magnitud, y la planta con los muros coloreados por lo mismo.
 *
 * Magnitudes (`MAGNITUDES_MURO`), las de `fem consultar franja` de cada franja, bit a bit:
 * - la armadura vertical o la horizontal de cada cara (Wood–Armer, kN·m/m), la de sus franjas
 *   verticales u horizontales;
 * - la compresión vertical (−n mínimo de las verticales, kN/m) y el cortante fuera del plano (|v| de
 *   las verticales, kN/m).
 * Cada estación colorea su tramo de la franja: hasta la mitad de lo que hay hasta la estación de al
 * lado, y en una de fuerzas nodales sólo del lado que toma (la de debajo de una cota, hasta la cota; la
 * de encima, desde ella). En la planta, cada muro que llega a ella se colorea a lo largo con el mayor
 * valor de cada franja vertical en toda su altura, o, en las horizontales, con el mayor de las de esa
 * planta en cada estación.
 *
 * Puro: sin IO.
 */
import type { Consultas } from "../../compilador/consultas.ts";
import type { EnvolventeEstacionMuro, FranjaMuro } from "../../compilador/franjasMuros.ts";
import type { Vec2 } from "../../compilador/fisico.ts";
import { cotasPlantas } from "../../compilador/cotas.ts";
import type { ConjuntoCombinaciones } from "../combinaciones.ts";
import { cajaDe, rayado, rotulo, type EntradaLeyenda, type Escena, type ExtremoRotulado, type Primitiva } from "./escena.ts";
import { AVISO_PICOS, coloresSecuencia, limitesMapa, RAMPA_INFERIOR, RAMPA_SUPERIOR, rangoSinPicos, type EscalaMapa, type LimitesMapa } from "./isovalores.ts";
import { fondoModelo, PlantaFisica, type DatosVista } from "./modelo.ts";
import { capaEjesAlzado, ejeDeTramo } from "./ejes.ts";
import type { Muro } from "../../compilador/fisico.ts";
import { cabecera, caja } from "./resultados.ts";

export const MAGNITUDES_MURO = ["vertical-izquierda", "vertical-derecha", "horizontal-izquierda", "horizontal-derecha", "compresion", "cortante"] as const;
export type MagnitudMuro = (typeof MAGNITUDES_MURO)[number];

export const NOMBRES_MAGNITUD_MURO: Record<MagnitudMuro, string> = {
  "vertical-izquierda": "Armadura vertical, cara izquierda",
  "vertical-derecha": "Armadura vertical, cara derecha",
  "horizontal-izquierda": "Armadura horizontal, cara izquierda",
  "horizontal-derecha": "Armadura horizontal, cara derecha",
  compresion: "Compresión vertical",
  cortante: "Cortante fuera del plano",
};

export const UNIDAD_MAGNITUD_MURO: Record<MagnitudMuro, string> = {
  "vertical-izquierda": "kN·m/m",
  "vertical-derecha": "kN·m/m",
  "horizontal-izquierda": "kN·m/m",
  "horizontal-derecha": "kN·m/m",
  compresion: "kN/m",
  cortante: "kN/m",
};

/** La dirección de las franjas de una magnitud. */
export const direccionMagnitud = (m: MagnitudMuro): "vertical" | "horizontal" => (m.startsWith("horizontal") ? "horizontal" : "vertical");

/** El valor de una magnitud en una estación (≥ 0) y su combinación (índice; −1 si no pide). */
export function valorMagnitud(e: EnvolventeEstacionMuro, m: MagnitudMuro): { v: number; comb: number } {
  if (m.endsWith("izquierda")) return { v: e.izquierda, comb: e.combIzquierda };
  if (m.endsWith("derecha")) return { v: e.derecha, comb: e.combDerecha };
  if (m === "compresion") return e.nMin < 0 ? { v: -e.nMin, comb: e.combNMin } : { v: 0, comb: -1 };
  return { v: e.v, comb: e.combV };
}

/** Una celda coloreada: el tramo [a, b] (a lo largo) de una franja, con el valor de su estación. */
export interface CeldaMuro {
  franja: string;
  /** Rectángulo en el muro desarrollado (s, z). */
  rectangulo: [Vec2, Vec2, Vec2, Vec2];
  /** La estación: su coordenada a lo largo y su tipo. */
  l: number;
  tipo: string;
  v: number;
  comb: string;
}

/** Las celdas de un muro en una magnitud (las de las franjas de su dirección). */
export function celdasMuro(q: Consultas, cj: ConjuntoCombinaciones, muro: string, magnitud: MagnitudMuro): { celdas: CeldaMuro[]; franjas: FranjaMuro[] } | null {
  const fs = q.franjasMuro(muro);
  if (!fs.valido) return null;
  const dir = direccionMagnitud(magnitud);
  const celdas: CeldaMuro[] = [];
  const franjas = fs.valor.filter((f) => f.direccion === dir);
  for (const f of franjas) {
    const r = q.franjaMuro(f.id);
    const a = q.armadoFranjaMuro(f.id, cj.factores);
    if (!r.valido || !a.valido) continue;
    const ls = r.valor.estaciones.map((e) => e.l);
    const distintas = [...new Set(ls)].sort((x, y) => x - y);
    r.valor.estaciones.forEach((e, i) => {
      if (!e.valido) return;
      const k = distintas.indexOf(e.l);
      const antes = k > 0 ? (distintas[k - 1]! + e.l) / 2 : f.l0;
      const despues = k < distintas.length - 1 ? (e.l + distintas[k + 1]!) / 2 : f.l1;
      const [a0, b0] = [e.lado === 1 ? e.l : antes, e.lado === -1 ? e.l : despues];
      if (!(b0 > a0)) return;
      const w = valorMagnitud(a.valor[i]!, magnitud);
      const rect: [Vec2, Vec2, Vec2, Vec2] =
        dir === "vertical"
          ? [
              [f.t0, a0],
              [f.t1, a0],
              [f.t1, b0],
              [f.t0, b0],
            ]
          : [
              [a0, f.t0],
              [b0, f.t0],
              [b0, f.t1],
              [a0, f.t1],
            ];
      celdas.push({ franja: f.id, rectangulo: rect, l: e.l, tipo: e.tipo, v: w.v, comb: w.comb >= 0 ? cj.nombres[w.comb]! : "" });
    });
  }
  return { celdas, franjas };
}

/** Escala y colores de unas celdas (de 0 al mayor valor; `sin-picos`, sin el 1 % del área de arriba). */
export function escalaCeldas(celdas: readonly CeldaMuro[], magnitud: MagnitudMuro, escala: EscalaMapa = {}): { lm: LimitesMapa; colores: string[]; notas: string[]; picos: boolean; sinPicos: [number, number] | null } | null {
  if (!celdas.length) return null;
  const notas: string[] = [];
  const hasta = Math.max(...celdas.map((c) => c.v));
  const area = (c: CeldaMuro) => Math.abs((c.rectangulo[1][0] - c.rectangulo[0][0]) * (c.rectangulo[3][1] - c.rectangulo[0][1]));
  const rango = rangoSinPicos(
    celdas.map((c) => c.v),
    celdas.map(area),
  );
  const robusto: [number, number] | null = rango && rango[1] > 0 ? [0, rango[1]] : null;
  let lm = limitesMapa(0, hasta > 0 ? hasta : 1, escala, robusto);
  if ("error" in lm) {
    notas.push(`Escala no válida (${lm.error}): se dibuja la completa.`);
    lm = limitesMapa(0, hasta > 0 ? hasta : 1) as LimitesMapa;
  }
  const picos = !!robusto && escala.modo !== "sin-picos" && !(lm.fueraAbajo || lm.fueraArriba) && hasta > AVISO_PICOS * robusto[1];
  const rampa = magnitud.endsWith("derecha") ? RAMPA_SUPERIOR : RAMPA_INFERIOR;
  return { lm, colores: coloresSecuencia(lm.L.length - 1, rampa, { abajo: lm.fueraAbajo, arriba: lm.fueraArriba }), notas, picos, sinPicos: robusto };
}

/** La banda de un valor en unos límites. */
export function bandaDe(L: readonly number[], v: number): number {
  for (let b = L.length - 2; b >= 0; b--) if (v >= L[b]! - 1e-12) return b;
  return 0;
}

export function leyendaDe(L: readonly number[], colores: readonly string[], lm: LimitesMapa): EntradaLeyenda[] {
  const nb = L.length - 1;
  const r: EntradaLeyenda[] = [];
  for (let b = nb - 1; b >= 0; b--) {
    const texto = lm.fueraArriba && b === nb - 1 ? `más de ${rotulo(L[b]!, 4)} (fuera de la escala, rayado)` : lm.fueraAbajo && b === 0 ? `menos de ${rotulo(L[1]!, 4)} (fuera de la escala, rayado)` : `${rotulo(L[b]!, 4)} a ${rotulo(L[b + 1]!, 4)}`;
    r.push({ relleno: colores[b]!, texto });
  }
  return r;
}

export const NOTA_DESARROLLO = "El muro desarrollado: s a lo largo de su eje desde su primer punto (los tramos, uno detrás de otro) y la cota. Cada esquina, una línea continua; cada eje de replanteo que cruza un tramo, una vertical con su burbuja.";

/** La geometría de un muro desarrollado (s, z), lo que va debajo y encima de los resultados. */
export interface Desarrollo {
  zb: number;
  zc: number;
  /** El largo total. */
  S: number;
  /** El s del principio de cada tramo y su largo. */
  s0: number[];
  largos: number[];
  /** El eje de replanteo por el que va cada tramo (su id y lo que dice su burbuja), o null. */
  ejes: ({ id: string; nombre: string } | null)[];
  /** El fondo del muro (gris). */
  fondo: Primitiva[];
  /** Huecos, plantas, tramos, esquinas, ejes y contorno. */
  encima: Primitiva[];
  /** Lo que tiene que caber (con sitio para los rótulos de las plantas y las burbujas). */
  puntos: Vec2[];
  /** El s de unos puntos (x, y) de un mismo trozo de muro: todos en el tramo más cercano a su centro. */
  sDe: (pts: readonly (readonly number[])[]) => number[];
}

export function desarrollo(f: Consultas["fisico"], w: Muro): Desarrollo {
  const cotas = cotasPlantas(f.plantas);
  const ids = f.plantas.map((p) => p.id);
  const [kh, kb] = [ids.indexOf(w.hasta), ids.indexOf(w.desde)];
  const [zb, zc] = [cotas[kb] ?? 0, cotas[kh] ?? 0];
  const largos = w.puntos.slice(1).map((B, i) => Math.hypot(B[0] - w.puntos[i]![0], B[1] - w.puntos[i]![1]));
  const s0 = largos.map((_, i) => largos.slice(0, i).reduce((a, b) => a + b, 0));
  const S = largos.reduce((a, b) => a + b, 0);
  const H = Math.max(zc - zb, 1e-6);
  // Las burbujas, por encima del muro: a una fracción del largo, para que se separen de él en pantalla
  const margen = Math.max(0.6, 0.12 * H, 0.05 * S);
  const ejes = largos.map((_, i) => ejeDeTramo(f, w.puntos[i]!, w.puntos[i + 1]!, w.espesor));
  const fondo: Primitiva[] = [{ tipo: "poligono", anillos: [[[0, zb], [S, zb], [S, zc], [0, zc]]], estilo: "muro-alzado", objeto: w.id }];
  const encima: Primitiva[] = [];
  (w.huecos ?? []).forEach((h, i) => encima.push({ tipo: "poligono", anillos: [[[h.desde, zb + h.z0], [h.hasta, zb + h.z0], [h.hasta, zb + h.z1], [h.desde, zb + h.z1]]], estilo: "muro-hueco", objeto: `${w.id}/H${i + 1}` }));
  for (let k = kh; k <= kb; k++) {
    const z = cotas[k]!;
    encima.push({ tipo: "linea", puntos: [[0, z], [S, z]], estilo: "nivel" });
    encima.push({ tipo: "texto", p: [0, z], texto: `${ids[k]} ${z >= 0 ? "+" : ""}${rotulo(z, 4)}`, tamano: 11, dx: -6, dy: 4, ancla: "fin", prioridad: 50 });
  }
  // Los ejes que cruzan cada tramo (sin el suyo), una vez cada uno en cada s
  const vistos = new Set<string>();
  largos.forEach((L, i) => {
    const A = w.puntos[i]!;
    const B = w.puntos[i + 1]!;
    const [dx, dy] = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
    const c = { u: (p: Vec2) => s0[i]! + (p[0] - A[0]) * dx + (p[1] - A[1]) * dy, w: (p: Vec2) => -(p[0] - A[0]) * dy + (p[1] - A[1]) * dx };
    const capa = capaEjesAlzado(f, ejes[i] ? { eje: ejes[i]!.id } : {}, c, [s0[i]! - 1e-6, s0[i]! + L + 1e-6], [zc + margen, zb]);
    // De cinco en cinco (la línea y la burbuja y el texto de cada extremo); sólo la burbuja de arriba,
    // una vez por s. En una esquina, el eje por el que sigue el muro (el que cruza el tramo de antes),
    // no el del tramo de antes (que cruza a éste en su principio)
    for (let j = 0; j + 4 < capa.length; j += 5) {
      const l = capa[j]!;
      if (l.tipo !== "linea") continue;
      const id = (l as { objeto?: string }).objeto;
      const sx = l.puntos[0]![0];
      if (i > 0 && ejes[i - 1] && id === ejes[i - 1]!.id && Math.abs(sx - s0[i]!) < 1e-6) continue;
      const k = sx.toFixed(4);
      if (vistos.has(k)) continue;
      vistos.add(k);
      encima.push({ ...l, puntos: [[sx, zb], [sx, zc + margen]] }, capa[j + 1]!, capa[j + 2]!);
    }
  });
  // Los tramos: su número, su eje y su largo arriba; las esquinas, continuas
  largos.forEach((L, i) => {
    encima.push({ tipo: "texto", p: [s0[i]! + L / 2, zb], texto: `T${i + 1}${ejes[i] ? ` · eje ${ejes[i]!.nombre}` : ""} · ${rotulo(L, 4)} m`, tamano: 11, dy: 16, ancla: "medio", fondo: true, prioridad: 60 });
    if (i > 0) encima.push({ tipo: "linea", puntos: [[s0[i]!, zb], [s0[i]!, zc]], estilo: "contorno", objeto: w.id });
  });
  encima.push({ tipo: "linea", puntos: [[0, zb], [S, zb], [S, zc], [0, zc], [0, zb]], estilo: "contorno", objeto: w.id });
  const sDe = (pts: readonly (readonly number[])[]): number[] => {
    const cx = pts.reduce((a, p) => a + p[0]!, 0) / pts.length;
    const cy = pts.reduce((a, p) => a + p[1]!, 0) / pts.length;
    let [mejor, dmin] = [0, Infinity];
    largos.forEach((L, i) => {
      const A = w.puntos[i]!;
      const B = w.puntos[i + 1]!;
      const t = Math.max(0, Math.min(L, ((cx - A[0]) * (B[0] - A[0]) + (cy - A[1]) * (B[1] - A[1])) / L));
      const d = Math.hypot(A[0] + (t * (B[0] - A[0])) / L - cx, A[1] + (t * (B[1] - A[1])) / L - cy);
      if (d < dmin) [mejor, dmin] = [i, d];
    });
    const A = w.puntos[mejor]!;
    const B = w.puntos[mejor + 1]!;
    const L = largos[mejor]!;
    return pts.map((p) => s0[mejor]! + ((p[0]! - A[0]) * (B[0] - A[0]) + (p[1]! - A[1]) * (B[1] - A[1])) / L);
  };
  return { zb, zc, S, s0, largos, ejes, fondo, encima, puntos: [[-Math.max(1.5, 0.04 * S), zb - 0.04 * S - 0.3], [S, zc + margen + 0.04 * S]], sDe };
}

export interface OpcionesMuro {
  escala?: EscalaMapa;
}

/** El muro desarrollado con sus franjas coloreadas por la magnitud. */
export function vistaMuro(q: Consultas, muro: string, magnitud: MagnitudMuro, cj: ConjuntoCombinaciones, d: DatosVista, op: OpcionesMuro = {}): Escena {
  const f = q.fisico;
  const w = (f.muros ?? []).find((x) => x.id === muro);
  const u = UNIDAD_MAGNITUD_MURO[magnitud];
  const nombre = NOMBRES_MAGNITUD_MURO[magnitud];
  const P: Primitiva[] = [];
  const notas: string[] = [];
  const extremos: ExtremoRotulado[] = [];
  const puntos: Vec2[] = [];
  if (!w) return { titulo: d.nombre ?? "Proyecto", cabecera: [`Muro ${muro}: no existe`], primitivas: [], leyenda: [], notas: [`El muro ${muro} no está en el modelo.`], extremos: [], caja: [0, 0, 1, 1] };
  // La geometría desarrollada: los tramos, las plantas, los huecos, las esquinas y los ejes
  const g = desarrollo(f, w);
  puntos.push(...g.puntos);
  P.push(...g.fondo);
  // Las celdas
  const cs = celdasMuro(q, cj, muro, magnitud);
  const celdas = cs?.celdas ?? [];
  const esc = escalaCeldas(celdas, magnitud, op.escala);
  let mapa: Escena["mapa"];
  let leyenda: EntradaLeyenda[] = [];
  if (esc) {
    const { lm, colores } = esc;
    notas.push(...esc.notas);
    const porBanda = new Map<number, Vec2[][]>();
    for (const c of celdas) {
      const b = bandaDe(lm.L, c.v);
      const a = porBanda.get(b) ?? [];
      a.push([...c.rectangulo]);
      porBanda.set(b, a);
    }
    const [x0, y0, x1, y1] = cajaDe(celdas.flatMap((c) => c.rectangulo));
    const pasoRayado = Math.max(x1 - x0, y1 - y0) / 120;
    for (const [b, anillos] of [...porBanda].sort((x, y) => x[0] - y[0])) {
      P.push({ tipo: "region", anillos, estilo: "isobanda", relleno: colores[b]!, banda: b });
      if ((lm.fueraAbajo && b === 0) || (lm.fueraArriba && b === lm.L.length - 2)) for (const [p, qq] of rayado(anillos, [Math.SQRT1_2, Math.SQRT1_2], pasoRayado)) P.push({ tipo: "linea", puntos: [p, qq], estilo: "fuera-escala" });
    }
    leyenda = leyendaDe(lm.L, colores, lm);
    const dentro = lm.L.slice(lm.fueraAbajo ? 1 : 0, lm.fueraArriba ? lm.L.length - 1 : lm.L.length);
    const vmax = Math.max(...celdas.map((c) => c.v));
    mapa = { limites: dentro, paso: lm.paso, fueraAbajo: lm.fueraAbajo, fueraArriba: lm.fueraArriba, picos: esc.picos, minimo: 0, maximo: vmax, ...(esc.sinPicos ? { sinPicos: esc.sinPicos } : {}), envolvente: "max" };
    if (esc.picos && esc.sinPicos) notas.push(`La escala la marcan picos en menos del 2 % del área; sin ellos, de 0 a ${rotulo(esc.sinPicos[1])} ${u} (escala «sin picos»).`);
    // El máximo, rotulado con su franja y su combinación
    const m = celdas.reduce((a, c) => (c.v > a.v ? c : a), celdas[0]!);
    if (m.v > 0) {
      const p: Vec2 = [(m.rectangulo[0][0] + m.rectangulo[2][0]) / 2, (m.rectangulo[0][1] + m.rectangulo[2][1]) / 2];
      P.push({ tipo: "marca", p, forma: "circulo", radio: 6, estilo: "extremo-maximo", objeto: m.franja });
      P.push({ tipo: "texto", p, texto: `${rotulo(m.v)} ${u} · ${m.franja}`, tamano: 13, negrita: true, dx: 9, dy: -10, fondo: true, prioridad: 100, alternativas: [{ dx: -9, dy: -10, ancla: "fin" }], objeto: m.franja });
      extremos.push({ que: `Máximo de ${nombre.toLowerCase()}`, valor: m.v, unidad: u, objeto: m.franja, punto: p, comb: m.comb });
    }
  } else notas.push("Sin franjas con estaciones válidas en este muro.");
  // Las franjas, su contorno fino; los huecos, las plantas, las esquinas y los ejes, encima
  for (const fr of cs?.franjas ?? []) {
    const r: Vec2[] = fr.direccion === "vertical" ? [[fr.t0, fr.l0], [fr.t1, fr.l0], [fr.t1, fr.l1], [fr.t0, fr.l1]] : [[fr.l0, fr.t0], [fr.l1, fr.t0], [fr.l1, fr.t1], [fr.l0, fr.t1]];
    P.push({ tipo: "linea", puntos: [...r, r[0]!], estilo: "atenuado-linea", objeto: fr.id });
  }
  P.push(...g.encima);
  notas.push(
    NOTA_DESARROLLO, "Cada estación colorea su tramo de franja.",
    magnitud === "compresion" || magnitud === "cortante" ? "De sus franjas verticales de 1 m." : `Wood–Armer por combinación de sus franjas ${direccionMagnitud(magnitud) === "vertical" ? "verticales" : "horizontales"} de 1 m; la izquierda y la derecha, yendo del primer punto del muro al segundo (las del empuje).`,
    `Envolvente de las ${cj.factores.length} combinaciones de ${cj.descripcion}: en cada estación, la mayor.`,
  );
  return {
    titulo: d.nombre ?? "Proyecto",
    cabecera: [`Muro ${muro} desarrollado`, `Vista: ${nombre} (${u}), envolvente de ${cj.descripcion}`, `Huella ${d.huella.slice(0, 12)}`],
    primitivas: P,
    leyenda,
    tituloLeyenda: `${nombre} · ${u}`,
    notas,
    extremos,
    caja: cajaDe(puntos),
    ...(mapa ? { mapa } : {}),
  };
}

/**
 * La planta con los muros que llegan a ella coloreados a lo largo por la magnitud: con las franjas
 * verticales, el mayor valor de cada una en toda su altura; con las horizontales, el mayor de las de
 * esa planta en cada estación.
 */
export function vistaMurosPlanta(q: Consultas, planta: string, magnitud: MagnitudMuro, cj: ConjuntoCombinaciones, d: DatosVista, op: OpcionesMuro = {}): Escena {
  const pl = new PlantaFisica(q.fisico, planta);
  const u = UNIDAD_MAGNITUD_MURO[magnitud];
  const nombre = NOMBRES_MAGNITUD_MURO[magnitud];
  const P: Primitiva[] = [...fondoModelo(pl, { atenuado: true }).primitivas];
  const notas: string[] = [];
  const extremos: ExtremoRotulado[] = [];
  const dir = direccionMagnitud(magnitud);
  // Por muro que llega a la planta: sus celdas en planta (un trozo de su huella por tramo de s)
  const trozos: { muro: string; huella: Vec2[]; v: number; comb: string; franja: string }[] = [];
  for (const { m } of pl.muros()) {
    const cs = celdasMuro(q, cj, m.id, magnitud);
    if (!cs) continue;
    const largos = m.puntos.slice(1).map((B, i) => Math.hypot(B[0] - m.puntos[i]![0], B[1] - m.puntos[i]![1]));
    const s0 = largos.map((_, i) => largos.slice(0, i).reduce((a, b) => a + b, 0));
    /** La huella en planta del trozo [a, b] del tramo i. */
    const huella = (i: number, a: number, b: number): Vec2[] => {
      const A = m.puntos[i]!;
      const B = m.puntos[i + 1]!;
      const L = largos[i]!;
      const [ux, uy] = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
      const [nx, ny] = [-uy * (m.espesor / 2), ux * (m.espesor / 2)];
      const P0: Vec2 = [A[0] + (a - s0[i]!) * ux, A[1] + (a - s0[i]!) * uy];
      const P1: Vec2 = [A[0] + (b - s0[i]!) * ux, A[1] + (b - s0[i]!) * uy];
      return [
        [P0[0] + nx, P0[1] + ny],
        [P1[0] + nx, P1[1] + ny],
        [P1[0] - nx, P1[1] - ny],
        [P0[0] - nx, P0[1] - ny],
      ];
    };
    const tramoDe = (s: number) => Math.max(0, s0.findIndex((x, i) => s >= x - 1e-9 && s <= x + largos[i]! + 1e-9));
    if (dir === "vertical") {
      for (const f of cs.franjas) {
        const de = cs.celdas.filter((c) => c.franja === f.id);
        if (!de.length) continue;
        const mx = de.reduce((a, c) => (c.v > a.v ? c : a), de[0]!);
        trozos.push({ muro: m.id, huella: huella(f.tramo, f.t0, f.t1), v: mx.v, comb: mx.comb, franja: f.id });
      }
    } else {
      const deP = cs.franjas.filter((f) => f.planta === planta);
      // En cada tramo de s, el mayor de las franjas horizontales de la planta
      const porTramoS = new Map<string, { a: number; b: number; v: number; comb: string; franja: string }>();
      for (const c of cs.celdas) {
        if (!deP.some((f) => f.id === c.franja)) continue;
        const [a, b] = [c.rectangulo[0][0], c.rectangulo[1][0]];
        const k = `${a.toFixed(6)}:${b.toFixed(6)}`;
        const x = porTramoS.get(k);
        if (!x || c.v > x.v) porTramoS.set(k, { a, b, v: c.v, comb: c.comb, franja: c.franja });
      }
      for (const x of porTramoS.values()) trozos.push({ muro: m.id, huella: huella(tramoDe((x.a + x.b) / 2), x.a, x.b), v: x.v, comb: x.comb, franja: x.franja });
    }
  }
  let leyenda: EntradaLeyenda[] = [];
  let mapa: Escena["mapa"];
  if (trozos.length) {
    const celdas: CeldaMuro[] = trozos.map((t) => ({ franja: t.franja, rectangulo: t.huella as [Vec2, Vec2, Vec2, Vec2], l: 0, tipo: "", v: t.v, comb: t.comb }));
    const esc = escalaCeldas(celdas, magnitud, op.escala)!;
    notas.push(...esc.notas);
    for (const t of trozos) P.push({ tipo: "poligono", anillos: [t.huella], estilo: "isobanda", relleno: esc.colores[bandaDe(esc.lm.L, t.v)]!, objeto: t.muro });
    leyenda = leyendaDe(esc.lm.L, esc.colores, esc.lm);
    const dentro = esc.lm.L.slice(esc.lm.fueraAbajo ? 1 : 0, esc.lm.fueraArriba ? esc.lm.L.length - 1 : esc.lm.L.length);
    const m = trozos.reduce((a, t) => (t.v > a.v ? t : a), trozos[0]!);
    mapa = { limites: dentro, paso: esc.lm.paso, fueraAbajo: esc.lm.fueraAbajo, fueraArriba: esc.lm.fueraArriba, picos: esc.picos, minimo: 0, maximo: m.v, envolvente: "max" };
    if (m.v > 0) {
      const p: Vec2 = [(m.huella[0]![0] + m.huella[2]![0]) / 2, (m.huella[0]![1] + m.huella[2]![1]) / 2];
      P.push({ tipo: "marca", p, forma: "circulo", radio: 6, estilo: "extremo-maximo", objeto: m.muro });
      P.push({ tipo: "texto", p, texto: `${rotulo(m.v)} ${u} · ${m.franja}`, tamano: 13, negrita: true, dx: 9, dy: -10, fondo: true, prioridad: 100, alternativas: [{ dx: -9, dy: -10, ancla: "fin" }], objeto: m.muro });
      extremos.push({ que: `Máximo de ${nombre.toLowerCase()}`, valor: m.v, unidad: u, objeto: m.muro, punto: p, comb: m.comb });
    }
    for (const t of trozos) P.push({ tipo: "linea", puntos: [...t.huella, t.huella[0]!], estilo: "atenuado-linea", objeto: t.muro });
  } else notas.push("Ningún muro llega a esta planta.");
  notas.push(dir === "vertical" ? "Cada muro, a lo largo: el mayor valor de cada franja vertical de 1 m en toda su altura. El detalle, en el muro desarrollado (el alzado de Muros)." : "Cada muro, a lo largo: el mayor valor de sus franjas horizontales de esta planta en cada estación. El detalle, en el muro desarrollado (el alzado de Muros).");
  return {
    titulo: d.nombre ?? "Proyecto",
    cabecera: cabecera(pl, `Vista: muros, ${nombre} (${u}), envolvente de ${cj.descripcion}`, d),
    primitivas: P,
    leyenda,
    tituloLeyenda: `${nombre} · ${u}`,
    notas,
    extremos,
    caja: caja(pl),
    ...(mapa ? { mapa } : {}),
  };
}
