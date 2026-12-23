/**
 * BN3 (`docs/fem3d/barras.md` §6): los enganches de un alzado, en (u, z) como su vista
 * (`agente/render/alzado.ts`: u a lo largo del plano desde su punto `desde`, z la cota), con el punto
 * del modelo de cada rasgo (su planta y su (x, y), `PuntoModelo` de `enganches.ts`). Son los de los
 * niveles de las plantas; lo que está a media altura, las otras barras, sólo lo ve la herramienta Barra
 * (MD3, `RasgosBarras`).
 *
 * Qué engancha, de lo que está a menos de la profundidad del plano (lo que se dibuja):
 * - los nudos de los pilares: el eje de la sección en cada planta en que tienen nudo (el del tramo de
 *   debajo; en la de la base, el de encima, como la huella del nudo de CB-f), «centro»; y sus caras
 *   vistas desde el plano, en esa planta, «cara»;
 * - las vigas paralelas al plano: extremos, vértices, puntos medios y el más cercano, en su planta; las
 *   que lo cruzan, el cruce;
 * - los muros paralelos al plano, lo mismo en cada planta que tocan; los que lo cruzan, el cruce;
 * - los ejes de replanteo que cruzan el plano: el cruce con cada nivel;
 * - los extremos de las barras del plano;
 * - las líneas de nivel: el más cercano y la perpendicular desde el primer extremo (una barra vertical).
 *
 * El punto del modelo de un nudo, un vértice, un cruce de rectas paralelas a X o a Y o un extremo es
 * el del modelo (o el cruce), bit a bit; el de una cara, un punto medio o un punto de una recta, y el
 * de un punto que no engancha (en una línea de nivel, a 1 mm), redondeado a 1e-9 m, como las
 * estaciones de V2c2-1. En un alzado paralelo a X o a Y, la coordenada que no cambia es la del plano.
 *
 * Puro: sin IO, sin React ni DOM.
 */
import { cantoSeccion, PROFUNDIDAD_ALZADO, SENO_PARALELO, type PlanoAlzado } from "../../agente/render/alzado.ts";
import { anchoViga, ejeSeccion, huellaSeccion, porId } from "../../agente/render/modelo.ts";
import { cotasPlantas } from "../../compilador/cotas.ts";
import { ejesDe } from "../../compilador/ejes.ts";
import type { ModeloFisico, Vec2 } from "../../compilador/fisico.ts";
import { estacion } from "./piezas.ts";
import { cruce, modeloEnRecta, nivelDe, rasgosBarras, redondeo9, type DatosAlzado, type Enganche, type IndiceEnganches, type PuntoModelo, type PuntoRasgo, type Recta, type TipoEnganche } from "./enganches.ts";

/** Lo que un punto que no engancha puede separarse de una línea de nivel, m. */
export const TOLERANCIA_NIVEL = 1e-3;

/** Media recta del plano a cada lado, m: lo que cruza el plano lejos de su eje también se corta. */
const LEJOS = 1e4;

