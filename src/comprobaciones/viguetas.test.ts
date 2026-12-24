/**
 * Fase MD2 (`docs/fem3d/madera.md` §7): las viguetas de madera de un forjado.
 *
 *  - un forjado sobre dos muros, a mano: flexión, cortante, las tres flechas y el incendio de su peor vigueta
 *    (la primera, que lleva también la franja hasta el borde libre: 1,5 interejes);
 *  - la misma vigueta puesta como viga suelta con su carga: las mismas filas;
 *  - la carga compartida, lo escrito, el vano continuo, la R por zonas y girar 90°;
 *  - las viguetas de hormigón (`viguetasUN2.test.ts`), y los datos de un paño, que siguen a su paño.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { consultasDe } from "../../validacion/ae/congelar.ts";
import { edificioMadera } from "../../validacion/md/modelos.ts";
import { comprobarArmado } from "../agente/armaduraBase.ts";
import type { Proyecto } from "../agente/proyecto.ts";
import type { ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { aplicar } from "../editor/operaciones.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { comprobarVigas } from "./vigas.ts";
import { comprobarViguetas, ejeVigueta, viguetasDe, type OpcionesViguetas } from "./viguetas.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const relativo = (a: number, b: number) => Math.abs(a - b) / Math.max(1e-12, Math.abs(b));
const [L, T, S, B, H] = [4.5, 0.2, 0.5, 0.1, 0.22];
const [PP, CM, Q] = [0.6, 1, 2];

/** Un forjado de 6 m de ancho sobre dos muros a L m (ejes), y otro igual detrás si `vanos` es 2. */
function sobreMuros(vanos: 1 | 2 = 1, giro = false): ModeloFisico {
  const g = (p: Vec2): Vec2 => (giro ? [-p[1], p[0]] : p);
  const ys = Array.from({ length: vanos + 1 }, (_, i) => i * L);
  const panos = Array.from({ length: vanos }, (_, i) => ({
    id: `F${i + 1}`,
    planta: "N1",
    contorno: ([[0, i * L], [6, i * L], [6, (i + 1) * L], [0, (i + 1) * L]] as Vec2[]).map(g),
    direccion: giro ? 180 : 90,
    intereje: S,
    seccion: "V",
    pp: PP,
  }));
  return {
    plantas: [{ id: "N1", altura: null, diafragma: "ninguno" }, { id: "N0", altura: 3 }],
    materiales: [{ id: "M", tipo: "madera", clase: "C24" }, { id: "HA", tipo: "hormigon", fck: 25 }],
    secciones: [{ id: "V", material: "M", forma: "rectangular", b: B, h: H }],
    muros: ys.map((y, i) => ({ id: `M${i + 1}`, desde: "N0", hasta: "N1", puntos: ([[0, y], [6, y]] as Vec2[]).map(g), espesor: T, material: "HA" })),
    panos,
    casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }, { id: "CM", accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }],
    cargas: panos.flatMap((p) => [
      { tipo: "superficie" as const, id: `cm-${p.id}`, caso: "CM", planta: "N1", pano: p.id, q: [0, 0, -CM] as [number, number, number] },
      { tipo: "superficie" as const, id: `q-${p.id}`, caso: "Q", planta: "N1", pano: p.id, q: [0, 0, -Q] as [number, number, number] },
    ]),
  };
}
function pano(f: ModeloFisico, op: OpcionesViguetas = {}, i = 0) {
  const q = consultasDe(f);
  const r = comprobarViguetas(q, { filas: true, ...op });
  if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos));
  const p = r.valor.panos[i]!;
  return { q, p, r: r.valor, fila: (id: string) => p.filas!.find((x) => x.id === id) };
}

