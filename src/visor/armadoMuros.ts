/**
 * D1 (`docs/fem3d/comprobaciones.md` §8.52): los cercos de borde de las pantallas y las horquillas de los
 * muros, dibujados en la planta, el alzado y el 3D de Comprobación. Las bandas y cada cerco son los del
 * despiece (`cercosDeBorde`); dónde va cada horquilla es indicativo (el dato es cuántas por m²), en la
 * misma cuadrícula que el croquis (`posicionesHorquillas`).
 *
 * - **Planta:** la sección del muro en la planta a la que llega (como los pilares), o en la de su arranque:
 *   el cerco de cada borde que alcanza ese tramo de altura y las horquillas, de cara a cara.
 * - **Alzado:** de un muro del plano, la banda con cada cerco y las horquillas de punta; de uno que lo
 *   cruza, los cercos (si lo corta por un borde) y las horquillas de cara a cara.
 * - **3D:** cada cerco cerrado y cada horquilla con sus ganchos, por fuera de las caras 5 mm para que el
 *   sólido no los tape.
 * - Una pantalla sin sus cercos lleva la banda vacía, en discontinua (en el 3D, su contorno).
 *
 * Sólo cuando el muro tiene escrito ese armado o el sismo se lo pide. Puro: sin IO.
 */
import { puntoEnPolilinea, type EntradaLeyenda, type Primitiva } from "../agente/render/escena.ts";
import { giroTexto } from "../agente/render/modelo.ts";
import type { ModeloFisico, Muro, Vec2 } from "../compilador/fisico.ts";
import { textoHorquillas, type HorquillasMuro } from "../comprobaciones/armadoMuros.ts";
import { cercosDeBorde, enHueco, posicionesHorquillas, type GeometriaDespieceMuro } from "../comprobaciones/despieceMuros.ts";
import type { FichaComprobacion } from "./comprobaciones.ts";
import { datosDespieceMuro } from "./datosDespiece.ts";
import { CLASE_CERCO, CLASE_FALTA, CLASE_HORQUILLA, type Diagramas3D } from "./diagramas3d.ts";

/** Como mucho, tantas horquillas por muro (con más, una cuadrícula más abierta: el dibujo sólo enseña dónde van). */
const HORQUILLAS_MAXIMAS = 1500;
/** Lo que sale de la cara del muro lo dibujado en el 3D, m. */
const SOBRE_CARA = 0.005;
/** El gancho de una horquilla en el 3D, m. */
const GANCHO = 0.08;

type Borde = ReturnType<typeof cercosDeBorde>["bordes"][number];

export interface ArmadoMuroDibujado {
  muro: Muro;
  g: GeometriaDespieceMuro;
  /** El recubrimiento, m. */
  rec: number;
  bordes: Borde[];
  /** Los cercos de borde; null: la pantalla los pide y no los tiene. */
  cercos: { diametro: number; separacion: number } | null;
  horquillas: HorquillasMuro | null;
  /** De una horquilla a la siguiente, m, y si se han abierto por ser muchas. */
  paso: number;
  abiertas: boolean;
}

/** Lo que hay que dibujar en un muro con su ficha, o null si nada. */
export function armadoMuroDibujado(f: ModeloFisico, p: FichaComprobacion): ArmadoMuroDibujado | null {
  if (p.armado.tipo !== "muros") return null;
  const a = p.armado.armado;
  const cb = a?.cercosBorde && a.cercosBorde.diametro > 0 && a.cercosBorde.separacion > 0 ? a.cercosBorde : null;
  const hq = a?.horquillas && a.horquillas.diametro > 0 && a.horquillas.porM2 > 0 ? a.horquillas : null;
  const pantalla = !!a && !!p.armado.pantalla && (a.pantalla ?? p.armado.pantalla.automatica);
  if (!cb && !hq && !pantalla) return null;
  const muro = f.muros?.find((x) => x.id === p.pieza);
  const g = muro && datosDespieceMuro(f, p.pieza, undefined, undefined)?.geometria;
  if (!muro || !g) return null;
  const n = hq ? hq.porM2 * g.largo * g.alto : 0;
  const abrir = Math.max(1, Math.ceil(Math.sqrt(n / HORQUILLAS_MAXIMAS) - 1e-9));
  return {
    muro,
    g,
    rec: p.recubrimiento / 1000,
    bordes: cb || pantalla ? cercosDeBorde(g, cb?.separacion ?? 0).bordes : [],
    cercos: cb,
    horquillas: hq,
    paso: hq ? abrir / Math.sqrt(hq.porM2) : 0,
    abiertas: abrir > 1,
  };
}

