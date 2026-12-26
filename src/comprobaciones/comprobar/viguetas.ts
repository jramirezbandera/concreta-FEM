/**
 * Fase UN2 (`docs/fem3d/unidireccionales.md` §5): comprobar las viguetas de hormigón de un forjado con un
 * armado dado, el mismo en todas.
 *
 * El juez es el módulo de forjados de Concreta (`calcForjados`, el de los nervios de un reticular): una T a
 * flexión positiva y el nervio solo a negativa. Una llamada por grupo de demandas (`demandas/viguetas.ts`).
 * Qué barras tiene por arriba cada lugar: en los apoyos, los negativos y el montaje; en el centro, sólo el
 * montaje. **Las de arriba van en la capa,** repartidas a los lados del nervio (CE A19 §9.2.1.2(2)): no tienen
 * que caber entre los cercos, como pediría el módulo (`seccionesVigueta`). Aquí van, además:
 *  - **el cortante,** a un canto del apoyo: sin cercos, VRd,c con la armadura de la cara que tracciona
 *    (`vrdcCara`, como en las losas), menos lo que le quite la tracción; con cercos, el del módulo, y la
 *    biela con el cortante de la cara del apoyo;
 *  - **los negativos mínimos en todo apoyo:** la cuarta parte del mayor momento del vano (CE A19 §9.3.1.2(2)),
 *    aunque el modelo dé menos: las vigas empotran algo al forjado;
 *  - **la flecha,** la del modelo por el factor de sección fisurada de la T (`factorFisuradaT`): la total a
 *    L/300 y la activa a L/400 (o la de la obra), como en las vigas.
 * El intereje, el ala y el recubrimiento son los del modelo y los de la obra. La malla de la capa no se cuenta.
 *
 * Unidades del armado: mm y MPa.
 */
import { Es, getConcrete } from "../concreta/data/materials.ts";
import { forjadosDefaults, type ForjadosInputs } from "../concreta/data/defaults.ts";
import { rcElasticModulusMPa } from "../concreta/lib/frame-core/sections.ts";
import { calcForjados, type ForjadosResult } from "../concreta/lib/calculations/rcSlabs.ts";
import { computeBEff } from "../concreta/lib/calculations/rcTSection.ts";
import { getBarArea } from "../concreta/data/rebar.ts";
import { makeCheck, makeCheckQty, toStatus, type CheckRow, type CheckStatus } from "../concreta/lib/calculations/types.ts";
import { dec } from "../concreta/lib/units/format.ts";
import { DATOS_ARMADO, type ArmadoViguetas, type DatosArmado, type Exposicion } from "../armado.ts";
import { inerciaT, type DemandasViguetas, type GeometriaVigueta, type GrupoViguetas, type PuntoVigueta } from "../demandas/viguetas.ts";
import { apuntar } from "../origenFila.ts";
import { resistenteCercos, vrdcCara } from "./losas.ts";
import { FLECHA_TOTAL, flechaConFactor } from "./vigas.ts";

/** La parte del momento del vano que se arma arriba en sus apoyos (CE A19 §9.3.1.2(2)). */
export const PARTE_NEGATIVOS = 0.25;
/** El factor de la luz entre puntos de momento nulo: el de un vano continuo por los dos lados, que da el ala más estrecha. */
const L0_VANO = 0.7;

export interface ArmadoViguetasObra extends ArmadoViguetas {
  recubrimiento: number;
  fyk: number;
  phiEf: number;
  exposicion: Exposicion;
  flechaActiva: number;
}

export function armadoViguetas(a: ArmadoViguetas, d?: DatosArmado): ArmadoViguetasObra {
  const k = { ...DATOS_ARMADO, ...d };
  return { ...a, recubrimiento: k.recubrimiento, fyk: k.fyk, phiEf: k.phiEf, exposicion: k.exposicion, flechaActiva: k.flechaActiva };
}

/** Lo que hay que aumentar si una fila falla. */
export type GrupoArmadoViguetas = "inferior" | "negativos" | "montaje" | "cercos" | "seccion";

