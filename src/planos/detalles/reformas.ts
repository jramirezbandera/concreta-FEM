/** PL5: los detalles de las obras de reforma (`docs/fem3d/planos.md` §21). Nunca salen solos. Puro. */
import type { Vec2 } from "../dibujo.ts";
import { cada, Lapiz, rect, type DetalleDibujado } from "./lapiz.ts";
import { escuadria, fabrica } from "./madera.ts";

/** Hormigón que ya estaba: su contorno y un rayado más abierto. */
function existente(l: Lapiz, a: readonly Vec2[], rotos: readonly number[] = [], sin: readonly number[] = []): void {
  l.P.push({ tipo: "rayado", capa: "rayado", anillos: [[...a]], angulo: 135, paso: 2.6 });
  l.vista(a, rotos, sin);
}

export function reformaCargadero(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(20);
  // El alzado: el hueco, con los perfiles que entran a cada lado
  const [W, b, h, e] = [0.95, 0.6, 0.2, 0.25];
  l.vista([[-W, -0.75], [-b, -0.75], [-b, 0], [b, 0], [b, -0.75], [W, -0.75], [W, 0.55], [-W, 0.55]], [0, 4, 5, 6, 7]);
  for (const y of cada(-0.7, 0.5, 0.1)) for (const [x0, x1] of y < 0 ? [[-W, -b], [b, W]] : y < h ? [[-W, -b - e], [b + e, W]] : [[-W, W]]) l.linea("casetones", [[x0!, y], [x1!, y]]);
  l.linea("forjados", rect(-b - e, 0, b + e, h), true);
  for (const y of [0.012, h - 0.012]) l.linea("forjados", [[-b - e, y], [b + e, y]]);
  for (const x of [-0.65, -0.22, 0.22, 0.65]) l.P.push({ tipo: "circulo", capa: "forjados", c: [x, h / 2], r: 0.014 });
  for (const s of [-1, 1]) l.P.push({ tipo: "rayado", capa: "rayado", anillos: [rect(Math.min(s * b, s * (b + e)), -0.05, Math.max(s * b, s * (b + e)), 0)], angulo: 45, paso: 0.7 });
  for (const s of [-1, 1]) l.linea("forjados", rect(Math.min(s * b, s * (b + e)), -0.05, Math.max(s * b, s * (b + e)), 0), true);
  l.cota([-b - e, 0], [-b, 0], -7, "entrega");
  l.cota([-b, -0.6], [b, -0.6], -3, "hueco");
  l.nota("izq", "Dado de reparto bajo cada apoyo", [-b - e + 0.03, -0.025]);
  l.nota("izq", "Muro existente", [-0.85, 0.42]);
  l.nota("izq", "Un perfil en cada cara, metido en su roza", [-0.75, 0.15]);
  // La sección
  const c = 1.35;
  fabrica(l, c - 0.14, h + 0.02, c + 0.14, 0.55, [2], 0.1);
  l.P.push({ tipo: "rayado", capa: "rayado", anillos: [rect(c - 0.14, h, c + 0.14, h + 0.02)], angulo: 0, paso: 0.6 });
  fabrica(l, c - 0.055, 0, c + 0.055, h, [], 0.1);
  for (const s of [-1, 1]) {
    const q = (x: number) => c + s * x;
    l.acero([[q(0.14), 0], [q(0.06), 0], [q(0.06), h], [q(0.14), h], [q(0.14), h - 0.012], [q(0.069), h - 0.012], [q(0.069), 0.012], [q(0.14), 0.012]]);
  }
  l.linea("armadura", [[c - 0.09, h / 2], [c + 0.09, h / 2]]);
  l.nota("der", "Retacado con mortero sin retracción, a presión", [c + 0.13, h + 0.01]);
  l.nota("der", "Pasadores que cosen los dos perfiles", [c + 0.085, h / 2]);
  l.nota("der", "Perfil, protegido del fuego", [c + 0.13, 0.006]);
  return l.dibujo(id, titulo, ["Por este orden: apear el forjado a los dos lados; una roza y su perfil; retacar y esperar; la otra; coserlos; y sólo entonces abrir el hueco, de arriba abajo.", "Si el hueco es grande, el muro pierde rigidez: se cierra un marco con jambas y umbral."]);
}

