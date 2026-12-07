/**
 * CO5-j en el editor y en el worker (`vigasCimentacion.ts`, `dibujo/vigaCimentacion.ts`, la vista
 * «modelo», `armadoBarras.ts` y `visor/comprobaciones.ts`): las vigas de cimentación que se ponen en
 * Modelo son las que comprueba y propone Comprobación, y lo que la app enseña es lo de `fem comprobar`.
 *
 * - La viga nueva es centradora de la zapata excéntrica que aún admite una (también si se pincha
 *   primero el pilar interior) y de atado si no; se apunta en la zapata en el mismo paso y al quitarla
 *   deja de serlo.
 * - Su banda va de cara a cara de las zapatas, con su ancho o uno provisional.
 * - La herramienta, con dos clics, da la misma operación; la planta la dibuja con su id de selección.
 * - En el worker: las vigas son filas de la pestaña de las zapatas, con los números de
 *   `comprobarZapatas`; «Proponer» de una viga sólo cambia esa viga; «sólo lo que falta» conserva lo
 *   escrito; y el formulario escribe la viga entera (una centradora que no estaba, con un id nuevo).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { edificioZapatas } from "../../validacion/co/modelosZapatas.ts";
import { comprobarArmado, type ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ObraProyecto } from "../agente/obra.ts";
import { VERSION_ESQUEMA } from "../agente/proyecto.ts";
import type { Escena } from "../agente/render/escena.ts";
import { vistaModelo } from "../agente/render/modelo.ts";
import { vistaAlzado } from "../agente/render/alzado.ts";
import { cotasPlantas } from "../compilador/cotas.ts";
import { piezasZapatas, volumen } from "../visor/solido.ts";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import type { VigaCimentacion, Zapata } from "../comprobaciones/armado.ts";
import { comprobarZapatas } from "../comprobaciones/zapatas.ts";
import { despiecePortico } from "../comprobaciones/despieceVigas.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { sha256 } from "../compilador/huella.ts";
import { Atendedor } from "../visor/atender.ts";
import { claseAprovechamiento, comprobacionesInforme, obraZapatasDeObra, type DatosArmar, type DatosComprobaciones, type FichaComprobacion } from "../visor/comprobaciones.ts";
import { CLASES, type ClasesSolido } from "../visor/comprobacionVistas.ts";
import type { Solido } from "../visor/solido.ts";
import type { Pedido } from "../visor/protocolo.ts";
import { armadoDeBorrador, borradorArmado, gruposArmado, ponerArmado } from "./armadoBarras.ts";
import { indiceEnganches } from "./dibujo/enganches.ts";
import { ESTADO_INICIAL, type ContextoHerramienta } from "./dibujo/herramientas.ts";
import { pasoVigaCimentacion } from "./dibujo/vigaCimentacion.ts";
import { aplicar } from "./operaciones.ts";
import { esCentradora, geometriaVigaCimentacion, nombreVigaCimentacion, idVigaCimentacion, leerIdVigaCimentacion, ponerCentradora, quitarVigasCimentacion, vigaCimentacionNueva, vigasCimentacionDibujo } from "./vigasCimentacion.ts";

/** P1…P9 en (0|6|12, 0|6|12): P(3i+j+1) en x = 6i, y = 6j. La esquina P1, las medianeras P2 y P4 y el interior P5. */
const ZAPATAS: Record<string, Zapata> = {
  P1: { linderos: ["-x", "-y"], B: 2, L: 2, h: 0.6 },
  P2: { linderos: ["-x"], B: 2, L: 2.4, h: 0.6 },
  P4: { linderos: ["-y"] },
  P5: { B: 3, L: 3, h: 0.7 },
};
const f = edificioZapatas({ sinImperfeccion: true });
const base = f.pilares![0]!.desde as string;
const pilar = (id: string) => f.pilares!.find((p) => p.id === id)!;
const lado = (() => {
  const s = f.secciones.find((x) => x.id === pilar("P1").seccion)!;
  return "forma" in s && s.forma === "rectangular" ? s.h : 0;
})();

