/**
 * JU4 (`docs/fem3d/justificacion.md`): el desarrollo de las comprobaciones de una losa maciza o reticular.
 *
 * Se vuelve a comprobar la losa y se desarrolla la fila pedida con la sección, la entrada y el resultado de su
 * grupo de estaciones (`OpcionesComprobarLosa.ver`). El momento de dimensionado sale de los tres de la estación
 * (Wood–Armer), que se leen de las consultas (`leer`); sin ellas, el momento es un dato.
 */
import { getBarArea } from "../concreta/data/rebar.ts";
import { Es, getConcrete, getFyd } from "../concreta/data/materials.ts";
import { COT_THETA_CORTANTE, GAMMA_S } from "../concreta/data/factors.ts";
import { getL0Factor } from "../concreta/data/forjadoTipologias.ts";
import { CUANTIA_MAXIMA, seccionT } from "../concreta/lib/calculations/cuantiaMinima.ts";
import { arrangeNervioBars } from "../concreta/lib/calculations/rcSlabs.ts";
import { cuantiaGeometrica, FACTOR_MINIMA_REDUCIDA, ramasDe, textoBarrasForjado, type ArmaduraForjado, type BarrasForjado } from "../armado.ts";
import { capasLosa, cercosNoCuentan, comprobarLosa, cortantesPorCara, flexionAxil, momentoEquivalente, reduccionCortante, seccionAxil, seccionFranja, TRACCION_NULA, type ArmadoLosa, type DetalleGrupoLosa, type FilaLosa } from "../comprobar/losas.ts";
import { armaduraDe, type DemandasLosa, type EstacionLosa } from "../demandas/losas.ts";
import { Desarrollo, NoCuadra } from "./desarrollo.ts";
import { momentoWoodArmer } from "./woodArmer.ts";
import { agotarSeccion } from "./seccionAgotada.ts";

const A = "CE Anejo 19 ";
/** Lo que el módulo integra por franjas o tantea frente a la fórmula. */
const NUMERICA = 3e-3;

/** Lo de una estación en una combinación: la parte estática y la amplitud del sismo de [mx, my, mxy] y, en una losa con axil, de [n, nxy]. */
export interface MomentosEstacion {
  comb: string;
  m: { estatica: readonly number[]; sismo: readonly number[] };
  n?: { estatica: readonly number[]; sismo: readonly number[] };
}
/** `comb` null: la casi permanente que da el mayor momento de la cara. */
export type LeerEstacion = (e: EstacionLosa, comb: string | null, cara: "inferior" | "superior") => MomentosEstacion | null;

export interface DesarrolloLosa {
  d: Desarrollo;
  u: number;
  limita?: string;
  fila: FilaLosa;
  /** La estación, su combinación y de qué sale (momentos o cortante), para su desglose. */
  de?: { estacion: EstacionLosa; comb: string; que: "momentos" | "cortante" };
}

type Cara = "inferior" | "superior";

class SeccionForjado {
  readonly d = new Desarrollo();
  readonly nervio: boolean;
  readonly por: string;
  readonly cara: Cara;
  readonly sec: DetalleGrupoLosa["res"]["vano"];
  private readonly D: DemandasLosa;
  private readonly a: ArmadoLosa;
  private readonly x: DetalleGrupoLosa;
  private readonly leer: LeerEstacion | undefined;
  constructor(D: DemandasLosa, a: ArmadoLosa, x: DetalleGrupoLosa, cara: Cara, leer: LeerEstacion | undefined) {
    [this.D, this.a, this.x, this.cara, this.leer] = [D, a, x, cara, leer];
    this.nervio = x.grupo.seccion === "nervio";
    this.por = this.nervio ? "" : "/m";
    this.sec = cara === "inferior" ? x.res.vano : x.res.apoyo;
  }

  private get base(): Record<ArmaduraForjado, BarrasForjado> {
    return this.x.grupo.seccion === "abaco" ? this.a.abacos! : this.a.base;
  }

  /** Las barras de una cara: su base y sus refuerzos. */
  barras(cara: Cara): BarrasForjado[] {
    const g = this.x.grupo;
    return [this.base[armaduraDe(this.x.direccion, cara)], ...(cara === "inferior" ? g.inf : g.sup).map((i) => this.a.refuerzos![i]!.barras)];
  }

  private area(cara: Cara): string {
    return this.barras(cara).map((b) => (this.nervio ? `${b.n ?? 0}*${getBarArea(b.diametro)}` : `${getBarArea(b.diametro)}*1000/${b.separacion}`)).join(" + ");
  }

  /** El canto, el recubrimiento y el cerco. Deja `h`, `r` y, con cercos, `Dw`. */
  private canto(): void {
    const { d, x } = this;
    const dentro = x.direccion === 2 ? Math.max(this.base["x-inf"].diametro, this.base["x-sup"].diametro) : 0;
    const que = x.grupo.seccion === "abaco" ? "Canto del ábaco" : "Canto";
    if (this.nervio && dentro) {
      d.dato("H", "H", 1000 * this.D.espesor, "mm", { que });
      d.paso("h", "h", `H - ${dentro}`, "mm", { que: `Estas barras van por dentro de las de X, de Ø${dentro}: se descuenta del canto`, modulo: x.parcial.h as number });
    } else d.dato("h", "h", x.parcial.h as number, "mm", { que });
    if (!this.nervio && dentro) d.paso("r", "r", `${this.a.recubrimiento} + ${dentro}`, "mm", { que: `Recubrimiento más las barras X, de Ø${dentro}, que van por fuera`, modulo: x.parcial.cover as number });
    else d.dato("r", "r", x.parcial.cover as number, "mm", { que: "Recubrimiento" });
    if (this.cerco) d.dato("Dw", "Ø_{w}", this.cerco, "mm", { que: "Cercos" });
  }

  get cerco(): number {
    return this.x.parcial.stirrupsEnabled ? (this.x.parcial.apoyo_stirrupDiam as number) : 0;
  }

