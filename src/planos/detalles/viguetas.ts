/** PL5: los detalles de los forjados de viguetas y de chapa colaborante, y los de punzonamiento (`docs/fem3d/planos.md` §21). Puro. */
import { lineaChapa } from "../../secciones/chapas.ts";
import type { Vec2 } from "../dibujo.ts";
import { cada, Lapiz, rect, type DetalleDibujado } from "./lapiz.ts";

/** El forjado dibujado: canto, capa, nervio e intereje. */
const [H, CAPA, N, S] = [0.3, 0.05, 0.12, 0.7];
/** El alto de la suela de la vigueta. */
const SUELA = 0.05;

/** Una viga cortada, con su cerco y sus barras. */
function viga(l: Lapiz, x0: number, x1: number, y0: number, y1: number, r = 0.035): void {
  l.cerco(x0 + r, y0 + r, x1 - r, y1 - r);
  const e = r + 0.016;
  l.puntos([[x0 + e, y0 + e], [x1 - e, y0 + e], [x1 - e, y1 - e], [x0 + e, y1 - e], [(x0 + x1) / 2, y0 + e], [(x0 + x1) / 2, y1 - e]], 16);
}
/** La vigueta vista de lado, con el fin de las bovedillas: de x0 (su punta) a x1, macizada hasta xm. */
function vigueta(l: Lapiz, x0: number, x1: number, xm: number): void {
  l.linea("viguetas", [[x1, SUELA], [x0, SUELA], [x0, 0]]);
  l.linea("casetones", [[xm, 0], [xm, H - CAPA]]);
  l.linea("casetones", [[xm, H - CAPA], [x1, H - CAPA]]);
}

export function viguetasTipo(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(20);
  const W = 1.1;
  const bov = [rect(-S + N / 2, 0, -N / 2, H - CAPA), rect(N / 2, 0, S - N / 2, H - CAPA)];
  l.corte([[-W, 0], [W, 0], [W, H], [-W, H]], [1, 3], [0], bov, [rect(-W, 0, -S - N / 2, H - CAPA), rect(S + N / 2, 0, W, H - CAPA)]);
  l.linea("forjados", [[-W, 0], [W, 0]]);
  for (const s of [-1, 1]) l.linea("forjados", [[s * W, H - CAPA], [s * (S + N / 2), H - CAPA], [s * (S + N / 2), 0]]);
  for (const x of [-S / 2, S / 2]) for (const y of [0.09, 0.17]) l.linea("casetones", [[x - S / 2 + N / 2 + 0.03, y], [x + S / 2 - N / 2 - 0.03, y]]);
  l.barra([[-W, H - 0.02], [W, H - 0.02]], true);
  for (const c of [-S, 0, S]) {
    l.linea("viguetas", [[c - N / 2, SUELA], [c + N / 2, SUELA]]);
    l.puntos([[c - 0.03, 0.028], [c + 0.03, 0.028]], 12);
    l.puntos([[c, H - 0.036]], 14);
    l.linea("cercos", [[c - 0.03, 0.03], [c, H - 0.1], [c + 0.03, 0.03]]);
  }
  l.cota([-S, 0], [0, 0], -6, "intereje");
  l.cota([-W, H], [-W, 0], -6, "canto");
  l.nota("der", "Mallazo de reparto en la capa de compresión", [0.98, H - 0.02]);
  l.nota("der", "Negativos, bajo el mallazo y sobre el nervio", [S, H - 0.036]);
  l.nota("der", "Bovedilla", [0.5, 0.13]);
  l.nota("der", "Vigueta, con su armadura inferior", [S + 0.03, 0.028]);
  l.nota("izq", "Capa de compresión", [-0.98, H - 0.04]);
  l.nota("izq", "Celosía o cercos", [-S - 0.012, 0.14]);
  return l.dibujo(id, titulo, ["Se hormigona de una vez con las vigas, con las bovedillas regadas. Los puntales y su retirada, los que pida el fabricante de la vigueta."]);
}

