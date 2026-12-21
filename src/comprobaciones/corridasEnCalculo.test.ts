/**
 * Fase ZT2 (`docs/fem3d/comprobaciones.md` §8.49): las zapatas corridas de los muros, las combinadas y las
 * centradoras en el cálculo, sobre el terreno.
 *
 *  - el equilibrio: lo que devuelve el terreno bajo todas las zapatas es la carga, en cada caso;
 *  - la planta: el terreno de una esquina o de una junta cuenta una vez (el área de la unión);
 *  - metamórficas: el edificio girado, trasladado, o con el muro dibujado como dos, da lo mismo;
 *  - los límites: con el terreno muy rígido, la base empotrada; con la base articulada, sin momento;
 *  - lo que no entra, con su aviso; y sin la opción, el modelo del fichero.
 *
 * El oráculo externo (OpenSeesPy) está en `src/compilador/oraculo-zt2.test.ts`, y el analítico, en
 * `src/compilador/terrenoMuros.test.ts`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { calcularZT2, delTerreno, MODELOS_ZT2, type CasoZT2 } from "../../validacion/zt/modelos.ts";
import { claveCimentacionCalculo, modeloCalculo } from "../agente/cimentacionCalculo.ts";
import type { ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { transformar } from "../pruebas/metamorficasFisicas.ts";
import { demandasCorrida } from "./corridas.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const hechos = new Map<string, CasoZT2>();
const caso = (id: string): CasoZT2 => {
  if (!hechos.has(id)) hechos.set(id, calcularZT2(MODELOS_ZT2[id]!()));
  return hechos.get(id)!;
};
const terreno = (x: CasoZT2, muro: string) => {
  const t = x.q.terrenoMuro(muro);
  if (!t.valido) throw new Error(`${muro} no va sobre el terreno`);
  return t.valor;
};
const corrida = (x: CasoZT2, muro: string) => x.comprobacion.corridas!.find((z) => z.muro === muro)!;

describe("ZT2: el equilibrio y la planta", () => {
  for (const id of Object.keys(MODELOS_ZT2))
    it(`${id}: el terreno devuelve la carga de cada caso`, () => {
      const x = caso(id);
      const escala = Math.max(...x.aplicada.map(Math.abs));
      delTerreno(x).forEach((v, k) => expect(Math.abs(v + x.aplicada[k]!), `caso ${k}`).toBeLessThan(1e-7 * escala));
    });

  it("el terreno de una esquina y de una te cuenta una vez: el área es la de la unión", () => {
    // Muros de 0,30 con 1 m de vuelo hacia dentro: L = 8 y a = 6 desde la esquina, con medio espesor más en el vértice
    const area = 8.15 * 6.15 - (8.15 - 1.3) * (6.15 - 1.3);
    expect(terreno(caso("esquina"), "M").area).toBeCloseTo(area, 9);
    expect(terreno(caso("esquina-dos-muros"), "M1").area + terreno(caso("esquina-dos-muros"), "M2").area).toBeCloseTo(area, 9);
    // La te: el que pasa, entero (8 × 1,30); el que llega, desde el borde de su zapata (x = 1,15) hasta x = 3, de 1,10 de ancho
    expect(terreno(caso("te"), "M").area + terreno(caso("te"), "MT").area).toBeCloseTo(8 * 1.3 + 1.85 * 1.1, 9);
  });

  it("dos muros paralelos con las zapatas que se pisan: entran las dos, el terreno común se cuenta una vez y se avisa", () => {
    const { modelo, armado } = MODELOS_ZT2.medianera!();
    const m: ModeloFisico = { ...modelo, muros: [...modelo.muros!, { ...modelo.muros![0]!, id: "N", puntos: [[1.5, 0], [1.5, 8]] }] };
    const x = calcularZT2({ modelo: m, armado: { ...armado, zapatasCorridas: { ...armado.zapatasCorridas, N: { vueloIzquierda: 0.5, vueloDerecha: 0.5, h: 0.5, inferior: armado.zapatasCorridas!.M!.inferior! } } } });
    // M va de −0,15 a 1,15 y N, de 0,85 a 2,15: la unión, de −0,15 a 2,15
    expect(terreno(x, "M").area + terreno(x, "N").area).toBeCloseTo(8 * 2.3, 9);
    expect(x.diagnosticos).toContain("cimentacion-calculo/corridas-solapadas");
  });
});

describe("ZT2: metamórficas", () => {
  /** Las magnitudes de una corrida que no dependen de cómo se dibuje. */
  const firma = (x: CasoZT2, muros: readonly string[]) => {
    const ts = muros.map((m) => terreno(x, m));
    const zs = muros.map((m) => corrida(x, m).terreno!);
    // Sin los de la imperfección: su inclinación cuenta los muros de la planta (α_m)
    const casos = x.q.fisico.casos.flatMap((c, k) => (c.id.startsWith("IMP-") ? [] : [k]));
    return [...casos.map((k) => ts.reduce((s, t) => s + t.N[k]!, 0)), Math.max(...zs.map((z) => z.maxima)), Math.min(...zs.map((z) => z.minima))];
  };
  const iguales = (a: readonly number[], b: readonly number[], tol: number) => {
    expect(a.length).toBe(b.length);
    const escala = Math.max(...b.map(Math.abs));
    a.forEach((v, i) => expect(Math.abs(v - b[i]!), `magnitud ${i}`).toBeLessThan(tol * escala));
  };
  const girado = (id: string, grados: number, d: Vec2) => {
    const { modelo, armado } = MODELOS_ZT2[id]!();
    const [c, s] = [Math.cos((grados * Math.PI) / 180), Math.sin((grados * Math.PI) / 180)];
    return calcularZT2({ modelo: transformar(modelo, { p: ([x, y]) => [c * x - s * y + d[0], s * x + c * y + d[1]], v: (q) => [c * q[0]! - s * q[1]!, s * q[0]! + c * q[1]!, q[2]!], giro: grados }), armado });
  };

  it("la esquina dibujada como un muro o como dos: el mismo terreno y la misma comprobación", () => {
    const [a, b] = [caso("esquina"), caso("esquina-dos-muros")];
    iguales(firma(b, ["M1", "M2"]), firma(a, ["M"]), 1e-8);
    const u = Math.max(corrida(b, "M1").aprovechamiento!, corrida(b, "M2").aprovechamiento!);
    expect(u).toBeCloseTo(corrida(a, "M").aprovechamiento!, 6);
  });

  for (const [id, grados, d] of [["esquina", 0, [120, -45]], ["esquina", 90, [3, 7]], ["medianera-centradoras", 90, [0, 0]], ["te", 180, [0, 0]]] as [string, number, Vec2][])
    it(`${id}, girado ${grados}° y trasladado a (${d.join("; ")})`, () => {
      const [a, b] = [caso(id), girado(id, grados, d)];
      const muros = a.comprobacion.corridas!.map((z) => z.muro);
      // La malla de los muros no cambia con un giro; la de la losa, sí (C2-3)
      iguales(firma(b, muros), firma(a, muros), 5e-3);
      expect(b.comprobacion.corridas!.map((z) => [z.muro, z.cumple])).toEqual(a.comprobacion.corridas!.map((z) => [z.muro, z.cumple]));
    });
});