  /** La armadura y el canto útil de una cara. Deja `As` y `d` (con el sufijo). */
  private armadura(cara: Cara, suf = "", nombre = ""): void {
    const { d, x } = this;
    const sec = cara === "inferior" ? x.res.vano : x.res.apoyo;
    const bs = this.barras(cara);
    const texto = bs.map(textoBarrasForjado).join(" + ");
    d.paso(`As${suf}`, `A_{s${nombre}}`, this.area(cara), `mm²${this.por}`, { que: `Armadura ${cara}, ${texto}`, modulo: sec.As, ...(bs.length > 2 ? { tolerancia: 5e-4 } : {}) });
    const w = this.cerco ? " - Dw" : "";
    const mayor = Math.max(...bs.map((b) => b.diametro));
    const capas = this.nervio ? this.capas(cara) : null;
    if (capas && capas.nLayers > 1) {
      const [b1, ...rs] = bs;
      const n2 = rs.reduce((t, b) => t + (b.n ?? 0), 0);
      const [p1, p2] = [b1!.diametro, rs[0]!.diametro];
      const c = this.cerco ? "r + Dw" : "r";
      d.paso(`c1${suf}`, `c_{1${nombre}}`, `${c} + ${p1}/2`, "mm", { que: "No caben en una capa: la primera, desde el paramento" });
      d.paso(`c2${suf}`, `c_{2${nombre}}`, `${c} + ${p1} + max(20, ${p1}, ${p2}) + ${p2}/2`, "mm", { que: "La segunda" });
      const [a1, a2] = [`${b1!.n}*${getBarArea(p1)}`, `${n2}*${getBarArea(p2)}`];
      d.paso(`d${suf}`, `d${nombre ? `_{${nombre.replace(",", "")}}` : ""}`, `h - (${a1}*c1${suf} + ${a2}*c2${suf})/(${a1} + ${a2})`, "mm", { que: "Canto útil, hasta el centro de las dos capas", modulo: sec.d });
    } else d.paso(`d${suf}`, `d${nombre ? `_{${nombre.replace(",", "")}}` : ""}`, `h - r${w} - ${mayor}/2`, "mm", { que: "Canto útil", modulo: sec.d });
  }

  /** ¿Van las barras de una cara a más de 5·(c + Ø/2) entre ejes? La fisura se controla peor (7.14). */
  separadas(cara: Cara): boolean {
    const bs = this.barras(cara);
    const mayor = Math.max(...bs.map((b) => b.diametro));
    const capas = this.nervio ? this.capas(cara) : null;
    const ejes = capas ? (capas.governing !== null ? capas.governing + mayor : (this.x.parcial.bWeb as number)) : 1000 / bs.reduce((t, b) => t + 1000 / b.separacion!, 0);
    return ejes > 5 * ((this.x.parcial.cover as number) + this.cerco + mayor / 2);
  }

  /** Cómo coloca el módulo las barras de un nervio. */
  private capas(cara: Cara) {
    const [b, ...rs] = this.barras(cara);
    const p = this.x.parcial;
    const [cover, w] = [p.cover as number, this.cerco];
    return arrangeNervioBars([{ count: b!.n ?? 0, phi: b!.diametro }, { count: rs.reduce((t, r) => t + (r.n ?? 0), 0), phi: rs[0]?.diametro ?? 0 }], (p.bWeb as number) - 2 * cover - 2 * w, cover + w, p.h as number);
  }

  seccion(op: { ancho?: "flexion" | "cortante" | "bruta"; armadura?: boolean } = {}): this {
    const { d, x } = this;
    d.bloque("Sección", this.nervio ? { nota: "Un nervio, con la capa de compresión que le toca." } : { nota: "Un metro de ancho." });
    this.canto();
    if (this.nervio) {
      d.dato("bw", "b_{w}", x.parcial.bWeb as number, "mm", { que: "Ancho del nervio" });
      if (op.ancho === "bruta" || (op.ancho === "flexion" && this.cara === "inferior")) this.eficaz();
    } else d.dato("b", "b", 1000, "mm");
    if (op.armadura !== false) this.armadura(this.cara);
    return this;
  }

  /** El ancho eficaz de la T. Deja `hf` y `bf`. */
  private eficaz(): void {
    const { d, x } = this;
    d.dato("hf", "h_{f}", x.parcial.hFlange as number, "mm", { que: "Capa de compresión" });
    d.dato("i", "i", x.parcial.intereje as number, "mm", { que: "Intereje de los nervios" });
    d.dato("L", "L", 1000 * x.esfuerzos.luz, "mm", { que: "Luz de su franja entre apoyos" });
    d.paso("bf", "b_{ef}", `max(min(i, ${getL0Factor("continuo-interior")}*L/5), bw)`, "mm", { que: "Ancho eficaz de la capa", articulo: `${A}§5.3.2.1`, modulo: x.res.bEff });
  }

  materiales(acero = true): this {
    const { d } = this;
    d.bloque("Materiales");
    this.hormigon();
    if (acero) this.acero();
    return this;
  }
  private hormigon(): void {
    const fck = this.x.parcial.fck as number;
    const m = getConcrete(fck);
    this.d.dato("fcd", "f_{cd}", m.fcd, "N/mm²", { que: `Hormigón de f_{ck} = ${fck} N/mm², con γ_{c} = 1,5`, ...(Math.abs(m.fcd - fck / 1.5) > 1e-9 ? { nota: "Con un decimal, el de la tabla de hormigones del programa" } : {}) });
  }
  acero(): void {
    this.d.dato("fyk", "f_{yk}", this.a.fyk, "N/mm²", { que: "Acero de las armaduras" });
    this.d.dato("gs", "γ_{s}", GAMMA_S);
    this.d.paso("fyd", "f_{yd}", "fyk/gs", "N/mm²", { modulo: getFyd(this.a.fyk) });
  }

  /** El momento que agota la sección sin axil. Deja `MRd`. */
  flexion(): string {
    const { d, sec } = this;
    this.materiales();
    d.dato("Es", "E_{s}", Es, "N/mm²");
    const T = this.nervio && this.cara === "inferior";
    return agotamientoFlexion(d, sec, T, this.nervio, this.por);
  }

