/** PL5: los detalles de las estructuras de madera (`docs/fem3d/planos.md` §21). Las uniones no las calcula el programa. Puro. */
import type { Vec2 } from "../dibujo.ts";
import { Lapiz, rect, type DetalleDibujado } from "./lapiz.ts";

const SIN_UNION = "Los herrajes y los tornillos se dimensionan aparte: el programa no calcula las uniones.";

/** Una escuadría cortada: su contorno y un aspa. */
export function escuadria(l: Lapiz, x0: number, y0: number, x1: number, y1: number): void {
  l.linea("forjados", rect(x0, y0, x1, y1), true);
  l.linea("casetones", [[x0, y0], [x1, y1]]);
  l.linea("casetones", [[x0, y1], [x1, y0]]);
}
/** Una pieza a lo largo: su contorno y dos vetas. `rotos`: los lados por los que sigue. */
function pieza(l: Lapiz, a: readonly Vec2[], vetas: readonly [Vec2, Vec2][], rotos: readonly number[] = []): void {
  l.vista(a, rotos);
  for (const v of vetas) l.linea("casetones", v);
}
/** Fábrica cortada, con sus juntas. */
export function fabrica(l: Lapiz, x0: number, y0: number, x1: number, y1: number, rotos: readonly number[] = [], hilada = 0.06): void {
  l.P.push({ tipo: "rayado", capa: "rayado", anillos: [rect(x0, y0, x1, y1)], angulo: 135, paso: 1.3 });
  l.vista(rect(x0, y0, x1, y1), rotos);
  for (let y = y0 + hilada; y < y1 - 1e-6; y += hilada) l.linea("casetones", [[x0, y], [x1, y]]);
}

export function maderaMuro(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(10);
  const [E, g] = [0.24, 0.015];
  // El muro, con su mechinal
  fabrica(l, 0, -0.42, E, -0.03, [0]);
  fabrica(l, 0, 0.2 + g, E, 0.52, [2]);
  fabrica(l, 0, -0.03, 0.09, 0.2 + g, []);
  // La vigueta, separada por la testa, por los lados y por arriba
  pieza(l, [[0.09 + g + 0.005, 0], [0.8, 0], [0.8, 0.2], [0.09 + g + 0.005, 0.2]], [[[0.16, 0.07], [0.74, 0.07]], [[0.16, 0.14], [0.74, 0.14]]], [1]);
  l.P.push({ tipo: "relleno", capa: "simbolos", anillos: [rect(0.11, -0.012, E - 0.005, 0)] });
  l.P.push({ tipo: "rayado", capa: "rayado", anillos: [rect(0.09, -0.03, E, -0.012)], angulo: 0, paso: 0.6 });
  // El tablero
  l.linea("forjados", rect(E + 0.01, 0.2, 0.8, 0.222), true);
  l.cota([0.11, 0], [E, 0], -11, "apoyo");
  l.nota("der", "Vigueta", [0.6, 0.1]);
  l.nota("der", "Tablero, que no toca el muro", [0.7, 0.211]);
  l.nota("izq", "Holgura ventilada por la testa, por los lados y por arriba", [0.1, 0.11]);
  l.nota("izq", "Apoyo sobre un material que no pase la humedad", [0.13, -0.006]);
  l.nota("izq", "Mortero de nivelación", [0.12, -0.021]);
  return l.dibujo(id, titulo, ["Al menos 15 mm entre la madera y el muro, y el hueco comunicado con el aire (CTE DB SE-M §3). Nunca recibida con yeso o mortero alrededor.", "Una de cada pocas viguetas se ancla al muro con una pletina, para atarlo."]);
}

