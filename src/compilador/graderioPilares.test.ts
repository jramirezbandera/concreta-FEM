/**
 * Los pilares de un graderío (fase LI, tramo LI8: `docs/fem3d/losas-inclinadas.md` §18).
 * - el cambio de sección de un pilar que la rampa cruza está en la rampa (la sección de arriba arranca
 *   en ella); con cambioSeccion: "planta", en la cota de la planta;
 * - el nudo de la planta que queda a media altura del tramo de arriba no lo parte si nada le llega, y lo
 *   sujeta (dos trozos) si le llega algo;
 * - cada sección pesa hasta donde llega;
 * - un pilar partido se comprueba trozo a trozo, en hormigón y en acero;
 * - en el lado bajo, el pilar no se parte si el trozo de debajo quedaría sin tramo libre, contando el
 *   canto de las vigas de la rampa.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { demandasPilar } from "../comprobaciones/demandas/pilares.ts";
import { comprobarTramoAcero } from "../comprobaciones/comprobar/pilaresAcero.ts";
import { comprobarTramo } from "../comprobaciones/comprobar/pilares.ts";
import { bordesSinViga, Plantas } from "../agente/sensatez.ts";
import { calcular } from "../motor/calcular.ts";
import type { ModeloAnalitico, ResultadoCaso } from "../motor/modelo.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { casosValidos } from "../pruebas/comparar.ts";
import { valido } from "../pruebas/metamorficasFisicas.ts";
import { compilar, type ResultadoCompilacion } from "./compilar.ts";
import { Consultas } from "./consultas.ts";
import type { ModeloFisico, OpcionesCompilacion, Pilar, Vec2, Viga } from "./fisico.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

type Valido = Extract<ResultadoCompilacion, { valido: true }>;
const OP: OpcionesCompilacion = { tamanoMalla: 0.5 };
const resuelto = (r: Valido): ResultadoCaso[] => casosValidos(calcular(r.modelo));
const codigos = (r: ResultadoCompilacion) => r.diagnosticos.filter((d) => d.severidad === "error").map((d) => d.codigo);
const reaccion = (m: ModeloAnalitico, c: ResultadoCaso) => (m.apoyos ?? []).reduce((t, a) => t + c.reacciones[6 * a.nudo + 2]!, 0);

/**
 * Un graderío de 6 × 4 m al 50 %, de P0 (+3) a P1 (+6), sobre cuatro pilares de hormigón de 30 × 30 que
 * siguen en HEB 160 hasta una planta P2 (+7), donde los atan cuatro vigas metálicas.
 */
const [A, B, T, P, Z0, Z1, Z2] = [6, 4, 0.25, 0.5, 3, 6, 7];
const GAMMA = 25;
const HEB = { A: 54.3, Iy: 2492, Iz: 889.2, It: 31.2, h: 160, b: 160, tf: 13, tw: 8 };
const [W_H, W_S] = [GAMMA * 0.3 * 0.3, 78.5 * HEB.A * 1e-4];
const zPlano = (x: number) => Z0 + P * x;
const PILARES: Vec2[] = [[2, 1], [2, 3], [4, 1], [4, 3]];

interface Opciones {
  cambio?: Pilar["cambioSeccion"];
  /** Una viga de P1, a nivel, entre G1 y G2 (sujeta sus nudos de P1). */
  vigaP1?: boolean;
  /** Vigas de la rampa por los pilares, de este canto. */
  vigasRampa?: number;
  /** Los pilares, en esta x (los cuatro, por parejas: x y x + 2). */
  x?: number;
  /** Todo de hormigón. */
  sinCambio?: boolean;
  /** LI9: un cajón metálico de P1 a P2 junto a G1 (una barra vertical en su eje), con este `nivel` en su arranque. */
  cajon?: "auto" | "planta";
}

