/** PL5: los detalles de los arranques de los pilares de acero (`docs/fem3d/planos.md` §15). Puro. */
import type { Vec2 } from "../dibujo.ts";
import { cada, Lapiz, rect, type DetalleDibujado } from "./lapiz.ts";

/** Un perfil en doble T visto de cara: sus dos alas y el alma. Y su placa con las cartelas. */
function pie(l: Lapiz, z: number, alto: number, B: number): void {
  const [h, t] = [0.1, 0.015];
  for (const s of [-1, 1]) l.linea("forjados", rect(s * h, z + 0.02, s * (h - t), alto), true);
  l.rotura([-h, alto], [h, alto]);
  l.acero(rect(-B, z, B, z + 0.02));
  for (const s of [-1, 1]) l.linea("forjados", [[s * h, z + 0.17], [s * (h + 0.02), z + 0.17], [s * (B - 0.01), z + 0.06], [s * (B - 0.01), z + 0.02]]);
  // Los cordones de soldadura, al pie de las alas
  for (const s of [-1, 1]) for (const [x, d] of [[h, 1], [h - t, -1]] as const) l.P.push({ tipo: "relleno", capa: "armadura", anillos: [[[s * x, z + 0.02], [s * (x + d * 0.011), z + 0.02], [s * x, z + 0.031]]] });
}
/** Un perno con su tuerca y su arandela, y la patilla abajo si la lleva. */
function perno(l: Lapiz, x: number, z: number, L: number, haciaFuera: number): void {
  l.barra([...(haciaFuera ? [[x + haciaFuera * 0.12, z - L] as Vec2] : []), [x, z - L], [x, z + 0.075]]);
  l.linea("forjados", rect(x - 0.018, z + 0.026, x + 0.018, z + 0.045), true);
  l.linea("forjados", rect(x - 0.024, z + 0.02, x + 0.024, z + 0.026), true);
}

export function placaAnclaje(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(12);
  const [B, M, p] = [0.2, 0.03, 0.155];
  l.corte([[-0.42, -0.6], [0.42, -0.6], [0.42, 0], [-0.42, 0]], [0, 1, 3]);
  l.P.push({ tipo: "rayado", capa: "rayado", anillos: [rect(-B - 0.01, 0, B + 0.01, M)], angulo: 0, paso: 0.7 });
  l.linea("huecos", rect(-B - 0.01, 0, B + 0.01, M), true);
  pie(l, M, 0.5, B);
  for (const s of [-1, 1]) perno(l, s * p, M, 0.5, s);
  l.cota([-0.42, -0.47], [-0.42, 0], 4, "lb");
  l.nota("der", "Pilar de acero", [0.095, 0.42]);
  l.nota("der", "Cartela, si la placa la lleva", [0.15, 0.12]);
  l.nota("der", "Placa de anclaje, según cuadro", [0.2, 0.04]);
  l.nota("der", "Perno corrugado, con patilla", [p, -0.25]);
  l.nota("izq", "Soldadura en todo el contorno del perfil", [-0.105, 0.055]);
  l.nota("izq", "Tuerca y arandela", [-p, 0.065]);
  l.nota("izq", "Mortero de nivelación sin retracción", [-0.2, 0.015]);
  // La placa en planta
  const [cx, cy] = [0, -0.98];
  l.linea("forjados", rect(cx - B, cy - B, cx + B, cy + B), true);
  for (const s of [-1, 1]) l.acero(rect(cx - 0.1, cy + s * 0.1, cx + 0.1, cy + s * 0.085));
  l.acero(rect(cx - 0.005, cy - 0.085, cx + 0.005, cy + 0.085));
  for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    l.P.push({ tipo: "circulo", capa: "forjados", c: [cx + i * p, cy + j * p], r: 0.013 });
    l.P.push({ tipo: "circulo", capa: "simbolos", c: [cx + i * p, cy + j * p], r: 0.022 });
  }
  l.P.push({ tipo: "circulo", capa: "simbolos", c: [cx + 0.05, cy], r: 0.022 });
  l.nota("der", "Agujero para que salga el aire al rellenar", [cx + 0.072, cy]);
  l.nota("izq", "Pernos, con holgura en su agujero", [cx - p - 0.018, cy + p]);
  return l.dibujo(id, titulo, ["Se nivela con las tuercas de abajo o con calzos, y el mortero se rellena con el pilar ya aplomado.", "Los pernos y las soldaduras se dimensionan aparte: el programa no los calcula."]);
}

export function aceroMuro(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(15);
  const M = 0.03;
  // Sección del muro
  l.corte([[-0.2, -0.95], [0.2, -0.95], [0.2, 0], [-0.2, 0]], [0]);
  l.P.push({ tipo: "rayado", capa: "rayado", anillos: [rect(-0.16, 0, 0.16, M)], angulo: 0, paso: 0.7 });
  l.linea("huecos", rect(-0.16, 0, 0.16, M), true);
  pie(l, M, 0.5, 0.15);
  for (const s of [-1, 1]) {
    perno(l, s * 0.118, M, 0.62, 0);
    l.barra([[s * 0.158, -0.95], [s * 0.158, -0.045], [s * 0.02, -0.045]], true);
    l.puntos(cada(-0.88, -0.14, 0.185).map((y): Vec2 => [s * 0.142, y]), 10);
  }
  l.cercos("y", [-0.09, -0.17, -0.25, -0.35, -0.45, -0.55], -0.135, 0.135);
  l.cota([0.2, 0], [0.2, -0.59], 5, "lb");
  l.nota("der", "Pilar de acero", [0.095, 0.4]);
  l.nota("der", "Placa de anclaje, dentro del ancho del muro", [0.15, 0.04]);
  l.nota("izq", "Mortero de nivelación sin retracción", [-0.16, 0.015]);
  l.nota("izq", "Cercos alrededor de los pernos", [-0.13, -0.25]);
  l.nota("izq", "Armadura del muro, con patilla en la coronación", [-0.158, -0.7]);
  return l.dibujo(id, titulo, ["Los pernos se colocan con plantilla antes de hormigonar la coronación, por dentro de la armadura del muro.", "Los pernos y las soldaduras se dimensionan aparte: el programa no los calcula."]);
}
