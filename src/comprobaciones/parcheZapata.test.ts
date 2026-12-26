/**
 * Los parches de velocidad del módulo de zapatas (`scripts/copiar-concreta.ts`, `PARCHES`; 2026-12-06 y 2026-12-26) no
 * cambian nada: el módulo parcheado da los mismos bits que el de Concreta, rehecho aquí deshaciendo los
 * parches, en entradas al azar (centradas, de medianera y de esquina, con y sin vigas centradoras, con
 * momentos que despegan la zapata y cortante en una y en las dos direcciones), y también con lo
 * que ya tiene guardado (cada entrada dos veces, y las mismas geometrías con otras cargas).
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { PARCHES } from "../../scripts/copiar-concreta.ts";
import { isolatedFootingDefaults, type IsolatedFootingInputs } from "./concreta/data/defaults.ts";
import { calcIsolatedFooting } from "./concreta/lib/calculations/isolatedFooting.ts";

const FICHERO = resolve(import.meta.dirname, "concreta/lib/calculations/isolatedFooting.ts");
const dir = mkdtempSync(join(tmpdir(), "zapata-sin-parches-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** El módulo sin los parches, con sus importaciones relativas a la carpeta de la copia. */
async function sinParches(): Promise<typeof calcIsolatedFooting> {
  let texto = readFileSync(FICHERO, "utf8");
  // Sólo los de velocidad: uno que corrija (`corrige`) se queda en los dos
  const parches = PARCHES.filter((p) => p.fichero === "src/lib/calculations/isolatedFooting.ts" && !p.corrige);
  expect(parches.length).toBeGreaterThan(0);
  for (const p of [...parches].reverse()) {
    expect(texto.split(p.a).length, p.motivo).toBe(2);
    texto = texto.replace(p.a, () => p.de);
  }
  texto = texto.replace(/(from\s+['"])(\.[^'"]+)(['"])/g, (_, a: string, r: string, c: string) => `${a}${pathToFileURL(resolve(dirname(FICHERO), r)).href}${c}`);
  const f = join(dir, "isolatedFooting.ts");
  writeFileSync(f, texto);
  return (await import(/* @vite-ignore */ pathToFileURL(f).href)).calcIsolatedFooting;
}

/** Los bits de cada número (−0, NaN e infinitos incluidos). */
const bits = (x: unknown): string =>
  JSON.stringify(x, (_k, v) => {
    if (typeof v !== "number") return v;
    const b = new DataView(new ArrayBuffer(8));
    b.setFloat64(0, v);
    return `n${b.getBigUint64(0).toString(16)}`;
  });

/** Un generador determinista. */
function azar(semilla: number): () => number {
  let s = semilla >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

function entradas(n: number): IsolatedFootingInputs[] {
  const r = azar(20261206);
  const elegir = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!;
  const lista: IsolatedFootingInputs[] = [];
  for (let k = 0; k < n; k++) {
    const tipo = elegir(["centrada", "medianera", "esquina"] as const);
    const bc = elegir([0.3, 0.4, 0.5, 0.25]);
    const hc = elegir([0.3, 0.4, 0.6, bc]);
    const B = Math.round((bc + 0.6 + 2.5 * r()) * 20) / 20;
    const L = elegir([B, Math.round((hc + 0.6 + 2.5 * r()) * 20) / 20]);
    const h = elegir([0.4, 0.5, 0.6, 0.8, 1.0]);
    const geometria = { ...isolatedFootingDefaults, tipo, bc, hc, B, L, h, Df: h + 0.5, cover: 50, phi_x: elegir([12, 16, 20]), s_x: elegir([150, 200, 250]), phi_y: elegir([12, 16, 20]), s_y: elegir([150, 200, 250]) };
    const vigas = tipo === "centrada" || r() < 0.5 ? {} : { vigaX: true, luzX: 4 + 3 * r(), ...(tipo === "esquina" && r() < 0.5 ? { vigaY: true, luzY: 4 + 3 * r() } : {}) };
    // La misma geometría con cargas distintas: lo guardado de una sirve a la otra
    for (let j = 0; j < 3; j++) {
      const N = 150 + 1500 * r();
      const e = elegir([0, 0.02, 0.1, 0.3, 0.6]);
      lista.push({ ...geometria, ...vigas, loadsAreFactored: r() < 0.5, loadFactor: 1, N, Mx: (r() - 0.5) * 2 * e * N, My: (r() - 0.5) * 2 * e * N, Hx: r() < 0.3 ? 0.1 * N * r() : 0, Hy: r() < 0.2 ? 0.1 * N * r() : 0 });
    }
  }
  return lista;
}

describe("los parches de velocidad del módulo de zapatas", () => {
  it("dan los mismos bits que el módulo de Concreta", async () => {
    const original = await sinParches();
    const lista = entradas(Number(process.env.ZAPATAS ?? 150));
    let punzonamiento = 0;
    for (const inp of lista) {
      const esperado = bits(original(inp));
      expect(bits(calcIsolatedFooting(inp))).toBe(esperado);
      // Otra vez: ahora con lo que acaba de guardar
      expect(bits(calcIsolatedFooting(inp))).toBe(esperado);
      if (calcIsolatedFooting(inp).checks.some((c) => c.id.startsWith("punzonamiento") && c.status !== "neutral")) punzonamiento++;
    }
    // Que de verdad pasen por el punzonamiento (la parte parcheada)
    expect(punzonamiento).toBeGreaterThan(lista.length / 2);
  });

  it("con `soloTerreno`, lo del terreno y las vigas es lo del módulo entero", async () => {
    const original = await sinParches();
    const TERRENO = /^(bearing|excentricidad-|overturn-|sliding)/;
    const delTerreno = (r: ReturnType<typeof calcIsolatedFooting>) => {
      const { checks, qb, Rd_slide, B_eq, L_eq, sigma_max, sigma_min, distributionType, loaded_area_fraction, vigaX, vigaY, error } = r;
      return bits({ checks: checks.filter((c) => TERRENO.test(c.id)), qb, Rd_slide, B_eq, L_eq, sigma_max, sigma_min, distributionType, loaded_area_fraction, vigaX, vigaY, error });
    };
    for (const inp of entradas(60)) expect(delTerreno(calcIsolatedFooting({ ...inp, soloTerreno: true }))).toBe(delTerreno(original(inp)));
  });
});
