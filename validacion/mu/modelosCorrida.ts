/**
 * Fase MU4 (docs/fem3d/muros.md §11): los modelos de prueba de la zapata corrida.
 *
 * - `muroSuelto`: un muro de 8 m sin nada encima, con una carga lineal vertical en su cabeza y otra
 *   horizontal (viento), de solución cerrada: por metro, N = q + γ·t·H; H = w; M = w·H.
 * - `medianera`: un muro de medianera (x = 0) con una losa maciza de 6 × 8 m que apoya en él y en
 *   tres pilares interiores (x = 6): la zapata del muro sólo vuela hacia dentro.
 */
import { compilar } from "../../src/compilador/compilar.ts";
import { Consultas } from "../../src/compilador/consultas.ts";
import type { ModeloFisico, OpcionesCompilacion } from "../../src/compilador/fisico.ts";
import type { ObraProyecto } from "../../src/agente/obra.ts";
import { calcular } from "../../src/motor/calcular.ts";

export const MURO_SUELTO = { L: 8, H: 3, t: 0.3, q: 100, w: 5, gamma: 25 };

const HA = { id: "HA-25", tipo: "hormigon" as const, fck: 25 };

export function muroSuelto(): ModeloFisico {
  const { L, H, t, q, w } = MURO_SUELTO;
  return {
    plantas: [
      { id: "P1", altura: null, diafragma: "ninguno" },
      { id: "P0", altura: H, diafragma: "ninguno" },
    ],
    materiales: [HA],
    secciones: [],
    muros: [{ id: "M", puntos: [[0, 0], [L, 0]], desde: "P0", hasta: "P1", espesor: t, material: "HA-25" }],
    casos: [
      { id: "G", pesoPropio: true, accion: { tipo: "G" } },
      { id: "W", accion: { tipo: "W", psi: "viento" } },
    ],
    cargas: [
      { tipo: "lineal", id: "q", caso: "G", planta: "P1", puntos: [[0, 0], [L, 0]], q: [0, 0, -q] },
      // Hacia la derecha del muro (de (0, 0) a (L, 0), la derecha es −y)
      { tipo: "lineal", id: "w", caso: "W", planta: "P1", puntos: [[0, 0], [L, 0]], q: [0, -w, 0] },
    ],
  } as ModeloFisico;
}

/** El muro suelto con un pilar de 30 × 30 en su eje, a media longitud, con una carga en su cabeza. */
export const PILAR_EN_MURO = { x: 4, P: 300, lado: 0.3 };

export function muroConPilar(): ModeloFisico {
  const f = muroSuelto();
  const { x, P, lado } = PILAR_EN_MURO;
  return {
    ...f,
    secciones: [{ id: "S30", material: "HA-25", forma: "rectangular", b: lado, h: lado }],
    pilares: [{ id: "PM", x, y: 0, desde: "P0", hasta: "P1", seccion: "S30" }],
    cargas: [...f.cargas!, { tipo: "puntual", id: "p", caso: "G", planta: "P1", x, y: 0, F: [0, 0, -P] }],
  } as ModeloFisico;
}

/** Un núcleo en U de 3 × 3 m y 9 m de alto, con una carga vertical en su cabeza y un viento según +y en la cabeza de su alma: sus alas, una a una, tiran de su zapata. */
export const NUCLEO_U = { L: 3, H: 9, t: 0.25, q: 60, w: 60 };

export function nucleoU(): ModeloFisico {
  const { L, H, t, q, w } = NUCLEO_U;
  const puntos: [number, number][] = [[0, 0], [L, 0], [L, L], [0, L]];
  return {
    plantas: [
      { id: "N1", altura: null, diafragma: "ninguno" },
      { id: "N0", altura: H, diafragma: "ninguno" },
    ],
    materiales: [HA],
    secciones: [],
    muros: [{ id: "U", puntos, desde: "N0", hasta: "N1", espesor: t, material: "HA-25" }],
    casos: [
      { id: "G", pesoPropio: true, accion: { tipo: "G" } },
      { id: "W", accion: { tipo: "W", psi: "viento" } },
    ],
    cargas: [
      { tipo: "lineal", id: "q", caso: "G", planta: "N1", puntos, q: [0, 0, -q] },
      { tipo: "lineal", id: "w", caso: "W", planta: "N1", puntos: [[L, 0], [L, L]], q: [0, w, 0] },
    ],
  } as ModeloFisico;
}

export const MEDIANERA = { L: 8, a: 6, H: 3, t: 0.3, e: 0.25, cm: 2, sc: 3 };

