/**
 * JU6 (`docs/fem3d/justificacion.md` §11): la hoja de una pieza, para leerla entera, imprimirla o llevarla de anejo. Lo
 * que tiene, si cumple, la tabla de sus comprobaciones y el desarrollo de cada una, en páginas A4.
 *
 * Pura y sin cuentas: escribe la ficha de Comprobación y las justificaciones que le dan (`src/visor/hojas.ts`).
 * Sale como láminas de una sola hoja, con el escritor de PDF de los planos.
 */
import type { ArmadoTramoPilar, ArmadoVanoViga } from "../comprobaciones/armado.ts";
import { seccionPilarArmada, seccionVigaArmada, ZONAS_VANO, type SeccionArmada } from "../comprobaciones/dibujoArmado.ts";
import { conNombresDeCaras } from "../comprobaciones/carasMuro.ts";
import type { BloqueJustificacion, DibujoAgotamiento, DibujoSeccion, Justificacion, PasoJustificacion, Solicitacion } from "../comprobaciones/justificar/index.ts";
import { enPapel, type Capa, type Lamina, type Primitiva, type Vec2 } from "../planos/dibujo.ts";
import type { FichaComprobacion, FilaModulo, TipoComprobacion } from "../visor/comprobaciones.ts";
import { mandaDe, necesitaProteccion } from "../visor/incendioParte.ts";
import { fmt, textoApp } from "../visor/textos.ts";
import { A4, componer, Flujo, LETRA, type EstiloTexto } from "./flujo.ts";

/** Al pie de todas: hasta que el programa pase su periodo de validación (regla 7). */
export const NOTA_HOJA = "Programa en periodo de validación: revise el cálculo antes de usarlo.";

/** Una comprobación con su desarrollo, o por qué no se enseña. */
export interface Desarrollada {
  fila: FilaModulo;
  justificacion: Justificacion | { error: string };
}
export interface ContenidoHoja {
  tipo: TipoComprobacion;
  ficha: FichaComprobacion;
  /** Las de la tabla, en su orden; `total`, las que tiene la pieza. */
  filas: readonly FilaModulo[];
  total: number;
  desarrolladas: readonly Desarrollada[];
}
export interface DatosHoja {
  /** El nombre de la obra. */
  obra?: string;
  /** La huella del modelo calculado. */
  huella?: string;
}

const NOMBRE: Readonly<Record<TipoComprobacion, string>> = { pilares: "Pilar", vigas: "Viga", losas: "Losa", punzonamiento: "Punzonamiento", muros: "Muro", zapatas: "Cimentación", encepados: "Encepado", escaleras: "Escalera" };
const GRIS: EstiloTexto = { capa: "hojaGris", h: 1.7 };
const uso = (f: FilaModulo): string => (f.informativa ? "dato" : f.aprovechamiento === null ? (f.estado === "fail" ? "no cumple" : "cumple") : fmt(f.aprovechamiento, 2));
const donde = (f: FilaModulo): string => [f.lugar, f.s !== undefined ? `s = ${fmt(f.s, 2)} m` : undefined].filter(Boolean).join(" · ");
const comb = (f: FilaModulo): string => (f.comb ? `${f.comb}${f.pesimos ? " ±" : ""}` : "");

/** «s_t,max», con su subíndice. */
const cifras = (t: string): string => t.replace(/\b([a-zA-Zρ])_([a-zA-Z]+(?:,[a-z]+)?)/g, "$1_{$2}");

/** Un círculo relleno, mm de papel. */
const disco = (c: Vec2, r: number, capa: Capa): Primitiva => ({ tipo: "relleno", capa, anillos: [Array.from({ length: 20 }, (_, i): Vec2 => [c[0] + r * Math.cos((i * Math.PI) / 10), c[1] + r * Math.sin((i * Math.PI) / 10)])] });

class Hoja extends Flujo {
  private readonly texto: (t: string) => string;
  constructor(texto: (t: string) => string) {
    super(A4);
    this.texto = texto;
  }

