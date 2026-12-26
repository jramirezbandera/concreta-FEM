/**
 * CO5-j (`docs/fem3d/comprobaciones.md` §8.35): las vigas de cimentación, centradoras y de atado.
 *
 * - La estática de la centradora: su momento en la cara de la zapata es su cortante por el brazo hasta
 *   el pilar interior, y el cortante es la descarga de ELU de la zapata excéntrica.
 * - Lo que se le da al módulo de vigas: tres zonas entre las caras de las zapatas, con el momento
 *   lineal hasta cero en el eje del pilar interior.
 * - El axil de atado (NCSE-02 §4.3.2): la tracción con todo el acero y la compresión con la sección, a
 *   mano; sin situación sísmica, una fila informativa.
 * - Lo propuesto cumple y, con un puesto menos en cualquier armadura, no.
 * - La zapata del pilar interior, «con y sin» la descarga: nunca sale mejor que sin centradoras, y sus
 *   cargas son las suyas más las descargadas.
 * - CO5-j6: la descarga por caso base, combinada, es la del módulo; con el sismo, el pilar interior y
 *   sus descargas van con una sola amplitud, y nunca le quitan más axil que la suma de las pésimas.
 * - En el edificio: todas las centradoras se proponen y cumplen; lo propuesto, comprobado como del
 *   proyecto, da lo mismo; sin su viga en el proyecto, se dice; las de atado y el aviso de las dos
 *   direcciones, con el sismo.
 * - El dato: lo que no vale es error, y sigue a sus pilares en el editor.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { OBRA, ZAPATAS_BORDE } from "../../validacion/co/medirCentradoras.ts";
import { edificioZapatas, sintetica } from "../../validacion/co/modelosZapatas.ts";
import { comprobarArmado, seguirZapatas } from "../agente/armaduraBase.ts";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { erroresVigaCimentacion, type ArmadoVanoViga, type VigaCimentacion } from "./armado.ts";
import { tablaBarras, tablaCercos } from "./armar/vigas.ts";
import { comprobarZapata, datosZapata, descargasPorCaso, type ZapataCompleta } from "./comprobar/zapatas.ts";
import { demandasZapata, type CargaZapata } from "./demandas/zapatas.ts";
import { getBarArea } from "./concreta/data/rebar.ts";
import { getConcrete, getFyd } from "./concreta/data/materials.ts";
import { comprobarVigaCimentacion, datosAtado, proponerVigaCimentacion, vanoDe, type DemandasVigaCimentacion } from "./vigasAtado.ts";
import { armadoPropuestoVigasCimentacion, armadoPropuestoZapatas, comprobarZapatas, conDescargas } from "./zapatas.ts";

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

const carga = (comb: string, situacion: CargaZapata["situacion"], N: number, o: Partial<CargaZapata> = {}): CargaZapata => ({ comb, situacion, N, Hx: 0, Hy: 0, Mx: 0, My: 0, ...o });
const DATOS = datosZapata(25, { recubrimientoZapatas: 50 }, { tensionAdmisible: 250, pesoEspecifico: 18, rozamiento: 0.5, tierras: 0 });
const MEDIANERA: ZapataCompleta = { B: 1.8, L: 2.4, h: 0.7, linderos: ["-x"], centradoras: ["P2"], inferior: { x: { diametro: 16, separacion: 150 }, y: { diametro: 16, separacion: 150 } } };
const ARMADO: ArmadoVanoViga = { inferior: { n: 3, diametro: 16 }, superior: { n: 5, diametro: 20 }, cercos: { diametro: 8, separacion: 200 } };

/** Una medianera con N = 600 (característica) y 850 (ELU), y su centradora a un pilar a 5 m. */
function medianera() {
  const D = sintetica([carga("G1", "GEO", 600)], [carga("E1", "ELU-PT", 850)], { cx: 0.4, cy: 0.4 });
  const c = comprobarZapata(D, MEDIANERA, DATOS, [{ id: "P2", punto: [5, 0] }]);
  return { D, c, cen: c.centradoras[0]! };
}

