/**
 * Comprobaciones de sensatez del modelo (A3, `docs/fem3d/agente.md` §3 y §8): oráculos del
 * MODELO, no del motor. El motor puede calcular bien un modelo equivocado (una carga en N, un
 * espesor en cm, un pilar que falta), y eso es un fallo silencioso como cualquier otro.
 *
 * - Dan avisos (`sensatez/…`), nunca errores: un valor raro puede ser legítimo (una viga de
 *   transición, un voladizo). El ingeniero los revisa en el informe (`informe.ts`).
 * - Se calculan desde el modelo físico, por un camino independiente del compilador: sin la malla,
 *   con sus polígonos (`poligonos.ts`) y las fórmulas de las secciones. De lo compilado sólo usan
 *   el reparto de las cargas por planta (el del resumen, A1) y el peso propio calculado, que es lo
 *   que se compara con el esperado.
 * - Los umbrales (`UMBRALES`) los fijó el usuario al empezar A3 (§8). Las comprobaciones con
 *   resultados (bajada tributaria, esbelteces, flechas, desplomes y axil reducido) están en
 *   `sensatezResultados.ts`.
 *
 * Unidades kN y m (D1); fck en MPa; pesos específicos en kN/m³. Puro: sin IO.
 */
import { desnivelesVigasFisico } from "../compilador/desniveles.ts";
import { seccionDePano } from "../compilador/vigueta.ts";
import { resolverAbacos, TOLERANCIA_ABACOS } from "../compilador/abacos.ts";
import { compilar } from "../compilador/compilar.ts";
import { direccionEjes } from "../compilador/ejes.ts";
import { resultanteAnalitica, SOLAPE_MURO_LOSA } from "../compilador/cargas.ts";
import { cotasPlantas } from "../compilador/cotas.ts";
import { inclinacionFisico, planoDeLosa, puntosBarraInclinada } from "../compilador/inclinacion.ts";
import { cuerdaHuella, distanciaAHuella, huellaPilar } from "../compilador/geometria2d.ts";
import { distanciaAPolilinea, MARGEN_SNAP } from "../compilador/topologia.ts";
import { compilarSeccion, materialElastico } from "../compilador/secciones.ts";
import { TAMANO_MALLA, type CargaFisica, type CasoFisico, type Losa, type Material, type ModeloFisico, type OpcionesCompilacion, type PanoUnidireccional, type Seccion, type Vec2 } from "../compilador/fisico.ts";
import { ppLosa as ppLosaFisica, ppPano } from "../compilador/pesoForjado.ts";
import { puntosBarra } from "../compilador/barras.ts";
import { cruceEjes, ejeBarraC } from "../compilador/nudosBarras.ts";
import { areaConSigno, momentosInterseccion, puntoEnRegion, recorteRegionConvexo, type Region } from "../compilador/poligonos.ts";
import { TIRA_MAXIMA } from "../compilador/anchosVigas.ts";
import { ejeSeccion } from "../compilador/puntoFijo.ts";
import { volumenReticular } from "../compilador/reticular.ts";
import type { TipoAccion } from "../combinaciones/generador.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import type { Vec3 } from "../motor/modelo.ts";
import { fkFabrica } from "../normas/cteFabrica.ts";
import { cargasPorPlanta, type Resumen } from "./consultas.ts";
import { modeloEscrito } from "./modeloEscrito.ts";
import { resolverEscaleras } from "../compilador/escaleras.ts";
import { proponerFaldones } from "../editor/faldones.ts";
import { seccionDeMadera } from "../editor/madera.ts";
import { casiAlineados as gruposCasiAlineados, distancia, textoGrupo, TOLERANCIA_ALINEAR } from "../editor/alinear.ts";

/** Umbrales de aviso (§8 de `agente.md`, fijados con el usuario el 2026-10-09). */
export const UMBRALES = {
  /** Altura de planta, m; en la más baja (los arranques), sólo el máximo. */
  altura: [2.2, 8],
  /** fk de una fábrica, N/mm² (la tabla 4.4 del DB SE-F va de 1 a 10). */
  fkFabrica: [0.5, 15],
  /** Espesor de losa o muro, m. */
  espesor: [0.08, 2],
  /** b, h o D de una sección, m (en una T, h y bf). */
  dimension: [0.1, 3],
  /** bw y hf de una T, m. */
  dimensionFina: [0.03, 3],
  /** b, h o D de una sección que sólo usan barras entre dos niveles (fase BN: redondos y perfiles de arriostramiento), m. Hasta 1 m (decisión del usuario, 2026-11-06): con 3 m, un Ø20 escrito en cm («2») no se avisaba. */
  dimensionBarra: [0.01, 1],
  /** fck, MPa. */
  fck: [12, 100],
  /** E de un material general, kN/m². */
  E: [1e6, 4e8],
  /** Peso específico, kN/m³. */
  peso: [1, 100],
  /** pp dado / (γ·espesor) de una losa maciza y de un reticular. */
  ppLosa: [0.3, 1.3],
  ppReticular: [0.3, 1],
  /** pp de un paño unidireccional, kN/m². */
  ppPano: [1.5, 8],
  /** El de uno de viguetas de madera, sin capa de hormigón. */
  ppPanoMadera: [0.2, 4],
  /** Carga vertical de una planta por m² de sus losas y paños, kN/m², sumando los casos G, Q o S. */
  cargaG: [3, 20],
  cargaQ: [0.5, 10],
  cargaS: [0.1, 3],
  /** Cada caso sin acción (salvo el de peso propio), kN/m². */
  cargaSinAccion: 25,
  /** Diferencia relativa entre el peso propio calculado y el esperado. */
  pesoPropio: 0.1,
  /** Axil de un tramo de pilar / su bajada tributaria, y la bajada mínima (fracción de la mediana de su planta). */
  tributaria: [0.5, 2],
  tributariaMinima: 0.1,
  /** Luz libre / canto de un vano de viga: descolgada y plana (b ≥ h). */
  esbeltezViga: 18,
  esbeltezVigaPlana: 25,
  /** Mayor lado del recuadro / espesor: losa maciza y reticular. */
  esbeltezLosa: 35,
  esbeltezReticular: 30,
  /** Flecha relativa elástica / luz. */
  flecha: 1 / 500,
  /** Desplome de una planta / su altura. */
  desplome: 1 / 250,
  /** Nd / (Ac·fcd). */
  axilReducido: 0.65,
  /** M-26: un objeto a más de estas veces la extensión del resto (con la extensión mínima, m) está lejos. */
  lejos: 5,
  lejosExtension: 10,
  /** MA5: pilares y vértices que no coinciden por menos de esto según los ejes, m (la tolerancia de «Alinear»). */
  casiAlineados: TOLERANCIA_ALINEAR,
} as const;

/** Acciones que no son gravitatorias: no entran en la «gravedad» ni en las cargas por uso. */
export const ACCIONES_NO_GRAVITATORIAS: readonly TipoAccion[] = ["W", "E", "T", "N", "A"];

/** «pendiente»: todavía no se ha hecho (la Revisión de la app enseña el informe antes que el peso propio calculado). */
export type EstadoComprobacion = "bien" | "avisos" | "no-aplica" | "pendiente";

export interface Comprobacion {
  codigo: string;
  titulo: string;
  /** Cuándo avisa, en texto. */
  umbral: string;
  estado: EstadoComprobacion;
  /** Lo más desfavorable encontrado (en texto), aunque no avise. */
  peor?: string;
  avisos: Diagnostico[];
}

/** Una comprobación en curso: se marca que aplica, se le dan avisos y se guarda lo peor. */
export class Registro {
  readonly c: Comprobacion;
  private gravedad = -Infinity;

  constructor(codigo: string, titulo: string, umbral: string) {
    this.c = { codigo, titulo, umbral, estado: "no-aplica", avisos: [] };
  }

  aplica(): void {
    if (this.c.estado === "no-aplica") this.c.estado = "bien";
  }

  aviso(mensaje: string, ids: string[], detalles?: Record<string, unknown>): void {
    this.c.estado = "avisos";
    this.c.avisos.push({ codigo: this.c.codigo, severidad: "aviso", mensaje, ids, ...(detalles ? { detalles } : {}) });
  }

  /** Lo peor: el texto del valor con mayor `gravedad` (una medida que crece al acercarse o pasar del umbral). */
  peor(gravedad: number, texto: string): void {
    this.aplica();
    if (gravedad > this.gravedad) {
      this.gravedad = gravedad;
      this.c.peor = texto;
    }
  }
}

// ─── Números y geometría ────────────────────────────────────────────────────────────────────────

/** Número con `cifras` significativas y coma decimal, para los mensajes. */
export function num(x: number, cifras = 3): string {
  if (!Number.isFinite(x)) return String(x);
  if (x === 0) return "0";
  const t = Math.abs(x) >= 1e-3 && Math.abs(x) < 1e7 ? String(Number(x.toPrecision(cifras))) : x.toExponential(cifras - 1);
  return t.replace(".", ",");
}

/** Un límite como se lee en un informe: «1 000 000», no «1,00e+6». */
const limite = (x: number): string => (Math.abs(x) >= 1e4 ? String(Math.round(x)).replace(/\B(?=(\d{3})+$)/g, "\u00a0") : num(x));
export const rango = (r: readonly [number, number], u = "") => `fuera de ${limite(r[0])} a ${limite(r[1])}${u ? ` ${u}` : ""}`;
const fuera = (x: number, r: readonly [number, number]) => !(x >= r[0] && x <= r[1]);
/**
 * Cuánto se separa un cociente axil/bajada de 1, en escala logarítmica; uno negativo (el tramo va a
 * tracción) es lo más lejos (UI-18: con Math.log daba NaN y ni salía como lo peor ni se ordenaba).
 */
export const separacion = (c: number): number => (c > 0 ? Math.abs(Math.log(c)) : Infinity);
/** Cuánto sale x de [a, b] en escala logarítmica (0 en el borde; negativo dentro). */
const salida = (x: number, r: readonly [number, number]) => (x > 0 ? Math.max(Math.log(x / r[1]), Math.log(r[0] / x)) : Infinity);

export function areaPoligono(p: readonly Vec2[]): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const [x0, y0] = p[i]!;
    const [x1, y1] = p[(i + 1) % p.length]!;
    a += x0 * y1 - x1 * y0;
  }
  return Math.abs(a) / 2;
}

export const regionDe = (x: { contorno: readonly Vec2[]; huecos?: readonly (readonly Vec2[])[] }): Region => ({ contorno: x.contorno, huecos: x.huecos ?? [] });
export const areaRegion = (x: { contorno: readonly Vec2[]; huecos?: readonly (readonly Vec2[])[] }) => areaPoligono(x.contorno) - (x.huecos ?? []).reduce((s, h) => s + areaPoligono(h), 0);

/** Tramos de una polilínea: extremos, longitud y dirección unitaria. */
export function tramos(p: readonly Vec2[]): { A: Vec2; B: Vec2; L: number; u: Vec2 }[] {
  const r: { A: Vec2; B: Vec2; L: number; u: Vec2 }[] = [];
  for (let i = 1; i < p.length; i++) {
    const [A, B] = [p[i - 1]!, p[i]!];
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (L > 0) r.push({ A, B, L, u: [(B[0] - A[0]) / L, (B[1] - A[1]) / L] });
  }
  return r;
}

export const longitud = (p: readonly Vec2[]) => tramos(p).reduce((s, t) => s + t.L, 0);

/** Rectángulo de ancho `b` centrado en el tramo AB (la huella en planta de una viga o un muro). */
export function huellaTramo(t: { A: Vec2; B: Vec2; u: Vec2 }, b: number): Vec2[] {
  const n: Vec2 = [(-t.u[1] * b) / 2, (t.u[0] * b) / 2];
  return [
    [t.A[0] - n[0], t.A[1] - n[1]],
    [t.B[0] - n[0], t.B[1] - n[1]],
    [t.B[0] + n[0], t.B[1] + n[1]],
    [t.A[0] + n[0], t.A[1] + n[1]],
  ];
}

