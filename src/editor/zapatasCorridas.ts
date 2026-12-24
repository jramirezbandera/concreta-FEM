/**
 * Fase MU5 en el editor: las zapatas corridas de los muros.
 *
 * Como la zapata aislada (`zapatas.ts`), no está en el modelo (MU-h): el cálculo sigue con la base del
 * muro empotrada y la zapata es un dato de `armado.zapatasCorridas`, por muro, fuera de la huella. Aquí
 * está lo que el editor necesita sin las comprobaciones:
 *
 * - su id de selección, `<muro>/ZK`;
 * - qué muros la pueden llevar sin compilar: los que llegan a la cimentación (`base` distinta de
 *   «ninguno» y que no arrancan en una losa de cimentación sin `base` escrita, LC-c);
 * - su contorno en planta desde el modelo dibujado, de una pieza y unida en los quiebros del muro (o la
 *   zapata común), con las reglas de las comprobaciones (`seccionCorrida`, `geometriaComun`): sin
 *   medidas, uno provisional;
 * - las operaciones: un `armado` con las zapatas corridas cambiadas, en un paso de deshacer.
 *
 * Puro: sin IO.
 */
import { marcarMedidas } from "../comprobaciones/fijas.ts";
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import { losaCimentacionMuro } from "../compilador/cimentacion.ts";
import type { ModeloFisico, Muro, Vec2 } from "../compilador/fisico.ts";
import { erroresZapataCorrida, textoZapataCorrida, vuelosDeTramo, type ZapataCorrida } from "../comprobaciones/armadoCorridas.ts";
import type { CaraMuro } from "../comprobaciones/armadoMuros.ts";
import { salidaCentradora } from "../comprobaciones/corridasEnCalculo.ts";
import { cortesMuros, type MuroCorrida } from "../comprobaciones/juntasMuros.ts";
import { plantaCorrida, type CortesCorrida, type PlantaCorrida } from "../comprobaciones/plantaCorrida.ts";
import type { Operacion } from "./operaciones.ts";

export { plantaCorrida, textoZapataCorrida };
export type { PlantaCorrida, ZapataCorrida };

/** El sufijo del id de selección de una zapata corrida. */
const SUFIJO = "/ZK";

/** El id de selección de la zapata corrida de un muro. */
export const idZapataCorrida = (muro: string): string => `${muro}${SUFIJO}`;

/** El muro de un id de selección de zapata corrida (si el muro existe y la lleva en el proyecto), o null. */
export function leerIdZapataCorrida(m: ModeloFisico, armado: ArmadoProyecto | undefined, id: string): string | null {
  if (!id.endsWith(SUFIJO)) return null;
  const w = id.slice(0, -SUFIJO.length);
  return armado?.zapatasCorridas?.[w] && (m.muros ?? []).some((x) => x.id === w) ? w : null;
}

/** El nombre de una zapata corrida en un texto: «la zapata corrida de M1». */
export const nombreZapataCorrida = (muro: string): string => `la zapata corrida de ${muro}`;

/** La tolerancia con la que un muro arranca en una losa de cimentación (ε_snap por defecto del compilador). */
const EPS = 0.05;

/** ¿Llega el muro a la cimentación? (lo que lleva zapata corrida, sin compilar) */
export function muroCimentado(m: ModeloFisico, w: Muro, eps = EPS): boolean {
  if (w.base === "ninguno") return false;
  return !(w.base === undefined && losaCimentacionMuro(m, w, eps));
}

/** Por qué un muro no lleva zapata corrida (null si la lleva). */
export function motivoSinCorrida(m: ModeloFisico, w: Muro, eps = EPS): string | null {
  if (w.base === "ninguno") return `${w.id} nace sobre otra pieza (su base es «ninguno»): no llega a la cimentación.`;
  if (w.base === undefined && losaCimentacionMuro(m, w, eps)) return `${w.id} arranca en una losa de cimentación: se apoya en ella.`;
  return null;
}

/**
 * Los pilares a los que puede ir una viga centradora de la zapata corrida de un muro, del más cercano al más
 * lejano: los que llegan a la cimentación en su planta, frente a alguno de sus tramos, por el lado al que
 * vuela la zapata (con lindero, el contrario) y a más de 1 m del eje.
 */
