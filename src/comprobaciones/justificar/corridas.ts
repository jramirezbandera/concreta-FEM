/**
 * JU5 (`docs/fem3d/justificacion.md` §10): el desarrollo de las comprobaciones de la zapata corrida de un muro y de la común
 * a todo él. Cada fila trae con qué se ha sacado (`OrigenCorrida`): la ventana de 1 m que manda, con su carga, o el
 * tramo entero, la esquina o la junta. Lo de las vigas centradoras es de las vigas de cimentación.
 */
import type { DatosArmado, BarrasZapata } from "../armado.ts";
import { cuantiaGeometrica } from "../armado.ts";
import { tierrasCorrida, type CorridaCompleta } from "../armadoCorridas.ts";
import { areaPorMetro, cortanteResistente } from "../combinadas.ts";
import type { DatosZapata } from "../comprobar/zapatas.ts";
import { getConcrete, getFyd } from "../concreta/data/materials.ts";
import { getBarArea } from "../concreta/data/rebar.ts";
import type { OrigenComun } from "../corridaComun.ts";
import type { FilaCorrida, OrigenCorrida, VentanaCorrida } from "../corridas.ts";
import { origenDe } from "../origenFila.ts";
import { flexion, resisteCortante } from "./combinadas.ts";
import { Desarrollo, NoCuadra } from "./desarrollo.ts";
import { bloqueAgotamiento } from "./seccionAgotada.ts";
import { desarrolloVigaCimentacion } from "./vigasCimentacion.ts";

const A = "CE Anejo 19 ";
const SE = "CTE DB-SE-C ";
const EHE = "EHE-08 58.4.1.1";
const uso = { que: "Aprovechamiento" };

export interface DesarrolloCorrida {
  d: Desarrollo;
  u: number | null;
  limita?: string;
  /** Para el desglose por hipótesis: lo que da el muro en esa ventana, por metro y por caso base, en la base de la zapata. */
  de?: { comb: string; n: number; porBase: Float64Array; columnas: { j: number; nombre: string; unidad: string }[]; donde: string };
}

const texto = (b: BarrasZapata) => `Ø${b.diametro}/${b.separacion}`;
const metro = (b: BarrasZapata) => `${getBarArea(b.diametro)}/${b.separacion}*1000`;

class Corrida {
  readonly d = new Desarrollo();
  private readonly z: CorridaCompleta;
  private readonly o: DatosZapata;
  private readonly t: number;
  constructor(z: CorridaCompleta, o: DatosZapata, t: number) {
    [this.z, this.o, this.t] = [z, o, t];
  }

  private get tierras(): boolean {
    const x = tierrasCorrida(this.z, this.o.tierras);
    return x.izquierda > 0 || x.derecha > 0;
  }

  /** La sección a través del muro. Deja `t`, `vi`, `vd`, `h`, `B` y, si no va centrada, `yc`. */
  seccion(sec: { vi: number; vd: number }): void {
    const { d } = this;
    d.bloque("Zapata", { nota: "Por metro de muro." });
    d.dato("t", "t", this.t, "m", { que: "Espesor del muro" });
    d.dato("vi", "v_{izq}", sec.vi, "m", { que: "Vuelo a la izquierda" });
    d.dato("vd", "v_{der}", sec.vd, "m", { que: "Vuelo a la derecha" });
    d.dato("h", "h", this.z.h, "m", { que: "Canto" });
    d.paso("B", "B", "t + vi + vd", "m", { que: "Ancho" });
    d.paso("yc", "y_{c}", "(vd - vi)/2", "m", { que: "Lo que su centro se aparta del eje del muro, hacia la derecha" });
  }
  /** La carga de la ventana. Deja `N`, `M` y, si se pide, `H`. */
  carga(o: VentanaCorrida, horizontal = false): void {
    const { d } = this;
    d.bloque(`Lo que baja por el muro, ${o.donde}`, { nota: `En la ventana de un metro que manda, por metro y en la cara de abajo de la zapata.${o.c.pesimos ? " Con los signos del sismo que dan el peor resultado." : ""}${o.centradora ? " El axil lleva lo que añade la viga centradora." : ""}` });
    d.dato("N", "N", o.c.N, "kN/m");
    d.dato("M", "M", o.c.M, "kN·m/m", { que: "Respecto al eje del muro; positivo, hacia la derecha" });
    if (horizontal) d.dato("H", "H", o.c.H, "kN/m", { que: "Lo que empuja de lado" });
  }
  /** El peso de la zapata y de sus tierras. Deja `W` y, con `momento`, `Mw`. */
  pesos(o: VentanaCorrida, momento: boolean): void {
    const { d } = this;
    const x = tierrasCorrida(this.z, this.o.tierras);
    if (this.tierras) {
      d.dato("gt", "γ_{t}", this.o.pesoEspecifico, "kN/m³", { que: "Peso específico de las tierras" });
      d.dato("hi", "t_{izq}", x.izquierda, "m", { que: "Tierras encima, a la izquierda" });
      d.dato("hd", "t_{der}", x.derecha, "m", { que: "A la derecha" });
    }
    d.paso("W", "W", `25*B*h${this.tierras ? " + gt*(hi*vi + hd*vd)" : ""}`, "kN/m", { que: "Peso de la zapata y de las tierras que tiene encima", modulo: o.W });
    if (momento) d.paso("Mw", "M_{W}", `25*B*h*yc${this.tierras ? " + gt*(hd*vd*(t + vd)/2 - hi*vi*(t + vi)/2)" : ""}`, "kN·m/m", { que: "Su momento respecto al eje del muro", modulo: o.momW, ruido: 1e-9 });
    d.paso("V", "V", "N + W", "kN/m", { que: "Todo lo que llega al terreno" });
  }