function graderio(o: Opciones = {}): ModeloFisico {
  const x0 = o.x ?? 2;
  const pilares = PILARES.map(([x, y]): Vec2 => [x - 2 + x0, y]);
  const v = (id: string, planta: string, pts: Vec2[], seccion: string, nivel?: Viga["nivel"]): Viga => ({ id, planta, puntos: pts, seccion, ...(nivel ? { nivel } : {}) });
  return {
    plantas: [
      { id: "P2", altura: null, diafragma: "ninguno" },
      { id: "P1", altura: Z2 - Z1, diafragma: "ninguno" },
      { id: "P0", altura: Z1 - Z0, diafragma: "ninguno" },
      { id: "C", altura: Z0 },
    ],
    materiales: [{ id: "H", tipo: "hormigon", fck: 25 }, { id: "S275", tipo: "acero" }],
    secciones: [
      { id: "p", material: "H", forma: "rectangular", b: 0.3, h: 0.3 },
      { id: "heb", material: "S275", forma: "I", perfil: HEB },
      ...(o.vigasRampa ? [{ id: "vr", material: "H", forma: "rectangular" as const, b: 0.3, h: o.vigasRampa }] : []),
      { id: "v1", material: "H", forma: "rectangular", b: 0.3, h: 0.4 },
    ],
    pilares: pilares.map(([x, y], i) => ({ id: `G${i + 1}`, x, y, desde: "C", hasta: "P2", seccion: "p", ...(o.sinCambio ? {} : { tramos: [{ planta: "P2", seccion: "heb" }] }), ...(o.cambio ? { cambioSeccion: o.cambio } : {}) })),
    vigas: [
      v("A1", "P2", [pilares[0]!, pilares[2]!], "heb"),
      v("A2", "P2", [pilares[1]!, pilares[3]!], "heb"),
      v("A3", "P2", [pilares[0]!, pilares[1]!], "heb"),
      v("A4", "P2", [pilares[2]!, pilares[3]!], "heb"),
      ...(o.vigaP1 ? [v("VP", "P1", [pilares[0]!, pilares[1]!], "v1", "planta")] : []),
      ...(o.vigasRampa ? [v("VR1", "P1", [pilares[0]!, pilares[1]!], "vr"), v("VR2", "P1", [pilares[2]!, pilares[3]!], "vr")] : []),
    ],
    ...(o.cajon ? { barras: [{ id: "CJ", inicio: { planta: "P1", x: pilares[0]![0], y: pilares[0]![1], ...(o.cajon === "planta" ? { nivel: "planta" as const } : {}) }, fin: { planta: "P2", x: pilares[0]![0], y: pilares[0]![1] }, seccion: "heb" }] } : {}),
    losas: [{ id: "F", planta: "P1", material: "H", espesor: T, contorno: [[0, 0], [A, 0], [A, B], [0, B]], plano: [{ x: A, y: 2 }, { x: 0, y: 2, planta: "P0" }] }],
    apoyosLineales: [
      { id: "bajo", planta: "P0", puntos: [[0, 0], [0, B]], coartados: [true, true, true, false, false, false] },
      { id: "alto", planta: "P1", puntos: [[A, 0], [A, B]], coartados: [true, true, true, false, false, false] },
    ],
    casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-C" } }],
    cargas: [
      { tipo: "superficie", id: "q", caso: "Q", planta: "P1", losa: "F", q: [0, 0, -5] },
      ...["A1", "A2", "A3", "A4"].map((id) => ({ tipo: "viga" as const, id: `q-${id}`, caso: "Q", viga: id, ejes: "global" as const, q: [0, 0, -1] as [number, number, number] })),
    ],
  };
}

/** Las barras de un pilar: id, cotas de sus nudos, área de su sección y trozo. */
const barras = (r: Valido, id: string) =>
  (r.mapeo.piezas[id] ?? []).map((i) => {
    const b = r.modelo.barras![i]!;
    return { id: b.id, z0: r.modelo.nudos[b.nudos[0]]!.z, z1: r.modelo.nudos[b.nudos[1]]!.z, A: (b.seccion as unknown as { A: number }).A, trozo: r.mapeo.barras[i]!.trozo, s: r.mapeo.barras[i]!.s };
  });

