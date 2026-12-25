/**
 * Fase PL, PL8 (`docs/fem3d/planos.md` §18): los alzados por ejes. El plano vertical de un eje de
 * replanteo, o el de una línea marcada en planta, con sus pilares, sus vigas y sus diagonales, sus
 * secciones y sus cotas.
 *
 * - **Cuáles:** salen solos los ejes con diagonales o con pórticos de acero o de madera. El proyecto
 *   guarda sólo los que el usuario quita o añade, y sus líneas (`planos.alzados`).
 * - **De dónde sale el dibujo:** de la escena del alzado de la app (`vistaAlzado`), así que el plano y la
 *   pantalla ponen cada pieza en el mismo sitio. Aquí se le quita lo que tapan otras piezas, se da canto
 *   a las barras, se dibuja la forma de los perfiles cortados y se rotula y se acota.
 *
 * Sin las uniones, que no se calculan. Puro: sin IO.
 */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ObraProyecto } from "../agente/obra.ts";
import { aparejo } from "../agente/render/aparejo.ts";
import { conSigno, rotuloCota } from "../agente/render/ejes.ts";
import type { Primitiva as PrimitivaEscena } from "../agente/render/escena.ts";
import { esPerfil } from "../agente/render/modelo.ts";
import { cantoSeccion, planoDeEje, PROFUNDIDAD_ALZADO, vistaAlzado, type PlanoAlzado } from "../agente/render/alzado.ts";
import { cotasPlantas } from "../compilador/cotas.ts";
import type { CompiladoDibujo } from "../compilador/dibujoRampa.ts";
import { ejesDe } from "../compilador/ejes.ts";
import { esFabrica, piezaFabrica } from "../compilador/fabrica.ts";
import type { ModeloFisico, Seccion } from "../compilador/fisico.ts";
import { puntoEnPoligono } from "../compilador/poligonos.ts";
import { encepadosDibujo } from "../editor/encepados.ts";
import { formaSeccion } from "../secciones/forma.ts";
import type { AlzadosProyecto, LineaAlzado } from "./datos.ts";
import { anchoTexto, cajaDe, cajaPrimitivas, fueraDe, giroLegible, mPorMm, partesCota, type Capa, type Dibujo, type Primitiva, type Vec2 } from "./dibujo.ts";
import { textoSeccion } from "./replanteo.ts";
import { bloque, Colocador, type Sitio } from "./rotulos.ts";

// ─── Cuáles ─────────────────────────────────────────────────────────────────────────────────

export interface AlzadoListado {
  /** El id del eje o el nombre de la línea. */
  id: string;
  /** «Eje A», «Línea S1». */
  nombre: string;
  /** Por qué toca; null, no sale solo. */
  motivo: string | null;
  puesto: boolean;
  linea?: LineaAlzado;
}

/** Lo que una pieza se puede separar del eje para ser de su plano, y lo que tiene que correr por él, m. */
const EN_PLANO = 0.15;
const LARGO = 0.5;

interface Recta {
  p: Vec2;
  d: Vec2;
}
const rectaDe = (a: readonly number[], b: readonly number[]): Recta | null => {
  const L = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!);
  return L > 0 ? { p: [a[0]!, a[1]!], d: [(b[0]! - a[0]!) / L, (b[1]! - a[1]!) / L] } : null;
};
/** ¿Corre a–b por la recta? */
const corre = (r: Recta, a: readonly number[], b: readonly number[]): boolean => {
  const w = (q: readonly number[]) => (q[0]! - r.p[0]) * -r.d[1] + (q[1]! - r.p[1]) * r.d[0];
  return Math.abs(w(a)) <= EN_PLANO && Math.abs(w(b)) <= EN_PLANO && Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!) >= LARGO;
};

/** «V1, V2, V3 y 4 más». */
const lista = (ids: readonly string[]) => (ids.length > 4 ? `${ids.slice(0, 3).join(", ")} y ${ids.length - 3} más` : ids.length > 1 ? `${ids.slice(0, -1).join(", ")} y ${ids[ids.length - 1]}` : ids[0]!);

/** Los alzados que se pueden sacar: los de los ejes, con los que tocan puestos, y los de las líneas del usuario. */
export function listaAlzados(f: ModeloFisico, a: AlzadosProyecto | undefined): AlzadoListado[] {
  const [quitados, anadidos] = [new Set(a?.quitados ?? []), new Set(a?.anadidos ?? [])];
  const tipo = new Map(f.materiales.map((m) => [m.id, m.tipo]));
  const deSeccion = new Map(f.secciones.map((s) => [s.id, tipo.get(s.material)]));
  const ligera = (s: string) => ["acero", "madera"].includes(deSeccion.get(s) ?? "");
  const cotas = new Map(cotasPlantas(f.plantas).map((z, i) => [f.plantas[i]!.id, z ?? 0]));
  const z = (e: { planta: string; dz?: number }) => (cotas.get(e.planta) ?? 0) + (e.dz ?? 0);
  const ejes = ejesDe(f).ejes.flatMap((e) => {
    const r = rectaDe(e.desde, e.hasta);
    if (!r) return [];
    const barras = (f.barras ?? []).filter((b) => corre(r, [b.inicio.x, b.inicio.y], [b.fin.x, b.fin.y]));
    const diagonales = barras.filter((b) => Math.abs(z(b.inicio) - z(b.fin)) > 0.1).map((b) => b.id);
    // Un pórtico: vigas de acero o de madera con sus pilares, dos al menos
    const pilares = (f.pilares ?? []).filter((p) => ligera(p.seccion) && Math.abs((p.x - r.p[0]) * -r.d[1] + (p.y - r.p[1]) * r.d[0]) <= EN_PLANO).map((p) => p.id);
    const vigas = pilares.length > 1 ? (f.vigas ?? []).filter((v) => ligera(v.seccion) && v.puntos.slice(1).some((q, i) => corre(r, v.puntos[i]!, q))).map((v) => v.id) : [];
    return [{ e, diagonales, vigas, piezas: new Set([...diagonales, ...(vigas.length ? [...vigas, ...pilares] : [])]) }];
  });
  // Dos ejes casi juntos cogen las mismas piezas: sale el que más tiene
  const yaSale = (i: number) => ejes.some((o, j) => j !== i && (o.piezas.size > ejes[i]!.piezas.size || (o.piezas.size === ejes[i]!.piezas.size && j < i)) && [...ejes[i]!.piezas].every((x) => o.piezas.has(x)));
  const deEjes = ejes.map(({ e, diagonales, vigas }, i): AlzadoListado => {
    const motivo = yaSale(i) ? null : diagonales.length ? `${diagonales.length > 1 ? "Diagonales" : "Diagonal"} ${lista(diagonales)}` : vigas.length ? `Pórtico de ${lista(vigas)}` : null;
    return { id: e.id, nombre: `Eje ${e.nombre ?? e.id}`, motivo, puesto: motivo ? !quitados.has(e.id) : anadidos.has(e.id) };
  });
  return [...deEjes, ...(a?.lineas ?? []).map((l): AlzadoListado => ({ id: l.id, nombre: `Línea ${l.id}`, motivo: null, puesto: true, linea: l }))];
}

