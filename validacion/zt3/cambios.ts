/**
 * Fase ZT3: lo que cambia en la referencia congelada de ZT2 al comprobar la zapata a lo largo del muro. Se
 * lanza antes de regenerarla (`validacion/zt/congelar.ts`).
 *   bun validacion/zt3/cambios.ts   (> out_cambios.txt)
 */
import { readFileSync } from "node:fs";
import { iniciar } from "../zt/comun.ts";
import { referenciaZT2, type ReferenciaZT2 } from "../zt/congelar.ts";

await iniciar();
const antes = JSON.parse(readFileSync(`${import.meta.dirname}/../../src/comprobaciones/__fixtures__/congelado-zt2.json`, "utf8")) as Record<string, ReferenciaZT2>;
let otras = 0;
for (const [n, a] of Object.entries(antes)) {
  const b = referenciaZT2(n);
  const { zapatas: za, ...ra } = a;
  const { zapatas: zb, ...rb } = b;
  const cerca = (x: unknown, y: unknown): boolean => (typeof x === "number" && typeof y === "number" ? Math.abs(x - y) <= 1e-6 * Math.max(1, Math.abs(y)) : x && y && typeof x === "object" && typeof y === "object" ? Object.keys({ ...x, ...y }).every((k) => cerca((x as never)[k], (y as never)[k])) : x === y);
  if (!cerca(ra, rb)) console.log(`${n}: CAMBIA EL MODELO O LOS AVISOS`);
  za.forEach((x, i) => {
    const y = zb[i]!;
    const de = (z: typeof x) => new Map(z.filas.map((f) => [f[0], f]));
    const [fa, fb] = [de(x), de(y)];
    const fuera = [...fa.keys()].filter((k) => !fb.has(k));
    const nuevas = [...fb.values()].filter((f) => !fa.has(f[0]));
    for (const [k, f] of fa) if (fb.has(k) && !(cerca(f[1], fb.get(k)![1]) && f[2] === fb.get(k)![2])) otras++;
    if (fuera.length || nuevas.length || x.cumple !== y.cumple) console.log(`${n} · ${x.id}: ${x.cumple ? "cumplía" : "no cumplía"} y ${y.cumple ? "cumple" : "NO CUMPLE"}; fuera ${fuera.join(", ") || "—"}; nuevas ${nuevas.map((f) => `${f[0]} ${f[1]?.toFixed(2)} ${f[2]}`).join(", ")}`);
  });
}
console.log(`Filas de antes con otro valor o estado: ${otras}`);
