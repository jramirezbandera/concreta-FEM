/**
 * Las cargas que actúan sobre una pieza, para el espacio Cargas: al elegir un forjado, una viga, un
 * pilar o un muro, Propiedades dice qué le cae en cada caso y cuánto (la resultante, kN, ejes
 * globales), como están dibujadas en el modelo físico (`geometriaCargas`):
 *
 * - **Forjado** (losa o paño): las de superficie sobre él (su parte en la zona, si la tienen) y las
 *   de superficie por zona de su planta, por el área de la zona dentro de él (C2-h); las lineales y
 *   las puntuales de su planta, por lo que cae dentro (sin sus huecos).
 * - **Viga, pilar o muro:** las que lo nombran (en barra, empujes).
 *
 * Es lo dibujado, no el reparto del compilador: con la unión por las caras (LV), lo que cae en el
 * ancho de una viga lo lleva la viga, y una lineal por el eje de un muro, el muro.
 *
 * El peso propio va aparte, en el caso que lo lleva: el de un forjado, con su `pp` (`pesoLosa`, el
 * del compilador, A3-1); el de las barras y los muros, por metro o por m² (γ·A, γ·e), sin lo que el
 * compilador descuenta por los solapes (C2-g, C3-g).
 *
 * Lo que una viga, un pilar o una barra recibe de los faldones y de las fachadas (VC4) va aparte, en
 * `recibidasPieza`: no está escrito en ella, lo reparte el programa.
 *
 * Puro: sin IO.
 */
import { areaRegion, areaSeccion, gammaMaterial, pesoLosa, ppDePano, regionDe } from "../agente/sensatez.ts";
import { geometriaCargas, presionEn, type GeometriaCarga, type V3 } from "../agente/render/cargas.ts";
import { esReal, geometriaFaldon, resolverFaldones, type CargaPieza } from "../compilador/faldones.ts";
import { nieveObra } from "../compilador/nieve.ts";
import { calcularViento, resolverViento } from "../compilador/viento.ts";
import { coeficienteForma } from "../normas/cteNieve.ts";
import type { CargaFisica, Faldon, ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { fraccionEnRegiones, momentosInterseccion, puntoEnRegion } from "../compilador/poligonos.ts";
import type { Vec3 } from "../motor/modelo.ts";
import type { PlantillaCargas } from "./dibujo/cargas.ts";
import type { Operacion } from "./operaciones.ts";
import type { Objeto } from "./referencias.ts";
import { idCarga } from "./tablas.ts";

export type TipoPieza = "losa" | "pano" | "faldon" | "viga" | "pilar" | "barra" | "muro";

export interface CargaSobrePieza {
  carga: CargaFisica;
  /** Resultante de lo que cae en la pieza, kN, ejes globales. */
  F: V3;
  /** Sólo una parte de la carga cae en la pieza (una zona o una lineal que se sale de ella). */
  parte: boolean;
}

export interface PesoPropioPieza {
  /** El caso que lleva el peso propio (como mucho uno), o null si ninguno. */
  caso: string | null;
  /** Por unidad: kN/m² en forjados y muros, kN/m en vigas y pilares (del primer tramo). */
  unidad: number;
  queUnidad: "kN/m²" | "kN/m";
  /** El total en kN, sólo en los forjados (el del compilador). */
  total?: number;
}

export interface CargasPieza {
  tipo: TipoPieza;
  id: string;
  /** Por caso, en el orden de los casos; los casos sin cargas sobre la pieza, con la lista vacía. */
  casos: { caso: string; cargas: CargaSobrePieza[]; F: V3 }[];
  pesoPropio: PesoPropioPieza | null;
}

const cero = (): V3 => [0, 0, 0];
const sumar = (a: V3, b: readonly number[], k = 1): V3 => [a[0] + k * b[0]!, a[1] + k * b[1]!, a[2] + k * b[2]!];

/** El tipo de pieza de un id, o null si no es una pieza que reciba cargas. */
export function tipoPieza(f: ModeloFisico, id: string): TipoPieza | null {
  if (f.losas?.some((x) => x.id === id)) return "losa";
  if (f.panos?.some((x) => x.id === id)) return "pano";
  if (f.faldones?.some((x) => x.id === id)) return "faldon";
  if (f.vigas?.some((x) => x.id === id)) return "viga";
  if (f.pilares?.some((x) => x.id === id)) return "pilar";
  if (f.barras?.some((x) => x.id === id)) return "barra";
  if (f.muros?.some((x) => x.id === id)) return "muro";
  return null;
}

/** La resultante de una carga situada, kN: integrada exacta (q lineal en cada tramo y en cada empuje). */
function resultante(g: GeometriaCarga): V3 {
  let F = cero();
  for (const l of g.lineas) F = sumar(F, sumar(l.qa, l.qb), Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1], l.b[2] - l.a[2]) / 2);
  for (const p of g.puntos) F = sumar(F, p.F);
  for (const pr of g.presiones) {
    const L = Math.hypot(pr.B[0] - pr.A[0], pr.B[1] - pr.A[1]);
    const integral = (s0: number, s1: number, za: number, zb: number) => (s1 > s0 && zb > za ? (s1 - s0) * ((presionEn(pr, za) + presionEn(pr, zb)) / 2) * (zb - za) : 0);
    let I = integral(0, L, pr.zs[0], pr.zs[1]);
    for (const h of pr.huecos) I -= integral(Math.max(h.s0, 0), Math.min(h.s1, L), Math.max(h.z0, pr.zs[0]), Math.min(h.z1, pr.zs[1]));
    F = sumar(F, pr.n, I);
  }
  return F;
}

