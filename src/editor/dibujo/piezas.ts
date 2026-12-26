/**
 * Las herramientas de las piezas de V2c-2 (`docs/fem3d/dibujo.md` §2.4): Forjado, Hueco, Muro,
 * Apoyo y Apoyo lineal, como las de V2c-1 (`herramientas.ts`): máquinas de estados puras que reciben
 * los eventos de la vista ya enganchados y dan, al terminar, la `Operacion` (un paso de deshacer) con
 * lo mismo que daría su fila en la tabla.
 *
 * - **Forjado:** losa maciza, reticular o paño unidireccional, según la plantilla. Con «recuadro»
 *   (por defecto), un clic dentro de un recuadro cerrado por vigas, muros, apoyos lineales o bordes
 *   de forjado da su contorno por los ejes (`recuadros.ts`, V2c-c), desde el vértice más cercano al
 *   clic (el lado donde empiezan las viguetas de un unidireccional). Con «polígono», clic a clic;
 *   Intro, doble clic o un clic en el primer punto lo cierra.
 *   **La dirección** (como CYPECAD): si el contorno no va según la de Propiedades (un edificio que no
 *   es ortogonal), y siempre en un unidireccional, un segundo clic en una viga, un muro, un apoyo
 *   lineal, un eje o un lado del forjado la toma de él (el eje 1 o las viguetas, paralelos); Intro o
 *   el clic derecho dejan la de Propiedades, y Esc anula.
 *   **La pendiente** (fase LI): con una pendiente en Propiedades, un clic más en el lado bajo del
 *   forjado (el alero) lo inclina: sube desde ese lado, en perpendicular a él, con esa pendiente, desde
 *   la cota de la planta más el desnivel (`plano`, como su columna en la tabla). Una losa inclinada no
 *   pide su dirección: toma la del alero si la de Propiedades no va según él o a 90°.
 * - **Con zunchos** (por defecto, en una losa maciza o reticular y en un hueco de una losa): en el
 *   mismo paso, las vigas de borde de «Vigas de borde» (`vigasBorde.ts`) en los lados que no van sobre
 *   una viga, un muro, un apoyo lineal u otro forjado; en un hueco, sólo en los suyos. Un forjado
 *   cerrado por vigas no tiene ninguno libre y sale igual que sin la casilla.
 * - **Con ábacos** (por defecto, en un reticular; AC-e): en el mismo paso, un ábaco según las luces
 *   en cada pilar que llega al forjado (`proponerAbacosLuces`: 0,15·L a cada lado, hasta la cara del
 *   siguiente casetón), unidos como en el compilador. Sin pilares, el forjado sale sin ábacos y se avisa.
 * - **Hueco:** el primer clic dice dónde va. En un forjado, un rectángulo (dos esquinas, en los ejes
 *   del ortogonal) o un polígono, dentro de su contorno. En un muro, dos clics por su eje dan las
 *   estaciones de sus bordes (en un tramo) y las alturas, las de la plantilla sobre el suelo de la
 *   planta de abajo (la del tramo de muro que llega a la planta de la vista).
 * - **Muro:** polilínea, como una viga; un clic en el primer punto lo cierra (un núcleo, que repite
 *   el primero). Con el eje en lo dibujado o con una cara (desplazado medio espesor).
 * - **Apoyo**, un clic, y **Apoyo lineal**, una polilínea, con lo que coaccionan en la plantilla.
 *
 * Las estaciones de un hueco de muro se redondean a 1e-9 m: no son puntos del modelo, sino distancias
 * a lo largo de él (8,4 − 6 es 2,4000000000000004).
 *
 * Puro: sin IO, sin React ni DOM.
 */
import { huellaMuro, PlantaFisica } from "../../agente/render/modelo.ts";
import { cotasPlantas } from "../../compilador/cotas.ts";
import { materialDePano, seccionDePano, viguetaNoValida } from "../../compilador/vigueta.ts";
import type { ChapaEscrita } from "../chapas.ts";
import { BOVEDILLA_POR_DEFECTO, CASETON_POR_DEFECTO, desglosePano, pesoReticular, type Bovedilla, type Caseton, type DesglosePeso } from "../../compilador/pesoForjado.ts";
import { materialElastico } from "../../compilador/secciones.ts";
import type { ApoyoFisico, ApoyoLineal, HuecoMuro, Losa, ModeloFisico, Muro, PanoUnidireccional, Vec2 } from "../../compilador/fisico.ts";
import type { Seis } from "../../motor/modelo.ts";
import type { Operacion } from "../operaciones.ts";
import type { Objeto } from "../referencias.ts";
import { CHAPA_TIPICA, idNuevo, PREFIJO_MURO_FABRICA, type TipoForjado, type TipologiaVigueta } from "../tablas.ts";
import { unitario } from "./enganches.ts";
import { ESTADO_INICIAL, igual, plantasPilar, seccionValida, type Alinear, type Borrador, type ContextoHerramienta, type EstadoHerramienta, type Evento, type Paso, type Plantillas } from "./herramientas.ts";
import { contornoDesde, puntoEnPoligono, recuadroEn, recuadrosPlanta } from "./recuadros.ts";
import { operacionVigasBorde, proponerVigasBorde, zunchosHastaSuApoyo } from "../vigasBorde.ts";
import { proponerAbacosLuces, unirComoCompilador } from "../abacos.ts";
import { ayudaAbaco, borradorAbaco, pasoAbaco } from "./abaco.ts";
import { ayudaEncepado, borradorEncepado, pasoEncepado } from "./encepado.ts";
import { ayudaZapata, borradorZapata, pasoZapata } from "./zapata.ts";
import { ayudaVigaCimentacion, borradorVigaCimentacion, pasoVigaCimentacion } from "./vigaCimentacion.ts";
import { ayudaZapataCorrida, borradorZapataCorrida, pasoZapataCorrida } from "./zapataCorrida.ts";
import { ayudaZonaIncendio, borradorZonaIncendio, pasoZonaIncendio } from "./zonaIncendio.ts";
import { ayudaEscalera, borradorEscalera, pasoEscalera } from "./escalera.ts";
import { ayudaFaldon, borradorFaldon, pasoFaldon } from "./faldon.ts";
import { ayudaInclinar, borradorInclinar, flechaSube, pasoInclinar } from "./inclinar.ts";
import { anguloTramo, lado, ladoCercano, planoDesdeAlero, segunTramo } from "../pendiente.ts";
import { ayudaFachada, borradorFachada, pasoFachada } from "./fachada.ts";
import { abrirConBrochales, aEscuadra } from "../brochales.ts";
import { huecoDesdeAlzado, muroEnAlzado } from "../muros.ts";
import { comoUna } from "../gestores.ts";
import { operacionesMuroFabrica } from "./muroFabrica.ts";
import type { DatosAlzado } from "./enganches.ts";
import { cargasComunes, cargasForjadoNuevo } from "../cargasPlanta.ts";

/** `losaCimentacion` es la herramienta Forjado con el tipo «cimentación» y su propia plantilla: para quien dibuja es una cimentación, junto a las zapatas (interfaz v5). */
export const PIEZAS = ["forjado", "losaCimentacion", "hueco", "abaco", "muro", "muroFabrica", "apoyo", "apoyoLineal", "zapata", "encepado", "vigaCimentacion", "zapataCorrida", "zonaIncendio", "faldon", "fachada", "inclinar", "escalera"] as const;
export type NombrePieza = (typeof PIEZAS)[number];
export const esPieza = (h: string): h is NombrePieza => (PIEZAS as readonly string[]).includes(h);

