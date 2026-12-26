/** Fase PL, PL1 y PL2: `fem planos` con la CLI de verdad (en Node), con el ejemplo sencillo de la app. */
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { Proyecto } from "../agente/proyecto.ts";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import { dxfLaminas } from "./dxf.ts";
import { negritaTtf, regularTtf } from "./fuentes/arimoTtf.ts";
import { cajetinDePrueba } from "../pruebas/cajetinDePrueba.ts";
import { juegoPlanos } from "./juego.ts";
import { pdfLaminas } from "./pdf.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
let dir = "";
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "fem-pl-"));
  copyFileSync(join(RAIZ, "validacion", "ejemplos", "app", "ejemplo.json"), join(dir, "obra.json"));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** Los pórticos sólo miran la compilación: sin calcular, son los mismos. */
function consultas(p: Proyecto) {
  const c = compilar(p.modelo, p.opciones);
  if (!c.valido) throw new Error("no compila");
  return new Consultas(p.modelo, c, new Array(c.modelo.casos.length) as never, p.opciones ?? {});
}

function fem(...args: string[]) {
  const r = spawnSync("node", [join(RAIZ, "cli", "fem.ts"), "planos", join(dir, "obra.json"), ...args], { encoding: "utf8", cwd: dir, maxBuffer: 1 << 26 });
  return { codigo: r.status, json: JSON.parse(r.stdout) as { ok: boolean; ficheros: { dxf: string; pdf: string }; avisos?: string[]; laminas: { numero: string; titulo: string; borrador?: string[] }[] } };
}

it("escribe el DXF y el PDF de los escritores junto al proyecto, y el de antes queda en .bak", () => {
  const p = JSON.parse(readFileSync(join(dir, "obra.json"), "utf8")) as Proyecto;
  const a = fem();
  expect(a.codigo).toBe(0);
  // Sin armar, todas menos los datos generales son un borrador
  const j = juegoPlanos(p, { consultas: consultas(p), borrador: { "*": ["No hay nada armado ni comprobado."] } });
  expect(a.json.laminas.map((l) => [l.numero, l.titulo, l.borrador ?? []])).toEqual(j.laminas.map((l) => [l.numero, l.titulo, l.borrador]));
  const [dxf, pdf] = [join(dir, "planos", "obra-planos.dxf"), join(dir, "planos", "obra-planos.pdf")];
  expect(readFileSync(dxf, "utf8")).toBe(dxfLaminas(j.laminas));
  expect(readFileSync(pdf).equals(Buffer.from(pdfLaminas(j.laminas, { regularTtf, negritaTtf }, p.nombre ?? "")))).toBe(true);
  expect(existsSync(`${dxf}.bak`)).toBe(false);

  const planta = j.laminas[1]!.planta!;
  const b = fem("--planta", planta, "--formato", "a3");
  expect(b.codigo).toBe(0);
  expect(b.json.laminas.length).toBeGreaterThan(0);
  expect(readFileSync(`${dxf}.bak`, "utf8")).toBe(dxfLaminas(j.laminas));
});

it("con las vigas y las losas armadas salen sus pórticos y sus refuerzos, y con una que no cumple, en borrador", () => {
  const p = JSON.parse(readFileSync(join(dir, "obra.json"), "utf8")) as Proyecto;
  const q = consultas(p);
  const vano = { inferior: { n: 2, diametro: 12 }, superior: { n: 2, diametro: 12 }, cercos: { diametro: 6, separacion: 400 } };
  p.armado = {
    vigas: Object.fromEntries(
      p.modelo.vigas!.map((v) => {
        const r = q.viga(v.id);
        return [v.id, r.valido ? r.valor.vanos.map(() => vano) : []];
      }),
    ),
  };
  const M = { diametro: 10, separacion: 200 };
  p.armado.forjados = Object.fromEntries(p.modelo.losas!.map((l) => [l.id, { base: { "x-inf": M, "x-sup": M, "y-inf": M, "y-sup": M }, refuerzos: [{ armadura: "x-sup", s: [0, 1.5], t: [1, 3], barras: { diametro: 12, separacion: 200 } }] } as never]));
  const ruta = join(dir, "armada.json");
  writeFileSync(ruta, JSON.stringify(p));
  const r = spawnSync("node", [join(RAIZ, "cli", "fem.ts"), "planos", ruta], { encoding: "utf8", cwd: dir, maxBuffer: 1 << 26 });
  const json = JSON.parse(r.stdout) as ReturnType<typeof fem>["json"];
  expect(r.status, r.stdout).toBe(0);
  const suyas = json.laminas.filter((l) => l.titulo.startsWith("Pórticos: "));
  expect(suyas.length).toBeGreaterThan(0);
  expect(json.laminas.filter((l) => l.titulo.endsWith(": refuerzos superiores en X")).length).toBe(p.modelo.losas!.length);
  // Cercos cada 40 cm: más de lo que se admite
  expect(suyas.some((l) => l.borrador?.some((b) => b.startsWith("No cumplen: ")))).toBe(true);
  expect(readFileSync(join(dir, "planos", "armada-planos.dxf"), "utf8")).toContain("EST-ARMADURA");
  // Las de una planta: la lámina que la dibuja, aunque lleve otras
  const planta = p.modelo.plantas[0]!.id;
  const una = JSON.parse(spawnSync("node", [join(RAIZ, "cli", "fem.ts"), "planos", ruta, "--planta", planta], { encoding: "utf8", cwd: dir, maxBuffer: 1 << 26 }).stdout) as typeof json;
  expect(una.laminas.some((l) => l.titulo.startsWith("Pórticos: "))).toBe(true);
  expect(una.laminas.length).toBeLessThan(json.laminas.length);
});

it("con --cajetin, el del DXF; y si no vale, se dice por qué", () => {
  writeFileSync(join(dir, "suyo.dxf"), cajetinDePrueba(1));
  writeFileSync(join(dir, "malo.dxf"), "0\nEOF\n");
  expect(fem("--cajetin", join(dir, "suyo.dxf")).codigo).toBe(0);
  expect(readFileSync(join(dir, "planos", "obra-planos.dxf"), "utf8")).toContain("FORMATO A2");
  for (const f of ["malo.dxf", "no-esta.dxf"]) {
    const r = fem("--cajetin", join(dir, f));
    expect(r.codigo).not.toBe(0);
    expect(JSON.stringify(r.json)).toContain("planos/cajetin");
  }
});

it("una planta, un formato o una escala que no son se dicen", () => {
  for (const mal of [["--planta", "no-existe"], ["--formato", "A7"], ["--escala", "75"]]) {
    const r = fem(...mal);
    expect(r.codigo, mal.join(" ")).not.toBe(0);
    expect(r.json.ok).toBe(false);
  }
});
