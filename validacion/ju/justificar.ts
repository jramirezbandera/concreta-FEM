/**
 * Fase JU (`docs/fem3d/justificacion.md` §2): la justificación de todas las comprobaciones de los pilares, las
 * vigas y el punzonamiento de unos ejemplos de la app, armados enteros, por el worker. Cuenta las que llegan a su número, las que
 * todavía no tienen desarrollo y las que no cuadran (ninguna debería).
 *
 *   node --experimental-strip-types validacion/ju/justificar.ts nucleo vivienda [--tipos=pilares,punzonamiento]
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ArmadoProyecto } from "../../src/agente/armaduraBase.ts";
import { sha256 } from "../../src/compilador/huella.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { Atendedor } from "../../src/visor/atender.ts";
import type { DatosComprobaciones, DatosJustificacion, FichaComprobacion } from "../../src/visor/comprobaciones.ts";
import type { Pedido } from "../../src/visor/protocolo.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
const WASM = readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm"));
await iniciarNucleo(WASM);
type Tipo = "vigas" | "pilares" | "punzonamiento" | "losas" | "muros" | "zapatas" | "encepados" | "escaleras";
const TIPOS = (process.argv.find((x) => x.startsWith("--tipos="))?.slice(8).split(",") ?? ["vigas", "pilares", "punzonamiento", "losas", "muros", "zapatas"]) as Tipo[];
for (const nombre of process.argv.slice(2).filter((x) => !x.startsWith("--"))) {
  const texto = readFileSync(join(RAIZ, "validacion", "ejemplos", "app", `${nombre}.json`), "utf8");
  const a = new Atendedor(sha256(new Uint8Array(WASM)));
  const pedir = async <T>(p: Pedido): Promise<T> => {
    const r = await a.atender(p, () => {});
    if (!r.ok) throw new Error(r.diagnosticos.map((x) => x.mensaje).join(" · "));
    return r.valor as T;
  };
  await pedir({ tipo: "abrir", texto });
  await pedir({ tipo: "calcular" });
  let armado: ArmadoProyecto | undefined = JSON.parse(texto).armado;
  for (const t of TIPOS.flatMap((x) => (x === "punzonamiento" ? (["losas", x] as const) : [x]))) armado = (await pedir<{ armado: ArmadoProyecto }>({ tipo: "armar", tipos: [t], ...(armado ? { armado } : {}), soloSinArmado: true })).armado;
  for (const de of TIPOS) {
    const cuenta = new Map<string, { bien: number; sin: number; mal: number; sinDesglose: number }>();
    let ms = 0;
    let filas = 0;
    const malos: string[] = [];
    for (const p of (await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de, armado })).partes) {
      for (const f of (await pedir<FichaComprobacion>({ tipo: "comprobacion", de, clave: p.clave, armado })).filas) {
        const id = f.id.replace(/^.*\//, "").replace(/^(inf|sup)-(?!apoyos)/, "");
        const c = cuenta.get(id) ?? { bien: 0, sin: 0, mal: 0, sinDesglose: 0 };
        cuenta.set(id, c);
        const t0 = performance.now();
        const r = await a.atender({ tipo: "justificacion", de, clave: p.clave, fila: f, armado }, () => {});
        ms += performance.now() - t0;
        filas++;
        if (!r.ok) {
          c.mal++;
          malos.push(`${p.clave} ${f.id}: ${r.diagnosticos[0]!.mensaje.slice(0, 260)}`);
          continue;
        }
        const j = r.valor as DatosJustificacion;
        if (j.sinDesarrollo) c.sin++;
        else c.bien++;
        if (!j.solicitacion) c.sinDesglose++;
      }
    }
    console.log(`\n${nombre} · ${de}: ${filas} comprobaciones, ${(ms / Math.max(1, filas)).toFixed(1)} ms cada una`);
    console.log("  desarrolladas | sin desarrollo | sin desglose | NO CUADRAN");
    for (const [id, c] of [...cuenta].sort((x, y) => y[1].bien - x[1].bien)) console.log(`  ${String(c.bien).padStart(5)} ${String(c.sin).padStart(5)} ${String(c.sinDesglose).padStart(5)} ${String(c.mal).padStart(5)}  ${id}`);
    for (const m of malos.slice(0, 12)) console.log("  ✗", m);
  }
}
