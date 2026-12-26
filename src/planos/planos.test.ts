/**
 * Fase PL, PL1 (`docs/fem3d/planos.md` §6): los planos de replanteo de los ejemplos de la app.
 *
 * - Lo que se dibuja es el modelo: los centros de los pilares del DXF (en el espacio modelo) y del PDF
 *   (en el papel) son los suyos, y cada cota dice lo que mide.
 * - Se lee: ningún texto pisa a otro ni se sale de la hoja, y todo pilar sale en alguna lámina.
 * - Los tres escritores dan los mismos bytes con los mismos datos, y el DXF lo lee nuestro lector.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { unzlibSync } from "fflate";
import { describe, expect, it } from "vitest";
import type { ComprobacionesInforme } from "../agente/informe.ts";
import type { Proyecto } from "../agente/proyecto.ts";
import { huellaSinCompilar } from "../compilador/compilar.ts";
import { inclinacionFisico } from "../compilador/inclinacion.ts";
import { distanciaABorde, puntoEnRegion } from "../compilador/poligonos.ts";
import { ejeSeccion } from "../compilador/puntoFijo.ts";
import { leerDxf, num, nums, texto as cadena } from "../dxf/lector.ts";
import { aplicar } from "../editor/operaciones.ts";
import { comprobarPlanos, limpiarPlanos } from "./datos.ts";
import { anchoTexto, aPapel, CAPAS, enPapel, esquinasTexto, mPorMm, partesCota, sinGlifo, type Lamina, type Primitiva, type Vec2 } from "./dibujo.ts";
import { colocarDibujos, dxfLaminas } from "./dxf.ts";
import { motivosBorrador } from "./estado.ts";
import { negritaTtf, regularTtf } from "./fuentes/arimoTtf.ts";
import { juegoPlanos } from "./juego.ts";
import { pdfLaminas } from "./pdf.ts";
import { laminasPrueba } from "./prueba.ts";
import { conSigno, pilaresDePlanta } from "./replanteo.ts";
import { sePisan } from "./rotulos.ts";
import { svgLamina } from "./svg.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
const EJEMPLOS = ["ejemplo", "vivienda", "viviendas", "muestrario", "nucleo", "1022", "madera", "edificio"] as const;
const leer = (n: string) => JSON.parse(readFileSync(join(RAIZ, "validacion", "ejemplos", "app", `${n}.json`), "utf8")) as Proyecto;
const TTF = { regularTtf, negritaTtf };

/** El centro de cada pilar de una planta, del modelo: el del tramo que llega o, si arranca, el que sale. */
const centros = (p: Proyecto, planta: string) => pilaresDePlanta(p.modelo, planta).map((x) => ({ id: x.p.id, c: ejeSeccion(x.p, (x.debajo ?? x.encima)!) as Vec2 }));
const centroDe = (ps: readonly (readonly number[])[]): Vec2 => {
  const [xs, ys] = [ps.map((q) => q[0]!), ps.map((q) => q[1]!)];
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
};
const cerca = (cs: readonly Vec2[], c: Vec2) => Math.min(...cs.map((q) => Math.hypot(q[0] - c[0], q[1] - c[1])));

