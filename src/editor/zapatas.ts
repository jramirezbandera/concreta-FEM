/**
 * Fase CO5 en el editor: las zapatas aisladas de los pilares en Modelo.
 *
 * La zapata no está en el modelo (CO-j): el cálculo sigue con la base del pilar empotrada y la zapata
 * es un dato de `armado.zapatas`, por pilar, fuera de la huella. Aquí está lo que el editor necesita
 * para ponerla, cambiarla y dibujarla sin las comprobaciones:
 *
 * - su id de selección, `<pilar>/Z` (no está en ninguna tabla, como los ábacos);
 * - qué pilares la pueden llevar sin compilar: los que llegan a la cimentación (`base` distinta de
 *   «ninguno» y que no arrancan en una losa de cimentación sin `base` escrita, LC-c), lo mismo que
 *   `pilaresConZapata` de las comprobaciones con los objetos con reacción;
 * - su geometría desde el modelo: el eje del tramo más bajo (el nudo de su reacción, con el punto
 *   fijo), el giro del pilar y sus lados, y el contorno de `contornoZapata` (el de las comprobaciones);
 *   sin medidas, uno provisional, para verla en el dibujo;
 * - los linderos de un clic: la cara del pilar más cercana al clic (medianera) o las dos (esquina);
 * - las operaciones: un `armado` con las zapatas cambiadas, en un paso de deshacer.
 *
 * Puro: sin IO.
 */
import { marcarMedidas } from "../comprobaciones/fijas.ts";
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import { losaCimentacionPilar } from "../compilador/cimentacion.ts";
import type { ModeloFisico, Pilar, Seccion, Vec2 } from "../compilador/fisico.ts";
import { ejeSeccion } from "../compilador/puntoFijo.ts";
import { ladosPilarZapata } from "../comprobaciones/demandas/zapatas.ts";
import { contornoZapata, erroresZapata, textoZapata, tipoZapata, type Lindero, type Zapata } from "../comprobaciones/armado.ts";
import type { Operacion } from "./operaciones.ts";

export { contornoZapata, textoZapata, tipoZapata };
export type { Lindero, Zapata };

/** El sufijo del id de selección de una zapata. */
const SUFIJO = "/Z";

/** El id de selección de la zapata de un pilar. */
export const idZapata = (pilar: string): string => `${pilar}${SUFIJO}`;

/** El pilar de un id de selección de zapata («P1/Z»), o null si no lo es. */
export const pilarDeZapata = (id: string): string | null => (id.endsWith(SUFIJO) ? id.slice(0, -SUFIJO.length) : null);

/** El pilar de un id de selección de zapata (si el pilar existe y lleva zapata en el proyecto), o null. */
export function leerIdZapata(m: ModeloFisico, armado: ArmadoProyecto | undefined, id: string): string | null {
  if (!id.endsWith(SUFIJO)) return null;
  const p = id.slice(0, -SUFIJO.length);
  return armado?.zapatas?.[p] && (m.pilares ?? []).some((x) => x.id === p) ? p : null;
}

/** El nombre de una zapata en un texto: «la zapata de P3». */
export const nombreZapata = (pilar: string): string => `la zapata de ${pilar}`;

/** La tolerancia con la que un pilar arranca en una losa de cimentación (ε_snap por defecto del compilador). */
const EPS = 0.05;

/** ¿Llega el pilar a la cimentación? (lo que lleva zapata, sin compilar) */
export function pilarCimentado(m: ModeloFisico, p: Pilar, eps = EPS): boolean {
  if (typeof p.desde !== "string") return false;
  if (p.base === "ninguno") return false;
  return !(p.base === undefined && losaCimentacionPilar(m, p, eps));
}

/** Por qué un pilar no lleva zapata (null si la lleva). */
export function motivoSinZapata(m: ModeloFisico, p: Pilar, eps = EPS): string | null {
  if (p.base === "ninguno") return `${p.id} nace sobre otra pieza (su base es «ninguno»): no llega a la cimentación.`;
  if (p.base === undefined && losaCimentacionPilar(m, p, eps)) return `${p.id} arranca en una losa de cimentación: se apoya en ella.`;
  return null;
}

