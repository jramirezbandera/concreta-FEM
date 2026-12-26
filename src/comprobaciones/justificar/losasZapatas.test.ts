/**
 * JU4 (`docs/fem3d/justificacion.md` §2): el desarrollo de las losas y de las zapatas aisladas con entradas al azar,
 * sin calcular ningún modelo. Como en `justificar.test.ts`: cada fila que da la comprobación tiene desarrollo y llega
 * a su aprovechamiento, también lo que en los ejemplos casi no sale (linderos con y sin centradora, zapatas
 * flexibles, despegues, cargas fuera de la zapata, losas inclinadas, la mínima reducida de una losa de cimentación).
 */
import { describe, expect, it } from "vitest";
import { woodArmerPesimo } from "../../dimensionado/woodArmer.ts";
import { ARMADURAS_FORJADO, DATOS_ARMADO, type ArmaduraForjado, type BarrasForjado } from "../armado.ts";
import { comprobarLosa, type ArmadoLosa } from "../comprobar/losas.ts";
import { comprobarZapata, type DatosZapata, type OtroPilar, type ZapataCompleta } from "../comprobar/zapatas.ts";
import type { DemandasLosa, EstacionLosa } from "../demandas/losas.ts";
import type { CargaZapata, DemandasZapata } from "../demandas/zapatas.ts";
import { desarrolloLosa, type LeerEstacion, type MomentosEstacion } from "./losas.ts";
import { desarrolloZapata } from "./zapatas.ts";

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
type Azar = ReturnType<typeof azar>;
const cerca = (u: number, v: number) => u === v || (!Number.isFinite(u) && !Number.isFinite(v)) || Math.abs(u - v) <= 1e-6 * Math.max(1, Math.abs(v));

// ─── Zapatas ────────────────────────────────────────────────────────────────────────────────────

function zapata(r: Azar): { D: DemandasZapata; z: ZapataCompleta; d: DatosZapata; otros: OtroPilar[] } {
  const circular = r.uno() < 0.2;
  const cx = r.de([0.3, 0.4, 0.5]);
  const cy = circular ? cx : r.de([0.3, 0.3, 0.6]);
  const [B, L, h] = [r.de([1.2, 1.8, 2.6, 3.4]), r.de([1.2, 1.8, 2.6]), r.de([0.4, 0.5, 0.7, 0.9])];
  const linderos = r.de<string[]>([[], [], ["-x"], ["+x"], ["-y"], ["+y"], ["-x", "-y"], ["+x", "+y"], ["-x", "+y"]]);
  const otros: OtroPilar[] = [];
  const centradoras: string[] = [];
  for (const l of linderos) {
    if (r.uno() < 0.4) continue;
    const s = l[0] === "+" ? -1 : 1;
    const lado = r.uno() < 0.3 ? 0.6 : 0;
    const id = `Q${l}`;
    otros.push({ id, punto: l[1] === "x" ? [5 * s, lado] : [lado, 5 * s] });
    centradoras.push(id);
  }
  const N = r.de([80, 400, 1200]);
  const m = r.de([0, 0.05, 0.2, 0.5]) * N;
  const carga = (comb: string, situacion: string): CargaZapata => ({ comb, situacion: situacion as CargaZapata["situacion"], N: N * r.entre(0.6, 1), Hx: r.de([0, 0.1]) * N * r.entre(-1, 1), Hy: r.de([0, 0.1]) * N * r.entre(-1, 1), Mx: m * r.entre(-1, 1), My: m * r.entre(-1, 1), Mz: r.de([0, 5]) });
  const c = { geo: [carga("G1", "GEO"), carga("G2", "GEO"), carga("S1", "GEO-SIS")], elu: [carga("E1", "ELU-PT"), carga("E2", "ELU-SIS"), carga("E3", "ELU-PT")] };
  const p = () => ({ diametro: r.de([12, 16, 20]), separacion: r.de([100, 150, 250]) });
  return {
    D: { pilar: "P", planta: "N0", punto: [0, 0, 0], giro: 0, seccion: { id: "S", forma: circular ? "circular" : "rectangular" }, material: undefined, cx, cy, circular, combinaciones: { geo: 3, elu: 3 }, cargas: () => c } as unknown as DemandasZapata,
    z: { B, L, h, inferior: { x: p(), y: p() }, ...(r.uno() < 0.4 ? { superior: { x: p(), y: p() } } : {}), ...(linderos.length ? { linderos } : {}), ...(centradoras.length ? { centradoras } : {}) } as unknown as ZapataCompleta,
    d: { fck: r.de([25, 30]), fyk: 500, recubrimiento: 50, tensionAdmisible: r.de([100, 200]), tensionAdmisibleSismo: 250, pesoEspecifico: 18, rozamiento: 0.5, tierras: r.de([0, 0.6]) },
    otros,
  };
}

