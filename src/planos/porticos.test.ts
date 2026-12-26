/**
 * Fase PL, PL2 (`docs/fem3d/planos.md` §9): las láminas de los pórticos.
 *
 * Los pórticos sólo necesitan la compilación (sus apoyos y sus vanos), así que aquí no se calcula: el
 * armado es uno puesto a mano, con refuerzos, cercos de tres zonas y piel, para que salgan todos los casos.
 * Lo que se comprueba es lo que el plano dice frente al despiece: cada barra una vez, y el mismo acero.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Proyecto } from "../agente/proyecto.ts";
import type { ArmadoVanoViga } from "../comprobaciones/armado.ts";
import { pesoBarra } from "../comprobaciones/despieceVigas.ts";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { leerDxf } from "../dxf/lector.ts";
import { esquinasTexto, mPorMm, partesCota, type Dibujo, type Lamina, type Primitiva, type Vec2 } from "./dibujo.ts";
import { colocarDibujos, dxfLaminas } from "./dxf.ts";
import { claveViga, FALLA } from "./estado.ts";
import { negritaTtf, regularTtf } from "./fuentes/arimoTtf.ts";
import { juegoPlanos } from "./juego.ts";
import { pdfLaminas } from "./pdf.ts";
import { agruparPorticos, dibujoPortico, ESCALA_PORTICOS, numerarPorticos, partirPortico, vigasPorMuro, type PorticoNumerado } from "./porticos.ts";
import { sePisan } from "./rotulos.ts";
import { svgLamina } from "./svg.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
const leer = (n: string) => JSON.parse(readFileSync(join(RAIZ, "validacion", "ejemplos", "app", `${n}.json`), "utf8")) as Proyecto;
const consultas = (m: ModeloFisico, opciones?: Proyecto["opciones"]) => {
  const c = compilar(m, opciones);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join(" "));
  return new Consultas(m, c, new Array(c.modelo.casos.length) as never, opciones ?? {});
};
const VANO: ArmadoVanoViga = {
  inferior: { n: 3, diametro: 16 },
  superior: { n: 2, diametro: 12 },
  refuerzoInicio: { n: 2, diametro: 20 },
  refuerzoFin: { n: 2, diametro: 20 },
  refuerzoInferior: { n: 1, diametro: 20 },
  cercos: { diametro: 8, separacion: 250 },
  cercosInicio: { diametro: 8, separacion: 125 },
  cercosFin: { diametro: 8, separacion: 125 },
  piel: { n: 1, diametro: 12 },
};
/** Todas las vigas de hormigón, con el mismo armado en cada vano (`de` lo cambia en alguna). */
const armarTodas = (q: Consultas, m: ModeloFisico, de: (viga: string) => ArmadoVanoViga | null = () => VANO): Record<string, ArmadoVanoViga[]> =>
  Object.fromEntries(
    (m.vigas ?? []).flatMap((v) => {
      const r = q.viga(v.id);
      const a = de(v.id);
      return r.valido && a ? [[v.id, r.valor.vanos.map(() => a)]] : [];
    }),
  );
const con = (n: string, de?: (viga: string) => ArmadoVanoViga | null) => {
  const p = leer(n);
  const q = consultas(p.modelo, p.opciones);
  return { p: { ...p, armado: { ...p.armado, vigas: armarTodas(q, p.modelo, de) } } as Proyecto, q };
};
const nombre = (id: string) => id;

const textos = (ps: readonly Primitiva[]) => ps.flatMap((x) => (x.tipo === "texto" ? [x.texto] : []));
/** «3Ø16 L=465» → su cantidad, su diámetro y su largo, m. */
const barraDe = (t: string) => {
  const m = /^(\d+)Ø(\d+) L=(\d+)$/.exec(t);
  return m ? { n: +m[1]!, diametro: +m[2]!, largo: +m[3]! / 100 } : null;
};
const cercosDe = (t: string) => {
  const m = /^(\d+) cØ(\d+)c\/[\d,]+(?: \(\dR\))?(?: L=(\d+))?$/.exec(t);
  return m ? { n: +m[1]!, diametro: +m[2]!, largo: +(m[3] ?? 0) / 100 } : null;
};
const kilos = (xs: readonly { n: number; diametro: number; largo: number }[]) => xs.reduce((s, x) => s + x.n * x.largo * pesoBarra(x.diametro), 0);

