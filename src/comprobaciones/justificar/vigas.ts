/**
 * JU2 (`docs/fem3d/justificacion.md`): el desarrollo de las comprobaciones de un vano de viga de hormigón:
 * flexión, cortante, fisuración, flecha, el momento mínimo en los apoyos y las reglas de armado.
 *
 * Se vuelve a comprobar el vano (`comprobarVano`) y se desarrolla la fila pedida con las mismas funciones y la
 * misma entrada. El aprovechamiento del final tiene que ser el de la fila.
 */
import { getBarArea } from "../concreta/data/rebar.ts";
import { Es, getConcrete, getEpsUd, getFyd } from "../concreta/data/materials.ts";
import { COT_THETA_CORTANTE, GAMMA_S, wkMax } from "../concreta/data/factors.ts";
import { CUANTIA_MAXIMA } from "../concreta/lib/calculations/cuantiaMinima.ts";
import { crackedDeflectionFactor } from "../concreta/lib/calculations/crackedDeflection.ts";
import { calcRcShear, calcRCBeam, comprimidaSujeta, conComprimidaSujeta, fisuracionRC, pickSectionInputs } from "../concreta/lib/calculations/rcBeams.ts";
import { solveAtULU } from "../concreta/lib/calculations/rcBeamsSection.ts";
import { rcElasticModulusMPa } from "../concreta/lib/frame-core/sections.ts";
import { gruposDe, textoBarras, type ArmadoViga, type BarrasSeccion } from "../armado.ts";
import { armaduraZona, entradaModuloViga, esfuerzosZona, FLECHA_TOTAL, flechaVano, FRACCION_EMPOTRAMIENTO, geometriaViga, PARTE_EN_APOYOS, type FilaViga, type GeometriaViga } from "../comprobar/vigas.ts";
import type { DemandasVano, DemandasViga, DemandasZona, ExtremoViga, ZonaViga, FlechaVano } from "../demandas/vigas.ts";
import type { FlechaComprobada } from "../comprobar/vigas.ts";
import { desarrolloVigaMas } from "./vigasMas.ts";
import { Desarrollo, NoCuadra, type DibujoAgotamiento } from "./desarrollo.ts";

/** Lo que el módulo integra o tantea (el bloque del hormigón por franjas, la fibra neutra) frente a la fórmula cerrada. */
const NUMERICA = 3e-3;
const A = "CE Anejo 19 ";

/** Las barras de una cara, como operación: «2*113.1 + 1*201.1». */
const areas = (b: BarrasSeccion) => gruposDe(b).map((g) => `${g.n}*${getBarArea(g.diametro)}`).join(" + ");

/** El desarrollo de una fila y su demanda; null si la fila no lo tiene todavía. */
export interface DesarrolloViga {
  d: Desarrollo;
  /** El aprovechamiento al que llega; null en una fila que sólo informa. */
  u: number | null;
  /** Qué es lo que limita, en palabras. */
  limita?: string;
}

/** La sección de una zona con la tracción en una cara, y sus materiales: los datos con los que empieza todo. */
class SeccionVano {
  readonly traccion: BarrasSeccion;
  readonly compresion: BarrasSeccion;
  readonly entrada: ReturnType<typeof entradaModuloViga>;
  readonly inp: ReturnType<typeof pickSectionInputs>;
  readonly sec: ReturnType<typeof calcRCBeam>["vano"];
  readonly cara: "inf" | "sup";
  readonly d = new Desarrollo();
  constructor(g: GeometriaViga, a: ArmadoViga, z: DemandasZona, cara: "inf" | "sup") {
    this.cara = cara;
    const x = armaduraZona(a, z.zona);
    [this.traccion, this.compresion] = cara === "inf" ? [x.inferior, x.superior] : [x.superior, x.inferior];
    this.entrada = entradaModuloViga(g, a, z.zona, esfuerzosZona(z));
    this.inp = pickSectionInputs(this.entrada, cara === "inf" ? "vano" : "apoyo");
    this.sec = calcRCBeam(this.entrada)[cara === "inf" ? "vano" : "apoyo"];
  }

  /** b, h, las barras de la cara traccionada (o de las dos) y el canto útil. */
  seccion(conCompresion = false): this {
    const { d, inp } = this;
    d.bloque("Sección");
    d.dato("b", "b", inp.b, "mm", { que: "Ancho" });
    d.dato("h", "h", inp.h, "mm", { que: "Canto" });
    d.dato("r", "r", inp.cover, "mm", { que: "Recubrimiento hasta el cerco" });
    d.dato("Dw", "Ø_{w}", inp.stirrupDiam, "mm", { que: "Cercos" });
    this.traccionada();
    if (conCompresion) {
      d.paso("Asc", "A_{s}′", areas(this.compresion), "mm²", { que: `Armadura de la otra cara, ${textoBarras(this.compresion)}`, modulo: this.sec.AsComp });
      d.paso("dc", "d′", `r + Dw + ${this.diametros(this.compresion)}`, "mm", { que: "Su profundidad", modulo: inp.cover + inp.stirrupDiam + inp.barDiamComp / 2 });
    }
    return this;
  }

