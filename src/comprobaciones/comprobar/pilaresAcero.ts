/**
 * Fase AE (`docs/fem3d/acero.md`): comprobar un tramo de pilar de acero (y, con la misma función, una
 * barra de acero entre dos nudos).
 *
 * El juez es el módulo de pilares de acero de Concreta (`calcSteelColumn`, copiado sin tocar en
 * `../concreta/`: CE Anejo 22, clasificación, resistencia de la sección, pandeo por flexión en los
 * dos planos, vuelco y flexocompresión por el método 2). Aquí se le llama demanda a demanda, en la
 * base, el centro y la cabeza del tramo (y, con cargas a lo largo, en sus estaciones interiores: F22), y
 * de cada fila suya se guarda la peor.
 *
 * Lo que el módulo no hace va aquí, con sus fórmulas (CE Anejo 22):
 *  - la tracción (§6.2.3) y la flexotracción, con la suma lineal de §6.2.1(7); la flexión de esa
 *    demanda (el vuelco y la esviada) la comprueba el módulo sin axil, que es del lado seguro;
 *  - el cortante en los dos planos (§6.2.6) y la tensión tangencial de la torsión uniforme (§6.2.7).
 *
 * Y lo que nadie comprueba no sale como «cumple»: queda pendiente (el cortante de más de la mitad del
 * plástico con flexión, las secciones de clase 4, lo que no es un perfil del catálogo en S275 o
 * S355, y β = 1 sin el segundo orden global).
 *
 * **Las longitudes de pandeo (AE-a):** Lk = β·L, con L la del tramo de cota a cota (la longitud del
 * sistema) y β = 1 por defecto en los dos planos: los esfuerzos llevan ya el segundo orden global y
 * la imperfección (SO, IG), y la pieza se comprueba con su longitud (CE A22 §5.2.2(7)b). Con
 * `betaY` o `betaZ` escritos, manda lo escrito. El módulo toma el momento uniforme (Cm = 1) y el
 * vuelco con C1 = 1 entre plantas: del lado seguro.
 *
 * Unidades de las demandas: kN y kN·m; N > 0 tracciona.
 */
import { abolladuraPorCortante } from "../concreta/lib/calculations/steelBeams.ts";
import { calcSteelColumn, type SteelColumnResult } from "../concreta/lib/calculations/steelColumns.ts";
import { makeCheck, makeCheckQty, type CheckRow } from "../concreta/lib/calculations/types.ts";
import { dec } from "../concreta/lib/units/format.ts";
import type { SteelColumnInputs } from "../concreta/data/defaults.ts";
import { areaCortanteY, GAMMA_M0, limiteElastico, perfilAcero, tensionTorsion, type DatosAcero, type PerfilAcero } from "../acero/perfil.ts";
import type { Demanda, DemandasTramo } from "../demandas/pilares.ts";
import { apuntar } from "../origenFila.ts";
import { fundirTrozos, type ComprobacionTramo, type Extremo, type FilaPilar, type Pendiente } from "./pilares.ts";

/** Por debajo de esto (kN, kN·m), un esfuerzo es cero. */
const MINIMO = 1e-6;
/** Cortante, en fracción del plástico, desde el que reduce la resistencia a flexión (CE A22 §6.2.8(2)). */
export const CORTANTE_ALTO = 0.5;
/** Flexión, en fracción de la de la sección, desde la que el cortante alto queda pendiente. */
const FLEXION_RELEVANTE = 0.1;

/** La entrada del módulo de pilares para una sección, sus longitudes y unos esfuerzos (compresión ≥ 0). */
export function entradaColumna(p: PerfilAcero, Ly: number, Lz: number, betaY: number, betaZ: number, Ned: number, My: number, Mz: number): SteelColumnInputs {
  const d = p.descriptor;
  return {
    title: "",
    sectionType: d.kind === "I" ? d.tipo : d.kind === "RHS" ? (d.square ? "SHS" : "RHS") : d.kind,
    size: d.kind === "I" || d.kind === "2UPN" ? d.size : 0,
    steel: p.grado,
    chs_D: d.kind === "CHS" ? d.D : 0,
    chs_t: d.kind === "CHS" ? d.t : 0,
    chs_process: d.kind === "CHS" ? d.process : "cold-formed",
    rhs_h: d.kind === "RHS" ? d.h : 0,
    rhs_b: d.kind === "RHS" ? d.b : 0,
    rhs_t: d.kind === "RHS" ? d.t : 0,
    rhs_process: d.kind === "RHS" ? d.process : "cold-formed",
    Ly: 1000 * Ly,
    Lz: 1000 * Lz,
    bcType: "custom",
    beta_y: betaY,
    beta_z: betaZ,
    Ned,
    My_Ed: My,
    Mz_Ed: Mz,
  };
}

/** JU5: con qué se comprueba una sección como pilar: el perfil, sus longitudes (m), sus β y la demanda. */
export interface OrigenColumna {
  que: "columna";
  p: PerfilAcero;
  Ly: number;
  Lz: number;
  betaY: number;
  betaZ: number;
  d: Demanda;
}