describe("CO5-j: la viga centradora", () => {
  it("su estática: el cortante es la descarga de ELU y el momento en la cara, el cortante por el brazo", () => {
    const { cen } = medianera();
    // La medianera: el pilar a 0,2 del lindero, la zapata centrada a 0,9: e = 0,7; R = N/(1 − e/ℓ), ΔN = R·e/ℓ
    const [e, luz] = [MEDIANERA.B / 2 - 0.2, 5];
    const dN = (N: number) => ((N / (1 - e / luz)) * e) / luz;
    expect(cen.Vd).toBeCloseTo(dN(850), 9);
    expect(cen.dCara).toBeCloseTo(MEDIANERA.B - 0.2, 12);
    expect(cen.superior).toMatchObject({ comb: "E1" });
    expect(cen.superior!.Md).toBeCloseTo(dN(850) * (luz - (MEDIANERA.B - 0.2)), 9);
    expect(cen.inferior).toBeUndefined();
    // La descarga por combinación: característica y de cálculo, positiva (levanta el pilar interior)
    expect(cen.descarga!.geo.G1![0]).toBeCloseTo(dN(600), 9);
    expect(cen.descarga!.elu.E1).toEqual([cen.Vd, cen.Vd]);
  });

  it("lo que se le da al módulo de vigas: tres zonas entre las caras, con el momento lineal hasta el pilar interior", () => {
    const { cen } = medianera();
    const d: DemandasVigaCimentacion = { id: "VC1", de: "P1", a: "P2", tipo: "centradora", luz: 5, caraDe: cen.dCara!, caraA: 0.8, centradora: cen, conCp: false, axil: null, pendientes: [] };
    const v = vanoDe(d);
    if ("motivo" in v) throw new Error(v.motivo);
    expect([v.desde, v.hasta]).toEqual([cen.dCara, 4.2]);
    expect(v.zonas.map((z) => z.zona)).toEqual(["inicio", "centro", "fin"]);
    for (const z of v.zonas) {
      expect(z.positivo.valor).toBe(0);
      expect(z.cpNegativo).toBeNull();
      if (z.zona === "inicio") continue;
      // Tracción arriba (My < 0): el momento de la cara por (ℓ − s)/(ℓ − dCara)
      expect(z.negativo.valor).toBeCloseTo((-cen.superior!.Md * (5 - z.desde)) / (5 - cen.dCara!), 9);
      expect(z.negativo.valor).toBeCloseTo(-cen.Vd! * (5 - z.desde), 9);
      expect(z.cortante.valor).toBe(cen.Vd);
    }
    // El arranque, con los de dentro de la zapata: el máximo donde se anula el cortante, R·e (el pilar no tiene momento)
    // menos lo que falta hasta ese punto, y el mayor cortante en la cara interior del pilar (y = 0,2)
    const R = 850 + cen.Vd!;
    const y0 = (850 * MEDIANERA.B) / R - 0.2;
    expect(v.zonas[0]!.negativo.valor).toBeCloseTo(-(850 * y0 - (R * (y0 + 0.2) ** 2) / (2 * MEDIANERA.B)), 6);
    expect(v.zonas[0]!.cortante.valor).toBeCloseTo(850 - (R * 0.4) / MEDIANERA.B, 9);
    // Dos zapatas que se tocan no dejan viga
    expect(vanoDe({ ...d, caraA: 3.5 })).toMatchObject({ motivo: expect.stringContaining("no queda viga") });
  });

  it("sin combinaciones de ELS la fisuración queda pendiente; con ellas se comprueba", () => {
    const { cen } = medianera();
    const d: DemandasVigaCimentacion = { id: "VC1", de: "P1", a: "P2", tipo: "centradora", luz: 5, caraDe: cen.dCara!, caraA: 0.8, centradora: cen, conCp: false, axil: null, pendientes: [] };
    const sin = comprobarVigaCimentacion(d, 0.4, 0.7, 25, ARMADO, { recubrimientoZapatas: 50 });
    expect(sin.cumple).toBe(false);
    expect(sin.pendientes.map((p) => p.motivo).join()).toContain("fisuración");
    const con = comprobarVigaCimentacion({ ...d, conCp: true, centradora: { ...cen, cpSuperior: { Vd: cen.Vd! / 1.5, Md: cen.superior!.Md / 1.5, comb: "CP1" } } }, 0.4, 0.7, 25, ARMADO, { recubrimientoZapatas: 50 });
    expect(con.pendientes).toEqual([]);
    expect(con.filas.find((f) => f.id === "inicio/sup-cracking")).toMatchObject({ comb: "CP1", grupo: "superior" });
    expect(con.filas.find((f) => f.id === "inicio/sup-bending")).toMatchObject({ comb: "E1", grupo: "superior" });
    expect(con.filas.find((f) => f.id === "inicio/shear")).toMatchObject({ grupo: "cercos" });
    // La cara inferior no tracciona, pero lleva su mínima
    expect(con.filas.find((f) => f.id === "minimos/inf-as-min")).toMatchObject({ grupo: "inferior" });
    expect(con.filas.find((f) => f.id === "atado-axil")).toMatchObject({ informativa: true, estado: "neutral" });
  });
});