describe.each(EJEMPLOS)("PL1 · el replanteo de «%s»", (nombre) => {
  const p = leer(nombre);
  const j = juegoPlanos(p);

  it("hay una lámina por planta con obra, y ningún texto pisa a otro ni se sale", () => {
    expect(j.laminas.length).toBeGreaterThan(0);
    expect(j.laminas.map((l) => l.numero)).toEqual(j.laminas.map((_, i) => `E-${String(i + 1).padStart(2, "0")}`));
    for (const l of j.laminas) {
      // (la de datos generales dice lo que se ha supuesto del hormigón)
      expect(l.avisos.filter((a) => !a.startsWith("Del hormigón se han supuesto")), `${nombre} ${l.numero}`).toEqual([]);
      const ts = enPapel(l).flatMap((g) => g.primitivas.flatMap((q) => (q.tipo === "texto" && q.capa !== "borrador" ? [{ q, e: esquinasTexto(q, 1) }] : [])));
      for (const { q, e } of ts) {
        expect(sinGlifo(q.texto), q.texto).toEqual([]);
        for (const [x, y] of e) expect(x > 0 && x < l.ancho && y > 0 && y < l.alto, `${l.numero}: ${q.texto}`).toBe(true);
      }
      const cajas = ts.map((t) => [Math.min(...t.e.map((v) => v[0])), Math.max(...t.e.map((v) => v[0]))] as const);
      const orden = ts.map((_, i) => i).sort((a, b) => cajas[a]![0] - cajas[b]![0]);
      for (let a = 0; a < orden.length; a++)
        for (let b = a + 1; b < orden.length && cajas[orden[b]!]![0] < cajas[orden[a]!]![1]; b++) {
          const [s, t] = [ts[orden[a]!]!, ts[orden[b]!]!];
          if (sePisan(s.e, t.e)) expect.fail(`${nombre} ${l.numero}: «${s.q.texto}» y «${t.q.texto}» se pisan`);
        }
    }
  });

  it("cada cota dice lo que mide", () => {
    let n = 0;
    // (las de los detalles no miden: dicen qué longitud es)
    for (const l of j.laminas.filter((x) => x.tipo !== "detalles"))
      for (const v of l.ventanas)
        for (const c of v.dibujo.primitivas) {
          if (c.tipo !== "cota") continue;
          n++;
          const { p: a, q: b } = partesCota(c, mPorMm(v.dibujo.escala));
          // Sin coma, en centímetros (los desfases de una pieza a su eje)
          const enCm = !c.texto.includes(",");
          const dicho = Number(c.texto.replace(/^≈\s*/, "").replace(",", ".")) * (enCm ? 0.01 : 1);
          const medido = Math.hypot(b[0] - a[0], b[1] - a[1]);
          // (a la última cifra que se escribe)
          const cifras = enCm ? 2 : c.texto.split(",")[1]!.length;
          expect(Math.abs(dicho - medido), `${l.numero}: ${c.texto} por ${medido}`).toBeLessThanOrEqual(0.5 * 10 ** -cifras + 1e-9);
        }
    expect(n).toBeGreaterThan(0);
  });

  it("los pilares del DXF y del PDF están donde los tiene el modelo", () => {
    const dxf = leerDxf(new TextEncoder().encode(dxfLaminas(j.laminas)));
    expect(dxf.version).toBe("AC1032");
    expect(dxf.insunits).toBe(6);
    const corridos = colocarDibujos(j.laminas);
    const capas = new Set<string>([CAPAS.pilares.nombre, CAPAS.pilaresFin.nombre]);
    const enDxf = dxf.entidades.filter((e) => e.tipo === "LWPOLYLINE" && capas.has(e.capa)).map((e) => centroDe(nums(e, 10).map((x, i) => [x, nums(e, 20)[i]!])));
    const redondos = dxf.entidades.filter((e) => e.tipo === "CIRCLE" && capas.has(e.capa)).map((e): Vec2 => [num(e, 10), num(e, 20)]);
    const papeles = paginasPdf(pdfLaminas(j.laminas, TTF, p.nombre));
    expect(papeles.length).toBe(j.laminas.length);
    j.laminas.forEach((l, i) => {
      const [v] = l.ventanas;
      if (!v) return;
      const [dx, dy] = corridos.get(v!.dibujo)!;
      const papel = centrosCerrados(papeles[i]!);
      for (const { id, c } of centros(p, l.planta!)) {
        expect(cerca([...enDxf, ...redondos], [c[0] + dx, c[1] + dy]), `DXF ${l.numero} ${id}`).toBeLessThan(1e-6);
        // El PDF redondea a milésimas de milímetro de papel
        if (l.ventanas.length === 1) expect(cerca(papel, aPapel(v!)(c)), `PDF ${l.numero} ${id}`).toBeLessThan(2e-3);
      }
    });
    // El nombre de cada pilar, en el espacio modelo
    const textos = new Set(dxf.entidades.filter((e) => e.tipo === "TEXT").map((e) => cadena(e, 1)));
    for (const x of p.modelo.pilares ?? []) expect([...textos].some((t) => t === x.id || t.startsWith(`${x.id} `)), x.id).toBe(true);
  });

  it("los mismos bytes con los mismos datos", () => {
    const k = juegoPlanos(structuredClone(p));
    expect(dxfLaminas(k.laminas)).toBe(dxfLaminas(j.laminas));
    expect(Buffer.from(pdfLaminas(k.laminas, TTF, p.nombre)).equals(Buffer.from(pdfLaminas(j.laminas, TTF, p.nombre)))).toBe(true);
    expect(k.laminas.map(svgLamina)).toEqual(j.laminas.map(svgLamina));
  });
});

