/** D1: qué muros van con las reglas de las pantallas (NCSE-02, art. 4.5.5), en automático y con la opción de cada muro. */
import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import { borradorArmado, armadoDeBorrador, gruposArmado } from "../editor/armadoBarras.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { muroSuelto } from "../../validacion/mu/modelosCorrida.ts";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { armadoMuroObra, comprobarMuro } from "./comprobar/muros.ts";
import { comoPantalla, demandasMuro, type DemandasMuro } from "./demandas/muros.ts";
import { proponerMuro } from "./armar/muros.ts";
import { comprobarMuros } from "./muros.ts";
import { erroresArmadoMuro } from "./armadoMuros.ts";
import { pantallaAutomatica } from "./pantallasSismo.ts";
import { bordesPantalla } from "./sismoArmado.ts";

type Muro = NonNullable<ModeloFisico["muros"]>[number];
const plantas = [
  { id: "CUB", tipo: "planta", altura: 3 },
  { id: "P1", tipo: "planta", altura: 3 },
  { id: "PB", tipo: "planta", altura: 3 },
  { id: "CIM", tipo: "cimentacion", altura: 3 },
] as unknown as ModeloFisico["plantas"];
const muro = (id: string, desde: string, hasta: string, x = 18): Muro => ({ id, desde, hasta, puntos: [[0, 0], [x, 0]], espesor: 0.3, material: "HA" });
const empuje = (id: string, z1: number) => ({ tipo: "empuje" as const, id: `E-${id}`, caso: "T", muro: id, lado: "izquierdo" as const, z0: 0, z1, p0: 20, p1: 0 });
const auto = (muros: Muro[], cargas: ReturnType<typeof empuje>[], id = "M") => pantallaAutomatica({ plantas, muros, cargas }, id);

describe("lo automático", () => {
  it("sin tierras, pantalla", () => {
    expect(auto([muro("M", "CIM", "CUB")], [])).toMatchObject({ automatica: true, tierras: false });
  });
  it("sólo de sótano, no; un semisótano, tampoco", () => {
    expect(auto([muro("M", "CIM", "PB")], [empuje("M", 3)])).toEqual({ automatica: false, tierras: true, motivo: "Sólo es muro de sótano: contiene tierras y acaba donde acaba el terreno." });
    expect(auto([muro("M", "CIM", "PB")], [empuje("M", 1.5)]).automatica).toBe(false);
  });
  it("el que sigue por encima del terreno, sí, y dice cuántas plantas", () => {
    expect(auto([muro("M", "CIM", "CUB")], [empuje("M", 3)])).toMatchObject({ automatica: true, motivo: "Contiene tierras, pero sigue 2 plantas por encima del terreno." });
    expect(auto([muro("M", "CIM", "P1")], [empuje("M", 2.5)]).motivo).toBe("Contiene tierras, pero sigue 1 planta por encima del terreno.");
    // El terreno a media planta: esa planta aún lo recibe
    expect(auto([muro("M", "CIM", "P1")], [empuje("M", 4)]).automatica).toBe(false);
  });
  it("dibujado en dos muros: cuenta el que lo continúa, si cubre la mitad de su largo", () => {
    const sotano = muro("M", "CIM", "PB");
    expect(auto([sotano, muro("N", "PB", "CUB", 12)], [empuje("M", 3)])).toMatchObject({ automatica: true, motivo: "Contiene tierras, pero lo continúa por encima N." });
    const corto = auto([sotano, muro("N", "PB", "CUB", 3)], [empuje("M", 3)]);
    expect(corto.automatica).toBe(false);
    expect(corto.motivo).toContain("Encima sólo sigue N");
    // Ni uno perpendicular ni uno a su lado
    expect(auto([sotano, { ...muro("N", "PB", "CUB"), puntos: [[0, 0], [0, 18]] }, { ...muro("O", "PB", "CUB"), puntos: [[0, 2], [18, 2]] }], [empuje("M", 3)]).motivo).not.toContain("Encima");
  });
});

