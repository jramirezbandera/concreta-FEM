/**
 * JU5 (`docs/fem3d/justificacion.md` §10): el desarrollo de las comprobaciones de un forjado de viguetas de hormigón y de
 * uno de chapa colaborante. Las de madera y las metálicas van con las demás piezas de su material (`origen.ts`).
 */
import { getL0Factor } from "../concreta/data/forjadoTipologias.ts";
import { COT_THETA_CORTANTE, GAMMA_S, wkMax } from "../concreta/data/factors.ts";
import { Es, getConcrete, getFyd } from "../concreta/data/materials.ts";
import { arrangeNervioBars } from "../concreta/lib/calculations/rcSlabs.ts";
import { getBarArea } from "../concreta/data/rebar.ts";
import { CUANTIA_MAXIMA, seccionT } from "../concreta/lib/calculations/cuantiaMinima.ts";
import { computeBEff } from "../concreta/lib/calculations/rcTSection.ts";
import { rcElasticModulusMPa } from "../concreta/lib/frame-core/sections.ts";
import { textoBarras, type BarrasCada } from "../armado.ts";
import { areaCada, cantoUtilChapa, CARGA_EJECUCION, FLECHA_OBRA, GAMMAS_CHAPA, momentoPositivoChapa, negativoChapa, nerviosChapa, rasanteChapa, rigidezChapa, type ArmadoChapaObra, type FilaChapa } from "../comprobar/chapas.ts";
import { FLECHA_TOTAL, flechaConFactor, type FlechaComprobada } from "../comprobar/vigas.ts";
import { barrasSeparadas, enLaCapa, factorFisuradaT, fisuraSuperior, PARTE_NEGATIVOS, type ArmadoViguetasObra, type FilaViguetaHormigon, type OrigenVigueta } from "../comprobar/viguetas.ts";
import type { DemandasChapa, PuntoRasante } from "../demandas/chapas.ts";
import type { FlechaVano } from "../demandas/vigas.ts";
import { inerciaT, type DemandasViguetas, type PuntoVigueta } from "../demandas/viguetas.ts";
import { origenDe } from "../origenFila.ts";
import type { DesarrolloAcero } from "./acero.ts";
import { Desarrollo, NoCuadra } from "./desarrollo.ts";
import { agotamientoFlexion, anchoFisura, moduloT } from "./losas.ts";
import { compararFlecha } from "./vigas.ts";

const A = "CE Anejo 19 ";
const M30 = "CE Anejo 30 ";
const AP = { que: "Aprovechamiento" };

export type DesarrolloPano = DesarrolloAcero & {
  /** El punto del que sale, para su desglose. */
  punto?: Partial<PuntoVigueta>;
};

/** Lo que solicita en un punto: el momento, con la tracción llevada a la armadura si la hay. */
const deMomento = (p: PuntoVigueta | null, signo = 1): Pick<DesarrolloPano, "de" | "punto"> => (p?.esfuerzos ? { punto: p, de: { columnas: Math.abs(Math.abs(p.esfuerzos[4]!) - p.valor) > 1e-9 * Math.max(1, p.valor) ? [0, 4] : [4], esfuerzos: p.esfuerzos } } : p ? { punto: p, de: { columnas: [4], esfuerzos: [0, 0, 0, 0, signo * p.valor, 0] } } : {});
const deCortante = (p: Partial<PuntoVigueta> & { valor: number }): Pick<DesarrolloPano, "de" | "punto"> => ({ punto: p, de: { columnas: [2], esfuerzos: [0, 0, p.valor, 0, 0, 0] } });

// ─── Viguetas de hormigón ───────────────────────────────────────────────────────────────────────

class SeccionVigueta {
  readonly d = new Desarrollo();
  readonly D: DemandasViguetas;
  readonly a: ArmadoViguetasObra;
  readonly cara: "inferior" | "superior";
  readonly sec: NonNullable<OrigenVigueta["res"]>["vano"];
  readonly bEff: number;
  readonly luz: number;
  readonly barras: { n: number; diametro: number }[];
  constructor(D: DemandasViguetas, a: ArmadoViguetasObra, o: { gr: NonNullable<OrigenVigueta["gr"]>; res: NonNullable<OrigenVigueta["res"]> }, cara: "inferior" | "superior") {
    [this.D, this.a, this.cara] = [D, a, cara];
    this.sec = cara === "inferior" ? o.res.vano : o.res.apoyo;
    this.bEff = o.res.bEff;
    this.luz = o.gr.luz;
    this.barras = cara === "inferior" ? [a.inferior] : [a.montaje, ...(o.gr.lugar === "apoyos" ? [a.negativos] : [])].filter((x): x is NonNullable<typeof x> => !!x);
  }

  /** La T, sus barras y su canto útil. */
  seccion(op: { ancho?: boolean; armadura?: boolean } = {}): this {
    const { d, D, a, sec, barras } = this;
    const g = D.seccion;
    d.bloque("Sección", { nota: "Una vigueta, con la capa de compresión que le toca." });
    d.dato("h", "h", g.h, "mm", { que: "Canto" });
    d.dato("bw", "b_{w}", g.bw, "mm", { que: "Ancho del nervio" });
    if (op.ancho) {
      d.dato("hf", "h_{f}", g.hf, "mm", { que: "Capa de compresión" });
      d.dato("i", "i", g.bf, "mm", { que: "Intereje de las viguetas" });
      d.dato("L", "L", this.luz, "mm", { que: "Luz entre caras de apoyos" });
      d.paso("bf", "b_{ef}", `max(min(i, ${getL0Factor("continuo-interior")}*L/5), bw)`, "mm", { que: "Ancho eficaz de la capa", articulo: `${A}§5.3.2.1`, modulo: this.bEff });
    }
    d.dato("r", "r", a.recubrimiento, "mm", { que: "Recubrimiento" });
    if (a.cercos) d.dato("Dw", "Ø_{w}", a.cercos.diametro, "mm", { que: "Cercos" });
    if (op.armadura === false) return this;
    d.paso("As", "A_{s}", barras.map((b) => `${b.n}*${getBarArea(b.diametro)}`).join(" + "), "mm²", { que: `Armadura ${this.cara}, ${barras.map(textoBarras).join(" + ")}`, modulo: sec.As, tolerancia: 5e-4 });
    const mayor = Math.max(...barras.map((b) => b.diametro));
    const una = D.seccion.h - a.recubrimiento - (a.cercos?.diametro ?? 0) - mayor / 2;
    if (Math.abs(una - sec.d) <= 1e-6 * sec.d) d.paso("d", "d", `h - r${a.cercos ? " - Dw" : ""} - ${mayor}/2`, "mm", { que: "Canto útil", modulo: sec.d });
    else d.dato("d", "d", sec.d, "mm", { que: "Canto útil: las barras no caben en una capa y van en dos" });
    return this;
  }

