/**
 * Fase FA, FA2 (`docs/fem3d/fabrica.md` §12): la comprobación de los muros de fábrica con el DB SE-F y la
 * NCSE-02, frente al cálculo aparte de `validacion/fa/oraculo_fabrica.py`, a cuentas a mano y a sus propiedades.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { conFabrica, VARIANTES } from "../../../validacion/fa/variantes.ts";
import { comprobarArmado } from "../../agente/armaduraBase.ts";
import { compilar } from "../../compilador/compilar.ts";
import { Consultas } from "../../compilador/consultas.ts";
import type { CargaFisica, ModeloFisico, Vec2 } from "../../compilador/fisico.ts";
import { calcular } from "../../motor/calcular.ts";
import { compresionFabrica, excentricidadEjecucion, excentricidadFabrica, excentricidadMedia, factorConcentrada, factorFabrica, fdFabrica, fluenciaFabrica, GAMMA_FABRICA, gammaFabrica, type ControlFabrica, type EjecucionFabrica } from "../../normas/cteFabricaCalculo.ts";
import { iniciarNucleo } from "../../nucleo/index.ts";
import { comprobarMuros } from "../muros.ts";
import { comprobarFabrica, type ComprobacionFabrica } from "./comprobar.ts";
import { erroresDatosFabrica, erroresFabricaObra, type DatosFabricaMuro, type FabricaObra } from "./datos.ts";

type Tres = Record<"cabeza" | "centro" | "pie", number>;
const ORACULO = JSON.parse(readFileSync(join(import.meta.dirname, "..", "__fixtures__", "oraculo-fabrica.json"), "utf8")) as {
  gamma: Record<string, number>;
  extraordinaria: Record<EjecucionFabrica, number>;
  casos: ({ t: number; h: number; ejecucion: EjecucionFabrica; control: ControlFabrica; fk: number; m: number; a: number; fluencia: number; area: number } & Record<"persistente" | "extraordinaria", Tres>)[];
  edificios: Record<string, Record<string, Tres>>;
};

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

function consultas(f: ModeloFisico): Consultas {
  const c = compilar(f);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return new Consultas(f, c, r.casos, {}, r.modal);
}
function comprobar(q: Consultas, obra?: FabricaObra, datos?: DatosFabricaMuro, muro = "M"): ComprobacionFabrica {
  const w = q.fisico.muros!.find((x) => x.id === muro)!;
  const r = comprobarFabrica(q, w, q.fisico.materiales.find((m) => m.id === w.material) as never, obra, datos);
  if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos));
  return r.valor;
}
const cerca = (a: number, b: number, tol = 1e-9) => expect(Math.abs(a - b), `${a} ≈ ${b}`).toBeLessThanOrEqual(tol * Math.max(1, Math.abs(b)));
const LADRILLO = { pieza: "perforado", fb: 10, fm: 5 };

describe("las fórmulas del DB SE-F, frente al cálculo aparte", () => {
  it("γM de la tabla 4.8", () => {
    for (const [k, g] of Object.entries(ORACULO.gamma)) {
      const [c, e] = k.split("-") as [ControlFabrica, EjecucionFabrica];
      expect(gammaFabrica(c, e)).toBe(g);
      expect(gammaFabrica(c, e, true)).toBe(ORACULO.extraordinaria[e]);
    }
    expect(Object.values(GAMMA_FABRICA).flatMap((x) => Object.values(x))).toHaveLength(6);
  });

  it("la compresión que resiste en cabeza, centro y pie", () => {
    expect(ORACULO.casos.length).toBeGreaterThanOrEqual(12);
    for (const c of ORACULO.casos)
      for (const cual of ["persistente", "extraordinaria"] as const) {
        const fd = fdFabrica(c.fk, gammaFabrica(c.control, c.ejecucion, cual === "extraordinaria"), c.area);
        const ea = excentricidadEjecucion(c.ejecucion, c.h);
        const e = (m: number) => excentricidadFabrica(m, ea, c.t);
        cerca(compresionFabrica(factorFabrica(e(c.m), c.t), c.t, fd), c[cual].cabeza);
        cerca(compresionFabrica(factorFabrica(excentricidadMedia(e(c.m / 2), c.t, c.h, c.fluencia), c.t), c.t, fd), c[cual].centro);
        cerca(compresionFabrica(factorFabrica(e(0), c.t, c.a), c.t, fd), c[cual].pie);
      }
  });

  it("la concentrada: ξ sólo en macizo y hasta 1,4; la fluencia, sólo en los bloques", () => {
    expect(factorConcentrada("macizo", 600, 3000)).toBeCloseTo(1.3, 12);
    expect(factorConcentrada("macizo", 3000, 3000)).toBe(1.4);
    expect(factorConcentrada("perforado", 600, 3000)).toBe(1);
    expect(["macizo", "perforado", "bloque-hueco"].map((p) => fluenciaFabrica(p as never))).toEqual([0, 0, 2]);
  });
});

describe("los edificios, frente al cálculo aparte", () => {
  for (const v of VARIANTES)
    it(v.nombre, () => {
      const r = comprobar(consultas(v.fisico), v.obra, v.datos);
      const suyo = ORACULO.edificios[v.nombre]!;
      const mio = r.filas.filter((f) => f.id.startsWith("compresion/"));
      expect(mio).toHaveLength(3 * Object.keys(suyo).length);
      for (const f of mio) {
        const [, machon, donde] = f.id.split("/") as [string, string, keyof Tres];
        cerca(f.aprovechamiento, suyo[machon]![donde], 1e-8);
      }
    });
});

describe("la estática", () => {
  it("la cabeza de una planta es el pie de la de encima más lo que deja el forjado, por lados", () => {
    const q = consultas(VARIANTES[0]!.fisico);
    const r = q.cargasFabrica("M");
    if (!r.valido) throw new Error("cargas");
    const suma = (l: readonly { N: Float64Array }[], k: number) => l.reduce((a, x) => a + x.N[k]!, 0);
    const [abajo, , arriba] = r.valor.machones.toSorted((a, b) => a.z0 - b.z0);
    for (let k = 0; k < 2; k++) {
      for (const p of r.valor.plantas) {
        const m = r.valor.machones.find((x) => x.planta === p.planta)!;
        const encima = r.valor.machones.find((x) => Math.abs(x.z0 - m.z1) < 1e-9);
        cerca(suma(m.cabeza, k) - (encima ? suma(encima.base, k) : 0), p.forjado[0]!.reduce((a, x) => a + x.F[4 * k]! + x.F[4 * k + 1]! + x.F[4 * k + 2]! + x.F[4 * k + 3]!, 0));
        // De extremo: por fuera sólo llega su tabica
        expect(p.lados).toEqual([[false, true]]);
      }
      expect(suma(abajo!.base, k)).toBeGreaterThan(suma(arriba!.base, k));
    }
    // Lo que baja en total es su reacción
    const re = q.casos[0]!.reacciones;
    const nudos = new Set((q.mapeo.muros!.M ?? []).flatMap((l) => [...q.modelo.laminas![l]!.nudos]).filter((n) => q.modelo.nudos[n]!.z === 0));
    cerca(suma(abajo!.base, 0), [...nudos].reduce((a, n) => a + re[6 * n + 2]!, 0), 1e-8);
  });

  it("girar el edificio 90° no cambia nada", () => {
    const f = VARIANTES[1]!.fisico;
    const g = ([x, y]: Vec2): Vec2 => [-y, x];
    const girado = {
      ...f,
      pilares: f.pilares!.map((p) => ({ ...p, x: -p.y, y: p.x })),
      losas: f.losas!.map((l) => ({ ...l, contorno: l.contorno.map(g) })),
      muros: f.muros!.map((w) => ({ ...w, puntos: w.puntos.map(g) })),
      cargas: f.cargas!.map((c) => (c.tipo === "puntual" ? { ...c, x: -c.y, y: c.x, F: [-c.F![1], c.F![0], c.F![2]] } : c)) as CargaFisica[],
      casos: f.casos.map((c) => (c.accion && "direccion" in c.accion ? { ...c, accion: { ...c.accion, direccion: c.accion.direccion === "X" ? "Y" : "X" } } : c)),
    } as ModeloFisico;
    const [a, b] = [f, girado].map((x) => comprobar(consultas(x), VARIANTES[1]!.obra, VARIANTES[1]!.datos));
    for (const x of a!.filas) cerca(b!.filas.find((y) => y.id === x.id)!.aprovechamiento, x.aprovechamiento, 1e-3);
  });
});

describe("lo que no se sabe comprobar nunca cumple", () => {
  it("un muro de extremo con viento, salvo que dé al interior", () => {
    const q = consultas(VARIANTES[0]!.fisico);
    const r = comprobar(q);
    expect(r.filas.every((f) => f.estado === "ok")).toBe(true);
    expect(r.cumple).toBe(false);
    expect(r.pendientes[0]!.motivo).toMatch(/viento/);
    expect(comprobar(q, undefined, { interior: true })).toMatchObject({ cumple: true, pendientes: [] });
  });

  it("un muro que tira", () => {
    const f = conFabrica("interior", 0.24, LADRILLO);
    const q = consultas({ ...f, cargas: [...f.cargas!, { tipo: "superficie", id: "succion", caso: "WX", planta: "P3", losa: "L-P3", q: [0, 0, 20] } as CargaFisica] });
    const r = comprobar(q);
    expect(r.cumple).toBe(false);
    expect(r.pendientes.some((p) => /tira/.test(p.motivo))).toBe(true);
  });

  it("y se dice en la comprobación de los muros, con el control por defecto", () => {
    const r = comprobarMuros(consultas(VARIANTES[0]!.fisico), undefined, undefined, { filas: true });
    if (!r.valido) throw new Error("muros");
    expect(r.valor.muros[0]).toMatchObject({ origen: "fabrica", cumple: false, fallan: 0 });
    expect(r.valor.resumen).toMatchObject({ muros: 1, cumplen: 0, noCumplen: 1, fabrica: 1 });
    expect(r.diagnosticos.map((d) => d.codigo)).toContain("comprobacion/fabrica-control");
    const s = comprobarMuros(consultas(VARIANTES[0]!.fisico), undefined, undefined, { fabrica: { obra: { control: "II", ejecucion: "B" }, muros: { M: { interior: true } } } });
    if (!s.valido) throw new Error("muros");
    expect(s.valor.resumen).toMatchObject({ cumplen: 1, noCumplen: 0 });
    expect(s.diagnosticos.map((d) => d.codigo)).not.toContain("comprobacion/fabrica-control");
  });
});

describe("si falla, qué haría falta", () => {
  it("con esa fk o con ese espesor, la compresión y la esbeltez cumplen", () => {
    const v = { ...VARIANTES[1]!, fisico: conFabrica("interior", 0.14, { pieza: "bloque-hueco", fk: 3 }) };
    const r = comprobar(consultas(v.fisico), v.obra, v.datos);
    expect(r.cumple).toBe(false);
    const { fk, espesor } = r.harianFalta!;
    expect(espesor).toBeGreaterThan(140);
    const malas = (x: ComprobacionFabrica) => x.filas.filter((f) => /^(compresion|esbeltez)\//.test(f.id) && f.estado === "fail").length;
    expect(malas(r)).toBeGreaterThan(0);
    // La rigidez y el peso del muro cambian con ellos y se lleva algo más de carga: un 10 % de holgura
    const con = (material: object, t: number) => comprobar(consultas(conFabrica("interior", t, { pieza: "bloque-hueco", ...material })), v.obra, v.datos);
    expect(malas(con({ fk: 1.1 * fk }, 0.14))).toBe(0);
    expect(malas(con({ fk: 0.85 * fk }, 0.14))).toBeGreaterThan(0);
    expect(malas(con({ fk: 3.3 }, espesor! / 1000))).toBe(0);
  });
});

describe("la altura de cálculo", () => {
  it("entre forjados, la libre; con la entrega que pide la norma, 0,75; sin nada arriba, el doble", () => {
    const f = conFabrica("interior", 0.24, LADRILLO);
    const q = consultas(f);
    const esbeltez = (r: ComprobacionFabrica, m = "M:P1:T1:M1") => r.filas.find((x) => x.id === `esbeltez/${m}`)!.aprovechamiento * 27;
    expect(esbeltez(comprobar(q))).toBeCloseTo((3 - 0.22) / 0.24, 9);
    expect(esbeltez(comprobar(q, undefined, { entrega: 160 }))).toBeCloseTo((0.75 * 2.78) / 0.24, 9);
    expect(esbeltez(comprobar(q, undefined, { entrega: 150 }))).toBeCloseTo(2.78 / 0.24, 9);
    // Un muro que sube más allá del último forjado
    const alto = { ...f, plantas: [{ id: "PET", altura: 0 }, { id: "P3", altura: 1.2 }, ...f.plantas.slice(1)] } as ModeloFisico;
    const r = comprobar(consultas({ ...alto, plantas: alto.plantas.map((p) => (p.id === "PET" ? { ...p, diafragma: "ninguno" } : p)), muros: [{ ...f.muros![0]!, hasta: "PET" }] } as ModeloFisico));
    expect(esbeltez(r, "M:PET:T1:M1")).toBeCloseTo((2 * 1.2) / 0.24, 9);
  });
});

describe("las cargas concentradas", () => {
  /** El edificio con una viga que acaba en el muro, o que lo cruza. */
  const conViga = (material: Record<string, unknown>, desde: Vec2, hasta: Vec2): ModeloFisico => {
    const f = conFabrica("interior", 0.24, material);
    return { ...f, secciones: [...f.secciones, { id: "V", material: "HA-25", forma: "rectangular", b: 0.3, h: 0.5 }], vigas: [{ id: "V1", planta: "P3", puntos: [desde, hasta], seccion: "V" }] } as ModeloFisico;
  };
  it("la tensión bajo la viga, en su ancho por la mitad del muro, y el doble de sitio si lo cruza", () => {
    const q = consultas(conViga(LADRILLO, [0, 5], [5, 5]));
    const c = q.cargasFabrica("M");
    if (!c.valido) throw new Error("cargas");
    const x = c.valor.apoyos.find((a) => a.objeto === "V1")!;
    expect(x).toMatchObject({ tipo: "viga", planta: "P3", pasa: false, ancho: 0.3 });
    expect(x.s).toBeCloseTo(5, 6);
    const r = comprobar(q);
    const t = r.filas.find((f) => f.id === "apoyo/V1@P3/tension")!;
    // A mano: lo que entra en 300 mm por cada lado, en medio muro, o todo en el muro entero; fd = 4 / 2,5
    const comb = q.combinaciones({ situaciones: ["ELU-PT"] });
    if (!comb.valido) throw new Error("comb");
    const mayor = (R: Float64Array) => Math.max(...comb.valor.map((y) => R.reduce((a, v, i) => a + y.factores[i]! * v, 0)));
    const tension = (entrega: number) => Math.max(mayor(x.R) / 240, mayor(x.porLado![0]) / entrega, mayor(x.porLado![1]) / entrega) * (1000 / 300) / (4 / 2.5);
    expect(mayor(x.R)).toBeGreaterThan(15);
    cerca(t.aprovechamiento, tension(120), 1e-9);
    expect(r.filas.find((f) => f.id === "apoyo/V1@P3/excentricidad")!.aprovechamiento).toBeCloseTo(1, 12);
    // Con más entrega, menos tensión y menos excentricidad
    const s = comprobar(q, undefined, { entrega: 200 });
    cerca(s.filas.find((f) => f.id === "apoyo/V1@P3/tension")!.aprovechamiento, tension(200), 1e-9);
    // Sin losa, todo lo que recibe el muro en esa planta entra por sus vigas
    const f = conViga(LADRILLO, [0, 5], [5, 5]);
    const solas = consultas({
      ...f,
      losas: f.losas!.filter((l) => l.planta !== "P3"),
      cargas: [...f.cargas!.filter((y) => !("planta" in y) || y.planta !== "P3" || y.tipo === "puntual"), { tipo: "viga", id: "qv", caso: "G", viga: "V1", ejes: "global", q: [0, 0, -20] } as CargaFisica],
      vigas: [...f.vigas!, ...[0, 10].flatMap((y) => [{ id: `A${y}`, planta: "P3", puntos: [[0, y], [5, y]], seccion: "V" }, { id: `B${y}`, planta: "P3", puntos: [[5, y], [10, y]], seccion: "V" }]), { id: "B5", planta: "P3", puntos: [[5, 5], [10, 5]], seccion: "V" }, { id: "L0", planta: "P3", puntos: [[0, 0], [0, 10]], seccion: "V" }, { id: "L10", planta: "P3", puntos: [[10, 0], [10, 10]], seccion: "V" }],
    } as ModeloFisico);
    const cs = solas.cargasFabrica("M");
    if (!cs.valido) throw new Error("cargas");
    const enP3 = cs.valor.apoyos.filter((a) => a.planta === "P3");
    expect(enP3.map((a) => a.objeto).sort()).toEqual(["A0", "A10", "B0", "B10", "B5", "V1"]);
    const cabeza = cs.valor.machones.find((m) => m.planta === "P3")!.cabeza.reduce((a, y) => a + y.N[0]!, 0);
    // En cada punto acaban dos, una por lado: la de un lado ya da lo que entra por los dos
    cerca(enP3.filter((a) => /^(A|V)/.test(a.objeto)).reduce((a, y) => a + y.R[0]!, 0), cabeza, 1e-9);
    // Media viga: 20 kN/m y su peso en 5 m, algo menos por el nudo del pilar
    const v1 = enP3.find((a) => a.objeto === "V1")!.porLado![0][0]!;
    expect(v1).toBeGreaterThan(0.3 * 23.75 * 5);
    expect(v1).toBeLessThan(0.6 * 23.75 * 5);
    const cruza = consultas(conViga(LADRILLO, [0, 5], [10, 5])).cargasFabrica("M");
    if (!cruza.valido) throw new Error("cargas");
    expect(cruza.valor.apoyos.filter((a) => a.objeto === "V1").every((a) => a.pasa)).toBe(true);
  });
});

