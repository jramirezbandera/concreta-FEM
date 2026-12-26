/**
 * JU5 (`docs/fem3d/justificacion.md` §10): el desarrollo de las comprobaciones de una pieza de acero, CE Anejo 22:
 * la clase, la sección (compresión, tracción, flexión, cortante, torsión), el pandeo, el vuelco, la interacción y la
 * flecha. La misma cuenta para un pilar, una viga, una vigueta o una barra: la fila dice de qué sale (`origenDe`).
 *
 * Los números son los de los módulos (`calcSteelColumn`, `calcSteelBeam`) llamados otra vez con esa entrada.
 */
import type { PiezaClase } from "../concreta/lib/sections/types.ts";
import { calcSteelBeam } from "../concreta/lib/calculations/steelBeams.ts";
import { calcSteelColumn, type SteelColumnResult } from "../concreta/lib/calculations/steelColumns.ts";
import { C1_MAXIMO } from "../acero/c1.ts";
import { areaCortanteY, E_ACERO, G_ACERO, GAMMA_M0, GAMMA_M1, limiteElastico, tensionTorsion, type PerfilAcero, type PerfilTraccion } from "../acero/perfil.ts";
import { abolladuraAlmas, entradaColumna, type OrigenColumna } from "../comprobar/pilaresAcero.ts";
import { C2_CARGA, entradaViga, type OrigenFlecha, type OrigenVigaAcero } from "../comprobar/vigasAcero.ts";
import { Desarrollo, type TablaJustificacion } from "./desarrollo.ts";

const A = "CE Anejo 22 ";
const uso = { que: "Aprovechamiento" };
const MINIMO = 1e-6;
/** Una flecha menor que esto, mm, es redondeo. */
export const RUIDO_FLECHA = 1e-9;

/** La tracción de un angular o un UPN solo. */
export interface OrigenTraccion {
  que: "traccion";
  p: PerfilTraccion;
  N: number;
}
export type OrigenAcero = OrigenColumna | OrigenVigaAcero | OrigenFlecha | OrigenTraccion;

export interface DesarrolloAcero {
  d: Desarrollo;
  /** El aprovechamiento; null en una fila que sólo informa. */
  u: number | null;
  limita?: string;
  /** Las componentes que solicitan ([N, Vy, Vz, T, My, Mz]) y sus esfuerzos en la comprobación; sin ellas, nada que desglosar. */
  de?: { columnas: number[]; esfuerzos: readonly number[] };
}

const n = (x: number, k = 1) => (Number.isFinite(x) ? x.toFixed(k).replace(".", ",") : "—");

const PIEZA: Record<PiezaClase["id"], string> = { ala: "Ala", alma: "Alma", "paredes-b": "Paredes del ancho", "paredes-h": "Paredes del canto", alas: "Alas", almas: "Almas", tubo: "Tubo" };
const REPARTO: Record<PiezaClase["reparto"], string> = { compresion: "comprimida", flexion: "a flexión", combinado: "a flexión y compresión" };

function tablaClases(piezas: readonly PiezaClase[]): TablaJustificacion {
  const tubo = piezas.some((x) => x.id === "tubo");
  return {
    cabecera: ["Pieza", tubo ? "D (mm)" : "c (mm)", "t (mm)", tubo ? "D/(t·ε²)" : "c/(t·ε)", "Clase 1", "Clase 2", "Clase 3", "Es"],
    filas: piezas.map((x) => [`${PIEZA[x.id]}, ${REPARTO[x.reparto]}`, n(x.c), n(x.t), n(x.esbeltez), ...x.limites.map((l) => `≤ ${n(l)}`), `clase ${x.clase}`]),
  };
}

/** Las cuentas comunes a las filas de una pieza. */
class Pieza {
  readonly d = new Desarrollo();
  readonly p: PerfilAcero;
  constructor(p: PerfilAcero) {
    this.p = p;
  }
  get s() {
    return this.p.seccion;
  }

  perfil(): void {
    const { d, p, s } = this;
    d.bloque(`Perfil ${p.texto}`);
    if (d.tiene("fy")) return;
    d.dato("fy", "f_{y}", limiteElastico(p.grado, s.tf), "N/mm²", { que: "Límite elástico", ...(s.tf > 16 ? { nota: "10 N/mm² menos que el nominal: hay chapas de más de 16 mm" } : {}) });
    d.dato("gM0", "γ_{M0}", GAMMA_M0, "", { articulo: `${A}§6.1` });
  }
  area(): void {
    if (!this.d.tiene("A")) this.d.dato("A", "A", 100 * this.s.A, "mm²", { que: "Área del perfil" });
  }
  gM1(): void {
    if (!this.d.tiene("gM1")) this.d.dato("gM1", "γ_{M1}", GAMMA_M1, "", { articulo: `${A}§6.1` });
  }
  /** El módulo resistente con el que se calcula, cm³. */
  modulo(eje: "y" | "z", clase: number): void {
    const { d, s } = this;
    if (d.tiene(`W${eje}`)) return;
    const pl = clase <= 2;
    d.dato(`W${eje}`, `W_{${pl ? "pl" : "el"},${eje}}`, eje === "y" ? (pl ? s.Wpl_y : s.Wel_y) : pl ? s.Wpl_z : s.Wel_z, "cm³", { que: `Módulo ${pl ? "plástico" : "elástico"}: la sección es de clase ${clase}` });
  }

