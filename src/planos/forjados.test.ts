/**
 * Fase PL, PL3 (`docs/fem3d/planos.md` §10): las láminas del armado de los forjados.
 *
 * Con armados puestos a mano en los ejemplos (no hace falta calcular): lo que se comprueba es lo que el
 * plano dice y dibuja frente al despiece, cada barra una vez y el mismo acero, y qué láminas salen.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Proyecto } from "../agente/proyecto.ts";
import type { ArmadoForjado, ArmaduraForjado, RefuerzoForjado } from "../comprobaciones/armado.ts";
import { ejesArmadura } from "../comprobaciones/dibujoArmado.ts";
import { pesoBarra } from "../comprobaciones/despieceVigas.ts";
import type { PunzonamientoComprobado } from "../comprobaciones/punzonamiento.ts";
import type { Losa } from "../compilador/fisico.ts";
import { esquinasTexto, mPorMm, partesCota, type Dibujo, type Vec2 } from "./dibujo.ts";
import { claveLosa, clavePunzonamiento, FALLA, motivosPiezas } from "./estado.ts";
import { dibujoCercos, dibujoRefuerzos, losasDespiezadas } from "./forjados.ts";
import { dxfLaminas } from "./dxf.ts";
import { juegoPlanos } from "./juego.ts";
import { sePisan } from "./rotulos.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
const leer = (n: string) => JSON.parse(readFileSync(join(RAIZ, "validacion", "ejemplos", "app", `${n}.json`), "utf8")) as Proyecto;
const TODAS: ArmaduraForjado[] = ["x-inf", "y-inf", "x-sup", "y-sup"];

/** El armado de una losa: en cada dirección, inferiores entre pilares y superiores sobre cada pilar suyo. */
function armar(p: Proyecto, l: Losa): ArmadoForjado {
  const barras = (o: number) => (l.reticular ? { diametro: o, n: 1 } : { diametro: o, separacion: 200 });
  const refuerzos: RefuerzoForjado[] = [];
  const pilares = (p.modelo.pilares ?? []).map((x): Vec2 => [x.x, x.y]);
  for (const a of TODAS) {
    const { d, n } = ejesArmadura(l.eje1, a);
    const st = (q: Vec2 | readonly number[]): Vec2 => [q[0]! * d[0] + q[1]! * d[1], q[0]! * n[0] + q[1]! * n[1]];
    const [ss, ts] = [l.contorno.map((q) => st(q)[0]), l.contorno.map((q) => st(q)[1])];
    const [s0, s1, t0, t1] = [Math.min(...ss), Math.max(...ss), Math.min(...ts), Math.max(...ts)];
    if (a.endsWith("sup"))
      for (const q of pilares.slice(0, 4).map(st)) {
        const z: RefuerzoForjado = { armadura: a, s: [Math.max(s0, q[0] - 1.2), Math.min(s1, q[0] + 1.2)], t: [Math.max(t0, q[1] - 0.6), Math.min(t1, q[1] + 0.6)], barras: { diametro: 12, separacion: 200 }, ...(l.reticular ? { en: "abacos" as const } : {}) };
        if (z.s[1] - z.s[0] > 0.5 && z.t[1] - z.t[0] > 0.3) refuerzos.push(z);
      }
    else refuerzos.push({ armadura: a, s: [s0, s0 + 0.55 * (s1 - s0)], t: [t0 + 0.6, t0 + 2.8], barras: barras(16) });
  }
  const base = l.reticular ? { diametro: 12, n: 1 } : { diametro: 10, separacion: 200 };
  return { base: { "x-inf": base, "x-sup": base, "y-inf": base, "y-sup": base }, refuerzos } as ArmadoForjado;
}
const con = (n: string, cambia: (a: ArmadoForjado, l: Losa) => ArmadoForjado = (a) => a): Proyecto => {
  const p = leer(n);
  return { ...p, armado: { forjados: Object.fromEntries((p.modelo.losas ?? []).map((l) => [l.id, cambia(armar(p, l), l)])) } } as Proyecto;
};

