/**
 * La geometría de una escalera (fase ES, `docs/fem3d/escaleras.md`): su planta, que es la misma en todas las
 * plantas por las que pasa, y los volúmenes de cada una. La usan el cálculo (`escaleras.ts`), la herramienta
 * que la dibuja, las vistas y los planos, así que lo dibujado es lo calculado.
 *
 * Puro: sale sólo de sus datos y de las cotas de las plantas; no mira en qué apoya.
 */
import { cotasPlantas } from "./cotas.ts";
import type { Escalera, ModeloFisico, Vec2 } from "./fisico.ts";

/** Un tramo en planta: el medio de su primera tabica, hacia dónde sube (unitario), su largo y sus tabicas. */
export interface SubidaEscalera {
  origen: Vec2;
  d: Vec2;
  largo: number;
  tabicas: number;
}

export interface PlantaEscalera {
  /** Los contornos de los tramos y del rellano. */
  tramos: Vec2[][];
  rellano: Vec2[] | null;
  /** El borde del forjado del que arranca y el de aquel al que llega. */
  arranque: [Vec2, Vec2];
  llegada: [Vec2, Vec2];
  /** Lo que ocupa entera, con el ojo: el hueco que necesita en un forjado. */
  huella: Vec2[];
  subidas: SubidaEscalera[];
  /** Los largos de los tramos (sin la última huella, que es del rellano o del forjado), del rellano y del ojo, m. */
  R: [number, number];
  meseta: number;
  ojo: number;
  /** De los ejes de la escalera (u, según el primer tramo; v, hacia donde gira) a la planta. */
  G: (u: number, v: number) => Vec2;
}

/** La planta de una escalera con sus datos ya comprobados. */
export function plantaEscalera(e: Escalera): PlantaEscalera {
  const a = (e.direccion * Math.PI) / 180;
  const limpio = (x: number) => (Math.abs(x) < 1e-12 ? 0 : Math.abs(Math.abs(x) - 1) < 1e-12 ? Math.sign(x) : x);
  const [cos, sin] = [limpio(Math.cos(a)), limpio(Math.sin(a))];
  const sg = e.giro === "derecha" ? -1 : 1;
  const G = (u: number, v: number): Vec2 => [e.inicio[0] + u * cos - sg * v * sin, e.inicio[1] + u * sin + sg * v * cos];
  const rect = (u0: number, u1: number, v0: number, v1: number): Vec2[] => [G(u0, v0), G(u1, v0), G(u1, v1), G(u0, v1)];
  const b = e.ancho;
  const [n1, n2] = [e.tabicas[0]!, e.tabicas[1] ?? 0];
  const [R1, R2] = [(n1 - 1) * e.huella, n2 ? (n2 - 1) * e.huella : 0];
  const mes = n2 ? (e.forma === "L" ? b : (e.meseta ?? b)) : 0;
  const ojo = e.forma === "U" ? (e.ojo ?? 0) : 0;
  const v1 = b / 2;
  const [vFuera, vU] = [-v1, v1 + b + ojo];
  const d: Vec2 = [cos, sin];
  const n: Vec2 = [-sg * sin + 0, sg * cos + 0];
  const tramos: Vec2[][] = [rect(0, R1, vFuera, v1)];
  const subidas: SubidaEscalera[] = [{ origen: G(0, 0), d, largo: R1, tabicas: n1 }];
  let rellano: Vec2[] | null = null;
  let llegada: [Vec2, Vec2] = [G(R1, vFuera), G(R1, v1)];
  let huella = rect(0, R1, vFuera, v1);
  if (n2) {
    if (e.forma === "recta") {
      tramos.push(rect(R1 + mes, R1 + mes + R2, vFuera, v1));
      rellano = rect(R1, R1 + mes, vFuera, v1);
      llegada = [G(R1 + mes + R2, vFuera), G(R1 + mes + R2, v1)];
      subidas.push({ origen: G(R1 + mes, 0), d, largo: R2, tabicas: n2 });
      huella = rect(0, R1 + mes + R2, vFuera, v1);
    } else if (e.forma === "U") {
      tramos.push(rect(R1 - R2, R1, v1 + ojo, vU));
      rellano = rect(R1, R1 + mes, vFuera, vU);
      llegada = [G(R1 - R2, v1 + ojo), G(R1 - R2, vU)];
      subidas.push({ origen: G(R1, v1 + ojo + b / 2), d: [-cos + 0, -sin + 0], largo: R2, tabicas: n2 });
      huella = Math.abs(R1 - R2) < 1e-9 ? rect(0, R1 + mes, vFuera, vU) : [G(0, vFuera), G(R1 + mes, vFuera), G(R1 + mes, vU), G(R1 - R2, vU), ...(R1 > R2 ? [G(R1 - R2, v1 + ojo), G(0, v1 + ojo)] : [G(R1 - R2, v1), G(0, v1)])];
    } else {
      tramos.push(rect(R1, R1 + b, v1, v1 + R2));
      rellano = rect(R1, R1 + b, vFuera, v1);
      llegada = [G(R1, v1 + R2), G(R1 + b, v1 + R2)];
      subidas.push({ origen: G(R1 + b / 2, v1), d: n, largo: R2, tabicas: n2 });
      huella = [G(0, vFuera), G(R1 + b, vFuera), G(R1 + b, v1 + R2), G(R1, v1 + R2), G(R1, v1), G(0, v1)];
    }
  }
  // Antihoraria siempre
  if (huella.reduce((s, p, i) => { const q = huella[(i + 1) % huella.length]!; return s + p[0] * q[1] - q[0] * p[1]; }, 0) < 0) huella = [huella[0]!, ...huella.slice(1).reverse()];
  return { tramos, rellano, arranque: [G(0, vFuera), G(0, v1)], llegada, huella, subidas, R: [R1, R2], meseta: mes, ojo, G };
}

