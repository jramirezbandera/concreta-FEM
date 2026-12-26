/**
 * JU5 (`docs/fem3d/justificacion.md` §10): el desarrollo de las comprobaciones de los encepados de micropilotes: el de un
 * pilar (el micropilote, con la Guía de Fomento, y el hormigón, por bielas y tirantes, del módulo de encepados) y el
 * corrido de un muro (los micropilotes, el encepado a través y a lo largo). Las vigas entre encepados son de cimentación.
 */
import { getConcrete, getFyd } from "../concreta/data/materials.ts";
import { getBarArea } from "../concreta/data/rebar.ts";
import type { MicropilesResult } from "../concreta/lib/calculations/micropiles.ts";
import { FH_BROMS } from "../concreta/lib/calculations/micropilesBroms.ts";
import type { PileCapResult } from "../concreta/lib/calculations/pileCap.ts";
import type { DatosArmado } from "../armado.ts";
import type { EncepadoCompleto } from "../armadoEncepados.ts";
import type { EncepadoCorridoCompleto } from "../armadoEncepadoCorrido.ts";
import { pesoAlivia, pesoCarga, type DatosEncepado, type FilaEncepado, type OrigenMicropilote } from "../comprobar/encepados.ts";
import type { OrigenCorrido } from "../comprobar/encepadoCorrido.ts";
import type { VistaEncepado } from "../encepadosCorridos.ts";
import { FR, MU_TRACCION, type OrigenCapacidad } from "../micropilotes.ts";
import { origenDe } from "../origenFila.ts";
import { Desarrollo, NoCuadra } from "./desarrollo.ts";
import { bloqueAgotamiento } from "./seccionAgotada.ts";
import { desarrolloVigaCimentacion } from "./vigasCimentacion.ts";
import { alfaPatilla } from "../patilla.ts";

const A = "CE Anejo 19 ";
const GUIA = "Guía de Fomento 2005, micropilotes";
const EHE = "EHE-08 58.4.1.2";
const uso = { que: "Aprovechamiento" };

export interface DesarrolloEncepado {
  d: Desarrollo;
  u: number | null;
  limita?: string;
  de?: { comb: string; n: number; porBase: Float64Array; columnas: { j: number; nombre: string; unidad: string }[]; donde: string };
}

/** Lo que resiste el micropilote a compresión o a tracción. Deja `Rd`. */
function resiste(d: Desarrollo, cap: { compresion: number; traccion: number | null }, que: "compresion" | "traccion"): string {
  const o = origenDe<OrigenCapacidad>(cap);
  const Rd = cap[que]!;
  if (!o) {
    d.bloque("Lo que resiste un micropilote");
    d.dato("Rd", "R_{d}", Rd, "kN", { que: `El tope a ${que === "compresion" ? "compresión" : "tracción"} de los datos de la obra` });
    return "el tope dado";
  }
  const fuste = () => {
    d.bloque("El terreno, por el fuste", { nota: `Lo que roza el micropilote con cada capa que atraviesa. La punta no cuenta${o.camisa > 0 ? `, ni los ${String(o.camisa).replace(".", ",")} m con camisa perdida` : ""}.` });
    d.dato("D", "D", o.perforacion, "mm", { que: "Perforación" });
    let z = 0;
    const sumandos: string[] = [];
    o.capas.forEach((c, i) => {
      const l = Math.min(z + c.espesor, o.cabeza + o.longitud) - Math.max(z, o.cabeza + o.camisa, 0);
      z += c.espesor;
      if (!(l > 0)) return;
      d.dato(`l${i}`, `ℓ_{${i + 1}}`, l, "m", { que: `Dentro de la capa ${i + 1}${c.nombre ? `, ${c.nombre}` : ""}` });
      d.dato(`q${i}`, `r_{f,${i + 1}}`, c.rflim, "N/mm²", { que: "Lo que roza como mucho, del estudio geotécnico" });
      sumandos.push(`l${i}*q${i}`);
    });
    d.paso("Rf", "R_{fc,d}", sumandos.length ? `pi*D*(${sumandos.join(" + ")})/${FR}` : "0", "kN", { que: "Con F_{r} = 1,65", articulo: `${GUIA}, 3.6.1` });
  };
  const tubo = (r: MicropilesResult, traccion = false) => {
    const x = r.detalle!;
    d.dato("di", "d_{i}", o.tubo.de - 2 * o.tubo.e, "mm", { que: "Diámetro interior del tubo" });
    d.dato("de", "d_{e}", x.deNet, "mm", { que: `El exterior, de ${o.tubo.de} mm, sin lo que se lleva la corrosión` });
    d.paso("As", "A_{s}", "pi/4*(de^2 - di^2)", "mm²", { que: "Acero que queda" });
    d.dato("Fu", traccion ? "F_{u,t}" : "F_{u,c}", traccion ? x.FuT : x.Fu, "", { que: "Por la unión de los tramos del tubo", articulo: traccion ? "Tabla 3.7" : "Tabla 3.4" });
  };
  if (que === "compresion") {
    fuste();
    const r = o.compresion;
    const x = r.detalle!;
    d.bloque("El micropilote, como pieza", { nota: "La lechada y el tubo a la vez." });
    d.dato("Ac", "A_{c}", x.Ac, "mm²", { que: "Lechada" });
    d.dato("fcd", "f_{cd}", x.fcd, "N/mm²");
    tubo(r);
    d.dato("fyd", "f_{yd}", x.fyd, "N/mm²", { que: "Acero del tubo, sin pasar de 400" });
    d.dato("Fe", "F_{e}", x.Fe, "", { que: "Por cómo se perfora", articulo: "Tabla 3.5" });
    d.dato("Rp", "R", r.R, "", { que: "Por el pandeo en las capas blandas; 1 si no pandea", articulo: "Tabla 3.6" });
    d.paso("Nc", "N_{c,Rd}", "(0.85*Ac*fcd + As*fyd*Fu)/1000*Rp/(1.2*Fe)", "kN", { articulo: `${GUIA}, 3.6.1`, modulo: r.Nc_rd });
    d.paso("Rd", "R_{d}", "min(Rf, Nc)", "kN", { que: "El menor de los dos", modulo: Rd });
    return d.valor("Rf") <= d.valor("Nc") ? "el terreno" : "el micropilote";
  }
  if (!o.traccion) {
    d.bloque("A tracción", { nota: "Este micropilote no puede trabajar a tracción." });
    d.dato("Rd", "R_{d}", Rd, "kN");
    return "el micropilote no vale a tracción";
  }
  fuste();
  d.bloque("El arranque", { nota: "Al tirar roza menos si en otras combinaciones comprime; se suma el peso del micropilote." });
  d.paso("Ra", "0,6·R_{fc,d}", `${MU_TRACCION}*Rf`, "kN");
  d.dato("Wm", "W/1,2", o.arranque! - MU_TRACCION * d.valor("Rf"), "kN", { que: "El peso del micropilote, sin lo que flota bajo el agua" });
  d.paso("Rt", "N_{t,arr}", "Ra + Wm", "kN", { articulo: `${GUIA}, 3.5.2`, modulo: o.arranque! });
  d.bloque("El tubo");
  tubo(o.traccion, true);
  d.dato("fyd", "f_{yd}", o.traccion.detalle!.fydRaw, "N/mm²", { que: "Acero del tubo" });
  d.paso("Nt", "N_{t,Rd}", "As*fyd*Fu/1.1/1000", "kN", { articulo: `${GUIA}, 3.6.2`, modulo: o.traccion.Tc_rd });
  d.paso("Rd", "R_{d}", "min(Rt, Nt)", "kN", { que: "El menor de los dos", modulo: Rd });
  return d.valor("Rt") <= d.valor("Nt") ? "el arranque" : "el tubo";
}