  // ─── La pieza ─────────────────────────────────────────────────────────────────────────────

  cabecera({ tipo, ficha: f }: ContenidoHoja): void {
    const secciones = seccionesDe(f);
    const W = secciones.length ? secciones.reduce((s, x) => s + x.w + 6, 0) : 0;
    const ancho = this.ancho - W;
    const y0 = this.y;
    this.escribir(componer(NOMBRE[tipo], ancho, 1.8), 0, this.y, ancho, { h: 1.8, capa: "hojaGris" });
    this.y += 3.6;
    const titulo = componer(this.texto(`${f.pieza} · ${f.parte}`), ancho, 3.4, true);
    this.y += this.escribir(titulo, 0, this.y, ancho, { h: 3.4, negrita: true, entre: 1.6 }) + 1.6;
    const estado = f.origen === "no-aplica" ? "No se comprueba" : f.fallan > 0 ? "No cumple" : necesitaProteccion(f) ? "Necesita protección frente al fuego" : f.cumple ? "Cumple" : "Sin comprobar del todo";
    const { aprovechamiento, manda } = mandaDe(f);
    this.parrafo(`${estado}${aprovechamiento !== null ? ` · aprovechamiento ${fmt(aprovechamiento, 2)}${manda?.incendio ? " (manda el incendio)" : ""}` : ""}`, { negrita: true, h: 2.3, ancho });
    if (f.incendio) {
      const i = f.incendio;
      this.parrafo(this.texto(`Incendio, R ${i.exigida}${i.origen === "obra" ? "" : i.origen === "pieza" ? " (la de la pieza)" : ` (${i.origen} ${i.nombre ?? ""})`}: ${i.texto}.`), { ancho });
      for (const a of i.avisos ?? []) this.parrafo(this.texto(a), { ...GRIS, ancho });
    }
    if (f.seccion) this.parrafo(`Sección ${f.seccion}`, { ancho });
    if (f.texto) this.parrafo(this.texto(f.texto), { ancho });
    this.y += 0.8;
    for (const d of f.datos) this.parrafo(this.texto(`${d.nombre}: ${typeof d.valor === "number" ? fmt(d.valor, Number.isInteger(d.valor) ? 0 : 2) : d.valor}${d.unidad ? ` ${d.unidad}` : ""}`), { ...GRIS, ancho });
    // Las secciones, a la derecha
    let x = ancho + 6;
    let abajo = y0;
    for (const s of secciones) {
      abajo = Math.max(abajo, this.seccion(s, x, y0));
      x += s.w + 6;
    }
    this.y = Math.max(this.y, abajo) + 1.5;
    for (const [que, l] of [["Sin comprobar", f.pendientes], ["Hipótesis", f.hipotesis ?? []]] as const) {
      if (!l.length) continue;
      this.parrafo(que, { negrita: true });
      for (const t of l) this.parrafo(`– ${this.texto(t)}`, { x: 2 });
      this.y += 1;
    }
  }