  materiales(): void {
    const { d, D, a } = this;
    const m = getConcrete(D.seccion.fck);
    d.bloque("Materiales");
    d.dato("fcd", "f_{cd}", m.fcd, "N/mm²", { que: `Hormigón de f_{ck} = ${D.seccion.fck} N/mm², con γ_{c} = 1,5` });
    this.acero();
    d.dato("Es", "E_{s}", Es, "N/mm²");
    void a;
  }
  acero(): void {
    this.d.dato("fyk", "f_{yk}", this.a.fyk, "N/mm²", { que: "Acero de las armaduras" });
    this.d.dato("gs", "γ_{s}", GAMMA_S);
    this.d.paso("fyd", "f_{yd}", "fyk/gs", "N/mm²", { modulo: getFyd(this.a.fyk) });
  }
  flexion(): string {
    this.materiales();
    return agotamientoFlexion(this.d, this.sec, this.cara === "inferior", true, "");
  }
}

/** Lo que aguanta el hormigón sin cercos (CE Anejo 19 §6.2.2) con `As`, `d` y el ancho `b` ya dados. Deja `VRdc`. */
function sinCercos(d: Desarrollo, b: string, fck: number, modulo: number, traccion?: { N: number; Ac: number }): string {
  d.bloque("Lo que aguanta el hormigón sin cercos", { nota: "Cuenta la armadura de la cara que tracciona en esa sección." });
  d.dato("fck", "f_{ck}", fck, "N/mm²");
  d.paso("k", "k", "min(1 + sqrt(200/d), 2)", "", { que: "Efecto del canto" });
  d.paso("ro", "ρ_{l}", `min(As/(${b}*d), 0.02)`, "", { que: "Cuantía de la armadura traccionada" });
  d.paso("v1", "v_{1}", "0.18/1.5*k*(100*ro*fck)^(1/3)", "N/mm²", { articulo: `${A}(6.2a)` });
  d.paso("v2", "v_{mín}", "0.051/1.5*k^1.5*sqrt(fck)", "N/mm²", { que: "Lo que aguanta como mínimo", articulo: `${A}(6.3N)` });
  if (traccion) {
    d.dato("Nt", "N_{Ed}", traccion.N, "kN", { que: "Tracción de la vigueta" });
    d.dato("Ac", "A_{c}", traccion.Ac, "mm²", { que: "Sección de hormigón" });
  }
  d.paso("VRdc", "V_{Rd,c}", traccion ? `max((max(v1, v2) - 0.15*1000*Nt/Ac)*${b}*d/1000, 0)` : `max(v1, v2)*${b}*d/1000`, "kN", { articulo: `${A}§6.2.2(1)`, modulo });
  return d.valor("v2") > d.valor("v1") ? "la resistencia mínima del hormigón, que no depende de la armadura" : "el hormigón, con la armadura de flexión que tiene";
}