describe("la viga nueva: centradora o de atado", () => {
  const armado: ArmadoProyecto = { zapatas: ZAPATAS };
  it("centradora sólo hacia el interior de un lindero y si la zapata admite otra; si no, de atado; el orden de los clics no importa", () => {
    // P4 (lindero −y) no mira a P1 (a lo largo de su lindero): la centradora es de P1 (lindero −x) a P4
    const r1 = vigaCimentacionNueva(f, armado, "P4", "P1");
    if (!r1.ok) throw new Error(r1.mensaje);
    expect([r1.viga, r1.centradora]).toEqual([{ de: "P1", a: "P4" }, true]);
    // De P1 a P5, en diagonal (45° de los dos linderos): de atado (antes, centradora, y la comprobación la dejaba pendiente)
    const d = vigaCimentacionNueva(f, armado, "P1", "P5");
    if (!d.ok) throw new Error(d.mensaje);
    expect(d.centradora).toBe(false);
    const r = vigaCimentacionNueva(f, armado, "P5", "P2");
    if (!r.ok) throw new Error(r.mensaje);
    expect([r.id, r.viga, r.centradora]).toEqual(["VC1", { de: "P2", a: "P5" }, true]);
    const a1 = aplicar({ esquema: VERSION_ESQUEMA, modelo: f, armado }, r.operacion);
    if (!a1.ok) throw new Error(a1.errores.map((e) => e.mensaje).join(" "));
    const arm1 = a1.proyecto.armado!;
    expect(arm1.zapatas!.P2!.centradoras).toEqual(["P5"]);
    expect(esCentradora(arm1, arm1.vigasCimentacion!.VC1!)).toBe(true);
    // Escrita al revés (de P5 a P2), la zapata que la declara es la de P2: sigue siendo centradora
    expect(esCentradora(arm1, { de: "P5", a: "P2" })).toBe(true);
    expect(nombreVigaCimentacion(arm1, { de: "P5", a: "P2" })).toBe("viga centradora de P2 a P5");
    // La segunda, de P1 a P2 (hacia el interior de su lindero −y)
    const r2 = vigaCimentacionNueva(f, arm1, "P1", "P2");
    if (!r2.ok) throw new Error(r2.mensaje);
    const arm2 = (aplicar({ esquema: VERSION_ESQUEMA, modelo: f, armado: arm1 }, r2.operacion) as { ok: true; proyecto: { armado: ArmadoProyecto } }).proyecto.armado;
    expect(arm2.zapatas!.P1!.centradoras).toEqual(["P2"]);
    // Desde P1, a un pilar sin zapata excéntrica y en diagonal: de atado
    const r3 = vigaCimentacionNueva(f, arm2, "P1", "P9");
    if (!r3.ok) throw new Error(r3.mensaje);
    expect([r3.id, r3.centradora, r3.viga.de]).toEqual(["VC3", false, "P1"]);
    expect(comprobarArmado(arm2, f)).toEqual([]);
    // Con la casilla quitada, de atado; con la sección de la plantilla, la suya
    const r4 = vigaCimentacionNueva(f, armado, "P1", "P5", { centradora: false, seccion: { b: 0.4, h: 0.6 } });
    if (!r4.ok) throw new Error(r4.mensaje);
    expect([r4.centradora, r4.viga]).toEqual([false, { de: "P1", a: "P5", b: 0.4, h: 0.6 }]);
    // Lo que no vale
    expect(vigaCimentacionNueva(f, arm1, "P5", "P2")).toMatchObject({ ok: false, mensaje: expect.stringMatching(/Ya hay una viga/) });
    expect(vigaCimentacionNueva(f, armado, "P1", "P1")).toMatchObject({ ok: false });
    expect(vigaCimentacionNueva(f, armado, "P1", "X")).toMatchObject({ ok: false });
    // Quitarla: deja de ser la centradora de su zapata
    const q = aplicar({ esquema: VERSION_ESQUEMA, modelo: f, armado: arm2 }, quitarVigasCimentacion(arm2, ["VC1"]));
    if (!q.ok) throw new Error("no quita");
    expect(q.proyecto.armado!.zapatas!.P2!.centradoras).toBeUndefined();
    expect(Object.keys(q.proyecto.armado!.vigasCimentacion!)).toEqual(["VC2"]);
    // Y cambiar de tipo: de atado, y de vuelta a centradora de P2
    const at = ponerCentradora(arm2, "VC1", null);
    if (!at.ok) throw new Error(at.mensaje);
    const arm3 = (aplicar({ esquema: VERSION_ESQUEMA, modelo: f, armado: arm2 }, at.operacion) as { ok: true; proyecto: { armado: ArmadoProyecto } }).proyecto.armado;
    expect(esCentradora(arm3, arm3.vigasCimentacion!.VC1!)).toBe(false);
    expect(ponerCentradora(arm3, "VC1", "P5")).toMatchObject({ ok: false, mensaje: expect.stringMatching(/no es de medianera/) });
    expect(ponerCentradora(arm3, "VC1", "P2")).toMatchObject({ ok: true });
  });

  it("la banda va de cara a cara de las zapatas, con su ancho o uno provisional", () => {
    const a: ArmadoProyecto = { zapatas: { ...ZAPATAS, P1: { ...ZAPATAS.P1!, centradoras: ["P2"] } }, vigasCimentacion: { VC1: { de: "P1", a: "P2", b: 0.5, h: 0.7 }, VC2: { de: "P4", a: "P5" } } };
    // P1 (0, 0), de esquina con 2 × 2: su borde +y queda a 2 − lado/2 de su eje; P2 (0, 6), medianera −x de 2 × 2,4: su borde −y, a 1,2
    const g = geometriaVigaCimentacion(f, a, "VC1")!;
    expect(g.centradora).toBe(true);
    expect(g.luz).toBeCloseTo(6, 12);
    expect(g.libre).toBeCloseTo(6 - (2 - lado / 2) - 1.2, 12);
    expect(g.provisional).toBe(false);
    expect(g.banda.map((p) => p[1]).sort((x, y) => x - y)).toEqual([2 - lado / 2, 2 - lado / 2, 4.8, 4.8].map((v) => expect.closeTo(v, 12)));
    expect(Math.max(...g.banda.map((p) => p[0])) - Math.min(...g.banda.map((p) => p[0]))).toBeCloseTo(0.5, 12);
    // Sin sección: provisional; la zapata de P4, sin medidas, con su contorno provisional
    const h = geometriaVigaCimentacion(f, a, "VC2")!;
    expect([h.provisional, h.centradora, h.b]).toEqual([true, false, 0.4]);
    expect(h.libre).toBeGreaterThan(0);
    // Las que se dibujan: las dos del proyecto (ninguna centradora queda sin viga)
    expect(vigasCimentacionDibujo(f, a).map((x) => x.id)).toEqual(["VC1", "VC2"]);
    const sinViga: ArmadoProyecto = { zapatas: a.zapatas! };
    expect(vigasCimentacionDibujo(f, sinViga).map((x) => [x.id, x.de, x.a])).toEqual([[undefined, "P1", "P2"]]);
    // La planta: cada viga con su id de selección y, la centradora sin viga, con la de su zapata
    const e = vistaModelo(f, base, { huella: "x".repeat(64) }, { zapatas: a.zapatas!, vigasCimentacion: a.vigasCimentacion! });
    expect(e.primitivas.some((x) => x.tipo === "poligono" && x.objeto === idVigaCimentacion("VC1") && x.estilo === "viga-cimentacion")).toBe(true);
    expect(e.primitivas.some((x) => x.tipo === "poligono" && x.objeto === idVigaCimentacion("VC2") && x.estilo === "viga-cimentacion-provisional")).toBe(true);
    expect(e.primitivas.some((x) => x.tipo === "linea" && x.objeto === idVigaCimentacion("VC1") && x.estilo === "centradora")).toBe(true);
    expect(e.primitivas.some((x) => x.tipo === "texto" && x.texto.startsWith("VC1 · "))).toBe(true);
    expect(leerIdVigaCimentacion(a, "VC1/VC")).toBe("VC1");
    expect(leerIdVigaCimentacion(a, "VC9/VC")).toBeNull();
    const otra = f.plantas.find((p) => p.id !== base)!.id;
    expect(vistaModelo(f, otra, { huella: "x".repeat(64) }, { zapatas: a.zapatas!, vigasCimentacion: a.vigasCimentacion! }).primitivas.some((x) => "objeto" in x && !!x.objeto?.endsWith("/VC"))).toBe(false);
  });

  it("la herramienta: dos clics, uno en cada pilar, dan la operación de `vigaCimentacionNueva`", () => {
    const ctx = (planta: string, t: ContextoHerramienta["plantillas"]["vigaCimentacion"] = {}): ContextoHerramienta => ({ modelo: f, planta, indice: indiceEnganches(f, planta), plantillas: { pilar: {}, viga: {}, vigaCimentacion: t }, armado });
    const clic = (id: string) => ({ tipo: "punto" as const, p: [pilar(id).x, pilar(id).y] as [number, number], radio: 0.05 });
    const r1 = pasoVigaCimentacion(ESTADO_INICIAL, clic("P1"), ctx(base));
    expect(r1.estado.objeto).toBe("P1");
    expect(pasoVigaCimentacion(r1.estado, clic("P1"), ctx(base)).error).toMatch(/un clic en el otro/);
    const r2 = pasoVigaCimentacion(r1.estado, clic("P5"), ctx(base));
    const esperada = vigaCimentacionNueva(f, armado, "P1", "P5");
    if (!esperada.ok) throw new Error(esperada.mensaje);
    expect(r2.hecho?.operacion).toEqual(esperada.operacion);
    expect(r2.hecho?.elegir).toEqual(["VC1/VC"]);
    expect(r2.estado).toEqual(ESTADO_INICIAL);
    // Fuera de un pilar, y en una planta donde no arranca ninguno
    expect(pasoVigaCimentacion(ESTADO_INICIAL, { tipo: "punto", p: [3, 3], radio: 0.05 }, ctx(base)).error).toMatch(/dos pilares/);
    const otra = f.plantas.find((p) => p.id !== base)!.id;
    expect(pasoVigaCimentacion(ESTADO_INICIAL, clic("P1"), ctx(otra)).error).toMatch(/no arranca ningún pilar/);
  });

  it("el formulario de Comprobación escribe la viga entera; una centradora que no estaba entra con un id nuevo, y quitarla deja los pilares que une", () => {
    const parte = { tipo: "vigasCimentacion" as const, de: "P1", a: "P5" };
    const grupos = gruposArmado(parte);
    const b = { ...borradorArmado(undefined, grupos), b: "0,4", h: "0,6", "armado.inferior.n": "3", "armado.inferior.diametro": "16", "armado.superior.n": "3", "armado.superior.diametro": "16", "armado.cercos.diametro": "8", "armado.cercos.separacion": "200" };
    const r = armadoDeBorrador(undefined, grupos, b);
    if (!r.ok) throw new Error(r.error);
    const previo: ArmadoProyecto = { zapatas: { ...ZAPATAS, P1: { ...ZAPATAS.P1!, centradoras: ["P5"] } }, vigasCimentacion: { VC1: { de: "P4", a: "P5" } } };
    const a = ponerArmado(previo, "zapatas", { pieza: "P1–P5", clave: "VC:P1>P5", armado: parte }, r.armado);
    expect(a.vigasCimentacion!.VC2).toEqual({ de: "P1", a: "P5", b: 0.4, h: 0.6, armado: { inferior: { n: 3, diametro: 16 }, superior: { n: 3, diametro: 16 }, cercos: { diametro: 8, separacion: 200 } } });
    expect(comprobarArmado(a, f)).toEqual([]);
    // La que ya está, en su id; quitarle el armado deja de, a y su hormigón
    const c = ponerArmado(a, "zapatas", { pieza: "VC2", clave: "VC:P1>P5", armado: { ...parte, id: "VC2" } }, null);
    expect(c.vigasCimentacion!.VC2).toEqual({ de: "P1", a: "P5" });
    expect(c.vigasCimentacion!.VC1).toEqual({ de: "P4", a: "P5" });
    // Falta un grupo obligatorio
    expect(armadoDeBorrador(undefined, grupos, { ...b, "armado.cercos.separacion": "" })).toMatchObject({ ok: false });
  });
});