  private seccion({ s, w, h, k, nombre }: SeccionPuesta, x: number, y: number): number {
    const p = (u: number, v: number): Vec2 => this.punto(x + w / 2 + u * k, y + 4 + h / 2 - v * k);
    const caja = (a: number, b: number): Vec2[] => [p(-a / 2, -b / 2), p(a / 2, -b / 2), p(a / 2, b / 2), p(-a / 2, b / 2)];
    this.escribir(componer(nombre, 40, 1.7), x + w / 2 - 20, y, 40, { h: 1.7, ancla: "centro", capa: "hojaGris" });
    if (s.forma === "circular") {
      this.pon({ tipo: "circulo", capa: "hojaDibujo", c: p(0, 0), r: (s.ancho / 2) * k });
      if (s.cerco) this.pon({ tipo: "circulo", capa: "hojaTexto", c: p(0, 0), r: (s.cerco.ancho / 2) * k });
    } else {
      this.pon({ tipo: "linea", capa: "hojaDibujo", puntos: caja(s.ancho, s.alto), cerrada: true });
      if (s.cerco?.gancho) this.pon({ tipo: "linea", capa: "hojaTexto", puntos: s.cerco.gancho.map(([u, v]) => p(u, v)) });
      else if (s.cerco) this.pon({ tipo: "linea", capa: "hojaTexto", puntos: caja(s.cerco.ancho, s.cerco.alto), cerrada: true });
      for (const u of s.ramas) this.pon({ tipo: "linea", capa: "hojaTexto", puntos: [p(u, -s.cerco!.alto / 2), p(u, s.cerco!.alto / 2)] });
      for (const i of s.interiores ?? []) this.pon({ tipo: "linea", capa: "hojaTexto", puntos: i.puntos.map(([u, v]) => p(u, v)), ...(i.cerrada ? { cerrada: true } : {}) });
    }
    for (const b of s.barras) this.pon(disco(p(b.x, b.y), Math.max(0.35, (b.diametro / 2) * k), "hojaTexto"));
    const t = s.forma === "circular" ? `D = ${fmt(s.ancho, 0)}` : `${fmt(s.ancho, 0)} × ${fmt(s.alto, 0)} mm`;
    this.escribir(componer(t, 40, 1.7), x + w / 2 - 20, y + 5.2 + h, 40, { h: 1.7, ancla: "centro", capa: "hojaGris" });
    return y + 9 + h;
  }

  // ─── Sus comprobaciones ───────────────────────────────────────────────────────────────────

  resumen({ filas, total, desarrolladas }: ContenidoHoja): void {
    if (!filas.length) return;
    this.y += 1.5;
    this.parrafo("Comprobaciones", { negrita: true, h: 2.5 });
    const partes = [
      ...(filas.length < total ? [`De las ${total} de la pieza, la que manda de cada clase y las que no cumplen.`] : []),
      ...(desarrolladas.length < filas.length ? ["Con número, las que van desarrolladas detrás; las reglas de armado, sólo aquí."] : []),
    ];
    if (partes.length) this.parrafo(partes.join(" "), GRIS);
    this.y += 0.6;
    const numero = new Map(desarrolladas.map((d, i) => [d.fila, String(i + 1)]));
    this.tabla(
      [{ titulo: "", ancho: 7 }, { titulo: "Comprobación" }, { titulo: "Valor", ancho: 34 }, { titulo: "Límite", ancho: 30 }, { titulo: "Dónde y combinación", ancho: 34 }, { titulo: "Aprov.", ancho: 15, ancla: "derecha" }],
      filas.map((f) => ({ celdas: [numero.get(f) ?? "", `${cifras(this.texto(f.descripcion))} (${f.articulo})`, cifras(this.texto(f.valor ?? "—")), cifras(this.texto(f.limite ?? "—")), [this.texto(donde(f)), comb(f)].filter(Boolean).join(" · ") || "—", uso(f)], negrita: f.estado === "fail" && !f.informativa })),
    );
  }