// ─── Materiales y secciones ─────────────────────────────────────────────────────────────────────

export function gammaMaterial(m: Material): number {
  return materialElastico(m).peso;
}

/** Área bruta de una sección, m². */
export function areaSeccion(s: Seccion): number {
  switch (s.forma) {
    case "rectangular":
      return s.b * s.h;
    case "circular":
      return (Math.PI * s.D * s.D) / 4;
    case "I":
    case "perfil":
      return s.perfil.A * 1e-4;
    case "T":
      return s.bf * s.hf + s.bw * (s.h - s.hf);
    case "general":
      return s.A;
  }
}

/** Canto de una sección (h; D en una circular), m; null si no se sabe. */
export function cantoSeccion(s: Seccion): number | null {
  switch (s.forma) {
    case "rectangular":
    case "T":
      return s.h;
    case "circular":
      return s.D;
    case "I":
    case "perfil":
      return s.perfil.h / 1000;
    case "general":
      return s.h ?? null;
  }
}

/** Ancho de una sección rectangular o general con b; null en las demás. */
export function anchoSeccion(s: Seccion): number | null {
  return s.forma === "rectangular" ? s.b : s.forma === "general" ? (s.b ?? null) : null;
}

// ─── Plantas ────────────────────────────────────────────────────────────────────────────────────

/** Lo que las comprobaciones necesitan de las plantas: índices, cotas y área de losas y paños. */
export class Plantas {
  readonly ids: string[];
  readonly indice: Map<string, number>;
  readonly cotas: number[];
  /** Área de losas y paños de cada planta, m². */
  readonly area: Map<string, number>;

  constructor(f: ModeloFisico) {
    this.ids = f.plantas.map((p) => p.id);
    this.indice = new Map(this.ids.map((id, i) => [id, i]));
    this.cotas = cotasPlantas(f.plantas).map((c) => c ?? Number.NaN);
    this.area = new Map(this.ids.map((id) => [id, 0]));
    for (const x of [...(f.losas ?? []), ...(f.panos ?? [])]) this.area.set(x.planta, this.area.get(x.planta)! + areaRegion(x));
  }

  /** Índices de las plantas de cabeza de los tramos de una pieza vertical (de arriba abajo). */
  tramosVertical(p: { desde: string; hasta: string }): number[] {
    const [kh, kb] = [this.indice.get(p.hasta)!, this.indice.get(p.desde)!];
    const r: number[] = [];
    for (let k = kh; k < kb; k++) r.push(k);
    return r;
  }

  /** Altura del tramo con su cabeza en la planta k, m. */
  altura(k: number): number {
    return this.cotas[k]! - this.cotas[k + 1]!;
  }
}

/** Tipo de acción de un caso: el de su `accion` o, si es el del peso propio y no la lleva, G. */
export const tipoCaso = (c: CasoFisico): TipoAccion | null => c.accion?.tipo ?? (c.pesoPropio ? "G" : null);

// ─── Datos ──────────────────────────────────────────────────────────────────────────────────────

function datos(f: ModeloFisico): Registro[] {
  const U = UMBRALES;
  const alt = new Registro("sensatez/altura", "Altura de planta", `${rango(U.altura, "m")} (en la más baja, más de ${num(U.altura[1])} m)`);
  f.plantas.forEach((p, i) => {
    if (i === 0 || p.altura === null) return; // la de arriba del todo no la usa
    const ultima = i === f.plantas.length - 1;
    // MA5: el tramo que llega a un escalón (dos cubiertas a poca altura) sólo tiene que ser positivo
    const escalon = f.plantas[i - 1]!.tipo === "escalon";
    const r: [number, number] = escalon ? [0.01, U.altura[1]] : ultima ? [0, U.altura[1]] : [U.altura[0], U.altura[1]];
    // UI-15: la altura de una planta es la del tramo hasta la de encima; el aviso dice el tramo
    const arriba = f.plantas[i - 1]!.id;
    alt.peor(salida(p.altura, r), `${p.id}–${arriba}: ${num(p.altura)} m`);
    if (fuera(p.altura, r)) alt.aviso(`El tramo de ${p.id} a ${arriba} mide ${num(p.altura)} m (${rango(r, "m")}): ¿está en cm o es la altura de otro tramo? (es la altura de ${p.id} en la tabla Plantas)`, [p.id], { valor: p.altura });
  });

  const esp = new Registro("sensatez/espesor", "Espesor de losas y muros", rango(U.espesor, "m"));
  for (const x of [...(f.losas ?? []), ...(f.muros ?? [])]) {
    const que = "contorno" in x ? "La losa" : "El muro";
    esp.peor(salida(x.espesor, U.espesor), `${x.id}: ${num(x.espesor)} m`);
    if (fuera(x.espesor, U.espesor)) esp.aviso(`${que} ${x.id} tiene ${num(x.espesor)} m de espesor (${rango(U.espesor, "m")}): ¿está en cm?`, [x.id], { valor: x.espesor });
  }

  const sec = new Registro(
    "sensatez/seccion",
    "Dimensiones de las secciones",
    `${rango(U.dimension, "m")} (bw y hf de una T, ${rango(U.dimensionFina, "m")}${f.barras?.length ? `; las que sólo usan barras, ${rango(U.dimensionBarra, "m")}` : ""})`,
  );
  // Fase BN: las secciones que sólo usan barras entre dos niveles admiten redondos y perfiles finos
  const deOtras = new Set([...(f.pilares ?? []).flatMap((p) => [p.seccion, ...(p.tramos ?? []).map((t) => t.seccion)]), ...(f.vigas ?? []).map((v) => v.seccion), ...(f.panos ?? []).map((p) => p.seccion)]);
  const deBarras = new Set((f.barras ?? []).map((b) => b.seccion).filter((id) => !deOtras.has(id)));
  for (const s of f.secciones) {
    const D = deBarras.has(s.id) ? U.dimensionBarra : U.dimension;
    const dims: [string, number, readonly [number, number]][] =
      s.forma === "rectangular"
        ? [
            ["b", s.b, D],
            ["h", s.h, D],
          ]
        : s.forma === "circular"
          ? [["D", s.D, D]]
          : s.forma === "T"
            ? [
                ["bf", s.bf, D],
                ["h", s.h, D],
                ["bw", s.bw, U.dimensionFina],
                ["hf", s.hf, U.dimensionFina],
              ]
            : s.forma === "general"
              ? ([
                  ["b", s.b, D],
                  ["h", s.h, D],
                ].filter((d) => d[1] !== undefined) as [string, number, readonly [number, number]][])
              : [];
    for (const [nombre, v, r] of dims) {
      sec.peor(salida(v, r), `${s.id}: ${nombre} = ${num(v)} m`);
      if (fuera(v, r)) sec.aviso(`La sección ${s.id} tiene ${nombre} = ${num(v)} m (${rango(r, "m")}): ¿está en cm?`, [s.id], { [nombre]: v });
    }
  }

  const mat = new Registro("sensatez/material", "Materiales", `fck ${rango(U.fck, "MPa")}; E de un material general ${rango(U.E, "kN/m²")}; peso específico ${rango(U.peso, "kN/m³")}`);
  for (const m of f.materiales) {
    if (m.tipo === "hormigon") {
      mat.peor(salida(m.fck, U.fck), `${m.id}: fck = ${num(m.fck)} MPa`);
      if (fuera(m.fck, U.fck)) mat.aviso(`El hormigón ${m.id} tiene fck = ${num(m.fck)} MPa (${rango(U.fck, "MPa")}): ¿está en kN/m²?`, [m.id], { fck: m.fck });
    }
    if (m.tipo === "general") {
      mat.peor(salida(m.E, U.E), `${m.id}: E = ${num(m.E)} kN/m²`);
      if (fuera(m.E, U.E)) mat.aviso(`El material ${m.id} tiene E = ${num(m.E)} kN/m² (${rango(U.E, "kN/m²")}): ¿está en MPa?`, [m.id], { E: m.E });
    }
    if (m.tipo === "fabrica") {
      const fk = fkFabrica(m);
      if (fk !== null) {
        mat.peor(salida(fk, U.fkFabrica), `${m.id}: fk = ${num(fk)} N/mm²`);
        if (fuera(fk, U.fkFabrica)) mat.aviso(`La fábrica ${m.id} tiene fk = ${num(fk)} N/mm² (${rango(U.fkFabrica, "N/mm²")}): ¿está en kN/m² o en kg/cm²?`, [m.id], { fk });
      }
    }
    // Un peso 0 es un modelo sin peso propio, deliberado (lo dice «sin peso propio» si hace falta)
    const g = gammaMaterial(m);
    if ((m.peso !== undefined || m.tipo === "general") && g !== 0) {
      mat.peor(salida(g, U.peso), `${m.id}: γ = ${num(g)} kN/m³`);
      if (fuera(g, U.peso)) mat.aviso(`El material ${m.id} pesa ${num(g)} kN/m³ (${rango(U.peso, "kN/m³")}): ¿está en kg/m³?`, [m.id], { peso: g });
    }
    mat.aplica();
  }

  const pp = new Registro("sensatez/pp", "Peso propio dado de losas y paños", `pp/(γ·e) ${rango(U.ppLosa)} en una losa maciza y ${rango(U.ppReticular)} en un reticular; pp de un paño ${rango(U.ppPano, "kN/m²")}`);
  const material = new Map(f.materiales.map((m) => [m.id, m]));
  for (const l of f.losas ?? []) {
    if (l.pp === undefined) continue;
    const m = material.get(l.material);
    if (!m) continue;
    const r = l.reticular ? U.ppReticular : U.ppLosa;
    const x = l.pp / (gammaMaterial(m) * l.espesor);
    pp.peor(salida(x, r), `${l.id}: pp/(γ·e) = ${num(x)}`);
    if (fuera(x, r)) pp.aviso(`La losa ${l.id} tiene pp = ${num(l.pp)} kN/m², ${num(x)} veces el de una maciza de su espesor (${rango(r)}): ¿es un peso específico o está mal el espesor?`, [l.id], { pp: l.pp, relacion: x });
  }
  for (const x of f.panos ?? []) {
    if (x.pp === undefined) continue;
    // MD: un forjado de viguetas de madera, sin capa de hormigón, pesa la cuarta parte
    const r = x.seccion !== undefined && seccionDeMadera(f, x.seccion) ? U.ppPanoMadera : U.ppPano;
    pp.peor(salida(x.pp, r), `${x.id}: pp = ${num(x.pp)} kN/m²`);
    if (fuera(x.pp, r)) pp.aviso(`El paño ${x.id} tiene pp = ${num(x.pp)} kN/m² (${rango(r, "kN/m²")}).`, [x.id], { pp: x.pp });
  }
  return [alt, esp, sec, mat, pp];
}

// ─── Cargas ─────────────────────────────────────────────────────────────────────────────────────

/** Componentes verticales (hacia +Z) de una carga, las que se dan en sus datos. */
function verticales(c: CargaFisica): number[] {
  switch (c.tipo) {
    case "puntual":
      return c.F ? [c.F[2]] : [];
    case "superficie":
    case "lineal":
    case "borde":
      return [c.q[2]];
    case "viga": // z local = +Z
      return [c.q[2], ...(c.qb ? [c.qb[2]] : [])];
    case "pilar": // x local hacia arriba
      return c.ejes === "global" ? [c.q[2], ...(c.qb ? [c.qb[2]] : [])] : [c.q[0], ...(c.qb ? [c.qb[0]] : [])];
    case "barra": // en locales, z en el plano vertical y hacia arriba (fase BN)
      return [c.q[2], ...(c.qb ? [c.qb[2]] : [])];
    case "empuje":
      return [];
  }
}

