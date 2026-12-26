/**
 * JU5 (`docs/fem3d/justificacion.md` §10): el desarrollo de las comprobaciones de una zapata combinada. Cada fila trae con
 * qué se ha sacado (`OrigenCombinada`). Lo del terreno es del módulo de zapatas, con la resultante de los pilares; lo demás,
 * de la zapata rígida con la presión lineal: a lo largo, una viga; a lo ancho, una banda bajo cada pilar.
 */
import { getConcrete, getFyd } from "../concreta/data/materials.ts";
import { getBarArea } from "../concreta/data/rebar.ts";
import type { BarrasZapata } from "../armado.ts";
import { BALASTO_POR_TENSION, cantosUtiles, centroCombinada, cortanteResistente, LUZ_RIGIDA, momentoResistente, variablesCombinada, VUELO_RIGIDO, type CombinadaCompleta, type OrigenCombinada } from "../combinadas.ts";
import type { DatosZapata, FilaZapata } from "../comprobar/zapatas.ts";
import { origenDe } from "../origenFila.ts";
import { Desarrollo } from "./desarrollo.ts";
import { desarrolloTerreno } from "./zapatas.ts";

const A = "CE Anejo 19 ";
const uso = { que: "Aprovechamiento" };

export interface DesarrolloCombinada {
  d: Desarrollo;
  u: number;
  /** Para su desglose: las variables de la zapata por caso base, la columna de cada una y su nombre. */
  de?: { comb: string; n: number; porBase: Float64Array; columnas: { j: number; nombre: string; unidad: string }[]; donde: string };
}

const texto = (b: BarrasZapata) => `Ø${b.diametro}/${b.separacion}`;
const m2 = (x: number) => x.toFixed(2).replace(".", ",").replace("-", "−");

