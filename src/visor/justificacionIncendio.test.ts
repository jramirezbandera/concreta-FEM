/**
 * Las comprobaciones de incendio en Comprobación (`docs/fem3d/incendio.md` §11): salen en la ficha detrás de las demás
 * sin cambiarlas, su desarrollo llega a su número, la de la madera puede mandar en la pieza, y la hoja las lleva.
 */
import { describe, expect, it } from "vitest";
import { edificioMetal, edificioHormigon } from "../../validacion/incendio/modelos.ts";
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ObraProyecto } from "../agente/obra.ts";
import { laminasHojas, textosHoja } from "../hojas/hoja.ts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { abrirArmado, justificarTodas, type TipoJustificado } from "../pruebas/justificaciones.ts";
import { numeroFijo } from "../agente/render/escena.ts";
import { claseAprovechamiento, type FichaComprobacion } from "./comprobaciones.ts";
import { pasosHojas } from "./hojas.ts";
import { mandaDe, necesitaProteccion } from "./incendioParte.ts";

const EJEMPLO = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "validacion", "ejemplos", "app", "madera.json"), "utf8"));
const madera = (incendio: ObraProyecto["incendio"], armado: ArmadoProyecto = {}) => abrirArmado({ modelo: EJEMPLO.modelo, obra: { ...EJEMPLO.obra, incendio }, armado: { ...EJEMPLO.armado, ...armado } }, []);
const TIPOS: TipoJustificado[] = ["pilares", "vigas"];
const solo = (y: FichaComprobacion["filas"][number]) => !!y.incendio;
const deFuego = (f: FichaComprobacion) => f.filas.filter(solo);

const todas = (p: object) => ({ pilares: p, vigas: p, viguetas: p, barras: p }) as never;
describe("madera", () => {
  const CASOS: [string, ObraProyecto["incendio"]][] = [
    ["R 30 sin revestir", { resistencia: 30 }],
    ["R 60 con placa A", { resistencia: 60, proteccion: todas({ tipo: "yeso", clase: "A", espesor: 15 }) }],
    ["R 90 con placa F", { resistencia: 90, proteccion: todas({ tipo: "yeso", clase: "F", espesor: 25 }) }],
    ["R 60 con tablero", { resistencia: 60, proteccion: todas({ tipo: "tablero", clase: "contrachapado", espesor: 20, densidad: 500 }) }],
    ["R 120", { resistencia: 120 }],
  ];
  it.each(CASOS)("%s: cada fila, con su desarrollo y su combinación de incendio", async (_, incendio) => {
    const x = await madera(incendio);
    let mandan = 0;
    for (const de of TIPOS)
      for (const f of await x.fichas(de)) {
        const i = f.incendio;
        const filas = deFuego(f);
        if (!i || i.estado === "sin-comprobar") continue;
        // Detrás de las de en frío, y sin contar en lo que falla
        expect(f.filas.slice(f.filas.length - filas.length)).toEqual(filas);
        expect(f.fallan).toBe(f.filas.filter((y) => !y.incendio && y.estado === "fail").length);
        // La peor es la que manda en el resultado
        const peor = Math.max(...filas.map((y) => y.aprovechamiento ?? 0));
        if (i.manda?.aprovechamiento != null) expect(peor).toBeCloseTo(i.manda.aprovechamiento, 9);
        expect(filas.some((y) => y.estado === "fail"), f.clave).toBe(i.estado === "necesita-proteccion");
        const m = mandaDe(f);
        if (m.manda?.incendio) {
          mandan++;
          expect(m.aprovechamiento ?? Infinity).toBeGreaterThan(f.aprovechamiento ?? 0);
          expect(filas.some((y) => y.id === m.manda!.id && (y.comb ?? "") === (m.manda!.comb ?? "")), `${f.clave} ${m.manda.id}`).toBe(true);
        }
        if (necesitaProteccion(f)) expect(claseAprovechamiento(f)).toBe("alto");
      }
    const { malas } = await justificarTodas(x, TIPOS, { solo, desglose: (_de, _f, y) => (y.aprovechamiento ?? 0) > 1e-6 });
    expect(malas).toEqual([]);
    expect(mandan).toBeGreaterThan(0);
  }, 240_000);
});

