/**
 * Las losas inclinadas en el dibujo (fase LI, LI4; `docs/fem3d/losas-inclinadas.md` §11):
 * - el sólido pone la cara superior de cada losa inclinada en su plano, con su canto en perpendicular
 *   (el volumen, el de su superficie real por su canto), y las cabezas de pilares, las vigas y la cabeza
 *   de los muros, donde las deja la losa: en las cotas de los nudos del modelo analítico;
 * - el alámbrico y el alzado, en las mismas cotas;
 * - las cargas dibujadas, sobre el plano;
 * - la rampa, de su planta a la de debajo, sin tapar nada de su planta;
 * - sin `plano`, las piezas de antes, idénticas.
 */
import { describe, expect, it } from "vitest";
import { compilar } from "../compilador/compilar.ts";
import { cotasPlantas } from "../compilador/cotas.ts";
import type { Vec2 } from "../compilador/fisico.ts";
import { cotaPlano, inclinacionFisico } from "../compilador/inclinacion.ts";
import { cotaRegion, geometriaCargas } from "../agente/render/cargas.ts";
import { vistaAlzado } from "../agente/render/alzado.ts";
import { etiquetaLosa } from "../agente/render/modelo.ts";
import { cubierta, L, e } from "../pruebas/cubiertas.ts";
import { rampa } from "../pruebas/rampas.ts";
import { alambrico } from "./alambrico.ts";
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
    // el pilar de la cumbrera (P2, en x = 6) sube 1,80 m (plano bajo la cumbrera); el del alero, con la
    // cara de arriba bajo el faldón (§15: su esquina alta, a x = 0,15)
    const cab = (id: string) => zs(con.find((x) => x.id === id)!.caras)[1]!;
    expect(cab("P2")).toBeCloseTo(cota + p * L - 0.25, 9);
    expect(cab("P1")).toBeCloseTo(cota + p * 0.15 - 0.25 / cos, 9);
    expect(zs(con.find((x) => x.id === "P2")!.caras)[0]).toBeCloseTo(0, 9);
    // sin plano, lo de antes
    expect(JSON.stringify(piezasSolido(cubierta()).piezas)).toBe(JSON.stringify(sin));
  });

  it("el sólido con vigas y muro: cada una, donde la deja la losa", () => {
    const g = cubierta({ p, vigas: true, muro: true });
    const ps = piezasSolido(g).piezas;
    const de = (id: string) => ps.find((x) => x.id === id)!;
    // la viga de cumbrera (VY1, x = 6), arriba con los dos faldones (sus caras, a 15 cm del eje, 4,5 cm
    // por debajo de la cumbrera); la del alero, en la cota
    expect(zs(de("VY1").caras)[1]).toBeCloseTo(cota + p * (L - 0.15), 6);
    expect(zs(de("VY0").caras)[1]).toBeCloseTo(cota + p * 0.15, 6);
    // una viga según la pendiente (VX0) va del alero a la cumbrera y vuelve
    const [lo, hi] = zs(de("VX0").caras);
    expect(hi).toBeCloseTo(cota + p * L, 6);
    expect(lo).toBeLessThan(cota - 0.4);
    expect(lo).toBeGreaterThan(cota - 0.6);
    // el muro: su cabeza sigue a la losa
    const M = zs(de("M").caras);
    expect(M[0]).toBeCloseTo(0, 9);
    expect(M[1]).toBeGreaterThan(cota + p * L - 0.3);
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
