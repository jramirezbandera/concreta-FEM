/**
 * Fase PL, PL2 (`docs/fem3d/planos.md` §9): los pórticos de vigas. Cada planta numera los suyos (PL-f:
 * primero los que van a lo ancho, de arriba abajo; luego los demás, de izquierda a derecha), los que
 * son iguales en todo se dibujan una vez, y el que no cabe en la hoja se parte por un apoyo.
 *
 * Qué barras hay, dónde empieza cada una y cuánto mide lo dice el despiece que ya usa Comprobación
 * (`porticosDe`, `despiecePortico`): aquí sólo se coloca. El dibujo va en metros a lo largo del
 * pórtico, con la cara superior de las vigas en y = 0; lo que rodea a la viga, en mm de papel.
 */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import { conRefuerzos, ramasDe, type ArmadoVanoViga, type CercosViga, type DatosArmado } from "../comprobaciones/armado.ts";
import { despiecePortico, type BarraDespiece, type DespiecePortico } from "../comprobaciones/despieceVigas.ts";
import { armadoDeZona, seccionVigaArmada } from "../comprobaciones/dibujoArmado.ts";
import { datosDespiece, porticosDe, type Portico, type VanoPortico } from "../comprobaciones/porticos.ts";
import type { Consultas } from "../compilador/consultas.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { anchoTexto, cajaPrimitivas, mPorMm, type AnclaH, type AnclaV, type Capa, type Dibujo, type OrigenVano, type PorticoLamina, type Primitiva, type Vec2 } from "./dibujo.ts";
import { rectangulo, renglones } from "./formato.ts";

/** La escala de los alzados y la de las secciones. */
export const ESCALA_PORTICOS = 50;
export const ESCALA_SECCIONES = 20;

// ─── Numerar y agrupar ──────────────────────────────────────────────────────────────────────

export interface PorticoNumerado {
  planta: string;
  numero: number;
  /** En lugar de «Pórtico 3 · N1»: una viga de cimentación va con su nombre. */
  titulo?: string;
  portico: Portico;
  despiece: DespiecePortico;
  armados: Readonly<Record<string, Partial<ArmadoVanoViga> | null | undefined>>;
  /** Alguno de sus vanos tiene armado. */
  armado: boolean;
}

export interface GrupoPorticos {
  /** El que se dibuja. */
  primero: PorticoNumerado;
  /** Los que son iguales a él. */
  iguales: PorticoNumerado[];
}

/** Dos pórticos a menos de esto van en la misma fila al numerarlos, m. */
const MISMA_FILA = 0.25;

/** Los pórticos de hormigón de cada planta, con su número y su despiece. */
export function numerarPorticos(q: Consultas, f: ModeloFisico, armado: ArmadoProyecto | undefined, datos: DatosArmado | undefined): PorticoNumerado[] {
  // Sólo las vigas dibujadas: las de cimentación que entran en el cálculo tienen su plano
  const puntos = new Map((f.vigas ?? []).map((v) => [v.id, v.puntos as Vec2[]]));
  const suyos = porticosDe(q)
    .filter((p) => p.vigas.every((v) => puntos.has(v.id)) && p.vanos.some((v) => v.geometria))
    .map((p) => {
      const extremo = (i: number, fin: boolean): Vec2[] => {
        const v = p.vigas[i]!;
        const ps = puntos.get(v.id)!;
        const orden = v.invertida ? [...ps].reverse() : ps;
        return fin ? [orden[orden.length - 1]!] : orden;
      };
      const ini = extremo(0, false);
      const [a, b] = [ini[0]!, extremo(p.vigas.length - 1, true)[0]!];
      return { p, a, m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as Vec2, ancho: Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]) };
    });
  type Suyo = (typeof suyos)[number];
  // La superior de un apoyo, como corridas más refuerzo: es como se dibuja y como se edita (la sección es la misma)
  const conRef = (a: ArmadoVanoViga | null | undefined) => a && conRefuerzos(a);
  /** Por filas (o columnas): las de coordenadas seguidas a menos de `MISMA_FILA` son la misma. */
  const porFilas = (xs: Suyo[], t: (x: Suyo) => number, s: (x: Suyo) => number): Suyo[] => {
    const o = [...xs].sort((x, y) => t(x) - t(y) || s(x) - s(y) || (x.p.id < y.p.id ? -1 : 1));
    const filas: Suyo[][] = [];
    for (const x of o) {
      const u = filas[filas.length - 1];
      if (u && t(x) - t(u[u.length - 1]!) <= MISMA_FILA) u.push(x);
      else filas.push([x]);
    }
    return filas.flatMap((x) => x.sort((u, v) => s(u) - s(v) || t(u) - t(v) || (u.p.id < v.p.id ? -1 : 1)));
  };
  return [...f.plantas].reverse().flatMap((planta) => {
    const de = suyos.filter((x) => x.p.planta === planta.id);
    const orden = [...porFilas(de.filter((x) => x.ancho), (x) => -x.m[1], (x) => x.m[0]), ...porFilas(de.filter((x) => !x.ancho), (x) => x.m[0], (x) => -x.m[1])];
    return orden.map(({ p }, i): PorticoNumerado => {
      const armados = Object.fromEntries(p.vanos.map((v) => [v.clave, v.geometria ? conRef(armado?.vigas?.[v.viga]?.[v.vano]) : null]));
      const d = despiecePortico(p, armados, datosDespiece(p, datos));
      return { planta: planta.id, numero: i + 1, portico: p, despiece: d, armados, armado: d.barras.length + d.cercos.length > 0 };
    });
  });
}