/** Clave de una carga sin su id, con las claves ordenadas: dos cargas iguales dan la misma. */
function claveCarga(c: CargaFisica): string {
  const orden = (v: unknown): unknown => (Array.isArray(v) ? v.map(orden) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, orden((v as Record<string, unknown>)[k])])) : v);
  const { id: _id, ...resto } = c;
  void _id;
  return JSON.stringify(orden(resto));
}

function cargas(f: ModeloFisico): Registro[] {
  const sinPP = new Registro("sensatez/sin-peso-propio", "Caso de peso propio", "no hay ningún caso con el peso propio");
  // Sólo si algo pesaría: un modelo con todos los materiales de peso 0 y paños sin pp no lo necesita
  const pesan = f.materiales.some((m) => gammaMaterial(m) > 0) || (f.panos ?? []).some((x) => (ppDePano(f, x) ?? 0) > 0) || (f.losas ?? []).some((l) => (l.pp ?? 0) > 0);
  const conPiezas = [f.pilares, f.vigas, f.losas, f.muros, f.panos].some((x) => x?.length);
  if (conPiezas && pesan) {
    sinPP.aplica();
    if (!f.casos.some((c) => c.pesoPropio)) sinPP.aviso("Ningún caso lleva el peso propio: las piezas no pesan en el cálculo.", f.casos.map((c) => c.id));
  }

  // El caso del peso propio es del programa: lo que mete el usuario, aparte (en cargas muertas), para
  // que se distinga en el dibujo y en los resultados por caso. Con la misma acción, las combinaciones no cambian.
  const mezcla = new Registro("sensatez/cargas-en-peso-propio", "Caso del peso propio, sólo con el peso propio", "una carga del usuario en el caso que lleva el peso propio");
  const casoPP = f.casos.find((c) => c.pesoPropio);
  if (casoPP) {
    mezcla.aplica();
    const ids = (f.cargas ?? []).filter((c) => c.caso === casoPP.id).map((c) => c.id);
    if (ids.length)
      mezcla.aviso(
        `El caso ${casoPP.id} lleva el peso propio, que calcula el programa, y además ${ids.length === 1 ? "una carga" : `${ids.length} cargas`} del usuario (${ids.slice(0, 6).join(", ")}${ids.length > 6 ? "…" : ""}): no se distingue lo uno de lo otro. Páselas a un caso de cargas muertas con la misma acción; las combinaciones dan lo mismo.`,
        [casoPP.id, ...ids],
        { caso: casoPP.id, cargas: ids },
      );
  }

  const vacio = new Registro("sensatez/caso-vacio", "Casos vacíos", "un caso sin cargas ni peso propio");
  // ES: con lo que pasan las escaleras al edificio
  const usados = new Set([...(f.cargas ?? []).map((c) => c.caso), ...resolverEscaleras(f).calculadas.flatMap((x) => x.cargas.map((c) => c.caso))]);
  for (const c of f.casos) {
    vacio.aplica();
    // IG: una nocional con su inclinación no lleva cargas: las pone el programa
    if (!c.pesoPropio && !usados.has(c.id) && c.accion?.inclinacion === undefined) vacio.aviso(`El caso ${c.id} no tiene ninguna carga.`, [c.id]);
  }

  const dup = new Registro("sensatez/carga-duplicada", "Cargas duplicadas", "una carga igual a otra salvo el id, en el mismo caso");
  const vistas = new Map<string, string>();
  for (const c of f.cargas ?? []) {
    dup.aplica();
    const k = claveCarga(c);
    const otra = vistas.get(k);
    if (otra) dup.aviso(`La carga ${c.id} es igual que la ${otra} (mismo caso, mismo destino y mismos valores): ¿está dos veces?`, [c.id, otra]);
    else vistas.set(k, c.id);
  }

  const sinCarga = forjadosSinCarga(f);

  const arriba = new Registro("sensatez/carga-hacia-arriba", "Cargas verticales hacia arriba", "en un caso G, Q o S, o sin acción");
  const caso = new Map(f.casos.map((c) => [c.id, c]));
  for (const c of f.cargas ?? []) {
    const k = caso.get(c.caso);
    const t = k ? tipoCaso(k) : null;
    if (t !== null && !["G", "Q", "S"].includes(t)) continue;
    const vs = verticales(c);
    if (!vs.length) continue;
    arriba.aplica();
    if (vs.some((v) => v > 0)) arriba.aviso(`La carga ${c.id} del caso ${c.caso} va hacia arriba (componente vertical ${num(Math.max(...vs))} > 0; Z es hacia arriba): ¿falta el signo?`, [c.id, c.caso]);
  }
  return [sinPP, mezcla, vacio, dup, sinCarga, arriba];
}

/**
 * Un forjado sin cargas muertas o sin sobrecarga de uso en una planta en la que los demás la llevan (CP): el que se
 * dibujó después de poner las cargas. Cuentan las de superficie de todos los casos de la misma acción (un garaje y
 * unas viviendas en la misma planta van en dos casos de uso), también las de una zona que lo toca. No mira las losas
 * de cimentación ni el uso de una cubierta de 40° o más, que no lo lleva.
 */
function forjadosSinCarga(f: ModeloFisico): Registro {
  const r = new Registro("sensatez/forjado-sin-carga", "Forjados sin la carga de su planta", "un forjado sin cargas muertas o sin uso en una planta en la que la llevan al menos la mitad");
  const superficies = (f.cargas ?? []).filter((c) => c.tipo === "superficie" && c.q[2] !== 0) as Extract<CargaFisica, { tipo: "superficie" }>[];
  if (!superficies.length) return r;
  const inc = inclinacionFisico(f);
  const forjados = [...(f.losas ?? []).filter((l) => !l.cimentacion), ...(f.panos ?? [])];
  for (const [t, que] of [
    ["G", "cargas muertas"],
    ["Q", "sobrecarga de uso"],
  ] as const) {
    const casos = new Set(f.casos.filter((c) => !c.pesoPropio && tipoCaso(c) === t).map((c) => c.id));
    const suyas = superficies.filter((c) => casos.has(c.caso));
    if (!suyas.length) continue;
    for (const p of f.plantas) {
      const xs = forjados.filter((x) => x.planta === p.id && !(t === "Q" && (inc.plano(x.id)?.pendiente ?? 0) >= Math.tan((40 * Math.PI) / 180) - 1e-9));
      const aqui = suyas.filter((c) => c.planta === p.id);
      if (xs.length < 2 || !aqui.length) continue;
      r.aplica();
      const lleva = (x: (typeof xs)[number]) => aqui.some((c) => (c.losa ?? c.pano ?? (c.zona && !c.faldon ? x.id : "")) === x.id && (!c.zona || Math.abs(momentosInterseccion(regionDe(x), c.zona).A) > 0));
      const sin = xs.filter((x) => !lleva(x)).map((x) => x.id);
      if (sin.length && sin.length <= xs.length / 2)
        r.aviso(`En la planta ${p.id}, ${sin.length === 1 ? `el forjado ${sin[0]} no lleva` : `los forjados ${sin.slice(0, 6).join(", ")}${sin.length > 6 ? "…" : ""} no llevan`} ${que}, y los demás sí: ¿falta?`, sin, { planta: p.id, accion: t });
    }
  }
  return r;
}

/**
 * Carga de cada planta por m² de sus losas y paños, por tipo de acción, y plantas a las que les
 * falta un caso. Las cargas por planta son las del resumen (A1): lo que recibe cada planta, con el
 * peso propio (el de un tramo de pilar o de muro, en la planta de su cabeza).
 */
function cargasPorM2(f: ModeloFisico, P: Plantas, res: Resumen): Registro[] {
  const U = UMBRALES;
  const reg = new Registro(
    "sensatez/carga-planta",
    "Carga por m² de planta",
    `casos G ${rango(U.cargaG, "kN/m²")}; Q ${rango(U.cargaQ)}; S ${rango(U.cargaS)}; cada caso sin acción, más de ${num(U.cargaSinAccion)} kN/m²`,
  );
  const tipos = new Map(f.casos.map((c) => [c.id, tipoCaso(c)]));
  const hay = (t: TipoAccion) => f.casos.some((c) => tipoCaso(c) === t);
  for (const pl of res.plantas) {
    const A = P.area.get(pl.id)!;
    if (!(A > 0)) continue;
    for (const [t, r, minimo] of [
      ["G", U.cargaG, true],
      ["Q", U.cargaQ, false],
      ["S", U.cargaS, false],
    ] as const) {
      if (!hay(t)) continue;
      const casos = f.casos.filter((c) => tipos.get(c.id) === t).map((c) => c.id);
      const q = casos.reduce((s, c) => s + (pl.cargas[c] ?? 0), 0) / A;
      if (!minimo && q === 0) continue; // que falte la carga lo dice «planta sin caso»
      reg.peor(salida(q, r), `${pl.id}, ${t}: ${num(q)} kN/m²`);
      if (fuera(q, r))
        reg.aviso(`La planta ${pl.id} recibe ${num(q)} kN/m² de los casos ${t} (${casos.join(", ")}), con ${num(A)} m² de losas y paños (${rango(r, "kN/m²")}): ¿unidades, cargas olvidadas o duplicadas?`, [pl.id, ...casos], { valor: q, tipo: t });
    }
    for (const c of f.casos) {
      if (tipos.get(c.id) !== null) continue;
      const q = (pl.cargas[c.id] ?? 0) / A;
      reg.peor(q / U.cargaSinAccion, `${pl.id}, ${c.id}: ${num(q)} kN/m²`);
      if (Math.abs(q) > U.cargaSinAccion) reg.aviso(`La planta ${pl.id} recibe ${num(q)} kN/m² del caso ${c.id} (más de ${num(U.cargaSinAccion)} kN/m²): ¿está en N?`, [pl.id, c.id], { valor: q });
    }
  }

  const falta = new Registro("sensatez/planta-sin-caso", "Plantas sin la carga de un caso", "una planta con losas o paños sin carga de un caso que carga a la mayoría (salvo la más alta y las cubiertas)");
  // Fase LC: una planta cuyas losas son todas de cimentación no recibe las cargas de los forjados
  const soloCimentacion = (id: string) => {
    const ls = (f.losas ?? []).filter((l) => l.planta === id);
    return ls.length > 0 && ls.every((l) => l.cimentacion) && !(f.panos ?? []).some((x) => x.planta === id);
  };
  const conArea = P.ids.filter((id) => P.area.get(id)! > 0 && !soloCimentacion(id));
  const masAlta = conArea[0];
  for (const c of f.casos) {
    const t = tipos.get(c.id);
    if (c.pesoPropio || (t !== null && t !== undefined && ACCIONES_NO_GRAVITATORIAS.includes(t))) continue;
    const cargadas = conArea.filter((id) => (res.plantas.find((p) => p.id === id)!.cargas[c.id] ?? 0) > 0);
    if (cargadas.length < 2 || cargadas.length < conArea.length / 2) continue;
    falta.aplica();
    for (const id of conArea) {
      if (cargadas.includes(id) || id === masAlta || f.plantas[P.indice.get(id)!]!.tipo === "cubierta") continue;
      falta.aviso(`La planta ${id} no recibe ninguna carga del caso ${c.id}, que carga ${cargadas.length} de las ${conArea.length} plantas con losas o paños: ¿la carga está en otro caso o falta?`, [id, c.id]);
    }
  }
  return [reg, falta];
}

// ─── Pilares ────────────────────────────────────────────────────────────────────────────────────

