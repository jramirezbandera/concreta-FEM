/**
 * Las rampas (fase LI, tramo LI2: `docs/fem3d/losas-inclinadas.md` §9): la losa inclinada que baja de su
 * planta a la de debajo.
 * - se malla en su capa y se cose con las dos plantas: los nudos de sus dos extremos son los de las losas
 *   de las plantas, y los demás van a su plano;
 * - las cargas no se pierden: el peso por superficie real y la sobrecarga en proyección;
 * - oráculo analítico: la rampa sola entre dos apoyos lineales, uno en cada planta, frente a la viga
 *   inclinada;
 * - con una viga en el lado en que acaba, sus nudos van al eje de la viga;
 * - un pilar cuya huella toca la rampa a media altura se parte en un nudo a su cota;
 * - lo que coincide con ella en planta (el borde del hueco) no se une;
 * - girada y trasladada en planta, lo mismo; y lo que baja de más, error.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { calcular } from "../motor/calcular.ts";
import type { ModeloAnalitico, ResultadoCaso } from "../motor/modelo.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { casosValidos } from "../pruebas/comparar.ts";
import { valido } from "../pruebas/metamorficasFisicas.ts";
import { GAMMA, H, rampa, T_LOSA, X0, X1, Y0, Y1, type OpcionesRampa } from "../pruebas/rampas.ts";
import { comprobarPilar, comprobarTramo } from "../comprobaciones/comprobar/pilares.ts";
import { demandasPilar } from "../comprobaciones/demandas/pilares.ts";
import { compilar, type ResultadoCompilacion } from "./compilar.ts";
import { Consultas } from "./consultas.ts";
import type { ModeloFisico, OpcionesCompilacion } from "./fisico.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

type Valido = Extract<ResultadoCompilacion, { valido: true }>;
const OP: OpcionesCompilacion = { tamanoMalla: 0.75 };
const compilada = (o: OpcionesRampa = {}, op = OP): Valido => valido(compilar(rampa(o), op));
const resuelto = (r: Valido): ResultadoCaso[] => casosValidos(calcular(r.modelo));
const reaccion = (m: ModeloAnalitico, c: ResultadoCaso, gdl = 2) => (m.apoyos ?? []).reduce((t, a) => t + c.reacciones[6 * a.nudo + gdl]!, 0);
const codigos = (r: ResultadoCompilacion) => r.diagnosticos.map((d) => d.codigo);
/** Pendiente de la rampa de prueba y cota de su plano en x. */
const P = H / (X1 - X0);
const zRampa = (x: number) => H + P * (x - X0);
const nudosDe = (m: ModeloAnalitico, losa: string) => new Set(m.laminas!.filter((l) => l.id.startsWith(`${losa}:`)).flatMap((l) => [...l.nudos]));

