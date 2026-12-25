/**
 * JU4 (`docs/fem3d/justificacion.md`): el desarrollo de las comprobaciones de una zapata aislada.
 *
 * Se vuelve a comprobar la zapata apuntando de qué llamada al módulo sale cada fila
 * (`OpcionesComprobarZapata.ver`), y se desarrolla la pedida con esa entrada y su resultado. El módulo trabaja
 * en sus ejes, que con un lindero según y son los de la zapata cambiados (`Orientacion`): aquí `m` es un eje del
 * módulo y lo que se escribe va siempre en los de la zapata.
 */
import { getConcrete } from "../concreta/data/materials.ts";
import { getBarArea } from "../concreta/data/rebar.ts";
import { calcIsolatedFooting, posicionPilar, vigasActivas, type IsolatedFootingResult } from "../concreta/lib/calculations/isolatedFooting.ts";
import { cargaModulo, comprobarZapata, FILA_GIRO, orientacion, type DatosZapata, type FilaZapata, type Orientacion, type OrigenFilaZapata, type OtroPilar, type ZapataCompleta } from "../comprobar/zapatas.ts";
import type { CargaZapata, DemandasZapata } from "../demandas/zapatas.ts";
import { deslizamientoGiro } from "../terrenoSituacion.ts";
import { Desarrollo, NoCuadra } from "./desarrollo.ts";

const A = "CE Anejo 19 ";
const SE = "CTE DB-SE-C ";
/** El área de los perímetros redondeados, que el módulo integra por puntos. */
const POR_PUNTOS = 1e-3;
const GAMMA_HORMIGON = 25;
const GAMMA_PESO = 1.35;
const AP = { que: "Aprovechamiento" };

type Eje = "x" | "y";
const otro = (m: Eje): Eje => (m === "x" ? "y" : "x");

export interface DesarrolloZapata {
  d: Desarrollo;
  u: number;
  limita?: string;
  fila: FilaZapata;
  /** La carga de la fila y qué componentes de [Hx, Hy, N, Mx, My, Mz] cuentan en ella; sin ellas, una regla de armado. */
  carga?: CargaZapata;
  columnas?: number[];
}

class Zapatas {
  readonly d = new Desarrollo();
  readonly r: IsolatedFootingResult;
  private readonly e: OrigenFilaZapata["entrada"];
  private readonly D: DemandasZapata;
  private readonly o: Orientacion;
  private readonly carga: CargaZapata;
  /** Los ejes del módulo con el pilar en un lindero, y los que llevan viga centradora. */
  private readonly exc: Record<Eje, boolean>;
  private readonly vigas: Record<Eje, boolean>;
  /** Una centradora oblicua añade un momento de lado a la carga del pilar. */
  private readonly oblicua: boolean;
  /** La reacción del terreno: la carga o, con centradoras, `R`. */
  private R = "N";
  private V = "";

  private readonly textos: TextosTerreno | undefined;

  constructor(D: DemandasZapata, o: Orientacion, x: OrigenFilaZapata, textos?: TextosTerreno) {
    this.textos = textos;
    [this.D, this.o, this.e, this.carga] = [D, o, x.entrada, x.carga];
    this.r = calcIsolatedFooting(x.entrada);
    if (this.r.error) throw new NoCuadra(`el módulo de zapatas no admite la carga: ${this.r.error}`);
    const { cx, cy } = posicionPilar(this.e);
    this.exc = { x: cx < 0, y: cy < 0 };
    this.vigas = vigasActivas(this.e);
    const suya = cargaModulo(x.carga, o);
    this.oblicua = suya.Mx !== x.entrada.Mx || suya.My !== x.entrada.My;
  }

  /** El eje de la zapata que es un eje del módulo, y al revés. */
  eje(m: Eje): Eje {
    return this.o.cambia ? otro(m) : m;
  }
  private lado(m: Eje): string {
    if (this.textos) return this.textos.lados[this.eje(m)];
    return this.eje(m) === "x" ? "B" : "L";
  }
  /** El momento que lleva la carga hacia un eje es el del otro (My inclina hacia x). */
  private momento(m: Eje): string {
    return `M_{${otro(this.eje(m))}}`;
  }
  private get tierras(): number {
    return Math.max(this.e.Df - this.e.h, 0);
  }

  seccion(canto = true): this {
    const { d, e, D } = this;
    d.bloque("Zapata y pilar");
    for (const z of ["x", "y"] as const) {
      const m = this.eje(z);
      d.dato(`l${m}`, this.lado(m), m === "x" ? e.B : e.L, "m", { que: `Lado según ${z}` });
    }
    if (canto) d.dato("h", "h", e.h, "m", { que: "Canto" });
    const metros = (x: number) => x.toFixed(2).replace(".", ",");
    const que = this.textos ? this.textos.pilar : D.circular ? `Lado del pilar, de Ø${metros(D.cx)} m: el del cuadrado de su mismo perímetro` : D.seccion.forma === "I" || D.seccion.forma === "perfil" ? "Lado de la caja del perfil, sin su placa" : "Lado del pilar";
    for (const z of ["x", "y"] as const) d.dato(`c${this.eje(z)}`, `c_{${z}}`, this.eje(z) === "x" ? e.bc : e.hc, "m", { que: `${que}, según ${z}` });
    for (const z of ["x", "y"] as const) {
      const m = this.eje(z);
      if (this.exc[m]) d.paso(`p${m}`, `e_{0,${z}}`, `(l${m} - c${m})/2`, "m", { que: "Lo que el pilar se aparta del centro de la zapata, por el lindero" });
    }
    return this;
  }

