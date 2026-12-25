import { describe, expect, it } from "vitest";
import { Desarrollo, NoCuadra } from "./desarrollo.ts";
import { cifra, escribir, evaluar, leer, sinMarcas } from "./expresion.ts";

const con = (v: Record<string, number>) => (id: string) => v[id]!;
const texto = (f: string) => escribir(leer(f), (id) => id);

describe("las fórmulas de una justificación", () => {
  it("se evalúan con la precedencia de siempre", () => {
    expect(evaluar(leer("2 + 3*4^2/(1 + 1) - 1"), con({}))).toBe(25);
    expect(evaluar(leer("-a^2"), con({ a: 3 }))).toBe(-9);
    expect(evaluar(leer("a - b - c"), con({ a: 10, b: 3, c: 2 }))).toBe(5);
    expect(evaluar(leer("a/b/c"), con({ a: 24, b: 3, c: 2 }))).toBe(4);
    expect(evaluar(leer("max(min(a, b), sqrt(16), abs(-3))"), con({ a: 9, b: 5 }))).toBe(5);
  });

  it("se escriben con los paréntesis que hacen falta y ninguno más", () => {
    expect(texto("a*(b + c)")).toBe("a · (b + c)");
    expect(texto("a - (b - c)")).toBe("a − (b − c)");
    expect(texto("a/(b*c)")).toBe("a / (b · c)");
    expect(texto("(a*b)/c")).toBe("a · b / c");
    expect(texto("a^2/6")).toBe("a^{2} / 6");
    expect(texto("max(0.6*a, sqrt(b))")).toBe("máx(0,6 · a; √(b))");
    expect(texto("a/1000000")).toBe("a / 10^{6}");
  });

  it("un valor negativo o en potencia de diez va entre paréntesis dentro de un producto", () => {
    const v = { a: -2.5, b: 1.23e-5 };
    expect(escribir(leer("3*a*b"), (id) => cifra(con(v)(id)))).toBe("3 · (−2,5) · (1,23·10^{−5})");
    // Un símbolo que ya es una resta, también
    expect(escribir(leer("s*e"), (id) => ({ s: "s", e: "a − b" })[id]!)).toBe("s · (a − b)");
  });

  it("lo que no se entiende es un error, no otra cosa", () => {
    for (const f of ["a +", "(a", "a b", "a $ b", "min(a"]) expect(() => leer(f)).toThrow();
  });

  it("las cifras: cuatro significativas, con coma y sin ceros de más", () => {
    expect([80.48218, 250, 0.8418972897, 1234.56, 0.00003, -67.7577, 0, 9999999].map(cifra)).toEqual(["80,48", "250", "0,8419", "1235", "3·10^{−5}", "−67,76", "0", "9999999"]);
    expect(sinMarcas("V_{Rd,c} = 3·10^{−5}")).toBe("VRd,c = 3·10⁻⁵");
  });
});

describe("Desarrollo", () => {
  it("un paso que no da el valor de la comprobación no se enseña", () => {
    const d = new Desarrollo().bloque("x");
    d.dato("a", "a", 2);
    expect(d.paso("b", "b", "3*a", "", { modulo: 6 })).toBe(6);
    expect(() => d.paso("c", "c", "3*a", "", { modulo: 6.1 })).toThrow(NoCuadra);
    expect(() => d.paso("c", "c", "3*z")).toThrow(/z/);
  });
});
