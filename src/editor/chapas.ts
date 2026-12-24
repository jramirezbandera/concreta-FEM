/**
 * Fase UN4: la chapa de un forjado colaborante escrita en una celda de la tabla Forjados.
 *
 * - Una del catálogo: «MT-60 0,75» (el perfil y el espesor en mm) y, si su acero no es el de la ficha, detrás:
 *   «MT-60 0,75 S280» (o «fyp=300»).
 * - Otra, con los datos de su ficha entre llaves: «Chapa X 0,8 { alto=59; paso=207; …; fuente=Fabricante, 2025 }».
 *
 * Puro.
 */
import type { ChapaColaborante, FichaChapa } from "../compilador/fisico.ts";
import { CHAPAS, espesoresChapa, fichaDeChapa } from "../secciones/chapas.ts";
import { leerNumero, textoNumero } from "./celdas.ts";

/** La chapa sin lo que va en otras columnas (el canto y el hormigón). */
export type ChapaEscrita = Omit<ChapaColaborante, "canto" | "material">;

/** Los datos de una ficha, en el orden en que se escriben: su nombre y su unidad. */
export const CAMPOS_FICHA: readonly { clave: Exclude<keyof FichaChapa, "fuente" | "deducidos">; simbolo: string; nombre: string; unidad: string; ayuda?: string; opcional?: true }[] = [
  { clave: "alto", simbolo: "hp", nombre: "Alto del perfil", unidad: "mm" },
  { clave: "paso", simbolo: "bs", nombre: "Paso entre nervios", unidad: "mm" },
  { clave: "nervio", simbolo: "b0", nombre: "Ancho del valle", unidad: "mm", ayuda: "El menor ancho del nervio de hormigón." },
  { clave: "hueco", simbolo: "hh", nombre: "Hormigón de menos", unidad: "mm", ayuda: "El canto del forjado menos el volumen de hormigón por m². En una chapa con 0,066 m³/m² para 10 cm de canto, 34 mm." },
  { clave: "centro", simbolo: "e", nombre: "Centro de gravedad", unidad: "mm", ayuda: "De la chapa sola, desde su cara de abajo." },
  { clave: "peso", simbolo: "g", nombre: "Peso", unidad: "kg/m²" },
  { clave: "area", simbolo: "Ap", nombre: "Área útil", unidad: "mm²/m" },
  { clave: "inercia", simbolo: "I", nombre: "Inercia", unidad: "cm⁴/m" },
  { clave: "modulo", simbolo: "W", nombre: "Módulo resistente", unidad: "cm³/m", ayuda: "El menor de los dos, el eficaz." },
  { clave: "fyp", simbolo: "fyp", nombre: "Límite elástico", unidad: "N/mm²" },
  { clave: "m", simbolo: "m", nombre: "m del rasante", unidad: "N/mm²", ayuda: "De los ensayos de la chapa. Sin m y k, el rasante queda sin comprobar.", opcional: true },
  { clave: "k", simbolo: "k", nombre: "k del rasante", unidad: "N/mm²", opcional: true },
];

export function textoChapa(c: ChapaEscrita): string {
  const base = `${c.perfil} ${textoNumero(c.espesor)}`;
  const acero = c.fyp === undefined ? "" : ` S${textoNumero(c.fyp)}`;
  if (!c.ficha) return base + acero;
  const f = c.ficha;
  const datos = CAMPOS_FICHA.flatMap(({ clave }) => (f[clave] === undefined ? [] : [`${clave}=${textoNumero(f[clave]!)}`]));
  return `${base}${acero} { ${[...datos, ...(f.deducidos ? ["deducidos"] : []), `fuente=${f.fuente}`].join("; ")} }`;
}

export function leerChapa(texto: string): ChapaEscrita | string {
  const m = /^\s*([^{}]*?)\s*(?:\{([^{}]*)\})?\s*$/.exec(texto);
  const cab = m && /^(.+?)\s+([\d.,]+)(?:\s*mm)?(?:\s+(?:S|fyp\s*=\s*)([\d.,]+)(?:GD)?)?$/i.exec(m[1]!);
  if (!m || !cab) return `«${texto.trim()}»: escriba el perfil y el espesor, como «${CHAPAS[0]!.id} 0,75»`;
  const espesor = leerNumero(cab[2]!);
  const fyp = cab[3] === undefined ? undefined : leerNumero(cab[3]);
  if (typeof espesor === "string") return espesor;
  if (typeof fyp === "string") return fyp;
  // El nombre, como en el catálogo (mt60, MT 60)
  const llano = (s: string) => s.toLowerCase().replace(/[\s-]/g, "");
  const perfil = CHAPAS.find((x) => llano(x.id) === llano(cab[1]!))?.id ?? cab[1]!.trim();
  const c: ChapaEscrita = { perfil, espesor, ...(fyp !== undefined ? { fyp } : {}) };
  if (m[2] === undefined) {
    if (!CHAPAS.some((x) => x.id === perfil)) return `«${perfil}» no está en el catálogo (${CHAPAS.map((x) => x.id).join(", ")}): elija «Otra» en Propiedades y copie su ficha`;
    if (!fichaDeChapa(c)) return `la ${perfil} no se hace de ${textoNumero(espesor)} mm: ${espesoresChapa(perfil).map(textoNumero).join("; ")}`;
    return c;
  }
  const f: Record<string, unknown> = {};
  const i = m[2].search(/fuente\s*=/i);
  f.fuente = i < 0 ? "" : m[2].slice(i).replace(/^fuente\s*=\s*/i, "").trim();
  for (const t of (i < 0 ? m[2] : m[2].slice(0, i)).split(";").map((x) => x.trim()).filter(Boolean)) {
    if (/^deducidos$/i.test(t)) {
      f.deducidos = true;
      continue;
    }
    const [k, v] = t.split("=").map((x) => x.trim());
    const campo = CAMPOS_FICHA.find((x) => x.clave.toLowerCase() === (k ?? "").toLowerCase());
    if (!campo) return `«${k}» no es un dato de la ficha: ${CAMPOS_FICHA.map((x) => x.clave).join(", ")} y fuente`;
    const n = leerNumero(v ?? "");
    if (typeof n === "string") return `${campo.nombre}: ${n}`;
    f[campo.clave] = n;
  }
  const falta = CAMPOS_FICHA.find((x) => !x.opcional && !((f[x.clave] as number) > 0));
  if (falta) return `en la ficha falta ${falta.nombre.toLowerCase()} (${falta.clave}), un número mayor que 0`;
  if ((f.m === undefined) !== (f.k === undefined)) return "en la ficha, m y k van juntos: escriba los dos o ninguno";
  return { ...c, ficha: f as unknown as FichaChapa };
}

/** La ficha de una chapa del catálogo como punto de partida de otra: sin m y k, que son de cada chapa. */
export function comoOtra(c: ChapaEscrita): ChapaEscrita {
  const { m: _m, k: _k, deducidos: _d, ...f } = fichaDeChapa(c)!;
  return { perfil: "Otra chapa", espesor: c.espesor, ficha: { ...f, fuente: "copie aquí el fabricante y la fecha de la ficha" } };
}
