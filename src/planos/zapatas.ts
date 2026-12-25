/**
 * Fase PL, PL4 (`docs/fem3d/planos.md` §13): el detalle de cada zapata, en planta y en sección, con sus
 * barras, y la sección de cada tramo de una zapata corrida. Las que son iguales en todo se dibujan una
 * vez. Las medidas son las del proyecto; las barras, las de `despieceZapatas.ts` y `despieceMuros.ts`.
 */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ObraProyecto } from "../agente/obra.ts";
import { DATOS_ARMADO, DIAMETROS, type ParrillaZapata } from "../comprobaciones/armado.ts";
import { vuelosDeTramo } from "../comprobaciones/armadoCorridas.ts";
import { caraCorta, carasMuro, type NombresCaras } from "../comprobaciones/carasMuro.ts";
import { getFyd } from "../comprobaciones/concreta/data/materials.ts";
import { computeAnchorage, fctmAdherencia } from "../comprobaciones/concreta/lib/calculations/rcSlabs.ts";
import { cruzaEspera, despieceCorrida, despieceMuro, geometriaCorrida, type Despiece, type PosicionDespiece } from "../comprobaciones/despieceMuros.ts";
import type { BarrasTramo } from "../comprobaciones/despiecePilares.ts";
import { despieceZapata } from "../comprobaciones/despieceZapatas.ts";
import type { ModeloFisico, Muro } from "../compilador/fisico.ts";
import { geometriaCombinada } from "../editor/combinadas.ts";
import { conMedidas, contornoDibujo, geometriaZapata } from "../editor/zapatas.ts";
import { contornoCorrida } from "../editor/zapatasCorridas.ts";
import { datosDespieceCorrida, datosDespieceMuro } from "../visor/datosDespiece.ts";
import { anchoTexto, type Dibujo, type OrigenPlano, type Vec2 } from "./dibujo.ts";
import { claveCorrida, claveZapata } from "./estado.ts";
import { renglones } from "./formato.ts";
import { Lienzo } from "./lienzo.ts";
import { textosBarras, type PilarDespiezado } from "./pilares.ts";

export interface Detalle {
  dibujo: Dibujo;
  /** mm. */
  ancho: number;
  alto: number;
}

/** Una barra de una zapata, y si va según x o según y. */
interface BarraZapata {
  dir: "x" | "y";
  cara: "inferior" | "superior";
  p: PosicionDespiece;
  /** mm. */
  separacion: number;
}

/** Una zapata en sus ejes: de (0, 0) a (x, y), m. */
export interface ZapataPlano {
  /** Las que son así. */
  ids: string[];
  /** «Zapata» o «Zapata combinada»… */
  que: string;
  x: number;
  y: number;
  h: number;
  /** Lo que nace en ella: su contorno y, si es un pilar, su eje y sus esperas. */
  encima: { nombre: string; anillos: Vec2[][]; eje: Vec2 | null; esperas: BarrasTramo[] }[];
  barras: BarraZapata[];
  despiece: Despiece;
  /** Sus ejes no son los de la planta: el giro de x, grados. */
  giro: number;
  /** Dónde está su (0, 0) en la planta, m (la de la primera, si hay varias iguales). */
  origen: Vec2;
  avisos: string[];
  piezas: string[];
  de: OrigenPlano;
}

const H = { titulo: 3.2, medidas: 2.2, texto: 1.8 } as const;
const cent = (x: number) => String(Math.round(x * 100 + 1e-6));
const mmACm = (x: number) => (x / 10).toFixed(1).replace(/\.0$/, "").replace(".", ",");
const metros = (x: number) => x.toFixed(2).replace(".", ",");
const patilla = (p: PosicionDespiece) => (p.forma.tramos.length > 1 ? ` (pat. ${[...new Set([p.forma.tramos[0]!, p.forma.tramos[p.forma.tramos.length - 1]!].filter((t) => t < Math.max(...p.forma.tramos)))].map(cent).join(" y ")})` : "");
export const textoPosicion = (p: PosicionDespiece, separacion?: number, conPatilla = true) => `${p.n}Ø${p.diametro}${separacion ? `c/${mmACm(separacion)}` : ""} L=${cent(p.largo)}${conPatilla ? patilla(p) : ""}`;

const fckDe = (f: ModeloFisico, obra: ObraProyecto | undefined, id: string | undefined): number => {
  const m = f.materiales.find((x) => x.id === (id ?? obra?.materiales?.zapatas));
  const n = /HA-?(\d+)/i.exec(id ?? obra?.materiales?.zapatas ?? "");
  return m?.tipo === "hormigon" ? m.fck : n ? Number(n[1]) : 25;
};

