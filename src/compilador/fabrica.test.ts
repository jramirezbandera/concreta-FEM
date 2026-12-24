/**
 * Fase FA, FA1 (`docs/fem3d/fabrica.md` §7): los muros de carga de fábrica como columnas sueltas.
 *
 * - bajan el peso y las cargas, y no se llevan el viento (criterio 1);
 * - la carga de cada metro es la de su franja de forjado, también con un hueco (criterio 2);
 * - un edificio sin nada más que lo sujete de lado es un error (criterio 3);
 * - quien no los tiene no nota nada, y quien los usa mal recibe un error que lo dice.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { edificio, PLANTAS, VIENTO } from "../../validacion/fa/modelos.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { compilar } from "./compilar.ts";
import { Consultas } from "./consultas.ts";
import { MULTIPLICADORES_FABRICA } from "./fabrica.ts";
import type { Material, ModeloFisico, OpcionesCompilacion } from "./fisico.ts";

const FAB: Material = { id: "FAB", tipo: "fabrica", pieza: "perforado", fb: 10, fm: 5 };

/** El edificio de `validacion/fa/`, con el muro del material nuevo (fk = 4 N/mm²). */
function deFabrica(donde: "interior" | "extremo" = "interior", cambios: Partial<ModeloFisico> = {}): ModeloFisico {
  const f = edificio(donde, 0.24, 4);
  return { ...f, materiales: f.materiales.map((m) => (m.id === "FAB" ? FAB : m)), ...cambios };
}

/** El mismo sin el muro: lo que lo sustituye en vertical es un apoyo lineal en cada planta que sólo coarta uz. */
function conApoyos(donde: "interior" | "extremo"): ModeloFisico {
  const f = deFabrica(donde);
  const { puntos } = f.muros![0]!;
  return { ...f, muros: [], apoyosLineales: PLANTAS.map((planta) => ({ id: `AL-${planta}`, planta, puntos, coartados: [false, false, true, false, false, false] })) } as ModeloFisico;
}

function consultas(f: ModeloFisico, op: OpcionesCompilacion = {}) {
  const c = compilar(f, op);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
  return { c, r, q: new Consultas(f, c, r.casos, op, r.modal) };
}

const errores = (f: ModeloFisico): Diagnostico[] => {
  const c = compilar(f);
  return c.valido ? [] : c.diagnosticos.filter((d) => d.severidad === "error");
};

const pilares = (q: Consultas) =>
  new Map(
    q.fisico.pilares!.map((p) => {
      const r = q.pilar(p.id);
      if (!r.valido) throw new Error(p.id);
      return [p.id, r.valor] as const;
    }),
  );

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

describe.each(["interior", "extremo"] as const)("un muro de fábrica %s en un edificio de hormigón", (donde) => {
  const f = deFabrica(donde);
  let a: ReturnType<typeof consultas>;
  let sin: ReturnType<typeof consultas>;
  beforeAll(() => {
    a = consultas(f);
    sin = consultas(conApoyos(donde));
  });

  it("sus láminas, y sólo las suyas, van como columnas sueltas con E = 1000·fk", () => {
    const suyas = new Set(a.c.mapeo.muros!.M!);
    a.c.modelo.laminas!.forEach((l, i) => {
      if (suyas.has(i)) {
        expect(l.multiplicadores).toEqual(MULTIPLICADORES_FABRICA);
        expect(l.material).toEqual({ E: 4e6, nu: 0.25, t: 0.24 });
      } else expect(l.multiplicadores).toBeUndefined();
    });
    expect(a.c.hipotesis.some((h) => h.startsWith("El muro de fábrica M"))).toBe(true);
  });

  it("no se lleva el viento: menos del 2 % del cortante de cada planta", () => {
    const m = a.q.machones("M");
    if (!m.valido) throw new Error("machones");
    expect(m.valor.length).toBe(3);
    for (const x of m.valor) {
      const total = PLANTAS.slice(0, PLANTAS.indexOf(x.planta as (typeof PLANTAS)[number]) + 1).reduce((s, p) => s + VIENTO[p], 0);
      for (const e of [x.base, x.cabeza]) {
        expect(Math.abs(e.esfuerzos[6 * 3 + 1]!) / total).toBeLessThan(0.02);
        expect(Math.abs(e.esfuerzos[6 * 2 + 2]!) / total).toBeLessThan(0.02);
      }
    }
  });

  it("los pilares reciben el viento entero: a menos del 1 % de los del edificio sin el muro", () => {
    const [con, solo] = [pilares(a.q), pilares(sin.q)];
    for (const [caso, comp] of [[2, 4], [3, 5]] as const) {
      const mayor = Math.max(...[...solo.values()].flat().map((t) => Math.abs(t.base!.esfuerzos[6 * caso + comp]!)));
      expect(mayor).toBeGreaterThan(3);
      for (const [id, tramos] of con)
        tramos.forEach((t, i) => {
          const o = solo.get(id)![i]!;
          expect(Math.abs(t.base!.esfuerzos[6 * caso + comp]! - o.base!.esfuerzos[6 * caso + comp]!), `${id} ${i}`).toBeLessThan(0.01 * mayor);
        });
    }
  });

  it("baja su peso y la carga de los forjados: la suma de reacciones es la de las cargas, y el muro lleva lo de su franja", () => {
    const m = a.q.machones("M");
    if (!m.valido) throw new Error("machones");
    // Por planta, lo que entra en el muro: la cabeza de una planta frente a la base de la de encima, y el peso de su paño
    const porPlanta = PLANTAS.map((p) => m.valor.find((x) => x.planta === p)!);
    const alto = 3;
    for (const x of porPlanta) {
      const peso = -x.base.esfuerzos[0]! + x.cabeza.esfuerzos[0]!;
      expect(Math.abs(peso / (15 * 0.24 * 10 * alto) - 1), x.planta).toBeLessThan(0.05);
    }
    // La sobrecarga del forjado de cubierta (1 kN/m²): el muro interior de una losa de dos vanos recibe
    // entre la mitad y 0,625 de la carga del ancho total; el del extremo, algo menos de la cuarta parte
    const Q = -porPlanta[0]!.cabeza.esfuerzos[6 * 1]!;
    const total = 10.3 * 10.3;
    if (donde === "interior") {
      expect(Q / total).toBeGreaterThan(0.4);
      expect(Q / total).toBeLessThan(0.65);
    } else {
      expect(Q / total).toBeGreaterThan(0.12);
      expect(Q / total).toBeLessThan(0.3);
    }
  });
});