  terreno(o: Extract<OrigenCorrida, { que: "vuelco" | "presion" | "deslizamiento" }>): number {
    const { d } = this;
    const uniforme = o.modo !== "lineal";
    this.seccion(o.sec);
    this.carga(o, o.que === "deslizamiento");
    const conMomento = !uniforme || (o.que === "deslizamiento" && o.modo === "uniforme");
    this.pesos(o, conMomento);
    if (o.que === "deslizamiento") {
      const sis = o.c.situacion === "GEO-SIS";
      if (o.modo === "uniforme" && o.Hs !== null) {
        d.bloque("El par de la zapata excéntrica", { nota: "La presión se toma uniforme porque el muro lleva el par hasta el forjado que lo sujeta; ese par vuelve abajo como una fuerza horizontal." });
        d.dato("Hs", "z", o.Hs, "m", { que: "Altura del forjado sobre la base" });
        d.paso("Hp", "H_{par}", "abs(V*yc - (M + Mw))/(Hs + h)", "kN/m");
      }
      d.bloque("Comparación");
      d.dato("mu", "μ", this.o.rozamiento, "", { que: "Rozamiento entre la zapata y el terreno" });
      d.paso("Rd", "R_{d}", "mu*V", "kN/m", { que: "Lo que resiste la base", articulo: `${SE}4.4.1` });
      d.dato("gr", "γ_{R}", sis ? 1.1 : 1.5, "", { que: `La seguridad que se pide${sis ? " con sismo" : ""}`, articulo: `${SE}tabla 2.1` });
      return d.paso("u", "η", `gr*${d.tiene("Hp") ? "(abs(H) + Hp)" : "abs(H)"}/Rd`, "", uso);
    }
    if (o.que === "vuelco") {
      d.bloque("Vuelco", { nota: `Se limita lo que la carga se aparta del centro.${o.Hs !== null ? " Aquí sólo informa: un forjado sujeta el muro." : ""}` });
      d.paso("e", "e", "abs((M + Mw)/V - yc)", "m", { que: "Lo que la carga se aparta del centro de la zapata" });
      d.paso("el", "e_{lím}", "B/4", "m", { que: "Un cuarto del ancho" });
      return d.paso("u", "η", "e/el", "", uso);
    }
    d.bloque("Presión sobre el terreno", { nota: uniforme ? (o.modo === "centradoras" ? "Uniforme: la viga centradora equilibra el par de la zapata." : "Uniforme: el muro lleva el par de la zapata excéntrica hasta el forjado.") : "Sobre la parte de la zapata que tiene la carga en su centro." });
    if (!uniforme) {
      d.paso("e", "e", "abs((M + Mw)/V - yc)", "m", { que: "Lo que la carga se aparta del centro" });
      if (!(d.valor("e") < d.valor("B") / 2)) {
        d.bloque("La carga cae fuera de la zapata", { nota: "Se aparta más de medio ancho: no hay presión que la equilibre." });
        return Infinity;
      }
      d.paso("Be", "B*", "B - 2*e", "m", { que: "Ancho equivalente", articulo: `${SE}4.3.1.3` });
    }
    d.paso("qb", "q_{b}", uniforme ? "V/B" : "V/Be", "kN/m²");
    this.admisible(o.adm, o.c.situacion === "GEO-SIS");
    return d.paso("u", "η", "qb/sa", "", uso);
  }
  private admisible(adm: number, sismo: boolean): void {
    this.d.dato("sa", "σ_{adm}", adm, "kN/m²", { que: `Tensión admisible del terreno${sismo ? ", con sismo" : ""}, de los datos de la obra` });
  }

  /**
   * Lo que empuja el terreno entre una sección y el borde de un vuelo, a la distancia `l` una de otro: deja `F` (kN/m) y
   * `Sf`, su momento respecto a esa sección (kN·m/m).
   */
  private empuje(o: Extract<OrigenCorrida, { que: "tirante" | "flexion" | "cortante" }>, l: string, que: string): void {
    const { d } = this;
    const uniforme = o.modo !== "lineal";
    d.bloque("Presión con la que se arma", {
      nota: o.conPeso ? "Lo que baja por el muro cae fuera de la zapata, aunque con su peso no vuelca: se arma con todo el peso, del lado seguro." : `Sin el peso de la zapata ni el de las tierras, que no la doblan.${uniforme ? " Uniforme." : ""}`,
    });
    const [N, M] = o.conPeso ? ["V", "(M + Mw)"] : ["N", "M"];
    const lineal = (r0: string, r1: string, qa: string, qb: string) => {
      d.paso("l", "ℓ", l, "m", { que });
      d.paso("r0", "r_{0}", r0, "m", { que: "Dónde empieza la presión, desde ahí" });
      d.paso("r1", "r_{1}", r1, "m", { que: "Dónde acaba" });
      d.paso("qa", "σ_{0}", qa, "kN/m²", { que: "La presión en el primero" });
      d.paso("qz", "σ_{1}", qb, "kN/m²", { que: "En el segundo" });
    };
    if (uniforme) {
      d.paso("q", "σ", `${N}/B`, "kN/m²");
      d.paso("l", "ℓ", l, "m", { que });
      d.paso("F", "F", "q*l", "kN/m", { que: "Lo que empuja en ese largo" });
      d.paso("Sf", "S", "q*l^2/2", "kN·m/m", { que: "Su momento respecto a la primera" });
      return;
    }
    d.paso("e", "e", `${M}/${N} - yc`, "m", { que: "Lo que la carga se aparta del centro, hacia la derecha" });
    const e = d.valor("e");
    const cargado = e >= 0 === (o.lado === "derecha");
    if (Math.abs(e) <= d.valor("B") / 6) {
      d.paso("sm", "σ_{máx}", `${N}/B*(1 + 6*abs(e)/B)`, "kN/m²", { que: "En el borde hacia el que cae la carga" });
      d.paso("sn", "σ_{mín}", `${N}/B*(1 - 6*abs(e)/B)`, "kN/m²", { que: "En el otro" });
      if (cargado) lineal("0", "l", "sm - (sm - sn)*l/B", "sm");
      else lineal("0", "l", "sn + (sm - sn)*l/B", "sn");
    } else {
      d.paso("c", "c", "3*(B/2 - abs(e))", "m", { que: "La zapata despega por un borde: sólo apoya en este ancho" });
      d.paso("sm", "σ_{máx}", `2*${N}/c`, "kN/m²", { que: "En el borde hacia el que cae la carga" });
      if (cargado) lineal("max(l - c, 0)", "l", "sm*(c - l + r0)/c", "sm");
      else lineal("0", "max(c - (B - l), 0)", "sm*r1/c", "0");
    }
    d.paso("F", "F", "(qa + qz)/2*(r1 - r0)", "kN/m", { que: "Lo que empuja entre las dos" });
    d.paso("Sf", "S", "(r1 - r0)*(qa*(2*r0 + r1) + qz*(r0 + 2*r1))/6", "kN·m/m", { que: "Su momento respecto a esa sección" });
  }

