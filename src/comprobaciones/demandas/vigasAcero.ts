/**
 * Fase AE (`docs/fem3d/acero.md`, AE-b y AE-c): lo que el vuelco de una viga de acero pide además de
 * las demandas de `./vigas.ts`: los tramos entre arriostramientos de cada ala y, en cada uno, la ley
 * de momentos de cada combinación de ELU.
 *
 * **Los arriostramientos (AE-b).** Cada ala tiene su distancia entre puntos fijos frente al vuelco:
 *  - la superior: la escrita (`lcrSup`; 0, arriostrada en continuo); si no, 0 si el vano tiene un
 *    forjado encima (una losa o un paño de su planta a un lado u otro de su eje en todo el vano) y,
 *    si no, la luz del vano entre las caras de sus apoyos;
 *  - la inferior: la escrita (`lcrInf`) o la luz del vano.
 * Las vigas que acometen a media luz no se cuentan solas como arriostramiento: se escribe.
 * Un ala arriostrada en continuo no vuelca; con una distancia, el vano se parte en tramos de ese largo
 * desde su inicio (el último, lo que quede).
 *
 * **La ley (AE-c).** De cada tramo y cada combinación, My en `MUESTRAS` + 1 puntos (los cinco de
 * `c1Ala` entre ellos), leído del diagrama combinado (`Consultas.esfuerzoEn`): aquí no se ve un
 * vector por caso ni un factor. Con el sismo del programa, el diagrama es el de un signo (VS-g), y el
 * generador trae el sismo con los dos: la envolvente de las combinaciones los cubre.
 *
 * Puro: sin IO.
 */
import { origenSeccion } from "../otraSeccion.ts";
import { conjuntoCombinaciones } from "../../agente/combinaciones.ts";
import type { Consultas, Respuesta } from "../../compilador/consultas.ts";
import type { Losa, PanoUnidireccional, Vec2 } from "../../compilador/fisico.ts";
import { puntoEnRegion } from "../../compilador/poligonos.ts";
import type { DatosAcero } from "../acero/perfil.ts";
import { SITUACIONES_ELU } from "./pilares.ts";
import type { DemandasVano } from "./vigas.ts";

/** Trozos en los que se muestrea la ley de cada tramo (múltiplo de 4: los cuartos caen en muestras). */
export const MUESTRAS = 16;
/** A esta distancia del eje de la viga se mira si hay forjado, m. */
const AL_LADO = 0.1;
/** Un tramo más corto que esto no cuenta, m. */
const TRAMO_MINIMO = 1e-3;

export type AlaViga = "superior" | "inferior";

export interface LeyVuelco {
  comb: string;
  /** My en los extremos, los cuartos y el centro del tramo, kN·m (> 0 comprime el ala superior). */
  cinco: number[];
  /** El mayor y el menor My de las muestras del tramo, con su estación. */
  max: number;
  sMax: number;
  min: number;
  sMin: number;
}

export interface TramoVuelco {
  ala: AlaViga;
  desde: number;
  hasta: number;
  leyes: LeyVuelco[];
}

export interface VuelcoVano {
  /** Distancia entre arriostramientos de cada ala, m (0: en continuo), y de dónde sale. */
  lcrSup: number;
  lcrInf: number;
  origenSup: "escrita" | "forjado" | "luz";
  origenInf: "escrita" | "luz";
  tramos: TramoVuelco[];
}

/** El punto del eje de una polilínea a la distancia s de su inicio, y su dirección allí. */
function puntoEn(puntos: readonly Vec2[], s: number): { p: Vec2; u: Vec2 } {
  let resto = Math.max(0, s);
  for (let i = 0; i + 1 < puntos.length; i++) {
    const [a, b] = [puntos[i]!, puntos[i + 1]!];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (resto <= L || i + 2 === puntos.length) {
      const u: Vec2 = L > 0 ? [(b[0] - a[0]) / L, (b[1] - a[1]) / L] : [1, 0];
      const t = Math.min(resto, L);
      return { p: [a[0] + u[0] * t, a[1] + u[1] * t], u };
    }
    resto -= L;
  }
  return { p: puntos[0]!, u: [1, 0] };
}

/**
 * ¿Tiene la viga un forjado encima entre dos estaciones? En los cuartos y el centro, una losa o un
 * paño de su planta a `AL_LADO` de su eje, a un lado o al otro. `vale`: sólo los forjados que cumplan eso.
 */
export function forjadoSobre(q: Consultas, viga: string, desde: number, hasta: number, vale: (f: Losa | PanoUnidireccional) => boolean = () => true): boolean {
  const v = q.fisico.vigas?.find((x) => x.id === viga);
  if (!v) return false;
  const regiones = [...(q.fisico.losas ?? []), ...(q.fisico.panos ?? [])].filter((f) => f.planta === v.planta && vale(f)).map((f) => ({ contorno: f.contorno, huecos: f.huecos ?? [] }));
  if (!regiones.length) return false;
  return [0.25, 0.5, 0.75].every((f) => {
    const { p, u } = puntoEn(v.puntos, desde + f * (hasta - desde));
    return [1, -1].some((lado) => regiones.some((r) => puntoEnRegion([p[0] - lado * AL_LADO * u[1], p[1] + lado * AL_LADO * u[0]], r)));
  });
}

