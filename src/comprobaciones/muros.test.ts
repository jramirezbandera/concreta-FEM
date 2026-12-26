/**
 * Fase MU3 (`docs/fem3d/muros.md` §6, criterio 4, y §10): comprobar y proponer el armado de los muros.
 *
 * - Frente al oráculo independiente `validacion/mu/oraculo_muro.py` (Python sin dependencias; el JSON
 *   congelado lo escribe ese script): el momento resistente de la franja con su axil, el pandeo por la
 *   curvatura nominal, VRd,c sin cercos con σcp y el cortante en el plano de un machón. Cada uno, con
 *   una demanda igual a la capacidad del oráculo, da un aprovechamiento de 1.
 * - La frontera de los pares (M, N): comprobar sólo los suyos da lo mismo que comprobarlos todos.
 * - En el muestrario: lo propuesto cumple, un puesto menos en cualquier armadura no, y comprobar lo
 *   propuesto como armado del proyecto da las mismas filas.
 * - El armado como dato: sus errores, y que sigue al muro renombrado y se va con el borrado.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { comprobarArmado, seguirMuros } from "../agente/armaduraBase.ts";
import { leerProyecto } from "../agente/proyecto.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import type { FranjaMuro } from "../compilador/franjasMuros.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { consultasMU3, MODELOS_CONGELADOS_MU3 } from "../../validacion/mu/congelarMuros.ts";
import { areaBarrasMuro, armadoDintelParrilla, erroresArmadoMuro, type ArmadoMuro, type BarrasMuro, type CaraMuro, type DireccionMuro } from "./armadoMuros.ts";
import { calcRCBeam } from "./concreta/lib/calculations/rcBeams.ts";
import { DIAMETROS_REFUERZO, proponerMuro, TABLA_BASE } from "./armar/muros.ts";
import { armadoMuroObra, bielasTirantesDintel, capacidadFranja, comprobarMuro } from "./comprobar/muros.ts";
import { getBarArea } from "./concreta/data/rebar.ts";
import { beamMNCapacity } from "./concreta/lib/calculations/rcBeamMN.ts";
import { demandasMuro, frontera, type DemandasMuro, type EstacionMuro, type PuntoMN } from "./demandas/muros.ts";
import { comprobarMuros } from "./muros.ts";

const RAIZ = join(import.meta.dirname, "..", "..");

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));
});

interface CasoOraculo {
  id: string;
  t: number;
  fck: number;
  fyk: number;
  r: number;
  vertical: Record<CaraMuro, [number, number]>;
  horizontal: Record<CaraMuro, [number, number]>;
  flexion: { direccion: DireccionMuro; traccion: CaraMuro; N: number; MRd: number }[];
  pandeo: { traccion: CaraMuro; Lk: number; N: number; M: number; Md: number; MRd: number }[];
  cortante: { direccion: DireccionMuro; traccion: CaraMuro; nTraccion: number; VRdc: number }[];
  machon: { L: number; N: number; VRd: number }[];
  machonFlexion: { L: number; N: number; Mz: number; MRd: number }[];
  machonPilar: { L: number; N: number; Mz: number; My: number; Lk: number; util: number; MEdy: number }[];
  granCanto: { luz: number; canto: number; M: number; V: number; z: number; T: number; TRd: number; VRdBiela: number; VRdCercos: number }[];
}

const { casos } = JSON.parse(readFileSync(join(RAIZ, "validacion", "mu", "oraculo-muro.json"), "utf8")) as { casos: CasoOraculo[] };

const barras = ([diametro, separacion]: [number, number]): BarrasMuro => ({ diametro, separacion });
const armadoDe = (c: CasoOraculo): ArmadoMuro => ({
  vertical: { izquierda: barras(c.vertical.izquierda), derecha: barras(c.vertical.derecha) },
  horizontal: { izquierda: barras(c.horizontal.izquierda), derecha: barras(c.horizontal.derecha) },
});

/** Una franja de un muro de mentira con una estación, sus pares y lo demás vacío. */
function una(c: CasoOraculo, direccion: DireccionMuro, e: Partial<EstacionMuro>, plantas: DemandasMuro["plantas"] = [], machones: DemandasMuro["machones"] = []): DemandasMuro {
  const franja: FranjaMuro = { id: `W:T1:${direccion === "vertical" ? "V" : "H"}1`, muro: "W", tramo: 0, direccion, t0: 0, t1: 1, ancho: 1, l0: 0, l1: 3 };
  const estacion: EstacionMuro = { franja: franja.id, indice: 0, l: 1, tipo: "paso", lado: 0, s: 0.5, z: 1, izquierda: [], derecha: [], mIzquierda: 0, mDerecha: 0, combIzquierda: "", combDerecha: "", v: 0, combV: "", nTraccion: -Infinity, cpIzquierda: 0, cpDerecha: 0, nCp: 0, ...e };
  return { muro: "W", espesor: c.t / 1000, material: { id: "HA", tipo: "hormigon", fck: c.fck }, plantas, franjas: [{ franja, estaciones: [estacion], sinValor: 0 }], machones, combinaciones: 1, sinELS: true, betaUno: true };
}

