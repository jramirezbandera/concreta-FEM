/** PL5 (`docs/fem3d/planos.md` §14): los cuadros de la obra, contra cuentas y tablas escritas aparte. */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import type { Primitiva } from "./dibujo.ts";
import { hormigonesObra, tablasGenerales } from "./generales.ts";
import { juegoPlanos, type ProyectoPlanos } from "./juego.ts";
import { ponerTablas, type Tabla } from "./tablas.ts";

const leer = (n: string) => JSON.parse(readFileSync(`validacion/ejemplos/app/${n}.json`, "utf8")) as ProyectoPlanos;
const M = leer("muestrario");
const de = (p: ProyectoPlanos) => tablasGenerales(p, (id) => id);
const tabla = (p: ProyectoPlanos, t: string) => de(p).tablas.find((x) => x.titulo.startsWith(t));
const textos = (ps: readonly Primitiva[]) => ps.flatMap((q) => (q.tipo === "texto" ? [q.texto] : []));

it("el hormigón: la tipificación con el fck del modelo y lo que la obra dice", () => {
  const p: ProyectoPlanos = { ...M, obra: { ...M.obra, hormigon: { exposicion: { muros: ["XC4", "XS1"] }, consistencia: { muros: "plastica" }, arido: 12, cemento: "CEM I", control: "intenso", vidaUtil: 50 } } };
  const t = tabla(p, "Hormigón")!;
  const muros = t.filas.find((f) => f[0] === "Muros")!;
  expect(muros[1]).toBe("HA-30/P/12/XC4+XS1");
  // CE tabla 43.2.1.a: XC4, 0,55 y 300; XS1, 0,50 y 300. Manda lo más exigente de las dos
  expect([muros[3], muros[4]]).toEqual(["0,50", "300"]);
  expect(muros[6]).toBe("20,0");
  expect(t.notas!.join(" ")).toContain("control".replace("c", "C") + " de la ejecución intenso: margen de recubrimiento de 5 mm");
  // Lo escrito no se vuelve a pedir; el recubrimiento corto se avisa
  const avisos = de(p).avisos;
  expect(avisos.some((a) => a.startsWith("Del hormigón se han supuesto") && /árido|control/.test(a))).toBe(false);
  expect(avisos.some((a) => /^Muros.*recubrimiento de \d+ mm es menor/.test(a))).toBe(true);
});

it("los hormigones de cada elemento salen de sus piezas", () => {
  const h = hormigonesObra(M);
  expect([...h.keys()]).toEqual(["muros", "pilares", "forjados"]);
  const con = hormigonesObra({ ...M, armado: { zapatas: { P1: { material: "HA-35" }, P2: {} } } as never, obra: { ...M.obra, materiales: { zapatas: "HA-25" } } });
  expect(con.get("cimentacion")!.map((x) => x.fck)).toEqual([25, 35]);
  // Sin hormigón en el modelo, ni su cuadro ni su norma
  const madera = de(leer("madera")).tablas;
  expect(madera.some((t) => t.titulo === "Hormigón")).toBe(false);
  expect(madera.at(-1)!.filas.some((f) => f[0] === "Hormigón")).toBe(false);
});

it("las cargas de cada planta: el peso propio, las de todo el forjado, las de zona y las lineales", () => {
  const p: ProyectoPlanos = {
    modelo: {
      plantas: [{ id: "N1", altura: 3 }, { id: "C", altura: null }],
      materiales: [{ id: "HA-25", tipo: "hormigon", fck: 25 }],
      secciones: [],
      casos: [{ id: "PP", pesoPropio: true, accion: { tipo: "G" } }, { id: "CM", accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }, { id: "T", accion: { tipo: "G", permanente: "empuje" } }],
      losas: [
        { id: "L1", planta: "N1", contorno: [[0, 0], [5, 0], [5, 5], [0, 5]], espesor: 0.2, material: "HA-25" },
        { id: "L2", planta: "N1", contorno: [[5, 0], [9, 0], [9, 5], [5, 5]], espesor: 0.2, material: "HA-25" },
      ],
      cargas: [
        { tipo: "superficie", caso: "CM", planta: "N1", q: [0, 0, -2] },
        { tipo: "superficie", caso: "CM", planta: "N1", losa: "L2", q: [0, 0, -1] },
        { tipo: "superficie", caso: "Q", planta: "N1", losa: "L1", q: [0, 0, -3], zona: [[1, 1], [2, 1], [2, 2]] },
        { tipo: "superficie", caso: "T", planta: "N1", q: [0, 0, -9] },
        { tipo: "lineal", caso: "CM", planta: "N1", a: [0, 0], b: [5, 0], q: [0, 0, -7] },
      ],
    } as never,
  };
  expect(tabla(p, "Cargas")!.filas).toEqual([
    ["N1\n±0,00", "L1", "5,00", "2,00", "en zonas, 3,00", "—", "7,00"],
    ["", "L2", "5,00", "2,00 + 1,00", "—", "—", ""],
  ]);
});

it("los coeficientes son los del DB SE y las acciones, las del cálculo", () => {
  const c = tabla(M, "Coeficientes")!.filas;
  expect(c.find((f) => f[0]!.includes("residencial"))!.slice(1)).toEqual(["1,50", "0", "0,7", "0,5", "0,3"]);
  expect(c.find((f) => f[0] === "Viento")!.slice(1)).toEqual(["1,50", "0", "0,6", "0,5", "0"]);
  const a = tabla(M, "Acciones")!.filas;
  expect(a.find((f) => f[0]!.startsWith("Sismo"))![1]).toContain("ab = 0,23·g");
  expect(a.find((f) => f[0]!.startsWith("Viento"))![1]).toContain("Zona A, vb = 26 m/s");
  // Sin viento ni sismo se dice, no se calla
  const { viento: _v, sismo: _s, ...acciones } = M.modelo.acciones!;
  const sin = tabla({ ...M, modelo: { ...M.modelo, acciones } }, "Acciones")!.filas;
  expect(sin.filter((f) => f[1] === "No se ha considerado.").map((f) => f[0])).toEqual(["Viento", "Sismo"]);
});

it("el índice es la lista de láminas, y la de datos generales es la primera", () => {
  for (const n of ["muestrario", "viviendas", "1022"]) {
    const j = juegoPlanos(leer(n));
    expect(j.laminas.map((l) => l.tipo === "generales")).toEqual(j.laminas.map((_, i) => i === 0));
    const t = textos(j.laminas[0]!.papel);
    const desde = t.indexOf("Contenido");
    for (const l of j.laminas) expect(t.indexOf(l.numero, desde), `${n} ${l.numero}`).toBeGreaterThan(desde);
  }
});

it("una tabla larga sigue en la columna de al lado y en otra hoja, sin perder filas", () => {
  const t: Tabla = { titulo: "T", columnas: [{ titulo: "A", ancho: 1 }, { titulo: "B", ancho: 1 }], filas: Array.from({ length: 60 }, (_, i) => [`a${i}`, `b${i}`]), notas: ["nota"] };
  const hojas = ponerTablas([t], [[0, 0, 80, 100], [90, 0, 80, 100]]);
  expect(hojas.length).toBeGreaterThan(1);
  const todo = hojas.flatMap(textos);
  for (let i = 0; i < 60; i++) expect(todo.filter((x) => x === `a${i}`), `a${i}`).toHaveLength(1);
  expect(todo.filter((x) => x === "nota")).toHaveLength(1);
});
