/**
 * Fase PL, PL4 (`docs/fem3d/planos.md` §13): el cuadro de pilares, la cimentación y los muros.
 *
 * - Está todo lo armado, y lo que no se dibuja se dice.
 * - Se lee: ningún texto pisa a otro ni se sale, y cada cota dice lo que mide.
 * - El acero de cada cuadro es el de su despiece, y pinchar algo da la parte de la que sale.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ComprobacionesInforme } from "../agente/informe.ts";
import type { Proyecto } from "../agente/proyecto.ts";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { cotasPlantas } from "../compilador/cotas.ts";
import { copiarGrupo, gruposArmado } from "../editor/armadoBarras.ts";
import { geometriaZapata } from "../editor/zapatas.ts";
import { enPapel, esquinasTexto, mPorMm, partesCota, type Lamina } from "./dibujo.ts";
import { motivosBorrador } from "./estado.ts";
import { juegoPlanos, type ProyectoPlanos } from "./juego.ts";
import { murosPlano } from "./muros.ts";
import { pilaresDespiezados } from "./pilares.ts";
import { sePisan } from "./rotulos.ts";
import { zonasLamina } from "./zonas.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
const leer = (n: string) => JSON.parse(readFileSync(join(RAIZ, "ejemplos", "app", `${n}.json`), "utf8")) as Proyecto;
const consultas = (m: ModeloFisico, opciones?: Proyecto["opciones"]) => {
  const c = compilar(m, opciones);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
  return new Consultas(m, c, new Array(c.modelo.casos.length) as never, opciones ?? {});
};
const b = (diametro: number, separacion: number) => ({ diametro, separacion });

/** Un armado para todos los pilares, los muros y su cimentación: lo que se dibuja no depende de que cumpla. */
function armadoDe(f: ModeloFisico): ArmadoProyecto {
  const plantas = f.plantas.map((p) => p.id);
  const cotas = cotasPlantas(f.plantas);
  const hormigon = (s: string) => {
    const x = f.secciones.find((y) => y.id === s);
    return x && x.forma === "rectangular" && f.materiales.find((m) => m.id === x.material)?.tipo === "hormigon";
  };
  const pilares: Record<string, object> = {};
  for (const p of f.pilares ?? []) if (hormigon(p.seccion)) pilares[p.id] = Object.fromEntries(plantas.slice(plantas.indexOf(p.hasta), plantas.indexOf(p.desde)).map((c, i) => [c, { esquinas: 16, caraB: { n: 1 + (i % 2), diametro: 12 }, caraH: { n: 1, diametro: 12 }, cercos: b(8, 150), ...(i ? { cercosPie: b(8, 100) } : {}) }]));
  const muros: Record<string, object> = {};
  for (const w of f.muros ?? []) {
    const z = cotas[plantas.indexOf(w.desde)]!;
    muros[w.id] = {
      vertical: { izquierda: b(10, 200), derecha: b(12, 200) },
      horizontal: { izquierda: b(10, 150), derecha: b(10, 200) },
      refuerzos: [{ direccion: "vertical", cara: "izquierda", s: [0, 1], z: [z, z + 1.2], barras: b(12, 200) }, { direccion: "vertical", cara: "derecha", s: [0.2, 1.2], z: [z + 0.4, z + 1.5], barras: b(16, 200) }],
      horquillas: { diametro: 6, porM2: 4 },
      dinteles: Object.fromEntries((w.huecos ?? []).map((_, i) => [`${w.id}:H${i + 1}`, { inferior: { n: 2, diametro: 16 }, superior: { n: 2, diametro: 12 }, cercos: b(8, 150) }])),
    };
  }
  const ultima = plantas[plantas.length - 1]!;
  const enMuro = (x: number, y: number) => (f.muros ?? []).some((w) => w.puntos.slice(1).some((q, i) => {
    const a = w.puntos[i]!;
    const [dx, dy] = [q[0]! - a[0]!, q[1]! - a[1]!];
    const t = Math.min(1, Math.max(0, ((x - a[0]!) * dx + (y - a[1]!) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - a[0]! - t * dx, y - a[1]! - t * dy) < 0.5;
  }));
  const zapatas = Object.fromEntries((f.pilares ?? []).filter((p) => p.desde === ultima && geometriaZapata(f, p.id) && !enMuro(p.x, p.y)).map((p, i) => [p.id, { B: 2 + 0.25 * (i % 3), L: 2, h: 0.5, inferior: { x: b(16, 200), y: b(16, 225) } }]));
  const zapatasCorridas = Object.fromEntries((f.muros ?? []).map((w) => [w.id, { vueloIzquierda: 0.6, vueloDerecha: 0.4, h: 0.5, inferior: { transversal: b(12, 200), longitudinal: b(12, 250) } }]));
  return { pilares, muros, zapatas, zapatasCorridas } as unknown as ArmadoProyecto;
}

/** Ningún texto pisa a otro ni se sale de la hoja. */
function seLee(l: Lamina): void {
  const ts = enPapel(l).flatMap((g) => g.primitivas.flatMap((q) => (q.tipo === "texto" && q.capa !== "borrador" ? [{ q, e: esquinasTexto(q, 1) }] : [])));
  for (const { q, e } of ts) for (const [x, y] of e) if (!(x > 0 && x < l.ancho && y > 0 && y < l.alto)) expect.fail(`${l.numero} «${q.texto}» se sale`);
  const caja = ts.map((t) => [Math.min(...t.e.map((v) => v[0])), Math.max(...t.e.map((v) => v[0]))] as const);
  const orden = ts.map((_, i) => i).sort((x, y) => caja[x]![0] - caja[y]![0]);
  const mal: string[] = [];
  orden.forEach((i, k) => {
    for (let j = k + 1; j < orden.length && caja[orden[j]!]![0] < caja[i]![1]; j++) if (sePisan(ts[i]!.e, ts[orden[j]!]!.e)) mal.push(`«${ts[i]!.q.texto}» y «${ts[orden[j]!]!.q.texto}»`);
  });
  expect(mal, `${l.numero} ${l.titulo}`).toEqual([]);
}
const textos = (l: Lamina) => enPapel(l).flatMap((g) => g.primitivas.flatMap((q) => (q.tipo === "texto" ? [q.texto] : [])));
const SUELTAS = ["pilares", "cimentacion", "muros"];

describe.each(["vivienda", "viviendas", "muestrario", "nucleo", "edificio"])("PL4 · «%s»", (nombre) => {
  const { armado: _, ...p } = leer(nombre);
  const proyecto: ProyectoPlanos = { ...p, armado: armadoDe(p.modelo) };
  const q = consultas(p.modelo, p.opciones);
  const j = juegoPlanos(proyecto, { consultas: q });
  const ls = j.laminas.filter((l) => SUELTAS.includes(l.tipo));

  it("se lee, y cada cota dice lo que mide", () => {
    expect(ls.length).toBeGreaterThan(1);
    for (const l of ls) {
      seLee(l);
      for (const v of l.ventanas)
        for (const c of v.dibujo.primitivas) {
          if (c.tipo !== "cota") continue;
          const { p: a, q: z } = partesCota(c, mPorMm(v.dibujo.escala));
          const dicho = Number(c.texto.replace(",", ".")) * (c.texto.includes(",") ? 1 : 0.01);
          expect(Math.abs(dicho - Math.hypot(z[0] - a[0], z[1] - a[1])), `${l.numero}: ${c.texto}`).toBeLessThanOrEqual(0.0051);
        }
    }
  });

  it("está todo lo armado: cada pilar, cada zapata y cada muro", () => {
    const de = (tipo: string) => ls.filter((l) => l.tipo === tipo).flatMap((l) => zonasLamina(l)).flatMap((z) => (z.de.tipo === "armado" ? z.de.partes : []));
    expect(new Set(de("pilares").map((x) => x.clave))).toEqual(new Set(Object.entries(proyecto.armado!.pilares!).flatMap(([id, x]) => Object.keys(x).map((c) => `${id}/${c}`))));
    expect(new Set(de("cimentacion").map((x) => x.clave))).toEqual(new Set([...Object.keys(proyecto.armado!.zapatas!), ...Object.keys(proyecto.armado!.zapatasCorridas!).map((m) => `ZK:${m}`)]));
    expect(new Set(de("muros").map((x) => x.pieza))).toEqual(new Set(Object.keys(proyecto.armado!.muros!)));
    for (const m of murosPlano(p.modelo, proyecto.armado, p.obra).muros) m.tramos.forEach((_x, i) => expect(ls.flatMap(textos).some((t) => t.startsWith(`Muro ${m.g.muro}${m.tramos.length > 1 ? `, tramo ${i + 1}` : ""}`))).toBe(true));
  });

  it("el acero del cuadro de pilares es el de sus despieces", () => {
    const kg = pilaresDespiezados(q, p.modelo, proyecto.armado, p.obra).reduce((s, x) => s + x.despiece.acero.reduce((t, a) => t + a.kg, 0), 0);
    const total = ls.filter((l) => l.tipo === "pilares").reduce((s, l) => {
      const t = textos(l);
      const i = t.lastIndexOf("Total");
      return s + (i < 0 ? 0 : Number([...t.slice(i + 1)].find((x) => /^[\d,]+$/.test(x))!.replace(",", ".")));
    }, 0);
    expect(Math.abs(total - kg)).toBeLessThanOrEqual(1 * ls.length);
  });
});

describe("PL4 · lo que se avisa", () => {
  const { armado: _, ...p } = leer("nucleo");
  const armado = armadoDe(p.modelo);
  const q = consultas(p.modelo, p.opciones);

  it("sin calcular no salen los pilares ni la cimentación, y se dice", () => {
    const j = juegoPlanos({ ...p, armado });
    expect(j.laminas.some((l) => l.tipo === "pilares" || l.tipo === "cimentacion")).toBe(false);
    expect(j.avisos.join(" ")).toMatch(/pilares/);
  });

  it("un muro o una zapata sin armar se nombran", () => {
    const id = p.modelo.muros![0]!.id;
    const uno = Object.keys(armado.zapatas!)[0]!;
    const j = juegoPlanos({ ...p, armado: { ...armado, muros: {}, zapatas: { ...armado.zapatas, [uno]: {} } } }, { consultas: q });
    expect(j.avisos.join(" ")).toContain(`Muros sin armado, sin dibujar: ${id}.`);
    expect(j.avisos.join(" ")).toMatch(new RegExp(`Cimentación sin medidas o sin armar, sin dibujar: .*zapata de ${uno}`));
  });

  it("lo que no cumple deja en borrador su lámina, y no las demás", () => {
    const pilar = Object.keys(armado.pilares!)[0]!;
    const m = motivosBorrador(p.modelo, armado, { tipos: [{ tipo: "pilares", partes: [{ pieza: pilar, parte: "", cumple: false, origen: "proyecto", pendientes: [] }] }] } as unknown as ComprobacionesInforme);
    const j = juegoPlanos({ ...p, armado }, { consultas: q, borrador: m });
    expect(j.laminas.find((l) => l.tipo === "pilares")!.borrador.join()).toContain(pilar);
    expect(j.laminas.find((l) => l.tipo === "muros")!.borrador.join()).not.toContain(pilar);
  });

  it("lo escrito en un pilar pasa a los que se dibujan con él sin tocar lo demás", () => {
    const a = { esquinas: 16, caraB: { n: 1, diametro: 12 }, cercos: b(8, 150), fijas: ["cercos"] };
    const grupos = gruposArmado({ tipo: "pilares", armado: a });
    const caraB = grupos.find((g) => g.ruta === "caraB")!;
    expect(copiarGrupo({ ...a, caraB: { n: 2, diametro: 16 }, fijas: ["caraB"] }, a, caraB)).toEqual({ ...a, caraB: { n: 2, diametro: 16 }, fijas: ["caraB", "cercos"] });
    // Quitado un grupo opcional, se quita también en el otro
    const { caraB: _c, ...sin } = a;
    expect(copiarGrupo({ ...sin, fijas: ["caraB"] }, a, caraB)).toEqual({ ...sin, fijas: ["caraB", "cercos"] });
  });
});

describe("PL4 · las vigas de cimentación y los encepados", () => {
  const { armado: _, ...p } = leer("vivienda");
  const [p1, p2, p3] = p.modelo.pilares!.filter((x) => geometriaZapata(p.modelo, x.id)).map((x) => x.id) as [string, string, string];
  const q = consultas(p.modelo, p.opciones);
  const z = { B: 0.8, L: 0.8, h: 0.5, inferior: { x: b(12, 200), y: b(12, 200) } };

  it("una viga entre dos zapatas, con sus barras y pinchable", () => {
    const armado = { zapatas: { [p1]: z, [p2]: z }, vigasCimentacion: { VC1: { de: p1, a: p2, b: 0.3, h: 0.4, armado: { inferior: { n: 3, diametro: 12 }, superior: { n: 3, diametro: 16 }, cercos: b(8, 200) } } } } as unknown as ArmadoProyecto;
    const l = juegoPlanos({ ...p, armado }, { consultas: q }).laminas.find((x) => x.titulo === "Cimentación: vigas")!;
    seLee(l);
    expect(textos(l).some((t) => /^3Ø16 L=\d+$/.test(t))).toBe(true);
    expect(textos(l)).toContain(`Viga VC1, de atado, entre ${p1} y ${p2}`);
    const zs = zonasLamina(l).map((x) => x.de);
    expect(zs.length).toBeGreaterThan(0);
    for (const x of zs) expect(x).toEqual({ tipo: "armado", de: "zapatas", partes: [{ pieza: "VC1", clave: `VC:${p1}>${p2}` }] });
  });

  it("los encepados, en el replanteo con sus micropilotes y en su detalle", () => {
    const e = { n: 4, separacion: 0.75, h: 0.6, inferior: { diametro: 16, nx: 4 }, superior: { diametro: 12, n: 2 }, cercos: b(10, 200), caras: b(10, 200), malla: b(10, 200) };
    const armado = { encepados: { [p1]: e, [p2]: e, [p3]: { ...e, n: 3 } }, micropilote: { tubo: { de: 88.9, e: 9 }, longitud: 10, placa: 200 } } as unknown as ArmadoProyecto;
    const j = juegoPlanos({ ...p, armado }, { consultas: q });
    const r = j.laminas.find((l) => /cimentación/i.test(l.titulo) && l.tipo === "replanteo")!;
    expect(r.ventanas[0]!.dibujo.primitivas.filter((x) => x.tipo === "circulo" && x.capa === "cimentacion")).toHaveLength(11);
    const l = j.laminas.find((x) => x.titulo === "Cimentación: detalles")!;
    seLee(l);
    seLee(r);
    expect(textos(l).filter((t) => /^Encepados? de/.test(t))).toHaveLength(2);
    expect(textos(l).join(" ")).toMatch(/Tirantes: 4Ø16 por banda/);
  });
});
