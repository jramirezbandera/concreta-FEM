/**
 * Fase LI5 (LI-i, `docs/fem3d/losas-inclinadas.md` §12): la comprobación de una losa inclinada con el
 * axil de sus franjas.
 *
 * - La sección: MRd(N) de `capacidadFranja` frente a la fórmula del bloque rectangular escrita aquí, y
 *   la cota del momento equivalente (MRd(N) ≥ MRd(0) − N·h/2), que es la regla de los nervios.
 * - Las demandas: los pares de cada estación son los de `Consultas.demandasFranjaLosa`, y su frontera da
 *   el mismo aprovechamiento que todos.
 * - Comprobar: la fila de la flexión de una maciza es la peor de todas sus estaciones y combinaciones con
 *   la sección llamada a mano; la de un nervio, la del módulo con MEd + N·h/2; el cortante, VRd,c menos
 *   0,15·σt·b·d; la fisuración, con el momento cuasipermanente más N·h/2. La horizontal, lo de siempre.
 * - La compresión no se cuenta, y con mucha la losa queda pendiente.
 * - Proponer: lo propuesto cumple, y con el armado de la misma cubierta horizontal, no.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { consultas, cubiertaCargada, cubiertaReticular } from "../../validacion/li/comprobacion.ts";
import { conjuntoCombinaciones } from "../agente/combinaciones.ts";
import type { Consultas } from "../compilador/consultas.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { cubierta } from "../pruebas/cubiertas.ts";
import type { ArmadoForjado, BarrasForjado } from "./armado.ts";
import { proponerLosa } from "./armar/losas.ts";
import { armadoLosa, comprobarLosa, cuasipermanenteEquivalente, entradasLosa, estacionesQueFallan, momentoEquivalente, seccionFranja, vrdcCara } from "./comprobar/losas.ts";
import { capacidadFranja } from "./comprobar/muros.ts";
import { getConcrete, getFyd } from "./concreta/data/materials.ts";
import { calcForjados } from "./concreta/lib/calculations/rcSlabs.ts";
import { COMPRESION_RELEVANTE, demandasLosa, type DemandasLosa } from "./demandas/losas.ts";
import { frontera } from "./demandas/muros.ts";
import { SITUACIONES_ELU } from "./demandas/pilares.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

function demandas(q: Consultas, id = "A"): DemandasLosa {
  const d = demandasLosa(q, id);
  if (!d.valido) throw new Error(d.diagnosticos.map((x) => x.mensaje).join("\n"));
  return d.valor;
}

const cuatro = (b: BarrasForjado): ArmadoForjado["base"] => ({ "x-inf": b, "x-sup": b, "y-inf": b, "y-sup": b });
const D12A150: BarrasForjado = { diametro: 12, separacion: 150 };

describe("LI5: la sección con tracción", () => {
  // 1 m × 250 con Ø12/150 abajo (d = 214) y nada arriba
  const [h, d, As, fck, fyk] = [250, 214, 754, 25, 500];
  const s = { b: 1000, h, fck, fyk, yComp: 36, AsComp: 0, yTens: d, AsTens: As };
  const [fcd, fyd] = [getConcrete(fck).fcd, getFyd(fyk)];

  it("MRd(N) es el del bloque rectangular escrito aquí (≤ 1,5 %), y baja con la tracción", () => {
    let antes = Infinity;
    for (const N of [0, 50, 100, 200, 300]) {
      // La armadura plastificada: C = As·fyd − N, en un bloque de 0,8·x de alto; momentos respecto a h/2
      const C = As * fyd - N * 1000;
      const a = C / (fcd * 1000);
      const MRd = (As * fyd * (d - h / 2) + C * (h / 2 - a / 2)) / 1e6;
      const c = capacidadFranja(s, -N);
      expect(c.mode).toBe("ok");
      expect(Math.abs(c.MRd - MRd)).toBeLessThan(0.015 * MRd);
      expect(c.MRd).toBeLessThan(antes);
      antes = c.MRd;
    }
    // La tracción que agota la armadura
    expect(capacidadFranja(s, -(As * fyd) / 1000 - 1).mode).toBe("nt-max");
  });

  it("la regla de los nervios: MRd(N) ≥ MRd(0) − N·h/2 (el momento equivalente es del lado seguro)", () => {
    const M0 = capacidadFranja(s, 0).MRd;
    for (const N of [10, 50, 100, 200, 300]) {
      const c = capacidadFranja(s, -N);
      expect(c.MRd).toBeGreaterThanOrEqual(M0 - (N * h) / 2000 - 1e-9);
      // …y no se pasa de conservadora: lo que pierde está entre N·(h/2 − a) y N·h/2
      expect(M0 - c.MRd).toBeGreaterThan(0.6 * ((N * h) / 2000));
    }
  });
});

describe("LI5: una cubierta maciza a dos aguas al 30 %", () => {
  let q: Consultas;
  let d: DemandasLosa;
  let h: DemandasLosa;
  beforeAll(() => {
    q = consultas(cubiertaCargada(cubierta({ p: 0.3 })));
    d = demandas(q);
    h = demandas(consultas(cubiertaCargada(cubierta({}))));
  });

  it("las demandas: la horizontal no lleva axil; la inclinada, la frontera de los pares de cada combinación", () => {
    expect(h.inclinada).toBeUndefined();
    expect(h.direcciones.every((x) => x.estaciones.every((e) => e.axil === undefined))).toBe(true);
    expect(d.inclinada).toBe(true);
    const elu = conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: [...SITUACIONES_ELU] });
    if (!elu.valido) throw new Error("sin combinaciones");
    let conTraccion = 0;
    for (const dir of d.direcciones) {
      const porFranja = new Map<string, ReturnType<Consultas["demandasFranjaLosa"]>>();
      for (const e of dir.estaciones) {
        if (!porFranja.has(e.franja)) porFranja.set(e.franja, q.demandasFranjaLosa(e.franja, elu.valor.factores));
        const r = porFranja.get(e.franja)!;
        if (!r.valido) throw new Error("sin pares");
        const x = r.valor[e.indice]!;
        expect(x.valido).toBe(true);
        const a = e.axil!;
        for (const cara of ["inferior", "superior"] as const) {
          const todos = elu.valor.nombres.map((comb, c) => ({ m: x[cara][c]!, n: Math.max(0, x.traccion[c]!), comb }));
          expect(a[cara]).toEqual(frontera(todos));
          // El mayor momento de la cara es el de la envolvente de siempre
          expect(Math.max(...todos.map((p) => p.m))).toBeCloseTo(e[cara], 9);
          // La frontera da el mismo momento equivalente que todos los pares
          expect(momentoEquivalente(e, cara, d.espesor).m).toBeCloseTo(Math.max(...todos.map((p) => p.m + (p.n * d.espesor) / 2)), 9);
        }
        expect(a.traccion).toBeCloseTo(Math.max(0, ...Array.from(x.traccion)), 9);
        expect(a.compresion).toBeCloseTo(Math.max(0, ...Array.from(x.nMin, (n) => -n)), 9);
        if (a.traccion > 1) conTraccion++;
      }
    }
    expect(conTraccion).toBeGreaterThan(100);
  });

  it("la flexión: cada fila es la peor de todas sus estaciones y combinaciones con la sección llamada a mano", () => {
    const a = armadoLosa({ base: cuatro(D12A150) });
    const c = comprobarLosa(d, a);
    const elu = conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: [...SITUACIONES_ELU] });
    if (!elu.valido) throw new Error("sin combinaciones");
    const entradas = entradasLosa(d, a);
    expect(entradas.length).toBe(2);
    let filas = 0;
    for (const g of entradas) {
      const res = calcForjados(g.entrada!);
      for (const cara of ["inferior", "superior"] as const) {
        const s = seccionFranja(g.entrada!.h, 25, 500, res, cara);
        let peor = { util: 0, franja: "", s: NaN, comb: "" };
        let pura = 0;
        for (const e of g.estaciones) {
          const r = q.demandasFranjaLosa(e.franja, elu.valor.factores);
          if (!r.valido) throw new Error("sin pares");
          const x = r.valor[e.indice]!;
          for (let k = 0; k < elu.valor.nombres.length; k++) {
            const [m, n] = [x[cara][k]!, Math.max(0, x.traccion[k]!)];
            const cap = capacidadFranja(s, -n);
            const util = cap.mode === "ok" && cap.MRd > 0 ? Math.max(m / cap.MRd, n / cap.NtRd) : Infinity;
            if (util > peor.util) peor = { util, franja: e.franja, s: e.s, comb: elu.valor.nombres[k]! };
            pura = Math.max(pura, m / capacidadFranja(s, 0).MRd);
          }
        }
        const fila = c.filas.find((f) => f.id === `${g.direccion === 1 ? "x" : "y"}-${cara === "inferior" ? "inf" : "sup"}/bending`)!;
        expect(fila.aprovechamiento).toBeCloseTo(peor.util, 9);
        expect([fila.franja, fila.s, fila.comb]).toEqual([peor.franja, peor.s, peor.comb]);
        // La tracción sólo empeora
        expect(fila.aprovechamiento).toBeGreaterThanOrEqual(pura);
        filas++;
      }
    }
    expect(filas).toBe(4);
    // Las estaciones que fallan son las que pasan de 1 con su sección
    for (const arm of ["x-sup", "y-sup"] as const) {
      const fila = c.filas.find((f) => f.id === `${arm}/bending`)!;
      const fallan = estacionesQueFallan(d, a, arm);
      expect(fallan.length > 0).toBe(fila.estado === "fail" || c.filas.some((f) => f.armadura === arm && f.estado === "fail"));
    }
  });

  it("el cortante sin cercos: VRd,c menos 0,15·σt·b·d con la tracción de la estación", () => {
    const a = armadoLosa({ base: cuatro(D12A150) });
    const c = comprobarLosa(d, a);
    const filas = c.filas.filter((f) => f.id.endsWith("/shear"));
    expect(filas.length).toBeGreaterThan(0);
    for (const f of filas) {
      const k = f.direccion;
      const g = entradasLosa(d, a).find((x) => x.direccion === k)!;
      const res = calcForjados(g.entrada!);
      const cara = f.armadura!.endsWith("inf") ? "inferior" : "superior";
      const sec = cara === "inferior" ? res.vano : res.apoyo;
      const e = d.direcciones[k - 1]!.estaciones.find((x) => x.franja === f.franja && x.s === f.s && x.cortante !== null)!;
      const VRdc = vrdcCara(sec, 1000, 25) - (0.15 * e.axil!.traccion * sec.d) / 250;
      expect(f.fila.limitNum).toBeCloseTo(VRdc, 9);
      expect(f.aprovechamiento).toBeCloseTo(e.cortante! / VRdc, 9);
      // Ninguna otra estación de su cara da más
      for (const o of d.direcciones[k - 1]!.estaciones) {
        if (o.cortante === null || (o.superior >= o.inferior ? "superior" : "inferior") !== cara) continue;
        expect(o.cortante / (vrdcCara(sec, 1000, 25) - (0.15 * o.axil!.traccion * sec.d) / 250)).toBeLessThanOrEqual(f.aprovechamiento + 1e-9);
      }
    }
  });

  it("la fisuración, con el momento cuasipermanente más N·h/2", () => {
    const a = armadoLosa({ base: cuatro(D12A150) });
    const c = comprobarLosa(d, a);
    for (const g of entradasLosa(d, a)) {
      for (const cara of ["inferior", "superior"] as const) {
        const mayor = Math.max(...g.estaciones.map((e) => cuasipermanenteEquivalente(e, cara, d.espesor)));
        expect(cara === "inferior" ? g.entrada!.vano_M_G : g.entrada!.apoyo_M_G).toBeCloseTo(mayor, 9);
        const sin = Math.max(...g.estaciones.map((e) => (cara === "inferior" ? e.cpInferior : e.cpSuperior)));
        expect(mayor).toBeGreaterThanOrEqual(sin);
      }
      expect(g.estaciones.some((e) => e.axil!.cp > 1)).toBe(true);
    }
    expect(c.filas.some((f) => f.id.endsWith("/cracking"))).toBe(true);
    expect(c.pendientes).toEqual([]);
  });

  it("la compresión no se cuenta, y con más del 10 % de fcd·Ac la losa queda pendiente", () => {
    const a = armadoLosa({ base: cuatro(D12A150) });
    const limite = COMPRESION_RELEVANTE * getConcrete(25).fcd * 250;
    const todas = d.direcciones.flatMap((x) => x.estaciones);
    expect(Math.max(...todas.map((e) => e.axil!.compresion))).toBeLessThan(limite);
    // Los pares no llevan compresión
    expect(todas.every((e) => [...e.axil!.inferior, ...e.axil!.superior].every((p) => p.n >= 0))).toBe(true);
    const e0 = d.direcciones[0]!.estaciones[0]!;
    const mucha: DemandasLosa = { ...d, direcciones: [{ ...d.direcciones[0]!, estaciones: [{ ...e0, axil: { ...e0.axil!, compresion: limite + 1, combCompresion: "ELU-PT-1" } }, ...d.direcciones[0]!.estaciones.slice(1)] }, d.direcciones[1]!] };
    const c = comprobarLosa(mucha, a);
    expect(c.cumple).toBe(false);
    expect(c.pendientes.length).toBe(1);
    expect(c.pendientes[0]!.motivo).toContain("trabaja como un muro");
    // Las filas, las mismas
    expect(c.filas.map((f) => [f.id, f.aprovechamiento])).toEqual(comprobarLosa(d, a).filas.map((f) => [f.id, f.aprovechamiento]));
  });

  it("proponer: lo propuesto cumple; el armado de la misma cubierta horizontal, no", () => {
    const p = proponerLosa(d);
    expect(p.armado).not.toBeNull();
    expect(p.comprobacion!.cumple).toBe(true);
    expect(p.sinRefuerzo).toEqual([]);
    const ph = proponerLosa(h);
    expect(ph.comprobacion!.cumple).toBe(true);
    const c = comprobarLosa(d, armadoLosa(ph.armado!));
    expect(c.cumple).toBe(false);
    expect(c.filas.some((f) => f.estado === "fail")).toBe(true);
  });
});

describe("LI5: la cubierta reticular al 30 %", () => {
  it("los nervios, con el momento equivalente MEd + N·h/2 en el módulo; los ábacos, con MRd(N); lo propuesto cumple", () => {
    const d = demandas(consultas(cubiertaCargada(cubiertaReticular(cubierta({ p: 0.3 })))));
    const p = proponerLosa(d);
    expect(p.armado).not.toBeNull();
    expect(p.comprobacion!.cumple).toBe(true);
    const a = armadoLosa(p.armado!);
    const c = comprobarLosa(d, a);
    let [nervios, abacos] = [0, 0];
    for (const g of entradasLosa(d, a)) {
      if (!g.entrada) continue;
      const res = calcForjados(g.entrada);
      for (const cara of ["inferior", "superior"] as const) {
        const arm = `${g.direccion === 1 ? "x" : "y"}-${cara === "inferior" ? "inf" : "sup"}`;
        const mayor = Math.max(...g.estaciones.map((e) => momentoEquivalente(e, cara, d.espesor).m * e.ancho));
        if (!(mayor > 1e-6)) continue;
        const refuerzos = JSON.stringify(cara === "inferior" ? g.inf : g.sup);
        const fila = c.filas.find((f) => f.id === `${arm}/bending` && f.seccion === g.seccion && JSON.stringify(f.refuerzos) === refuerzos && g.estaciones.some((e) => e.franja === f.franja && e.s === f.s))!;
        expect(fila).toBeDefined();
        if (g.seccion === "nervio") {
          // La entrada del módulo lleva el momento equivalente, y su fila es la de la comprobación
          expect(cara === "inferior" ? g.entrada.vano_Md : g.entrada.apoyo_Md).toBeCloseTo(mayor, 9);
          const sec = cara === "inferior" ? res.vano : res.apoyo;
          expect(fila.aprovechamiento).toBeCloseTo(mayor / sec.MRd, 9);
          // …que no es menor que la de la flexión simple
          expect(mayor).toBeGreaterThanOrEqual(Math.max(...g.estaciones.map((e) => e[cara] * e.ancho)) - 1e-9);
          nervios++;
        } else {
          const s = seccionFranja(g.entrada.h, 25, 500, res, cara);
          const peor = Math.max(...g.estaciones.flatMap((e) => e.axil![cara].map((x) => Math.max(x.m / capacidadFranja(s, -x.n).MRd, x.n / capacidadFranja(s, -x.n).NtRd))));
          expect(fila.aprovechamiento).toBeCloseTo(peor, 9);
          abacos++;
        }
      }
    }
    expect(nervios).toBeGreaterThan(3);
    expect(abacos).toBeGreaterThan(3);
  });
});