const obra = (c: CasoOraculo) => armadoMuroObra(armadoDe(c), { fyk: c.fyk, recubrimiento: c.r });

describe("MU3: frente al oráculo independiente", () => {
  it("el momento resistente de la franja con su axil (vertical y horizontal, las dos caras)", () => {
    let n = 0;
    for (const c of casos)
      for (const f of c.flexion) {
        if (!(f.MRd > 1)) continue;
        const d = una(c, f.direccion, { [f.traccion]: [{ m: f.MRd, n: -f.N, comb: "o" }] });
        const fila = comprobarMuro(d, obra(c)).filas.find((x) => x.id === `${f.direccion}-${f.traccion}/flexion`);
        expect(fila, `${c.id} ${f.direccion} ${f.traccion} N = ${f.N}`).toBeDefined();
        // Áreas de barra tabuladas y fcd redondeado en el módulo
        expect(Math.abs(fila!.aprovechamiento - 1), `${c.id} ${f.direccion} ${f.traccion} N = ${f.N}`).toBeLessThan(0.012);
        n++;
      }
    expect(n).toBeGreaterThan(60);
  });

  it("el pandeo entre forjados por la curvatura nominal", () => {
    for (const c of casos)
      for (const p of c.pandeo) {
        const d = una(c, "vertical", { planta: "P1", [p.traccion]: [{ m: p.M, n: -p.N, comb: "o" }] }, [{ planta: "P1", z0: 0, z1: p.Lk / 1000 }]);
        const fila = comprobarMuro(d, obra(c)).filas.find((x) => x.id === `vertical-${p.traccion}/pandeo`);
        expect(fila, `${c.id} Lk = ${p.Lk}`).toBeDefined();
        expect(Math.abs(fila!.aprovechamiento / (p.Md / p.MRd) - 1), `${c.id} Lk = ${p.Lk} N = ${p.N}`).toBeLessThan(0.012);
      }
  });

  it("el cortante fuera del plano sin cercos, con la cara que tracciona y σcp de la tracción", () => {
    for (const c of casos)
      for (const v of c.cortante) {
        const mayor = v.traccion === "izquierda" ? { mIzquierda: 10, mDerecha: 1 } : { mIzquierda: 1, mDerecha: 10 };
        const d = una(c, v.direccion, { v: v.VRdc, nTraccion: v.nTraccion, ...mayor });
        const fila = comprobarMuro(d, obra(c)).filas.find((x) => x.id === `${v.direccion}-${v.traccion}/cortante`);
        expect(Math.abs(fila!.aprovechamiento - 1), `${c.id} ${v.direccion} ${v.traccion}`).toBeLessThan(0.005);
      }
  });

  it("el cortante en el plano de un machón (bw = t, d = 0,8·L, la horizontal como cercos)", () => {
    for (const c of casos)
      for (const m of c.machon) {
        const d = una(c, "vertical", {}, [], [{ id: "M", tramo: 1, planta: "P1", largo: m.L / 1000, desde: 0, hasta: m.L / 1000, z0: 0, z1: 3, demandas: [{ comb: "o", v: m.VRd, n: m.N, mz: 0, my: 0, z: 0 }], sinValor: 0 }]);
        const fila = comprobarMuro(d, obra(c)).filas.find((x) => x.id === "machon/M/cortante");
        expect(Math.abs(fila!.aprovechamiento - 1), `${c.id} L = ${m.L} N = ${m.N}`).toBeLessThan(0.005);
      }
  });
});

