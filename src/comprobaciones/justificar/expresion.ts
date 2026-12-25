/**
 * Fase JU (`docs/fem3d/justificacion.md` §2, regla 3): las fórmulas de una justificación. Cada una se escribe
 * una vez, como una operación (`As*fyd/1000`), y de ella salen las tres cosas que se necesitan: lo que vale
 * con los símbolos de antes, la fórmula y la fórmula con sus números. Así lo escrito y lo calculado no pueden
 * ser cosas distintas.
 *
 * Gramática: números, `pi`, símbolos (letras, cifras y `_`), `+ - * / ^`, paréntesis y las funciones `min`, `max`,
 * `sqrt` y `abs`, con sus argumentos separados por comas.
 *
 * Lo escrito lleva marcas para los subíndices y los exponentes, `_{…}` y `^{…}`: la app las dibuja y
 * `sinMarcas` las quita.
 */
export type Nodo =
  | { t: "num"; v: number }
  | { t: "pi" }
  | { t: "sim"; id: string }
  | { t: "neg"; a: Nodo }
  | { t: "op"; op: "+" | "-" | "*" | "/" | "^"; a: Nodo; b: Nodo }
  | { t: "fun"; f: "min" | "max" | "sqrt" | "abs"; args: Nodo[] };

const FUNCIONES = new Set(["min", "max", "sqrt", "abs"]);

export function leer(texto: string): Nodo {
  const fichas = texto.match(/\d+(?:\.\d+)?(?:e[+-]?\d+)?|[A-Za-z_][A-Za-z0-9_]*|[-+*/^(),]/g) ?? [];
  if (fichas.join("") !== texto.replace(/\s+/g, "")) throw new Error(`La fórmula «${texto}» no se entiende.`);
  let i = 0;
  const toma = (x: string) => {
    if (fichas[i] !== x) throw new Error(`En la fórmula «${texto}» se esperaba «${x}».`);
    i++;
  };
  const suma = (): Nodo => {
    let a = producto();
    while (fichas[i] === "+" || fichas[i] === "-") {
      const op = fichas[i++] as "+" | "-";
      a = { t: "op", op, a, b: producto() };
    }
    return a;
  };
  const producto = (): Nodo => {
    let a = signo();
    while (fichas[i] === "*" || fichas[i] === "/") {
      const op = fichas[i++] as "*" | "/";
      a = { t: "op", op, a, b: signo() };
    }
    return a;
  };
  const signo = (): Nodo => {
    if (fichas[i] !== "-") return potencia();
    i++;
    return { t: "neg", a: signo() };
  };
  const potencia = (): Nodo => {
    const a = atomo();
    if (fichas[i] !== "^") return a;
    i++;
    return { t: "op", op: "^", a, b: signo() };
  };
  const atomo = (): Nodo => {
    const x = fichas[i++];
    if (x === undefined) throw new Error(`La fórmula «${texto}» está a medias.`);
    if (x === "(") {
      const a = suma();
      toma(")");
      return a;
    }
    if (/^\d/.test(x)) return { t: "num", v: Number(x) };
    if (!/^[A-Za-z_]/.test(x)) throw new Error(`En la fórmula «${texto}» sobra «${x}».`);
    if (x === "pi") return { t: "pi" };
    if (!FUNCIONES.has(x)) return { t: "sim", id: x };
    toma("(");
    const args = [suma()];
    while (fichas[i] === ",") {
      i++;
      args.push(suma());
    }
    toma(")");
    return { t: "fun", f: x as "min", args };
  };
  const r = suma();
  if (i !== fichas.length) throw new Error(`En la fórmula «${texto}» sobra «${fichas[i]}».`);
  return r;
}

export function evaluar(n: Nodo, valor: (id: string) => number): number {
  switch (n.t) {
    case "num":
      return n.v;
    case "pi":
      return Math.PI;
    case "sim":
      return valor(n.id);
    case "neg":
      return -evaluar(n.a, valor);
    case "fun": {
      const x = n.args.map((a) => evaluar(a, valor));
      return n.f === "min" ? Math.min(...x) : n.f === "max" ? Math.max(...x) : n.f === "sqrt" ? Math.sqrt(x[0]!) : Math.abs(x[0]!);
    }
    case "op": {
      const [a, b] = [evaluar(n.a, valor), evaluar(n.b, valor)];
      return n.op === "+" ? a + b : n.op === "-" ? a - b : n.op === "*" ? a * b : n.op === "/" ? a / b : a ** b;
    }
  }
}

