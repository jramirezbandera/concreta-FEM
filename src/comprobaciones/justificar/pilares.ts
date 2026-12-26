/**
 * JU3 (`docs/fem3d/justificacion.md`): el desarrollo de las comprobaciones de un tramo de pilar de hormigón. Los
 * momentos con sus excentricidades (CE Anejo 19 §5.8.8), el agotamiento de la sección, el cortante, la torsión, y
 * las reglas de armado del Código y de la NCSE-02.
 *
 * Se parte de la fila que da `comprobarTramo` y se repite con su demanda, su armado y sus γ (en la situación
 * sísmica son otros). Una combinación con el sismo del programa da varias demandas, las de sus signos: vale la que
 * llega al aprovechamiento de la fila.
 */
import { COT_THETA_CORTANTE } from "../concreta/data/factors.ts";
import { Es, getConcrete } from "../concreta/data/materials.ts";
import { getBarArea } from "../concreta/data/rebar.ts";
import { calcRcShear } from "../concreta/lib/calculations/rcBeams.ts";
import type { RCAgotamiento, RCColumnResult, RCExcentricidad } from "../concreta/lib/calculations/rcColumns.ts";
import { areaDe, cercosEnPilar, type ArmadoPilar, type Cercos } from "../armado.ts";
import { capacidad, envolventes, gammasDe, mayoracion, moduloPilar, seccionesCortanteCircular, seccionPilarEsviada, superficiePilar, zonasCerca, zonasDe, type FilaPilar, type SeccionCortanteCircular } from "../comprobar/pilares.ts";
import { entradaPilar, geometriaPilar, ND_MINIMO, type EntradaPilar, type GeometriaPilar } from "../comprobar/entradaPilar.ts";
import { momentoEsviado } from "../comprobar/flexionEsviada.ts";
import { resistencias, type Gammas } from "../comprobar/gammas.ts";
import { combinaCortantes, torsionPilar, TORSOR_PEQUENO } from "../comprobar/torsionPilar.ts";
import { SEPARACION_BARRAS_TORSION, traccionTorsion } from "../comprobar/torsion.ts";
import type { Demanda, DemandasTramo } from "../demandas/pilares.ts";
import { ALCANCE_SUJETA, interioresPilar } from "../interiores.ts";
import { exigenciasPilar, intervaloBarras } from "../sismoArmado.ts";
import { Desarrollo, NoCuadra, type TablaJustificacion } from "./desarrollo.ts";
import { cifra } from "./expresion.ts";
import { agotarSeccion, barrasAgotadas, dibujoSeccion, type BarraAgotada } from "./seccionAgotada.ts";

const A = "CE Anejo 19 ";
/** Lo que el módulo integra por franjas. */
const NUMERICA = 3e-3;
/** Lo que la superficie de agotamiento, por puntos, se puede quedar por dentro del momento exacto. */
const POR_PUNTOS = 0.02;

export interface DesarrolloPilar {
  d: Desarrollo;
  /** El aprovechamiento al que llega; null en una fila que sólo informa. */
  u: number | null;
  limita?: string;
}

const uso = { que: "Aprovechamiento" };
const diametroDe = (area: number) => Math.sqrt((4 * area) / Math.PI);

/** El desarrollo de una fila con una demanda y los cercos de su sección. */
class Tramo {
  readonly d = new Desarrollo();
  readonly t: DemandasTramo;
  readonly geo: GeometriaPilar;
  readonly a: ArmadoPilar;
  readonly dem: Demanda | undefined;
  readonly g: Gammas | undefined;
  readonly circular: boolean;
  constructor(t: DemandasTramo, geo: GeometriaPilar, a: ArmadoPilar, dem: Demanda | undefined) {
    this.t = t;
    this.geo = geo;
    this.a = a;
    this.dem = dem;
    this.g = dem && gammasDe(dem);
    this.circular = geo.sectionType === "circular";
  }

  /** El Ø de las barras que fijan el recubrimiento mecánico: las del anillo o las de las esquinas. */
  get barra(): number {
    return this.a.anillo?.diametro ?? this.a.esquinas ?? 0;
  }
  /** Las longitudinales, como operación: «4*201.1 + 2*2*113.1». */
  get areas(): string {
    const { a } = this;
    if (this.circular) return `${a.anillo?.n ?? 0}*${getBarArea(a.anillo?.diametro ?? 0)}`;
    return [`4*${getBarArea(a.esquinas ?? 0)}`, ...[a.caraB, a.caraH].flatMap((c) => (c?.n ? [`2*${c.n}*${getBarArea(c.diametro)}`] : []))].join(" + ");
  }
  get textoBarras(): string {
    const { a } = this;
    if (this.circular) return `${a.anillo?.n ?? 0}Ø${a.anillo?.diametro ?? 0}`;
    return [`4Ø${a.esquinas ?? 0} en las esquinas`, ...(a.caraB?.n ? [`${2 * a.caraB.n}Ø${a.caraB.diametro} en las caras b`] : []), ...(a.caraH?.n ? [`${2 * a.caraH.n}Ø${a.caraH.diametro} en las caras h`] : [])].join(", ");
  }

  medidas(): void {
    const { d, geo } = this;
    if (this.circular) d.dato("D", "D", geo.D!, "mm", { que: "Diámetro" });
    else {
      d.dato("b", "b", geo.b, "mm", { que: "Ancho" });
      d.dato("h", "h", geo.h, "mm", { que: "Canto" });
    }
  }
  /** Sus medidas, el recubrimiento mecánico y toda la armadura. */
  seccion(conArmadura = true): void {
    const { d, a } = this;
    d.bloque("Sección");
    this.medidas();
    d.dato("r", "r", a.recubrimiento, "mm", { que: "Recubrimiento hasta el cerco" });
    d.dato("Dw", "Ø_{w}", a.cercos.diametro, "mm", { que: "Cercos" });
    d.paso("dp", "d′", `r + Dw + ${this.barra}/2`, "mm", { que: "Del paramento al eje de las barras" });
    if (conArmadura) this.armadura();
  }
  armadura(): void {
    this.d.paso("As", "A_{s}", this.areas, "mm²", { que: this.textoBarras });
    this.d.paso("Ac", "A_{c}", this.circular ? "pi*D^2/4" : "b*h", "mm²", { que: "Sección de hormigón" });
  }
  materiales(acero = true): void {
    const { d, a, geo, g } = this;
    const m = resistencias(geo.fck, a.fyk, g);
    const [gc, gs] = [g?.c ?? 1.5, g?.s ?? 1.15];
    const dec = (x: number) => String(x).replace(".", ",");
    d.bloque("Materiales", g ? { nota: `Con el sismo, los coeficientes de la situación accidental: γ_{c} = ${dec(gc)} y γ_{s} = ${dec(gs)}.` } : {});
    d.dato("fck", "f_{ck}", geo.fck, "N/mm²", { que: "Hormigón" });
    d.dato("fcd", "f_{cd}", m.fcd, "N/mm²", { que: `Con γ_{c} = ${dec(gc)}`, ...(Math.abs(m.fcd - geo.fck / gc) > 1e-9 ? { nota: "Sale de la tabla de hormigones del programa, que lleva un decimal" } : {}) });
    if (!acero) return;
    d.dato("fyk", "f_{yk}", a.fyk, "N/mm²", { que: "Acero de las armaduras" });
    d.dato("gs", "γ_{s}", gs);
    d.paso("fyd", "f_{yd}", "fyk/gs", "N/mm²", { modulo: m.fyd });
  }

  /** El axil del módulo y, si el tramo sólo tracciona, por qué no es el de la combinación. */
  axil(e: EntradaPilar): void {
    this.d.dato("N", "N_{Ed}", e.Nd, "kN", { que: "Compresión solicitada", ...(this.dem && -this.dem.esfuerzos[0]! < ND_MINIMO ? { nota: "La sección no se comprime: la regla se mira con la compresión mínima, 1 kN" } : {}) });
  }

  /** El axil máximo. Deja `NRd`. */
  aplastamiento(): void {
    const { d } = this;
    d.bloque("Compresión centrada", { nota: "Con toda la sección comprimida, el hormigón se acorta un 2 ‰ como mucho, y el acero no pasa de 400 N/mm²." });
    d.paso("sc", "σ_{s}", "min(fyd, 400)", "N/mm²", { que: "Tensión del acero" });
    d.paso("NRd", "N_{Rd,máx}", "(fcd*(Ac - As) + sc*As)/1000", "kN", { articulo: `${A}§6.1` });
  }

