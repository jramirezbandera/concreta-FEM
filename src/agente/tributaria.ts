/**
 * Bajada de cargas por áreas tributarias (A3, `docs/fem3d/agente.md` §8): un oráculo del modelo,
 * independiente del compilador y del motor, para comparar con el axil de cada tramo de pilar. Un
 * pilar sin conectar, un apoyo que falta o una transición no buscada se ven como un axil muy
 * distinto de su bajada.
 *
 * - En cada planta, el diagrama de Voronoi de los pilares que la sostienen (los que tienen un tramo
 *   con su cabeza en ella) y de puntos cada `PASO_MURO` m de los ejes de los muros que llegan a
 *   ella, recortado a la caja de la planta. Cada celda es convexa (intersección de semiplanos).
 * - Cada carga va donde cae: las de superficie y el pp de losas y paños, por el área de la celda
 *   dentro de su región (`momentosInterseccion`); las lineales, las de viga y el peso de las vigas,
 *   muestreados por su eje cada `PASO` m al generador más cercano; las puntuales, al suyo.
 * - Una barra entre dos niveles (fase BN) lleva su peso y sus cargas verticales a sus dos extremos,
 *   como una pieza biapoyada (por la palanca a lo largo de ella), y cada parte cae en la planta de su
 *   extremo, como una puntual. MD3: lo que llega a otra barra sigue bajando por ella (`bajadaBarras`).
 * - La bajada de un tramo es lo que recibe en su planta más lo que baja por el tramo de encima, con
 *   su peso y sus cargas. Un pilar apeado (base "ninguno") lleva lo suyo, como carga puntual, a la
 *   planta en la que nace.
 * - Lo que cae en las celdas de los muros es de los muros: no se comprueba.
 *
 * Sólo cargas verticales (hacia abajo positivas, kN) y sólo los casos que se piden (los
 * gravitatorios). Puro.
 */
import { resolverAbacos } from "../compilador/abacos.ts";
import { resolverBordes } from "../compilador/bordes.ts";
import { resolverEscaleras } from "../compilador/escaleras.ts";
import { resolverFaldones } from "../compilador/faldones.ts";
import type { CargaFisica, Losa, ModeloFisico, PanoUnidireccional, Vec2 } from "../compilador/fisico.ts";
import { momentosInterseccion, type Momentos, type Region } from "../compilador/poligonos.ts";
import { inclinacionFisico, puntosBarraInclinada } from "../compilador/inclinacion.ts";
import { ejesBarra } from "../compilador/barras.ts";
import { cruceEjes, ejeBarraC, enEje } from "../compilador/nudosBarras.ts";
import { ejeSeccion, medidasSeccion } from "../compilador/puntoFijo.ts";
import { areaRegion, areaSeccion, gammaMaterial, pesoLibre, pesoLosa, Plantas, ppDePano, regionDe, sobreMuros, tramos } from "./sensatez.ts";

/** Separación de los puntos de los ejes de los muros que hacen de generadores, m. */
export const PASO_MURO = 0.5;
/** Paso del muestreo de las cargas lineales y de viga, m. */
export const PASO = 0.25;

interface Generador {
  /** Id del pilar o del muro. */
  id: string;
  pilar: boolean;
  p: Vec2;
}

/**
 * MD3: lo que baja a cada planta de una carga vertical F en la estación s de una barra, por la palanca,
 * pasando de barra en barra. Quién apoya en quién se decide desde el suelo: primero, las barras con dos
 * apoyos en plantas o pilares; luego, las que tienen dos contando las ya resueltas; y cuando no queda
 * ninguna así, las que sólo tienen uno (un par, cuya cumbre se sujeta con el otro) lo bajan todo por él.
 * Así una hilera descansa en los pares, y unos pares en su hilera si ésta llega a dos pilares.
 */