export function desarrolloViguetas(D: DemandasViguetas, a: ArmadoViguetasObra, f: FilaViguetaHormigon): DesarrolloPano | null {
  const o = origenDe<OrigenVigueta>(f.fila);
  const g = D.seccion;
  if (/^flecha-/.test(f.id)) return flechaVigueta(D, a, f);
  if (!o?.gr || !o.res) return null;
  const { gr, res } = o as { gr: NonNullable<OrigenVigueta["gr"]>; res: NonNullable<OrigenVigueta["res"]> };
  const [parte, que] = f.id.includes("/") ? (f.id.split("/") as [string, string]) : ["", f.id];
  const cara = parte === "negativos" || parte === "montaje" ? "superior" : "inferior";
  const s = new SeccionVigueta(D, a, { gr, res }, cara);
  const { d, sec, barras } = s;
  const p = cara === "inferior" ? gr.inferior : gr.superior;
  const momento = (x: PuntoVigueta, queEs: string) => {
    d.bloque("Momento solicitado");
    return d.dato("M", "M_{Ed}", x.valor, "kN·m", { que: queEs, ...(x.esfuerzos && Math.abs(Math.abs(x.esfuerzos[4]!) - x.valor) > 1e-9 * Math.max(1, x.valor) ? { nota: "Con la tracción de la vigueta llevada a su armadura" } : {}) });
  };
  if (!barras.length && (que === "bending" || que === "minimo")) {
    d.bloque("Sin armadura", { nota: "La vigueta tracciona por arriba y no lleva ninguna barra que lo aguante." });
    if (f.de) d.dato("M", "M_{Ed}", f.de.valor, "kN·m", { que: "Momento solicitado" });
    return { d, u: Infinity, ...deMomento(f.de ?? null, que === "minimo" ? 1 : -1) };
  }
  switch (que) {
    case "bending":
    case "minimo": {
      s.seccion({ ancho: cara === "inferior" });
      const limita = s.flexion();
      if (que === "minimo") {
        d.bloque("Momento mínimo en todo apoyo", { nota: "Aunque el cálculo dé menos: la viga siempre empotra algo a la vigueta." });
        d.dato("Mv", "M_{vano}", D.positivo!.valor, "kN·m", { que: "El mayor del vano" });
        d.paso("M", "M_{Ed}", `${PARTE_NEGATIVOS}*Mv`, "kN·m", { articulo: `${A}§9.3.1.2(2)` });
        return { d, u: d.paso("u", "η", "M/MRd", "", AP), limita, ...deMomento(D.positivo) };
      }
      if (!p) return null;
      momento(p, cara === "inferior" ? "El mayor positivo, por vigueta" : "El mayor negativo, por vigueta");
      return { d, u: d.paso("u", "η", "M/MRd", "", AP), limita, ...deMomento(p, cara === "inferior" ? 1 : -1) };
    }
    case "bending-over":
      s.seccion({ ancho: cara === "inferior" });
      s.flexion();
      return { d, u: d.paso("u", "η", "x/xl", "", { que: "Por encima de 1, sobrearmada" }) };
    case "as-min": {
      s.seccion({ ancho: true });
      d.bloque("Materiales");
      s.acero();
      d.dato("fctm", "f_{ctm}", getConcrete(g.fck).fctm, "N/mm²", { que: "Resistencia media a tracción del hormigón" });
      d.bloque("Armadura mínima", { nota: "La que aguanta el momento que fisura la sección, para que no rompa sin avisar." });
      moduloT(d, seccionT({ bf: res.bEff, hf: g.hf, bw: g.bw, h: g.h }), cara);
      d.paso("ffl", "f_{ctm,fl}", "max((1.6 - h/1000)*fctm, fctm)", "N/mm²", { que: "Resistencia a flexotracción", articulo: `${A}(3.23)` });
      d.paso("Amin", "A_{s,mín}", "W/(0.8*h)*ffl/fyd", "mm²", { articulo: `${A}(9.1)` });
      return { d, u: d.paso("u", "η", "Amin/As", "", AP) };
    }
    case "as-max": {
      s.seccion({ ancho: true });
      d.bloque("Armadura máxima");
      const mayor = Math.max(sec.As, sec.AsComp);
      if (mayor > sec.As) d.dato("Am", "A_{s,mayor}", mayor, "mm²", { que: "La de la otra cara, que es más" });
      d.paso("Amax", "A_{s,máx}", `${CUANTIA_MAXIMA}*(bf*hf + bw*(h - hf))`, "mm²", { articulo: `${A}§9.2.1.1(3)` });
      return { d, u: d.paso("u", "η", mayor > sec.As ? "Am/Amax" : "As/Amax", "", AP) };
    }
    case "cracking": {
      const cp = cara === "inferior" ? gr.cpInferior : gr.cpSuperior;
      if (!cp) return null;
      s.seccion({ ancho: cara === "inferior" });
      const m = getConcrete(g.fck);
      d.bloque("Materiales");
      d.dato("fctm", "f_{ctm}", m.fctm, "N/mm²", { que: `Tracción media del hormigón de f_{ck} = ${g.fck} N/mm²` });
      d.dato("Ecm", "E_{cm}", m.Ecm * 1000, "N/mm²");
      d.dato("Es", "E_{s}", Es, "N/mm²");
      d.paso("n0", "n", "Es/Ecm", "", { que: "Coeficiente de equivalencia" });
      d.dato("Ms", "M_{cp}", cp.valor, "kN·m", { que: "Momento en la combinación casi permanente, por vigueta" });
      const repartidas = cara === "superior" && barras.reduce((t, b) => t + b.n, 0) > 1 && enLaCapa(g, a, barras);
      const phi = repartidas ? barras.reduce((t, b) => t + b.n * b.diametro ** 2, 0) / barras.reduce((t, b) => t + b.n * b.diametro, 0) : Math.max(...barras.map((b) => b.diametro));
      const c = a.recubrimiento + (a.cercos?.diametro ?? 0);
      const capas = arrangeNervioBars(barras.map((b) => ({ count: b.n, phi: b.diametro })), g.bw - 2 * c, c, g.h);
      const separadas = !repartidas && barrasSeparadas(capas.governing !== null ? capas.governing + phi : g.bw, c, phi);
      anchoFisura(d, cara === "inferior" ? "bf" : "bw", "bw", phi, repartidas && barras.length > 1 ? "El equivalente de la mezcla" : "Diámetro de las barras", sec.wk, separadas, !!a.cercos);
      d.dato("wmax", "w_{máx}", sec.wkLim, "mm", { que: `Clase de exposición ${a.exposicion}`, articulo: `${A}tabla 7.1` });
      return { d, u: d.paso("u", "η", "wk/wmax", "", AP), ...deMomento(cp, cara === "inferior" ? 1 : -1) };
    }
    case "bar-spacing-impossible":
    case "bar-spacing": {
      const n = barras.reduce((t, b) => t + b.n, 0);
      const mayor = Math.max(...barras.map((b) => b.diametro));
      if (cara === "superior" && n > 1 && enLaCapa(g, a, barras)) {
        d.bloque("Separación entre las barras, repartidas en la capa");
        d.dato("i", "i", g.bf, "mm", { que: "Intereje de las viguetas" });
        d.paso("s", "s", `i/${n} - ${mayor}`, "mm", { que: `Con ${n} barras por vigueta` });
      } else {
        const cs = [barras.flatMap((b) => Array.from({ length: b.n }, () => b.diametro)), ...barras.map((b) => Array.from({ length: b.n }, () => b.diametro))];
        const libre = g.bw - 2 * a.recubrimiento - 2 * (a.cercos?.diametro ?? 0);
        const util = (l: number[]) => Math.max(20, ...l) / ((libre - l.reduce((t, y) => t + y, 0)) / (l.length - 1));
        d.bloque("Separación libre entre las barras del nervio");
        if (que === "bar-spacing" && !(f.aprovechamiento > 0)) return { d, u: d.dato("u", "η", 0, "", { que: "Hay una sola barra por capa: no hay separación que mirar" }) };
        d.dato("bw", "b_{w}", g.bw, "mm", { que: "Ancho del nervio" });
        d.dato("r", "r", a.recubrimiento, "mm", { que: "Recubrimiento" });
        if (a.cercos) d.dato("Dw", "Ø_{w}", a.cercos.diametro, "mm", { que: "Cercos" });
        if (que === "bar-spacing-impossible") {
          const l = cs[0]!;
          d.paso("li", "b_{libre}", `bw - 2*r${a.cercos ? " - 2*Dw" : ""}`, "mm", { que: "Lo que hay para las barras" });
          d.paso("ne", "b_{nec}", `${l.join(" + ")}${l.length > 1 ? ` + ${l.length - 1}*max(20, ${mayor})` : ""}`, "mm", { que: "Lo que ocupan en una capa, con una barra o 20 mm entre ellas", articulo: `${A}§8.2` });
          return { d, u: Infinity };
        }
        const l = cs.find((y) => y.length > 1 && Math.abs(util(y) - f.aprovechamiento) < 1e-9);
        if (!l) throw new NoCuadra("la separación entre las barras no sale de ninguna de sus capas");
        d.paso("s", "s", `(bw - 2*r${a.cercos ? " - 2*Dw" : ""} - (${l.join(" + ")}))/${l.length - 1}`, "mm");
      }
      d.paso("smin", "s_{mín}", `max(20, ${mayor})`, "mm", { que: "Una barra o 20 mm", articulo: `${A}§8.2` });
      return { d, u: d.paso("u", "η", "smin/s", "", AP) };
    }
  }
  if (parte !== "cortante") return null;
  if (que === "shear" && !a.cercos) {
    const c = (["inferior", "superior"] as const).find((k) => gr.cortante[k] && f.de && gr.cortante[k]!.valor === f.de.valor && gr.cortante[k]!.s === f.de.s && gr.cortante[k]!.comb === f.de.comb && Math.abs(gr.cortante[k]!.valor / (f.fila.limitNum ?? NaN) - f.aprovechamiento) < 1e-9 && (k === "superior" || !gr.cortante.superior || gr.cortante.superior.valor !== f.de.valor || resistente(D, a, gr, res, "inferior") === f.fila.limitNum));
    if (!c) return null;
    const x = gr.cortante[c]!;
    const t = new SeccionVigueta(D, a, { gr, res }, c);
    if (t.barras.length) t.seccion();
    else {
      t.seccion({ armadura: false });
      t.d.dato("As", "A_{s}", 0, "mm²", { que: "Sin barras en la cara que tracciona" });
      t.d.dato("d", "d", t.sec.d, "mm", { que: "Canto útil" });
    }
    const limita = sinCercos(t.d, "bw", g.fck, f.fila.limitNum!, x.traccion ? { N: x.traccion, Ac: inerciaT(g, g.bf).A } : undefined);
    t.d.bloque("Comparación");
    t.d.dato("VEd", "V_{Ed}", x.valor, "kN", { que: "Cortante por vigueta, a un canto del apoyo" });
    return { d: t.d, u: t.d.paso("u", "η", "VEd/VRdc", "", AP), limita, ...deCortante(x) };
  }
  if (!a.cercos) {
    // La biela sólo se mira con cercos
    return null;
  }
  const w = a.cercos;
  if (que === "rho-w-min") {
    d.bloque("Cuantía mínima de cercos");
    d.dato("bw", "b_{w}", g.bw, "mm");
    d.dato("s", "s", w.separacion, "mm", { que: "Separación de los cercos" });
    d.paso("Asw", "A_{sw}", `2*${getBarArea(w.diametro)}`, "mm²", { que: `Ø${w.diametro}, 2 ramas` });
    d.dato("fck", "f_{ck}", g.fck, "N/mm²");
    d.dato("fyk", "f_{yk}", a.fyk, "N/mm²");
    d.paso("rw", "ρ_{w}", "Asw/(s*bw)", "", { articulo: `${A}(9.4)` });
    d.paso("rmin", "ρ_{w,mín}", "0.08*sqrt(fck)/fyk", "", { articulo: `${A}§9.2.2(5)` });
    return { d, u: d.paso("u", "η", "rmin/rw", "", AP) };
  }
  // Los cercos van con el menor de los dos cantos útiles
  const dMin = Math.min(res.vano.d, res.apoyo.d);
  const canto = () => {
    d.bloque("Sección");
    d.dato("bw", "b_{w}", g.bw, "mm", { que: "Ancho del nervio" });
    d.dato("d", "d", dMin, "mm", { que: "Canto útil, el menor de las dos caras" });
  };
  if (que === "stirrup-spacing-max") {
    canto();
    d.bloque("Separación de los cercos");
    d.dato("s", "s", w.separacion, "mm");
    d.paso("smax", "s_{máx}", "min(0.75*d, 300)", "mm", { articulo: `${A}§9.2.2(6)` });
    return { d, u: d.paso("u", "η", "s/smax", "", AP) };
  }
  if (que !== "shear" && que !== "shear-max") return null;
  const x = que === "shear" ? [gr.cortante.inferior, gr.cortante.superior].reduce((p, q) => ((q?.valor ?? 0) > (p?.valor ?? 0) ? q : p), null) : gr.enCara;
  if (!x) return null;
  const tracciona = que === "shear" && Math.max(gr.cortante.inferior?.traccion ?? 0, gr.cortante.superior?.traccion ?? 0) > 0 && f.fila.limitNum !== res.VRd;
  canto();
  s.materiales();
  d.bloque("Cortante con cercos", { nota: "El hormigón fisurado forma bielas comprimidas y los cercos las cosen. Manda la menor de las dos resistencias." });
  d.paso("z", "z", "0.9*d", "mm", { que: "Brazo mecánico", articulo: `${A}§6.2.3(1)` });
  d.dato("cot", "cot θ", tracciona ? 1 : COT_THETA_CORTANTE, "", { que: tracciona ? "Bielas a 45°: la vigueta está traccionada" : "Inclinación de las bielas: la mayor que admite el Código", articulo: `${A}§6.2.3(2)` });
  d.dato("fck", "f_{ck}", g.fck, "N/mm²");
  d.paso("nu1", "ν_{1}", "0.6*(1 - fck/250)", "", { que: "Reducción del hormigón fisurado", articulo: `${A}(6.6)` });
  const VRdm = d.paso("VRdmax", "V_{Rd,máx}", "nu1*fcd*bw*z/(cot + 1/cot)/1000", "kN", { que: "Lo que aguantan las bielas", articulo: `${A}(6.9)`, modulo: tracciona ? 1.25 * res.VRdmax : res.VRdmax });
  if (que === "shear-max") {
    d.bloque("Comparación");
    d.dato("VEd", "V_{Ed}", x.valor, "kN", { que: "En la cara del apoyo" });
    return { d, u: d.paso("u", "η", "VEd/VRdmax", "", AP), ...deCortante(x) };
  }
  d.dato("s", "s", w.separacion, "mm", { que: "Separación de los cercos" });
  d.paso("Asw", "A_{sw}", `2*${getBarArea(w.diametro)}`, "mm²", { que: `Ø${w.diametro}, 2 ramas` });
  const VRds = d.paso("VRds", "V_{Rd,s}", "Asw/s*z*fyd*cot/1000", "kN", { que: "Lo que aguantan los cercos", articulo: `${A}(6.8)`, modulo: tracciona ? res.VRds / 2 : res.VRds });
  d.paso("VRd", "V_{Rd}", "min(VRds, VRdmax)", "kN");
  d.bloque("Comparación");
  d.dato("VEd", "V_{Ed}", x.valor, "kN", { que: "Cortante por vigueta, a un canto del apoyo" });
  return { d, u: d.paso("u", "η", "VEd/VRd", "", AP), limita: VRds <= VRdm ? "los cercos" : "las bielas del hormigón", ...deCortante(x) };
}