  private traccionada(): void {
    this.d.paso("As", "A_{s}", areas(this.traccion), "mm²", { que: `Armadura traccionada, ${textoBarras(this.traccion)}`, modulo: this.sec.As });
    this.d.paso("d", "d", `h - r - Dw - ${this.diametros(this.traccion)}`, "mm", { que: "Canto útil", modulo: this.sec.d });
  }

  /** Medio diámetro; con barras de dos diámetros, la media con el peso de su área. */
  private diametros(b: BarrasSeccion): string {
    const g = gruposDe(b);
    if (g.length === 1) return `${g[0]!.diametro}/2`;
    return `(${g.map((x) => `${x.n}*${getBarArea(x.diametro)}*${x.diametro}/2`).join(" + ")})/(${areas(b)})`;
  }

  hormigon(): this {
    const m = getConcrete(this.inp.fck);
    this.d.dato("fcd", "f_{cd}", m.fcd, "N/mm²", { que: `Hormigón de f_{ck} = ${this.inp.fck} N/mm², con γ_{c} = 1,5`, ...(Math.abs(m.fcd - this.inp.fck / 1.5) > 1e-9 ? { nota: "Con un decimal, el de la tabla de hormigones del programa." } : {}) });
    return this;
  }

  acero(): this {
    this.d.dato("fyk", "f_{yk}", this.inp.fyk, "N/mm²", { que: "Acero de las armaduras" });
    this.d.dato("gs", "γ_{s}", GAMMA_S);
    this.d.paso("fyd", "f_{yd}", "fyk/gs", "N/mm²", { modulo: getFyd(this.inp.fyk) });
    return this;
  }

  /** El momento que agota la sección, por equilibrio (CE Anejo 19 §6.1). Deja `MRd`; devuelve qué limita. */
  agotamiento(): string {
    const { d, inp } = this;
    const m = getConcrete(inp.fck);
    const r = solveAtULU(conComprimidaSujeta(inp), m);
    const fyd = getFyd(inp.fyk);
    const porAcero = r.epsilon_s_tens >= getEpsUd(inp.fyk) - 1e-9;
    d.bloque("Materiales");
    this.hormigon().acero();
    d.dato("Es", "E_{s}", Es, "N/mm²");
    d.bloque("Agotamiento a flexión", { nota: "Las secciones se mantienen planas y el hormigón no tracciona. La fibra neutra es la que equilibra las fuerzas; se busca por tanteo y aquí se comprueba." });
    d.dato("x", "x", r.x, "mm", { que: "Profundidad de la fibra neutra", articulo: `${A}§6.1` });
    if (porAcero) {
      d.dato("es", "ε_{s}", r.epsilon_s_tens, "", { que: "Alargamiento del acero traccionado: su límite, el 10 ‰" });
      d.paso("ec", "ε_{c}", "es*x/(d - x)", "", { que: "Acortamiento del hormigón en su cara", modulo: -r.epsilon_top });
    } else {
      d.dato("ec", "ε_{c}", -r.epsilon_top, "", { que: `Acortamiento del hormigón en su cara: su límite, el ${String(Number((1000 * m.eps_cu).toFixed(2))).replace(".", ",")} ‰` });
      d.paso("es", "ε_{s}", "ec*(d - x)/x", "", { que: "Alargamiento del acero traccionado", modulo: r.epsilon_s_tens });
    }
    d.paso("ss", "σ_{s}", "min(Es*es, fyd)", "N/mm²", { que: Es * r.epsilon_s_tens >= fyd ? "Tensión del acero: ha plastificado" : "Tensión del acero: no llega a plastificar", modulo: r.sigma_s_tens });
    d.paso("Fs", "F_{s}", "As*ss/1000", "kN", { que: "Tracción del acero", modulo: r.F_s_tens });
    d.dato("ec2", "ε_{c2}", m.eps_c2, "", { que: "Donde acaba la parábola del hormigón", articulo: `${A}§3.1.7` });
    if (m.n === 2) {
      const pleno = -r.epsilon_top >= m.eps_c2;
      d.paso("k", "k", "ec/ec2", "", { que: "Deformación relativa" });
      d.paso("Fc", "F_{c}", pleno ? "fcd*b*x*(3*k - 1)/(3*k)/1000" : "fcd*b*x*k*(3 - k)/3/1000", "kN", { que: "Compresión del hormigón, con el diagrama parábola-rectángulo", modulo: -r.F_concrete, tolerancia: NUMERICA });
      d.paso("zc", "z_{c}", pleno ? "x*(6*k^2 - 4*k + 1)/(4*k*(3*k - 1))" : "x*(4 - k)/(4*(3 - k))", "mm", { que: "Su profundidad", modulo: r.z_concrete, tolerancia: NUMERICA });
    } else {
      d.dato("Fc", "F_{c}", -r.F_concrete, "kN", { que: "Compresión del hormigón, con el diagrama parábola-rectángulo", nota: "Integrada por franjas: con este hormigón el exponente de la parábola no es 2." });
      d.dato("zc", "z_{c}", r.z_concrete, "mm", { que: "Su profundidad" });
    }
    const sujeta = comprimidaSujeta(inp);
    const conAs = this.sec.AsComp > 0 && sujeta;
    if (conAs) {
      const e = -r.epsilon_s_comp;
      d.paso("esc", "ε_{s}′", "ec*(x - dc)/x", "", { que: e >= 0 ? "Acortamiento del acero de la otra cara" : "El acero de la otra cara también tracciona", modulo: e, tolerancia: 1e-5 });
      d.paso("ssc", "σ_{s}′", Math.abs(e) * Es <= fyd ? "Es*esc" : e > 0 ? "fyd" : "-fyd", "N/mm²", { modulo: -r.sigma_s_comp, tolerancia: 1e-5 });
      d.paso("Fsc", "F_{s}′", "Asc*ssc/1000", "kN", { modulo: -r.F_s_comp });
    } else d.dato("Fsc", "F_{s}′", 0, "kN", sujeta ? {} : { que: `Las barras de la otra cara no cuentan: los cercos, cada ${inp.stirrupSpacing} mm, no las sujetan (haría falta ${15 * inp.barDiamComp} mm)`, articulo: `${A}§9.2.1.2(3)` });
    // El tanteo se para a 0,01 kN de equilibrio
    d.paso("SF", "C", "Fc + Fsc", "kN", { que: "Compresión total: equilibra a F_{s}", tolerancia: NUMERICA });
    const resto = Math.abs(d.valor("SF") - d.valor("Fs"));
    if (resto > 0.02) throw new NoCuadra(`las fuerzas de la sección no se equilibran: ${d.valor("SF")} y ${d.valor("Fs")} kN`);
    d.paso("MRd", "M_{Rd}", "(Fc*(d - zc) + Fsc*(d - dc))/1000", "kN·m", { que: "Momento de las fuerzas respecto al acero traccionado", articulo: `${A}§6.1`, modulo: r.M_kNm, tolerancia: NUMERICA });
    const dibujo: DibujoAgotamiento = {
      tipo: "agotamiento",
      b: inp.b,
      h: inp.h,
      traccion: this.cara === "inf" ? "inferior" : "superior",
      d: r.d,
      dComp: r.r_s,
      x: r.x,
      barras: { traccion: gruposDe(this.traccion).map((g) => ({ n: g.n, diametro: g.diametro })), compresion: gruposDe(this.compresion).map((g) => ({ n: g.n, diametro: g.diametro })) },
      epsC: -1000 * r.epsilon_top,
      epsS: 1000 * r.epsilon_s_tens,
      Fc: -r.F_concrete,
      zc: r.z_concrete,
      Fs: r.F_s_tens,
      Fsc: -r.F_s_comp,
    };
    d.bloques[d.bloques.length - 1]!.dibujo = dibujo;
    return porAcero ? "el alargamiento del acero (10 ‰)" : "el aplastamiento del hormigón";
  }