describe("LI8: el cambio de sección de un pilar que la rampa cruza", () => {
  it("por defecto, en la rampa: el perfil arranca en el nudo de la rampa y pasa de largo por el de la planta", () => {
    const r = valido(compilar(graderio(), OP));
    PILARES.forEach(([x], i) => {
      const bs = barras(r, `G${i + 1}`);
      expect(bs.map((b) => b.id)).toEqual([`G${i + 1}:P0`, `G${i + 1}:P1`, `G${i + 1}:P2`, `G${i + 1}:P2/2`]);
      expect(bs.map((b) => [b.z0, b.z1])).toEqual([[0, Z0], [Z0, zPlano(x)], [zPlano(x), Z1], [Z1, Z2]]);
      // Hormigón hasta la rampa; perfil desde ella
      expect(bs[1]!.A).toBeCloseTo(0.09, 12);
      expect(bs[2]!.A).toBeCloseTo(HEB.A * 1e-4, 12);
      expect(bs[3]!.A).toBeCloseTo(HEB.A * 1e-4, 12);
      // Nada llega al nudo de P1: no hay trozos, ni zona rígida en él
      expect(bs.every((b) => b.trozo === undefined)).toBe(true);
      expect(bs[2]!.s[2]).toBeCloseTo(Z1, 12);
      expect(bs[3]!.s[1]).toBeCloseTo(Z1, 12);
    });
    expect(r.hipotesis.some((h) => h.includes("cambian de sección en la rampa") && h.includes("G1"))).toBe(true);
  });

  it("sus tramos: el de hormigón acaba en la rampa y el del perfil va de la rampa a P2, entero", () => {
    const f = graderio();
    const r = valido(compilar(f, OP));
    const q = new Consultas(f, r, resuelto(r), OP);
    const p = q.pilar("G1");
    if (!p.valido) throw new Error("no válido");
    expect(p.valor.map((t) => [t.planta, t.seccion, t.partido ?? false, t.trozos?.length ?? 1])).toEqual([["P0", "p", false, 1], ["P1", "p", false, 1], ["P2", "heb", true, 1]]);
    expect(p.valor[1]!.longitud).toBeCloseTo(zPlano(2) - Z0, 12);
    expect(p.valor[2]!.longitud).toBeCloseTo(Z2 - zPlano(2), 12);
    // Y se comprueba como una pieza de esa longitud, sin nada pendiente por la rampa
    const d = demandasPilar(q, "G1");
    if (!d.valido) throw new Error(d.diagnosticos.map((x) => x.mensaje).join("; "));
    const t = d.valor.tramos[2]!;
    expect(t.longitud).toBeCloseTo(Z2 - zPlano(2), 12);
    const c = comprobarTramoAcero(t, undefined, d.valor.betaUno);
    expect(c.pendientes).toEqual([]);
    expect(c.filas.length).toBeGreaterThan(0);
  });

  it('con cambioSeccion: "planta", el hormigón sigue hasta P1, en dos trozos, y el perfil arranca en P1', () => {
    const r = valido(compilar(graderio({ cambio: "planta" }), OP));
    const bs = barras(r, "G1");
    expect(bs.map((b) => b.id)).toEqual(["G1:P0", "G1:P1", "G1:P1/2", "G1:P2"]);
    expect(bs.map((b) => b.A > 0.01)).toEqual([true, true, true, false]);
    expect(bs.map((b) => b.trozo)).toEqual([undefined, 0, 1, undefined]);
    expect(r.hipotesis.some((h) => h.includes("cambian de sección en la rampa"))).toBe(false);
  });

  it("si algo de la planta llega a su nudo, lo sujeta: el tramo del perfil, en dos trozos", () => {
    const r = valido(compilar(graderio({ vigaP1: true }), OP));
    // G1 y G2, con la viga de P1; G3 y G4, sin nada
    expect(barras(r, "G1").map((b) => b.trozo)).toEqual([undefined, undefined, 0, 1]);
    expect(barras(r, "G3").map((b) => b.trozo)).toEqual([undefined, undefined, undefined, undefined]);
    // Bajo el nudo de P1, rígido en el canto de su viga
    expect(Z1 - barras(r, "G1")[2]!.s[2]).toBeCloseTo(0.4, 12);
  });

  it('cambioSeccion: "rampa" en un pilar que ninguna rampa cruza donde cambia de sección es un error', () => {
    const f = graderio({ sinCambio: true, cambio: "rampa" });
    expect(codigos(compilar(f, OP))).toContain("pilar/cambio-sin-rampa");
    expect(codigos(compilar({ ...f, pilares: f.pilares!.map((p) => ({ ...p, cambioSeccion: "en-medio" as never })) }, OP))).toContain("fisico/valor-no-valido");
  });

  it("cada sección pesa hasta donde llega, y el equilibrio", () => {
    const [a, b] = [valido(compilar(graderio(), OP)), valido(compilar(graderio({ cambio: "planta" }), OP))];
    const [Ra, Rb] = [reaccion(a.modelo, resuelto(a)[0]!), reaccion(b.modelo, resuelto(b)[0]!)];
    // De la rampa a P1, hormigón en un caso y perfil en el otro
    const tramo = PILARES.reduce((s, [x]) => s + Z1 - zPlano(x), 0);
    expect(Math.abs(Rb - Ra - (W_H - W_S) * tramo)).toBeLessThan(1e-9 * Rb);
    // Y el total: la losa, los pilares y las vigas de P2
    const total = (GAMMA * T * A * B) / Math.cos(Math.atan(P)) + PILARES.reduce((s, [x]) => s + W_H * zPlano(x) + W_S * (Z2 - zPlano(x)), 0) + W_S * (2 * 2 + 2 * 2);
    expect(Math.abs(Ra - total)).toBeLessThan(1e-9 * total);
  });
});