export interface PlantillaForjado {
  /** Un clic dentro de un recuadro cerrado (por defecto) o un polígono a clics. */
  modo?: "recuadro" | "poligono";
  tipo?: TipoForjado;
  /** El nombre de los forjados nuevos, lo que se rotula en planta («Reticular 25+5/72»); sin él, el id y el tipo. */
  nombre?: string;
  /** Canto total (maciza y reticular). */
  espesor?: number;
  /** Fase DN: desnivel de la cara superior respecto a la cota de la planta, m (negativo, más bajo). Inclinado, el del alero. */
  desnivel?: number;
  /** Fase LI: pendiente, % (vacío o 0, horizontal); el alero, con un clic tras el contorno. No en una losa de cimentación. */
  pendiente?: number;
  material?: string;
  pp?: number;
  /** Eje 1 de la losa (nervios de un reticular) o dirección de las viguetas, ° desde +X. */
  direccion?: number;
  /** Reticular: entre nervios; unidireccional: entre viguetas. */
  intereje?: number;
  nervio?: number;
  capa?: number;
  /** Reticular: el casetón, para el peso propio (por defecto, `CASETON_POR_DEFECTO`). */
  caseton?: Caseton;
  /** Unidireccional (UN): de qué son las viguetas. Sin decirlo, las de su `seccion` o, sin ella, de hormigón. */
  vigueta?: TipologiaVigueta;
  /** Viguetas de hormigón: el canto de la bovedilla, m (el nervio, la capa y el material, en sus campos). */
  cantoBovedilla?: number;
  /** Chapa colaborante (UN4): el perfil y su espesor; el canto va en `espesor`. */
  chapa?: ChapaEscrita;
  /** Viguetas metálicas y de madera: su sección (también, una T de hormigón de los proyectos de antes). */
  seccion?: string;
  /** Viguetas metálicas y de madera: pasan de un vano al siguiente (por defecto, no: cada vano se apoya en sus vigas). */
  continuas?: boolean;
  /** Unidireccional: la bovedilla, para el peso propio (por defecto, `BOVEDILLA_POR_DEFECTO`). */
  bovedilla?: Bovedilla;
  /** Maciza y reticular: las vigas de borde en los lados libres (por defecto, sí). */
  zunchos?: boolean;
  /** Ancho de esas vigas, m (por defecto, `ANCHO_ZUNCHO`); el canto, el del forjado. */
  anchoZuncho?: number;
  /** Reticular: un ábaco según las luces en cada pilar que llega al forjado (por defecto, sí; AC-e). */
  abacos?: boolean;
  /** CP: las cargas muertas y el uso que llevan ya todos los forjados de la planta (por defecto, sí). */
  cargasPlanta?: boolean;
  /** Cimentación (LC2): el balasto vertical, kN/m³ (obligatorio). */
  balasto?: number;
  /** Cimentación: el balasto horizontal kh, kN/m³; sin él, lo horizontal coartado (por defecto). */
  kh?: number;
  /** Cimentación: la tensión admisible del terreno, kN/m² (sólo para el aviso). */
  tensionAdmisible?: number;
}

/** De qué son las viguetas de la plantilla. */
export function tipologiaPlantilla(m: ModeloFisico, t: PlantillaForjado): TipologiaVigueta {
  if (t.vigueta) return t.vigueta;
  const s = m.secciones.find((x) => x.id === t.seccion);
  const mat = s && m.materiales.find((x) => x.id === s.material)?.tipo;
  return mat === "acero" ? "metalica" : mat === "madera" ? "madera" : "hormigon";
}

/** Lo que dice de sus viguetas el paño de la plantilla; undefined si falta algo. */
export function viguetaPlantilla(m: ModeloFisico, t: PlantillaForjado): Pick<PanoUnidireccional, "intereje" | "vigueta" | "chapa" | "seccion" | "capa" | "continuas"> | undefined {
  const tp = tipologiaPlantilla(m, t);
  if (tp === "chapa") {
    if (!t.chapa || !(t.espesor! > 0) || !materialValido(m, t.material)) return undefined;
    // Sin viguetas: el intereje es el ancho de las franjas en que se calcula
    return { intereje: CHAPA_TIPICA.intereje, chapa: { ...t.chapa, canto: t.espesor!, material: t.material! }, ...(t.continuas ? { continuas: true } : {}) };
  }
  if (!(t.intereje! > 0)) return undefined;
  if (tp === "hormigon" && !t.seccion) {
    const [ancho, bovedilla, capa] = [t.nervio, t.cantoBovedilla, t.capa];
    if (!(ancho! > 0 && bovedilla! > 0 && capa! > 0) || !materialValido(m, t.material)) return undefined;
    return { intereje: t.intereje!, vigueta: { ancho: ancho!, bovedilla: bovedilla!, capa: capa!, material: t.material! } };
  }
  if (!seccionValida(m, t.seccion)) return undefined;
  return {
    intereje: t.intereje!,
    seccion: t.seccion!,
    ...(tp === "metalica" ? { ...(t.capa !== undefined ? { capa: t.capa } : {}), ...(t.continuas ? {} : { continuas: false }) } : {}),
    ...(tp === "madera" && t.continuas ? { continuas: true } : {}),
  };
}

/**
 * El pp que tomará un forjado de la plantilla sin pp escrito (`pesoForjado.ts`), para enseñarlo;
 * undefined si no sale (falta un dato, casetón "perdido" o una vigueta que no es una T).
 */
export function pesoPlantillaForjado(m: ModeloFisico, t: PlantillaForjado): DesglosePeso | undefined {
  const tipo = t.tipo ?? "maciza";
  if (tipo === "unidireccional") {
    const v = viguetaPlantilla(m, t);
    if (!v) return undefined;
    const p: PanoUnidireccional = { id: "·", planta: "", contorno: [], direccion: 0, ...v, ...(t.bovedilla ? { bovedilla: t.bovedilla } : {}) };
    return desglosePano(p, seccionDePano(m, p), materialDePano(m, p));
  }
  const mat = m.materiales.find((x) => x.id === t.material);
  const h = t.espesor;
  if (!mat || !(h! > 0)) return undefined;
  const g = materialElastico(mat).peso;
  if (tipo === "maciza" || tipo === "cimentacion") return { hormigon: h!, gamma: g, hueco: 0, pesoHueco: 0, relleno: 0, metodo: "estimado", pp: g * h! };
  const [s, bw, hf] = [t.intereje, t.nervio, t.capa];
  if (!(s! > 0 && bw! > 0 && hf! > 0 && bw! < s! && hf! < h!)) return undefined;
  return pesoReticular({ h: h!, hf: hf!, bw: bw!, s: s! }, g, t.caseton);
}

export interface PlantillaHueco {
  /** En un forjado: rectángulo (por defecto) o polígono. */
  modo?: "rectangulo" | "poligono";
  /** En un muro: alturas de sus bordes sobre el suelo de la planta de abajo, m (por defecto, 0 y 2,1). */
  z0?: number;
  z1?: number;
  /** Las vigas de borde en los lados del hueco (por defecto, sí), de este ancho en una losa; en un forjado de viguetas, sus brochales. */
  zunchos?: boolean;
  anchoZuncho?: number;
}

/** Ancho por defecto de los zunchos, m (el de la regla de la skill). */
export const ANCHO_ZUNCHO = 0.3;

export interface PlantillaMuro {
  desde?: string;
  hasta?: string;
  espesor?: number;
  material?: string;
  base?: Muro["base"];
  /** Lo dibujado es el eje (por defecto) o su cara izquierda o derecha, según el sentido del dibujo. */
  alinear?: Alinear;
}

export interface PlantillaApoyo {
  coartados?: Seis<boolean>;
}

/** Lo que coacciona un apoyo, con su nombre (los de la plantilla). */
export const COARTADOS: Readonly<Record<"empotrado" | "articulado" | "uz", Seis<boolean>>> = {
  empotrado: [true, true, true, true, true, true],
  articulado: [true, true, true, false, false, false],
  uz: [false, false, true, false, false, false],
};

/** Huecos de muro por defecto: una puerta. */
export const HUECO_MURO = { z0: 0, z1: 2.1 } as const;

const r9 = (v: number) => Math.round(v * 1e9) / 1e9 + 0;
const dist = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const hecho = (operacion: Operacion, etiqueta: string): Paso => ({ estado: ESTADO_INICIAL, hecho: { operacion, etiqueta } });
const crear = (coleccion: Extract<Operacion, { op: "crear" }>["coleccion"], objeto: object): Operacion => ({ op: "crear", coleccion, objeto: objeto as unknown as Objeto });

// ─── Lo común ───────────────────────────────────────────────────────────────────────────────────

/**
 * Una polilínea a clics: el mismo punto otra vez (el segundo clic de un doble clic) no añade nada;
 * con `cerrable`, un clic en el primero (con tres o más) la termina cerrada; Intro o doble clic la
 * terminan abierta; Retroceso quita el último.
 */
export function pasoPolilinea(e: EstadoHerramienta, ev: Evento, o: { min: number; cerrable: boolean; que: string; terminar: (ps: Vec2[], cerrada: boolean) => Paso }): Paso {
  switch (ev.tipo) {
    case "punto": {
      const ps = e.puntos;
      const u = ps[ps.length - 1];
      if (u && igual(u.p, ev.p)) return { estado: e };
      if (o.cerrable && ps.length >= 3 && igual(ps[0]!.p, ev.p)) return o.terminar(ps.map((x) => x.p), true);
      return { estado: { ...e, puntos: [...ps, { p: ev.p }] } };
    }
    case "retroceso":
      return { estado: { ...e, puntos: e.puntos.slice(0, -1) } };
    case "terminar":
      if (e.puntos.length < o.min) return { estado: e, ...(e.puntos.length ? { error: `${o.que} necesita al menos ${o.min} puntos.` } : {}) };
      return o.terminar(
        e.puntos.map((x) => x.p),
        false,
      );
    default:
      return { estado: e };
  }
}

