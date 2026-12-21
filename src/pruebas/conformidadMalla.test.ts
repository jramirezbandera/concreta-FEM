/**
 * Hueco 1 de `auditoria.md` §5 (y 2 de `auditoria-2.md` §5): el comprobador independiente de la malla
 * en el repositorio. Encuentra cada defecto que se le inyecta a una malla buena, y no encuentra
 * ninguno en las mallas del compilador (aquí, una muestra; el barrido entero en
 * `validacion/huecos/malla.ts`).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { compilar } from "../compilador/compilar.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import type { LaminaAnalitica, ModeloAnalitico } from "../motor/modelo.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { defectosMalla, type TipoDefecto } from "./conformidadMalla.ts";
import { piramide } from "./cubiertas.ts";
import { fisicoAleatorio } from "./fisicoAleatorio.ts";
import { edificioGeometria } from "./geometrias.ts";
import { conLosasAleatorias } from "./losasAleatorias.ts";
import { conMurosAleatorios } from "./murosAleatorios.ts";
import { rampa } from "./rampas.ts";
import { reticulaAleatoria } from "./reticulasAleatorias.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

function compilado(f: ModeloFisico) {
  const c = compilar(f);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
  return c;
}

const tipos = (m: ModeloAnalitico, f?: ModeloFisico, mapeo?: Parameters<typeof defectosMalla>[2]): Set<TipoDefecto> => new Set(defectosMalla(m, f, mapeo).map((d) => d.tipo));

describe("hueco 1: el comprobador de la malla", () => {
  it("no encuentra defectos en mallas del compilador (losas con vigas, muros, rampa, faldones, planta girada con hueco)", () => {
    const muestra: [string, ModeloFisico][] = [
      ["retícula 2", reticulaAleatoria(2)],
      ["c3-3", conMurosAleatorios(conLosasAleatorias(fisicoAleatorio(3), 3), 3)],
      ["rampa", rampa()],
      ["pirámide", piramide()],
      ["alas girada con hueco", edificioGeometria("alas", { hueco: true, giro: 17 })],
    ];
    for (const [nombre, f] of muestra) {
      const c = compilado(f);
      expect(c.modelo.laminas!.length, nombre).toBeGreaterThan(100);
      expect(defectosMalla(c.modelo, f, c.mapeo), nombre).toEqual([]);
    }
  });

  describe("encuentra lo que se le inyecta", () => {
    const f = reticulaAleatoria(2);
    let base: ReturnType<typeof compilado>;
    /** Una lámina de losa con sus cuatro aristas compartidas y lejos del borde dibujado. */
    let interior = -1;
    beforeAll(() => {
      base = compilado(f);
      const m = base.modelo;
      const usos = new Map<string, number>();
      for (const l of m.laminas!) for (let k = 0; k < 4; k++) {
        const [p, q] = [l.nudos[k]!, l.nudos[(k + 1) % 4]!];
        const c = p < q ? `${p},${q}` : `${q},${p}`;
        usos.set(c, (usos.get(c) ?? 0) + 1);
      }
      const losa = f.losas![0]!;
      const xs = losa.contorno.map((p) => p[0]);
      const ys = losa.contorno.map((p) => p[1]);
      const centro = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
      let mejor = Infinity;
      m.laminas!.forEach((l, i) => {
        if (base.mapeo.laminas![i]!.losa !== losa.id) return;
        const todas = [0, 1, 2, 3].every((k) => {
          const [p, q] = [l.nudos[k]!, l.nudos[(k + 1) % 4]!];
          return usos.get(p < q ? `${p},${q}` : `${q},${p}`) === 2;
        });
        if (!todas) return;
        const c = l.nudos.reduce((s, n) => [s[0]! + m.nudos[n]!.x / 4, s[1]! + m.nudos[n]!.y / 4], [0, 0]);
        const d = Math.hypot(c[0]! - centro[0]!, c[1]! - centro[1]!);
        if (d < mejor) [mejor, interior] = [d, i];
      });
      expect(interior).toBeGreaterThanOrEqual(0);
    });
    const copia = (): ModeloAnalitico => structuredClone(base.modelo);
    const laminas = (m: ModeloAnalitico) => m.laminas as LaminaAnalitica[];
    const mapeoSin = (i: number) => ({ ...base.mapeo, laminas: base.mapeo.laminas!.filter((_, k) => k !== i) });

    it("la malla de partida está bien", () => {
      expect(defectosMalla(base.modelo, f, base.mapeo)).toEqual([]);
    });
    it("una lámina que falta: vacío", () => {
      const m = copia();
      laminas(m).splice(interior, 1);
      expect(tipos(m, f, mapeoSin(interior))).toEqual(new Set(["vacio"]));
    });
    it("una lámina con la normal al revés: orientación", () => {
      const m = copia();
      const l = laminas(m)[interior]!;
      laminas(m)[interior] = { ...l, nudos: [l.nudos[0], l.nudos[3], l.nudos[2], l.nudos[1]] };
      expect(tipos(m, f, base.mapeo)).toEqual(new Set(["orientacion"]));
    });
    it("un nudo partido en dos en el mismo sitio: duplicado y no conforme", () => {
      const m = copia();
      const l = laminas(m)[interior]!;
      const n = m.nudos[l.nudos[0]]!;
      (m.nudos as { id: string; x: number; y: number; z: number }[]).push({ ...n, id: `${n.id}-bis` });
      laminas(m)[interior] = { ...l, nudos: [m.nudos.length - 1, l.nudos[1], l.nudos[2], l.nudos[3]] };
      const t = tipos(m, f, base.mapeo);
      expect(t.has("duplicado")).toBe(true);
      expect(t.has("no-conforme")).toBe(true);
    });
    it("una lámina partida en dos sin tocar las vecinas: nudo colgante (no conforme)", () => {
      const m = copia();
      const l = laminas(m)[interior]!;
      const P = l.nudos.map((n) => m.nudos[n]!);
      const medio = (a: (typeof P)[number], b: (typeof P)[number], id: string) => ({ id, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 });
      const nudos = m.nudos as { id: string; x: number; y: number; z: number }[];
      nudos.push(medio(P[0]!, P[1]!, "m01"), medio(P[2]!, P[3]!, "m23"));
      const [m01, m23] = [nudos.length - 2, nudos.length - 1];
      laminas(m)[interior] = { ...l, nudos: [l.nudos[0], m01, m23, l.nudos[3]] };
      laminas(m).push({ ...l, id: `${l.id}-b`, nudos: [m01, l.nudos[1], l.nudos[2], m23] });
      const mp = { ...base.mapeo, laminas: [...base.mapeo.laminas!, base.mapeo.laminas![interior]!] };
      expect(tipos(m, f, mp)).toEqual(new Set(["no-conforme"]));
    });
    it("una lámina repetida: arista triple y solape", () => {
      const m = copia();
      laminas(m).push({ ...laminas(m)[interior]!, id: "repe" });
      const mp = { ...base.mapeo, laminas: [...base.mapeo.laminas!, base.mapeo.laminas![interior]!] };
      const t = tipos(m, f, mp);
      expect(t.has("arista-triple")).toBe(true);
      expect(t.has("solape")).toBe(true);
    });
    it("un nudo movido hasta dejar la lámina cóncava: degenerada", () => {
      const m = copia();
      const l = laminas(m)[interior]!;
      const P = l.nudos.map((n) => m.nudos[n]!);
      const c = { x: (P[0]!.x + P[2]!.x) / 2, y: (P[0]!.y + P[2]!.y) / 2 };
      // El nudo 1, más allá de la diagonal 0–2: la lámina deja de ser convexa
      const nudos = m.nudos as { id: string; x: number; y: number; z: number }[];
      nudos[l.nudos[1]] = { ...P[1]!, x: c.x + 0.1 * (c.x - P[1]!.x), y: c.y + 0.1 * (c.y - P[1]!.y) };
      expect(tipos(m, f, base.mapeo).has("degenerada")).toBe(true);
    });
  });
});
