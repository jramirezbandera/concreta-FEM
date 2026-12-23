/**
 * Fase EP3 en el editor (`docs/fem3d/encepados.md` §8): los encepados de micropilotes en Modelo.
 *
 * Como las zapatas, no están en el modelo: son `armado.encepados.<pilar>`, fuera de la huella, y el
 * cálculo sigue con la base del pilar empotrada (EP-h). Aquí está lo que el editor necesita para
 * ponerlos, cambiarlos y dibujarlos sin las comprobaciones:
 *
 * - su id de selección, `<pilar>/E` (no están en ninguna tabla);
 * - qué pilares lo pueden llevar: los de las zapatas (`pilarCimentado`);
 * - su dibujo: la planta que le da el módulo de encepados con su número, su separación, su giro, la
 *   perforación y la placa de la obra, y dónde va cada micropilote. Sin medidas, un contorno
 *   provisional y ningún micropilote;
 * - las operaciones. Un pilar lleva zapata o encepado: ponerle uno le quita la otra, en el mismo paso.
 *
 * Puro: sin IO.
 */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ObraProyecto } from "../agente/obra.ts";
import type { EncepadoCorrido } from "../comprobaciones/armadoEncepadoCorrido.ts";
import type { ModeloFisico, Pilar, Vec2 } from "../compilador/fisico.ts";
import { aPlanta, DATOS_MICROPILOTES, erroresEncepado, posicionesMicropilotes, type Encepado, type MicropiloteProyecto, type NumeroMicropilotes } from "../comprobaciones/armadoEncepados.ts";
import { separacionMinima } from "../comprobaciones/armar/encepados.ts";
import { plantaEncepado } from "../comprobaciones/comprobar/encepados.ts";
import { conFijas, marcarMedidas } from "../comprobaciones/fijas.ts";
import type { Operacion } from "./operaciones.ts";
import { geometriaZapata, motivoSinZapata, type GeometriaZapata } from "./zapatas.ts";

export type { Encepado, MicropiloteProyecto, NumeroMicropilotes };

const SUFIJO = "/E";

/** El id de selección del encepado de un pilar. */
export const idEncepado = (pilar: string): string => `${pilar}${SUFIJO}`;

/** El pilar de un id de selección de encepado («P1/E»), o null si no lo es. */
export const pilarDeEncepado = (id: string): string | null => (id.endsWith(SUFIJO) ? id.slice(0, -SUFIJO.length) : null);

/** El pilar de un id de selección de encepado (si el pilar existe y lo lleva en el proyecto), o null. */
export function leerIdEncepado(m: ModeloFisico, armado: ArmadoProyecto | undefined, id: string): string | null {
  const p = pilarDeEncepado(id);
  return p !== null && armado?.encepados?.[p] && (m.pilares ?? []).some((x) => x.id === p) ? p : null;
}

/** Lo que hace falta para dibujar los encepados: ellos, el micropilote de la obra y su perforación, mm. */
export interface EncepadosDibujo {
  encepados: Readonly<Record<string, Encepado>>;
  /** EP4: los corridos de los muros, por su muro (`encepadosCorridos.ts`). */
  corridos?: Readonly<Record<string, EncepadoCorrido>>;
  micropilote?: MicropiloteProyecto;
  perforacion: number;
}

/** Los encepados de un proyecto, para dibujarlos (undefined si no hay). */
export function encepadosDibujo(armado: ArmadoProyecto | undefined, obra: Pick<ObraProyecto, "micropilotes"> | undefined): EncepadosDibujo | undefined {
  if (!Object.keys(armado?.encepados ?? {}).length && !Object.keys(armado?.encepadosCorridos ?? {}).length) return undefined;
  return { encepados: armado!.encepados ?? {}, ...(armado!.encepadosCorridos ? { corridos: armado!.encepadosCorridos } : {}), ...(armado!.micropilote ? { micropilote: armado!.micropilote } : {}), perforacion: obra?.micropilotes?.perforacion ?? DATOS_MICROPILOTES.perforacion };
}

/** ¿Tiene el encepado su número, su separación y su canto? */
export const conMedidasEncepado = (e: Encepado): e is Encepado & { n: NumeroMicropilotes; separacion: number; h: number } => e.n !== undefined && e.separacion !== undefined && e.h !== undefined;

/** El canto con el que se dibuja un encepado sin medidas, m. */
export const CANTO_PROVISIONAL_ENCEPADO = 0.8;
/** Lo que se dibuja de cada micropilote en el alzado y en el 3D, m: enteros (de 5 a 25 m) dejarían el edificio en una esquina. */
export const LARGO_DIBUJADO = 3;

export interface DibujoEncepado {
  /** En planta, m, antihorario. */
  contorno: Vec2[];
  /** Sin número, separación o canto: el contorno es de cuatro micropilotes a la separación mínima. */
  provisional: boolean;
  /** El eje de cada micropilote (ninguno si el número no está). */
  micropilotes: Vec2[];
  /** m. */
  radio: number;
  h: number;
  /** Lo que se dibuja de ellos bajo el encepado, m, y si van cortados (o sin longitud). */
  largo: number;
  cortados: boolean;
}

