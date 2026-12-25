/**
 * Fase FA, FA3 (`docs/fem3d/fabrica.md` §13): la zapata corrida de un muro de fábrica, su aviso de la entrega
 * y sus planos.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { conFabrica, VARIANTES } from "../../../validacion/fa/variantes.ts";
import { modeloCalculo } from "../../agente/cimentacionCalculo.ts";
import type { ArmadoProyecto } from "../../agente/armaduraBase.ts";
import type { ObraProyecto } from "../../agente/obra.ts";
import { vistaAlzado } from "../../agente/render/alzado.ts";
import { capaZapatas } from "../../agente/render/modelo.ts";
import { compilar } from "../../compilador/compilar.ts";
import { Consultas } from "../../compilador/consultas.ts";
import type { ModeloFisico } from "../../compilador/fisico.ts";
import { centradorasCorridas } from "../../editor/vigasCimentacion.ts";
import { calcular } from "../../motor/calcular.ts";
import { iniciarNucleo } from "../../nucleo/index.ts";
import { juegoPlanos } from "../../planos/juego.ts";
import { vigasCimentacionPlano } from "../../planos/vigasCimentacion.ts";
import { corridasPlano } from "../../planos/zapatas.ts";
import { piezasZapatas } from "../../visor/solido.ts";
import type { ZapataCorrida } from "../armadoCorridas.ts";
import { demandasCorrida, comprobarCorrida, type CorridaComprobada, type DemandasCorrida } from "../corridas.ts";
import { datosZapata } from "../comprobar/zapatas.ts";
import { comprobarMuros } from "../muros.ts";
import { comprobarZapatas } from "../zapatas.ts";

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
const LADRILLO = { pieza: "perforado", fb: 10, fm: 5 };
const OBRA: ObraProyecto = { terreno: { tensionAdmisible: 200, balasto: 30000 } };
const PARRILLA = { transversal: { diametro: 12, separacion: 200 }, longitudinal: { diametro: 12, separacion: 200 } };

/** La zapata del muro «M», comprobada o propuesta. */
function corrida(q: Consultas, z: ZapataCorrida | undefined, op: { proponer?: boolean; obra?: ObraProyecto } = {}): CorridaComprobada {
  const r = comprobarZapatas(q, {}, op.obra ?? OBRA, { ids: ["M"], filas: true, ...(z ? { corridas: { M: z } } : {}), ...(op.proponer ? { proponer: true } : {}) });
  if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos));
  return r.valor.corridas!.find((x) => x.muro === "M")!;
}

