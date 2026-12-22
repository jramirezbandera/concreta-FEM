/**
 * Fase PA (`docs/fem3d/comprobaciones.md` §8.51): la placa con la que una losa se apoya en un pilar de
 * acero (o el pilar en la losa), que es el área cargada de su punzonamiento.
 *
 * El módulo de punzonamiento de Concreta, en su modo de pilar metálico, toma la placa como área cargada y
 * deja a mano lo demás. Lo que falta para poder hacerlo va aquí:
 *
 *  - **El espesor.** La placa entera carga sólo si es bastante rígida: su presión p flecta la parte que
 *    queda a c de la chapa del perfil, y con el criterio de las bases de pilares (CE Anejo 26 §6.2.5,
 *    c = t·√(fy/(3·p·γM0))) hace falta t ≥ c·√(3·p/fyd). c es la mayor distancia de un punto de la
 *    placa al perfil: el vuelo por fuera de su caja o, por dentro, la mitad de lo libre entre sus
 *    chapas; en un I, el borde de la placa frente al alma, hasta la punta de las alas. En un tubo redondo, hasta la esquina de la placa.
 *  - **La presión** (kN repartidos en la placa): V/A más la de la parte k del momento que se pasa por
 *    cortante (la k de la tabla A19.6.1, la misma de β), lineal; ≤ 2/3·fcd (βj de §6.2.5(7), sin contar
 *    el confinamiento).
 *  - **La placa junto a un borde** se corta en él: sólo carga lo que queda sobre la losa.
 *
 * No se comprueban la soldadura del perfil a la placa ni los anclajes que pasan el momento.
 */
import type { Material, Seccion, Vec2 } from "../compilador/fisico.ts";
import { GAMMA_M0, gradoAcero, type GradoAcero } from "./acero/perfil.ts";
import { textoPlaca, type PlacaPunzonamiento } from "./armado.ts";

/** Un pilar de acero, para su placa: la caja del perfil y lo más lejos que queda un punto de dentro de sus chapas, m. */
export interface PerfilPlaca {
  /** Caja del perfil: h según el canto (ez) y b según el ancho (ey). En un tubo redondo, su diámetro. */
  h: number;
  b: number;
  redondo: boolean;
  /** La mayor distancia a la chapa de un punto de dentro de la caja. */
  interior: number;
  /** En un perfil en I: medio alto libre entre las alas y medio espesor del alma (lo que asoma de la placa frente al alma). */
  alas?: { libre: number; alma: number };
  /** null: el acero no es S275 ni S355 (no se comprueba). */
  grado: GradoAcero | null;
  /** El id del acero del perfil. */
  acero: string;
  /** Un perfil sin dos ejes de simetría (un UPN solo, un angular): su placa no se comprueba. */
  asimetrico?: true;
}

export function perfilPlaca(s: Seccion, m: Material | undefined): PerfilPlaca | null {
  if (s.forma !== "I" && s.forma !== "perfil") return null;
  const [h, b, tf, tw] = [s.perfil.h * 1e-3, s.perfil.b * 1e-3, s.perfil.tf * 1e-3, s.perfil.tw * 1e-3];
  if (!(h > 0 && b > 0 && tf > 0 && tw > 0)) return null;
  const comun = { h, b, redondo: false, grado: m ? gradoAcero(m) : null, acero: s.material };
  // Entre las alas de un I: a la más cercana de las dos cosas, el ala (medio alto) o el alma (medio ancho)
  if (s.forma === "I") return { ...comun, interior: Math.min((h - 2 * tf) / 2, (b - tw) / 2), alas: { libre: (h - 2 * tf) / 2, alma: tw / 2 } };
  if (s.serie === "CHS") return { ...comun, b: h, redondo: true, interior: h / 2 - tw };
  if (s.serie === "SHS" || s.serie === "RHS" || s.serie === "2UPN") return { ...comun, interior: Math.min(h / 2 - tf, b / 2 - tw) };
  return { ...comun, interior: 0, asimetrico: true };
}

/** Límite elástico de una chapa según su espesor (EN 10025-2), MPa. */
export const fyChapa = (g: GradoAcero, t: number): number => (g === "S275" ? 275 : 355) - (t > 63 ? 30 : t > 40 ? 20 : t > 16 ? 10 : 0);