/** ¿Tiene la escalera los datos que hacen falta para dibujarla? (Los demás los mira el cálculo.) */
export function sePuedeDibujar(e: Escalera): boolean {
  const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
  return (
    !!e && typeof e === "object" && Array.isArray(e.inicio) && e.inicio.length === 2 && e.inicio.every(num) && num(e.direccion) && [e.ancho, e.huella, e.canto].every((x) => num(x) && x > 0) &&
    Array.isArray(e.tabicas) && e.tabicas.length >= 1 && e.tabicas.length <= 2 && e.tabicas.every((n) => Number.isInteger(n) && n >= 2 && n <= 60) && (e.forma === "recta" || ((e.forma === "L" || e.forma === "U") && e.tabicas.length === 2))
  );
}

/** Los forjados entre los que sube, de abajo arriba, con su cota; vacío si no se sabe. Los escalones de cubierta no cuentan. */
export function nivelesEscalera(m: Pick<ModeloFisico, "plantas">, e: Pick<Escalera, "desde" | "hasta">): { id: string; z: number }[] {
  const [i, j] = [m.plantas.findIndex((p) => p.id === e.desde), m.plantas.findIndex((p) => p.id === e.hasta)];
  if (i < 0 || j < 0 || j >= i) return [];
  const cotas = cotasPlantas(m.plantas);
  const r: { id: string; z: number }[] = [];
  for (let k = i; k >= j; k--) {
    if (k !== i && k !== j && m.plantas[k]!.tipo === "escalon") continue;
    const z = cotas[k];
    if (z === null || z === undefined) return [];
    r.push({ id: m.plantas[k]!.id, z });
  }
  return r;
}

/**
 * Un volumen de la escalera: el perfil (s, z) de un corte vertical por `origen` según `d`, igual en todo su
 * ancho (la mitad a cada lado). z, en la cota de la obra.
 */
export interface VolumenEscalera {
  que: "tramo" | "rellano" | "murete" | "viga";
  /** El forjado al que sube ese trozo. */
  planta: string;
  origen: Vec2;
  d: Vec2;
  ancho: number;
  perfil: Vec2[];
}

