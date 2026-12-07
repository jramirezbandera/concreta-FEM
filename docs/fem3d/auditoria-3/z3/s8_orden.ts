import { ejeCombinada, ordenarAlineados, type PilarCombinada } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/combinadas.ts";
const pc = (pilar: string, x: number, y: number): PilarCombinada => ({ pilar, punto: [x, y, 0], giro: 0, cx: 0.4, cy: 0.4, circular: false });
const [A, B, C] = [pc("A", 0, 0), pc("B", 5.5, 1.2), pc("C", 6, 0)];
const r1 = ejeCombinada([A, B, C]);
const r2 = ejeCombinada([C, B, A]);
console.log("A,B,C:", r1.valido ? `válida; B a t=${r1.eje.pilares[1]!.t.toFixed(2)} m del eje` : r1.motivo);
console.log("C,B,A:", r2.valido ? "válida" : r2.motivo);
console.log("ordenarAlineados:", ordenarAlineados([C, B, A]).map((p) => p.pilar).join(","));
// espejo: el mismo dibujo reflejado en x (B cerca del primero por la izquierda)
const m = [pc("A", 0, 0), pc("B", 0.5, 1.2), pc("C", 6, 0)];
const r3 = ejeCombinada(ordenarAlineados(m));
console.log("reflejado (B junto al primero):", r3.valido ? "válida" : r3.motivo);
