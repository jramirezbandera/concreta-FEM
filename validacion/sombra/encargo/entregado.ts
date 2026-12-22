/**
 * Los modelos 01, 02 y 03 tal como se calcularon en CYPECAD (entrega del 2026-12-21), que no son del todo
 * los del encargo (`modelos.ts`). Lo que cambia, leído de sus listados y de sus DWG:
 *
 * - los tres: hormigón HA-30, y no HA-25 (en el 03 no cambia nada más);
 * - 01: los ábacos (bordes en 1,733 / 3,773 / 8,213 / 10,253, por los nudos y los casetones del DWG) y
 *   la retícula de los nervios (0,233; 0,234);
 * - 02: todas las plantas de 3 m (la primera iba a 4); pilares con punto fijo en la cara de fuera (el
 *   encargo los centraba); las vigas de fachada, enrasadas por fuera (su eje a 5 cm del de replanteo);
 *   aspereza I, y no IV; los anchos de banda, cambiados entre X e Y (16,30 m en el viento X); forjado de
 *   3,84 kN/m². La tensión admisible con sismo de las zapatas, 0,30 MPa (no entra en el análisis).
 *
 *   bun validacion/sombra/encargo/entregado.ts     escribe `.datos/e-<variante>/proyecto.json`
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ModeloFisico, Pilar, Vec2, Viga } from "../../../src/compilador/fisico.ts";
import { coeficientesEolicos } from "../../../src/normas/cteViento.ts";
import { MODELOS } from "./modelos.ts";

type Editable<T> = { -readonly [K in keyof T]: T[K] };
const R = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const ha30 = <T>(m: T): T => JSON.parse(JSON.stringify(m).replaceAll("HA-25", "HA-30").replaceAll('"fck":25', '"fck":30')) as T;

function reticular(v: "01a" | "01b" | "01c") {
  const p = ha30(MODELOS[v]!());
  const M = 0.5;
  const b: [number, number][] = [[-M, 1.733], [3.773, 8.213], [10.253, 12 + M]];
  const abacos = b.flatMap(([y0, y1]) => b.map(([x0, x1]) => R(x0, y0, x1, y1)));
  for (const l of p.modelo.losas!) Object.assign(l.reticular!, { abacos, paso: [0.233, 0.234] });
  return p;
}

const FIJO: Record<string, [string, number, number]> = {
  P1: ["esquina-inferior-izquierda", -0.2, -0.2], P2: ["mitad-inferior", 5, -0.2], P3: ["mitad-inferior", 11.5, -0.2], P4: ["esquina-inferior-derecha", 16.2, -0.2],
  P5: ["mitad-izquierda", -0.2, 5.5], P6: ["centro", 5, 5.5], P7: ["centro", 11.5, 5.5], P8: ["mitad-derecha", 16.2, 5.5],
  P9: ["esquina-superior-izquierda", -0.2, 10.7], P10: ["mitad-superior", 5, 10.7], P11: ["mitad-superior", 11.5, 10.7], P12: ["esquina-superior-derecha", 16.2, 10.7],
};

function porticos(m2: number | null) {
  const p = ha30(MODELOS["02"]!());
  const m = p.modelo as Editable<ModeloFisico>;
  const eje = ([x, y]: Vec2): Vec2 => [x === 0 ? -0.05 : x === 16 ? 16.05 : x, y === 0 ? -0.05 : y === 10.5 ? 10.55 : y];
  m.plantas = m.plantas.map((q) => (q.id === "CIM" ? { ...q, altura: 3 } : q));
  m.pilares = m.pilares!.map((q) => ({ ...q, x: FIJO[q.id]![1], y: FIJO[q.id]![2], fijo: FIJO[q.id]![0] }) as Pilar);
  m.vigas = m.vigas!.map((q) => ({ ...q, puntos: (q.puntos as Vec2[]).map(eje) }) as Viga);
  m.panos = m.panos!.map((q) => ({ ...q, contorno: (q.contorno as Vec2[]).map(eje), pp: 3.84 }));
  // El viento con la fuerza por planta de CYPECAD: su ancho y su esbeltez, sobre los coeficientes del
  // motor (que toma la esbeltez de las dimensiones del modelo, 16,4 × 10,9 m)
  const banda: Record<string, number> = { F5: 1.5, F4: 3, F3: 3, F2: 3, F1: 3 };
  const cpcs = (h: number, d: number) => { const { cp, cs } = coeficientesEolicos(h / d); return cp - cs; };
  const fx = (16.3 * cpcs(15, 10.8)) / cpcs(15, 16.4);
  const fy = (10.8 * cpcs(15, 16.3)) / cpcs(15, 10.9);
  m.acciones = {
    viento: { zona: "A", aspereza: "I", fachadas: Object.entries(banda).map(([planta, h]) => ({ planta, x: fx * h, y: fy * h })) },
    sismo: { ab: 0.11, K: 1, terreno: "II", mu: 2, regla: "cqc", excentricidad: 0 },
    segundoOrden: m2 === null ? { amplificar: false } : { multiplicadorDesplazamientos: m2 },
  } as unknown as ModeloFisico["acciones"];
  return p;
}

export const ENTREGADOS = {
  "01A": () => reticular("01a"),
  "01B": () => reticular("01b"),
  "01C": () => reticular("01c"),
  "02A": () => porticos(null),
  "02B": () => porticos(2),
  "03": () => ha30(MODELOS["03"]!()),
} as const;

if (import.meta.main) {
  for (const [v, f] of Object.entries(ENTREGADOS)) {
    const dir = join(import.meta.dirname, ".datos", `e-${v}`);
    mkdirSync(dir, { recursive: true });
    const p = f() as { nombre: string; modelo: ModeloFisico };
    // CYPECAD no aplica la imperfección global en hormigón (`decisiones-por-confirmar.md`)
    const m = p.modelo as unknown as { acciones?: Record<string, unknown> };
    m.acciones = { ...(m.acciones ?? { segundoOrden: { amplificar: false } }), imperfeccion: { aplicar: false } };
    writeFileSync(join(dir, "proyecto.json"), JSON.stringify({ esquema: "concreta-fem/proyecto@1", ...p, nombre: `${p.nombre}, como se entregó (${v})` }, null, 2) + "\n");
  }
}
