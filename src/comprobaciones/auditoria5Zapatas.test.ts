/**
 * Auditoría 5, R5 (`docs/fem3d/auditoria-5.md` §13): las zapatas y los muros.
 *  - F19: el par alrededor de la vertical llega a la zapata y se comprueba con el rozamiento de la base.
 *  - F14: en GEO-SIS, el deslizamiento y el vuelco con los coeficientes de la situación extraordinaria.
 *  - F15: una zapata sin combinaciones de terreno o de ELU no sale «cumple».
 *  - F27: la horizontal mínima de un muro de más de 50 cm, con 50 cm.
 *  - F29: las horquillas de §9.6.4(2), salvo la exención de su nota; sin ellas, pendiente.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { sintetica } from "../../validacion/co/modelosZapatas.ts";
import { muroSuelto } from "../../validacion/mu/modelosCorrida.ts";
import { erroresArmadoMuro, type ArmadoMuro, type BarrasMuro } from "./armadoMuros.ts";
import { horquillasPara, proponerMuro } from "./armar/muros.ts";
import { proponerZapata } from "./armar/zapatas.ts";
import { armadoMuroObra, comprobarMuro, motivoHorquillas } from "./comprobar/muros.ts";
import { comprobarZapata, datosZapata, FILA_GIRO, type ZapataCompleta } from "./comprobar/zapatas.ts";
import type { CargaZapata } from "./demandas/zapatas.ts";
import { demandasMuro, type DemandasMuro } from "./demandas/muros.ts";
import { demandasZapata } from "./demandas/zapatas.ts";
import { coeficientesTerreno, deslizamientoGiro, distanciaMedia } from "./terrenoSituacion.ts";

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

const carga = (comb: string, situacion: CargaZapata["situacion"], N: number, o: Partial<CargaZapata> = {}): CargaZapata => ({ comb, situacion, N, Mx: 0, My: 0, Hx: 0, Hy: 0, ...o });
const parrilla = { x: { diametro: 12, separacion: 175 }, y: { diametro: 12, separacion: 175 } };
const fila = (c: { filas: { id: string; aprovechamiento: number; estado: string }[] }, id: string) => c.filas.find((f) => f.id === id);

/** El bloque A de F18 y F19: un pilar de 30 × 40 de una planta, con 300 kN y un par T alrededor de la vertical en su cabeza. */
function pilarConPar(T: number): ModeloFisico {
  return {
    plantas: [
      { id: "P1", altura: null, diafragma: "ninguno" },
      { id: "C", tipo: "sotano", altura: 3 },
    ],
    materiales: [{ id: "HA", tipo: "hormigon", fck: 25, peso: 0 }],
    secciones: [{ id: "p", material: "HA", forma: "rectangular", b: 0.3, h: 0.4 }],
    pilares: [{ id: "A", x: 0, y: 0, desde: "C", hasta: "P1", seccion: "p" }],
    acciones: { imperfeccion: { aplicar: false } },
    casos: [{ id: "G", accion: { tipo: "G" } }],
    cargas: [{ tipo: "puntual", id: "h0", caso: "G", planta: "P1", x: 0, y: 0, F: [0, 0, -300], M: [0, 0, T] }],
  } as ModeloFisico;
}

