/**
 * Fase UN4: el catálogo de chapas y sus resistencias frente a las tablas de sobrecarga del fabricante
 * (`validacion/un/tablas-chapas.json`, una muestra de su ficha). La ficha no publica m y k ni el centro de
 * gravedad: se dedujeron de esas mismas tablas, así que esto no es un oráculo independiente de m y k. Lo que
 * comprueba es que con un solo m, k y centro por chapa salen todas sus luces y todos sus cantos.
 *
 * Con sus hipótesis: hormigón de 24 kN/m³, cargas repartidas, viga continua de coeficientes fijos y, sin
 * puntales, sin contar el peso propio (el programa sí lo cuenta: CE Anejo 30 §9.3.3(2)).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fichaDeChapa } from "../secciones/chapas.ts";
import { cantoUtilChapa, luzSinPuntales, momentoPositivoChapa, nerviosChapa, rasanteChapa, rigidezChapa } from "./comprobar/chapas.ts";
import { vrdcCara } from "./comprobar/losas.ts";

type Fila = [perfil: string, espesor: number, vanos: number, canto: number, luz: number, q: number, conPuntal: boolean];
const { filas } = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "validacion", "un", "tablas-chapas.json"), "utf8")) as { filas: Fila[] };

function aprovechamiento([perfil, espesor, vanos, H, L, Q, conPuntal]: Fila) {
  const ficha = fichaDeChapa({ perfil, espesor })!;
  const pp = 24 * (H / 100 - ficha.hueco / 1000) + ficha.peso * 0.00981;
  const g = { b: 1000, h: 10 * H, hc: 10 * H - ficha.alto, fck: 25, fyp: 220, perfil, espesor, ficha, pp, continua: false };
  const q = (1.5 * Q) / 100 + (conPuntal ? 1.35 * pp : 0);
  const [kV, kM] = vanos === 1 ? [0.5, 0.125] : vanos === 2 ? [0.375, 0.0703] : [0.4, 0.08];
  const kd = vanos === 1 ? 5 / 384 : vanos === 2 ? 0.0054 : 0.0069;
  const V = q * L * kV;
  const u = Math.max(
    V / rasanteChapa(g, L / 4)!,
    (q * L * L * kM) / momentoPositivoChapa(g),
    V / vrdcCara({ As: ficha.area, d: cantoUtilChapa(g) }, nerviosChapa(g), 25),
    (kd * (Q / 100 + (conPuntal ? pp : 0)) * (L * 1000) ** 4) / rigidezChapa(g, 1) / (4 * L),
  );
  return { u, sinPuntal: luzSinPuntales(g) >= L };
}

describe("las chapas del catálogo, frente a las tablas de su fabricante", () => {
  for (const perfil of ["MT-60", "MT-76", "MT-100"]) {
    const suyas = filas.filter((f) => f[0] === perfil && f[5] >= 50);
    it(`${perfil}: la sobrecarga de un vano agota la losa`, () => {
      // Aparte: más de 20 kN/m² en 2–2,6 m, donde la ficha da menos cortante (hasta un 22 %), y 12 cm con más de
      // 28 cantos de luz, donde da menos por la flecha (hasta un 16 %; el programa la mira con la fluencia y L/300)
      const un = suyas.filter((f) => f[2] === 1);
      const corriente = (f: Fila) => f[5] <= 2000 && (100 * f[4]) / f[3] <= 28;
      const us = un.filter(corriente).map((f) => aprovechamiento(f).u).sort((a, b) => a - b);
      expect(us.length).toBeGreaterThan(20);
      expect(us[0]!).toBeGreaterThan(0.95);
      const mediana = us[us.length >> 1]!;
      expect(mediana).toBeGreaterThan(0.99);
      expect(mediana).toBeLessThan(1.02);
      expect(Math.min(...un.map((f) => aprovechamiento(f).u))).toBeGreaterThan(0.77);
    });
    it(`${perfil}: hasta qué luz no pide puntales`, () => {
      const un = suyas.filter((f) => f[2] === 1);
      const distintas = un.filter((f) => aprovechamiento(f).sinPuntal === f[6]);
      expect(distintas.length / un.length).toBeLessThan(0.15);
    });
  }
});
