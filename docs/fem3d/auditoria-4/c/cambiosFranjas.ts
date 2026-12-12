/** Registro de lo que cambia en la referencia congelada de LI3 con A4-6, A4-12 y A4-13 (antes de regenerarla). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { franjasCongeladas, MODELOS_FRANJAS_LI, type FranjaCongelada } from "../../../../validacion/li/congelar-franjas.ts";
import { nucleo } from "../l4/comun.ts";
await nucleo();
const ref = JSON.parse(readFileSync(join("src", "compilador", "__fixtures__", "congelado-li3.json"), "utf8")) as Record<string, FranjaCongelada[]>;
for (const nombre of MODELOS_FRANJAS_LI) {
  const [a, b] = [ref[nombre]!, franjasCongeladas(nombre)];
  let [iguales, nuevas, quitadas, tipo, valor, peor] = [0, 0, 0, 0, 0, 0];
  const lineas: string[] = [];
  for (const fb of b) {
    const fa = a.find((x) => x.id === fb.id);
    if (!fa) continue;
    const maxF = Math.max(1e-9, ...fa.estaciones.flatMap((e) => e.medios.map((v) => Math.abs(v ?? 0))));
    const clave = (e: { s: number; lado: number }) => `${e.s.toFixed(6)}|${e.lado}`;
    const ma = new Map(fa.estaciones.map((e) => [e.s.toFixed(6), e]));
    for (const e of fb.estaciones) {
      const o = fa.estaciones.find((x) => clave(x) === clave(e)) ?? ma.get(e.s.toFixed(6));
      if (!o) {
        nuevas++;
        if (lineas.length < 6) lineas.push(`    nueva ${fb.id} s = ${e.s.toFixed(3)} (${e.tipo}, ${e.piezas.join(",")}): mx ${e.medios.slice(0, 2).map((v) => v?.toFixed(2)).join(" / ")}`);
        continue;
      }
      const d = Math.max(...e.medios.map((v, i) => Math.abs((v ?? 0) - (o.medios[i] ?? 0)))) / maxF;
      if (o.tipo !== e.tipo || o.lado !== e.lado) tipo++;
      else if (d > 1e-7) {
        valor++;
        peor = Math.max(peor, d);
      } else iguales++;
    }
    for (const e of fa.estaciones) if (!fb.estaciones.some((x) => x.s.toFixed(6) === e.s.toFixed(6))) quitadas++;
  }
  console.log(`${nombre}: ${iguales} iguales, ${nuevas} nuevas, ${quitadas} quitadas, ${tipo} cambian de tipo o de lado, ${valor} cambian de valor (la que más, ${(100 * peor).toFixed(2)} % del mayor momento de su franja)`);
  for (const l of lineas) console.log(l);
}