describe("R5 · F19: el par alrededor de la vertical llega a la zapata", () => {
  it("la distancia media de un rectángulo a su centro", () => {
    // El cuadrado unidad: (√2 + ln(1 + √2))/6
    expect(distanciaMedia(1, 1)).toBeCloseTo((Math.SQRT2 + Math.log(1 + Math.SQRT2)) / 6, 12);
    // Escala con el lado, y por integración numérica en un rectángulo alargado
    expect(distanciaMedia(2, 2)).toBeCloseTo(2 * distanciaMedia(1, 1), 12);
    const [a, b, n] = [3, 1.2, 600];
    let s = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) s += Math.hypot(-a / 2 + ((i + 0.5) * a) / n, -b / 2 + ((j + 0.5) * b) / n);
    expect(distanciaMedia(a, b)).toBeCloseTo(s / (n * n), 5);
  });

  it("la interacción lineal, a mano", () => {
    const g = deslizamientoGiro(40, 30, 200, 2, 2, "GEO");
    const rho = distanciaMedia(2, 2);
    expect(g.aprovechamiento).toBeCloseTo(1.5 * (40 / 200 + 30 / (200 * rho)), 12);
    expect(deslizamientoGiro(40, 30, 200, 2, 2, "GEO-SIS").aprovechamiento).toBeCloseTo(1.1 * (40 / 200 + 30 / (200 * rho)), 12);
  });

  it("del pilar a la zapata: el par se conserva y la zapata de 1,15 m que antes cumplía ya no", () => {
    const q = consultas(pilarConPar(300));
    const R = q.reacciones("A");
    if (!R.valido) throw new Error("reacciones");
    expect(R.valor.resultante[5]).toBeCloseTo(-300, 6);
    const D = demandasZapata(q, "A");
    if (!D.valido) throw new Error(D.diagnosticos.map((x) => x.mensaje).join("\n"));
    expect(D.valor.porCaso!(0.4)[5]).toBeCloseTo(300, 6);
    const c = D.valor.cargas(0.4);
    // Con su factor: 1 en GEO; 1,35 o 0,8 en ELU
    for (const x of c.geo) expect(Math.abs(x.Mz ?? 0)).toBeCloseTo(300, 6);
    for (const x of c.elu) expect(Math.abs(x.Mz ?? 0)).toBeGreaterThan(239);
    // La de la ficha de Codex: 1,15 × 1,15 × 0,40, Ø12/175. Su cota del rozamiento (μ·W·r_máx ≈ 127 kN·m) no llega a 300
    const datos = datosZapata(25, undefined, { tensionAdmisible: 250, rozamiento: 0.5, tierras: 0 });
    const z: ZapataCompleta = { B: 1.15, L: 1.15, h: 0.4, inferior: parrilla };
    const v = comprobarZapata(D.valor, z, datos);
    const g = fila(v, FILA_GIRO)!;
    expect(g.estado).toBe("fail");
    expect(g.aprovechamiento).toBeGreaterThan(1.5 * (300 / 127.35));
    expect(v.cumple).toBe(false);
    // Lo que se propone ahora resiste el par, o no hay propuesta
    const p = proponerZapata(D.valor, undefined, datos);
    if (p.comprobacion.cumple) expect(fila(p.comprobacion, FILA_GIRO)!.aprovechamiento).toBeLessThanOrEqual(1);
  });

  it("sin par, ni fila nueva ni cambio", () => {
    const q = consultas(pilarConPar(0));
    const D = demandasZapata(q, "A");
    if (!D.valido) throw new Error("demandas");
    const v = comprobarZapata(D.valor, { B: 1.15, L: 1.15, h: 0.4, inferior: parrilla }, datosZapata(25, undefined, { tensionAdmisible: 250, rozamiento: 0.5, tierras: 0 }));
    expect(fila(v, FILA_GIRO)).toBeUndefined();
  });

  it("un par puro sin H también se comprueba, y con la carga sintética da la cuenta a mano", () => {
    const datos = datosZapata(25, undefined, { tensionAdmisible: 250, rozamiento: 0.5, tierras: 0 });
    const z: ZapataCompleta = { B: 2, L: 2, h: 0.6, inferior: parrilla };
    const geo = [carga("G", "GEO", 390, { Mz: 50 })];
    const elu = [carga("E", "ELU-PT", 520, { Mz: 70 })];
    const v = comprobarZapata(sintetica(geo, elu), z, datos);
    // V = 390 + 25·2·2·0,6 = 450; centrada y sin momentos, el área equivalente es la zapata entera
    const esperado = (1.5 * 50) / (0.5 * 450 * distanciaMedia(2, 2));
    expect(fila(v, FILA_GIRO)!.aprovechamiento).toBeCloseTo(esperado, 9);
    expect(fila(v, "sliding")).toBeUndefined();
  });
});

