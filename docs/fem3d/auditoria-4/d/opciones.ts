/**
 * Lo no mirado (§7), 1: `inclinarModelo` con otras opciones del compilador y otros modelos, y el peso.
 * Por modelo y opción: ¿compila y calcula?, Σ Rz del peso propio frente al esperado de A3 (sin malla),
 * los nudos de las losas en su plano, y el diagnóstico si lo hay.
 *   bun docs/fem3d/auditoria-4/d/opciones.ts
 */
import { compilar } from "../../../../src/compilador/compilar.ts";
import { calcular } from "../../../../src/motor/calcular.ts";
import type { ModeloFisico } from "../../../../src/compilador/fisico.ts";
import { cubierta, cubiertaViguetas, piramide, L } from "../../../../src/pruebas/cubiertas.ts";
import { pesoPropioEsperado, Plantas } from "../../../../src/agente/sensatez.ts";
import { nucleo } from "../l4/comun.ts";
await nucleo();

const reticular = (f: ModeloFisico): ModeloFisico => ({ ...f, losas: f.losas!.map((l) => ({ ...l, espesor: 0.3, reticular: { intereje: 0.8, nervio: 0.12, capa: 0.05, abacosPilares: { lado: 2 } } })) }) as ModeloFisico;
const MODELOS: [string, () => ModeloFisico][] = [
  ["dos aguas 30 %", () => cubierta({ p: 0.3 })],
  ["dos aguas 30 % con vigas", () => cubierta({ p: 0.3, vigas: true })],
  ["dos aguas 30 % con vigas, girada 30°", () => cubierta({ p: 0.3, vigas: true, giro: 30 })],
  ["cuatro aguas 30 % con vigas", () => piramide(0.3, true)],
  ["reticular 30 %", () => reticular(cubierta({ p: 0.3 }))],
  ["reticular 30 % con vigas", () => reticular(cubierta({ p: 0.3, vigas: true }))],
  ["viguetas 30 %", () => cubiertaViguetas({ p: 0.3 })],
  ["viguetas 30 %, según la horizontal", () => cubiertaViguetas({ p: 0.3, direccion: 90 })],
  ["dos aguas 30 % con muro", () => cubierta({ p: 0.3, muro: true })],
];
const OPCIONES: [string, Record<string, unknown>][] = [
  ["por defecto", {}],
  ["planoForjado medio", { planoForjado: "medio" }],
  ["unionLosaViga eje", { unionLosaViga: "eje" }],
  ["rejilla false", { rejilla: false }],
  ["tirasBorde false", { tirasBorde: false }],
  ["refinoEsquinas false", { refinoEsquinas: false }],
  ["h = 0,5", { tamanoMalla: 0.5 }],
  ["zonaRigida 0", { factorZonaRigida: 0 }],
];
console.log("modelo | opción | compila | calcula | ΣRz G (kN) | esperado A3 | dif. | notas");
for (const [nm, hacer] of MODELOS)
  for (const [no, op] of OPCIONES) {
    const f = hacer();
    let fila = `${nm} | ${no}`;
    try {
      const c = compilar(f, op);
      if (!c.valido) {
        console.log(`${fila} | NO | — | — | — | — | ${c.diagnosticos.filter((d) => d.severidad === "error").map((d) => `${d.codigo}: ${d.mensaje.slice(0, 110)}`).join(" · ")}`);
        continue;
      }
      const r = calcular(c.modelo);
      if (!r.valido) {
        console.log(`${fila} | sí | NO | — | — | — | ${r.diagnosticos.map((d) => `${d.codigo}: ${d.mensaje.slice(0, 110)}`).slice(0, 2).join(" · ")}`);
        continue;
      }
      const kG = c.modelo.casos.findIndex((x) => x.id === f.casos.find((y) => y.pesoPropio)!.id);
      let rz = 0;
      for (let n = 0; n < c.modelo.nudos.length; n++) rz += r.casos[kG]!.reacciones[6 * n + 2]!;
      // sólo el peso propio: quitar las cargas del usuario del caso G no hace falta si no las hay
      const cargasG = (f.cargas ?? []).filter((x) => x.caso === f.casos[kG]!.id).length;
      const esp = pesoPropioEsperado(f, new Plantas(f), 0.05, undefined, (op.planoForjado as "medio" | undefined) ?? "superior").reduce((s, x) => s + x.esperado, 0);
      const avisos = c.diagnosticos.filter((d) => d.severidad !== "info").map((d) => d.codigo);
      console.log(`${fila} | sí | sí | ${rz.toFixed(3)} | ${esp.toFixed(3)} | ${(100 * (rz / esp - 1)).toFixed(2)} % | ${cargasG ? `(${cargasG} cargas en G) ` : ""}${[...new Set(avisos)].join(", ")}`);
    } catch (e) {
      console.log(`${fila} | EXCEPCIÓN ${String(e).slice(0, 160)}`);
    }
  }
void L;
