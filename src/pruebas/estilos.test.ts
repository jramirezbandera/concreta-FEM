/**
 * Las escalas de la interfaz (`auditoria-ui-2.md`, UI2-16): cinco tamaños de letra, los radios, los altos y los espacios.
 * UI-49 fijó los tamaños y, sin una prueba, volvieron a ser doce. Aquí se leen las hojas de estilo
 * y las clases de tamaño de los `.tsx` de `app/src`, y cualquier otro valor falla.
 *
 * Lo que se dibuja en un SVG (el despiece, el alzado de «Situación», los croquis) no entra: sus
 * tamaños van con la escala de cada dibujo.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const APP = join(import.meta.dirname, "..", "..", "app", "src");
/** px: pie y notas, texto secundario, base (I-h), títulos de panel y títulos de diálogo. */
export const LETRA = [11, 12, 13, 15, 18];
/** px: el nombre del último proyecto en la portada del inicio; en ninguna otra hoja. */
const LETRA_PORTADA = { hoja: "inicio.css", px: 28 };
/** px: marcas, insignias y teclas, controles, lo que flota, diálogos; y la píldora. */
export const RADIO = [0, 2, 4, 6, 8, 12, 999];
/**
 * px: rellenos, márgenes y separaciones (`padding`, `margin`, `gap`). 1 para los filetes; lo que
 * pasa de 32 es maquetación (sangrías, el hueco del icono del buscador) y no entra.
 */
export const ESPACIO = [0, 1, 2, 4, 6, 8, 10, 12, 14, 16, 20, 24, 28, 32];
/**
 * px: altos y anchos (`height`, `min-height`, `width`, `min-width`) hasta 48. Por debajo de 20,
 * marcas, iconos y separadores; 20 la insignia, 24 lo denso (`.sel.denso`, `.btn-sm`, la hoja),
 * 28 el control (campos, botones, filas de lista), 32 las filas de un menú, 36 las pestañas y
 * las cabeceras, 44 la barra superior. Lo que pasa de 48 es maquetación y no entra.
 */
export const ALTO = [0, 1, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 44];
const MAQUETA_ESPACIO = 32;
const MAQUETA_ALTO = 48;
/** En los espacios, sólo se salta lo que se dibuja en un SVG; un `calc()`, `clamp()` o `var()` tampoco entra. */
const DIBUJO_ESPACIO = /\btext\b|svg/;
const DIBUJO = /\btext\b|\.sit-|\.despiece|svg|\.dp-|espectro|croquis/;

function ficheros(dir: string, ext: RegExp): string[] {
  const r: string[] = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) {
      if (n !== "test") r.push(...ficheros(p, ext));
    } else if (ext.test(n) && !/\.test\./.test(n)) r.push(p);
  }
  return r;
}

const donde = (p: string, i: number) => `${relative(APP, p).replace(/\\/g, "/")}:${i + 1}`;

