/**
 * JU3 (`docs/fem3d/justificacion.md`): el desarrollo del punzonamiento de una losa junto a un pilar o en la punta de
 * un muro (CE Anejo 19 §6.4). La demanda con su β, el perímetro crítico, lo que aguantan el hormigón y los cercos,
 * la disposición de éstos, el ábaco y la placa de un pilar de acero.
 *
 * Se repite `comprobarPunzonamiento` con la misma demanda y el mismo armado, y de ella salen la geometría y los
 * momentos de la combinación que manda (`DetallePunzonamiento`).
 */
import { getBarArea } from "../concreta/data/rebar.ts";
import { getConcrete, getFyd } from "../concreta/data/materials.ts";
import { K_MAX_CS, sidesForPosition } from "../concreta/lib/calculations/punching.ts";
import { distanciaDePerimetro, filasDeCercos, perimetroADistancia } from "../concreta/lib/calculations/punchingGeometria.ts";
import type { Consultas } from "../../compilador/consultas.ts";
import type { Vec2 } from "../../compilador/fisico.ts";
import { GAMMA_M0 } from "../acero/perfil.ts";
import { comprobarPunzonamiento, kExcentricidad, type ArmadoPunzonamiento, type CasoPunzonamiento, type DetallePunzonamiento, type FilaPunzonamiento } from "../comprobar/punzonamiento.ts";
import type { DemandaPunzonamiento } from "../demandas/punzonamiento.ts";
import { fyChapa, vueloPlaca } from "../placas.ts";
import { Desarrollo, NoCuadra } from "./desarrollo.ts";
import { combinacionDe, desglosar, type Solicitacion } from "./solicitacion.ts";

const A = "CE Anejo 19 ";
const uso = { que: "Aprovechamiento" };

export interface DesarrolloPunzonamiento {
  d: Desarrollo;
  u: number;
  limita?: string;
  fila: FilaPunzonamiento;
  detalle: DetallePunzonamiento;
}

class Union {
  readonly d = new Desarrollo();
  readonly D: DemandaPunzonamiento;
  readonly a: ArmadoPunzonamiento;
  readonly c: CasoPunzonamiento;
  readonly x: DetallePunzonamiento;
  constructor(D: DemandaPunzonamiento, a: ArmadoPunzonamiento, c: CasoPunzonamiento, x: DetallePunzonamiento) {
    this.D = D;
    this.a = a;
    this.c = c;
    this.x = x;
  }
  get deMuro(): boolean {
    return !!this.x.punta;
  }

  canto(): void {
    const { d, D, a, c } = this;
    const parrilla = (D.reticular ? a.losa.abacos : a.losa.base)!;
    const [ox, oy] = c.cara === "superior" ? [parrilla["x-sup"], parrilla["y-sup"]] : [parrilla["x-inf"], parrilla["y-inf"]];
    d.bloque("Canto útil");
    d.dato("h", "h", 1000 * D.espesor, "mm", { que: "Canto de la losa" });
    d.dato("r", "r", a.recubrimiento, "mm", { que: "Recubrimiento" });
    d.dato("ox", "Ø_{x}", ox?.diametro ?? 0, "mm", { que: "Barras según X, las de fuera" });
    d.dato("oy", "Ø_{y}", oy?.diametro ?? 0, "mm", { que: "Barras según Y, por dentro" });
    d.paso("d", "d", "((h - r - ox/2) + (h - r - ox - oy/2))/2", "mm", { que: "La media de las dos direcciones", articulo: `${A}(6.32)`, modulo: c.d });
  }

