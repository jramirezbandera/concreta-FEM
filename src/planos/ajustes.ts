/**
 * Fase PL, PL5 (`docs/fem3d/planos.md` §14.3): lo que el usuario retoca a mano en los planos y se
 * conserva al rehacerlos: los rótulos, las cotas, las vistas y los cuadros que mueve y las láminas que
 * quita. Se guarda en `planos` del proyecto, fuera de la huella. (Pasar una vista a otra lámina, en
 * `hojas.ts`: cambia también sus cuadros y su título.)
 *
 * Un rótulo se nombra por lo que rotula (una pieza, un refuerzo, unas barras), no por su sitio ni su
 * texto: si la pieza sigue, sigue movido; si desaparece, no pasa nada. Una cota, por los dos puntos que
 * acota; una vista, por su dibujo; un cuadro, por su lámina y su título. Puro.
 */
import type { PlanosProyecto } from "./datos.ts";
import { cajaPrimitivas, enPapel, esquinasTexto, mPorMm, partesCota, type Caja, type CotaPlano, type Dibujo, type Lamina, type Primitiva, type TextoPlano, type Vec2, type Ventana } from "./dibujo.ts";
import { mover as desplazar } from "./formato.ts";
import { claveVista } from "./hojas.ts";
import { claveOrigen } from "./zonas.ts";

/** Lo que puede separar dos textos seguidos de la misma pieza para ser un solo rótulo, y desde cuándo lleva una línea a su sitio, mm. */
const MISMO = 4;
const CON_LINEA = 7;

/** Lo que ocupan unos textos con un margen, mm: [x0, y0, x1, y1]. */
function cajaDe(ts: readonly TextoPlano[], k: number, margen: number): Caja {
  const e = ts.flatMap((t) => esquinasTexto(t, k, margen));
  const [xs, ys] = [e.map((q) => q[0]), e.map((q) => q[1])];
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** Los rótulos de un dibujo: sus textos, juntos los que van seguidos y son de lo mismo. */
export function rotulosDibujo(d: Dibujo, ambito: string): Map<string, TextoPlano[]> {
  const k = mPorMm(d.escala);
  const r = new Map<string, TextoPlano[]>();
  const veces = new Map<string, number>();
  let clave = "";
  let ultimo = null as { de: string; caja: Caja } | null;
  for (const p of d.primitivas) {
    if (p.tipo !== "texto" || !p.de) continue;
    const de = claveOrigen(p.de);
    const caja = cajaDe([p], k, 0);
    const u = ultimo?.caja;
    if (ultimo?.de !== de || !u || Math.max(caja[0] - u[2], u[0] - caja[2], caja[1] - u[3], u[1] - caja[3]) > MISMO * k) {
      const n = veces.get(de) ?? 0;
      veces.set(de, n + 1);
      clave = `${ambito}|${de}${n ? `|${n + 1}` : ""}`;
      r.set(clave, []);
    }
    r.get(clave)!.push(p);
    ultimo = { de, caja };
  }
  return r;
}

const centro = (ts: readonly TextoPlano[], k: number): Vec2 => {
  const [x0, y0, x1, y1] = cajaDe(ts, k, 0);
  return [(x0 + x1) / 2, (y0 + y1) / 2];
};

/** El punto del borde de un rótulo que mira hacia `q`. */
function borde(ts: readonly TextoPlano[], k: number, q: Vec2): Vec2 {
  const [x0, y0, x1, y1] = cajaDe(ts, k, 0.6);
  return [Math.max(x0, Math.min(x1, q[0])), Math.max(y0, Math.min(y1, q[1]))];
}

/** Los recuadros de un rótulo (el del número de un pórtico): las líneas cerradas y pequeñas de lo mismo que rodean uno de sus textos. */
function recuadros(d: Dibujo, ts: readonly TextoPlano[], k: number): [Primitiva, Primitiva & { tipo: "linea" }][] {
  const de = claveOrigen(ts[0]!.de!);
  const centros = ts.map((t) => centro([t], k));
  return d.primitivas.flatMap((p): [Primitiva, Primitiva & { tipo: "linea" }][] => {
    if (p.tipo !== "linea" || !p.cerrada || !p.de || claveOrigen(p.de) !== de) return [];
    const [xs, ys] = [p.puntos.map((q) => q[0]), p.puntos.map((q) => q[1])];
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    return x1 - x0 < 12 * k && y1 - y0 < 12 * k && centros.some((c) => c[0] > x0 && c[0] < x1 && c[1] > y0 && c[1] < y1) ? [[p, p]] : [];
  });
}

// ─── Las cotas ──────────────────────────────────────────────────────────────────────────────

/** Las cotas de un dibujo, por los dos puntos que acotan (al centímetro). `de`: lo que las distingue de las de otro dibujo. */
export function cotasDibujo(d: Dibujo, de: string): Map<string, CotaPlano> {
  const r = new Map<string, CotaPlano>();
  const p = (q: Vec2) => `${(q[0] + 0).toFixed(2)} ${(q[1] + 0).toFixed(2)}`.replace(/-0\.00/g, "0.00");
  for (const c of d.primitivas) {
    if (c.tipo !== "cota") continue;
    const base = `${de}|cota|${p(c.a)} ${p(c.b)}`;
    let clave = base;
    for (let n = 2; r.has(clave); n++) clave = `${base}|${n}`;
    r.set(clave, c);
  }
  return r;
}

/** La dirección de una cota y su perpendicular. */
function ejesCota(c: Pick<CotaPlano, "a" | "b">): [Vec2, Vec2] {
  const L = Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1]) || 1;
  const u: Vec2 = [(c.b[0] - c.a[0]) / L, (c.b[1] - c.a[1]) / L];
  return [u, [-u[1], u[0]]];
}

