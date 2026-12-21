/**
 * Cuarta auditoría (`docs/fem3d/auditoria-4.md`): los cinco graves de las losas inclinadas, cada uno con
 * el caso que lo destapó. Todas fallan con el código de antes de corregirlos.
 * - A4-1: una rampa que no queda cosida a una de sus dos plantas es un error;
 * - A4-2: un faldón que sube hasta la planta de encima, donde un pilar sigue, es un error;
 * - A4-3: la longitud de un tramo de pilar bajo la cubierta es la real, de nudo a nudo;
 * - A4-4: el muro que sube bajo un faldón queda pendiente (su hastial no se comprueba);
 * - A4-5: con el sismo del programa, los pilares bajo la cubierta inclinada quedan pendientes.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { cubierta, cubiertaConAcciones, cubiertaViguetas, L } from "../pruebas/cubiertas.ts";
import { rampa } from "../pruebas/rampas.ts";
import { pesoPropioEsperado, Plantas } from "../agente/sensatez.ts";
import { CATALOGO_ACERO } from "../secciones/catalogoAcero.ts";
import { proponerLosa } from "./armar/losas.ts";
import { proponerMuro } from "./armar/muros.ts";
import { armadoLosa, comprobarLosa } from "./comprobar/losas.ts";
import { armadoMuroObra, comprobarMuro } from "./comprobar/muros.ts";
import { comprobarTramoAcero } from "./comprobar/pilaresAcero.ts";
import { demandasLosa } from "./demandas/losas.ts";
import { demandasMuro } from "./demandas/muros.ts";
import { demandasPilar } from "./demandas/pilares.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const errores = (f: ModeloFisico) => {
  const c = compilar(f);
  return { valido: c.valido, codigos: c.diagnosticos.map((d) => d.codigo), diagnosticos: c.diagnosticos };
};

function resolver(f: ModeloFisico) {
  const c = compilar(f);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return { c, q: new Consultas(f, c, r.casos, {}, r.modal) };
}

/** G (peso propio), CM y Q con sus acciones, sin la imperfección. */
function cargada(f: ModeloFisico): ModeloFisico {
  const ids = (f.losas ?? []).map((l) => l.id);
  return {
    ...f,
    casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }, { id: "CM", accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-G1" } }],
    cargas: [
      ...ids.map((losa, i) => ({ tipo: "superficie" as const, id: `cm-${i}`, caso: "CM", planta: "N1", losa, q: [0, 0, -1.5] as [number, number, number] })),
      ...ids.map((losa, i) => ({ tipo: "superficie" as const, id: `q-${i}`, caso: "Q", planta: "N1", losa, q: [0, 0, -1] as [number, number, number] })),
    ],
    acciones: { imperfeccion: { aplicar: false } },
  } as ModeloFisico;
}

describe("A4-1: la rampa tiene que quedar cosida a sus dos plantas", () => {
  it("la rampa de prueba, cosida, compila", () => {
    expect(errores(rampa()).valido).toBe(true);
    expect(errores(rampa({ sinLosaAbajo: true })).valido).toBe(true); // sobre su apoyo lineal
    expect(errores(rampa({ vigas: true })).valido).toBe(true);
  });

  it("sin losa, viga ni apoyo en su arranque, es un error", () => {
    const f = rampa({ sinLosaAbajo: true });
    const r = errores({ ...f, apoyosLineales: [] });
    expect(r.valido).toBe(false);
    const d = r.diagnosticos.find((x) => x.codigo === "losa/rampa-sin-coser")!;
    expect(d.mensaje).toMatch(/P0/);
    expect(d.ids).toContain("R");
  });

  it("con el hueco de la losa de arriba mayor que la rampa, es un error", () => {
    const f = rampa();
    const losas = f.losas!.map((l) => (l.id === "L1" ? { ...l, huecos: l.huecos!.map((h) => h.map(([x, y]) => [x > 6 ? x + 0.1 : x, y] as [number, number])) } : l));
    const r = errores({ ...f, losas });
    expect(r.valido).toBe(false);
    expect(r.diagnosticos.find((x) => x.codigo === "losa/rampa-sin-coser")!.mensaje).toMatch(/P1/);
  });
});