  /** Esbeltez y su límite; `eje`, el sufijo de sus símbolos. */
  esbeltez(x: RCExcentricidad, r: RCColumnResult, canto: string, eje: string): void {
    const { d } = this;
    const s = eje && `_{${eje}}`;
    d.paso(`i${eje}`, `i${s}`, this.circular ? "D/4" : `${canto}/sqrt(12)`, "mm", { que: "Radio de giro", modulo: x.i });
    d.paso(`la${eje}`, `λ${s}`, `1000*L/i${eje}`, "", { que: "Esbeltez", articulo: `${A}§5.8.3.2(1)`, modulo: x.lambda });
    if (!d.tiene("n")) {
      d.paso("n", "n", "1000*N/(Ac*fcd)", "", { que: "Axil reducido", modulo: r.detalle!.n });
      d.paso("lim", "λ_{lím}", "min(20*0.7*1.1*0.7/sqrt(n), 25)", "", { que: "Por debajo no hace falta el segundo orden", articulo: `${A}(5.13N)`, modulo: r.detalle!.lambdaLim });
    }
  }

  /** Los momentos con sus excentricidades. Deja `Mt<eje>`. */
  excentricidades(x: RCExcentricidad, r: RCColumnResult, canto: string, eje: string, total: number): void {
    const { d } = this;
    const s = (n: string) => (eje ? `_{${n ? `${n},` : ""}${eje}}` : n && `_{${n}}`);
    const c = r.detalle!;
    d.paso(`e0${eje}`, `e${s("0")}`, `1000*M${eje}/N`, "mm", { que: "Excentricidad del cálculo", modulo: x.e0 });
    d.paso(`em${eje}`, `e${s("mín")}`, `max(${canto}/30, 20)`, "mm", { que: "Excentricidad mínima", articulo: `${A}§6.1(4)`, modulo: x.emin });
    d.paso(`e1${eje}`, `e${s("1")}`, `max(e0${eje}, em${eje})`, "mm", { modulo: x.e1 });
    d.paso(`ei${eje}`, `e${s("i")}`, "1000*L/400", "mm", { que: "Imperfección del pilar", articulo: `${A}§5.2(7)`, modulo: x.ei });
    this.esbeltez(x, r, canto, eje);
    if (x.e2 > 0) {
      d.paso(`bf${eje}`, `β${s("φ")}`, `0.35 + fck/200 - la${eje}/150`, "", { articulo: `${A}§5.8.8.3(4)`, modulo: x.betaPhi });
      d.paso(`Kf${eje}`, `K${s("φ")}`, `max(1, 1 + bf${eje}*fi)`, "", { que: "Lo que añade la fluencia", articulo: `${A}(5.37)`, modulo: x.Kphi });
      d.dato(`dc${eje}`, `d${s("")}`, x.d, "mm", { que: "Canto útil de la curvatura: medio canto más el radio de giro de las barras", articulo: `${A}(5.35)` });
      d.paso(`cu${eje}`, `1/r${s("")}`, `Kf${eje}*fyd/(Es*0.45*dc${eje})`, "1/mm", { que: "Curvatura de agotamiento", articulo: `${A}(5.34)`, modulo: x.Kphi * x.invr0 });
      d.paso(`e2${eje}`, `e${s("2")}`, `cu${eje}*(1000*L)^2/${c.c}`, "mm", { que: "Segundo orden", articulo: `${A}§5.8.8.2(3)`, modulo: x.e2 });
    } else d.dato(`e2${eje}`, `e${s("2")}`, 0, "mm", { que: "Segundo orden: no hace falta, λ no pasa de λ_{lím}" });
    d.paso(`et${eje}`, `e${s("tot")}`, `e1${eje} + ei${eje} + e2${eje}`, "mm", { modulo: x.etot });
    d.paso(`Mt${eje}`, `M${s("Ed")}`, `N*et${eje}/1000`, "kN·m", { que: "Momento con sus excentricidades", articulo: `${A}§5.8.8.2`, modulo: total });
  }

  /** El bloque de solicitación: axil, momentos del cálculo y sus excentricidades. */
  solicitacion(e: EntradaPilar, r: RCColumnResult, ejes: readonly ("y" | "z")[] = ["y", "z"]): void {
    const { d } = this;
    d.bloque("Solicitación", { nota: "Los esfuerzos del cálculo ya llevan el segundo orden de la estructura entera; aquí se añade lo del propio pilar, con β = 1." });
    this.axil(e);
    d.dato("L", "L", e.L, "m", { que: "Longitud entre las caras de los forjados" });
    if (r.detalle!.y.e2 > 0 || r.detalle!.z.e2 > 0) {
      d.dato("fi", "φ_{ef}", r.detalle!.phiEf, "", { que: "Fluencia" });
      d.dato("Es", "E_{s}", Es, "N/mm²");
    }
    if (this.circular) {
      d.dato("Mx", "M_{y}", e.MEdy, "kN·m", { que: "Del cálculo" });
      d.dato("Mw", "M_{z}", e.MEdz, "kN·m", { que: "Del cálculo" });
      d.bloque("Momento con sus excentricidades");
      d.paso("M", "M_{0}", "sqrt(Mx^2 + Mw^2)", "kN·m", { que: "El de las dos direcciones", modulo: r.detalle!.y.M0 });
      this.excentricidades(r.detalle!.y, r, "D", "", r.M_res!);
      return;
    }
    if (ejes.includes("y")) d.dato("My", "M_{y}", e.MEdy, "kN·m", { que: "Del cálculo, según el canto h" });
    if (ejes.includes("z")) d.dato("Mz", "M_{z}", e.MEdz, "kN·m", { que: "Del cálculo, según el ancho b" });
    if (ejes.includes("y")) {
      d.bloque("Momento según el canto h");
      this.excentricidades(r.detalle!.y, r, "h", "y", r.MEd_tot_y);
    }
    if (ejes.includes("z")) {
      d.bloque("Momento según el ancho b");
      this.excentricidades(r.detalle!.z, r, "b", "z", r.MEd_tot_z);
    }
  }

  /** Las barras de una sección agotada, en una tabla. */
  private tabla(barras: readonly BarraAgotada[], uniaxial: boolean): TablaJustificacion {
    const n = (x: number, k: number) => x.toFixed(k).replace("-", "−").replace(".", ",");
    // Las que están a la misma profundidad trabajan igual
    const grupos: { b: BarraAgotada; n: number; F: number }[] = [];
    for (const b of [...barras].sort((p, q) => q.eps - p.eps)) {
      const g = uniaxial ? grupos.find((x) => Math.abs(x.b.eps - b.eps) < 1e-9 && Math.abs(x.b.area - b.area) < 1e-9) : undefined;
      if (g) {
        g.n++;
        g.F += b.F;
      } else grupos.push({ b, n: 1, F: b.F });
    }
    return {
      cabecera: ["Barras", ...(uniaxial ? [] : ["Según b, mm"]), uniaxial ? "Desde el centro, mm" : "Según h, mm", "ε, ‰", "σ, N/mm²", "F, kN"],
      filas: grupos.map((g) => [`${g.n > 1 ? g.n : "1"}Ø${Math.round(diametroDe(g.b.area))}`, ...(uniaxial ? [] : [n(g.b.w, 0)]), n(uniaxial && this.porAncho ? g.b.w : g.b.v, 0), n(1000 * g.b.eps, 2), n(g.b.sigma, 0), n(g.F, 1)]),
      pie: ["Suma", ...(uniaxial ? [] : [""]), "", "", "", n(barras.reduce((t, b) => t + b.F, 0), 1)],
    };
  }
  private porAncho = false;

  private agotada(x: number, H: number, epsMax: number, epsMin: number): string {
    const { d } = this;
    d.bloque("Agotamiento de la sección", { nota: "Con ese axil, el mayor momento que la sección equilibra. Las secciones se mantienen planas y el hormigón no tracciona. La fibra neutra se busca por tanteo; aquí se comprueba que las fuerzas suman N_{Ed}. La compresión, positiva." });
    d.dato("x", "x", x, "mm", { que: x > H ? "Fibra neutra: fuera de la sección, que va entera comprimida" : "Fibra neutra, desde el punto más comprimido", articulo: `${A}§6.1` });
    d.dato("ec", "ε_{c}", epsMax, "", { que: "Acortamiento en ese punto" });
    d.dato("es", "ε_{mín}", epsMin, "", { que: epsMin < 0 ? "Alargamiento en el más alejado" : "Acortamiento en el más alejado" });
    return x > H ? "el hormigón, con toda la sección comprimida" : "el aplastamiento del hormigón";
  }

