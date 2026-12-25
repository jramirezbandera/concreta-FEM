/**
 * JU6 (`docs/fem3d/justificacion.md` §11): las hojas en PDF. Lo escrito es lo de la ficha y su desarrollo, cabe en el
 * papel, no se pisa y todo tiene letra (`flujo.ts` lanza si falta un glifo).
 */
import { describe, expect, it } from "vitest";
import { edificioZapatas } from "../../validacion/co/modelosZapatas.ts";
import { OBRA_EP } from "../../validacion/ep/congelarEncepados.ts";
import { anchoTexto, type Lamina, type TextoPlano } from "../planos/dibujo.ts";
import { abrirArmado } from "../pruebas/justificaciones.ts";
import type { FilaModulo, TipoComprobacion } from "../visor/comprobaciones.ts";
import { claseFila, filasDeHoja, letrasHojas, pasosHojas, pdfHojas, type AlcanceHoja } from "../visor/hojas.ts";
import { A4, componer, Flujo, trozos } from "./flujo.ts";
import { laminasHojas, NOTA_HOJA, textosHoja, type ContenidoHoja } from "./hoja.ts";

const textos = (l: Lamina) => l.papel.filter((p): p is TextoPlano => p.tipo === "texto");
/** Los textos a los que les pasa algo: fuera de los márgenes o encima de otro. */
function malPuestos(l: Lamina): string[] {
  const r: string[] = [];
  const cajas = textos(l).map((t) => {
    const w = anchoTexto(t.texto, t.h, t.negrita);
    return { t, x0: t.p[0], x1: t.p[0] + w, y0: t.p[1], y1: t.p[1] + t.h };
  });
  for (const c of cajas) if (c.x0 < A4.izquierda - 0.1 || c.x1 > A4.ancho - A4.derecha + 0.1 || c.y0 < 8 || c.y1 > A4.alto - 11) r.push(`fuera: ${l.id} «${c.t.texto}»`);
  cajas.sort((a, b) => a.y0 - b.y0);
  for (let i = 0; i < cajas.length; i++)
    for (let j = i + 1; j < cajas.length && cajas[j]!.y0 < cajas[i]!.y1; j++) {
      const [a, b] = [cajas[i]!, cajas[j]!];
      const [w, h] = [Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)];
      if (w > 0.05 && h > 0.05) r.push(`pisados: ${l.id} «${a.t.texto}» y «${b.t.texto}»`);
    }
  return r;
}
const seguido = (l: readonly Lamina[]) => l.flatMap(textosHoja).join("").replace(/\s+/g, "");
const plano = (t: string) => trozos(t).map((z) => z.t).join("").replace(/\s+/g, "");

async function hojasDe(nombre: Parameters<typeof abrirArmado>[0], tipos: readonly TipoComprobacion[], alcance: AlcanceHoja, max = 2): Promise<ContenidoHoja[]> {
  const x = await abrirArmado(nombre, tipos);
  const piezas: { tipo: TipoComprobacion; clave: string }[] = [];
  for (const tipo of tipos) {
    // De cada clase de pieza de la pestaña (una zapata, la corrida, una viga de atado…), la primera
    const vistas = new Map<string, number>();
    for (const f of (await x.fichas(tipo)).filter((k) => k.filas.length)) {
      const k = `${f.armado.tipo}|${f.origen}`;
      if ((vistas.get(k) ?? 0) >= max) continue;
      vistas.set(k, (vistas.get(k) ?? 0) + 1);
      piezas.push({ tipo, clave: f.clave });
    }
  }
  const g = pasosHojas(x.sesion(), piezas, alcance, x.armado);
  let r = g.next();
  while (!r.done) r = g.next();
  expect(r.value.diagnosticos).toEqual([]);
  expect(r.value.hojas).toHaveLength(piezas.length);
  return r.value.hojas;
}