/** Lo que una carga de la planta deja en el forjado x (null si nada). */
function enForjado(c: CargaFisica, x: { id: string; planta: string; contorno: readonly Vec2[]; huecos?: readonly (readonly Vec2[])[] }, tipo: "losa" | "pano" | "faldon", crece = 1): { F: V3; parte: boolean } | null {
  if (!("planta" in c) || c.planta !== x.planta) return null;
  const r = regionDe(x);
  switch (c.tipo) {
    case "superficie": {
      // Sobre este forjado o, sin forjado, por su zona (C2-h)
      if (tipo === "faldon" || c.faldon !== undefined) {
        // VC: en todo el faldón, por su superficie real o en proyección
        if (tipo !== "faldon" || c.faldon !== x.id) return null;
        const A = areaRegion(x) * crece;
        return { F: [c.q[0] * A, c.q[1] * A, c.q[2] * A], parte: false };
      }
      const sobre = c.losa ?? c.pano;
      const suyo = sobre === undefined ? !!c.zona : sobre === x.id && (tipo === "losa" ? c.losa : c.pano) === x.id;
      if (!suyo) return null;
      const A = c.zona ? Math.abs(momentosInterseccion(r, c.zona).A) : areaRegion(x);
      if (!(A > 0)) return null;
      return { F: [c.q[0] * A, c.q[1] * A, c.q[2] * A], parte: !!c.zona };
    }
    case "lineal": {
      let L = 0;
      let total = 0;
      for (let i = 1; i < c.puntos.length; i++) {
        const [a, b] = [c.puntos[i - 1]!, c.puntos[i]!];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        total += l;
        if (l > 0) L += fraccionEnRegiones(a, b, [r]) * l;
      }
      if (!(L > 0)) return null;
      return { F: [c.q[0] * L, c.q[1] * L, c.q[2] * L], parte: L < total * (1 - 1e-12) };
    }
    case "puntual":
      return puntoEnRegion([c.x, c.y], r) ? { F: [...(c.F ?? [0, 0, 0])] as V3, parte: false } : null;
    default:
      return null;
  }
}