  desarrollo(d: Desarrollada, n: number): void {
    const { fila: f, justificacion: j } = d;
    const titulo = componer(`${n}. ${cifras(this.texto(f.descripcion))}`, this.ancho - 30, 2.4, true);
    const alto = this.alto(titulo.length, { h: 2.4, entre: 1.6 }) + 2.4;
    this.y += 5;
    // Con el título va al menos el principio de lo que sigue
    this.sitio(alto + 34);
    this.fondo(0, this.y, this.ancho, alto);
    this.escribir(titulo, 1.5, this.y + 1.2, this.ancho - 30, { h: 2.4, negrita: true, entre: 1.6 });
    this.escribir(componer(uso(f), 26, 2.4, true), this.ancho - 27.5, this.y + 1.2, 26, { h: 2.4, negrita: true, ancla: "derecha" });
    this.y += alto + 1.6;
    this.parrafo([f.articulo, this.texto(donde(f)), comb(f)].filter(Boolean).join(" · "), GRIS);
    const sale = [f.valor && `Valor: ${cifras(this.texto(f.valor))}`, f.limite && `Límite: ${cifras(this.texto(f.limite))}`].filter(Boolean).join(" · ");
    if (sale) this.parrafo(sale, { negrita: true });
    if ("error" in j) return this.parrafo(this.texto(j.error));
    if (j.limita) this.parrafo(`Limita ${this.texto(j.limita)}.`);
    if (j.sinDesarrollo) return this.parrafo("El desarrollo paso a paso de esta comprobación no está hecho.", GRIS);
    if (j.solicitacion) this.desglose(j.solicitacion);
    for (const b of j.bloques) this.bloque(b);
  }

  /** De qué hipótesis sale lo que se solicita. */
  private desglose(s: Solicitacion): void {
    this.subtitulo("De dónde sale", 22);
    this.parrafo(this.texto(`${s.comb} · ${s.donde}`), GRIS);
    const muchas = s.columnas.length > 2;
    const n = (x: number) => fmt(x, 2);
    const cuentan = s.hipotesis.filter((h) => h.productos.some((p) => Math.abs(p) >= 0.005));
    const resto = s.hipotesis.filter((h) => !cuentan.includes(h));
    const cifra = { ancla: "derecha" as const, ancho: Math.min(26, (this.ancho - 78) / (s.columnas.length * (muchas ? 1 : 2))) };
    this.tabla(
      [{ titulo: "Hipótesis" }, { titulo: "Factor", ancho: 24, ancla: "derecha" }, ...s.columnas.flatMap((c) => [...(muchas ? [] : [{ titulo: `${c.nombre}, ${c.unidad}`, ...cifra }]), { titulo: muchas ? `${c.nombre}, ${c.unidad}` : "× factor", ...cifra }])],
      [
        ...cuentan.map((h) => ({ celdas: [`${h.caso}${h.nombre && h.nombre !== h.caso ? ` · ${this.texto(h.nombre)}` : ""}`, `${n(h.factor)}${h.segundoOrden !== undefined && Math.abs(h.segundoOrden - 1) >= 5e-4 ? ` × ${fmt(h.segundoOrden, 3)}` : ""}`, ...h.productos.flatMap((p, i) => [...(muchas ? [] : [n(h.valores[i]!)]), `${h.sismo ? "± " : ""}${n(h.sismo ? Math.abs(p) : p)}`])] })),
        ...(resto.length ? [{ celdas: [`${resto.map((h) => h.caso).join(", ")}: no ${resto.length > 1 ? "llegan" : "llega"} a la centésima`, "", ...s.columnas.flatMap(() => (muchas ? [""] : ["", ""]))], capa: "hojaGris" as const }] : []),
      ],
      { pie: ["Total", "", ...s.suma.flatMap((x, i) => [...(muchas ? [] : [""]), `${n(x)}${s.amplitud ? ` ± ${n(s.amplitud[i]!)}` : ""}`])] },
    );
    this.y += 1;
    if (s.nota) this.parrafo(this.texto(s.nota), GRIS);
  }

  private subtitulo(t: string, detras: number): void {
    this.y += 2;
    this.sitio(5 + detras);
    this.parrafo(t, { negrita: true, h: 2.1 });
    this.y += 0.3;
  }