describe("A3-14: los machones frente al oráculo", () => {
  const machon = (L: number, N: number, mz: number, my: number) => ({ id: "M", tramo: 1, planta: "P1", largo: L / 1000, desde: 0, hasta: L / 1000, z0: 0, z1: 3, demandas: [{ comb: "o", v: 0, n: -N, mz, my, z: 1 }], sinValor: 0 });
  it("la flexocompresión en su plano, con las barras de las dos caras repartidas a lo largo", () => {
    for (const c of casos)
      for (const m of c.machonFlexion) {
        const f = comprobarMuro(una(c, "vertical", {}, [], [machon(m.L, m.N, m.Mz, 0)]), obra(c)).filas.find((x) => x.id === "machon/M/flexion")!;
        expect(Math.abs(f.aprovechamiento / (m.Mz / m.MRd) - 1), `${c.id} L = ${m.L} N = ${m.N}`).toBeLessThan(0.015);
      }
  });
  it("el machón corto (L < 4t) como pilar: flexión esviada con el pandeo fuera de su plano", () => {
    for (const c of casos)
      for (const m of c.machonPilar) {
        const plantas = [{ planta: "P1", z0: 0, z1: m.Lk / 1000 }];
        const filas = comprobarMuro(una(c, "vertical", {}, plantas, [{ ...machon(m.L, m.N, m.Mz, m.My), z1: m.Lk / 1000 }]), obra(c)).filas;
        const f = filas.find((x) => x.id === "machon/M/pilar");
        if (m.L >= 4 * c.t) {
          expect(f).toBeUndefined();
          continue;
        }
        expect(Math.abs(f!.aprovechamiento / m.util - 1), `${c.id} L = ${m.L}`).toBeLessThan(0.015);
      }
  });
});