/** Las esquinas, m, de cada texto de un dibujo (también los de sus cotas), con lo que dice. */
function cajasTexto(d: Dibujo): { t: string; q: Vec2[] }[] {
  const k = mPorMm(d.escala);
  return d.primitivas.flatMap((x) => {
    const t = x.tipo === "texto" ? x : x.tipo === "cota" ? partesCota(x, k).texto : null;
    return t ? [{ t: t.texto, q: esquinasTexto(t, k) }] : [];
  });
}

/** Un modelo de una planta con una viga de `luces` sobre pilares (y las que se añadan). */
function continua(luces: number[], h = 500): ModeloFisico {
  const xs = luces.reduce((s, l) => [...s, s[s.length - 1]! + l], [0]);
  return {
    plantas: [{ id: "N1", altura: null }, { id: "C", altura: 3 }],
    materiales: [{ id: "HA", tipo: "hormigon", fck: 25 }],
    secciones: [
      { id: "P", forma: "rectangular", b: 0.3, h: 0.3, material: "HA" },
      { id: "V", forma: "rectangular", b: 0.3, h: h / 1000, material: "HA" },
    ],
    pilares: xs.map((x, i) => ({ id: `P${i + 1}`, x, y: 0, desde: "C", hasta: "N1", seccion: "P" })),
    vigas: [{ id: "V1", planta: "N1", seccion: "V", puntos: [[0, 0], [xs[xs.length - 1]!, 0]] }],
    casos: [{ id: "G", pesoPropio: true }],
  } as unknown as ModeloFisico;
}

describe("PL2 · numerar y agrupar", () => {
  const { p, q } = con("muestrario");
  const xs = numerarPorticos(q, p.modelo, p.armado, p.obra?.armado);

  it("cada planta numera los suyos: los que van a lo ancho, de arriba abajo; luego los demás, de izquierda a derecha", () => {
    for (const planta of new Set(xs.map((x) => x.planta))) {
      const de = xs.filter((x) => x.planta === planta);
      expect(de.map((x) => x.numero)).toEqual(de.map((_, i) => i + 1));
      const medio = (x: PorticoNumerado): { ancho: boolean; m: Vec2 } => {
        const ps = x.portico.vigas.flatMap((v) => p.modelo.vigas!.find((y) => y.id === v.id)!.puntos);
        const [us, vs] = [ps.map((y) => y[0]!), ps.map((y) => y[1]!)];
        const [w, h] = [Math.max(...us) - Math.min(...us), Math.max(...vs) - Math.min(...vs)];
        return { ancho: w >= h, m: [(Math.max(...us) + Math.min(...us)) / 2, (Math.max(...vs) + Math.min(...vs)) / 2] };
      };
      const ms = de.map(medio);
      for (let i = 1; i < ms.length; i++) {
        const [a, b] = [ms[i - 1]!, ms[i]!];
        expect(a.ancho || !b.ancho).toBe(true);
        if (a.ancho && b.ancho) expect(b.m[1]).toBeLessThanOrEqual(a.m[1] + 0.25);
        if (!a.ancho && !b.ancho) expect(b.m[0]).toBeGreaterThanOrEqual(a.m[0] - 0.25);
      }
    }
    // Todas las vigas de hormigón, y cada una en un pórtico
    const vigas = xs.flatMap((x) => x.portico.vigas.map((v) => v.id));
    expect(new Set(vigas).size).toBe(vigas.length);
    expect(vigas.sort()).toEqual(p.modelo.vigas!.map((v) => v.id).sort());
  });

  it("los iguales se dibujan una vez, y con otro armado dejan de serlo", () => {
    const g = agruparPorticos(xs);
    expect(g.flatMap((x) => [x.primero, ...x.iguales]).length).toBe(xs.length);
    const con2 = g.find((x) => x.iguales.length)!;
    const viga = con2.iguales[0]!.portico.vigas[0]!.id;
    const otro = numerarPorticos(q, p.modelo, { ...p.armado, vigas: { ...p.armado!.vigas, [viga]: p.armado!.vigas![viga]!.map((v) => ({ ...v!, inferior: { n: 4, diametro: 16 } })) } }, p.obra?.armado);
    const de = agruparPorticos(otro).find((x) => x.primero.portico.id === con2.primero.portico.id)!;
    expect(de.iguales.some((x) => x.portico.vigas.some((v) => v.id === viga))).toBe(false);
  });

  it("una viga por dentro de un muro se señala, y las demás no", () => {
    const { p: n, q: qn } = con("nucleo");
    const de = numerarPorticos(qn, n.modelo, n.armado, n.obra?.armado).flatMap((x) => vigasPorMuro(x, n.modelo));
    expect(de.map((x) => x.viga).sort()).toEqual(["VX10", "VX5", "VY12", "VY6"]);
    expect(new Set(de.map((x) => x.muro))).toEqual(new Set(["NUCLEO"]));
  });
});

