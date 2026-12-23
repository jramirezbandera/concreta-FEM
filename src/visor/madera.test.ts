/**
 * Fases MD e IN en el worker: la pestaña Comprobación da lo de `fem comprobar` en un edificio de madera, con
 * los datos de la pieza y de la obra que van en cada pedido; cambiar la R sólo cambia su incendio; y el
 * informe de `fem revisar` lleva la madera y la resistencia al fuego.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { consultasDe } from "../../validacion/ae/congelar.ts";
import { edificioMadera } from "../../validacion/md/modelos.ts";
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { Escena } from "../agente/render/escena.ts";
import { VERSION_ESQUEMA } from "../agente/proyecto.ts";
import type { ObraProyecto } from "../agente/obra.ts";
import { sha256 } from "../compilador/huella.ts";
import type { Consultas } from "../compilador/consultas.ts";
import { comprobarBarras } from "../comprobaciones/barras.ts";
import { resumenIncendio, type ResultadoIncendio } from "../comprobaciones/incendio/resultado.ts";
import { contextosDe } from "../comprobaciones/madera/comprobar.ts";
import { comprobarPilares } from "../comprobaciones/pilares.ts";
import { comprobarVigas } from "../comprobaciones/vigas.ts";
import { comprobarViguetas, viguetasDe } from "../comprobaciones/viguetas.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { Atendedor } from "./atender.ts";
import { claseAprovechamiento, comprobacionesInforme, obraZapatasDeObra, type DatosArmar, type DatosComprobaciones, type FichaComprobacion } from "./comprobaciones.ts";
import { CLASES, type ClasesSolido } from "./comprobacionVistas.ts";
import type { DatosRevision } from "./datos.ts";
import type { Pedido } from "./protocolo.ts";
import type { Solido } from "./solido.ts";

const OBRA: ObraProyecto = { madera: { claseServicio: 2 }, incendio: { resistencia: 30, plantas: { P1: 60 } } };
const ARMADO: ArmadoProyecto = { madera: { S1: { betaY: 1.3 } }, incendio: { S4: { proteccion: { tipo: "yeso", espesor: 25 } } } };
let at: Atendedor;
let q: Consultas;
const pedir = async <T>(p: Pedido): Promise<T> => {
  const r = await at.atender(p);
  if (!r.ok) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return r.valor as T;
};
const con = (obra: ObraProyecto | undefined, armado: ArmadoProyecto) => ({ armado, obraZapatas: obraZapatasDeObra(obra) });
const tabla = (de: "pilares" | "vigas", obra: ObraProyecto | undefined, armado: ArmadoProyecto) => pedir<DatosComprobaciones>({ tipo: "comprobaciones", de, ...con(obra, armado) });

beforeAll(async () => {
  const wasm = readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm"));
  await iniciarNucleo(wasm);
  at = new Atendedor(sha256(new Uint8Array(wasm)));
  await pedir({ tipo: "abrir", texto: JSON.stringify({ esquema: VERSION_ESQUEMA, modelo: edificioMadera() }) });
  await pedir({ tipo: "calcular" });
  q = consultasDe(edificioMadera());
});

describe("Comprobación, con madera", () => {
  it("los pilares, las vigas y las barras, los de «fem comprobar», con su incendio", async () => {
    const op = contextosDe(OBRA, ARMADO);
    const [p, v, b, g] = [comprobarPilares(q, undefined, undefined, op), comprobarVigas(q, undefined, undefined, op), comprobarBarras(q, op), comprobarViguetas(q, op)];
    if (!p.valido || !v.valido || !b.valido || !g.valido) throw new Error("no se comprueba");
    const esperado = new Map<string, { cumple: boolean; aprovechamiento: number | null; texto?: string; incendio?: ResultadoIncendio }>([
      ...p.valor.pilares.flatMap((x) => x.tramos.map((t) => [`${x.pilar}/${t.planta}`, t] as const)),
      ...v.valor.vigas.flatMap((x) => x.vanos.map((t) => [`${x.viga}/${t.vano}`, t] as const)),
      ...b.valor.barras.map((t) => [`${t.barra}/0`, t] as const),
      // MD2: las viguetas de un forjado, en una fila
      ...g.valor.panos.map((t) => [`${t.pano}/viguetas`, t] as const),
    ]);
    const partes = [...(await tabla("pilares", OBRA, ARMADO)).partes, ...(await tabla("vigas", OBRA, ARMADO)).partes];
    expect(partes.map((x) => x.clave).sort()).toEqual([...esperado.keys()].sort());
    for (const x of partes) {
      const e = esperado.get(x.clave)!;
      expect({ origen: x.origen, cumple: x.cumple, aprovechamiento: x.aprovechamiento, texto: x.texto, incendio: x.incendio }, x.clave).toEqual({ origen: "madera", cumple: e.cumple, aprovechamiento: e.aprovechamiento, texto: e.texto, incendio: e.incendio });
      expect(x.incendio!.exigida, x.clave).toBe(/P1|D1|T1|F1/.test(x.clave) ? 60 : 30);
    }
    expect(partes.find((x) => x.clave === "S4/P1")!.incendio!.proteccion).toMatch(/yeso/);
    const r = resumenIncendio(partes.map((x) => ({ pieza: x.clave, r: x.incendio! })));
    expect(r.lleganSolas + r.protegidas + r.necesitanProteccion.length + r.sinComprobar.length).toBe(partes.length);
    // La ficha, con todas sus filas y el mismo incendio
    const f = await pedir<FichaComprobacion>({ tipo: "comprobacion", de: "pilares", clave: "S4/P1", ...con(OBRA, ARMADO) });
    expect(f.incendio).toEqual(esperado.get("S4/P1")!.incendio);
    expect(f.filas.some((x) => x.id === "pandeo-y")).toBe(true);
  });

  it("los datos van en cada pedido: otra R sólo cambia el incendio; otra clase de servicio, la comprobación", async () => {
    const a = await tabla("pilares", OBRA, ARMADO);
    const sinR = await tabla("pilares", { madera: OBRA.madera! }, { madera: ARMADO.madera! });
    expect(sinR.partes.some((x) => x.incendio)).toBe(false);
    expect(sinR.partes.map((x) => x.aprovechamiento)).toEqual(a.partes.map((x) => x.aprovechamiento));
    const seco = await tabla("pilares", { ...OBRA, madera: { claseServicio: 3 } }, ARMADO);
    expect(Math.max(...seco.partes.map((x) => x.aprovechamiento!))).toBeGreaterThan(1.05 * Math.max(...a.partes.map((x) => x.aprovechamiento!)));
    // La pieza con su β escrito, y sólo ella
    const sinBeta = await tabla("pilares", OBRA, { incendio: ARMADO.incendio! });
    const cambian = a.partes.filter((x, i) => x.aprovechamiento !== sinBeta.partes[i]!.aprovechamiento).map((x) => x.pieza);
    expect(new Set(cambian)).toEqual(new Set(["S1"]));
  });

  it("«Proponer» no le inventa armado, y no la da por «sin armado»", async () => {
    const r = await pedir<DatosArmar>({ tipo: "armar", tipos: ["pilares", "vigas"], ...con(OBRA, ARMADO) });
    expect(r.armado.pilares ?? {}).toEqual({});
    expect(r.armado.vigas ?? {}).toEqual({});
    expect(r.armado.madera).toEqual(ARMADO.madera);
    expect(r.sinPropuesta).toEqual([]);
  });

  it("las viguetas: su ficha con la vigueta que manda, la planta y el 3D de su color, y se eligen con las vigas", async () => {
    const datos = con(OBRA, ARMADO);
    const f = await pedir<FichaComprobacion>({ tipo: "comprobacion", de: "vigas", clave: "F1/viguetas", ...datos });
    expect(f).toMatchObject({ pieza: "F1", planta: "P1", origen: "madera" });
    expect(f.manda!.lugar).toMatch(/^F1:v\d+$/);
    const s = (at as unknown as { sesion: { escenaA4: (p: string, v: unknown) => { valor: Escena } } }).sesion;
    for (const dibujo of [undefined, "armado"] as const) {
      const e = s.escenaA4("P1", { vista: "comprobacion", de: "vigas", ...datos, ...(dibujo ? { dibujo } : {}) }).valor;
      const suyas = e.primitivas.filter((p) => p.tipo === "poligono" && p.objeto === "F1" && p.relleno && p.estilo === "contorno");
      expect(suyas.length, dibujo).toBe(viguetasDe(q, "F1").length);
      expect(e.primitivas.some((p) => p.tipo === "texto" && p.objeto === "F1"), dibujo).toBe(true);
    }
    const vista = { vista: "comprobacion", de: "vigas", ...datos } as never;
    const elegido = (elegibles: string[]) => pedir<{ objeto: string } | null>({ tipo: "elegir", fuente: { tipo: "planta", planta: "P1", vista }, punto: [2, 2.6], radio: 0.4, elegibles } as never);
    expect((await elegido(["viga", "pano"]))?.objeto).toBe("F1");
    expect(await elegido(["viga"])).toBeNull();
    const sol = await pedir<Solido>({ tipo: "solido" });
    const c = await pedir<ClasesSolido>({ tipo: "comprobacion-solido", de: "vigas", ...datos });
    const clase = 1 + CLASES.indexOf(claseAprovechamiento(f));
    const suyos = [...sol.objeto.keys()].filter((t) => sol.objetos[sol.objeto[t]!]!.id === "F1");
    expect(suyos.length).toBeGreaterThan(0);
    for (const t of suyos) expect(c.clase[t]).toBe(clase);
  });

  it("el informe: sin ningún armado lleva la madera y el incendio", async () => {
    const c = comprobacionesInforme(q, undefined, undefined, obraZapatasDeObra(OBRA))!;
    expect(c.tipos.map((t) => t.tipo).slice(0, 2)).toEqual(["pilares", "vigas"]);
    const texto = JSON.stringify((await pedir<DatosRevision>({ tipo: "revision", ...con(OBRA, ARMADO) })).documento);
    expect(texto).toMatch(/Resistencia al fuego/);
    expect(texto).toMatch(/No se comprueban las uniones/);
    expect(texto).toMatch(/necesita protección/);
    const sin = JSON.stringify((await pedir<DatosRevision>({ tipo: "revision", ...con(undefined, {}) })).documento);
    expect(sin).toMatch(/La resistencia al fuego no se ha comprobado/);
  });
});
