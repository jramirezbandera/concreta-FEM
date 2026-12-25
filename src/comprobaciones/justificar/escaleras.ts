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
import { origenDe } from "../origenFila.ts";
import { Desarrollo } from "./desarrollo.ts";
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
  const o = origenDe<OrigenEscalera>(fila);
  if (!o) return null;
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
