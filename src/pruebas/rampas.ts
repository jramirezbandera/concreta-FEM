/**
 * Rampas de prueba (fase LI, tramo LI2: `docs/fem3d/losas-inclinadas.md` §9): una losa inclinada que
 * une dos plantas.
 */
import type { ModeloFisico, Vec2 } from "../compilador/fisico.ts";

export const GAMMA = 25;
/** Altura de planta, m. */
export const H = 3;
export const T_LOSA = 0.25;
/** La rampa: de x = X0 (abajo, en P0) a x = X1 (arriba, en P1), entre y = Y0 e y = Y1. */
export const [X0, X1, Y0, Y1] = [3, 9, 2, 6];

export interface OpcionesRampa {
  /** Pilares de 30 × 30 a los lados de la rampa, a media altura (x = 6): con el eje en su borde. */
  pilaresLado?: boolean;
  /** Los pilares de los lados acaban en P0 (no llegan a la rampa). */
  sinRampa?: boolean;
  /** Vigas de 30 × 50 en las dos plantas, por el lado en que acaba la rampa. */
  vigas?: boolean;
  /** Sin la losa de la planta de abajo: la rampa arranca de un apoyo lineal dibujado en la planta de abajo. */
  sinLosaAbajo?: boolean;
  /** Giro en planta (grados) y traslación. */
  giro?: number;
  mover?: Vec2;
  diafragma?: "ninguno";
  /** Lo que el plano de la rampa baja de más bajo la planta de abajo en su arranque (error). */
  deMas?: number;
  /**
   * LI7: un pilar de 30 × 30 en el lado y = Y0 de la rampa, a `d` m de su lado alto, y, con `canto`, una
   * viga de 30 × canto en P1 por ese lado (el zuncho del hueco, que es de la planta).
   */
  pilarAlto?: { d: number; canto?: number };
}

/**
 * Dos plantas de 12 × 8 m sobre seis pilares, con una rampa de 6 × 4 m (el 50 %) de la de abajo a la de
 * arriba, que tiene su hueco justo encima.
 */
export function rampa(o: OpcionesRampa = {}): ModeloFisico {
  const a = ((o.giro ?? 0) * Math.PI) / 180;
  const [c, s] = [Math.round(Math.cos(a) * 1e12) / 1e12, Math.round(Math.sin(a) * 1e12) / 1e12];
  const [tx, ty] = o.mover ?? [0, 0];
  const T = ([x, y]: Vec2): Vec2 => [c * x - s * y + tx, s * x + c * y + ty];
  const R = (x0: number, x1: number, y0: number, y1: number): Vec2[] => ([[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as Vec2[]).map(T);
  const esquinas: Vec2[] = [[0, 0], [6, 0], [12, 0], [0, 8], [6, 8], [12, 8]];
  return {
    plantas: [
      { id: "P1", altura: null, ...(o.diafragma ? { diafragma: o.diafragma } : {}) },
      { id: "P0", altura: H, ...(o.diafragma ? { diafragma: o.diafragma } : {}) },
      { id: "C", altura: H },
    ],
    materiales: [{ id: "H", tipo: "hormigon", fck: 25 }],
    secciones: [
      { id: "p", material: "H", forma: "rectangular", b: 0.3, h: 0.3 },
      { id: "v", material: "H", forma: "rectangular", b: 0.3, h: 0.5 },
      ...(o.pilarAlto?.canto ? [{ id: "va", material: "H", forma: "rectangular" as const, b: 0.3, h: o.pilarAlto.canto }] : []),
    ],
    pilares: [
      ...esquinas.map((q, i) => ({ id: `E${i + 1}`, x: T(q)[0], y: T(q)[1], giro: o.giro ?? 0, desde: "C", hasta: "P1", seccion: "p" })),
      ...(o.pilaresLado ? ([[6, Y0], [6, Y1]] as Vec2[]).map((q, i) => ({ id: `PL${i + 1}`, x: T(q)[0], y: T(q)[1], giro: o.giro ?? 0, desde: "C", hasta: o.sinRampa ? "P0" : "P1", seccion: "p" })) : []),
      ...(o.pilarAlto ? [{ id: "PA", x: T([X1 - o.pilarAlto.d, Y0])[0], y: T([X1 - o.pilarAlto.d, Y0])[1], giro: o.giro ?? 0, desde: "C", hasta: "P1", seccion: "p" }] : []),
    ],
    ...(o.pilarAlto?.canto ? { vigas: [{ id: "VA", planta: "P1", puntos: [T([X0, Y0]), T([X1, Y0])], seccion: "va" }] } : {}),
    ...(o.vigas
      ? {
          vigas: [
            { id: "V1", planta: "P1", puntos: [T([X1, 0]), T([X1, 8])], seccion: "v" },
            { id: "V0", planta: "P0", puntos: [T([X0, 0]), T([X0, 8])], seccion: "v" },
          ],
        }
      : {}),
    losas: [
      { id: "L1", planta: "P1", material: "H", espesor: T_LOSA, eje1: o.giro ?? 0, contorno: R(0, 12, 0, 8), huecos: [R(X0, X1, Y0, Y1)] },
      ...(o.sinLosaAbajo ? [] : [{ id: "L0", planta: "P0", material: "H", espesor: T_LOSA, eje1: o.giro ?? 0, contorno: R(0, 12, 0, 8) }]),
      {
        id: "R",
        planta: "P1",
        material: "H",
        espesor: T_LOSA,
        eje1: o.giro ?? 0,
        contorno: R(X0, X1, Y0, Y1),
        plano: [
          { x: T([X1, 4])[0], y: T([X1, 4])[1] },
          { x: T([X0, 4])[0], y: T([X0, 4])[1], planta: "P0", ...(o.deMas ? { dz: -o.deMas } : {}) },
        ],
      },
    ],
    ...(o.sinLosaAbajo ? { apoyosLineales: [{ id: "AL", planta: "P0", puntos: [T([X0, Y0]), T([X0, Y1])], coartados: [true, true, true, false, false, false] as [boolean, boolean, boolean, boolean, boolean, boolean] }] } : {}),
    casos: [{ id: "G", pesoPropio: true }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }, { id: "Vx" }],
    cargas: [
      { tipo: "superficie", id: "q-R", caso: "Q", planta: "P1", losa: "R", q: [0, 0, -4] },
      { tipo: "superficie", id: "q-L1", caso: "Q", planta: "P1", losa: "L1", q: [0, 0, -2] },
      { tipo: "puntual", id: "vx", caso: "Vx", planta: "P1", x: T([0, 0])[0], y: T([0, 0])[1], F: [100 * c, 100 * s, 0] },
    ],
  };
}
