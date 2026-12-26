/**
 * Fase VC (`docs/fem3d/viento-cubiertas.md` §8): la fachada de lo que no tiene diafragma rígido arriba. Recoge el
 * viento y lo pasa a las piezas de su plano que la sujetan (`apoya`) y a su pie. Es un faldón de pie: se reparte con
 * la misma regla (`repartirFaldon`), en las coordenadas de la pared, `s` a lo largo de su recta y `z` en altura.
 *
 * - **Hasta dónde sube:** en cada punto, hasta el plano del faldón de su planta que tiene encima; sin faldón, hasta la
 *   cota de la planta. Lo que queda bajo la rasante no recibe viento.
 * - **El pie** la sujeta si es el suelo (la planta más baja) o un forjado con diafragma rígido. Si no lo es (una
 *   planta de vigas sin diafragma), tiene que estar en `apoya` lo que la sujete allí.
 * - **Un forjado rígido que sólo llega a parte de la pared** (una entreplanta) no la corta: la fachada pasa por delante,
 *   del pie al alero, y no se apoya en él. Uno que la recorre entera, sí: su pie tiene que ir en ese forjado.
 * - **`vertical`** (VC-b, por defecto): la pared trabaja de abajo arriba, del pie a la viga, y de ella al par del
 *   hastial. **`horizontal`**: de pilar a pilar.
 *
 * Puro: sin IO.
 */
import type { Vec3 } from "../motor/modelo.ts";
import { puntosBarra } from "./barras.ts";
import { cotasPlantas } from "./cotas.ts";
import { plantasDeMadera } from "./diafragma.ts";
import { geometriaFaldon, repartirFaldon, SEPARACION_PLANO, type Apoyo, type CampoFaldon, type GeometriaFaldon, type ProblemaFaldon, type Reparto } from "./faldones.ts";
import type { Fachada, ModeloFisico, Vec2 } from "./fisico.ts";
import { areaConSigno, distanciaABorde, distanciaASegmento, puntoEnPoligono, type Region } from "./poligonos.ts";

/** El nombre del pie en el reparto. */
export const PIE = "@pie";
/** Lo que se mete hacia dentro la recta de la fachada para saber qué faldón tiene encima, m. */
const DENTRO = 0.01;

export interface GeometriaFachada {
  fachada: Fachada;
  /** Unitarios en planta: a lo largo (del primer punto al segundo) y hacia fuera. */
  t: Vec2;
  n: Vec2;
  L: number;
  /** La cota del pie, m, y a qué pasa: al suelo, a un forjado con diafragma rígido o a nada (`null`). */
  pie: { z: number; a: "suelo" | "diafragma" | null };
  /** La pared en (s, z), m, con su región, sus apoyos y la dirección en que trabaja: lo que pide `repartirFaldon`. */
  pared: { faldon: { id: string; contorno: readonly Vec2[] }; region: Region; apoyos: readonly Apoyo[]; area: number; u: Vec2; v: Vec2; sinCarga: readonly string[] };
  /** Los faldones que tiene encima. */
  faldones: readonly string[];
  /** Los forjados rígidos por delante de los que pasa, que no la recorren enteros. */
  porDelante: readonly string[];
}

type Resultado = { ok: true; valor: GeometriaFachada } | { ok: false; problema: ProblemaFaldon };

/** Si una planta tiene diafragma rígido (C1-d, MD-k): el escrito o el de por defecto. */
export function plantaRigida(m: ModeloFisico, id: string): boolean {
  const k = m.plantas.findIndex((p) => p.id === id);
  if (k < 0) return false;
  const cimentacion = (m.losas ?? []).some((l) => l.planta === id && l.cimentacion !== undefined);
  return (m.plantas[k]!.diafragma ?? (k === m.plantas.length - 1 || cimentacion || plantasDeMadera(m).has(id) ? "ninguno" : "rigido")) === "rigido";
}

/** Lo que puede separarse un forjado de la recta de una pared para llegar a ella, m. */
const LLEGA = 0.6;
/** Desde qué parte de su largo un forjado recorre una pared entera. */
const ENTERA = 0.95;

