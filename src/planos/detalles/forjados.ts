/** PL5: los detalles de los forjados, reticulares y macizos (`docs/fem3d/planos.md` §15). Con zuncho en todo borde. Puro. */
import type { Vec2 } from "../dibujo.ts";
import { cada, Lapiz, rect, type DetalleDibujado } from "./lapiz.ts";

/** El reticular dibujado: canto, capa, nervio e intereje. */
const [H, CAPA, N, S] = [0.3, 0.05, 0.12, 0.8];

/** Una viga o un zuncho cortado, con sus seis barras. */
function zuncho(l: Lapiz, x0: number, x1: number, y0: number, y1: number, r = 0.035): void {
  l.cerco(x0 + r, y0 + r, x1 - r, y1 - r);
  const e = r + 0.016;
  l.puntos([[x0 + e, y0 + e], [x1 - e, y0 + e], [x1 - e, y1 - e], [x0 + e, y1 - e], [(x0 + x1) / 2, y0 + e], [(x0 + x1) / 2, y1 - e]], 16);
}

export function reticularTipo(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(20);
  const x = [-S, 0, S];
  l.corte([[-1.15, 0], [1.15, 0], [1.15, H], [-1.15, H]], [1, 3], [0], [rect(-S + N / 2, 0, -N / 2, H - CAPA), rect(N / 2, 0, S - N / 2, H - CAPA)], [rect(-1.15, 0, -S - N / 2, H - CAPA), rect(S + N / 2, 0, 1.15, H - CAPA)]);
  // Los casetones partidos de los lados
  for (const s of [-1, 1]) l.linea("forjados", [[s * 1.15, H - CAPA], [s * (S + N / 2), H - CAPA], [s * (S + N / 2), 0]]);
  l.linea("forjados", [[-1.15, 0], [1.15, 0]]);
  for (const c of [-S / 2, S / 2]) l.linea("casetones", [[c, 0], [c, H - CAPA]]);
  l.barra([[-1.15, H - 0.02], [1.15, H - 0.02]], true);
  for (const c of x) l.puntos([[c - 0.03, 0.04], [c + 0.03, 0.04], [c - 0.03, H - 0.045], [c + 0.03, H - 0.045]], 14);
  l.cota([-S, 0], [0, 0], -6, "intereje");
  l.cota([-1.15, H], [-1.15, 0], -6, "canto");
  l.nota("der", "Mallazo de reparto en la capa de compresión", [1.0, H - 0.02]);
  l.nota("der", "Casetón", [0.55, 0.13]);
  l.nota("der", "Inferiores del nervio", [S + 0.03, 0.04]);
  l.nota("der", "Nervio", [S, 0.18]);
  l.nota("izq", "Superiores del nervio, bajo el mallazo", [-S - 0.03, H - 0.045]);
  return l.dibujo(id, titulo, ["Canto, capa de compresión, nervio, intereje y casetón, los del cuadro de forjados."]);
}

export function nervio(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(8);
  l.corte([[-0.22, 0], [0.22, 0], [0.22, H], [-0.22, H]], [1, 3], [0], [], [rect(-0.22, 0, -N / 2, H - CAPA), rect(N / 2, 0, 0.22, H - CAPA)]);
  for (const s of [-1, 1]) l.linea("forjados", [[s * 0.22, H - CAPA], [(s * N) / 2, H - CAPA], [(s * N) / 2, 0]]);
  l.linea("forjados", [[-0.22, 0], [0.22, 0]]);
  // El nervio cortado y las del nervio que cruza, de lado
  l.barra([[-0.22, 0.058], [0.22, 0.058]], true);
  l.puntos([[-0.028, 0.042], [0.028, 0.042]], 16);
  for (const s of [-1, 1]) l.linea("simbolos", rect(s * 0.028 - 0.01, 0, s * 0.028 + 0.01, 0.034), true);
  l.barra([[-0.22, H - 0.022], [0.22, H - 0.022]], true);
  l.fila([-0.19, H - 0.028], [0.19, H - 0.028], 3, 5);
  l.barra([[-0.22, H - 0.034], [0.22, H - 0.034]]);
  l.puntos([[-0.028, H - 0.048], [0.028, H - 0.048]], 16);
  l.nota("der", "Mallazo de reparto, arriba de todo", [0.18, H - 0.022]);
  l.nota("der", "Superiores de la primera dirección", [0.14, H - 0.034]);
  l.nota("der", "Inferiores de la otra dirección, por encima", [0.16, 0.058]);
  l.nota("izq", "Superiores de la segunda, por debajo", [-0.028, H - 0.048]);
  l.nota("izq", "Inferiores de la primera dirección", [-0.028, 0.042]);
  l.nota("izq", "Separadores en cada nervio, cada 50 Ø y 1 m como mucho", [-0.028, 0.015]);
  l.cota([-N / 2, 0], [N / 2, 0], -5, "nervio");
  return l.dibujo(id, titulo, ["Entre dos barras de un nervio, y hasta el casetón, al menos 20 mm, el Ø de la barra y el árido más 5 mm (CE A19 §8.2)."]);
}

