/** Fase ES4 (`docs/fem3d/escaleras.md` §15): lo que el sismo le hace a la propia escalera. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import type { Escalera, ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { partesAnejo } from "../motor/alternativa.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { conDato } from "../../validacion/es/sismo.ts";
import { comprobarEscaleras } from "./escaleras.ts";
import { axilDeCorte, sismoDeEscalera } from "./escalerasSismo.ts";
import { comprobarPilares } from "./pilares.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

function todo(f: ModeloFisico) {
  const c = compilar(f);
  if (!c.valido) throw new Error(c.diagnosticos.filter((d) => d.severidad === "error").map((d) => d.mensaje).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return { c, r, q: new Consultas(f, c, r.casos, {}, r.modal) };
}
const comprobada = (q: Consultas) => {
  const p = comprobarEscaleras(q, undefined, undefined, { proponer: true, filas: true });
  if (!p.valido) throw new Error("no comprueba");
  return { ...p.valor.escaleras[0]!, avisos: p.diagnosticos.map((d) => d.codigo) };
};

const rect = (x0: number, x1: number, y0: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
/** El edificio de dos plantas de 3 m con un hueco y una escalera cualquiera, y los muros que la rodeen. */
function caja(e: Partial<Escalera>, hueco: Vec2[], muros: { id: string; puntos: Vec2[] }[] = []): ModeloFisico {
  const pl = ["P2", "P1"];
  return {
    plantas: [{ id: "P2", altura: null }, { id: "P1", altura: 3 }, { id: "P0", altura: 3, diafragma: "ninguno" }],
    materiales: [{ id: "HA", tipo: "hormigon", fck: 25 }, { id: "LP", tipo: "fabrica", pieza: "macizo", fk: 4 }],
    secciones: [{ id: "p", material: "HA", forma: "rectangular", b: 0.3, h: 0.3 }, { id: "v", material: "HA", forma: "rectangular", b: 0.3, h: 0.4 }],
    pilares: ([[0, 0], [8, 0], [0, 7], [8, 7]] as Vec2[]).map(([x, y], i) => ({ id: `C${i + 1}`, x, y, desde: "P0", hasta: "P2", seccion: "p" })),
    vigas: pl.flatMap((p) => ([[[0, 0], [8, 0]], [[0, 7], [8, 7]], [[0, 0], [0, 7]], [[8, 0], [8, 7]]] as Vec2[][]).map((puntos, i) => ({ id: `V${p}${i}`, planta: p, puntos, seccion: "v" }))),
    muros: muros.map((w) => ({ ...w, desde: "P0", hasta: "P2", espesor: 0.2, material: "HA" })),
    losas: pl.map((p) => ({ id: `L${p}`, planta: p, material: "HA", espesor: 0.2, contorno: rect(0, 8, 0, 7), huecos: [hueco] })),
    casos: [{ id: "PP", pesoPropio: true, accion: { tipo: "G" } }, { id: "CM", accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }],
    acciones: { sismo: { ab: 0.08, K: 1, terreno: "II", mu: 2, escaleras: true } },
    escaleras: [{ id: "ES1", desde: "P0", hasta: "P2", inicio: [2, 2], direccion: 0, giro: "izquierda", ancho: 1, huella: 0.28, canto: 0.18, material: "HA", solado: 1, uso: 3, ...e }],
  } as unknown as ModeloFisico;
}
const murete = { apoyo: "murete", espesor: 0.14, material: "LP" } as const;
const FORMAS: Record<string, ModeloFisico> = {
  "recta con meseta": caja({ forma: "recta", tabicas: [9, 9], meseta: 1, huella: 0.25, inicio: [1.5, 3], rellano: { en: "fondo", ...murete } }, rect(1.5, 6.5, 2.5, 3.5)),
  "en U a la derecha": caja({ forma: "U", giro: "derecha", tabicas: [9, 9], ojo: 0.1, inicio: [2, 4.5], rellano: { en: "fondo", ...murete } }, rect(2, 5.24, 2.9, 5)),
  "en U entre muros": caja({ forma: "U", tabicas: [9, 9], ojo: 0.1, inicio: [2, 2.5], rellano: { en: "lados", apoyo: "muro", muros: ["M1", "M2"] } }, rect(2, 5.24, 2, 4.1), [{ id: "M1", puntos: [[2, 1.9], [5.4, 1.9]] }, { id: "M2", puntos: [[2, 4.2], [5.4, 4.2]] }]),
  "en L": caja({ forma: "L", tabicas: [9, 9], inicio: [2, 2.5], rellano: { en: "fondo", ...murete } }, [[2, 2], [5.24, 2], [5.24, 5.24], [4.24, 5.24], [4.24, 3], [2, 3]]),
  "en C": caja({ forma: "C", tabicas: [6, 6, 6], inicio: [2, 2.5], rellano: { en: "fondo", ...murete } }, rect(2, 4.4, 2, 5.4)),
};