/** El recubrimiento de la cimentación y el anclaje básico de cada diámetro en su parrilla de abajo. */
export function datosCimentacion(f: ModeloFisico, obra: ObraProyecto | undefined, material: string | undefined): { recubrimiento: number; anclajes: Record<number, number> } {
  const d = { ...DATOS_ARMADO, ...obra?.armado };
  const [fyd, fctm] = [getFyd(d.fyk), fctmAdherencia(fckDe(f, obra, material))];
  return { recubrimiento: d.recubrimientoZapatas, anclajes: Object.fromEntries(DIAMETROS.map((o) => [o, computeAnchorage(o, fctm, fyd, "inf", 500).lb_rqd / 1000])) };
}

/** Las zapatas de una planta con sus medidas y su parrilla: las aisladas, las combinadas y las comunes de un muro. */
export function zapatasPlano(f: ModeloFisico, armado: ArmadoProyecto | undefined, obra: ObraProyecto | undefined, pilares: ReadonlyMap<string, PilarDespiezado>): { zapatas: ZapataPlano[]; sin: string[] } {
  const zapatas: ZapataPlano[] = [];
  const sin: string[] = [];
  const poner = (z: Omit<ZapataPlano, "barras" | "despiece" | "avisos"> & { parrillas: { inferior?: Partial<ParrillaZapata>; superior?: Partial<ParrillaZapata> }; material: string | undefined }) => {
    const { parrillas, material, ...resto } = z;
    const us = z.encima.flatMap((e) => e.anillos.flat());
    const v = (i: 0 | 1, largo: number): [number, number] => [Math.max(0, Math.min(...us.map((q) => q[i]))), Math.max(0, largo - Math.max(...us.map((q) => q[i])))];
    const despiece = despieceZapata({ x: z.x, y: z.y, h: z.h, vuelosX: v(0, z.x), vuelosY: v(1, z.y) }, parrillas, datosCimentacion(f, obra, material));
    const barras = despiece.posiciones.map((p): BarraZapata => {
      const [cara, dir] = p.origen.split(".") as ["inferior" | "superior", "x" | "y"];
      return { cara, dir, p, separacion: parrillas[cara]![dir]!.separacion };
    });
    zapatas.push({ ...resto, barras, despiece, avisos: despiece.avisos });
  };
  /** El anillo de un pilar en los ejes de su zapata. */
  const rect = (cx: number, cy: number, circular: boolean, m: (q: Vec2) => Vec2): Vec2[] => (circular ? Array.from({ length: 24 }, (_, i) => m([(cx / 2) * Math.cos((i * Math.PI) / 12), (cx / 2) * Math.sin((i * Math.PI) / 12)])) : ([[-cx / 2, -cy / 2], [cx / 2, -cy / 2], [cx / 2, cy / 2], [-cx / 2, cy / 2]] as Vec2[]).map(m));
  const giro = (g: number): ((q: readonly number[]) => Vec2) => {
    const [c, s] = [Math.cos((g * Math.PI) / 180), Math.sin((g * Math.PI) / 180)];
    return (q) => [c * q[0]! - s * q[1]!, s * q[0]! + c * q[1]!];
  };
  const mas = (a: readonly number[], b: Vec2): Vec2 => [a[0]! + b[0], a[1]! + b[1]];
  for (const id of Object.keys(armado?.zapatas ?? {}).sort(comoNumeros)) {
    const z = armado!.zapatas![id]!;
    const g = geometriaZapata(f, id);
    if (!g) continue;
    if (!conMedidas(z) || !z.inferior) {
      sin.push(`zapata de ${id}`);
      continue;
    }
    const aLocal = giro(-g.giro);
    const c = contornoDibujo(g, z).contorno.map((q) => aLocal([q[0] - g.punto[0], q[1] - g.punto[1]]));
    const [x0, y0] = [Math.min(...c.map((q) => q[0])), Math.min(...c.map((q) => q[1]))];
    poner({ ids: [id], que: "Zapata", x: z.B, y: z.L, h: z.h, giro: g.giro, origen: mas(g.punto, giro(g.giro)([x0, y0])), encima: [{ nombre: id, anillos: [rect(g.cx, g.cy, g.circular, (q) => [q[0] - x0, q[1] - y0])], eje: [-x0, -y0], esperas: pilares.get(id)?.despiece.esperas ?? [] }], parrillas: { inferior: z.inferior, ...(z.superior ? { superior: z.superior } : {}) }, material: z.material, piezas: [claveZapata(id)], de: { tipo: "armado", de: "zapatas", partes: [{ pieza: id, clave: id }] } });
  }
  for (const id of Object.keys(armado?.zapatasCombinadas ?? {}).sort(comoNumeros)) {
    const z = armado!.zapatasCombinadas![id]!;
    const g = geometriaCombinada(f, id, z);
    if (!g) continue;
    if (g.provisional || !z.inferior) {
      sin.push(`zapata combinada ${id}`);
      continue;
    }
    const aLocal = giro(-g.eje.angulo);
    const L = (q: readonly number[]) => aLocal([q[0]! - g.eje.origen[0], q[1]! - g.eje.origen[1]]);
    const c = g.contorno.map(L);
    const [x0, y0] = [Math.min(...c.map((q) => q[0])), Math.min(...c.map((q) => q[1]))];
    const encima = z.pilares.map((p) => {
      const q = geometriaZapata(f, p)!;
      const e = L(q.punto);
      const suyo = giro(q.giro - g.eje.angulo);
      return { nombre: p, anillos: [rect(q.cx, q.cy, q.circular, (v) => { const w = suyo(v); return [w[0] + e[0] - x0, w[1] + e[1] - y0]; })], eje: [e[0] - x0, e[1] - y0] as Vec2, esperas: pilares.get(p)?.despiece.esperas ?? [] };
    });
    poner({ ids: [id], que: "Zapata combinada", x: g.L, y: g.B, h: z.h!, giro: g.eje.angulo, origen: mas(g.eje.origen, giro(g.eje.angulo)([x0, y0])), encima, parrillas: { inferior: z.inferior, ...(z.superior ? { superior: { x: z.superior } } : {}) }, material: z.material, piezas: [claveZapata(id)], de: { tipo: "armado", de: "zapatas", partes: [{ pieza: id, clave: `ZC:${id}` }] } });
  }
  for (const id of Object.keys(armado?.zapatasCorridas ?? {}).sort(comoNumeros)) {
    const z = armado!.zapatasCorridas![id]!;
    const w = (f.muros ?? []).find((m) => m.id === id);
    if (!z.comun || !w) continue;
    const c = contornoCorrida(w, z);
    if (c.provisional || !c.comun || !z.inferior) {
      sin.push(`zapata común de ${id}`);
      continue;
    }
    const a = c.anillos[0] as Vec2[];
    const largo = (i: number) => Math.hypot(a[(i + 1) % 4]![0] - a[i]![0], a[(i + 1) % 4]![1] - a[i]![1]);
    const [X, Y] = [largo(0), largo(1)];
    const delMuro = (Math.atan2(a[1]![1] - a[0]![1], a[1]![0] - a[0]![0]) * 180) / Math.PI;
    // Se dibuja como va en la planta; si está girada, según su lado más cercano a la horizontal
    const vueltas = Math.round(delMuro / 90);
    const g = delMuro - 90 * vueltas;
    const alReves = vueltas % 2 !== 0;
    const aLocal = giro(-g);
    const [x0, y0] = [Math.min(...a.map((q) => aLocal(q)[0])), Math.min(...a.map((q) => aLocal(q)[1]))];
    const L = (q: readonly number[]): Vec2 => {
      const v = aLocal([q[0]!, q[1]!]);
      return [v[0] - x0, v[1] - y0];
    };
    const banda = bandaMuro(w);
    const inf = z.inferior;
    const des = datosDespieceCorrida(f, id, armado!.zapatasCorridas, obra?.armado, z.material ?? obra?.materiales?.zapatas, { Lu: X, Ln: Y, vuelo: z.comun.vuelo! });
    const despiece = des ? despieceCorrida(geometriaCorrida(des.base, z), z, des.datos) : { posiciones: [], medicion: [], acero: { porDiametro: [], total: 0 }, avisos: [] };
    const suDir = (d: "x" | "y"): "x" | "y" => (alReves ? (d === "x" ? "y" : "x") : d);
    const barras = despiece.posiciones.flatMap((p): BarraZapata[] => {
      // Cuadrada, las de arriba son iguales en las dos direcciones y vienen juntas
      if (p.papel === "superior" && Math.abs(X - Y) < 5e-3) return (["x", "y"] as const).map((dir) => ({ cara: "superior", dir, p: { ...p, n: p.n / 2 }, separacion: z.superior!.separacion }));
      const recto = Math.max(...p.forma.tramos);
      const dir = Math.abs(recto - (X - 0.1)) < Math.abs(recto - (Y - 0.1)) || p.papel === "longitudinal" ? "x" : "y";
      return [{ cara: p.papel === "superior" ? "superior" : "inferior", dir: suDir(p.papel === "transversal" ? "y" : dir), p, separacion: (p.papel === "superior" ? z.superior! : p.papel === "longitudinal" ? inf.longitudinal : inf.transversal).separacion }];
    });
    zapatas.push({ ids: [id], que: "Zapata común del muro", x: alReves ? Y : X, y: alReves ? X : Y, h: z.h!, giro: g, origen: giro(g)([x0, y0]), encima: [{ nombre: id, anillos: banda.map((b) => b.map(L)), eje: null, esperas: [] }], barras, despiece, avisos: despiece.avisos, piezas: [claveCorrida(id)], de: { tipo: "armado", de: "zapatas", partes: [{ pieza: id, clave: `ZK:${id}` }] } });
  }
  return { zapatas, sin };
}

