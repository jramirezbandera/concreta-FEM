/** JU6: `fem justificar` con la CLI de verdad (en Node): el PDF es el de las hojas, y lo que falta, un error claro. */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";

const RAIZ = join(import.meta.dirname, "..", "..");
let dir = "";
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "fem-ju-"));
  // El pórtico de acero: no necesita armado
  writeFileSync(join(dir, "obra.json"), readFileSync(join(RAIZ, "validacion", "ejemplos", "app", "1022.json")));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

interface Json {
  ok: boolean;
  fichero: string;
  paginas: number;
  piezas: { tipo: string; clave: string; cumple: boolean; comprobaciones: number; desarrolladas: { id: string; pasos?: string[]; error?: string }[] }[];
  diagnosticos?: { codigo: string }[];
}
function fem(...args: string[]) {
  const r = spawnSync("node", [join(RAIZ, "cli", "fem.ts"), "justificar", join(dir, "obra.json"), ...args], { encoding: "utf8", cwd: dir, maxBuffer: 1 << 26 });
  return { codigo: r.status, json: JSON.parse(r.stdout) as Json };
}
const paginas = (f: string) => readFileSync(f).toString("latin1").match(/\/Type \/Page\b/g)!.length;

it("la hoja de un pilar, junto al proyecto, y sus pasos en la respuesta", () => {
  const p = JSON.parse(readFileSync(join(dir, "obra.json"), "utf8")) as { modelo: { pilares: { id: string }[]; vigas: { id: string }[] } };
  const pilar = p.modelo.pilares[0]!.id;
  const a = fem(pilar, "--tipo", "pilares", "--pasos");
  expect(a.codigo).toBe(0);
  expect(existsSync(join(dir, "hojas", `obra-${pilar}.pdf`))).toBe(true);
  expect(paginas(join(dir, "hojas", `obra-${pilar}.pdf`))).toBe(a.json.paginas);
  expect(a.json.piezas.length).toBeGreaterThan(0);
  for (const x of a.json.piezas) {
    expect(x.clave.split("/")[0]).toBe(pilar);
    expect(x.desarrolladas.length).toBeGreaterThan(0);
    for (const d of x.desarrolladas) {
      expect(d.error).toBeUndefined();
      expect(d.pasos!.some((t) => / = .+/.test(t))).toBe(true);
      expect(d.pasos!.join("\n")).not.toMatch(/[_^]\{/);
    }
  }

  // Una parte sola, con todas, donde se le diga
  const clave = a.json.piezas[0]!.clave;
  const b = fem(clave, "--tipo", "pilares", "--todas", "--salida", join(dir, "suya.pdf"));
  expect(b.codigo).toBe(0);
  expect(b.json.piezas.map((x) => x.clave)).toEqual([clave]);
  expect(b.json.piezas[0]!.desarrolladas.length).toBeGreaterThanOrEqual(a.json.piezas[0]!.desarrolladas.length);
  expect(b.json.piezas[0]!.desarrolladas[0]!.pasos).toBeUndefined();
  expect(paginas(join(dir, "suya.pdf"))).toBe(b.json.paginas);
}, 120_000);

it("sin piezas, con una que no está o sin un .pdf, lo dice", () => {
  expect(fem().codigo).not.toBe(0);
  const a = fem("NADA");
  expect([a.json.ok, a.json.diagnosticos![0]!.codigo]).toEqual([false, "consulta/no-existe"]);
  expect(fem("NADA", "--tipo", "cosas").json.ok).toBe(false);
}, 120_000);