/** Por qué una placa no vale para un perfil; null si vale. */
export function placaNoVale(p: PerfilPlaca, placa: PlacaPunzonamiento, seccion: string): string | null {
  if (p.asimetrico) return `la placa de un perfil sin dos ejes de simetría (${seccion}) no se comprueba`;
  if (!p.grado) return `el acero ${p.acero} no es S275 ni S355 (el grado se lee de su id): la placa no se comprueba`;
  if (placa.a < 1000 * p.h - 1e-6 || placa.b < 1000 * p.b - 1e-6) return `la placa ${textoPlaca(placa)} es menor que el perfil ${seccion} (${Math.round(1000 * p.h)} × ${Math.round(1000 * p.b)} mm)`;
  return null;
}

/** La mayor distancia de un punto de la placa al perfil, mm. */
export function vueloPlaca(p: PerfilPlaca, placa: Pick<PlacaPunzonamiento, "a" | "b">): number {
  const fuera = p.redondo ? Math.hypot(placa.a / 2, placa.b / 2) - 500 * p.h : Math.max(placa.a / 2 - 500 * p.h, placa.b / 2 - 500 * p.b);
  // Frente al alma, el borde de la placa queda más lejos que el vuelo: a la punta de las alas o al alma
  if (p.alas) return Math.max(fuera, Math.min(Math.hypot(Math.max(0, placa.b / 2 - 500 * p.b), 1000 * p.alas.libre), placa.b / 2 - 1000 * p.alas.alma));
  return Math.max(fuera, 1000 * p.interior);
}

/** Lo que queda de la placa sobre la losa, en sus ejes (mm desde el centro): [u0, u1] según a y [v0, v1] según b. */
export interface PlacaApoyada {
  u: [number, number];
  v: [number, number];
}

/** La placa cortada en los bordes: `distancias` (m) de sus cuatro caras, en el orden [+ez, −ez, +ey, −ey] (negativa, la cara queda fuera). */
export function placaApoyada(placa: Pick<PlacaPunzonamiento, "a" | "b">, distancias: readonly number[]): PlacaApoyada {
  const corte = (i: number) => 1000 * Math.min(0, distancias[i]!);
  return { u: [-placa.a / 2 - corte(1), placa.a / 2 + corte(0)], v: [-placa.b / 2 - corte(3), placa.b / 2 + corte(2)] };
}

/**
 * La mayor presión bajo la placa, MPa: la carga V (kN) y sus momentos E = V·e respecto al centro de la
 * placa, según u y v (kN·m; parte estática y amplitud), de los que la placa pasa la parte k.
 */
export function presionPlaca(x: PlacaApoyada, V: number, E: readonly [Vec2, Vec2], k: (r: number) => number): number {
  const [a, b] = [x.u[1] - x.u[0], x.v[1] - x.v[0]];
  if (!(a > 0 && b > 0)) return Infinity;
  const [cu, cv] = [(x.u[0] + x.u[1]) / 2, (x.v[0] + x.v[1]) / 2];
  // Los momentos, respecto al centro de lo que apoya (kN·mm)
  const [mu, mv] = [Math.abs(1000 * E[0][0] - V * cu) + 1000 * E[0][1], Math.abs(1000 * E[1][0] - V * cv) + 1000 * E[1][1]];
  return 1000 * (V / (a * b) + (6 * k(a / b) * mu) / (a * a * b) + (6 * k(b / a) * mv) / (a * b * b));
}

/** El espesor que hace falta con una presión p (MPa), mm. */
export const espesorNecesario = (vuelo: number, p: number, grado: GradoAcero, t: number): number => vuelo * Math.sqrt((3 * p * GAMMA_M0) / fyChapa(grado, t));

/** Espesores de chapa y vuelos mínimos (por fuera del perfil) que se prueban al proponer, mm. */
export const ESPESORES_PLACA = [15, 20, 25, 30, 35, 40, 50] as const;
const VUELOS = [50, 75, 100, 125, 150, 175, 200, 225, 250] as const;
/** Hasta este vuelo, mejor una placa mayor que unos cercos; a partir de él, al revés, mm. */
export const VUELO_HABITUAL = 150;

/** Los lados de placa que se prueban con unos perfiles, de menor a mayor: múltiplos de 50 mm; `grande`, los de más de `VUELO_HABITUAL`. */
export function ladosPlaca(ps: readonly PerfilPlaca[]): { a: number; b: number; grande: boolean }[] {
  const [h, b] = [1000 * Math.max(...ps.map((p) => p.h)), 1000 * Math.max(...ps.map((p) => p.b))];
  const redondo = (x: number) => 50 * Math.ceil(x / 50 - 1e-6);
  const r: { a: number; b: number; grande: boolean }[] = [];
  for (const v of VUELOS) {
    const x = { a: redondo(h + 2 * v), b: redondo(b + 2 * v), grande: v > VUELO_HABITUAL };
    if (!r.some((y) => y.a === x.a && y.b === x.b)) r.push(x);
  }
  return r;
}