/** El índice de enganches del alzado `plano`; `clave`, la de su vista (`IndiceEnganches.planta`). */
export function indiceAlzado(m: ModeloFisico, plano: PlanoAlzado, clave: string): IndiceEnganches {
  const prof = plano.profundidad ?? PROFUNDIDAD_ALZADO;
  const L = Math.hypot(plano.hasta[0] - plano.desde[0], plano.hasta[1] - plano.desde[1]);
  const dir: Vec2 = L > 0 ? [(plano.hasta[0] - plano.desde[0]) / L, (plano.hasta[1] - plano.desde[1]) / L] : [1, 0];
  const nor: Vec2 = [-dir[1], dir[0]];
  const u = (p: Vec2) => (p[0] - plano.desde[0]) * dir[0] + (p[1] - plano.desde[1]) * dir[1];
  const w = (p: Vec2) => (p[0] - plano.desde[0]) * nor[0] + (p[1] - plano.desde[1]) * nor[1];
  // La recta del plano, larga: sus cruces con lo que lo atraviesa (en un plano paralelo a X o a Y, la coordenada del plano tal cual)
  const P0: Vec2 = [plano.desde[0] - LEJOS * dir[0], plano.desde[1] - LEJOS * dir[1]];
  const P1: Vec2 = [plano.hasta[0] + LEJOS * dir[0], plano.hasta[1] + LEJOS * dir[1]];

  const plantas = m.plantas ?? [];
  const cotas = cotasPlantas(plantas);
  const niveles: { planta: string; z: number }[] = [];
  plantas.forEach((p, i) => {
    const z = cotas[i];
    if (z !== null && z !== undefined) niveles.push({ planta: p.id, z });
  });
  const zDe = new Map(niveles.map((n) => [n.planta, n.z]));
  const indice = new Map(plantas.map((p, i) => [p.id, i]));
  const seccion = (id: string | undefined) => m.secciones?.find((s) => s.id === id);

  const puntos: PuntoRasgo[] = [];
  const rectas: Recta[] = [];
  /** Un rasgo en el nivel de `planta`, en el punto q del modelo. */
  const punto = (q: Vec2, planta: string, tipo: TipoEnganche, objeto: string) => {
    const z = zDe.get(planta);
    if (z !== undefined) puntos.push({ p: [u(q), z], tipo, objeto, modelo: { planta, p: q } });
  };
  /** Un tramo paralelo al plano en el nivel de `planta`: sus extremos (vértices si no lo son de la pieza), su punto medio y la recta. */
  const tramo = (a: Vec2, b: Vec2, planta: string, objeto: string, tipos: readonly [TipoEnganche, TipoEnganche]) => {
    const z = zDe.get(planta);
    if (z === undefined) return;
    punto(a, planta, tipos[0], objeto);
    punto(b, planta, tipos[1], objeto);
    const r: Recta = { a: [u(a), z], b: [u(b), z], objeto, modelo: { planta, a, b } };
    rectas.push(r);
    puntos.push({ p: [(r.a[0] + r.b[0]) / 2, z], tipo: "medio", objeto, modelo: modeloEnRecta(r.modelo!, 0.5) });
  };
  /** El cruce con el plano del segmento ab, si lo atraviesa (o lo toca). */
  const corte = (a: Vec2, b: Vec2): Vec2 | null => {
    const [wa, wb] = [w(a), w(b)];
    if (!(wa > 0 !== wb > 0 || wa === 0 || wb === 0)) return null;
    return cruce(P0, P1, a, b);
  };
  /** Una polilínea en los niveles `enPlantas`: lo paralelo al plano a ≤ prof + medio ancho, como tramos; lo que lo cruza, su cruce. */
  const polilinea = (id: string, ps: readonly Vec2[], ancho: number, enPlantas: readonly string[]) => {
    for (let i = 1; i < ps.length; i++) {
      const [a, b] = [ps[i - 1]!, ps[i]!];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l === 0) continue;
      const seno = Math.abs(((b[0] - a[0]) / l) * nor[0] + ((b[1] - a[1]) / l) * nor[1]);
      if (seno < SENO_PARALELO) {
        if (Math.abs(w(a)) > prof + ancho / 2 || Math.abs(w(b)) > prof + ancho / 2) continue;
        const tipos: [TipoEnganche, TipoEnganche] = [i === 1 ? "extremo" : "vertice", i === ps.length - 1 ? "extremo" : "vertice"];
        for (const pl of enPlantas) tramo(a, b, pl, id, tipos);
      } else {
        const c = corte(a, b);
        if (c) for (const pl of enPlantas) punto(c, pl, "cruce", id);
      }
    }
  };

  // Pilares: el nudo de cada planta (el eje del tramo de debajo; en la base, el de encima) y sus caras
  for (const p of porId(m.pilares ?? [])) {
    if (Math.abs(w([p.x, p.y])) > prof) continue;
    const [a, b] = [indice.get(p.desde), indice.get(p.hasta)];
    if (a === undefined || b === undefined || b >= a) continue;
    for (let k = b; k <= a; k++) {
      const cabeza = plantas[k === a ? a - 1 : k]!.id;
      const s = seccion(p.tramos?.find((t) => t.planta === cabeza)?.seccion ?? p.seccion);
      const planta = plantas[k]!.id;
      const eje = ejeSeccion(p, s);
      punto(eje, planta, "centro", p.id);
      const h = huellaSeccion(p, s);
      if (!h) continue;
      // Las caras que se ven desde el plano: lo que más sale de la huella a cada lado, a lo largo de él
      const ue = u(eje);
      const [d0, d1] =
        "anillo" in h
          ? [Math.min(...h.anillo.map((c) => u(c))) - ue, Math.max(...h.anillo.map((c) => u(c))) - ue]
          : [u(h.centro) - ue - h.radio, u(h.centro) - ue + h.radio];
      const cara = (d: number, i: 0 | 1) => (dir[i] === 0 ? eje[i] : redondeo9(eje[i] + d * dir[i]));
      for (const d of [d0, d1]) punto([cara(d, 0), cara(d, 1)], planta, "cara", p.id);
    }
  }

  // Vigas, en su planta
  for (const v of porId(m.vigas ?? [])) polilinea(v.id, v.puntos, anchoViga(seccion(v.seccion)), [v.planta]);

  // Muros, en cada planta de su base a su cabeza
  for (const x of porId(m.muros ?? [])) {
    const [a, b] = [indice.get(x.desde), indice.get(x.hasta)];
    if (a === undefined || b === undefined || b >= a) continue;
    polilinea(x.id, x.puntos, x.espesor, plantas.slice(b, a + 1).map((p) => p.id));
  }

  // Los ejes de replanteo que cruzan el plano, en cada nivel
  for (const e of [...ejesDe(m).ejes].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0))) {
    if (e.id === plano.eje || (e.desde[0] === e.hasta[0] && e.desde[1] === e.hasta[1])) continue;
    const [wa, wb] = [w(e.desde), w(e.hasta)];
    if (wa === wb || (wa > 0 && wb > 0) || (wa < 0 && wb < 0)) continue;
    const c = cruce(P0, P1, e.desde, e.hasta);
    if (c) for (const n of niveles) punto(c, n.planta, "cruce", e.id);
  }

  // Los extremos de las barras del plano que están en un nivel; a su altura (y toda la barra), para la herramienta Barra (MD3)
  for (const x of porId(m.barras ?? [])) {
    const [A, B]: [Vec2, Vec2] = [[x.inicio.x, x.inicio.y], [x.fin.x, x.fin.y]];
    if (Math.abs(w(A)) > prof || Math.abs(w(B)) > prof) continue;
    if (!x.inicio.dz) punto(A, x.inicio.planta, "extremo", x.id);
    if (!x.fin.dz) punto(B, x.fin.planta, "extremo", x.id);
  }
  const barras = m.barras?.length ? rasgosBarras(m, niveles, (_b, A, B) => Math.abs(w([A[0], A[1]])) <= prof && Math.abs(w([B[0], B[1]])) <= prof, (P) => [u([P[0], P[1]]), P[2]]) : undefined;

  // Las líneas de nivel, de lado a lado de lo que hay (como las dibuja la vista, con 1 m más)
  let [u0, u1] = [0, L];
  for (const x of puntos) [u0, u1] = [Math.min(u0, x.p[0]), Math.max(u1, x.p[0])];
  [u0, u1] = [u0 - 1, u1 + 1];
  const enPlano = (t: number): Vec2 => [plano.desde[0] + t * dir[0], plano.desde[1] + t * dir[1]];
  for (const n of niveles) rectas.push({ a: [u0, n.z], b: [u1, n.z], objeto: n.planta, modelo: { planta: n.planta, a: enPlano(u0), b: enPlano(u1) } });

  return { ...(barras ? { barras } : {}), planta: clave, puntos, rectas, caras: [], circulos: [], crucesEjes: [], direccion: 0, siluetas: [], alzado: { desde: plano.desde, dir, niveles, profundidad: prof } };
}

