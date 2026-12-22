/**
 * Fase CO, criterio 5 (`docs/fem3d/comprobaciones.md` §7): las copias de Concreta son las del
 * manifiesto, enteras y sin tocar. El criterio 6 son sus propias pruebas, en `concreta/test/`.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { DESTINO, PARCHES, sinExtensiones, verificar, type Manifiesto } from "../../scripts/copiar-concreta.ts";

describe("copias de Concreta", () => {
  it("casan con el manifiesto: ni falta, ni sobra, ni cambia un fichero", () => {
    expect(verificar()).toEqual([]);
  });

  it("el manifiesto fija el commit y la licencia, y los parches van listados", () => {
    const m = JSON.parse(readFileSync(`${DESTINO}/manifiesto.json`, "utf8")) as Manifiesto;
    expect(m.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(m.licencia).toContain("Required Notice: Copyright Javier Ramírez Bandera");
    // Lo único que cambia en una copia son las extensiones de sus importaciones y sus parches: deshaciéndolos, el original
    for (const f of m.ficheros) {
      expect(f.sha256Origen).toMatch(/^[0-9a-f]{64}$/);
      let texto = readFileSync(f.destino, "utf8");
      for (const p of PARCHES.filter((x) => x.fichero === f.origen).reverse()) {
        expect(texto.split(p.a).length, p.motivo).toBe(2);
        texto = texto.replace(p.a, () => p.de);
      }
      const original = sinExtensiones(texto);
      expect(createHash("sha256").update(original, "utf8").digest("hex"), f.origen).toBe(f.sha256Origen);
      expect(original.includes(".ts'") || original.includes('.ts"')).toBe(false);
    }
    // Los parches del script son los del manifiesto: los del módulo de zapatas y los γ opcionales de pilares y cortante (sin ellos, los mismos bits)
    expect(m.parches).toEqual(PARCHES.map(({ fichero, motivo }) => ({ fichero, motivo })));
    expect([...new Set(m.parches.map((p) => p.fichero))]).toEqual(["src/lib/calculations/isolatedFooting.ts", "src/data/defaults.ts", "src/lib/calculations/rcColumns.ts", "src/lib/calculations/rcBeams.ts"]);
    expect(m.sustituciones.map((s) => s.fichero)).toEqual(["src/lib/frame-core/sections.ts"]);
  });
});