/** Una fila de los micropilotes. `reaccion` escribe de dónde sale la reacción y deja `N`. */
function micropilote(d: Desarrollo, o: OrigenMicropilote, V: string, reaccion: (que: "compresion" | "traccion") => void): { u: number | null; limita?: string } {
  if (o.que === "compresion" || o.que === "traccion") {
    reaccion(o.que);
    if (Math.abs(d.valor("N") - (o.que === "compresion" ? o.R.valor : -o.R.valor)) > 1e-6 * Math.max(1, Math.abs(o.R.valor))) throw new NoCuadra(`la reacción sale ${d.valor("N")} y la comprobación toma ${o.R.valor}`);
    const limita = resiste(d, o.cap, o.que);
    d.bloque("Comparación");
    return { u: d.paso("u", "η", "max(N, 0)/Rd", "", uso), limita };
  }
  d.bloque("Fuerza horizontal en la cabeza", { nota: V });
  if (o.que === "horizontal-poca") {
    d.dato("V", "V_{Ed}", o.V, "kN", { que: "No pasa del 10 % de lo que baja por el micropilote: no hay que comprobarla", articulo: "CTE DB-SE-C 5.3.1(4)" });
    return { u: null };
  }
  if (o.que === "horizontal") {
    d.dato("V", "V_{Ed}", o.V, "kN");
    d.dato("Rd", "R_{d}", o.tope, "kN", { que: "El tope de los datos de la obra" });
    return { u: d.paso("u", "η", "V/Rd", "", uso) };
  }
  const r = origenDe<MicropilesResult>(o.h);
  if (!r) return { u: null };
  const x = r.detalle!;
  d.dato("V", "V_{Ed}", o.h.V, "kN");
  d.bloque("El tubo, como una ménsula", { nota: "El terreno lo sujeta a cierta profundidad, más abajo cuanto más blando." });
  d.dato("Le", "L_{e}", r.Le, "m", { que: "Longitud elástica, por la rigidez del tubo y del terreno" });
  d.dato("f", "f", x.f, "", { que: "Por el terreno de la cabeza y el de abajo", articulo: "Tabla 3.8" });
  d.paso("Lef", "L_{ef}", "1.2*f*Le", "m", { que: "Hasta donde se da por empotrado", articulo: `${GUIA}, 3.7`, modulo: r.Lef });
  if (x.Llibre > 0) d.dato("Ll", "L_{ℓ}", x.Llibre, "m", { que: "Lo que asoma del terreno" });
  if (o.que === "horizontal-terreno") {
    const t = o.h.terreno as { Rhd: number; capa: number };
    d.bloque("El terreno junto a la cabeza", { nota: "Rompe cuando el tubo se pliega y el terreno de delante cede a la vez. Con la cabeza libre: el encepado la sujeta algo, y daría más." });
    d.dato("HB", "H_{B}", x.broms!.HB, "kN", { que: "Lo que lo rompe, por el método de Broms", articulo: `${GUIA}, 3.5` });
    d.paso("Rh", "R_{h,d}", `HB/${FH_BROMS}`, "kN", { modulo: t.Rhd });
    d.bloque("Comparación");
    return { u: d.paso("u", "η", "V/Rh", "", uso) };
  }
  d.dato("me", "m_{e}", x.me, "", { que: "Lo que baja el momento máximo", articulo: "Tabla 3.9" });
  d.paso("M", "M_{Ed}", `V*${x.Llibre > 0 ? "(Ll + Lef)" : "Lef"}*me`, "kN·m", { modulo: o.h.M });
  d.bloque("Lo que aguanta el tubo");
  d.dato("Mp", "M_{Rd}", r.Mpl_rd, "kN·m", { que: "Sin axil, con la mitad por la unión de los tramos", articulo: `${GUIA}, A-4.1` });
  d.dato("n", "n", x.n, "", { que: "Lo que ya le ocupa el axil" });
  d.dato("MR", "M_{N,Rd}", o.h.MRd, "kN·m", { que: "Lo que le queda para el momento", articulo: "CE Anejo 22 §6.2.9" });
  d.dato("VR", "V_{Rd}", o.h.VRd, "kN", { que: "A cortante", articulo: "CE Anejo 22 §6.2.6" });
  d.bloque("Comparación");
  return { u: d.paso("u", "η", "max(M/MR, V/VR)", "", uso) };
}

/** α₁ de la patilla. Deja `a1`. */
function patillaDe(d: Desarrollo, cd: number, phi: number): void {
  d.dato("cd", "c_{d}", cd, "mm", { que: "Medio hueco entre barras, o lo que las separa de la cara de lado", articulo: `${A}fig. 8.3` });
  const a1 = alfaPatilla(cd, phi);
  d.dato("a1", "α_{1}", a1, "", { que: a1 < 1 ? `La patilla acorta el anclaje: c_{d} pasa de 3·Ø = ${3 * phi} mm` : `La patilla no lo acorta: c_{d} no pasa de 3·Ø = ${3 * phi} mm`, articulo: `${A}tabla 8.2` });
}

/** El hormigón del encepado de un pilar, fila a fila del módulo. */
class Encepado {
  readonly d = new Desarrollo();
  private readonly r: PileCapResult;
  private readonly e: EncepadoCompleto;
  private readonly o: DatosEncepado;
  private readonly b: number;
  private readonly c: number;
  private readonly perforacion: number;
  private readonly placa: number | undefined;
  private readonly R: number;
  private readonly N: number;
  private readonly T: number;
  constructor(x: Extract<VistaEncepado, { que: "pilar" }>, axil: number) {
    this.r = x.c.resultado!;
    [this.e, this.o] = [x.e, x.datos];
    const [cx, cy] = x.D.circular ? [(Math.PI * x.D.cx) / 4, (Math.PI * x.D.cx) / 4] : [x.D.cx, x.D.cy];
    [this.b, this.c] = x.e.giro === 90 ? [1000 * cy, 1000 * cx] : [1000 * cx, 1000 * cy];
    [this.perforacion, this.placa] = [x.cx.O.datos.perforacion, x.cx.micropilote?.placa];
    [this.R, this.N, this.T] = [this.r.R_max, axil, Math.max(0, -(x.c.minima?.valor ?? 0))];
  }
  private fck(): void {
    this.d.dato("fck", "f_{ck}", this.o.fck, "N/mm²", { que: "Hormigón" });
    this.d.dato("fcd", "f_{cd}", getConcrete(this.o.fck).fcd, "N/mm²", { que: "Con γ_{c} = 1,5" });
  }
  private fyd(): void {
    this.d.paso("fyd", "f_{yd}", `min(${this.o.fyk}/1.15, 400)`, "N/mm²", { que: "Acero de los tirantes, sin pasar de 400", articulo: "EHE-08 40.2", modulo: this.r.fyd });
  }
  private barras(id: string, simbolo: string, n: number, phi: number, que: string): void {
    this.d.paso(id, simbolo, `${n}*${getBarArea(phi)}`, "mm²", { que: `${que}, ${n}Ø${phi}` });
  }
  private canto(): void {
    const { d, o, e, r } = this;
    d.dato("h", "h", 1000 * e.h, "mm", { que: "Canto" });
    d.paso("z", "z", `0.85*(h - ${o.recubrimiento} - ${e.inferior.diametro}/2)`, "mm", { que: "Brazo: 0,85 del canto útil", articulo: EHE, modulo: r.z_eff });
  }
  private reaccion(): void {
    this.d.dato("R", "R_{máx}", this.R, "kN", { que: "Lo que baja por el micropilote más cargado, con el peso del encepado" });
  }
  /** El brazo de la biela y lo que inclina. Deja `a`. */
  private biela(): void {
    const { d, e, r } = this;
    d.dato("ap", "a_{0}", r.a_crit, "mm", { que: "Del eje del pilar al del micropilote más lejano" });
    d.dato("c", "c", e.n === 2 ? this.b : Math.min(this.b, this.c), "mm", { que: "Lado del pilar" });
    d.paso("a", "a", "max(ap - 0.25*c, 50)", "mm", { que: "La biela sale a un cuarto del pilar", modulo: r.a_eff });
  }