/** Los volúmenes de la escalera en todas sus plantas: los tramos con sus peldaños, los rellanos, y el murete y la viga en que apoyan. */
export function volumenesEscalera(m: Pick<ModeloFisico, "plantas" | "pilares">, e: Escalera): VolumenEscalera[] {
  if (!sePuedeDibujar(e)) return [];
  const p = plantaEscalera(e);
  const ns = nivelesEscalera(m, e);
  const r: VolumenEscalera[] = [];
  const nt = e.tabicas.reduce((a, b) => a + b, 0);
  const rectangulo = (s0: number, s1: number, z0: number, z1: number): Vec2[] => [[s0, z0], [s1, z0], [s1, z1], [s0, z1]];
  const apoyo = e.rellano;
  const murete = p.rellano && apoyo?.apoyo === "murete" && apoyo.espesor > 0 ? apoyo : null;
  const lineas = murete ? lineasRellano(e, p) : [];
  let base = murete ? (ns.find((x) => x.id === (murete.pie ?? e.desde))?.z ?? ns[0]?.z ?? 0) : 0;
  for (let k = 1; k < ns.length; k++) {
    const [abajo, arriba] = [ns[k - 1]!, ns[k]!];
    const t = (arriba.z - abajo.z) / nt;
    const g = e.canto * Math.hypot(1, t / e.huella);
    let z = abajo.z;
    p.subidas.forEach((x) => {
      const perfil: Vec2[] = [[0, z - g], [x.largo, z + (x.tabicas - 1) * t - g]];
      for (let i = x.tabicas - 1; i > 0; i--) perfil.push([i * e.huella, z + i * t], [(i - 1) * e.huella, z + i * t]);
      r.push({ que: "tramo", planta: arriba.id, origen: x.origen, d: x.d, ancho: e.ancho, perfil });
      z += x.tabicas * t;
    });
    if (!p.rellano) continue;
    const zr = abajo.z + e.tabicas[0]! * t;
    const d = p.subidas[0]!.d;
    const q = p.rellano;
    const medio: Vec2 = [(q[0]![0] + q[3]![0]) / 2, (q[0]![1] + q[3]![1]) / 2];
    r.push({ que: "rellano", planta: arriba.id, origen: medio, d, ancho: Math.hypot(q[3]![0] - q[0]![0], q[3]![1] - q[0]![1]), perfil: rectangulo(0, p.meseta, zr - e.canto, zr) });
    if (murete) {
      for (const [a, b] of lineas) {
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (zr - e.canto > base) r.push({ que: "murete", planta: arriba.id, origen: a, d: [(b[0] - a[0]) / L, (b[1] - a[1]) / L], ancho: murete.espesor, perfil: rectangulo(0, L, base, zr - e.canto) });
      }
      base = Math.max(base, zr - e.canto);
    } else if (apoyo?.apoyo === "viga") {
      const [A, B] = (apoyo.pilares ?? []).map((id) => m.pilares?.find((y) => y.id === id));
      if (A && B && apoyo.b > 0 && apoyo.h > 0) {
        const L = Math.hypot(B.x - A.x, B.y - A.y);
        if (L > 0) r.push({ que: "viga", planta: arriba.id, origen: [A.x, A.y], d: [(B.x - A.x) / L, (B.y - A.y) / L], ancho: apoyo.b, perfil: rectangulo(0, L, zr - apoyo.h, zr) });
      }
    }
  }
  return r;
}

/** Las líneas en planta en que apoya el rellano: el fondo (en una L, los dos lados de fuera), el quiebro o los lados. */
export function lineasRellano(e: Escalera, p: PlantaEscalera = plantaEscalera(e)): [Vec2, Vec2][] {
  if (!p.rellano || !e.rellano) return [];
  const { G, meseta } = p;
  const [R1] = p.R;
  const [v0, v1] = [-e.ancho / 2, e.forma === "U" ? 1.5 * e.ancho + p.ojo : e.ancho / 2];
  const en = e.rellano.en;
  if (e.forma === "L") return [[G(R1 + meseta, v0), G(R1 + meseta, v1)], [G(R1, v0), G(R1 + meseta, v0)]];
  if (en === "lados") return [[G(R1, v0), G(R1 + meseta, v0)], [G(R1, v1), G(R1 + meseta, v1)]];
  const u = en === "arranque" ? R1 : R1 + meseta;
  return [[G(u, v0), G(u, v1)]];
}