  private bloque(b: BloqueJustificacion): void {
    this.subtitulo(this.texto(b.titulo), b.pasos.length ? 9 : 5);
    if (b.nota) this.parrafo(this.texto(b.nota), GRIS);
    let k = 0;
    while (k < b.pasos.length) {
      if (b.pasos[k]!.formula) {
        this.paso(b.pasos[k++]!);
        continue;
      }
      const datos: PasoJustificacion[] = [];
      while (k < b.pasos.length && !b.pasos[k]!.formula) datos.push(b.pasos[k++]!);
      this.datos(datos);
    }
    if (b.dibujo) this.dibujo(b.dibujo);
    if (b.tabla) {
      this.y += 1;
      this.tabla(b.tabla.cabecera.map((t) => ({ titulo: this.texto(t), ancla: "derecha" })), b.tabla.filas.map((celdas) => ({ celdas: celdas.map(this.texto) })), b.tabla.pie ? { pie: b.tabla.pie } : {});
      this.y += 1;
    }
  }

  private explica = (p: PasoJustificacion, articulo: boolean): string => {
    const partes = [...[p.que, p.nota].filter((x): x is string => !!x).map(this.texto), ...(articulo && p.articulo ? [p.articulo] : [])];
    return partes.join(". ").replace(/\.\. /g, ". ");
  };

  /** Los que sólo dan un valor, de tres en tres. */
  private datos(ps: readonly PasoJustificacion[]): void {
    const N = 3;
    const w = (this.ancho - (N - 1) * 5) / N;
    for (let i = 0; i < ps.length; i += N) {
      const fila = ps.slice(i, i + N).map((p) => ({ v: componer(`${p.simbolo} = ${p.valor}${p.unidad ? ` ${p.unidad}` : ""}`, w, LETRA, true), q: componer(this.explica(p, true), w, 1.6) }));
      const alto = Math.max(...fila.map((c) => this.alto(c.v.length) + 0.5 + this.alto(c.q.length, { h: 1.6 }))) + 1.4;
      this.sitio(alto);
      fila.forEach((c, j) => {
        const x = j * (w + 5);
        const a = this.escribir(c.v, x, this.y, w, { negrita: true });
        this.escribir(c.q, x, this.y + a + 0.5, w, { h: 1.6, capa: "hojaGris" });
      });
      this.y += alto;
    }
  }

  /** Un paso: qué es, su fórmula, con sus números y lo que da, y su artículo. */
  private paso(p: PasoJustificacion): void {
    const [W1, W3] = [46, 32];
    const x2 = W1 + 3;
    const w2 = this.ancho - x2 - W3 - 3;
    const simbolo = componer(p.simbolo, W1, LETRA, true);
    const que = componer(this.explica(p, false), W1, 1.6);
    const formula = [p.formula, p.sustitucion].filter((x): x is string => !!x).map((x) => componer(`= ${x}`, w2, LETRA));
    const valor = componer(`= ${p.valor}${p.unidad ? ` ${p.unidad}` : ""}`, w2, LETRA, true);
    const articulo = componer(p.articulo ?? "", W3, 1.6);
    // Si caben seguidos, en la misma línea
    const juntos = formula.every((l) => l.length === 1) && formula.reduce((s, l) => s + l[0]!.ancho + 2, 0) + (valor[0]?.ancho ?? 0) <= w2 && valor.length === 1;
    const alto2 = juntos ? this.alto(1) : formula.reduce((s, l) => s + this.alto(l.length) + 0.7, 0) + this.alto(valor.length);
    const alto = Math.max(this.alto(simbolo.length) + 0.4 + this.alto(que.length, { h: 1.6 }), alto2, this.alto(articulo.length, { h: 1.6 })) + 1.6;
    this.sitio(alto);
    const a = this.escribir(simbolo, 0, this.y, W1, { negrita: true });
    this.escribir(que, 0, this.y + a + 0.4, W1, { h: 1.6, capa: "hojaGris" });
    if (juntos) {
      let x = x2;
      for (const l of formula) {
        this.escribir(l, x, this.y, w2);
        x += l[0]!.ancho + 2;
      }
      this.escribir(valor, x, this.y, w2, { negrita: true });
    } else {
      let y = this.y;
      for (const l of formula) y += this.escribir(l, x2, y, w2) + 0.7;
      this.escribir(valor, x2, y, w2, { negrita: true });
    }
    this.escribir(articulo, this.ancho - W3, this.y, W3, { h: 1.6, capa: "hojaGris", ancla: "derecha" });
    this.y += alto - 0.8;
    this.filete(0, this.ancho);
    this.y += 0.8;
  }

