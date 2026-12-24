/**
 * CO4-9 (`docs/fem3d/comprobaciones.md` §8.63): el punzonamiento de una losa en la punta libre de un muro.
 *
 * El CE Anejo 19 §6.4 no dice cómo se comprueba. Se aplica su método (tensión en un perímetro a 2·d,
 * vRd,c, vRd,cs y vRd,max) con las tres reglas que para las puntas de muro da el anejo nacional alemán de
 * la EN 1992-1-1, de la que el Anejo 19 es la versión española:
 *
 *  - **El área cargada** no es el muro entero, sino lo que hay junto a la punta: de frente, b1 = mín(b; 3·d),
 *    y a lo largo de cada cara del muro, a1/2 con a1 = mín(a; 2·b; 6·d − b1) (figura NA.6.12.1). El perímetro
 *    crítico es una «U» abierta hacia el muro: b1 + a1 + 2·π·d.
 *  - **β = 1,35** (§6.4.3(6)). Si por un lado el muro no tiene losa (corre por el borde del forjado o por el de
 *    un hueco), 1,5, el de un pilar de esquina (§6.4.3(6), figura A19.6.21): es el mayor de los dos.
 *  - **La demanda** es lo que el forjado deja en el muro desde la punta hasta a1/2: con la misma longitud que
 *    el perímetro. De los nudos de ese trozo se toma el mayor acumulado (detrás de la punta la reacción puede
 *    cambiar de signo), y se cuenta también el primer nudo de más allá.
 *
 * El perímetro se recorta como el de un pilar: fuera lo que cae más allá del borde (y, si es más corto, el
 * que muere perpendicular a él, §6.4.2(4)) y lo que queda entre las tangentes a un hueco a menos de 6·d
 * (§6.4.2(3)).
 */
import type { PunchingPosition } from "../concreta/data/defaults.ts";
import { perimetroADistancia } from "../concreta/lib/calculations/punchingGeometria.ts";
import type { Vec2 } from "../../compilador/fisico.ts";
import { distanciaABorde, puntoEnPoligono } from "../../compilador/poligonos.ts";
import type { AreaCargada, ComboPunzonamiento, DemandaPunzonamiento } from "../demandas/punzonamiento.ts";
import { areaPunta } from "../demandas/puntasMuro.ts";
import { sectoresHuecos, CANTOS_HUECO, type Geometria } from "./punzonamiento.ts";

export const BETA_PUNTA = 1.35;
/** Con losa por un solo lado del muro: el de un pilar de esquina. */
export const BETA_PUNTA_BORDE = 1.5;
/** Parte del perímetro completo de la punta que tiene que quedar para darla por comprobada. */
const EFICAZ_MINIMO = 0.25;

/** El frente b1 y lo que cuenta a lo largo de cada cara del muro, a1/2 (m), con el canto útil d. */
export function ladosPunta(espesor: number, largo: number, d: number): { frente: number; lado: number } {
  const frente = Math.min(espesor, 3 * d);
  return { frente, lado: Math.min(largo, espesor, (6 * d - frente) / 2) };
}

/** El área cargada de la punta y las demandas que cuentan con el canto útil d (m). */
export function areaYDemandasPunta(D: DemandaPunzonamiento, d: number): { area: AreaCargada; combos: ComboPunzonamiento[] } {
  const P = D.punta!;
  const { lado } = ladosPunta(P.espesor, P.largo, d);
  const hasta = P.acumulado.findIndex((x) => x.s >= lado - 1e-9);
  const nudos = hasta < 0 ? P.acumulado : P.acumulado.slice(0, hasta + 1);
  return { area: areaPunta(P, lado, D.contornos, D.abacos ?? null), combos: nudos.flatMap((x) => x.combos) };
}

export interface GeometriaPunta extends Geometria {
  /** El β fijo de la punta. */
  beta: number;
  /** El perímetro de la cara del muro con losa delante, mm (para vRd,max): el frente y 1,5·d por lado como mucho. */
  u0: number;
}

/**
 * El perímetro crítico de una punta con el canto útil d (m) y cómo se le da al módulo: con losa por los
 * dos lados, su pilar de borde (el «borde» es el muro que sigue); por uno solo, el de esquina.
 */
