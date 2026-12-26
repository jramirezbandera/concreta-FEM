/**
 * Fase AE (`docs/fem3d/acero.md`): comprobar un vano de una viga de acero.
 *
 * El juez de la sección es el módulo de vigas de acero de Concreta (`calcSteelBeam`, copiado sin tocar
 * en `../concreta/`): la clase, la flexión (CE A22 §6.2.5), el cortante (§6.2.6) y su interacción
 * (§6.2.8), en todos los puntos de cada zona del vano que pueden mandar, de todas las combinaciones
 * (`InteraccionZona.acero`, `../demandas/interaccion.ts`), cada uno con sus concomitantes.
 *
 * El módulo es de una viga de un vano con carga uniforme (su C1, su flecha de prontuario): lo que
 * depende de eso no se le pide, y va aquí con sus mismas piezas:
 *  - **el vuelco (§6.3.2.3, AE-b y AE-c),** ala por ala y tramo por tramo entre arriostramientos, con
 *    el C1 de la ley real de cada combinación (`../acero/c1.ts`), el Mcr del adaptador de la sección
 *    (`computeMcr`) y la curva del propio módulo (`chiVuelco`). En el ala superior sin arriostrar, la
 *    carga se supone aplicada en ella (zg = h/2, con `C2_CARGA`: desestabiliza); en la inferior, no;
 *  - **la flecha (CTE DB SE 4.3.3.1),** de la deformada elástica del modelo: la de la combinación casi
 *    permanente a L/300 y la activa (la característica menos la del peso propio) a L/`flechaActiva`;
 *  - el axil, la flexión lateral y el cortante lateral, donde cuentan, con el módulo de pilares
 *    (`comprobarDemandaAcero`), y la torsión uniforme.
 *
 * Lo que no se comprueba queda pendiente y el vano no cumple.
 */
import { calcSteelBeam, chiVuelco, type SteelBeamResult } from "../concreta/lib/calculations/steelBeams.ts";
import { makeCheck, makeCheckNeutral, makeCheckQty, toStatus, type CheckRow } from "../concreta/lib/calculations/types.ts";
import { dec } from "../concreta/lib/units/format.ts";
import type { SteelBeamInputs } from "../concreta/data/defaults.ts";
import { c1Ala, c1Ley } from "../acero/c1.ts";
import { E_ACERO, GAMMA_M0, GAMMA_M1, G_ACERO, limiteElastico, perfilAcero, tensionTorsion, type DatosAcero, type PerfilAcero } from "../acero/perfil.ts";
import type { VuelcoVano } from "../demandas/vigasAcero.ts";
import type { DemandasVano, DemandasViga, FlechaVano, ZonaViga } from "../demandas/vigas.ts";
import { comprobarDemandaAcero, FilasAcero } from "./pilaresAcero.ts";
import { apuntar } from "../origenFila.ts";
import { losQueMandan } from "../demandas/interaccion.ts";
import { interaccionZona, type ComprobacionVano, type FilaViga, type PendienteViga } from "./vigas.ts";

/** Por debajo de esto (kN, kN·m), un esfuerzo es cero. */
const MINIMO = 1e-6;
/** Fracción de la resistencia de la sección desde la que el axil, la flexión lateral o el cortante lateral de una viga se comprueban. */
export const RELEVANTE = 0.01;
/** C2 de la altura de la carga (carga repartida entre horquillas, el del módulo de vigas): con el ala superior libre, la carga va en ella. */
export const C2_CARGA = 0.454;
/** La flecha total admisible: L/300 (DB SE 4.3.3.1(3), apariencia, combinación casi permanente). */
export const FLECHA_TOTAL_ACERO = 300;

