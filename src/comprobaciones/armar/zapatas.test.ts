/**
 * Fase CO5 (`docs/fem3d/comprobaciones.md` §8.9, criterios 12 y 13): proponer una zapata.
 *
 * Lo propuesto cumple, y con cualquiera de sus puestos uno menos (el lado, el canto, cada parrilla)
 * no; la posición (linderos, centradoras) y el hormigón del proyecto se quedan; es determinista. Con
 * demandas escritas a mano, de una zapata de 600 a 1 100 kN con momentos en las dos direcciones.
 */
import { describe, expect, it } from "vitest";
import type { CargaZapata } from "../demandas/zapatas.ts";
import { sintetica } from "../../../validacion/co/modelosZapatas.ts";
import { comprobarZapata, datosZapata, type ZapataCompleta } from "../comprobar/zapatas.ts";
import { AHORRO_RECTANGULAR, buscarZapata, CANTOS, LADOS, proponerZapata, RELACION_LADOS, tablaBarrasZapata } from "./zapatas.ts";

const carga = (comb: string, situacion: CargaZapata["situacion"], N: number, Mx: number, My: number, Hx = 0, Hy = 0): CargaZapata => ({ comb, situacion, N, Mx, My, Hx, Hy });
const GEO = [carga("GEO-1", "GEO", 600, 30, -45, 12, 5), carga("GEO-2", "GEO", 420, -60, 20, -18, 9), carga("GEO-3", "GEO", 800, 5, 80, 25, 0)];
const ELU = [carga("ELU-1", "ELU-PT", 850, 45, -70, 18, 8), carga("ELU-2", "ELU-PT", 600, -90, 30, -27, 14), carga("ELU-3", "ELU-PT", 1100, 8, 120, 38, 0)];
const DATOS = datosZapata(25, { recubrimientoZapatas: 50 }, { tensionAdmisible: 200, tierras: 0.5 });