  /** El momento que agota la sección de 1 m con una tracción n (kN/m). Deja `MRd` y `NRt`. */
  flexionConTraccion(n: number, MRd: number): string {
    const { d, x, cara } = this;
    const [fck, h] = [x.parcial.fck as number, x.parcial.h as number];
    const s = seccionFranja(h, fck, this.a.fyk, x.res, cara);
    this.armadura(cara === "inferior" ? "superior" : "inferior", "o", ",otra");
    this.materiales();
    d.paso("NRt", "N_{Rt}", "(As + Aso)*fyd/1000", "kN/m", { que: "La tracción que agota sola las dos armaduras" });
    d.bloque("Agotamiento de la sección", { nota: "Con esa tracción, el mayor momento que la sección equilibra. Las secciones se mantienen planas y el hormigón no tracciona. La fibra neutra se busca por tanteo; aquí se comprueba que las fuerzas suman N. La compresión, positiva." });
    const m = getConcrete(fck);
    const e = agotarSeccion({ b: 1000, h, fcd: m.fcd, fyd: getFyd(this.a.fyk), epsC2: m.eps_c2, epsCu: m.eps_cu, nExp: m.n, barras: [{ v: h / 2 - s.yTens, w: 0, area: s.AsTens }, { v: h / 2 - s.yComp, w: 0, area: s.AsComp }] } as Parameters<typeof agotarSeccion>[0], -n, 1, 0);
    if (!e) throw new NoCuadra("la sección no equilibra esa tracción");
    d.dato("x", "x", e.x, "mm", { que: "Fibra neutra, desde la cara comprimida", articulo: `${A}§6.1` });
    d.dato("ec", "ε_{c}", e.epsMax, "", { que: "Acortamiento del hormigón en su cara" });
    d.dato("Fc", "F_{c}", e.Fc, "kN/m", { que: "Compresión del hormigón, con el diagrama parábola-rectángulo" });
    d.dato("zc", "z_{c}", e.vc, "mm", { que: "Dónde, desde el centro" });
    const [t, o] = e.barras;
    d.dato("s1", "σ_{s}", t!.sigma, "N/mm²", { que: "Tensión de la armadura de esta cara" });
    d.dato("F1", "F_{s}", t!.F, "kN/m", { que: "Su fuerza, sin el hormigón que ocupa" });
    d.dato("s2", "σ_{s,otra}", o!.sigma, "N/mm²", { que: "Tensión de la armadura de la otra cara" });
    d.dato("F2", "F_{s,otra}", o!.F, "kN/m", { que: "Su fuerza" });
    const suma = d.paso("NR", "N", "Fc + F1 + F2", "kN/m", { que: "Equilibra a la tracción" });
    if (Math.abs(suma + n) > 1e-5 * (n + e.Fc + Math.abs(t!.F))) throw new NoCuadra(`las fuerzas de la sección suman ${suma} kN y la tracción es ${n}`);
    d.paso("MRd", "M_{Rd}", "(Fc*zc - F1*(d - h/2) + F2*(do - h/2))/1000", "kN·m/m", { que: "Momento de las fuerzas respecto al centro de la losa", articulo: `${A}§6.1`, modulo: MRd, tolerancia: NUMERICA });
    return e.epsMax >= m.eps_cu - 1e-9 ? "el aplastamiento del hormigón" : "la armadura";
  }

  /** De los momentos de la estación al de dimensionado de la cara. Deja `m` (kN·m/m) y, con `conN`, `n`. Devuelve la combinación. */
  momento(e: EstacionLosa, valor: number, comb: string | null, conN: number | null): string | null {
    const { d, cara } = this;
    const x = this.leer?.(e, comb, cara) ?? null;
    d.bloque("Momento solicitado", x ? { nota: `La losa trabaja en dos direcciones y su armadura va en dos: a la de esta dirección se le suma lo que retuerce la losa (Wood y Armer).${x.m.sismo.some(Boolean) ? " Con el sismo, cada momento lleva el signo que da el peor resultado." : ""}` } : {});
    const s = cara === "inferior" ? 1 : -1;
    if (x) {
      momentoWoodArmer(d, x.m.estatica, x.m.sismo, s, valor, { mx: "Flexión en la dirección de la franja; positiva, tracciona abajo", mxy: "Torsión de la losa", cara, pieza: cara });
    } else d.dato("m", "m_{Ed}", valor, "kN·m/m", { que: `Momento de dimensionado de la armadura ${cara}` });
    if (conN !== null) this.traccion(x, conN);
    if (this.nervio) d.dato("w", "w", e.ancho, "m", { que: "Ancho de losa que lleva el nervio" });
    return x?.comb ?? null;
  }
  private traccion(x: MomentosEstacion | null, n: number): void {
    const { d } = this;
    if (x?.n) {
      const { estatica: S, sismo: Q } = x.n;
      d.dato("nx", "n_{x}", S[0]! + Math.abs(Q[0]!), "kN/m", { que: "Fuerza en el plano de la losa, tracción positiva" });
      d.dato("nxy", "n_{xy}", Math.abs(S[1]!) + Math.abs(Q[1]!), "kN/m", { que: "Rasante en su plano" });
      d.paso("n", "n_{Ed}", "max(nx + abs(nxy), 0)", "kN/m", { que: "Tracción para esta armadura; la compresión no se cuenta a favor", modulo: n, tolerancia: 1e-8 });
    } else d.dato("n", "n_{Ed}", n, "kN/m", { que: "Tracción de la losa en su plano" });
  }
}

const ID_CARA = /^[xy]-(inf|sup)\/(.*)$/;
const AP = { que: "Aprovechamiento" };

/** El desarrollo de la fila `n` de `comprobarLosa`; null si no lo tiene. */
export function desarrolloLosa(D: DemandasLosa, a: ArmadoLosa, n: number, leer?: LeerEstacion): DesarrolloLosa | null {
  const detalle = new Map<FilaLosa, DetalleGrupoLosa>();
  const c = comprobarLosa(D, a, { ver: (fs, x) => fs.forEach((f) => detalle.set(f, x)) });
  const fila = c.filas[n];
  if (!fila) throw new NoCuadra("la comprobación ya no da esa fila");
  const m = ID_CARA.exec(fila.id);
  if (m && (m[2] === "capas" || m[2] === "libre")) return { ...capas(D, a, fila, m[2]), fila };
  const x = detalle.get(fila);
  if (!x) return null;
  const r = m ? deCara(D, a, x, fila, m[1] === "inf" ? "inferior" : "superior", m[2]!, leer) : cortante(D, a, x, fila, leer);
  return r ? { ...r, fila } : null;
}