/** La entrada del módulo de vigas para una sección y unos esfuerzos (los de una viga de un vano: sólo se usan sus filas de sección). */
export function entradaViga(p: PerfilAcero, L: number, MEd: number, VEd: number, VEdInteraccion: number): SteelBeamInputs {
  const d = p.descriptor;
  return {
    title: "",
    tipo: d.kind === "I" ? d.tipo : d.kind === "RHS" ? (d.square ? "SHS" : "RHS") : d.kind,
    size: d.kind === "I" || d.kind === "2UPN" ? d.size : 0,
    steel: p.grado,
    chs_D: d.kind === "CHS" ? d.D : 0,
    chs_t: d.kind === "CHS" ? d.t : 0,
    rhs_h: d.kind === "RHS" ? d.h : 0,
    rhs_b: d.kind === "RHS" ? d.b : 0,
    rhs_t: d.kind === "RHS" ? d.t : 0,
    tube_process: d.kind === "CHS" || d.kind === "RHS" ? d.process : "cold-formed",
    beamType: "ss",
    MEd,
    VEd,
    VEd_interaction: VEdInteraccion,
    Lcr: 1000 * L,
    Mser: 0,
    L: 1000 * L,
    deflLimit: FLECHA_TOTAL_ACERO,
    elsCombo: "characteristic",
    useCategory: "custom",
    gk: 0,
    qk: 0,
    bTrib: 0,
  };
}

/** Las filas del módulo de vigas que son de la sección (las demás dependen de su viga de un vano). */
const DE_SECCION = new Set(["classification", "bending", "shear", "shear-buckling", "interaction"]);

export interface VuelcoComprobado {
  /** kN·m: el momento crítico, la resistencia a vuelco y el momento que comprime el ala. */
  Mcr: number;
  MbRd: number;
  MEd: number;
  C1: number;
  lambda: number;
  chi: number;
}

/**
 * El vuelco de un ala en un tramo de largo `L` (m) con el mayor momento que la comprime y C1: Mcr del
 * adaptador, χLT de la curva de los laminados y Mb,Rd = χLT·W·fy/γM1. null si la sección no vuelca.
 */
export function vuelcoTramo(p: PerfilAcero, base: SteelBeamResult, L: number, MEd: number, C1: number, cargaArriba: boolean): VuelcoComprobado | null {
  const s = p.seccion;
  const W = base.detalle!.W_bend;
  const fy = base.detalle!.fy;
  const Mcr = s.computeMcr(1000 * L, C1, E_ACERO, G_ACERO, cargaArriba ? C2_CARGA : 0, cargaArriba ? s.h / 2 : 0);
  if (!Number.isFinite(Mcr) || !(Mcr > 0)) return null;
  const lambda = Math.sqrt((W * fy) / (Mcr * 1e6));
  const chi = chiVuelco(lambda, s.getLTBAlpha());
  return { Mcr, MbRd: (chi * W * fy) / GAMMA_M1 / 1e6, MEd, C1, lambda, chi };
}

/** JU5: de qué sale cada fila de una viga de acero (las de su axil, `OrigenColumna`). */
export type OrigenVigaAcero =
  | { que: "seccion"; p: PerfilAcero; L: number; My: number; Vz: number; e: { comb: string; s: number; esfuerzos?: readonly number[] } | null }
  | { que: "torsion"; p: PerfilAcero; T: number; e: { comb: string; s: number; esfuerzos: readonly number[] } }
  | { que: "vuelco"; p: PerfilAcero; base: SteelBeamResult; c: VuelcoComprobado; L: number; cinco: readonly number[]; ala: "superior" | "inferior"; otraFija: boolean };
/** La flecha de una viga o una barra de acero, elástica (m). */
export interface OrigenFlecha {
  que: "flecha";
  f: FlechaVano;
  valor: number;
  s: number;
  comb: string;
  denominador: number;
  activa: boolean;
}

export interface OpcionesVanoAcero {
  /** El denominador de la flecha activa admisible (`obra.armado.flechaActiva`; por defecto, 400). */
  flechaActiva?: number;
}