export function reticularBorde(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(20);
  l.corte([[0, 0], [1.4, 0], [1.4, H], [0, H]], [1], [], [rect(0.42, 0.002, 1.1, H - CAPA)]);
  l.linea("casetones", [[0.76, 0], [0.76, H - CAPA]]);
  zuncho(l, 0, 0.3, 0, H);
  l.barra([[0.05, 0.075], [0.05, H - 0.03], [1.4, H - 0.03]]);
  l.barra([[0.075, 0.19], [0.075, 0.035], [1.4, 0.035]]);
  l.barra([[0.03, H - 0.016], [1.4, H - 0.016]], true);
  l.cota([0, 0], [0.3, 0], -6, "zuncho");
  l.nota("der", "Mallazo de reparto, hasta el borde", [1.25, H - 0.016]);
  l.nota("der", "Superiores del nervio, con patilla en la cara de fuera del zuncho", [1.0, H - 0.03]);
  l.nota("der", "Inferiores del nervio, ancladas en el zuncho", [1.2, 0.035]);
  l.nota("izq", "Zuncho de borde, según planta", [0.035, 0.15]);
  return l.dibujo(id, titulo, ["El zuncho va en todo el borde y en los huecos. Entre él y el primer casetón, macizo.", "La patilla, la del cuadro de los planos del forjado; como mínimo, 10 Ø."]);
}