describe("PL2 · lo que dice el alzado", () => {
  const casos: [string, ModeloFisico, number][] = [
    ["entero", continua([5, 6, 4]), 400],
    ["en partes", continua([5, 6, 4, 7, 5, 6, 5]), 330],
    ["de un vano", continua([4]), 400],
  ];
  for (const [n, m, ancho] of casos)
    it(`${n}: cada barra y cada cerco una vez, con el acero del despiece`, () => {
      const q = consultas(m);
      const x = numerarPorticos(q, m, { vigas: armarTodas(q, m) } as never, undefined)[0]!;
      const partes = partirPortico(x.portico, ancho)!;
      expect(partes.length).toBe(n === "en partes" ? 4 : 1);
      // Las partes se siguen, de un eje de apoyo a otro, y lo que se ve cabe
      expect(partes[0]!.nucleo[0]).toBe(x.portico.x[0]);
      expect(partes[partes.length - 1]!.nucleo[1]).toBe(x.portico.x[1]);
      partes.slice(1).forEach((y, i) => {
        expect(y.nucleo[0]).toBe(partes[i]!.nucleo[1]);
        expect(x.portico.apoyos.map((a) => a.eje)).toContain(y.nucleo[0]);
      });
      for (const y of partes) expect((y.vista[1] - y.vista[0]) / mPorMm(ESCALA_PORTICOS)).toBeLessThanOrEqual(ancho + 1e-6);

      const ds = partes.map((y) => dibujoPortico({ primero: x, iguales: [] }, y, () => "A", nombre).dibujo);
      const ts = ds.flatMap((d) => textos(d.primitivas));
      const barras = ts.map(barraDe).filter((b) => b !== null);
      const deDespiece = x.despiece.barras.map((b) => ({ n: b.n, diametro: b.diametro, largo: Math.round(b.largo * 100) / 100 }));
      const orden = (a: { n: number; diametro: number; largo: number }, b: typeof a) => a.diametro - b.diametro || a.largo - b.largo || a.n - b.n;
      expect([...barras].sort(orden)).toEqual(deDespiece.sort(orden));
      const cercos = ts.map(cercosDe).filter((c) => c !== null);
      expect(cercos.reduce((s, c) => s + c.n, 0)).toBe(x.despiece.cercos.reduce((s, c) => s + c.n, 0));
      expect(Math.abs(kilos([...barras, ...cercos]) / x.despiece.acero.total - 1)).toBeLessThan(0.005);
      // Las barras de la otra parte, entre paréntesis y sin su largo
      expect(ts.some((t) => /^\(\d+Ø\d+\)$/.test(t))).toBe(partes.length > 1);
    });

  it("cada cota dice lo que mide, y ningún texto pisa a otro", () => {
    for (const [, m, ancho] of casos) {
      const q = consultas(m);
      const x = numerarPorticos(q, m, { vigas: armarTodas(q, m) } as never, undefined)[0]!;
      for (const y of partirPortico(x.portico, ancho)!) {
        const { dibujo: d } = dibujoPortico({ primero: x, iguales: [] }, y, () => "A", nombre);
        for (const c of d.primitivas) {
          if (c.tipo !== "cota") continue;
          const largo = Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1]);
          const v = +c.texto.replace(",", ".");
          // En m, con sus dos decimales; en cm, enteros o con uno
          const enM = /,\d\d$/.test(c.texto);
          expect(Math.abs(largo - (enM ? v : v / 100)), c.texto).toBeLessThan(0.0051);
        }
        const cs = cajasTexto(d);
        for (let i = 0; i < cs.length; i++) for (let j = 0; j < i; j++) expect(sePisan(cs[i]!.q, cs[j]!.q), `«${cs[i]!.t}» y «${cs[j]!.t}»`).toBe(false);
        for (const c of cs) for (const [u, v] of c.q) expect(u >= d.caja[0] - 1e-6 && u <= d.caja[2] + 1e-6 && v >= d.caja[1] - 1e-6 && v <= d.caja[3] + 1e-6, c.t).toBe(true);
      }
    }
  });

  it("un vano más largo que la hoja no se parte", () => {
    const m = continua([5, 18, 5]);
    const x = numerarPorticos(consultas(m), m, undefined, undefined)[0]!;
    expect(partirPortico(x.portico, 300)).toBe(null);
    expect(partirPortico(x.portico, 600)!.length).toBe(1);
  });
});

