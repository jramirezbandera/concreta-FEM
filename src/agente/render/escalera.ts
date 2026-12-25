/**
 * Las escaleras en planta y en el alzado (ES3, `docs/fem3d/escaleras.md` §12), con la geometría del cálculo
 * (`compilador/plantaEscalera.ts`).
 *
 * - **En planta,** en todas las plantas por las que pasa: los tramos con sus peldaños, el rellano, el murete o la
 *   viga en que apoya y la línea de subida, del arranque a la llegada.
 * - **En el alzado,** lo que el plano ve a su profundidad: los tramos según el plano, con sus peldaños; los que
 *   suben de frente, como un rectángulo. Lo que el plano corta, oscuro.
 */
import type { Escalera, ModeloFisico, Vec2 } from "../../compilador/fisico.ts";
import { escaleraEnPlanta, lineasRellano, pisosEscalera, plantaEscalera, sePuedeDibujar, volumenesEscalera, type VolumenEscalera } from "../../compilador/plantaEscalera.ts";
import { rotulo, type Estilo, type Primitiva } from "./escena.ts";

/** Las escaleras que se ven en una planta: las que arrancan en ella, la cruzan o llegan a ella. */
export function escalerasEnPlanta(f: Pick<ModeloFisico, "plantas" | "escaleras">, planta: string): Escalera[] {
  const i = (id: string) => f.plantas.findIndex((p) => p.id === id);
  const k = i(planta);
  return (f.escaleras ?? []).filter((e) => sePuedeDibujar(e) && i(e.hasta) >= 0 && k >= i(e.hasta) && k <= i(e.desde));
}

/** «18 × 16,7 / 28»: las tabicas de la que llega a la planta (en la de arranque, la que sale), su alto y la huella, cm. */
export function textoPeldanos(f: Pick<ModeloFisico, "plantas">, e: Escalera, planta: string): string {
  const ps = pisosEscalera(f, e);
  const p = ps.find((x) => x.arriba === planta) ?? ps[0];
  const n = (p?.e ?? e).tabicas.reduce((a, b) => a + b, 0);
  const cm = (x: number) => rotulo(Math.round(1000 * x) / 10, 3).replace(".", ",");
  return !p ? `${n} tabicas` : `${n} × ${cm((p.z1 - p.z0) / n)} / ${cm(e.huella)}`;
}

/** El medio del rellano o, sin él, el del tramo; en una en C, el del tramo de en medio. */
export function centroEscalera(e: Escalera): Vec2 {
  const p = plantaEscalera(e);
  const q = p.rellanos.length > 1 ? p.tramos[1]! : (p.rellanos[0] ?? p.tramos[0]!);
  return [q.reduce((s, x) => s + x[0], 0) / q.length, q.reduce((s, x) => s + x[1], 0) / q.length];
}

export interface OpcionesEscalera {
  estilo: (e: Estilo) => Estilo;
  rotulos: boolean;
}

export function primitivasEscalera(f: ModeloFisico, entera: Escalera, planta: string, o: OpcionesEscalera): Primitiva[] {
  const e = escaleraEnPlanta(f, entera, planta);
  const P: Primitiva[] = [];
  const objeto = e.id;
  const p = plantaEscalera(e);
  for (const a of [...p.tramos, ...p.rellanos]) P.push({ tipo: "poligono", anillos: [a], estilo: o.estilo("escalera"), objeto });
  const punto = (x: (typeof p.subidas)[number], s: number, v: number): Vec2 => [x.origen[0] + s * x.d[0] - v * x.d[1], x.origen[1] + s * x.d[1] + v * x.d[0]];
  for (const x of p.subidas) for (let i = 1; i < x.tabicas - 1; i++) P.push({ tipo: "linea", puntos: [punto(x, i * e.huella, -e.ancho / 2), punto(x, i * e.huella, e.ancho / 2)], estilo: o.estilo("escalera-peldano"), objeto });
  // En qué apoyan los rellanos
  const r = e.rellano;
  if (r?.apoyo === "murete" && r.espesor > 0) {
    const fabrica = f.materiales?.find((m) => m.id === r.material)?.tipo === "fabrica";
    for (const [a, b] of lineasRellano(e, p)) P.push({ tipo: "poligono", anillos: [banda(a, b, r.espesor)], estilo: o.estilo(fabrica ? "fabrica-llega" : "muro-llega"), objeto });
  } else if (r?.apoyo === "pies") {
    const pies = volumenesEscalera(f, entera).filter((v) => v.que === "pie");
    for (const v of pies) {
      // Los de una subida: los demás van encima
      if (v.planta !== pies[0]!.planta) continue;
      const w = v.ancho / 2;
      const en = (s: number, t: number): Vec2 => [v.origen[0] + s * v.d[0] - t * v.d[1], v.origen[1] + s * v.d[1] + t * v.d[0]];
      P.push({ tipo: "poligono", anillos: [[en(0, -w), en(v.ancho, -w), en(v.ancho, w), en(0, w)]], estilo: o.estilo("pilar-llega"), objeto });
    }
  } else if (r?.apoyo === "viga") {
    const [A, B] = (r.pilares ?? []).map((id) => f.pilares?.find((y) => y.id === id));
    if (A && B && r.b > 0) P.push({ tipo: "poligono", anillos: [banda([A.x, A.y], [B.x, B.y], r.b)], estilo: o.estilo("viga"), objeto });
  }
  // La línea de subida
  const camino: Vec2[] = [];
  p.subidas.forEach((x, i) => {
    const siguiente = p.subidas[i + 1];
    camino.push(punto(x, 0, 0), punto(x, siguiente && e.forma !== "recta" ? x.largo + p.meseta / 2 : x.largo, 0));
    // En una U, por el medio del rellano hasta el eje del otro tramo
    if (siguiente && e.forma === "U") camino.push([siguiente.origen[0] - (siguiente.d[0] * p.meseta) / 2, siguiente.origen[1] - (siguiente.d[1] * p.meseta) / 2]);
  });
  const fin = p.subidas[p.subidas.length - 1]!;
  // La punta, en metros: a cualquier zoom queda en su borde
  const F = camino[camino.length - 1]!;
  const a = 0.14;
  const ala = (k: number): Vec2 => [F[0] - 1.4 * a * fin.d[0] - k * a * fin.d[1], F[1] - 1.4 * a * fin.d[1] + k * a * fin.d[0]];
  P.push({ tipo: "linea", puntos: camino, estilo: o.estilo("escalera-subida"), objeto }, { tipo: "linea", puntos: [ala(0.6), F, ala(-0.6)], estilo: o.estilo("escalera-subida"), objeto });
  if (o.rotulos) {
    const [xs, ys] = [p.huella.map((q) => q[0]), p.huella.map((q) => q[1])];
    const largo = Math.max(...xs) - Math.min(...xs);
    const comun = { tipo: "texto", p: centroEscalera(e), prioridad: 55, clase: "id", ancla: "medio", fondo: true, objeto } as const;
    P.push({ ...comun, texto: e.nombre ?? e.id, tamano: 12, negrita: true }, { ...comun, texto: textoPeldanos(f, entera, planta), tamano: 11, dy: 14, prioridad: 40, largo: Math.max(largo, 0.6 * (Math.max(...ys) - Math.min(...ys))) });
  }
  return P;
}