/** Una cota movida: a través de ella va su línea; a lo largo, sólo su cifra. `v`, en mm. */
function moverUnaCota(c: CotaPlano, v: Vec2, k: number): CotaPlano {
  const [u, n] = ejesCota(c);
  const enMetros = (x: number) => (Math.abs(x) < 0.05 ? 0 : x * k);
  const [largo, traves] = [enMetros(v[0] * u[0] + v[1] * u[1]), enMetros(v[0] * n[0] + v[1] * n[1])];
  const r: CotaPlano = { ...c, por: [c.por[0] + n[0] * traves, c.por[1] + n[1] * traves] };
  // Al separarse de lo que acota, con sus líneas de referencia
  if (traves) delete r.sinReferencias;
  if (c.cifra || largo) {
    const q = c.cifra ? ([c.cifra[0] + n[0] * traves, c.cifra[1] + n[1] * traves] as Vec2) : partesCota(r, k).texto.p;
    r.cifra = [q[0] + u[0] * largo, q[1] + u[1] * largo];
  }
  return r;
}

function mover(d: Dibujo, ambito: string, deCotas: string, movidos: NonNullable<PlanosProyecto["movidos"]>): Dibujo {
  const k = mPorMm(d.escala);
  const cambia = new Map<Primitiva, Primitiva>();
  const lineas: Primitiva[] = [];
  for (const [clave, ts] of rotulosDibujo(d, ambito)) {
    const v = movidos[clave];
    const nuevos = ts.map((t): TextoPlano => ({ ...t, rotulo: clave, ...(v ? { p: [t.p[0] + v[0] * k, t.p[1] + v[1] * k] as Vec2 } : {}) }));
    ts.forEach((t, i) => cambia.set(t, nuevos[i]!));
    if (v) for (const [p, q] of recuadros(d, ts, k)) cambia.set(p, { ...q, puntos: q.puntos.map((x): Vec2 => [x[0] + v[0] * k, x[1] + v[1] * k]) });
    // Lejos de su sitio, una línea fina hasta él
    if (v && Math.hypot(v[0], v[1]) > CON_LINEA) {
      const c = centro(ts, k);
      const b = borde(nuevos, k, c);
      if (Math.hypot(b[0] - c[0], b[1] - c[1]) > k) lineas.push({ tipo: "linea", capa: "cotas", puntos: [b, c], ...(ts[0]!.de ? { de: ts[0]!.de } : {}) });
    }
  }
  for (const [clave, c] of cotasDibujo(d, deCotas)) cambia.set(c, { ...(movidos[clave] ? moverUnaCota(c, movidos[clave], k) : c), rotulo: clave });
  return { ...d, primitivas: [...d.primitivas.map((p) => cambia.get(p) ?? p), ...lineas] };
}