function pilares(f: ModeloFisico, P: Plantas, epsSnap: number): Registro[] {
  const arranque = new Registro("sensatez/pilar-arranque", "Arranques de pilares", "un pilar con vínculo en la base que arranca en una planta que no es la más baja");
  const corte = new Registro("sensatez/pilar-interrumpido", "Pilares interrumpidos", "un pilar que acaba bajo una losa o un paño de la planta de encima que cubre su eje");
  const ultima = P.ids.length - 1;
  for (const p of f.pilares ?? []) {
    const [kb, kh] = [P.indice.get(p.desde), P.indice.get(p.hasta)];
    if (kb === undefined || kh === undefined) continue; // lo dice el compilador
    arranque.aplica();
    corte.aplica();
    if ((p.base ?? "empotrado") !== "ninguno" && kb !== ultima)
      arranque.aviso(`El pilar ${p.id} arranca ${p.base ?? "empotrado"} en la planta ${p.desde}, que no es la más baja: ¿le falta un tramo debajo o tendría que nacer sobre otra pieza (base "ninguno")?`, [p.id, p.desde]);
    if (kh === 0) continue;
    const encima = P.ids[kh - 1]!;
    // PF: el eje del último tramo de p frente al del primero de q (el centro de su sección)
    const eje = (x: typeof p, cabeza: string) => ejeSeccion(x, f.secciones?.find((s) => s.id === (x.tramos?.find((t) => t.planta === cabeza)?.seccion ?? x.seccion)));
    const [px, py] = eje(p, p.hasta);
    const sigue = (f.pilares ?? []).some((q) => {
      if (q === p || q.desde !== p.hasta) return false;
      const [qx, qy] = eje(q, encima);
      return Math.hypot(qx - px, qy - py) <= epsSnap * MARGEN_SNAP;
    });
    if (sigue) continue;
    const cubre = [...(f.losas ?? []), ...(f.panos ?? [])].find((x) => x.planta === encima && puntoEnRegion([px, py], regionDe(x)));
    if (cubre) corte.aviso(`El pilar ${p.id} acaba en la planta ${p.hasta}, pero ${"espesor" in cubre ? "la losa" : "el paño"} ${cubre.id} de la planta ${encima} pasa sobre su eje: ¿tendría que seguir hasta arriba?`, [p.id, cubre.id]);
  }
  return [arranque, corte];
}

// ─── Peso propio ────────────────────────────────────────────────────────────────────────────────

export interface PesoPropioPlanta {
  planta: string;
  /** Σ V·γ de cada tipo de pieza, kN: pilares y muros, los tramos con su cabeza en la planta. */
  pilares: number;
  vigas: number;
  losas: number;
  panos: number;
  muros: number;
  /** Fase BN: las barras entre dos niveles, enteras en la planta de su extremo alto (sólo si el modelo tiene alguna). */
  barras?: number;
  /** Lo que el compilador no cuenta dos veces (C2-g, C3-g), estimado aparte, kN. */
  solapes: number;
  esperado: number;
  /** El del cálculo (el caso de peso propio sin las demás cargas), kN; null si no se pudo compilar. */
  calculado: number | null;
}

export interface DesglosePesoPropio {
  caso: string;
  plantas: PesoPropioPlanta[];
  total: Omit<PesoPropioPlanta, "planta">;
  /** Lo calculado, todavía sin hacer (`sensatezModelo` con `"pendiente"`): la columna va vacía. */
  pendiente?: true;
}

/**
 * A-9: trozos [desde, hasta] del tramo `t` de una viga de la planta k que corren por el eje de un
 * muro que llega a esa planta desde abajo (los extremos del tramo del muro a ≤ eps de su recta),
 * con el espesor del muro.
 */
export function sobreMuros(t: { A: Vec2; L: number; u: Vec2 }, k: number, f: ModeloFisico, P: Plantas, eps: number): { desde: number; hasta: number; t: number }[] {
  const r: { desde: number; hasta: number; t: number }[] = [];
  const pr = (q: Vec2) => {
    const [dx, dy] = [q[0] - t.A[0], q[1] - t.A[1]];
    return { s: dx * t.u[0] + dy * t.u[1], d: Math.abs(dx * t.u[1] - dy * t.u[0]) };
  };
  for (const m of f.muros ?? []) {
    if (!P.tramosVertical(m).includes(k)) continue;
    for (const tm of tramos(m.puntos)) {
      const [a, b] = [pr(tm.A), pr(tm.B)];
      if (a.d > eps || b.d > eps) continue;
      const [desde, hasta] = [Math.max(0, Math.min(a.s, b.s)), Math.min(t.L, Math.max(a.s, b.s))];
      if (hasta - desde > eps) r.push({ desde, hasta, t: m.espesor });
    }
  }
  return r;
}

/**
 * El pp de una losa (kN/m²) en su zona maciza o aligerada y en sus ábacos, como el compilador (C4-i,
 * `pesoForjado.ts`). Un reticular con casetón "perdido" sin pp (error del compilador) pesa como el
 * recuperable.
 */
export function ppLosa(l: Losa, m: Material): { pp: number; ppAbaco: number } {
  const g = gammaMaterial(m);
  const r = l.reticular;
  return ppLosaFisica(l, g) ?? { pp: g * volumenReticular({ h: l.espesor, hf: r!.capa, bw: r!.nervio, s: r!.intereje }), ppAbaco: g * l.espesor };
}

/** El pp de un paño (kN/m²), como el compilador: el escrito o el de su vigueta en T y su bovedilla (`pesoForjado.ts`). */
export function ppDePano(f: ModeloFisico, p: PanoUnidireccional): number | undefined {
  const s = seccionDePano(f, p);
  return ppPano(p, s, s && f.materiales.find((x) => x.id === s.material));
}

/**
 * Lo que una viga de hormigón de canto h y peso específico γ bajo una losa o un paño pesa por m² de
 * planta en el punto q, sin lo que ese trozo de su ancho ya pesa como forjado (C2-g, AU-4):
 * γ·h − min(γ·min(h, t), pp), con el pp del ábaco si q cae en uno.
 */
export function pesoLibre(f: ModeloFisico, planta: string, q: Vec2, h: number, gamma: number): number {
  const solido = (t: number, pp: number) => gamma * h - Math.min(gamma * Math.min(h, t), pp);
  const l = (f.losas ?? []).find((x) => x.planta === planta && puntoEnRegion(q, regionDe(x)));
  const m = l && f.materiales.find((x) => x.id === l.material);
  if (l && m) {
    const { pp, ppAbaco } = ppLosa(l, m);
    const enAbaco = (l.reticular?.abacos ?? []).some((ab) => puntoEnRegion(q, { contorno: ab, huecos: [] }));
    return solido(l.espesor, enAbaco ? ppAbaco : pp);
  }
  if (l) return gamma * (h - Math.min(h, l.espesor));
  const pn = (f.panos ?? []).find((x) => x.planta === planta && puntoEnRegion(q, regionDe(x)));
  const s = pn && seccionDePano(f, pn);
  const hv = s ? (cantoSeccion(s) ?? 0) + (pn!.capa ?? 0) : null;
  return hv ? solido(hv, ppDePano(f, pn!) ?? 0) : gamma * h;
}

/**
 * Peso propio esperado por planta y tipo de pieza, sin la malla: Σ V·γ con el pp de las losas y
 * los paños, menos los solapes que el compilador descuenta (C2-g: una viga rectangular de
 * hormigón bajo una losa o un paño no pesa lo que su ancho ya pesa como forjado, AU-4; C3-g: el muro, menos su solape con
 * las losas, la mitad por cada lado de la planta al que llega). Estos se estiman por la huella de
 * la pieza (su eje con su ancho) dentro de las losas. El pilar no descuenta su solape (A-9). Una barra
 * entre dos niveles (fase BN) pesa γ·A por su longitud real, en la planta de su extremo alto salvo su
 * zona rígida en el extremo bajo (CB-f, la que el compilador lleva al nudo de esa planta).
 */