  /** z, los cercos y las dos ramas del cortante (CE Anejo 19 §6.2.3). Deja `VRds`, `VRdmax` y `VRd`. */
  cortante(): string {
    const { d, inp } = this;
    this.seccion();
    d.bloque("Materiales");
    this.hormigon().acero();
    d.bloque("Cortante con cercos", { nota: "El hormigón fisurado forma bielas comprimidas y los cercos las cosen. Manda la menor de las dos resistencias." });
    const Asw = (inp.stirrupLegs * getBarArea(inp.stirrupDiam)) / inp.stirrupSpacing;
    const r = calcRcShear({ b: inp.b, d: this.sec.d, fck: inp.fck, fcd: getConcrete(inp.fck).fcd, fyd: getFyd(inp.fyk), As: this.sec.As, Asw, hasStirrups: true, sigmaCp: 0 });
    d.paso("z", "z", "0.9*d", "mm", { que: "Brazo mecánico", articulo: `${A}§6.2.3(1)` });
    d.dato("cot", "cot θ", COT_THETA_CORTANTE, "", { que: "Inclinación de las bielas: la mayor que admite el Código", articulo: `${A}§6.2.3(2)` });
    d.dato("s", "s", inp.stirrupSpacing, "mm", { que: "Separación de los cercos" });
    d.paso("Asw", "A_{sw}", `${inp.stirrupLegs}*${getBarArea(inp.stirrupDiam)}`, "mm²", { que: `Un cerco, ${inp.stirrupLegs === 1 ? "una rama" : `${inp.stirrupLegs} ramas`} de Ø${inp.stirrupDiam}` });
    d.paso("VRds", "V_{Rd,s}", "Asw/s*z*fyd*cot/1000", "kN", { que: "Lo que aguantan los cercos", articulo: `${A}(6.8)`, modulo: r.VRds });
    d.dato("fck", "f_{ck}", inp.fck, "N/mm²");
    d.paso("nu1", "ν_{1}", "0.6*(1 - fck/250)", "", { que: "Reducción del hormigón fisurado", articulo: `${A}(6.6)`, modulo: r.nu1 });
    d.paso("VRdmax", "V_{Rd,máx}", "nu1*fcd*b*z/(cot + 1/cot)/1000", "kN", { que: "Lo que aguantan las bielas", articulo: `${A}(6.9)`, modulo: r.VRdmax });
    d.paso("VRd", "V_{Rd}", "min(VRds, VRdmax)", "kN", { modulo: r.VRd });
    return r.VRds <= r.VRdmax ? "los cercos" : "las bielas del hormigón";
  }
}