/** Pone o quita el de un eje (queda escrito sólo lo que se aparta de lo que toca) o quita el de una línea. */
export function cambiarAlzado(a: AlzadosProyecto | undefined, x: Pick<AlzadoListado, "id" | "motivo" | "linea">, poner: boolean): AlzadosProyecto {
  if (x.linea) return { ...a, lineas: (a?.lineas ?? []).filter((l) => l.id !== x.id) };
  const sin = (ids: string[] | undefined) => (ids ?? []).filter((i) => i !== x.id);
  return { ...a, quitados: [...sin(a?.quitados), ...(x.motivo && !poner ? [x.id] : [])], anadidos: [...sin(a?.anadidos), ...(!x.motivo && poner ? [x.id] : [])] };
}

/** Con una línea más, de `desde` a `hasta`: S1, S2… */
export function anadirLinea(a: AlzadosProyecto | undefined, desde: Vec2, hasta: Vec2): AlzadosProyecto {
  const ya = new Set((a?.lineas ?? []).map((l) => l.id));
  let n = 1;
  while (ya.has(`S${n}`)) n++;
  const mm = (q: Vec2): [number, number] => [Math.round(q[0] * 1000) / 1000, Math.round(q[1] * 1000) / 1000];
  return { ...a, lineas: [...(a?.lineas ?? []), { id: `S${n}`, desde: mm(desde), hasta: mm(hasta) }] };
}

/** Una planta en su lámina, para marcar en ella una línea: su ventana (mm, con la y hacia abajo) y los ejes de sus pilares. */
export interface PlantaTrazable {
  ventana: [number, number, number, number];
  /** El punto del modelo que cae en el centro de la ventana, y los m de un mm de papel. */
  centro: [number, number];
  k: number;
  pilares: [number, number][];
}

/** El punto del modelo que hay en (x, y) de una lámina, mm: el de un pilar, si está a `radio`; y, con `desde`, en su horizontal o su vertical. */
export function puntoTrazado(plantas: readonly PlantaTrazable[], x: number, y: number, radio: number, desde?: readonly number[]): [number, number] | null {
  const v = plantas.find(({ ventana: [x0, y0, x1, y1] }) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
  if (!v) return null;
  const [cx, cy] = [(v.ventana[0] + v.ventana[2]) / 2, (v.ventana[1] + v.ventana[3]) / 2];
  const p: [number, number] = [v.centro[0] + (x - cx) * v.k, v.centro[1] - (y - cy) * v.k];
  const r = radio * v.k;
  const cerca = v.pilares.map((q) => ({ q, d: Math.hypot(q[0] - p[0], q[1] - p[1]) })).filter((c) => c.d <= r && (!desde || Math.hypot(c.q[0] - desde[0]!, c.q[1] - desde[1]!) > r)).sort((a, b) => a.d - b.d)[0];
  if (cerca) return [cerca.q[0], cerca.q[1]];
  if (desde) for (const i of [0, 1]) if (Math.abs(p[i]! - desde[i]!) <= r) p[i] = desde[i]!;
  return p;
}

/** Dónde cae en la lámina, mm, un punto del modelo de esa planta. */
export const enLamina = ({ ventana: v, centro, k }: PlantaTrazable, q: readonly number[]): [number, number] => [(v[0] + v[2]) / 2 + (q[0]! - centro[0]) / k, (v[1] + v[3]) / 2 - (q[1]! - centro[1]) / k];

/** El plano de un alzado, de izquierda a derecha (o de abajo arriba) se haya dibujado como se haya dibujado. */
function planoDe(f: ModeloFisico, x: AlzadoListado): PlanoAlzado | null {
  const p = x.linea ? { desde: x.linea.desde, hasta: x.linea.hasta, nombre: x.id } : planoDeEje(f, x.id);
  if (!p) return null;
  const [dx, dy] = [p.hasta[0] - p.desde[0], p.hasta[1] - p.desde[1]];
  return dx < -1e-9 || (Math.abs(dx) <= 1e-9 && dy < 0) ? { ...p, desde: p.hasta, hasta: p.desde } : p;
}

// ─── El dibujo ──────────────────────────────────────────────────────────────────────────────

export type SimboloAlzado = "cortada" | "fabrica" | "fabrica-cortada" | "barra" | "arranque" | "forjado" | "zapata";

export interface AlzadoDibujado {
  dibujo: Dibujo;
  ancho: number;
  alto: number;
  listado: AlzadoListado;
  /** Las piezas que dibuja, por su clase. */
  piezas: { pilares: Set<string>; vigas: Set<string>; barras: Set<string>; muros: Set<string> };
  /** Cuántas hay de cada sección (los pilares, por tramos). */
  secciones: Map<string, number>;
  simbolos: Set<SimboloAlzado>;
  avisos: string[];
}

const LETRA = { titulo: 3.5, eje: 2.5, pieza: 2, cota: 1.8, nivel: 2 } as const;
const BURBUJA = 3.6;
/** mm: de la obra a la primera cota, entre dos y de la obra a las cotas de nivel. */
const FUERA = { cota: 9, entre: 7, nivel: 4 } as const;
const MM1 = 1e-3;

type Poligono = Vec2[];
const rect = (x0: number, y0: number, x1: number, y1: number): Poligono => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** Dentro de un polígono o a menos de `d` de su borde. */
function dentro(q: Vec2, a: readonly Vec2[], d = MM1): boolean {
  if (puntoEnPoligono(q, a)) return true;
  for (let i = 0, j = a.length - 1; i < a.length; j = i++) {
    const [u, v] = [a[j]!, a[i]!];
    const l2 = (v[0] - u[0]) ** 2 + (v[1] - u[1]) ** 2;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((q[0] - u[0]) * (v[0] - u[0]) + (q[1] - u[1]) * (v[1] - u[1])) / l2)) : 0;
    if (Math.hypot(q[0] - u[0] - t * (v[0] - u[0]), q[1] - u[1] - t * (v[1] - u[1])) < d) return true;
  }
  return false;
}

