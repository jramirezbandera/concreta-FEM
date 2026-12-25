/**
 * Fase ES2 (`docs/fem3d/escaleras.md` §11): comprobar y armar las escaleras. La losa, frente a cuentas a mano; el
 * murete, frente a un muro de carga de fábrica del programa; y que lo que no se sabe comprobar nunca cumpla.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { VARIANTES } from "../../validacion/fa/variantes.ts";
import { comprobarArmado, limpiarArmado } from "../agente/armaduraBase.ts";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import { LIMITES_SUA, type MureteEscalera } from "../compilador/escaleras.ts";
import type { Escalera, ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { flechasUnidad, momento, vigaQuebrada } from "../compilador/vigaQuebrada.ts";
import { calcular } from "../motor/calcular.ts";
import { fkFabrica } from "../normas/cteFabrica.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import type { ArmadoEscalera, BarrasCada } from "./armado.ts";
import { armadoPropuestoEscaleras, comprobarEscaleras, comprobarLosaEscalera, demandasEscalera, proponerEscalera, seccionesMurete, TABLAS_ESCALERA, type EscaleraComprobada, type OpcionesEscaleras } from "./escaleras.ts";
import { comprobarFabrica } from "./fabrica/comprobar.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const rect = (x0: number, x1: number, y0: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
/** De ida y vuelta, 9 + 9 tabicas, como la de `src/compilador/escaleras.test.ts`. */
const U: Escalera = {
  id: "ES1", desde: "P0", hasta: "P2", forma: "U", inicio: [1, 1.5], direccion: 0, giro: "izquierda", ancho: 1, ojo: 0.1, huella: 0.28, tabicas: [9, 9],
  canto: 0.16, material: "HA", rellano: { en: "fondo", apoyo: "murete", espesor: 0.12, material: "LP" }, solado: 1, uso: 3,
  bordes: { izquierdo: { tipo: "barandilla", peso: 0.5 }, derecho: { tipo: "cerramiento", peso: 2 } }, deslizante: true,
};
/** Sin el cerramiento, que pesa más que la losa. */
const LIGERA = { ...U, bordes: { izquierdo: U.bordes!.izquierdo! } } as Escalera;
const HUECO_U = rect(1, 4.24, 1, 3.1);
const PILARES: Vec2[] = [[0, 0], [7, 0], [0, 6], [7, 6]];
function edificio(escaleras: Escalera[], hueco: Vec2[] = HUECO_U, mas: Partial<ModeloFisico> = {}): ModeloFisico {
  const pl = ["P2", "P1"];
  return {
    plantas: [{ id: "P2", altura: null }, { id: "P1", altura: 3 }, { id: "P0", altura: 3 }],
    materiales: [{ id: "HA", tipo: "hormigon", fck: 25 }, { id: "LP", tipo: "fabrica", pieza: "macizo", fk: 4 } as ModeloFisico["materiales"][number]],
    secciones: [{ id: "p", material: "HA", forma: "rectangular", b: 0.3, h: 0.3 }, { id: "v", material: "HA", forma: "rectangular", b: 0.3, h: 0.4 }],
    pilares: PILARES.map(([x, y], i) => ({ id: `C${i + 1}`, x, y, desde: "P0", hasta: "P2", seccion: "p" })),
    vigas: pl.flatMap((p) => ([[[0, 0], [7, 0]], [[0, 6], [7, 6]], [[0, 0], [0, 6]], [[7, 0], [7, 6]]] as Vec2[][]).map((puntos, i) => ({ id: `V${p}${i}`, planta: p, puntos, seccion: "v" }))),
    losas: pl.map((p) => ({ id: `L${p}`, planta: p, material: "HA", espesor: 0.2, contorno: rect(0, 7, 0, 6), huecos: [hueco] })),
    casos: [{ id: "PP", pesoPropio: true, accion: { tipo: "G" } }, { id: "CM", accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }],
    escaleras,
    ...mas,
  } as ModeloFisico;
}
function consultas(f: ModeloFisico): Consultas {
  const c = compilar(f);
  if (!c.valido) throw new Error(c.diagnosticos.filter((d) => d.severidad === "error").map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return new Consultas(f, c, r.casos, {}, r.modal);
}
function una(q: Consultas, armado?: Record<string, ArmadoEscalera>, o: OpcionesEscaleras = {}): EscaleraComprobada {
  const r = comprobarEscaleras(q, armado, undefined, { filas: true, ...o });
  if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos));
  return r.valor.escaleras[0]!;
}
const demandas = (q: Consultas) => {
  const d = demandasEscalera(q, q.escaleras[0]!);
  if (!d.valido) throw new Error(JSON.stringify(d.diagnosticos));
  return d.valor;
};
const con = (cambio: Partial<Escalera>, en?: "fondo" | "arranque" | "lados"): Escalera => ({ ...LIGERA, ...cambio, ...(en ? { rellano: { ...U.rellano!, en } } : {}) }) as Escalera;
const VIGA_PILARES: ModeloFisico["pilares"] = [{ id: "E1", x: 4.24, y: 0.7, desde: "P0", hasta: "P2", seccion: "p" }, { id: "E2", x: 4.24, y: 3.4, desde: "P0", hasta: "P2", seccion: "p" }];
const enViga = (e: Partial<Escalera> = {}) => {
  const m = edificio([{ ...LIGERA, ...e, rellano: { en: "fondo", apoyo: "viga", pilares: ["E1", "E2"], b: 0.25, h: 0.3 } } as Escalera]);
  return { ...m, pilares: [...m.pilares!, ...VIGA_PILARES!] } as ModeloFisico;
};
const FORMAS: [string, () => ModeloFisico][] = [
  ["U, murete al fondo", () => edificio([LIGERA])],
  ["U, rellano entre lados", () => edificio([con({}, "lados")])],
  ["U, murete en el quiebro", () => edificio([con({}, "arranque")])],
  ["U, viga entre pilares", () => enViga()],
  ["L", () => edificio([con({ forma: "L", tabicas: [10, 8] })], [[1, 1], [4.52, 1], [4.52, 3.96], [3.52, 3.96], [3.52, 2], [1, 2]])],
  // (con 3 kN/m² le basta lo mínimo)
  ["C", () => edificio([con({ forma: "C", ojo: undefined, tabicas: [6, 6, 6], uso: 12 })], rect(1, 3.4, 1, 4.4))],
  ["C de tramos desiguales y más ancha", () => edificio([con({ forma: "C", ojo: undefined, inicio: [1, 1.7], ancho: 1.4, tabicas: [5, 8, 5], huella: 0.3 })], rect(1, 3.6, 1, 5.9))],
  ["recta de un tramo", () => edificio([{ ...U, forma: "recta", tabicas: [18], rellano: undefined, giro: undefined, huella: 0.25, canto: 0.2, bordes: {} } as unknown as Escalera], rect(1, 5.25, 1, 2))],
  ["recta con rellano y murete", () => edificio([con({ forma: "recta", huella: 0.25, uso: 12 })], rect(1, 6, 1, 2))],
  ["recta con el rellano entre lados", () => edificio([con({ forma: "recta", huella: 0.25 }, "lados")], rect(1, 6, 1, 2))],
];

