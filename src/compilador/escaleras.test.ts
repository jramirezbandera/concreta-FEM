/**
 * Fase ES1 (`docs/fem3d/escaleras.md` §7): la escalera como dato, sus cargas, la viga quebrada y lo que pasa
 * al edificio.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { conjuntoCombinaciones, seleccionPorDefecto } from "../agente/combinaciones.ts";
import { consultar, type OpcionesConsulta } from "../agente/consultas.ts";
import type { EscaleraConsulta } from "../agente/escaleras.ts";
import { sensatezPrevia } from "../agente/sensatez.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { CASOS_C, compararC } from "../../validacion/es/formaC.ts";
import { compararFormas } from "../../validacion/es/formas.ts";
import { ANCHO, B, L, LM, OJO, Q, suelta, T } from "../../validacion/es/modelos.ts";
import { compilar } from "./compilar.ts";
import { Consultas } from "./consultas.ts";
import { MAYOR_EN_C, repartoC, calcularEscalera, resolverEscaleras, type EscaleraCalculada } from "./escaleras.ts";
import type { CargaFisica, Escalera, ModeloFisico, OpcionesCompilacion, Vec2 } from "./fisico.ts";
import { cortante, momento, vigaQuebrada } from "./vigaQuebrada.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const rect = (x0: number, x1: number, y0: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const suma = (v: readonly number[]) => v.reduce((a, b) => a + b, 0);

/** De ida y vuelta: 9 + 9 tabicas de 16,7, huella de 28, 1,00 de ancho. Ocupa x de 1 a 4,24 e y de 1 a 3,1. */
const U: Escalera = {
  id: "ES1", desde: "P0", hasta: "P2", forma: "U", inicio: [1, 1.5], direccion: 0, giro: "izquierda", ancho: 1, ojo: 0.1, huella: 0.28, tabicas: [9, 9],
  canto: 0.16, material: "HA", rellano: { en: "fondo", apoyo: "murete", espesor: 0.12, material: "LP" }, solado: 1, uso: 3,
  bordes: { izquierdo: { tipo: "barandilla", peso: 0.5 }, derecho: { tipo: "cerramiento", peso: 2 } }, deslizante: true,
};
const HUECO_U = rect(1, 4.24, 1, 3.1);
const { ojo: _ojo, ...SIN_OJO } = U;

/** Dos plantas de 3 m y 7 × 6 m, con cuatro pilares, vigas en los bordes y un hueco. */
function edificio(escaleras: Escalera[] | undefined, hueco: Vec2[] | null = HUECO_U, mas: Partial<ModeloFisico> = {}): ModeloFisico {
  const pl = ["P2", "P1"];
  return {
    plantas: [{ id: "P2", altura: null }, { id: "P1", altura: 3 }, { id: "P0", altura: 3 }],
    materiales: [{ id: "HA", tipo: "hormigon", fck: 25 }, { id: "LP", tipo: "fabrica", pieza: "macizo", fk: 4 } as ModeloFisico["materiales"][number]],
    secciones: [{ id: "p", material: "HA", forma: "rectangular", b: 0.3, h: 0.3 }, { id: "v", material: "HA", forma: "rectangular", b: 0.3, h: 0.4 }],
    pilares: ([[0, 0], [7, 0], [0, 6], [7, 6]] as Vec2[]).map(([x, y], i) => ({ id: `C${i + 1}`, x, y, desde: "P0", hasta: "P2", seccion: "p" })),
    vigas: pl.flatMap((p) => ([[[0, 0], [7, 0]], [[0, 6], [7, 6]], [[0, 0], [0, 6]], [[7, 0], [7, 6]]] as Vec2[][]).map((puntos, i) => ({ id: `V${p}${i}`, planta: p, puntos, seccion: "v" }))),
    losas: pl.map((p) => ({ id: `L${p}`, planta: p, material: "HA", espesor: 0.2, contorno: rect(0, 7, 0, 6), ...(hueco ? { huecos: [hueco] } : {}) })),
    casos: [{ id: "PP", pesoPropio: true, accion: { tipo: "G" } }, { id: "CM", accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }],
    ...(escaleras ? { escaleras } : {}),
    ...mas,
  } as ModeloFisico;
}