/** El punto del muro a una estación s y a una distancia de su eje, a la izquierda. */
function enMuro(m: Muro): (s: number, n?: number) => Vec2 {
  return (s, n = 0) => {
    const { p, d } = puntoEnPolilinea(m.puntos, s);
    return [p[0] - n * d[1], p[1] + n * d[0]];
  };
}

/** Lo mismo en una banda (recta), con la dirección de su medio: en un quiebro, la de su propio lado. */
function enBanda(m: Muro, b: Borde): (s: number, n?: number) => Vec2 {
  const sm = (b.desde + b.hasta) / 2;
  const { p, d } = puntoEnPolilinea(m.puntos, sm);
  return (s, n = 0) => [p[0] + (s - sm) * d[0] - n * d[1], p[1] + (s - sm) * d[1] + n * d[0]];
}

/** Lo que se ha dibujado, para la leyenda y las notas. */
export interface UsadoMuros {
  cercos: boolean;
  faltan: boolean;
  horquillas: boolean;
  abiertas: boolean;
}
export const sinUsarMuros = (): UsadoMuros => ({ cercos: false, faltan: false, horquillas: false, abiertas: false });

export function leyendaArmadoMuros(u: UsadoMuros): EntradaLeyenda[] {
  return [
    ...(u.cercos ? [{ estilo: "armado-borde" as const, texto: "Cercos de borde de una pantalla" }] : []),
    ...(u.faltan ? [{ estilo: "armado-borde-falta" as const, texto: "Borde de una pantalla sin sus cercos" }] : []),
    ...(u.horquillas ? [{ estilo: "armado-horquilla" as const, texto: "Horquillas" }] : []),
  ];
}

export function notasArmadoMuros(u: UsadoMuros): string[] {
  return [
    ...(u.cercos ? ["Los cercos de borde, los del despiece: en los extremos de cada tramo recto de la pantalla, desde su arranque."] : []),
    ...(u.faltan ? ["En discontinua, los bordes de una pantalla frente al sismo que piden cercos y no los tienen."] : []),
    ...(u.horquillas ? [`El sitio de cada horquilla es indicativo: el dato es cuántas van por m²${u.abiertas ? " (en un muro grande se dibuja una de cada pocas)" : ""}.`] : []),
  ];
}

const anotarUso = (x: ArmadoMuroDibujado, u: UsadoMuros, bordes: number, horquillas: number) => {
  if (bordes) u[x.cercos ? "cercos" : "faltan"] = true;
  if (horquillas) u.horquillas = true;
  if (horquillas && x.abiertas) u.abiertas = true;
};

// ─── Planta ─────────────────────────────────────────────────────────────────────────────────────