export function desarrolloCombinada(z: CombinadaCompleta, datos: DatosZapata, f: FilaZapata): DesarrolloCombinada | null {
  const o = origenDe<OrigenCombinada>(f);
  if (!o) return null;
  const { D, cb } = o;
  const { L, B, h } = z;
  const ps = D.eje.pilares;
  const centro = centroCombinada(D.eje, z, L);
  const { dx, dy, dsup } = cantosUtiles(z, datos.recubrimiento);
  const V = variablesCombinada(D, z, datos);
  const de = (columnas: { j: number; nombre: string; unidad: string }[], donde: string) => (cb ? { de: { comb: cb.id, n: V.n, porBase: V.porBase, columnas, donde } } : {});
  if (o.que === "terreno") {
    const { t, entrada } = o;
    const r = desarrolloTerreno(f.id, { entrada, carga: { comb: cb!.id, situacion: cb!.situacion, N: t.N, Mx: -entrada.Mx, My: entrada.My, Hx: t.H, Hy: 0, Mz: t.Mz, ...(D.q.sup.esLineal(cb!.factores) ? {} : { pesimos: true as const }) } }, {
      lados: { x: "L", y: "B" },
      pilar: "Lado supuesto de la carga: sólo descuenta tierras",
      carga: "Resultante de los pilares",
      nota: "En el centro de la base de la zapata; x va a lo largo e y a lo ancho.",
    });
    return r && { ...r, ...de([{ j: V.iRes + 2, nombre: "N", unidad: "kN" }, { j: V.iRes + 3, nombre: "Mx", unidad: "kN·m" }, { j: V.iRes + 4, nombre: "My", unidad: "kN·m" }], "en el centro de la base de la zapata") };
  }
  const d = new Desarrollo();
  const zapata = () => {
    d.bloque("Zapata");
    d.dato("L", "L", L, "m", { que: "A lo largo" });
    d.dato("B", "B", B, "m", { que: "A lo ancho" });
    d.dato("h", "h", h, "m", { que: "Canto" });
  };
  const c = getConcrete(datos.fck);
  const materiales = () => {
    d.bloque("Materiales");
    d.dato("fck", "f_{ck}", datos.fck, "N/mm²", { que: "Hormigón" });
    d.dato("fcd", "f_{cd}", c.fcd, "N/mm²", { que: "Con γ_{c} = 1,5" });
    d.dato("fyk", "f_{yk}", datos.fyk, "N/mm²", { que: "Acero de las armaduras" });
    d.paso("fyd", "f_{yd}", "fyk/1.15", "N/mm²", { modulo: getFyd(datos.fyk) });
  };
  const metro = (b: BarrasZapata) => `${getBarArea(b.diametro)}/${b.separacion}*1000`;
  /** Las cargas de los pilares en la combinación y la presión de la zapata rígida; sin ellas con el sismo, que no tiene signo. Deja `p1` y `p2`. */
  const cargas = cb && D.q.sup.esLineal(cb.factores) ? D.q.combinar(D.cargas, 5 * ps.length, cb.factores) : null;
  const presion = (): boolean => {
    if (!cargas) return false;
    d.bloque("Cargas de los pilares y presión del terreno", { nota: "La zapata es rígida: reparte la carga en el terreno con una presión lineal a lo largo. Sin su peso ni el de las tierras, que no la doblan." });
    ps.forEach((p, i) => {
      d.dato(`x${i}`, `x_{${p.pilar}}`, p.s - centro + L / 2, "m", { que: `${p.pilar}, desde el primer extremo de la zapata` });
      d.dato(`N${i}`, `N_{${p.pilar}}`, cargas[5 * i + 2]!, "kN", { que: "Su axil" });
      d.dato(`m${i}`, `m_{${p.pilar}}`, cargas[5 * i + 4]! + h * cargas[5 * i]!, "kN·m", { que: "Su momento a lo largo, en la base de la zapata" });
    });
    d.paso("R", "R", ps.map((_, i) => `N${i}`).join(" + "), "kN", { que: "Suma de los axiles" });
    d.paso("My", "M_{y}", ps.map((_, i) => `N${i}*(x${i} - L/2) + m${i}`).join(" + "), "kN·m", { que: "Su momento respecto al centro de la zapata" });
    d.paso("p1", "p_{1}", "R/L - 6*My/L^2", "kN/m", { que: "Presión en el primer extremo, en todo el ancho" });
    d.paso("p2", "p_{2}", "R/L + 6*My/L^2", "kN/m", { que: "En el otro" });
    return true;
  };
  /** Las fórmulas del momento o del cortante de la viga a ξ del primer extremo. */
  const ley = (x: number, que: "M" | "V"): string => {
    const antes = ps.flatMap((p, i) => (p.s - centro < x ? [i] : []));
    return que === "M"
      ? `p1*xi^2/2 + (p2 - p1)/L*xi^3/6${antes.map((i) => ` - N${i}*(xi - x${i}) + m${i}`).join("")}`
      : `p1*xi + (p2 - p1)/L*xi^2/2${antes.map((i) => ` - N${i}`).join("")}`;
  };
  switch (o.que) {
    case "rigidez": {
      zapata();
      d.bloque("Rigidez frente al terreno", { nota: "Para que la presión sea lineal, la zapata no puede doblarse más que el terreno." });
      if (datos.balasto !== undefined) d.dato("k", "k", o.k, "kN/m³", { que: "Balasto del terreno, de los datos de la obra" });
      else {
        d.dato("sa", "σ_{adm}", datos.tensionAdmisible!, "kN/m²", { que: "Tensión admisible del terreno" });
        d.paso("k", "k", `${BALASTO_POR_TENSION}*sa`, "kN/m³", { que: "Balasto estimado: la obra no lo da", modulo: o.k });
      }
      d.dato("E", "E_{cm}", o.E, "kN/m²", { que: "Módulo del hormigón" });
      d.paso("I", "I", "B*h^3/12", "m⁴");
      d.paso("la", "λ", "(k*B/(4*E*I))^(1/4)", "1/m", { articulo: "Hetényi", modulo: o.lambda });
      d.dato("l", "ℓ", Math.max(...o.luces), "m", { que: "La mayor distancia entre pilares" });
      d.dato("v", "v", Math.max(...o.vuelos), "m", { que: "El mayor vuelo, desde el eje del pilar" });
      return { d, u: d.paso("u", "η", `max(l*la/${LUZ_RIGIDA}, v*la/${VUELO_RIGIDO})`, "", { ...uso, articulo: "ACI 336.2R §4.2" }) };
    }
    case "despegue":
      zapata();
      if (presion()) {
        d.bloque("Que no se despegue");
        d.paso("pm", "p_{media}", "(p1 + p2)/2", "kN/m", { modulo: o.pm });
        d.paso("pn", "p_{mín}", "min(p1, p2)", "kN/m", { modulo: o.pmin, ruido: 1e-6 });
      } else {
        d.bloque("Que no se despegue", { nota: "Con el sismo, la menor de sus dos signos." });
        d.dato("pm", "p_{media}", o.pm, "kN/m");
        d.dato("pn", "p_{mín}", o.pmin, "kN/m", { que: "La menor en los extremos" });
      }
      return { d, u: d.paso("u", "η", "1 - pn/pm", "", { que: "Vale 1 si la presión llega a cero en un extremo" }), ...de([{ j: V.iRes + 2, nombre: "R", unidad: "kN" }, { j: V.iRes + 4, nombre: "My", unidad: "kN·m" }], "en el centro de la base") };
    case "despegue-ancho":
      d.bloque("Que no se despegue a lo ancho", { nota: `Bajo ${ps[o.pilar]!.pilar}: su carga se reparte en el ancho de la zapata con una presión lineal.` });
      d.dato("qm", "q_{media}", o.N0, "kN/m", { que: "Su axil entre el ancho" });
      d.dato("qn", "q_{mín}", o.qmin, "kN/m", { que: "En el borde" });
      return { d, u: d.paso("u", "η", "max(1 - qn/qm, 0)", "", { que: "Vale 1 si la presión llega a cero en el borde" }) };
    case "flexion": {
      const barras = o.superior ? z.superior! : z.inferior.x;
      zapata();
      const donde = `a ${m2(o.x + L / 2)} m del primer extremo`;
      if (presion()) {
        d.bloque("Momento de la zapata", { nota: "Como una viga del revés: la empuja el terreno y la sujetan los pilares." });
        d.dato("xi", "ξ", o.x + L / 2, "m", { que: "Dónde es mayor, desde el primer extremo" });
        d.paso("M", "M_{Ed}", o.superior ? `-(${ley(o.x, "M")})` : ley(o.x, "M"), "kN·m", { que: o.superior ? "Tracciona arriba" : "Tracciona abajo", modulo: o.M, tolerancia: 1e-6, ruido: 1e-6 });
      } else {
        d.bloque("Momento de la zapata");
        d.dato("M", "M_{Ed}", o.M, "kN·m", { que: `${o.superior ? "Tracciona arriba" : "Tracciona abajo"}, ${donde}` });
      }
      materiales();
      const [u, r] = flexion(d, barras, "B", B, o.superior ? dsup : dx, o.superior ? `h*1000 - ${datos.recubrimiento} - ${barras.diametro}/2` : `h*1000 - ${datos.recubrimiento} - ${barras.diametro}/2`, c.fcd, getFyd(datos.fyk));
      return { d, u: r ? Infinity : u!, ...de([{ j: o.j, nombre: "M", unidad: "kN·m" }], donde) };
    }
    case "cortante": {
      const barras = o.inferior ? z.inferior.x : z.superior;
      zapata();
      const donde = `a ${m2(o.x + L / 2)} m del primer extremo`;
      if (presion()) {
        d.bloque("Cortante de la zapata", { nota: "A un canto útil de la cara del pilar." });
        d.dato("xi", "ξ", o.x + L / 2, "m", { que: "Dónde, desde el primer extremo" });
        d.paso("V", "V_{Ed}", `abs(${ley(o.x, "V")})`, "kN", { modulo: o.V });
      } else {
        d.bloque("Cortante de la zapata");
        d.dato("V", "V_{Ed}", o.V, "kN", { que: `A un canto útil de la cara del pilar, ${donde}` });
      }
      resisteCortante(d, datos.fck, barras ? `${metro(barras)}` : "0", barras ? texto(barras) : "Sin armadura arriba", "B*1000", o.inferior ? dx : dsup, cortanteResistente(B * 1000, o.inferior ? dx : dsup, barras ? (getBarArea(barras.diametro) / barras.separacion) * 1000 * B / (B * 1000 * (o.inferior ? dx : dsup)) : 0, datos.fck));
      return { d, u: d.paso("u", "η", "V/VR", "", uso), ...de([{ j: o.j, nombre: "V", unidad: "kN" }], donde) };
    }
    case "transversal": {
      const p = ps[o.pilar]!;
      const signo = o.lado === 0 ? 1 : -1;
      const vuelo = B / 2 - signo * p.t - p.ay / 2;
      zapata();
      d.bloque(`Bajo ${p.pilar}, a lo ancho`, { nota: "La carga del pilar se reparte en el ancho de la zapata y vuela a cada lado de su cara. La lleva la armadura de una banda bajo él." });
      d.dato("ay", "c", p.ay, "m", { que: "Lado del pilar, a lo ancho" });
      if (cargas) {
        const N = cargas[5 * o.pilar + 2]!;
        d.dato("N", "N", N, "kN", { que: "Axil del pilar" });
        d.dato("Mx", "M_{x}", cargas[5 * o.pilar + 3]! - h * cargas[5 * o.pilar + 1]!, "kN·m", { que: "Momento a lo ancho, en la base de la zapata" });
        d.dato("t", "t", p.t, "m", { que: "Lo que el pilar se aparta del eje" });
        d.paso("bb", "b", `${signo > 0 ? "" : "-"}12*(N*t - Mx)/B^3`, "kN/m²", { que: "Lo que crece la presión hacia ese lado, por metro" });
        d.paso("q1", "q_{borde}", "N/B + bb*B/2", "kN/m", { que: "En el borde" });
      }
      const util = () => d.paso("dy", "d", `h*1000 - ${datos.recubrimiento} - ${z.inferior.x.diametro} - ${z.inferior.y.diametro}/2`, "mm", { que: "Canto útil: van encima de las otras", modulo: dy });
      const [mas, menos] = signo > 0 ? ["+", "-"] : ["-", "+"];
      if (o.cual === "tirante") {
        util();
        if (cargas) {
          d.paso("a", "a", `B/2 ${menos} t`, "m", { que: "Del eje del pilar al borde" });
          d.paso("q0", "q_{eje}", `N/B ${mas} bb*t`, "kN/m", { que: "Presión en el eje del pilar" });
          d.paso("T", "T_{d}", "max((a^2*(q0 + 2*q1)/6 - 0.25*ay*a*(q0 + q1)/2)/(0.85*dy/1000), 0)", "kN", { que: `Zapata rígida (vuela ${m2(vuelo)} m, hasta dos cantos): la tracción que ata las bielas`, articulo: "EHE-08 58.4.1.1", modulo: o.valor, ruido: 1e-9 });
        } else d.dato("T", "T_{d}", o.valor, "kN", { que: "Zapata rígida: la tracción que ata las bielas", articulo: "EHE-08 58.4.1.1" });
        materiales();
        d.bloque("Lo que aguanta la armadura");
        d.dato("w", "w", o.w, "m", { que: "Ancho de la banda: el pilar y medio canto a cada lado, lo que quepa" });
        d.paso("As", "A_{s}", `${metro(z.inferior.y)}*w`, "mm²", { que: `${texto(z.inferior.y)} en ese ancho` });
        d.paso("TR", "T_{Rd}", "As*min(fyd, 400)/1000", "kN", { que: "En un tirante el acero no pasa de 400 N/mm², para que no fisure", articulo: `${A}§6.5 · EHE-08 40.2` });
        return { d, u: d.paso("u", "η", "T/TR", "", uso), ...de([{ j: o.j, nombre: "Td", unidad: "kN" }], `bajo ${p.pilar}`) };
      }
      d.dato("v", "v", vuelo, "m", { que: "Vuelo, de la cara del pilar al borde: más de dos cantos" });
      d.dato("w", "w", o.w, "m", { que: "Ancho de la banda: el pilar y medio canto a cada lado, lo que quepa" });
      if (o.cual === "flexion") {
        if (cargas) {
          d.paso("qc", "q_{cara}", `N/B + bb*(ay/2 ${mas} t)`, "kN/m", { que: "Presión en la cara del pilar" });
          d.paso("M", "M_{Ed}", "max(v^2*(qc + 2*q1)/6, 0)", "kN·m", { modulo: o.valor, ruido: 1e-9 });
        } else d.dato("M", "M_{Ed}", o.valor, "kN·m", { que: "En la cara del pilar" });
        materiales();
        const [u, r] = flexion(d, z.inferior.y, "w", o.w, dy, `h*1000 - ${datos.recubrimiento} - ${z.inferior.x.diametro} - ${z.inferior.y.diametro}/2`, c.fcd, getFyd(datos.fyk));
        return { d, u: r ? Infinity : u!, ...de([{ j: o.j, nombre: "M", unidad: "kN·m" }], `bajo ${p.pilar}`) };
      }
      util();
      if (cargas) {
        d.paso("qd", "q_{d}", `N/B + bb*(ay/2 + dy/1000 ${mas} t)`, "kN/m", { que: "Presión a un canto útil de la cara" });
        d.paso("V", "V_{Ed}", "max((v - dy/1000)*(qd + q1)/2, 0)", "kN", { que: "Lo que empuja el terreno más allá", modulo: o.valor, ruido: 1e-9 });
      } else d.dato("V", "V_{Ed}", o.valor, "kN", { que: "A un canto útil de la cara del pilar" });
      resisteCortante(d, datos.fck, metro(z.inferior.y), texto(z.inferior.y), "w*1000", dy, cortanteResistente(o.w * 1000, dy, ((getBarArea(z.inferior.y.diametro) / z.inferior.y.separacion) * 1000) / (1000 * dy), datos.fck));
      return { d, u: d.paso("u", "η", "V/VR", "", uso), ...de([{ j: o.j, nombre: "V", unidad: "kN" }], `bajo ${p.pilar}`) };
    }
    case "punzonamiento": {
      const p = ps[o.pilar]!;
      const { pz, a } = o;
      d.bloque(`Carga de ${p.pilar}`);
      d.dato("N", "N", o.N, "kN", { que: "Axil" });
      d.dato("ex", "e_{x}", o.ex, "m", { que: "Excentricidad de su momento a lo largo" });
      d.dato("ey", "e_{y}", o.ey, "m", { que: "A lo ancho" });
      d.dato("ax", "c_{x}", p.ax, "m", { que: "Lado del pilar a lo largo" });
      d.dato("ay", "c_{y}", p.ay, "m", { que: "A lo ancho" });
      d.paso("dm", "d", `(${dx} + ${dy})/2/1000`, "m", { que: "Canto útil medio" });
      const minimo = pz.abiertos === 0 ? 1 : pz.abiertos === 1 ? 1.4 : 1.5;
      d.bloque(a === null ? "En la cara del pilar" : "Perímetro que manda", a === null ? {} : { nota: `Se prueban los que caben hasta dos cantos útiles.${pz.abiertos ? " Queda abierto hacia el borde de la zapata, que está cerca." : ""}` });
      if (a === null) d.paso("a", "a", "2*dm", "m", { que: "Para el momento, el perímetro a dos cantos" });
      else d.dato("a", "a", a, "m", { que: "Distancia del pilar al perímetro" });
      d.paso("be", "β", `max(${minimo}, 1 + 1.8*sqrt((ex/(ay + 2*a))^2 + (ey/(ax + 2*a))^2))`, "", { que: `Lo que sube por el momento${pz.abiertos ? `, sin bajar de ${String(minimo).replace(".", ",")}` : ""}`, articulo: `${A}§6.4.3` });
      if (a === null) {
        d.dato("u0", "u_{0}", pz.u0, "m", { que: "Perímetro del pilar", articulo: `${A}§6.4.5(3)` });
        d.paso("vE", "v_{Ed}", "be*N/(u0*dm)/1000", "N/mm²");
        materiales();
        d.bloque("Lo que aguantan las bielas");
        d.paso("nu", "ν", "0.6*(1 - fck/250)", "", { que: "Reducción del hormigón fisurado", articulo: `${A}(6.6)` });
        d.paso("vR", "v_{Rd,máx}", "0.4*nu*fcd", "N/mm²", { articulo: `${A}§6.4.5(3)` });
        return { d, u: d.paso("u", "η", "vE/vR", "", uso), ...de([{ j: o.j, nombre: "N", unidad: "kN" }], `en ${p.pilar}`) };
      }
      d.dato("sg", "σ", o.sigma, "kN/m²", { que: "Lo que empuja el terreno dentro, que se descuenta" });
      if (pz.abiertos === 0) {
        d.paso("u1", "u", "2*(ax + ay) + 2*pi*a", "m", { que: "Largo del perímetro", modulo: pz.u(a) });
        d.paso("Ar", "A", "ax*ay + 2*a*(ax + ay) + pi*a^2", "m²", { que: "Lo que encierra", modulo: pz.area(a) });
      } else {
        d.dato("u1", "u", pz.u(a), "m", { que: "Largo del perímetro, abierto en el borde" });
        d.dato("Ar", "A", pz.area(a), "m²", { que: "Lo que encierra" });
      }
      d.paso("Vr", "V_{Ed,red}", "max(N - sg*Ar, 0)", "kN");
      d.paso("vE", "v_{Ed}", pz.abiertos === 0 ? "(Vr + (be - 1)*N)/(u1*dm)/1000" : "be*Vr/(u1*dm)/1000", "N/mm²", { articulo: `${A}§6.4.4(2)` });
      d.bloque("Lo que aguanta el hormigón");
      d.dato("fck", "f_{ck}", datos.fck, "N/mm²", { que: "Hormigón" });
      d.paso("rx", "ρ_{x}", `${metro(z.inferior.x)}/(1000*${dx})`, "", { que: `Cuantía a lo largo, ${texto(z.inferior.x)}` });
      d.paso("ry", "ρ_{y}", `${metro(z.inferior.y)}/(1000*${dy})`, "", { que: `A lo ancho, ${texto(z.inferior.y)}` });
      d.paso("k", "k", "min(1 + sqrt(200/(1000*dm)), 2)");
      d.paso("vc", "v_{Rd,c}", "max(0.18/1.5*k*(100*min(sqrt(rx*ry), 0.02)*fck)^(1/3), 0.035*k^1.5*sqrt(fck))", "N/mm²", { articulo: `${A}(6.47)` });
      d.paso("vR", "v_{Rd}", "vc*2*dm/a", "N/mm²", { que: "Más, cuanto más cerca del pilar", articulo: `${A}(6.50)` });
      d.bloque("Comparación");
      return { d, u: d.paso("u", "η", "vE/vR", "", uso), ...de([{ j: o.j, nombre: "N", unidad: "kN" }], `en ${p.pilar}`) };
    }
    case "cuantia":
      if (!o.barras) {
        d.bloque("La cara superior, siempre armada", { nota: "Entre los pilares la zapata se dobla hacia arriba: una combinada lleva siempre armadura en esa cara, y ésta no la tiene." });
        return { d, u: Infinity };
      }
      d.bloque("Armadura mínima", { nota: "La que aguanta el momento que fisura la zapata, para que no rompa sin avisar." });
      d.dato("h", "h", h * 1000, "mm", { que: "Canto" });
      d.dato("fctm", "f_{ctm}", c.fctm, "N/mm²", { que: "Resistencia media a tracción del hormigón" });
      d.dato("fyd", "f_{yd}", getFyd(datos.fyk), "N/mm²");
      d.paso("W", "W", "1000*h^2/6", "mm³/m", { que: "Módulo resistente de un metro de zapata" });
      d.paso("ffl", "f_{ctm,fl}", "max((1.6 - h/1000)*fctm, fctm)", "N/mm²", { que: "Resistencia a flexotracción", articulo: `${A}(3.23)` });
      d.paso("m", "A_{s,mín}", "W/(0.8*h)*ffl/fyd", "mm²/m", { articulo: `${A}(9.1)` });
      d.paso("As", "A_{s}", metro(o.barras), "mm²/m", { que: `La que lleva, ${texto(o.barras)}` });
      return { d, u: d.paso("u", "η", "m/As", "", uso) };
    case "separacion":
      d.bloque("Separación entre barras");
      d.dato("s", "s", o.barras.separacion, "mm");
      d.dato("m", "s_{máx}", 300, "mm", { articulo: `${A}§9.3.1.1(3)` });
      return { d, u: d.paso("u", "η", "s/m", "", uso) };
    case "anclaje":
      d.bloque("Anclaje", { nota: "La barra tiene que entrar lo bastante en el vuelo para tomar su tracción." });
      d.dato("phi", "Ø", o.barras.diametro, "mm");
      d.dato("fctm", "f_{ctm}", c.fctm, "N/mm²", { que: "Resistencia media a tracción del hormigón" });
      d.dato("fyd", "f_{yd}", getFyd(datos.fyk), "N/mm²");
      d.paso("fbd", "f_{bd}", "2.25*0.7*fctm/1.5", "N/mm²", { que: "Tensión de adherencia", articulo: `${A}(8.2)` });
      d.dato("q", "σ_{s} / f_{yd}", Math.min(1, Math.max(o.ratio, 0)), "", { que: "Cuánto trabaja la barra donde se ancla" });
      d.paso("lb", "l_{b}", "phi/4*fyd/fbd", "mm", { que: "Anclaje de la barra a su límite", articulo: `${A}(8.3)` });
      d.paso("l", "l_{bd}", "max(q*lb, 0.3*lb, 10*phi, 100)", "mm", { articulo: `${A}§8.4.4` });
      d.paso("di", "l_{disp}", `max(${o.vuelo}*1000 - ${datos.recubrimiento}, 1)`, "mm", { que: "Lo que hay de la cara del pilar al borde" });
      return { d, u: d.paso("u", "η", "l/di", "", uso) };
  }
}