export function viguetasPlana(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(20);
  const B = 0.25;
  l.corte([[-1.25, 0], [1.25, 0], [1.25, H], [-1.25, H]], [1, 3]);
  viga(l, -B, B, 0, H);
  for (const s of [-1, 1]) {
    vigueta(l, s * (B + 0.05), s * 1.25, s * (B + 0.15));
    l.barra([[s * 1.25, 0.026], [s * (B + 0.065), 0.026]]);
    // La de conexión, solapada con la de la vigueta y anclada en la viga
    l.barra([[s * (B + 0.6), 0.072], [-s * 0.1, 0.072 + (s > 0 ? 0 : 0.018)]]);
  }
  l.barra([[-1.05, H - 0.034], [1.05, H - 0.034]]);
  l.barra([[-1.25, H - 0.018], [1.25, H - 0.018]], true);
  l.cota([B, 0], [B + 0.15, 0], -6, "macizo");
  l.nota("der", "Negativos según planta", [0.9, H - 0.034]);
  l.nota("der", "Barras de conexión: solapan con las de la vigueta y se anclan en la viga", [0.75, 0.072]);
  l.nota("der", "Inferior de la vigueta", [1.12, 0.026]);
  l.nota("izq", "Viga plana: sus cercos pasan entre las viguetas", [-0.215, 0.15]);
  l.nota("izq", "Fin de las bovedillas", [-B - 0.15, 0.18]);
  return l.dibujo(id, titulo, ["En una viga plana la vigueta no apoya en ella: queda colgada. Por eso su punta se maciza y las barras de conexión llevan el cortante hasta los cercos de la viga."]);
}

export function viguetasCanto(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(20);
  const [B, F] = [0.15, -0.25];
  l.corte([[-1.25, 0], [-B, 0], [-B, F], [B, F], [B, 0], [1.25, 0], [1.25, H], [-1.25, H]], [5, 7]);
  viga(l, -B, B, F, H);
  for (const s of [-1, 1]) {
    vigueta(l, s * (B - 0.05), s * 1.25, s * (B + 0.1));
    l.barra([[s * 1.25, 0.026], [s * 0.02, 0.026 + (s > 0 ? 0 : 0.02)]]);
  }
  l.barra([[-1.05, H - 0.034], [1.05, H - 0.034]]);
  l.barra([[-1.25, H - 0.018], [1.25, H - 0.018]], true);
  l.nota("der", "Negativos según planta, de vano a vano", [0.9, H - 0.034]);
  l.nota("der", "La vigueta entra en la viga; si no llega, apuntalada hasta que fragüe", [B - 0.03, 0.02]);
  l.nota("der", "Inferior, anclada dentro de la viga", [0.7, 0.026]);
  l.nota("izq", "Fin de las bovedillas, a unos centímetros de la viga", [-B - 0.1, 0.18]);
  l.nota("izq", "Viga de canto", [-0.115, -0.12]);
  return l.dibujo(id, titulo, ["El hormigón de la viga y el del forjado, de una vez. Entre la viga y la primera bovedilla, macizo."]);
}

export function viguetasExtremo(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(20);
  l.corte([[0, 0], [1.5, 0], [1.5, H], [0, H]], [1]);
  viga(l, 0, 0.3, 0, H);
  vigueta(l, 0.35, 1.5, 0.45);
  l.barra([[1.5, 0.026], [0.365, 0.026]]);
  l.barra([[0.9, 0.072], [0.05, 0.072], [0.05, 0.19]]);
  l.barra([[0.05, 0.12], [0.05, H - 0.034], [1.2, H - 0.034]]);
  l.barra([[0.03, H - 0.018], [1.5, H - 0.018]], true);
  l.cota([0, 0], [0.3, 0], -6, "viga o zuncho");
  l.nota("der", "Negativo, con patilla en la cara de fuera", [1.0, H - 0.034]);
  l.nota("der", "Barra de conexión, con patilla", [0.8, 0.072]);
  l.nota("der", "Inferior de la vigueta", [1.38, 0.026]);
  l.nota("izq", "El mallazo llega hasta el borde", [0.08, H - 0.018]);
  l.nota("izq", "Viga de borde, según planta", [0.035, 0.24]);
  return l.dibujo(id, titulo, ["Aunque la vigueta se calcule apoyada, el negativo del extremo se pone siempre: sin él, el forjado se fisura por arriba junto a la viga."]);
}

