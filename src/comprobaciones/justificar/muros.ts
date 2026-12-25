/**
 * JU5 (`docs/fem3d/justificacion.md` §10): el desarrollo de las comprobaciones de un muro de hormigón: sus franjas de 1 m,
 * los machones, los dinteles y las reglas de armado. Cada fila trae con qué se ha sacado (`OrigenMuro`).
 *
 * Una franja se comprueba como una sección de 1 m: su momento es el de Wood y Armer de los momentos del muro en la
 * estación, y su axil, el de la misma combinación.
 */
import { COT_THETA_CORTANTE, GAMMA_S } from "../concreta/data/factors.ts";
import { Es, getConcrete, getFyd } from "../concreta/data/materials.ts";
import { getBarArea } from "../concreta/data/rebar.ts";
import { fctmAdherencia } from "../concreta/lib/calculations/rcSlabs.ts";
import { textoBarrasMuro, textoHorquillas, type CaraMuro, type DireccionMuro } from "../armadoMuros.ts";
import {
  CANTO_MACHON, CUANTIA_VERTICAL, CUANTIA_VERTICAL_MAXIMA, cuantiaHorizontal, ESPESOR_EFICAZ_HORIZONTAL, HORQUILLAS_M2, MALLA_GRAN_CANTO, MALLA_GRAN_CANTO_MINIMA, momentoSeccion, motivoHorquillas, PARTE_MINIMA_CARA, recubrimientoCara,
  type ArmadoMuroObra, type CaraFranja, type FilaMuro, type OrigenMuro, type SeccionFranjaMuro,
} from "../comprobar/muros.ts";
import type { DemandasMuro } from "../demandas/muros.ts";
import type { DemandasVano, DemandasViga, ExtremoViga } from "../demandas/vigas.ts";
import { origenDe } from "../origenFila.ts";
import { cercosBordeMaximos } from "../sismoArmado.ts";
import type { FilaViga } from "../comprobar/vigas.ts";
import { Desarrollo, NoCuadra } from "./desarrollo.ts";
import { anchoFisura } from "./losas.ts";
import { bloqueAgotamiento } from "./seccionAgotada.ts";
import { desarrolloViga } from "./vigas.ts";
import { momentoWoodArmer } from "./woodArmer.ts";

const A = "CE Anejo 19 ";
const NCSE = "NCSE-02, art. 4.5.5";
const uso = { que: "Aprovechamiento" };
/** Lo que se separan la integración del módulo y la del estado de agotamiento que se enseña. */
const NUMERICA = 3e-3;

/** Los esfuerzos de una estación de una franja en una combinación: la parte estática y la amplitud del sismo de [mx, my, mxy] y de n. */
export interface EstacionLeida {
  comb: string;
  m: { estatica: readonly number[]; sismo: readonly number[] };
  n: { estatica: number; sismo: number };
}
/** `comb` null: la casi permanente que da el mayor momento de la cara. */
export type LeerFranja = (franja: string, indice: number, comb: string | null, cara: CaraMuro, valor: number) => EstacionLeida | null;

/** De dónde salen los esfuerzos de la fila, para su desglose por hipótesis. */
export type DeMuro =
  | { que: "franja"; franja: string; indice: number; comb: string; cortante: boolean }
  | { que: "machon"; id: string; z: number; comb: string; columnas: number[] }
  | { que: "dintel"; id: string; donde: "inicio" | "centro" | "fin"; comb: string; columnas: number[] };

export interface DesarrolloMuro {
  d: Desarrollo;
  u: number;
  limita?: string;
  de?: DeMuro;
}

const areaCara = (x: { n: number; diametro: number }) => `${x.n}*${getBarArea(x.diametro)}`;
const otra = (c: CaraMuro): CaraMuro => (c === "izquierda" ? "derecha" : "izquierda");

/** El desarrollo de una fila de `comprobarMuro` (`D`, ya con sus reglas de pantalla: `comoPantalla`); null si no lo tiene. */
export function desarrolloMuro(D: DemandasMuro, a: ArmadoMuroObra, f: FilaMuro, leer: LeerFranja): DesarrolloMuro | null {
  const o = origenDe<OrigenMuro>(f.fila);
  if (!o) return regla(D, a, f);
  const s = new Muro(D, a);
  const { d } = s;
  switch (o.que) {
    case "flexion":
    case "pandeo":
      return s.flexion(o, leer);
    case "cortante":
      return s.cortante(o, f.comb);
    case "fisuracion":
      return s.fisuracion(o, leer);
    case "as-max":
      d.bloque("Armadura vertical máxima");
      s.espesor();
      d.dato("As", "A_{s}", o.As, "mm²/m", { que: "La mayor de las dos caras juntas, con los refuerzos" });
      d.paso("m", "A_{s,máx}", `${CUANTIA_VERTICAL_MAXIMA}*1000*t`, "mm²/m", { articulo: `${A}§9.6.2(1)` });
      return { d, u: d.paso("u", "η", "As/m", "", uso) };
    case "capas":
      d.bloque("Las cuatro capas de las parrillas, en el espesor", { nota: "En cada cara, la horizontal por fuera y la vertical por dentro." });
      s.espesor();
      d.paso("r", "Σr", `${o.r.izquierda} + ${o.r.derecha}`, "mm", { que: "Los recubrimientos de las dos caras" });
      d.paso("S", "ΣØ", o.k.diametros.join(" + "), "mm", { que: "Las barras más gruesas de cada capa" });
      d.dato("l", "l", o.k.libreMinima, "mm", { que: "Lo que tiene que quedar libre entre las dos capas de dentro: una barra o 20 mm", articulo: `${A}§8.2(2)` });
      d.paso("H", "t_{nec}", "r + S + l", "mm", { modulo: o.k.necesario });
      return { d, u: d.paso("u", "η", "H/t", "", uso) };
    case "libre": {
      const { base, refuerzos } = o.capa;
      const r = refuerzos.find((x) => x.indice === o.sp.refuerzo)?.barras;
      const g = Math.max(base.diametro, r?.diametro ?? 0);
      d.bloque("Distancia libre entre las barras de una capa");
      d.dato("s1", "s_{base}", base.separacion, "mm", { que: `La base, Ø${base.diametro}` });
      if (r) d.dato("s2", "s_{ref}", r.separacion, "mm", { que: `El refuerzo ${o.sp.refuerzo + 1}, Ø${r.diametro}, intercalado` });
      d.paso("l", "s", r ? `1/(1/s1 + 1/s2) - ${g}` : `s1 - ${g}`, "mm", { que: "Lo que queda libre entre dos barras", modulo: o.sp.libre });
      d.paso("m", "s_{mín}", `max(20, ${g})`, "mm", { que: "Una barra o 20 mm", articulo: `${A}§8.2(2)` });
      return { d, u: Number.isFinite(o.sp.aprovechamiento) ? d.paso("u", "η", "m/l", "", uso) : Infinity };
    }
    case "machon":
      return s.machon(o);
    case "machon-cortante":
      return s.machonCortante(o);
    case "dintel":
      return dintel(D, a, f, o);
    case "gran-canto":
      return s.granCanto(o, f);
    case "malla":
      d.bloque("Malla mínima del alma", { nota: "Un dintel con la luz menor que tres cantos no trabaja como una viga: el Código le pide una malla en las dos caras." });
      s.espesor();
      d.dato("As", "A_{s}", o.As, "mm²/m", { que: "La parrilla del muro en esa cara y dirección, en el centro del dintel" });
      d.paso("m", "A_{s,mín}", `max(${MALLA_GRAN_CANTO}*1000*t, ${MALLA_GRAN_CANTO_MINIMA})`, "mm²/m", { articulo: `${A}§9.7(1)` });
      return { d, u: d.paso("u", "η", "m/As", "", uso) };
  }
}

