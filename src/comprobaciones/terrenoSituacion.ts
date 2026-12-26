/**
 * R5 (`docs/fem3d/auditoria-5.md` §13): lo que las zapatas piden al terreno según la situación, y el
 * deslizamiento con el giro alrededor de la vertical.
 *
 * - **F14, la tabla 2.1 del CTE DB SE-C:** el deslizamiento pide γR = 1,5 en la situación persistente
 *   y 1,1 en la extraordinaria (la sísmica); el vuelco, γE,dst/γE,stb = 1,8/0,9 = 2,0 y 1,2/0,9 = 1,33.
 *   El módulo de zapatas de Concreta pone siempre los de la persistente; `filasTerrenoSituacion` le
 *   cambia las filas de una combinación GEO-SIS (sin tocar la copia), y las zapatas propias (corridas,
 *   común) toman `coeficientesTerreno`.
 * - **F19, el par alrededor de la vertical:** lo que el pilar da a la zapata en torno a la vertical sólo
 *   lo puede devolver el rozamiento de la base (las vigas centradoras, si las hay, no se cuentan: del
 *   lado seguro). Con la presión uniforme sobre el área equivalente B*·L* (la de 4.3.1.3, la de la
 *   presión), el par que el rozamiento resiste solo es μ·V·ρ, con ρ la distancia media de esa área a su
 *   centro; con H a la vez, la interacción lineal H/(μ·V) + |Mz|/(μ·V·ρ) ≤ 1/γR, que queda por dentro de
 *   la verdadera (convexa) y es del lado seguro. El par que da H por no pasar por el centro de esa área
 *   no se cuenta, como no lo cuenta el módulo en el deslizamiento (decisión R5-a, por confirmar).
 *
 * Puro: sin IO.
 */
import { toStatus, type CheckRow } from "./concreta/lib/calculations/types.ts";
import { dec } from "./concreta/lib/units/format.ts";

/** CTE DB SE-C, tabla 2.1: el coeficiente del deslizamiento (γR) y el del vuelco (γE,dst/γE,stb). */
export interface CoeficientesTerreno {
  deslizamiento: number;
  vuelco: number;
  /** «1,5», «1,1»… */
  textoDeslizamiento: string;
  textoVuelco: string;
}

const PERSISTENTE: CoeficientesTerreno = { deslizamiento: 1.5, vuelco: 1.8 / 0.9, textoDeslizamiento: "1,5", textoVuelco: "2,0" };
const EXTRAORDINARIA: CoeficientesTerreno = { deslizamiento: 1.1, vuelco: 1.2 / 0.9, textoDeslizamiento: "1,1", textoVuelco: "1,33" };

/**
 * El deslizamiento con la resultante H de lo que empuja de lado y lo que resiste la base, `Rd` = μ·V (la del
 * módulo de zapatas con la misma carga). Es la fila `sliding` del módulo. No se le pide a él: desde la release
 * 261226.0 toma el cortante por direcciones y le suma su momento en la base (Hx·h) al equilibrio de una viga
 * centradora, con los dos sentidos, y aquí ese momento ya va en la carga con el suyo.
 */
export function filaDeslizamiento(H: number, Rd: number): CheckRow {
  const FS = Rd / H;
  const u = PERSISTENTE.deslizamiento / FS;
  return { id: DESLIZAMIENTO, description: `Deslizamiento (FS ≥ ${PERSISTENTE.textoDeslizamiento})`, value: `FS = ${dec(FS, 2)}`, limit: `≥ ${dec(PERSISTENTE.deslizamiento, 2)}`, utilization: u, status: toStatus(u), article: "CTE DB-SE-C 4.2.2.1.2 (tabla 2.1)" };
}

/** Los coeficientes de la situación de una combinación de terreno (GEO o GEO-SIS). */
export const coeficientesTerreno = (situacion: string): CoeficientesTerreno => (situacion === "GEO-SIS" ? EXTRAORDINARIA : PERSISTENTE);