describe("CO5-j: la viga de atado", () => {
  const riostra = (N: number | null): DemandasVigaCimentacion => ({ id: "R1", de: "P1", a: "P2", tipo: "atado", luz: 5, caraDe: 0.8, caraA: 0.8, conCp: true, axil: N === null ? null : { valor: N, comb: "S1", pilar: "P2" }, pendientes: [] });

  it("el axil de la NCSE-02 §4.3.2, a mano: la tracción con todo el acero y la compresión con la sección", () => {
    const a: ArmadoVanoViga = { inferior: { n: 2, diametro: 16 }, superior: { n: 2, diametro: 16 }, cercos: { diametro: 8, separacion: 200 } };
    const c = comprobarVigaCimentacion(riostra(150), 0.4, 0.4, 25, a, { recubrimientoZapatas: 50 });
    const As = 4 * getBarArea(16);
    const fyd = getFyd(500);
    const t = c.filas.find((f) => f.id === "atado-traccion")!;
    expect(t.aprovechamiento).toBeCloseTo(150 / ((As * fyd) / 1000), 9);
    expect(t).toMatchObject({ comb: "S1", articulo: expect.stringContaining("NCSE-02 §4.3.2") });
    const k = c.filas.find((f) => f.id === "atado-compresion")!;
    expect(k.aprovechamiento).toBeCloseTo(150 / ((getConcrete(25).fcd * (400 * 400 - As) + Math.min(fyd, 400) * As) / 1000), 9);
    expect(k.grupo).toBe("seccion");
    // Con más axil del que resiste el acero, falla la tracción y lo dice su grupo
    const mucho = comprobarVigaCimentacion(riostra(400), 0.4, 0.4, 25, a, { recubrimientoZapatas: 50 });
    expect(mucho.cumple).toBe(false);
    expect(mucho.filas.find((f) => f.id === "atado-traccion")).toMatchObject({ estado: "fail" });
  });

  it("lo propuesto cumple y, con un puesto menos en cualquier armadura, no; sin sismo, sus mínimos", () => {
    for (const N of [null, 150, 600]) {
      const d = riostra(N);
      const p = proponerVigaCimentacion(d, { de: "P1", a: "P2" }, 25, { recubrimientoZapatas: 50 });
      expect(p.viga, String(N)).not.toBeNull();
      const { b, h, armado } = p.viga!;
      expect(comprobarVigaCimentacion(d, b, h, 25, armado, { recubrimientoZapatas: 50 }).cumple).toBe(true);
      const rec = datosAtado({ recubrimientoZapatas: 50 }).recubrimiento!;
      const [barras, cercos] = [tablaBarras(1000 * b, rec), tablaCercos(1000 * b, rec)];
      const puesto = { inferior: barras.findIndex((x) => x.n === armado.inferior.n && x.diametro === armado.inferior.diametro), superior: barras.findIndex((x) => x.n === armado.superior.n && x.diametro === armado.superior.diametro), cercos: cercos.findIndex((x) => x.diametro === armado.cercos.diametro && x.separacion === armado.cercos.separacion && x.ramas === armado.cercos.ramas) };
      for (const g of ["inferior", "superior", "cercos"] as const) {
        if (puesto[g] === 0) continue;
        const menos: ArmadoVanoViga = { ...armado, [g]: g === "cercos" ? cercos[puesto.cercos - 1]! : barras[puesto[g] - 1]! };
        expect(comprobarVigaCimentacion(d, b, h, 25, menos, { recubrimientoZapatas: 50 }).cumple, `${String(N)} ${g}`).toBe(false);
      }
    }
    // La sección del proyecto se respeta
    const fija = proponerVigaCimentacion(riostra(150), { de: "P1", a: "P2", b: 0.5, h: 0.6, material: "H" }, 25);
    expect(fija.viga).toMatchObject({ b: 0.5, h: 0.6, material: "H" });
  });
});

