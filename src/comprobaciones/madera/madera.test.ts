/**
 * Fases MD e IN (`docs/fem3d/madera.md` §5): las comprobaciones de madera y su incendio.
 *
 *  - la tabla de módulos y densidades, la del catálogo de Concreta;
 *  - la sección, con flexión en un solo plano, idéntica a `calcTimberFrameMember` de Concreta; en los dos
 *    ejes, con torsión, vuelco e incendio, frente a un oráculo aparte en Python (`validacion/md/`);
 *  - una viga biapoyada, a mano, de la carga a cada fila; y su incendio;
 *  - el edificio de `validacion/md/modelos.ts` entero.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { consultasDe } from "../../../validacion/ae/congelar.ts";
import { edificioMadera } from "../../../validacion/md/modelos.ts";
import { compilar } from "../../compilador/compilar.ts";
import type { Consultas } from "../../compilador/consultas.ts";
import type { ModeloFisico } from "../../compilador/fisico.ts";
import { iniciarNucleo } from "../../nucleo/index.ts";
import { CLASES_MADERA } from "../../secciones/madera.ts";
import { comprobarBarras } from "../barras.ts";
import { getKmod, getTimberGrade, TIMBER_GRADES, type LoadDurationClass } from "../concreta/data/timberGrades.ts";
import { calcTimberFrameMember } from "../concreta/lib/calculations/timberFrameMember.ts";
import type { CaraPieza, Proteccion } from "../incendio/datos.ts";
import { exigenciaDe } from "../incendio/exigencia.ts";
import { comprobarPilares } from "../pilares.ts";
import { comprobarVigas } from "../vigas.ts";
import { flechasMadera } from "./comprobar.ts";
import { kFi, seccionResidual } from "./incendio.ts";
import { factoresMadera, type PiezaMadera } from "./pieza.ts";
import { FILAS_MADERA, prepararSeccion } from "./seccion.ts";

const RAIZ = join(import.meta.dirname, "..", "..", "..");
beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const relativo = (a: number, b: number) => Math.abs(a - b) / Math.max(1e-12, Math.abs(b));

describe("el catálogo", () => {
  it("los módulos y la densidad de cada clase son los de Concreta", () => {
    expect(Object.keys(CLASES_MADERA).sort()).toEqual(TIMBER_GRADES.map((g) => g.id).sort());
    for (const g of TIMBER_GRADES) expect(CLASES_MADERA[g.id as keyof typeof CLASES_MADERA], g.id).toEqual({ E: g.E0_mean, G: g.G_mean, rho: g.rho_mean });
  });
});

describe("la sección", () => {
  it("con flexión en un solo plano, lo mismo que la barra de Concreta", () => {
    let n = 0;
    for (const [id, b, h] of [["C24", 80, 180], ["GL28h", 140, 480], ["D30", 120, 120]] as const)
      for (const Lm of [1.2, 3.5, 7])
        for (const dur of ["permanent", "medium", "instantaneous"] as LoadDurationClass[])
          for (const [N, M, V] of [[-30, 6, 9], [25, -4, 3], [0, 8, 12], [-12, 0, 0]] as const) {
            const g = getTimberGrade(id)!;
            const r = calcTimberFrameMember({ section: { gradeId: id, b, h, serviceClass: 2 }, Lef_y: Lm, Lef_z: Lm / 2, Lltb: Lm / 2, loadDuration: dur, N, M: Math.abs(M), V });
            const s = prepararSeccion({ grado: g, b, h, Lky: 1000 * Lm, Lkz: 500 * Lm, lcrSup: 500 * Lm, lcrInf: 500 * Lm });
            const u = s.evaluar([N, 0, V, 0, M, 0], getKmod(dur, 2) / r.gammaM);
            const fila = (x: (typeof FILAS_MADERA)[number]) => u[FILAS_MADERA.indexOf(x)]!;
            const suya = (x: string) => r.checks.find((c) => c.id === x)?.utilization;
            const pares: [string, (typeof FILAS_MADERA)[number]][] = [["shear", "cortante-z"], ["comb-623", "pandeo-y"], ["comb-624", "pandeo-z"], ["comb-635", "vuelco"], ["tension-bending", "flexotraccion"], ["bending", "flexion"], ["ltb", "vuelco"]];
            for (const [a, mia] of pares) {
              const x = suya(a);
              if (x === undefined) continue;
              // Con λrel ≤ 0,3 en los dos planos el DB no pide el pandeo: basta la sección (6.2.3)
              if ((mia === "pandeo-y" || mia === "pandeo-z") && s.lambdaRelY <= 0.3 && s.lambdaRelZ <= 0.3) continue;
              expect(relativo(fila(mia), x), `${id} ${b}×${h} L${Lm} ${dur} N${N} ${a}`).toBeLessThan(1e-12);
              n++;
            }
          }
    expect(n).toBeGreaterThan(200);
  });

  type Caso = { clase: string; b: number; h: number; Lky: number; Lkz: number; lcrSup: number; lcrInf: number; e: number[]; k: number; filas: Record<string, number> };
  type CasoIncendio = { clase: string; b: number; h: number; caras: 3 | 4; proteccion: Proteccion | null; t: number; def_: number; br: number; hr: number; L?: number; e?: number[]; filas?: Record<string, number> };
  const oraculo = JSON.parse(readFileSync(join(import.meta.dirname, "..", "__fixtures__", "oraculo-madera.json"), "utf8")) as {
    seccion: Caso[];
    incendio: CasoIncendio[];
    fluencia: { E: number; G: number; b: number; h: number; L: number; pp: number; cm: number; q: number; psi2: number; clases: Record<string, { integridad: number; confort: number; apariencia: number }> };
  };
  // El módulo resistente a torsión del programa es una aproximación de la serie que usa el oráculo
  const tolerancia = (id: string) => (id.includes("torsion") ? 4e-3 : 1e-12);
  const comparar = (u: Float64Array, filas: Record<string, number>, que: string) => {
    expect(FILAS_MADERA.filter((_, i) => !Number.isNaN(u[i]!)).sort(), que).toEqual(Object.keys(filas).sort());
    for (const [id, x] of Object.entries(filas)) expect(relativo(u[FILAS_MADERA.indexOf(id as never)]!, x), `${que}: ${id}`).toBeLessThan(tolerancia(id));
  };

  it("en los dos ejes, con torsión y vuelco, lo del oráculo", () => {
    for (const c of oraculo.seccion) comparar(prepararSeccion({ grado: getTimberGrade(c.clase)!, b: c.b, h: c.h, Lky: c.Lky, Lkz: c.Lkz, lcrSup: c.lcrSup, lcrInf: c.lcrInf }).evaluar(c.e, c.k), c.filas, JSON.stringify([c.clase, c.b, c.h, c.lcrSup, c.lcrInf, c.e]));
  });

  it("la que queda tras el incendio, con tres y cuatro caras y con protección, la del oráculo", () => {
    const caras: Record<3 | 4, CaraPieza[]> = { 3: ["inferior", "izquierda", "derecha"], 4: ["superior", "inferior", "izquierda", "derecha"] };
    for (const c of oraculo.incendio) {
      const p: PiezaMadera = { grado: getTimberGrade(c.clase)!, b: c.b, h: c.h, texto: "" };
      const que = JSON.stringify([c.clase, c.caras, c.proteccion, c.t]);
      const r = seccionResidual(p, c.t, caras[c.caras], c.proteccion);
      // El oráculo integra la velocidad en 20 000 pasos
      expect(Math.abs(r.def - c.def_), que).toBeLessThan(0.02);
      if (!c.filas) continue;
      comparar(prepararSeccion({ grado: p.grado, b: c.br, h: c.hr, Lky: c.L!, Lkz: c.L!, lcrSup: c.L!, lcrInf: c.L!, kfi: kFi(p) }).evaluar(c.e!, 1), c.filas, que);
    }
  });

  it("las tres flechas con su fluencia, las del oráculo", () => {
    const o = oraculo.fluencia;
    const [I, Av] = [(o.b * o.h ** 3) / 12, (5 / 6) * o.b * o.h];
    const d1 = (5 * o.L ** 4) / (384 * o.E * I) + o.L ** 2 / (8 * o.G * Av) / 1; // mm por N/mm
    const c = (comb: string, q: number) => ({ comb, relativa: [0, (q * d1) / 1000, 0], momento: 1 });
    const f = { luz: o.L / 1000, voladizo: null, s: [0, o.L / 2000, o.L / 1000], cuasipermanente: [c("cp", o.pp + o.cm + o.psi2 * o.q)], caracteristica: [c("g", o.pp + o.cm), c("c", o.pp + o.cm + o.q)], pesoPropio: c("pp", o.pp), permanente: c("g", o.pp + o.cm) };
    for (const [cs, x] of Object.entries(o.clases)) {
      const kdef = { 1: 0.6, 2: 0.8, 3: 2 }[cs as "1"]!;
      const r = flechasMadera(f, kdef, 400);
      const L = o.L;
      expect(relativo(r[0]!.fila.utilization, x.integridad / (L / 400)), cs).toBeLessThan(1e-12);
      expect(relativo(r[1]!.fila.utilization, x.confort / (L / 350)), cs).toBeLessThan(1e-12);
      expect(relativo(r[2]!.fila.utilization, x.apariencia / (L / 300)), cs).toBeLessThan(1e-12);
    }
  });
});

/** Una viga de L m sobre dos apoyos puntuales, con CM y Q (uso A) uniformes. */
function biapoyada(L: number, b: number, h: number, cm: number, q: number, extra: Partial<ModeloFisico> = {}): ModeloFisico {
  return {
    plantas: [{ id: "N1", altura: null, diafragma: "ninguno" }, { id: "N0", altura: 3 }],
    materiales: [{ id: "M", tipo: "madera", clase: "C24" }],
    secciones: [{ id: "V", material: "M", forma: "rectangular", b, h }],
    apoyos: [
      { id: "A1", planta: "N1", x: 0, y: 0, coartados: [true, true, true, true, false, false] },
      { id: "A2", planta: "N1", x: L, y: 0, coartados: [false, true, true, true, false, false] },
    ],
    vigas: [{ id: "V1", planta: "N1", puntos: [[0, 0], [L, 0]], seccion: "V" }],
    casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }, { id: "CM", accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }],
    cargas: [
      { tipo: "viga", id: "cm", caso: "CM", viga: "V1", ejes: "global", q: [0, 0, -cm] },
      { tipo: "viga", id: "q", caso: "Q", viga: "V1", ejes: "global", q: [0, 0, -q] },
    ],
    ...extra,
  };
}
const vano = (q: Consultas, op: Parameters<typeof comprobarVigas>[3] = {}) => {
  const r = comprobarVigas(q, undefined, undefined, { filas: true, ...op });
  if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos));
  return { v: r.valor.vigas[0]!.vanos[0]!, fila: (id: string) => r.valor.vigas[0]!.vanos[0]!.filas!.find((f) => f.id === id)!, r: r.valor };
};

