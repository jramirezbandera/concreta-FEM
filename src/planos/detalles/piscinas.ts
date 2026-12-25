/** PL5: los detalles de los vasos de piscina (`docs/fem3d/planos.md` §21). Nunca salen solos. Puro. */
import type { Vec2 } from "../dibujo.ts";
import { cada, Lapiz, rect, type DetalleDibujado } from "./lapiz.ts";

/** Una banda de estanqueidad vista de canto, de a a b, con sus bulbos. */
function banda(l: Lapiz, a: Vec2, b: Vec2): void {
  l.linea("armadura", [a, b]);
  for (const p of [a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as Vec2, b]) l.P.push({ tipo: "circulo", capa: "armadura", c: p, r: 0.009 });
}

export function piscinaBase(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(15);
  const [T, W, A] = [0.25, 1.15, 1.05];
  l.terreno([[-0.05, A], [-0.05, -0.1], [W, -0.1]]);
  l.limpieza(-0.05, -0.1, W, 0);
  l.corte([[0, 0], [W, 0], [W, T], [T, T], [T, A], [0, A]], [1, 4]);
  l.junta([0, T + 0.06], [T, T + 0.06]);
  banda(l, [T / 2, T - 0.06], [T / 2, T + 0.18]);
  // Las de fuera doblan por fuera; las de dentro cruzan el nudo rectas
  l.barra([[0.035, A], [0.035, 0.035], [W, 0.035]]);
  l.barra([[T - 0.035, A], [T - 0.035, 0.055], [0.62, 0.055]]);
  l.barra([[W, T - 0.035], [0.055, T - 0.035], [0.055, 0.07]]);
  for (const x of [0.05, T - 0.05]) l.puntos(cada(0.42, A - 0.1, 0.18).map((y): Vec2 => [x, y]), 10);
  l.fila([0.4, 0.052], [W - 0.1, 0.052], 5, 10);
  l.fila([0.4, T - 0.052], [W - 0.1, T - 0.052], 5, 10);
  // La media caña y la impermeabilización
  l.P.push({ tipo: "relleno", capa: "rayado", anillos: [[[T, T], [T + 0.06, T], [T, T + 0.06]]] });
  l.linea("reparto", [[T + 0.012, A], [T + 0.012, T + 0.065], [T + 0.065, T + 0.012], [W, T + 0.012]]);
  l.nota("der", "Impermeabilización y revestimiento", [T + 0.012, 0.85]);
  l.nota("der", "Media caña de mortero en todo el perímetro", [T + 0.025, T + 0.025]);
  l.nota("der", "Las de arriba de la solera cruzan hasta la cara de fuera", [0.75, T - 0.035]);
  l.nota("izq", "Junta de hormigonado, por encima de la solera", [0.02, T + 0.06]);
  l.nota("izq", "Banda de estanqueidad en la junta", [T / 2, T + 0.13]);
  l.nota("izq", "Drenaje del trasdós, si puede llegar agua", [-0.05, 0.75]);
  l.nota("izq", "Hormigón de limpieza", [0.04, -0.05]);
  return l.dibujo(id, titulo, ["El vaso se calcula lleno y sin tierras, y vacío con ellas. Si hay agua en el terreno, también que no flote al vaciarlo.", "Hormigón de baja permeabilidad y fisuras limitadas; el arranque del muro se hormigona a la vez que la solera."]);
}

