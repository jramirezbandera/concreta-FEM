/**
 * Fase MU5 en el editor: las zapatas corridas de los muros.
 *
 * Como la zapata aislada (`zapatas.ts`), no está en el modelo (MU-h): el cálculo sigue con la base del
 * muro empotrada y la zapata es un dato de `armado.zapatasCorridas`, por muro, fuera de la huella. Aquí
 * está lo que el editor necesita sin las comprobaciones:
 *
 * - su id de selección, `<muro>/ZK`;
 * - qué muros la pueden llevar sin compilar: los que llegan a la cimentación (`base` distinta de
 *   «ninguno» y que no arrancan en una losa de cimentación sin `base` escrita, LC-c);
 * - su contorno en planta desde el modelo dibujado, de una pieza y unida en los quiebros del muro (o la
 *   zapata común), con las reglas de las comprobaciones (`seccionCorrida`, `geometriaComun`): sin
 *   medidas, uno provisional;
 * - las operaciones: un `armado` con las zapatas corridas cambiadas, en un paso de deshacer.
 *
 * Puro: sin IO.
 */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import { losaCimentacionMuro } from "../compilador/cimentacion.ts";
import type { ModeloFisico, Muro, Vec2 } from "../compilador/fisico.ts";
import { erroresZapataCorrida, textoZapataCorrida, vuelosDeTramo, type ZapataCorrida } from "../comprobaciones/armadoCorridas.ts";
import type { CaraMuro } from "../comprobaciones/armadoMuros.ts";
import type { Operacion } from "./operaciones.ts";

export { textoZapataCorrida };
export type { ZapataCorrida };

/** El sufijo del id de selección de una zapata corrida. */
const SUFIJO = "/ZK";

/** El id de selección de la zapata corrida de un muro. */
export const idZapataCorrida = (muro: string): string => `${muro}${SUFIJO}`;

/** El muro de un id de selección de zapata corrida (si el muro existe y la lleva en el proyecto), o null. */
export function leerIdZapataCorrida(m: ModeloFisico, armado: ArmadoProyecto | undefined, id: string): string | null {
  if (!id.endsWith(SUFIJO)) return null;
  const w = id.slice(0, -SUFIJO.length);
  return armado?.zapatasCorridas?.[w] && (m.muros ?? []).some((x) => x.id === w) ? w : null;
}

/** El nombre de una zapata corrida en un texto: «la zapata corrida de M1». */
export const nombreZapataCorrida = (muro: string): string => `la zapata corrida de ${muro}`;

/** La tolerancia con la que un muro arranca en una losa de cimentación (ε_snap por defecto del compilador). */
const EPS = 0.05;

/** ¿Llega el muro a la cimentación? (lo que lleva zapata corrida, sin compilar) */
export function muroCimentado(m: ModeloFisico, w: Muro, eps = EPS): boolean {
  if (w.base === "ninguno") return false;
  return !(w.base === undefined && losaCimentacionMuro(m, w, eps));
}

/** Por qué un muro no lleva zapata corrida (null si la lleva). */
export function motivoSinCorrida(m: ModeloFisico, w: Muro, eps = EPS): string | null {
  if (w.base === "ninguno") return `${w.id} nace sobre otra pieza (su base es «ninguno»): no llega a la cimentación.`;
  if (w.base === undefined && losaCimentacionMuro(m, w, eps)) return `${w.id} arranca en una losa de cimentación: se apoya en ella.`;
  return null;
}

/** Los vuelos y el canto de una zapata corrida sin medidas, para verla en el dibujo (m). */
export const VUELO_PROVISIONAL = 0.3;
export const CANTO_PROVISIONAL = 0.5;

/** Un tramo del eje del muro: su primer punto, su dirección y su largo. */
interface TramoEje {
  A: Vec2;
  u: Vec2;
  largo: number;
}

function tramosEje(w: Pick<Muro, "puntos">): TramoEje[] {
  const r: TramoEje[] = [];
  for (let i = 0; i + 1 < w.puntos.length; i++) {
    const [A, B] = [w.puntos[i]!, w.puntos[i + 1]!];
    const largo = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (largo > 0) r.push({ A, u: [(B[0] - A[0]) / largo, (B[1] - A[1]) / largo], largo });
  }
  return r;
}