/** La parte (0…1) del largo de una pared a la que llega el forjado de una planta (sus losas y paños o, sin ellos, sus vigas). */
export function parteConForjado(m: ModeloFisico, planta: string, a: Vec2, b: Vec2): number {
  const forjados = [...(m.losas ?? []), ...(m.panos ?? [])].filter((l) => l.planta === planta && l.plano === undefined && Array.isArray(l.contorno) && l.contorno.length >= 3).map((l) => l.contorno);
  const vigas = forjados.length ? [] : (m.vigas ?? []).filter((v) => v.planta === planta).flatMap((v) => v.puntos.slice(1).map((q, i): [Vec2, Vec2] => [v.puntos[i]!, q]));
  if (!forjados.length && !vigas.length) return 1;
  const N = 40;
  let n = 0;
  for (let i = 0; i < N; i++) {
    const t = (i + 0.5) / N;
    const p: Vec2 = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
    if (forjados.some((c) => puntoEnPoligono(p, c) || distanciaABorde(p, c) <= LLEGA) || vigas.some(([x, y]) => distanciaASegmento(p, x, y) <= LLEGA)) n++;
  }
  return n / N;
}

/** Si el forjado rígido de una planta recorre entera una pared: la pared se apoya en él y no puede pasar por delante. */
export const cortaPared = (m: ModeloFisico, planta: string, a: Vec2, b: Vec2): boolean => plantaRigida(m, planta) && parteConForjado(m, planta, a, b) >= ENTERA;

/** Los faldones de una planta con su plano. */
export function faldonesDe(m: ModeloFisico, planta: string): GeometriaFaldon[] {
  return (m.faldones ?? []).flatMap((f) => {
    if (f.planta !== planta) return [];
    const g = geometriaFaldon(m, f);
    return g.ok ? [g.valor] : [];
  });
}

const esPunto = (q: unknown): q is Vec2 => Array.isArray(q) && q.length === 2 && q.every((x) => typeof x === "number" && Number.isFinite(x));
const m2 = (x: number) => x.toFixed(2).replace(".", ",").replace("-", "−");

