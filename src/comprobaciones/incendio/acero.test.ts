/**
 * Fase IN3 (`docs/fem3d/incendio.md` §9): el acero en incendio. La tabla D.1, leída otra vez de la página 70 del
 * DB SI (2025); la masividad, con las superficies del catálogo de ArcelorMittal; el μfi, a mano; y las
 * condiciones de la tabla en un edificio.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { consultasDe } from "../../../validacion/ae/congelar.ts";
import { edificioAcero, seccionCatalogo } from "../../../validacion/ae/modelos.ts";
import { edificioMetal, LUZ, type VarianteMetal } from "../../../validacion/incendio/modelos.ts";
import { iniciarNucleo } from "../../nucleo/index.ts";
import { comprobarBarras } from "../barras.ts";
import { calcSteelColumn } from "../concreta/lib/calculations/steelColumns.ts";
import { perfilAcero } from "../acero/perfil.ts";
import { entradaColumna } from "../comprobar/pilaresAcero.ts";
import { demandasPilarIncendio } from "../demandas/pilares.ts";
import { comprobarPilares } from "../pilares.ts";
import { comprobarVigas } from "../vigas.ts";
import { incendioAcero, masividad } from "./acero.ts";
import { CARAS, erroresIncendioObra, erroresProteccion, textoProteccion, type CaraPieza, type Proteccion, type Resistencia } from "./datos.ts";
import type { ContextoIncendio, Exigencia } from "./exigencia.ts";
import type { ResultadoIncendio } from "./resultado.ts";

const TRES: CaraPieza[] = ["inferior", "izquierda", "derecha"];
const R = (resistencia: Resistencia): Exigencia => ({ resistencia, origen: "obra" });
const aislado = (dLambda: number, forma?: "cajon"): Proteccion => ({ tipo: "aislamiento", dLambda, ...(forma ? { forma } : {}) });

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

// ─── La tabla ───────────────────────────────────────────────────────────────────────────────────

/** La tabla D.1, copiada de la norma: por columna de μfi, cada valor y las filas de Am/V que ocupa (null: un guion). */
const D1: Record<30 | 60 | 90 | 120 | 180 | 240, [number | null, number][][]> = {
  30: [[[0.05, 5], [0.1, 2]], [[0, 1], [0.05, 4], [0.1, 2]], [[0, 1], [0.05, 6]]],
  60: [[[0.05, 2], [0.1, 2], [0.15, 3]], [[0.05, 2], [0.1, 3], [0.15, 2]], [[0.05, 2], [0.1, 5]]],
  90: [[[0.05, 1], [0.15, 4], [0.2, 2]], [[0.05, 1], [0.1, 2], [0.15, 3], [0.2, 1]], [[0.05, 2], [0.1, 1], [0.15, 4]]],
  120: [[[0.1, 2], [0.15, 1], [0.2, 2], [0.25, 2]], [[0.05, 1], [0.1, 1], [0.15, 1], [0.2, 3], [0.25, 1]], [[0.05, 1], [0.1, 1], [0.15, 2], [0.2, 3]]],
  180: [[[0.1, 1], [0.15, 1], [0.25, 2], [0.3, 3]], [[0.1, 1], [0.15, 1], [0.2, 1], [0.25, 2], [0.3, 2]], [[0.1, 1], [0.15, 1], [0.2, 1], [0.25, 3], [0.3, 1]]],
  240: [[[0.15, 1], [0.2, 1], [0.3, 1], [null, 4]], [[0.15, 1], [0.2, 1], [0.25, 1], [0.3, 1], [null, 3]], [[0.1, 1], [0.15, 1], [0.25, 1], [0.3, 2], [null, 2]]],
};
const FILAS = [30, 50, 100, 150, 200, 250, 300];

/** Un perfil inventado con una masividad en cajón de `am` m⁻¹ a cuatro caras. */
const conMasividad = (am: number) => {
  const s = structuredClone(seccionCatalogo("HEB200"));
  if (s.forma !== "I") throw new Error();
  s.perfil.A = (10 * 2 * (s.perfil.h + s.perfil.b)) / am;
  return s;
};