export function viguetasBorde(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(20);
  const W = 1.55;
  const b0 = rect(0.34, 0, 0.34 + S - N, H - CAPA);
  const x1 = 0.34 + S - N;
  l.corte([[0, 0], [W, 0], [W, H], [0, H]], [1], [], [b0], [rect(x1 + N, 0, W, H - CAPA)]);
  l.linea("forjados", [[W, H - CAPA], [x1 + N, H - CAPA], [x1 + N, 0]]);
  viga(l, 0, 0.3, 0, H);
  l.linea("viguetas", [[x1, SUELA], [x1 + N, SUELA]]);
  l.puntos([[x1 + 0.03, 0.028], [x1 + N - 0.03, 0.028]], 12);
  l.linea("cercos", [[x1 + 0.03, 0.03], [x1 + N / 2, H - 0.1], [x1 + N - 0.03, 0.03]]);
  l.barra([[0.03, 0.13], [0.03, H - 0.02], [W, H - 0.02]], true);
  l.barra([[0.05, 0.17], [0.05, H - 0.036], [0.95, H - 0.036]]);
  l.cota([0, 0], [0.3, 0], -6, "zuncho");
  l.nota("der", "Mallazo, doblado en el zuncho", [1.4, H - 0.02]);
  l.nota("der", "Primera vigueta", [x1 + N - 0.03, 0.028]);
  l.nota("der", "Bovedilla, contra el zuncho", [0.8, 0.12]);
  l.nota("izq", "Barras de atado del zuncho con el forjado", [0.05, 0.2]);
  l.nota("izq", "Zuncho de borde, según planta", [0.035, 0.08]);
  return l.dibujo(id, titulo, ["El borde paralelo a las viguetas también lleva zuncho: recoge el cerramiento y ata el forjado. Sin él, la carga de la fachada iría a la última vigueta."]);
}

export function viguetasBrochal(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(40);
  const [X, Y, bx, by, Z] = [2.1, 1.6, 0.8, 0.65, 0.25];
  l.vista([[-X, -Y], [X, -Y], [X, Y], [-X, Y]], [0, 1, 2, 3]);
  l.linea("huecos", rect(-bx, -by, bx, by), true);
  l.linea("huecos", [[-bx, -by], [bx, by]]);
  l.linea("huecos", [[-bx, by], [bx, -by]]);
  const n = 0.06;
  for (const x of [-1.75, 1.75]) for (const s of [-n, n]) l.linea("viguetas", [[x + s, -Y], [x + s, Y]]);
  for (const x of [-0.6, 0, 0.6]) for (const y of [-1, 1]) for (const s of [-n, n]) l.linea("viguetas", [[x + s, y * (by + Z)], [x + s, y * Y]]);
  // Los brochales van de zuncho a zuncho, y los zunchos siguen hasta las vigas
  for (const s of [-1, 1]) {
    l.linea("forjados", [[s * (bx + Z), -Y], [s * (bx + Z), Y]]);
    l.linea("forjados", [[s * bx, -Y], [s * bx, -by - Z]]);
    l.linea("forjados", [[s * bx, by + Z], [s * bx, Y]]);
    l.linea("forjados", [[-bx, s * (by + Z)], [bx, s * (by + Z)]]);
    for (const d of [0.04, Z - 0.04]) {
      l.barra([[-bx - Z + 0.04, s * (by + d)], [bx + Z - 0.04, s * (by + d)]]);
      l.barra([[s * (bx + d), -Y], [s * (bx + d), Y]]);
    }
    l.cercos("x", cada(-bx + 0.05, bx - 0.05, 0.15), s * (by + 0.02), s * (by + Z - 0.02));
  }
  l.nota("izq", "Brochal: recoge las viguetas que corta el hueco", [-0.35, by + 0.125]);
  l.nota("izq", "Viguetas cortadas, ancladas en el brochal", [-0.66, 1.3]);
  l.nota("der", "Zuncho a cada lado, de viga a viga: recibe los brochales", [bx + 0.125, 0.25]);
  l.nota("der", "Las del brochal pasan sobre las del zuncho y acaban con patilla", [bx + 0.2, -by - 0.04]);
  l.nota("der", "Vigueta corrida", [1.81, -1.2]);
  return l.dibujo(id, titulo, ["Un hueco que cabe entre dos viguetas no necesita brochal: basta quitar bovedillas y hormigonar un zuncho en su contorno."]);
}

