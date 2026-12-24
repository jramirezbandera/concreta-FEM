/** PL5: los detalles de los pilares de hormigón (`docs/fem3d/planos.md` §15). Genéricos: sin medidas de una obra. Puro. */
import type { Vec2 } from "../dibujo.ts";
import { cada, Lapiz, rect, type DetalleDibujado } from "./lapiz.ts";

/** Recubrimiento con que se dibujan, m. */
const R = 0.045;

const ESTRECHAS = "Junto al forjado, por encima y por debajo, en una altura igual al lado mayor del pilar, los cercos van a 0,6 veces la separación máxima, y también en el solape si las barras pasan de Ø14 (CE A19 §9.5.3(4)).";
const SOLAPE = "ls: solape del cuadro de datos generales o el del cuadro de pilares, si lo da. Como mínimo, tres cercos repartidos en él (CE A19 §9.5.3(4)).";

/** Las barras de un pilar de (x0, x1), de y0 a y1, y sus cercos en `ys`. */
function jaula(l: Lapiz, x0: number, x1: number, ys: readonly number[]): void {
  l.cercos("y", ys, x0 + R - 0.012, x1 - R + 0.012);
}

export function arranque(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(25);
  const [a, b] = [-0.2, 0.2];
  // La zapata, su limpieza y el pilar
  l.corte([[-0.8, 0], [0.8, 0], [0.8, 0.6], [-0.8, 0.6]]);
  l.limpieza(-0.9, -0.1, 0.9, 0);
  l.vista([[a, 0.6], [b, 0.6], [b, 1.75], [a, 1.75]], [2], [0]);
  l.junta([a, 0.6], [b, 0.6]);
  // La parrilla y las esperas, apoyadas en ella
  l.barra([[-0.74, 0.17], [-0.74, 0.06], [0.74, 0.06], [0.74, 0.17]]);
  l.fila([-0.68, 0.082], [0.68, 0.082], 9);
  for (const s of [-1, 1]) {
    l.barra([[s * 0.42, 0.105], [s * 0.145, 0.105], [s * 0.145, 1.28]]);
    l.barra([[s * 0.165, 0.625], [s * 0.165, 1.75]]);
  }
  jaula(l, a, b, [0.22, 0.42]);
  jaula(l, a, b, cada(0.66, 1.26, 0.1));
  jaula(l, a, b, [1.46, 1.66]);
  l.cota([0.2, 0.625], [0.2, 1.28], -9, "ls");
  l.nota("der", "Barras del pilar", [0.165, 1.55]);
  l.nota("der", "Esperas: el mismo número y Ø que las barras del pilar", [0.145, 0.5]);
  l.nota("der", "Hormigón de limpieza, 10 cm", [0.86, -0.05]);
  l.nota("izq", "Cercos juntos en el solape", [-0.15, 1.16]);
  l.nota("izq", "Junta rugosa, limpia y humedecida", [-0.2, 0.6]);
  l.nota("izq", "Dos cercos, al menos, dentro de la zapata", [-0.14, 0.42]);
  l.nota("izq", "Parrilla sobre separadores", [-0.6, 0.06]);
  return l.dibujo(id, titulo, ["Las esperas bajan hasta la parrilla y se apoyan en ella con su patilla.", SOLAPE]);
}

