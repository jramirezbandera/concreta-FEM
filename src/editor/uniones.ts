/**
 * Las uniones de los extremos de las vigas y de las barras (la herramienta «Uniones» de Modelo): si
 * cada extremo está empotrado en lo que llega a él o articulado, leído de sus `liberaciones` y
 * cambiado con una operación del editor.
 *
 * - `empotrada`: nada liberado.
 * - `articulada`: los dos giros de flexión libres (My y Mz) y ninguna fuerza; la torsión, como esté.
 * - `otra`: cualquier otra cosa (un solo giro, una fuerza): se respeta y se cambia en la tabla.
 *
 * Poner un extremo `articulada` libera My y Mz y conserva lo demás de ese extremo; ponerlo
 * `empotrada` le quita todas sus liberaciones. Si no queda ninguna en la pieza, el campo desaparece
 * (el fichero, como si nunca se hubiera tocado).
 *
 * `marcasUniones` da dónde está cada extremo en el espacio, para dibujarlo en planta, en alzado y
 * en 3D: el punto del extremo y hacia dónde sigue la pieza (la marca se pone un poco hacia dentro,
 * para que en un nudo con varias piezas se vea de cuál es).
 *
 * Puro: sin IO.
 */
import { cotasPlantas } from "../compilador/cotas.ts";
import { desnivelesVigasFisico } from "../compilador/desniveles.ts";
import type { Barra, Liberacion, ModeloFisico, Viga } from "../compilador/fisico.ts";
import type { Operacion } from "./operaciones.ts";

export type EstadoUnion = "empotrada" | "articulada" | "otra";
export type Extremo = "inicio" | "fin";
type V3 = [number, number, number];

/** Lo que es un extremo con estas liberaciones ([N, Vy, Vz, T, My, Mz]). */
export function estadoUnion(l: Liberacion | undefined): EstadoUnion {
  if (!l || !l.some(Boolean)) return "empotrada";
  return l[4] && l[5] && !l[0] && !l[1] && !l[2] ? "articulada" : "otra";
}

export const NOMBRE_UNION: Record<EstadoUnion, string> = { empotrada: "Empotrada", articulada: "Articulada", otra: "Otra" };

/** Lo que libera un extremo, en palabras: «My y Mz», «T, My y Mz», «nada». */
export function textoLiberacion(l: Liberacion | undefined): string {
  const n = ["N", "Vy", "Vz", "T", "My", "Mz"].filter((_, i) => l?.[i]);
  if (!n.length) return "nada";
  return n.length === 1 ? n[0]! : `${n.slice(0, -1).join(", ")} y ${n[n.length - 1]}`;
}

export interface MarcaUnion {
  /** La viga o la barra. */
  id: string;
  tipo: "viga" | "barra";
  extremo: Extremo;
  estado: EstadoUnion;
  /** El extremo y el punto hacia el que sigue la pieza (el vértice siguiente), en m globales. */
  p: V3;
  hacia: V3;
  /** Las plantas en cuya planta se dibuja la pieza. */
  plantas: string[];
}

/** Los dos extremos de cada viga y de cada barra que se pueden situar, por id. */
export function marcasUniones(f: ModeloFisico): MarcaUnion[] {
  const plantas = f.plantas ?? [];
  const cotas = cotasPlantas(plantas);
  const indice = new Map(plantas.map((p, i) => [p.id, i]));
  const cota = (id: string): number | null => cotas[indice.get(id) ?? -1] ?? null;
  const r: MarcaUnion[] = [];
  const desnivel = desnivelesVigasFisico(f);
  for (const v of f.vigas ?? []) {
    const zp = cota(v.planta);
    const n = v.puntos?.length ?? 0;
    if (zp === null || n < 2) continue;
    const z = zp + (desnivel.get(v.id) ?? 0);
    const en = (i: number): V3 => [v.puntos[i]![0], v.puntos[i]![1], z];
    r.push({ id: v.id, tipo: "viga", extremo: "inicio", estado: estadoUnion(v.liberaciones?.inicio), p: en(0), hacia: en(1), plantas: [v.planta] });
    r.push({ id: v.id, tipo: "viga", extremo: "fin", estado: estadoUnion(v.liberaciones?.fin), p: en(n - 1), hacia: en(n - 2), plantas: [v.planta] });
  }
  for (const b of f.barras ?? []) {
    const [zi, zf] = [cota(b.inicio.planta), cota(b.fin.planta)];
    if (zi === null || zf === null) continue;
    const [A, B]: [V3, V3] = [[b.inicio.x, b.inicio.y, zi + (b.inicio.dz ?? 0)], [b.fin.x, b.fin.y, zf + (b.fin.dz ?? 0)]];
    const ps = b.inicio.planta === b.fin.planta ? [b.inicio.planta] : [b.inicio.planta, b.fin.planta];
    r.push({ id: b.id, tipo: "barra", extremo: "inicio", estado: estadoUnion(b.liberaciones?.inicio), p: A, hacia: B, plantas: ps });
    r.push({ id: b.id, tipo: "barra", extremo: "fin", estado: estadoUnion(b.liberaciones?.fin), p: B, hacia: A, plantas: ps });
  }
  return r;
}

