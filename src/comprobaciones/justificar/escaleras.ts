/**
 * JU5 (`docs/fem3d/justificacion.md` §10): el desarrollo de las comprobaciones de una escalera. Su losa va con el de las
 * losas macizas, la viga del rellano con el de las vigas y el murete con el de los muros de fábrica; lo suyo es el
 * reparto, la flecha y lo que tiraría si los forjados la sujetasen.
 */
import type { EscaleraCalculada } from "../../compilador/escaleras.ts";
import { cortante, momento, type VigaQuebrada } from "../../compilador/vigaQuebrada.ts";
import { areaCada } from "../comprobar/chapas.ts";
import { CUANTIA_REPARTO, type FilaEscalera, type OrigenEscalera } from "../escaleras.ts";
import type { BarrasCada } from "../armado.ts";
import type { FilaFabrica, OrigenFabrica } from "../fabrica/comprobar.ts";
import { rcElasticModulusMPa } from "../concreta/lib/frame-core/sections.ts";
import { pandeoTramo, type OrigenSismoEscalera } from "../escalerasSismo.ts";
import { getConcrete, getFyd } from "../concreta/data/materials.ts";
import { origenDe } from "../origenFila.ts";
import { Desarrollo, NoCuadra } from "./desarrollo.ts";
import { bloqueAgotamiento } from "./seccionAgotada.ts";
import { desarrolloFabrica } from "./fabrica.ts";
import { desarrolloLosa, type DesarrolloLosa } from "./losas.ts";
import { desarrolloViga, flechaFisurada } from "./vigas.ts";

const A = "CE Anejo 19 ";
const uso = { que: "Aprovechamiento" };

/** De dónde sale lo que se le pide a una fila: su valor en cada caso de la escalera (peso propio, cargas muertas y uso). */
export interface PorCasoEscalera {
  nombre: string;
  unidad: string;
  valores: number[];
  donde: string;
  /** Lo que se ha comprobado, para ver que es eso lo que suma. */
  total: number;
}

const metros = (x: number) => `${x.toFixed(2).replace(".", ",")} m`;
const CASOS = [0, 1, 2];

function enViga(v: VigaQuebrada, x: number, corte: boolean, total: number, donde: string, porMetro: boolean): PorCasoEscalera {
  const m = porMetro ? "/m" : "";
  if (!corte) return { nombre: "M", unidad: `kN·m${m}`, valores: CASOS.map((k) => momento(v, k, x)), donde, total };
  // A los dos lados de un apoyo el cortante es otro: el que se ha comprobado es el mayor
  const lados = (["izquierda", "derecha"] as const).map((l) => CASOS.map((k) => cortante(v, k, x, l)));
  const pesa = (y: number[]) => Math.abs(y.reduce((a, b) => a + b, 0));
  return { nombre: "V", unidad: `kN${m}`, valores: pesa(lados[0]!) > pesa(lados[1]!) ? lados[0]! : lados[1]!, donde, total };
}

/** Lo que da cada caso en la sección de una fila; null si no sale de los esfuerzos de una sección. */
export function porCasoEscalera(e: EscaleraCalculada, fila: FilaEscalera, y: DesarrolloEscalera): PorCasoEscalera | null {
  if (y.porCaso?.length) {
    const o = origenDe<OrigenFabrica>(fila);
    return o?.que === "compresion" ? { nombre: "N", unidad: "kN/m", valores: [...y.porCaso], donde: `en el murete, bajo ${fila.planta}`, total: o.N } : null;
  }
  if (y.de) {
    const { estacion: s, que } = y.de;
    const [planta, id] = s.franja.split(":");
    const v = e.pisos.find((p) => p.arriba === planta)?.franjas.find((f) => f.id === id)?.viga;
    if (!v) return null;
    const corte = que === "cortante";
    return enViga(v, s.s, corte, corte ? (s.cortante ?? 0) : y.cara === "superior" ? s.superior : s.inferior, `${id === "rellano" ? "en el rellano" : `en el tramo ${id}`} de la subida a ${planta}, a ${metros(s.s)}`, true);
  }
  const o = origenDe<OrigenEscalera>(fila);
  if (o?.que !== "viga") return null;
  const v = e.pisos.find((p) => p.arriba === fila.planta)?.vigaRellano?.viga;
  const z = o.v.zonas.find((x) => x.zona === o.f.zona);
  const corte = /shear(-max)?$/.test(fila.id);
  if (!v || !z || (!corte && !/inf-bending$/.test(fila.id))) return null;
  const p = corte ? z.cortante : z.positivo;
  return enViga(v, p.s, corte, Math.abs(p.valor), `en la viga del rellano de ${fila.planta}, a ${metros(p.s)}`, false);
}