describe("LI8: la comprobación de un pilar partido", () => {
  it("en hormigón, trozo a trozo: bajo la rampa y sobre ella", () => {
    const f = graderio({ sinCambio: true });
    const r = valido(compilar(f, OP));
    const q = new Consultas(f, r, resuelto(r), OP);
    const d = demandasPilar(q, "G1");
    if (!d.valido) throw new Error(d.diagnosticos.map((x) => x.mensaje).join("; "));
    const t = d.valor.tramos[1]!;
    expect(t.trozos!.map((x) => x.longitud)).toEqual([zPlano(2) - Z0, Z1 - zPlano(2)]);
    // Cada trozo, entre las caras: el de abajo acaba bajo la rampa (su espesor) y el de arriba arranca en ella
    expect(t.trozos![0]!.cabeza.s).toBeCloseTo(zPlano(2) - T, 12);
    expect(t.trozos![1]!.base.s).toBeCloseTo(zPlano(2), 12);
    const armado = { recubrimiento: 30, fyk: 500, cercos: { diametro: 8, separacion: 150 }, esquinas: 16, caraB: { n: 2, diametro: 12 }, caraH: { n: 2, diametro: 12 } };
    const c = comprobarTramo(t, armado, d.valor.betaUno);
    expect(c.pendientes).toEqual([]);
    const sueltos = t.trozos!.map((x) => comprobarTramo(x, armado, d.valor.betaUno));
    expect(c.aprovechamiento).toBe(Math.max(...sueltos.map((x) => x.aprovechamiento)));
    expect(c.llamadas).toBe(sueltos[0]!.llamadas + sueltos[1]!.llamadas);
    // El axil salta en la rampa: el trozo de abajo lleva más compresión que el de arriba
    const N = (x: (typeof t.trozos & object)[number]) => Math.min(...x.base.demandas.map((y) => y.esfuerzos[0]!));
    expect(N(t.trozos![0]!)).toBeLessThan(N(t.trozos![1]!) - 1);
  });

  it("en acero, igual: el perfil sujeto en el nudo de la planta", () => {
    const f = graderio({ vigaP1: true });
    const r = valido(compilar(f, OP));
    const q = new Consultas(f, r, resuelto(r), OP);
    const d = demandasPilar(q, "G1");
    if (!d.valido) throw new Error(d.diagnosticos.map((x) => x.mensaje).join("; "));
    const t = d.valor.tramos[2]!;
    expect(t.trozos!.map((x) => x.longitud)).toEqual([Z1 - zPlano(2), Z2 - Z1]);
    const c = comprobarTramoAcero(t, undefined, d.valor.betaUno);
    expect(c.pendientes).toEqual([]);
    const sueltos = t.trozos!.map((x) => comprobarTramoAcero(x, undefined, d.valor.betaUno));
    expect(c.aprovechamiento).toBe(Math.max(...sueltos.map((x) => x.aprovechamiento)));
    for (const fila of c.filas) expect(fila.aprovechamiento).toBe(sueltos[fila.trozo! - 1]!.filas.find((x) => x.id === fila.id)!.aprovechamiento);
  });
});