  /** La carga y la reacción del terreno. */
  cargas(momentos: readonly Eje[] = ["x", "y"], axil = true): this {
    const { d, e, r, vigas } = this;
    d.bloque(this.textos?.carga ?? "Carga del pilar", { nota: this.textos ? `${this.textos.nota}${this.carga.pesimos ? " Con los signos del sismo que dan el peor resultado." : ""}` : `En la base de la zapata y en el eje del pilar.${this.carga.pesimos ? " Con los signos del sismo que dan el peor resultado." : ""}${this.oblicua ? " Con el momento de lado que le da la viga centradora, que no va en perpendicular al lindero." : ""}` });
    if (axil) d.dato("N", "N", e.N, "kN");
    const conViga = vigas.x || vigas.y;
    for (const m of ["x", "y"] as const) {
      if (!momentos.includes(m) && !conViga) continue;
      const v = m === "x" ? e.My : e.Mx;
      d.dato(`M${m}`, this.momento(m), this.exc[m] ? v : Math.abs(v), "kN·m", { que: `Lleva la carga hacia ${this.eje(m)}${this.exc[m] ? "; positivo, hacia dentro de la zapata" : ""}` });
    }
    if (conViga && axil) {
      const ms = (["x", "y"] as const).filter((m) => vigas[m]);
      for (const m of ms) d.dato(`z${m}`, `ℓ_{${this.eje(m)}}`, m === "x" ? e.luzX! : e.luzY!, "m", { que: "Luz de la viga centradora, hasta el otro pilar" });
      d.paso("R", "R", `(N${ms.map((m) => ` - M${m}/z${m}`).join("")})/(1${ms.map((m) => ` - p${m}/z${m}`).join("")})`, "kN", { que: "Lo que llega al terreno: la viga centradora centra la carga y se apoya en la zapata", modulo: r.R_elu });
      this.R = "R";
    }
    return this;
  }

  /** Lo que pesa la zapata. Deja `W` (y `Wt`) y, con `total`, `V`. */
  pesos(total = true): this {
    const { d, e, r } = this;
    d.paso("W", "W", `${GAMMA_HORMIGON}*lx*ly*h`, "kN", { que: "Peso de la zapata", modulo: r.W_footing });
    this.V = "W";
    if (this.tierras > 0) {
      d.dato("gt", "γ_{t}", e.gamma_soil_kN_m3, "kN/m³", { que: "Peso específico de las tierras" });
      d.dato("t", "t", this.tierras, "m", { que: "Tierras encima" });
      d.paso("Wt", "W_{t}", "gt*t*(lx*ly - cx*cy)", "kN", { que: "Su peso", modulo: r.W_soil });
      this.V = "W + Wt";
    }
    if (total) d.paso("V", "V", `${this.R} + ${this.V}`, "kN", { que: "Todo lo que llega al terreno" });
    return this;
  }

  /** La excentricidad de la carga según un eje, dividida por `V`. Deja `e<m>`. */
  private excentricidad(m: Eje, V: string, sufijo = "", modulo?: number): void {
    const { d } = this;
    const z = this.eje(m);
    if (this.vigas[m]) d.dato(`e${m}`, `e_{${z}}`, 0, "m", { que: `Según ${z} la centra la viga` });
    else d.paso(`e${m}`, `e_{${z}${sufijo}}`, this.exc[m] ? `abs(M${m} - ${this.R}*p${m})/${V}` : `M${m}/${V}`, "m", { que: `Lo que se aparta la carga del centro de la zapata, según ${z}`, ...(modulo !== undefined ? { modulo } : {}) });
  }

  /** El área equivalente. Deja `Bx` y `By`; false si la carga cae fuera. */
  equivalente(): boolean {
    const { d, r, e } = this;
    d.bloque("Área equivalente", { nota: "La parte de la zapata que tiene la carga en su centro: sobre ella la presión se reparte por igual." });
    for (const z of ["x", "y"] as const) this.excentricidad(this.eje(z), "V", "", this.eje(z) === "x" ? r.ex_sls : r.ey_sls);
    if (r.qb === Infinity) return false;
    for (const z of ["x", "y"] as const) {
      const m = this.eje(z);
      const poca = d.valor(`e${m}`) < (m === "x" ? e.B : e.L) / 20;
      d.paso(`B${m}`, `${this.lado(m)}*`, poca ? `l${m}` : `l${m} - 2*e${m}`, "m", { ...(poca ? { que: "El lado entero: la carga se aparta menos de un veinteavo" } : {}), articulo: `${SE}4.3.1.3`, modulo: m === "x" ? r.B_eq : r.L_eq });
    }
    return true;
  }

  /** La presión uniforme con la que se arma. Deja `Bx`, `By` y `q`. */
  reparto(): this {
    const { d, r } = this;
    d.bloque("Presión con la que se arma", { nota: "Sin el peso de la zapata ni el de las tierras, que no la doblan. La carga se reparte por igual en la parte de la zapata que la tiene en su centro." });
    for (const z of ["x", "y"] as const) {
      const m = this.eje(z);
      this.excentricidad(m, this.R, "", Math.abs(m === "x" ? r.exE_elu : r.eyE_elu));
      const resto = `l${m} - 2*e${m}`;
      const cabe = d.valor(`l${m}`) - 2 * d.valor(`e${m}`) >= 0.01;
      d.paso(`B${m}`, `${this.lado(m)}'`, cabe ? resto : `max(${resto}, 0.01)`, "m", cabe ? {} : { que: "La carga cae fuera de la zapata: se deja un centímetro" });
    }
    d.paso("q", "σ_{Ed}", `${this.R}/(Bx*By)`, "kN/m²", { modulo: r.sigma_Ed_uniform });
    return this;
  }

  materiales(acero = true, traccion = false): this {
    const { d, e } = this;
    const c = getConcrete(e.fck);
    d.bloque("Materiales");
    if (acero) d.dato("fcd", "f_{cd}", c.fcd, "N/mm²", { que: `Hormigón de f_{ck} = ${e.fck} N/mm², con γ_{c} = 1,5`, ...(Math.abs(c.fcd - e.fck / 1.5) > 1e-9 ? { nota: "Con un decimal, el de la tabla de hormigones del programa" } : {}) });
    else d.dato("fck", "f_{ck}", e.fck, "N/mm²");
    if (traccion) d.dato("fctm", "f_{ctm}", c.fctm, "N/mm²", { que: "Resistencia media a tracción del hormigón" });
    if (acero) {
      d.dato("fyk", "f_{yk}", e.fyk, "N/mm²", { que: "Acero de las armaduras" });
      d.paso("fyd", "f_{yd}", "fyk/1.15", "N/mm²");
    }
    return this;
  }