/** La huella de un muro: sus dos caras, unidas a inglete en los quiebros (con dos anillos si se cierra). */
export function bandaMuro(w: Pick<Muro, "puntos" | "espesor">): Vec2[][] {
  const ps = w.puntos.map((q) => [q[0]!, q[1]!] as Vec2);
  const cerrado = ps.length > 3 && Math.hypot(ps[0]![0] - ps[ps.length - 1]![0], ps[0]![1] - ps[ps.length - 1]![1]) < 1e-6;
  const xs = cerrado ? ps.slice(0, -1) : ps;
  const n = xs.length;
  const lado = (s: number): Vec2[] =>
    xs.map((p, i) => {
      const [a, b] = [i > 0 || cerrado ? xs[(i - 1 + n) % n]! : null, i < n - 1 || cerrado ? xs[(i + 1) % n]! : null];
      const u = (q: Vec2, r: Vec2): Vec2 => {
        const l = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1;
        return [(r[0] - q[0]) / l, (r[1] - q[1]) / l];
      };
      const [ua, ub] = [a ? u(a, p) : u(p, b!), b ? u(p, b) : u(a!, p)];
      const c = 1 + ua[0] * ub[0] + ua[1] * ub[1];
      const e = (s * w.espesor) / 2 / Math.max(c, 0.2);
      return [p[0] - (ua[1] + ub[1]) * e, p[1] + (ua[0] + ub[0]) * e];
    });
  return cerrado ? [lado(1), lado(-1)] : [[...lado(1), ...lado(-1).reverse()]];
}