const buena = (m: ModeloFisico, e: Escalera = m.escaleras![0]!): EscaleraCalculada => {
  const r = calcularEscalera(m, e);
  if (!r.ok) throw new Error(r.problemas.map((p) => p.mensaje).join("\n"));
  return r.valor;
};
const mala = (m: ModeloFisico, e: Escalera = m.escaleras![0]!): string => {
  const r = calcularEscalera(m, e);
  return r.ok ? "" : r.problemas.map((p) => `${p.codigo} ${p.mensaje}`).join("\n");
};
/** Lo que baja de una carga suya, kN. */
const fuerza = (c: CargaFisica): number => {
  if (c.tipo === "pilar") return -c.q[2] * (c.hasta! - c.desde!);
  if (c.tipo !== "lineal") throw new Error(c.tipo);
  const [a, b] = [c.puntos[0]!, c.puntos[1]!];
  return -c.q[2] * Math.hypot(b[0] - a[0], b[1] - a[1]);
};
const largo = ([a, b]: readonly [Vec2, Vec2]) => Math.hypot(b[0] - a[0], b[1] - a[1]);

function calculado(f: ModeloFisico, op: OpcionesCompilacion = {}) {
  const c = compilar(f, op);
  if (!c.valido) throw new Error(c.diagnosticos.filter((d) => d.severidad === "error").map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
  return { c, q: new Consultas(f, c, r.casos, op, r.modal) };
}
/** La reacción vertical total de los pilares en un caso. */
const vertical = (q: Consultas, caso: string, ids = ["C1", "C2", "C3", "C4"]): number => {
  const k = q.fisico.casos.findIndex((c) => c.id === caso);
  return suma(ids.map((id) => {
    const r = q.reacciones(id);
    if (!r.valido) throw new Error(id);
    return (r.valor as unknown as { resultante: ArrayLike<number> }).resultante[6 * k + 2]!;
  }));
};

describe("la viga quebrada", () => {
  it("biapoyada: las fórmulas de siempre", () => {
    const v = vigaQuebrada(4, [0, 4], [{ x0: 0, x1: 4, k: 1.2, q: [10] }]);
    expect(v.reacciones[0]).toEqual([20, 20]);
    expect(momento(v, 0, 2)).toBeCloseTo(20, 12);
    expect(cortante(v, 0, 0, "derecha")).toBeCloseTo(20, 12);
    expect(cortante(v, 0, 4, "izquierda")).toBeCloseTo(-20, 12);
  });
  it("de dos vanos iguales: 3/8, 10/8 y −q·l²/8", () => {
    const v = vigaQuebrada(6, [0, 3, 6], [{ x0: 0, x1: 6, k: 1, q: [8, 1] }]);
    expect(v.reacciones[0]![0]).toBeCloseTo((3 / 8) * 24, 10);
    expect(v.reacciones[0]![1]).toBeCloseTo((10 / 8) * 24, 10);
    expect(momento(v, 0, 3)).toBeCloseTo(-9, 10);
  });
  it("con tramos inclinados y un vuelo: la flecha en el apoyo de en medio, integrada aparte, es nula", () => {
    const trozos = [{ x0: 0, x1: 2, k: 1.3, q: [9] }, { x0: 2, x1: 3.1, k: 1, q: [5] }, { x0: 3.1, x1: 6, k: 1.15, q: [11] }];
    const v = vigaQuebrada(6, [0, 3.1, 5.6], trozos);
    expect(suma(v.reacciones[0]!)).toBeCloseTo(18 + 5.5 + 31.9, 10);
    // Doble integración de M·k con 40 000 pasos, con la cuerda entre los apoyos de los extremos
    const n = 40000;
    const h = 5.6 / n;
    let [giro, y, y1] = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * h;
      const c = momento(v, 0, x) * trozos.find((t) => x < t.x1)!.k * h;
      y += giro * h + (c * h) / 2;
      giro += c;
      if (Math.abs((i + 1) * h - 3.1) < h / 2) y1 = y;
    }
    expect(Math.abs(y1 - (y * 3.1) / 5.6)).toBeLessThan(2e-3);
  });
});