/**
 * La planta de una zapata corrida, de una pieza (m): se hormigona entera y en cada quiebro del muro los
 * tramos se unen, sin muescas ni solapes.
 *
 * - `anillos`: su contorno (el de fuera y, si el muro es cerrado, el de dentro): lo que se dibuja;
 * - `trozos`: el de cada tramo, a inglete con los de al lado (los bordes de cada lado, paralelos al eje,
 *   hasta que se cortan); con el mismo ancho, por la bisectriz;
 * - `cunas`: en un quiebro de más de 120°, el chaflán de fuera (los dos tramos acaban a escuadra por ese
 *   lado y la cuña los une).
 *
 * Los trozos y las cuñas cubren el contorno sin solaparse. Con la zapata común, el rectángulo.
 */
export interface PlantaCorrida {
  anillos: Vec2[][];
  trozos: Vec2[][];
  cunas: Vec2[][];
}

/** Por debajo de este seno, dos tramos seguidos van en línea (un escalón si cambia el ancho). */
const EN_LINEA = 1e-9;

/**
 * La planta de una zapata corrida bajo el eje `puntos` de un muro de espesor `espesor`, con los vuelos de
 * cada tramo ([izquierda, derecha], m; uno por tramo de largo no nulo, en su orden). La izquierda, según
 * el sentido de los puntos, como en las comprobaciones.
 */