export function maderaEstribo(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(8);
  escuadria(l, 0, 0, 0.14, 0.26);
  pieza(l, [[0.143, 0.06], [0.62, 0.06], [0.62, 0.26], [0.143, 0.26]], [[[0.27, 0.13], [0.57, 0.13]], [[0.27, 0.2], [0.57, 0.2]]], [1]);
  // El estribo: cuelga de la cara de la viga y abraza la vigueta por debajo
  l.linea("armadura", [[0.1415, 0.25], [0.1415, 0.057], [0.225, 0.057]]);
  l.linea("armadura", [[0.225, 0.057], [0.225, 0.175], [0.1415, 0.2]]);
  for (const y of [0.09, 0.13, 0.17, 0.21, 0.24]) l.linea("forjados", [[0.1415, y], [0.09, y]]);
  for (const [x, y] of [[0.165, 0.09], [0.2, 0.09], [0.165, 0.135], [0.2, 0.135]] as const) l.P.push({ tipo: "circulo", capa: "forjados", c: [x, y], r: 0.004 });
  l.linea("forjados", rect(0, 0.26, 0.62, 0.282), true);
  l.nota("izq", "Viga", [0.03, 0.05]);
  l.nota("izq", "Tablero corrido, clavado a las dos", [0.05, 0.271]);
  l.nota("der", "Vigueta, a tope con la viga", [0.5, 0.165]);
  l.nota("der", "Estribo metálico, con todos sus clavos o tornillos", [0.225, 0.11]);
  l.nota("der", "La vigueta apoya en el fondo del estribo", [0.21, 0.058]);
  return l.dibujo(id, titulo, ["El estribo, del ancho de la vigueta y de al menos tres quintos de su canto, para que no gire.", SIN_UNION]);
}

export function maderaPie(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(12);
  l.corte([[-0.35, -0.4], [0.35, -0.4], [0.35, 0], [-0.35, 0]], [0, 1, 3]);
  // El herraje: placa, separador y una U
  l.acero(rect(-0.1, 0, 0.1, 0.01));
  l.acero(rect(-0.02, 0.01, 0.02, 0.15));
  l.acero(rect(-0.09, 0.15, 0.09, 0.16));
  // El pilar, ranurado para la pletina
  pieza(l, [[-0.08, 0.16], [0.08, 0.16], [0.08, 0.62], [-0.08, 0.62]], [[[-0.045, 0.2], [-0.045, 0.58]], [[0.045, 0.2], [0.045, 0.58]]], [2]);
  l.linea("pilaresDebajo", rect(-0.005, 0.16, 0.005, 0.38), true);
  for (const y of [0.21, 0.27, 0.33]) l.linea("armadura", [[-0.08, y], [0.08, y]]);
  for (const s of [-1, 1]) {
    l.barra([[s * 0.075, 0.03], [s * 0.075, -0.17]]);
    l.linea("forjados", rect(s * 0.075 - 0.012, 0.01, s * 0.075 + 0.012, 0.02), true);
  }
  l.linea("simbolos", [[-0.48, 0], [-0.35, 0]]);
  l.linea("simbolos", [[0.35, 0], [0.48, 0]]);
  l.cota([-0.1, 0], [-0.1, 0.16], 9, "separación");
  l.nota("der", "Pilar", [0.06, 0.52]);
  l.nota("der", "Pletina interior con pasadores", [0.075, 0.27]);
  l.nota("der", "Herraje que separa la madera del suelo", [0.02, 0.09]);
  l.nota("der", "Anclajes, según el cálculo de la unión", [0.075, -0.1]);
  l.nota("izq", "La testa apoya entera en la placa", [-0.07, 0.158]);
  return l.dibujo(id, titulo, ["Ningún pilar arranca en contacto con el suelo ni con el hormigón: por la testa sube el agua. La separación, mayor donde salpique la lluvia.", SIN_UNION]);
}