/** El número de una lámina mientras se montan, si se van a quitar algunas: con una marca, para cambiarlo sin tocar otro texto. */
export const MARCA_NUMERO = "\uE000";
const NUMEROS = /\uE000E-\d+/g;

// ─── Las vistas y los cuadros ───────────────────────────────────────────────────────────────

/** Una planta se nombra por su lámina; las secciones de los pórticos, también; las demás vistas, por su dibujo (valen en la lámina a la que pasen). */
function claveDeVista(l: Lamina, v: Ventana): string {
  if (l.tipo === "replanteo" || l.tipo === "forjados") return `vista|${l.id}`;
  return `vista|${/^secciones-\d+$/.test(v.dibujo.id) ? `${l.id}|secciones` : claveVista(l.grupo ?? l.tipo, v.dibujo.id)}`;
}
const claveDeCuadro = (clave: string) => `cuadro|${clave}`;

/** Lo que ocupa una vista en la lámina, mm. */
function cajaVista(v: Ventana): Caja {
  const k = mPorMm(v.dibujo.escala);
  const [x, y, w, h] = v.rect;
  const X = (q: number) => Math.min(x + w, Math.max(x, x + w / 2 + (q - v.centro[0]) / k));
  const Y = (q: number) => Math.min(y + h, Math.max(y, y + h / 2 + (q - v.centro[1]) / k));
  const c = v.dibujo.caja;
  return [X(c[0]), Y(c[1]), X(c[2]), Y(c[3])];
}

const pisa = (a: Caja, b: Caja) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 0.5 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 0.5;

const marcoDe = (l: Lamina): Caja => [20, 10, l.ancho - 10, l.alto - 10];
/** Por dónde se puede mover una vista: por la hoja o, una planta, por su ventana, que es todo el hueco del dibujo. */
const limiteVista = (l: Lamina, v: Ventana): Caja => (l.tipo === "replanteo" || l.tipo === "forjados" ? [v.rect[0], v.rect[1], v.rect[0] + v.rect[2], v.rect[1] + v.rect[3]] : marcoDe(l));
/** Un desplazamiento, sin que la caja se salga de su límite (si es mayor que él, sin moverse en ese sentido). */
export function dentroDe(limite: Caja, c: Caja, v: Vec2): Vec2 {
  const uno = (i: 0 | 1) => {
    const [a, b] = [limite[i] - c[i], limite[i + 2]! - c[i + 2]!];
    return a > b ? 0 : Math.min(b, Math.max(a, v[i]));
  };
  return [uno(0), uno(1)];
}