/** Lo que crece la superficie de un faldón para una carga: 1/cos θ si va por la real, 1 en proyección. */
function crecimiento(f: ModeloFisico, x: Faldon): (c: CargaFisica) => number {
  const g = geometriaFaldon(f, x);
  return (c) => (g.ok && c.tipo === "superficie" && esReal(f, c) ? g.valor.crece : 1);
}

/** Las cargas que actúan sobre la pieza id, por caso, y su peso propio; null si id no es una pieza que las reciba. */
export function cargasPieza(f: ModeloFisico, id: string): CargasPieza | null {
  const tipo = tipoPieza(f, id);
  if (!tipo) return null;
  const casos: CargasPieza["casos"] = [];
  const forjado = tipo === "losa" ? f.losas!.find((x) => x.id === id)! : tipo === "pano" ? f.panos!.find((x) => x.id === id)! : tipo === "faldon" ? f.faldones!.find((x) => x.id === id)! : null;
  const crece = tipo === "faldon" ? crecimiento(f, forjado as Faldon) : null;
  for (const caso of f.casos) {
    const cargas: CargaSobrePieza[] = [];
    if (forjado) {
      for (const c of f.cargas ?? []) {
        if (c.caso !== caso.id) continue;
        // Sólo lo que lo nombra: lo demás que cae en su contorno es del forjado de debajo
        const r = tipo === "faldon" && c.tipo !== "superficie" ? null : enForjado(c, forjado, tipo as "losa" | "pano" | "faldon", crece?.(c));
        if (r) cargas.push({ carga: c, ...r });
      }
    } else {
      const nombra = (c: CargaFisica) => (c.tipo === "viga" && c.viga === id) || (c.tipo === "pilar" && c.pilar === id) || (c.tipo === "barra" && c.barra === id) || (c.tipo === "empuje" && c.muro === id);
      if ((f.cargas ?? []).some((c) => c.caso === caso.id && nombra(c)))
        for (const g of geometriaCargas(f, caso.id).cargas) if (nombra(g.carga)) cargas.push({ carga: g.carga, F: resultante(g), parte: false });
    }
    casos.push({ caso: caso.id, cargas, F: cargas.reduce((s, x) => sumar(s, x.F), cero()) });
  }
  return { tipo, id, casos, pesoPropio: pesoPropioPieza(f, tipo, id) };
}

export interface RecibidaPieza {
  /** El faldón o la fachada de donde viene. */
  cara: string;
  /** La carga del usuario que se reparte; sin ella, el viento del programa. */
  carga?: string;
  /** El área con la que se toma su coeficiente de viento, m²; sin ella, no depende del área (un porche, uno a mano). */
  influencia?: number;
  /** Por metro de la pieza, desde su primer extremo; `qb`, al final si varía. */
  tramos: { desde: number; hasta: number; q: Vec3; qb?: Vec3 }[];
  F: V3;
}