  // ─── Los dibujos ──────────────────────────────────────────────────────────────────────────

  private dibujo(g: DibujoAgotamiento | DibujoSeccion): void {
    this.y += 1.5;
    if (g.tipo === "seccion") this.seccionAgotada(g);
    else this.agotamiento(g);
    this.y += 1;
  }

  private rotulo(t: string, x: number, y: number, ancla: "izquierda" | "centro" | "derecha" = "izquierda"): void {
    const W = 60;
    this.escribir(componer(t, W, 1.7), ancla === "centro" ? x - W / 2 : ancla === "derecha" ? x - W : x, y - 0.85, W, { h: 1.7, ancla });
  }

  /** La sección de un pilar agotada: lo comprimido, la fibra neutra y sus barras (huecas, las que traccionan). */
  private seccionAgotada(g: DibujoSeccion): void {
    const [b, h] = "D" in g.forma ? [g.forma.D, g.forma.D] : [g.forma.b, g.forma.h];
    const k = Math.min(55 / h, 42 / b);
    const [W, H] = [h * k, b * k];
    this.sitio(H + 10);
    const [cx, cy] = [6 + W / 2, this.y + H / 2 + 1];
    // [x, y] del dibujo: x según el ancho b (hacia arriba) e y según el canto h
    const p = ([x, y]: readonly [number, number]): Vec2 => this.punto(cx + y * k, cy - x * k);
    if (g.comprimido.length > 2) this.pon({ tipo: "relleno", capa: "hojaComprimido", anillos: [g.comprimido.map(p)] });
    if ("D" in g.forma) this.pon({ tipo: "circulo", capa: "hojaDibujo", c: p([0, 0]), r: W / 2 });
    else this.pon({ tipo: "linea", capa: "hojaDibujo", cerrada: true, puntos: ([[-b / 2, -h / 2], [b / 2, -h / 2], [b / 2, h / 2], [-b / 2, h / 2]] as [number, number][]).map(p) });
    if (g.neutra) this.pon({ tipo: "linea", capa: "hojaTrazos", puntos: g.neutra.map(p) });
    for (const x of g.barras) {
      const [c, r] = [p([x.x, x.y]), Math.max(0.6, (x.diametro / 2) * k)];
      this.pon(x.tracciona ? { tipo: "circulo", capa: "hojaDibujo", c, r } : disco(c, r, "hojaTexto"));
    }
    const x = cx + W / 2 + 6;
    const traccionan = g.barras.some((z) => z.tracciona);
    [
      "D" in g.forma ? `D = ${fmt(g.forma.D, 0)} mm` : `h = ${fmt(h, 0)} mm, b = ${fmt(b, 0)} mm`,
      ...(g.neutra ? ["En gris, lo que comprime; a trazos, la fibra neutra.", traccionan ? "Las barras huecas traccionan." : "Ninguna barra tracciona."] : [g.comprimido.length > 2 ? "Toda la sección comprime." : "Toda la sección tracciona."]),
    ].forEach((t, i) => this.rotulo(t, x, this.y + 3 + i * 3.6));
    this.y += H + 4;
  }