/** El armado de un muro en la planta: el tramo de altura que llega a ella o, en la de su arranque, el que sale. */
export function plantaArmadoMuro(x: ArmadoMuroDibujado, planta: string, u: UsadoMuros): { primitivas: Primitiva[]; textos: Primitiva[] } {
  const P: Primitiva[] = [];
  const textos: Primitiva[] = [];
  const k = x.g.plantas.findIndex((p) => p.id === planta);
  if (k < 0 || x.g.plantas.length < 2) return { primitivas: P, textos };
  const [z0, z1] = k === 0 ? [x.g.plantas[0]!.z, x.g.plantas[1]!.z] : [x.g.plantas[k - 1]!.z, x.g.plantas[k]!.z];
  const en = enMuro(x.muro);
  const objeto = x.muro.id;
  const w = Math.max(x.g.espesor / 2 - x.rec, 0.01);
  let bordes = 0;
  for (const b of x.bordes) {
    if (b.alto <= z0 + 1e-6) continue;
    bordes++;
    // El cerco, a un recubrimiento del extremo; la banda sin cercos, entera
    const [s0, s1, n] = x.cercos ? [b.desde + x.rec, b.hasta - x.rec, w] : [b.desde, b.hasta, x.g.espesor / 2];
    const eb = enBanda(x.muro, b);
    const anillo = [eb(s0, -n), eb(s1, -n), eb(s1, n), eb(s0, n)];
    P.push({ tipo: "linea", puntos: [...anillo, anillo[0]!], estilo: x.cercos ? "armado-borde" : "armado-borde-falta", objeto });
    const sm = (b.desde + b.hasta) / 2;
    const { d } = puntoEnPolilinea(x.muro.puntos, sm);
    textos.push({ tipo: "texto", p: en(sm), texto: x.cercos ? `cØ${x.cercos.diametro}/${x.cercos.separacion}` : "faltan cercos", tamano: 10, ancla: "medio", dy: 17, giro: giroTexto(d), fondo: true, prioridad: x.cercos ? 32 : 42, largo: b.hasta - b.desde, objeto });
  }
  let nh = 0;
  if (x.horquillas) {
    // La fila más cercana a un metro sobre el suelo del tramo: ahí se cortan los huecos
    const corte = Math.min(z0 + 1, (z0 + z1) / 2);
    for (let s = x.paso / 2; s < x.g.largo; s += x.paso) {
      if (enHueco(x.g.huecos, s, corte)) continue;
      nh++;
      P.push({ tipo: "linea", puntos: [en(s, -w), en(s, w)], estilo: "armado-horquilla", objeto });
    }
    if (nh) {
      const { d } = puntoEnPolilinea(x.muro.puntos, x.g.largo / 2);
      textos.push({ tipo: "texto", p: en(x.g.largo / 2), texto: textoHorquillas(x.horquillas), tamano: 10, ancla: "medio", dy: 17, giro: giroTexto(d), fondo: true, prioridad: 31, objeto });
    }
  }
  anotarUso(x, u, bordes, nh);
  return { primitivas: P, textos };
}

// ─── Alzado ─────────────────────────────────────────────────────────────────────────────────────

/** Un tramo del muro visto en el plano: a lo largo (`u` de una estación) o cortado en `s` (de u0 a u1). */
export type TramoVisto = { s0: number; s1: number; u: (s: number) => number } | { s: number; u0: number; u1: number };

/** El armado de un muro en un tramo del alzado; `zb`, la cota de su base; `techo`, hasta dónde llega en una u. */
export function alzadoArmadoMuro(x: ArmadoMuroDibujado, t: TramoVisto, zb: number, u: UsadoMuros): Primitiva[] {
  const P: Primitiva[] = [];
  const objeto = x.muro.id;
  let bordes = 0;
  let nh = 0;
  const estilo = x.cercos ? ("armado-borde" as const) : ("armado-borde-falta" as const);
  if ("s" in t) {
    const inset = (Math.abs(t.u1 - t.u0) * x.rec) / x.g.espesor;
    const [a, b] = [Math.min(t.u0, t.u1) + inset, Math.max(t.u0, t.u1) - inset];
    for (const q of x.bordes) {
      if (t.s < q.desde - 1e-6 || t.s > q.hasta + 1e-6) continue;
      bordes++;
      if (x.cercos) for (const z of q.filas) P.push({ tipo: "linea", puntos: [[a, zb + z], [b, zb + z]], estilo, objeto });
      else P.push({ tipo: "linea", puntos: marco(t.u0, t.u1, zb, zb + q.alto), estilo, objeto });
      // (un muro cerrado o dos bandas que se tocan: una basta)
      break;
    }
    if (x.horquillas)
      for (let z = x.paso / 2; z < x.g.alto; z += x.paso) {
        if (enHueco(x.g.huecos, t.s, z)) continue;
        nh++;
        P.push({ tipo: "linea", puntos: [[a, zb + z], [b, zb + z]], estilo: "armado-horquilla", objeto });
      }
  } else {
    for (const q of x.bordes) {
      if (q.desde < t.s0 - 1e-6 || q.hasta > t.s1 + 1e-6) continue;
      bordes++;
      P.push({ tipo: "linea", puntos: marco(t.u(q.desde), t.u(q.hasta), zb, zb + q.alto), estilo, objeto });
      const [a, b] = [t.u(q.desde + x.rec), t.u(q.hasta - x.rec)];
      for (const z of q.filas) P.push({ tipo: "linea", puntos: [[a, zb + z], [b, zb + z]], estilo, objeto });
    }
    if (x.horquillas)
      for (const [s, z] of posicionesHorquillas(x.g, x.paso)) {
        if (s < t.s0 || s > t.s1) continue;
        nh++;
        P.push({ tipo: "marca", p: [t.u(s), zb + z], forma: "circulo", radio: 1.4, estilo: "armado-horquilla", objeto });
      }
  }
  anotarUso(x, u, bordes, nh);
  return P;
}

