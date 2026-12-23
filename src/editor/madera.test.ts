/**
 * Fases MD e IN en el editor: los formularios de la pieza de madera y de su incendio, las piezas nuevas
 * articuladas, la herramienta «Zona de incendio», los renombres y el aviso de las uniones empotradas.
 */
import { describe, expect, it } from "vitest";
import { edificioMadera } from "../../validacion/md/modelos.ts";
import { sensatezPrevia } from "../agente/sensatez.ts";
import { VERSION_ESQUEMA, type Proyecto } from "../agente/proyecto.ts";
import { vistaModelo } from "../agente/render/modelo.ts";
import type { ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { indiceEnganches } from "./dibujo/enganches.ts";
import { ESTADO_INICIAL, paso, type ContextoHerramienta, type EstadoHerramienta } from "./dibujo/herramientas.ts";
import { nombreZona } from "./dibujo/zonaIncendio.ts";
import { borradorIncendio, borradorMadera, borradorProteccion, leerIncendio, leerMadera, leerProteccion, ponerDatosPieza } from "./maderaDatos.ts";
import { aplicar } from "./operaciones.ts";
import type { DatosIncendio, Proteccion } from "../comprobaciones/incendio/datos.ts";

const proyecto = (mas: Partial<Proyecto> = {}): Proyecto => ({ esquema: VERSION_ESQUEMA, modelo: edificioMadera(), ...mas });
const ctx = (p: Proyecto, planta: string, plantillas: Partial<ContextoHerramienta["plantillas"]>): ContextoHerramienta => ({ modelo: p.modelo, planta, indice: indiceEnganches(p.modelo, planta), plantillas: { pilar: {}, viga: {}, ...plantillas }, ...(p.obra ? { obra: p.obra } : {}) });
const clics = (h: Parameters<typeof paso>[0], c: ContextoHerramienta, ps: Vec2[]) => {
  let e: EstadoHerramienta = ESTADO_INICIAL;
  for (const p of ps) e = paso(h, e, { tipo: "punto", p }, c).estado;
  return paso(h, e, { tipo: "terminar" }, c);
};

describe("los formularios", () => {
  it("la pieza de madera: ida y vuelta, y lo que no vale", () => {
    const d = { lcrSup: 0, lcrInf: 1.5, betaY: 0.8, claseServicio: 2 as const };
    expect(borradorMadera(d)).toEqual({ lcrSup: "0", lcrInf: "1,5", betaY: "0,8", betaZ: "", claseServicio: "2", cargaCompartida: "" });
    expect(leerMadera(borradorMadera(d))).toEqual({ ok: true, datos: d });
    // MD2: la carga compartida de las viguetas
    expect(leerMadera(borradorMadera({ cargaCompartida: true }))).toEqual({ ok: true, datos: { cargaCompartida: true } });
    expect(leerMadera(borradorMadera(undefined))).toEqual({ ok: true, datos: null });
    expect(leerMadera({ betaY: "x" }).ok).toBe(false);
    expect(leerMadera({ betaY: "0" }).ok).toBe(false);
  });

  it("la protección y el incendio: ida y vuelta, y lo que el formulario no enseña se conserva", () => {
    const ps: Proteccion[] = [
      { tipo: "yeso", espesor: 12.5 },
      { tipo: "yeso", clase: "H", espesor: 15, juntasAbiertas: true },
      { tipo: "yeso", clase: "F", espesor: 25, fallo: 60 },
      { tipo: "tablero", espesor: 22, densidad: 600 },
      { tipo: "tablero", clase: "contrachapado", espesor: 18 },
      { tipo: "ensayo", resistencia: 90, referencia: "123" },
      { tipo: "aislamiento", dLambda: 0.15 },
      { tipo: "aislamiento", dLambda: 0.2, forma: "cajon", producto: "Silicato" },
    ];
    for (const p of ps) {
      expect(leerProteccion(borradorProteccion(p), p)).toEqual({ ok: true, proteccion: p });
      const d: DatosIncendio = { resistencia: 60, caras: ["inferior", "izquierda", "derecha"], proteccion: p };
      expect(leerIncendio(borradorIncendio(d), d)).toEqual({ ok: true, datos: d });
    }
    expect(leerProteccion(borradorProteccion(null))).toEqual({ ok: true, proteccion: null });
    expect(leerProteccion(borradorProteccion(undefined))).toEqual({ ok: true, proteccion: undefined });
    expect(leerProteccion({ ...borradorProteccion(undefined), tipo: "yeso" }).ok).toBe(false);
    expect(leerProteccion({ ...borradorProteccion(undefined), tipo: "ensayo" }).ok).toBe(false);
    const raras: DatosIncendio = { caras: ["izquierda"] };
    expect(leerIncendio(borradorIncendio(raras), raras)).toEqual({ ok: true, datos: raras });
    expect(leerIncendio(borradorIncendio({ resistencia: 0 }))).toEqual({ ok: true, datos: { resistencia: 0 } });
  });

  it("en el armado del proyecto: se ponen y se quitan sin tocar lo demás", () => {
    const con = ponerDatosPieza({ acero: { X: { betaY: 1 } } }, "incendio", "S1", { resistencia: 60 });
    expect(con).toEqual({ acero: { X: { betaY: 1 } }, incendio: { S1: { resistencia: 60 } } });
    expect(ponerDatosPieza(con, "incendio", "S1", null)).toEqual({ acero: { X: { betaY: 1 } } });
    expect(aplicar(proyecto(), { op: "armado", armado: con as never }).ok).toBe(false); // «X» no es del modelo
    expect(aplicar(proyecto(), { op: "armado", armado: ponerDatosPieza(undefined, "madera", "S1", { betaY: 1.2 }) }).ok).toBe(true);
  });
});

describe("al dibujar", () => {
  it("una viga y una barra de madera salen articuladas; de hormigón, no", () => {
    const p = proyecto();
    const m: ModeloFisico = { ...p.modelo, materiales: [...p.modelo.materiales, { id: "HA-30", tipo: "hormigon", fck: 30 }], secciones: [...p.modelo.secciones, { id: "VH", material: "HA-30", forma: "rectangular", b: 0.3, h: 0.4 }] };
    const viga = (seccion: string) => {
      const o = clics("viga", ctx({ ...p, modelo: m }, "CUB", { viga: { seccion, porVanos: false } }), [[0, 2], [4, 2]]).hecho!.operacion as { objeto: { liberaciones?: { inicio?: boolean[] } } };
      return o.objeto.liberaciones?.inicio;
    };
    const madera = m.vigas![0]!.seccion;
    expect(viga(madera)).toEqual([false, false, false, false, true, true]);
    expect(viga("VH")).toBeUndefined();
    const barra = (articulada?: boolean) => clics("barraNiveles", ctx(p, "P1", { barraNiveles: { seccion: madera, ...(articulada === undefined ? {} : { articulada }) } }), [[0, 0], [4, 0]]);
    const lib = (r: ReturnType<typeof barra>, x = r.hecho ?? null) => (x!.operacion as { objeto: { liberaciones?: unknown } }).objeto.liberaciones;
    // La barra acaba con el segundo clic: el paso que la crea es ése, no «terminar»
    const de = (articulada?: boolean) => {
      const c = ctx(p, "P1", { barraNiveles: { seccion: madera, ...(articulada === undefined ? {} : { articulada }) } });
      return lib(paso("barraNiveles", paso("barraNiveles", ESTADO_INICIAL, { tipo: "punto", p: [0, 0] }, c).estado, { tipo: "punto", p: [4, 0] }, c));
    };
    expect(de()).toBeDefined();
    expect(de(false)).toBeUndefined();
  });

  it("la zona de incendio va a la obra, se dibuja en su planta y sigue a su planta", () => {
    let p = proyecto({ obra: { uso: "A", incendio: { resistencia: 30 } } });
    const cuadro: Vec2[] = [[-1, -1], [4, -1], [4, 6], [-1, 6]];
    const r = clics("zonaIncendio", ctx(p, "P1", { zonaIncendio: { nombre: "Garaje" } }), cuadro);
    const a = aplicar(p, r.hecho!.operacion);
    if (!a.ok) throw new Error(JSON.stringify(a.errores));
    p = a.proyecto;
    expect(p.obra).toEqual({ uso: "A", incendio: { resistencia: 30, zonas: [{ id: "Garaje", planta: "P1", contorno: cuadro, resistencia: 120 }] } });
    // Otra con el mismo nombre toma un número; sin nombre, «Zona 1»
    expect(nombreZona(["Garaje"], "Garaje")).toBe("Garaje 2");
    expect(nombreZona([], undefined)).toBe("Zona 1");
    const zonas = p.obra!.incendio!.zonas!;
    const e = vistaModelo(p.modelo, "P1", { huella: "0".repeat(64) }, { zonasIncendio: zonas });
    expect(e.primitivas.filter((x) => x.tipo === "poligono" && x.estilo === "zona-incendio")).toHaveLength(1);
    expect(e.primitivas.some((x) => x.tipo === "texto" && x.texto === "Garaje · R 120")).toBe(true);
    // En otra planta, o sin zonas, el dibujo de siempre
    const [sin, otra] = [vistaModelo(p.modelo, "CUB", { huella: "0".repeat(64) }), vistaModelo(p.modelo, "CUB", { huella: "0".repeat(64) }, { zonasIncendio: zonas })];
    expect(otra).toEqual(sin);
    const n = aplicar(p, { op: "cambiar", coleccion: "plantas", id: "P1", objeto: { ...p.modelo.plantas.find((x) => x.id === "P1")!, id: "Baja" } as never });
    if (!n.ok) throw new Error(JSON.stringify(n.errores));
    expect(n.proyecto.obra!.incendio!.zonas![0]!.planta).toBe("Baja");
    // Y lo de una pieza, a su pieza, aunque el armado no lleve otra cosa
    const v = aplicar(proyecto({ armado: { madera: { S1: { betaY: 1.2 } }, incendio: { S1: { resistencia: 60 } } } }), { op: "cambiar", coleccion: "pilares", id: "S1", objeto: { ...edificioMadera().pilares!.find((x) => x.id === "S1")!, id: "S9" } as never });
    expect(v.ok && v.proyecto.armado).toEqual({ madera: { S9: { betaY: 1.2 } }, incendio: { S9: { resistencia: 60 } } });
  });
});

describe("sensatez/madera-empotrada", () => {
  const de = (m: ModeloFisico) => sensatezPrevia(m).find((c) => c.codigo === "sensatez/madera-empotrada");
  it("avisa de vigas, barras y pilares unidos rígidamente, y sólo si hay madera", () => {
    const m = edificioMadera();
    const textos = de(m)!.avisos.map((a) => a.mensaje).join("\n");
    expect(textos).not.toMatch(/vigas? de madera/);
    const rigida: ModeloFisico = { ...m, vigas: m.vigas!.map((v, i) => (i ? v : { ...v, liberaciones: undefined })) };
    expect(de(rigida)!.avisos.some((a) => a.ids?.includes(m.vigas![0]!.id) && /empotrado/.test(a.mensaje))).toBe(true);
    const bases = (base: "empotrado" | "articulado") => de({ ...m, pilares: m.pilares!.map((p) => ({ ...p, base })) })!.avisos.filter((a) => /arranca/.test(a.mensaje)).length;
    expect([bases("empotrado"), bases("articulado")]).toEqual([1, 0]);
    expect(de({ ...m, materiales: m.materiales.map((x) => ({ id: x.id, tipo: "hormigon", fck: 30 })) })).toBeUndefined();
  });
});