  /** El canto útil de la parrilla inferior. Deja `d<m>`, mm. */
  util(m: Eje): void {
    const { d, e, r } = this;
    if (!d.tiene("r")) d.dato("r", "r", e.cover, "mm", { que: "Recubrimiento" });
    const z = this.eje(m);
    d.paso(`d${m}`, `d_{${z}}`, m === "x" ? `h*1000 - r - ${e.phi_x}/2` : `h*1000 - r - ${e.phi_x} - ${e.phi_y}/2`, "mm", { que: m === "x" ? `Canto útil de las barras según ${z}, las de debajo` : `Canto útil de las barras según ${z}, que van encima de las otras`, modulo: m === "x" ? r.d_x : r.d_y });
  }

  /** La armadura puesta según un eje. Deja `Ap`. */
  puesta(m: Eje, superior = false): void {
    const { d, e, r } = this;
    const [phi, s] = superior ? (m === "x" ? [e.phi_sup_x!, e.s_sup_x!] : [e.phi_sup_y!, e.s_sup_y!]) : m === "x" ? [e.phi_x, e.s_x] : [e.phi_y, e.s_y];
    d.paso("Ap", "A_{s}", `${getBarArea(phi)}*1000/${s}`, "mm²/m", { que: `La que lleva, Ø${phi}/${s}`, modulo: superior ? (m === "x" ? r.As_prov_sup_x : r.As_prov_sup_y) : m === "x" ? r.As_prov_x : r.As_prov_y });
  }

  /** El vuelo que manda según `peso`, desde la cara o desde el eje del pilar, y qué parte tiene presión. Deja `a` y da los límites de la presión. */
  private vuelo(m: Eje, desde: "cara" | "eje", peso: (t1: number, t2: number) => number): { t1: string; t2: string } {
    const { d, e, r, exc } = this;
    const l = m === "x" ? e.B : e.L;
    const c = desde === "cara" ? (m === "x" ? e.bc : e.hc) : 0;
    const p = exc[m] ? d.valor(`p${m}`) : 0;
    const Bp = d.valor(`B${m}`);
    const hacia = (m === "x" ? r.exE_elu : r.eyE_elu) >= 0 ? 1 : -1;
    const lados = ([1, -1] as const).map((s) => {
      const a = l / 2 + s * p - c / 2;
      const [t1, t2] = s === hacia ? [Math.max(0, a - Bp), a] : [0, Math.max(0, a - (l - Bp))];
      return { s, a, t1, t2 };
    });
    const x = lados.reduce((x, y) => (peso(y.t1, y.t2) > peso(x.t1, x.t2) ? y : x));
    const mitad = desde === "eje";
    const formula = exc[m] ? (mitad ? `l${m}/2 ${x.s > 0 ? "+" : "-"} p${m}` : x.s > 0 ? `l${m} - c${m}` : `l${m}/2 - p${m} - c${m}/2`) : mitad ? `l${m}/2` : `(l${m} - c${m})/2`;
    d.paso("a", "a", formula, "m", { que: `${mitad ? "Del eje" : "De la cara"} del pilar al borde${exc[m] ? "" : ", el lado más cargado"}` });
    if (x.t1 > 0) {
      d.paso("t1", "t_{1}", `a - B${m}`, "m", { que: "Dónde empieza la presión, desde ahí" });
      return { t1: "t1", t2: "a" };
    }
    if (x.t2 < x.a) {
      d.paso("t2", "t_{2}", `max(a - (l${m} - B${m}), 0)`, "m", { que: "Hasta dónde llega la presión" });
      return { t1: "0", t2: "t2" };
    }
    return { t1: "0", t2: "a" };
  }

  mensula(m: Eje): boolean {
    return m === "x" ? this.r.mensulaX : this.r.mensulaY;
  }

  /** La armadura que pide la carga y la mínima. Deja `As`. Devuelve qué manda. */
  necesaria(m: Eje): string {
    const { d, r, e } = this;
    const z = this.eje(m);
    let pide = "0";
    if (this.mensula(m)) {
      this.reparto();
      if (r.isRigid) {
        d.bloque(`Armadura según ${z}: biela y tirante`, { nota: "La zapata es rígida (vuela como mucho dos veces su canto): la carga baja del pilar al terreno por bielas inclinadas y las barras las atan." });
        const { t1, t2 } = this.vuelo(m, "eje", (a, b) => (b - a) * Math.max((a + b) / 2 - 0.25 * (m === "x" ? e.bc : e.hc), 0));
        this.util(m);
        d.paso("R1", "R_{1d}", `q*B${otro(m)}*${t1 === "0" ? t2 : `(${t2} - ${t1})`}`, "kN", { que: "Reacción del terreno a ese lado del pilar" });
        d.paso("x1", "x_{1}", t1 === "0" ? `${t2}/2` : `(${t1} + ${t2})/2`, "m", { que: "Dónde, desde el eje del pilar" });
        d.paso("Td", "T_{d}", `R1*max(x1 - 0.25*c${m}, 0)/(0.85*d${m}/1000)`, "kN", { que: "Tracción de las barras", articulo: "EHE-08 58.4.1.1", modulo: m === "x" ? r.Td_x : r.Td_y });
        d.paso("Aq", "A_{s,carga}", `Td*1000/fyd/l${otro(m)}`, "mm²/m", { que: "Repartida en todo el ancho", articulo: `${A}§6.5`, modulo: m === "x" ? r.As_req_x : r.As_req_y });
      } else {
        d.bloque(`Armadura según ${z}: flexión`, { nota: "La zapata es flexible (vuela más de dos veces su canto): cada lado trabaja como una ménsula que sale de la cara del pilar." });
        const { t1, t2 } = this.vuelo(m, "cara", (a, b) => b * b - a * a);
        this.util(m);
        d.paso("M", "M_{Ed}", t1 === "0" ? `q*${t2}^2/2` : `q*(${t2}^2 - ${t1}^2)/2`, "kN·m/m", { modulo: m === "x" ? r.MEd_x : r.MEd_y });
        d.paso("mu", "μ", `M*1000000/(1000*d${m}^2*fcd)`, "", { que: "Momento reducido" });
        const req = m === "x" ? r.As_req_x : r.As_req_y;
        if (req === Infinity) return "el hormigón comprimido: con ese canto no hay armadura que baste";
        d.paso("w", "ω", "1 - sqrt(1 - 2*mu)", "", { que: "Cuantía mecánica" });
        d.paso("Aq", "A_{s,carga}", `w*1000*d${m}*fcd/fyd`, "mm²/m", { articulo: `${A}§6.1`, modulo: req });
      }
      pide = "Aq";
    }
    d.bloque("Armadura que hace falta", pide === "0" ? { nota: `Según ${z} la flexión se la lleva la viga centradora: a la zapata le queda la mínima.` } : {});
    this.minima();
    if (pide === "0") {
      d.paso("As", "A_{s,nec}", "Amin", "mm²/m", { modulo: m === "x" ? r.As_adopted_x : r.As_adopted_y });
      return "la armadura mínima";
    }
    d.paso("As", "A_{s,nec}", "max(Aq, Amin)", "mm²/m", { que: "La mayor de las dos", modulo: m === "x" ? r.As_adopted_x : r.As_adopted_y });
    return d.valor("Aq") > d.valor("Amin") ? "lo que pide la carga" : "la armadura mínima, no la carga";
  }

