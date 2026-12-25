/**
 * JU3 (`docs/fem3d/justificacion.md` §2): el desarrollo de los pilares y del punzonamiento con entradas al azar, sin
 * calcular ningún modelo. Lo que en los ejemplos casi no sale (circulares, tracción, torsión armada, secciones
 * aplastadas, estaciones interiores, bordes, huecos, puntas de muro, placas) tiene que llegar también al número de
 * cada fila, y ninguna fila puede quedarse sin desarrollo. Con todos los ejemplos, `src/visor/justificacion.test.ts`.
 */
import { describe, expect, it } from "vitest";
import { seccionCatalogo } from "../../../validacion/ae/modelos.ts";
import type { Vec2 } from "../../compilador/fisico.ts";
import { ejesArmado } from "../../compilador/franjas.ts";
import type { ArmadoPilar } from "../armado.ts";
import { armadoPunzonamiento, comprobarPunzonamiento, type ArmadoPunzonamiento } from "../comprobar/punzonamiento.ts";
import { comprobarTramo, seccionPilarEsviada, superficiePilar } from "../comprobar/pilares.ts";
import { momentoEsviado } from "../comprobar/flexionEsviada.ts";
import type { Demanda, DemandasTramo } from "../demandas/pilares.ts";
import { areaCargada, type DemandaPunzonamiento, type FormaArea } from "../demandas/punzonamiento.ts";
import { areaPunta, type PuntaMuro } from "../demandas/puntasMuro.ts";
import { perfilPlaca } from "../placas.ts";
import { desarrolloPilar } from "./pilares.ts";
import { desarrolloPunzonamiento } from "./punzonamiento.ts";
import { agotarSeccion } from "./seccionAgotada.ts";

/** Al azar, siempre lo mismo. */
function azar(semilla: number) {
  let s = semilla >>> 0;
  const uno = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { uno, entre: (a: number, b: number) => a + (b - a) * uno(), de: <T>(l: readonly T[]): T => l[Math.floor(uno() * l.length)]! };
}

function tramo(r: ReturnType<typeof azar>, circular: boolean): { t: DemandasTramo; a: ArmadoPilar } {
  const [b, h] = [r.de([0.25, 0.3, 0.4, 0.5]), r.de([0.25, 0.3, 0.4, 0.6])];
  const D = r.de([0.35, 0.4, 0.5]);
  const fck = r.de([25, 30, 40]);
  const Ac = circular ? (Math.PI * D * D) / 4 : b * h;
  const Nmax = (1000 * fck * Ac) / 1.5;
  const n = r.de([-0.05, 0, 0.1, 0.3, 0.6, 1.1]);
  const sismica = r.uno() < 0.4;
  const demanda = (comb: string): Demanda => ({
    comb,
    esfuerzos: [-n * Nmax * r.entre(0.7, 1), r.entre(-90, 90), r.entre(-90, 90), r.de([0, 0, 0.4, 25]) * r.entre(0.3, 1), r.de([0, 1, 1]) * r.entre(-120, 120), r.de([0, 1, 1]) * r.entre(-120, 120)],
    ...(sismica ? { sismica: true as const, pesimos: true as const } : {}),
  });
  const extremo = (s: number) => ({ s, demandas: [demanda("A"), demanda("A"), demanda("B")] });
  const L = r.de([2.4, 3, 5.5]);
  const t = {
    planta: "N1",
    plantaBase: "N0",
    seccion: circular ? { id: "C", forma: "circular", D, material: "H" } : { id: "R", forma: "rectangular", b, h, material: "H" },
    material: { id: "H", tipo: "hormigon", fck },
    giro: 0,
    longitud: L + 0.3,
    longitudLibre: L,
    base: extremo(0),
    cabeza: extremo(L),
    centro: extremo(L / 2),
    ...(r.uno() < 0.3 ? { interior: [0.2, 0.35, 0.8].map((k) => ({ ...demanda("A"), s: k * L })) } : {}),
    ...(sismica && r.uno() < 0.7 ? { sismo: { ac: r.de([0.13, 0.2]), mu: 2 } } : {}),
  } as unknown as DemandasTramo;
  const cercos = { diametro: r.de([6, 8]), separacion: r.de([100, 150, 250]) };
  const a: ArmadoPilar = {
    ...(circular ? { anillo: { n: r.de([6, 7, 9, 12]), diametro: r.de([12, 16, 20]) } } : { esquinas: r.de([12, 16, 25]), ...(r.uno() < 0.6 ? { caraB: { n: r.de([1, 2]), diametro: 12 } } : {}), ...(r.uno() < 0.6 ? { caraH: { n: r.de([1, 3]), diametro: r.de([12, 16]) } } : {}) }),
    cercos,
    ...(r.uno() < 0.5 ? { cercosPie: { ...cercos, separacion: 75 }, cercosCabeza: { diametro: 8, separacion: 100 } } : {}),
    recubrimiento: 30,
    fyk: 500,
    phiEf: 2,
  };
  return { t, a };
}

