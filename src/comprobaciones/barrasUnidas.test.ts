/**
 * Fase MD3 (`docs/fem3d/madera.md` §8): el pandeo y la flecha de las barras a las que llegan otras.
 * - Entre qué puntos pandea un par con nudillo (tabla G.1 del DB SE-M), con correas y sin ellas, un par
 *   con tornapuntas, una correa sobre varios pares y un alero.
 * - Las filas de pandeo, con las longitudes escritas a mano; un β escrito manda.
 * - La flecha, frente a la de la viga biapoyada.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { Consultas } from "../compilador/consultas.ts";
import type { Barra, CargaFisica, ModeloFisico } from "../compilador/fisico.ts";
import type { Seis } from "../motor/modelo.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { consultasDe } from "../../validacion/ae/congelar.ts";
import { comprobarBarras } from "./barras.ts";
import type { DatosMadera } from "./madera/datos.ts";
import { notaPandeo, pandeoBarra, trozoEn } from "./pandeoBarras.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const ART: Seis<boolean> = [false, false, false, false, true, true];
const DOS = { inicio: ART, fin: ART };
const p = (x: number, y: number, dz = 0) => ({ planta: "D", x, y, ...(dz ? { dz } : {}) });

function modelo(barras: Barra[], cargas: CargaFisica[], apoyos: [number, number][], coartados: Seis<boolean> = [true, true, true, true, false, true]): ModeloFisico {
  return {
    plantas: [{ id: "D", altura: null, diafragma: "ninguno" }],
    materiales: [{ id: "M", tipo: "madera", clase: "C24" }],
    secciones: [
      { id: "par", material: "M", forma: "rectangular", b: 0.1, h: 0.2 },
      { id: "nud", material: "M", forma: "rectangular", b: 0.08, h: 0.15 },
    ],
    barras,
    apoyos: apoyos.map(([x, y], i) => ({ id: `A${i}`, planta: "D", x, y, coartados })),
    casos: [
      { id: "G", accion: { tipo: "G" } },
      { id: "S", accion: { tipo: "S", psi: "nieve-hasta-1000" } },
    ],
    cargas,
  };
}
const q = (barra: string, caso: string, v: number): CargaFisica => ({ tipo: "barra", id: `${barra}-${caso}`, caso, barra, ejes: "global", q: [0, 0, -v] });
const consultas = (f: ModeloFisico): Consultas => consultasDe(f);

/** Dos cerchas de par y nudillo (6 m de luz a 45°) a y = 0 y 3; el nudillo, a la cota `z`. */
const cercha = (y: number, z: number, n: string): Barra[] => [
  { id: `I${n}`, inicio: p(0, y), fin: p(3, y, 3), seccion: "par", liberaciones: { fin: ART } },
  { id: `D${n}`, inicio: p(6, y), fin: p(3, y, 3), seccion: "par", liberaciones: { fin: ART } },
  { id: `N${n}`, inicio: p(z, y, z), fin: p(6 - z, y, z), seccion: "nud", liberaciones: DOS },
];
const correa = (id: string, x: number, z: number): Barra => ({ id, inicio: p(x, -0.5, z), fin: p(x, 3.5, z), seccion: "nud", descansa: true });
const apoyosCerchas: [number, number][] = [[0, 0], [6, 0], [0, 3], [6, 3]];
const cargasPares = ["I1", "D1", "I2", "D2"].flatMap((b) => [q(b, "G", 1), q(b, "S", 1.5)]);
const PAR = 3 * Math.SQRT2;