  /** La cuantía mínima. Deja `Amin`. */
  minima(): void {
    const { d, r } = this;
    d.paso("Wh", "W", "1000*(h*1000)^2/6", "mm³/m", { que: "Módulo resistente de un metro de zapata" });
    d.paso("ffl", "f_{ctm,fl}", "max((1.6 - h)*fctm, fctm)", "N/mm²", { que: "Resistencia a flexotracción", articulo: `${A}(3.23)` });
    d.paso("Amin", "A_{s,mín}", "Wh/(0.8*h*1000)*ffl/fyd", "mm²/m", { que: "La mínima", articulo: `${A}(9.1)`, modulo: r.As_min_x });
  }

  /** El cortante de la zapata flexible a un canto útil del pilar. Devuelve el aprovechamiento. */
  cortante(m: Eje): number {
    const { d, r } = this;
    const z = this.eje(m);
    this.reparto();
    d.bloque(`Cortante según ${z}`, { nota: "A un canto útil de la cara del pilar, sin armadura de cortante." });
    const util = (m === "x" ? r.d_x : r.d_y) / 1000;
    const { t1, t2 } = this.vuelo(m, "cara", (a, b) => (b > util ? b - Math.max(a, util) : 0));
    this.util(m);
    d.paso("VEd", "V_{Ed}", `q*max(${t2} - ${t1 === "0" ? `d${m}/1000` : `max(${t1}, d${m}/1000)`}, 0)`, "kN/m", { que: "Lo que empuja el terreno más allá", modulo: m === "x" ? r.VEd_x : r.VEd_y });
    d.bloque("Lo que aguanta el hormigón");
    this.puesta(m);
    d.dato("fck", "f_{ck}", this.e.fck, "N/mm²");
    d.paso("k", "k", `min(1 + sqrt(200/d${m}), 2)`, "", { que: "Efecto del canto" });
    d.paso("ro", "ρ_{l}", `min(Ap/(1000*d${m}), 0.02)`, "", { que: "Cuantía de la armadura" });
    d.paso("v1", "v_{1}", "0.18/1.5*k*(100*ro*fck)^(1/3)", "N/mm²", { articulo: `${A}(6.2a)` });
    d.paso("v2", "v_{mín}", "0.035*k^1.5*sqrt(fck)", "N/mm²", { que: "Lo que aguanta como mínimo", articulo: `${A}(6.3N)` });
    d.paso("VRd", "V_{Rd,c}", `max(v1, v2)*d${m}`, "kN/m", { articulo: `${A}§6.2.2(1)`, modulo: m === "x" ? r.VRd_x : r.VRd_y });
    d.bloque("Comparación");
    return d.paso("u", "η", "VEd/VRd", "", AP);
  }

  /** El área del contorno a distancia a del pilar dentro de la zapata y de la presión, por tiras (m²). */
  private area(a: number): number {
    const { e, r } = this;
    const { cx, cy } = posicionPilar(e);
    const [Bp, Lp] = [this.d.valor("Bx"), this.d.valor("By")];
    const rango = (l: number, b: number, hacia: number) => (hacia >= 0 ? [l / 2 - b, l / 2] : [-l / 2, -l / 2 + b]) as [number, number];
    const [X, Y] = [rango(e.B, Bp, r.exE_elu), rango(e.L, Lp, r.eyE_elu)];
    const [x0, x1] = [Math.max(X[0], cx - e.bc / 2 - a), Math.min(X[1], cx + e.bc / 2 + a)];
    if (!(x1 > x0)) return 0;
    const n = 20000;
    let s = 0;
    for (let i = 0; i < n; i++) {
      const x = x0 + ((i + 0.5) * (x1 - x0)) / n;
      const fuera = Math.max(Math.abs(x - cx) - e.bc / 2, 0);
      const g = Math.sqrt(Math.max(0, a * a - fuera * fuera));
      s += Math.max(0, Math.min(Y[1], cy + e.hc / 2 + g) - Math.max(Y[0], cy - e.hc / 2 - g));
    }
    return (s * (x1 - x0)) / n;
  }

  /** β en un perímetro a distancia `a` (m, su símbolo). */
  private beta(id: string, nombre: string, a: string): void {
    const { d, r } = this;
    const formula = `1 + 1.8*sqrt((gx/(cy + 2*${a}))^2 + (gy/(cx + 2*${a}))^2)`;
    const minimo = r.punchingPosition === "borde" ? 1.4 : r.punchingPosition === "esquina" ? 1.5 : 0;
    d.paso(id, nombre, minimo ? `max(${formula}, ${minimo})` : formula, "", { que: `Lo que carga de más el lado hacia el que tira el momento${minimo ? `; en ${r.punchingPosition === "borde" ? "medianera" : "esquina"}, al menos ${String(minimo).replace(".", ",")}` : ""}`, articulo: `${A}(6.43)` });
  }