describe("LI2: la rampa entre dos losas", () => {
  it("cada nudo de la rampa en su plano, y los de sus dos extremos son los de las losas de las plantas", () => {
    const r = compilada();
    const m = r.modelo;
    const [R, L0, L1] = [nudosDe(m, "R"), nudosDe(m, "L0"), nudosDe(m, "L1")];
    expect(R.size).toBeGreaterThan(50);
    for (const n of R) expect(Math.abs(m.nudos[n]!.z - zRampa(m.nudos[n]!.x))).toBeLessThan(1e-12);
    const abajo = [...R].filter((n) => L0.has(n));
    const arriba = [...R].filter((n) => L1.has(n));
    // Los del arranque (x = X0, cota de P0) y los de la llegada (x = X1, cota de P1): todos compartidos
    expect(abajo.length).toBe([...R].filter((n) => Math.abs(m.nudos[n]!.x - X0) < 1e-9).length);
    expect(arriba.length).toBe([...R].filter((n) => Math.abs(m.nudos[n]!.x - X1) < 1e-9).length);
    expect(abajo.length).toBeGreaterThanOrEqual(5);
    expect(arriba.length).toBe(abajo.length);
    for (const n of abajo) expect(m.nudos[n]!.z).toBe(H);
    for (const n of arriba) expect(m.nudos[n]!.z).toBe(2 * H);
    // Con lo demás que coincide en planta (los lados del hueco de L1) no comparte nada
    expect([...R].filter((n) => L1.has(n) && Math.abs(m.nudos[n]!.x - X1) > 1e-9)).toEqual([]);
    // Ningún nudo repetido en la costura
    const claves = new Set<string>();
    for (const n of [...R, ...L0, ...L1]) claves.add(`${m.nudos[n]!.x.toFixed(6)},${m.nudos[n]!.y.toFixed(6)},${m.nudos[n]!.z.toFixed(6)}`);
    expect(claves.size).toBe(new Set([...R, ...L0, ...L1]).size);
    expect(r.hipotesis.some((h) => h.startsWith("Rampas (LI2): R (50 %)"))).toBe(true);
  });

  it("las cargas no se pierden: el peso por superficie real, la sobrecarga en proyección, y el equilibrio", () => {
    const r = compilada();
    const cs = resuelto(r);
    const A = (X1 - X0) * (Y1 - Y0);
    const peso = GAMMA * T_LOSA * (96 + (96 - A) + A * Math.hypot(1, P)) + 6 * GAMMA * 0.09 * 2 * H;
    expect(Math.abs(reaccion(r.modelo, cs[0]!) - peso)).toBeLessThan(1e-9 * peso);
    // Q: 4 kN/m² en la rampa, en proyección, y 2 en la losa de arriba
    expect(Math.abs(reaccion(r.modelo, cs[1]!) - (4 * A + 2 * (96 - A)))).toBeLessThan(1e-9 * 240);
    expect(Math.abs(reaccion(r.modelo, cs[2]!, 0) + 100)).toBeLessThan(1e-7);
  });

  it("los nudos interiores de la rampa quedan fuera de los diafragmas; los que comparte, dentro", () => {
    const r = compilada();
    const m = r.modelo;
    const enDiafragma = new Set(m.restricciones!.filter((x) => x.tipo === "diafragma").flatMap((x) => x.esclavos));
    for (const n of nudosDe(m, "R")) {
      const z = m.nudos[n]!.z;
      if (z > H + 1e-9 && z < 2 * H - 1e-9) expect(enDiafragma.has(n)).toBe(false);
    }
  });

  it("girada 30° y trasladada, la misma malla y los mismos resultados", () => {
    const [a, b] = [compilada({ vigas: true }), compilada({ vigas: true, giro: 30, mover: [5, -2] })];
    expect(b.modelo.nudos.length).toBe(a.modelo.nudos.length);
    expect(b.modelo.laminas!.length).toBe(a.modelo.laminas!.length);
    const [ra, rb] = [resuelto(a), resuelto(b)];
    const uz = (m: ModeloAnalitico, c: ResultadoCaso) => Math.min(...m.nudos.map((_, n) => c.u[6 * n + 2]!));
    const Rz = (m: ModeloAnalitico, c: ResultadoCaso) => (m.apoyos ?? []).map((x) => c.reacciones[6 * x.nudo + 2]!).sort((p, q) => p - q);
    for (const k of [0, 1, 2]) {
      expect(Math.abs(uz(b.modelo, rb[k]!) / uz(a.modelo, ra[k]!) - 1)).toBeLessThan(1e-8);
      const [za, zb] = [Rz(a.modelo, ra[k]!), Rz(b.modelo, rb[k]!)];
      const esc = Math.max(...za.map(Math.abs));
      za.forEach((v, i) => expect(Math.abs(v - zb[i]!)).toBeLessThan(1e-8 * esc));
    }
  });

  it("una rampa que baja más allá de la planta de debajo, o un plano con desnivel, es un error", () => {
    expect(codigos(compilar(rampa({ deMas: 0.2 }), OP))).toContain("losa/rampa-fuera-de-plantas");
  });
});

