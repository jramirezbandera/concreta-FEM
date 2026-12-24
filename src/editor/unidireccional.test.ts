/**
 * El forjado unidireccional en el editor (fase UN, `docs/fem3d/unidireccionales.md`): la tabla de ida y
 * vuelta en sus tres clases, el paso de una a otra, el material de la obra, los nombres que lo siguen y
 * la herramienta Forjado, que da lo de su fila.
 */
import { describe, expect, it } from "vitest";
import type { Proyecto } from "../agente/proyecto.ts";
import { compilar } from "../compilador/compilar.ts";
import type { ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { ppPano } from "../compilador/pesoForjado.ts";
import { materialDePano, seccionDePano } from "../compilador/vigueta.ts";
import { apuntar, indiceEnganches, RADIO_ENGANCHE } from "./dibujo/enganches.ts";
import { ESTADO_INICIAL, paso, type EstadoHerramienta, type Evento, type Plantillas } from "./dibujo/herramientas.ts";
import { faltaForjado, pesoPlantillaForjado, type PlantillaForjado } from "./dibujo/piezas.ts";
import { escribirFila } from "./edicion.ts";
import { croquisForjado, estadoCampos } from "./ficha.ts";
import { aplicarObra } from "./obra.ts";
import { aplicar } from "./operaciones.ts";
import { proyectoNuevo } from "./plantilla.ts";
import { serializar } from "./serializar.ts";
import { contexto, DEF_TABLAS, desglosePesoFila, filaConValor, ppObligatorio, tipologiaFila } from "./tablas.ts";

const T = DEF_TABLAS.forjados;
const escribir = (p: Proyecto, tabla: Parameters<typeof escribirFila>[1], fila: Record<string, string>, id: string | null = null): Proyecto => {
  const a = escribirFila(p, tabla, id, fila);
  if (!a.ok) throw new Error(a.errores.map((x) => x.mensaje).join(" · "));
  return a.proyecto;
};

/** Un recuadro de 6 × 5 m con sus vigas y sus pilares. */
function base(): Proyecto {
  const p0 = proyectoNuevo("un");
  let p: Proyecto = {
    ...p0,
    modelo: {
      ...p0.modelo,
      materiales: [{ id: "HA-30", tipo: "hormigon", fck: 30 }, { id: "HA-25", tipo: "hormigon", fck: 25 }, { id: "S275", tipo: "acero" }, { id: "C24", tipo: "madera", clase: "C24" }],
      secciones: [
        { id: "P30", material: "HA-30", forma: "rectangular", b: 0.3, h: 0.3 },
        { id: "V30x50", material: "HA-30", forma: "rectangular", b: 0.3, h: 0.5 },
        { id: "IPE160", material: "S275", forma: "I", perfil: { A: 20.1, Iy: 869, Iz: 68.3, It: 3.6, h: 160, b: 82, tf: 7.4, tw: 5 } },
        { id: "M10x20", material: "C24", forma: "rectangular", b: 0.1, h: 0.2 },
      ],
    } as ModeloFisico,
  };
  for (const [x, y] of [["0", "0"], ["6", "0"], ["0", "5"], ["6", "5"]]) p = escribir(p, "pilares", { x: x!, y: y!, desde: "Cim", hasta: "N1", seccion: "P30" });
  for (const puntos of ["0 0; 6 0", "0 5; 6 5", "0 0; 0 5", "6 0; 6 5"]) p = escribir(p, "vigas", { planta: "N1", puntos, seccion: "V30x50" });
  return p;
}
const COMUN = { planta: "N1", tipo: "unidireccional", contorno: "0 0; 6 0; 6 5; 0 5", direccion: "90", intereje: "0,7" };
const HORMIGON = { ...COMUN, nervio: "0,12", cantoBovedilla: "0,25", capa: "0,05", material: "HA-25" };
const METAL = { ...COMUN, seccion: "IPE160", capa: "0,05", continuas: "no" };
const MADERA = { ...COMUN, seccion: "M10x20", pp: "0,6" };

describe("la tabla", () => {
  for (const [nombre, f, tp] of [["hormigón", HORMIGON, "hormigon"], ["metálicas", METAL, "metalica"], ["madera", MADERA, "madera"]] as const)
    it(`${nombre}: ida y vuelta, y compila`, () => {
      const p = escribir(base(), "forjados", f);
      const ctx = contexto(p.modelo);
      const x = p.modelo.panos![0]!;
      const fila = T.fila(x as never, ctx);
      expect(tipologiaFila(fila, ctx)).toBe(tp);
      expect(Object.fromEntries(Object.entries(fila).filter(([k, v]) => v !== "" && k !== "id"))).toEqual(f);
      expect(serializar(escribir(p, "forjados", fila, x.id))).toBe(serializar(p));
      const r = compilar(p.modelo, p.opciones);
      expect(r.diagnosticos.filter((d) => d.severidad === "error")).toEqual([]);
      // El pp que enseña la tabla es el del compilador
      if (tp !== "madera") expect(desglosePesoFila(fila, ctx)!.pp).toBe(ppPano(x, seccionDePano(p.modelo, x), materialDePano(p.modelo, x)));
      else expect(ppObligatorio(fila, ctx)).toBe(true);
    });

  it("Propiedades sólo pide lo de sus viguetas", () => {
    const p = base();
    const ctx = contexto(p.modelo);
    const visto = (f: Record<string, string>) => ["seccion", "material", "nervio", "cantoBovedilla", "capa", "continuas", "bovedilla"].filter((k) => !T.sobra!(k, ctx, f));
    expect(visto(HORMIGON)).toEqual(["material", "nervio", "cantoBovedilla", "capa", "bovedilla"]);
    expect(visto(METAL)).toEqual(["seccion", "capa", "continuas", "bovedilla"]);
    expect(visto(MADERA)).toEqual(["seccion", "continuas"]);
    // Las secciones que ofrece, las de su material
    const seccion = T.columnas.find((c) => c.clave === "seccion")!;
    expect(seccion.opciones!(ctx, METAL).map((o) => o.valor)).toEqual(["IPE160"]);
    expect(seccion.opciones!(ctx, MADERA).map((o) => o.valor)).toEqual(["M10x20"]);
    expect(estadoCampos(T, METAL, ctx).pp).toMatchObject({ obligatorio: false });
    expect(estadoCampos(T, { ...METAL, capa: "" }, ctx).pp).toMatchObject({ obligatorio: true });
  });

  it("poner la sección quita las medidas; quitarla pone unas corrientes; de maciza, también", () => {
    const a = filaConValor(T, HORMIGON, "seccion", "IPE160");
    expect([a.nervio, a.cantoBovedilla, a.capa, a.material]).toEqual(["", "", "", ""]);
    const b = filaConValor(T, METAL, "seccion", "");
    expect([b.nervio, b.cantoBovedilla, b.capa, b.continuas]).toEqual(["0,12", "0,25", "0,05", ""]);
    const c = filaConValor(T, { ...COMUN, tipo: "maciza", intereje: "", espesor: "0,2", material: "HA-25" }, "tipo", "unidireccional");
    expect([c.intereje, c.nervio, c.cantoBovedilla, c.capa, c.espesor, c.material]).toEqual(["0,7", "0,12", "0,25", "0,05", "", "HA-25"]);
    expect(filaConValor(T, HORMIGON, "tipo", "maciza").espesor).toBe("0,3");
  });

  it("el croquis lleva la T de las medidas, o el perfil con su capa", () => {
    const ctx = contexto(base().modelo);
    expect(croquisForjado(HORMIGON, ctx)).toMatchObject({ porMedidas: true, nervio: 0.12, capa: 0.05, vigueta: { forma: "T", bf: 0.7, hf: 0.05, bw: 0.12, h: 0.3 } });
    expect(croquisForjado(METAL, ctx)).toMatchObject({ metalica: true, capa: 0.05, vigueta: { id: "IPE160" } });
  });
});

describe("lo que lo sigue", () => {
  it("cambiar el id de su hormigón y el material de la obra", () => {
    const p = escribir(base(), "forjados", HORMIGON);
    const r = aplicar(p, { op: "cambiar", coleccion: "materiales", id: "HA-25", objeto: { id: "HA-25b", tipo: "hormigon", fck: 25 } as never });
    expect(r.ok && r.proyecto.modelo.panos![0]!.vigueta!.material).toBe("HA-25b");
    expect(aplicar(p, { op: "borrar", coleccion: "materiales", ids: ["HA-25"] } as never).ok).toBe(false);
    const o = aplicarObra(p, { materiales: { forjados: "HA-30" } }, ["forjados"]);
    expect(o.ok).toBe(true);
    if (!o.ok) return;
    let q = p;
    for (const op of o.operaciones) {
      const x = aplicar(q, op);
      if (!x.ok) throw new Error(x.errores.map((e) => e.mensaje).join(" "));
      q = x.proyecto;
    }
    expect(q.modelo.panos![0]!.vigueta).toEqual({ ancho: 0.12, bovedilla: 0.25, capa: 0.05, material: "HA-30" });
  });
});

describe("la herramienta Forjado", () => {
  const dibujar = (p: Proyecto, forjado: PlantillaForjado): Proyecto => {
    const plantillas = { pilar: {}, viga: {}, forjado } as unknown as Plantillas;
    const q: Vec2 = [3, 2.5];
    const indice = indiceEnganches(p.modelo, "N1");
    const radio = RADIO_ENGANCHE / 50;
    const a0 = apuntar(indice, q, radio, { ultimo: null });
    const eventos: Evento[] = [{ tipo: "punto", p: a0.p, enganche: a0.enganche, cursor: q, radio }, { tipo: "terminar" }];
    let e: EstadoHerramienta = ESTADO_INICIAL;
    for (const ev of eventos) {
      const r = paso("forjado", e, ev, { modelo: p.modelo, planta: "N1", indice, plantillas });
      if (r.error) throw new Error(r.error);
      e = r.estado;
      if (r.hecho) {
        const a = aplicar(p, r.hecho.operacion);
        if (!a.ok) throw new Error(a.errores.map((x) => x.mensaje).join(" "));
        return a.proyecto;
      }
    }
    throw new Error("no ha dibujado nada");
  };
  const V = { tipo: "unidireccional", direccion: 90, intereje: 0.7 } as const;

  for (const [nombre, t, f] of [
    ["de hormigón", { ...V, vigueta: "hormigon", nervio: 0.12, cantoBovedilla: 0.25, capa: 0.05, material: "HA-25" }, HORMIGON],
    ["metálicas, vano a vano", { ...V, vigueta: "metalica", seccion: "IPE160", capa: 0.05 }, METAL],
    ["metálicas continuas", { ...V, vigueta: "metalica", seccion: "IPE160", capa: 0.05, continuas: true }, { ...METAL, continuas: "" }],
    ["de madera", { ...V, vigueta: "madera", seccion: "M10x20", pp: 0.6 }, MADERA],
  ] as const)
    it(`${nombre}: lo de su fila`, () => {
      const p = base();
      const dibujado = dibujar(p, t);
      const x = dibujado.modelo.panos![0]!;
      const enTabla = escribir(p, "forjados", { ...f, contorno: T.fila(x as never, contexto(dibujado.modelo)).contorno! });
      expect(serializar(dibujado)).toBe(serializar(enTabla));
      if (t.vigueta !== "madera") expect(pesoPlantillaForjado(p.modelo, t)!.pp).toBe(ppPano(x, seccionDePano(p.modelo, x), materialDePano(p.modelo, x)));
    });

  it("dice lo que falta", () => {
    const m = base().modelo;
    expect(faltaForjado(m, { ...V, vigueta: "hormigon", nervio: 0.12, capa: 0.05, material: "HA-25" })).toMatch(/canto de la bovedilla/);
    expect(faltaForjado(m, { ...V, vigueta: "hormigon", nervio: 0.8, cantoBovedilla: 0.25, capa: 0.05, material: "HA-25" })).toMatch(/más estrecho/);
    expect(faltaForjado(m, { ...V, vigueta: "metalica" })).toMatch(/perfil/);
    expect(faltaForjado(m, { ...V, vigueta: "madera", seccion: "M10x20" })).toMatch(/peso propio/);
  });
});