/** El forjado de la planta en el que cae q (dentro de su contorno y fuera de sus huecos), o null. */
export function forjadoEn(m: ModeloFisico, planta: string, q: Vec2): { id: string; coleccion: "losas" | "panos"; f: Losa | PanoUnidireccional } | null {
  for (const [coleccion, xs] of [
    ["losas", m.losas],
    ["panos", m.panos],
  ] as const)
    for (const f of xs ?? []) if (f.planta === planta && puntoEnPoligono(q, f.contorno) && !(f.huecos ?? []).some((h) => puntoEnPoligono(q, h))) return { id: f.id, coleccion, f };
  return null;
}

/** Distancia de q al borde del polígono p. */
export function distBorde(q: Vec2, p: readonly Vec2[]): number {
  let d = Infinity;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) d = Math.min(d, distTramo(q, p[j]!, p[i]!).d);
  return d;
}

/** Proyección de q en ab: el punto, su parámetro y la distancia. */
function distTramo(q: Vec2, a: Vec2, b: Vec2): { p: Vec2; t: number; d: number } {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2)) : 0;
  const p: Vec2 = t === 0 ? a : t === 1 ? b : dx === 0 ? [a[0], q[1]] : dy === 0 ? [q[0], a[1]] : [a[0] + t * dx, a[1] + t * dy];
  return { p, t, d: dist(p, q) };
}

/** El punto de la polilínea más cercano a q: tramo, estación (sin redondear) y distancia. */
export function estacion(ps: readonly Vec2[], q: Vec2): { tramo: number; s: number; p: Vec2; d: number } {
  let mejor = { tramo: 0, s: 0, p: ps[0]!, d: Infinity };
  let s0 = 0;
  for (let i = 0; i + 1 < ps.length; i++) {
    const [a, b] = [ps[i]!, ps[i + 1]!];
    const x = distTramo(q, a, b);
    if (x.d < mejor.d) mejor = { tramo: i, s: s0 + dist(a, x.p), p: x.p, d: x.d };
    s0 += dist(a, b);
  }
  return mejor;
}

/**
 * La polilínea desplazada d en perpendicular (a la izquierda del sentido del dibujo si d > 0), con
 * los vértices en los cruces de los tramos desplazados; cerrada si repite el primero. Con tramos
 * paralelos a X o a Y, los números se suman tal cual.
 */
export function desplazar(ps: readonly Vec2[], d: number): Vec2[] {
  if (d === 0 || ps.length < 2) return [...ps];
  const cerrada = ps.length > 3 && igual(ps[0]!, ps[ps.length - 1]!);
  const base = cerrada ? ps.slice(0, -1) : ps;
  const n = base.length;
  const lineas = Array.from({ length: cerrada ? n : n - 1 }, (_, i) => {
    const [a, b] = [base[i]!, base[(i + 1) % n]!];
    const l = dist(a, b);
    const t: Vec2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const mover = (p: Vec2): Vec2 => [p[0] - d * t[1], p[1] + d * t[0]];
    return { a: mover(a), b: mover(b), t };
  });
  const corte = (u: (typeof lineas)[number], v: (typeof lineas)[number]): Vec2 => {
    if (u.t[1] === 0 && v.t[0] === 0) return [v.a[0], u.a[1]];
    if (u.t[0] === 0 && v.t[1] === 0) return [u.a[0], v.a[1]];
    const den = u.t[0] * v.t[1] - u.t[1] * v.t[0];
    if (Math.abs(den) < 1e-12) return v.a;
    const k = ((v.a[0] - u.a[0]) * v.t[1] - (v.a[1] - u.a[1]) * v.t[0]) / den;
    return [u.a[0] + k * u.t[0], u.a[1] + k * u.t[1]];
  };
  if (cerrada) {
    const r = lineas.map((v, i) => corte(lineas[(i - 1 + lineas.length) % lineas.length]!, v));
    return [...r, r[0]!];
  }
  return [lineas[0]!.a, ...lineas.slice(1).map((v, i) => corte(lineas[i]!, v)), lineas[lineas.length - 1]!.b];
}

const materialValido = (m: ModeloFisico, x: string | undefined) => !!x && m.materiales.some((y) => y.id === x);

// ─── Con zunchos ─────────────────────────────────────────────────────────────────────────────────

/**
 * `op` (que crea la losa o le pone un hueco; `losa`, como queda) y, en el mismo paso, sus vigas de
 * borde en los anillos `anillos`. Sin lados libres, `op` tal cual; si no se pueden poner, `op` con
 * un aviso.
 */
function conZunchos(ctx: ContextoHerramienta, op: Operacion, etiqueta: string, losa: Losa, ancho: number | undefined, anillos?: ReadonlySet<number>): Paso {
  const m = ctx.modelo;
  const losas = m.losas ?? [];
  const m2: ModeloFisico = { ...m, losas: losas.some((x) => x.id === losa.id) ? losas.map((x) => (x.id === losa.id ? losa : x)) : [...losas, losa] };
  const todas = proponerVigasBorde(m2, losa.id, ancho ?? ANCHO_ZUNCHO, losa.espesor, undefined, anillos);
  // Los de un hueco, hasta la viga que tienen al lado
  const p = "error" in todas || !anillos ? todas : zunchosHastaSuApoyo(m2, todas);
  // P-20: sin lados libres no hay zunchos que poner, y no es un aviso (salía en color de aviso, como un fallo)
  if ("error" in p) return p.cerrada ? hecho(op, etiqueta) : { estado: ESTADO_INICIAL, hecho: { operacion: op, etiqueta, avisos: [`Sin zunchos: ${p.error}`] } };
  const z = operacionVigasBorde(m2, p);
  if (!z || z.op !== "lote") return hecho(op, etiqueta);
  const avisos = p.avisos;
  const n = p.vigas.length;
  return { estado: ESTADO_INICIAL, hecho: { operacion: { op: "lote", operaciones: [op, ...z.operaciones] }, etiqueta: `${etiqueta} con ${n} ${n === 1 ? "zuncho" : "zunchos"}`, ...(avisos.length ? { avisos } : {}) } };
}

// ─── Forjado ────────────────────────────────────────────────────────────────────────────────────

/** La plantilla de la Losa de cimentación, como la de un forjado: por polígono salvo que se diga (en la cimentación no hay vigas que cierren un recuadro). */
export const plantillaLosaCimentacion = (t: PlantillaForjado | undefined): PlantillaForjado => ({ ...t, tipo: "cimentacion", modo: t?.modo ?? "poligono" });
const conLosaCimentacion = <T extends { forjado?: PlantillaForjado; losaCimentacion?: PlantillaForjado }>(t: T): T => ({ ...t, forjado: plantillaLosaCimentacion(t.losaCimentacion) });