  materiales(): void {
    const { d, o } = this;
    d.bloque("Materiales");
    d.dato("fck", "f_{ck}", o.fck, "N/mm²", { que: "Hormigón" });
    d.dato("fcd", "f_{cd}", getConcrete(o.fck).fcd, "N/mm²", { que: "Con γ_{c} = 1,5" });
    d.dato("fyk", "f_{yk}", o.fyk, "N/mm²", { que: "Acero de las armaduras" });
    d.paso("fyd", "f_{yd}", "fyk/1.15", "N/mm²", { modulo: getFyd(o.fyk) });
  }

  vuelo(o: Extract<OrigenCorrida, { que: "tirante" | "flexion" | "cortante" }>): number {
    const { d, z } = this;
    const tr = z.inferior.transversal;
    const v = o.lado === "izquierda" ? "vi" : "vd";
    this.seccion(o.sec);
    this.carga(o);
    if (o.conPeso) this.pesos(o, true);
    const formula = `h*1000 - ${this.o.recubrimiento} - ${tr.diametro}/2`;
    const dt = z.h * 1000 - this.o.recubrimiento - tr.diametro / 2;
    if (o.que === "tirante") {
      this.empuje(o, `t/2 + ${v}`, "Del eje del muro al borde");
      d.bloque("Biela y tirante", { nota: "El vuelo es rígido (como mucho dos cantos): la carga baja al terreno por bielas inclinadas y las barras de abajo las atan." });
      d.paso("dt", "d", formula, "mm", { que: "Canto útil de las barras transversales" });
      d.paso("Td", "T_{d}", "max(Sf - 0.25*t*F, 0)/(0.85*dt/1000)", "kN/m", { que: "Tracción de las barras", articulo: EHE, modulo: o.valor, ruido: 1e-9 });
      this.materiales();
      d.bloque("Comparación");
      d.paso("As", "A_{s}", metro(tr), "mm²/m", { que: `La que lleva, ${texto(tr)}` });
      d.paso("TR", "T_{Rd}", "As*min(fyd, 400)/1000", "kN/m", { que: "En un tirante el acero no pasa de 400 N/mm², para que no fisure", articulo: `${A}§6.5 · EHE-08 40.2` });
      return d.paso("u", "η", "Td/TR", "", uso);
    }
    if (o.que === "flexion") {
      this.empuje(o, `${v} + ${o.S1}*t`, "De la sección de cálculo, algo dentro del muro, al borde");
      d.bloque("Flexión del vuelo", { nota: "El vuelo es flexible (más de dos cantos): trabaja como una ménsula." });
      d.paso("M", "M_{Ed}", "abs(Sf)", "kN·m/m", { modulo: o.valor });
      this.materiales();
      const [u, r] = flexion(d, tr, "1", 1, dt, formula, getConcrete(this.o.fck).fcd, getFyd(this.o.fyk));
      return r ? Infinity : u!;
    }
    this.empuje(o, `${v} - ${dt}/1000`, "De la sección a un canto útil de la cara del muro al borde");
    d.bloque("Cortante del vuelo");
    d.paso("V", "V_{Ed}", "F", "kN/m", { modulo: o.valor });
    resisteCortante(d, this.o.fck, metro(tr), texto(tr), "1000", dt, cortanteResistente(1000, dt, areaPorMetro(tr) / (1000 * dt), this.o.fck));
    return d.paso("u", "η", "V/VR", "", uso);
  }

  /** Una cara sin armadura, con la tracción del hormigón. `M` ya está; el ancho, en metros (`null`, un metro). */
  masa(ancho: string | null): number {
    const { d } = this;
    d.bloque("Lo que aguanta el hormigón solo", { nota: "Esa cara no lleva armadura." });
    if (!d.tiene("h")) d.dato("h", "h", this.z.h, "m", { que: "Canto" });
    d.dato("fctm", "f_{ctm}", getConcrete(this.o.fck).fctm, "N/mm²", { que: "Resistencia media a tracción del hormigón" });
    d.paso("Mcr", "M_{Rd}", `0.7*fctm/1.5*1000*${ancho ? `${ancho}*` : ""}h^2/6`, ancho ? "kN·m" : "kN·m/m", { articulo: `${A}§12.6.1` });
    d.bloque("Comparación");
    return d.paso("u", "η", "M/Mcr", "", uso);
  }

