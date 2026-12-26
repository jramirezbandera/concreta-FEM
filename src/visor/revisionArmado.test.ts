/**
 * CO6 (`docs/fem3d/comprobaciones.md` §8.34): las comprobaciones del armado en el informe de revisión.
 * - `fem revisar` de un proyecto con armado lleva la sección «Comprobaciones del armado», con los
 *   mismos números que `fem comprobar` (cuántas partes cumplen, de cada tipo).
 * - La Revisión de la app da el mismo informe byte a byte: la provisional sale sin ellas (pendiente),
 *   el pedido `revision-armado` las pone al día por turnos y la final es la de `fem revisar`.
 * - Con otro armado, el informe cambia sin recalcular; sin armado, no lleva la sección.
 */
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ejecutar } from "../../cli/ordenes.ts";
import { sha256 } from "../compilador/huella.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import { Atendedor } from "./atender.ts";
import type { DatosRevision } from "./datos.ts";
import type { Pedido } from "./protocolo.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
const WASM = readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm"));

let dir = "";
let proyecto = "";
let at: Atendedor;
let informeCli: { sha256: string; markdown: string };
let resumenCli: Record<string, Record<string, number>>;

const pedir = async <T>(p: Pedido): Promise<T> => {
  const r = await at.atender(p);
  if (!r.ok) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return r.valor as T;
};

beforeAll(async () => {
  await iniciarNucleo(WASM);
  dir = mkdtempSync(join(tmpdir(), "fem-co6-rev-"));
  mkdirSync(dir, { recursive: true });
  proyecto = join(dir, "proyecto.json");
  // El pórtico de la app, con el terreno de la obra: se le propone todo el armado, zapatas incluidas
  copyFileSync(join(RAIZ, "validacion", "ejemplos", "app", "ejemplo.json"), proyecto);
  const a = await ejecutar(["armar", proyecto, "--escribir"]);
  expect(a.codigo, JSON.stringify(a.json)).toBe(0);
  const c = await ejecutar(["comprobar", proyecto, "--todos"]);
  expect(c.codigo, JSON.stringify(c.json)).toBe(0);
  resumenCli = c.json.resumen as typeof resumenCli;
  const r = await ejecutar(["revisar", proyecto]);
  expect(r.codigo, JSON.stringify(r.json)).toBe(0);
  const inf = r.json.informe as { sha256: string; markdown: string };
  informeCli = { sha256: inf.sha256, markdown: readFileSync(inf.markdown, "utf8") };
  at = new Atendedor(sha256(new Uint8Array(WASM)));
  await pedir({ tipo: "abrir", texto: readFileSync(proyecto, "utf8") });
  await pedir({ tipo: "calcular" });
}, 600_000);
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** Las filas de la tabla de resumen de la sección, por su primera columna. */
function resumenInforme(md: string): Map<string, string[]> {
  const sec = md.slice(md.indexOf("## Comprobaciones del armado"));
  const filas = sec
    .split("\n")
    .filter((l) => l.startsWith("| ") && !l.startsWith("| Tipo") && !l.startsWith("| ---"))
    .map((l) => l.split("|").slice(1, -1).map((x) => x.trim()));
  return new Map(filas.map((f) => [f[0]!, f]));
}

describe("CO6: las comprobaciones del armado en el informe de revisión", () => {
  it("fem revisar las lleva, con los números de fem comprobar", () => {
    const md = informeCli.markdown;
    expect(md).toContain("## Comprobaciones del armado");
    expect(md).toMatch(/- Comprobaciones del armado/);
    const t = resumenInforme(md);
    const cuenta = (tipo: string, partes: string, cumplen: string, noCumplen: string) => {
      const f = t.get(tipo);
      expect(f, tipo).toBeDefined();
      expect([f![1], f![2], f![3]], tipo).toEqual([partes, cumplen, noCumplen]);
    };
    cuenta("Pilares (tramos)", String(resumenCli.pilares!.tramos), String(resumenCli.pilares!.cumplen), String(resumenCli.pilares!.noCumplen));
    cuenta("Vigas (vanos)", String(resumenCli.vigas!.vanos), String(resumenCli.vigas!.cumplen), String(resumenCli.vigas!.noCumplen));
    cuenta("Losas", String(resumenCli.losas!.losas), String(resumenCli.losas!.cumplen), String(resumenCli.losas!.noCumplen));
    cuenta("Zapatas", String(resumenCli.zapatas!.zapatas), String(resumenCli.zapatas!.cumplen), String(resumenCli.zapatas!.noCumplen));
  });

  it("la Revisión de la app: la provisional espera por ellas y la final es la de fem revisar", async () => {
    const p0 = await pedir<DatosRevision>({ tipo: "revision", provisional: true });
    expect(p0.pendiente).toBe(true);
    expect(p0.armadoPendiente).toBe(true);
    expect(p0.sha256).not.toBe(informeCli.sha256);
    expect(await pedir({ tipo: "revision-armado" })).toBeNull();
    // Ya están: la provisional sólo espera por el peso propio
    const p1 = await pedir<DatosRevision>({ tipo: "revision", provisional: true });
    expect(p1.armadoPendiente).toBeUndefined();
    const x = await pedir<DatosRevision>({ tipo: "revision" });
    expect(x.pendiente).toBeUndefined();
    expect(x.sha256).toBe(informeCli.sha256);
  }, 600_000);

  it("con otro armado cambia sin recalcular, y sin armado no lleva la sección", async () => {
    const texto = JSON.parse(readFileSync(proyecto, "utf8")) as { armado: ArmadoProyecto };
    const { pilares: _p, ...sinPilares } = texto.armado;
    await pedir({ tipo: "revision-armado", armado: sinPilares });
    const x = await pedir<DatosRevision>({ tipo: "revision", armado: sinPilares });
    expect(x.sha256).not.toBe(informeCli.sha256);
    const tabla = x.documento.find((b) => b.tipo === "tabla" && b.cabecera[0] === "Tipo" && b.cabecera.includes("Sin armado"));
    if (tabla?.tipo !== "tabla") throw new Error("sin tabla de comprobaciones");
    const pilares = tabla.filas.find((f) => f[0] === "Pilares (tramos)")!;
    // Todos los tramos, sin armado
    expect(pilares[4]).toBe(pilares[1]);
    // Sin ningún armado, ni la sección ni la línea del veredicto
    const sin = await pedir<DatosRevision>({ tipo: "revision", armado: {} });
    expect(sin.documento.some((b) => b.tipo === "titulo" && b.texto === "Comprobaciones del armado")).toBe(false);
    // Y el de antes, otra vez el de fem revisar
    expect((await pedir<DatosRevision>({ tipo: "revision" })).sha256).toBe(informeCli.sha256);
  }, 600_000);
});