  /** Lo común del punzonamiento: el canto útil medio y las excentricidades del momento. */
  private punzonamientoBase(): void {
    const { d, r } = this;
    d.bloque("Pilar y canto útil");
    this.util("x");
    this.util("y");
    d.paso("dm", "d", "(dx + dy)/2", "mm", { que: "La media de las dos direcciones", modulo: r.d_avg });
    for (const z of ["x", "y"] as const) d.paso(`g${this.eje(z)}`, `e_{M,${z}}`, this.exc[this.eje(z)] ? `abs(M${this.eje(z)})/N` : `M${this.eje(z)}/N`, "m", { que: `Excentricidad del momento del pilar según ${z}` });
  }

  punzonamiento(): { u: number; limita: string } {
    const { d, r, e } = this;
    this.reparto();
    this.punzonamientoBase();
    const pos = r.punchingPosition;
    const a = r.a_punch / 1000;
    const vuelta = Math.abs(r.a_punch - 2 * r.d_avg) < 1e-6 * r.a_punch;
    d.bloque("Perímetro crítico", { nota: "Cerca del pilar el perímetro es más corto, pero el hormigón aguanta más; lejos, el terreno de dentro descarga más. Se prueban 80 perímetros, desde la cara del pilar hasta 2·d o hasta el borde de la zapata, y éste es el peor." });
    d.dato("a", "a", a, "m", { que: `Su distancia a la cara del pilar${vuelta ? ", 2·d" : ""}`, articulo: `${A}§6.4.4(2)` });
    d.paso("ua", "u", pos === "borde" ? "cy + 2*cx + pi*a" : pos === "esquina" ? "cx + cy + pi*a/2" : "2*(cx + cy) + 2*pi*a", "m", { que: pos === "interior" ? "Su longitud" : "Su longitud, abierto en el lindero", modulo: r.u_punch / 1000 });
    this.beta("be", "β", "a");
    const [R, q, u, be] = [d.valor(this.R), d.valor("q"), d.valor("ua"), d.valor("be")];
    // El área con la que descarga el terreno: la del módulo, deducida de su tensión, frente a la de aquí
    const Vef = r.vEd_punch * u * r.d_avg;
    const Vred = pos === "interior" ? Vef - (be - 1) * R : Vef / be;
    const propia = this.area(a);
    const sale = Vred > 1e-9 * R ? Math.max(0, (R - Vred) / q) : propia;
    if (Math.abs(sale - propia) > POR_PUNTOS * Math.max(sale, propia) + 1e-9) throw new NoCuadra(`el área dentro del perímetro es ${propia} m² y la comprobación toma ${sale}`);
    const entera = pos === "borde" ? "cx*cy + a*(2*cx + cy) + pi*a^2/2" : pos === "esquina" ? "cx*cy + a*(cx + cy) + pi*a^2/4" : "cx*cy + 2*a*(cx + cy) + pi*a^2";
    const [bc, hc] = [e.bc, e.hc];
    const suya = pos === "borde" ? bc * hc + a * (2 * bc + hc) + (Math.PI * a * a) / 2 : pos === "esquina" ? bc * hc + a * (bc + hc) + (Math.PI * a * a) / 4 : bc * hc + 2 * a * (bc + hc) + Math.PI * a * a;
    if (Math.abs(suya - sale) <= POR_PUNTOS * suya) d.paso("At", "A_{t}", entera, "m²", { que: "Terreno que queda dentro", modulo: sale, tolerancia: POR_PUNTOS });
    else d.dato("At", "A_{t}", sale, "m²", { que: "Terreno que queda dentro y empuja: la parte del contorno en la que hay presión" });
    d.paso("Vr", "V_{Ed,red}", `max(${this.R} - q*At, 0)`, "kN", { que: "La carga del pilar menos lo que empuja el terreno de dentro", articulo: `${A}(6.48)` });
    d.paso("v", "v_{Ed}", pos === "interior" ? `(Vr + (be - 1)*${this.R})/(ua*dm)` : "be*Vr/(ua*dm)", "N/mm²", { que: pos === "interior" ? "Tensión en el perímetro; el momento no se reduce con el terreno" : "Tensión en el perímetro", articulo: `${A}(6.51)`, modulo: r.vEd_punch });
    d.bloque("Lo que aguanta el hormigón");
    for (const z of ["x", "y"] as const) {
      const m = this.eje(z);
      const [phi, s] = m === "x" ? [e.phi_x, e.s_x] : [e.phi_y, e.s_y];
      d.paso(`A${m}`, `A_{s,${z}}`, `${getBarArea(phi)}*1000/${s}`, "mm²/m", { que: `Ø${phi}/${s}` });
    }
    d.dato("fck", "f_{ck}", e.fck, "N/mm²");
    d.paso("k", "k", "min(1 + sqrt(200/dm), 2)", "", { que: "Efecto del canto" });
    d.paso("ro", "ρ_{l}", "min(sqrt(Ax*Ay)/(1000*dm), 0.02)", "", { que: "Cuantía de la parrilla", articulo: `${A}§6.4.4(1)` });
    d.paso("v1", "v_{1}", "0.18/1.5*k*(100*ro*fck)^(1/3)", "N/mm²");
    d.paso("v2", "v_{mín}", "0.035*k^1.5*sqrt(fck)", "N/mm²", { que: "Lo que aguanta como mínimo" });
    d.paso("vc", "v_{Rd,c}", "max(v1, v2)", "N/mm²", { que: "A 2·d del pilar", articulo: `${A}(6.47)`, modulo: r.vRdc_punch });
    d.paso("vR", "v_{Rd}", "vc*2*dm/(a*1000)", "N/mm²", { que: "En el perímetro crítico: más cuanto más cerca", articulo: `${A}(6.50)`, modulo: r.vRd_punch });
    d.bloque("Comparación");
    return { u: d.paso("u", "η", "v/vR", "", AP), limita: d.valor("v2") > d.valor("v1") ? "la resistencia mínima del hormigón, que no depende de la parrilla: se arregla con más canto" : "el hormigón, con la cuantía de la parrilla" };
  }