function bajadaBarras(f: ModeloFisico, inc: ReturnType<typeof inclinacionFisico>): ((id: string, s: number, F: number) => { planta: string; p: Vec2; F: number }[]) & { apoyos: (id: string) => number } {
  const eps = 0.05;
  interface Apoyo {
    s: number;
    planta?: string;
    /** Otra barra, su estación y su parte (la rigidez vertical, u_z²/L, entre las que coinciden en un punto). */
    otra?: { id: string; s: number };
    peso: number;
  }
  const barras = f.barras ?? [];
  const ejes = new Map(barras.flatMap((b) => ((AB) => (AB && Math.hypot(AB[1][0] - AB[0][0], AB[1][1] - AB[0][1], AB[1][2] - AB[0][2]) > 0 ? [[b.id, ejeBarraC(AB[0], AB[1])] as const] : []))(puntosBarraInclinada(f.plantas, b, inc))));
  /** Un extremo a media altura en la huella de un pilar es suyo. */
  const enPilar = (p: readonly number[]) => (f.pilares ?? []).some((x) => ((h) => Math.abs(p[0]! - x.x) <= h && Math.abs(p[1]! - x.y) <= h)(0.5 * Math.max(...medidas(f, x.seccion), 2 * eps)));
  const suelo = new Map<string, Apoyo[]>();
  const contactos = new Map<string, { s: number; id: string; so: number }[]>();
  for (const b of barras) {
    const e = ejes.get(b.id);
    if (!e) continue;
    suelo.set(b.id, ([[b.inicio, 0, e.A], [b.fin, e.L, e.B]] as const).flatMap(([x, s, P]) => (!x.dz || enPilar(P) ? [{ s, planta: x.planta, peso: 1 }] : [])));
    contactos.set(b.id, []);
  }
  /** La estación de P en un eje, si pasa por él. */
  const enEl = (P: readonly number[], e: ReturnType<typeof ejeBarraC>): number | null => {
    const t = Math.min(e.L, Math.max(0, (P[0]! - e.A[0]) * e.u[0] + (P[1]! - e.A[1]) * e.u[1] + (P[2]! - e.A[2]) * e.u[2]));
    const Q = enEje(e, t);
    return Math.hypot(P[0]! - Q[0], P[1]! - Q[1], P[2]! - Q[2]) <= eps ? t : null;
  };
  const lista = barras.filter((b) => ejes.has(b.id));
  lista.forEach((a, i) => {
    const ea = ejes.get(a.id)!;
    for (const b of lista.slice(i + 1)) {
      const eb = ejes.get(b.id)!;
      const pares: [number, number][] = [];
      for (const [P, s] of [[ea.A, 0], [ea.B, ea.L]] as const) ((t) => t !== null && pares.push([s, t]))(enEl(P, eb));
      for (const [P, s] of [[eb.A, 0], [eb.B, eb.L]] as const) ((t) => t !== null && !pares.some(([x]) => Math.abs(x - t) <= eps) && pares.push([t, s]))(enEl(P, ea));
      for (const [sa, sb] of pares) {
        contactos.get(a.id)!.push({ s: sa, id: b.id, so: sb });
        contactos.get(b.id)!.push({ s: sb, id: a.id, so: sa });
      }
      if (pares.length || !(a.descansa || b.descansa)) continue;
      const c = cruceEjes(ea, eb);
      if (!c || c.d > eps || c.sp < 0 || c.sp > ea.L || c.sq < 0 || c.sq > eb.L) continue;
      if (a.descansa ? b.soloTraccion : a.soloTraccion) continue;
      if (a.descansa) contactos.get(a.id)!.push({ s: c.sp, id: b.id, so: c.sq });
      else contactos.get(b.id)!.push({ s: c.sq, id: a.id, so: c.sp });
    }
  });
  const apoyos = new Map<string, Apoyo[]>();
  let quedan = lista;
  while (quedan.length) {
    const con = quedan.map((b) => {
      const r = [...suelo.get(b.id)!];
      for (const c of contactos.get(b.id)!) {
        const eo = ejes.get(c.id)!;
        // Lo que ya llega al suelo en ese punto no pasa por otra barra
        if (apoyos.has(c.id) && !r.some((x) => x.planta !== undefined && Math.abs(x.s - c.s) <= eps)) r.push({ s: c.s, otra: { id: c.id, s: c.so }, peso: (eo.u[2] ** 2 + 1e-6) / eo.L });
      }
      r.sort((x, y) => x.s - y.s);
      return { id: b.id, r, puntos: r.reduce((n, x, k) => n + (k === 0 || x.s - r[k - 1]!.s > eps ? 1 : 0), 0) };
    });
    const dos = con.filter((x) => x.puntos >= 2);
    const ahora = dos.length ? dos : con.filter((x) => x.puntos === 1);
    // Lo que no llega a ningún sitio (no compilaría), a sus plantas
    if (!ahora.length) ahora.push(...con.map((x) => ({ ...x, r: ((b, e) => [{ s: 0, planta: b.inicio.planta, peso: 1 }, { s: e.L, planta: b.fin.planta, peso: 1 }])(barras.find((y) => y.id === x.id)!, ejes.get(x.id)!) })));
    for (const x of ahora) apoyos.set(x.id, x.r);
    quedan = quedan.filter((b) => !apoyos.has(b.id));
  }
  // Cada barra sólo apoya en otras resueltas antes, así que esto acaba siempre
  const bajar = (id: string, s: number, F: number, r: { planta: string; p: Vec2; F: number }[]): void => {
    if (F === 0) return;
    const e = ejes.get(id)!;
    const as = apoyos.get(id)!;
    const grupos: Apoyo[][] = [];
    for (const a of as) ((g) => (g && a.s - g[0]!.s <= eps ? g.push(a) : grupos.push([a])))(grupos[grupos.length - 1]);
    const poner = (g: readonly Apoyo[], parte: number) => {
      const total = g.reduce((t, a) => t + a.peso, 0);
      for (const a of g)
        if (a.otra) bajar(a.otra.id, a.otra.s, (parte * a.peso) / total, r);
        else r.push({ planta: a.planta!, p: ((P) => [P[0], P[1]] as Vec2)(enEje(e, a.s)), F: (parte * a.peso) / total });
    };
    if (grupos.length === 1) return poner(grupos[0]!, F);
    // Entre los dos apoyos vecinos (en un vuelo, los dos más cercanos)
    let k = 1;
    while (k < grupos.length - 1 && grupos[k]![0]!.s < s) k++;
    const [a, c] = [grupos[k - 1]!, grupos[k]!];
    const t = (s - a[0]!.s) / (c[0]!.s - a[0]!.s);
    poner(a, F * (1 - t));
    poner(c, F * t);
  };
  const f1 = (id: string, s: number, F: number) => {
    const r: { planta: string; p: Vec2; F: number }[] = [];
    bajar(id, s, F, r);
    return r;
  };
  return Object.assign(f1, { apoyos: (id: string) => apoyos.get(id)?.length ?? 0 });
}
const medidas = (f: ModeloFisico, id: string): number[] => ((h) => (h ? [h.b, h.h] : []))(medidasSeccion(f.secciones?.find((x) => x.id === id)));

