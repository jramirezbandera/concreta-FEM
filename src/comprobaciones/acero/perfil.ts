/**
 * Fase AE (`docs/fem3d/acero.md`): la sección de acero del modelo, llevada a la de los módulos de
 * Concreta (`../concreta/lib/sections`), y lo que es común a las comprobaciones de pilares, vigas y
 * barras de acero.
 *
 * Los módulos comprueban perfiles en I y H (IPE, HEA, HEB, IPN), el cajón de dos UPN y los tubos, con
 * acero S275 o S355, y secciones de clase 1 a 3. Lo demás no se da nunca por comprobado: quien llama
 * recibe el motivo y lo deja pendiente. Un UPN solo y un angular no tienen módulo: sólo se comprueban
 * a tracción (`traccionSimple`), que es como trabajan en un arriostramiento.
 *
 * Los tubos del catálogo son conformados en frío (EN 10219): pandean con la curva c (AE-e).
 *
 * Puro: sin IO.
 */
import type { Material, Seccion } from "../../compilador/fisico.ts";
import { entradaDeSeccion } from "../../secciones/catalogoAcero.ts";
import { enCatalogo } from "../../secciones/perfiles.ts";
import { createSection, type ColumnBeamSection, type SectionDescriptor } from "../concreta/lib/sections/index.ts";

export type { DatosAcero, DatosAceroProyecto } from "./datos.ts";

/** Los aceros de los módulos. */
export type GradoAcero = "S275" | "S355";

/** Coeficientes parciales del acero (CE Anejo 22, los del Anejo Nacional): los de los módulos. */
export const GAMMA_M0 = 1.05;
export const GAMMA_M1 = 1.05;
/** Módulos de elasticidad y de cortante de las comprobaciones, N/mm² (los de los módulos). */
export const E_ACERO = 210000;
export const G_ACERO = 81000;

export interface PerfilAcero {
  /** La sección de los módulos, con sus propiedades (cm², cm⁴, cm³, mm). */
  seccion: ColumnBeamSection;
  descriptor: SectionDescriptor;
  grado: GradoAcero;
  /** «IPE 300 · S275». */
  texto: string;
}

/** El grado de un acero del modelo: el de su id («S275», «S 355 JR»); null si no es de los módulos. */
export function gradoAcero(m: Material): GradoAcero | null {
  const g = /S\s?-?\s?(235|275|355|450)/i.exec(m.id);
  return g?.[1] === "275" ? "S275" : g?.[1] === "355" ? "S355" : null;
}

/** Límite elástico de cálculo de la chapa, N/mm²: el nominal, y 10 menos con más de 16 mm (como los módulos). */
export const limiteElastico = (grado: GradoAcero, espesor: number): number => (grado === "S275" ? 275 : 355) - (espesor > 16 ? 10 : 0);

/** Tolerancia entre el perfil del proyecto y el del catálogo de los módulos (las dos tablas son la misma). */
const TOLERANCIA_PERFIL = 5e-3;

/** La sección de acero de una pieza para los módulos, o por qué no se comprueba. */
export function perfilAcero(s: Seccion, m: Material): PerfilAcero | { motivo: string } {
  if (m.tipo !== "acero") return { motivo: `el material ${m.id} no es acero` };
  const grado = gradoAcero(m);
  if (!grado) return { motivo: `el acero ${m.id} no es S275 ni S355 (el grado se lee de su id), los que comprueban los módulos` };
  if (s.forma !== "I" && s.forma !== "perfil") return { motivo: `la sección ${s.id} (${s.forma}) no es un perfil de acero del catálogo` };
  let descriptor: SectionDescriptor;
  let nombre: string;
  if (s.forma === "I") {
    const c = enCatalogo(s.perfil);
    if (!c) return { motivo: `el perfil de la sección ${s.id} no es del catálogo (sus valores están cambiados a mano)` };
    descriptor = { kind: "I", tipo: c.serie, size: c.tamano };
    nombre = `${c.serie} ${c.tamano}`;
  } else {
    const c = entradaDeSeccion(s);
    if (!c) return { motivo: `el perfil de la sección ${s.id} no es del catálogo (sus valores están cambiados a mano)` };
    nombre = c.nombre;
    const p = c.perfil;
    switch (s.serie) {
      case "SHS":
      case "RHS":
        descriptor = { kind: "RHS", h: p.h, b: p.b, t: p.tw, process: "cold-formed", square: s.serie === "SHS" };
        break;
      case "CHS":
        descriptor = { kind: "CHS", D: p.h, t: p.tw, process: "cold-formed" };
        break;
      case "2UPN":
        descriptor = { kind: "2UPN", size: Number(c.tamano) };
        break;
      case "UPN":
      case "L":
        return { motivo: `${s.serie === "L" ? "un angular" : "un UPN solo"} (${c.nombre}) sólo se comprueba a tracción: su pandeo y su flexión no tienen comprobación` };
    }
  }
  const seccion = createSection(descriptor);
  if (!seccion) return { motivo: `el perfil ${nombre} no está en el catálogo de las comprobaciones` };
  // El modelo se calculó con las propiedades del proyecto: si no son las de la comprobación, se dice
  const difiere = (a: number, b: number) => Math.abs(a - b) > TOLERANCIA_PERFIL * Math.abs(b);
  if (difiere(s.perfil.A, seccion.A) || difiere(s.perfil.Iy, seccion.Iy) || difiere(s.perfil.Iz, seccion.Iz))
    return { motivo: `las propiedades del perfil ${nombre} del proyecto no son las del catálogo de las comprobaciones` };
  return { seccion, descriptor, grado, texto: `${nombre} · ${grado}` };
}