describe("A3-15: los dinteles", () => {
  const c = casos[0]!;
  const dintel = (luz: number, canto: number, M: number, V: number) => ({ id: "W:H1", planta: "P1", luz, canto, desde: 1, hasta: 1 + luz, z0: 3 - canto, z1: 3, sinValor: 0, secciones: (["inicio", "centro", "fin"] as const).map((donde) => ({ donde, positivo: donde === "centro" ? M : 0, combPositivo: "o", negativo: donde === "centro" ? 0 : M, combNegativo: "o", cortante: V, combCortante: "o", cpPositivo: 0, cpNegativo: 0 })) });
  // Con un machón de 1 m a cada lado del hueco (sin demandas: sólo cuenta su largo, para el anclaje de los tirantes)
  const machon = (id: string, desde: number, hasta: number) => ({ id, tramo: 1, planta: "P1", largo: hasta - desde, desde, hasta, z0: 0, z1: 3, demandas: [], sinValor: 0 });
  const conDintel = (x: ReturnType<typeof dintel>, lados: readonly ("inicio" | "fin")[] = ["inicio", "fin"]) => ({ ...una(c, "vertical", {}), dinteles: [x], machones: [...(lados.includes("inicio") ? [machon("M1", x.desde - 1, x.desde)] : []), ...(lados.includes("fin") ? [machon("M2", x.hasta, x.hasta + 1)] : [])] });

  it("uno esbelto, como viga con el módulo de vigas: sin armado propio, con lo de la parrilla", () => {
    const x = dintel(3, 0.6, 40, 60);
    const r = comprobarMuro(conDintel(x), obra(c));
    const flexion = r.filas.find((f) => f.id === "dintel/W:H1/centro/inf-bending")!;
    const ad = armadoDintelParrilla(armadoDe(c));
    const t = calcRCBeam({ mode: "portico", title: "", b: c.t, h: 600, cover: c.r, fck: c.fck, fyk: c.fyk, exposureClass: "XC2", loadType: "custom", psi2Custom: 0, L: 0, structSystem: "ss", vano_Md: 40, vano_VEd: 60, vano_M_G: 0, vano_M_Q: 0, vano_bot_nBars: ad.inferior.n, vano_bot_barDiam: ad.inferior.diametro, vano_top_nBars: ad.superior.n, vano_top_barDiam: ad.superior.diametro, vano_stirrupDiam: ad.cercos.diametro, vano_stirrupSpacing: ad.cercos.separacion, vano_stirrupLegs: 2, apoyo_Md: 0, apoyo_VEd: 60, apoyo_M_G: 0, apoyo_M_Q: 0, apoyo_top_nBars: ad.superior.n, apoyo_top_barDiam: ad.superior.diametro, apoyo_bot_nBars: ad.inferior.n, apoyo_bot_barDiam: ad.inferior.diametro, apoyo_stirrupDiam: ad.cercos.diametro, apoyo_stirrupSpacing: ad.cercos.separacion, apoyo_stirrupLegs: 2 });
    expect(flexion.aprovechamiento).toBe(t.vano.checks.find((f) => f.id === "bending")!.utilization);
    expect(flexion.descripcion).toContain("de la parrilla");
    expect(r.filas.some((f) => f.id === "dintel/W:H1/inicio/sup-bending")).toBe(true);
    expect(r.filas.some((f) => f.id === "dintel/W:H1/centro/shear")).toBe(true);
    expect(r.pendientes.some((p) => p.motivo.includes("W:H1"))).toBe(false);
  });

  it("uno de gran canto (luz < 3·canto), por bielas y tirantes, frente al oráculo", () => {
    const ad = { inferior: { n: 2, diametro: 16 }, superior: { n: 2, diametro: 16 }, cercos: { diametro: 8, separacion: 150, ramas: 2 } };
    let n = 0;
    for (const k of casos)
      for (const o of k.granCanto) {
        const x = dintel(o.luz / 1000, o.canto / 1000, o.M, o.V);
        const bt = bielasTirantesDintel(x, ad, { t: k.t, r: k.r, fck: k.fck, fyd: k.fyk / 1.15 });
        expect(bt.z).toBeCloseTo(o.z, 9);
        const tirante = bt.filas.find((f) => f.id === "centro/tirante-inf")!;
        expect(Math.abs(tirante.util / (o.T / o.TRd) - 1), `${k.id} ${o.luz}×${o.canto}`).toBeLessThan(0.01);
        // El fcd de la tabla de Concreta va redondeado (CO4-1): un 0,2 %
        expect(Math.abs(bt.filas.find((f) => f.id === "biela")!.util / (o.V / o.VRdBiela) - 1)).toBeLessThan(0.005);
        expect(Math.abs(bt.filas.find((f) => f.id === "cercos")!.util / (o.V / o.VRdCercos) - 1)).toBeLessThan(0.01);
        n++;
      }
    expect(n).toBe(12);
    // En el muro: filas de tirantes, biela, cercos y malla del alma, sin pendiente
    const r = comprobarMuro(conDintel(dintel(1, 0.9, 5, 20)), obra(c));
    for (const id of ["centro/tirante-inf", "inicio/tirante-sup", "biela", "cercos", "inicio/anclaje-sup", "fin/anclaje-sup", "malla-vertical-izquierda", "malla-horizontal-derecha"]) expect(r.filas.some((f) => f.id === `dintel/W:H1/${id}`), id).toBe(true);
    expect(r.pendientes.some((p) => p.motivo.includes("W:H1"))).toBe(false);
  });

  it("el anclaje de los tirantes en los machones (CE A19 §9.7(3)), frente a la fórmula a mano", () => {
    const ad = { inferior: { n: 2, diametro: 16 }, superior: { n: 2, diametro: 12 }, cercos: { diametro: 8, separacion: 150, ramas: 2 } };
    const sec = { t: c.t, r: c.r, fck: c.fck, fyd: c.fyk / 1.15 };
    // En el inicio, un momento que tracciona la cara inferior; en el fin, la superior
    const x = { ...dintel(1.2, 0.9, 0, 120), secciones: [
      { donde: "inicio" as const, positivo: 60, combPositivo: "a", negativo: 0, combNegativo: "", cortante: 120, combCortante: "v", cpPositivo: 0, cpNegativo: 0 },
      { donde: "fin" as const, positivo: 0, combPositivo: "", negativo: 40, combNegativo: "b", cortante: 120, combCortante: "v", cpPositivo: 0, cpNegativo: 0 },
    ] };
    const z = bielasTirantesDintel(x, ad, sec).z;
    // A mano: fbd = 2,25·η1·0,7·fctm/1,5 (η1 = 0,7 arriba en un canto > 250 mm); σsd = T/As ≤ fyd; lb,rqd = Ø/4·σsd/fbd y lb,min = máx(0,3·Ø/4·fyd/fbd; 10Ø; 100)
    const fctm = 0.3 * c.fck ** (2 / 3);
    const esperado = (M: number, b: { n: number; diametro: number }, eta1: number) => {
      const fbd = 2.25 * eta1 * ((0.7 * fctm) / 1.5);
      const T = (M * 1000) / z + 0.5 * 120;
      const sigma = Math.min((T * 1000) / (b.n * Math.PI * b.diametro ** 2 / 4), sec.fyd);
      const rqd = (b.diametro / 4) * (sigma / fbd);
      const min = Math.max(0.3 * (b.diametro / 4) * (sec.fyd / fbd), 10 * b.diametro, 100);
      return { recta: Math.max(rqd, min), patilla: Math.max(0.7 * rqd, min) };
    };
    const ei = esperado(60, ad.inferior, 1);
    const ef = esperado(40, ad.superior, 0.7);
    const fila = (disp: { inicio?: number; fin?: number }, id: string) => bielasTirantesDintel(x, ad, sec, { disponible: disp }).filas.find((f) => f.id === id)!;
    // El fctm de la tabla de Concreta va redondeado (2,56 frente a 2,565 con HA-25): un 0,2 %
    const cerca = (a: number, b: number) => expect(Math.abs(a / b - 1), `${a} frente a ${b}`).toBeLessThan(5e-3);
    // Con sitio: la recta
    const ok = fila({ inicio: 2000, fin: 2000 }, "inicio/anclaje-inf");
    cerca(ok.util, ei.recta / (2000 - c.r));
    expect(ok.estado).toBeUndefined();
    cerca(fila({ inicio: 2000, fin: 2000 }, "fin/anclaje-sup").util, ef.recta / (2000 - c.r));
    // La recta no cabe y con patilla sí: aviso, con el cociente de la patilla
    expect(ei.patilla).toBeLessThan(ei.recta);
    const mitad = c.r + (ei.recta + ei.patilla) / 2;
    const conPatilla = fila({ inicio: mitad }, "inicio/anclaje-inf");
    expect(conPatilla.estado).toBe("warn");
    cerca(conPatilla.util, ei.patilla / (mitad - c.r));
    expect(conPatilla.descripcion).toContain("patilla");
    // Ni con patilla: falla
    const corto = fila({ inicio: c.r + 0.5 * ei.patilla }, "inicio/anclaje-inf");
    expect(corto.estado).toBeUndefined();
    expect(corto.util).toBeGreaterThan(1);
    // Sin lo disponible de un lado, ninguna fila de ese lado
    expect(bielasTirantesDintel(x, ad, sec, { disponible: { inicio: 2000 } }).filas.some((f) => f.id.startsWith("fin/anclaje"))).toBe(false);
    // En el muro: sin machón junto al fin (el hueco llega al final del tramo), pendiente
    const sinFin = comprobarMuro(conDintel(dintel(1, 0.9, 5, 20), ["inicio"]), obra(c));
    expect(sinFin.filas.some((f) => f.id === "dintel/W:H1/inicio/anclaje-sup")).toBe(true);
    expect(sinFin.pendientes.some((p) => p.motivo.includes("machón junto a su fin"))).toBe(true);
    expect(sinFin.cumple).toBe(false);
  });

  it("proponer: el de gran canto al que no basta la parrilla lleva su armado propio y cumple", () => {
    const d = conDintel(dintel(1, 1.2, 60, 300));
    expect(comprobarMuro(d, obra(c)).filas.some((f) => f.id.startsWith("dintel/") && f.estado === "fail")).toBe(true);
    const p = proponerMuro(d, { fyk: c.fyk, recubrimiento: c.r });
    expect(p.armado.dinteles?.["W:H1"]).toBeDefined();
    expect(p.comprobacion.filas.filter((f) => f.id.startsWith("dintel/")).every((f) => f.estado !== "fail")).toBe(true);
  });

  it("proponer: el dintel al que no basta la parrilla lleva su armado propio y cumple", () => {
    const d = conDintel(dintel(3, 0.6, 120, 150));
    expect(comprobarMuro(d, obra(c)).filas.some((f) => f.id.startsWith("dintel/") && f.estado === "fail")).toBe(true);
    const p = proponerMuro(d, { fyk: c.fyk, recubrimiento: c.r });
    expect(p.armado.dinteles?.["W:H1"]).toBeDefined();
    expect(p.comprobacion.filas.filter((f) => f.id.startsWith("dintel/")).every((f) => f.estado !== "fail")).toBe(true);
    expect(erroresArmadoMuro(p.armado)).toEqual([]);
  });
});

