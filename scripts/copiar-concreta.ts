/**
 * Fase CO (`docs/fem3d/comprobaciones.md` §4.1, CO-a y CO-d): copia de los módulos de comprobación de
 * Concreta a `src/comprobaciones/concreta/`, a un commit fijo y sin tocarlos.
 *
 *   bun scripts/copiar-concreta.ts [--clon <ruta>]   copia desde el clon y escribe el manifiesto
 *   bun scripts/copiar-concreta.ts --verificar       comprueba los sha256 del manifiesto (sin el clon)
 *
 * - Lee cada fichero de los objetos de git del clon en `COMMIT` (`git show`), no de su árbol de
 *   trabajo: da igual en qué rama esté el clon o lo que tenga sin guardar.
 * - Copia las `ENTRADAS` y todo lo que importan con rutas relativas, con la misma estructura de
 *   carpetas que en `src/` de Concreta, para que sus importaciones valgan sin cambiarlas.
 * - El código, tal cual, con un solo cambio mecánico: las importaciones relativas llevan su
 *   extensión (`'./types'` → `'./types.ts'`; una carpeta, `'../sections'` → `'../sections/index.ts'`), porque Node la exige y Concreta, con su empaquetador,
 *   no la escribe. El manifiesto guarda el sha256 del original, y `verificar` comprueba que
 *   quitando esas extensiones sale ese mismo original. Lo que a un módulo le falte va en el adaptador (`../comprobar/`) o, si no se
 *   puede, en `PARCHES`, que se listan en el manifiesto y se piensan para subirlos a Concreta.
 * - Lo que haya en la carpeta y no esté en la copia se borra: no se edita a mano.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const DESTINO = "src/comprobaciones/concreta";
const MANIFIESTO = "manifiesto.json";
const LEEME = "LEEME.md";

const REPOSITORIO = "https://github.com/wh0am1-dev/concreta";
/** El commit fijado (CO-d): release 261226.0, 2026-12-26 (antes, ab59423: 261209.0, 2026-12-09; y 6fdc7e7: 261113.0, 2026-11-13). */
const COMMIT = "e881f4d133e02fc54766778e95a95980a3db4315";