  arranque(o: Extract<OrigenCorrida, { que: "arranque" }>): number {
    const { d } = this;
    this.seccion(o.sec);
    this.carga(o, true);
    d.bloque("El par que toma el muro", { nota: "La zapata excéntrica apoya con una presión uniforme: el par que sobra lo lleva el arranque del muro." });
    d.paso("Ma", "M_{Ed}", "abs(N*yc - H*h)", "kN·m/m", { que: `Tracciona la cara ${o.tracciona}` });
    if (o.MRd === null) {
      d.bloque("Lo que aguanta la sección", { nota: "Con ese axil la sección ya está agotada: no queda momento que resistir." });
      return Infinity;
    }
    const a = o.arranque;
    const [ten, com] = o.tracciona === "izquierda" ? [a.izquierda, a.derecha] : [a.derecha, a.izquierda];
    const m = getConcrete(a.fck);
    const h = this.t * 1000;
    const R = bloqueAgotamiento(d, { b: 1000, h, fcd: m.fcd, fyd: getFyd(a.fyk), epsC2: m.eps_c2, epsCu: m.eps_cu, nExp: m.n, barras: [{ v: ten.c - h / 2, w: 0, area: ten.As }, { v: h / 2 - com.c, w: 0, area: com.As }] }, o.c.N, 1, 0, { por: "/m", nombres: ["Cara que tracciona", "La otra"], dibujo: false });
    if (Math.abs(R - o.MRd) > 3e-3 * R + 0.01) throw new NoCuadra(`el momento de la sección es ${R} y la comprobación toma ${o.MRd}`);
    d.dato("MRd", "M_{Rd}", o.MRd, "kN·m/m", { que: "El de la comprobación" });
    d.bloque("Comparación");
    return d.paso("u", "η", "Ma/MRd", "", uso);
  }

  solido(o: Extract<OrigenCorrida, { que: "solido" }>): number {
    const { d } = this;
    d.bloque("El tramo entero", { nota: "El muro tira de su zapata en alguna parte: reparte a lo largo, como una viga de gran canto, y se comprueba todo a la vez." });
    d.dato("L", "L", o.L, "m", { que: "Largo del tramo" });
    d.dato("B", "B", o.sec.B, "m", { que: "Ancho de la zapata" });
    d.dato("N", "N", o.c.N, "kN", { que: "Lo que baja por el muro" });
    d.dato("ML", "M_{L}", o.c.ML, "kN·m", { que: "Su momento a lo largo del muro" });
    d.dato("W", "W", o.W, "kN", { que: "Peso de la zapata y de sus tierras" });
    d.paso("V", "V", "N + W", "kN");
    d.paso("eL", "e_{L}", "abs(ML)/V", "m", { que: "Lo que la carga se aparta a lo largo" });
    if (o.adm === undefined) {
      d.bloque("Comparación");
      d.paso("el", "e_{lím}", "L/4", "m", { articulo: `${SE}4.4.1` });
      return d.paso("u", "η", "eL/el", "", uso);
    }
    if (o.uniforme) d.dato("eB", "e_{B}", 0, "m", { que: "A lo ancho, el par lo lleva otra pieza" });
    else {
      d.dato("Mb", "M_{B}", o.c.M + o.momW - o.sec.yc * (o.c.N + o.W), "kN·m", { que: "Momento a lo ancho, respecto al centro de la zapata y con los pesos" });
      d.paso("eB", "e_{B}", "abs(Mb)/V", "m", { que: "Lo que se aparta a lo ancho" });
    }
    return this.equivalente("L", "B", "eL", "eB", o.adm, o.c.situacion === "GEO-SIS");
  }
  private equivalente(L: string, B: string, eL: string, eB: string, adm: number, sismo: boolean): number {
    const { d } = this;
    d.bloque("Presión sobre el terreno", { nota: "Sobre la parte de la zapata que tiene la carga en su centro." });
    d.paso("Le", "L*", `${L} - 2*${eL}`, "m", { articulo: `${SE}4.3.1.3` });
    d.paso("Be", "B*", `${B} - 2*${eB}`, "m");
    if (!(d.valor("Le") > 0 && d.valor("Be") > 0)) {
      d.bloque("La carga cae fuera de la zapata", { nota: "No hay presión que la equilibre." });
      return Infinity;
    }
    d.paso("qb", "q_{b}", "V/(Le*Be)", "kN/m²");
    this.admisible(adm, sismo);
    return d.paso("u", "η", "qb/sa", "", uso);
  }

  levantamiento(T: number, W: number, g: number): number {
    const { d } = this;
    d.bloque("Levantamiento", { nota: "El muro entero tira: lo que lo sujeta es el peso de la zapata y de sus tierras." });
    d.dato("T", "T", T, "kN", { que: "Lo que tira" });
    d.dato("W", "W", W, "kN", { que: "Peso de la zapata y de sus tierras" });
    d.dato("g", "γ", g, "", { que: "Mayora lo que tira", articulo: `${SE}tabla 2.1` });
    return d.paso("u", "η", "g*T/(0.9*W)", "", uso);
  }

  hueco(o: Extract<OrigenCorrida, { que: "hueco" }>): number {
    const { d, z } = this;
    d.bloque("Bajo el hueco", { nota: "Donde no hay muro, la zapata es una viga del revés entre las jambas, empotrada en ellas y cargada por el terreno." });
    d.dato("q", "q", o.q, "kN/m", { que: "El mayor axil del muro en el tramo" });
    d.dato("L", "ℓ", o.L, "m", { que: "Ancho del hueco" });
    d.dato("B", "B", o.B, "m", { que: "Ancho de la zapata" });
    d.paso("M", "M_{Ed}", o.superior ? "q*L^2/24" : "q*L^2/12", "kN·m", { que: o.superior ? "En el centro: tracciona arriba" : "En las jambas: tracciona abajo" });
    if (o.superior) return this.masa("B");
    const [tr, lg] = [z.inferior.transversal, z.inferior.longitudinal];
    d.dato("h", "h", z.h, "m", { que: "Canto" });
    this.materiales();
    const [u, r] = flexion(d, lg, "B", o.B, z.h * 1000 - this.o.recubrimiento - tr.diametro - lg.diametro / 2, `h*1000 - ${this.o.recubrimiento} - ${tr.diametro} - ${lg.diametro}/2`, getConcrete(this.o.fck).fcd, getFyd(this.o.fyk));
    return r ? Infinity : u!;
  }