describe("en el worker: las vigas de cimentación en la pestaña de las zapatas", () => {
  const OBRA: ObraProyecto = { terreno: { tensionAdmisible: 200, pesoEspecifico: 18, rozamiento: 0.5, tierras: 0.5 }, armado: { recubrimientoZapatas: 50 } };
  /** Dos medianeras con su centradora al interior, y una de atado entre dos centradas. */
  const POSICION: Record<string, Zapata> = { P2: { linderos: ["-x"], centradoras: ["P5"] }, P4: { linderos: ["-y"], centradoras: ["P5"] } };
  const ATADO: Record<string, VigaCimentacion> = { A1: { de: "P5", a: "P6" } };
  let at: Atendedor;
  let q: Consultas;
  let modelo: ModeloFisico;
  let propuesto: DatosArmar;
  const pedir = async <T>(p: Pedido): Promise<T> => {
    const r = await at.atender(p);
    if (!r.ok) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
    return r.valor as T;
  };

  beforeAll(async () => {
    const wasm = readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm"));
    await iniciarNucleo(wasm);
    modelo = edificioZapatas();
    at = new Atendedor(sha256(new Uint8Array(wasm)));
    await pedir({ tipo: "abrir", texto: JSON.stringify({ esquema: VERSION_ESQUEMA, modelo, obra: OBRA }) });
    await pedir({ tipo: "calcular" });
    const c = compilar(modelo);
    if (!c.valido) throw new Error("no compila");
    const r = calcular(c.modelo);
    if (!r.valido) throw new Error("no calcula");
    q = new Consultas(modelo, c, r.casos, {}, r.modal);
    propuesto = await pedir<DatosArmar>({ tipo: "armar", tipos: ["zapatas"], armado: { zapatas: POSICION, vigasCimentacion: ATADO } });
  }, 600_000);

  it("«Proponer» da las zapatas y las vigas (las centradoras que no estaban, con su id), y la tabla, lo de `comprobarZapatas`", async () => {
    const a = propuesto.armado;
    const vs = a.vigasCimentacion!;
    expect(Object.keys(vs).sort()).toEqual(["A1", "VC1", "VC2"]);
    expect(Object.values(vs).every((v) => v.b !== undefined && v.h !== undefined && !!v.armado)).toBe(true);
    expect(Object.values(vs).map((v) => `${v.de}>${v.a}`).sort()).toEqual(["P2>P5", "P4>P5", "P5>P6"]);
    expect(propuesto.sinPropuesta).toEqual([]);
    const t = await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de: "zapatas", armado: a });
    const rf = comprobarZapatas(q, a.zapatas, OBRA, { vigas: vs });
    if (!rf.valido) throw new Error("no comprueba");
    const vigas = t.partes.filter((p) => p.clave.startsWith("VC:"));
    const zapatas = t.partes.filter((p) => !p.clave.startsWith("VC:"));
    expect(zapatas.map((p) => [p.clave, p.cumple, p.aprovechamiento])).toEqual(rf.valor.zapatas.map((z) => [z.pilar, z.cumple, z.aprovechamiento]));
    const porId = new Map(rf.valor.vigas!.map((v) => [v.id, v]));
    expect(vigas.length).toBe(3);
    for (const p of vigas) {
      const v = porId.get(p.pieza)!;
      expect([p.cumple, p.aprovechamiento, p.texto, p.objeto], p.pieza).toEqual([v.cumple, v.aprovechamiento, v.texto, `${v.id}/VC`]);
      expect(p.cumple, p.pieza).toBe(true);
    }
    expect(t.diagnosticos.some((d) => d.codigo === "comprobacion/sin-viga-cimentacion")).toBe(false);
    // Otra vez, de la caché
    expect((await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de: "zapatas", armado: a })).comprobadas).toBe(0);
  });

  it("la ficha de una viga: sus filas, su sección, su luz entre caras, y en la planta, su banda con su id de selección", async () => {
    const a = propuesto.armado;
    const fc = await pedir<FichaComprobacion>({ tipo: "comprobacion", de: "zapatas", clave: "VC:P2>P5", armado: a });
    if (fc.geometria.tipo !== "vigasCimentacion" || fc.armado.tipo !== "vigasCimentacion") throw new Error("no es una viga de cimentación");
    expect(fc.armado.id).toBe(fc.pieza);
    expect(fc.armado.armado).toEqual(a.vigasCimentacion![fc.pieza]);
    expect(fc.geometria.clase).toBe("centradora");
    expect(fc.geometria.seccion).toEqual({ b: a.vigasCimentacion![fc.pieza]!.b! * 1000, h: a.vigasCimentacion![fc.pieza]!.h! * 1000 });
    expect(fc.geometria.luz).toBeGreaterThan(0);
    expect(fc.geometria.luz).toBeLessThan(6);
    expect(fc.filas.some((x) => x.id === "atado-axil" || x.id.includes("as-min"))).toBe(true);
    const sesion = (at as unknown as { sesion: { escenaA4: (p: string, v: unknown) => { valido: true; valor: Escena } } }).sesion;
    const e = sesion.escenaA4(fc.planta!, { vista: "comprobacion", de: "zapatas", armado: a }).valor;
    expect(e.primitivas.some((x) => x.tipo === "poligono" && x.objeto === fc.objeto && !!x.relleno)).toBe(true);
    // Sin sus vigas en el proyecto: las centradoras siguen en la tabla, sin armado, con su aviso
    const { vigasCimentacion: _v, ...sin } = a;
    const t = await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de: "zapatas", armado: sin });
    const vigas = t.partes.filter((p) => p.clave.startsWith("VC:"));
    expect(vigas.map((p) => [p.clave, p.origen])).toEqual([
      ["VC:P2>P5", "sin-armado"],
      ["VC:P4>P5", "sin-armado"],
    ]);
    expect(t.diagnosticos.some((d) => d.codigo === "comprobacion/sin-viga-cimentacion")).toBe(true);
  });

  it("«Proponer» una viga sólo cambia esa viga; «sólo lo que falta» conserva lo escrito y propone lo que falta", async () => {
    const a = propuesto.armado;
    const [id] = Object.entries(a.vigasCimentacion!).find(([, v]) => v.de === "P2")!;
    // Una viga escrita a mano, más armada de la cuenta
    const escrita: VigaCimentacion = { ...a.vigasCimentacion![id]!, b: 0.6, h: 0.9, armado: { inferior: { n: 5, diametro: 20 }, superior: { n: 5, diametro: 20 }, cercos: { diametro: 10, separacion: 150 } } };
    const conEscrita: ArmadoProyecto = { ...a, vigasCimentacion: { ...a.vigasCimentacion, [id]: escrita } };
    const una = await pedir<DatosArmar>({ tipo: "armar", tipos: ["zapatas"], armado: conEscrita, viga: ["P2", "P5"] });
    expect(una.armado.zapatas).toEqual(a.zapatas);
    expect(una.armado.vigasCimentacion![id]).not.toEqual(escrita);
    // La sección escrita se respeta; el armado, el de la tabla
    expect([una.armado.vigasCimentacion![id]!.b, una.armado.vigasCimentacion![id]!.h]).toEqual([0.6, 0.9]);
    for (const k of Object.keys(a.vigasCimentacion!)) if (k !== id) expect(una.armado.vigasCimentacion![k]).toEqual(a.vigasCimentacion![k]);
    expect(una.resumen.zapatas).toMatchObject({ partes: 1, propuestas: 1, sinPropuesta: 0 });
    // «Sólo lo que falta»: la escrita se queda; la que se quita vuelve
    const { [id]: _q, ...resto } = conEscrita.vigasCimentacion!;
    const otra = Object.keys(resto)[0]!;
    const falta = await pedir<DatosArmar>({ tipo: "armar", tipos: ["zapatas"], armado: { ...a, vigasCimentacion: { ...resto, [otra]: escrita.de === resto[otra]!.de ? resto[otra]! : { ...resto[otra]!, b: 0.6, h: 0.9, armado: escrita.armado! } } }, soloSinArmado: true });
    expect(falta.armado.zapatas).toEqual(a.zapatas);
    expect(falta.armado.vigasCimentacion![otra]!.armado).toEqual(escrita.armado);
    expect(Object.values(falta.armado.vigasCimentacion!).some((v) => v.de === "P2" && v.a === "P5" && !!v.armado)).toBe(true);
    // Proponer una zapata sola conserva las vigas completas que le llegan
    const z = await pedir<DatosArmar>({ tipo: "armar", tipos: ["zapatas"], armado: conEscrita, ids: ["P2"] });
    expect(z.armado.vigasCimentacion![id]).toEqual(escrita);
  });
  it("en el alzado y en el 3D de Comprobación, cada viga con la clase de su fila", async () => {
    const a = propuesto.armado;
    const t = await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de: "zapatas", armado: a });
    const vigas = t.partes.filter((p) => p.clave.startsWith("VC:"));
    // El sólido: los triángulos de cada viga, con la clase de su fila; el del pedido «solido», el mismo
    const sol = await pedir<Solido>({ tipo: "solido", zapatas: a.zapatas!, vigasCimentacion: a.vigasCimentacion! });
    const c = await pedir<ClasesSolido>({ tipo: "comprobacion-solido", de: "zapatas", armado: a });
    expect(c.n).toBe(sol.objeto.length);
    const claseDe = new Map(vigas.map((p) => [p.objeto!, 1 + CLASES.indexOf(claseAprovechamiento(p))]));
    const vistas = new Set<string>();
    for (let k = 0; k < sol.objeto.length; k++) {
      const o = sol.objetos[sol.objeto[k]!]!;
      if (!o.id.endsWith("/VC")) continue;
      expect(c.clase[k], o.id).toBe(claseDe.get(o.id));
      vistas.add(o.id);
    }
    expect(vistas.size).toBe(3);
    // El alzado por y = 6 (P2, P5 y P8): la centradora P2 → P5, a lo largo, con su color y su id de selección
    const sesion = (at as unknown as { sesion: { alzadoA4: (p: unknown, ...r: unknown[]) => { valido: true; valor: Escena } } }).sesion;
    const e = sesion.alzadoA4({ desde: [-20, 6], hasta: [20, 6] }, undefined, undefined, undefined, undefined, { de: "zapatas", armado: a }).valor;
    const v = vigas.find((p) => p.clave === "VC:P2>P5")!;
    const pol = e.primitivas.find((x) => x.tipo === "poligono" && x.objeto === v.objeto && !!x.relleno);
    if (pol?.tipo !== "poligono") throw new Error("el alzado no dibuja la viga");
    const us = pol.anillos[0]!.map((q) => q[0]);
    const fc = await pedir<FichaComprobacion>({ tipo: "comprobacion", de: "zapatas", clave: v.clave, armado: a });
    if (fc.geometria.tipo !== "vigasCimentacion") throw new Error("no es una viga");
    expect(Math.max(...us) - Math.min(...us)).toBeCloseTo(fc.geometria.luz, 9);
  });
  it("el despiece de una viga: un vano entre las dos zapatas, con las barras ancladas en ellas, y su medición; en el informe, las vigas aparte de las zapatas", async () => {
    const a = propuesto.armado;
    const fc = await pedir<FichaComprobacion>({ tipo: "comprobacion", de: "zapatas", clave: "VC:P2>P5", armado: a });
    if (fc.geometria.tipo !== "vigasCimentacion" || fc.armado.tipo !== "vigasCimentacion") throw new Error("no es una viga");
    const { portico, despiece } = fc.geometria.portico;
    const v = portico.vanos[0]!;
    // El vano, entre las caras de las zapatas; los apoyos, las zapatas (de su cara de fuera a la de la viga)
    expect(v.hasta - v.desde).toBeCloseTo(fc.geometria.luz, 12);
    expect([portico.apoyos[0]!.caras[1], portico.apoyos[1]!.caras[0]]).toEqual([v.desde, v.hasta]);
    expect(portico.x[0]).toBeLessThan(0);
    expect(portico.x[1]).toBeGreaterThan(portico.apoyos[1]!.eje);
    const arm = fc.armado.armado!.armado!;
    const d = despiecePortico(portico, { [v.clave]: arm }, despiece);
    // La inferior y la superior, corridas: cubren el vano y entran en las dos zapatas sin salir de ellas
    for (const cara of ["inferior", "superior"] as const) {
      const b = d.barras.filter((x) => x.cara === cara);
      expect(b.length, cara).toBeGreaterThan(0);
      expect(b.reduce((n, x) => n + x.n, 0), cara).toBe(arm[cara].n);
      for (const x of b) {
        expect(x.x[0], cara).toBeLessThan(v.desde);
        expect(x.x[1], cara).toBeGreaterThan(v.hasta);
        expect(x.x[0], cara).toBeGreaterThanOrEqual(portico.x[0] - 1e-9);
        expect(x.x[1], cara).toBeLessThanOrEqual(portico.x[1] + 1e-9);
        expect(x.largo, cara).toBeGreaterThanOrEqual(x.x[1] - x.x[0] - 1e-9);
      }
    }
    // Los cercos, a su separación; y la medición suma lo de sus filas
    expect(d.cercos.reduce((n, x) => n + x.n, 0)).toBeGreaterThanOrEqual(Math.floor((fc.geometria.luz * 1000) / arm.cercos.separacion));
    expect(d.acero.total).toBeCloseTo(d.medicion.reduce((n, x) => n + x.kg, 0), 6);
    expect(d.acero.total).toBeGreaterThan(0);
    // El informe: las zapatas y, aparte, las tres vigas
    const inf = comprobacionesInforme(q, a, OBRA.armado, obraZapatasDeObra(OBRA))!;
    const tipos = new Map(inf.tipos.map((t) => [t.tipo, t.partes.length]));
    expect(tipos.get("vigasCimentacion")).toBe(3);
    expect(tipos.get("zapatas")).toBe(modelo.pilares!.length);
  });
});