function comprobarHojas(hojas: readonly ContenidoHoja[]): void {
  for (const h of hojas) {
    const ls = laminasHojas([h], { obra: "Obra de prueba", huella: "0123456789" });
    expect(ls.flatMap(malPuestos)).toEqual([]);
    ls.forEach((l, i) => {
      expect([l.ancho, l.alto]).toEqual([210, 297]);
      expect(textosHoja(l).join(" ")).toContain(`${i + 1} de ${ls.length}`);
      expect(seguido([l])).toContain(NOTA_HOJA.replace(/\s+/g, ""));
    });
    const t = seguido(ls);
    expect(h.desarrolladas.filter((d) => "error" in d.justificacion)).toEqual([]);
    // Cada paso, con su valor; y el total de lo solicitado
    for (const { justificacion: j } of h.desarrolladas) {
      if ("error" in j) continue;
      for (const b of j.bloques) for (const p of b.pasos) expect(t).toContain(plano(`= ${p.valor}${p.unidad ? ` ${p.unidad}` : ""}`));
    }
  }
}

describe("el texto de una hoja", () => {
  it("los subíndices y los exponentes van a su nivel, y lo que la letra no tiene, con lo que sí", () => {
    expect(trozos("V_{Rd,c} = 3·10^{−4}")).toEqual([{ t: "V", nivel: 0 }, { t: "Rd,c", nivel: -1 }, { t: " = 3·10", nivel: 0 }, { t: "−4", nivel: 1 }]);
    expect(trozos("10⁻⁶ mm²")).toEqual([{ t: "10", nivel: 0 }, { t: "−6", nivel: 1 }, { t: " mm²", nivel: 0 }]);
    expect(trozos("el 10 ‰")[0]!.t).toBe("el 10  por mil");
  });

  it("se parte por las palabras al ancho que tiene, y una palabra más larga, donde cae", () => {
    const ls = componer("Compresión del hormigón, con el diagrama parábola-rectángulo de V_{Rd,c}", 30, 2);
    expect(ls.length).toBeGreaterThan(2);
    for (const l of ls) expect(l.ancho).toBeLessThanOrEqual(30 + 1e-6);
    expect(ls.flatMap((l) => l.trozos.map((z) => z.t)).join("")).toBe("Compresióndelhormigón,coneldiagramaparábola-rectángulodeVRd,c");
    const larga = componer("x".repeat(60), 20, 2);
    expect(larga.length).toBeGreaterThan(2);
    for (const l of larga) expect(l.ancho).toBeLessThanOrEqual(20 + 1e-6);
  });

  it("una tabla larga pasa de página con su cabecera", () => {
    const f = new Flujo();
    f.tabla([{ titulo: "Uno" }, { titulo: "Dos", ancho: 30, ancla: "derecha" }], Array.from({ length: 90 }, (_, i) => ({ celdas: [`fila ${i}`, String(i)] })));
    expect(f.paginas.length).toBeGreaterThan(1);
    for (const p of f.paginas) expect(p.filter((x) => x.tipo === "texto" && x.texto === "Uno")).toHaveLength(1);
    const suelta: Lamina = { id: "x", tipo: "hoja", numero: "", titulo: "", formato: "A4", ancho: 210, alto: 297, escala: "", ventanas: [], papel: f.paginas[0]!, borrador: [], avisos: [] };
    expect(malPuestos(suelta)).toEqual([]);
    // (y la prueba ve lo que se pisa y lo que se sale)
    const t: TextoPlano = { tipo: "texto", capa: "hojaTexto", p: [30, 100], texto: "uno encima", h: 2 };
    expect(malPuestos({ ...suelta, papel: [t, { ...t, p: [35, 101] }, { ...t, p: [190, 50] }] })).toHaveLength(2);
  });

  it("lo que no tiene letra no se calla", () => expect(() => new Flujo().parrafo("本")).toThrow(/no tiene/));
});

