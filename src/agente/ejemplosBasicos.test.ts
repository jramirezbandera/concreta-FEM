/**
 * Los casos básicos de la app (`ejemplos/basicos/`, de `scripts/ejemplos/basicos.ts`): estructuras de manual cuya
 * descripción dice cuánto tiene que dar. Aquí se comprueba que el programa da esas cuentas, que son las de su
 * fórmula, y que lo que no hay que armar cumple.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import type { Respuesta } from "../compilador/consultas.ts";
import { comprobarBarras } from "../comprobaciones/barras.ts";
import { contextosDe } from "../comprobaciones/madera/comprobar.ts";
import { comprobarPilares } from "../comprobaciones/pilares.ts";
import { comprobarVigas } from "../comprobaciones/vigas.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { leerProyecto, type Proyecto } from "./proyecto.ts";
import { sensatezPrevia } from "./sensatez.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
const BASICOS = ["vigas", "continua", "portico", "arriostrado", "cercha", "nudillo", "losa", "muro"];

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const si = <T>(r: Respuesta<T>): T => {
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join(" "));
  return r.valor;
};

function abrir(k: string) {
  const l = leerProyecto(readFileSync(join(RAIZ, "ejemplos", "basicos", `${k}.json`), "utf8"));
  if (!l.valido) throw new Error(`${k}: ${l.diagnosticos.map((d) => d.mensaje).join(" ")}`);
  const p: Proyecto = l.proyecto;
  const c = compilar(p.modelo, p.opciones);
  if (!c.valido) throw new Error(`${k}: ${c.diagnosticos.map((d) => d.mensaje).join(" ")}`);
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(`${k}: ${r.diagnosticos.map((d) => d.mensaje).join(" ")}`);
  const q = new Consultas(p.modelo, c, r.casos, p.opciones ?? {}, r.modal);
  const indice = (id: string) => q.fisico.casos.findIndex((x) => x.id === id);
  return {
    p,
    q,
    indice,
    /** Los factores de un caso solo. */
    solo: (id: string) => q.fisico.casos.map((x) => (x.id === id ? 1 : 0)),
    /** El axil de una barra a media longitud, en un caso. */
    N: (barra: string, caso: string) => si(q.barra(barra)).centro.esfuerzos[6 * indice(caso)]!,
  };
}

/** A menos del tanto por ciento `tol` de `teoria`. */
const cerca = (x: number, teoria: number, tol = 1) => expect(Math.abs(x / teoria - 1) * 100, `${x} frente a ${teoria}`).toBeLessThan(tol);