export interface FilaViguetaHormigon {
  id: string;
  descripcion: string;
  articulo: string;
  aprovechamiento: number;
  estado: CheckStatus;
  grupo: GrupoArmadoViguetas;
  /** Dónde: la vigueta, el vano y la combinación (las reglas de armado no tienen). */
  de?: PuntoVigueta;
  fila: CheckRow;
}

/** JU5: el grupo de demandas del que sale una fila y lo que da el módulo en él. */
export interface OrigenVigueta {
  gr: GrupoViguetas | null;
  res: ForjadosResult | undefined;
}

export interface ComprobacionViguetasHormigon {
  filas: FilaViguetaHormigon[];
  pendientes: string[];
  cumple: boolean;
  llamadas: number;
}

/** La entrada del módulo de forjados para una luz (mm) y un lugar, sin esfuerzos. */
export function entradaVigueta(g: GeometriaVigueta, a: ArmadoViguetasObra, luz: number, lugar: GrupoViguetas["lugar"]): { entrada: ForjadosInputs; sinSuperior: boolean } {
  const [n, m] = [lugar === "apoyos" ? a.negativos : undefined, a.montaje];
  // El módulo pide alguna barra arriba: sin ninguna, una que no cuenta (sus filas no se toman)
  const base = m ?? n ?? { n: 1, diametro: 6 };
  const refuerzo = m && n ? n : { n: 0, diametro: 0 };
  const c = a.cercos;
  return {
    sinSuperior: !m && !n,
    entrada: {
      ...forjadosDefaults,
      title: "",
      variant: "reticular",
      h: g.h,
      cover: a.recubrimiento,
      fck: g.fck,
      fyk: a.fyk,
      exposureClass: a.exposicion,
      hFlange: g.hf,
      bWeb: g.bw,
      intereje: g.bf,
      spanLength: luz,
      tipoVano: "continuo-interior",
      base_inf_nBars: a.inferior.n,
      base_inf_barDiam: a.inferior.diametro,
      base_sup_nBars: base.n,
      base_sup_barDiam: base.diametro,
      refuerzo_vano_inf_nBars: 0,
      refuerzo_vano_inf_barDiam: 0,
      refuerzo_apoyo_sup_nBars: refuerzo.n,
      refuerzo_apoyo_sup_barDiam: refuerzo.diametro,
      stirrupsEnabled: !!c,
      ...(c ? { vano_stirrupDiam: c.diametro, vano_stirrupSpacing: c.separacion, vano_stirrupLegs: 2, apoyo_stirrupDiam: c.diametro, apoyo_stirrupSpacing: c.separacion, apoyo_stirrupLegs: 2 } : {}),
      vano_Md: 0,
      apoyo_Md: 0,
      VEd: 0,
      vano_M_G: 0,
      vano_M_Q: 0,
      apoyo_M_G: 0,
      apoyo_M_Q: 0,
      loadType: "custom",
      psi2Custom: 0,
    },
  };
}

/** Las barras de arriba de un lugar. */
const superioresDe = (a: ArmadoViguetasObra, lugar: GrupoViguetas["lugar"]) => [a.montaje, ...(lugar === "apoyos" ? [a.negativos] : [])].filter((x): x is NonNullable<typeof x> => !!x);

/**
 * ¿Van las barras de arriba en la capa, repartidas? Si caben en ella con su recubrimiento; si no (una capa
 * delgada o un diámetro grande), tienen que ir sobre el nervio, entre sus cercos, y la regla es la del módulo.
 */
export const enLaCapa = (g: GeometriaVigueta, a: ArmadoViguetasObra, barras: readonly { diametro: number }[]) => barras.length > 0 && a.recubrimiento + Math.max(...barras.map((b) => b.diametro)) <= g.hf + 1e-9;

/**
 * El módulo, con las barras de arriba en su sitio. Repartidas en la capa van en una fila, todas a la
 * profundidad de la mayor (y por debajo del cerco), y el módulo sólo sabe ponerlas entre los cercos, en dos
 * capas si no caben. Se le da una sola barra con el mismo acero y el mismo centro, que es exacto en el momento
 * y las cuantías; la separación y la fisuración, que dependen de cada barra, se hacen aquí con las de verdad.
 */
