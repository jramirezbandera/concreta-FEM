/**
 * La geometría de una escalera (fase ES, `docs/fem3d/escaleras.md`): lo que sube a cada planta, con sus peldaños y
 * entre qué cotas (`pisosEscalera`), su planta y sus volúmenes. La usan el cálculo (`escaleras.ts`), la herramienta
 * que la dibuja, las vistas y los planos, así que lo dibujado es lo calculado.
 *
 * Puro: sale de sus datos y de las cotas de los forjados; no mira en qué apoya.
 */
import { cotasPlantas } from "./cotas.ts";
import type { Escalera, ModeloFisico, Vec2 } from "./fisico.ts";
import { inclinacionFisico, type InclinacionFisico } from "./inclinacion.ts";
import { distanciaABorde, puntoEnRegion } from "./poligonos.ts";

/** Un tramo en planta: el medio de su primera tabica, hacia dónde sube (unitario), su largo y sus tabicas. */
export interface SubidaEscalera {
  origen: Vec2;
  d: Vec2;
  largo: number;
  tabicas: number;
}

export interface PlantaEscalera {
  /** Los contornos de los tramos y de los rellanos, de abajo arriba. */
  tramos: Vec2[][];
  rellanos: Vec2[][];
  /** El borde del forjado del que arranca y el de aquel al que llega. */
  arranque: [Vec2, Vec2];
  llegada: [Vec2, Vec2];
  /** Lo que ocupa entera, con el ojo: el hueco que necesita en un forjado. */
  huella: Vec2[];
  subidas: SubidaEscalera[];
  /** Los largos de los tramos (sin la última huella, que es del rellano o del forjado), del rellano y del ojo (en C, el del tramo de en medio), m. */
  R: number[];
  meseta: number;
  ojo: number;
  /** De los ejes de la escalera (u, según el primer tramo; v, hacia donde gira) a la planta. */
  G: (u: number, v: number) => Vec2;
}

/** Si cada rellano gira en una esquina, cuadrado y sujeto por sus dos bordes de fuera: en L y en C. */
export const enEsquina = (forma: Escalera["forma"]): boolean => forma === "L" || forma === "C";

/** Lo que mide un rellano en el sentido del primer tramo, m; 0 sin rellano. */
export const largoRellano = (e: Pick<Escalera, "tabicas" | "forma" | "meseta" | "ancho">): number => (e.tabicas.length < 2 ? 0 : enEsquina(e.forma) ? e.ancho : (e.meseta ?? e.ancho));