/** La demanda de una fila de una zona: el punto de la envolvente con el que se ha comprobado. */
export function demandaDeFila(v: DemandasVano, f: FilaViga): { zona: DemandasZona; cara: "inf" | "sup"; que: string; punto: ExtremoViga | null } | null {
  const zona = v.zonas.find((z) => z.zona === f.zona);
  if (!zona) return null;
  const resto = f.id.slice(f.id.indexOf("/") + 1);
  const m = /^(inf|sup)-(.*)$/.exec(resto);
  const que = m ? m[2]! : resto;
  const cara = m ? (m[1] as "inf" | "sup") : zona.cortante.esfuerzos[4]! >= 0 ? "inf" : "sup";
  if (que === "bending") return { zona, cara, que, punto: cara === "inf" ? zona.positivo : zona.negativo };
  if (que === "cracking") return { zona, cara, que, punto: cara === "inf" ? zona.cpPositivo : zona.cpNegativo };
  if (que === "shear" || que === "shear-max") return { zona, cara, que, punto: zona.cortante };
  if (que === "torsion-compatibilidad") return { zona, cara, que, punto: zona.torsion };
  // Las que juntan varios esfuerzos: el punto de la zona con la combinación y la estación de la fila
  const i = zona.interaccion;
  const todos = [zona.positivo, zona.negativo, zona.cortante, zona.torsion, ...(i ? [...i.inferior, ...i.superior, ...i.acero, ...i.lateral, ...i.cortantes] : [])];
  return { zona, cara, que, punto: f.comb === undefined ? null : (todos.find((x) => x.comb === f.comb && x.s === f.s && x.esfuerzos.length === 6) ?? null) };
}

/** Los esfuerzos que cuentan en una fila (componentes de [N, Vy, Vz, T, My, Mz]). */
export function columnasDeFila(que: string, axilSinValor: boolean): number[] {
  const N = axilSinValor ? [] : [0];
  if (que === "bending" || que === "cracking") return [4];
  if (que === "shear" || que === "shear-max") return [2];
  if (que === "traccion") return [0];
  if (que === "flexotraccion") return [0, 4];
  if (que === "esviada") return [...N, 4, 5];
  if (que === "cortante-lateral-biela") return [1];
  if (que === "cortante-esviado") return [...N, 1, 2];
  if (que === "torsion-compatibilidad") return [3];
  if (que.startsWith("torsion")) return [2, 3, 4];
  return [];
}

