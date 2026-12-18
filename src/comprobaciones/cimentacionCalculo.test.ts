/**
 * Fase ZT (`docs/fem3d/comprobaciones.md` §8.43): las zapatas aisladas y las vigas de cimentación en el
 * cálculo, sobre el terreno (Winkler).
 *
 * Oráculos:
 *  - la viga larga sobre terreno elástico con una carga puntual (Hetényi, 1946): w₀ = P·λ/(2·k·b) y
 *    M₀ = P/(4·λ), con λ = ⁴√(k·b/(4·E·I));
 *  - el equilibrio: lo que devuelven las zapatas (sus muelles) más lo de los muelles de las vigas es
 *    la carga;
 *  - la zapata centrada con una carga centrada: la resultante del terreno es la carga, en el eje del
 *    pilar, y su presión, N/(B·L) más su peso.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import type { ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { modeloCalculo, type ProyectoCimentacion } from "../agente/cimentacionCalculo.ts";
import { comprobarArmado } from "../agente/armaduraBase.ts";
import { conCimentacion } from "./enCalculo.ts";
import { modeloEscrito } from "../agente/modeloEscrito.ts";
import { sensatezModelo, sensatezPrevia } from "../agente/sensatez.ts";
import { resumen } from "../agente/consultas.ts";
import type { Proyecto } from "../agente/proyecto.ts";
import { comprobarZapatas } from "./zapatas.ts";
import { comprobarVigas } from "./vigas.ts";
import { comprobarLosas } from "./losas.ts";
import { cargaPilarZapata, demandasZapata, reaccionZapata } from "./demandas/zapatas.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

function calculado(f: ModeloFisico) {
  const c = compilar(f, { modificadores: {} });
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return { c, r, q: new Consultas(f, c, r.casos, { modificadores: {} }, r.modal) };
}

describe("una viga sobre el terreno (Viga.cimentacion)", () => {
  /** Viga de 40 m sobre el terreno, cada 0,25 m, con una carga de 100 kN en el centro; sujeta sólo en horizontal y en giro de eje vertical y de torsión. */
  const viga = (k: number, extra: Partial<ModeloFisico> = {}): ModeloFisico => {
    const puntos: Vec2[] = [];
    for (let i = 0; i <= 160; i++) puntos.push([i * 0.25, 0]);
    return {
      plantas: [{ id: "C", altura: null }],
      materiales: [{ id: "H", tipo: "hormigon", fck: 30 }],
      secciones: [{ id: "v", material: "H", forma: "rectangular", b: 0.5, h: 0.5 }],
      vigas: [{ id: "V", planta: "C", puntos, seccion: "v", cimentacion: { balasto: k } }],
      apoyos: [{ id: "A", planta: "C", x: 0, y: 0, coartados: [true, true, false, true, false, true] }],
      casos: [{ id: "Q" }],
      cargas: [{ tipo: "puntual", id: "F", caso: "Q", planta: "C", x: 20, y: 0, F: [0, 0, -100] }],
      ...extra,
    };
  };

  it("frente a Hetényi: el asiento y el momento bajo la carga a ≤ 2 %, y los muelles llevan la carga", () => {
    const k = 20000;
    const { c, r } = calculado(viga(k));
    const E = 22000 * Math.pow((30 + 8) / 10, 0.3) * 1000;
    const [b, I] = [0.5, 0.5 ** 4 / 12];
    const lambda = Math.pow((k * b) / (4 * E * I), 0.25);
    const w0 = (100 * lambda) / (2 * k * b);
    const M0 = 100 / (4 * lambda);
    const n = c.modelo.nudos.findIndex((x) => Math.abs(x.x - 20) < 1e-6);
    const w = -r.casos[0]!.u[6 * n + 2]!;
    expect(Math.abs(w / w0 - 1)).toBeLessThan(0.02);
    // El momento bajo la carga, de las fuerzas de extremo de las dos barras que llegan
    const t = c.mapeo.terrenoVigas!.V!;
    expect(t.longitudes.reduce((s, a) => s + a, 0)).toBeCloseTo(40, 9);
    let suma = 0;
    t.nudos.forEach((v, i) => (suma += -r.casos[0]!.u[6 * v + 2]! * k * b * t.longitudes[i]!));
    expect(suma).toBeCloseTo(100, 6);
    // M(0) = Σ de un lado de las fuerzas de los muelles por su brazo
    let M = 0;
    t.nudos.forEach((v, i) => {
      const x = c.modelo.nudos[v]!.x;
      if (x < 20 - 1e-9) M += -r.casos[0]!.u[6 * v + 2]! * k * b * t.longitudes[i]! * (20 - x);
    });
    expect(Math.abs(M / M0 - 1)).toBeLessThan(0.02);
    expect(c.hipotesis.some((h) => h.startsWith("Vigas sobre el terreno (ZT"))).toBe(true);
  });

  it("dentro de una losa de cimentación, la apoya la losa: los muelles de la viga, sólo fuera", () => {
    const f = viga(20000, {
      losas: [{ id: "L", planta: "C", contorno: [[-1, -1], [10, -1], [10, 1], [-1, 1]], espesor: 0.5, material: "H", cimentacion: { balasto: 20000 } }],
      apoyos: [],
    });
    const c = compilar(f, { modificadores: {} });
    expect(c.valido).toBe(true);
    if (!c.valido) return;
    const t = c.mapeo.terrenoVigas!.V!;
    expect(t.longitudes.reduce((s, a) => s + a, 0)).toBeCloseTo(30, 6);
    // Ningún nudo de dentro de la losa lleva muelle de la viga (el del borde, x = 10, sí: su lado de fuera)
    t.nudos.forEach((v) => expect(c.modelo.nudos[v]!.x).toBeGreaterThan(10 - 1e-6));
  });

  it("los datos que no valen, con su error", () => {
    const mal = (v: Record<string, unknown>, s?: Record<string, unknown>) => {
      const f = viga(20000) as unknown as { vigas: Record<string, unknown>[]; secciones: Record<string, unknown>[] };
      Object.assign(f.vigas[0]!, v);
      if (s) f.secciones[0] = { id: "v", material: "H", ...s };
      const c = compilar(f as unknown as ModeloFisico);
      return c.diagnosticos.filter((d) => d.severidad === "error").map((d) => d.mensaje).join(" | ");
    };
    expect(mal({ cimentacion: { balasto: -1 } })).toContain("balasto de la viga");
    expect(mal({ cimentacion: { balasto: 1000, kh: 3 } })).toContain("no es un campo de CimentacionViga");
    expect(mal({}, { forma: "circular", D: 0.5 })).toContain("sección rectangular");
  });
});