/** Lo que le falta a la plantilla de Forjado para dibujar, o null. */
export function faltaForjado(m: ModeloFisico, t: PlantillaForjado): string | null {
  const positivo = (v: number | undefined) => v !== undefined && v > 0;
  const tipo = t.tipo ?? "maciza";
  if (tipo === "unidireccional") {
    const tp = tipologiaPlantilla(m, t);
    if (tp === "chapa") {
      if (!t.chapa) return "Elija en Propiedades la chapa.";
      if (!positivo(t.espesor)) return "Escriba en Propiedades el canto del forjado.";
      const v = viguetaPlantilla(m, t);
      if (!v) return "Elija en Propiedades el hormigón del forjado (o cree uno).";
      const mal = viguetaNoValida({ id: "·", planta: "", contorno: [], direccion: 0, ...v }, (id) => m.materiales.find((x) => x.id === id));
      return mal && `${mal[0]!.toUpperCase()}${mal.slice(1)}.`;
    }
    if (!positivo(t.intereje)) return "Escriba en Propiedades el intereje de las viguetas.";
    if (tp === "hormigon" && !t.seccion) {
      if (!positivo(t.nervio) || !positivo(t.cantoBovedilla) || !positivo(t.capa)) return "Escriba en Propiedades el nervio, el canto de la bovedilla y la capa.";
      if (t.nervio! >= t.intereje!) return "El nervio tiene que ser más estrecho que el intereje.";
      if (!materialValido(m, t.material)) return "Elija en Propiedades el hormigón del forjado (o cree uno).";
      return null;
    }
    if (!seccionValida(m, t.seccion)) return `Elija en Propiedades ${tp === "metalica" ? "el perfil" : "la sección"} de la vigueta (o cree ${tp === "metalica" ? "uno" : "una"}).`;
    if (tp === "madera" && t.pp === undefined) return "Con viguetas de madera, escriba en Propiedades el peso propio del forjado (con su tablero).";
    return null;
  }
  if (!positivo(t.espesor)) return `Escriba en Propiedades el canto ${tipo === "cimentacion" ? "de la losa" : "del forjado"}.`;
  if (!materialValido(m, t.material)) return `Elija en Propiedades el material ${tipo === "cimentacion" ? "de la losa" : "del forjado"} (o cree uno).`;
  if (tipo === "reticular") {
    if (!positivo(t.intereje) || !positivo(t.nervio) || !positivo(t.capa)) return "Escriba en Propiedades el intereje, el nervio y la capa del reticular.";
    if (t.caseton === "perdido" && t.pp === undefined) return "Con un casetón perdido de otro material, escriba en Propiedades el peso propio del reticular.";
  }
  if (tipo === "cimentacion" && !positivo(t.balasto)) return "Escriba en Propiedades el balasto del terreno (kN/m³).";
  return null;
}

/** El forjado de la plantilla con ese contorno y, en el mismo paso, las cargas que ya llevan todos los de su planta (CP). */
function forjadoCon(ctx: ContextoHerramienta, contorno: Vec2[], direccion?: number, plano?: Losa["plano"]): Paso | string {
  const r = forjadoSinCargas(ctx, contorno, direccion, plano);
  const t = ctx.plantillas.forjado ?? {};
  if (typeof r === "string" || !r.hecho || t.cargasPlanta === false || t.tipo === "cimentacion") return r;
  const comunes = cargasComunes(ctx.modelo, ctx.planta);
  if (!comunes) return r;
  const op = r.hecho.operacion;
  const ops = op.op === "lote" ? op.operaciones : [op];
  const nuevo = ops[0]!;
  if (nuevo.op !== "crear" || (nuevo.coleccion !== "losas" && nuevo.coleccion !== "panos")) return r;
  const m2: ModeloFisico = { ...ctx.modelo, [nuevo.coleccion]: [...((ctx.modelo[nuevo.coleccion] as readonly unknown[] | undefined) ?? []), nuevo.objeto] };
  const cargas = cargasForjadoNuevo(m2, ctx.planta, nuevo.objeto.id, comunes);
  if (!cargas.length) return r;
  return { ...r, hecho: { ...r.hecho, operacion: { op: "lote", operaciones: [...ops, ...cargas] }, etiqueta: `${r.hecho.etiqueta}, con las cargas de la planta` } };
}

/** El forjado de la plantilla con ese contorno (y la dirección `direccion`, si se da), o por qué no. */
function forjadoSinCargas(ctx: ContextoHerramienta, contorno: Vec2[], direccion?: number, plano?: Losa["plano"]): Paso | string {
  const m = ctx.modelo;
  const t0 = { ...(ctx.plantillas.forjado ?? {}), ...(direccion !== undefined ? { direccion } : {}) };
  // Inclinado: la cota va en los puntos del plano (con el desnivel del alero), no en `desnivel`
  const t = plano ? { ...t0, desnivel: undefined } : t0;
  const tipo = t.tipo ?? "maciza";
  // Que no pise otro forjado: ningún vértice de uno dentro del otro
  for (const q of contorno) {
    const f = forjadoEn(m, ctx.planta, q);
    if (f && distBorde(q, f.f.contorno) > 1e-9) return `Se solaparía con el forjado ${f.id}.`;
  }
  for (const f of [...(m.losas ?? []), ...(m.panos ?? [])])
    if (f.planta === ctx.planta && f.contorno.some((q) => puntoEnPoligono(q, contorno) && distBorde(q, contorno) > 1e-9)) return `Se solaparía con el forjado ${f.id}.`;
  const positivo = (v: number | undefined) => v !== undefined && v > 0;
  const nombre = t.nombre?.trim();
  const falta = faltaForjado(m, t);
  if (falta) return falta;
  if (tipo === "unidireccional") {
    const id = idNuevo(m, "F");
    const pano: PanoUnidireccional = {
      id,
      ...(nombre ? { nombre } : {}),
      planta: ctx.planta,
      contorno,
      direccion: t.direccion ?? 0,
      ...viguetaPlantilla(m, t)!,
      ...(t.desnivel ? { desnivel: t.desnivel } : {}),
      ...(plano ? { plano } : {}),
      ...(t.pp !== undefined ? { pp: t.pp } : {}),
      ...(t.bovedilla && t.bovedilla !== BOVEDILLA_POR_DEFECTO ? { bovedilla: t.bovedilla } : {}),
    };
    if (t.pp === undefined && !desglosePano(pano, seccionDePano(m, pano), materialDePano(m, pano)))
      return "Con esa vigueta el peso no sale solo: escriba en Propiedades el peso propio del forjado (con las bovedillas).";
    return hecho(crear("panos", pano), `Forjado ${id} (unidireccional)`);
  }
  let reticular: Losa["reticular"];
  if (tipo === "reticular") {
    reticular = { intereje: t.intereje!, nervio: t.nervio!, capa: t.capa!, ...(t.caseton && t.caseton !== CASETON_POR_DEFECTO ? { caseton: t.caseton } : {}) };
  }
  // LC2: una losa de cimentación, con su balasto (lo horizontal, coartado salvo con kh)
  let cimentacion: Losa["cimentacion"];
  if (tipo === "cimentacion") {
    cimentacion = { balasto: t.balasto!, ...(positivo(t.kh) ? { horizontal: { kh: t.kh! } } : {}), ...(positivo(t.tensionAdmisible) ? { tensionAdmisible: t.tensionAdmisible! } : {}) };
  }
  const id = idNuevo(m, "L");
  let losa: Losa = { id, ...(nombre ? { nombre } : {}), planta: ctx.planta, contorno, espesor: t.espesor!, ...(t.desnivel ? { desnivel: t.desnivel } : {}), ...(plano ? { plano } : {}), material: t.material!, ...(t.pp !== undefined ? { pp: t.pp } : {}), ...(t.direccion ? { eje1: t.direccion } : {}), ...(reticular ? { reticular } : {}), ...(cimentacion ? { cimentacion } : {}) };
  let etiqueta = cimentacion ? `Losa de cimentación ${id}` : `Forjado ${id} (${tipo})`;
  // AC-e: los ábacos según las luces, en la misma losa (sin pilares, se avisa: AC-d pedirá uno en cada uno)
  let avisoAbacos: string | null = null;
  if (reticular && t.abacos !== false) {
    const m2: ModeloFisico = { ...m, losas: [...(m.losas ?? []), losa] };
    const p = proponerAbacosLuces(m2, id);
    if ("error" in p || !p.nuevos.length) avisoAbacos = "Sin ábacos: ningún pilar llega al forjado. Al poner los pilares, póngale los suyos con la herramienta Ábaco.";
    else {
      const u = unirComoCompilador(m2, losa, p.nuevos.map((x) => x.poligono), ...((ctx.toleranciaAbacos !== undefined ? [ctx.toleranciaAbacos] : []) as [number?]));
      losa = { ...losa, reticular: { ...reticular, abacos: u.abacos } };
      etiqueta += ` con ${u.abacos.length} ${u.abacos.length === 1 ? "ábaco" : "ábacos"}`;
    }
  }
  // Una losa de cimentación no lleva zunchos: apoya en el terreno
  const r = t.zunchos === false || cimentacion ? hecho(crear("losas", losa), etiqueta) : conZunchos(ctx, crear("losas", losa), etiqueta, losa, t.anchoZuncho);
  if (avisoAbacos && r.hecho) r.hecho.avisos = [...(r.hecho.avisos ?? []), avisoAbacos];
  return r;
}

const comoPaso = (e: EstadoHerramienta, r: Paso | string): Paso => (typeof r === "string" ? { estado: e, error: r } : r);

