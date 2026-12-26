/**
 * Fase AE (`docs/fem3d/acero.md`): las comprobaciones de acero, pieza a pieza.
 *
 *  - el C1 de la ley de momentos frente a las tablas (`validacion/ae/oraculo_acero.py`);
 *  - la sección del modelo llevada a la de los módulos, y lo que no se comprueba;
 *  - la identidad con los módulos de Concreta llamados a mano (lo que se da es lo que dicen ellos);
 *  - el oráculo independiente (perfiles de otro catálogo y fórmulas escritas aparte, en Python);
 *  - las filas propias (tracción, flexotracción, cortante, torsión, vuelco por alas y flecha).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Material, Seccion } from "../../compilador/fisico.ts";
import { perfilDeCatalogo, type SeriePerfil } from "../../secciones/perfiles.ts";
import { comprobarVanoAcero, entradaViga, vuelcoTramo, C2_CARGA } from "../comprobar/vigasAcero.ts";
import { betas, cerrarAcero, comprobarDemandaAcero, comprobarTramoAcero, entradaColumna, FilasAcero } from "../comprobar/pilaresAcero.ts";
import { calcSteelBeam } from "../concreta/lib/calculations/steelBeams.ts";
import { calcSteelColumn } from "../concreta/lib/calculations/steelColumns.ts";
import type { DemandasTramo } from "../demandas/pilares.ts";
import type { DemandasVano, DemandasViga, DemandasZona, ExtremoViga } from "../demandas/vigas.ts";
import type { TramoVuelco, VuelcoVano } from "../demandas/vigasAcero.ts";
import { c1Ala, c1Ley, C1_MAXIMO } from "./c1.ts";
import { erroresDatosAcero } from "./datos.ts";
import { areaCortanteY, gradoAcero, limiteElastico, perfilAcero, tensionTorsion, type PerfilAcero } from "./perfil.ts";

const acero = (id: string): Material => ({ id, tipo: "acero" });
const seccion = (serie: SeriePerfil, tamano: number, material = "S275"): Seccion => ({ id: `${serie}${tamano}`, material, forma: "I", perfil: perfilDeCatalogo(serie, tamano)!.perfil });
const perfil = (serie: SeriePerfil, tamano: number, grado = "S275"): PerfilAcero => {
  const p = perfilAcero(seccion(serie, tamano, grado), acero(grado));
  if ("motivo" in p) throw new Error(p.motivo);
  return p;
};
const deNombre = (nombre: string, grado: string) => {
  const [serie, tamano] = nombre.split(" ");
  return perfil(serie as SeriePerfil, Number(tamano), grado);
};

interface Oraculo {
  pilares: { perfil: string; grado: string; L: number; betaY: number; betaZ: number; N: number; My: number; Mz: number; NRd: number; MyRd: number; MzRd: number; lambdaY: number; lambdaZ: number; chiY: number; chiZ: number; NbRdY: number; NbRdZ: number; Mcr: number; chiLT: number; int1: number; int2: number }[];
  tirantes: { perfil: string; grado: string; N: number; My: number; Mz: number; Vy: number; Vz: number; T: number; NtRd: number; flexotraccion: number; VcRdZ: number; VcRdY: number; tauT: number; tauRd: number }[];
  vigas: { perfil: string; grado: string; L: number; C1: number; cargaArriba: boolean; McRd: number; VcRd: number; Mcr: number; lambdaLT: number; chiLT: number; MbRd: number }[];
  c1: { caso: string; cinco: number[]; C1: number }[];
}
const oraculo = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "..", "validacion", "ae", "oraculo-acero.json"), "utf8")) as Oraculo;

const cerca = (a: number, b: number, tol: number, que: string) => expect(Math.abs(a - b) / Math.max(1e-12, Math.abs(b)), `${que}: ${a} frente a ${b}`).toBeLessThanOrEqual(tol);

describe("AE: el C1 de la ley de momentos", () => {
  it("frente a las tablas: nunca más de un 0,5 % por encima y hasta un 8 % por debajo", () => {
    for (const c of oraculo.c1) {
      const mayor = Math.max(...c.cinco.map(Math.abs));
      const C1 = c1Ley(mayor, c.cinco[1]!, c.cinco[2]!, c.cinco[3]!);
      const tabla = Math.min(c.C1, C1_MAXIMO);
      expect(C1 / tabla, c.caso).toBeLessThanOrEqual(1.005);
      expect(C1 / tabla, c.caso).toBeGreaterThanOrEqual(0.92);
    }
  });

  it("entre 1 y el tope, no depende de la unidad ni del signo y vale 1 sin momento", () => {
    expect(c1Ley(0, 0, 0, 0)).toBe(1);
    expect(c1Ley(10, 10, 10, 10)).toBe(1);
    expect(c1Ley(10, 0, 0, 0)).toBe(C1_MAXIMO);
    expect(c1Ley(3, 2, 1, 0.5)).toBeCloseTo(c1Ley(-3000, -2000, 1000, 500), 12);
    // Un pico entre los puntos (mayor que los cinco) no baja de 1
    expect(c1Ley(1, 5, 5, 5)).toBe(1);
  });

  it("de un ala: donde tracciona cuenta como cero, y no baja nunca del de la ley entera", () => {
    // Biempotrada con carga uniforme, ala inferior (comprimida en los apoyos): la ley, con su signo
    const cinco = [1, -0.125, -0.5, -0.125, 1];
    expect(c1Ala(1, cinco)).toBe(C1_MAXIMO);
    expect(c1Ala(1, cinco)).toBeGreaterThanOrEqual(c1Ley(1, cinco[1]!, cinco[2]!, cinco[3]!));
    // Toda el ala comprimida: el de la ley
    expect(c1Ala(1, [0, 0.75, 1, 0.75, 0])).toBe(c1Ley(1, 0.75, 1, 0.75));
  });
});

describe("AE: la sección del modelo y la de los módulos", () => {
  it("el grado sale del id del material y sólo valen S275 y S355", () => {
    expect(gradoAcero(acero("S275"))).toBe("S275");
    expect(gradoAcero(acero("S 355 JR"))).toBe("S355");
    expect(gradoAcero(acero("S235"))).toBeNull();
    expect(gradoAcero(acero("acero"))).toBeNull();
    expect(limiteElastico("S275", 16)).toBe(275);
    expect(limiteElastico("S355", 16.5)).toBe(345);
  });

  it("todo perfil del catálogo del proyecto está en el de las comprobaciones, con las mismas propiedades", () => {
    for (const serie of ["IPE", "HEA", "HEB", "IPN"] as const)
      for (const tamano of [100, 200, 300, 400, 600]) {
        const c = perfilDeCatalogo(serie, tamano);
        if (!c) continue;
        const p = perfilAcero(seccion(serie, tamano), acero("S275"));
        expect("motivo" in p ? p.motivo : "", c.id).toBe("");
        if ("motivo" in p) continue;
        expect(p.texto).toBe(`${serie} ${tamano} · S275`);
        cerca(p.seccion.A, c.perfil.A, 5e-3, `${c.id}: A`);
        cerca(p.seccion.Iy, c.perfil.Iy, 5e-3, `${c.id}: Iy`);
      }
  });

  it("lo que no se comprueba dice por qué", () => {
    const motivo = (s: Seccion, m: Material) => {
      const p = perfilAcero(s, m);
      return "motivo" in p ? p.motivo : "";
    };
    expect(motivo(seccion("IPE", 300), { id: "HA-25", tipo: "hormigon", fck: 25 })).toContain("no es acero");
    expect(motivo(seccion("IPE", 300, "S235"), acero("S235"))).toContain("no es S275 ni S355");
    expect(motivo({ id: "W", material: "S275", forma: "general", A: 1e-3, Iy: 1e-6, Iz: 1e-6, J: 1e-7 }, acero("S275"))).toContain("no es un perfil de acero del catálogo");
    const cambiado = seccion("IPE", 300);
    if (cambiado.forma === "I") cambiado.perfil = { ...cambiado.perfil, Iy: 9000 };
    expect(motivo(cambiado, acero("S275"))).toContain("cambiados a mano");
  });

  it("el área de cortante lateral y la tensión de la torsión, a mano", () => {
    const s = perfil("IPE", 300).seccion;
    expect(areaCortanteY(s)).toBeCloseTo(100 * s.A - (300 - 2 * 10.7) * 7.1, 9);
    expect(tensionTorsion(s)).toBeCloseTo((1e6 * 10.7) / (1e4 * s.It), 9);
  });

  it("los datos de pandeo y de arriostramiento escritos se validan", () => {
    expect(erroresDatosAcero({ betaY: 1, betaZ: 0.7, lcrSup: 0, lcrInf: 2.5 })).toEqual([]);
    expect(erroresDatosAcero({ betaY: 0 }).length).toBe(1);
    expect(erroresDatosAcero({ betaZ: 11 }).length).toBe(1);
    expect(erroresDatosAcero({ lcrSup: -1 }).length).toBe(1);
    expect(erroresDatosAcero({ lcrInf: Number.NaN }).length).toBe(1);
  });
});

describe("AE: los pilares de acero", () => {
  const demanda = (esfuerzos: number[], comb = "c") => ({ comb, esfuerzos });

  it("identidad: con compresión, las filas son las del módulo llamado a mano", () => {
    const p = perfil("HEB", 200);
    const r = new FilasAcero();
    comprobarDemandaAcero(r, p, 4, 4, 1, 1, demanda([-800, 0, 0, 0, 40, -10]), "base");
    const m = calcSteelColumn(entradaColumna(p, 4, 4, 1, 1, 800, 40, 10));
    expect(m.valid).toBe(true);
    expect(r.llamadas).toBe(1);
    for (const f of m.checks) {
      // Las notas de alcance del módulo no son una comprobación
      if (f.id === "scope-note") {
        expect(r.filas.has(f.id)).toBe(false);
        continue;
      }
      const mia = r.filas.get(f.id)!;
      expect(mia, f.id).toBeDefined();
      expect(mia.fila).toEqual(f);
      if (f.status !== "neutral") expect(mia.aprovechamiento).toBe(f.utilization);
      expect(mia.extremo).toBe("base");
    }
    // Sin cortante ni torsión ni tracción, no hay más filas que las del módulo
    expect([...r.filas.keys()].sort()).toEqual(m.checks.map((f) => f.id).filter((id) => id !== "scope-note").sort());
  });

  it("de varias demandas queda la peor de cada fila, con su combinación y su sección", () => {
    const p = perfil("HEB", 200);
    const r = new FilasAcero();
    comprobarDemandaAcero(r, p, 4, 4, 1, 1, demanda([-300, 0, 0, 0, 10, 0], "floja"), "base");
    comprobarDemandaAcero(r, p, 4, 4, 1, 1, demanda([-900, 0, 0, 0, 60, 0], "fuerte"), "cabeza");
    comprobarDemandaAcero(r, p, 4, 4, 1, 1, demanda([-500, 0, 0, 0, 20, 0], "media"), "centro");
    expect(r.filas.get("Nbz")!.comb).toBe("fuerte");
    expect(r.filas.get("int2")!.extremo).toBe("cabeza");
    const c = cerrarAcero(r, { planta: "P1", plantaBase: "C", seccion: "HEB200" });
    expect(c.llamadas).toBe(3);
    expect(c.aprovechamiento).toBe(Math.max(...c.filas.filter((f) => !f.informativa).map((f) => f.aprovechamiento)));
  });

  it("la tracción, la flexotracción, el cortante y la torsión, a mano", () => {
    const p = perfil("IPE", 300);
    const s = p.seccion;
    const r = new FilasAcero();
    comprobarDemandaAcero(r, p, 3, 3, 1, 1, demanda([400, 10, -120, 0.5, 30, 5]), "base");
    const fy = 275;
    const NtRd = (100 * s.A * fy) / 1.05 / 1000;
    expect(r.filas.get("traccion")!.aprovechamiento).toBeCloseTo(400 / NtRd, 12);
    // La flexión de esa demanda, del módulo sin axil
    const m = calcSteelColumn(entradaColumna(p, 3, 3, 1, 1, 0, 30, 5));
    expect(r.filas.get("flexotraccion")!.aprovechamiento).toBeCloseTo(400 / NtRd + 30 / m.My_Rd + 5 / m.Mz_Rd, 12);
    expect(r.filas.get("LTB")!.fila).toEqual(m.checks.find((f) => f.id === "LTB"));
    const tau = fy / Math.sqrt(3) / 1.05;
    expect(r.filas.get("cortante-z")!.aprovechamiento).toBeCloseTo(120 / ((s.shearAreaZ() * tau) / 1000), 12);
    expect(r.filas.get("cortante-y")!.aprovechamiento).toBeCloseTo(10 / ((areaCortanteY(s) * tau) / 1000), 12);
    expect(r.filas.get("torsion")!.aprovechamiento).toBeCloseTo((0.5 * tensionTorsion(s)) / tau, 12);
    expect(cerrarAcero(r, { planta: "P1", plantaBase: "C", seccion: "IPE300" }).cumple).toBe(true);
  });

  it("un tirante no lleva esbeltez ni pandeo", () => {
    const p = perfil("IPE", 100);
    const r = new FilasAcero();
    comprobarDemandaAcero(r, p, 8, 8, 1, 1, demanda([50, 0, 0, 0, 0, 0]), "centro", { soloTraccion: true });
    expect(r.filas.has("traccion")).toBe(true);
    for (const id of ["sy", "sz", "Nby", "Nbz"]) expect(r.filas.has(id), id).toBe(false);
    // La misma, como barra corriente: su esbeltez sí se comprueba (y aquí no cumple)
    const q = new FilasAcero();
    comprobarDemandaAcero(q, p, 8, 8, 1, 1, demanda([50, 0, 0, 0, 0, 0]), "centro");
    expect(q.filas.get("sz")!.estado).toBe("fail");
  });

  it("el cortante de más de la mitad del plástico con flexión no se da por bueno", () => {
    const p = perfil("IPE", 300);
    const s = p.seccion;
    const VcRd = (s.shearAreaZ() * 275) / Math.sqrt(3) / 1.05 / 1000;
    const r = new FilasAcero();
    comprobarDemandaAcero(r, p, 3, 3, 1, 1, demanda([-10, 0, 0.6 * VcRd, 0, 60, 0]), "base");
    const c = cerrarAcero(r, { planta: "P1", plantaBase: "C", seccion: "IPE300" });
    expect(c.cumple).toBe(false);
    expect(c.pendientes[0]!.motivo).toContain("§6.2.8");
    // Sin flexión que cuente, el cortante alto es sólo cortante
    const q = new FilasAcero();
    comprobarDemandaAcero(q, p, 3, 3, 1, 1, demanda([-10, 0, 0.6 * VcRd, 0, 1, 0]), "base");
    expect(q.pendientes.size).toBe(0);
  });

  it("β: el escrito o 1, y sin el segundo orden en una traslacional queda pendiente", () => {
    expect(betas(new FilasAcero(), undefined, true)).toEqual([1, 1]);
    expect(betas(new FilasAcero(), { betaY: 2, betaZ: 0.7 }, true)).toEqual([2, 0.7]);
    expect(betas(new FilasAcero(), { betaY: 2 }, true)).toEqual([2, 1]);
    const r = new FilasAcero();
    expect(betas(r, { betaY: 2 }, false)).toBeNull();
    expect([...r.pendientes.keys()][0]).toContain("segundo orden");
    expect(betas(new FilasAcero(), { betaY: 1.5, betaZ: 1.5 }, false)).toEqual([1.5, 1.5]);
    expect(betas(new FilasAcero(), { betaY: -1 }, true)).toBeNull();
  });

  it("un tramo: base, centro y cabeza con su longitud y sus β; con β = 2 pandea antes", () => {
    const tramo = (N: number): DemandasTramo =>
      ({
        planta: "P1",
        plantaBase: "C",
        seccion: seccion("HEB", 200),
        material: acero("S275"),
        longitud: 4,
        base: { s: 0, demandas: [{ comb: "a", esfuerzos: [N, 0, 0, 0, 20, 0] }] },
        centro: { s: 2, demandas: [{ comb: "a", esfuerzos: [N, 0, 0, 0, 5, 0] }] },
        cabeza: { s: 4, demandas: [{ comb: "a", esfuerzos: [N, 0, 0, 0, -30, 0] }] },
      }) as unknown as DemandasTramo;
    const uno = comprobarTramoAcero(tramo(-700), undefined, true);
    expect(uno.cumple).toBe(true);
    expect(uno.llamadas).toBe(3);
    expect(uno.filas.find((f) => f.id === "int2")!.extremo).toBe("cabeza");
    const m = calcSteelColumn(entradaColumna(perfil("HEB", 200), 4, 4, 1, 1, 700, 30, 0));
    expect(uno.filas.find((f) => f.id === "int2")!.aprovechamiento).toBe(m.checks.find((f) => f.id === "int2")!.utilization);
    const dos = comprobarTramoAcero(tramo(-700), { betaY: 2, betaZ: 2 }, true);
    expect(dos.filas.find((f) => f.id === "Nbz")!.aprovechamiento).toBeGreaterThan(uno.filas.find((f) => f.id === "Nbz")!.aprovechamiento);
    const sin = comprobarTramoAcero(tramo(-700), undefined, false);
    expect(sin.cumple).toBe(false);
    expect(sin.filas.length).toBe(0);
  });

  it("frente al oráculo independiente: resistencias, pandeo y flexocompresión", () => {
    for (const c of oraculo.pilares) {
      const p = deNombre(c.perfil, c.grado);
      const m = calcSteelColumn(entradaColumna(p, c.L, c.L, c.betaY, c.betaZ, c.N, c.My, c.Mz));
      const que = `${c.perfil} ${c.grado} L=${c.L}`;
      expect(m.valid, que).toBe(true);
      cerca(m.NRd, c.NRd, 5e-3, `${que}: NRd`);
      cerca(m.My_Rd, c.MyRd, 5e-3, `${que}: My,Rd`);
      // (el Wpl,z de las dos tablas difiere hasta un 1,1 %)
      cerca(m.Mz_Rd, c.MzRd, 1.5e-2, `${que}: Mz,Rd`);
      cerca(m.lambda_y, c.lambdaY, 5e-3, `${que}: λy`);
      cerca(m.lambda_z, c.lambdaZ, 5e-3, `${que}: λz`);
      cerca(m.Nb_Rd_y, c.NbRdY, 1e-2, `${que}: Nb,Rd,y`);
      cerca(m.Nb_Rd_z, c.NbRdZ, 1e-2, `${que}: Nb,Rd,z`);
      if (c.My > 0) {
        cerca(m.Mcr, c.Mcr, 2e-2, `${que}: Mcr`);
        cerca(m.chi_LT, c.chiLT, 1.5e-2, `${que}: χLT`);
      }
      cerca(m.util_check1, c.int1, 2e-2, `${que}: ec. 6.61`);
      cerca(m.util_check2, c.int2, 2e-2, `${que}: ec. 6.62`);
    }
  });

  it("frente al oráculo independiente: tracción, flexotracción, cortante y torsión", () => {
    for (const c of oraculo.tirantes) {
      const p = deNombre(c.perfil, c.grado);
      const r = new FilasAcero();
      comprobarDemandaAcero(r, p, 3, 3, 1, 1, { comb: "c", esfuerzos: [c.N, c.Vy, c.Vz, c.T, c.My, c.Mz] }, "base");
      const u = (id: string) => r.filas.get(id)?.aprovechamiento ?? 0;
      const que = `${c.perfil} ${c.grado}`;
      cerca(u("traccion"), c.N / c.NtRd, 5e-3, `${que}: tracción`);
      if (c.My || c.Mz) cerca(u("flexotraccion"), c.flexotraccion, 1e-2, `${que}: flexotracción`);
      if (c.Vz) cerca(u("cortante-z"), c.Vz / c.VcRdZ, 1e-2, `${que}: Vz`);
      if (c.Vy) cerca(u("cortante-y"), c.Vy / c.VcRdY, 1e-2, `${que}: Vy`);
      // El It de la tabla del proyecto queda por debajo del de otros catálogos (A2-44): la tensión sale algo mayor, del lado seguro
      if (c.T) {
        cerca(u("torsion"), c.tauT / c.tauRd, 5e-2, `${que}: torsión`);
        expect(u("torsion")).toBeGreaterThanOrEqual((c.tauT / c.tauRd) * (1 - 1e-3));
      }
    }
  });
});

describe("AE: las vigas de acero", () => {
  const extremo = (My: number, Vz = 0, T = 0, N = 0, comb = "c", s = 0): ExtremoViga => ({ valor: My, s, comb, esfuerzos: [N, 0, Vz, T, My, 0] });
  const zona = (zona: DemandasZona["zona"], positivo: ExtremoViga, negativo: ExtremoViga, cortante: ExtremoViga, torsion = extremo(0)): DemandasZona =>
    ({ zona, desde: 0, hasta: 1, positivo, negativo, cortante, torsion }) as unknown as DemandasZona;
  const viga = (serie: SeriePerfil, tamano: number, vanos: DemandasVano[]): DemandasViga => ({ viga: "V", seccion: seccion(serie, tamano), material: acero("S275"), axilSinValor: true, situaciones: ["ELU-PT"], combinaciones: 1, vanos });
  const vano = (L: number, zonas: DemandasZona[], flecha: DemandasVano["flecha"] = null): DemandasVano => ({ indice: 0, desde: 0, hasta: L, apoyos: ["A", "B"], torsionEquilibrio: false, zonas, empotramiento: [null, null], flecha });
  const parabola = (M: number, L: number, comb = "c"): TramoVuelco["leyes"][number] => ({ comb, cinco: [0, 0.75 * M, M, 0.75 * M, 0], max: M, sMax: L / 2, min: 0, sMin: 0 });
  const fila = (c: ReturnType<typeof comprobarVanoAcero>, id: string) => c.filas.find((f) => f.id === id);

  it("identidad: la clase, la flexión, el cortante y su interacción son las del módulo llamado a mano", () => {
    const p = perfil("IPE", 300);
    const z = zona("centro", extremo(90, 10, 0, 0, "pos", 3), extremo(-20, 5, 0, 0, "neg", 0.5), extremo(40, 70, 0, 0, "cor", 0.2));
    const v = vano(6, [z]);
    const c = comprobarVanoAcero(viga("IPE", 300, [v]), v, { lcrSup: 0, lcrInf: 0, origenSup: "escrita", origenInf: "escrita", tramos: [] });
    const m = calcSteelBeam(entradaViga(p, 6, 90, 10, 10));
    expect(fila(c, "bending")!.fila).toEqual(m.checks.find((f) => f.id === "bending"));
    expect(fila(c, "bending")!.comb).toBe("pos");
    expect(fila(c, "bending")!.s).toBe(3);
    const mv = calcSteelBeam(entradaViga(p, 6, 40, 70, 70));
    expect(fila(c, "shear")!.fila).toEqual(mv.checks.find((f) => f.id === "shear"));
    expect(fila(c, "shear")!.comb).toBe("cor");
    expect(fila(c, "classification")!.informativa).toBe(true);
    // El tercer extremo (My = −20 con Vz = 5) lo cubre el primero: no se repite
    expect(c.llamadas).toBe(2);
    // Con las dos alas sujetas, ni vuelca ni se comprueba
    expect(fila(c, "vuelco-sup")!.informativa).toBe(true);
    expect(fila(c, "vuelco-inf")!.informativa).toBe(true);
    expect(c.cumple).toBe(true);
  });

  it("el vuelco propio, con el C1 y el C2 del módulo, es el del módulo", () => {
    // El módulo, en su viga biapoyada con carga uniforme, usa C1 = 1,13 y C2 = 0,454 con la carga en el ala
    const p = perfil("IPE", 300);
    const m = calcSteelBeam(entradaViga(p, 5, 60, 0, 0));
    expect(m.valid).toBe(true);
    const mio = vuelcoTramo(p, m, 5, 60, 1.13, true)!;
    cerca(mio.Mcr, m.Mcr, 1e-9, "Mcr");
    cerca(mio.chi, m.chi_LT, 1e-9, "χLT");
    cerca(mio.MbRd, m.Mb_Rd, 1e-9, "Mb,Rd");
    expect(C2_CARGA).toBe(0.454);
  });

  it("frente al oráculo independiente: Mcr, χLT y Mb,Rd, y las resistencias de la sección", () => {
    for (const c of oraculo.vigas) {
      const p = deNombre(c.perfil, c.grado);
      const m = calcSteelBeam(entradaViga(p, c.L, 1, 1, 1));
      const que = `${c.perfil} ${c.grado} L=${c.L} C1=${c.C1}`;
      expect(m.valid, que).toBe(true);
      cerca(m.Mc_Rd, c.McRd, 5e-3, `${que}: Mc,Rd`);
      cerca(m.Vc_Rd, c.VcRd, 1e-2, `${que}: Vc,Rd`);
      const v = vuelcoTramo(p, m, c.L, 1, c.C1, c.cargaArriba)!;
      cerca(v.Mcr, c.Mcr, 2e-2, `${que}: Mcr`);
      cerca(v.lambda, c.lambdaLT, 1e-2, `${que}: λLT`);
      cerca(v.chi, c.chiLT, 1.5e-2, `${que}: χLT`);
      cerca(v.MbRd, c.MbRd, 2e-2, `${que}: Mb,Rd`);
    }
  });

  it("el vuelco, ala por ala: la que no se comprime no vuelca y la libre manda con su C1", () => {
    const p = perfil("IPE", 300);
    const z = zona("centro", extremo(60, 0, 0, 0, "pos", 2.5), extremo(0), extremo(0, 40));
    const v = vano(5, [z]);
    const vuelco: VuelcoVano = {
      lcrSup: 5,
      lcrInf: 5,
      origenSup: "luz",
      origenInf: "luz",
      tramos: [
        { ala: "superior", desde: 0, hasta: 5, leyes: [parabola(60, 5, "pos"), parabola(30, 5, "otra")] },
        { ala: "inferior", desde: 0, hasta: 5, leyes: [parabola(60, 5, "pos"), parabola(30, 5, "otra")] },
      ],
    };
    const c = comprobarVanoAcero(viga("IPE", 300, [v]), v, vuelco);
    const m = calcSteelBeam(entradaViga(p, 5, 60, 0, 0));
    const esperado = vuelcoTramo(p, m, 5, 60, c1Ley(60, 45, 60, 45), true)!;
    expect(fila(c, "vuelco-sup")!.aprovechamiento).toBeCloseTo(60 / esperado.MbRd, 12);
    expect(fila(c, "vuelco-sup")!.comb).toBe("pos");
    expect(fila(c, "vuelco-sup")!.s).toBe(2.5);
    expect(fila(c, "vuelco-inf")!.informativa).toBe(true);
    expect(fila(c, "vuelco-inf")!.descripcion).toContain("no se comprime");
    // Arriostrada a tercios: tres tramos, y el vuelco baja
    const tercios: VuelcoVano = { ...vuelco, lcrSup: 5 / 3, tramos: [0, 1, 2].map((k) => ({ ala: "superior" as const, desde: (5 * k) / 3, hasta: (5 * (k + 1)) / 3, leyes: [{ comb: "pos", cinco: [60, 60, 60, 60, 60], max: 60, sMax: 2.5, min: 60, sMin: 0 }] })) };
    const c3 = comprobarVanoAcero(viga("IPE", 300, [v]), v, tercios);
    expect(fila(c3, "vuelco-sup")!.aprovechamiento).toBeLessThan(fila(c, "vuelco-sup")!.aprovechamiento);
  });

  it("el ala inferior de un apoyo: con el forjado arriba cuentan como cero los puntos traccionados; con las dos libres, la ley entera", () => {
    const p = perfil("IPE", 300);
    const z = zona("inicio", extremo(35), extremo(-40, 0, 0, 0, "neg", 0), extremo(0, 30));
    const v = vano(6, [z]);
    // Vano interior muy cargado: −40 en los apoyos y +35 en el centro
    const ley = { comb: "neg", cinco: [-40, 15, 35, 15, -40], max: 35, sMax: 3, min: -40, sMin: 0 };
    const m = calcSteelBeam(entradaViga(p, 6, 40, 0, 0));
    const conForjado = comprobarVanoAcero(viga("IPE", 300, [v]), v, { lcrSup: 0, lcrInf: 6, origenSup: "forjado", origenInf: "luz", tramos: [{ ala: "inferior", desde: 0, hasta: 6, leyes: [ley] }] });
    expect(fila(conForjado, "vuelco-sup")!.descripcion).toContain("por el forjado");
    expect(fila(conForjado, "vuelco-inf")!.aprovechamiento).toBeCloseTo(40 / vuelcoTramo(p, m, 6, 40, C1_MAXIMO, false)!.MbRd, 12);
    const libres = comprobarVanoAcero(viga("IPE", 300, [v]), v, {
      lcrSup: 6,
      lcrInf: 6,
      origenSup: "luz",
      origenInf: "luz",
      tramos: [
        { ala: "superior", desde: 0, hasta: 6, leyes: [ley] },
        { ala: "inferior", desde: 0, hasta: 6, leyes: [ley] },
      ],
    });
    const C1 = c1Ley(40, 15, 35, 15);
    expect(C1).toBeLessThan(C1_MAXIMO);
    expect(fila(libres, "vuelco-inf")!.aprovechamiento).toBeCloseTo(40 / vuelcoTramo(p, m, 6, 40, C1, false)!.MbRd, 12);
    expect(fila(libres, "vuelco-sup")!.aprovechamiento).toBeCloseTo(35 / vuelcoTramo(p, m, 6, 35, c1Ley(35, 15, 35, 15), true)!.MbRd, 12);
    expect(fila(libres, "vuelco-inf")!.aprovechamiento).toBeGreaterThan(fila(conForjado, "vuelco-inf")!.aprovechamiento);
  });

  it("la flecha, de la deformada: total con la casi permanente y activa sin la del peso propio", () => {
    const z = zona("centro", extremo(30), extremo(0), extremo(0, 20));
    const flecha: DemandasVano["flecha"] = {
      luz: 6,
      voladizo: null,
      s: [0, 3, 6],
      cuasipermanente: [{ comb: "cp", relativa: [0, 0.012, 0], momento: 20 }],
      caracteristica: [{ comb: "car", relativa: [0, 0.02, 0], momento: 30 }],
      pesoPropio: { comb: "G", relativa: [0, 0.006, 0], momento: 8 },
    };
    const v = vano(6, [z], flecha);
    const c = comprobarVanoAcero(viga("IPE", 300, [v]), v, { lcrSup: 0, lcrInf: 0, origenSup: "forjado", origenInf: "escrita", tramos: [] }, undefined, { flechaActiva: 400 });
    expect(fila(c, "flecha-total")!.aprovechamiento).toBeCloseTo(0.012 / (6 / 300), 12);
    expect(fila(c, "flecha-total")!.comb).toBe("cp");
    expect(fila(c, "flecha-activa")!.aprovechamiento).toBeCloseTo((0.02 - 0.006) / (6 / 400), 12);
    expect(fila(c, "flecha-activa")!.estado).not.toBe("fail");
    const estricta = comprobarVanoAcero(viga("IPE", 300, [v]), v, { lcrSup: 0, lcrInf: 0, origenSup: "forjado", origenInf: "escrita", tramos: [] }, undefined, { flechaActiva: 500 });
    expect(fila(estricta, "flecha-activa")!.estado).toBe("fail");
    expect(estricta.cumple).toBe(false);
  });

  it("el axil de una viga que no está en un diafragma se comprueba como pieza comprimida", () => {
    const z = zona("centro", extremo(30, 0, 0, -200, "c"), extremo(0), extremo(0, 20));
    const v = vano(5, [z]);
    const d = { ...viga("IPE", 300, [v]), axilSinValor: false };
    const vuelco: VuelcoVano = { lcrSup: 0, lcrInf: 5, origenSup: "forjado", origenInf: "luz", tramos: [] };
    const c = comprobarVanoAcero(d, v, vuelco);
    const m = calcSteelColumn(entradaColumna(perfil("IPE", 300), 5, 5, 1, 1, 200, 30, 0));
    expect(fila(c, "axil/Nbz")!.aprovechamiento).toBe(m.checks.find((f) => f.id === "Nbz")!.utilization);
    expect(fila(c, "axil/int2")!.aprovechamiento).toBe(m.checks.find((f) => f.id === "int2")!.utilization);
    expect(fila(c, "axil/LTB")).toBeUndefined();
    // En un diafragma rígido el axil no tiene valor: no hay filas de axil
    const sin = comprobarVanoAcero(viga("IPE", 300, [v]), v, vuelco);
    expect(sin.filas.some((f) => f.id.startsWith("axil/"))).toBe(false);
  });

  it("sin las leyes del vano, el vuelco queda pendiente; y lo que no es un perfil, también", () => {
    const z = zona("centro", extremo(30), extremo(0), extremo(0, 20));
    const v = vano(5, [z]);
    const c = comprobarVanoAcero(viga("IPE", 300, [v]), v, null);
    expect(c.cumple).toBe(false);
    expect(c.pendientes[0]!.motivo).toContain("vuelco");
    const general: DemandasViga = { ...viga("IPE", 300, [v]), seccion: { id: "W", material: "S275", forma: "general", A: 1e-3, Iy: 1e-6, Iz: 1e-6, J: 1e-7 } };
    const g = comprobarVanoAcero(general, v, null);
    expect(g.cumple).toBe(false);
    expect(g.filas.length).toBe(0);
  });
});
