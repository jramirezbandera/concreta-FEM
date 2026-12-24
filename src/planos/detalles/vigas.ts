/** PL5: los detalles de las vigas (`docs/fem3d/planos.md` §15). Lo que no dicen las láminas de pórticos. Puro. */
import type { Vec2 } from "../dibujo.ts";
import { cada, Lapiz, rect, type DetalleDibujado } from "./lapiz.ts";

function desnivel(id: string, titulo: string, arriba: boolean): DetalleDibujado {
  const l = new Lapiz(25);
  const [A, B] = [0.6, 0.45];
  // Se dibuja con el escalón arriba y, si es abajo, dado la vuelta
  const v = (q: Vec2): Vec2 => (arriba ? q : [q[0], A - q[1]]);
  const m = (ps: Vec2[]): Vec2[] => ps.map(v);
  l.vista(m([[-1.3, 0], [1.3, 0], [1.3, B], [0, B], [0, A], [-1.3, A]]), [1, 5]);
  l.barra(m([[-1.3, A - 0.04], [-0.04, A - 0.04], [-0.04, 0.09]]));
  l.barra(m([[1.3, B - 0.04], [-0.75, B - 0.04]]));
  l.barra(m([[-1.3, 0.04], [1.3, 0.04]]));
  for (const x of cada(-1.2, -0.36, 0.15)) l.linea("cercos", m([[x, 0.028], [x, A - 0.028]]));
  for (const x of cada(-0.26, -0.06, 0.07)) l.linea("cercos", m([[x, 0.028], [x, A - 0.028]]));
  for (const x of cada(0.05, 0.3, 0.08)) l.linea("cercos", m([[x, 0.028], [x, B - 0.028]]));
  for (const x of cada(0.45, 1.2, 0.15)) l.linea("cercos", m([[x, 0.028], [x, B - 0.028]]));
  const [a, b] = [v([-0.75, A]), v([0, A])];
  l.cota(a, b, arriba ? 5 : -5, "ls");
  const cara = arriba ? "superior" : "inferior";
  l.nota("izq", `La ${cara} de la parte de más canto dobla en el escalón`, v([-1.0, A - 0.04]));
  l.nota("der", `La ${cara} de la de menos canto sigue recta y se solapa`, v([0.9, B - 0.04]));
  l.nota("der", `La ${arriba ? "inferior" : "superior"}, corrida`, v([0.9, 0.04]));
  l.nota("izq", "Cercos juntos a los dos lados del escalón", v([-0.12, 0.28]));
  return l.dibujo(id, titulo, ["El escalón, lejos de donde más trabaja esa cara. ls: solape del cuadro de datos generales."]);
}
export const desnivelArriba = (id: string, t: string) => desnivel(id, t, true);
export const desnivelAbajo = (id: string, t: string) => desnivel(id, t, false);

export function cambioCanto(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(25);
  const [A, B, p] = [0.6, 0.4, 0.2];
  l.vista([[-1.2, 0], [-p, 0], [-p, -0.45], [p, -0.45], [p, A - B], [1.2, A - B], [1.2, A], [-1.2, A]], [2, 5, 7]);
  l.linea("pilaresDebajo", [[-p, 0], [-p, A]]);
  l.linea("pilaresDebajo", [[p, A - B], [p, A]]);
  for (const s of [-1, 1]) l.barra([[s * 0.15, -0.45], [s * 0.15, A - 0.07]], true);
  l.barra([[-1.2, A - 0.04], [1.2, A - 0.04]]);
  l.barra([[-1.2, 0.04], [0.11, 0.04], [0.11, 0.34]]);
  l.barra([[1.2, A - B + 0.04], [-0.62, A - B + 0.04]]);
  l.cercos("x", cada(-1.1, -0.27, 0.12), 0.028, A - 0.028);
  l.cercos("x", cada(0.27, 1.1, 0.12), A - B + 0.028, A - 0.028);
  l.nota("der", "Superiores corridas, de lado a lado", [0.9, A - 0.04]);
  l.nota("der", "Las inferiores de la viga de menos canto pasan rectas y se anclan en la otra", [0.9, A - B + 0.04]);
  l.nota("izq", "Las inferiores de la de más canto, con patilla en la cara opuesta del pilar", [-0.9, 0.04]);
  l.nota("der", "Pilar", [p, -0.3]);
  return l.dibujo(id, titulo, ["Las dos vigas van enrasadas por arriba. Los cercos del pilar siguen dentro del nudo."]);
}

export function huecoViga(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(25);
  const A = 0.6;
  const [x, y0, y1] = [0.22, 0.2, 0.4];
  l.vista([[-1.2, 0], [1.2, 0], [1.2, A], [-1.2, A]], [1, 3]);
  l.linea("huecos", rect(-x, y0, x, y1), true);
  l.linea("huecos", [[-x, y0], [x, y1]]);
  l.linea("huecos", [[-x, y1], [x, y0]]);
  l.barra([[-1.2, 0.04], [1.2, 0.04]]);
  l.barra([[-1.2, A - 0.04], [1.2, A - 0.04]]);
  for (const y of [y0 - 0.035, y1 + 0.035]) l.barra([[-0.75, y], [0.75, y]]);
  // Las inclinadas de las esquinas
  for (const s of [-1, 1]) {
    l.barra([[s * (x + 0.02), y0 - 0.12], [s * (x + 0.24), y0 + 0.1], [s * (x + 0.34), y0 + 0.1]]);
    l.barra([[s * (x + 0.02), y1 + 0.12], [s * (x + 0.24), y1 - 0.1], [s * (x + 0.34), y1 - 0.1]]);
    l.cercos("x", cada(s * (x + 0.045), s * (x + 0.225), 0.06), 0.028, A - 0.028);
    l.cercos("x", cada(s * 0.62, s * 1.1, 0.15), 0.028, A - 0.028);
  }
  l.cercos("x", cada(-x + 0.05, x - 0.05, 0.085), 0.028, y0 - 0.022);
  l.cercos("x", cada(-x + 0.05, x - 0.05, 0.085), y1 + 0.022, A - 0.028);
  l.nota("der", "Cercos juntos a los dos lados del hueco", [x + 0.225, 0.3]);
  l.nota("der", "Barras por encima y por debajo, ancladas más allá del hueco", [0.68, y1 + 0.035], [0.68, y0 - 0.035]);
  l.nota("izq", "Cercos cerrados en cada cordón", [-0.09, A - 0.1], [-0.09, 0.1]);
  l.nota("izq", "Barras inclinadas en las cuatro esquinas", [-x - 0.13, y1 + 0.01]);
  return l.dibujo(id, titulo, ["Ningún hueco en una viga sin calcularlo antes: el detalle dice cómo se arma, no que se pueda.", "Fuera de los dos cantos junto a los apoyos y en el centro de la altura, sin cortar las barras de arriba ni de abajo."]);
}