export interface OpcionesPiezaAcero {
  /** La pieza sólo trabaja a tracción (un tirante): la esbeltez no es una comprobación suya. */
  soloTraccion?: boolean;
  /** Sólo estas filas (las demás las comprueba otro: las de la flexión de una viga). */
  solo?: (id: string) => boolean;
}

/** Lo que junta las filas de una pieza: de cada una, la de mayor aprovechamiento. */
export class FilasAcero {
  readonly filas = new Map<string, FilaPilar>();
  readonly pendientes = new Map<string, Pendiente>();
  llamadas = 0;

  poner(fila: CheckRow, d: Demanda, extremo: Extremo, origen?: unknown): void {
    const informativa = fila.status === "neutral";
    const u = informativa ? 0 : fila.utilization;
    const previa = this.filas.get(fila.id);
    // De las informativas (la clase), la de la clase más alta
    if (previa && (informativa ? (fila.tag ?? "") <= (previa.fila.tag ?? "") : !(u > previa.aprovechamiento))) return;
    if (origen) apuntar(fila, origen);
    this.filas.set(fila.id, {
      id: fila.id,
      descripcion: fila.description,
      articulo: fila.article,
      aprovechamiento: u,
      estado: fila.status,
      ...(informativa ? { informativa: true as const } : {}),
      comb: d.comb,
      extremo,
      ...(d.s !== undefined ? { s: d.s } : {}),
      ...(d.pesimos ? { pesimos: true as const } : {}),
      fila,
    });
  }

  pendiente(motivo: string, d?: Demanda, extremo?: Extremo): void {
    const p = this.pendientes.get(motivo);
    if (p) p.demandas += d ? 1 : 0;
    else this.pendientes.set(motivo, { motivo, demandas: d ? 1 : 0, ...(d ? { comb: d.comb } : {}), ...(extremo ? { extremo } : {}) });
  }
}

/** kN, la abolladura por cortante de las almas en los dos planos (CE Anejo 25 §5.2); null donde no son esbeltas. En el del ancho, las otras dos caras de un tubo rectangular. */
export function abolladuraAlmas(s: PerfilAcero["seccion"], fy: number): [number | null, number | null] {
  return [abolladuraPorCortante(s, fy), s.kind === "RHS" ? abolladuraPorCortante({ ...s, kind: "RHS", h: s.b, b: s.h, tf: s.tw, tw: s.tf } as PerfilAcero["seccion"], fy) : null];
}

/**
 * Las comprobaciones de una sección de una pieza de acero con una demanda: las filas del módulo y las
 * de la tracción, el cortante y la torsión.
 */
export function comprobarDemandaAcero(r: FilasAcero, p: PerfilAcero, Ly: number, Lz: number, betaY: number, betaZ: number, d: Demanda, extremo: Extremo, op: OpcionesPiezaAcero = {}): void {
  const origen: OrigenColumna = { que: "columna", p, Ly, Lz, betaY, betaZ, d };
  const poner = (f: CheckRow) => {
    if (!op.solo || op.solo(f.id)) r.poner(f, d, extremo, origen);
  };
  const [N, Vy, Vz, T, My, Mz] = d.esfuerzos as [number, number, number, number, number, number];
  const s = p.seccion;
  const fy = limiteElastico(p.grado, s.tf);
  const traccion = N > MINIMO;
  // El módulo: con compresión, entero; con tracción, la flexión sola (el vuelco y la esviada, sin el axil que estabiliza)
  const m: SteelColumnResult = calcSteelColumn(entradaColumna(p, Ly, Lz, betaY, betaZ, traccion ? 0 : Math.max(0, -N), Math.abs(My), Math.abs(Mz)));
  r.llamadas++;
  if (!m.valid) {
    r.pendiente(`el módulo de pilares de acero no comprueba la sección: ${m.error ?? "entrada no válida"}`, d, extremo);
    return;
  }
  for (const f of m.checks) {
    // Un tirante no pandea: su esbeltez no es una comprobación (CTE DB SE-A 6.3.1: la de las piezas traccionadas es otra)
    if (f.id === "scope-note" || (op.soloTraccion && (f.id === "sy" || f.id === "sz" || f.id === "Nby" || f.id === "Nbz"))) continue;
    poner(f);
  }
  if (traccion) {
    const NtRd = (100 * s.A * fy) / GAMMA_M0 / 1000;
    poner(makeCheckQty("traccion", "Tracción  NEd / Nt,Rd", N, NtRd, "force", "CE Anejo 22 §6.2.3"));
    const u = N / NtRd + (m.My_Rd > 0 ? Math.abs(My) / m.My_Rd : 0) + (m.Mz_Rd > 0 ? Math.abs(Mz) / m.Mz_Rd : 0);
    if (Math.abs(My) > MINIMO || Math.abs(Mz) > MINIMO)
      poner(makeCheck("flexotraccion", "Flexotracción  N/Nt,Rd + My/My,Rd + Mz/Mz,Rd", u, 1, dec(u, 3), "1,000", "CE Anejo 22 §6.2.1(7)"));
  }
  // Cortante en los dos planos
  const tau = fy / Math.sqrt(3) / GAMMA_M0;
  const [abollaZ, abollaY] = abolladuraAlmas(s, fy);
  const cortantes: [string, string, number, number, number | null, number][] = [
    ["cortante-z", "Cortante según el canto  Vz,Ed / Vc,Rd", Math.abs(Vz), (s.shearAreaZ() * tau) / 1000, abollaZ, m.My_Rd > 0 ? Math.abs(My) / m.My_Rd : 0],
    ["cortante-y", "Cortante según el ancho  Vy,Ed / Vc,Rd", Math.abs(Vy), (areaCortanteY(s) * tau) / 1000, abollaY, m.Mz_Rd > 0 ? Math.abs(Mz) / m.Mz_Rd : 0],
  ];
  for (const [id, descripcion, V, VcRd, VbRd, flexion] of cortantes) {
    if (!(V > MINIMO) || (op.solo && !op.solo(id))) continue;
    poner(makeCheckQty(id, descripcion, V, VcRd, "force", "CE Anejo 22 §6.2.6"));
    if (VbRd !== null) poner(makeCheckQty(id.replace("cortante", "abolladura"), "Abolladura del alma por cortante  VEd / Vb,Rd (alma esbelta, sin rigidizadores)", V, VbRd, "force", "CE Anejo 25 §5.2"));
    if (V > CORTANTE_ALTO * Math.min(VcRd, VbRd ?? Infinity) && flexion > FLEXION_RELEVANTE)
      r.pendiente("el cortante pasa de la mitad del plástico con flexión: la reducción de la resistencia a flexión (CE Anejo 22 §6.2.8 y §6.2.10) no se comprueba en esta pieza", d, extremo);
  }
  if (Math.abs(T) > MINIMO) {
    const t = Math.abs(T) * tensionTorsion(s);
    poner(makeCheck("torsion", "Torsión uniforme  τt,Ed / (fy/√3/γM0)", t, tau, `${dec(t, 1)} N/mm²`, `${dec(tau, 1)} N/mm²`, "CE Anejo 22 §6.2.7"));
  }
}