describe("un forjado sobre dos muros, a mano", () => {
  it("flexión, cortante, flechas e incendio de la vigueta que manda", () => {
    const { p, r, fila, q } = pano(sobreMuros(), { incendio: { obra: { resistencia: 30 } } });
    expect(r.resumen).toMatchObject({ panos: 1, viguetas: viguetasDe(q, "F1").length, noCumplen: 1 });
    expect(p.texto).toBe("100 × 220 · C24");
    expect(relativo(p.luz, L - T)).toBeLessThan(1e-9);
    // La primera vigueta y la última llevan 1,5 interejes: el suyo y lo que queda hasta el borde
    const s = 1.5 * S;
    const w = (1.35 * (PP + CM) + 1.5 * Q) * s;
    const k = 0.8 / 1.3;
    const W = (100 * 220 ** 2) / 6;
    expect(relativo(fila("flexion")!.aprovechamiento!, (((w * L ** 2) / 8) * 1e6) / W / (k * 24))).toBeLessThan(1e-6);
    expect(relativo(fila("cortante-z")!.aprovechamiento!, (1.5 * w * (L / 2 - T / 2) * 1e3) / (0.67 * 100 * 220) / (k * 4))).toBeLessThan(1e-6);
    // El borde superior va sujeto por el tablero y no hay momento negativo: no vuelca
    expect(fila("vuelco")).toBeUndefined();
    // La flecha, entre las caras de los muros: la del centro menos la de las caras
    const EI = 11e6 * ((B * H ** 3) / 12);
    const GA = 0.69e6 * (5 / 6) * B * H;
    const u = (q0: number, x: number) => (q0 * x * (L ** 3 - 2 * L * x ** 2 + x ** 3)) / (24 * EI) + (q0 * x * (L - x)) / (2 * GA);
    const d = (q0: number) => u(q0 * s, L / 2) - u(q0 * s, T / 2);
    const luz = L - T;
    expect(relativo(fila("flecha-confort")!.aprovechamiento!, d(Q) / (luz / 350))).toBeLessThan(1e-6);
    expect(relativo(fila("flecha-integridad")!.aprovechamiento!, (d(CM + Q) + 0.6 * d(PP + CM + 0.3 * Q)) / (luz / 400))).toBeLessThan(1e-6);
    expect(relativo(fila("flecha-apariencia")!.aprovechamiento!, (1.6 * d(PP + CM + 0.3 * Q)) / (luz / 300))).toBeLessThan(1e-6);
    // El incendio: tres caras, 30 min a 0,8 mm/min y 7 mm; el tablero deja de sujetarla (la luz y 2h)
    const def = 0.8 * 30 + 7;
    const [bf, hf] = [100 - 2 * def, 220 - def];
    expect(p.incendio!.residual).toEqual({ b: bf, h: hf });
    const Mf = ((PP + CM + 0.5 * Q) * s * L ** 2) / 8;
    const lm = Math.sqrt(24 / ((0.78 * bf ** 2 * 7400) / (hf * (1000 * luz + 2 * hf))));
    const kc = lm <= 1.4 ? 1.56 - 0.75 * lm : 1 / lm ** 2;
    expect(p.incendio!.manda!.id).toBe("vuelco");
    expect(relativo(p.incendio!.manda!.aprovechamiento!, (Mf * 1e6) / ((bf * hf ** 2) / 6) / (1.25 * 24 * kc))).toBeLessThan(1e-6);
    expect(p.incendio!.estado).toBe("necesita-proteccion");
  });

  it("una vigueta interior puesta como viga suelta, con su carga, da las mismas filas", () => {
    // Un paño de una sola vigueta: 1 m de ancho con el intereje de 0,5 (la del medio lleva el metro entero)
    const f = sobreMuros();
    const uno: ModeloFisico = { ...f, panos: [{ ...f.panos![0]!, contorno: [[0, 0], [1, 0], [1, L], [0, L]] }] };
    const a = pano(uno, { incendio: { obra: { resistencia: 30 } } });
    expect(a.p.viguetas).toBe(1);
    const linea = (q0: number): [number, number, number] => [0, 0, -q0];
    const gamma = 420 * 9.80665e-3 * B * H;
    const suelta: ModeloFisico = {
      ...f,
      panos: [],
      vigas: [{ id: "V1", planta: "N1", puntos: [[0.5, 0], [0.5, L]], seccion: "V", liberaciones: { inicio: [false, false, false, false, true, true], fin: [false, false, false, false, true, true] } }],
      cargas: [
        { tipo: "viga", id: "cm", caso: "CM", viga: "V1", ejes: "global", q: linea(CM) },
        { tipo: "viga", id: "q", caso: "Q", viga: "V1", ejes: "global", q: linea(Q) },
      ],
      // La viga pesa sola γ·A: el material, con el peso que da el pp del forjado en un metro
      materiales: [{ id: "M", tipo: "madera", clase: "C24", peso: (PP / gamma) * 420 * 9.80665e-3 }, f.materiales[1]!],
    };
    const r = comprobarVigas(consultasDe(suelta), undefined, undefined, { filas: true, madera: { piezas: { V1: { lcrSup: 0 } } }, incendio: { obra: { resistencia: 30 }, piezas: { V1: { caras: ["inferior", "izquierda", "derecha"] } } } });
    if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos));
    const v = r.valor.vigas[0]!.vanos[0]!;
    const significativas = a.p.filas!.filter((x) => x.aprovechamiento! > 1e-6);
    expect(significativas.length).toBeGreaterThanOrEqual(5);
    for (const x of significativas) expect(relativo(v.filas!.find((y) => y.id === x.id)!.aprovechamiento!, x.aprovechamiento!), x.id).toBeLessThan(1e-6);
    expect(relativo(v.incendio!.manda!.aprovechamiento!, a.p.incendio!.manda!.aprovechamiento!)).toBeLessThan(1e-6);
  });
});

