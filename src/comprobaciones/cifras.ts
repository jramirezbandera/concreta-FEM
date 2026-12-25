/**
 * JU1 (`docs/fem3d/justificacion.md`): lo que se solicita y lo que se resiste en una fila de los módulos,
 * escritos con su unidad. Son los dos números de los que sale su aprovechamiento.
 */
import type { CheckRow } from "./concreta/lib/calculations/types.ts";

/** Lo solicitado (o el valor de una regla) y su límite. */
export interface Cifras {
  valor?: string;
  limite?: string;
}

const UNIDAD: Record<string, string> = { moment: "kN·m", force: "kN", momentPerLength: "kN·m/m", soilPressure: "kPa", stress: "MPa", linearLoad: "kN/m" };
const num = (x: number) => (Number.isFinite(x) ? (Math.abs(x) >= 100 ? x.toFixed(0) : x.toFixed(Math.abs(x) >= 10 ? 1 : 2)).replace(".", ",") : "∞");
const una = (texto: string | undefined, x: number | undefined, qty: string | undefined, sufijo = ""): string | undefined =>
  texto ?? (x === undefined ? undefined : `${num(x)}${qty ? ` ${UNIDAD[qty] ?? ""}${UNIDAD[qty] ? sufijo : ""}`.trimEnd() : ""}`);

export const valorDe = (r: CheckRow): string | undefined => una(r.value ?? r.valueStr, r.valueNum, r.valueQty);
export const limiteDe = (r: CheckRow): string | undefined => una(r.limit ?? r.limitStr, r.limitNum, r.limitQty);

/** Las dos cifras de una fila; las que no tiene, no van. `sufijo`: lo que sigue a la unidad («/m» en una losa maciza). */
export function cifrasDe(r: CheckRow | undefined, sufijo = ""): Cifras {
  if (!r) return {};
  const [valor, limite] = [una(r.value ?? r.valueStr, r.valueNum, r.valueQty, sufijo), una(r.limit ?? r.limitStr, r.limitNum, r.limitQty, sufijo)];
  return { ...(valor ? { valor } : {}), ...(limite && limite !== "—" ? { limite } : {}) };
}