describe("la flecha de la viga quebrada", () => {
  it("biapoyada, 5·q·L⁴/384; en vuelo, la ménsula con el giro de su apoyo", () => {
    const v = vigaQuebrada(4, [0, 4], [{ x0: 0, x1: 4, k: 1, q: [10] }]);
    const [a, c, b] = flechasUnidad(v, 0, [0, 2, 4]);
    expect([a, b].every((x) => Math.abs(x!) < 1e-9)).toBe(true);
    expect(c! / ((5 * 10 * 4 ** 4) / 384)).toBeCloseTo(1, 5);
    // Un vuelo de 1,5 con su carga, y el vano de 3 sin ella: v = q·a³·(4·L + 3·a)/24
    const w = vigaQuebrada(4.5, [0, 3], [{ x0: 0, x1: 3, k: 1, q: [0] }, { x0: 3, x1: 4.5, k: 1, q: [8] }]);
    expect(flechasUnidad(w, 0, [4.5])[0]! / ((8 * 1.5 ** 3 * (4 * 3 + 3 * 1.5)) / 24)).toBeCloseTo(1, 4);
  });
});

describe("la losa", () => {
  it("lo que se le pide, a mano", () => {
    const q = consultas(edificio([U]));
    const d = demandas(q);
    const v = q.escaleras[0]!.pisos[0]!.franjas[0]!.viga;
    const f = [1.35, 1.35, 1.5];
    const max = (caso: (k: number) => number) => f.reduce((s, y, k) => s + y * caso(k), 0);
    const pico = Math.max(...Array.from({ length: 700 }, (_, i) => max((k) => momento(v, k, (i * v.largo) / 700))));
    const suyas = d.losa.direcciones[0].estaciones.filter((e) => e.franja === "P1:1");
    expect(Math.max(...suyas.map((e) => e.inferior)) / pico).toBeCloseTo(1, 3);
    // Arriba, un cuarto en el forjado; en el murete, que no se hormigona con ella, nada
    expect(suyas[0]!.superior / Math.max(...suyas.map((e) => e.inferior))).toBeCloseTo(0.25, 12);
    expect(suyas.at(-1)!.superior).toBeCloseTo(0, 9);
    // Sujeta: el rellano y medio tramo, repartidos en los dos tramos
    const p = q.escaleras[0]!.pisos[0]!;
    const T = v.trozos[0]!;
    const cuelga = max((k) => p.total[k]! - T.q[k]! * 2.24) / 2;
    expect(d.sujeta!.tiro).toBeCloseTo((cuelga / (3 / 18 / 0.28)) * T.k, 6);
  });

  it("la flexión que resiste y la flecha, con las cuentas de siempre", () => {
    const q = consultas(edificio([U]));
    const b: BarrasCada = { diametro: 10, separacion: 100 };
    const r = una(q, { ES1: { inferior: b, superior: { diametro: 8, separacion: 150 }, reparto: { diametro: 8, separacion: 200 } } });
    const fila = (id: string) => r.filas!.find((f) => f.id === id)!;
    // Bloque rectangular: d = 160 − 30 − 5, As = 785 mm²/m
    const [As, fyd, d] = [785.4, 500 / 1.15, 125];
    const MRd = (As * fyd * (d - (As * fyd) / (2 * 1000 * (25 / 1.5)))) / 1e6;
    const M = Number(fila("losa/x-inf/bending").valor!.replace(" kN·m", "").replace(",", "."));
    expect(fila("losa/x-inf/bending").aprovechamiento! / (M / MRd)).toBeCloseTo(1, 1);
    expect(fila("losa/reparto").aprovechamiento).toBeCloseTo((0.2 * 785.4) / 251.33, 3);
    // La fisurada, hasta 3·Ig/Icr ≈ 8 veces la elástica
    const v = q.escaleras[0]!.pisos[0]!.franjas[0]!.viga;
    const EI = (22 * (33 / 10) ** 0.3 * 1e6 * 0.16 ** 3) / 12;
    const elastica = [1, 1, 0.3].reduce((s, y, k) => s + (y * flechasUnidad(v, k, [1.62])[0]!) / EI, 0) * 1000;
    const total = Number(fila("losa/flecha-total").valor!.replace(" mm", "").replace(",", "."));
    expect(total / elastica).toBeGreaterThan(3);
    expect(total / elastica).toBeLessThan(8.5);
  });

  it.each(FORMAS)("%s: lo propuesto cumple y un puesto menos en cualquier barra, no", (_n, modelo) => {
    const q = consultas(modelo());
    const d = demandas(q);
    const p = proponerEscalera(d);
    expect(p.motivo ?? "").toBe("");
    const a = p.armado!;
    const x = una(q, { ES1: a });
    expect(x.pendientes).toEqual([]);
    expect(x.filas!.filter((f) => f.estado === "fail" && f.grupo !== "murete")).toEqual([]);
    expect(una(q, undefined, { proponer: true }).armado).toEqual(a);
    let probados = 0;
    for (const g of ["inferior", "superior", "reparto", "rellano"] as const) {
      const suya = a[g];
      if (!suya) continue;
      const i = TABLAS_ESCALERA[g].findIndex((b) => b.diametro === suya.diametro && b.separacion === suya.separacion);
      if (i <= 0) continue;
      probados++;
      const menos = { ...a, [g]: TABLAS_ESCALERA[g][i - 1]! };
      expect(comprobarLosaEscalera(d, menos).filas.some((f) => f.estado === "fail"), g).toBe(true);
    }
    // Con el rellano apoyado en el quiebro el tramo es tan corto que basta el mínimo de cada tabla
    if (_n.includes("quiebro")) expect(probados).toBe(0);
    else expect(probados).toBeGreaterThan(0);
    expect(Boolean(a.rellano)).toBe(_n.includes("entre lados"));
    expect(Boolean(a.viga)).toBe(_n.includes("viga"));
  });

  it("si el canto no da, sin propuesta y lo dice; lo que ha puesto el usuario se respeta", () => {
    const q = consultas(edificio([con({ canto: 0.1 })]));
    const p = una(q, undefined, { proponer: true });
    expect(p.origen).toBe("sin-armado");
    expect(p.cumple).toBe(false);
    expect(p.pendientes[0]!.motivo).toMatch(/aumentar el canto/);
    const bien = consultas(edificio([LIGERA]));
    const mio: ArmadoEscalera = { inferior: { diametro: 16, separacion: 200 }, superior: { diametro: 8, separacion: 200 }, reparto: { diametro: 8, separacion: 200 }, fijas: ["inferior"] };
    const r = una(bien, { ES1: mio }, { proponer: true });
    expect(r.armado!.inferior).toEqual(mio.inferior);
    expect(r.armado!.fijas).toEqual(["inferior"]);
    const corto = una(bien, { ES1: { ...mio, inferior: { diametro: 8, separacion: 300 } } }, { proponer: true });
    expect(corto.aviso).toMatch(/las barras de abajo que ha puesto usted se quedan cortas/);
    expect(corto.cumple).toBe(false);
  });
});

