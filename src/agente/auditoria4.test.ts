import { expect, it } from "vitest";
import { bajadaTributaria } from "./tributaria.ts";
import { compilar } from "../compilador/compilar.ts";
import { resultanteAnalitica } from "../compilador/cargas.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { cubierta } from "../pruebas/cubiertas.ts";
import { piezasSolido, volumen } from "../visor/solido.ts";

for (const p of [0.3, 1]) it(`A4: volumen, peso, nieve y bajada por faldón, p=${p}`, () => {
  const m = cubierta({ p, vigas: true });
  const f: ModeloFisico = {
    ...m, casos: [...m.casos, { id: "S", accion: { tipo: "S", psi: "nieve-hasta-1000" } }, { id: "T" }],
    cargas: [...m.cargas!,
      { tipo: "superficie", caso: "S", id: "s1", losa: "A", planta: "N1", q: [0, 0, -1] },
      { tipo: "superficie", caso: "S", id: "s2", losa: "B", planta: "N1", q: [0, 0, -1] },
      { tipo: "lineal", caso: "T", id: "l1", planta: "N1", puntos: [[1, 2], [5, 2]], q: [0, 0, -2] },
      { tipo: "viga", caso: "T", id: "v1", viga: "VX1", ejes: "global", q: [0, 0, -3] },
      { tipo: "viga", caso: "T", id: "v2", viga: "VX0", hasta: 6, ejes: "local", q: [-1, 0, -4] },
    ],
  };
  const c = compilar(f);
  if (!c.valido) throw Error(JSON.stringify(c.diagnosticos));
  const real = Math.hypot(1, p);
  const area = 12.3 ** 2;
  // Sin vigas el volumen de la placa no tiene recortes en los encuentros.
  const losas = piezasSolido(cubierta({ p })).piezas.filter(x => ["A","B"].includes(x.id));
  expect(losas.reduce((s,x) => s + volumen(x.caras), 0)).toBeCloseTo(area * real * 0.25, 5);
  const solido = piezasSolido(f, c).piezas.reduce((s, x) => s + volumen(x.caras), 0);
  const pesoTotal = -resultanteAnalitica(c.modelo, 0, [0, 0, 0]).F[2];
  // El peso suma ejes completos. El sólido recorta intersecciones.
  expect(Math.abs(25 * solido / pesoTotal - 1)).toBeLessThan(0.03);
  for (const [id, valor] of Object.entries({ G: 25 * (area * real * 0.25 + 36 * (1 + real) * 0.3 * 0.25), CM: area * real * 1.5, S: area, T: 44 * real + 6 * (4 + p) })) {
    const total = bajadaTributaria(f, new Set([id])).reduce((s,x) => s + x.bajada, 0);
    expect(total, id).toBeCloseTo(valor, 5);
    const peso = -resultanteAnalitica(c.modelo, c.modelo.casos.findIndex(x => x.id === id), [0,0,0]).F[2];
    expect(peso, id).toBeCloseTo(valor + (id === "G" ? 25 * 0.09 * (27 + 18 * p) : 0), 5);
  }
});

it("A4: el pilar apeado nace en el plano del faldón", () => {
  const m = cubierta({ p: 0.3 });
  const f: ModeloFisico = { ...m, plantas: [{id:"N2", altura:null}, {id:"N1", altura:3}, m.plantas[1]!],
    pilares: [...m.pilares!, { id:"X", x:3, y:3, desde:"N1", hasta:"N2", seccion:"p", base:"ninguno" }] };
  const c = compilar(f);
  if (!c.valido) throw Error(JSON.stringify(c.diagnosticos));
  const z = c.mapeo.piezas.X!.flatMap(b => c.modelo.barras![b]!.nudos.map(n => c.modelo.nudos[Number(n)]!.z));
  expect(Math.min(...z)).toBeCloseTo(3.9, 8);
  expect(Math.max(...z)).toBeCloseTo(6, 8);
});

it("A4: el escalón junto al faldón necesita solape o apoyo", () => {
  const f = cubierta({ p: 0.3 });
  const [a, b] = f.losas!;
  const modelo = (desnivel: number) => compilar({
    ...f,
    losas: [
      { ...a, plano: [{ x: 6, y: 0 }, { x: 0, y: 0, dz: 1.8 }] },
      { ...b, plano: undefined, desnivel },
    ],
  });
  expect(modelo(-0.1).valido).toBe(true);
  expect(modelo(-0.4).diagnosticos.map(d => d.codigo)).toContain("losa/escalon-sin-apoyo");
});