/** El contorno del recuadro que encierra q (sin forjado), o por qué no. */
function recuadroPara(ctx: ContextoHerramienta, q: Vec2): Vec2[] | string {
  const ya = forjadoEn(ctx.modelo, ctx.planta, q);
  if (ya) return `Ya hay un forjado (${ya.id}) ahí.`;
  const r = recuadroEn(recuadrosPlanta(ctx.modelo, ctx.planta, ctx.indice), q);
  if (!r) return "Ahí no hay ningún recuadro cerrado por vigas, muros, apoyos lineales o bordes de forjado: dibújelo como polígono (Propiedades).";
  if (!r.simple) return "Ese recuadro no es un polígono simple (lo cruza una pieza suelta): dibújelo como polígono (Propiedades).";
  return contornoDesde(r.anillo, q);
}

/** ¿Todos los lados del contorno van según `direccion` o a 90° de ella? */
function contornoAlineado(contorno: readonly Vec2[], direccion: number): boolean {
  for (let i = 0, j = contorno.length - 1; i < contorno.length; j = i++) {
    const d = (((anguloTramo(contorno[j]!, contorno[i]!) - direccion) % 90) + 90) % 90;
    if (Math.min(d, 90 - d) > 1e-6) return false;
  }
  return true;
}

/**
 * ¿Pide el forjado su dirección con un clic? Cuando el contorno no va según la de Propiedades (un
 * edificio que no es ortogonal) y siempre en un unidireccional (las viguetas, según X o según Y).
 */
function pideDireccion(ctx: ContextoHerramienta, contorno: readonly Vec2[]): boolean {
  const t = ctx.plantillas.forjado ?? {};
  return (t.tipo ?? "maciza") === "unidireccional" || !contornoAlineado(contorno, t.direccion ?? 0);
}

/**
 * El tramo que da la dirección del forjado con un clic en q: el de la viga, el muro, el apoyo lineal o
 * el eje de replanteo bajo el cursor (a ≤ radio), o el lado más cercano del propio contorno.
 */
export function tramoDireccion(ctx: ContextoHerramienta, contorno: readonly Vec2[], q: Vec2, radio: number): [Vec2, Vec2] | null {
  let mejor: { s: [Vec2, Vec2]; d: number } | null = null;
  const probar = (a: Vec2, b: Vec2, d: number) => {
    if ((a[0] !== b[0] || a[1] !== b[1]) && d <= radio && (!mejor || d < mejor.d)) mejor = { s: [a, b], d };
  };
  for (const s of ctx.indice.siluetas) {
    if (s.tipo !== "viga" && s.tipo !== "muro" && s.tipo !== "apoyoLineal" && s.tipo !== "eje") continue;
    // Las vigas y los muros, por su ancho (su distancia); los ejes, por su línea (la suya es a las burbujas)
    const dObjeto = s.tipo === "eje" ? 0 : s.distancia(q, radio);
    if (dObjeto > radio) continue;
    for (const ps of s.abiertos) {
      // El tramo de ese objeto más cercano a q, con la distancia del objeto
      let k = -1;
      let dk = Infinity;
      for (let i = 0; i + 1 < ps.length; i++) {
        const d = distTramo(q, ps[i]!, ps[i + 1]!).d;
        if (d < dk) [k, dk] = [i, d];
      }
      if (k >= 0) probar(ps[k]!, ps[k + 1]!, s.tipo === "eje" ? dk : dObjeto);
    }
  }
  for (let i = 0, j = contorno.length - 1; i < contorno.length; j = i++) probar(contorno[j]!, contorno[i]!, distTramo(q, contorno[j]!, contorno[i]!).d);
  return (mejor as { s: [Vec2, Vec2] } | null)?.s ?? null;
}

// ─── La pendiente (LI) ──────────────────────────────────────────────────────────────────────────

/** La pendiente de la plantilla (en tanto por uno), si el forjado sale inclinado; 0 si no. */
function pendienteForjado(ctx: ContextoHerramienta): number {
  const t = ctx.plantillas.forjado ?? {};
  return (t.tipo ?? "maciza") !== "cimentacion" && t.pendiente !== undefined && t.pendiente > 0 ? t.pendiente / 100 : 0;
}

/** El lado del contorno más cercano a q: el alero que se elegiría con un clic ahí. */
const ladoAlero = (contorno: readonly Vec2[], q: Vec2): [Vec2, Vec2] => lado(contorno, ladoCercano(contorno, q));

/** El forjado inclinado con el alero ab (y la dirección elegida antes, si la hay), o por qué no. */
function forjadoConAlero(ctx: ContextoHerramienta, contorno: Vec2[], a: Vec2, b: Vec2, elegida?: number): Paso | string {
  const t = ctx.plantillas.forjado ?? {};
  const tipo = t.tipo ?? "maciza";
  let direccion = elegida ?? t.direccion ?? 0;
  if (!segunTramo(direccion, a, b)) {
    // Una losa toma la del alero (su eje 1 tiene que ir según la pendiente o según la horizontal); las viguetas, no
    if (tipo === "unidireccional") return `Las viguetas (${num(direccion)}°) tienen que ir según la pendiente o según el alero (${num(anguloTramo(a, b))}°): elija otro lado, o Esc y otra dirección.`;
    direccion = anguloTramo(a, b);
  }
  const { plano } = planoDesdeAlero(contorno, a, b, pendienteForjado(ctx), t.desnivel ?? 0);
  return forjadoCon(ctx, contorno, direccion, plano);
}

/** El contorno ya está: el forjado, o el paso que pide su dirección o su alero. */
function conContorno(e: EstadoHerramienta, ctx: ContextoHerramienta, contorno: Vec2[]): Paso {
  // Lo que falte en Propiedades se dice ya, no tras el segundo clic
  const r = forjadoCon(ctx, contorno);
  if (typeof r === "string") return comoPaso(e, r);
  const inclinado = pendienteForjado(ctx) > 0;
  // Una losa inclinada no pide la dirección: la toma del alero si hace falta (un unidireccional, sí)
  if (pideDireccion(ctx, contorno) && (!inclinado || (ctx.plantillas.forjado?.tipo ?? "maciza") === "unidireccional")) return { estado: { puntos: contorno.map((p) => ({ p })), orientar: true } };
  if (inclinado) return { estado: { puntos: contorno.map((p) => ({ p })), alero: true } };
  return r;
}

function pasoForjado(e: EstadoHerramienta, ev: Evento, ctx: ContextoHerramienta): Paso {
  const t = ctx.plantillas.forjado ?? {};
  if (e.orientar) {
    const contorno = e.puntos.map((x) => x.p);
    if (ev.tipo === "retroceso") return { estado: ESTADO_INICIAL };
    // Intro o el clic derecho: la de Propiedades
    // Inclinado, falta aún el alero
    const seguir = (direccion: number | undefined): Paso => (pendienteForjado(ctx) > 0 ? { estado: { puntos: e.puntos, alero: true, ...(direccion !== undefined ? { direccion } : {}) } } : comoPaso(e, forjadoCon(ctx, contorno, direccion)));
    if (ev.tipo === "terminar") return seguir(undefined);
    if (ev.tipo !== "punto") return { estado: e };
    const s = tramoDireccion(ctx, contorno, ev.cursor ?? ev.p, ev.radio ?? 0);
    if (!s) return { estado: e, error: `Ahí no hay ninguna viga, muro, eje ni lado del forjado: haga clic encima de uno (o Intro para dejar ${num(t.direccion ?? 0)}°).` };
    return seguir(anguloTramo(s[0], s[1]));
  }
  if (e.alero) {
    const contorno = e.puntos.map((x) => x.p);
    if (ev.tipo === "retroceso") return { estado: ESTADO_INICIAL };
    if (ev.tipo !== "punto") return { estado: e };
    const [a, b] = ladoAlero(contorno, ev.cursor ?? ev.p);
    return comoPaso(e, forjadoConAlero(ctx, contorno, a, b, e.direccion));
  }
  if ((t.modo ?? "recuadro") === "recuadro") {
    if (ev.tipo !== "punto") return { estado: e };
    const c = recuadroPara(ctx, ev.cursor ?? ev.p);
    return typeof c === "string" ? { estado: e, error: c } : conContorno(e, ctx, c);
  }
  return pasoPolilinea(e, ev, { min: 3, cerrable: true, que: "Un forjado", terminar: (ps) => conContorno(e, ctx, ps) });
}

/** Un número con coma decimal y hasta 2 decimales, para los textos. */
const num = (v: number) => String(Math.round(v * 100) / 100).replace(".", ",");

// ─── Hueco ──────────────────────────────────────────────────────────────────────────────────────