describe("la tabla D.1", () => {
  it("en cada casilla, con lo que pide llega y con 0,001 menos no; con un guion, sin comprobar", () => {
    let casillas = 0;
    for (const [r, columnas] of Object.entries(D1) as unknown as [string, [number | null, number][][]][])
      columnas.forEach((col, i) => {
        const valores = col.flatMap(([v, n]) => Array.from({ length: n }, () => v));
        expect(valores).toHaveLength(7);
        FILAS.forEach((am, j) => {
          const carga = { mufi: [0.65, 0.55, 0.45][i]! };
          // Lo que se pide no baja de lo que piden las R menores
          const pedido = (Object.keys(D1) as unknown as string[]).map(Number).filter((x) => x <= Number(r)).map((x) => D1[x as 30][i]!.flatMap(([v, n]) => Array.from({ length: n }, () => v))[j] ?? null);
          const d = pedido.some((x) => x === null) ? null : Math.max(...pedido.map((x) => x ?? 0));
          const con = (x: number) => incendioAcero(conMasividad(am), R(Number(r) as Resistencia), CARAS, x > 0 ? aislado(x, "cajon") : null, carga);
          casillas++;
          if (d === null) return expect(con(1).estado, `R ${r}, ${am}, ${i}`).toBe("sin-comprobar");
          expect(con(d === 0 ? 0.001 : d).estado, `R ${r}, ${am}, ${i}`).not.toBe("necesita-proteccion");
          expect(con(d === 0 ? 0.001 : d).acero!.dLambda).toBe(d);
          if (d > 0) expect(con(d - 0.001).estado, `R ${r}, ${am}, ${i}`).toBe("necesita-proteccion");
        });
      });
    expect(casillas).toBe(126);
  });

  it("entre dos filas, la de arriba; y de 300 m⁻¹ en adelante, nada", () => {
    const de = (am: number) => incendioAcero(conMasividad(am), R(60), CARAS, aislado(0.01, "cajon"), { mufi: 0.45 }).acero!.dLambda;
    expect([de(50), de(50.2), de(51), de(100)]).toEqual([0.05, 0.1, 0.1, 0.1]);
    const fino = incendioAcero(conMasividad(301), R(60), CARAS, null, { mufi: 0.45 });
    expect(fino).toMatchObject({ estado: "sin-comprobar", acero: { dLambda: null } });
    expect(fino.texto).toContain("demasiado fino");
  });

  it("el perfil desnudo sólo pasa a R 30, con 30 m⁻¹ y menos de 0,60", () => {
    // Por el contorno: el mismo perfil, con el área que da 30 m⁻¹
    const s = conMasividad(100);
    if (s.forma !== "I") throw new Error();
    s.perfil.A *= masividad(s, "contorno")! / 30;
    expect(incendioAcero(s, R(30), CARAS, null, { mufi: 0.59 })).toMatchObject({ estado: "cumple", llega: 30 });
    expect(incendioAcero(s, R(30), CARAS, null, { mufi: 0.6 }).estado).toBe("necesita-proteccion");
    expect(incendioAcero(s, R(60), CARAS, null, { mufi: 0.5 })).toMatchObject({ estado: "necesita-proteccion", llega: 30 });
  });

  it("desde μfi = 0,70, sin comprobar", () => {
    expect(incendioAcero(seccionCatalogo("HEB200"), R(60), CARAS, aislado(1), { mufi: 0.699 }).estado).toBe("protegida");
    const r = incendioAcero(seccionCatalogo("HEB200"), R(60), CARAS, aislado(1), { mufi: 0.7 });
    expect(r.estado).toBe("sin-comprobar");
    expect(r.texto).toContain("70 %");
  });
});

// ─── La masividad ───────────────────────────────────────────────────────────────────────────────

