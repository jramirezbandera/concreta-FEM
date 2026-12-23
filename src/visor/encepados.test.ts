/**
 * Fase EP3 (`docs/fem3d/encepados.md` §8): los encepados en la app. Los pedidos del worker dan lo de
 * `fem comprobar` y `fem armar` (las mismas funciones, sobre unas consultas aparte); cambiar uno no cambia
 * lo que se dice de los demás; y se dibujan en la planta, el alzado y el 3D. También la herramienta, las
 * operaciones y el formulario.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { edificioZapatas } from "../../validacion/co/modelosZapatas.ts";
import { consultasCorrida } from "../../validacion/mu/modelosCorrida.ts";
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ObraProyecto } from "../agente/obra.ts";
import { VERSION_ESQUEMA, type Proyecto } from "../agente/proyecto.ts";
import type { Escena } from "../agente/render/escena.ts";
import type { Consultas } from "../compilador/consultas.ts";
import type { ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { puntoEnPoligono } from "../compilador/poligonos.ts";
import { sha256 } from "../compilador/huella.ts";
import { tirantesEncepado } from "../comprobaciones/dibujoEncepado.ts";
import { armadoPropuestoEncepados, comprobarEncepados } from "../comprobaciones/encepados.ts";
import { armadoDeBorrador, borradorArmado, estaFijo, fijarCambios, gruposArmado, leerArmado, ponerArmado } from "../editor/armadoBarras.ts";
import { dibujoEncepado, encepadoCambiado, encepadosDibujo, idEncepado, leerIdEncepado, operacionEncepados } from "../editor/encepados.ts";
import { pasoEncepado } from "../editor/dibujo/encepado.ts";
import { pasoZapata } from "../editor/dibujo/zapata.ts";
import { ESTADO_INICIAL, type ContextoHerramienta, type Evento } from "../editor/dibujo/herramientas.ts";
import { aplicar } from "../editor/operaciones.ts";
import { geometriaZapata } from "../editor/zapatas.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { Atendedor } from "./atender.ts";
import { PIEZA_MICROPILOTE, type DatosArmar, type DatosComprobaciones, type FichaComprobacion } from "./comprobaciones.ts";
import type { ClasesSolido } from "./comprobacionVistas.ts";
import type { Pedido } from "./protocolo.ts";
import type { Sesion, VistaPlanta } from "./sesion.ts";
import type { Solido } from "./solido.ts";

const OBRA: ObraProyecto = {
  terreno: { cota: 0, nivelFreatico: 4, capas: [{ espesor: 2, tipo: "granular", rflim: 0, nspt: 12, E: 10000 }, { espesor: 20, tipo: "cohesivo", rflim: 0.12, nspt: 20, su: 120, E: 25000 }] },
  micropilotes: { inyeccion: "IU" },
};
let at: Atendedor;
let q: Consultas;
let m: ModeloFisico;
let puestos: ArmadoProyecto;
let armado: ArmadoProyecto;

const pedir = async <T>(p: Pedido): Promise<T> => {
  const r = await at.atender(p);
  if (!r.ok) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return r.valor as T;
};
const tabla = (a: ArmadoProyecto) => pedir<DatosComprobaciones>({ tipo: "comprobaciones", de: "encepados", armado: a });
/** La escena sin preparar, como la dibuja la sesión. */
const sesion = () => (at as unknown as { sesion: Sesion }).sesion;
const escena = (r: { valido: true; valor: Escena } | { valido: false; diagnosticos: { mensaje: string }[] }): Escena => {
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join());
  return r.valor;
};
const planta = () => geometriaZapata(m, "P1")!.planta;

beforeAll(async () => {
  const wasm = readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm"));
  await iniciarNucleo(wasm);
  m = edificioZapatas();
  q = consultasCorrida(m);
  at = new Atendedor(sha256(new Uint8Array(wasm)));
  await pedir({ tipo: "abrir", texto: JSON.stringify({ esquema: VERSION_ESQUEMA, modelo: m, obra: OBRA }) });
  await pedir({ tipo: "calcular" });
  puestos = { encepados: Object.fromEntries(m.pilares!.map((p) => [p.id, {}])), vigasCimentacion: { VC1: { de: "P1", a: "P2" } } };
  armado = (await pedir<DatosArmar>({ tipo: "armar", tipos: ["encepados"], armado: puestos })).armado;
});