/**
 * El punto del modelo de un punto p del alzado: el del enganche; si no, el de la línea de nivel en que
 * cae (a `TOLERANCIA_NIVEL`), con su (x, y) en el plano, redondeado a 1e-9 m; null si no cae en ninguna.
 */
export function puntoModeloAlzado(a: DatosAlzado, p: Vec2, e?: Enganche | null): PuntoModelo | null {
  if (e?.modelo) return e.modelo;
  const n = a.niveles.find((x) => Math.abs(x.z - p[1]) <= TOLERANCIA_NIVEL);
  if (!n) return null;
  const c = (i: 0 | 1) => (a.dir[i] === 0 ? a.desde[i] : redondeo9(a.desde[i] + p[0] * a.dir[i]));
  return { planta: n.planta, p: [c(0), c(1)] };
}

/** MD3: el punto de un extremo de barra en el alzado: el de otra barra, el de una planta o, si no cae en ninguna, a su altura sobre la de debajo. */
export function puntoBarraAlzado(a: DatosAlzado, p: Vec2, e?: Enganche | null): PuntoModelo | null {
  const q = e?.barra ?? puntoModeloAlzado(a, p, e);
  if (q) return q;
  const c = (i: 0 | 1) => (a.dir[i] === 0 ? a.desde[i] : redondeo9(a.desde[i] + p[0] * a.dir[i]));
  return nivelDe(a.niveles, [c(0), c(1)], p[1]);
}