  fila(id: string): { u: number | null; limita?: string } | null {
    const { d, e, o, r } = this;
    const n = e.n;
    const s = 1000 * e.separacion;
    const limite = (titulo: string, nota: string | undefined, hay: () => void, pide: () => void, mas = true) => {
      d.bloque(titulo, nota ? { nota } : {});
      hay();
      pide();
      return { u: d.paso("u", "η", mas ? "m/s" : "s/m", "", uso) };
    };
    switch (id) {
      case "spacing":
        return limite("Separación entre micropilotes", undefined, () => d.dato("s", "s", n === 6 ? Math.min(s, 1000 * (e.separacionX ?? e.separacion)) : s, "mm", { que: "Entre ejes" }), () => d.paso("m", "s_{mín}", `max(3*${this.perforacion}, 750)`, "mm", { articulo: "CTE DB-SE-C 5.1.4", modulo: r.s_min }));
      case "edge-distance":
        return limite("Del micropilote al borde", undefined, () => d.dato("s", "e", r.e_borde, "mm", { que: "Del eje al borde del encepado" }), () => d.paso("m", "e_{mín}", `max(${this.perforacion}/2 + 250, 1.5*${this.perforacion}, 300)`, "mm", { articulo: "EHE-08 58.8.2", modulo: r.e_min }));
      case "cap-depth":
        return limite("Canto mínimo", undefined, () => d.dato("s", "h", 1000 * e.h, "mm"), () => d.paso("m", "h_{mín}", `max(400, 2*${this.perforacion} + ${o.recubrimiento} + ${e.inferior.diametro})`, "mm", { articulo: "CTE DB-SE-C 5.1", modulo: r.h_min }));
      case "rigidity": {
        const tres = n === 3;
        const xm = Math.max(...r.pilePos.map((p) => Math.abs(p.x)));
        const ym = Math.max(...r.pilePos.map((p) => Math.abs(p.y)));
        const porX = xm - this.b / 2 >= ym - this.c / 2;
        return limite("Encepado rígido", "Para que las cargas bajen por bielas, el canto tiene que ser grande frente a lo que vuela.", () => (tres ? d.dato("s", "s", s, "mm", { que: "Separación entre micropilotes" }) : d.paso("s", "v", porX ? `${xm} - ${this.b}/2` : `${ym} - ${this.c}/2`, "mm", { que: "De la cara del pilar al eje del micropilote" })), () => d.paso("m", tres ? "2,6·h" : "2·h", `${tres ? 2.6 : 2}*${1000 * e.h}`, "mm", { articulo: tres ? "Calavera, fig. 14-9" : "EHE-08 58.2.1" }), false);
      }
      case "strut-angle": {
        d.bloque("Inclinación de la biela", { nota: "La carga baja del pilar a los micropilotes por bielas inclinadas: si van muy tendidas, el modelo no vale." });
        this.canto();
        this.biela();
        d.dato("g", "θ", r.theta_deg, "°", { que: "El ángulo cuya tangente es z/a", articulo: `${A}§6.5` });
        if (Math.abs(Math.tan((r.theta_deg * Math.PI) / 180) - d.valor("z") / d.valor("a")) > 1e-6 * (d.valor("z") / d.valor("a"))) throw new NoCuadra("el ángulo de la biela no es el de su brazo");
        if (r.theta_deg > 63.5) {
          d.dato("m", "θ_{máx}", 63.5, "°");
          return { u: d.paso("u", "η", "g/m", "", uso) };
        }
        d.dato("m", "θ_{mín}", 26.5, "°");
        return { u: d.paso("u", "η", "m/g", "", uso) };
      }
      case "strut-capacity": {
        d.bloque("La biela sobre el micropilote");
        this.reaccion();
        this.canto();
        this.biela();
        const una = (this.R * Math.hypot(d.valor("z"), d.valor("a"))) / d.valor("z");
        if (Math.abs(una - r.Fs_max) <= 1e-9 * una) d.paso("F", "F_{s}", "R*sqrt(z^2 + a^2)/z", "kN", { que: "Lo que lleva la biela" });
        else d.dato("F", "F_{s}", r.Fs_max, "kN", { que: "Lo que lleva la biela más cargada: su reacción entre el seno de su ángulo" });
        if (this.placa !== undefined) d.paso("An", "A", `${this.placa}^2`, "mm²", { que: "Placa de cabeza en la que apoya", modulo: r.A_node });
        else d.paso("An", "A", `pi*${this.perforacion}^2/4`, "mm²", { que: "Cabeza del micropilote en la que apoya", modulo: r.A_node });
        d.paso("sg", "σ_{Ed}", "F*1000/An", "N/mm²");
        d.bloque("Lo que aguanta el hormigón");
        this.fck();
        d.paso("sR", "σ_{Rd,máx}", "0.6*(1 - fck/250)*fcd", "N/mm²", { articulo: `${A}§6.5.2`, modulo: r.sigma_Rd_max });
        d.bloque("Comparación");
        return { u: d.paso("u", "η", "sg/sR", "", uso) };
      }
      case "node-column":
        d.bloque("El hormigón bajo el pilar");
        d.dato("N", "N_{Ed}", this.N, "kN", { que: "El mayor axil del pilar" });
        d.paso("An", "A", `${this.b}*${this.c}`, "mm²", { que: "Sección del pilar" });
        d.paso("sg", "σ_{Ed}", "N*1000/An", "N/mm²", { modulo: r.sigma_col });
        this.fck();
        d.paso("sR", "σ_{Rd,máx}", "(1 - fck/250)*fcd", "N/mm²", { articulo: `${A}§6.5.4`, modulo: r.sigma_Rd_col });
        d.bloque("Comparación");
        return { u: d.paso("u", "η", "sg/sR", "", uso) };
      case "tie-steel-3p":
      case "tie-steel-x":
      case "tie-steel-y": {
        const y = id === "tie-steel-y";
        d.bloque("El tirante", { nota: n === 2 ? "Las barras de abajo atan las dos bielas." : n === 3 ? "Una banda de barras en cada lado del triángulo ata las bielas." : "Una banda de barras sobre cada fila de micropilotes ata las bielas." });
        this.reaccion();
        this.canto();
        if (n === 3) {
          this.biela();
          d.paso("F", "T_{d}", "R*a/z/sqrt(3)", "kN", { que: "En cada lado", articulo: EHE, modulo: r.Ft_x });
        } else {
          const m = Math.max(...r.pilePos.map((p) => Math.abs(y ? p.y : p.x)));
          d.dato("xm", "ℓ", m, "mm", { que: "Del eje del pilar al del micropilote" });
          d.paso("F", "T_{d}", `R*max(xm - 0.25*${y ? this.c : this.b}, 50)/z`, "kN", { que: "Tracción", articulo: EHE, modulo: y ? r.Ft_y! : r.Ft_x });
        }
        this.fyd();
        d.paso("Aq", "A_{s,nec}", "F*1000/fyd", "mm²", { articulo: `${A}§6.5.3`, modulo: y ? r.As_tie_y! : r.As_tie_x });
        this.barras("As", "A_{s}", y ? (e.inferior.ny ?? e.inferior.nx) : e.inferior.nx, e.inferior.diametro, "Las que lleva");
        return { u: d.paso("u", "η", "Aq/As", "", uso) };
      }
      case "tie-steel-min-x":
      case "tie-steel-min-y": {
        const y = id.endsWith("y");
        const partes = y ? 2 : n === 6 ? 3 : n === 4 ? 2 : 1;
        d.bloque("Armadura mínima", { nota: `La que aguanta el momento que fisura la sección${partes > 1 ? ", repartida entre las bandas de ese sentido" : ""}.` });
        d.dato("b", "b", y ? r.L_x : r.L_y, "mm", { que: "Ancho del encepado" });
        d.dato("h", "h", 1000 * e.h, "mm", { que: "Canto" });
        d.dato("fctm", "f_{ctm}", getConcrete(o.fck).fctm, "N/mm²");
        d.paso("ffl", "f_{ctm,fl}", "max((1.6 - h/1000)*fctm, fctm)", "N/mm²", { que: "Resistencia a flexotracción", articulo: `${A}(3.23)` });
        d.paso("m", "A_{s,mín}", `b*h^2/6/(0.8*h)*ffl/(${o.fyk}/1.15)${partes > 1 ? `/${partes}` : ""}`, "mm²", { articulo: `${A}(9.1)`, modulo: y ? r.As_min_y! : r.As_min_x });
        this.barras("As", "A_{s}", y ? (e.inferior.ny ?? e.inferior.nx) : e.inferior.nx, e.inferior.diametro, "Las que lleva");
        if (n === 2) {
          d.dato("Ag", "A_{malla}", r.As_g_x_inf, "mm²", { que: "Las de la malla de abajo, que van en la misma capa" });
          return { u: d.paso("u", "η", "m/(As + Ag)", "", uso) };
        }
        return { u: d.paso("u", "η", "m/As", "", uso) };
      }
      case "bar-single":
      case "bar-spacing":
      case "bar-spacing-min":
      case "bar-spacing-libre": {
        if (id === "bar-single" || (id === "bar-spacing" && r.n_bars_x === 1 && (r.n_bars_y ?? 1) === 1)) {
          d.bloque("Una sola barra", { nota: "Conviene que el tirante lleve al menos dos." });
          return { u: null };
        }
        const [juntas, util] = [Math.min(r.s_bar_x, r.s_bar_y ?? Infinity), id === "bar-spacing-libre"];
        d.bloque(util ? "Distancia libre entre las barras" : "Separación entre las barras de los tirantes");
        // La máxima, con el sentido más abierto; la mínima, con el más cerrado
        const huecos = [...(r.n_bars_x > 1 ? [r.s_layer_x] : []), ...(r.s_bar_y !== null && r.n_bars_y !== 1 ? [r.s_bar_y] : [])];
        const peor = id === "bar-spacing" ? Math.max(...huecos) : Math.min(...huecos);
        d.dato("s", util ? "a" : "s", util ? juntas - e.inferior.diametro : peor, "mm", { que: util ? "Hueco entre dos barras" : "Entre ejes" });
        if (id === "bar-spacing") {
          d.paso("m", "s_{máx}", `min(250, 15*${e.inferior.diametro})`, "mm", { modulo: r.s_max });
          return { u: d.paso("u", "η", "s/m", "", uso) };
        }
        d.paso("m", util ? "a_{mín}" : "s_{mín}", util ? `max(20, ${e.inferior.diametro}, 20 + 5)` : `max(20, ${e.inferior.diametro})`, "mm", { articulo: `${A}§8.2`, ...(util ? { que: "Con árido de 20 mm" } : {}) });
        return { u: d.valor("s") > 0 ? d.paso("u", "η", "m/s", "", uso) : Infinity };
      }
      case "anchorage":
        d.bloque("Anclaje de los tirantes", { nota: "Desde el eje del micropilote, con patilla." });
        d.dato("fctm", "f_{ctm}", getConcrete(o.fck).fctm, "N/mm²");
        d.paso("fbd", "f_{bd}", "2.25*0.7*fctm/1.5", "N/mm²", { que: "Tensión de adherencia", articulo: `${A}(8.2)` });
        this.fyd();
        d.paso("lb", "l_{b}", `${e.inferior.diametro}/4*fyd/fbd`, "mm", { que: "Anclaje de la barra recta", articulo: `${A}(8.3)`, modulo: r.lb });
        {
          // La peor de las dos direcciones, como el módulo
          const phi = e.inferior.diametro;
          const lado = n === 2 ? o.recubrimiento : Math.max(o.recubrimiento, r.e_borde - r.w_band / 2);
          const dirs = ([["x", r.As_adopted_x, r.As_prov_x, r.s_layer_x, r.n_bars_x], ["y", r.As_adopted_y, r.As_prov_y, r.s_bar_y, r.n_bars_y]] as const).flatMap(([z, nec, hay, s, barras]) => (nec === null || hay === null || s === null || barras === null ? [] : [{ z, q: Math.min(nec / hay, 1), cd: barras > 1 ? Math.min((s - phi) / 2, lado) : lado }]));
          const pide = (y: (typeof dirs)[number]) => alfaPatilla(y.cd, phi) * y.q;
          const y = dirs.reduce((p, q) => (pide(q) > pide(p) ? q : p));
          d.dato("q", "A_{s,nec} / A_{s}", y.q, "", { que: "Cuánto trabaja" });
          patillaDe(d, y.cd, phi);
          d.paso("l", "l_{bd}", `max(a1*lb*q, 0.3*lb, 10*${phi}, 100)`, "mm", { que: "Con patilla", articulo: `${A}§8.4.4`, modulo: r.lb_net });
        }
        d.paso("di", "l_{disp}", `${r.e_borde} - ${o.recubrimiento} + ${1000 * e.h} - ${o.recubrimiento} - max(40, ${e.inferior.diametro})`, "mm", { que: "Hasta el borde y hacia arriba", modulo: r.lb_avail });
        return { u: d.paso("u", "η", "l/di", "", uso) };
      case "top-steel":
        d.bloque("Armadura de arriba", { nota: "Con dos micropilotes, la décima parte de la de abajo." });
        d.dato("Ab", "A_{s,inf}", r.As_bot_tot_x, "mm²", { que: "La de abajo, con la malla" });
        d.paso("m", "A_{s,mín}", "0.1*Ab", "mm²", { articulo: "EHE-08 58.4.1.2.1.2", modulo: r.As_top_req });
        this.barras("As", "A_{s}", e.superior.n, e.superior.diametro, "La que lleva");
        return { u: d.paso("u", "η", "m/As", "", uso) };
      case "stirrups-v":
      case "face-steel-h": {
        const cercos = id === "stirrups-v";
        d.bloque(cercos ? "Cercos verticales" : "Horizontales de las caras");
        if (n === 2) {
          d.paso("br", "b_{ref}", `min(${r.L_x}, ${r.L_y}, ${1000 * e.h}/2)`, "mm", { que: "El ancho que cuenta, sin pasar de medio canto", modulo: r.b_ref });
          d.paso("m", "A_{mín}", "0.004*br*1000", "mm²/m", { que: "El 4 por mil", articulo: "EHE-08 58.4.1.2.1.2" });
        } else {
          d.dato("N", "N_{Ed}", this.N, "kN", { que: "El mayor axil del pilar" });
          this.fyd();
          d.dato("Lb", "ΣL", r.L_bands, "mm", { que: "Largo de todas las bandas" });
          d.paso("m", "A_{mín}", `N/(1.5*${n})*1000/fyd/(Lb/1000)`, "mm²/m", { que: "Entre todos cuelgan N/(1,5·n)", articulo: "EHE-08 58.4.1.2.2.2", modulo: r.As_cv_req });
        }
        const [x, k] = cercos ? [e.cercos, e.cercos.ramas ?? 2] : [e.caras, 2];
        d.paso("As", "A", `${k}*${getBarArea(x.diametro)}*1000/${x.separacion}`, "mm²/m", { que: `Lo que llevan: Ø${x.diametro}/${x.separacion}, ${cercos ? `${k} ramas` : "las dos caras"}` });
        return { u: d.paso("u", "η", "m/As", "", uso) };
      }
      case "grid-h": {
        d.bloque("Malla entre las bandas", { nota: "En cada sentido, la cuarta parte de lo que llevan sus bandas, repartida en el hueco que dejan." });
        const [nx, ny] = [n === 3 ? 1 : n === 4 ? 2 : 3, 2];
        this.barras("Ax", "A_{x}", e.inferior.nx, e.inferior.diametro, "Una banda");
        d.dato("w", "w", r.w_band, "mm", { que: "Ancho de una banda" });
        d.paso("mx", "A_{mín,x}", `0.25*${nx}*Ax/(max(${r.L_y} - ${n === 3 ? 2 : nx}*w, 100)/1000)`, "mm²/m", { articulo: "EHE-08 58.4.1.2.2.1" });
        if (r.As_prov_y !== null) {
          this.barras("Ay", "A_{y}", e.inferior.ny ?? e.inferior.nx, e.inferior.diametro, "Una banda del otro sentido");
          d.paso("my", "A_{mín,y}", `0.25*${ny}*Ay/(max(${r.L_x} - ${ny}*w, 100)/1000)`, "mm²/m");
          d.paso("m", "A_{mín}", "max(mx, my)", "mm²/m", { modulo: r.As_g_req });
        } else d.paso("m", "A_{mín}", "mx", "mm²/m", { modulo: r.As_g_req });
        d.paso("As", "A", `${getBarArea(e.malla.diametro)}*1000/${e.malla.separacion}`, "mm²/m", { que: `La malla, Ø${e.malla.diametro}/${e.malla.separacion}` });
        return { u: d.paso("u", "η", "m/As", "", uso) };
      }
      case "min-ratio": {
        const x = r.rho_x <= r.rho_y;
        d.bloque("Cuantía mínima", { nota: "Entre todas las caras, en el sentido que menos lleva." });
        d.dato("As", "ΣA_{s}", x ? r.As_dir_x : r.As_dir_y, "mm²", { que: "Tirantes, malla, barras de arriba y de las caras en ese sentido" });
        d.paso("ro", "ρ", `As/(${x ? r.L_y : r.L_x}*${1000 * e.h})*1000`, "‰", { que: "Entre la sección del encepado" });
        d.dato("m", "ρ_{mín}", r.rho_min * 1000, "‰", { articulo: "EHE-08 42.3.5 y 58.8.2" });
        return { u: d.paso("u", "η", "m/ro", "", uso) };
      }
      case "face-spacing":
        return limite("Hueco sin armar en una cara", undefined, () => d.paso("s", "s", `max(${e.malla.separacion}, ${e.caras.separacion}, ${e.cercos.separacion})`, "mm", { que: "La mayor separación de la malla, las caras y los cercos", modulo: r.hueco_max }), () => d.dato("m", "s_{máx}", 300, "mm", { articulo: "EHE-08 58.8.2" }), false);
      case "traccion-superior":
      case "traccion-cercos": {
        const arriba = id === "traccion-superior";
        d.bloque(arriba ? "Las barras de arriba, con el micropilote que tira" : "Los cercos que cuelgan el micropilote que tira");
        d.dato("T", "T", this.T, "kN", { que: "Lo que tira" });
        this.fyd();
        if (arriba) {
          this.canto();
          const xm = Math.max(...r.pilePos.map((p) => Math.abs(p.x)));
          const ym = Math.max(...r.pilePos.map((p) => Math.abs(p.y)));
          d.dato("a", "a", n === 2 ? xm : n === 3 ? Math.hypot(r.pilePos[0]!.x, r.pilePos[0]!.y) / Math.sqrt(3) : Math.max(xm, ym), "mm", { que: n === 3 ? "Brazo de cada lado" : "Del eje del pilar al del micropilote" });
          d.paso("Aq", "A_{s,nec}", "T*a/z*1000/fyd", "mm²", { articulo: `${A}§6.5.3` });
          this.barras("As", "A_{s}", e.superior.n, e.superior.diametro, "Las de arriba");
        } else {
          d.paso("Aq", "A_{s,nec}", "T*1000/fyd", "mm²", { articulo: `${A}§6.5.3` });
          const ramas = e.cercos.ramas ?? 2;
          d.paso("l", "ℓ", `500*${e.h} + min(500*${e.h}, max(0, ${r.e_borde} - ${o.recubrimiento}))`, "mm", { que: "Los que quedan a menos de medio canto de él" });
          d.paso("As", "A_{s}", `${n === 2 ? 1 : 2}*l*${ramas}*${getBarArea(e.cercos.diametro)}/${e.cercos.separacion}`, "mm²", { que: `Ø${e.cercos.diametro}/${e.cercos.separacion} de ${ramas} ramas${n === 2 ? "" : ", en las dos bandas que llegan"}` });
        }
        return { u: d.valor("As") > 0 ? d.paso("u", "η", "Aq/As", "", uso) : Infinity };
      }
      default:
        return null;
    }
  }
}