describe("la opción del muro manda", () => {
  const reglas = { ac: 0.2, mu: 2 };
  const bordes = bordesPantalla([[0, 8]], [], 3);
  let base: DemandasMuro;
  let q: Consultas;
  beforeAll(async () => {
    await iniciarNucleo(await readFile(new URL("../nucleo/pkg/nucleo_bg.wasm", import.meta.url)));
    const f = muroSuelto();
    const c = compilar(f);
    if (!c.valido) throw new Error(JSON.stringify(c.diagnosticos));
    const r = calcular(c.modelo);
    if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos));
    q = new Consultas(f, c, r.casos, {}, r.modal);
    // (el modelo no lleva el sismo del programa: se le dan sus reglas)
    Object.defineProperty(q, "sismoCalculado", { value: { logicos: [{}], espectro: { emplazamiento: { ac: 0.2 }, mu: [2, 2] } } });
    const d = demandasMuro(q, "M");
    if (!d.valido) throw new Error(JSON.stringify(d.diagnosticos));
    const { sismo: _s, bordes: _b, ...sin } = d.valor;
    base = { ...sin, espesor: 0.41 };
  });
  const d = (automatica: boolean): DemandasMuro => ({ ...base, pantalla: { automatica, tierras: !automatica, motivo: "", reglas, bordes }, ...(automatica ? { sismo: reglas, bordes } : {}) });

  it("sí, no y automático", () => {
    expect(comoPantalla(d(false), undefined).sismo).toBeUndefined();
    expect(comoPantalla(d(false), true)).toMatchObject({ sismo: reglas, bordes });
    expect(comoPantalla(d(true), undefined).sismo).toEqual(reglas);
    expect(comoPantalla(d(true), false)).not.toHaveProperty("sismo");
    expect(comoPantalla(d(true), false)).not.toHaveProperty("bordes");
  });

  it("se comprueba y se propone según ella, y la propuesta la conserva", () => {
    const sismo = (x: { filas: { id: string }[] }) => x.filas.some((f) => f.id.startsWith("sismo/"));
    const no = proponerMuro(d(false));
    expect(no.armado).not.toHaveProperty("pantalla");
    expect(no.armado).not.toHaveProperty("cercosBorde");
    expect(sismo(no.comprobacion)).toBe(false);
    const si = proponerMuro(d(false), undefined, { pantalla: true });
    expect(si.armado.pantalla).toBe(true);
    expect(si.armado.cercosBorde).toBeDefined();
    expect(sismo(si.comprobacion)).toBe(true);
    expect(sismo(comprobarMuro(d(false), armadoMuroObra(si.armado)))).toBe(true);
    const quitada = proponerMuro(d(true), undefined, { pantalla: false });
    expect(quitada.armado).not.toHaveProperty("cercosBorde");
    expect(sismo(quitada.comprobacion)).toBe(false);
  });

  it("comprobarMuros dice qué muros quedan fuera y por qué, también por decisión del ingeniero", () => {
    const armado = proponerMuro(d(true)).armado;
    const con = (pantalla?: boolean) => {
      const r = comprobarMuros(q, { M: { ...armado, ...(pantalla === undefined ? {} : { pantalla }) } }, undefined);
      if (!r.valido) throw new Error("no comprueba");
      return { m: r.valor.muros[0]!, avisos: r.diagnosticos.filter((x) => x.codigo === "comprobacion/sismo-muro-tierras").map((x) => x.mensaje) };
    };
    expect(con().m.pantalla).toEqual({ comprobada: true, automatica: true, motivo: "No contiene tierras: rigidiza el edificio." });
    expect(con().avisos).toEqual([]);
    expect(con(false).m.pantalla!.comprobada).toBe(false);
    expect(con(false).avisos).toHaveLength(1);
    expect(con(false).avisos[0]).toContain("M (no, por decisión del ingeniero)");
  });

  it("el dato se valida, y el formulario lo da con su motivo", () => {
    const armado = proponerMuro(d(false)).armado;
    expect(erroresArmadoMuro({ ...armado, pantalla: true })).toEqual([]);
    expect(erroresArmadoMuro({ ...armado, pantalla: "si" as never })).toHaveLength(1);
    const parte = { tipo: "muros" as const, armado, pantalla: { automatica: false, motivo: "Sólo es muro de sótano." } };
    const grupos = gruposArmado(parte);
    const g = grupos.find((x) => x.titulo === "Pantalla frente al sismo")!;
    expect(g.nota).toBe("Sólo es muro de sótano.");
    expect(g.campos[0]!.defecto).toBe("no");
    const b = borradorArmado(armado, grupos);
    expect(b.pantalla).toBe("");
    for (const [texto, valor] of [["si", true], ["no", false], ["", undefined]] as const) {
      const r = armadoDeBorrador(armado, grupos, { ...b, pantalla: texto });
      expect(r.ok && r.armado.pantalla).toBe(valor);
    }
    expect(borradorArmado({ ...armado, pantalla: false }, grupos).pantalla).toBe("no");
    // Sin las reglas del sismo y sin escribirla, no sale
    expect(gruposArmado({ tipo: "muros", armado }).some((x) => x.titulo === "Pantalla frente al sismo")).toBe(false);
  });
});