describe("la masividad", () => {
  /** Del catálogo de ArcelorMittal: la superficie de pintura, m²/m. Lleva los acuerdos, que aquí no se descuentan. */
  const PINTURA: [string, number][] = [["HEB200", 1.151], ["IPE300", 1.16], ["HEB500", 2.125], ["HEA200", 1.136], ["IPE500", 1.744]];
  it("por el contorno, la superficie de pintura entre el área (hasta un 4 % más, por los acuerdos)", () => {
    for (const [id, p] of PINTURA) {
      const s = seccionCatalogo(id);
      if (s.forma !== "I") throw new Error();
      const razon = masividad(s, "contorno")! / ((p * 1e4) / s.perfil.A);
      expect(razon, id).toBeGreaterThan(1);
      expect(razon, id).toBeLessThan(1.04);
    }
  });
  it("a mano: HEB 200, IPE 300 y las demás series", () => {
    const m = (id: string, f: "contorno" | "cajon", c: readonly CaraPieza[] = CARAS) => masividad(seccionCatalogo(id), f, c);
    // (4·200 + 2·200 − 2·9)/78,1; en cajón, 800/78,1 y 600/78,1
    expect([m("HEB200", "contorno"), m("HEB200", "contorno", TRES), m("HEB200", "cajon"), m("HEB200", "cajon", TRES)]).toEqual([152, 126, 103, 77]);
    expect([m("IPE300", "cajon"), m("IPE300", "cajon", TRES)]).toEqual([168, 140]);
    // Dos costados tapados: quedan las dos alas por fuera
    expect(m("HEB200", "contorno", ["superior", "inferior"])).toBe(Math.ceil(4000 / 78.1));
    const area = (id: string) => (seccionCatalogo(id) as { perfil: { A: number } }).perfil.A;
    expect(m("SHS100x5", "contorno")).toBe(Math.ceil(4000 / area("SHS100x5")));
    expect(m("CHS139.7x5", "contorno")).toBe(Math.ceil((1397 * Math.PI) / area("CHS139.7x5")));
    expect(m("CHS139.7x5", "cajon")).toBe(Math.ceil((4 * 1397) / area("CHS139.7x5") - 1e-9));
    expect(m("L80x8", "contorno")).toBe(Math.ceil(3200 / area("L80x8")));
    expect(masividad({ id: "x", material: "HA", forma: "rectangular", b: 0.3, h: 0.3 }, "contorno")).toBeNull();
  });
});

// ─── Los revestimientos ─────────────────────────────────────────────────────────────────────────

describe("los revestimientos", () => {
  const s = seccionCatalogo("HEB200");
  const con = (p: Proteccion | null, r: Resistencia = 60) => incendioAcero(s, R(r), CARAS, p, { mufi: 0.45 });
  it("la placa F va en cajón con λ = 0,25; la A, el tablero y el mortero de yeso no cuentan", () => {
    // En cajón, 103 m⁻¹: fila de 150, 0,10 para R 60 y 0,15 para R 90 y R 120
    expect(con({ tipo: "yeso", clase: "F", espesor: 25 })).toMatchObject({ estado: "protegida", llega: 60, acero: { forma: "cajon", masividad: 103, aporta: 0.1, dLambda: 0.1 } });
    expect(con({ tipo: "yeso", clase: "F", espesor: 24.9 }).estado).toBe("necesita-proteccion");
    expect(con({ tipo: "yeso", clase: "F", espesor: 37.5 }, 120)).toMatchObject({ estado: "protegida", llega: 120 });
    for (const p of [{ tipo: "yeso", espesor: 50 }, { tipo: "tablero", espesor: 50 }, { tipo: "guarnecido", espesor: 50 }] as Proteccion[]) {
      const r = con(p);
      expect(r).toMatchObject({ estado: "necesita-proteccion", llega: 0, acero: { aporta: 0 } });
      expect(r.avisos![0]).toContain("no se ha contado");
    }
  });
  it("una placa F con su tiempo sólo cuenta hasta él", () => {
    const p: Proteccion = { tipo: "yeso", clase: "F", espesor: 50, fallo: 90 };
    expect(con(p, 90)).toMatchObject({ estado: "protegida", llega: 90 });
    const r = con(p, 120);
    expect(r).toMatchObject({ estado: "necesita-proteccion", llega: 90 });
    expect(r.avisos![0]).toContain("90 min");
  });
  it("un producto por el contorno o en cajón, y un ensayo", () => {
    // R 120 con 0,45: 152 m⁻¹ por el contorno (fila de 200) pide 0,20; en cajón, 103 (fila de 150), 0,15
    expect(con(aislado(0.15), 120).estado).toBe("necesita-proteccion");
    expect(con(aislado(0.2), 120).estado).toBe("protegida");
    expect(con(aislado(0.15, "cajon"), 120).estado).toBe("protegida");
    expect(con({ tipo: "ensayo", resistencia: 120 }, 120).estado).toBe("protegida");
    expect(con(null, 120).texto).toBe("no llega ni a R 30: necesita un revestimiento, con d/λp ≥ 0,15 m²K/W en cajón (orientativo, 37,5 mm de placa de yeso F) o ≥ 0,20 siguiendo el contorno (pintura o mortero)");
  });
  it("lo que no vale se dice", () => {
    expect(erroresProteccion({ tipo: "aislamiento", dLambda: 0.1, forma: "cajon", producto: "X" })).toEqual([]);
    expect(erroresProteccion({ tipo: "aislamiento", dLambda: 0 })).toHaveLength(1);
    expect(erroresProteccion({ tipo: "aislamiento", dLambda: 25 })).toHaveLength(1);
    expect(erroresProteccion({ tipo: "aislamiento", dLambda: 0.1, forma: "caja" })).toHaveLength(1);
    expect(erroresIncendioObra({ sectorPorPlanta: "si" as never }, [])).toHaveLength(1);
    expect(textoProteccion(aislado(0.15, "cajon"))).toBe("revestimiento con d/λp = 0,15 m²K/W en cajón");
  });
});