describe("las zapatas aisladas, al azar", () => {
  it("cada fila tiene desarrollo y llega a su aprovechamiento", () => {
    const r = azar(4);
    const malas: string[] = [];
    const vistas = new Map<string, number>();
    const casos = { flexible: 0, conViga: 0, fuera: 0, lindero: 0, terrenoEntero: 0, terrenoCortado: 0 };
    for (let i = 0; i < 260; i++) {
      const { D, z, d, otros } = zapata(r);
      const c = comprobarZapata(D, z, d, otros);
      if (c.rigida === false) casos.flexible++;
      if (c.centradoras.length) casos.conViga++;
      if (z.linderos?.length) casos.lindero++;
      for (const f of c.filas) {
        const donde = `${i} ${f.id} (${JSON.stringify(z)})`;
        try {
          const x = desarrolloZapata(D, z, d, otros, f.id);
          if (!x) malas.push(`${donde}: sin desarrollo`);
          else if (!cerca(x.u, f.aprovechamiento)) malas.push(`${donde}: ${x.u} frente a ${f.aprovechamiento}`);
          else {
            const id = f.id.replace(/-[xy]$/, "");
            vistas.set(id, (vistas.get(id) ?? 0) + 1);
            if (f.aprovechamiento === Infinity) casos.fuera++;
            const At = x.d.bloques.flatMap((b) => b.pasos).find((p) => p.simbolo === "R_{t}");
            if (At) casos[At.formula ? "terrenoEntero" : "terrenoCortado"]++;
          }
        } catch (e) {
          malas.push(`${donde}: ${(e as Error).message}`);
        }
      }
    }
    expect(malas.slice(0, 8)).toEqual([]);
    for (const [k, n] of Object.entries(casos)) expect(n, k).toBeGreaterThan(10);
    for (const id of ["bearing", "excentricidad", "overturn", "sliding", "deslizamiento-giro", "biela-tirante", "flexion", "cortante", "punzonamiento", "punzonamiento-max", "anclaje", "cuantia-min", "separacion", "separacion-sup", "diametro-min", "armado-sup", "traccion-sup"]) expect(vistas.get(id) ?? 0, id).toBeGreaterThan(5);
  });
});

// ─── Losas ──────────────────────────────────────────────────────────────────────────────────────

