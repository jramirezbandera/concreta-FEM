/**
 * Las cargas de las escaleras en un caso, para las vistas de Cargas (`docs/fem3d/escaleras.md` §13): lo que lleva cada
 * tramo y cada rellano, kN/m² en planta, con sus barandillas y cerramientos repartidos. Salen de los datos de la
 * escalera y las pone el programa: no son objetos de `cargas`, y se eligen con la escalera. Lo que la escalera deja en
 * los forjados y en su apoyo, en Resultados.
 *
 * Puro: sin IO.
 */
import { resolverEscaleras, type EscaleraCalculada } from "../../compilador/escaleras.ts";
import type { ModeloFisico, Vec2 } from "../../compilador/fisico.ts";
import type { PlanoLosa } from "../../compilador/inclinacion.ts";
import { plantaEscalera } from "../../compilador/plantaEscalera.ts";
import { rotulo } from "./escena.ts";

export interface TrozoCargado {
  contorno: Vec2[];
  /** La cara de arriba de la losa, sin los peldaños. */
  plano: PlanoLosa;
  /** kN/m² en planta, hacia abajo. */
  q: number;
  rellano: boolean;
}

export interface CargaDeEscalera {
  escalera: string;
  /** El forjado al que sube, y el del que sale si es el de arranque de toda ella. */
  planta: string;
  desde: string | null;
  z1: number;
  trozos: TrozoCargado[];
}

/** Lo que llevan las escaleras del modelo en un caso, planta a planta; las que no se pueden calcular, no salen. */
export function cargasEscaleras(f: ModeloFisico, caso: string): CargaDeEscalera[] {
  if (!f.escaleras?.length) return [];
  return resolverEscaleras(f).calculadas.flatMap((c: EscaleraCalculada) => {
    const suma = (q: readonly number[]) => q.reduce((s, x, i) => s + (c.casos[i] === caso ? x : 0), 0);
    return c.pisos.flatMap((p, k): CargaDeEscalera[] => {
      const g = plantaEscalera(p.escalera);
      const trozos: TrozoCargado[] = [];
      const [qt, qr] = [suma(p.porM2.tramo), suma(p.porM2.rellano)];
      let z = p.z0;
      g.subidas.forEach((s, i) => {
        const fin = z + s.tabicas * p.tabica;
        const m = (fin - z) / s.largo;
        if (qt > 0) trozos.push({ contorno: g.tramos[i]!, q: qt, rellano: false, plano: { x0: s.origen[0], y0: s.origen[1], z0: z, gx: m * s.d[0], gy: m * s.d[1], pendiente: m, cos: 1 / Math.hypot(1, m) } });
        z = fin;
      });
      if (qr > 0) g.rellanos.forEach((contorno, i) => trozos.push({ contorno, q: qr, rellano: true, plano: { x0: 0, y0: 0, z0: p.zRellanos[i]!, gx: 0, gy: 0, pendiente: 0, cos: 1 } }));
      return trozos.length ? [{ escalera: c.escalera.id, planta: p.arriba, desde: k ? null : p.abajo, z1: p.z1, trozos }] : [];
    });
  });
}

/** «↓ 3 kN/m²», o lo de los tramos y lo del rellano si no es lo mismo. */
export function textoCargaEscalera(trozos: readonly TrozoCargado[]): string {
  const mayor = (r: boolean) => Math.max(0, ...trozos.filter((x) => x.rellano === r).map((x) => x.q));
  const [t, r] = [mayor(false), mayor(true)].map((x) => rotulo(Math.round(x * 100) / 100));
  return !(mayor(true) > 0) || r === t ? `↓ ${t} kN/m²` : `↓ ${t} kN/m² en los tramos, ${r} ${trozos.filter((x) => x.rellano).length > 1 ? "en los rellanos" : "en el rellano"}`;
}