describe("una viga biapoyada, a mano", () => {
  const [L, b, h, cm, qk] = [7, 0.12, 0.28, 0.8, 1.2];
  it("flexión, vuelco, cortante, flechas e incendio", () => {
    const q = consultasDe(biapoyada(L, b, h, cm, qk));
    const { v, fila, r } = vano(q, { incendio: { obra: { resistencia: 30 } } });
    expect(v.origen).toBe("madera");
    expect(v.texto).toBe("120 × 280 · C24");
    expect(r.resumen.madera).toBe(1);
    const g = 420 * 9.80665e-3 * b * h;
    const p = 1.35 * (g + cm) + 1.5 * qk;
    const M = (p * L ** 2) / 8;
    const k = 0.8 / 1.3;
    const W = (120 * 280 ** 2) / 6;
    expect(relativo(fila("flexion").aprovechamiento!, (M * 1e6) / W / (k * 24))).toBeLessThan(1e-6);
    expect(fila("flexion").comb).toMatch(/^ELU-PT/);
    // El vuelco, con la luz y 2h (no hay forjado)
    const Lv = L * 1000;
    const lm = Math.sqrt(24 / ((0.78 * 120 ** 2 * 7400) / (280 * (Lv + 560))));
    const kc = lm <= 0.75 ? 1 : 1.56 - 0.75 * lm;
    expect(lm).toBeGreaterThan(0.75);
    expect(relativo(fila("vuelco").aprovechamiento!, (M * 1e6) / W / (k * 24 * kc))).toBeLessThan(1e-6);
    const V = (p * L) / 2;
    expect(relativo(fila("cortante-z").aprovechamiento!, (1.5 * V * 1e3) / (0.67 * 120 * 280) / (k * 4))).toBeLessThan(1e-6);
    // Las flechas, con la fluencia de la clase de servicio 1
    const EI = 11e6 * ((b * h ** 3) / 12);
    const d = (w: number, l: number) => (5 * w * l ** 4) / (384 * EI) + (w * l ** 2) / (8 * 0.69e6 * (5 / 6) * b * h);
    expect(relativo(fila("flecha-confort").aprovechamiento!, d(qk, L) / (L / 350))).toBeLessThan(1e-6);
    expect(relativo(fila("flecha-integridad").aprovechamiento!, (d(cm + qk, L) + 0.6 * d(g + cm + 0.3 * qk, L)) / (L / 400))).toBeLessThan(1e-6);
    expect(relativo(fila("flecha-apariencia").aprovechamiento!, (1.6 * d(g + cm + 0.3 * qk, L)) / (L / 300))).toBeLessThan(1e-6);
    // El incendio: G + ψ1·Q (0,5), cuatro caras, 30 min a 0,8 mm/min y 7 mm, sin γM ni kmod y con kfi = 1,25
    const def = 0.8 * 30 + 7;
    const [bf, hf] = [120 - 2 * def, 280 - 2 * def];
    const Mf = ((g + cm + 0.5 * qk) * L ** 2) / 8;
    const lf = Math.sqrt(24 / ((0.78 * bf ** 2 * 7400) / (hf * (Lv + 2 * hf))));
    const kf = lf <= 1.4 ? 1.56 - 0.75 * lf : 1 / lf ** 2;
    expect(v.incendio!.residual).toEqual({ b: bf, h: hf });
    expect(v.incendio!.manda!.id).toBe("vuelco");
    expect(relativo(v.incendio!.manda!.aprovechamiento!, (Mf * 1e6) / ((bf * hf ** 2) / 6) / (1.25 * 24 * kf))).toBeLessThan(1e-6);
    // Aparte del «cumple»
    expect(v.incendio!.estado).toBe(v.incendio!.manda!.aprovechamiento! <= 1 ? "cumple" : "necesita-proteccion");
    expect(v.cumple).toBe(v.filas!.every((f) => f.estado !== "fail"));
  });

  it("sin ninguna R escrita no hay incendio, y la clase de servicio, los β y los arriostramientos escritos mandan", () => {
    const q = consultasDe(biapoyada(L, b, h, cm, qk));
    const base = vano(q);
    expect(base.v.incendio).toBeUndefined();
    const s3 = vano(q, { madera: { obra: { claseServicio: 3 } } });
    expect(s3.fila("flexion").aprovechamiento! / base.fila("flexion").aprovechamiento!).toBeCloseTo(0.8 / 0.65, 10);
    const suya = vano(q, { madera: { obra: { claseServicio: 3 }, piezas: { V1: { claseServicio: 1, lcrSup: 0 } } } });
    expect(suya.fila("flexion").aprovechamiento).toBe(base.fila("flexion").aprovechamiento);
    expect(suya.fila("vuelco")).toBeUndefined();
  });

  it("con un revestimiento ensayado manda el ensayo, y con placa de yeso llega", () => {
    const q = consultasDe(biapoyada(L, b, h, cm, qk));
    const con = (proteccion: Proteccion | null, resistencia: 60 | 90 = 60) => vano(q, { incendio: { obra: { resistencia, proteccion: { vigas: { tipo: "ensayo", resistencia: 60 } } }, ...(proteccion ? { piezas: { V1: { proteccion } } } : {}) } }).v.incendio!;
    expect(con(null)).toMatchObject({ estado: "protegida", llega: 60 });
    expect(con(null, 90)).toMatchObject({ estado: "necesita-proteccion", llega: 60 });
    const sin = vano(q, { incendio: { obra: { resistencia: 60 } } }).v.incendio!;
    expect(sin.estado).toBe("necesita-proteccion");
    expect(sin.texto).toMatch(/placa de yeso/);
    const placa = Number(/([\d,]+) mm de placa/.exec(sin.texto)![1]!.replace(",", "."));
    expect(con({ tipo: "yeso", espesor: placa })).toMatchObject({ estado: "protegida" });
  });
});

