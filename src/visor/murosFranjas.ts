/**
 * Resultados · Muros, las franjas de armado fuera del desarrollado (`docs/fem3d/muros.md` §9.3): las
 * celdas de `celdasMuro` (cada estación, su tramo de franja, con el valor de `fem consultar franja`
 * bit a bit) llevadas a su sitio:
 * - en un alzado por un eje (`vistaAlzadoMurosFranjas`): los tramos de muro paralelos al plano y a
 *   menos de su profundidad, en (u, z), sobre el alzado del modelo en gris;
 * - en el 3D (`murosFranjas3D`): cada celda en el plano medio de su tramo, con la malla de los
 *   isovalores de I4; `lamina` de cada triángulo es el índice de su celda en `celdas`.
 * La escala, de 0 al mayor de lo que se ve (`escalaCeldas`, la del desarrollado).
 *
 * Puro: sin IO.
 */
import type { ConjuntoCombinaciones } from "../agente/combinaciones.ts";
import { SENO_PARALELO, vistaAlzado, type OpcionesAlzado, type PlanoAlzado } from "../agente/render/alzado.ts";
import { rotulo, type EntradaLeyenda, type EscalaDibujada, type Escena, type ExtremoRotulado, type Primitiva, type Vec2 } from "../agente/render/escena.ts";
import type { DatosVista } from "../agente/render/modelo.ts";
import { PlantaFisica } from "../agente/render/modelo.ts";
import { bandaDe, celdasMuro, escalaCeldas, leyendaDe, NOMBRES_MAGNITUD_MURO, UNIDAD_MAGNITUD_MURO, type CeldaMuro, type MagnitudMuro } from "../agente/render/muro.ts";
import type { Consultas } from "../compilador/consultas.ts";
import type { FranjaMuro } from "../compilador/franjasMuros.ts";
import type { Muro } from "../compilador/fisico.ts";
import { ejesPlano, sobreBase } from "./alzadoResultados.ts";
import type { ExtremoIsovalores } from "./isovalores3d.ts";

/** Una celda con su franja y su tramo: dónde está en el muro. */
interface CeldaTramo {
  muro: Muro;
  franja: FranjaMuro;
  celda: CeldaMuro;
  /** El tramo: su principio, su dirección unitaria y el s de su principio. */
  A: Vec2;
  dir: Vec2;
  s0: number;
}

/** Las celdas de unos muros, cada una con su tramo. */
function celdasTramos(q: Consultas, cj: ConjuntoCombinaciones, muros: readonly Muro[], magnitud: MagnitudMuro): CeldaTramo[] {
  const r: CeldaTramo[] = [];
  for (const w of muros) {
    const cs = celdasMuro(q, cj, w.id, magnitud);
    if (!cs) continue;
    const largos = w.puntos.slice(1).map((B, i) => Math.hypot(B[0] - w.puntos[i]![0], B[1] - w.puntos[i]![1]));
    const s0 = largos.map((_, i) => largos.slice(0, i).reduce((a, b) => a + b, 0));
    const porId = new Map(cs.franjas.map((f) => [f.id, f]));
    for (const c of cs.celdas) {
      const f = porId.get(c.franja);
      if (!f) continue;
      const A = w.puntos[f.tramo]!;
      const B = w.puntos[f.tramo + 1]!;
      const L = largos[f.tramo]!;
      r.push({ muro: w, franja: f, celda: c, A, dir: [(B[0] - A[0]) / L, (B[1] - A[1]) / L], s0: s0[f.tramo]! });
    }
  }
  return r;
}

/** El punto (x, y) de un s del muro en el tramo de una celda. */
const enPlanta = (t: CeldaTramo, s: number): Vec2 => [t.A[0] + (s - t.s0) * t.dir[0], t.A[1] + (s - t.s0) * t.dir[1]];

const NOTA = (m: MagnitudMuro) =>
  m === "compresion" || m === "cortante" ? "De sus franjas verticales de 1 m: cada estación colorea su tramo de franja." : `Wood–Armer por combinación de sus franjas ${m.startsWith("vertical") ? "verticales" : "horizontales"} de 1 m: cada estación colorea su tramo de franja. La izquierda y la derecha, yendo del primer punto del muro al segundo.`;

