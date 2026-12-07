/**
 * Cubiertas inclinadas de prueba (fase LI, `docs/fem3d/losas-inclinadas.md`): las de la medida previa
 * (`validacion/li/medir.ts`), ya con el campo `plano`.
 */
import type { Losa, ModeloFisico, Vec2 } from "../compilador/fisico.ts";

export const L = 6;
export const e = 0.15;
const ejes = [0, L, 2 * L];
const pilares = ejes.flatMap((y, j) => ejes.map((x, i) => ({ id: `P${3 * j + i + 1}`, x, y })));
export const GAMMA = 25;

export interface OpcionesCubierta {
  /** Pendiente de los faldones (0: sin `plano`). */
  p?: number;
  vigas?: boolean;
  diafragma?: "ninguno";
  /** La cumbrera de B, más alta que la de A (los planos no casan). */
  escalon?: number;
  accionCM?: "G" | "Q";
  medida?: "real" | "proyeccion";
  /** Giro en planta (grados) y traslación. */
  giro?: number;
  mover?: Vec2;
  muro?: boolean;
}

/** Cubierta a dos aguas de 2 × 2 vanos de 6 m sobre nueve pilares, con la cumbrera en x = 6. */
export function cubierta(o: OpcionesCubierta = {}): ModeloFisico {
  const p = o.p ?? 0;
  const a = ((o.giro ?? 0) * Math.PI) / 180;
  const [c, s] = [Math.round(Math.cos(a) * 1e12) / 1e12, Math.round(Math.sin(a) * 1e12) / 1e12];
  const [tx, ty] = o.mover ?? [0, 0];
  const T = ([x, y]: Vec2): Vec2 => [c * x - s * y + tx, s * x + c * y + ty];
  const pt = (x: number, y: number, dz?: number) => ({ x: T([x, y])[0], y: T([x, y])[1], ...(dz ? { dz } : {}) });
  const losa = (id: string, x0: number, x1: number, plano: Losa["plano"]): Losa => ({
    id,
    planta: "N1",
    material: "H",
    espesor: 0.25,
    eje1: o.giro ?? 0,
    contorno: ([[x0, -e], [x1, -e], [x1, 2 * L + e], [x0, 2 * L + e]] as Vec2[]).map(T),
    ...(p ? { plano } : {}),
  });
  return {
    plantas: [
      { id: "N1", altura: null, ...(o.diafragma ? { diafragma: o.diafragma } : {}) },
      { id: "N0", altura: 3 },
    ],
    materiales: [{ id: "H", tipo: "hormigon", fck: 25 }],
    secciones: [
      { id: "p", material: "H", forma: "rectangular", b: 0.3, h: 0.3 },
      { id: "v", material: "H", forma: "rectangular", b: 0.3, h: 0.5 },
    ],
    pilares: pilares.map((q) => ({ id: q.id, x: T([q.x, q.y])[0], y: T([q.x, q.y])[1], giro: o.giro ?? 0, desde: "N0", hasta: "N1", seccion: "p" })),
    ...(o.vigas
      ? {
          vigas: [
            ...ejes.map((x, i) => ({ id: `VY${i}`, planta: "N1", puntos: [T([x, 0]), T([x, 2 * L])], seccion: "v" })),
            ...ejes.map((y, i) => ({ id: `VX${i}`, planta: "N1", puntos: [T([0, y]), T([2 * L, y])], seccion: "v" })),
          ],
        }
      : {}),
    ...(o.muro ? { muros: [{ id: "M", puntos: [T([0, 3]), T([2 * L, 3])], desde: "N0", hasta: "N1", espesor: 0.25, material: "H" }] } : {}),
    losas: [
      losa("A", -e, L, [pt(0, 0), pt(L, 0, p * L)]),
      // B, por tres puntos (el mismo tipo de plano que A, dado de la otra manera)
      losa("B", L, 2 * L + e, [pt(2 * L, 3), pt(L, 3, p * L + (o.escalon ?? 0)), pt(2 * L, 9)]),
    ],
    casos: [{ id: "G", pesoPropio: true }, { id: "CM", ...(o.accionCM ? { accion: { tipo: o.accionCM, ...(o.accionCM === "Q" ? { psi: "uso-A" as const } : {}) } } : {}) }, { id: "Vx" }],
    cargas: [
      ...["A", "B"].map((l) => ({ tipo: "superficie" as const, id: `cm-${l}`, caso: "CM", planta: "N1", losa: l, q: [0, 0, -1.5] as [number, number, number], ...(o.medida ? { medida: o.medida } : {}) })),
      { tipo: "puntual", id: "vx", caso: "Vx", planta: "N1", x: T([L, L])[0], y: T([L, L])[1], F: [100 * c, 100 * s, 0] },
    ],
  };
}