describe("ZT2: cómo trabaja", () => {
  const base = (x: CasoZT2, muro: string) => {
    const p = x.q.perfilBaseMuro(muro);
    if (!p.valido) throw new Error(muro);
    // N y M de la base del muro, en todos sus tramos, en el caso 0 (permanentes)
    return p.valor.reduce(([N, M], t) => t.porMetro.reduce(([n, m], v, j) => [n - v[0]! * t.tributaria[j]!, m + v[4]! * t.tributaria[j]!], [N, M]), [0, 0] as [number, number]);
  };

  it("la excentricidad de la medianera llega al muro: el terreno la equilibra con el momento de su base", () => {
    const x = caso("medianera");
    const t = terreno(x, "M");
    const [N, M] = base(x, "M");
    const [Ng, Mg] = t.tramos[0]!.nudos.reduce(([a, b], _, j) => [a + t.tramos[0]!.fuerzas[3 * j]!, b + t.tramos[0]!.fuerzas[3 * j + 1]!], [0, 0]);
    expect(Ng).toBeCloseTo(N, 6);
    expect(Mg).toBeCloseTo(M, 6);
    // La zapata vuela sólo a la derecha: la resultante del terreno cae a la derecha del muro, y dentro de la zapata
    expect(Mg! / Ng!).toBeGreaterThan(0.1);
    expect(Mg! / Ng!).toBeLessThan(1.15);
  });

  it("con la base articulada, el muro no toma momento y asienta con su zapata, que carga en su eje", () => {
    const x = caso("medianera-articulada");
    const [N, M] = base(x, "M");
    expect(Math.abs(M)).toBeLessThan(1e-6 * N);
    const t = terreno(x, "M");
    expect(t.articulado).toBe(true);
    expect(t.N[0]!).toBeCloseTo(N, 6);
  });

  it("con el terreno muy rígido, la base empotrada", () => {
    const { modelo, armado } = MODELOS_ZT2.medianera!();
    const [emp, duro] = [calcularZT2({ modelo, armado }, null), calcularZT2({ modelo, armado }, 1e6)];
    const [a, b] = [base(emp, "M"), base(duro, "M")];
    expect(Math.abs(b[0] / a[0] - 1)).toBeLessThan(0.02);
  });

  it("el pilar que nace en el muro carga en su zapata y no lleva aislada", () => {
    const x = caso("pilar-en-muro");
    expect([...x.mc.cimentacion!.pilaresEnMuro]).toEqual([["PM", "M"]]);
    expect(corrida(x, "M").pilares).toEqual(["PM"]);
    expect(x.comprobacion.zapatas).toEqual([]);
  });

  it("la centradora: es una viga del modelo, le quita momento a la base del muro y se comprueba con sus esfuerzos", () => {
    const [sin, con] = [caso("medianera"), caso("medianera-centradoras")];
    expect([...con.mc.cimentacion!.centradoras]).toEqual([["M/P1", "C-M-P1"], ["M/P2", "C-M-P2"]]);
    const c = corrida(con, "M").centradoras!;
    expect(c.map((y) => [y.pilar, y.origen])).toEqual([["P1", "proyecto"], ["P2", "proyecto"]]);
    for (const y of c) expect(y.Md).toBeGreaterThan(1);
    // La presión más desigual, sin ellas
    const salto = (x: CasoZT2) => corrida(x, "M").terreno!.maxima - corrida(x, "M").terreno!.minima;
    expect(salto(con)).toBeLessThan(salto(sin));
  });

  it("el axil entero: lo que devuelve el terreno más lo que se llevan las centradoras es lo que da el muro", () => {
    const x = caso("medianera-centradoras");
    const t = terreno(x, "M");
    const vigas = [...x.mc.cimentacion!.centradoras.values()].map((v) => x.q.cargaArranqueViga(v)!);
    const p = x.q.perfilBaseMuro("M");
    if (!p.valido) throw new Error("sin perfil");
    for (let k = 0; k < x.q.nb; k++) {
      const N = p.valor.reduce((s, y) => y.porMetro.reduce((r, v, j) => r - v[6 * k]! * y.tributaria[j]!, s), 0);
      expect(t.N[k]! + vigas.reduce((s, v) => s + v[k]!, 0)).toBeCloseTo(N, 5);
    }
    // Y así entran en el hormigón: la segunda pasada, sólo con centradoras
    const D = (y: CasoZT2) => {
      const d = demandasCorrida(y.q, "M");
      if (!d.valido) throw new Error("sin demandas");
      return d.valor;
    };
    const veces = (y: CasoZT2) => D(y).cargas(D(y).tramos[0]!.ventanas[0]!.porCaso, 0.5, D(y).elu).length / D(y).elu.length;
    expect(veces(caso("medianera"))).toBe(1);
    expect(veces(x)).toBe(2);
  });

  it("la combinada: una losa con sus dos pilares, que devuelve lo que ellos dan", () => {
    const x = caso("medianera-combinada");
    expect([...x.mc.cimentacion!.combinadas]).toEqual([["ZC1", "ZC-ZC1"]]);
    const r = x.q.reacciones("ZC-ZC1");
    if (!r.valido) throw new Error("sin reacción");
    const pies = ["P2", "P3"].map((p) => {
      const c = x.q.cargaPiePilar(p);
      if (!c.valido || !c.valor) throw new Error(p);
      return c.valor;
    });
    for (let k = 0; k < x.q.nb; k++) expect(r.valor.resultante[6 * k + 2]!).toBeCloseTo(pies[0]![6 * k + 2]! + pies[1]![6 * k + 2]!, 5);
    const z = x.comprobacion.combinadas![0]!;
    expect(z.terreno!.maxima).toBeGreaterThan(z.terreno!.media);
  });

  it("la común de un núcleo: un sólido rígido, con el terreno bajo su rectángulo", () => {
    const t = terreno(caso("nucleo-comun"), "U");
    expect(t.comun).toBe(true);
    expect(t.area).toBeCloseTo((3 + 0.25 + 1.2) ** 2, 9);
  });

  it("la zapata a lo largo: su torsión y su cortante, como información, y el aviso si la fisuran", () => {
    const f = corrida(caso("esquina"), "M").filas!.filter((y) => y.id.endsWith(":largo-torsion"));
    expect(f.map((y) => y.id)).toEqual(["T1:largo-torsion", "T2:largo-torsion"]);
    for (const y of f) expect(y).toMatchObject({ informativa: true, estado: "neutral" });
    expect(caso("esquina").diagnosticos).not.toContain("comprobacion/corrida-fisura-largo");
  });
});