describe("A4-2: un faldón no puede subir hasta la planta de encima donde un pilar sigue", () => {
  it("la cubierta al 50 % en una planta intermedia de 3 m: error, y no un cálculo «válido»", () => {
    const b = cubierta({ p: 0.5 });
    const lado = 2 * L + 0.15;
    const f = {
      ...b,
      plantas: [{ id: "N2", altura: null }, { id: "N1", altura: 3 }, { id: "N0", altura: 3 }],
      pilares: b.pilares!.map((q) => ({ ...q, hasta: "N2" })),
      losas: [...b.losas!, { id: "F2", planta: "N2", material: "H", espesor: 0.25, contorno: [[-0.15, -0.15], [lado, -0.15], [lado, lado], [-0.15, lado]] }],
    } as ModeloFisico;
    const r = errores(f);
    expect(r.valido).toBe(false);
    expect(r.codigos).toContain("pilar/sin-altura-bajo-inclinada");
    expect(r.codigos).toContain("losa/llega-a-planta-de-encima");
  });
});

describe("A4-3: la longitud de un tramo de pilar bajo la cubierta es la real", () => {
  it("el pilar de cumbrera mide 6,60 m y el del alero, 3,00", () => {
    const { q } = resolver(cargada(cubierta({ p: 0.6 })));
    const largo = (id: string) => {
      const r = q.pilar(id);
      if (!r.valido) throw new Error("sin pilar");
      return r.valor[r.valor.length - 1]!.longitud;
    };
    expect(largo("P5")).toBeCloseTo(3 + 0.6 * L, 9);
    expect(largo("P4")).toBe(3);
  });

  it("el pandeo de un pilar de acero va con esa longitud", () => {
    const b = cargada(cubierta({ p: 0.6 }));
    const f = { ...b, materiales: [...b.materiales, { id: "S275", tipo: "acero" }], secciones: [...b.secciones, { id: "HEB140", material: "S275", forma: "I", perfil: CATALOGO_ACERO.find((x) => x.id === "HEB140")!.perfil }], pilares: b.pilares!.map((p) => ({ ...p, seccion: "HEB140" })) } as ModeloFisico;
    const { q } = resolver(f);
    const d = demandasPilar(q, "P5");
    if (!d.valido) throw new Error("sin demandas");
    const t = d.valor.tramos[d.valor.tramos.length - 1]!;
    expect(t.longitud).toBeCloseTo(6.6, 9);
    const [real, corta] = [comprobarTramoAcero(t, undefined, true), comprobarTramoAcero({ ...t, longitud: 3 }, undefined, true)];
    const nbz = (c: typeof real) => c.filas.find((x) => x.id.startsWith("Nbz"))!.aprovechamiento;
    expect(nbz(real)).toBeGreaterThan(2.5 * nbz(corta));
  });
});

describe("A4-4: el muro que sube bajo un faldón no sale «cumple»", () => {
  it("queda pendiente con lo que sube; el de la cubierta horizontal, no", () => {
    for (const p of [0, 0.3]) {
      const { q } = resolver(cargada(cubierta({ p, muro: true })));
      const d = demandasMuro(q, "M");
      if (!d.valido) throw new Error("sin demandas");
      const c = comprobarMuro(d.valor, armadoMuroObra(proponerMuro(d.valor).armado));
      if (p === 0) {
        expect(d.valor.sobreCabeza).toBeUndefined();
        expect(c.pendientes.some((x) => /hastial/.test(x.motivo))).toBe(false);
      } else {
        expect(d.valor.sobreCabeza).toBeCloseTo(p * L, 6);
        expect(c.cumple).toBe(false);
        expect(c.pendientes.some((x) => /hastial/.test(x.motivo))).toBe(true);
      }
    }
  });
});

describe("A4-5: con el sismo del programa, los pilares bajo la cubierta inclinada no están comprobados", () => {
  it("el tramo bajo la cubierta lleva `sinSismo`; el de debajo y los de la cubierta horizontal, no", () => {
    const inclinada = resolver(cubiertaConAcciones(0.3, true, 2));
    expect(inclinada.c.diagnosticos.find((d) => d.codigo === "sismo/cubierta-inclinada")!.mensaje).toMatch(/casi sin acción sísmica/);
    const tramos = (q: Consultas, id: string) => {
      const r = q.pilar(id);
      if (!r.valido) throw new Error("sin pilar");
      return r.valor;
    };
    for (const id of ["P1", "P5"]) {
      const ts = tramos(inclinada.q, id);
      expect(ts.map((t) => t.sinSismo === true)).toEqual([false, true]);
    }
    const d = demandasPilar(inclinada.q, "P5");
    if (!d.valido) throw new Error("sin demandas");
    expect(d.valor.tramos.map((t) => t.sinSismo === true)).toEqual([false, true]);
    const plana = resolver(cubiertaConAcciones(0, true, 2));
    expect(tramos(plana.q, "P5").some((t) => t.sinSismo)).toBe(false);
  });
});