  largo(o: Extract<OrigenCorrida, { que: "largo" }>): number {
    const { d, z } = this;
    const { S, A: am } = o;
    const [tr, lg] = [z.inferior.transversal, z.inferior.longitudinal];
    const util = `h*1000 - ${this.o.recubrimiento} - ${tr.diametro} - ${lg.diametro}/2`;
    d.bloque("La zapata a lo largo del muro", { nota: `Los esfuerzos de la zapata en el cálculo, donde va como una barra sobre el terreno.${am.some((x) => x) ? " Con los signos del sismo que dan el peor resultado." : ""}` });
    d.dato("B", "B", o.B, "m", { que: "Ancho" });
    d.dato("h", "h", z.h, "m", { que: "Canto" });
    const puerta = o.q > 0;
    if (puerta) {
      d.dato("q", "q", o.q, "kN/m", { que: "Bajo la puerta, lo que carga el terreno" });
      d.dato("Lh", "ℓ", o.Lh, "m", { que: "Ancho de la puerta" });
    }
    const tirante = () => d.dato("T", "T", Math.max(0, S[3]! + am[3]!), "kN", { que: "Tracción a lo largo, de la reacción horizontal de la base" });
    if (o.cual === "inferior") {
      if (o.barra) {
        d.dato("Mb", "M_{y}", S[2]! + am[2]!, "kN·m", { que: "Positivo, tracciona abajo" });
        d.paso("M", "M_{Ed}", `max(Mb${puerta ? " + q*Lh^2/12" : ""}, 0)`, "kN·m");
      } else if (S[2]! + am[2]! + (o.q * o.Lh ** 2) / 12 > 0) d.dato("M", "M_{Ed}", S[2]! + am[2]! + (o.q * o.Lh ** 2) / 12, "kN·m");
      tirante();
      this.materiales();
      d.bloque("Lo que llevan las barras de abajo");
      if (d.tiene("M")) {
        d.paso("dl", "d", util, "mm", { que: "Canto útil de las barras longitudinales" });
        d.paso("F", "F", "M*1000/(0.9*dl) + T", "kN", { que: "La tracción de la flexión, con un brazo de 0,9·d, y la del tirante" });
      } else d.paso("F", "F", "T", "kN");
      d.paso("As", "A_{s}", `${metro(lg)}*B`, "mm²", { que: `${texto(lg)} en todo el ancho` });
      d.paso("FR", "F_{Rd}", "As*fyd/1000", "kN", { articulo: `${A}§6.1` });
      return d.paso("u", "η", "F/FR", "", uso);
    }
    if (o.cual === "superior") {
      d.dato("Mb", "M_{y}", S[2]! - am[2]!, "kN·m", { que: "Negativo, tracciona arriba" });
      d.paso("M", "M_{Ed}", `max(${puerta ? "q*Lh^2/24 - Mb" : "-Mb"}, 0)`, "kN·m");
      const sup = z.superior;
      if (!sup) return this.masa("B");
      this.materiales();
      d.bloque("Lo que aguantan las barras de arriba");
      d.paso("ds", "d", `h*1000 - ${this.o.recubrimiento} - ${sup.diametro}/2`, "mm", { que: "Canto útil" });
      d.paso("As", "A_{s}", `${metro(sup)}*B`, "mm²", { que: `${texto(sup)} en todo el ancho` });
      d.paso("MR", "M_{Rd}", "As*fyd*0.9*ds/1000000", "kN·m", { que: "Con un brazo de 0,9·d", articulo: `${A}§6.1` });
      return d.paso("u", "η", "M/MR", "", uso);
    }
    d.dato("Vb", "V_{z}", Math.abs(S[0]!) + am[0]!, "kN");
    d.paso("V", "V_{Ed}", `Vb${puerta ? " + q*Lh/2" : ""}`, "kN");
    d.dato("Tx", "T_{Ed}", Math.abs(S[1]!) + am[1]!, "kN·m", { que: "Torsor" });
    tirante();
    const dl = z.h * 1000 - this.o.recubrimiento - tr.diametro - lg.diametro / 2;
    d.bloque("Cortante que aguanta el hormigón", { nota: "Sin cercos." });
    d.dato("fck", "f_{ck}", this.o.fck, "N/mm²", { que: "Hormigón" });
    d.paso("dl", "d", util, "mm", { que: "Canto útil" });
    d.paso("ro", "ρ_{l}", `min(${metro(lg)}/(1000*dl), 0.02)`, "", { que: `Cuantía de abajo, ${texto(lg)}` });
    d.paso("k", "k", "min(1 + sqrt(200/dl), 2)");
    d.paso("vc", "v_{c}", "max(0.18/1.5*k*(100*ro*fck)^(1/3), 0.035*k^1.5*sqrt(fck))", "N/mm²", { articulo: `${A}§6.2.2(1)` });
    d.paso("VR", "V_{Rd,c}", "vc*B*dl - 0.15*T*dl/(1000*h)", "kN", { que: "La tracción a lo largo lo baja", articulo: `${A}(6.2)`, modulo: Math.max(1e-9, cortanteResistente(o.B * 1000, dl, areaPorMetro(lg) / (1000 * dl), this.o.fck) - (0.15 * Math.max(0, S[3]! + am[3]!) * dl) / (z.h * 1000)) });
    const tor = o.tor;
    if (!tor) return Infinity;
    d.bloque("Torsor que aguanta el hormigón", { nota: "Trabaja una pared junto al perímetro." });
    d.dato("tef", "t_{ef}", tor.tef, "mm", { que: "Espesor eficaz de la pared", articulo: `${A}§6.3.2(1)` });
    d.paso("Ak", "A_{k}", "(1000*B - tef)*(1000*h - tef)", "mm²", { modulo: tor.Ak });
    d.dato("fctm", "f_{ctm}", getConcrete(this.o.fck).fctm, "N/mm²");
    d.paso("TR", "T_{Rd,c}", "2*Ak*tef*0.7*fctm/1.5/1000000", "kN·m", { articulo: `${A}§6.3.2(5)`, modulo: tor.TRdC });
    d.bloque("Comparación", { nota: "Los dos a la vez." });
    return d.paso("u", "η", "V/VR + Tx/TR", "", { ...uso, articulo: `${A}(6.31)` });
  }

