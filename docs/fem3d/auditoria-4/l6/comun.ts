/**
 * Auditoría 4, parcela L6: lo común a los scripts (núcleo, compilar + calcular + Consultas, modelos).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compilar, type ResultadoCompilacion } from "../../../../src/compilador/compilar.ts";
import { Consultas } from "../../../../src/compilador/consultas.ts";
import type { ModeloFisico, Vec2 } from "../../../../src/compilador/fisico.ts";
import { calcular } from "../../../../src/motor/calcular.ts";
import { iniciarNucleo } from "../../../../src/nucleo/index.ts";
import { cubierta, L, e } from "../../../../src/pruebas/cubiertas.ts";

export async function nucleo(): Promise<void> {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
}

export type Valido = Extract<ResultadoCompilacion, { valido: true }>;

export interface Resuelto {
  f: ModeloFisico;
  r: Valido;
  res: Extract<ReturnType<typeof calcular>, { valido: true }>;
  q: Consultas;
}

/** Compila y calcula; lanza con los diagnósticos si algo no vale. `avisos` imprime los que no son info. */
export function resolver(f: ModeloFisico, op: Record<string, unknown> = {}, avisos = false): Resuelto {
  const r = compilar(f, op);
  if (!r.valido) throw new Error("NO COMPILA: " + r.diagnosticos.filter((d) => d.severidad === "error").map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
  if (avisos) for (const d of r.diagnosticos) if (d.severidad !== "info") console.log(`   [${d.severidad}] ${d.codigo}: ${d.mensaje.slice(0, 260)}`);
  const res = calcular(r.modelo);
  if (!res.valido) throw new Error("NO CALCULA: " + res.diagnosticos.map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
  const q = new Consultas(f, r, res.casos as never, op, res.modal);
  return { f, r, res, q };
}

export const f2 = (x: number, d = 2): string => (Number.isFinite(x) ? x.toFixed(d) : String(x));
export const pct = (a: number, b: number): string => (b !== 0 ? `${(100 * (a / b - 1)).toFixed(1)} %` : "—");

export { L, e };

export interface OpcionesEdificio {
  /** Pendiente de los faldones de la cubierta (0: horizontal, con su diafragma). */
  p?: number;
  /** Plantas horizontales bajo la cubierta. */
  plantas?: number;
  vigas?: boolean;
  /** Altura de planta, m. */
  h?: number;
  /** Lo que sube la cota de la planta de la cubierta (para comparar con la cubierta horizontal en la cota media). */
  subeCubierta?: number;
  viento?: boolean;
  sismo?: boolean;
  /** Muro hastial en y = 0 (de x = 0 a x = 12), de la cimentación a la cubierta. */
  hastial?: boolean;
  /** Carga muerta de la cubierta y de los forjados, kN/m². */
  cm?: number;
  giro?: number;
  imperfeccion?: boolean;
  so?: boolean;
  espesorCubierta?: number;
}

/**
 * Un edificio de 12 × 12 m sobre nueve pilares (los de `cubierta()`), con `plantas` forjados horizontales
 * y encima la cubierta a dos aguas (cumbrera en x = 6) con pendiente p. Plantas: C (cubierta), F<n>…F1, N0.
 */
export function edificio(o: OpcionesEdificio = {}): ModeloFisico {
  const p = o.p ?? 0;
  const np = o.plantas ?? 1;
  const h = o.h ?? 3;
  const base = cubierta({ p, vigas: o.vigas, accionCM: "G", giro: o.giro });
  const a = ((o.giro ?? 0) * Math.PI) / 180;
  const [c, s] = [Math.round(Math.cos(a) * 1e12) / 1e12, Math.round(Math.sin(a) * 1e12) / 1e12];
  const T = ([x, y]: Vec2): Vec2 => [c * x - s * y, s * x + c * y];
  const ids = Array.from({ length: np }, (_, i) => `F${np - i}`);
  const cont = ([[-e, -e], [2 * L + e, -e], [2 * L + e, 2 * L + e], [-e, 2 * L + e]] as Vec2[]).map(T);
  const cm = o.cm ?? 1.5;
  const f = {
    ...base,
    plantas: [{ id: "C", altura: null }, ...ids.map((id, i) => ({ id, altura: i === 0 ? h + (o.subeCubierta ?? 0) : h })), { id: "N0", altura: h }],
    pilares: base.pilares!.map((q) => ({ ...q, hasta: "C" })),
    vigas: base.vigas?.flatMap((v) => [{ ...v, planta: "C" }, ...ids.map((id) => ({ ...v, id: `${v.id}-${id}`, planta: id }))]),
    losas: [
      ...base.losas!.map((l) => ({ ...l, planta: "C", ...(o.espesorCubierta ? { espesor: o.espesorCubierta } : {}) })),
      ...ids.map((id) => ({ id: `L-${id}`, planta: id, material: "H", espesor: 0.25, eje1: o.giro ?? 0, contorno: cont })),
    ],
    ...(o.hastial ? { muros: [{ id: "M", puntos: [T([0, 0]), T([2 * L, 0])], desde: "N0", hasta: "C", espesor: 0.25, material: "H" }] } : {}),
    casos: [
      { id: "G", pesoPropio: true, accion: { tipo: "G" } },
      { id: "CM", accion: { tipo: "G" } },
      { id: "Q", accion: { tipo: "Q", psi: "uso-A" } },
    ],
    cargas: [
      ...["A", "B"].map((l) => ({ tipo: "superficie", id: `cm-${l}`, caso: "CM", planta: "C", losa: l, q: [0, 0, -cm] })),
      ...ids.map((id) => ({ tipo: "superficie", id: `cm-${id}`, caso: "CM", planta: id, losa: `L-${id}`, q: [0, 0, -cm] })),
      ...ids.map((id) => ({ tipo: "superficie", id: `q-${id}`, caso: "Q", planta: id, losa: `L-${id}`, q: [0, 0, -2] })),
    ],
    acciones: {
      emplazamiento: { ine: "04013", altitud: 20 },
      ...(o.viento ? { viento: { aspereza: "IV" } } : {}),
      ...(o.sismo ? { sismo: { terreno: "II", mu: 2 } } : {}),
      ...(o.imperfeccion === false ? { imperfeccion: { aplicar: false } } : {}),
      ...(o.so === false ? { segundoOrden: { amplificar: false } } : {}),
    },
  };
  if (o.hastial) {
    // sin los pilares que pisa el muro
    f.pilares = f.pilares.filter((q) => !["P1", "P2", "P3"].includes(q.id));
  }
  return f as unknown as ModeloFisico;
}

/** Suma de reacciones de un caso: [Fx, Fy, Fz, Mx, My, Mz] respecto al origen. */
export function reaccion(x: Resuelto, kc: number): number[] {
  const R = [0, 0, 0, 0, 0, 0];
  const c = x.res.casos[kc]!;
  x.r.modelo.nudos.forEach((nd, n) => {
    const [fx, fy, fz, mx, my, mz] = [0, 1, 2, 3, 4, 5].map((k) => c.reacciones[6 * n + k]!) as [number, number, number, number, number, number];
    R[0] += fx;
    R[1] += fy;
    R[2] += fz;
    R[3] += mx + nd.y * fz - nd.z * fy;
    R[4] += my + nd.z * fx - nd.x * fz;
    R[5] += mz + nd.x * fy - nd.y * fx;
  });
  return R;
}
