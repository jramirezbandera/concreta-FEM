/**
 * El dibujo de los forjados de chapa colaborante (UN4): en el 3D, la losa con su cara de abajo grecada; en
 * planta, una recta por nervio y la flecha de su dirección.
 */
import { describe, expect, it } from "vitest";
import type { ModeloFisico, PanoUnidireccional, Vec2 } from "../compilador/fisico.ts";
import { fondoModelo, PlantaFisica } from "../agente/render/modelo.ts";
import { fichaDeChapa } from "../secciones/chapas.ts";
import { normalCara, piezasSolido, solido, volumen } from "./solido.ts";

const FICHA = fichaDeChapa({ perfil: "MT-60", espesor: 1 })!;
const PASO = FICHA.paso / 1000;
const CANTO = 0.12;

function modelo(contorno: Vec2[], direccion: number, huecos?: Vec2[][]): ModeloFisico {
  const pano: PanoUnidireccional = { id: "F1", planta: "N1", contorno, direccion, intereje: 1, chapa: { perfil: "MT-60", espesor: 1, canto: CANTO, material: "HA-25" }, ...(huecos ? { huecos } : {}) };
  return { plantas: [{ id: "N1", altura: 3 }, { id: "CIM", altura: 3 }], materiales: [{ id: "HA-25", tipo: "hormigon", fck: 25 }], secciones: [], pilares: [], casos: [{ id: "G" }], panos: [pano] } as unknown as ModeloFisico;
}
/** Un rectángulo de 20 pasos (4,10 m) por 5 m, con los nervios a lo largo de los 5 m, girado. */
const girado = (g: number): Vec2[] => {
  const [c, s] = [Math.cos((g * Math.PI) / 180), Math.sin((g * Math.PI) / 180)];
  return ([[0, 0], [5, 0], [5, 20 * PASO], [0, 20 * PASO]] as Vec2[]).map(([x, y]) => [2 + x * c - y * s, 1 + x * s + y * c]);
};

describe("la chapa colaborante en el 3D", () => {
  for (const g of [0, 30, 90])
    it(`con los nervios a ${g}°: cerrada, con el hormigón de la ficha y las aristas según los nervios`, () => {
      const f = modelo(girado(g), g);
      const { caras } = piezasSolido(f).piezas.find((p) => p.id === "F1")!;
      const v = volumen(caras);
      // La ficha da el hueco medio de la chapa: con un número entero de pasos, exacto
      expect(v).toBeCloseTo(5 * 20 * PASO * (CANTO - FICHA.hueco / 1000), 8);
      expect(volumen(caras, [50, -30, 12])).toBeCloseTo(v, 8);
      // La chapa es todo lo que mira hacia abajo, y nada más
      for (const c of caras) expect(!!c.chapa).toBe(normalCara(c.p)![2] < -1e-6);
      const zs = caras.filter((c) => c.chapa).flatMap((c) => c.p.map((q) => q[2]));
      expect(Math.min(...zs)).toBeCloseTo(3 - CANTO, 9);
      expect(Math.max(...zs)).toBeCloseTo(3 - CANTO + FICHA.alto / 1000, 9);
      // Cuatro aristas por nervio, de lado a lado, en su dirección
      const s = solido(f, [0, 0, 0]);
      let largas = 0;
      for (let i = 0; i < s.objetoArista.length; i++) {
        const [dx, dy] = [s.aristas[6 * i + 3]! - s.aristas[6 * i]!, s.aristas[6 * i + 4]! - s.aristas[6 * i + 1]!];
        const l = Math.hypot(dx, dy);
        if (Math.abs(l - 5) < 1e-4 && Math.abs(dx * Math.sin((g * Math.PI) / 180) - dy * Math.cos((g * Math.PI) / 180)) < 1e-4) largas++;
      }
      expect(largas).toBe(4 * 20 + 4);
      expect([...s.caseton].some((x) => x === 2)).toBe(true);
    });

  it("en una planta oblicua y con un hueco sigue cerrada, y sin detalle es la placa", () => {
    const f = modelo([[0, 0], [7, 0.8], [6, 5.3], [-0.7, 4]], 17, [[[2, 1.5], [4, 1.5], [4, 3], [2, 3]]]);
    const de = (o?: { casetones: false }) => piezasSolido(f, null, o).piezas.find((p) => p.id === "F1")!.caras;
    const [v, placa] = [volumen(de()), volumen(de({ casetones: false }))];
    expect(volumen(de(), [40, 25, -9])).toBeCloseTo(v, 8);
    const area = placa / CANTO;
    expect(v / area).toBeGreaterThan(CANTO - FICHA.hueco / 1000 - 0.002);
    expect(v / area).toBeLessThan(CANTO - FICHA.hueco / 1000 + 0.002);
    expect(de({ casetones: false }).some((c) => c.chapa)).toBe(false);
  });
});

describe("la chapa colaborante en planta", () => {
  const f = modelo(girado(90), 90);
  const { primitivas, leyenda } = fondoModelo(new PlantaFisica(f, "N1"), { atenuado: false });
  const lineas = (e: string) => primitivas.flatMap((p) => (p.tipo === "linea" && p.estilo === e ? [p.puntos as Vec2[]] : []));

  it("una recta por nervio, en su dirección y a su paso", () => {
    const n = lineas("chapa-nervio");
    expect(n).toHaveLength(20);
    for (const [a, b] of n) expect(Math.abs(a![0] - b![0])).toBeLessThan(1e-9);
    const xs = n.map((l) => l[0]![0]).sort((a, b) => a - b);
    expect(xs[0]! - (2 - 20 * PASO)).toBeCloseTo(PASO / 2, 9);
    for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeCloseTo(PASO, 9);
    expect(leyenda.some((x) => x.estilo === "chapa-nervio")).toBe(true);
  });

  it("una sola flecha doble, en la dirección de los nervios", () => {
    // El trazo y sus dos puntas (una losa lleva el doble: va en cruz)
    const t = lineas("forjado-direccion");
    expect(t).toHaveLength(3);
    const eje = t.find((x) => x.length === 2)!;
    expect(Math.abs(eje[0]![0] - eje[1]![0])).toBeLessThan(1e-9);
  });
});