describe("Los medios de la auditoría 4", () => {
  it("A4-7: la cubierta girada, con las coordenadas al milímetro, compila y calcula", () => {
    for (const giro of [30, 17.3, 45]) {
      const f = JSON.parse(JSON.stringify(cubierta({ p: 0.3, giro, vigas: true }), (k, v: unknown) => (typeof v === "number" && k !== "eje1" ? Math.round(v * 1000) / 1000 : v))) as ModeloFisico;
      const c = compilar(f);
      expect(c.diagnosticos.filter((d) => d.severidad === "error").map((d) => d.codigo), `giro ${giro}`).toEqual([]);
      if (c.valido) expect(calcular(c.modelo).valido).toBe(true);
    }
  });

  it("A4-7: un escalón de verdad entre dos faldones sigue siendo un error", () => {
    expect(errores(cubierta({ p: 0.3, escalon: 0.01 })).codigos).toContain("losa/planos-no-casan");
  });

  it("A4-9: el axil de una viga bajo paños de viguetas inclinados tiene valor", () => {
    const { q } = resolver(cargada(cubiertaViguetas({ p: 0.3 })));
    const v = q.viga("VY1");
    if (!v.valido) throw new Error("sin viga");
    expect(v.valor.axilSinValor).toBe(false);
  });

  it("A4-8: el viento del programa en una cubierta de viguetas inclinadas se reparte entre sus nudos", () => {
    const f = { ...cubiertaConAcciones(0.3, true), acciones: { emplazamiento: { ine: "04013", altitud: 20 }, viento: { aspereza: "IV" } } } as ModeloFisico;
    const v = cubiertaViguetas({ p: 0.3 });
    const c = compilar({ ...f, losas: undefined, secciones: v.secciones, panos: v.panos, cargas: [] } as unknown as ModeloFisico);
    if (!c.valido) throw new Error(c.diagnosticos.map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
    const w = c.modelo.casos.find((x) => x.id.startsWith("W+X"))!;
    expect(w.nodales!.length).toBeGreaterThan(20);
    expect(w.nodales!.reduce((a, n) => a + n.f[0], 0)).toBeGreaterThan(0);
  });

  it("A4-10: una carga parcial en un pilar bajo el faldón se queda en su cota", () => {
    const b = cubierta({ p: 0.6 });
    const f = { ...b, casos: [...b.casos, { id: "PIL" }], cargas: [...b.cargas!, { tipo: "pilar", id: "pil", caso: "PIL", pilar: "P5", ejes: "global", q: [1, 0, 0], desde: 0, hasta: 1.5 }] } as ModeloFisico;
    const c = compilar(f);
    if (!c.valido) throw new Error("no compila");
    const r = calcular(c.modelo);
    if (!r.valido) throw new Error("no calcula");
    const k = c.modelo.casos.findIndex((x) => x.id === "PIL");
    let fx = 0;
    for (let n = 0; n < c.modelo.nudos.length; n++) fx += r.casos[k]!.reacciones[6 * n]!;
    expect(-fx).toBeCloseTo(1.5, 9);
  });

  it("A4-13: la barra corta de un pilar partido por una rampa lleva el empotramiento equivalente", () => {
    const c = compilar(rampa({ pilaresLado: true }));
    if (!c.valido) throw new Error("no compila");
    const ultimas = c.modelo.barras!.filter((b) => /\/2$/.test(b.id));
    expect(ultimas.length).toBeGreaterThan(0);
    for (const b of ultimas) {
      expect(b.empotramiento!.j!).toBeGreaterThan(0);
      expect(b.empotramiento!.j!).toBeLessThan(0.3);
    }
  });

  it("A4-6: las franjas tienen estación en la cumbrera, el lado que comparten los dos faldones", () => {
    const { q } = resolver(cargada(cubierta({ p: 0.3 })));
    const r = q.franja("A:X4");
    if (!r.valido) throw new Error("sin franja");
    const e = r.valor.estaciones.find((x) => Math.abs(x.s - L) < 1e-9)!;
    expect([e.tipo, e.lado, e.valido, e.piezas]).toEqual(["apoyo", -1, true, ["B"]]);
  });

  it("A4-12: el metro de un pilar es un metro real a través de la pendiente", () => {
    const { q } = resolver(cargada(cubierta({ p: 0.6 })));
    const fr = q.franjas("A");
    if (!fr.valido) throw new Error("sin franjas");
    // una franja según la horizontal (su ancho va según la pendiente) que pase por un pilar
    for (const f of fr.valor.filter((x) => x.escala && x.escala.n > 1.01)) {
      const r = q.franja(f.id);
      if (!r.valido) continue;
      for (const e of r.valor.estaciones) if (e.ventana) expect((e.ventana[1] - e.ventana[0]) * f.escala!.n).toBeCloseTo(1, 9);
    }
  });
});

describe("A4-11: las cargas lineales, de borde y de viga van por metro real", () => {
  it("al 100 %: la lineal según la pendiente y la de viga pesan √2 por metro en planta; según la horizontal, lo mismo", () => {
    const b = cubierta({ p: 1, vigas: true });
    const caso = (id: string) => ({ id });
    const f = {
      ...b,
      casos: [...b.casos, caso("LIN"), caso("LINH"), caso("BOR"), caso("VG"), caso("VL")],
      cargas: [
        ...b.cargas!,
        { tipo: "lineal", id: "lin", caso: "LIN", planta: "N1", puntos: [[1, 2.5], [5, 2.5]], q: [0, 0, -2] },
        { tipo: "lineal", id: "linh", caso: "LINH", planta: "N1", puntos: [[2, 1], [2, 9]], q: [0, 0, -2] },
        { tipo: "borde", id: "bor", caso: "BOR", losa: "A", q: [0, 0, -3] },
        { tipo: "viga", id: "vl", caso: "VL", viga: "VX1", ejes: "local", q: [0, 0, -10], hasta: L },
        { tipo: "viga", id: "vg", caso: "VG", viga: "VX1", ejes: "global", q: [0, 0, -10] },
      ],
    } as ModeloFisico;
    const c = compilar(f);
    if (!c.valido) throw new Error(c.diagnosticos.map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
    const r = calcular(c.modelo);
    if (!r.valido) throw new Error("no calcula");
    const fz = (id: string) => {
      const k = c.modelo.casos.findIndex((x) => x.id === id);
      let s = 0;
      for (let n = 0; n < c.modelo.nudos.length; n++) s += r.casos[k]!.reacciones[6 * n + 2]!;
      return s;
    };
    expect(fz("LIN")).toBeCloseTo(2 * 4 * Math.SQRT2, 8);
    expect(fz("LINH")).toBeCloseTo(2 * 8, 8);
    // el contorno de A: dos lados según la pendiente (6,15 m en planta) y dos horizontales (12,3 m)
    expect(fz("BOR")).toBeCloseTo(3 * (2 * 6.15 * Math.SQRT2 + 2 * 12.3), 6);
    expect(fz("VL")).toBeCloseTo(10 * L, 6);
    const vl = r.casos[c.modelo.casos.findIndex((x) => x.id === "VL")]!;
    expect(c.modelo.nudos.reduce((s, _, i) => s + vl.reacciones[6 * i]!, 0)).toBeCloseTo(-10 * L, 6);
    expect(fz("VG")).toBeCloseTo(10 * 2 * L * Math.SQRT2, 6);
  });
});

describe("A4-26: el nervio de un reticular inclinado carga su ancho real", () => {
  it("a través de la pendiente, el intereje en planta por lo que crece; según la pendiente, el intereje", () => {
    const b = cubierta({ p: 0.6 });
    const f = cargada({ ...b, losas: b.losas!.map((l) => ({ ...l, espesor: 0.3, reticular: { intereje: 0.8, nervio: 0.12, capa: 0.05, abacosPilares: { lado: 2 } } })) } as ModeloFisico);
    const { q } = resolver(f);
    const d = demandasLosa(q, "A");
    if (!d.valido) throw new Error("sin demandas");
    const k = Math.hypot(1, 0.6);
    const anchos = d.valor.direcciones.map((dir) => new Set(dir.estaciones.filter((e) => e.seccion === "nervio" && Math.abs(e.t1 - e.t0 - 0.8) < 1e-9 && e.tipo === "paso").map((e) => e.ancho.toFixed(6))));
    // una dirección va según la pendiente (ancho horizontal: 0,8) y la otra, a través (0,8·k)
    expect(anchos.map((a) => [...a].join()).sort()).toEqual([(0.8).toFixed(6), (0.8 * k).toFixed(6)].sort());
  });
});

describe("A4-27: el peso esperado cuenta lo que crecen pilares, vigas y muros bajo la cubierta", () => {
  it.each([
    ["sin vigas", () => cubierta({ p: 0.3 })],
    ["con vigas, girada", () => cubierta({ p: 0.3, vigas: true, giro: 30 })],
    ["de viguetas", () => cubiertaViguetas({ p: 0.3 })],
    ["con un muro bajo la cumbrera (el hastial)", () => cubierta({ p: 0.3, muro: true })],
    ["al 60 % con vigas", () => cubierta({ p: 0.6, vigas: true })],
  ] as [string, () => ModeloFisico][])("%s: el esperado es el calculado", (_n, hacer) => {
    const f = hacer();
    const c = compilar(f);
    if (!c.valido) throw new Error("no compila");
    const r = calcular(c.modelo);
    if (!r.valido) throw new Error("no calcula");
    const kG = c.modelo.casos.findIndex((x) => x.id === "G");
    let rz = 0;
    for (let n = 0; n < c.modelo.nudos.length; n++) rz += r.casos[kG]!.reacciones[6 * n + 2]!;
    const esperado = pesoPropioEsperado(f, new Plantas(f)).reduce((s, x) => s + x.esperado, 0);
    expect(Math.abs(esperado / rz - 1)).toBeLessThan(1e-6);
  });
});

/** A, horizontal; B sube desde x = L al 30 %: B empuja a A en la planta. */
function mixta(diafragma?: "ninguno"): ModeloFisico {
  const b = cargada(cubierta({ p: 0.3, ...(diafragma ? { diafragma } : {}) }));
  return { ...b, losas: b.losas!.map((l) => (l.id === "A" ? (({ plano: _p, ...r }) => r)(l) : { ...l, plano: [{ x: L, y: 0 }, { x: 2 * L, y: 0, dz: 0.3 * L }] })) } as ModeloFisico;
}

describe("A4-28: la losa horizontal que recibe el empuje de una inclinada", () => {
  it("con diafragma rígido, su tracción no se calcula y queda pendiente", () => {
    const { c, q } = resolver(mixta());
    expect(c.diagnosticos.map((d) => d.codigo)).toContain("losa/empuje-en-diafragma");
    expect(q.empujeLosa("A")?.modo).toBe("diafragma");
    expect(q.empujeLosa("B")).toBeNull();
    const d = demandasLosa(q, "A");
    if (!d.valido) throw new Error("sin demandas");
    expect(d.valor.empujeEnDiafragma).toMatch(/empuje de un forjado inclinado/);
    expect(d.valor.direcciones.every((dir) => dir.estaciones.every((e) => !e.axil))).toBe(true);
    const { armado } = proponerLosa(d.valor);
    if (!armado) throw new Error("sin propuesta");
    const r = comprobarLosa(d.valor, armadoLosa(armado));
    expect(r.cumple).toBe(false);
    expect(r.pendientes.some((p) => /empuje de un forjado inclinado/.test(p.motivo))).toBe(true);
  });
  it("sin diafragma, sus franjas llevan el axil y se comprueba con su tracción", () => {
    const { q } = resolver(mixta("ninguno"));
    expect(q.empujeLosa("A")?.modo).toBe("membrana");
    const d = demandasLosa(q, "A");
    if (!d.valido) throw new Error("sin demandas");
    expect(d.valor.inclinada).toBe(true);
    expect(d.valor.empujeEnDiafragma).toBeUndefined();
    const tr = Math.max(...d.valor.direcciones.flatMap((dir) => dir.estaciones.map((e) => e.axil?.traccion ?? 0)));
    expect(tr).toBeGreaterThan(50);
    // el ancho de sus franjas no cambia (escala 1)
    const fr = q.franjas("A");
    if (!fr.valido) throw new Error("sin franjas");
    expect(fr.valor.every((f) => f.escala?.d === 1 && f.escala.n === 1)).toBe(true);
  });
  it("una cubierta horizontal no recibe ningún empuje: como antes", () => {
    const { q } = resolver(cargada(cubierta({})));
    expect(q.empujeLosa("A")).toBeNull();
    const fr = q.franjas("A");
    if (!fr.valido) throw new Error("sin franjas");
    expect(fr.valor.every((f) => f.escala === undefined)).toBe(true);
  });
});
