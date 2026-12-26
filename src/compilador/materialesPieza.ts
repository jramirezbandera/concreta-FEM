/**
 * De qué puede ser cada pieza: la única lista, para el validador y para los desplegables de la aplicación
 * (`docs/fem3d/gestores.md` §9). Un material no lleva escrito para qué sirve, porque el programa ya lo sabe
 * por su tipo.
 *
 * Una pieza nueva con material se añade aquí y en `piezasConMaterial`: con eso el validador la mira, su
 * desplegable enseña sólo lo que vale y un material que usa no puede pasar a otro que no.
 *
 * Puro: sin IO.
 */
import type { Material, ModeloFisico, Seccion } from "./fisico.ts";

export type TipoMaterial = Material["tipo"];
export const TIPOS_MATERIAL: readonly TipoMaterial[] = ["hormigon", "acero", "madera", "fabrica", "general"];

export const MATERIALES_PIEZA = {
  muro: ["hormigon", "fabrica", "general"],
  losa: ["hormigon", "general"],
  /** Unas viguetas de hormigón dadas por sus medidas y el hormigón de una chapa colaborante. */
  viguetas: ["hormigon"],
  /** De madera o metálica, ligera. */
  escalera: ["hormigon", "madera", "acero"],
  murete: ["hormigon", "fabrica"],
  "seccion-rectangular": ["hormigon", "acero", "madera", "general"],
  "seccion-circular": ["hormigon", "acero", "madera", "general"],
  "seccion-T": ["hormigon", "general"],
  "seccion-I": ["acero", "general"],
  "seccion-perfil": ["acero", "general"],
  /** Escrita por sus propiedades: no dice qué forma tiene. */
  "seccion-general": ["hormigon", "acero", "madera", "general"],
} as const satisfies Record<string, readonly TipoMaterial[]>;

export type PiezaConMaterial = keyof typeof MATERIALES_PIEZA;

const NOMBRE_PIEZA: Record<PiezaConMaterial, string> = {
  muro: "un muro",
  losa: "una losa",
  viguetas: "un forjado de viguetas de hormigón o de chapa",
  escalera: "una escalera",
  murete: "el murete de una escalera",
  "seccion-rectangular": "una sección rectangular",
  "seccion-circular": "una sección circular",
  "seccion-T": "una sección en T",
  "seccion-I": "un perfil",
  "seccion-perfil": "un perfil",
  "seccion-general": "una sección de pilar, viga o barra",
};

export const DE_MATERIAL: Record<TipoMaterial, string> = { hormigon: "de hormigón", acero: "de acero", madera: "de madera", fabrica: "de fábrica", general: "de un material general" };

/** La pieza de una sección con esa forma (sin ella o con otra que no existe, la que admite más). */
export const piezaDeSeccion = (forma: Seccion["forma"] | string | undefined): PiezaConMaterial => (forma !== undefined && Object.hasOwn(MATERIALES_PIEZA, `seccion-${forma}`) ? (`seccion-${forma}` as PiezaConMaterial) : "seccion-general");

export const admiteMaterial = (pieza: PiezaConMaterial, tipo: TipoMaterial): boolean => (MATERIALES_PIEZA[pieza] as readonly TipoMaterial[]).includes(tipo);

/** Por qué esa pieza no puede ser de ese material, o null: «una losa no puede ser de acero: sólo de hormigón o de un material general». */
export function defectoMaterial(pieza: PiezaConMaterial, tipo: TipoMaterial): string | null {
  if (admiteMaterial(pieza, tipo)) return null;
  const de = MATERIALES_PIEZA[pieza].map((t) => DE_MATERIAL[t]);
  const lista = de.length > 1 ? `${de.slice(0, -1).join(", ")} o ${de.at(-1)}` : de[0];
  return `${NOMBRE_PIEZA[pieza]} no puede ser ${DE_MATERIAL[tipo] ?? "de ese material"}: sólo ${lista}${tipo === "fabrica" ? ". La fábrica sólo vale para muros" : ""}`;
}

export interface UsoMaterial {
  coleccion: "secciones" | "losas" | "panos" | "muros" | "escaleras";
  id: string;
  pieza: PiezaConMaterial;
  material: string;
}

/** Cada pieza del modelo con el material que lleva (una sección, por su forma: es ella la que lo tiene). */
export function piezasConMaterial(m: ModeloFisico): UsoMaterial[] {
  const r: UsoMaterial[] = [];
  const poner = (coleccion: UsoMaterial["coleccion"], id: string, pieza: PiezaConMaterial, material: string | undefined) => void (material !== undefined && r.push({ coleccion, id, pieza, material }));
  for (const s of m.secciones ?? []) poner("secciones", s.id, piezaDeSeccion(s.forma), s.material);
  for (const l of m.losas ?? []) poner("losas", l.id, "losa", l.material);
  for (const p of m.panos ?? []) for (const x of [p.vigueta?.material, p.chapa?.material]) poner("panos", p.id, "viguetas", x);
  for (const w of m.muros ?? []) poner("muros", w.id, "muro", w.material);
  for (const e of m.escaleras ?? []) {
    poner("escaleras", e.id, "escalera", e.material);
    if (e.rellano?.apoyo === "murete") poner("escaleras", e.id, "murete", e.rellano.material);
  }
  return r;
}

/** Las piezas que llevan un material del que no pueden ser. */
export function materialesQueNoValen(m: ModeloFisico): UsoMaterial[] {
  const tipo = new Map((m.materiales ?? []).map((x) => [x.id, x.tipo]));
  return piezasConMaterial(m).filter((u) => {
    const t = tipo.get(u.material);
    return t !== undefined && TIPOS_MATERIAL.includes(t) && !admiteMaterial(u.pieza, t);
  });
}
