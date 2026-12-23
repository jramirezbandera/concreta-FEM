/**
 * Fase IN2 en el worker: las losas y los muros llevan en Comprobación el incendio de `fem comprobar`; cambiar
 * la R de la obra o lo de una pieza rehace lo suyo y sólo eso; y el informe los lleva.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, expect, it } from "vitest";
import { edificioHormigon } from "../../validacion/incendio/modelos.ts";
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ObraProyecto } from "../agente/obra.ts";
import { VERSION_ESQUEMA } from "../agente/proyecto.ts";
import { sha256 } from "../compilador/huella.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { Atendedor } from "./atender.ts";
import { obraZapatasDeObra, type DatosComprobaciones } from "./comprobaciones.ts";
import type { DatosRevision } from "./datos.ts";
import type { Pedido } from "./protocolo.ts";

const B = { diametro: 12, separacion: 150 };
const P = { izquierda: { diametro: 12, separacion: 200 }, derecha: { diametro: 12, separacion: 200 } };
const ARMADO: ArmadoProyecto = {
  forjados: { L1: { base: { "x-inf": B, "x-sup": B, "y-inf": B, "y-sup": B } } },
  muros: { M1: { vertical: P, horizontal: P }, M2: { vertical: P, horizontal: P } },
};
let at: Atendedor;
const pedir = async <T>(p: Pedido): Promise<T> => {
  const r = await at.atender(p);
  if (!r.ok) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return r.valor as T;
};
beforeAll(async () => {
  const wasm = readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm"));
  await iniciarNucleo(wasm);
  at = new Atendedor(sha256(new Uint8Array(wasm)));
  await pedir({ tipo: "abrir", texto: JSON.stringify({ esquema: VERSION_ESQUEMA, modelo: edificioHormigon() }) });
  await pedir({ tipo: "calcular" });
});

const tabla = async (de: "losas" | "muros", obra: ObraProyecto, armado: ArmadoProyecto = ARMADO) => {
  const d = await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de, armado, obraZapatas: obraZapatasDeObra(obra) });
  return Object.fromEntries(d.partes.map((p) => [p.pieza, p]));
};

it("losas y muros, con su incendio; la R de la obra y lo de una pieza rehacen lo suyo", async () => {
  const sin = await tabla("losas", {});
  expect(sin.L1!.incendio).toBeUndefined();
  const con = await tabla("losas", { incendio: { resistencia: 120 } });
  expect(con.L1!.incendio).toMatchObject({ exigida: 120, estado: "cumple" });
  expect({ ...con.L1!, incendio: undefined }).toEqual({ ...sin.L1!, incendio: undefined });
  expect((await tabla("losas", { incendio: { resistencia: 180 } })).L1!.incendio).toMatchObject({ exigida: 180, estado: "necesita-proteccion" });
  const muros = await tabla("muros", { incendio: { resistencia: 60 } }, { ...ARMADO, incendio: { M2: { resistencia: 240 } } });
  expect([muros.M1!.incendio!.exigida, muros.M2!.incendio!.exigida]).toEqual([60, 240]);
  expect(muros.M2!.incendio!.estado).toBe("necesita-proteccion");
});

it("el informe lleva los forjados y los muros en su tabla", async () => {
  const obra: ObraProyecto = { incendio: { resistencia: 180 } };
  const r = await pedir<DatosRevision>({ tipo: "revision", armado: ARMADO, obraZapatas: obraZapatasDeObra(obra) });
  const texto = JSON.stringify(r.documento);
  expect(texto).toContain("Resistencia al fuego");
  expect(texto).toContain("por las tablas del anejo C");
  expect(texto).toMatch(/L1.*necesita protección/);
});