describe("cada metro baja lo suyo (criterio 2)", () => {
  /** Un murete suelto de 8 m junto a un pórtico, con 20 kN/m sólo en su primera mitad. */
  const murete = (giro: 0 | 90): ModeloFisico => {
    const en = (x: number, y: number): [number, number] => (giro ? [-y, x] : [x, y]);
    const pilar = (id: string, x: number, y: number) => ({ id, x: en(x, y)[0], y: en(x, y)[1], desde: "C", hasta: "N", seccion: "p", ...(giro ? { giro } : {}) });
    return {
      plantas: [{ id: "N", altura: 0, diafragma: "ninguno" }, { id: "C", altura: 3 }],
      materiales: [{ id: "HA", tipo: "hormigon", fck: 25 }, FAB],
      secciones: [{ id: "p", material: "HA", forma: "rectangular", b: 0.3, h: 0.3 }],
      casos: [{ id: "G" }, { id: "P", pesoPropio: true }],
      pilares: [pilar("A", 0, 5), pilar("B", 8, 5)],
      vigas: [{ id: "V", planta: "N", puntos: [en(0, 5), en(8, 5)], seccion: "p" }],
      muros: [{ id: "M", puntos: [en(0, 0), en(8, 0)], desde: "C", hasta: "N", espesor: 0.24, material: "FAB" }],
      cargas: [{ tipo: "lineal", id: "q", caso: "G", planta: "N", puntos: [en(0, 0), en(4, 0)], q: [0, 0, -20] }],
    } as unknown as ModeloFisico;
  };

  it.each([0, 90] as const)("la carga de medio muro llega a la base debajo de ella, sin repartirse (girado %i°)", (giro) => {
    const b = consultas(murete(giro)).q.perfilBaseMuro("M");
    if (!b.valido) throw new Error("base");
    const [t] = b.valor;
    // Por ventanas de 1 m, que es como se comprueba: junto al extremo libre, los primeros 30 cm llevan un 13 % más
    const en = (a: number, b: number) =>
      -t!.porMetro.reduce((x, v, j) => {
        const comun = Math.min(b, t!.intervalo[j]![1]) - Math.max(a, t!.intervalo[j]![0]);
        return comun > 0 ? x + v[0]! * comun : x;
      }, 0);
    for (const s of [0, 1, 2]) expect(Math.abs(en(s, s + 1) / 20 - 1), `s = ${s}`).toBeLessThan(0.025);
    for (const s of [5, 6, 7]) expect(Math.abs(en(s, s + 1)), `s = ${s}`).toBeLessThan(0.2);
    expect(en(0, 8)).toBeCloseTo(80, 8);
    // Y su peso: γ·t·h por metro
    const peso = t!.porMetro.reduce((x, v, j) => x - v[6]! * t!.tributaria[j]!, 0);
    expect(peso).toBeCloseTo(15 * 0.24 * 3 * 8, 8);
  });
});