describe("ZT2: lo que no entra", () => {
  const codigos = (x: { modelo: ModeloFisico; armado: ReturnType<(typeof MODELOS_ZT2)[string]>["armado"] }) => modeloCalculo({ modelo: x.modelo, armado: { ...x.armado, cimentacionEnCalculo: { balasto: 20000 } } }).diagnosticos;

  it("sin la opción, el modelo es el mismo objeto", () => {
    for (const f of Object.values(MODELOS_ZT2)) {
      const x = f();
      expect(modeloCalculo(x).modelo).toBe(x.modelo);
    }
  });

  it("una corrida sin medidas, con su aviso; y su muro sigue empotrado, también con su aviso", () => {
    const { modelo, armado } = MODELOS_ZT2.medianera!();
    const d = codigos({ modelo, armado: { ...armado, zapatasCorridas: { M: { lindero: "izquierda" } } } });
    expect(d.find((x) => x.codigo === "cimentacion-calculo/corridas-fuera")?.ids).toEqual(["M"]);
    expect(d.find((x) => x.codigo === "cimentacion-calculo/apoyos-rigidos")?.ids).toContain("M");
    // Un muro sin zapata escrita sigue empotrado, y se dice
    expect(codigos({ modelo, armado: { zapatas: armado.zapatas! } }).find((x) => x.codigo === "cimentacion-calculo/apoyos-rigidos")?.ids).toContain("M");
  });

  it("en una planta con diafragma rígido, fuera y con su aviso", () => {
    const { modelo, armado } = MODELOS_ZT2.medianera!();
    const d = codigos({ modelo: { ...modelo, plantas: modelo.plantas.map((p) => (p.id === "N0" ? { ...p, diafragma: "rigido" as const } : p)) }, armado });
    expect(d.find((x) => x.codigo === "cimentacion-calculo/corridas-fuera")?.ids).toEqual(["M"]);
  });

  it("una centradora sin sección o a un pilar sin zapata, y una combinada sin medidas", () => {
    const { modelo, armado } = MODELOS_ZT2["medianera-centradoras"]!();
    const M = armado.zapatasCorridas!.M!;
    const d = codigos({ modelo, armado: { zapatasCorridas: { M: { ...M, centradoras: { P1: {}, P2: M.centradoras!.P2! } } }, zapatas: { P1: armado.zapatas!.P1!, P3: armado.zapatas!.P3! } } });
    const m = d.find((x) => x.codigo === "cimentacion-calculo/centradoras-fuera")!.mensaje;
    expect(m).toContain("P1");
    expect(m).toContain("P2");
    const c = MODELOS_ZT2["medianera-combinada"]!();
    const e = codigos({ modelo: c.modelo, armado: { ...c.armado, zapatasCombinadas: { ZC1: { pilares: ["P2", "P3"] } } } });
    expect(e.find((x) => x.codigo === "cimentacion-calculo/combinadas-fuera")?.ids).toEqual(["ZC1"]);
  });

  it("la clave del cálculo cambia con las medidas de una corrida, no con su parrilla", () => {
    const { armado } = MODELOS_ZT2.medianera!();
    const clave = (x: object) => claveCimentacionCalculo({ ...armado, cimentacionEnCalculo: { balasto: 20000 }, zapatasCorridas: { M: { ...armado.zapatasCorridas!.M!, ...x } } });
    expect(clave({ vueloDerecha: 1.2 })).not.toBe(clave({}));
    expect(clave({ inferior: { transversal: { diametro: 20, separacion: 100 }, longitudinal: { diametro: 12, separacion: 200 } } })).toBe(clave({}));
  });
});