/** El contenido de cada página de un PDF nuestro, en mm de papel (lo dibuja con una matriz de mm a puntos). */
function paginasPdf(b: Uint8Array): string[] {
  const t = Buffer.from(b).toString("latin1");
  return [...t.matchAll(/\/Contents (\d+) 0 R/g)].map((m) => {
    const o = t.indexOf(`\n${m[1]} 0 obj`);
    const largo = Number(/\/Length (\d+)/.exec(t.slice(o, o + 200))![1]);
    const s = t.indexOf("stream\n", o) + 7;
    return Buffer.from(unzlibSync(b.subarray(s, s + largo))).toString("latin1");
  });
}

/** El centro de la caja de cada trazo cerrado (también los círculos, que son curvas). */
function centrosCerrados(t: string): Vec2[] {
  return [...t.matchAll(/^(.* m .*) h S$/gm)].map((m) => {
    const x = [...m[1]!.matchAll(/(-?[\d.]+) (-?[\d.]+)(?= [mlc]| -?[\d.]+ -?[\d.]+)/g)].map((q) => [Number(q[1]), Number(q[2])]);
    return centroDe(x);
  });
}

describe("PL1 · las hojas", () => {
  const p = leer("vivienda");

  it("en una hoja pequeña va por zonas, y entre todas está cada pilar", () => {
    const j = juegoPlanos({ ...p, planos: { formato: "A3", escala: 50 } });
    expect(j.laminas.length).toBeGreaterThan(3);
    expect(j.laminas.every((l) => l.formato === "A3" && l.ancho === 420 && l.alto === 297)).toBe(true);
    for (const planta of new Set(j.laminas.map((l) => l.planta!))) {
      const ls = j.laminas.filter((l) => l.planta === planta);
      for (const { id, c } of centros(p, planta)) {
        const en = ls.filter((l) =>
          l.ventanas.some((v) => {
            const [x, y] = aPapel(v)(c);
            const [rx, ry, w, h] = v.rect;
            return v.dibujo === ls[0]!.ventanas[0]!.dibujo && x >= rx && x <= rx + w && y >= ry && y <= ry + h;
          }),
        );
        expect(en.length, `${planta} ${id}`).toBeGreaterThan(0);
      }
    }
  });

  it("un encepado sin medidas se dice en la lámina donde arranca su pilar", () => {
    const x = p.modelo.pilares![0]!;
    const j = juegoPlanos({ ...p, armado: { encepados: { [x.id]: { n: 4 } } } as unknown as NonNullable<Proyecto["armado"]> });
    for (const l of j.laminas.filter((y) => y.tipo !== "generales")) expect(l.avisos).toEqual(l.planta === x.desde ? [`El encepado de ${x.id} no tiene medidas y no se dibuja.`] : []);
  });

  it("sin nada que dibujar no hay láminas", () => {
    expect(juegoPlanos({ modelo: { plantas: [{ id: "N1", altura: null }], materiales: [], secciones: [], casos: [] } }).laminas).toEqual([]);
  });

  it("con motivos, «BORRADOR» en su lámina y sólo en ella", () => {
    const planta = p.modelo.plantas[0]!.id;
    const j = juegoPlanos(p, { borrador: { [planta]: ["No cumplen: P1."] } });
    const sello = (l: Lamina) => l.papel.some((q: Primitiva) => q.capa === "borrador" && q.tipo === "texto");
    for (const l of j.laminas) {
      expect(sello(l), l.numero).toBe(l.planta === planta);
      expect(l.borrador).toEqual(l.planta === planta ? ["No cumplen: P1."] : []);
      expect(svgLamina(l).includes("BORRADOR")).toBe(l.planta === planta);
    }
    // Los datos generales y los detalles no salen del cálculo
    for (const l of juegoPlanos(p, { borrador: { "*": ["x"] } }).laminas) expect(sello(l), l.numero).toBe(l.tipo !== "generales" && l.tipo !== "detalles");
  });

  it("los datos del cajetín salen en todas las láminas", () => {
    const j = juegoPlanos({ ...p, planos: { promotor: "Promotora de prueba", expediente: "EX-7", fecha: "Diciembre 2026" } });
    for (const l of j.laminas) for (const t of ["Promotora de prueba", "EX-7", "Diciembre 2026"]) expect(l.papel.some((q) => q.tipo === "texto" && q.texto === t), t).toBe(true);
  });
});