  punzonamientoMaximo(): number {
    const { d, r } = this;
    this.punzonamientoBase();
    this.beta("be", "β", "(2*dm/1000)");
    const pos = r.punchingPosition;
    d.bloque("En la cara del pilar", { nota: "Ahí el hormigón no puede pasar de lo que aguantan sus bielas, lleve la armadura que lleve." });
    d.paso("u0", "u_{0}", pos === "borde" ? "min(cy*1000 + 3*dm, cy*1000 + 2*cx*1000)" : pos === "esquina" ? "min(3*dm, (cx + cy)*1000)" : "2*(cx + cy)*1000", "mm", { que: "Perímetro del pilar", articulo: `${A}§6.4.5(3)` });
    d.paso("v", "v_{Ed}", `be*${this.R}*1000/(u0*dm)`, "N/mm²", { que: "Con toda la carga", articulo: `${A}(6.53)` });
    d.dato("fck", "f_{ck}", this.e.fck, "N/mm²");
    d.dato("fcd", "f_{cd}", getConcrete(this.e.fck).fcd, "N/mm²");
    d.paso("nu", "ν", "0.6*(1 - fck/250)", "", { que: "Reducción del hormigón fisurado" });
    d.paso("vR", "v_{Rd,máx}", "0.4*nu*fcd", "N/mm²");
    d.bloque("Comparación");
    return d.paso("u", "η", "v/vR", "", AP);
  }

  anclaje(m: Eje): number {
    const { d, e } = this;
    d.bloque("Anclaje", { nota: "La barra tiene que entrar lo bastante en el vuelo para tomar su tracción." });
    this.puesta(m);
    d.dato("phi", "Ø", m === "x" ? e.phi_x : e.phi_y, "mm");
    d.paso("ss", "σ_{sd}", d.tiene("As") ? "fyd*min(As/Ap, 1)" : "fyd", "N/mm²", { que: d.tiene("As") ? "Tensión de las barras" : "Las barras, a su límite: con ese canto no hay armadura que baste" });
    d.paso("fbd", "f_{bd}", "2.25*0.7*fctm/1.5", "N/mm²", { que: "Adherencia", articulo: `${A}(8.2)` });
    d.paso("lb", "l_{b}", "phi/4*fyd/fbd", "mm", { que: "Anclaje de la barra a su límite", articulo: `${A}(8.3)` });
    d.paso("lbd", "l_{bd}", "max(phi/4*ss/fbd, 0.3*lb, 10*phi, 100)", "mm", { que: "El que hace falta, con sus mínimos", articulo: `${A}§8.4.4` });
    if (!d.tiene("r")) d.dato("r", "r", e.cover, "mm", { que: "Recubrimiento" });
    d.paso("li", "l_{disp}", this.exc[m] ? `(l${m} - c${m})*1000 - r` : `(l${m} - c${m})/2*1000 - r`, "mm", { que: "Lo que hay desde la cara del pilar" });
    return d.paso("u", "η", "lbd/li", "", { que: "Aprovechamiento", nota: "Por encima de 1 la barra recta no cabe: acaba en patilla, que se queda en el 70 %" });
  }

  /** El momento que tracciona arriba, donde la zapata se despega. Deja `Ms` y `Mf`. */
  arriba(m: Eje): void {
    const { d, r } = this;
    this.pesos(false);
    d.bloque("Momento que tracciona arriba", { nota: "Donde el terreno deja de apretar, la zapata cuelga con su peso y el de las tierras de encima. La presión se toma lineal, con esos pesos mayorados, y el momento se suma por tiras desde el borde." });
    d.paso("V", "V_{Ed}", `${this.R} + ${GAMMA_PESO}*${this.V.includes("+") ? `(${this.V})` : this.V}`, "kN", { que: "Carga total" });
    for (const z of ["x", "y"] as const) this.excentricidad(this.eje(z), "V");
    d.paso("g", "g_{Ed}", this.tierras > 0 ? `${GAMMA_PESO}*(${GAMMA_HORMIGON}*h + gt*t)` : `${GAMMA_PESO}*${GAMMA_HORMIGON}*h`, "kN/m²", { que: "Lo que pesa por metro cuadrado" });
    d.dato("Ms", "M_{Ed,sup}", m === "x" ? r.MEd_sup_x : r.MEd_sup_y, "kN·m/m", { que: `El mayor de los vuelos según ${this.eje(m)}` });
    d.bloque("Lo que aguanta el hormigón sin armar");
    d.paso("fctd", "f_{ctd,pl}", "0.8*0.7*fctm/1.5", "N/mm²", { que: "Tracción de cálculo del hormigón en masa", articulo: `${A}§12.3.1` });
    d.paso("Mf", "M_{Rd,masa}", "fctd*1000*(0.85*h)^2/6", "kN·m/m", { articulo: `${A}§12.9.3`, modulo: r.M_fis_sup });
  }

  armadoSuperior(m: Eje): number {
    const { d, r, e } = this;
    this.materiales(true, true);
    this.arriba(m);
    const z = this.eje(m);
    d.bloque("Armadura que hace falta arriba", { nota: "El hormigón solo no lo aguanta." });
    d.dato("r", "r", e.cover, "mm", { que: "Recubrimiento" });
    const [px, py] = [e.phi_sup_x! > 0 ? e.phi_sup_x! : 12, e.phi_sup_y! > 0 ? e.phi_sup_y! : 12];
    d.paso("ds", `d_{${z}}`, m === "x" ? `h*1000 - r - ${px}/2` : `h*1000 - r - ${px} - ${py}/2`, "mm", { que: "Canto útil" });
    d.paso("mu", "μ", "Ms*1000000/(1000*ds^2*fcd)", "", { que: "Momento reducido" });
    d.paso("w", "ω", "1 - sqrt(1 - 2*mu)", "", { que: "Cuantía mecánica" });
    d.paso("Aq", "A_{s,carga}", "w*1000*ds*fcd/fyd", "mm²/m");
    this.minima();
    d.paso("As", "A_{s,nec}", "max(Aq, Amin)", "mm²/m", { que: "La mayor de las dos", modulo: m === "x" ? r.As_sup_adopted_x : r.As_sup_adopted_y });
    d.bloque("Comparación");
    if (!e.supLleva) return d.dato("u", "η", 2, "", { que: "La zapata no lleva armadura arriba: no cumple", nota: "Sin nada con que comparar, la comprobación pone un 2" });
    this.puesta(m, true);
    return d.paso("u", "η", "As/Ap", "", AP);
  }