/** Un ábaco en planta: los casetones que lo rodean, el pilar y sus refuerzos. `x`, `y`: hasta dónde llega el forjado a la izquierda y arriba. */
function abaco(id: string, titulo: string, borde: "central" | "borde" | "esquina"): DetalleDibujado {
  const l = new Lapiz(50);
  const [M, P] = [2.0, 0.2];
  const xi = borde === "esquina" ? -P : -M;
  const ys = borde === "central" ? M : P;
  const Z = 0.3;
  // El forjado, con sus lados cortados
  l.vista([[xi, -M], [M, -M], [M, ys], [xi, ys]], [0, 1, ...(borde === "central" ? [2] : []), ...(borde === "esquina" ? [] : [3])]);
  // Los casetones, por fuera del ábaco y del zuncho; los nervios pasan por los ejes ±0,4, ±1,2…
  const A = 1.14;
  const g = S - N;
  for (const cx of [-1.6, -0.8, 0, 0.8, 1.6]) for (const cy of [-1.6, -0.8, 0, 0.8, 1.6]) {
    let [x0, x1, y0, y1] = [cx - g / 2, cx + g / 2, cy - g / 2, cy + g / 2];
    if (borde !== "central" && y1 > ys - Z) y1 = ys - Z - 0.04;
    if (borde === "esquina" && x0 < xi + Z) x0 = xi + Z + 0.04;
    [x0, x1, y0, y1] = [Math.max(x0, -M + 0.02), Math.min(x1, M - 0.02), Math.max(y0, -M + 0.02), Math.min(y1, M - 0.02)];
    if (x1 - x0 < 0.2 || y1 - y0 < 0.2) continue;
    if (Math.abs(cx) < A && Math.abs(cy) < A) continue;
    l.linea("casetones", rect(x0, y0, x1, y1), true);
  }
  if (borde !== "central") l.linea("simbolos", [[borde === "esquina" ? xi + Z : xi, ys - Z], [M, ys - Z]]);
  if (borde === "esquina") l.linea("simbolos", [[xi + Z, -M], [xi + Z, ys - Z]]);
  // El pilar
  l.linea("forjados", rect(-P, -P, P, P), true);
  l.P.push({ tipo: "rayado", capa: "rayado", anillos: [rect(-P, -P, P, P)], angulo: 45, paso: 1.1 });
  // Los refuerzos superiores en las dos direcciones, y los dos inferiores que cruzan el pilar
  const L = 1.55;
  const [a0, b1] = [borde === "esquina" ? xi + 0.04 : -L, borde === "central" ? L : ys - 0.04];
  const filas = [-1.0, -0.72, -0.44, -0.16, 0.16, 0.44, 0.72, 1.0];
  const yF = filas.filter((y) => y < ys - 0.03);
  const xF = filas.filter((x) => x > xi + 0.03);
  for (const y of yF) l.barra([...(borde === "esquina" ? [[a0, y - 0.09] as Vec2] : []), [a0, y], [L, y]]);
  for (const x of xF) l.barra([...(borde === "central" ? [] : [[x + 0.09, b1] as Vec2]), [x, b1], [x, -L]]);
  for (const s of [-0.07, 0.07]) {
    l.linea("pilaresDebajo", [[Math.max(xi + 0.04, -0.95), s], [0.95, s]]);
    l.linea("pilaresDebajo", [[s, Math.min(ys - 0.04, 0.95)], [s, -0.95]]);
  }
  l.nota("der", "Refuerzo superior según planta, en las dos direcciones", [1.35, borde === "central" ? 0.72 : -0.16], [1.35, borde === "central" ? 0.44 : -0.44]);
  l.nota("der", "Dos barras inferiores, al menos, atraviesan el pilar en cada dirección", [0.8, -0.07]);
  l.nota("der", "Macizo: sin casetones", [1.05, -0.86]);
  l.nota("izq", "Pilar", [-P, borde === "central" ? 0.1 : 0]);
  if (borde !== "central") l.nota("der", "Zuncho de borde, corrido", [1.7, ys - 0.12]);
  if (borde === "central") l.nota("izq", "Casetón", [-1.6, 1.6]);
  else l.nota("izq", borde === "esquina" ? "Las superiores, con patilla en los dos bordes" : "Las superiores que llegan al borde, con patilla", borde === "esquina" ? [a0, -0.72] : [-0.72, b1 - 0.05]);
  return l.dibujo(id, titulo, [
    "Las medidas del ábaco y su refuerzo, en las plantas de armado. Las barras de abajo que cruzan el pilar evitan que el forjado se desplome si punzona (CE A19 §9.4.1(3)).",
    borde === "central" ? "La armadura de punzonamiento, si la hay, en su lámina: radial, a ≤ 0,5 d de la cara la primera." : "El borde del ábaco lo cierra el zuncho, con cercos cerrados: recoge la torsión.",
  ]);
}
export const abacoCentral = (id: string, t: string) => abaco(id, t, "central");
export const abacoBorde = (id: string, t: string) => abaco(id, t, "borde");
export const abacoEsquina = (id: string, t: string) => abaco(id, t, "esquina");

