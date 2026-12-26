/**
 * El cuadro de pilares (`docs/fem3d/comprobaciones.md` §8.60): qué va en cada casilla y lo que cambia
 * editar varios tramos a la vez, sin tocar nada más.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import { leerProyecto, VERSION_ESQUEMA, type Proyecto } from "../agente/proyecto.ts";
import type { ArmadoTramoPilar } from "../comprobaciones/armado.ts";
import { cuadroPilares } from "../comprobaciones/cuadroPilares.ts";
import { solapesPilar } from "../comprobaciones/solapes.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { entradaAcero, seccionDeEntrada } from "../secciones/catalogoAcero.ts";
import { gruposArmado, leerArmado } from "./armadoBarras.ts";
import { escribirCampo, fijarEnElegidos, fijoEnTodos, gruposElegidos, pegarArmado, quitarDeElegidos, seccionEnElegidos, valoresComunes, VARIOS, type TramoElegido } from "./cuadroPilares.ts";
import { aplicar } from "./operaciones.ts";

const modelo = {
  plantas: [
    { id: "CUB", altura: null },
    { id: "N1", altura: 3 },
    { id: "PB", altura: 3 },
    { id: "CIM", altura: 4 },
  ],
  materiales: [
    { id: "HA-25", tipo: "hormigon", fck: 25 },
    { id: "S275", tipo: "acero" },
  ],
  secciones: [
    { id: "P30x30", material: "HA-25", forma: "rectangular", b: 0.3, h: 0.3 },
    { id: "P30x50", material: "HA-25", forma: "rectangular", b: 0.3, h: 0.5 },
    { id: "D40", material: "HA-25", forma: "circular", D: 0.4 },
    { ...seccionDeEntrada(entradaAcero("HEB", "200")!, "S275"), id: "HEB200" },
  ],
  pilares: [
    { id: "P1", x: 0, y: 0, desde: "CIM", hasta: "CUB", seccion: "P30x30", tramos: [{ planta: "PB", seccion: "P30x50" }] },
    { id: "P2", x: 5, y: 0, desde: "CIM", hasta: "CUB", seccion: "P30x30", tramos: [{ planta: "PB", seccion: "P30x50" }] },
    { id: "P3", x: 9, y: 0, desde: "PB", hasta: "N1", seccion: "D40" },
    { id: "P4", x: 14, y: 0, desde: "CIM", hasta: "PB", seccion: "HEB200" },
  ],
  casos: [{ id: "G" }],
  cargas: [],
} as unknown as ModeloFisico;

const A: ArmadoTramoPilar = { esquinas: 16, cercos: { diametro: 6, separacion: 200 }, cercosPie: { diametro: 6, separacion: 100 }, cercosCabeza: { diametro: 6, separacion: 100 } };
const B: ArmadoTramoPilar = { esquinas: 20, caraH: { n: 1, diametro: 16 }, cercos: { diametro: 6, separacion: 150 } };
const C: ArmadoTramoPilar = { anillo: { n: 8, diametro: 16 }, cercos: { diametro: 6, separacion: 150 } };
const armado: ArmadoProyecto = { pilares: { P1: { CUB: A, N1: A, PB: B }, P2: { CUB: { ...A, fijas: ["esquinas"] }, N1: A, PB: B }, P3: { N1: C } } };
const t = (pilar: string, planta: string, forma: TramoElegido["forma"] = "rectangular"): TramoElegido => ({ clave: `${pilar}/${planta}`, pilar, planta, forma });
const de = (a: ArmadoProyecto, x: TramoElegido) => leerArmado(a, "pilares", { pieza: x.pilar, planta: x.planta, clave: x.clave }) as unknown as ArmadoTramoPilar;

describe("cuadroPilares", () => {
  it("una fila por tramo de planta a planta, de arriba abajo, y una columna por pilar; donde no llega, nada", () => {
    const c = cuadroPilares(modelo, armado.pilares);
    expect(c.filas.map((f) => [f.cabeza, f.base])).toEqual([["CUB", "N1"], ["N1", "PB"], ["PB", "CIM"]]);
    expect(c.columnas.map((x) => x.pilares)).toEqual([["P1"], ["P2"], ["P3"], ["P4"]]);
    expect(c.columnas[2]!.casillas.map((x) => x?.tramos[0]!.clave ?? null)).toEqual([null, "P3/N1", null]);
    expect(c.columnas[0]!.casillas[2]).toMatchObject({ seccion: "P30x50", medidas: { b: 300, h: 500 }, armado: B, cambia: { seccion: false, barras: false } });
    expect(c.columnas[0]!.casillas[1]!.cambia).toEqual({ seccion: true, barras: true });
    expect(c.columnas[0]!.casillas[0]!.cambia).toEqual({ seccion: false, barras: false });
    // Un perfil no se arma, pero ocupa lo suyo
    expect(c.columnas[3]!.casillas[2]).toMatchObject({ material: "acero", caja: { b: 200, h: 200 } });
    expect(c.columnas[3]!.casillas[2]!.medidas).toBeUndefined();
    expect(c.lado).toBeCloseTo(500, 9);
  });

  it("el solape es el de su mayor barra, con el hormigón y el acero de la obra", () => {
    const c = cuadroPilares(modelo, armado.pilares, { fyk: 400 });
    expect(c.columnas[0]!.casillas[2]!.solape).toBe(solapesPilar(25, { fyk: 400 })[20]);
    expect(c.columnas[0]!.casillas[0]!.solape).toBe(solapesPilar(25, { fyk: 400 })[16]);
    expect(cuadroPilares(modelo, undefined).columnas[0]!.casillas[0]!.solape).toBeUndefined();
  });

  it("«los iguales, juntos»: misma sección y mismo armado en toda la altura, sea de quien sea lo escrito", () => {
    const c = cuadroPilares(modelo, armado.pilares, undefined, { agrupar: true });
    expect(c.columnas.map((x) => x.pilares)).toEqual([["P1", "P2"], ["P3"], ["P4"]]);
    expect(c.columnas[0]!.casillas[1]!.tramos.map((x) => x.clave)).toEqual(["P1/N1", "P2/N1"]);
    const otro = { ...armado.pilares, P2: { ...armado.pilares!.P2, N1: B } };
    expect(cuadroPilares(modelo, otro, undefined, { agrupar: true }).columnas.map((x) => x.pilares)).toEqual([["P1"], ["P2"], ["P3"], ["P4"]]);
  });
});

describe("editar desde el cuadro", () => {
  const [a, b, c] = [t("P1", "CUB"), t("P2", "PB"), t("P3", "N1", "circular")];

  it("los valores comunes, y «varios» donde no coinciden; con un circular, sus campos además", () => {
    const v = valoresComunes(armado, [a, b]);
    expect(v).toMatchObject({ esquinas: VARIOS, "caraH.n": VARIOS, "caraB.n": "", "cercos.diametro": "6", "cercos.separacion": VARIOS });
    expect(gruposElegidos([a, c]).map((g) => g.ruta || g.campos[0]!.ruta)).toEqual(["esquinas", "caraB", "caraH", "interiores", "anillo", "cercos", "cercosPie", "cercosCabeza"]);
    // Las esquinas son sólo del rectangular: el circular no las hace «varios»
    expect(valoresComunes(armado, [a, c])).toMatchObject({ esquinas: "16", "anillo.n": "8" });
    expect(gruposElegidos([t("P4", "PB", null)])).toEqual([]);
  });

  it("un campo va a todos, sólo él cambia en cada uno y queda como suyo", () => {
    const r = escribirCampo(armado, [a, b, c], "cercos.separacion", "120");
    if (!r.ok) throw new Error(r.error);
    expect(r.cambiados).toEqual(["P1/CUB", "P2/PB", "P3/N1"]);
    expect(de(r.armado, a)).toEqual({ ...A, cercos: { diametro: 6, separacion: 120 }, fijas: ["cercos"] });
    expect(de(r.armado, b)).toEqual({ ...B, cercos: { diametro: 6, separacion: 120 }, fijas: ["cercos"] });
    expect(de(r.armado, c)).toEqual({ ...C, cercos: { diametro: 6, separacion: 120 }, fijas: ["cercos"] });
    // Lo demás del proyecto, igual; y el de partida no se toca
    expect(r.armado.pilares!.P1!.N1).toEqual(A);
    expect(armado.pilares!.P1!.CUB).toEqual(A);
  });

  it("empezar unas intermedias con un solo campo, y quitarlas", () => {
    const r = escribirCampo(armado, [a], "caraB.n", "2");
    if (!r.ok) throw new Error(r.error);
    expect(de(r.armado, a).caraB).toEqual({ n: 2, diametro: 16 });
    const q = escribirCampo(r.armado, [a], "caraB.n", "");
    if (!q.ok) throw new Error(q.error);
    expect(de(q.armado, a).caraB).toBeUndefined();
  });

  it("en un tramo sin armado, un campo ya da un armado admisible; lo que no es un número se dice", () => {
    const r = escribirCampo(undefined, [a, c], "cercos.separacion", "150");
    if (!r.ok) throw new Error(r.error);
    const p: Proyecto = { esquema: VERSION_ESQUEMA, modelo };
    const x = aplicar(p, { op: "armado", armado: r.armado });
    expect(x.ok ? [] : x.errores).toEqual([]);
    expect(escribirCampo(armado, [a], "cercos.separacion", "x")).toMatchObject({ ok: false });
  });

  it("igualar o pegar: el armado entero, como suyo; un circular no toma el de un rectangular", () => {
    const r = pegarArmado(armado, [a, t("P1", "N1"), c, t("P4", "PB", null)], B);
    expect(r.cambiados).toEqual(["P1/CUB", "P1/N1"]);
    expect(r.saltados).toEqual(["P3/N1", "P4/PB"]);
    const { fijas, ...x } = de(r.armado, a);
    expect(x).toEqual(B);
    // Sin los cercos de los extremos que tenía: también es decisión suya
    expect(fijas).toEqual(["caraH", "cercos", "cercosCabeza", "cercosPie", "esquinas"]);
    expect(pegarArmado(r.armado, [a], B).cambiados).toEqual([]);
  });

  it("fijar y soltar un grupo o todo, y quitar el armado", () => {
    const g = gruposArmado({ tipo: "pilares" })[0]!;
    const [x, y] = [t("P1", "CUB"), t("P2", "CUB")];
    expect(fijoEnTodos(armado, [x, y], g)).toBeNull();
    const f = fijarEnElegidos(armado, [x, y], true, g);
    expect(fijoEnTodos(f, [x, y], g)).toBe(true);
    expect(fijoEnTodos(fijarEnElegidos(f, [x, y], false), [x, y], g)).toBe(false);
    expect(quitarDeElegidos(armado, [t("P3", "N1", "circular")]).pilares!.P3).toBeUndefined();
  });

  it("la sección: sólo en los tramos elegidos; en todo el pilar, la del pilar sin excepciones", () => {
    const uno = seccionEnElegidos(modelo, [t("P1", "N1"), t("P2", "N1")], "P30x50");
    if (!uno.ok || !uno.operacion) throw new Error("sin operación");
    const p = aplicar({ esquema: VERSION_ESQUEMA, modelo }, uno.operacion);
    if (!p.ok) throw new Error(JSON.stringify(p.errores));
    const [p1, p2, p3] = p.proyecto.modelo.pilares!;
    for (const q of [p1!, p2!]) expect([q.seccion, q.tramos]).toEqual(["P30x30", [{ planta: "N1", seccion: "P30x50" }, { planta: "PB", seccion: "P30x50" }]]);
    expect(p3).toEqual(modelo.pilares![2]);
    const todo = seccionEnElegidos(modelo, [t("P1", "CUB"), t("P1", "N1"), t("P1", "PB")], "P30x50");
    if (!todo.ok || !todo.operacion) throw new Error("sin operación");
    const q = aplicar({ esquema: VERSION_ESQUEMA, modelo }, todo.operacion);
    if (!q.ok) throw new Error("no se aplica");
    expect([q.proyecto.modelo.pilares![0]!.seccion, q.proyecto.modelo.pilares![0]!.tramos]).toEqual(["P30x50", undefined]);
    expect(seccionEnElegidos(modelo, [t("P1", "PB")], "P30x50")).toEqual({ ok: true, operacion: null });
  });

  it("en los ejemplos de la app: cada tramo del modelo, en una casilla y sólo en una", () => {
    for (const n of ["vivienda", "edificio", "1022", "nucleo"]) {
      const l = leerProyecto(readFileSync(join(import.meta.dirname, "..", "..", "validacion", "ejemplos", "app", `${n}.json`), "utf8"));
      if (!l.valido) throw new Error(n);
      const m = l.proyecto.modelo;
      const ids = m.plantas.map((x) => x.id);
      const esperadas = (m.pilares ?? []).flatMap((p) => ids.slice(ids.indexOf(p.hasta), ids.indexOf(p.desde)).map((x) => `${p.id}/${x}`));
      for (const agrupar of [false, true]) {
        const hay = cuadroPilares(m, l.proyecto.armado?.pilares, undefined, { agrupar }).columnas.flatMap((x) => x.casillas.flatMap((c) => c?.tramos.map((y) => y.clave) ?? []));
        expect([...hay].sort()).toEqual([...esperadas].sort());
      }
    }
  });
});
