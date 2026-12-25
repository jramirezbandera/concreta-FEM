/**
 * Fase IN (`docs/fem3d/incendio.md` §11): las comprobaciones de incendio de una pieza, una a una, con lo que hay y lo
 * que se pide, para la tabla de Comprobación y la hoja. `ResultadoIncendio` sólo lleva la que manda.
 *
 * Van aparte del resultado, apuntadas a él: no cambian lo que dan `fem comprobar` ni el informe.
 *
 *  - **Madera:** las mismas que en frío, con la sección que queda. Su aprovechamiento es el de unos esfuerzos: puede
 *    mandar en la pieza.
 *  - **Hormigón, acero y sistemas ensayados:** lo que pide la tabla o el ensayo. Su cociente es de medidas y no de
 *    esfuerzos, así que cumplen o no, como una regla (`regla`), y no compiten por ser la que manda.
 *
 * Puro: sin IO.
 */
import { TABLA_C2, TABLA_C3, TABLA_C4, TABLA_C5, type ClaseR, type Opcion, type TipoHormigon } from "../concreta/lib/incendio/anejoC.ts";
import type { ResultadoIncendio } from "./resultado.ts";

export interface FilaFuego {
  /** «incendio/pandeo-y», «incendio/eje». */
  id: string;
  descripcion: string;
  articulo: string;
  /** null si falla sin cociente. */
  aprovechamiento: number | null;
  estado: "ok" | "warn" | "fail";
  valor?: string;
  limite?: string;
  comb?: string;
  /** Dónde: el extremo del tramo o de la barra, la zona del vano, la vigueta. */
  lugar?: string;
  s?: number;
  trozo?: number;
  pesimos?: true;
  regla?: true;
}

const FILAS = new WeakMap<ResultadoIncendio, FilaFuego[]>();

/** Apunta las filas de un resultado, y lo devuelve. */
export function conFilas<T extends ResultadoIncendio>(r: T, filas: FilaFuego[]): T {
  FILAS.set(r, filas);
  return r;
}
export const filasDeIncendio = (r: ResultadoIncendio | undefined): readonly FilaFuego[] => (r && FILAS.get(r)) || [];

/** De las filas de varios trozos de la misma pieza, la peor de cada comprobación. */
export function peoresFilas(listas: readonly (readonly FilaFuego[])[]): FilaFuego[] {
  const u = (f: FilaFuego) => f.aprovechamiento ?? (f.estado === "fail" ? Infinity : 0);
  const r = new Map<string, FilaFuego>();
  for (const f of listas.flat()) {
    const x = r.get(f.id);
    if (!x || u(f) > u(x)) r.set(f.id, f);
  }
  return [...r.values()];
}

/** Lo que una tabla del anejo C pide a una sección, mm: la opción por la que pasa o, si no pasa por ninguna, la que tiene más cerca. */
export interface PideTabla {
  tabla: "C.2" | "C.3" | "C.4" | "C.5";
  /** De qué fila o columna sale, en palabras. */
  opcion: string;
  /** El ancho, espesor o nervio mínimo; sin él, la tabla sólo mira la distancia al eje. */
  b?: number;
  am: number;
  /** Los de la tabla, antes de la reducción por áridos calizos. */
  bTabla?: number;
  amTabla: number;
  /** Con las cuatro caras al fuego, el área mínima, mm² (C.2.3.2). */
  area?: number;
}

const a1 = (x: number) => Math.round(10 * x) / 10;

/**
 * Lo que pide la tabla de `tipo` para una clase, con `b` × `h` y la distancia al eje `am` que hay (mm). Elige la opción
 * como `anejoC.ts`, que es quien dice si cumple: `filas.test.ts` comprueba que las dos cosas casan.
 */
export function pideTabla(tipo: TipoHormigon, clase: ClaseR, x: { b: number; h?: number; am: number; relacionLuces?: number; calizo?: boolean }): PideTabla {
  if (tipo === "soporte" || tipo === "muroUnaCara" || tipo === "muroDosCaras") {
    const o = TABLA_C2[clase][tipo];
    return { tabla: "C.2", opcion: { soporte: "soportes", muroUnaCara: "muros con una cara al fuego", muroDosCaras: "muros con las dos caras al fuego" }[tipo], b: o.b, am: o.am, bTabla: o.b, amTabla: o.am };
  }
  const red = (v: number) => a1(v * (x.calizo ? 0.9 : 1));
  if (tipo === "losaUnaDireccion" || tipo === "losaDosDirecciones") {
    const [f, r] = [TABLA_C4[clase], x.relacionLuces];
    const [am, opcion] = tipo === "losaDosDirecciones" && r !== undefined && r <= 1.5 ? [f.dosDirecciones, "losas en dos direcciones, ly/lx ≤ 1,5"] : tipo === "losaDosDirecciones" && r !== undefined && r <= 2 ? [f.dosDireccionesAlargada, "losas en dos direcciones, 1,5 < ly/lx ≤ 2"] : [f.unaDireccion, "losas en una dirección"];
    return { tabla: "C.4", opcion: opcion as string, am: red(am as number), amTabla: am as number };
  }
  const viga = tipo === "vigaTresCaras" || tipo === "vigaTodasCaras";
  const opciones: readonly Opcion[] = viga ? TABLA_C3[clase].opciones : TABLA_C5[clase].opciones;
  const area = (o: Opcion) => 2 * red(o.b) ** 2;
  const candidatas = opciones.filter((o) => x.b >= red(o.b) && x.am >= red(o.am));
  let o = tipo === "vigaTodasCaras" ? (candidatas.find((y) => x.b * (x.h ?? 0) >= area(y)) ?? candidatas[0]) : candidatas[0];
  if (!o) {
    const conAncho = opciones.filter((y) => x.b >= red(y.b));
    o = conAncho.length ? conAncho.reduce((m, y) => (red(y.am) < red(m.am) ? y : m)) : opciones.reduce((m, y) => (red(y.b) < red(m.b) ? y : m));
  }
  return { tabla: viga ? "C.3" : "C.5", opcion: `opción ${opciones.indexOf(o) + 1}`, b: red(o.b), am: red(o.am), bTabla: o.b, amTabla: o.am, ...(tipo === "vigaTodasCaras" ? { area: area(o) } : {}) };
}