  clase(clase: number, piezas: readonly PiezaClase[] | undefined, nota?: string): DesarrolloAcero {
    const { d } = this;
    this.perfil();
    d.paso("eps", "ε", "sqrt(235/fy)", "", { articulo: `${A}tabla 5.2` });
    d.bloque("Cada chapa frente a la tabla 5.2", { ...(piezas ? { tabla: tablaClases(piezas) } : {}), ...(nota ? { nota } : {}) });
    d.dato("c", "Clase", clase, "", { que: clase <= 2 ? "La peor de las chapas: la sección llega a plastificar entera" : clase === 3 ? "La peor de las chapas: se calcula con el módulo elástico" : "La peor de las chapas: se abolla antes de llegar al límite elástico y no se comprueba", articulo: `${A}§5.5.2` });
    return { d, u: null };
  }

  /** La resistencia a flexión en un plano. Deja `MRd<eje>`. */
  flexion(eje: "y" | "z", clase: number, modulo: number): void {
    this.modulo(eje, clase);
    this.d.paso(`MRd${eje}`, `M_{${eje},Rd}`, `W${eje}*fy/gM0/1000`, "kN·m", { articulo: `${A}§6.2.5`, modulo });
  }

  /** Área de cortante y resistencia, en el canto («z») o en el ancho («y»). Deja `VRd`. */
  /** La abolladura por cortante de las almas esbeltas (CE Anejo 25 §5.2). Deja `VbRd` y devuelve η, con `V` ya dado. */
  abolladura(eje: "y" | "z", comparar = true): number {
    const { d, s } = this;
    const [h, tf, tw] = eje === "z" ? [s.h, s.tf, s.tw] : [s.b, s.tw, s.tf];
    const almas = s.kind === "I" ? 1 : 2;
    d.bloque("El alma, que es esbelta", { nota: "Tan delgada, se abolla en diagonal antes de plastificar a cortante. Sin rigidizadores." });
    d.paso("hw1", "h_{w}", `${h} - 2*${tf}`, "mm", { que: "Alto del alma" });
    d.dato("tw1", "t_{w}", tw, "mm", { que: "Su espesor" });
    d.paso("ep", "ε", "sqrt(235/fy)");
    d.paso("esb", "h_{w}/t_{w}", "hw1/tw1", "", { que: `Pasa de 72·ε = ${(72 * d.valor("ep")).toFixed(1).replace(".", ",")}`, articulo: `${A}(6.22)` });
    d.paso("lw", "λ̄_{w}", "esb/(86.4*ep)", "", { articulo: "CE Anejo 25 (5.5)" });
    d.paso("cw", "χ_{w}", "min(1, 0.83/lw)", "", { articulo: "CE Anejo 25, tabla 5.1" });
    this.gM1();
    d.paso("VbRd", "V_{b,Rd}", `${almas === 2 ? "2*" : ""}cw*fy*hw1*tw1/(sqrt(3)*gM1)/1000`, "kN", { que: almas === 2 ? "Las dos almas" : "Lo que aguanta", articulo: "CE Anejo 25 §5.2", modulo: abolladuraAlmas(s, d.valor("fy"))[eje === "z" ? 0 : 1]! });
    return comparar ? d.paso("u", "η", "V/VbRd", "", uso) : 0;
  }

  cortante(eje: "y" | "z", modulo?: number): void {
    const { d, s } = this;
    const [h, b, tf, tw, r] = [`h`, "b", "tf", "tw", "r"];
    const medida = (id: string, nombre: string, x: number, que: string) => {
      if (!d.tiene(id)) d.dato(id, nombre, x, "mm", { que });
    };
    this.area();
    const Av = eje === "z" ? s.shearAreaZ() : areaCortanteY(s);
    let f: string;
    if (s.kind === "CHS") f = "2*A/pi";
    else {
      medida(h, "h", s.h, "Canto");
      medida(b, "b", s.b, "Ancho");
      if (s.kind === "RHS") f = eje === "z" ? "A*h/(b + h)" : "A*b/(b + h)";
      else {
        medida(tf, "t_{f}", s.tf, "Espesor del ala");
        medida(tw, "t_{w}", s.tw, "Espesor del alma");
        if (s.kind === "I" && eje === "z") medida(r, "r", s.r, "Radio del acuerdo");
        f = s.kind === "2UPN" ? (eje === "z" ? "2*(h - 2*tf)*tw" : "A - 2*(h - 2*tf)*tw") : eje === "z" ? "max(A - 2*b*tf + (tw + 2*r)*tf, tw*(h - 2*tf))" : "A - (h - 2*tf)*tw";
      }
    }
    d.paso("Av", "A_{v}", f, "mm²", { que: eje === "z" ? "Área que trabaja a cortante, según el canto" : "Área que trabaja a cortante, según el ancho", articulo: `${A}§6.2.6(3)`, modulo: Av });
    d.paso("VRd", "V_{c,Rd}", "Av*fy/sqrt(3)/gM0/1000", "kN", { articulo: `${A}§6.2.6(2)`, ...(modulo !== undefined ? { modulo } : {}) });
  }