type OrigenDe<Q extends OrigenMuro["que"]> = Extract<OrigenMuro, { que: Q }>;

class Muro {
  readonly d = new Desarrollo();
  readonly t: number;
  readonly fck: number;
  readonly D: DemandasMuro;
  readonly a: ArmadoMuroObra;
  constructor(D: DemandasMuro, a: ArmadoMuroObra) {
    [this.D, this.a, this.t] = [D, a, D.espesor * 1000];
    this.fck = D.material.tipo === "hormigon" ? D.material.fck : NaN;
  }

  espesor(): void {
    this.d.dato("t", "t", this.t, "mm", { que: "Espesor del muro" });
  }
  materiales(acero = true): void {
    const { d } = this;
    d.bloque("Materiales");
    d.dato("fck", "f_{ck}", this.fck, "N/mm²", { que: "Hormigón" });
    d.dato("fcd", "f_{cd}", getConcrete(this.fck).fcd, "N/mm²", { que: "Con γ_{c} = 1,5" });
    if (!acero) return;
    d.dato("fyk", "f_{yk}", this.a.fyk, "N/mm²", { que: "Acero de las armaduras" });
    d.dato("gs", "γ_{s}", GAMMA_S);
    d.paso("fyd", "f_{yd}", "fyk/gs", "N/mm²", { modulo: getFyd(this.a.fyk) });
  }
  private recubrimiento(c: CaraMuro): number {
    return recubrimientoCara(this.a, c, this.D.tierras);
  }
  private barras(dir: DireccionMuro, c: CaraMuro, x: CaraFranja): string {
    return `${textoBarrasMuro(this.a[dir][c])}${x.refuerzos.map((i) => ` + R${i + 1} ${textoBarrasMuro(this.a.refuerzos![i]!.barras)}`).join("")}`;
  }
  /** La armadura de una cara y su canto útil, en 1 m. Deja `As<k>` y `d<k>`. */
  private cara(dir: DireccionMuro, c: CaraMuro, x: CaraFranja, k = "", canto?: number): void {
    const { d, a } = this;
    const nom = (s: string, sub = "") => (k ? `${s}${sub ? `_{${sub}}` : ""}′` : sub ? `${s}_{${sub}}` : s);
    const base = a[dir][c];
    if (x.refuerzos.length) d.dato(`As${k}`, nom("A", "s"), x.As, "mm²/m", { que: `Armadura ${dir} de la cara ${c}: ${this.barras(dir, c, x)}` });
    else d.paso(`As${k}`, nom("A", "s"), `1000/${base.separacion}*pi*${base.diametro}^2/4`, "mm²/m", { que: `Armadura ${dir} de la cara ${c}: ${this.barras(dir, c, x)}`, modulo: x.As });
    const fuera = dir === "vertical" ? ` - ${a.horizontal[c].diametro}` : "";
    d.paso(`d${k}`, nom("d"), `t - ${this.recubrimiento(c)}${fuera} - ${x.diametro}/2`, "mm", { que: `Su canto útil, desde la otra cara${fuera ? ": la horizontal va por fuera" : ""}`, ...(canto !== undefined ? { modulo: canto } : {}) });
  }
  /** El momento de la cara en la estación, por Wood y Armer. Deja `m` y, si hay, `n`. Devuelve la combinación. */
  private momento(franja: string, indice: number, comb: string | null, cara: CaraMuro, valor: number, n: number | null, leer: LeerFranja): string | null {
    const { d } = this;
    const x = leer(franja, indice, comb, cara, valor);
    const vertical = franja.includes(":V");
    d.bloque("Momento solicitado", x ? { nota: `El muro trabaja en dos direcciones y su armadura va en dos: a la ${vertical ? "vertical" : "horizontal"} se le suma lo que retuerce el muro (Wood y Armer).${x.m.sismo.some(Boolean) ? " Con el sismo, cada momento lleva el signo que da el peor resultado." : ""}` } : {});
    if (x) {
      momentoWoodArmer(d, x.m.estatica, x.m.sismo, cara === "izquierda" ? 1 : -1, valor, { mx: `Flexión ${vertical ? "vertical" : "horizontal"}, por metro; positiva, tracciona la cara izquierda`, mxy: "Torsión del muro", cara, pieza: `de la cara ${cara}` });
      if (n !== null) {
        const p = x.n.sismo ? [x.n.estatica + Math.abs(x.n.sismo), x.n.estatica - Math.abs(x.n.sismo)] : [x.n.estatica];
        if (!p.some((y) => Math.abs(y - n) <= 1e-9 * Math.max(1, Math.abs(n)))) throw new NoCuadra(`el axil de la estación no es ${n} kN/m`);
      }
    } else d.dato("m", "m_{Ed}", valor, "kN·m/m", { que: `Momento de dimensionado de la cara ${cara}` });
    return x?.comb ?? comb;
  }

