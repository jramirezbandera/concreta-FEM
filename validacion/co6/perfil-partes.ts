/**
 * El perfil de CPU de cada parte de Comprobación por separado, sin lo de abrir y calcular (que en el
 * edificio de 7 plantas tapa lo demás):
 *
 *   node --experimental-strip-types validacion/co6/perfil-partes.ts <carpeta> [proyecto.json] [parte[:n] …]
 *
 * Partes: pilares, vigas, losas, muros, zapatas (proponen las n primeras piezas; sin n, todas), y `abrir`
 * y `calcular`. Deja un <parte>.cpuprofile por parte: `perfil.ts --resumen` lo lee.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { Session } from "node:inspector/promises";
import { join } from "node:path";
import { sha256 } from "../../src/compilador/huella.ts";
import { comprobarLosas } from "../../src/comprobaciones/losas.ts";
import { comprobarMuros } from "../../src/comprobaciones/muros.ts";
import { comprobarPilares } from "../../src/comprobaciones/pilares.ts";
import { comprobarVigas } from "../../src/comprobaciones/vigas.ts";
import { comprobarZapatas } from "../../src/comprobaciones/zapatas.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { Sesion } from "../../src/visor/sesion.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
const [carpeta, ...resto] = process.argv.slice(2);
if (!carpeta) throw new Error("falta la carpeta de los perfiles");
mkdirSync(carpeta, { recursive: true });
const fichero = resto.find((x) => x.endsWith(".json")) ?? join(RAIZ, "validacion", "ejemplos", "app", "edificio.json");
const partes = resto.filter((x) => !x.endsWith(".json"));
const WASM = readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm"));
await iniciarNucleo(WASM);
const inspector = new Session();
inspector.connect();
await inspector.post("Profiler.enable");
await inspector.post("Profiler.setSamplingInterval", { interval: 500 });

async function medir<T>(nombre: string, f: () => T | Promise<T>): Promise<T> {
  const perfila = !partes.length || partes.some((p) => p.split(":")[0] === nombre);
  if (perfila) await inspector.post("Profiler.start");
  const [t, c] = [performance.now(), process.cpuUsage()];
  const r = await f();
  const s = ((performance.now() - t) / 1000).toFixed(2);
  // El tiempo de CPU (con el recolector) aguanta mejor que el de reloj una máquina cargada
  const u = process.cpuUsage(c);
  const cpu = ((u.user + u.system) / 1e6).toFixed(2);
  if (perfila) writeFileSync(join(carpeta!, `${nombre}.cpuprofile`), JSON.stringify((await inspector.post("Profiler.stop")).profile));
  console.log(`${nombre.padEnd(10)} ${s.padStart(7)} s   ${cpu.padStart(7)} s de CPU`);
  return r;
}

const texto = readFileSync(fichero, "utf8");
const a = await medir("abrir", () => Sesion.abrir(texto, sha256(new Uint8Array(WASM)), {}));
if (!a.valido) throw new Error("no abre");
const s = a.sesion;
if (!(await medir("calcular", () => s.calcular())).ok) throw new Error("no calcula");
const q = s.q!;
const f = q.fisico;
const COMPROBAR = {
  pilares: (ids?: string[]) => comprobarPilares(q, undefined, s.datosArmado, { ...(ids ? { ids } : {}), proponer: true }),
  vigas: (ids?: string[]) => comprobarVigas(q, undefined, s.datosArmado, { ...(ids ? { ids } : {}), proponer: true }),
  losas: (ids?: string[]) => comprobarLosas(q, undefined, s.datosArmado, { ...(ids ? { ids } : {}), proponer: true }),
  muros: (ids?: string[]) => comprobarMuros(q, undefined, s.datosArmado, { ...(ids ? { ids } : {}), proponer: true }),
  zapatas: (ids?: string[]) => comprobarZapatas(q, undefined, JSON.parse(texto).obra, { ...(ids ? { ids } : {}), proponer: true }),
};
const DE = { pilares: f.pilares, vigas: f.vigas, losas: f.losas, muros: f.muros, zapatas: f.pilares };
for (const p of partes) {
  const [que, n] = p.split(":") as [keyof typeof COMPROBAR, string | undefined];
  if (!(que in COMPROBAR)) continue;
  await medir(que, () => void COMPROBAR[que](n ? (DE[que] ?? []).slice(0, Number(n)).map((x) => x.id) : undefined));
}