function losa(r: Azar): { D: DemandasLosa; a: ArmadoLosa; leer: LeerEstacion } {
  const reticular = r.uno() < 0.5 ? { intereje: 0.8, nervio: r.de([0.12, 0.16]), capa: 0.05 } : null;
  const espesor = reticular ? r.de([0.25, 0.3, 0.4]) : r.de([0.18, 0.25, 0.6]);
  const inclinada = r.uno() < 0.4;
  const cimentacion = !reticular && !inclinada && r.uno() < 0.5;
  const M = r.de([8, 30, 90]) * (reticular ? 0.6 : 1);
  const momentos = new Map<EstacionLosa, { elu: MomentosEstacion; cp: MomentosEstacion }>();
  const dela = (comb: string, escala: number): MomentosEstacion => ({
    comb,
    m: { estatica: [r.entre(-1, 1) * M * escala, r.entre(-1, 1) * M * escala, r.entre(-0.4, 0.4) * M * escala], sismo: r.uno() < 0.3 ? [r.uno() * 5, r.uno() * 5, r.uno() * 2] : [0, 0, 0] },
    ...(inclinada ? { n: { estatica: [r.entre(-80, 120), r.entre(-20, 20)], sismo: [0, r.de([0, 4])] } } : {}),
  });
  const estacion = (k: 1 | 2, i: number, seccion: EstacionLosa["seccion"]): EstacionLosa => {
    const [elu, cp] = [dela("E1", 1), dela("C1", 0.6)];
    const wa = (x: MomentosEstacion) => woodArmerPesimo(...(x.m.estatica as [number, number, number]), ...(x.m.sismo as [number, number, number]));
    const n = (x: MomentosEstacion) => Math.max(0, x.n!.estatica[0]! + Math.abs(x.n!.sismo[0]!) + Math.abs(x.n!.estatica[1]!) + Math.abs(x.n!.sismo[1]!));
    const [w, wc] = [wa(elu), wa(cp)];
    const e = {
      franja: `L:${k === 1 ? "X" : "Y"}1`,
      indice: i,
      s: i,
      tipo: "paso",
      a: i - 0.5,
      b: i + 0.5,
      t0: 0,
      t1: 1,
      enLosa: [-1, 20],
      seccion,
      ancho: seccion === "nervio" ? r.de([0.8, 1.1]) : 1,
      inferior: w.inferiorX,
      superior: w.superiorX,
      combInferior: "E1",
      combSuperior: "E1",
      cortante: r.entre(5, 150) * (reticular ? 0.4 : 1),
      combCortante: "E1",
      sinCortante: null,
      cpInferior: wc.inferiorX,
      cpSuperior: wc.superiorX,
      luz: r.de([4, 6]),
      ...(inclinada ? { axil: { inferior: [{ m: w.inferiorX, n: n(elu), comb: "E1" }], superior: [{ m: w.superiorX, n: n(elu), comb: "E1" }], traccion: n(elu), combTraccion: "E1", compresion: 0, combCompresion: "", cp: n(cp) } } : {}),
    } as unknown as EstacionLosa;
    momentos.set(e, { elu, cp });
    return e;
  };
  const direccion = (k: 1 | 2) => ({
    direccion: k,
    d: k === 1 ? [1, 0] : [0, 1],
    n: k === 1 ? [0, 1] : [-1, 0],
    franjas: [],
    estaciones: Array.from({ length: 6 }, (_, i) => estacion(k, i, reticular ? (i < 2 ? "abaco" : "nervio") : "maciza")),
  });
  const D = { losa: "L", planta: "N1", espesor, material: { id: "H", tipo: "hormigon", fck: r.de([25, 30]) }, reticular, abacos: [], cimentacion, ...(inclinada ? { inclinada: true } : {}), direcciones: [direccion(1), direccion(2)], combinaciones: 1, sinELS: false } as unknown as DemandasLosa;
  const malla = (): BarrasForjado => ({ diametro: r.de([10, 12, 16]), separacion: r.de([100, 150, 200, 250]) });
  const nervio = (): BarrasForjado => ({ diametro: r.de([10, 12, 16]), n: r.de([1, 2]) });
  const cuatro = (b: () => BarrasForjado) => Object.fromEntries(ARMADURAS_FORJADO.map((k) => [k, b()])) as Record<ArmaduraForjado, BarrasForjado>;
  const T: [number, number] = [-1, 2];
  const zona = () => ({ s: [r.de([-1, 1.5]), r.de([3.5, 9])] as [number, number], t: T });
  const EN = { s: [-1, 1.4] as [number, number], t: T, en: "abacos" as const };
  const refuerzos = ARMADURAS_FORJADO.flatMap((armadura) => (r.uno() < 0.5 ? [{ armadura, ...zona(), ...(reticular ? { en: "nervios", barras: nervio() } : { barras: malla() }) }] : []));
  if (reticular) for (const armadura of ARMADURAS_FORJADO) if (r.uno() < 0.4) refuerzos.push({ armadura, ...EN, barras: malla() } as (typeof refuerzos)[number]);
  const cercos = (["x", "y"] as const).flatMap((k) => [
    ...(r.uno() < 0.6 ? [{ direccion: k, ...zona(), cercos: reticular ? { diametro: 6, separacion: r.de([100, 150]), ramas: r.de([1, 2]) } : { diametro: 8, separacion: r.de([100, 150]), ramas: r.de([4, 6]) } }] : []),
    ...(reticular && r.uno() < 0.4 ? [{ direccion: k, ...EN, cercos: { diametro: 8, separacion: 150, ramas: 5 } }] : []),
  ]);
  const a = { base: cuatro(reticular ? nervio : malla), ...(reticular ? { abacos: cuatro(malla) } : {}), refuerzos, cercos, recubrimiento: DATOS_ARMADO.recubrimiento, fyk: 500, exposicion: r.de(["XC1", "XC2", "XC4"]), ...(cimentacion && r.uno() < 0.6 ? { minimaReducida: true } : {}) } as unknown as ArmadoLosa;
  return { D, a, leer: (e, comb) => { const x = momentos.get(e)!; return comb === null ? x.cp : x.elu; } };
}