/** Las franjas de los muros paralelos al plano de un alzado, coloreadas por la magnitud. */
export function vistaAlzadoMurosFranjas(q: Consultas, plano: PlanoAlzado, magnitud: MagnitudMuro, cj: ConjuntoCombinaciones, d: DatosVista, o: Pick<OpcionesAlzado, "modo" | "analitico"> = {}): Escena {
  const f = q.fisico;
  const base = vistaAlzado(f, plano, d, { ...o, atenuado: true });
  const { nor, uu, ww, prof } = ejesPlano(plano);
  const u = UNIDAD_MAGNITUD_MURO[magnitud];
  const nombre = NOMBRES_MAGNITUD_MURO[magnitud];
  const todas = celdasTramos(q, cj, f.muros ?? [], magnitud).filter((t) => {
    if (Math.abs(t.dir[0] * nor[0] + t.dir[1] * nor[1]) >= SENO_PARALELO) return false;
    const fr = t.franja;
    const [a, b] = fr.direccion === "vertical" ? [fr.t0, fr.t1] : [fr.l0, fr.l1];
    return [a, b].every((s) => Math.abs(ww(enPlanta(t, s))) <= prof);
  });
  const P: Primitiva[] = [];
  const notas: string[] = [];
  const extremos: ExtremoRotulado[] = [];
  const puntos: Vec2[] = [];
  /** El rectángulo de una celda en (u, z). */
  const rect = (t: CeldaTramo): Vec2[] => t.celda.rectangulo.map((p) => [uu(enPlanta(t, p[0])), p[1]] as Vec2);
  const esc = escalaCeldas(
    todas.map((t) => ({ ...t.celda, rectangulo: rect(t) as CeldaMuro["rectangulo"] })),
    magnitud,
  );
  let leyenda: EntradaLeyenda[] = [];
  let mapa: Escena["mapa"];
  if (esc) {
    notas.push(...esc.notas);
    for (const t of todas) {
      const r = rect(t);
      puntos.push(...r);
      P.push({ tipo: "poligono", anillos: [r], estilo: "isobanda", relleno: esc.colores[bandaDe(esc.lm.L, t.celda.v)]! });
    }
    leyenda = leyendaDe(esc.lm.L, esc.colores, esc.lm);
    const nb = esc.lm.L.length - 1;
    const m = todas.reduce((a, t) => (t.celda.v > a.celda.v ? t : a), todas[0]!);
    mapa = { limites: esc.lm.L.slice(esc.lm.fueraAbajo ? 1 : 0, esc.lm.fueraArriba ? nb : nb + 1), paso: esc.lm.paso, fueraAbajo: esc.lm.fueraAbajo, fueraArriba: esc.lm.fueraArriba, picos: esc.picos, minimo: 0, maximo: m.celda.v, envolvente: "max" };
    // Los bordes de las franjas, finos (sin objeto: lo elegido se resalta con el muro del alzado, no celda a celda)
    const vistas = new Set<string>();
    for (const t of todas) {
      if (vistas.has(t.franja.id)) continue;
      vistas.add(t.franja.id);
      const fr = t.franja;
      const r: Vec2[] = (fr.direccion === "vertical" ? [[fr.t0, fr.l0], [fr.t1, fr.l0], [fr.t1, fr.l1], [fr.t0, fr.l1]] : [[fr.l0, fr.t0], [fr.l1, fr.t0], [fr.l1, fr.t1], [fr.l0, fr.t1]]).map((p) => [uu(enPlanta(t, p[0]!)), p[1]!] as Vec2);
      P.push({ tipo: "linea", puntos: [...r, r[0]!], estilo: "atenuado-linea" });
    }
    if (m.celda.v > 0) {
      const r = rect(m);
      const p: Vec2 = [(r[0]![0] + r[2]![0]) / 2, (r[0]![1] + r[2]![1]) / 2];
      P.push({ tipo: "marca", p, forma: "circulo", radio: 6, estilo: "extremo-maximo", objeto: m.muro.id });
      P.push({ tipo: "texto", p, texto: `${rotulo(m.celda.v)} ${u} · ${m.franja.id}`, tamano: 13, negrita: true, dx: 9, dy: -10, fondo: true, prioridad: 100, alternativas: [{ dx: -9, dy: -10, ancla: "fin" }], objeto: m.muro.id });
      extremos.push({ que: `Máximo de ${nombre.toLowerCase()}`, valor: m.celda.v, unidad: u, objeto: m.muro.id, punto: p, comb: m.celda.comb });
    }
    notas.push(NOTA(magnitud), `Envolvente de las ${cj.factores.length} combinaciones de ${cj.descripcion}: en cada estación, la mayor.`);
  } else notas.push("El plano no ve ningún muro paralelo a él (o sus franjas no tienen estaciones válidas). Con el muro elegido, el desarrollado los enseña todos.");
  return sobreBase(base, { cabecera: `Muros del plano: ${nombre} (${u}), envolvente de ${cj.descripcion}`, primitivas: P, leyenda, tituloLeyenda: `${nombre} · ${u}`, notas, extremos, puntos, ...(mapa ? { mapa } : {}) });
}

/** Lo de una celda que dice la sonda del 3D. */
export interface CeldaSonda {
  franja: string;
  muro: string;
  v: number;
  comb: string;
  /** La estación (s o z) y su tipo. */
  l: number;
  tipo: string;
}

/** Las franjas de los muros en el 3D. */
export interface MurosFranjas3D {
  magnitud: MagnitudMuro;
  unidad: string;
  tituloLeyenda: string;
  origen: [number, number, number];
  conjunto: { descripcion: string; n: number };
  triangulos: Float32Array;
  banda: Uint16Array;
  /** El índice de la celda de cada triángulo en `celdas`. */
  lamina: Int32Array;
  celdas: CeldaSonda[];
  colores: string[];
  sinMapa: Float32Array;
  isolineas: Float32Array;
  ceros: Float32Array;
  extremos: ExtremoIsovalores[];
  mapa?: EscalaDibujada;
  leyenda: EntradaLeyenda[];
  notas: string[];
}