/** Un nudo con el pilar que sigue; `fachada`: el forjado, sólo a la derecha. */
function tramo(id: string, titulo: string, fachada: boolean): DetalleDibujado {
  const l = new Lapiz(25);
  const [a, b] = [-0.2, 0.2];
  const [f0, f1] = [0, 0.3];
  // El pilar de abajo, el forjado y el de arriba
  l.vista([[a, -0.85], [b, -0.85], [b, f0], [a, f0]], [0], [2]);
  l.corte(fachada ? [[a, f0], [0.95, f0], [0.95, f1], [a, f1]] : [[-0.85, f0], [0.85, f0], [0.85, f1], [-0.85, f1]], fachada ? [1] : [1, 3]);
  l.vista([[a, f1], [b, f1], [b, 1.5], [a, 1.5]], [2], [0]);
  l.junta([a, f0], [b, f0]);
  l.junta([a, f1], [b, f1]);
  // Las de abajo pasan y solapan; las de arriba nacen en el forjado
  for (const s of [-1, 1]) {
    l.barra([[s * 0.145, -0.85], [s * 0.145, 0.98]]);
    l.barra([[s * 0.165, 0.325], [s * 0.165, 1.5]]);
  }
  // La armadura del forjado
  if (fachada) {
    l.barra([[-0.17, 0.05], [-0.17, 0.262], [0.95, 0.262]]);
    l.barra([[-0.115, 0.2], [-0.115, 0.045], [0.95, 0.045]]);
  } else {
    l.barra([[-0.85, 0.262], [0.85, 0.262]]);
    l.barra([[-0.85, 0.045], [0.85, 0.045]]);
  }
  jaula(l, a, b, [-0.75, -0.6]);
  jaula(l, a, b, cada(-0.45, -0.05, 0.1));
  jaula(l, a, b, [0.1, 0.2]);
  jaula(l, a, b, cada(0.35, 0.95, 0.1));
  jaula(l, a, b, [1.12, 1.28, 1.44]);
  l.cota([a, 0.325], [a, 0.98], 9, "ls");
  l.cota([a, -0.45], [a, 0], 9, "≥ lado mayor");
  l.nota("der", "Barras del tramo de encima", [0.165, 1.3]);
  l.nota("der", "Las de abajo suben hasta su solape", [0.145, 0.82]);
  if (fachada) {
    l.nota("der", "Las del forjado o la viga, con patilla dentro del pilar", [0.5, 0.262]);
    l.nota("der", "Las de abajo entran en el pilar y se anclan", [0.6, 0.045]);
  } else l.nota("der", "Las del forjado o la viga pasan de lado a lado", [0.6, 0.262]);
  l.nota("der", "Los cercos del pilar siguen dentro del nudo", [0.17, 0.1]);
  l.nota("der", "Cercos juntos bajo el forjado", [0.18, -0.25]);
  return l.dibujo(id, titulo, [ESTRECHAS, SOLAPE]);
}
export const tramoInterior = (id: string, t: string) => tramo(id, t, false);
export const tramoFachada = (id: string, t: string) => tramo(id, t, true);