describe("frente a la misma escalera en la malla, que desliza", () => {
  it("el muro del fondo y los forjados reciben lo mismo, y el momento del tramo, a menos del 2 %", () => {
    const e: Escalera = { ...U, desde: "B", hasta: "A", inicio: [0, B / 2], ancho: B, ojo: OJO, canto: T, material: "H", meseta: LM, solado: 0.5, uso: Q, bordes: {}, rellano: { en: "fondo", apoyo: "murete", espesor: 0.12, material: "H" } };
    const sola: ModeloFisico = {
      plantas: [{ id: "A", altura: null }, { id: "B", altura: 3 }], materiales: [{ id: "H", tipo: "hormigon", fck: 25 }], secciones: [], pilares: [],
      losas: [{ id: "arriba", planta: "A", material: "H", espesor: 0.2, contorno: rect(-2, 0, -1, 4) }], casos: [{ id: "G", pesoPropio: true }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }],
    };
    const x = buena(sola, e);
    const piso = x.pisos[0]!;
    expect((e.tabicas[0]! - 1) * e.huella).toBeCloseTo(L, 12);
    // La misma carga en la malla, cuyos tramos tienen otra pendiente (suben 1,50 en 2,24, con el último escalón en la meseta)
    const kMalla = Math.hypot(1, 1.5 / L);
    const qTramo = suma(piso.franjas[0]!.viga.trozos[0]!.q) - Q;
    const m = suelta({ horizontal: "desliza", rellano: "fondo" });
    m.cargas = m.cargas!.map((c) => (c.tipo === "superficie" && c.caso === "G" ? { ...c, q: [0, 0, c.losa === "EM" ? -0.5 : -(qTramo - 25 * T * kMalla)] as const } : c));
    const { q } = calculado(m, { tamanoMalla: 0.15 });
    const deMalla = (id: string) => vertical(q, "G", [id]) + vertical(q, "Q", [id]);
    const deViga = (i: number, a: number) => suma(piso.franjas[i]!.viga.reacciones.map((r) => r[a]!)) * B;
    expect((deViga(0, 1) + deViga(1, 1)) / deMalla("fondo")).toBeCloseTo(1, 2);
    expect(deViga(0, 0) / deMalla("abajo")).toBeCloseTo(1, 2);
    expect(deViga(1, 0) / deMalla("arriba")).toBeCloseTo(1, 2);
    let M = 0;
    const fr = q.franjas("E1");
    if (!fr.valido) throw new Error("franjas");
    let [mal, n] = [0, 0];
    for (const y of fr.valor.filter((y) => y.direccion === 1)) {
      const a = q.armadoFranja(y.id, [[1, 1]]);
      if (!a.valido) continue;
      const mx = Math.max(...a.valor.map((z) => (z as unknown as { inferior: number }).inferior ?? 0));
      mal += mx;
      n++;
    }
    M = mal / n;
    let Mv = 0;
    for (let s = 0; s <= L; s += 0.01) Mv = Math.max(Mv, suma([0, 1, 2].map((k) => momento(piso.franjas[0]!.viga, k, s))));
    expect(Math.abs(M / Mv - 1)).toBeLessThan(0.02);
    expect(ANCHO).toBeCloseTo(2 * B + OJO, 12);
  });
});

