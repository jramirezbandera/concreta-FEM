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
/** Lo que el módulo integra por puntos, o aquí por tiras. */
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
  /** La ley lineal de presiones de la carga (kN/m² y kN/m³, desde el centro) y hacia dónde sube; null, si vuelca. */
  private plano: { a: number; bx: number; by: number } | null = null;
  private hacia: Record<Eje, 1 | -1> = { x: 1, y: 1 };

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

  /**
   * La presión del terreno con la que se arma, lineal, y el peso que se le descuenta. Deja `s0` (en el centro),
   * `i<m>` (lo que sube hasta el borde hacia el que se aparta la carga, si se aparta) y `g`.
   */
  reparto(): this {
    const { d, r, e } = this;
    d.bloque("Presión con la que se arma", { nota: "El terreno aprieta más hacia donde se aparta la carga. Se cuenta con el peso de la zapata y el de las tierras, y luego se les descuenta: bajan a la vez que el terreno sube, y no la doblan." });
    if (this.V === "") this.pesos();
    this.hacia = { x: r.exE_elu >= 0 ? 1 : -1, y: r.eyE_elu >= 0 ? 1 : -1 };
    for (const z of ["x", "y"] as const) this.excentricidad(this.eje(z), "V");
    const V = d.valor("V");
    const [ex, ey] = [d.valor("ex"), d.valor("ey")];
    const [rx, ry] = [ex / e.B, ey / e.L];
    d.paso("g", "g", `(${this.V})/(lx*ly)`, "kN/m²", { que: "Lo que pesan por metro cuadrado" });
    if (rx >= 0.5 || ry >= 0.5) {
      // Vuelca: el módulo pone toda la carga en su punto, como mucho en el borde
      this.plano = null;
      d.bloque("La carga cae fuera de la zapata", { nota: "No hay presión que la equilibre: para el armado se toma toda en el borde." });
      return this;
    }
    if (rx + ry <= 1 / 6) {
      d.paso("s0", "σ_{0}", "V/(lx*ly)", "kN/m²", { que: "Presión en el centro" });
      for (const z of ["x", "y"] as const) {
        const m = this.eje(z);
        if (d.valor(`e${m}`) > 0) d.paso(`i${m}`, `Δσ_{${z}}`, `6*V*e${m}/(lx*ly*l${m})`, "kN/m²", { que: `Lo que sube hasta el borde, según ${z}, y lo que baja hasta el otro` });
      }
    } else if (Math.min(rx, ry) < 1e-3) {
      const m: Eje = rx >= ry ? "x" : "y";
      const z = this.eje(m);
      d.paso("lc", "l_{c}", `3*(l${m}/2 - e${m})`, "m", { que: `Lo que apoya según ${z}: el otro extremo se despega` });
      d.paso("sm", "σ_{máx}", `2*V/(l${otro(m)}*lc)`, "kN/m²", { que: "Presión en el borde" });
      d.paso(`i${m}`, `Δσ_{${z}}`, `sm/lc*l${m}/2`, "kN/m²", { que: "Lo que cambia del centro al borde" });
      d.paso("s0", "σ_{0}", `sm - i${m}`, "kN/m²", { que: "En el centro; si es negativa, ahí no apoya" });
    } else {
      const p = r.planoSls;
      if (!p) throw new NoCuadra("la presión de esta carga no tiene solución");
      d.dato("s0", "σ_{0}", p.a, "kN/m²", { que: "En el centro. Se busca por tanteo la presión que equilibra la carga con una esquina despegada" });
      for (const z of ["x", "y"] as const) {
        const m = this.eje(z);
        d.dato(`i${m}`, `Δσ_{${z}}`, (Math.abs(m === "x" ? p.bx : p.by) * (m === "x" ? e.B : e.L)) / 2, "kN/m²", { que: `Lo que sube hasta el borde, según ${z}` });
      }
    }
    const i = (m: Eje) => (d.tiene(`i${m}`) ? d.valor(`i${m}`) : 0);
    this.plano = { a: d.valor("s0"), bx: (this.hacia.x * 2 * i("x")) / e.B, by: (this.hacia.y * 2 * i("y")) / e.L };
    // Que equilibra la carga: su suma y sus momentos, por tiras
    const t = this.suma(-e.B / 2, e.B / 2, -e.L / 2, e.L / 2, 0, false);
    const casi = (u: number, v: number, escala: number) => Math.abs(u - v) <= 2e-3 * escala;
    if (!casi(t.F, V, V) || (rx >= 1e-3 && !casi(t.Mx, this.hacia.x * V * ex, V * e.B)) || (ry >= 1e-3 && !casi(t.My, this.hacia.y * V * ey, V * e.L))) throw new NoCuadra("la presión no equilibra la carga");
    return this;
  }

  /**
   * Lo que empuja el terreno en un rectángulo, sin el peso `g`: su suma (kN) y sus momentos respecto al centro
   * (`Mx`, Σp·x; `My`, Σp·y), donde la presión no baja de cero. Por tiras según x, exacto en cada una.
   */
  private suma(x0: number, x1: number, y0: number, y1: number, g: number, fina = true): { F: number; Mx: number; My: number } {
    const p = this.plano!;
    const n = fina ? 4000 : 1500;
    const r = { F: 0, Mx: 0, My: 0 };
    for (let k = 0; k < n; k++) {
      const x = x0 + ((k + 0.5) * (x1 - x0)) / n;
      const dx = (x1 - x0) / n;
      const s = (y: number) => p.a + p.bx * x + p.by * y;
      // El trozo de la tira con presión
      let [u, v] = [y0, y1];
      if (s(u) < 0 && s(v) < 0) v = u;
      else if (s(u) < 0) u = -(p.a + p.bx * x) / p.by;
      else if (s(v) < 0) v = -(p.a + p.bx * x) / p.by;
      const [su, sv, l] = [s(u), s(v), v - u];
      const f = ((su + sv) / 2) * l * dx - g * (y1 - y0) * dx;
      r.F += f;
      r.Mx += f * x;
      r.My += ((l * (su * (2 * u + v) + sv * (u + 2 * v))) / 6) * dx - (g * (y1 * y1 - y0 * y0) * dx) / 2;
    }
    return r;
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

  /**
   * Lo que empuja el terreno, por metro de ancho, de `t0` (m, desde el centro de la zapata según `m`) al borde
   * del lado `s`, y su momento respecto a `ref`: en la mitad más cargada del ancho, como el módulo.
   */
  private empuje(m: Eje, s: 1 | -1, t0: number, ref: number): { F: number; M: number; entero: boolean } {
    const { e } = this;
    const [l, w] = m === "x" ? [e.B, e.L] : [e.L, e.B];
    const borde = (s * l) / 2;
    if (s * (borde - t0) <= 0) return { F: 0, M: 0, entero: true };
    const p = this.plano;
    if (!p) {
      const R = this.d.valor(this.R);
      const ex = m === "x" ? this.r.exE_elu : this.r.eyE_elu;
      const dentro = s * (ex - t0) >= 0;
      return { F: dentro ? R / w : 0, M: dentro ? (R * s * (ex - ref)) / w : 0, entero: false };
    }
    const g = this.d.valor("g");
    const [bm, bo] = m === "x" ? [p.bx, p.by] : [p.by, p.bx];
    const media = Math.abs(bo) * (w / 2) >= 1e-9;
    const [w0, w1] = !media ? [-w / 2, w / 2] : bo > 0 ? [0, w / 2] : [-w / 2, 0];
    const minimo = Math.min(...[t0, borde].flatMap((t) => [w0, w1].map((y) => p.a + bm * t + bo * y)));
    const [a, b] = s > 0 ? [t0, borde] : [borde, t0];
    if (minimo >= 0) {
      const q = (t: number) => p.a + bm * t + (bo * (w0 + w1)) / 2 - g;
      const [v, qa, qb] = [Math.abs(borde - t0), q(t0), q(borde)];
      const F = ((qa + qb) / 2) * v;
      return { F, M: F * Math.abs(t0 - ref) * (s * (t0 - ref) >= 0 ? 1 : -1) + (v * v * (qa + 2 * qb)) / 6, entero: true };
    }
    const r = m === "x" ? this.suma(a, b, w0, w1, g) : this.suma(w0, w1, a, b, g);
    return { F: r.F / (w1 - w0), M: (s * ((m === "x" ? r.Mx : r.My) - r.F * ref)) / (w1 - w0), entero: false };
  }

  /** Lo que lleva una presión entera del centro del ancho al borde: la fórmula de `p2` (en el borde) y de cuánto baja por metro. */
  private enElBorde(m: Eje, s: 1 | -1): { p2: string; baja: string } {
    const { d } = this;
    const o = otro(m);
    const signo = s === this.hacia[m] ? 1 : -1;
    const hay = d.tiene(`i${m}`);
    return { p2: `s0${hay ? ` ${signo > 0 ? "+" : "-"} i${m}` : ""}${d.tiene(`i${o}`) ? ` + i${o}/2` : ""} - g`, baja: hay ? `${signo > 0 ? "-" : "+"} 2*i${m}/l${m}` : "" };
  }

  /**
   * El vuelo que manda según `peso`, desde la cara o el eje del pilar: deja `a` y, de un metro de ancho, lo que
   * empuja el terreno en él (`F1`) y su momento en su arranque (`M1`). Con `util`, sólo lo de más allá de un canto útil.
   */
  private vuelo(m: Eje, desde: "cara" | "eje", peso: (x: { F: number; M: number }) => number, util = 0): void {
    const { d, e, exc } = this;
    const c = m === "x" ? e.bc : e.hc;
    const { cx, cy } = posicionPilar(e);
    const pilar = m === "x" ? cx : cy;
    const lados = ([1, -1] as const).map((s) => {
      const ref = pilar + (desde === "cara" ? (s * c) / 2 : 0);
      return { s, ref, ...this.empuje(m, s, ref + s * util, ref) };
    });
    const x = lados.reduce((p, q) => (peso(q) > peso(p) ? q : p));
    const mitad = desde === "eje";
    const formula = exc[m] ? (mitad ? `l${m}/2 ${x.s > 0 ? "+" : "-"} p${m}` : x.s > 0 ? `l${m} - c${m}` : "0") : mitad ? `l${m}/2` : `(l${m} - c${m})/2`;
    d.paso("a", "a", formula, "m", { que: `${mitad ? "Del eje" : "De la cara"} del pilar al borde${exc[m] ? "" : ", el lado más cargado"}`, });
    const largo = util > 0 ? `(a - d${m}/1000)` : "a";
    const mas = d.tiene(`i${otro(m)}`) || !this.plano ? "de la mitad más cargada del ancho" : "del ancho";
    if (this.plano && x.entero && d.valor("a") > util) {
      const { p2, baja } = this.enElBorde(m, x.s);
      d.paso("q2", "σ_{2}", p2, "kN/m²", { que: `Presión en el borde, media ${mas}, sin el peso` });
      d.paso("q1", "σ_{1}", `q2${baja ? ` ${baja}*${largo}` : ""}`, "kN/m²", { que: util > 0 ? "A un canto útil de la cara" : mitad ? "En el eje del pilar" : "En la cara del pilar" });
      d.paso("F1", util > 0 ? "V_{Ed}" : "R_{1d}", `${util > 0 ? "max(" : ""}(q1 + q2)/2*${largo}${util > 0 ? ", 0)" : ""}`, "kN/m", { que: "Lo que empuja el terreno en ese vuelo, por metro de ancho", ...(util > 0 ? {} : { modulo: x.F }) });
      if (!(util > 0)) d.paso("M1", "M_{1d}", "a^2*(q1 + 2*q2)/6", "kN·m/m", { que: `Su momento ${mitad ? "en el eje" : "en la cara"} del pilar`, modulo: x.M });
      return;
    }
    const que = this.plano ? `Lo que empuja el terreno en ese vuelo, por metro ${mas}, sin el peso. Sumado por tiras: parte de la zapata se despega` : "Lo que empuja en ese vuelo, por metro de ancho: toda la carga, en el borde";
    d.dato("F1", util > 0 ? "V_{Ed}" : "R_{1d}", Math.max(0, x.F), "kN/m", { que });
    if (!(util > 0)) d.dato("M1", "M_{1d}", x.M, "kN·m/m", { que: `Su momento ${mitad ? "en el eje" : "en la cara"} del pilar` });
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
        this.vuelo(m, "eje", (x) => x.M - 0.25 * (m === "x" ? e.bc : e.hc) * x.F);
        this.util(m);
        const ancho = m === "x" ? e.L : e.B;
        d.paso("Td", "T_{d}", `max(M1 - 0.25*c${m}*F1, 0)/(0.85*d${m}/1000)`, "kN/m", { que: "Tracción de las barras: R_{1d}·(x_{1} − 0,25·c)/(0,85·d), con x_{1} = M_{1d}/R_{1d}", articulo: "EHE-08 58.4.1.1", modulo: (m === "x" ? r.Td_x : r.Td_y) / ancho, tolerancia: POR_PUNTOS });
        d.paso("Aq", "A_{s,carga}", "Td*1000/min(fyd, 400)", "mm²/m", { que: "En un tirante el acero no pasa de 400 N/mm², para que no fisure", articulo: `${A}§6.5 · EHE-08 40.2`, modulo: m === "x" ? r.As_req_x : r.As_req_y, tolerancia: POR_PUNTOS });
      } else {
        d.bloque(`Armadura según ${z}: flexión`, { nota: "La zapata es flexible (vuela más de dos veces su canto): cada lado trabaja como una ménsula que sale de la cara del pilar." });
        this.vuelo(m, "cara", (x) => x.M);
        this.util(m);
        d.paso("M", "M_{Ed}", "max(M1, 0)", "kN·m/m", { modulo: m === "x" ? r.MEd_x : r.MEd_y, tolerancia: POR_PUNTOS });
        d.paso("mu", "μ", `M*1000000/(1000*d${m}^2*fcd)`, "", { que: "Momento reducido" });
        const req = m === "x" ? r.As_req_x : r.As_req_y;
        if (req === Infinity) return "el hormigón comprimido: con ese canto no hay armadura que baste";
        d.paso("w", "ω", "1 - sqrt(1 - 2*mu)", "", { que: "Cuantía mecánica" });
        d.paso("Aq", "A_{s,carga}", `w*1000*d${m}*fcd/fyd`, "mm²/m", { articulo: `${A}§6.1`, modulo: req, tolerancia: 2 * POR_PUNTOS });
      }
      pide = "Aq";
    }
    d.bloque("Armadura que hace falta", pide === "0" ? { nota: `Según ${z} la flexión se la lleva la viga centradora: a la zapata le queda la mínima.` } : {});
    this.minima();
    if (pide === "0") {
      d.paso("As", "A_{s,nec}", "Amin", "mm²/m", { modulo: m === "x" ? r.As_adopted_x : r.As_adopted_y });
      return "la armadura mínima";
    }
    d.paso("As", "A_{s,nec}", "max(Aq, Amin)", "mm²/m", { que: "La mayor de las dos", modulo: m === "x" ? r.As_adopted_x : r.As_adopted_y, tolerancia: 2 * POR_PUNTOS });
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
    this.util(m);
    this.vuelo(m, "cara", (x) => x.F, (m === "x" ? r.d_x : r.d_y) / 1000);
    d.paso("VEd", "V_{Ed}", "F1", "kN/m", { que: "Lo que empuja el terreno más allá", modulo: m === "x" ? r.VEd_x : r.VEd_y, tolerancia: POR_PUNTOS }) ;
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

  /** Lo que empuja el terreno, sin el peso, dentro del contorno a distancia `a` del pilar, y si aprieta en todo él (kN). */
  private dentro(a: number): { F: number; entero: boolean } {
    const { e, plano: p } = this;
    if (!p) return { F: 0, entero: false };
    const g = this.d.valor("g");
    const { cx, cy } = posicionPilar(e);
    const [x0, x1] = [Math.max(-e.B / 2, cx - e.bc / 2 - a), Math.min(e.B / 2, cx + e.bc / 2 + a)];
    let entero = true;
    // Lo de delante del pilar, en 16 tiras, como el módulo: con la carga casi en el borde la presión se junta
    // en unos centímetros y con más tiras saldría otra cosa. Las esquinas redondeadas, en tiras finas
    const [m0, m1] = [Math.max(x0, cx - e.bc / 2), Math.min(x1, cx + e.bc / 2)];
    const trozo = (u: number, v: number, n: number): number => {
      let s = 0;
      for (let i = 0; i < n; i++) s += this.tira(u + ((i + 0.5) * (v - u)) / n, a, g, cx, cy, () => (entero = false));
      return v > u ? (s * (v - u)) / n : 0;
    };
    return { F: trozo(x0, m0, 10000) + trozo(m0, m1, 16) + trozo(m1, x1, 10000), entero };
  }

  /** De la tira en x (m), lo que empuja el terreno dentro del contorno, sin el peso, por metro. */
  private tira(x: number, a: number, g: number, cx: number, cy: number, cortada: () => void): number {
    const { e } = this;
    const p = this.plano!;
    const fuera = Math.max(Math.abs(x - cx) - e.bc / 2, 0);
    const h = Math.sqrt(Math.max(0, a * a - fuera * fuera));
    const [y0, y1] = [Math.max(-e.L / 2, cy - e.hc / 2 - h), Math.min(e.L / 2, cy + e.hc / 2 + h)];
    const [u, v] = [p.a + p.bx * x + p.by * y0, p.a + p.bx * x + p.by * y1];
    if (u < 0 || v < 0) cortada();
    const q = u >= 0 && v >= 0 ? (u + v) / 2 : u < 0 && v < 0 ? 0 : Math.max(u, v) ** 2 / (2 * Math.abs(v - u));
    return (q - g) * Math.max(0, y1 - y0);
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
    const [R, u, be] = [d.valor(this.R), d.valor("ua"), d.valor("be")];
    // Lo que descarga el terreno de dentro: lo del módulo, deducido de su tensión, frente a lo de aquí
    const Vef = r.vEd_punch * u * r.d_avg;
    const Vred = pos === "interior" ? Vef - (be - 1) * R : Vef / be;
    const { F, entero } = this.dentro(a);
    const suyo = Vred > 1e-9 * R ? R - Vred : F;
    if (Math.abs(suyo - F) > POR_PUNTOS * R) throw new NoCuadra(`el terreno de dentro del perímetro empuja ${F} kN y la comprobación toma ${suyo}`);
    if (pos === "interior" && entero) {
      d.paso("At", "A_{t}", "cx*cy + 2*a*(cx + cy) + pi*a^2", "m²", { que: "Terreno que queda dentro" });
      d.paso("Rt", "R_{t}", "(s0 - g)*At", "kN", { que: "Lo que empuja, sin el peso: el pilar está en el centro, y ahí la presión es la media", modulo: suyo, tolerancia: (POR_PUNTOS * R) / Math.max(1e-9, Math.abs(suyo)) });
    } else d.dato("Rt", "R_{t}", suyo, "kN", { que: `Lo que empuja el terreno que queda dentro, sin el peso${this.plano ? ", sumado por tiras" : ": la carga cae fuera, y no se cuenta"}` });
    d.paso("Vr", "V_{Ed,red}", `max(${this.R} - Rt, 0)`, "kN", { que: "La carga del pilar menos lo que empuja el terreno de dentro", articulo: `${A}(6.48)` });
    d.paso("v", "v_{Ed}", pos === "interior" ? `(Vr + (be - 1)*${this.R})/(ua*dm)` : "be*Vr/(ua*dm)", "N/mm²", { que: pos === "interior" ? "Tensión en el perímetro; el momento no se reduce con el terreno" : "Tensión en el perímetro", articulo: `${A}(6.51)`, modulo: r.vEd_punch });
    d.bloque("Lo que aguanta el hormigón");
    for (const z of ["x", "y"] as const) {
      const m = this.eje(z);
      const [phi, s] = m === "x" ? [e.phi_x, e.s_x] : [e.phi_y, e.s_y];
      d.paso(`A${m}`, `A_{s,${z}}`, `${getBarArea(phi)}*1000/${s}`, "mm²/m", { que: `Ø${phi}/${s}` });
    }
    d.dato("fck", "f_{ck}", e.fck, "N/mm²");
    d.paso("k", "k", "min(1 + sqrt(200/dm), 2)", "", { que: "Efecto del canto" });
    d.paso("ro", "ρ_{l}", "min(sqrt(Ax/(1000*dx)*Ay/(1000*dy)), 0.02)", "", { que: "Cuantía de la parrilla, la media geométrica de las dos direcciones", articulo: `${A}§6.4.4(1)` });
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

  /** La tracción que queda cerca del borde (§9.8.2.2) y lo que hay para anclarla, donde más justo va; null si no trabaja como ménsula. */
  private enLaPunta(m: Eje): { x: number; s: 1 | -1; F: number; M: number; ref: number; alfa: number; entero: boolean; u: number } | null {
    const { d, e, r } = this;
    if (!this.mensula(m) || !this.plano) return null;
    const [l, c, phi, sb, util] = m === "x" ? [e.B, e.bc, e.phi_x, e.s_x, r.d_x] : [e.L, e.hc, e.phi_y, e.s_y, r.d_y];
    const { cx, cy } = posicionPilar(e);
    const pilar = m === "x" ? cx : cy;
    const v = this.exc[m] ? l - c : (l - c) / 2;
    const x0 = Math.min(e.h / 2, v);
    const alfa = Math.min(1, Math.max(0.7, 1 - (0.15 * (Math.min(e.cover, (sb - phi) / 2) - phi)) / phi));
    let peor: ReturnType<Zapatas["enLaPunta"]> = null;
    for (const s of [1, -1] as const) {
      if (Math.abs(l / 2 - s * pilar - c / 2 - v) > 1e-6) continue;
      const ref = pilar + s * (c / 2 - 0.15 * c);
      for (let k = 0; k <= 20; k++) {
        const x = x0 + ((v - x0) * k) / 20;
        const { F, M, entero } = this.empuje(m, s, (s * l) / 2 - s * x, ref);
        const Fs = Math.max(0, M) / (0.9 * (util / 1000));
        const u = (alfa * (phi / 4) * ((Fs * 1000) / d.valor("Ap"))) / d.valor("fbd") / Math.max(x * 1000 - e.cover, 1);
        if (!peor || u > peor.u) peor = { x, s, F, M, ref, alfa, entero, u };
      }
    }
    return peor;
  }

  anclaje(m: Eje, fila: FilaZapata): number {
    const { d, e } = this;
    const enPunta = / mm del borde/.test(fila.descripcion);
    d.bloque("Anclaje", { nota: enPunta ? "Cerca del borde la barra tiene menos tracción, pero también le queda mucha menos barra para tomarla: aquí es donde va más justa." : "La barra tiene que entrar lo bastante en el vuelo para tomar su tracción." });
    this.puesta(m);
    d.dato("phi", "Ø", m === "x" ? e.phi_x : e.phi_y, "mm");
    d.paso("fbd", "f_{bd}", "2.25*0.7*fctm/1.5", "N/mm²", { que: "Adherencia", articulo: `${A}(8.2)` });
    if (!d.tiene("r")) d.dato("r", "r", e.cover, "mm", { que: "Recubrimiento" });
    const AP2 = { que: "Aprovechamiento", nota: "Por encima de 1 la barra recta no cabe: acaba en patilla, que se queda en el 70 % si las barras no van muy juntas" };
    if (enPunta) {
      const p = this.enLaPunta(m);
      if (!p) throw new NoCuadra("no se encuentra la sección cerca del borde donde se ancla la barra");
      if (!d.tiene(`d${m}`)) this.util(m);
      d.dato("xb", "x", p.x, "m", { que: "Distancia al borde: de medio canto a la cara del pilar, la peor", articulo: `${A}§9.8.2.2` });
      const { p2, baja } = this.enElBorde(m, p.s);
      if (p.entero) {
        d.paso("qb", "σ_{2}", p2, "kN/m²", { que: "Presión en el borde, sin el peso" });
        d.paso("qx", "σ_{x}", `qb${baja ? ` ${baja}*xb` : ""}`, "kN/m²", { que: "A esa distancia" });
        d.paso("Rx", "R", "(qb + qx)/2*xb", "kN/m", { que: "Lo que empuja el terreno de ahí al borde" });
        d.paso("ze", "R·z_{e}", `Rx*(${this.exc[m] ? `l${m} - c${m}` : `(l${m} - c${m})/2`} + 0.15*c${m}) - xb^2*(qb + 2*qx)/6`, "kN·m/m", { que: "Su momento respecto a un punto algo por dentro de la cara del pilar", modulo: p.M });
      } else d.dato("ze", "R·z_{e}", p.M, "kN·m/m", { que: "El momento de lo que empuja el terreno de ahí al borde, respecto a un punto algo por dentro de la cara del pilar; por tiras, que parte se despega" });
      d.paso("Fs", "F_{s}", `max(ze, 0)/(0.9*d${m}/1000)`, "kN/m", { que: "Tracción de las barras en ese punto", articulo: `${A}(9.13)` });
      d.dato("a2", "α_{2}", p.alfa, "", { que: "Por el recubrimiento", articulo: `${A}tabla 8.2` });
      d.paso("lbd", "l_{bd}", "a2*phi/4*Fs*1000/Ap/fbd", "mm", { que: "El anclaje que hace falta para esa tracción", articulo: `${A}§8.4.4` });
      d.paso("li", "l_{disp}", "max(xb*1000 - r, 1)", "mm", { que: "Lo que queda de barra" });
      return d.paso("u", "η", "lbd/li", "", AP2);
    }
    d.paso("ss", "σ_{sd}", d.tiene("As") ? "fyd*min(As/Ap, 1)" : "fyd", "N/mm²", { que: d.tiene("As") ? "Tensión de las barras" : "Las barras, a su límite: con ese canto no hay armadura que baste" });
    d.paso("lb", "l_{b}", "phi/4*fyd/fbd", "mm", { que: "Anclaje de la barra a su límite", articulo: `${A}(8.3)` });
    d.paso("lbd", "l_{bd}", "max(phi/4*ss/fbd, 0.3*lb, 10*phi, 100)", "mm", { que: "El que hace falta, con sus mínimos", articulo: `${A}§8.4.4` });
    d.paso("li", "l_{disp}", this.exc[m] ? `(l${m} - c${m})*1000 - r` : `(l${m} - c${m})/2*1000 - r`, "mm", { que: "Lo que hay desde la cara del pilar" });
    return d.paso("u", "η", "lbd/li", "", AP2);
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
    const { d } = this;
    this.seccion().cargas([]).pesos();
    this.rozamiento();
    d.bloque("Comparación");
    this.horizontal(Math.hypot(this.carga.Hx, this.carga.Hy));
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
      return con(s.anclaje(m, fila), NM);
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