/** De m a cm enteros; el medio, siempre hacia arriba (32,5 no puede salir 32 o 33 según el ruido). */
const cent = (x: number) => Math.round(x * 100 + 1e-6);

/** Todo lo que se dibuja de un pórtico menos los nombres, al centímetro: dos con la misma firma tienen el mismo plano. */
function firma(x: PorticoNumerado): string {
  const { portico: p, despiece: d } = x;
  const o = p.x[0];
  return JSON.stringify([
    p.vanos.map((v) => [v.geometria ?? [v.canto, v.material], cent(v.desde - o), cent(v.hasta - o), claveSeccion(x, v)]),
    p.apoyos.map((a) => [a.tipo, a.material, cent(a.eje - o), a.caras.map((c) => cent(c - o))]),
    d.barras.map((b) => [b.cara, b.papel, b.n, b.diametro, b.x.map((c) => cent(c - o)), b.patillas.map(cent), cent(b.largo)]),
    // (sin dónde cae cada uno: por qué lado se empiezan a contar no cambia el plano)
    d.cercos.map((c) => [p.vanos.findIndex((v) => v.clave === c.origen[0]!.clave), c.n, c.cercos.diametro, c.cercos.separacion, ramasDe(c.cercos), cent(c.largo)]),
    p.quiebros.map((c) => cent(c - o)),
    p.pendientes?.map((t) => [cent(t.x[0] - o), Math.round(1000 * t.pendiente)]),
  ]);
}

export function agruparPorticos(xs: readonly PorticoNumerado[]): GrupoPorticos[] {
  const r = new Map<string, GrupoPorticos>();
  for (const x of xs) {
    const k = firma(x);
    const g = r.get(k);
    if (g) g.iguales.push(x);
    else r.set(k, { primero: x, iguales: [] });
  }
  return [...r.values()];
}

/**
 * Las vigas de un pórtico que en algún trozo van por dentro de un muro, a lo largo de él: sus vanos no
 * cuentan ese muro como apoyo (`Consultas.viga` sólo toma los que las cruzan).
 */
export function vigasPorMuro(x: PorticoNumerado, f: ModeloFisico): { viga: string; muro: string }[] {
  const orden = f.plantas.map((p) => p.id);
  const k = orden.indexOf(x.planta);
  const muros = (f.muros ?? []).filter((m) => orden.indexOf(m.hasta) <= k && k <= orden.indexOf(m.desde));
  const r: { viga: string; muro: string }[] = [];
  for (const { id } of x.portico.vigas) {
    const ps = (f.vigas ?? []).find((v) => v.id === id)!.puntos;
    const m = muros.find((w) =>
      ps.slice(1).some((b, i) => {
        const a = ps[i]!;
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (L < 1e-9) return false;
        const u: Vec2 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
        const st = (q: readonly number[]): Vec2 => [(q[0]! - a[0]) * u[0] + (q[1]! - a[1]) * u[1], (q[1]! - a[1]) * u[0] - (q[0]! - a[0]) * u[1]];
        return w.puntos.slice(1).some((q, j) => {
          const [c, e] = [st(w.puntos[j]!), st(q)];
          return Math.abs(c[1]) < w.espesor / 2 && Math.abs(e[1]) < w.espesor / 2 && Math.min(L, Math.max(c[0], e[0])) - Math.max(0, Math.min(c[0], e[0])) > 0.5;
        });
      }),
    );
    if (m) r.push({ viga: id, muro: m.id });
  }
  return r;
}

/** Lo que lleva la lámina de un pórtico, para cambiar su armado desde ella. */
export function porticoLamina(g: GrupoPorticos, nombre: (planta: string) => string): PorticoLamina {
  const de = (x: PorticoNumerado) => `Pórtico ${x.numero} de ${nombre(x.planta)}`;
  const { primero: x } = g;
  return {
    id: `${x.planta}/${x.numero}`,
    nombre: de(x),
    vanos: x.portico.vanos,
    apoyos: x.portico.apoyos.map((a) => ({ objeto: a.objeto })),
    iguales: g.iguales.map((y) => ({ nombre: de(y), vanos: y.portico.vanos.map((v) => ({ clave: v.clave, viga: v.viga, invertida: v.invertida })) })),
  };
}

// ─── Textos ─────────────────────────────────────────────────────────────────────────────────

const coma = (x: number, n: number) => x.toFixed(n).replace(".", ",");
/** De m a cm: en una barra o unos cercos, enteros; de cara a cara, con su decimal si lo tiene. */
const enteros = (x: number) => String(cent(x));
const enCm = (x: number) => coma(100 * x, 1).replace(",0", "");
const mmACm = (x: number) => coma(x / 10, 1).replace(",0", "");
export const textoBarra = (b: Pick<BarraDespiece, "n" | "diametro" | "largo">) => `${b.n}Ø${b.diametro} L=${cent(b.largo)}`;
const textoCercos = (c: CercosViga) => `cØ${c.diametro}c/${mmACm(c.separacion)}${ramasDe(c) !== 2 ? ` (${ramasDe(c)}R)` : ""}`;
const textoVano = (v: VanoPortico) => `${v.viga}${v.geometria ? ` ${mmACm(v.geometria.b)}×${mmACm(v.geometria.h)}` : ` ${v.seccion}`}`;

