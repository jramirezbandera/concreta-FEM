/**
 * Partir un forjado en sus faldones (`aguas.ts`; `docs/fem3d/losas-inclinadas.md` §21): el reparto lo
 * cubre todo y casa en las cumbreras y las limas (contra la cota de cada punto por su distancia a los
 * aleros), lo que cuelga del forjado va con sus faldones, y lo partido compila y calcula.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { Proyecto } from "../agente/proyecto.ts";
import { compilar } from "../compilador/compilar.ts";
import type { Losa, ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { inclinacionFisico } from "../compilador/inclinacion.ts";
import { areaConSigno, puntoEnPoligono } from "../compilador/poligonos.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { azar } from "../pruebas/fisicoAleatorio.ts";
import { cambiarPlanos, dosAguas, leerPlanos, partirEnAguas, propuestaAguas, variasAguas, type Aguas, type PedidoAguas } from "./aguas.ts";
import { indiceEnganches } from "./dibujo/enganches.ts";
import { ayuda, borrador, ESTADO_INICIAL, paso, type ContextoHerramienta } from "./dibujo/herramientas.ts";
import type { PlantillaInclinar } from "./dibujo/inclinar.ts";
import { aplicar } from "./operaciones.ts";
import { proyectoNuevo } from "./plantilla.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const girar = (c: readonly Vec2[], g: number): Vec2[] => c.map(([x, y]) => [x * Math.cos(g) - y * Math.sin(g), x * Math.sin(g) + y * Math.cos(g)]);
const RECTANGULO: Vec2[] = [[0, 0], [12, 0], [12, 8], [0, 8]];
const L: Vec2[] = [[0, 0], [14, 0], [14, 6], [6, 6], [6, 15], [0, 15]];
const bien = (r: Aguas | { error: string }): Aguas => {
  if ("error" in r) throw new Error(r.error);
  return r;
};
const area = (c: readonly Vec2[]) => Math.abs(areaConSigno(c));
const suma = (r: Aguas) => r.aguas.reduce((s, x) => s + area(x.contorno), 0);
/** La distancia a la recta del alero. */
const aAlero = (x: Aguas["aguas"][number], q: Vec2) => Math.abs((x.b[0] - x.a[0]) * (q[1] - x.a[1]) - (x.b[1] - x.a[1]) * (q[0] - x.a[0])) / Math.hypot(x.b[0] - x.a[0], x.b[1] - x.a[1]);

/** En los extremos de cada cumbrera y cada lima, todos los faldones que llegan están a la misma altura. */
function casan(r: Aguas) {
  for (const l of r.lineas)
    for (const q of l) {
      const zs = r.aguas.filter((x) => x.contorno.some((v) => Math.hypot(v[0] - q[0], v[1] - q[1]) < 1e-5)).map((x) => aAlero(x, q));
      expect(zs.length).toBeGreaterThan(1);
      expect(Math.max(...zs) - Math.min(...zs)).toBeLessThan(1e-5);
    }
}

