/**
 * Fase AE (`docs/fem3d/acero.md`): escribe `src/secciones/perfilesOtros.ts`, el catálogo de perfiles
 * de acero que no son en I ni en H, desde las copias de Concreta (`src/comprobaciones/concreta/`):
 *
 *  - UPN: las filas de `data/steelProfiles.ts`;
 *  - 2UPN: el cajón de dos UPN soldados por las alas (`buildUPNBox`);
 *  - SHS, RHS y CHS: los tamaños comerciales de `lib/sections/catalog.ts` (EN 10219, conformados en
 *    frío), con las propiedades de sus adaptadores (`RHSAdapter`, `CHSAdapter`);
 *  - L: los angulares de lados iguales de `data/angleProfiles.ts`. Su tabla no trae It: va el de la
 *    pared delgada, (2b − t)·t³/3.
 *
 * Los números, a cinco cifras. Así el motor tiene el catálogo sin importar nada de las copias, y la
 * prueba `catalogoAcero.test.ts` comprueba que lo escrito sigue saliendo de ellas.
 *
 *   bun scripts/generar-perfiles.ts            escribe el fichero
 *   bun scripts/generar-perfiles.ts --verificar   falla si el fichero no es el que saldría
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ANGLE_PROFILES } from "../src/comprobaciones/concreta/data/angleProfiles.ts";
import { buildUPNBox, UPN_PROFILES } from "../src/comprobaciones/concreta/data/steelProfiles.ts";
import { createSection, STEEL_SECTION_ENTRIES } from "../src/comprobaciones/concreta/lib/sections/index.ts";

const DESTINO = join(import.meta.dirname, "..", "src", "secciones", "perfilesOtros.ts");

const cinco = (x: number): number => Number(x.toPrecision(5));
type Fila = [string, number, number, number, number, number, number, number, number];

export function filas(): Record<string, Fila[]> {
  const r: Record<string, Fila[]> = { UPN: [], "2UPN": [], SHS: [], RHS: [], CHS: [], L: [] };
  for (const u of UPN_PROFILES) {
    r.UPN!.push([String(u.size), u.h, u.b, u.tf, u.tw, u.A, u.Iy, u.Iz, u.It]);
    const c = buildUPNBox(u.size);
    if (c) r["2UPN"]!.push([String(u.size), c.h, c.b, c.tf, c.tw, cinco(c.A), cinco(c.Iy), cinco(c.Iz), cinco(c.It)]);
  }
  for (const e of STEEL_SECTION_ENTRIES) {
    const d = e.descriptor;
    if (!d || (d.kind !== "RHS" && d.kind !== "CHS")) continue;
    const s = createSection(d);
    if (!s) throw new Error(`${e.key}: sin sección`);
    const fila = (tamano: string): Fila => [tamano, s.h, s.b, s.tf, s.tw, cinco(s.A), cinco(s.Iy), cinco(s.Iz), cinco(s.It)];
    if (d.kind === "CHS") r.CHS!.push(fila(`${d.D}x${d.t}`));
    else if (d.square) r.SHS!.push(fila(`${d.h}x${d.t}`));
    else r.RHS!.push(fila(`${d.h}x${d.b}x${d.t}`));
  }
  for (const a of ANGLE_PROFILES) r.L!.push([`${a.b}x${a.t}`, a.b, a.b, a.t, a.t, a.A, a.I1, a.I1, cinco(((2 * a.b - a.t) * a.t ** 3) / 3 / 1e4)]);
  return r;
}

export function texto(): string {
  const f = filas();
  const series = Object.keys(f);
  const cuerpo = series
    .map((s) => `  ${JSON.stringify(s)}: [\n${f[s]!.map((x) => `    [${JSON.stringify(x[0])}, ${x.slice(1).join(", ")}],`).join("\n")}\n  ],`)
    .join("\n");
  return `/**
 * Catálogo de perfiles de acero que no son en I ni en H (fase AE, \`docs/fem3d/acero.md\`): UPN, el
 * cajón de dos UPN, tubos cuadrados, rectangulares y circulares (EN 10219, conformados en frío) y
 * angulares de lados iguales. De Concreta (\`concreta-v2\`, commit 6fdc7e7: \`src/data/steelProfiles.ts\`,
 * \`src/data/angleProfiles.ts\` y \`src/lib/sections/\`), con las propiedades de los tubos calculadas por
 * sus adaptadores y el It de los angulares, de la pared delgada.
 *
 * Generado por \`scripts/generar-perfiles.ts\`: no se edita a mano.
 *
 * Cada fila: tamaño, h, b, tf y tw en mm (en un tubo, tf = tw = t; en el circular, h = b = D; en el
 * cajón, b es el ancho de los dos UPN; en el angular, h = b = el lado), A en cm² e Iy, Iz e It en
 * cm⁴. En el angular, Iy = Iz son los de los ejes paralelos a los lados (no los principales).
 *
 * Puro: sin IO.
 */
export const SERIES_OTRAS = [${series.map((s) => JSON.stringify(s)).join(", ")}] as const;
export type SerieOtra = (typeof SERIES_OTRAS)[number];

export type FilaOtra = readonly [string, number, number, number, number, number, number, number, number];

export const DATOS_OTROS: Record<SerieOtra, readonly FilaOtra[]> = {
${cuerpo}
};
`;
}

if (import.meta.main) {
  const t = texto();
  if (process.argv.includes("--verificar")) {
    if (readFileSync(DESTINO, "utf8").replace(/\r\n/g, "\n") !== t) {
      console.error("src/secciones/perfilesOtros.ts no es el que sale de las copias de Concreta: bun scripts/generar-perfiles.ts");
      process.exit(1);
    }
    console.log("perfilesOtros.ts: al día");
  } else {
    writeFileSync(DESTINO, t);
    const f = filas();
    console.log(Object.entries(f).map(([s, x]) => `${s}: ${x.length}`).join(", "));
  }
}