/** La flexión simple de una sección de ancho `ancho` (m) con bloque rectangular. Deja `MRd`; con más acero del que plastifica, true. */
export function flexion(d: Desarrollo, b: BarrasZapata, ancho: string, valorAncho: number, util: number, formulaUtil: string, fcd: number, fyd: number): [number | null, boolean] {
  const r = momentoResistente((getBarArea(b.diametro) / b.separacion) * 1000 * valorAncho, valorAncho * 1000, util, fcd, fyd);
  d.bloque("Lo que aguanta la sección", { nota: "El hormigón comprimido se toma como un bloque uniforme de 0,8·x de alto." });
  d.paso("As", "A_{s}", `${getBarArea(b.diametro)}/${b.separacion}*1000${ancho === "1" ? "" : `*${ancho}`}`, ancho === "1" ? "mm²/m" : "mm²", { que: ancho === "1" ? texto(b) : `${texto(b)} en todo el ancho` });
  d.paso("d", "d", formulaUtil, "mm", { que: "Canto útil", modulo: util });
  d.paso("x", "x", `As*fyd/(0.8*${ancho === "1" ? "" : `${ancho}*`}1000*fcd)`, "mm", { que: "Fibra neutra: la que equilibra las fuerzas" });
  d.paso("xl", "x_{lím}", "0.0035/(0.0035 + fyd/200000)*d", "mm", { que: "Hasta aquí el acero llega a plastificar" });
  if (r.sobrearmada) return [null, true];
  d.paso("MRd", "M_{Rd}", "As*fyd*(d - 0.4*x)/1000000", ancho === "1" ? "kN·m/m" : "kN·m", { articulo: `${A}§6.1`, modulo: r.MRd });
  d.bloque("Comparación");
  return [d.paso("u", "η", "M/MRd", "", uso), false];
}

