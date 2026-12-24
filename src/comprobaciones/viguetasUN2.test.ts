/**
 * Fase UN2 (`docs/fem3d/unidireccionales.md` §5): las viguetas de hormigón, con su armado, y las metálicas.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { consultasDe } from "../../validacion/ae/congelar.ts";
import { conjuntoCombinaciones } from "../agente/combinaciones.ts";
import { comprobarArmado, limpiarArmado } from "../agente/armaduraBase.ts";
import type { Proyecto } from "../agente/proyecto.ts";
import type { Consultas } from "../compilador/consultas.ts";
import type { ModeloFisico, PanoUnidireccional, Vec2 } from "../compilador/fisico.ts";
import { aplicar } from "../editor/operaciones.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { perfilDeCatalogo } from "../secciones/perfiles.ts";
import type { ArmadoViguetas } from "./armado.ts";
import { proponerViguetas, TABLAS_VIGUETAS } from "./armar/viguetas.ts";
import { armadoViguetas, comprobarViguetasHormigon } from "./comprobar/viguetas.ts";
import { CANTOS_CORTANTE, demandasViguetas, type DemandasViguetas } from "./demandas/viguetas.ts";
import { comprobarViguetas, panosDeViguetas, viguetasDe, type OpcionesViguetas } from "./viguetas.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const relativo = (a: number, b: number) => Math.abs(a - b) / Math.max(1e-12, Math.abs(b));
const HORMIGON: Partial<PanoUnidireccional> = { vigueta: { ancho: 0.12, bovedilla: 0.25, capa: 0.05, material: "HA" } };
const METALICA: Partial<PanoUnidireccional> = { seccion: "IPE180", capa: 0.05, continuas: false };

/** Un forjado de 6 m de ancho y los vanos dados sobre muros de 20 cm, con un zuncho en cada borde lateral. */
function sobreMuros(vanos: readonly number[], vigueta: Partial<PanoUnidireccional>, giro = false): ModeloFisico {
  const g = (p: Vec2): Vec2 => (giro ? [-p[1], p[0]] : p);
  const ys = vanos.reduce<number[]>((a, l) => [...a, a[a.length - 1]! + l], [0]);
  const fin = ys[ys.length - 1]!;
  return {
    plantas: [{ id: "N1", altura: null }, { id: "N0", altura: 3 }],
    materiales: [{ id: "HA", tipo: "hormigon", fck: 25 }, { id: "S275", tipo: "acero" }],
    secciones: [{ id: "Z", material: "HA", forma: "rectangular", b: 0.3, h: 0.3 }, { id: "IPE180", material: "S275", forma: "I", perfil: perfilDeCatalogo("IPE", 180)!.perfil }],
    muros: ys.map((y, i) => ({ id: `M${i + 1}`, desde: "N0", hasta: "N1", puntos: ([[0, y], [6, y]] as Vec2[]).map(g), espesor: 0.2, material: "HA" })),
    vigas: [0, 6].map((x, i) => ({ id: `Z${i + 1}`, planta: "N1", puntos: ys.map((y) => g([x, y])), seccion: "Z" })),
    panos: [{ id: "F1", planta: "N1", contorno: ([[0, 0], [6, 0], [6, fin], [0, fin]] as Vec2[]).map(g), direccion: giro ? 180 : 90, intereje: 0.7, ...vigueta } as PanoUnidireccional],
    casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }, { id: "CM", accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }],
    cargas: (["CM", "Q"] as const).map((caso) => ({ tipo: "superficie" as const, id: `q-${caso}`, caso, planta: "N1", pano: "F1", q: [0, 0, -2] as [number, number, number] })),
  };
}

function comprobar(f: ModeloFisico, op: OpcionesViguetas = {}) {
  const q = consultasDe(f);
  const r = comprobarViguetas(q, { filas: true, ...op });
  if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos));
  const p = r.valor.panos[0]!;
  return { q, p, r: r.valor, fila: (id: string) => p.filas!.find((x) => x.id === id) };
}