export function pesoPropioEsperado(f: ModeloFisico, P: Plantas, eps = 0.05, toleranciaAbacos = TOLERANCIA_ABACOS, planoForjado: "superior" | "medio" = "superior"): Omit<PesoPropioPlanta, "calculado">[] {
  // MA2: con los ábacos que usa el compilador (los de los pilares y los unidos)
  f = resolverAbacos(f, toleranciaAbacos).modelo;
  const material = new Map(f.materiales.map((m) => [m.id, m]));
  const seccion = new Map(f.secciones.map((s) => [s.id, s]));
  const conBarras = !!f.barras?.length;
  const r = new Map(P.ids.map((id) => [id, { planta: id, pilares: 0, vigas: 0, losas: 0, panos: 0, muros: 0, ...(conBarras ? { barras: 0 } : {}), solapes: 0, esperado: 0 } as Omit<PesoPropioPlanta, "calculado">]));
  const pesoSeccion = (id: string) => {
    const s = seccion.get(id);
    const m = s && material.get(s.material);
    return s && m ? { s, m, w: areaSeccion(s) * gammaMaterial(m) } : null;
  };
  // A4-27 (LI5-2): bajo un faldón, pilares, vigas y muros llegan hasta su plano, y pesan por lo que miden
  const inc = inclinacionFisico(f, undefined, eps);
  for (const p of f.pilares ?? []) {
    const ks = P.tramosVertical(p);
    for (const k of ks) {
      const w = pesoSeccion(p.tramos?.find((t) => t.planta === P.ids[k])?.seccion ?? p.seccion);
      if (!w) continue;
      let crece = 0;
      if (inc.hay) {
        // El nudo de cada planta, en el eje del tramo que le llega desde abajo (PF)
        const eje = (kn: number) => {
          const sn = seccion.get(p.tramos?.find((t) => t.planta === P.ids[Math.min(kn, ks[ks.length - 1]!)])?.seccion ?? p.seccion);
          return sn ? ejeSeccion(p, sn) : ([p.x, p.y] as const);
        };
        const [a, b] = [eje(k), eje(k + 1)];
        crece = inc.subida(k, a[0], a[1]) - inc.subida(k + 1, b[0], b[1]);
      }
      r.get(P.ids[k]!)!.pilares += w.w * (P.altura(k) + crece);
    }
  }
  const losasEn = (planta: string) => (f.losas ?? []).filter((l) => l.planta === planta);
  const panosEn = (planta: string) => (f.panos ?? []).filter((x) => x.planta === planta);
  // Fase DN: el desnivel de cada viga, el del forjado más alto que la toca (DN-e), como el compilador
  const desnivelViga = desnivelesVigasFisico(f, eps);
  for (const v of f.vigas ?? []) {
    const w = pesoSeccion(v.seccion);
    if (!w) continue;
    const x = r.get(v.planta)!;
    x.vigas += w.w * (inc.hay ? longitudReal(inc, P.indice.get(v.planta)!, v.puntos).L : longitud(v.puntos));
    if (w.s.forma !== "rectangular" || w.m.tipo !== "hormigon") continue;
    // C2-g: bajo una losa o un paño, sólo lo que no pesa ya como forjado (AU-4)
    const gamma = gammaMaterial(w.m);
    const k = P.indice.get(v.planta)!;
    for (const t of tramos(v.puntos)) {
      const huella = huellaTramo(t, w.s.b);
      const hs = w.s.h;
      const dv = desnivelViga.get(v.id) ?? 0;
      // DN: con un desnivel, sólo lo que se solapan en canto la viga (cara superior en dv) y el forjado
      // A4-27: bajo un faldón, el solape va con la longitud real del tramo, como su peso
      const real = inc.hay ? longitudReal(inc, k, [t.A, t.B]).L / (Math.hypot(t.B[0] - t.A[0], t.B[1] - t.A[1]) || 1) : 1;
      const forjado = (t: number, pp: number, dz = 0) => {
        if (dv === 0 && dz === 0) return real * Math.min(gamma * Math.min(hs, t), pp);
        const solape = Math.max(0, Math.min(dv, dz) - Math.max(dv - hs, dz - t));
        return real * Math.min(gamma * solape, pp * (solape / t));
      };
      for (const l of losasEn(v.planta)) {
        const ml = material.get(l.material);
        if (!ml) continue;
        const { pp, ppAbaco } = ppLosa(l, ml);
        const A = momentosInterseccion(regionDe(l), huella).A;
        // Lo de los ábacos dentro de la losa (uno de fachada se sale de ella): el ábaco recortado por la huella, que es convexa
        const Aab = (l.reticular?.abacos ?? []).reduce((t, ab) => t + (recorteRegionConvexo({ contorno: ab, huecos: [] }, huella) ?? []).reduce((u, z) => u + Math.abs(momentosInterseccion(regionDe(l), z).A), 0), 0);
        x.solapes += (A - Aab) * forjado(l.espesor, pp, l.desnivel ?? 0) + Aab * forjado(l.espesor, ppAbaco, l.desnivel ?? 0);
      }
      for (const pn of panosEn(v.planta)) {
        const h = seccionDePano(f, pn);
        const hv = h ? (cantoSeccion(h) ?? 0) + (pn.capa ?? 0) : null;
        if (hv) x.solapes += momentosInterseccion(regionDe(pn), huella).A * forjado(hv, ppDePano(f, pn) ?? 0, pn.desnivel ?? 0);
      }
      // A-9: por el eje de un muro que le llega desde abajo, sólo lo que sobresale de él
      for (const o of sobreMuros(t, k, f, P, eps)) {
        const sm = (o.desde + o.hasta) / 2;
        const { b, h } = w.s;
        const wl = [1, -1].reduce((suma, lado) => suma + pesoLibre(f, v.planta, [t.A[0] + t.u[0] * sm - (lado * t.u[1] * b) / 4, t.A[1] + t.u[1] * sm + (lado * t.u[0] * b) / 4], h, gamma), 0);
        // Lo que una peraltada sube sobre la cota, a la que llega el muro, pesa entero
        x.solapes += (Math.min(b, o.t) / 2) * (wl - (v.posicion === "peraltada" ? 2 * gamma * Math.max(0, desnivelViga.get(v.id) ?? 0) : 0)) * (o.hasta - o.desde);
      }
    }
  }
  for (const l of f.losas ?? []) {
    const m = material.get(l.material);
    if (!m) continue;
    // Fase LI: una losa inclinada pesa por su superficie real (el espesor, perpendicular a ella)
    const pl = l.plano === undefined ? null : planoDeLosa(l, (id) => (P.indice.has(id) ? P.cotas[P.indice.get(id)!] : undefined));
    r.get(l.planta)!.losas += pesoLosa(l, m) / (pl && !("error" in pl) ? pl.cos : 1);
  }
  for (const pn of f.panos ?? []) {
    // LI5: un paño inclinado pesa por su superficie real
    const pl = pn.plano === undefined ? null : planoDeLosa(pn, (id) => (P.indice.has(id) ? P.cotas[P.indice.get(id)!] : undefined));
    r.get(pn.planta)!.panos += ((ppDePano(f, pn) ?? 0) * areaRegion(pn)) / (pl && !("error" in pl) ? pl.cos : 1);
  }
  for (const m of f.muros ?? []) {
    const mat = material.get(m.material);
    if (!mat) continue;
    const w = gammaMaterial(mat) * m.espesor;
    const L = longitud(m.puntos);
    const ks = P.tramosVertical(m);
    const zBase = P.cotas[P.indice.get(m.desde)!]!;
    for (const k of ks) {
      const [z0, z1] = [P.cotas[k + 1]! - zBase, P.cotas[k]! - zBase];
      const huecos = (m.huecos ?? []).reduce((s, h) => s + Math.max(0, h.hasta - h.desde) * Math.max(0, Math.min(z1, h.z1) - Math.max(z0, h.z0)), 0);
      r.get(P.ids[k]!)!.muros += w * (L * (z1 - z0) - huecos);
    }
    // El hastial: lo que la cabeza sube bajo un faldón, en su última planta
    if (inc.hay) r.get(P.ids[ks[0]!]!)!.muros += w * longitudReal(inc, ks[0]!, m.puntos).A;
    // C3-g: el solape con las losas de cada planta a la que llega, lo que la losa ocupa del muro de
    // debajo y del de encima (A2-58: todo el canto en la cabeza con RV-b; la mitad y la mitad con el plano medio)
    const kh = ks[0]!;
    const kb = ks[ks.length - 1]! + 1;
    const [fDebajo, fEncima] = SOLAPE_MURO_LOSA[planoForjado];
    for (let k = kh; k <= kb; k++) {
      const lados = (k < kb ? fDebajo : 0) + (k > kh ? fEncima : 0);
      if (!lados) continue;
      for (const l of losasEn(P.ids[k]!))
        for (const t of tramos(m.puntos)) r.get(P.ids[k]!)!.solapes += momentosInterseccion(regionDe(l), huellaTramo(t, m.espesor)).A * l.espesor * gammaMaterial(mat) * lados;
    }
  }
  for (const b of f.barras ?? []) {
    const w = pesoSeccion(b.seccion);
    const AB = puntosBarraInclinada(f.plantas, b, inc);
    const [ki, kf] = [P.indice.get(b.inicio.planta), P.indice.get(b.fin.planta)];
    if (!w || !AB || ki === undefined || kf === undefined) continue;
    const L = Math.hypot(AB[1][0] - AB[0][0], AB[1][1] - AB[0][1], AB[1][2] - AB[0][2]);
    // La zona rígida del extremo bajo (si lo hay), a su planta
    const bajo = ki === kf ? 0 : zonaRigidaBarra(f, ki > kf ? AB[0] : AB[1], ki > kf ? AB[1] : AB[0], Math.max(ki, kf), eps);
    r.get(P.ids[Math.min(ki, kf)]!)!.barras! += w.w * (L - bajo);
    r.get(P.ids[Math.max(ki, kf)]!)!.barras! += w.w * bajo;
  }
  for (const x of r.values()) x.esperado = x.pilares + x.vigas + x.losas + x.panos + x.muros + (x.barras ?? 0) - x.solapes;
  return [...r.values()];
}

/**
 * Una polilínea de la planta k bajo las losas inclinadas: su longitud real L y el área A entre ella y
 * el plano de la planta (m², con signo), con la subida lineal entre los cruces con los bordes de los faldones.
 */
function longitudReal(inc: ReturnType<typeof inclinacionFisico>, k: number, puntos: readonly Vec2[]): { L: number; A: number } {
  let [L, A] = [0, 0];
  for (let i = 0; i + 1 < puntos.length; i++) {
    const q = inc.partir(k, puntos[i]!, puntos[i + 1]!);
    for (let j = 0; j + 1 < q.length; j++) {
      const [a, b] = [q[j]!, q[j + 1]!];
      const d = Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1]);
      L += Math.hypot(d, b.dz - a.dz);
      A += (d * (a.dz + b.dz)) / 2;
    }
  }
  return { L, A };
}

/**
 * Lo que una barra recorre en la huella del pilar de hormigón al que llega en X (CB-f), desde X hacia
 * Y, m: la zona rígida del compilador (`piezas.ts`), con la huella del nudo de la planta k.
 */
function zonaRigidaBarra(f: ModeloFisico, X: readonly number[], Y: readonly number[], k: number, eps: number): number {
  const L = Math.hypot(Y[0]! - X[0]!, Y[1]! - X[1]!, Y[2]! - X[2]!);
  const h = Math.hypot(Y[0]! - X[0]!, Y[1]! - X[1]!) / L;
  if (!(h > 1e-9)) return 0;
  const ids = f.plantas.map((p) => p.id);
  const Q: Vec2 = [X[0]!, X[1]!];
  let mejor: { d: number; huella: ReturnType<typeof huellaPilar>; hormigon: boolean } | null = null;
  for (const p of f.pilares ?? []) {
    const [kb, kh] = [ids.indexOf(p.desde), ids.indexOf(p.hasta)];
    if (!(k >= kh && k <= kb)) continue;
    // El tramo del nudo: el de debajo o, en la planta de su base, el de encima
    const kt = k < kb ? k : k - 1;
    const sec = f.secciones.find((x) => x.id === (p.tramos?.find((t) => t.planta === ids[kt])?.seccion ?? p.seccion));
    const mat = sec && f.materiales.find((m) => m.id === sec.material);
    if (!sec || !mat) continue;
    const forma = compilarSeccion(sec, mat, true).huella;
    if (!forma) continue;
    const [cx, cy] = ejeSeccion(p, sec);
    const huella = huellaPilar(cx, cy, p.giro ?? 0, forma);
    const d = distanciaAHuella(Q, huella);
    if (d <= eps && (!mejor || d < mejor.d)) mejor = { d, huella, hormigon: mat.tipo === "hormigon" };
  }
  if (!mejor?.hormigon) return 0;
  const u: Vec2 = [(Y[0]! - X[0]!) / (L * h), (Y[1]! - X[1]!) / (L * h)];
  const cu = cuerdaHuella(Q, u, mejor.huella, 1e-6);
  return cu ? Math.max(0, cu[1]) / h : 0;
}

/**
 * Peso de una losa, kN: su pp por su área o, sin él, γ·e (maciza) o, en un reticular (C4-i), el pp
 * de su casetón en la zona aligerada y γ·e en los ábacos (`ppLosa`).
 */
export function pesoLosa(l: Losa, m: Material): number {
  const A = areaRegion(l);
  // En un reticular, el pp escrito es el de la zona aligerada y los ábacos pesan γ·canto (MA3)
  if (l.pp !== undefined && !l.reticular) return l.pp * A;
  if (!l.reticular) return gammaMaterial(m) * l.espesor * A;
  const { pp, ppAbaco } = ppLosa(l, m);
  const Aab = (l.reticular.abacos ?? []).reduce((t, ab) => t + Math.abs(momentosInterseccion(regionDe(l), ab).A), 0);
  return pp * (A - Aab) + ppAbaco * Aab;
}

/**
 * Peso propio del cálculo por planta: el caso de peso propio compilado sin las demás cargas, con
 * el reparto por planta del resumen. Una compilación más (sin cargas, la misma malla salvo lo que
 * siembran las cargas, que no cambia el peso).
 */
export function pesoPropioCalculado(f: ModeloFisico, opciones: OpcionesCompilacion | undefined): Map<string, number> | null {
  const caso = f.casos.find((c) => c.pesoPropio);
  if (!caso) return null;
  // Sin la zona rígida de la base de los pilares (LV-d): el peso es el mismo, pero el de esa zona
  // iría al nudo de la planta de abajo, y el esperado cuenta el tramo entero en la de su cabeza
  // Sin las acciones del programa (VS): no cambian el peso ni la malla, y sus casos no están aquí (las
  // masas del sismo nombran casos que se quitan)
  // Sin las escaleras (ES): su peso son cargas, no piezas del modelo, y el esperado no lo cuenta
  const { acciones: _a, escaleras: _e, ...sinAcciones } = f;
  const c = compilar({ ...sinAcciones, casos: [caso], cargas: [] }, { ...opciones, zonaRigidaBase: false });
  if (!c.valido) return null;
  const ids = f.plantas.map((p) => p.id);
  const r = new Map<string, number>();
  for (const [id, sub] of cargasPorPlanta(c, ids)) r.set(id, -resultanteAnalitica(sub, 0, [0, 0, 0]).F[2]);
  return r;
}

/**
 * Lo calculado del peso propio: sin darlo, se compila (`pesoPropioCalculado`); `"pendiente"`, se deja
 * para después (la comprobación sale «pendiente» y la columna, vacía).
 */
export type PesoCalculado = Map<string, number> | null | "pendiente";

