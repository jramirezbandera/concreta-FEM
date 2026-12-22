/** D1: los cercos de borde y las horquillas de los muros en la planta, el alzado y el 3D: donde los pone el despiece. */
import { describe, expect, it } from "vitest";
import type { Primitiva } from "../agente/render/escena.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import type { ArmadoMuro } from "../comprobaciones/armadoMuros.ts";
import { cercosDeBorde } from "../comprobaciones/despieceMuros.ts";
import { alzadoArmadoMuro, armadoMuroDibujado, armadoMuros3D, plantaArmadoMuro, sinUsarMuros } from "./armadoMuros.ts";
import type { FichaComprobacion } from "./comprobaciones.ts";
import { CLASE_CERCO, CLASE_FALTA, CLASE_HORQUILLA } from "./diagramas3d.ts";

// Un muro en L (6 m según X y 4 según Y), de tres plantas de 3 m, con una puerta en la baja
const f = {
  plantas: [{ id: "N3", altura: null }, { id: "N2", altura: 3 }, { id: "N1", altura: 3 }, { id: "N0", altura: 3 }],
  materiales: [{ id: "HA-30", tipo: "hormigon", fck: 30 }],
  muros: [{ id: "M", desde: "N0", hasta: "N3", espesor: 0.3, material: "HA-30", puntos: [[0, 0], [6, 0], [6, 4]], huecos: [{ desde: 2.5, hasta: 3.5, z0: 0, z1: 2.1 }] }],
} as unknown as ModeloFisico;
const parrilla = { izquierda: { diametro: 12, separacion: 200 }, derecha: { diametro: 12, separacion: 200 } };
const ficha = (a: Partial<ArmadoMuro>, pantalla?: { automatica: boolean; motivo: string }) => ({ pieza: "M", clave: "M", recubrimiento: 30, armado: { tipo: "muros", armado: { vertical: parrilla, horizontal: parrilla, ...a }, ...(pantalla ? { pantalla } : {}) } }) as unknown as FichaComprobacion;
const cercosBorde = { diametro: 8, separacion: 100 };
const horquillas = { diametro: 8, porM2: 4 };
const estilo = (p: Primitiva) => ("estilo" in p ? p.estilo : undefined);

