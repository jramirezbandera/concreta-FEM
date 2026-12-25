/** Los cantos de las zapatas de una obra (§8.70): cómo se eligen, lo que se lee y, en un edificio, lo propuesto con ellos. */
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { edificioZapatas } from "../../validacion/co/modelosZapatas.ts";
import { OBRA } from "../../validacion/co/medirCentradoras.ts";
import { comprobarObra } from "../agente/obra.ts";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import type { Zapata } from "./armado.ts";
import { cantosDe, elegirCantos, errorCantosZapatas, leerCantos, sinCantosFijados, textoCantos } from "./cantosZapatas.ts";
import { armadoPropuestoZapatas, comprobarZapatas } from "./zapatas.ts";

const z = (h: number, n: number, area: number) => Array.from({ length: n }, () => ({ h, area }));

describe("elegir los cantos de la obra", () => {
  // Las 80 zapatas de un edificio de 7 plantas: nueve cantos buscadas por su cuenta
  const OBRA80 = [...z(0.55, 4, 7.3), ...z(0.6, 8, 9), ...z(0.65, 20, 9.7), ...z(0.7, 2, 11.2), ...z(0.75, 2, 12), ...z(0.8, 12, 14.5), ...z(0.85, 26, 15), ...z(0.9, 4, 17), ...z(0.95, 2, 18.7)];
  it("uno, dos o tres: el mayor siempre, y los demás donde más ahorran", () => {
    expect(elegirCantos(OBRA80, [], 1)).toEqual([0.95]);
    expect(elegirCantos(OBRA80, [], 2)).toEqual([0.65, 0.95]);
    expect(elegirCantos(OBRA80, [], 3)).toEqual([0.65, 0.85, 0.95]);
  });
  it("con mucha diferencia, dos; con poca, uno", () => {
    expect(elegirCantos([...z(0.4, 10, 2), ...z(1, 10, 16)], [], 3)).toEqual([0.4, 1]);
    // 5 cm de diferencia no son dos cantos
    expect(elegirCantos([...z(0.55, 10, 7), ...z(0.6, 10, 8)], [], 3)).toEqual([0.6]);
    // Ahorrarían un 2 %: no compensa
    expect(elegirCantos([...z(0.5, 1, 4), ...z(0.8, 10, 12)], [], 3)).toEqual([0.8]);
  });
  it("aprovecha los que ya hay", () => {
    expect(elegirCantos(z(0.6, 1, 9), [0.65, 0.95], 3, 500)).toEqual([0.65, 0.95]);
    // La que no cabe en ninguno lleva el suyo, aunque se pase del máximo
    expect(elegirCantos(z(1.1, 1, 20), [0.5, 0.65, 0.95], 3)).toEqual([0.5, 0.65, 0.95, 1.1]);
    expect(elegirCantos([], [0.9], 3)).toEqual([0.9]);
  });
});

it("lo que se escribe", () => {
  expect(leerCantos("0,90")).toEqual([0.9]);
  expect(leerCantos("0,90; 0,60")).toEqual([0.6, 0.9]);
  expect(leerCantos("60 y 90")).toEqual([0.6, 0.9]);
  expect(leerCantos("60, 90")).toEqual([0.6, 0.9]);
  expect(leerCantos("90")).toEqual([0.9]);
  expect(leerCantos("")).toHaveProperty("error");
  expect(leerCantos("grande")).toHaveProperty("error");
  expect(leerCantos("9")).toHaveProperty("error");
  expect(textoCantos([0.6, 0.625])).toBe("0,60; 0,625");
  expect(errorCantosZapatas(0)).toBeNull();
  expect(errorCantosZapatas(2.5)).not.toBeNull();
  expect(comprobarObra({ armado: { cantosZapatas: [] } }, edificioZapatas()).map((d) => d.codigo)).toEqual(["obra/armado"]);
});

it("los que hay y los fijados a mano", () => {
  const a = { zapatas: { P1: { h: 0.6, fijas: ["B", "h"] }, P2: { h: 0.6 }, P3: { h: 0.9, fijas: ["h"] }, P4: {} } };
  expect(cantosDe(a)).toEqual({ cantos: [{ h: 0.6, n: 2 }, { h: 0.9, n: 1 }], fijadas: ["P1", "P3"] });
  expect(sinCantosFijados(a)).toEqual({ zapatas: { P1: { h: 0.6, fijas: ["B"] }, P2: { h: 0.6 }, P3: { h: 0.9 }, P4: {} } });
});