describe("girar el edificio 90° (criterio 8)", () => {
  it("da la misma carga en el muro y el mismo axil en los pilares", () => {
    const f = deFabrica();
    const g = ([x, y]: readonly number[]): [number, number] => [-y!, x!];
    const vec = (v: readonly number[]) => [-v[1]!, v[0]!, v[2]!];
    const girado = {
      ...f,
      pilares: f.pilares!.map((p) => ({ ...p, x: -p.y, y: p.x, giro: 90 })),
      losas: f.losas!.map((l) => ({ ...l, contorno: l.contorno.map(g), eje1: 90 })),
      muros: f.muros!.map((w) => ({ ...w, puntos: w.puntos.map(g) })),
      cargas: f.cargas!.map((q) => (q.tipo === "puntual" ? { ...q, x: -q.y, y: q.x, F: vec(q.F!) } : q)),
    } as unknown as ModeloFisico;
    const [a, b] = [consultas(f), consultas(girado)];
    const [pa, pb] = [pilares(a.q), pilares(b.q)];
    for (const [id, ts] of pa) ts.forEach((t, i) => [0, 1].forEach((k) => expect(Math.abs(pb.get(id)![i]!.base!.esfuerzos[6 * k]! / t.base!.esfuerzos[6 * k]! - 1), `${id} ${i}`).toBeLessThan(1e-6)));
    const N = (x: typeof a) => {
      const m = x.q.machones("M");
      if (!m.valido) throw new Error("machones");
      return m.valor.map((y) => y.base.esfuerzos[0]!);
    };
    N(a).forEach((n, i) => expect(Math.abs(N(b)[i]! / n - 1)).toBeLessThan(1e-6));
  });
});

describe("sólo se descuelga lo que se puede", () => {
  const conHueco = () => {
    const f = deFabrica();
    return { ...f, muros: [{ ...f.muros![0]!, huecos: [{ desde: 4, hasta: 5, z0: 0, z1: 2.1 }] }] } as ModeloFisico;
  };

  it("con un hueco sale, y su carga va a los lados", () => {
    const [con, sin] = [consultas(conHueco()), consultas(deFabrica())];
    const N = (x: ReturnType<typeof consultas>) => {
      const b = x.q.perfilBaseMuro("M");
      if (!b.valido) throw new Error("base");
      return b.valor.reduce((s, t) => s + t.porMetro.reduce((u, v, j) => u + v[0]! * t.tributaria[j]!, 0), 0);
    };
    // Lo mismo menos el peso del hueco, salvo lo que la losa manda a los pilares
    expect(Math.abs((N(con) + 15 * 0.24 * 1 * 2.1) / N(sin) - 1)).toBeLessThan(0.02);
  });

  it("dos muros de fábrica que se cruzan y una viga que acaba en uno compilan y calculan", () => {
    const f = deFabrica();
    const x = consultas({
      ...f,
      secciones: [...f.secciones, { id: "V", material: "HA-25", forma: "rectangular", b: 0.3, h: 0.4 }],
      muros: [...f.muros!, { id: "M2", puntos: [[5, 5], [10, 5]], desde: "CIM", hasta: "P3", espesor: 0.24, material: "FAB" }],
      pilares: f.pilares!.filter((p) => !(p.x === 10 && p.y === 5)),
      vigas: [{ id: "V1", planta: "P2", puntos: [[0, 2.5], [5, 2.5]], seccion: "V" }, { id: "V0", planta: "P2", puntos: [[0, 0], [0, 5]], seccion: "V" }],
    } as ModeloFisico);
    const m = x.q.machones("M2");
    if (!m.valido) throw new Error("machones");
    // M2 va según X: tampoco se lleva el viento en X
    for (const y of m.valor) expect(Math.abs(y.base.esfuerzos[6 * 2 + 1]!)).toBeLessThan(1);
  });
});

describe("un muro que empieza a media viga, con losa a los lados", () => {
  // Antes no compilaba (dos nudos de la viga en el mismo punto), con ningún material: sólo valía de pilar a pilar
  const sobreViga = (material: string, y: number, viga: [number, number], muro: [number, number]) => {
    const f = deFabrica();
    return {
      ...f,
      secciones: [...f.secciones, { id: "V", material: "HA-25", forma: "rectangular", b: 0.3, h: 0.5 }],
      vigas: [{ id: "V1", planta: "P2", puntos: [[viga[0], y], [viga[1], y]], seccion: "V" }, ...(y === 2.5 ? [{ id: "V0", planta: "P2", puntos: [[0, 0], [0, 5]], seccion: "V" }] : [])],
      muros: [...f.muros!, { id: "K", puntos: [[muro[0], y], [muro[1], y]], desde: "P2", hasta: "P3", espesor: 0.12, material, base: "ninguno" }],
    } as unknown as ModeloFisico;
  };

  it.each([
    ["FAB", 2.5, [0, 5], [1, 4]],
    ["FAB", 0, [0, 5], [1, 4]],
    ["FAB", 5, [0, 5], [0, 3.5]],
    ["HA-25", 2.5, [0, 5], [1, 4]],
    ["HA-25", 0, [0, 5], [1.5, 5]],
  ] as const)("%s en y = %d, viga %j y muro %j", (material, y, viga, muro) => {
    const { c } = consultas(sobreViga(material, y, viga as [number, number], muro as [number, number]));
    // La viga tiene un nudo, y sólo uno, en cada extremo del muro
    const m = c.modelo;
    const nudos = new Set(c.mapeo.piezas.V1!.flatMap((b) => [...m.barras![b]!.nudos]));
    for (const x of muro) expect([...nudos].filter((n) => Math.abs(m.nudos[n]!.x - x) < 0.05 && Math.abs(m.nudos[n]!.y - y) < 1e-6), `x = ${x}`).toHaveLength(1);
  });
});