export function pilaresParaCentradora(m: ModeloFisico, w: Muro, z: Pick<ZapataCorrida, "lindero">): { id: string; luz: number }[] {
  return (m.pilares ?? [])
    .flatMap((p) => {
      if (p.desde !== w.desde || p.base === "ninguno") return [];
      const s = salidaCentradora(w, [p.x, p.y]);
      if (!s || s.luz < 1 || (z.lindero && s.lado !== (z.lindero === "izquierda" ? 1 : -1))) return [];
      return [{ id: p.id, luz: s.luz }];
    })
    .sort((a, b) => a.luz - b.luz || a.id.localeCompare(b.id, "es", { numeric: true }));
}

/** Los vuelos y el canto de una zapata corrida sin medidas, para verla en el dibujo (m). */
export const VUELO_PROVISIONAL = 0.3;
export const CANTO_PROVISIONAL = 0.5;

/** Un tramo del eje del muro: su primer punto, su dirección y su largo. */
interface TramoEje {
  A: Vec2;
  u: Vec2;
  largo: number;
}

function tramosEje(w: Pick<Muro, "puntos">): TramoEje[] {
  const r: TramoEje[] = [];
  for (let i = 0; i + 1 < w.puntos.length; i++) {
    const [A, B] = [w.puntos[i]!, w.puntos[i + 1]!];
    const largo = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (largo > 0) r.push({ A, u: [(B[0] - A[0]) / largo, (B[1] - A[1]) / largo], largo });
  }
  return r;
}

/** El contorno de una zapata corrida en planta, de una pieza (`plantaCorrida`), o el de la zapata común (m). */
export interface ContornoCorrida extends PlantaCorrida {
  /** Es la zapata común a todo el muro (`anillos` y `trozos`, su rectángulo). */
  comun: boolean;
  /** Sin vuelos, canto o parrilla: lo dibujado es provisional. */
  provisional: boolean;
}

/**
 * El contorno de la zapata corrida del muro `w`: cada tramo con su ancho, a la izquierda y a la derecha
 * del eje (el lado izquierdo, según el sentido de sus puntos; el del lindero, sin vuelo), unidos en los
 * quiebros (`plantaCorrida`); con `comun`, el rectángulo envolvente de los muros en los ejes de su primer
 * tramo más el vuelo (`geometriaComun`).
 */
export function contornoCorrida(w: Muro, z: ZapataCorrida, cortes: CortesCorrida = {}): ContornoCorrida {
  const tramos = tramosEje(w);
  const t = w.espesor;
  const provisional = z.h === undefined || !z.inferior;
  // La derecha del eje: n = (u_y, −u_x), como en las comprobaciones
  const P = (x: TramoEje, a: number, y: number): Vec2 => [x.A[0] + a * x.u[0] + y * x.u[1], x.A[1] + a * x.u[1] - y * x.u[0]];
  if (z.comun && tramos.length >= 3) {
    const t0 = tramos[0]!;
    let [a0, a1, b0, b1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const x of tramos)
      for (const Q of [x.A, [x.A[0] + x.u[0] * x.largo, x.A[1] + x.u[1] * x.largo] as Vec2]) {
        const [dx, dy] = [Q[0] - t0.A[0], Q[1] - t0.A[1]];
        const [a, b] = [dx * t0.u[0] + dy * t0.u[1], dx * t0.u[1] - dy * t0.u[0]];
        [a0, a1, b0, b1] = [Math.min(a0, a), Math.max(a1, a), Math.min(b0, b), Math.max(b1, b)];
      }
    const v = z.comun.vuelo ?? VUELO_PROVISIONAL;
    if (a1 - a0 > t && b1 - b0 > t) {
      const [Lu, Ln] = [a1 - a0 + t + 2 * v, b1 - b0 + t + 2 * v];
      const [ca, cb] = [(a0 + a1) / 2, (b0 + b1) / 2];
      const r = [P(t0, ca - Lu / 2, cb - Ln / 2), P(t0, ca + Lu / 2, cb - Ln / 2), P(t0, ca + Lu / 2, cb + Ln / 2), P(t0, ca - Lu / 2, cb + Ln / 2)];
      return { anillos: [r], trozos: [r], cunas: [], comun: true, provisional: provisional || z.comun.vuelo === undefined };
    }
  }
  const { vuelos, falta } = vuelosDibujo(w, z);
  return { ...plantaCorrida(w.puntos, t, vuelos, cortes), comun: false, provisional: provisional || falta };
}