function banda(a: Vec2, b: Vec2, ancho: number): Vec2[] {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const n: Vec2 = [(-(b[1] - a[1]) / L) * (ancho / 2), ((b[0] - a[0]) / L) * (ancho / 2)];
  return [[a[0] - n[0], a[1] - n[1]], [b[0] - n[0], b[1] - n[1]], [b[0] + n[0], b[1] + n[1]], [a[0] + n[0], a[1] + n[1]]];
}

/** Lo que el plano ve de una escalera: `u` y `w`, a lo largo y a través de él; `prof`, lo que ve a cada lado. */
export function alzadoEscalera(f: ModeloFisico, e: Escalera, u: (p: Vec2) => number, w: (p: Vec2) => number, prof: number): Primitiva[] {
  const detras: Primitiva[] = [];
  const cortado: Primitiva[] = [];
  const vs = volumenesEscalera(f, e);
  let rotuloEn: Vec2 | null = null;
  for (const v of vs) {
    const ss = v.perfil.map((q) => q[0]);
    const [s0, s1] = [Math.min(...ss), Math.max(...ss)];
    const esquinas = [s0, s1].flatMap((s) => [-v.ancho / 2, v.ancho / 2].map((t): Vec2 => [v.origen[0] + s * v.d[0] - t * v.d[1], v.origen[1] + s * v.d[1] + t * v.d[0]]));
    const ws = esquinas.map(w);
    const [w0, w1] = [Math.min(...ws), Math.max(...ws)];
    if (w0 > prof || w1 < -prof) continue;
    const u0 = u(v.origen);
    const du = u([v.origen[0] + v.d[0], v.origen[1] + v.d[1]]) - u0;
    const zs = v.perfil.map((q) => q[1]);
    const us = esquinas.map(u);
    // Según el plano (a menos de 5°), su perfil; si no, lo que ocupa
    const anillo: Vec2[] = Math.abs(du) > 0.996 ? v.perfil.map((q): Vec2 => [u0 + q[0] * du, q[1]]) : [[Math.min(...us), Math.min(...zs)], [Math.max(...us), Math.min(...zs)], [Math.max(...us), Math.max(...zs)], [Math.min(...us), Math.max(...zs)]];
    const corta = w0 < -1e-6 && w1 > 1e-6;
    (corta ? cortado : detras).push({ tipo: "poligono", anillos: [anillo], estilo: estiloAlzado(f, e, v, corta), objeto: e.id });
    if (!rotuloEn && (v.que === "tramo" || v.que === "zanca")) rotuloEn = [(Math.min(...us) + Math.max(...us)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2];
  }
  return [...detras, ...cortado, ...(rotuloEn ? [{ tipo: "texto", p: rotuloEn, texto: e.nombre ?? e.id, tamano: 11, ancla: "medio", fondo: true, prioridad: 40, clase: "id", objeto: e.id } as Primitiva] : [])];
}

function estiloAlzado(f: ModeloFisico, e: Escalera, v: VolumenEscalera, corta: boolean): Estilo {
  if (v.que === "murete") return f.materiales?.find((m) => m.id === (e.rellano as { material?: string }).material)?.tipo === "fabrica" ? "fabrica-alzado" : corta ? "seccion-cortada" : "muro-alzado";
  if (v.que === "viga") return corta ? "seccion-cortada" : "viga-alzado";
  return corta ? "escalera-cortada" : "escalera-alzado";
}