describe("la NCSE-02", () => {
  const conSismo = (ab: number, t: number, donde: "interior" | "extremo" = "interior"): ModeloFisico => {
    const f = conFabrica(donde, t, LADRILLO);
    return { ...f, acciones: { sismo: { ab, K: 1, terreno: "II", mu: 2 } } } as unknown as ModeloFisico;
  };
  it("las plantas, el espesor y la altura, con su aceleración, y los avisos", () => {
    const q = consultas(conSismo(0.1, 0.24));
    const ac = q.sismoCalculado!.espectro.emplazamiento.ac;
    expect(ac).toBeGreaterThan(0.08);
    const r = comprobar(q);
    const u = (id: string, x = r) => x.filas.find((f) => f.id === id)?.aprovechamiento;
    expect(u("sismo/alturas")).toBeCloseTo(3 / (ac > 0.12 ? 2 : 4), 12);
    expect(u("sismo/espesor")).toBeCloseTo((ac >= 0.12 ? 140 : 120) / 240, 12);
    expect(u("sismo/altura")).toBeCloseTo(2.78 / (20 * 0.24), 9);
    expect(r.diagnosticos.map((d) => d.codigo)).toContain("comprobacion/fabrica-sismo-mixta");
    // Con ab = 0,16 g, dos plantas: tres no cumplen
    const s = comprobar(consultas(conSismo(0.16, 0.24)));
    expect(s.filas.find((f) => f.id === "sismo/alturas")).toMatchObject({ estado: "fail", limite: expect.stringMatching(/^2 /) });
    expect(s.cumple).toBe(false);
    expect(s.diagnosticos.map((d) => d.codigo)).toContain("comprobacion/fabrica-refuerzos");
  });
  it("sin sismo del programa, ninguna; y medio pie de extremo no llega al mínimo", () => {
    expect(comprobar(consultas(conFabrica("interior", 0.24, LADRILLO))).filas.some((f) => f.id.startsWith("sismo/"))).toBe(false);
    const r = comprobar(consultas(conSismo(0.05, 0.115, "extremo")));
    expect(r.filas.find((f) => f.id === "sismo/espesor")).toMatchObject({ estado: "fail", limite: "140 mm" });
    expect(r.filas.some((f) => f.id === "sismo/alturas")).toBe(false);
  });
});

describe("los datos", () => {
  it("lo que no vale se dice", () => {
    expect(erroresDatosFabrica({ entrega: 160, interior: true }, 240)).toEqual([]);
    expect(erroresDatosFabrica({ entrega: 300 }, 240)).toHaveLength(1);
    expect(erroresDatosFabrica({ entrega: 0.16 }, 240)).toHaveLength(1);
    expect(erroresDatosFabrica({ entregas: 160 }, 240)).toHaveLength(1);
    expect(erroresFabricaObra({ control: "I", ejecucion: "A" })).toEqual([]);
    expect(erroresFabricaObra({ control: "III", ejecucion: "D" } as never)).toHaveLength(2);
    const f = conFabrica("interior", 0.24, LADRILLO);
    expect(comprobarArmado({ fabrica: { M: { entrega: 160 } } }, f)).toEqual([]);
    expect(comprobarArmado({ fabrica: { X: { entrega: 160 } } }, f).map((d) => d.codigo)).toEqual(["armado/fabrica"]);
  });
});