/** Los vuelos de cada tramo del eje para dibujar la zapata (sin medidas, los provisionales), y si falta alguno. */
export function vuelosDibujo(w: Muro, z: ZapataCorrida): { vuelos: [number, number][]; falta: boolean } {
  let falta = false;
  const vuelos = tramosEje(w).map((_, i): [number, number] => {
    const v = vuelosDeTramo(z, i);
    if (v.izquierda === undefined || v.derecha === undefined) falta = true;
    return [v.izquierda ?? VUELO_PROVISIONAL, v.derecha ?? VUELO_PROVISIONAL];
  });
  return { vuelos, falta };
}

/**
 * §15: los cortes de las zapatas corridas de los muros en sus juntas con otros muros de su planta (una
 * esquina o una te), para dibujarlas de una pieza (`cortesMuros`). Las comunes no se cortan ni cortan.
 */
export function cortesCorridas(f: ModeloFisico, corridas: Readonly<Record<string, ZapataCorrida>> | undefined): Map<string, CortesCorrida> {
  const porPlanta = new Map<string, MuroCorrida[]>();
  for (const id of Object.keys(corridas ?? {}).sort()) {
    const z = corridas![id]!;
    const w = (f.muros ?? []).find((m) => m.id === id);
    if (!w || z.comun || !muroCimentado(f, w)) continue;
    porPlanta.set(w.desde, [...(porPlanta.get(w.desde) ?? []), { id: w.id, puntos: w.puntos, espesor: w.espesor, vuelos: vuelosDibujo(w, z).vuelos }]);
  }
  const r = new Map<string, CortesCorrida>();
  for (const ws of porPlanta.values()) if (ws.length > 1) for (const [id, c] of cortesMuros(ws)) r.set(id, c);
  return r;
}

/** La cara de un muro hacia la que cae un punto: la izquierda o la derecha de su eje, según el tramo más cercano. */
export function caraDeClic(w: Muro, q: Vec2): CaraMuro {
  let mejor = Infinity;
  let cara: CaraMuro = "izquierda";
  for (const x of tramosEje(w)) {
    const [dx, dy] = [q[0] - x.A[0], q[1] - x.A[1]];
    const a = Math.max(0, Math.min(x.largo, dx * x.u[0] + dy * x.u[1]));
    const y = dx * x.u[1] - dy * x.u[0];
    const d = Math.hypot(dx - a * x.u[0], dy - a * x.u[1]);
    if (d < mejor) [mejor, cara] = [d, y > 0 ? "derecha" : "izquierda"];
  }
  return cara;
}

/** El armado con las zapatas corridas cambiadas (null: se quita), como una operación (un paso de deshacer). */
export function operacionCorridas(armado: ArmadoProyecto | undefined, cambios: Readonly<Record<string, ZapataCorrida | null>>): Operacion {
  const zapatasCorridas: Record<string, ZapataCorrida> = { ...armado?.zapatasCorridas };
  for (const [muro, z] of Object.entries(cambios))
    if (z) zapatasCorridas[muro] = z;
    else delete zapatasCorridas[muro];
  const { zapatasCorridas: _z, ...resto } = armado ?? {};
  const nuevo: ArmadoProyecto = { ...resto, ...(Object.keys(zapatasCorridas).length ? { zapatasCorridas } : {}) };
  return { op: "armado", armado: Object.keys(nuevo).length ? nuevo : null };
}

/** Una zapata corrida con un cambio, si sigue valiendo. */
export function corridaCambiada(z: ZapataCorrida, cambio: Partial<ZapataCorrida>): { ok: true; zapata: ZapataCorrida } | { ok: false; mensaje: string } {
  const r: ZapataCorrida = { ...z, ...cambio };
  for (const k of Object.keys(r) as (keyof ZapataCorrida)[]) if (r[k] === undefined) delete r[k];
  const e = erroresZapataCorrida(r);
  return e.length ? { ok: false, mensaje: e.join("; ") } : { ok: true, zapata: marcarMedidas(z, r, ["vueloIzquierda", "vueloDerecha", "h"]) };
}