/** La planta de una escalera con sus datos ya comprobados. Con `pisos`, la de cada uno: `escaleraDelPiso`. */
export function plantaEscalera(e: Escalera): PlantaEscalera {
  const a = (e.direccion * Math.PI) / 180;
  const limpio = (x: number) => (Math.abs(x) < 1e-12 ? 0 : Math.abs(Math.abs(x) - 1) < 1e-12 ? Math.sign(x) : x);
  const [cos, sin] = [limpio(Math.cos(a)), limpio(Math.sin(a))];
  const sg = e.giro === "derecha" ? -1 : 1;
  const G = (u: number, v: number): Vec2 => [e.inicio[0] + u * cos - sg * v * sin, e.inicio[1] + u * sin + sg * v * cos];
  const rect = (u0: number, u1: number, v0: number, v1: number): Vec2[] => [G(u0, v0), G(u1, v0), G(u1, v1), G(u0, v1)];
  const b = e.ancho;
  const [n1, n2] = [e.tabicas[0]!, e.tabicas[1] ?? 0];
  const R = e.tabicas.map((n) => (n - 1) * e.huella);
  const [R1, R2] = [R[0]!, R[1] ?? 0];
  const mes = largoRellano(e);
  // Una en C es como una de ida y vuelta con el tramo de en medio en el ojo
  const ojo = e.forma === "U" ? (e.ojo ?? 0) : e.forma === "C" ? R2 : 0;
  const v1 = b / 2;
  const [vFuera, vU] = [-v1, v1 + b + ojo];
  const d: Vec2 = [cos, sin];
  const n: Vec2 = [-sg * sin + 0, sg * cos + 0];
  const tramos: Vec2[][] = [rect(0, R1, vFuera, v1)];
  const subidas: SubidaEscalera[] = [{ origen: G(0, 0), d, largo: R1, tabicas: n1 }];
  const rellanos: Vec2[][] = [];
  let llegada: [Vec2, Vec2] = [G(R1, vFuera), G(R1, v1)];
  let huella = rect(0, R1, vFuera, v1);
  if (n2) {
    if (e.forma === "recta") {
      tramos.push(rect(R1 + mes, R1 + mes + R2, vFuera, v1));
      rellanos.push(rect(R1, R1 + mes, vFuera, v1));
      llegada = [G(R1 + mes + R2, vFuera), G(R1 + mes + R2, v1)];
      subidas.push({ origen: G(R1 + mes, 0), d, largo: R2, tabicas: n2 });
      huella = rect(0, R1 + mes + R2, vFuera, v1);
    } else if (e.forma === "U" || e.forma === "C") {
      const Rv = R[R.length - 1]!;
      if (e.forma === "U") rellanos.push(rect(R1, R1 + mes, vFuera, vU));
      else {
        tramos.push(rect(R1, R1 + b, v1, v1 + ojo));
        subidas.push({ origen: G(R1 + b / 2, v1), d: n, largo: R2, tabicas: n2 });
        rellanos.push(rect(R1, R1 + b, vFuera, v1), rect(R1, R1 + b, v1 + ojo, vU));
      }
      tramos.push(rect(R1 - Rv, R1, v1 + ojo, vU));
      llegada = [G(R1 - Rv, v1 + ojo), G(R1 - Rv, vU)];
      subidas.push({ origen: G(R1, v1 + ojo + b / 2), d: [-cos + 0, -sin + 0], largo: Rv, tabicas: e.tabicas[e.tabicas.length - 1]! });
      // En una C, el ojo entero queda abierto (ahí va el ascensor), y no más allá
      huella = Math.abs(R1 - Rv) < 1e-9 ? rect(0, R1 + mes, vFuera, vU) : [G(0, vFuera), G(R1 + mes, vFuera), G(R1 + mes, vU), G(R1 - Rv, vU), ...(R1 > Rv || e.forma === "C" ? [G(R1 - Rv, v1 + ojo), G(0, v1 + ojo)] : [G(R1 - Rv, v1), G(0, v1)])];
    } else {
      tramos.push(rect(R1, R1 + b, v1, v1 + R2));
      rellanos.push(rect(R1, R1 + b, vFuera, v1));
      llegada = [G(R1, v1 + R2), G(R1 + b, v1 + R2)];
      subidas.push({ origen: G(R1 + b / 2, v1), d: n, largo: R2, tabicas: n2 });
      huella = [G(0, vFuera), G(R1 + b, vFuera), G(R1 + b, v1 + R2), G(R1, v1 + R2), G(R1, v1), G(0, v1)];
    }
  }
  // Antihoraria siempre
  if (huella.reduce((s, p, i) => { const q = huella[(i + 1) % huella.length]!; return s + p[0] * q[1] - q[0] * p[1]; }, 0) < 0) huella = [huella[0]!, ...huella.slice(1).reverse()];
  return { tramos, rellanos, arranque: [G(0, vFuera), G(0, v1)], llegada, huella, subidas, R, meseta: mes, ojo, G };
}

/** Los tramos que puede tener cada forma. */
export const TRAMOS: Readonly<Record<Escalera["forma"], readonly number[]>> = { recta: [1, 2], L: [2], U: [2], C: [3] };

/** Unas tabicas repartidas en uno, dos o tres tramos: los de los extremos, iguales si se puede. */
export function enTramos(n: number, tramos: number): number[] {
  if (tramos === 1) return [n];
  const a = Math.max(2, tramos === 3 ? Math.round(n / 3) : Math.ceil(n / 2));
  return tramos === 3 ? [a, Math.max(2, n - 2 * a), a] : [a, Math.max(2, n - a)];
}

