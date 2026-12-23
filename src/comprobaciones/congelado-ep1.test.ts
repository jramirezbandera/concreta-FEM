/**
 * Fase EP1 (regla de oro 1): la referencia congelada de los encepados propuestos
 * (`validacion/ep/congelarEncepados.ts`). El micropilote, los textos, lo pendiente y el estado de cada
 * fila, idénticos; las reacciones y los aprovechamientos, a 1e-4 (se escribe con Bun y corre en Node). Si
 * falla tras un cambio, o es un error o es una mejora que hay que validar antes de regenerarla.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { MODELOS_CONGELADOS_EP1, referenciaEP1, type ReferenciaEP1 } from "../../validacion/ep/congelarEncepados.ts";
import { iniciarNucleo } from "../nucleo/index.ts";

const congelado = JSON.parse(readFileSync(join(import.meta.dirname, "__fixtures__", "congelado-ep1.json"), "utf8")) as Record<string, ReferenciaEP1>;

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const cerca = (a: number | null, b: number | null, que: string) => {
  if (a === null || b === null) expect(a, que).toBe(b);
  else expect(Math.abs(a - b), que).toBeLessThanOrEqual(1e-4 * Math.max(1, Math.abs(b)));
};

describe("fase EP1: referencia congelada de los encepados", () => {
  for (const [nombre, f] of Object.entries(MODELOS_CONGELADOS_EP1))
    it(nombre, () => {
      const [r, ref] = [referenciaEP1(f()), congelado[nombre]!];
      expect(r.resumen).toEqual(ref.resumen);
      expect(r.micropilote).toBe(ref.micropilote);
      expect(r.encepados.map((e) => e.pilar)).toEqual(ref.encepados.map((e) => e.pilar));
      r.encepados.forEach((e, i) => {
        const o = ref.encepados[i]!;
        expect({ texto: e.texto, cumple: e.cumple, pendientes: e.pendientes, filas: e.filas.map((x) => `${x.id}:${x.estado}`) }, e.pilar).toEqual({ texto: o.texto, cumple: o.cumple, pendientes: o.pendientes, filas: o.filas.map((x) => `${x.id}:${x.estado}`) });
        cerca(e.maxima, o.maxima, `${e.pilar}: máxima`);
        cerca(e.minima, o.minima, `${e.pilar}: mínima`);
        e.filas.forEach((x, j) => cerca(x.aprovechamiento, o.filas[j]!.aprovechamiento, `${e.pilar}: ${x.id}`));
      });
      expect(r.vigas.map((v) => [v.id, v.texto, v.cumple])).toEqual(ref.vigas.map((v) => [v.id, v.texto, v.cumple]));
      r.vigas.forEach((v, i) => cerca(v.momento, ref.vigas[i]!.momento, v.id));
    });
});