describe("las losas, al azar", () => {
  it.each([true, false])("cada fila tiene desarrollo y llega a su aprovechamiento (con los momentos de la estación: %s)", (conMomentos) => {
    const r = azar(5);
    const malas: string[] = [];
    const vistas = new Map<string, number>();
    const casos = { inclinada: 0, reducida: 0, dosCapas: 0, cercos: 0, sobrearmada: 0 };
    for (let i = 0; i < 90; i++) {
      const { D, a, leer } = losa(r);
      const c = comprobarLosa(D, a);
      if (D.inclinada) casos.inclinada++;
      if (a.cercos!.length) casos.cercos++;
      c.filas.forEach((f, n) => {
        const donde = `${i} ${f.id} ${f.seccion}`;
        try {
          const x = desarrolloLosa(D, a, n, conMomentos ? leer : undefined);
          if (!x) return void malas.push(`${donde}: sin desarrollo`);
          if (!cerca(x.u, f.aprovechamiento)) return void malas.push(`${donde}: ${x.u} frente a ${f.aprovechamiento}`);
          const id = f.id.split("/")[1]!;
          vistas.set(id, (vistas.get(id) ?? 0) + 1);
          if (f.descripcion.includes("1,2") || x.d.bloques.some((b) => b.titulo === "Armadura mínima reducida")) casos.reducida++;
          const pasos = x.d.bloques.flatMap((b) => b.pasos);
          if (pasos.some((p) => p.simbolo === "c_{2}")) casos.dosCapas++;
          if (x.limita === "el hormigón comprimido") casos.sobrearmada++;
        } catch (e) {
          malas.push(`${donde}: ${(e as Error).message}`);
        }
      });
    }
    expect(malas.length + " " + malas.slice(0, 10).join("\n")).toBe("0 ");
    for (const [k, n] of Object.entries(casos)) if (k !== "sobrearmada") expect(n, k).toBeGreaterThan(5);
    for (const id of ["bending", "as-min", "as-max", "bar-spacing", "bar-spacing-maciza", "cracking", "shear", "shear-max", "rho-w-min", "capas", "libre"]) expect(vistas.get(id) ?? 0, id).toBeGreaterThan(5);
  });
});