describe("la zapata corrida de un muro de fábrica", () => {
  let interior: Consultas;
  let extremo: Consultas;
  beforeAll(() => {
    interior = consultas(conFabrica("interior", 0.24, LADRILLO));
    extremo = consultas(conFabrica("extremo", 0.24, LADRILLO));
  });
  const demandas = (q: Consultas): DemandasCorrida => {
    const r = demandasCorrida(q, "M");
    if (!r.valido) throw new Error("demandas");
    return r.valor;
  };

  it("se propone sola, cumple, y con 5 cm menos de vuelo no", () => {
    const c = corrida(interior, undefined, { proponer: true });
    expect(c.origen).toBe("propuesto");
    expect(c.pendientes).toEqual([]);
    expect(c.cumple).toBe(true);
    const z = c.zapata!;
    expect(c.tramos![0]!.modo).toBe("lineal");
    // Sin un momento apreciable en la base: la presión es la de la carga centrada
    const [D, B] = [demandas(interior), c.tramos![0]!.B];
    const peor = Math.max(...D.tramos[0]!.ventanas.flatMap((v) => D.cargas(v.porCaso, z.h!, D.geo).map((x) => x.N)));
    const centrada = (peor + 25 * B * z.h!) / B;
    expect(c.presion!.qb).toBeGreaterThanOrEqual(centrada - 1e-6);
    expect(c.presion!.qb).toBeLessThan(1.03 * centrada);
    const menos = corrida(interior, { ...z, vueloIzquierda: z.vueloIzquierda! - 0.05, vueloDerecha: z.vueloDerecha! - 0.05 });
    expect(menos.cumple).toBe(false);
  });

  it("la flexión de un vuelo flexible, a 0,25·t dentro de la cara, y no a 0,15·t", () => {
    const D = demandas(interior);
    // Sólo axil: M = q·x²/2, con x el vuelo más lo que la sección entra en el muro
    const N = 150;
    const v = Float64Array.from({ length: 3 * D.nb }, (_, i) => (i === 0 ? N / 1.35 : 0));
    const soloN: DemandasCorrida = { ...D, tramos: D.tramos.map((t) => ({ ...t, ventanas: [{ desde: 0, hasta: 1, porCaso: v }] })) };
    const z = { vueloIzquierda: 0.8, vueloDerecha: 0.8, h: 0.35, inferior: PARRILLA };
    const E = { punto: () => undefined, arranque: () => null };
    const med = (x: DemandasCorrida) => {
      const f = comprobarCorrida(x, z, datosZapata(25, {}, { tensionAdmisible: 400 }), E).filas.find((y) => y.id === "T1:flexion-derecha")!;
      return Number(/([\d,]+) kN/.exec(f.valor!)![1]!.replace(",", "."));
    };
    const { fabrica: _, ...deHormigon } = soloN;
    const q = N / 1.84;
    expect(med(soloN)).toBeCloseTo((q * (0.8 + 0.25 * 0.24) ** 2) / 2, 1);
    expect(med(deHormigon as DemandasCorrida)).toBeCloseTo((q * (0.8 + 0.15 * 0.24) ** 2) / 2, 1);
  });

  it("en una medianera, el par no puede ir al muro: ni por defecto ni escrito; sin centradoras lo dice", () => {
    const z: ZapataCorrida = { lindero: "izquierda", vueloDerecha: 0.6, h: 0.5, inferior: PARRILLA };
    expect(corrida(extremo, z).tramos![0]!.modo).toBe("lineal");
    const u = corrida(extremo, { ...z, reparto: "uniforme" });
    expect(u.cumple).toBe(false);
    expect(u.pendientes.map((x) => x.motivo).join()).toMatch(/es de fábrica y no puede tomar/);
    const p = corrida(extremo, { lindero: "izquierda" }, { proponer: true, obra: { terreno: { tensionAdmisible: 100 } } });
    expect(p.cumple).toBe(false);
    expect(p.pendientes.map((x) => x.motivo).join()).toMatch(/vigas centradoras/);
    // Con ellas, sí
    const c = corrida(extremo, { lindero: "izquierda", centradoras: { "P5-0": {}, "P5-5": {}, "P5-10": {} } }, { proponer: true });
    expect(c.pendientes).toEqual([]);
    expect(c.tramos![0]!.modo).toBe("centradoras");
    expect(c.cumple).toBe(true);
  });

  it("si tira, o con una zapata común, no cumple y dice por qué", () => {
    const D = demandas(interior);
    const tira: DemandasCorrida = { ...D, tramos: D.tramos.map((t) => ({ ...t, ventanas: t.ventanas.map((v) => ({ ...v, porCaso: v.porCaso.map((x) => -x) })) })) };
    const r = comprobarCorrida(tira, { vueloIzquierda: 0.5, vueloDerecha: 0.5, h: 0.5, inferior: PARRILLA }, datosZapata(25, {}, { tensionAdmisible: 200 }), { punto: () => undefined, arranque: () => null });
    expect(r.cumple).toBe(false);
    expect(r.pendientes.map((x) => x.motivo).join()).toMatch(/es de fábrica y tira de su zapata/);
    expect(r.filas.some((f) => /solido-|levantamiento|arranque-traccion/.test(f.id))).toBe(false);
    const comun = corrida(interior, { comun: {} }, { proponer: true });
    expect(comun.cumple).toBe(false);
    expect(comun.pendientes.map((x) => x.motivo).join()).toMatch(/como una caja/);
  });

  it("también en el cálculo, sobre el terreno: asienta, baja lo mismo y se comprueba a lo largo", () => {
    const f = conFabrica("interior", 0.24, LADRILLO);
    for (const base of ["empotrado", "articulado"] as const) {
      const modelo = { ...f, muros: f.muros!.map((w) => ({ ...w, base })) } as ModeloFisico;
      const zapatasCorridas = { M: { vueloIzquierda: 0.4, vueloDerecha: 0.4, h: 0.5, inferior: PARRILLA } };
      const armado: ArmadoProyecto = { cimentacionEnCalculo: { balasto: 30000 }, zapatasCorridas };
      const mc = modeloCalculo({ modelo, armado, obra: OBRA });
      expect(mc.cimentacion!.muros.has("M")).toBe(true);
      // La zapata lleva siempre su barra: la fábrica no reparte a lo largo
      expect(mc.modelo.muros![0]!.cimentacion!.seccion).toBeDefined();
      const q = consultas(mc.modelo);
      const t = q.terrenoMuro("M");
      if (!t.valido) throw new Error("terreno");
      expect(t.valor.N[0]!).toBeGreaterThan(0);
      const suma = (c: Consultas) => c.casos[0]!.reacciones.reduce((a, x, i) => (i % 6 === 2 ? a + x : a), 0);
      expect(Number.isFinite(suma(q))).toBe(true);
    }
  });

  it("la entrega sin escribir avisa sólo si el forjado llega por un lado", () => {
    const avisa = (q: Consultas, entrega?: number) => {
      const r = comprobarMuros(q, {}, undefined, entrega ? { fabrica: { muros: { M: { entrega } } } } : {});
      if (!r.valido) throw new Error("muros");
      return r.diagnosticos.some((d) => d.codigo === "comprobacion/fabrica-entrega");
    };
    expect([avisa(extremo), avisa(extremo, 200), avisa(interior)]).toEqual([true, false, false]);
  });
});