describe("el reparto en planta", () => {
  it("un rectángulo a dos aguas: por la mitad, o con la cumbrera donde se diga", () => {
    const r = bien(dosAguas(RECTANGULO, 0));
    expect(r.aguas.map((x) => x.contorno)).toEqual([[[0, 0], [12, 0], [12, 4], [0, 4]], [[12, 4], [12, 8], [0, 8], [0, 4]]].map((c) => expect.arrayContaining(c)));
    expect(r.aguas.map((x) => x.h)).toEqual([4, 4]);
    expect(r.lineas).toHaveLength(1);
    const s = bien(dosAguas(RECTANGULO, 1, 5));
    expect(s.aguas.map((x) => [area(x.contorno), x.h])).toEqual([[40, 5], [56, 7]]);
    expect(dosAguas(RECTANGULO, 0, 8)).toHaveProperty("error");
  });

  it("un rectángulo a cuatro aguas: dos trapecios y dos triángulos, con la cumbrera en medio", () => {
    const r = bien(variasAguas(RECTANGULO));
    expect(r.aguas.map((x) => area(x.contorno))).toEqual([32, 16, 32, 16]);
    expect(r.lineas).toHaveLength(5);
    expect(r.aguas.every((x) => Math.abs(x.h - 4) < 1e-9)).toBe(true);
    casan(r);
    // Un cuadrado acaba en punta
    const c = bien(variasAguas([[0, 0], [6, 0], [6, 6], [0, 6]]));
    expect(c.aguas.map((x) => x.contorno.length)).toEqual([3, 3, 3, 3]);
    casan(c);
  });

  it("a tres aguas: el lado que no es alero queda de hastial", () => {
    const r = bien(variasAguas(RECTANGULO, [0, 1, 2]));
    expect(r.aguas.map((x) => area(x.contorno))).toEqual([40, 16, 40]);
    casan(r);
  });

  it("una planta en L: seis faldones, con la limahoya en el rincón; igual girada", () => {
    for (const c of [L, girar(L, 0.37), [...L].reverse()]) {
      const r = bien(variasAguas(c));
      expect(r.aguas).toHaveLength(6);
      expect(suma(r)).toBeCloseTo(area(L), 5);
      casan(r);
    }
    // El rincón de (6, 6) da una lima a 45°
    expect(bien(variasAguas(L)).lineas.some((l) => l.some((q) => q[0] === 6 && q[1] === 6))).toBe(true);
    // A dos aguas, cortada por una recta
    const d = bien(dosAguas(L, 0));
    expect(suma(d)).toBeCloseTo(area(L), 8);
  });

  it("cada punto es del faldón que le toca: la menor distancia a los aleros que lo alcanzan", () => {
    const a = azar(7);
    // Plantas a escuadra al azar: una fila de crujías de distinto fondo por los dos lados
    for (let k = 0; k < 40; k++) {
      const n = 2 + Math.floor(a() * 3);
      const xs = [0];
      for (let i = 0; i < n; i++) xs.push(Math.round((xs[i]! + 3 + 5 * a()) * 100) / 100);
      const abajo = xs.slice(1).map(() => Math.round(-300 * a()) / 100);
      const arriba = xs.slice(1).map(() => Math.round(500 + 400 * a()) / 100);
      const c: Vec2[] = [];
      for (let i = 0; i < n; i++) c.push([xs[i]!, abajo[i]!], [xs[i + 1]!, abajo[i]!]);
      for (let i = n - 1; i >= 0; i--) c.push([xs[i + 1]!, arriba[i]!], [xs[i]!, arriba[i]!]);
      const r = variasAguas(c);
      if ("error" in r) {
        expect(r.error).toContain("5 cm");
        continue;
      }
      expect(suma(r)).toBeCloseTo(area(c), 4);
      casan(r);
      for (let j = 0; j < 40; j++) {
        const q: Vec2 = [a() * xs[n]!, -3 + 12 * a()];
        if (!puntoEnPoligono(q, c)) continue;
        // La mitad del lado del mayor cuadrado centrado en q que cabe en la planta
        let d = Infinity;
        c.forEach((P, i) => {
          const Q = c[(i + 1) % c.length]!;
          const [dx, dy] = [Math.max(Math.min(P[0], Q[0]) - q[0], q[0] - Math.max(P[0], Q[0]), 0), Math.max(Math.min(P[1], Q[1]) - q[1], q[1] - Math.max(P[1], Q[1]), 0)];
          d = Math.min(d, Math.max(dx, dy));
        });
        const f = r.aguas.filter((x) => puntoEnPoligono(q, x.contorno));
        expect(f).toHaveLength(1);
        expect(aAlero(f[0]!, q)).toBeCloseTo(d, 6);
      }
    }
  });

  it("un contorno convexo cualquiera: un faldón por lado, y casan", () => {
    const c: Vec2[] = [[0, 0], [9, -1], [13, 4], [7, 9], [-1, 6]];
    const r = bien(variasAguas(c));
    expect(r.aguas).toHaveLength(5);
    expect(suma(r)).toBeCloseTo(area(c), 5);
    casan(r);
    casan(bien(variasAguas(c, [0, 2, 3])));
  });

  it("lo que no se puede se dice", () => {
    const e = (r: Aguas | { error: string }) => ("error" in r ? r.error : "");
    expect(e(dosAguas(L, 2))).toContain("entrante");
    expect(e(variasAguas(L, [0, 1]))).toContain("todos los lados");
    expect(e(variasAguas(RECTANGULO, [0]))).toContain("dos aleros");
    expect(e(variasAguas([[0, 0], [10, 0], [10, 8], [5, 3], [0, 8]]))).toContain("escuadra");
  });
});