/** «3 nervios: 1Ø12 L=330», «6Ø12c/20 L=330 pat. 20». */
const leerRotulo = (t: string) => {
  const m = /^(?:(\d+) nervios: )?(\d+)Ø(\d+)(?:c\/[\d,]+)? L=(\d+)(?: a (\d+))?/.exec(t);
  return m ? { n: +(m[1] ?? 1) * +m[2]!, diametro: +m[3]!, largo: +m[4]! / 100, varia: m[5] !== undefined } : null;
};
const textos = (d: Dibujo) => d.primitivas.flatMap((x) => (x.tipo === "texto" ? [x.texto] : []));
function cajas(d: Dibujo): { t: string; q: Vec2[] }[] {
  const k = mPorMm(d.escala);
  return d.primitivas.flatMap((x) => {
    const t = x.tipo === "texto" ? x : x.tipo === "cota" ? partesCota(x, k).texto : null;
    return t ? [{ t: t.texto, q: esquinasTexto(t, k) }] : [];
  });
}
const pisados = (d: Dibujo) => {
  const c = cajas(d);
  return c.flatMap((a, i) => c.slice(i + 1).flatMap((b) => (sePisan(a.q, b.q) ? [`${a.t} / ${b.t}`] : [])));
};

describe("PL3 · los refuerzos", () => {
  for (const n of ["muestrario", "nucleo", "viviendas", "vivienda"]) {
    const p = con(n);
    const plantas = [...new Set((p.modelo.losas ?? []).map((l) => l.planta))];
    it(`${n}: cada refuerzo se dibuja donde dice su despiece y su rótulo da sus barras y su acero`, () => {
      for (const planta of plantas) {
        const losas = losasDespiezadas(p.modelo, p.armado, planta, p.obra?.armado);
        expect(losas.length).toBeGreaterThan(0);
        for (const a of TODAS) {
          const suyos = losas.flatMap((x) => x.despiece.refuerzos.filter((r) => r.x.armadura === a && r.lineas.length));
          if (!suyos.length) continue;
          const { dibujo, avisos, pisan } = dibujoRefuerzos(p.modelo, planta, 50, losas, [a]);
          const rotulos = textos(dibujo).flatMap((t) => leerRotulo(t) ?? []);
          expect(rotulos.reduce((s, r) => s + r.n, 0)).toBe(suyos.reduce((s, r) => s + r.n, 0));
          if (!rotulos.some((r) => r.varia)) {
            const kg = rotulos.reduce((s, r) => s + r.n * r.largo * pesoBarra(r.diametro), 0);
            expect(Math.abs(kg / suyos.reduce((s, r) => s + r.kg, 0) - 1)).toBeLessThan(0.005);
          }
          // Cada barra dibujada, de punta a punta del despiece
          const lineas = dibujo.primitivas.flatMap((x) => (x.tipo === "linea" && x.capa === "armadura" ? [x.puntos] : []));
          const cerca = (q: Vec2, r: Vec2) => Math.hypot(q[0] - r[0], q[1] - r[1]) < 1e-9;
          let porNervio = 0;
          for (const r of suyos)
            for (const l of r.lineas)
              for (const z of l.tramos) {
                const en = (s: number): Vec2 => [s * r.x.d[0] + l.t * r.x.n[0], s * r.x.d[1] + l.t * r.x.n[1]];
                const esta = lineas.some((ps) => ps.some((q) => cerca(q, en(z.s[0]))) && ps.some((q) => cerca(q, en(z.s[1]))));
                if (r.barras.n !== undefined && !z.piezas) {
                  porNervio++;
                  expect(esta).toBe(true);
                }
              }
          if (suyos.every((r) => r.barras.n !== undefined && !r.solape)) expect(lineas.length).toBe(porNervio);
          if (!pisan) expect(pisados(dibujo)).toEqual([]);
          expect(avisos.length).toBe(pisan);
        }
      }
    });
  }

  it("el fondo no lleva las cotas ni los rótulos del replanteo", () => {
    const p = con("muestrario");
    const planta = p.modelo.losas![0]!.planta;
    const ts = textos(dibujoRefuerzos(p.modelo, planta, 50, losasDespiezadas(p.modelo, p.armado, planta, undefined), ["x-inf"]).dibujo);
    for (const v of (p.modelo.vigas ?? []).filter((x) => x.planta === planta)) expect(ts.some((t) => t.startsWith(`${v.id} `))).toBe(false);
    for (const q of (p.modelo.pilares ?? []).slice(0, 3)) expect(ts).toContain(q.id);
  });
});

