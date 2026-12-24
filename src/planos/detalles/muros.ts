/** PL5: los detalles de los muros de hormigón (`docs/fem3d/planos.md` §15). Las esquinas, como las despieza `despieceMuros.ts`. Puro. */
import type { Vec2 } from "../dibujo.ts";
import { cada, Lapiz, type DetalleDibujado } from "./lapiz.ts";

export function esquina(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(20);
  l.corte([[0, 0], [0, -1.25], [0.3, -1.25], [0.3, -0.3], [1.25, -0.3], [1.25, 0]], [1, 4]);
  // Las de fuera, rectas, y su pieza en L
  l.barra([[1.25, -0.04], [0.1, -0.04]]);
  l.barra([[0.04, -1.25], [0.04, -0.1]]);
  l.barra([[0.85, -0.066], [0.066, -0.066], [0.066, -0.85]]);
  // Las de dentro cruzan y se anclan contra la cara de fuera
  l.barra([[1.25, -0.255], [0.1, -0.255], [0.1, -0.52]]);
  l.barra([[0.255, -1.25], [0.255, -0.1], [0.52, -0.1]]);
  const v = [0.42, 0.62, 0.82, 1.02, 1.18];
  l.puntos([...v.flatMap((x): Vec2[] => [[x, -0.09 + (x < 0.9 ? 0 : 0.026)], [x, -0.232], [0.09 - (x < 0.9 ? 0 : 0.026), -x], [0.232, -x]]), [0.09, -0.09], [0.232, -0.232], [0.232, -0.122], [0.122, -0.232]], 12);
  l.cota([0.1, 0], [0.85, 0], 6, "ls");
  l.cota([0, -0.85], [0, -0.1], 6, "ls");
  l.nota("der", "Pieza en L, con un solape a cada lado", [0.7, -0.066]);
  l.nota("der", "Horizontales de la cara de fuera, rectas", [1.1, -0.04]);
  l.nota("der", "Las de dentro cruzan hasta la cara de fuera y se anclan con patilla", [0.9, -0.255], [0.255, -0.75]);
  l.nota("der", "Verticales también en la esquina", [0.232, -0.232]);
  return l.dibujo(id, titulo, ["La barra de dentro no se dobla siguiendo el rincón: al traccionarse, lo haría saltar.", "ls: solape del cuadro de datos generales, en mala adherencia (barras horizontales)."]);
}

export function encuentroTe(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(20);
  l.corte([[-0.85, 0], [-0.85, -0.3], [-0.15, -0.3], [-0.15, -1.1], [0.15, -1.1], [0.15, -0.3], [0.85, -0.3], [0.85, 0]], [0, 3, 6]);
  l.barra([[-0.85, -0.04], [0.85, -0.04]]);
  l.barra([[-0.85, -0.258], [0.85, -0.258]]);
  l.barra([[-0.105, -1.1], [-0.105, -0.068], [-0.4, -0.068]]);
  l.barra([[0.105, -1.1], [0.105, -0.068], [0.4, -0.068]]);
  l.puntos([...[-0.75, -0.55, -0.25, 0.25, 0.55, 0.75].flatMap((x): Vec2[] => [[x, Math.abs(x) < 0.42 ? -0.09 : -0.064], [x, -0.234]]), [-0.08, -0.234], [0.08, -0.234], ...[-0.5, -0.7, -0.9].flatMap((y): Vec2[] => [[-0.081, y], [0.081, y]])], 12);
  l.nota("der", "Las del muro que pasa, corridas", [0.7, -0.04], [0.7, -0.258]);
  l.nota("der", "Las del muro que llega cruzan hasta la cara opuesta y se anclan con patilla", [0.105, -0.6]);
  l.nota("izq", "Una patilla a cada lado", [-0.3, -0.068]);
  l.nota("izq", "Verticales en el cruce", [-0.08, -0.234]);
  return l.dibujo(id, titulo, ["Si los dos muros no se hormigonan a la vez, las del que llega salen como esperas, con su solape, y la junta queda rugosa y limpia."]);
}

export function alzadoCimiento(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(25);
  l.corte([[-0.6, 0], [0.6, 0], [0.6, 0.5], [-0.6, 0.5]]);
  l.limpieza(-0.7, -0.1, 0.7, 0);
  l.corte([[-0.15, 0.5], [0.15, 0.5], [0.15, 1.65], [-0.15, 1.65]], [2], [0]);
  l.junta([-0.15, 0.5], [-0.035, 0.5]);
  l.junta([0.035, 0.5], [0.15, 0.5]);
  // La parrilla y las esperas
  l.barra([[-0.55, 0.17], [-0.55, 0.055], [0.55, 0.055], [0.55, 0.17]]);
  l.fila([-0.49, 0.078], [0.49, 0.078], 7, 12);
  for (const s of [-1, 1]) {
    // La patilla cruza por debajo del muro hacia el otro lado, una por encima de la otra
    const y = s > 0 ? 0.1 : 0.126;
    l.barra([[-s * 0.33, y], [s * 0.085, y], [s * 0.085, 1.12]]);
    l.barra([[s * 0.106, 0.52], [s * 0.106, 1.65]]);
    l.puntos(cada(0.62, 1.55, 0.19).map((y): Vec2 => [s * 0.066, y]), 10);
  }
  // El cordón, en el centro de la junta
  l.acero([[-0.035, 0.49], [0.035, 0.49], [0.035, 0.512], [-0.035, 0.512]]);
  l.cota([-0.15, 0.52], [-0.15, 1.12], 8, "ls");
  l.nota("der", "Verticales del muro", [0.106, 1.45]);
  l.nota("der", "Esperas: el mismo Ø y separación que las verticales", [0.085, 0.85]);
  l.nota("der", "Cordón hidrófilo en el centro de la junta, si hay agua en el terreno", [0.02, 0.501]);
  l.nota("der", "Hormigón de limpieza, 10 cm", [0.65, -0.05]);
  l.nota("izq", "Junta rugosa, limpia y humedecida", [-0.13, 0.5]);
  l.nota("izq", "Las esperas se apoyan en la parrilla y su patilla cruza al otro lado del muro", [-0.25, 0.1]);
  return l.dibujo(id, titulo, ["Si la zapata no tiene vuelo a un lado y la patilla cruzada no cabe, esa espera la lleva hacia el suyo.", "Con más de un cordón seguido, se solapan de lado, sin dejar hueco entre las puntas.", "ls: solape del cuadro de datos generales."]);
}