describe("cada forma y cada apoyo del rellano, frente a la malla", () => {
  it("lo que apoya en una línea a través, a menos del 2 %; la L y entre lados, el momento del lado seguro y el reparto, acotado", () => {
    const xs = compararFormas();
    expect(new Set(xs.map((x) => x.caso)).size).toBe(8);
    for (const x of xs) {
      const d = x.viga / x.malla - 1;
      const donde = `${x.caso}, ${x.que}: ${(100 * d).toFixed(1)} %`;
      if (!/^L|lados/.test(x.caso)) expect(Math.abs(d), donde).toBeLessThan(0.02);
      else if (x.que.startsWith("momento")) expect(d, donde).toBeGreaterThan(0.2);
      // Medido: −12,2 % el rellano entre lados de una recta; −6,4 % el de una U; −9,0 % el arranque de una L
      else expect(d, donde).toBeGreaterThan(-0.13);
    }
  });
});

describe("la escalera en C, frente a la malla", () => {
  it.each(CASOS_C)("%s: los momentos, por encima, y cada apoyo, cerca", (_n, e) => {
    const xs = compararC(e, false);
    const mayor = (q: string, k: "viga" | "malla") => Math.max(...xs.filter((x) => x.que.startsWith(q)).map((x) => x[k]));
    // Un solo armado en toda ella: cuenta el mayor de cada cara
    expect(mayor("momento", "viga") / mayor("momento", "malla")).toBeGreaterThan(1.8);
    expect(mayor("de arriba", "viga") / mayor("de arriba", "malla")).toBeGreaterThan(1.05);
    for (const x of xs.filter((y) => y.que.endsWith(", kN") || y.que.startsWith("  "))) {
      const d = x.viga / x.malla;
      const donde = `${x.que.trim()}: ${d.toFixed(2)}`;
      if (/arranque|llegada/.test(x.que)) expect(d, donde).toBeGreaterThan(0.98);
      // Lo que se le pide al murete lleva MAYOR_EN_C
      expect(d * (x.que.startsWith("  ") ? MAYOR_EN_C : 1), donde).toBeGreaterThan(0.94);
      expect(d, donde).toBeLessThan(1.3);
    }
    expect(suma(xs.filter((x) => / kN$/.test(x.que)).map((x) => x.viga)) / suma(xs.filter((x) => / kN$/.test(x.que)).map((x) => x.malla))).toBeCloseTo(1, 6);
    // Sujeta en los dos forjados, el tiro que se supone es mayor
    const t = compararC(e, true)[0]!;
    expect(t.viga).toBeGreaterThan(t.malla);
  });
  it("con los tramos desiguales, siempre en equilibrio y sin tirar de ningún apoyo", () => {
    for (const R of [[0.28, 0.28, 5], [5, 0.28, 0.28], [0.28, 5, 0.28], [3, 3, 0.28]] as [number, number, number][])
      for (const b of [0.8, 2]) {
        const r = repartoC(10, 8, b, R);
        const apoyos = [r.arranque, r.llegada, ...r.fondo, ...r.costado];
        expect(Math.min(...apoyos)).toBeGreaterThan(0);
        expect(suma(apoyos)).toBeCloseTo(10 * suma(R) + 2 * 8 * b, 9);
      }
  });
});