/** Un perfil en doble T cortado: centro del ala de arriba, alto, ancho y espesores. */
function dobleT(l: Lapiz, x: number, y: number, h: number, b: number, tf = 0.012, tw = 0.008): void {
  l.acero([[x - b / 2, y], [x + b / 2, y], [x + b / 2, y - tf], [x + tw / 2, y - tf], [x + tw / 2, y - h + tf], [x + b / 2, y - h + tf], [x + b / 2, y - h], [x - b / 2, y - h], [x - b / 2, y - h + tf], [x - tw / 2, y - h + tf], [x - tw / 2, y - tf], [x - b / 2, y - tf]]);
}

export function viguetasMetalicas(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(15);
  const [W, h, T] = [0.85, 0.18, 0.06];
  l.corte([[-W, 0], [W, 0], [W, T], [-W, T]], [1, 3]);
  for (const x of [-0.4, 0.4]) dobleT(l, x, 0, h, 0.09);
  // El entrevigado, apoyado en las alas de abajo
  for (const [a, b] of [[-0.4, 0.4]] as const) {
    l.linea("casetones", rect(a + 0.02, -h + 0.014, b - 0.02, -0.004), true);
    for (const y of [-0.115, -0.06]) l.linea("casetones", [[a + 0.05, y], [b - 0.05, y]]);
  }
  for (const s of [-1, 1]) l.linea("casetones", [[s * W, -h + 0.014], [s * 0.42, -h + 0.014], [s * 0.42, -0.004], [s * W, -0.004]]);
  l.barra([[-W, 0.035], [W, 0.035]]);
  l.fila([-0.7, 0.044], [0.7, 0.044], 6, 6);
  l.cota([-0.4, -h], [0.4, -h], -6, "intereje");
  l.nota("der", "Capa de hormigón, con su mallazo", [0.72, 0.035]);
  l.nota("der", "Entrevigado: bovedilla, rasilla o tablero", [0.55, -0.09]);
  l.nota("izq", "Vigueta metálica, según planta", [-0.44, -0.006]);
  l.nota("izq", "El ala de arriba queda sujeta por la capa: no vuelca", [-0.42, -0.002]);
  return l.dibujo(id, titulo, ["El programa cuenta el peso de la capa, no que trabaje con la vigueta. Para que trabaje hacen falta conectores.", "La unión de cada vigueta con su viga se calcula aparte."]);
}