/** El cortante sin cercos. `por`: el área por metro de la armadura traccionada, escrita. Deja `VR`. */
export function resisteCortante(d: Desarrollo, fck: number, por: string, que: string, ancho: string, util: number, VR: number): void {
  d.bloque("Lo que aguanta el hormigón", { nota: "Sin cercos." });
  d.dato("fck", "f_{ck}", fck, "N/mm²", { que: "Hormigón" });
  d.dato("dv", "d", util, "mm", { que: "Canto útil" });
  d.paso("ro", "ρ_{l}", `min(${por}/(1000*dv), 0.02)`, "", { que: `Cuantía de la armadura traccionada: ${que}` });
  d.paso("k", "k", "min(1 + sqrt(200/dv), 2)", "", { que: "Efecto del canto" });
  d.paso("vc", "v_{c}", "max(0.18/1.5*k*(100*ro*fck)^(1/3), 0.035*k^1.5*sqrt(fck))", "N/mm²", { que: "Sin menos que la mínima", articulo: `${A}§6.2.2(1)` });
  d.paso("VR", "V_{Rd,c}", `vc*${ancho}*dv/1000`, ancho === "1000" ? "kN/m" : "kN", { articulo: `${A}(6.2)`, modulo: VR });
  d.bloque("Comparación");
}