/** Recorta el polígono convexo `c` con el semiplano {x : (x − m)·d ≤ 0}. */
function recortar(c: Vec2[], m: Vec2, d: Vec2): Vec2[] {
  const r: Vec2[] = [];
  const f = (p: Vec2) => (p[0] - m[0]) * d[0] + (p[1] - m[1]) * d[1];
  for (let i = 0; i < c.length; i++) {
    const [a, b] = [c[i]!, c[(i + 1) % c.length]!];
    const [fa, fb] = [f(a), f(b)];
    if (fa <= 0) r.push(a);
    if ((fa < 0 && fb > 0) || (fa > 0 && fb < 0)) {
      const t = fa / (fa - fb);
      r.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
    }
  }
  return r;
}

/** Recorta el polígono `p` (cualquiera) con el convexo antihorario `c`: Sutherland–Hodgman. */
function recortarConvexo(p: Vec2[], c: readonly Vec2[]): Vec2[] {
  let r = p;
  for (let i = 0; i < c.length && r.length; i++) {
    const [a, b] = [c[i]!, c[(i + 1) % c.length]!];
    // interior a la izquierda de ab: (x − a)·n ≤ 0 con n = (b − a) girado −90°
    r = recortar(r, a, [b[1] - a[1], -(b[0] - a[0])]);
  }
  return r;
}

const areaCon = (p: readonly Vec2[]) => {
  let a = 0;
  for (let i = 0; i < p.length; i++) a += p[i]![0] * p[(i + 1) % p.length]![1] - p[(i + 1) % p.length]![0] * p[i]![1];
  return a / 2;
};