/** El rectángulo de esquinas a y c en los ejes del ortogonal (antihorario, desde a si a es la de abajo a la izquierda). */
export function rectangulo(a: Vec2, c: Vec2, direccion: number): Vec2[] {
  const d = unitario(direccion);
  const n: Vec2 = [-d[1] + 0, d[0]];
  const u = (c[0] - a[0]) * d[0] + (c[1] - a[1]) * d[1];
  const v = (c[0] - a[0]) * n[0] + (c[1] - a[1]) * n[1];
  const b: Vec2 = d[1] === 0 ? [c[0], a[1]] : d[0] === 0 ? [a[0], c[1]] : [a[0] + u * d[0], a[1] + u * d[1]];
  const e: Vec2 = d[1] === 0 ? [a[0], c[1]] : d[0] === 0 ? [c[0], a[1]] : [a[0] + v * n[0], a[1] + v * n[1]];
  // Antihorario: con u·v < 0 se recorre al revés
  return u * v >= 0 ? [a, b, c, e] : [a, e, c, b];
}

/** El muro de la planta bajo q (a menos de su medio espesor más el radio), o null. */
export function muroEn(ctx: ContextoHerramienta, q: Vec2, radio: number): Muro | null {
  const s = ctx.indice.siluetas.filter((x) => x.tipo === "muro" && x.distancia(q, radio) <= radio).sort((a, b) => a.distancia(q, radio) - b.distancia(q, radio))[0];
  return s ? (ctx.modelo.muros?.find((w) => w.id === s.id) ?? null) : null;
}

/** El hueco del muro w entre p y q (sus estaciones, en un tramo) con las alturas de la plantilla. */
function huecoMuro(ctx: ContextoHerramienta, w: Muro, p: Vec2, q: Vec2): Paso | string {
  const m = ctx.modelo;
  const t = ctx.plantillas.hueco ?? {};
  const [z0, z1] = [t.z0 ?? HUECO_MURO.z0, t.z1 ?? HUECO_MURO.z1];
  if (!(z1 > z0)) return "En Propiedades, la altura de arriba del hueco tiene que ser mayor que la de abajo.";
  // Los tramos en los que está cada punto (en un vértice, los dos)
  const tramos = (x: Vec2) => {
    const r = new Set<number>();
    for (let i = 0; i + 1 < w.puntos.length; i++) if (distTramo(x, w.puntos[i]!, w.puntos[i + 1]!).d <= 1e-9) r.add(i);
    return r;
  };
  const [ta, tb] = [tramos(p), tramos(q)];
  const k = [...ta].find((i) => tb.has(i));
  if (k === undefined) return "El hueco tiene que quedar en un solo tramo del muro.";
  let s0 = 0;
  for (let i = 0; i < k; i++) s0 += dist(w.puntos[i]!, w.puntos[i + 1]!);
  const a = w.puntos[k]!;
  const [sa, sb] = [s0 + dist(a, p), s0 + dist(a, q)].sort((x, y) => x - y) as [number, number];
  if (!(sb > sa)) return "Los dos bordes del hueco son el mismo punto.";
  // Las alturas, desde el suelo del tramo de muro de la planta de la vista
  const pl = new PlantaFisica(m, ctx.planta);
  const { llega } = pl.vertical(w);
  const suelo = llega ? m.plantas[pl.k + 1]?.id : ctx.planta;
  const cotas = cotasPlantas(m.plantas);
  const cota = (id: string | undefined) => cotas[m.plantas.findIndex((x) => x.id === id)] ?? null;
  const [cs, cb] = [cota(suelo), cota(w.desde)];
  const sube = suelo === w.desde || cs === null || cb === null ? 0 : cs - cb;
  const h: HuecoMuro = { desde: r9(sa), hasta: r9(sb), z0: sube ? r9(z0 + sube) : z0, z1: sube ? r9(z1 + sube) : z1 };
  return hecho({ op: "cambiar", coleccion: "muros", id: w.id, objeto: { ...w, huecos: [...(w.huecos ?? []), h] } as unknown as Objeto }, `Hueco en el muro ${w.id}`);
}

/** El hueco del forjado `id` con ese polígono, o por qué no. */
function huecoForjado(ctx: ContextoHerramienta, id: string, anillo: Vec2[]): Paso | string {
  const m = ctx.modelo;
  const coleccion = m.losas?.some((x) => x.id === id) ? "losas" : "panos";
  const f = (coleccion === "losas" ? m.losas : m.panos)?.find((x) => x.id === id);
  if (!f) return `No está el forjado ${id}.`;
  const t = ctx.plantillas.hueco ?? {};
  if (coleccion === "panos" && t.zunchos !== false && aEscuadra(anillo)) {
    // En un forjado de viguetas, con los brochales que recogen las que corta (`brochales.ts`)
    if (!anillo.every((q) => puntoEnPoligono(q, f.contorno) || distBorde(q, f.contorno) <= 0.02)) return `El hueco tiene que quedar dentro del forjado ${id}.`;
    const r = abrirConBrochales(m, f as PanoUnidireccional, anillo);
    if ("error" in r) return `El hueco ${r.error}.`;
    const p = hecho({ op: "lote", operaciones: r.ops }, `Hueco en el forjado ${id}${r.brochales.length ? `, con ${r.brochales.length} brochales` : ""}`);
    return r.avisos.length ? { ...p, hecho: { ...p.hecho!, avisos: r.avisos } } : p;
  }
  for (const q of anillo) {
    if (!puntoEnPoligono(q, f.contorno) || distBorde(q, f.contorno) <= 1e-9) return `El hueco tiene que quedar dentro del forjado ${id}, sin tocar su borde.`;
    if ((f.huecos ?? []).some((h) => puntoEnPoligono(q, h) || distBorde(q, h) <= 1e-9)) return `El hueco no puede tocar otro hueco del forjado ${id}.`;
  }
  const nuevo = { ...f, huecos: [...(f.huecos ?? []), anillo] };
  const op: Operacion = { op: "cambiar", coleccion, id, objeto: nuevo as unknown as Objeto };
  // El hueco nuevo es el último anillo (0, el contorno)
  if (coleccion === "panos" || t.zunchos === false) return hecho(op, `Hueco en el forjado ${id}`);
  return conZunchos(ctx, op, `Hueco en el forjado ${id}`, nuevo as Losa, t.anchoZuncho, new Set([nuevo.huecos.length]));
}

/** Lo que el alzado ve a cada lado de su plano, m, si no dice otra (`PROFUNDIDAD_ALZADO` del render). */
const PROFUNDIDAD = 0.5;

/** MU1: en un alzado, el hueco de un muro paralelo a él, por dos esquinas (u, z). */
function pasoHuecoAlzado(e: EstadoHerramienta, ev: Evento, ctx: ContextoHerramienta, a: DatosAlzado): Paso {
  const prof = a.profundidad ?? PROFUNDIDAD;
  if (ev.tipo === "retroceso") return { estado: ESTADO_INICIAL };
  if (ev.tipo !== "punto") return { estado: e };
  if (!e.puntos.length) {
    const w = muroEnAlzado(ctx.modelo, a, ev.cursor ?? ev.p, prof) ?? muroEnAlzado(ctx.modelo, a, ev.p, prof);
    if (!w) return { estado: e, error: "En un alzado, el hueco va en un muro paralelo a él: haga clic en el muro." };
    return { estado: { puntos: [{ p: ev.p }], objeto: w.muro.id, enMuro: true } };
  }
  const p0 = e.puntos[0]!.p;
  if (ev.p[0] === p0[0] || ev.p[1] === p0[1]) return { estado: e };
  const r = huecoDesdeAlzado(ctx.modelo, a, p0, ev.p, prof);
  if (!r.ok) return { estado: e, error: r.mensaje };
  return { estado: ESTADO_INICIAL, hecho: { operacion: r.operacion, etiqueta: r.etiqueta, elegir: r.elegidos } };
}

