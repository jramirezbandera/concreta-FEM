/**
 * §8.55 de `docs/fem3d/comprobaciones.md`: escribir el armado sin «Aplicar». Leer el de una parte es lo
 * contrario de escribirlo; lo que cambia el usuario queda apuntado (`fijas`, `fijo`) y se puede soltar;
 * con el primer dato de una armadura opcional ya hay armadura; y una misma armadura se escribe en
 * todos los vanos que cruza.
 */
import { describe, expect, it } from "vitest";
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import { armadoDeBorrador, borradorArmado, completar, estaFijo, fijar, fijarCambios, gruposArmado, gruposFijos, leerArmado, ponerArmado, ponerEnVanos, soltarTodo, vaciarSinPrimero } from "./armadoBarras.ts";

const vano = (n: number) => ({ inferior: { n, diametro: 16 }, superior: { n: 2, diametro: 12 }, cercos: { diametro: 6, separacion: 150, ramas: 2 } });
const pilar = { esquinas: 16, cercos: { diametro: 6, separacion: 150 } };
const forjado = {
  base: { "x-inf": { diametro: 10, separacion: 200 }, "x-sup": { diametro: 10, separacion: 200 }, "y-inf": { diametro: 10, separacion: 200 }, "y-sup": { diametro: 10, separacion: 200 } },
  refuerzos: [{ armadura: "x-sup", s: [0, 1], t: [0, 1], barra: { diametro: 12, separacion: 200 } }],
};
const armado = { pilares: { P1: { N1: pilar } }, vigas: { V1: [vano(2), vano(3)], V2: [null, vano(4)] }, forjados: { L1: forjado }, punzonamiento: { P1: { N1: { diametro: 8, ramas: 4, separacion: 150 } } } } as unknown as ArmadoProyecto;
const VIGAS = gruposArmado({ tipo: "vigas" });
const grupo = (ruta: string) => VIGAS.find((g) => g.ruta === ruta)!;