/** Los módulos y sus pruebas, por tramos de CO. Las rutas, las de Concreta. */
const ENTRADAS: readonly string[] = [
  // CO1, pilares
  "src/lib/calculations/rcColumns.ts",
  "src/test/calc/rcColumns.test.ts",
  "src/test/calc/rcColumnsCircular.test.ts",
  // El cortante (`calcRcShear`) y la flexión compuesta de vigas: los usa ya CO1, y son los de CO2
  "src/lib/calculations/rcBeams.ts",
  "src/lib/calculations/rcBeamMN.ts",
  "src/lib/calculations/rcBeamsDetalle.ts",
  "src/test/calc/rcBeams.test.ts",
  "src/test/calc/rcBeamsSection.test.ts",
  "src/test/calc/rcBeamMN.test.ts",
  "src/test/calc/rcBeamsDetalle.test.ts",
  "src/test/calc/crackedDeflection.test.ts",
  "src/test/calc/cuantiaMinima.test.ts",
  // CO3, forjados (losa maciza por metro y nervio de reticular)
  "src/lib/calculations/rcSlabs.ts",
  "src/test/calc/rcSlabs.test.ts",
  // CO4, punzonamiento
  "src/lib/calculations/punching.ts",
  "src/test/calc/punching.test.ts",
  // CO5, zapatas aisladas
  "src/lib/calculations/isolatedFooting.ts",
  "src/test/calc/isolatedFooting.test.ts",
  "src/test/calc/isolatedFootingMedianera.test.ts",
  // AE, acero (`docs/fem3d/acero.md`): vigas y pilares, con las secciones (I y H, cajón de 2 UPN y
  // tubos) y el catálogo de angulares
  "src/lib/calculations/steelBeams.ts",
  "src/lib/calculations/steelColumns.ts",
  "src/lib/calculations/steelColumnBC.ts",
  "src/data/angleProfiles.ts",
  "src/test/calc/steelBeams.test.ts",
  "src/test/calc/steelBeamsDetalle.test.ts",
  "src/test/calc/steelColumns.test.ts",
  "src/test/calc/steelCatalogPhysics.test.ts",
  "src/test/calc/angleProfiles.test.ts",
  // MD, madera (`docs/fem3d/madera.md`): el catálogo de clases con sus factores y la barra con N, M y V de
  // una combinación. Aquí se usan el catálogo y las curvas de pandeo; lo demás, de contraste
  "src/data/timberGrades.ts",
  "src/lib/calculations/timberColumns.ts",
  "src/lib/calculations/timberFrameMember.ts",
  "src/test/calc/timberGrades.golden.test.ts",
  "src/test/calc/timberColumns.test.ts",
  "src/test/calc/timberFrameMember.test.ts",
  // IN2, el hormigón en incendio (`docs/fem3d/incendio.md`): las tablas del anejo C del DB SI
  "src/lib/incendio/anejoC.ts",
  "src/test/incendio/anejoC.test.ts",
  // IN3, el acero en incendio: la tabla D.1 del anejo D
  "src/lib/incendio/anejoD.ts",
  "src/test/incendio/anejoD.test.ts",
  // EP, encepados de micropilotes (`docs/fem3d/encepados.md`): el encepado y el micropilote en su terreno
  "src/lib/calculations/pileCap.ts",
  "src/lib/calculations/micropiles.ts",
  "src/test/calc/pileCap.test.ts",
  "src/test/calc/micropiles.test.ts",
  // PL5, los cuadros de los planos (`docs/fem3d/planos.md` §14): la tipificación y la dosificación de cada
  // hormigón, su recubrimiento por durabilidad y las tablas de anclajes y solapes
  "src/lib/materiales/derive.ts",
  "src/lib/materiales/anclajes.ts",
  "src/test/materiales/derive.test.ts",
  "src/test/materiales/tablasCE.test.ts",
];

/**
 * Ficheros de Concreta que no se copian: en su sitio va uno propio, con lo que las copias le piden.
 * No se sigue lo que importa el original.
 */
const SUSTITUCIONES: readonly { fichero: string; motivo: string; contenido: string }[] = [
  {
    fichero: "src/lib/frame-core/sections.ts",
    motivo:
      "rcElasticModulusMPa es en Concreta el E de la EHE-08 (8500·∛(fck + 8)), el de su solver; aquí, el Ecm del Código Estructural con el que calcula este motor (CY-a), para que la flecha fisurada parta del mismo E. GAMMA_STEEL (78,5 kN/m³, el peso propio de las vigas de acero) es el mismo número que en Concreta",
    contenido: [
      "// Fichero propio de Concreta FEM, no de Concreta: lo escribe `scripts/copiar-concreta.ts` en el",
      "// sitio de `src/lib/frame-core/sections.ts` (véase `manifiesto.json`, `sustituciones`).",
      "//",
      "// Las copias sólo le piden el módulo elástico del hormigón con el que se calculó la estructura.",
      "// En Concreta es el de la EHE-08; en este motor, el Ecm del Código Estructural (CY-a).",
      'import { hormigon } from "../../../../secciones/seccion3D.ts";',
      "",
      "/** E del hormigón del cálculo, MPa: el de `hormigon(fck)` (kN/m² → MPa). */",
      "export function rcElasticModulusMPa(fck: number): number {",
      "  return hormigon(fck).E / 1e3;",
      "}",
      "",
      "/** Peso específico del acero, kN/m³: el de Concreta y el de este motor por defecto (`materialElastico`). */",
      "export const GAMMA_STEEL = 78.5;",
      "",
    ].join("\n"),
  },
];

