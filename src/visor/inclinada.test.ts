/**
 * Las losas inclinadas en el dibujo (fase LI, LI4; `docs/fem3d/losas-inclinadas.md` §11):
 * - el sólido pone la cara superior de cada losa inclinada en su plano, con su canto en perpendicular
 *   (el volumen, el de su superficie real por su canto), y las cabezas de pilares, las vigas y la cabeza
 *   de los muros, donde las deja la losa: en las cotas de los nudos del modelo analítico;
 * - el alámbrico y el alzado, en las mismas cotas;
 * - las cargas dibujadas, sobre el plano;
 * - la rampa, de su planta a la de debajo, sin tapar nada de su planta;
 * - una barra (fase BN) con un extremo en la losa inclinada, por su longitud real: sus cargas dibujadas, lo
 *   que baja a los pilares y la lista de piezas;
 * - sin `plano`, las piezas de antes, idénticas.
 */
import { describe, expect, it } from "vitest";
import { compilar } from "../compilador/compilar.ts";
import { cotasPlantas } from "../compilador/cotas.ts";
import type { ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { cotaPlano, inclinacionFisico } from "../compilador/inclinacion.ts";
import { VERSION_ESQUEMA } from "../agente/proyecto.ts";
import { cotaRegion, geometriaCargas } from "../agente/render/cargas.ts";
import { bajadaTributaria } from "../agente/tributaria.ts";
import { vistaAlzado } from "../agente/render/alzado.ts";
import { etiquetaLosa } from "../agente/render/modelo.ts";
import { cubierta, L, e } from "../pruebas/cubiertas.ts";
import { rampa } from "../pruebas/rampas.ts";
import { alambrico } from "./alambrico.ts";
import { piezasPlanta } from "./datos.ts";
import { Sesion } from "./sesion.ts";
import { piezasSolido, volumen } from "./solido.ts";

const p = 0.3;
const cos = 1 / Math.sqrt(1 + p * p);
const zs = (caras: { p: readonly (readonly number[])[] }[]) => {
  const z = caras.flatMap((c) => c.p.map((q) => q[2]!));
  return [Math.min(...z), Math.max(...z)];
};

describe("las losas inclinadas en el dibujo (LI4)", () => {
  const f = cubierta({ p });
  const cota = cotasPlantas(f.plantas)[0]!; // N1, a 3 m
  const inc = inclinacionFisico(f);

  it("los planos del modelo físico son los del compilador", () => {
    expect(inc.hay).toBe(true);
    expect(inc.plano("A")!.pendiente).toBeCloseTo(p, 12);
    expect(inc.plano("B")!.pendiente).toBeCloseTo(p, 12);
    expect(inc.esRampa("A")).toBe(false);
    expect(inc.subida(0, L, 3)).toBeCloseTo(p * L, 12);
    expect(inc.subida(0, 0, 3)).toBeCloseTo(0, 12);
    // los nudos del modelo analítico están donde dice el plano
    const c = compilar(f);
    if (!c.valido) throw new Error(JSON.stringify(c.diagnosticos));
    let n = 0;
    for (const nd of c.modelo.nudos) {
      if (Math.abs(nd.z - cota) < 1e-9 && inc.subida(0, nd.x, nd.y) === 0) continue;
      if (nd.z < cota - 1e-6) continue;
      expect(nd.z - cota).toBeCloseTo(inc.subida(0, nd.x, nd.y), 8);
      n++;
    }
    expect(n).toBeGreaterThan(100);
    // sin plano, nada
    expect(inclinacionFisico(cubierta()).hay).toBe(false);
  });

  it("el sólido: la losa en su plano, con el volumen de su superficie real por su canto", () => {
    const con = piezasSolido(f).piezas;
    const sin = piezasSolido(cubierta()).piezas;
    const A = con.find((x) => x.id === "A")!;
    // cada vértice de la cara de arriba, en el plano; los de abajo, e/cos por debajo
    const pl = inc.plano("A")!;
    for (const c of A.caras)
      for (const q of c.p) {
        const d = cotaPlano(pl, q[0], q[1]) - q[2];
        expect(Math.min(Math.abs(d), Math.abs(d - 0.25 / cos))).toBeLessThan(1e-9);
      }
    expect(volumen(A.caras)).toBeCloseTo(volumen(sin.find((x) => x.id === "A")!.caras) / cos, 8);
    expect(volumen(A.caras)).toBeCloseTo(((L + e) * (2 * L + 2 * e) * 0.25) / cos, 8);
    // el pilar de la cumbrera (P2, en x = 6) y el del alero (su esquina alta, a x = 0,15), hasta la cara de
    // abajo de los faldones
    const cab = (id: string) => zs(con.find((x) => x.id === id)!.caras)[1]!;
    expect(cab("P2")).toBeCloseTo(cota + p * L - 0.25 / cos, 9);
    expect(cab("P1")).toBeCloseTo(cota + p * 0.15 - 0.25 / cos, 9);
    expect(zs(con.find((x) => x.id === "P2")!.caras)[0]).toBeCloseTo(0, 9);
    // sin plano, lo de antes
    expect(JSON.stringify(piezasSolido(cubierta()).piezas)).toBe(JSON.stringify(sin));
  });

  it("el sólido con vigas y muro: cada una, donde la deja la losa", () => {
    const g = cubierta({ p, vigas: true, muro: true });
    const ps = piezasSolido(g).piezas;
    const de = (id: string) => ps.find((x) => x.id === id)!;
    // la viga de cumbrera (VY1, x = 6), a dos aguas con los faldones, hasta la cumbrera; la del alero, en la cota
    expect(zs(de("VY1").caras)[1]).toBeCloseTo(cota + p * L, 6);
    expect(zs(de("VY0").caras)[1]).toBeCloseTo(cota + p * 0.15, 6);
    // una viga según la pendiente (VX0) va del alero a la cumbrera y vuelve
    const [lo, hi] = zs(de("VX0").caras);
    expect(hi).toBeCloseTo(cota + p * L, 6);
    expect(lo).toBeLessThan(cota - 0.4);
    expect(lo).toBeGreaterThan(cota - 0.6);
    // el muro: su cabeza sigue a la losa hasta la cara de la viga de cumbrera, y bajo ella llega a su cara de abajo
    const M = zs(de("M").caras);
    expect(M[0]).toBeCloseTo(0, 9);
    expect(M[1]).toBeCloseTo(cota + p * (L - 0.15) - 0.25 / cos, 9);
    const enViga = de("M").caras.flatMap((c) => c.p).filter((q) => Math.abs(q[0] - L) < 0.1 && q[2] > cota);
    expect(enViga.length).toBeGreaterThan(0);
    for (const q of enViga) expect(q[2]).toBeCloseTo(cota + p * L - 0.5, 9);
  });

  it("el alámbrico: el contorno de la losa en su plano y los pilares hasta él", () => {
    const a = alambrico(f);
    const z = (id: string) => {
      const k = a.objetos.findIndex((o) => o.id === id);
      const r: number[] = [];
      for (let i = 0; i < a.objeto.length; i++) if (a.objeto[i] === k) for (const j of [2, 5]) r.push(a.segmentos[6 * i + j]! + a.origen[2]);
      return [Math.min(...r), Math.max(...r)];
    };
    expect(z("A")[0]).toBeCloseTo(cota - p * e, 4);
    expect(z("A")[1]).toBeCloseTo(cota + p * L, 4);
    expect(z("P2")[1]).toBeCloseTo(cota + p * L, 4);
    expect(z("P1")[1]).toBeCloseTo(cota, 4);
  });

  it("el alzado: la losa cortada por su plano, con su pendiente rotulada, y los pilares hasta ella", () => {
    const esc = vistaAlzado(cubierta({ p, vigas: true }), { desde: [-1, 0], hasta: [14, 0] }, { huella: "x" });
    const pol = (id: string) => esc.primitivas.filter((x) => x.tipo === "poligono" && "objeto" in x && x.objeto === id).flatMap((x) => (x as { anillos: Vec2[][] }).anillos.flat());
    const A = pol("A");
    expect(Math.max(...A.map((q) => q[1]))).toBeCloseTo(cota + p * L, 9);
    expect(Math.min(...A.map((q) => q[1]))).toBeCloseTo(cota - p * e - 0.25 / cos, 9);
    expect(esc.primitivas.some((x) => x.tipo === "texto" && (x as { texto: string }).texto === "A 30 %")).toBe(true);
    expect(Math.max(...pol("P2").map((q) => q[1]))).toBeCloseTo(cota + p * L, 9);
    expect(Math.max(...pol("P1").map((q) => q[1]))).toBeCloseTo(cota, 9);
    // la viga del pórtico (VX0), quebrada en la cumbrera
    const V = pol("VX0");
    expect(Math.max(...V.map((q) => q[1]))).toBeCloseTo(cota + p * L, 9);
    expect(V.length).toBe(6);
    // en planta, el rótulo
    expect(etiquetaLosa(f.losas![0]!)).toBe("A · maciza 25 · 30 %");
    expect(etiquetaLosa(cubierta().losas![0]!)).toBe("A · maciza 25");
  });

  it("las cargas dibujadas, sobre el plano", () => {
    const g = new Map(geometriaCargas(f, "CM").cargas.map((c) => [c.carga.id, c]));
    const r = g.get("cm-A")!.regiones[0]!;
    expect(cotaRegion(r, L, 3)).toBeCloseTo(cota + p * L, 12);
    expect(cotaRegion(r, 0, 3)).toBeCloseTo(cota, 12);
    const vx = geometriaCargas(f, "Vx").cargas[0]!;
    expect(vx.puntos[0]!.p[2]).toBeCloseTo(cota + p * L, 12);
    // sin plano, la región no lleva plano
    expect(geometriaCargas(cubierta(), "CM").cargas[0]!.regiones[0]!.plano).toBeUndefined();
  });

  it("la rampa: de su planta a la de debajo, y no tapa nada de su planta", () => {
    const r = rampa({ pilaresLado: true });
    const cotas = cotasPlantas(r.plantas);
    const i = inclinacionFisico(r);
    const id = r.losas!.find((l) => l.plano)!.id;
    expect(i.esRampa(id)).toBe(true);
    const ps = piezasSolido(r).piezas;
    const R = ps.find((x) => x.id === id)!;
    const [lo, hi] = zs(R.caras);
    expect(hi).toBeCloseTo(cotas[0]!, 6);
    expect(lo).toBeLessThan(cotas[1]! + 1e-6);
    // un pilar que la cruza llega entero a su planta (menos la losa de su cabeza, si la hay)
    const sinRampa = piezasSolido(rampa({ pilaresLado: true, sinRampa: true })).piezas;
    const e1 = (x: typeof ps) => zs(x.filter((q) => q.id === "E1" && q.planta === 0)[0]!.caras);
    expect(e1(ps)).toEqual(e1(sinRampa));
  });
});

describe("una barra con un extremo en una losa inclinada, por su longitud real", () => {
  // La losa de N1 sube 0,20 m por metro en x: la barra vertical en x = 3 arranca a 3,60 m y mide 2,40 m,
  // y la oblicua va de ahí a (5; 3) en N2
  const wA = 53.8e-4 * 78.5;
  const modelo = (fin: [number, number] | null): ModeloFisico => ({
    plantas: [{ id: "N2", altura: null }, { id: "N1", altura: 3 }, { id: "N0", altura: 3 }],
    materiales: [{ id: "H", tipo: "hormigon", fck: 25 }, { id: "S", tipo: "acero", peso: 78.5 }],
    secciones: [
      { id: "p", material: "H", forma: "rectangular", b: 0.4, h: 0.4 },
      { id: "IPE300", material: "S", forma: "I", perfil: { A: 53.8, Iy: 8356, Iz: 603.8, It: 20.1, h: 300, b: 150, tf: 10.7, tw: 7.1 } },
    ],
    pilares: [[0, 0], [6, 0], [6, 4], [0, 4]].map(([x, y], i) => ({ id: `P${i}`, x: x!, y: y!, desde: "N0", hasta: "N2", seccion: "p" })),
    losas: [
      { id: "F", planta: "N1", material: "H", espesor: 0.25, contorno: [[0, 0], [6, 0], [6, 4], [0, 4]], plano: [{ x: 0, y: 0 }, { x: 6, y: 0, dz: 1.2 }] },
      { id: "T", planta: "N2", material: "H", espesor: 0.25, contorno: [[0, 0], [6, 0], [6, 4], [0, 4]] },
    ],
    ...(fin ? { barras: [{ id: "B", inicio: { planta: "N1", x: 3, y: 2 }, fin: { planta: "N2", x: fin[0], y: fin[1] }, seccion: "IPE300" }] } : {}),
    casos: [{ id: "G", pesoPropio: true }, { id: "Q" }],
    cargas: fin
      ? [
          { tipo: "barra", id: "parcial", caso: "Q", barra: "B", ejes: "global", q: [0, 0, -5], desde: 1, hasta: 2 },
          { tipo: "barra", id: "entera", caso: "Q", barra: "B", ejes: "local", q: [3, 0, 0] },
        ]
      : [],
  });

  for (const [que, fin] of [["vertical", [3, 2]], ["oblicua", [5, 3]]] as [string, [number, number]][]) {
    const [A, B] = [[3, 2, 3.6], [fin[0], fin[1], 6]];
    const Lr = Math.hypot(...A.map((v, i) => B[i]! - v));
    const u = A.map((v, i) => (B[i]! - v) / Lr);

    it(`las cargas de una barra ${que} se dibujan sobre ella, en sus estaciones y sus ejes`, () => {
      const g = new Map(geometriaCargas(modelo(fin), "Q").cargas.map((c) => [c.carga.id, c.lineas[0]!]));
      const cerca = (a: readonly number[], b: readonly number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 12));
      cerca(g.get("parcial")!.a, A.map((v, i) => v + u[i]!));
      cerca(g.get("parcial")!.b, A.map((v, i) => v + 2 * u[i]!));
      cerca(g.get("entera")!.a, A);
      cerca(g.get("entera")!.b, B);
      cerca(g.get("entera")!.qa, u.map((v) => 3 * v));
    });

    it(`el peso y las cargas de una barra ${que} bajan enteros a los pilares`, () => {
      const baja = (f: ModeloFisico, caso: string) => bajadaTributaria(f, new Set([caso])).filter((t) => t.planta === "N1").reduce((s, t) => s + t.bajada, 0);
      expect(baja(modelo(fin), "G") - baja(modelo(null), "G")).toBeCloseTo(wA * Lr, 9);
      // 5 kN/m en un metro, menos los 3 kN/m a lo largo de la barra hacia arriba
      expect(baja(modelo(fin), "Q")).toBeCloseTo(5 - 3 * Lr * u[2]!, 9);
    });

    it(`la lista de piezas da la longitud de una barra ${que}`, () => {
      const a = Sesion.abrir(JSON.stringify({ esquema: VERSION_ESQUEMA, modelo: modelo(fin) }), "motor", { diferir: true });
      if (!a.valido) throw new Error(JSON.stringify(a));
      for (const planta of ["N1", "N2"]) expect(piezasPlanta(a.sesion, planta).find((x) => x.id === "B")!.longitud).toBeCloseTo(Lr, 12);
    });
  }
});