describe("CO5-j: la zapata del pilar interior, con y sin la descarga", () => {
  it("a sus cargas se añaden las descargadas, con la mínima y la máxima de su combinación", () => {
    const D = sintetica([carga("G1", "GEO", 500), carga("G2", "GEO", 400)], [carga("E1", "ELU-PT", 700)]);
    const X = conDescargas(D, [{ geo: { G1: [30, 50] }, elu: { E1: [-10, 80] } }, { geo: { G1: [5, 5] }, elu: {} }]).cargas(0.6);
    expect(X.geo.map((c) => [c.comb, c.N])).toEqual([["G1", 500], ["G2", 400], ["G1", 465], ["G1", 445]]);
    expect(X.elu.map((c) => [c.comb, c.N])).toEqual([["E1", 700], ["E1", 710], ["E1", 620]]);
    expect(conDescargas(D, [])).toBe(D);
  });

  it("nunca sale mejor que sin centradoras", () => {
    const D = sintetica([carga("G1", "GEO", 500, { Hx: 60, My: 80 })], [carga("E1", "ELU-PT", 700, { Hx: 85, My: 110 })]);
    const z: ZapataCompleta = { B: 1.8, L: 1.8, h: 0.5, inferior: { x: { diametro: 12, separacion: 150 }, y: { diametro: 12, separacion: 150 } } };
    const sin = comprobarZapata(D, z, DATOS);
    const con = comprobarZapata(conDescargas(D, [{ geo: { G1: [120, 120] }, elu: { E1: [170, 170] } }]), z, DATOS);
    for (const f of sin.filas) expect(con.filas.find((x) => x.id === f.id)!.aprovechamiento, f.id).toBeGreaterThanOrEqual(f.aprovechamiento - 1e-12);
    // El vuelco y el deslizamiento, peores con el pilar descargado
    for (const id of ["overturn-x", "sliding"]) expect(con.filas.find((x) => x.id === id)!.aprovechamiento).toBeGreaterThan(sin.filas.find((x) => x.id === id)!.aprovechamiento);
  });
});