describe("de dónde sale la R", () => {
  const m = edificioMadera();
  const izquierda = { id: "Garaje", planta: "P1", contorno: [[-1, -1], [4, -1], [4, 6], [-1, 6]] as [number, number][], resistencia: 120 as const };
  it("manda lo más concreto: la pieza, la zona, la planta y la obra", () => {
    const obra = { resistencia: 30 as const, plantas: { P1: 60 as const } };
    expect(exigenciaDe(m, undefined, "CUB-X0")).toBeNull();
    expect(exigenciaDe(m, { obra }, "CUB-X0")).toEqual({ resistencia: 30, origen: "obra" });
    expect(exigenciaDe(m, { obra }, "P1-X0")).toEqual({ resistencia: 60, origen: "planta", nombre: "P1" });
    // Un tramo de pilar, de la planta a la que llega
    expect(exigenciaDe(m, { obra }, "S1", { planta: "P1" })!.resistencia).toBe(60);
    expect(exigenciaDe(m, { obra }, "S1", { planta: "CUB" })!.resistencia).toBe(30);
    // Una barra, de la más alta de las dos
    expect(exigenciaDe(m, { obra }, "D1")!.nombre).toBe("P1");
    expect(exigenciaDe(m, { obra, piezas: { "P1-X0": { resistencia: 0 } } }, "P1-X0")).toEqual({ resistencia: 0, origen: "pieza" });
  });
  it("una zona vale para lo de dentro; lo que va por su borde o la cruza, la mayor", () => {
    const de = (zona: 30 | 120, id: string, t?: { desde: number; hasta: number }) => exigenciaDe(m, { obra: { resistencia: 60, zonas: [{ ...izquierda, resistencia: zona }] } }, id, t)!;
    expect(de(120, "P1-Y0")).toEqual({ resistencia: 120, origen: "zona", nombre: "Garaje" });
    expect(de(30, "P1-Y0").resistencia).toBe(30); // en la fachada: fuera no hay nada
    expect(de(120, "P1-Y1").resistencia).toBe(120); // por el borde de la zona
    expect(de(30, "P1-Y1").resistencia).toBe(60);
    expect(de(120, "P1-Y2").resistencia).toBe(60);
    expect(de(120, "P1-X0", { desde: 0, hasta: 4 }).resistencia).toBe(120);
    expect(de(30, "P1-X0", { desde: 0, hasta: 4 }).resistencia).toBe(30);
    expect(de(120, "P1-X0", { desde: 4, hasta: 8 }).resistencia).toBe(60);
    expect(de(120, "CUB-Y0").resistencia).toBe(60); // la zona es de otra planta
  });
});