/** El desarrollo de una fila de un vano; null si todavía no lo tiene. */
export function desarrolloViga(dv: DemandasViga, v: DemandasVano, a: ArmadoViga, f: FilaViga): DesarrolloViga | null {
  const g = geometriaViga(dv);
  if ("motivo" in g) return null;
  if (f.id === "flecha-total" || f.id === "flecha-activa") return flecha(g, a, v, f.id);
  if (f.id === "inf-apoyos") return enApoyos(a);
  const x = demandaDeFila(v, f);
  if (!x) return desarrolloVigaMas(g, v, a, f);
  const s = new SeccionVano(g, a, x.zona, x.cara);
  const { d, inp } = s;
  const m = getConcrete(inp.fck);
  switch (x.que) {
    case "bending": {
      s.seccion(true);
      const limita = s.agotamiento();
      d.bloque("Comparación");
      d.dato("MEd", "M_{Ed}", inp.Md, "kN·m", { que: "Momento solicitado" });
      return { d, u: d.paso("u", "η", "MEd/MRd", "", { que: "Aprovechamiento" }), limita };
    }
    case "empotramiento": {
      const emp = x.zona.zona === "inicio" ? v.empotramiento[0] : v.empotramiento[1];
      if (!emp) return null;
      s.seccion(true);
      const limita = s.agotamiento();
      d.bloque("Comparación");
      d.dato("Memp", "M_{emp}", -emp.valor, "kN·m", { que: "Momento del vano con sus dos extremos empotrados", nota: `De la ley de momentos del vano entre las caras de sus apoyos, en ${emp.comb}.` });
      d.paso("MEd", "M_{mín}", `${FRACCION_EMPOTRAMIENTO}*Memp`, "kN·m", { que: "Lo menos que tiene que aguantar la cara del apoyo", articulo: `${A}§5.3.2.2(3)` });
      return { d, u: d.paso("u", "η", "MEd/MRd", "", { que: "Aprovechamiento" }), limita };
    }
    case "shear":
    case "shear-max": {
      if (!(inp.stirrupSpacing > 0)) return null;
      const limita = s.cortante();
      d.bloque("Comparación");
      d.dato("VEd", "V_{Ed}", inp.VEd, "kN", { que: "Cortante solicitado" });
      return x.que === "shear" ? { d, u: d.paso("u", "η", "VEd/VRd", "", { que: "Aprovechamiento" }), limita } : { d, u: d.paso("u", "η", "VEd/VRdmax", "", { que: "Aprovechamiento" }) };
    }
    case "cracking":
      return { d, u: fisuracion(s) };
    case "as-min": {
      s.seccion();
      d.bloque("Materiales");
      s.acero();
      d.dato("fctm", "f_{ctm}", m.fctm, "N/mm²", { que: "Resistencia media a tracción del hormigón" });
      d.bloque("Armadura mínima", { nota: "La que aguanta el momento que fisura la sección, para que no rompa sin avisar." });
      d.paso("W", "W", "b*h^2/6", "mm³", { que: "Módulo resistente de la sección bruta" });
      d.paso("ffl", "f_{ctm,fl}", "max((1.6 - h/1000)*fctm, fctm)", "N/mm²", { que: "Resistencia a flexotracción", articulo: `${A}(3.23)` });
      d.paso("Amin", "A_{s,mín}", "W/(0.8*h)*ffl/fyd", "mm²", { articulo: `${A}(9.1)` });
      return { d, u: d.paso("u", "η", "Amin/As", "", { que: "Aprovechamiento" }) };
    }
    case "as-max": {
      d.bloque("Armadura máxima");
      d.dato("b", "b", inp.b, "mm");
      d.dato("h", "h", inp.h, "mm");
      const mayor = s.sec.As >= s.sec.AsComp ? s.traccion : s.compresion;
      d.paso("As", "A_{s}", areas(mayor), "mm²", { que: `La cara con más acero, ${textoBarras(mayor)}`, modulo: Math.max(s.sec.As, s.sec.AsComp) });
      d.paso("Amax", "A_{s,máx}", `${CUANTIA_MAXIMA}*b*h`, "mm²", { articulo: `${A}§9.2.1.1(3)` });
      return { d, u: d.paso("u", "η", "As/Amax", "", { que: "Aprovechamiento" }) };
    }
    case "rho-w-min": {
      if (!(inp.stirrupSpacing > 0)) return null;
      d.bloque("Cuantía mínima de cercos");
      d.dato("b", "b", inp.b, "mm");
      d.dato("s", "s", inp.stirrupSpacing, "mm", { que: "Separación de los cercos" });
      d.paso("Asw", "A_{sw}", `${inp.stirrupLegs}*${getBarArea(inp.stirrupDiam)}`, "mm²", { que: `Ø${inp.stirrupDiam}, ${inp.stirrupLegs === 1 ? "una rama" : `${inp.stirrupLegs} ramas`}` });
      d.dato("fck", "f_{ck}", inp.fck, "N/mm²");
      d.dato("fyk", "f_{yk}", inp.fyk, "N/mm²");
      d.paso("rw", "ρ_{w}", "Asw/(s*b)", "", { articulo: `${A}(9.4)` });
      d.paso("rmin", "ρ_{w,mín}", "0.08*sqrt(fck)/fyk", "", { articulo: `${A}§9.2.2(5)` });
      return { d, u: d.paso("u", "η", "rmin/rw", "", { que: "Aprovechamiento" }) };
    }
    case "stirrup-spacing-max":
    case "stirrup-legs-spacing": {
      s.seccion();
      if (x.que === "stirrup-spacing-max") {
        d.bloque("Separación de los cercos");
        d.dato("s", "s", inp.stirrupSpacing, "mm");
        d.paso("smax", "s_{máx}", "min(0.75*d, 300)", "mm", { articulo: `${A}§9.2.2(6)` });
      } else {
        d.bloque("Separación entre ramas, a lo ancho");
        d.paso("s", "s_{t}", `(b - 2*r - 2*Dw)/${inp.stirrupLegs - 1}`, "mm", { que: `Con ${inp.stirrupLegs} ramas` });
        d.paso("smax", "s_{t,máx}", "min(0.75*d, 600)", "mm", { articulo: `${A}§9.2.2(8)` });
      }
      return { d, u: d.paso("u", "η", "s/smax", "", { que: "Aprovechamiento" }) };
    }
    case "bar-spacing": {
      const grupos = gruposDe(s.traccion);
      const n = grupos.reduce((t, y) => t + y.n, 0);
      if (n < 2) {
        d.bloque("Separación entre barras");
        return { d, u: d.dato("u", "η", 0, "", { que: "Hay una sola barra: no hay separación que mirar" }) };
      }
      d.bloque("Separación libre entre las barras");
      d.dato("b", "b", inp.b, "mm");
      d.dato("r", "r", inp.cover, "mm", { que: "Recubrimiento hasta el cerco" });
      d.dato("Dw", "Ø_{w}", inp.stirrupDiam, "mm", { que: "Cercos" });
      const s_ = d.paso("s", "s", `(b - 2*r - 2*Dw - (${grupos.map((y) => `${y.n}*${y.diametro}`).join(" + ")}))/${n - 1}`, "mm", { que: `Entre ${textoBarras(s.traccion)}` });
      const min = d.paso("smin", "s_{mín}", `max(${Math.max(...grupos.map((y) => y.diametro))}, 20 + 5)`, "mm", { que: "Una barra, o el árido (20 mm) y 5 mm más", articulo: `${A}§8.2` });
      d.dato("h", "h", inp.h, "mm");
      d.paso("smax", "s_{máx}", "min(300, 3*h)", "mm");
      return { d, u: s_ < min ? d.paso("u", "η", "smin/s", "", { que: "Aprovechamiento" }) : d.paso("u", "η", "s/smax", "", { que: "Aprovechamiento" }) };
    }
    case "bending-over":
      s.seccion(true);
      s.agotamiento();
      d.bloque("Hasta dónde plastifica el acero");
      d.paso("xl", "x_{lím}", `${m.eps_cu}/(${m.eps_cu} + fyd/Es)*d`, "mm", { que: "Con una fibra neutra más baja, el acero no llega a plastificar" });
      return { d, u: d.paso("u", "η", "x/xl", "", { que: "Por encima de 1, sobrearmada" }) };
    case "bar-spacing-impossible": {
      const grupos = gruposDe(s.traccion);
      d.bloque("Las barras no caben en la sección");
      d.dato("b", "b", inp.b, "mm");
      d.dato("r", "r", inp.cover, "mm", { que: "Recubrimiento hasta el cerco" });
      d.dato("Dw", "Ø_{w}", inp.stirrupDiam, "mm", { que: "Cercos" });
      d.paso("s", "s", `b - 2*r - 2*Dw - (${grupos.map((y) => `${y.n}*${y.diametro}`).join(" + ")})`, "mm", { que: `Lo que queda libre con ${textoBarras(s.traccion)} en una capa` });
      return { d, u: Infinity };
    }
    default:
      return desarrolloVigaMas(g, v, a, f);
  }
}