/** El encepado corrido de un muro. */
function corrido(d: Desarrollo, o: OrigenCorrido, e: EncepadoCorridoCompleto, x: DatosEncepado): { u: number | null; limita?: string } {
  const c = getConcrete(x.fck);
  const fyd = getFyd(x.fyk);
  const h = 1000 * e.h;
  const { inferior: inf, superior: sup, cercos } = e;
  const ramas = cercos.ramas ?? 2;
  const tr = e.transversal;
  const fyt = () => d.paso("fyd", "f_{yd}", `min(${x.fyk}/1.15, 400)`, "N/mm²", { que: "Acero de los tirantes, sin pasar de 400", articulo: "EHE-08 40.2" });
  const brazo = (y: number, t: number) => {
    d.dato("h", "h", h, "mm", { que: "Canto" });
    d.paso("z", "z", `0.85*(h - ${x.recubrimiento} - ${cercos.diametro} - ${tr?.diametro ?? 12}/2)`, "mm", { que: "Brazo: 0,85 del canto útil", articulo: EHE });
    d.dato("y", "y", 1000 * y, "mm", { que: "Del eje del muro al del micropilote" });
    d.paso("a", "a", `max(y - 0.25*${1000 * t}, 0)`, "mm", { que: "La biela sale a un cuarto del muro" });
  };
  const limite = (hay: string, valor: number, unidad: string, pide: string, formula: string, articulo: string, mas: boolean, que?: string) => {
    d.dato("s", hay, valor, unidad, que ? { que } : {});
    d.paso("m", pide, formula, unidad, { articulo });
    return { u: d.paso("u", "η", mas ? "m/s" : "s/m", "", uso) };
  };
  switch (o.que) {
    case "texto":
      return { u: null };
    case "separacion-micropilotes":
      d.bloque("Separación entre micropilotes");
      return limite("s", 1000 * o.cerca, "mm", "s_{mín}", `max(3*${o.perforacion}, 750)`, "CTE DB-SE-C 5.1.4", true, "Entre los dos más próximos");
    case "canto":
      d.bloque("Canto mínimo");
      return limite("h", h, "mm", "h_{mín}", `max(400, 2*${o.perforacion} + ${x.recubrimiento} + ${inf.diametro})`, "CTE DB-SE-C 5.1", true);
    case "rigidez":
      d.bloque("Encepado rígido", { nota: "Para que las cargas bajen por bielas." });
      return limite("v", 1000 * o.vuelo, "mm", "2·h", `2*${h}`, "EHE-08 58.2.1", false, "De la cara del muro al eje del micropilote");
    case "angulo":
      d.bloque("Inclinación de la biela", { nota: "La carga baja del muro a los micropilotes por bielas inclinadas: si van muy tendidas, el modelo no vale." });
      brazo(o.y, o.t);
      d.dato("g", "θ", (Math.atan2(d.valor("z"), Math.max(d.valor("a"), 50)) * 180) / Math.PI, "°", { que: "El ángulo cuya tangente es z/a", articulo: `${A}§6.5` });
      d.dato("m", "θ_{mín}", 26.5, "°");
      return { u: d.paso("u", "η", "m/g", "", uso) };
    case "biela": {
      d.bloque("La biela sobre el micropilote");
      d.dato("R", "R", o.R, "kN", { que: "Lo que baja por él, con el peso del encepado" });
      brazo(o.y, o.t);
      if (d.valor("a") > 0) {
        d.paso("s2", "sen²θ", "z^2/(z^2 + max(a, 50)^2)", "", { que: "Por su inclinación" });
      } else d.dato("s2", "sen²θ", 1, "", { que: "Baja derecha: el micropilote va bajo el muro" });
      d.dato("An", "A", o.nodo, "mm²", { que: o.placa !== undefined ? `Placa de cabeza de ${o.placa} mm` : `Cabeza del micropilote, de Ø${o.perforacion}` });
      d.paso("sg", "σ_{Ed}", "R*1000/s2/An", "N/mm²");
      d.bloque("Lo que aguanta el hormigón");
      d.dato("fck", "f_{ck}", x.fck, "N/mm²", { que: "Hormigón" });
      d.dato("fcd", "f_{cd}", c.fcd, "N/mm²", { que: "Con γ_{c} = 1,5" });
      d.paso("sR", "σ_{Rd,máx}", "0.6*(1 - fck/250)*fcd", "N/mm²", { articulo: `${A}§6.5.2` });
      d.bloque("Comparación");
      return { u: d.paso("u", "η", "sg/sR", "", uso) };
    }
    case "tirante":
      d.bloque(o.arriba ? "Las transversales de arriba, con el micropilote que tira" : "El tirante de abajo");
      d.dato("R", o.arriba ? "T" : "R", o.R, "kN", { que: o.arriba ? "Lo que tira" : "Lo que baja por el micropilote, con el peso del encepado" });
      brazo(o.y, o.t);
      fyt();
      d.paso("Aq", "A_{s,nec}", "R*a/z*1000/fyd", "mm²", { articulo: `${A}§6.5.3` });
      if (!(o.n > 0) || !tr) {
        d.bloque("No hay barras que lo lleven", { nota: `El encepado no lleva transversales ${o.arriba ? "arriba" : "abajo"}.` });
        return { u: Infinity };
      }
      d.paso("As", "A_{s}", `${o.n}*${getBarArea(tr.diametro)}`, "mm²", { que: `Las que lleva, ${o.n}Ø${tr.diametro}` });
      return { u: d.paso("u", "η", "Aq/As", "", uso) };
    case "cuelgue":
      d.bloque("Los cercos que cuelgan el micropilote que tira");
      d.dato("T", "T", o.T, "kN", { que: "Lo que tira" });
      fyt();
      d.paso("Aq", "A_{s,nec}", "T*1000/fyd", "mm²", { articulo: `${A}§6.5.3` });
      d.paso("As", "A_{s}", `${h}*${ramas}*${getBarArea(cercos.diametro)}/${cercos.separacion}`, "mm²", { que: `Los que quedan a menos de medio canto: Ø${cercos.diametro}/${cercos.separacion} de ${ramas} ramas` });
      return { u: d.paso("u", "η", "Aq/As", "", uso) };
    case "arranque": {
      d.bloque("El par que toma el muro", { nota: `Una fila de micropilotes no equilibra lo que se aparta la carga de ella: el que puede desviarse en obra (${(100 * o.desviacion).toFixed(0)} cm), la excentricidad y el empuje. Lo lleva el arranque del muro.` });
      d.dato("N", "N_{Ed}", o.N, "kN/m");
      d.dato("M", "M_{Ed}", Math.abs(o.m), "kN·m/m", { que: `Tracciona la cara ${o.m > 0 ? "izquierda" : "derecha"}`, articulo: "CTE DB-SE-C 5.4.3" });
      if (o.MRd === null) {
        d.bloque("Lo que aguanta la sección", { nota: "Con ese axil la sección ya está agotada: no queda momento que resistir." });
        return { u: Infinity };
      }
      const [ten, com] = o.m > 0 ? [o.a.izquierda, o.a.derecha] : [o.a.derecha, o.a.izquierda];
      const m = getConcrete(o.a.fck);
      const t = 1000 * o.t;
      const R = bloqueAgotamiento(d, { b: 1000, h: t, fcd: m.fcd, fyd: getFyd(o.a.fyk), epsC2: m.eps_c2, epsCu: m.eps_cu, nExp: m.n, barras: [{ v: ten.c - t / 2, w: 0, area: ten.As }, { v: t / 2 - com.c, w: 0, area: com.As }] }, o.N, 1, 0, { por: "/m", nombres: ["Cara que tracciona", "La otra"], dibujo: false });
      if (Math.abs(R - o.MRd) > 3e-3 * R + 0.01) throw new NoCuadra(`el momento de la sección es ${R} y la comprobación toma ${o.MRd}`);
      d.dato("MRd", "M_{Rd}", o.MRd, "kN·m/m", { que: "El de la comprobación" });
      d.bloque("Comparación");
      return { u: d.paso("u", "η", "M/MRd", "", uso) };
    }
    case "libre":
      d.bloque("Distancia libre entre las transversales");
      d.dato("w", "w", o.banda, "mm", { que: "Banda del micropilote" });
      d.paso("s", "a", `(w - ${o.n}*${o.diametro})/${Math.max(1, o.n - 1)}`, "mm", { que: `Entre ${o.n} barras de Ø${o.diametro}` });
      d.paso("m", "a_{mín}", `max(20, ${o.diametro}, 20 + 5)`, "mm", { que: "Con árido de 20 mm", articulo: `${A}§8.2` });
      return { u: d.valor("s") > 0 ? d.paso("u", "η", "m/s", "", uso) : Infinity };
    case "largo": {
      const viga = o.cual === "inferior" || o.cual === "superior";
      d.bloque("El encepado, como viga entre micropilotes", { nota: "Lleva lo que baja por el muro hasta ellos, sin contar con el muro." });
      d.dato("l", "ℓ", o.l, "m", { que: o.vuelo ? "Lo que vuela" : "Entre los dos micropilotes" });
      d.dato("w", "w", o.w, "kN/m", { que: "Peso del encepado y de sus tierras" });
      d.dato("g", "γ", o.g);
      if (viga) {
        d.dato("Mm", "M_{muro}", o.M, "kN·m", { que: "Momento de lo que baja por el muro" });
        d.paso("M", "M_{Ed}", `Mm + g*w*l^2/${o.vuelo ? 2 : 8}`, "kN·m");
      } else {
        d.dato("Vm", "V_{muro}", o.V, "kN", { que: "Cortante de lo que baja por el muro" });
        d.paso("V", "V_{Ed}", o.vuelo ? "Vm + g*w*l" : "1.25*(Vm + g*w*l/2)", "kN", o.vuelo ? {} : { que: "Un cuarto más, por la continuidad" });
      }
      const conT = o.T > 0;
      if (conT) d.dato("T", "T_{Ed}", o.T, "kN·m", { que: "Torsor, de los micropilotes que no van bajo el muro" });
      d.bloque("Sección");
      d.dato("b", "b", 1000 * o.b, "mm", { que: "Ancho" });
      d.dato("h", "h", h, "mm", { que: "Canto" });
      d.dato("fcd", "f_{cd}", c.fcd, "N/mm²", { que: `Hormigón de f_{ck} = ${x.fck} N/mm²` });
      d.dato("fyd", "f_{yd}", fyd, "N/mm²", { que: "Acero, con γ_{s} = 1,15" });
      if (conT) {
        if (!o.tor) return { u: Infinity };
        d.dato("tef", "t_{ef}", o.tor.tef, "mm", { que: "A torsión trabaja una pared junto al perímetro, de este espesor", articulo: `${A}§6.3.2(1)` });
        d.paso("Ak", "A_{k}", "(b - tef)*(h - tef)", "mm²", { modulo: o.tor.Ak });
      }
      const util = (y: { diametro: number }) => `h - ${x.recubrimiento} - ${cercos.diametro} - ${y.diametro}/2`;
      if (viga) {
        const [y, arriba] = o.cual === "inferior" ? [inf, false] : [sup, true];
        d.bloque(arriba ? "Las barras de arriba" : "Las barras de abajo");
        d.paso("As", "A_{s}", `${y.n}*${getBarArea(y.diametro)}`, "mm²", { que: `${y.n}Ø${y.diametro}` });
        d.paso("d", "d", util(y), "mm", { que: "Canto útil" });
        d.paso("z", "z", "d - 0.4*As*fyd/(0.8*b*fcd)", "mm", { que: "Brazo entre las barras y el hormigón comprimido", articulo: `${A}§6.1` });
        const mas: string[] = ["M*1000/z"];
        if (!arriba && o.tira > 0) {
          d.dato("Ti", "T_{base}", o.tira, "kN", { que: "Tracción a lo largo, de la base del muro" });
          mas.push("Ti");
        }
        if (conT) {
          d.paso("Ft", "F_{T}", "T*1000*(2*(b + h - 2*tef))*2/(2*Ak)/2", "kN", { que: "Lo que pide el torsor en cada cara", articulo: `${A}(6.28)` });
          mas.push("Ft");
        }
        d.paso("F", "F_{Ed}", mas.join(" + "), "kN", { que: "Tracción de las barras" });
        d.paso("FR", "F_{Rd}", "As*fyd/1000", "kN");
        d.bloque("Comparación");
        return { u: d.paso("u", "η", "F/FR", "", uso) };
      }
      const menor = inf.diametro >= sup.diametro ? inf : sup;
      d.paso("d", "d", util(menor), "mm", { que: "Canto útil, el menor de las dos caras" });
      if (o.cual === "cercos") {
        d.bloque("Lo que piden los cercos", { nota: "En cada rama, por metro. Con bielas de cot θ = 2." });
        d.paso("av", "a_{V}", `V*1000/(0.9*d*fyd*2)/${ramas}*1000`, "mm²/m", { que: "El cortante", articulo: `${A}(6.8)` });
        if (conT) d.paso("at", "a_{T}", "T*1000000/(2*Ak*fyd*2)*1000", "mm²/m", { que: "El torsor", articulo: `${A}§6.3.2` });
        d.paso("as", "a_{sw}", `${getBarArea(cercos.diametro)}/${cercos.separacion}*1000`, "mm²/m", { que: `La que lleva, Ø${cercos.diametro}/${cercos.separacion}` });
        d.bloque("Comparación");
        return { u: d.paso("u", "η", conT ? "(av + at)/as" : "av/as", "", uso) };
      }
      d.bloque("Lo que aguantan las bielas de hormigón");
      d.dato("fck", "f_{ck}", x.fck, "N/mm²");
      d.paso("nu", "ν", "0.6*(1 - fck/250)", "", { que: "Reducción del hormigón fisurado", articulo: `${A}(6.6)` });
      d.paso("VR", "V_{Rd,máx}", "nu*fcd*b*0.9*d/(2 + 1/2)/1000", "kN", { articulo: `${A}(6.9)` });
      if (conT) d.paso("TR", "T_{Rd,máx}", "2*nu*fcd*Ak*tef*2/(1 + 2^2)/1000000", "kN·m", { articulo: `${A}(6.30)`, modulo: o.tor!.TRdMax });
      d.bloque("Comparación");
      return { u: d.paso("u", "η", conT ? "V/VR + T/TR" : "V/VR", "", uso) };
    }
    case "minima":
      d.bloque("Armadura mínima", { nota: "La que aguanta el momento que fisura la sección, para que no rompa sin avisar." });
      d.dato("b", "b", 1000 * o.b, "mm", { que: "Ancho" });
      d.dato("h", "h", h, "mm", { que: "Canto" });
      d.dato("fctm", "f_{ctm}", c.fctm, "N/mm²");
      d.paso("ffl", "f_{ctm,fl}", "max((1.6 - h/1000)*fctm, fctm)", "N/mm²", { que: "Resistencia a flexotracción", articulo: `${A}(3.23)` });
      d.paso("m", "A_{s,mín}", `b*h^2/6/(0.8*h)*ffl/(${x.fyk}/1.15)`, "mm²", { articulo: `${A}(9.1)` });
      d.paso("As", "A_{s}", `${o.barras.n}*${getBarArea(o.barras.diametro)}`, "mm²", { que: `La que lleva, ${o.barras.n}Ø${o.barras.diametro}` });
      return { u: d.paso("u", "η", "m/As", "", uso) };
    case "cuatro": {
      d.bloque(o.cercos ? "Cercos mínimos" : "Horizontales mínimas de las caras");
      d.paso("br", "b_{ref}", `min(${1000 * o.b}, ${h}/2)`, "mm", { que: "El ancho que cuenta, sin pasar de medio canto" });
      d.paso("m", "A_{mín}", "0.004*br*1000", "mm²/m", { que: "El 4 por mil", articulo: "EHE-08 58.4.1.2.1.2" });
      const [y, k] = o.cercos ? [cercos, ramas] : [e.caras, 2];
      d.paso("As", "A", `${k}*${getBarArea(y.diametro)}*1000/${y.separacion}`, "mm²/m", { que: `Lo que llevan: Ø${y.diametro}/${y.separacion}, ${o.cercos ? `${k} ramas` : "las dos caras"}` });
      return { u: d.paso("u", "η", "m/As", "", uso) };
    }
    case "barras":
      d.bloque(o.libre ? "Distancia libre entre las barras" : "Separación entre las barras");
      d.dato("w", "w", o.util, "mm", { que: "Ancho dentro de los cercos" });
      d.paso("s", o.libre ? "a" : "s", `(w - ${o.barras.diametro})/${o.barras.n - 1}${o.libre ? ` - ${o.barras.diametro}` : ""}`, "mm", { que: `${o.barras.n}Ø${o.barras.diametro}` });
      if (o.libre) {
        d.paso("m", "a_{mín}", `max(20, ${o.barras.diametro}, 20 + 5)`, "mm", { que: "Con árido de 20 mm", articulo: `${A}§8.2` });
        return { u: d.valor("s") > 0 ? d.paso("u", "η", "m/s", "", uso) : Infinity };
      }
      d.dato("m", "s_{máx}", 300, "mm", { articulo: `${A}§9.3.1.1(3)` });
      return { u: d.paso("u", "η", "s/m", "", uso) };
    case "cercos":
      d.bloque(o.tope === 300 ? "Separación de los cercos" : "Separación entre las ramas de los cercos");
      return limite("s", o.s, "mm", "s_{máx}", `min(${o.tope}, 0.75*${o.d})`, `${A}§9.2.2`, false);
    case "caras":
      d.bloque("Separación de las horizontales de las caras");
      return limite("s", e.caras.separacion, "mm", "s_{máx}", "300", `${A}§9.3.1.1(3)`, false);
    case "anclaje":
      d.bloque("Anclaje", { nota: "Con patilla: hasta el borde y hacia arriba." });
      d.dato("fctm", "f_{ctm}", c.fctm, "N/mm²");
      d.paso("fbd", "f_{bd}", "2.25*0.7*fctm/1.5", "N/mm²", { que: "Tensión de adherencia", articulo: `${A}(8.2)` });
      d.paso("lb", "l_{b}", `${o.phi}/4*(${x.fyk}/1.15)/fbd`, "mm", { que: "Anclaje de la barra recta", articulo: `${A}(8.3)` });
      d.dato("q", "σ_{s} / f_{yd}", o.usado, "", { que: "Cuánto trabaja" });
      patillaDe(d, o.hueco / 2, o.phi);
      d.paso("m", "l_{bd}", `max(a1*lb*q, 0.3*lb, 10*${o.phi}, 100)`, "mm", { que: "Con patilla", articulo: `${A}§8.4.4` });
      d.paso("s", "l_{disp}", `${1000 * o.borde} - ${x.recubrimiento} + ${h} - 2*${x.recubrimiento}`, "mm", { que: "Lo que hay" });
      return { u: d.paso("u", "η", "m/s", "", uso) };
  }
}

