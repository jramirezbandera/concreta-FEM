/** A4-7, efecto en los mapas: regiones SPR de la cubierta girada con coordenadas exactas y al milímetro. */
import { cubierta } from "../../../../src/pruebas/cubiertas.ts";
import { compilar } from "../../../../src/compilador/compilar.ts";
import { CamposLaminas } from "../../../../src/motor/campos.ts";
import { nucleo } from "../l4/comun.ts";
await nucleo();
for (const giro of [30, 17.3, 45])
  for (const dec of [null, 3]) {
    const f0 = cubierta({ p: 0.3, giro, vigas: true });
    const f = dec === null ? f0 : JSON.parse(JSON.stringify(f0, (k, v) => (typeof v === "number" && k !== "eje1" ? Math.round(v * 1000) / 1000 : v)));
    const c = compilar(f);
    if (!c.valido) throw new Error("no compila");
    const cl = new CamposLaminas(c.modelo);
    const tam = cl.regiones.map((r) => r.laminas.length).sort((a, b) => b - a);
    console.log(`giro ${giro}, ${dec === null ? "exactas" : "al mm"}: ${c.modelo.laminas!.length} láminas, ${tam.length} regiones de flexión (${tam.slice(0, 6).join(", ")}${tam.length > 6 ? ", …" : ""})`);
  }