/** Cierra las filas de una pieza. */
export function cerrarAcero(r: FilasAcero, base: Pick<ComprobacionTramo, "planta" | "plantaBase" | "seccion">): ComprobacionTramo {
  const filas = [...r.filas.values()];
  const pendientes = [...r.pendientes.values()];
  return {
    ...base,
    filas,
    aprovechamiento: filas.reduce((m, f) => (f.informativa ? m : Math.max(m, f.aprovechamiento)), 0),
    pendientes,
    cumple: !pendientes.length && filas.every((f) => f.estado !== "fail"),
    llamadas: r.llamadas,
  };
}

/** β de una pieza: el escrito o 1; null (con su motivo pendiente) si no vale. */
export function betas(r: FilasAcero, datos: DatosAcero | undefined, betaUno: boolean): [number, number] | null {
  const [by, bz] = [datos?.betaY, datos?.betaZ];
  for (const b of [by, bz])
    if (b !== undefined && !(Number.isFinite(b) && b > 0)) {
      r.pendiente(`el coeficiente de pandeo β escrito (${String(b)}) no es un número mayor que 0`);
      return null;
    }
  if (!betaUno && (by === undefined || bz === undefined)) {
    r.pendiente("β = 1 no vale: el segundo orden global está desactivado y la estructura es traslacional (actívelo o escriba los β de la pieza)");
    return null;
  }
  return [by ?? 1, bz ?? 1];
}

/** Comprueba un tramo de un pilar de acero. */
export function comprobarTramoAcero(t: DemandasTramo, datos: DatosAcero | undefined, betaUno: boolean): ComprobacionTramo {
  // LI8: sujeto a media altura, trozo a trozo
  if (t.trozos) return fundirTrozos(t, t.trozos.map((x) => comprobarTramoAcero(x, datos, betaUno)));
  const r = new FilasAcero();
  const base = { planta: t.planta, plantaBase: t.plantaBase, seccion: t.seccion.id };
  const p = perfilAcero(t.seccion, t.material);
  if ("motivo" in p) {
    r.pendiente(p.motivo);
    return cerrarAcero(r, base);
  }
  // A4-14: lo que no se comprueba, a pendientes (como en los pilares de hormigón)
  const b = betas(r, datos, betaUno);
  if (!b) return cerrarAcero(r, base);
  const secciones: [Extremo, Demanda[]][] = [
    ["base", t.base.demandas],
    ...(t.centro ? [["centro", t.centro.demandas] as [Extremo, Demanda[]]] : []),
    ...(t.interior ? [["centro", t.interior] as [Extremo, Demanda[]]] : []),
    ["cabeza", t.cabeza.demandas],
  ];
  for (const [extremo, demandas] of secciones) for (const d of demandas) comprobarDemandaAcero(r, p, t.longitud, t.longitud, b[0], b[1], d, extremo);
  return cerrarAcero(r, base);
}
