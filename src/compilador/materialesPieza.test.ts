/** De qué puede ser cada pieza: el validador, los desplegables y un material en uso dicen lo mismo (`docs/fem3d/gestores.md` §9). */
import { describe, expect, it } from "vitest";
import { impideMaterial } from "../editor/gestores.ts";
import { aplicar } from "../editor/operaciones.ts";
import { proyectoNuevo } from "../editor/plantilla.ts";
import type { Objeto } from "../editor/referencias.ts";
import { contexto, DEF_TABLAS } from "../editor/tablas.ts";
import { compilar } from "./compilar.ts";
import type { Material, ModeloFisico, Seccion } from "./fisico.ts";
import { admiteMaterial, defectoMaterial, MATERIALES_PIEZA, piezasConMaterial, TIPOS_MATERIAL, type PiezaConMaterial, type TipoMaterial } from "./materialesPieza.ts";

const MATERIAL: Record<TipoMaterial, Material> = {
  hormigon: { id: "hormigon", tipo: "hormigon", fck: 30 },
  acero: { id: "acero", tipo: "acero" },
  madera: { id: "madera", tipo: "madera", clase: "C24" },
  fabrica: { id: "fabrica", tipo: "fabrica", pieza: "perforado", fb: 10, fm: 5 },
  general: { id: "general", tipo: "general", E: 3e7, G: 1.25e7, peso: 25 },
};
const I = { A: 53.8, Iy: 8356, Iz: 603.8, It: 20.1, h: 300, b: 150, tf: 10.7, tw: 7.1 };
const SECCION: Record<Seccion["forma"], object> = {
  rectangular: { forma: "rectangular", b: 0.3, h: 0.3 },
  circular: { forma: "circular", D: 0.3 },
  T: { forma: "T", bf: 0.6, hf: 0.1, bw: 0.2, h: 0.4 },
  I: { forma: "I", perfil: I },
  perfil: { forma: "perfil", serie: "SHS", perfil: { ...I, h: 100, b: 100, tf: 5, tw: 5 } },
  general: { forma: "general", A: 0.09, Iy: 6.75e-4, Iz: 6.75e-4, J: 1.1e-3 },
};
const base = (): ModeloFisico => ({
  plantas: [{ id: "N1", altura: 3 }, { id: "CIM", altura: 0 }],
  materiales: Object.values(MATERIAL),
  secciones: [{ id: "S", material: "hormigon", ...SECCION.rectangular } as Seccion],
  casos: [{ id: "G", pesoPropio: true }],
});
const ESCALERA = { id: "X", desde: "CIM", hasta: "N1", forma: "U", inicio: [1, 1], direccion: 0, giro: "izquierda", ancho: 1, ojo: 0.1, huella: 0.28, tabicas: [9, 9], canto: 0.16, material: "hormigon" };
const CONTORNO = [[0, 0], [5, 0], [5, 5], [0, 5]];

/** Un modelo con esa pieza de ese material, con el id X. */
function con(pieza: PiezaConMaterial, material: string): ModeloFisico {
  const m = base() as unknown as Record<string, unknown>;
  if (pieza === "muro") m.muros = [{ id: "X", desde: "CIM", hasta: "N1", puntos: [[0, 0], [5, 0]], espesor: 0.25, material }];
  else if (pieza === "losa") m.losas = [{ id: "X", planta: "N1", contorno: CONTORNO, espesor: 0.25, material }];
  else if (pieza === "viguetas") m.panos = [{ id: "X", planta: "N1", contorno: CONTORNO, direccion: 0, intereje: 0.7, vigueta: { ancho: 0.12, bovedilla: 0.25, capa: 0.05, material } }];
  else if (pieza === "escalera") m.escaleras = [{ ...ESCALERA, material, ...(material === "madera" || material === "acero" ? { peso: 1 } : {}), rellano: { en: "fondo", apoyo: "murete", espesor: 0.12, material: "fabrica" } }];
  else if (pieza === "murete") m.escaleras = [{ ...ESCALERA, rellano: { en: "fondo", apoyo: "murete", espesor: 0.12, material } }];
  else m.secciones = [{ id: "X", material, ...SECCION[pieza.replace("seccion-", "") as Seccion["forma"]] }];
  return m as unknown as ModeloFisico;
}
const PIEZAS = Object.keys(MATERIALES_PIEZA) as PiezaConMaterial[];