/** Los iguales de un pórtico, juntando las plantas en que coinciden el número y los apoyos: «3 (N2, N3): P1 – P2». */
export function textoIguales(g: GrupoPorticos, nombre: (planta: string) => string): string[] {
  const r = new Map<string, { numero: number; apoyos: string; plantas: string[] }>();
  for (const x of g.iguales) {
    const k = `${x.numero} ${x.portico.nombre}`;
    const y = r.get(k);
    if (y) y.plantas.push(nombre(x.planta));
    else r.set(k, { numero: x.numero, apoyos: x.portico.nombre, plantas: [nombre(x.planta)] });
  }
  const conTitulo = g.iguales.flatMap((x) => (x.titulo ? [x.titulo] : []));
  if (conTitulo.length) return [`= ${conTitulo.join("; ")}`];
  return [...r.values()].map((x) => `= Pórtico ${x.numero} de ${x.plantas.join(", ")}: ${x.apoyos}`);
}

/** Lo que hay que saber de un pórtico con vigas inclinadas, que se dibuja estirado; null si es horizontal. */
export function textoInclinado(p: Portico): string | null {
  if (!p.pendientes) return null;
  const van = p.pendientes.filter((t) => Math.abs(t.pendiente) > 1e-4);
  const ps = [...new Set(van.map((t) => `${coma(100 * Math.abs(t.pendiente), 1).replace(",0", "")} %`))];
  return `${van.length === p.pendientes.length ? "Viga inclinada" : "Con tramos inclinados"}: ${ps.join(", ")}. Las luces y las barras se miden a lo largo de la viga; los pilares, en planta.`;
}

// ─── Las secciones ──────────────────────────────────────────────────────────────────────────

/** Lo que se ve en la sección del centro de un vano; null, un vano sin armar o que no es de hormigón. */
function claveSeccion(x: PorticoNumerado, v: VanoPortico): string | null {
  const a = x.armados[v.clave];
  if (!v.geometria || !a) return null;
  const z = armadoDeZona(a, "centro");
  if (!a.inferior && !z.superior && !z.cercos) return null;
  return JSON.stringify([v.geometria.b, v.geometria.h, a.inferior ?? null, a.refuerzoInferior ?? null, a.superior ?? null, a.piel ?? null, z.cercos ? [z.cercos.diametro, z.cercos.separacion, ramasDe(z.cercos)] : null]);
}

export interface SeccionPlano {
  clave: string;
  g: { b: number; h: number };
  a: Partial<ArmadoVanoViga>;
}

const H_SECCION = 1.8;
const letraSeccion = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : letraSeccion(Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26)));
export { letraSeccion };

/**
 * Las secciones de una lámina, en filas de `ancho` mm: cada una con su letra, sus medidas y su
 * armado. En m a su escala, desde y = 0 hacia abajo.
 */