describe("PL3 · las cotas de las barras", () => {
  const p = con("muestrario");
  const l = p.modelo.losas!.find((x) => x.reticular)!;
  const losas = losasDespiezadas(p.modelo, p.armado, l.planta, undefined);

  it("cada cota sale de una barra dibujada, mide lo que dice y no pasa por encima de un texto", () => {
    for (const a of TODAS) {
      const { dibujo } = dibujoRefuerzos(p.modelo, l.planta, 50, losas, [a]);
      const { d, n } = ejesArmadura(l.eje1, a);
      const barras = dibujo.primitivas.flatMap((x) => (x.tipo === "linea" && x.capa === "armadura" ? x.puntos : []));
      const suyas = dibujo.primitivas.flatMap((x) => (x.tipo === "cota" && Math.abs((x.b[0] - x.a[0]) * n[0] + (x.b[1] - x.a[1]) * n[1]) < 1e-9 && /^\d+$/.test(x.texto) ? [x] : []));
      expect(suyas.length).toBeGreaterThan(0);
      const enBarra = (q: Vec2) => barras.some((b) => Math.hypot(b[0] - q[0], b[1] - q[1]) < 1e-9);
      const cs = cajas(dibujo);
      for (const c of suyas) {
        expect(Math.abs(Math.abs((c.b[0] - c.a[0]) * d[0] + (c.b[1] - c.a[1]) * d[1]) * 100 - +c.texto)).toBeLessThan(0.51);
        expect(enBarra(c.a) || enBarra(c.b)).toBe(true);
        const { p: u, q: v } = partesCota(c, mPorMm(50));
        const m = 0.05 * mPorMm(50);
        const linea: Vec2[] = [[u[0] - m * n[0], u[1] - m * n[1]], [v[0] - m * n[0], v[1] - m * n[1]], [v[0] + m * n[0], v[1] + m * n[1]], [u[0] + m * n[0], u[1] + m * n[1]]];
        expect(cs.filter((x) => sePisan(x.q, linea)).map((x) => x.t)).toEqual([]);
      }
    }
  });

  it("las dos direcciones van juntas sólo si no se cruzan", () => {
    const base = p.armado!.forjados![l.id]!.base;
    const de = (refuerzos: RefuerzoForjado[]) => juegoPlanos({ ...p, armado: { forjados: { [l.id]: { base, refuerzos } } } } as Proyecto).laminas.filter((x) => x.tipo === "forjados").map((x) => x.titulo.replace(/^.*: /, ""));
    const r = (armadura: ArmaduraForjado, s: [number, number], t: [number, number]): RefuerzoForjado => ({ armadura, s, t, barras: { diametro: 12, separacion: 200 } });
    // Los ejes de Y: s, hacia +Y; t, hacia −X
    const enY = ejesArmadura(l.eje1, "y-sup").n[0] < 0 ? (a: number, b: number): [number, number] => [-b, -a] : (a: number, b: number): [number, number] => [a, b];
    expect(de([r("x-sup", [5, 7], [5, 6]), r("y-sup", [4.5, 6.5], enY(5.5, 6.5))])).toEqual(["refuerzos superiores en X", "refuerzos superiores en Y"]);
    expect(de([r("x-sup", [5, 7], [5, 6]), r("y-sup", [4.5, 6.5], enY(10, 11))])).toEqual(["refuerzos superiores"]);
  });
});