  /** El agotamiento de la sección de 1 m con el axil N (kN/m, compresión positiva). Deja `MRd`. */
  private agotamiento(o: SeccionFranjaMuro, N: number, MRd: number): void {
    const { d } = this;
    const { seccion: s } = o;
    const m = getConcrete(this.fck);
    const R = bloqueAgotamiento(d, { b: 1000, h: s.h, fcd: m.fcd, fyd: getFyd(this.a.fyk), epsC2: m.eps_c2, epsCu: m.eps_cu, nExp: m.n, barras: [{ v: s.h / 2 - s.yTens, w: 0, area: s.AsTens }, { v: s.h / 2 - s.yComp, w: 0, area: s.AsComp }] }, N, 1, 0, { por: "/m", nombres: [`Cara ${o.cara}`, `Cara ${otra(o.cara)}`], dibujo: false });
    if (Math.abs(R - MRd) > NUMERICA * R + 0.01) throw new NoCuadra(`el momento de la sección es ${R} y la comprobación toma ${MRd}`);
    d.dato("MRd", "M_{Rd}", MRd, "kN·m/m", { que: "El de la comprobación" });
  }

  flexion(o: OrigenDe<"flexion"> | OrigenDe<"pandeo">, leer: LeerFranja): DesarrolloMuro {
    const { d, a } = this;
    const N = -o.p.n;
    d.bloque("Sección de 1 m de muro");
    this.espesor();
    this.cara(o.direccion, o.cara, o.tension);
    this.cara(o.direccion, otra(o.cara), o.comp, "c");
    this.materiales();
    this.momento(o.franja, o.indice, o.p.comb, o.cara, o.p.m, o.p.n, leer);
    d.dato("N", "N_{Ed}", N, "kN/m", { que: N >= 0 ? "Compresión en la misma combinación" : "Tracción en la misma combinación, negativa" });
    const de: DeMuro = { que: "franja", franja: o.franja, indice: o.indice, comb: o.p.comb, cortante: false };
    let pedido = "m";
    if (o.que === "pandeo") {
      d.bloque("Segundo orden del muro entre forjados", { nota: "Como un pilar de 1 m de ancho, por el método de la curvatura nominal." });
      d.dato("H", "H", o.altura * 1000, "mm", { que: `Altura entre lo que sujeta al muro, hasta ${o.planta}` });
      d.dato("be", "β", o.beta, "", { que: a.beta !== undefined ? "Escrito en el armado del muro" : o.beta === 2 ? "Nada sujeta su cabeza: trabaja como un voladizo" : "Entre dos forjados que lo sujetan" });
      d.paso("Lk", "L_{k}", "be*H", "mm");
      d.paso("la", "λ", "Lk*sqrt(12)/t", "", { que: "Esbeltez", articulo: `${A}§5.8.3.2` });
      d.paso("nu", "n", "1000*N/(1000*t*fcd)", "", { que: "Axil reducido" });
      d.paso("ll", "λ_{lím}", "min(20*0.7*1.1*0.7/sqrt(nu), 25)", "", { que: "Por debajo no hay segundo orden", articulo: `${A}§5.8.3.1` });
      d.paso("e1", "e_{1}", "max(1000*m/N, t/30, 20)", "mm", { que: "Excentricidad del momento, sin bajar de la mínima", articulo: `${A}§6.1(4)` });
      d.paso("ei", "e_{i}", "Lk/400", "mm", { que: "Por imperfecciones", articulo: `${A}§5.2(7)` });
      if (o.e2 > 0) {
        d.dato("ph", "φ_{ef}", a.phiEf, "", { que: "Fluencia eficaz" });
        d.paso("Kf", "K_{φ}", "max(1, 1 + (0.35 + fck/200 - la/150)*ph)", "", { articulo: `${A}(5.37)` });
        d.paso("e2", "e_{2}", `Kf*fyd/(${Es}*0.45*d)*Lk^2/10`, "mm", { que: "Lo que se curva de más", articulo: `${A}§5.8.8`, modulo: o.e2 });
      } else d.dato("e2", "e_{2}", 0, "mm", { que: "λ no pasa de λ_{lím}: no hay segundo orden" });
      d.paso("Mt", "M_{Ed}", "N*(e1 + ei + e2)/1000", "kN·m/m", { que: "Momento total", modulo: o.Md });
      pedido = "Mt";
    }
    if (o.modo !== "ok") {
      d.bloque("Agotamiento de la sección", { nota: `${o.modo === "nd-max" ? "La compresión" : "La tracción"} sola ya agota la sección: no queda momento que resistir.` });
      if (o.modo === "nd-max") d.paso("NR", "N_{Rd}", "(fcd*(1000*t - As - Asc) + min(fyd, 400)*(As + Asc))/1000", "kN/m");
      else d.paso("NR", "N_{t,Rd}", "(As + Asc)*fyd/1000", "kN/m");
      return { d, u: Infinity, de };
    }
    if (!(o.MRd > 0)) {
      d.bloque("Agotamiento de la sección", { nota: "Con ese axil no queda momento que resistir hacia esta cara." });
      return { d, u: Infinity, de };
    }
    this.agotamiento(o, N, o.MRd);
    d.bloque("Comparación");
    return { d, u: d.paso("u", "η", `${pedido}/MRd`, "", uso), de };
  }

  cortante(o: OrigenDe<"cortante">, comb: string | undefined): DesarrolloMuro {
    const { d } = this;
    d.bloque("Solicitación");
    d.dato("V", "v_{Ed}", o.v, "kN/m", { que: "Cortante perpendicular al muro" });
    const tira = o.nTraccion > 0;
    if (tira) d.dato("nt", "n", o.nTraccion, "kN/m", { que: "La mayor tracción de la estación en cualquier combinación" });
    d.bloque("Sección de 1 m de muro");
    this.espesor();
    this.cara(o.direccion, o.cara, o.tension, "", o.d);
    this.materiales(false);
    d.bloque("Lo que aguanta el hormigón", { nota: `Un muro no lleva cercos: el hormigón solo.${tira ? "" : " Si está comprimido, no se cuenta a favor."}` });
    d.paso("k", "k", "min(1 + sqrt(200/d), 2)");
    d.paso("ro", "ρ_{l}", "min(As/(1000*d), 0.02)");
    d.paso("vc", "v_{c}", "max(0.18/1.5*k*(100*ro*fck)^(1/3), 0.051/1.5*k^1.5*sqrt(fck))", "N/mm²", { que: "Tensión que aguanta, sin menos que la mínima", articulo: `${A}§6.2.2(1)` });
    d.paso("VR", "V_{Rd,c}", tira ? "max((vc - 0.15*nt/t)*1000*d/1000, 0)" : "vc*1000*d/1000", "kN/m", { que: tira ? "Con lo que le quita la tracción" : "En 1 m", articulo: `${A}§6.2.2(1)`, modulo: o.VRdc });
    const de = comb ? { de: { que: "franja" as const, franja: o.franja, indice: o.indice, comb, cortante: true } } : {};
    return { d, u: o.VRdc > 0 ? d.paso("u", "η", "V/VR", "", uso) : Infinity, ...de };
  }