/** Lo que la pieza `id` recoge de los faldones y de las fachadas en un caso, también en uno del viento del programa. */
export function recibidasPieza(f: ModeloFisico, id: string, caso: string): RecibidaPieza[] {
  if (!f.faldones?.length && !f.fachadas?.length) return [];
  const { modelo, origen } = resolverFaldones(f);
  const deViento = `${caso}@`;
  const r = new Map<string, RecibidaPieza>();
  const viento = f.casos.some((c) => c.id === caso) ? null : calcularViento(f)?.viento?.caras;
  const iCaso = viento?.variantes.findIndex((v) => v.casos.includes(caso)) ?? -1;
  if (viento && iCaso < 0) return [];
  for (const c of viento ? (resolverViento(f).modelo.cargas ?? []) : (modelo.cargas ?? [])) {
    if (c.caso !== caso || !(c.tipo === "viga" ? c.viga === id : c.tipo === "pilar" ? c.pilar === id : c.tipo === "barra" && c.barra === id)) continue;
    const x = c as CargaPieza;
    const carga = origen.get(x.id);
    const de = carga === undefined ? undefined : f.cargas!.find((y) => y.id === carga);
    const cara = viento ? (x.id.startsWith(deViento) ? x.id.slice(deViento.length).split(":")[0] : undefined) : de?.tipo === "superficie" ? de.faldon : undefined;
    if (cara === undefined) continue;
    const clave = carga ?? cara;
    const suya = viento?.caras.find((y) => y.id === cara);
    const influencia = suya?.casos[iCaso]!.zonas.some((z) => z.cpe1 !== z.cpe10) ? suya.influencia[id] : undefined;
    const y = r.get(clave) ?? { cara, ...(carga === undefined ? {} : { carga }), ...(influencia === undefined ? {} : { influencia }), tramos: [], F: cero() };
    const [desde, hasta] = [x.desde ?? 0, x.hasta ?? x.desde ?? 0];
    y.tramos.push({ desde, hasta, q: x.q, ...(x.qb ? { qb: x.qb } : {}) });
    y.F = sumar(y.F, sumar([x.q[0], x.q[1], x.q[2]], x.qb ?? x.q), (hasta - desde) / 2);
    r.set(clave, y);
  }
  for (const y of r.values()) y.tramos.sort((a, b) => a.desde - b.desde);
  return [...r.values()];
}

function pesoPropioPieza(f: ModeloFisico, tipo: TipoPieza, id: string): PesoPropioPieza | null {
  const caso = f.casos.find((c) => c.pesoPropio)?.id ?? null;
  const material = (mid: string) => f.materiales.find((m) => m.id === mid);
  const seccion = (sid: string) => f.secciones.find((s) => s.id === sid);
  const porSeccion = (sid: string): PesoPropioPieza | null => {
    const s = seccion(sid);
    const m = s && material(s.material);
    return s && m ? { caso, unidad: areaSeccion(s) * gammaMaterial(m), queUnidad: "kN/m" } : null;
  };
  switch (tipo) {
    case "losa": {
      const l = f.losas!.find((x) => x.id === id)!;
      const m = material(l.material);
      if (!m) return null;
      const A = areaRegion(l);
      const total = pesoLosa(l, m);
      return { caso, unidad: A > 0 ? total / A : 0, queUnidad: "kN/m²", total };
    }
    case "pano": {
      const p = f.panos!.find((x) => x.id === id)!;
      const pp = ppDePano(f, p);
      return pp === undefined ? null : { caso, unidad: pp, queUnidad: "kN/m²", total: pp * areaRegion(p) };
    }
    case "faldon":
      return null;
    case "viga":
      return porSeccion(f.vigas!.find((x) => x.id === id)!.seccion);
    case "pilar":
      return porSeccion(f.pilares!.find((x) => x.id === id)!.seccion);
    case "barra":
      return porSeccion(f.barras!.find((x) => x.id === id)!.seccion);
    case "muro": {
      const w = f.muros!.find((x) => x.id === id)!;
      const m = material(w.material);
      return m ? { caso, unidad: gammaMaterial(m) * w.espesor, queUnidad: "kN/m²" } : null;
    }
  }
}

const noNulo = (v: Vec3 | undefined): v is Vec3 => !!v && v.some((x) => x !== 0);

/**
 * Una carga nueva en la pieza id, en el caso de la plantilla, con sus valores (los de la herramienta
 * de su tipo, `dibujo/cargas.ts`): de superficie en todo un forjado, en barra en toda una viga o un
 * pilar, o un empuje en un muro del lado dado. El mismo objeto que la herramienta con un clic en la
 * pieza; o por qué no se puede.
 */