/** Importaciones que no son de Concreta y que este repositorio ya tiene. */
const EXTERNAS = new Set(["vitest"]);

const DE_GAMMAS = "  const fcd = mat.fcd;\n  const fyd = getFyd(fyk);\n  const pr: PRDiagram = { epsC2: mat.eps_c2, epsCu: mat.eps_cu, nExp: mat.n };\n";
const A_GAMMAS =
  "  const fcd = inp.gammaC ? (mat.fcd * GAMMA_C) / inp.gammaC : mat.fcd;\n  const fyd = inp.gammaS ? (getFyd(fyk) * GAMMA_S) / inp.gammaS : getFyd(fyk);\n  const pr: PRDiagram = { epsC2: mat.eps_c2, epsCu: mat.eps_cu, nExp: mat.n };\n";

/** El texto de un parche, de `scripts/parches-concreta/` (código de varias líneas, mejor fuera de este fichero). */
const parche = (nombre: string) => readFileSync(join(RAIZ, "scripts", "parches-concreta", nombre), "utf8");

/**
 * Parches mínimos: sustituir `de` (una sola vez) por `a` en `fichero`.
 *
 * - **Zapatas, por velocidad (2026-12-06; rehechos el 2026-12-26 con la ley lineal de la 261226.0):** el
 *   punzonamiento de `calcIsolatedFooting` integra la presión dentro de 80 perímetros por ley, con 512 puntos
 *   en las esquinas redondeadas de cada uno (`reaccionDentro`). Los puntos no dependen de las cargas y se
 *   guardan (`puntosTramo`); y una cota cerrada de cada perímetro (`cotaDentro`) deja sin integrar los que no
 *   pueden ser el crítico. Las mismas cuentas en el mismo orden, así que el módulo da los mismos bits.
 * - **Los γ de los materiales (CO-e, SM-1, 2026-12-22):** el módulo de pilares y `calcRcShear` llevan 1,5 y 1,15
 *   fijos. `gammaC` y `gammaS`, opcionales, los cambian (1,3 y 1,0 en la situación sísmica); sin ellos, los
 *   mismos bits. Por subir a Concreta.
 * - **Más de las zapatas, por velocidad (2026-12-23):** el flector de la cara superior sólo se integra si hay
 *   despegue, con los mismos bits; y `soloTerreno`, opcional, no calcula el armado cuando sólo se va a leer el
 *   terreno.
 * - **La bisección de los pilares, por velocidad (2026-12-23):** `computeAxis` integra la sección en 80
 *   bisecciones de 240 tiras; ahora la hace `src/comprobaciones/seccionNM.ts`, con los mismos bits
 *   (`docs/fem3d/optimizacion.md`).
 */