/** El muro, de (0, 0) a (0, L): su derecha es +x, el interior; la medianera, a su izquierda. */
export function medianera(): ModeloFisico {
  const { L, a, H, t, e, cm, sc } = MEDIANERA;
  return {
    plantas: [
      { id: "N1", altura: null },
      { id: "N0", altura: H },
    ],
    materiales: [HA],
    secciones: [{ id: "P40", material: "HA-25", forma: "rectangular", b: 0.4, h: 0.4 }],
    muros: [{ id: "M", puntos: [[0, 0], [0, L]], desde: "N0", hasta: "N1", espesor: t, material: "HA-25" }],
    pilares: [0, L / 2, L].map((y, i) => ({ id: `P${i + 1}`, x: a, y, desde: "N0", hasta: "N1", seccion: "P40" })),
    losas: [{ id: "L", planta: "N1", contorno: [[0, 0], [a, 0], [a, L], [0, L]], espesor: e, material: "HA-25" }],
    casos: [
      { id: "G", pesoPropio: true, accion: { tipo: "G" } },
      { id: "CM", accion: { tipo: "G" } },
      { id: "Q", accion: { tipo: "Q", psi: "uso-A" } },
    ],
    cargas: [
      { tipo: "superficie", id: "cm", caso: "CM", planta: "N1", q: [0, 0, -cm], losa: "L" },
      { tipo: "superficie", id: "sc", caso: "Q", planta: "N1", q: [0, 0, -sc], losa: "L" },
    ],
  } as ModeloFisico;
}

/**
 * La esquina de dos medianeras (§14): un muro en L por los linderos x = 0 e y = 0, de (0, L) a (0, 0) y a
 * (a, 0), con una losa maciza de a × L que apoya en él y en tres pilares interiores. Su derecha es el
 * vecino: la zapata vuela hacia dentro, y en la esquina los dos tramos se solapan.
 */
export function medianeraL(): ModeloFisico {
  const { L, a, t, e, cm, sc } = MEDIANERA;
  const f = medianera();
  return {
    ...f,
    muros: [{ id: "M", puntos: [[0, L], [0, 0], [a, 0]], desde: "N0", hasta: "N1", espesor: t, material: "HA-25" }],
    pilares: [[a, L], [a, L / 2], [a / 2, L]].map(([x, y], i) => ({ id: `P${i + 1}`, x, y, desde: "N0", hasta: "N1", seccion: "P40" })),
    losas: [{ id: "L", planta: "N1", contorno: [[0, 0], [a, 0], [a, L], [0, L]], espesor: e, material: "HA-25" }],
    cargas: [
      { tipo: "superficie", id: "cm", caso: "CM", planta: "N1", q: [0, 0, -cm], losa: "L" },
      { tipo: "superficie", id: "sc", caso: "Q", planta: "N1", q: [0, 0, -sc], losa: "L" },
    ],
  } as ModeloFisico;
}

/** §15: la medianera en L de `medianeraL`, dibujada como dos muros que se juntan en el vértice. */
export function medianeraDosMuros(): ModeloFisico {
  const { L, a, t } = MEDIANERA;
  const f = medianeraL();
  return {
    ...f,
    muros: [
      { id: "M1", puntos: [[0, L], [0, 0]], desde: "N0", hasta: "N1", espesor: t, material: "HA-25" },
      { id: "M2", puntos: [[0, 0], [a, 0]], desde: "N0", hasta: "N1", espesor: t, material: "HA-25" },
    ],
  } as ModeloFisico;
}

/** §15: la medianera de `medianera` (x = 0) con un muro interior que llega a ella en T a media luz, hasta la mitad del ancho. */
export function medianeraEnT(): ModeloFisico {
  const { L, a, t } = MEDIANERA;
  const f = medianera();
  return { ...f, muros: [...(f.muros ?? []), { id: "MT", puntos: [[0, L / 2], [a / 2, L / 2]], desde: "N0", hasta: "N1", espesor: t, material: "HA-25" }] } as ModeloFisico;
}

export const OBRA_CORRIDA: ObraProyecto = { terreno: { tensionAdmisible: 200, pesoEspecifico: 18, rozamiento: 0.5 }, materiales: { zapatas: "HA-25" } } as ObraProyecto;

export function consultasCorrida(f: ModeloFisico, op: OpcionesCompilacion = {}): Consultas {
  const c = compilar(f, op);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return new Consultas(f, c, r.casos, op, r.modal);
}