/** Una lámina con sus vistas y sus cuadros donde el usuario los ha puesto, sin salirse del marco. */
function colocar(l: Lamina, movidos: NonNullable<PlanosProyecto["movidos"]>, cajetin: Caja): Lamina {
  let papel = l.papel;
  const cajas: { c: Caja; movida: boolean }[] = [];
  const ventanas = l.ventanas.map((v): Ventana => {
    const m = v.fija ? undefined : movidos[claveDeVista(l, v)];
    let r = v;
    if (m) {
      const planta = l.tipo === "replanteo" || l.tipo === "forjados";
      const c = cajaVista(v);
      const d = dentroDe(limiteVista(l, v), c, m);
      const k = mPorMm(v.dibujo.escala);
      if (planta) r = { ...v, centro: [v.centro[0] - d[0] * k, v.centro[1] - d[1] * k] };
      else r = { ...v, rect: [v.rect[0] + d[0], v.rect[1] + d[1], v.rect[2], v.rect[3]] };
    }
    cajas.push({ c: cajaVista(r), movida: !!m });
    return r;
  });
  for (const q of l.cuadros ?? []) {
    const suyas = papel.slice(q.desde, q.hasta);
    if (!suyas.length) continue;
    const c = cajaPrimitivas(suyas, 1);
    const m = movidos[claveDeCuadro(q.clave)];
    const d: Vec2 = m ? dentroDe(marcoDe(l), c, m) : [0, 0];
    if (m) papel = [...papel.slice(0, q.desde), ...suyas.map((p) => desplazar(p, d)), ...papel.slice(q.hasta)];
    cajas.push({ c: [c[0] + d[0], c[1] + d[1], c[2] + d[0], c[3] + d[1]], movida: !!m });
  }
  const mal = cajas.some((a) => a.movida && (pisa(a.c, cajetin) || cajas.some((b) => b !== a && pisa(a.c, b.c))));
  return { ...l, ventanas, papel, ...(mal ? { avisos: [...l.avisos, "Lo que se ha movido a mano en esta lámina pisa otra vista, un cuadro o el cajetín."] } : {}) };
}

/**
 * Las láminas con lo que el usuario ha retocado: sin las que quita (las demás, numeradas seguidas) y con
 * sus rótulos, sus cotas, sus vistas y sus cuadros donde los puso. `cajetin`: dónde va, mm. `ambitos`: de qué es cada dibujo que no es de su clase entera.
 */
export function aplicarAjustes(laminas: readonly Lamina[], planos: PlanosProyecto | undefined, ambitos: ReadonlyMap<Dibujo, string>, numero: (n: number) => string, cajetin: Caja): { laminas: Lamina[]; quitadas: { id: string; titulo: string }[] } {
  const fuera = new Set(planos?.quitadas ?? []);
  const quedan = laminas.filter((l) => !fuera.has(l.id));
  const nuevo = new Map(quedan.map((l, i) => [l.numero, numero(i + 1)]));
  // Lo que cita una lámina que ya no está, con una raya
  const renumerar = (t: string) => (t.includes(MARCA_NUMERO) ? t.replace(NUMEROS, (n) => nuevo.get(n) ?? "—") : t);
  const textos = (ps: readonly Primitiva[]): Primitiva[] => (fuera.size ? ps.map((p) => (p.tipo === "texto" && p.texto.includes(MARCA_NUMERO) ? { ...p, texto: renumerar(p.texto) } : p)) : [...ps]);
  const movidos = planos?.movidos ?? {};
  const conSitio = Object.keys(movidos).some((k) => k.startsWith("vista|") || k.startsWith("cuadro|"));
  const hechos = new Map<Dibujo, Dibujo>();
  const deDibujo = (d: Dibujo, l: Lamina): Dibujo => {
    let r = hechos.get(d);
    if (!r) {
      r = mover(d, ambitos.get(d) ?? l.tipo, ambitos.get(d) ?? `${l.grupo ?? l.tipo}/${d.id}`, movidos);
      hechos.set(d, (r = { ...r, primitivas: textos(r.primitivas) }));
    }
    return r;
  };
  return {
    laminas: quedan.map((l) => (conSitio ? colocar(l, movidos, cajetin) : l)).map((l) => ({ ...l, numero: renumerar(l.numero), titulo: renumerar(l.titulo), avisos: l.avisos.map(renumerar), papel: textos(l.papel), ventanas: l.ventanas.map((v) => ({ ...v, dibujo: deDibujo(v.dibujo, l) })) })),
    quitadas: laminas.filter((l) => fuera.has(l.id)).map(({ id, titulo }) => ({ id, titulo })),
  };
}