export function plantaCorrida(puntos: readonly Vec2[], espesor: number, vuelos: readonly (readonly [number, number])[]): PlantaCorrida {
  const tr = tramosEje({ puntos: puntos as Vec2[] });
  const m = tr.length;
  if (!m) return { anillos: [], trozos: [], cunas: [] };
  const [p0, pz] = [puntos[0]!, puntos[puntos.length - 1]!];
  const cerrado = m > 2 && Math.hypot(pz[0] - p0[0], pz[1] - p0[1]) <= 1e-9;
  // Lado s: −1 la izquierda, +1 la derecha (n = (u_y, −u_x), la derecha del eje)
  const dist = (i: number, s: number) => espesor / 2 + (vuelos[i]?.[s < 0 ? 0 : 1] ?? 0);
  const desplazado = (i: number, s: number, Q: Vec2): Vec2 => {
    const [u, d] = [tr[i]!.u, s * dist(i, s)];
    return [Q[0] + d * u[1], Q[1] - d * u[0]];
  };
  const fin = (i: number): Vec2 => [tr[i]!.A[0] + tr[i]!.u[0] * tr[i]!.largo, tr[i]!.A[1] + tr[i]!.u[1] * tr[i]!.largo];
  // En cada junta (entre el tramo a y el c, en el punto V), por lado: dónde acaba a y dónde empieza c
  type Lado = { finA: Vec2; inicioC: Vec2 };
  const juntas = new Map<number, { izq: Lado; der: Lado; cuna?: Vec2[] }>();
  const junta = (a: number, c: number) => {
    const V = tr[c]!.A;
    const [ua, uc] = [tr[a]!.u, tr[c]!.u];
    const cr = ua[0] * uc[1] - ua[1] * uc[0];
    const pe = ua[0] * uc[0] + ua[1] * uc[1];
    const lado = (s: number): Lado & { bisel?: boolean } => {
      const [pa, pc] = [desplazado(a, s, V), desplazado(c, s, V)];
      if (Math.abs(cr) < EN_LINEA) return { finA: pa, inicioC: pc };
      // Fuera (lado convexo del quiebro) y a más de 120°: a escuadra, con la cuña
      if (s * cr > 0 && pe < -0.5) return { finA: pa, inicioC: pc, bisel: true };
      // El corte de las dos rectas: pa + t·ua = pc + r·uc
      const t = ((pc[0] - pa[0]) * uc[1] - (pc[1] - pa[1]) * uc[0]) / cr;
      const X: Vec2 = [pa[0] + t * ua[0], pa[1] + t * ua[1]];
      return { finA: X, inicioC: X };
    };
    const [izq, der] = [lado(-1), lado(1)];
    const bisel = izq.bisel ? izq : der.bisel ? der : null;
    const dentro = izq.bisel ? der : izq;
    juntas.set(c, { izq, der, ...(bisel ? { cuna: [bisel.finA, bisel.inicioC, dentro.finA] } : {}) });
  };
  for (let c = 1; c < m; c++) junta(c - 1, c);
  if (cerrado) junta(m - 1, 0);
  const igual = (p: Vec2, q: Vec2) => Math.abs(p[0] - q[0]) < 1e-12 && Math.abs(p[1] - q[1]) < 1e-12;
  const sinRepetidos = (ps: Vec2[]): Vec2[] => ps.filter((p, i) => !igual(p, ps[(i + ps.length - 1) % ps.length]!));
  // En el contorno, sin los puntos en medio de un lado recto (dos tramos en línea con el mismo vuelo)
  const sinAlineados = (ps: Vec2[]): Vec2[] =>
    ps.filter((p, i) => {
      const [a, c] = [ps[(i + ps.length - 1) % ps.length]!, ps[(i + 1) % ps.length]!];
      const cr = (p[0] - a[0]) * (c[1] - p[1]) - (p[1] - a[1]) * (c[0] - p[0]);
      return Math.abs(cr) > 1e-12 * Math.max(1, Math.hypot(c[0] - a[0], c[1] - a[1])) || (p[0] - a[0]) * (c[0] - p[0]) + (p[1] - a[1]) * (c[1] - p[1]) <= 0;
    });
  const inicio = (i: number, s: number): Vec2 => {
    const j = juntas.get(i);
    return j ? (s < 0 ? j.izq : j.der).inicioC : desplazado(i, s, tr[i]!.A);
  };
  const final = (i: number, s: number): Vec2 => {
    const j = juntas.get(cerrado ? (i + 1) % m : i + 1);
    return j ? (s < 0 ? j.izq : j.der).finA : desplazado(i, s, fin(i));
  };
  const trozos = tr.map((_, i) => sinRepetidos([inicio(i, -1), final(i, -1), final(i, 1), inicio(i, 1)]));
  const cunas = [...juntas.values()].flatMap((j) => (j.cuna ? [j.cuna] : []));
  // Cada lado, de punta a punta (o en anillo): los puntos de cada tramo seguidos
  const cadena = (s: number): Vec2[] => sinRepetidos(tr.flatMap((_, i) => [inicio(i, s), final(i, s)]));
  const [izq, der] = [cadena(-1), cadena(1)];
  if (!cerrado) return { anillos: [sinAlineados([...izq, ...der.reverse()])], trozos, cunas };
  // Cerrado: el de mayor área es el de fuera
  const area = (a: Vec2[]) => Math.abs(a.reduce((x, p, i) => x + p[0] * a[(i + 1) % a.length]![1] - a[(i + 1) % a.length]![0] * p[1], 0));
  return { anillos: (area(izq) >= area(der) ? [izq, der] : [der, izq]).map(sinAlineados), trozos, cunas };
}

/** El contorno de una zapata corrida en planta, de una pieza (`plantaCorrida`), o el de la zapata común (m). */
export interface ContornoCorrida extends PlantaCorrida {
  /** Es la zapata común a todo el muro (`anillos` y `trozos`, su rectángulo). */
  comun: boolean;
  /** Sin vuelos, canto o parrilla: lo dibujado es provisional. */
  provisional: boolean;
}

/**
 * El contorno de la zapata corrida del muro `w`: cada tramo con su ancho, a la izquierda y a la derecha
 * del eje (el lado izquierdo, según el sentido de sus puntos; el del lindero, sin vuelo), unidos en los
 * quiebros (`plantaCorrida`); con `comun`, el rectángulo envolvente de los muros en los ejes de su primer
 * tramo más el vuelo (`geometriaComun`).
 */