/** Comprueba un vano de una viga de acero. `vuelco`: sus tramos entre arriostramientos con sus leyes (`vuelcoVano`). */
export function comprobarVanoAcero(d: DemandasViga, v: DemandasVano, vuelco: VuelcoVano | null, datos?: DatosAcero, op: OpcionesVanoAcero = {}): ComprobacionVano {
  const filas = new Map<string, FilaViga>();
  const pendientes = new Map<string, PendienteViga>();
  let llamadas = 0;
  const pendiente = (motivo: string, zona?: ZonaViga) => {
    if (!pendientes.has(motivo)) pendientes.set(motivo, { motivo, ...(zona ? { zona } : {}) });
  };
  const anotar = (fila: CheckRow, zona?: ZonaViga, e?: { comb: string; s: number; pesimos?: true } | null, id = fila.id, origen?: OrigenVigaAcero) => {
    const informativa = fila.status === "neutral";
    const u = informativa ? 0 : fila.utilization;
    const previa = filas.get(id);
    if (previa && (informativa ? (fila.tag ?? "") <= (previa.fila.tag ?? "") : !(u > previa.aprovechamiento))) return;
    if (origen) apuntar(fila, origen);
    filas.set(id, {
      id,
      ...(zona ? { zona } : {}),
      descripcion: fila.description,
      articulo: fila.article,
      aprovechamiento: u,
      estado: fila.status,
      ...(informativa ? { informativa: true as const } : {}),
      ...(e ? { comb: e.comb, s: e.s, ...(e.pesimos ? { pesimos: true as const } : {}) } : {}),
      grupo: "seccion",
      fila,
    });
  };
  const acabar = (): ComprobacionVano => {
    const lista = [...filas.values()];
    return {
      indice: v.indice,
      desde: v.desde,
      hasta: v.hasta,
      apoyos: v.apoyos,
      filas: lista,
      aprovechamiento: lista.reduce((m, f) => Math.max(m, f.aprovechamiento), 0),
      pendientes: [...pendientes.values()],
      cumple: pendientes.size === 0 && lista.length > 0 && lista.every((f) => f.estado !== "fail"),
      llamadas,
    };
  };

  const p = perfilAcero(d.seccion, d.material);
  if ("motivo" in p) {
    pendiente(p.motivo);
    return acabar();
  }
  const s = p.seccion;
  const L = v.hasta - v.desde;
  const fy = limiteElastico(p.grado, s.tf);

  // ─── La sección: clase, flexión, cortante y su interacción, con los extremos de cada zona ────
  let base: SteelBeamResult | null = null;
  for (const z of v.zonas)
    for (const e of losQueMandan(interaccionZona(z).acero, "My-Vz", (x) => [Math.abs(x[4]!), Math.abs(x[2]!)])) {
      const [My, Vz] = [Math.abs(e.esfuerzos[4]!), Math.abs(e.esfuerzos[2]!)];
      if (!(My > MINIMO) && !(Vz > MINIMO)) continue;
      const r = calcSteelBeam(entradaViga(p, L, My, Vz, Vz));
      llamadas++;
      if (!r.valid) {
        pendiente(`el módulo de vigas de acero no comprueba la sección: ${r.error ?? "entrada no válida"}`, z.zona);
        for (const f of r.checks) if (f.id === "classification") anotar(f, z.zona, e, f.id, { que: "seccion", p, L, My, Vz, e });
        continue;
      }
      base ??= r;
      for (const f of r.checks) if (DE_SECCION.has(f.id)) anotar(f, z.zona, e, f.id, { que: "seccion", p, L, My, Vz, e });
    }
  if (!base) {
    // Sin esfuerzos (o con la sección sin comprobar): la sección sola, para la clase y el vuelco
    const r = calcSteelBeam(entradaViga(p, L, 0, 0, 0));
    llamadas++;
    if (r.valid) base = r;
    for (const f of r.checks) if (f.id === "classification") anotar(f, undefined, null, f.id, { que: "seccion", p, L, My: 0, Vz: 0, e: null });
  }

  // ─── El axil, la flexión lateral, el cortante lateral y la torsión ───────────────────────────
  const NRk = (100 * s.A * fy) / 1000;
  const tau = fy / Math.sqrt(3) / GAMMA_M0;
  if (base) {
    const lateral = Math.max(vuelco?.lcrSup ?? L, vuelco?.lcrInf ?? L);
    const col = new FilasAcero();
    const bY = datos?.betaY ?? 1;
    const bZ = datos?.betaZ ?? 1;
    for (const z of v.zonas)
      for (const e of interaccionZona(z).acero) {
        const [N, Vy, , , , Mz] = e.esfuerzos as [number, number, number, number, number, number];
        const axil = !d.axilSinValor && Math.abs(N) > RELEVANTE * NRk;
        const otros = Math.abs(Mz) > RELEVANTE * base.Mc_Rd || Math.abs(Vy) > RELEVANTE * base.Vc_Rd;
        if (!axil && !otros) continue;
        const esfuerzos = d.axilSinValor || !axil ? [0, ...e.esfuerzos.slice(1)] : e.esfuerzos;
        // La flexión en su plano, su cortante y su vuelco son de las filas de la viga; el pandeo, sólo con axil. La
        // esbeltez límite es una recomendación para las piezas comprimidas (pilares y barras), no para una viga
        const solo = (id: string) => !["class", "MyRd", "LTB", "cortante-z", "abolladura-z", "torsion", "sy", "sz"].includes(id) && (axil || !["NRd", "Nby", "Nbz"].includes(id));
        comprobarDemandaAcero(col, p, L, lateral > 0 ? lateral : 1e-3, bY, bZ, { comb: e.comb, esfuerzos, ...(e.pesimos ? { pesimos: true as const } : {}) }, "centro", { solo });
        for (const f of col.filas.values()) anotar(f.fila, z.zona, e, `axil/${f.id}`);
        col.filas.clear();
      }
    llamadas += col.llamadas;
    for (const x of col.pendientes.values()) pendiente(x.motivo);
  }
  for (const z of v.zonas) {
    const T = Math.abs(z.torsion.valor);
    if (!(T > MINIMO)) continue;
    const t = T * tensionTorsion(s);
    anotar(makeCheck("torsion", "Torsión uniforme  τt,Ed / (fy/√3/γM0)", t, tau, `${dec(t, 1)} N/mm²`, `${dec(tau, 1)} N/mm²`, "CE Anejo 22 §6.2.7"), z.zona, z.torsion, "torsion", { que: "torsion", p, T, e: z.torsion });
  }

  // ─── El vuelco, ala por ala ──────────────────────────────────────────────────────────────────
  if (base && vuelco) {
    for (const ala of ["superior", "inferior"] as const) {
      const id = ala === "superior" ? "vuelco-sup" : "vuelco-inf";
      const lcr = ala === "superior" ? vuelco.lcrSup : vuelco.lcrInf;
      const origen = ala === "superior" ? vuelco.origenSup : vuelco.origenInf;
      const articulo = "CE Anejo 22 §6.3.2.3 — Pandeo lateral, secciones laminadas; C1 de la ley de momentos del tramo";
      if (!(lcr > 0)) {
        anotar(makeCheckNeutral(id, `Vuelco del ala ${ala}: arriostrada en continuo${origen === "forjado" ? " por el forjado" : " (escrito)"}`, "NO VUELCA", articulo));
        continue;
      }
      const signo = ala === "superior" ? 1 : -1;
      // Con la otra ala sujeta en continuo, donde ésta tracciona no vuelca nada; con las dos libres, la ley entera (la pieza vuelca como un todo)
      const otraFija = !((ala === "superior" ? vuelco.lcrInf : vuelco.lcrSup) > 0);
      let peor: { c: VuelcoComprobado; comb: string; s: number; a: number; b: number; cinco: readonly number[] } | null = null;
      let seVuelca = true;
      for (const t of vuelco.tramos) {
        if (t.ala !== ala) continue;
        for (const l of t.leyes) {
          const pico = signo > 0 ? l.max : -l.min;
          if (!Number.isFinite(pico) || l.cinco.some((x) => !Number.isFinite(x))) {
            pendiente(`la ley de momentos del tramo ${dec(t.desde, 2)}–${dec(t.hasta, 2)} m no se puede leer entera: el vuelco del ala ${ala} no se comprueba`);
            continue;
          }
          if (!(pico > MINIMO)) continue;
          const c = vuelcoTramo(p, base, t.hasta - t.desde, pico, otraFija ? c1Ala(pico, l.cinco.map((x) => signo * x)) : c1Ley(pico, l.cinco[1]!, l.cinco[2]!, l.cinco[3]!), ala === "superior");
          if (!c) {
            seVuelca = false;
            continue;
          }
          if (!peor || c.MEd / c.MbRd > peor.c.MEd / peor.c.MbRd) peor = { c, comb: l.comb, s: signo > 0 ? l.sMax : l.sMin, a: t.desde, b: t.hasta, cinco: l.cinco };
        }
      }
      if (peor) {
        const { c } = peor;
        const descripcion = `Vuelco del ala ${ala}  Mb,Rd (tramo ${dec(peor.a, 2)}–${dec(peor.b, 2)} m, C1 = ${dec(c.C1, 2)}, λ̄LT = ${dec(c.lambda, 2)}, χLT = ${dec(c.chi, 2)})`;
        anotar(makeCheckQty(id, descripcion, c.MEd, c.MbRd, "moment", articulo), undefined, { comb: peor.comb, s: peor.s }, id, { que: "vuelco", p, base, c, L: peor.b - peor.a, cinco: peor.cinco, ala, otraFija });
      } else if (!seVuelca) anotar(makeCheckNeutral(id, `Vuelco del ala ${ala}: la sección es cerrada`, "NO VUELCA", articulo));
      else anotar(makeCheckNeutral(id, `Vuelco del ala ${ala}: no se comprime en ninguna combinación`, "SIN COMPRESIÓN", articulo));
    }
  } else if (base && !vuelco) pendiente("el vuelco no se comprueba: faltan las leyes de momentos del vano");

  // ─── La flecha, de la deformada del modelo ───────────────────────────────────────────────────
  if (v.sinFlecha) pendiente(v.sinFlecha);
  if (v.sobreCimentacion) anotar(makeCheckNeutral("flecha-no-aplica", `Flecha (no se comprueba): la viga va sobre la losa de cimentación ${v.sobreCimentacion}`, "NO APLICA", "CTE DB-SE 4.3.3.1"));
  if (v.flecha) for (const x of flechasAcero(v.flecha, op.flechaActiva ?? 400)) anotar(x.fila, undefined, x);
  return acabar();
}