export function cercosNervio(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(20);
  // El nervio a lo largo, desde el ábaco
  l.corte([[-0.45, 0], [1.75, 0], [1.75, H], [-0.45, H]], [1, 3]);
  l.linea("simbolos", [[0, -0.05], [0, H + 0.05]]);
  l.barra([[-0.45, H - 0.035], [1.75, H - 0.035]]);
  l.barra([[-0.45, 0.035], [1.75, 0.035]]);
  l.cercos("x", cada(0.05, 1.25, 0.15), 0.022, H - 0.022);
  l.cota([0, H], [1.25, H], 6, "zona de cercos según planta");
  l.nota("izq", "Ábaco macizo", [-0.25, 0.14]);
  l.nota("der", "Cercos del nervio, cerrados sobre sus barras", [0.95, 0.15]);
  l.nota("der", "Superiores", [1.55, H - 0.035]);
  l.nota("der", "Inferiores", [1.55, 0.035]);
  // Y cortado
  const c = -0.5;
  l.corte([[0.45, c - H], [1.05, c - H], [1.05, c], [0.45, c]], [1, 3], [], [], [rect(0.45, c - H, 0.69, c - CAPA), rect(0.81, c - H, 1.05, c - CAPA)]);
  for (const s of [-1, 1]) l.linea("forjados", [[0.75 + s * 0.3, c - CAPA], [0.75 + s * 0.06, c - CAPA], [0.75 + s * 0.06, c - H]]);
  l.cerco(0.705, c - H + 0.025, 0.795, c - 0.025, false);
  l.puntos([[0.722, c - H + 0.042], [0.778, c - H + 0.042], [0.722, c - 0.042], [0.778, c - 0.042]], 14);
  l.nota("der", "El cerco abraza las superiores y las inferiores", [0.795, c - 0.16]);
  return l.dibujo(id, titulo, ["El primer cerco, a 5 cm del ábaco. Separación, la de planta: como mucho 0,75 d (CE A19 §9.2.2)."]);
}

const h = 0.25;
export function macizaTipo(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(15);
  l.corte([[-0.8, 0], [0.8, 0], [0.8, h], [-0.8, h]], [1, 3]);
  l.barra([[-0.8, 0.032], [0.8, 0.032]]);
  l.fila([-0.7, 0.048], [0.7, 0.048], 8, 12);
  l.barra([[-0.8, h - 0.032], [0.8, h - 0.032]]);
  l.fila([-0.7, h - 0.048], [0.7, h - 0.048], 8, 12);
  // El pie de pato entre las dos parrillas
  l.linea("cercos", [[-0.16, 0.056], [-0.08, 0.056], [-0.08, h - 0.058], [0.08, h - 0.058], [0.08, 0.056], [0.16, 0.056]]);
  l.linea("simbolos", rect(-0.42, 0, -0.38, 0.026), true);
  l.linea("simbolos", rect(0.38, 0, 0.42, 0.026), true);
  l.cota([-0.8, h], [-0.8, 0], -5, "canto");
  l.nota("der", "Parrilla superior: la primera dirección, por fuera", [0.62, h - 0.032]);
  l.nota("der", "Pie de pato: aguanta la parrilla de arriba en su sitio", [0.08, 0.13]);
  l.nota("der", "Parrilla inferior: la primera dirección, por fuera", [0.62, 0.032]);
  l.nota("izq", "Separadores", [-0.4, 0.013]);
  l.nota("izq", "Barras de la otra dirección, por dentro", [-0.7, h - 0.048]);
  return l.dibujo(id, titulo, ["Qué dirección va por fuera, en el cuadro de los planos de armado.", "Separadores cada 50 Ø como mucho, sin pasar de 1 m abajo ni de 50 cm arriba, donde los pies de pato aguantan también a quien la pisa."]);
}

export function macizaBorde(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(15);
  l.corte([[0, 0], [1.25, 0], [1.25, h], [0, h]], [1]);
  zuncho(l, 0, 0.3, 0, h);
  l.barra([[0.052, 0.07], [0.052, h - 0.026], [1.25, h - 0.026]]);
  l.barra([[0.075, 0.16], [0.075, 0.026], [1.25, 0.026]]);
  l.fila([0.42, h - 0.044], [1.17, h - 0.044], 5, 12);
  l.fila([0.42, 0.044], [1.17, 0.044], 5, 12);
  l.cota([0, 0], [0.3, 0], -5, "zuncho");
  l.nota("der", "La parrilla superior dobla en la cara de fuera", [0.95, h - 0.026]);
  l.nota("der", "La inferior entra en el zuncho y se ancla", [0.95, 0.026]);
  l.nota("izq", "Zuncho de borde, según planta", [0.035, 0.12]);
  return l.dibujo(id, titulo, ["Si en un borde no hay zuncho, se cierra con horquillas en U que entren en la losa dos veces su canto (CE A19 §9.3.1.4)."]);
}