/** El ancho de fisura (CE Anejo 19 §7.3.4); con barras de dos diámetros, con el equivalente y todas ellas (CO2-m). */
function fisuracion(s: SeccionVano): number {
  const { d, sec } = s;
  const grupos = gruposDe(s.traccion);
  const n = grupos.reduce((t, x) => t + x.n, 0);
  const eq = grupos.reduce((t, x) => t + x.n * x.diametro ** 2, 0) / grupos.reduce((t, x) => t + x.n * x.diametro, 0);
  const inp = grupos.length > 1 ? { ...s.inp, nBars: n, barDiam: eq } : s.inp;
  const m = getConcrete(inp.fck);
  const r = fisuracionRC(inp, sec.As, sec.d);
  const limite = () => d.dato("wmax", "w_{máx}", wkMax[inp.exposureClass] ?? 0.3, "mm", { que: `Clase de exposición ${inp.exposureClass}`, articulo: `${A}tabla 7.1` });
  if (!(inp.Ms > 0)) {
    d.bloque("Ancho de fisura", { nota: "En la combinación casi permanente esta cara no tracciona: no hay fisura que medir." });
    d.dato("wk", "w_{k}", r.wk, "mm");
    limite();
    return d.paso("u", "η", "wk/wmax", "", { que: "Aprovechamiento" });
  }
  s.seccion();
  d.bloque("Materiales");
  d.dato("fctm", "f_{ctm}", m.fctm, "N/mm²", { que: `Tracción media del hormigón de f_{ck} = ${inp.fck} N/mm²` });
  d.dato("Ecm", "E_{cm}", m.Ecm * 1000, "N/mm²");
  d.dato("Es", "E_{s}", Es, "N/mm²");
  d.paso("n", "n", "Es/Ecm", "", { que: "Coeficiente de equivalencia", modulo: r.n });
  d.bloque("Tensión del acero en servicio", { nota: "Con la sección fisurada: el hormigón sólo trabaja a compresión." });
  d.dato("Ms", "M_{cp}", inp.Ms, "kN·m", { que: "Momento en la combinación casi permanente" });
  d.paso("x", "x", "(sqrt((n*As)^2 + 2*b*n*As*d) - n*As)/b", "mm", { que: "Fibra neutra", modulo: r.xCr });
  d.paso("I", "I_{f}", "b*x^3/3 + n*As*(d - x)^2", "mm⁴", { que: "Inercia de la sección fisurada", modulo: r.Icr });
  d.paso("ss", "σ_{s}", "n*Ms*1000000*(d - x)/I", "N/mm²", { modulo: r.sigmaS });
  d.bloque("Separación entre fisuras");
  d.paso("hc", "h_{c,ef}", "min(2.5*(h - d), (h - x)/3, h/2)", "mm", { que: "Altura de hormigón que tracciona con las barras", articulo: `${A}§7.3.2(3)`, modulo: r.hcEf });
  d.paso("re", "ρ_{p,ef}", "As/(b*hc)", "", { articulo: `${A}(7.10)`, modulo: r.rhoEff });
  d.paso("c", "c", "r + Dw", "mm", { que: "Recubrimiento de las barras", modulo: r.cLong });
  if (grupos.length > 1) d.paso("phi", "Ø_{eq}", `(${grupos.map((x) => `${x.n}*${x.diametro}^2`).join(" + ")})/(${grupos.map((x) => `${x.n}*${x.diametro}`).join(" + ")})`, "mm", { que: "Diámetro equivalente de la mezcla", articulo: `${A}(7.12)`, modulo: eq });
  else d.dato("phi", "Ø", inp.barDiam, "mm");
  if (n > 1) d.paso("ej", "s_{ejes}", `(b - 2*c - phi)/${n - 1}`, "mm", { que: "Separación entre ejes de barras", modulo: r.ejes });
  if (r.srLargo) d.paso("sr", "s_{r,máx}", "1.3*(h - x)", "mm", { que: n > 1 ? "Las barras están a más de 5·(c + Ø / 2)" : "Una sola barra", articulo: `${A}(7.14)`, modulo: r.srMax });
  else d.paso("sr", "s_{r,máx}", "3.4*c + 0.425*0.8*0.5*phi/re", "mm", { articulo: `${A}(7.11)`, modulo: r.srMax });
  d.bloque("Ancho de fisura");
  d.paso("e", "ε_{sm} − ε_{cm}", "max((ss - 0.4*fctm/re*(1 + n*re))/Es, 0.6*ss/Es)", "", { que: "Lo que se alarga el acero más que el hormigón", articulo: `${A}(7.9)`, modulo: r.epsDif });
  d.paso("wk", "w_{k}", "sr*e", "mm", { articulo: `${A}(7.8)`, modulo: r.wk });
  limite();
  return d.paso("u", "η", "wk/wmax", "", { que: "Aprovechamiento" });
}

