/**
 * CO2-p (`docs/fem3d/comprobaciones.md` §8.69): las vigas estrechas (una pérgola de 12 cm) con una sola
 * barra por cara y ganchos de una rama en lugar de cercos.
 *
 * - El dato: 1 + 1 con ganchos vale; una sola en una cara, o con cercos cerrados, no.
 * - Al proponer, sólo donde no caben dos barras; lo propuesto cumple y se puede guardar.
 * - Los números: MRd de una sección con una barra y VRd,s de una rama, a mano.
 * - Lo que no vale: una viga ancha, y la torsión que hay que armar.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { vigaBiapoyada } from "../../validacion/co/modelosVigas.ts";
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import { ponerArmado, leerArmado } from "../editor/armadoBarras.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { armadoViga, cercosSegunBarras, erroresArmadoViga, ramasDe, type ArmadoVanoViga } from "./armado.ts";
import { proponerVano, tablaBarras, tablaUnaBarra } from "./armar/vigas.ts";
import { comprobarVano } from "./comprobar/vigas.ts";
import { cortanteLateral } from "./comprobar/vigaLateral.ts";
import { demandasViga, type DemandasViga } from "./demandas/vigas.ts";
import { desarrolloCerco } from "./despieceVigas.ts";
import { seccionVigaArmada } from "./dibujoArmado.ts";
import { armadoPropuestoVigas, comprobarVigas } from "./vigas.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

function consultas(b: number, h = 0.3): Consultas {
  const f = vigaBiapoyada({ L: 4, cm: 0.5, q: 0.5 });
  f.secciones = [{ id: "v", material: "H", forma: "rectangular", b, h }];
  const c = compilar(f);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return new Consultas(f, c, r.casos);
}
function demandas(q: Consultas): DemandasViga {
  const d = demandasViga(q, "V1");
  if (!d.valido) throw new Error(d.diagnosticos.map((x) => x.mensaje).join("\n"));
  return d.valor;
}

const UNA: ArmadoVanoViga = { inferior: { n: 1, diametro: 16 }, superior: { n: 1, diametro: 12 }, cercos: { diametro: 6, separacion: 150, ramas: 1 } };

describe("CO2-p: una sola barra por cara", () => {
  it("el dato: arriba y abajo a la vez, con ganchos y sin refuerzos", () => {
    expect(erroresArmadoViga(UNA)).toEqual([]);
    expect(erroresArmadoViga({ ...UNA, superiorFin: { n: 1, diametro: 16 }, cercosFin: { diametro: 6, separacion: 100, ramas: 1 } })).toEqual([]);
    expect(erroresArmadoViga({ ...UNA, cercos: { diametro: 6, separacion: 150 } }).join()).toContain("ganchos de una rama");
    expect(erroresArmadoViga({ ...UNA, superior: { n: 2, diametro: 12 } }).join()).toContain("la otra cara también lleva una");
    expect(erroresArmadoViga({ ...UNA, refuerzoInferior: { n: 1, diametro: 12 } })).toHaveLength(1);
    expect(erroresArmadoViga({ ...UNA, superiorInicio: { n: 2, diametro: 12 } })).toHaveLength(1);
    // Con dos por cara, el cerco es cerrado
    expect(erroresArmadoViga({ ...UNA, inferior: { n: 2, diametro: 12 }, superior: { n: 2, diametro: 12 } })).toHaveLength(1);
  });

  it("al escribirlo, los cercos pasan solos a ganchos, y al volver a dos, a cerrados", () => {
    const dos: ArmadoVanoViga = { inferior: { n: 2, diametro: 12 }, superior: { n: 2, diametro: 12 }, cercos: { diametro: 8, separacion: 200 }, cercosInicio: { diametro: 8, separacion: 100 } };
    const parte = { pieza: "V1", clave: "V1/0" };
    const previo = { vigas: { V1: [dos] } } as ArmadoProyecto;
    const con = ponerArmado(previo, "vigas", parte, { ...dos, inferior: { n: 1, diametro: 16 }, superior: { n: 1, diametro: 16 } });
    const a = leerArmado(con, "vigas", parte) as unknown as ArmadoVanoViga;
    expect([a.cercos.ramas, a.cercosInicio!.ramas]).toEqual([1, 1]);
    expect(erroresArmadoViga(a)).toEqual([]);
    expect(leerArmado(ponerArmado(con, "vigas", parte, { ...a, inferior: dos.inferior, superior: dos.superior }), "vigas", parte)).toEqual(dos);
    expect(cercosSegunBarras(dos)).toBe(dos);
  });

  it("se propone donde no caben dos barras, y cumple", () => {
    expect(tablaBarras(120, 30)).toEqual([]);
    expect(tablaUnaBarra(120, 30).map((x) => x.diametro)).toEqual([12, 16, 20, 25]);
    const q = consultas(0.12);
    const d = demandas(q);
    const p = proponerVano(d, d.vanos[0]!);
    expect(p.motivo).toBeUndefined();
    expect([p.armado!.inferior.n, p.armado!.superior.n, ramasDe(p.armado!.cercos)]).toEqual([1, 1, 1]);
    expect(erroresArmadoViga(p.armado!)).toEqual([]);
    expect(p.comprobacion!.cumple).toBe(true);
    // Toda la obra, con su mezcla de diámetros y sus igualaciones: lo mismo, y guardado se comprueba igual
    const t = comprobarVigas(q, undefined, undefined, { proponer: true });
    if (!t.valido) throw new Error("sin propuesta");
    const vigas = armadoPropuestoVigas(t.valor, undefined);
    const guardado = comprobarVigas(q, vigas, undefined);
    if (!guardado.valido) throw new Error("no se comprueba");
    const v = guardado.valor.vigas[0]!.vanos[0]!;
    expect(v.cumple).toBe(true);
    expect(v.armado!.inferior.n).toBe(1);
    // Con la clásica de 30, dos por cara como siempre
    const ancha = demandas(consultas(0.3));
    expect(proponerVano(ancha, ancha.vanos[0]!).armado!.inferior.n).toBeGreaterThanOrEqual(2);
  });

  it("lo que ha puesto el usuario se conserva: una barra, o dos aunque la tabla no las tenga", () => {
    const d = demandas(consultas(0.12));
    const v = d.vanos[0]!;
    const una = proponerVano(d, v, undefined, { usuario: { ...UNA, inferior: { n: 1, diametro: 20 }, fijas: ["inferior"] } });
    expect(una.armado).toMatchObject({ inferior: { n: 1, diametro: 20 }, superior: { n: 1 }, cercos: { ramas: 1 } });
    // (2Ø12 no caben ya: quedan a 24 mm y piden 25, los del árido más 5)
    const D2 = { n: 2, diametro: 10 };
    const dos = proponerVano(d, v, undefined, { usuario: { inferior: D2, superior: D2, cercos: { diametro: 6, separacion: 150 }, fijas: ["inferior", "superior"] } });
    expect(dos.armado).toMatchObject({ inferior: D2, superior: D2 });
    expect(ramasDe(dos.armado!.cercos)).toBe(2);
    expect(dos.comprobacion!.cumple).toBe(true);
    const mal = proponerVano(d, v, undefined, { usuario: { ...UNA, superior: D2, fijas: ["inferior", "superior"] } });
    expect(mal.armado).toBeNull();
    expect(mal.motivo).toContain("la otra también lleva una");
  });

  it("los números: el momento con una barra y el cortante con una rama, a mano", () => {
    const d = demandas(consultas(0.12));
    const c = comprobarVano(d, d.vanos[0]!, armadoViga(UNA));
    // HA-25, 1Ø16, d = 300 − 30 − 6 − 8 = 256: x·0,8·b·fcd = As·fyd
    const [As, fyd, fcd] = [(Math.PI * 256) / 4, 500 / 1.15, 25 / 1.5];
    const T = As * fyd;
    const M = (T * (256 - T / (2 * 120 * fcd))) / 1e6;
    const MEd = d.vanos[0]!.zonas.find((z) => z.zona === "centro")!.positivo.valor;
    // (el módulo cuenta también la barra comprimida y limita el acero al 10 ‰)
    expect(Math.abs(MEd / c.filas.find((f) => f.id === "centro/inf-bending")!.aprovechamiento / M - 1)).toBeLessThan(0.05);
    // Cuantía de cercos: una rama Ø6 cada 150 en 12 cm
    const rho = c.filas.find((f) => f.id === "centro/rho-w-min")!;
    expect(rho.aprovechamiento).toBeCloseTo((0.08 * 5) / 500 / ((Math.PI * 9) / (150 * 120)), 2);
    // De lado, las dos barras a medio ancho y sin ramas horizontales
    const z = { inferior: UNA.inferior, superior: UNA.superior, cercos: UNA.cercos };
    const l = cortanteLateral({ b: 120, h: 300, fck: 25 }, armadoViga(UNA), z);
    expect(l.resiste).toBeCloseTo(l.VRdc, 9);
  });

  it("no vale en una viga ancha ni para armar una torsión", () => {
    const ancha = demandas(consultas(0.2));
    const c = comprobarVano(ancha, ancha.vanos[0]!, armadoViga(UNA));
    expect(c.filas.find((f) => f.id === "una-barra")).toMatchObject({ estado: "fail", grupo: "seccion" });
    const d = demandas(consultas(0.12));
    const v = d.vanos[0]!;
    const conT = { ...v, torsionEquilibrio: true, zonas: v.zonas.map((z) => ({ ...z, torsion: { ...z.torsion, valor: 0.2 } })) };
    const t = comprobarVano(d, conT, armadoViga(UNA));
    expect(t.cumple).toBe(false);
    expect(t.filas.find((f) => f.id === "centro/torsion-cercos")).toMatchObject({ estado: "fail", grupo: "seccion" });
    expect(proponerVano(d, conT).armado).toBeNull();
  });

  it("el dibujo: un gancho que abraza las dos barras, y su desarrollo", () => {
    const s = seccionVigaArmada({ b: 120, h: 300 }, UNA, "centro", 30);
    expect(s.barras.map((x) => x.x)).toEqual([0, 0]);
    expect(s.ramas).toEqual([]);
    const g = s.cerco!.gancho!;
    expect(Math.max(...g.map((p) => p[0]))).toBeCloseTo(16 / 2 + 3, 9);
    expect(Math.max(...g.map((p) => p[1]))).toBeCloseTo((300 - 60 - 6) / 2, 9);
    expect(desarrolloCerco({ b: 120, h: 300 }, UNA.cercos, 30)).toBeCloseTo((234 + 140) / 1000, 9);
  });
});