describe("LI2: la rampa y las vigas", () => {
  it("con una viga en cada planta por el lado en que acaba, sus nudos van al eje de la viga", () => {
    const r = compilada({ vigas: true });
    const m = r.modelo;
    const R = nudosDe(m, "R");
    for (const [viga, x, z] of [["V0", X0, H], ["V1", X1, 2 * H]] as const) {
      const extremo = [...R].filter((n) => Math.abs(m.nudos[n]!.x - x) < 1e-9);
      expect(extremo.length).toBeGreaterThanOrEqual(5);
      const enlaces = m.restricciones!.filter((e) => e.tipo === "enlace-rigido" && e.id.startsWith(`${viga}@`));
      const esclavos = new Set(enlaces.flatMap((e) => e.esclavos));
      for (const n of extremo) {
        expect(m.nudos[n]!.z).toBeCloseTo(z, 12);
        expect(esclavos.has(n)).toBe(true);
      }
      // y su maestro está en el eje de la viga, a su misma altura
      for (const e of enlaces.filter((e) => e.esclavos.some((n) => R.has(n)))) {
        expect(Math.abs(m.nudos[e.maestro]!.x - x)).toBeLessThan(1e-9);
        expect(m.nudos[e.maestro]!.z).toBeCloseTo(z, 12);
      }
    }
    const cs = resuelto(r);
    expect(Math.abs(reaccion(m, cs[1]!) - 240)).toBeLessThan(1e-7);
  });
});

describe("LI2: los pilares que la rampa cruza", () => {
  it("un pilar con la huella en el borde de la rampa, a media altura, se parte en un nudo a su cota", () => {
    const r = compilada({ pilaresLado: true });
    const m = r.modelo;
    for (const id of ["PL1", "PL2"]) {
      const barras = r.mapeo.piezas[id]!.map((i) => ({ b: m.barras![i]!, s: r.mapeo.barras[i]!.s, tramo: r.mapeo.barras[i]!.tramo }));
      // C → P0, y P0 → P1 en dos barras: hasta la rampa (z = 4,5) y desde ella
      expect(barras.map((x) => x.b.id)).toEqual([`${id}:P0`, `${id}:P1`, `${id}:P1/2`]);
      const z = (n: number) => m.nudos[n]!.z;
      expect(barras.map((x) => [z(x.b.nudos[0]), z(x.b.nudos[1])])).toEqual([[0, H], [H, zRampa(6)], [zRampa(6), 2 * H]]);
      expect(barras[1]!.tramo).toBe(barras[2]!.tramo);
      // Las estaciones siguen: la primera barra acaba donde empieza la segunda, y bajo la rampa el pilar es rígido en su espesor
      expect(barras[1]!.s[3]).toBeCloseTo(zRampa(6), 12);
      expect(barras[2]!.s[0]).toBeCloseTo(zRampa(6), 12);
      expect(barras[1]!.s[2]).toBeCloseTo(zRampa(6) - T_LOSA, 12);
      // La huella en la rampa, con su maestro en el nudo intermedio
      const h = m.restricciones!.find((e) => e.id === `${id}@R:huella`)!;
      expect(h.maestro).toBe(barras[1]!.b.nudos[1]);
      expect(h.esclavos.length).toBeGreaterThan(3);
      const R = nudosDe(m, "R");
      for (const n of h.esclavos) expect(R.has(n)).toBe(true);
    }
  });

  it("el pilar recoge carga de la rampa en ese nudo (el axil salta) y la flecha de la rampa baja", () => {
    const [sin, con] = [compilada(), compilada({ pilaresLado: true })];
    const [cs, cc] = [resuelto(sin), resuelto(con)];
    const N = (id: string, extremo: 0 | 1) => cc[1]!.esfuerzosBarras[12 * con.modelo.barras!.findIndex((b) => b.id === id) + 6 * extremo]!;
    // Bajo Q (4 kN/m² en la rampa y 2 en L1), el axil bajo la rampa es mayor en compresión que sobre ella
    const salto = N("PL1:P1/2", 0) - N("PL1:P1", 1);
    expect(salto).toBeGreaterThan(10);
    const uzRampa = (r: Valido, c: ResultadoCaso) => Math.min(...[...nudosDe(r.modelo, "R")].map((n) => c.u[6 * n + 2]!));
    expect(uzRampa(con, cc[1]!)).toBeGreaterThan(0.6 * uzRampa(sin, cs[1]!));
    expect(Math.abs(reaccion(con.modelo, cc[1]!) - 240)).toBeLessThan(1e-7);
  });

  it("un pilar que acaba en la planta de abajo junto a la rampa no la toca", () => {
    const r = compilada({ pilaresLado: true, sinRampa: true });
    expect(r.modelo.restricciones!.some((e) => e.id.includes("@R:"))).toBe(false);
    expect(r.mapeo.piezas.PL1!.length).toBe(1);
  });
});