export function chapaApoyo(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(12);
  const [T, C, W] = [0.12, 0.059, 0.72];
  // A lo largo de los nervios, sobre una viga interior
  l.corte([[-W, 0], [W, 0], [W, T], [-W, T]], [1, 3], [0]);
  for (const s of [-1, 1]) {
    l.linea("forjados", [[s * W, 0], [s * 0.012, 0]]);
    l.linea("casetones", [[s * W, C], [s * 0.012, C]]);
  }
  dobleT(l, 0, -0.003, 0.24, 0.12, 0.012, 0.008);
  // Los tornillos o clavos de fijación
  for (const s of [-1, 1]) l.linea("forjados", rect(s * 0.036 - 0.006, 0.002, s * 0.036 + 0.006, 0.012), true);
  l.barra([[-W, T - 0.026], [W, T - 0.026]], true);
  l.fila([-0.62, T - 0.034], [0.62, T - 0.034], 7, 6);
  l.barra([[-0.55, T - 0.045], [0.55, T - 0.045]]);
  l.cota([-0.06, -0.243], [0.06, -0.243], -5, "apoyo");
  l.nota("der", "Mallazo en todo el forjado", [0.66, T - 0.026]);
  l.nota("der", "Negativos, sobre los nervios", [0.42, T - 0.045]);
  l.nota("der", "Chapa, a tope con la siguiente y con los nervios alineados", [0.3, 0]);
  l.nota("izq", "Fijación de la chapa a la viga", [-0.036, 0.01]);
  l.nota("izq", "Viga", [-0.004, -0.13]);
  // El borde
  const y = -0.62;
  const F = lineaChapa({ alto: 58.8, paso: 205, nervio: 58, hueco: 34 }, 900).map(([a, b]): Vec2 => [-0.45 + a / 1000, y + b / 1000]);
  l.P.push({ tipo: "rayado", capa: "rayado", anillos: [[...F, [0.45, y + T], [-0.45, y + T]]], angulo: 45, paso: 1.6 });
  l.linea("forjados", F);
  l.linea("forjados", [[-0.47, y - 0.002], [-0.47, y + T], [0.45, y + T]]);
  l.linea("forjados", [[-0.47, y - 0.002], [-0.3, y - 0.002]]);
  l.rotura([0.45, y + 0.02], [0.45, y + T]);
  l.barra([[-0.44, y + T - 0.026], [0.45, y + T - 0.026]], true);
  l.nota("izq", "Remate de borde, fijado a la viga", [-0.47, y + 0.08]);
  l.nota("der", "A través de los nervios", [0.36, y + 0.09]);
  return l.dibujo(id, titulo, ["El apoyo mínimo, las fijaciones, los puntales y el remate, los de la ficha del fabricante, que es la que manda.", "Sin acopiar material ni descargar el hormigón en montón en el centro del vano."]);
}

// ─── Punzonamiento ──────────────────────────────────────────────────────────────────────────

export function punzCercos(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(25);
  const P = 0.15;
  // En planta: cada perímetro, con sus ramas repartidas a lo largo de él
  const c = 1.4;
  l.linea("forjados", rect(-P, c - P, P, c + P), true);
  l.P.push({ tipo: "rayado", capa: "rayado", anillos: [rect(-P, c - P, P, c + P)], angulo: 45, paso: 1.1 });
  const radios = [0.12, 0.3, 0.48];
  for (const r of radios) {
    const p: Vec2[] = [];
    for (const [cx, cy, a0] of [[P, P, 0], [-P, P, 90], [-P, -P, 180], [P, -P, 270]] as const) for (const a of [0, 30, 60, 90]) p.push([cx + r * Math.cos(((a0 + a) * Math.PI) / 180), c + cy + r * Math.sin(((a0 + a) * Math.PI) / 180)]);
    l.linea("reparto", p, true);
    // Las ramas, a distancias iguales
    const tramos = p.map((q, i) => [q, p[(i + 1) % p.length]!] as const);
    const L = tramos.reduce((s, [a, b]) => s + Math.hypot(b[0] - a[0], b[1] - a[1]), 0);
    const n = Math.round(L / 0.2);
    for (let i = 0; i < n; i++) {
      let t = (i * L) / n;
      for (const [a, b] of tramos) {
        const w = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (t <= w) {
          l.puntos([[a[0] + ((b[0] - a[0]) * t) / w, a[1] + ((b[1] - a[1]) * t) / w]], 12);
          break;
        }
        t -= w;
      }
    }
  }
  l.nota("der", "Perímetros de cercos según planta, con las ramas repartidas por igual en cada uno", [P + 0.48, c + 0.05]);
  l.nota("izq", "Pilar", [-P, c]);
  // En sección
  l.corte([[-1.05, 0], [-P, 0], [-P, -0.3], [P, -0.3], [P, 0], [1.05, 0], [1.05, 0.3], [P, 0.3], [P, 0.55], [-P, 0.55], [-P, 0.3], [-1.05, 0.3]], [2, 5, 8, 11]);
  l.barra([[-1.05, 0.268], [1.05, 0.268]]);
  l.barra([[-1.05, 0.032], [1.05, 0.032]]);
  for (const s of [-1, 1]) for (const r of radios) l.linea("cercos", [[s * (P + r) - 0.03, 0.262], [s * (P + r), 0.278], [s * (P + r), 0.024], [s * (P + r) + 0.03, 0.024]]);
  l.cota([P, 0], [P + radios[0]!, 0], -6, "s0");
  l.cota([P + radios[0]!, 0], [P + radios[1]!, 0], -6, "sr");
  l.nota("der", "Superior, en las dos direcciones", [0.95, 0.268]);
  l.nota("der", "Cercos: abrazan la superior y la inferior", [P + radios[2]!, 0.14]);
  l.nota("izq", "Inferior: dos barras, al menos, cruzan el pilar en cada dirección", [-0.8, 0.032]);
  return l.dibujo(id, titulo, ["s0, de la cara del pilar al primero: entre 0,3 d y 0,5 d. sr, entre perímetros: 0,75 d como mucho. Entre ramas de un perímetro: 1,5 d, y 2 d fuera del crítico (CE A19 §9.4.3)."]);
}

