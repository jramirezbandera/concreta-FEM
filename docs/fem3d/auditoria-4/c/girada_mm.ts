/** A4-7: la cubierta a dos aguas girada, con las coordenadas redondeadas: ¿compila y calcula? */
import { cubierta } from "../../../../src/pruebas/cubiertas.ts";
import { compilar } from "../../../../src/compilador/compilar.ts";
import { calcular } from "../../../../src/motor/calcular.ts";
import { nucleo } from "../l4/comun.ts";
await nucleo();
for (const giro of [30, 17.3, 45])
  for (const dec of [3, 4, 6]) {
    const k = 10 ** dec;
    const txt = JSON.stringify(cubierta({ p: 0.3, giro, vigas: true }), (key, v) => (typeof v === "number" && key !== "eje1" ? Math.round(v * k) / k : v));
    const f = JSON.parse(txt);
    const c = compilar(f);
    if (!c.valido) {
      console.log(`giro ${giro}, ${dec} decimales: NO compila: ${c.diagnosticos.filter((d) => d.severidad === "error").map((d) => `${d.codigo}: ${d.mensaje.slice(0, 150)}`).join(" | ")}`);
      continue;
    }
    const r = calcular(c.modelo);
    const rz = r.valido ? r.casos[0]!.reacciones.reduce((a, v, i) => a + (i % 6 === 2 ? v : 0), 0) : NaN;
    console.log(`giro ${giro}, ${dec} decimales: compila; calcula ${r.valido}${r.valido ? `, ΣRz = ${rz.toFixed(3)} kN` : `: ${r.diagnosticos.map((d) => `${d.codigo}: ${d.mensaje.slice(0, 120)}`).slice(0, 2).join(" | ")}`}`);
  }