// ─── En un edificio ─────────────────────────────────────────────────────────────────────────────

const incendio = (x: Partial<NonNullable<ContextoIncendio["obra"]>> = {}, piezas?: ContextoIncendio["piezas"]): ContextoIncendio => ({ obra: { resistencia: 60, ...x }, ...(piezas ? { piezas } : {}) });

function comprobar(v: VarianteMetal, inc: ContextoIncendio | undefined, acero: Record<string, { lcrSup?: number; betaY?: number }> = {}) {
  const q = consultasDe(edificioMetal(v));
  const op = { acero, ...(inc ? { incendio: inc } : {}) };
  const [p, w] = [comprobarPilares(q, undefined, undefined, op), comprobarVigas(q, undefined, undefined, op)];
  if (!p.valido || !w.valido) throw new Error(JSON.stringify(p.valido ? w : p));
  const de = (r: ResultadoIncendio | undefined) => r!;
  return { q, p: p.valor, w: w.valor, pilar: (id = "P1", k = 0) => de(p.valor.pilares.find((x) => x.pilar === id)!.tramos[k]!.incendio), viga: (id = "V1-N1") => de(w.valor.vigas.find((x) => x.viga === id)!.vanos[0]!.incendio) };
}

describe("las vigas", () => {
  it("el μfi de una biapoyada, a mano: (G + ψ1·Q)·L²/8 entre Wpl·fy, con sus coeficientes a 1", () => {
    for (const [carga, sobrecarga] of [[10, 8], [12, 6], [4, 3]] as const) {
      const { viga } = comprobar({ carga, sobrecarga }, incendio(), { "V1-N1": { lcrSup: 0 }, "V1-N2": { lcrSup: 0 } });
      const A = 39.1;
      // Las articulaciones van al final de la zona rígida: la mitad de medio canto del HEB 200 en cada extremo (C1-a)
      const M = ((carga + (78.5 * A) / 1e4 + 0.5 * sobrecarga) * (LUZ - 0.1) ** 2) / 8;
      const mu = M / (367 * 275e-3);
      expect(Math.abs(viga().acero!.mufi / mu - 1), `${carga} + ${sobrecarga}`).toBeLessThan(0.005);
      expect(viga().manda!.descripcion).toContain(", por flexión)");
    }
  });

  it("sin nada que la sujete de lado, sin comprobar; con una losa encima, tres caras; con un forjado de madera, sin comprobar", { timeout: 60_000 }, () => {
    expect(comprobar({ carga: 4 }, incendio()).viga()).toMatchObject({ estado: "sin-comprobar" });
    expect(comprobar({ carga: 4 }, incendio()).viga().texto).toContain("la sujeta de lado");
    expect(comprobar({ carga: 4 }, incendio(), { "V1-N1": { lcrSup: 2 } }).viga()).toMatchObject({ estado: "necesita-proteccion", acero: { masividad: masividad(seccionCatalogo("IPE240"), "contorno")! } });
    expect(comprobar({ carga: 1, sobrecarga: 1, forjado: "losa" }, incendio()).viga()).toMatchObject({ estado: "necesita-proteccion", acero: { masividad: masividad(seccionCatalogo("IPE240"), "contorno", TRES)! } });
    expect(comprobar({ carga: 1, sobrecarga: 1, forjado: "madera" }, incendio()).viga()).toMatchObject({ estado: "sin-comprobar" });
  });
});