export function punzCruceta(id: string, titulo: string): DetalleDibujado {
  const l = new Lapiz(20);
  const [A, u, c] = [0.75, 0.04, 1.05];
  // En planta: dos perfiles en U a cada lado del pilar, en las dos direcciones
  l.vista([[-1, c - 0.85], [1, c - 0.85], [1, c + 0.85], [-1, c + 0.85]], [0, 1, 2, 3]);
  for (const s of [-1, 1]) {
    const [y0, y1] = [0.11, 0.11 + u];
    l.linea("forjados", rect(-A, c + Math.min(s * y0, s * y1), A, c + Math.max(s * y0, s * y1)), true);
    for (const t of [-1, 1]) l.linea("forjados", rect(Math.min(s * y0, s * y1), c + Math.min(t * 0.15, t * A), Math.max(s * y0, s * y1), c + Math.max(t * 0.15, t * A)), true);
  }
  for (const s of [-1, 1]) l.acero(rect(-0.1, c + s * 0.1 - (s > 0 ? 0.014 : 0), 0.1, c + s * 0.1 + (s > 0 ? 0 : 0.014)));
  l.acero(rect(-0.005, c - 0.086, 0.005, c + 0.086));
  l.nota("der", "Cruceta: dos perfiles por dirección, a los lados del pilar", [0.6, c + 0.13]);
  l.nota("der", "Los de una dirección pasan; los de la otra se sueldan a ellos", [0.13, c - 0.4]);
  l.nota("izq", "Pilar metálico", [-0.09, c + 0.09]);
  // En sección
  const [h, y] = [0.3, -0.1];
  l.corte([[-1, y - h], [1, y - h], [1, y], [-1, y]], [1, 3]);
  l.linea("forjados", rect(-A, y - 0.215, A, y - 0.075), true);
  l.linea("forjados", [[-A, y - 0.085], [A, y - 0.085]]);
  l.linea("forjados", [[-A, y - 0.205], [A, y - 0.205]]);
  l.acero(rect(-0.2, y - h - 0.02, 0.2, y - h));
  for (const s of [-1, 1]) l.linea("forjados", [[s * 0.1, y - h - 0.02], [s * 0.1, y - h - 0.25]]);
  l.rotura([-0.1, y - h - 0.25], [0.1, y - h - 0.25]);
  l.barra([[-1, y - 0.032], [1, y - 0.032]]);
  l.barra([[-1, y - h + 0.032], [1, y - h + 0.032]]);
  l.nota("der", "Superior de la losa, por encima de la cruceta", [0.9, y - 0.032]);
  l.nota("der", "Cruceta, dentro del canto y con su recubrimiento", [A - 0.05, y - 0.14]);
  l.nota("izq", "Placa bajo la losa, soldada al pilar", [-0.2, y - h - 0.01]);
  l.nota("izq", "Inferior, pasante", [-0.9, y - h + 0.032]);
  return l.dibujo(id, titulo, ["El programa comprueba la placa, no la cruceta: sus perfiles y sus soldaduras se calculan aparte.", "Si el pilar sigue por encima, la continuidad entre los dos tramos se resuelve con las placas."]);
}