  /** El área cargada, u1 y su parte eficaz. Deja `u1`. */
  perimetro(): void {
    const { d, c, x } = this;
    if (this.deMuro) {
      d.bloque("Perímetro crítico", { nota: "El Código no dice cómo se comprueba la punta de un muro. Se aplica su método con las reglas del anejo nacional alemán de la norma europea: cuenta el frente del muro y un trozo de cada cara, y el perímetro queda abierto hacia el muro." });
      d.dato("cf", "c_{1}", x.area.forma && x.area.forma.tipo === "rectangulo" ? 1000 * x.area.forma.b : 0, "mm", { que: "Espesor del muro" });
      d.dato("cl", "c_{2}", x.area.forma && x.area.forma.tipo === "rectangulo" ? 1000 * x.area.forma.h : 0, "mm", { que: "Lo que cuenta a lo largo de cada cara" });
      d.dato("u1", "u_{1}", c.u1Eficaz, "mm", { que: "A 2·d, sin lo que cae fuera de la losa o tapan los huecos" });
      return;
    }
    const donde = { interior: "Pilar interior: el perímetro lo rodea entero.", borde: "Pilar de borde: el perímetro muere en el borde de la losa.", esquina: "Pilar de esquina: el perímetro muere en los dos bordes." }[c.posicion];
    const retranqueado = c.posicion === "interior" ? "" : " Si el pilar está separado del borde, su lado se cuenta hasta el borde.";
    d.bloque("Perímetro crítico", { nota: donde + retranqueado });
    if (c.circular) {
      d.dato("cx", "D", c.cx, "mm", { que: "Diámetro del pilar" });
      d.paso("u1", "u_{1}", "pi*(cx + 4*d)", "mm", { que: "A 2·d de la cara", articulo: `${A}§6.4.2`, modulo: c.u1 });
    } else {
      const [px, py] = c.posicion === "borde" ? ["El lado paralelo al borde", "El lado perpendicular"] : ["Un lado", "El otro"];
      d.dato("cx", "c_{x}", c.cx, "mm", { que: px });
      d.dato("cy", "c_{y}", c.cy, "mm", { que: py });
      d.paso("u1", "u_{1}", c.posicion === "interior" ? "2*(cx + cy) + 4*pi*d" : c.posicion === "borde" ? "cx + 2*cy + 2*pi*d" : "cx + cy + pi*d", "mm", { que: "A 2·d de la cara", articulo: `${A}§6.4.2`, modulo: c.u1 });
    }
    if (Math.abs(c.u1Eficaz - c.u1) > 1e-6 * c.u1) d.dato("u1e", "u_{1,ef}", c.u1Eficaz, "mm", { que: "Sin lo que tapan los huecos cercanos o cae fuera de la losa", articulo: `${A}§6.4.2(3)` });
  }
  get eficaz(): string {
    return this.d.tiene("u1e") ? "u1e" : "u1";
  }

  /** El término de una excentricidad: k·E·u1/W1, kN. */
  private termino(id: string, E: number, c1: number, c2: number, que: string, paraleloAlBorde = false): string {
    const { d } = this;
    d.dato(`E${id}`, `M_{${id}}`, E, "kN·m", { que });
    d.dato(`a${id}`, `c_{1,${id}}`, c1, "mm", { que: "Lado en la dirección de la excentricidad" });
    d.dato(`b${id}`, `c_{2,${id}}`, c2, "mm", { que: "El otro" });
    d.dato(`k${id}`, `k_{${id}}`, kExcentricidad(paraleloAlBorde ? c1 / (2 * c2) : c1 / c2), "", { que: "Parte del momento que pasa por cortante, según la proporción de los lados", articulo: `${A}tabla 6.1` });
    if (paraleloAlBorde) d.paso(`W${id}`, `W_{1,${id}}`, `b${id}^2/4 + a${id}*b${id} + 4*a${id}*d + 8*d^2 + pi*d*b${id}`, "mm²", { articulo: `${A}(6.45)` });
    else d.paso(`W${id}`, `W_{1,${id}}`, `a${id}^2/2 + a${id}*b${id} + 4*b${id}*d + 16*d^2 + 2*pi*d*a${id}`, "mm²", { articulo: `${A}(6.41)` });
    return `k${id}*1000*E${id}*u1/W${id}`;
  }