  bloque(o: Extract<OrigenCorrida, { que: "bloque" }>): number {
    const { d } = this;
    d.bloque("Las dos zapatas, de una pieza", { nota: "Donde se juntan, el terreno está debajo de las dos y sólo cuenta una vez." });
    d.dato("N", "N", o.N, "kN", { que: `Lo que baja por ${o.largo.toFixed(2).replace(".", ",")} m de muro` });
    d.dato("W", "W", o.W, "kN", { que: "Peso de esa zapata y de sus tierras" });
    d.dato("A", "A", o.A, "m²", { que: "Zapata que las recibe" });
    if (!o.uniforme) {
      if (!(o.Ae > 1e-9)) {
        d.bloque("La carga cae fuera de la zapata", { nota: "No hay presión que la equilibre." });
        return Infinity;
      }
      d.dato("Ae", "A*", o.Ae, "m²", { que: "La parte simétrica respecto a la carga", articulo: `${SE}4.3.1.3` });
    }
    d.paso("qb", "q_{b}", `(N + W)/${o.uniforme ? "A" : "Ae"}`, "kN/m²", { que: "Presión sobre el terreno" });
    this.admisible(o.adm, o.sismo);
    return d.paso("u", "η", "qb/sa", "", uso);
  }

  cuantia(b: BarrasZapata, geometrica: boolean): number {
    const { d } = this;
    d.bloque("Armadura mínima", { nota: "La que aguanta el momento que fisura la zapata, para que no rompa sin avisar." });
    d.dato("h", "h", this.z.h * 1000, "mm", { que: "Canto" });
    d.dato("fctm", "f_{ctm}", getConcrete(this.o.fck).fctm, "N/mm²", { que: "Resistencia media a tracción del hormigón" });
    d.dato("fyd", "f_{yd}", getFyd(this.o.fyk), "N/mm²");
    d.paso("Wh", "W", "1000*h^2/6", "mm³/m", { que: "Módulo resistente de un metro" });
    d.paso("ffl", "f_{ctm,fl}", "max((1.6 - h/1000)*fctm, fctm)", "N/mm²", { que: "Resistencia a flexotracción", articulo: `${A}(3.23)` });
    d.paso("m", "A_{s,mín}", "Wh/(0.8*h)*ffl/fyd", "mm²/m", { articulo: `${A}(9.1)` });
    if (geometrica) d.paso("mg", "A_{s,geo}", `${cuantiaGeometrica(this.o.fyk)}*1000*h`, "mm²/m", { que: "La geométrica", articulo: "CE art. 9.2" });
    d.paso("As", "A_{s}", metro(b), "mm²/m", { que: `La que lleva, ${texto(b)}` });
    return d.paso("u", "η", geometrica ? "max(m, mg)/As" : "m/As", "", uso);
  }

  comun(o: Extract<OrigenComun, { que: "comun" }>): number {
    const { d } = this;
    const { g, c } = o;
    if (o.cual === "levantamiento") return this.levantamiento(-c.N, o.W, o.gm!);
    d.bloque("La zapata común", { nota: "Una losa bajo todo el muro, que se mueve de una pieza." });
    d.dato("Lu", "L_{u}", g.Lu, "m", { que: "Lado según el primer tramo" });
    d.dato("Ln", "L_{n}", g.Ln, "m", { que: "El otro lado" });
    d.dato("N", "N", c.N, "kN", { que: "Lo que baja por el muro" });
    d.dato("W", "W", o.W, "kN", { que: "Peso de la zapata y de sus tierras" });
    d.paso("V", "V", "N + W", "kN");
    if (o.cual === "deslizamiento") {
      const sis = c.situacion === "GEO-SIS";
      d.bloque("Comparación");
      d.dato("H", "H", c.H, "kN", { que: "Lo que empuja de lado" });
      d.dato("mu", "μ", this.o.rozamiento, "", { que: "Rozamiento entre la zapata y el terreno" });
      d.paso("Rd", "R_{d}", "mu*V", "kN", { articulo: `${SE}4.4.1` });
      d.dato("gr", "γ_{R}", sis ? 1.1 : 1.5, "", { que: `La seguridad que se pide${sis ? " con sismo" : ""}`, articulo: `${SE}tabla 2.1` });
      return d.paso("u", "η", "gr*H/Rd", "", uso);
    }
    const ex = (z: "u" | "n") => {
      d.dato(`M${z}`, `M_{${z}}`, Math.abs(z === "u" ? c.Qu : c.Qn), "kN·m", { que: `Aparta la carga según L_{${z}}` });
      d.paso(`e${z}`, `e_{${z}}`, `M${z}/V`, "m");
    };
    if (o.cual === "vuelco-u" || o.cual === "vuelco-n") {
      const z = o.cual === "vuelco-u" ? "u" : "n";
      ex(z);
      d.bloque("Comparación");
      d.paso("el", "e_{lím}", `L${z}/4`, "m", { articulo: `${SE}4.4.1` });
      return d.paso("u", "η", `e${z}/el`, "", uso);
    }
    ex("u");
    ex("n");
    if (o.cual === "equilibrio") {
      d.bloque("La carga cae fuera de la zapata", { nota: "Con las cargas de cálculo, ni contando su peso hay presión que la equilibre." });
      return Infinity;
    }
    return this.equivalente("Lu", "Ln", "eu", "en", o.adm!, c.situacion === "GEO-SIS");
  }

