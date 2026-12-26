/**
 * Fase PL (`docs/fem3d/planos.md` §11): lo que se pincha en una lámina es lo que se ve. Cada barra, cada
 * cerco y cada rótulo lleva al armado del que sale, y no a otro.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Proyecto } from "../agente/proyecto.ts";
import { conRefuerzos, type ArmadoForjado, type ArmadoVanoViga, type BarrasCara, type CercosViga } from "../comprobaciones/armado.ts";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import { puntoEnRegion } from "../compilador/poligonos.ts";
import { elementoDeId } from "../editor/armadoBarras.ts";
import type { Lamina } from "./dibujo.ts";
import { dxfLaminas } from "./dxf.ts";
import { juegoPlanos } from "./juego.ts";
import { svgLamina } from "./svg.ts";
import { zonaEn, zonasLamina, type ZonaPlano } from "./zonas.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
const leer = (n: string) => JSON.parse(readFileSync(join(RAIZ, "validacion", "ejemplos", "app", `${n}.json`), "utf8")) as Proyecto;
/** Los rótulos de una lámina, por su centro (mm, hacia abajo): los que salen centrados en su punto. */
const rotulos = (l: Lamina): { t: string; x: number; y: number }[] =>
  [...svgLamina(l).matchAll(/<text transform="translate\(([-\d.]+) ([-\d.]+)\)[^>]*>([^<]*)</g)].map((m) => ({ x: +m[1]!, y: +m[2]!, t: m[3]! }));
const medio = (l: readonly number[]) => [(l[0]! + l[2]!) / 2, (l[1]! + l[3]!) / 2] as const;

describe("el armado de los forjados", () => {
  const p = leer("vivienda");
  // En cada losa, uno por cara y dirección, separados, y unos cercos
  const forjados = Object.fromEntries(
    p.modelo.losas!.map((l) => {
      // Desde donde cabe todo dentro (una es en L)
      const [x0, y0] = l.contorno.flatMap(([a, b]) => [[0, 0], [-6, 0], [0, -3], [-6, -3]].map(([u, v]) => [a + u!, b + v!] as const)).find(([a, b]) => [[0.5, 1], [5.5, 1], [5.5, 2.5], [0.5, 2.5]].every(([u, v]) => puntoEnRegion([a + u!, b + v!], { contorno: l.contorno as [number, number][], huecos: (l.huecos ?? []) as [number, number][][] })))!;
      const de = (armadura: string, diametro: number, a: [number, number], b: [number, number]) => ({ armadura, s: a, t: b, barras: { diametro, n: 1 }, en: "nervios" });
      const b = { diametro: 12, n: 1 };
      return [l.id, {
        base: { "x-inf": b, "x-sup": b, "y-inf": b, "y-sup": b },
        refuerzos: [de("x-inf", 16, [x0 + 0.5, x0 + 3], [y0 + 1, y0 + 2.5]), de("x-sup", 20, [x0 + 0.5, x0 + 3], [y0 + 1, y0 + 2.5]), de("x-inf", 10, [x0 + 3.5, x0 + 5.5], [y0 + 1, y0 + 2.5])],
        cercos: [{ direccion: "x", s: [x0 + 0.5, x0 + 2], t: [y0 + 1, y0 + 2.5], cercos: { diametro: 6, separacion: 150 } }],
      }];
    }),
  ) as unknown as Record<string, ArmadoForjado>;
  const j = juegoPlanos({ ...p, armado: { forjados } });
  const laminas = j.laminas.filter((l) => l.tipo === "forjados");

  it("cada refuerzo está en la lámina de su cara, y sólo en ella", () => {
    const vistos = laminas.flatMap((l) => {
      const ids = [...new Set(zonasLamina(l).flatMap((z) => (z.de.tipo === "elemento" ? [z.de.id] : [])))];
      for (const id of ids) {
        const e = elementoDeId(id)!;
        if (e.lista === "cercos") expect(l.titulo).toMatch(/cercos/);
        else expect(l.titulo).toMatch(forjados[e.losa]!.refuerzos![e.indice]!.armadura.endsWith("inf") ? /inferiores/ : /superiores/);
      }
      return ids;
    });
    expect(vistos.sort()).toEqual(Object.keys(forjados).flatMap((l) => [`${l}/C1`, `${l}/R1`, `${l}/R2`, `${l}/R3`]).sort());
  });

  it("un clic en una barra o en su rótulo da su refuerzo, con su diámetro", () => {
    let n = 0;
    for (const l of laminas) {
      const zs = zonasLamina(l);
      for (const z of zs)
        if (z.de.tipo === "elemento" && !z.de.id.includes("/C"))
          for (const q of z.lineas.filter((x) => x.length === 4)) {
            const [x, y] = medio(q);
            expect(zonaEn(zs, x, y, 0.5)?.clave).toBe(z.clave);
          }
      for (const r of rotulos(l)) {
        const o = /^(?:\d+ nervios: )?\d+Ø(\d+)(?:c\/[\d,]+)? L=/.exec(r.t);
        if (!o) continue;
        const z = zonaEn(zs, r.x, r.y, 1)!;
        const e = elementoDeId((z.de as { id: string }).id)!;
        expect(forjados[e.losa]!.refuerzos![e.indice]!.barras.diametro, r.t).toBe(+o[1]!);
        n++;
      }
    }
    expect(n).toBeGreaterThanOrEqual(6);
  });

  it("debajo del armado, la pieza; y lejos de todo, nada", () => {
    const l = laminas[0]!;
    const zs = zonasLamina(l);
    const pilar = rotulos(l).find((r) => r.t === p.modelo.pilares![0]!.id)!;
    expect(zonaEn(zs, pilar.x + 0.5, pilar.y - 0.5, 1)!.de).toEqual({ tipo: "pieza", id: pilar.t });
    expect(zonaEn(zs, 1, 1, 1)).toBeNull();
  });

  it("de qué sale cada línea no va en los ficheros", () => {
    expect(dxfLaminas(laminas)).not.toMatch(/"tipo"|elemento|\/R1/);
    expect(svgLamina(laminas[0]!)).not.toMatch(/\/R1/);
  });
});

describe("los pórticos", () => {
  const p = leer("viviendas");
  const c = compilar(p.modelo, p.opciones);
  if (!c.valido) throw new Error("no compila");
  const q = new Consultas(p.modelo, c, new Array(c.modelo.casos.length) as never, p.opciones ?? {});
  // La superior de los apoyos, escrita entera (4Ø12 son las 2 corridas más 2): se edita como refuerzo
  const VANO: ArmadoVanoViga = { inferior: { n: 3, diametro: 16 }, superior: { n: 2, diametro: 12 }, superiorInicio: { n: 4, diametro: 12 }, refuerzoFin: { n: 2, diametro: 20 }, cercos: { diametro: 8, separacion: 250 }, cercosInicio: { diametro: 10, separacion: 125 } };
  const vigas = Object.fromEntries(p.modelo.vigas!.flatMap((v) => {
    const r = q.viga(v.id);
    return r.valido ? [[v.id, r.valor.vanos.map(() => VANO)]] : [];
  }));
  const laminas = juegoPlanos({ ...p, armado: { vigas } }, { consultas: q }).laminas.filter((l) => l.tipo === "porticos");
  const vivo = conRefuerzos(VANO) as unknown as Record<string, BarrasCara & CercosViga>;

  it("cada barra y cada tramo de cercos lleva a un campo que existe, con su diámetro, y a vanos de su pórtico", () => {
    let n = 0;
    for (const l of laminas) {
      const zs = zonasLamina(l);
      for (const r of rotulos(l)) {
        const o = /^\d+Ø(\d+) L=|^\d+ cØ(\d+)c\//.exec(r.t);
        if (!o) continue;
        const z = zonaEn(zs, r.x, r.y, 1)!;
        if (z.de.tipo !== "barra") throw new Error(r.t);
        const portico = l.porticos!.find((x) => x.id === (z.de as { portico: string }).portico)!;
        for (const { clave, ruta } of z.de.origen) {
          expect(vivo[ruta]?.diametro, `${r.t}: ${ruta}`).toBe(+(o[1] ?? o[2])!);
          expect(portico.vanos.some((v) => v.clave === clave)).toBe(true);
        }
        n++;
      }
    }
    expect(n).toBeGreaterThan(20);
  });

  it("la x del papel es la del pórtico: el medio de la inferior de un vano cae en ese vano", () => {
    let n = 0;
    for (const l of laminas)
      for (const z of zonasLamina(l)) {
        if (z.de.tipo !== "barra" || z.de.origen.length !== 1 || z.de.origen[0]!.ruta !== "inferior") continue;
        const { portico, origen } = z.de;
        const v = l.porticos!.find((x) => x.id === portico)!.vanos.find((y) => y.clave === origen[0]!.clave)!;
        const larga = z.lineas.reduce((m: ZonaPlano["lineas"][number], s) => (Math.max(...s.filter((_, i) => !(i % 2))) - Math.min(...s.filter((_, i) => !(i % 2))) > Math.max(...m.filter((_, i) => !(i % 2)), -1e9) - Math.min(...m.filter((_, i) => !(i % 2)), 1e9) ? s : m), []);
        const xs = larga.filter((_, i) => !(i % 2));
        const x = z.x![0] + (z.x![1] * (Math.min(...xs) + Math.max(...xs))) / 2;
        expect(x).toBeGreaterThan(v.desde);
        expect(x).toBeLessThan(v.hasta);
        n++;
      }
    expect(n).toBeGreaterThan(5);
  });

  it("los iguales llevan sus vanos en el mismo orden", () => {
    const con = laminas.flatMap((l) => l.porticos!).filter((x) => x.iguales.length);
    expect(con.length).toBeGreaterThan(0);
    for (const x of con) for (const y of x.iguales) expect(y.vanos).toHaveLength(x.vanos.length);
  });
});
