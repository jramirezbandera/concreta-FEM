/**
 * Enganches del dibujo (V2c-1, `docs/fem3d/dibujo.md` §2.2): el índice de los rasgos de una planta
 * (puntos y rectas del modelo físico) y el punto al que se engancha el cursor.
 *
 * - Prioridad, de más a menos (`NIVEL`): punto fijo, centro y esquinas de los pilares; extremos y
 *   vértices de vigas, muros, apoyos lineales, contornos y huecos de losas y paños, escaleras, y de los ejes;
 *   cruces de los ejes de replanteo entre sí y con vigas y muros; puntos medios; la cara de un pilar;
 *   el pie de la perpendicular desde el último punto; el punto más cercano de una recta. El origen de
 *   coordenadas (sólo en planta), detrás de los cruces y delante de los puntos medios. Dentro de un
 *   nivel gana el más cercano y, a la misma distancia, el que se indexó antes (el orden de `porId`).
 * - El radio es de pantalla (10 px, `RADIO_ENGANCHE`): quien llama lo pasa en m (radio / escala), así
 *   que no depende del zoom.
 * - El punto de un rasgo de punto es el del modelo, bit a bit (los mismos doubles); el de un cruce, un
 *   punto medio o una proyección se calcula siempre igual. Lo dibujado sobre lo enganchado une sin
 *   tolerancias.
 * - Sin enganche, el ortogonal (F8, o Mayús) fija el segmento en curso a 0°/90° de los ejes de la losa
 *   (o de los de replanteo) y, con Mayús, también a 45°. Un enganche gana al ortogonal, como en los CAD.
 *
 * Qué hay en una planta es lo que dibuja la vista `modelo` (`PlantaFisica`): los pilares y muros que
 * llegan o arrancan, y las vigas, losas, paños y apoyos lineales de la planta; los ejes, los del
 * modelo o, si no tiene, los propuestos.
 *
 * V2c-4: con una plantilla DXF (`plantilla.ts`, en `IndiceEnganches.plantilla`), también sus puntos
 * (extremos, vértices, centros, medios), los cruces de sus segmentos rectos entre sí y con las rectas
 * del modelo, la perpendicular y el más cercano, con las mismas prioridades. A igual nivel gana el
 * modelo aunque la plantilla quede más cerca (un DXF denso tapaba los extremos de una viga), y lo
 * enganchado de la plantilla sale redondeado (V2c4-c). Cada fuente se puede apagar (`fuentes`).
 *
 * BN3: el índice de un alzado (`alzado.ts`) va en (u, z), y cada rasgo lleva su punto del modelo (su
 * planta y su (x, y), `PuntoModelo`), que `enganchar` devuelve con el enganche: el de un rasgo de
 * punto, bit a bit; el de un punto de una recta, interpolado entre los de sus extremos y redondeado a
 * 1e-9 m. En planta, ningún rasgo lo lleva.
 *
 * Puro: sin IO, sin React ni DOM.
 */
import { puntosBarra } from "../../compilador/barras.ts";
import { cotasPlantas } from "../../compilador/cotas.ts";
import { direccionEjes, ejesDe } from "../../compilador/ejes.ts";
import type { Barra, ModeloFisico, Vec2 } from "../../compilador/fisico.ts";
import type { Vec3 } from "../../motor/modelo.ts";
import { conPuntoFijo } from "../../compilador/puntoFijo.ts";
import { ejesVistos, RADIO_BURBUJA } from "../../agente/render/ejes.ts";
import { escaleraEnPlanta, plantaEscalera } from "../../compilador/plantaEscalera.ts";
import { escalerasEnPlanta } from "../../agente/render/escalera.ts";
import { anchoViga, ejeSeccion, huellaMuro, huellaSeccion, huellasVigasPlanta, PlantaFisica } from "../../agente/render/modelo.ts";
import { cerca, redondear, tipoPunto, type IndicePlantilla } from "./plantilla.ts";

export type TipoEnganche = "fijo" | "centro" | "esquina" | "extremo" | "vertice" | "cruce" | "medio" | "cara" | "perpendicular" | "cercano" | "origen";

/**
 * Nivel de prioridad de cada tipo (1, el que más). El origen de coordenadas cede ante los puntos de
 * los objetos (y los cruces) y gana a lo que se mueve con el cursor: un eje que pasa por él no lo tapa.
 */
export const NIVEL: Readonly<Record<TipoEnganche, number>> = { fijo: 1, centro: 1, esquina: 1, extremo: 2, vertice: 2, cruce: 3, medio: 4, cara: 5, perpendicular: 6, cercano: 7, origen: 3.5 };

export const TIPOS_ENGANCHE = Object.keys(NIVEL) as readonly TipoEnganche[];

/** De dónde salen los enganches: el modelo o las plantillas DXF. */
export type FuenteEnganche = "modelo" | "plantilla";

export const FUENTES_ENGANCHE: readonly FuenteEnganche[] = ["modelo", "plantilla"];

/** Lo que dice la barra de estado de cada enganche. */
export const NOMBRE_ENGANCHE: Readonly<Record<TipoEnganche, string>> = {
  fijo: "Punto fijo",
  centro: "Centro",
  esquina: "Esquina",
  extremo: "Extremo",
  vertice: "Vértice",
  cruce: "Cruce",
  medio: "Punto medio",
  cara: "Cara de pilar",
  perpendicular: "Perpendicular",
  cercano: "Cercano",
  origen: "Origen",
};