export function reformaAnclaje(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(10);
  existente(l, [[-0.35, -0.42], [0.35, -0.42], [0.35, 0], [-0.35, 0]], [0, 1, 3], [2]);
  l.corte([[-0.16, 0], [0.16, 0], [0.16, 0.42], [-0.16, 0.42]], [2], [0]);
  l.linea("forjados", [[-0.35, 0], [-0.16, 0]]);
  l.linea("forjados", [[0.16, 0], [0.35, 0]]);
  l.junta([-0.16, 0], [0.16, 0]);
  for (const s of [-1, 1]) {
    l.P.push({ tipo: "relleno", capa: "casetones", anillos: [rect(s * 0.1 - 0.012, -0.27, s * 0.1 + 0.012, 0)] });
    l.linea("huecos", rect(s * 0.1 - 0.012, -0.27, s * 0.1 + 0.012, 0), true);
    l.barra([[s * 0.1, -0.262], [s * 0.1, 0.3]]);
    l.barra([[s * 0.1 - s * 0.018, 0.025], [s * 0.1 - s * 0.018, 0.42]], true);
  }
  l.cercos("y", [0.06, 0.16, 0.26, 0.36], -0.125, 0.125);
  l.cota([0.112, -0.27], [0.112, 0], -13, "anclaje");
  l.nota("izq", "Barras nuevas, solapadas con las ancladas", [-0.082, 0.34]);
  l.nota("izq", "Superficie picada, limpia y húmeda", [-0.14, 0.0]);
  l.nota("izq", "Hormigón existente", [-0.25, -0.33]);
  l.nota("der", "Barra corrugada anclada", [0.1, 0.12]);
  l.nota("der", "Resina o mortero de anclaje, hasta la boca del taladro", [0.11, -0.05]);
  return l.dibujo(id, titulo, ["Taladrar, soplar y cepillar; repetirlo; y rellenar desde el fondo. Un taladro con polvo no ancla.", "El diámetro del taladro, el largo y los tiempos, los de la ficha del producto. Antes de taladrar se localizan las barras que hay."]);
}

export function reformaEncamisado(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(10);
  const [a, t] = [0.15, 0.1];
  const A = a + t;
  // En planta
  l.P.push({ tipo: "rayado", capa: "rayado", anillos: [rect(-A, -A, A, A), rect(-a, -a, a, a)], angulo: 45, paso: 1.6 });
  l.linea("forjados", rect(-A, -A, A, A), true);
  l.P.push({ tipo: "rayado", capa: "rayado", anillos: [rect(-a, -a, a, a)], angulo: 135, paso: 2.6 });
  for (const [p, q] of [[[-a, -a], [a, -a]], [[a, -a], [a, a]], [[a, a], [-a, a]], [[-a, a], [-a, -a]]] as [Vec2, Vec2][]) l.junta(p, q);
  // Lo que ya había
  l.linea("pilaresDebajo", rect(-a + 0.03, -a + 0.03, a - 0.03, a - 0.03), true);
  for (const x of [-1, 1]) for (const y of [-1, 1]) l.P.push({ tipo: "circulo", capa: "simbolos", c: [x * (a - 0.043), y * (a - 0.043)], r: 0.008 });
  const e = A - 0.035;
  l.cerco(-e, -e, e, e);
  const p = e - 0.014;
  l.puntos([[-p, -p], [p, -p], [p, p], [-p, p], [0, p], [0, -p], [p, 0], [-p, 0]], 16);
  l.cota([-A, -A], [-a, -A], -7, "camisa");
  l.nota("der", "Barras nuevas: pasan el forjado en taladros junto al pilar", [p, 0]);
  l.nota("der", "Cercos nuevos, cerrados", [e, -0.12]);
  l.nota("izq", "Pilar existente, con las aristas picadas", [-a + 0.01, 0.06]);
  l.nota("izq", "Sus barras y sus cercos se descubren sólo si están oxidados", [-a + 0.043, -a + 0.043]);
  l.nota("izq", "Hormigón nuevo, muy fluido, o mortero de reparación", [-A + 0.02, 0.17]);
  return l.dibujo(id, titulo, ["Antes se descarga el pilar con puntales: la camisa sólo toma la carga que llega después. El pilar queda más rígido y atrae más sismo: se calcula con su sección nueva.", "La camisa sigue hasta la cimentación, o se comprueba el pilar donde acaba."]);
}