/** La geometría de la zapata de un pilar: el eje y los lados de su tramo más bajo, en sus ejes. */
export interface GeometriaZapata {
  pilar: string;
  /** La planta de la base del pilar (la cara superior de la zapata). */
  planta: string;
  /** El eje del tramo más bajo (con el punto fijo), m. */
  punto: Vec2;
  /** Grados desde +X: x según el canto h del pilar, y a 90°. */
  giro: number;
  /** Los lados del pilar según x e y (circular: su diámetro), m. */
  cx: number;
  cy: number;
  circular: boolean;
}

/** La sección del tramo más bajo de un pilar. */
function seccionBase(m: ModeloFisico, p: Pilar): Seccion | undefined {
  const k = m.plantas.findIndex((x) => x.id === p.desde);
  const encima = k > 0 ? m.plantas[k - 1]!.id : undefined;
  const sid = p.tramos?.find((t) => t.planta === encima)?.seccion ?? p.seccion;
  return m.secciones.find((s) => s.id === sid);
}

/** La geometría de la zapata de un pilar (null si no existe, no tiene base o su sección no es rectangular ni circular). */
export function geometriaZapata(m: ModeloFisico, pilar: string): GeometriaZapata | null {
  const p = (m.pilares ?? []).find((x) => x.id === pilar);
  if (!p || typeof p.desde !== "string") return null;
  const s = seccionBase(m, p);
  if (!s) return null;
  const lados = ladosPilarZapata(s);
  if (!lados) return null;
  return { pilar, planta: p.desde, punto: ejeSeccion(p, s), giro: p.giro ?? 0, ...lados };
}

/** El lado que se dibuja de una zapata sin medidas: el del pilar con 0,4 m por cada lado, 1,2 m como poco. */
const provisional = (lado: number) => Math.max(1.2, lado + 0.8);

/** ¿Tiene la zapata sus tres medidas? */
export const conMedidas = (z: Zapata): z is Zapata & { B: number; L: number; h: number } => z.B !== undefined && z.L !== undefined && z.h !== undefined;

/** El contorno de la zapata en planta: el suyo o, sin medidas, uno provisional (`provisional: true`). */
export function contornoDibujo(g: GeometriaZapata, z: Zapata): { contorno: Vec2[]; provisional: boolean } {
  if (conMedidas(z)) return { contorno: contornoZapata(g, z), provisional: false };
  const [cx, cy] = g.circular ? [g.cx, g.cx] : [g.cx, g.cy];
  return { contorno: contornoZapata(g, { ...z, B: provisional(cx), L: provisional(cy) }), provisional: true };
}

/** El punto q en los ejes de la zapata (x según el canto del pilar, y a 90°), desde el eje. */
function local(g: GeometriaZapata, q: Vec2): Vec2 {
  const t = (g.giro * Math.PI) / 180;
  const [c, s] = [Math.cos(t), Math.sin(t)];
  const [dx, dy] = [q[0] - g.punto[0], q[1] - g.punto[1]];
  return [c * dx + s * dy, -s * dx + c * dy];
}

export type TipoZapata = "centrada" | "medianera" | "esquina";

/**
 * Los linderos que da un clic en q: ninguno en una centrada; en una medianera, la cara del pilar
 * más cercana al clic (relativa a su lado); en una de esquina, las dos del cuadrante del clic.
 */
export function linderosDeClic(g: GeometriaZapata, q: Vec2, tipo: TipoZapata): Lindero[] {
  if (tipo === "centrada") return [];
  const [u, v] = local(g, q);
  const [cx, cy] = g.circular ? [g.cx, g.cx] : [g.cx, g.cy];
  const lx: Lindero = u >= 0 ? "+x" : "-x";
  const ly: Lindero = v >= 0 ? "+y" : "-y";
  if (tipo === "esquina") return [lx, ly];
  return Math.abs(u) / cx >= Math.abs(v) / cy ? [lx] : [ly];
}