/** Las tabicas de una escalera que pasa a otra forma: las mismas si valen, o repartidas en sus tramos. */
export function tabicasEnForma(tabicas: readonly number[], forma: Escalera["forma"]): number[] {
  const ns = TRAMOS[forma];
  return ns.includes(tabicas.length) ? [...tabicas] : enTramos(tabicas.reduce((a, b) => a + b, 0), ns[ns.length - 1]!);
}

/** ¿Tiene la escalera los datos que hacen falta para dibujarla? (Los demás los mira el cálculo.) */
export function sePuedeDibujar(e: Escalera): boolean {
  const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
  return (
    !!e && typeof e === "object" && Array.isArray(e.inicio) && e.inicio.length === 2 && e.inicio.every(num) && num(e.direccion) && [e.ancho, e.huella, e.canto].every((x) => num(x) && x > 0) &&
    Array.isArray(e.tabicas) && (TRAMOS[e.forma] ?? []).includes(e.tabicas.length) && e.tabicas.every((n) => Number.isInteger(n) && n >= 2 && n <= 60) &&
    (e.pisos === undefined || (Array.isArray(e.pisos) && e.pisos.every((x) => Array.isArray(x?.tabicas) && x.tabicas.length === e.tabicas.length && x.tabicas.every((n: number) => Number.isInteger(n) && n >= 2 && n <= 60))))
  );
}

/** La escalera de la subida a una planta: con sus peldaños y su rellano. Sin `pisos`, la misma. */
export function escaleraDelPiso(e: Escalera, arriba: string): Escalera {
  if (!e.pisos?.length) return e;
  const { pisos, ...resto } = e;
  const tabicas = pisos.find((x) => x.planta === arriba)?.tabicas ?? e.tabicas;
  if (tabicas.length < 2 || quietoElArranque(e)) return { ...resto, tabicas };
  const mayor = Math.max(e.tabicas[0]!, ...pisos.map((x) => x.tabicas[0]!));
  return { ...resto, tabicas, meseta: (e.meseta ?? e.ancho) + (mayor - tabicas[0]!) * e.huella };
}

/** Si lo que no se mueve entre plantas con distintos peldaños es el arranque, y no el fondo del rellano. */
export const quietoElArranque = (e: Pick<Escalera, "forma" | "rellano">): boolean => enEsquina(e.forma) || e.rellano?.en === "arranque" || e.rellano?.en === "lados";

/** Lo que sube de un forjado al siguiente: sus cotas en los bordes de los que arranca y a los que llega, y sus peldaños. */
export interface SubidaDePiso {
  abajo: string;
  arriba: string;
  z0: number;
  z1: number;
  e: Escalera;
  /** Los forjados inclinados en que arranca o llega: la cota en cada punta de su borde. */
  inclinados: { planta: string; llega: boolean; z: [number, number] }[];
}

type ConForjados = Pick<ModeloFisico, "plantas"> & Partial<Pick<ModeloFisico, "losas" | "panos">>;

/**
 * Lo que sube en cada planta, de abajo arriba; vacío si no se sabe. La cota de cada borde es la de la cara de arriba del
 * forjado que hay en él (con su desnivel o su pendiente); sin forjado, la de su planta.
 */