describe("PL3 · los cercos y el punzonamiento", () => {
  const p = con("muestrario", (a, l) => ({ ...a, cercos: l.reticular ? [{ direccion: "x", s: [3, 4], t: [2, 5], cercos: { diametro: 6, separacion: 150, ramas: 2 } }] : [{ direccion: "y", s: [2, 3], t: [2, 4], cercos: { diametro: 8, separacion: 150, ramas: 4 } }] }) as ArmadoForjado);
  const reticular = p.modelo.losas!.find((l) => l.reticular)!;

  it("tantas marcas como cercos dice su rótulo", () => {
    const { dibujo, avisos } = dibujoCercos(p.modelo, p.armado, reticular.planta, 50, []);
    const m = /^(\d+) cØ6c\/15 \(2R\)(?: en (\d+) nervios)?$/.exec(textos(dibujo).find((t) => t.includes("cØ6"))!)!;
    expect(dibujo.primitivas.filter((x) => x.tipo === "linea" && x.capa === "cercos").length).toBe(+m[1]! * +(m[2] ?? 1));
    expect(avisos).toEqual([]);
  });

  it("los perímetros de punzonamiento, a su distancia de la cara y sólo en la losa", () => {
    const pilar = p.modelo.pilares!.find((x) => x.id === "P6")!;
    const d = { pilar: "P6", planta: reticular.planta, losa: reticular.id, armadura: { diametro: 8, ramas: 3, separacion: 150 }, perimetros: 3, alcance: 430 } as unknown as PunzonamientoComprobado;
    const { dibujo } = dibujoCercos({ ...p.modelo }, undefined, reticular.planta, 50, [d]);
    const semi = 0.15;
    const radios = dibujo.primitivas.flatMap((x) => (x.tipo === "linea" && x.capa === "cercos" ? x.puntos : [])).map(([x, y]) => Math.hypot(Math.max(0, Math.abs(x - pilar.x) - semi), Math.max(0, Math.abs(y - pilar.y) - semi)));
    expect(radios.length).toBeGreaterThan(50);
    for (const r of radios) expect([0.13, 0.28, 0.43].some((x) => Math.abs(x - r) < 1e-6)).toBe(true);
    expect(textos(dibujo)).toContain("P6: 3 perímetros cØ8c/15, 3 ramas por cara, el 1.º a 13");
  });
});

describe("PL3 · las láminas", () => {
  const p = con("muestrario");
  const j = juegoPlanos(p);

  it("van tras los replanteos, y el replanteo dice en cuál está cada cosa", () => {
    const tipos = j.laminas.map((l) => l.tipo);
    expect(tipos.lastIndexOf("replanteo")).toBeLessThan(tipos.indexOf("forjados"));
    expect(j.laminas.map((l) => l.numero)).toEqual(j.laminas.map((_, i) => `E-${String(i + 1).padStart(2, "0")}`));
    for (const l of j.laminas.filter((x) => x.tipo === "forjados")) {
      const r = j.laminas.find((x) => x.tipo === "replanteo" && x.planta === l.planta && x.ventanas.length)!;
      expect(r.papel.some((x) => x.tipo === "texto" && x.texto.includes(l.numero))).toBe(true);
      expect(l.papel.some((x) => x.tipo === "texto" && x.texto === "Armadura base, no dibujada")).toBe(true);
    }
  });

  it("todo refuerzo sale en una lámina de su cara, y el DXF es siempre el mismo", () => {
    for (const l of p.modelo.losas!) {
      const suyas = j.laminas.filter((x) => x.tipo === "forjados" && x.planta === l.planta);
      for (const cara of ["inferiores", "superiores"]) expect(suyas.some((x) => x.titulo.includes(cara)), `${l.id} ${cara}`).toBe(true);
    }
    expect(dxfLaminas(juegoPlanos(p).laminas)).toBe(dxfLaminas(j.laminas));
  });

  it("sin refuerzos no hay lámina y el replanteo lo dice; sin armado, se avisa", () => {
    const solo = con("nucleo", (a) => ({ base: a.base }));
    const k = juegoPlanos(solo);
    expect(k.laminas.some((l) => l.tipo === "forjados")).toBe(false);
    expect(k.laminas.some((l) => l.papel.some((x) => x.tipo === "texto" && x.texto.startsWith("Sólo la armadura base")))).toBe(true);
    const nada = leer("nucleo");
    expect(juegoPlanos({ ...nada, armado: {} } as Proyecto).avisos.some((a) => a.startsWith("Forjados sin armado, sin dibujar: "))).toBe(true);
  });

  it("es un borrador sólo si no vale lo que dibuja", () => {
    const [l] = p.modelo.losas!;
    const otra = p.modelo.losas!.find((x) => x.planta !== l!.planta)!;
    const k = juegoPlanos(p, { borrador: { [claveLosa(l!.id)]: [FALLA] } });
    expect(k.laminas.filter((x) => x.tipo === "forjados" && x.planta === l!.planta).every((x) => x.borrador[0] === `No cumplen: ${l!.id}.`)).toBe(true);
    expect(k.laminas.filter((x) => x.tipo === "forjados" && x.planta === otra.planta).every((x) => !x.borrador.length)).toBe(true);
    expect(motivosPiezas({ [clavePunzonamiento("P6", "N1")]: [FALLA] }, [clavePunzonamiento("P6", "N1"), claveLosa("L1")])).toEqual(["No cumplen: punzonamiento de P6."]);
  });
});