export const PARCHES: readonly { fichero: string; motivo: string; de: string; a: string; corrige?: true }[] = [
  { fichero: "src/lib/calculations/isolatedFooting.ts", motivo: "velocidad: los puntos de las esquinas del perímetro de punzonamiento, guardados (`puntosTramo`); mismos bits", de: parche("zapata-puntos.de.txt"), a: parche("zapata-puntos.a.txt") },
  { fichero: "src/lib/calculations/isolatedFooting.ts", motivo: "velocidad: la integral de la ley lineal en un rectángulo (`integraRect`), sin crear arrays; mismos bits", de: parche("zapata-integra.de.txt"), a: parche("zapata-integra.a.txt") },
  { fichero: "src/lib/calculations/isolatedFooting.ts", motivo: "velocidad: la presión en una vertical del perímetro, con su media altura dada (`altoCon`); mismos bits", de: parche("zapata-alto.de.txt"), a: parche("zapata-alto.a.txt") },
  { fichero: "src/lib/calculations/isolatedFooting.ts", motivo: "velocidad: `tramo` toma los puntos guardados; mismos bits", de: parche("zapata-tramo.de.txt"), a: parche("zapata-tramo.a.txt") },
  ...[
    { fichero: "src/data/defaults.ts", de: "  circBarDiam?: number;\n}\n", a: "  circBarDiam?: number;\n  /** Coeficientes parciales de los materiales. Ausentes ⇒ 1,5 y 1,15; 1,3 y 1,0 en situación accidental (CE Anejo 19 tabla A19.2.1). */\n  gammaC?: number;\n  gammaS?: number;\n}\n" },
    { fichero: "src/lib/calculations/rcColumns.ts", de: "import { getConcrete, getFyd, Es } from '../../data/materials.ts';\n", a: "import { getConcrete, getFyd, Es } from '../../data/materials.ts';\nimport { GAMMA_C, GAMMA_S } from '../../data/factors.ts';\n" },
    { fichero: "src/lib/calculations/rcColumns.ts", de: `${DE_GAMMAS}\n  const cornerArea =`, a: `${A_GAMMAS}\n  const cornerArea =` },
    { fichero: "src/lib/calculations/rcColumns.ts", de: `${DE_GAMMAS}\n  const R = D / 2;`, a: `${A_GAMMAS}\n  const R = D / 2;` },
    { fichero: "src/lib/calculations/rcBeams.ts", de: "  sigmaCp?: number;\n}\n\nexport interface RcShearResult {", a: "  sigmaCp?: number;\n  /** γc del VRd,c. Ausente ⇒ 1,5. */\n  gammaC?: number;\n}\n\nexport interface RcShearResult {" },
    { fichero: "src/lib/calculations/rcBeams.ts", de: "((0.18 / GAMMA_C) * k * Math.pow(100 * rhoL * p.fck, 1 / 3) * p.b * p.d)", a: "((0.18 / (p.gammaC ?? GAMMA_C)) * k * Math.pow(100 * rhoL * p.fck, 1 / 3) * p.b * p.d)" },
    { fichero: "src/lib/calculations/rcBeams.ts", de: "((0.051 / GAMMA_C) * Math.pow(k, 1.5) * Math.sqrt(p.fck) * p.b * p.d)", a: "((0.051 / (p.gammaC ?? GAMMA_C)) * Math.pow(k, 1.5) * Math.sqrt(p.fck) * p.b * p.d)" },
  ].map((x) => ({ ...x, motivo: "entrada opcional: los γ de los materiales (CO-e, SM-1), para la situación sísmica; sin ellos, los mismos bits" })),
  // Por velocidad (2026-12-23, `docs/fem3d/optimizacion.md`)
  { fichero: "src/lib/calculations/isolatedFooting.ts", motivo: "velocidad: el flector que tracciona la cara superior, sólo donde el terreno no puede con el peso; mismos bits", de: parche("zapata-flector.de.txt"), a: parche("zapata-flector.a.txt") },
  { fichero: "src/lib/calculations/isolatedFooting.ts", motivo: "velocidad: una cota de lo que descuenta el terreno en cada perímetro de punzonamiento (`cotaDentro`)", de: parche("zapata-perimetro.de.txt"), a: parche("zapata-perimetro.a.txt") },
  { fichero: "src/lib/calculations/isolatedFooting.ts", motivo: "velocidad: el perímetro crítico, integrando sólo los que pueden serlo; mismos bits", de: parche("zapata-critico.de.txt"), a: parche("zapata-critico.a.txt") },
  { fichero: "src/data/defaults.ts", motivo: "entrada opcional, por velocidad: sólo lo del terreno (sin el punzonamiento ni la armadura superior, cuyas filas entonces no valen); sin ella, los mismos bits", de: "  phi_sup_y:          number;  // mm\n  s_sup_y:            number;  // mm\n}\n", a: "  phi_sup_y:          number;  // mm\n  s_sup_y:            number;  // mm\n  /** Sólo se van a leer la presión, la excentricidad, el vuelco, el deslizamiento y las vigas: ni el punzonamiento ni la armadura superior se calculan, y sus filas no valen. */\n  soloTerreno?:       boolean;\n}\n" },
  { fichero: "src/lib/calculations/isolatedFooting.ts", motivo: "entrada opcional: la armadura superior no se calcula con `soloTerreno`", de: "  const plano = planoPresiones(V_sup,", a: "  const plano = inp.soloTerreno ? null : planoPresiones(V_sup," },
  { fichero: "src/lib/calculations/isolatedFooting.ts", motivo: "entrada opcional: las leyes de presión del armado no se calculan con `soloTerreno`", de: "plano: planoPresiones(V, My / V, Mx / V, B, L), q: W_tot / (B * L),", a: "plano: inp.soloTerreno ? null : planoPresiones(V, My / V, Mx / V, B, L), q: W_tot / (B * L)," },
  { fichero: "src/lib/calculations/rcColumns.ts", motivo: "velocidad: la bisección del axil (`computeAxis`), con las integraciones justas (`src/comprobaciones/seccionNM.ts`); mismos bits", de: parche("pilar-axil.de.txt"), a: parche("pilar-axil.a.txt") },
  { fichero: "src/lib/calculations/rcColumns.ts", motivo: "velocidad: la importación de `seccionNM`", de: "/** One rebar layer of the fiber model.", a: "import { seccionNM } from '../../../seccionNM.ts';\n\n/** One rebar layer of the fiber model." },
];