export function dibujoSecciones(ss: readonly SeccionPlano[], ancho: number, recubrimiento: number, id: string): { dibujo: Dibujo; alto: number } {
  const k = mPorMm(ESCALA_SECCIONES);
  const P: Primitiva[] = [];
  let [x, y, altoFila] = [0, 0, 0];
  ss.forEach((s, i) => {
    const sec = seccionVigaArmada(s.g, s.a, "centro", recubrimiento);
    const [w, h] = [s.g.b / ESCALA_SECCIONES, s.g.h / ESCALA_SECCIONES];
    const b = (z: { n: number; diametro: number } | undefined) => (z ? `${z.n}Ø${z.diametro}` : "");
    const mas = (...xs: string[]) => xs.filter(Boolean).join(" + ");
    const c = armadoDeZona(s.a, "centro").cercos;
    const lineas = [
      ["Sup.", b(s.a.superior)],
      ["Inf.", mas(b(s.a.inferior), b(s.a.refuerzoInferior))],
      ["Piel", s.a.piel ? `2 × ${b(s.a.piel)}` : ""],
      ["", c ? textoCercos(c) : ""],
    ].filter((l) => l[1]).map(([n, t]) => (n ? `${n} ${t}` : t!));
    const titulo = `${mmACm(s.g.b)}×${mmACm(s.g.h)}`;
    const letra = letraSeccion(i);
    const wLetra = anchoTexto(letra, 3, true) + 1.5;
    const W = Math.max(w, wLetra + anchoTexto(titulo, 2.2), ...lineas.map((t) => anchoTexto(t, H_SECCION))) + 5;
    const H = 3 + 1.8 + h + 1.6 + lineas.length * 2.9 + 3;
    if (x > 0 && x + W > ancho) {
      [x, y, altoFila] = [0, y - altoFila, 0];
    }
    altoFila = Math.max(altoFila, H);
    const en = (u: number, v: number): Vec2 => [(x + u) * k, (y - v) * k];
    P.push({ tipo: "texto", capa: "texto", p: en(0, 0), texto: letra, h: 3, anclaV: "arriba", negrita: true }, { tipo: "texto", capa: "texto", p: en(wLetra, 0.8), texto: titulo, h: 2.2, anclaV: "arriba" });
    const [cx, cy] = en(w / 2, 4.8 + h / 2);
    const m = (u: number, v: number): Vec2 => [cx + u / 1000, cy + v / 1000];
    P.push({ tipo: "linea", capa: "vigas", puntos: rectangulo([...m(-s.g.b / 2, -s.g.h / 2), s.g.b / 1000, s.g.h / 1000]), cerrada: true });
    if (sec.cerco) {
      const { ancho: a, alto: l } = sec.cerco;
      if (sec.cerco.gancho) P.push({ tipo: "linea", capa: "cercos", puntos: sec.cerco.gancho.map(([u, v]) => m(u, v)) });
      else P.push({ tipo: "linea", capa: "cercos", puntos: rectangulo([...m(-a / 2, -l / 2), a / 1000, l / 1000]), cerrada: true });
      for (const u of sec.ramas) P.push({ tipo: "linea", capa: "cercos", puntos: [m(u, -l / 2), m(u, l / 2)] });
    }
    for (const z of sec.barras) P.push({ tipo: "relleno", capa: "armadura", anillos: [Array.from({ length: 16 }, (_, j) => m(z.x + (z.diametro / 2) * Math.cos((j * Math.PI) / 8), z.y + (z.diametro / 2) * Math.sin((j * Math.PI) / 8)))] });
    lineas.forEach((t, j) => P.push({ tipo: "texto", capa: "texto", p: en(0, 4.8 + h + 1.6 + j * 2.9), texto: t, h: H_SECCION, anclaV: "arriba" }));
    x += W;
  });
  const alto = altoFila - y;
  return { dibujo: { id, primitivas: P, escala: ESCALA_SECCIONES, caja: [0, -alto * k, ancho * k, 0] }, alto };
}

// ─── Partir los que no caben ────────────────────────────────────────────────────────────────

export interface ParteDibujo {
  /** De 1 en adelante, y cuántas son. */
  i: number;
  de: number;
  /** Lo suyo: de eje a eje de los apoyos por los que se corta, m. */
  nucleo: [number, number];
  /** Lo que se ve: lo suyo y un trozo más allá de cada corte. */
  vista: [number, number];
}

/** Lo que se ve más allá del eje de un corte, m, si el vano de al lado da para ello. */
const MAS_ALLA = 1.6;

/** Las partes de un pórtico en una hoja de `ancho` mm, cortado por los ejes de sus apoyos; null, si un vano solo no cabe. */
export function partirPortico(p: Portico, ancho: number): ParteDibujo[] | null {
  const k = mPorMm(ESCALA_PORTICOS);
  const [a, b] = p.x;
  const util = ancho * k;
  if (b - a <= util) return [{ i: 1, de: 1, nucleo: [a, b], vista: [a, b] }];
  const cortes = p.apoyos.map((x) => x.eje).filter((x) => x > a + 0.5 && x < b - 0.5);
  const lejos = (c: number, s: 1 | -1) => {
    const v = p.vanos.find((x) => (s > 0 ? x.desde > c - 1e-6 && x.desde - c < 2 : x.hasta < c + 1e-6 && c - x.hasta < 2));
    return c + s * Math.min(MAS_ALLA, v ? 0.45 * (v.hasta - v.desde) + Math.abs((s > 0 ? v.desde : v.hasta) - c) : 0.3);
  };
  const r: ParteDibujo[] = [];
  let desde = a;
  while (desde < b - 1e-6) {
    const w0 = desde === a ? a : lejos(desde, -1);
    if (b - w0 <= util) {
      r.push({ i: 0, de: 0, nucleo: [desde, b], vista: [w0, b] });
      break;
    }
    const c = cortes.filter((x) => x > desde + 0.5 && lejos(x, 1) - w0 <= util).pop();
    if (c === undefined) return null;
    r.push({ i: 0, de: 0, nucleo: [desde, c], vista: [w0, lejos(c, 1)] });
    desde = c;
  }
  return r.map((x, i) => ({ ...x, i: i + 1, de: r.length }));
}

// ─── El alzado ──────────────────────────────────────────────────────────────────────────────

/** Alturas de letra, mm. */
const H = { titulo: 3.2, apoyo: 2.5, vano: 2, barra: 1.8 } as const;
/** Lo que ocupa una fila (su texto encima y su cota debajo), mm. */
const FILA = 6.4;
/** Un texto sobre su línea, y el aire entre dos en la misma fila, mm. */
const SOBRE = 0.7;
const AIRE = 1.2;

interface EnFila {
  /** Lo que ocupa a lo largo, mm. */
  o: [number, number];
  /** Lo que baja o sube de su línea hacia la viga, mm. */
  hacia: number;
  pinta: (y: number) => void;
}