/** ¿Es el forjado que hay encima de un material que aguanta el incendio con la viga? Uno de viguetas de madera puede fallar antes (DB SI E.3.2(1)). */
export function forjadoResistente(q: Consultas, viga: string, desde: number, hasta: number): boolean {
  const deMadera = new Set(q.fisico.secciones.filter((s) => q.fisico.materiales.some((m) => m.id === s.material && m.tipo === "madera")).map((s) => s.id));
  return forjadoSobre(q, viga, desde, hasta, (f) => !("seccion" in f && typeof f.seccion === "string" && deMadera.has(f.seccion)));
}

/** Los tramos entre arriostramientos de un vano [desde, hasta] con una distancia (0: ninguno, no vuelca). */
export function tramosEntreArriostramientos(desde: number, hasta: number, lcr: number): [number, number][] {
  if (!(lcr > 0)) return [];
  const r: [number, number][] = [];
  for (let a = desde; hasta - a > TRAMO_MINIMO; a += lcr) r.push([a, Math.min(hasta, a + lcr)]);
  return r;
}

const GUARDADAS = new WeakMap<Consultas, Map<string, Respuesta<VuelcoVano>>>();

/** El vuelco de un vano de una viga: sus arriostramientos y las leyes de sus tramos. `incendio`: con las combinaciones de incendio y sin contar con un forjado de madera. */
export function vuelcoVano(q: Consultas, viga: string, v: Pick<DemandasVano, "indice" | "desde" | "hasta">, datos?: DatosAcero, incendio = false): Respuesta<VuelcoVano> {
  const clave = `${viga}/${v.indice}/${datos?.lcrSup ?? ""}/${datos?.lcrInf ?? ""}${incendio ? "/incendio" : ""}`;
  let m = GUARDADAS.get(q);
  if (!m) GUARDADAS.set(q, (m = new Map()));
  let r = m.get(clave);
  // (con otra sección a prueba, el mismo vuelco: las leyes y lo que sujeta la viga no dependen de ella)
  const o = origenSeccion(q);
  if (!r && o) m.set(clave, (r = vuelcoVano(o.q, viga, v, datos, incendio)));
  if (!r) m.set(clave, (r = calcular(q, viga, v, datos, incendio)));
  return r;
}

function calcular(q: Consultas, viga: string, v: Pick<DemandasVano, "indice" | "desde" | "hasta">, datos: DatosAcero | undefined, incendio: boolean): Respuesta<VuelcoVano> {
  const luz = v.hasta - v.desde;
  const escrita = (x: number | undefined) => x !== undefined && Number.isFinite(x) && x >= 0;
  const forjado = !escrita(datos?.lcrSup) && (incendio ? forjadoResistente : forjadoSobre)(q, viga, v.desde, v.hasta);
  const lcrSup = escrita(datos?.lcrSup) ? datos!.lcrSup! : forjado ? 0 : luz;
  const lcrInf = escrita(datos?.lcrInf) ? datos!.lcrInf! : luz;
  const cj = conjuntoCombinaciones(q, incendio ? { tipo: "situaciones", situaciones: ["ELU-ACC"], incendio: true } : { tipo: "situaciones", situaciones: [...SITUACIONES_ELU] });
  if (!cj.valido) return cj;
  const { nombres, factores } = cj.valor;
  const tramos: TramoVuelco[] = [];
  for (const [ala, lcr] of [["superior", lcrSup], ["inferior", lcrInf]] as [AlaViga, number][])
    for (const [a, b] of tramosEntreArriostramientos(v.desde, v.hasta, lcr)) {
      const s = Array.from({ length: MUESTRAS + 1 }, (_, k) => a + ((b - a) * k) / MUESTRAS);
      const leyes: LeyVuelco[] = factores.map((f, k) => {
        const M = q.esfuerzoEn(viga, f, s, 4);
        let [max, sMax, min, sMin] = [-Infinity, a, Infinity, a];
        M.forEach((x, j) => {
          if (x > max) [max, sMax] = [x, s[j]!];
          if (x < min) [min, sMin] = [x, s[j]!];
        });
        return { comb: nombres[k]!, cinco: [0, 1, 2, 3, 4].map((j) => M[(j * MUESTRAS) / 4]!), max, sMax, min, sMin };
      });
      tramos.push({ ala, desde: a, hasta: b, leyes });
    }
  return { valido: true, valor: { lcrSup, lcrInf, origenSup: escrita(datos?.lcrSup) ? "escrita" : forjado ? "forjado" : "luz", origenInf: escrita(datos?.lcrInf) ? "escrita" : "luz", tramos }, diagnosticos: cj.diagnosticos };
}