/** Celdas de Voronoi de los generadores dentro de la caja (convexas, antihorarias). */
function celdas(gens: readonly Generador[], caja: Vec2[]): Vec2[][] {
  return gens.map((g, i) => {
    const otros = gens.map((h, j) => ({ j, d: Math.hypot(h.p[0] - g.p[0], h.p[1] - g.p[1]) })).filter((x) => x.j !== i && x.d > 0);
    otros.sort((a, b) => a.d - b.d);
    let c = caja;
    for (const { j, d } of otros) {
      // Un generador a más del doble del radio de la celda ya no la recorta
      const radio = Math.max(...c.map((q) => Math.hypot(q[0] - g.p[0], q[1] - g.p[1])));
      if (d > 2 * radio) break;
      const h = gens[j]!.p;
      c = recortar(c, [(g.p[0] + h[0]) / 2, (g.p[1] + h[1]) / 2], [h[0] - g.p[0], h[1] - g.p[1]]);
      if (c.length < 3) return [];
    }
    return c;
  });
}

/** Área de región ∩ celda (convexa) ∩ zona (cualquiera): la zona en triángulos en abanico, cada uno recortado por la celda. */
function areaEnCelda(r: Region, celda: readonly Vec2[], zona: readonly Vec2[] | undefined): number {
  return momentosEnCelda(r, celda, zona).A;
}

/** Área y momentos estáticos de región ∩ celda ∩ zona (como `areaEnCelda`). */
function momentosEnCelda(r: Region, celda: readonly Vec2[], zona: readonly Vec2[] | undefined): Momentos {
  if (!zona) return momentosInterseccion(r, celda);
  const sZ = Math.sign(areaCon(zona));
  const O = zona[0]!;
  const m: Momentos = { A: 0, Sx: 0, Sy: 0 };
  for (let i = 1; i + 1 < zona.length; i++) {
    const t: Vec2[] = [O, zona[i]!, zona[i + 1]!];
    const s = Math.sign(areaCon(t));
    if (!s) continue;
    const tc = recortarConvexo(s > 0 ? t : [t[0]!, t[2]!, t[1]!], celda);
    if (tc.length < 3) continue;
    const x = momentosInterseccion(r, tc);
    m.A += sZ * s * x.A;
    m.Sx += sZ * s * x.Sx;
    m.Sy += sZ * s * x.Sy;
  }
  return m;
}

/** Lo que de una rampa va a las celdas de una de sus dos plantas: su región, la carga y el peso lineal de esa planta. */
interface ParteRampa {
  r: Region;
  q: number;
  zona?: readonly Vec2[];
  /** La fracción de la carga en (x, y) que va a esta planta (lineal: se integra en el centroide). */
  w: (x: number, y: number) => number;
}

export interface TramoTributario {
  pilar: string;
  /** Planta de la cabeza del tramo. */
  planta: string;
  /** Bajada hasta la cabeza del tramo, kN (compresión positiva). */
  bajada: number;
  /**
   * Muro en el que está embebido el tramo (su eje a menos de medio espesor más ε_snap del eje del
   * muro en la misma planta): el muro y el pilar se reparten la carga según su rigidez, así que el
   * axil del pilar no se compara.
   */
  enMuro?: string;
}