  /** El coeficiente de seguridad de su situación. */
  private get sismo(): boolean {
    return this.carga.situacion === "GEO-SIS";
  }

  presion(): { u: number; limita?: string } {
    const { d, e, r } = this;
    this.seccion().cargas().pesos();
    if (!this.equivalente()) {
      d.bloque("La carga cae fuera de la zapata", { nota: "Se aparta del centro más de medio lado: no hay presión que la equilibre y la zapata vuelca." });
      return { u: Infinity };
    }
    d.bloque("Comparación");
    d.paso("qb", "q_{b}", "V/(Bx*By)", "kN/m²", { que: "Presión sobre el terreno", articulo: `${SE}4.3.1.3`, modulo: r.qb });
    d.dato("sa", "σ_{adm}", e.sigma_adm, "kN/m²", { que: `Tensión admisible del terreno${this.sismo ? ", con sismo" : ""}, de los datos de la obra` });
    return { u: d.paso("u", "η", "qb/sa", "", AP) };
  }

  excentricidadGrande(m: Eje): number {
    const { d } = this;
    this.seccion().cargas().pesos();
    this.equivalente();
    d.bloque("Comparación", { nota: "No es un incumplimiento: pide precauciones especiales." });
    d.paso("el", "e_{lím}", `l${m}/3`, "m", { que: "Un tercio del lado", articulo: "UNE-EN 1997-1 §6.5.4" });
    return d.paso("u", "η", `e${m}/el`);
  }

  vuelco(m: Eje): number {
    const { d, e, r, exc } = this;
    const z = this.eje(m);
    this.seccion().cargas([m]).pesos(false);
    const v = m === "x" ? e.My : e.Mx;
    d.bloque(`Vuelco según ${z}`, { nota: "Alrededor del borde hacia el que empuja el momento." });
    d.paso("Md", "M_{vuelca}", exc[m] ? `abs(M${m})` : `M${m}`, "kN·m", { modulo: m === "x" ? r.M_dest_x : r.M_dest_y });
    const brazo = exc[m] ? (v > 0 ? `(l${m}/2 + p${m})` : `(l${m}/2 - p${m})`) : `l${m}/2`;
    d.paso("Me", "M_{sujeta}", `${this.R}*${brazo} + ${this.V.includes("+") ? `(${this.V})` : this.V}*l${m}/2`, "kN·m", { que: `Lo que lo sujeta: la carga y los pesos, por su distancia a ese borde`, modulo: m === "x" ? r.M_stab_x : r.M_stab_y });
    d.bloque("Comparación");
    d.paso("FS", "FS", "Me/Md", "", { que: "Seguridad al vuelco" });
    d.paso("FL", "FS_{mín}", this.sismo ? "1.2/0.9" : "1.8/0.9", "", { que: `La que se pide${this.sismo ? " con sismo" : ""}`, articulo: `${SE}tabla 2.1` });
    return d.paso("u", "η", "FL/FS", "", AP);
  }

  private rozamiento(): void {
    const { d, e, r } = this;
    d.bloque("Rozamiento de la base");
    d.dato("mu", "μ", e.mu_friction, "", { que: "Rozamiento entre la zapata y el terreno" });
    d.paso("Rd", "R_{d}", "mu*V", "kN", { que: "Lo que resiste la base", articulo: `${SE}4.2.2.1.2`, modulo: r.Rd_slide });
  }
  private horizontal(H: number): void {
    const { d } = this;
    const { Hx, Hy } = this.carga;
    if (this.textos) return void d.dato("H", "H", H, "kN", { que: "Lo que empuja de lado, en total" });
    d.dato("Hx", "H_{x}", Hx, "kN");
    d.dato("Hy", "H_{y}", Hy, "kN");
    d.paso("H", "H", "sqrt(Hx^2 + Hy^2)", "kN", { que: "Lo que empuja de lado", modulo: H });
  }

  deslizamiento(): number {
    const { d, e } = this;
    this.seccion().cargas([]).pesos();
    this.rozamiento();
    d.bloque("Comparación");
    this.horizontal(e.H);
    d.paso("FS", "FS", "Rd/H", "", { que: "Seguridad al deslizamiento" });
    d.dato("FL", "FS_{mín}", this.sismo ? 1.1 : 1.5, "", { que: `La que se pide${this.sismo ? " con sismo" : ""}`, articulo: `${SE}tabla 2.1` });
    return d.paso("u", "η", "FL/FS", "", AP);
  }

  giro(): number {
    const { d, r } = this;
    const c = this.carga;
    const g = deslizamientoGiro(Math.hypot(c.Hx, c.Hy), Math.abs(c.Mz ?? 0), r.Rd_slide, r.B_eq, r.L_eq, c.situacion);
    this.seccion().cargas().pesos();
    this.equivalente();
    this.rozamiento();
    d.dato("rho", "ρ", g.rho, "m", { que: "Distancia media del área equivalente a su centro: el brazo del rozamiento al girar" });
    d.bloque("Comparación", { nota: "El rozamiento de la base se reparte entre lo que empuja de lado y lo que la hace girar en planta." });
    this.horizontal(Math.hypot(c.Hx, c.Hy));
    d.dato("Mz", "M_{z}", Math.abs(c.Mz ?? 0), "kN·m", { que: "Par del pilar alrededor de la vertical" });
    d.dato("gr", "γ_{R}", this.sismo ? 1.1 : 1.5, "", { que: `La seguridad que se pide${this.sismo ? " con sismo" : ""}`, articulo: `${SE}tabla 2.1` });
    return d.paso("u", "η", "gr*(H/Rd + Mz/(Rd*rho))", "", { que: "Aprovechamiento", modulo: g.aprovechamiento });
  }

