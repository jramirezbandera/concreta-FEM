/**
 * Fase IN3 en el worker: pilares, vigas y barras de acero llevan en Comprobación el incendio de `fem comprobar`;
 * lo de la obra, lo de una pieza y su arriostramiento rehacen lo suyo; y el informe los lleva.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, expect, it } from "vitest";
import { edificioAcero } from "../../validacion/ae/modelos.ts";
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ObraProyecto } from "../agente/obra.ts";
import { VERSION_ESQUEMA } from "../agente/proyecto.ts";
import { sha256 } from "../compilador/huella.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { Atendedor } from "./atender.ts";
import { obraZapatasDeObra, type DatosComprobaciones } from "./comprobaciones.ts";
import type { DatosRevision } from "./datos.ts";
import type { Pedido } from "./protocolo.ts";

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
  await pedir({ tipo: "abrir", texto: JSON.stringify({ esquema: VERSION_ESQUEMA, modelo: edificioAcero() }) });
  await pedir({ tipo: "calcular" });
});

const tabla = async (de: "pilares" | "vigas", obra: ObraProyecto, armado: ArmadoProyecto = {}) => {
  const d = await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de, armado, obraZapatas: obraZapatasDeObra(obra) });
  return Object.fromEntries(d.partes.map((p) => [p.pieza, p]));
};

it("pilares, vigas y barras, con su incendio; cambiar algo rehace lo suyo", async () => {
  const sin = await tabla("vigas", {});
  expect(sin["P1-X0"]!.incendio).toBeUndefined();
  const con = await tabla("vigas", { incendio: { resistencia: 60 } });
  expect(con["P1-X0"]!.incendio).toMatchObject({ exigida: 60, estado: "necesita-proteccion", acero: { dLambda: 0.1 } });
  expect(con.X1!.incendio!.estado).toBe("necesita-proteccion");
  expect({ ...con["P1-X0"]!, incendio: undefined }).toEqual({ ...sin["P1-X0"]!, incendio: undefined });
  // La cubierta no tiene forjado: sin comprobar hasta que se escribe cada cuánto está arriostrada
  expect(con["CUB-X0"]!.incendio!.estado).toBe("sin-comprobar");
  expect((await tabla("vigas", { incendio: { resistencia: 60 } }, { acero: { "CUB-X0": { lcrSup: 1.5 } } }))["CUB-X0"]!.incendio!.estado).toBe("necesita-proteccion");
  // Con el revestimiento de la obra, y otro en una pieza
  const placa: ObraProyecto = { incendio: { resistencia: 60, proteccion: { vigas: { tipo: "yeso", clase: "F", espesor: 25 } } } };
  const p = await tabla("vigas", placa, { incendio: { "P1-X1": { proteccion: null } } });
  expect([p["P1-X0"]!.incendio!.estado, p["P1-X1"]!.incendio!.estado]).toEqual(["protegida", "necesita-proteccion"]);
  // Lo de los sectores, en los pilares
  expect((await tabla("pilares", { incendio: { resistencia: 60 } })).S1!.incendio!.estado).toBe("sin-comprobar");
  expect((await tabla("pilares", { incendio: { resistencia: 60, sectorPorPlanta: true } })).S1!.incendio!.estado).toBe("necesita-proteccion");
});

it("el informe lleva el acero en su tabla", async () => {
  const obra: ObraProyecto = { incendio: { resistencia: 60, sectorPorPlanta: true } };
  const r = await pedir<DatosRevision>({ tipo: "revision", armado: {}, obraZapatas: obraZapatasDeObra(obra) });
  const texto = JSON.stringify(r.documento);
  expect(texto).toContain("tabla D.1 del anejo D");
  expect(texto).toMatch(/S1.*HEB 200.*necesita protección.*d\/λp/);
});