// ─── En un proyecto ─────────────────────────────────────────────────────────────────────────────

const p0 = proyectoNuevo("aguas");
const pilares = (xs: number[], ys: number[]) => xs.flatMap((x) => ys.map((y): Vec2 => [x, y]));
function proyecto(contorno: readonly Vec2[], ps: readonly Vec2[], losa: Partial<Losa> = {}): Proyecto {
  const modelo: ModeloFisico = {
    ...p0.modelo,
    secciones: [{ id: "P30", material: "HA-30", forma: "rectangular", b: 0.3, h: 0.3 }, { id: "Z", material: "HA-30", forma: "rectangular", b: 0.3, h: 0.25 }],
    pilares: ps.map(([x, y], i) => ({ id: `P${i + 1}`, x, y, desde: "Cim", hasta: "N1", seccion: "P30" })),
    vigas: contorno.map((a, i) => ({ id: `V${i + 1}`, planta: "N1", puntos: [a, contorno[(i + 1) % contorno.length]!], seccion: "Z" })),
    losas: [{ id: "L1", planta: "N1", espesor: 0.25, material: "HA-30", contorno, ...losa }],
    cargas: [
      { tipo: "superficie", id: "CM-1", caso: "CM", planta: "N1", losa: "L1", q: [0, 0, -1] },
      { tipo: "superficie", id: "CM-2", caso: "CM", planta: "N1", losa: "L1", q: [0, 0, -1], zona: [[5, 1], [6, 1], [6, 1.5], [5, 1.5]] },
      { tipo: "borde", id: "CM-3", caso: "CM", losa: "L1", q: [0, 0, -2] },
    ],
  };
  return { ...p0, modelo };
}
function partido(p: Proyecto, t: PedidoAguas) {
  const r = partirEnAguas(p.modelo, p.armado, "L1", t);
  if ("error" in r) throw new Error(r.error);
  const a = aplicar(p, r.operacion);
  if (!a.ok) throw new Error(a.errores.map((e) => e.mensaje).join(" "));
  return { p: a.proyecto, r };
}
const errores = (m: ModeloFisico) => compilar(m).diagnosticos.filter((d) => d.severidad === "error").map((d) => `${d.codigo}: ${d.mensaje}`);
/** ΣFz de un caso, kN. */
function total(m: ModeloFisico, caso: string): number {
  const r = compilar(m);
  if (!r.valido) throw new Error(errores(m).join(" "));
  const s = calcular(r.modelo);
  if (!s.valido) throw new Error(JSON.stringify(s.diagnosticos.slice(0, 3)));
  return s.casos[r.modelo.casos.findIndex((x) => x.id === caso)]!.cargas.F[2];
}