// ─── Para moverlos en la app ────────────────────────────────────────────────────────────────

/** Un rótulo de una lámina: lo que ocupa cada texto (cuatro esquinas) en mm, con la y hacia abajo (la del SVG). */
export interface RotuloLamina {
  clave: string;
  cajas: number[][];
  /** De una cota: su dirección en el papel (con la y hacia abajo) y las que forman línea con ella (la primera, ella). */
  cota?: { u: [number, number]; cadena: string[] };
}

export function rotulosLamina(l: Lamina): RotuloLamina[] {
  const r = new Map<string, RotuloLamina>();
  for (const g of enPapel(l)) {
    if (!g.recorte) continue;
    const [x0, y0, w, h] = g.recorte;
    for (const p of g.primitivas) {
      if (p.tipo !== "texto" || !p.rotulo || p.p[0] < x0 || p.p[0] > x0 + w || p.p[1] < y0 || p.p[1] > y0 + h) continue;
      let z = r.get(p.rotulo);
      if (!z) r.set(p.rotulo, (z = { clave: p.rotulo, cajas: [] }));
      z.cajas.push(esquinasTexto(p, 1, 0.8).flatMap(([x, y]) => [Math.round(x * 100) / 100, Math.round((l.alto - y) * 100) / 100]));
    }
  }
  // Las cotas seguidas de una misma línea se mueven juntas
  for (const v of l.ventanas) {
    const k = mPorMm(v.dibujo.escala);
    const cotas = v.dibujo.primitivas.flatMap((c) => (c.tipo === "cota" && c.rotulo ? [{ c, x: partesCota(c, k) }] : []));
    const punto = (q: Vec2) => `${Math.round(q[0] / (0.05 * k))} ${Math.round(q[1] / (0.05 * k))}`;
    const en = new Map<string, typeof cotas>();
    for (const z of cotas) for (const q of [z.x.p, z.x.q]) en.set(punto(q), [...(en.get(punto(q)) ?? []), z]);
    for (const z of cotas) {
      const suya = r.get(z.c.rotulo!);
      if (!suya || suya.cota) continue;
      const [u] = ejesCota(z.c);
      const cadena = new Set([z]);
      for (const y of cadena) for (const q of [y.x.p, y.x.q]) for (const o of en.get(punto(q)) ?? []) if (Math.abs(ejesCota(o.c)[0][0] * u[1] - ejesCota(o.c)[0][1] * u[0]) < 1e-6) cadena.add(o);
      suya.cota = { u: [u[0], -u[1]], cadena: [...cadena].map((y) => y.c.rotulo!) };
    }
  }
  return [...r.values()];
}

/** Una vista o un cuadro que se puede mover, en mm con la y hacia abajo. */
export interface BloqueLamina {
  /** Su nombre en `planos.movidos`. */
  clave: string;
  /** [x0, y0, x1, y1]. */
  caja: [number, number, number, number];
  /** Hasta dónde llega (`dentroDe`). */
  limite: [number, number, number, number];
  tipo: "vista" | "cuadro";
  /** De una vista que se puede pasar a otra lámina: su nombre en `planos.vistas`. */
  vista?: string;
}