describe("D1: los cercos de borde y las horquillas en las vistas", () => {
  it("sin nada que dibujar, null; una pantalla sin cercos, sus bandas vacías; con «no» en el muro, nada", () => {
    expect(armadoMuroDibujado(f, ficha({}))).toBeNull();
    const auto = { automatica: true, motivo: "" };
    const x = armadoMuroDibujado(f, ficha({}, auto))!;
    expect(x.cercos).toBeNull();
    expect(x.bordes.length).toBe(6);
    expect(armadoMuroDibujado(f, ficha({ pantalla: false }, auto))).toBeNull();
    const u = sinUsarMuros();
    const P = plantaArmadoMuro(x, "N1", u).primitivas;
    expect(P.length).toBe(6);
    expect(P.every((p) => estilo(p) === "armado-borde-falta")).toBe(true);
    expect(u).toMatchObject({ faltan: true, cercos: false });
    // La que empieza en el quiebro va recta, en su lado (salía torcida, con la dirección del anterior)
    const q = P[4]!;
    if (q.tipo !== "linea") throw new Error("no es una línea");
    expect(q.puntos.map((v) => v.map((c) => +c.toFixed(9)))).toEqual([[6.15, 0], [6.15, 0.8], [5.85, 0.8], [5.85, 0], [6.15, 0]]);
  });

  it("la planta: el cerco de cada borde que alcanza el tramo, en su sitio, y las horquillas sin las de la puerta", () => {
    const x = armadoMuroDibujado(f, ficha({ cercosBorde, horquillas }))!;
    const altos = x.bordes.map((b) => b.alto);
    // La puerta parte el lado de 6 m en dos pantallas de 2,5; el de 4 llega a 4 m
    expect(altos).toEqual([2.5, 2.5, 2.5, 2.5, 4, 4]);
    const cercos = (p: string) => plantaArmadoMuro(x, p, sinUsarMuros()).primitivas.filter((q) => estilo(q) === "armado-borde");
    expect([cercos("N0").length, cercos("N1").length, cercos("N2").length, cercos("N3").length]).toEqual([6, 6, 2, 0]);
    const c = cercos("N0")[0]!;
    if (c.tipo !== "linea") throw new Error("no es una línea");
    // h/5 = 0,5 m menos un recubrimiento por punta; de cara a cara, 0,30 − 2 · 0,03
    expect(Math.max(...c.puntos.map((q) => q[0]))).toBeCloseTo(0.47, 9);
    expect(Math.min(...c.puntos.map((q) => q[0]))).toBeCloseTo(0.03, 9);
    expect(Math.max(...c.puntos.map((q) => q[1]))).toBeCloseTo(0.12, 9);
    // El del segundo lado, según Y
    const d = cercos("N2")[0]!;
    if (d.tipo !== "linea") throw new Error("no es una línea");
    expect([Math.min(...d.puntos.map((q) => q[1])), Math.max(...d.puntos.map((q) => q[1]))].map((v) => +v.toFixed(9))).toEqual([0.03, 0.77]);
    const hq = (p: string) => plantaArmadoMuro(x, p, sinUsarMuros()).primitivas.filter((q) => estilo(q) === "armado-horquilla").length;
    // Cada 0,5 m en 10 m; la puerta quita dos en la baja
    expect([hq("N0"), hq("N1"), hq("N2")]).toEqual([18, 18, 20]);
  });

  it("el alzado: a lo largo, los cercos del despiece y las horquillas; cortado, los del borde que corta", () => {
    const x = armadoMuroDibujado(f, ficha({ cercosBorde, horquillas }))!;
    const filas = cercosDeBorde(x.g, 100).bordes.map((b) => b.filas.length);
    const lado = alzadoArmadoMuro(x, { s0: 0, s1: 6, u: (s) => 10 - s }, -3, sinUsarMuros());
    const cercos = lado.filter((p) => estilo(p) === "armado-borde");
    expect(cercos.length).toBe(4 + filas.slice(0, 4).reduce((a, b) => a + b, 0));
    expect(lado.filter((p) => p.tipo === "marca").length).toBe(12 * 18 - 2 * 4);
    const zs = cercos.flatMap((p) => (p.tipo === "linea" ? p.puntos.map((q) => q[1]) : []));
    expect([Math.min(...zs), Math.max(...zs)]).toEqual([-3, -0.5]);
    // Un plano que cruza el muro a 0,2 m de su extremo lo corta por el borde; a 1,2 m, no
    const corte = (s: number) => alzadoArmadoMuro(x, { s, u0: -0.15, u1: 0.15 }, 0, sinUsarMuros()).filter((p) => estilo(p) === "armado-borde").length;
    expect([corte(0.2), corte(1.2)]).toEqual([filas[0], 0]);
  });

  it("el 3D: cada cerco cerrado y cada horquilla, por fuera de las caras; con muchas, menos y se dice", () => {
    const x = armadoMuroDibujado(f, ficha({ cercosBorde, horquillas }))!;
    const d = armadoMuros3D([{ x, zBase: 1 }], [0, 0, 0], sinUsarMuros(), ["N3", "N2", "N1", "N0"])!;
    const n = (c: number) => [...d.claseLinea!].filter((k) => k === c).length;
    expect(n(CLASE_CERCO)).toBe(4 * x.bordes.reduce((a, b) => a + b.filas.length, 0));
    expect(n(CLASE_HORQUILLA)).toBe(3 * (20 * 18 - 2 * 4));
    expect(n(CLASE_FALTA)).toBe(0);
    expect(d.lineas.length).toBe(6 * d.claseLinea!.length);
    // Las del primer lado pasan 5 mm de su cara (y = ±0,155) y arrancan en la base
    expect(Math.min(...d.lineas.filter((_, i) => i % 3 === 1))).toBeCloseTo(-0.155, 6);
    expect(Math.min(...d.lineas.filter((_, i) => i % 3 === 2))).toBe(1);
    // Cada línea, con su muro y la planta de su tramo (la de la cabeza): los cercos llegan a 4 m, a N2
    const de = d.deMuros!;
    expect(new Set([...de.planta].filter((_, i) => d.claseLinea![i] === CLASE_CERCO))).toEqual(new Set([2, 1]));
    expect([...de.muro].every((k) => de.ids[k] === "M")).toBe(true);
    const u = sinUsarMuros();
    const muchas = armadoMuroDibujado(f, ficha({ horquillas: { diametro: 8, porM2: 50 } }))!;
    const m = armadoMuros3D([{ x: muchas, zBase: 0 }], [0, 0, 0], u, ["N3", "N2", "N1", "N0"])!;
    expect(m.claseLinea!.length / 3).toBeLessThanOrEqual(1500);
    expect(u.abiertas).toBe(true);
  });
});