  fisuracion(o: OrigenDe<"fisuracion">, leer: LeerFranja): DesarrolloMuro {
    const { d, a, t } = this;
    const m = getConcrete(this.fck);
    d.bloque("Sección de 1 m de muro");
    this.espesor();
    this.cara(o.direccion, o.cara, o.tension, "", o.d);
    d.paso("r", "c", `${this.recubrimiento(o.cara)}${o.direccion === "vertical" ? ` + ${a.horizontal[o.cara].diametro}` : ""}`, "mm", { que: "Recubrimiento de estas barras" });
    d.dato("b", "b", 1000, "mm");
    d.dato("h", "h", t, "mm");
    d.bloque("Materiales");
    d.dato("fctm", "f_{ctm}", m.fctm, "N/mm²", { que: `Tracción media del hormigón de f_{ck} = ${this.fck} N/mm²` });
    d.dato("Ecm", "E_{cm}", m.Ecm * 1000, "N/mm²");
    d.dato("Es", "E_{s}", Es, "N/mm²");
    d.paso("n0", "n", "Es/Ecm", "", { que: "Coeficiente de equivalencia" });
    const comb = this.momento(o.franja, o.indice, null, o.cara, o.m, null, leer);
    if (o.n > 0) d.dato("nt", "n_{cp}", o.n, "kN/m", { que: "La mayor tracción en las combinaciones casi permanentes" });
    d.paso("Ms", "M_{cp}", o.n > 0 ? "m + nt*h/2/1000" : "m", "kN·m/m", { que: `En la combinación casi permanente${o.n > 0 ? ", con la tracción llevada a la armadura" : ""}`, modulo: o.Ms });
    const phi = o.tension.diametro;
    const nb = o.tension.As / ((Math.PI * phi * phi) / 4);
    const cLong = d.valor("r");
    const largo = !(nb > 1) || (1000 - 2 * cLong - phi) / (nb - 1) > 5 * (cLong + phi / 2);
    anchoFisura(d, "b", "b", phi, "El mayor de la cara", o.wk, largo);
    d.dato("wmax", "w_{máx}", o.limite, "mm", { que: `Clase de exposición ${a.exposicion}`, articulo: `${A}tabla 7.1` });
    return { d, u: d.paso("u", "η", "wk/wmax", "", uso), ...(comb ? { de: { que: "franja" as const, franja: o.franja, indice: o.indice, comb, cortante: false } } : {}) };
  }

