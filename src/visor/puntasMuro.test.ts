/**
 * CO4-9 (`docs/fem3d/comprobaciones.md` §8.63): las puntas de los muros en Comprobación · Punzonamiento, con
 * el muestrario de la app: la tabla, la ficha, la planta y el 3D, con los números de `comprobarPunzonamientos`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, expect, it } from "vitest";
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { Escena } from "../agente/render/escena.ts";
import { sha256 } from "../compilador/huella.ts";
import { comprobarPunzonamientos } from "../comprobaciones/punzonamiento.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { Atendedor } from "./atender.ts";
import type { DatosArmar, DatosComprobaciones, FichaComprobacion } from "./comprobaciones.ts";
import type { Diagramas3D } from "./diagramas3d.ts";
import type { Pedido } from "./protocolo.ts";
import type { Sesion } from "./sesion.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
let at: Atendedor;
let s: Sesion;
let armado: ArmadoProyecto;
const pedir = async <T>(p: object): Promise<T> => {
  const r = await at.atender(p as Pedido);
  if (!r.ok) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return r.valor as T;
};

beforeAll(async () => {
  const wasm = readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm"));
  await iniciarNucleo(wasm);
  at = new Atendedor(sha256(new Uint8Array(wasm)));
  await pedir({ tipo: "abrir", texto: readFileSync(join(RAIZ, "validacion", "ejemplos", "app", "muestrario.json"), "utf8") });
  await pedir({ tipo: "calcular" });
  s = (at as unknown as { sesion: Sesion }).sesion;
  armado = (await pedir<DatosArmar>({ tipo: "armar", tipos: ["losas", "punzonamiento"] })).armado;
}, 120_000);

it("la tabla y la ficha llevan las puntas detrás de los pilares, con sus números", async () => {
  const d = await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de: "punzonamiento", armado });
  const mias = d.partes.filter((p) => p.pieza.startsWith("M2:"));
  expect(mias.map((p) => [p.clave, p.parte])).toEqual([
    ["M2:inicio/PL1", "PL1 · L2 · punta de muro"],
    ["M2:inicio/PB", "PB · L1 · punta de muro"],
    ["M2:fin/PL1", "PL1 · L2 · punta de muro"],
    ["M2:fin/PB", "PB · L1 · punta de muro"],
  ]);
  const r = comprobarPunzonamientos(s.q!, armado.forjados, armado.punzonamiento, s.datosArmado, { ids: ["M2"] });
  if (!r.valido) throw new Error("comprobar");
  for (const p of r.valor.pilares) expect(mias.find((x) => x.clave === `${p.pilar}/${p.planta}`)!.aprovechamiento).toBe(p.aprovechamiento);
  expect(mias.every((p) => p.cumple)).toBe(true);
  const f = await pedir<FichaComprobacion>({ tipo: "comprobacion", de: "punzonamiento", clave: "M2:inicio/PL1", armado });
  expect(f.geometria).toMatchObject({ tipo: "punzonamiento", punta: { muro: "M2", punto: [13.4, 7], u: [0, 1], espesor: 0.25, lado: 0.25 } });
  expect(f.hipotesis!.length).toBeGreaterThan(5);
});

it("la planta la dibuja con su perímetro, y un clic en ella la elige; el 3D, también", async () => {
  for (const dibujo of ["armado", undefined]) {
    const e = (s as unknown as { escenaA4: (p: string, v: object) => { valido: true; valor: Escena } }).escenaA4("PL1", { vista: "comprobacion", de: "punzonamiento", armado, ...(dibujo ? { dibujo } : {}) }).valor;
    const suyas = e.primitivas.filter((p) => "objeto" in p && p.objeto === "M2:inicio");
    expect(suyas.some((p) => p.tipo === "poligono")).toBe(true);
    if (dibujo) {
      expect(suyas.some((p) => p.tipo === "linea" && p.estilo === "armado-critico")).toBe(true);
      expect(suyas.some((p) => p.tipo === "linea" && p.estilo === "armado-cerco")).toBe(true);
    }
  }
  const v = await pedir<{ objeto: string } | null>({ tipo: "elegir", fuente: { tipo: "planta", planta: "PL1", vista: { vista: "comprobacion", de: "punzonamiento", armado, dibujo: "armado" } }, punto: [13.4, 7.1], radio: 0.05, elegibles: ["pilar", "punta"] });
  expect(v?.objeto).toBe("M2:inicio");
  const g = await pedir<Diagramas3D>({ tipo: "punzonamiento-3d", armado });
  expect(g.objetos).toContain("M2:inicio/PL1");
});
