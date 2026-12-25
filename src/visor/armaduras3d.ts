/**
 * El armado en 3D (`docs/fem3d/armado-3d.md`): las barras y los cercos de pilares, vigas, losas, muros y
 * cimentación, cada uno en su sitio y con su diámetro, sacados de los mismos despieces que los planos.
 * No calcula ni decide nada: lo que un despiece no tiene no se dibuja, y se dice.
 *
 * Para la GPU: un segmento por cada tramo recto, en Float32 respecto a `origen` (el del alámbrico), con su
 * diámetro, su grupo, su pieza y lo que se elige con un clic. Puro: sin IO.
 */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ObraProyecto } from "../agente/obra.ts";
import type { EntradaLeyenda } from "../agente/render/escena.ts";
import type { Consultas } from "../compilador/consultas.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { barrasCimentacion } from "./armaduras/cimentacion.ts";
import { GRUPOS_BARRAS_3D, type Barra3D } from "./armaduras/espacio.ts";
import { barrasLosas, type OpcionesLosas } from "./armaduras/losas.ts";
import { barrasMuros } from "./armaduras/muros.ts";
import { barrasPilares } from "./armaduras/pilares.ts";
import { barrasVigas, barrasVigasCimentacion } from "./armaduras/vigas.ts";

export const PIEZAS_ARMADAS = ["pilares", "vigas", "losas", "muros", "cimentacion"] as const;
export type PiezasArmadas = (typeof PIEZAS_ARMADAS)[number];

/** El color de cada grupo (los de `GRUPOS_BARRAS_3D`, en su orden) en el tema claro. */
export const COLORES_BARRAS_3D: readonly string[] = ["#15803d", "#1d4ed8", "#b91c1c", "#334155", "#0891b2", "#b45309", "#7e22ce", "#e11de4"];
const TEXTOS: readonly string[] = ["Longitudinal de pilar", "Inferior o vertical", "Superior u horizontal", "Cercos y horquillas", "Refuerzo", "Esperas", "Pieza de esquina", "No cabe en el nudo"];

export interface Armaduras3D {
  origen: [number, number, number];
  /** x, y, z de las dos puntas de cada tramo recto. */
  segmentos: Float32Array;
  /** Ø de cada uno, mm. */
  diametro: Uint8Array;
  /** Su grupo (índice en `GRUPOS_BARRAS_3D`). */
  grupo: Uint8Array;
  /** Su pieza (índice en `piezas`) y su planta (en `plantas`, las del modelo, en su orden). */
  pieza: Uint32Array;
  planta: Uint16Array;
  /** Lo que se elige con un clic en él (índice en `objetos`). */
  objeto: Uint32Array;
  /** `que`: su tipo en el sólido, para los filtros de la vista. */
  piezas: { id: string; que: Barra3D["tipo"] }[];
  plantas: string[];
  objetos: string[];
  /** Las barras y los cercos, contados. */
  barras: number;
  leyenda: EntradaLeyenda[];
  notas: string[];
}

/** Las barras de las clases de pieza que se piden (por defecto, todas). */
export function barrasArmado(q: Consultas, f: ModeloFisico, armado: ArmadoProyecto | undefined, obra: ObraProyecto | undefined, de: readonly PiezasArmadas[] = PIEZAS_ARMADAS, losas: OpcionesLosas = {}): Barra3D[] {
  const con = new Set(de);
  return [
    ...(con.has("pilares") ? barrasPilares(q, f, armado, obra) : []),
    ...(con.has("vigas") ? barrasVigas(q, f, armado, obra) : []),
    ...(con.has("losas") ? barrasLosas(f, armado, obra, losas) : []),
    ...(con.has("muros") ? barrasMuros(f, armado, obra) : []),
    ...(con.has("cimentacion") ? [...barrasCimentacion(f, armado, obra), ...barrasVigasCimentacion(f, armado, obra)] : []),
  ];
}

/**
 * `enNudos`: las de los pilares y las vigas ya colocadas en sus nudos (`barrasEnNudos`), en lugar de las del despiece.
 * `losas`: qué se ve de las losas (una cara, sin la base).
 */