describe("los casos básicos de la app", () => {
  it("son los de scripts/ejemplos/basicos.ts, sin ninguno de más", () => {
    expect(readdirSync(join(RAIZ, "ejemplos", "basicos")).sort()).toEqual(BASICOS.map((k) => `${k}.json`).sort());
  });

  it.each(BASICOS)("%s: calcula, dice qué mirar y lo de acero y de madera cumple", (k) => {
    const { p, q } = abrir(k);
    expect(p.descripcion!.length).toBeGreaterThan(200);
    const op = { ...(p.armado?.acero ? { acero: p.armado.acero } : {}), ...contextosDe(p.obra, p.armado) };
    const [x, v, b] = [si(comprobarPilares(q, undefined, undefined, op)), si(comprobarVigas(q, undefined, undefined, op)), si(comprobarBarras(q, op))];
    const piezas = [...x.pilares.flatMap((y) => y.tramos), ...v.vigas.flatMap((y) => y.vanos), ...b.barras].filter((y) => "origen" in y && (y.origen === "acero" || y.origen === "madera"));
    expect(piezas.filter((y) => !y.cumple || y.pendientes.length)).toEqual([]);
    if (!["continua", "losa", "muro"].includes(k)) expect(piezas.length).toBeGreaterThan(2);
    // Nada raro que explicar, salvo que las vigas son esbeltas
    expect(sensatezPrevia(p.modelo).flatMap((c) => (c.codigo === "sensatez/esbeltez-viga" ? [] : c.avisos.map((a) => a.mensaje)))).toEqual([]);
  });

  it("vigas: q·L²/8, 9·q·L²/128, q·L²/12, q·L²/24 y q·L²/2", () => {
    const { q, solo } = abrir("vigas");
    const My = (id: string) => ((e) => [e.maxMy.valor, e.minMy.valor] as const)(si(q.vano(id, 0, solo("Q"))));
    cerca(My("V1")[0], (10 * 36) / 8, 0.01);
    cerca(My("V2")[1], (-10 * 36) / 8, 1);
    cerca(My("V2")[0], (9 * 10 * 36) / 128, 1);
    cerca(My("V3")[1], (-10 * 36) / 12, 0.01);
    cerca(My("V3")[0], (10 * 36) / 24, 0.01);
    cerca(My("V4")[1], (-10 * 9) / 2, 0.01);
  });

  it("continua: 0,08, 0,10 y 0,025 de q·L²", () => {
    const { q, solo } = abrir("continua");
    const e = [0, 1, 2].map((i) => si(q.vano("V1", i, solo("CM"))));
    for (const i of [0, 2]) cerca(e[i]!.maxMy.valor, 0.08 * 500, 1);
    cerca(e[1]!.maxMy.valor, 0.025 * 500, 2);
    for (const x of e) cerca(x.minMy.valor, -0.1 * 500, 1);
  });

  it("portico: el momento se reparte entre el centro y los nudos, y el empuje, entre los dos pilares", () => {
    const { q, solo, indice } = abrir("portico");
    const cm = si(q.vano("V1", 0, solo("CM")));
    cerca(cm.maxMy.valor, 96, 1);
    // Isostático: lo del centro y lo del nudo suman q·L²/8 (el nudo, en el eje del pilar)
    const V = (15 * 8) / 2;
    const caraAEje = V * 0.1 - (15 * 0.1 ** 2) / 2;
    cerca(cm.maxMy.valor - cm.minMy.valor + caraAEje, 120, 0.1);
    const pilares = ["P1", "P2"].map((id) => si(q.pilar(id))[0]!);
    const w = 6 * indice("W");
    cerca(pilares.reduce((s, t) => s + t.base.esfuerzos[w + 2]!, 0), 20, 0.01);
    for (const t of pilares) {
      cerca(t.base.esfuerzos[w + 2]!, 10, 1);
      expect(t.base.esfuerzos[w + 4]! * t.cabeza.esfuerzos[w + 4]!, "en S").toBeLessThan(0);
    }
  });

  it("arriostrado: con el viento, las diagonales de abajo se llevan el de todas las plantas", () => {
    const { q, N } = abrir("arriostrado");
    const caso = q.fisico.casos.find((c) => c.id.startsWith("W+X"))!.id;
    // Lo que empuja el viento: las puntuales que pone el programa en cada planta
    const F = (q.fisico.cargas ?? []).filter((c) => c.caso === caso).reduce((s, c) => s + (c.tipo === "puntual" ? (c.F?.[0] ?? 0) : 0), 0);
    expect(F).toBeGreaterThan(10);
    const coseno = 6 / Math.hypot(6, 3);
    cerca((Math.abs(N("DX1-1", caso)) + Math.abs(N("DX1-2", caso))) * coseno, F, 1);
  });

  it("cercha: M/h en los cordones y el cortante en las diagonales", () => {
    const { N } = abrir("cercha");
    for (const c of ["C1", "C2"]) {
      cerca(N(`${c}-CS`, "CM"), -64, 1);
      cerca(N(`${c}-CI`, "CM"), 60, 1);
      cerca(N(`${c}-D1`, "CM"), 28 * Math.SQRT2, 1);
      for (let i = 1; i <= 8; i++) expect(N(`${c}-D${i}`, "CM"), `diagonal ${i}`).toBeGreaterThan(0);
    }
  });

  it("nudillo: el nudillo, comprimido, el empuje hacia fuera y el equilibrio de medio par en la hilera", () => {
    const { q, N, indice } = abrir("nudillo");
    const j = 6 * indice("CM");
    const R = si(q.reacciones("AI4")).resultante;
    const [H, V, nu] = [R[j]!, R[j + 2]!, -N("NU4", "CM")];
    expect(nu).toBeGreaterThan(1);
    expect(H, "el apoyo empuja hacia dentro").toBeGreaterThan(1);
    // 1 kN/m² en 80 cm de ancho y todo el largo del par
    const W = 0.8 * Math.hypot(3.5, 2.45);
    cerca(V * 3.5 - W * 1.75 - H * 2.45 + nu * (2.45 - 1.6) + 100, 100, 0.05);
  });

  it("losa: los momentos y la flecha de la placa de Navier", () => {
    const { q, solo, indice } = abrir("losa");
    const D = ((22000 * 3.3 ** 0.3 * 1000) / 12) * (0.2 ** 3 / (1 - 0.2 ** 2));
    cerca(si(q.flechas("L1", solo("Q"))).maxima.flecha, (0.00406 * 5 * 6 ** 4) / D, 4);
    // La franja de 1 m junto al centro: algo menos que los 0,044·q·L² del punto
    for (const id of ["L1:X3", "L1:Y3"]) {
      const e = si(q.franja(id)).estaciones.find((x) => Math.abs(x.s - 3) < 0.13)!;
      const m = e.medios[3 * indice("Q")]!;
      expect(m).toBeGreaterThan(0.93 * 0.0442 * 180);
      expect(m).toBeLessThan(0.0442 * 180);
    }
  });

  it("muro: K·γ·h³/6 y K·γ·h²/2 en la base, y nada arriba", () => {
    const { q, indice } = abrir("muro");
    const e = si(q.franjaMuro("M1:T1:V4")).estaciones;
    const c = indice("E");
    cerca(Math.abs(e[0]!.medios[3 * c]!), (0.33 * 18 * 27) / 6, 1);
    cerca(Math.abs(e[0]!.cortantes[c]!), (0.33 * 18 * 9) / 2, 1);
    expect(Math.abs(e[e.length - 1]!.medios[3 * c]!)).toBeLessThan(0.05);
  });
});