  /** VEd y β. Deja `V` y `be`. */
  demanda(): void {
    const { d, D, c, x } = this;
    const quien = this.deMuro ? "al muro junto a su punta" : "al pilar";
    d.bloque("Carga que punzona");
    d.dato("V", "V_{Ed}", c.VEd, "kN", { que: c.cara === "superior" ? `Lo que la losa${D.vigasPlanas.length ? " y sus vigas planas pasan" : " pasa"} ${quien}` : "Lo que el pilar carga sobre la losa" });
    if (x.punta) {
      d.dato("be", "β", x.punta.beta, "", { que: x.punta.beta > 1.4 ? "Con losa por un solo lado del muro, el de un pilar de esquina" : "El de la punta de un muro", articulo: "Anejo alemán de la EN 1992-1-1" });
      return;
    }
    const { g, area, E, aE } = x;
    const punto = (u: Vec2) => E[0] * u[0] + E[1] * u[1];
    const amp = (u: Vec2) => Math.abs(u[0]) * aE[0] + Math.abs(u[1]) * aE[1];
    const abs = (u: Vec2) => Math.abs(punto(u)) + amp(u);
    const fuera = (u: Vec2) => Math.max(0, punto(u) + amp(u));
    const enBorde = g.posicion !== "interior";
    d.bloque("β, el efecto de los momentos", { nota: `El momento que la losa pasa al pilar carga más un lado del perímetro que el otro. Los momentos, respecto al centro del pilar.${enBorde ? " Hacia un borde libre sólo cuenta la excentricidad que va hacia él: la que va hacia dentro de la losa ya la cubre el perímetro reducido." : ""}` });
    // De dónde sale cada uno con el sismo: la parte de las demás cargas (con su sentido) y la del sismo
    const partes = (u: Vec2) => (amp(u) > 0 ? `: ${dec(punto(u))} de las demás cargas y ${dec(amp(u))} del sismo` : "");
    if (g.posicion === "interior" && g.circular) {
      d.dato("E", "M", Math.hypot(abs([1, 0]), abs([0, 1])), "kN·m", { que: "Momento que pasa, el de las dos direcciones" });
      d.paso("be", "β", "1 + 0.6*pi*1000*E/(V*(cx + 4*d))", "", { articulo: `${A}(6.42)`, modulo: c.beta });
      return;
    }
    if (g.posicion === "interior") {
      const terminos = [this.termino("h", abs(area.ez), g.h, g.b, `Momento según el canto del pilar${partes(area.ez)}`), this.termino("b", abs(area.ey), g.b, g.h, `Momento según su ancho${partes(area.ey)}`)];
      d.paso("be", "β", `1 + (${terminos.join(" + ")})/V`, "", { que: "Suma de las dos direcciones", articulo: `${A}(6.39)`, modulo: c.beta });
      return;
    }
    const terminos: string[] = [];
    if (g.posicion === "borde") {
      const l = g.libres[0]!;
      d.paso("us", "u_{1}*", "cx + 2*min(1.5*d, 0.5*cy) + 2*pi*d", "mm", { que: "Perímetro reducido del pilar de borde", articulo: `${A}§6.4.3(4)` });
      terminos.push(this.termino("p", abs(l.t), l.c1, l.c2, `Momento con la excentricidad paralela al borde${partes(l.t)}`, true));
      if (fuera(l.n) > 0) terminos.push(this.termino("n", fuera(l.n), l.c1, l.c2, `Momento con la excentricidad hacia el borde (${rumbo(l.n)})${partes(l.n)}`));
    } else {
      d.paso("us", "u_{1}*", "min(1.5*d, 0.5*cx) + min(1.5*d, 0.5*cy) + pi*d", "mm", { que: "Perímetro reducido del pilar de esquina", articulo: `${A}§6.4.3(5)` });
      g.libres.forEach((l, i) => {
        if (fuera(l.n) > 0) terminos.push(this.termino(String(i + 1), fuera(l.n), l.c1, l.c2, `Momento con la excentricidad hacia ${i ? "el otro borde" : "un borde"} (${rumbo(l.n)})${partes(l.n)}`));
      });
    }
    d.paso("be", "β", `u1/us${terminos.length ? ` + (${terminos.join(" + ")})/V` : ""}`, "", { ...(g.posicion === "esquina" && !terminos.length ? { que: "La excentricidad va hacia dentro: ya la cuenta el perímetro reducido" } : {}), articulo: `${A}${g.posicion === "borde" ? "(6.44)" : "(6.46)"}`, modulo: c.beta });
  }

