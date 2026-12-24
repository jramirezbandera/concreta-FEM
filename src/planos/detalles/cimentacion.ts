/** PL5: los detalles de la cimentación (`docs/fem3d/planos.md` §15). Lo que no dicen las láminas de zapatas y encepados. Puro. */
import type { Vec2 } from "../dibujo.ts";
import { cada, Lapiz, rect, type DetalleDibujado } from "./lapiz.ts";

/** Un arranque de pilar cortado por arriba, con sus esperas desde `y0` y el solape hasta `y1`. */
function pilar(l: Lapiz, x: number, y0: number, cara: number, y1: number, m = 0.15, dentro = false): void {
  l.vista([[x - m, cara], [x + m, cara], [x + m, y1], [x - m, y1]], [2], [0]);
  l.junta([x - m, cara], [x + m, cara]);
  for (const s of [-1, 1]) l.barra([[x + (dentro ? s * (m - 0.05) + 0.19 : s * (m + 0.14)), y0 + (dentro && s < 0 ? 0.03 : 0)], [x + s * (m - 0.05), y0 + (dentro && s < 0 ? 0.03 : 0)], [x + s * (m - 0.05), y1]]);
  l.cercos("y", cada(cara + 0.07, y1 - 0.08, 0.11), x - m + 0.035, x + m - 0.035);
}
const parrilla = (l: Lapiz, x0: number, x1: number, y: number, n: number): void => {
  l.barra([[x0 + 0.06, y + 0.17], [x0 + 0.06, y + 0.06], [x1 - 0.06, y + 0.06], [x1 - 0.06, y + 0.17]]);
  l.fila([x0 + 0.13, y + 0.09], [x1 - 0.13, y + 0.09], n, 14);
};

export function centradora(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(40);
  const [H, v0, v1] = [0.6, 0.08, 0.58];
  // Zapata de medianera [0, 1.1], viga y zapata interior [2.7, 4.1]
  l.corte([[0, 0], [1.1, 0], [1.1, v0], [2.7, v0], [2.7, 0], [4.1, 0], [4.1, H], [0, H]]);
  l.limpieza(0, -0.1, 1.2, 0);
  l.limpieza(1.2, v0 - 0.1, 2.6, v0);
  l.limpieza(2.6, -0.1, 4.2, 0);
  l.linea("simbolos", [[0, -0.35], [0, 1.45]]);
  parrilla(l, 0, 1.1, 0, 5);
  parrilla(l, 2.7, 4.1, 0, 7);
  pilar(l, 0.15, 0.125, H, 1.25, 0.15, true);
  pilar(l, 3.4, 0.125, H, 1.25);
  // La de arriba es la que trabaja
  l.barra([[0.05, 0.2], [0.05, v1 - 0.03], [3.85, v1 - 0.03], [3.85, 0.3]]);
  l.barra([[0.35, v0 + 0.09], [3.4, v0 + 0.09]]);
  l.cercos("x", cada(0.42, 3.15, 0.13), v0 + 0.07, v1 - 0.01);
  l.nota("izq", "Medianería", [0, 1.35]);
  l.nota("izq", "Armadura superior con patilla en la cara de fuera", [0.05, 0.4]);
  l.nota("der", "La superior de la viga, entera de pilar a pilar", [3.7, v1 - 0.03]);
  l.nota("der", "Se ancla pasado el pilar interior", [3.85, 0.4]);
  l.nota("der", "Cercos en toda la viga, también en la zapata de medianera", [2.35, 0.3]);
  l.nota("der", "La inferior entra en las dos zapatas y se ancla", [3.2, v0 + 0.09]);
  l.nota("der", "Hormigón de limpieza, 10 cm", [4.15, -0.05]);
  return l.dibujo(id, titulo, ["La viga centradora trabaja con la cara de arriba en tracción: su armadura superior no se corta ni se solapa entre los dos pilares.", "La viga y las dos zapatas se hormigonan a la vez."]);
}

export function zapataAtado(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(30);
  const [v0, v1] = [0.2, 0.6];
  l.corte([[-1.35, v0], [-0.65, v0], [-0.65, 0], [0.65, 0], [0.65, v0], [1.35, v0], [1.35, v1], [-1.35, v1]], [5, 7]);
  l.limpieza(-0.75, -0.1, 0.75, 0);
  l.limpieza(-1.35, v0 - 0.1, -0.75, v0);
  l.limpieza(0.75, v0 - 0.1, 1.35, v0);
  parrilla(l, -0.65, 0.65, 0, 7);
  pilar(l, 0, 0.125, v1, 1.3);
  l.barra([[-1.35, v1 - 0.045], [1.35, v1 - 0.045]]);
  l.barra([[-1.35, v0 + 0.05], [1.35, v0 + 0.05]]);
  for (const s of [-1, 1]) l.cercos("x", cada(s * 0.6, s * 1.28, 0.16), v0 + 0.03, v1 - 0.025);
  l.nota("der", "Las barras de la viga de atado cruzan la zapata, o se solapan en ella", [0.9, v1 - 0.045], [0.9, v0 + 0.05]);
  l.nota("izq", "Los cercos de la viga, hasta dentro de la zapata", [-0.6, 0.4]);
  l.nota("izq", "Esperas del pilar, sobre la parrilla", [-0.1, 0.9]);
  l.nota("der", "Parrilla de la zapata", [0.5, 0.06]);
  return l.dibujo(id, titulo, ["La viga va enrasada por arriba con la zapata.", "Barras de Ø12 como mínimo en vigas de atado y centradoras (CE A19 §9.8.3)."]);
}