export function pisosEscalera(m: ConForjados, e: Escalera): SubidaDePiso[] {
  const ns = nivelesEscalera(m, e);
  const forjados = [...(m.losas ?? []), ...(m.panos ?? [])];
  const especial = forjados.some((l) => l.plano !== undefined || (l.desnivel ?? 0) !== 0);
  const inc = especial ? inclinacionFisico(m as ModeloFisico) : null;
  return ns.slice(1).map((arriba, i): SubidaDePiso => {
    const abajo = ns[i]!;
    const x = escaleraDelPiso(e, arriba.id);
    const r: SubidaDePiso = { abajo: abajo.id, arriba: arriba.id, z0: abajo.z, z1: arriba.z, e: x, inclinados: [] };
    if (!inc) return r;
    const p = plantaEscalera(x);
    const [d0, d1] = [p.subidas[0]!.d, p.subidas[p.subidas.length - 1]!.d];
    const [a, b] = [cotaBorde(forjados, inc, abajo.id, p.arranque, [-d0[0], -d0[1]]), cotaBorde(forjados, inc, arriba.id, p.llegada, d1)];
    for (const [c, llega, planta] of [[a, false, abajo.id], [b, true, arriba.id]] as const) {
      if (!c) continue;
      r[llega ? "z1" : "z0"] = (c.z[0] + c.z[1]) / 2;
      if (c.inclinado) r.inclinados.push({ planta, llega, z: c.z });
    }
    return r;
  });
}

/** La cota del forjado en las puntas de un borde de la escalera; `fuera`, hacia donde sigue el forjado. Null si no hay ninguno. */
function cotaBorde(forjados: readonly NonNullable<ConForjados["losas" | "panos"]>[number][], inc: InclinacionFisico, planta: string, [a, b]: readonly [Vec2, Vec2], fuera: Vec2): { z: [number, number]; inclinado: boolean } | null {
  const suyos = forjados.filter((l) => l.planta === planta && !inc.esRampa(l.id));
  const medio: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  // El que sigue detrás del borde; si no, el que acaba en él; y más allá, por si el hueco va por el eje de un muro
  for (const s of [0.1, 0, 0.25, 0.4]) {
    const q: Vec2 = [medio[0] + s * fuera[0], medio[1] + s * fuera[1]];
    const l = suyos.find((x) => puntoEnRegion(q, { contorno: x.contorno as Vec2[], huecos: (x.huecos ?? []) as Vec2[][] }) || (s === 0 && [x.contorno, ...(x.huecos ?? [])].some((an) => distanciaABorde(q, an as Vec2[]) <= 0.05)));
    const [za, zb] = l ? [inc.cotaLosa(l.id, a[0], a[1]), inc.cotaLosa(l.id, b[0], b[1])] : [null, null];
    if (l && za !== null && zb !== null) return { z: [za, zb], inclinado: inc.plano(l.id) !== undefined };
  }
  return null;
}

