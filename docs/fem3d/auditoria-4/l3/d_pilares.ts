/**
 * L3, «las estaciones de cara de los pilares bajo una losa inclinada».
 *
 * (1) La cubierta a dos aguas de la fase (sin vigas y con ellas): las estaciones de las franjas que tocan
 *     el pilar bajo la cumbrera (P5, de dos losas) y el de esquina de cumbrera (P2), en las dos direcciones
 *     y en los dos faldones, con sus avisos.
 * (2) Un faldón a un agua de 12 × 12 m sobre nueve pilares (pendiente según x): el metro del pilar central
 *     P5 en la dirección 2 (franjas según la horizontal: la ventana va según la pendiente). La ventana es
 *     de 1 m EN PLANTA: en la losa mide 1/cos θ. Se compara con la ventana de 1 m real (ancho = cos θ).
 */
import type { ModeloFisico } from "../../../../src/compilador/fisico.ts";
import { cubierta } from "../../../../src/pruebas/cubiertas.ts";
import { nucleo, resolver, tabla } from "./comun.ts";

await nucleo();

console.log("(1) Cubierta a dos aguas, p = 30 %, h = 0,75: estaciones de cara o de apoyo junto a P5 (6; 6) y P2 (6; 0)");
for (const vigas of [false, true]) {
  const R = resolver(cubierta({ p: 0.3, vigas }), { tamanoMalla: 0.75 });
  const filas: (string | number)[][] = [];
  for (const losa of ["A", "B"])
    for (const dir of [1, 2] as const)
      for (const x of R.ef.franjas(losa).filter((q) => q.direccion === dir)) {
        const r = R.ef.estaciones(x.id)!;
        const junto = r.estaciones.filter((e) => e.tipo !== "paso" && (e.piezas.includes("P5") || e.piezas.includes("P2") || (Math.abs(e.punto[0] - 6) < 0.5 && (Math.abs(e.punto[1] - 6) < 0.6 || Math.abs(e.punto[1]) < 0.6))));
        for (const e of junto)
          filas.push([x.id, e.tipo, e.s, e.lado, e.piezas.join("+"), e.valido ? "sí" : "NO", e.anchoEnLosa, e.ventana ? `${e.ventana[0].toFixed(2)}–${e.ventana[1].toFixed(2)}` : "", e.medios[0]!, e.axiles?.[0] ?? NaN, e.distanciaMuestras, e.diagnosticos.map((d) => d.codigo).join(",")]);
        const dg = r.diagnosticos.filter((d) => /P5|P2/.test(d.mensaje)).map((d) => d.codigo);
        if (dg.length) filas.push([x.id, "(franja)", "", "", "", "", "", "", "", "", "", dg.join(",")]);
      }
  console.log(vigas ? "  con vigas:" : "  sin vigas:");
  tabla(["franja", "tipo", "s", "lado", "piezas", "válida", "ancho en losa", "ventana", "mx (G)", "n (G)", "d muestras", "diagnósticos"], filas);
}

console.log("\n(2) Faldón a un agua sobre nueve pilares: el metro de P5 con la ventana en planta (ancho 1) y real (ancho = cos θ)");
function faldon(p: number): ModeloFisico {
  const e = 0.15;
  const ejes = [0, 6, 12];
  return {
    plantas: [{ id: "N1", altura: null, diafragma: "ninguno" }, { id: "N0", altura: 3 }],
    materiales: [{ id: "H", tipo: "hormigon", fck: 25 }],
    secciones: [{ id: "p", material: "H", forma: "rectangular", b: 0.3, h: 0.3 }],
    pilares: ejes.flatMap((y, j) => ejes.map((x, i) => ({ id: `P${3 * j + i + 1}`, x, y, desde: "N0", hasta: "N1", seccion: "p" }))),
    losas: [{ id: "F", planta: "N1", material: "H", espesor: 0.25, contorno: [[-e, -e], [12 + e, -e], [12 + e, 12 + e], [-e, 12 + e]], ...(p ? { plano: [{ x: 0, y: 0 }, { x: 12, y: 0, dz: 12 * p }] } : {}) }],
    casos: [{ id: "G", pesoPropio: true }, { id: "CM" }],
    cargas: [{ tipo: "superficie", id: "cm", caso: "CM", planta: "N1", losa: "F", q: [0, 0, -5], medida: "real" }],
  } as ModeloFisico;
}
const filas: (string | number)[][] = [];
for (const h of [0.75, 0.375])
  for (const p of [0, 0.3, 0.6, 1.0]) {
    const cos = 1 / Math.hypot(1, p);
    const fila: (string | number)[] = [h, `${p * 100} %`];
    for (const ancho of [1, cos]) {
      const R = resolver(faldon(p), { tamanoMalla: h }, { ancho });
      const k = 1;
      for (const dir of [2, 1] as const) {
        // la franja que toca P5 y su estación de cara (lado −1)
        let mejor: { mx: number; b: number; n: number } | null = null;
        for (const x of R.ef.franjas("F").filter((q) => q.direccion === dir)) {
          const e = R.ef.estaciones(x.id)!.estaciones.find((q) => q.tipo === "cara" && q.piezas.includes("P5") && q.lado === -1 && q.valido);
          if (e && (!mejor || e.medios[3 * k]! < mejor.mx)) mejor = { mx: e.medios[3 * k]!, b: e.anchoEnLosa, n: e.axiles?.[k] ?? 0 };
        }
        fila.push(mejor ? mejor.b : NaN, mejor ? mejor.mx : NaN);
      }
    }
    // dirección 2: [2] ancho, [3] mx con ancho 1; [6], [7] con ancho cos
    fila.push(`${(((fila[3] as number) / (fila[7] as number) - 1) * 100).toFixed(1)} %`);
    filas.push(fila);
  }
tabla(["h", "p", "dir 2: ventana real (ancho 1)", "mx", "dir 1: ventana", "mx", "dir 2: ventana real (ancho cos θ)", "mx", "dir 1: ventana", "mx", "dir 2: planta/real − 1"], filas);