describe("los forjados inclinados", () => {
  const inclinado = { n: ["viviendas", "madera"], pendiente: "35 % (19,3°)" };
  it.each(inclinado.n)("%s: cada uno con su flecha hacia arriba, su pendiente y las cotas de arriba y de abajo", (n) => {
    const p = leer(n);
    const inc = inclinacionFisico(p.modelo);
    const l = juegoPlanos(p).laminas.find((x) => x.ventanas.length && x.planta === p.modelo.plantas[0]!.id)!;
    const ps = l.ventanas[0]!.dibujo.primitivas;
    const forjados = [...(p.modelo.losas ?? []), ...(p.modelo.panos ?? [])].filter((x) => inc.plano(x.id));
    expect(forjados).toHaveLength(2);
    const flechas = ps.flatMap((x) => (x.tipo === "linea" && x.capa === "pendiente" && x.puntos.length === 2 ? [x.puntos] : []));
    expect(flechas).toHaveLength(2);
    for (const f of forjados) {
      // La suya, dentro de su contorno, y la punta más alta que el arranque lo que toca por su largo
      const [a, b] = flechas.find((q) => q.every((v) => puntoEnRegion(v, { contorno: f.contorno as Vec2[], huecos: [] })))!;
      const sube = inc.cotaLosa(f.id, b![0], b![1])! - inc.cotaLosa(f.id, a![0], a![1])!;
      expect(sube / Math.hypot(b![0] - a![0], b![1] - a![1])).toBeCloseTo(0.35, 6);
    }
    const ts = ps.flatMap((x) => (x.tipo === "texto" ? [x] : []));
    expect(ts.filter((t) => t.texto === inclinado.pendiente)).toHaveLength(2);
    // La cumbrera, una vez para los dos faldones; cada alero, la suya; cada una, en su punto
    const cotas = ts.filter((t) => /^[+−]\d/.test(t.texto));
    expect(cotas).toHaveLength(3);
    const puntos = ps.flatMap((x) => (x.tipo === "circulo" && x.capa === "simbolos" ? [x.c] : []));
    expect(puntos.map((c) => conSigno(Math.max(...forjados.filter((f) => puntoEnRegion(c, { contorno: f.contorno as Vec2[], huecos: [] }) || distanciaABorde(c, f.contorno as Vec2[]) < 1e-6).map((f) => inc.cotaLosa(f.id, c[0], c[1])!)))).sort()).toEqual(cotas.map((t) => t.texto).sort());
  });

  it("uno horizontal no lleva flecha", () => {
    for (const l of juegoPlanos(leer("muestrario")).laminas) for (const v of l.ventanas) expect(v.dibujo.primitivas.some((x) => x.capa === "pendiente")).toBe(false);
  });
});

describe("los símbolos del replanteo", () => {
  it("cada losa maciza lleva sus dos aspas, y un reticular o un forjado de viguetas, no", () => {
    for (const nombre of ["viviendas", "nucleo", "vivienda", "muestrario"]) {
      const p = leer(nombre);
      for (const l of juegoPlanos(p).laminas) {
        const suyas = (p.modelo.losas ?? []).filter((x) => x.planta === l.planta);
        for (const x of suyas) {
          const aspas = l.ventanas[0]!.dibujo.primitivas.filter((q) => q.tipo === "linea" && q.capa === "simbolos" && q.de?.tipo === "pieza" && q.de.id === x.id);
          expect(aspas.length, `${nombre} ${l.numero} ${x.id}`).toBe(x.reticular ? 0 : 6);
        }
        const textos = enPapel(l).flatMap((g) => g.primitivas.flatMap((q) => (q.tipo === "texto" ? [q.texto] : [])));
        expect(textos.includes("Losa maciza"), `${nombre} ${l.numero}`).toBe(suyas.some((x) => !x.reticular));
      }
    }
  });

  it("un muro que acaba va con línea continua y su propio rayado", () => {
    expect("linea" in CAPAS.murosFin || "linea" in CAPAS.pilaresFin).toBe(false);
    const l = juegoPlanos(leer("viviendas")).laminas.filter((x) => x.tipo === "replanteo")[1]!;
    const de = (id: string) => l.ventanas[0]!.dibujo.primitivas.filter((q) => q.de?.tipo === "pieza" && q.de.id === id);
    expect(de("M1").some((q) => q.tipo === "linea" && q.capa === "murosFin")).toBe(true);
    expect(de("M1").flatMap((q) => (q.tipo === "rayado" ? [q.angulo] : [])).every((a) => a === 135)).toBe(true);
    expect(de("P1").flatMap((q) => (q.tipo === "rayado" ? [q.angulo] : []))).toEqual([45]);
  });
});