/**
 * LI3 (LI-f): la cubierta con el viento y el sismo del programa (Almería), de una planta o con un forjado
 * horizontal debajo (la cubierta pasa a ser N2 y el forjado, N1).
 */
export function cubiertaConAcciones(p: number, vigas = false, plantas = 1): ModeloFisico {
  let f = cubierta({ p, vigas, accionCM: "G" });
  if (plantas === 2) {
    // Un forjado horizontal debajo de la cubierta: N1 pasa a ser N2
    const r = (id: string) => (id === "N1" ? "N2" : id);
    f = {
      ...f,
      plantas: [{ id: "N2", altura: null }, { id: "N1", altura: 3 }, { id: "N0", altura: 3 }],
      pilares: f.pilares!.map((q) => ({ ...q, hasta: "N2" })),
      vigas: f.vigas?.flatMap((v) => [{ ...v, planta: "N2" }, { ...v, id: `${v.id}b` }]),
      losas: [...f.losas!.map((l) => ({ ...l, planta: "N2" })), { id: "F1", planta: "N1", material: "H", espesor: 0.25, contorno: [[-0.15, -0.15], [2 * L + 0.15, -0.15], [2 * L + 0.15, 2 * L + 0.15], [-0.15, 2 * L + 0.15]] }],
      cargas: [...f.cargas!.map((c) => ({ ...c, planta: r((c as { planta: string }).planta) })), { tipo: "superficie", id: "cm-F1", caso: "CM", planta: "N1", losa: "F1", q: [0, 0, -1.5] }],
    } as ModeloFisico;
  }
  return {
    ...f,
    casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }, { id: "CM", accion: { tipo: "G" } }],
    cargas: f.cargas!.filter((c) => c.caso === "CM"),
    acciones: { emplazamiento: { ine: "04013", altitud: 20 }, viento: { aspereza: "IV" }, sismo: { terreno: "II", mu: 2 } },
  } as ModeloFisico;
}

/**
 * Cubierta a cuatro aguas (una pirámide) de 12 × 12 m sobre los mismos nueve pilares: cuatro losas
 * triangulares que se cortan en las limatesas (las diagonales) y en la cima, sobre el pilar central.
 */
export function piramide(p = 0.3, vigas = false): ModeloFisico {
  const f = cubierta({ vigas });
  const [a, b, c]: Vec2[] = [[-e, -e], [2 * L + e, -e], [L, L]];
  const giros = [0, 1, 2, 3];
  const girar = (q: Vec2, n: number): Vec2 => {
    let [x, y] = [q[0] - L, q[1] - L];
    for (let i = 0; i < n; i++) [x, y] = [-y, x];
    return [x + L, y + L];
  };
  return {
    ...f,
    losas: giros.map((n) => {
      const [alero, cima] = [girar([L, 0], n), girar([L, L], n)];
      return {
        id: `F${n + 1}`,
        planta: "N1",
        material: "H",
        espesor: 0.25,
        contorno: [a!, b!, c!].map((q) => girar(q, n)),
        plano: [{ x: alero[0], y: alero[1] }, { x: cima[0], y: cima[1], dz: p * L }] as Losa["plano"],
      };
    }),
    cargas: [
      ...giros.map((n) => ({ tipo: "superficie" as const, id: `cm-${n + 1}`, caso: "CM", planta: "N1", losa: `F${n + 1}`, q: [0, 0, -1.5] as [number, number, number] })),
      f.cargas!.find((x) => x.tipo === "puntual")!,
    ],
  };
}

/** Intereje y peso propio de los paños de `cubiertaViguetas`. */
export const [INTEREJE, PP_PANO] = [0.75, 3.5];

