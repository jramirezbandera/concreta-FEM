/**
 * Fase AE (`docs/fem3d/acero.md`): las comprobaciones de acero en un edificio entero
 * (`validacion/ae/modelos.ts`): que cada pieza va por su comprobación, lo que deciden los
 * arriostramientos y las longitudes de pandeo (AE-a, AE-b), las propiedades que tienen que cumplirse
 * (más carga, más aprovechamiento; más acero, menos) y que el catálogo nuevo se compila y pesa lo suyo.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { consultasDe } from "../../validacion/ae/congelar.ts";
import { edificioAcero } from "../../validacion/ae/modelos.ts";
import { comprobarArmado } from "../agente/armaduraBase.ts";
import { pesoPropioCalculado } from "../agente/sensatez.ts";
import type { Consultas } from "../compilador/consultas.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { comprobarBarras } from "./barras.ts";
import { calcSteelBeam } from "./concreta/lib/calculations/steelBeams.ts";
import { entradaViga } from "./comprobar/vigasAcero.ts";
import { perfilAcero } from "./acero/perfil.ts";
import { demandasViga } from "./demandas/vigas.ts";
import { forjadoSobre, tramosEntreArriostramientos, vuelcoVano, MUESTRAS } from "./demandas/vigasAcero.ts";
import { comprobarPilares } from "./pilares.ts";
import { comprobarVigas } from "./vigas.ts";

let q: Consultas;
const f = edificioAcero();

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
  q = consultasDe(f);
});

const vanosDe = (c: Consultas, acero?: Parameters<typeof comprobarVigas>[3] extends infer O ? (O extends { acero?: infer A } ? A : never) : never) => {
  const r = comprobarVigas(c, undefined, undefined, { filas: true, ...(acero ? { acero } : {}) });
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return new Map(r.valor.vigas.flatMap((x) => x.vanos.map((v) => [`${x.viga}/${v.vano}`, v] as const)));
};
const u = (v: { filas?: { id: string; aprovechamiento: number | null }[] } | undefined, id: string) => v?.filas?.find((x) => x.id === id)?.aprovechamiento ?? null;

describe("AE: un edificio de acero", () => {
  it("el catálogo nuevo se compila: el peso propio es γ·A·L de cada perfil más la losa", () => {
    const A = (id: string) => {
      const s = f.secciones.find((x) => x.id === id)!;
      if (s.forma !== "I" && s.forma !== "perfil") throw new Error(id);
      return s.perfil.A * 1e-4;
    };
    const z: Record<string, number> = { C: 0, P1: 4, CUB: 7.5 };
    let W = 0.15 * 60 * 25;
    for (const p of f.pilares!) W += 78.5 * A(p.seccion) * 7.5;
    for (const v of f.vigas!) for (let i = 1; i < v.puntos.length; i++) W += 78.5 * A(v.seccion) * Math.hypot(v.puntos[i]![0] - v.puntos[i - 1]![0], v.puntos[i]![1] - v.puntos[i - 1]![1]);
    for (const b of f.barras!) W += 78.5 * A(b.seccion) * Math.hypot(b.fin.x - b.inicio.x, b.fin.y - b.inicio.y, z[b.fin.planta]! - z[b.inicio.planta]!);
    const calculado = [...pesoPropioCalculado(f, undefined)!.values()].reduce((a, b) => a + b, 0);
    expect(Math.abs(calculado / W - 1)).toBeLessThan(1e-9);
  });

  it("cada pieza de acero va por su comprobación y ninguna queda «sin armado»", () => {
    const p = comprobarPilares(q, undefined, undefined, { filas: true });
    const v = comprobarVigas(q, undefined, undefined, { filas: true });
    const b = comprobarBarras(q, { filas: true });
    if (!p.valido || !v.valido || !b.valido) throw new Error("no se comprueba");
    expect(p.valor.resumen).toMatchObject({ tramos: 12, acero: 12, sinArmado: 0, noCumplen: 0 });
    expect(v.valor.resumen).toMatchObject({ vanos: 14, acero: 14, sinArmado: 0, noCumplen: 0 });
    expect(b.valor.resumen).toMatchObject({ barras: 5, noCumplen: 0 });
    for (const x of p.valor.pilares) for (const t of x.tramos) expect([t.origen, t.texto]).toEqual(["acero", "HEB 200 · S275"]);
    for (const x of v.valor.vigas) for (const t of x.vanos) expect(t.origen).toBe("acero");

    const porId = new Map(b.valor.barras.map((x) => [x.barra, x]));
    expect(porId.get("D1")!.texto).toBe("SHS 100×5 · S275");
    expect(porId.get("H1")!.texto).toBe("CHS Ø139,7×5 · S275");
    expect(porId.get("M1")!.texto).toBe("2UPN 120 · S275");
    // Los angulares de la cruz, sólo a tracción y con su sección bruta
    for (const id of ["X1", "X2"]) {
      const x = porId.get(id)!;
      expect(x.texto).toBe("L 80×8 · S275");
      expect(x.filas!.map((y) => y.id)).toEqual(["traccion"]);
      expect(x.cumple).toBe(true);
    }
    // El tubo cuadrado pandea con la curva de los conformados en frío y los dos planos iguales
    const d1 = porId.get("D1")!;
    expect(u(d1, "Nby")).toBe(u(d1, "Nbz"));
  });

  it("AE-b: el forjado sujeta el ala superior; sin él, vuelca con la luz del vano", () => {
    expect(forjadoSobre(q, "P1-X0", 0.1, 5.9)).toBe(true);
    expect(forjadoSobre(q, "CUB-X0", 0.1, 5.9)).toBe(false);
    const vanos = vanosDe(q);
    for (const [id, v] of vanos) {
      const sup = v.filas!.find((x) => x.id === "vuelco-sup")!;
      if (id.startsWith("P1-")) {
        expect(sup.informativa, id).toBe(true);
        expect(sup.descripcion, id).toContain("por el forjado");
      } else {
        expect(sup.informativa, id).toBeUndefined();
        expect(sup.aprovechamiento, id).toBeGreaterThan(0);
      }
      // El ala inferior, libre en todo el vano: se comprueba donde se comprime (los apoyos)
      expect(v.filas!.some((x) => x.id === "vuelco-inf"), id).toBe(true);
    }
    const d = demandasViga(q, "CUB-X0");
    if (!d.valido) throw new Error("sin demandas");
    const v0 = d.valor.vanos[0]!;
    const vu = vuelcoVano(q, "CUB-X0", v0);
    if (!vu.valido) throw new Error("sin vuelco");
    expect(vu.valor.origenSup).toBe("luz");
    expect(vu.valor.lcrSup).toBeCloseTo(v0.hasta - v0.desde, 12);
    expect(vu.valor.tramos.map((t) => t.ala)).toEqual(["superior", "inferior"]);
    // Las leyes: una por combinación de ELU, con sus cinco puntos entre las muestras
    const t = vu.valor.tramos[0]!;
    expect(t.leyes.length).toBe(d.valor.combinaciones);
    for (const l of t.leyes) {
      expect(l.max).toBeGreaterThanOrEqual(Math.max(...l.cinco) - 1e-12);
      expect(l.min).toBeLessThanOrEqual(Math.min(...l.cinco) + 1e-12);
    }
    expect(MUESTRAS % 4).toBe(0);
    expect(tramosEntreArriostramientos(0.1, 5.9, 2)).toEqual([[0.1, 2.1], [2.1, 4.1], [4.1, 5.9]]);
    expect(tramosEntreArriostramientos(0, 6, 0)).toEqual([]);
  });

  it("AE-a y AE-b escritos: β alarga el pandeo y los arriostramientos acortan el vuelco", () => {
    const base = vanosDe(q);
    const escrito = vanosDe(q, { "CUB-X0": { lcrSup: 2 }, "CUB-Y1": { lcrSup: 0, lcrInf: 2.5 } });
    expect(u(escrito.get("CUB-X0/0"), "vuelco-sup")!).toBeLessThan(u(base.get("CUB-X0/0"), "vuelco-sup")!);
    expect(escrito.get("CUB-Y1/0")!.filas!.find((x) => x.id === "vuelco-sup")!.descripcion).toContain("(escrito)");
    expect(u(escrito.get("CUB-Y1/0"), "vuelco-inf")!).toBeLessThan(u(base.get("CUB-Y1/0"), "vuelco-inf")!);
    // Lo demás no cambia
    expect(u(escrito.get("CUB-X1/0"), "vuelco-sup")).toBe(u(base.get("CUB-X1/0"), "vuelco-sup"));
    expect(u(escrito.get("CUB-X0/0"), "bending")).toBe(u(base.get("CUB-X0/0"), "bending"));

    const tramo = (acero?: Record<string, { betaY?: number; betaZ?: number }>) => {
      const r = comprobarPilares(q, undefined, undefined, { ids: ["S4"], filas: true, ...(acero ? { acero } : {}) });
      if (!r.valido) throw new Error("no");
      return r.valor.pilares[0]!.tramos.find((t) => t.planta === "P1")!;
    };
    const [uno, dos] = [tramo(), tramo({ S4: { betaY: 2, betaZ: 2 } })];
    expect(u(dos, "Nbz")!).toBeGreaterThan(1.5 * u(uno, "Nbz")!);
    expect(u(dos, "Nby")!).toBeGreaterThan(u(uno, "Nby")!);
    expect(u(dos, "MyRd")).toBe(u(uno, "MyRd"));
  });

  it("identidad en el edificio: la flexión de un vano es la del módulo con el momento de su zona", () => {
    const d = demandasViga(q, "CUB-X1");
    if (!d.valido) throw new Error("sin demandas");
    const v = d.valor.vanos[0]!;
    const p = perfilAcero(d.valor.seccion, d.valor.material);
    if ("motivo" in p) throw new Error(p.motivo);
    let mayor = 0;
    for (const z of v.zonas) for (const e of [z.positivo, z.negativo, z.cortante]) mayor = Math.max(mayor, calcSteelBeam(entradaViga(p, v.hasta - v.desde, Math.abs(e.esfuerzos[4]!), Math.abs(e.esfuerzos[2]!), Math.abs(e.esfuerzos[2]!))).checks.find((x) => x.id === "bending")!.utilization);
    expect(u(vanosDe(q).get("CUB-X1/0"), "bending")).toBe(mayor);
  });

  it("más carga en la cubierta sube todo lo de la cubierta, y deja de cumplir", () => {
    const [base, triple] = [vanosDe(q), vanosDe(consultasDe(edificioAcero({ cubierta: 3 })))];
    for (const [id, v] of base) {
      if (!id.startsWith("CUB-")) continue;
      for (const fila of ["bending", "shear", "vuelco-sup", "flecha-total"]) expect(u(triple.get(id), fila)!, `${id}: ${fila}`).toBeGreaterThan(u(v, fila)!);
    }
    expect([...triple].filter(([, v]) => !v.cumple).map(([id]) => id)).toEqual(["CUB-X0/0", "CUB-Y1/0"]);
  });

  it("con S355, la flexión de la sección baja con el límite elástico y la flecha no cambia", () => {
    const [s275, s355] = [vanosDe(q), vanosDe(consultasDe(edificioAcero({ acero: "S355" })))];
    for (const [id, v] of s275) {
      expect(Math.abs(u(s355.get(id), "bending")! / u(v, "bending")! - 275 / 355), id).toBeLessThan(1e-9);
      expect(Math.abs(u(s355.get(id), "flecha-total")! / u(v, "flecha-total")! - 1), id).toBeLessThan(1e-9);
    }
  });

  it("los datos de las piezas de acero se validan con el proyecto", () => {
    const con = (acero: Record<string, unknown>) => comprobarArmado({ acero } as never, f).map((d) => d.mensaje);
    expect(con({ S1: { betaY: 2 }, "CUB-X0": { lcrSup: 0 }, D1: { betaZ: 0.7 } })).toEqual([]);
    expect(con({ nadie: { betaY: 2 } }).join(" ")).toContain("nadie");
    expect(con({ S1: { betaY: -1 } }).length).toBe(1);
  });
});