describe("CO5-j6: la descarga, por caso base y combinada con la carga del pilar interior", () => {
  it("es la del módulo: combinada con los factores de cada combinación da su descarga (con el pilar y la zapata girados)", () => {
    const q = consultas(edificioZapatas());
    const D2 = demandasZapata(q, "P2");
    const D5 = demandasZapata(q, "P5");
    if (!D2.valido || !D5.valido) throw new Error("demandas");
    const otros = [{ id: "P5", punto: [D5.valor.punto[0], D5.valor.punto[1]] as [number, number] }];
    const z: ZapataCompleta = { ...ZAPATAS_BORDE.P2!, B: 2.2, L: 3.1, h: 0.8, inferior: { x: { diametro: 16, separacion: 150 }, y: { diametro: 16, separacion: 150 } } };
    const c = comprobarZapata(D2.valor, z, DATOS, otros);
    const casos = descargasPorCaso(D2.valor, z, DATOS, otros)!.get("P5")!;
    const d = c.centradoras.find((x) => x.pilar === "P5")!.descarga!;
    const combs = q.combinaciones({ situaciones: ["GEO", "ELU-PT"] });
    if (!combs.valido) throw new Error("combinaciones");
    let vistas = 0;
    for (const cb of combs.valor) {
      const v = d[cb.situacion === "GEO" ? "geo" : "elu"][cb.id];
      if (!v) continue;
      vistas++;
      const x = q.combinar(casos, 1, cb.factores)[0]!;
      expect(v[0], cb.id).toBeCloseTo(x, 9);
      expect(v[1], cb.id).toBeCloseTo(x, 9);
    }
    expect(vistas).toBeGreaterThan(10);
    // Las cargas del pilar interior con la descarga: su axil, caso a caso, menos el de la viga
    const con = conDescargas(D5.valor, [{ ...d, casos }]).cargas(0.7);
    const sin = D5.valor.cargas(0.7);
    expect(con.geo.slice(0, sin.geo.length)).toEqual(sin.geo);
    sin.geo.forEach((x, i) => {
      const y = con.geo[sin.geo.length + i]!;
      expect(y.comb).toBe(x.comb);
      expect(y.N).toBeCloseTo(x.N - d.geo[x.comb]![0], 9);
      expect([y.Mx, y.My, y.Hx, y.Hy]).toEqual([x.Mx, x.My, x.Hx, x.Hy]);
    });
  }, 120_000);

  it("con el sismo, una sola amplitud para el pilar y sus descargas: nunca más descarga que sumando las pésimas de cada viga", () => {
    const q = consultas(edificioZapatas({ sismo: true }));
    const D2 = demandasZapata(q, "P2");
    if (!D2.valido) throw new Error("demandas");
    const ida = (e: "P1" | "P3") => {
      const De = demandasZapata(q, e);
      if (!De.valido) throw new Error("demandas");
      const otros = [{ id: "P2", punto: [D2.valor.punto[0], D2.valor.punto[1]] as [number, number] }, { id: e === "P1" ? "P4" : "P6", punto: [6, e === "P1" ? 0 : 12] as [number, number] }];
      const z: ZapataCompleta = { ...ZAPATAS_BORDE[e]!, B: 1.95, L: 2.05, h: 0.8, inferior: { x: { diametro: 12, separacion: 100 }, y: { diametro: 16, separacion: 200 } } };
      const c = comprobarZapata(De.valor, z, DATOS, otros);
      return { ...c.centradoras.find((x) => x.pilar === "P2")!.descarga!, casos: descargasPorCaso(De.valor, z, DATOS, otros)!.get("P2")! };
    };
    const ds = [ida("P1"), ida("P3")];
    const nueva = conDescargas(D2.valor, ds).cargas(0.8);
    const vieja = conDescargas(D2.valor, ds.map(({ casos: _c, ...d }) => d)).cargas(0.8);
    const sin = D2.valor.cargas(0.8);
    // Las descargadas: en cada combinación sísmica, la menor compresión no baja de la de antes
    const menor = (l: readonly { comb: string; N: number }[], comb: string) => Math.min(...l.filter((x) => x.comb === comb).map((x) => x.N));
    let sismicas = 0;
    for (const comb of new Set(sin.geo.filter((x) => x.pesimos).map((x) => x.comb))) {
      sismicas++;
      expect(menor(nueva.geo, comb), comb).toBeGreaterThanOrEqual(menor(vieja.geo, comb) - 1e-9);
    }
    expect(sismicas).toBeGreaterThan(0);
    // Y sin sismo, lo mismo que antes (la mínima y la máxima de una combinación lineal son la misma)
    for (const comb of new Set(sin.geo.filter((x) => !x.pesimos).map((x) => x.comb))) expect(menor(nueva.geo, comb), comb).toBeCloseTo(menor(vieja.geo, comb), 9);
  }, 120_000);
});