/** Dos pilares en una planta, con sus zapatas y una viga de cimentación: A de medianera (lindero −x), B centrada. */
function proyecto(o: { balasto?: number | null; viga?: boolean; cargaA?: number; sinOpcion?: boolean } = {}): ProyectoCimentacion & { modelo: ModeloFisico } {
  const par = { x: { diametro: 16, separacion: 200 }, y: { diametro: 16, separacion: 200 } };
  return {
    modelo: {
      plantas: [
        { id: "P1", altura: null },
        { id: "C", altura: 3 },
      ],
      materiales: [{ id: "HA-25", tipo: "hormigon", fck: 25 }],
      secciones: [
        { id: "p30", material: "HA-25", forma: "rectangular", b: 0.3, h: 0.3 },
        { id: "v30", material: "HA-25", forma: "rectangular", b: 0.3, h: 0.5 },
      ],
      pilares: [
        { id: "A", x: 0, y: 0, desde: "C", hasta: "P1", seccion: "p30" },
        { id: "B", x: 5, y: 0, desde: "C", hasta: "P1", seccion: "p30" },
      ],
      vigas: [{ id: "V1", planta: "P1", puntos: [[0, 0], [5, 0]], seccion: "v30" }],
      casos: [
        { id: "G", pesoPropio: true, accion: { tipo: "G" } },
        { id: "CM", accion: { tipo: "G" } },
        { id: "Q", accion: { tipo: "Q", psi: "uso-A" } },
      ],
      cargas: [
        { tipo: "puntual", id: "FA", caso: "CM", planta: "P1", x: 0, y: 0, F: [0, 0, -(o.cargaA ?? 400)] },
        { tipo: "puntual", id: "FB", caso: "CM", planta: "P1", x: 5, y: 0, F: [0, 0, -600] },
        { tipo: "puntual", id: "QA", caso: "Q", planta: "P1", x: 0, y: 0, F: [0, 0, -100] },
      ],
    },
    obra: { terreno: { tensionAdmisible: 300 } },
    armado: {
      ...(o.sinOpcion ? {} : { cimentacionEnCalculo: o.balasto === null ? {} : { balasto: o.balasto ?? 30000 } }),
      zapatas: {
        A: { B: 1.6, L: 1.6, h: 0.6, linderos: ["-x"], centradoras: ["B"], inferior: par },
        B: { B: 2.0, L: 2.0, h: 0.6, inferior: par },
      },
      ...(o.viga === false ? {} : { vigasCimentacion: { VC1: { de: "A", a: "B", b: 0.4, h: 0.6, armado: { inferior: { n: 3, diametro: 16 }, superior: { n: 4, diametro: 20 }, cercos: { diametro: 8, separacion: 150 } } } } }),
    },
  };
}