/** Dónde se ve un punto del modelo en la vista del índice: en un alzado, (u, z) (null si su planta no tiene cota); en planta, su (x, y). */
export function puntoEnVista(q: PuntoModelo, ix: IndiceEnganches): Vec2 | null {
  const a = ix.alzado;
  if (!a) return q.p;
  const z = a.niveles.find((n) => n.planta === q.planta)?.z;
  return z === undefined ? null : [(q.p[0] - a.desde[0]) * a.dir[0] + (q.p[1] - a.desde[1]) * a.dir[1], z + (q.dz ?? 0)];
}

/** Una pieza bajo el cursor de un alzado (`piezaEnAlzado`). */
export interface PiezaAlzado {
  tipo: "viga" | "pilar" | "barra";
  id: string;
  /** La estación del punto de la pieza más cercano al cursor, m (la de su tabla de cargas: un pilar, desde su base; una viga, por su polilínea; una barra, desde su inicio); null si la pieza cruza el plano. */
  s: number | null;
  /** Ese punto, en la vista (u, z). */
  p: Vec2;
  /** Su distancia al cursor, m (0 dentro de lo dibujado). */
  d: number;
}

/**
 * La viga, el pilar o la barra de lo que se ve en el alzado bajo q (u, z), a menos de `radio` de lo
 * dibujado: un pilar como su tramo de alto a lo ancho de lo que se ve de su sección, una viga paralela
 * al plano como su canto bajo el nivel de su planta (la que lo cruza, como su ancho) y una barra como
 * su eje. Un pilar a menos del radio gana, como en planta; si no, la más cercana. Con `solo`, sólo esa
 * pieza (el segundo clic de un tramo). La estación se redondea a 1e-9 m, como las de un hueco de muro.
 */