  regla(id: string, m: Eje): number | null {
    const { d, e } = this;
    if (id === "diametro-min") {
      const phi = [e.phi_x, e.phi_y, ...(e.supLleva ? [e.phi_sup_x!, e.phi_sup_y!] : [])];
      d.bloque("Diámetro mínimo");
      d.dato("phi", "Ø", Math.min(...phi), "mm", { que: "El menor de las parrillas" });
      d.dato("pmin", "Ø_{mín}", 12, "mm", { articulo: `${A}§9.8.2.1(1)` });
      return d.paso("u", "η", "pmin/phi", "", AP);
    }
    const s = /^separacion-sup-/.test(id) ? (m === "x" ? e.s_sup_x! : e.s_sup_y!) : m === "x" ? e.s_x : e.s_y;
    d.bloque("Separación entre barras");
    d.dato("s", "s", s, "mm");
    d.dato("smax", "s_{máx}", 300, "mm", { articulo: `${A}§9.3.1.1(3)` });
    return d.paso("u", "η", "s/smax", "", AP);
  }

  parrilla(m: Eje): { u: number; limita: string } {
    const { d } = this;
    this.seccion().cargas().materiales(true, true);
    const limita = this.necesaria(m);
    d.bloque("Comparación");
    if (!d.tiene("As")) return { u: d.dato("u", "η", 2, "", { que: "No cumple con ninguna armadura", nota: "Sin nada con que comparar, la comprobación pone un 2" }), limita };
    this.puesta(m);
    return { u: d.paso("u", "η", "As/Ap", "", AP), limita };
  }
}

/** Cómo se llaman las cosas cuando el módulo no comprueba una zapata aislada, sino la resultante de otra (una combinada, una corrida). */
export interface TextosTerreno {
  lados: Record<Eje, string>;
  pilar: string;
  carga: string;
  nota: string;
}

/** El desarrollo de una fila del terreno del módulo de zapatas con su entrada (sin linderos ni centradoras). */
export function desarrolloTerreno(id: string, x: OrigenFilaZapata, textos: TextosTerreno): { d: Desarrollo; u: number } | null {
  const s = new Zapatas({ circular: false, seccion: { forma: "rectangular" } } as DemandasZapata, { tipo: "centrada", cambia: false, su: 1, sv: 1 }, x, textos);
  const m: Eje = id.endsWith("-y") ? "y" : "x";
  const de: Record<string, () => number | null> = { bearing: () => s.presion().u, excentricidad: () => s.excentricidadGrande(m), overturn: () => s.vuelco(m), sliding: () => s.deslizamiento(), [FILA_GIRO]: () => s.giro() };
  const u = de[id.replace(/-[xy]$/, "")]?.();
  return u === undefined || u === null ? null : { d: s.d, u };
}

/** El desarrollo de una fila de `comprobarZapata`; null si no lo tiene. */
export function desarrolloZapata(D: DemandasZapata, z: ZapataCompleta, datos: DatosZapata, otros: readonly OtroPilar[], id: string): DesarrolloZapata | null {
  const ver = new Map<string, OrigenFilaZapata>();
  const c = comprobarZapata(D, z, datos, otros, { ver });
  const fila = c.filas.find((f) => f.id === id);
  if (!fila) throw new NoCuadra(`la comprobación ya no da la fila ${id}`);
  const x = ver.get(id);
  if (!x) {
    // Una hipótesis dicha como fila (el pilar de acero, por su caja)
    const d = new Desarrollo().bloque("Un dato, no una comprobación", { nota: `${fila.descripcion}.` });
    return { d, u: 0, fila };
  }
  const o = orientacion(z);
  const s = new Zapatas(D, o, x);
  const m = s.eje(id.endsWith("-y") ? "y" : "x");
  const { d } = s;
  const con = (r: { u: number; limita?: string } | number | null, columnas?: number[]): DesarrolloZapata | null => (r === null ? null : { d, ...(typeof r === "number" ? { u: r } : r), fila, ...(columnas ? { carga: x.carga, columnas } : {}) });
  const NM = [2, 3, 4];
  switch (id.replace(/-[xy]$/, "")) {
    case "bearing":
      return con(s.presion(), NM);
    case "excentricidad":
      return con(s.excentricidadGrande(m), NM);
    case "overturn":
      return con(s.vuelco(m), NM);
    case "sliding":
      return con(s.deslizamiento(), [0, 1, 2]);
    case FILA_GIRO:
      return con(s.giro(), [0, 1, 2, 3, 4, 5]);
    case "biela-tirante":
    case "flexion":
      return con(s.parrilla(m), NM);
    case "cortante":
      s.seccion().cargas();
      return con(s.cortante(m), NM);
    case "punzonamiento":
      s.seccion().cargas();
      return con(s.punzonamiento(), NM);
    case "punzonamiento-max":
      s.seccion().cargas();
      return con(s.punzonamientoMaximo(), NM);
    case "anclaje":
      s.seccion().cargas().materiales(true, true);
      s.necesaria(m);
      return con(s.anclaje(m), NM);
    case "cuantia-min":
      s.seccion().materiales(true, true);
      d.bloque("Armadura mínima", { nota: "La que aguanta el momento que fisura la zapata, para que no rompa sin avisar." });
      s.minima();
      s.puesta(m);
      return con(d.paso("u", "η", "Amin/Ap", "", AP));
    case "armado-sup":
      s.seccion().cargas();
      return con(s.armadoSuperior(m), NM);
    case "traccion-sup":
      s.seccion().cargas().materiales(false, true);
      s.arriba(m);
      d.bloque("Comparación", { nota: "Lo aguanta el hormigón solo: no hace falta armar arriba." });
      return con(d.paso("u", "η", "Ms/Mf", "", AP), NM);
    case "separacion":
    case "separacion-sup":
    case "diametro-min":
      return con(s.regla(id, m));
    default:
      return null;
  }
}