/** La resistencia sin cercos de una cara, como la da la comprobación (para saber cuál de las dos es la fila). */
function resistente(D: DemandasViguetas, a: ArmadoViguetasObra, gr: NonNullable<OrigenVigueta["gr"]>, res: NonNullable<OrigenVigueta["res"]>, cara: "inferior" | "superior"): number {
  const g = D.seccion;
  const sec = cara === "inferior" ? res.vano : res.apoyo;
  const nada = cara === "superior" && !a.montaje && !(gr.lugar === "apoyos" && a.negativos);
  const k = Math.min(1 + Math.sqrt(200 / sec.d), 2);
  const rho = Math.min((nada ? 0 : sec.As) / (g.bw * sec.d), 0.02);
  const v = Math.max(((0.18 / 1.5) * k * Math.pow(100 * rho * g.fck, 1 / 3) * g.bw * sec.d) / 1000, ((0.051 / 1.5) * Math.pow(k, 1.5) * Math.sqrt(g.fck) * g.bw * sec.d) / 1000);
  return Math.max(0, v - (0.15 * (((gr.cortante[cara]?.traccion ?? 0) * 1000) / inerciaT(g, g.bf).A) * g.bw * sec.d) / 1000);
}

function flechaVigueta(D: DemandasViguetas, a: ArmadoViguetasObra, f: FilaViguetaHormigon): DesarrolloPano | null {
  const x = D.flechas.find((y) => y.vigueta === f.de?.vigueta && y.vano === f.de.vano);
  const o = origenDe<OrigenVigueta>(f.fila);
  if (!x || !o?.gr || !o.res) return null;
  const g = D.seccion;
  const fl = x.flecha;
  const cara = fl.voladizo ? "superior" : "inferior";
  const s = new SeccionVigueta(D, a, { gr: o.gr, res: o.res }, cara);
  const { d } = s;
  const sinBarras = !s.barras.length;
  if (sinBarras) return null;
  const mm = o.gr.luz;
  const bEff = computeBEff(g.bf, mm, 0.7, g.bw);
  const r = flechaConFactor(fl, a.phiEf, (M, phiEf) => factorFisuradaT(g, bEff, s.sec.As, s.sec.d, M, phiEf, cara));
  s.seccion({ ancho: true });
  d.bloque("Materiales");
  d.dato("fctm", "f_{ctm}", getConcrete(g.fck).fctm, "N/mm²", { que: `Tracción media del hormigón de f_{ck} = ${g.fck} N/mm²` });
  d.dato("Ec", "E_{cm}", rcElasticModulusMPa(g.fck), "N/mm²", { que: "El del cálculo" });
  d.dato("Es", "E_{s}", Es, "N/mm²");
  d.bloque("Sección sin fisurar", { nota: "El cálculo lleva la T entera, con todo el intereje; aquí trabaja el ala eficaz." });
  const I = (suf: string, b: string, que: string, modulo: number) => {
    d.paso(`y${suf}`, `y_{${suf}}`, `(${b}*hf^2/2 + bw*(h - hf)*(h + hf)/2)/(${b}*hf + bw*(h - hf))`, "mm");
    d.paso(`I${suf}`, `I_{${suf}}`, `${b}*hf^3/12 + ${b}*hf*(y${suf} - hf/2)^2 + bw*(h - hf)^3/12 + bw*(h - hf)*((h + hf)/2 - y${suf})^2`, "mm⁴", { que, modulo });
  };
  I("cal", "i", "Inercia de la T del cálculo", inerciaT(g, g.bf).I);
  I("ef", "bf", "Inercia con el ala eficaz", inerciaT(g, bEff).I);
  d.paso("Mcr", "M_{f}", `fctm*Ief/${cara === "inferior" ? "(h - yef)" : "yef"}/1000000`, "kN·m", { que: "Momento que fisura la sección" });
  const ancho = cara === "inferior" ? "bf" : "bw";
  const factor = (titulo: string, suf: string, M: number, phi: number, k: number, que: string) => {
    const c = factorFisuradaT(g, bEff, s.sec.As, s.sec.d, M, phi, cara);
    d.bloque(titulo);
    d.dato(`M${suf}`, `M_{${suf}}`, M, "kN·m", { que });
    d.dato(`f${suf}`, "φ_{ef}", phi, "", { que: phi ? "Fluencia" : "Fluencia: ninguna, es instantánea" });
    if (c.zeta === 0) return void d.paso(`k${suf}`, `k_{${suf}}`, `(1 + f${suf})*Ical/Ief`, "", { que: "No fisura", modulo: k });
    d.paso(`n${suf}`, "n", `Es*(1 + f${suf})/Ec`, "", { que: "Coeficiente de equivalencia, con la fluencia" });
    d.paso(`x${suf}`, "x", `(sqrt((n${suf}*As)^2 + 2*${ancho}*n${suf}*As*d) - n${suf}*As)/${ancho}`, "mm", { que: "Fibra neutra de la sección fisurada" });
    let inercia = `${ancho}*x${suf}^3/3`;
    if (cara === "inferior" && d.valor(`x${suf}`) > g.hf) {
      d.paso(`x${suf}`, "x", `(sqrt(((bf - bw)*hf + n${suf}*As)^2 + 2*bw*((bf - bw)*hf^2/2 + n${suf}*As*d)) - ((bf - bw)*hf + n${suf}*As))/bw`, "mm", { que: "Sale de la capa: comprime también el nervio" });
      inercia = `(bf*x${suf}^3 - (bf - bw)*(x${suf} - hf)^3)/3`;
    }
    d.paso(`I${suf}`, "I_{f}", `${inercia} + n${suf}*As*(d - x${suf})^2`, "mm⁴", { que: "Inercia de la sección fisurada" });
    d.paso(`g${suf}`, "ζ", `1 - 0.5*(Mcr/M${suf})^2`, "", { que: "Cuánto cuenta la sección fisurada", articulo: `${A}(7.19)`, modulo: c.zeta });
    d.paso(`k${suf}`, `k_{${suf}}`, `(1 + f${suf})*Ical*(g${suf}/I${suf} + (1 - g${suf})/Ief)`, "", { que: "Por lo que se multiplica la flecha elástica", articulo: `${A}(7.18)`, modulo: k });
  };
  return cerrarFlecha(d, fl, r, f.id === "flecha-activa", a.phiEf, a.flechaActiva, factor, f.de!);
}