  comunHormigon(o: Extract<OrigenComun, { que: "comunHormigon" }>): number {
    const { d, z } = this;
    const { g, c } = o;
    d.bloque("Presión con la que se arma", { nota: `Uniforme en toda la losa, del lado seguro.${c.conPeso ? " Lo que baja por el muro cae fuera de la zapata, aunque con su peso no vuelca: se arma con todo el peso." : ""}` });
    d.dato("Lu", "L_{u}", g.Lu, "m", { que: "Lado según el primer tramo" });
    d.dato("Ln", "L_{n}", g.Ln, "m", { que: "El otro lado" });
    d.dato("N", "N", c.N, "kN", { que: "Lo que baja por el muro" });
    if (c.conPeso) d.dato("W", "W", o.W, "kN", { que: "Peso de la zapata y de sus tierras" });
    const n = c.conPeso ? "(N + W)" : "N";
    d.dato("Mu", "M_{u}", Math.abs(c.Qu), "kN·m");
    d.dato("Mn", "M_{n}", Math.abs(c.Qn), "kN·m");
    d.paso("q", "σ_{Ed}", `${n}/((Lu - 2*Mu/${n})*(Ln - 2*Mn/${n}))`, "kN/m²", { que: "Sobre la parte de la zapata que tiene la carga en su centro", modulo: o.q });
    d.dato("h", "h", z.h, "m", { que: "Canto" });
    const [bt, bl] = [z.inferior.transversal, z.inferior.longitudinal];
    const [fi, fe] = [Math.min(bt.diametro, bl.diametro), Math.max(bt.diametro, bl.diametro)];
    const menor = areaPorMetro(bt) <= areaPorMetro(bl) ? bt : bl;
    const inferior = { b: menor, util: z.h * 1000 - this.o.recubrimiento - fe - fi / 2, f: `h*1000 - ${this.o.recubrimiento} - ${fe} - ${fi}/2` };
    const s = z.superior;
    const superior = s && { b: s, util: z.h * 1000 - this.o.recubrimiento - 1.5 * s.diametro, f: `h*1000 - ${this.o.recubrimiento} - 1.5*${s.diametro}` };
    const doblar = (x: typeof inferior): number => {
      this.materiales();
      const [u, r] = flexion(d, x.b, "1", 1, x.util, x.f, getConcrete(this.o.fck).fcd, getFyd(this.o.fyk));
      return r ? Infinity : u!;
    };
    const cortar = (x: typeof inferior | null, util: number): number => {
      resisteCortante(d, this.o.fck, x ? metro(x.b) : "0", x ? texto(x.b) : "sin armadura arriba", "1000", util, cortanteResistente(1000, util, x ? areaPorMetro(x.b) / (1000 * util) : 0, this.o.fck));
      return d.paso("u", "η", "V/VR", "", uso);
    };
    if (o.cual === "interior" || o.cual === "interior-cortante") {
      d.bloque("Entre los muros", { nota: "La losa trabaja como una franja apoyada en ellos, empujada por el terreno." });
      d.dato("l", "ℓ", g.luz, "m", { que: "La menor luz libre" });
      if (o.cual === "interior") {
        d.paso("M", "M_{Ed}", "q*l^2/8", "kN·m/m", { que: "Tracciona arriba" });
        return superior ? doblar(superior) : this.masa(null);
      }
      const util = superior ? superior.util : inferior.util;
      d.paso("V", "V_{Ed}", `q*(l/2 - ${util}/1000)`, "kN/m", { que: "A un canto útil de la cara del muro" });
      return cortar(superior ?? null, util);
    }
    d.bloque("El vuelo por fuera de los muros");
    d.dato("v", "v", o.v, "m", { que: "Vuelo" });
    d.dato("t", "t", o.t, "m", { que: "Espesor del muro" });
    if (o.cual === "tirante") {
      d.paso("di", "d", inferior.f, "mm", { que: "Canto útil de la capa de dentro" });
      d.paso("Td", "T_{d}", "q*v*(v/2 + 0.25*t)/(0.85*di/1000)", "kN/m", { que: "Vuelo rígido: la tracción que ata las bielas", articulo: EHE });
      this.materiales();
      d.bloque("Comparación");
      d.paso("As", "A_{s}", metro(menor), "mm²/m", { que: `La menor de las dos direcciones, ${texto(menor)}` });
      d.paso("TR", "T_{Rd}", "As*min(fyd, 400)/1000", "kN/m", { que: "En un tirante el acero no pasa de 400 N/mm², para que no fisure", articulo: `${A}§6.5 · EHE-08 40.2` });
      return d.paso("u", "η", "Td/TR", "", uso);
    }
    if (o.cual === "flexion") {
      d.paso("M", "M_{Ed}", "q*(v + 0.15*t)^2/2", "kN·m/m", { que: "Vuelo flexible: como una ménsula" });
      return doblar(inferior);
    }
    d.paso("V", "V_{Ed}", `q*(v - ${inferior.util}/1000)`, "kN/m", { que: "A un canto útil de la cara del muro" });
    return cortar(inferior, inferior.util);
  }
}