/** P2 antes que P10. */
export const comoNumeros = (a: string, b: string): number => a.localeCompare(b, "es", { numeric: true });

/** Las que son iguales en todo (medidas, sitio del pilar, barras y esperas), juntas en la primera. */
export function agruparZapatas(zs: readonly ZapataPlano[]): ZapataPlano[] {
  const r = new Map<string, ZapataPlano>();
  const c = (x: number) => Math.round(x * 1000);
  for (const z of zs) {
    const clave = JSON.stringify([z.que, c(z.x), c(z.y), c(z.h), z.encima.map((e) => [e.anillos.map((a) => a.map((q) => q.map(c))), textosBarras(e.esperas)]), z.barras.map((b) => [b.dir, b.cara, textoPosicion(b.p, b.separacion)])]);
    const ya = r.get(clave);
    if (!ya) r.set(clave, { ...z, ids: [...z.ids], piezas: [...z.piezas], avisos: [...z.avisos] });
    else {
      ya.ids.push(...z.ids);
      ya.piezas.push(...z.piezas);
      if (Math.abs(z.giro - ya.giro) > 1e-6) ya.giro = NaN;
      if (ya.de.tipo === "armado" && z.de.tipo === "armado") ya.de = { ...ya.de, partes: [...ya.de.partes, ...z.de.partes] };
    }
  }
  return [...r.values()];
}