function pasoHueco(e: EstadoHerramienta, ev: Evento, ctx: ContextoHerramienta): Paso {
  if (ctx.indice.alzado) return pasoHuecoAlzado(e, ev, ctx, ctx.indice.alzado);
  const m = ctx.modelo;
  const t = ctx.plantillas.hueco ?? {};
  const muro = e.objeto ? m.muros?.find((w) => w.id === e.objeto) : undefined;
  if (ev.tipo === "punto" && !e.puntos.length) {
    const q = ev.cursor ?? ev.p;
    const w = muroEn(ctx, q, ev.radio ?? 0);
    if (w) return { estado: { puntos: [{ p: estacion(w.puntos, ev.p).p }], objeto: w.id, enMuro: true } };
    const f = forjadoEn(m, ctx.planta, q);
    if (f) return { estado: { puntos: [{ p: ev.p }], objeto: f.id } };
    return { estado: e, error: "Un hueco va dentro de un forjado o en un muro de la planta: haga clic en uno." };
  }
  if (ev.tipo === "retroceso") return { estado: e.puntos.length > 1 ? { ...e, puntos: e.puntos.slice(0, -1) } : ESTADO_INICIAL };
  if (muro) {
    if (ev.tipo !== "punto") return { estado: e };
    const q = estacion(muro.puntos, ev.p).p;
    if (igual(q, e.puntos[0]!.p)) return { estado: e };
    return comoPaso(e, huecoMuro(ctx, muro, e.puntos[0]!.p, q));
  }
  if (!e.objeto) return { estado: e };
  if ((t.modo ?? "rectangulo") === "rectangulo") {
    if (ev.tipo !== "punto" || igual(ev.p, e.puntos[0]!.p)) return { estado: e };
    const r = rectangulo(e.puntos[0]!.p, ev.p, ctx.indice.direccion);
    if (r.some((x, i) => i && igual(x, r[0]!)) || igual(r[1]!, r[2]!)) return { estado: e, error: "Las dos esquinas del rectángulo están en una misma recta de los ejes." };
    return comoPaso(e, huecoForjado(ctx, e.objeto, r));
  }
  return pasoPolilinea(e, ev, { min: 3, cerrable: true, que: "Un hueco", terminar: (ps) => comoPaso(e, huecoForjado(ctx, e.objeto!, ps)) });
}

// ─── Muro, apoyo y apoyo lineal ─────────────────────────────────────────────────────────────────

/** El eje del muro de la plantilla para lo dibujado (cerrado si `cerrada`). */
function ejeMuro(t: Pick<PlantillaMuro, "espesor" | "alinear">, ps: readonly Vec2[], cerrada: boolean): Vec2[] {
  const puntos = cerrada ? [...ps, ps[0]!] : [...ps];
  const e = t.espesor ?? 0;
  // La cara izquierda en lo dibujado: el eje, a la derecha
  if (t.alinear === "izquierda") return desplazar(puntos, -e / 2);
  if (t.alinear === "derecha") return desplazar(puntos, e / 2);
  return puntos;
}

/** Lo que le falta a la plantilla de Muro para dibujar, o null (las plantas, aparte: `plantasPilar`). */
export function faltaMuro(m: ModeloFisico, t: PlantillaMuro): string | null {
  if (!(t.espesor !== undefined && t.espesor > 0)) return "Escriba en Propiedades el espesor del muro.";
  if (!materialValido(m, t.material)) return "Elija en Propiedades el material del muro (o cree uno).";
  return null;
}

function muroCon(ctx: ContextoHerramienta, ps: Vec2[], cerrada: boolean): Paso | string {
  const m = ctx.modelo;
  const t = ctx.plantillas.muro ?? {};
  const pl = plantasPilar(m, ctx.planta, t, "del muro");
  if (!pl.ok) return pl.mensaje;
  const falta = faltaMuro(m, t);
  if (falta) return falta;
  const id = idNuevo(m, "M");
  const w: Muro = { id, puntos: ejeMuro(t, ps, cerrada), desde: pl.desde, hasta: pl.hasta, espesor: t.espesor!, material: t.material!, ...(t.base && t.base !== "empotrado" ? { base: t.base } : {}) };
  return hecho(crear("muros", w), `Muro ${id}${cerrada ? " (cerrado)" : ""}`);
}

/** Un muro de carga de fábrica: el muro, su material si no está y lo de su comprobación, en un paso. */
function muroFabricaCon(ctx: ContextoHerramienta, ps: Vec2[], cerrada: boolean): Paso | string {
  const m = ctx.modelo;
  const t = ctx.plantillas.muroFabrica ?? {};
  const pl = plantasPilar(m, ctx.planta, t, "del muro");
  if (!pl.ok) return pl.mensaje;
  const id = idNuevo(m, PREFIJO_MURO_FABRICA);
  const ops = operacionesMuroFabrica(m, t, { id, puntos: ejeMuro(t, ps, cerrada), desde: pl.desde, hasta: pl.hasta }, ctx.armado);
  if (typeof ops === "string") return ops;
  return hecho(comoUna(ops), `Muro de fábrica ${id}${cerrada ? " (cerrado)" : ""}`);
}

function pasoApoyo(e: EstadoHerramienta, ev: Evento, ctx: ContextoHerramienta): Paso {
  if (ev.tipo !== "punto") return { estado: e };
  const m = ctx.modelo;
  const ya = m.apoyos?.find((a) => a.planta === ctx.planta && a.x === ev.p[0] && a.y === ev.p[1]);
  if (ya) return { estado: e, error: `Ya hay un apoyo (${ya.id}) en ese punto.` };
  const id = idNuevo(m, "A");
  const a: ApoyoFisico = { id, planta: ctx.planta, x: ev.p[0], y: ev.p[1], coartados: ctx.plantillas.apoyo?.coartados ?? COARTADOS.empotrado };
  return hecho(crear("apoyos", a), `Apoyo ${id}`);
}

function pasoApoyoLineal(e: EstadoHerramienta, ev: Evento, ctx: ContextoHerramienta): Paso {
  return pasoPolilinea(e, ev, {
    min: 2,
    cerrable: true,
    que: "Un apoyo lineal",
    terminar: (ps, cerrada) => {
      const id = idNuevo(ctx.modelo, "AL");
      const a: ApoyoLineal = { id, planta: ctx.planta, puntos: cerrada ? [...ps, ps[0]!] : ps, coartados: ctx.plantillas.apoyoLineal?.coartados ?? COARTADOS.uz };
      return hecho(crear("apoyosLineales", a), `Apoyo lineal ${id}`);
    },
  });
}

export function pasoPieza(h: NombrePieza, e: EstadoHerramienta, ev: Evento, ctx: ContextoHerramienta): Paso {
  switch (h) {
    case "forjado":
      return pasoForjado(e, ev, ctx);
    case "losaCimentacion":
      return pasoForjado(e, ev, { ...ctx, plantillas: conLosaCimentacion(ctx.plantillas) });
    case "hueco":
      return pasoHueco(e, ev, ctx);
    case "abaco":
      return pasoAbaco(e, ev, ctx);
    case "zapata":
      return pasoZapata(e, ev, ctx);
    case "encepado":
      return pasoEncepado(e, ev, ctx);
    case "vigaCimentacion":
      return pasoVigaCimentacion(e, ev, ctx);
    case "zapataCorrida":
      return pasoZapataCorrida(e, ev, ctx);
    case "zonaIncendio":
      return pasoZonaIncendio(e, ev, ctx);
    case "faldon":
      return pasoFaldon(e, ev, ctx);
    case "fachada":
      return pasoFachada(e, ev, ctx);
    case "inclinar":
      return pasoInclinar(e, ev, ctx);
    case "escalera":
      return pasoEscalera(e, ev, ctx);
    case "muro":
      return pasoPolilinea(e, ev, { min: 2, cerrable: true, que: "Un muro", terminar: (ps, cerrada) => comoPaso(e, muroCon(ctx, ps, cerrada)) });
    case "muroFabrica":
      return pasoPolilinea(e, ev, { min: 2, cerrable: true, que: "Un muro", terminar: (ps, cerrada) => comoPaso(e, muroFabricaCon(ctx, ps, cerrada)) });
    case "apoyo":
      return pasoApoyo(e, ev, ctx);
    case "apoyoLineal":
      return pasoApoyoLineal(e, ev, ctx);
  }
}

// ─── Borrador y ayuda ───────────────────────────────────────────────────────────────────────────

/** La polilínea en curso hasta el cursor; cerrada hasta el primero, si `cerrar`. */
export function borradorPolilinea(e: EstadoHerramienta, cursor: Vec2 | null, r: Borrador, cerrar: boolean): Vec2[] {
  if (!e.puntos.length) return [];
  const ps = e.puntos.map((x) => x.p);
  if (cursor && !igual(cursor, ps[ps.length - 1]!)) ps.push(cursor);
  r.lineas.push(cerrar && ps.length > 2 ? [...ps, ps[0]!] : ps);
  return ps;
}