export function cambioSeccion(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(25);
  const [f0, f1] = [0, 0.3];
  // A la izquierda, las barras que se doblan; a la derecha, las que no pueden
  const uno = (x: number, d: number) => {
    const [a, b, c] = [x - 0.25, x + 0.25, x + 0.25 - d];
    l.vista([[a, -0.75], [b, -0.75], [b, f0], [a, f0]], [0], [2]);
    l.corte([[x - 0.52, f0], [x + 0.5, f0], [x + 0.5, f1], [x - 0.52, f1]], [1, 3]);
    l.vista([[a, f1], [c, f1], [c, 1.25], [a, 1.25]], [2], [0]);
    l.junta([a, f0], [b, f0]);
    l.junta([a, f1], [c, f1]);
    l.barra([[a + 0.055, -0.75], [a + 0.055, 0.92]]);
    l.barra([[a + 0.035, 0.325], [a + 0.035, 1.25]]);
    l.barra([[c - 0.035, 0.325], [c - 0.035, 1.25]]);
    l.cercos("y", [-0.65, -0.5, -0.38, -0.27, -0.16, -0.05], a + 0.03, b - 0.03);
    l.cercos("y", cada(0.36, 0.9, 0.09), a + 0.025, c - 0.025);
    l.cercos("y", [1.05, 1.18], a + 0.025, c - 0.025);
    return { a, b, c };
  };
  const i = uno(-0.62, 0.05);
  l.barra([[i.b - 0.055, -0.75], [i.b - 0.055, 0.0], [i.c - 0.055, 0.3], [i.c - 0.055, 0.92]]);
  l.cercos("y", [0.02, 0.28], i.a + 0.03, i.b - 0.035);
  const d = uno(0.62, 0.2);
  l.barra([[d.b - 0.055, -0.75], [d.b - 0.055, 0.255], [d.b - 0.3, 0.255]]);
  l.barra([[d.c - 0.055, -0.45], [d.c - 0.055, 0.92]]);
  l.cercos("y", [0.08, 0.19], d.a + 0.03, d.b - 0.035);
  l.cota([d.b, 0.3], [d.b, -0.45], 5, "lb");
  l.cota([i.a, 0.325], [i.a, 0.92], 5, "ls");
  l.nota("izq", "Un cerco en cada quiebro", [i.a + 0.05, 0.28], [i.a + 0.05, 0.02]);
  l.nota("izq", "Cambio pequeño: la barra se dobla dentro del forjado, con pendiente de 1/6 como mucho", [i.b - 0.08, 0.15]);
  l.nota("der", "Cambio grande: esperas rectas ancladas en el tramo de abajo", [d.c - 0.055, 0.7]);
  l.nota("der", "Las de abajo que no siguen acaban con patilla bajo la cara del forjado", [d.b - 0.12, 0.255]);
  return l.dibujo(id, titulo, ["El doblado se hace en taller, nunca en la barra ya hormigonada. Con una pendiente de más de 1/12, los cercos del quiebro se calculan con el empuje de las barras (CE A19 §9.5.3(5)).", "lb y ls: anclaje y solape del cuadro de datos generales."]);
}

function coronacion(id: string, titulo: string, fachada: boolean): DetalleDibujado {
  const l = new Lapiz(25);
  const [a, b] = [-0.2, 0.2];
  l.vista([[a, -0.95], [b, -0.95], [b, 0], [a, 0]], [0], [2]);
  l.corte(fachada ? [[a, 0], [0.95, 0], [0.95, 0.3], [a, 0.3]] : [[-0.85, 0], [0.85, 0], [0.85, 0.3], [-0.85, 0.3]], fachada ? [1] : [1, 3]);
  l.junta([a, 0], [b, 0]);
  if (fachada) {
    // Las del pilar, hacia dentro del forjado; las del forjado bajan por la cara de fuera
    l.barra([[-0.145, -0.95], [-0.145, 0.235], [0.3, 0.235]]);
    l.barra([[0.145, -0.95], [0.145, 0.21], [0.5, 0.21]]);
    l.barra([[-0.168, -0.28], [-0.168, 0.262], [0.95, 0.262]]);
    l.barra([[-0.115, 0.17], [-0.115, 0.045], [0.95, 0.045]]);
  } else {
    l.barra([[-0.145, -0.95], [-0.145, 0.235], [-0.5, 0.235]]);
    l.barra([[0.145, -0.95], [0.145, 0.235], [0.5, 0.235]]);
    l.barra([[-0.85, 0.262], [0.85, 0.262]]);
    l.barra([[-0.85, 0.045], [0.85, 0.045]]);
  }
  jaula(l, a, b, [-0.86, -0.7, -0.54]);
  jaula(l, a, b, cada(-0.42, -0.05, 0.1));
  jaula(l, a, b, [0.09, 0.17]);
  l.cota([a, -0.42], [a, 0], 9, "≥ lado mayor");
  if (fachada) {
    l.nota("der", "Las del forjado o la viga bajan por la cara exterior del pilar, hasta anclarse", [0.7, 0.262]);
    l.nota("der", "Las del pilar, con patilla hacia el forjado", [0.45, 0.21]);
    l.nota("der", "Las de abajo entran en el pilar y se anclan", [0.7, 0.045]);
    l.nota("izq", "Su punta, lb desde donde empieza a trabajar", [-0.168, -0.2]);
  } else {
    l.nota("der", "Las del forjado o la viga pasan de lado a lado", [0.75, 0.262]);
    l.nota("der", "Las del pilar, con patilla hacia el forjado", [0.42, 0.235]);
  }
  l.nota("der", "Los cercos del pilar siguen dentro del nudo", [0.17, 0.09]);
  l.nota("der", "Cercos juntos bajo el forjado", [0.18, -0.22]);
  return l.dibujo(id, titulo, [
    "La patilla de las barras del pilar, la del cuadro de pilares; como mínimo, 10 Ø.",
    fachada ? "La armadura de arriba tiene que dar la vuelta a la esquina: es la que transmite el momento del forjado al pilar (CE A19 J.2.2)." : ESTRECHAS,
  ]);
}
export const coronacionInterior = (id: string, t: string) => coronacion(id, t, false);
export const coronacionFachada = (id: string, t: string) => coronacion(id, t, true);