/** La pared de una fachada con sus apoyos, o por qué no se puede. `rasante`: su cota, m. */
export function geometriaFachada(m: ModeloFisico, f: Fachada, rasante = -Infinity): Resultado {
  const mal = (codigo: string, mensaje: string, ids: string[] = []): Resultado => ({ ok: false, problema: { codigo, mensaje: `La fachada ${f.id}: ${mensaje}`, ids: [f.id, ...ids] } });
  const indice = (id: string) => m.plantas.findIndex((p) => p.id === id);
  const [k, kd] = [indice(f.planta), indice(f.desde)];
  if (k < 0) return mal("fisico/referencia", `la planta «${String(f.planta)}» no existe.`);
  if (kd < 0) return mal("fisico/referencia", `la planta «${String(f.desde)}» de su pie no existe.`);
  if (kd < k) return mal("fachada/plantas", `su pie (${f.desde}) está por encima de la planta en la que acaba (${f.planta}).`);
  if (!Array.isArray(f.puntos) || f.puntos.length !== 2 || !f.puntos.every(esPunto)) return mal("fisico/valor-no-valido", "necesita sus dos extremos en planta, [x, y].");
  if (f.trabaja !== undefined && f.trabaja !== "vertical" && f.trabaja !== "horizontal") return mal("fisico/valor-no-valido", 'trabaja tiene que ser "vertical" u "horizontal".');
  const [a, b] = f.puntos;
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (!(L > 0.05)) return mal("fisico/valor-no-valido", "sus dos extremos son el mismo punto.");
  // Exacta si va según X o según Y
  const t: Vec2 = Math.abs(b[1] - a[1]) < 1e-9 * L ? [Math.sign(b[0] - a[0]), 0] : Math.abs(b[0] - a[0]) < 1e-9 * L ? [0, Math.sign(b[1] - a[1])] : [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  const n: Vec2 = [t[1], -t[0]];
  const cotas = cotasPlantas(m.plantas);
  const [z1, z0] = [cotas[k], cotas[kd]];
  if (z1 === null || z1 === undefined || z0 === null || z0 === undefined) return mal("faldon/sin-cota", "no se sabe la cota de sus plantas.");
  // Un diafragma rígido por en medio ya recoge su banda con el viento de los edificios de pisos
  if (kd > k && plantaRigida(m, f.planta)) return mal("fachada/planta-rigida", `la planta ${f.planta} tiene diafragma rígido y ya recoge el viento de sus fachadas. Lo que falta es lo que sube desde ella: ponga su pie en ${f.planta}.`, [f.planta]);
  const porDelante: string[] = [];
  for (let i = k + 1; i < kd; i++) {
    const id = m.plantas[i]!.id;
    if (!plantaRigida(m, id)) continue;
    if (cortaPared(m, id, a, b)) return mal("fachada/planta-rigida", `entre su pie y su cabeza está ${id}, que tiene diafragma rígido y la recorre entera: ponga su pie en ella.`, [id]);
    porDelante.push(id);
  }
  const pie: GeometriaFachada["pie"] = { z: z0, a: kd === m.plantas.length - 1 ? "suelo" : plantaRigida(m, f.desde) ? "diafragma" : null };

  // El borde de arriba: entre los cruces con los faldones, una recta
  const fs = faldonesDe(m, f.planta);
  const punto = (s: number, d = 0): Vec2 => [a[0] + s * t[0] - d * n[0], a[1] + s * t[1] - d * n[1]];
  const cortes = [0, L];
  for (const g of fs)
    for (let i = 0; i < g.faldon.contorno.length; i++) {
      const [p, q] = [g.faldon.contorno[i]!, g.faldon.contorno[(i + 1) % g.faldon.contorno.length]!];
      const O = punto(0, DENTRO);
      const [dp, dq] = [p, q].map((x) => (x[0] - O[0]) * n[0] + (x[1] - O[1]) * n[1]) as [number, number];
      if (dp * dq >= 0) continue;
      const w = dp / (dp - dq);
      const s = (p[0] + w * (q[0] - p[0]) - O[0]) * t[0] + (p[1] + w * (q[1] - p[1]) - O[1]) * t[1];
      if (s > 1e-6 && s < L - 1e-6) cortes.push(s);
    }
  cortes.sort((x, y) => x - y);
  const zBajo = Math.max(z0, rasante);
  const arriba: Vec2[] = [];
  const encima = new Set<string>();
  for (let i = 0; i + 1 < cortes.length; i++) {
    const [s0, s1] = [cortes[i]!, cortes[i + 1]!];
    if (s1 - s0 < 1e-6) continue;
    const M = punto((s0 + s1) / 2, DENTRO);
    const z = (g: GeometriaFaldon, s: number) => ((p) => g.plano[0] * p[0] + g.plano[1] * p[1] + g.plano[2])(punto(s));
    const g = fs.filter((x) => puntoEnPoligono(M, x.faldon.contorno)).sort((p, q) => z(q, (s0 + s1) / 2) - z(p, (s0 + s1) / 2))[0];
    if (g) encima.add(g.faldon.id);
    for (const [s, h] of g ? [[s0, z(g, s0)] as const, [s1, z(g, s1)] as const] : [[s0, z1] as const, [s1, z1] as const]) {
      const u = arriba[arriba.length - 1];
      const q: Vec2 = [s, Math.max(h, zBajo)];
      if (!u || Math.hypot(u[0] - q[0], u[1] - q[1]) > 1e-6) arriba.push(q);
    }
  }
  // Sin repetir el pie donde la pared no tiene altura (los aleros de un hastial sobre un forjado)
  const contorno: Vec2[] = [[0, zBajo], [L, zBajo], ...[...arriba].reverse()].filter((q, i, o) => Math.hypot(q[0] - o[(i + o.length - 1) % o.length]![0], q[1] - o[(i + o.length - 1) % o.length]![1]) > 1e-6) as Vec2[];
  const area = contorno.length < 3 ? 0 : Math.abs(areaConSigno(contorno));
  if (!(area > 0.01 * L)) return mal("fachada/sin-altura", `no tiene altura: su pie está a la cota ${m2(zBajo)} m y no sube por encima.`);

  // Los apoyos, en (s, z)
  if (!Array.isArray(f.apoya)) return mal("fisico/valor-no-valido", "apoya tiene que ser una lista de piezas.");
  if (new Set(f.apoya).size !== f.apoya.length) return mal("fisico/valor-no-valido", "hay una pieza repetida en apoya.");
  const local = (P: Vec3): Vec3 => [(P[0] - a[0]) * t[0] + (P[1] - a[1]) * t[1], P[2], (P[0] - a[0]) * n[0] + (P[1] - a[1]) * n[1]];
  const apoyos: Apoyo[] = [];
  let fuera: { id: string; d: number } | null = null;
  const poner = (pieza: string, tipo: Apoyo["tipo"], A: Vec3, B: Vec3, s0 = 0) => {
    const [p, q] = [local(A), local(B)];
    const d = Math.max(Math.abs(p[2]), Math.abs(q[2]));
    if (d > SEPARACION_PLANO) {
      if (tipo !== "viga") fuera ??= { id: pieza, d };
      return;
    }
    apoyos.push({ pieza, tipo, A: [p[0], p[1], 0], B: [q[0], q[1], 0], s0, L: Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]) });
  };
  for (const id of f.apoya) {
    const [ba, vi, pi] = [m.barras?.find((x) => x.id === id), m.vigas?.find((x) => x.id === id), m.pilares?.find((x) => x.id === id)];
    if (ba) {
      const AB = puntosBarra(m.plantas, ba);
      if (!AB) return mal("faldon/sin-cota", `no se sabe la cota de la barra ${id}.`, [id]);
      poner(id, "barra", AB[0], AB[1]);
    } else if (vi) {
      const z = cotas[indice(vi.planta)];
      if (z === null || z === undefined) return mal("faldon/sin-cota", `no se sabe la cota de la viga ${id}.`, [id]);
      const antes = apoyos.length;
      let s = 0;
      for (let i = 0; i + 1 < vi.puntos.length; i++) {
        const [p, q] = [vi.puntos[i]!, vi.puntos[i + 1]!];
        const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (l > 0) poner(id, "viga", [p[0], p[1], z], [q[0], q[1], z], s);
        s += l;
      }
      if (apoyos.length === antes) fuera ??= { id, d: Infinity };
    } else if (pi) {
      const [zc, zb] = [cotas[indice(pi.hasta)], cotas[indice(pi.desde)]];
      if (zc === null || zc === undefined || zb === null || zb === undefined) return mal("faldon/sin-cota", `no se sabe la cota del pilar ${id}.`, [id]);
      poner(id, "pilar", [pi.x, pi.y, zb], [pi.x, pi.y, zc]);
    } else return mal("fisico/referencia", `apoya en «${String(id)}», que no es ninguna viga, barra ni pilar.`);
  }
  if (fuera) return mal("fachada/fuera-de-su-plano", `la pieza ${(fuera as { id: string }).id} no está en su plano (a más de ${m2(SEPARACION_PLANO)} m).`, [(fuera as { id: string }).id]);
  const horizontal = f.trabaja === "horizontal";
  if (!horizontal && pie.a) apoyos.push({ pieza: PIE, tipo: "pie", A: [-1, zBajo, 0], B: [L + 1, zBajo, 0], s0: 0, L: L + 2 });
  const [u, v]: [Vec2, Vec2] = horizontal ? [[0, 1], [1, 0]] : [[1, 0], [0, 1]];
  const recogen = apoyos.filter((x) => Math.abs((x.B[0] - x.A[0]) * u[0] + (x.B[1] - x.A[1]) * u[1]) >= Math.sin(Math.PI / 36) * Math.hypot(x.B[0] - x.A[0], x.B[1] - x.A[1]) && Math.hypot(x.B[0] - x.A[0], x.B[1] - x.A[1]) > 1e-6);
  return {
    ok: true,
    valor: {
      fachada: f,
      t,
      n,
      L,
      pie,
      pared: { faldon: { id: f.id, contorno }, region: { contorno, huecos: [] }, apoyos: recogen, area, u, v, sinCarga: [...new Set(apoyos.filter((x) => !recogen.includes(x)).map((x) => x.pieza))] },
      faldones: [...encima],
      porDelante,
    },
  };
}