  tension(): void {
    this.d.bloque("Tensión en el perímetro crítico");
    this.d.paso("vEd", "v_{Ed}", `be*V*1000/(${this.eficaz}*d)`, "N/mm²", { articulo: `${A}(6.38)`, modulo: this.c.resultado.vEd });
  }

  /** Lo que aguanta el hormigón. Deja `vRdc`. */
  hormigon(): string {
    const { d, D, c } = this;
    const r = c.resultado;
    d.bloque("Lo que aguanta el hormigón", { nota: "La armadura de flexión es la media en el ancho cargado más 3·d a cada lado, con los refuerzos que pasan por él." });
    d.dato("fck", "f_{ck}", c.entrada.fck, "N/mm²", { que: `Hormigón de la losa ${D.losa}` });
    d.dato("Ax", "A_{s,x}", c.as[0], "mm²/m", { que: `Armadura ${c.cara} según X` });
    d.dato("Ay", "A_{s,y}", c.as[1], "mm²/m", { que: `Armadura ${c.cara} según Y` });
    d.paso("ro", "ρ_{l}", "min(sqrt(Ax*Ay)/(1000*d), 0.02)", "", { que: "Cuantía de las dos direcciones", articulo: `${A}§6.4.4(1)`, modulo: r.rhoL });
    d.paso("k", "k", "min(1 + sqrt(200/d), 2)", "", { que: "Efecto del canto", modulo: r.k });
    d.paso("vm", "v_{mín}", "0.035*k^1.5*sqrt(fck)", "N/mm²", { que: "Lo que aguanta como mínimo", modulo: r.vMin });
    d.paso("vRdc", "v_{Rd,c}", "max(0.18/1.5*k*(100*ro*fck)^(1/3), vm)", "N/mm²", { articulo: `${A}(6.47)`, modulo: r.vRdc });
    return r.vRdcFormula !== undefined && r.vRdcFormula < r.vMin ? "la resistencia mínima del hormigón, que no depende de la armadura" : "el hormigón, con la armadura de flexión que tiene";
  }

  /** uout y a qué distancia de la cara queda. Deja `aout`. */
  uout(): void {
    const { d, c } = this;
    d.bloque("Hasta dónde hacen falta cercos");
    d.paso("uo", "u_{out}", `be*u1/${this.eficaz}*V*1000/(vRdc*d)`, "mm", { que: "Perímetro en que ya basta el hormigón", articulo: `${A}(6.54)`, modulo: this.deMuro ? undefined : c.resultado.uout });
    if (this.deMuro) {
      d.dato("ao", "a_{out}", distanciaDePerimetro({ cx: c.cx, cy: c.cy, circular: c.circular, position: c.posicion }, c.resultado.uout), "mm", { que: "Su distancia a la cara del muro" });
      return;
    }
    d.paso("ao", "a_{out}", `max(0, ${c.circular ? "(uo/pi - cx)/2" : c.posicion === "borde" ? "(uo - cx - 2*cy)/pi" : c.posicion === "esquina" ? "2*(uo - cx - cy)/pi" : "(uo - 2*(cx + cy))/(2*pi)"})`, "mm", { que: "Su distancia a la cara" });
  }
}