export function contornoCorrida(w: Muro, z: ZapataCorrida): ContornoCorrida {
  const tramos = tramosEje(w);
  const t = w.espesor;
  const provisional = z.h === undefined || !z.inferior;
  // La derecha del eje: n = (u_y, −u_x), como en las comprobaciones
  const P = (x: TramoEje, a: number, y: number): Vec2 => [x.A[0] + a * x.u[0] + y * x.u[1], x.A[1] + a * x.u[1] - y * x.u[0]];
  if (z.comun && tramos.length >= 3) {
    const t0 = tramos[0]!;
    let [a0, a1, b0, b1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const x of tramos)
      for (const Q of [x.A, [x.A[0] + x.u[0] * x.largo, x.A[1] + x.u[1] * x.largo] as Vec2]) {
        const [dx, dy] = [Q[0] - t0.A[0], Q[1] - t0.A[1]];
        const [a, b] = [dx * t0.u[0] + dy * t0.u[1], dx * t0.u[1] - dy * t0.u[0]];
        [a0, a1, b0, b1] = [Math.min(a0, a), Math.max(a1, a), Math.min(b0, b), Math.max(b1, b)];
      }
    const v = z.comun.vuelo ?? VUELO_PROVISIONAL;
    if (a1 - a0 > t && b1 - b0 > t) {
      const [Lu, Ln] = [a1 - a0 + t + 2 * v, b1 - b0 + t + 2 * v];
      const [ca, cb] = [(a0 + a1) / 2, (b0 + b1) / 2];
      const r = [P(t0, ca - Lu / 2, cb - Ln / 2), P(t0, ca + Lu / 2, cb - Ln / 2), P(t0, ca + Lu / 2, cb + Ln / 2), P(t0, ca - Lu / 2, cb + Ln / 2)];
      return { anillos: [r], trozos: [r], cunas: [], comun: true, provisional: provisional || z.comun.vuelo === undefined };
    }
  }
  let falta = provisional;
  const vuelos = tramos.map((_, i): [number, number] => {
    const v = vuelosDeTramo(z, i);
    if (v.izquierda === undefined || v.derecha === undefined) falta = true;
    return [v.izquierda ?? VUELO_PROVISIONAL, v.derecha ?? VUELO_PROVISIONAL];
  });
  return { ...plantaCorrida(w.puntos, t, vuelos), comun: false, provisional: falta };
}

/** La cara de un muro hacia la que cae un punto: la izquierda o la derecha de su eje, según el tramo más cercano. */
export function caraDeClic(w: Muro, q: Vec2): CaraMuro {
  let mejor = Infinity;
  let cara: CaraMuro = "izquierda";
  for (const x of tramosEje(w)) {
    const [dx, dy] = [q[0] - x.A[0], q[1] - x.A[1]];
    const a = Math.max(0, Math.min(x.largo, dx * x.u[0] + dy * x.u[1]));
    const y = dx * x.u[1] - dy * x.u[0];
    const d = Math.hypot(dx - a * x.u[0], dy - a * x.u[1]);
    if (d < mejor) [mejor, cara] = [d, y > 0 ? "derecha" : "izquierda"];
  }
  return cara;
}

/** El armado con las zapatas corridas cambiadas (null: se quita), como una operación (un paso de deshacer). */
export function operacionCorridas(armado: ArmadoProyecto | undefined, cambios: Readonly<Record<string, ZapataCorrida | null>>): Operacion {
  const zapatasCorridas: Record<string, ZapataCorrida> = { ...armado?.zapatasCorridas };
  for (const [muro, z] of Object.entries(cambios))
    if (z) zapatasCorridas[muro] = z;
    else delete zapatasCorridas[muro];
  const { zapatasCorridas: _z, ...resto } = armado ?? {};
  const nuevo: ArmadoProyecto = { ...resto, ...(Object.keys(zapatasCorridas).length ? { zapatasCorridas } : {}) };
  return { op: "armado", armado: Object.keys(nuevo).length ? nuevo : null };
}

/** Una zapata corrida con un cambio, si sigue valiendo. */
export function corridaCambiada(z: ZapataCorrida, cambio: Partial<ZapataCorrida>): { ok: true; zapata: ZapataCorrida } | { ok: false; mensaje: string } {
  const r: ZapataCorrida = { ...z, ...cambio };
  for (const k of Object.keys(r) as (keyof ZapataCorrida)[]) if (r[k] === undefined) delete r[k];
  const e = erroresZapataCorrida(r);
  return e.length ? { ok: false, mensaje: e.join("; ") } : { ok: true, zapata: r };
}