/** La estación de una fila. En la misma s puede haber dos (los dos lados de un apoyo): la que da la demanda del grupo. */
const estacionDe = (x: DetalleGrupoLosa, f: FilaLosa, manda?: EstacionLosa) => (manda && manda.franja === f.franja && manda.s === f.s ? manda : x.grupo.estaciones.find((e) => e.franja === f.franja && e.s === f.s));

function deCara(D: DemandasLosa, a: ArmadoLosa, x: DetalleGrupoLosa, f: FilaLosa, cara: Cara, que: string, leer: LeerEstacion | undefined): Omit<DesarrolloLosa, "fila"> | null {
  const s = new SeccionForjado(D, a, x, cara, leer);
  const { d, sec, nervio } = s;
  const h = 1000 * D.espesor;
  switch (que) {
    case "bending":
    case "as-min-elu": {
      // Con tracción de membrana manda el peor par, no el mayor momento
      const peor = D.inclinada && !nervio && x.grupo.estaciones.some((y) => (y.axil?.traccion ?? 0) > TRACCION_NULA) ? flexionAxil(x.parcial.h as number, x.parcial.fck as number, a.fyk, x.res, cara).peor(x.grupo.estaciones) : null;
      const e = peor?.e ?? estacionDe(x, f, x.esfuerzos.de[cara]);
      if (!e || f.comb === undefined) return null;
      s.seccion({ ancho: "flexion" });
      const factor = que === "as-min-elu" ? `${FACTOR_MINIMA_REDUCIDA}*` : "";
      const nota = factor ? { que: "Aprovechamiento: 1,2 veces lo solicitado, en lugar de la armadura mínima", articulo: `${A}§9.2.1.1(1)` } : AP;
      const de = { estacion: e, comb: f.comb, que: "momentos" as const };
      if (peor) {
        if (!Number.isFinite(peor.util)) return null;
        const limita = s.flexionConTraccion(peor.p.n, peor.MRd);
        s.momento(e, peor.p.m, f.comb, peor.p.n);
        d.bloque("Comparación");
        return { d, u: d.paso("u", "η", `${factor}max(m/MRd, n/NRt)`, "", nota), limita, de };
      }
      const limita = s.flexion();
      // Un nervio con tracción: el momento equivalente
      const par = e.axil && nervio ? e.axil[cara].find((p) => p.comb === f.comb && Math.abs(p.m + (p.n * D.espesor) / 2 - momentoEquivalente(e, cara, D.espesor).m) < 1e-12) : undefined;
      s.momento(e, par ? par.m : e[cara], f.comb, par ? par.n : null);
      if (nervio) d.paso("MEd", "M_{Ed}", par ? `(m + n*${h}/1000/2)*w` : "m*w", "kN·m", { que: par ? "El del nervio, con la tracción llevada a su armadura" : "El del nervio", modulo: x.esfuerzos[cara] });
      d.bloque("Comparación");
      return { d, u: d.paso("u", "η", `${factor}${nervio ? "MEd" : "m"}/MRd`, "", nota), limita, de };
    }
    case "bending-over": {
      s.seccion({ ancho: "flexion" });
      s.flexion();
      return { d, u: d.paso("u", "η", "x/xl", "", { que: "Por encima de 1, sobrearmada" }) };
    }
    case "cracking": {
      const e = estacionDe(x, f, x.esfuerzos.de[cara === "inferior" ? "cpInferior" : "cpSuperior"]);
      return e ? fisuracion(D, s, x, e, cara) : null;
    }
    case "as-min": {
      const m = getConcrete(x.parcial.fck as number);
      if (f.fila.article.includes("alternativa")) {
        s.seccion();
        d.bloque("Armadura mínima reducida", { nota: "En una losa de cimentación, donde no se llega a la mínima del Código, vale 1,2 veces la necesaria con este suelo." });
        d.paso("Amin", "A_{s,geo}", `${cuantiaGeometrica(a.fyk)}*b*h`, "mm²/m", { articulo: "EHE-08, tabla 42.3.5" });
        return { d, u: d.paso("u", "η", "Amin/As", "", AP) };
      }
      s.seccion({ ancho: "bruta" });
      d.bloque("Materiales");
      s.acero();
      d.dato("fctm", "f_{ctm}", m.fctm, "N/mm²", { que: "Resistencia media a tracción del hormigón" });
      d.bloque("Armadura mínima", { nota: "La que aguanta el momento que fisura la sección, para que no rompa sin avisar." });
      if (nervio) {
        const T = seccionT({ bf: x.res.bEff, hf: x.parcial.hFlange as number, bw: x.parcial.bWeb as number, h: x.parcial.h as number });
        moduloT(d, T, cara);
      } else d.paso("W", "W", "b*h^2/6", "mm³/m", { que: "Módulo resistente de la sección bruta" });
      d.paso("ffl", "f_{ctm,fl}", "max((1.6 - h/1000)*fctm, fctm)", "N/mm²", { que: "Resistencia a flexotracción", articulo: `${A}(3.23)` });
      d.paso("Amin", "A_{s,mín}", "W/(0.8*h)*ffl/fyd", `mm²${s.por}`, { articulo: `${A}(9.1)` });
      return { d, u: d.paso("u", "η", "Amin/As", "", AP) };
    }
    case "as-max": {
      s.seccion({ ancho: "bruta" });
      d.bloque("Armadura máxima");
      const mayor = Math.max(sec.As, sec.AsComp);
      if (mayor > sec.As) d.dato("Am", "A_{s,mayor}", mayor, `mm²${s.por}`, { que: "La de la otra cara, que es más" });
      d.paso("Amax", "A_{s,máx}", nervio ? `${CUANTIA_MAXIMA}*(bf*hf + bw*(h - hf))` : `${CUANTIA_MAXIMA}*b*h`, `mm²${s.por}`, { articulo: `${A}§9.2.1.1(3)` });
      return { d, u: d.paso("u", "η", mayor > sec.As ? "Am/Amax" : "As/Amax", "", AP) };
    }
    case "bar-spacing-maciza": {
      const b = s.barras(cara)[0]!;
      d.bloque("Separación máxima entre barras");
      d.dato("s", "s", b.separacion!, "mm", { que: `La de la parrilla, ${textoBarrasForjado(b)}: sigue sola fuera de los refuerzos` });
      d.dato("h", "h", h, "mm", { que: "Canto" });
      d.paso("smax", "s_{máx}", "min(3*h, 300)", "mm", { articulo: `${A}§9.3.1.1(3)` });
      return { d, u: d.paso("u", "η", "s/smax", "", AP) };
    }
    case "bar-spacing-impossible": {
      const [b, ...rs] = s.barras(cara);
      const todas = (l: BarrasForjado[]) => l.flatMap((y) => Array.from({ length: y.n ?? 0 }, () => y.diametro));
      const ancho = (l: number[]) => l.reduce((t, y) => t + y, 0) + (l.length - 1) * Math.max(20, ...l);
      const w = s.cerco;
      const capas = [todas([b!]), todas(rs)].filter((l) => l.length);
      const l = capas.reduce((p, y) => (ancho(y) > ancho(p) ? y : p));
      const cabe = ancho(l) <= (x.parcial.bWeb as number) - 2 * (x.parcial.cover as number) - 2 * w;
      d.bloque("Las barras no caben en el nervio", { nota: cabe ? "Una capa cabe a lo ancho, pero las dos no caben en el canto." : "Ni en una capa ni en dos: hay que poner menos barras, más gruesas, o un nervio más ancho." });
      d.dato("bw", "b_{w}", x.parcial.bWeb as number, "mm", { que: "Ancho del nervio" });
      d.dato("r", "r", x.parcial.cover as number, "mm", { que: "Recubrimiento" });
      if (w) d.dato("Dw", "Ø_{w}", w, "mm", { que: "Cercos" });
      d.paso("li", "b_{libre}", `bw - 2*r${w ? " - 2*Dw" : ""}`, "mm", { que: "Lo que hay para las barras" });
      d.paso("ne", "b_{nec}", `${l.join(" + ")}${l.length > 1 ? ` + ${l.length - 1}*max(20, ${Math.max(...l)})` : ""}`, "mm", { que: "Lo que ocupan las de una capa, con una barra o 20 mm entre ellas", articulo: `${A}§8.2` });
      return { d, u: Infinity };
    }
    case "bar-spacing": {
      if (!(f.aprovechamiento > 0)) {
        d.bloque("Separación entre las barras del nervio");
        return { d, u: d.dato("u", "η", 0, "", { que: "Hay una sola barra por capa: no hay separación que mirar" }) };
      }
      const [b, ...rs] = s.barras(cara);
      const una = [b!, ...rs].flatMap((y) => Array.from({ length: y.n ?? 0 }, () => y.diametro));
      const capas = [una, Array.from({ length: b!.n ?? 0 }, () => b!.diametro), rs.flatMap((y) => Array.from({ length: y.n ?? 0 }, () => y.diametro))];
      const w = s.cerco;
      const libre = (x.parcial.bWeb as number) - 2 * (x.parcial.cover as number) - 2 * w;
      const util = (l: number[]) => Math.max(20, ...l) / ((libre - l.reduce((t, y) => t + y, 0)) / (l.length - 1));
      const l = capas.find((y) => y.length > 1 && Math.abs(util(y) - f.aprovechamiento) < 1e-9);
      if (!l) throw new NoCuadra("la separación entre las barras del nervio no sale de ninguna de sus capas");
      d.bloque("Separación libre entre las barras del nervio");
      d.dato("bw", "b_{w}", x.parcial.bWeb as number, "mm", { que: "Ancho del nervio" });
      d.dato("r", "r", x.parcial.cover as number, "mm", { que: "Recubrimiento" });
      if (w) d.dato("Dw", "Ø_{w}", w, "mm", { que: "Cercos" });
      d.paso("s", "s", `(bw - 2*r${w ? " - 2*Dw" : ""} - (${l.join(" + ")}))/${l.length - 1}`, "mm", { que: l === una ? "Con todas en una capa" : "En la capa más apretada" });
      d.paso("smin", "s_{mín}", `max(20, ${Math.max(...l)})`, "mm", { que: "Una barra o 20 mm", articulo: `${A}§8.2` });
      return { d, u: d.paso("u", "η", "smin/s", "", AP) };
    }
    default:
      return null;
  }
}