export function cercosPilar(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(10);
  // Una sección con cerco y horquilla
  l.corte(rect(0, 0, 0.3, 0.45));
  const [x0, y0, x1, y1] = [0.035, 0.035, 0.265, 0.415];
  l.cerco(x0, y0, x1, y1);
  const e = 0.015;
  l.puntos([[x0 + e, y0 + e], [x1 - e, y0 + e], [x1 - e, y1 - e], [x0 + e, y1 - e], [x0 + e, 0.225], [x1 - e, 0.225]], 16);
  // La horquilla abraza las dos intermedias
  l.barra([[x0 + 0.06, 0.247], [x0 - 0.004, 0.247], [x0 - 0.004, 0.205], [x1 + 0.004, 0.205], [x1 + 0.004, 0.247], [x1 - 0.06, 0.247]], true);
  l.nota("izq", "Una barra en cada esquina, sujeta por el cerco", [x0 + e, y0 + e]);
  l.nota("izq", "Los ganchos, en una esquina distinta en cada cerco", [x0 + 0.03, y1 - 0.02]);
  l.nota("izq", "Horquilla o cerco interior", [x0 + 0.05, 0.205]);
  // Los dos ganchos, ampliados
  const gancho = (cx: number, cy: number, recto: boolean) => {
    const r = 0.026;
    const arco = (d: number, g0: number, g1: number): Vec2[] => Array.from({ length: 13 }, (_, i): Vec2 => { const g = ((g0 + ((g1 - g0) * i) / 12) * Math.PI) / 180; return [cx + d * Math.cos(g), cy + d * Math.sin(g)]; });
    l.linea("cercos", [[cx + r, cy - 0.12], [cx + r, cy], ...arco(r, 0, recto ? 90 : 135), recto ? [cx - 0.11, cy + r] : [cx - r * Math.SQRT1_2 - 0.075 * Math.SQRT1_2, cy + r * Math.SQRT1_2 - 0.075 * Math.SQRT1_2]]);
    l.puntos([[cx + 0.004, cy + 0.003]], 36);
  };
  gancho(0.56, 0.36, false);
  l.cota([0.56 - 0.018, 0.36 + 0.018], [0.56 - 0.071, 0.36 - 0.035], -4, "≥ 5 Ø; 5 cm");
  gancho(0.56, 0.1, true);
  l.cota([0.56, 0.126], [0.45, 0.126], -5, "≥ 10 Ø; 7 cm");
  l.nota("der", "Gancho a 135°", [0.586, 0.33]);
  l.nota("der", "Patilla a 90°", [0.586, 0.06]);
  return l.dibujo(id, titulo, [
    "Siempre una barra dentro del gancho o de la patilla (CE A19 §8.5). En zona sísmica, mejor cerrarlos con ganchos a 135° y 10 Ø de prolongación.",
    "Ninguna barra a más de 15 cm de otra sujeta por un cerco (CE A19 §9.5.3(6)).",
    "Mandril de doblado: 4 Ø hasta Ø16 y 7 Ø por encima (CE A19, tabla 8.1).",
  ]);
}