export function huecoMaciza(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(40);
  // Pequeño: barras a los lados
  const c0 = -1.35;
  l.vista([[c0 - 0.95, -0.9], [c0 + 0.95, -0.9], [c0 + 0.95, 0.9], [c0 - 0.95, 0.9]], [0, 1, 2, 3]);
  const a = 0.18;
  l.linea("huecos", rect(c0 - a, -a, c0 + a, a), true);
  l.linea("huecos", [[c0 - a, -a], [c0 + a, a]]);
  l.linea("huecos", [[c0 - a, a], [c0 + a, -a]]);
  for (const s of [-1, 1]) for (const d of [0.05, 0.1]) {
    l.barra([[c0 - 0.75, s * (a + d)], [c0 + 0.75, s * (a + d)]]);
    l.barra([[c0 + s * (a + d), -0.75], [c0 + s * (a + d), 0.75]]);
  }
  l.cota([c0 + a, -0.28], [c0 + 0.75, -0.28], -14, "lb");
  l.texto("Pequeño", [c0, 1.05], { negrita: true });
  // Grande: zuncho en su contorno
  const [c1, bx, by, Z] = [1.35, 0.5, 0.4, 0.25];
  l.vista([[c1 - 1.2, -1.05], [c1 + 1.2, -1.05], [c1 + 1.2, 1.05 - 0.15], [c1 - 1.2, 1.05 - 0.15]], [0, 1, 2, 3]);
  l.linea("huecos", rect(c1 - bx, -by, c1 + bx, by), true);
  l.linea("huecos", [[c1 - bx, -by], [c1 + bx, by]]);
  l.linea("huecos", [[c1 - bx, by], [c1 + bx, -by]]);
  for (const s of [-1, 1]) {
    for (const d of [0.04, Z - 0.04]) {
      l.barra([[c1 - bx - Z - 0.28, s * (by + d)], [c1 + bx + Z + 0.28, s * (by + d)]]);
      l.barra([[c1 + s * (bx + d), -by - Z - 0.16], [c1 + s * (bx + d), by + Z + 0.16]]);
    }
    l.cercos("x", cada(c1 - bx + 0.05, c1 + bx - 0.05, 0.12), s * (by + 0.02), s * (by + Z - 0.02));
    l.cercos("y", cada(-by + 0.05, by - 0.05, 0.12), c1 + s * (bx + 0.02), c1 + s * (bx + Z - 0.02));
  }
  l.texto("Grande", [c1, 1.05], { negrita: true });
  l.nota("izq", "Las barras que corta el hueco se reponen a sus lados, arriba y abajo", [c0 - 0.6, a + 0.1]);
  l.nota("der", "Zuncho en los cuatro lados, según planta", [c1 + bx + 0.2, 0.1]);
  l.nota("der", "Las barras del zuncho pasan de la esquina y se anclan", [c1 + bx + Z + 0.2, -by - 0.04]);
  return l.dibujo(id, titulo, ["Pequeño: el que cabe moviendo un poco las barras o corta sólo dos o tres. Las que se cortan doblan en el borde del hueco.", "Ningún hueco junto a un pilar sin comprobar antes el punzonamiento con él."]);
}