export function piscinaCoronacion(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(10);
  const T = 0.25;
  l.corte([[0, -0.6], [T, -0.6], [T, 0], [0, 0]], [0]);
  for (const s of [0.035, T - 0.035]) l.barra([[s, -0.6], [s, -0.04], [T - s + (s < T / 2 ? -0.03 : 0.03), -0.04]]);
  l.puntos([[0.055, -0.06], [T - 0.055, -0.06], [0.055, -0.24], [T - 0.055, -0.24], [0.055, -0.42], [T - 0.055, -0.42]], 10);
  // El andén
  l.corte([[-0.62, -0.1], [-0.02, -0.1], [-0.02, 0.0], [-0.62, 0.0]], [3]);
  l.barra([[-0.62, -0.05], [-0.05, -0.05]], true);
  l.P.push({ tipo: "relleno", capa: "simbolos", anillos: [rect(-0.02, -0.03, 0, 0)] });
  l.terreno([[-0.62, -0.1], [-0.02, -0.1]]);
  // La piedra de coronación, que vuela sobre el agua, y su goterón
  l.linea("huecos", rect(-0.005, 0, T + 0.04, 0.02), true);
  l.linea("forjados", [[0, 0.02], [T + 0.045, 0.02], [T + 0.045, 0.06], [0, 0.06]], true);
  l.linea("reparto", [[T + 0.01, -0.6], [T + 0.01, -0.01], [0.06, 0.012]]);
  l.linea("simbolos", [[T + 0.02, -0.17], [0.62, -0.17]]);
  l.linea("simbolos", [[T + 0.06, -0.19], [0.5, -0.19]]);
  l.linea("simbolos", [[T + 0.1, -0.21], [0.42, -0.21]]);
  l.nota("der", "Pieza de coronación, antideslizante", [T + 0.02, 0.04]);
  l.nota("der", "La impermeabilización sube y remata bajo la pieza", [T + 0.01, -0.06]);
  l.nota("der", "Nivel del agua", [0.55, -0.17]);
  l.nota("izq", "Junta sellada entre el andén y el vaso", [-0.01, -0.015]);
  l.nota("izq", "Andén, con pendiente hacia fuera", [-0.45, -0.02]);
  l.nota("izq", "Zuncho de coronación: las verticales cierran con patilla", [0.035, -0.2]);
  return l.dibujo(id, titulo, ["El andén se apoya en un relleno que asienta: va separado del vaso. Si apoya en él, se calcula como losa sobre el muro.", "Las piezas metálicas, a la red equipotencial."]);
}

export function piscinaPaso(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(10);
  const [T, r] = [0.25, 0.045];
  l.corte([[0, r + 0.001], [T, r + 0.001], [T, 0.42], [0, 0.42]], [2]);
  l.corte([[0, -0.32], [T, -0.32], [T, -r - 0.001], [0, -r - 0.001]], [0]);
  // El pasamuros con su collarín
  for (const s of [-1, 1]) l.linea("forjados", [[-0.16, s * r], [T + 0.03, s * r]]);
  l.rotura([-0.16, -r], [-0.16, r]);
  l.acero(rect(T / 2 - 0.006, r, T / 2 + 0.006, r + 0.05));
  l.acero(rect(T / 2 - 0.006, -r - 0.05, T / 2 + 0.006, -r));
  // La brida, contra la cara del agua
  l.linea("forjados", rect(T, r, T + 0.03, r + 0.045), true);
  l.linea("forjados", rect(T, -r - 0.045, T + 0.03, -r), true);
  for (const x of [0.035, T - 0.035]) {
    l.barra([[x, 0.42], [x, r + 0.035]]);
    l.barra([[x, -0.32], [x, -r - 0.035]]);
    l.puntos([[x + (x < T / 2 ? 0.014 : -0.014), r + 0.1], [x + (x < T / 2 ? 0.014 : -0.014), r + 0.135], [x + (x < T / 2 ? 0.014 : -0.014), -r - 0.1], [x + (x < T / 2 ? 0.014 : -0.014), -r - 0.135]], 12);
  }
  l.linea("reparto", [[T + 0.01, 0.42], [T + 0.01, r + 0.05]]);
  l.linea("reparto", [[T + 0.01, -0.32], [T + 0.01, -r - 0.05]]);
  l.nota("izq", "Pasamuros, colocado antes de hormigonar", [-0.1, r]);
  l.nota("izq", "Collarín en el centro del muro: corta el paso del agua", [T / 2, r + 0.035]);
  l.nota("izq", "Barras a los lados: reponen las que se cortan", [0.049, r + 0.135]);
  l.nota("der", "Impermeabilización, apretada en la brida", [T + 0.01, 0.3]);
  l.nota("der", "Brida del fabricante", [T + 0.03, -r - 0.02]);
  return l.dibujo(id, titulo, ["Lo mismo para impulsiones, skimmers, focos y sumideros. Nunca se perfora después: si hace falta, el tubo se recibe con un mortero expansivo y una junta hidrófila."]);
}
