import { ejeCombinada, type DemandasCombinada, type PilarCombinada } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/combinadas.ts";

export interface P {
  pilar: string;
  x: number;
  y: number;
  cx?: number;
  cy?: number;
  giro?: number;
}
/** Demandas sintéticas: cada caso base es una "combinación"; cargas[caso][pilar] = [Hx,Hy,N,Mx,My] en ejes de la zapata. */
export function sint(ps: P[], casos: number[][][], op: { geo?: number[][]; elu?: number[][]; sismo?: number[] } = {}): DemandasCombinada {
  const pc: PilarCombinada[] = ps.map((p) => ({ pilar: p.pilar, punto: [p.x, p.y, 0], giro: p.giro ?? 0, cx: p.cx ?? 0.4, cy: p.cy ?? 0.4, circular: false }));
  const ej = ejeCombinada(pc);
  if (!ej.valido) throw new Error(ej.motivo);
  const nb = casos.length;
  const cargas = new Float64Array(casos.flat(2));
  const sismo = op.sismo ?? [];
  const esLineal = (f: Float64Array) => !sismo.some((k) => f[k]);
  const combinar = (v: Float64Array, n: number, f: Float64Array) => {
    const r = new Float64Array(n);
    for (let k = 0; k < f.length; k++) for (let j = 0; j < n; j++) r[j] += f[k]! * v[k * n + j]!;
    return r;
  };
  const partir = (v: Float64Array, n: number, f: Float64Array) => {
    const estatica = new Float64Array(n);
    const sis = new Float64Array(n);
    for (let k = 0; k < f.length; k++)
      for (let j = 0; j < n; j++) {
        if (sismo.includes(k)) sis[j] += Math.abs(f[k]! * v[k * n + j]!);
        else estatica[j] += f[k]! * v[k * n + j]!;
      }
    return { estatica, sismo: sis };
  };
  const q = { sup: { esLineal, partir }, combinar };
  const mk = (l: number[][] | undefined, sit: string, pre: string) => (l ?? []).map((f, i) => ({ id: `${pre}-${i + 1}`, situacion: sit as never, factores: new Float64Array(f) }));
  const uno = [Array.from({ length: nb }, (_, k) => (k === 0 ? 1 : 0))];
  return { id: "ZC", planta: "CIM", eje: ej.eje, nb, cargas, geo: mk(op.geo, "GEO", "GEO"), elu: mk(op.elu ?? uno, "ELU-PT", "ELU"), resultante: null, q: q as never };
}
export const D0 = { fck: 25, fyk: 500, recubrimiento: 50, pesoEspecifico: 18, rozamiento: 0.5, tierras: 0, balasto: 30000, tensionAdmisible: 250 };
export const fmt = (x: number, n = 3) => (Number.isFinite(x) ? x.toFixed(n) : String(x));
export const filas = (c: { filas: { id: string; aprovechamiento: number; estado: string; valor?: string; limite?: string; descripcion: string }[] }, pref = "") =>
  c.filas.filter((f) => f.id.startsWith(pref)).map((f) => `  ${f.id.padEnd(22)} ${fmt(f.aprovechamiento).padStart(8)} ${f.estado.padEnd(5)} ${f.valor ?? ""} | ${f.limite ?? ""} | ${f.descripcion}`).join("\n");