export function huecoReticular(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(50);
  l.vista([[-2, -1.6], [2, -1.6], [2, 1.6], [-2, 1.6]], [0, 1, 2, 3]);
  const [bx, by, Z] = [0.6, 0.5, 0.25];
  const g = S - N;
  for (const cx of [-1.6, -0.8, 0, 0.8, 1.6]) for (const cy of [-1.2, -0.4, 0.4, 1.2]) {
    let [x0, x1, y0, y1] = [cx - g / 2, cx + g / 2, cy - g / 2, cy + g / 2];
    [x0, x1] = [Math.max(x0, -1.95), Math.min(x1, 1.95)];
    // Lo que tapan el hueco y su zuncho
    if (x1 > -bx - Z && x0 < bx + Z && y1 > -by - Z && y0 < by + Z) {
      if (Math.abs(cx) > 0.7 && Math.abs(cy) < 1) cx > 0 ? (x0 = bx + Z + 0.03) : (x1 = -bx - Z - 0.03);
      else if (Math.abs(cy) > 1) cy > 0 ? (y0 = Math.max(y0, by + Z + 0.03)) : (y1 = Math.min(y1, -by - Z - 0.03));
      else continue;
    }
    if (x1 - x0 < 0.15 || y1 - y0 < 0.15) continue;
    l.linea("casetones", rect(x0, y0, x1, y1), true);
  }
  l.linea("huecos", rect(-bx, -by, bx, by), true);
  l.linea("huecos", [[-bx, -by], [bx, by]]);
  l.linea("huecos", [[-bx, by], [bx, -by]]);
  l.linea("simbolos", rect(-bx - Z, -by - Z, bx + Z, by + Z), true);
  for (const s of [-1, 1]) {
    for (const d of [0.05, Z - 0.05]) {
      l.barra([[-1.5, s * (by + d)], [1.5, s * (by + d)]]);
      l.barra([[s * (bx + d), -1.4], [s * (bx + d), 1.4]]);
    }
    l.cercos("x", cada(-bx + 0.05, bx - 0.05, 0.14), s * (by + 0.02), s * (by + Z - 0.02));
    l.cercos("y", cada(-by + 0.05, by - 0.05, 0.14), s * (bx + 0.02), s * (bx + Z - 0.02));
  }
  l.nota("der", "Zuncho en los cuatro lados, según planta", [bx + 0.18, 0.2]);
  l.nota("der", "Sus barras pasan de la esquina y se anclan en los nervios", [1.35, -by - 0.05]);
  l.nota("der", "Los casetones que no caben enteros se quitan o se recortan", [1.75, 0.6]);
  l.nota("izq", "Los nervios que corta el hueco acaban en el zuncho, con sus barras ancladas en él", [-0.95, 0]);
  return l.dibujo(id, titulo, ["Los nervios de los lados recogen lo que llevaban los cortados: el hueco tiene que estar en el cálculo.", "Ningún hueco en un ábaco sin comprobar antes el punzonamiento con él."]);
}

export function saltoMenor(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(20);
  const [d, H2, b] = [0.12, 0.3, 0.16];
  l.corte([[-1.2, d], [-b, d], [-b, 0], [1.2, 0], [1.2, H2], [b, H2], [b, H2 + d], [-1.2, H2 + d]], [3, 7]);
  l.cerco(-b + 0.035, 0.035, b - 0.035, H2 + d - 0.035);
  l.puntos([-1, 0, 1].flatMap((s): Vec2[] => [[s * (b - 0.052), 0.052], [s * (b - 0.052), H2 + d - 0.052]]), 16);
  // Las que doblan, de cara a cara de la viga
  l.barra([[-1.2, H2 + d - 0.028], [b - 0.05, H2 + d - 0.028], [b - 0.05, 0.05]]);
  l.barra([[1.2, H2 - 0.03], [-0.72, H2 - 0.03]]);
  l.barra([[-1.2, d + 0.03], [0.62, d + 0.03]]);
  l.barra([[1.2, 0.028], [-b + 0.05, 0.028], [-b + 0.05, H2 + d - 0.05]]);
  l.cota([-0.72, H2 + d], [-b, H2 + d], 5, "ls");
  l.nota("izq", "La superior del forjado alto dobla en la cara opuesta de la viga, hasta abajo", [-0.95, H2 + d - 0.028]);
  l.nota("izq", "La inferior del alto sigue recta y se ancla en el bajo", [-0.95, d + 0.03]);
  l.nota("der", "La superior del bajo entra recta en el alto, con su solape", [0.95, H2 - 0.03]);
  l.nota("der", "La inferior del bajo dobla en la cara opuesta, hasta arriba", [0.95, 0.028]);
  return l.dibujo(id, titulo, ["Vale mientras las barras de un forjado quepan rectas en el otro. Si no, como el salto mayor que el canto."]);
}

