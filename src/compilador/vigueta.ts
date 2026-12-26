/**
 * La vigueta de un paño unidireccional (fase UN, `docs/fem3d/unidireccionales.md`).
 *
 * Un forjado de vigueta de hormigón se da por sus medidas (`PanoUnidireccional.vigueta`: el ancho del
 * nervio, el canto de la bovedilla y la capa de compresión) y la sección en T sale de ellas: el ala, el
 * intereje por la capa; el alma, el nervio; el canto, la bovedilla más la capa. Uno de vigueta metálica o
 * de madera se da por su sección del modelo (`seccion`), y el metálico puede llevar una capa de hormigón
 * encima (`capa`), que cuenta en el peso y en el canto del forjado, no en la rigidez del perfil.
 *
 * **Una chapa colaborante** (`chapa`, fase UN4) se calcula en franjas de `intereje`, cada una con el hormigón que
 * de verdad hay: una T con el ala por encima de la chapa y, debajo, un alma del ancho medio de sus nervios. El
 * paño resuelto conserva su `chapa`, de la que salen el peso y las comprobaciones.
 *
 * `resolverViguetas` pone cada T como una sección más del modelo (`<paño>:vigueta`) antes de validar, así
 * que el compilador, las consultas y las comprobaciones no distinguen un paño del otro. Lo que lee el
 * modelo tal como se guarda (el dibujo, el editor, los planos) pide la sección con `seccionDePano`.
 *
 * Puro: sin IO.
 */
import { formaSeccion } from "../secciones/forma.ts";
import { fichaDeChapa, espesoresChapa, perfilChapa, CHAPAS } from "../secciones/chapas.ts";
import { admiteMaterial } from "./materialesPieza.ts";
import type { ChapaColaborante, FichaChapa, Material, ModeloFisico, PanoUnidireccional, Seccion } from "./fisico.ts";

type ConVigueta = Pick<PanoUnidireccional, "id" | "intereje" | "vigueta" | "chapa">;

/** El id de la sección en T de un paño con sus medidas, en el modelo resuelto. */
export const idVigueta = (pano: string): string => `${pano}:vigueta`;

const pos = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;
const r9 = (v: number) => Math.round(v * 1e9) / 1e9;

/** El canto total de un forjado de vigueta de hormigón, m: bovedilla + capa. */
export const cantoVigueta = (v: NonNullable<PanoUnidireccional["vigueta"]>): number => r9(v.bovedilla + v.capa);

/** La T de hormigón de una franja de chapa colaborante de ancho `b` (m); undefined si no la hace. */
function seccionChapa(id: string, b: number, c: ChapaColaborante): Extract<Seccion, { forma: "T" }> | undefined {
  const f = fichaDeChapa(c);
  if (!f || !pos(b) || !pos(c.canto) || !pos(f.alto) || !pos(f.hueco) || !(f.hueco < f.alto) || typeof c.material !== "string") return undefined;
  const hf = r9(c.canto - f.alto / 1000);
  // Con el ancho medio de los nervios, el hormigón de la T es el de la ficha: b·(canto − hueco)
  return hf > 0 ? { id: idVigueta(id), material: c.material, forma: "T", bf: b, hf, bw: r9(b * (1 - f.hueco / f.alto)), h: c.canto } : undefined;
}

/** La sección en T de un paño dado por sus medidas o con chapa colaborante; undefined si no las lleva o no hacen una T. */
export function seccionVigueta(p: ConVigueta): Extract<Seccion, { forma: "T" }> | undefined {
  if (p.chapa) return seccionChapa(p.id, p.intereje, p.chapa);
  const v = p.vigueta;
  if (!v || !pos(v.ancho) || !pos(v.bovedilla) || !pos(v.capa) || !pos(p.intereje) || !(v.ancho < p.intereje) || typeof v.material !== "string") return undefined;
  return { id: idVigueta(p.id), material: v.material, forma: "T", bf: p.intereje, hf: v.capa, bw: v.ancho, h: cantoVigueta(v) };
}

/** La sección de la vigueta de un paño: la suya del modelo o la T de sus medidas. */
export function seccionDePano(f: Pick<ModeloFisico, "secciones">, p: ConVigueta & Pick<PanoUnidireccional, "seccion">): Seccion | undefined {
  return p.vigueta || p.chapa ? seccionVigueta(p) : p.seccion === undefined ? undefined : f.secciones?.find((s) => s.id === p.seccion);
}

/** El material de la vigueta de un paño. */
export function materialDePano(f: Pick<ModeloFisico, "secciones" | "materiales">, p: ConVigueta & Pick<PanoUnidireccional, "seccion">): Material | undefined {
  const id = p.chapa ? p.chapa.material : p.vigueta ? p.vigueta.material : seccionDePano(f, p)?.material;
  return id === undefined ? undefined : f.materiales?.find((m) => m.id === id);
}