describe("LI2: la rampa que arranca de un apoyo", () => {
  it("sin losa en la planta de abajo, el apoyo lineal dibujado en ella sobre el arranque sujeta la rampa", () => {
    const r = compilada({ sinLosaAbajo: true });
    const m = r.modelo;
    const R = nudosDe(m, "R");
    const apoyados = (m.apoyos ?? []).filter((a) => R.has(a.nudo));
    expect(apoyados.length).toBeGreaterThanOrEqual(5);
    for (const a of apoyados) {
      expect(Math.abs(m.nudos[a.nudo]!.x - X0)).toBeLessThan(1e-9);
      expect(m.nudos[a.nudo]!.z).toBeCloseTo(H, 12);
    }
    const cs = resuelto(r);
    expect(Math.abs(reaccion(m, cs[1]!) - 240)).toBeLessThan(1e-7);
    // y recoge parte de la carga de la rampa
    expect(apoyados.reduce((s, a) => s + cs[1]!.reacciones[6 * a.nudo + 2]!, 0)).toBeGreaterThan(20);
  });
});

describe("LI2: el apoyo del arranque, de pilar a pilar", () => {
  it("con un pilar en cada extremo sujeta la rampa igual, sin dibujarle un punto en medio", () => {
    const f = rampa({ sinLosaAbajo: true });
    const conPilares = (puntos: ModeloFisico["apoyosLineales"]): ModeloFisico => ({
      ...f,
      pilares: [...(f.pilares ?? []), ...[Y0, Y1].map((y, i) => ({ id: `PA${i}`, x: X0, y, desde: f.plantas.at(-1)!.id, hasta: "P0", seccion: f.pilares![0]!.seccion }))],
      apoyosLineales: puntos,
    });
    const al = f.apoyosLineales![0]!;
    const sujetos = (m: ModeloFisico) => {
      const r = compilar(m, OP);
      expect(r.diagnosticos.filter((d) => d.severidad === "error").map((d) => d.mensaje)).toEqual([]);
      const R = nudosDe(valido(r).modelo, "R");
      return valido(r).modelo.apoyos!.filter((a) => R.has(a.nudo)).length;
    };
    const directo = sujetos(conPilares([al]));
    expect(directo).toBeGreaterThanOrEqual(3);
    expect(directo).toBe(sujetos(conPilares([{ ...al, puntos: [al.puntos[0]!, [X0, (Y0 + Y1) / 2], al.puntos[1]!] }])));
  });
});