/** Los factores que hacen falta y la comparación con el límite. */
function cerrarFlecha(d: Desarrollo, fl: FlechaVano, r: FlechaComprobada, activa: boolean, phiEf: number, den: number, factor: (titulo: string, suf: string, M: number, phi: number, k: number, que: string) => void, punto: Partial<PuntoVigueta>): DesarrolloPano | null {
  const mayor = (l: readonly { momento: number }[]) => l.reduce((m, x) => Math.max(m, x.momento), 0);
  factor(activa ? "A plazo infinito: fisuración y fluencia" : "Fisuración y fluencia", "dif", mayor(fl.cuasipermanente), Math.max(0, phiEf), r.kDiferida, "El mayor momento del vano en las casi permanentes");
  if (!Number.isFinite((activa ? r.activa : r.total).valor)) return null;
  if (activa) {
    factor("Instantánea: sólo la fisuración", "inst", mayor(fl.caracteristica), 0, r.kInstantanea, "El mayor momento del vano en las características");
    if (fl.pesoPropio) factor("Instantánea del peso propio", "pp", fl.pesoPropio.momento, 0, r.kPesoPropio, "El mayor momento del vano con el peso propio solo");
  }
  const u = compararFlecha(d, fl, r, activa, activa ? den : FLECHA_TOTAL);
  return u === null ? null : { d, u, punto };
}