export function maderaCumbrera(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(12);
  const a = Math.PI / 6;
  const h = 0.16;
  // La hilera y los dos pares, a tope en el eje
  escuadria(l, -0.07, -0.26, 0.07, -0.02);
  for (const s of [-1, 1]) {
    const m = (q: Vec2): Vec2 => [s * q[0], q[1]];
    // El par, con su caja: apoya de plano en la hilera
    const y0 = -0.02 + 0.07 * Math.tan(a) - 0.03;
    const p = (x: number, d: number): Vec2 => m([x, y0 - x * Math.tan(a) + d / Math.cos(a)]);
    pieza(l, [m([0, -0.02]), m([0.07, -0.02]), p(0.07, 0), p(0.62, 0), p(0.62, h), p(0, h)], [[p(0.1, h / 3), p(0.56, h / 3)], [p(0.1, (2 * h) / 3), p(0.56, (2 * h) / 3)]], [3]);
    // El tornillo que lo cose a la hilera
    l.linea("armadura", [p(0.045, h), m([0.03, -0.14])]);
    // El tablero
    l.linea("forjados", [p(0.02, h + 0.004), p(0.62, h + 0.004), p(0.62, h + 0.024), p(0.02, h + 0.024)], true);
  }
  l.nota("der", "Tablero, que arriostra el faldón", [0.45, 0.085 - 0.45 * Math.tan(a) + 0.12]);
  l.nota("der", "Par", [0.52, 0.02 - 0.52 * Math.tan(a) + 0.07]);
  l.nota("izq", "Tornillo de cada par a la hilera", [-0.038, 0.0]);
  l.nota("izq", "Hilera", [-0.05, -0.22]);
  l.nota("der", "Caja del par sobre la hilera: apoyo horizontal", [0.05, -0.02]);
  return l.dibujo(id, titulo, ["Con la hilera apoyada en sus pilares, los pares no empujan. Sin ella, el empuje lo toma un nudillo o un tirante, y los pares se atan entre sí en la cumbrera.", SIN_UNION]);
}

export function maderaAlero(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(12);
  const a = Math.PI / 6;
  const h = 0.16;
  fabrica(l, 0, -0.55, 0.24, -0.12, [0]);
  // El zuncho y el durmiente
  l.corte(rect(0, -0.12, 0.24, 0.06), []);
  l.cerco(0.03, -0.09, 0.21, 0.03);
  l.puntos([[0.045, -0.075], [0.195, -0.075], [0.195, 0.015], [0.045, 0.015]], 12);
  l.P.push({ tipo: "relleno", capa: "simbolos", anillos: [rect(0.05, 0.06, 0.19, 0.066)] });
  escuadria(l, 0.05, 0.066, 0.19, 0.166);
  l.barra([[0.12, -0.07], [0.12, 0.19]]);
  // El par, con su caja en el durmiente: sube hacia la derecha
  const y = (x: number, d: number) => 0.166 - 0.045 + (x - 0.05) * Math.tan(a) + d / Math.cos(a);
  const caja: Vec2[] = [[-0.38, y(-0.38, 0)], [0.05, y(0.05, 0)], [0.05, 0.166], [0.05 + 0.045 / Math.tan(a), 0.166], [0.72, y(0.72, 0)], [0.72, y(0.72, h)], [-0.38, y(-0.38, h)]];
  pieza(l, caja, [[[-0.3, y(-0.3, h / 2)], [0.66, y(0.66, h / 2)]]], [4]);
  l.linea("armadura", [[0.12, y(0.12, h)], [0.12, 0.09]]);
  l.linea("forjados", [[-0.38, y(-0.38, h + 0.004)], [0.72, y(0.72, h + 0.004)], [0.72, y(0.72, h + 0.024)], [-0.38, y(-0.38, h + 0.024)]], true);
  l.nota("der", "Par", [0.6, y(0.6, 0.04)]);
  l.nota("der", "Caja del par: un cuarto de su canto como mucho", [0.11, 0.166]);
  l.nota("der", "Durmiente sobre una lámina, anclado al zuncho", [0.185, 0.1]);
  l.nota("der", "Zuncho de coronación", [0.235, -0.04]);
  l.nota("izq", "Tornillo del par al durmiente: también contra la succión del viento", [0.12, y(0.12, 0.11)]);
  l.nota("izq", "Muro", [0.03, -0.4]);
  return l.dibujo(id, titulo, ["El anclaje sujeta la cubierta cuando el viento tira de ella hacia arriba: que llegue hasta el zuncho, no sólo al durmiente.", SIN_UNION]);
}