/** Lo que recibe cada apoyo de la fachada de una carga por m² de pared. */
export function repartirFachada(g: GeometriaFachada, campo?: CampoFaldon): Reparto {
  const r = repartirFaldon(g.pared, campo);
  if (r.ok) return { ...r, avisos: [] };
  // El punto del mensaje del faldón está en (s, z): aquí se dice como se ve en la pared
  const [, ancho, s, z] = /franja de ([\d,−]+) m junto a \(([-−\d,]+); ([-−\d,]+)\)/.exec(r.problema.mensaje) ?? [];
  const horizontal = g.fachada.trabaja === "horizontal";
  return {
    ok: false,
    problema: {
      codigo: "fachada/sin-apoyo",
      mensaje: horizontal
        ? `La fachada ${g.fachada.id}: a la cota ${z ?? "?"} m no tiene pilares a los dos lados que la sujeten. Añada un montante o una viga y póngala a trabajar de abajo arriba.`
        : `La fachada ${g.fachada.id}: a ${s ?? "?"} m de su primer extremo, en un ancho de ${ancho ?? "?"} m, no tiene ${g.pie.a ? "ninguna viga ni barra arriba" : "dónde apoyar abajo y arriba"} que la sujete. Añádala en «apoya» o pásela a los pilares.`,
      ids: [g.fachada.id],
    },
  };
}