/** Un perfil que sólo se comprueba a tracción (un UPN solo o un angular del catálogo en S275 o S355). */
export interface PerfilTraccion {
  /** mm². */
  A: number;
  /** N/mm². */
  fy: number;
  grado: GradoAcero;
  texto: string;
}

/**
 * Un UPN solo o un angular del catálogo, para comprobarlo a tracción con su sección bruta
 * (Nt,Rd = A·fy/γM0, CE Anejo 22 §6.2.3); null si la sección no es de ésas. La sección neta en los
 * taladros y la excentricidad de la unión son de la unión, que aquí no se comprueba.
 */
export function traccionSimple(s: Seccion, m: Material): PerfilTraccion | null {
  if (m.tipo !== "acero" || s.forma !== "perfil" || (s.serie !== "L" && s.serie !== "UPN")) return null;
  const grado = gradoAcero(m);
  const c = entradaDeSeccion(s);
  if (!grado || !c) return null;
  return { A: 100 * c.perfil.A, fy: limiteElastico(grado, Math.max(c.perfil.tf, c.perfil.tw)), grado, texto: `${c.nombre} · ${grado}` };
}

/** ¿Es de acero la pieza? (lo que decide por dónde va su comprobación). */
export const esAcero = (m: Material): boolean => m.tipo === "acero";

/**
 * Área de cortante según el eje débil (el cortante Vy, paralelo a las alas), mm² (CE A22 §6.2.6(3)):
 * en I y H, la sección menos el alma; en los tubos, la parte de las paredes paralelas; en el circular,
 * 2A/π. La del eje fuerte la da el adaptador (`shearAreaZ`).
 */
export function areaCortanteY(s: ColumnBeamSection): number {
  const A = 100 * s.A;
  switch (s.kind) {
    case "I":
      return A - (s.h - 2 * s.tf) * s.tw;
    case "RHS":
      return (A * s.b) / (s.b + s.h);
    case "CHS":
      return (2 * A) / Math.PI;
    case "2UPN":
      return A - 2 * (s.h - 2 * s.tf) * s.tw;
  }
}

/**
 * Tensión tangencial de la torsión uniforme (la del modelo de barras: sólo Saint-Venant) por kN·m,
 * N/mm²: en las secciones abiertas, T·t/It con el mayor espesor; en las cerradas, T/(2·Am·t) con el
 * menor (Bredt).
 */
export function tensionTorsion(s: ColumnBeamSection): number {
  switch (s.kind) {
    case "I":
      return (1e6 * Math.max(s.tf, s.tw)) / (1e4 * s.It);
    case "RHS":
      return 1e6 / (2 * (s.h - s.tw) * (s.b - s.tw) * Math.min(s.tf, s.tw));
    case "CHS":
      return 1e6 / (2 * ((Math.PI * (s.h - s.tw) ** 2) / 4) * s.tw);
    case "2UPN":
      return 1e6 / (2 * (s.h - s.tf) * (s.b - s.tw) * Math.min(s.tf, s.tw));
  }
}