/** Lo que ocupa una sección girada en el plano vertical que contiene la barra, m: su canto visto de lado. */
export function cantoVisto(s: Seccion | undefined, giro: number): number {
  const fs = s ? formaSeccion(s) : null;
  if (!fs) return 0;
  const g = (giro * Math.PI) / 180;
  const us = fs.poligono.map(([v, u]) => u * Math.cos(g) + v * Math.sin(g));
  return Math.max(...us) - Math.min(...us);
}

export function dibujoAlzado(f: ModeloFisico, x: AlzadoListado, escala: number, o: { armado?: ArmadoProyecto; obra?: ObraProyecto; calculo?: CompiladoDibujo } = {}): AlzadoDibujado | null {
  const plano = planoDe(f, x);
  if (!plano) return null;
  const k = mPorMm(escala);
  const { armado } = o;
  const encepados = encepadosDibujo(armado, o.obra);
  const escena = vistaAlzado(f, plano, { huella: "" }, {
    ...(o.calculo ? { calculo: o.calculo } : {}),
    ...(armado?.zapatas ? { zapatas: armado.zapatas } : {}),
    ...(armado?.vigasCimentacion ? { vigasCimentacion: armado.vigasCimentacion } : {}),
    ...(armado?.zapatasCombinadas ? { zapatasCombinadas: armado.zapatasCombinadas } : {}),
    ...(armado?.zapatasCorridas ? { zapatasCorridas: armado.zapatasCorridas } : {}),
    ...(encepados ? { encepados } : {}),
  }).primitivas;

  const seccion = (id: string | undefined) => f.secciones.find((s) => s.id === id);
  const deViga = new Map((f.vigas ?? []).map((v) => [v.id, v]));
  const deBarra = new Map((f.barras ?? []).map((b) => [b.id, b]));
  const dePilar = new Map((f.pilares ?? []).map((p) => [p.id, p]));
  const deMuro = new Set((f.muros ?? []).map((m) => m.id));
  const piezas = { pilares: new Set<string>(), vigas: new Set<string>(), barras: new Set<string>(), muros: new Set<string>() };
  const secciones = new Map<string, number>();
  const cuenta = (s: string) => secciones.set(s, (secciones.get(s) ?? 0) + 1);
  const simbolos = new Set<SimboloAlzado>();
  const avisos: string[] = [];

  const P: Primitiva[] = [];
  const textos: Primitiva[] = [];
  const col = new Colocador(k);
  const puestos: Vec2[][] = [];
  const marcar = (id: string | undefined, dibujar: () => void) => {
    const desde = [P, textos].map((v) => v.length);
    dibujar();
    if (id) [P, textos].forEach((v, i) => { for (let j = desde[i]!; j < v.length; j++) v[j]!.de ??= { tipo: "pieza", id }; });
  };
  const linea = (capa: Capa, puntos: Vec2[], cerrada = false, peso = 1) => {
    P.push({ tipo: "linea", capa, puntos, ...(cerrada ? { cerrada } : {}) });
    if (peso) col.linea(puntos, cerrada, peso);
  };
  /** Una línea sin lo que tapan esas piezas; con `vale`, sólo los trozos cuyo centro lo cumple. */
  const vista = (capa: Capa, puntos: readonly Vec2[], tapas: readonly Poligono[], cerrada = false, vale: (q: Vec2) => boolean = () => true) => {
    const c = cajaDe(puntos);
    const cerca = tapas.filter((t) => ((b) => b[0] < c[2] + MM1 && b[2] > c[0] - MM1 && b[1] < c[3] + MM1 && b[3] > c[1] - MM1)(cajaDe(t)));
    if (!cerca.length) return void (vale(medio(puntos)) && linea(capa, [...puntos], cerrada));
    for (const t of fueraDe(puntos, cerrada, cerca, (q) => cerca.some((z) => dentro(q, z)))) if (vale(medio(t)) && (t.length > 2 || Math.hypot(t[0]![0] - t[t.length - 1]![0], t[0]![1] - t[t.length - 1]![1]) > MM1)) linea(capa, t);
  };
  const poner = (sitios: Sitio[], que: string) => {
    if (!sitios.length) return;
    const { sitio, sinSitio } = col.poner(sitios);
    if (sinSitio) avisos.push(`${x.nombre}: el rótulo ${que} pisa otro; muévalo en el DXF.`);
    textos.push(...sitio.textos, ...(sitio.guia ? [{ tipo: "linea", capa: "simbolos", puntos: sitio.guia } as const] : []));
    puestos.push(...sitio.textos.map((t) => col.caja(t)));
  };
  /** A lo largo de a–b, una pieza de canto h: dentro, si cabe, o a un lado. */
  const aLoLargo = (a: Vec2, b: Vec2, h: number, texto: string): Sitio[] => {
    const alto = LETRA.pieza;
    const giro = giroLegible([b[0] - a[0], b[1] - a[1]]);
    const g = (giro * Math.PI) / 180;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const sitios: Sitio[] = [];
    for (const w of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) {
      const q: Vec2 = [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w];
      const en = (d: number): Vec2 => [q[0] - Math.sin(g) * d, q[1] + Math.cos(g) * d];
      const uno = (d: number, coste: number): Sitio => ({ textos: [{ tipo: "texto", capa: "texto", p: en(d), texto, h: alto, giro, anclaH: "centro", anclaV: "medio" }], coste });
      const base = Math.abs(w - 0.5);
      const cabe = L / k > anchoTexto(texto, alto) + 2;
      if (h / k > alto + 1.2 && cabe) sitios.push(uno(0, base));
      const fuera = h / 2 + (alto / 2 + 0.9) * k;
      sitios.push(uno(fuera, base + 0.3 + (cabe ? 0 : 0.5)), uno(-fuera, base + 0.4 + (cabe ? 0 : 0.5)));
      for (const lejos of [5, 9, 14]) for (const s of [1, -1]) sitios.push({ ...uno(s * (fuera + lejos * k), base + 2 + lejos / 8), guia: [en((s * h) / 2), en(s * (fuera + (lejos - alto / 2 - 0.6) * k))] });
    }
    // Más corta que su nombre: en horizontal, a un lado
    if (!((L / k) > anchoTexto(texto, alto) + 2))
      for (const lejos of [3, 7, 12])
        for (const s of [1, -1]) {
          const m: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
          const p: Vec2 = [m[0] + s * (h / 2 + lejos * k), m[1]];
          sitios.push({ textos: [{ tipo: "texto", capa: "texto", p: [p[0] + s * 0.6 * k, p[1]], texto, h: alto, anclaH: s > 0 ? "izquierda" : "derecha", anclaV: "medio" }], coste: 0.6 + lejos / 10, guia: [[m[0] + (s * h) / 2, m[1]], p] });
        }
    return sitios;
  };

  // ─── Lo que hay en el plano, de la escena ───
  type Pol = Extract<PrimitivaEscena, { tipo: "poligono" }>;
  const pol = (estilos: readonly string[]) => escena.filter((q): q is Pol => q.tipo === "poligono" && estilos.includes(q.estilo) && q.anillos[0]!.length > 2);
  const anillo = (q: Pol) => q.anillos[0]!.map((v): Vec2 => [v[0], v[1]]);

  // Pilares, por tramos de abajo arriba
  const tramos = new Map<string, { q: Poligono; s: string }[]>();
  const cotas = cotasPlantas(f.plantas);
  for (const q of pol(["pilar-alzado"])) {
    const p = dePilar.get(q.objeto ?? "");
    if (!p) continue;
    const c = cajaDe(anillo(q));
    // La sección de su tramo: la de la planta en que acaba o, partido por una rampa, la del piso en que está
    const zm = (c[1] + c[3]) / 2;
    const cabeza = [...f.plantas.keys()].reverse().find((i) => (cotas[i] ?? -Infinity) > zm + MM1);
    const s = (cabeza === undefined ? undefined : p.tramos?.find((t) => t.planta === f.plantas[cabeza]!.id)?.seccion) ?? p.seccion;
    (tramos.get(p.id) ?? tramos.set(p.id, []).get(p.id)!).push({ q: rect(...c), s });
  }
  for (const t of tramos.values()) t.sort((a, b) => a.q[0]![1] - b.q[0]![1]);
  // Una sección sin medidas: la app la dibuja por su eje, y aquí también
  const sinMedidas = escena.flatMap((q) => (q.tipo === "linea" && q.estilo === "vigueta" && dePilar.has(q.objeto ?? "") ? [{ p: dePilar.get(q.objeto!)!, puntos: q.puntos.map((v): Vec2 => [v[0], v[1]]) }] : []));
  const tapaPilares = [...tramos.values()].flat().map((t) => t.q);
  const muros = pol(["muro-alzado", "fabrica-alzado"]);
  const murosCortados = pol(["seccion-cortada", "fabrica-cortada"]).filter((q) => deMuro.has(q.objeto ?? ""));
  const tapaMuros = [...muros, ...murosCortados].map(anillo);
  const zapatas = pol(["zapata", "viga-cimentacion", "micropilote"]);
  const vigas = pol(["viga-alzado"]).flatMap((q) => (deViga.has(q.objeto ?? "") ? [{ v: deViga.get(q.objeto!)!, a: anillo(q) }] : []));
  // Lo que cruza el plano, cortado; lo que llega a un pilar o a un muro, con su centro en él, no se ve
  const enPieza = (c: Vec2) => [...tapaPilares, ...tapaMuros].some((t) => dentro(c, t, 0.02));
  const cortes: { id: string; s: Seccion | undefined; c: Vec2; a: Poligono; forma: Poligono[] }[] = [];
  const cortada = (id: string, s: Seccion | undefined, c: Vec2, caja: Poligono, giro = 0) => {
    if (enPieza(c)) return;
    const [x0, , x1] = cajaDe(caja);
    const fs = s && esPerfil(s) ? formaSeccion(s) : null;
    const g = (giro * Math.PI) / 180;
    // Con su forma, si la corta de través (si no, más ancha de lo que es)
    const recta = fs && (giro !== 0 || Math.abs(x1 - x0 - fs.b) < 0.05 * fs.b);
    const m = (ps: readonly Vec2[]): Poligono => ps.map(([v, u]) => [c[0] + v * Math.cos(g) - u * Math.sin(g), c[1] + u * Math.cos(g) + v * Math.sin(g)]);
    cortes.push({ id, s, c, a: caja, forma: recta ? [m(fs.poligono), ...(fs.hueco ? [m(fs.hueco)] : [])] : [caja] });
  };
  for (const q of pol(["seccion-cortada"])) {
    const v = deViga.get(q.objeto ?? "");
    if (!v) continue;
    const c = cajaDe(anillo(q));
    cortada(v.id, seccion(v.seccion), [(c[0] + c[2]) / 2, (c[1] + c[3]) / 2], anillo(q));
  }
  for (const q of escena) {
    if (q.tipo !== "marca" || q.estilo !== "barra-alzado") continue;
    const b = deBarra.get(q.objeto ?? "");
    const fs = b && seccion(b.seccion) ? formaSeccion(seccion(b.seccion)!) : null;
    if (!b || !fs) continue;
    cortada(b.id, seccion(b.seccion), [q.p[0], q.p[1]], rect(q.p[0] - fs.b / 2, q.p[1] - fs.h / 2, q.p[0] + fs.b / 2, q.p[1] + fs.h / 2), b.giro ?? 0);
  }
  const barras = escena.flatMap((q) => {
    const b = q.tipo === "linea" && q.estilo === "barra-alzado" ? deBarra.get(q.objeto ?? "") : undefined;
    if (!b || q.tipo !== "linea") return [];
    const [a, c] = [q.puntos[0]!, q.puntos[1]!].map((v): Vec2 => [v[0], v[1]]) as [Vec2, Vec2];
    const L = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (L < 0.05) return [];
    const h = cantoVisto(seccion(b.seccion), b.giro ?? 0);
    const n: Vec2 = [(-(c[1] - a[1]) / L) * (h / 2), ((c[0] - a[0]) / L) * (h / 2)];
    return [{ b, a, c, h, q: [[a[0] + n[0], a[1] + n[1]], [c[0] + n[0], c[1] + n[1]], [c[0] - n[0], c[1] - n[1]], [a[0] - n[0], a[1] - n[1]]] as Poligono }];
  });
  // Por delante, las de más canto; entre iguales, por su id
  barras.sort((p, q) => q.h - p.h || (p.b.id < q.b.id ? -1 : 1));

  if (![tapaPilares, tapaMuros, sinMedidas, vigas, barras, cortes].some((v) => v.length)) return null;
  // Las piezas llegan al nudo que se calcula: lo que asoma al otro lado de la viga o del pilar en que acaban no se dibuja
  const largoDe = (t: readonly Vec2[]) => Math.hypot(t[t.length - 1]![0] - t[0]![0], t[t.length - 1]![1] - t[0]![1]);
  /** Lo que se ve del eje a–c entre las piezas en que acaba, y si cae en ello un punto. `corto`: desde cuánto es un vano y no una punta. */
  const entre = (a: Vec2, c: Vec2, tapas: readonly Poligono[], corto: (mayor: number) => number): { vale: (q: Vec2) => boolean; de: [number, number] } => {
    const L = largoDe([a, c]);
    const s = (q: Vec2) => ((q[0] - a[0]) * (c[0] - a[0]) + (q[1] - a[1]) * (c[1] - a[1])) / L;
    const libres = fueraDe([a, c], false, tapas, (q) => tapas.some((z) => dentro(q, z)));
    if (!libres.length) return { vale: () => true, de: [0, 1] };
    const min = corto(Math.max(...libres.map(largoDe)));
    const vanos = libres.filter((t) => largoDe(t) >= min);
    const [sa, sb] = [s(vanos[0]![0]!), s(vanos[vanos.length - 1]!.at(-1)!)];
    return { vale: (q) => s(q) >= sa - MM1 && s(q) <= sb + MM1, de: [sa / L, sb / L] };
  };

  // ─── Las piezas, cada una sin lo que le tapan las de delante ───
  for (const [id, ts] of tramos) {
    marcar(id, () => {
      piezas.pilares.add(id);
      ts.forEach(({ q, s }, i) => {
        cuenta(s);
        const [a, b] = [ts[i - 1], ts[i + 1]];
        const igual = (t: { q: Poligono } | undefined) => !!t && Math.abs(t.q[0]![0] - q[0]![0]) < MM1 && Math.abs(t.q[1]![0] - q[1]![0]) < MM1;
        linea("pilares", [q[0]!, q[3]!]);
        linea("pilares", [q[1]!, q[2]!]);
        // La junta de dos tramos iguales no es un borde
        if (!igual(a)) linea("pilares", [q[0]!, q[1]!]);
        if (!igual(b)) linea("pilares", [q[3]!, q[2]!]);
      });
    });
  }
  for (const { p, puntos } of sinMedidas) {
    marcar(p.id, () => {
      if (!piezas.pilares.has(p.id)) avisos.push(`${x.nombre}: el pilar ${p.id} va por su eje, porque su sección no tiene medidas.`);
      piezas.pilares.add(p.id);
      cuenta(p.seccion);
      linea("pilares", puntos);
    });
  }
  for (const m of muros) {
    marcar(m.objeto, () => {
      piezas.muros.add(m.objeto ?? "");
      const fabrica = m.estilo === "fabrica-alzado";
      const anillos = m.anillos.map((a) => a.map((v): Vec2 => [v[0], v[1]]));
      for (const a of anillos) vista(fabrica ? "fabrica" : "muros", a, tapaPilares, true);
      if (!fabrica) return;
      simbolos.add("fabrica");
      // Sin contar para los rótulos: caben encima de las juntas
      for (const [a, b] of aparejo(anillos)) for (const t of fueraDe([a, b], false, tapaPilares, (q) => tapaPilares.some((z) => dentro(q, z)))) linea("juntas", t, false, 0);
    });
  }
  for (const m of murosCortados) {
    marcar(m.objeto, () => {
      piezas.muros.add(m.objeto ?? "");
      const fabrica = m.estilo === "fabrica-cortada";
      simbolos.add(fabrica ? "fabrica-cortada" : "cortada");
      vista(fabrica ? "fabrica" : "muros", anillo(m), tapaPilares, true);
      P.push({ tipo: "rayado", capa: fabrica ? "juntas" : "rayado", anillos: [anillo(m)], angulo: fabrica ? 0 : 45, paso: 1.5 });
    });
  }
  for (const c of cortes) {
    marcar(c.id, () => {
      simbolos.add("cortada");
      (deViga.has(c.id) ? piezas.vigas : piezas.barras).add(c.id);
      if (c.s) cuenta(c.s.id);
      for (const a of c.forma) linea("vigas", a, true);
      P.push({ tipo: "rayado", capa: "rayado", anillos: c.forma, angulo: 45, paso: 1 });
    });
  }
  const fijas = [...tapaPilares, ...tapaMuros, ...cortes.map((c) => c.a)];
  vigas.forEach(({ v, a }, i) => {
    marcar(v.id, () => {
      if (!piezas.vigas.has(v.id)) cuenta(v.seccion);
      piezas.vigas.add(v.id);
      const otras = [...fijas, ...vigas.slice(0, i).map((y) => y.a)];
      const h = cantoSeccion(seccion(v.seccion)) || 0.3;
      const [e0, e1] = arriba(a);
      const { vale } = entre([e0[0], e0[1] - h / 2], [e1[0], e1[1] - h / 2], [...tapaPilares, ...tapaMuros], (m) => Math.min(0.25 * m, 0.3));
      a.forEach((p, j) => {
        const q = a[(j + 1) % a.length]!;
        // La testa con la que sigue en la misma línea no es un borde
        const testa = Math.abs(p[0] - q[0]) < MM1;
        if (testa && vigas.some((y, n) => n !== i && y.a.some((r, m) => ((s) => (junto(r, p) && junto(s, q)) || (junto(r, q) && junto(s, p)))(y.a[(m + 1) % y.a.length]!)))) return;
        vista("vigas", [p, q], otras, false, vale);
      });
    });
  });
  const tapaVigas = vigas.map((v) => v.a);
  // Nada de una barra baja del arranque en que acaba
  const suelos = [...tapaPilares, ...tapaMuros].map((t) => cajaDe(t)[1]);
  const suelo = suelos.length ? [((z) => rect(-1e4, z - 100, 1e4, z))(Math.min(...suelos))] : [];
  /** Lo que tapan: sin las puntas que no se dibujan. */
  const tapaBarras: Poligono[] = [];
  barras.forEach(({ b, a, c, q }, i) => {
    marcar(b.id, () => {
      simbolos.add("barra");
      piezas.barras.add(b.id);
      cuenta(b.seccion);
      const otras = [...fijas, ...tapaVigas, ...suelo, ...tapaBarras];
      const { vale, de } = entre(a, c, [...tapaPilares, ...tapaMuros, ...tapaVigas], (m) => 0.25 * m);
      const en = (j: number, l: number, w: number): Vec2 => [q[j]![0] + (q[l]![0] - q[j]![0]) * w, q[j]![1] + (q[l]![1] - q[j]![1]) * w];
      tapaBarras[i] = [en(0, 1, de[0]), en(0, 1, de[1]), en(3, 2, de[1]), en(3, 2, de[0])];
      if (q[0]![0] === q[3]![0] && q[0]![1] === q[3]![1]) vista("barras", [q[0]!, q[1]!], otras, false, vale);
      else for (let j = 0; j < 4; j++) vista("barras", [q[j]!, q[(j + 1) % 4]!], otras, false, vale);
    });
  });
  const delante = [...fijas, ...tapaVigas, ...tapaBarras];
  for (const q of pol(["losa-cortada", "pano-cortado"])) {
    marcar(q.objeto, () => {
      simbolos.add("forjado");
      vista("forjados", anillo(q), delante, true);
    });
  }
  const [u0, z0, u1, z1] = cajaDe(P.flatMap((q) => (q.tipo === "linea" ? q.puntos : [])));
  for (const q of zapatas) {
    simbolos.add("zapata");
    vista("cimentacion", anillo(q), [], true);
  }
  // Los arranques: la base rayada de los empotrados, de lo ancho de su pieza, y el triángulo de los articulados
  const bases = new Map<string, Vec2[]>();
  for (const q of escena) {
    if (q.tipo === "linea" && q.estilo === "apoyo") bases.set(q.objeto ?? "", [...(bases.get(q.objeto ?? "") ?? []), ...q.puntos.map((v): Vec2 => [v[0], v[1]])]);
    else if (q.tipo === "marca" && q.estilo === "apoyo") {
      simbolos.add("arranque");
      const r = 1.6 * k;
      linea("simbolos", [[q.p[0], q.p[1]], [q.p[0] - r, q.p[1] - 1.6 * r], [q.p[0] + r, q.p[1] - 1.6 * r]], true);
    } else if (q.tipo === "linea" && (q.estilo === "escalera-alzado" || q.estilo === "escalera-cortada")) linea("forjados", q.puntos.map((v): Vec2 => [v[0], v[1]]));
  }
  for (const [id, ps] of bases) {
    simbolos.add("arranque");
    const [x0, , x1, z] = cajaDe(ps);
    const suyo = tramos.get(id)?.[0]?.q;
    const [a, b] = suyo ? [suyo[0]![0] - 2 * k, suyo[1]![0] + 2 * k] : deMuro.has(id) ? [x0, x1] : [(x0 + x1) / 2 - 3 * k, (x0 + x1) / 2 + 3 * k];
    linea("simbolos", [[a, z], [b, z]]);
    const n = Math.max(3, Math.round((b - a) / (1.6 * k)));
    for (let i = 0; i <= n; i++) linea("simbolos", [[a + ((b - a) * i) / n, z], [a + ((b - a) * i) / n - 1.4 * k, z - 1.4 * k]]);
  }
  for (const q of pol(["escalera-alzado", "escalera-cortada"])) for (const a of q.anillos) linea("forjados", a.map((v): Vec2 => [v[0], v[1]]), true);

  // ─── Los ejes que cruzan, por donde hay algo, con sus cotas debajo ───
  const [, bajo] = cajaDe(P.flatMap((q) => (q.tipo === "linea" ? q.puntos : [])));
  const nombres = new Map(escena.flatMap((q) => (q.tipo === "texto" && q.clase === "eje" && q.objeto ? [[q.objeto, q.texto] as const] : [])));
  const extremos = [...vigas.flatMap((v) => v.a), ...barras.flatMap((b) => [b.a, b.c]), ...cortes.map((c) => c.c)].map((q) => q[0]);
  const enObra = (u: number) => [...tapaPilares, ...murosCortados.map(anillo)].some((t) => ((c) => u >= c[0] - 0.05 && u <= c[2] + 0.05)(cajaDe(t))) || extremos.some((e) => Math.abs(e - u) < 0.05);
  const ejes = escena
    .flatMap((q) => (q.tipo === "linea" && q.estilo === "eje" && q.objeto ? [{ id: q.objeto, u: q.puntos[0]![0] }] : []))
    .filter((e) => enObra(e.u))
    .sort((a, b) => a.u - b.u || (a.id < b.id ? -1 : 1));
  const cotasP: Primitiva[] = [];
  const cota = (c: Parameters<Colocador["cota"]>[0]) => {
    const r = col.cota(c);
    cotasP.push(r.cota);
    if (r.sinSitio) avisos.push(`${x.nombre}: una cota de ${c.texto} se pisa con otra; muévala en el DXF.`);
  };
  const us = ejes.map((e) => e.u).filter((u, i, a) => i === 0 || u - a[i - 1]! > 5e-4);
  const filas = us.length > 2 ? 2 : us.length > 1 ? 1 : 0;
  const yBurbuja = bajo - (FUERA.cota + FUERA.entre * filas - (filas ? 1 : 0)) * k;
  const ultimo: number[] = [];
  const burbujas: Primitiva[] = [];
  for (const e of ejes) {
    let i = 0;
    while (ultimo[i] !== undefined && (e.u - ultimo[i]!) / k < 2 * BURBUJA + 1) i++;
    ultimo[i] = e.u;
    const y = yBurbuja - i * (2 * BURBUJA + 1) * k;
    linea("ejes", [[e.u, y], [e.u, z1 + 4 * k]], false, 0.2);
    const c: Vec2 = [e.u, y - BURBUJA * k];
    const nombre = nombres.get(e.id) ?? e.id;
    burbujas.push({ tipo: "circulo", capa: "burbujas", c, r: BURBUJA * k }, { tipo: "texto", capa: "burbujas", p: c, texto: nombre, h: Math.max(1.4, Math.min(LETRA.eje, (LETRA.eje * 1.55 * BURBUJA) / Math.max(1, nombre.length * 1.7))), anclaH: "centro", anclaV: "medio", negrita: true });
    const R = (BURBUJA + 0.3) * k;
    const suya = rect(c[0] - R, c[1] - R, c[0] + R, c[1] + R);
    col.ocupar(suya);
    // (la línea de otro eje no cruza la burbuja)
    puestos.push(suya);
  }
  for (let i = 1; i < us.length; i++) cota({ tipo: "cota", capa: "cotas", a: [us[i - 1]!, bajo], b: [us[i]!, bajo], por: [us[i - 1]!, bajo - FUERA.cota * k], texto: rotuloCota(us[i]! - us[i - 1]!), h: LETRA.cota, sinReferencias: true });
  if (filas > 1) cota({ tipo: "cota", capa: "cotas", a: [us[0]!, bajo], b: [us[us.length - 1]!, bajo], por: [us[0]!, bajo - (FUERA.cota + FUERA.entre) * k], texto: rotuloCota(us[us.length - 1]! - us[0]!), h: LETRA.cota, sinReferencias: true });

  // ─── Las plantas: su cota a la derecha y las alturas a la izquierda ───
  const niveles = f.plantas.flatMap((p, i) => (cotas[i] !== null && cotas[i] !== undefined && cotas[i]! >= z0 - 0.05 && cotas[i]! <= z1 + 0.05 ? [{ z: cotas[i]!, texto: p.nombre ?? p.id }] : [])).sort((a, b) => a.z - b.z);
  // Lo más alto, si pasa de la última planta: una cumbrera, por la cara de arriba de sus piezas
  if (niveles.length && z1 - niveles[niveles.length - 1]!.z > 0.1) niveles.push({ z: z1, texto: "Punto más alto" });
  let techo = -Infinity;
  for (const n of niveles) {
    const [a, b] = [u1 + FUERA.nivel * k, u1 + (FUERA.nivel + 24) * k];
    // Dos plantas muy juntas: el rótulo de la de arriba, subido
    const y = Math.max(n.z, techo);
    techo = y + (2 * LETRA.nivel + 3.2) * k;
    linea("simbolos", y === n.z ? [[a, y], [b, y]] : [[a, n.z], [a + 3 * k, y], [b, y]], false, 0);
    P.push({ tipo: "relleno", capa: "simbolos", anillos: [[[a + 5 * k, y], [a + 6.2 * k, y + 1.8 * k], [a + 3.8 * k, y + 1.8 * k]]] });
    col.ocupar(rect(a, y - (LETRA.cota + 1) * k, b, y + (LETRA.nivel + 1) * k));
    const t: Primitiva[] = [
      { tipo: "texto", capa: "texto", p: [a + 7.5 * k, y + 0.7 * k], texto: conSigno(n.z), h: LETRA.nivel, negrita: true },
      { tipo: "texto", capa: "texto", p: [a + 3.8 * k, y - 0.8 * k], texto: n.texto, h: LETRA.cota, anclaV: "arriba" },
    ];
    textos.push(...t);
  }
  const altos = niveles.map((n) => n.z).filter((z, i, a) => i === 0 || z - a[i - 1]! > 5e-4);
  for (let i = 1; i < altos.length; i++) cota({ tipo: "cota", capa: "cotas", a: [u0, altos[i - 1]!], b: [u0, altos[i]!], por: [u0 - FUERA.cota * k, altos[i - 1]!], texto: rotuloCota(altos[i]! - altos[i - 1]!), h: LETRA.cota, sinReferencias: true });
  if (altos.length > 2) cota({ tipo: "cota", capa: "cotas", a: [u0, altos[0]!], b: [u0, altos[altos.length - 1]!], por: [u0 - (FUERA.cota + FUERA.entre) * k, altos[0]!], texto: rotuloCota(altos[altos.length - 1]! - altos[0]!), h: LETRA.cota, sinReferencias: true });

  // ─── Los rótulos: las diagonales primero, que son las que menos sitio tienen ───
  for (const { b, a, c, h } of barras) marcar(b.id, () => poner(aLoLargo(a, c, h, `${b.id} ${textoSeccion(seccion(b.seccion))}`), `de la barra ${b.id}`));
  const rotuladas = new Set<string>();
  for (const { v, a } of vigas) {
    if (rotuladas.has(v.id)) continue;
    rotuladas.add(v.id);
    // Por su línea media: de los dos primeros puntos de arriba y lo que baja su canto
    const suyos = vigas.filter((y) => y.v === v).sort((p, q) => largo(q.a) - largo(p.a))[0]!.a;
    const h = cantoSeccion(seccion(v.seccion)) || 0.3;
    const [p, q] = arriba(suyos.length ? suyos : a);
    marcar(v.id, () => poner(aLoLargo([p[0], p[1] - h / 2], [q[0], q[1] - h / 2], h, `${v.id} ${textoSeccion(seccion(v.seccion))}`), `de la viga ${v.id}`));
  }
  for (const { p, puntos } of sinMedidas) if (!rotuladas.has(p.id)) rotuladas.add(p.id), marcar(p.id, () => poner(aLoLargo(puntos[0]!, puntos[1]!, 0, `${p.id} ${textoSeccion(seccion(p.seccion))}`), `del pilar ${p.id}`));
  for (const [id, ts] of tramos) {
    // Un rótulo por cada sección seguida, en su tramo más alto
    ts.forEach(({ s }, i) => {
      if (i > 0 && ts[i - 1]!.s === s) return;
      let mayor = ts[i]!.q;
      for (let j = i + 1; j < ts.length && ts[j]!.s === s; j++) if (ts[j]!.q[2]![1] - ts[j]!.q[1]![1] > mayor[2]![1] - mayor[1]![1] + MM1) mayor = ts[j]!.q;
      const [x0, y0, x1, y1] = cajaDe(mayor);
      marcar(id, () => poner(aLoLargo([(x0 + x1) / 2, y0], [(x0 + x1) / 2, y1], x1 - x0, `${id} ${textoSeccion(seccion(s))}`), `del pilar ${id}`));
    });
  }
  for (const m of muros) {
    const [x0, y0, x1, y1] = cajaDe(anillo(m));
    const muro = (f.muros ?? []).find((w) => w.id === m.objeto);
    const e = muro?.espesor;
    const mat = f.materiales.find((y) => y.id === muro?.material);
    const pieza = esFabrica(mat) ? ` ${piezaFabrica(mat)}` : "";
    if (m.objeto && !rotuladas.has(m.objeto)) marcar(m.objeto, () => poner(aLoLargo([x0, (y0 + y1) / 2], [x1, (y0 + y1) / 2], y1 - y0, `${m.objeto}${pieza}${e ? ` e=${rotuloCm(e)}` : ""}`), `del muro ${m.objeto}`));
    if (m.objeto) rotuladas.add(m.objeto);
  }
  for (const c of cortes) {
    const [x0, y0, x1, y1] = cajaDe(c.a);
    const sitios: Sitio[] = [];
    for (const lejos of [0.8, 3, 6, 10, 15])
      for (const [ix, iy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
        const e: Vec2 = [ix > 0 ? x1 : x0, iy > 0 ? y1 : y0];
        const p: Vec2 = [e[0] + ix * lejos * k, e[1] + iy * lejos * k];
        sitios.push({ textos: bloque(p, [{ texto: `${c.id} ${textoSeccion(c.s)}`, h: LETRA.cota }], k, { h: ix > 0 ? "izquierda" : "derecha", v: iy > 0 ? "abajo" : "arriba" }), coste: lejos / 4, ...(lejos > 2 ? { guia: [e, p] } : {}) });
      }
    marcar(c.id, () => poner(sitios, `de ${c.id}`));
  }

  // Los ejes y las juntas de la fábrica, con el hueco de los textos que caen encima
  const cajas = [...puestos, ...cotasP.flatMap((c) => (c.tipo === "cota" ? [col.caja(partesCota(c, k).texto)] : []))];
  const conHuecos = P.flatMap((q): Primitiva[] => {
    if (q.tipo !== "linea" || (q.capa !== "ejes" && q.capa !== "juntas")) return [q];
    const b = cajaDe(q.puntos);
    const tapan = cajas.filter((t) => ((c) => c[0] <= b[2] && c[2] >= b[0] && c[1] <= b[3] && c[3] >= b[1])(cajaDe(t)));
    return tapan.length ? fueraDe(q.puntos, false, tapan, (v) => tapan.some((t) => puntoEnPoligono(v, t))).map((puntos) => ({ ...q, puntos })) : [q];
  });
  const primitivas: Primitiva[] = [...conHuecos, ...burbujas, ...cotasP, ...textos];
  const pie = cajaPrimitivas(primitivas, k);
  primitivas.push({ tipo: "texto", capa: "texto", p: [(u0 + u1) / 2, pie[1] - 5 * k], texto: `Alzado por ${x.linea ? "la línea" : "el eje"} ${plano.nombre ?? x.id}`, h: LETRA.titulo, anclaH: "centro", anclaV: "arriba", negrita: true });
  const caja = cajaPrimitivas(primitivas, k);
  return { dibujo: { id: `alzado-${x.linea ? "linea-" : ""}${x.id}`, primitivas, escala, caja }, ancho: (caja[2] - caja[0]) / k, alto: (caja[3] - caja[1]) / k, listado: x, piezas, secciones, simbolos, avisos };
}

/** Lo que se ve a cada lado del plano, m: para la nota de la lámina. */
export const PROFUNDIDAD = PROFUNDIDAD_ALZADO;

/** El centro de una línea, a la mitad de su recorrido (de sus extremos, si es quebrada). */
const medio = (t: readonly Vec2[]): Vec2 => [(t[0]![0] + t[t.length - 1]![0]) / 2, (t[0]![1] + t[t.length - 1]![1]) / 2];
const junto = (p: Vec2, q: Vec2) => Math.hypot(p[0] - q[0], p[1] - q[1]) < MM1;
const rotuloCm = (e: number) => (e * 100).toFixed(1).replace(/\.0$/, "").replace(".", ",");
const largo = (a: Poligono) => ((c) => c[2] - c[0])(cajaDe(a));
/** Los extremos del lado de arriba más largo de una viga. */
function arriba(a: Poligono): [Vec2, Vec2] {
  let mejor: [Vec2, Vec2] | null = null;
  a.forEach((p, i) => {
    const q = a[(i + 1) % a.length]!;
    const l = Math.abs(q[0] - p[0]);
    if (l < MM1) return;
    const l0 = mejor ? Math.abs(mejor[1][0] - mejor[0][0]) : 0;
    if (!mejor || l > l0 + MM1 || (l > l0 - MM1 && p[1] + q[1] > mejor[0][1] + mejor[1][1])) mejor = [p, q];
  });
  return mejor ?? [a[0]!, a[1]!];
}