describe("MU3: la sección de la franja", () => {
  it("con las dos capas a la misma distancia de sus caras, la de beamMNCapacity de Concreta bit a bit", () => {
    for (const [h, fck, fyk, d1, n1, d2, n2, cerco] of [
      [300, 25, 500, 16, 6.67, 12, 5, 12],
      [250, 30, 500, 10, 4, 10, 4, 10],
      [200, 25, 400, 12, 3.33, 10, 3.33, 8],
    ] as const)
      for (const N of [-150, -20, 0.5, 200, 900, 2400, 5000]) {
        const m = beamMNCapacity({ b: 1000, h, fck, fyk, cover: 30, stirrupDiam: cerco, tensNBars: n1, tensBarDiam: d1, compNBars: n2, compBarDiam: d2 }, N);
        const f = capacidadFranja({ b: 1000, h, fck, fyk, yComp: 30 + cerco + d2 / 2, AsComp: n2 * getBarArea(d2), yTens: h - 30 - cerco - d1 / 2, AsTens: n1 * getBarArea(d1) }, N);
        expect({ MRd: f.MRd, NtRd: f.NtRd, NRdMax: f.NRdMax, mode: f.mode }).toEqual({ MRd: m.MRd, NtRd: m.NtRd, NRdMax: m.NRdMax, mode: m.mode });
      }
  });
});