/** La flecha total (casi permanente) y la activa (característica menos la del peso propio) de un vano de acero. */
export function flechasAcero(f: FlechaVano, flechaActiva: number): { fila: CheckRow; comb: string; s: number }[] {
  let total = { valor: 0, s: f.s[0]!, comb: f.cuasipermanente[0]?.comb ?? "" };
  let activa = { valor: 0, s: f.s[0]!, comb: f.caracteristica[0]?.comb ?? "" };
  for (let j = 0; j < f.s.length; j++) {
    for (const cp of f.cuasipermanente) if (Math.abs(cp.relativa[j]!) > total.valor) total = { valor: Math.abs(cp.relativa[j]!), s: f.s[j]!, comb: cp.comb };
    for (const c of f.caracteristica) {
      const x = Math.abs(c.relativa[j]! - (f.pesoPropio?.relativa[j] ?? 0));
      if (x > activa.valor) activa = { valor: x, s: f.s[j]!, comb: c.comb };
    }
  }
  const fila = (id: string, description: string, x: { valor: number; s: number; comb: string }, denominador: number, article: string) => {
    const adm = f.luz / denominador;
    const u = adm > 0 ? x.valor / adm : Infinity;
    const row: CheckRow = { id, description, value: `δ = ${dec(1000 * x.valor, 1)} mm`, limit: `${f.voladizo ? "2L" : "L"}/${denominador} = ${dec(1000 * adm, 1)} mm`, utilization: u, status: toStatus(u), article };
    apuntar(row, { que: "flecha", f, valor: x.valor, s: x.s, comb: x.comb, denominador, activa: id === "flecha-activa" } satisfies OrigenFlecha);
    return { fila: row, comb: x.comb, s: x.s };
  };
  return [
    fila("flecha-total", "Flecha total (ELS casi permanente, elástica)", total, FLECHA_TOTAL_ACERO, "CTE DB-SE 4.3.3.1(3)"),
    fila("flecha-activa", f.pesoPropio ? "Flecha activa (ELS característica, tras la del peso propio)" : "Flecha activa (ELS característica, sin descontar nada)", activa, flechaActiva, "CTE DB-SE 4.3.3.1(1)"),
  ];
}