describe("LI2: oráculo analítico, la rampa sola entre dos apoyos", () => {
  // Una rampa de 6 × 2 m (el 50 %) de P0 a P1, apoyada en sus dos lados cortos: el de abajo, dibujado en
  // P0, sujeta ux, uy y uz; el de arriba, en P1, sólo uz. Las reacciones son verticales, así que la
  // sección a x del arranque lleva V = R − w·x: M = R·x − w·x²/2, N = −V·sen θ
  const p = 0.5;
  const [a, b, t] = [6, 2, 0.25];
  const q = 5;
  const f: ModeloFisico = {
    plantas: [{ id: "P1", altura: null, diafragma: "ninguno" }, { id: "P0", altura: p * a, diafragma: "ninguno" }],
    materiales: [{ id: "M", tipo: "general", E: 3e7, G: 1.5e7, peso: 20 }],
    secciones: [],
    pilares: [],
    losas: [{ id: "F", planta: "P1", material: "M", espesor: t, contorno: [[0, 0], [a, 0], [a, b], [0, b]], plano: [{ x: a, y: 1 }, { x: 0, y: 1, planta: "P0" }] }],
    apoyosLineales: [
      { id: "bajo", planta: "P0", puntos: [[0, 0], [0, b]], coartados: [true, true, true, false, false, false] },
      { id: "alto", planta: "P1", puntos: [[a, 0], [a, b]], coartados: [false, false, true, false, false, false] },
    ],
    casos: [{ id: "G", pesoPropio: true }, { id: "S", accion: { tipo: "S", psi: "nieve-hasta-1000" } }, { id: "CM" }],
    cargas: [
      { tipo: "superficie", id: "nieve", caso: "S", planta: "P1", losa: "F", q: [0, 0, -q] },
      { tipo: "superficie", id: "solado", caso: "CM", planta: "P1", losa: "F", q: [0, 0, -q] },
    ],
  };
  const cos = 1 / Math.hypot(1, p);
  const sen = p * cos;
  const w = [(20 * t) / cos, q, q / cos];

  it("es una rampa, con sus nudos entre las dos cotas, y las reacciones salen por estática a 1e-9", () => {
    const r = valido(compilar(f, { tamanoMalla: 0.25 }));
    expect(r.hipotesis.some((h) => h.startsWith("Rampas (LI2): F (50 %)"))).toBe(true);
    for (const n of r.modelo.nudos) expect(Math.abs(n.z - p * n.x)).toBeLessThan(1e-12);
    const cs = resuelto(r);
    cs.slice(0, 3).forEach((c, k) => {
      const W = w[k]! * a * b;
      expect(Math.abs(reaccion(r.modelo, c) - W)).toBeLessThan(1e-9 * W);
      const bajo = (r.modelo.apoyos ?? []).filter((x) => r.modelo.nudos[x.nudo]!.x < 1e-9).reduce((s, x) => s + c.reacciones[6 * x.nudo + 2]!, 0);
      expect(Math.abs(bajo - W / 2)).toBeLessThan(1e-6 * W);
      expect(Math.abs(reaccion(r.modelo, c, 0))).toBeLessThan(1e-9 * W);
    });
  });

  it("el momento y el axil de cada sección, los de la viga inclinada (≤ 1,5 % del máximo en M y ≤ 2 % en N lejos de los apoyos, con h = 0,25)", () => {
    const r = valido(compilar(f, { tamanoMalla: 0.25 }));
    const cs = resuelto(r);
    cs.slice(0, 3).forEach((c, k) => {
      const [Mmax, Nmax] = [(w[k]! * a * a) / 8, (w[k]! * a * sen) / 2];
      let [peorM, peorN, mediaN] = [0, 0, 0];
      r.modelo.laminas!.forEach((l, i) => {
        const x = l.nudos.reduce((s, v) => s + r.modelo.nudos[v]!.x, 0) / 4;
        const M = (w[k]! * x * (a - x)) / 2;
        const V = w[k]! * (a / 2 - x);
        peorM = Math.max(peorM, Math.abs(Math.abs(c.esfuerzosLaminas[8 * i + 3]!) - M) / Mmax, Math.abs(c.esfuerzosLaminas[8 * i + 4]!) / Mmax);
        const eN = Math.abs(c.esfuerzosLaminas[8 * i]! - -V * sen) / Nmax;
        mediaN += eN / r.modelo.laminas!.length;
        if (x > 0.5 && x < a - 0.5) peorN = Math.max(peorN, eN);
      });
      // La capa de la rampa, con sus dos costuras sembradas, va por la triangulación (no por la rejilla
      // del faldón de LI1): el valor del centroide, a 1,5 % en M. El axil, a 2 % a más de 0,5 m de los
      // apoyos y a 1 % de media: junto a ellos, la reacción vertical en cada nudo de una membrana
      // inclinada da picos locales (hasta el 14 % en una lámina)
      expect(peorM).toBeLessThan(0.015);
      expect(peorN).toBeLessThan(0.02);
      expect(mediaN).toBeLessThan(0.01);
    });
  });
});