function consultas(p: ProyectoCimentacion) {
  const mc = modeloCalculo(p);
  const x = calculado(mc.modelo);
  return { ...x, mc, q: conCimentacion(x.q, mc.cimentacion) };
}

describe("el modelo del cálculo (modeloCalculo)", () => {
  it("sin la opción, el modelo es el mismo objeto (y su huella, la misma)", () => {
    const p = proyecto({ sinOpcion: true });
    const mc = modeloCalculo(p);
    expect(mc.modelo).toBe(p.modelo);
    expect(mc.cimentacion).toBeNull();
    expect(mc.diagnosticos).toEqual([]);
  });

  it("con la opción y sin balasto, no se aplica y se avisa: no hay valor por defecto", () => {
    const p = proyecto({ balasto: null });
    const mc = modeloCalculo(p);
    expect(mc.modelo).toBe(p.modelo);
    expect(mc.diagnosticos.map((d) => d.codigo)).toEqual(["cimentacion-calculo/sin-balasto"]);
    expect(comprobarArmado(p.armado, p.modelo)).toEqual([]);
  });

  it("un balasto que no vale es un error del armado", () => {
    const p = proyecto({ balasto: 10 });
    expect(comprobarArmado(p.armado, p.modelo).map((d) => d.codigo)).toEqual(["armado/cimentacion-calculo"]);
    expect(modeloCalculo(p).cimentacion).toBeNull();
    // Y su aviso, para las órdenes que no comprueban el armado (calcular, consultar, render)
    expect(modeloCalculo(p).diagnosticos.map((d) => d.codigo)).toEqual(["cimentacion-calculo/balasto-no-vale"]);
  });

  it("el empotramiento parcial de la base no se cuenta dos veces: con la zapata en el cálculo, se quita (y se avisa)", () => {
    const p = proyecto();
    p.modelo.pilares = p.modelo.pilares!.map((x) => (x.id === "A" ? { ...x, empotramiento: { base: 0.6, cabeza: 0.8 } } : x.id === "B" ? { ...x, empotramiento: { base: 0.5 } } : x));
    const mc = modeloCalculo(p);
    const [a, b] = ["A", "B"].map((id) => mc.modelo.pilares!.find((x) => x.id === id)!);
    expect(a!.empotramiento).toEqual({ cabeza: 0.8 });
    expect(b!.empotramiento).toBeUndefined();
    expect(mc.diagnosticos.find((d) => d.codigo === "cimentacion-calculo/empotramiento-base")?.ids).toEqual(["A", "B"]);
    // El del fichero, como estaba
    expect(p.modelo.pilares![0]!.empotramiento).toEqual({ base: 0.6, cabeza: 0.8 });
  });

  it("una viga de cimentación que pasa por otra zapata (tres pilares en fila) se queda fuera, con su aviso", () => {
    const p = proyecto();
    p.modelo.pilares = [...p.modelo.pilares!, { id: "D", x: 10, y: 0, desde: "C", hasta: "P1", seccion: "p30" }];
    p.armado!.zapatas!.D = { B: 1.5, L: 1.5, h: 0.6 };
    p.armado!.vigasCimentacion = { ...p.armado!.vigasCimentacion!, VC2: { de: "A", a: "D", b: 0.4, h: 0.6 }, VC3: { de: "B", a: "D", b: 0.4, h: 0.6 } };
    const mc = modeloCalculo(p);
    expect([...mc.cimentacion!.vigas.keys()].sort()).toEqual(["VC1", "VC3"]);
    const d = mc.diagnosticos.find((x) => x.codigo === "cimentacion-calculo/vigas-fuera");
    expect(d?.ids).toEqual(["VC2"]);
    expect(d?.mensaje).toContain("VC2 (por la de B)");
  });

  it("con balasto: cada zapata, una losa de cimentación con sus linderos y sin peso; su pilar, sin base; la viga, entre los ejes, partida entre las caras", () => {
    const mc = modeloCalculo(proyecto());
    const m = mc.modelo;
    const za = m.losas!.find((l) => l.id === "Z-A")!;
    expect(za.cimentacion).toEqual({ balasto: 30000 });
    expect(za.pp).toBe(0);
    expect(za.espesor).toBe(0.6);
    // Lindero −x: la cara −x del pilar (x = −0,15) es el borde de la zapata
    expect(Math.min(...za.contorno.map((v) => v[0]))).toBeCloseTo(-0.15, 12);
    expect(Math.max(...za.contorno.map((v) => v[0]))).toBeCloseTo(1.45, 12);
    expect(m.pilares!.find((x) => x.id === "A")!.base).toBeUndefined();
    const v = m.vigas!.find((x) => x.id === "C-VC1")!;
    expect(v.cimentacion).toEqual({ balasto: 30000 });
    expect(v.puntos[0]).toEqual([0, 0]);
    expect(v.puntos[v.puntos.length - 1]).toEqual([5, 0]);
    // Los intermedios, entre las caras (1,45 y 4,00), a como mucho 0,5 m
    const xs = v.puntos.slice(1, -1).map((q) => q[0]);
    expect(xs[0]).toBeCloseTo(1.45, 12);
    expect(xs[xs.length - 1]).toBeCloseTo(4, 12);
    for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeLessThanOrEqual(0.5 + 1e-12);
    expect([...mc.cimentacion!.zapatas]).toEqual([["A", "Z-A"], ["B", "Z-B"]]);
    expect([...mc.cimentacion!.vigas]).toEqual([["VC1", "C-VC1"]]);
    // El modelo del fichero no cambia
    expect(proyecto().modelo.losas).toBeUndefined();
  });

  it("lo que sigue sin asentar (una zapata que no entra, un apoyo), con su aviso", () => {
    const p = proyecto();
    p.armado!.zapatas!.B = { linderos: [] };
    const mc = modeloCalculo(p);
    expect(mc.cimentacion).not.toBeNull();
    const d = mc.diagnosticos.find((x) => x.codigo === "cimentacion-calculo/apoyos-rigidos");
    expect(d?.ids).toEqual(["B"]);
    expect(modeloCalculo(proyecto()).diagnosticos.some((x) => x.codigo === "cimentacion-calculo/apoyos-rigidos")).toBe(false);
  });

  it("lo que se toca se queda fuera: dos zapatas a menos de ε_snap, una zapata y otra pieza de su planta, y una zapata escalonada", () => {
    const fuera = (p: ReturnType<typeof proyecto>) => {
      const mc = modeloCalculo(p);
      const d = mc.diagnosticos.find((x) => x.codigo === "cimentacion-calculo/zapatas-fuera");
      return { ids: [...(d?.ids ?? [])].sort(), mensaje: d?.mensaje ?? "", losas: (mc.modelo.losas ?? []).map((l) => l.id) };
    };
    // La de A va de x = −0,15 a 1,45; la de B, centrada en x = 5: con 7,1 de ancho se tocan (sin pisarse), y con 7,04 quedan a 3 cm
    for (const B of [7.1, 7.04]) {
      const p = proyecto();
      p.armado!.zapatas!.B = { ...p.armado!.zapatas!.B!, B };
      const f = fuera(p);
      expect(f.ids).toEqual(["A", "B"]);
      expect(f.mensaje).toContain("se pisan o se tocan con otra, a menos de 5 cm");
    }
    // Con 6,9 quedan a 10 cm: las dos entran
    const lejos = proyecto();
    lejos.armado!.zapatas!.B = { ...lejos.armado!.zapatas!.B!, B: 6.9 };
    expect(fuera(lejos).losas).toEqual(["Z-A", "Z-B"]);
    // Un muro que arranca en su planta junto a la zapata de B (x = 6): su cara a menos de ε_snap; y otro pilar dentro
    const conMuro = proyecto();
    conMuro.modelo.muros = [{ id: "M1", puntos: [[6.1, -2], [6.1, 2]], desde: "C", hasta: "P1", espesor: 0.3, material: "HA-25" } as never];
    expect(fuera(conMuro)).toMatchObject({ ids: ["B"], losas: ["Z-A"] });
    expect(fuera(conMuro).mensaje).toContain("B (M1)");
    const conPilar = proyecto();
    conPilar.modelo.pilares = [...conPilar.modelo.pilares!, { id: "K", x: 5.5, y: 0.5, desde: "C", hasta: "P1", seccion: "p30" }];
    expect(fuera(conPilar)).toMatchObject({ ids: ["B"], losas: ["Z-A"] });
    expect(fuera(conPilar).mensaje).toContain("B (K)");
    // Una zapata escalonada: un pilar que nace en P1, una planta de forjados (con diafragma rígido)
    const escalonada = proyecto();
    escalonada.modelo.plantas = [{ id: "P2", altura: null }, { id: "P1", altura: 3 }, { id: "C", altura: 3 }];
    escalonada.modelo.pilares = [...escalonada.modelo.pilares!, { id: "E", x: 10, y: 0, desde: "P1", hasta: "P2", seccion: "p30" }];
    escalonada.armado!.zapatas!.E = { B: 1.5, L: 1.5, h: 0.5 };
    expect(fuera(escalonada)).toMatchObject({ ids: ["E"], losas: ["Z-A", "Z-B"] });
    expect(fuera(escalonada).mensaje).toContain("zapata escalonada");
  });

  it("lo que no se mete, con su aviso", () => {
    const p = proyecto();
    p.armado!.zapatas!.B = { linderos: [] };
    p.modelo = { ...p.modelo, pilares: p.modelo.pilares!.map((x) => (x.id === "A" ? { ...x, base: "articulado" as const } : x)) };
    const mc = modeloCalculo(p);
    expect(mc.cimentacion).toBeNull();
    const c = mc.diagnosticos.map((d) => d.codigo);
    expect(c).toContain("cimentacion-calculo/zapatas-fuera");
    expect(c).toContain("cimentacion-calculo/vigas-fuera");
    expect(c).toContain("cimentacion-calculo/nada");
  });
});