/** Los factores de una combinación por su nombre. */
function factores(q: Consultas, nombre: string): ArrayLike<number> {
  const c = conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: ["ELU-PT"] });
  if (!c.valido) throw new Error();
  return c.valor.factores[c.valor.nombres.indexOf(nombre)]!;
}

function demandas(f: ModeloFisico, ids?: readonly string[]): DemandasViguetas {
  const q = consultasDe(f);
  const x = panosDeViguetas(q.fisico)[0]!;
  const d = demandasViguetas(q, "F1", ids ?? viguetasDe(q, "F1"), x.seccion, x.material);
  if ("motivo" in d || !d.valido) throw new Error("sin demandas");
  return d.valor;
}

describe("las demandas de unas viguetas de hormigón", () => {
  it("la estática del vano, y el cortante a 0,7 cantos de la cara, bajado lo que pesa ese trozo", () => {
    const f = sobreMuros([5], HORMIGON);
    const q = consultasDe(f);
    const d = demandas(f);
    const L = 5 - 0.2;
    expect(d.grupos.map((g) => [g.luz, g.lugar])).toEqual([[4800, "apoyos"], [4800, "centro"]]);
    const [apoyos, centro] = d.grupos as [DemandasViguetas["grupos"][number], DemandasViguetas["grupos"][number]];
    // La que manda lleva w kN/m: del cortante de sus dos caras
    const v = centro.inferior!.vigueta;
    const fac = factores(q, centro.inferior!.comb);
    const [Va, Vb] = q.esfuerzoEn(v, fac, [0.1, 4.9], 2) as [number, number];
    const w = Math.abs(Va - Vb) / L;
    const [Ma, Mb] = q.esfuerzoEn(v, fac, [0.1, 4.9], 4) as [number, number];
    const s = centro.inferior!.s!;
    const x = s - 0.1;
    expect(relativo(centro.inferior!.valor, (w * x * (L - x)) / 2 + Ma + ((Mb - Ma) * x) / L)).toBeLessThan(1e-9);
    // Las permanentes y la sobrecarga de su franja: entre un intereje y uno y medio (la primera lleva hasta el borde)
    const p = 1.35 * ((25 * (0.7 * 0.05 + 0.12 * 0.25)) / 0.7 + (6 * (0.7 - 0.12) * 0.25) / 0.7 + 2) + 1.5 * 2;
    expect(w / p).toBeGreaterThan(0.7 - 1e-9);
    expect(w / p).toBeLessThan(1.05 + 1e-9);
    const cara = apoyos.enCara!;
    const corto = apoyos.cortante.superior ?? apoyos.cortante.inferior!;
    const wv = Math.abs((q.esfuerzoEn(corto.vigueta, fac, [0.1], 2)[0]! - q.esfuerzoEn(corto.vigueta, fac, [4.9], 2)[0]!) / L);
    expect(relativo(cara.valor - corto.valor, wv * CANTOS_CORTANTE * 0.3)).toBeLessThan(1e-6);
  });

  it("una puntual junto al apoyo no se descuenta: sólo la carga media", () => {
    const f = sobreMuros([5], HORMIGON);
    const cerca: ModeloFisico = { ...f, cargas: [...f.cargas!, { tipo: "lineal", id: "tabique", caso: "CM", planta: "N1", puntos: [[0.2, 0.2], [5.8, 0.2]], q: [0, 0, -20] }] };
    const [a, b] = [demandas(f), demandas(cerca)].map((d) => d.grupos.find((g) => g.lugar === "apoyos")!) as [DemandasViguetas["grupos"][number], DemandasViguetas["grupos"][number]];
    const sup = (g: typeof a) => Math.max(g.cortante.superior?.valor ?? 0, g.cortante.inferior?.valor ?? 0);
    // Casi toda la puntual (20 kN/m · intereje · 1,35) sigue en el cortante que se comprueba
    expect(sup(b) - sup(a)).toBeGreaterThan(0.85 * 1.35 * 20 * 0.7 * 0.95);
  });

  it("todas juntas dan, fila a fila, la peor de cada vigueta por separado", () => {
    const f = sobreMuros([5, 3.5], HORMIGON);
    const q = consultasDe(f);
    const a = armadoViguetas({ inferior: { n: 2, diametro: 12 }, negativos: { n: 2, diametro: 12 } });
    const juntas = new Map(comprobarViguetasHormigon(demandas(f), a).filas.map((x) => [x.id, x.aprovechamiento]));
    const peor = new Map<string, number>();
    for (const v of viguetasDe(q, "F1")) for (const x of comprobarViguetasHormigon(demandas(f, [v]), a).filas) peor.set(x.id, Math.max(peor.get(x.id) ?? 0, x.aprovechamiento));
    expect([...juntas.keys()].sort()).toEqual([...peor.keys()].sort());
    for (const [id, u] of juntas) expect(u === peor.get(id) || relativo(u, peor.get(id)!) < 1e-12, id).toBe(true);
  });
});