describe("el murete", () => {
  it("lo mismo que un muro de carga de fábrica al que le llega un forjado por un lado, planta a planta", () => {
    const v = VARIANTES[0]!;
    const q = consultas(v.fisico);
    const w = v.fisico.muros!.find((x) => x.id === "M")!;
    const mat = v.fisico.materiales.find((m) => m.id === w.material)! as never;
    const suyo = comprobarFabrica(q, w, mat, v.obra, { ...v.datos, interior: true });
    const c = q.cargasFabrica("M");
    if (!suyo.valido || !c.valido) throw new Error("fábrica");
    const largo = Math.hypot(w.puntos[1]![0] - w.puntos[0]![0], w.puntos[1]![1] - w.puntos[0]![1]);
    const machones = c.valor.machones.toSorted((a, b) => a.z0 - b.z0);
    const N = (l: readonly { N: Float64Array }[] | undefined, k: number) => (l ?? []).reduce((a, x) => a + x.N[k]!, 0) / largo;
    // Lo que deja cada forjado, medio en el muro: el peso propio y el uso (casos 0 y 1 de ese modelo)
    const rellanos = machones.map((m, i) => { const [G, Q] = [0, 1].map((k) => N(m.cabeza, k) - N(machones[i + 1]?.base, k)); return [G!, 0, Q!]; });
    const peso = (N(machones[2]!.base, 0) - N(machones[2]!.cabeza, 0)) / (w.espesor * 3);
    const elu = [[1.35, 1.35, 1.5], [1.35, 1.35, 0], [0.8, 0.8, 1.5]].map((f) => ({ nombre: "", f: f as [number, number, number], extraordinaria: false }));
    const { control, ejecucion } = suyo.valor.hipotesis as { control: "I" | "II"; ejecucion: "A" | "B" | "C" };
    for (let i = 0; i < 3; i++) {
      const murete = { mayorPorRellano: rellanos.slice(i), cotas: machones.slice(i).map((m) => m.z1), zPie: machones[i]!.z0, largo } as unknown as MureteEscalera;
      const r = seccionesMurete(murete, elu, machones.slice(i).map((m) => m.planta), { t: 1000 * w.espesor, canto: v.fisico.losas![0]!.espesor, fk: fkFabrica(mat)!, peso, fluencia: 0, control, ejecucion });
      const fila = (id: string) => suyo.valor.filas.find((f) => f.id === id.replace("M1", `${machones[i]!.id}`))!;
      expect(r.esbeltez.v).toBeCloseTo((1000 * (3 - v.fisico.losas![0]!.espesor)) / (1000 * w.espesor), 9);
      for (const donde of ["cabeza", "centro", "pie"] as const) {
        const u = fila(`compresion/M1/${donde}`).aprovechamiento;
        // El muro se comprueba en su peor metro y el murete con la media: hasta un 6 % por debajo
        expect(r.peor[donde].u / u, `${machones[i]!.planta}, ${donde}`).toBeGreaterThan(0.93);
        expect(r.peor[donde].u / u, `${machones[i]!.planta}, ${donde}`).toBeLessThan(1.01);
      }
    }
  });

  it("con más rellanos encima baja más carga, y uno fino no cumple y dice con qué cumpliría", () => {
    const q = consultas(edificio([con({ rellano: { ...U.rellano!, espesor: 0.12, material: "LP" } as Escalera["rellano"] })], HUECO_U, { materiales: [{ id: "HA", tipo: "hormigon", fck: 25 }, { id: "LP", tipo: "fabrica", pieza: "macizo", fk: 1.5 } as ModeloFisico["materiales"][number]] }));
    const r = comprobarEscaleras(q, undefined, undefined, { proponer: true, filas: true });
    if (!r.valido) throw new Error("no");
    const x = r.valor.escaleras[0]!;
    expect(x.cumple).toBe(false);
    expect(x.filas!.some((f) => f.id === "murete/compresion/centro" && f.estado === "fail")).toBe(true);
    expect(r.diagnosticos.find((d) => d.codigo === "comprobacion/escalera-murete")!.mensaje).toMatch(/Aguantaría con .* cm de espesor, o con fk = /);
  });

  it("de hormigón, no se comprueba y no cumple", () => {
    const x = una(consultas(edificio([con({ rellano: { ...U.rellano!, material: "HA" } as Escalera["rellano"] })])), undefined, { proponer: true });
    expect(x.cumple).toBe(false);
    expect(x.pendientes.map((p) => p.motivo).join()).toMatch(/murete del rellano es de hormigón/);
  });
});

