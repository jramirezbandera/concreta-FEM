/**
 * Fase EP4 en el editor (`docs/fem3d/encepados.md` §9): los encepados corridos de los muros en Modelo.
 *
 * Como el encepado de un pilar, no están en el modelo: son `armado.encepadosCorridos.<muro>`, fuera de la
 * huella. Aquí está lo que el editor necesita sin las comprobaciones: su id de selección (`<muro>/EC`), qué
 * muros lo pueden llevar (los de la zapata corrida), su dibujo —el de `armadoEncepadoCorrido.ts`, unido con
 * los de los muros que se juntan con él; sin medidas, uno provisional y sin micropilotes— y las
 * operaciones. Un muro lleva zapata corrida o encepado: ponerle uno le quita la otra, en el mismo paso.
 *
 * Puro: sin IO.
 */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ModeloFisico, Muro, Vec2 } from "../compilador/fisico.ts";
import {
  colocarMicropilotes,
  contornosEncepados,
  disposicionCorrido,
  erroresEncepadoCorrido,
  juntasEncepados,
  puertasDe,
  type DisposicionCorrido,
  type EncepadoCorrido,
  type FilasCorrido,
  type PlantaEncepadoCorrido,
} from "../comprobaciones/armadoEncepadoCorrido.ts";
import type { CaraMuro } from "../comprobaciones/armadoMuros.ts";
import { marcarMedidas } from "../comprobaciones/fijas.ts";
import type { PlantaCorrida } from "../comprobaciones/plantaCorrida.ts";
import { CANTO_PROVISIONAL_ENCEPADO, LARGO_DIBUJADO, type EncepadosDibujo } from "./encepados.ts";
import type { Operacion } from "./operaciones.ts";
import { geometriaZapata } from "./zapatas.ts";
import { motivoSinCorrida, muroCimentado } from "./zapatasCorridas.ts";

export type { EncepadoCorrido, FilasCorrido };

const SUFIJO = "/EC";

/** El id de selección del encepado corrido de un muro. */
export const idEncepadoCorrido = (muro: string): string => `${muro}${SUFIJO}`;

/** El muro de un id de selección de encepado corrido («M1/EC»), o null si no lo es. */
export const muroDeEncepadoCorrido = (id: string): string | null => (id.endsWith(SUFIJO) ? id.slice(0, -SUFIJO.length) : null);

/** El muro de un id de selección de encepado corrido (si el muro existe y lo lleva en el proyecto), o null. */
export function leerIdEncepadoCorrido(m: ModeloFisico, armado: ArmadoProyecto | undefined, id: string): string | null {
  const w = muroDeEncepadoCorrido(id);
  return w !== null && armado?.encepadosCorridos?.[w] && (m.muros ?? []).some((x) => x.id === w) ? w : null;
}

/** Los pilares que nacen en la base de un muro, por su estación en él. */
function pilaresDe(m: ModeloFisico, w: Muro): number[] {
  const r: number[] = [];
  for (const p of m.pilares ?? []) {
    if (p.desde !== w.desde || p.base === "ninguno") continue;
    const q = geometriaZapata(m, p.id)?.punto ?? [p.x, p.y];
    let s0 = 0;
    for (let i = 0; i + 1 < w.puntos.length; i++) {
      const [A, B] = [w.puntos[i]!, w.puntos[i + 1]!];
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      const u = L > 0 ? [(B[0] - A[0]) / L, (B[1] - A[1]) / L] : [1, 0];
      const a = (q[0] - A[0]) * u[0]! + (q[1] - A[1]) * u[1]!;
      const y = (q[0] - A[0]) * u[1]! - (q[1] - A[1]) * u[0]!;
      if (a >= -1e-6 && a <= L + 1e-6 && Math.abs(y) <= w.espesor / 2 + 0.05) {
        r.push(s0 + a);
        break;
      }
      s0 += L;
    }
  }
  return r;
}

export interface DibujoCorrido {
  muro: Muro;
  /** En planta, de una pieza con los de los muros que se juntan con él. */
  planta: PlantaCorrida;
  /** Sin filas, separación o canto: el contorno es provisional. */
  provisional: boolean;
  /** Los suyos (ninguno sin filas o separación). */
  micropilotes: Vec2[];
  radio: number;
  h: number;
  /** Lo que se dibuja de cada micropilote, m, y si va cortado. */
  largo: number;
  cortados: boolean;
}

/** La disposición con la que se dibuja: la suya o, si le falta algo, una provisional según la base del muro. */
const dibujada = (w: Muro, e: EncepadoCorrido): DisposicionCorrido => {
  if (disposicionCorrido(e)) return e;
  const filas = e.filas ?? (w.base === "articulado" ? 1 : "tresbolillo");
  return { ...e, filas, separacion: e.separacion ?? 1.5, ...(filas !== 1 ? { entreFilas: e.entreFilas ?? 0.6 } : {}) };
};