  /** Agotamiento en un plano, con lo que da el módulo. Deja `MRd`. */
  plano(ag: RCAgotamiento, N: number, MRd: number, eje: "y" | "z" | "res", barras: readonly { v: number; w: number; area: number }[]): string {
    const { d, geo } = this;
    this.porAncho = eje === "z";
    const [nv, nw] = eje === "z" ? [0, 1] : [1, 0];
    const mat = getConcrete(geo.fck);
    const m = { ...resistencias(geo.fck, this.a.fyk, this.g), epsC2: mat.eps_c2, epsCu: mat.eps_cu, nExp: mat.n };
    const bs = barrasAgotadas(barras, nv, nw, ag.x, ag.depth, m);
    const [SF, SM] = [bs.reduce((t, b) => t + b.F, 0), bs.reduce((t, b) => t + b.F * (nv * b.v + nw * b.w), 0) / 1000];
    const limita = this.agotada(ag.x, ag.depth, ag.epsTop, ag.epsBot);
    const b = d.bloques[d.bloques.length - 1]!;
    b.tabla = this.tabla(bs, true);
    b.dibujo = dibujoSeccion(this.circular ? { D: geo.D! } : { b: geo.b, h: geo.h }, nv, nw, ag.x, ag.depth, bs.map((q) => ({ ...q, diametro: diametroDe(q.area) })));
    d.dato("SF", "ΣF_{s}", SF, "kN", { que: "Fuerza de las barras, sin el hormigón que ocupan" });
    d.dato("SM", "ΣM_{s}", SM, "kN·m", { que: "Su momento, desde el centro" });
    d.dato("Fc", "F_{c}", ag.Fc / 1000, "kN", { que: "Compresión del hormigón, con el diagrama parábola-rectángulo" });
    d.dato("zc", "z_{c}", ag.depth / 2 - ag.yc, "mm", { que: "Dónde, desde el centro" });
    const suma = d.paso("NR", "N", "Fc + SF", "kN", { que: "Equilibra a N_{Ed}" });
    if (Math.abs(suma - N) > 1e-4 * Math.max(1, Math.abs(N))) throw new NoCuadra(`las fuerzas de la sección suman ${suma} kN y el axil es ${N}`);
    d.paso("MRd", "M_{Rd}", "Fc*zc/1000 + SM", "kN·m", { que: "Momento resistente", articulo: `${A}§6.1`, modulo: MRd, tolerancia: NUMERICA });
    return limita;
  }

  /** Agotamiento a flexión esviada con el axil N (compresión positiva). Deja `MRd`; `MRd` es el de la comprobación. */
  esviada(N: number, My: number, Mz: number, MRd: number): string {
    const { d, geo } = this;
    const s = seccionPilarEsviada(geo, this.a, this.g);
    const e = agotarSeccion(s, N, My, Mz);
    if (!e) throw new NoCuadra("la sección no equilibra ese axil");
    const limita = this.agotada(e.x, e.H, e.epsMax, e.epsMin);
    const b = d.bloques[d.bloques.length - 1]!;
    b.tabla = this.tabla(e.barras, false);
    b.dibujo = dibujoSeccion({ b: geo.b, h: geo.h }, e.nv, e.nw, e.x, e.H, e.barras.map((q) => ({ ...q, diametro: diametroDe(q.area) })));
    const SF = d.dato("SF", "ΣF_{s}", e.barras.reduce((t, q) => t + q.F, 0), "kN", { que: "Fuerza de las barras, sin el hormigón que ocupan" });
    d.dato("SMy", "ΣM_{s,y}", e.barras.reduce((t, q) => t + q.F * q.v, 0) / 1000, "kN·m", { que: "Su momento según h" });
    d.dato("SMz", "ΣM_{s,z}", e.barras.reduce((t, q) => t + q.F * q.w, 0) / 1000, "kN·m", { que: "Su momento según b" });
    d.dato("Fc", "F_{c}", e.Fc, "kN", { que: "Compresión del hormigón, con el diagrama parábola-rectángulo" });
    d.dato("vc", "z_{c,y}", e.vc, "mm", { que: "Dónde, según h desde el centro" });
    d.dato("wc", "z_{c,z}", e.wc, "mm", { que: "Dónde, según b desde el centro" });
    const suma = d.paso("NR", "N", "Fc + SF", "kN", { que: N < 0 ? "Equilibra a N_{Ed}, que tracciona" : "Equilibra a N_{Ed}" });
    if (Math.abs(suma - N) > 1e-5 * (Math.abs(N) + Math.abs(SF) + e.Fc)) throw new NoCuadra(`las fuerzas de la sección suman ${suma} kN y el axil es ${N}`);
    const Ry = d.paso("MRy", "M_{R,y}", "Fc*vc/1000 + SMy", "kN·m");
    const Rz = d.paso("MRz", "M_{R,z}", "Fc*wc/1000 + SMz", "kN·m");
    const exacto = Math.hypot(Ry, Rz);
    if (Math.abs(Ry * Mz - Rz * My) > 1e-3 * exacto * Math.hypot(My, Mz)) throw new NoCuadra("el momento de la sección no va en la dirección del solicitado");
    if (MRd > exacto * (1 + NUMERICA) || MRd < exacto * (1 - POR_PUNTOS)) throw new NoCuadra(`el momento de la sección es ${exacto} y la comprobación toma ${MRd}`);
    d.paso("MRe", "M_{R}", "sqrt(MRy^2 + MRz^2)", "kN·m", { que: "En la dirección del momento solicitado", articulo: `${A}§6.1` });
    d.dato("MRd", "M_{Rd}", MRd, "kN·m", { que: "El de la comprobación", nota: "Lo toma de una tabla de estados de la sección y se queda un poco por debajo, del lado seguro" });
    return limita;
  }

  /** El cortante según un eje (rectangular). Deja `V<s>`, `VRdc<s>`, `VRds<s>`, `VRm<s>` y `VRd<s>`. */
  cortante(eje: "y" | "z"): void {
    const { d, geo, a, g } = this;
    const [ancho, canto, cara, V] = eje === "z" ? (["b", "h", a.caraB, this.dem!.esfuerzos[2]!] as const) : (["h", "b", a.caraH, this.dem!.esfuerzos[1]!] as const);
    const [bw, hh] = eje === "z" ? [geo.b, geo.h] : [geo.h, geo.b];
    const dp = a.recubrimiento + a.cercos.diametro + (a.esquinas ?? 0) / 2;
    const n = (x: string) => `${x}${eje}`;
    const nom = (x: string, sub = "") => `${x}_{${sub ? `${sub},` : ""}${eje}}`;
    const m = resistencias(geo.fck, a.fyk, g);
    const Asw = a.cercos.separacion > 0 ? (2 * getBarArea(a.cercos.diametro)) / a.cercos.separacion : 0;
    const As = 2 * getBarArea(a.esquinas ?? 0) + (cara?.n ?? 0) * getBarArea(cara?.diametro ?? 0);
    const c = calcRcShear({ b: bw, d: hh - dp, fck: geo.fck, fcd: m.fcd, fyd: m.fyd, As, Asw, hasStirrups: Asw > 0, sigmaCp: (-this.dem!.esfuerzos[0]! * 1000) / (geo.b * geo.h), ...(g ? { gammaC: g.c } : {}) });
    d.bloque(`Cortante según ${eje === "z" ? "el canto h" : "el ancho b"}`);
    this.solicitado(n("V"), nom("V", "Ed"), Math.abs(V));
    d.paso(n("d"), nom("d"), `${canto} - dp`, "mm", { que: "Canto útil" });
    d.paso(n("Al"), nom("A", "sl"), `2*${getBarArea(a.esquinas ?? 0)}${cara?.n ? ` + ${cara.n}*${getBarArea(cara.diametro)}` : ""}`, "mm²", { que: "Las barras de la cara que tracciona" });
    this.ramas(n, nom, ancho, c, `2*${getBarArea(a.cercos.diametro)}`, "dos ramas");
  }

  /** El cortante solicitado, con la mayoración de la NCSE-02 si toca. */
  private solicitado(id: string, nombre: string, V: number): void {
    const { d } = this;
    const k = mayoracion(this.t);
    if (k === 1) return void d.dato(id, nombre, V, "kN", { que: "Cortante solicitado" });
    d.dato(`${id}0`, "V", V, "kN", { que: "Cortante del cálculo" });
    d.paso(id, nombre, `${k}*${id}0`, "kN", { que: "El que hay que resistir con el sismo", articulo: "NCSE-02, art. 4.5.3.1" });
  }