describe("los pilares", () => {
  const poca = { carga: 4, sobrecarga: 3 };
  it("el μfi es el de las comprobaciones en frío con las combinaciones de incendio, entre 1,05", () => {
    const { q, pilar } = comprobar(poca, incendio());
    const m = edificioMetal(poca);
    const s = m.secciones.find((x) => x.id === "HEB200")!;
    const p = perfilAcero(s, m.materiales[0]!);
    const d = demandasPilarIncendio(q, "P1");
    if ("motivo" in p || !d.valido) throw new Error();
    let u = 0;
    for (const x of [...d.valor.tramos[0]!.base.demandas, ...d.valor.tramos[0]!.centro!.demandas, ...d.valor.tramos[0]!.cabeza.demandas]) {
      const r = calcSteelColumn(entradaColumna(p, 4, 4, 1, 1, Math.max(0, -x.esfuerzos[0]!), Math.abs(x.esfuerzos[4]!), Math.abs(x.esfuerzos[5]!)));
      for (const f of r.checks) if (f.status !== "neutral" && f.id !== "sy" && f.id !== "sz") u = Math.max(u, f.utilization);
    }
    expect(u).toBeGreaterThan(0);
    expect(pilar().acero!.mufi).toBeCloseTo(u / 1.05, 3);
  });

  it("con dos plantas hay que decir si cada sector es de una", { timeout: 60_000 }, () => {
    expect(comprobar(poca, incendio()).pilar().estado).toBe("necesita-proteccion");
    const dos = { carga: 2, sobrecarga: 1, dosPlantas: true, pilar: "HEB300" };
    const sin = comprobar(dos, incendio()).pilar();
    expect(sin.estado).toBe("sin-comprobar");
    expect(sin.texto).toMatch(/falta decir si cada sector.*d\/λp ≥ 0,1/);
    expect(comprobar(dos, incendio({ sectorPorPlanta: false })).pilar().texto).toContain("más de una planta");
    expect(comprobar(dos, incendio({ sectorPorPlanta: true })).pilar().estado).toBe("necesita-proteccion");
    // Un ensayo vale siempre
    expect(comprobar(dos, incendio({ proteccion: { pilares: { tipo: "ensayo", resistencia: 60 } } })).pilar().estado).toBe("protegida");
  });

  it("una estructura traslacional o una longitud de pandeo corta, sin comprobar", { timeout: 60_000 }, () => {
    const flexible = comprobar({ ...poca, pilar: "HEB140" }, incendio()).pilar();
    expect(flexible.estado).toBe("sin-comprobar");
    expect(flexible.texto).toContain("traslacional");
    const corta = comprobar(poca, incendio(), { P1: { betaY: 0.5 } }).pilar();
    expect(corta.estado).toBe("sin-comprobar");
    expect(corta.texto).toContain("0,7");
  });
});

describe("en conjunto", () => {
  it("pedir una R no cambia ninguna otra comprobación", { timeout: 60_000 }, () => {
    const limpio = (x: unknown) => JSON.parse(JSON.stringify(x, (k, v) => (k === "incendio" ? undefined : v)));
    const [a, b] = [comprobar({ carga: 4 }, undefined), comprobar({ carga: 4 }, incendio())];
    expect(limpio(b.p)).toEqual(limpio(a.p));
    expect(limpio(b.w)).toEqual(limpio(a.w));
  });

  it("girar el edificio 90° no cambia nada", { timeout: 60_000 }, () => {
    const v = { carga: 4, sobrecarga: 3, forjado: "losa" as const };
    const [a, b] = [comprobar(v, incendio()), comprobar({ ...v, giro: true }, incendio())];
    for (const [x, y] of [[a.pilar(), b.pilar()], [a.viga(), b.viga()]] as const) {
      expect(y.estado).toBe(x.estado);
      expect(y.texto).toBe(x.texto);
      expect(Math.abs(y.acero!.mufi - x.acero!.mufi)).toBeLessThanOrEqual(0.002);
    }
  });

  it("las barras: un tirante, sin más condiciones; una comprimida, con las de un pilar", { timeout: 60_000 }, () => {
    // Con el triple de viento, la diagonal D1 (un tubo) se comprime en incendio
    const m = edificioAcero();
    for (const c of m.cargas ?? []) if (c.tipo === "puntual") c.F = c.F!.map((x) => 3 * x) as [number, number, number];
    const q = consultasDe(m);
    const de = (inc: ContextoIncendio) => {
      const r = comprobarBarras(q, { incendio: inc });
      if (!r.valido) throw new Error();
      return Object.fromEntries(r.valor.barras.map((b) => [b.barra, b.incendio!]));
    };
    const sin = de(incendio());
    // X1, un angular sólo a tracción; M1, un montante que cuelga
    expect(sin.X1).toMatchObject({ estado: "necesita-proteccion", acero: { masividad: masividad(seccionCatalogo("L80x8"), "contorno")! } });
    expect(sin.M1!.estado).toBe("necesita-proteccion");
    expect(sin.D1!.texto).toContain("sector");
    expect(de(incendio({ sectorPorPlanta: true })).D1!.estado).toBe("necesita-proteccion");
  });
});
