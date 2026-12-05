/**
 * ZC en el editor: unir, separar y cambiar una zapata combinada, y su geometría desde el modelo, que es
 * la de las comprobaciones.
 */
import { describe, expect, it } from "vitest";
import { edificioZapatas } from "../../validacion/co/modelosZapatas.ts";
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import { contornoCombinada } from "../comprobaciones/combinadas.ts";
import { combinadaCambiada, geometriaCombinada, idCombinada, leerIdCombinada, operacionCombinadas, separarCombinada, unirZapatas } from "./combinadas.ts";
import { aplicar } from "./operaciones.ts";
import { VERSION_ESQUEMA, type Proyecto } from "../agente/proyecto.ts";
import { pasoZapata } from "./dibujo/zapata.ts";
import { ESTADO_INICIAL, type ContextoHerramienta } from "./dibujo/herramientas.ts";
import { indiceEnganches } from "./dibujo/enganches.ts";

const m = edificioZapatas({ sinImperfeccion: true });
const armadoDe = (o: ReturnType<typeof operacionCombinadas>) => (o as { op: "armado"; armado: ArmadoProyecto | null }).armado ?? undefined;

describe("ZC: unir zapatas en una combinada", () => {
  const inicial: ArmadoProyecto = { zapatas: { P1: { material: "H" }, P2: { material: "H", tierras: 0.5 }, P4: { linderos: ["-y"], centradoras: ["P2"] } } };

  it("dos alineadas: quita sus aisladas y la centradora que iba a ellas; pasa lo común", () => {
    const r = unirZapatas(m, inicial, ["P2", "P1"]);
    if (!r.ok) throw new Error(r.mensaje);
    expect(r.id).toBe("ZC1");
    // Ordenados a lo largo de su recta, el material común; las tierras no (sólo una las tenía)
    expect(r.zapata).toEqual({ pilares: ["P1", "P2"], material: "H" });
    const a = armadoDe(r.operacion)!;
    expect(a.zapatasCombinadas).toEqual({ ZC1: r.zapata });
    expect(a.zapatas).toEqual({ P4: { linderos: ["-y"] } });
    expect(leerIdCombinada(a, idCombinada("ZC1"))).toBe("ZC1");
    expect(leerIdCombinada(a, "ZC2/ZC")).toBeNull();
    expect(leerIdCombinada(a, "P1/Z")).toBeNull();
  });

  it("no une lo que no está alineado, ni un pilar que ya está en otra, ni uno solo", () => {
    const r = unirZapatas(m, inicial, ["P1", "P2", "P5"]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.mensaje).toMatch(/losa/);
    const u = unirZapatas(m, inicial, ["P1", "P2"]);
    if (!u.ok) throw new Error(u.mensaje);
    const a = armadoDe(u.operacion);
    const otra = unirZapatas(m, a, ["P2", "P3"]);
    expect(otra.ok).toBe(false);
    if (!otra.ok) expect(otra.mensaje).toMatch(/ZC1/);
    expect(unirZapatas(m, inicial, ["P1"]).ok).toBe(false);
  });

  it("tres alineadas, y la operación la acepta el editor", () => {
    const r = unirZapatas(m, undefined, ["P3", "P1", "P2"]);
    if (!r.ok) throw new Error(r.mensaje);
    expect(r.zapata.pilares).toEqual(["P1", "P2", "P3"]);
    const p: Proyecto = { esquema: VERSION_ESQUEMA, modelo: m };
    const x = aplicar(p, r.operacion);
    expect(x.ok).toBe(true);
    if (x.ok) expect(x.proyecto.armado?.zapatasCombinadas?.ZC1?.pilares).toEqual(["P1", "P2", "P3"]);
  });

  it("separar devuelve los pilares a aisladas sin medidas, con el hormigón", () => {
    const a: ArmadoProyecto = { zapatasCombinadas: { ZC1: { pilares: ["P1", "P2"], L: 8, B: 2, h: 0.8, material: "H" } } };
    expect(armadoDe(separarCombinada(a, "ZC1"))).toEqual({ zapatas: { P1: { material: "H" }, P2: { material: "H" } } });
  });

  it("cambiar: el lindero quita el centro; lo que no vale, en palabras", () => {
    const z = { pilares: ["P1", "P2"], centro: 3 };
    const r = combinadaCambiada(z, { lindero: "inicio" });
    expect(r).toEqual({ ok: true, zapata: { pilares: ["P1", "P2"], lindero: "inicio" } });
    const mal = combinadaCambiada(z, { L: -1, B: 2, h: 0.5 });
    expect(mal.ok).toBe(false);
  });
});

describe("ZC: la geometría del editor es la de las comprobaciones", () => {
  it("con medidas, el contorno de las comprobaciones; sin ellas, uno provisional que cubre los pilares", () => {
    const z = { pilares: ["P1", "P2"], L: 8, B: 2, h: 0.8 };
    const g = geometriaCombinada(m, "ZC1", z)!;
    expect(g.planta).toBe("CIM");
    expect(g.provisional).toBe(false);
    expect(g.contorno).toEqual(contornoCombinada(g.eje, g.centro, 8, 2));
    const p = geometriaCombinada(m, "ZC1", { pilares: ["P1", "P2"] })!;
    expect(p.provisional).toBe(true);
    // Cubre las caras extremas de los pilares (40 × 40, de y = −0,2 a 6,2)
    const ys = p.contorno.map((v) => v[1]);
    expect(Math.min(...ys)).toBeLessThan(-0.2);
    expect(Math.max(...ys)).toBeGreaterThan(6.2);
    // Pilares que ya no están alineados: null
    expect(geometriaCombinada(m, "ZC1", { pilares: ["P1", "P5"] })).not.toBeNull();
    expect(geometriaCombinada(m, "ZC1", { pilares: ["P1", "P2", "P5"] })).toBeNull();
  });

  it("la herramienta Zapata no da aislada a un pilar de una combinada", () => {
    const armado: ArmadoProyecto = { zapatasCombinadas: { ZC1: { pilares: ["P1", "P2"] } } };
    const ctx: ContextoHerramienta = { modelo: m, planta: "CIM", indice: indiceEnganches(m, "CIM"), plantillas: { pilar: {}, viga: {}, zapata: {} }, armado };
    expect(pasoZapata(ESTADO_INICIAL, { tipo: "punto", p: [0, 0], radio: 0.05 }, ctx).error).toMatch(/combinada ZC1/);
    // Con una ventana, todas menos las de la combinada
    const r = pasoZapata(ESTADO_INICIAL, { tipo: "ventana", caja: [-1e3, -1e3, 1e3, 1e3] }, ctx);
    const z = (r.hecho!.operacion as { op: "armado"; armado: ArmadoProyecto }).armado.zapatas!;
    expect(Object.keys(z).sort()).toEqual(["P3", "P4", "P5", "P6", "P7", "P8", "P9"]);
  });
});