  torsion(T: number): DesarrolloAcero {
    const { d, s } = this;
    this.perfil();
    d.bloque("Solicitación");
    d.dato("T", "T_{Ed}", Math.abs(T), "kN·m");
    d.bloque("Torsión uniforme", { nota: s.kind === "I" ? "Sección abierta: la tensión mayor está en la chapa más gruesa." : "Sección cerrada: el flujo de cortante da la vuelta por las paredes (Bredt)." });
    if (s.kind === "I") {
      d.dato("t", "t", Math.max(s.tf, s.tw), "mm", { que: "La chapa más gruesa" });
      d.dato("It", "I_{t}", s.It, "cm⁴", { que: "Inercia a torsión" });
      d.paso("tau", "τ_{t,Ed}", "100*T*t/It", "N/mm²", { modulo: Math.abs(T) * tensionTorsion(s) });
    } else {
      d.dato("t", "t", s.kind === "CHS" ? s.tw : Math.min(s.tf, s.tw), "mm", { que: "La pared más fina" });
      if (s.kind === "CHS") {
        d.dato("D", "D", s.h, "mm", { que: "Diámetro" });
        d.paso("Am", "A_{m}", "pi*(D - t)^2/4", "mm²", { que: "Lo que encierra la línea media" });
      } else {
        d.dato("h", "h", s.h, "mm");
        d.dato("b", "b", s.b, "mm");
        d.paso("Am", "A_{m}", s.kind === "RHS" ? `(h - ${s.tw})*(b - ${s.tw})` : `(h - ${s.tf})*(b - ${s.tw})`, "mm²", { que: "Lo que encierra la línea media" });
      }
      d.paso("tau", "τ_{t,Ed}", "10^6*T/(2*Am*t)", "N/mm²", { modulo: Math.abs(T) * tensionTorsion(s) });
    }
    d.paso("lim", "τ_{Rd}", "fy/sqrt(3)/gM0", "N/mm²", { articulo: `${A}§6.2.7` });
    return { d, u: d.paso("u", "η", "tau/lim", "", uso) };
  }

  /** El pandeo por flexión en un plano. Deja `la<eje>`, `chi<eje>` y `Nb<eje>`. */
  pandeo(eje: "y" | "z", L: number, beta: number, m: SteelColumnResult, hasta: "lambda" | "resistencia" = "resistencia"): void {
    const { d, s } = this;
    const x = m.detalle!;
    const [lam, chi, Nb] = eje === "y" ? [m.lambda_y, m.chi_y, m.Nb_Rd_y] : [m.lambda_z, m.chi_z, m.Nb_Rd_z];
    const e = (nombre: string) => `${nombre}_{${eje}}`;
    d.bloque(eje === "y" ? "Pandeo alrededor del eje fuerte (y)" : "Pandeo alrededor del eje débil (z)");
    d.dato(`L${eje}`, e("L"), 1000 * L, "mm", { que: "Entre los puntos que la sujetan" });
    d.dato(`b${eje}`, e("β"), beta, "", { ...(beta === 1 ? { nota: "La longitud entera: los esfuerzos llevan ya el segundo orden de la estructura" } : { nota: "El escrito en la pieza" }) });
    d.paso(`Lk${eje}`, `L_{k,${eje}}`, `b${eje}*L${eje}`, "mm", { que: "Longitud de pandeo", modulo: eje === "y" ? x.Lk_y : x.Lk_z });
    this.area();
    d.dato(`I${eje}`, e("I"), eje === "y" ? s.Iy : s.Iz, "cm⁴", { que: "Inercia" });
    d.paso(`i${eje}`, e("i"), `sqrt(10^4*I${eje}/A)`, "mm", { que: "Radio de giro", modulo: eje === "y" ? x.i_y : x.i_z });
    if (!d.tiene("E")) d.dato("E", "E", E_ACERO, "N/mm²");
    if (!d.tiene("l1")) d.paso("l1", "λ_{1}", "pi*sqrt(E/fy)", "", { articulo: `${A}§6.3.1.3`, modulo: x.lambda1 });
    d.paso(`la${eje}`, `λ̄_{${eje}}`, `Lk${eje}/(i${eje}*l1)`, "", { que: "Esbeltez reducida", articulo: `${A}§6.3.1.3`, modulo: lam });
    if (hasta === "lambda") return;
    this.chi(eje, `la${eje}`, eje === "y" ? x.alpha_y : x.alpha_z, chi, `χ_{${eje}}`, `${A}§6.3.1.2`);
    this.gM1();
    d.paso(`Nb${eje}`, `N_{b,${eje},Rd}`, `chi${eje}*A*fy/gM1/1000`, "kN", { que: "Lo que aguanta sin pandear", articulo: `${A}§6.3.1.1`, modulo: Nb });
  }

  /** χ de la curva general (tabla 6.1) o de la de los laminados (§6.3.2.3). */
  private chi(suf: string, lambda: string, alfa: number, chi: number, nombre: string, articulo: string, laminados = false): void {
    const { d } = this;
    const l0 = laminados ? 0.4 : 0.2;
    if (d.valor(lambda) <= l0) {
      d.dato(`chi${suf}`, nombre, chi, "", { que: `Sin reducción: la esbeltez no pasa de ${n(l0)}`, articulo });
      return;
    }
    const curva = { 0.13: "a0", 0.21: "a", 0.34: "b", 0.49: "c", 0.76: "d" }[alfa as 0.13];
    const [lt, sub] = [suf === "LT", nombre.slice(nombre.indexOf("_"))];
    d.dato(`al${suf}`, `α${sub}`, alfa, "", { que: `Imperfección${curva ? `, curva ${curva}` : ""}`, articulo: `${A}${lt ? "tablas 6.3 y 6.5" : "tablas 6.1 y 6.2"}` });
    const b = laminados ? "0.75*" : "";
    d.paso(`ph${suf}`, `Φ${sub}`, `0.5*(1 + al${suf}*(${lambda} - ${l0}) + ${b}${lambda}^2)`);
    d.paso(`chi${suf}`, nombre, `min(1, ${laminados ? `1/${lambda}^2, ` : ""}1/(ph${suf} + sqrt(max(0, ph${suf}^2 - ${b}${lambda}^2))))`, "", { que: lt ? "Reducción por vuelco" : "Reducción por pandeo", articulo, modulo: chi });
  }