describe("de qué puede ser cada pieza", () => {
  it("la tabla", () => {
    expect(Object.fromEntries(PIEZAS.map((p) => [p, TIPOS_MATERIAL.filter((t) => admiteMaterial(p, t)).join(" ")]))).toEqual({
      muro: "hormigon fabrica general",
      losa: "hormigon general",
      viguetas: "hormigon",
      escalera: "hormigon acero madera",
      murete: "hormigon fabrica",
      "seccion-rectangular": "hormigon acero madera general",
      "seccion-circular": "hormigon acero madera general",
      "seccion-T": "hormigon general",
      "seccion-I": "acero general",
      "seccion-perfil": "acero general",
      "seccion-general": "hormigon acero madera general",
    });
    expect(defectoMaterial("losa", "acero")).toBe("una losa no puede ser de acero: sólo de hormigón o de un material general");
  });

  it.each(PIEZAS)("el validador rechaza lo que no admite, y sólo eso: %s", (pieza) => {
    for (const t of TIPOS_MATERIAL) {
      const m = con(pieza, t);
      expect(piezasConMaterial(m).some((u) => u.id === "X" && u.pieza === pieza && u.material === t), `${pieza} de ${t}`).toBe(true);
      const c = compilar(m);
      const delMaterial = c.diagnosticos.filter((d) => d.severidad === "error" && /no puede ser de|tiene que ser un hormigón/.test(d.mensaje));
      expect(delMaterial.length > 0, `${pieza} de ${t}: ${c.diagnosticos.map((d) => d.mensaje).join(" ")}`).toBe(!admiteMaterial(pieza, t));
    }
  });

  it("los desplegables, lo mismo que el validador", () => {
    const ctx = contexto(base());
    const de = (tabla: "secciones" | "forjados" | "muros" | "murosFabrica" | "escaleras", fila: Record<string, string>, clave = "material") =>
      DEF_TABLAS[tabla].columnas.find((c) => c.clave === clave)!.opciones!(ctx, fila).map((o) => o.valor).filter(Boolean);
    for (const forma of Object.keys(SECCION)) expect(de("secciones", { forma }).sort(), forma).toEqual([...MATERIALES_PIEZA[`seccion-${forma}` as PiezaConMaterial]].sort());
    // Una fila nueva, sin forma todavía: todo menos la fábrica
    expect(de("secciones", {})).not.toContain("fabrica");
    expect(de("forjados", { tipo: "maciza" })).toEqual(["hormigon", "general"]);
    expect(de("forjados", { tipo: "unidireccional" })).toEqual(["hormigon"]);
    expect([...de("muros", {}), ...de("murosFabrica", {})].sort()).toEqual([...MATERIALES_PIEZA.muro].sort());
    expect(de("escaleras", { tipo: "ligera" })).toEqual(["acero", "madera"]);
    expect(de("escaleras", { tipo: "hormigón" })).toEqual(["hormigon"]);
    expect(de("escaleras", {}, "materialMurete")).toEqual(["hormigon", "fabrica"]);
  });
});

describe("un material en uso", () => {
  const p = () => {
    const x = proyectoNuevo("x");
    const HA: Material = { id: "HA", tipo: "hormigon", fck: 30 };
    return { ...x, modelo: { ...base(), materiales: [HA], secciones: [{ id: "V30x50", material: "HA", forma: "rectangular", b: 0.3, h: 0.5 }, { id: "T70", material: "HA", forma: "T", bf: 0.7, hf: 0.05, bw: 0.12, h: 0.3 }], vigas: [{ id: "V1", planta: "N1", puntos: [[0, 0], [5, 0]], seccion: "V30x50" }], muros: [{ id: "M1", desde: "CIM", hasta: "N1", puntos: [[0, 2], [5, 2]], espesor: 0.25, material: "HA" }] } as unknown as ModeloFisico };
  };
  const cambiar = (objeto: Material) => aplicar(p(), { op: "cambiar", coleccion: "materiales", id: "HA", objeto: objeto as unknown as Objeto });

  it("no pasa a otro del que no pueden ser sus piezas: dice cuáles y no cambia nada", () => {
    const r = cambiar({ ...MATERIAL.fabrica, id: "HA" });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errores[0]!.codigo).toBe("editor/material-en-uso");
    expect(r.errores[0]!.mensaje).toBe("HA no puede pasar a ser de fábrica: lo usan la sección V30x50 (de 1 viga) y la sección T70, que no lo admiten. Déles antes otro material, o cree uno nuevo.");
    // También cambiándole el nombre a la vez, y dentro de un lote
    expect(cambiar({ ...MATERIAL.fabrica, id: "LP" }).ok).toBe(false);
    expect(aplicar(p(), { op: "lote", operaciones: [{ op: "cambiar", coleccion: "materiales", id: "HA", objeto: { ...MATERIAL.madera, id: "HA" } as unknown as Objeto }] }).ok).toBe(false);
  });

  it("pasa a uno del que sí, y a cualquiera si nadie lo usa o si en el mismo paso se cambian las piezas", () => {
    expect(cambiar({ ...MATERIAL.general, id: "HA" }).ok).toBe(true);
    expect(cambiar({ id: "HA", tipo: "hormigon", fck: 40 }).ok).toBe(true);
    expect(impideMaterial(p().modelo, "HA", "madera")).toMatch(/la sección T70 y el muro M1/);
    const libre = { ...p(), modelo: { ...p().modelo, secciones: [], vigas: [], muros: [] } as unknown as ModeloFisico };
    expect(aplicar(libre, { op: "cambiar", coleccion: "materiales", id: "HA", objeto: { ...MATERIAL.fabrica, id: "HA" } as unknown as Objeto }).ok).toBe(true);
    // El muro admite la fábrica: con las dos secciones en otro material, sí
    const otras = p().modelo.secciones.map((s) => ({ op: "cambiar" as const, coleccion: "secciones" as const, id: s.id, objeto: { ...s, material: "HA2" } as unknown as Objeto }));
    const r = aplicar(p(), { op: "lote", operaciones: [{ op: "crear", coleccion: "materiales", objeto: { id: "HA2", tipo: "hormigon", fck: 30 } as unknown as Objeto }, ...otras, { op: "cambiar", coleccion: "materiales", id: "HA", objeto: { ...MATERIAL.fabrica, id: "HA" } as unknown as Objeto }] });
    expect(r.ok).toBe(true);
  });

  it("si una pieza ya estaba mal (venía en el fichero), el material se puede seguir cambiando", () => {
    const mal = { ...p(), modelo: { ...p().modelo, materiales: [{ ...MATERIAL.fabrica, id: "HA" }] } as ModeloFisico };
    expect(aplicar(mal, { op: "cambiar", coleccion: "materiales", id: "HA", objeto: { ...MATERIAL.fabrica, id: "HA", fk: 5 } as unknown as Objeto }).ok).toBe(true);
  });
});