const antihorario = (p: readonly Vec2[]): readonly Vec2[] => (areaConSigno(p) < 0 ? [...p].reverse() : p);
const unitario = (a: Vec2, b: Vec2): Vec2 => {
  const [x, y] = [b[0] - a[0], b[1] - a[1]];
  const l = Math.hypot(x, y);
  return Math.abs(y) < 1e-9 * l ? [Math.sign(x), 0] : Math.abs(x) < 1e-9 * l ? [0, Math.sign(y)] : [x / l, y / l];
};
/** Dos puntos de un contorno dibujado a esta distancia son el mismo, m. */
const JUNTO = 0.05;

/** Los lados de un contorno, partidos por los vértices de los otros, que no dan a ninguno de ellos. */
function ladosLibres(ps: readonly (readonly Vec2[])[]): [Vec2, Vec2][] {
  const as = ps.map(antihorario);
  return as.flatMap((p, k) =>
    p.flatMap((a, i): [Vec2, Vec2][] => {
      const b = p[(i + 1) % p.length]!;
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 1e-6) return [];
      const t = unitario(a, b);
      const cortes = [0, L];
      as.forEach((q, j) => {
        if (j === k) return;
        for (const v of q) {
          const s = (v[0] - a[0]) * t[0] + (v[1] - a[1]) * t[1];
          if (s > JUNTO && s < L - JUNTO && Math.abs((v[0] - a[0]) * t[1] - (v[1] - a[1]) * t[0]) <= JUNTO) cortes.push(s);
        }
      });
      cortes.sort((x, y) => x - y);
      return cortes.slice(1).flatMap((s1, n): [Vec2, Vec2][] => {
        const s0 = cortes[n]!;
        if (s1 - s0 < 1e-6) return [];
        const s = (s0 + s1) / 2;
        const M: Vec2 = [a[0] + s * t[0] + (JUNTO + 0.01) * t[1], a[1] + s * t[1] - (JUNTO + 0.01) * t[0]];
        if (as.some((q, j) => j !== k && puntoEnPoligono(M, q))) return [];
        return [[[a[0] + s0 * t[0], a[1] + s0 * t[1]], n === cortes.length - 2 ? b : [a[0] + s1 * t[0], a[1] + s1 * t[1]]]];
      });
    }),
  );
}

/** Si dos contornos comparten un trozo de borde (o se solapan): dos faldones de una misma cubierta. */
export function juntos(p: readonly Vec2[], q: readonly Vec2[]): boolean {
  const largo = (ls: readonly [Vec2, Vec2][]) => ls.reduce((s, [a, b]) => s + Math.hypot(b[0] - a[0], b[1] - a[1]), 0);
  const suyo = (r: readonly Vec2[]) => largo(r.map((a, i) => [a, r[(i + 1) % r.length]!] as [Vec2, Vec2]));
  return suyo(p) + suyo(q) - largo(ladosLibres([p, q])) > 0.2;
}