/** El desarrollo de una fila; null si no lo tiene. `comprobar` recibe la fila repetida. */
export function desarrolloEncepado(x: VistaEncepado, fila: { id: string }, armado: DatosArmado | undefined, comprobar: (f: { aprovechamiento: number } | undefined) => void): DesarrolloEncepado | null {
  const f = (x.filas as readonly { id: string; aprovechamiento: number }[]).find((y) => y.id === fila.id);
  comprobar(f);
  if (x.que === "viga") return desarrolloVigaCimentacion(x.d, x.viga.b, x.viga.h, x.fck, x.viga.armado, armado, x.filas.find((y) => y.id === fila.id)!);
  const y = f as FilaEncepado;
  const o = origenDe<OrigenMicropilote | OrigenCorrido>(y);
  const dato = (): DesarrolloEncepado => ({ d: new Desarrollo().bloque(y.estado === "fail" ? "Por qué no vale" : "Un dato, no una comprobación", { nota: `${y.descripcion}.` }), u: y.estado === "fail" ? Infinity : null });
  const esMicro = (z: typeof o): z is OrigenMicropilote => !!z && ["compresion", "traccion", "horizontal", "horizontal-tubo", "horizontal-terreno", "horizontal-poca"].includes(z.que);
  if (x.que === "muro") {
    if (!o || o.que === "texto") return dato();
    const d = new Desarrollo();
    if (!esMicro(o)) return { d, ...corrido(d, o, x.e, x.datos) };
    return {
      d,
      ...micropilote(d, o, "Lo que empuja de lado el trozo de muro de cada micropilote.", (que) => {
        const R = (o as Extract<OrigenMicropilote, { que: "compresion" }>).R.valor;
        d.bloque(que === "compresion" ? "El micropilote más cargado" : "El micropilote que más tira", { nota: "Lleva el muro que tiene encima hasta la mitad de la distancia a los siguientes, con los pilares que nacen en él, y el peso del encepado." });
        d.dato("N", que === "compresion" ? "N_{Ed}" : "T_{Ed}", que === "compresion" ? R : -R, "kN");
      }),
    };
  }
  if (esMicro(o)) {
    const d = new Desarrollo();
    const { D, e, c } = x;
    const p = c.micropilotes;
    let de: DesarrolloEncepado["de"];
    const r = micropilote(d, o, "Lo que empuja de lado el pilar, entre todos, y lo que añade su par alrededor de la vertical en el más alejado.", (que) => {
      const R = (o as Extract<OrigenMicropilote, { que: "compresion" }>).R;
      const i = R.micropilote;
      const [sx, sy] = [p.reduce((s, q) => s + q.x ** 2, 0), p.reduce((s, q) => s + q.y ** 2, 0)];
      const [kx, ky] = [sx > 1e-9 ? p[i]!.x / sx : 0, sy > 1e-9 ? p[i]!.y / sy : 0];
      const v = D.porCaso!(e.h);
      const nb = v.length / 6;
      const porBase = new Float64Array(4 * nb);
      for (let k = 0; k < nb; k++) porBase.set([v[6 * k + 2]!, v[6 * k + 3]!, v[6 * k + 4]!, v[6 * k + 2]! / e.n + kx * v[6 * k + 4]! - ky * v[6 * k + 3]!], 4 * k);
      const uno = (j: number) => D.combinarEscalar!(Float64Array.from({ length: nb }, (_, k) => porBase[4 * k + j]!)).elu.find((z) => z.comb === R.comb)!;
      const [N, Mx, My, Rc] = [0, 1, 2, 3].map(uno);
      const lineal = [N!, Mx!, My!, Rc!].every((z) => z.valores.length === 1);
      const compresion = que === "compresion";
      d.bloque(compresion ? "El micropilote más cargado" : "El micropilote que más tira", { nota: "El axil del pilar se reparte entre todos, y sus momentos cargan más a los que quedan lejos del eje." });
      if (lineal) {
        d.dato("Np", "N", N!.valores[0]!, "kN", { que: "Axil del pilar" });
        if (kx) d.dato("My", "M_{y}", My!.valores[0]!, "kN·m", { que: "En la base del encepado" });
        if (ky) d.dato("Mx", "M_{x}", Mx!.valores[0]!, "kN·m", { que: "En la base del encepado" });
        if (kx) d.paso("kx", "x/Σx²", `${p[i]!.x}/${sx}`, "1/m", { que: "Por dónde está el micropilote" });
        if (ky) d.paso("ky", "y/Σy²", `${p[i]!.y}/${sy}`, "1/m");
        d.paso("Rp", "R_{pilar}", `Np/${e.n}${kx ? " + kx*My" : ""}${ky ? " - ky*Mx" : ""}`, "kN");
      } else d.dato("Rp", "R_{pilar}", compresion ? Math.max(...Rc!.valores) : Math.min(...Rc!.valores), "kN", { que: "Lo que le toca del axil y los momentos del pilar, con el signo del sismo que da el peor resultado" });
      d.dato("W", "W", c.peso, "kN", { que: "Peso del encepado y de sus tierras" });
      const g = compresion ? pesoCarga(Rc!.situacion) : pesoAlivia(Rc!.situacion);
      d.paso("N", compresion ? "N_{Ed}" : "T_{Ed}", compresion ? `Rp + ${g}*W/${e.n}` : `-(Rp + ${g}*W/${e.n})`, "kN", { que: `Con el peso, por ${String(g).replace(".", ",")}` });
      de = { comb: R.comb, n: 4, porBase, columnas: [{ j: 0, nombre: "N", unidad: "kN" }, { j: 1, nombre: "Mx", unidad: "kN·m" }, { j: 2, nombre: "My", unidad: "kN·m" }, { j: 3, nombre: "R", unidad: "kN" }], donde: "en la base del encepado; R, lo que le toca al micropilote" };
    });
    return { d, ...r, ...(de ? { de } : {}) };
  }
  if (!x.c.resultado) return dato();
  // El mayor axil del pilar en cálculo, el del módulo
  const v = x.D.porCaso!(x.e.h);
  const axil = Math.max(...x.D.combinarEscalar!(Float64Array.from({ length: v.length / 6 }, (_, k) => v[6 * k + 2]!)).elu.flatMap((z) => z.valores));
  const s = new Encepado(x, axil);
  const r = s.fila(y.id);
  return r ? { d: s.d, ...r } : dato();
}
