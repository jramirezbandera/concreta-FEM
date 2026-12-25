/** Con qué modo se abre Resultados la primera vez (hallazgo 5 de `auditoria-ui-navegador.md`). */
import { describe, expect, it } from "vitest";
import { modosConDatos } from "../espacios/modosConDatos.ts";

type E = NonNullable<Parameters<typeof modosConDatos>[0]>;
const e = (plantas: object[], cimentacion?: object[]) => ({ resumen: { plantas }, ...(cimentacion ? { cimentacion } : {}) }) as unknown as E;

describe("los modos de Resultados con algo que enseñar", () => {
  it("con forjados, las losas; una obra de pilares, los pilares; vacía, las reacciones", () => {
    expect(modosConDatos(e([{ losas: [{ id: "L1" }], vigas: { n: 1 }, pilares: { P30: 4 } }]))).toEqual(["losas", "vigas", "pilares", "reacciones"]);
    expect(modosConDatos(e([{ pilares: { P30: 1 } }, {}]))[0]).toBe("pilares");
    expect(modosConDatos(e([{}]))).toEqual(["reacciones"]);
    // Una obra sólo de barras entre dos niveles abre en ellas
    expect(modosConDatos(e([{}]), true)[0]).toBe("barras");
    expect(modosConDatos(null)).toEqual(["reacciones"]);
  });
  it("una zapata metida en el cálculo no es un forjado", () => {
    expect(modosConDatos(e([{ losas: [{ id: "Z1" }], pilares: { P30: 1 } }], [{ losa: "Z1", zapata: true }]))[0]).toBe("pilares");
  });
});