describe("EP3: Comprobación", () => {
  it("lo que propone es lo de `fem armar`", () => {
    const r = comprobarEncepados(q, puestos, OBRA, { proponer: true });
    if (!r.valido) throw new Error("no propone");
    expect(armado).toEqual(JSON.parse(JSON.stringify({ ...puestos, ...armadoPropuestoEncepados(r.valor, puestos) })));
    expect(Object.values(armado.encepados!).every((e) => e.n !== undefined && e.inferior)).toBe(true);
  });

  it("la tabla y las fichas son las de `fem comprobar`, con el micropilote delante", async () => {
    const r = comprobarEncepados(q, armado, OBRA, { filas: true });
    if (!r.valido) throw new Error("no comprueba");
    const t = await tabla(armado);
    expect(t.partes[0]!.clave).toBe(PIEZA_MICROPILOTE);
    const es = t.partes.filter((p) => p.objeto?.endsWith("/E"));
    expect(es.map((p) => [p.pieza, p.cumple, p.aprovechamiento, p.texto, p.pendientes])).toEqual(r.valor.encepados.map((e) => [e.pilar, e.cumple, e.aprovechamiento, e.texto, e.pendientes.map((x) => x.motivo)]));
    const vs = t.partes.filter((p) => p.objeto?.endsWith("/VC"));
    expect(vs.map((p) => [p.pieza, p.cumple, p.aprovechamiento])).toEqual(r.valor.vigas!.map((v) => [v.id, v.cumple, v.aprovechamiento]));
    // El micropilote no cuenta como encepado
    expect(t.resumen.partes).toBe(es.length + vs.length);
    // Y su peor fila es la del encepado más cargado
    const mi = await pedir<FichaComprobacion>({ tipo: "comprobacion", de: "encepados", clave: PIEZA_MICROPILOTE, armado });
    const peor = Math.max(...r.valor.encepados.flatMap((e) => e.filas!.filter((f) => f.id === "micropilote-compresion").map((f) => f.aprovechamiento!)));
    expect(mi.filas.find((f) => f.id === "micropilote-compresion")!.aprovechamiento).toBe(peor);
    expect(mi.cumple).toBe(true);
    const f = await pedir<FichaComprobacion>({ tipo: "comprobacion", de: "encepados", clave: "P5", armado });
    expect(f.filas).toHaveLength(r.valor.encepados.find((e) => e.pilar === "P5")!.filas!.length);
  });

  it("cambiar uno sólo lo comprueba a él, y da lo de comprobarlos todos", async () => {
    await tabla(armado);
    const otro: ArmadoProyecto = { ...armado, encepados: { ...armado.encepados, P9: { ...armado.encepados!.P9!, h: armado.encepados!.P9!.h! + 0.1 } } };
    const t = await tabla(otro);
    expect(t.comprobadas).toBe(1);
    const r = comprobarEncepados(q, otro, OBRA);
    if (!r.valido) throw new Error("no comprueba");
    expect(t.partes.filter((p) => p.objeto?.endsWith("/E")).map((p) => p.aprovechamiento)).toEqual(r.valor.encepados.map((e) => e.aprovechamiento));
    // Los avisos que cuentan encepados, los mismos con uno que con todos
    const cuentan = (d: readonly { codigo: string }[]) => d.filter((x) => /por-defecto|solapados|sin-atar/.test(x.codigo));
    expect(cuentan(t.diagnosticos)).toEqual(cuentan(r.diagnosticos));
  });

  it("una viga, comprobada con uno de sus encepados, da lo mismo que con todos", () => {
    const [a, b] = [comprobarEncepados(q, armado, OBRA), comprobarEncepados(q, armado, OBRA, { ids: ["P2"] })];
    if (!a.valido || !b.valido) throw new Error("no comprueba");
    expect(b.valor.vigas).toEqual(a.valor.vigas);
    expect(b.valor.encepados[0]).toEqual(a.valor.encepados.find((e) => e.pilar === "P2"));
  });

  it("proponer uno, o la viga, no toca los demás", async () => {
    const vaciado: ArmadoProyecto = { ...armado, encepados: { ...armado.encepados, P9: {} } };
    const uno = await pedir<DatosArmar>({ tipo: "armar", tipos: ["encepados"], ids: ["P9"], armado: vaciado });
    expect(uno.armado.encepados).toEqual(armado.encepados);
    expect(uno.armado.micropilote).toEqual(armado.micropilote);
    expect(uno.resumen.encepados).toMatchObject({ partes: 1, propuestas: 1 });
    const viga = await pedir<DatosArmar>({ tipo: "armar", tipos: ["encepados"], viga: ["P1", "P2"], armado: { ...armado, vigasCimentacion: { VC1: { de: "P1", a: "P2" } } } });
    expect(viga.armado).toEqual(armado);
  });

  it("los pilares con encepado no se proponen como zapatas", async () => {
    const r = await pedir<DatosArmar>({ tipo: "armar", tipos: ["zapatas", "encepados"], armado: puestos });
    expect(r.resumen.zapatas).toBeUndefined();
    expect(r.armado.zapatas).toBeUndefined();
  });

  it("se dibujan en la planta, el alzado y el 3D, con sus micropilotes", async () => {
    const n = Object.values(armado.encepados!).reduce((s, e) => s + e.n!, 0);
    for (const vista of [{ vista: "comprobacion", de: "encepados", armado, datos: {}, dibujo: "armado" }, { vista: "modelo", encepados: encepadosDibujo(armado, OBRA)! }] as const) {
      const e = escena(sesion().escenaA4(planta(), vista as VistaPlanta));
      expect(e.primitivas.filter((p) => p.tipo === "poligono" && p.estilo === "micropilote")).toHaveLength(n);
      expect(new Set(e.primitivas.flatMap((p) => ("objeto" in p && p.objeto?.endsWith("/E") ? [p.objeto] : []))).size).toBe(m.pilares!.length);
    }
    const p = geometriaZapata(m, "P1")!.punto;
    const plano = { desde: [p[0] - 1, p[1]] as Vec2, hasta: [p[0] + 20, p[1]] as Vec2 };
    for (const alz of [sesion().alzadoA4(plano, undefined, undefined, undefined, undefined, undefined, { encepados: encepadosDibujo(armado, OBRA)! }), sesion().alzadoA4(plano, undefined, undefined, undefined, undefined, { de: "encepados", armado })]) expect(escena(alz).primitivas.some((x) => x.tipo === "poligono" && x.estilo === "micropilote" && x.objeto === "P1/E")).toBe(true);
    // El 3D: el mismo sólido para las clases que para el dibujo, y las piezas de un color
    const sol = await pedir<Solido>({ tipo: "solido", zapatas: {}, vigasCimentacion: armado.vigasCimentacion!, encepados: encepadosDibujo(armado, OBRA)! });
    const cl = await pedir<ClasesSolido>({ tipo: "comprobacion-solido", de: "encepados", armado, datos: {} });
    expect(cl.clase).toHaveLength(sol.objeto.length);
    const i = sol.objetos.findIndex((o) => o.id === "P5/E");
    expect([...cl.clase].filter((_, t) => sol.objeto[t] === i).every((c) => c > 0)).toBe(true);
  });
});