describe("CO5-j: las vigas de cimentación de un proyecto", () => {
  it("con viento: las centradoras se proponen y cumplen, y lo propuesto, comprobado como del proyecto, da lo mismo", () => {
    const q = consultas(edificioZapatas());
    const p = comprobarZapatas(q, ZAPATAS_BORDE, OBRA, { proponer: true });
    if (!p.valido) throw new Error("zapatas");
    expect(p.valor.resumen).toMatchObject({ zapatas: 9, cumplen: 9 });
    expect(p.valor.resumenVigas).toEqual({ vigas: 12, centradoras: 12, cumplen: 12, noCumplen: 0, sinViga: 0 });
    expect(p.valor.vigas!.map((v) => v.id)).toEqual(Array.from({ length: 12 }, (_, i) => `VC${i + 1}`));
    expect(p.valor.vigas!.every((v) => v.origen === "propuesto" && v.tipo === "centradora" && v.axil === undefined && v.cortante! > 0 && v.libre > 0 && v.libre < v.luz)).toBe(true);
    // La zapata central recibe cuatro; las de medianera, las de sus dos esquinas
    const de = (id: string) => (p.valor.zapatas.find((z) => z.pilar === id)!.descargas ?? []).map((d) => d.de);
    expect(de("P5")).toEqual(["P2", "P4", "P6", "P8"]);
    expect(de("P2")).toEqual(["P1", "P3"]);
    expect(de("P1")).toEqual([]);
    expect(p.diagnosticos.map((d) => d.codigo)).toEqual(["comprobacion/vigas-cimentacion-hipotesis"]);
    // Como del proyecto
    const zapatas = armadoPropuestoZapatas(p.valor, ZAPATAS_BORDE);
    const vigas = armadoPropuestoVigasCimentacion(p.valor, undefined);
    expect(comprobarArmado({ zapatas, vigasCimentacion: vigas }, q.fisico)).toEqual([]);
    const c = comprobarZapatas(q, zapatas, OBRA, { vigas });
    if (!c.valido) throw new Error("zapatas");
    expect(c.valor.zapatas.map((z) => [z.pilar, z.cumple, z.aprovechamiento])).toEqual(p.valor.zapatas.map((z) => [z.pilar, z.cumple, z.aprovechamiento]));
    expect(c.valor.vigas!.map((v) => [v.id, v.origen, v.cumple, v.aprovechamiento, v.texto])).toEqual(p.valor.vigas!.map((v) => [v.id, "proyecto", v.cumple, v.aprovechamiento, v.texto]));
    // Sin las vigas en el proyecto, las centradoras no se dan por comprobadas, y se dice
    const s = comprobarZapatas(q, zapatas, OBRA);
    if (!s.valido) throw new Error("zapatas");
    expect(s.valor.resumenVigas).toMatchObject({ vigas: 12, cumplen: 0, sinViga: 12 });
    expect(s.diagnosticos.map((d) => d.codigo)).toContain("comprobacion/sin-viga-cimentacion");
    // Con un pilar dado: su zapata (con las descargas de las que no se piden) y sus vigas
    const uno = comprobarZapatas(q, zapatas, OBRA, { vigas, ids: ["P5"], filas: true });
    if (!uno.valido) throw new Error("zapatas");
    expect(uno.valor.zapatas.map((z) => z.pilar)).toEqual(["P5"]);
    expect(uno.valor.zapatas[0]!.aprovechamiento).toBe(c.valor.zapatas.find((z) => z.pilar === "P5")!.aprovechamiento);
    expect(uno.valor.vigas!.map((v) => `${v.de}→${v.a}`)).toEqual(["P2→P5", "P4→P5", "P6→P5", "P8→P5"]);
    expect(uno.valor.vigas![0]!.filas!.some((f) => f.id === "inicio/sup-bending")).toBe(true);
  }, 120_000);

  it("con el sismo: las de atado llevan el axil de la base de sus pilares, y una zapata sin atar en dos direcciones se avisa", () => {
    const q = consultas(edificioZapatas({ sismo: true }));
    const vigas: Record<string, VigaCimentacion> = { R1: { de: "P1", a: "P2" }, R2: { de: "P2", a: "P5" } };
    const p = comprobarZapatas(q, undefined, OBRA, { proponer: true, vigas });
    if (!p.valido) throw new Error("zapatas");
    expect(p.valor.vigas!.map((v) => [v.id, v.tipo, v.origen, v.cumple])).toEqual([["R1", "atado", "propuesto", true], ["R2", "atado", "propuesto", true]]);
    for (const v of p.valor.vigas!) {
      expect(v.axil!.valor).toBeGreaterThan(0);
      expect([v.de, v.a]).toContain(v.axil!.pilar);
      expect(v.axil!.comb).toBeTruthy();
      expect(v.cortante).toBeUndefined();
    }
    // P2 tiene dos direcciones (a P1 según y, a P5 según x); los demás, no
    const aviso = p.diagnosticos.find((d) => d.codigo === "comprobacion/zapatas-sin-atar")!;
    expect(aviso.ids).toEqual(["P1", "P3", "P4", "P5", "P6", "P7", "P8", "P9"]);
  }, 120_000);
});