/** Los factores de la flecha elástica (CE Anejo 19 §7.4.3) y la comparación con su límite. */
function flecha(g: GeometriaViga, a: ArmadoViga, v: DemandasVano, id: "flecha-total" | "flecha-activa"): DesarrolloViga | null {
  const f = v.flecha;
  const r = flechaVano(g, a, v);
  if (!f || !r) return null;
  const zona: ZonaViga = f.voladizo === "fin" ? "inicio" : f.voladizo === "inicio" ? "fin" : "centro";
  const cara = f.voladizo ? "sup" : "inf";
  const z = v.zonas.find((x) => x.zona === zona);
  if (!z) return null;
  const s = new SeccionVano(g, a, z, cara);
  const d = s.d;
  s.seccion();
  const activa = id === "flecha-activa";
  const u = flechaFisurada(d, { b: g.b, h: g.h, fck: g.fck, As: s.sec.As, d: s.sec.d }, f, r, a.phiEf, activa, activa ? a.flechaActiva : FLECHA_TOTAL);
  return u === null ? null : { d, u };
}

/** La flecha elástica con la sección fisurada y la fluencia, frente a su límite, de una sección ya dada (`b`, `h`, `As` y `d`); null si no se puede leer. */
export function flechaFisurada(d: Desarrollo, g: { b: number; h: number; fck: number; As: number; d: number }, f: FlechaVano, r: FlechaComprobada, phiEf: number, activa: boolean, den: number): number | null {
  if (!Number.isFinite((activa ? r.activa : r.total).valor)) return null;
  d.bloque("Materiales");
  d.dato("fctm", "f_{ctm}", getConcrete(g.fck).fctm, "N/mm²", { que: `Tracción media del hormigón de f_{ck} = ${g.fck} N/mm²` });
  d.dato("Ec", "E_{cm}", rcElasticModulusMPa(g.fck), "N/mm²", { que: "El del cálculo" });
  d.dato("Es", "E_{s}", Es, "N/mm²");
  d.paso("Mcr", "M_{f}", "fctm*b*h^2/6/1000000", "kN·m", { que: "Momento que fisura la sección" });
  const mayor = (l: readonly { momento: number }[]) => l.reduce((m, x) => Math.max(m, x.momento), 0);
  /** El factor de la flecha elástica: la mezcla de la sección sin fisurar y la fisurada. */
  const factor = (titulo: string, suf: string, M: number, phi: number, k: number, que: string) => {
    const c = crackedDeflectionFactor({ b: g.b, h: g.h, fck: g.fck, As: g.As, d: g.d, Mcp: M, phiEf: phi });
    if (Math.abs(c.k - k) > 1e-9 * k) throw new NoCuadra(`el factor de la flecha da ${c.k} y la comprobación, ${k}`);
    d.bloque(titulo);
    d.dato(`M${suf}`, `M_{${suf}}`, M, "kN·m", { que });
    d.dato(`f${suf}`, "φ_{ef}", phi, "", { que: phi ? "Fluencia" : "Fluencia: ninguna, es instantánea" });
    if (c.zeta === 0) return void d.paso(`k${suf}`, `k_{${suf}}`, `1 + f${suf}`, "", { que: `No fisura: M_{${suf}} ≤ M_{f}`, modulo: k });
    d.paso(`n${suf}`, "n", `Es*(1 + f${suf})/Ec`, "", { que: "Coeficiente de equivalencia, con la fluencia" });
    d.paso(`x${suf}`, "x", `(sqrt((n${suf}*As)^2 + 2*b*n${suf}*As*d) - n${suf}*As)/b`, "mm", { que: "Fibra neutra de la sección fisurada" });
    d.paso(`I${suf}`, "I_{f}", `b*x${suf}^3/3 + n${suf}*As*(d - x${suf})^2`, "mm⁴", { que: "Inercia de la sección fisurada" });
    d.paso(`g${suf}`, "ζ", `1 - 0.5*(Mcr/M${suf})^2`, "", { que: "Cuánto cuenta la sección fisurada", articulo: `${A}(7.19)`, modulo: c.zeta });
    d.paso(`k${suf}`, `k_{${suf}}`, `(1 + f${suf})*(g${suf}*b*h^3/12/I${suf} + 1 - g${suf})`, "", { que: "Por lo que se multiplica la flecha elástica", articulo: `${A}(7.18)`, modulo: k });
  };
  factor(!activa ? "Fisuración y fluencia" : "A plazo infinito: fisuración y fluencia", "dif", mayor(f.cuasipermanente), Math.max(0, phiEf), r.kDiferida, "El mayor momento del vano en las casi permanentes");
  if (activa) {
    factor("Instantánea: sólo la fisuración", "inst", mayor(f.caracteristica), 0, r.kInstantanea, "El mayor momento del vano en las características");
    if (f.pesoPropio) factor("Instantánea del peso propio", "pp", f.pesoPropio.momento, 0, r.kPesoPropio, "El mayor momento del vano con el peso propio solo");
  }
  return compararFlecha(d, f, r, activa, den);
}

