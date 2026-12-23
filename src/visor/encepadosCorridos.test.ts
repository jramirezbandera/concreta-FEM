/**
 * Fase EP4 (`docs/fem3d/encepados.md` §9): los encepados corridos de los muros en la app. El worker da lo de
 * `fem comprobar` y `fem armar`; se dibujan en la planta, el alzado y el 3D con todos sus micropilotes; y la
 * herramienta, las operaciones y el formulario.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { OBRA_EP } from "../../validacion/ep/congelarEncepados.ts";
import { consultasCorrida, medianeraDosMuros } from "../../validacion/mu/modelosCorrida.ts";
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import { VERSION_ESQUEMA, type Proyecto } from "../agente/proyecto.ts";
import type { Consultas } from "../compilador/consultas.ts";
import type { ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { sha256 } from "../compilador/huella.ts";
import { armadoPropuestoEncepados, comprobarEncepados } from "../comprobaciones/encepados.ts";
import { armadoDeBorrador, borradorArmado, estaFijo, fijarCambios, gruposArmado } from "../editor/armadoBarras.ts";
import { pasoEncepado } from "../editor/dibujo/encepado.ts";
import { ESTADO_INICIAL, type ContextoHerramienta, type Evento } from "../editor/dibujo/herramientas.ts";
import { pasoZapataCorrida } from "../editor/dibujo/zapataCorrida.ts";
import { encepadosDibujo } from "../editor/encepados.ts";
import { dibujosCorridos, idEncepadoCorrido, leerIdEncepadoCorrido, operacionEncepadosCorridos } from "../editor/encepadosCorridos.ts";
import { aplicar } from "../editor/operaciones.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { Atendedor } from "./atender.ts";
import type { DatosArmar, DatosComprobaciones, FichaComprobacion } from "./comprobaciones.ts";
import type { ClasesSolido } from "./comprobacionVistas.ts";
import type { Pedido } from "./protocolo.ts";
import type { Sesion, VistaPlanta } from "./sesion.ts";
import type { Solido } from "./solido.ts";

let at: Atendedor;
let q: Consultas;
let m: ModeloFisico;
let puestos: ArmadoProyecto;
let armado: ArmadoProyecto;
let ids: string[];

const pedir = async <T>(p: Pedido): Promise<T> => {
  const r = await at.atender(p);
  if (!r.ok) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return r.valor as T;
};

beforeAll(async () => {
  const wasm = readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm"));
  await iniciarNucleo(wasm);
  m = medianeraDosMuros();
  ids = m.muros!.map((w) => w.id);
  q = consultasCorrida(m);
  at = new Atendedor(sha256(new Uint8Array(wasm)));
  await pedir({ tipo: "abrir", texto: JSON.stringify({ esquema: VERSION_ESQUEMA, modelo: m, obra: OBRA_EP }) });
  await pedir({ tipo: "calcular" });
  puestos = { encepadosCorridos: Object.fromEntries(ids.map((id) => [id, {}])) };
  armado = (await pedir<DatosArmar>({ tipo: "armar", tipos: ["encepados"], armado: puestos })).armado;
});

describe("EP4: Comprobación", () => {
  it("lo que propone es lo de `fem armar`, y no toca a los pilares", () => {
    const r = comprobarEncepados(q, puestos, OBRA_EP, { proponer: true });
    if (!r.valido) throw new Error("no propone");
    expect(armado).toEqual(JSON.parse(JSON.stringify({ ...puestos, ...armadoPropuestoEncepados(r.valor, puestos) })));
    expect(ids.every((id) => armado.encepadosCorridos![id]!.h !== undefined)).toBe(true);
    expect(armado.encepados).toBeUndefined();
  });

  it("la tabla y la ficha son las de `fem comprobar`", async () => {
    const r = comprobarEncepados(q, armado, OBRA_EP, { filas: true });
    if (!r.valido) throw new Error("no comprueba");
    const t = await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de: "encepados", armado });
    const es = t.partes.filter((p) => p.objeto?.endsWith("/EC"));
    expect(es.map((p) => [p.pieza, p.cumple, p.aprovechamiento, p.texto])).toEqual(r.valor.corridos!.map((c) => [c.muro, c.cumple, c.aprovechamiento, c.texto]));
    const f = await pedir<FichaComprobacion>({ tipo: "comprobacion", de: "encepados", clave: `EC:${ids[0]}`, armado });
    const c = r.valor.corridos!.find((x) => x.muro === ids[0])!;
    expect(f.filas).toHaveLength(c.filas!.length);
    expect(f.geometria).toMatchObject({ tipo: "encepadoCorrido", micropilotes: { length: c.micropilotes!.length } });
  });

  it("cambiar uno vuelve a comprobar el que se une a él", async () => {
    const otro: ArmadoProyecto = { ...armado, encepadosCorridos: { ...armado.encepadosCorridos, [ids[0]!]: { ...armado.encepadosCorridos![ids[0]!]!, h: 0.9 } } };
    const t = await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de: "encepados", armado: otro });
    const r = comprobarEncepados(q, otro, OBRA_EP, { filas: true });
    if (!r.valido) throw new Error("no comprueba");
    expect(t.partes.filter((p) => p.objeto?.endsWith("/EC")).map((p) => p.aprovechamiento)).toEqual(r.valor.corridos!.map((c) => c.aprovechamiento));
  });

  it("se dibujan en la planta, el alzado y el 3D, con los mismos micropilotes que se comprueban", async () => {
    const r = comprobarEncepados(q, armado, OBRA_EP, { filas: true });
    if (!r.valido) throw new Error("no comprueba");
    const enc = encepadosDibujo(armado, OBRA_EP)!;
    const planos = [...dibujosCorridos(m, enc).values()].reduce((s, d) => s + d.micropilotes.length, 0);
    expect(planos).toBe(r.valor.resumen.micropilotes);
    const s = (at as unknown as { sesion: Sesion }).sesion;
    const planta = m.muros![0]!.desde;
    for (const vista of [{ vista: "comprobacion", de: "encepados", armado, datos: {}, dibujo: "armado" }, { vista: "modelo", encepados: enc }] as const) {
      const e = s.escenaA4(planta, vista as VistaPlanta);
      if (!e.valido) throw new Error("sin escena");
      const suyos = e.valor.primitivas.filter((p) => p.tipo === "poligono" && p.estilo === "micropilote");
      expect(suyos).toHaveLength(planos);
      expect(new Set(suyos.map((p) => ("objeto" in p ? p.objeto : "")))).toEqual(new Set(ids.map(idEncepadoCorrido)));
    }
    const w = m.muros![0]!;
    const [a, b] = [w.puntos[0]! as Vec2, w.puntos[1]! as Vec2];
    const al = s.alzadoA4({ desde: a, hasta: b }, undefined, undefined, undefined, undefined, { de: "encepados", armado });
    if (!al.valido) throw new Error("sin alzado");
    expect(al.valor.primitivas.some((x) => x.tipo === "poligono" && x.objeto === idEncepadoCorrido(w.id))).toBe(true);
    const sol = await pedir<Solido>({ tipo: "solido", encepados: enc });
    const cl = await pedir<ClasesSolido>({ tipo: "comprobacion-solido", de: "encepados", armado, datos: {} });
    expect(cl.clase).toHaveLength(sol.objeto.length);
    const i = sol.objetos.findIndex((o) => o.id === idEncepadoCorrido(w.id));
    expect(i).toBeGreaterThanOrEqual(0);
    expect([...cl.clase].filter((_, t) => sol.objeto[t] === i).every((c) => c > 0)).toBe(true);
  });
});

describe("EP4: el editor", () => {
  const ctx = (a: ArmadoProyecto | undefined, medianera = false): ContextoHerramienta => ({ modelo: m, planta: m.muros![0]!.desde, plantillas: medianera ? { encepado: { medianera: true } } : {}, armado: a }) as unknown as ContextoHerramienta;
  /** Un clic a un cuarto del primer tramo, a 5 cm de su eje hacia un lado. */
  const clic = (i: number, y = 0): Evento => {
    const [a, b] = [m.muros![i]!.puntos[0]!, m.muros![i]!.puntos[1]!];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    return { tipo: "punto", p: [a[0] + (b[0] - a[0]) / 4 + y * u[1]!, a[1] + (b[1] - a[1]) / 4 - y * u[0]!], radio: 0.1 } as Evento;
  };
  const poner = (a: ArmadoProyecto | undefined, op: Parameters<typeof aplicar>[1]) => {
    const r = aplicar({ esquema: VERSION_ESQUEMA, modelo: m, ...(a ? { armado: a } : {}) } as Proyecto, op);
    if (!r.ok) throw new Error(r.errores.map((e) => e.mensaje).join());
    return r.proyecto.armado;
  };

  it("un clic en un muro lo pone, en lugar de su zapata corrida; con medianera, en la cara del clic", () => {
    const zap: ArmadoProyecto = { zapatasCorridas: { [ids[0]!]: { h: 0.5 } } };
    const r = pasoEncepado(ESTADO_INICIAL, clic(0), ctx(zap));
    expect(r.hecho!.etiqueta).toBe(`Encepado corrido de ${ids[0]}, en lugar de su zapata`);
    const a = poner(zap, r.hecho!.operacion!)!;
    expect(a.encepadosCorridos).toEqual({ [ids[0]!]: {} });
    expect(a.zapatasCorridas).toBeUndefined();
    expect(pasoEncepado(ESTADO_INICIAL, clic(0), ctx(a)).error).toMatch(/ya tiene/);
    expect(pasoZapataCorrida(ESTADO_INICIAL, clic(0), ctx(a)).error).toBeTruthy();
    const lado = (y: number) => poner(undefined, pasoEncepado(ESTADO_INICIAL, clic(0, y), ctx(undefined, true)).hecho!.operacion!)!.encepadosCorridos![ids[0]!]!.lindero;
    expect([lado(-0.05), lado(0.05)].sort()).toEqual(["derecha", "izquierda"]);
  });

  it("su id lleva a su muro, y quitarlo lo quita del proyecto", () => {
    expect(leerIdEncepadoCorrido(m, armado, idEncepadoCorrido(ids[0]!))).toBe(ids[0]);
    expect(leerIdEncepadoCorrido(m, {}, idEncepadoCorrido(ids[0]!))).toBeNull();
    expect(poner(puestos, operacionEncepadosCorridos(puestos, Object.fromEntries(ids.map((id) => [id, null]))))?.encepadosCorridos).toBeUndefined();
  });

  it("el formulario: el tresbolillo y las filas van y vuelven, y lo cambiado queda fijado", () => {
    const e = armado.encepadosCorridos![ids[0]!]!;
    const grupos = gruposArmado({ tipo: "encepadoCorrido", armado: e, muro: ids[0]! });
    const b = borradorArmado(e, grupos);
    expect(b.filas).toBe(String(e.filas));
    const igual = armadoDeBorrador(e, grupos, b);
    expect(igual).toEqual({ ok: true, armado: e });
    for (const [texto, valor] of [["tresbolillo", "tresbolillo"], ["2", 2]] as const) {
      const r = armadoDeBorrador(e, grupos, { ...b, filas: texto, entreFilas: "0,8", "transversal.n": "4", "transversal.diametro": "16" });
      if (!r.ok) throw new Error(r.error);
      expect(r.armado).toMatchObject({ filas: valor, entreFilas: 0.8, transversal: { n: 4, diametro: 16 } });
      expect(borradorArmado(r.armado, grupos).filas).toBe(texto);
    }
    const h = armadoDeBorrador(e, grupos, { ...b, h: "0,95" });
    if (!h.ok) throw new Error(h.error);
    const f = fijarCambios(e, h.armado, grupos);
    expect(grupos.filter((g) => estaFijo(f, g)).map((g) => g.titulo)).toEqual(["Canto"]);
  });
});