describe("los pilares, al azar", () => {
  it.each([["rectangulares", false], ["circulares", true]] as const)("%s: todas las filas llegan a su número", (_, circular) => {
    const vistas = new Map<string, number>();
    const malas: string[] = [];
    for (let i = 0; i < 90; i++) {
      const { t, a } = tramo(azar(1000 + i), circular);
      for (const f of comprobarTramo(t, a).filas) {
        try {
          const d = desarrolloPilar(t, a, f);
          if (!d) malas.push(`${i} ${f.id}: sin desarrollo`);
          else vistas.set(f.id, (vistas.get(f.id) ?? 0) + 1);
        } catch (e) {
          malas.push(`${i} ${f.id} (${f.extremo}${f.s !== undefined ? ` s = ${f.s}` : ""}): ${(e as Error).message}`);
        }
      }
    }
    expect(malas.slice(0, 12)).toEqual([]);
    for (const id of circular ? ["flexion-check", "flexotraccion", "cortante", "biela", "lambda", "sismo-cuantia-min"] : ["biaxial-check", "flexotraccion", "cortante-esviado", "nm-y", "nm-z", "sismo-cuantia-min", "cercos-interiores"]) expect(vistas.get(id) ?? 0, id).toBeGreaterThan(5);
    for (const id of ["traccion", "nd-max", "torsion-hormigon", "torsion-biela", "torsion-cercos", "torsion-longitudinal", "torsion-separacion", "torsion-barras"]) expect(vistas.get(id) ?? 0, id).toBeGreaterThan(3);
  }, 60_000);

  it("el plano de agotamiento que se enseña da el momento de la comprobación, buscado por otro camino", () => {
    let [menor, mayor] = [Infinity, 0];
    for (let i = 0; i < 60; i++) {
      const r = azar(5000 + i);
      const { t, a } = tramo(r, false);
      const geo = { b: 1000 * (t.seccion as { b: number }).b, h: 1000 * (t.seccion as { h: number }).h, fck: (t.material as { fck: number }).fck };
      const sup = superficiePilar(geo, a);
      const N = r.entre(-0.8 * sup.NtRd, 0.9 * sup.NRdMax);
      const [My, Mz] = [r.entre(0, 100), r.entre(0, 100)];
      const e = agotarSeccion(seccionPilarEsviada(geo, a), N, My, Mz)!;
      expect(Math.abs(e.N - N)).toBeLessThan(1e-3);
      expect(Math.abs(e.My * Mz - e.Mz * My) / (Math.hypot(e.My, e.Mz) * Math.hypot(My, Mz))).toBeLessThan(1e-4);
      const q = momentoEsviado(sup, N, My, Mz)! / Math.hypot(e.My, e.Mz);
      [menor, mayor] = [Math.min(menor, q), Math.max(mayor, q)];
    }
    // La superficie, por puntos, queda por dentro
    expect(mayor).toBeLessThan(1.001);
    expect(menor).toBeGreaterThan(0.985);
  });
});

const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