const VUELCO = /^overturn-/;
const DESLIZAMIENTO = "sliding";

/**
 * F14: las filas del módulo de zapatas de una combinación, con los coeficientes de su situación. El
 * módulo da u = FSmín/FS con los de la persistente; en GEO-SIS, u·FSsis/FSmín, con su límite y su
 * estado. Las demás filas, tal cual. Devuelve filas nuevas: las que se le dan pueden estar guardadas.
 */
export function filasTerrenoSituacion(filas: readonly CheckRow[], situacion: string): CheckRow[] {
  if (situacion !== "GEO-SIS") return filas as CheckRow[];
  return filas.map((r) => {
    const vuelco = VUELCO.test(r.id);
    if (!vuelco && r.id !== DESLIZAMIENTO) return r;
    const [antes, ahora, texto] = vuelco ? [PERSISTENTE.vuelco, EXTRAORDINARIA.vuelco, EXTRAORDINARIA.textoVuelco] : [PERSISTENTE.deslizamiento, EXTRAORDINARIA.deslizamiento, EXTRAORDINARIA.textoDeslizamiento];
    const u = (r.utilization * ahora) / antes;
    const viejo = vuelco ? PERSISTENTE.textoVuelco : PERSISTENTE.textoDeslizamiento;
    return {
      ...r,
      utilization: u,
      status: r.status === "neutral" ? r.status : Number.isFinite(u) ? toStatus(u) : "fail",
      description: r.description.replace(`FS ≥ ${viejo}`, `FS ≥ ${texto}, con sismo`),
      ...(r.limit !== undefined ? { limit: `≥ ${texto}` } : {}),
    };
  });
}

/**
 * La distancia media de un rectángulo de a × b a su centro, m: ∫ r dA / A. Con la integral de una
 * esquina, (1/6)·[2pq·d + p³·ln((q + d)/p) + q³·ln((p + d)/q)], d = √(p² + q²), de cada cuarto.
 */
export function distanciaMedia(a: number, b: number): number {
  if (!(a > 0) || !(b > 0)) return 0;
  const [p, q] = [a / 2, b / 2];
  const d = Math.hypot(p, q);
  const esquina = (2 * p * q * d + p ** 3 * Math.log((q + d) / p) + q ** 3 * Math.log((p + d) / q)) / 6;
  return (4 * esquina) / (a * b);
}

/** F19: el deslizamiento con el giro alrededor de la vertical, por el rozamiento de la base. */
export interface DeslizamientoGiro {
  /** γR·(H/Rd + |Mz|/(Rd·ρ)). */
  aprovechamiento: number;
  /** μ·V, kN. */
  Rd: number;
  /** m. */
  rho: number;
  valor: string;
  limite: string;
}

const n1 = (x: number) => x.toFixed(1).replace(".", ",");
const n2 = (x: number) => x.toFixed(2).replace(".", ",");

/**
 * F19: `Rd`, μ·V (el rozamiento de la base con la carga vertical característica y los pesos); `Beq` ×
 * `Leq`, el área equivalente sobre la que se reparte; H y Mz, característicos.
 */
export function deslizamientoGiro(H: number, Mz: number, Rd: number, Beq: number, Leq: number, situacion: string): DeslizamientoGiro {
  const g = coeficientesTerreno(situacion);
  const rho = distanciaMedia(Beq, Leq);
  const u = Rd > 0 && rho > 0 ? g.deslizamiento * (Math.abs(H) / Rd + Math.abs(Mz) / (Rd * rho)) : Infinity;
  return {
    aprovechamiento: u,
    Rd,
    rho,
    valor: `H = ${n1(Math.abs(H))} kN · Mz = ${n1(Math.abs(Mz))} kN·m`,
    limite: `H/(μ·V) + Mz/(μ·V·ρ) ≤ 1/${g.textoDeslizamiento} (μ·V = ${n1(Rd)} kN, ρ = ${n2(rho)} m)`,
  };
}