  /** Lo que resiste el hormigón, lo que resisten los cercos y las bielas. */
  private ramas(n: (x: string) => string, nom: (x: string, sub?: string) => string, ancho: string, c: ReturnType<typeof calcRcShear>, cerco: string, que: string): void {
    const { d, a, g } = this;
    if (!d.tiene("scp")) {
      d.dato("Np", "N_{Ed}", -this.dem!.esfuerzos[0]!, "kN", { que: "Axil de la misma combinación, compresión positiva" });
      d.paso("scp", "σ_{cp}", "min(1000*Np/Ac, 0.2*fcd)", "N/mm²", { modulo: c.sigmaCpEff });
      d.dato("gc", "γ_{c}", g?.c ?? 1.5);
      d.dato("cot", "cot θ", COT_THETA_CORTANTE, "", { que: "Inclinación de las bielas", articulo: `${A}§6.2.3(2)` });
      d.paso("nu", "ν_{1}", "0.6*(1 - fck/250)", "", { que: "Reducción del hormigón fisurado", articulo: `${A}(6.6)`, modulo: c.nu1 });
      d.paso("al", "α_{cw}", c.sigmaCpEff > 0 ? "min(1 + scp/fcd, 1.25)" : "1", "", { que: "Lo que ayuda la compresión a las bielas", articulo: `${A}§6.2.3(3)`, modulo: c.alphaCw });
    }
    const D = n("d");
    d.paso(n("k"), nom("k"), `min(1 + sqrt(200/${D}), 2)`, "", { modulo: c.k });
    d.paso(n("ro"), nom("ρ", "l"), `min(${n("Al")}/(${ancho}*${D}), 0.02)`, "", { modulo: c.rhoL });
    d.paso(n("v"), nom("v", "c"), `max(0.18/gc*${n("k")}*(100*${n("ro")}*fck)^(1/3), 0.051/gc*${n("k")}^1.5*sqrt(fck))`, "N/mm²", { que: "Tensión que aguanta el hormigón, sin menos que la mínima", articulo: `${A}§6.2.2(1)` });
    d.paso(n("VRdc"), nom("V", "Rd,c"), `max((${n("v")} + 0.15*scp)*${ancho}*${D}/1000, 0)`, "kN", { que: "Lo que aguanta el hormigón solo", articulo: `${A}§6.2.2(1)`, modulo: c.VRdc });
    d.paso(n("z"), nom("z"), `0.9*${D}`, "mm", { que: "Brazo mecánico", articulo: `${A}§6.2.3(1)` });
    if (a.cercos.separacion > 0) {
      d.paso(n("Asw"), nom("A", "sw"), cerco, "mm²", { que: `Un cerco Ø${a.cercos.diametro}, ${que}` });
      d.paso(n("VRds"), nom("V", "Rd,s"), `${n("Asw")}/${a.cercos.separacion}*${n("z")}*fyd*cot/1000`, "kN", { que: `Lo que aguantan los cercos, cada ${a.cercos.separacion} mm`, articulo: `${A}(6.8)`, modulo: c.VRds });
    } else d.dato(n("VRds"), nom("V", "Rd,s"), 0, "kN", { que: "Sin cercos" });
    d.paso(n("VRm"), nom("V", "Rd,máx"), `al*nu*fcd*${ancho}*${n("z")}/(cot + 1/cot)/1000`, "kN", { que: "Lo que aguantan las bielas", articulo: `${A}(6.9)`, modulo: c.VRdmax });
    d.paso(n("VRd"), nom("V", "Rd"), `max(${n("VRdc")}, min(${n("VRds")}, ${n("VRm")}))`, "kN", { que: "La mayor: el hormigón solo o los cercos", articulo: `${A}§6.2.1` });
  }

  /** El cortante de una sección circular, con la peor orientación del anillo para lo que se mira. */
  cortanteCircular(para: "VRd" | "VRdmax" | "VRdc" | "VRds"): void {
    const { d, geo, a, g } = this;
    const D = geo.D!;
    const m = resistencias(geo.fck, a.fyk, g);
    const [, Vy, Vz] = this.dem!.esfuerzos as [number, number, number];
    const Asw = a.cercos.separacion > 0 ? ((Math.PI / 4) * 2 * getBarArea(a.cercos.diametro)) / a.cercos.separacion : 0;
    const de = (s: SeccionCortanteCircular) => {
      const c = calcRcShear({ b: s.bw, d: s.d, fck: geo.fck, fcd: m.fcd, fyd: m.fyd, As: s.As, Asw, hasStirrups: Asw > 0, sigmaCp: (-this.dem!.esfuerzos[0]! * 1000) / ((Math.PI * D * D) / 4), ...(g ? { gammaC: g.c } : {}) });
      return { ...c, VRd: Math.max(c.VRdc, Math.min(c.VRds, c.VRdmax)) };
    };
    const s = seccionesCortanteCircular(D, a).reduce((p, q) => (de(q)[para] < de(p)[para] ? q : p));
    d.bloque("Cortante", { nota: "El Código no da una regla para la sección circular: se aplican sus definiciones, con las barras en la peor posición respecto al cortante." });
    d.dato("Vy", "V_{y}", Vy, "kN", { que: "Del cálculo" });
    d.dato("Vz", "V_{z}", Vz, "kN", { que: "Del cálculo" });
    const k = mayoracion(this.t);
    d.paso("V", "V_{Ed}", `${k === 1 ? "" : `${k}*`}sqrt(Vy^2 + Vz^2)`, "kN", { que: k === 1 ? "Cortante solicitado" : "Cortante solicitado, un 25 % mayor con el sismo", ...(k === 1 ? {} : { articulo: "NCSE-02, art. 4.5.3.1" }) });
    d.dato("yg", "y_{s}", s.d - D / 2, "mm", { que: `Centro de las ${s.nTraccion} barras traccionadas, desde el eje` });
    d.paso("d", "d", "D/2 + yg", "mm", { que: "Canto útil", articulo: `${A}§6.2.2(1)`, modulo: s.d });
    d.paso("Al", "A_{sl}", `${s.nTraccion}*${getBarArea(a.anillo?.diametro ?? 0)}`, "mm²", { que: "Las barras traccionadas", modulo: s.As });
    d.paso("bw", "b_{w}", "min(2*sqrt(0.1*d*(D - 0.1*d)), 2*sqrt(d*(D - d)))", "mm", { que: "La menor anchura entre los dos cordones", articulo: `${A}§6.2.3(1)`, modulo: s.bw });
    this.ramas((x) => x, (x, sub = "") => (sub ? `${x}_{${sub}}` : x), "bw", de(s), `pi/4*2*${getBarArea(a.cercos.diametro)}`, "dos ramas inclinadas");
  }

  /** La pared eficaz y lo que resiste a torsión. Deja `T`, `TRc`, `TRm` y `TRs`. */
  torsion(): NonNullable<ReturnType<typeof torsionPilar>> {
    const { d, geo, a, g } = this;
    const t = torsionPilar(geo, a, g);
    if (!t) throw new NoCuadra("la pared eficaz no cabe en la sección");
    const [N, , , T] = this.dem!.esfuerzos as [number, number, number, number];
    const m = resistencias(geo.fck, a.fyk, g);
    d.bloque("Torsión", { nota: "La sección trabaja como un tubo de pared delgada (CE Anejo 19 §6.3.2)." });
    d.dato("T", "T_{Ed}", Math.abs(T), "kN·m", { que: "Torsor solicitado" });
    if (this.circular) {
      d.paso("te", "t_{ef}", "max(D/4, 2*dp)", "mm", { que: "Espesor de la pared", modulo: t.tef });
      d.paso("Ak", "A_{k}", "pi*(D - te)^2/4", "mm²", { que: "Área que encierra su línea media", modulo: t.Ak });
      d.paso("uk", "u_{k}", "pi*(D - te)", "mm", { que: "Su perímetro", modulo: t.uk });
    } else {
      d.paso("te", "t_{ef}", "max(b*h/(2*(b + h)), 2*dp)", "mm", { que: "Espesor de la pared", modulo: t.tef });
      d.paso("Ak", "A_{k}", "(b - te)*(h - te)", "mm²", { que: "Área que encierra su línea media", modulo: t.Ak });
      d.paso("uk", "u_{k}", "2*(b + h - 2*te)", "mm", { que: "Su perímetro", modulo: t.uk });
    }
    d.dato("fctd", "f_{ctd}", m.fctd, "N/mm²", { que: "Tracción del hormigón" });
    d.paso("TRc", "T_{Rd,c}", "2*Ak*te*fctd/1000000", "kN·m", { que: "Torsor que lo fisura", articulo: `${A}§6.3.2(5)`, modulo: t.TRdC });
    if (N > 0) d.paso("TRt", "T_{Rd,c}′", "TRc*sqrt(max(0, 1 + 1000*Np/Ac/fctd))", "kN·m", { que: "Con la tracción del axil" });
    if (!d.tiene("cot")) d.dato("cot", "cot θ", COT_THETA_CORTANTE);
    if (!d.tiene("nu")) d.paso("nu", "ν_{1}", "0.6*(1 - fck/250)");
    d.paso("TRm", "T_{Rd,máx}", "2*nu*fcd*Ak*te*cot/(1 + cot^2)/1000000", "kN·m", { que: "Lo que aguantan las bielas", articulo: `${A}(6.30)`, modulo: t.TRdMax });
    return t;
  }