describe("la viga del rellano", () => {
  it("biapoyada entre sus pilares: q·L²/8 con la mitad de cada tramo", () => {
    const q = consultas(enViga());
    const v = q.escaleras[0]!.pisos[0]!.vigaRellano!;
    expect(v.pilares).toEqual(["E1", "E2"]);
    expect(v.viga.largo).toBeCloseTo(2.7, 12);
    // El uso: lo que dejan los dos rellanos, centrado en la viga
    const total = v.viga.reacciones[2]!.reduce((a, b) => a + b, 0);
    const deRellano = q.escaleras[0]!.pisos[0]!.franjas.reduce((s, f) => s + f.reacciones[2]![f.apoyos.findIndex((a) => a.tipo === "rellano")]! * f.ancho, 0);
    expect(total).toBeCloseTo(deRellano, 9);
    expect(v.viga.reacciones[2]![0]).toBeCloseTo(total / 2, 9);
  });
});

describe("lo que no se sabe comprobar nunca cumple", () => {
  it("con el sismo, una escalera que no desliza lleva sus comprobaciones si se piden (ES4); si desliza, no", () => {
    const sismo = { acciones: { sismo: { ab: 0.08, K: 1, terreno: "II", mu: 2, escaleras: true } } } as unknown as Partial<ModeloFisico>;
    const fija = una(consultas(edificio([con({ deslizante: false })], HUECO_U, sismo)), undefined, { proponer: true });
    expect(fija.pendientes).toEqual([]);
    expect(fija.filas!.some((f) => f.id === "losa/sismo-inferior")).toBe(true);
    const suelta = una(consultas(edificio([LIGERA], HUECO_U, sismo)), undefined, { proponer: true });
    expect(suelta.pendientes).toEqual([]);
    expect(suelta.filas!.some((f) => f.id.startsWith("losa/sismo"))).toBe(false);
    expect(suelta.filas!.some((f) => f.id === "murete/sismo/espesor")).toBe(true);
  });
  it("sin armado, sin combinaciones o con un id que no existe", () => {
    const q = consultas(edificio([U]));
    expect(una(q)).toMatchObject({ origen: "sin-armado", cumple: false });
    expect(comprobarEscaleras(q, undefined, undefined, { ids: ["NO"] }).valido).toBe(false);
    const sin = consultas({ ...edificio([U]), casos: [{ id: "PP", pesoPropio: true }, { id: "CM" }, { id: "Q" }], escaleras: [{ ...U, casos: { muertas: "CM", uso: "Q" } }] } as ModeloFisico);
    expect(comprobarEscaleras(sin, undefined, undefined, { proponer: true }).valido).toBe(false);
  });
  it("avisa de su cimiento y del fuego", () => {
    const r = comprobarEscaleras(consultas(edificio([U])), undefined, undefined, { incendio: true });
    expect(r.diagnosticos.map((d) => d.codigo)).toEqual(["comprobacion/escalera-cimiento", "comprobacion/escalera-incendio"]);
    expect(r.diagnosticos[0]!.mensaje).toMatch(/el arranque, [\d,]+ kN\/m mayorados; el murete/);
  });
});