/** El ancho de fisura (CE Anejo 19 §7.3.4), como el módulo de forjados. */
function fisuracion(D: DemandasLosa, s: SeccionForjado, x: DetalleGrupoLosa, e: EstacionLosa, cara: Cara): Omit<DesarrolloLosa, "fila"> {
  const { d, sec, nervio } = s;
  const m = getConcrete(x.parcial.fck as number);
  s.seccion({ ancho: "flexion" });
  const [comp, trac] = nervio ? [cara === "inferior" ? "bf" : "bw", "bw"] : ["b", "b"];
  d.bloque("Materiales");
  d.dato("fctm", "f_{ctm}", m.fctm, "N/mm²", { que: `Tracción media del hormigón de f_{ck} = ${x.parcial.fck as number} N/mm²` });
  d.dato("Ecm", "E_{cm}", m.Ecm * 1000, "N/mm²");
  d.dato("Es", "E_{s}", Es, "N/mm²");
  d.paso("n0", "n", "Es/Ecm", "", { que: "Coeficiente de equivalencia" });
  const comb = s.momento(e, cara === "inferior" ? e.cpInferior : e.cpSuperior, null, e.axil ? e.axil.cp : null);
  const Ms = cara === "inferior" ? x.esfuerzos.cpInferior : x.esfuerzos.cpSuperior;
  const conN = e.axil ? `(m + n*${1000 * D.espesor}/1000/2)` : "m";
  d.paso("Ms", "M_{cp}", nervio ? `${conN}*w` : conN, `kN·m${s.por}`, { que: `En la combinación casi permanente${e.axil ? ", con la tracción llevada a la armadura" : ""}`, modulo: Ms });
  anchoFisura(d, comp, trac, Math.max(...s.barras(cara).map((b) => b.diametro)), "El mayor de la cara", sec.wk, s.separadas(cara), s.cerco > 0);
  d.dato("wmax", "w_{máx}", sec.wkLim, "mm", { que: `Clase de exposición ${x.parcial.exposureClass as string}`, articulo: `${A}tabla 7.1` });
  return { d, u: d.paso("u", "η", "wk/wmax", "", AP), ...(comb ? { de: { estacion: e, comb, que: "momentos" as const } } : {}) };
}