  /** La sección de una viga agotada: el hormigón comprimido, las deformaciones y las fuerzas. */
  private agotamiento(g: DibujoAgotamiento): void {
    const k = Math.min(36 / g.h, 34 / g.b);
    const [b, h] = [g.b * k, g.h * k];
    this.sitio(h + 12);
    const y0 = this.y + 5;
    const x0 = 8;
    const abajo = g.traccion === "inferior";
    /** De la profundidad desde la cara comprimida a la hoja. */
    const y = (p: number) => (abajo ? y0 + p * k : y0 + h - p * k);
    const x = Math.min(g.x, g.h);
    const [xD, xF] = [x0 + b + 38, x0 + b + 66];
    const caja = (x1: number, y1: number, x2: number, y2: number): Vec2[] => [this.punto(x1, y1), this.punto(x2, y1), this.punto(x2, y2), this.punto(x1, y2)];
    this.rotulo("Sección", x0 + b / 2, this.y + 1.5, "centro");
    this.rotulo("Deformación, por mil", xD, this.y + 1.5, "centro");
    this.rotulo("Fuerzas, kN", xF + 12, this.y + 1.5, "centro");
    this.pon({ tipo: "relleno", capa: "hojaComprimido", anillos: [caja(x0, y(0), x0 + b, y(x))] }, { tipo: "linea", capa: "hojaDibujo", cerrada: true, puntos: caja(x0, y0, x0 + b, y0 + h) });
    for (const [l, prof] of [[g.barras.compresion, g.dComp], [g.barras.traccion, g.d]] as const) {
      const ds = l.flatMap((z) => Array.from({ length: z.n }, () => z.diametro));
      const margen = g.dComp * k;
      ds.forEach((d, i) => this.pon(disco(this.punto(ds.length > 1 ? x0 + margen + (i * (b - 2 * margen)) / (ds.length - 1) : x0 + b / 2, y(prof)), Math.max(0.45, (d / 2) * k), "hojaTexto")));
    }
    this.pon({ tipo: "linea", capa: "hojaTrazos", puntos: [this.punto(x0 - 2, y(x)), this.punto(xD + 11, y(x))] });
    this.rotulo(`x = ${fmt(g.x, 1)} mm`, x0 + b + 2, y(x) + (abajo ? 2.2 : -2.2));
    // Deformaciones: a la izquierda, acorta; a la derecha, alarga
    const e = 10 / Math.max(g.epsC, g.epsS, 1e-9);
    this.pon({ tipo: "linea", capa: "hojaDibujo", puntos: [this.punto(xD, y0), this.punto(xD, y0 + h)] });
    this.pon({ tipo: "linea", capa: "hojaTexto", cerrada: true, puntos: [this.punto(xD, y(0)), this.punto(xD - g.epsC * e, y(0)), this.punto(xD + g.epsS * e, y(g.d)), this.punto(xD, y(g.d))] });
    this.rotulo(fmt(g.epsC, 2), xD - g.epsC * e - 1, y(0) + (abajo ? 1 : -1), "derecha");
    this.rotulo(fmt(g.epsS, 2), xD + g.epsS * e + 1, y(g.d));
    const flecha = (yy: number, t: string, dentro: boolean) => {
      const [a, c, s] = dentro ? [xF + 12, xF, 1] : [xF, xF + 12, -1];
      this.pon({ tipo: "linea", capa: "hojaDibujo", puntos: [this.punto(a, yy), this.punto(c, yy)] }, { tipo: "linea", capa: "hojaDibujo", puntos: [this.punto(c + s * 1.6, yy - 0.9), this.punto(c, yy), this.punto(c + s * 1.6, yy + 0.9)] });
      this.rotulo(t, xF + 14, yy);
    };
    flecha(y(g.zc), `${g.Fsc > 0.05 ? "F_{c} + F_{s}′" : "F_{c}"} = ${fmt(g.Fc + Math.max(0, g.Fsc), 1)}`, true);
    flecha(y(g.d), `F_{s} = ${fmt(g.Fs, 1)}`, false);
    this.y += h + 8;
  }
}

interface SeccionPuesta {
  s: SeccionArmada;
  nombre: string;
  /** mm de papel por mm, y lo que ocupa. */
  k: number;
  w: number;
  h: number;
}

