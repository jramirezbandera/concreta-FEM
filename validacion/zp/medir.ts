/**
 * El tiempo de proponer las zapatas (la parte más lenta de Comprobación), con la huella de lo propuesto
 * para comparar antes y después de un cambio.
 *
 *   node --experimental-strip-types validacion/zp/medir.ts [edificio|centradoras] [n]
 *
 * `edificio`: el de 7 plantas de la app con el sismo (las n primeras zapatas, 8 por defecto);
 * `centradoras`: el de 3 × 3 de CO5-j con el sismo y sus zapatas de borde con centradoras.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { leerProyecto } from "../../src/agente/proyecto.ts";
import { compilar } from "../../src/compilador/compilar.ts";
import { Consultas } from "../../src/compilador/consultas.ts";
import { comprobarZapatas } from "../../src/comprobaciones/zapatas.ts";
import { pilaresConZapata } from "../../src/comprobaciones/demandas/zapatas.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { OBRA, ZAPATAS_BORDE } from "../co/medirCentradoras.ts";
import { edificioZapatas } from "../co/modelosZapatas.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));
const caso = process.argv[2] ?? "edificio";
const n = Number(process.argv[3] ?? 8);
/** Compila y calcula, o para con sus diagnósticos. */
function calculado(f: Parameters<typeof compilar>[0], opciones?: Parameters<typeof compilar>[1]): Consultas {
  const c = compilar(f, opciones);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("; "));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("; "));
  return new Consultas(f, c, r.casos, opciones ?? {}, r.modal);
}
let q: Consultas;
let zapatas: Record<string, import("../../src/comprobaciones/armado.ts").Zapata> | undefined;
let obra: import("../../src/agente/obra.ts").ObraProyecto | undefined;
let ids: string[] | undefined;
if (caso === "centradoras") {
  q = calculado(edificioZapatas({ sismo: true }));
  zapatas = ZAPATAS_BORDE;
  obra = OBRA as never;
} else {
  const l = leerProyecto(readFileSync(join(RAIZ, "validacion", "ejemplos", "app", "edificio.json"), "utf8"));
  if (!l.valido) throw new Error("proyecto");
  const p = l.proyecto;
  q = calculado(p.modelo, p.opciones);
  zapatas = p.armado?.zapatas;
  obra = p.obra;
  ids = pilaresConZapata(q).slice(0, n);
}
const huella = (x: unknown) => createHash("sha256").update(JSON.stringify(x, (_k, v) => (typeof v === "number" && !Number.isFinite(v) ? String(v) : v))).digest("hex").slice(0, 16);
{
  const t0 = performance.now();
  const p = comprobarZapatas(q, zapatas, obra, { proponer: true, filas: true, ...(ids ? { ids } : {}) });
  const ms = performance.now() - t0;
  if (!p.valido) throw new Error(JSON.stringify(p.diagnosticos));
  const sinLlamadas = { ...p.valor, resumen: { ...p.valor.resumen, llamadas: 0 }, zapatas: p.valor.zapatas.map((z) => ({ ...z, probados: 0 })) };
  console.log(`${caso} · ${p.valor.zapatas.length} zapatas · ${(ms / 1000).toFixed(2)} s · llamadas ${p.valor.resumen.llamadas} · huella ${huella(sinLlamadas)} · con llamadas ${huella(p.valor)}`);
}