  /** Σ del cortante en las dos direcciones frente a una de sus resistencias, como operación. */
  sumaCortantes(de: "VRdc" | "VRds" | "VRm" | "VRd"): string {
    if (this.circular) return this.d.tiene("V") && this.d.valor("V") > 1e-6 ? `V/${de}` : "0";
    const ejes = (["z", "y"] as const).filter((e) => this.d.tiene(`V${e}`));
    return ejes.length === 2 ? `sqrt((Vz/${de}z)^2 + (Vy/${de}y)^2)` : ejes.length ? `V${ejes[0]}/${de}${ejes[0]}` : "0";
  }
  /** El cortante de las direcciones que lo tienen. */
  cortantes(para: "VRd" | "VRdmax" | "VRdc" | "VRds"): void {
    if (this.circular) {
      if (Math.hypot(this.dem!.esfuerzos[1]!, this.dem!.esfuerzos[2]!) * mayoracion(this.t) > 1e-6) this.cortanteCircular(para);
      return;
    }
    for (const eje of ["z", "y"] as const) if (Math.abs(this.dem!.esfuerzos[eje === "z" ? 2 : 1]!) * mayoracion(this.t) > 1e-6) this.cortante(eje);
  }
}

/** Las filas cuyo desarrollo necesita la demanda (las demás son reglas del armado). */
const CON_DEMANDA = /^(lambda|nd-max|nm-|cond-|biaxial|flexion|as-min-mech|traccion|flexotraccion|cortante|biela|torsion)/;