export function cargaEnPieza(f: ModeloFisico, t: PlantillaCargas, id: string, lado?: "izquierdo" | "derecho"): { operacion: Operacion; etiqueta: string } | string {
  const caso = t.caso;
  if (!caso || !f.casos.some((x) => x.id === caso)) return "Elija el caso activo en la barra (o cree uno con Casos).";
  const tipo = tipoPieza(f, id);
  let c: Record<string, unknown> & { tipo: CargaFisica["tipo"] };
  let que: string;
  switch (tipo) {
    case "losa":
    case "pano":
    case "faldon": {
      const q = t.superficie?.q;
      if (!noNulo(q)) return "Escriba el valor de la carga de superficie (kN/m²).";
      const x = (tipo === "losa" ? f.losas : tipo === "pano" ? f.panos : f.faldones)!.find((y) => y.id === id)!;
      c = { tipo: "superficie", planta: x.planta, q, [tipo]: id };
      que = `superficie en ${id}`;
      break;
    }
    case "viga":
    case "pilar":
    case "barra": {
      const b = t.barra ?? {};
      if (!noNulo(b.q)) return "Escriba el valor de la carga (kN/m).";
      c = { tipo, [tipo]: id, ejes: b.ejes ?? "global", q: b.q, ...(noNulo(b.qb) ? { qb: b.qb } : {}) };
      que = `en ${id}`;
      break;
    }
    case "muro": {
      const e = t.empuje ?? {};
      if (!lado) return "Elija el lado del terreno.";
      const [z0, p1] = [e.z0 ?? 0, e.p1 ?? 0];
      if (e.z1 === undefined || e.p0 === undefined) return "Escriba la altura z1 y la presión p0 del empuje.";
      if (!(e.z1 > z0)) return "z1 tiene que ser mayor que z0.";
      c = { tipo: "empuje", muro: id, lado, z0, z1: e.z1, p0: e.p0, p1 };
      que = `empuje en ${id}, lado ${lado}`;
      break;
    }
    default:
      return `${id} no es un forjado, una viga, un pilar, una barra ni un muro.`;
  }
  const nuevo = idCarga(f, caso);
  const objeto = { ...c, id: nuevo, caso } as unknown as Objeto;
  return { operacion: { op: "crear", coleccion: "cargas", objeto }, etiqueta: `Carga ${nuevo} (${que}, ${caso})` };
}

export interface ResumenTipo {
  tipo: CargaFisica["tipo"];
  n: number;
  /** Resultante, kN, ejes globales: la de superficie, la parte en los forjados de la planta (C2-h). */
  F: V3;
}

/**
 * Las cargas de un caso en una planta, por tipo: las de la planta (superficie, lineal, puntual), las
 * de sus vigas, y las de los pilares, los muros y las barras que acaban en ella (su extremo de arriba).
 */
export function resumenCaso(f: ModeloFisico, caso: string, planta: string): ResumenTipo[] {
  const vigas = new Set((f.vigas ?? []).filter((v) => v.planta === planta).map((v) => v.id));
  const pilares = new Set((f.pilares ?? []).filter((p) => p.hasta === planta).map((p) => p.id));
  const muros = new Set((f.muros ?? []).filter((m) => m.hasta === planta).map((m) => m.id));
  // Las barras que llegan a la planta: las de una cubierta están en ella; un tornapuntas, en la de arriba
  const nivel = new Map(f.plantas.map((p, k) => [p.id, k]));
  const barras = new Set((f.barras ?? []).filter((b) => ((nivel.get(b.inicio.planta) ?? 0) <= (nivel.get(b.fin.planta) ?? 0) ? b.inicio.planta : b.fin.planta) === planta).map((b) => b.id));
  const forjados = [...(f.losas ?? []).map((x) => [x, "losa"] as const), ...(f.panos ?? []).map((x) => [x, "pano"] as const), ...(f.faldones ?? []).map((x) => [x, "faldon"] as const)].filter(([x]) => x.planta === planta).map(([x, t]) => [x, t, t === "faldon" ? crecimiento(f, x as Faldon) : null] as const);
  const r = new Map<CargaFisica["tipo"], ResumenTipo>();
  const anotar = (c: CargaFisica, F: V3) => {
    const x = r.get(c.tipo) ?? { tipo: c.tipo, n: 0, F: cero() };
    r.set(c.tipo, { tipo: c.tipo, n: x.n + 1, F: sumar(x.F, F) });
  };
  const deLaPlanta = (c: CargaFisica) =>
    ("planta" in c && c.planta === planta) || (c.tipo === "viga" && vigas.has(c.viga)) || (c.tipo === "pilar" && pilares.has(c.pilar)) || (c.tipo === "barra" && barras.has(c.barra)) || (c.tipo === "empuje" && muros.has(c.muro));
  if (!(f.cargas ?? []).some((c) => c.caso === caso && deLaPlanta(c))) return [];
  for (const g of geometriaCargas(f, caso).cargas) {
    const c = g.carga;
    if (!deLaPlanta(c)) continue;
    if (c.tipo === "superficie") anotar(c, forjados.reduce((s, [x, t, k]) => sumar(s, enForjado(c, x, t, k?.(c))?.F ?? cero()), cero()));
    else anotar(c, resultante(g));
  }
  const orden: CargaFisica["tipo"][] = ["superficie", "lineal", "borde", "puntual", "viga", "pilar", "barra", "empuje"];
  return orden.filter((t) => r.has(t)).map((t) => r.get(t)!);
}

