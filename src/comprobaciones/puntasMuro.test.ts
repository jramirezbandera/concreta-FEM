/**
 * CO4-8 (`docs/fem3d/comprobaciones.md` §8.62): la losa en las puntas de los muros. El caso es el
 * muestrario: la punta del núcleo M2 (16,40; 7,00), junto al hueco de la escalera y al final de la viga
 * V3, daba en una estación de paso del reticular la reacción del muro como cortante de un nervio.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { leerProyecto } from "../agente/proyecto.ts";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import type { ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { comprobarArmado, seguirPilares } from "../agente/armaduraBase.ts";
import type { ArmadoForjado, BarrasForjado } from "./armado.ts";
import { armadoPunzonamiento, comprobarPunzonamiento } from "./comprobar/punzonamiento.ts";
import { areaYDemandasPunta, BETA_PUNTA, BETA_PUNTA_BORDE, geometriaPunta, ladosPunta } from "./comprobar/puntaMuro.ts";
import { contornoPunta, huellaPunta } from "./dibujoPunta.ts";
import { demandasPuntas, idsPuntas } from "./demandas/puntasMuro.ts";
import { comprobarPunzonamientos } from "./punzonamiento.ts";
import { proponerLosa } from "./armar/losas.ts";
import { demandasLosa, type DemandasLosa } from "./demandas/losas.ts";
import { puntasMuros } from "./demandas/puntasMuro.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
const modelo = (): ModeloFisico => {
  const l = leerProyecto(readFileSync(join(RAIZ, "ejemplos", "muestrario", "proyecto.json"), "utf8"));
  if (!l.valido) throw new Error("muestrario");
  return structuredClone(l.proyecto.modelo) as ModeloFisico;
};
const conAbacos = (nuevos: Vec2[][]): ModeloFisico => {
  const f = modelo();
  return { ...f, losas: f.losas!.map((l) => (l.id === "L2" ? { ...l, reticular: { ...l.reticular!, abacos: [...l.reticular!.abacos!, ...nuevos] } } : l)) };
};
/** `puntasMuros` sólo lee el modelo físico. */
const puntas = (f: ModeloFisico) => puntasMuros({ fisico: f } as unknown as Consultas, "L2");

const parrilla = (x: BarrasForjado): ArmadoForjado => ({ base: { "x-inf": x, "x-sup": x, "y-inf": x, "y-sup": x } });
const PARRILLA = parrilla({ diametro: 12, separacion: 150 });

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));
});

