/**
 * Fases MD e IN (`docs/fem3d/madera.md`, MD-f; `incendio.md`): la resistencia al fuego de una pieza de
 * madera, por el método de la sección reducida (CTE DB SI, anejo E).
 *
 * De cada cara expuesta se quita la profundidad eficaz de carbonización, y lo que queda se comprueba como
 * a temperatura normal (`seccion.ts`) con las combinaciones de incendio, kmod = 1, γM = 1 y las
 * resistencias por kfi. Sin el cortante, que en una sección rectangular se puede despreciar (E.3.1(2)).
 *
 *  - **El vuelco:** el forjado que sujeta el borde superior sigue sujetándolo sólo si no es de madera (una
 *    losa, un paño de viguetas de hormigón): si lo es, puede fallar antes (E.3.2(1)) y la viga se comprueba
 *    con su longitud entera. Lo mismo si la distancia entre los puntos de sujeción está escrita.
 *  - **El pandeo:** con las longitudes de temperatura normal. No se toma la reducción de E.3.3(2).
 *  - **Los esfuerzos,** los del modelo con la sección entera.
 *
 * Puro: sin IO.
 */
import { getBetaN } from "../concreta/data/timberGrades.ts";
import { dec } from "../concreta/lib/units/format.ts";
import { textoProteccion, type CaraPieza, type Proteccion } from "../incendio/datos.ts";
import type { Exigencia } from "../incendio/exigencia.ts";
import { profundidadEficaz, retrasoDe } from "../incendio/carbonizacion.ts";
import { deExigencia, ESCALONES_R, porEnsayo, type ResultadoIncendio } from "../incendio/resultado.ts";
import { filaMadera, RecogerMadera, type PiezaMadera } from "./pieza.ts";
import { prepararSeccion, type EntradaSeccion } from "./seccion.ts";

/** Coeficiente de la madera en incendio (DB SI E.2.1): maciza y laminada. */
export const kFi = (p: PiezaMadera): number => (p.grado.type === "glulam" ? 1.15 : 1.25);

/** Lo que queda de una sección a los t minutos, mm. */
export function seccionResidual(p: PiezaMadera, t: number, caras: readonly CaraPieza[], prot: Proteccion | null): { b: number; h: number; def: number } {
  const def = profundidadEficaz(getBetaN(p.grado), t, prot ? retrasoDe(prot) : null);
  const n = (a: CaraPieza, b: CaraPieza) => (caras.includes(a) ? 1 : 0) + (caras.includes(b) ? 1 : 0);
  return { b: p.b - n("izquierda", "derecha") * def, h: p.h - n("superior", "inferior") * def, def };
}

/** Los espesores de placa de yeso que se proponen, mm (el total de las capas). */
const PLACAS = [12.5, 15, 18, 25, 30, 36, 45] as const;

export interface DemandaIncendio {
  comb: string;
  esfuerzos: ArrayLike<number>;
  s?: number;
  pesimos?: true;
}

/**
 * El incendio de una pieza de madera. `longitudes`: las de la sección en incendio (mm); `demandas`, las de
 * todas las combinaciones de incendio en todos sus puntos.
 */
export function incendioMadera(p: PiezaMadera, e: Exigencia, caras: readonly CaraPieza[], prot: Proteccion | null, longitudes: Pick<EntradaSeccion, "Lky" | "Lkz" | "lcrSup" | "lcrInf">, demandas: readonly DemandaIncendio[]): ResultadoIncendio {
  if (prot?.tipo === "ensayo") return porEnsayo(e, prot);
  // El mortero de yeso sólo cuenta en el hormigón (C.2.4(2)) y el d/λp, en el acero: en la madera, como si no estuvieran
  if (prot?.tipo === "guarnecido" || prot?.tipo === "aislamiento") prot = null;
  type Prueba = { residual: { b: number; h: number }; peor: ReturnType<RecogerMadera<null>["mayor"]>; fila: ReturnType<typeof filaMadera> | null; cumple: boolean };
  const probar = (t: number, con: Proteccion | null): Prueba => {
    const r = seccionResidual(p, t, caras, con);
    const residual = { b: Math.max(0, r.b), h: Math.max(0, r.h) };
    if (!(r.b > 0 && r.h > 0)) return { residual, peor: null, fila: null, cumple: false };
    const sec = prepararSeccion({ grado: p.grado, ...residual, ...longitudes, kfi: kFi(p) });
    const rec = new RecogerMadera<null>();
    for (const d of demandas) rec.poner(sec, null, d, null);
    const peor = rec.mayor();
    return { residual, peor, fila: peor ? filaMadera(sec, peor) : null, cumple: !peor || peor.u <= 1 };
  };
  let llega = 0;
  for (const t of ESCALONES_R) {
    if (!probar(t, prot).cumple) break;
    llega = t;
  }
  const pedida = probar(e.resistencia, prot);
  const llegaSola = !prot || probar(e.resistencia, null).cumple;
  let texto: string;
  if (pedida.cumple) texto = llegaSola ? `llega sola a R ${prot ? e.resistencia : llega}` : `con ${textoProteccion(prot!)} llega a R ${llega}`;
  else {
    // La placa más fina que basta, a título orientativo
    const placa = caras.length ? PLACAS.find((x) => probar(e.resistencia, { tipo: "yeso", espesor: x }).cumple) : undefined;
    const hasta = `${prot ? `con ${textoProteccion(prot)} ` : ""}llega a R ${llega}`;
    texto = `${llega ? hasta : `${prot ? `con ${textoProteccion(prot)} ` : ""}no llega ni a R 15`}: necesita ${placa !== undefined ? `protección (orientativo, ${dec(placa, placa % 1 ? 1 : 0)} mm de placa de yeso en sus caras expuestas) o más sección` : "más sección o un sistema de protección ensayado"}`;
  }
  return {
    ...deExigencia(e),
    estado: pedida.cumple ? (llegaSola ? "cumple" : "protegida") : "necesita-proteccion",
    llega,
    texto,
    ...(prot ? { proteccion: textoProteccion(prot) } : {}),
    ...(pedida.fila && pedida.peor
      ? { manda: { id: pedida.fila.id, descripcion: pedida.fila.description, articulo: `CTE DB SI anejo E; ${pedida.fila.article}`, aprovechamiento: Number.isFinite(pedida.peor.u) ? pedida.peor.u : null, comb: pedida.peor.comb, ...(pedida.peor.s !== undefined ? { s: pedida.peor.s } : {}) } }
      : pedida.cumple
        ? {}
        : { manda: { id: "sin-seccion", descripcion: "No queda sección: se ha quemado entera", articulo: "CTE DB SI anejo E", aprovechamiento: null, comb: "" } }),
    residual: { b: Math.round(10 * pedida.residual.b) / 10, h: Math.round(10 * pedida.residual.h) / 10 },
  };
}