describe("en el alzado y en el 3D", () => {
  const a: ArmadoProyecto = { zapatas: { ...ZAPATAS, P1: { ...ZAPATAS.P1!, centradoras: ["P2"] } }, vigasCimentacion: { VC1: { de: "P1", a: "P2", b: 0.5, h: 0.7 }, VC2: { de: "P4", a: "P5" } } };
  const libre = 6 - (2 - lado / 2) - 1.2;
  const d = { huella: "0".repeat(16) };
  const caja = (e: Escena, objeto: string) => {
    const z = e.primitivas.find((x) => x.tipo === "poligono" && x.objeto === objeto);
    if (z?.tipo !== "poligono") return null;
    const [us, zs] = [z.anillos[0]!.map((q) => q[0]), z.anillos[0]!.map((q) => q[1])];
    return { largo: Math.max(...us) - Math.min(...us), alto: Math.max(...zs) - Math.min(...zs), estilo: z.estilo };
  };

  it("el alzado de su plano la ve a lo largo, con su canto; el que la cruza, en sección; y sin ellas, el de antes", () => {
    const op = { zapatas: a.zapatas!, vigasCimentacion: a.vigasCimentacion! };
    // VC1 va por x = 0, de P1 (0, 0) a P2 (0, 6)
    const largo = caja(vistaAlzado(f, { desde: [0, -20], hasta: [0, 20] }, d, op), "VC1/VC")!;
    expect(largo.largo).toBeCloseTo(libre, 12);
    expect(largo.alto).toBeCloseTo(0.7, 12);
    expect(largo.estilo).toBe("viga-cimentacion");
    // El plano y = 3 la cruza: su ancho por su canto
    const seccion = caja(vistaAlzado(f, { desde: [-20, 3], hasta: [20, 3] }, d, op), "VC1/VC")!;
    expect(seccion.largo).toBeCloseTo(0.5, 12);
    expect(seccion.alto).toBeCloseTo(0.7, 12);
    // Un plano que no la ve; y la que no tiene sección, con el canto provisional
    expect(caja(vistaAlzado(f, { desde: [-20, 9], hasta: [20, 9] }, d, op), "VC1/VC")).toBeNull();
    const pv = caja(vistaAlzado(f, { desde: [6, -20], hasta: [6, 20] }, d, op), "VC2/VC")!;
    expect([pv.alto, pv.estilo]).toEqual([0.5, "viga-cimentacion-provisional"]);
    expect(JSON.stringify(vistaAlzado(f, { desde: [0, -20], hasta: [0, 20] }, d, { zapatas: ZAPATAS }))).not.toContain("/VC");
  });

  it("el sólido: un prisma de cara a cara de las zapatas, con la cara de arriba en su cota", () => {
    const ps = piezasZapatas(f, a.zapatas!, a.vigasCimentacion);
    const v = ps.find((p) => p.id === "VC1/VC")!;
    expect(v.tipo).toBe("zapata");
    expect(volumen(v.caras)).toBeCloseTo(0.5 * 0.7 * libre, 9);
    const k = f.plantas.findIndex((x) => x.id === base);
    const z1 = cotasPlantas(f.plantas)[k]!;
    const zs = v.caras.flatMap((c) => c.p.map((q) => q[2]));
    expect([Math.max(...zs), Math.min(...zs)]).toEqual([expect.closeTo(z1, 12), expect.closeTo(z1 - 0.7, 12)]);
    // Sin vigas, las zapatas de siempre; una centradora sin viga, con el id de su fila en Comprobación
    expect(piezasZapatas(f, ZAPATAS).some((p) => p.id.endsWith("/VC"))).toBe(false);
    expect(piezasZapatas(f, a.zapatas!).map((p) => p.id)).toContain("P1–P2/VC");
  });
});