function desarrollo(t: DemandasTramo, geo: GeometriaPilar, a: ArmadoPilar, dem: Demanda | undefined, f: FilaPilar): DesarrolloPilar | null {
  const T = new Tramo(t, geo, a, dem);
  const { d, circular } = T;
  const id = f.id;
  const cociente = (formula: string) => d.paso("u", "η", formula, "", uso);
  const regla = f.articulo;

  // ── Reglas de armado ──
  switch (id) {
    case "as-min":
      d.bloque("Armadura mínima", { nota: "El Código Estructural no fija una cuantía geométrica; se toma la del Eurocódigo." });
      T.medidas();
      T.armadura();
      d.paso("Am", "A_{s,mín}", "0.002*Ac", "mm²", { articulo: regla });
      return { d, u: cociente("Am/As") };
    case "as-max":
      d.bloque("Armadura máxima");
      T.medidas();
      T.armadura();
      d.paso("Am", "A_{s,máx}", "0.04*Ac", "mm²", { articulo: regla });
      return { d, u: cociente("As/Am") };
    case "long-bar-diam-min": {
      const o = circular ? T.barra : Math.min(a.esquinas ?? 0, a.caraB?.n ? a.caraB.diametro : Infinity, a.caraH?.n ? a.caraH.diametro : Infinity);
      d.bloque("Diámetro mínimo de las barras");
      d.dato("o", "Ø", o, "mm", { que: "La barra más fina" });
      d.dato("m", "Ø_{mín}", 12, "mm", { articulo: regla });
      return { d, u: cociente("m/o") };
    }
    case "nBars-min":
      d.bloque("Número de barras");
      if (circular) d.dato("n", "n", a.anillo?.n ?? 0);
      else d.paso("n", "n", `4 + 2*${a.caraB?.n ?? 0} + 2*${a.caraH?.n ?? 0}`, "", { que: T.textoBarras });
      d.dato("m", "n_{mín}", 4, "", { articulo: regla });
      return { d, u: cociente("m/n") };
    case "bar-spacing-circ":
      T.seccion(false);
      d.bloque("Separación libre entre las barras");
      d.paso("rs", "r_{s}", "D/2 - dp", "mm", { que: "Radio del círculo de las barras" });
      d.dato("sn", `sen(π / ${a.anillo?.n ?? 0})`, Math.sin(Math.PI / (a.anillo?.n ?? 1)));
      d.paso("s", "s", `2*rs*sn - ${T.barra}`, "mm", { que: "Entre dos barras seguidas" });
      d.paso("m", "s_{mín}", `max(${T.barra}, 20 + 5)`, "mm", { que: "Una barra, o el árido (20 mm) y 5 mm más", articulo: `${A}§8.2` });
      return { d, u: cociente("m/s") };
    case "bar-spacing-x":
    case "bar-spacing-y": {
      const [lado, cara, que] = id === "bar-spacing-x" ? (["b", a.caraB, "Cara b"] as const) : (["h", a.caraH, "Cara h"] as const);
      const n = cara?.n ?? 0;
      T.seccion(false);
      d.bloque("Separación libre entre las barras");
      d.paso("s", "s", `(${lado} - 2*(r + Dw) - 2*${a.esquinas ?? 0}${n ? ` - ${n}*${cara!.diametro}` : ""})/${n + 1}`, "mm", { que: `${que}, ${n ? `con ${n}Ø${cara!.diametro} entre las esquinas` : "sólo con las de las esquinas"}` });
      d.paso("m", "s_{mín}", `max(${cara?.diametro ?? 0}, ${a.esquinas ?? 0}, 20 + 5)`, "mm", { que: "Una barra, o el árido (20 mm) y 5 mm más", articulo: `${A}§8.2` });
      return { d, u: cociente("m/s") };
    }
    case "stirrup-diam": {
      const o = circular ? T.barra : Math.max(a.esquinas ?? 0, a.caraB?.diametro ?? 0, a.caraH?.diametro ?? 0);
      d.bloque("Diámetro de los cercos");
      d.dato("o", "Ø_{w}", a.cercos.diametro, "mm");
      d.dato("l", "Ø_{l}", o, "mm", { que: "La barra más gruesa" });
      d.paso("m", "Ø_{w,mín}", "max(l/4, 6)", "mm", { articulo: regla });
      return { d, u: cociente("m/o") };
    }
    case "stirrup-spacing":
    case "stirrup-densification": {
      const o = circular ? T.barra : Math.min(a.esquinas ?? 0, a.caraB?.n ? a.caraB.diametro : Infinity, a.caraH?.n ? a.caraH.diametro : Infinity);
      const densa = id === "stirrup-densification";
      d.bloque("Separación de los cercos", densa ? { nota: "En un largo igual al mayor lado del pilar, junto a los forjados y las vigas." } : {});
      T.medidas();
      d.dato("s", "s", a.cercos.separacion, "mm", { que: f.extremo === "centro" ? "En el centro del tramo" : `En la ${f.extremo} del tramo` });
      d.dato("l", "Ø_{l}", o, "mm", { que: "La barra más fina" });
      d.paso("m", "s_{máx}", circular ? "min(15*l, D, 300)" : "min(15*l, b, h, 300)", "mm", { articulo: `${A}§9.5.3(3)` });
      if (!densa) return { d, u: cociente("s/m") };
      d.paso("md", "s_{máx}′", "0.6*m", "mm", { que: "Junto a los forjados", articulo: regla });
      return { d, u: cociente("s/md") };
    }
    case "cercos-interiores": {
      const x = interioresPilar(circular ? { D: geo.D! } : { b: geo.b, h: geo.h }, a, a.recubrimiento);
      if (!x) return null;
      const k = x.caras.caraB.distancia >= x.caras.caraH.distancia ? "caraB" : "caraH";
      const c = x.caras[k];
      T.seccion(false);
      d.bloque("Barras sujetas por los cercos", { nota: c.escrita ? "Los cercos interiores son los escritos en el armado." : "Los cercos interiores los pone el programa, los menos que cumplen." });
      d.paso("p", "p", `(${k === "caraB" ? "b" : "h"} - 2*dp)/${c.n + 1}`, "mm", { que: `Entre ejes de barras en la cara ${k === "caraB" ? "b" : "h"}, con ${c.n} intermedias` });
      d.dato("l", "s", c.distancia, "mm", { que: `De la barra que queda más lejos a la sujeta más cercana (${c.sujetas.length} intermedias sujetas)` });
      d.dato("m", "s_{máx}", ALCANCE_SUJETA, "mm", { articulo: regla });
      const u = cociente("l/m");
      return { d, u: f.informativa ? null : u };
    }
  }
  if (id.startsWith("sismo-")) return reglaSismo(T, f);
  if (!CON_DEMANDA.test(id) || !dem) return null;

  // ── Con la demanda ──
  const ent = entradaPilar(t, dem);
  if (ent.tipo === "pendiente") return null;

  if (/^(cortante|biela)/.test(id)) {
    T.seccion();
    T.materiales();
    if (circular) {
      T.cortanteCircular(id === "biela" ? "VRdmax" : "VRd");
      d.bloque("Comparación");
      return { d, u: cociente(id === "biela" ? "V/VRm" : "V/VRd"), ...(id === "cortante" ? { limita: limitaCortante(d, "") } : {}) };
    }
    if (id === "cortante-esviado") {
      T.cortante("z");
      T.cortante("y");
      d.bloque("Las dos direcciones a la vez", { nota: "El Código no da una regla para el cortante en dos direcciones: se combinan los dos aprovechamientos como una elipse." });
      return { d, u: cociente(T.sumaCortantes("VRd")) };
    }
    const eje = id.endsWith("z") ? "z" : "y";
    T.cortante(eje);
    d.bloque("Comparación");
    return id.startsWith("biela") ? { d, u: cociente(`V${eje}/VRm${eje}`) } : { d, u: cociente(`V${eje}/VRd${eje}`), limita: limitaCortante(d, eje) };
  }

  if (id === "traccion" || id === "flexotraccion") {
    if (ent.tipo !== "traccion") return null;
    T.seccion();
    T.materiales();
    const env = envolventes({ ...geo, L: t.longitudLibre, beta: 1 }, a, T.g);
    if ("error" in env) return null;
    return traccion(T, env, ent.N, ent.My, ent.Mz, id);
  }

  if (id.startsWith("torsion")) return torsion(T, ent, id);

  const e: EntradaPilar = ent.tipo === "flexocompresion" ? ent.entrada : { ...geo, L: t.longitudLibre, beta: 1, Nd: ND_MINIMO, MEdy: 0, MEdz: 0 };
  const r = moduloPilar(e, a, T.g);
  if (!r.valid || !r.detalle) return null;
  switch (id) {
    case "nd-max":
      T.seccion();
      T.materiales();
      T.aplastamiento();
      d.bloque("Comparación");
      T.axil(e);
      return { d, u: cociente("N/NRd") };
    case "lambda":
    case "lambda-y":
    case "lambda-z": {
      const eje = id === "lambda" ? "" : id.slice(-1);
      T.seccion();
      T.materiales(false);
      d.bloque("Esbeltez");
      T.axil(e);
      d.dato("L", "L", e.L, "m", { que: "Longitud entre las caras de los forjados, con β = 1" });
      const x = eje === "z" ? r.detalle.z : r.detalle.y;
      T.esbeltez(x, r, eje === "z" ? "b" : "h", eje);
      d.dato("m", "λ_{máx}", 100, "", { que: "Por encima, el método no se da por bueno" });
      return { d, u: cociente(`la${eje}/m`), limita: x.e2 > 0 ? "la esbeltez: hace falta contar el segundo orden del pilar" : "nada: no hace falta el segundo orden del pilar" };
    }
    case "as-min-mech": {
      const simple = e.MEdy === 0 && e.MEdz === 0;
      T.materiales();
      d.bloque("Armadura mínima según el axil");
      T.axil(e);
      if (simple || circular) {
        d.paso("As", "A_{s}", T.areas, "mm²", { que: T.textoBarras });
        d.paso("Am", "A_{s,mín}", simple ? "0.1*1000*N/fyd" : "0.1*1000*N/min(fyd, 400)", "mm²", { que: simple ? "En compresión simple" : "Lo de dos caras opuestas: un anillo no tiene caras", articulo: simple ? `${A}(9.12)` : `${A}§9.5.2(2)` });
      } else {
        const [B, H] = [a.caraB, a.caraH].map((c) => 2 * getBarArea(a.esquinas ?? 0) + (c?.n ?? 0) * getBarArea(c?.diametro ?? 0)) as [number, number];
        const c = B <= H ? a.caraB : a.caraH;
        d.paso("As", "A_{s}′", `2*${getBarArea(a.esquinas ?? 0)}${c?.n ? ` + ${c.n}*${getBarArea(c.diametro)}` : ""}`, "mm²", { que: `Las barras de la cara con menos acero, la ${B <= H ? "b" : "h"}` });
        d.paso("Am", "A_{s,mín}′", "0.05*1000*N/min(fyd, 400)", "mm²", { que: "En cada cara", articulo: `${A}§9.5.2(2)` });
      }
      return { d, u: cociente("Am/As") };
    }
    case "cond-5.38a":
      T.seccion();
      T.materiales(false);
      d.bloque("Esbelteces parecidas en las dos direcciones", { nota: "Es un dato: la flexión esviada se comprueba siempre." });
      T.axil(e);
      d.dato("L", "L", e.L, "m", { que: "Longitud entre las caras de los forjados" });
      T.esbeltez(r.detalle.y, r, "h", "y");
      T.esbeltez(r.detalle.z, r, "b", "z");
      d.paso("u", "λ_{máx} / λ_{mín}", "max(lay/laz, laz/lay)", "", { articulo: `${A}(5.38a)` });
      return { d, u: null };
    case "cond-5.38b":
      T.seccion();
      T.materiales();
      T.solicitacion(e, r);
      d.bloque("Excentricidades relativas", { nota: "Es un dato: la flexión esviada se comprueba siempre." });
      d.paso("ry", "e_{y} / h", "ety/h");
      d.paso("rz", "e_{z} / b", "etz/b");
      d.paso("u", "Cociente", "max(ry/rz, rz/ry)", "", { articulo: `${A}(5.38b)` });
      return { d, u: null };
  }

  // Flexocompresión
  T.seccion();
  T.materiales();
  if (!Number.isFinite(f.aprovechamiento) || !r.detalle.agotY) {
    T.aplastamiento();
    d.bloque("Comparación");
    T.axil(e);
    cociente("N/NRd");
    return { d, u: Infinity, limita: "el aplastamiento: el axil pasa del máximo de la sección y no queda momento que comprobar" };
  }
  const barras = circular ? [] : seccionPilarEsviada(geo, a, T.g).barras;
  if (id === "nm-y" || id === "nm-z") {
    const eje = id === "nm-y" ? "y" : "z";
    T.solicitacion(e, r, [eje]);
    const limita = T.plano(eje === "y" ? r.detalle.agotY : r.detalle.agotZ!, e.Nd, eje === "y" ? r.MRdy : r.MRdz, eje, barras);
    d.bloque("Comparación");
    return { d, u: cociente(`Mt${eje}/MRd`), limita };
  }
  if (id === "flexion-check" || id === "nm-res") {
    T.solicitacion(e, r);
    const n = a.anillo!.n;
    const rs = geo.D! / 2 - a.recubrimiento - a.cercos.diametro - a.anillo!.diametro / 2;
    const anillo = Array.from({ length: n }, (_, i) => {
      const th = r.theta_star! + (2 * Math.PI * i) / n;
      return { v: rs * Math.cos(th), w: rs * Math.sin(th), area: getBarArea(a.anillo!.diametro) };
    });
    const limita = T.plano(r.detalle.agotY, e.Nd, r.MRd!, "res", anillo);
    d.bloque("Comparación");
    return { d, u: cociente("Mt/MRd"), limita };
  }
  if (id === "biaxial-check") {
    T.solicitacion(e, r);
    const MRd = momentoEsviado(superficiePilar(geo, a, T.g), e.Nd, r.MEd_tot_y, r.MEd_tot_z);
    if (MRd === null) return null;
    const limita = T.esviada(e.Nd, r.MEd_tot_y, r.MEd_tot_z, MRd);
    d.bloque("Comparación");
    d.paso("MEd", "M_{Ed}", "sqrt(Mty^2 + Mtz^2)", "kN·m", { que: "El de las dos direcciones" });
    return { d, u: cociente("MEd/MRd"), limita };
  }
  return null;
}

function limitaCortante(d: Desarrollo, eje: string): string {
  const [c, s, m] = ["VRdc", "VRds", "VRm"].map((x) => d.valor(`${x}${eje}`)) as [number, number, number];
  return c >= Math.min(s, m) ? "el hormigón solo, que aguanta más que los cercos" : s <= m ? "los cercos" : "las bielas del hormigón";
}