function union(r: ReturnType<typeof azar>, que: "pilar" | "punta" | "placa"): { D: DemandaPunzonamiento; a: ArmadoPunzonamiento } {
  const contorno = rect(-r.de([8, 8, 0.2, 0.35]), -r.de([8, 8, 0.2, 0.5]), 8, 8);
  const reticular = r.uno() < 0.4;
  const abacos = reticular ? [rect(-1.2, -1.2, 1.2, 1.2)] : null;
  const huecos = r.uno() < 0.3 ? [rect(0.6, -0.5, 1.4, 0.5)] : [];
  const combos = ["A", "B"].map((nombre) => {
    const sismo = r.uno() < 0.4;
    return { nombre, Fz: -r.entre(100, 700), Mx: que === "punta" ? 0 : r.entre(-60, 60), My: que === "punta" ? 0 : r.entre(-60, 60), aFz: sismo ? r.entre(0, 900) : 0, aMx: sismo && que !== "punta" ? 20 : 0, aMy: sismo && que !== "punta" ? 30 : 0, FzVigasPlanas: 0 };
  });
  const s = seccionCatalogo("HEB200", "S275");
  const forma: FormaArea | null = que === "placa" ? null : r.uno() < 0.3 ? { tipo: "circulo", D: 0.4 } : { tipo: "rectangulo", h: r.de([0.3, 0.5]), b: r.de([0.3, 0.4]) };
  const giro = r.de([0, 0, 90]);
  const area = (tramo: "inferior" | "superior") => ({ ...areaCargada([0, 0], giro, forma, "S", tramo, [contorno], abacos), ...(que === "placa" ? { perfil: perfilPlaca(s, { id: s.material, tipo: "acero" } as never)! } : {}) });
  const punta: PuntaMuro = { muro: "M", extremo: "inicio", p: [0, 0], u: [-1, 0], largo: 3, espesor: 0.25, maciza: true };
  const base = { "x-inf": { diametro: 12, separacion: 150 }, "y-inf": { diametro: 12, separacion: 200 }, "x-sup": { diametro: r.de([12, 16]), separacion: 150 }, "y-sup": { diametro: 12, separacion: 125 } };
  const D = {
    pilar: "P",
    planta: "F",
    losa: "L",
    espesor: r.de([0.22, 0.3, 0.35]),
    material: { id: "H", tipo: "hormigon", fck: 25 },
    reticular,
    cimentacion: false,
    ejes: ejesArmado({ eje1: 0 }),
    punto: [r.de([0, 0.05]), 0],
    areas: que === "punta" ? { inferior: areaPunta(punta, 0.25, [contorno], abacos) } : { inferior: area("inferior"), ...(que === "pilar" ? { superior: area("superior") } : {}) },
    contornos: [contorno],
    huecos,
    abacos,
    vigasPlanas: [],
    vigas: [],
    combos,
    ...(que === "punta" ? { punta: { ...punta, acumulado: [0, 0.3, 0.8].map((x, i) => ({ s: x, combos: combos.map((c) => ({ ...c, Fz: c.Fz * (1 + 0.1 * i) })) })) } } : {}),
  } as unknown as DemandaPunzonamiento;
  const cercos = r.uno() < 0.6 ? { diametro: r.de([8, 10]), ramas: r.de([2, 4]), separacion: r.de([100, 150]) } : undefined;
  const placa = que === "placa" ? { a: 350, b: 300, t: 25 } : undefined;
  return { D, a: armadoPunzonamiento((reticular ? { base: {}, abacos: base } : { base }) as never, cercos, undefined, placa) };
}

describe("el punzonamiento, al azar", () => {
  it.each(["pilar", "punta", "placa"] as const)("%s: todas las filas llegan a su número", (que) => {
    const vistas = new Map<string, number>();
    const posiciones = new Set<string>();
    const malas: string[] = [];
    for (let i = 0; i < 150; i++) {
      const { D, a } = union(azar(9000 + i), que);
      const c = comprobarPunzonamiento(D, a);
      for (const k of c.casos) posiciones.add(k.circular ? "circular" : k.posicion);
      for (const f of c.filas) {
        const id = f.id.split("/")[1]!;
        try {
          const d = desarrolloPunzonamiento(D, a, f.id);
          if (!d) malas.push(`${i} ${f.id}: sin desarrollo`);
          else if (Math.abs(d.u - f.aprovechamiento) > 1e-6 * Math.max(1, f.aprovechamiento)) malas.push(`${i} ${f.id}: ${d.u} y ${f.aprovechamiento}`);
          else vistas.set(id, (vistas.get(id) ?? 0) + 1);
        } catch (e) {
          malas.push(`${i} ${f.id}: ${(e as Error).message}`);
        }
      }
    }
    expect(malas.slice(0, 12)).toEqual([]);
    for (const id of ["punz-rho-min", "punz-ved-max", "punz-ved-vrdc", "punz-ved-vrdcs", "punz-sr-max", "punz-st-max", "punz-asw-min", "abaco-u1", "abaco-uout", ...(que === "placa" ? ["placa-espesor", "placa-presion"] : [])]) expect(vistas.get(id) ?? 0, id).toBeGreaterThan(3);
    if (que === "pilar") expect([...posiciones].sort()).toEqual(["borde", "circular", "esquina", "interior"]);
  }, 60_000);
});
