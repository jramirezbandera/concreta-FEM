/**
 * JU5 (`docs/fem3d/justificacion.md` §10): el desarrollo de las comprobaciones de un muro de carga de fábrica (DB SE-F
 * 5.2 y NCSE-02 4.4). Las fórmulas son las de `normas/cteFabricaCalculo.ts`, escritas otra vez paso a paso.
 */
import { EXCENTRICIDAD_CAPACIDAD, ESBELTEZ_FLUENCIA, ESBELTEZ_MAXIMA_FABRICA, fluenciaFabrica } from "../../normas/cteFabricaCalculo.ts";
import type { FilaFabrica, OrigenFabrica } from "../fabrica/comprobar.ts";
import { origenDe } from "../origenFila.ts";
import { Desarrollo } from "./desarrollo.ts";

const uso = { que: "Aprovechamiento" };
const B = "DB SE-F ";

export function desarrolloFabrica(f: FilaFabrica): { d: Desarrollo; u: number; porCaso?: Float64Array } | null {
  const o = origenDe<OrigenFabrica>(f);
  if (!o) return null;
  const d = new Desarrollo();
  const resistencia = (x: { fk: number; gamma: number; area: number }) => {
    d.bloque("Resistencia de la fábrica");
    d.dato("fk", "f_{k}", x.fk, "N/mm²", { que: "Resistencia característica a compresión", articulo: `${B}tabla 4.4` });
    d.dato("gM", "γ_{M}", x.gamma, "", { que: "Por el control de las piezas y la ejecución de la obra", articulo: `${B}tabla 4.8` });
    if (x.area < 0.1) d.dato("Am", "A", x.area, "m²", { que: "Sección del machón: menos de 0,1 m²" });
    d.paso("fd", "f_{d}", x.area < 0.1 ? "fk/gM*(0.7 + 3*Am)" : "fk/gM", "N/mm²", { articulo: `${B}5.2.2` });
  };
  const altura = (x: { h: number; hd: number; libre: boolean }) => {
    d.dato("h", "h", x.h, "mm", { que: "Altura libre entre lo que sujeta al muro" });
    const k = x.libre ? 2 : x.hd < x.h - 1e-6 ? 0.75 : 1;
    if (k === 1) d.paso("hd", "h_{d}", "h", "mm", { que: "Altura de cálculo", articulo: `${B}5.2.4`, modulo: x.hd });
    else d.paso("hd", "h_{d}", `${k}*h`, "mm", { que: k === 2 ? "Altura de cálculo: nada sujeta su cabeza" : "Altura de cálculo: el forjado de hormigón apoya bien en él y lo coarta", articulo: `${B}5.2.4`, modulo: x.hd });
  };
  switch (o.que) {
    case "compresion": {
      const { donde } = o;
      resistencia(o);
      d.bloque("El muro");
      d.dato("t", "t", o.t, "mm", { que: "Espesor" });
      altura(o);
      d.bloque("Excentricidad de la carga", { nota: donde === "pie" ? "En el pie sólo cuenta la de la ejecución: el momento del forjado se queda arriba." : "Cada forjado carga a un cuarto del espesor del eje, por su lado: lo que carga de más uno de los dos descentra al muro." });
      if (o.ejecucion === "C") d.dato("ea", "e_{a}", o.libre ? 50 : 20, "mm", { que: "Por la ejecución, de categoría C", articulo: `${B}5.2.3(3)` });
      else d.paso("ea", "e_{a}", `hd/${o.ejecucion === "A" ? 500 : 450}`, "mm", { que: `Por la ejecución, de categoría ${o.ejecucion}`, articulo: `${B}5.2.3(3)` });
      if (donde !== "pie") {
        d.dato("D", "ΔN", o.D, "kN/m", { que: "Lo que carga de más un lado, con la sobrecarga donde es peor" });
        if (o.a > 0) d.dato("a", "a", o.a, "mm", { que: "Lo que se queda corto el forjado: no llega a la otra cara" });
        d.dato("Nc", "N_{e}", o.Nc, "kN/m", { que: "La carga de la cabeza en ese caso, sin la sobrecarga de las plantas de encima", articulo: `${B}5.2.3(3)` });
        const M = `D*${o.a > 0 ? "(t + a)" : "t"}/4`;
        const tope = `${EXCENTRICIDAD_CAPACIDAD}*t*max(0, Nc)`;
        const capado = (o.D * (o.t + o.a)) / 4 > EXCENTRICIDAD_CAPACIDAD * o.t * Math.max(0, o.Nc);
        d.paso("M", "M", capado ? tope : M, "kN·mm/m", { que: capado ? "El mayor que admite el muro: por encima se abre y deja de recogerlo" : "Momento del forjado", articulo: `${B}${capado ? "5.2.1(8)" : "5.2.1(3)"}` });
        if (donde === "cabeza") d.paso("e", "e", `min(max(${d.valor("M") > 1e-9 ? "M/Nc" : "0"} + ea, 0.05*t), ${EXCENTRICIDAD_CAPACIDAD}*t)`, "mm", { articulo: `${B}(5.9)`, modulo: o.e });
        else {
          d.dato("Nm", "N_{m}", o.Ne, "kN/m", { que: "La de media altura en ese caso" });
          d.paso("e0", "e_{0}", `max(${d.valor("M") > 1e-9 ? "M/2/Nm" : "0"} + ea, 0.05*t)`, "mm", { que: "Con la mitad del momento", articulo: `${B}(5.9)` });
          d.paso("la", "h_{d} / t", "hd/t", "", { que: "Esbeltez" });
          d.paso("ep", "e_{0} + e_{p}", "e0 + 0.00035*t*la^2", "mm", { que: "Con lo que añade el pandeo", articulo: `${B}(5.12)` });
          const fi = fluenciaFabrica(o.pieza);
          if (fi > 0 && o.hd / o.t > ESBELTEZ_FLUENCIA) {
            d.paso("cf", "c", `0.002*${fi}*la*sqrt(t)`, "", { que: "La fluencia de los bloques: crece con la propia excentricidad", articulo: `${B}(5.13)` });
            d.paso("e", "e_{m}", "((cf + sqrt(cf^2 + 4*ep))/2)^2", "mm", { modulo: o.e });
          } else d.paso("e", "e_{m}", "ep", "mm", { modulo: o.e });
        }
      } else {
        d.paso("e", "e", "max(ea, 0.05*t)", "mm", { articulo: `${B}(5.9)`, modulo: o.e });
        if (o.conBase && o.a > 0) d.dato("a", "a", o.a, "mm", { que: "Lo que se remete el forjado en el que apoya" });
      }
      d.bloque("Lo que aguanta");
      d.paso("F", "Φ", `max(0, 1 - 2*e/t${donde === "pie" && o.conBase && o.a > 0 ? " - 2*a/t" : ""})`, "", { que: "Factor de reducción: la parte del espesor que trabaja", articulo: `${B}5.2.3`, modulo: o.factor });
      d.paso("NR", "N_{Rd}", "F*t*fd", "kN/m", { articulo: `${B}(5.6)`, modulo: o.NRd });
      d.bloque("Comparación");
      d.dato("N", "N_{Sd}", o.N, "kN/m", { que: { cabeza: "En la cabeza", centro: "A media altura", pie: "En el pie" }[donde] });
      if (!(o.N > 1e-9)) return { d, u: d.dato("u", "η", 0, "", uso), porCaso: o.porCaso };
      return { d, u: o.NRd > 0 ? d.paso("u", "η", "N/NR", "", uso) : Infinity, porCaso: o.porCaso };
    }
    case "esbeltez":
      d.bloque("Esbeltez");
      altura(o);
      d.dato("t", "t", o.t, "mm", { que: "Espesor" });
      d.paso("la", "λ", "hd/t");
      d.dato("m", "λ_{máx}", ESBELTEZ_MAXIMA_FABRICA, "", { articulo: `${B}5.2.6` });
      return { d, u: d.paso("u", "η", "la/m", "", uso) };
    case "espesor":
      d.bloque("Espesor mínimo");
      d.dato("t", "t", o.t, "mm", { que: "Espesor" });
      d.dato("m", "t_{mín}", o.minimo, "mm", { que: o.motivo, articulo: o.articulo });
      return { d, u: d.paso("u", "η", "m/t", "", uso) };
    case "tension":
      resistencia(o);
      d.bloque("Tensión bajo el apoyo");
      d.dato("R", "R", o.R, "kN", { que: `Lo que deja ${o.objeto}` });
      d.dato("b", "b", o.ancho, "mm", { que: "Ancho de la pieza" });
      d.dato("l", "l", o.largo, "mm", { que: "Lo que apoya, a través del muro" });
      d.dato("N", "N", o.encima, "kN/m", { que: "Lo que baja del muro de encima" });
      d.dato("t", "t", o.t, "mm", { que: "Espesor" });
      d.paso("s", "σ", "1000*R/(b*l) + N/t", "N/mm²", { modulo: o.sigma });
      d.bloque("Comparación");
      d.dato("xi", "ξ", o.xi, "", { que: o.xi > 1 ? "Bajo una carga concentrada, la fábrica maciza aguanta más" : "Con piezas huecas, sin aumento por ser una carga concentrada", articulo: `${B}(5.15)` });
      d.paso("m", "ξ·f_{d}", "xi*fd", "N/mm²", { articulo: `${B}5.2.7`, modulo: o.limite });
      return { d, u: d.paso("u", "η", "s/m", "", uso), porCaso: o.porCaso };
    case "excentricidad":
      d.bloque("Excentricidad del apoyo");
      d.dato("t", "t", o.t, "mm", { que: "Espesor" });
      d.dato("l", "l", o.entrega, "mm", { que: "Entrega de la pieza en el muro" });
      d.paso("e", "e", "(t - l)/2", "mm", { que: "Del centro del apoyo al eje del muro" });
      d.paso("m", "e_{máx}", "t/4", "mm", { articulo: `${B}5.2.7(3)` });
      return { d, u: d.paso("u", "η", "e/m", "", uso) };
    case "limite":
      d.bloque("Límites de la norma sísmica");
      d.dato("v", "v", o.valor, o.unidad, { que: o.queValor });
      d.dato("m", o.alReves ? "v_{mín}" : "v_{máx}", o.limite, o.unidad, { articulo: o.articulo });
      return { d, u: d.paso("u", "η", o.alReves ? "m/v" : "v/m", "", uso) };
  }
}