function cortante(D: DemandasLosa, a: ArmadoLosa, x: DetalleGrupoLosa, f: FilaLosa, leer: LeerEstacion | undefined): Omit<DesarrolloLosa, "fila"> | null {
  const que = f.id.slice(2);
  const { res, grupo: g } = x;
  const cot1 = f.descripcion.includes("cot θ = 1");
  const deLaCara = g.cercos < 0 || cercosNoCuentan(D, g) ? cortantesPorCara(res, g, D).find((y) => y.cara === caraDe(f))?.de : undefined;
  const e = cot1 ? x.grupo.estaciones.find((y) => y.franja === f.franja && y.s === f.s && y.cortante !== null && (y.axil?.traccion ?? 0) > TRACCION_NULA) : estacionDe(x, f, deLaCara ?? x.esfuerzos.de.cortante);
  const nervio = g.seccion === "nervio";
  const cercos = g.cercos >= 0 && !(cercosNoCuentan(D, g) && que === "shear") ? a.cercos![g.cercos]!.cercos : null;
  const b = nervio ? "bw" : "b";
  const fck = x.parcial.fck as number;
  const regla = (titulo: string) => {
    const d = new Desarrollo();
    d.bloque(titulo);
    return d;
  };
  if (cercos && que === "slab-stirrup-h") {
    const d = regla("Canto de una losa con cercos");
    d.dato("h", "h", 1000 * D.espesor, "mm");
    d.dato("hmin", "h_{mín}", 200, "mm", { articulo: `${A}§9.3.2(1)` });
    return { d, u: d.paso("u", "η", "hmin/h", "", AP) };
  }
  // Los cercos van con el menor de los dos cantos útiles
  const cara: Cara = que === "shear" && !cercos ? caraDe(f) : res.vano.d <= res.apoyo.d ? "inferior" : "superior";
  const s = new SeccionForjado(D, a, x, cara, leer);
  const { d } = s;
  const unidad = `kN${s.por}`;
  const solicitado = (y: EstacionLosa) => {
    d.bloque("Comparación");
    if (nervio) {
      d.dato("v", "v_{Ed}", y.cortante!, "kN/m", { que: "Cortante de la losa en esa sección" });
      d.dato("w", "w", y.ancho, "m", { que: "Ancho de losa que lleva el nervio" });
      d.paso("VEd", "V_{Ed}", "v*w", "kN", { que: "El del nervio" });
    } else d.dato("VEd", "V_{Ed}", y.cortante!, "kN/m", { que: "Cortante solicitado" });
  };
  if (que === "shear" && !cercos) {
    if (!e || e.cortante === null) return null;
    const sec = cara === "inferior" ? res.vano : res.apoyo;
    s.seccion();
    d.bloque("Lo que aguanta el hormigón sin cercos", { nota: "Cuenta la armadura de la cara que tracciona en esa sección." });
    d.dato("fck", "f_{ck}", fck, "N/mm²");
    d.paso("k", "k", "min(1 + sqrt(200/d), 2)", "", { que: "Efecto del canto" });
    d.paso("ro", "ρ_{l}", `min(As/(${b}*d), 0.02)`, "", { que: "Cuantía de la armadura traccionada" });
    d.paso("v1", "v_{1}", "0.18/1.5*k*(100*ro*fck)^(1/3)", "N/mm²", { articulo: `${A}(6.2a)` });
    d.paso("v2", "v_{mín}", "0.051/1.5*k^1.5*sqrt(fck)", "N/mm²", { que: "Lo que aguanta como mínimo", articulo: `${A}(6.3N)` });
    const quita = D.inclinada ? reduccionCortante(D, g.seccion, e, sec.d) : 0;
    if (quita > 0) {
      d.dato("nt", "n_{Ed}", e.axil!.traccion, "kN/m", { que: "Tracción de la losa en su plano" });
      const { Ac } = seccionAxil(D, g.seccion);
      d.dato("Ac", "A_{c}", Ac, "mm²", { que: "Hormigón que la lleva" });
      d.paso("sc", "σ_{t}", nervio ? `nt*${e.ancho}*1000/Ac` : "nt*1000/Ac", "N/mm²", { que: "Tensión de tracción" });
    }
    d.paso("VRdc", "V_{Rd,c}", quita > 0 ? `max((max(v1, v2) - 0.15*sc)*${b}*d/1000, 0)` : `max(v1, v2)*${b}*d/1000`, unidad, { ...(quita > 0 ? { que: "La tracción le quita resistencia" } : {}), articulo: `${A}§6.2.2(1)` });
    const limita = d.valor("v2") > d.valor("v1") ? "la resistencia mínima del hormigón, que no depende de la armadura" : "el hormigón, con la armadura de flexión que tiene";
    solicitado(e);
    return { d, u: d.paso("u", "η", "VEd/VRdc", "", AP), limita, de: { estacion: e, comb: e.combCortante, que: "cortante" } };
  }
  if (!cercos) return null;
  if (que === "slab-stirrup-st" || que === "stirrup-spacing-max") {
    s.seccion();
    d.bloque(que === "stirrup-spacing-max" ? "Separación de los cercos" : "Separación entre ramas, a lo ancho");
    if (que === "stirrup-spacing-max") {
      d.dato("s", "s", cercos.separacion, "mm");
      d.paso("smax", "s_{máx}", "min(0.75*d, 300)", "mm", { articulo: `${A}§9.2.2(6)` });
    } else {
      d.paso("s", "s_{t}", `1000/${ramasDe(cercos)}`, "mm", { que: `Con ${ramasDe(cercos)} ramas por metro` });
      d.paso("smax", "s_{t,máx}", "1.5*d", "mm", { articulo: `${A}§9.3.2(4)` });
    }
    return { d, u: d.paso("u", "η", "s/smax", "", AP) };
  }
  const Asw = `${ramasDe(cercos)}*${getBarArea(cercos.diametro)}`;
  const queAsw = `Ø${cercos.diametro}, ${ramasDe(cercos) === 1 ? "una rama" : `${ramasDe(cercos)} ramas`}${nervio ? "" : " por metro"}`;
  if (que === "stirrup-legs-spacing") {
    s.seccion();
    d.bloque("Separación entre ramas, a lo ancho");
    d.paso("s", "s_{t}", `(bw - 2*r - Dw)/${ramasDe(cercos) - 1}`, "mm", { que: `Con ${ramasDe(cercos)} ramas` });
    d.paso("smax", "s_{t,máx}", "min(0.75*d, 600)", "mm", { articulo: `${A}§9.2.2(8)` });
    return { d, u: d.paso("u", "η", "s/smax", "", AP) };
  }
  if (que === "rho-w-min") {
    d.bloque("Cuantía mínima de cercos");
    d.dato(b, nervio ? "b_{w}" : "b", nervio ? (x.parcial.bWeb as number) : 1000, "mm");
    d.dato("s", "s", cercos.separacion, "mm", { que: "Separación de los cercos" });
    d.paso("Asw", "A_{sw}", Asw, "mm²", { que: queAsw });
    d.dato("fck", "f_{ck}", fck, "N/mm²");
    d.dato("fyk", "f_{yk}", a.fyk, "N/mm²");
    d.paso("rw", "ρ_{w}", `Asw/(s*${b})`, "", { articulo: `${A}(9.4)` });
    d.paso("rmin", "ρ_{w,mín}", "0.08*sqrt(fck)/fyk", "", { articulo: `${A}§9.2.2(5)` });
    return { d, u: d.paso("u", "η", "rmin/rw", "", AP) };
  }
  if (!e || e.cortante === null || (que !== "shear" && que !== "shear-max")) return null;
  s.seccion();
  s.materiales();
  d.bloque("Cortante con cercos", { nota: "El hormigón fisurado forma bielas comprimidas y los cercos las cosen. Manda la menor de las dos resistencias." });
  d.paso("z", "z", "0.9*d", "mm", { que: "Brazo mecánico", articulo: `${A}§6.2.3(1)` });
  d.dato("cot", "cot θ", cot1 ? 1 : COT_THETA_CORTANTE, "", { que: cot1 ? "Bielas a 45°: la losa está traccionada en su plano" : "Inclinación de las bielas: la mayor que admite el Código", articulo: `${A}§6.2.3(2)` });
  d.dato("s", "s", cercos.separacion, "mm", { que: "Separación de los cercos" });
  d.paso("Asw", "A_{sw}", Asw, "mm²", { que: queAsw });
  const VRds = d.paso("VRds", "V_{Rd,s}", "Asw/s*z*fyd*cot/1000", unidad, { que: "Lo que aguantan los cercos", articulo: `${A}(6.8)`, modulo: cot1 ? res.VRds / 2 : res.VRds });
  d.dato("fck", "f_{ck}", fck, "N/mm²");
  d.paso("nu1", "ν_{1}", "0.6*(1 - fck/250)", "", { que: "Reducción del hormigón fisurado", articulo: `${A}(6.6)` });
  const VRdm = d.paso("VRdmax", "V_{Rd,máx}", `nu1*fcd*${b}*z/(cot + 1/cot)/1000`, unidad, { que: "Lo que aguantan las bielas", articulo: `${A}(6.9)`, modulo: cot1 ? 1.25 * res.VRdmax : res.VRdmax });
  d.paso("VRd", "V_{Rd}", "min(VRds, VRdmax)", unidad);
  solicitado(e);
  const de = { estacion: e, comb: e.combCortante, que: "cortante" as const };
  return que === "shear" ? { d, u: d.paso("u", "η", "VEd/VRd", "", AP), limita: VRds <= VRdm ? "los cercos" : "las bielas del hormigón", de } : { d, u: d.paso("u", "η", "VEd/VRdmax", "", AP), de };
}