export interface DesarrolloEscalera {
  d: Desarrollo;
  u: number | null;
  limita?: string;
  /** La compresión del murete, por caso. */
  porCaso?: Float64Array;
  /** La estación de la losa. */
  de?: DesarrolloLosa["de"];
  cara?: "inferior" | "superior";
}

export function desarrolloEscalera(fila: FilaEscalera): DesarrolloEscalera | null {
  if (fila.id.startsWith("murete/")) return desarrolloFabrica(fila as unknown as FilaFabrica);
  const o = origenDe<OrigenEscalera | OrigenSismoEscalera>(fila);
  if (!o) return null;
  if (o.que === "sismo") return sismo(o);
  if (o.que === "losa") {
    const r = desarrolloLosa(o.D, o.a, o.n);
    return r && { ...r, cara: /sup/.test(fila.id) ? "superior" : "inferior" };
  }
  if (o.que === "viga") return desarrolloViga(o.d, o.v, o.a, o.f);
  const d = new Desarrollo();
  const barras = (id: string, simbolo: string, b: BarrasCada, que: string) => d.paso(id, simbolo, `pi*${b.diametro}^2/4*1000/${b.separacion}`, "mm²/m", { que: `${que}, Ø${b.diametro}/${b.separacion}`, modulo: areaCada(b) });
  switch (o.que) {
    case "reparto":
      d.bloque("Armadura de reparto", { nota: "La que cruza la principal y la mantiene en su sitio." });
      barras("Ap", "A_{s}", o.inferior, "La principal");
      d.paso("m", "A_{s,mín}", `${CUANTIA_REPARTO}*Ap`, "mm²/m", { que: "La quinta parte", articulo: `${A}§9.3.1.1(2)` });
      barras("As", "A_{s,rep}", o.reparto, "La que lleva");
      return { d, u: d.paso("u", "η", "m/As", "", uso) };
    case "separacion":
      d.bloque("Separación del reparto");
      d.dato("s", "s", o.s, "mm");
      d.paso("m", "s_{máx}", `min(3.5*${o.h}, 450)`, "mm", { articulo: `${A}§9.3.1.1(3)` });
      return { d, u: d.paso("u", "η", "s/m", "", uso) };
    case "flecha":
      d.bloque("Sección de 1 m de losa");
      d.dato("b", "b", 1000, "mm");
      d.dato("h", "h", o.h, "mm", { que: "Canto, en perpendicular a la losa" });
      barras("As", "A_{s}", o.barras, "Las barras que traccionan");
      d.dato("d", "d", o.d, "mm", { que: "Canto útil" });
      {
        const u = flechaFisurada(d, { b: 1000, h: o.h, fck: o.fck, As: areaCada(o.barras), d: o.d }, o.f, o.r, o.phiEf, o.activa, o.den);
        return u === null ? null : { d, u };
      }
    case "sujeta":
      d.bloque("Si los forjados la sujetasen", { nota: "En el cálculo la escalera desliza en su llegada. En la obra puede no hacerlo: entonces se dobla menos, pero el tramo tira de los forjados." });
      d.dato("M", "M_{Ed}", o.m, "kN·m/m", { que: "Momento del tramo, sujeto en sus dos extremos" });
      d.dato("N", "N_{Ed}", o.tiro, "kN/m", { que: "Tiro, en el eje de la losa" });
      d.bloque("Sección de 1 m de losa");
      d.dato("h", "h", o.h, "mm", { que: "Canto" });
      d.paso("d1", "d", `h - ${o.recubrimiento} - ${o.inferior.diametro}/2`, "mm", { que: "Hasta las barras de abajo" });
      d.paso("d2", "d′", `${o.recubrimiento} + ${o.superior.diametro}/2`, "mm", { que: "Hasta las de arriba" });
      d.bloque("Lo que tiran las barras de abajo");
      if (1e6 * o.m <= 1000 * o.tiro * (d.valor("d1") - o.h / 2)) d.paso("F", "F", "(M*1000 + N*(h/2 - d2))/(d1 - d2)", "kN/m", { que: "Poco momento: tiran las dos caras" });
      else {
        d.paso("z", "z", "0.9*d1", "mm", { que: "Brazo" });
        d.paso("F", "F", "(M*1000 + N*(h/2 - d1 + z))/z", "kN/m", { que: "Arriba queda hormigón comprimido" });
      }
      barras("As", "A_{s,inf}", o.inferior, "Las de abajo");
      barras("Ac", "A_{s,sup}", o.superior, "Las de arriba");
      d.paso("fyd", "f_{yd}", `${o.fyk}/1.15`, "N/mm²");
      d.bloque("Comparación", { nota: "Las de abajo con su tracción, y todas con el tiro entero." });
      d.paso("u1", "η_{inf}", "F*1000/(As*fyd)");
      d.paso("u2", "η_{todas}", "N*1000/((As + Ac)*fyd)");
      return { d, u: d.paso("u", "η", "max(u1, u2)", "", { ...uso, articulo: `${A}§6.1` }) };
  }
}