describe("§8.55: el armado, sin «Aplicar»", () => {
  it("leer el armado de una parte es lo contrario de escribirlo", () => {
    const partes = [
      ["pilares", { pieza: "P1", clave: "P1/N1", planta: "N1" }, pilar],
      ["vigas", { pieza: "V1", clave: "V1/1" }, vano(3)],
      ["losas", { pieza: "L1", clave: "L1" }, forjado],
      ["punzonamiento", { pieza: "P1", clave: "P1/N1", planta: "N1" }, { diametro: 8, ramas: 4, separacion: 150 }],
    ] as const;
    for (const [tipo, p, valor] of partes) {
      expect(leerArmado(armado, tipo, p)).toEqual(valor);
      expect(ponerArmado(armado, tipo, p, leerArmado(armado, tipo, p)!)).toEqual(armado);
      expect(leerArmado(ponerArmado(armado, tipo, p, null), tipo, p)).toBeUndefined();
    }
    expect(leerArmado(armado, "vigas", { pieza: "V2", clave: "V2/0" })).toBeUndefined();
    expect(leerArmado(undefined, "losas", { pieza: "L1", clave: "L1" })).toBeUndefined();
  });

  it("los cercos interiores de un pilar: vacío, automático; cada cara por su lado", () => {
    const gs = gruposArmado({ tipo: "pilares" });
    const b = borradorArmado(pilar, gs);
    expect([b["interiores.caraB"] ?? "", b["interiores.caraH"] ?? ""]).toEqual(["", ""]);
    const x = armadoDeBorrador(pilar, gs, vaciarSinPrimero(gs, completar(gs, { ...b, "interiores.caraH": "2" }, "interiores.caraH")));
    if (!x.ok) throw new Error(x.error);
    expect(x.armado).toEqual({ ...pilar, interiores: { caraH: 2 } });
    expect(fijarCambios(pilar, x.armado as object, gs)).toMatchObject({ fijas: ["interiores"] });
    const y = armadoDeBorrador(x.armado, gs, { ...borradorArmado(x.armado, gs), "interiores.caraH": "" });
    if (!y.ok) throw new Error(y.error);
    expect(y.armado).toEqual(pilar);
    expect(gruposArmado({ tipo: "pilares", circular: true }).some((g) => g.ruta === "interiores")).toBe(false);
  });

  it("lo que cambia queda del usuario, y sólo eso; se suelta uno a uno o todo", () => {
    const antes = vano(2);
    const b = { ...borradorArmado(antes, VIGAS), "inferior.n": "4" };
    const r = armadoDeBorrador(antes, VIGAS, b);
    if (!r.ok) throw new Error(r.error);
    const nuevo = fijarCambios(antes, r.armado, VIGAS);
    expect(nuevo).toEqual({ ...vano(4), fijas: ["inferior"] });
    expect(gruposFijos(nuevo, VIGAS).map((g) => g.ruta)).toEqual(["inferior"]);
    const dos = fijar(nuevo, grupo("cercos"), true);
    expect(estaFijo(dos, grupo("cercos"))).toBe(true);
    expect(fijar(dos, grupo("inferior"), false)).toEqual({ ...vano(4), fijas: ["cercos"] });
    expect(soltarTodo(dos, VIGAS)).toEqual(vano(4));
    // Quitar una zona también es decisión suya
    const con = { ...vano(2), superiorFin: { n: 4, diametro: 12 } };
    const sin = armadoDeBorrador(con, VIGAS, { ...borradorArmado(con, VIGAS), "superiorFin.n": "", "superiorFin.diametro": "" });
    expect(sin.ok && fijarCambios(con, sin.armado, VIGAS)).toEqual({ ...vano(2), fijas: ["superiorFin"] });
  });

  it("en una losa: la base, por armaduras (la fijada entera en Modelo se reparte al soltar una), y cada refuerzo con su marca", () => {
    const grupos = gruposArmado({ tipo: "losas", forjado: "maciza", armado: forjado } as unknown as Parameters<typeof gruposArmado>[0]);
    const base = grupos.find((g) => g.ruta === "base.x-inf")!;
    const refuerzo = grupos.find((g) => g.elemento)!;
    expect(fijar(forjado, refuerzo, true).refuerzos[0]).toMatchObject({ fijo: true });
    const entera = { ...forjado, baseFija: true };
    expect(estaFijo(entera, base)).toBe(true);
    const suelta = fijar(entera, base, false) as unknown as { baseFija?: boolean; fijas: string[] };
    expect(suelta.baseFija).toBeUndefined();
    expect(suelta.fijas).toEqual(["base.x-sup", "base.y-inf", "base.y-sup"]);
    expect(soltarTodo(fijar(entera, refuerzo, true), grupos)).toEqual(forjado);
  });

  it("con el primer dato de una armadura opcional ya está entera (lo demás, lo del centro); sin él, se quita", () => {
    const b = borradorArmado(vano(2), VIGAS);
    expect(completar(VIGAS, { ...b, "superiorInicio.n": "4" }, "superiorInicio.n")).toMatchObject({ "superiorInicio.n": "4", "superiorInicio.diametro": "12" });
    expect(completar(VIGAS, { ...b, "cercosFin.separacion": "100" }, "cercosFin.separacion")).toMatchObject({ "cercosFin.diametro": "6", "cercosFin.separacion": "100" });
    // Lo que no es opcional se deja como se escriba
    expect(completar(VIGAS, { ...b, "inferior.n": "" }, "inferior.n")["inferior.diametro"]).toBe("16");
    expect(vaciarSinPrimero(VIGAS, { ...b, "superiorInicio.n": "", "superiorInicio.diametro": "12" })["superiorInicio.diametro"]).toBe("");
  });

  it("una misma armadura en los vanos que cruza; null la quita, y es decisión suya; un vano sin armado se salta", () => {
    const destinos = [
      { clave: "V1/0", viga: "V1", ruta: "superior" },
      { clave: "V1/1", viga: "V1", ruta: "superior" },
      { clave: "V2/0", viga: "V2", ruta: "superior" },
    ];
    const r = ponerEnVanos(armado, destinos, { n: 3, diametro: 16 });
    for (const v of [0, 1]) expect(r.vigas!.V1![v]).toMatchObject({ superior: { n: 3, diametro: 16 }, fijas: ["superior"] });
    expect(r.vigas!.V2).toEqual(armado.vigas!.V2);
    // Los dos lados de un apoyo: cada uno, en su zona
    const lados = [{ clave: "V1/0", viga: "V1", ruta: "superiorFin" }, { clave: "V1/1", viga: "V1", ruta: "superiorInicio" }];
    const con = ponerEnVanos(armado, lados, { n: 4, diametro: 12 });
    expect(con.vigas!.V1![0]!.superiorFin).toEqual({ n: 4, diametro: 12 });
    expect(con.vigas!.V1![1]!.superiorInicio).toEqual({ n: 4, diametro: 12 });
    const sin = ponerEnVanos(con, lados, null);
    expect(sin.vigas!.V1![0]!.superiorFin).toBeUndefined();
    expect(sin.vigas!.V1![0]!.fijas).toEqual(["refuerzoFin"]);
    expect(armado.vigas!.V1![0]).toEqual(vano(2));
  });

  it("CO2-m: la superior de un apoyo se lee como corridas más refuerzo, y escribir una manera quita la otra", () => {
    const leer = (v: object) => leerArmado({ vigas: { V1: [v] } } as unknown as ArmadoProyecto, "vigas", { pieza: "V1", clave: "V1/0" });
    const c = vano(2);
    expect(leer({ ...c, superiorInicio: { n: 3, diametro: 12 }, fijas: ["inferior", "superiorInicio"] })).toEqual({ ...c, refuerzoInicio: { n: 1, diametro: 12 }, fijas: ["inferior", "refuerzoInicio"] });
    // La misma que la corrida, sin refuerzo; de otro diámetro o con menos barras, entera
    expect(leer({ ...c, superiorFin: { n: 2, diametro: 12 } })).toEqual(c);
    const otra = { ...c, superiorFin: { n: 3, diametro: 16 }, fijas: ["superiorFin"] };
    expect(leer(otra)).toEqual(otra);
    // Un apoyo que el usuario ha dejado sin refuerzo sigue siendo suyo
    expect(leer({ ...c, fijas: ["superiorFin"] })).toEqual({ ...c, fijas: ["refuerzoFin"] });
    const r = ponerEnVanos({ vigas: { V1: [otra] } } as unknown as ArmadoProyecto, [{ clave: "V1/0", viga: "V1", ruta: "refuerzoFin" }], { n: 1, diametro: 16 });
    expect(r.vigas!.V1![0]).toEqual({ ...c, refuerzoFin: { n: 1, diametro: 16 }, fijas: ["refuerzoFin"] });
    const b = borradorArmado(c, VIGAS);
    expect(completar(VIGAS, { ...b, "refuerzoFin.diametro": "16" }, "refuerzoFin.diametro")).toMatchObject({ "refuerzoFin.n": "1" });
    expect(completar(VIGAS, { ...b, "refuerzoInferior.n": "1" }, "refuerzoInferior.n")).toMatchObject({ "refuerzoInferior.diametro": "16" });
  });
});