/** El modelo girado 90° (x, y) → (10 − y, x), con su escalera. */
function girado(f: ModeloFisico): ModeloFisico {
  const g = ([x, y]: Vec2): Vec2 => [10 - y, x];
  return {
    ...f,
    pilares: f.pilares!.map((p) => { const [x, y] = g([p.x, p.y]); return { ...p, x, y }; }),
    vigas: f.vigas!.map((v) => ({ ...v, puntos: v.puntos.map((p) => g(p as Vec2)) })),
    losas: f.losas!.map((l) => ({ ...l, contorno: l.contorno.map((p) => g(p as Vec2)), huecos: l.huecos!.map((h) => h.map((p) => g(p as Vec2))) })),
    cargas: [],
    escaleras: f.escaleras!.map((e) => ({ ...e, inicio: g(e.inicio as Vec2), direccion: e.direccion + 90 })),
  } as ModeloFisico;
}

describe("la escalera frente al sismo", () => {
  it("una de ida y vuelta se comprueba y se arma; si desliza, no se le pide", () => {
    const f = conDato("murete", "medio");
    const { c, r, q } = todo(f);
    const x = comprobada(q);
    expect(x.pendientes).toEqual([]);
    const ids = x.filas!.map((y) => y.id);
    for (const id of ["losa/sismo-inferior", "losa/sismo-superior", "losa/sismo-cortante", "losa/sismo-rellano-inferior"]) expect(ids).toContain(id);
    expect(x.filas!.filter((y) => y.id.startsWith("losa/")).every((y) => y.estado !== "fail")).toBe(true);
    expect(x.avisos).toContain("comprobacion/escalera-murete-levanta");
    const d = comprobada(todo({ ...f, escaleras: f.escaleras!.map((e) => ({ ...e, deslizante: true })) }).q);
    expect(d.filas!.some((y) => y.id.startsWith("losa/sismo"))).toBe(false);
    expect(d.pendientes).toEqual([]);

    // Lo que llega a un corte del primer tramo es lo que da su arranque: axil por el coseno y cortante por el seno
    const a = c.modelo.modal!.alternativa!;
    const de = c.mapeo.escalerasSismo!.laminas;
    const L = a.laminas![0]!;
    const nudo = (i: number) => a.nudos[i - c.modelo.nudos.length]!;
    const [A, B] = [nudo(L.nudos[0]), nudo(L.nudos[1])];
    const [cos, sin] = [(B.x - A.x) / Math.hypot(B.x - A.x, B.z - A.z), (B.z - A.z) / Math.hypot(B.x - A.x, B.z - A.z)];
    const cuadra = r.modal!.alternativa!.modos.filter((m) => {
      const { reacciones, laminas } = partesAnejo(a, m.anejo!);
      const pie = a.apoyos!.filter((p) => Math.abs(nudo(p.nudo).x - A.x) < 1e-6).map((p) => p.nudo - c.modelo.nudos.length);
      const R = [0, 2].map((k) => pie.reduce((s, i) => s + reacciones[6 * i + k]!, 0));
      const N = de.reduce((s, l, i) => (l.planta === "P1" && l.parte === "tramo" && l.k === 0 && l.fila === 0 ? s + laminas[8 * i]! * l.ancho : s), 0);
      return Math.abs(-(R[0]! * cos + R[1]! * sin) - N) < 0.02 * Math.abs(N) + 0.05;
    });
    expect(cuadra.length).toBe(r.modal!.alternativa!.modos.length);
  }, 60000);

  it("el tiro de un corte es el de la sección agotada en su plano", () => {
    // Barras repartidas a tope en un ancho b, con el bloque comprimido en un borde: equilibrio a mano
    const [h, fcd, b] = [160, 25 / 1.5, 1.1];
    const F = 0.8 * fcd * h;
    for (const [n, mz] of [[0, 100], [80, 60], [200, 250]] as const) {
      const a = axilDeCorte({ n, mz, n12: 0 }, h, fcd);
      // Bloque x: a·(b − x) − F·x = n·b
      const x = ((a - n) * b) / (a + F);
      const M = a * (b - x) * (b / 2 - (b - x) / 2) + F * x * (b / 2 - x / 2);
      expect(M / b ** 2).toBeGreaterThan(0.98 * mz);
      expect(M / b ** 2).toBeLessThan(1.12 * mz);
    }
    expect(axilDeCorte({ n: 0, mz: 1e5, n12: 0 }, h, fcd)).toBe(Infinity);
    expect(axilDeCorte({ n: 50, mz: 10, n12: 90 }, h, fcd)).toBe(140);
  });

  it.each(Object.keys(FORMAS))("%s entra en el cálculo y se comprueba", (nombre) => {
    const { c, r, q } = todo(FORMAS[nombre]!);
    expect(c.mapeo.escalerasSismo!.fuera).toEqual([]);
    expect(r.modal!.alternativa!.modos[0]!.periodo).toBeLessThan(r.modal!.modos[0]!.periodo * 1.001);
    const x = comprobada(q);
    expect(x.pendientes.filter((p) => /sismo no cuenta/.test(p.motivo))).toEqual([]);
    const s = sismoDeEscalera(q, q.escaleras[0]!)!;
    expect(new Set(s.cortes.map((y) => y.franja)).size).toBeGreaterThan(0);
    for (const y of s.cortes) for (const k of ["inferior", "superior", "V", "m", "v", "n", "mz", "n12"] as const) expect(Number.isFinite(y[k]) && y[k] >= 0).toBe(true);
    if (x.armado) expect(x.filas!.some((y) => y.id === "losa/sismo-inferior")).toBe(true);
  }, 60000);

  it("girada con su edificio, lo mismo", () => {
    const f = { ...conDato("murete", "medio"), cargas: [] } as ModeloFisico;
    const [a, b] = [f, girado(f)].map((x) => comprobada(todo(x).q));
    const de = (x: typeof a) => Object.fromEntries(x!.filas!.filter((y) => y.id.includes("sismo")).map((y) => [y.id, y.aprovechamiento!]));
    const [ua, ub] = [de(a), de(b)];
    expect(b!.texto).toBe(a!.texto);
    for (const id of Object.keys(ua)) expect(Math.abs(ub[id]! / ua[id]! - 1)).toBeLessThan(0.03);
  }, 60000);

  it("cada pilar se comprueba con lo peor de los dos cálculos", () => {
    const f = conDato("recta", "esquina");
    const con = todo(f).q;
    const sin = todo({ ...f, escaleras: f.escaleras!.map((e) => ({ ...e, deslizante: true })) }).q;
    const propuesto = comprobarPilares(sin, undefined, undefined, { proponer: true });
    if (!propuesto.valido) throw new Error("no propone");
    const armado = Object.fromEntries(propuesto.valor.pilares.map((p) => [p.pilar, Object.fromEntries(p.tramos.flatMap((t) => (t.armado ? [[t.planta, t.armado]] : [])))]));
    const [a, b] = [sin, con].map((q) => comprobarPilares(q, armado as never, undefined, {})) as [ReturnType<typeof comprobarPilares>, ReturnType<typeof comprobarPilares>];
    if (!a.valido || !b.valido) throw new Error("no comprueba");
    let suben = 0;
    a.valor.pilares.forEach((p, i) =>
      p.tramos.forEach((t, j) => {
        const u = b.valor.pilares[i]!.tramos[j]!;
        const [con2, sin2] = [u, t].map((x) => x.aprovechamiento ?? Infinity) as [number, number];
        expect(con2).toBeGreaterThanOrEqual(sin2 - 1e-9);
        if (con2 > sin2 * 1.02) suben++;
      }),
    );
    expect(suben).toBeGreaterThan(0);
  }, 60000);

  it("con el rellano en una viga entre pilares sigue sin comprobar; si no se pide o el sismo es a mano, sólo se avisa", () => {
    const v = caja({ forma: "U", tabicas: [9, 9], ojo: 0.1, inicio: [2, 2.5], rellano: { en: "fondo", apoyo: "viga", pilares: ["E1", "E2"], b: 0.25, h: 0.3 } as Escalera["rellano"] }, rect(2, 5.24, 2, 4.1));
    const viga = todo({ ...v, pilares: [...v.pilares!, ...[1.8, 4.3].map((y, i) => ({ id: `E${i + 1}`, x: 5.24, y, desde: "P0", hasta: "P2", seccion: "p" }))] } as ModeloFisico);
    expect(viga.c.modelo.modal!.alternativa).toBeUndefined();
    expect(viga.c.diagnosticos.find((d) => d.codigo === "escalera/sismo")!.mensaje).toMatch(/viga entre dos pilares/);
    expect(comprobada(viga.q).pendientes.some((p) => /4\.2\.4/.test(p.motivo))).toBe(true);
    const f = conDato("recta", "medio");
    const mano = todo({ ...f, acciones: {}, casos: [...f.casos.slice(0, 3), { id: "EX", accion: { tipo: "E", direccion: "X" } }], cargas: [] } as unknown as ModeloFisico);
    expect(mano.c.diagnosticos.some((d) => d.codigo === "escalera/sismo")).toBe(true);
    const { escaleras: _, ...sismo } = f.acciones!.sismo!;
    const deSerie = todo({ ...f, acciones: { sismo } } as ModeloFisico);
    for (const { q } of [mano, deSerie]) {
      const x = comprobada(q);
      expect(x.pendientes.filter((p) => /sismo/.test(p.motivo))).toEqual([]);
      expect(x.filas?.some((y) => y.id.startsWith("losa/sismo")) ?? false).toBe(false);
      expect(x.avisos).toContain("comprobacion/escalera-sin-sismo");
    }
  }, 60000);
});