describe("partir un forjado", () => {
  const cuatro: PedidoAguas = { como: { tipo: "varias" }, sube: { pendiente: 0.3 } };

  it("a cuatro aguas: los faldones casan, compila y las cargas van con ellos", () => {
    const p = proyecto(RECTANGULO, pilares([0, 4, 8, 12], [0, 4, 8]));
    expect(errores(p.modelo)).toEqual([]);
    const { p: q, r } = partido(p, cuatro);
    expect(r.ids).toEqual(["L1", "L2", "L3", "L4"]);
    expect(r.avisos).toEqual([]);
    expect(errores(q.modelo)).toEqual([]);
    const inc = inclinacionFisico(q.modelo);
    const z0 = inc.cotaLosa("L1", 0, 0)!;
    for (const id of r.ids) expect(inc.cotaLosa(id, id === "L4" ? 4 : 8, 4)! - z0).toBeCloseTo(1.2, 8);
    // La carga general, en los cuatro; la de la zona, sólo en el suyo; la de borde, sin las limas
    const cargas = q.modelo.cargas!;
    expect(cargas.filter((c) => c.tipo === "superficie" && !c.zona).map((c) => (c as { losa?: string }).losa).sort()).toEqual(r.ids);
    expect(cargas.filter((c) => c.tipo === "superficie" && c.zona)).toHaveLength(1);
    expect(cargas.filter((c) => c.tipo === "borde")).toHaveLength(4);
    // Cinco líneas: la cumbrera y las cuatro limas, cada una con su viga
    expect(q.modelo.vigas).toHaveLength(9);
    expect(aplicar(p, r.operacion).ok).toBe(true);
  });

  it("la carga de borde suma lo mismo que antes de partir, y la de superficie, por m² de planta en el uso", () => {
    const p = proyecto(RECTANGULO, pilares([0, 4, 8, 12], [0, 4, 8]));
    const con = (cargas: ModeloFisico["cargas"]): Proyecto => ({ ...p, modelo: { ...p.modelo, cargas } });
    const borde = con([{ tipo: "borde", id: "CM-3", caso: "CM", losa: "L1", q: [0, 0, -2] }]);
    // 40 m de contorno, todos horizontales a cuatro aguas
    expect(total(borde.modelo, "CM")).toBeCloseTo(-80, 6);
    expect(total(partido(borde, cuatro).p.modelo, "CM")).toBeCloseTo(-80, 3);
    const uso = con([{ tipo: "superficie", id: "Q-1", caso: "Q", planta: "N1", losa: "L1", q: [0, 0, -1] }]);
    expect(total(partido(uso, cuatro).p.modelo, "Q")).toBeCloseTo(-96, 4);
    expect(total(partido(uso, { ...cuatro, como: { tipo: "dos", lado: 0 } }).p.modelo, "Q")).toBeCloseTo(-96, 4);
  });

  it("a dos aguas con la cumbrera descentrada y a la altura que se pida", () => {
    const p = proyecto(RECTANGULO, pilares([0, 6, 12], [0, 5, 8]));
    const { p: q, r } = partido(p, { como: { tipo: "dos", lado: 0, cumbrera: 5 }, bajo: 0.2, sube: { altura: 1.7 }, vigas: false });
    expect(r.ids).toEqual(["L1", "L2"]);
    expect(errores(q.modelo)).toEqual([]);
    const x = propuestaAguas(p.modelo, "L1", { como: { tipo: "dos", lado: 0, cumbrera: 5 }, bajo: 0.2, sube: { altura: 1.7 } });
    expect(x.ok && x.faldones.map((f) => f.pendiente)).toEqual([expect.closeTo(0.3, 9), expect.closeTo(0.5, 9)]);
    expect(q.modelo.vigas).toHaveLength(4);
  });

  it("una planta en L compila con sus limahoyas", () => {
    const p = proyecto(L, [...pilares([0, 6, 10, 14], [0, 6]), ...pilares([0, 6], [10.5, 15])]);
    const { p: q, r } = partido(p, cuatro);
    expect(r.ids).toHaveLength(6);
    expect(errores(q.modelo)).toEqual([]);
  });

  it("un reticular: sus ábacos se reparten, y no queda ningún pilar sin el suyo", () => {
    const ps = pilares([0, 4, 8, 12], [0, 4, 8]);
    const cuadrado = ([x, y]: Vec2): Vec2[] => [[x - 1, y - 1], [x + 1, y - 1], [x + 1, y + 1], [x - 1, y + 1]];
    const reticular = { intereje: 0.8, nervio: 0.12, capa: 0.05, abacos: ps.map(cuadrado) } as Losa["reticular"];
    const { p: q } = partido(proyecto(RECTANGULO, ps, { espesor: 0.3, reticular }), cuatro);
    expect(errores(q.modelo)).toEqual([]);
    // Los de los pilares automáticos, igual
    const { p: s } = partido(proyecto(RECTANGULO, ps, { espesor: 0.3, reticular: { intereje: 0.8, nervio: 0.12, capa: 0.05, abacosPilares: { lado: 2 } } as Losa["reticular"] }), cuatro);
    expect(errores(s.modelo)).toEqual([]);
  });

  it("un hueco dentro de un faldón va con él; sobre la cumbrera, los recorta", () => {
    const ps = pilares([0, 4, 8, 12], [0, 4, 8]);
    const hueco: Vec2[] = [[8, 1], [9, 1], [9, 2], [8, 2]];
    const { p: q } = partido(proyecto(RECTANGULO, ps, { huecos: [hueco] }), cuatro);
    expect(q.modelo.losas!.map((l) => l.huecos?.length ?? 0)).toEqual([1, 0, 0, 0]);
    const sobre: Vec2[] = [[5, 3.5], [6, 3.5], [6, 4.5], [5, 4.5]];
    const { p: s } = partido(proyecto(RECTANGULO, ps, { huecos: [sobre, [...hueco].reverse()] }), cuatro);
    expect(s.modelo.losas!.map((l) => [l.contorno.length, area(l.contorno)])).toEqual([[8, 31.5], [3, 16], [8, 31.5], [3, 16]]);
    expect(s.modelo.losas![0]!.huecos).toHaveLength(1);
    // La cumbrera, a los dos lados del hueco: seis vigas nuevas
    expect(s.modelo.vigas).toHaveLength(10);
    expect(errores(s.modelo)).toEqual([]);
    // Uno sobre el encuentro de las limas, de lado a lado de un faldón: lo parte
    const d = propuestaAguas(proyecto(RECTANGULO, ps, { huecos: [[[2, 2], [10, 2], [10, 6], [2, 6]]] }).modelo, "L1", { ...cuatro, como: { tipo: "dos", lado: 0 } });
    expect(d.ok && d.faldones.map((f) => area(f.contorno))).toEqual([32, 32]);
  });

  it("no se pone otra viga donde ya la hay, y el incendio va con cada faldón", () => {
    const p = proyecto(RECTANGULO, pilares([0, 6, 12], [0, 4, 8]));
    const m = { ...p.modelo, vigas: [...p.modelo.vigas!, { id: "V9", planta: "N1", puntos: [[0, 4], [12, 4]] as Vec2[], seccion: "Z" }] };
    const { p: q, r } = partido({ ...p, modelo: m, armado: { incendio: { L1: { resistencia: 60 } } } as never }, { como: { tipo: "dos", lado: 0 }, sube: { pendiente: 0.3 } });
    expect(q.modelo.vigas).toHaveLength(5);
    // Unas vigas en la recta de la cumbrera, pero más allá del forjado, no cuentan
    const fuera = { ...p.modelo, vigas: [...p.modelo.vigas!, ...([[13, 15], [16, 18]].map(([a, b], i) => ({ id: `W${i}`, planta: "N1", puntos: [[a, 4], [b, 4]] as Vec2[], seccion: "Z" })))] };
    const { p: s } = partido({ ...p, modelo: fuera }, { como: { tipo: "dos", lado: 0 }, sube: { pendiente: 0.3 } });
    expect(s.modelo.vigas!.slice(6).map((v) => v.puntos)).toEqual([[[12, 4], [0, 4]]]);
    expect(Object.keys(q.armado!.incendio!)).toEqual(r.ids);
  });
});