describe("CO5: proponer una zapata", () => {
  const barras = tablaBarrasZapata();

  it("la tabla de barras, de menos a más acero por metro", () => {
    const a = barras.map((b) => (Math.PI * b.diametro ** 2) / 4 / b.separacion);
    for (let i = 1; i < a.length; i++) expect(a[i]!).toBeGreaterThanOrEqual(a[i - 1]! - 1e-12);
    expect(LADOS[0]).toBe(0.8);
    expect(CANTOS[0]).toBe(0.4);
    expect(LADOS.at(-1)).toBe(8);
  });

  for (const [nombre, linderos] of [["centrada", []], ["medianera", ["-x"]], ["esquina", ["+x", "-y"]]] as const) {
    it(`${nombre}: cumple, y un puesto menos en cualquier cosa, no`, () => {
      const D = sintetica(GEO, ELU, { cx: 0.5, cy: 0.3 });
      const previa = { ...(linderos.length ? { linderos: [...linderos] } : {}), material: "H" };
      const p = proponerZapata(D, previa, DATOS);
      expect(p.motivo).toBeUndefined();
      const z = p.zapata!;
      expect(z.linderos ?? []).toEqual(linderos);
      expect(z.material).toBe("H");
      // CO5-i: una centrada, cuadrada; con linderos, puede ser rectangular, sin pasar de RELACION_LADOS
      if (!linderos.length) expect(z.B).toBe(z.L);
      expect(Math.max(z.B, z.L)).toBeLessThanOrEqual(RELACION_LADOS * Math.min(z.B, z.L) + 1e-9);
      const cz = comprobarZapata(D, z, DATOS);
      expect(cz.cumple).toBe(true);
      // Rígida por defecto (vuelo ≤ 2h), salvo que ningún canto de la tabla lo consiga (aviso)
      if (!p.aviso) expect(cz.rigida).toBe(true);
      // Un puesto menos: el lado (los dos a la vez si es cuadrada; cada uno si no), el canto, cada dirección de la parrilla inferior
      const menos: ZapataCompleta[] = [];
      const [ib, il] = [LADOS.indexOf(z.B), LADOS.indexOf(z.L)];
      if (z.B === z.L) {
        if (ib > 0 && LADOS[ib - 1]! >= 0.5 + 0.3) menos.push({ ...z, B: LADOS[ib - 1]!, L: LADOS[ib - 1]! });
      } else {
        if (ib > 0 && LADOS[ib - 1]! >= 0.5 + 0.3 && Math.max(LADOS[ib - 1]!, z.L) <= RELACION_LADOS * Math.min(LADOS[ib - 1]!, z.L)) menos.push({ ...z, B: LADOS[ib - 1]! });
        if (il > 0 && LADOS[il - 1]! >= 0.3 + 0.3 && Math.max(z.B, LADOS[il - 1]!) <= RELACION_LADOS * Math.min(z.B, LADOS[il - 1]!)) menos.push({ ...z, L: LADOS[il - 1]! });
      }
      const ih = CANTOS.indexOf(z.h);
      // Un canto menos: no cumple o deja de ser rígida
      if (ih > 0) {
        const c = comprobarZapata(D, { ...z, h: CANTOS[ih - 1]! }, DATOS);
        expect(!c.cumple || (!p.aviso && c.rigida === false)).toBe(true);
      }
      for (const k of ["x", "y"] as const) {
        const ib = barras.findIndex((b) => b.diametro === z.inferior[k].diametro && b.separacion === z.inferior[k].separacion);
        if (ib > 0) menos.push({ ...z, inferior: { ...z.inferior, [k]: barras[ib - 1]! } });
      }
      expect(menos.length).toBeGreaterThan(0);
      for (const m of menos) expect(comprobarZapata(D, m, DATOS).cumple, JSON.stringify(m)).toBe(false);
      // Determinista
      expect(proponerZapata(D, previa, DATOS).zapata).toEqual(z);
    });
  }

  it("rígidas por defecto: el canto sube hasta vuelo ≤ 2h; con zapatasRigidas false, el menor que cumple", () => {
    const D = sintetica(GEO, ELU, { cx: 0.5, cy: 0.3 });
    // (con 150 kPa: con 200, la menor que cumple ya es rígida)
    const terreno = { tensionAdmisible: 150, tierras: 0.5 };
    const flex = datosZapata(25, { recubrimientoZapatas: 50, zapatasRigidas: false }, terreno);
    const rigidas = datosZapata(25, { recubrimientoZapatas: 50 }, terreno);
    expect(rigidas.rigidas).toBe(true);
    const r = proponerZapata(D, {}, rigidas);
    const f = proponerZapata(D, {}, flex);
    expect(r.comprobacion.rigida).toBe(true);
    expect(r.zapata!.h).toBeGreaterThanOrEqual((r.zapata!.B - 0.5) / 4 - 1e-9);
    expect(f.zapata!.h).toBeLessThanOrEqual(r.zapata!.h);
    // Con estas cargas, la menor que cumple es flexible: la rígida lleva más canto
    expect(f.comprobacion.rigida).toBe(false);
    expect(r.zapata!.h).toBeGreaterThan(f.zapata!.h);
    // La de esquina sin centradoras vuela más de 2·2,00 m: se propone flexible, con su aviso
    const e = proponerZapata(D, { linderos: ["+x", "-y"] }, rigidas);
    expect(e.zapata).not.toBeNull();
    expect(e.aviso).toMatch(/rígida/);
    expect(e.comprobacion.rigida).toBe(false);
    // …y es la misma que sin pedir rígidas
    expect(e.zapata).toEqual(proponerZapata(D, { linderos: ["+x", "-y"] }, flex).zapata);
  });

  it("CO5-i: con linderos, la rectangular sólo si ahorra hormigón frente a la cuadrada; nunca más que ella", () => {
    for (const linderos of [["-x"], ["+y"], ["+x", "-y"]] as const) {
      const D = sintetica(GEO, ELU, { cx: 0.4, cy: 0.4 });
      const previa = { linderos: [...linderos] };
      const z = proponerZapata(D, previa, DATOS).zapata!;
      const q = buscarZapata(D, previa, DATOS, [], false).zapata!;
      expect(q.B).toBe(q.L);
      const [v, vq] = [z.B * z.L * z.h, q.B * q.L * q.h];
      expect(v).toBeLessThanOrEqual(vq);
      if (z.B !== z.L) expect(v).toBeLessThanOrEqual((1 - AHORRO_RECTANGULAR) * vq + 1e-12);
      else expect(z).toEqual(q);
    }
    // Con estas cargas, la medianera sale rectangular y alargada a lo largo del lindero
    const m = proponerZapata(sintetica(GEO, ELU, { cx: 0.4, cy: 0.4 }), { linderos: ["-x"] }, DATOS).zapata!;
    expect(m.L).toBeGreaterThan(m.B);
  });

  it("sin la tensión admisible, no hay propuesta", () => {
    const p = proponerZapata(sintetica(GEO, ELU), undefined, datosZapata(25, undefined, undefined));
    expect(p.zapata).toBeNull();
    expect(p.motivo).toContain("tensión admisible");
  });

  it("con un pilar que tira de la zapata, se propone con las demás y el arranque queda pendiente", () => {
    const D = sintetica([...GEO, carga("GEO-4", "GEO", -20, 0, 0)], ELU);
    const p = proponerZapata(D, undefined, DATOS);
    expect(p.zapata).not.toBeNull();
    expect(p.comprobacion.cumple).toBe(false);
    expect(p.comprobacion.pendientes.every((x) => x.arranque)).toBe(true);
  });

  it("si no cabe en la tabla, no hay propuesta y dice por qué", () => {
    const p = proponerZapata(sintetica([carga("GEO-1", "GEO", 60000, 0, 0)], [carga("ELU-1", "ELU-PT", 80000, 0, 0)]), undefined, DATOS);
    expect(p.zapata).toBeNull();
    expect(p.motivo).toContain("terreno");
  });
});