/** Radio de enganche, px de pantalla. */
export const RADIO_ENGANCHE = 10;

export type TipoObjeto = "pilar" | "viga" | "muro" | "apoyoLineal" | "losa" | "pano" | "eje";

/** BN3: el punto del modelo de un rasgo de un alzado: la planta de su nivel y su (x, y); `dz` (MD3), su altura sobre ella (sólo en `Enganche.barra`). */
export interface PuntoModelo {
  planta: string;
  p: Vec2;
  dz?: number;
}

/**
 * MD3: lo que engancha la herramienta Barra de las barras que ya hay: sus extremos, sus medios y cualquier
 * punto de ellas, a su altura. Aparte de lo demás: las otras herramientas no lo ven.
 */
export interface RasgosBarras {
  puntos: { p: Vec2; tipo: TipoEnganche; objeto: string; barra: PuntoModelo }[];
  rectas: { a: Vec2; b: Vec2; objeto: string; A: readonly [number, number, number]; B: readonly [number, number, number] }[];
  niveles: readonly { planta: string; z: number }[];
}

export interface PuntoRasgo {
  p: Vec2;
  tipo: TipoEnganche;
  objeto: string;
  /** BN3, en un alzado. */
  modelo?: PuntoModelo;
  /** M-22: lo que dice la barra de estado, si no es «tipo (objeto)»: «Cruce A-1». */
  rotulo?: string;
  /** M-22: el rasgo de un contorno de losa o paño, que a igual nivel cede ante el de una pieza (el medio de una viga). */
  secundario?: boolean;
}

export interface Recta {
  a: Vec2;
  b: Vec2;
  objeto: string;
  /** BN3, en un alzado: la planta de la recta (un nivel) y los (x, y) de a y b. */
  modelo?: { planta: string; a: Vec2; b: Vec2 };
  /** M-22: un lado de una losa o un paño (su punto medio cede ante el de una pieza). */
  secundaria?: boolean;
}

/** Lo que tiene un índice de alzado (BN3, `alzado.ts`) para volver de (u, z) al modelo. */
export interface DatosAlzado {
  /** El plano en planta: u a lo largo de `dir` desde `desde`. */
  desde: Vec2;
  dir: Vec2;
  /** Los niveles de las plantas, de arriba abajo. */
  niveles: readonly { planta: string; z: number }[];
  /** Lo que se ve a cada lado del plano, m (la del alzado; por defecto, `PROFUNDIDAD_ALZADO`). */
  profundidad?: number;
}

/** Lo que se resalta de un objeto al pasar el ratón: sus contornos (cerrados) y sus líneas (abiertas). */
export interface Silueta {
  id: string;
  tipo: TipoObjeto;
  cerrados: Vec2[][];
  abiertos: Vec2[][];
}

export interface IndiceEnganches {
  planta: string;
  /** Rasgos de punto, por nivel y en el orden de indexado. */
  puntos: PuntoRasgo[];
  /** Rectas para el punto medio, la perpendicular y el más cercano. */
  rectas: Recta[];
  /** Las caras de los pilares (rectángulos) y sus círculos. */
  caras: Recta[];
  circulos: { c: Vec2; r: number; objeto: string }[];
  /** Los cruces de ejes entre sí (para Pilar con ventana). */
  crucesEjes: Vec2[];
  /** Dirección de los ejes de la losa (o de replanteo), grados desde +X, en [0, 90). */
  direccion: number;
  /** Lo que hay en la planta, para «al pasar el ratón», de más a menos prioridad. */
  /** `distancia(q, radio)`, m: lo que hay a ≤ radio está bajo el cursor. */
  siluetas: (Silueta & { distancia: (q: Vec2, radio: number) => number })[];
  /** V2c-4: las plantillas DXF de la planta (las que se ven). */
  plantilla?: IndicePlantilla | null;
  /** BN3: el índice es de un alzado, en (u, z). */
  alzado?: DatosAlzado;
  /** MD3: las barras, para la herramienta Barra. */
  barras?: RasgosBarras;
}

// ─── Geometría ──────────────────────────────────────────────────────────────────────────────────

const dist = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Punto de ab más cercano a q, y su parámetro en [0, 1]. */
function proyectar(q: Vec2, a: Vec2, b: Vec2): { p: Vec2; t: number } {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return { p: a, t: 0 };
  const t = ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2;
  if (t <= 0) return { p: a, t: 0 };
  if (t >= 1) return { p: b, t: 1 };
  // En una recta paralela a X o a Y, su coordenada fija y la del cursor, bit a bit
  if (dx === 0) return { p: [a[0], q[1]], t };
  if (dy === 0) return { p: [q[0], a[1]], t };
  return { p: [a[0] + t * dx, a[1] + t * dy], t };
}

const distSegmento = (q: Vec2, a: Vec2, b: Vec2) => dist(q, proyectar(q, a, b).p);

