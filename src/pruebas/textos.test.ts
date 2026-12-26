/**
 * Los textos de la app no nombran software comercial (decisión del usuario; `auditoria-ui.md`, UI-42).
 * En los comentarios y en la documentación sí: aquí se quitan los comentarios y se busca en lo que
 * queda (el código, sus literales y el texto de JSX), en `app/src` y en `src`, sin las pruebas.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { soloCodigos, textoApp } from "../../app/src/fmt.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
const COMERCIAL = /SAP\s?2000|CYPECAD|\bCYPE\b|ETABS|\bCSI\b/;

function ficheros(dir: string): string[] {
  const r: string[] = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) {
      if (n !== "node_modules" && n !== "pkg" && n !== "test" && n !== "pruebas") r.push(...ficheros(p));
    } else if (/\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n)) r.push(p);
  }
  return r;
}

/**
 * El fuente sin comentarios (los de línea, los de bloque y los de JSX); los literales se quedan.
 * Las expresiones regulares (una `/` donde empieza una expresión) se saltan enteras: una comilla en
 * una clase como `/[:*?"<>|]/` abría si no un literal que se comía cientos de líneas.
 */
function sinComentarios(s: string): string {
  let r = "";
  for (let i = 0; i < s.length; ) {
    const c = s[i]!;
    if (c === "/" && s[i + 1] === "/") {
      while (i < s.length && s[i] !== "\n") i++;
    } else if (c === "/" && s[i + 1] === "*") {
      const f = s.indexOf("*/", i + 2);
      i = f < 0 ? s.length : f + 2;
    } else if (c === "/" && empiezaExpresion(r)) {
      let j = i + 1;
      let clase = false;
      while (j < s.length && s[j] !== "\n" && (clase || s[j] !== "/")) {
        if (s[j] === "\\") j++;
        else if (s[j] === "[") clase = true;
        else if (s[j] === "]") clase = false;
        j++;
      }
      r += s.slice(i, j + 1);
      i = j + 1;
    } else if (c === '"' || c === "'" || c === "`") {
      let j = i + 1;
      while (j < s.length && s[j] !== c) j += s[j] === "\\" ? 2 : 1;
      r += s.slice(i, j + 1);
      i = j + 1;
    } else {
      r += c;
      i++;
    }
  }
  return r;
}

/** Una `/` es una expresión regular y no una división si lo de antes no acaba un valor. */
function empiezaExpresion(antes: string): boolean {
  const t = antes.trimEnd();
  if (!t) return true;
  if (/(^|[^\w$])(return|typeof|case|do|else|in|of|void|yield|await)$/.test(t)) return true;
  return "(,=:[!&|?{};+-*%<>~^".includes(t[t.length - 1]!);
}

describe("los textos de la app no nombran software comercial ni lo interno", () => {
  it("quita los comentarios y deja los literales", () => {
    expect(sinComentarios(`a = "x // y"; // SAP2000\n/* ETABS */ b = 'CSI'`)).toBe(`a = "x // y"; \n b = 'CSI'`);
  });

  it("salta las expresiones regulares con comillas, y una división no es una", () => {
    expect(sinComentarios(`n.replace(/[\\\\/:*?"<>|]+/g, " ");\n// CYPECAD\nx = a / b; // ETABS`)).toBe(`n.replace(/[\\\\/:*?"<>|]+/g, " ");\n\nx = a / b; `);
  });

  it("UI-43: los literales de la app no llevan códigos internos ni órdenes de la CLI", () => {
    // `origen.ts` lee los guardados de la CLI por su ruta
    const permitidos = /sesion[\\/]origen\.ts/;
    const malos: string[] = [];
    for (const f of ficheros(join(RAIZ, "app", "src"))) {
      if (permitidos.test(f) || /[\\/]fmt\.ts$/.test(f)) continue;
      for (const l of sinComentarios(readFileSync(f, "utf8")).split("\n")) {
        const parentesis = [...l.matchAll(/\(([^()]*)\)/g)].some((m) => soloCodigos(m[1]!));
        if (parentesis || /\bfem (validar|calcular|compilar|consultar|resumen|render|revisar)\b|\.fem\/|\bSPR\b|ε_snap/.test(l)) malos.push(`${relative(RAIZ, f)}: ${l.trim().slice(0, 140)}`);
      }
    }
    expect(malos).toEqual([]);
  });

  it("textoApp quita lo interno de los textos del motor y del compilador", () => {
    expect(textoApp("Axil sin valor: está en un diafragma rígido (C1-d).")).toBe("Axil sin valor: está en un diafragma rígido.");
    expect(textoApp("Losas malladas (h = 0.75 m) (H52, C2-a, G-4).")).toBe("Losas malladas (h = 0,75 m).");
    // UI2-7: las descripciones sin tildes de las comprobaciones; un código no se toca
    expect(textoApp("Apoyo de inicio: Separacion maxima entre estribos")).toBe("Apoyo de inicio: Separación máxima entre estribos");
    expect(textoApp("Armadura minima traccion; Momento resistente MRd >= Md; MEd <= MRd(N)")).toBe("Armadura mínima tracción; Momento resistente MRd ≥ Md; MEd ≤ MRd(N)");
    expect(textoApp("la fila torsion-separacion")).toBe("la fila torsion-separacion");
    expect(textoApp("Los paños (F1, F2) no llevan franjas: sus viguetas, con «fem consultar pieza».")).toBe("Los forjados (F1, F2) no llevan franjas: sus viguetas, en Resultados · Diagramas.");
    expect(textoApp("el micropilote de la obra no tiene su placa (armado.micropilote); «fem armar» lo propone")).toBe("el micropilote de la obra no tiene su placa; «Proponer» lo pone");
    expect(textoApp("El muro M1 no tiene armado: escríbalo en armado.muros o propóngalo con fem armar.")).not.toContain("fem");
    expect(textoApp("el cálculo une a ε_snap sus zonas (C2-b).")).toBe("el cálculo une a menos de la tolerancia de unión sus zonas.");
  });

  it("ni en app/src ni en src, fuera de los comentarios", () => {
    const malos: string[] = [];
    for (const f of [...ficheros(join(RAIZ, "app", "src")), ...ficheros(join(RAIZ, "src"))]) {
      for (const l of sinComentarios(readFileSync(f, "utf8")).split("\n")) if (COMERCIAL.test(l)) malos.push(`${relative(RAIZ, f)}: ${l.trim().slice(0, 120)}`);
    }
    expect(malos).toEqual([]);
  });
});