describe("LI2: las consultas de un pilar partido", () => {
  it("su tramo va de la base de la primera barra a la cabeza de la última, y dice que está partido", () => {
    const f = rampa({ pilaresLado: true });
    const r = valido(compilar(f, OP));
    const q = new Consultas(f, r, resuelto(r), OP);
    const p = q.pilar("PL1");
    if (!p.valido) throw new Error(p.diagnosticos.map((d) => d.mensaje).join("\n"));
    expect(p.valor.map((t) => [t.planta, t.partido ?? false])).toEqual([["P0", false], ["P1", true]]);
    const t = p.valor[1]!;
    expect(t.base.s).toBeGreaterThanOrEqual(H);
    expect(t.cabeza.s).toBeGreaterThan(zRampa(6));
    expect(t.cabeza.s).toBeLessThanOrEqual(2 * H);
    // El pilar de esquina no lo está
    const e = q.pilar("E1");
    expect(e.valido && e.valor.every((x) => !x.partido)).toBe(true);
  });

  it("LI8: se comprueba trozo a trozo, bajo la rampa y sobre ella, cada uno con su longitud", () => {
    // Con sus acciones (para las combinaciones de ELU) y sin el caso horizontal
    const base = rampa({ pilaresLado: true });
    const f: ModeloFisico = { ...base, casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }, base.casos![1]!], cargas: base.cargas!.filter((c) => c.caso !== "Vx") };
    const r = valido(compilar(f, OP));
    const q = new Consultas(f, r, resuelto(r), OP);
    const d = demandasPilar(q, "PL1");
    if (!d.valido) throw new Error(d.diagnosticos.map((x) => x.mensaje).join("; "));
    const c = comprobarPilar(d.valor, () => ({ recubrimiento: 30, fyk: 500, cercos: { diametro: 8, separacion: 150 }, esquinas: 16, caraB: { n: 2, diametro: 12 }, caraH: { n: 2, diametro: 12 } }));
    const [abajo, arriba] = c.tramos;
    expect(abajo!.pendientes).toEqual([]);
    expect(arriba!.pendientes).toEqual([]);
    // Los dos trozos: de P0 a la rampa y de la rampa a P1, con sus longitudes libres
    const t = d.valor.tramos[1]!;
    expect(t.trozos!.length).toBe(2);
    expect(t.trozos![0]!.longitud + t.trozos![1]!.longitud).toBeCloseTo(H, 12);
    expect(t.trozos![0]!.longitud).toBeCloseTo(zRampa(6) - H, 9);
    for (const x of t.trozos!) expect(x.longitudLibre).toBeLessThanOrEqual(x.longitud);
    // El tramo da, de cada fila, la peor de sus trozos (con el trozo que la da)
    const armado = { recubrimiento: 30, fyk: 500, cercos: { diametro: 8, separacion: 150 }, esquinas: 16, caraB: { n: 2, diametro: 12 }, caraH: { n: 2, diametro: 12 } };
    const sueltos = t.trozos!.map((x) => comprobarTramo(x, armado));
    expect(arriba!.aprovechamiento).toBe(Math.max(...sueltos.map((x) => x.aprovechamiento)));
    expect(arriba!.cumple).toBe(sueltos.every((x) => x.cumple));
    for (const f of arriba!.filas) expect(f.aprovechamiento).toBe(sueltos[f.trozo! - 1]!.filas.find((x) => x.id === f.id)!.aprovechamiento);
    expect(new Set(arriba!.filas.map((f) => f.trozo)).size).toBeGreaterThanOrEqual(1);
  });
});