describe("el armado de unas viguetas de hormigón", () => {
  it("lo propuesto cumple, y con un puesto menos en cualquiera, no", () => {
    for (const vanos of [[4], [5], [5, 5], [5, 2.5, 5]]) {
      const d = demandas(sobreMuros(vanos, HORMIGON));
      const p = proponerViguetas(d);
      expect(p.armado, vanos.join("-")).not.toBeNull();
      expect(p.comprobacion!.pendientes).toEqual([]);
      expect(p.comprobacion!.cumple).toBe(true);
      for (const k of ["inferior", "negativos", "montaje"] as const) {
        const b = p.armado![k];
        if (!b) continue;
        const i = TABLAS_VIGUETAS[k].findIndex((x) => x.n === b.n && x.diametro === b.diametro);
        const menos = { ...p.armado!, [k]: TABLAS_VIGUETAS[k][i - 1] } as ArmadoViguetas;
        if (i === 0 && k !== "montaje") continue;
        if (i === 0) delete menos.montaje;
        expect(comprobarViguetasHormigon(d, armadoViguetas(menos)).cumple, `${vanos.join("-")}, ${k}`).toBe(false);
      }
      if (p.armado!.cercos) {
        const { cercos: _c, ...sin } = p.armado!;
        expect(comprobarViguetasHormigon(d, armadoViguetas(sin)).filas.find((x) => x.id === "cortante/shear")!.estado).toBe("fail");
      }
    }
  });

  it("sin negativos no cumple, aunque el modelo apenas dé momento arriba", () => {
    const c = comprobarViguetasHormigon(demandas(sobreMuros([4], HORMIGON)), armadoViguetas({ inferior: { n: 2, diametro: 16 } }));
    expect(c.filas.find((x) => x.id === "negativos/minimo")).toMatchObject({ estado: "fail", grupo: "negativos" });
  });

  it("una franja rectangular de hormigón (una chapa, una placa) no se comprueba, y queda dicho sin contar como fallo", () => {
    const f = sobreMuros([4], { seccion: "CH", pp: 2.5 });
    const r = comprobarViguetas(consultasDe({ ...f, secciones: [...f.secciones!, { id: "CH", material: "HA", forma: "rectangular", b: 1, h: 0.14 }] }), { proponer: true });
    if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos));
    expect(r.valor.panos[0]).toMatchObject({ origen: "no-aplica", cumple: false, pendientes: [{ motivo: expect.stringMatching(/chapa colaborante/) }] });
    expect(r.valor.resumen).toMatchObject({ panos: 1, cumplen: 0, noCumplen: 0, sinArmado: 0, sinComprobar: 1 });
    expect(r.diagnosticos).toMatchObject([{ codigo: "comprobacion/viguetas-sin-comprobar", severidad: "aviso", ids: ["F1"] }]);
  });

  it("una vigueta de borde sin zuncho se tuerce, y queda dicho", () => {
    const { vigas: _v, ...sin } = sobreMuros([5, 5], HORMIGON);
    expect(demandas(sin).pendientes).toEqual([expect.stringMatching(/lleva torsión/)]);
    expect(demandas(sobreMuros([5, 5], HORMIGON)).pendientes).toEqual([]);
  });

  it("el centro de un vano corto entre dos largos pide montaje", () => {
    const d = demandas(sobreMuros([5, 2.5, 5], HORMIGON));
    const c = comprobarViguetasHormigon(d, armadoViguetas({ inferior: { n: 2, diametro: 16 }, negativos: { n: 2, diametro: 16 } }));
    expect(c.filas.find((x) => x.id === "montaje/bending")).toMatchObject({ estado: "fail", grupo: "montaje" });
    expect(proponerViguetas(d).armado!.montaje).toBeDefined();
  });

  it("si las barras no caben en el nervio, lo dice; con uno más ancho, sale", () => {
    const con = (ancho: number) => proponerViguetas(demandas(sobreMuros([7.5], { vigueta: { ancho, bovedilla: 0.25, capa: 0.05, material: "HA" } })));
    expect(con(0.12)).toMatchObject({ armado: null, motivo: expect.stringMatching(/no cabe en un nervio de 12 cm/) });
    expect(con(0.16).comprobacion!.cumple).toBe(true);
  });

  it("lo que ha puesto el usuario se conserva, y si se queda corto se dice", () => {
    const d = demandas(sobreMuros([4], HORMIGON));
    const de = (n: number, diametro: number) => proponerViguetas(d, undefined, { inferior: { n, diametro }, fijas: ["inferior"] });
    expect(de(2, 16)).toMatchObject({ armado: { inferior: { n: 2, diametro: 16 }, fijas: ["inferior"] }, comprobacion: { cumple: true } });
    const corta = de(1, 8);
    expect(corta.armado!.inferior).toEqual({ n: 1, diametro: 8 });
    expect(corta.comprobacion!.cumple).toBe(false);
    expect(corta.aviso).toMatch(/la armadura inferior que ha puesto usted se queda corta/);
  });

  it("girar el forjado 90° no cambia nada", () => {
    const [a, b] = [false, true].map((g) => comprobar(sobreMuros([5, 4], HORMIGON, g), { proponer: true }).p) as [ReturnType<typeof comprobar>["p"], ReturnType<typeof comprobar>["p"]];
    expect(b.armado).toEqual(a.armado);
    a.filas!.forEach((f) => expect(relativo(b.filas!.find((x) => x.id === f.id)!.aprovechamiento!, f.aprovechamiento!), f.id).toBeLessThan(1e-6));
  });

  it("del proyecto, sin él y proponiendo", () => {
    const f = sobreMuros([4], HORMIGON);
    expect(comprobar(f).p).toMatchObject({ origen: "sin-armado", cumple: false, seccion: "25+5", luz: expect.closeTo(3.8, 9) });
    const p = comprobar(f, { proponer: true }).p;
    expect(p).toMatchObject({ origen: "propuesto", cumple: true });
    const suyo = comprobar(f, { armado: { F1: p.armado! } }).p;
    expect(suyo).toMatchObject({ origen: "proyecto", cumple: true, aprovechamiento: p.aprovechamiento, texto: p.texto });
    // «Sólo lo que falta» lo deja como está
    expect(comprobar(f, { armado: { F1: { ...p.armado!, inferior: { n: 4, diametro: 8 } } }, proponer: true, soloSinArmado: true }).p.origen).toBe("proyecto");
  });

  it("el fuego: con un sistema ensayado, vale; si no, sin comprobar", () => {
    const f = sobreMuros([4], HORMIGON);
    expect(comprobar(f, { incendio: { obra: { resistencia: 60 } } }).p.incendio).toMatchObject({ estado: "sin-comprobar", exigida: 60 });
    expect(comprobar(f, { incendio: { obra: { resistencia: 60, proteccion: { viguetas: { tipo: "ensayo", resistencia: 90, sistema: "Falso techo" } as never } } } }).p.incendio).toMatchObject({ estado: "protegida" });
  });
});