describe("qué se desarrolla", () => {
  const fila = (id: string, u: number, mas: Partial<FilaModulo> = {}): FilaModulo => ({ id, descripcion: id, articulo: "", aprovechamiento: u, estado: u > 1 ? "fail" : "ok", ...mas }) as FilaModulo;
  const filas = [fila("inicio/sup-bending", 0.5), fila("fin/sup-bending", 0.8), fila("centro/sup-bending", 1.2), fila("inicio/shear", 1.1), fila("fin/shear", 1.3), fila("as-min", 0.9, { regla: true }), fila("sep", 1.4, { regla: true }), fila("dato", 0.2, { informativa: true })];

  it("de cada clase, la que manda, y todas las que no cumplen; las reglas, sólo si no cumplen", () => {
    const r = filasDeHoja(filas, "mandan");
    expect(r.desarrollar.map((f) => f.id)).toEqual(["sep", "fin/shear", "centro/sup-bending", "inicio/shear"]);
    expect(r.tabla.map((f) => f.id)).toEqual(["sep", "fin/shear", "centro/sup-bending", "inicio/shear", "as-min", "dato"]);
  });
  it("todas", () => {
    const r = filasDeHoja(filas, "todas");
    expect(r.tabla).toHaveLength(filas.length);
    expect(r.desarrollar).toHaveLength(6);
  });
  it("la clase no distingue zonas, tramos, machones ni dinteles", () => {
    expect(["machon/M:N1:T1:M1/flexion", "dintel/M:H1/inicio/tirante-inf", "dintel/M:H1/biela", "T2:presion", "T1-T2:presion", "fin/shear", "vertical-izquierda/flexion"].map((id) => claseFila({ id }))).toEqual(["machon/flexion", "dintel/tirante-inf", "dintel/biela", "presion", "presion", "shear", "vertical-izquierda/flexion"]);
    expect(claseFila({ id: "vertical-izquierda/capas", regla: true })).toBe("capas");
  });
});

describe("las hojas de los ejemplos", () => {
  it("vigas y pilares de hormigón, con todas sus comprobaciones", async () => {
    const hojas = await hojasDe("nucleo", ["vigas", "pilares"], "todas", 1);
    comprobarHojas(hojas);
    // El PDF: una página por lámina, y los mismos bytes cada vez
    const letras = await letrasHojas();
    const a = pdfHojas(hojas, letras, { obra: "Obra" });
    expect(a.paginas).toBe(laminasHojas(hojas).length);
    expect(Buffer.from(a.bytes).toString("latin1").match(/\/Type \/Page\b/g)).toHaveLength(a.paginas);
    expect(pdfHojas(hojas, letras, { obra: "Obra" }).bytes).toEqual(a.bytes);
  }, 240_000);
  it("los muros y su cimentación", async () => {
    const hojas = await hojasDe("nucleo", ["muros", "zapatas"], "mandan", 1);
    comprobarHojas(hojas);
    // Las caras de un muro, por el nombre que llevan en su ficha
    const muro = hojas.find((h) => h.tipo === "muros")!;
    expect(seguido(laminasHojas([muro]))).toMatch(/carainterior/);
    expect(seguido(laminasHojas([muro]))).not.toMatch(/caraizquierda|caraderecha/i);
    // Los tirantes de un dintel de gran canto dependen de los esfuerzos: van desarrollados
    expect(muro.desarrolladas.some((d) => d.fila.id.startsWith("dintel/") && d.fila.id.includes("tirante"))).toBe(true);
  }, 240_000);
  it("las losas y su punzonamiento", async () => comprobarHojas(await hojasDe("muestrario", ["losas", "punzonamiento"], "mandan", 2)), 240_000);
  it("el acero", async () => comprobarHojas(await hojasDe("1022", ["pilares", "vigas"], "todas", 1)), 240_000);
  it("los encepados, su micropilote y sus vigas", async () => {
    const modelo = edificioZapatas();
    comprobarHojas(await hojasDe({ modelo, obra: OBRA_EP, armado: { encepados: Object.fromEntries(modelo.pilares!.map((p) => [p.id, {}])), vigasCimentacion: { VC1: { de: "P1", a: "P2" } } } }, ["encepados"], "todas", 1));
  }, 240_000);
  it("la madera", async () => comprobarHojas(await hojasDe("madera", ["pilares", "vigas"], "todas", 1)), 240_000);
});