export function piezaEnAlzado(m: ModeloFisico, a: DatosAlzado, q: Vec2, radio: number, solo?: string): PiezaAlzado | null {
  const prof = a.profundidad ?? PROFUNDIDAD_ALZADO;
  const nor: Vec2 = [-a.dir[1], a.dir[0]];
  const u = (p: Vec2) => (p[0] - a.desde[0]) * a.dir[0] + (p[1] - a.desde[1]) * a.dir[1];
  const w = (p: Vec2) => (p[0] - a.desde[0]) * nor[0] + (p[1] - a.desde[1]) * nor[1];
  const zDe = new Map(a.niveles.map((n) => [n.planta, n.z]));
  const plantas = m.plantas ?? [];
  const indice = new Map(plantas.map((p, i) => [p.id, i]));
  const seccion = (id: string | undefined) => m.secciones?.find((s) => s.id === id);
  const r9 = (x: number) => redondeo9(x) + 0;
  const clamp = (x: number, a0: number, a1: number) => Math.max(a0, Math.min(a1, x));
  const lista: PiezaAlzado[] = [];
  const quiere = (id: string) => solo === undefined || solo === id;

  // Pilares: cada tramo, del nivel de su planta de abajo al de la de arriba
  for (const p of m.pilares ?? []) {
    if (!quiere(p.id)) continue;
    const [kb, kh] = [indice.get(p.desde), indice.get(p.hasta)];
    const zb = zDe.get(p.desde);
    if (kb === undefined || kh === undefined || zb === undefined || kh >= kb) continue;
    let mejor: PiezaAlzado | null = null;
    for (let k = kb; k > kh; k--) {
      const cabeza = plantas[k - 1]!.id;
      const [z0, z1] = [zDe.get(plantas[k]!.id), zDe.get(cabeza)];
      if (z0 === undefined || z1 === undefined) continue;
      const s = seccion(p.tramos?.find((t) => t.planta === cabeza)?.seccion ?? p.seccion);
      const eje = ejeSeccion(p, s);
      if (Math.abs(w(eje)) > prof) continue;
      const ue = u(eje);
      const h = huellaSeccion(p, s);
      const [d0, d1] = !h ? [0, 0] : "anillo" in h ? [Math.min(...h.anillo.map((c) => u(c))) - ue, Math.max(...h.anillo.map((c) => u(c))) - ue] : [u(h.centro) - ue - h.radio, u(h.centro) - ue + h.radio];
      const du = Math.max(0, ue + d0 - q[0], q[0] - ue - d1);
      const dz = Math.max(0, z0 - q[1], q[1] - z1);
      const d = Math.hypot(du, dz);
      if (d > radio || (mejor && d >= mejor.d)) continue;
      const z = clamp(q[1], z0, z1);
      mejor = { tipo: "pilar", id: p.id, s: r9(z - zb), p: [ue, z], d };
    }
    if (mejor) lista.push(mejor);
  }

  // Vigas, en su planta
  for (const v of m.vigas ?? []) {
    const zv = zDe.get(v.planta);
    if (zv === undefined || !quiere(v.id)) continue;
    const s = seccion(v.seccion);
    const [ancho, canto] = [anchoViga(s), cantoSeccion(s)];
    const dz = Math.max(0, zv - canto - q[1], q[1] - zv);
    let mejor: PiezaAlzado | null = null;
    for (let i = 1; i < v.puntos.length; i++) {
      const [A, B] = [v.puntos[i - 1]!, v.puntos[i]!];
      const l = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (l === 0) continue;
      const seno = Math.abs(((B[0] - A[0]) / l) * nor[0] + ((B[1] - A[1]) / l) * nor[1]);
      let cand: PiezaAlzado | null = null;
      if (seno < SENO_PARALELO) {
        if (Math.abs(w(A)) > prof + ancho / 2 || Math.abs(w(B)) > prof + ancho / 2) continue;
        const [ua, ub] = [u(A), u(B)];
        const t = ua === ub ? 0 : clamp((q[0] - ua) / (ub - ua), 0, 1);
        const du = Math.max(0, Math.min(ua, ub) - q[0], q[0] - Math.max(ua, ub));
        const enPlanta: Vec2 = [A[0] + t * (B[0] - A[0]), A[1] + t * (B[1] - A[1])];
        cand = { tipo: "viga", id: v.id, s: r9(estacion(v.puntos, enPlanta).s), p: [ua + t * (ub - ua), zv], d: Math.hypot(du, dz) };
      } else {
        const [wa, wb] = [w(A), w(B)];
        if (!(wa > 0 !== wb > 0 || wa === 0 || wb === 0)) continue;
        const c = cruce([a.desde[0] - 1e4 * a.dir[0], a.desde[1] - 1e4 * a.dir[1]], [a.desde[0] + 1e4 * a.dir[0], a.desde[1] + 1e4 * a.dir[1]], A, B);
        if (!c) continue;
        const du = Math.max(0, Math.abs(q[0] - u(c)) - ancho / (2 * seno));
        cand = { tipo: "viga", id: v.id, s: null, p: [u(c), zv], d: Math.hypot(du, dz) };
      }
      if (cand.d <= radio && (!mejor || cand.d < mejor.d)) mejor = cand;
    }
    if (mejor) lista.push(mejor);
  }

  // Barras del plano, por su eje
  for (const b of m.barras ?? []) {
    if (!quiere(b.id)) continue;
    const [A, B]: [Vec2, Vec2] = [[b.inicio.x, b.inicio.y], [b.fin.x, b.fin.y]];
    const [za, zb] = [b.inicio, b.fin].map((e) => ((z) => (z === undefined ? undefined : z + (e.dz ?? 0)))(zDe.get(e.planta)));
    if (za === undefined || zb === undefined || Math.abs(w(A)) > prof || Math.abs(w(B)) > prof) continue;
    const [P, Q]: [Vec2, Vec2] = [[u(A), za], [u(B), zb]];
    const [dx, dy] = [Q[0] - P[0], Q[1] - P[1]];
    const l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? clamp(((q[0] - P[0]) * dx + (q[1] - P[1]) * dy) / l2, 0, 1) : 0;
    const p: Vec2 = [P[0] + t * dx, P[1] + t * dy];
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d > radio) continue;
    const L = Math.hypot(B[0] - A[0], B[1] - A[1], zb - za);
    lista.push({ tipo: "barra", id: b.id, s: r9(t * L), p, d });
  }

  let mejor: PiezaAlzado | null = null;
  for (const x of lista) if (!mejor || (x.tipo === "pilar" && mejor.tipo !== "pilar") || ((x.tipo === "pilar") === (mejor.tipo === "pilar") && x.d < mejor.d)) mejor = x;
  return mejor;
}