/**
 * LI5 (LI-h): la cubierta a dos aguas con vigas, de viguetas: dos paños unidireccionales (25+5 a 75) en
 * lugar de las losas, de eje a eje de las vigas, con las viguetas según la pendiente (`direccion` 0) o
 * según la horizontal (90).
 */
export function cubiertaViguetas(o: OpcionesCubierta & { direccion?: number } = {}): ModeloFisico {
  const f = cubierta({ ...o, vigas: true });
  const { losas, ...resto } = f;
  const cuadro = (l: Losa, x0: number, x1: number): Vec2[] => {
    // El contorno de la losa, de eje a eje de las vigas (con el mismo giro y traslación)
    const [a, b, c, d] = l.contorno as [Vec2, Vec2, Vec2, Vec2];
    const en = (u: number, v: number): Vec2 => {
      const [fu, fv] = [(u - (x0 === 0 ? -e : L)) / (x1 === L ? L + e : L + e), (v + e) / (2 * L + 2 * e)];
      return [a[0] + fu * (b[0] - a[0]) + fv * (d[0] - a[0]), a[1] + fu * (b[1] - a[1]) + fv * (d[1] - a[1])];
    };
    void c;
    return [en(x0, 0), en(x1, 0), en(x1, 2 * L), en(x0, 2 * L)];
  };
  return {
    ...resto,
    secciones: [...f.secciones, { id: "T", material: "H", forma: "T", bf: INTEREJE, hf: 0.05, bw: 0.12, h: 0.3 }],
    panos: losas!.map((l, i) => ({ id: l.id, planta: "N1", contorno: cuadro(l, i * L, (i + 1) * L), direccion: (o.direccion ?? 0) + (o.giro ?? 0), intereje: INTEREJE, seccion: "T", pp: PP_PANO, ...(l.plano ? { plano: l.plano } : {}) })),
    cargas: f.cargas!.map((c) => (c.tipo === "superficie" ? (({ losa, ...x }) => ({ ...x, pano: losa }))(c as typeof c & { losa: string }) : c)),
  } as ModeloFisico;
}

/**
 * Lo que se mide de una cubierta de `cubierta()` para comparar mallas (criterio 8 de LI1): con G + CM, la
 * flecha máxima, el axil y el momento en la cabeza de los pilares de esquina (P1), de borde (P4) y central
 * (P5) y el mayor |My| de la viga de cumbrera (VY1) y de una de las que suben por el faldón (VX1), si las
 * hay; con Vx, el desplazamiento de la cabeza de P5.
 */
export function medidasCubierta(
  modelo: { barras?: readonly { id: string }[]; laminas?: readonly { nudos: readonly number[] }[] },
  mapeo: { barras: readonly { tipo: string; pieza: string }[]; nudosPilar: Record<string, number> },
  casos: readonly { u: Float64Array; esfuerzosBarras: Float64Array }[],
): Record<string, number> {
  const gcm = (v: (c: (typeof casos)[number]) => Float64Array, i: number) => v(casos[0]!)[i]! + v(casos[1]!)[i]!;
  const r: Record<string, number> = { flecha: 0 };
  for (const l of modelo.laminas ?? []) for (const n of l.nudos) r.flecha = Math.max(r.flecha!, -gcm((c) => c.u, 6 * n + 2));
  (modelo.barras ?? []).forEach((b, i) => {
    const eb = (k: number) => gcm((c) => c.esfuerzosBarras, 12 * i + k);
    const p = /^(P[145]):/.exec(b.id)?.[1];
    if (p) {
      r[`${p} N`] = eb(6);
      if (p !== "P5") r[`${p} M`] = Math.hypot(eb(10), eb(11));
      return;
    }
    const mb = mapeo.barras[i]!;
    if (mb.tipo === "viga" && (mb.pieza === "VY1" || mb.pieza === "VX1")) r[`${mb.pieza} My`] = Math.max(r[`${mb.pieza} My`] ?? 0, Math.abs(eb(4)), Math.abs(eb(10)));
  });
  r.deriva = casos[2]!.u[6 * mapeo.nudosPilar["P5@N1"]!]!;
  return r;
}