/** Cruce de los segmentos ab y cd (extremos incluidos), o null si no se cortan o son paralelos. */
export function cruce(a: Vec2, b: Vec2, c: Vec2, d: Vec2): Vec2 | null {
  const rx = b[0] - a[0];
  const ry = b[1] - a[1];
  const sx = d[0] - c[0];
  const sy = d[1] - c[1];
  const den = rx * sy - ry * sx;
  if (den === 0) return null;
  const qx = c[0] - a[0];
  const qy = c[1] - a[1];
  const t = (qx * sy - qy * sx) / den;
  const u = (qx * ry - qy * rx) / den;
  const e = 1e-12;
  if (t < -e || t > 1 + e || u < -e || u > 1 + e) return null;
  // Un extremo que cae en el otro segmento es ese extremo, tal cual
  if (t <= e) return a;
  if (t >= 1 - e) return b;
  if (u <= e) return c;
  if (u >= 1 - e) return d;
  // Con una recta paralela a X o a Y, su coordenada fija tal cual (la retícula de ejes da los números escritos)
  const x = rx === 0 ? a[0] : sx === 0 ? c[0] : a[0] + t * rx;
  const y = ry === 0 ? a[1] : sy === 0 ? c[1] : a[1] + t * ry;
  return [x, y];
}