export function seccionesVigueta(g: GeometriaVigueta, a: ArmadoViguetasObra, luz: number, lugar: GrupoViguetas["lugar"], esfuerzos: Partial<ForjadosInputs> = {}): { res: ForjadosResult; sinSuperior: boolean; llamadas: number } {
  const { entrada, sinSuperior } = entradaVigueta(g, a, luz, lugar);
  const barras = superioresDe(a, lugar);
  const n = barras.reduce((t, b) => t + b.n, 0);
  if (n <= 1 || !enLaCapa(g, a, barras)) return { res: calcForjados({ ...entrada, ...esfuerzos }), sinSuperior, llamadas: 1 };
  const mayor = Math.max(...barras.map((b) => b.diametro));
  const nada = { refuerzo_apoyo_sup_nBars: 0, refuerzo_apoyo_sup_barDiam: 0 };
  // La inferior y el cortante: la de arriba sólo cuenta en ellos por su canto útil
  const res = calcForjados({ ...entrada, ...esfuerzos, ...nada, base_sup_nBars: 1, base_sup_barDiam: mayor });
  const As = barras.reduce((t, b) => t + b.n * getBarArea(b.diametro), 0);
  const una = Math.sqrt((4 * As) / Math.PI);
  const sup = calcForjados({ ...entrada, ...esfuerzos, ...nada, cover: a.recubrimiento + (mayor - una) / 2, base_sup_nBars: 1, base_sup_barDiam: una });
  if (!res.valid || !sup.valid) return { res: res.valid ? sup : res, sinSuperior, llamadas: 2 };
  // La separación, con todas repartidas en el intereje
  const s = g.bf / n - mayor;
  const min = Math.max(20, mayor);
  const separacion: CheckRow = { id: "bar-spacing", description: "Separación entre barras, repartidas en la capa", value: `s = ${s.toFixed(0)} mm`, limit: `smin = ${min} mm`, utilization: s > 0 ? min / s : Infinity, status: s >= min ? "ok" : "fail", article: "CE Anejo 19 §8.2" };
  // §7.3.4: Øeq = Σn·Ø² / Σn·Ø
  const eq = barras.reduce((t, b) => t + b.n * b.diametro ** 2, 0) / barras.reduce((t, b) => t + b.n * b.diametro, 0);
  // Entre ellas va la malla de la capa: no cuentan como barras separadas (7.14)
  const wk = fisuraSuperior(g, a.recubrimiento + (a.cercos?.diametro ?? 0), As, sup.apoyo.d, eq, Number(esfuerzos.apoyo_M_G ?? 0), 0);
  const checks = sup.apoyo.checks.map((f) => (f.id.startsWith("bar-spacing") ? separacion : f.id === "cracking" ? makeCheck("cracking", f.description, wk, sup.apoyo.wkLim, `wk = ${dec(wk, 3)} mm`, `wmax = ${dec(sup.apoyo.wkLim, 2)} mm`, f.article) : f));
  return { res: { ...res, apoyo: { ...sup.apoyo, wk, checks } }, sinSuperior, llamadas: 2 };
}

/**
 * El ancho de fisura de la cara de arriba, con las cuentas del módulo (CE A19 §7.3.4) y el nervio como ancho.
 * M, kN·m; `c`, el recubrimiento de las barras; `ejes`, lo que las separa: a más de 5·(c + Ø/2), la (7.14).
 */
export function fisuraSuperior(g: GeometriaVigueta, c: number, As: number, d: number, diametro: number, M: number, ejes: number): number {
  const mat = getConcrete(g.fck);
  const n = Es / (mat.Ecm * 1000);
  const x = (-n * As + Math.sqrt((n * As) ** 2 + 2 * g.bw * n * As * d)) / g.bw;
  const I = (g.bw * x ** 3) / 3 + n * As * (d - x) ** 2;
  const sigma = (M * 1e6 * (d - x) * n) / I;
  const rho = As / Math.min(2.5 * (g.h - d) * g.bw, ((g.h - x) / 3) * g.bw, (g.h / 2) * g.bw);
  const deformacion = Math.max((sigma - 0.4 * (mat.fctm / rho) * (1 + n * rho)) / Es, (0.6 * sigma) / Es, 0);
  return (barrasSeparadas(ejes, c, diametro) ? 1.3 * (g.h - x) : 3.4 * c + 0.425 * 0.8 * 0.5 * (diametro / rho)) * deformacion;
}

