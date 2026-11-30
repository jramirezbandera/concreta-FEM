import { describe, expect, it } from "vitest";
import { engancharSegmentos3D, medir3D, sobreEjes, type Proyector, type Vec3 } from "./medir3d.ts";

/** Una cámara de perspectiva en C que mira a T (Z arriba), con el foco f en px y el centro en (400, 300). */
function camara(C: Vec3, T: Vec3, f = 800): { proyecta: Proyector; rayo: (x: number, y: number) => [Vec3, Vec3] } {
  const n = (v: number[]) => {
    const l = Math.hypot(v[0]!, v[1]!, v[2]!);
    return [v[0]! / l, v[1]! / l, v[2]! / l];
  };
  const cruz = (a: number[], b: number[]) => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
  const k = n([T[0] - C[0], T[1] - C[1], T[2] - C[2]]);
  const i = n(cruz(k, [0, 0, 1]));
  const j = cruz(i, k);
  return {
    proyecta: (x, y, z) => {
      const d = [x - C[0], y - C[1], z - C[2]];
      const w = d[0]! * k[0]! + d[1]! * k[1]! + d[2]! * k[2]!;
      if (w <= 1e-6) return null;
      return [400 + (f * (d[0]! * i[0]! + d[1]! * i[1]! + d[2]! * i[2]!)) / w, 300 - (f * (d[0]! * j[0]! + d[1]! * j[1]! + d[2]! * j[2]!)) / w, w];
    },
    rayo: (x, y) => {
      const [a, b] = [(x - 400) / f, (300 - y) / f];
      const D = n([k[0]! + a * i[0]! + b * j[0]!, k[1]! + a * i[1]! + b * j[1]!, k[2]! + a * i[2]! + b * j[2]!]);
      return [C, [D[0]!, D[1]!, D[2]!]];
    },
  };
}

describe("medir3D", () => {
  it("una distancia: la longitud del espacio y sus tres componentes", () => {
    const r = medir3D("distancia", [
      [1, 2, 0],
      [4, 6, 12],
    ]);
    expect(r.total).toBeCloseTo(13, 12);
    expect([r.dx, r.dy, r.dz]).toEqual([3, 4, 12]);
    expect(r.area).toBeNull();
  });

  it("una polilínea: la suma de sus tramos", () => {
    const r = medir3D("distancia", [
      [0, 0, 0],
      [3, 0, 0],
      [3, 0, 4],
      [3, 2, 4],
    ]);
    expect(r.tramos).toEqual([3, 4, 2]);
    expect(r.total).toBe(9);
  });

  it("el área de un rectángulo vertical (un paño de muro), lejos del origen", () => {
    const o = [1500, -800, 30];
    const ps: Vec3[] = [
      [o[0]!, o[1]!, o[2]!],
      [o[0]! + 5, o[1]!, o[2]!],
      [o[0]! + 5, o[1]!, o[2]! + 3],
      [o[0]!, o[1]!, o[2]! + 3],
    ];
    const r = medir3D("area", ps);
    expect(r.area).toBeCloseTo(15, 9);
    expect(r.total).toBeCloseTo(16, 12);
    expect(r.noPlano).toBe(false);
    expect(r.seCruza).toBe(false);
    expect(r.centroide![0]).toBeCloseTo(o[0]! + 2.5, 9);
    expect(r.centroide![1]).toBeCloseTo(o[1]!, 9);
    expect(r.centroide![2]).toBeCloseTo(o[2]! + 1.5, 9);
  });

  it("el área de un faldón inclinado es la suya, no la de su planta", () => {
    // 4 × 3 en planta con 3 m de subida a lo largo de los 4: el faldón mide 5 × 3
    const r = medir3D("area", [
      [0, 0, 0],
      [4, 0, 3],
      [4, 3, 3],
      [0, 3, 0],
    ]);
    expect(r.area).toBeCloseTo(15, 12);
    expect(r.alabeo).toBeLessThan(1e-12);
  });

  it("no depende del sentido ni del vértice de partida", () => {
    const ps: Vec3[] = [
      [0, 0, 1],
      [6, 0, 1],
      [6, 2, 1],
      [2, 2, 1],
      [2, 5, 1],
      [0, 5, 1],
    ];
    const a = medir3D("area", ps);
    const b = medir3D("area", [...ps.slice(2), ...ps.slice(0, 2)].reverse());
    expect(a.area).toBeCloseTo(18, 12);
    expect(b.area).toBeCloseTo(18, 12);
    for (let i = 0; i < 3; i++) expect(b.centroide![i]).toBeCloseTo(a.centroide![i]!, 12);
  });

  it("avisa si los vértices no están en un plano, y si el contorno se cruza", () => {
    const alabeado = medir3D("area", [
      [0, 0, 0],
      [4, 0, 0],
      [4, 4, 0],
      [0, 4, 1],
    ]);
    expect(alabeado.noPlano).toBe(true);
    expect(alabeado.alabeo).toBeGreaterThan(0.1);
    const lazo = medir3D("area", [
      [0, 0, 2],
      [4, 4, 2],
      [4, 0, 2],
      [0, 4, 2],
    ]);
    expect(lazo.seCruza).toBe(true);
    expect(lazo.noPlano).toBe(false);
  });

  it("tres puntos en línea: área nula, sin NaN", () => {
    const r = medir3D("area", [
      [0, 0, 0],
      [1, 1, 1],
      [2, 2, 2],
    ]);
    expect(r.area).toBe(0);
    expect(r.centroide).toEqual([1, 1, 1]);
  });
});

