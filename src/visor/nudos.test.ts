/** Los nudos de una obra (`docs/fem3d/nudos.md`): donde dice que cabe, las barras colocadas no se tocan. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Proyecto } from "../agente/proyecto.ts";
import { numerarPorticos } from "../planos/porticos.ts";
import { armadoEnteroDePrueba, consultasDePrueba } from "../pruebas/armadoDePrueba.ts";
import type { Barra3D, V3 } from "./armaduras/espacio.ts";
import { conNudos, nudosObra } from "./armaduras/nudos.ts";
import { barrasPilares } from "./armaduras/pilares.ts";
import { barrasVigas } from "./armaduras/vigas.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
const leer = (n: string) => JSON.parse(readFileSync(join(RAIZ, "validacion", "ejemplos", "app", `${n}.json`), "utf8")) as Proyecto;

/** La distancia entre dos segmentos, mm (por búsqueda ternaria anidada: sin las cuentas del programa). */
function distancia(a: readonly [V3, V3], b: readonly [V3, V3]): number {
  const en = (s: readonly [V3, V3], t: number) => [0, 1, 2].map((k) => s[0][k]! + t * (s[1][k]! - s[0][k]!)) as V3;
  const min = (f: (t: number) => number) => {
    let [x, y] = [0, 1];
    for (let i = 0; i < 40; i++) {
      const [p, q] = [x + (y - x) / 3, y - (y - x) / 3];
      if (f(p) < f(q)) y = q;
      else x = p;
    }
    return f((x + y) / 2);
  };
  return 1000 * min((t) => { const p = en(a, t); return min((u) => { const q = en(b, u); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); }); });
}

function obra(n: string) {
  const p = leer(n);
  const q = consultasDePrueba(p.modelo, p.opciones);
  const armado = armadoEnteroDePrueba(p.modelo, q);
  const barras = [...barrasPilares(q, p.modelo, armado, p.obra), ...barrasVigas(q, p.modelo, armado, p.obra)];
  const nudos = nudosObra(q, p.modelo, armado, p.obra, barras);
  const porticos = numerarPorticos(q, p.modelo, armado, p.obra?.armado).map((x) => x.portico);
  return { barras, nudos, puestas: conNudos(barras, nudos, porticos) };
}

describe.each(["nucleo", "viviendas", "muestrario"])("%s", (n) => {
  const { barras, nudos, puestas } = obra(n);
  it("hay nudos, y cada barra sigue midiendo casi lo mismo", () => {
    expect(nudos.length).toBeGreaterThan(5);
    const largo = (b: Barra3D) => b.p.slice(1).reduce((t, q, i) => t + Math.hypot(q[0] - b.p[i]![0], q[1] - b.p[i]![1], q[2] - b.p[i]![2]), 0);
    barras.forEach((b, i) => expect(Math.abs(largo(puestas[i]!) - largo(b)), `barra ${i}`).toBeLessThan(0.06));
  });
  it("donde cabe, ninguna barra colocada toca a otra ni a las del pilar dentro del nudo", () => {
    let pares = 0;
    for (const x of nudos) {
      const c = x.centro;
      const r = 0.12;
      // Los trozos de cada barra junto al centro del pilar
      const cerca = (b: Barra3D): [V3, V3][] => {
        const t: [V3, V3][] = [];
        for (let i = 0; i + 1 < b.p.length; i++) {
          const [A, B] = [b.p[i]!, b.p[i + 1]!];
          // El trozo dentro del cuadrado de ±r en planta
          let [t0, t1] = [0, 1];
          for (const k of [0, 1] as const) {
            const D = B[k] - A[k];
            const [lo, hi] = [c[k] - r - A[k], c[k] + r - A[k]];
            if (Math.abs(D) < 1e-9) { if (lo > 0 || hi < 0) t1 = -1; }
            else { const [u, v] = [lo / D, hi / D]; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v)); }
          }
          const en = (s: number) => [0, 1, 2].map((k) => A[k]! + s * (B[k]! - A[k]!)) as V3;
          if (t1 > t0) t.push([en(t0), en(t1)]);
        }
        return t;
      };
      const ids = x.capas.filter((k) => k.cabe).flatMap((k) => k.barras.map((b) => b.id));
      const suyas = ids.map((id) => ({ b: puestas[id]!, s: cerca(puestas[id]!) }));
      const del = barras.filter((b) => b.tipo === "pilar" && b.pieza === x.pilar && b.grupo !== "cercos")
        // (sin la patilla tumbada con que acaban en la cubierta: esa se gira en obra y no se revisa)
        .map((b) => ({ b, s: cerca(b).filter(([p, o]) => Math.abs(p[2] - o[2]) > 1e-6) })).filter((y) => y.s.length);
      suyas.forEach((a, i) => {
        for (const o of [...suyas.slice(i + 1), ...del])
          for (const s of a.s) for (const t of o.s) {
            pares++;
            // Con las cajas separadas más de 5 cm no hay nada que medir
            if ([0, 1, 2].some((k) => Math.max(Math.min(s[0][k]!, s[1][k]!) - Math.max(t[0][k]!, t[1][k]!), Math.min(t[0][k]!, t[1][k]!) - Math.max(s[0][k]!, s[1][k]!)) > 0.05)) continue;
            expect(distancia(s, t), `${x.clave}: Ø${a.b.d} de ${a.b.pieza} y Ø${o.b.d} de ${o.b.pieza}`).toBeGreaterThan((a.b.d + o.b.d) / 2 - 1);
          }
      });
    }
    expect(pares).toBeGreaterThan(50);
  });
});
