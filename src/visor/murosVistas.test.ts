/**
 * Resultados · Muros fuera del desarrollado y con esfuerzos (`docs/fem3d/muros.md` §9.3), con el
 * muestrario:
 * - el desarrollado lleva una línea por esquina y los ejes que cruzan cada tramo con su burbuja;
 * - el desarrollado de un campo da los valores de `envolventeCampo` de las láminas del muro (las del
 *   3D de Losas con «muros»), y cada lámina cae en el muro desarrollado;
 * - las franjas del 3D y las del alzado por ejes son las celdas de `celdasMuro`, con sus valores, en
 *   el plano medio de su tramo;
 * - la fila de cada muro con un campo es su extremo.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { planoDeEje } from "../agente/render/alzado.ts";
import { celdasMuro, desarrollo, vistaMuro } from "../agente/render/muro.ts";
import { envolventeCampo } from "../agente/render/resultados.ts";
import { sha256 } from "../compilador/huella.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { datosMuro, datosMuros } from "./muros.ts";
import { extremoCampoMuro, vistaMuroCampo } from "./murosCampos.ts";
import { murosFranjas3D, vistaAlzadoMurosFranjas } from "./murosFranjas.ts";
import { Sesion, type EleccionCombinaciones } from "./sesion.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
const WASM = readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm"));
const MOTOR = sha256(new Uint8Array(WASM));
const D: EleccionCombinaciones = { tipo: "defecto" };
const VISTA = { huella: "x" };

const valido = <T>(r: { valido: true; valor: T } | { valido: false; diagnosticos: unknown }): T => {
  if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos));
  return r.valor;
};

beforeAll(async () => {
  await iniciarNucleo(WASM);
});

describe("§9.3: los muros en el 3D, por ejes y con esfuerzos", () => {
  let s: Sesion;
  beforeAll(async () => {
    const a = Sesion.abrir(readFileSync(join(RAIZ, "ejemplos/muestrario/proyecto.json"), "utf8"), MOTOR);
    if (!a.valido) throw new Error("no abre");
    s = a.sesion;
    expect((await s.calcular()).ok).toBe(true);
  }, 180_000);

  it("el desarrollado: una línea por esquina y los ejes que cruzan cada tramo, con su burbuja", () => {
    const f = s.q!.fisico;
    for (const w of f.muros ?? []) {
      const g = desarrollo(f, w);
      // Las esquinas: una vertical continua en el s de cada vértice interior
      const esquinas = g.encima.filter((p) => p.tipo === "linea" && p.estilo === "contorno" && p.puntos.length === 2);
      expect(esquinas.length).toBe(w.puntos.length - 2);
      esquinas.forEach((p, i) => expect(p.tipo === "linea" && p.puntos[0]![0]).toBeCloseTo(g.s0[i + 1]!, 12));
      // Los ejes: una vertical discontinua y una burbuja arriba cada uno, dentro del muro y uno en cada s
      const ejes = g.encima.filter((p) => p.tipo === "linea" && p.estilo === "eje");
      const burbujas = g.encima.filter((p) => p.tipo === "marca" && p.estilo === "eje-burbuja");
      expect(burbujas.length).toBe(ejes.length);
      for (const b of burbujas) if (b.tipo === "marca") expect(b.p[1]).toBeGreaterThan(g.zc);
      const claves = ejes.map((p) => (p.tipo === "linea" ? p.puntos[0]![0].toFixed(4) : ""));
      expect(new Set(claves).size).toBe(claves.length);
      for (const p of ejes) if (p.tipo === "linea") expect(p.puntos[0]![0]).toBeGreaterThanOrEqual(-1e-6), expect(p.puntos[0]![0]).toBeLessThanOrEqual(g.S + 1e-6);
      // El eje de cada tramo no se cruza a sí mismo
      g.ejes.forEach((e, i) => {
        if (!e) return;
        const dentro = ejes.filter((p) => p.tipo === "linea" && p.objeto === e.id && p.puntos[0]![0] > g.s0[i]! + 1e-6 && p.puntos[0]![0] < g.s0[i]! + g.largos[i]! - 1e-6);
        expect(dentro.length).toBe(0);
      });
      // Y todo eso va en la vista del muro
      const v = vistaMuro(s.q!, w.id, "vertical-derecha", valido(s.conjunto(D, "esfuerzos")), VISTA);
      expect(v.primitivas.filter((p) => p.tipo === "marca" && p.estilo === "eje-burbuja").length).toBe(burbujas.length);
    }
    // Algún muro del muestrario va por un eje
    expect((f.muros ?? []).some((w) => desarrollo(f, w).ejes.some((e) => e))).toBe(true);
  });

  it("el desarrollado de un campo: los valores de las láminas del muro, cada una dentro del muro", () => {
    const rr = s.rr!;
    const cj = valido(s.conjunto(D, "esfuerzos"));
    for (const id of ["M1", "M2"]) {
      const w = s.q!.fisico.muros!.find((x) => x.id === id)!;
      const g = desarrollo(s.q!.fisico, w);
      for (const campo of ["m22", "f22"] as const) {
        const e = vistaMuroCampo(rr, id, campo, cj, VISTA, { envolvente: "max" });
        let mx = -Infinity;
        for (const p of s.q!.fisico.plantas) {
          const x = envolventeCampo(rr, p.id, campo, cj, "max", "muros");
          x.laminas.forEach((l, i) => {
            if (rr.c.mapeo.laminas![l]!.muro !== id) return;
            for (let a = 0; a < 4; a++) if (!Number.isNaN(x.v[4 * i + a]!)) mx = Math.max(mx, x.v[4 * i + a]!);
          });
        }
        expect(e.mapa!.maximo).toBe(mx);
        expect(extremoCampoMuro(rr, id, campo, cj, { envolvente: "max" })!.v).toBe(mx);
        // Las bandas, dentro del muro desarrollado
        for (const p of e.primitivas)
          if (p.tipo === "region")
            for (const anillo of p.anillos)
              for (const q of anillo) {
                expect(q[0]).toBeGreaterThanOrEqual(-1e-6);
                expect(q[0]).toBeLessThanOrEqual(g.S + 1e-6);
                expect(q[1]).toBeGreaterThanOrEqual(g.zb - 1e-6);
                expect(q[1]).toBeLessThanOrEqual(g.zc + 1e-6);
              }
      }
    }
  }, 120_000);

  it("las franjas en el 3D: las celdas de celdasMuro, en el plano medio de su tramo", () => {
    const cj = valido(s.conjunto(D, "esfuerzos"));
    const f = s.q!.fisico;
    const o: [number, number, number] = [0, 0, 0];
    const t = murosFranjas3D(s.q!, o, "horizontal-izquierda", cj, null);
    const todas = (f.muros ?? []).flatMap((w) => celdasMuro(s.q!, cj, w.id, "horizontal-izquierda")?.celdas ?? []);
    expect(t.celdas.length).toBe(todas.length);
    expect(t.celdas.map((c) => c.v)).toEqual(todas.map((c) => c.v));
    expect(t.triangulos.length).toBe(t.celdas.length * 2 * 9);
    expect(t.mapa!.maximo).toBe(Math.max(...todas.map((c) => c.v)));
    // Cada vértice, sobre el eje de su muro (a menos de 1e-9 en planta)
    for (let k = 0; k < t.lamina.length; k++) {
      const w = f.muros!.find((x) => x.id === t.celdas[t.lamina[k]!]!.muro)!;
      for (let j = 0; j < 3; j++) {
        const [x, y] = [t.triangulos[9 * k + 3 * j]!, t.triangulos[9 * k + 3 * j + 1]!];
        let d = Infinity;
        for (let i = 0; i + 1 < w.puntos.length; i++) {
          const [A, B] = [w.puntos[i]!, w.puntos[i + 1]!];
          const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
          const u = Math.max(0, Math.min(L, ((x - A[0]) * (B[0] - A[0]) + (y - A[1]) * (B[1] - A[1])) / L));
          d = Math.min(d, Math.hypot(A[0] + (u * (B[0] - A[0])) / L - x, A[1] + (u * (B[1] - A[1])) / L - y));
        }
        expect(d).toBeLessThan(1e-6);
      }
    }
  }, 120_000);

  it("las franjas en el alzado por un eje: las de los tramos que van por él", () => {
    const cj = valido(s.conjunto(D, "esfuerzos"));
    const f = s.q!.fisico;
    let probados = 0;
    for (const w of f.muros ?? []) {
      const dm = valido(datosMuro(s, w.id, "vertical-izquierda", D));
      if (!dm.ejePrincipal) continue;
      const e = vistaAlzadoMurosFranjas(s.q!, planoDeEje(f, dm.ejePrincipal)!, "vertical-izquierda", cj, VISTA);
      const cs = celdasMuro(s.q!, cj, w.id, "vertical-izquierda")!;
      const tramos = new Set(dm.ejes.flatMap((x, i) => (x === dm.ejePrincipal ? [i] : [])));
      const deEje = cs.celdas.filter((c) => tramos.has(cs.franjas.find((fr) => fr.id === c.franja)!.tramo));
      // El máximo del alzado no es menor que el de las celdas de ese muro en su eje (puede haber otros muros en el plano)
      expect(e.mapa!.maximo).toBeGreaterThanOrEqual(Math.max(...deEje.map((c) => c.v)));
      probados++;
    }
    expect(probados).toBeGreaterThan(0);
  }, 120_000);

  it("la planta con un campo: la fila de cada muro, su extremo; la mínima no pasa de la máxima", () => {
    const rr = s.rr!;
    const cj = valido(s.conjunto(D, "esfuerzos"));
    const p = valido(datosMuros(s, s.q!.fisico.plantas[0]!.id, "m22", D, "max")).plantas[0]!;
    const mx = valido(datosMuros(s, p, "m22", D, "max"));
    const mn = valido(datosMuros(s, p, "m22", D, "min"));
    expect(mx.filas.length).toBeGreaterThan(0);
    mx.filas.forEach((x, i) => {
      expect(x.maximo!.v).toBe(extremoCampoMuro(rr, x.id, "m22", cj, { envolvente: "max" })!.v);
      expect(mn.filas[i]!.maximo!.v).toBeLessThanOrEqual(x.maximo!.v);
    });
    expect(mx.escena).toBeTruthy();
  }, 120_000);
});