describe("no depende de cómo esté puesta", () => {
  it("girada 90° o reflejada, el mismo armado y los mismos números", () => {
    const m = edificio([LIGERA]);
    const mover = (f: (p: Vec2) => Vec2, e: Escalera): ModeloFisico => ({
      ...m, escaleras: [e],
      pilares: m.pilares!.map((p) => { const [x, y] = f([p.x, p.y]); return { ...p, x, y }; }),
      vigas: m.vigas!.map((v) => ({ ...v, puntos: v.puntos.map((p) => f(p as Vec2)) })),
      losas: m.losas!.map((l) => ({ ...l, contorno: l.contorno.map((p) => f(p as Vec2)), huecos: l.huecos!.map((h) => h.map((p) => f(p as Vec2))) })),
    });
    const ref = una(consultas(m), undefined, { proponer: true });
    const g = ([x, y]: Vec2): Vec2 => [-y, x];
    const s = ([x, y]: Vec2): Vec2 => [x, -y];
    const otras = [
      mover(g, { ...LIGERA, inicio: g(U.inicio as Vec2), direccion: 90 }),
      mover(s, { ...LIGERA, inicio: s(U.inicio as Vec2), giro: "derecha", bordes: { derecho: U.bordes!.izquierdo! } }),
    ];
    for (const o of otras) {
      const x = una(consultas(o), undefined, { proponer: true });
      expect(x.armado).toEqual(ref.armado);
      x.filas!.forEach((f, i) => expect(f.aprovechamiento, f.id).toBeCloseTo(ref.filas![i]!.aprovechamiento!, 9));
    }
  });
});