describe("EP3: el editor", () => {
  const ctx = (a: ArmadoProyecto | undefined, n?: 2 | 3 | 4 | 6): ContextoHerramienta => ({ modelo: m, planta: planta(), plantillas: n ? { encepado: { n } } : {}, armado: a }) as unknown as ContextoHerramienta;
  const clic = (id: string): Evento => ({ tipo: "punto", p: geometriaZapata(m, id)!.punto, radio: 0.1 }) as Evento;
  const poner = (a: ArmadoProyecto | undefined, op: Parameters<typeof aplicar>[1]) => {
    const r = aplicar({ esquema: VERSION_ESQUEMA, modelo: m, ...(a ? { armado: a } : {}) } as Proyecto, op);
    if (!r.ok) throw new Error(r.errores.map((e) => e.mensaje).join());
    return r.proyecto.armado;
  };

  it("un clic lo pone, en lugar de la zapata; una ventana, en todos", () => {
    const zap: ArmadoProyecto = { zapatas: { P1: { B: 2, L: 2, h: 0.5 }, P2: {} } };
    const r = pasoEncepado(ESTADO_INICIAL, clic("P1"), ctx(zap, 3));
    expect(r.hecho!.etiqueta).toBe("Encepado de P1, en lugar de su zapata");
    const a = poner(zap, r.hecho!.operacion!);
    expect(a!.encepados).toEqual({ P1: { n: 3, fijas: ["n"] } });
    expect(Object.keys(a!.zapatas!)).toEqual(["P2"]);
    expect(pasoEncepado(ESTADO_INICIAL, clic("P1"), ctx(a)).error).toMatch(/ya tiene encepado/);
    expect(pasoZapata(ESTADO_INICIAL, clic("P1"), ctx(a)).error).toMatch(/encepado de micropilotes/);
    const v = pasoEncepado(ESTADO_INICIAL, { tipo: "ventana", caja: [-100, -100, 100, 100], modo: "dentro" } as Evento, ctx(a));
    expect(Object.keys(poner(a, v.hecho!.operacion!)!.encepados!)).toHaveLength(m.pilares!.length);
  });

  it("las medidas escritas son del usuario; sin ellas, un contorno provisional", () => {
    const g = geometriaZapata(m, "P1")!;
    expect(dibujoEncepado(g, {}, { perforacion: 180 })).toMatchObject({ provisional: true, micropilotes: [] });
    const r = encepadoCambiado({}, { n: 4, separacion: 0.75, h: 0.8 });
    if (!r.ok) throw new Error(r.mensaje);
    expect(r.encepado.fijas).toEqual(["h", "n", "separacion"]);
    const d = dibujoEncepado(g, r.encepado, { perforacion: 180, micropilote: { longitud: 14 } });
    expect(d.provisional).toBe(false);
    expect(d.micropilotes).toHaveLength(4);
    for (const p of d.micropilotes) expect(puntoEnPoligono(p, d.contorno)).toBe(true);
    expect([d.largo, d.cortados]).toEqual([3, true]);
    expect(encepadoCambiado({}, { n: 5 as 4 })).toMatchObject({ ok: false });
    expect(leerIdEncepado(m, { encepados: { P1: {} } }, idEncepado("P1"))).toBe("P1");
    expect(operacionEncepados({ encepados: { P1: {} } }, { P1: null })).toEqual({ op: "armado", armado: null });
  });

  it("los tirantes no se salen del encepado", () => {
    for (const n of [2, 3, 4, 6] as const) {
      const e = { n, separacion: 0.75, h: 0.8, inferior: { diametro: 16, nx: 5, ny: 4 } };
      const d = dibujoEncepado(geometriaZapata(m, "P1")!, e, { perforacion: 180 });
      const l = tirantesEncepado(e, d.micropilotes as [number, number][], d.contorno as [number, number][], 180, 50);
      expect(l).toHaveLength({ 2: 5, 3: 15, 4: 18, 6: 23 }[n]);
      for (const p of l.flat()) expect(puntoEnPoligono(p as Vec2, d.contorno)).toBe(true);
    }
  });

  it("el formulario: lo que se escribe queda fijado y vuelve igual; quitar el armado deja el encepado", () => {
    const parte = { pieza: "P5", clave: "P5", armado: { tipo: "encepado" } };
    const suyo = leerArmado(armado, "encepados", parte)!;
    const gs = gruposArmado({ tipo: "encepado", armado: armado.encepados!.P5! });
    const b = borradorArmado(suyo, gs);
    expect(armadoDeBorrador(suyo, gs, b)).toEqual({ ok: true, armado: suyo });
    const r = armadoDeBorrador(suyo, gs, { ...b, h: "1,2" });
    if (!r.ok) throw new Error(r.error);
    const nuevo = fijarCambios(suyo, r.armado, gs) as { h: number; fijas: string[] };
    expect([nuevo.h, nuevo.fijas]).toEqual([1.2, ["h"]]);
    expect(estaFijo(nuevo, gs.find((g) => g.titulo === "Canto")!)).toBe(true);
    expect(ponerArmado({ encepados: { P5: { giro: 90, n: 4 } } }, "encepados", parte, null).encepados).toEqual({ P5: { giro: 90 } });
    const mi = { pieza: PIEZA_MICROPILOTE, clave: PIEZA_MICROPILOTE, armado: { tipo: "micropilote" } };
    const gm = gruposArmado({ tipo: "micropilote", armado: armado.micropilote! });
    const bm = borradorArmado(leerArmado(armado, "encepados", mi), gm);
    const rm = armadoDeBorrador(armado.micropilote, gm, { ...bm, longitud: "20" });
    if (!rm.ok) throw new Error(rm.error);
    expect(ponerArmado(armado, "encepados", mi, fijarCambios(armado.micropilote as never, rm.armado, gm)).micropilote).toMatchObject({ longitud: 20, fijas: ["longitud"] });
  });
});