/** La dirección global (m) hacia la que mira un lindero, para nombrarlo («derecha», «arriba»…). */
export function direccionLindero(g: Pick<GeometriaZapata, "giro">, l: Lindero): Vec2 {
  const t = ((g.giro + (l[1] === "y" ? 90 : 0)) * Math.PI) / 180;
  const s = l[0] === "+" ? 1 : -1;
  return [s * Math.cos(t), s * Math.sin(t)];
}

/** El nombre de un lindero según hacia dónde mira en la planta: «derecha» (+X), «arriba» (+Y)… */
export function nombreLindero(g: Pick<GeometriaZapata, "giro">, l: Lindero): string {
  const [x, y] = direccionLindero(g, l);
  const a = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  const n = ["derecha", "arriba a la derecha", "arriba", "arriba a la izquierda", "izquierda", "abajo a la izquierda", "abajo", "abajo a la derecha"];
  return n[Math.round(a / 45) % 8]!;
}

/** Los pilares a los que puede ir una viga centradora de la zapata de `pilar`: los demás de su planta con zapata posible, del más cercano al más lejano. */
export function candidatosCentradora(m: ModeloFisico, pilar: string): { id: string; distancia: number }[] {
  const g = geometriaZapata(m, pilar);
  if (!g) return [];
  const r: { id: string; distancia: number }[] = [];
  for (const p of m.pilares ?? []) {
    if (p.id === pilar || p.desde !== g.planta || !pilarCimentado(m, p)) continue;
    const o = geometriaZapata(m, p.id);
    if (o) r.push({ id: p.id, distancia: Math.hypot(o.punto[0] - g.punto[0], o.punto[1] - g.punto[1]) });
  }
  return r.sort((a, b) => a.distancia - b.distancia || (a.id < b.id ? -1 : 1));
}

/** El bloque `armado` con las zapatas cambiadas (null quita la del pilar): la operación del editor. */
export function operacionZapatas(armado: ArmadoProyecto | undefined, cambios: Readonly<Record<string, Zapata | null>>): Operacion {
  const zapatas: Record<string, Zapata> = { ...(armado?.zapatas ?? {}) };
  for (const [p, z] of Object.entries(cambios)) {
    if (z) zapatas[p] = z;
    else delete zapatas[p];
  }
  const { zapatas: _z, ...resto } = armado ?? {};
  const nuevo: ArmadoProyecto = { ...resto, ...(Object.keys(zapatas).length ? { zapatas } : {}) };
  return { op: "armado", armado: Object.keys(nuevo).length ? nuevo : null };
}

/** Lo que se pone con la herramienta: el tipo y, si se dan, las tres medidas. */
export interface PlantillaZapata {
  tipo?: TipoZapata;
  /** Con las medidas dadas (si no, las propone Comprobación). */
  medidas?: { B: number; L: number; h: number };
}

/** La zapata de un pilar con la plantilla, con los linderos del clic. */
export function zapataNueva(g: GeometriaZapata, t: PlantillaZapata, q: Vec2 | null): Zapata {
  const linderos = q ? linderosDeClic(g, q, t.tipo ?? "centrada") : [];
  return { ...(t.medidas ? { B: t.medidas.B, L: t.medidas.L, h: t.medidas.h, fijas: ["B", "L", "h"] } : {}), ...(linderos.length ? { linderos } : {}) };
}

/**
 * Cambia una zapata con lo de un formulario (lo que no vale, en palabras). Las centradoras que sobran
 * al quitar un lindero se quitan; lo demás, como se da. Las medidas que se cambian son del usuario:
 * «Proponer» las respeta.
 */
