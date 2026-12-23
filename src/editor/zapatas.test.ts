/**
 * CO5 en el editor (`zapatas.ts`, `dibujo/zapata.ts`, la vista «modelo»): las zapatas que se ponen en
 * Modelo son las que comprueba Comprobación.
 *
 * - La geometría que el editor saca del modelo (eje del tramo más bajo con el punto fijo, giro y lados)
 *   es la de las demandas de las comprobaciones, así que el contorno dibujado es el comprobado.
 * - El clic decide los linderos: la cara del pilar más cercana (medianera), las dos del cuadrante
 *   (esquina); girado el pilar, los mismos linderos en sus ejes.
 * - La herramienta pone `armado.zapatas` en un paso, no repite una zapata, explica lo que no admite
 *   (un pilar apeado, una planta donde no arranca ninguno) y con una ventana pone las centradas.
 * - La planta dibuja cada zapata con su id de selección, bajo su pilar, y sólo en la planta de su base.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { edificioZapatas, pilarAislado } from "../../validacion/co/modelosZapatas.ts";
import { comprobarArmado } from "../agente/armaduraBase.ts";
import { vistaModelo } from "../agente/render/modelo.ts";
import { vistaAlzado } from "../agente/render/alzado.ts";
import { piezasZapatas, volumen } from "../visor/solido.ts";
import { cotasPlantas } from "../compilador/cotas.ts";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import type { ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { contornoZapata } from "../comprobaciones/zapatas.ts";
import { demandasZapata } from "../comprobaciones/demandas/zapatas.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { indiceEnganches } from "./dibujo/enganches.ts";
import { ESTADO_INICIAL, type ContextoHerramienta } from "./dibujo/herramientas.ts";
import { pasoZapata } from "./dibujo/zapata.ts";
import { aplicar } from "./operaciones.ts";
import { VERSION_ESQUEMA, type Proyecto } from "../agente/proyecto.ts";
import { candidatosCentradora, comunZapatas, contornoDibujo, geometriaZapata, idZapata, leerIdZapata, linderosDeClic, linderosDeTipo, nombreLindero, operacionZapatas, pilarCimentado, VARIOS, zapataCambiada, zapatasCambiadas } from "./zapatas.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

function consultas(f: ModeloFisico): Consultas {
  const c = compilar(f);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return new Consultas(f, c, r.casos, {}, r.modal);
}

const cerca = (a: readonly number[], b: readonly number[]) => a.every((x, i) => Math.abs(x - b[i]!) < 1e-12);

describe("la geometría del editor es la de las comprobaciones", () => {
  for (const giro of [0, 90, 30]) {
    it(`edificio girado ${giro}°: eje, giro, lados y contorno`, () => {
      const f = edificioZapatas({ giro, sinImperfeccion: true });
      const q = consultas(f);
      for (const p of f.pilares ?? []) {
        const g = geometriaZapata(f, p.id)!;
        const d = demandasZapata(q, p.id);
        expect(d.valido).toBe(true);
        if (!d.valido) continue;
        const D = d.valor;
        expect(g.planta).toBe(D.planta);
        expect(cerca(g.punto, [D.punto[0], D.punto[1]])).toBe(true);
        expect(g.giro).toBe(D.giro);
        expect([g.cx, g.cy, g.circular]).toEqual([D.cx, D.cy, D.circular]);
        for (const linderos of [[], ["+x"], ["-y"], ["+x", "-y"]] as const) {
          const z = { B: 2.2, L: 1.6, h: 0.6, linderos: [...linderos] };
          const a = contornoDibujo(g, z);
          expect(a.provisional).toBe(false);
          contornoZapata(D, z).forEach((v, i) => expect(cerca(a.contorno[i]!, v)).toBe(true));
        }
      }
    });
  }
  it("con el punto fijo en una esquina: el eje del tramo, no el punto dibujado", () => {
    const a = pilarAislado({ b: 0.3, h: 0.5 });
    const f: ModeloFisico = { ...a, pilares: [{ ...a.pilares![0]!, fijo: "esquina-superior-derecha" }] };
    const q = consultas(f);
    const d = demandasZapata(q, "P1");
    if (!d.valido) throw new Error("sin demandas");
    const g = geometriaZapata(f, "P1")!;
    expect(cerca(g.punto, [d.valor.punto[0], d.valor.punto[1]])).toBe(true);
    expect(cerca(g.punto, [0, 0])).toBe(false);
  });
});

describe("los linderos de un clic", () => {
  const g = { pilar: "P1", planta: "CIM", punto: [0, 0] as Vec2, giro: 0, cx: 0.4, cy: 0.3, circular: false };
  it("medianera: la cara más cercana, relativa a su lado", () => {
    expect(linderosDeClic(g, [0.25, 0.05], "medianera")).toEqual(["+x"]);
    expect(linderosDeClic(g, [-0.25, 0.05], "medianera")).toEqual(["-x"]);
    expect(linderosDeClic(g, [0.05, -0.2], "medianera")).toEqual(["-y"]);
  });
  it("esquina: las dos del cuadrante; centrada: ninguna", () => {
    expect(linderosDeClic(g, [-0.3, 0.3], "esquina")).toEqual(["-x", "+y"]);
    expect(linderosDeClic(g, [0.3, 0.3], "centrada")).toEqual([]);
  });
  it("girado 90°: el mismo clic en planta es otro lindero en los ejes del pilar, y se nombra por donde mira", () => {
    const h = { ...g, giro: 90 };
    // +X de la planta es −y del pilar girado 90°
    expect(linderosDeClic(h, [0.3, 0], "medianera")).toEqual(["-y"]);
    expect(nombreLindero(h, "-y")).toBe("derecha");
    expect(nombreLindero(g, "+y")).toBe("arriba");
  });
  it("la cara del lindero queda en el borde de la zapata", () => {
    const z = { B: 2, L: 2, h: 0.5, linderos: ["+x" as const] };
    const c = contornoDibujo(g, z).contorno;
    expect(Math.max(...c.map((p) => p[0]))).toBeCloseTo(g.cx / 2, 12);
  });
});

describe("la herramienta Zapata", () => {
  const proyecto = (f: ModeloFisico): Proyecto => ({ esquema: VERSION_ESQUEMA, modelo: f });
  const ctx = (f: ModeloFisico, planta: string, tipo?: "centrada" | "medianera" | "esquina", armado?: Proyecto["armado"]): ContextoHerramienta => ({
    modelo: f,
    planta,
    indice: indiceEnganches(f, planta),
    plantillas: { pilar: {}, viga: {}, zapata: { ...(tipo ? { tipo } : {}) } },
    ...(armado ? { armado } : {}),
  });
  const f = edificioZapatas({ sinImperfeccion: true });
  const base = f.pilares![0]!.desde;
  const p0 = f.pilares![0]!;

  it("un clic en un pilar pone su zapata en armado.zapatas, que valida", () => {
    const r = pasoZapata(ESTADO_INICIAL, { tipo: "punto", p: [p0.x, p0.y], cursor: [p0.x + 0.15, p0.y], radio: 0.05 }, ctx(f, base, "medianera"));
    expect(r.error).toBeUndefined();
    const op = r.hecho!.operacion;
    expect(op).toEqual({ op: "armado", armado: { zapatas: { [p0.id]: { linderos: ["+x"] } } } });
    const a = aplicar(proyecto(f), op);
    expect(a.ok).toBe(true);
    if (a.ok) expect(comprobarArmado(a.proyecto.armado, f)).toEqual([]);
  });
  it("no repite una zapata ni la pone donde no arranca ningún pilar", () => {
    const armado = { zapatas: { [p0.id]: {} } };
    expect(pasoZapata(ESTADO_INICIAL, { tipo: "punto", p: [p0.x, p0.y], radio: 0.05 }, ctx(f, base, undefined, armado)).error).toMatch(/ya tiene zapata/);
    const arriba = f.plantas[0]!.id;
    expect(pasoZapata(ESTADO_INICIAL, { tipo: "punto", p: [p0.x, p0.y], radio: 0.05 }, ctx(f, arriba)).error).toMatch(/no arranca ningún pilar/);
  });
  it("un pilar apeado no lleva zapata", () => {
    const g = { ...f, pilares: f.pilares!.map((p, i) => (i === 0 ? { ...p, base: "ninguno" as const } : p)) };
    expect(pilarCimentado(g, g.pilares[0]!)).toBe(false);
    expect(pasoZapata(ESTADO_INICIAL, { tipo: "punto", p: [p0.x, p0.y], radio: 0.05 }, ctx(g, base)).error).toMatch(/ninguno/);
  });
  it("una ventana pone una centrada en cada pilar sin zapata; con medianera, pide de una en una", () => {
    const armado = { zapatas: { [p0.id]: { B: 2, L: 2, h: 0.5 } } };
    const caja = [-1e3, -1e3, 1e3, 1e3] as const;
    const r = pasoZapata(ESTADO_INICIAL, { tipo: "ventana", caja }, ctx(f, base, undefined, armado));
    const op = r.hecho!.operacion as { op: "armado"; armado: { zapatas: Record<string, object> } };
    expect(Object.keys(op.armado.zapatas).sort()).toEqual((f.pilares ?? []).map((p) => p.id).sort());
    expect(op.armado.zapatas[p0.id]).toEqual(armado.zapatas[p0.id]);
    expect(pasoZapata(ESTADO_INICIAL, { tipo: "ventana", caja }, ctx(f, base, "esquina")).error).toMatch(/de una en una/);
  });
});

describe("cambiar y quitar", () => {
  it("las centradoras que sobran al quitar un lindero se van; las medidas van juntas", () => {
    const r = zapataCambiada({ linderos: ["+x"], centradoras: ["P5"] }, { linderos: [] });
    expect(r).toEqual({ ok: true, zapata: {} });
    expect(zapataCambiada({}, { B: 2 }).ok).toBe(false);
  });
  it("varias a la vez: lo común, «varios» donde no lo es, y el mismo cambio en todas", () => {
    const zs = { P1: { B: 2, L: 2, h: 0.6, material: "HA-30" }, P2: { linderos: ["-x" as const], B: 1.8, L: 2, h: 0.6, centradoras: ["P1"] }, P3: { linderos: ["-x" as const] } };
    const c = comunZapatas(Object.values(zs));
    expect(c.tipo).toBe(VARIOS);
    expect(c.B).toBe(VARIOS);
    expect(c.h).toBe(VARIOS);
    expect(comunZapatas([zs.P1, zs.P2]).h).toBe(0.6);
    expect(comunZapatas([zs.P2, zs.P3]).linderos).toEqual(["-x"]);
    expect(comunZapatas([zs.P2, zs.P3]).tipo).toBe("medianera");
    // El canto a todas: P3, sin medidas, no puede llevar sólo el canto (las tres van juntas)
    expect(zapatasCambiadas(zs, { h: 0.8 }).ok).toBe(false);
    const r = zapatasCambiadas({ P1: zs.P1, P2: zs.P2 }, { h: 0.8, tierras: 0.5 });
    expect(r.ok && r.zapatas).toEqual({ P1: { ...zs.P1, h: 0.8, tierras: 0.5, fijas: ["h"] }, P2: { ...zs.P2, h: 0.8, tierras: 0.5, fijas: ["h"] } });
    // Pasar a centradas: fuera linderos y centradoras; a esquina, conserva el lindero que tenía
    const cen = zapatasCambiadas(zs, (z) => ({ linderos: linderosDeTipo(z, "centrada") }));
    expect(cen.ok && Object.values(cen.zapatas).every((z) => !z.linderos && !z.centradoras)).toBe(true);
    expect(linderosDeTipo(zs.P2, "esquina")).toEqual(["-x", "+y"]);
    expect(linderosDeTipo({ linderos: ["+y"] }, "esquina")).toEqual(["+x", "+y"]);
    expect(linderosDeTipo(zs.P1, "medianera")).toEqual(["+x"]);
    // En un lote, la operación de todas valida como una
    const p: Proyecto = { esquema: VERSION_ESQUEMA, modelo: edificioZapatas({ sinImperfeccion: true }) };
    const ids = p.modelo.pilares!.slice(0, 2).map((x) => x.id);
    const base = Object.fromEntries(ids.map((id) => [id, { B: 2, L: 2, h: 0.5 }]));
    const a = aplicar(p, operacionZapatas(undefined, base));
    expect(a.ok).toBe(true);
    const n = zapatasCambiadas(base, { h: 0.7 });
    const b = aplicar(a.ok ? a.proyecto : p, operacionZapatas(a.ok ? a.proyecto.armado : undefined, n.ok ? n.zapatas : {}));
    expect(b.ok && ids.every((id) => b.proyecto.armado!.zapatas![id]!.h === 0.7)).toBe(true);
  });
  it("quitar la última zapata deja el armado sin el bloque", () => {
    expect(operacionZapatas({ zapatas: { P1: {} } }, { P1: null })).toEqual({ op: "armado", armado: null });
    expect(operacionZapatas({ pilares: {}, zapatas: { P1: {} } }, { P1: null })).toEqual({ op: "armado", armado: { pilares: {} } });
  });
  it("las centradoras van a pilares de la misma planta, del más cercano al más lejano", () => {
    const f = edificioZapatas({ sinImperfeccion: true });
    const c = candidatosCentradora(f, f.pilares![0]!.id);
    expect(c.length).toBe((f.pilares ?? []).length - 1);
    for (let i = 1; i < c.length; i++) expect(c[i]!.distancia).toBeGreaterThanOrEqual(c[i - 1]!.distancia);
  });
});

describe("la planta del modelo", () => {
  it("dibuja cada zapata con su id, bajo los pilares y sólo en la planta de su base", () => {
    const f = edificioZapatas({ sinImperfeccion: true });
    const [a, b] = [f.pilares![0]!.id, f.pilares![1]!.id];
    const zapatas = { [a]: { B: 2, L: 2, h: 0.5 }, [b]: { linderos: ["-x" as const], centradoras: [a] } };
    const base = f.pilares![0]!.desde;
    const e = vistaModelo(f, base, { huella: "0".repeat(16) }, { zapatas });
    const objs = e.primitivas.filter((p) => p.tipo !== "texto" && "objeto" in p && p.objeto?.endsWith("/Z"));
    expect(new Set(objs.map((p) => ("objeto" in p ? p.objeto : "")))).toEqual(new Set([idZapata(a), idZapata(b)]));
    expect(objs.some((p) => p.tipo === "poligono" && p.estilo === "zapata-provisional")).toBe(true);
    expect(objs.some((p) => p.tipo === "linea" && p.estilo === "centradora")).toBe(true);
    // Debajo de los pilares
    const i = e.primitivas.findIndex((p) => p.tipo === "poligono" && p.objeto === idZapata(a));
    const j = e.primitivas.findIndex((p) => p.tipo === "poligono" && p.objeto === a);
    expect(i).toBeLessThan(j);
    expect(vistaModelo(f, f.plantas[0]!.id, { huella: "0".repeat(16) }, { zapatas }).primitivas.some((p) => "objeto" in p && p.objeto?.endsWith("/Z"))).toBe(false);
    // Sin zapatas, la misma escena que antes
    expect(JSON.stringify(vistaModelo(f, base, { huella: "0".repeat(16) }))).toBe(JSON.stringify(vistaModelo(f, base, { huella: "0".repeat(16) }, {})));
    expect(leerIdZapata(f, { zapatas }, idZapata(a))).toBe(a);
    expect(leerIdZapata(f, { zapatas }, `${f.pilares![2]!.id}/Z`)).toBeNull();
  });
});

describe("el 3D", () => {
  it("cada zapata, un prisma cerrado de B·L·h bajo la base de su pilar, con su id de selección", () => {
    const f = edificioZapatas({ sinImperfeccion: true, giro: 30 });
    const [a, b] = [f.pilares![0]!.id, f.pilares![1]!.id];
    const ps = piezasZapatas(f, { [a]: { B: 2.2, L: 1.6, h: 0.6, linderos: ["+x"] }, [b]: {} });
    expect(ps.map((p) => p.id)).toEqual([idZapata(a), idZapata(b)]);
    expect(ps.every((p) => p.tipo === "zapata")).toBe(true);
    expect(volumen(ps[0]!.caras)).toBeCloseTo(2.2 * 1.6 * 0.6, 9);
    // Cerrada: el volumen no depende del origen
    expect(volumen(ps[0]!.caras, [5, -3, 2])).toBeCloseTo(volumen(ps[0]!.caras), 9);
    const k = f.plantas.findIndex((x) => x.id === f.pilares![0]!.desde);
    const z1 = cotasPlantas(f.plantas)[k]!;
    const zs = ps[0]!.caras.flatMap((c) => c.p.map((v) => v[2]));
    expect(Math.max(...zs)).toBeCloseTo(z1, 12);
    expect(Math.min(...zs)).toBeCloseTo(z1 - 0.6, 12);
  });
});

describe("el alzado", () => {
  it("la zapata del pilar del plano, de su canto bajo la base y del ancho que se ve; sin zapatas, como antes", () => {
    const f = edificioZapatas({ sinImperfeccion: true });
    const p = f.pilares![0]!;
    const plano = { desde: [p.x - 20, p.y] as Vec2, hasta: [p.x + 20, p.y] as Vec2 };
    const d = { huella: "0".repeat(16) };
    const e = vistaAlzado(f, plano, d, { zapatas: { [p.id]: { B: 2.4, L: 1.6, h: 0.7 } } });
    const z = e.primitivas.find((x) => x.tipo === "poligono" && x.objeto === idZapata(p.id));
    expect(z && z.tipo === "poligono").toBe(true);
    if (z?.tipo !== "poligono") return;
    const us = z.anillos[0]!.map((q) => q[0]);
    const zs = z.anillos[0]!.map((q) => q[1]);
    expect(Math.max(...us) - Math.min(...us)).toBeCloseTo(2.4, 12);
    expect(Math.max(...zs) - Math.min(...zs)).toBeCloseTo(0.7, 12);
    expect(JSON.stringify(vistaAlzado(f, plano, d))).toBe(JSON.stringify(vistaAlzado(f, plano, d, {})));
  });
});