describe("la planta que nadie arriostra (criterio 3)", () => {
  const soloMuros = (materiales: Record<string, string>): ModeloFisico => {
    const f = deFabrica();
    const lados: [string, [number, number][]][] = [
      ["A", [[0, 0], [10, 0]]],
      ["B", [[10, 0], [10, 10]]],
      ["C", [[10, 10], [0, 10]]],
      ["D", [[0, 10], [0, 0]]],
    ];
    return { ...f, pilares: [], muros: lados.map(([id, puntos]) => ({ id, puntos, desde: "CIM", hasta: "P3", espesor: 0.24, material: materiales[id] ?? "FAB" })) } as ModeloFisico;
  };

  it("un edificio sólo de muros de fábrica es un error que lo explica", () => {
    const e = errores(soloMuros({}));
    expect(e.map((d) => d.codigo)).toEqual(["muro/fabrica-sin-arriostrar"]);
    expect(e[0]!.ids).toEqual(["A", "B", "C", "D"]);
    expect(e[0]!.mensaje).toMatch(/plantas P3, P2, P1/);
    expect(e[0]!.mensaje).toMatch(/pilares o muros de hormigón/);
  });

  it("con uno de los muros de hormigón, no", () => {
    expect(errores(soloMuros({ A: "HA-25" }))).toEqual([]);
  });

  it("un casetón de fábrica sobre la cubierta, sin pilares, también lo es, y nombra sólo su planta", () => {
    const f = deFabrica();
    const e = errores({
      ...f,
      plantas: [{ id: "CAS", altura: 0 }, { ...f.plantas[0]!, altura: 2.5 }, ...f.plantas.slice(1)],
      losas: [...f.losas!, { id: "L-CAS", planta: "CAS", material: "HA-25", espesor: 0.2, contorno: [[1, 1], [4, 1], [4, 4], [1, 4]] }],
      muros: [...f.muros!, ...([[[1, 1], [4, 1]], [[1, 4], [4, 4]]] as [number, number][][]).map((puntos, i) => ({ id: `K${i}`, puntos, desde: "P3", hasta: "CAS", espesor: 0.24, material: "FAB", base: "ninguno" as const }))],
    } as ModeloFisico);
    expect(e.map((d) => d.codigo)).toEqual(["muro/fabrica-sin-arriostrar"]);
    expect(e[0]!.ids).toEqual(["K0", "K1"]);
    expect(e[0]!.detalles).toMatchObject({ plantas: ["CAS"] });
  });
});

describe("lo que no vale", () => {
  const con = (cambio: (f: ModeloFisico) => ModeloFisico) => errores(cambio(deFabrica())).map((d) => `${d.codigo} ${d.ids?.join()}: ${d.mensaje}`);

  it("una fábrica sin fk ni casilla de la tabla", () => {
    expect(con((f) => ({ ...f, materiales: f.materiales.map((m) => (m.id === "FAB" ? { ...FAB, fm: 2.5 } : m)) }) as ModeloFisico)[0]).toMatch(/^fisico\/valor-no-valido FAB: .*no da fk/);
  });
  it("una sección, una losa o un empuje de tierras", () => {
    expect(con((f) => ({ ...f, secciones: f.secciones.map((s) => ({ ...s, material: "FAB" })) }))[0]).toMatch(/sólo vale para muros/);
    expect(con((f) => ({ ...f, losas: f.losas!.map((l) => ({ ...l, material: "FAB" })) }))[0]).toMatch(/losa/);
    expect(con((f) => ({ ...f, cargas: [...f.cargas!, { tipo: "empuje", id: "E", caso: "G", muro: "M", lado: "izquierdo", z0: 0, z1: 2, p0: 10, p1: 0 }] }))[0]).toMatch(/E: .*fábrica/);
  });
});