describe("las zapatas y la viga en el cálculo", () => {
  it("el equilibrio: lo que devuelven las zapatas más los muelles de la viga es la carga", () => {
    const { q, c, r } = consultas(proyecto());
    const peso = 0.4 * 0.6 * 25 * 5 + 0.3 * 0.3 * 25 * 3 * 2 + 0.3 * 0.5 * 25 * 5;
    // El caso G (peso propio): lo de los pilares y las vigas (las zapatas van sin peso)
    for (const [k, total] of [[0, -1], [1, 1000], [2, 100]] as const) {
      let suma = 0;
      for (const id of ["A", "B"]) {
        const x = reaccionZapata(q, id, `Z-${id}`);
        expect(x.valido).toBe(true);
        if (x.valido) suma += x.valor.resultante[6 * k + 2]!;
      }
      const t = c.mapeo.terrenoVigas!["C-VC1"]!;
      t.nudos.forEach((v, i) => (suma += -r.casos[k]!.u[6 * v + 2]! * t.balasto * t.b * t.longitudes[i]!));
      if (total > 0) expect(suma).toBeCloseTo(total, 6);
      else expect(suma).toBeGreaterThan(peso * 0.9);
    }
  });

  it("sin viga, las dos zapatas devuelven toda la carga; y la presión media de la zapata rígida es la de los muelles", () => {
    const p = proyecto({ viga: false });
    const { q } = consultas(p);
    const [a, b] = [demandasZapata(q, "A"), demandasZapata(q, "B")];
    expect(a.valido && b.valido).toBe(true);
    if (!a.valido || !b.valido) return;
    expect(b.valor.losa).toBe("Z-B");
    // Cada zapata, con su pilar (no con los de las demás zapatas de la planta)
    for (const id of ["A", "B"]) {
      const t = q.terreno(`Z-${id}`);
      expect(t.valido && t.valor.pilares.map((x) => x.id)).toEqual([id]);
    }
    // Caso CM: 1000 kN entre las dos (la viga de arriba reparte algo: no 400 y 600 exactos)
    expect(a.valor.porCaso!(0)[6 + 2]! + b.valor.porCaso!(0)[6 + 2]!).toBeCloseTo(1000, 6);
    // En la centrada, sin momento según y (todo está en el plano xz)
    expect(Math.abs(b.valor.porCaso!(0)[6 + 3]!)).toBeLessThan(0.5);
    const rz = comprobarZapatas(q, p.armado!.zapatas, p.obra, { ids: ["B"] });
    expect(rz.valido).toBe(true);
    if (!rz.valido) return;
    const z = rz.valor.zapatas[0]!;
    expect(z.terreno?.losa).toBe("Z-B");
    // La presión media de la zapata rígida (trapecial: la semisuma de la máxima y la mínima) y la de los muelles,
    // la misma en la misma combinación: (N + peso)/A. (qb es la del área equivalente: con la excentricidad, mayor)
    expect(z.presion!.distribucion).toBe("trapezoidal");
    expect(z.terreno!.comb).toBe(z.presion!.comb);
    expect(z.terreno!.media).toBeCloseTo((z.presion!.sigmaMax + z.presion!.sigmaMin) / 2, 6);
    expect(z.presion!.qb).toBeGreaterThan(z.terreno!.media);
  });

  it("el armado de la zapata, también con el axil entero del pilar: sin viga es lo que devuelve el terreno; con ella, lo que se lleva la viga no se descuenta", () => {
    // Sin viga, la carga del pilar en su base es lo que devuelve el terreno (la losa va sin peso): las seis componentes
    for (const giro of [0, 30]) {
      const p = proyecto({ viga: false });
      p.modelo.pilares = p.modelo.pilares!.map((x) => ({ ...x, giro }));
      const { q, mc } = consultas(p);
      for (const id of ["A", "B"]) {
        const z = reaccionZapata(q, id, `Z-${id}`);
        const k = z.valido ? cargaPilarZapata(q, mc.modelo.pilares!.find((x) => x.id === id)!) : z;
        expect(z.valido && k.valido).toBe(true);
        // En los tres casos de carga (en los demás, la inercia de la masa del pilar en su pie va a la zapata, no por el pilar)
        if (z.valido && k.valido) for (let i = 0; i < 18; i++) expect([giro, id, i, Math.abs(k.valor[i]! - z.valor.resultante[i]!) < 1e-6 ? 0 : k.valor[i]! - z.valor.resultante[i]!]).toEqual([giro, id, i, 0]);
      }
    }
    // Con viga, B devuelve al terreno menos de lo que le da su pilar (caso CM): lo geotécnico, con lo del terreno;
    // el armado, con eso y con el axil entero del pilar
    const { q, mc } = consultas(proyecto());
    const z = reaccionZapata(q, "B", "Z-B");
    const d = demandasZapata(q, "B");
    expect(z.valido && d.valido).toBe(true);
    if (!z.valido || !d.valido) return;
    const k = cargaPilarZapata(q, mc.modelo.pilares!.find((x) => x.id === "B")!);
    expect(k.valido).toBe(true);
    if (!k.valido) return;
    const [terreno, pilar] = [z.valor.resultante[6 + 2]!, k.valor[6 + 2]!];
    expect(pilar - terreno).toBeGreaterThan(20);
    const c = d.valor.cargas(0.6);
    const max = (l: { N: number }[]) => Math.max(...l.map((x) => x.N));
    expect(c.elu.length).toBe(2 * d.valor.combinaciones.elu);
    expect(c.geo.length).toBe(d.valor.combinaciones.geo);
    // La ELU que más carga, la del axil del pilar: más que la del terreno en lo que se lleva la viga (con γ ≥ 1,35;
    // menos lo que el peso propio de la viga dentro de la zapata le da al terreno)
    const [conPilar, conTerreno] = [max(c.elu.slice(d.valor.combinaciones.elu)), max(c.elu.slice(0, d.valor.combinaciones.elu))];
    expect(conPilar - conTerreno).toBeGreaterThan(pilar - terreno);
  });

  it("la viga centra la medianera: su excentricidad baja mucho frente a la misma zapata sin viga", () => {
    const e = (viga: boolean) => {
      const { q } = consultas(proyecto({ viga }));
      const d = demandasZapata(q, "A");
      if (!d.valido) throw new Error();
      const R = d.valor.porCaso!(0);
      // Caso CM: el momento de la carga respecto al eje del pilar (en la cara inferior) entre la carga: lo que
      // la resultante del terreno se aparta del pilar
      return R[6 + 4]! / R[6 + 2]!;
    };
    const [con, sin] = [e(true), e(false)];
    // El centro de la zapata está a 0,65 m del eje del pilar (lindero −x, B = 1,6). Con la viga, que no la deja
    // girar, la presión es casi uniforme y su resultante cae cerca del centro; sin ella, la zapata gira y la
    // resultante se va hacia el pilar
    expect(Math.abs(con - 0.65)).toBeLessThan(0.1);
    expect(sin).toBeLessThan(0.4);
  });

  it("la comprobación: las zapatas, con el terreno del cálculo; la viga, con sus esfuerzos del modelo; y ni la losa ni la viga generadas se comprueban como tales", () => {
    const p = proyecto();
    const { q } = consultas(p);
    const rz = comprobarZapatas(q, p.armado!.zapatas, p.obra, { vigas: p.armado!.vigasCimentacion! });
    expect(rz.valido).toBe(true);
    if (!rz.valido) return;
    expect(rz.valor.zapatas.map((z) => z.terreno?.losa)).toEqual(["Z-A", "Z-B"]);
    // La medianera conserva sus centradoras en el proyecto (no se resuelven: van en el modelo)
    expect(rz.valor.zapatas[0]!.zapata?.centradoras).toEqual(["B"]);
    expect(rz.valor.zapatas[0]!.centradoras).toEqual([]);
    const v = rz.valor.vigas![0]!;
    expect(v.id).toBe("VC1");
    expect(v.pendientes).toEqual([]);
    expect(v.aprovechamiento).toBeGreaterThan(0);
    expect(rz.diagnosticos.map((d) => d.codigo)).toContain("comprobacion/vigas-cimentacion-calculo");
    const rv = comprobarVigas(q, undefined, undefined);
    expect(rv.valido && rv.valor.vigas.map((x) => x.viga)).toEqual(["V1"]);
    const rl = comprobarLosas(q, undefined, undefined);
    expect(rl.valido && rl.valor.losas.length).toBe(0);
  });

  it("la sensatez de los datos es la del modelo escrito: ni las zapatas «sin peso» ni la planta de la cimentación como forjado", () => {
    const p = proyecto();
    const { mc, c } = consultas(p);
    expect(modeloEscrito(mc.modelo)).toBe(p.modelo);
    const ids = (cs: { avisos: { ids?: string[] }[] }[]) => cs.flatMap((x) => x.avisos).flatMap((d) => d.ids ?? []);
    const previa = sensatezPrevia(mc.modelo);
    expect(ids(previa).filter((id) => id.startsWith("Z-") || id.startsWith("C-"))).toEqual([]);
    // Igual que sin la cimentación en el cálculo
    expect(previa.flatMap((x) => x.avisos)).toEqual(sensatezPrevia(p.modelo).flatMap((x) => x.avisos));
    const res = resumen({ ...p, modelo: mc.modelo } as Proyecto, c);
    if (!res.valido) throw new Error("sin resumen");
    const sm = sensatezModelo(mc.modelo, undefined, res.valor, "pendiente");
    expect(ids(sm.comprobaciones).filter((id) => id.startsWith("Z-") || id.startsWith("C-"))).toEqual([]);
    expect(sm.comprobaciones.flatMap((x) => x.avisos).filter((d) => d.codigo === "sensatez/carga-planta" && d.ids?.includes("C"))).toEqual([]);
  });
});