const B = { diametro: 12, separacion: 150 };
const P = { izquierda: { diametro: 12, separacion: 200 }, derecha: { diametro: 12, separacion: 200 } };
describe("hormigón y acero", () => {
  it.each([60, 120, 240] as const)("hormigón, R %i: pilares, vigas, losa y muros", async (resistencia) => {
    const armado: ArmadoProyecto = { forjados: { L1: { base: { "x-inf": B, "x-sup": B, "y-inf": B, "y-sup": B } } }, muros: { M1: { vertical: P, horizontal: P }, M2: { vertical: P, horizontal: P } } };
    const tipos: TipoJustificado[] = ["pilares", "vigas", "losas", "muros"];
    const x = await abrirArmado({ modelo: edificioHormigon(), obra: { incendio: { resistencia, aridos: "calizos", proteccion: { losas: { tipo: "guarnecido", espesor: 15 } } } } as ObraProyecto, armado }, ["pilares", "vigas"]);
    const { malas, vistas } = await justificarTodas(x, tipos, { solo, desglose: () => false });
    expect(malas).toEqual([]);
    for (const de of ["losas", "muros"]) expect([...vistas].filter((v) => v.startsWith(`${de}/incendio/`)).length, de).toBeGreaterThan(0);
    // No compiten por mandar: su cociente es de medidas
    for (const f of await x.fichas("losas")) expect(mandaDe(f)).toEqual({ aprovechamiento: f.aprovechamiento, ...(f.manda ? { manda: f.manda } : {}) });
  }, 240_000);

  it("acero, sin revestir y con placa", async () => {
    for (const proteccion of [undefined, { vigas: { tipo: "yeso", clase: "F", espesor: 25 }, pilares: { tipo: "aislamiento", dLambda: 0.2, producto: "Mortero" } }]) {
      const x = await abrirArmado({ modelo: edificioMetal({ forjado: "losa" }), obra: { incendio: { resistencia: 60, sectorPorPlanta: true, ...(proteccion ? { proteccion } : {}) } } as ObraProyecto }, []);
      const { malas, vistas } = await justificarTodas(x, TIPOS, { solo, desglose: () => false });
      expect(malas).toEqual([]);
      expect([...vistas].filter((v) => v.endsWith("incendio/aislamiento")).length, [...vistas].join()).toBeGreaterThan(0);
    }
  }, 240_000);
});

it("la hoja: el incendio en la cabecera y en la tabla, con el desarrollo de la que manda", async () => {
  const x = await madera({ resistencia: 90, proteccion: { pilares: { tipo: "yeso", clase: "F", espesor: 15 } } });
  const f = (await x.fichas("pilares")).find((y) => mandaDe(y).manda?.incendio)!;
  const g = pasosHojas(x.sesion(), [{ tipo: "pilares", clave: f.clave }], "mandan", x.armado);
  let r = g.next();
  while (!r.done) r = g.next();
  expect(r.value.diagnosticos).toEqual([]);
  const texto = laminasHojas(r.value.hojas, { obra: "Obra", huella: "0123456789" }).flatMap(textosHoja).join(" ").replace(/\s+/g, " ");
  expect(texto).toContain("Incendio, R 90");
  expect(texto).toContain("Lo que se quema en 90 minutos");
  expect(texto).not.toContain("no está en esta hoja");
  // Un solo desarrollo del incendio: las demás llevan la misma sección quemada
  expect(texto.split("Lo que se quema en 90 minutos").length - 1).toBe(1);
  // Y en la planta, los dos dibujos rotulan con el que manda
  const total = numeroFijo(mandaDe(f).aprovechamiento!, 2);
  expect(total).not.toBe(numeroFijo(f.aprovechamiento!, 2));
  for (const dibujo of [undefined, "armado"] as const) {
    const e = x.sesion().escenaA4(f.planta!, { vista: "comprobacion", de: "pilares", armado: x.armado, ...(dibujo ? { dibujo } : {}) });
    if (!e.valido) throw new Error(e.diagnosticos[0]!.mensaje);
    expect(JSON.stringify(e.valor.primitivas.filter((p) => p.tipo === "texto" && p.objeto === f.pieza)), dibujo ?? "aprovechamiento").toContain(total);
    expect(e.valor.extremos.find((y) => y.objeto === f.pieza)!.que).toContain("Incendio, R 90");
  }
}, 120_000);