describe("lo demás", () => {
  it("la carga compartida divide las resistencias por 1,1 y no toca las flechas ni el incendio", () => {
    const op: OpcionesViguetas = { incendio: { obra: { resistencia: 30 } } };
    const [a, b] = [pano(sobreMuros(), op), pano(sobreMuros(), { ...op, madera: { piezas: { F1: { cargaCompartida: true } } } })];
    for (const id of ["flexion", "cortante-z"]) expect(relativo(b.fila(id)!.aprovechamiento!, a.fila(id)!.aprovechamiento! / 1.1), id).toBeLessThan(1e-12);
    for (const id of ["flecha-integridad", "flecha-confort", "flecha-apariencia"]) expect(b.fila(id)!.aprovechamiento).toBe(a.fila(id)!.aprovechamiento);
    expect(b.p.incendio!.manda!.aprovechamiento).toBe(a.p.incendio!.manda!.aprovechamiento);
    expect(b.fila("flexion")!.descripcion).toContain("ksys = 1,10");
  });

  it("en dos vanos seguidos cada vigueta se apoya en el muro del medio: las filas de un vano solo", () => {
    const [a, b] = [pano(sobreMuros(2)), pano(sobreMuros())];
    expect(a.fila("vuelco")).toBeUndefined();
    for (const x of b.p.filas!) if ((x.aprovechamiento ?? 0) > 1e-6) expect(relativo(a.fila(x.id)!.aprovechamiento!, x.aprovechamiento!), x.id).toBeLessThan(1e-6);
  });

  it("con las viguetas continuas, el apoyo del medio tiene momento negativo, y el borde inferior vuelca con su luz", () => {
    const f = sobreMuros(2);
    const { p, r, q, fila } = pano({ ...f, panos: f.panos!.map((x) => ({ ...x, continuas: true })) });
    expect(r.panos.map((x) => x.pano)).toEqual(["F1", "F2"]);
    expect(p.vanos).toBe(p.viguetas);
    const w = (1.35 * (PP + CM) + 1.5 * Q) * 1.5 * S;
    const vuelco = fila("vuelco")!;
    expect(vuelco.descripcion).toContain("borde inferior");
    // En la cara del muro del medio: el momento de dos vanos iguales, con el cortante hasta la cara (el pp, como la viga continua)
    const M = -(w * L ** 2) / 8 + ((5 * w * L) / 8) * (T / 2) - (w * (T / 2) ** 2) / 2;
    const Lv = 1000 * (L - T);
    const lm = Math.sqrt(24 / ((0.78 * 100 ** 2 * 7400) / (220 * (Lv + 440))));
    const kc = lm <= 0.75 ? 1 : 1.56 - 0.75 * lm;
    // (los muros se acortan algo bajo la carga y el del medio, más: menos de un 2 %)
    expect(relativo(vuelco.aprovechamiento!, (-M * 1e6) / ((100 * 220 ** 2) / 6) / ((0.8 / 1.3) * 24 * kc))).toBeLessThan(0.02);
    expect(viguetasDe(q, "F2").length).toBe(viguetasDe(q, "F1").length);
  });

  it("la R es la de donde está cada vigueta: una zona que coge parte del forjado manda en las suyas", () => {
    const zona = { id: "Garaje", planta: "N1", contorno: [[3, -1], [7, -1], [7, 5], [3, 5]] as Vec2[], resistencia: 90 as const };
    const { p, q } = pano(sobreMuros(), { incendio: { obra: { resistencia: 30, zonas: [zona] } } });
    expect(p.incendio).toMatchObject({ exigida: 90, origen: "zona", nombre: "Garaje" });
    expect(ejeVigueta(q, p.incendio!.vigueta!)[0]![0]).toBeGreaterThan(2.9);
    // Con un ensayo para las viguetas de la obra, protegidas; y la suya manda
    const e = pano(sobreMuros(), { incendio: { obra: { resistencia: 60, proteccion: { viguetas: { tipo: "ensayo", resistencia: 60 } } } } });
    expect(e.p.incendio!.estado).toBe("protegida");
    expect(pano(sobreMuros(), { incendio: { obra: { resistencia: 60 }, piezas: { F1: { resistencia: 0 } } } }).p.incendio).toBeUndefined();
  });

  it("girado 90°, lo mismo", () => {
    const [a, b] = [pano(sobreMuros()), pano(sobreMuros(1, true))];
    for (const x of a.p.filas!) if (x.aprovechamiento! > 1e-6) expect(relativo(b.fila(x.id)!.aprovechamiento!, x.aprovechamiento!), x.id).toBeLessThan(1e-6);
  });

  it("las de hormigón, sin armado en el proyecto, no cumplen; pedir algo que no es un forjado es un error", () => {
    const f = sobreMuros();
    const h: ModeloFisico = { ...f, secciones: [{ id: "V", material: "HA", forma: "T", h: 0.3, bf: S, hf: 0.05, bw: 0.12 }] };
    const q = consultasDe(h);
    expect(comprobarViguetas(q)).toMatchObject({ valido: true, valor: { panos: [{ pano: "F1", origen: "sin-armado", cumple: false }] } });
    expect(comprobarViguetas(q, { ids: ["M1"] }).valido).toBe(false);
  });

  it("lo escrito de un paño vale, sigue al paño al renombrarlo y se va con él; ksys, sólo en viguetas", () => {
    const f = edificioMadera();
    const armado = { madera: { F1: { cargaCompartida: true, claseServicio: 2 as const } }, incendio: { F1: { resistencia: 60 as const } } };
    expect(comprobarArmado(armado, f)).toEqual([]);
    expect(comprobarArmado({ madera: { S1: { cargaCompartida: true } } }, f).map((d) => d.codigo)).toEqual(["armado/madera"]);
    const p: Proyecto = { esquema: "concreta-fem/proyecto@1", modelo: f, armado };
    const r = aplicar(p, { op: "cambiar", coleccion: "panos", id: "F1", objeto: { ...f.panos![0]!, id: "FORJ" } as never });
    if (!r.ok) throw new Error(JSON.stringify(r.errores));
    expect(r.proyecto.armado).toEqual({ madera: { FORJ: armado.madera.F1 }, incendio: { FORJ: armado.incendio.F1 } });
  });
});