export function borradorPieza(h: NombrePieza, e: EstadoHerramienta, cursor: Vec2 | null, ctx: ContextoHerramienta, r: Borrador, crudo: Vec2 | null): void {
  if (h === "losaCimentacion") return borradorPieza("forjado", e, cursor, { ...ctx, plantillas: conLosaCimentacion(ctx.plantillas) }, r, crudo);
  const m = ctx.modelo;
  if (h === "forjado") {
    if (e.orientar) {
      // El contorno, el tramo bajo el cursor y la dirección que tomaría, por el centro del forjado
      const contorno = e.puntos.map((x) => x.p);
      r.puntos.length = 0;
      r.anillos.push(contorno);
      const q = crudo ?? cursor;
      const s = q ? tramoDireccion(ctx, contorno, q, ctx.radio ?? 0) : null;
      if (s) {
        r.lineas.push([s[0], s[1]]);
        const d = unitario(anguloTramo(s[0], s[1]));
        const c: Vec2 = [contorno.reduce((a, p) => a + p[0], 0) / contorno.length, contorno.reduce((a, p) => a + p[1], 0) / contorno.length];
        const l = Math.max(...contorno.map((p) => Math.abs((p[0] - c[0]) * d[0] + (p[1] - c[1]) * d[1]))) * 0.8;
        r.lineas.push([
          [c[0] - l * d[0], c[1] - l * d[1]],
          [c[0] + l * d[0], c[1] + l * d[1]],
        ]);
      }
    } else if (e.alero) {
      // El contorno, el lado bajo el cursor y una flecha hacia donde sube, por el centro del alero
      const contorno = e.puntos.map((x) => x.p);
      r.puntos.length = 0;
      r.anillos.push(contorno);
      const q = crudo ?? cursor;
      if (q) {
        const [a, b] = ladoAlero(contorno, q);
        r.lineas.push([a, b], ...flechaSube(contorno, a, b));
      }
    } else if ((ctx.plantillas.forjado?.modo ?? "recuadro") === "recuadro") {
      const q = crudo ?? cursor;
      const c = q ? recuadroPara(ctx, q) : null;
      if (c && typeof c !== "string") r.anillos.push(c);
    } else borradorPolilinea(e, cursor, r, true);
  } else if (h === "hueco") {
    const muro = e.objeto ? m.muros?.find((w) => w.id === e.objeto) : undefined;
    // MU1: en un alzado, el rectángulo de las dos esquinas
    if (ctx.indice.alzado) {
      const p = e.puntos[0]?.p;
      if (p && cursor && cursor[0] !== p[0] && cursor[1] !== p[1]) r.anillos.push([p, [cursor[0], p[1]], cursor, [p[0], cursor[1]]]);
    } else if (muro && cursor) r.lineas.push([e.puntos[0]!.p, estacion(muro.puntos, cursor).p]);
    else if (e.objeto && (ctx.plantillas.hueco?.modo ?? "rectangulo") === "rectangulo") {
      if (cursor && !igual(cursor, e.puntos[0]!.p)) r.anillos.push(rectangulo(e.puntos[0]!.p, cursor, ctx.indice.direccion));
    } else borradorPolilinea(e, cursor, r, true);
  } else if (h === "abaco") borradorAbaco(e, cursor, ctx, r, crudo);
  else if (h === "zapata") borradorZapata(e, cursor, ctx, r, crudo, ctx.radio ?? 0);
  else if (h === "encepado") borradorEncepado(e, cursor, ctx, r, crudo, ctx.radio ?? 0);
  else if (h === "vigaCimentacion") borradorVigaCimentacion(e, cursor, ctx, r, crudo, ctx.radio ?? 0);
  else if (h === "zapataCorrida") borradorZapataCorrida(e, cursor, ctx, r, crudo, ctx.radio ?? 0);
  else if (h === "zonaIncendio") borradorZonaIncendio(e, cursor, r);
  else if (h === "faldon") borradorFaldon(ctx, r, crudo);
  else if (h === "fachada") borradorFachada(ctx, r, crudo);
  else if (h === "inclinar") borradorInclinar(ctx, r, crudo);
  else if (h === "escalera") borradorEscalera(e, cursor, ctx, r, crudo);
  else if (h === "muro" || h === "muroFabrica") {
    const ps = borradorPolilinea(e, cursor, r, false);
    const t = ctx.plantillas[h] ?? {};
    if (ps.length > 1 && t.espesor) {
      const cerrada = ps.length > 3 && igual(ps[0]!, ps[ps.length - 1]!);
      r.anillos.push(...huellaMuro(ejeMuro(t, cerrada ? ps.slice(0, -1) : ps, cerrada), t.espesor));
    }
  } else if (h === "apoyoLineal") borradorPolilinea(e, cursor, r, false);
}

const nPuntos = (e: EstadoHerramienta) => `${e.puntos.length} puesto${e.puntos.length > 1 ? "s" : ""}`;

export function ayudaPieza(h: NombrePieza, e: EstadoHerramienta, t: Plantillas, alzado = false): string {
  const n = e.puntos.length;
  switch (h) {
    case "losaCimentacion":
      return ayudaPieza("forjado", e, conLosaCimentacion(t), alzado).replace(/^Forjado/, "Losa de cimentación").replace("un lado del forjado", "un lado de la losa");
    case "forjado":
      if (e.alero) return `Forjado: un clic en su lado bajo (el alero): sube desde él, en perpendicular, al ${num(t.forjado?.pendiente ?? 0)} %. Retroceso vuelve a empezar; Esc anula.`;
      if (e.orientar)
        return `Forjado: un clic en una viga, un muro, un eje o un lado del forjado para su dirección (${(t.forjado?.tipo ?? "maciza") === "unidireccional" ? "las viguetas, paralelas a él" : (t.forjado?.tipo ?? "maciza") === "reticular" ? "los nervios, paralelos y perpendiculares a él" : "el eje 1, paralelo a él"}). Intro o clic derecho deja ${num(t.forjado?.direccion ?? 0)}°; Esc anula.`;
      if ((t.forjado?.modo ?? "recuadro") === "recuadro") return "Forjado: un clic dentro de un recuadro cerrado por vigas, muros o bordes (o polígono, en Propiedades). Esc vuelve a Elegir.";
      return n ? `Forjado: el vértice siguiente (${nPuntos(e)}). Intro, doble clic o un clic en el primero lo cierra; Retroceso quita el último; Esc anula.` : "Forjado: el primer vértice. Esc vuelve a Elegir.";
    case "hueco":
      if (alzado) return n ? `Hueco en el muro ${e.objeto}: la otra esquina. Esc anula.` : "Hueco: en un alzado, la primera esquina en un muro paralelo a él. Esc vuelve a Elegir.";
      if (!n) return "Hueco: un clic en el forjado o en el muro donde va (en un alzado, sus dos esquinas). Esc vuelve a Elegir.";
      if (e.enMuro) return `Hueco en el muro ${e.objeto}: el otro borde, por su eje y en el mismo tramo. Esc anula.`;
      return (t.hueco?.modo ?? "rectangulo") === "rectangulo" ? `Hueco en ${e.objeto}: la otra esquina. Esc anula.` : `Hueco en ${e.objeto}: el vértice siguiente (${nPuntos(e)}); Intro o un clic en el primero lo cierra. Esc anula.`;
    case "abaco":
      return ayudaAbaco(e, t.abaco?.modo);
    case "zapata":
      return ayudaZapata(t.zapata);
    case "encepado":
      return ayudaEncepado(t.encepado);
    case "vigaCimentacion":
      return ayudaVigaCimentacion(e, t.vigaCimentacion);
    case "zapataCorrida":
      return ayudaZapataCorrida(t.zapataCorrida);
    case "zonaIncendio":
      return ayudaZonaIncendio(e);
    case "inclinar":
      return ayudaInclinar(t.inclinar);
    case "escalera":
      return ayudaEscalera(e, alzado);
    case "faldon":
      return ayudaFaldon();
    case "fachada":
      return ayudaFachada();
    case "muro":
      return n ? `Muro: el punto siguiente (${nPuntos(e)}). Doble clic o Intro termina; un clic en el primero lo cierra; Retroceso quita el último; Esc anula.` : "Muro: el primer punto. Esc vuelve a Elegir.";
    case "muroFabrica":
      return n ? `Fábrica: el punto siguiente (${nPuntos(e)}). Doble clic o Intro termina; un clic en el primero lo cierra; Retroceso quita el último; Esc anula.` : "Fábrica: el primer punto del muro. Esc vuelve a Elegir.";
    case "apoyo":
      return "Apoyo: un clic donde va. Esc vuelve a Elegir.";
    case "apoyoLineal":
      return n ? `Apoyo lineal: el punto siguiente (${nPuntos(e)}). Doble clic o Intro termina; Retroceso quita el último; Esc anula.` : "Apoyo lineal: el primer punto. Esc vuelve a Elegir.";
  }
}