/** El detalle de una zapata: su planta y, debajo, su sección a lo largo de x. */
export function detalleZapata(z: ZapataPlano, escala: number): Detalle {
  const l = new Lienzo(escala);
  const [X, Y, h] = [l.mm(z.x), l.mm(z.y), l.mm(z.h)];
  const rec = Math.max(l.mm(0.05), 1);
  const IZQ = 11;
  // ─── El título ───
  const titulo = `${z.que}${z.que === "Zapata" ? (z.ids.length > 1 ? "s de" : " de") : ""} ${z.ids.join(" = ")}`;
  const ancho = Math.max(X + 14, 62);
  let v = 0;
  for (const t of renglones(titulo, H.titulo, ancho, true)) {
    l.texto(t, 0, v, H.titulo, { negrita: true });
    v += H.titulo + 1.4;
  }
  l.texto(`${metros(z.x)} × ${metros(z.y)}, canto ${metros(z.h)} m`, 0, v, H.medidas);
  v += H.medidas + 3;
  // ─── La planta (y hacia arriba) ───
  const V0 = v + Y;
  const p = (x: number, y: number): [number, number] => [IZQ + l.mm(x), V0 - l.mm(y)];
  l.rect("forjados", IZQ, V0 - Y, X, Y);
  for (const e of z.encima) {
    for (const a of e.anillos) l.linea(e.eje ? "pilares" : "muros", a.map((q) => p(q[0], q[1])), true);
    l.rayado(e.anillos.map((a) => a.map((q) => p(q[0], q[1]))));
  }
  const cajas = z.encima.flatMap((e) => e.anillos.map((a) => [Math.min(...a.map((q) => q[0])), Math.min(...a.map((q) => q[1])), Math.max(...a.map((q) => q[0])), Math.max(...a.map((q) => q[1]))] as const));
  /** El sitio de una barra a lo ancho (fracción), donde ni ella ni su rótulo pisen lo que nace en la zapata. */
  const sitio = (i: 0 | 1, largo: number) => {
    const [m, a] = [4.5 * l.k, 1.5 * l.k];
    return [0.2, 0.8, 0.12, 0.88, 0.3, 0.7, 0.5].find((t) => cajas.every((c) => (i === 1 ? t * largo + m < c[1] || t * largo - a > c[3] : t * largo + a < c[0] || t * largo - m > c[2]))) ?? 0.2;
  };
  const inferiores = (dir: "x" | "y") => z.barras.filter((b) => b.cara === "inferior" && b.dir === dir);
  const textoInferior = (dir: "x" | "y") => inferiores(dir).map((q) => textoPosicion(q.p, q.separacion)).join(" + ");
  // En una zapata pequeña los rótulos no caben sobre sus barras: van debajo de la sección
  const [wx, wy] = [anchoTexto(textoInferior("x"), H.texto), anchoTexto(textoInferior("y"), H.texto)];
  const [yx, xy] = [V0 - sitio(1, z.y) * Y, IZQ + sitio(0, z.x) * X];
  const cajaX = [IZQ + X * 0.56 - wx / 2, IZQ + X * 0.56 + wx / 2, yx - 3.2, yx] as const;
  const cajaY = [xy - 3.2, xy, V0 - Y * 0.56 - wy / 2, V0 - Y * 0.56 + wy / 2] as const;
  const dentro = cajaX[0] > IZQ + 1 && cajaX[1] < IZQ + X * 0.93 - 1 && cajaY[2] > V0 - Y * 0.93 + 1 && cajaY[3] < V0 - 1 && (cajaX[0] > cajaY[1] + 0.6 || cajaX[1] < cajaY[0] - 0.6 || cajaX[2] > cajaY[3] + 0.6 || cajaX[3] < cajaY[2] - 0.6);
  l.marcar(z.de, () => {
    for (const dir of ["x", "y"] as const) {
      const [b] = inferiores(dir);
      if (!b) continue;
      const t = textoInferior(dir);
      // Las patillas, abatidas
      const pats = patillasDe(b.p).map((q) => l.mm(q));
      if (dir === "x") {
        const y = V0 - sitio(1, z.y) * Y;
        l.linea("armadura", [...(pats[0]! > 0 ? [[IZQ + rec, y - pats[0]!] as [number, number]] : []), [IZQ + rec, y], [IZQ + X - rec, y], ...(pats[1]! > 0 ? [[IZQ + X - rec, y - pats[1]!] as [number, number]] : [])]);
        const r = IZQ + X * 0.93;
        l.linea("reparto", [[r, V0 - rec], [r, V0 - Y + rec]]);
        for (const q of [V0 - rec, V0 - Y + rec]) l.linea("reparto", [[r - 1, q], [r + 1, q]]);
        l.circulo("reparto", r, y, 0.6);
        if (dentro) l.texto(t, IZQ + X * 0.56, y - 0.8, H.texto, { h: "centro", v: "base" });
      } else {
        const x = IZQ + sitio(0, z.x) * X;
        l.linea("armadura", [...(pats[0]! > 0 ? [[x + pats[0]!, V0 - rec] as [number, number]] : []), [x, V0 - rec], [x, V0 - Y + rec], ...(pats[1]! > 0 ? [[x + pats[1]!, V0 - Y + rec] as [number, number]] : [])]);
        const r = V0 - Y * 0.93;
        l.linea("reparto", [[IZQ + rec, r], [IZQ + X - rec, r]]);
        for (const q of [IZQ + rec, IZQ + X - rec]) l.linea("reparto", [[q, r - 1], [q, r + 1]]);
        l.circulo("reparto", x, r, 0.6);
        if (dentro) l.texto(t, x - 0.8, V0 - Y * 0.56, H.texto, { h: "centro", v: "base", giro: 90 });
      }
    }
  });
  // ─── Sus cotas: el total y, si algún eje no va en medio, los ejes ───
  const ejes = (i: 0 | 1, largo: number) => {
    const es = [...new Set(z.encima.flatMap((e) => (e.eje ? [Math.round(e.eje[i] * 1000) / 1000] : [])))].sort((a, b) => a - b);
    return es.length === 1 && Math.abs(es[0]! - largo / 2) < 1e-3 ? [] : es;
  };
  const cadena = (i: 0 | 1, largo: number) => {
    const cortes = [0, ...ejes(i, largo), largo].filter((c, j, xs) => j === 0 || c - xs[j - 1]! > 5e-4);
    const filas = cortes.length > 2 ? [cortes, [0, largo]] : [cortes];
    filas.forEach((c, f) => {
      const d = 4.4 + f * 4.2;
      for (let j = 1; j < c.length; j++) {
        const [a, b] = [c[j - 1]!, c[j]!];
        if (i === 0) l.cota(p(a, 0), p(b, 0), [IZQ, V0 + d], metros(b - a));
        else l.cota(p(0, a), p(0, b), [IZQ - d, V0], metros(b - a));
      }
    });
    return 4.4 + (filas.length - 1) * 4.2;
  };
  const bajo = cadena(0, z.x);
  cadena(1, z.y);
  // ─── La sección ───
  const conEsperas = z.encima.filter((e) => e.eje && e.esperas.length);
  const alto = Math.min(26, Math.max(9, ...conEsperas.map((e) => l.mm(Math.max(...e.esperas.map((b) => rectoDe(b))) - z.h) + 3)));
  const S0 = V0 + bajo + 5 + alto;
  l.linea("forjados", [[IZQ, S0], [IZQ, S0 + h], [IZQ + X, S0 + h], [IZQ + X, S0]], true);
  for (const e of z.encima)
    for (const [a, b] of e.eje ? [[Math.min(...e.anillos[0]!.map((q) => q[0])), Math.max(...e.anillos[0]!.map((q) => q[0]))] as const] : cortesMuro(e.anillos, z.y / 2)) {
      const [u0, u1] = [IZQ + l.mm(a), IZQ + l.mm(b)];
      const arriba = e.eje ? S0 - alto : S0 - 9;
      l.linea(e.eje ? "pilares" : "muros", [[u0, S0], [u0, arriba]]);
      l.linea(e.eje ? "pilares" : "muros", [[u1, S0], [u1, arriba]]);
      l.rotura(u0, u1, arriba);
      const x = e.esperas[0];
      if (!x) continue;
      // Las dos esperas de los lados, de la parrilla a su solape
      const pat = x.patilla ? l.mm(x.patilla) : 0;
      const cima = Math.max(arriba + 1.5, S0 + h - rec - l.mm(rectoDe(x)));
      for (const [u, s] of [[u0 + Math.max(l.mm(0.04), 0.8), -1], [u1 - Math.max(l.mm(0.04), 0.8), 1]] as const) l.linea("armadura", [...(pat ? [[u + s * pat, S0 + h - rec - 0.7] as [number, number]] : []), [u, S0 + h - rec - 0.7], [u, cima]]);
      textosBarras(e.esperas).forEach((t, i) => l.texto(`${i ? "" : "Esperas "}${t}`, u1 + 1.5, arriba + 1 + i * 2.9, H.texto));
    }
  const bx = z.barras.filter((b) => b.dir === "x");
  const by = z.barras.filter((b) => b.dir === "y");
  l.marcar(z.de, () => {
    for (const b of bx) {
      const inf = b.cara === "inferior";
      const y = inf ? S0 + h - rec : S0 + rec;
      const pats = patillasDe(b.p).map((q) => l.mm(q) * (inf ? -1 : 1));
      l.linea("armadura", [...(pats[0] ? [[IZQ + rec, y + pats[0]] as [number, number]] : []), [IZQ + rec, y], [IZQ + X - rec, y], ...(pats[1] ? [[IZQ + X - rec, y + pats[1]] as [number, number]] : [])]);
    }
    for (const b of by) {
      const y = b.cara === "inferior" ? S0 + h - rec - 0.9 : S0 + rec + 0.9;
      const n = Math.max(2, Math.ceil((z.x - 0.1) / (b.separacion / 1000) - 1e-9) + 1);
      for (let i = 0; i < n; i++) l.punto(IZQ + rec + 0.8 + ((X - 2 * rec - 1.6) * i) / (n - 1), y, b.p.diametro);
    }
  });
  l.cota([IZQ, S0], [IZQ, S0 + h], [IZQ - 4.4, S0], metros(z.h));
  let y = S0 + h + 2.4;
  const sup = z.barras.filter((b) => b.cara === "superior");
  l.marcar(z.de, () => {
    if (!dentro)
      for (const dir of ["x", "y"] as const) {
        if (!inferiores(dir).length) continue;
        l.texto(`Inferior según ${dir}: ${textoInferior(dir)}`, IZQ, y, H.texto);
        y += 2.9;
      }
    for (const b of sup) {
      l.texto(`Superior según ${b.dir}: ${textoPosicion(b.p, b.separacion)}`, IZQ, y, H.texto);
      y += 2.9;
    }
  });
  if (Number.isNaN(z.giro)) l.texto("Cada una, girada con su pilar", IZQ, y, H.texto);
  else if (Math.abs(z.giro % 180) > 0.01) l.texto(`Girada ${z.giro.toFixed(1).replace(/\.0$/, "").replace(".", ",")}° en la planta`, IZQ, y, H.texto);
  return l.dibujo(`zapata-${z.ids[0]}`);
}

