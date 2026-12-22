/**
 * Fase PA (`docs/fem3d/comprobaciones.md` §8.51): el punzonamiento de una losa junto a un pilar de acero,
 * por su placa.
 *
 *  - la placa y su punzonamiento, frente a un oráculo aparte (`validacion/co/oraculo_placa.py`);
 *  - nada sale «cumple» sin placa, con una que no vale o con una cruceta que hace falta;
 *  - lo propuesto cumple y, con un puesto menos, no; el giro; los datos del proyecto; un modelo calculado.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { seccionCatalogo } from "../../validacion/ae/modelos.ts";
import { losaBordes } from "../../validacion/co/modelosPunzonamiento.ts";
import { comprobarArmado, limpiarArmado, seguirPilares } from "../agente/armaduraBase.ts";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import type { ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { ejesArmado } from "../compilador/franjas.ts";
import { armadoDeBorrador, borradorArmado, gruposArmado, ponerArmado } from "../editor/armadoBarras.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import type { ArmadoForjado, ArmaduraPunzonamiento, PlacaPunzonamiento } from "./armado.ts";
import { proponerPunzonamiento } from "./armar/punzonamiento.ts";
import { armadoPunzonamiento, comprobarPunzonamiento } from "./comprobar/punzonamiento.ts";
import { areaCargada, type DemandaPunzonamiento } from "./demandas/punzonamiento.ts";
import { armadoPropuestoLosas, comprobarLosas } from "./losas.ts";
import { ESPESORES_PLACA, perfilPlaca, vueloPlaca } from "./placas.ts";
import { armadoPropuestoPunzonamiento, comprobarPunzonamientos, placasPropuestas } from "./punzonamiento.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const cerca = (a: number, b: number, tol: number, que: string) => expect(Math.abs(a - b) / Math.max(1e-12, Math.abs(b)), `${que}: ${a} frente a ${b}`).toBeLessThanOrEqual(tol);
const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const malla = { diametro: 12, separacion: 150 };
const LOSA: ArmadoForjado = { base: { "x-inf": malla, "x-sup": malla, "y-inf": malla, "y-sup": malla } };

type Combo = { Fz: number; Mx?: number; My?: number; aFz?: number; aMx?: number; aMy?: number };

function demanda(o: { perfil?: string; grado?: string; combos: Combo[]; h?: number; fck?: number; borde?: number; giro?: number; tramo?: "inferior" | "superior"; contorno?: Vec2[]; abacos?: Vec2[][] }): DemandaPunzonamiento {
  const s = seccionCatalogo(o.perfil ?? "HEB200", o.grado ?? "S275");
  const contorno = o.contorno ?? rect(-20, -20, o.borde ?? 20, 20);
  const tramo = o.tramo ?? "inferior";
  return {
    pilar: "P",
    planta: "F",
    losa: "L",
    espesor: o.h ?? 0.25,
    material: { id: "H", tipo: "hormigon", fck: o.fck ?? 25 },
    reticular: !!o.abacos,
    cimentacion: false,
    ejes: ejesArmado({ eje1: 0 }),
    punto: [0, 0],
    areas: { [tramo]: { ...areaCargada([0, 0], o.giro ?? 0, null, s.id, tramo, [contorno], o.abacos ?? null), perfil: perfilPlaca(s, { id: s.material, tipo: "acero" } as never)! } },
    contornos: [contorno],
    huecos: [],
    abacos: o.abacos ?? null,
    vigasPlanas: [],
    vigas: [],
    combos: o.combos.map((c, i) => ({ nombre: `C${i + 1}`, Mx: 0, My: 0, aFz: 0, aMx: 0, aMy: 0, ...c, FzVigasPlanas: 0 })),
  };
}
const arm = (placa?: PlacaPunzonamiento, cercos?: ArmaduraPunzonamiento) => armadoPunzonamiento(LOSA, cercos, undefined, placa);
const fila = (r: ReturnType<typeof comprobarPunzonamiento>, id: string) => r.filas.find((f) => f.id.endsWith(`/${id}`));

interface Caso { id: string; perfil: string; grado: string; placa: [number, number, number]; h: number; V: number; e1?: number; e2?: number; borde?: number; posicion: string; cercos?: [number, number, number]; u1: number; beta: number; vEd: number; vEd0: number; vRdc: number; vRdcs?: number; p: number; c: number; t: number }

describe("PA: la placa frente al oráculo independiente", () => {
  const { casos } = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "validacion", "co", "oraculo-placa.json"), "utf8")) as { casos: Caso[] };
  for (const c of casos)
    it(c.id, () => {
      const [a, b, t] = c.placa;
      const D = demanda({ perfil: c.perfil, grado: c.grado, h: c.h / 1000, ...(c.borde ? { borde: c.borde / 1000 } : {}), combos: [{ Fz: -c.V, Mx: (-c.V * (c.e2 ?? 0)) / 1000, My: (c.V * (c.e1 ?? 0)) / 1000 }] });
      const r = comprobarPunzonamiento(D, arm({ a, b, t }, c.cercos && { diametro: c.cercos[0], ramas: c.cercos[1], separacion: c.cercos[2] }));
      expect(r.pendientes).toEqual([]);
      const k = r.casos[0]!;
      expect(k.posicion).toBe(c.posicion);
      cerca(k.u1, c.u1, 1e-9, "u1");
      cerca(k.beta, c.beta, 1e-9, "β");
      cerca(k.resultado.vEd, c.vEd, 1e-9, "vEd");
      cerca(k.resultado.vEd0, c.vEd0, 1e-9, "vEd,0");
      cerca(k.resultado.vRdc, c.vRdc, 1e-9, "vRd,c");
      if (c.vRdcs) cerca(k.resultado.vRdcs!, c.vRdcs, 2e-3, "vRd,cs");
      cerca(k.presionPlaca!, c.p, 1e-4, "p");
      cerca(vueloPlaca(D.areas.inferior!.perfil!, { a, b }), c.c, 0.01, "c");
      cerca(fila(r, "placa-espesor")!.aprovechamiento * t, c.t, 0.01, "t");
      cerca(fila(r, "placa-presion")!.aprovechamiento, c.p / ((2 / 3) * (25 / 1.5)), 1e-4, "p/fjd");
    });
});

describe("PA: lo que no se comprueba no cumple", () => {
  const combos = [{ Fz: -300 }];
  it("sin placa, con una menor que el perfil, con un acero desconocido o con un perfil asimétrico", () => {
    const sin = comprobarPunzonamiento(demanda({ combos }), arm());
    expect(sin.cumple).toBe(false);
    expect(sin.faltaPlaca).toBe(true);
    expect(sin.casos.length).toBe(0);
    for (const [D, p, que] of [
      [demanda({ combos }), { a: 180, b: 400, t: 20 }, "menor que el perfil"],
      [demanda({ combos, grado: "S235" }), { a: 400, b: 400, t: 20 }, "S275 ni S355"],
      [demanda({ combos, perfil: "UPN200" }), { a: 400, b: 400, t: 20 }, "ejes de simetría"],
    ] as const) {
      const r = comprobarPunzonamiento(D, arm(p));
      expect(r.cumple).toBe(false);
      expect(r.pendientes[0]!.motivo).toContain(que);
      // Y no se propone una placa donde no se puede comprobar
      if (que !== "menor que el perfil") {
        const pr = proponerPunzonamiento(D, arm());
        expect(pr.placa).toBeUndefined();
        expect(pr.motivo).toContain(que);
      }
    }
  });
  it("con cruceta: los números del módulo; si la placa sola no basta, pendiente; si basta, cumple", () => {
    const placa = { a: 300, b: 300, t: 25 };
    const poca = comprobarPunzonamiento(demanda({ combos: [{ Fz: -150 }] }), arm({ ...placa, cruceta: 160 }));
    expect(poca.cumple).toBe(true);
    // MRd = Wpl·fy/1,05 y Vpl = h·tw·fy/(√3·1,05): UPN 160 de catálogo (Wpl = 138 cm³, tw = 7,5 mm)
    cerca(poca.casos[0]!.resultado.cruceta!.MRd, (138e3 * 275) / 1.05e6, 0.01, "MRd");
    cerca(poca.casos[0]!.resultado.cruceta!.VplRd, (160 * 7.5 * 275) / (Math.sqrt(3) * 1.05e3), 1e-6, "Vpl");
    const D = demanda({ combos: [{ Fz: -550 }] });
    const mucha = comprobarPunzonamiento(D, arm({ ...placa, t: 40, cruceta: 160 }));
    expect(mucha.cumple).toBe(false);
    expect(mucha.pendientes[0]!.motivo).toMatch(/cruceta UPN 160.*no lo comprueba/);
    const sola = comprobarPunzonamiento(D, arm({ ...placa, t: 40 }));
    expect(mucha.casos[0]!.resultado.vEd).toBe(sola.casos[0]!.resultado.vEd);
    expect(fila(sola, "punz-ved-vrdc")!.estado).toBe("fail");
    expect(comprobarPunzonamiento(D, arm({ ...placa, t: 40, cruceta: 160 }, { diametro: 10, ramas: 4, separacion: 100 })).cumple).toBe(false);
    expect(proponerPunzonamiento(D, arm({ ...placa, t: 40, cruceta: 160 })).comprobacion.cumple).toBe(false);
  });
  it("con el sismo, la cara de abajo de un perfil que nace en la losa se comprueba también", () => {
    // Hormigón debajo y acero encima: la amplitud carga las dos caras
    const D = demanda({ tramo: "superior", combos: [{ Fz: -100, aFz: 260 }] });
    D.areas.inferior = areaCargada([0, 0], 0, { tipo: "rectangulo", h: 0.4, b: 0.4 }, "P40", "inferior", D.contornos, null);
    const sin = comprobarPunzonamiento(D, arm());
    expect(sin.casos.map((c) => c.cara)).toEqual(["superior"]);
    expect(sin.faltaPlaca).toBe(true);
    const con = comprobarPunzonamiento(D, arm({ a: 400, b: 400, t: 25 }));
    expect(con.pendientes).toEqual([]);
    expect(con.casos.map((c) => [c.cara, c.VEd, c.presionPlaca !== undefined])).toEqual([["superior", 360, false], ["inferior", 160, true]]);
    // La placa no toca la cara del pilar de hormigón
    expect(con.casos[0]).toEqual(sin.casos[0]);
  });
});

describe("PA: proponer", () => {
  it("la menor placa sin cercos, con el menor espesor; un puesto menos no cumple", () => {
    const D = demanda({ combos: [{ Fz: -390, My: 15 }] });
    const p = proponerPunzonamiento(D, arm());
    expect(p.comprobacion.cumple).toBe(true);
    expect(p.armadura).toBeNull();
    const { a, b, t } = p.placa!;
    const i = ESPESORES_PLACA.indexOf(t as never);
    if (i > 0) expect(comprobarPunzonamiento(D, arm({ a, b, t: ESPESORES_PLACA[i - 1]! })).cumple).toBe(false);
    expect(a > 300).toBe(true);
    for (const t2 of ESPESORES_PLACA) expect(comprobarPunzonamiento(D, arm({ a: a - 50, b: b - 50, t: t2 })).cumple).toBe(false);
  });
  it("con más carga, placa y cercos; con demasiada, sin propuesta y por qué", () => {
    const D = demanda({ combos: [{ Fz: -650 }] });
    const p = proponerPunzonamiento(D, arm());
    expect(p.comprobacion.cumple).toBe(true);
    expect(p.armadura).not.toBeNull();
    expect(comprobarPunzonamiento(D, arm(p.placa, p.armadura!)).cumple).toBe(true);
    const no = proponerPunzonamiento(demanda({ combos: [{ Fz: -3000 }] }), arm());
    expect(no.comprobacion.cumple).toBe(false);
    expect(no.placa).toBeUndefined();
    expect(no.motivo).toMatch(/placa/);
  });
  it("la placa escrita se respeta", () => {
    const placa = { a: 300, b: 300, t: 40 };
    const p = proponerPunzonamiento(demanda({ combos: [{ Fz: -550 }] }), arm(placa));
    expect(p.placa).toBeUndefined();
    expect(p.armadura).not.toBeNull();
  });
});

it("PA: girado 90° con su placa y sus momentos, lo mismo; en un ábaco, los bordes desde la placa", () => {
  const placa = { a: 450, b: 350, t: 30 };
  const r0 = comprobarPunzonamiento(demanda({ perfil: "IPE300", combos: [{ Fz: -300, Mx: 10, My: 25 }], borde: 0.3 }), arm(placa));
  // (x, y) → (−y, x): el borde pasa a +y y (Mx, My) a (−My, Mx)
  const r1 = comprobarPunzonamiento(demanda({ perfil: "IPE300", giro: 90, combos: [{ Fz: -300, Mx: -25, My: 10 }], contorno: rect(-20, -20, 20, 0.3) }), arm(placa));
  expect(r1.filas.map((f) => f.id)).toEqual(r0.filas.map((f) => f.id));
  r0.filas.forEach((f, i) => cerca(r1.filas[i]!.aprovechamiento, f.aprovechamiento, 1e-9, f.id));
  const abaco = rect(-1, -1, 1, 1);
  const D = demanda({ combos: [{ Fz: -200 }], abacos: [abaco] });
  const r = comprobarPunzonamiento(D, { ...arm({ a: 400, b: 400, t: 25 }), losa: { ...LOSA, abacos: LOSA.base } as ArmadoForjado });
  cerca(fila(r, "abaco-u1")!.aprovechamiento, (2 * r.casos[0]!.d) / 800, 1e-9, "ábaco");
});

describe("PA: el dato del proyecto y el formulario", () => {
  const m = conAcero(losaBordes());
  it("se valida y sigue a su pilar y a su planta", () => {
    const placa = { a: 400, b: 400, t: 25 };
    expect(comprobarArmado({ placas: { P11: { P1: placa } } }, m)).toEqual([]);
    const codigos = (placas: object) => comprobarArmado({ placas } as never, m).map((d) => d.codigo);
    expect(codigos({ X: { P1: placa } })).toEqual(["armado/pilar"]);
    expect(codigos({ P11: { P9: placa } })).toEqual(["armado/planta"]);
    expect(codigos({ P11: { P1: { a: -1, b: 400, t: 25, cruceta: 161 } } })).toEqual(["armado/placa", "armado/placa"]);
    expect(limpiarArmado({ placas: { P11: {} } })).toBeUndefined();
    const despues = { ...m, pilares: m.pilares!.map((p) => (p.id === "P11" ? { ...p, id: "Z" } : p)) };
    expect(seguirPilares({ placas: { P11: { P1: placa } } }, new Map([["P11", "Z"]]), m, despues)).toEqual({ placas: { Z: { P1: placa } } });
  });
  it("los cercos y la placa se editan juntos y se guardan cada uno en su bloque", () => {
    const parte = { pieza: "P11", planta: "P1", clave: "P11/P1" };
    const cercos = { diametro: 8, ramas: 2, separacion: 150 };
    const placa = { a: 400, b: 400, t: 25 };
    const g = gruposArmado({ tipo: "punzonamiento", armado: { ...cercos, placa }, acero: true });
    const b = borradorArmado({ ...cercos, placa }, g);
    const todo = armadoDeBorrador({ ...cercos, placa }, g, b);
    expect(todo).toEqual({ ok: true, armado: { ...cercos, placa } });
    const lleno = ponerArmado(undefined, "punzonamiento", parte, { ...cercos, placa });
    expect(lleno).toEqual({ punzonamiento: { P11: { P1: cercos } }, placas: { P11: { P1: placa } } });
    // Sin cercos, sólo la placa
    const solo = armadoDeBorrador({ ...cercos, placa }, g, { ...b, diametro: "", ramas: "", separacion: "" });
    expect(solo).toEqual({ ok: true, armado: { placa } });
    expect(ponerArmado(lleno, "punzonamiento", parte, { placa })).toEqual({ placas: { P11: { P1: placa } } });
    expect(ponerArmado(lleno, "punzonamiento", parte, null)).toEqual({});
    // En un pilar de hormigón, como antes
    expect(gruposArmado({ tipo: "punzonamiento" }).length).toBe(1);
  });
});

/** El modelo con sus pilares de HEB 200. */
function conAcero(m: ModeloFisico): ModeloFisico {
  return { ...m, materiales: [...m.materiales, { id: "S275", tipo: "acero" }], secciones: [seccionCatalogo("HEB200"), ...m.secciones.filter((s) => s.id !== "P")], pilares: m.pilares!.map((p) => ({ ...p, seccion: "HEB200" })) };
}