/** Las secciones armadas de la pieza: la del pilar o las de las tres zonas de un vano (una, si son iguales). */
function seccionesDe(f: FichaComprobacion): SeccionPuesta[] {
  const [g, a] = [f.geometria, f.armado];
  const todas: { s: SeccionArmada; nombre: string }[] = [];
  if (g.tipo === "pilares" && g.seccion && a.tipo === "pilares" && a.armado) todas.push({ s: seccionPilarArmada(g.seccion, a.armado as ArmadoTramoPilar, f.recubrimiento), nombre: "" });
  if (g.tipo === "vigas" && g.seccion && a.tipo === "vigas" && a.armado) {
    const zonas = ZONAS_VANO.map((z) => ({ s: seccionVigaArmada(g.seccion!, a.armado as ArmadoVanoViga, z, f.recubrimiento), nombre: { inicio: "Inicio", centro: "Centro", fin: "Fin" }[z] }));
    const una = zonas.every((z) => JSON.stringify([z.s.barras, z.s.cerco, z.s.ramas]) === JSON.stringify([zonas[0]!.s.barras, zonas[0]!.s.cerco, zonas[0]!.s.ramas]));
    todas.push(...(una ? [{ ...zonas[0]!, nombre: "" }] : zonas));
  }
  return todas.map((x) => {
    const k = Math.min((todas.length > 1 ? 20 : 34) / x.s.ancho, 32 / x.s.alto, 0.1);
    return { ...x, k, w: Math.max(14, x.s.ancho * k), h: x.s.alto * k };
  });
}

/** Las hojas de una pieza, sin su encabezado ni su pie. */
function componerHoja(c: ContenidoHoja): Primitiva[][] {
  const g = c.ficha.geometria;
  const caras = g.tipo === "muros" ? g.despiece?.geometria.caras : undefined;
  const h = new Hoja((t) => textoApp(caras ? conNombresDeCaras(t, caras) : t));
  h.cabecera(c);
  h.resumen(c);
  c.desarrolladas.forEach((d, i) => h.desarrollo(d, i + 1));
  return h.paginas;
}

/** Las hojas de unas piezas, una detrás de otra, cada una desde su página 1. */
export function laminasHojas(cs: readonly ContenidoHoja[], o: DatosHoja = {}): Lamina[] {
  return cs.flatMap((c) => {
    const paginas = componerHoja(c);
    const titulo = `${NOMBRE[c.tipo]} ${c.ficha.pieza} · ${c.ficha.parte}`;
    return paginas.map((papel, i): Lamina => {
      const m = new Flujo();
      const linea = (t: string, y: number, ancla: "izquierda" | "derecha", e: EstiloTexto = {}) => m.escribir(componer(t, 118, 1.7, e.negrita).slice(0, 1), ancla === "derecha" ? m.ancho - 118 : 0, y, 118, { ...GRIS, ancla, ...e });
      linea(o.obra ?? "Hoja de comprobación", 13, "izquierda", { capa: "hojaTexto", negrita: true });
      linea(textoApp(titulo), 13, "derecha");
      m.filete(0, m.ancho, 17);
      m.filete(0, m.ancho, A4.alto - 14);
      linea(NOTA_HOJA, A4.alto - 11.5, "izquierda");
      linea(`${o.huella ? `Modelo ${o.huella.slice(0, 8)} · ` : ""}${i + 1} de ${paginas.length}`, A4.alto - 11.5, "derecha");
      return { id: `${c.tipo}/${c.ficha.clave}/${i + 1}`, tipo: "hoja", numero: paginas.length > 1 ? `${i + 1}/${paginas.length}` : "", titulo, formato: "A4", ancho: A4.ancho, alto: A4.alto, escala: "", ventanas: [], papel: [...m.paginas[0]!, ...papel], borrador: [], avisos: [] };
    });
  });
}

/** Todo lo escrito en una hoja, en su orden (para las pruebas). */
export const textosHoja = (l: Lamina): string[] => enPapel(l).flatMap((g) => g.primitivas.flatMap((p) => (p.tipo === "texto" ? [p.texto] : [])));