/** El contorno de fuera de unos faldones que se tocan, en anillos, sin los vértices de en medio de un lado. */
function anillosDeFuera(ps: readonly (readonly Vec2[])[]): Vec2[][] {
  const libres = ladosLibres(ps);
  const r: Vec2[][] = [];
  while (libres.length) {
    const primero = libres.shift()!;
    const anillo = [primero];
    for (;;) {
      const fin = anillo[anillo.length - 1]![1];
      const cerca = libres.map(([a], i) => [Math.hypot(a[0] - fin[0], a[1] - fin[1]), i] as const).sort((x, y) => x[0] - y[0])[0];
      if (!cerca || cerca[0] > 3 * JUNTO || Math.hypot(primero[0][0] - fin[0], primero[0][1] - fin[1]) < cerca[0]) break;
      anillo.push(libres.splice(cerca[1], 1)[0]!);
    }
    let v = anillo.map((l) => l[0]);
    for (let cambia = true; cambia && v.length > 3; ) {
      const n = v.length;
      const i = v.findIndex((b, k) => {
        const [a, c] = [v[(k + n - 1) % n]!, v[(k + 1) % n]!];
        return Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.1 || Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) < 0.02 * Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(c[0] - b[0], c[1] - b[1]);
      });
      cambia = i >= 0;
      if (cambia) v = v.filter((_, k) => k !== i);
    }
    if (v.length >= 3 && Math.abs(areaConSigno(v)) > 0.5) r.push(v);
  }
  return r;
}

/** Lo que puede volar una cubierta más allá de su fachada para buscarla dentro, m. */
const VUELO = 1.5;

export type LadoCubierta = Pick<Fachada, "planta" | "desde" | "puntos"> & { muro?: string };

/**
 * El perímetro cerrado bajo la cubierta de una planta: cada lado de los faldones, metido hasta la primera línea de
 * vigas, pilares o muros (o el borde del forjado de debajo). Es donde van sus fachadas, antihorario. `muro`, el que cierra
 * ese lado: ahí no va una fachada (el viento sobre un muro no lo pone el programa).
 */