describe("las viguetas metálicas", () => {
  it("vano a vano, a mano: la flexión, el cortante y la flecha de una biapoyada", () => {
    const { p, q, fila } = comprobar(sobreMuros([5, 5], METALICA));
    expect(p).toMatchObject({ origen: "acero", texto: "IPE 180 · S275", vanos: 2 * viguetasDe(q, "F1").length });
    const m = fila("bending")!;
    const fac = factores(q, m.comb);
    // Articulada en sus apoyos: w·L²/8 entre los ejes de los muros, sin capacidad de la capa
    const s0 = m.vano * 5;
    const [Va, Vb] = q.esfuerzoEn(m.vigueta, fac, [s0 + 0.1, s0 + 4.9], 2) as [number, number];
    const w = Math.abs(Va - Vb) / 4.8;
    const Wpl = 166.4;
    expect(relativo(m.aprovechamiento!, (w * 25) / 8 / ((Wpl * 275) / 1.05 / 1000))).toBeLessThan(0.005);
    expect(fila("flecha-total")).toBeDefined();
    expect(fila("vuelco-sup")).toMatchObject({ informativa: true, descripcion: expect.stringMatching(/por el forjado/) });
  });

  it("sin capa, el ala superior vuelca con la luz; escrito, manda lo del usuario", () => {
    const { capa: _c, ...sinCapa } = METALICA;
    const f = sobreMuros([5], { ...sinCapa, pp: 1.5 });
    const libre = comprobar(f).fila("vuelco-sup")!;
    expect(libre.informativa).toBeUndefined();
    expect(libre.aprovechamiento!).toBeGreaterThan(comprobar(f, { acero: { F1: { lcrSup: 1 } } }).fila("vuelco-sup")!.aprovechamiento!);
    expect(comprobar(f, { acero: { F1: { lcrSup: 0 } } }).fila("vuelco-sup")!.informativa).toBe(true);
  });
});