function pesoPropio(f: ModeloFisico, P: Plantas, opciones: OpcionesCompilacion | undefined, dado?: PesoCalculado): { registro: Registro; desglose: DesglosePesoPropio | null } {
  const U = UMBRALES;
  const reg = new Registro("sensatez/peso-propio", "Peso propio calculado frente al esperado", `difieren más de un ${num(U.pesoPropio * 100)} % (por planta y en total)`);
  const caso = f.casos.find((c) => c.pesoPropio);
  if (!caso) return { registro: reg, desglose: null };
  const pendiente = dado === "pendiente";
  const calc = dado === undefined ? pesoPropioCalculado(f, opciones) : pendiente ? null : dado;
  if (pendiente) reg.c.estado = "pendiente";
  const plantas: PesoPropioPlanta[] = pesoPropioEsperado(f, P, opciones?.epsSnap, (opciones?.tamanoMalla ?? TAMANO_MALLA) / 2, opciones?.planoForjado ?? "superior").map((x) => ({ ...x, calculado: calc ? (calc.get(x.planta) ?? 0) : null }));
  const total = { pilares: 0, vigas: 0, losas: 0, panos: 0, muros: 0, ...(f.barras?.length ? { barras: 0 } : {}), solapes: 0, esperado: 0, calculado: calc ? 0 : null } as DesglosePesoPropio["total"];
  for (const x of plantas) {
    for (const k of ["pilares", "vigas", "losas", "panos", "muros", "solapes", "esperado"] as const) total[k] += x[k];
    if (total.barras !== undefined) total.barras += x.barras ?? 0;
  }
  if (calc) total.calculado = plantas.reduce((s, x) => s + x.calculado!, 0);
  for (const x of [...plantas, { ...total, planta: "total" }]) {
    if (x.calculado === null || !(x.esperado > 0 || x.calculado > 0)) continue;
    const d = (x.calculado - x.esperado) / Math.max(x.esperado, x.calculado);
    reg.peor(Math.abs(d), `${x.planta}: ${num(d * 100, 2)} %`);
    if (Math.abs(d) > U.pesoPropio)
      reg.aviso(
        `${x.planta === "total" ? "En total" : `En la planta ${x.planta}`}, el peso propio del cálculo es ${num(x.calculado)} kN y el esperado (Σ V·γ menos solapes), ${num(x.esperado)} kN (${num(d * 100, 2)} %): ¿falta el pp de alguna pieza o hay piezas que no se compilan?`,
        x.planta === "total" ? [caso.id] : [x.planta, caso.id],
        { calculado: x.calculado, esperado: x.esperado },
      );
  }
  return { registro: reg, desglose: { caso: caso.id, plantas, total, ...(pendiente ? { pendiente: true as const } : {}) } };
}

// ─── Bordes de forjado ──────────────────────────────────────────────────────────────────────────

type Forjado = { id: string; planta: string; contorno: readonly Vec2[]; huecos?: readonly (readonly Vec2[])[] };

/** Los anillos de un forjado: el contorno y sus huecos. */
export const anillosForjado = (x: Forjado): (readonly Vec2[])[] => [x.contorno, ...(x.huecos ?? [])];

/**
 * Los ejes que atan el borde de un forjado: los tramos de las vigas y los apoyos lineales de su
 * planta, de los muros que llegan a ella o salen de ella, y los bordes de los otros forjados de la
 * planta. Los de las vigas, con su ancho: un borde dentro de él también está atado (fase LV: la
 * losa se une a la viga por su cara, así que el borde puede ir por el eje o hasta la cara de fuera),
 * y hasta TIRA_MAXIMA·b más allá de su cara de fuera (fase TB: la tira de borde, `libresTramo`).
 */
export function ejesQueAtan(f: ModeloFisico, P: Plantas, x: Forjado): { A: Vec2; B: Vec2; ancho?: number }[] {
  const k = P.indice.get(x.planta);
  const ejes: { A: Vec2; B: Vec2; ancho?: number }[] = [];
  if (k === undefined) return ejes;
  const ancho = (id: string) => {
    const sc = (f.secciones ?? []).find((s) => s.id === id);
    return sc?.forma === "rectangular" ? sc.b : sc?.forma === "circular" ? sc.D : 0;
  };
  // LI8: una rampa (su plano llega a otra planta) se cose a esa planta en su lado bajo: lo de esa planta también la ata
  const plantas = new Set([x.planta]);
  for (const q of (x as { plano?: readonly { planta?: string }[] }).plano ?? []) if (q.planta !== undefined && P.indice.has(q.planta)) plantas.add(q.planta);
  const ks = [...plantas].map((id) => P.indice.get(id)!);
  for (const v of f.vigas ?? []) if (plantas.has(v.planta)) ejes.push(...tramos(v.puntos).map((t) => ({ ...t, ancho: ancho(v.seccion) })));
  for (const a of f.apoyosLineales ?? []) if (plantas.has(a.planta)) ejes.push(...tramos(a.puntos));
  for (const m of f.muros ?? []) {
    const [kh, kb] = [P.indice.get(m.hasta), P.indice.get(m.desde)];
    if (kh !== undefined && kb !== undefined && ks.some((kx) => kh <= kx && kx <= kb)) ejes.push(...tramos(m.puntos));
  }
  for (const o of [...(f.losas ?? []), ...(f.panos ?? [])]) if (o.id !== x.id && plantas.has(o.planta)) for (const an of anillosForjado(o)) ejes.push(...tramos([...an, an[0]!]));
  return ejes;
}

/**
 * Los trozos [s0, s1] del tramo t (de A a B, de largo L y dirección u) que no van sobre ninguno de los
 * `ejes` (a ≤ eps de su recta, o dentro de su ancho), de más de eps. Con `dentro` (la normal del
 * tramo hacia el forjado), como el compilador en la fase TB (`tirasBorde`): una viga del lado del
 * forjado ata también el borde que queda a no más de TIRA_MAXIMA·b de su cara de fuera (su tira va
 * con la viga), y una viga ata hasta el extremo del tramo si le queda a no más de b/2 + TIRA_MAXIMA·b
 * (la esquina más allá del pilar de esquina, en el que acaba la viga). Un tramo que cae entero en esa
 * franja de la viga (un escalón del borde junto a ella) también está atado.
 */
export function libresTramo(t: { A: Vec2; L: number; u: Vec2 }, ejes: readonly { A: Vec2; B: Vec2; ancho?: number }[], eps: number, dentro?: Vec2): [number, number][] {
  const pr = (q: Vec2) => {
    const [dx, dy] = [q[0] - t.A[0], q[1] - t.A[1]];
    return { s: dx * t.u[0] + dy * t.u[1], d: Math.abs(dx * t.u[1] - dy * t.u[0]), n: dentro ? dx * dentro[0] + dy * dentro[1] : 0 };
  };
  const cub: [number, number][] = [];
  for (const e of ejes) {
    const w = e.ancho ?? 0;
    if (dentro && w > 0) {
      const Le = Math.hypot(e.B[0] - e.A[0], e.B[1] - e.A[1]);
      const ue: Vec2 = Le > 0 ? [(e.B[0] - e.A[0]) / Le, (e.B[1] - e.A[1]) / Le] : [0, 0];
      const ext = w / 2 + TIRA_MAXIMA * w + eps;
      const enFranja = (q: Vec2) => {
        const [dx, dy] = [q[0] - e.A[0], q[1] - e.A[1]];
        const sg = dx * ue[0] + dy * ue[1];
        return Le > 0 && Math.abs(dx * ue[1] - dy * ue[0]) <= ext && sg >= -ext && sg <= Le + ext;
      };
      if (enFranja(t.A) && enFranja([t.A[0] + t.L * t.u[0], t.A[1] + t.L * t.u[1]])) {
        cub.push([0, t.L]);
        continue;
      }
    }
    const [a, b] = [pr(e.A), pr(e.B)];
    const tira = w > 0 && a.n > 0 && b.n > 0 ? TIRA_MAXIMA * w : 0;
    const tol = Math.max(eps, w / 2 + tira + eps);
    if (a.d > tol || b.d > tol) continue;
    let [s0, s1] = [Math.max(0, Math.min(a.s, b.s)), Math.min(t.L, Math.max(a.s, b.s))];
    if (dentro && w > 0 && s1 > s0) {
      const ext = w / 2 + TIRA_MAXIMA * w + eps;
      if (s0 <= ext) s0 = 0;
      if (t.L - s1 <= ext) s1 = t.L;
    }
    if (s1 > s0) cub.push([s0, s1]);
  }
  cub.sort((p, q) => p[0] - q[0]);
  const r: [number, number][] = [];
  let s = 0;
  for (const [s0, s1] of cub) {
    if (s0 - s > eps) r.push([s, s0]);
    s = Math.max(s, s1);
  }
  if (t.L - s > eps) r.push([s, t.L]);
  return r;
}

/**
 * Los tramos del borde (contorno y huecos) de cada losa y cada paño que no van sobre el eje de una
 * viga de su planta, de un muro que llega a ella o sale de ella, de un apoyo lineal de su planta ni
 * del borde de otra losa o paño de la planta (a ≤ eps de su recta); en una rampa, también los de la
 * planta a la que baja su plano (LI8: su lado bajo se cose a ella). Todo borde de forjado lleva su
 * zuncho (decisión del usuario, 2026-10-15): un borde libre se calcula, pero suele ser un zuncho
 * que falta en el modelo.
 */
export function bordesSinViga(f: ModeloFisico, P: Plantas, eps: number): { pieza: string; planta: string; tramos: [Vec2, Vec2][] }[] {
  const r: { pieza: string; planta: string; tramos: [Vec2, Vec2][] }[] = [];
  for (const x of [...(f.losas ?? []), ...(f.panos ?? [])]) {
    if (!P.indice.has(x.planta)) continue;
    // Fase LC: una losa de cimentación no lleva zunchos (apoya en el terreno)
    if ("cimentacion" in x && x.cimentacion) continue;
    const ejes = ejesQueAtan(f, P, x);
    const libres: [Vec2, Vec2][] = [];
    for (const [ia, an] of anillosForjado(x).entries()) {
      // Hacia el forjado: a la izquierda en un contorno antihorario; en un hueco, hacia fuera de él
      const sentido = Math.sign(areaConSigno(an)) * (ia === 0 ? 1 : -1);
      for (const t of tramos([...an, an[0]!]))
        for (const [s0, s1] of libresTramo(t, ejes, eps, [-t.u[1] * sentido, t.u[0] * sentido])) libres.push([[t.A[0] + s0 * t.u[0], t.A[1] + s0 * t.u[1]], [t.A[0] + s1 * t.u[0], t.A[1] + s1 * t.u[1]]]);
    }
    if (libres.length) r.push({ pieza: x.id, planta: x.planta, tramos: libres });
  }
  return r;
}

function bordes(f: ModeloFisico, P: Plantas, eps: number): Registro[] {
  const reg = new Registro("sensatez/borde-sin-viga", "Bordes de forjado con su zuncho", "un tramo del borde de una losa o un paño, de más de ε_snap, sin una viga, un muro, un apoyo lineal u otro forjado debajo");
  if ((f.losas ?? []).length + (f.panos ?? []).length === 0) return [reg];
  reg.aplica();
  const pt = (q: Vec2) => `(${num(q[0])}, ${num(q[1])})`;
  for (const b of bordesSinViga(f, P, eps)) {
    const L = b.tramos.reduce((t, [A, B]) => t + Math.hypot(B[0] - A[0], B[1] - A[1]), 0);
    reg.peor(L, `${b.pieza}: ${num(L)} m de borde sin viga`);
    const lista = b.tramos.slice(0, 6).map(([A, B]) => `${pt(A)}–${pt(B)}`).join(", ");
    reg.aviso(
      `${b.pieza} (${b.planta}): ${num(L)} m de borde sin viga, muro ni apoyo lineal debajo, en ${b.tramos.length} tramo${b.tramos.length > 1 ? "s" : ""}: ${lista}${b.tramos.length > 6 ? "…" : ""}. Todo borde de forjado lleva su zuncho: si lo tiene en obra, póngalo como viga (el borde de la losa, a su eje); si el borde es libre de verdad, este aviso se puede dejar.`,
      [b.pieza],
      { tramos: b.tramos },
    );
  }
  return [reg];
}

/**
 * MD3: una viga dibujada como barra: horizontal en el plano de una planta, de pilar a pilar, de hormigón o
 * con cargas verticales, o la que va por debajo de un forjado de su planta. Como barra no lleva el forjado, ni su armado, ni sus vanos entre apoyos. Las sólo a
 * tracción y las diagonales sin carga (un arriostramiento horizontal) no se miran: bajo un forjado, sólo las
 * que van según alguno de sus lados.
 */