  /** El momento crítico elástico y la resistencia a vuelco. Deja `MbRd`. `W`, el identificador del módulo resistente. */
  vuelco(L: number, C1: number, cargaArriba: boolean, x: { Mcr: number; lambda: number; chi: number; alfa: number; MbRd: number }, laminados: boolean, claseC1 = true): void {
    const { d, s } = this;
    if (!d.tiene("E")) d.dato("E", "E", E_ACERO, "N/mm²");
    d.dato("G", "G", G_ACERO, "N/mm²");
    d.dato("LT", "L_{LT}", 1000 * L, "mm", { que: "Entre arriostramientos laterales" });
    if (claseC1) d.dato("C1", "C_{1}", C1, "", { que: "Momento uniforme en todo el tramo: el peor caso" });
    if (!d.tiene("Iz")) d.dato("Iz", "I_{z}", s.Iz, "cm⁴", { que: "Inercia lateral" });
    d.dato("It", "I_{t}", s.It, "cm⁴", { que: "Inercia a torsión" });
    d.dato("Iw", "I_{w}", s.Iw, "cm⁶", { que: "Inercia de alabeo" });
    d.paso("Ncr", "N_{cr,z}", "pi^2*E*10^4*Iz/LT^2/1000", "kN", { que: "Carga de pandeo lateral" });
    if (cargaArriba) {
      d.dato("C2", "C_{2}", C2_CARGA);
      d.dato("zg", "z_{g}", s.h / 2, "mm", { que: "La carga, en el ala de arriba: empuja a volcar" });
    }
    d.paso("br", "z", `sqrt(100*Iw/Iz + LT^2*G*It/(pi^2*E*Iz)${cargaArriba ? " + (C2*zg)^2) - C2*zg" : ")"}`, "mm", { que: "Lo que ayudan el alabeo y la torsión" });
    d.paso("Mcr", "M_{cr}", "C1*Ncr*br/1000", "kN·m", { que: "Momento crítico elástico", modulo: x.Mcr });
    d.paso("laLT", "λ̄_{LT}", "sqrt(Wy*fy/1000/Mcr)", "", { articulo: `${A}§6.3.2.2(1)`, modulo: x.lambda });
    this.chi("LT", "laLT", x.alfa, x.chi, "χ_{LT}", `${A}§6.3.2.${laminados ? "3" : "2"}`, laminados);
    this.gM1();
    d.paso("MbRd", "M_{b,Rd}", "chiLT*Wy*fy/gM1/1000", "kN·m", { que: "Lo que aguanta sin volcar", articulo: `${A}§6.3.2.1`, modulo: x.MbRd });
  }
}

// ─── Una sección comprobada como pilar ──────────────────────────────────────────────────────────