describe("las puntas de los muros (CO4-8)", () => {
  let q: Consultas;
  let d: DemandasLosa;
  let avisos: string[];
  beforeAll(() => {
    const f = modelo();
    const c = compilar(f);
    if (!c.valido) throw new Error("compilar");
    const r = calcular(c.modelo);
    if (!r.valido) throw new Error("calcular");
    q = new Consultas(f, c, r.casos, {}, r.modal);
    const x = demandasLosa(q, "L2");
    if (!x.valido) throw new Error("demandas");
    d = x.valor;
    avisos = x.diagnosticos.filter((y) => y.codigo === "comprobacion/punta-de-muro").map((y) => y.mensaje);
  }, 60_000);

  it("lo que cae en el espesor del muro no cuenta como ancho de losa", () => {
    const g = q.franja("L2:Y21");
    if (!g.valido) throw new Error("franja");
    const e = g.valor.estaciones.find((x) => x.tipo === "paso" && Math.abs(x.s - 7) < 1e-6)!;
    // La franja va de x = 15,80 a 16,60; la viga V3 llega a la cara del muro (16,275) y el muro, a 16,525
    expect(e.anchoEnLosa).toBeCloseTo(0.325, 6);
    expect(e.anchoSinMuros).toBeCloseTo(0.075, 6);
    const de = d.direcciones[1].estaciones.find((x) => x.franja === "L2:Y21" && Math.abs(x.s - 7) < 1e-6)!;
    expect(de.sinCortante).toBe("astilla");
    expect(de.cortante).toBeNull();
    // La cara de la viga, delante de la punta, sigue comprobándose; y sus momentos, también
    const cara = d.direcciones[1].estaciones.find((x) => x.franja === "L2:Y21" && x.tipo === "apoyo" && Math.abs(x.s - 6.85) < 1e-6)!;
    expect(cara.cortante).toBeGreaterThan(0);
    expect(de.superior).toBeGreaterThan(0);
  });

  it("lejos de los muros, la estación no lleva el campo", () => {
    const g = q.franja("L2:Y10");
    if (!g.valido) throw new Error("franja");
    for (const e of g.valor.estaciones) expect(e.anchoSinMuros).toBeUndefined();
  });

  it("avisa de las dos puntas aligeradas, y su punzonamiento queda sin comprobar, con lo que hay que hacer", () => {
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatch(/M2 en \(13\.40; 7\.00\), M2 en \(16\.40; 7\.00\).*aligerado.*ábaco.*punzonamiento no se puede comprobar/);
    const c = comprobarPunzonamientos(q, { L2: { ...PARRILLA, abacos: PARRILLA.base } }, undefined, undefined, { ids: ["M2"] });
    if (!c.valido) throw new Error("punzonamiento");
    const suyas = c.valor.pilares.filter((p) => p.planta === "PL1");
    expect(suyas.map((p) => p.pilar)).toEqual(["M2:inicio", "M2:fin"]);
    for (const p of suyas) {
      expect(p.cumple).toBe(false);
      expect(p.pendientes.map((x) => x.motivo).join()).toMatch(/zona aligerada.*macizarla con un ábaco/);
    }
  });

  it("las puntas: con ábaco, macizas; ni en un muro cerrado, ni en un pilar, ni donde se junta con otro", () => {
    const f = modelo();
    expect(puntas(f)).toEqual([
      { muro: "M2", extremo: "inicio", p: [13.4, 7], u: [0, 1], largo: 3, espesor: 0.25, maciza: false },
      { muro: "M2", extremo: "fin", p: [16.4, 7], u: [0, 1], largo: 3, espesor: 0.25, maciza: false },
    ]);
    const ab = (x: number, y: number): Vec2[] => [[x - 0.8, y - 0.8], [x + 0.8, y - 0.8], [x + 0.8, y + 0.8], [x - 0.8, y + 0.8]];
    expect(puntas(conAbacos([ab(16.4, 7)])).map((x) => x.maciza)).toEqual([false, true]);
    const cambiar = (puntos: Vec2[], mas: object[] = []): ModeloFisico => ({ ...f, muros: [...f.muros!.map((m) => (m.id === "M2" ? { ...m, puntos } : m)), ...(mas as NonNullable<ModeloFisico["muros"]>)] });
    expect(puntas(cambiar([[13.4, 7], [13.4, 10], [16.4, 10], [16.4, 7], [13.4, 7]]))).toEqual([]);
    // El extremo en el pilar P7 (12; 5,5)
    expect(puntas(cambiar([[12, 5.5], [13.4, 7], [13.4, 10], [16.4, 10], [16.4, 7]])).map((x) => x.p)).toEqual([[16.4, 7]]);
    // Otro muro cierra el recinto: los cuatro extremos se juntan
    const m2 = f.muros!.find((m) => m.id === "M2")!;
    expect(puntas(cambiar([[13.4, 7], [13.4, 10], [16.4, 10], [16.4, 7]], [{ ...m2, id: "M3", puntos: [[13.4, 7], [16.4, 7]], huecos: undefined }]))).toEqual([]);
    // Un muro que nace en la planta no la sostiene
    expect(puntas({ ...f, muros: f.muros!.map((m) => (m.id === "M2" ? { ...m, desde: "PL1" } : m)) })).toEqual([]);
  });

  it("si el cortante pasa de lo que resiste la biela, lo dice, una vez, y no que las barras no caben", () => {
    // La demanda de antes, puesta a mano en un nervio
    const malas: DemandasLosa = structuredClone(d);
    const e = malas.direcciones[1].estaciones.find((x) => x.franja === "L2:Y21" && Math.abs(x.s - 7) < 1e-6)!;
    Object.assign(e, { cortante: 177, sinCortante: null });
    const p = proponerLosa(malas);
    expect(p.sinRefuerzo).toHaveLength(1);
    expect(p.sinRefuerzo[0]!.motivo).toMatch(/^ningunos cercos de la tabla bastan: el cortante pasa de lo que resiste la biela de hormigón \(1\.\d\d, en la franja L2:Y21, s = 7\.00 m\); hay que macizar/);
    expect(proponerLosa(d).sinRefuerzo).toEqual([]);
  });
});