describe("engancharSegmentos3D", () => {
  const cam = camara([20, -30, 18], [3, 2, 1.5]);
  // Un pilar (vertical) y una viga (horizontal) que salen del mismo nudo
  const seg = new Float32Array([0, 0, 0, 0, 0, 3, 0, 0, 3, 6, 0, 3]);

  it("el vértice gana al punto medio y al cercano, y no sale dos veces", () => {
    const q = cam.proyecta(0, 0, 3)!;
    const es = engancharSegmentos3D(seg, null, cam.proyecta, q[0] + 3, q[1] - 2, 10);
    expect(es[0]!.tipo).toBe("vertice");
    expect(es[0]!.p).toEqual([0, 0, 3]);
    expect(es.filter((e) => e.tipo === "vertice")).toHaveLength(1);
  });

  it("el punto medio de la viga", () => {
    const q = cam.proyecta(3, 0, 3)!;
    const es = engancharSegmentos3D(seg, null, cam.proyecta, q[0] + 2, q[1] + 2, 10);
    expect(es[0]!.tipo).toBe("medio");
    expect(es[0]!.p).toEqual([3, 0, 3]);
  });

  it("el cercano es el punto de la arista que se proyecta bajo el cursor, también en perspectiva", () => {
    for (const s of [0.7, 1.3, 4.4, 5.2]) {
      const q = cam.proyecta(s, 0, 3)!;
      // Desplazado en perpendicular a la viga en pantalla: el pie de la perpendicular es el mismo punto
      const [a, b] = [cam.proyecta(0, 0, 3)!, cam.proyecta(6, 0, 3)!];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const [nx, ny] = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
      const es = engancharSegmentos3D(seg, null, cam.proyecta, q[0] + 4 * nx, q[1] + 4 * ny, 10);
      const c = es.find((e) => e.tipo === "cercano")!;
      expect(c.p[0]).toBeCloseTo(s, 3);
      expect(c.p[1]).toBe(0);
      expect(c.p[2]).toBe(3);
      expect(c.d).toBeCloseTo(4, 2);
    }
  });

  it("sólo los segmentos que se dan, y nada lejos del cursor", () => {
    const q = cam.proyecta(3, 0, 3)!;
    expect(engancharSegmentos3D(seg, [0], cam.proyecta, q[0], q[1], 10)).toEqual([]);
    expect(engancharSegmentos3D(seg, null, cam.proyecta, q[0], q[1] - 60, 10)).toEqual([]);
  });

  it("de dos vértices que se proyectan en el mismo píxel, el más cercano a la cámara", () => {
    // Dos aristas en la misma visual: la de atrás, al doble de distancia de la cámara
    const [O, D] = cam.rayo(420, 310);
    const en = (t: number): [number, number, number] => [O[0] + t * D[0], O[1] + t * D[1], O[2] + t * D[2]];
    const [cerca, lejos] = [en(20), en(40)];
    const dos = new Float32Array([...lejos, lejos[0], lejos[1], lejos[2] + 1, ...cerca, cerca[0], cerca[1], cerca[2] + 1]);
    const es = engancharSegmentos3D(dos, null, cam.proyecta, 420, 310, 10);
    expect(es[0]!.tipo).toBe("vertice");
    for (let i = 0; i < 3; i++) expect(es[0]!.p[i]).toBeCloseTo(cerca[i]!, 4);
  });
});

describe("sobreEjes", () => {
  const cam = camara([20, -30, 18], [3, 2, 1.5]);
  const desde: Vec3 = [0, 0, 3];

  it("el punto de la recta según X, Y o Z bajo el cursor", () => {
    for (const [eje, p] of [
      [0, [4.2, 0, 3]],
      [1, [0, 2.5, 3]],
      [2, [0, 0, 0.4]],
    ] as const) {
      const q = cam.proyecta(p[0], p[1], p[2])!;
      const [O, D] = cam.rayo(q[0], q[1]);
      const r = sobreEjes(desde, O, D, cam.proyecta, q[0], q[1])!;
      expect(r.eje).toBe(eje);
      for (let i = 0; i < 3; i++) expect(r.p[i]).toBeCloseTo(p[i]!, 6);
    }
  });

  it("con un enganche, hasta su cota en ese eje", () => {
    // El cursor, sobre la vertical del nudo; el enganche, un vértice a otra cota en otro sitio
    const q = cam.proyecta(0, 0, 6)!;
    const [O, D] = cam.rayo(q[0], q[1]);
    const r = sobreEjes(desde, O, D, cam.proyecta, q[0], q[1], [5, 4, 6.35])!;
    expect(r.eje).toBe(2);
    expect(r.p).toEqual([0, 0, 6.35]);
  });

  it("un eje de punta no cuenta", () => {
    // Mirando según −Z desde arriba: la recta vertical es un punto
    const arriba = camara([0, 0, 50], [0, 1e-6, 0]);
    const q = arriba.proyecta(3, 0, 3)!;
    const [O, D] = arriba.rayo(q[0], q[1]);
    const r = sobreEjes(desde, O, D, arriba.proyecta, q[0], q[1])!;
    expect(r.eje).toBe(0);
    expect(r.p[0]).toBeCloseTo(3, 6);
  });
});