function columna(id: string, o: OrigenColumna): DesarrolloAcero | null {
  const x = new Pieza(o.p);
  const { d, s } = x;
  const [N, Vy, Vz, T, My, Mz] = o.d.esfuerzos as [number, number, number, number, number, number];
  const traccion = N > MINIMO;
  const Nc = traccion ? 0 : Math.max(0, -N);
  const m = calcSteelColumn(entradaColumna(o.p, o.Ly, o.Lz, o.betaY, o.betaZ, Nc, Math.abs(My), Math.abs(Mz)));
  if (!m.valid) return null;
  const de = (columnas: number[]) => ({ de: { columnas, esfuerzos: o.d.esfuerzos } });
  const clase = m.sectionClass;
  const solicita = (que: readonly ("N" | "My" | "Mz")[]) => {
    d.bloque("Solicitación", traccion ? { nota: "El axil es de tracción: endereza la pieza, y aquí no se cuenta." } : {});
    if (que.includes("N")) d.dato("N", "N_{Ed}", Nc, "kN", { que: "Compresión" });
    if (que.includes("My") && My !== 0) d.dato("My", "M_{y,Ed}", Math.abs(My), "kN·m", { que: "Alrededor del eje fuerte" });
    if (que.includes("Mz") && Mz !== 0) d.dato("Mz", "M_{z,Ed}", Math.abs(Mz), "kN·m", { que: "Alrededor del eje débil" });
  };
  switch (id) {
    case "class":
      return { ...x.clase(clase, m.piezasClase, s.kind === "I" ? "El alma, con el reparto de tensiones que dan el axil y el momento de esta combinación." : undefined), ...de([0, 4]) };
    case "NRd":
      solicita(["N"]);
      x.perfil();
      x.area();
      d.paso("NRd", "N_{c,Rd}", "A*fy/gM0/1000", "kN", { que: "Compresión que aguanta la sección", articulo: `${A}§6.2.4`, modulo: m.NRd });
      return { d, u: d.paso("u", "η", "N/NRd", "", uso), ...de([0]) };
    case "MyRd":
    case "MzRd": {
      const eje = id === "MyRd" ? "y" : "z";
      solicita([eje === "y" ? "My" : "Mz"]);
      x.perfil();
      x.flexion(eje, clase, eje === "y" ? m.My_Rd : m.Mz_Rd);
      return { d, u: d.paso("u", "η", `M${eje}/MRd${eje}`, "", uso), ...de([eje === "y" ? 4 : 5]) };
    }
    case "MRes":
      solicita(["My", "Mz"]);
      resultante(d, m);
      x.perfil();
      x.flexion("y", clase, m.My_Rd);
      return { d, u: d.paso("u", "η", "M/MRdy", "", uso), ...de([4, 5]) };
    case "Nby":
    case "Nbz": {
      const eje = id === "Nby" ? "y" : "z";
      solicita(["N"]);
      x.perfil();
      x.pandeo(eje, eje === "y" ? o.Ly : o.Lz, eje === "y" ? o.betaY : o.betaZ, m);
      return { d, u: d.paso("u", "η", `N/Nb${eje}`, "", uso), ...de([0]) };
    }
    case "sy":
    case "sz": {
      const eje = id === "sy" ? "y" : "z";
      x.perfil();
      x.pandeo(eje, eje === "y" ? o.Ly : o.Lz, eje === "y" ? o.betaY : o.betaZ, m, "lambda");
      d.dato("lim", "λ̄_{lím}", 2, "", { que: "La recomendada en los elementos principales", articulo: "CTE DB SE-A 6.3.2.1" });
      return { d, u: d.paso("u", "η", `la${eje}/lim`, "", uso) };
    }
    case "LTB":
      solicita(["My"]);
      x.perfil();
      x.modulo("y", clase);
      vuelcoColumna(x, o, m);
      return { d, u: d.paso("u", "η", "My/MbRd", "", uso), ...de([4]) };
    case "int1":
    case "int2":
      return { ...interaccion(x, o, m, id === "int1" ? 1 : 2, solicita), ...de(traccion ? [4, 5] : [0, 4, 5]) };
    case "traccion":
      d.bloque("Solicitación").dato("N", "N_{Ed}", N, "kN", { que: "Tracción" });
      x.perfil();
      x.area();
      d.paso("NtRd", "N_{t,Rd}", "A*fy/gM0/1000", "kN", { que: "Con la sección bruta: los taladros son de la unión", articulo: `${A}§6.2.3` });
      return { d, u: d.paso("u", "η", "N/NtRd", "", uso), ...de([0]) };
    case "flexotraccion":
      d.bloque("Solicitación").dato("N", "N_{Ed}", N, "kN", { que: "Tracción" });
      if (My !== 0) d.dato("My", "M_{y,Ed}", Math.abs(My), "kN·m", { que: "Alrededor del eje fuerte" });
      if (Mz !== 0) d.dato("Mz", "M_{z,Ed}", Math.abs(Mz), "kN·m", { que: "Alrededor del eje débil" });
      x.perfil();
      x.area();
      d.paso("NtRd", "N_{t,Rd}", "A*fy/gM0/1000", "kN", { articulo: `${A}§6.2.3` });
      if (My !== 0) x.flexion("y", clase, m.My_Rd);
      if (Mz !== 0) x.flexion("z", clase, m.Mz_Rd);
      d.bloque("Tracción y flexión a la vez", { nota: "La suma de lo que gasta cada esfuerzo: del lado de la seguridad." });
      return { d, u: d.paso("u", "η", `N/NtRd${My !== 0 ? " + My/MRdy" : ""}${Mz !== 0 ? " + Mz/MRdz" : ""}`, "", { ...uso, articulo: `${A}§6.2.1(7)` }), ...de([0, 4, 5]) };
    case "cortante-z":
    case "cortante-y": {
      const eje = id === "cortante-z" ? "z" : "y";
      d.bloque("Solicitación").dato("V", `V_{${eje},Ed}`, Math.abs(eje === "z" ? Vz : Vy), "kN");
      x.perfil();
      x.cortante(eje);
      return { d, u: d.paso("u", "η", "V/VRd", "", uso), ...de([eje === "z" ? 2 : 1]) };
    }
    case "abolladura-z":
    case "abolladura-y": {
      const eje = id === "abolladura-z" ? "z" : "y";
      d.bloque("Solicitación").dato("V", `V_{${eje},Ed}`, Math.abs(eje === "z" ? Vz : Vy), "kN");
      x.perfil();
      const u = x.abolladura(eje);
      return { d, u, ...de([eje === "z" ? 2 : 1]) };
    }
    case "torsion":
      return { ...x.torsion(T), ...de([3]) };
  }
  return null;
}

function resultante(d: Desarrollo, m: SteelColumnResult): void {
  const de = ["My", "Mz"].filter((k) => d.tiene(k));
  d.paso("M", "M_{Ed}", de.length > 1 ? "sqrt(My^2 + Mz^2)" : de[0]!, "kN·m", { que: "En un tubo circular, la resultante de los dos", modulo: m.M_res! });
}