describe("CO5-j: la viga de cimentación como dato", () => {
  it("lo que no vale es error, y sigue a sus pilares y a su material en el editor", () => {
    expect(erroresVigaCimentacion({ de: "P1", a: "P2" })).toEqual([]);
    expect(erroresVigaCimentacion({ de: "P1", a: "P1" })[0]).toContain("consigo mismo");
    expect(erroresVigaCimentacion({ de: "P1", a: "P2", b: 0.4 })[0]).toContain("b y h");
    expect(erroresVigaCimentacion({ de: "P1", a: "P2", armado: ARMADO }).join()).toContain("no tiene sección");
    expect(erroresVigaCimentacion({ de: "P1", a: "P2", b: 0.4, h: 0.5, armado: { ...ARMADO, inferior: { n: 1, diametro: 16 } } }).join()).toContain("armadura inferior");
    const f = edificioZapatas();
    const cod = (v: Record<string, VigaCimentacion>) => comprobarArmado({ vigasCimentacion: v }, f).map((d) => d.mensaje);
    expect(cod({ R1: { de: "P1", a: "P2" }, R2: { de: "P2", a: "P1" } }).join()).toContain("dos vigas de cimentación entre");
    expect(cod({ R1: { de: "P1", a: "PX" } }).join()).toContain("no es un pilar del modelo");
    expect(cod({ R1: { de: "P1", a: "P2", material: "X" } }).join()).toContain("no es un hormigón del modelo");
    // Renombrar P2 y borrar P3: la de P1–P2 pasa a P1–P20 y la de P3 desaparece
    const despues = { ...f, pilares: f.pilares!.filter((p) => p.id !== "P3").map((p) => (p.id === "P2" ? { ...p, id: "P20" } : p)) };
    const s = seguirZapatas({ vigasCimentacion: { R1: { de: "P1", a: "P2", b: 0.4, h: 0.5 }, R2: { de: "P3", a: "P6" } } }, new Map([["P2", "P20"]]), f, despues);
    expect(s).toEqual({ vigasCimentacion: { R1: { de: "P1", a: "P20", b: 0.4, h: 0.5 } } });
  });
});