describe("el dato", () => {
  const m = edificio([LIGERA]);
  const bueno: ArmadoEscalera = { inferior: { diametro: 12, separacion: 150 }, superior: { diametro: 10, separacion: 200 }, reparto: { diametro: 8, separacion: 200 } };
  it("se valida, y no sobrevive a su escalera", () => {
    expect(comprobarArmado({ escaleras: { ES1: bueno } }, m)).toEqual([]);
    expect(comprobarArmado({ escaleras: { NO: bueno } }, m).map((d) => d.codigo)).toEqual(["armado/escalera"]);
    expect(comprobarArmado({ escaleras: { ES1: { ...bueno, inferior: { diametro: 11, separacion: 0 } } } }, m)).toHaveLength(2);
    expect(limpiarArmado({ escaleras: { ES1: bueno } })).toEqual({ escaleras: { ES1: bueno } });
  });
  it("lo propuesto se guarda, y lo que no se propone se queda", () => {
    const r = comprobarEscaleras(consultas(m), undefined, undefined, { proponer: true });
    if (!r.valido) throw new Error("no");
    const a = armadoPropuestoEscaleras(r.valor, { OTRA: bueno });
    expect(Object.keys(a).sort()).toEqual(["ES1", "OTRA"]);
  });
});

/** DB SUA 1, 4.1 y 4.2 (texto oficial consolidado, leído el 2026-12-25). */
describe("los límites del DB SUA, con su texto", () => {
  const RESTRINGIDA = "La anchura de cada tramo será de 0,80 m, como mínimo. La contrahuella será de 20 cm, como máximo, y la huella de 22 cm, como mínimo.";
  const GENERAL = "En tramos rectos, la huella medirá 28 cm como mínimo. En tramos rectos o curvos la contrahuella medirá 13 cm como mínimo y 18,5 cm como máximo, excepto en zonas de uso público, así como siempre que no se disponga ascensor como alternativa a la escalera, en cuyo caso la contrahuella medirá 17,5 cm, como máximo.";
  const REGLA = "54 cm ≤ 2C + H ≤ 70 cm";
  const TRAMOS = "cada tramo tendrá 3 peldaños como mínimo. La máxima altura que puede salvar un tramo es 2,25 m en zonas de uso público, así como siempre que no se disponga ascensor como alternativa a la escalera, y 3,20 m en los demás casos.";
  const cifras = (t: string) => [...t.matchAll(/(\d+(?:,\d+)?) (cm|m|peldaños)\b/g)].map((x) => Number(x[1]!.replace(",", ".")) / (x[2] === "cm" ? 100 : 1));
  it("los números del programa son los suyos", () => {
    const [r, g] = [LIMITES_SUA.restringida, LIMITES_SUA.general];
    expect(cifras(RESTRINGIDA)).toEqual([r.ancho, r.tabicaMax, r.huella]);
    expect(cifras(GENERAL)).toEqual([g.huella, g.tabicaMin, g.tabicaMax, g.tabicaPublico]);
    expect(cifras(REGLA)).toEqual([...g.regla]);
    expect(cifras(TRAMOS)).toEqual([g.tabicasMin, g.tramoPublico, g.tramoMax]);
  });
});