export function contornoCubierta(m: ModeloFisico, planta: string): LadoCubierta[] {
  const k = m.plantas.findIndex((p) => p.id === planta);
  if (k < 0) return [];
  let kd = k;
  if (!plantaRigida(m, planta)) for (kd = k + 1; kd < m.plantas.length - 1 && !plantaRigida(m, m.plantas[kd]!.id); ) kd++;
  if (kd >= m.plantas.length) return [];
  const desde = m.plantas[kd]!.id;
  const indice = (id: string) => m.plantas.findIndex((p) => p.id === id);
  /** El pie de un lado: el primer forjado rígido que lo recorre entero (una entreplanta que sólo llega a parte no), o la planta más baja. */
  const pieDe = (a: Vec2, b: Vec2): string => {
    let i = kd;
    while (i > k && i < m.plantas.length - 1 && !cortaPared(m, m.plantas[i]!.id, a, b)) i++;
    return m.plantas[i]!.id;
  };

  // Las líneas a las que puede ir una fachada: [a, b, prioridad]
  const lineas: [Vec2, Vec2][] = [];
  const pares = (p: readonly Vec2[], cerrado: boolean) => p.forEach((a, i) => (i + 1 < p.length || cerrado ? lineas.push([a, p[(i + 1) % p.length]!]) : null));
  for (const v of m.vigas ?? []) if (v.planta === planta) pares(v.puntos, false);
  for (const w of m.muros ?? []) if (indice(w.hasta) <= k && indice(w.desde) >= k) pares(w.puntos, false);
  for (const l of [...(m.losas ?? []), ...(m.panos ?? [])]) if (l.planta === desde && l.plano === undefined) pares(l.contorno, true);
  const pilares = (m.pilares ?? []).filter((p) => indice(p.hasta) <= k && indice(p.desde) >= k).map((p): Vec2 => [p.x, p.y]);
  const deBarras: [Vec2, Vec2][] = (m.barras ?? []).flatMap((b): [Vec2, Vec2][] => {
    if (b.soloTraccion || b.inicio.planta !== planta) return [];
    const AB = puntosBarra(m.plantas, b);
    return AB && Math.hypot(AB[1][0] - AB[0][0], AB[1][1] - AB[0][1]) > 0.5 && Math.abs(AB[1][2] - AB[0][2]) > 0.3 ? [[[AB[0][0], AB[0][1]], [AB[1][0], AB[1][1]]]] : [];
  });

  /** Cuánto hay que meter el lado ab hasta la primera línea paralela, y la cota de esa línea según su normal. */
  const metido = (a: Vec2, b: Vec2, t: Vec2): number => {
    const n: Vec2 = [t[1], -t[0] || 0];
    const c = (p: Vec2) => p[0] * n[0] + p[1] * n[1];
    const s = (p: Vec2) => (p[0] - a[0]) * t[0] + (p[1] - a[1]) * t[1];
    const [c0, L] = [c(a), Math.hypot(b[0] - a[0], b[1] - a[1])];
    const vale = (x: number) => x <= c0 + SEPARACION_PLANO && x >= c0 - VUELO;
    const paralela = ([p, q]: [Vec2, Vec2]) => {
      const u = unitario(p, q);
      return Math.abs(u[0] * t[1] - u[1] * t[0]) < 0.035 && Math.min(L, Math.max(s(p), s(q))) - Math.max(0, Math.min(s(p), s(q))) > 0.3 && vale(c(p)) && vale(c(q));
    };
    const cs = lineas.filter(paralela).map(([p, q]) => Math.max(c(p), c(q)));
    for (const p of pilares) if (vale(c(p)) && s(p) > -JUNTO && s(p) < L + JUNTO && pilares.some((q) => q !== p && Math.abs(c(q) - c(p)) < JUNTO && Math.abs(s(q) - s(p)) > 0.5 && s(q) > -JUNTO && s(q) < L + JUNTO)) cs.push(c(p));
    if (cs.length) return Math.max(...cs);
    const bs = deBarras.filter(paralela).map(([p, q]) => Math.max(c(p), c(q)));
    return bs.length ? Math.max(...bs) : c0;
  };

  const anillos = anillosDeFuera((m.faldones ?? []).filter((f) => f.planta === planta && !f.abierta && Array.isArray(f.contorno) && f.contorno.length >= 3).map((f) => f.contorno));
  return anillos.flatMap((p) => {
    const ls = p.map((a, i) => {
      const b = p[(i + 1) % p.length]!;
      const t = unitario(a, b);
      return { a, t, n: [t[1], -t[0] || 0] as Vec2, c: metido(a, b, t) };
    });
    const vs = ls.flatMap((l, i): Vec2[] => {
      const o = ls[(i + ls.length - 1) % ls.length]!;
      const det = o.n[0] * l.n[1] - o.n[1] * l.n[0];
      if (Math.abs(det) > 0.05) return [[(o.c * l.n[1] - l.c * o.n[1]) / det, (l.c * o.n[0] - o.c * l.n[0]) / det]];
      const en = (x: typeof l): Vec2 => ((d) => [l.a[0] + d * x.n[0], l.a[1] + d * x.n[1]] as Vec2)(x.c - (l.a[0] * x.n[0] + l.a[1] * x.n[1]));
      return [en(o), en(l)];
    });
    return vs.flatMap((a, i) => {
      const b = vs[(i + 1) % vs.length]!;
      if (!(Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.1)) return [];
      const lado = { planta, puntos: [[a[0] || 0, a[1] || 0], [b[0] || 0, b[1] || 0]] as [Vec2, Vec2] };
      const muro = (m.muros ?? []).find((w) => indice(w.hasta) <= k && indice(w.desde) > k && sinFachada(lado, w.puntos.slice(1).map((q, j) => ({ planta, puntos: [w.puntos[j]!, q] as [Vec2, Vec2] }))) < 0.5 * Math.hypot(b[0] - a[0], b[1] - a[1]));
      return [{ ...lado, desde: pieDe(lado.puntos[0], lado.puntos[1]), ...(muro ? { muro: muro.id } : {}) }];
    });
  });
}