/** Barras tan separadas que la fisura ya no la fijan ellas (CE A19 §7.3.4(3)), mm. */
export const barrasSeparadas = (ejes: number, c: number, diametro: number): boolean => ejes > 5 * (c + diametro / 2);

/**
 * Lo que `crackedDeflectionFactor` de Concreta (CE A19 §7.4.3), con una sección en T: cuánto más flecha una
 * vigueta fisurada y con fluencia que la del modelo, cuya rigidez es la de la T bruta con todo el intereje.
 * Aquí el ala que trabaja es la eficaz. `cara`: la traccionada donde manda (la superior, en un voladizo, con
 * el nervio solo comprimido). M, en kN·m.
 */
export function factorFisuradaT(g: GeometriaVigueta, bEff: number, As: number, d: number, M: number, phiEf: number, cara: "inferior" | "superior"): { k: number; zeta: number } {
  const Ec = rcElasticModulusMPa(g.fck);
  const Eef = Ec / (1 + phiEf);
  const eficaz = inerciaT(g, bEff);
  const Bsol = Ec * inerciaT(g, g.bf).I;
  const BI = Eef * eficaz.I;
  const Mcr = (getConcrete(g.fck).fctm * eficaz.I) / (cara === "inferior" ? g.h - eficaz.y : eficaz.y) / 1e6;
  const zeta = M <= Mcr ? 0 : 1 - 0.5 * (Mcr / M) ** 2;
  if (zeta === 0) return { k: Bsol / BI, zeta };
  if (!(As > 0)) return { k: Infinity, zeta };
  const nAs = (Es / Eef) * As;
  const raiz = (b: number, B: number, C: number) => (-B + Math.sqrt(B * B + 2 * b * C)) / b;
  const b = cara === "inferior" ? bEff : g.bw;
  let x = raiz(b, nAs, nAs * d);
  let I = (b * x ** 3) / 3;
  if (cara === "inferior" && x > g.hf) {
    const vuelo = b - g.bw;
    x = raiz(g.bw, vuelo * g.hf + nAs, (vuelo * g.hf ** 2) / 2 + nAs * d);
    I = (b * x ** 3 - vuelo * (x - g.hf) ** 3) / 3;
  }
  return { k: Bsol * (zeta / (Eef * (I + nAs * (d - x) ** 2)) + (1 - zeta) / BI), zeta };
}

const FILAS_SECCION = new Set(["bending", "bending-over", "as-min", "bar-spacing", "bar-spacing-impossible", "cracking"]);
const LUGAR = { apoyos: "junto a los apoyos", centro: "en el centro" } as const;