/** Hacia dónde mira un borde, en los ejes generales: «−X», «+Y» o su ángulo. */
function rumbo(n: Vec2): string {
  const ejes: [number, string][] = [[n[0], "+X"], [-n[0], "−X"], [n[1], "+Y"], [-n[1], "−Y"]];
  return ejes.find(([c]) => c > 0.999)?.[1] ?? `a ${dec((Math.atan2(n[1], n[0]) * 180) / Math.PI)}° de X`;
}
const dec = (x: number): string => x.toFixed(2).replace(".", ",").replace("-", "−");

/** El desarrollo de una fila; null si no lo tiene. */
export function desarrolloPunzonamiento(D: DemandaPunzonamiento, a: ArmadoPunzonamiento, id: string): DesarrolloPunzonamiento | null {
  const vistos: DetallePunzonamiento[] = [];
  const r = comprobarPunzonamiento(D, a, (x) => vistos.push(x));
  const fila = r.filas.find((f) => f.id === id);
  if (!fila) throw new NoCuadra(`la comprobación ya no da la fila ${id}`);
  const caso = r.casos.find((c) => c.cara === fila.cara);
  const detalle = vistos.find((x) => x.cara === fila.cara);
  if (!caso || !detalle) return null;
  const U = new Union(D, a, caso, detalle);
  const x = filaDe(U, id.split("/")[1]!);
  return x && { ...x, d: U.d, fila, detalle };
}