/** Tracción y flexotracción, con el axil `N` (tracción positiva); los momentos, los del cálculo. */
function traccion(T: Tramo, env: Exclude<ReturnType<typeof envolventes>, { error: string }>, N: number, My: number, Mz: number, id: string): DesarrolloPilar {
  const { d } = T;
  const cociente = (formula: string) => d.paso("u", "η", formula, "", uso);
  if (id === "traccion") {
    d.bloque("Tracción", { nota: "La aguantan sólo las barras." });
    d.dato("Nt", "N_{Ed}", N, "kN", { que: "Tracción solicitada" });
    d.paso("NtR", "N_{t,Rd}", "As*fyd/1000", "kN", { articulo: `${A}§6.1`, modulo: -env.y[0]!.N });
    return { d, u: cociente("Nt/NtR") };
  }
  d.bloque("Solicitación", { nota: "Con tracción no hay pandeo: los momentos son los del cálculo, sin más excentricidades." });
  d.dato("Nt", "N_{Ed}", N, "kN", { que: N >= 0 ? "Tracción solicitada" : "Axil: la compresión no llega a 1 kN" });
  d.dato("My", "M_{y}", Math.abs(My), "kN·m", { que: "Del cálculo" });
  d.dato("Mz", "M_{z}", Math.abs(Mz), "kN·m", { que: "Del cálculo" });
  const M = Math.hypot(My, Mz);
  if (!(M > 0)) {
    d.bloque("Comparación", { nota: "No hay momento que comprobar." });
    return { d, u: d.dato("u", "η", 0, "", uso) };
  }
  const MRd = env.esviada ? momentoEsviado(env.esviada, -N, My, Mz) : capacidad(env.y, -N);
  if (MRd === null || !(MRd > 1e-9)) {
    d.bloque("Comparación");
    d.paso("NtR", "N_{t,Rd}", "As*fyd/1000", "kN", { que: "Lo que aguantan las barras a tracción" });
    return { d, u: Infinity, limita: "la tracción: pasa de lo que aguantan las barras" };
  }
  let limita: string | undefined;
  if (env.esviada) limita = T.esviada(-N, Math.abs(My), Math.abs(Mz), MRd);
  else {
    d.bloque("Agotamiento de la sección");
    d.dato("MRd", "M_{Rd}", MRd, "kN·m", { que: "Momento resistente con ese axil", articulo: `${A}§6.1`, nota: "Del diagrama de agotamiento de la sección, entre dos de sus puntos" });
  }
  d.bloque("Comparación");
  d.paso("MEd", "M_{Ed}", "sqrt(My^2 + Mz^2)", "kN·m", { que: "El de las dos direcciones" });
  return { d, u: cociente("MEd/MRd"), ...(limita ? { limita } : {}) };
}

function torsion(T: Tramo, ent: Exclude<ReturnType<typeof entradaPilar>, { tipo: "pendiente" }>, id: string): DesarrolloPilar | null {
  const { d, geo, a, t } = T;
  const cociente = (formula: string) => d.paso("u", "η", formula, "", uso);
  T.seccion();
  T.materiales();
  if (id === "torsion-barras") {
    d.bloque("Separación de las barras en el perímetro");
    if (T.circular) d.paso("s", "s", `pi*(D - 2*dp)/${a.anillo?.n ?? 1}`, "mm");
    else d.paso("s", "s", `max((b - 2*dp)/${(a.caraB?.n ?? 0) + 1}, (h - 2*dp)/${(a.caraH?.n ?? 0) + 1})`, "mm");
    d.dato("m", "s_{máx}", SEPARACION_BARRAS_TORSION, "mm", { articulo: `${A}§9.2.3(4)` });
    return { d, u: cociente("s/m") };
  }
  if (id === "torsion-separacion") {
    d.bloque("Separación de los cercos de torsión");
    d.dato("s", "s", a.cercos.separacion, "mm");
    d.paso("m", "s_{máx}", T.circular ? "min(pi*D/8, D)" : "min(2*(b + h)/8, b, h)", "mm", { que: "Un octavo del perímetro o el menor lado", articulo: `${A}§9.2.3(3)` });
    return { d, u: cociente("s/m") };
  }
  const TEd = Math.abs(T.dem!.esfuerzos[3]!);
  if (id !== "torsion-longitudinal") T.cortantes(id === "torsion-biela" ? "VRdmax" : id === "torsion-hormigon" ? "VRdc" : TEd <= TORSOR_PEQUENO * (torsionPilar(geo, a, T.g)?.TRdC ?? 0) ? "VRd" : "VRds");
  if (!d.tiene("Np") && T.dem!.esfuerzos[0]! > 0) d.dato("Np", "N_{Ed}", -T.dem!.esfuerzos[0]!, "kN", { que: "Axil, compresión positiva" });
  const x = T.torsion();
  if (id === "torsion-hormigon") {
    d.bloque("¿Basta el hormigón?", { nota: "Si no pasa de 1, no hace falta más armadura que la mínima." });
    const c = d.paso("c", "T_{Ed} / T_{Rd,c} + V_{Ed} / V_{Rd,c}", `T/${d.tiene("TRt") ? "TRt" : "TRc"} + ${T.sumaCortantes("VRdc")}`, "", { articulo: `${A}(6.31)` });
    if (T.dem && Math.abs(c - (combinado(T) ?? c)) > 1e-6 * Math.max(1, c)) throw new NoCuadra("la condición de la torsión no sale");
    return { d, u: null };
  }
  if (id === "torsion-biela") {
    d.bloque("Las bielas, con el cortante y el torsor");
    return { d, u: d.paso("u", "η", `T/TRm + ${T.sumaCortantes("VRm")}`, "", { ...uso, articulo: `${A}(6.29)` }) };
  }
  if (id === "torsion-cercos") {
    const pequeno = TEd <= TORSOR_PEQUENO * x.TRdC;
    d.bloque("Los cercos, con el cortante y el torsor", { nota: pequeno ? "Con un torsor tan pequeño (hasta la décima parte del que fisura), el hormigón sigue contando en el cortante." : "Con torsión armada, el hormigón no descuenta cortante: los cercos llevan los dos." });
    d.paso("TRs", "T_{Rd,s}", `2*Ak*${getBarArea(a.cercos.diametro)}/${a.cercos.separacion}*fyd*cot/1000000`, "kN·m", { que: `Lo que aguanta el cerco Ø${a.cercos.diametro} cada ${a.cercos.separacion} mm`, articulo: `${A}§6.3.2(2)` });
    return { d, u: cociente(`T/TRs + ${T.sumaCortantes(pequeno ? "VRd" : "VRds")}`) };
  }
  if (id !== "torsion-longitudinal") return null;
  // La tracción del torsor baja el axil de la sección; los momentos, los totales de la demanda
  const F = traccionTorsion(x, TEd) / 1000;
  const N = T.dem!.esfuerzos[0]!;
  const N2 = N + F;
  let [My, Mz] = [Math.abs(T.dem!.esfuerzos[4]!), Math.abs(T.dem!.esfuerzos[5]!)];
  const r0 = ent.tipo === "flexocompresion" ? moduloPilar(ent.entrada, a, T.g) : null;
  if (r0) {
    if (!r0.valid || !r0.detalle) return null;
    T.solicitacion(ent.tipo === "flexocompresion" ? ent.entrada : (null as never), r0);
    [My, Mz] = T.circular ? [r0.M_res!, 0] : [r0.MEd_tot_y, r0.MEd_tot_z];
  }
  d.bloque("La armadura longitudinal del torsor", { nota: "El torsor tracciona las barras de todo el perímetro. Es lo mismo que quitarle esa fuerza al axil." });
  d.paso("F", "F_{T}", "T*uk*cot/(2*Ak)*1000", "kN", { que: "Tracción de las barras", articulo: `${A}(6.28)`, modulo: F });
  d.dato("N0", "N_{Ed}", -N, "kN", { que: "Axil de la combinación, compresión positiva" });
  d.paso("N2", "N′", "N0 - F", "kN", { que: "El que queda" });
  const env = envolventes({ ...geo, L: t.longitudLibre, beta: 1 }, a, T.g);
  if ("error" in env) return null;
  if (-N2 < ND_MINIMO) {
    // Con tracción mandan la tracción o la flexotracción
    const NtR = -env.y[0]!.N;
    const M = Math.hypot(My, Mz);
    const MRd = M > 0 ? (env.esviada ? momentoEsviado(env.esviada, -N2, My, Mz) : capacidad(env.y, -N2)) : null;
    const uM = M > 0 ? (MRd !== null && MRd > 1e-9 ? M / MRd : Infinity) : 0;
    if (N2 > 0 && N2 / NtR >= uM) {
      d.paso("NtR", "N_{t,Rd}", "As*fyd/1000", "kN", { que: "Lo que aguantan las barras a tracción" });
      return { d, u: d.paso("u", "η", "-N2/NtR", "", uso) };
    }
    if (!Number.isFinite(uM)) return { d, u: Infinity };
    if (!(M > 0)) return { d, u: d.dato("u", "η", 0, "", uso) };
    d.dato("MEd", "M_{Ed}", M, "kN·m", { que: r0 ? "El total, con sus excentricidades" : "El del cálculo" });
    if (env.esviada) T.esviada(-N2, My, Mz, MRd!);
    else d.dato("MRd", "M_{Rd}", MRd!, "kN·m", { que: "Momento resistente con ese axil" });
    d.bloque("Comparación");
    return { d, u: cociente("MEd/MRd") };
  }
  const r = moduloPilar({ ...geo, Nd: -N2, MEdy: My, MEdz: Mz, L: 1e-6, beta: 1 }, a, T.g);
  if (!r.valid || !r.detalle?.agotY) return null;
  const minima = (de: number, a_: number, lado: string, id2: string, nombre: string) => d.paso(id2, nombre, `max(${de}, N2*max(${lado}/30, 20)/1000)`, "kN·m", { que: "El momento de antes, no menos que el de la excentricidad mínima", modulo: a_, tolerancia: 1e-5 });
  if (T.circular) {
    minima(My, r.M_res!, "D", "MEd", "M_{Ed}");
    d.dato("MRd", "M_{Rd}", r.MRd!, "kN·m", { que: "Momento resistente con ese axil", articulo: `${A}§6.1` });
    return { d, u: cociente("MEd/MRd") };
  }
  minima(My, r.MEd_tot_y, "h", "Ty", "M_{Ed,y}′");
  minima(Mz, r.MEd_tot_z, "b", "Tz", "M_{Ed,z}′");
  const MRd = momentoEsviado(superficiePilar(geo, a, T.g), -N2, r.MEd_tot_y, r.MEd_tot_z);
  if (MRd === null) return null;
  const limita = T.esviada(-N2, r.MEd_tot_y, r.MEd_tot_z, MRd);
  d.bloque("Comparación");
  d.paso("MEd", "M_{Ed}", "sqrt(Ty^2 + Tz^2)", "kN·m", { que: "El de las dos direcciones" });
  return { d, u: cociente("MEd/MRd"), limita };
}