export function zapataCambiada(z: Zapata, cambio: Partial<Zapata>): { ok: true; zapata: Zapata } | { ok: false; mensaje: string } {
  const n: Zapata = { ...z, ...cambio };
  for (const k of Object.keys(n) as (keyof Zapata)[]) if (n[k] === undefined) delete n[k];
  if (n.linderos && !n.linderos.length) delete n.linderos;
  const max = n.linderos?.length ?? 0;
  if (n.centradoras) {
    n.centradoras = n.centradoras.slice(0, max);
    if (!n.centradoras.length) delete n.centradoras;
  }
  const e = erroresZapata(n);
  return e.length ? { ok: false, mensaje: `${e[0]![0]!.toUpperCase()}${e[0]!.slice(1)}.` } : { ok: true, zapata: marcarMedidas(z, n, ["B", "L", "h"]) };
}

/** Lo que se lee de una zapata en una línea: «medianera · 1,80 × 1,80 × 0,50» o «centrada · sin medidas». */
export function resumenZapata(z: Zapata): string {
  const t = textoZapata(z);
  return `${tipoZapata(z)}${conMedidas(z) ? ` · ${t}` : " · sin medidas (las propone Comprobación)"}`;
}

/** Un valor común a varias zapatas, o `VARIOS` si no lo es. */
export const VARIOS = Symbol("varios");
export type Comun<T> = T | typeof VARIOS;

/** Lo que tienen en común varias zapatas (2026-12-05: elegir varias en Modelo y cambiar lo común). */
export interface ComunZapatas {
  tipo: Comun<TipoZapata>;
  /** Los linderos, si todas los tienen iguales (vacío en las centradas). */
  linderos: Comun<readonly Lindero[]>;
  B: Comun<number | undefined>;
  L: Comun<number | undefined>;
  h: Comun<number | undefined>;
  material: Comun<string | undefined>;
  tierras: Comun<number | undefined>;
}

export function comunZapatas(zs: readonly Zapata[]): ComunZapatas {
  const comun = <T>(f: (z: Zapata) => T, igual: (a: T, b: T) => boolean = (a, b) => a === b): Comun<T> => {
    const v = f(zs[0]!);
    return zs.every((z) => igual(f(z), v)) ? v : VARIOS;
  };
  return {
    tipo: comun(tipoZapata),
    linderos: comun((z) => [...(z.linderos ?? [])].sort(), (a, b) => a.length === b.length && a.every((x, i) => x === b[i])),
    B: comun((z) => z.B),
    L: comun((z) => z.L),
    h: comun((z) => z.h),
    material: comun((z) => z.material),
    tierras: comun((z) => z.tierras),
  };
}

/**
 * El mismo cambio en varias zapatas: cada una con `zapataCambiada`, o el primer error con su pilar.
 * `cambio` puede ser una función de cada zapata (cambiar el tipo conserva el lindero que ya tenía).
 */
export function zapatasCambiadas(zs: Readonly<Record<string, Zapata>>, cambio: Partial<Zapata> | ((z: Zapata) => Partial<Zapata>)): { ok: true; zapatas: Record<string, Zapata> } | { ok: false; mensaje: string } {
  const r: Record<string, Zapata> = {};
  for (const [p, z] of Object.entries(zs)) {
    const n = zapataCambiada(z, typeof cambio === "function" ? cambio(z) : cambio);
    if (!n.ok) return { ok: false, mensaje: Object.keys(zs).length > 1 ? `${p}: ${n.mensaje}` : n.mensaje };
    r[p] = n.zapata;
  }
  return { ok: true, zapatas: r };
}

/** Los linderos de una zapata al pasarla a `t`, conservando lo que ya tenía. */
export function linderosDeTipo(z: Zapata, t: TipoZapata): Lindero[] {
  const ls = z.linderos ?? [];
  if (t === "centrada") return [];
  if (t === "medianera") return [ls[0] ?? "+x"];
  if (ls.length === 2) return [...ls];
  const x: Lindero = ls.find((l) => l[1] === "x") ?? "+x";
  const y: Lindero = ls.find((l) => l[1] === "y") ?? "+y";
  return [x, y];
}