describe("MU3: la frontera de los pares (M, N)", () => {
  it("comprobar sólo la frontera da el mismo aprovechamiento que todos los pares", () => {
    let semilla = 7;
    const azar = () => ((semilla = (semilla * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const sec = { b: 1000, h: 250, fck: 25, fyk: 500, cover: 30, stirrupDiam: 10, tensNBars: 5, tensBarDiam: 12, compNBars: 5, compBarDiam: 12 };
    for (let k = 0; k < 40; k++) {
      const puntos: PuntoMN[] = [];
      for (let i = 0; i < 200; i++) puntos.push({ m: azar() < 0.3 ? 0 : 60 * azar(), n: -2500 * azar() + 300, comb: `c${i}` });
      const eta = (p: PuntoMN) => {
        const c = beamMNCapacity(sec, -p.n);
        return c.mode !== "ok" || !(c.MRd > 0) ? Infinity : p.m / c.MRd;
      };
      const f = frontera(puntos);
      expect(f.length).toBeLessThan(puntos.length / 4);
      expect(Math.max(...f.map(eta))).toBe(Math.max(...puntos.map(eta)));
    }
  });
});

describe("MU3: el mismo refuerzo en dos franjas, entero en una y por 4 cm en la otra", () => {
  it("cada franja se comprueba con lo que le toca, venga antes la que venga", () => {
    const c = casos[0]!;
    const p: PuntoMN = { m: 2, n: 260, comb: "ELU" };
    const uno = una(c, "vertical", { izquierda: [p], derecha: [p] });
    const F = uno.franjas[0]!;
    const V = (k: number) => ({ ...F, franja: { ...F.franja, id: `W:T1:V${k}`, t0: k - 1, t1: k }, estaciones: [{ ...F.estaciones[0]!, franja: `W:T1:V${k}`, s: k - 0.5 }] });
    const barras = { diametro: 20, separacion: 200 };
    // En las dos caras, de 0,96 a 2: toda la segunda franja y 4 cm de la primera
    const a: ArmadoMuro = { vertical: { izquierda: { diametro: 8, separacion: 300 }, derecha: { diametro: 8, separacion: 300 } }, horizontal: armadoDe(c).horizontal, refuerzos: (["izquierda", "derecha"] as const).map((cara) => ({ direccion: "vertical", cara, s: [0.96, 2], z: [0, 3], barras })) };
    const peor = (franjas: DemandasMuro["franjas"]) => {
      const f = comprobarMuro({ ...uno, franjas }, armadoMuroObra(a, { fyk: c.fyk, recubrimiento: c.r })).filas.filter((x) => x.id === "vertical-izquierda/flexion");
      expect(f).toHaveLength(1);
      return { franja: f[0]!.franja, estado: f[0]!.estado };
    };
    // La segunda, sola, cumple; la primera, no: juntas manda la primera, en cualquier orden
    expect(peor([V(2)]).estado).not.toBe("fail");
    for (const fs of [[V(1)], [V(1), V(2)], [V(2), V(1)]]) expect(peor(fs)).toEqual({ franja: "W:T1:V1", estado: "fail" });
  });
});

describe("MU3: proponer donde ninguna barra lo arregla todo", () => {
  it("el cortante no lo arregla el acero, pero la tracción lleva su refuerzo y se dice qué queda", () => {
    const c = casos[0]!;
    const par = (n: number, m: number): PuntoMN => ({ m, n, comb: "ELU" });
    // Una estación que tira entera con mucho cortante, y al lado otra que sólo pide una barra ligera
    const d = una(c, "vertical", { izquierda: [par(700, 5)], derecha: [par(700, 0)], mIzquierda: 5, v: 200, combV: "ELU", nTraccion: 700 });
    d.franjas[0]!.estaciones.push({ ...d.franjas[0]!.estaciones[0]!, indice: 1, l: 1.25, z: 1.25, izquierda: [par(120, 25)], derecha: [], mIzquierda: 25, v: 0, nTraccion: -Infinity });
    const r = proponerMuro(d, { fyk: c.fyk, recubrimiento: c.r });
    // Antes se quedaba con la ligera, y además del cortante «agotaba la tracción»
    expect(r.comprobacion.filas.filter((x) => x.estado === "fail").map((x) => x.id)).toEqual(["vertical-izquierda/cortante"]);
    expect(r.sinRefuerzo).toHaveLength(1);
    expect(r.sinRefuerzo[0]).toMatchObject({ l: 1, cara: "izquierda" });
    expect(r.sinRefuerzo[0]!.motivo).toContain("basta (el cortante)");
  });
});

describe("MU3: proponer en el muestrario", () => {
  const m = MODELOS_CONGELADOS_MU3.muestrario!();
  let q: ReturnType<typeof consultasMU3>;
  beforeAll(() => {
    q = consultasMU3(m);
  }, 120_000);

  it("lo propuesto cumple; un puesto menos en una armadura base o en un refuerzo, no", () => {
    for (const id of ["M1", "M2"]) {
      const d = demandasMuro(q, id);
      if (!d.valido) throw new Error(JSON.stringify(d.diagnosticos));
      const p = proponerMuro(d.valor, m.datos);
      expect(p.comprobacion.cumple, id).toBe(true);
      expect(p.sinRefuerzo).toEqual([]);
      const cumple = (a: ArmadoMuro) => comprobarMuro(d.valor, armadoMuroObra(a, m.datos)).cumple;
      // La base: la anterior de la tabla en cada cara y dirección (la vertical, en las dos caras a la vez si van iguales)
      for (const dir of ["vertical", "horizontal"] as const)
        for (const c of ["izquierda", "derecha"] as const) {
          const i = TABLA_BASE.findIndex((b) => b.diametro === p.armado[dir][c].diametro && b.separacion === p.armado[dir][c].separacion);
          if (i <= 0) continue;
          const menos: ArmadoMuro = { ...p.armado, [dir]: { ...p.armado[dir], [c]: TABLA_BASE[i - 1]! } };
          expect(cumple(menos), `${id}: ${dir} ${c} con ${JSON.stringify(TABLA_BASE[i - 1])}`).toBe(false);
        }
      // Cada refuerzo con la barra anterior (o sin él)
      (p.armado.refuerzos ?? []).forEach((r, k) => {
        const candidatos = [p.armado[r.direccion][r.cara].separacion, p.armado[r.direccion][r.cara].separacion / 2].flatMap((separacion) => DIAMETROS_REFUERZO.map((diametro) => ({ diametro, separacion })));
        const j = candidatos.findIndex((b) => b.diametro === r.barras.diametro && b.separacion === r.barras.separacion);
        const otros = p.armado.refuerzos!.filter((_, i) => i !== k);
        const menos: ArmadoMuro = j > 0 ? { ...p.armado, refuerzos: [...otros, { ...r, barras: candidatos[j - 1]! }] } : { ...p.armado, refuerzos: otros };
        expect(cumple(menos), `${id}: el refuerzo ${k + 1} con menos`).toBe(false);
      });
    }
    // Cada comprobación del muro M1 son ~9 s y se repite con un puesto menos en cada armadura: 215–280 s en total
  }, 900_000);

  it("lo propuesto, escrito en el proyecto, se comprueba igual", () => {
    const p = comprobarMuros(q, undefined, m.datos, { proponer: true, filas: true });
    if (!p.valido) throw new Error("proponer");
    const armado = Object.fromEntries(p.valor.muros.map((w) => [w.muro, w.armado!]));
    const c = comprobarMuros(q, armado, m.datos, { filas: true });
    if (!c.valido) throw new Error("comprobar");
    expect(c.valor.muros.map((w) => ({ ...w, origen: "propuesto", probados: undefined, sinRefuerzo: undefined }))).toEqual(p.valor.muros.map((w) => ({ ...w, probados: undefined, sinRefuerzo: undefined })));
    // Un muro sin armado no cumple y no se inventa uno
    const sin = comprobarMuros(q, undefined, m.datos);
    if (!sin.valido) throw new Error("sin");
    expect(sin.valor.muros.every((w) => w.origen === "sin-armado" && !w.cumple)).toBe(true);
  }, 240_000);
});

describe("MU3: el armado de los muros como dato", () => {
  const proyecto = leerProyecto(readFileSync(join(RAIZ, "ejemplos", "muestrario", "proyecto.json"), "utf8"));
  if (!proyecto.valido) throw new Error("muestrario");
  const modelo = proyecto.proyecto.modelo;
  const b = { diametro: 12, separacion: 200 };
  const bueno: ArmadoMuro = { vertical: { izquierda: b, derecha: b }, horizontal: { izquierda: b, derecha: b }, refuerzos: [{ direccion: "vertical", cara: "derecha", s: [0, 2], z: [-3.5, -2.5], barras: { diametro: 16, separacion: 200 } }] };

  it("sus errores", () => {
    expect(erroresArmadoMuro(bueno)).toEqual([]);
    expect(erroresArmadoMuro({ ...bueno, vertical: { izquierda: { diametro: 11, separacion: 200 }, derecha: b } }).length).toBe(1);
    expect(erroresArmadoMuro({ ...bueno, refuerzos: [{ ...bueno.refuerzos![0]!, z: [1, 0] }] }).length).toBe(1);
    expect(erroresArmadoMuro({ ...bueno, beta: 0 }).length).toBe(1);
    expect(comprobarArmado({ muros: { M1: bueno } }, modelo)).toEqual([]);
    expect(comprobarArmado({ muros: { NO: bueno } }, modelo).map((d) => d.codigo)).toEqual(["armado/muro"]);
    expect(areaBarrasMuro(b)).toBeCloseTo((Math.PI * 36 * 1000) / 200, 9);
  });

  it("sigue al muro renombrado y se va con el borrado", () => {
    const despues: ModeloFisico = { ...modelo, muros: (modelo.muros ?? []).filter((w) => w.id !== "M2").map((w) => (w.id === "M1" ? { ...w, id: "S1" } : w)) };
    const r = seguirMuros({ muros: { M1: bueno, M2: bueno } }, new Map([["M1", "S1"]]), modelo, despues);
    expect(r).toEqual({ muros: { S1: bueno } });
  });
});