describe("con la herramienta Inclinar", () => {
  const p = proyecto(RECTANGULO, pilares([0, 4, 8, 12], [0, 4, 8]));
  const ctx = (inclinar: PlantillaInclinar): ContextoHerramienta => ({ modelo: p.modelo, planta: "N1", indice: indiceEnganches(p.modelo, "N1"), plantillas: { pilar: {}, viga: {}, inclinar } });
  const clic = (t: PlantillaInclinar) => paso("inclinar", ESTADO_INICIAL, { tipo: "punto", p: [6, 0.5], cursor: [6, 0.5], radio: 0.2 }, ctx(t));

  it("un clic lo parte y deja elegidos los faldones, lo mismo que desde Propiedades; antes se ve cómo queda", () => {
    const r = clic({ aguas: "varias" });
    expect(r.hecho?.elegir).toEqual(["L1", "L2", "L3", "L4"]);
    const x = partirEnAguas(p.modelo, undefined, "L1", { como: { tipo: "varias" }, sube: { pendiente: 0.3 } });
    expect(r.hecho?.operacion).toEqual("error" in x ? null : x.operacion);
    const b = borrador("inclinar", ESTADO_INICIAL, [6, 0.5], ctx({ aguas: "varias" }), [6, 0.5]);
    // Cada faldón, su contorno y los dos trazos de su flecha
    expect(b.lineas).toHaveLength(12);
    // Otro clic en uno de los faldones no lo vuelve a partir
    const q = aplicar(p, r.hecho!.operacion);
    const otra = q.ok ? paso("inclinar", ESTADO_INICIAL, { tipo: "punto", p: [6, 0.5], cursor: [6, 0.5], radio: 0.2 }, { ...ctx({ aguas: "varias" }), modelo: q.proyecto.modelo }) : null;
    expect(otra?.error).toContain("ya está inclinado");
    expect(clic({ aguas: "dos", modo: "altura" }).error).toContain("cumbrera");
    expect(clic({ aguas: "dos", modo: "altura", altura: 2 }).hecho?.etiqueta).toBe("L1, a dos aguas con 1 viga");
    expect(ayuda("inclinar", ESTADO_INICIAL, { pilar: {}, viga: {}, inclinar: { aguas: "dos" } })).toContain("dos aguas");
  });
});