/** Reparte en filas lo que ocupa cada uno, sin que se pisen; las filas, en el orden en que se dan. */
function enFilas(xs: readonly EnFila[]): EnFila[][] {
  const filas: EnFila[][] = [];
  for (const x of xs) {
    const f = filas.find((g) => g.every((y) => x.o[1] + AIRE <= y.o[0] || x.o[0] - AIRE >= y.o[1]));
    if (f) f.push(x);
    else filas.push([x]);
  }
  return filas;
}

export interface DibujoPortico {
  dibujo: Dibujo;
  /** Lo que ocupa, mm. */
  ancho: number;
  alto: number;
}

/** El alzado de un pórtico (o de una parte): `letra` da la de la sección de cada vano. */
export function dibujoPortico(g: GrupoPorticos, parte: ParteDibujo, letra: (clave: string) => string, nombre: (planta: string) => string): DibujoPortico {
  const { portico: p, despiece: d, numero, planta } = g.primero;
  const k = mPorMm(ESCALA_PORTICOS);
  const [wa, wb] = parte.vista;
  const P: Primitiva[] = [];
  /** De la x del pórtico a mm desde la izquierda de lo que se ve, y de vuelta al dibujo. */
  const X = (x: number) => (x - wa) / k;
  const en = (x: number, y: number): Vec2 => [x * k, y * k];
  /** Lo que se dibuje dentro sale de esas armaduras (para pincharlo en la app). */
  const marcar = (origen: readonly OrigenVano[], dibujar: () => void) => {
    const desde = P.length;
    dibujar();
    const de = { tipo: "barra" as const, portico: `${planta}/${numero}`, origen: origen.map((o) => ({ clave: o.clave, ruta: o.ruta })) };
    for (let i = desde; i < P.length; i++) P[i]!.de ??= de;
  };
  const linea = (capa: Capa, ...ps: [number, number][]) => P.push({ tipo: "linea", capa, puntos: ps.map(([x, y]) => en(x, y)) });
  const texto = (t: string, x: number, y: number, h: number, o: { h?: AnclaH; v?: AnclaV; negrita?: boolean } = {}) =>
    P.push({ tipo: "texto", capa: "texto", p: en(x, y), texto: t, h, ...(o.h ? { anclaH: o.h } : {}), ...(o.v ? { anclaV: o.v } : {}), ...(o.negrita ? { negrita: true } : {}) });
  const cota = (a: number, b: number, y: number, t: string, sinReferencias = true) => P.push({ tipo: "cota", capa: "cotas", a: en(a, y), b: en(b, y), por: en(a, y), texto: t, h: H.barra, ...(sinReferencias ? { sinReferencias } : {}) });
  const seVe = (a: number, b: number) => b > wa + 1e-6 && a < wb - 1e-6;
  const dentro = (x: number) => x >= wa - 1e-6 && x <= wb + 1e-6;
  const W = X(wb);

  const vanos = p.vanos.filter((v) => seVe(v.desde, v.hasta));
  const apoyos = p.apoyos.filter((a) => seVe(a.caras[0] - 1e-3, a.caras[1] + 1e-3));
  const ejes = apoyos.map((a) => a.eje).filter(dentro);
  const cantoM = (v: VanoPortico) => (v.geometria?.h ?? v.canto ?? 300) / 1000;
  const canto = (v: VanoPortico) => cantoM(v) / k;
  const hMax = Math.max(...vanos.map(canto));

  // ─── La viga y sus apoyos ───
  const PIE = 5;
  for (const a of apoyos) {
    const [x0, x1] = a.caras.map((c) => X(Math.min(Math.max(c, wa), wb))) as [number, number];
    const suyos = vanos.filter((v) => v.apoyos.some((i) => i !== null && p.apoyos[i] === a));
    const h = suyos.length ? Math.max(...suyos.map(canto)) : hMax;
    if (a.tipo === "viga") {
      P.push({ tipo: "linea", capa: "vigas", puntos: rectangulo([x0 * k, -h * k, (x1 - x0) * k, h * k]), cerrada: true });
      linea("huecos", [x0, 0], [x1, -h]);
      linea("huecos", [x0, -h], [x1, 0]);
    } else if (x1 - x0 < 0.5) {
      // Un apoyo sin ancho: su triángulo
      const e = X(a.eje);
      P.push({ tipo: "linea", capa: "pilares", puntos: [en(e, -h), en(e - 1.5, -h - 2.6), en(e + 1.5, -h - 2.6)], cerrada: true });
    } else {
      const capa: Capa = a.tipo === "muro" ? "muros" : "pilares";
      linea(capa, [x0, 0], [x0, -h - PIE]);
      linea(capa, [x1, 0], [x1, -h - PIE]);
      // Sigue hacia abajo: su línea de rotura
      const m = (x0 + x1) / 2;
      const q = Math.min(1, (x1 - x0) / 4);
      linea("simbolos", [x0 - 0.8, -h - PIE], [m - q, -h - PIE], [m - q / 2, -h - PIE + 1], [m + q / 2, -h - PIE - 1], [m + q, -h - PIE], [x1 + 0.8, -h - PIE]);
    }
  }
  const [ini, fin] = [X(Math.max(p.x[0], wa)), X(Math.min(p.x[1], wb))];
  linea("vigas", [ini, 0], [fin, 0]);
  for (const v of vanos) {
    // Su cara de abajo, entre las de sus apoyos, y su punta si acaba sin él
    const [x0, x1] = [X(Math.max(v.desde, wa)), X(Math.min(v.hasta, wb))];
    linea("vigas", [x0, -canto(v)], [x1, -canto(v)]);
    if (v.apoyos[0] === null && dentro(v.desde)) linea("vigas", [x0, 0], [x0, -canto(v)]);
    if (v.apoyos[1] === null && dentro(v.hasta)) linea("vigas", [x1, 0], [x1, -canto(v)]);
  }
  /** Donde se corta: la línea de rotura de la viga. */
  const rotura = (x: number, h: number) => {
    const m = -h / 2;
    linea("simbolos", [x, 1.5], [x, m + 1], [x + 1, m + 0.5], [x - 1, m - 0.5], [x, m - 1], [x, -h - 1.5]);
  };
  const corta = [wa > p.x[0] + 1e-6, wb < p.x[1] - 1e-6] as const;
  if (corta[0]) rotura(0, canto(vanos[0]!));
  if (corta[1]) rotura(W, canto(vanos[vanos.length - 1]!));

  for (const c of d.cercos) {
    const v = p.vanos.find((y) => y.clave === c.origen[0]!.clave)!;
    marcar(c.origen, () => {
      for (let i = 0; i < c.n; i++) {
        const x = c.n > 1 ? c.x[0] + (i * (c.x[1] - c.x[0])) / (c.n - 1) : c.x[0];
        if (dentro(x)) linea("cercos", [X(x), -0.5], [X(x), -canto(v) + 0.5]);
      }
    });
  }

  // ─── Las barras, sacadas a su fila ───
  const deParte = (b: BarraDespiece) => {
    const m = (b.x[0] + b.x[1]) / 2;
    return (m >= parte.nucleo[0] - 1e-6 || parte.i === 1) && (m < parte.nucleo[1] - 1e-6 || parte.i === parte.de);
  };
  const barra = (b: BarraDespiece): EnFila => {
    const abajo = b.cara === "superior" ? -1 : 1;
    const propia = deParte(b);
    const capa: Capa = propia ? "armadura" : "armaduraOtra";
    const [v0, v1] = [dentro(b.x[0]), dentro(b.x[1])];
    const [x0, x1] = [X(v0 ? b.x[0] : wa), X(v1 ? b.x[1] : wb)];
    const pat = [v0 ? b.patillas[0] : 0, v1 ? b.patillas[1] : 0].map((z) => z / k) as [number, number];
    const rot = propia ? textoBarra(b) : `(${b.n}Ø${b.diametro})`;
    const w = anchoTexto(rot, H.barra);
    // El rótulo, en medio; si ahí hay un eje, en el centro del hueco más cercano
    const m = (x0 + x1) / 2;
    const cortes = [x0, ...ejes.map(X).filter((e) => e > x0 && e < x1), x1];
    const huecos = cortes.slice(1).map((c, i) => ({ c: Math.min(Math.max(m, cortes[i]! + w / 2 + 0.5), c - w / 2 - 0.5), libre: c - cortes[i]! >= w + 1 })).filter((h) => h.libre).sort((a, c) => Math.abs(a.c - m) - Math.abs(c.c - m));
    const cx = huecos[0]?.c ?? m;
    const conRotulo = propia || x1 - x0 >= w;
    let o: [number, number] = [Math.min(x0, conRotulo ? cx - w / 2 : x0), Math.max(x1, conRotulo ? cx + w / 2 : x1)];
    const cifras: [string, number, "fila" | "debajo"][] = [];
    if (propia)
      for (const s of [0, 1] as const) {
        if (!(s ? v1 : v0)) continue;
        const [x, sg] = [s ? x1 : x0, s ? 1 : -1];
        if (pat[s] > 0) {
          const t = enteros(b.patillas[s]);
          const wt = anchoTexto(t, H.barra);
          cifras.push([t, x + sg * (0.8 + wt / 2), "debajo"]);
          o = [Math.min(o[0], x - (s ? 0 : wt + 0.8)), Math.max(o[1], x + (s ? wt + 0.8 : 0))];
          continue;
        }
        // Lo que pasa del último eje que tiene dentro o, si no tiene, lo que le falta hasta el de al lado
        const suyos = b.ejes;
        const e = suyos.length ? suyos[s ? suyos.length - 1 : 0]! : s ? p.apoyos.map((a) => a.eje).find((z) => z >= b.x[1] - 1e-6) : p.apoyos.map((a) => a.eje).filter((z) => z <= b.x[0] + 1e-6).pop();
        if (e === undefined || !dentro(e)) continue;
        const largo = Math.abs(b.x[s] - e);
        if (largo < 0.005) continue;
        const t = enteros(largo);
        const wt = anchoTexto(t, H.barra);
        const E = X(e);
        const cabe = Math.abs(x - E) >= wt + 0.6;
        if (suyos.length) {
          if (cabe) cifras.push([t, (x + E) / 2, "debajo"]);
          else {
            cifras.push([t, x + sg * (0.8 + wt / 2), "fila"]);
            o = [Math.min(o[0], x + sg * (wt + 0.8)), Math.max(o[1], x + sg * (wt + 0.8))];
          }
        } else if (cabe) {
          cifras.push([t, (x + E) / 2, "fila"]);
          o = [Math.min(o[0], E), Math.max(o[1], E)];
        }
      }
    return {
      o,
      hacia: Math.max(...pat),
      pinta: (y) => marcar(b.origen, () => {
        linea(capa, ...([...(pat[0] ? [[x0, y + abajo * pat[0]]] : []), [x0, y], [x1, y], ...(pat[1] ? [[x1, y + abajo * pat[1]]] : [])] as [number, number][]));
        if (conRotulo) texto(rot, cx, y + SOBRE, H.barra, { h: "centro" });
        for (const [t, x, donde] of cifras) texto(t, x, donde === "fila" ? y : y - SOBRE, H.barra, { h: "centro", v: donde === "fila" ? "medio" : "arriba" });
      }),
    };
  };
  const deCara = (cara: BarraDespiece["cara"]) => d.barras.filter((b) => b.cara === cara && seVe(b.x[0], b.x[1])).sort((a, b) => Number(b.papel === "corrida") - Number(a.papel === "corrida") || a.x[0] - b.x[0] || a.marca - b.marca);

  /** Coloca unas filas alejándose de la viga (`s`: 1, hacia arriba) y da hasta dónde llegan. */
  const colocar = (filas: EnFila[][], y0: number, s: 1 | -1): number => {
    let y = y0;
    filas.forEach((f, i) => {
      if (i) y += s * Math.max(FILA, Math.max(...f.map((x) => x.hacia)) + 1.2 + (s > 0 ? 0 : H.barra + SOBRE));
      for (const x of f) x.pinta(y);
    });
    return y;
  };
  const sup = enFilas(deCara("superior").map(barra));
  const ySup = sup.length ? colocar(sup, 4.4, 1) + SOBRE + H.barra : 1;

  // ─── La letra de la sección de cada vano ───
  for (const v of vanos) {
    const c = claveSeccion(g.primero, v);
    const m = (v.desde + v.hasta) / 2;
    if (!c || !dentro(m)) continue;
    const x = X(m) + Math.min(3, (v.hasta - v.desde) / k / 6);
    linea("marco", [x, 0.6], [x, 2]);
    linea("marco", [x, -canto(v) - 0.6], [x, -canto(v) - 2.6]);
    texto(letra(c), x + 0.8, -canto(v) - 0.7, 2.2, { v: "arriba", negrita: true });
  }

  // ─── Debajo: las inferiores, las de piel, los cercos y las luces ───
  const inf = enFilas(deCara("inferior").map(barra));
  const piel = enFilas(deCara("piel").map(barra));
  let y = -hMax - PIE - 1.6;
  const debajo = [...inf, ...piel];
  if (debajo.length) y = colocar(debajo, y - SOBRE - H.barra - Math.max(0, Math.max(...debajo[0]!.map((x) => x.hacia)) - PIE), -1) - SOBRE - H.barra;
  const cercos = d.cercos.filter((c) => seVe(c.x[0], c.x[1]) || (c.n === 1 && dentro(c.x[0]))).filter((c) => {
    const m = (c.x[0] + c.x[1]) / 2;
    return m >= parte.nucleo[0] && m <= parte.nucleo[1];
  });
  const filasC = enFilas(
    cercos.map((c): EnFila => {
      const t = `${c.n} ${textoCercos(c.cercos)}${c.largo ? ` L=${cent(c.largo)}` : ""}`;
      const [x0, x1] = [X(c.x[0]), X(c.x[1])];
      const [m, w] = [(x0 + x1) / 2, anchoTexto(t, H.barra)];
      const n = enteros(c.x[1] - c.x[0]);
      const conCota = c.n > 1 && x1 - x0 >= anchoTexto(n, H.barra);
      return {
        // (dos zonas seguidas comparten fila: sus cotas se tocan en la marca)
        o: [Math.min(x0 + AIRE / 2, m - w / 2), Math.max(x1 - AIRE / 2, m + w / 2)],
        hacia: 0,
        pinta: (yy) => marcar(c.origen, () => {
          if (conCota) cota(x0, x1, yy, n);
          else linea("cotas", [x0, yy], [Math.max(x1, x0 + 0.01), yy]);
          texto(t, m, yy - SOBRE - 0.3, H.barra, { h: "centro", v: "arriba" });
        }),
      };
    }),
  );
  if (filasC.length) y = colocar(filasC, y - SOBRE - H.barra - 1.4, -1) - SOBRE - H.barra - 0.3;

  // De cara a cara (cm) y de eje a eje (m)
  const unicos = (xs: number[]) => xs.sort((a, b) => a - b).filter((x, i, t) => i === 0 || x - t[i - 1]! > 0.005);
  const caras = unicos([...apoyos.flatMap((a) => a.caras), ...vanos.flatMap((v) => [v.desde, v.hasta]), p.x[0], p.x[1]].filter(dentro));
  // Bajo un faldón, un apoyo se acota con lo que mide en planta, que es lo que se encofra
  const enPlanta = (a: number, b: number) => apoyos.find((x) => x.ancho !== undefined && Math.abs(x.caras[0] - a) < 0.005 && Math.abs(x.caras[1] - b) < 0.005)?.ancho;
  const cadena = (xs: number[], yy: number, t: (x: number) => string) => {
    for (let i = 1; i < xs.length; i++) {
      const s = t(enPlanta(xs[i - 1]!, xs[i]!) ?? xs[i]! - xs[i - 1]!);
      // Una cifra que no cabe sobre su tramo se calla: la dice la suma de las demás
      if ((xs[i]! - xs[i - 1]!) / k >= anchoTexto(s, H.barra)) cota(X(xs[i - 1]!), X(xs[i]!), yy, s);
      else linea("cotas", [X(xs[i - 1]!), yy], [X(xs[i]!), yy]);
    }
  };
  y -= SOBRE + H.barra + 1.6;
  if (caras.length > 1) cadena(caras, y, enCm);
  const yCaras = y;
  const deEjes = unicos([...ejes, ...vanos.flatMap((v) => [...(v.apoyos[0] === null ? [v.desde] : []), ...(v.apoyos[1] === null ? [v.hasta] : [])])].filter(dentro));
  if (deEjes.length > 1) {
    y -= SOBRE + H.barra + 2.2;
    cadena(deEjes, y, (x) => coma(x, 2));
  }
  const yPie = y - 1.5;
  const quiebros = p.quiebros.filter(dentro);
  for (const q of quiebros) {
    linea("ejes", [X(q), 2.6], [X(q), yPie]);
    texto("cambia de dirección", X(q), yPie - 0.6, H.barra, { h: "centro", v: "arriba" });
  }
  for (const t of (p.pendientes ?? []).slice(1)) {
    const x = t.x[0];
    if (!dentro(x) || quiebros.some((q) => Math.abs(q - x) < 0.01)) continue;
    if (!ejes.some((e) => Math.abs(e - x) < 0.01)) linea("ejes", [X(x), 2.6], [X(x), yPie]);
    texto("cambia de pendiente", X(x), yPie - 0.6, H.barra, { h: "centro", v: "arriba" });
  }

  // ─── Encima: los nombres de los apoyos y de las vigas, y el título ───
  const yN = ySup + 2.6;
  const nombres = apoyos.filter((a) => dentro(a.eje)).map((a): EnFila => {
    const w = anchoTexto(a.objeto, H.apoyo, true);
    return { o: [X(a.eje) - w / 2, X(a.eje) + w / 2], hacia: 0, pinta: (yy) => texto(a.objeto, X(a.eje), yy, H.apoyo, { h: "centro", negrita: true }) };
  });
  const deVigas = vanos.map((v): EnFila => {
    const [a, b] = [Math.max(v.desde, wa), Math.min(v.hasta, wb)];
    const t = textoVano(v);
    const [m, w] = [X((a + b) / 2), anchoTexto(t, H.vano)];
    return { o: [m - w / 2, m + w / 2], hacia: 0, pinta: (yy) => texto(t, m, yy, H.vano, { h: "centro" }) };
  });
  const filasN = enFilas([...nombres, ...deVigas]);
  filasN.forEach((f, i) => f.forEach((x) => x.pinta(yN + i * 3.8)));
  // Los ejes de los apoyos unen los nombres, las barras y las cotas
  for (const e of ejes) {
    linea("ejes", [X(e), yN - 0.8], [X(e), yCaras + SOBRE + H.barra + 0.5]);
    linea("ejes", [X(e), yCaras], [X(e), yPie]);
  }
  let yT = yN + (filasN.length - 1) * 3.8 + H.apoyo + 2.2;
  const anchoT = Math.max(W, 90);
  const cuesta = textoInclinado(p);
  const extra = [...(cuesta ? [cuesta] : []), ...(parte.i === 1 ? textoIguales(g, nombre) : [])].flatMap((t) => renglones(t, H.barra, anchoT));
  for (const t of [...extra].reverse()) {
    texto(t, 0, yT, H.barra);
    yT += H.barra + 1;
  }
  texto(`${g.primero.titulo ?? `Pórtico ${numero} · ${nombre(planta)}`}${parte.de > 1 ? ` (parte ${parte.i} de ${parte.de})` : ""}`, 0, yT + 0.4, H.titulo, { negrita: true });

  const caja = cajaPrimitivas(P, k);
  return { dibujo: { id: `portico-${planta}-${numero}${parte.de > 1 ? `-${parte.i}` : ""}`, primitivas: P, escala: ESCALA_PORTICOS, caja, x0: wa }, ancho: (caja[2] - caja[0]) / k, alto: (caja[3] - caja[1]) / k };
}

/** Las secciones que marca un pórtico (o una parte), en el orden de sus vanos y sin repetir. */
export function seccionesDe(x: PorticoNumerado, parte: ParteDibujo): SeccionPlano[] {
  const r = new Map<string, SeccionPlano>();
  for (const v of x.portico.vanos) {
    const m = (v.desde + v.hasta) / 2;
    const c = claveSeccion(x, v);
    if (c && m >= parte.vista[0] && m <= parte.vista[1] && !r.has(c)) r.set(c, { clave: c, g: v.geometria!, a: x.armados[v.clave]! });
  }
  return [...r.values()];
}