  /** Un machón a flexocompresión en su plano y, si es corto, como un pilar en las dos direcciones. */
  machon(o: OrigenDe<"machon">): DesarrolloMuro {
    const { d, a, t } = this;
    const { m, dem, barras } = o;
    const L = m.largo * 1000;
    const N = -dem.n;
    const mat = getConcrete(this.fck);
    const fyd = getFyd(a.fyk);
    const pr = { epsC2: mat.eps_c2, epsCu: mat.eps_cu, nExp: mat.n };
    d.bloque("El machón", { nota: "El trozo de muro entre dos huecos, o entre un hueco y su extremo, como una sola sección con sus barras verticales repartidas." });
    d.dato("L", "L", L, "mm", { que: "Largo del machón: su canto en el plano del muro" });
    this.espesor();
    this.materiales();
    d.bloque("Solicitación");
    d.dato("N", "N_{Ed}", N, "kN", { que: N >= 0 ? "Compresión" : "Tracción, negativa" });
    d.dato("Mz", "M_{z,Ed}", dem.mz, "kN·m", { que: "En el plano del muro" });
    if (o.pilar) d.dato("My", "M_{y,Ed}", dem.my, "kN·m", { que: "Fuera de su plano" });
    const de: DeMuro = { que: "machon", id: m.id, z: dem.z, comb: dem.comb, columnas: o.pilar ? [0, 4, 5] : [0, 5] };
    /** El menor de los dos sentidos del momento, con su estado de agotamiento. */
    const agotar = (h: number, b: number, bs: { y: number; area: number }[], MRd: number, titulo: string, nombres: string[] | undefined) => {
      const uno = momentoSeccion(N, h, b, bs, mat.fcd, fyd, pr);
      if (!(uno > 0)) return;
      const ida = bs.map((x) => ({ v: h / 2 - x.y, w: 0, area: x.area }));
      const s = { b, h, fcd: mat.fcd, fyd, epsC2: mat.eps_c2, epsCu: mat.eps_cu, nExp: mat.n };
      const [p, q] = [new Desarrollo(), new Desarrollo()];
      const op = { titulo, dibujo: false, ...(nombres ? { nombres } : {}) };
      const menor = bloqueAgotamiento(p, { ...s, barras: ida }, N, 1, 0, op) <= bloqueAgotamiento(q, { ...s, barras: ida.map((x) => ({ ...x, v: -x.v })) }, N, 1, 0, op) ? ida : ida.map((x) => ({ ...x, v: -x.v }));
      const R = bloqueAgotamiento(d, { ...s, barras: menor }, N, 1, 0, op);
      if (Math.abs(R - MRd) > NUMERICA * R + 0.05) throw new NoCuadra(`el momento de la sección es ${R} y la comprobación toma ${MRd}`);
    };
    if (!(o.MRdz > 0)) {
      d.bloque("Agotamiento de la sección", { nota: "El axil solo ya la agota: no queda momento que resistir." });
      return { d, u: Infinity, de };
    }
    const nota = "Las verticales, cada una con el muro que le toca (las de los extremos, hasta el borde).";
    agotar(L, t, barras, o.MRdz, "Agotamiento en el plano del muro", barras.length <= 14 ? barras.map((x) => `Cara ${x.cara}`) : undefined);
    d.dato("MRz", "M_{Rd,z}", o.MRdz, "kN·m", { que: "El de la comprobación, el menor de los dos sentidos", nota });
    if (!o.pilar) {
      d.bloque("Comparación");
      return { d, u: d.paso("u", "η", "Mz/MRz", "", uso), de };
    }
    const p = o.pilar;
    const capas = (["izquierda", "derecha"] as const).map((c) => ({ c, y: recubrimientoCara(a, c, this.D.tierras) + a.horizontal[c].diametro + a.vertical[c].diametro / 2, area: barras.filter((x) => x.cara === c).reduce((s, x) => s + x.area, 0) }));
    const [ci, cd] = capas as [(typeof capas)[number], (typeof capas)[number]];
    d.bloque("Segundo orden, fuera del plano", { nota: "Con menos de cuatro espesores de largo, el machón se comprueba como un pilar." });
    if (N > 1e-6) {
      d.dato("H", "H", p.altura * 1000, "mm", { que: "Altura entre lo que sujeta al muro" });
      d.dato("be", "β", p.beta);
      d.paso("Lk", "L_{k}", "be*H", "mm");
      d.paso("la", "λ", "Lk*sqrt(12)/t", "", { que: "Esbeltez" });
      d.paso("nu", "n", "1000*N/(L*t*fcd)", "", { que: "Axil reducido" });
      d.paso("ll", "λ_{lím}", "min(20*0.7*1.1*0.7/sqrt(nu), 25)", "", { que: "Por debajo no hay segundo orden", articulo: `${A}§5.8.3.1` });
      d.paso("e1", "e_{1}", "max(1000*My/N, t/30, 20)", "mm", { que: "Excentricidad del momento, sin bajar de la mínima" });
      d.paso("ei", "e_{i}", "Lk/400", "mm", { que: "Por imperfecciones" });
      if (d.valor("la") > d.valor("ll")) {
        d.dato("d", "d", t - Math.max(ci.y, cd.y), "mm", { que: "Canto útil fuera del plano" });
        d.dato("ph", "φ_{ef}", a.phiEf, "", { que: "Fluencia eficaz" });
        d.paso("Kf", "K_{φ}", "max(1, 1 + (0.35 + fck/200 - la/150)*ph)", "", { articulo: `${A}(5.37)` });
        d.paso("e2", "e_{2}", `Kf*fyd/(${Es}*0.45*d)*Lk^2/10`, "mm", { que: "Lo que se curva de más", articulo: `${A}§5.8.8` });
      } else d.dato("e2", "e_{2}", 0, "mm", { que: "λ no pasa de λ_{lím}: no hay segundo orden" });
      d.paso("Mt", "M_{y,tot}", "N*(e1 + ei + e2)/1000", "kN·m", { modulo: p.MEdy });
    } else d.paso("Mt", "M_{y,tot}", "My", "kN·m", { que: "Sin compresión no hay segundo orden", modulo: p.MEdy });
    if (!(p.MRdy > 0)) return { d, u: Infinity, de };
    agotar(t, L, [ci, { ...cd, y: t - cd.y }], p.MRdy, "Agotamiento fuera del plano", ["La cara izquierda", "La cara derecha"]);
    d.dato("MRy", "M_{Rd,y}", p.MRdy, "kN·m", { que: "El de la comprobación, el menor de los dos sentidos" });
    d.bloque("Las dos direcciones a la vez");
    d.dato("As", "A_{s}", barras.reduce((s, x) => s + x.area, 0), "mm²", { que: "Todas las verticales del machón" });
    d.paso("NR", "N_{Rd}", "(L*t*fcd + As*fyd)/1000", "kN");
    d.paso("q", "N_{Ed} / N_{Rd}", "N/NR");
    const q = d.valor("q");
    if (q <= 0.1) d.dato("a", "a", 1, "", { que: "Exponente, hasta N_{Ed} / N_{Rd} = 0,1", articulo: `${A}§5.8.9(4)` });
    else if (q >= 1) d.dato("a", "a", 2, "", { que: "Exponente", articulo: `${A}§5.8.9(4)` });
    else d.paso("a", "a", q <= 0.7 ? "1 + (q - 0.1)/0.6*0.5" : "1.5 + (q - 0.7)/0.3*0.5", "", { que: "Exponente, entre los de la tabla", articulo: `${A}§5.8.9(4)`, modulo: p.a });
    return { d, u: d.paso("u", "η", "((Mz/MRz)^a + (Mt/MRy)^a)^(1/a)", "", { ...uso, articulo: `${A}(5.39)` }), de };
  }