/** Las celdas de los muros (los que llegan a `planta`, o todos) en el 3D. */
export function murosFranjas3D(q: Consultas, origen: [number, number, number], magnitud: MagnitudMuro, cj: ConjuntoCombinaciones, planta: string | null): MurosFranjas3D {
  const f = q.fisico;
  const muros = planta === null ? (f.muros ?? []) : new PlantaFisica(f, planta).muros().map(({ m }) => m);
  const todas = celdasTramos(q, cj, muros, magnitud);
  const u = UNIDAD_MAGNITUD_MURO[magnitud];
  const nombre = NOMBRES_MAGNITUD_MURO[magnitud];
  const tri: number[] = [];
  const banda: number[] = [];
  const lamina: number[] = [];
  const celdas: CeldaSonda[] = [];
  const iso: number[] = [];
  const notas: string[] = [];
  const extremos: ExtremoIsovalores[] = [];
  const rel = (p: Vec2, z: number, a: number[]) => a.push(p[0] - origen[0], p[1] - origen[1], z - origen[2]);
  const esc = escalaCeldas(
    todas.map((t) => t.celda),
    magnitud,
  );
  let leyenda: EntradaLeyenda[] = [];
  let mapa: EscalaDibujada | undefined;
  if (esc) {
    notas.push(...esc.notas);
    todas.forEach((t, k) => {
      const r = t.celda.rectangulo;
      const b = bandaDe(esc.lm.L, t.celda.v);
      for (const [i, j, m] of [
        [0, 1, 2],
        [0, 2, 3],
      ] as const) {
        for (const a of [i, j, m]) rel(enPlanta(t, r[a][0]), r[a][1], tri);
        banda.push(b);
        lamina.push(k);
      }
      celdas.push({ franja: t.franja.id, muro: t.muro.id, v: t.celda.v, comb: t.celda.comb, l: t.celda.l, tipo: t.celda.tipo });
    });
    // El contorno de cada franja
    const vistas = new Set<string>();
    for (const t of todas) {
      if (vistas.has(t.franja.id)) continue;
      vistas.add(t.franja.id);
      const fr = t.franja;
      const r: [number, number][] = fr.direccion === "vertical" ? [[fr.t0, fr.l0], [fr.t1, fr.l0], [fr.t1, fr.l1], [fr.t0, fr.l1]] : [[fr.l0, fr.t0], [fr.l1, fr.t0], [fr.l1, fr.t1], [fr.l0, fr.t1]];
      for (let i = 0; i < 4; i++) {
        const [a, b] = [r[i]!, r[(i + 1) % 4]!];
        rel(enPlanta(t, a[0]), a[1], iso);
        rel(enPlanta(t, b[0]), b[1], iso);
      }
    }
    leyenda = leyendaDe(esc.lm.L, esc.colores, esc.lm);
    const nb = esc.lm.L.length - 1;
    const m = todas.reduce((a, t) => (t.celda.v > a.celda.v ? t : a), todas[0]!);
    mapa = { limites: esc.lm.L.slice(esc.lm.fueraAbajo ? 1 : 0, esc.lm.fueraArriba ? nb : nb + 1), paso: esc.lm.paso, fueraAbajo: esc.lm.fueraAbajo, fueraArriba: esc.lm.fueraArriba, picos: esc.picos, minimo: 0, maximo: m.celda.v, ...(esc.sinPicos ? { sinPicos: esc.sinPicos } : {}), envolvente: "max" };
    if (m.celda.v > 0) {
      const r = m.celda.rectangulo;
      const s = (r[0][0] + r[2][0]) / 2;
      const p = enPlanta(m, s);
      extremos.push({ que: "máximo", valor: m.celda.v, objeto: m.franja.id, punto: [p[0], p[1], (r[0][1] + r[2][1]) / 2], texto: `máximo ${rotulo(m.celda.v)} ${u}`, comb: m.celda.comb });
    }
    notas.push(NOTA(magnitud), "Cada franja, en el plano medio de su tramo de muro.", planta === null ? `Todos los muros (${muros.length}), con una escala común.` : `Los muros que llegan a ${planta} (${muros.length}).`);
  } else notas.push(muros.length ? "Sin franjas con estaciones válidas." : planta === null ? "No hay muros." : `Ningún muro llega a ${planta}.`);
  return {
    magnitud,
    unidad: u,
    tituloLeyenda: `${nombre} · ${u}`,
    origen,
    conjunto: { descripcion: cj.descripcion, n: cj.factores.length },
    triangulos: Float32Array.from(tri),
    banda: Uint16Array.from(banda),
    lamina: Int32Array.from(lamina),
    celdas,
    colores: esc?.colores ?? [],
    sinMapa: new Float32Array(0),
    isolineas: Float32Array.from(iso),
    ceros: new Float32Array(0),
    extremos,
    ...(mapa ? { mapa } : {}),
    leyenda,
    notas,
  };
}
