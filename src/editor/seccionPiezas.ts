/**
 * Cambiar la sección de unas piezas de Comprobación (acero y madera): qué piezas llevan una sección y
 * cómo quedan con otra. Lo usan el worker, para comprobarlas con los esfuerzos del cálculo sin tocar el
 * proyecto (`visor/probarSeccion.ts`), y la app, para escribirlo (`docs/fem3d/comprobaciones.md` §8.59).
 */
import type { ModeloFisico, Pilar } from "../compilador/fisico.ts";
import { crearSeccion, materialPorId, type Creacion, type DatosSeccion } from "./gestores.ts";
import type { Operacion } from "./operaciones.ts";
import type { Objeto } from "./referencias.ts";

/** Una pieza de una pestaña de Comprobación: un tramo de pilar (por la planta de su cabeza), una viga, una barra o las viguetas de un forjado. */
export interface PiezaSeccion {
  pieza: string;
  /** La planta de la cabeza del tramo, en un pilar. */
  planta?: string;
}

/** La sección de un tramo de pilar, por la planta de su cabeza. */
export const seccionPilarEn = (p: Pilar, planta: string): string => p.tramos?.find((t) => t.planta === planta)?.seccion ?? p.seccion;

const COLECCIONES = ["vigas", "barras", "panos"] as const;

/** Las plantas de la cabeza de cada tramo de un pilar, de arriba abajo. */
function tramosDePilar(m: ModeloFisico, p: Pilar): string[] {
  const i = m.plantas.findIndex((x) => x.id === p.hasta);
  const j = m.plantas.findIndex((x) => x.id === p.desde);
  return i < 0 || j < 0 ? [] : m.plantas.slice(i, j).map((x) => x.id);
}

/** La sección que lleva una pieza en el modelo. */
export function seccionDePieza(m: ModeloFisico, p: PiezaSeccion): string | undefined {
  const pilar = m.pilares?.find((x) => x.id === p.pieza);
  if (pilar) return p.planta === undefined ? pilar.seccion : seccionPilarEn(pilar, p.planta);
  for (const c of COLECCIONES) {
    const x = (m[c] as readonly { id: string; seccion: string }[] | undefined)?.find((y) => y.id === p.pieza);
    if (x) return x.seccion;
  }
  return undefined;
}

/** Las piezas de la misma pestaña con la misma sección que ésta: los tramos de pilar, o las vigas, las barras y las viguetas. */
export function piezasConSuSeccion(m: ModeloFisico, p: PiezaSeccion): PiezaSeccion[] {
  const id = seccionDePieza(m, p);
  if (m.pilares?.some((x) => x.id === p.pieza)) return m.pilares.flatMap((x) => tramosDePilar(m, x).filter((k) => seccionPilarEn(x, k) === id).map((planta) => ({ pieza: x.id, planta })));
  return COLECCIONES.flatMap((c) => ((m[c] as readonly { id: string; seccion: string }[] | undefined) ?? []).filter((x) => x.seccion === id).map((x) => ({ pieza: x.id })));
}

/** Un pilar con otra sección en algunos de sus tramos: la del pilar, la que más tramos lleven, y las demás, en `tramos`. */
function pilarCon(m: ModeloFisico, p: Pilar, plantas: ReadonlySet<string>, seccion: string): Pilar {
  const todas = tramosDePilar(m, p);
  const de = (k: string) => (plantas.has(k) ? seccion : seccionPilarEn(p, k));
  const base = todas.length > 0 && todas.every((k) => de(k) === seccion) ? seccion : p.seccion;
  const tramos = todas.filter((k) => de(k) !== base).map((planta) => ({ ...p.tramos?.find((t) => t.planta === planta), planta, seccion: de(planta) }));
  const { tramos: _t, ...resto } = p;
  return { ...resto, seccion: base, ...(tramos.length ? { tramos } : {}) };
}

/** Las piezas con su sección nueva, por colección: los objetos que cambian. */
export function objetosConSeccion(m: ModeloFisico, piezas: readonly PiezaSeccion[], seccion: string): { coleccion: "pilares" | (typeof COLECCIONES)[number]; id: string; objeto: Objeto }[] {
  const plantas = new Map<string, Set<string>>();
  for (const p of piezas) plantas.set(p.pieza, (plantas.get(p.pieza) ?? new Set()).add(p.planta ?? ""));
  return [
    ...(m.pilares ?? []).filter((x) => plantas.has(x.id)).map((x) => ({ coleccion: "pilares" as const, id: x.id, objeto: pilarCon(m, x, plantas.get(x.id)!, seccion) as unknown as Objeto })),
    ...COLECCIONES.flatMap((c) => ((m[c] as readonly { id: string }[] | undefined) ?? []).filter((x) => plantas.has(x.id)).map((x) => ({ coleccion: c, id: x.id, objeto: { ...x, seccion } as unknown as Objeto }))),
  ];
}

/** El modelo con esa sección en esas piezas (sin escribirlo) y el id con el que queda; o por qué no se puede. */
export function modeloConSeccion(m: ModeloFisico, piezas: readonly PiezaSeccion[], d: DatosSeccion): { ok: true; modelo: ModeloFisico; id: string } | { ok: false; mensaje: string } {
  const c = crearSeccion(m, d);
  if (!c.ok) return c;
  const objetos = new Map(objetosConSeccion(m, piezas, c.id).map((x) => [x.id, x.objeto]));
  const con = <T extends { id: string }>(xs: readonly T[] | undefined): T[] | undefined => xs?.map((x) => (objetos.get(x.id) as unknown as T | undefined) ?? x);
  // Un material típico que aún no está en el proyecto (S355, C24…): se añade con la sección
  const nuevo = m.materiales.some((x) => x.id === d.material) ? undefined : materialPorId(m, d.material)?.material;
  const modelo: ModeloFisico = { ...m, ...(nuevo ? { materiales: [...m.materiales, nuevo] } : {}), secciones: c.reutilizada ? m.secciones : [...m.secciones, { id: c.id, ...d } as ModeloFisico["secciones"][number]] };
  for (const k of ["pilares", ...COLECCIONES] as const) if (m[k]) (modelo as unknown as Record<string, unknown>)[k] = con(m[k] as readonly { id: string }[]);
  return { ok: true, modelo, id: c.id };
}

/** Las operaciones que ponen esa sección en esas piezas (la crean si no está en el proyecto). */
export function ponerSeccion(m: ModeloFisico, piezas: readonly PiezaSeccion[], d: DatosSeccion): Creacion {
  const c = crearSeccion(m, d);
  if (!c.ok) return c;
  return { ...c, operaciones: [...c.operaciones, ...objetosConSeccion(m, piezas, c.id).map((x): Operacion => ({ op: "cambiar", coleccion: x.coleccion, id: x.id, objeto: x.objeto }))] };
}