describe("PL1 · por qué una lámina es un borrador", () => {
  const p = leer("vivienda");
  const [a, b] = p.modelo.pilares!;
  const parte = (x: Partial<ComprobacionesInforme["tipos"][number]["partes"][number]>) => ({ pieza: a!.id, parte: "", cumple: false, pendientes: [], origen: "proyecto", ...x }) as unknown as ComprobacionesInforme["tipos"][number]["partes"][number];
  const con = (...partes: ReturnType<typeof parte>[]) => motivosBorrador(p.modelo, undefined, { tipos: [{ tipo: "pilares", partes }] } as unknown as ComprobacionesInforme);

  it("sin resultados o sin nada armado, todas", () => {
    expect(motivosBorrador(p.modelo, undefined, "sin-resultados")).toEqual({ "*": ["El modelo no está calculado."] });
    expect(motivosBorrador(p.modelo, undefined, null)).toEqual({ "*": ["No hay nada armado ni comprobado."] });
  });

  it("lo que no cumple y lo que está sin armar, en las plantas de su pieza", () => {
    expect(con(parte({ cumple: true }))).toEqual({});
    const r = con(parte({}), parte({ pieza: b!.id, origen: "sin-armado" as never }));
    expect(Object.keys(r).length).toBeGreaterThan(1);
    expect(r[a!.desde]).toEqual([`No cumplen: ${a!.id}.`, `Sin armar o sin comprobar: ${b!.id}.`]);
  });
});

describe("PL1 · los datos de los planos en el proyecto", () => {
  const p = leer("ejemplo");

  it("no cambian la huella, y vacíos desaparecen", () => {
    const r = aplicar(p, { op: "planos", planos: { promotor: " Uno ", formato: "A3", situacion: "" } });
    if (!r.ok) throw new Error(JSON.stringify(r.errores));
    expect(r.proyecto.planos).toEqual({ promotor: "Uno", formato: "A3" });
    expect(huellaSinCompilar(r.proyecto.modelo, r.proyecto.opciones)).toBe(huellaSinCompilar(p.modelo, p.opciones));
    const v = aplicar(r.proyecto, { op: "planos", planos: { promotor: "" } });
    expect(v.ok && "planos" in v.proyecto).toBe(false);
    expect(limpiarPlanos({ fecha: "  " })).toBeUndefined();
  });

  it("una tabla de plumas con ruta o que no es un .ctb, no", () => {
    expect(comprobarPlanos({ plumas: "ESTUDIO.ctb" })).toEqual([]);
    for (const plumas of ["C:/x/ESTUDIO.ctb", "ESTUDIO", "a\r\nb.ctb"]) {
      expect(comprobarPlanos({ plumas }).map((d) => d.codigo)).toEqual(["planos/plumas"]);
      expect(aplicar(p, { op: "planos", planos: { plumas } }).ok).toBe(false);
    }
    expect(dxfLaminas(juegoPlanos(p).laminas, { plumas: "ESTUDIO.ctb" })).toContain("ESTUDIO.ctb");
  });
});

describe("PL1 · los escritores", () => {
  it("la lámina de prueba: sus capas y sus entidades, y el texto se mide como la letra que se incrusta", () => {
    const ls = laminasPrueba();
    const d = leerDxf(new TextEncoder().encode(dxfLaminas(ls)));
    const tipos = new Set(d.entidades.map((e) => e.tipo));
    for (const t of ["LWPOLYLINE", "CIRCLE", "TEXT", "HATCH", "DIMENSION"]) expect(tipos, t).toContain(t);
    for (const c of d.entidades.map((e) => e.capa)) expect(d.capas.map((x) => x.nombre)).toContain(c);
    // Lo que mide una cota del DXF (42) es lo que separa sus puntos, no lo que dice su texto
    const cotas = d.entidades.filter((e) => e.tipo === "DIMENSION").map((e) => num(e, 42));
    expect(cotas).toContain(3.123456);
    expect(anchoTexto("00", 2)).toBeCloseTo(2 * anchoTexto("0", 2), 12);
    expect(anchoTexto("0", 4)).toBeCloseTo(2 * anchoTexto("0", 2), 12);
  });
});