describe("unas viguetas a dos aguas", () => {
  const p = proyecto(RECTANGULO, pilares([0, 6, 12], [0, 4, 8]));
  const m: ModeloFisico = {
    ...p.modelo,
    cargas: [{ tipo: "superficie", id: "CM-1", caso: "CM", planta: "N1", pano: "L1", q: [0, 0, -1] }],
    losas: [],
    secciones: [...p.modelo.secciones, { id: "T", material: "HA-30", forma: "T", bw: 0.12, h: 0.3, bf: 0.7, hf: 0.05 }],
    panos: [{ id: "L1", planta: "N1", contorno: RECTANGULO, direccion: 90, intereje: 0.7, seccion: "T" }],
  };
  const t: PedidoAguas = { como: { tipo: "dos", lado: 0 }, sube: { pendiente: 0.3 } };

  it("según la pendiente, con la viga de cumbrera en que apoyan", () => {
    const { p: q } = partido({ ...p, modelo: m }, t);
    expect(q.modelo.panos!.map((x) => x.id)).toEqual(["L1", "L2"]);
    expect(errores(q.modelo)).toEqual([]);
    const sin = partirEnAguas(m, undefined, "L1", { ...t, vigas: false });
    expect("error" in sin ? "" : sin.avisos.join()).toContain("viguetas");
  });

  it("que no van ni según la pendiente ni a 90°: se dice", () => {
    const x = propuestaAguas({ ...m, panos: [{ ...m.panos![0]!, direccion: 30 }] }, "L1", t);
    expect(x.ok ? "" : x.mensaje).toContain("viguetas");
  });
});

describe("varios faldones a la vez", () => {
  const { p, r } = partido(proyecto(RECTANGULO, pilares([0, 4, 8, 12], [0, 4, 8])), { como: { tipo: "varias" }, sube: { pendiente: 0.3 } });
  const cambiado = (q: Proyecto, c: Parameters<typeof cambiarPlanos>[2]) => {
    const x = cambiarPlanos(q.modelo, r.ids, c);
    if ("error" in x) throw new Error(x.error);
    const a = aplicar(q, x.operacion);
    if (!a.ok) throw new Error("no se aplica");
    return a.proyecto;
  };

  it("la pendiente, la cumbrera y los aleros, y siguen casando", () => {
    expect(leerPlanos(p.modelo, r.ids)).toEqual({ pendiente: expect.closeTo(0.3, 9), bajo: 0, alto: expect.closeTo(1.2, 9) });
    const a = cambiado(p, { pendiente: 0.45 });
    expect(leerPlanos(a.modelo, r.ids)).toEqual({ pendiente: expect.closeTo(0.45, 9), bajo: 0, alto: expect.closeTo(1.8, 9) });
    const b = cambiado(cambiado(a, { bajo: 0.5 }), { alto: 1.5 });
    expect(leerPlanos(b.modelo, r.ids)).toEqual({ pendiente: expect.closeTo(0.25, 8), bajo: expect.closeTo(0.5, 9), alto: expect.closeTo(1.5, 9) });
    expect(errores(b.modelo)).toEqual([]);
    expect(cambiarPlanos(p.modelo, r.ids, { alto: 0 })).toHaveProperty("error");
    expect(cambiarPlanos(p.modelo, r.ids, { pendiente: 1.2 })).toHaveProperty("error");
  });
});