/** Una losa maciza de 8 × 6 m y 25 cm sobre un solo muro recto de 4 m, en su centro. `a` lleva las coordenadas a otras. */
const sobreMuro = (o: { a?: (p: Vec2) => Vec2; muro?: [Vec2, Vec2]; huecos?: Vec2[][]; eje1?: number } = {}): ModeloFisico => {
  const a = o.a ?? ((p: Vec2) => p);
  return {
    plantas: [{ id: "F", altura: null }, { id: "B", altura: 3 }],
    materiales: [{ id: "H", tipo: "hormigon", fck: 25 }],
    secciones: [],
    muros: [{ id: "W", material: "H", espesor: 0.25, desde: "B", hasta: "F", puntos: (o.muro ?? [[2, 3], [6, 3]]).map(a) }],
    losas: [{ id: "L", planta: "F", material: "H", espesor: 0.25, eje1: o.eje1 ?? 0, contorno: ([[0, 0], [8, 0], [8, 6], [0, 6]] as Vec2[]).map(a), ...(o.huecos ? { huecos: o.huecos.map((h) => h.map(a)) } : {}) }],
    acciones: { imperfeccion: { aplicar: false } },
    casos: [
      { id: "G", accion: { tipo: "G" }, pesoPropio: true },
      { id: "Q", accion: { tipo: "Q", psi: "uso-A" } },
    ],
    cargas: [{ id: "q", caso: "Q", tipo: "superficie", planta: "F", losa: "L", q: [0, 0, -5] }],
  } as unknown as ModeloFisico;
};
const consultas = (f: ModeloFisico, h = 0.5): Consultas => {
  const op = { tamanoMalla: h };
  const c = compilar(f, op);
  if (!c.valido) throw new Error(c.diagnosticos.map((x) => x.mensaje).join());
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((x) => x.mensaje).join());
  return new Consultas(f, c, r.casos, op, r.modal);
};
const demanda = (q: Consultas, id = "W:inicio") => {
  const r = demandasPuntas(q, [id]);
  if (!r.valido) throw new Error("demandas");
  return r.valor;
};