function vuelcoColumna(x: Pieza, o: OrigenColumna, m: SteelColumnResult): void {
  x.d.bloque("Vuelco");
  // Con β > 1 (una ménsula, un pilar traslacional) el vuelco también va con la longitud de pandeo
  x.vuelco(Math.max(1, o.betaZ) * o.Lz, 1, false, { Mcr: m.Mcr, lambda: m.lambda_LT, chi: m.chi_LT, alfa: m.detalle!.alpha_LT, MbRd: m.Mb_Rd }, false);
}

/** Las dos ecuaciones de la flexocompresión (CE Anejo 22 §6.3.3, método 2 del anejo B). */
function interaccion(x: Pieza, o: OrigenColumna, m: SteelColumnResult, ec: 1 | 2, solicita: (que: readonly ("N" | "My" | "Mz")[]) => void): DesarrolloAcero {
  const { d, s } = x;
  const k = m.detalle!;
  const [hayY, hayZ] = [k.My_int > 0, k.Mz_int > 0];
  const clase = m.sectionClass;
  solicita(["N", "My", "Mz"]);
  if (m.M_res !== undefined && m.M_res > 0) resultante(d, m);
  const My = m.M_res !== undefined ? "M" : "My";
  x.perfil();
  x.pandeo("y", o.Ly, o.betaY, m);
  x.pandeo("z", o.Lz, o.betaZ, m);
  if (hayY) {
    if (k.hasLTB) {
      x.modulo("y", clase);
      vuelcoColumna(x, o, m);
    } else {
      d.bloque("Flexión", { nota: "Una sección cerrada no vuelca." });
      x.modulo("y", clase);
      d.paso("MbRd", "M_{y,Rk}/γ_{M1}", "Wy*fy/gM1/1000", "kN·m", { modulo: k.Mb_y });
    }
  }
  d.bloque("Interacción", { nota: "Con los momentos equivalentes C_{m} = 1: como si el mayor momento fuera uniforme en toda la pieza.".replace("C_{m}", "Cm") });
  if (hayZ) {
    x.modulo("z", clase);
    d.paso("MzR", "M_{z,Rk}/γ_{M1}", "Wz*fy/gM1/1000", "kN·m", { modulo: k.Mb_z });
  }
  d.paso("ny", "n_{y}", "N/Nby", "", { modulo: k.ny });
  d.paso("nz", "n_{z}", "N/Nbz", "", { modulo: k.nz });
  const tabla = { articulo: `${A}tabla B.1` };
  // Los factores que hacen falta en esta ecuación
  const pideYY = hayY && (ec === 1 || (k.tablaKzy === "B.1"));
  const pideZZ = hayZ || (k.tablaKzy === "tubo" && ec === 2 && hayY);
  if (pideYY) d.paso("kyy", "k_{yy}", k.elastica ? "1 + 0.6*min(lay, 1)*ny" : "1 + min(max(lay - 0.2, 0), 0.8)*ny", "", { ...tabla, modulo: k.kyy });
  if (pideZZ) d.paso("kzz", "k_{zz}", k.elastica ? "1 + 0.6*min(laz, 1)*nz" : s.kind === "I" ? "1 + min(max(2*laz - 0.6, 0), 1.4)*nz" : "1 + min(max(laz - 0.2, 0), 0.8)*nz", "", { ...tabla, modulo: k.kzz });
  if (ec === 1) {
    if (hayZ) d.paso("kyz", "k_{yz}", k.elastica ? "kzz" : "0.6*kzz", "", { ...tabla, modulo: k.kyz });
    const u = d.paso("u", "η", `ny${hayY ? ` + kyy*${My}/MbRd` : ""}${hayZ ? " + kyz*Mz/MzR" : ""}`, "", { ...uso, articulo: `${A}(6.61)`, modulo: m.util_check1 });
    return { d, u, limita: "La pieza pandea alrededor de su eje fuerte." };
  }
  if (hayY) {
    const lz = d.valor("laz");
    const f =
      k.tablaKzy === "tubo" ? "kzz"
      : k.tablaKzy === "B.1" ? (k.elastica ? "0.8*kyy" : "0.6*kyy")
      : k.elastica ? "max(1 - 0.05/0.75*laz*nz, 1 - 0.05/0.75*nz)"
      : lz < 0.4 ? "min(0.6 + laz, 1 - 0.1/0.75*laz*nz)"
      : "max(1 - 0.1/0.75*laz*nz, 1 - 0.1/0.75*nz)";
    d.paso("kzy", "k_{zy}", f, "", { articulo: `${A}tabla ${k.tablaKzy === "B.2" ? "B.2" : "B.1"}`, ...(k.tablaKzy === "B.2" ? { nota: "La pieza puede volcar" } : {}), modulo: k.kzy });
  }
  const u = d.paso("u", "η", `nz${hayY ? ` + kzy*${My}/MbRd` : ""}${hayZ ? " + kzz*Mz/MzR" : ""}`, "", { ...uso, articulo: `${A}(6.62)`, modulo: m.util_check2 });
  return { d, u, limita: "La pieza pandea alrededor de su eje débil." };
}

// ─── Una sección de viga ────────────────────────────────────────────────────────────────────────