/** Una importación relativa: `from '…'`, `import('…')` o `import '…'`. */
const IMPORTACION = /((?:from\s+|import\s*\(\s*|^\s*import\s+)['"])(\.[^'"]*)(['"])/gm;
/** El texto de una copia sin las extensiones que se le añadieron: el de Concreta. */
/** Una ruta importada sin lo que se le añadió: `.ts`, o `/index.ts` si era una carpeta (`./index` y `../index` son ficheros). */
const sinExtension = (esp: string): string => {
  const sin = esp.replace(/\.tsx?$/, "");
  const m = /^(.*)\/index$/.exec(sin);
  return m && !/^\.{1,2}$/.test(m[1]!.split("/").pop()!) ? m[1]! : sin;
};
export const sinExtensiones = (texto: string) => texto.replace(IMPORTACION, (_, a: string, esp: string, c: string) => `${a}${sinExtension(esp)}${c}`);

export interface Manifiesto {
  repositorio: string;
  /** Lo único que se cambia en todas las copias. */
  transformacion: string;
  commit: string;
  licencia: string;
  /** `sha256`, el de la copia; `sha256Origen`, el del fichero de Concreta. */
  ficheros: { origen: string; destino: string; sha256: string; sha256Origen: string }[];
  parches: { fichero: string; motivo: string }[];
  /** Ficheros de Concreta que no se copian y llevan en su sitio uno propio. */
  sustituciones: { fichero: string; destino: string; motivo: string; sha256: string }[];
}

const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const destinoDe = (origen: string) => posix.join(DESTINO, origen.replace(/^src\//, ""));

function ficherosDe(dir: string, base = dir): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? ficherosDe(p, base) : [p.slice(base.length + 1).replaceAll("\\", "/")];
  });
}