describe("MD3: entre qué puntos pandea una barra", () => {
  it("el par con nudillo: 0,8 veces el par en su plano si el nudillo va a media altura; entero, si va alto", () => {
    for (const [z, beta] of [[1.5, 0.8], [2.5, 1]] as const) {
      const k = consultas(modelo([...cercha(0, z, "1")], cargasPares.slice(0, 4), apoyosCerchas.slice(0, 2)));
      const b = pandeoBarra(k, "I1")!;
      expect(b.canto, String(z)).toEqual([expect.objectContaining({ nudillo: beta, L: expect.closeTo(beta * PAR, 9) })]);
      // De lado no lo sujeta nada: entero
      expect(b.ancho).toEqual([expect.objectContaining({ L: expect.closeTo(PAR, 9) })]);
      expect(b.nudillos).toEqual(["N1"]);
      expect(notaPandeo(b)).toMatch(/nudillo N1 .*tabla G\.1/);
      // El nudillo, de par a par
      expect(pandeoBarra(k, "N1")!.canto).toEqual([expect.objectContaining({ L: expect.closeTo(6 - 2 * z, 9) })]);
      expect(notaPandeo(pandeoBarra(k, "N1")!)).toBeNull();
    }
  });

  it("las correas sujetan al par de lado, no en su plano; y la correa, a los pares en que descansa", () => {
    const k = consultas(modelo([...cercha(0, 1.5, "1"), ...cercha(3, 1.5, "2"), correa("C1", 1, 1), correa("C2", 2, 2)], cargasPares, apoyosCerchas));
    const b = pandeoBarra(k, "I1")!;
    expect(b.canto).toHaveLength(1);
    expect(b.canto[0]!.L).toBeCloseTo(0.8 * PAR, 9);
    expect(b.ancho.map((t) => t.L)).toEqual([1, 1, 1].map((x) => expect.closeTo(x * Math.SQRT2, 9)));
    expect(b.sujetan).toEqual(["C1", "C2"]);
    // La correa: el vuelo por dos, el vano y el otro vuelo; su flecha, entre los pares y en los vuelos
    const c = pandeoBarra(k, "C1")!;
    for (const t of [c.canto, c.ancho]) expect(t.map((x) => [x.L, x.voladizo ?? false])).toEqual([[expect.closeTo(1, 9), true], [expect.closeTo(3, 9), false], [expect.closeTo(1, 9), true]]);
    expect(c.vanos.map((v) => [v.apoyoInicio, v.apoyoFin])).toEqual([[false, true], [true, true], [true, false]]);
    expect(trozoEn(c.canto, 2).L).toBeCloseTo(3, 9);
  });

  it("una tornapunta que no va de par a par sí lo sujeta en su plano", () => {
    // Del pie de un pendolón (1,5 m sobre el durmiente) al medio de cada par
    const barras: Barra[] = [
      ...cercha(0, 1.5, "1").filter((b) => b.id !== "N1"),
      { id: "T", inicio: p(0, 0), fin: p(6, 0), seccion: "par" },
      { id: "K", inicio: p(3, 0), fin: p(3, 0, 3), seccion: "nud", liberaciones: DOS },
      { id: "J1", inicio: p(3, 0, 0.5), fin: p(1.75, 0, 1.75), seccion: "nud", liberaciones: DOS },
      { id: "J2", inicio: p(3, 0, 0.5), fin: p(4.25, 0, 1.75), seccion: "nud", liberaciones: DOS },
    ];
    const k = consultas(modelo(barras, cargasPares.slice(0, 4), apoyosCerchas.slice(0, 2)));
    const b = pandeoBarra(k, "I1")!;
    expect(b.canto.map((t) => t.L)).toEqual([expect.closeTo(1.75 * Math.SQRT2, 9), expect.closeTo(1.25 * Math.SQRT2, 9)]);
    expect(b.ancho).toHaveLength(1);
    expect(b.nudillos).toEqual([]);
    // El pendolón es un poste: sin flecha
    expect(pandeoBarra(k, "K")!.vanos).toEqual([]);
  });
});