export function geometriaPunta(D: Pick<DemandaPunzonamiento, "contornos" | "huecos" | "punta">, a: AreaCargada, d: number): GeometriaPunta | { motivo: string } {
  const P = D.punta!;
  const { frente, lado } = ladosPunta(P.espesor, P.largo, d);
  const b = P.espesor;
  const r = 2 * d;
  // Los huecos se miran desde el centro del área; si el muro corre por el borde de uno, desde el lado de la losa
  const corrido = (t: number): Vec2 => [a.c[0] + t * a.ey[0], a.c[1] + t * a.ey[1]];
  const libre = (p: Vec2) => D.huecos.every((h) => !puntoEnPoligono(p, h as Vec2[]) && distanciaABorde(p, h as Vec2[]) > 5e-4);
  const t0 = [0, 1e-3, -1e-3, b / 4, -b / 4, b / 2, -b / 2, b / 2 + 1e-3, -b / 2 - 1e-3].find((t) => libre(corrido(t)));
  if (t0 === undefined) return { motivo: "la punta del muro cae dentro de un hueco de la losa" };
  const c = corrido(t0);
  const sectores = sectoresHuecos({ ...a, c }, lado, b, false, D.huecos, CANTOS_HUECO * d);
  if ("motivo" in sectores) return sectores;
  /** Lo que mide de verdad un trozo del perímetro (u según ez, hacia fuera; v según ey), por puntos. */
  const N = 96;
  const medir = (L: number, en: (f: number) => [number, number]): number => {
    let s = 0;
    for (let i = 0; i < N; i++) {
      const [u, v] = en((i + 0.5) / N);
      const p: Vec2 = [a.c[0] + u * a.ez[0] + v * a.ey[0], a.c[1] + u * a.ez[1] + v * a.ey[1]];
      if (!D.contornos.some((q) => puntoEnPoligono(p, q))) continue;
      const th = Math.atan2(v - t0, u);
      if (sectores.some(([s0, s1]) => th - s0 - 2 * Math.PI * Math.floor((th - s0) / (2 * Math.PI)) <= s1 - s0)) continue;
      s += L / N;
    }
    return s;
  };
  const arco = (Math.PI / 2) * r;
  const cara = (signo: 1 | -1) => ({
    recto: medir(lado, (f) => [-lado / 2 + f * lado, signo * (b / 2 + r)]),
    arco: medir(arco, (f) => [lado / 2 + r * Math.sin((f * Math.PI) / 2), signo * (b / 2 + r * Math.cos((f * Math.PI) / 2))]),
  });
  const [mas, menos] = [cara(1), cara(-1)];
  const f0 = medir(frente, (f) => [lado / 2 + r, (f - 0.5) * frente]);
  const [a0, aMas, aMenos] = [Math.max(0, a.caras[0].distancia), Math.max(0, a.caras[2].distancia), Math.max(0, a.caras[3].distancia)];
  // Cada lado, el suyo o el que muere en un borde paralelo al muro
  const suma = (x: { recto: number; arco: number }) => x.recto + x.arco;
  const [bordeMas, bordeMenos] = [aMas < suma(mas), aMenos < suma(menos)];
  const rodeando = f0 + (bordeMas ? aMas : suma(mas)) + (bordeMenos ? aMenos : suma(menos));
  // Con el borde por delante, los dos lados hasta él
  const hastaBorde = (x: { recto: number }) => (x.recto > 0 ? x.recto + a0 : 0);
  const alBorde = hastaBorde(mas) + hastaBorde(menos);
  const delante = !(alBorde > 0 && alBorde < rodeando);
  const u1 = delante ? rodeando : alBorde;
  const [hayMas, hayMenos] = [mas.recto >= lado / 2 && !(delante && bordeMas), menos.recto >= lado / 2 && !(delante && bordeMenos)];
  const nLados = Number(delante) + Number(hayMas) + Number(hayMenos);
  const completo = frente + 2 * lado + 2 * arco;
  if (nLados < 2 || u1 < EFICAZ_MINIMO * completo) return { motivo: "alrededor de la punta del muro casi no queda losa (un borde o un hueco): no hay un perímetro crítico que comprobar" };
  // Para el módulo: el pilar de borde o de esquina de ese mismo perímetro (y, si no lo hay, el nominal, que es mayor: entra por β)
  const posicion: PunchingPosition = nLados === 3 ? "borde" : "esquina";
  const resto = nLados === 3 ? (u1 - 2 * arco - frente) / 2 : u1 - arco - frente;
  const cx = 1000 * frente;
  const cy = 1000 * (resto > 0 ? resto : lado);
  return {
    posicion,
    circular: false,
    cx,
    cy,
    u1: perimetroADistancia({ cx, cy, circular: false, position: posicion }, 2000 * d),
    u1Eficaz: 1000 * u1,
    libres: [],
    // Las caras que no cuentan para el ábaco: el muro que sigue y los lados sin losa
    libre: [!delante, true, !hayMas, !hayMenos],
    h: 1000 * lado,
    b: 1000 * b,
    beta: hayMas && hayMenos ? BETA_PUNTA : BETA_PUNTA_BORDE,
    u0: 1000 * ((delante ? frente : 0) + (Number(hayMas) + Number(hayMenos)) * Math.min(1.5 * d, lado)),
  };
}