/** Lo que no casa con el manifiesto: vacío si la copia está entera y sin tocar. */
export function verificar(raiz = RAIZ): string[] {
  const dir = join(raiz, DESTINO);
  const m = JSON.parse(readFileSync(join(dir, MANIFIESTO), "utf8")) as Manifiesto;
  const fallos: string[] = [];
  const previstos = new Set([MANIFIESTO, LEEME]);
  for (const f of m.ficheros) {
    previstos.add(f.destino.slice(DESTINO.length + 1));
    const p = join(raiz, f.destino);
    if (!existsSync(p)) fallos.push(`falta ${f.destino}`);
    else if (sha256(readFileSync(p)) !== f.sha256) fallos.push(`${f.destino} no tiene el sha256 del manifiesto`);
    // Sin parches, la copia sin las extensiones añadidas es el fichero de Concreta
    else if (!m.parches.some((x) => x.fichero === f.origen) && sha256(new TextEncoder().encode(sinExtensiones(readFileSync(p, "utf8")))) !== f.sha256Origen)
      fallos.push(`${f.destino} no es el original de Concreta con las extensiones añadidas`);
  }
  for (const f of m.sustituciones) {
    previstos.add(f.destino.slice(DESTINO.length + 1));
    const p = join(raiz, f.destino);
    if (!existsSync(p)) fallos.push(`falta ${f.destino}`);
    else if (sha256(readFileSync(p)) !== f.sha256) fallos.push(`${f.destino} no tiene el sha256 del manifiesto`);
  }
  for (const f of ficherosDe(dir)) if (!previstos.has(f)) fallos.push(`${DESTINO}/${f} no está en el manifiesto`);
  return fallos;
}