/** ES4: la losa de una escalera unida a los forjados, con lo que el sismo le echa en su peor corte. */
function sismo(o: OrigenSismoEscalera): { d: Desarrollo; u: number; limita?: string } {
  const d = new Desarrollo();
  const { c, h, fck } = o;
  const m = getConcrete(fck);
  const barras = (id: string, sub: string, b: BarrasCada, que: string) => d.paso(id, `A_{s${sub}}`, `pi*${b.diametro}^2/4*1000/${b.separacion}`, "mm²/m", { que: `${que}, Ø${b.diametro}/${b.separacion}`, modulo: areaCada(b) });
  const nota = "Unida a los forjados, la escalera se lleva parte del sismo. Las cargas y el sismo se suman con el signo peor.";
  if (o.fila === "cortante") {
    d.bloque("Lo que se le pide", { nota });
    d.dato("Vc", "V_{cargas}", c.V, "kN/m", { que: "De las cargas que acompañan al sismo" });
    d.dato("Vs", "V_{sismo}", c.v, "kN/m", { que: "Del sismo, con todos sus modos" });
    d.paso("V", "V_{Ed}", "Vc + Vs", "kN/m");
    d.dato("n", "n", c.n, "kN/m", { que: "Lo que el sismo tira de la losa" });
    d.bloque("Lo que aguanta sin cercos");
    d.dato("h", "h", h, "mm", { que: "Canto" });
    d.dato("d", "d", o.tira.d, "mm", { que: "Canto útil" });
    d.dato("fck", "f_{ck}", fck, "N/mm²", { que: "Hormigón" });
    barras("As", "", o.tira.b, "Las barras que traccionan");
    d.paso("k", "k", "min(1 + sqrt(200/d), 2)", "", { que: "Por el canto", articulo: `${A}§6.2.2(1)` });
    d.paso("rho", "ρ_{l}", "min(As/(1000*d), 0.02)", "", { que: "Cuantía" });
    d.paso("v1", "v_{1}", "0.18/1.5*k*(100*rho*fck)^(1/3)", "N/mm²");
    d.paso("v2", "v_{mín}", "0.051/1.5*k^1.5*sqrt(fck)", "N/mm²", { que: "Lo que aguanta como mínimo", articulo: `${A}(6.3N)` });
    d.paso("VR", "V_{Rd,c}", "max(0, max(v1, v2)*d - 0.15*n/h*d)", "kN/m", { que: "El tiro le quita resistencia", articulo: `${A}§6.2.2(1)`, modulo: o.VRd });
    d.bloque("Comparación");
    return { d, u: o.VRd > 0 ? d.paso("u", "η", "V/VR", "", uso) : Infinity };
  }
  const { abajo, tira, otra, n, r, veces } = o;
  const uFinal = () => d.paso("u", "η", "1/k", "", uso);
  d.bloque("Cuánto aguanta", { nota: "El axil crece con el momento, así que no basta con comparar uno de los dos: se busca por cuánto se pueden multiplicar a la vez las cargas y el sismo hasta agotar la sección. Lo que sigue es con todo ya multiplicado." });
  d.dato("k", "λ", veces, "", { que: "Veces que aguanta las cargas y el sismo" });
  if (!(veces > 0)) return { d, u: Infinity };
  d.bloque("Momento", { nota });
  d.dato("Mc", "M_{cargas}", abajo ? c.inferior : c.superior, "kN·m/m", { que: `De las cargas que acompañan al sismo, en la cara de ${abajo ? "abajo" : "arriba"}${abajo ? "" : "; en un forjado, al menos un cuarto del del vano"}` });
  d.dato("Ms", "M_{sismo}", c.m, "kN·m/m", { que: "Del sismo, con lo que retuerce la losa" });
  d.paso("M0", "M_{0}", "k*(Mc + Ms)", "kN·m/m");
  d.bloque("Lo que el sismo tira o aprieta", { nota: "En el plano de la losa trabaja como una viga muy ancha: las barras de todo su ancho se reparten el tiro y el momento." });
  d.dato("n", "n", c.n, "kN/m", { que: "Axil medio del corte" });
  d.dato("mz", "m_{z}", c.mz, "kN/m", { que: "Momento en el plano de la losa, entre el cuadrado de su ancho" });
  d.dato("n12", "n_{12}", c.n12, "kN/m", { que: "Rasante" });
  d.dato("h", "h", h, "mm", { que: "Canto" });
  d.dato("fcd", "f_{cd}", m.fcd, "N/mm²", { que: `Hormigón de f_{ck} = ${fck} N/mm², con γ_{c} = 1,5` });
  d.paso("F", "F_{c}", "0.8*fcd*h", "kN/m", { que: "Lo que resiste comprimido el hormigón" });
  d.paso("a", "N_{Ed}", "max(k*(n + n12), k*(n + 2*mz)/(1 - 2*k*mz/F))", "kN/m", { que: n < 0 ? "Tiro por metro" : "Apretón por metro", articulo: `${A}§6.1`, modulo: Math.abs(n) });
  const p = n < 0 ? null : pandeoTramo(veces * c.n, c.largo, h, fck, m.fcd);
  if (p) {
    d.bloque("Segundo orden", { nota: "El apretón, en un tramo esbelto, aumenta el momento." });
    d.dato("l", "l_{0}", c.largo, "m", { que: "Largo del tramo, por la losa" });
    d.paso("esb", "λ_{t}", "l*sqrt(12)/(h/1000)", "", { que: "Esbeltez del tramo", modulo: p.esbeltez });
    d.paso("lim", "λ_{lim}", "20*0.7*1.1*0.7/sqrt(k*n/(fcd*h))", "", { que: "La que no necesita segundo orden", articulo: `${A}§5.8.3.1`, modulo: p.limite });
    d.dato("Ecm", "E_{cm}", rcElasticModulusMPa(fck), "N/mm²", { que: "Módulo del hormigón" });
    d.paso("EI", "EI", "0.3*1000*Ecm/1.2*(h/1000)^3/12", "kN·m²/m", { que: "Rigidez nominal", articulo: `${A}§5.8.7.2(3)`, modulo: p.EI });
    d.paso("NB", "N_{B}", "3.141592653589793^2*EI/l^2", "kN/m", { que: "Carga de pandeo", modulo: p.NB });
    d.paso("M", "M_{Ed}", "(M0 + k*n*l/400)/(1 - k*n/NB)", "kN·m/m", { que: "Con una imperfección de l/400", articulo: `${A}§5.8.7.3`, modulo: o.M });
  } else d.paso("M", "M_{Ed}", "M0", "kN·m/m", { modulo: o.M });
  d.bloque("Sección de 1 m de losa");
  barras("As", "", tira.b, `Las barras de ${abajo ? "abajo" : "arriba"}`);
  d.dato("d", "d", tira.d, "mm", { que: "Su canto útil" });
  barras("Ao", ",otra", otra.b, `Las de ${abajo ? "arriba" : "abajo"}`);
  d.dato("do", "d_{otra}", otra.d, "mm", { que: "Su canto útil, desde la cara contraria" });
  d.paso("fyd", "f_{yd}", `${o.fyk}/1.15`, "N/mm²", { que: "Acero", modulo: getFyd(o.fyk) });
  if (n < 0) d.paso("NRt", "N_{Rt}", "(As + Ao)*fyd/1000", "kN/m", { que: "El tiro que agota solo todas las barras", modulo: r.NtRd });
  if (r.mode !== "ok" || !(r.MRd > 0)) throw new NoCuadra("con el sismo en su límite, la sección no tiene momento");
  // Si el momento es casi nulo, la agota el tiro solo
  const soloTiro = n < 0 && d.valor("a") / d.valor("NRt") > 0.98 && o.M < 0.9 * r.MRd;
  const R = bloqueAgotamiento(d, { b: 1000, h, fcd: m.fcd, fyd: getFyd(o.fyk), epsC2: m.eps_c2, epsCu: m.eps_cu, nExp: m.n, barras: [{ v: h / 2 - tira.d, w: 0, area: areaCada(tira.b) }, { v: otra.d - h / 2, w: 0, area: areaCada(otra.b) }] }, n, 1, 0, { por: "/m", nombres: [abajo ? "Las de abajo" : "Las de arriba", abajo ? "Las de arriba" : "Las de abajo"], dibujo: false });
  if (Math.abs(R - r.MRd) > 2e-3 * R + 0.01) throw new NoCuadra(`el momento de la sección es ${R} y la comprobación toma ${r.MRd}`);
  if (!soloTiro && Math.abs(o.M - r.MRd) > 5e-3 * r.MRd + 0.01) throw new NoCuadra(`con todo multiplicado por ${veces}, el momento es ${o.M} y la sección resiste ${r.MRd}`);
  d.dato("MR", "M_{Rd}", r.MRd, "kN·m/m", { que: "El de la comprobación: el mismo que M_{Ed}, así que λ agota la sección" });
  d.bloque("Comparación");
  return { d, u: uFinal(), limita: soloTiro ? "el tiro solo, en todas las barras" : "la flexión con su axil" };
}