/** El encepado de un pilar en planta, girado con él, y sus micropilotes. */
export function dibujoEncepado(g: GeometriaZapata, e: Encepado, c: Pick<EncepadosDibujo, "micropilote" | "perforacion">): DibujoEncepado {
  const placa = c.micropilote?.placa;
  const provisional = !conMedidasEncepado(e);
  const geo = { n: e.n ?? (4 as const), separacion: e.separacion ?? separacionMinima(c.perforacion, placa), ...(e.separacionX !== undefined ? { separacionX: e.separacionX } : {}), ...(e.giro ? { giro: e.giro } : {}) };
  const p = plantaEncepado(g, { ...geo, h: e.h ?? CANTO_PROVISIONAL_ENCEPADO }, placa, c.perforacion);
  const lado = Math.max(1.2, Math.max(g.cx, g.cy) + 0.8) / 2;
  const local = p ?? ([[-lado, -lado], [lado, -lado], [lado, lado], [-lado, lado]] as [number, number][]);
  const longitud = c.micropilote?.longitud;
  return {
    contorno: local.map((q) => aPlanta(g, q)),
    provisional: provisional || !p,
    micropilotes: e.n === undefined ? [] : posicionesMicropilotes(geo).map((q) => aPlanta(g, q)),
    radio: c.perforacion / 2000,
    h: e.h ?? CANTO_PROVISIONAL_ENCEPADO,
    largo: Math.min(LARGO_DIBUJADO, longitud ?? LARGO_DIBUJADO),
    cortados: longitud === undefined || longitud > LARGO_DIBUJADO,
  };
}

const dec = (x: number, n = 2) => x.toFixed(n).replace(".", ",");

/** «4 a 0,75 m · canto 0,80 m» o «sin medidas (las propone Comprobación)». */
export function resumenEncepado(e: Encepado): string {
  if (e.n === undefined) return "sin medidas (las propone Comprobación)";
  return [`${e.n} micropilotes${e.separacion !== undefined ? ` a ${dec(e.separacion)} m` : ""}`, ...(e.h !== undefined ? [`canto ${dec(e.h)} m`] : [])].join(" · ");
}

/** El bloque `armado` con los encepados cambiados (null quita el del pilar) y sin la zapata de los que se ponen. */
export function operacionEncepados(armado: ArmadoProyecto | undefined, cambios: Readonly<Record<string, Encepado | null>>): Operacion {
  const encepados: Record<string, Encepado> = { ...armado?.encepados };
  const zapatas = { ...armado?.zapatas };
  for (const [p, e] of Object.entries(cambios)) {
    if (e) {
      encepados[p] = e;
      delete zapatas[p];
    } else delete encepados[p];
  }
  const { encepados: _e, zapatas: _z, ...resto } = armado ?? {};
  const nuevo: ArmadoProyecto = { ...resto, ...(Object.keys(zapatas).length ? { zapatas } : {}), ...(Object.keys(encepados).length ? { encepados } : {}) };
  return { op: "armado", armado: Object.keys(nuevo).length ? nuevo : null };
}

/** Por qué un pilar no puede llevar encepado (null si puede). La zapata que tenga se cambia por él. */
export function motivoSinEncepado(m: ModeloFisico, armado: ArmadoProyecto | undefined, p: Pilar): string | null {
  const motivo = motivoSinZapata(m, p);
  if (motivo) return motivo;
  if (!geometriaZapata(m, p.id)) return `La sección de la base de ${p.id} no es rectangular, circular ni un perfil de acero: su encepado no se comprueba.`;
  if (armado?.encepados?.[p.id]) return `${p.id} ya tiene encepado: elíjalo (con Elegir) para cambiarlo.`;
  const zc = Object.entries(armado?.zapatasCombinadas ?? {}).find(([, z]) => z.pilares.includes(p.id))?.[0];
  return zc ? `${p.id} está en la zapata combinada ${zc}: sepárela (con Elegir) para darle un encepado.` : null;
}

/** Las medidas que se escriben en Modelo (lo que no está aquí es su armado, que va en Comprobación). */
const MEDIDAS = ["n", "giro", "separacion", "separacionX", "h"] as const;

/** Cambia un encepado con lo de un formulario (lo que no vale, en palabras). Lo que se escribe es del usuario: «Proponer» lo respeta. */
export function encepadoCambiado(e: Encepado, cambio: Partial<Encepado>): { ok: true; encepado: Encepado } | { ok: false; mensaje: string } {
  const n: Encepado = { ...e, ...cambio };
  for (const k of Object.keys(n) as (keyof Encepado)[]) if (n[k] === undefined) delete n[k];
  if (n.n !== undefined && n.n !== 6) delete n.separacionX;
  const x = erroresEncepado(n);
  return x.length ? { ok: false, mensaje: `${x[0]![0]!.toUpperCase()}${x[0]!.slice(1)}.` } : { ok: true, encepado: marcarMedidas(e, n, MEDIDAS) };
}

/** El mismo cambio en varios encepados, o el primer error con su pilar. */
export function encepadosCambiados(es: Readonly<Record<string, Encepado>>, cambio: Partial<Encepado>): { ok: true; encepados: Record<string, Encepado> } | { ok: false; mensaje: string } {
  const r: Record<string, Encepado> = {};
  for (const [p, e] of Object.entries(es)) {
    const n = encepadoCambiado(e, cambio);
    if (!n.ok) return { ok: false, mensaje: Object.keys(es).length > 1 ? `${p}: ${n.mensaje}` : n.mensaje };
    r[p] = n.encepado;
  }
  return { ok: true, encepados: r };
}

/** Lo que se pone con la herramienta: bajo un pilar, el número de micropilotes, si se da. */
export interface PlantillaEncepado {
  n?: NumeroMicropilotes;
  /** EP4: bajo un muro, el corrido en una medianera: el lindero es la cara del clic. */
  medianera?: boolean;
}

export const encepadoNuevo = (t: PlantillaEncepado): Encepado => (t.n !== undefined ? { n: t.n, fijas: ["n"] } : {});

/** ¿Hay algo en el encepado que «Proponer» respeta? */
export const conLoSuyo = (e: Encepado): boolean => conFijas(e);