export function zapatasNivel(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(40);
  const Z = 0.95;
  l.corte([[0, 0], [1.2, 0], [1.2, 0.5], [0, 0.5]]);
  l.limpieza(-0.08, -0.1, 1.28, 0);
  l.corte([[2.5, Z], [3.7, Z], [3.7, Z + 0.5], [2.5, Z + 0.5]]);
  l.limpieza(2.42, Z - 0.1, 3.78, Z);
  for (const [x, y] of [[0.6, 0.5], [3.1, Z + 0.5]] as const) {
    l.vista([[x - 0.15, y], [x + 0.15, y], [x + 0.15, 2.05], [x - 0.15, 2.05]], [2], [0]);
  }
  l.linea("reparto", [[1.28, -0.1], [2.42, Z - 0.1]]);
  l.linea("simbolos", [[1.28, -0.1], [2.1, -0.1]]);
  const a = Math.atan2(Z, 2.42 - 1.28);
  l.linea("cotas", Array.from({ length: 13 }, (_, i): Vec2 => [1.28 + 0.5 * Math.cos((a * i) / 12), -0.1 + 0.5 * Math.sin((a * i) / 12)]));
  l.texto("α", [1.28 + 0.62 * Math.cos(a / 2), -0.1 + 0.62 * Math.sin(a / 2)]);
  l.nota("izq", "1º, la zapata más baja", [0.2, 0.25]);
  l.nota("der", "2º, la de arriba, con la excavación ya rellena y compactada", [3.5, Z + 0.25]);
  l.nota("der", "La recta entre las dos aristas no pasa del ángulo α", [2.0, -0.1 + Math.tan(a) * 0.72]);
  return l.dibujo(id, titulo, ["α lo fija el estudio geotécnico. Si la recta sale más empinada, se baja la zapata de arriba con un pozo de hormigón en masa."]);
}

export function losaArriostrante(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(30);
  const [s0, s1] = [0.55, 0.75];
  l.corte([[-1.3, s0], [-0.65, s0], [-0.65, 0], [0.65, 0], [0.65, s0], [1.3, s0], [1.3, s1], [-1.3, s1]], [5, 7]);
  l.limpieza(-0.75, -0.1, 0.75, 0);
  l.limpieza(-1.3, s0 - 0.1, -0.65, s0);
  l.limpieza(0.65, s0 - 0.1, 1.3, s0);
  parrilla(l, -0.65, 0.65, 0, 7);
  pilar(l, 0, 0.125, s1, 1.45);
  l.barra([[-1.3, s1 - 0.04], [1.3, s1 - 0.04]]);
  l.barra([[-1.3, s0 + 0.04], [1.3, s0 + 0.04]]);
  l.fila([-1.2, s1 - 0.062], [1.2, s1 - 0.062], 13, 10);
  l.fila([-1.2, s0 + 0.062], [1.2, s0 + 0.062], 13, 10);
  l.nota("der", "La losa pasa por encima de la zapata, con sus dos parrillas", [1.05, s1 - 0.04], [1.05, s0 + 0.04]);
  l.nota("der", "Hormigón de limpieza y lámina drenante, si la pide el geotécnico", [1.0, s0 - 0.05]);
  l.nota("izq", "Esperas del pilar, desde la parrilla de la zapata", [-0.1, 0.35]);
  l.nota("izq", "Parrilla de la zapata", [-0.45, 0.06]);
  return l.dibujo(id, titulo, ["La zapata y la losa se hormigonan a la vez, o con la junta rugosa y limpia en la cara de la zapata.", "La losa ata las zapatas en las dos direcciones y sustituye a las vigas de atado."]);
}