/** Lo que queda sin fachada de un lado del perímetro, m, entre las fachadas de su planta que van por él. */
export function sinFachada(lado: Pick<Fachada, "planta" | "puntos">, dadas: readonly Pick<Fachada, "planta" | "puntos">[]): number {
  const [a, b] = lado.puntos;
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const t = unitario(a, b);
  let libre = L;
  for (const d of dadas) {
    if (d.planta !== lado.planta || !Array.isArray(d.puntos) || d.puntos.length !== 2) continue;
    const u = unitario(d.puntos[0], d.puntos[1]);
    if (Math.abs(u[0] * t[0] + u[1] * t[1]) < 0.99) continue;
    const [p, q] = d.puntos.map((x) => [(x[0] - a[0]) * t[0] + (x[1] - a[1]) * t[1], Math.abs((x[0] - a[0]) * t[1] - (x[1] - a[1]) * t[0])] as const) as [readonly [number, number], readonly [number, number]];
    if (Math.max(p[1], q[1]) <= VUELO) libre -= Math.max(0, Math.min(L, Math.max(p[0], q[0])) - Math.max(0, Math.min(p[0], q[0])));
  }
  return Math.max(0, libre);
}

/** Las piezas del plano de una fachada que la pueden sujetar: vigas y barras o, si trabaja de pilar a pilar, los pilares. */
export function piezasFachada(m: ModeloFisico, f: Pick<Fachada, "planta" | "desde" | "puntos" | "trabaja">): string[] {
  const g = geometriaFachada(m, { ...f, id: "-", apoya: [] });
  if (!g.ok) return [];
  const { t, n, L, pie, pared } = g.valor;
  const a = f.puntos[0];
  const alto = Math.max(...pared.faldon.contorno.map((q) => q[1]));
  const cotas = cotasPlantas(m.plantas);
  const z = (id: string) => cotas[m.plantas.findIndex((p) => p.id === id)] ?? NaN;
  const enPlano = (A: Vec3, B: Vec3) => {
    const [p, q] = [A, B].map((P): Vec2 => [(P[0] - a[0]) * t[0] + (P[1] - a[1]) * t[1], (P[0] - a[0]) * n[0] + (P[1] - a[1]) * n[1]]) as [Vec2, Vec2];
    return Math.max(Math.abs(p[1]), Math.abs(q[1])) <= SEPARACION_PLANO ? ([Math.min(p[0], q[0]), Math.max(p[0], q[0])] as const) : null;
  };
  const solapa = (s: readonly [number, number] | null) => s !== null && Math.min(L, s[1]) - Math.max(0, s[0]) > 0.1;
  if (f.trabaja === "horizontal")
    return (m.pilares ?? []).filter((p) => {
      const s = enPlano([p.x, p.y, 0], [p.x, p.y, 0]);
      return s !== null && s[0] > -SEPARACION_PLANO && s[0] < L + SEPARACION_PLANO && z(p.hasta) > pie.z + 0.1 && z(p.desde) < alto;
    }).map((p) => p.id);
  // Una viga en el pie no la sujeta: está en él
  const sobreElPie = (x: number) => x > pie.z + 0.3 && x < alto + 0.5;
  return [
    ...(m.vigas ?? []).filter((v) => sobreElPie(z(v.planta)) && v.puntos.some((p, i) => i > 0 && solapa(enPlano([...v.puntos[i - 1]!, 0] as unknown as Vec3, [...p, 0] as unknown as Vec3)))).map((v) => v.id),
    ...(m.barras ?? []).filter((b) => {
      const AB = b.soloTraccion ? null : puntosBarra(m.plantas, b);
      return AB !== null && AB !== undefined && solapa(enPlano(AB[0], AB[1])) && sobreElPie(Math.max(AB[0][2], AB[1][2])) && Math.abs(AB[1][2] - AB[0][2]) < 0.97 * Math.hypot(AB[1][0] - AB[0][0], AB[1][1] - AB[0][1], AB[1][2] - AB[0][2]);
    }).map((b) => b.id),
  ];
}