/** La cara de una fila de cortante sin cercos, de su texto («ρl de la cara superior»). */
const caraDe = (f: FilaLosa): Cara => (f.descripcion.includes("de la cara superior") ? "superior" : "inferior");

// ─── Lo que comparten con las viguetas (`viguetas.ts`) ──────────────────────────────────────────

/** El momento que agota una sección sin axil, con `As`, `d`, `fyd`, `fcd`, `Es` y sus anchos ya dados. `T`: comprime la capa. Deja `MRd`. */
export function agotamientoFlexion(d: Desarrollo, sec: { x: number; MRd: number; branch?: string }, T: boolean, nervio: boolean, por: string): string {
  const ancho = T ? "bf" : nervio ? "bw" : "b";
  d.bloque("Agotamiento a flexión", { nota: `El hormigón comprimido se toma como un bloque uniforme de 0,8·x de alto.${nervio && !T ? " Con la tracción arriba comprime el nervio, no la capa." : ""}` });
  d.paso("xl", "x_{lím}", "0.0035/(0.0035 + fyd/Es)*d", "mm", { que: "Hasta esta fibra neutra el acero llega a plastificar" });
  const xl = d.valor("xl");
  if (T && sec.branch === "t-real") {
    d.paso("x0", "x_{0}", "As*fyd/(0.8*bf*fcd)", "mm", { que: "Fibra neutra si sólo comprimiera la capa: sale de ella, y comprime también el nervio" });
    d.paso("Af", "A_{sf}", "(bf - bw)*hf*fcd/fyd", "mm²", { que: "El acero que equilibra las alas" });
    d.paso("x", "x", "(As - Af)*fyd/(0.8*bw*fcd)", "mm", { que: "Fibra neutra", modulo: sec.x });
    if (sec.x > xl) d.paso("MRd", "M_{Rd}", "(0.8*xl*bw*fcd*(d - 0.4*xl) + Af*fyd*(d - hf/2))/1000000", "kN·m", { que: "Con más acero del que plastifica: manda el hormigón", articulo: `${A}§6.1`, modulo: sec.MRd });
    else d.paso("MRd", "M_{Rd}", "((As - Af)*fyd*(d - 0.4*x) + Af*fyd*(d - hf/2))/1000000", "kN·m", { articulo: `${A}§6.1`, modulo: sec.MRd });
  } else {
    d.paso("x", "x", `As*fyd/(0.8*${ancho}*fcd)`, "mm", { que: "Fibra neutra: la que equilibra las fuerzas", modulo: sec.x });
    if (sec.x > xl) d.paso("MRd", "M_{Rd}", `0.8*xl*${ancho}*fcd*(d - 0.4*xl)/1000000`, `kN·m${por}`, { que: "Con más acero del que plastifica: manda el hormigón", articulo: `${A}§6.1`, modulo: sec.MRd });
    else d.paso("MRd", "M_{Rd}", "As*fyd*(d - 0.4*x)/1000000", `kN·m${por}`, { articulo: `${A}§6.1`, modulo: sec.MRd });
  }
  return sec.x > xl ? "el hormigón comprimido" : "la armadura traccionada";
}