export function bloquesLamina(l: Lamina): BloqueLamina[] {
  const y = ([x0, y0, x1, y1]: Caja): BloqueLamina["caja"] => [x0, l.alto - y1, x1, l.alto - y0].map((v) => Math.round(v * 100) / 100) as BloqueLamina["caja"];
  return [
    ...l.ventanas.flatMap((v): BloqueLamina[] => {
      if (v.fija) return [];
      const clave = claveDeVista(l, v);
      return [{ clave, caja: y(cajaVista(v)), limite: y(limiteVista(l, v)), tipo: "vista", ...(l.grupo && !clave.endsWith("|secciones") ? { vista: claveVista(l.grupo, v.dibujo.id) } : {}) }];
    }),
    ...(l.cuadros ?? []).flatMap((q): BloqueLamina[] => {
      const suyas = l.papel.slice(q.desde, q.hasta);
      return suyas.length ? [{ clave: claveDeCuadro(q.clave), caja: y(cajaPrimitivas(suyas, 1)), limite: y(marcoDe(l)), tipo: "cuadro" }] : [];
    }),
  ];
}

/**
 * Los movidos tras arrastrar una cota: a través de ella, toda su línea; a lo largo, sólo su cifra. `d`, mm de
 * papel con la y hacia abajo; null, su línea entera a su sitio.
 */
export function moverCota(movidos: PlanosProyecto["movidos"], r: RotuloLamina, d: Vec2 | null): NonNullable<PlanosProyecto["movidos"]> {
  const { u, cadena } = r.cota!;
  if (!d) return Object.fromEntries(Object.entries(movidos ?? {}).filter(([k]) => !cadena.includes(k)));
  const largo = d[0] * u[0] + d[1] * u[1];
  const traves: Vec2 = [d[0] - largo * u[0], d[1] - largo * u[1]];
  // (un arrastre casi recto es recto: no descoloca la cifra ni la línea)
  const [conLargo, conTraves] = [Math.abs(largo) > 1.5 || Math.hypot(...traves) < 1.5, Math.hypot(...traves) > 1.5 || Math.abs(largo) < 1.5];
  let m = { ...movidos };
  for (const c of cadena) {
    const v: Vec2 = [(conTraves ? traves[0] : 0) + (c === r.clave && conLargo ? largo * u[0] : 0), (conTraves ? traves[1] : 0) + (c === r.clave && conLargo ? largo * u[1] : 0)];
    if (Math.hypot(...v) > 0.05) m = moverRotulo(m, c, v);
  }
  return m;
}

/** Las láminas a las que se puede pasar una vista, y la nueva que se le puede hacer. */
export function destinosVista(laminas: readonly Pick<Lamina, "id" | "grupo">[], l: Pick<Lamina, "id" | "grupo">): { ids: string[]; nueva: string } | null {
  if (!l.grupo) return null;
  const suyas = laminas.filter((x) => x.grupo === l.grupo).map((x) => x.id);
  let n = 1;
  while (suyas.includes(`${l.grupo}+${n}`)) n++;
  return { ids: suyas.filter((x) => x !== l.id), nueva: `${l.grupo}+${n}` };
}

/** Una vista, a otra lámina (null, a la suya). El sitio que tenía en la de antes ya no vale. */
export function pasarVista(p: PlanosProyecto | undefined, vista: string, lamina: string | null): Pick<PlanosProyecto, "vistas" | "movidos"> {
  const { [vista]: _, ...resto } = p?.vistas ?? {};
  const { [`vista|${vista}`]: _m, ...movidos } = p?.movidos ?? {};
  return { vistas: lamina ? { ...resto, [vista]: lamina } : resto, movidos };
}

/** Los movidos con uno más: `d`, lo que se mueve desde donde está ahora, mm de papel con la y hacia abajo; null, a su sitio. */
export function moverRotulo(movidos: PlanosProyecto["movidos"], clave: string, d: Vec2 | null): NonNullable<PlanosProyecto["movidos"]> {
  const { [clave]: antes, ...resto } = movidos ?? {};
  if (!d) return resto;
  const v: [number, number] = [Math.round(((antes?.[0] ?? 0) + d[0]) * 10) / 10, Math.round(((antes?.[1] ?? 0) - d[1]) * 10) / 10];
  return Math.hypot(v[0], v[1]) < 0.3 ? resto : { ...resto, [clave]: v };
}