describe("las cargas y las reacciones", () => {
  const formas: [string, Escalera, Vec2[]][] = [
    ["U con murete en el fondo", U, HUECO_U],
    ["U con el rellano entre muretes a los lados", { ...U, rellano: { ...U.rellano!, en: "lados" } as Escalera["rellano"] }, HUECO_U],
    ["U apoyada en el quiebro", { ...U, rellano: { ...U.rellano!, en: "arranque" } as Escalera["rellano"] }, HUECO_U],
    ["L", { ...U, forma: "L", tabicas: [10, 8] }, [[1, 1], [4.52, 1], [4.52, 3.96], [3.52, 3.96], [3.52, 2], [1, 2]]],
    ["C", { ...SIN_OJO, forma: "C", tabicas: [6, 6, 6] }, rect(1, 3.4, 1, 4.4)],
    ["C hacia la derecha, desigual", { ...SIN_OJO, forma: "C", inicio: [1, 3.9], giro: "derecha", tabicas: [6, 5, 7] }, [[1, 3.4], [1, 4.4], [3.4, 4.4], [3.4, 1.28], [0.72, 1.28], [0.72, 2.28], [1, 2.28]]],
    ["recta de un tramo", { ...U, forma: "recta", tabicas: [18], rellano: undefined, huella: 0.25, giro: undefined } as unknown as Escalera, rect(1, 5.25, 1, 2)],
    ["recta con rellano y un murete", { ...U, forma: "recta", huella: 0.25 }, rect(1, 6, 1, 2)],
    ["recta con el rellano al aire", { ...U, forma: "recta", huella: 0.25, rellano: undefined } as unknown as Escalera, rect(1, 6, 1, 2)],
  ];
  it.each(formas)("%s: todo lo que pesa sale por sus apoyos, y el edificio lo recibe", (_n, e0, hueco) => {
    const e = JSON.parse(JSON.stringify(e0)) as Escalera;
    const m = edificio([e], hueco);
    const x = buena(m);
    expect(x.pisos.map((p) => [p.abajo, p.arriba])).toEqual([["P0", "P1"], ["P1", "P2"]]);
    const total = [0, 1, 2].map((i) => suma(x.pisos.map((p) => p.total[i]!)));
    const pesoMurete = x.murete.map((w) => 0.12 * w.altura * 18 * largo(w.linea));
    const gLP = x.murete.length ? (x.murete[0]!.porMetro[0]! - suma(x.murete[0]!.porRellano.map((q) => q[0]!))) / (0.12 * x.murete[0]!.altura) : 18;
    for (let i = 0; i < 3; i++) {
      const cargas = suma(x.cargas.filter((c) => c.caso === x.casos[i]).map(fuerza));
      const terreno = (x.arranque ? x.arranque.porMetro[i]! * largo(x.arranque.linea) : 0) + suma(x.murete.filter((w) => w.terreno).map((w) => w.porMetro[i]! * largo(w.linea)));
      expect((cargas + terreno) / (total[i]! + (i === 0 ? (suma(pesoMurete) * gLP) / 18 : 0))).toBeCloseTo(1, 9);
    }
    // El edificio: lo que añade es lo que le pasan las cargas, y nada más
    const [con, sin] = [calculado(m), calculado(edificio(undefined, hueco))];
    for (const caso of ["PP", "CM", "Q"]) {
      const suyas = suma(x.cargas.filter((c) => c.caso === caso).map(fuerza));
      expect(vertical(con.q, caso) - (caso === "PP" ? vertical(sin.q, caso) : 0)).toBeCloseTo(suyas, 6);
    }
    expect(con.c.valido && con.c.hipotesis.some((h) => h.startsWith("La escalera ES1 no está en la malla"))).toBe(true);
  });

  it("las cargas por m², a mano: losa inclinada, peldaños, solado, barandilla y cerramiento hasta el tramo de encima", () => {
    const x = buena(edificio([U]));
    const [t, r] = x.pisos[0]!.franjas[0]!.viga.trozos;
    const tab = 3 / 18;
    const k = Math.hypot(1, tab / 0.28);
    expect(t!.q[0]).toBeCloseTo(25 * (0.16 * k + tab / 2), 12);
    expect(t!.q[1]).toBeCloseTo(1 + 0.5 + 2 * (3 - 0.16 * k), 12);
    expect(t!.q[2]).toBe(3);
    // Media anchura del ojo con cada tramo
    expect(r!.q[2]).toBeCloseTo(3 * 1.05, 12);
    expect(x.pisos[0]!.total[2]).toBeCloseTo(3 * (2 * 2.24 + 2.1), 10);
  });

  it("el murete lleva su peso y los dos rellanos hasta el terreno; apeado en P1, sólo el de encima, y lo avisa", () => {
    const m = edificio([U]);
    const w = buena(m).murete;
    expect(w).toHaveLength(2);
    expect(w[0]!.porRellano).toHaveLength(2);
    expect(w[0]!.altura).toBeCloseTo(4.5 - 0.16, 12);
    expect(w[0]!.terreno).toBe(true);
    const apeada = { ...U, desde: "P1", inicio: [1, 1.5] as Vec2 };
    const x = buena(edificio([apeada], null), apeada);
    expect(x.murete[0]!.terreno).toBe(false);
    expect(x.avisos.map((a) => a.codigo)).toContain("escalera/murete-apeado");
  });

  it("el rellano en un muro del modelo y en una viga entre dos pilares", () => {
    const muro = edificio([{ ...U, rellano: { en: "fondo", apoyo: "muro", muros: ["M1"] } }], rect(1, 4.34, 1, 3.1), { muros: [{ id: "M1", puntos: [[4.34, 0.8], [4.34, 3.3]], desde: "P0", hasta: "P2", espesor: 0.2, material: "HA" }] });
    const x = buena(muro);
    expect(x.murete).toHaveLength(0);
    const enMuro = x.cargas.filter((c) => c.tipo === "lineal" && c.id.includes(":rellano:")) as Extract<CargaFisica, { tipo: "lineal" }>[];
    expect(enMuro).toHaveLength(12);
    for (const c of enMuro) for (const p of c.puntos) expect(p[0]).toBeCloseTo(4.34, 12);
    expect(calculado(muro).c.valido).toBe(true);
    const P: ModeloFisico["pilares"] = [{ id: "E1", x: 4.24, y: 0.7, desde: "P0", hasta: "P2", seccion: "p" }, { id: "E2", x: 4.24, y: 3.4, desde: "P0", hasta: "P2", seccion: "p" }];
    const viga = edificio([{ ...U, rellano: { en: "fondo", apoyo: "viga", pilares: ["E1", "E2"], b: 0.25, h: 0.3 } }]);
    viga.pilares = [...viga.pilares!, ...P!];
    const y = buena(viga);
    const enPilar = y.cargas.filter((c) => c.tipo === "pilar") as Extract<CargaFisica, { tipo: "pilar" }>[];
    expect(new Set(enPilar.map((c) => c.pilar))).toEqual(new Set(["E1", "E2"]));
    // Simétrica: la mitad a cada pilar, con el peso de la viga, a la altura del rellano
    const uso = (id: string) => suma(enPilar.filter((c) => c.pilar === id && c.caso === "Q").map(fuerza));
    expect(uso("E1")).toBeCloseTo(uso("E2"), 9);
    expect((enPilar[0]!.desde! + enPilar[0]!.hasta!) / 2).toBeCloseTo(1.5 - 0.08, 10);
    const total = suma(y.pisos.map((p) => p.total[0]!)) + 2 * 25 * 0.25 * 0.3 * 2.7;
    expect(suma(y.cargas.filter((c) => c.caso === "PP").map(fuerza)) + y.arranque!.porMetro[0]!).toBeCloseTo(total, 9);
    expect(calculado(viga).c.valido).toBe(true);
  });

  it("también apoya en las vigas del hueco y en un forjado de viguetas", () => {
    const zunchos = edificio([U]);
    zunchos.vigas = [...zunchos.vigas!, ...["P1", "P2"].map((p) => ({ id: `Z${p}`, planta: p, puntos: [[0.85, 0], [0.85, 6]] as Vec2[], seccion: "v" }))];
    const a = calculado(zunchos).q;
    expect(vertical(a, "Q")).toBeCloseTo(suma(buena(zunchos).cargas.filter((c) => c.caso === "Q").map(fuerza)), 6);
    const panos = edificio([U]);
    panos.losas = [];
    panos.vigas = zunchos.vigas;
    panos.panos = ["P1", "P2"].map((p) => ({ id: `F${p}`, planta: p, contorno: rect(0, 0.85, 0, 6), direccion: 0, vigueta: { ancho: 0.12, bovedilla: 0.25, capa: 0.05, material: "HA" }, intereje: 0.7 })) as unknown as ModeloFisico["panos"];
    const b = calculado(panos).q;
    expect(vertical(b, "Q")).toBeCloseTo(vertical(a, "Q"), 6);
  });
});