/** T/TRd,c + ΣV/VRd,c con las funciones de la comprobación (la fila sólo la da escrita). */
function combinado(T: Tramo): number | null {
  const { d } = T;
  const TR = d.valor(d.tiene("TRt") ? "TRt" : "TRc");
  if (!(TR > 0)) return null;
  const us = T.circular ? (d.tiene("V") ? [d.valor("V") / d.valor("VRdc")] : []) : (["z", "y"] as const).flatMap((e) => (d.tiene(`V${e}`) ? [d.valor(`V${e}`) / d.valor(`VRdc${e}`)] : []));
  return d.valor("T") / TR + combinaCortantes(us);
}

/** Las reglas de armado de la NCSE-02 (art. 4.5.3.1). */
function reglaSismo(T: Tramo, f: FilaPilar): DesarrolloPilar | null {
  const { d, geo, a, t } = T;
  const r = t.sismo;
  if (!r) return null;
  const articulo = f.articulo;
  const lado = T.circular ? geo.D! : Math.min(geo.b, geo.h);
  const diametros = a.anillo ? [a.anillo.diametro] : [a.esquinas ?? 0, ...(a.caraB?.n ? [a.caraB.diametro] : []), ...(a.caraH?.n ? [a.caraH.diametro] : [])];
  const fina = Math.min(...diametros);
  const e = exigenciasPilar(r, lado, fina);
  const alta = e.cuantia !== null;
  const cociente = (formula: string) => d.paso("u", "η", formula, "", uso);
  d.bloque("Regla de armado con sismo", { nota: `La pide la aceleración de cálculo, no un esfuerzo. Con a_{c} de ${alta ? "0,16 g o más" : "0,12 a 0,16 g"}.` });
  d.dato("ac", "a_{c} / g", r.ac, "", { que: "Aceleración de cálculo" });
  switch (f.id) {
    case "sismo-lado":
      d.dato("c", "c", lado, "mm", { que: T.circular ? "Diámetro" : "El menor lado" });
      d.dato("m", "c_{mín}", e.lado, "mm", { articulo });
      return { d, u: cociente("m/c") };
    case "sismo-barras":
      d.dato("n", "n", T.circular ? (a.anillo?.n ?? 0) : 2 + Math.min(a.caraB?.n ?? 0, a.caraH?.n ?? 0), "", { que: T.circular ? "Barras" : "Barras en la cara con menos" });
      d.dato("m", "n_{mín}", T.circular ? 6 : 3, "", { articulo });
      return { d, u: cociente("m/n") };
    case "sismo-intervalo":
      d.dato("s", "s", intervaloBarras(T.circular ? { D: geo.D! } : { b: geo.b, h: geo.h }, a, a.recubrimiento), "mm", { que: "El mayor intervalo entre ejes de barras seguidas" });
      d.dato("m", "s_{máx}", e.intervalo, "mm", { articulo });
      return { d, u: cociente("s/m") };
    case "sismo-cuantia-min":
    case "sismo-cuantia-max": {
      if (!e.cuantia) return null;
      T.medidas();
      d.paso("Ac", "A_{c}", T.circular ? "pi*D^2/4" : "b*h", "mm²");
      // Con el área nominal, π·Ø²/4 (la de la regla)
      const nominal = T.circular ? `${a.anillo?.n ?? 0}*pi*${a.anillo?.diametro ?? 0}^2/4` : [`4*pi*${a.esquinas ?? 0}^2/4`, ...[a.caraB, a.caraH].flatMap((c) => (c?.n ? [`${2 * c.n}*pi*${c.diametro}^2/4`] : []))].join(" + ");
      d.paso("As", "A_{s}", nominal, "mm²", { que: T.textoBarras, modulo: areaDe(a) });
      const min = f.id === "sismo-cuantia-min";
      d.paso("m", min ? "A_{s,mín}" : "A_{s,máx}", `${e.cuantia[min ? 0 : 1]}*Ac`, "mm²", { articulo });
      return { d, u: cociente(min ? "m/As" : "As/m") };
    }
    case "sismo-cercos-diametro":
      d.dato("o", "Ø_{w}", a.cercos.diametro, "mm", { que: "Cercos junto al nudo" });
      d.dato("m", "Ø_{w,mín}", e.cercos.diametro, "mm", { articulo });
      return { d, u: cociente("m/o") };
    case "sismo-cercos-separacion":
      d.dato("s", "s", a.cercos.separacion, "mm", { que: "Cercos junto al nudo" });
      d.dato("c", "c", lado, "mm", { que: T.circular ? "Diámetro" : "El menor lado" });
      d.dato("o", "Ø_{l}", fina, "mm", { que: "La barra más fina" });
      d.paso("m", "s_{máx}", `min(c/${alta ? 4 : 3}, ${alta ? (fina < 16 ? 70 : 100) : fina < 16 ? 100 : 150})`, "mm", { articulo, modulo: e.cercos.separacion });
      return { d, u: cociente("s/m") };
  }
  return null;
}

/** Los aprovechamientos son el mismo (los dos sin cociente también). */
const mismo = (a: number, b: number) => a === b || Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));

/**
 * El desarrollo de una fila de un tramo (o de un trozo suyo) y la demanda de la que sale; null si no lo tiene.
 * `total`, el armado del tramo entero.
 */
export function desarrolloPilar(t: DemandasTramo, total: ArmadoPilar, f: FilaPilar): (DesarrolloPilar & { demanda?: Demanda }) | null {
  const geo = geometriaPilar(t);
  if ("motivo" in geo) return null;
  const demandas = f.s !== undefined ? (t.interior ?? []).filter((x) => x.comb === f.comb && x.s === f.s) : (t[f.extremo]?.demandas ?? []).filter((x) => x.comb === f.comb);
  // En una estación interior, los cercos de su zona o los de la vecina, los que peor resulten
  const zonas = f.s !== undefined ? zonasCerca(zonasDe(t, geo, total), f.s) : [f.extremo];
  const cercos: Cercos[] = zonas.map((z) => cercosEnPilar(total, z));
  let fallo: unknown;
  let hay = false;
  for (const dem of demandas.length ? demandas : [undefined])
    for (const c of cercos) {
      try {
        const r = desarrollo(t, geo, { ...total, cercos: c }, dem, f);
        if (!r) continue;
        hay = true;
        if (r.u === null || mismo(r.u, f.aprovechamiento)) return { ...r, ...(dem ? { demanda: dem } : {}) };
        fallo ??= new NoCuadra(`el desarrollo da ${cifra(r.u)} y la comprobación, ${cifra(f.aprovechamiento)}`);
      } catch (e) {
        if (!(e instanceof NoCuadra)) throw e;
        hay = true;
        fallo ??= e;
      }
    }
  if (hay) throw fallo;
  return null;
}