/** Las vigas y las barras de entre unos ids, con el estado de sus dos extremos. */
export function unionesDe(f: ModeloFisico, ids: readonly string[]): { id: string; tipo: "viga" | "barra"; inicio: EstadoUnion; fin: EstadoUnion; liberaciones: Viga["liberaciones"] }[] {
  const quiere = new Set(ids);
  const r: ReturnType<typeof unionesDe> = [];
  for (const v of f.vigas ?? []) if (quiere.has(v.id)) r.push({ id: v.id, tipo: "viga", inicio: estadoUnion(v.liberaciones?.inicio), fin: estadoUnion(v.liberaciones?.fin), liberaciones: v.liberaciones });
  for (const b of f.barras ?? []) if (quiere.has(b.id)) r.push({ id: b.id, tipo: "barra", inicio: estadoUnion(b.liberaciones?.inicio), fin: estadoUnion(b.liberaciones?.fin), liberaciones: b.liberaciones });
  return r;
}

export type CambioUnion = { id: string } & Partial<Record<Extremo, "empotrada" | "articulada">>;

const nueva = (antes: Liberacion | undefined, a: "empotrada" | "articulada" | undefined): Liberacion | undefined => {
  if (a === undefined) return antes && antes.some(Boolean) ? antes : undefined;
  if (a === "empotrada") return undefined;
  const l = [...(antes ?? [false, false, false, false, false, false])] as unknown as boolean[];
  l[4] = l[5] = true;
  return l as unknown as Liberacion;
};

/**
 * La operación que deja esos extremos como se pide (un lote, un paso de deshacer), o null si no
 * cambia nada. Los ids que no son de una viga ni de una barra se saltan.
 */
export function ponerUniones(f: ModeloFisico, cambios: readonly CambioUnion[]): Operacion | null {
  const ops: Operacion[] = [];
  const de = new Map(cambios.map((c) => [c.id, c]));
  const una = (coleccion: "vigas" | "barras", o: Viga | Barra) => {
    const c = de.get(o.id);
    if (!c) return;
    const [i, j] = [nueva(o.liberaciones?.inicio, c.inicio), nueva(o.liberaciones?.fin, c.fin)];
    const igual = (a: Liberacion | undefined, b: Liberacion | undefined) => (a ?? []).map(Boolean).join() === (b ?? []).map(Boolean).join() && !!a?.some(Boolean) === !!b?.some(Boolean);
    if (igual(i, o.liberaciones?.inicio) && igual(j, o.liberaciones?.fin)) return;
    const { liberaciones: _, ...resto } = o;
    const lib = i || j ? { ...(i ? { inicio: i } : {}), ...(j ? { fin: j } : {}) } : undefined;
    ops.push({ op: "cambiar", coleccion, id: o.id, objeto: { ...resto, ...(lib ? { liberaciones: lib } : {}) } as never });
  };
  for (const v of f.vigas ?? []) una("vigas", v);
  for (const b of f.barras ?? []) una("barras", b);
  return ops.length ? (ops.length === 1 ? ops[0]! : { op: "lote", operaciones: ops }) : null;
}

/** El cambio de un clic en un extremo: de empotrada a articulada, y de cualquier otra cosa a empotrada. */
export const alternarUnion = (m: Pick<MarcaUnion, "id" | "extremo" | "estado">): CambioUnion => ({ id: m.id, [m.extremo]: m.estado === "empotrada" ? "articulada" : "empotrada" });
