/**
 * Torsión de los pilares (TP): torsión de equilibrio frente a la de compatibilidad, con la J de los
 * pilares de hormigón entera y ×0,1.
 *
 *   bun validacion/tp/marquesina.ts
 *
 * - «marquesina»: un pilar de 40 × 40 y 4 m con una viga de 30 × 50 en voladizo de 3 m en su cabeza; en la
 *   punta, 10 kN horizontales perpendiculares a la viga. El pilar sólo puede equilibrarlos con torsión:
 *   T = 30 kN·m, sea cual sea su J (de equilibrio).
 * - «pórtico»: lo mismo con un segundo pilar a 6 m al otro lado, unido por una viga: el par se reparte
 *   entre la torsión de los pilares y la flexión lateral del pórtico (de compatibilidad).
 * - «excéntrica»: dos pilares de 40 × 40 a 6 m, en una planta sin diafragma, con la viga de 30 × 60
 *   enrasada a una cara (su eje a 5 cm del de los pilares) y 20 kN según la viga en su cabeza: el axil
 *   de la viga, con su excentricidad, da torsión a los pilares (de compatibilidad).
 */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const R = `${import.meta.dirname.replace(/\\/g, "/")}/../../src/`;
const I = (p: string) => import(pathToFileURL(R + p).href);
const { iniciarNucleo } = await I("nucleo/index.ts");
const { compilar } = await I("compilador/compilar.ts");
const { calcular } = await I("motor/calcular.ts");
const { Consultas } = await I("compilador/consultas.ts");
await iniciarNucleo(readFileSync(R + "nucleo/pkg/nucleo_bg.wasm"));
const ok = (r: any) => {
  if (!r.valido) throw Error(JSON.stringify(r.diagnosticos.filter((d: any) => d.severidad === "error")).slice(0, 600));
  return r;
};

function modelo(tipo: "marquesina" | "portico" | "excentrica") {
  const pilares = [{ id: "P1", x: 0, y: 0, desde: "C", hasta: "N1", seccion: "p" }];
  if (tipo !== "marquesina") pilares.push({ id: "P2", x: tipo === "portico" ? -6 : 6, y: 0, desde: "C", hasta: "N1", seccion: "p" });
  const vigas =
    tipo === "marquesina"
      ? [{ id: "V1", planta: "N1", puntos: [[0, 0], [3, 0]], seccion: "v" }]
      : tipo === "portico"
        ? [{ id: "V1", planta: "N1", puntos: [[-6, 0], [0, 0], [3, 0]], seccion: "v" }]
        : [{ id: "V1", planta: "N1", puntos: [[0, 0.05], [6, 0.05]], seccion: "v6" }];
  const cargas =
    tipo === "excentrica"
      ? [{ tipo: "puntual", id: "H", caso: "W", planta: "N1", x: 0, y: 0, F: [20, 0, 0] }]
      : [{ tipo: "puntual", id: "H", caso: "W", planta: "N1", x: 3, y: 0, F: [0, 10, 0] }];
  return {
    plantas: [
      { id: "N1", altura: null, diafragma: "ninguno" },
      { id: "C", altura: 4 },
    ],
    materiales: [{ id: "HA", tipo: "hormigon", fck: 30 }],
    secciones: [
      { id: "p", material: "HA", forma: "rectangular", b: 0.4, h: 0.4 },
      { id: "v", material: "HA", forma: "rectangular", b: 0.3, h: 0.5 },
      { id: "v6", material: "HA", forma: "rectangular", b: 0.3, h: 0.6 },
    ],
    pilares,
    vigas,
    casos: [{ id: "W", accion: { tipo: "Q", psi: "viento" } }],
    cargas,
  };
}

for (const tipo of ["marquesina", "portico", "excentrica"] as const) {
  const fila: string[] = [];
  for (const J of [1, 0.3, 0.2, 0.1, 0.05]) {
    const f = modelo(tipo);
    const op = { modificadores: { pilares: { todos: { A: 2 }, hormigon: { J } }, vigas: { hormigon: { J: 0.1 } } } };
    const c = ok(compilar(f, op));
    const m = ok(calcular(c.modelo));
    const q = new Consultas(f, c, m.casos, op, m.modal);
    const p = ok(q.pilar("P1")).valor[0];
    // T del caso W en la base del tramo: esfuerzos de extremo del caso 0
    const T = Math.abs(p.base.esfuerzos[3]);
    fila.push(`J ×${J}: T = ${Number.isFinite(T) ? T.toFixed(2) : JSON.stringify(Object.keys(p))} kN·m`);
  }
  console.log(`${tipo}: ${fila.join("; ")}`);
}