describe("el punzonamiento en las puntas de los muros (CO4-9)", () => {
  let q: Consultas;
  beforeAll(() => {
    q = consultas(sobreMuro());
  }, 60_000);

  it("a lo largo de todo el muro, lo que deja la losa es su carga entera", () => {
    const f = q.fisico.casos.map((c) => (c.id === "Q" ? 1 : 0));
    const r = q.punzonamientoPunta("W", "inicio", "L", Infinity, [f]);
    if (!r.valido || !r.valor) throw new Error("punta");
    const u = r.valor.acumulado[r.valor.acumulado.length - 1]!;
    expect(u.s).toBeCloseTo(4, 9);
    expect(u.combos[0]!.estatica[0]).toBeCloseTo(-5 * 48, 6);
    // Y desde la otra punta, lo mismo: el modelo es simétrico salvo por la malla
    const o = q.punzonamientoPunta("W", "fin", "L", Infinity, [f]);
    if (!o.valido || !o.valor) throw new Error("punta");
    expect(o.valor.acumulado[o.valor.acumulado.length - 1]!.combos[0]!.estatica[0]).toBeCloseTo(-5 * 48, 6);
  });

  it("la «U» de una punta dentro de la losa y su tensión, a mano", () => {
    const { demandas } = demanda(q);
    const D = demandas[0]!;
    const c = comprobarPunzonamiento(D, armadoPunzonamiento(PARRILLA, undefined));
    const k = c.casos.find((x) => x.cara === "superior")!;
    // d = 250 − 30 − 12 = 208 (media de las dos direcciones); cuentan 250 de frente y 250 por cara
    expect(k.d).toBeCloseTo(208, 9);
    const u1 = 250 + 2 * 250 + 2 * Math.PI * 208;
    expect(Math.abs(k.u1Eficaz - u1) / u1).toBeLessThan(1e-9);
    expect(k.beta).toBeCloseTo(BETA_PUNTA, 12);
    expect(k.resultado.vEd).toBeCloseTo((1.35 * k.VEd * 1000) / (u1 * 208), 9);
    // En la cara: el frente y 250 por lado (menos de 1,5·d)
    expect(k.resultado.vEd0).toBeCloseTo((1.35 * k.VEd * 1000) / (750 * 208), 9);
    // vRd,c con ρ = As/(1000·d) y k = 1 + √(200/d)
    const rho = ((Math.PI * 36) / 0.15) / (1000 * 208);
    expect(k.resultado.vRdc).toBeCloseTo((0.18 / 1.5) * Math.min(2, 1 + Math.sqrt(200 / 208)) * Math.cbrt(100 * rho * 25), 6);
    // La demanda, el mayor acumulado hasta 0,25 m, con el primer nudo de más allá
    const { combos } = areaYDemandasPunta(D, 0.208);
    expect(k.VEd).toBeCloseTo(Math.max(...combos.map((x) => -x.Fz)), 9);
    expect(combos.length % D.combos.length).toBe(0);
  });

  it("con el muro por el borde, sólo hay losa por un lado: β = 1,5 y el perímetro que muere en el borde", () => {
    const D = demanda(consultas(sobreMuro({ muro: [[2, 6], [6, 6]] }))).demandas[0]!;
    const g = geometriaPunta(D, areaYDemandasPunta(D, 0.208).area, 0.208);
    if ("motivo" in g) throw new Error(g.motivo);
    expect(g.posicion).toBe("esquina");
    expect(g.beta).toBe(BETA_PUNTA_BORDE);
    expect(Math.abs(g.u1Eficaz - (125 + 250 + Math.PI * 208))).toBeLessThan(2);
    expect(g.u1).toBeCloseTo(g.u1Eficaz, 6);
    expect(g.u0).toBeCloseTo(500, 9);
  }, 60_000);

  it("junto a un hueco se quita lo que tapan sus tangentes, aunque el muro corra por su borde", () => {
    // El hueco, con su esquina en la punta: tapa la cara, el arco de ese lado y medio frente
    const D = demanda(consultas(sobreMuro({ huecos: [[[2, 3], [6, 3], [6, 5], [2, 5]]] }))).demandas[0]!;
    const g = geometriaPunta(D, areaYDemandasPunta(D, 0.208).area, 0.208);
    if ("motivo" in g) throw new Error(g.motivo);
    expect(g.beta).toBe(BETA_PUNTA_BORDE);
    expect(Math.abs(g.u1Eficaz - (125 + 250 + Math.PI * 208)) / g.u1Eficaz).toBeLessThan(0.02);
  }, 60_000);

  it("una punta en el borde de la losa no se comprueba, y se dice por qué", () => {
    const r = demanda(consultas(sobreMuro({ muro: [[0, 3], [6, 3]] })));
    expect(r.demandas).toEqual([]);
    expect(r.sinUnion[0]!.motivo).toMatch(/está en el borde del forjado: la losa no la rodea.*franjas/);
  }, 60_000);

  it("los límites de lo que cuenta: 3·d de frente y a1/2 por cara, y nunca más que el muro", () => {
    expect(ladosPunta(0.25, 3, 0.2)).toEqual({ frente: 0.25, lado: 0.25 });
    expect(ladosPunta(1, 5, 0.2)).toEqual({ frente: 0.6000000000000001, lado: 0.30000000000000004 });
    expect(ladosPunta(0.3, 0.2, 0.2).lado).toBe(0.2);
  });

  it("girado 90°, lo mismo", () => {
    const g = consultas(sobreMuro({ a: ([x, y]) => [-y, x], eje1: 90 }));
    const v = (x: Consultas) => comprobarPunzonamiento(demanda(x).demandas[0]!, armadoPunzonamiento(PARRILLA, undefined)).casos[0]!;
    expect(Math.abs(v(g).VEd / v(q).VEd - 1)).toBeLessThan(1e-6);
    expect(v(g).u1Eficaz).toBeCloseTo(v(q).u1Eficaz, 6);
  }, 60_000);

  it("se propone como en un pilar, y la armadura escrita va por el id de la punta", () => {
    expect(idsPuntas(q)).toEqual(["W:inicio", "W:fin"]);
    const p = comprobarPunzonamientos(q, { L: PARRILLA }, undefined, undefined, { proponer: true, filas: true });
    if (!p.valido) throw new Error("proponer");
    expect(p.valor.pilares.map((x) => x.pilar)).toEqual(["W:inicio", "W:fin"]);
    for (const x of p.valor.pilares) {
      expect(x.cumple || x.pendientes.length > 0).toBe(true);
      expect(x.hipotesis!.join()).toMatch(/anejo nacional alemán/);
    }
    const armadura = { diametro: 10, ramas: 4, separacion: 100 };
    const e = comprobarPunzonamientos(q, { L: PARRILLA }, { "W:fin": { F: armadura } }, undefined);
    if (!e.valido) throw new Error("comprobar");
    expect(e.valor.pilares.map((x) => x.origen)).toEqual(["sin-armadura", "proyecto"]);
    expect(e.valor.pilares[1]!.aprovechamiento!).toBeLessThan(e.valor.pilares[0]!.aprovechamiento!);
    // El proyecto la admite, y sigue a su muro al renombrarlo o borrarlo
    const f = sobreMuro();
    const armado = { punzonamiento: { "W:fin": { F: armadura } } };
    expect(comprobarArmado(armado, f)).toEqual([]);
    expect(comprobarArmado({ punzonamiento: { "X:fin": { F: armadura } } }, f)[0]!.mensaje).toMatch(/ni la punta de un muro/);
    const otro = { ...f, muros: f.muros!.map((m) => ({ ...m, id: "M9" })) };
    expect(seguirPilares(armado, new Map([["W", "M9"]]), f, otro)).toEqual({ punzonamiento: { "M9:fin": { F: armadura } } });
    expect(seguirPilares(armado, new Map(), f, { ...f, muros: [] })?.punzonamiento).toBeUndefined();
  });

  it("el dibujo: el contorno mide lo que el perímetro, y la huella es el área cargada", () => {
    const p = { muro: "W", punto: [2, 3] as [number, number], u: [1, 0] as [number, number], espesor: 0.25, lado: 0.25 };
    const c = contornoPunta(p, 0.416, 200);
    let L = 0;
    for (let i = 1; i < c.length; i++) L += Math.hypot(c[i]![0] - c[i - 1]![0], c[i]![1] - c[i - 1]![1]);
    expect(L).toBeCloseTo(0.75 + 2 * Math.PI * 0.208, 4);
    expect(huellaPunta(p)).toEqual([[2, 2.875], [2.25, 2.875], [2.25, 3.125], [2, 3.125]]);
  });
});