  machonCortante(o: OrigenDe<"machon-cortante">): DesarrolloMuro {
    const { d, a } = this;
    const { m, dem } = o;
    const N = -dem.n;
    d.bloque("Solicitación");
    d.dato("V", "V_{Ed}", dem.v, "kN", { que: "Cortante en el plano del muro" });
    d.dato("N", "N_{Ed}", N, "kN", { que: "Axil de la misma combinación, compresión positiva" });
    d.bloque("El machón, como una viga de canto L");
    d.dato("L", "L", m.largo * 1000, "mm", { que: "Largo del machón" });
    this.espesor();
    d.paso("d", "d", `${CANTO_MACHON}*L`, "mm", { que: "Canto útil" });
    const area = (dir: DireccionMuro) => (["izquierda", "derecha"] as const).map((c) => `1000/${a[dir][c].separacion}*pi*${a[dir][c].diametro}^2/4`).join(" + ");
    d.paso("Av", "A_{sv}", area("vertical"), "mm²/m", { que: `Vertical de las dos caras: ${textoBarrasMuro(a.vertical.izquierda)} y ${textoBarrasMuro(a.vertical.derecha)}` });
    d.paso("Ah", "A_{sh}", area("horizontal"), "mm²/m", { que: `Horizontal de las dos caras, que hace de cercos: ${textoBarrasMuro(a.horizontal.izquierda)} y ${textoBarrasMuro(a.horizontal.derecha)}` });
    this.materiales();
    d.bloque("El hormigón solo");
    d.paso("scp", "σ_{cp}", "min(1000*N/(t*L), 0.2*fcd)", "N/mm²", { que: "Tensión del axil" });
    d.paso("k", "k", "min(1 + sqrt(200/d), 2)");
    d.paso("ro", "ρ_{l}", "min(Av/(1000*t), 0.02)");
    d.paso("vc", "v_{c}", "max(0.18/1.5*k*(100*ro*fck)^(1/3), 0.051/1.5*k^1.5*sqrt(fck))", "N/mm²", { articulo: `${A}§6.2.2(1)` });
    d.paso("VRc", "V_{Rd,c}", "max((vc + 0.15*scp)*t*d/1000, 0)", "kN", { articulo: `${A}§6.2.2(1)` });
    d.bloque("La horizontal como cercos");
    d.paso("z", "z", "0.9*d", "mm", { que: "Brazo mecánico" });
    d.dato("cot", "cot θ", COT_THETA_CORTANTE, "", { que: "Inclinación de las bielas", articulo: `${A}§6.2.3(2)` });
    d.paso("VRs", "V_{Rd,s}", "Ah/1000*z*fyd*cot/1000", "kN", { que: "Lo que aguanta la horizontal", articulo: `${A}(6.8)` });
    d.paso("nu", "ν_{1}", "0.6*(1 - fck/250)", "", { que: "Reducción del hormigón fisurado", articulo: `${A}(6.6)` });
    const s = d.valor("scp");
    d.paso("al", "α_{cw}", s > 0 ? "min(1 + scp/fcd, 1.25)" : "1", "", { que: "Lo que ayuda la compresión a las bielas", articulo: `${A}§6.2.3(3)` });
    d.paso("VRm", "V_{Rd,máx}", "al*nu*fcd*t*z/(cot + 1/cot)/1000", "kN", { que: "Lo que aguantan las bielas", articulo: `${A}(6.9)` });
    d.bloque("Comparación");
    d.paso("VR", "V_{Rd}", d.valor("V") > d.valor("VRm") ? "VRm" : "max(VRc, min(VRs, VRm))", "kN", { que: d.valor("V") > d.valor("VRm") ? "Mandan las bielas" : "La mayor: el hormigón solo o la horizontal", modulo: o.VRd });
    const limita = o.VRd === d.valor("VRm") ? "las bielas del hormigón" : o.VRd === d.valor("VRc") ? "el hormigón solo" : "la armadura horizontal";
    return { d, u: o.VRd > 0 ? d.paso("u", "η", "V/VR", "", uso) : Infinity, limita, de: { que: "machon", id: m.id, z: dem.z, comb: dem.comb, columnas: [0, 1] } };
  }

  /** Un dintel con la luz menor que tres cantos: bielas y tirantes. */
  granCanto(o: OrigenDe<"gran-canto">, f: FilaMuro): DesarrolloMuro | null {
    const { d } = this;
    const { x, armado: ad } = o;
    const id = f.id.split("/").slice(2).join("/");
    d.bloque("Un dintel de gran canto", { nota: "Su luz es menor que tres cantos: no trabaja como una viga, sino como una celosía de tirantes de acero y bielas de hormigón a 45°." });
    d.dato("l", "l", x.luz * 1000, "mm", { que: "Luz: el ancho del hueco" });
    d.dato("h", "h", x.canto * 1000, "mm", { que: "Canto" });
    d.paso("d", "d", `h - ${o.r} - ${ad.cercos.diametro} - ${Math.max(ad.inferior.diametro, ad.superior.diametro)}/2`, "mm", { que: "Canto útil, el menor de las dos caras" });
    d.paso("z", "z", x.luz < x.canto ? "min(0.5*l, 0.9*d)" : "min(0.2*(l + 1.5*h), 0.9*d)", "mm", { que: "Brazo entre los dos tirantes: el de una viga de gran canto empotrada en sus lados", modulo: o.z });
    if (id === "biela" || id === "cercos") {
      const s = x.secciones.reduce((m, y) => (y.cortante > m.cortante ? y : m));
      const de: DeMuro = { que: "dintel", id: x.id, donde: s.donde, comb: s.combCortante, columnas: [2] };
      this.materiales(id === "cercos");
      d.bloque(id === "biela" ? "Las bielas" : "Los cercos, que son los tirantes verticales");
      d.dato("V", "V_{Ed}", s.cortante, "kN", { que: "El mayor del dintel" });
      if (id === "biela") {
        this.espesor();
        d.paso("nu", "ν′", "1 - fck/250", "", { articulo: `${A}(6.57)` });
        d.paso("VR", "V_{Rd}", "t*z*0.6*nu*fcd/2/1000", "kN", { que: "Con la biela a 45° y fisurada", articulo: `${A}§6.5.2` });
        return { d, u: d.paso("u", "η", "V/VR", "", uso), de };
      }
      const ramas = ad.cercos.ramas ?? 2;
      d.paso("VR", "V_{Rd,s}", `${ramas}*${getBarArea(ad.cercos.diametro)}/${ad.cercos.separacion}*z*fyd/1000`, "kN", { que: `Ø${ad.cercos.diametro} cada ${ad.cercos.separacion} mm, ${ramas} ramas`, articulo: `${A}§6.5.3` });
      return { d, u: d.paso("u", "η", "V/VR", "", uso), de };
    }
    const [donde, que] = id.split("/") as ["inicio" | "centro" | "fin", string];
    const s = x.secciones.find((y) => y.donde === donde);
    if (!s) return null;
    const inf = que.endsWith("inf");
    const b = inf ? ad.inferior : ad.superior;
    const [M, comb] = inf ? [s.positivo, s.combPositivo] : [s.negativo, s.combNegativo];
    const nombre = inf ? "inferior" : "superior";
    this.materiales();
    d.bloque(`El tirante de la cara ${nombre}, ${donde === "centro" ? "en el centro" : `en el ${donde}`}`);
    d.dato("M", "M_{Ed}", M, "kN·m", { que: `El mayor que tracciona esta cara` });
    d.dato("V", "V_{Ed}", s.cortante, "kN", { que: "El mayor de la sección" });
    d.paso("T", "T", "1000*M/z + 0.5*V", "kN", { que: "Con lo que añade el cortante, con las bielas a 45°", articulo: `${A}§6.2.3(7)` });
    d.paso("As", "A_{s}", areaCara(b), "mm²", { que: `${b.n}Ø${b.diametro}` });
    const de: DeMuro = M > 1e-6 ? { que: "dintel", id: x.id, donde, comb, columnas: [4] } : { que: "dintel", id: x.id, donde, comb: s.combCortante, columnas: [2] };
    if (que.startsWith("tirante")) {
      d.paso("TR", "T_{Rd}", "As*fyd/1000", "kN", { articulo: `${A}§6.5.3` });
      return { d, u: d.valor("TR") > 0 ? d.paso("u", "η", "T/TR", "", uso) : Infinity, de };
    }
    // El anclaje del tirante en el machón de ese lado
    const largo = o.machones[donde as "inicio" | "fin"];
    if (largo === undefined) return null;
    d.bloque("Su anclaje en el machón", { nota: "Desde la cara del hueco, con la tensión que lleva la barra ahí." });
    d.paso("ss", "σ_{sd}", "min(1000*T/As, fyd)", "N/mm²");
    d.dato("fctm", "f_{ctm}", fctmAdherencia(this.fck), "N/mm²", { que: "Tracción media del hormigón" });
    const buena = inf || x.canto * 1000 <= 250;
    d.dato("e1", "η_{1}", buena ? 1 : 0.7, "", { que: buena ? "Buena adherencia" : "Barra de arriba: peor adherencia", articulo: `${A}§8.4.2(2)` });
    d.paso("fb", "f_{bd}", "2.25*e1*0.7*fctm/1.5", "N/mm²", { que: "Tensión de adherencia", articulo: `${A}(8.2)` });
    d.dato("phi", "Ø", b.diametro, "mm");
    d.paso("lb", "l_{b,rqd}", "phi/4*ss/fb", "mm", { articulo: `${A}(8.3)` });
    d.paso("lm", "l_{b,mín}", "max(0.3*phi/4*fyd/fb, 10*phi, 100)", "mm", { articulo: `${A}(8.6)` });
    d.paso("di", "l_{disp}", `max(${largo} - ${o.r}, 1)`, "mm", { que: "El largo del machón menos el recubrimiento" });
    const [recta, patilla] = [Math.max(d.valor("lb"), d.valor("lm")), Math.max(0.7 * d.valor("lb"), d.valor("lm"))];
    const conPatilla = recta > d.valor("di") && patilla <= d.valor("di");
    d.paso("l", "l_{bd}", conPatilla ? "max(0.7*lb, lm)" : "max(lb, lm)", "mm", { que: conPatilla ? "Con patilla: la recta no cabe" : "Recta", articulo: `${A}§8.4.4` });
    return { d, u: d.paso("u", "η", "l/di", "", uso), de };
  }
}