/** Las esquinas de una ventana, mm. */
const rectDe = (l: Lamina) => l.ventanas.map((v) => v.rect);

describe("PL2 · una viga inclinada", () => {
  it("lo dice, acota los pilares en planta y no se confunde con una horizontal", () => {
    const { p, q } = con("viviendas");
    const g = numerarPorticos(q, p.modelo, p.armado, p.obra?.armado).find((x) => x.portico.vigas.some((v) => v.id === "VC-Y1"))!;
    const { dibujo: d } = dibujoPortico({ primero: g, iguales: [] }, partirPortico(g.portico, 400)![0]!, () => "A", nombre);
    const textos = d.primitivas.flatMap((x) => (x.tipo === "texto" || x.tipo === "cota" ? [x.texto] : []));
    expect(textos.filter((t) => t === "30").length).toBe(3);
    expect(textos.some((t) => t.startsWith("31,8"))).toBe(false);
    expect(textos.join(" ")).toContain("Viga inclinada: 35 %.");
    expect(textos).toContain("cambia de pendiente");
  });
});

describe("PL2 · las láminas", () => {
  for (const n of ["viviendas", "muestrario", "nucleo", "vivienda"])
    it(`${n}: cada pórtico, una vez en su lámina y con su número en el replanteo`, () => {
      const { p, q } = con(n);
      const j = juegoPlanos(p, { consultas: q });
      const xs = numerarPorticos(q, p.modelo, p.armado, p.obra?.armado);
      const de = j.laminas.filter((l) => l.tipo === "porticos");
      expect(de.length).toBeGreaterThan(0);
      expect(j.laminas.map((l) => l.numero)).toEqual(j.laminas.map((_, i) => `E-${String(i + 1).padStart(2, "0")}`));
      // Las de pórticos, detrás de los replanteos; sólo siguen los detalles
      expect(j.laminas.filter((l) => l.tipo !== "detalles").slice(-de.length)).toEqual(de);
      expect(j.laminas.every((l) => l.formato === j.laminas[0]!.formato)).toBe(true);
      const titulos = de.flatMap((l) => l.ventanas.flatMap((v) => textos(v.dibujo.primitivas)));
      const grupos = agruparPorticos(xs);
      const planta = (id: string) => p.modelo.plantas.find((y) => y.id === id)!.nombre || id;
      for (const g of grupos) expect(titulos.filter((t) => t.replace(/ \(parte \d+ de \d+\)$/, "") === `Pórtico ${g.primero.numero} · ${planta(g.primero.planta)}`).length, g.primero.portico.id).toBeGreaterThan(0);
      // Las ventanas no se pisan y van dentro del marco
      for (const l of de) {
        const rs = rectDe(l);
        rs.forEach(([x, y, w, h], i) => {
          expect(x >= 0 && y >= 0 && x + w <= l.ancho && y + h <= l.alto, `${l.numero}`).toBe(true);
          for (const [a, b, c, d] of rs.slice(0, i)) expect(x < a + c - 0.01 && a < x + w - 0.01 && y < b + d - 0.01 && b < y + h - 0.01, `${l.numero}: ventanas`).toBe(false);
        });
        for (const v of l.ventanas) {
          const cs = cajasTexto(v.dibujo);
          for (let i = 0; i < cs.length; i++) for (let k = 0; k < i; k++) expect(sePisan(cs[i]!.q, cs[k]!.q), `${l.numero}: «${cs[i]!.t}» y «${cs[k]!.t}»`).toBe(false);
        }
      }
      // El replanteo: el número de cada uno, y la lámina en que está
      for (const x of xs) {
        const suyas = j.laminas.filter((l) => l.tipo === "replanteo" && l.planta === x.planta);
        expect(suyas.some((l) => l.ventanas.some((v) => textos(v.dibujo.primitivas).includes(String(x.numero)))), `${x.planta} ${x.numero}`).toBe(true);
        // El número, delante del nombre de cada una de sus vigas
        for (const { id } of x.portico.vigas) {
          const ts = suyas.flatMap((l) => l.ventanas.flatMap((v) => v.dibujo.primitivas));
          const i = ts.findIndex((t) => t.tipo === "texto" && t.texto.startsWith(`${id} `));
          expect(ts[i + 1], id).toMatchObject({ tipo: "texto", texto: String(x.numero) });
        }
        const papel = suyas.flatMap((l) => textos(l.papel));
        const i = papel.indexOf(`Pórtico ${x.numero}`);
        expect(i).toBeGreaterThanOrEqual(0);
        const lamina = /E-\d\d/.exec(papel[i + 1]!)![0];
        expect(de.find((l) => l.numero === lamina)!.plantas!.length).toBeGreaterThan(0);
      }
    });

  it("los mismos bytes con los mismos datos, y el DXF se vuelve a leer con las barras de su capa", () => {
    const { p, q } = con("viviendas");
    const [a, b] = [juegoPlanos(p, { consultas: q }), juegoPlanos(p, { consultas: consultas(p.modelo, p.opciones) })];
    expect(dxfLaminas(b.laminas)).toBe(dxfLaminas(a.laminas));
    expect(b.laminas.map(svgLamina)).toEqual(a.laminas.map(svgLamina));
    const ttf = { regularTtf, negritaTtf };
    expect(Buffer.from(pdfLaminas(b.laminas, ttf, "x")).equals(Buffer.from(pdfLaminas(a.laminas, ttf, "x")))).toBe(true);
    const de = a.laminas.filter((l) => l.tipo === "porticos");
    const lineas = de.flatMap((l) => l.ventanas).flatMap((v) => v.dibujo.primitivas).filter((x) => x.tipo === "linea" && x.capa === "armadura").length;
    const d = leerDxf(new TextEncoder().encode(dxfLaminas(de)));
    expect(d.entidades.filter((e) => e.capa === "EST-ARMADURA" && (e.tipo === "LWPOLYLINE" || e.tipo === "LINE")).length).toBe(lineas);
    // En el modelo ningún dibujo pisa a otro
    const cajas = [...colocarDibujos(a.laminas)].map(([x, [dx, dy]]) => [x.caja[0] + dx, x.caja[1] + dy, x.caja[2] + dx, x.caja[3] + dy] as const);
    cajas.forEach((u, i) => cajas.slice(0, i).forEach((v) => expect(u[0] < v[2] && v[0] < u[2] && u[1] < v[3] && v[1] < u[3]).toBe(false)));
  });

  it("sin calcular no hay pórticos, y lo que está sin armar se dice y no se dibuja", () => {
    const { p, q } = con("muestrario");
    const sin = juegoPlanos(p);
    expect(sin.laminas.some((l) => l.tipo === "porticos")).toBe(false);
    expect(sin.avisos).toContain("Los pórticos salen con el modelo calculado.");
    const nada = juegoPlanos({ ...p, armado: {} }, { consultas: q });
    expect(nada.laminas.some((l) => l.tipo === "porticos")).toBe(false);
    expect(nada.avisos.some((a) => /no tienen armado/.test(a))).toBe(true);
    const una = p.modelo.vigas!.find((v) => v.id === "V2")!.id;
    const falta = juegoPlanos({ ...p, armado: { vigas: Object.fromEntries(Object.entries(p.armado!.vigas!).filter(([k]) => k !== una)) } }, { consultas: q });
    expect(falta.avisos.some((a) => a.startsWith("Pórticos sin dibujar"))).toBe(true);
    expect(falta.laminas.filter((l) => l.tipo === "replanteo").some((l) => textos(l.papel).some((t) => t.includes(`${una} · sin armar`)))).toBe(true);
  });

  it("es un borrador si alguna de sus vigas no está comprobada, también la de un pórtico igual", () => {
    const { p, q } = con("viviendas");
    const g = agruparPorticos(numerarPorticos(q, p.modelo, p.armado, p.obra?.armado)).find((x) => x.iguales.length)!;
    const viga = g.iguales[0]!.portico.vigas[0]!.id;
    const j = juegoPlanos(p, { consultas: q, borrador: { [claveViga(viga)]: [FALLA] } });
    const suyas = j.laminas.filter((l) => l.borrador.length);
    expect(suyas.map((l) => [l.tipo, l.borrador])).toEqual([["porticos", [`No cumplen: ${viga}.`]]]);
  });
});