describe("no depende de cómo esté puesta", () => {
  const valores = (x: EscaleraCalculada) => [...x.pisos.flatMap((p) => p.franjas.flatMap((f) => f.reacciones.flat())), ...x.murete.flatMap((w) => w.porMetro)];
  it("girada 30° o reflejada, los mismos números", () => {
    const m = edificio([U]);
    const ref = valores(buena(m));
    const a = Math.PI / 6;
    const g = ([x, y]: Vec2): Vec2 => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
    const s = ([x, y]: Vec2): Vec2 => [x, -y];
    const mover = (f: (p: Vec2) => Vec2, e: Escalera): ModeloFisico => ({ ...m, vigas: [], losas: m.losas!.map((l) => ({ ...l, contorno: l.contorno.map((p) => f(p as Vec2)), huecos: l.huecos!.map((h) => h.map((p) => f(p as Vec2))) })), escaleras: [e] });
    const girada = buena(mover(g, { ...U, inicio: g(U.inicio as Vec2), direccion: 30 }));
    const reflejada = buena(mover(s, { ...U, inicio: s(U.inicio as Vec2), direccion: 0, giro: "derecha", bordes: { izquierdo: U.bordes!.derecho!, derecho: U.bordes!.izquierdo! } }));
    for (const x of [girada, reflejada]) valores(x).forEach((v, i) => expect(v).toBeCloseTo(ref[i]!, 9));
  });
  it("sin escaleras, el mismo objeto; resuelta, ya no queda ninguna", () => {
    const m = edificio(undefined);
    expect(resolverEscaleras(m).modelo).toBe(m);
    const r = resolverEscaleras(edificio([U])).modelo;
    expect(r.escaleras).toBeUndefined();
    expect(resolverEscaleras(r).modelo).toBe(r);
  });
});