function copiar(clon: string): void {
  const git = (...a: string[]) => execFileSync("git", ["-C", clon, ...a], { maxBuffer: 1 << 28 });
  const arbol = new Set(git("ls-tree", "-r", "--name-only", COMMIT, "src").toString().split("\n").filter(Boolean));
  const leer = (ruta: string) => new Uint8Array(git("show", `${COMMIT}:${ruta}`));

  const sustituidos = new Set(SUSTITUCIONES.map((x) => x.fichero));
  /** Por fichero, la extensión que le falta a cada importación relativa. */
  const extensiones = new Map<string, Map<string, string>>();
  // El cierre de las importaciones relativas.
  const contenido = new Map<string, Uint8Array>();
  const cola = [...ENTRADAS];
  while (cola.length) {
    const ruta = cola.pop()!;
    if (contenido.has(ruta)) continue;
    if (!arbol.has(ruta)) throw new Error(`${ruta} no está en Concreta en ${COMMIT.slice(0, 7)}`);
    const bytes = leer(ruta);
    contenido.set(ruta, bytes);
    const texto = new TextDecoder().decode(bytes);
    if (new TextEncoder().encode(texto).length !== bytes.length) throw new Error(`${ruta} no es UTF-8 limpio`);
    const extension = new Map<string, string>();
    extensiones.set(ruta, extension);
    for (const m of texto.matchAll(/(?:from\s+|import\s*\(\s*|^\s*import\s+)['"]([^'"]+)['"]/gm)) {
      const esp = m[1]!;
      if (!esp.startsWith(".")) {
        if (!EXTERNAS.has(esp)) throw new Error(`${ruta} importa «${esp}», que no es una ruta relativa ni está en EXTERNAS`);
        continue;
      }
      const base = posix.normalize(posix.join(posix.dirname(ruta), esp));
      const hallado = [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find((c) => arbol.has(c));
      if (hallado) extension.set(esp, hallado.slice(base.length));
      if (hallado && sustituidos.has(hallado)) continue;
      if (!hallado) throw new Error(`${ruta} importa «${esp}», que no se encuentra`);
      cola.push(hallado);
    }
  }

  const dir = join(RAIZ, DESTINO);
  rmSync(dir, { recursive: true, force: true });
  const manifiesto: Manifiesto = {
    repositorio: REPOSITORIO,
    commit: COMMIT,
    licencia: "PolyForm Noncommercial 1.0.0 — Required Notice: Copyright Javier Ramírez Bandera",
    transformacion: "las importaciones relativas, con la extensión de su fichero (.ts, o /index.ts si importan una carpeta), que Node exige; sha256Origen es el del fichero de Concreta",
    ficheros: [],
    parches: PARCHES.map(({ fichero, motivo }) => ({ fichero, motivo })),
    sustituciones: [],
  };
  for (const origen of [...contenido.keys()].sort()) {
    let bytes = contenido.get(origen)!;
    const sha256Origen = sha256(bytes);
    const parches = PARCHES.filter((p) => p.fichero === origen);
    {
      const ext = extensiones.get(origen)!;
      let texto = new TextDecoder().decode(bytes).replace(IMPORTACION, (_, a: string, esp: string, c: string) => `${a}${esp}${ext.get(esp) ?? ""}${c}`);
      if (!parches.length && sinExtensiones(texto) !== new TextDecoder().decode(bytes)) throw new Error(`${origen}: quitar las extensiones no devuelve el original`);
      for (const p of parches) {
        if (texto.split(p.de).length !== 2) throw new Error(`El parche de ${origen} («${p.motivo}») no casa una sola vez`);
        texto = texto.replace(p.de, () => p.a);
      }
      bytes = new TextEncoder().encode(texto);
    }
    const destino = destinoDe(origen);
    mkdirSync(dirname(join(RAIZ, destino)), { recursive: true });
    writeFileSync(join(RAIZ, destino), bytes);
    manifiesto.ficheros.push({ origen, destino, sha256: sha256(bytes), sha256Origen });
  }
  for (const x of SUSTITUCIONES) {
    const destino = destinoDe(x.fichero);
    const bytes = new TextEncoder().encode(x.contenido);
    mkdirSync(dirname(join(RAIZ, destino)), { recursive: true });
    writeFileSync(join(RAIZ, destino), bytes);
    manifiesto.sustituciones.push({ fichero: x.fichero, destino, motivo: x.motivo, sha256: sha256(bytes) });
  }
  writeFileSync(join(dir, MANIFIESTO), JSON.stringify(manifiesto, null, 2) + "\n");
  writeFileSync(
    join(dir, LEEME),
    [
      "# Copias de Concreta",
      "",
      `Módulos de comprobación de [Concreta](${REPOSITORIO}), copiados del commit \`${COMMIT}\``,
      "por `scripts/copiar-concreta.ts` (fase CO, `docs/fem3d/comprobaciones.md` §4.1).",
      "",
      "- **Un solo cambio, mecánico:** las importaciones relativas llevan la extensión `.ts`, que Node",
      "  exige. El manifiesto guarda el sha256 del original de cada fichero.",
      "- **Los parches** del manifiesto (`parches`), con su motivo: cambios mínimos que no cambian lo que",
      "  calcula el módulo (los de velocidad, con los mismos bits; los γ, entradas opcionales), pensados",
      "  para subirlos a Concreta. Están en `scripts/copiar-concreta.ts` y `scripts/parches-concreta/`.",
      "- **No se editan a mano.** `manifiesto.json` lleva el origen y el sha256 de cada fichero, y",
      "  `src/comprobaciones/copias.test.ts` los comprueba. Para cambiar algo, se cambia el script.",
      "- **Lo único que no es de Concreta** son los ficheros de `sustituciones` del manifiesto, propios",
      "  de este repositorio y con su motivo.",
      "- **Licencia:** PolyForm Noncommercial 1.0.0 (<https://polyformproject.org/licenses/noncommercial/1.0.0>).",
      "",
      "  Required Notice: Copyright Javier Ramírez Bandera",
      "",
      "  Publicadas aquí con el permiso de Carlos Aguilar (2026-11-21, CO-a); véase `NOTICE`.",
      "",
    ].join("\n"),
  );
  console.log(`${manifiesto.ficheros.length} ficheros de Concreta ${COMMIT.slice(0, 7)} en ${DESTINO}`);
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args.includes("--verificar")) {
    const fallos = verificar();
    for (const f of fallos) console.error(f);
    if (fallos.length) process.exit(1);
    console.log("Las copias de Concreta casan con su manifiesto.");
  } else {
    const i = args.indexOf("--clon");
    copiar(resolve(RAIZ, i >= 0 ? args[i + 1]! : "../Concreta EST/concreta-v2"));
    const fallos = verificar();
    if (fallos.length) throw new Error(fallos.join("\n"));
  }
}