function barrasComoVigas(f: ModeloFisico): Registro[] {
  const reg = new Registro("sensatez/barra-como-viga", "Barras que son vigas", "una barra horizontal en el plano de una planta, de pilar a pilar (de hormigón o con cargas verticales) o bajo un forjado");
  if (!f.barras?.length) return [];
  reg.aplica();
  const orden = new Map(f.plantas.map((p, i) => [p.id, i]));
  const enPilar = (e: { planta: string; x: number; y: number }) =>
    (f.pilares ?? []).some((p) => Math.abs(p.x - e.x) <= 0.05 && Math.abs(p.y - e.y) <= 0.05 && orden.get(p.hasta)! <= orden.get(e.planta)! && orden.get(p.desde)! >= orden.get(e.planta)!);
  /** A menos de 10° del lado pq o de su perpendicular. */
  const paralelas = (p: readonly number[], q: readonly number[], b: { inicio: { x: number; y: number }; fin: { x: number; y: number } }) => {
    const [u, v] = [[q[0]! - p[0]!, q[1]! - p[1]!], [b.fin.x - b.inicio.x, b.fin.y - b.inicio.y]] as const;
    const l = Math.hypot(...u) * Math.hypot(...v);
    return l > 0 && Math.min(Math.abs(u[0]! * v[1]! - u[1]! * v[0]!), Math.abs(u[0]! * v[0]! + u[1]! * v[1]!)) <= Math.sin(Math.PI / 18) * l;
  };
  const hormigon = new Set((f.secciones ?? []).filter((s) => f.materiales.find((m) => m.id === s.material)?.tipo === "hormigon").map((s) => s.id));
  for (const b of f.barras) {
    if (b.soloTraccion || b.inicio.planta !== b.fin.planta || b.inicio.dz || b.fin.dz) continue;
    const forjado = [...(f.losas ?? []), ...(f.panos ?? [])].find((l) => l.planta === b.inicio.planta && [0.25, 0.5, 0.75].every((t) => puntoEnRegion([b.inicio.x + t * (b.fin.x - b.inicio.x), b.inicio.y + t * (b.fin.y - b.inicio.y)], { contorno: l.contorno, huecos: l.huecos ?? [] })));
    if (forjado && forjado.contorno.some((p, i) => paralelas(p, forjado.contorno[(i + 1) % forjado.contorno.length]!, b))) {
      reg.aviso(`La barra ${b.id} pasa por debajo de ${forjado.id} en ${b.inicio.planta}, pero el forjado no apoya en ella: una barra sólo se une por sus extremos. Si lo sostiene, póngala como viga.`, [b.id, forjado.id]);
      continue;
    }
    if (!enPilar(b.inicio) || !enPilar(b.fin)) continue;
    const cargada = (f.cargas ?? []).some((c) => c.tipo === "barra" && c.barra === b.id && (c.q[2] !== 0 || (c.qb?.[2] ?? 0) !== 0));
    if (!cargada && !hormigon.has(b.seccion)) continue;
    reg.aviso(`La barra ${b.id} va horizontal de pilar a pilar en ${b.inicio.planta}: si es una viga, póngala como viga. Como barra no recibe el forjado ni las cargas de superficie que caigan en ella, y no se arma.`, [b.id]);
  }
  return [reg];
}

/** Lo que separa del plano de un faldón a sus piezas: una correa por encima del par, una diagonal por debajo (m). */
const GRUESO_FALDON = 0.3;

/**
 * MD3-d (`docs/fem3d/madera.md` §8.6): los pares se comprueban sujetos de lado por las correas y la hilera, y
 * eso sólo es verdad si el faldón está arriostrado. Avisa del faldón (pares en un mismo plano inclinado, con
 * barras que les llegan de lado) sin ninguna diagonal en su plano, sin un forjado inclinado encima y sin que sus
 * correas acaben en un muro. Con todo articulado suele ser ya un mecanismo; con uniones rígidas, no se notaba.
 * La diagonal de una cercha no es un par: va de cordón a cordón, y las correas le llegan sólo en sus nudos.
 */
function faldonesSinArriostrar(f: ModeloFisico): Registro[] {
  const inc = inclinacionFisico(f);
  const ejes = (f.barras ?? []).flatMap((b) => ((AB) => (AB && Math.hypot(AB[1][0] - AB[0][0], AB[1][1] - AB[0][1], AB[1][2] - AB[0][2]) > 0 ? [{ b, e: ejeBarraC(AB[0], AB[1]) }] : []))(puntosBarraInclinada(f.plantas, b, inc)));
  const punto = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  /** Un par: entre 5° y 75° con la horizontal. */
  const inclinada = (u: readonly number[]) => Math.abs(u[2]!) > 0.087 && Math.abs(u[2]!) < 0.966;
  const eps = 0.05;
  interface Faldon {
    n: Vec3;
    d: number;
    pares: Set<string>;
    correas: Set<string>;
  }
  const faldones: Faldon[] = [];
  /** Un cordón: horizontal, en el plano vertical de la diagonal y pasando por su punta. */
  const cordonEn = (p: (typeof ejes)[number], P: Vec3, h: readonly number[]) =>
    ejes.some((c) => {
      if (c === p || Math.abs(c.e.u[2]) > 0.087 || Math.abs(punto(c.e.u, h)) > 0.087) return false;
      const t = Math.max(0, Math.min(c.e.L, punto(c.e.u, P) - punto(c.e.u, c.e.A)));
      return Math.hypot(...[0, 1, 2].map((i) => c.e.A[i]! + t * c.e.u[i]! - P[i]!)) <= eps;
    });
  /** Un pilar en su punta: lo sujeta él, como a la diagonal de una fachada o al par de un agua en su apoyo. */
  const cotasP = new Map(cotasPlantas(f.plantas).map((z, k) => [f.plantas[k]!.id, z]));
  const pilarEn = (P: Vec3) =>
    (f.pilares ?? []).some((q) => {
      const [z0, z1] = [cotasP.get(q.desde), cotasP.get(q.hasta)];
      return z0 != null && z1 != null && Math.hypot(q.x - P[0], q.y - P[1]) <= 0.15 && P[2] >= z0 - eps && P[2] <= z1 + eps;
    });
  for (const p of ejes) {
    // Una diagonal o un par sólo a tracción no necesita que nadie lo sujete
    if (p.b.soloTraccion || !inclinada(p.e.u)) continue;
    const l = Math.hypot(p.e.u[0], p.e.u[1]);
    /** La horizontal perpendicular al par: por donde lo sujeta una correa. */
    const h = [-p.e.u[1] / l, p.e.u[0] / l, 0];
    const correas = ejes.filter((c) => {
      if (c === p || c.b.soloTraccion || Math.abs(punto(c.e.u, h)) < Math.cos(Math.PI / 12)) return false;
      const x = cruceEjes(p.e, c.e);
      return !!x && x.d <= eps && x.sp >= -eps && x.sp <= p.e.L + eps && x.sq >= -eps && x.sq <= c.e.L + eps && (c.b.descansa || p.b.descansa || Math.min(x.sp, p.e.L - x.sp, x.sq, c.e.L - x.sq) <= eps);
    });
    if (!correas.length) continue;
    const enPuntas = correas.every((c) => ((s) => Math.min(s, p.e.L - s) <= eps)(cruceEjes(p.e, c.e)!.sp));
    if (enPuntas && [p.e.A, p.e.B].every((P) => cordonEn(p, P, h) || pilarEn(P))) continue;
    const n: Vec3 = [p.e.u[1] * h[2]! - p.e.u[2] * h[1]!, p.e.u[2] * h[0]! - p.e.u[0] * h[2]!, p.e.u[0] * h[1]! - p.e.u[1] * h[0]!];
    const d = punto(n, p.e.A);
    let x = faldones.find((y) => Math.abs(punto(y.n, n)) > Math.cos(Math.PI / 36) && Math.abs(punto(y.n, p.e.A) - y.d) <= GRUESO_FALDON && Math.abs(punto(y.n, p.e.B) - y.d) <= GRUESO_FALDON);
    if (!x) faldones.push((x = { n, d, pares: new Set(), correas: new Set() }));
    x.pares.add(p.b.id);
    for (const c of correas) x.correas.add(c.b.id);
  }
  const reg = new Registro("sensatez/faldon-sin-arriostrar", "Faldones de barras, arriostrados", "unos pares con correas o hilera, sin ninguna diagonal en su plano, ni un forjado inclinado encima, ni las correas hasta un muro");
  if (!faldones.length) return [];
  reg.aplica();
  const ejeDe = new Map(ejes.map((x) => [x.b.id, x.e]));
  for (const x of faldones) {
    const enPlano = (e: { A: Vec3; B: Vec3 }) => Math.abs(punto(x.n, e.A) - x.d) <= GRUESO_FALDON && Math.abs(punto(x.n, e.B) - x.d) <= GRUESO_FALDON;
    const pares = [...x.pares].map((id) => ejeDe.get(id)!);
    // Oblicua a los pares: a más de 10° de ellos y de las correas, y tocando alguno
    const diagonal = ejes.some(({ b, e }) => {
      const c = Math.abs(punto(e.u, pares[0]!.u));
      return !x.correas.has(b.id) && enPlano(e) && c < Math.cos(Math.PI / 18) && c > Math.sin(Math.PI / 18);
    });
    const muro = [...x.correas].some((id) => ((e) => [e.A, e.B].some((P) => (f.muros ?? []).some((m) => distanciaAPolilinea([P[0], P[1]], m.puntos) <= m.espesor / 2 + eps)))(ejeDe.get(id)!));
    const forjado = [...(f.losas ?? []), ...(f.panos ?? [])].some((y) => y.plano && pares.some((e) => puntoEnRegion([(e.A[0] + e.B[0]) / 2, (e.A[1] + e.B[1]) / 2], { contorno: y.contorno, huecos: y.huecos ?? [] })));
    if (diagonal || muro || forjado) continue;
    const lista = (s: ReadonlySet<string>) => ((ids) => `${ids.slice(0, 6).join(", ")}${ids.length > 6 ? ` y ${ids.length - 6} más` : ""}`)([...s].sort());
    reg.aviso(
      `El faldón de ${lista(x.pares)} no tiene ninguna diagonal en su plano. Esos pares se comprueban a pandeo contando con que ${lista(x.correas)} los sujetan de lado, y eso sólo vale si el faldón está arriostrado. Ponga las diagonales o, si lo arriostra un tablero, compruébelo aparte; si no lo arriostra nada, escriba en los pares el β que les corresponda.`,
      [...x.pares].sort(),
    );
  }
  return [reg];
}

/**
 * VC2 (`docs/fem3d/viento-cubiertas.md` §8): con el viento del programa, una cubierta de barras sin faldones no lo
 * recibe, y sus barras saldrían comprobadas sin él.
 */
function cubiertaSinViento(f: ModeloFisico): Registro[] {
  if (!f.acciones?.viento || !f.barras?.length) return [];
  const sin = proponerFaldones(f);
  if (!sin.length && !f.faldones?.length) return [];
  const reg = new Registro("sensatez/cubierta-sin-viento", "Cubiertas de barras, con el viento", "con el viento del programa, un faldón de barras que no está en el modelo");
  reg.aplica();
  const plantas = [...new Set(sin.map((x) => x.faldon.planta))];
  for (const p of plantas) {
    const n = sin.filter((x) => x.faldon.planta === p).length;
    reg.aviso(`La cubierta de barras de ${p} tiene ${n === 1 ? "una vertiente" : `${n} vertientes`} sin su faldón: el viento del programa no le llega y sus barras se comprueban sin él. Créelo${n === 1 ? "" : "s"} en Modelo, con «Cubierta ligera».`, [p]);
  }
  return [reg];
}

// ─── Objetos lejos del resto ────────────────────────────────────────────────────────────────────