function filaDe(U: Union, id: string): { u: number; limita?: string } | null {
  const { d, c, a, D, x } = U;
  const r = c.resultado;
  const cociente = (formula: string) => d.paso("u", "η", formula, "", uso);
  const cercos = a.cercos;
  switch (id) {
    case "punz-ved-vrdc": {
      U.canto();
      U.perimetro();
      U.demanda();
      U.tension();
      const limita = U.hormigon();
      d.bloque("Comparación", cercos ? { nota: "Con cercos esta comprobación no decide: el exceso lo llevan ellos." } : {});
      return { u: cociente("vEd/vRdc"), limita };
    }
    case "punz-ved-vrdcs": {
      if (!cercos || r.vRdcs === undefined) return null;
      U.canto();
      U.perimetro();
      U.demanda();
      U.tension();
      U.hormigon();
      d.bloque("Con cercos", { nota: "El hormigón cuenta a tres cuartas partes y los cercos ponen el resto, sin pasar de 1,5 veces lo que aguanta el hormigón solo." });
      const n = sidesForPosition(c.posicion);
      d.dato("fyk", "f_{ywk}", c.entrada.fywk, "N/mm²", { que: "Acero de los cercos" });
      d.paso("fw", "f_{ywd,ef}", "min(250 + 0.25*d, fyk/1.15)", "N/mm²", { que: "La tensión a la que llegan, que depende del canto", articulo: `${A}§6.4.5(1)` });
      d.dato("sr", "s_{r}", cercos.separacion, "mm", { que: "Entre dos perímetros de cercos" });
      d.paso("Asw", "A_{sw}", `${n}*${cercos.ramas}*${getBarArea(cercos.diametro)}`, "mm²", { que: `Un perímetro: ${n} caras con ${cercos.ramas} ramas de Ø${cercos.diametro}`, modulo: r.aswPerRow });
      if (U.deMuro) d.dato("u1n", "u_{1}′", r.u1, "mm", { que: "Perímetro entero, sin descontar bordes ni huecos" });
      const u1 = U.deMuro ? "u1n" : "u1";
      d.paso("vcs", "v_{cs}", `0.75*vRdc + 1.5*d/sr*Asw*fw/(${u1}*d)`, "N/mm²", { articulo: `${A}(6.52)`, modulo: r.vRdcsBruto! });
      d.paso("vRdcs", "v_{Rd,cs}", `min(vcs, ${K_MAX_CS}*vRdc)`, "N/mm²", { articulo: `${A}(6.52)`, modulo: r.vRdcs });
      d.bloque("Comparación");
      return { u: cociente("vEd/vRdcs"), limita: r.vRdcsBruto! > r.vRdcs ? "el tope de 1,5 veces el hormigón solo: más cercos no suben la resistencia" : "los cercos" };
    }
    case "punz-ved-max": {
      U.canto();
      U.perimetro();
      U.demanda();
      d.bloque("Tensión en la cara", { nota: `Junto a la cara ${U.deMuro ? "del muro" : "del pilar"}, el hormigón se aplasta en bielas inclinadas: no se arregla con cercos.` });
      if (x.punta) d.dato("u0", "u_{0}", x.punta.u0, "mm", { que: "Perímetro de la cara con losa delante" });
      else d.paso("u0", "u_{0}", c.circular ? "pi*cx" : c.posicion === "interior" ? "2*(cx + cy)" : c.posicion === "borde" ? "min(cx + 3*d, cx + 2*cy)" : "min(3*d, cx + cy)", "mm", { que: "Perímetro de la cara", articulo: `${A}§6.4.5(3)`, modulo: r.u0 });
      d.paso("v0", "v_{Ed,0}", `be${d.tiene("u1e") ? "*u1/u1e" : ""}*V*1000/(u0*d)`, "N/mm²", { articulo: `${A}(6.53)`, modulo: r.vEd0 });
      d.bloque("Lo que aguantan las bielas");
      d.dato("fck", "f_{ck}", c.entrada.fck, "N/mm²");
      d.dato("fcd", "f_{cd}", getConcrete(c.entrada.fck).fcd, "N/mm²", { que: "Con γ_{c} = 1,5" });
      d.paso("nu", "ν", "0.6*(1 - fck/250)", "", { articulo: `${A}(6.6)` });
      d.paso("vm", "v_{Rd,máx}", "0.4*nu*fcd", "N/mm²", { articulo: `${A}§6.4.5(3)`, modulo: r.vRdmax });
      d.bloque("Comparación");
      return { u: cociente("v0/vm") };
    }
    case "punz-rho-min":
      U.canto();
      d.bloque("Armadura mínima", { nota: "La que aguanta el momento que fisura la losa, en un metro." });
      d.dato("Ax", "A_{s,x}", c.as[0], "mm²/m", { que: `Armadura ${c.cara} según X` });
      d.dato("Ay", "A_{s,y}", c.as[1], "mm²/m", { que: `Armadura ${c.cara} según Y` });
      d.paso("ro", "ρ_{l}", "sqrt(Ax*Ay)/(1000*d)");
      d.dato("fctm", "f_{ctm}", getConcrete(c.entrada.fck).fctm, "N/mm²", { que: `Tracción media del hormigón de f_{ck} = ${c.entrada.fck} N/mm²` });
      d.dato("fyd", "f_{yd}", getFyd(c.entrada.fyk), "N/mm²");
      d.paso("ffl", "f_{ctm,fl}", "max((1.6 - h/1000)*fctm, fctm)", "N/mm²", { que: "Resistencia a flexotracción", articulo: `${A}(3.23)` });
      d.paso("rm", "ρ_{l,mín}", "1000*h^2/6/(0.8*h)*ffl/fyd/(1000*d)", "", { articulo: `${A}(9.1)`, modulo: r.rhoLMin });
      return { u: cociente("rm/ro") };
    case "punz-sr-max":
      if (!cercos) return null;
      U.canto();
      d.bloque("Separación entre perímetros de cercos");
      d.dato("s", "s_{r}", cercos.separacion, "mm");
      d.paso("m", "s_{r,máx}", "0.75*d", "mm", { articulo: `${A}§9.4.3(1)` });
      return { u: cociente("s/m") };
    case "punz-st-max":
    case "punz-asw-min": {
      if (!cercos) return null;
      const modulo = { cx: c.cx, cy: c.cy, circular: c.circular, position: c.posicion };
      const n = sidesForPosition(c.posicion) * cercos.ramas;
      const rs = filasDeCercos(c.d, cercos.separacion, distanciaDePerimetro(modulo, r.uout));
      const lim = (q: number) => (q <= 2 * c.d + 1e-9 ? 1.5 : 2);
      const st = (q: number) => perimetroADistancia(modulo, q) / n;
      const peor = id === "punz-st-max" ? rs.reduce((p, q) => (st(q) / lim(q) > st(p) / lim(p) ? q : p)) : rs.reduce((p, q) => (st(q) > st(p) ? q : p));
      U.canto();
      d.bloque("Ramas de cada perímetro", { nota: "Los cercos van en radial, con sus ramas repartidas a lo largo de cada perímetro." });
      d.dato("q", "a", peor, "mm", { que: `Del perímetro que manda (de ${rs.length}) a la cara` });
      d.dato("ua", "u_{a}", perimetroADistancia(modulo, peor), "mm", { que: "Lo que mide" });
      d.paso("n", "n", `${sidesForPosition(c.posicion)}*${cercos.ramas}`, "", { que: "Ramas por perímetro" });
      d.paso("st", "s_{t}", "ua/n", "mm", { que: "Separación entre ramas" });
      if (id === "punz-st-max") {
        d.paso("m", "s_{t,máx}", `${lim(peor)}*d`, "mm", { que: lim(peor) === 1.5 ? "Dentro del perímetro crítico" : "Fuera del perímetro crítico", articulo: `${A}§9.4.3(1)` });
        return { u: cociente("st/m") };
      }
      d.bloque("Sección mínima de una rama");
      d.dato("sr", "s_{r}", cercos.separacion, "mm", { que: "Entre perímetros" });
      d.dato("fck", "f_{ck}", c.entrada.fck, "N/mm²");
      d.dato("fyk", "f_{ywk}", c.entrada.fywk, "N/mm²");
      d.dato("Aw", "A_{sw,1}", getBarArea(cercos.diametro), "mm²", { que: `Una rama Ø${cercos.diametro}` });
      d.paso("m", "A_{sw,mín}", "0.08*sqrt(fck)/fyk*sr*st/1.5", "mm²", { articulo: `${A}(9.11)` });
      return { u: cociente("m/Aw") };
    }
    case "abaco-u1":
    case "abaco-uout": {
      const hasta = 1000 * Math.min(...x.area.abaco!.filter((_, i) => !x.g.libre[i]));
      U.canto();
      if (id === "abaco-uout") {
        U.perimetro();
        U.demanda();
        U.hormigon();
        U.uout();
      }
      d.bloque("El ábaco", { nota: id === "abaco-u1" ? "El perímetro crítico tiene que caer en la zona maciza." : "Los cercos, y el perímetro en que ya no hacen falta, tienen que caer en la zona maciza." });
      if (id === "abaco-u1") d.paso("ao", "2·d", "2*d", "mm", { que: "Del perímetro crítico a la cara" });
      d.dato("m", "a_{ábaco}", hasta, "mm", { que: `De la cara ${U.deMuro ? "del muro" : c.presionPlaca !== undefined ? "de la placa" : "del pilar"} al borde más cercano del ábaco` });
      return { u: cociente("ao/m") };
    }
    case "placa-espesor":
    case "placa-presion": {
      const placa = a.placa;
      const perfil = x.area.perfil;
      if (!placa || !perfil?.grado || c.presionPlaca === undefined) return null;
      d.bloque("La placa del pilar", { nota: "La presión cuenta la carga repartida en la placa y la parte de los momentos que pasa por ella." });
      d.dato("p", "p", c.presionPlaca, "N/mm²", { que: `La mayor presión bajo la placa de ${placa.a} × ${placa.b} mm` });
      if (id === "placa-presion") {
        d.dato("fck", "f_{ck}", D.material.tipo === "hormigon" ? D.material.fck : 0, "N/mm²", { que: "Hormigón de la losa" });
        d.paso("m", "f_{jd}", "2/3*fck/1.5", "N/mm²", { que: "Lo que aguanta el hormigón bajo la placa", articulo: "CE Anejo 26 §6.2.5(7)" });
        return { u: cociente("p/m") };
      }
      d.dato("c", "c", vueloPlaca(perfil, placa), "mm", { que: "Del perfil al punto más lejano de la placa" });
      d.dato("fy", "f_{y}", fyChapa(perfil.grado, placa.t), "N/mm²", { que: `Acero ${perfil.grado} con ese espesor` });
      d.dato("gm", "γ_{M0}", GAMMA_M0);
      d.paso("tm", "t_{mín}", "c*sqrt(3*p*gm/fy)", "mm", { que: "El que hace falta para que cargue entera", articulo: "CE Anejo 26 §6.2.5(4)" });
      d.dato("t", "t", placa.t, "mm", { que: "Espesor de la placa" });
      return { u: cociente("tm/t") };
    }
  }
  return null;
}