/** Las patillas de una barra: [la del inicio, la del final], m. */
function patillasDe(p: PosicionDespiece): [number, number] {
  const t = p.forma.tramos;
  if (t.length === 1) return [0, 0];
  if (t.length >= 3) return [t[0]!, t[t.length - 1]!];
  return t[0]! < t[1]! ? [t[0]!, 0] : [0, t[1]!];
}
const rectoDe = (b: BarrasTramo) => Math.max(...b.forma.tramos);

/** Los trozos [a, b] de una banda de muro que corta la recta y = c. */
function cortesMuro(anillos: readonly (readonly Vec2[])[], c: number): [number, number][] {
  const xs = anillos
    .flatMap((a) => a.flatMap((q, i) => {
      const r = a[(i + 1) % a.length]!;
      return q[1] <= c !== r[1] <= c ? [q[0] + ((c - q[1]) * (r[0] - q[0])) / (r[1] - q[1])] : [];
    }))
    .sort((a, b) => a - b);
  return xs.flatMap((x, i) => (i % 2 ? [] : xs[i + 1] !== undefined ? [[x, xs[i + 1]!] as [number, number]] : []));
}

// ─── Las corridas ───────────────────────────────────────────────────────────────────────────

/** La sección de unos tramos iguales de una zapata corrida, vista en el sentido del muro. */
export interface SeccionCorrida {
  muro: string;
  tramos: number[];
  /** Cuántos tiene el muro. */
  de: number;
  t: number;
  vi: number;
  vd: number;
  h: number;
  transversal?: { p: PosicionDespiece; separacion: number };
  longitudinal?: { diametro: number; separacion: number; n: number };
  superior?: { diametro: number; separacion: number; n: number };
  /** Las esperas del muro, por su cara. */
  esperas: { cara: "izquierda" | "derecha"; p: PosicionDespiece; separacion: number }[];
  /** Cómo se llaman sus caras: la de tierras, la interior… */
  caras: NombresCaras;
  origen: OrigenPlano;
}