/** El canto de un paño, m: el de su vigueta y, en una metálica, su capa encima. null si no se sabe. */
export function cantoDePano(f: Pick<ModeloFisico, "secciones">, p: ConVigueta & Pick<PanoUnidireccional, "seccion" | "capa">): number | null {
  const s = seccionDePano(f, p);
  const forma = s ? formaSeccion(s) : null;
  return forma && !forma.sinForma ? forma.h + (p.capa ?? 0) : null;
}

const mmTexto = (v: number) => String(v).replace(".", ",");
const POSITIVOS: readonly (readonly [keyof FichaChapa, string])[] = [["alto", "el alto del perfil"], ["paso", "el paso entre nervios"], ["nervio", "el ancho del nervio"], ["hueco", "el hueco de la chapa"], ["centro", "el centro de gravedad"], ["peso", "el peso"], ["inercia", "la inercia"], ["modulo", "el módulo resistente"], ["area", "el área"], ["fyp", "el límite elástico"]];

/** Qué le pasa a la ficha de una chapa, o null. */
function fichaNoValida(f: unknown): string | null {
  if (typeof f !== "object" || f === null) return "la ficha de la chapa tiene que ser un objeto con sus datos";
  const x = f as Record<string, unknown>;
  for (const [c, que] of POSITIVOS) if (!pos(x[c])) return `en la ficha de la chapa falta ${que} (chapa.ficha.${c}), un número > 0`;
  const [alto, paso, nervio, hueco, centro] = [x.alto, x.paso, x.nervio, x.hueco, x.centro] as number[];
  if (!(hueco! < alto!)) return "en la ficha de la chapa, el hueco tiene que ser menor que el alto del perfil";
  if (!(nervio! < paso!)) return "en la ficha de la chapa, el nervio tiene que ser más estrecho que el paso";
  if (!(centro! < alto!)) return "en la ficha de la chapa, el centro de gravedad tiene que quedar dentro del perfil";
  if ((x.m === undefined) !== (x.k === undefined)) return "en la ficha de la chapa, m y k van juntos: faltan los dos o ninguno";
  if (x.m !== undefined && !(pos(x.m) && typeof x.k === "number" && Number.isFinite(x.k))) return "en la ficha de la chapa, m y k tienen que ser números (m > 0)";
  return null;
}

/** Qué le pasa a la chapa colaborante de un paño, o null. */
function chapaNoValida(p: PanoUnidireccional, hayMaterial: (id: string) => Material | undefined): string | null {
  const c = p.chapa as unknown;
  if (p.vigueta !== undefined || (p.seccion !== undefined && p.seccion !== idVigueta(p.id))) return "lleva a la vez una chapa colaborante (chapa) y una vigueta o una sección: deje una de las dos";
  if (typeof c !== "object" || c === null) return "chapa tiene que ser { perfil, espesor, canto, material }";
  const { perfil, espesor, canto, material, fyp, ficha } = c as Partial<ChapaColaborante>;
  if (typeof perfil !== "string" || !perfil) return "falta el perfil de la chapa (chapa.perfil)";
  if (!pos(espesor)) return "el espesor de la chapa (chapa.espesor) tiene que ser un número > 0 (mm)";
  if (ficha !== undefined) {
    const mal = fichaNoValida(ficha);
    if (mal) return mal;
  } else if (!perfilChapa(perfil)) return `la chapa «${perfil}» no está en el catálogo (${CHAPAS.map((x) => x.id).join(", ")}): escriba los datos de su ficha (chapa.ficha)`;
  else if (!fichaDeChapa({ perfil, espesor })) return `la ${perfil} no se hace de ${mmTexto(espesor)} mm: ${espesoresChapa(perfil).map(mmTexto).join("; ")} mm`;
  if (fyp !== undefined && !(pos(fyp) && fyp >= 140 && fyp <= 700)) return "el límite elástico de la chapa (chapa.fyp) tiene que ir en N/mm², entre 140 y 700";
  if (!pos(canto)) return "el canto del forjado (chapa.canto) tiene que ser un número > 0 (m)";
  const f = fichaDeChapa({ perfil, espesor, ...(ficha ? { ficha } : {}) })!;
  // CE Anejo 30 §9.2.1(1): el hormigón sobre la chapa no baja de 40 mm ni el canto de 80
  const minimo = Math.max(80, f.alto + 40);
  if (1000 * canto < minimo - 1e-6) return `el canto del forjado (${mmTexto(r9(100 * canto))} cm) es poco para la ${perfil}: hacen falta ${mmTexto(Math.ceil(minimo) / 10)} cm, con 4 cm de hormigón sobre la chapa (CE Anejo 30 §9.2.1)`;
  if (canto > 0.5) return "el canto del forjado (chapa.canto) va en metros, y no pasa de 0,5";
  const m = typeof material === "string" ? hayMaterial(material) : undefined;
  if (!m) return `el hormigón de la chapa «${String(material)}» no existe`;
  if (!admiteMaterial("viguetas", m.tipo)) return `el material de una chapa colaborante es el de su hormigón, y ${m.id} no lo es: el acero de la chapa va en su ficha`;
  if (p.capa !== undefined) return "la capa de una chapa colaborante va en su canto (chapa.canto), no en capa";
  if (p.bovedilla !== undefined || p.relleno !== undefined) return "una chapa colaborante no lleva bovedillas ni relleno";
  return null;
}