describe("R5 · F14: GEO-SIS con los coeficientes de la situación extraordinaria", () => {
  // El ensayo F de Codex: 2 × 2 × 0,60, N = 390 kN, peso de 60 kN, μ = 0,5
  const datos = datosZapata(25, undefined, { tensionAdmisible: 250, tensionAdmisibleSismo: 250, rozamiento: 0.5, tierras: 0 });
  const z: ZapataCompleta = { B: 2, L: 2, h: 0.6, inferior: parrilla };
  const elu = [carga("E", "ELU-PT", 520)];
  it("el deslizamiento: 1,20 en GEO y 0,88 en GEO-SIS", () => {
    for (const [s, u] of [["GEO", 1.2], ["GEO-SIS", 0.88]] as const) {
      const v = comprobarZapata(sintetica([carga("G", s, 390, { Hx: 180 })], elu), z, datos);
      expect(fila(v, "sliding")!.aprovechamiento, s).toBeCloseTo(u, 9);
    }
  });
  it("el vuelco: 1,20 en GEO y 0,80 en GEO-SIS", () => {
    for (const [s, u] of [["GEO", 1.2], ["GEO-SIS", 0.8]] as const) {
      const v = comprobarZapata(sintetica([carga("G", s, 390, { My: 270 })], elu), z, datos);
      expect(fila(v, "overturn-x")!.aprovechamiento, s).toBeCloseTo(u, 9);
    }
  });
  it("las dos situaciones juntas y en los dos órdenes dan la peor de cada una", () => {
    const a = carga("G", "GEO", 390, { Hx: 150 });
    const b = carga("S", "GEO-SIS", 390, { Hx: 180 });
    for (const geo of [[a, b], [b, a]]) {
      const v = comprobarZapata(sintetica(geo, elu), z, datos);
      // GEO: 1,5·150/225 = 1,0; GEO-SIS: 1,1·180/225 = 0,88
      expect(fila(v, "sliding")!.aprovechamiento).toBeCloseTo(1, 9);
    }
  });
  it("los coeficientes de la tabla 2.1", () => {
    expect(coeficientesTerreno("GEO")).toMatchObject({ deslizamiento: 1.5, vuelco: 2 });
    expect(coeficientesTerreno("GEO-SIS").deslizamiento).toBe(1.1);
    expect(coeficientesTerreno("GEO-SIS").vuelco).toBeCloseTo(4 / 3, 12);
  });
});

describe("R5 · F15: sin combinaciones de terreno o de ELU, no cumple", () => {
  const datos = datosZapata(25, undefined, { tensionAdmisible: 250, rozamiento: 0.5, tierras: 0 });
  const z: ZapataCompleta = { B: 2, L: 2, h: 0.6, inferior: parrilla };
  const geo = [carga("G", "GEO", 390, { Hx: 50 })];
  const elu = [carga("E", "ELU-PT", 520)];
  it("las tres maneras", () => {
    const completa = comprobarZapata(sintetica(geo, elu), z, datos);
    expect(completa.pendientes.some((p) => /combinaciones/.test(p.motivo))).toBe(false);
    const sinGeo = comprobarZapata(sintetica([], elu), z, datos);
    expect(sinGeo.cumple).toBe(false);
    expect(sinGeo.pendientes.some((p) => /combinaciones de terreno/.test(p.motivo))).toBe(true);
    const sinElu = comprobarZapata(sintetica(geo, []), z, datos);
    expect(sinElu.cumple).toBe(false);
    expect(sinElu.pendientes.some((p) => /combinaciones de ELU/.test(p.motivo))).toBe(true);
  });
});