/** El desarrollo de una fila de `comprobarCorrida`; null si no lo tiene. `espesor`, el del muro. */
export function desarrolloCorrida(z: CorridaCompleta, datos: DatosZapata, espesor: number, armado: DatosArmado | undefined, f: FilaCorrida): DesarrolloCorrida | null {
  const o = origenDe<OrigenCorrida>(f);
  if (!o) return null;
  const s = new Corrida(z, datos, espesor);
  const { d } = s;
  /** El desglose de una ventana: N, M en la cara inferior de la zapata y H, por metro. */
  const ventana = (x: VentanaCorrida): Pick<DesarrolloCorrida, "de"> => {
    const porBase = x.v.slice();
    for (let k = 0; k < porBase.length; k += 3) porBase[k + 1]! += z.h * porBase[k + 2]!;
    return { de: { comb: x.c.comb, n: 3, porBase, columnas: [{ j: 0, nombre: "N", unidad: "kN/m" }, { j: 1, nombre: "M", unidad: "kN·m/m" }, { j: 2, nombre: "H", unidad: "kN/m" }], donde: `en la base, ${x.donde}` } };
  };
  switch (o.que) {
    case "vuelco":
    case "presion":
    case "deslizamiento":
      return { d, u: s.terreno(o), ...ventana(o) };
    case "equilibrio":
      s.seccion(o.sec);
      s.carga(o);
      d.bloque("La carga cae fuera de la zapata", { nota: "Con las cargas de cálculo, ni contando su peso hay presión que la equilibre." });
      return { d, u: Infinity, ...ventana(o) };
    case "tirante":
    case "flexion":
    case "cortante":
      return { d, u: s.vuelo(o), ...ventana(o) };
    case "arranque":
      return { d, u: s.arranque(o), ...ventana(o) };
    case "cuelga":
      d.bloque(o.despega ? "La parte que despega" : "El vuelo que cuelga del muro", { nota: o.despega ? "Donde la zapata no apoya, cuelga con su peso y el de las tierras." : "El muro tira de la zapata: sus vuelos cuelgan con su peso y el de las tierras." });
      d.dato("v", "ℓ", o.largo, "m", { que: "Lo que cuelga" });
      d.dato("h", "h", z.h, "m", { que: "Canto" });
      d.dato("ti", "t", o.tierras, "m", { que: "Tierras encima" });
      d.paso("M", "M_{Ed}", `${o.g}*(25*h + ${datos.pesoEspecifico}*ti)*v^2/2`, "kN·m/m", { que: "Tracciona arriba" });
      return { d, u: s.masa(null) };
    case "levantamiento":
      return { d, u: s.levantamiento(o.T, o.W, o.g) };
    case "solido":
      return { d, u: s.solido(o) };
    case "hueco":
      return { d, u: s.hueco(o) };
    case "largo":
      return { d, u: s.largo(o) };
    case "bloque":
      return { d, u: s.bloque(o) };
    case "viga":
      return desarrolloVigaCimentacion(o.dem, o.viga.b, o.viga.h, datos.fck, o.viga.armado, armado, o.fila);
    case "cuantia":
      return { d, u: s.cuantia(o.barras, !!o.geometrica) };
    case "reparto":
      d.bloque("Armadura de reparto", { nota: "La que va a lo largo del muro." });
      d.paso("At", "A_{s,trans}", metro(z.inferior.transversal), "mm²/m", { que: `La transversal, ${texto(z.inferior.transversal)}` });
      d.paso("m", "A_{s,mín}", `max(${cuantiaGeometrica(datos.fyk)}*1000*${z.h}*1000, 0.2*At)`, "mm²/m", { que: "La mayor de la geométrica y el 20 % de la transversal", articulo: `${A}§9.3.1.1(2)` });
      d.paso("As", "A_{s}", metro(z.inferior.longitudinal), "mm²/m", { que: `La que lleva, ${texto(z.inferior.longitudinal)}` });
      return { d, u: d.paso("u", "η", "m/As", "", uso) };
    case "separacion":
      d.bloque("Separación entre barras");
      d.dato("s", "s", o.s, "mm");
      d.dato("m", "s_{máx}", 300, "mm", { articulo: `${A}§9.3.1.1(3)` });
      return { d, u: d.paso("u", "η", "s/m", "", uso) };
    case "anclaje": {
      const tr = z.inferior.transversal;
      s.cuantia(tr, false);
      const minima = d.valor("u");
      d.bloque("Anclaje de la armadura transversal", { nota: "Desde algo dentro de la cara del muro hasta el borde." });
      d.dato("phi", "Ø", tr.diametro, "mm");
      d.paso("fbd", "f_{bd}", "2.25*0.7*fctm/1.5", "N/mm²", { que: "Tensión de adherencia", articulo: `${A}(8.2)` });
      d.paso("lb", "l_{b}", "phi/4*fyd/fbd", "mm", { que: "Anclaje de la barra a su límite", articulo: `${A}(8.3)` });
      d.dato("q", "σ_{s} / f_{yd}", Math.min(1, Math.max(o.uso, minima)), "", { que: "Cuánto trabaja: lo que pide la carga, sin bajar de la mínima" });
      d.paso("l", "l_{bd}", "max(q*lb, 0.3*lb, 10*phi, 100)", "mm", { articulo: `${A}§8.4.4` });
      d.paso("di", "l_{disp}", `max(${o.vuelo}*1000 + 0.35*${espesor}*1000 - ${datos.recubrimiento}, 1)`, "mm", { que: "Lo que hay" });
      return { d, u: d.paso("u", "η", "l/di", "", uso) };
    }
    case "dato":
      d.bloque("Un dato, no una comprobación", { nota: `${f.descripcion}.` });
      return { d, u: null };
    case "comun":
      return { d, u: s.comun(o) };
    case "comunHormigon":
      return { d, u: s.comunHormigon(o) };
  }
}