describe("LI8: el pilar en el lado bajo de la rampa", () => {
  it("a un espesor y 5 cm de la planta de debajo, no se parte: el trozo de debajo quedaría con 5 cm libres", () => {
    // En x = 0,6 el plano está a 0,30 m sobre P0 (t = 0,25)
    const r = valido(compilar(graderio({ x: 0.6, sinCambio: true }), OP));
    expect(barras(r, "G1").map((b) => b.id)).toEqual(["G1:P0", "G1:P1", "G1:P2"]);
    // La rampa se une al pilar en su nudo de P0
    const h = r.modelo.restricciones!.find((x) => x.id === "G1@P0:huella" || x.id === "G1@F:huella");
    expect(h && h.tipo === "enlace-rigido" && r.modelo.nudos[h.maestro]!.z).toBe(Z0);
    // Los de x = 2,6 sí se parten
    expect(barras(r, "G3").map((b) => b.id)).toEqual(["G3:P0", "G3:P1", "G3:P1/2", "G3:P2"]);
    const c = resuelto(r)[0]!;
    expect(Number.isFinite(reaccion(r.modelo, c))).toBe(true);
  });

  it("con una viga de la rampa de más canto que su espesor, cuenta el canto de la viga", () => {
    // En x = 1 el plano está a 0,50 m sobre P0: con t = 0,25 se parte; con una viga de la rampa de 0,45, no (quedarían 5 cm)
    expect(barras(valido(compilar(graderio({ x: 1, sinCambio: true }), OP)), "G1").map((b) => b.id)).toEqual(["G1:P0", "G1:P1", "G1:P1/2", "G1:P2"]);
    const r = valido(compilar(graderio({ x: 1, sinCambio: true, vigasRampa: 0.45 }), OP));
    expect(barras(r, "G1").map((b) => b.id)).toEqual(["G1:P0", "G1:P1", "G1:P2"]);
    // La viga de la rampa llega al nudo de P0 del pilar, en su plano
    const iv = r.mapeo.piezas["VR1"]!;
    const n0 = r.modelo.barras![iv[0]!]!.nudos[0];
    expect(r.modelo.nudos[n0]!.z).toBe(Z0);
    expect(r.modelo.barras![iv[0]!]!.offsets?.i?.[2]).toBeCloseTo(0.5, 9);
  });

  it("y con el cambio de sección en la rampa, el perfil arranca en el nudo de la planta de debajo, a la cota del plano", () => {
    const f = graderio({ x: 0.6 });
    const r = valido(compilar(f, OP));
    const bs = barras(r, "G1");
    // No queda tramo de hormigón entre P0 y P1
    expect(bs.map((b) => b.id)).toEqual(["G1:P0", "G1:P2", "G1:P2/2"]);
    expect(bs.map((b) => [b.z0, b.z1])).toEqual([[0, Z0], [Z0, Z1], [Z1, Z2]]);
    expect(bs[1]!.A).toBeCloseTo(HEB.A * 1e-4, 12);
    // Libre desde el plano
    expect(bs[1]!.s[1]).toBeCloseTo(zPlano(0.6), 12);
    const q = new Consultas(f, r, resuelto(r), OP);
    const p = q.pilar("G1");
    expect(p.valido && p.valor.map((t) => t.planta)).toEqual(["P0", "P2"]);
    // El peso: hormigón hasta el plano, perfil desde él
    const total = (GAMMA * T * A * B) / Math.cos(Math.atan(P)) + [0.6, 0.6, 2.6, 2.6].reduce((s, x) => s + W_H * zPlano(x) + W_S * (Z2 - zPlano(x)), 0) + W_S * (2 * 2 + 2 * 2);
    const R = reaccion(r.modelo, resuelto(r)[0]!);
    expect(Math.abs(R - total)).toBeLessThan(1e-9 * total);
  });
});