describe("MD3: las comprobaciones de una barra partida", () => {
  const filas = (k: Consultas, id: string, piezas?: Record<string, DatosMadera>) => {
    const r = comprobarBarras(k, { ids: [id], filas: true, ...(piezas ? { madera: { piezas } } : {}) });
    if (!r.valido) throw new Error("no se comprueba");
    return { barra: r.valor.barras[0]!, de: (f: string) => r.valor.barras[0]!.filas!.find((x) => x.id === f) };
  };
  it("el pandeo va con esas longitudes: lo mismo que escribiendo su β a mano", () => {
    const k = consultas(modelo([...cercha(0, 1.5, "1")], cargasPares.slice(0, 4), apoyosCerchas.slice(0, 2)));
    const auto = filas(k, "I1");
    const mano = filas(k, "I1", { I1: { betaY: 0.8, betaZ: 1 } });
    const uno = filas(k, "I1", { I1: { betaY: 1, betaZ: 1 } });
    expect(auto.de("pandeo-y")!.aprovechamiento).toBeCloseTo(mano.de("pandeo-y")!.aprovechamiento!, 12);
    expect(uno.de("pandeo-y")!.aprovechamiento!).toBeGreaterThan(auto.de("pandeo-y")!.aprovechamiento!);
    expect(auto.barra.pandeo).toMatch(/3,39 m, y en el del ancho, 4,24 m/);
    // Las demandas llegan a la estación del nudillo, donde la barra tiene su mayor momento
    expect(auto.de("pandeo-y")!.s).toBeGreaterThan(0);
  });

  it("la flecha de un par biapoyado es la de la viga: 5·q·L⁴/(384·E·I), más la de cortante, con su fluencia", () => {
    const L = 4;
    const f = modelo([{ id: "B", inicio: p(0, 0), fin: p(L, 0), seccion: "par" }], [q("B", "G", 1), q("B", "S", 1.5)], [[0, 0], [L, 0]]);
    const k = consultas(f);
    const r = filas(k, "B");
    const [E, G] = [11e6, 0.69e6];
    const [A, I] = [0.1 * 0.2, (0.1 * 0.2 ** 3) / 12];
    const delta = (w: number) => (5 * w * L ** 4) / (384 * E * I) + (w * L ** 2) / (8 * G * ((5 / 6) * A));
    const kdef = 0.6;
    // Confort: sólo la nieve; apariencia: la casi permanente (ψ2 = 0) con la fluencia
    expect(r.de("flecha-confort")!.aprovechamiento).toBeCloseTo(delta(1.5) / (L / 350), 6);
    expect(r.de("flecha-apariencia")!.aprovechamiento).toBeCloseTo(((1 + kdef) * delta(1)) / (L / 300), 6);
    expect(r.de("flecha-integridad")!.aprovechamiento).toBeCloseTo((delta(2.5) + kdef * delta(1)) / (L / 400), 6);
    // Con la obra a L/500, la primera sube
    const r5 = comprobarBarras(k, { filas: true, flechaActiva: 500 });
    expect(r5.valido && r5.valor.barras[0]!.filas!.find((x) => x.id === "flecha-integridad")!.aprovechamiento).toBeCloseTo((delta(2.5) + kdef * delta(1)) / (L / 500), 6);
  });

  it("la correa: la flecha de cada vano respecto a sus apoyos, y el vuelo, con el doble de su largo", () => {
    const k = consultas(modelo([...cercha(0, 1.5, "1"), ...cercha(3, 1.5, "2"), correa("C1", 1, 1)], [...cargasPares, q("C1", "G", 0.3), q("C1", "S", 0.8)], apoyosCerchas));
    const r = filas(k, "C1");
    expect(r.barra.cumple).toBe(true);
    for (const f of ["flecha-integridad", "flecha-confort", "flecha-apariencia"]) expect(r.de(f)!.aprovechamiento!, f).toBeGreaterThan(0.01);
    // El par no se tuerce: descansa, no se empotra
    expect(filas(k, "I1").de("torsion")?.aprovechamiento ?? 0).toBeLessThan(1e-6);
  });
});