describe("escalas de la interfaz", () => {
  const hojas = ficheros(APP, /\.css$/);

  it("las hojas de estilo sólo usan los cinco tamaños de letra", () => {
    const fuera: string[] = [];
    for (const p of hojas) {
      readFileSync(p, "utf8")
        .split("\n")
        .forEach((linea, i) => {
          if (DIBUJO.test(linea.split("{")[0]!)) return;
          for (const m of linea.matchAll(/font-size:\s*([\d.]+)px|font:\s*(?:normal |italic )?(?:\d00 )?([\d.]+)px/g)) {
            const v = Number(m[1] ?? m[2]);
            if (!LETRA.includes(v) && !(v === LETRA_PORTADA.px && p.endsWith(LETRA_PORTADA.hoja))) fuera.push(`${donde(p, i)} → ${v}px`);
          }
        });
    }
    expect(fuera).toEqual([]);
  });

  it("los .tsx sólo usan los cinco tamaños de letra", () => {
    const fuera: string[] = [];
    for (const p of ficheros(APP, /\.tsx$/)) {
      readFileSync(p, "utf8")
        .split("\n")
        .forEach((linea, i) => {
          for (const m of linea.matchAll(/text-\[([\d.]+)px\]|fontSize:\s*([\d.]+)/g)) {
            const v = Number(m[1] ?? m[2]);
            if (!LETRA.includes(v)) fuera.push(`${donde(p, i)} → ${v}px`);
          }
        });
    }
    expect(fuera).toEqual([]);
  });

  it("la marca del foco de un control sale sólo con el teclado (componentes/foco.ts)", () => {
    const fuera: string[] = [];
    for (const p of hojas) {
      readFileSync(p, "utf8")
        .split("\n")
        .forEach((linea, i) => {
          if (/^\s*(\/?\*|:root:not\(\[data-teclado\]\))/.test(linea)) return;
          for (const _ of linea.matchAll(/(?<!option):focus-visible(?!:where\(\[data-teclado\] \*\))/g)) fuera.push(donde(p, i));
        });
    }
    expect(fuera).toEqual([]);
  });

  it("los radios son los de la escala", () => {
    const fuera: string[] = [];
    for (const p of hojas) {
      readFileSync(p, "utf8")
        .split("\n")
        .forEach((linea, i) => {
          for (const m of linea.matchAll(/border(?:-[a-z]+){0,2}-radius:\s*([^;]+)/g)) {
            for (const n of m[1]!.matchAll(/(?<![\d.])([\d.]+)px/g)) {
              if (!RADIO.includes(Number(n[1]))) fuera.push(`${donde(p, i)} → ${n[1]}px`);
            }
          }
        });
    }
    expect(fuera).toEqual([]);
  });

  it("los altos, los anchos pequeños y los espacios de las hojas de estilo son los de la escala", () => {
    const fuera: string[] = [];
    const decl =
      /(?<![-\w])(height|min-height|width|min-width|padding(?:-[a-z]+)?|gap|row-gap|column-gap|margin(?:-[a-z]+)?)\s*:\s*([^;}]+)/g;
    for (const p of hojas) {
      readFileSync(p, "utf8")
        .split("\n")
        .forEach((linea, i) => {
          if (linea.includes("{") && DIBUJO_ESPACIO.test(linea.split("{")[0]!)) return;
          for (const m of linea.matchAll(decl)) {
            if (/calc\(|clamp\(|var\(/.test(m[2]!)) continue;
            const alto = /height|width/.test(m[1]!);
            for (const n of m[2]!.matchAll(/(?<![\d.])(-?[\d.]+)px/g)) {
              const v = Math.abs(Number(n[1]));
              const ok = alto ? v > MAQUETA_ALTO || ALTO.includes(v) : v > MAQUETA_ESPACIO || ESPACIO.includes(v);
              if (!ok) fuera.push(`${donde(p, i)} → ${m[1]}: ${n[1]}px`);
            }
          }
        });
    }
    expect(fuera).toEqual([]);
  });

  it("los .tsx sólo usan altos y espacios de la escala", () => {
    // Las clases de Tailwind de su escala (`p-1.5`, `gap-3`) van de 2 en 2 px; aquí, los valores a
    // mano: las clases con corchetes y los objetos `style`.
    const fuera: string[] = [];
    const corchete = /\b(p[xytblrse]?|m[xytblrse]?|gap(?:-[xy])?|h|min-h|w|min-w|size)-\[(-?[\d.]+)px\]/g;
    const estilo = /\b(height|minHeight|width|minWidth|padding\w*|margin\w*|gap|rowGap|columnGap):\s*(-?[\d.]+)\b(?!\s*[%*/+-])/g;
    for (const p of ficheros(APP, /\.tsx$/)) {
      readFileSync(p, "utf8")
        .split("\n")
        .forEach((linea, i) => {
          for (const m of [...linea.matchAll(corchete), ...linea.matchAll(estilo)]) {
            const v = Math.abs(Number(m[2]));
            const alto = /^(h|min-h|w|min-w|size|height|minHeight|width|minWidth)$/.test(m[1]!);
            const ok = alto ? v > MAQUETA_ALTO || ALTO.includes(v) : v > MAQUETA_ESPACIO || ESPACIO.includes(v);
            if (!ok) fuera.push(`${donde(p, i)} → ${m[1]}: ${m[2]}`);
          }
        });
    }
    expect(fuera).toEqual([]);
  });
});