/**
 * M-26 (`auditoria-ui.md`): un objeto muy lejos del resto (un pilar tecleado a 1 km en vez de a 10 m)
 * entraba sin aviso. En planta, con la caja de cada objeto (no los ejes de replanteo ni las cargas, que
 * son de su pieza): avisa del que queda a más de `lejos` veces la extensión del resto (como poco
 * `lejosExtension`). El resto, sin recorrer todo por cada objeto: en cada lado de la caja de todos, el
 * objeto que lo da y el segundo. Dos objetos lejos juntos no se avisan uno al otro (son un grupo).
 */
function lejanos(f: ModeloFisico): Registro[] {
  const U = UMBRALES;
  const reg = new Registro("sensatez/lejos", "Objetos lejos del resto", `a más de ${num(U.lejos)} veces la extensión del resto en planta (como poco, ${num(U.lejos * U.lejosExtension)} m)`);
  type Caja = { id: string; c: [number, number, number, number] };
  const cajas: Caja[] = [];
  const de = (id: string, ps: readonly (readonly [number, number])[]) => {
    if (!ps.length) return;
    const c: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, y] of ps) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      c[0] = Math.min(c[0], x);
      c[1] = Math.min(c[1], y);
      c[2] = Math.max(c[2], x);
      c[3] = Math.max(c[3], y);
    }
    cajas.push({ id, c });
  };
  for (const p of f.pilares ?? []) de(p.id, [[p.x, p.y]]);
  for (const v of f.vigas ?? []) de(v.id, v.puntos);
  for (const w of f.muros ?? []) de(w.id, w.puntos);
  for (const l of [...(f.losas ?? []), ...(f.panos ?? [])]) de(l.id, l.contorno);
  for (const a of f.apoyos ?? []) de(a.id, [[a.x, a.y]]);
  for (const a of f.apoyosLineales ?? []) de(a.id, a.puntos);
  for (const b of f.barras ?? []) de(b.id, [[b.inicio.x, b.inicio.y], [b.fin.x, b.fin.y]]);
  if (cajas.length < 3) return [reg];
  reg.aplica();
  // Por lado (x0, y0 hacia abajo; x1, y1 hacia arriba): el objeto que lo da y el segundo
  const extremos = ([0, 1, 2, 3] as const).map((k) => {
    const signo = k < 2 ? 1 : -1;
    const orden = [...cajas].sort((a, b) => signo * (a.c[k] - b.c[k]));
    return [orden[0]!, orden[1]!] as const;
  });
  for (const o of cajas) {
    const r = extremos.map(([a, b], k) => (a === o ? b : a).c[k]!) as [number, number, number, number];
    const L = Math.max(U.lejosExtension, r[2] - r[0], r[3] - r[1]);
    const dx = Math.max(0, r[0] - o.c[2], o.c[0] - r[2]);
    const dy = Math.max(0, r[1] - o.c[3], o.c[1] - r[3]);
    const d = Math.hypot(dx, dy);
    reg.peor(d / L, `${o.id}: a ${num(d)} m del resto (que mide ${num(L)} m)`);
    if (d > U.lejos * L) reg.aviso(`${o.id} está a ${num(d)} m del resto del modelo, que mide ${num(L)} m en planta: ¿se tecleó mal una coordenada (en cm, o un cero de más)?`, [o.id], { distancia: d, extension: L });
  }
  return [reg];
}

// ─── Casi alineados ─────────────────────────────────────────────────────────────────────────────

/**
 * MA5 (`docs/fem3d/modelado.md` §7): pilares y vértices casi alineados según los ejes (a menos de
 * `casiAlineados` sin coincidir) y tramos casi rectos, con lo que les falta. Un dibujo calcado de un
 * DXF los trae, y la malla los resuelve con láminas de décimas de milímetro. La regla y la propuesta
 * de dónde llevarlos son las de «Alinear» (`editor/alinear.ts`).
 */
function alineados(f: ModeloFisico): Registro[] {
  const tol = UMBRALES.casiAlineados;
  const reg = new Registro("sensatez/casi-alineados", "Pilares y vértices alineados", `a menos de ${distancia(tol)} sin coincidir según la dirección de los ejes (pilares, vértices y tramos casi rectos), sin contar lo que comparte una cara`);
  if (!(f.pilares ?? []).length && !(f.vigas ?? []).length && !(f.losas ?? []).length && !(f.muros ?? []).length && !(f.panos ?? []).length) return [reg];
  reg.aplica();
  let grupos;
  try {
    grupos = gruposCasiAlineados(f, tol);
  } catch {
    // Un modelo con datos rotos (lo dice el compilador): sin esta comprobación
    return [reg];
  }
  const theta = grupos.length ? direccionEjes(f) : 0;
  for (const g of grupos) {
    reg.peor(g.falta, `${g.nombre} = ${num(g.valor, 5)}: les falta ${distancia(g.falta)}`);
    const ids = [...new Set(g.valores.flatMap((v) => v.objetos))].sort();
    reg.aviso(textoGrupo(g, theta), ids, { eje: g.nombre, valor: g.valor, falta: g.falta, valores: g.valores, ...(g.tramos.length ? { tramos: g.tramos } : {}), plantas: g.plantas });
  }
  return [reg];
}

// ─── Uniones de la madera ───────────────────────────────────────────────────────────────────────

/**
 * MD-i (`docs/fem3d/madera.md`): los extremos de las vigas y las barras de madera, y las bases de sus
 * pilares, sin articular. Un herraje corriente no da un nudo rígido: con él, los momentos del cálculo no
 * se dan. Sólo si hay piezas de madera (si no, no sale en el informe).
 */
function unionesMadera(f: ModeloFisico): Registro[] {
  if (!f.materiales.some((m) => m.tipo === "madera")) return [];
  const reg = new Registro("sensatez/madera-empotrada", "Uniones de las piezas de madera", "un extremo de viga o de barra de madera, o la base de un pilar de madera, unido rígidamente");
  const rigido = (l: readonly boolean[] | undefined) => !l?.[4] && !l?.[5];
  const lista = (ids: string[]) => `${ids.slice(0, 8).join(", ")}${ids.length > 8 ? ` y ${ids.length - 8} más` : ""}`;
  // MD3: a un extremo a media altura al que sólo llegan barras articuladas (la hilera en su última pareja de
  // pares) o nada (el vuelo de una correa) no se le da momento, aunque no lleve la articulación escrita
  const ejes = (f.barras ?? []).flatMap((b) => ((p) => (p ? [{ b, p }] : []))(puntosBarra(f.plantas, b)));
  const soloArticuladas = (id: string, e: "inicio" | "fin"): boolean => {
    const yo = ejes.find((x) => x.b.id === id);
    if (!yo || !yo.b[e].dz) return false;
    const P = yo.p[e === "inicio" ? 0 : 1];
    const lejos = (Q: readonly number[]) => Math.hypot(P[0] - Q[0]!, P[1] - Q[1]!, P[2] - Q[2]!) > 0.05;
    if ((f.pilares ?? []).some((p) => Math.hypot(p.x - P[0], p.y - P[1]) <= 0.05)) return false;
    return ejes.every(({ b, p: [A, B] }) => {
      if (b.id === id) return true;
      if (!lejos(A)) return !rigido(b.liberaciones?.inicio);
      if (!lejos(B)) return !rigido(b.liberaciones?.fin);
      const d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
      const t = ((P[0] - A[0]) * d[0]! + (P[1] - A[1]) * d[1]! + (P[2] - A[2]) * d[2]!) / (d[0]! ** 2 + d[1]! ** 2 + d[2]! ** 2 || 1);
      return t <= 0 || t >= 1 || lejos([A[0] + t * d[0]!, A[1] + t * d[1]!, A[2] + t * d[2]!]);
    });
  };
  for (const [tipo, xs] of [["viga", f.vigas ?? []], ["barra", f.barras ?? []]] as const) {
    const malas: string[] = [];
    for (const x of xs) {
      if (!seccionDeMadera(f, x.seccion)) continue;
      reg.aplica();
      if ((["inicio", "fin"] as const).some((e) => rigido(x.liberaciones?.[e]) && !(tipo === "barra" && soloArticuladas(x.id, e)))) malas.push(x.id);
    }
    if (malas.length) reg.aviso(`${malas.length === 1 ? `La ${tipo} de madera ${malas[0]} tiene` : `${malas.length} ${tipo}s de madera (${lista(malas)}) tienen`} algún extremo empotrado en lo que llega a él. Un herraje corriente es una articulación: déjelo articulado o proyecte una unión rígida, y compruébela aparte.`, malas);
  }
  const bases: string[] = [];
  for (const p of f.pilares ?? []) {
    // La sección del tramo de abajo: el que llega a la planta de encima de su arranque
    const k = f.plantas.findIndex((x) => x.id === p.desde);
    if (!seccionDeMadera(f, p.tramos?.find((x) => x.planta === f.plantas[k - 1]?.id)?.seccion ?? p.seccion)) continue;
    reg.aplica();
    if (p.base === undefined || p.base === "empotrado") bases.push(p.id);
  }
  if (bases.length) reg.aviso(`${bases.length === 1 ? `El pilar de madera ${bases[0]} arranca empotrado` : `${bases.length} pilares de madera (${lista(bases)}) arrancan empotrados`}. Un pie de pilar corriente es una articulación: ponga su base articulada, o proyecte un pie rígido y compruébelo aparte.`, bases);
  return [reg];
}

// ─── Entrada ────────────────────────────────────────────────────────────────────────────────────

/**
 * Las comprobaciones que sólo necesitan el modelo físico (datos, cargas y pilares): no compilan, así
 * que `fem validar` las da aunque el modelo no compile (un espesor en cm suele acabar en un error
 * del compilador que no dice la causa). Un modelo con referencias rotas no las rompe: lo que no
 * encuentran, lo saltan (el error es del compilador).
 */
export function sensatezPrevia(f: ModeloFisico, opciones?: OpcionesCompilacion): Comprobacion[] {
  // ZT: los datos, los del modelo escrito (sin las zapatas y las vigas que añade la cimentación en el cálculo)
  const e = modeloEscrito(f);
  const P = new Plantas(e);
  const eps = opciones?.epsSnap ?? 0.05;
  return [...datos(e), ...lejanos(e), ...alineados(e), ...cargas(e), ...pilares(e, P, eps), ...bordes(e, P, eps), ...barrasComoVigas(e), ...faldonesSinArriostrar(e), ...cubiertaSinViento(e), ...unionesMadera(e)].map((r) => r.c);
}

export interface SensatezModelo {
  comprobaciones: Comprobacion[];
  pesoPropio: DesglosePesoPropio | null;
}

/**
 * Las comprobaciones que no necesitan el cálculo: datos, cargas, plantas, pilares y peso propio.
 * `res` es el resumen del modelo compilado (A1). `pesoCalculado`, lo calculado del peso propio si ya
 * se tiene o `"pendiente"` (si no se da, se compila: ~2 s en el edificio objetivo).
 */
export function sensatezModelo(f: ModeloFisico, opciones: OpcionesCompilacion | undefined, res: Resumen, pesoCalculado?: PesoCalculado): SensatezModelo {
  const P = new Plantas(f);
  const pp = pesoPropio(f, P, opciones, pesoCalculado);
  const eps = opciones?.epsSnap ?? 0.05;
  // ZT: los datos y la carga por m² de planta, en el modelo escrito (una zapata del cálculo no es un
  // forjado); el peso propio, en el que se calcula (el que compila)
  const e = modeloEscrito(f);
  const Pe = e === f ? P : new Plantas(e);
  const regs = [...datos(e), ...lejanos(e), ...alineados(e), ...cargas(e), ...cargasPorM2(e, Pe, res), ...pilares(e, Pe, eps), ...bordes(e, Pe, eps), ...barrasComoVigas(e), ...faldonesSinArriostrar(e), ...cubiertaSinViento(e), ...unionesMadera(e), pp.registro];
  // El mismo orden que en el informe: datos, objetos lejos, casi alineados, cargas, cargas por planta, pilares, bordes y peso propio
  return { comprobaciones: regs.map((r) => r.c), pesoPropio: pp.desglose };
}