export function foso(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(40);
  // Losa del foso y sus dos muretes, con la solera o losa a los lados
  const [B, t, f, h] = [1.1, 0.25, 0.3, 1.35];
  l.corte([[-B - t, 0], [B + t, 0], [B + t, h - 0.2], [2.1, h - 0.2], [2.1, h], [B, h], [B, f], [-B, f], [-B, h], [-2.1, h], [-2.1, h - 0.2], [-B - t, h - 0.2]], [3, 9]);
  l.limpieza(-B - t - 0.1, -0.1, B + t + 0.1, 0);
  l.limpieza(B + t, h - 0.3, 2.1, h - 0.2);
  l.limpieza(-2.1, h - 0.3, -B - t, h - 0.2);
  for (const s of [-1, 1]) {
    const x = (d: number) => s * (B + d);
    // La vertical de cada cara, desde la losa del foso hasta la de arriba
    l.barra([[x(-0.3), 0.075], [x(0.2), 0.075], [x(0.2), h - 0.05], [x(0.75), h - 0.05]]);
    l.barra([[x(-0.3), 0.115], [x(0.045), 0.115], [x(0.045), h - 0.08], [x(0.5), h - 0.08]]);
    // La de abajo de la losa cruza el murete y dobla en la cara opuesta
    l.barra([[s * 2.1, h - 0.155], [x(0.1), h - 0.155], [x(0.1), h - 0.42]]);
    l.puntos(cada(0.4, 1.1, 0.23).flatMap((y): Vec2[] => [[x(0.175), y], [x(0.07), y]]), 10);
  }
  l.barra([[-B - 0.19, 0.045], [B + 0.19, 0.045]]);
  l.barra([[-B - 0.165, 0.1], [-B - 0.165, f - 0.045], [B + 0.165, f - 0.045], [B + 0.165, 0.1]]);
  l.fila([-0.95, f - 0.07], [0.95, f - 0.07], 9, 10);
  l.texto("Foso", [0, 0.85], { negrita: true });
  l.nota("der", "Las verticales doblan y se solapan con la losa de arriba", [B + 0.6, h - 0.05]);
  l.nota("der", "La inferior de la losa de arriba cruza el murete y dobla en la cara opuesta", [B + 0.5, h - 0.155]);
  l.nota("der", "Verticales y horizontales en las dos caras", [B + 0.2, 0.7]);
  l.nota("der", "Las barras de la losa del foso cruzan hasta la cara de fuera; las de arriba, con patilla", [B + 0.1, 0.045]);
  l.nota("izq", "Junta con cordón hidrófilo, si hay agua en el terreno", [-B - 0.12, f]);
  l.nota("izq", "Impermeabilización por fuera", [-B - t, 0.8]);
  return l.dibujo(id, titulo, ["Las medidas y la carga del foso, las del fabricante del ascensor.", "Las zapatas de al lado, a la cota del fondo del foso o con el criterio de las zapatas a distinto nivel."]);
}

export function micropilote(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(15);
  // Medio encepado cortado, con un micropilote
  l.corte([[-0.45, 0], [0.45, 0], [0.45, 0.7], [-0.45, 0.7]], [1]);
  l.limpieza(-0.5, -0.1, -0.09, 0);
  l.limpieza(0.09, -0.1, 0.45, 0);
  // La perforación con la lechada, el tubo y la placa
  l.linea("cimentacion", [[-0.09, -0.62], [-0.09, 0.02]]);
  l.linea("cimentacion", [[0.09, -0.62], [0.09, 0.02]]);
  l.rotura([-0.09, -0.62], [0.09, -0.62]);
  l.P.push({ tipo: "rayado", capa: "rayado", anillos: [rect(-0.09, -0.62, 0.09, 0.02)], angulo: 135, paso: 1.1 });
  for (const s of [-1, 1]) l.acero(rect(s * 0.0445, -0.62, s * 0.0545, 0.2));
  l.acero(rect(-0.11, 0.2, 0.11, 0.222));
  // El tirante apoya por encima de la cabeza del micropilote, a su lado
  l.barra([[-0.39, 0.38], [-0.39, 0.1], [0.45, 0.1]]);
  l.puntos([[-0.3, 0.125], [-0.2, 0.125], [0.2, 0.125], [0.3, 0.125]], 16);
  l.barra([[-0.39, 0.42], [-0.39, 0.65], [0.45, 0.65]]);
  l.fila([-0.3, 0.628], [0.4, 0.628], 5, 12);
  l.cercos("x", [-0.36, -0.16, 0.16, 0.36], 0.09, 0.66);
  l.nota("der", "Armadura superior", [0.3, 0.65]);
  l.nota("der", "Placa de cabeza soldada al tubo en todo su contorno", [0.11, 0.211]);
  l.nota("der", "Tirantes: pasan junto al tubo, bajo la placa", [0.35, 0.1]);
  l.nota("der", "Tubo de acero", [0.05, -0.35]);
  l.nota("izq", "Tirante doblado hacia arriba en la cara", [-0.39, 0.25]);
  l.nota("izq", "La lechada saneada entra en el encepado", [-0.07, 0.01]);
  l.nota("izq", "Perforación rellena de lechada", [-0.08, -0.45]);
  return l.dibujo(id, titulo, ["La cabeza se descabeza hasta la lechada sana y se limpia el tubo antes de soldar la placa.", "Tubo, placa y longitud, los del cuadro de micropilotes."]);
}