export function reformaCapa(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(12);
  const [W, h, t] = [0.85, 0.2, 0.06];
  for (const x of [-0.45, 0.15, 0.75]) escuadria(l, x - 0.06, -h, x + 0.06, 0);
  // La tablazón que había, la lámina y la capa nueva
  l.linea("forjados", rect(-W, 0, W, 0.022), true);
  for (const x of cada(-0.75, 0.75, 0.15)) l.linea("casetones", [[x, 0], [x, 0.022]]);
  l.linea("reparto", [[-W, 0.026], [W, 0.026]]);
  l.corte([[-W, 0.03], [W, 0.03], [W, 0.03 + t], [-W, 0.03 + t]], [1, 3]);
  l.barra([[-W, 0.062], [W, 0.062]], true);
  l.fila([-0.72, 0.069], [0.72, 0.069], 9, 6);
  for (const x of [-0.45, 0.15, 0.75]) {
    l.linea("armadura", [[x, -0.09], [x, 0.066]]);
    l.linea("armadura", [[x - 0.012, 0.066], [x + 0.012, 0.066]]);
  }
  l.cota([-0.45, -h], [0.15, -h], -6, "intereje");
  l.nota("der", "Capa de hormigón nueva, con mallazo", [0.6, 0.075]);
  l.nota("der", "Lámina: la madera no toma el agua del hormigón", [0.5, 0.026]);
  l.nota("der", "Tablazón existente, de encofrado", [0.38, 0.011]);
  l.nota("izq", "Conectores: sin ellos, la capa sólo pesa", [-0.45, -0.05]);
  l.nota("izq", "Vigueta existente, sana y saneada en sus apoyos", [-0.49, -0.16]);
  return l.dibujo(id, titulo, ["Las viguetas se apean hasta que la capa fragua: así el peso nuevo ya lo lleva la sección mixta. La capa entra en los muros o se ancla a ellos.", "Los conectores, más juntos hacia los apoyos. Se calculan aparte: el programa cuenta la capa como peso."]);
}

export function reformaRecalce(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(40);
  // El alzado del cimiento, por bataches
  const [W, z, r] = [2.0, 0.5, 0.6];
  l.vista([[-W, 0], [W, 0], [W, 0.6], [-W, 0.6]], [1, 3], [0]);
  for (const y of cada(0.12, 0.48, 0.12)) l.linea("casetones", [[-W, y], [W, y]]);
  existente(l, [[-W, -z], [W, -z], [W, 0], [-W, 0]], [1, 3]);
  const anchos = 4;
  const w = (2 * W) / anchos;
  const orden = ["1", "3", "2", "1"];
  for (let i = 0; i < anchos; i++) {
    const [x0, x1] = [-W + i * w, -W + (i + 1) * w];
    if (orden[i] === "1") {
      l.corte(rect(x0, -z - r, x1, -z - 0.06), []);
      l.P.push({ tipo: "rayado", capa: "rayado", anillos: [rect(x0, -z - 0.06, x1, -z)], angulo: 0, paso: 0.5 });
    }
    else l.linea("pilaresDebajo", rect(x0, -z - r, x1, -z), true);
    if (orden[i] !== "1") l.texto(orden[i]!, [(x0 + x1) / 2, -z - r / 2], { negrita: true, h: 3 });
  }
  for (const x of [-W + w / 2, W - w / 2]) {
    l.texto("1", [x, -z - r - 0.14], { negrita: true, h: 3 });
  }
  l.cota([-W, -z - r], [-W + w, -z - r], -10, "batache");
  l.nota("izq", "Muro y cimiento existentes", [-1.8, -0.25]);
  l.nota("izq", "Primeros bataches: con los de los lados aún en su sitio", [-1.85, -z - 0.35]);
  l.nota("der", "Retacado con mortero sin retracción, entre el nuevo y el viejo", [1.7, -z - 0.03]);
  l.nota("der", "Esperas a los lados, para el batache siguiente", [1.05, -z - 0.45]);
  for (const x of [-1.0, 1.0]) for (const y of [-z - 0.15, -z - 0.45]) l.barra([[x - 0.3, y], [x + 0.3, y]]);
  return l.dibujo(id, titulo, ["El número es el orden. Nunca dos contiguos a la vez, ni uno nuevo hasta que el de al lado haya fraguado y esté retacado.", "Con el muro apeado, y con testigos en las grietas mientras dura la obra."]);
}