function puntoEnPoligono(q: Vec2, p: readonly Vec2[]): boolean {
  let dentro = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i]!;
    const [xj, yj] = p[j]!;
    if (yi > q[1] !== yj > q[1] && q[0] < ((xj - xi) * (q[1] - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

/** Distancia de q a una polilínea (cerrada si `cerrada`). */
function distPolilinea(q: Vec2, p: readonly Vec2[], cerrada: boolean): number {
  let d = Infinity;
  const n = p.length;
  if (n === 1) return dist(q, p[0]!);
  for (let i = 0; i < (cerrada ? n : n - 1); i++) d = Math.min(d, distSegmento(q, p[i]!, p[(i + 1) % n]!));
  return d;
}

/** Unitario a `grados` desde +X, exacto en los múltiplos de 90°. */
export function unitario(grados: number): Vec2 {
  const g = (((grados % 360) + 360) % 360) / 90;
  if (Number.isInteger(g)) return ([[1, 0], [0, 1], [-1, 0], [0, -1]] as const)[g % 4]!;
  const r = (grados * Math.PI) / 180;
  return [Math.cos(r), Math.sin(r)];
}

// ─── El índice ──────────────────────────────────────────────────────────────────────────────────

const segmentos = (ps: readonly Vec2[], cerrado: boolean): [Vec2, Vec2][] => {
  const r: [Vec2, Vec2][] = [];
  const n = ps.length;
  for (let i = 0; i < (cerrado ? n : n - 1); i++) {
    const a = ps[i]!;
    const b = ps[(i + 1) % n]!;
    if (a[0] !== b[0] || a[1] !== b[1]) r.push([a, b]);
  }
  return r;
};

/** Dirección de los ejes para el ortogonal: la de las losas y paños de la planta o, si no hay, la del primer eje de replanteo. */
export function direccionOrto(m: ModeloFisico, planta: string): number {
  const losas = (m.losas ?? []).filter((l) => l.planta === planta);
  const panos = (m.panos ?? []).filter((l) => l.planta === planta);
  if (losas.length || panos.length) return direccionEjes({ ...m, losas, panos });
  const e = ejesDe(m).ejes[0];
  if (!e) return 0;
  const g = (Math.atan2(e.hasta[1] - e.desde[1], e.hasta[0] - e.desde[0]) * 180) / Math.PI;
  const r = Math.round((((g % 90) + 90) % 90) * 1e6) / 1e6;
  return r === 90 ? 0 : r;
}

/** Los rasgos de una planta. Se rehace cuando cambia el modelo o la planta. */
export function indiceEnganches(m: ModeloFisico, planta: string): IndiceEnganches {
  const pl = new PlantaFisica(m, planta);
  const puntos: PuntoRasgo[] = [];
  const rectas: Recta[] = [];
  const caras: Recta[] = [];
  const circulos: IndiceEnganches["circulos"] = [];
  const siluetas: IndiceEnganches["siluetas"] = [];
  const punto = (p: Vec2, tipo: TipoEnganche, objeto: string, extra: Pick<PuntoRasgo, "rotulo" | "secundario"> = {}) => puntos.push({ p, tipo, objeto, ...extra });

  // Pilares: punto fijo, centro de la sección (el eje del tramo) y esquinas o cuadrantes
  for (const { p, seccion } of pl.pilares()) {
    const fijo: Vec2 = [p.x, p.y];
    const centro = ejeSeccion(p, seccion);
    // Sin punto fijo, (x, y) es el centro: un solo rasgo
    if (conPuntoFijo(p)) punto(fijo, "fijo", p.id);
    punto(centro, "centro", p.id);
    const h = huellaSeccion(p, seccion);
    if (h && "anillo" in h) {
      for (const c of h.anillo) punto(c, "esquina", p.id);
      for (const [a, b] of segmentos(h.anillo, true)) caras.push({ a, b, objeto: p.id });
      siluetas.push({ id: p.id, tipo: "pilar", cerrados: [h.anillo], abiertos: [], distancia: (q) => (puntoEnPoligono(q, h.anillo) ? 0 : distPolilinea(q, h.anillo, true)) });
    } else if (h) {
      const { centro: c, radio: r } = h;
      for (const g of [0, 90, 180, 270]) {
        const u = unitario(g);
        punto([c[0] + r * u[0], c[1] + r * u[1]], "esquina", p.id);
      }
      circulos.push({ c, r, objeto: p.id });
      const anillo = Array.from({ length: 32 }, (_, i): Vec2 => [c[0] + r * Math.cos((i * Math.PI) / 16), c[1] + r * Math.sin((i * Math.PI) / 16)]);
      siluetas.push({ id: p.id, tipo: "pilar", cerrados: [anillo], abiertos: [], distancia: (q) => Math.max(0, dist(q, c) - r) });
    } else siluetas.push({ id: p.id, tipo: "pilar", cerrados: [], abiertos: [[fijo]], distancia: (q) => dist(q, fijo) });
  }

  // Polilíneas: vigas, muros y apoyos lineales
  const huellasV = huellasVigasPlanta(pl);
  const polilinea = (id: string, ps: readonly Vec2[]) => {
    ps.forEach((p, i) => punto(p, i === 0 || i === ps.length - 1 ? "extremo" : "vertice", id));
    for (const [a, b] of segmentos(ps, false)) rectas.push({ a, b, objeto: id });
  };
  const muros = pl.muros().map((x) => x.m);
  for (const v of pl.enPlanta(m.vigas)) {
    polilinea(v.id, v.puntos);
    const b = anchoViga(m.secciones?.find((s) => s.id === v.seccion));
    const ps = v.puntos;
    siluetas.push({ id: v.id, tipo: "viga", cerrados: huellasV.get(v.id) ?? [], abiertos: [ps as Vec2[]], distancia: (q) => Math.max(0, distPolilinea(q, ps, false) - b / 2) });
  }
  for (const w of muros) {
    polilinea(w.id, w.puntos);
    const ps = w.puntos;
    siluetas.push({ id: w.id, tipo: "muro", cerrados: huellaMuro(ps, w.espesor), abiertos: [ps as Vec2[]], distancia: (q) => Math.max(0, distPolilinea(q, ps, false) - w.espesor / 2) });
  }
  for (const a of pl.enPlanta(m.apoyosLineales)) {
    polilinea(a.id, a.puntos);
    const ps = a.puntos;
    siluetas.push({ id: a.id, tipo: "apoyoLineal", cerrados: [], abiertos: [ps as Vec2[]], distancia: (q) => distPolilinea(q, ps, false) });
  }

  // Ejes de replanteo: extremos, rectas y cruces (entre sí, con vigas y con muros)
  const { ejes, propuestos } = ejesDe(m);
  // Las burbujas van en los extremos del eje dibujado (la directriz alargada, `ejesVistos`)
  const dibujados = ejesVistos(m, ejes, propuestos);
  const siluetasEjes: IndiceEnganches["siluetas"] = [];
  ejes.forEach((e, i) => {
    const v = dibujados[i]!;
    punto(e.desde, "extremo", e.id);
    punto(e.hasta, "extremo", e.id);
    if (e.desde[0] !== e.hasta[0] || e.desde[1] !== e.hasta[1]) rectas.push({ a: e.desde, b: e.hasta, objeto: e.id });
    siluetasEjes.push({ id: e.id, tipo: "eje", cerrados: [], abiertos: [[v.desde, v.hasta]], distancia: (q, r) => Math.max(0, Math.min(dist(q, v.desde), dist(q, v.hasta)) - r * (RADIO_BURBUJA / RADIO_ENGANCHE - 1)) });
  });
  const crucesEjes: Vec2[] = [];
  const vistos = new Set<string>();
  // M-22: el rótulo nombra los dos («Cruce A-1», «Cruce V2 · eje A»); antes decía «Cruce (A)»
  const anadirCruce = (p: Vec2, objeto: string, deEjes: boolean, rotulo: string) => {
    const k = `${p[0]} ${p[1]}`;
    if (deEjes && !crucesEjes.some((c) => c[0] === p[0] && c[1] === p[1])) crucesEjes.push(p);
    if (vistos.has(k)) return;
    vistos.add(k);
    punto(p, "cruce", objeto, { rotulo });
  };
  for (let i = 0; i < ejes.length; i++)
    for (let j = i + 1; j < ejes.length; j++) {
      const c = cruce(ejes[i]!.desde, ejes[i]!.hasta, ejes[j]!.desde, ejes[j]!.hasta);
      if (c) anadirCruce(c, ejes[i]!.id, true, `Cruce ${ejes[i]!.id}-${ejes[j]!.id}`);
    }
  for (const e of ejes)
    for (const x of [...pl.enPlanta(m.vigas), ...muros])
      for (const [a, b] of segmentos(x.puntos, false)) {
        const c = cruce(e.desde, e.hasta, a, b);
        if (c) anadirCruce(c, x.id, false, `Cruce ${x.id} · eje ${e.id}`);
      }

  // Contornos y huecos de losas y paños
  const siluetasLosas: IndiceEnganches["siluetas"] = [];
  for (const [tipo, xs] of [["losa", pl.enPlanta(m.losas)], ["pano", pl.enPlanta(m.panos)]] as const)
    for (const l of xs) {
      const anillos = [l.contorno, ...(l.huecos ?? [])];
      for (const r of anillos) {
        for (const p of r) punto(p, "vertice", l.id);
        for (const [a, b] of segmentos(r, true)) rectas.push({ a, b, objeto: l.id, secundaria: true });
      }
      const huecos = l.huecos ?? [];
      siluetasLosas.push({ id: l.id, tipo, cerrados: anillos as Vec2[][], abiertos: [], distancia: (q) => (puntoEnPoligono(q, l.contorno) && !huecos.some((h) => puntoEnPoligono(q, h)) ? 0 : Infinity) });
    }

  // Escaleras: las esquinas de sus tramos y de su rellano, y sus bordes (el arranque y la llegada, entre ellos)
  for (const e of escalerasEnPlanta(m, planta)) {
    const p = plantaEscalera(escaleraEnPlanta(m, e, planta));
    const puestos = new Set<string>();
    const clave = (q: Vec2) => `${q[0].toFixed(6)} ${q[1].toFixed(6)}`;
    for (const anillo of [p.huella, ...p.tramos, ...(p.rellano ? [p.rellano] : [])]) {
      for (const q of anillo) if (!puestos.has(clave(q))) puestos.add(clave(q)) && punto(q, "vertice", e.id);
      for (const [a, b] of segmentos(anillo, true)) {
        const k = [clave(a), clave(b)].sort().join();
        if (!puestos.has(k)) puestos.add(k) && rectas.push({ a, b, objeto: e.id, secundaria: true });
      }
    }
  }

  // El origen de coordenadas, que está dibujado en la vista: sin nada más en la planta, un clic en él se quedaba a unos cm
  punto([0, 0], "origen", "", { rotulo: "Origen (0,00; 0,00)" });

  // Puntos medios, después de todo lo demás (su nivel los ordena igual)
  for (const r of rectas) punto([(r.a[0] + r.b[0]) / 2, (r.a[1] + r.b[1]) / 2], "medio", r.objeto, r.secundaria ? { secundario: true } : {});

  // MD3: las barras que se ven en la planta (las de sus extremos), con su altura
  const cotas = cotasPlantas(m.plantas ?? []);
  const niveles = (m.plantas ?? []).flatMap((p, i) => (typeof cotas[i] === "number" ? [{ planta: p.id, z: cotas[i]! }] : []));
  const barras = m.barras?.length ? rasgosBarras(m, niveles, (b) => b.inicio.planta === planta || b.fin.planta === planta, (P) => [P[0], P[1]]) : undefined;

  return { ...(barras ? { barras } : {}), planta, puntos, rectas, caras, circulos, crucesEjes, direccion: direccionOrto(m, planta), siluetas: [...siluetas, ...siluetasEjes, ...siluetasLosas] };
}

// ─── Enganchar ──────────────────────────────────────────────────────────────────────────────────

/** La planta y la altura sobre ella de un punto a la cota z: la planta en la que cae o, si no, la de debajo (la más baja, si queda bajo todas). */
export function nivelDe(niveles: RasgosBarras["niveles"], p: Vec2, z: number): PuntoModelo | null {
  let de: { planta: string; z: number } | null = null;
  let baja: { planta: string; z: number } | null = null;
  for (const n of niveles) {
    if (Math.abs(n.z - z) <= 1e-6) return { planta: n.planta, p };
    if (n.z < z && (!de || n.z > de.z)) de = n;
    if (!baja || n.z < baja.z) baja = n;
  }
  const n = de ?? baja;
  return n ? { planta: n.planta, p, dz: redondeo9(z - n.z) } : null;
}

/** El punto del modelo del parámetro t de una barra. */
function enBarra(r: RasgosBarras["rectas"][number], t: number, niveles: RasgosBarras["niveles"]): PuntoModelo | null {
  const c = (i: 0 | 1 | 2) => (t <= 0 || r.A[i] === r.B[i] ? r.A[i] : t >= 1 ? r.B[i] : redondeo9(r.A[i] + t * (r.B[i] - r.A[i])));
  return nivelDe(niveles, [c(0), c(1)], c(2));
}

/** Los rasgos de unas barras, con `en` (su punto en la vista: (x, y) o (u, z)). */
export function rasgosBarras(m: ModeloFisico, niveles: RasgosBarras["niveles"], quiere: (b: Barra, A: Vec3, B: Vec3) => boolean, en: (P: Vec3) => Vec2): RasgosBarras {
  const r: RasgosBarras = { puntos: [], rectas: [], niveles };
  for (const b of m.barras ?? []) {
    const AB = puntosBarra(m.plantas, b);
    if (!AB || !quiere(b, AB[0], AB[1])) continue;
    const q = { a: en(AB[0]), b: en(AB[1]), objeto: b.id, A: AB[0], B: AB[1] };
    const poner = (t: number, tipo: TipoEnganche) => {
      const barra = enBarra(q, t, niveles);
      if (barra) r.puntos.push({ p: [q.a[0] + t * (q.b[0] - q.a[0]), q.a[1] + t * (q.b[1] - q.a[1])], tipo, objeto: b.id, barra });
    };
    poner(0, "extremo");
    poner(1, "extremo");
    if (q.a[0] === q.b[0] && q.a[1] === q.b[1]) continue; // un poste en planta
    poner(0.5, "medio");
    r.rectas.push(q);
  }
  return r;
}

export interface Enganche {
  p: Vec2;
  tipo: TipoEnganche;
  /** El objeto del rasgo (un pilar, una viga, un eje…); "" si es de una plantilla. */
  objeto: string;
  /** V2c-4: el nombre de la plantilla DXF del rasgo (y `p` está redondeado). */
  plantilla?: string;
  /** BN3: en un alzado, el punto del modelo. */
  modelo?: PuntoModelo;
  /** MD3: el punto de otra barra, a su altura (sólo con la herramienta Barra). */
  barra?: PuntoModelo;
  /** M-22: lo que dice la barra de estado, si no es «tipo (objeto)». */
  rotulo?: string;
}

/** Lo que dice la barra de estado de un enganche: «Punto medio (V2-N2)», «Cruce A-1», «Vértice (DXF planta)». */
export function rotuloEnganche(e: Enganche): string {
  if (e.rotulo) return e.rotulo;
  return `${NOMBRE_ENGANCHE[e.tipo]} (${e.plantilla ? `DXF ${e.plantilla}` : e.objeto})`;
}

/** Redondea a 1e-9 m (sin −0). */
export const redondeo9 = (v: number) => Math.round(v * 1e9) / 1e9 + 0;

/**
 * El punto del modelo del parámetro t de una recta de alzado: un extremo, tal cual; dentro, la
 * coordenada que no cambia a lo largo de la recta, tal cual, y la otra, redondeada a 1e-9 m.
 */
export function modeloEnRecta(m: NonNullable<Recta["modelo"]>, t: number): PuntoModelo {
  if (t <= 0) return { planta: m.planta, p: m.a };
  if (t >= 1) return { planta: m.planta, p: m.b };
  const c = (i: 0 | 1) => (m.a[i] === m.b[i] ? m.a[i] : redondeo9(m.a[i] + t * (m.b[i] - m.a[i])));
  return { planta: m.planta, p: [c(0), c(1)] };
}

/** Segmentos de la plantilla cerca del cursor como mucho para buscar sus cruces. */
const CRUCES_MAX = 200;

export interface OpcionesEnganche {
  /** El último punto del segmento en curso (para la perpendicular). */
  ultimo?: Vec2 | null;
  /** Los tipos que enganchan; por defecto, todos. */
  activos?: ReadonlySet<TipoEnganche>;
  /** Las fuentes que enganchan; por defecto, las dos. */
  fuentes?: ReadonlySet<FuenteEnganche>;
  /**
   * UI-36: el paso al que se redondea un punto sin enganche, m (por defecto 1 cm; 0, sin redondear).
   * Lo enganchado sigue exacto; sin esto, un clic libre guardaba x = 5,130294802570366.
   */
  paso?: number;
  /** MD3: enganchar también a las barras (la herramienta Barra). */
  barras?: boolean;
}

/** PASO_LIBRE: el redondeo por defecto de un punto sin enganche, m. */
export const PASO_LIBRE = 0.01;

/** `x` al múltiplo más cercano de `paso` (con su número más corto: 5,13 y no 5,130000000000001). */
export function redondearPaso(x: number, paso: number): number {
  if (!(paso > 0)) return x;
  const k = Math.round(1 / paso);
  return Math.abs(k * paso - 1) < 1e-12 ? Math.round(x * k) / k : Math.round(x / paso) * paso;
}

/** El enganche del cursor q con el radio en m, o null si no hay ninguno a ese radio. */
export function enganchar(ix: IndiceEnganches, q: Vec2, radio: number, o: OpcionesEnganche = {}): Enganche | null {
  const activo = (t: TipoEnganche) => !o.activos || o.activos.has(t);
  const conModelo = !o.fuentes || o.fuentes.has("modelo");
  let mejor: (Enganche & { d: number; n: number; pl: number; sec: boolean; enRecta?: { m: NonNullable<Recta["modelo"]>; t: number } }) | null = null;
  /** `pl`: la plantilla del rasgo, o −1 si es del modelo. BN3: `modelo`, el punto del modelo de un rasgo de alzado; `enRecta`, el de un punto de una recta. */
  const proponer = (p: Vec2, tipo: TipoEnganche, objeto: string, pl = -1, modelo?: PuntoModelo, enRecta?: { m: NonNullable<Recta["modelo"]>; t: number }, extra: Pick<PuntoRasgo, "rotulo" | "secundario"> & { barra?: PuntoModelo } = {}) => {
    if (!activo(tipo)) return;
    const d = dist(p, q);
    if (d > radio) return;
    const n = NIVEL[tipo];
    const sec = !!extra.secundario;
    // A igual nivel, el modelo gana a la plantilla; en el modelo, una pieza a un lado de losa (M-22:
    // el punto medio de una viga a radio gana al del borde de la losa); si no, el más cercano
    const gana = !mejor || n < mejor.n || (n === mejor.n && (pl < 0 !== mejor.pl < 0 ? pl < 0 : !!extra.barra !== !!mejor.barra ? !!extra.barra : sec !== mejor.sec ? !sec : d < mejor.d));
    if (gana) mejor = { p, tipo, objeto, d, n, pl, sec, ...(modelo ? { modelo } : {}), ...(enRecta ? { enRecta } : {}), ...(extra.barra ? { barra: extra.barra } : {}), ...(extra.rotulo ? { rotulo: extra.rotulo } : {}) };
  };
  /** Un punto de la recta r (su proyección): con el punto del modelo, si es de un alzado. */
  const enR = (r: Recta, k: { p: Vec2; t: number }, tipo: TipoEnganche) => proponer(k.p, tipo, r.objeto, -1, undefined, r.modelo ? { m: r.modelo, t: k.t } : undefined);
  if (conModelo) for (const x of ix.puntos) proponer(x.p, x.tipo, x.objeto, -1, x.modelo, undefined, x);
  // La plantilla: sus puntos, y lo que hay cerca del cursor para lo demás
  const t = !o.fuentes || o.fuentes.has("plantilla") ? ix.plantilla : null;
  const junto = t ? cerca(t, q, radio) : null;
  const segPl = (s: number): [Vec2, Vec2] => [
    [t!.seg[4 * s]!, t!.seg[4 * s + 1]!],
    [t!.seg[4 * s + 2]!, t!.seg[4 * s + 3]!],
  ];
  const nombrePl = (i: number) => t!.plantillas[i]!.nombre;
  if (t && junto) for (const i of junto.puntos) proponer([t.pts[2 * i]!, t.pts[2 * i + 1]!], tipoPunto(t, i), nombrePl(t.plPts[i]!), t.plPts[i]!);
  // Lo que se calcula con el cursor, sólo si puede ganar a lo que ya hay
  const puede = (t: TipoEnganche) => activo(t) && (!mejor || NIVEL[t] <= mejor.n);
  if (t && junto) {
    // Los segmentos rectos a ≤ radio del cursor
    const rectos = junto.segmentos.filter((s) => s < t.rectos && distSegmento(q, ...segPl(s)) <= radio);
    if (puede("cruce") && rectos.length <= CRUCES_MAX) {
      const delModelo = !conModelo ? [] : ix.rectas.filter((r) => distSegmento(q, r.a, r.b) <= radio);
      for (let i = 0; i < rectos.length; i++) {
        const [a, b] = segPl(rectos[i]!);
        const pl = t.plSeg[rectos[i]!]!;
        for (let j = i + 1; j < rectos.length; j++) {
          const c = cruce(a, b, ...segPl(rectos[j]!));
          if (c) proponer(c, "cruce", nombrePl(pl), pl);
        }
        for (const r of delModelo) {
          const c = cruce(r.a, r.b, a, b);
          if (c) proponer(c, "cruce", nombrePl(pl), pl);
        }
      }
    }
    if (puede("medio"))
      for (const s of rectos) {
        const [a, b] = segPl(s);
        proponer([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], "medio", nombrePl(t.plSeg[s]!), t.plSeg[s]!);
      }
  }
  if (conModelo && puede("cara")) {
    for (const c of ix.caras) proponer(proyectar(q, c.a, c.b).p, "cara", c.objeto);
    for (const c of ix.circulos) {
      const d = dist(q, c.c);
      if (d > 0) proponer([c.c[0] + ((q[0] - c.c[0]) * c.r) / d, c.c[1] + ((q[1] - c.c[1]) * c.r) / d], "cara", c.objeto);
    }
  }
  const u = o.ultimo;
  // MD3: las barras que ya hay, a su altura: con el mismo nivel ganan a la planta (apoyar en un par, y no debajo de él)
  if (conModelo && o.barras && ix.barras) {
    const { puntos, rectas, niveles } = ix.barras;
    const poner = (p: Vec2, tipo: TipoEnganche, objeto: string, barra: PuntoModelo | null, rotulo?: string) => {
      if (barra) proponer(p, tipo, objeto, -1, undefined, undefined, { barra, ...(rotulo ? { rotulo } : {}) });
    };
    for (const x of puntos) poner(x.p, x.tipo, x.objeto, x.barra);
    for (const r of rectas) {
      if (distSegmento(q, r.a, r.b) > 2 * radio) continue;
      // Su cruce con lo demás de la planta (un eje) y, desde el primer punto, en horizontal y en vertical
      const enR2 = (c: Vec2 | null, tipo: TipoEnganche, rotulo?: string) => {
        if (!c || dist(c, q) > radio) return;
        const l2 = (r.b[0] - r.a[0]) ** 2 + (r.b[1] - r.a[1]) ** 2;
        poner(c, tipo, r.objeto, enBarra(r, ((c[0] - r.a[0]) * (r.b[0] - r.a[0]) + (c[1] - r.a[1]) * (r.b[1] - r.a[1])) / l2, niveles), rotulo);
      };
      if (puede("cruce")) {
        for (const x of ix.rectas) if (distSegmento(q, x.a, x.b) <= radio) enR2(cruce(r.a, r.b, x.a, x.b), "cruce", `Cruce ${r.objeto} · ${x.objeto}`);
        if (u) {
          const L = dist(u, q) + 2 * radio;
          enR2(cruce(r.a, r.b, [u[0] - L, u[1]], [u[0] + L, u[1]]), "cruce", `${r.objeto}, en horizontal desde el primero`);
          enR2(cruce(r.a, r.b, [u[0], u[1] - L], [u[0], u[1] + L]), "cruce", `${r.objeto}, en vertical desde el primero`);
        }
      }
      if (u && puede("perpendicular")) enR2(proyectar(u, r.a, r.b).p, "perpendicular");
      if (puede("cercano")) enR2(proyectar(q, r.a, r.b).p, "cercano");
    }
  }
  if (conModelo && u && puede("perpendicular"))
    for (const r of ix.rectas) {
      const k = proyectar(u, r.a, r.b);
      if (k.t > 0 && k.t < 1 && dist(k.p, u) > 0) enR(r, k, "perpendicular");
    }
  if (conModelo && puede("cercano")) for (const r of ix.rectas) enR(r, proyectar(q, r.a, r.b), "cercano");
  if (t && junto) {
    if (u && puede("perpendicular"))
      for (const s of junto.segmentos) {
        if (s >= t.rectos) continue;
        const [a, b] = segPl(s);
        const { p, t: k } = proyectar(u, a, b);
        if (k > 0 && k < 1 && dist(p, u) > 0) proponer(p, "perpendicular", nombrePl(t.plSeg[s]!), t.plSeg[s]!);
      }
    if (puede("cercano"))
      for (const s of junto.segmentos) {
        const [a, b] = segPl(s);
        proponer(proyectar(q, a, b).p, "cercano", nombrePl(t.plSeg[s]!), t.plSeg[s]!);
      }
  }
  if (!mejor) return null;
  const m = mejor as Enganche & { pl: number; enRecta?: { m: NonNullable<Recta["modelo"]>; t: number } };
  if (m.pl < 0) {
    const modelo = m.modelo ?? (m.enRecta ? modeloEnRecta(m.enRecta.m, m.enRecta.t) : undefined);
    return { p: m.p, tipo: m.tipo, objeto: m.objeto, ...(m.barra ? { barra: m.barra } : {}), ...(modelo ? { modelo } : {}), ...(m.rotulo ? { rotulo: m.rotulo } : {}) };
  }
  const pl = t!.plantillas[m.pl]!;
  return { p: redondear(m.p, pl.redondeo), tipo: m.tipo, objeto: "", plantilla: pl.nombre };
}

/**
 * El punto del ortogonal: q llevado a la recta por `desde` más cercana de las de `direccion` + k·90°
 * (o + k·45° con `a45`). En los múltiplos de 90° desde +X, la coordenada que no cambia es la de
 * `desde`, bit a bit.
 */
export function ortogonal(desde: Vec2, q: Vec2, direccion: number, a45: boolean): Vec2 {
  const paso = a45 ? 45 : 90;
  const alfa = (Math.atan2(q[1] - desde[1], q[0] - desde[0]) * 180) / Math.PI;
  const beta = direccion + Math.round((alfa - direccion) / paso) * paso;
  const d = unitario(beta);
  if (d[1] === 0) return [q[0], desde[1]];
  if (d[0] === 0) return [desde[0], q[1]];
  const l = (q[0] - desde[0]) * d[0] + (q[1] - desde[1]) * d[1];
  return [desde[0] + l * d[0], desde[1] + l * d[1]];
}

export interface Apunte {
  /** El punto que se usa. */
  p: Vec2;
  enganche: Enganche | null;
  /** Se usó el ortogonal. */
  orto: boolean;
}

/** El punto del cursor: el enganche si lo hay; si no, el ortogonal (con F8 o Mayús y un punto anterior); si no, el cursor. */
export function apuntar(ix: IndiceEnganches, q: Vec2, radio: number, o: OpcionesEnganche & { orto?: boolean; mayus?: boolean } = {}): Apunte {
  const e = enganchar(ix, q, radio, o);
  if (e) return { p: e.p, enganche: e, orto: false };
  const paso = o.paso ?? PASO_LIBRE;
  const red = (x: number) => redondearPaso(x, paso);
  if (o.ultimo && (o.orto || o.mayus)) {
    // Lo que sale del cursor se redondea; lo que copia del punto anterior, no
    const p = ortogonal(o.ultimo, q, ix.direccion, !!o.mayus);
    const libre: Vec2 = p[1] === o.ultimo[1] ? [red(p[0]), p[1]] : p[0] === o.ultimo[0] ? [p[0], red(p[1])] : p;
    return { p: libre, enganche: null, orto: true };
  }
  return { p: [red(q[0]), red(q[1])], enganche: null, orto: false };
}

/**
 * Lo que hay bajo el cursor (a menos del radio, m): las burbujas de los ejes, luego pilares, luego
 * vigas, muros y apoyos lineales, luego losas y paños. Un eje, como al elegirlo (`objetoEn` de
 * `src/visor/escena.ts`), sólo por su burbuja entera, y se resalta toda su recta.
 */
export function bajoCursor(ix: IndiceEnganches, q: Vec2, radio: number): Silueta | null {
  let mejor: { s: Silueta; d: number; grupo: number } | null = null;
  const grupo = (t: TipoObjeto) => (t === "eje" ? -1 : t === "pilar" ? 0 : t === "losa" || t === "pano" ? 3 : 1);
  for (const s of ix.siluetas) {
    const d = s.distancia(q, radio);
    if (d > radio) continue;
    const g = grupo(s.tipo);
    if (!mejor || g < mejor.grupo || (g === mejor.grupo && d < mejor.d)) mejor = { s, d, grupo: g };
  }
  if (!mejor) return null;
  const { id, tipo, cerrados, abiertos } = mejor.s;
  return { id, tipo, cerrados, abiertos };
}
