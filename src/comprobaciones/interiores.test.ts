import { describe, expect, it } from "vitest";
import type { ArmadoTramoPilar } from "./armado.ts";
import { desarrolloPieza, distanciaSujeta, ejePieza, interioresPilar, necesarias, repartidas, textoInteriores } from "./interiores.ts";

const a = (x: Partial<ArmadoTramoPilar>): ArmadoTramoPilar => ({ esquinas: 16, cercos: { diametro: 8, separacion: 150 }, ...x });

describe("los cercos interiores de un pilar (CE A19 §9.5.3(6))", () => {
  it("las menos que cumplen puestas simétricas: por fuerza bruta", () => {
    for (let n = 0; n <= 9; n++)
      for (const s of [40, 60, 74, 75, 76, 100, 149, 150, 151, 220]) {
        const r = necesarias(n, s);
        // Todas las maneras simétricas de sujetar unas cuantas
        let menos = n;
        for (let m = 0; m < 1 << n; m++) {
          const xs = Array.from({ length: n }, (_, i) => i + 1).filter((i) => m & (1 << (i - 1)));
          if (!xs.every((i) => xs.includes(n + 1 - i))) continue;
          if (distanciaSujeta(n, s, xs) <= 150) menos = Math.min(menos, xs.length);
        }
        // (con s > 150 cada una tiene que ir sujeta: lo da igual la fuerza bruta)
        expect(r.length, `n=${n} s=${s}`).toBe(menos);
        expect(distanciaSujeta(n, s, r)).toBeLessThanOrEqual(150 + 1e-6);
      }
  });

  it("repartidas: k distintas, en orden y dentro de la cara; simétricas cuando se puede", () => {
    for (let n = 1; n <= 10; n++)
      for (let k = 0; k <= n + 1; k++) {
        const r = repartidas(n, k);
        expect(r.length).toBe(Math.min(k, n));
        expect(new Set(r).size).toBe(r.length);
        expect([...r].sort((x, y) => x - y)).toEqual(r);
        for (const i of r) expect(i >= 1 && i <= n).toBe(true);
        // Una sola en el medio de un número par no puede ser simétrica; con k par, siempre
        if (k % 2 === 0 || n % 2 === 1) expect(r.map((i) => n + 1 - i).reverse(), `n=${n} k=${k}`).toEqual(r);
      }
  });

  it("a mano: 60 × 30 con tres intermedias en cada cara larga, una horquilla en la del medio", () => {
    // Entre ejes de esquinas: 600 − 2·(30 + 8) − 16 = 508; paso 127: la del medio queda a 254 de la esquina
    const s = { b: 300, h: 600 };
    const r = interioresPilar(s, a({ caraH: { n: 3, diametro: 16 } }), 30)!;
    expect(r.caras.caraH).toMatchObject({ n: 3, sujetas: [2], escrita: false });
    expect(r.caras.caraH.distancia).toBeCloseTo(127, 9);
    expect(r.piezas).toEqual([{ cara: "caraH", tipo: "horquilla", en: [0], diametro: 16 }]);
    expect(textoInteriores(r.piezas)).toBe("1 horquilla");
    // De cerco a cerco según b: 300 − 60 − 8 = 232, y dos ganchos de 80
    expect(desarrolloPieza(r.piezas[0]!, s, 8, 30)).toBeCloseTo(0.392, 9);
  });

  it("dos sujetas, un cerco cerrado; escrito con menos, no llega", () => {
    // 800: 708 entre esquinas, cuatro intermedias a 141,6: sin nada, las del medio a 283
    const s = { b: 400, h: 800 };
    const x = { caraH: { n: 4, diametro: 20 } };
    const r = interioresPilar(s, a(x), 30)!;
    expect(r.caras.caraH.sujetas).toEqual([2, 3]);
    expect(r.piezas.map((p) => p.tipo)).toEqual(["cerco"]);
    const e = ejePieza(r.piezas[0]!, s, 8, 30);
    expect(e.cerrada).toBe(true);
    // Por fuera de sus dos barras y hasta el eje del cerco de fuera
    expect(Math.max(...e.puntos.map((p) => p[0]))).toBeCloseTo(708 / 10 + 14, 9);
    expect(Math.max(...e.puntos.map((p) => p[1]))).toBeCloseTo(200 - 34, 9);
    expect(interioresPilar(s, a({ ...x, interiores: { caraH: 0 } }), 30)!.caras.caraH.distancia).toBeCloseTo(283.2, 9);
    expect(interioresPilar(s, a({ ...x, interiores: { caraH: 1 } }), 30)!.caras.caraH).toMatchObject({ escrita: true, sujetas: [3] });
  });

  it("un 30 × 30 no los necesita; un circular no los lleva", () => {
    expect(interioresPilar({ b: 300, h: 300 }, a({ caraB: { n: 1, diametro: 12 }, caraH: { n: 1, diametro: 12 } }), 30)!.piezas).toEqual([]);
    expect(interioresPilar({ D: 500 }, { anillo: { n: 12, diametro: 16 }, cercos: { diametro: 8, separacion: 150 } }, 30)).toBeNull();
  });
});
