/**
 * Las escaleras ligeras, de madera o metálicas (`docs/fem3d/escaleras.md` §17): cargan el edificio con su peso, no lo
 * rigidizan, no se comprueban ni se arman, y se dibujan con sus zancas y sus peldaños.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { alzadoEscalera, primitivasEscalera } from "../agente/render/escalera.ts";
import { armadoPropuestoEscaleras, comprobarEscaleras } from "../comprobaciones/escaleras.ts";
import { conPeldanos, datosEscalera, proponeDeslizar, tipoPropuesto } from "../editor/escaleras.ts";
import { DEF_TABLAS, contexto, filaConValor } from "../editor/tablas.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { listaDetalles } from "../planos/detalles/catalogo.ts";
import { escalerasPlano } from "../planos/escaleras.ts";
import { piezasEscaleras } from "../visor/solido.ts";
import { compilar } from "./compilar.ts";
import { Consultas } from "./consultas.ts";
import { calcularEscalera } from "./escaleras.ts";
import { unidas } from "./escaleraSismo.ts";
import type { ApoyoRellano, Escalera, ModeloFisico, Vec2 } from "./fisico.ts";
import { volumenesEscalera } from "./plantaEscalera.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const rect = (x0: number, x1: number, y0: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const ES: Escalera = {
  id: "ES1", desde: "P0", hasta: "P1", forma: "U", inicio: [3.5, 5], direccion: 270, giro: "izquierda", ancho: 1, ojo: 0, huella: 0.28, tabicas: [9, 9],
  canto: 0.25, material: "C24", peso: 0.5, rellano: { en: "fondo", apoyo: "pies" }, solado: 0.2, uso: 3, bordes: { derecho: { tipo: "barandilla", peso: 0.5 } },
};
/** Una planta de viguetas de madera con el hueco de la escalera, sus brochales y su cabecero en y = 5,1. */
function casa(e: Partial<Escalera> = {}, mas: Partial<ModeloFisico> = {}): ModeloFisico {
  const v = (id: string, a: Vec2, b: Vec2) => ({ id, planta: "P1", puntos: [a, b], seccion: "VM" });
  return {
    plantas: [{ id: "P1", altura: null }, { id: "P0", altura: 3 }],
    materiales: [{ id: "HA-30", tipo: "hormigon", fck: 30 }, { id: "C24", tipo: "madera", clase: "C24" }, { id: "S275", tipo: "acero" }],
    secciones: [{ id: "p", material: "HA-30", forma: "rectangular", b: 0.3, h: 0.3 }, { id: "VG", material: "C24", forma: "rectangular", b: 0.1, h: 0.24 }, { id: "VM", material: "C24", forma: "rectangular", b: 0.2, h: 0.4 }],
    pilares: ([[0, 0], [9, 0], [0, 6], [9, 6]] as Vec2[]).map(([x, y], i) => ({ id: `C${i + 1}`, x, y, desde: "P0", hasta: "P1", seccion: "p" })),
    vigas: [v("V1", [0, 0], [9, 0]), v("V2", [0, 6], [9, 6]), v("V3", [0, 0], [0, 6]), v("V4", [9, 0], [9, 6]), v("BR1", [2.9, 0], [2.9, 6]), v("BR2", [5.1, 0], [5.1, 6]), v("BR3", [2.9, 5.1], [5.1, 5.1]), v("BR4", [2.9, 1.7], [5.1, 1.7])],
    panos: [{ id: "F1", planta: "P1", contorno: rect(0, 9, 0, 6), huecos: [rect(2.9, 5.1, 1.7, 5.1)], direccion: 90, seccion: "VG", pp: 0.5, intereje: 0.6 }],
    casos: [{ id: "PP", pesoPropio: true, accion: { tipo: "G" } }, { id: "CM", accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }],
    escaleras: [{ ...ES, ...e }],
    ...mas,
  } as unknown as ModeloFisico;
}
const una = (m: ModeloFisico) => {
  const r = calcularEscalera(m, m.escaleras![0]!);
  if (!r.ok) throw new Error(r.problemas.map((x) => x.mensaje).join("\n"));
  return r.valor;
};
const mala = (m: ModeloFisico) => {
  const r = calcularEscalera(m, m.escaleras![0]!);
  return r.ok ? "" : r.problemas.map((x) => x.mensaje).join("\n");
};
function calculado(f: ModeloFisico) {
  const c = compilar(f);
  if (!c.valido) throw new Error(c.diagnosticos.filter((d) => d.severidad === "error").map((d) => d.mensaje).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return { c, r, q: new Consultas(f, c, r.casos, {}, r.modal) };
}
const vertical = (f: ModeloFisico) => calculado(f).r.casos.map((x) => x.reacciones.reduce((s, y, i) => (i % 6 === 2 ? s + y : s), 0));

describe("lo que carga", () => {
  it("su peso, en planta y en el caso del peso propio; el resto, como siempre", () => {
    const v = una(casa());
    const [L, b] = [2 * 8 * 0.28, 1];
    const rellano = 1 * 2;
    const total = v.pisos[0]!.total;
    expect(total[0]).toBeCloseTo(0.5 * (L * b + rellano), 9);
    // La barandilla: por fuera de los dos tramos y rodeando el rellano
    expect(total[1]).toBeCloseTo(0.2 * (L * b + rellano) + 0.5 * (L + 2 * 1 + 2 * 1), 9);
    expect(total[2]).toBeCloseTo(3 * (L * b + rellano), 9);
  });

  it.each<[string, ApoyoRellano]>([["pies derechos", { en: "fondo", apoyo: "pies" }], ["pies derechos a los lados", { en: "lados", apoyo: "pies" }], ["un murete", { en: "fondo", apoyo: "murete", espesor: 0.12, material: "HA-30" }]])("sobre %s, lo que no va al terreno va al cabecero, y todo baja", (_, rellano) => {
    const m = casa({ rellano });
    const v = una(m);
    expect(new Set(v.cargas.map((c) => c.tipo === "viga" && c.viga))).toEqual(new Set(["BR3"]));
    const alTerreno = [0, 1, 2].map((k) => v.murete.reduce((s, w) => s + w.largo * w.porRellano[0]![k]!, 0) + v.arranque!.porMetro[k]! * 1);
    const alEdificio = ["PP", "CM", "Q"].map((k) => v.cargas.filter((c) => c.caso === k).reduce((s, c) => s + (c.tipo === "viga" ? -c.q[2] * (c.hasta! - c.desde!) : 0), 0));
    v.pisos[0]!.total.forEach((x, k) => expect(alTerreno[k]! + alEdificio[k]!).toBeCloseTo(x, 9));
    const [con, sin] = [vertical(m), vertical({ ...m, escaleras: [] })];
    alEdificio.forEach((x, k) => expect(con[k]! - sin[k]!).toBeCloseTo(x, 6));
    // Los pies derechos no pesan aparte: van en el peso de la escalera
    if (rellano.apoyo === "pies") for (const w of v.murete) expect(w.porMetro).toEqual(w.porRellano[0]);
  });

  it("lo dice en las hipótesis, y no avisa del sismo ni lo rigidiza", () => {
    const m = casa({}, { acciones: { sismo: { ab: 0.1, K: 1, terreno: "II", mu: 2 } } } as never);
    const c = compilar(m);
    if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
    expect(c.hipotesis.join()).toMatch(/ES1 es una escalera ligera .*sólo carga el edificio/);
    expect(c.diagnosticos.map((d) => d.codigo)).not.toContain("escalera/sismo");
    expect(unidas([una(m)])).toEqual([]);
  });
});

describe("lo que no vale", () => {
  it.each<[string, Partial<Escalera>, RegExp]>([
    ["sin su peso", { peso: undefined }, /es de madera: falta lo que pesan su estructura y sus peldaños/],
    ["metálica sin su peso", { peso: undefined, material: "S275" }, /es metálica: falta/],
    ["de hormigón con peso", { material: "HA-30", rellano: { en: "fondo", apoyo: "murete", espesor: 0.12, material: "HA-30" } }, /una escalera de hormigón la pesa el programa/],
    ["de hormigón sobre pies derechos", { material: "HA-30", peso: undefined }, /no apoya en pies derechos/],
  ])("%s", (_, e, mensaje) => {
    const m = casa();
    const x: Record<string, unknown> = { ...ES, ...e };
    for (const k of Object.keys(x)) if (x[k] === undefined) delete x[k];
    expect(mala({ ...m, escaleras: [x as unknown as Escalera] })).toMatch(mensaje);
  });
});

describe("no se comprueba", () => {
  it("ni se arma, y lo dice, con lo que llega al terreno", () => {
    const m = casa();
    const { q } = calculado(m);
    const r = comprobarEscaleras(q, undefined, undefined, { proponer: true, filas: true, incendio: true });
    if (!r.valido) throw new Error("no");
    expect(r.valor.escaleras).toMatchObject([{ escalera: "ES1", origen: "no-aplica", cumple: false, aprovechamiento: null, filas: [] }]);
    expect(r.valor.resumen).toMatchObject({ escaleras: 1, cumplen: 0, noCumplen: 0, sinArmado: 0, pendientes: 0, noSeComprueban: 1 });
    expect(armadoPropuestoEscaleras(r.valor, undefined)).toEqual({});
    expect(r.diagnosticos.map((d) => d.codigo).sort()).toEqual(["comprobacion/escalera-cimiento", "comprobacion/escalera-ligera"]);
    expect(r.diagnosticos.map((d) => d.mensaje).join()).toMatch(/los pies derechos, [\d,]+ kN mayorados entre todos/);
  });
  it("ni lleva plano ni detalles", () => {
    const m = casa();
    expect(escalerasPlano(m, undefined, undefined)).toEqual({ escaleras: [], sin: [] });
    expect(listaDetalles({ modelo: m } as never).filter((x) => x.id.startsWith("escalera") && x.puesto)).toEqual([]);
  });
});

describe("su dibujo", () => {
  it("dos zancas y sus peldaños por tramo, el bastidor del rellano y dos pies derechos, de suelo a rellano", () => {
    const vs = volumenesEscalera(casa(), ES);
    const n = (q: string) => vs.filter((v) => v.que === q).length;
    expect([n("zanca"), n("peldano"), n("pie"), n("tramo"), n("murete")]).toEqual([4, 16, 2, 0, 0]);
    const zs = vs.filter((v) => v.que === "zanca").flatMap((v) => v.perfil.map((q) => q[1]));
    expect(Math.min(...zs)).toBe(0);
    expect(Math.max(...zs)).toBeCloseTo(3, 9);
    expect(vs.find((v) => v.que === "pie")!.perfil.map((q) => q[1])).toEqual([0, 0, 1.25, 1.25]);
    // Todo dentro de lo que ocupa en planta
    for (const v of vs) for (const [s] of v.perfil) for (const t of [-v.ancho / 2, v.ancho / 2]) {
      const [x, y] = [v.origen[0] + s * v.d[0] - t * v.d[1], v.origen[1] + s * v.d[1] + t * v.d[0]];
      expect(x).toBeGreaterThan(3 - 1e-9);
      expect(x).toBeLessThan(5 + 1e-9);
      expect(y).toBeGreaterThan(5 - 3.24 - 1e-9);
      expect(y).toBeLessThan(5 + 1e-9);
    }
  });
  it("en el sólido, cerrado y de su material; y en planta y en alzado", () => {
    const m = casa();
    const [p] = piezasEscaleras(m);
    expect(p!.material).toBe("madera");
    // Volumen por el teorema de la divergencia: el de sus piezas
    let V = 0;
    for (const { p: c } of p!.caras) for (let i = 1; i + 1 < c.length; i++) {
      const [a, b, d] = [c[0]!, c[i]!, c[i + 1]!];
      V += (a[0] * (b[1] * d[2] - b[2] * d[1]) + a[1] * (b[2] * d[0] - b[0] * d[2]) + a[2] * (b[0] * d[1] - b[1] * d[0])) / 6;
    }
    const area = (q: readonly Vec2[]) => q.reduce((s, a, i) => { const b = q[(i + 1) % q.length]!; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
    const suyo = volumenesEscalera(m, ES).reduce((s, v) => { expect(area(v.perfil)).toBeGreaterThan(0); return s + area(v.perfil) * v.ancho; }, 0);
    expect(V).toBeCloseTo(suyo, 9);
    expect(primitivasEscalera(m, ES, "P1", { estilo: (x) => x, rotulos: true }).filter((x) => x.tipo === "poligono" && x.estilo === "pilar-llega")).toHaveLength(2);
    expect(alzadoEscalera(m, ES, (q) => q[1], (q) => q[0] - 3.5, 0.5).length).toBeGreaterThan(8);
  });
});

describe("la herramienta y la tabla", () => {
  it("de madera, si lo son los forjados a los que llega; de hormigón, si no", () => {
    const m = casa({}, { escaleras: [] });
    expect(tipoPropuesto(m, "P1")).toBe("madera");
    const d = datosEscalera(m, "P1", {});
    if ("error" in d) throw new Error(d.error);
    expect(d.e).toMatchObject({ material: "C24", peso: 0.5, canto: 0.25, solado: 0, rellano: { apoyo: "pies" } });
    expect(conPeldanos(m, { ...d.e, inicio: [3.5, 5], direccion: 270, giro: "izquierda" }).tabicas).toEqual([9, 9]);
    const metalica = datosEscalera(m, "P1", { tipo: "acero", material: "C24" });
    expect("e" in metalica && metalica.e).toMatchObject({ material: "S275", peso: 1 });
    // De hormigón en una casa de madera, con junta; y sin ella, si se dice
    const h = (t = {}) => { const x = datosEscalera(m, "P1", { tipo: "hormigon", ...t }); return "e" in x ? x.e : null; };
    expect(h()).toMatchObject({ material: "HA-30", deslizante: true, rellano: { apoyo: "murete" } });
    expect(h()).not.toHaveProperty("peso");
    expect(h({ deslizante: false })).not.toHaveProperty("deslizante");
    const deHormigon = { ...m, panos: [], losas: [{ id: "L1", planta: "P1", contorno: rect(0, 9, 0, 6), espesor: 0.25, material: "HA-30" }] } as unknown as ModeloFisico;
    expect([tipoPropuesto(deHormigon, "P1"), proponeDeslizar(deHormigon, "P1")]).toEqual(["hormigon", false]);
  });

  it("la fila va y vuelve, y cambiar de tipo no arrastra lo que no es suyo", () => {
    const m = casa();
    const ctx = contexto(m);
    const def = DEF_TABLAS.escaleras;
    const f = def.fila(ES as never, ctx);
    expect(f).toMatchObject({ tipo: "ligera", peso: "0,5", apoyo: "pies" });
    const r = def.objeto(f, ctx);
    expect(r.ok && r.objeto).toEqual(ES);
    const h = filaConValor(def, f, "tipo", "hormigón");
    expect(h).toMatchObject({ material: "", peso: "", apoyo: "murete", espesor: "0,12", canto: "0,16" });
    const l = filaConValor(def, { ...h, material: "HA-30", materialMurete: "HA-30" }, "tipo", "ligera");
    expect(l).toMatchObject({ material: "", peso: "", canto: "0,25" });
    const falta = def.objeto({ ...l, material: "C24" }, ctx);
    expect(!falta.ok && falta.errores.map((e) => e.columna)).toEqual(["peso"]);
  });
});