/** La escalera que se ve en una planta: la que llega a ella o, en la de arranque, la que sale. */
export function escaleraEnPlanta(m: Pick<ModeloFisico, "plantas">, e: Escalera, planta: string): Escalera {
  if (!e.pisos?.length) return e;
  const ns = nivelesEscalera(m, e);
  const k = Math.max(1, ns.findIndex((x) => x.id === planta));
  return ns[k] ? escaleraDelPiso(e, ns[k]!.id) : e;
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
export function volumenesEscalera(m: ConForjados & Pick<ModeloFisico, "pilares">, e0: Escalera): VolumenEscalera[] {
  if (!sePuedeDibujar(e0)) return [];
  const r: VolumenEscalera[] = [];
  const rectangulo = (s0: number, s1: number, z0: number, z1: number): Vec2[] => [[s0, z0], [s1, z0], [s1, z1], [s0, z1]];
  const apoyo = e0.rellano;
  const murete = e0.tabicas.length > 1 && apoyo?.apoyo === "murete" && apoyo.espesor > 0 ? apoyo : null;
  const pie = murete?.pie ? nivelesEscalera(m, { desde: murete.pie, hasta: e0.hasta })[0]?.z : undefined;
  /** Hasta dónde llega el murete de cada rellano. */
  const base: number[] = [];
  let pisoBajo: number | null = null;
  for (const { e, arriba: idArriba, z0, z1 } of pisosEscalera(m, e0)) {
    const [abajo, arriba] = [{ z: z0 }, { id: idArriba, z: z1 }];
    pisoBajo ??= z0;
    const p = plantaEscalera(e);
    const lineas = murete ? lineasPorRellano(e, p) : [];
    const t = (arriba.z - abajo.z) / e.tabicas.reduce((a, b) => a + b, 0);
    const g = e.canto * Math.hypot(1, t / e.huella);
    let z = abajo.z;
    p.subidas.forEach((x) => {
      const perfil: Vec2[] = [[0, z - g], [x.largo, z + (x.tabicas - 1) * t - g]];
      for (let i = x.tabicas - 1; i > 0; i--) perfil.push([i * e.huella, z + i * t], [(i - 1) * e.huella, z + i * t]);
      r.push({ que: "tramo", planta: arriba.id, origen: x.origen, d: x.d, ancho: e.ancho, perfil });
      z += x.tabicas * t;
    });
    let zr = abajo.z;
    p.rellanos.forEach((q, j) => {
      zr += e.tabicas[j]! * t;
      const d = p.subidas[0]!.d;
      const medio: Vec2 = [(q[0]![0] + q[3]![0]) / 2, (q[0]![1] + q[3]![1]) / 2];
      r.push({ que: "rellano", planta: arriba.id, origen: medio, d, ancho: Math.hypot(q[3]![0] - q[0]![0], q[3]![1] - q[0]![1]), perfil: rectangulo(0, p.meseta, zr - e.canto, zr) });
      if (!murete) return;
      const b0 = (base[j] ??= pie ?? pisoBajo!);
      for (const [a, b] of lineas[j]!) {
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (zr - e.canto > b0) r.push({ que: "murete", planta: arriba.id, origen: a, d: [(b[0] - a[0]) / L, (b[1] - a[1]) / L], ancho: murete.espesor, perfil: rectangulo(0, L, b0, zr - e.canto) });
      }
      base[j] = Math.max(b0, zr - e.canto);
    });
    if (!p.rellanos.length) continue;
    if (apoyo?.apoyo === "viga") {
      const [A, B] = (apoyo.pilares ?? []).map((id) => m.pilares?.find((y) => y.id === id));
      if (A && B && apoyo.b > 0 && apoyo.h > 0) {
        const L = Math.hypot(B.x - A.x, B.y - A.y);
        if (L > 0) r.push({ que: "viga", planta: arriba.id, origen: [A.x, A.y], d: [(B.x - A.x) / L, (B.y - A.y) / L], ancho: apoyo.b, perfil: rectangulo(0, L, zr - apoyo.h, zr) });
      }
    }
  }
  return r;
}

/** Las líneas en planta en que apoyan los rellanos: el fondo (en L y en C, los dos lados de fuera), el quiebro o los lados. */
export const lineasRellano = (e: Escalera, p: PlantaEscalera = plantaEscalera(e)): [Vec2, Vec2][] => lineasPorRellano(e, p).flat();

/** Las de cada rellano, de abajo arriba. */
export function lineasPorRellano(e: Escalera, p: PlantaEscalera = plantaEscalera(e)): [Vec2, Vec2][][] {
  if (!p.rellanos.length || !e.rellano) return [];
  const { G, meseta } = p;
  const R1 = p.R[0]!;
  const [v0, v1] = [-e.ancho / 2, e.forma === "U" ? 1.5 * e.ancho + p.ojo : e.ancho / 2];
  const en = e.rellano.en;
  if (enEsquina(e.forma)) {
    const [va, vb] = [e.ancho / 2 + p.ojo, 1.5 * e.ancho + p.ojo];
    return [[[G(R1 + meseta, v0), G(R1 + meseta, v1)], [G(R1, v0), G(R1 + meseta, v0)]], ...(e.forma === "C" ? [[[G(R1 + meseta, va), G(R1 + meseta, vb)], [G(R1, vb), G(R1 + meseta, vb)]] as [Vec2, Vec2][]] : [])];
  }
  if (en === "lados") return [[[G(R1, v0), G(R1 + meseta, v0)], [G(R1, v1), G(R1 + meseta, v1)]]];
  const u = en === "arranque" ? R1 : R1 + meseta;
  return [[[G(u, v0), G(u, v1)]]];
}