describe("el edificio de madera", () => {
  it("compila sin diafragma, sin los modificadores del hormigón y con las viguetas apoyadas", () => {
    const c = compilar(edificioMadera());
    if (!c.valido) throw new Error(JSON.stringify(c.diagnosticos));
    expect((c.modelo.restricciones ?? []).filter((r) => r.tipo === "diafragma")).toEqual([]);
    expect(c.modelo.barras!.filter((b) => b.modificadores)).toEqual([]);
    const viguetas = c.modelo.barras!.filter((b) => b.id.startsWith("F1:"));
    expect(viguetas.length).toBeGreaterThan(10);
    for (const b of viguetas) expect(b.liberaciones).toEqual({ i: [false, false, false, true, true, true], j: [false, false, false, false, true, true] });
    // Escrito, el diafragma manda
    const f = edificioMadera();
    f.plantas = f.plantas.map((p) => (p.id === "P1" ? { ...p, diafragma: "rigido" } : p));
    const d = compilar(f);
    expect(d.valido && (d.modelo.restricciones ?? []).filter((r) => r.tipo === "diafragma").length).toBe(1);
  });

  it("todas las piezas se comprueban: con la R de cada una, y girado 90°, lo mismo", () => {
    const op = { filas: true, incendio: { obra: { resistencia: 30 as const, plantas: { P1: 60 as const } } } };
    const todo = (m: ModeloFisico) => {
      const q = consultasDe(m);
      const [p, v, b] = [comprobarPilares(q, undefined, undefined, op), comprobarVigas(q, undefined, undefined, op), comprobarBarras(q, op)];
      if (!p.valido || !v.valido || !b.valido) throw new Error("no se comprueba");
      expect(p.valor.resumen).toMatchObject({ madera: 12, sinArmado: 0 });
      expect(v.valor.resumen).toMatchObject({ madera: 14, sinArmado: 0 });
      expect(b.valor.barras.every((x) => x.origen === "madera")).toBe(true);
      // Ni el recubrimiento ni las reglas de armado del hormigón tienen nada que decir
      expect([...p.diagnosticos, ...v.diagnosticos].map((d) => d.codigo)).toEqual([]);
      const partes = [...p.valor.pilares.flatMap((x) => x.tramos.map((t) => ({ id: `${x.pilar}/${t.planta}`, t }))), ...v.valor.vigas.flatMap((x) => x.vanos.map((t) => ({ id: `${x.viga}/${t.vano}`, t }))), ...b.valor.barras.map((t) => ({ id: t.barra, t }))];
      for (const x of partes) {
        expect(x.t.pendientes, x.id).toEqual([]);
        expect(x.t.incendio!.exigida, x.id).toBe(/P1|D1|T1/.test(x.id) ? 60 : 30);
      }
      return new Map(partes.map((x) => [x.id, x.t]));
    };
    const a = todo(edificioMadera());
    const f = edificioMadera();
    const g = ([x, y]: readonly [number, number]): [number, number] => [-y, x];
    const girado: ModeloFisico = {
      ...f,
      pilares: f.pilares!.map((p) => ({ ...p, x: -p.y, y: p.x, giro: 90 })),
      vigas: f.vigas!.map((v) => ({ ...v, puntos: v.puntos.map(g) })),
      panos: f.panos!.map((p) => ({ ...p, contorno: p.contorno.map(g), direccion: p.direccion + 90 })),
      barras: f.barras!.map((b) => ({ ...b, inicio: { ...b.inicio, x: -b.inicio.y, y: b.inicio.x }, fin: { ...b.fin, x: -b.fin.y, y: b.fin.x } })),
      casos: f.casos.map((c) => (c.accion?.tipo === "W" ? { ...c, accion: { ...c.accion, direccion: c.accion.direccion === "X" ? "Y" : "X" } } : c)),
      cargas: f.cargas!.map((c) => (c.tipo === "puntual" ? { ...c, x: -c.y, y: c.x, F: [-c.F![1], c.F![0], c.F![2]] as [number, number, number] } : c)),
    };
    const b = todo(girado);
    for (const [id, x] of a) {
      const y = b.get(id)!;
      expect(relativo(y.aprovechamiento!, x.aprovechamiento!), id).toBeLessThan(5e-3);
      expect(y.incendio!.estado, id).toBe(x.incendio!.estado);
    }
  });

  it("con el sismo del programa, γM = 1 y kmod de instantánea", () => {
    const f = edificioMadera();
    f.plantas = f.plantas.map((p) => (p.id === "C" ? p : { ...p, diafragma: "rigido" }));
    f.casos = f.casos.filter((c) => c.accion?.tipo !== "W");
    f.cargas = f.cargas!.filter((c) => c.caso !== "WX" && c.caso !== "WY");
    f.acciones = { sismo: { ab: 0.16, K: 1, terreno: "II", mu: 2 } };
    const q = consultasDe(f);
    const cs = q.combinaciones({ situaciones: ["ELU-SIS", "ELU-PT"] });
    if (!cs.valido) throw new Error("sin combinaciones");
    const factor = factoresMadera(q, getTimberGrade("GL24h")!, 1);
    const sis = cs.valor.find((c) => c.situacion === "ELU-SIS")!;
    expect(factor(sis.id)).toEqual({ kmod: 1.1, gammaM: 1, duracion: "instantanea" });
    expect(factor(cs.valor.find((c) => c.situacion === "ELU-PT")!.id).gammaM).toBe(1.25);
    const r = comprobarPilares(q, undefined, undefined, { filas: true });
    expect(r.valido && r.valor.pilares.some((p) => p.tramos.some((t) => t.filas!.some((x) => x.comb.startsWith("ELU-SIS") && x.pesimos)))).toBe(true);
  });
});
