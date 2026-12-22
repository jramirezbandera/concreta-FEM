/**
 * Fase MU5: los muros y sus zapatas corridas en el worker de Comprobación. Los números son los de
 * `fem comprobar` y `fem armar` (`comprobarMuros`, `comprobarZapatas` con sus corridas): aquí sólo se
 * cambia la forma, como en CO6. Con la medianera de MU4 (un muro en el lindero, con tres pilares
 * interiores y su losa), con y sin vigas centradoras.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { consultasCorrida, medianera, medianeraDosMuros, OBRA_CORRIDA } from "../../validacion/mu/modelosCorrida.ts";
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import { VERSION_ESQUEMA } from "../agente/proyecto.ts";
import type { Consultas } from "../compilador/consultas.ts";
import { despieceCorrida, despieceMuro, geometriaCorrida } from "../comprobaciones/despieceMuros.ts";
import { pesoBarra } from "../comprobaciones/despieceVigas.ts";
import { armadoPropuestoMuros, comprobarMuros } from "../comprobaciones/muros.ts";
import { armadoPropuestoZapatas, armadoPropuestoZapatasCorridas, comprobarZapatas } from "../comprobaciones/zapatas.ts";
import { gruposArmado, armadoDeBorrador, borradorArmado, ponerArmado } from "../editor/armadoBarras.ts";
import { contornoCorrida, cortesCorridas, idZapataCorrida } from "../editor/zapatasCorridas.ts";
import { sha256 } from "../compilador/huella.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { Atendedor } from "./atender.ts";
import { COLOR_APROVECHAMIENTO } from "./comprobaciones.ts";
import { CLASES, clasesSolido, vistaAlzadoComprobacion } from "./comprobacionVistas.ts";
import { claseAprovechamiento, comprobacionesInforme, type DatosArmar, type DatosComprobaciones, type FichaComprobacion, type TipoComprobacion } from "./comprobaciones.ts";
import type { Escena } from "../agente/render/escena.ts";
import type { Pedido } from "./protocolo.ts";
import type { Sesion } from "./sesion.ts";

let at: Atendedor;
let q: Consultas;
let propuesto: DatosArmar;
const modelo = medianera();

const pedir = async <T>(p: Pedido): Promise<T> => {
  const r = await at.atender(p);
  if (!r.ok) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return r.valor as T;
};
const tabla = (de: TipoComprobacion, armado?: ArmadoProyecto) => pedir<DatosComprobaciones>({ tipo: "comprobaciones", de, ...(armado ? { armado } : {}) });

beforeAll(async () => {
  const wasm = readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm"));
  await iniciarNucleo(wasm);
  at = new Atendedor(sha256(new Uint8Array(wasm)));
  await pedir({ tipo: "abrir", texto: JSON.stringify({ esquema: VERSION_ESQUEMA, modelo, obra: OBRA_CORRIDA }) });
  await pedir({ tipo: "calcular" });
  q = consultasCorrida(modelo);
  propuesto = await pedir<DatosArmar>({ tipo: "armar", tipos: ["muros", "zapatas"] });
}, 600_000);

describe("MU5: los muros y las zapatas corridas en el worker", () => {
  it("sin armado, el muro y su zapata corrida salen «sin armado», como en `fem comprobar`", async () => {
    const m = await tabla("muros");
    expect(m.partes.map((p) => [p.clave, p.origen, p.cumple])).toEqual([["M", "sin-armado", false]]);
    const z = await tabla("zapatas");
    const corrida = z.partes.find((p) => p.clave === "ZK:M")!;
    expect([corrida.origen, corrida.objeto, corrida.planta]).toEqual(["sin-armado", idZapataCorrida("M"), "N0"]);
    // Los pilares que arrancan en el muro no llevan zapata aislada; los demás, sí
    expect(z.partes.map((p) => p.clave).sort()).toEqual(["P1", "P2", "P3", "ZK:M"]);
  });

  it("lo propuesto es lo de `fem armar`: el muro y luego su corrida, con el armado del muro propuesto", () => {
    const rm = comprobarMuros(q, undefined, undefined, { proponer: true });
    if (!rm.valido) throw new Error("no propone el muro");
    const muros = armadoPropuestoMuros(rm.valor, undefined);
    const rf = comprobarZapatas(q, undefined, OBRA_CORRIDA, { proponer: true, armadoMuros: muros });
    if (!rf.valido) throw new Error("no propone las zapatas");
    expect(propuesto.armado).toEqual({ muros, zapatas: armadoPropuestoZapatas(rf.valor, undefined), zapatasCorridas: armadoPropuestoZapatasCorridas(rf.valor, undefined) });
    expect(propuesto.resumen.muros).toEqual({ partes: 1, propuestas: 1, sinPropuesta: 0 });
  });

  it("con lo propuesto, las tablas y las fichas son las de `fem comprobar`, fila a fila", async () => {
    const a = propuesto.armado;
    const rm = comprobarMuros(q, a.muros, undefined, { filas: true });
    const rf = comprobarZapatas(q, a.zapatas, OBRA_CORRIDA, { filas: true, corridas: a.zapatasCorridas!, armadoMuros: a.muros! });
    if (!rm.valido || !rf.valido) throw new Error("no comprueba");
    const m = await tabla("muros", a);
    expect(m.partes.map((p) => [p.clave, p.cumple, p.aprovechamiento, p.texto, p.manda?.id])).toEqual(rm.valor.muros.map((x) => [x.muro, x.cumple, x.aprovechamiento, x.texto, x.manda?.id]));
    const z = await tabla("zapatas", a);
    const corridas = z.partes.filter((p) => p.clave.startsWith("ZK:"));
    expect(corridas.map((p) => [p.pieza, p.cumple, p.aprovechamiento, p.texto, p.manda?.id])).toEqual(rf.valor.corridas!.map((x) => [x.muro, x.cumple, x.aprovechamiento, x.texto, x.manda?.id]));
    expect(z.partes.filter((p) => !p.clave.startsWith("ZK:")).map((p) => [p.clave, p.cumple, p.aprovechamiento])).toEqual(rf.valor.zapatas.map((x) => [x.pilar, x.cumple, x.aprovechamiento]));
    // La ficha del muro: todas sus filas, su armado y su alzado desarrollado
    const fm = await pedir<FichaComprobacion>({ tipo: "comprobacion", de: "muros", clave: "M", armado: a });
    expect(fm.filas.length).toBe(rm.valor.muros[0]!.filas!.length);
    expect(fm.armado).toEqual({ tipo: "muros", armado: a.muros!.M });
    if (fm.geometria.tipo !== "muros") throw new Error("sin geometría");
    expect([fm.geometria.espesor, fm.geometria.largo, fm.geometria.tramos.length]).toEqual([modelo.muros![0]!.espesor, Math.hypot(...(modelo.muros![0]!.puntos[1]! as [number, number])), 1]);
    expect(fm.geometria.alto).toBeGreaterThan(0);
    // La de la corrida: sus filas, su armado y el contorno de sus tramos (el del editor, sin comprobar)
    const fz = await pedir<FichaComprobacion>({ tipo: "comprobacion", de: "zapatas", clave: "ZK:M", armado: a });
    expect(fz.filas.length).toBe(rf.valor.corridas![0]!.filas!.length);
    expect(fz.armado).toEqual({ tipo: "zapataCorrida", armado: a.zapatasCorridas!.M, muro: "M" });
    if (fz.geometria.tipo !== "zapataCorrida") throw new Error("sin geometría");
    const dibujado = contornoCorrida(modelo.muros![0]!, a.zapatasCorridas!.M!);
    expect(dibujado.provisional).toBe(false);
    // La planta de la ficha, de una pieza, es la que dibuja el editor
    expect(fz.geometria.planta.anillos.length).toBe(dibujado.anillos.length);
    fz.geometria.planta.anillos.forEach((a, i) => a.forEach((p, k) => p.forEach((x, j) => expect(x).toBeCloseTo(dibujado.anillos[i]![k]![j]!, 9))));
  });

  it("la caché: cambiar el muro vuelve a comprobar el muro y su corrida (su arranque), no los pilares", async () => {
    const a = propuesto.armado;
    expect((await tabla("muros", a)).comprobadas).toBe(0);
    expect((await tabla("zapatas", a)).comprobadas).toBe(0);
    const m = a.muros!.M!;
    const cambiado: ArmadoProyecto = { ...a, muros: { M: { ...m, vertical: { ...m.vertical, izquierda: { ...m.vertical.izquierda, separacion: 300 } } } } };
    expect((await tabla("muros", cambiado)).comprobadas).toBe(1);
    const z = await tabla("zapatas", cambiado);
    expect(z.comprobadas).toBe(1);
    const rf = comprobarZapatas(q, a.zapatas, OBRA_CORRIDA, { corridas: a.zapatasCorridas!, armadoMuros: cambiado.muros! });
    if (!rf.valido) throw new Error("no comprueba");
    expect(z.partes.find((p) => p.clave === "ZK:M")!.aprovechamiento).toBe(rf.valor.corridas![0]!.aprovechamiento);
  });

  it("con centradoras, la corrida y los pilares interiores van juntos: cambiar la corrida vuelve a comprobar los pilares", async () => {
    const a: ArmadoProyecto = { ...propuesto.armado, zapatasCorridas: { M: { ...propuesto.armado.zapatasCorridas!.M!, centradoras: { P1: {}, P2: {}, P3: {} } } } };
    await tabla("zapatas", a);
    const otra: ArmadoProyecto = { ...a, zapatasCorridas: { M: { ...a.zapatasCorridas!.M!, h: (a.zapatasCorridas!.M!.h ?? 0.5) + 0.1 } } };
    const z = await tabla("zapatas", otra);
    expect(z.comprobadas).toBe(4);
    const rf = comprobarZapatas(q, otra.zapatas, OBRA_CORRIDA, { corridas: otra.zapatasCorridas!, armadoMuros: otra.muros! });
    if (!rf.valido) throw new Error("no comprueba");
    expect(z.partes.filter((p) => !p.clave.startsWith("ZK:")).map((p) => [p.clave, p.aprovechamiento])).toEqual(rf.valor.zapatas.map((x) => [x.pilar, x.aprovechamiento]));
  });

  it("el formulario: el armado del muro y el de la corrida, de vuelta al proyecto sin perder lo que no edita", async () => {
    const a = propuesto.armado;
    const fm = await pedir<FichaComprobacion>({ tipo: "comprobacion", de: "muros", clave: "M", armado: a });
    const gm = gruposArmado(fm.armado);
    const bm = borradorArmado(fm.armado.armado, gm);
    const rm = armadoDeBorrador(fm.armado.armado, gm, { ...bm, "vertical.izquierda.separacion": "175" });
    if (!rm.ok) throw new Error(rm.error);
    const nuevo = ponerArmado(a, "muros", { pieza: "M", clave: "M" }, rm.armado);
    expect(nuevo.muros!.M!.vertical.izquierda.separacion).toBe(175);
    expect({ ...nuevo.muros!.M!, vertical: a.muros!.M!.vertical }).toEqual(a.muros!.M);
    // La corrida (sin lindero: los dos vuelos), con lo que no edita intacto
    const fz = await pedir<FichaComprobacion>({ tipo: "comprobacion", de: "zapatas", clave: "ZK:M", armado: a });
    const gz = gruposArmado(fz.armado);
    expect(gz[0]!.campos.map((c) => c.ruta)).toEqual(["vueloIzquierda", "vueloDerecha", "h"]);
    const rz = armadoDeBorrador(fz.armado.armado, gz, { ...borradorArmado(fz.armado.armado, gz), h: "0,9" });
    if (!rz.ok) throw new Error(rz.error);
    const corrida = { tipo: "zapataCorrida" };
    const conZ = ponerArmado(a, "zapatas", { pieza: "M", clave: "ZK:M", armado: corrida }, rz.armado);
    expect(conZ.zapatasCorridas!.M).toEqual({ ...a.zapatasCorridas!.M, h: 0.9 });
    // Sin nada de Modelo, quitarla la quita entera
    expect(ponerArmado(a, "zapatas", { pieza: "M", clave: "ZK:M", armado: corrida }, null).zapatasCorridas).toBeUndefined();
    // Con lindero, el vuelo de ese lado no se edita, y quitar el armado deja el lindero
    const medianera: ArmadoProyecto = { ...a, zapatasCorridas: { M: { ...a.zapatasCorridas!.M!, lindero: "izquierda" } } };
    expect(gruposArmado({ tipo: "zapataCorrida", muro: "M", armado: medianera.zapatasCorridas!.M })[0]!.campos.map((c) => c.ruta)).toEqual(["vueloDerecha", "h"]);
    expect(ponerArmado(medianera, "zapatas", { pieza: "M", clave: "ZK:M", armado: corrida }, null).zapatasCorridas!.M).toEqual({ lindero: "izquierda" });
  });

  it("la planta: el muro y la zapata corrida, del color de su aprovechamiento; y el informe, con los dos", async () => {
    const a = propuesto.armado;
    const sesion = (at as unknown as { sesion: { escenaA4: (p: string, v: unknown) => { valido: true; valor: Escena } } }).sesion;
    const muros = sesion.escenaA4("N1", { vista: "comprobacion", de: "muros", armado: a }).valor;
    expect(muros.primitivas.some((p) => p.tipo === "poligono" && p.objeto === "M" && !!p.relleno)).toBe(true);
    const zap = sesion.escenaA4("N0", { vista: "comprobacion", de: "zapatas", armado: a }).valor;
    expect(zap.primitivas.filter((p) => p.tipo === "poligono" && p.objeto === idZapataCorrida("M")).length).toBeGreaterThan(0);
    // El alzado del eje del muro: el muro y su zapata, del color de su aprovechamiento (el de la tabla)
    const ses = (at as unknown as { sesion: Parameters<typeof vistaAlzadoComprobacion>[0] }).sesion;
    const plano = { desde: [0, -1] as [number, number], hasta: [0, 9] as [number, number] };
    const tm = await tabla("muros", a);
    const tz = await tabla("zapatas", a);
    const am = vistaAlzadoComprobacion(ses, plano, "muros", a, { huella: "x".repeat(64) });
    if (!am.valido) throw new Error("sin alzado");
    const pm = am.valor.primitivas.filter((p) => p.tipo === "poligono" && p.objeto === "M" && p.estilo === "contorno");
    expect(pm.length).toBe(1);
    expect(pm[0]!.tipo === "poligono" && pm[0]!.relleno).toBe(COLOR_APROVECHAMIENTO[claseAprovechamiento(tm.partes[0]!)]);
    const az = vistaAlzadoComprobacion(ses, plano, "zapatas", a, { huella: "x".repeat(64) });
    if (!az.valido) throw new Error("sin alzado");
    const pz = az.valor.primitivas.filter((p) => p.tipo === "poligono" && p.objeto === idZapataCorrida("M"));
    expect(pz.length).toBe(1);
    // A lo largo de todo el muro (8 m), con el canto de la zapata bajo la cota de la cimentación
    if (pz[0]!.tipo !== "poligono") throw new Error();
    const [us, zs] = [pz[0]!.anillos[0]!.map((q) => q[0]), pz[0]!.anillos[0]!.map((q) => q[1])];
    expect(Math.max(...us) - Math.min(...us)).toBeCloseTo(8, 9);
    expect(Math.max(...zs) - Math.min(...zs)).toBeCloseTo(a.zapatasCorridas!.M!.h!, 12);
    // El 3D: el muro y la zapata corrida, con su clase
    const sol = ses.solido(true, a.zapatas, undefined, undefined, a.zapatasCorridas);
    const cz = clasesSolido(ses, "zapatas", a, sol);
    const cm = clasesSolido(ses, "muros", a, sol);
    if (!cz.valido || !cm.valido) throw new Error("sin clases");
    const de = (id: string) => [...cz.valor.clase].filter((_, t) => sol.objetos[sol.objeto[t]!]!.id === id);
    const clZ = 1 + CLASES.indexOf(claseAprovechamiento(tz.partes.find((p) => p.clave === "ZK:M")!));
    expect(de(idZapataCorrida("M")).length).toBeGreaterThan(0);
    expect(new Set(de(idZapataCorrida("M")))).toEqual(new Set([clZ]));
    const enMuro = [...cm.valor.clase].filter((_, t) => sol.objetos[sol.objeto[t]!]!.id === "M" && sol.objetos[sol.objeto[t]!]!.tipo === "muro");
    expect(new Set(enMuro)).toEqual(new Set([1 + CLASES.indexOf(claseAprovechamiento(tm.partes[0]!))]));
    const inf = comprobacionesInforme(q, a, undefined, { terreno: OBRA_CORRIDA.terreno, hormigon: OBRA_CORRIDA.materiales?.zapatas } as never);
    // (las losas, los pilares y el punzonamiento, sin armado; los muros, las zapatas aisladas y las corridas, cada uno en su grupo)
    expect(inf!.tipos.map((t) => t.tipo)).toEqual(["pilares", "losas", "punzonamiento", "muros", "zapatas", "zapatasCorridas"]);
    expect(inf!.tipos.find((t) => t.tipo === "zapatasCorridas")!.partes.map((p) => [p.pieza, p.cumple])).toEqual([["M", true]]);
  });
});

describe("§15: la junta de dos muros en el worker", () => {
  it("la L de dos muros: las fichas de sus corridas, cortadas en la junta como las dibuja el editor, y la junta en sus filas", async () => {
    const dos = medianeraDosMuros();
    const wasm = readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm"));
    const at2 = new Atendedor(sha256(new Uint8Array(wasm)));
    const pedir2 = async <T>(p: Pedido): Promise<T> => {
      const r = await at2.atender(p);
      if (!r.ok) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
      return r.valor as T;
    };
    await pedir2({ tipo: "abrir", texto: JSON.stringify({ esquema: VERSION_ESQUEMA, modelo: dos, obra: OBRA_CORRIDA }) });
    await pedir2({ tipo: "calcular" });
    const z = { lindero: "derecha" as const, vueloIzquierda: 0.6, h: 0.5, reparto: "lineal" as const, inferior: { transversal: { diametro: 12, separacion: 200 }, longitudinal: { diametro: 12, separacion: 200 } } };
    const a: ArmadoProyecto = { zapatasCorridas: { M1: z, M2: z } };
    const cortes = cortesCorridas(dos, a.zapatasCorridas);
    for (const [m, otro] of [["M1", "M2"], ["M2", "M1"]] as const) {
      const f = await pedir2<FichaComprobacion>({ tipo: "comprobacion", de: "zapatas", clave: `ZK:${m}`, armado: a });
      expect(f.filas.some((x) => x.id === `T1-${otro}:presion`), m).toBe(true);
      if (f.geometria.tipo !== "zapataCorrida") throw new Error("sin geometría");
      const w = dos.muros!.find((x) => x.id === m)!;
      const dibujado = contornoCorrida(w, z, cortes.get(m));
      expect(f.geometria.planta.anillos.length, m).toBe(dibujado.anillos.length);
      f.geometria.planta.anillos.forEach((r, i) => r.forEach((p, k) => p.forEach((x, j) => expect(x).toBeCloseTo(dibujado.anillos[i]![k]![j]!, 9))));
    }
  }, 600_000);
});

describe("§16: el despiece del muro y de su zapata corrida en el worker", () => {
  it("el muro: con su corrida, las esperas desde la zapata; sin ella, sin esperas y dicho; la medición suma sus posiciones", async () => {
    const a = propuesto.armado;
    const fm = await pedir<FichaComprobacion>({ tipo: "comprobacion", de: "muros", clave: "M", armado: a });
    if (fm.geometria.tipo !== "muros" || !fm.geometria.despiece) throw new Error("sin despiece");
    const { geometria, datos } = fm.geometria.despiece;
    // La geometría es la de la ficha, y la zapata, la corrida propuesta con su canto
    expect([geometria.espesor, geometria.largo, geometria.alto]).toEqual([fm.geometria.espesor, fm.geometria.largo, fm.geometria.alto]);
    expect(geometria.zapata?.h).toBe(a.zapatasCorridas!.M!.h);
    const d = despieceMuro(geometria, a.muros!.M, datos);
    const papeles = new Set(d.posiciones.map((x) => x.papel));
    for (const p of ["espera", "vertical", "horizontal"] as const) expect(papeles.has(p), p).toBe(true);
    // Las esperas bajan hasta el fondo de la zapata, menos su recubrimiento
    const espera = d.posiciones.find((x) => x.papel === "espera")!;
    expect(Math.max(...espera.forma.tramos)).toBeGreaterThan(a.zapatasCorridas!.M!.h! - geometria.zapata!.recubrimiento - 0.01);
    // La medición, la suma de las posiciones por diámetro
    const kg = d.posiciones.reduce((s, x) => s + x.n * x.largo * pesoBarra(x.diametro), 0);
    expect(d.acero.total).toBeCloseTo(kg, 6);
    expect(d.medicion.reduce((s, x) => s + x.kg, 0)).toBeCloseTo(d.acero.total, 6);
    // Sin la corrida en el pedido, el muro se comprueba igual y su despiece no tiene esperas
    const sola = await pedir<FichaComprobacion>({ tipo: "comprobacion", de: "muros", clave: "M", armado: { muros: a.muros! } });
    if (sola.geometria.tipo !== "muros" || !sola.geometria.despiece) throw new Error("sin despiece");
    expect(sola.filas).toEqual(fm.filas);
    const d2 = despieceMuro(sola.geometria.despiece.geometria, a.muros!.M, sola.geometria.despiece.datos);
    expect(d2.posiciones.some((x) => x.papel === "espera")).toBe(false);
    expect(d2.avisos.join(" ")).toContain("esperas");
  });

  it("la corrida: sus barras de lado a lado de su zapata, con la geometría de la ficha y el armado que se escribe", async () => {
    const a = propuesto.armado;
    const fz = await pedir<FichaComprobacion>({ tipo: "comprobacion", de: "zapatas", clave: "ZK:M", armado: a });
    if (fz.geometria.tipo !== "zapataCorrida" || !fz.geometria.despiece) throw new Error("sin despiece");
    const z = a.zapatasCorridas!.M!;
    const g = geometriaCorrida(fz.geometria.despiece.base, z);
    expect(g.tramos.length).toBe(fz.geometria.tramos.length);
    const d = despieceCorrida(g, z, fz.geometria.despiece.datos);
    const transversal = d.posiciones.filter((x) => x.papel === "transversal");
    expect(transversal.length).toBeGreaterThan(0);
    // La transversal, del ancho de la zapata menos sus recubrimientos (más las patillas, si las lleva)
    const B = g.tramos[0]!.vi + g.tramos[0]!.vd + g.espesor;
    const rec = fz.geometria.despiece.datos.recubrimiento / 1000;
    expect(transversal[0]!.forma.tramos.reduce((s, x) => s + x, 0)).toBeGreaterThanOrEqual(B - 2 * rec - 0.05);
    expect(transversal[0]!.diametro).toBe(z.inferior!.transversal.diametro);
    // Cambiar el armado (sin aplicarlo) cambia el despiece: se dibuja lo que se escribe
    const otro = { ...z, inferior: { ...z.inferior!, transversal: { ...z.inferior!.transversal, separacion: z.inferior!.transversal.separacion / 2 } } };
    const d2 = despieceCorrida(geometriaCorrida(fz.geometria.despiece.base, otro), otro, fz.geometria.despiece.datos);
    const n = (x: typeof d) => x.posiciones.filter((p) => p.papel === "transversal").reduce((s, p) => s + p.n, 0);
    expect(n(d2)).toBeGreaterThan(1.8 * n(d));
  });
});

describe("D1: los cercos de borde y las horquillas en las tres vistas", () => {
  it("salen con `dibujo: \"armado\"` y no con el aprovechamiento solo, que da la escena de antes", async () => {
    const M = propuesto.armado.muros!.M!;
    const armado: ArmadoProyecto = { ...propuesto.armado, muros: { M: { ...M, cercosBorde: { diametro: 8, separacion: 100 }, horquillas: { diametro: 8, porM2: 4 } } } };
    const m = modelo.muros![0]!;
    const s = (at as unknown as { sesion: Sesion }).sesion;
    const planta = (dibujo?: "armado") => {
      const r = s.escenaA4(m.hasta, { vista: "comprobacion", de: "muros", armado, ...(dibujo ? { dibujo } : {}) });
      if (!r.valido) throw new Error("sin planta");
      return r.valor;
    };
    const [a, b] = [m.puntos[0]!, m.puntos[1]!];
    const plano = { desde: [a[0], a[1]] as [number, number], hasta: [b[0], b[1]] as [number, number] };
    const alzado = (dibujo?: "armado") => {
      const r = s.alzadoA4(plano, undefined, undefined, undefined, undefined, { de: "muros", armado, ...(dibujo ? { dibujo } : {}) });
      if (!r.valido) throw new Error("sin alzado");
      return r.valor;
    };
    const estilos = (e: Escena) => new Set(e.primitivas.map((p) => ("estilo" in p ? p.estilo : "")));
    for (const vista of [planta, alzado]) {
      const con = vista("armado");
      expect(estilos(con).has("armado-borde") && estilos(con).has("armado-horquilla")).toBe(true);
      expect(con.leyenda.map((l) => l.estilo)).toEqual(expect.arrayContaining(["armado-borde", "armado-horquilla"]));
      const sin = vista();
      expect(estilos(sin).has("armado-borde") || estilos(sin).has("armado-horquilla")).toBe(false);
    }
    const sol = s.solido(true, armado.zapatas, armado.vigasCimentacion, armado.zapatasCombinadas, armado.zapatasCorridas);
    const con = clasesSolido(s, "muros", armado, sol, { barras: true });
    const sin = clasesSolido(s, "muros", armado, sol);
    if (!con.valido || !sin.valido) throw new Error("sin 3D");
    expect(con.valor.armado!.lineas.length).toBeGreaterThan(0);
    expect(sin.valor.armado).toBeUndefined();
    expect(con.valor.clase).toEqual(sin.valor.clase);
  });
});