export function comprobarViguetasHormigon(d: DemandasViguetas, a: ArmadoViguetasObra): ComprobacionViguetasHormigon {
  const g = d.seccion;
  const filas = new Map<string, FilaViguetaHormigon>();
  let llamadas = 0;
  /** Lo que da el módulo en cada luz y lugar: lo reutilizan la flecha y los negativos mínimos. */
  const hechos = new Map<string, ForjadosResult>();
  let actual: GrupoViguetas | null = null;
  const pendientes = [...d.pendientes];
  const anotar = (id: string, grupo: GrupoArmadoViguetas, fila: CheckRow, descripcion: string, de?: PuntoVigueta | null) => {
    const u = Number.isFinite(fila.utilization) ? fila.utilization : fila.status === "fail" ? Infinity : 0;
    const p = filas.get(id);
    if (p && !(u > p.aprovechamiento)) return;
    apuntar(fila, { gr: actual, res: hechos.get(actual ? `${actual.luz}|${actual.lugar}` : "") } satisfies OrigenVigueta);
    filas.set(id, { id, descripcion, articulo: fila.article, aprovechamiento: u, estado: fila.status, grupo, ...(de ? { de } : {}), fila });
  };
  const falta = (id: string, grupo: GrupoArmadoViguetas, descripcion: string, de: PuntoVigueta) =>
    anotar(id, grupo, { id: "bending", description: descripcion, value: `${dec(de.valor, 1)} kN·m`, limit: "sin barras", utilization: Infinity, status: "fail", article: "CE Anejo 19 §6.1" }, descripcion, de);
  const Ac = inerciaT(g, g.bf).A;
  for (const gr of d.grupos) {
    const { res, sinSuperior, llamadas: hechas } = seccionesVigueta(g, a, gr.luz, gr.lugar, { vano_Md: gr.inferior?.valor ?? 0, apoyo_Md: gr.superior?.valor ?? 0, vano_M_G: gr.cpInferior?.valor ?? 0, apoyo_M_G: gr.cpSuperior?.valor ?? 0, VEd: Math.max(gr.cortante.inferior?.valor ?? 0, gr.cortante.superior?.valor ?? 0) });
    llamadas += hechas;
    if (!res.valid) {
      const motivo = `el módulo no admite la sección (${res.error})`;
      if (!pendientes.includes(motivo)) pendientes.push(motivo);
      continue;
    }
    hechos.set(`${gr.luz}|${gr.lugar}`, res);
    actual = gr;
    if (gr.inferior) for (const f of res.vano.checks) if (FILAS_SECCION.has(f.id)) anotar(`inferior/${f.id}`, "inferior", f, `Inferior: ${f.description}`, f.id === "cracking" ? gr.cpInferior : f.id.startsWith("bending") ? gr.inferior : null);
    if (gr.superior) {
      const [grupo, nombre] = gr.lugar === "apoyos" ? (["negativos", "Negativos"] as const) : (["montaje", "Montaje, en el centro del vano"] as const);
      if (sinSuperior) falta(`${grupo}/bending`, grupo, `${nombre}: la vigueta tracciona por arriba y no lleva barras`, gr.superior);
      else for (const f of res.apoyo.checks) if (FILAS_SECCION.has(f.id)) anotar(`${grupo}/${f.id}`, grupo, f, `${nombre}: ${f.description}`, f.id === "cracking" ? gr.cpSuperior : f.id.startsWith("bending") ? gr.superior : null);
    }
    const maxima = res.vano.checks.find((f) => f.id === "as-max");
    if (maxima) anotar("as-max", "seccion", maxima, maxima.description);
    // ─── Cortante ──────────────────────────────────────────────────────────────────────────────
    if (a.cercos) {
      const p = [gr.cortante.inferior, gr.cortante.superior].reduce((x, y) => ((y?.valor ?? 0) > (x?.valor ?? 0) ? y : x), null);
      const traccion = Math.max(gr.cortante.inferior?.traccion ?? 0, gr.cortante.superior?.traccion ?? 0);
      // D2: con tracción, bielas a 45°
      const VRd = resistenteCercos(res, { axil: traccion > 0 ? ({ traccion } as never) : undefined });
      if (p) anotar("cortante/shear", "cercos", makeCheckQty("shear", "", p.valor, VRd, "force", "CE Anejo 19 §6.2.3"), `Cortante ${LUGAR[gr.lugar]}: VEd ≤ VRd (con cercos)`, p);
      if (gr.enCara) anotar("cortante/shear-max", "seccion", makeCheckQty("shear-max", "", gr.enCara.valor, res.VRdmax, "force", "CE Anejo 19 §6.2.3"), "Biela del cortante en la cara del apoyo: VEd ≤ VRd,max", gr.enCara);
      for (const f of res.shearChecks) if (f.id === "rho-w-min" || f.id === "stirrup-spacing-max") anotar(`cortante/${f.id}`, "cercos", f, `Cercos: ${f.description}`);
    } else
      for (const cara of ["inferior", "superior"] as const) {
        const p = gr.cortante[cara];
        if (!p) continue;
        const sec = cara === "inferior" ? res.vano : res.apoyo;
        // (sin barras arriba, VRd,c es el mínimo del hormigón)
        const c = vrdcCara(cara === "superior" && sinSuperior ? { ...sec, As: 0 } : sec, g.bw, g.fck);
        const VRdc = Math.max(0, c - (0.15 * ((p.traccion ?? 0) * 1000 / Ac) * g.bw * sec.d) / 1000);
        anotar("cortante/shear", "cercos", makeCheckQty("shear", "", p.valor, VRdc, "force", "CE Anejo 19 §6.2.2"), `Cortante ${LUGAR[gr.lugar]}: VEd ≤ VRd,c (sin cercos)`, p);
      }
  }
  // ─── Los negativos mínimos en todo apoyo ─────────────────────────────────────────────────────
  const enApoyos = [...hechos].find(([k]) => k.endsWith("|apoyos"))?.[1];
  actual = d.grupos.find((x) => x.lugar === "apoyos") ?? null;
  if (d.positivo && enApoyos) {
    const M = PARTE_NEGATIVOS * d.positivo.valor;
    const texto = "Negativos: la cuarta parte del momento del vano en cada apoyo ≤ MRd";
    if (!a.negativos && !a.montaje) falta("negativos/minimo", "negativos", texto, { ...d.positivo, valor: M });
    else anotar("negativos/minimo", "negativos", makeCheckQty("minimo", texto, M, enApoyos.apoyo.MRd, "moment", "CE Anejo 19 §9.3.1.2(2)"), texto, d.positivo);
  }
  // ─── La flecha ───────────────────────────────────────────────────────────────────────────────
  for (const { vigueta, vano, flecha } of d.flechas) {
    const L = flecha.voladizo ? flecha.luz / 2 : flecha.luz;
    const mm = Math.round(1000 * L);
    const res = hechos.get(`${mm}|${flecha.voladizo ? "apoyos" : "centro"}`);
    if (!res) continue;
    actual = d.grupos.find((x) => x.luz === mm && x.lugar === (flecha.voladizo ? "apoyos" : "centro")) ?? null;
    const cara = flecha.voladizo ? "superior" : "inferior";
    const sec = cara === "superior" ? res.apoyo : res.vano;
    const As = cara === "superior" && !a.negativos && !a.montaje ? 0 : sec.As;
    const bEff = computeBEff(g.bf, mm, L0_VANO, g.bw);
    const fl = flechaConFactor(flecha, a.phiEf, (M, phiEf) => factorFisuradaT(g, bEff, As, sec.d, M, phiEf, cara));
    const k = (x: number) => (Number.isFinite(x) ? dec(x, 2) : "∞");
    const una = (id: string, descripcion: string, x: { valor: number; s: number; comb: string }, denominador: number, detalle: string, articulo: string) => {
      const adm = flecha.luz / denominador;
      const u = x.valor / adm;
      anotar(id, cara === "superior" ? "negativos" : "inferior", { id, description: descripcion, value: `δ = ${Number.isFinite(x.valor) ? dec(1000 * x.valor, 1) : "∞"} mm (${detalle})`, limit: `${flecha.voladizo ? "2L" : "L"}/${denominador} = ${dec(1000 * adm, 1)} mm`, utilization: u, status: toStatus(u), article: articulo }, descripcion, { valor: x.valor, vigueta, vano, s: x.s, comb: x.comb });
    };
    una("flecha-total", "Flecha total a plazo infinito (ELS cuasipermanente, sección fisurada)", fl.total, FLECHA_TOTAL, `k = ${k(fl.kDiferida)}, ζ = ${dec(fl.zeta, 2)}`, "CE Anejo 19 §7.4.3 · CTE DB-SE 4.3.3.1(3)");
    una("flecha-activa", flecha.pesoPropio ? "Flecha activa (ELS característica, tras la instantánea del peso propio)" : "Flecha activa (ELS característica, sin descontar nada)", fl.activa, a.flechaActiva, `k = ${k(fl.kDiferida)} y ${k(fl.kInstantanea)}`, "CE Anejo 19 §7.4.3 · CTE DB-SE 4.3.3.1(1)");
  }
  const lista = [...filas.values()];
  if (!lista.length && !pendientes.length) pendientes.push("ninguna vigueta tiene un vano que comprobar");
  return { filas: lista, pendientes, cumple: !pendientes.length && lista.every((f) => f.estado !== "fail"), llamadas };
}