const NOMBRE = { min: "mín", max: "máx" } as const;
const PESO = { "+": 1, "-": 1, "*": 2, "/": 2, "^": 4 } as const;
const peso = (n: Nodo): number => (n.t === "op" ? PESO[n.op] : n.t === "neg" ? 1 : 9);

/** Un número de los que van en la propia fórmula (0,9; 1000; un millón, como potencia de diez). */
const constante = (v: number): string => {
  const e = Math.round(Math.log10(v));
  return v >= 1e4 && 10 ** e === v ? `10^{${e}}` : String(v).replace(".", ",");
};

/** La operación escrita, con lo que dé `simbolo` en el sitio de cada símbolo (su nombre o su valor). */
export function escribir(n: Nodo, simbolo: (id: string) => string): string {
  const con = (x: Nodo, minimo: number): string => {
    const s = escribir(x, simbolo);
    // Un valor negativo o en potencia de diez, o un símbolo que ya es una resta («ε_{sm} − ε_{cm}»), dentro de una operación, entre paréntesis
    const suelto = x.t === "sim" && minimo > 1 && (s.startsWith("−") || s.includes("·10^") || / [−+] /.test(s));
    return peso(x) < minimo || suelto ? `(${s})` : s;
  };
  switch (n.t) {
    case "num":
      return constante(n.v);
    case "pi":
      return "π";
    case "sim":
      return simbolo(n.id);
    case "neg":
      return `−${con(n.a, 2)}`;
    case "fun":
      return n.f === "sqrt" ? `√(${escribir(n.args[0]!, simbolo)})` : n.f === "abs" ? `|${escribir(n.args[0]!, simbolo)}|` : `${NOMBRE[n.f]}(${n.args.map((a) => escribir(a, simbolo)).join("; ")})`;
    case "op":
      if (n.op === "^") return `${con(n.a, 5)}^{${escribir(n.b, simbolo)}}`;
      if (n.op === "+") return `${con(n.a, 1)} + ${con(n.b, 2)}`;
      if (n.op === "-") return `${con(n.a, 1)} − ${con(n.b, 2)}`;
      if (n.op === "*") return `${con(n.a, 2)} · ${con(n.b, 3)}`;
      return `${con(n.a, 2)} / ${con(n.b, 3)}`;
  }
}

/** Un número con cuatro cifras, sin ceros de más; los muy pequeños o muy grandes, en potencia de diez. */
export function cifra(x: number): string {
  if (!Number.isFinite(x)) return x > 0 ? "∞" : "−∞";
  // Por debajo de esto sólo hay redondeo
  if (Math.abs(x) < 1e-12) return "0";
  const a = Math.abs(x);
  const signo = x < 0 ? "−" : "";
  if (a < 1e-3 || a >= 1e7) {
    let e = Math.floor(Math.log10(a));
    let m = a / 10 ** e;
    if (Number(m.toFixed(3)) >= 10) [m, e] = [m / 10, e + 1];
    return `${signo}${sinCeros(m.toFixed(3))}·10^{${e < 0 ? `−${-e}` : e}}`;
  }
  const decimales = a >= 1000 ? 0 : a >= 100 ? 1 : a >= 10 ? 2 : a >= 1 ? 3 : 3 - Math.floor(Math.log10(a));
  return signo + sinCeros(a.toFixed(decimales));
}
const sinCeros = (s: string) => (s.includes(".") ? s.replace(/\.?0+$/, "") : s).replace(".", ",");

const SUPER: Record<string, string> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "−": "⁻" };
/** Lo escrito sin marcas, para un texto corrido: «V_{Rd,c}», «VRd,c»; «10^{6}», «10⁶»; «x^{1 / 3}», «x^(1 / 3)». */
export const sinMarcas = (s: string): string =>
  s.replace(/_\{([^{}]*)\}/g, "$1").replace(/\^\{([^{}]*)\}/g, (_, e: string) => (/^[−\d]+$/.test(e) ? [...e].map((c) => SUPER[c]).join("") : `^(${e})`));