/** El módulo resistente de la T bruta en la fibra que tracciona. Deja `W`. */
export function moduloT(d: Desarrollo, T: { Winf: number; Wsup: number }, cara: "inferior" | "superior"): void {
  d.paso("yg", "y_{g}", "(bf*hf*hf/2 + bw*(h - hf)*(h + hf)/2)/(bf*hf + bw*(h - hf))", "mm", { que: "Centro de gravedad de la T, desde arriba" });
  d.paso("I", "I", "bf*hf^3/12 + bf*hf*(yg - hf/2)^2 + bw*(h - hf)^3/12 + bw*(h - hf)*((h + hf)/2 - yg)^2", "mm⁴", { que: "Inercia de la sección bruta" });
  d.paso("W", "W", cara === "inferior" ? "I/(h - yg)" : "I/yg", "mm³", { que: "Módulo resistente de la fibra que tracciona", modulo: cara === "inferior" ? T.Winf : T.Wsup });
}

/** El ancho de fisura (CE Anejo 19 §7.3.4) de una sección con `As`, `d`, `n0`, `Ms`, `fctm`, `Es` y `r` ya dados. Deja `wk`. */
export function anchoFisura(d: Desarrollo, comp: string, trac: string, diametro: number, queDiametro: string, wk: number, largo = false, cerco = false): void {
  d.bloque("Tensión del acero en servicio", { nota: "Con la sección fisurada: el hormigón sólo trabaja a compresión." });
  d.paso("x", "x", `(sqrt((n0*As)^2 + 2*${comp}*n0*As*d) - n0*As)/${comp}`, "mm", { que: "Fibra neutra" });
  d.paso("I", "I_{f}", `${comp}*x^3/3 + n0*As*(d - x)^2`, "mm⁴", { que: "Inercia de la sección fisurada" });
  d.paso("ss", "σ_{s}", "n0*Ms*1000000*(d - x)/I", "N/mm²");
  d.bloque("Separación entre fisuras");
  d.paso("hc", "h_{c,ef}", "min(2.5*(h - d), (h - x)/3, h/2)", "mm", { que: "Altura de hormigón que tracciona con las barras", articulo: `${A}§7.3.2(3)` });
  d.paso("re", "ρ_{p,ef}", `As/(${trac}*hc)`, "", { articulo: `${A}(7.10)` });
  d.dato("phi", "Ø", diametro, "mm", { que: queDiametro });
  if (largo) d.paso("sr", "s_{r,máx}", "1.3*(h - x)", "mm", { que: "Con las barras a más de 5·(c + Ø/2)", articulo: `${A}(7.14)` });
  else d.paso("sr", "s_{r,máx}", `3.4*${cerco ? "(r + Dw)" : "r"} + 0.425*0.8*0.5*phi/re`, "mm", { articulo: `${A}(7.11)` });
  d.bloque("Ancho de fisura");
  d.paso("e", "ε_{sm} − ε_{cm}", "max((ss - 0.4*fctm/re*(1 + n0*re))/Es, 0.6*ss/Es)", "", { que: "Lo que se alarga el acero más que el hormigón", articulo: `${A}(7.9)` });
  d.paso("wk", "w_{k}", "sr*e", "mm", { articulo: `${A}(7.8)`, modulo: wk });
}

/** Las reglas de las capas de una parrilla. */
function capas(D: DemandasLosa, a: ArmadoLosa, f: FilaLosa, que: "capas" | "libre"): Omit<DesarrolloLosa, "fila"> {
  const { capas: cs, cerco } = capasLosa(D, a, f.seccion === "abaco" ? "abaco" : "maciza");
  const d = new Desarrollo();
  const mayor = (k: ArmaduraForjado) => Math.max(cs[k].base.diametro, ...cs[k].refuerzos.map((r) => r.barras.diametro));
  if (que === "capas") {
    d.bloque("Las cuatro capas de la parrilla, en el canto");
    d.dato("h", "h", 1000 * D.espesor, "mm", { que: "Canto" });
    if (cerco) d.paso("r", "r", `${a.recubrimiento} + ${cerco}`, "mm", { que: `Recubrimiento más los cercos, de Ø${cerco}` });
    else d.dato("r", "r", a.recubrimiento, "mm", { que: "Recubrimiento" });
    d.paso("S", "ΣØ", [mayor("x-inf"), mayor("y-inf"), mayor("x-sup"), mayor("y-sup")].join(" + "), "mm", { que: "Las barras más gruesas de X e Y, abajo y arriba" });
    d.paso("l", "l", `max(20, ${mayor("y-inf")}, ${mayor("y-sup")})`, "mm", { que: "Lo que tiene que quedar libre entre las dos capas de dentro", articulo: `${A}§8.2(2)` });
    d.paso("H", "h_{nec}", "2*r + S + l", "mm");
    return { d, u: d.paso("u", "η", "H/h", "", AP) };
  }
  const arm = f.armadura!;
  const c = cs[arm];
  const r = f.refuerzos.length ? c.refuerzos.find((y) => y.indice === f.refuerzos[0])!.barras : null;
  d.bloque("Distancia libre entre las barras de una capa");
  d.dato("s1", "s_{base}", c.base.separacion, "mm", { que: `La base, Ø${c.base.diametro}` });
  if (r) d.dato("s2", "s_{ref}", r.separacion, "mm", { que: `El refuerzo ${f.refuerzos[0]! + 1}, Ø${r.diametro}, intercalado` });
  const o = Math.max(c.base.diametro, r?.diametro ?? 0);
  d.paso("l", "s", r ? `1/(1/s1 + 1/s2) - ${o}` : `s1 - ${o}`, "mm", { que: "Lo que queda libre entre dos barras" });
  d.paso("lmin", "s_{mín}", `max(20, ${o})`, "mm", { que: "Una barra o 20 mm", articulo: `${A}§8.2(2)` });
  return { d, u: f.aprovechamiento === Infinity ? Infinity : d.paso("u", "η", "lmin/l", "", AP) };
}