export function armaduras3D(q: Consultas, f: ModeloFisico, armado: ArmadoProyecto | undefined, obra: ObraProyecto | undefined, origen: [number, number, number], de: readonly PiezasArmadas[] = PIEZAS_ARMADAS, enNudos?: readonly Barra3D[], losas: OpcionesLosas = {}): Armaduras3D {
  const barras = enNudos ? [...enNudos, ...barrasArmado(q, f, armado, obra, de.filter((x) => x !== "pilares" && x !== "vigas"), losas)] : barrasArmado(q, f, armado, obra, de, losas);
  const r = enBuferes(barras, f, origen);
  const largas = barras.filter((b) => b.noCabe);
  if (largas.length) r.notas.push(`${largas.length === 1 ? "Una barra tiene" : `${largas.length} barras tienen`} una patilla que no cabe en el canto de su viga y sale por la otra cara (${[...new Set(largas.map((b) => b.pieza))].slice(0, 6).join(", ")}${new Set(largas.map((b) => b.pieza)).size > 6 ? "…" : ""}).`);
  if (de.includes("pilares")) r.notas.push("En los nudos no se dibujan los cercos del pilar: el despiece no los tiene.");
  if (de.includes("vigas") && !enNudos) r.notas.push("Donde se cruzan dos vigas, sus barras salen a la misma altura: el proyecto no dice cuál pasa por debajo.");
  if (de.includes("losas")) {
    if (losas.base === false) r.notas.push("La armadura base no se dibuja: se pone con «Base».");
    r.notas.push("La armadura de punzonamiento va en el 3D de Punzonamiento.");
  }
  if (de.includes("cimentacion") && (Object.keys(armado?.encepados ?? {}).length || Object.keys(armado?.encepadosCorridos ?? {}).length)) r.notas.push("El armado de los encepados no se dibuja.");
  return r;
}

/** Unas barras en búferes para la GPU, con su leyenda. */
export function enBuferes(barras: readonly Barra3D[], f: ModeloFisico, origen: [number, number, number]): Armaduras3D {
  const n = barras.reduce((t, b) => t + b.p.length - (b.cerrada ? 0 : 1), 0);
  const r: Armaduras3D = {
    origen,
    segmentos: new Float32Array(6 * n),
    diametro: new Uint8Array(n),
    grupo: new Uint8Array(n),
    pieza: new Uint32Array(n),
    planta: new Uint16Array(n),
    objeto: new Uint32Array(n),
    piezas: [],
    plantas: f.plantas.map((p) => p.id),
    objetos: [],
    barras: barras.filter((b) => b.grupo !== "choque").length,
    leyenda: GRUPOS_BARRAS_3D.flatMap((g, i) => (barras.some((b) => b.grupo === g) ? [{ relleno: COLORES_BARRAS_3D[i]!, texto: TEXTOS[i]! }] : [])),
    notas: [],
  };
  const piezas = new Map<string, number>();
  const objetos = new Map<string, number>();
  const plantas = new Map(r.plantas.map((p, i) => [p, i]));
  let k = 0;
  for (const b of barras) {
    const clave = `${b.tipo}|${b.pieza}`;
    let ip = piezas.get(clave);
    if (ip === undefined) piezas.set(clave, (ip = r.piezas.push({ id: b.pieza, que: b.tipo }) - 1));
    const elige = b.elige ?? b.pieza;
    let io = objetos.get(elige);
    if (io === undefined) objetos.set(elige, (io = r.objetos.push(elige) - 1));
    const [g, h] = [GRUPOS_BARRAS_3D.indexOf(b.grupo), plantas.get(b.planta) ?? 0];
    const m = b.p.length - (b.cerrada ? 0 : 1);
    for (let i = 0; i < m; i++, k++) {
      const [u, v] = [b.p[i]!, b.p[(i + 1) % b.p.length]!];
      for (let j = 0; j < 3; j++) {
        r.segmentos[6 * k + j] = u[j]! - origen[j]!;
        r.segmentos[6 * k + 3 + j] = v[j]! - origen[j]!;
      }
      r.diametro[k] = b.d;
      r.grupo[k] = g;
      r.pieza[k] = ip;
      r.planta[k] = h;
      r.objeto[k] = io;
    }
  }
  return r;
}