export interface CorridaPlano {
  muro: string;
  secciones: SeccionCorrida[];
  despiece: Despiece;
}

export function corridasPlano(f: ModeloFisico, armado: ArmadoProyecto | undefined, obra: ObraProyecto | undefined): { corridas: CorridaPlano[]; sin: string[] } {
  const corridas: CorridaPlano[] = [];
  const sin: string[] = [];
  for (const id of Object.keys(armado?.zapatasCorridas ?? {}).sort(comoNumeros)) {
    const z = armado!.zapatasCorridas![id]!;
    const w = (f.muros ?? []).find((m) => m.id === id);
    if (!w || z.comun) continue;
    const c = contornoCorrida(w, z);
    const des = datosDespieceCorrida(f, id, armado!.zapatasCorridas, obra?.armado, z.material ?? obra?.materiales?.zapatas);
    if (c.provisional || !des || z.h === undefined || !z.inferior) {
      sin.push(`zapata corrida de ${id}`);
      continue;
    }
    const despiece = despieceCorrida(geometriaCorrida(des.base, z), z, des.datos);
    const dm = datosDespieceMuro(f, id, armado!.zapatasCorridas, obra?.armado);
    const am = armado?.muros?.[id];
    const esperas = dm && am ? despieceMuro(dm.geometria, am, dm.datos).posiciones.filter((p) => p.papel === "espera").map((p) => {
      const cara = p.origen.endsWith("izquierda") ? ("izquierda" as const) : ("derecha" as const);
      return { cara, p, separacion: am.vertical[cara].separacion };
    }) : [];
    const n = des.base.largos.length;
    const de: SeccionCorrida[] = [];
    for (let i = 0; i < n; i++) {
      const v = vuelosDeTramo(z, i);
      const [vi, vd] = [v.izquierda ?? 0, v.derecha ?? 0];
      const ya = de.find((s) => Math.abs(s.vi - vi) < 1e-6 && Math.abs(s.vd - vd) < 1e-6);
      if (ya) {
        ya.tramos.push(i + 1);
        continue;
      }
      const suya = despiece.posiciones.find((p) => p.papel === "transversal" && (n === 1 || p.que.includes(`tramo ${i + 1} `)));
      const B = w.espesor + vi + vd;
      const cuantas = (s: number) => Math.ceil((B - 2 * (des.datos.recubrimiento / 1000)) / (s / 1000) - 1e-9) + 1;
      const lg = z.inferior.longitudinal;
      de.push({ muro: id, caras: carasMuro(f, w), tramos: [i + 1], de: n, t: w.espesor, vi, vd, h: z.h, ...(suya ? { transversal: { p: suya, separacion: z.inferior.transversal.separacion } } : {}), longitudinal: { ...lg, n: cuantas(lg.separacion) }, ...(z.superior ? { superior: { ...z.superior, n: cuantas(z.superior.separacion) } } : {}), esperas, origen: { tipo: "armado", de: "zapatas", partes: [{ pieza: id, clave: `ZK:${id}` }] } });
    }
    corridas.push({ muro: id, secciones: de, despiece });
  }
  return { corridas, sin };
}