export function saltoMayor(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(20);
  const [d, H2, b] = [0.42, 0.25, 0.16];
  l.corte([[-1.1, d], [-b, d], [-b, 0], [1.1, 0], [1.1, H2], [b, H2], [b, H2 + d], [-1.1, H2 + d]], [3, 7]);
  l.cerco(-b + 0.035, 0.035, b - 0.035, H2 + d - 0.035);
  l.puntos([-1, 0, 1].flatMap((s): Vec2[] => [[s * (b - 0.052), 0.052], [s * (b - 0.052), H2 + d - 0.052]]), 16);
  l.puntos([-1, 1].flatMap((s): Vec2[] => [[s * (b - 0.048), 0.24], [s * (b - 0.048), 0.43]]), 12);
  // Las de fuera cruzan la viga, la recorren de cara a cara y entran en el otro forjado; las de dentro cruzan
  // y doblan en la cara opuesta. Ninguna dobla en el rincón: traccionada, empujaría hacia el vacío
  const T = H2 + d;
  l.barra([[-1.1, T - 0.028], [b - 0.055, T - 0.028], [b - 0.055, 0.054], [0.72, 0.054]]);
  l.barra([[1.1, 0.028], [-b + 0.055, 0.028], [-b + 0.055, T - 0.054], [-0.72, T - 0.054]]);
  l.barra([[-1.1, d + 0.03], [b - 0.082, d + 0.03], [b - 0.082, d - 0.14]]);
  l.barra([[1.1, H2 - 0.03], [-b + 0.082, H2 - 0.03], [-b + 0.082, H2 + 0.14]]);
  l.cota([-0.72, T], [-b, T], 5, "ls");
  l.cota([b, 0], [0.72, 0], -5, "ls");
  l.nota("izq", "La superior del alto baja por la cara opuesta de la viga y se solapa con la inferior del bajo", [-0.95, T - 0.028]);
  l.nota("izq", "La inferior del alto cruza la viga y dobla en la cara opuesta", [-0.85, d + 0.03]);
  l.nota("izq", "Armadura de piel, si la viga la lleva", [-b + 0.048, 0.24]);
  l.nota("der", "Cercos de la viga, cerrados: recogen la torsión", [b - 0.035, 0.55]);
  l.nota("der", "La superior del bajo cruza la viga y dobla en la cara opuesta", [0.85, H2 - 0.03]);
  l.nota("der", "La inferior del bajo sube por la cara opuesta y se solapa con la superior del alto", [0.95, 0.028]);
  return l.dibujo(id, titulo, ["Ninguna barra dobla siguiendo el rincón: al traccionarse, empujaría hacia el vacío y lo haría saltar. ls: solape del cuadro de datos generales.", "El forjado bajo cuelga de la viga: sus cercos llevan también esa carga (CE A19 §6.2.1(9))."]);
}

export function reticularMaciza(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(20);
  l.corte([[-1.35, 0], [1.2, 0], [1.2, H], [-1.35, H]], [1, 3], [], [rect(-1.1, 0.002, -0.42, H - CAPA)]);
  l.linea("casetones", [[-0.76, 0], [-0.76, H - CAPA]]);
  l.linea("simbolos", [[-0.3, -0.05], [-0.3, H + 0.05]]);
  l.barra([[-1.35, H - 0.03], [0.55, H - 0.03]]);
  l.barra([[1.2, H - 0.05], [-0.12, H - 0.05]]);
  l.barra([[-1.35, 0.03], [0.45, 0.03]]);
  l.barra([[1.2, 0.05], [-0.22, 0.05]]);
  l.fila([0, H - 0.07], [1.1, H - 0.07], 7, 12);
  l.fila([0, 0.07], [1.1, 0.07], 7, 12);
  l.cota([-0.12, H], [0.55, H], 5, "ls");
  l.nota("izq", "Barras de los nervios", [-1.2, H - 0.03], [-1.2, 0.03]);
  l.nota("izq", "Banda maciza entre el último casetón y la losa", [-0.36, 0.15]);
  l.nota("der", "Parrillas de la losa maciza", [1.0, H - 0.05], [1.0, 0.05]);
  l.nota("der", "Las de los nervios entran en la losa y se solapan con las suyas", [0.35, H - 0.03]);
  return l.dibujo(id, titulo, ["ls: solape del cuadro de datos generales. Arriba, en mala adherencia si el canto pasa de 25 cm."]);
}