describe("lo que no se puede y lo que avisa", () => {
  const m = edificio([U]);
  const casos: [string, Partial<Escalera>, RegExp][] = [
    ["sin apoyo en el rellano", { rellano: undefined } as unknown as Partial<Escalera>, /tiene que apoyar en algo/],
    ["sin decir hacia dónde gira", { giro: undefined } as unknown as Partial<Escalera>, /hacia dónde gira/],
    ["con tres tramos", { tabicas: [6, 6, 6] }, /dos tramos/],
    ["bajando", { desde: "P2", hasta: "P0" }, /no está por encima/],
    ["de fábrica", { material: "LP" }, /una escalera no puede ser de fábrica/],
    ["lejos del borde del hueco", { inicio: [1.3, 1.5] }, /escalera\/sin-apoyo.*llega en la planta P1/],
    ["con un muro que no está ahí", { rellano: { en: "fondo", apoyo: "muro", muros: ["M9"] } }, /«M9».*no existe/],
    ["con un caso que no existe", { casos: { uso: "X" } }, /«X» no existe/],
    ["con el ancho en cero", { ancho: 0 }, /el ancho tiene que ser/],
  ];
  it.each(casos)("%s", (_n, cambio, texto) => {
    const e = JSON.parse(JSON.stringify({ ...U, ...cambio })) as Escalera;
    if ("inicio" in cambio) e.inicio = [1.3, 1.5];
    expect(mala(edificio([e]))).toMatch(texto);
    const c = compilar(edificio([e]));
    expect(c.valido).toBe(false);
    expect(c.diagnosticos.some((d) => d.severidad === "error" && d.codigo.startsWith("escalera/") && d.ids?.includes("ES1"))).toBe(true);
  });
  it("un id repetido es un error también si la escalera se puede calcular", () => {
    const c = compilar(edificio([U, { ...U }]));
    expect(c.valido).toBe(false);
    expect(compilar(edificio([{ ...U, id: "C1" }])).valido).toBe(false);
  });
  it("una lista mal formada no lanza", () => {
    for (const x of [null, 3, {}, [null], [{}], [{ id: "E" }]]) expect(compilar({ ...m, escaleras: x } as unknown as ModeloFisico).valido).toBe(false);
  });
  it("las medidas del SUA y el sismo, como avisos", () => {
    const codigos = (e: Escalera, mas: Partial<ModeloFisico> = {}) => buena(edificio([e], HUECO_U, mas)).avisos;
    expect(codigos(U)).toEqual([]);
    const corta = codigos({ ...U, tabicas: [7, 9], inicio: [1, 1.5] });
    expect(corta.find((x) => x.codigo === "escalera/sua")?.mensaje).toMatch(/18,8 cm/);
    // El primer tramo, más corto, deja fuera del hueco un trozo del segundo
    expect(corta.map((x) => x.codigo)).toContain("escalera/sin-hueco");
    expect(codigos({ ...U, restringida: true })).toEqual([]);
    const sismo = { acciones: { sismo: {} } } as Partial<ModeloFisico>;
    expect(codigos(U, sismo)).toEqual([]);
    expect(codigos({ ...U, deslizante: false }, sismo).map((a) => a.codigo)).toEqual(["escalera/sismo"]);
  });
});