/** La flecha del cálculo por sus factores (`kdif`, `kinst`, `kpp`, ya dados) frente a la admisible; null si no se puede leer. */
export function compararFlecha(d: Desarrollo, f: FlechaVano, r: FlechaComprobada, activa: boolean, den: number): number | null {
  const res = activa ? r.activa : r.total;
  const j = f.s.indexOf(res.s);
  d.bloque("Flecha", { nota: `En s = ${String(Number(res.s.toFixed(2))).replace(".", ",")} m, ${f.voladizo ? "respecto a su apoyo" : "respecto a la recta entre las caras de los apoyos"}.` });
  if (!activa) {
    const cp = f.cuasipermanente.find((x) => x.comb === res.comb);
    if (!cp) return null;
    d.dato("dcp", "δ_{cp}", 1000 * cp.relativa[j]!, "mm", { que: "Flecha elástica del cálculo, casi permanente" });
    d.paso("def", "δ", "abs(kdif*dcp)", "mm", { modulo: 1000 * res.valor, ruido: 1e-9 });
  } else {
    const c = f.caracteristica.find((x) => x.comb === res.comb);
    if (!c) return null;
    const pp = f.pesoPropio?.relativa[j] ?? 0;
    // La casi permanente que, con esa característica, da la mayor
    const total = (cp: number) => Math.abs(r.kDiferida * cp + r.kInstantanea * (c.relativa[j]! - cp) - (pp === 0 ? 0 : r.kPesoPropio * pp));
    const cp = f.cuasipermanente.reduce((m, x) => (total(x.relativa[j]!) > total(m.relativa[j]!) ? x : m));
    d.dato("dcp", "δ_{cp}", 1000 * cp.relativa[j]!, "mm", { que: `Flecha elástica casi permanente (${cp.comb})` });
    d.dato("dc", "δ_{c}", 1000 * c.relativa[j]!, "mm", { que: `Flecha elástica característica (${c.comb})` });
    if (f.pesoPropio) d.dato("dpp", "δ_{pp}", 1000 * pp, "mm", { que: "Flecha elástica del peso propio: ya estaba al levantar la tabiquería" });
    d.paso("def", "δ", `abs(kdif*dcp + kinst*(dc - dcp)${f.pesoPropio ? " - kpp*dpp" : ""})`, "mm", { que: "Lo que baja después", modulo: 1000 * res.valor, ruido: 1e-9 });
  }
  d.dato("L", "L", 1000 * f.luz, "mm", { que: f.voladizo ? "El doble del vuelo" : "Luz entre las caras de los apoyos", ...(f.voladizo ? { articulo: "CTE DB-SE 4.3.3.1(4)" } : {}) });
  d.paso("adm", "δ_{adm}", `L/${den}`, "mm", { articulo: activa ? "CTE DB-SE 4.3.3.1(1)" : "CTE DB-SE 4.3.3.1(3)" });
  return d.paso("u", "η", "def/adm", "", { que: "Aprovechamiento" });
}

function enApoyos(a: ArmadoViga): DesarrolloViga | null {
  if (!a.refuerzoInferior) return null;
  const d = new Desarrollo();
  d.bloque("Armadura inferior que llega a los apoyos");
  d.paso("Al", "A_{s,apoyo}", areas(a.inferior), "mm²", { que: `Las corridas, ${textoBarras(a.inferior)}` });
  d.paso("Ac", "A_{s,vano}", `Al + ${areas(a.refuerzoInferior)}`, "mm²", { que: `Con el refuerzo del centro, ${textoBarras(a.refuerzoInferior)}` });
  d.paso("Am", "A_{s,mín}", `${PARTE_EN_APOYOS}*Ac`, "mm²", { articulo: `${A}§9.2.1.4(1)` });
  return { d, u: d.paso("u", "η", "Am/Al", "", { que: "Aprovechamiento" }) };
}