/** El dibujo de todos los encepados corridos (los de cada planta, unidos en sus encuentros), por muro. */
export function dibujosCorridos(m: ModeloFisico, enc: EncepadosDibujo | undefined): Map<string, DibujoCorrido> {
  const r = new Map<string, DibujoCorrido>();
  const corridos = enc?.corridos ?? {};
  const placa = enc?.micropilote?.placa;
  const longitud = enc?.micropilote?.longitud;
  const porPlanta = new Map<string, Muro[]>();
  for (const id of Object.keys(corridos).sort()) {
    const w = (m.muros ?? []).find((x) => x.id === id);
    if (w && muroCimentado(m, w)) porPlanta.set(w.desde, [...(porPlanta.get(w.desde) ?? []), w]);
  }
  for (const ws of porPlanta.values()) {
    const disp = Object.fromEntries(ws.map((w) => [w.id, dibujada(w, corridos[w.id]!)]));
    const { juntas } = juntasEncepados(ws, disp, enc!.perforacion, placa);
    const con = ws.flatMap((w): { w: Muro; p: PlantaEncepadoCorrido }[] => {
      const p = colocarMicropilotes({ id: w.id, puntos: w.puntos, espesor: w.espesor, puertas: puertasDe(w), pilares: pilaresDe(m, w), juntas: juntas.get(w.id) ?? [] }, disp[w.id]!, enc!.perforacion, placa);
      return p ? [{ w, p }] : [];
    });
    const c = contornosEncepados(con.map(({ w, p }) => ({ id: w.id, puntos: w.puntos, espesor: w.espesor, planta: p })));
    for (const { w, p } of con) {
      const e = corridos[w.id]!;
      const planta = c.get(w.id);
      if (!planta) continue;
      const colocado = disposicionCorrido(e);
      r.set(w.id, { muro: w, planta, provisional: !colocado || e.h === undefined, micropilotes: colocado ? p.micropilotes.map((q) => q.P) : [], radio: enc!.perforacion / 2000, h: e.h ?? CANTO_PROVISIONAL_ENCEPADO, largo: Math.min(LARGO_DIBUJADO, longitud ?? LARGO_DIBUJADO), cortados: longitud === undefined || longitud > LARGO_DIBUJADO });
    }
  }
  return r;
}

const dec = (x: number) => x.toFixed(2).replace(".", ",");

/** «una fila a 2,00 m · canto 0,60 m» o «sin medidas (las propone Comprobación)». */
export function resumenEncepadoCorrido(e: EncepadoCorrido, micropilotes?: number): string {
  if (e.filas === undefined && e.separacion === undefined) return "sin medidas (las propone Comprobación)";
  return [
    ...(micropilotes ? [`${micropilotes} micropilotes`] : []),
    `${e.filas === 1 ? "una fila" : e.filas === 2 ? "dos filas" : e.filas ? "al tresbolillo" : "filas sin decir"}${e.separacion !== undefined ? ` a ${dec(e.separacion)} m como mucho` : ""}`,
    ...(e.h !== undefined ? [`canto ${dec(e.h)} m`] : []),
  ].join(" · ");
}

/** El bloque `armado` con los encepados corridos cambiados (null quita el del muro) y sin la zapata corrida de los que se ponen. */
export function operacionEncepadosCorridos(armado: ArmadoProyecto | undefined, cambios: Readonly<Record<string, EncepadoCorrido | null>>): Operacion {
  const encepadosCorridos: Record<string, EncepadoCorrido> = { ...armado?.encepadosCorridos };
  const zapatasCorridas = { ...armado?.zapatasCorridas };
  for (const [w, e] of Object.entries(cambios)) {
    if (e) {
      encepadosCorridos[w] = e;
      delete zapatasCorridas[w];
    } else delete encepadosCorridos[w];
  }
  const { encepadosCorridos: _e, zapatasCorridas: _z, ...resto } = armado ?? {};
  const nuevo: ArmadoProyecto = { ...resto, ...(Object.keys(zapatasCorridas).length ? { zapatasCorridas } : {}), ...(Object.keys(encepadosCorridos).length ? { encepadosCorridos } : {}) };
  return { op: "armado", armado: Object.keys(nuevo).length ? nuevo : null };
}

/** Por qué un muro no puede llevar encepado corrido (null si puede). La zapata corrida que tenga se cambia por él. */
export function motivoSinEncepadoCorrido(m: ModeloFisico, armado: ArmadoProyecto | undefined, w: Muro): string | null {
  return motivoSinCorrida(m, w) ?? (armado?.encepadosCorridos?.[w.id] ? `${w.id} ya tiene encepado corrido: elíjalo (con Elegir) para cambiarlo.` : null);
}

/** Las medidas que se escriben en Modelo (lo que no está aquí es su armado, que va en Comprobación). */
const MEDIDAS = ["filas", "separacion", "entreFilas", "h"] as const;

/** Cambia un encepado corrido con lo de un formulario (lo que no vale, en palabras). Lo que se escribe es del usuario: «Proponer» lo respeta. */
export function encepadoCorridoCambiado(e: EncepadoCorrido, cambio: { [K in keyof EncepadoCorrido]?: EncepadoCorrido[K] | undefined }): { ok: true; encepado: EncepadoCorrido } | { ok: false; mensaje: string } {
  const n = { ...e, ...cambio } as EncepadoCorrido;
  for (const k of Object.keys(n) as (keyof EncepadoCorrido)[]) if (n[k] === undefined) delete n[k];
  if (n.filas === 1) delete n.entreFilas;
  const x = erroresEncepadoCorrido(n);
  return x.length ? { ok: false, mensaje: `${x[0]![0]!.toUpperCase()}${x[0]!.slice(1)}.` } : { ok: true, encepado: marcarMedidas(e, n, MEDIDAS) };
}

/** El encepado corrido nuevo de un muro: en la medianera, con el lindero de la cara del clic. */
export const encepadoCorridoNuevo = (lindero: CaraMuro | null): EncepadoCorrido => (lindero ? { lindero } : {});