describe("en el agente", () => {
  it("la consulta da por planta sus franjas, el murete y lo que llega al terreno, con las combinaciones de ELU", () => {
    const { q } = calculado(edificio([U]));
    const op: OpcionesConsulta = { combinaciones: (p) => conjuntoCombinaciones(q, seleccionPorDefecto(q.fisico.casos, p)) };
    const r = consultar(q, "escaleras", op);
    if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos));
    const [x] = r.valor as EscaleraConsulta[];
    expect(r.diagnosticos.map((d) => d.codigo)).toEqual([]);
    const f = x!.pisos[0]!.franjas[0]!;
    const c = q.escaleras[0]!.pisos[0]!.franjas[0]!.viga;
    const R = c.reacciones.map((y) => y[0]!);
    expect(f.apoyos[0]!.casos).toEqual({ PP: expect.closeTo(R[0]!, 9), CM: expect.closeTo(R[1]!, 9), Q: expect.closeTo(R[2]!, 9) });
    expect(f.apoyos[0]!.max.v).toBeCloseTo(1.35 * (R[0]! + R[1]!) + 1.5 * R[2]!, 9);
    // El máximo del tramo, donde se anula el cortante: R²/(2·q)
    const qd = 1.35 * (c.trozos[0]!.q[0]! + c.trozos[0]!.q[1]!) + 1.5 * c.trozos[0]!.q[2]!;
    expect(f.Mpos.v / (f.apoyos[0]!.max.v ** 2 / (2 * qd))).toBeCloseTo(1, 2);
    expect(x!.murete).toHaveLength(2);
    expect(x!.arranque!.max.v).toBeGreaterThan(0);
    expect(consultar(q, "escaleras", { ...op, id: "NO" }).valido).toBe(false);
  });
  it("los casos que sólo usa la escalera no están vacíos", () => {
    const vacios = sensatezPrevia(edificio([U])).find((c) => c.codigo === "sensatez/caso-vacio");
    expect(vacios?.avisos ?? []).toEqual([]);
  });
});