describe("en el edificio de 3 × 3 pilares", () => {
  let q: Consultas;
  beforeAll(async () => {
    await iniciarNucleo(readFileSync(new URL("../nucleo/pkg/nucleo_bg.wasm", import.meta.url)));
    // Cada pilar, con más carga que el anterior: por su cuenta, casi un canto por zapata
    const f = edificioZapatas();
    const n = new Map((f.pilares ?? []).map((p, i) => [p.id, 1 + 0.6 * i]));
    f.cargas = (f.cargas ?? []).map((c) => (c.tipo === "puntual" && c.F?.[2] ? { ...c, F: [0, 0, c.F[2] * (n.get(c.id.split("-").at(-1)!) ?? 1)] } : c));
    const c = compilar(f);
    if (!c.valido) throw new Error("no compila");
    const r = calcular(c.modelo);
    if (!r.valido) throw new Error("no calcula");
    q = new Consultas(f, c, r.casos, {}, r.modal);
  });
  const con = (cantosZapatas: number | number[] | undefined, zapatas?: Record<string, Zapata>, op: { ids?: string[]; conservar?: boolean } = {}) => {
    const obra = { ...OBRA, armado: { ...(OBRA as { armado?: object }).armado, ...(cantosZapatas !== undefined ? { cantosZapatas } : {}) } };
    const r = comprobarZapatas(q, zapatas, obra as never, { proponer: true, unir: false, ...op });
    if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos));
    return r.valor;
  };
  const cantos = (v: ReturnType<typeof con>) => [...new Set(v.zapatas.map((x) => x.zapata!.h!))].sort();

  it("agrupadas, todas cumplen y ninguna baja del canto que necesita", () => {
    const libres = con(0);
    const varias = cantos(libres);
    expect(varias.length).toBeGreaterThan(2);
    for (const n of [1, 2, 3]) {
      const v = con(n);
      expect(cantos(v).length).toBeLessThanOrEqual(n);
      expect(v.zapatas.every((x) => x.cumple && x.origen === "propuesto")).toBe(true);
      expect(v.zapatas.map((x) => x.pilar)).toEqual(libres.zapatas.map((x) => x.pilar));
      v.zapatas.forEach((x, i) => expect(x.zapata!.h!).toBeGreaterThanOrEqual(libres.zapatas[i]!.zapata!.h! - 1e-9));
    }
    // Sin escribir nada, tres como mucho
    expect(con(undefined)).toEqual(con(3));
  });

  it("con los que diga el usuario: ésos, y la que no cabe lo dice", () => {
    const v = con([0.9]);
    expect(cantos(v)).toEqual([0.9]);
    expect(v.zapatas.every((x) => x.cumple)).toBe(true);
    const corta = con([0.3]);
    const sin = corta.zapatas.filter((x) => x.origen === "sin-zapata");
    expect(sin.length).toBeGreaterThan(0);
    expect(sin[0]!.pendientes.at(-1)!.motivo).toContain("cantos de la obra (hasta 0,30 m)");
  });

  it("el canto fijado a mano se queda, y una zapata sola toma uno de la obra", () => {
    const todas = armadoPropuestoZapatas(con(2), undefined)!;
    const ids = Object.keys(todas);
    const fijada: Record<string, Zapata> = { ...todas, [ids[0]!]: { ...todas[ids[0]!]!, h: 1.2, fijas: ["h"] } };
    expect(con([0.9], fijada).zapatas.map((x) => x.zapata!.h)).toEqual([1.2, ...ids.slice(1).map(() => 0.9)]);
    const { [ids[1]!]: _u, ...resto } = todas;
    const sola = con(2, resto, { ids: [ids[1]!] });
    expect(sola.zapatas).toHaveLength(1);
    expect(Object.values(resto).map((x) => x.h)).toContain(sola.zapatas[0]!.zapata!.h);
  });
});