function seccionViga(id: string, o: Extract<OrigenVigaAcero, { que: "seccion" }>): DesarrolloAcero | null {
  const x = new Pieza(o.p);
  const { d, s } = x;
  const m = calcSteelBeam(entradaViga(o.p, o.L, o.My, o.Vz, o.Vz));
  const de = (columnas: number[]) => (o.e?.esfuerzos ? { de: { columnas, esfuerzos: o.e.esfuerzos } } : {});
  if (id === "classification") return { ...x.clase(m.sectionClass, m.detalle?.partes, "A flexión, sin axil."), ...de([4]) };
  if (!m.valid) return null;
  const clase = m.sectionClass;
  d.bloque("Solicitación");
  if (id !== "shear") d.dato("My", "M_{Ed}", o.My, "kN·m");
  if (id !== "bending") d.dato("V", "V_{Ed}", o.Vz, "kN", { ...(id === "interaction" ? { que: "En la misma sección y combinación" } : {}) });
  x.perfil();
  if (id === "bending") {
    x.flexion("y", clase, m.Mc_Rd);
    return { d, u: d.paso("u", "η", "My/MRdy", "", uso), ...de([4]) };
  }
  if (id === "shear") {
    x.cortante("z", m.Vc_Rd);
    return { d, u: d.paso("u", "η", "V/VRd", "", uso), ...de([2]) };
  }
  if (id === "shear-buckling") return { d, u: x.abolladura("z"), ...de([2]) };
  if (id !== "interaction") return null;
  x.flexion("y", clase, m.Mc_Rd);
  d.bloque("Cortante");
  x.cortante("z", m.Vc_Rd);
  const esbelta = m.Vb_Rd !== null && m.Vb_Rd < m.Vc_Rd;
  if (esbelta) {
    x.abolladura("z", false);
    d.paso("VR", "V_{Rd}", "min(VRd, VbRd)", "kN", { que: "El menor de los dos", articulo: "CE Anejo 25 §7.1" });
  }
  const VR = esbelta ? "VR" : "VRd";
  d.paso("v", `V_{Ed}/${esbelta ? "V_{Rd}" : "V_{c,Rd}"}`, `V/${VR}`);
  if (!(m.VEd_interaction / (esbelta ? m.Vb_Rd! : m.Vc_Rd) > 0.5)) {
    d.bloque("Flexión con ese cortante", { nota: "El cortante no pasa de la mitad de lo que aguanta la sección: no le quita nada a la flexión (CE Anejo 22 §6.2.8(2))." });
    d.paso("Mv", "M_{V,Rd}", "MRdy", "kN·m", { modulo: m.Mv_Rd });
    return { d, u: d.paso("u", "η", "My/Mv", "", uso), ...de([2, 4]) };
  }
  d.bloque("Flexión con ese cortante", { nota: "El cortante pasa de la mitad de lo que aguanta la sección: el alma, ocupada con él, rinde menos a flexión." });
  d.paso("rho", "ρ", `min(1, (2*V/${VR} - 1)^2)`, "", { articulo: `${A}§6.2.8(3)`, modulo: m.rho });
  if (s.kind === "CHS") d.paso("Mv", "M_{V,Rd}", "(1 - rho)*MRdy", "kN·m", { articulo: `${A}§6.2.8(3)`, modulo: m.Mv_Rd });
  else if (s.kind !== "I" && clase > 2) {
    d.paso("Mf", "M_{f,Rd}", `(${s.b} - 2*${s.tw})*${s.tf}*(${s.h} - ${s.tf})*fy/gM0/10^6`, "kN·m", { que: "Lo que aguantan las alas solas, con el alma entera para el cortante", articulo: "CE Anejo 25 §7.1(1)" });
    d.paso("Mv", "M_{V,Rd}", "max((1 - rho)*MRdy, min(MRdy, Mf))", "kN·m", { articulo: `${A}§6.2.8(3)`, modulo: m.Mv_Rd });
  }
  else {
    if (!d.tiene("tf")) d.dato("tf", "t_{f}", s.tf, "mm");
    if (!d.tiene("tw")) d.dato("tw", "t_{w}", s.tw, "mm");
    d.paso("hw", "h_{w}", "h - 2*tf", "mm", { que: "Alto del alma" });
    if (clase <= 2) {
      const almas = s.kind === "I" ? 1 : 2;
      d.paso("Aw", "A_{w}", almas === 1 ? "tw*hw" : "2*tw*hw", "mm²", { que: almas === 1 ? "El alma" : "Las dos almas" });
      const f = `(Wy - rho*Aw^2/(${4 * almas}*tw)/1000)*fy/gM0/1000`;
      d.paso("Mv", "M_{V,Rd}", almas === 1 ? f : `min(MRdy, ${f})`, "kN·m", { articulo: `${A}§6.2.8(5)`, modulo: m.Mv_Rd });
    } else {
      d.dato("Iy", "I_{y}", s.Iy, "cm⁴", { que: "Inercia" });
      d.paso("Mv", "M_{V,Rd}", "min(MRdy, (1 - rho)*fy*10^4*Iy/(hw/2)/gM0/10^6)", "kN·m", { que: "Hasta que plastifica el borde del alma, con (1 − ρ)·fy", articulo: `${A}§6.2.8(3)`, modulo: m.Mv_Rd });
    }
  }
  return { d, u: d.paso("u", "η", "My/Mv", "", uso), limita: "El cortante le quita resistencia a flexión.", ...de([2, 4]) };
}