/** Bajada tributaria de cada tramo de pilar con la suma de los casos `casos` (ids). */
export function bajadaTributaria(f: ModeloFisico, casos: ReadonlySet<string>, epsSnap = 0.05): TramoTributario[] {
  // MA2: con los ábacos que usa el compilador (los de los pilares y los unidos)
  // VC: las cargas de los faldones, en sus barras y vigas
  // ES: las escaleras, en sus reacciones
  f = resolverFaldones(resolverEscaleras(resolverBordes(resolverAbacos(f).modelo, epsSnap).modelo).modelo).modelo;
  const P = new Plantas(f);
  const material = new Map(f.materiales.map((m) => [m.id, m]));
  const seccion = new Map(f.secciones.map((s) => [s.id, s]));
  const conPeso = f.casos.some((c) => c.pesoPropio && casos.has(c.id));
  const cargas = (f.cargas ?? []).filter((c) => casos.has(c.caso));
  // Fase LI: las losas y los paños inclinados pesan por su superficie real (1/cos θ por m² de planta), y
  // sus cargas de superficie también salvo las de Q y S, que van en proyección (`medida`). Una rampa
  // (LI2-4) se reparte entre sus dos plantas, lineal con su cota: lo de su costura de arriba, a la de
  // arriba; lo de la de abajo, a la de abajo.
  const inc = inclinacionFisico(f, undefined, epsSnap);
  const cosDe = (id: string) => inc.plano(id)?.cos ?? 1;
  const accion = new Map(f.casos.map((c) => [c.id, c.accion?.tipo]));
  const factor = (c: CargaFisica, x: { id: string }) => {
    if (c.tipo !== "superficie") return 1;
    const real = (c.medida ?? (accion.get(c.caso) === "Q" || accion.get(c.caso) === "S" ? "proyeccion" : "real")) === "real";
    return real ? 1 / cosDe(x.id) : 1;
  };
  const losasEn = (pl: string) => (f.losas ?? []).filter((l) => l.planta === pl && !inc.esRampa(l.id));
  const rampasEn = (pl: string) => (f.losas ?? []).filter((l) => l.planta === pl && inc.esRampa(l.id));
  const panosEn = (pl: string) => (f.panos ?? []).filter((x) => x.planta === pl);
  const deRampas = new Map<number, ParteRampa[]>();

  // Peso y cargas de cada tramo de pilar (van a los tramos de debajo)
  const propio = new Map<string, number>(); // `${pilar}@${k}`
  for (const p of f.pilares ?? []) {
    for (const k of P.tramosVertical(p)) {
      const s = seccion.get(p.tramos?.find((t) => t.planta === P.ids[k])?.seccion ?? p.seccion);
      const m = s && material.get(s.material);
      propio.set(`${p.id}@${k}`, conPeso && s && m ? areaSeccion(s) * gammaMaterial(m) * P.altura(k) : 0);
    }
    const zb = P.cotas[P.indice.get(p.desde)!]!;
    const L = P.cotas[P.indice.get(p.hasta)!]! - zb;
    for (const c of cargas) {
      if (c.tipo !== "pilar" || c.pilar !== p.id) continue;
      const [a, b] = [c.desde ?? 0, c.hasta ?? L];
      const v = (q: readonly number[]) => -(c.ejes === "global" ? q[2]! : q[0]!);
      const [qa, qb] = [v(c.q), v(c.qb ?? c.q)];
      for (const k of P.tramosVertical(p)) {
        const [s0, s1] = [Math.max(a, P.cotas[k + 1]! - zb), Math.min(b, P.cotas[k]! - zb)];
        if (!(s1 > s0) || !(b > a)) continue;
        const q = (s: number) => qa + ((qb - qa) * (s - a)) / (b - a);
        propio.set(`${p.id}@${k}`, propio.get(`${p.id}@${k}`)! + ((q(s0) + q(s1)) / 2) * (s1 - s0));
      }
    }
  }

  const caja = (() => {
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    const ver = (q: readonly number[]) => ([x0, y0, x1, y1] = [Math.min(x0, q[0]!), Math.min(y0, q[1]!), Math.max(x1, q[0]!), Math.max(y1, q[1]!)]);
    for (const p of f.pilares ?? []) ver([p.x, p.y]);
    for (const x of [...(f.losas ?? []), ...(f.panos ?? [])]) x.contorno.forEach(ver);
    for (const x of [...(f.muros ?? []), ...(f.vigas ?? [])]) x.puntos.forEach(ver);
    for (const c of f.cargas ?? []) if (c.tipo === "puntual") ver([c.x, c.y]);
    else if (c.tipo === "lineal") c.puntos.forEach(ver);
    else if (c.tipo === "superficie" && c.zona) c.zona.forEach(ver);
    const m = 1 + 0.1 * Math.max(x1 - x0, y1 - y0);
    return [
      [x0 - m, y0 - m],
      [x1 + m, y0 - m],
      [x1 + m, y1 + m],
      [x0 - m, y1 + m],
    ] as Vec2[];
  })();

  const entreBarras = bajadaBarras(f, inc);
  // Fase BN: las barras, a sus extremos como biapoyadas, por su longitud real también con un extremo en una losa inclinada (lo vertical, hacia abajo positivo)
  const extremos = new Map<string, { p: Vec2; F: number }[]>();
  for (const b of f.barras ?? []) {
    const AB = puntosBarraInclinada(f.plantas, b, inc);
    if (!AB) continue;
    const [A, B] = AB;
    const L = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
    if (!(L > 0)) continue;
    const { ex, ey, ez } = ejesBarra(A, B, b.giro ?? 0);
    // Σ de las cargas por metro, vertical, en [a, b] lineal: su resultante y su momento respecto al inicio
    let [F, M] = [0, 0];
    const bajar = (s: number, P: number) => {
      for (const x of entreBarras(b.id, s, P)) extremos.set(x.planta, [...(extremos.get(x.planta) ?? []), { p: x.p, F: x.F }]);
    };
    // Con dos apoyos basta la resultante; una correa sobre varios pares reparte cada trozo entre sus vecinos
    const continua = entreBarras.apoyos(b.id) > 2;
    const tramo = (a: number, c: number, qa: number, qc: number) => {
      if (!(c > a)) return;
      if (continua) {
        const n = 40;
        const dx = (c - a) / n;
        for (let k = 0; k < n; k++) bajar(a + (k + 0.5) * dx, (qa + ((qc - qa) * (k + 0.5)) / n) * dx);
        return;
      }
      F += ((qa + qc) / 2) * (c - a);
      M += ((c - a) * (qa * (2 * a + c) + qc * (a + 2 * c))) / 6;
    };
    const s = seccion.get(b.seccion);
    const m = s && material.get(s.material);
    if (conPeso && s && m) tramo(0, L, areaSeccion(s) * gammaMaterial(m), areaSeccion(s) * gammaMaterial(m));
    for (const c of cargas) {
      if (c.tipo !== "barra" || c.barra !== b.id) continue;
      const v = (q: readonly number[]) => -(c.ejes === "global" ? q[2]! : q[0]! * ex[2] + q[1]! * ey[2] + q[2]! * ez[2]);
      tramo(c.desde ?? 0, c.hasta ?? L, v(c.q), v(c.qb ?? c.q));
    }
    if (!F) continue;
    bajar(M / F, F);
  }

  // El eje del tramo de un pilar con la cabeza en la planta k (PF: el centro de su sección)
  const ejeEn = (p: NonNullable<ModeloFisico["pilares"]>[number], k: number): Vec2 => ejeSeccion(p, f.secciones?.find((s) => s.id === (p.tramos?.find((t) => t.planta === P.ids[k])?.seccion ?? p.seccion)));
  const cabeza = new Map<string, number>(); // bajada en la cabeza del tramo `${pilar}@${k}`
  const r: TramoTributario[] = [];
  const apeados = new Map<number, { p: Vec2; F: number }[]>();
  for (let k = 0; k < P.ids.length; k++) {
    const pl = P.ids[k]!;
    const gens: Generador[] = [];
    for (const p of f.pilares ?? []) if (P.tramosVertical(p).includes(k)) gens.push({ id: p.id, pilar: true, p: ejeEn(p, k) });
    for (const m of f.muros ?? []) {
      if (!P.tramosVertical(m).includes(k)) continue;
      for (const t of tramos(m.puntos)) {
        const n = Math.max(1, Math.ceil(t.L / PASO_MURO));
        for (let i = 0; i <= n; i++) gens.push({ id: m.id, pilar: false, p: [t.A[0] + (t.u[0] * t.L * i) / n, t.A[1] + (t.u[1] * t.L * i) / n] });
      }
    }
    // Generadores repetidos (las esquinas de un muro): uno basta
    const unicos = [...new Map(gens.map((g) => [`${g.p[0].toFixed(9)},${g.p[1].toFixed(9)}`, g])).values()];
    const recibe = new Map<string, number>(unicos.filter((g) => g.pilar).map((g) => [g.id, 0]));
    // LI2-4: lo de las rampas de esta planta, partido entre ella y la de debajo
    const partes: ParteRampa[] = [...(deRampas.get(k) ?? [])];
    const [zk, zd] = [P.cotas[k], P.cotas[k + 1]];
    for (const l of rampasEn(pl)) {
      if (zk === undefined || zk === null || zd === undefined || zd === null || !(zk > zd)) continue;
      const H = zk - zd;
      const abajo = (x: number, y: number) => Math.min(1, Math.max(0, (zk - (inc.cotaLosa(l.id, x, y) ?? zk)) / H));
      const r = regionDe(l);
      const poner = (q: number, zona?: readonly Vec2[]) => {
        if (!q) return;
        partes.push({ r, q, ...(zona ? { zona } : {}), w: (x, y) => 1 - abajo(x, y) });
        deRampas.set(k + 1, [...(deRampas.get(k + 1) ?? []), { r, q, ...(zona ? { zona } : {}), w: abajo }]);
      };
      const m = material.get(l.material);
      if (conPeso && m) poner(pesoLosa(l, m) / areaRegion(l) / cosDe(l.id));
      // Las de superficie que nombran la rampa o son de toda la planta (sin zona), como el compilador
      for (const c of cargas)
        if (c.tipo === "superficie" && c.planta === pl && c.pano === undefined && (c.losa === l.id || (c.losa === undefined && c.zona === undefined))) poner(-c.q[2] * factor(c, l), c.losa === l.id ? c.zona : undefined);
    }
    if (unicos.length) {
      const C = celdas(unicos, caja);
      const cercano = (q: Vec2) => {
        let [mejor, dmin] = [0, Infinity];
        unicos.forEach((g, i) => {
          const d = (g.p[0] - q[0]) ** 2 + (g.p[1] - q[1]) ** 2;
          if (d < dmin) [mejor, dmin] = [i, d];
        });
        return unicos[mejor]!;
      };
      const dar = (g: Generador, F: number) => {
        if (g.pilar) recibe.set(g.id, recibe.get(g.id)! + F);
      };
      const enCeldas = (r: Region, q: number, zona?: readonly Vec2[]) => {
        if (!q) return;
        unicos.forEach((g, i) => {
          if (g.pilar && C[i]!.length >= 3) dar(g, q * areaEnCelda(r, C[i]!, zona));
        });
      };
      const muestrear = (puntos: readonly Vec2[], q: (s: number, p: number) => number, desde = 0, hasta = Infinity, viga?: NonNullable<ModeloFisico["vigas"]>[number]) => {
        let s0 = 0;
        for (const t of tramos(puntos)) {
          const [a, b] = [Math.max(desde, s0), Math.min(hasta, s0 + t.L)];
          if (b > a) {
            const n = Math.max(1, Math.ceil((b - a) / PASO));
            for (let i = 0; i < n; i++) {
              const s = a + ((i + 0.5) * (b - a)) / n;
              const punto = (d: number): Vec2 => [t.A[0] + t.u[0] * (d - s0), t.A[1] + t.u[1] * (d - s0)];
              const z = (d: number) => viga ? inc.subidaViga(viga, ...punto(d)) : inc.subida(k, ...punto(d));
              const h = (b - a) / (4 * n);
              const pendiente = inc.hay ? (z(s + h) - z(s - h)) / (2 * h) : 0;
              dar(cercano(punto(s)), (q(s, pendiente) * (b - a)) / n);
            }
          }
          s0 += t.L;
        }
      };
      // Peso de losas, paños y vigas
      if (conPeso) {
        for (const l of losasEn(pl)) {
          const m = material.get(l.material);
          if (m) enCeldas(regionDe(l), pesoLosa(l, m) / areaRegion(l) / cosDe(l.id));
        }
        for (const x of panosEn(pl)) enCeldas(regionDe(x), (ppDePano(f, x) ?? 0) / cosDe(x.id));
        for (const v of f.vigas ?? []) {
          if (v.planta !== pl) continue;
          const s = seccion.get(v.seccion);
          const m = s && material.get(s.material);
          if (!s || !m) continue;
          const g = gammaMaterial(m);
          const w = areaSeccion(s) * g;
          const bajo = s.forma === "rectangular" && m.tipo === "hormigon";
          // C2-g: bajo una losa o un paño, sólo lo que no pesa ya como forjado (mitad del ancho a cada lado, AU-4); A-9: por
          // el eje de un muro que le llega desde abajo, sólo lo que sobresale de él
          for (const t of tramos(v.puntos)) {
            const muros = bajo ? sobreMuros(t, k, f, P, epsSnap) : [];
            muestrear([t.A, t.B], (sl, p) => {
              const real = Math.hypot(1, p);
              if (!bajo) return w * real;
              let wl = 0;
              for (const lado of [1, -1]) wl += (s.b / 2) * pesoLibre(f, pl, [t.A[0] + t.u[0] * sl - (lado * t.u[1] * s.b) / 4, t.A[1] + t.u[1] * sl + (lado * t.u[0] * s.b) / 4], s.h, g);
              const o = muros.find((x) => sl > x.desde && sl < x.hasta);
              return real * (o ? (wl * Math.max(0, s.b - o.t)) / s.b : wl);
            }, 0, t.L, v);
          }
        }
      }
      for (const c of cargas) {
        const enPlanta = "planta" in c ? c.planta === pl : c.tipo === "viga" ? (f.vigas ?? []).find((v) => v.id === c.viga)?.planta === pl : false;
        if (!enPlanta) continue;
        cargaEnPlanta(c, losasEn(pl), panosEn(pl), enCeldas, muestrear, (q, F) => dar(cercano(q), F), f, factor);
      }
      // Las rampas: cada parte, por los momentos de su región en cada celda (su peso es lineal)
      for (const pr of partes)
        unicos.forEach((g, i) => {
          if (!g.pilar || C[i]!.length < 3) return;
          const mm = momentosEnCelda(pr.r, C[i]!, pr.zona);
          if (mm.A) dar(g, pr.q * mm.A * pr.w(mm.Sx / mm.A, mm.Sy / mm.A));
        });
      for (const a of apeados.get(k) ?? []) dar(cercano(a.p), a.F);
      for (const a of extremos.get(pl) ?? []) dar(cercano(a.p), a.F);
    }
    // Bajada en la cabeza de cada tramo con su cabeza en k
    for (const p of f.pilares ?? []) {
      const ks = P.tramosVertical(p);
      if (!ks.includes(k)) continue;
      const arriba = ks.includes(k - 1) ? cabeza.get(`${p.id}@${k - 1}`)! + propio.get(`${p.id}@${k - 1}`)! : 0;
      const N = (recibe.get(p.id) ?? 0) + arriba;
      cabeza.set(`${p.id}@${k}`, N);
      const muro = (f.muros ?? []).find((m) => P.tramosVertical(m).includes(k) && tramos(m.puntos).some((t) => distancia(ejeEn(p, k), t) <= m.espesor / 2 + epsSnap));
      r.push({ pilar: p.id, planta: pl, bajada: N, ...(muro ? { enMuro: muro.id } : {}) });
      // Un pilar apeado lleva lo suyo a la planta en la que nace
      const kb = ks[ks.length - 1]! + 1;
      if (k === kb - 1 && (p.base ?? "empotrado") === "ninguno") apeados.set(kb, [...(apeados.get(kb) ?? []), { p: ejeEn(p, k), F: N + propio.get(`${p.id}@${k}`)! }]);
    }
  }
  return r;
}

