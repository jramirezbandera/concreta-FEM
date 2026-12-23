/**
 * Lo que ha puesto el usuario (`fijas.ts`, `docs/fem3d/comprobaciones.md` §8.55): «Proponer» lo conserva
 * en todas las piezas y busca lo demás con ello.
 *
 * - Con algo fijado, lo propuesto lo lleva tal cual, con su marca, y lo demás cumple.
 * - Fijar justo lo que se propone da lo mismo que no fijar nada.
 * - Si lo fijado se queda corto, se dice, no se toca, y lo demás se propone igual (vigas y losas) o la
 *   pieza se queda como estaba (pilares y zapatas).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { porticoVigas } from "../../validacion/co/modelosVigas.ts";
import { losaPlana } from "../../validacion/co/modelosLosas.ts";
import { edificioZapatas } from "../../validacion/co/modelosZapatas.ts";
import { consultasMU3, MODELOS_CONGELADOS_MU3 } from "../../validacion/mu/congelarMuros.ts";
import { edificioSO } from "../../validacion/so/modelos.ts";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { erroresArmado, erroresArmadoViga, type ArmadoTramoPilar, type ArmadoVanoViga, type Zapata } from "./armado.ts";
import { ponerFijas } from "./armar/pilares.ts";
import { conMarcas, esFija, escribirRuta, fijaDe, leerRuta } from "./fijas.ts";
import { armadoPropuestoLosas, comprobarLosas } from "./losas.ts";
import { demandasMuro } from "./demandas/muros.ts";
import { proponerMuro } from "./armar/muros.ts";
import { armadoPropuesto, comprobarPilares } from "./pilares.ts";
import { armadoPropuestoPunzonamiento, comprobarPunzonamientos } from "./punzonamiento.ts";
import { comprobarVigas } from "./vigas.ts";
import { armadoPropuestoZapatas, comprobarZapatas } from "./zapatas.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

function consultas(f: ModeloFisico): Consultas {
  const c = compilar(f);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return new Consultas(f, c, r.casos, {}, r.modal);
}
function vale<T>(r: { valido: true; valor: T } | { valido: false; diagnosticos: { mensaje: string }[] }): T {
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return r.valor;
}
const sinMarcas = <T extends { fijas?: string[] }>({ fijas: _f, ...x }: T) => x;

describe("las rutas", () => {
  it("leer, escribir y marcar", () => {
    const a: Record<string, unknown> = {};
    escribirRuta(a, "inferior.x.diametro", 12);
    expect(leerRuta(a, "inferior.x")).toEqual({ diametro: 12 });
    escribirRuta(a, "inferior.x.diametro", undefined);
    expect(a).toEqual({ inferior: { x: {} } });
    const v = { inferior: { n: 2, diametro: 12 }, fijas: ["inferior"] };
    expect(esFija(v, "inferior")).toBe(true);
    expect(fijaDe(v, "superior")).toBeUndefined();
    expect(conMarcas({ fijas: undefined as string[] | undefined } as { fijas?: string[] }, v).fijas).toEqual(["inferior"]);
    expect(erroresArmadoViga({ inferior: { n: 2, diametro: 12 }, superior: { n: 2, diametro: 12 }, cercos: { diametro: 6, separacion: 200 }, fijas: 3 as never })).toHaveLength(1);
    expect(erroresArmado({ esquinas: 12, cercos: { diametro: 6, separacion: 200 }, fijas: ["esquinas"] })).toEqual([]);
  });
});

describe("las vigas", () => {
  let q: Consultas;
  let libre: ArmadoVanoViga[];
  let id: string;
  beforeAll(() => {
    q = consultas(porticoVigas());
    const r = vale(comprobarVigas(q, undefined, undefined, { proponer: true }));
    const g = r.vigas.find((x) => x.vanos.length > 1) ?? r.vigas[0]!;
    id = g.viga;
    libre = g.vanos.map((v) => v.armado!);
  });
  const con = (vano: ArmadoVanoViga) => vale(comprobarVigas(q, { [id]: [vano, ...libre.slice(1)] }, undefined, { proponer: true })).vigas.find((x) => x.viga === id)!.vanos;

  it("fijar lo propuesto no cambia nada", () => {
    const v = con({ ...libre[0]!, fijas: ["inferior", "superior", "cercos"] });
    expect(sinMarcas(v[0]!.armado!)).toEqual(libre[0]);
    expect(v[0]!.armado!.fijas).toEqual(["inferior", "superior", "cercos"]);
    expect(v[0]!.cumple).toBe(true);
  });

  it("una armadura mayor, también con un diámetro que no es de la tabla, se queda y lo demás cumple", () => {
    for (const inferior of [{ n: 5, diametro: 20 }, { n: 2, diametro: 32 }, { n: 6, diametro: 10 }]) {
      const v = con({ ...libre[0]!, inferior, fijas: ["inferior"] })[0]!;
      expect(v.armado!.inferior).toEqual(inferior);
      expect(v.origen).toBe("propuesto");
      if (inferior.n !== 6) expect(v.cumple).toBe(true);
      // Las demás armaduras no toman la del usuario si no es de la tabla
      for (const k of ["superior", "superiorInicio", "superiorFin"] as const) if (v.armado![k]) expect([12, 16, 20, 25]).toContain(v.armado![k]!.diametro);
    }
  });

  it("los cercos y la zona de un apoyo, y la zona que se deja como la corrida", () => {
    const cercos = { diametro: 8, separacion: 90, ramas: 2 };
    const v = con({ ...libre[0]!, cercosInicio: cercos, superior: { n: 4, diametro: 25 }, superiorInicio: undefined, superiorFin: undefined, fijas: ["cercosInicio", "superior", "superiorInicio"] } as ArmadoVanoViga)[0]!;
    expect(v.armado!.cercosInicio).toEqual({ diametro: 8, separacion: 90, ramas: 2 });
    expect(v.armado!.superior).toEqual({ n: 4, diametro: 25 });
    expect(v.armado!.superiorInicio).toBeUndefined();
    expect(v.cumple).toBe(true);
  });

  it("si se queda corta, se dice, no se toca, y lo demás se propone", () => {
    const v = con({ ...libre[0]!, inferior: { n: 2, diametro: 6 }, fijas: ["inferior"] })[0]!;
    expect(v.armado!.inferior).toEqual({ n: 2, diametro: 6 });
    expect(v.cumple).toBe(false);
    expect(v.aviso).toMatch(/la inferior 2Ø6, que ha puesto usted, no cumple/);
    expect(v.filas ?? []).toEqual([]);
  });

  it("igualar los apoyos no cambia la zona fijada", () => {
    const zona = { n: 6, diametro: 12 };
    const v = con({ ...libre[0]!, superiorFin: zona, fijas: ["superiorFin"] });
    expect(v[0]!.armado!.superiorFin ?? v[0]!.armado!.superior).toEqual(zona);
  });
});

describe("los pilares", () => {
  let q: Consultas;
  beforeAll(() => {
    q = consultas(edificioSO({}));
  });
  it("las esquinas y los cercos del centro se quedan; lo demás cumple con ellos y las reglas de obra no los tocan", () => {
    const p = q.fisico.pilares![0]!.id;
    const libre = vale(comprobarPilares(q, undefined, undefined, { proponer: true })).pilares.find((x) => x.pilar === p)!.tramos;
    const t = libre[0]!;
    const mio: ArmadoTramoPilar = { ...t.armado!, esquinas: 25, cercos: { diametro: 8, separacion: 120 }, fijas: ["esquinas", "cercos"] };
    const r = vale(comprobarPilares(q, { [p]: { [t.planta]: mio } }, undefined, { proponer: true }));
    const x = r.pilares.find((y) => y.pilar === p)!.tramos.find((y) => y.planta === t.planta)!;
    expect(x.origen).toBe("propuesto");
    expect(x.cumple).toBe(true);
    expect(x.armado!.esquinas).toBe(25);
    expect(x.armado!.cercos).toEqual({ diametro: 8, separacion: 120 });
    expect(x.armado!.fijas).toEqual(["esquinas", "cercos"]);
    expect(armadoPropuesto(r, undefined)[p]![t.planta]!.fijas).toEqual(["esquinas", "cercos"]);
    // Fijando lo que salió, sale lo mismo
    const igual = vale(comprobarPilares(q, { [p]: { [t.planta]: { ...t.armado!, fijas: ["esquinas", "caraB", "caraH", "cercos", "cercosPie", "cercosCabeza"] } } }, undefined, { proponer: true, ids: [p] }));
    expect(sinMarcas(igual.pilares[0]!.tramos.find((y) => y.planta === t.planta)!.armado!)).toEqual(t.armado);
  });
  it("si con lo fijado no hay armado, se dice y el proyecto se queda como estaba", () => {
    const p = q.fisico.pilares![0]!.id;
    const planta = vale(comprobarPilares(q, undefined, undefined, { proponer: true, ids: [p] })).pilares[0]!.tramos[0]!.planta;
    const mio: ArmadoTramoPilar = { esquinas: 6, caraB: { n: 0, diametro: 6 }, caraH: { n: 0, diametro: 6 }, cercos: { diametro: 6, separacion: 100 }, fijas: ["esquinas", "caraB", "caraH"] };
    const r = vale(comprobarPilares(q, { [p]: { [planta]: mio } }, undefined, { proponer: true, ids: [p] }));
    const x = r.pilares[0]!.tramos.find((y) => y.planta === planta)!;
    expect(x.origen).toBe("sin-armado");
    expect(x.pendientes[0]!.motivo).toMatch(/con lo que ha fijado usted/);
    expect(armadoPropuesto(r, { [p]: { [planta]: mio } })[p]![planta]).toEqual(mio);
  });
  it("poner lo fijado en un armado: cada zona de cercos, la suya", () => {
    const c = (separacion: number) => ({ diametro: 6, separacion });
    const a: ArmadoTramoPilar = { esquinas: 16, cercos: c(100) };
    expect(ponerFijas(a, { esquinas: 12, cercos: c(200), fijas: ["cercos"] })).toEqual({ esquinas: 16, cercos: c(200), cercosPie: c(100), cercosCabeza: c(100), fijas: ["cercos"] });
    expect(ponerFijas(a, { esquinas: 12, cercos: c(200), cercosPie: c(50), fijas: ["cercosPie"] })).toEqual({ esquinas: 16, cercos: c(100), cercosPie: c(50), fijas: ["cercosPie"] });
    expect(ponerFijas(a, null)).toBe(a);
  });
});

describe("las losas y el punzonamiento", () => {
  let q: Consultas;
  beforeAll(() => {
    q = consultas(losaPlana());
  });
  it("una armadura de la base y un refuerzo del usuario se quedan y lo demás se propone; los cercos de una unión, también", () => {
    const L = q.fisico.losas![0]!.id;
    const libre = vale(comprobarLosas(q, undefined, undefined, { proponer: true })).losas[0]!;
    const base = { diametro: 16, separacion: 150 };
    const suyo = { ...libre.armado!.refuerzos![0]!, barras: { diametro: 20, separacion: 100 }, fijo: true };
    const r = vale(comprobarLosas(q, { [L]: { ...libre.armado!, base: { ...libre.armado!.base, "x-inf": base }, refuerzos: [suyo], fijas: ["base.x-inf"] } }, undefined, { proponer: true }));
    const a = r.losas[0]!.armado!;
    expect(a.base["x-inf"]).toEqual(base);
    expect(a.base["x-sup"]).toEqual(libre.armado!.base["x-sup"]);
    expect(a.refuerzos![0]).toEqual(suyo);
    expect(a.fijas).toEqual(["base.x-inf"]);
    expect(a.baseFija).toBeUndefined();
    expect(r.losas[0]!.cumple).toBe(true);
    // El punzonamiento: unos cercos fijados no se quitan aunque no hagan falta
    const forjados = armadoPropuestoLosas(r, undefined);
    const p = q.fisico.pilares![0]!.id;
    const planta = r.losas[0]!.planta;
    const cercos = { diametro: 8, ramas: 3, separacion: 100, fijas: ["diametro"] };
    const previo = { [p]: { [planta]: cercos } };
    const x = vale(comprobarPunzonamientos(q, forjados, previo, undefined, { proponer: true }));
    expect(x.pilares.find((y) => y.pilar === p)!.origen).toBe("proyecto");
    expect(armadoPropuestoPunzonamiento(x, previo)[p]![planta]).toEqual(cercos);
  });
});

describe("las zapatas", () => {
  const OBRA = { terreno: { tensionAdmisible: 200, pesoEspecifico: 18, rozamiento: 0.5, tierras: 0.5 }, armado: { recubrimientoZapatas: 50 }, materiales: { zapatas: "H" } };
  it("un lado, el canto o una parrilla del usuario se quedan y lo demás se propone", () => {
    const q = consultas(edificioZapatas());
    const p = q.fisico.pilares![0]!.id;
    const de = (z?: Zapata) => vale(comprobarZapatas(q, z ? { [p]: z } : undefined, OBRA, { proponer: true, ids: [p] }));
    const libre = de().zapatas[0]!.zapata!;
    for (const mio of [{ B: libre.B! + 0.3, fijas: ["B"] }, { h: libre.h! + 0.2, fijas: ["h"] }, { inferior: { x: { diametro: 16, separacion: 100 }, y: { diametro: 12, separacion: 300 } }, fijas: ["inferior.x"] }] as Zapata[]) {
      const r = de(mio);
      const z = r.zapatas[0]!;
      expect(z.origen).toBe("propuesto");
      expect(z.cumple).toBe(true);
      for (const k of mio.fijas!) expect(leerRuta(z.zapata, k)).toEqual(leerRuta(mio, k));
      expect(armadoPropuestoZapatas(r, undefined)[p]!.fijas).toEqual(mio.fijas);
    }
    // Pequeña: no hay propuesta, y la del proyecto no se toca
    const corta: Zapata = { B: 0.6, L: 0.6, fijas: ["B", "L"] };
    const r = de(corta);
    expect(r.zapatas[0]!.cumple).toBe(false);
    expect(r.zapatas[0]!.pendientes.map((x) => x.motivo).join()).toMatch(/con lo que ha fijado usted/);
    expect(armadoPropuestoZapatas(r, { [p]: corta })[p]).toEqual(corta);
  });
});

describe("los muros", () => {
  it("la parrilla de una cara y un refuerzo del usuario se quedan y lo demás se propone", () => {
    const m = MODELOS_CONGELADOS_MU3["muestrario"]!();
    const todo = demandasMuro(consultasMU3(m), "M2");
    if (!todo.valido) throw new Error("sin demandas");
    // Unas franjas bastan: comprobar el muro entero tarda segundos en cada armado que se prueba
    const d = { ...todo.valor, franjas: todo.valor.franjas.slice(0, 2), machones: [], dinteles: [] };
    const libre = proponerMuro(d, m.datos).armado;
    const v = { diametro: 16, separacion: 125 };
    const z = d.plantas[0]!.z0;
    const suyo = { direccion: "vertical" as const, cara: "derecha" as const, s: [0, 1] as [number, number], z: [z, z + 1] as [number, number], barras: { diametro: 12, separacion: 200 }, fijo: true };
    const p = proponerMuro(d, m.datos, { ...libre, vertical: { ...libre.vertical, derecha: v }, refuerzos: [suyo], horquillas: { diametro: 10, porM2: 6 }, fijas: ["vertical.derecha", "horquillas"] });
    expect(p.armado.vertical.derecha).toEqual(v);
    expect(p.armado.vertical.izquierda).toEqual(libre.vertical.izquierda);
    expect(p.armado.refuerzos![0]).toEqual(suyo);
    expect(p.armado.horquillas).toEqual({ diametro: 10, porM2: 6 });
    expect(p.armado.fijas).toEqual(["vertical.derecha", "horquillas"]);
    expect(p.sinRefuerzo).toEqual([]);
  }, 60_000);
});