function vuelcoViga(o: Extract<OrigenVigaAcero, { que: "vuelco" }>): DesarrolloAcero {
  const x = new Pieza(o.p);
  const { d } = x;
  const { c } = o;
  const signo = o.ala === "superior" ? 1 : -1;
  d.bloque("Solicitación", { nota: `El mayor momento del tramo que comprime el ala ${o.ala}.` });
  d.dato("M", "M_{Ed}", c.MEd, "kN·m");
  d.bloque("Reparto del momento en el tramo", { nota: o.otraFija ? `La otra ala no se puede mover: donde el ala ${o.ala} está traccionada, el momento cuenta como cero.` : "En valor absoluto: la pieza vuelca entera." });
  const m = (i: number) => (o.otraFija ? Math.max(0, signo * o.cinco[i]!) : Math.abs(o.cinco[i]!));
  d.dato("M2", "M_{2}", m(1), "kN·m", { que: "A un cuarto del tramo" });
  d.dato("M3", "M_{3}", m(2), "kN·m", { que: "En el centro" });
  d.dato("M4", "M_{4}", m(3), "kN·m", { que: "A tres cuartos" });
  d.paso("C1", "C_{1}", `min(${C1_MAXIMO}, max(1, sqrt(35*M^2/(M^2 + 9*M2^2 + 16*M3^2 + 9*M4^2))))`, "", { que: "Cuanto menos uniforme es el momento, más cuesta volcar", nota: "Fórmula de Serna, López, Puente y Yong (2006)", modulo: c.C1 });
  x.perfil();
  x.modulo("y", o.base.sectionClass);
  d.bloque("Vuelco");
  x.vuelco(o.L, c.C1, o.ala === "superior", { Mcr: c.Mcr, lambda: c.lambda, chi: c.chi, alfa: o.p.seccion.getLTBAlpha(), MbRd: c.MbRd }, true, false);
  // El momento del tramo, con su signo: lo que lee el diagrama
  return { d, u: d.paso("u", "η", "M/MbRd", "", uso), de: { columnas: [4], esfuerzos: [0, 0, 0, 0, signo * c.MEd, 0] } };
}

/** La flecha elástica del modelo, sin fisuración ni fluencia. */
function flecha(o: OrigenFlecha): DesarrolloAcero | null {
  const d = new Desarrollo();
  const { f } = o;
  const j = f.s.indexOf(o.s);
  const x = (o.activa ? f.caracteristica : f.cuasipermanente).find((y) => y.comb === o.comb);
  if (!x || j < 0) return null;
  d.bloque("Flecha", { nota: `La del cálculo, ${f.voladizo ? "respecto a su apoyo" : "respecto a la recta entre sus apoyos"}. El acero no fisura ni fluye: es la elástica.` });
  if (o.activa) {
    d.dato("dc", "δ_{c}", 1000 * x.relativa[j]!, "mm", { que: "Con la combinación característica" });
    if (f.pesoPropio) d.dato("dpp", "δ_{pp}", 1000 * f.pesoPropio.relativa[j]!, "mm", { que: "La del peso propio: ya estaba al construir lo de encima" });
    d.paso("def", "δ", f.pesoPropio ? "abs(dc - dpp)" : "abs(dc)", "mm", { que: "Lo que baja después", modulo: 1000 * o.valor, ruido: RUIDO_FLECHA });
  } else {
    d.dato("dcp", "δ_{cp}", 1000 * x.relativa[j]!, "mm", { que: "Con la combinación casi permanente" });
    d.paso("def", "δ", "abs(dcp)", "mm", { modulo: 1000 * o.valor, ruido: RUIDO_FLECHA });
  }
  d.dato("L", "L", 1000 * f.luz, "mm", { que: f.voladizo ? "El doble del vuelo" : "Luz", ...(f.voladizo ? { articulo: "CTE DB-SE 4.3.3.1(4)" } : {}) });
  d.paso("adm", "δ_{adm}", `L/${o.denominador}`, "mm", { articulo: `CTE DB-SE 4.3.3.1(${o.activa ? 1 : 3})` });
  return { d, u: d.paso("u", "η", "def/adm", "", uso) };
}

/** El desarrollo de una fila de acero (`id`, el de la fila del módulo) con lo que la ha sacado. */
export function desarrolloAcero(id: string, o: OrigenAcero | undefined): DesarrolloAcero | null {
  switch (o?.que) {
    case "columna":
      return columna(id, o);
    case "seccion":
      return seccionViga(id, o);
    case "vuelco":
      return vuelcoViga(o);
    case "torsion":
      return { ...new Pieza(o.p).torsion(o.T), de: { columnas: [3], esfuerzos: o.e.esfuerzos } };
    case "flecha":
      return flecha(o);
    case "traccion": {
      const d = new Desarrollo();
      d.bloque("Solicitación").dato("N", "N_{Ed}", o.N, "kN", { que: "Tracción" });
      d.bloque(`Perfil ${o.p.texto}`);
      d.dato("A", "A", o.p.A, "mm²", { que: "Área del perfil, sin descontar los taladros de la unión" });
      d.dato("fy", "f_{y}", o.p.fy, "N/mm²", { que: "Límite elástico" });
      d.dato("gM0", "γ_{M0}", GAMMA_M0, "", { articulo: `${A}§6.1` });
      d.paso("NtRd", "N_{t,Rd}", "A*fy/gM0/1000", "kN", { articulo: `${A}§6.2.3` });
      return { d, u: d.paso("u", "η", "N/NtRd", "", uso), de: { columnas: [0], esfuerzos: [o.N, 0, 0, 0, 0, 0] } };
    }
  }
  return null;
}