/** Distancia de q al segmento AB. */
function distancia(q: Vec2, t: { A: Vec2; L: number; u: Vec2 }): number {
  const s = Math.min(t.L, Math.max(0, (q[0] - t.A[0]) * t.u[0] + (q[1] - t.A[1]) * t.u[1]));
  return Math.hypot(q[0] - t.A[0] - s * t.u[0], q[1] - t.A[1] - s * t.u[1]);
}

/** Una carga de la planta: a las celdas (superficie), muestreada (lineal y de viga) o puntual. */
function cargaEnPlanta(
  c: CargaFisica,
  losas: Losa[],
  panos: PanoUnidireccional[],
  enCeldas: (r: Region, q: number, zona?: readonly Vec2[]) => void,
  muestrear: (puntos: readonly Vec2[], q: (s: number, p: number) => number, desde?: number, hasta?: number, viga?: NonNullable<ModeloFisico["vigas"]>[number]) => void,
  puntual: (q: Vec2, F: number) => void,
  f: ModeloFisico,
  factor: (c: CargaFisica, x: { id: string }) => number = () => 1,
): void {
  switch (c.tipo) {
    case "superficie": {
      const q = -c.q[2];
      const regiones = [...losas.filter((l) => c.pano === undefined && (c.losa === undefined || l.id === c.losa)), ...panos.filter((x) => c.losa === undefined && (c.pano === undefined || x.id === c.pano))];
      for (const x of regiones) enCeldas(regionDe(x), q * factor(c, x), c.zona);
      return;
    }
    case "lineal":
      muestrear(c.puntos, (_, p) => -c.q[2] * Math.hypot(1, p));
      return;
    case "puntual":
      if (c.F?.[2]) puntual([c.x, c.y], -c.F[2]);
      return;
    case "viga": {
      const v = (f.vigas ?? []).find((x) => x.id === c.viga);
      if (!v) return;
      const L = tramos(v.puntos).reduce((s, t) => s + t.L, 0);
      const [a, b] = [c.desde ?? 0, c.hasta ?? L];
      muestrear(v.puntos, (s, p) => {
        const vertical = (q: readonly number[]) => c.ejes === "local" ? -q[2] - p * q[0] : -q[2] * Math.hypot(1, p);
        const qa = vertical(c.q);
        return c.qb && b > a ? qa + ((vertical(c.qb) - qa) * (s - a)) / (b - a) : qa;
      }, a, b, v);
      return;
    }
    default:
      return; // las de pilar van con su peso; los empujes son horizontales
  }
}