it("PA: una losa calculada sobre pilares de HEB 200: todas pendientes sin placa, y con lo propuesto, comprobadas", () => {
  const m = conAcero(losaBordes());
  const c = compilar(m);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error("no calcula");
  const q = new Consultas(m, c, r.casos, {}, r.modal);
  const l = comprobarLosas(q, undefined, undefined, { proponer: true });
  if (!l.valido) throw new Error("losas");
  const f = armadoPropuestoLosas(l.valor, undefined);
  const sin = comprobarPunzonamientos(q, f, undefined, undefined);
  if (!sin.valido) throw new Error("punz");
  expect(sin.valor.resumen).toMatchObject({ uniones: 9, cumplen: 0, pendientes: 9 });
  const p = comprobarPunzonamientos(q, f, undefined, undefined, { proponer: true });
  if (!p.valido) throw new Error("punz");
  const placas = placasPropuestas(p.valor, undefined);
  const con = comprobarPunzonamientos(q, f, armadoPropuestoPunzonamiento(p.valor, undefined), undefined, { placas, filas: true });
  if (!con.valido) throw new Error("punz");
  expect(con.valor.resumen).toMatchObject({ uniones: 9, cumplen: 9 });
  const centro = con.valor.pilares.find((x) => x.pilar === "P11")!;
  expect(centro).toMatchObject({ posicion: "interior", porPlaca: true });
  expect(centro.texto).toMatch(/^placa \d+×\d+×\d+/);
  expect(centro.hipotesis!.some((h) => h.includes("área cargada es su placa"))).toBe(true);
  // Lo ya escrito no se cambia al volver a proponer
  const otra = comprobarPunzonamientos(q, f, undefined, undefined, { proponer: true, placas });
  if (!otra.valido) throw new Error("punz");
  expect(placasPropuestas(otra.valor, placas)).toEqual(placas);
});