const marco = (u0: number, u1: number, z0: number, z1: number): Vec2[] => [[u0, z0], [u1, z0], [u1, z1], [u0, z1], [u0, z0]];

// ─── 3D ─────────────────────────────────────────────────────────────────────────────────────────

/** El armado de los muros en el 3D: líneas sin objeto (un clic elige el muro de detrás). `zBase`, la cota de la base de cada uno; `plantas`, las del modelo. */
export function armadoMuros3D(muros: readonly { x: ArmadoMuroDibujado; zBase: number }[], origen: [number, number, number], u: UsadoMuros, plantas: string[]): Diagramas3D | null {
  const L: number[] = [];
  const clase: number[] = [];
  const muro: number[] = [];
  const planta: number[] = [];
  for (const [k, { x, zBase }] of muros.entries()) {
    // La planta de un tramo de altura es la de su cabeza, como en el sólido
    const plantaDe = (z: number) => plantas.indexOf((x.g.plantas.slice(1).find((p) => z < p.z - 1e-6) ?? x.g.plantas[x.g.plantas.length - 1]!).id);
    const en = enMuro(x.muro);
    const w = x.g.espesor / 2 + SOBRE_CARA;
    const linea = (c: number, ps: [Vec2, number][]) => {
      for (let i = 1; i < ps.length; i++) {
        const [[p, zp], [q, zq]] = [ps[i - 1]!, ps[i]!];
        L.push(p[0] - origen[0], p[1] - origen[1], zBase + zp - origen[2], q[0] - origen[0], q[1] - origen[1], zBase + zq - origen[2]);
        clase.push(c);
        muro.push(k);
        planta.push(Math.max(plantaDe(Math.min(zp, zq)), 0));
      }
    };
    for (const b of x.bordes) {
      const eb = enBanda(x.muro, b);
      const c = x.cercos ? CLASE_CERCO : CLASE_FALTA;
      const [i, j] = [x.rec > 0 ? b.desde + x.rec : b.desde, b.hasta - x.rec];
      for (const z of b.filas) linea(c, [[eb(i, w), z], [eb(j, w), z], [eb(j, -w), z], [eb(i, -w), z], [eb(i, w), z]]);
      if (!x.cercos) for (const n of [w, -w]) linea(c, [[eb(b.desde, n), 0], [eb(b.hasta, n), 0], [eb(b.hasta, n), b.alto], [eb(b.desde, n), b.alto], [eb(b.desde, n), 0]]);
    }
    const hs = x.horquillas ? posicionesHorquillas(x.g, x.paso) : [];
    for (const [s, z] of hs) linea(CLASE_HORQUILLA, [[en(Math.min(s + GANCHO, x.g.largo), w), z], [en(s, w), z], [en(s, -w), z], [en(Math.min(s + GANCHO, x.g.largo), -w), z]]);
    anotarUso(x, u, x.bordes.length, hs.length);
  }
  if (!clase.length) return null;
  return {
    esfuerzo: "My",
    unidad: "",
    origen,
    escala: { m: 1, valor: 1 },
    positivo: new Float32Array(0),
    negativo: new Float32Array(0),
    lineas: Float32Array.from(L),
    signoLinea: new Uint8Array(clase.length),
    claseLinea: Uint8Array.from(clase),
    deMuros: { ids: muros.map((m) => m.x.muro.id), plantas, muro: Uint32Array.from(muro), planta: Uint16Array.from(planta) },
    extremos: [],
    piezas: [],
    ejes: new Float32Array(0),
    ejePieza: new Uint32Array(0),
    ejeS: new Float64Array(0),
    conjunto: { descripcion: "El armado del proyecto", n: 0 },
    leyenda: [],
    notas: [],
  };
}