describe("R5 · F27 y F29: los muros", () => {
  /** El muro suelto de 8 m del bloque H, de 1,5 m de alto, con su espesor (mm). */
  function muro(t: number): DemandasMuro {
    const f = muroSuelto();
    f.muros![0]!.espesor = t / 1000;
    f.plantas[1]!.altura = 1.5;
    (f.cargas![0] as unknown as { q: number[] }).q = [0, 0, -1];
    (f.cargas![1] as unknown as { q: number[] }).q = [0, 0, 0];
    f.acciones = { imperfeccion: { aplicar: false } };
    const d = demandasMuro(consultas(f), "M");
    if (!d.valido) throw new Error(d.diagnosticos.map((x) => x.mensaje).join("\n"));
    return d.valor;
  }
  const par = (b: BarrasMuro) => ({ izquierda: b, derecha: b });

  it("F27: con más de 50 cm, la horizontal mínima va con 50 cm", () => {
    const b = { diametro: 16, separacion: 250 };
    const Ah = (Math.PI * 64 * 1000) / 250;
    for (const [t, Ac] of [[499, 499], [500, 500], [501, 500], [800, 500]] as const) {
      const d = muro(t);
      const v = comprobarMuro(d, armadoMuroObra({ vertical: par(b), horizontal: par(b) }, { recubrimiento: 30, fyk: 500 }));
      const u = fila(v, "horizontal-izquierda/as-min")!.aprovechamiento;
      expect(u, `${t}`).toBeCloseTo(Math.max(0.0016 * 1000 * Ac, 0.25 * Ah) / Ah, 9);
      // Con B400, 0,004
      const w = comprobarMuro(d, armadoMuroObra({ vertical: par(b), horizontal: par(b) }, { recubrimiento: 30, fyk: 400 }));
      expect(fila(w, "horizontal-derecha/as-min")!.aprovechamiento, `${t} B400`).toBeCloseTo(Math.max(0.002 * 1000 * Ac, 0.25 * Ah) / Ah, 9);
    }
    // En 800, Ø16/250 cumple esta regla (antes, 1,59)
    const v = comprobarMuro(muro(800), armadoMuroObra({ vertical: par(b), horizontal: par(b) }, { recubrimiento: 30, fyk: 500 }));
    expect(fila(v, "horizontal-izquierda/as-min")!.estado).not.toBe("fail");
  });

  it("F29: Ø20 pide horquillas; escritas, se comprueban; Ø12 con 30 mm, no", () => {
    const d = muro(200);
    const datos = { recubrimiento: 30, fyk: 500 };
    const b20 = { diametro: 20, separacion: 200 };
    const sin = comprobarMuro(d, armadoMuroObra({ vertical: par(b20), horizontal: par(b20) }, datos));
    expect(sin.cumple).toBe(false);
    expect(sin.pendientes.some((p) => /horquillas/.test(p.motivo))).toBe(true);
    const con = comprobarMuro(d, armadoMuroObra({ vertical: par(b20), horizontal: par(b20), horquillas: { diametro: 8, porM2: 4 } }, datos));
    expect(con.pendientes.some((p) => /horquillas/.test(p.motivo))).toBe(false);
    expect(fila(con, "atado/horquillas")!.aprovechamiento).toBeCloseTo(1, 12);
    // La igualdad cumple
    expect(fila(con, "atado/horquillas")!.estado).not.toBe("fail");
    const pocas = comprobarMuro(d, armadoMuroObra({ vertical: par(b20), horizontal: par(b20), horquillas: { diametro: 8, porM2: 3 } }, datos));
    expect(fila(pocas, "atado/horquillas")!.estado).toBe("fail");
    // Ø12 con 30 mm: 30 > 24, y la vertical por dentro, 42 > 24: no las pide
    const b12 = { diametro: 12, separacion: 200 };
    expect(motivoHorquillas({ vertical: par(b12), horizontal: par(b12), recubrimiento: 30 })).toBeNull();
    // Ø16 horizontal con 30 mm: 30 ≤ 32, sí
    expect(motivoHorquillas({ vertical: par(b12), horizontal: par({ diametro: 16, separacion: 200 }), recubrimiento: 30 })).toMatch(/2Ø = 32/);
    // Un refuerzo de Ø20 también
    expect(motivoHorquillas({ vertical: par(b12), horizontal: par(b12), recubrimiento: 30, refuerzos: [{ direccion: "vertical", cara: "derecha", s: [0, 1], z: [0, 1], barras: b20 }] })).toMatch(/Ø20/);
  });

  it("F29: lo propuesto lleva horquillas si y sólo si las parrillas las piden", () => {
    const datos = { recubrimiento: 30, fyk: 500 };
    for (const t of [200, 300]) {
      const p = proponerMuro(muro(t), datos);
      const pide = motivoHorquillas(armadoMuroObra(p.armado, datos));
      expect(!!p.armado.horquillas, `${t}`).toBe(!!pide);
      expect(p.comprobacion.pendientes.some((x) => /horquillas/.test(x.motivo))).toBe(false);
      expect(fila(p.comprobacion, "atado/horquillas")?.estado ?? "ok").not.toBe("fail");
    }
    expect(horquillasPara({ vertical: par({ diametro: 25, separacion: 200 }) })).toEqual({ diametro: 8, porM2: 4 });
    expect(horquillasPara({ vertical: par({ diametro: 16, separacion: 200 }) })).toEqual({ diametro: 6, porM2: 4 });
  });

  it("el dato de las horquillas se valida", () => {
    const b = { diametro: 12, separacion: 200 };
    const a: ArmadoMuro = { vertical: par(b), horizontal: par(b) };
    expect(erroresArmadoMuro({ ...a, horquillas: { diametro: 8, porM2: 4 } })).toEqual([]);
    expect(erroresArmadoMuro({ ...a, horquillas: { diametro: 7, porM2: 4 } })).toHaveLength(1);
    expect(erroresArmadoMuro({ ...a, horquillas: { diametro: 8, porM2: 0 } })).toHaveLength(1);
  });
});