/** Un dintel corriente: la viga de su canto, con el módulo de vigas. */
function dintel(D: DemandasMuro, a: ArmadoMuroObra, f: FilaMuro, o: OrigenDe<"dintel">): DesarrolloMuro | null {
  const { s, x, armado: ad } = o;
  const e = (valor: number, comb: string, k: number): ExtremoViga => ({ valor, s: 0, comb, esfuerzos: [0, 1, 2, 3, 4, 5].map((i) => (i === k ? valor : 0)) });
  const zona = { zona: s.donde, desde: x.desde, hasta: x.hasta, positivo: e(s.positivo, s.combPositivo, 4), negativo: e(-s.negativo, s.combNegativo, 4), cortante: e(s.cortante, s.combCortante, 2), torsion: e(0, "", 3), cpPositivo: e(s.cpPositivo, "", 4), cpNegativo: e(-s.cpNegativo, "", 4) };
  const dv = { material: D.material, seccion: { id: x.id, material: D.material.id, forma: "rectangular", b: D.espesor, h: x.canto } } as unknown as DemandasViga;
  const que = f.id.split("/").slice(3).join("/");
  const r = desarrolloViga(dv, { indice: 0, zonas: [zona] } as unknown as DemandasVano, { inferior: ad.inferior, superior: ad.superior, cercos: { ...ad.cercos, ramas: ad.cercos.ramas ?? 2 }, recubrimiento: o.r, fyk: a.fyk, phiEf: a.phiEf, exposicion: a.exposicion, flechaActiva: 400 }, { id: `${s.donde}/${que}`, zona: s.donde, aprovechamiento: f.aprovechamiento, fila: f.fila } as unknown as FilaViga);
  if (!r) return null;
  const [k, comb] = que === "inf-bending" ? [4, s.combPositivo] : que === "sup-bending" ? [4, s.combNegativo] : que === "shear" || que === "shear-max" ? [2, s.combCortante] : [0, ""];
  return { d: r.d, u: r.u ?? 0, ...(r.limita ? { limita: r.limita } : {}), ...(comb ? { de: { que: "dintel" as const, id: x.id, donde: s.donde, comb, columnas: [k] } } : {}) };
}