// ─── Chapa colaborante ──────────────────────────────────────────────────────────────────────────

const barrasCada = (b: BarrasCada) => `Ø${b.diametro} cada ${b.separacion} mm`;

export function desarrolloChapa(D: DemandasChapa, a: ArmadoChapaObra, f: FilaChapa): DesarrolloPano | null {
  const g = D.seccion;
  const c = g.ficha;
  const d = new Desarrollo();
  const [ap, dp] = [(c.area * g.b) / 1000, cantoUtilChapa(g)];
  const franja = () => {
    if (!d.tiene("b")) d.dato("b", "b", g.b, "mm", { que: "Ancho de la franja que se comprueba" });
  };
  const seccion = () => {
    d.bloque(`Losa mixta con chapa ${g.perfil} de ${String(g.espesor).replace(".", ",")} mm`, { nota: `Los datos de la chapa son los de ${c.fuente}.` });
    franja();
    d.dato("h", "h", g.h, "mm", { que: "Canto del forjado" });
    d.dato("e", "e", c.centro, "mm", { que: "Centro de gravedad de la chapa, desde abajo" });
    d.paso("dp", "d_{p}", "h - e", "mm", { que: "Canto útil de la chapa", modulo: dp });
    d.dato("a1", "a_{p}", c.area, "mm²/m", { que: "Área útil de la chapa" });
    d.paso("Ap", "A_{p}", "a1*b/1000", "mm²", { que: "La de la franja", modulo: ap });
  };
  const nervios = () => {
    franja();
    d.dato("bn", "b_{0}", c.nervio, "mm", { que: "Menor ancho de un nervio" });
    d.dato("pn", "p", c.paso, "mm", { que: "Paso entre nervios" });
    d.paso("bw", "b_{w}", "b*bn/pn", "mm", { que: "Lo que suman los nervios de la franja", modulo: nerviosChapa(g) });
  };
  const hormigon = () => {
    d.dato("fck", "f_{ck}", g.fck, "N/mm²", { que: "Hormigón" });
    d.paso("fcd", "0,85·f_{cd}", `0.85*fck/${GAMMAS_CHAPA.hormigon}`, "N/mm²");
  };
  const arriba = (lugar: "apoyos" | "centro") => {
    const n = lugar === "apoyos" ? a.negativos : undefined;
    const x = negativoChapa(g, a, lugar);
    d.bloque("Sección, con los nervios comprimidos", { nota: "La chapa no se cuenta a compresión." });
    d.dato("h", "h", g.h, "mm", { que: "Canto del forjado" });
    d.dato("r", "r", a.recubrimiento, "mm", { que: "Recubrimiento" });
    nervios();
    d.paso("Am", "a_{malla}", `pi*${a.malla.diametro}^2/4*1000/${a.malla.separacion}`, "mm²/m", { que: `Malla, ${barrasCada(a.malla)}`, modulo: areaCada(a.malla) });
    if (n) d.paso("An", "a_{neg}", `pi*${n.diametro}^2/4*1000/${n.separacion}`, "mm²/m", { que: `Negativos, ${barrasCada(n)}`, modulo: areaCada(n) });
    d.paso("As", "A_{s}", n ? "(Am + An)*b/1000" : "Am*b/1000", "mm²", { que: "Armadura de arriba, en la franja", modulo: x.As });
    d.paso("d", "d", n ? `h - r - ${a.malla.diametro} - ${n.diametro}/2` : `h - r - ${a.malla.diametro}/2`, "mm", { que: n ? "Canto útil: las barras van debajo de la malla" : "Canto útil", modulo: x.d });
    return x;
  };
  switch (f.id) {
    case "obra/voladizo":
    case "obra/flexion":
    case "obra/flecha": {
      const voladizo = f.id === "obra/voladizo";
      const v = D.mayores.find((x) => x.voladizo === voladizo);
      if (!v) return null;
      d.bloque("Mientras se hormigona", { nota: "La chapa sola hace de encofrado: lleva el hormigón fresco y a quien lo vierte. Cada trozo entre apoyos se mira como si acabara en ellos." });
      franja();
      d.dato("L", "L", v.luz, "m", { que: voladizo ? "Vuelo" : "Luz del vano" });
      if (!voladizo) d.paso("l", "l", `L/(${a.puntales} + 1)`, "m", { que: a.puntales ? `Entre puntales, con ${a.puntales} por vano` : "Sin puntales, el vano entero" });
      d.dato("pp", "p_{p}", g.pp, "kN/m²", { que: "Peso del forjado" });
      if (f.id === "obra/flecha") {
        d.dato("Ip", "I_{p}", c.inercia, "cm⁴/m", { que: "Inercia de la chapa" });
        d.dato("Ea", "E_{a}", 210000, "N/mm²");
        d.paso("de", "δ", "5/384*(pp*b/1000)*(1000*l)^4/(Ea*Ip*10^4*b/1000)", "mm", { que: "Con el hormigón fresco" });
        d.paso("adm", "δ_{adm}", `min(1000*l/${FLECHA_OBRA.denominador}, ${FLECHA_OBRA.maxima})`, "mm", { que: "La de las tablas del fabricante, más estricta que la del Código", articulo: `${M30}§9.6` });
        return { d, u: d.paso("u", "η", "de/adm", "", AP) };
      }
      d.paso("q", "q", `(1.35*pp + 1.5*${CARGA_EJECUCION})*b/1000`, "kN/m", { que: `Con ${String(CARGA_EJECUCION).replace(".", ",")} kN/m² de gente y medios` });
      d.paso("M", "M_{Ed}", voladizo ? "q*L^2/2" : "q*l^2/8", "kN·m");
      d.bloque("Lo que aguanta la chapa");
      d.dato("Wp", "W_{p}", c.modulo, "cm³/m", { que: "Módulo eficaz de la chapa" });
      d.dato("fyp", "f_{yp}", g.fyp, "N/mm²");
      d.paso("MRd", "M_{Rd}", `Wp*b/1000*fyp/${GAMMAS_CHAPA.chapa}/1000`, "kN·m", { articulo: "EN 1993-1-3 §6.1.4" });
      return { d, u: d.paso("u", "η", "M/MRd", "", AP) };
    }
    case "flexion": {
      seccion();
      d.dato("hc", "h_{c}", g.hc, "mm", { que: "Hormigón sobre la chapa" });
      d.bloque("Materiales");
      hormigon();
      d.dato("fyp", "f_{yp}", g.fyp, "N/mm²", { que: "Acero de la chapa" });
      d.bloque("Lo que aguanta la losa mixta", { nota: "La chapa plastificada tira de abajo y el hormigón empuja arriba." });
      d.paso("Np", "N_{p}", `Ap*fyp/${GAMMAS_CHAPA.chapa}/1000`, "kN", { que: "Lo que tira la chapa" });
      d.paso("Nc", "N_{cf}", "fcd*b*hc/1000", "kN", { que: "Lo que puede empujar el hormigón de encima" });
      const manda = d.valor("Np") > d.valor("Nc");
      if (manda) d.paso("MRd", "M_{Rd}", "Nc*(dp - hc/2)/1000", "kN·m", { que: "El hormigón no llega a equilibrar toda la chapa", articulo: `${M30}§9.7.2(6)`, modulo: momentoPositivoChapa(g) });
      else {
        d.paso("x", "x", "1000*Np/(fcd*b)", "mm", { que: "Hormigón comprimido" });
        d.paso("MRd", "M_{Rd}", "Np*(dp - x/2)/1000", "kN·m", { articulo: `${M30}§9.7.2(5)`, modulo: momentoPositivoChapa(g) });
      }
      d.bloque("Comparación");
      d.dato("M", "M_{Ed}", D.positivo!.valor, "kN·m", { que: "En la franja" });
      return { d, u: d.paso("u", "η", "M/MRd", "", AP), limita: manda ? "el hormigón de encima de la chapa" : "la chapa", ...deMomento(D.positivo) };
    }
    case "rasante": {
      const p = f.de as PuntoRasante;
      seccion();
      d.bloque("Rasante entre la chapa y el hormigón", { nota: "Si la chapa resbala dentro del hormigón, deja de ser su armadura. Los coeficientes m y k salen de ensayos." });
      d.dato("m", "m", c.m!, "N/mm²", c.deducidos ? { nota: "Deducidos de las tablas de carga del fabricante: confírmelos con él" } : {});
      d.dato("k", "k", c.k!, "N/mm²");
      d.dato("Ls", "L_{s}", p.Ls, "m", { que: "Luz de cortante: el mayor momento entre el mayor cortante, y al menos un cuarto de la luz", articulo: `${M30}§9.7.3(5)` });
      d.paso("VRd", "V_{l,Rd}", `max(0, b*dp*(m*Ap/(b*1000*Ls) + k)/${GAMMAS_CHAPA.rasante}/1000)`, "kN", { articulo: `${M30}(9.7)`, modulo: rasanteChapa(g, p.Ls)! });
      d.bloque("Comparación");
      d.dato("V", "V_{Ed}", p.valor, "kN", { que: "En la franja" });
      return { d, u: d.paso("u", "η", "V/VRd", "", AP), ...deCortante(p) };
    }
    case "cortante/shear": {
      const p = f.de as PuntoRasante;
      seccion();
      nervios();
      d.paso("As", "A_{s}", "Ap", "mm²", { que: "La chapa hace de armadura" });
      d.paso("d", "d", "dp", "mm");
      const limita = sinCercos(d, "bw", g.fck, f.fila.limitNum!);
      d.bloque("Comparación");
      d.dato("V", "V_{Ed}", p.valor, "kN", { que: "En la franja" });
      return { d, u: d.paso("u", "η", "V/VRdc", "", AP), limita, ...deCortante(p) };
    }
    case "negativos/bending":
    case "malla/bending": {
      const lugar = f.id === "malla/bending" ? "centro" : "apoyos";
      const p = D.negativo[lugar]!;
      const x = arriba(lugar);
      d.bloque("Materiales");
      hormigon();
      d.dato("fyk", "f_{yk}", a.fyk, "N/mm²", { que: "Acero de las armaduras" });
      d.bloque("Lo que aguanta la sección");
      d.paso("x", "x", `min(As*fyk/${GAMMAS_CHAPA.barras}/(fcd*bw), 0.45*d)`, "mm", { que: "Hormigón comprimido, abajo" });
      d.paso("MRd", "M_{Rd}", "fcd*bw*x*(d - x/2)/1000000", "kN·m", { articulo: `${M30}§9.7.2(7)`, modulo: x.MRd });
      d.bloque("Comparación");
      d.dato("M", "M_{Ed}", p.valor, "kN·m", { que: "Momento negativo en la franja" });
      return { d, u: d.paso("u", "η", "M/MRd", "", AP), limita: d.valor("x") >= 0.45 * d.valor("d") ? "el hormigón de los nervios" : "la armadura de arriba", ...deMomento(p, -1) };
    }
    case "cortante/apoyos": {
      const p = D.cortanteNegativo!;
      arriba("apoyos");
      const limita = sinCercos(d, "bw", g.fck, f.fila.limitNum!);
      d.bloque("Comparación");
      d.dato("V", "V_{Ed}", p.valor, "kN", { que: "En la franja" });
      return { d, u: d.paso("u", "η", "V/VRdc", "", AP), limita, ...deCortante(p) };
    }
    case "negativos/cracking": {
      const p = D.cpNegativo!;
      const x = arriba("apoyos");
      const m = getConcrete(g.fck);
      d.bloque("Materiales");
      d.dato("fctm", "f_{ctm}", m.fctm, "N/mm²", { que: `Tracción media del hormigón de f_{ck} = ${g.fck} N/mm²` });
      d.dato("Ecm", "E_{cm}", m.Ecm * 1000, "N/mm²");
      d.dato("Es", "E_{s}", Es, "N/mm²");
      d.paso("n0", "n", "Es/Ecm", "", { que: "Coeficiente de equivalencia" });
      d.dato("Ms", "M_{cp}", p.valor, "kN·m", { que: "Momento en la combinación casi permanente" });
      anchoFisura(d, "bw", "bw", x.diametro, "El mayor de la cara", fisuraSuperior({ bf: g.b, hf: g.hc, bw: nerviosChapa(g), h: g.h, fck: g.fck }, a.recubrimiento, x.As, x.d, x.diametro, p.valor, x.ejes), barrasSeparadas(x.ejes, a.recubrimiento, x.diametro));
      d.dato("wmax", "w_{máx}", wkMax[a.exposicion] ?? 0.3, "mm", { que: `Clase de exposición ${a.exposicion}`, articulo: `${A}tabla 7.1` });
      return { d, u: d.paso("u", "η", "wk/wmax", "", AP), ...deMomento(p, -1) };
    }
    case "malla/minima":
      d.bloque("Malla mínima en cada dirección");
      d.paso("Am", "a_{malla}", `pi*${a.malla.diametro}^2/4*1000/${a.malla.separacion}`, "mm²/m", { que: barrasCada(a.malla) });
      d.dato("Amin", "a_{mín}", 80, "mm²/m", { articulo: `${M30}§9.2.1(4)` });
      return { d, u: d.paso("u", "η", "Amin/Am", "", AP) };
    case "malla/separacion":
      d.bloque("Separación de la malla");
      d.dato("s", "s", a.malla.separacion, "mm");
      d.dato("h", "h", g.h, "mm", { que: "Canto del forjado" });
      d.paso("smax", "s_{máx}", "min(2*h, 350)", "mm", { articulo: `${M30}§9.2.1(5)` });
      return { d, u: d.paso("u", "η", "s/smax", "", AP) };
    case "negativos/minima":
      d.bloque("Armadura mínima sobre los apoyos", { nota: "Para que las fisuras de encima de las vigas se repartan." });
      d.paso("Am", "a_{malla}", `pi*${a.malla.diametro}^2/4*1000/${a.malla.separacion}`, "mm²/m", { que: `Malla, ${barrasCada(a.malla)}` });
      if (a.negativos) d.paso("An", "a_{neg}", `pi*${a.negativos.diametro}^2/4*1000/${a.negativos.separacion}`, "mm²/m", { que: `Negativos, ${barrasCada(a.negativos)}` });
      d.dato("hc", "h_{c}", g.hc, "mm", { que: "Hormigón sobre la chapa" });
      d.paso("Amin", "a_{mín}", `${a.puntales ? 0.004 : 0.002}*hc*1000`, "mm²/m", { que: a.puntales ? "El 0,4 %: se hormigona con puntales" : "El 0,2 %: se hormigona sin puntales", articulo: `${M30}§9.8.1(2)` });
      return { d, u: d.paso("u", "η", a.negativos ? "Amin/(Am + An)" : "Amin/Am", "", AP) };
    case "flecha-total":
    case "flecha-activa":
      return flechaChapa(D, a, f);
  }
  return null;
}