export function detalleCorrida(s: SeccionCorrida, escala: number): Detalle {
  const l = new Lienzo(escala);
  const B = s.vi + s.t + s.vd;
  const [W, h] = [l.mm(B), l.mm(s.h)];
  const rec = Math.max(l.mm(0.05), 1);
  const IZQ = 11;
  let v = 0;
  const lista = s.tramos.length > 1 ? `${s.tramos.slice(0, -1).join(", ")} y ${s.tramos[s.tramos.length - 1]}` : String(s.tramos[0]);
  for (const t of renglones(`Zapata del muro ${s.muro}${s.de > 1 ? `, ${s.tramos.length === s.de ? "todos los tramos" : `${s.tramos.length > 1 ? "tramos" : "tramo"} ${lista}`}` : ""}`, H.titulo, Math.max(W + 14, 72), true)) {
    l.texto(t, 0, v, H.titulo, { negrita: true });
    v += H.titulo + 1.4;
  }
  l.texto(`Ancho ${metros(B)}, canto ${metros(s.h)} m`, 0, v, H.medidas);
  v += H.medidas + 3;
  const alto = Math.min(30, Math.max(12, ...s.esperas.map((e) => l.mm(Math.max(...e.p.forma.tramos) - s.h) + 3)));
  const S0 = v + alto;
  const [m0, m1] = [IZQ + l.mm(s.vi), IZQ + l.mm(s.vi + s.t)];
  l.rect("forjados", IZQ, S0, W, h);
  l.linea("muros", [[m0, S0], [m0, S0 - alto]]);
  l.linea("muros", [[m1, S0], [m1, S0 - alto]]);
  l.rotura(m0, m1, S0 - alto);
  if (s.vi > 0.02 || s.vd > 0.02) {
    l.texto(caraCorta(s.caras.izquierda), m0 - 1.2, S0 - alto + 0.6, H.texto, { h: "derecha" });
    l.texto(caraCorta(s.caras.derecha), m1 + 1.2, S0 - alto + 0.6, H.texto);
  }
  for (const e of s.esperas) {
    const izq = e.cara === "izquierda";
    const u = izq ? m0 + Math.max(l.mm(0.04), 0.8) : m1 - Math.max(l.mm(0.04), 0.8);
    const [recto, pat] = [Math.max(...e.p.forma.tramos), e.p.forma.tramos.length > 1 ? Math.min(...e.p.forma.tramos) : 0];
    // Al pie, hacia el lado de la otra cara si cabe: al cruzarse, una por encima de la otra
    const cruza = cruzaEspera(pat, s.t, izq ? s.vd : s.vi, { muro: 0.04, zapata: 0.05 });
    const pie = S0 + h - rec - (izq ? 1.6 : 2.4);
    l.linea("armadura", [...(pat ? [[u + (izq === cruza ? 1 : -1) * l.mm(pat), pie] as [number, number]] : []), [u, pie], [u, Math.max(S0 - alto + 1.5, S0 + h - rec - l.mm(recto))]]);
  }
  l.marcar(s.origen, () => {
    if (s.transversal) {
      const pats = patillasDe(s.transversal.p);
      // La mayor, en el vuelo menor (el que no ancla recto)
      const [a, b] = s.vi <= s.vd ? [Math.max(...pats), Math.min(...pats)] : [Math.min(...pats), Math.max(...pats)];
      const y = S0 + h - rec;
      l.linea("armadura", [...(a > 0 ? [[IZQ + rec, y - l.mm(a)] as [number, number]] : []), [IZQ + rec, y], [IZQ + W - rec, y], ...(b > 0 ? [[IZQ + W - rec, y - l.mm(b)] as [number, number]] : [])]);
    }
    const puntos = (x: { diametro: number; n: number }, y: number) => {
      for (let i = 0; i < x.n; i++) l.punto(IZQ + rec + 0.8 + ((W - 2 * rec - 1.6) * i) / Math.max(1, x.n - 1), y, x.diametro);
    };
    if (s.longitudinal) puntos(s.longitudinal, S0 + h - rec - 0.9);
    if (s.superior) puntos(s.superior, S0 + rec);
  });
  const cortes = [0, s.vi, s.vi + s.t, B].filter((x, i, xs) => i === 0 || x - xs[i - 1]! > 5e-4);
  for (let i = 1; i < cortes.length; i++) l.cota([IZQ + l.mm(cortes[i - 1]!), S0 + h], [IZQ + l.mm(cortes[i]!), S0 + h], [IZQ, S0 + h + 4.4], metros(cortes[i]! - cortes[i - 1]!));
  l.cota([IZQ, S0], [IZQ, S0 + h], [IZQ - 4.4, S0], metros(s.h));
  let y = S0 + h + 7;
  l.marcar(s.origen, () => {
    const lineas = [
      ...(s.transversal ? [`Transversal Ø${s.transversal.p.diametro}c/${mmACm(s.transversal.separacion)} L=${cent(s.transversal.p.largo)}${patilla(s.transversal.p)}`] : []),
      ...(s.longitudinal ? [`Longitudinal ${s.longitudinal.n}Ø${s.longitudinal.diametro}`] : []),
      ...(s.superior ? [`Superior, a lo largo, ${s.superior.n}Ø${s.superior.diametro}`] : []),
    ];
    for (const t of lineas) {
      l.texto(t, IZQ, y, H.texto);
      y += 2.9;
    }
  });
  const es = s.esperas.map((e) => `Ø${e.p.diametro}c/${mmACm(e.separacion)} L=${cent(e.p.largo)}${patilla(e.p)}`);
  for (const t of es.length === 2 && es[0] === es[1] ? [`Esperas ${es[0]} en cada cara`] : s.esperas.map((e, i) => `Esperas, cara ${s.caras[e.cara]}, ${es[i]}`)) {
    l.texto(t, IZQ, y, H.texto);
    y += 2.9;
  }
  return l.dibujo(`corrida-${s.muro}-${s.tramos[0]}`);
}