/** Las reglas de armado: salen sólo del espesor y de las parrillas. */
function regla(D: DemandasMuro, a: ArmadoMuroObra, f: FilaMuro): DesarrolloMuro | null {
  const s = new Muro(D, a);
  const { d, t } = s;
  const area = (dir: DireccionMuro, c: CaraMuro) => `1000/${a[dir][c].separacion}*pi*${a[dir][c].diametro}^2/4`;
  const dos = (dir: DireccionMuro) => `Las dos caras: ${textoBarrasMuro(a[dir].izquierda)} y ${textoBarrasMuro(a[dir].derecha)}`;
  const [dir, c, id] = [f.direccion, f.cara, f.id];
  const AcH = t > ESPESOR_EFICAZ_HORIZONTAL ? String(ESPESOR_EFICAZ_HORIZONTAL) : "t";
  if (id === "vertical/as-min") {
    d.bloque("Armadura vertical mínima");
    s.espesor();
    d.paso("As", "A_{s}", `${area("vertical", "izquierda")} + ${area("vertical", "derecha")}`, "mm²/m", { que: dos("vertical") });
    d.paso("m", "A_{s,mín}", `${CUANTIA_VERTICAL}*1000*t`, "mm²/m", { que: "El 2 ‰ de la sección", articulo: `${A}§9.6.2` });
    return { d, u: d.paso("u", "η", "m/As", "", uso) };
  }
  if (id === "atado/horquillas" && a.horquillas) {
    d.bloque("Horquillas que atan las dos parrillas", { nota: `Hacen falta por ${motivoHorquillas(a, D.tierras) ?? "las barras"}.` });
    d.dato("n", "n", a.horquillas.porM2, "/m²", { que: textoHorquillas(a.horquillas) });
    d.dato("m", "n_{mín}", HORQUILLAS_M2, "/m²", { articulo: `${A}§9.6.4(2)` });
    return { d, u: d.paso("u", "η", "m/n", "", uso) };
  }
  if (id.startsWith("sismo/")) return reglaSismo(D, a, f, s, area, dos);
  if (!dir || !c) return null;
  if (id.endsWith("/as-min") && dir === "vertical") {
    d.bloque("Armadura vertical mínima de una cara");
    s.espesor();
    d.paso("As", "A_{s}", area(dir, c), "mm²/m", { que: `${textoBarrasMuro(a[dir][c])}, cara ${c}` });
    d.paso("m", "A_{s,mín}", `${PARTE_MINIMA_CARA}*${CUANTIA_VERTICAL}*1000*t`, "mm²/m", { que: "Al menos el 40 % de la mínima del muro", articulo: `${A}§9.6.2` });
    return { d, u: d.paso("u", "η", "m/As", "", uso) };
  }
  if (id.endsWith("/as-min")) {
    d.bloque("Armadura horizontal mínima de una cara", AcH === "t" ? {} : { nota: "Con más de 50 cm de espesor, la mínima va con 50 cm." });
    s.espesor();
    d.paso("As", "A_{s}", area(dir, c), "mm²/m", { que: `${textoBarrasMuro(a[dir][c])}, cara ${c}` });
    d.paso("Av", "A_{sv}", area("vertical", c), "mm²/m", { que: "La vertical de la misma cara" });
    d.paso("m", "A_{s,mín}", `max(${cuantiaHorizontal(a.fyk)}/2*1000*${AcH}, 0.25*Av)`, "mm²/m", { que: "La de la sección o la cuarta parte de la vertical", articulo: `${A}§9.6.3` });
    return { d, u: d.paso("u", "η", "m/As", "", uso) };
  }
  if (id.endsWith("/separacion")) {
    d.bloque("Separación de las barras");
    if (dir === "vertical") s.espesor();
    d.dato("s", "s", a[dir][c].separacion, "mm", { que: `${textoBarrasMuro(a[dir][c])}, cara ${c}` });
    if (dir === "vertical") d.paso("m", "s_{máx}", "min(3*t, 400)", "mm", { articulo: `${A}§9.6.2(3)` });
    else d.dato("m", "s_{máx}", 400, "mm", { articulo: `${A}§9.6.3(2)` });
    return { d, u: d.paso("u", "η", "s/m", "", uso) };
  }
  return null;
}

/** D1: las de las pantallas de rigidización con sismo (NCSE-02, art. 4.5.5). */
function reglaSismo(D: DemandasMuro, a: ArmadoMuroObra, f: FilaMuro, s: Muro, area: (dir: DireccionMuro, c: CaraMuro) => string, dos: (dir: DireccionMuro) => string): DesarrolloMuro | null {
  const { d, t } = s;
  const { id, direccion: dir, cara: c } = f;
  if (!D.sismo) return null;
  d.bloque("Regla de armado con sismo", { nota: "La pide la aceleración de cálculo de la obra a las pantallas que frenan el sismo, no un esfuerzo." });
  d.dato("ac", "a_{c}", D.sismo.ac, "g", { que: "Aceleración sísmica de cálculo" });
  s.espesor();
  if (id === "sismo/espesor") {
    d.dato("h", "h", 1000 * Math.max(0, ...D.machones.map((m) => m.largo)), "mm", { que: "Largo en planta de la pantalla" });
    d.paso("m", "t_{mín}", "max(150, h/20)", "mm", { que: "Y, además, mayor que h/20", articulo: NCSE });
    return { d, u: d.paso("u", "η", "m/t", "", uso) };
  }
  if (id === "sismo/borde-diametro" || id === "sismo/borde-separacion") {
    if (!a.cercosBorde) return null;
    const o = Math.min(a.vertical.izquierda.diametro, a.vertical.derecha.diametro);
    if (id === "sismo/borde-diametro") {
      d.dato("o", "Ø", a.cercosBorde.diametro, "mm", { que: "Cercos de los dos bordes de la pantalla" });
      d.dato("m", "Ø_{mín}", cercosBordeMaximos(t, o).diametro, "mm", { articulo: `${NCSE}, fig. 4.21` });
      return { d, u: d.paso("u", "η", "m/o", "", uso) };
    }
    d.dato("s", "s", a.cercosBorde.separacion, "mm", { que: "Separación de los cercos de borde" });
    d.dato("o", "Ø_{v}", o, "mm", { que: "La vertical más fina" });
    d.paso("m", "s_{máx}", "min(t/3, 10*o)", "mm", { articulo: `${NCSE}, fig. 4.21` });
    return { d, u: d.paso("u", "η", "s/m", "", uso) };
  }
  if (!dir) return null;
  if (id.endsWith("/separacion") && c) {
    d.dato("s", "s", a[dir][c].separacion, "mm", { que: `${textoBarrasMuro(a[dir][c])}, cara ${c}` });
    d.dato("m", "s_{máx}", 150, "mm", { articulo: NCSE });
    return { d, u: d.paso("u", "η", "s/m", "", uso) };
  }
  if (id.endsWith("/as-min") && c) {
    d.paso("As", "A_{s}", area(dir, c), "mm²/m", { que: `${textoBarrasMuro(a[dir][c])}, cara ${c}` });
    d.paso("m", "A_{s,mín}", "0.00125*1000*t", "mm²/m", { que: "La mitad del 0,25 % de la sección", articulo: NCSE });
    return { d, u: d.paso("u", "η", "m/As", "", uso) };
  }
  d.paso("As", "A_{s}", `${area(dir, "izquierda")} + ${area(dir, "derecha")}`, "mm²/m", { que: dos(dir) });
  if (id.endsWith("/as-min")) {
    d.paso("m", "A_{s,mín}", "0.0025*1000*t", "mm²/m", { que: "El 0,25 % de la sección", articulo: NCSE });
    return { d, u: d.paso("u", "η", "m/As", "", uso) };
  }
  if (!id.endsWith("/as-max")) return null;
  d.paso("m", "A_{s,máx}", "0.04*1000*t", "mm²/m", { que: "El 4 % de la sección", articulo: NCSE });
  return { d, u: d.paso("u", "η", "As/m", "", uso) };
}