describe("la fábrica en los dibujos y en los planos", () => {
  const modelo = VARIANTES[1]!.fisico;
  const zapatasCorridas = { M: { vueloIzquierda: 0.4, vueloDerecha: 0.4, h: 0.5, inferior: PARRILLA } };

  it("en el alzado va con su estilo", () => {
    const e = vistaAlzado(modelo, { desde: [5, 0], hasta: [5, 10] }, { huella: "" });
    const estilos = e.primitivas.flatMap((p) => (p.tipo === "poligono" && p.objeto === "M" ? [p.estilo] : []));
    expect(estilos).toContain("fabrica-alzado");
    expect(estilos).not.toContain("muro-alzado");
  });

  it("las vigas centradoras de su zapata se dibujan del muro al pilar, en planta, en 3D y en sus láminas, sin tocar lo demás", () => {
    // El muro va por x = 0 (24 cm) y P5-5 está a 5 m: con 0,50 de vuelo, de 0,62 a la cara de la zapata del pilar
    const f = VARIANTES[0]!.fisico;
    const viga = { b: 0.4, h: 0.4, armado: { inferior: { n: 3, diametro: 12 }, superior: { n: 4, diametro: 16 }, cercos: { diametro: 6, ramas: 2, separacion: 200 } } };
    const armado = {
      zapatas: { "P5-5": { B: 2, L: 2, h: 0.5 } },
      zapatasCorridas: { M: { lindero: "izquierda", vueloIzquierda: 0, vueloDerecha: 0.5, h: 0.5, inferior: PARRILLA, centradoras: { "P5-5": viga } } },
    } as unknown as ArmadoProyecto;
    const [g, ...mas] = centradorasCorridas(f, armado);
    expect(mas).toEqual([]);
    expect(g!.eje).toEqual([[0, 5], [5, 5]]);
    expect(g!.banda.map((p) => p.map((x) => Math.round(1e6 * x) / 1e6))).toEqual([[0.62, 4.8], [4, 4.8], [4, 5.2], [0.62, 5.2]]);
    expect([g!.fuera[0], g!.fuera[1]]).toEqual([0.12, 1]);
    // En planta se elige la zapata del muro, y su rótulo lleva la sección
    const c = capaZapatas(f, f.muros![0]!.desde, armado.zapatas!, undefined, undefined, armado.zapatasCorridas);
    const t = c.primitivas.find((p) => p.tipo === "texto" && p.texto.startsWith("M–P5-5"));
    expect(t).toMatchObject({ texto: "M–P5-5 · 0,4 × 0,4", objeto: "M/ZK" });
    // En 3D va con la zapata de su muro: 6 caras más y ninguna pieza nueva
    const sin = { ...armado.zapatasCorridas!.M!, centradoras: undefined } as ZapataCorrida;
    const [con3, sin3] = [armado.zapatasCorridas!, { M: sin }].map((z) => piezasZapatas(f, armado.zapatas!, undefined, undefined, z));
    expect(con3!.map((p) => p.id)).toEqual(sin3!.map((p) => p.id));
    const caras = (ps: typeof con3) => ps!.find((p) => p.id === "M/ZK")!.caras.length;
    expect(caras(con3) - caras(sin3)).toBe(6);
    // Y en los planos, con su despiece: las barras no se salen de la zapata del muro
    const v = vigasCimentacionPlano(f, armado, OBRA);
    expect(v.vigas.map((x) => [x.titulo, x.portico.apoyos[0]!.caras])).toEqual([["Viga centradora de la zapata de M a P5-5", [-0.12, 0.62]]]);
    expect(v.sin).toEqual([]);
    expect(v.datos.get("M–P5-5")!.pieza).toBe("zapata corrida M");
  });

  it("el replanteo la raya a través y lo dice en los símbolos; su zapata va sin esperas; los datos generales dan la fábrica", () => {
    const j = juegoPlanos({ modelo, armado: { zapatasCorridas } });
    const ls = j.laminas.filter((x) => x.tipo === "replanteo");
    const angulos = ls.flatMap((l) => l.ventanas[0]!.dibujo.primitivas.flatMap((q) => (q.tipo === "rayado" && q.de?.tipo === "pieza" && q.de.id === "M" ? [((q.angulo % 180) + 180) % 180] : [])));
    // El muro va según Y: sus juntas, según X
    expect(angulos.length).toBeGreaterThan(0);
    for (const a of angulos) expect(Math.min(a, 180 - a)).toBeLessThan(1e-9);
    const todo = JSON.stringify(j.laminas);
    expect(todo).toContain("Muro de carga de ladrillo o de bloque");
    expect(todo).toContain("Muros de carga de fábrica");
    expect(todo).toMatch(/γM = 2,5/);
    expect(j.laminas.some((l) => l.tipo === "muros")).toBe(false);
    const { corridas, sin } = corridasPlano(modelo, { zapatasCorridas }, undefined);
    expect(sin).toEqual([]);
    expect(corridas[0]!.secciones[0]!.esperas).toEqual([]);
  });
});