function flechaChapa(D: DemandasChapa, a: ArmadoChapaObra, f: FilaChapa): DesarrolloPano | null {
  const g = D.seccion;
  const c = g.ficha;
  const x = D.flechas.find((y) => y.vigueta === f.de?.vigueta && y.vano === f.de.vano);
  if (!x || x.flecha.voladizo) return null;
  const d = new Desarrollo();
  const pp = x.flecha.pesoPropio;
  const aparte = !a.puntales;
  const sin = (l: FlechaVano["caracteristica"]) => (aparte && pp ? l.map((y) => ({ ...y, relativa: y.relativa.map((v, i) => v - pp.relativa[i]!) })) : l);
  const suya: FlechaVano = { ...x.flecha, cuasipermanente: sin(x.flecha.cuasipermanente), caracteristica: sin(x.flecha.caracteristica), pesoPropio: aparte ? null : pp };
  const bw = g.b * (1 - c.hueco / c.alto);
  const T = inerciaT({ hf: g.hc, bw, h: g.h }, g.b);
  const EIt = rcElasticModulusMPa(g.fck) * T.I;
  const r = flechaConFactor(suya, a.phiEf, (_M, phiEf) => ({ k: EIt / rigidezChapa(g, phiEf), zeta: 1 }));
  d.bloque(`Losa mixta con chapa ${g.perfil} de ${String(g.espesor).replace(".", ",")} mm`, aparte && pp ? { nota: "Se hormigona sin puntales: la flecha del peso propio se la queda la chapa al hormigonar, que tiene su límite aparte, y aquí ya va descontada." } : {});
  d.dato("b", "b", g.b, "mm", { que: "Ancho de la franja que se comprueba" });
  d.dato("h", "h", g.h, "mm", { que: "Canto del forjado" });
  d.dato("hc", "h_{c}", g.hc, "mm", { que: "Hormigón sobre la chapa" });
  d.dato("dp", "d_{p}", cantoUtilChapa(g), "mm", { que: "Canto útil de la chapa" });
  d.paso("Ap", "A_{p}", `${c.area}*b/1000`, "mm²", { que: "Área útil de la chapa" });
  d.dato("Ip", "I_{p}", c.inercia, "cm⁴/m", { que: "Inercia de la chapa" });
  d.dato("Ec", "E_{cm}", rcElasticModulusMPa(g.fck), "N/mm²", { que: "El del cálculo" });
  d.dato("Ea", "E_{a}", 210000, "N/mm²", { que: "El de la chapa" });
  d.dato("Ical", "I_{cal}", T.I, "mm⁴", { que: "Inercia de la franja en el cálculo, sin fisurar" });
  const factor = (titulo: string, suf: string, _M: number, phi: number, k: number) => {
    d.bloque(titulo, { nota: "Con el hormigón de abajo fisurado: trabajan el de encima y la chapa." });
    d.dato(`f${suf}`, "φ_{ef}", phi, "", { que: phi ? "Fluencia" : "Fluencia: ninguna, es instantánea" });
    d.paso(`n${suf}`, "n", `Ea*(1 + f${suf})/Ec`, "", { que: "Coeficiente de equivalencia, con la fluencia" });
    d.paso(`x${suf}`, "x", `(sqrt((n${suf}*Ap)^2 + 2*b*n${suf}*Ap*dp) - n${suf}*Ap)/b`, "mm", { que: "Fibra neutra" });
    let Ic = `b*x${suf}^3/3`;
    if (d.valor(`x${suf}`) > g.hc) {
      d.paso(`x${suf}`, "x", `(n${suf}*Ap*dp + b*hc^2/2)/(b*hc + n${suf}*Ap)`, "mm", { que: "Baja de la chapa: el hormigón de los nervios no se cuenta" });
      Ic = `b*hc^3/12 + b*hc*(x${suf} - hc/2)^2`;
    }
    d.paso(`I${suf}`, "I_{f}", `${Ic} + n${suf}*(Ap*(dp - x${suf})^2 + Ip*10^4*b/1000)`, "mm⁴", { que: "Inercia de la sección fisurada" });
    d.paso(`k${suf}`, `k_{${suf}}`, `(1 + f${suf})*Ical/I${suf}`, "", { que: "Por lo que se multiplica la flecha elástica", modulo: k });
  };
  return cerrarFlecha(d, suya, r, f.id === "flecha-activa", a.phiEf, a.flechaActiva, factor, f.de ?? {});
}