describe("LI9: una barra que arranca en la planta de la rampa, sobre un pilar que la rampa cruza", () => {
  it("nace en la grada: en el nudo del pilar en la rampa; el nudo de la planta no sujeta el pilar", () => {
    const r = valido(compilar(graderio({ cajon: "auto" }), OP));
    const [cj] = barras(r, "CJ");
    expect([cj!.z0, cj!.z1]).toEqual([zPlano(2), Z2]);
    // El mismo nudo en que el perfil del pilar arranca
    expect(r.modelo.barras![r.mapeo.piezas["CJ"]![0]!]!.nudos[0]).toBe(r.modelo.barras![r.mapeo.piezas["G1"]![2]!]!.nudos[0]);
    expect(barras(r, "G1").map((b) => b.trozo)).toEqual([undefined, undefined, undefined, undefined]);
    // Su peso, desde la rampa
    const s = valido(compilar(graderio(), OP));
    const dif = reaccion(r.modelo, resuelto(r)[0]!) - reaccion(s.modelo, resuelto(s)[0]!);
    expect(Math.abs(dif - W_S * (Z2 - zPlano(2)))).toBeLessThan(1e-9 * reaccion(r.modelo, resuelto(r)[0]!));
  });

  it('con nivel: "planta" en ese extremo, arranca en la cota de la planta y sujeta el pilar ahí', () => {
    const r = valido(compilar(graderio({ cajon: "planta" }), OP));
    const [cj] = barras(r, "CJ");
    expect([cj!.z0, cj!.z1]).toEqual([Z1, Z2]);
    expect(barras(r, "G1").map((b) => b.trozo)).toEqual([undefined, undefined, 0, 1]);
    expect(codigos(compilar({ ...graderio(), barras: [{ id: "CJ", inicio: { planta: "P1", x: 2, y: 1, nivel: "abajo" as never }, fin: { planta: "P2", x: 2, y: 1 }, seccion: "heb" }] }, OP))).toContain("fisico/valor-no-valido");
  });

  it("si la rampa llega al pilar en el nudo de la planta de debajo, la barra va a ese nudo y arranca a la cota del plano", () => {
    const r = valido(compilar(graderio({ x: 0.6, cajon: "auto" }), OP));
    const i = r.mapeo.piezas["CJ"]![0]!;
    const b = r.modelo.barras![i]!;
    expect(r.modelo.nudos[b.nudos[0]]!.z).toBe(Z0);
    expect(b.offsets?.i?.[2]).toBeCloseTo(zPlano(0.6) - Z0, 12);
    expect(r.mapeo.barras[i]!.s[3]).toBeCloseTo(Z2 - zPlano(0.6), 12);
  });
});

describe("LI8: los avisos", () => {
  it("el borde bajo de una rampa, cosido a la planta de debajo, lo ata lo que hay en esa planta", () => {
    const f = graderio();
    // El apoyo del lado bajo está en P0 y el del lado alto en P1: sólo quedan libres los dos laterales
    const b = bordesSinViga(f, new Plantas(f), 0.05);
    expect(b.map((x) => [x.pieza, x.tramos])).toEqual([["F", [[[0, 0], [A, 0]], [[A, B], [0, B]]]]]);
  });

  it("un perfil unido a la losa en un punto: el aviso no pide su sección con b y h", () => {
    // Una losa sobre cuatro pilares, y dos apeados que nacen en ella, de sección general (sin huella): uno de acero y uno de hormigón
    const f: ModeloFisico = {
      plantas: [{ id: "P2", altura: null }, { id: "P1", altura: 3 }, { id: "C", altura: 3 }],
      materiales: [{ id: "H", tipo: "hormigon", fck: 25 }, { id: "S275", tipo: "acero" }],
      secciones: [
        { id: "p", material: "H", forma: "rectangular", b: 0.3, h: 0.3 },
        { id: "genS", material: "S275", forma: "general", A: 54.3e-4, Iy: 2.492e-5, Iz: 8.892e-6, J: 3.12e-7 },
        { id: "gen", material: "H", forma: "general", A: 0.09, Iy: 6.75e-4, Iz: 6.75e-4, J: 1e-3 },
      ],
      pilares: [
        ...([[0, 0], [4, 0], [4, 4], [0, 4]] as Vec2[]).map(([x, y], i) => ({ id: `E${i}`, x, y, desde: "C", hasta: "P1", seccion: "p" })),
        { id: "A1", x: 1.5, y: 2, desde: "P1", hasta: "P2", seccion: "genS", base: "ninguno" },
        { id: "A2", x: 2.5, y: 2, desde: "P1", hasta: "P2", seccion: "gen", base: "ninguno" },
      ],
      losas: [{ id: "L", planta: "P1", material: "H", espesor: 0.25, contorno: [[-1, -1], [5, -1], [5, 5], [-1, 5]] }],
      casos: [{ id: "G", pesoPropio: true }],
    };
    const r = compilar(f, OP);
    const a = r.diagnosticos.filter((d) => d.codigo === "losa/union-puntual");
    expect(a.map((d) => [d.ids![0], d.mensaje.includes("es un perfil"), d.mensaje.includes("b y h")])).toEqual([["A1", true, false], ["A2", false, true]]);
  });
});
