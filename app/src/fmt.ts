/**
 * Números en pantalla: coma decimal, signo menos tipográfico y espacio fino de miles, como en los
 * prototipos. Lo que se formatea es siempre el valor de una consulta (criterio 1 de V1); el test de
 * DOM compara el texto con este formato del valor.
 */
import { fmt } from "../../src/visor/textos.ts";

export { CODIGO_INTERNO, fmt, soloCodigos, textoApp } from "../../src/visor/textos.ts";

/** Fracción «1/n» de un cociente pequeño (desplomes, flechas relativas). */
export function fraccion(x: number | null | undefined): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return "—";
  if (x <= 0) return "0";
  return `1/${fmt(Math.round(1 / x), 0)}`;
}

/** m → mm. */
export const mm = (m: number | null | undefined, dec = 2): string => (m === null || m === undefined ? "—" : fmt(m * 1000, dec));

/** Cota con signo: +18,00. */
export const cota = (v: number | null | undefined): string => (v === null || v === undefined ? "—" : `${v > 0 ? "+" : ""}${fmt(v, 2)}`);

const dos = (n: number) => String(n).padStart(2, "0");

/** Fecha de un proyecto o una versión del navegador (AL): «hoy 18:25», «ayer 9:05» o «22/10/2026 18:25». */
export function fechaCorta(ms: number, ahora = Date.now()): string {
  const d = new Date(ms);
  const hora = `${d.getHours()}:${dos(d.getMinutes())}`;
  const dia = (x: Date) => `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`;
  const hoy = new Date(ahora);
  if (dia(d) === dia(hoy)) return `hoy ${hora}`;
  if (dia(d) === dia(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 1))) return `ayer ${hora}`;
  return `${dos(d.getDate())}/${dos(d.getMonth() + 1)}/${d.getFullYear()} ${hora}`;
}

/** Tamaño de un texto (caracteres ≈ bytes): «12 kB», «1,4 MB». */
export const tamano = (n: number): string => (n < 1e6 ? `${fmt(Math.max(1, Math.round(n / 1e3)), 0)} kB` : `${fmt(n / 1e6, 1)} MB`);

/** «1 fila», «3 filas»: el número con la palabra que concuerda (C-31); sin `varios`, el singular con «s». */
export const plural = (n: number, uno: string, varios = `${uno}s`): string => `${n} ${n === 1 ? uno : varios}`;

/**
 * UI2-11: una etiqueta que es un símbolo o una sigla («x», «q», «z0», «pp», «id», «fck MPa») no
 * lleva la mayúscula inicial que el CSS pone a las demás («Giro», «Punto fijo»).
 */
export function esSimbolo(etiqueta: string): boolean {
  const p = etiqueta.trim().split(/\s/)[0] ?? "";
  return p.length <= 2 || /\d/.test(p) || /^(fck|fyk|fyd|fcd)$/i.test(p);
}

/** Un texto con números en punto decimal (las combinaciones, «0.8·G + 1.5·Q»), con coma (UI-44). */
export const coma = (t: string): string => t.replace(/(\d)\.(\d)/g, "$1,$2");

/** R-32: lo que es la acción de un caso, en palabras (la de su código, «S», no le dice nada a quien lee). */
export const NOMBRE_ACCION: Readonly<Record<string, string>> = { G: "permanente", Q: "uso", S: "nieve", W: "viento", T: "temperatura", E: "sismo", A: "accidental", N: "nocional" };

/**
 * R-32: un caso en una lista: su id y su nombre o, sin nombre, lo que es su acción («Q · uso»), sin
 * repetir el código («G · G · peso propio»); con `pp`, «con peso propio» si lo lleva.
 */
export function textoCaso(c: { id: string; nombre?: string; accion?: string; pesoPropio?: boolean }, pp = true): string {
  const que = c.nombre ?? (c.accion ? NOMBRE_ACCION[c.accion] : undefined);
  return `${c.id}${que && que !== c.id ? ` · ${que}` : ""}${pp && c.pesoPropio ? " · con peso propio" : ""}`;
}
