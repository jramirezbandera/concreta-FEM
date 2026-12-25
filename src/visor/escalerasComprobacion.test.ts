/**
 * ES3 (`docs/fem3d/escaleras.md` §12): las escaleras en la pestaña Comprobación. Los números son los de `fem comprobar`
 * y `fem armar` (`comprobarEscaleras`): aquí sólo se cambia la forma.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import { VERSION_ESQUEMA } from "../agente/proyecto.ts";
import type { Escena } from "../agente/render/escena.ts";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import type { Escalera, ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { sha256 } from "../compilador/huella.ts";
import { armadoPropuestoEscaleras, comprobarEscaleras } from "../comprobaciones/escaleras.ts";
import { armadoDeBorrador, borradorArmado, estaFijo, fijar, gruposArmado, leerArmado, ponerArmado } from "../editor/armadoBarras.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { Atendedor } from "./atender.ts";
import { clasesSolido, vistaAlzadoComprobacion } from "./comprobacionVistas.ts";
import { comprobacionesInforme, type DatosArmar, type DatosComprobaciones, type FichaComprobacion } from "./comprobaciones.ts";
import type { PdfHojas } from "./hojas.ts";
import type { Pedido } from "./protocolo.ts";
import type { Solido } from "./solido.ts";
import type { Sesion } from "./sesion.ts";

const rect = (x0: number, x1: number, y0: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const U: Escalera = {
  id: "ES1", desde: "P0", hasta: "P2", forma: "U", inicio: [1, 1.5], direccion: 0, giro: "izquierda", ancho: 1, ojo: 0.1, huella: 0.28, tabicas: [9, 9],
  canto: 0.16, material: "HA", rellano: { en: "fondo", apoyo: "murete", espesor: 0.12, material: "LP" }, solado: 1, uso: 3, deslizante: true,
};
const pl = ["P2", "P1"];
const modelo = {
  plantas: [{ id: "P2", altura: null }, { id: "P1", altura: 3 }, { id: "P0", altura: 3 }],
  materiales: [{ id: "HA", tipo: "hormigon", fck: 25 }, { id: "LP", tipo: "fabrica", pieza: "macizo", fk: 4 }],
  secciones: [{ id: "p", material: "HA", forma: "rectangular", b: 0.3, h: 0.3 }, { id: "v", material: "HA", forma: "rectangular", b: 0.3, h: 0.4 }],
  pilares: [[0, 0], [7, 0], [0, 6], [7, 6]].map(([x, y], i) => ({ id: `C${i + 1}`, x, y, desde: "P0", hasta: "P2", seccion: "p" })),
  vigas: pl.flatMap((p) => ([[[0, 0], [7, 0]], [[0, 6], [7, 6]], [[0, 0], [0, 6]], [[7, 0], [7, 6]]] as Vec2[][]).map((puntos, i) => ({ id: `V${p}${i}`, planta: p, puntos, seccion: "v" }))),
  losas: pl.map((p) => ({ id: `L${p}`, planta: p, material: "HA", espesor: 0.2, contorno: rect(0, 7, 0, 6), huecos: [rect(1, 4.24, 1, 3.1)] })),
  casos: [{ id: "PP", pesoPropio: true, accion: { tipo: "G" } }, { id: "CM", accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }],
  escaleras: [U],
} as unknown as ModeloFisico;

let at: Atendedor;
let q: Consultas;
let propuesto: DatosArmar;
const pedir = async <T>(p: Pedido): Promise<T> => {
  const r = await at.atender(p);
  if (!r.ok) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return r.valor as T;
};
const tabla = (armado?: ArmadoProyecto) => pedir<DatosComprobaciones>({ tipo: "comprobaciones", de: "escaleras", ...(armado ? { armado } : {}) });

beforeAll(async () => {
  const wasm = readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm"));
  await iniciarNucleo(wasm);
  at = new Atendedor(sha256(new Uint8Array(wasm)));
  await pedir({ tipo: "abrir", texto: JSON.stringify({ esquema: VERSION_ESQUEMA, modelo }) });
  await pedir({ tipo: "calcular" });
  const c = compilar(modelo);
  if (!c.valido) throw new Error("no compila");
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error("no calcula");
  q = new Consultas(modelo, c, r.casos);
  propuesto = await pedir<DatosArmar>({ tipo: "armar", tipos: ["escaleras"] });
}, 120_000);

describe("ES3: las escaleras en el worker", () => {
  it("sin armado, «sin armado», como en `fem comprobar`", async () => {
    const t = await tabla();
    expect(t.partes.map((p) => [p.clave, p.parte, p.planta, p.origen, p.cumple])).toEqual([["ES1", "P0 → P2", "P2", "sin-armado", false]]);
  });

  it("la propuesta es la de `fem armar`, y cada fila, la de `fem comprobar`", async () => {
    const p = comprobarEscaleras(q, undefined, undefined, { proponer: true });
    if (!p.valido) throw new Error("no propone");
    expect(propuesto.armado.escaleras).toEqual(armadoPropuestoEscaleras(p.valor, undefined));
    const r = comprobarEscaleras(q, propuesto.armado.escaleras, undefined, { filas: true });
    if (!r.valido) throw new Error("no comprueba");
    const x = r.valor.escaleras[0]!;
    const f = await pedir<FichaComprobacion>({ tipo: "comprobacion", de: "escaleras", clave: "ES1", armado: propuesto.armado });
    expect([f.cumple, f.aprovechamiento, f.texto, f.manda?.id]).toEqual([x.cumple, x.aprovechamiento, x.texto, x.manda?.id]);
    expect(f.cumple).toBe(true);
    expect(f.filas.map((y) => [y.id, y.aprovechamiento])).toEqual(x.filas!.map((y) => [y.id, y.aprovechamiento]));
    expect(f.geometria).toMatchObject({ tipo: "escaleras", fck: 25, fyk: 500, pisos: [{ abajo: "P0", arriba: "P1", alto: 3 }, { abajo: "P1", arriba: "P2", alto: 3 }] });
    // JU6: su hoja en PDF
    const h = await pedir<PdfHojas>({ tipo: "hojas", de: "escaleras", claves: ["ES1"], alcance: "todas", armado: propuesto.armado });
    expect([h.paginas > 5, new TextDecoder().decode(h.bytes.slice(0, 5))]).toEqual([true, "%PDF-"]);
    // Las reglas de armado van aparte de lo que sale de un esfuerzo
    const regla = (re: RegExp) => f.filas.filter((y) => re.test(y.id)).map((y) => !!y.regla);
    expect(new Set(regla(/bending|shear|cracking|flecha|murete\/compresion/))).toEqual(new Set([false]));
    expect(new Set(regla(/as-min|bar-spacing|reparto/))).toEqual(new Set([true]));
  });

  it("cambiar una armadura cambia lo comprobado, y lo del usuario se respeta al proponer", async () => {
    const parte = { pieza: "ES1", clave: "ES1" };
    const g = gruposArmado({ tipo: "escaleras" });
    const previo = leerArmado(propuesto.armado, "escaleras", parte);
    const a = armadoDeBorrador(previo, g, { ...borradorArmado(previo, g), "inferior.diametro": "16", "inferior.separacion": "150" });
    if (!a.ok) throw new Error("no lee");
    const suyo = ponerArmado(propuesto.armado, "escaleras", parte, fijar(a.armado, g[0]!, true));
    expect(suyo.escaleras!.ES1!.inferior).toEqual({ diametro: 16, separacion: 150 });
    expect(estaFijo(suyo.escaleras!.ES1, g[0]!)).toBe(true);
    const antes = (await tabla(propuesto.armado)).partes[0]!;
    const luego = (await tabla(suyo)).partes[0]!;
    expect(luego.texto).not.toBe(antes.texto);
    const otra = await pedir<DatosArmar>({ tipo: "armar", tipos: ["escaleras"], armado: suyo });
    expect(otra.armado.escaleras!.ES1!.inferior).toEqual({ diametro: 16, separacion: 150 });
    expect(ponerArmado(suyo, "escaleras", parte, null).escaleras).toBeUndefined();
  });

  it("los candados de la viga del rellano van dentro de ella", () => {
    const g = gruposArmado({ tipo: "escaleras", viga: true });
    const v = g.find((x) => x.ruta === "viga.inferior")!;
    const a = fijar({ viga: { inferior: { n: 2, diametro: 12 } } }, v, true) as unknown as { fijas?: unknown; viga: { fijas: string[] } };
    expect(a.fijas).toBeUndefined();
    expect(a.viga.fijas).toEqual(["inferior"]);
    expect(estaFijo(a, v)).toBe(true);
    expect((fijar(a, v, false) as typeof a).viga.fijas ?? []).toEqual([]);
  });

  it("se colorea en las plantas por las que pasa, en el alzado y en el 3D, y sale en el informe", async () => {
    for (const planta of ["P1", "P2"]) {
      const vista = { vista: "comprobacion" as const, de: "escaleras" as const, armado: propuesto.armado };
      await pedir({ tipo: "escena", planta, vista });
      const e = (at as unknown as { sesion: { escenaA4: (p: string, v: unknown) => { valor: Escena } } }).sesion.escenaA4(planta, vista).valor;
      expect(e.primitivas.some((p) => p.tipo === "poligono" && p.objeto === "ES1"), planta).toBe(true);
    }
    const s = (at as unknown as { sesion: Sesion }).sesion;
    const alzado = vistaAlzadoComprobacion(s, { desde: [0, 1.5], hasta: [7, 1.5], profundidad: 3 }, "escaleras", propuesto.armado, { huella: "x".repeat(64) });
    expect(alzado.valido && alzado.valor.primitivas.some((p) => p.tipo === "poligono" && p.objeto === "ES1")).toBe(true);
    const sol = await pedir<Solido>({ tipo: "solido" });
    const c = clasesSolido(s, "escaleras", propuesto.armado, sol);
    if (!c.valido) throw new Error("sin clases");
    expect([...c.valor.clase].filter((k, t) => k > 0 && sol.objetos[sol.objeto[t]!]!.id === "ES1").length).toBeGreaterThan(20);
    const i = comprobacionesInforme(q, propuesto.armado, undefined, {});
    expect(i?.tipos.find((t) => t.tipo === "escaleras")?.partes.map((p) => [p.pieza, p.cumple])).toEqual([["ES1", true]]);
  });
});