/**
 * Una carga de superficie en cada faldón de la planta, en un paso: la misma q en todos o, con «nieve», la de la obra
 * con el μ de la pendiente de cada uno (DB SE-AE 3.5.3), en proyección. No se pone donde ya hay una de ese caso; los
 * que quedan sin nieve (60° o más) tampoco la llevan.
 */
export function cargaEnFaldones(f: ModeloFisico, caso: string | undefined, planta: string, q: Vec3 | "nieve" | undefined): { operacion: Operacion; etiqueta: string } | string {
  if (!caso || !f.casos.some((x) => x.id === caso)) return "Elija el caso activo en la barra (o cree uno con Casos).";
  const nieve = q === "nieve" ? nieveObra(f) : null;
  const sk = nieve?.nieve?.skEfectiva;
  if (nieve && sk == null) return nieve.motivo ?? "La altitud de la obra no está en la tabla E.2: escriba sk en «Nieve».";
  if (!nieve && !noNulo(q as Vec3 | undefined)) return "Escriba el valor de la carga de superficie (kN/m²).";
  const suyos = (f.faldones ?? []).filter((x) => x.planta === planta);
  if (!suyos.length) return "La planta no tiene faldones: se crean en Modelo, con «Faldón».";
  const libres = suyos.filter((x) => !(f.cargas ?? []).some((c) => c.tipo === "superficie" && c.caso === caso && c.faldon === x.id));
  if (!libres.length) return `Todos los faldones de ${planta} tienen ya una carga de superficie en ${caso}.`;
  const usados = new Set<string>();
  const operaciones: Operacion[] = [];
  for (const x of libres) {
    let v = q as Vec3;
    if (nieve) {
      const g = geometriaFaldon(f, x);
      if (!g.ok) return g.problema.mensaje;
      // A la centésima: es el dato que se va a leer y a comprobar
      const qn = Math.round(100 * coeficienteForma(g.valor.pendiente) * sk!) / 100;
      if (!(qn > 0)) continue;
      v = [0, 0, -qn];
    }
    const id = idCarga(f, caso, usados);
    usados.add(id);
    operaciones.push({ op: "crear", coleccion: "cargas", objeto: { id, tipo: "superficie", caso, planta, faldon: x.id, q: v } as unknown as Objeto });
  }
  if (!operaciones.length) return "Con 60° o más la nieve no se queda en el faldón (μ = 0): no hay carga que poner.";
  return { operacion: operaciones.length === 1 ? operaciones[0]! : { op: "lote", operaciones }, etiqueta: `${nieve ? "Nieve" : "Carga"} en ${operaciones.length === 1 ? "un faldón" : `${operaciones.length} faldones`}` };
}
