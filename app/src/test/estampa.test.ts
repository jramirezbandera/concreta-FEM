/**
 * Las estampas de la pantalla de inicio (`inicio/estampa.ts`): el dibujo de cada ejemplo cabe entero en
 * su hueco, las cotas no se pisan y lo que se dice del proyecto es lo que hay en su fichero.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BASICOS, EJEMPLOS } from "../Inicio.tsx";
import { encuadrar, hacerEstampa, marcasNiveles, proyectar, type Estampa } from "../inicio/estampa.ts";
import { proyectoNuevo } from "../../../src/editor/plantilla.ts";
import { serializar } from "../../../src/editor/serializar.ts";

const texto = (k: string) => readFileSync(join(__dirname, "..", "..", "..", "ejemplos", k in BASICOS ? "basicos" : "app", `${k}.json`), "utf8");
const M = { arriba: 36, derecha: 150, abajo: 36, izquierda: 24 };

describe.each([...Object.keys(EJEMPLOS), ...Object.keys(BASICOS)])("la estampa de «%s»", (k) => {
  const e = hacerEstampa(texto(k))!;

  it("cabe entera en su hueco y lo llena en una dirección, en la portada y en una miniatura", () => {
    expect(e.tipo.length).toBeGreaterThan(0);
    expect(e.triangulos.length).toBe(9 * e.tipo.length);
    for (const [w, h] of [[1270, 440], [250, 156]] as const) {
      const m = w > 1000 ? M : { arriba: 14, derecha: 18, abajo: 14, izquierda: 18 };
      const q = encuadrar(e, w, h, m);
      let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
      for (let i = 0; i < e.triangulos.length; i += 3) {
        const [x, y] = proyectar(q, e.triangulos[i]!, e.triangulos[i + 1]!, e.triangulos[i + 2]!);
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
      expect(x0).toBeGreaterThan(m.izquierda - 0.01);
      expect(x1).toBeLessThan(w - m.derecha + 0.01);
      expect(y0).toBeGreaterThan(m.arriba - 0.01);
      expect(y1).toBeLessThan(h - m.abajo + 0.01);
      expect(Math.max((x1 - x0) / (w - m.izquierda - m.derecha), (y1 - y0) / (h - m.arriba - m.abajo))).toBeCloseTo(1, 6);
    }
  });

  it("las cotas, de arriba abajo, con la más alta y la más baja y sin pisarse", () => {
    const q = encuadrar(e, 1270, 440, M);
    const r = marcasNiveles(e, q);
    const cotas = e.niveles.map((n) => n.cota);
    expect(r[0]!.cota).toBe(Math.max(...cotas));
    expect(r.at(-1)!.cota).toBe(Math.min(...cotas));
    for (let i = 1; i < r.length; i++) expect(r[i]!.y - r[i - 1]!.y).toBeGreaterThanOrEqual(18);
  });

  it("dice las piezas del fichero", () => {
    const m = JSON.parse(texto(k)).modelo;
    expect(e.resumen.piezas.pilares).toBe(m.pilares?.length ?? 0);
    expect(e.resumen.piezas.forjados).toBe((m.losas?.length ?? 0) + (m.panos?.length ?? 0));
    expect(e.resumen.plantas).toBe(m.plantas.length - 1);
    expect(e.resumen.municipio).toBe(m.acciones?.emplazamiento?.municipio ?? null);
    expect(e.resumen.materiales.length).toBeGreaterThan(0);
  });
});

describe("lo que no se puede dibujar", () => {
  it("un proyecto nuevo no tiene estructura; un fichero que no es un proyecto no tiene estampa", () => {
    const e = hacerEstampa(serializar(proyectoNuevo("Nave")))!;
    expect(e.triangulos.length).toBe(0);
    expect(e.resumen.piezas.pilares).toBe(0);
    expect(hacerEstampa("{}")).toBeNull();
    expect(hacerEstampa("no es json")).toBeNull();
  });

  it("dos plantas casi a la misma cota: se salta una, nunca la de los extremos", () => {
    const e: Pick<Estampa, "niveles" | "caja" | "triangulos"> = { niveles: [{ id: "A", cota: 6 }, { id: "B", cota: 5.95 }, { id: "C", cota: 0.05 }, { id: "D", cota: 0 }], caja: [0, 0, 0, 10, 8, 6], triangulos: new Float32Array() };
    expect(marcasNiveles(e, encuadrar(e, 800, 400, M)).map((n) => n.id)).toEqual(["A", "D"]);
  });
});
