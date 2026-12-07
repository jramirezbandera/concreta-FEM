// E6: (a) centradora que va a un pilar de una zapata combinada; (b) viga de atado de verdad, con y sin sismo;
// (c) la zapata excéntrica completa del proyecto cuya propuesta falla: ¿con qué esfuerzos va su viga?
import { consultas, nucleo, n } from "./comun.ts";
import { edificioZapatas } from "D:/PROGRAMACION/Concreta FEM/validacion/co/modelosZapatas.ts";
import { edificioSO } from "D:/PROGRAMACION/Concreta FEM/validacion/so/modelos.ts";
import { OBRA } from "D:/PROGRAMACION/Concreta FEM/validacion/co/medirCentradoras.ts";
import { comprobarZapatas } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/zapatas.ts";
import type { VigaCimentacion, Zapata } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/armado.ts";

await nucleo();
const cual = process.argv[2] ?? "a";
if (cual === "a") {
  const q = consultas(edificioZapatas());
  const zap: Record<string, Zapata> = { P2: { linderos: ["-x"], centradoras: ["P5"] } };
  const sin = comprobarZapatas(q, zap, OBRA, { proponer: true, combinadas: { ZC1: { pilares: ["P5", "P8"] } }, filas: true });
  const ref = comprobarZapatas(q, {}, OBRA, { proponer: true, combinadas: { ZC1: { pilares: ["P5", "P8"] } }, filas: true });
  if (!sin.valido || !ref.valido) throw new Error("x");
  const zc = (r: typeof sin) => (r.valido ? r.valor.combinadas!.map((z) => `${z.id} ${z.texto} aprov ${n(z.aprovechamiento, 4)} cumple ${z.cumple} pend [${z.pendientes.map((p) => p.motivo).join(";")}]`).join() : "");
  console.log("con la centradora P2→P5:", zc(sin));
  console.log("sin ninguna centradora: ", zc(ref));
  console.log("P2:", sin.valor.zapatas.filter((z) => z.pilar === "P2").map((z) => `${z.texto} ${z.cumple} descarga a P5 (geo): ${JSON.stringify(Object.values(z.centradoras[0]?.descarga?.geo ?? {}).flat().reduce((m, x) => [Math.min(m[0]!, x), Math.max(m[1]!, x)], [Infinity, -Infinity]).map((x) => +x.toFixed(1)))}`).join());
  console.log("vigas:", (sin.valor.vigas ?? []).map((v) => `${v.de}→${v.a} ${v.texto} cumple ${v.cumple} [${v.pendientes.map((p) => p.motivo).join(";")}]`).join());
  console.log("avisos:", sin.diagnosticos.map((d) => d.codigo).join(", "));
}
if (cual === "b") {
  for (const sismo of [false, true]) {
    const q = consultas(edificioZapatas(sismo ? { sismo: true } : {}));
    const vigas: Record<string, VigaCimentacion> = { R1: { de: "P1", a: "P2" }, R2: { de: "P5", a: "P2" }, R3: { de: "P1", a: "P5" } };
    const p = comprobarZapatas(q, undefined, OBRA, { proponer: true, vigas, filas: true });
    if (!p.valido) throw new Error("x");
    console.log(`\nsismo ${sismo}`);
    for (const v of p.valor.vigas!) {
      console.log(v.id, `${v.de}→${v.a}`, v.tipo, v.texto, "luz", n(v.luz, 3), "libre", n(v.libre, 3), "N", n(v.axil?.valor, 2), v.axil?.pilar, "aprov", n(v.aprovechamiento, 3), v.cumple, v.pendientes.map((x) => x.motivo).join(";"));
      for (const f of v.filas ?? []) if (/atado|minimos|as-min/.test(f.id)) console.log("    ", f.id, f.valor, "≤", f.limite, n(f.aprovechamiento, 3), f.estado);
    }
    console.log("avisos:", p.diagnosticos.map((d) => `${d.codigo}${d.ids ? ` [${d.ids.join()}]` : ""}`).join(", "));
  }
}
if (cual === "c") {
  const f = edificioSO({ G: 20, Q: 10, W: 130 });
  const q = consultas({ ...f, acciones: { imperfeccion: { aplicar: false }, segundoOrden: { amplificar: false } } });
  const INF = { x: { diametro: 12, separacion: 150 }, y: { diametro: 12, separacion: 150 } };
  const Z: Record<string, Zapata> = { P2: { linderos: ["-x"], centradoras: ["P5"], B: 2.0, L: 2.0, h: 0.5, inferior: INF } };
  for (const proponer of [false, true]) {
    const p = comprobarZapatas(q, Z, OBRA, { proponer, ids: ["P2", "P5"], filas: true });
    if (!p.valido) throw new Error("x");
    console.log(`\nproponer ${proponer}`);
    for (const z of p.valor.zapatas) console.log(z.pilar, z.origen, z.texto, "cumple", z.cumple, "|", z.pendientes.map((x) => x.motivo).join(" ; "));
    for (const v of p.valor.vigas ?? []) console.log(v.id, `${v.de}→${v.a}`, v.origen, v.texto, "V", n(v.cortante, 2), "M", n(v.momento, 2), "aprov", n(v.aprovechamiento, 3), "CUMPLE", v.cumple, "|", v.pendientes.map((x) => x.motivo).join(" ; "));
  }
}