describe("el armado de las viguetas en el proyecto", () => {
  const armado = { viguetas: { F1: { inferior: { n: 2, diametro: 12 }, negativos: { n: 1, diametro: 16 } } }, acero: { F1: { lcrSup: 1 } } };
  it("se valida, sigue a su forjado y se va con él", () => {
    const f = sobreMuros([4], HORMIGON);
    expect(comprobarArmado(armado, f)).toEqual([]);
    expect(comprobarArmado({ viguetas: { M1: armado.viguetas.F1 } }, f).map((d) => d.codigo)).toEqual(["armado/viguetas"]);
    expect(comprobarArmado({ viguetas: { F1: { inferior: { n: 0, diametro: 13 } } } }, f)).toHaveLength(2);
    expect(limpiarArmado({ viguetas: {} })).toBeUndefined();
    const p: Proyecto = { esquema: "concreta-fem/proyecto@1", modelo: f, armado };
    const r = aplicar(p, { op: "cambiar", coleccion: "panos", id: "F1", objeto: { ...f.panos![0]!, id: "FORJ" } } as never);
    if (!r.ok) throw new Error(JSON.stringify(r.errores));
    expect(r.proyecto.armado).toEqual({ viguetas: { FORJ: armado.viguetas.F1 }, acero: { FORJ: armado.acero.F1 } });
    const b = aplicar(p, { op: "borrar", coleccion: "panos", ids: ["F1"], dependientes: "borrar" } as never);
    if (!b.ok) throw new Error(JSON.stringify(b.errores));
    expect(b.proyecto.armado).toBeUndefined();
  });
});