const COMPONENTES_UNION = [
  { nombre: "V", unidad: "kN" },
  { nombre: "Mx", unidad: "kN·m" },
  { nombre: "My", unidad: "kN·m" },
] as const;

/** De qué hipótesis sale lo que la losa pasa al pilar (o a la punta de un muro) en la combinación de la fila. */
export function solicitacionPunzonamiento(q: Consultas, D: DemandaPunzonamiento, r: DesarrolloPunzonamiento): Solicitacion | undefined {
  const { fila, detalle } = r;
  if (!fila.comb) return undefined;
  const c = combinacionDe(q, fila.comb);
  if (!c) throw new NoCuadra(`no está la combinación ${fila.comb}`);
  const signo = fila.cara === "superior" ? -1 : 1;
  const de = (x: { estatica: Float64Array; sismo: Float64Array } | undefined, lineal: boolean, momentos: boolean) => {
    if (!x) throw new NoCuadra("no sale lo que pasa cada hipótesis");
    const y = lineal ? x.estatica : x.sismo;
    return [lineal ? signo * y[0]! : y[0]!, momentos ? y[1]! : 0, momentos ? y[2]! : 0];
  };
  const P = D.punta;
  if (P) {
    const nudo = P.acumulado.find((x) => x.combos.includes(detalle.combo));
    if (!nudo) return undefined;
    const alcance = P.acumulado[P.acumulado.length - 1]!.s;
    return desglosar(q, c, [0], `hasta ${nudo.s.toFixed(2).replace(".", ",")} m de la punta del muro`, (uno) => {
      const x = q.punzonamientoPunta(P.muro, P.extremo, D.losa, alcance, [uno]);
      return de(x.valido ? x.valor?.acumulado.find((y) => Math.abs(y.s - nudo.s) < 1e-9)?.combos[0] : undefined, q.sup.esLineal(uno), false);
    }, [signo * detalle.combo.Fz + detalle.combo.aFz, 0, 0], COMPONENTES_UNION);
  }
  const combo = D.combos.find((x) => x.nombre === fila.comb);
  if (!combo) return undefined;
  const s = desglosar(q, c, [0, 1, 2], `en ${D.planta}`, (uno) => {
    const x = q.punzonamiento(D.pilar, D.planta, [uno]);
    return de(x.valido ? x.valor?.[0] : undefined, q.sup.esLineal(uno), true);
  }, [signo * combo.Fz + combo.aFz, combo.Mx + combo.aMx, combo.My + combo.aMy], COMPONENTES_UNION);
  const corrido = Math.hypot(D.punto[0] - detalle.area.c[0], D.punto[1] - detalle.area.c[1]) > 1e-6;
  return { ...s, nota: [s.nota, `V, la carga que punzona. Mx y My, los momentos de la losa sobre el pilar en los ejes generales${corrido ? ", respecto a su eje de cálculo; más abajo van respecto al centro de la sección" : ""}.`].filter(Boolean).join(" ") };
}