/** Qué le pasa a la vigueta de un paño (sus medidas, su chapa o su sección), o null. */
export function viguetaNoValida(p: PanoUnidireccional, hayMaterial: (id: string) => Material | undefined): string | null {
  if (p.chapa !== undefined) return chapaNoValida(p, hayMaterial);
  const v = p.vigueta as unknown;
  if (v === undefined) return p.seccion === undefined ? "falta la vigueta: sus medidas (vigueta: ancho, bovedilla, capa y material) si es de hormigón, su chapa (chapa: perfil, espesor, canto y material) si es colaborante, o su sección del modelo (seccion) si es un perfil o una escuadría" : null;
  if (p.seccion !== undefined) return "lleva a la vez las medidas de una vigueta de hormigón (vigueta) y una sección (seccion): deje una de las dos";
  if (typeof v !== "object" || v === null) return "vigueta tiene que ser { ancho, bovedilla, capa, material }";
  const { ancho, bovedilla, capa, material } = v as Record<string, unknown>;
  if (!pos(ancho)) return "el ancho del nervio (vigueta.ancho) tiene que ser un número > 0 (m)";
  if (!pos(bovedilla)) return "el canto de la bovedilla (vigueta.bovedilla) tiene que ser un número > 0 (m)";
  if (!pos(capa)) return "la capa de compresión (vigueta.capa) tiene que ser un número > 0 (m)";
  if (pos(p.intereje) && !(ancho < p.intereje)) return `el nervio (${ancho} m) tiene que ser más estrecho que el intereje (${p.intereje} m)`;
  const m = typeof material === "string" ? hayMaterial(material) : undefined;
  if (!m) return `el material de la vigueta «${String(material)}» no existe`;
  if (!admiteMaterial("viguetas", m.tipo)) return `el material de una vigueta dada por sus medidas tiene que ser un hormigón, y ${m.id} no lo es: una metálica o de madera va con su sección`;
  if (p.capa !== undefined) return "la capa de una vigueta de hormigón va en sus medidas (vigueta.capa), no en capa";
  return null;
}

/** La vigueta de un paño ya resuelto en unas palabras, para las hipótesis: la T de sus medidas, con ellas; si no, su sección. */
export function textoVigueta(p: PanoUnidireccional, s: Seccion): string {
  const cm = (v: number) => String(Number((100 * v).toFixed(2))).replace(".", ",");
  if (p.chapa) return `de chapa colaborante ${nombreChapa(p.chapa)}, en franjas de cálculo (el hormigón bruto, sin la chapa)`;
  if (s.id === idVigueta(p.id) && s.forma === "T") return `de hormigón de ${cm(s.h - s.hf)}+${cm(s.hf)} con nervio de ${cm(s.bw)} cm (T bruta)`;
  return `de ${s.id}${p.capa ? ` con una capa de hormigón de ${cm(p.capa)} cm, que sólo pesa,` : ""}`;
}

/** «MT-60 de 0,75 mm, canto 12 cm». */
export const nombreChapa = (c: Pick<ChapaColaborante, "perfil" | "espesor" | "canto">): string => `${c.perfil} de ${mmTexto(c.espesor)} mm, canto ${mmTexto(Number((100 * c.canto).toFixed(1)))} cm`;

const RESUELTOS = new WeakMap<ModeloFisico, ModeloFisico>();

/**
 * El modelo con la T de cada paño dado por sus medidas como una sección más. El mismo objeto si no hay
 * ninguno; los que no hacen una T se quedan como están (`validar` dice por qué).
 */
export function resolverViguetas(f: ModeloFisico): ModeloFisico {
  // (una chapa resuelta lleva ya su sección)
  const porResolver = (p: PanoUnidireccional) => !!p?.vigueta || (!!p?.chapa && p.seccion === undefined);
  if (!Array.isArray(f.panos) || !f.panos.some(porResolver)) return f;
  const ya = RESUELTOS.get(f);
  if (ya) return ya;
  const materiales = new Map((f.materiales ?? []).map((m) => [m.id, m]));
  const nuevas: Seccion[] = [];
  const panos = f.panos.map((p) => {
    if (!porResolver(p) || viguetaNoValida(p, (id) => materiales.get(id))) return p;
    const s = seccionVigueta(p);
    if (!s) return p;
    nuevas.push(s);
    const { vigueta: _v, ...resto } = p;
    return { ...resto, seccion: s.id, ...(p.chapa ? { continuas: p.continuas ?? false } : {}) };
  });
  const r = nuevas.length ? { ...f, secciones: [...f.secciones, ...nuevas], panos } : f;
  RESUELTOS.set(f, r);
  return r;
}