export function sobreMuro(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(25);
  // Alzado del muro, con el pilar encima
  l.vista([[-0.85, -1.05], [0.85, -1.05], [0.85, 0], [-0.85, 0]], [0, 1, 3]);
  l.vista([[-0.2, 0], [0.2, 0], [0.2, 1.05], [-0.2, 1.05]], [2], [0]);
  l.junta([-0.2, 0], [0.2, 0]);
  for (const x of [-0.7, -0.5, -0.3, 0.3, 0.5, 0.7]) l.barra([[x, -1.05], [x, -0.045]], true);
  for (const y of [-0.95, -0.75, -0.55, -0.35, -0.15]) l.barra([[-0.85, y], [0.85, y]], true);
  l.barra([[-0.85, -0.05], [0.85, -0.05]]);
  l.barra([[-0.85, -0.085], [0.85, -0.085]]);
  for (const s of [-1, 1]) {
    l.barra([[s * 0.145, -0.78], [s * 0.145, 0.65]]);
    l.barra([[s * 0.165, 0.025], [s * 0.165, 1.05]]);
  }
  jaula(l, -0.2, 0.2, [-0.65, -0.45, -0.25]);
  jaula(l, -0.2, 0.2, cada(0.06, 0.62, 0.095));
  jaula(l, -0.2, 0.2, [0.8, 0.96]);
  l.cota([0.2, 0.025], [0.2, 0.65], -7, "ls");
  l.cota([-0.2, -0.78], [-0.2, 0], 5, "lb");
  l.nota("der", "Barras del pilar", [0.165, 0.85]);
  l.nota("der", "Esperas del pilar, colocadas antes de hormigonar el muro", [0.145, -0.5]);
  l.nota("izq", "Cercos juntos en el solape", [-0.17, 0.35]);
  l.nota("izq", "Armadura de coronación del muro", [-0.6, -0.05]);
  l.nota("izq", "Cercos del pilar también en el anclaje", [-0.16, -0.45]);
  return l.dibujo(id, titulo, ["Si el pilar es más ancho que el muro, sus barras de fuera no caben en él: hay que ensanchar la coronación.", "lb y ls: anclaje y solape del cuadro de datos generales."]);
}

export function embebido(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(20);
  // En planta: el muro, con el pilar sobresaliendo por una cara
  l.corte([[-0.95, 0], [0.95, 0], [0.95, 0.3], [0.2, 0.3], [0.2, 0.42], [-0.2, 0.42], [-0.2, 0.3], [-0.95, 0.3]], [1, 7]);
  const [yi, ys] = [0.045, 0.255];
  l.barra([[-0.95, yi], [0.95, yi]]);
  l.barra([[-0.95, ys], [0.95, ys]]);
  const v: Vec2[] = [-0.85, -0.65, -0.45, -0.28, 0.28, 0.45, 0.65, 0.85].flatMap((x): Vec2[] => [[x, yi + 0.018], [x, ys - 0.018]]);
  l.puntos(v, 12);
  l.cerco(-0.16, 0.07, 0.16, 0.38);
  l.puntos([[-0.143, 0.087], [0.143, 0.087], [0.143, 0.363], [-0.143, 0.363], [-0.143, 0.22], [0.143, 0.22], [0, 0.087], [0, 0.363]], 20);
  l.nota("der", "La armadura horizontal del muro pasa por dentro del pilar", [0.55, ys], [0.6, yi]);
  l.nota("izq", "Barras y cercos del pilar, según su cuadro", [-0.143, 0.363]);
  l.nota("izq", "Barras verticales del muro", [-0.65, yi + 0.018]);
  return l.dibujo(id, titulo, ["El pilar y el muro se hormigonan a la vez.", "La horizontal del muro no se corta en el pilar: si hace falta, se solapa fuera de él."]);
}
