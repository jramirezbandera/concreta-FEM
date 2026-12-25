/**
 * JU5 (`docs/fem3d/justificacion.md` §10): lo que `vigas.ts` no desarrolla de un vano de hormigón: las comprobaciones que
 * juntan varios esfuerzos (torsión, flexión esviada, cortante en las dos direcciones, tracción), los cercos de los que
 * cuelga el forjado y las reglas de armado con sismo. Cada fila trae con qué se ha sacado (`OrigenVigaHormigon`).
 */
import { COT_THETA_CORTANTE, GAMMA_S } from "../concreta/data/factors.ts";
import { getConcrete, getFyd } from "../concreta/data/materials.ts";
import { getBarArea } from "../concreta/data/rebar.ts";
import { ANCHO_UNA_BARRA, gruposDe, ramasDe, textoBarras, type ArmadoViga, type BarrasSeccion } from "../armado.ts";
import { armaduraZona, type FilaViga, type GeometriaViga, type OrigenVigaHormigon } from "../comprobar/vigas.ts";
import { cortanteLateral, seccionVigaEsviada } from "../comprobar/vigaLateral.ts";
import { resistencias } from "../comprobar/gammas.ts";
import { SEPARACION_BARRAS_TORSION, type TorsionRC } from "../comprobar/torsion.ts";
import type { DemandasVano, ZonaViga } from "../demandas/vigas.ts";
import { origenDe } from "../origenFila.ts";
import { Desarrollo, NoCuadra } from "./desarrollo.ts";
import { bloqueAgotamiento } from "./seccionAgotada.ts";

const A = "CE Anejo 19 ";
const uso = { que: "Aprovechamiento" };
/** Lo que la tabla de estados de la sección queda por debajo del exacto, y lo que se separan dos integraciones. */
const POR_PUNTOS = 0.08;
const NUMERICA = 3e-3;

export interface DesarrolloMas {
  d: Desarrollo;
  u: number | null;
  limita?: string;
}

const areas = (b: BarrasSeccion) => gruposDe(b).map((g) => `${g.n}*${getBarArea(g.diametro)}`).join(" + ");
const mayorDe = (b: BarrasSeccion) => Math.max(...gruposDe(b).map((g) => g.diametro));

/** Las medidas y los materiales. Deja `b`, `h`, `r`, `Dw`, `fcd`, `fyd` y `fck`. */
function datos(d: Desarrollo, g: GeometriaViga, a: ArmadoViga, cerco: number, acero = true): void {
  d.bloque("Sección");
  d.dato("b", "b", g.b, "mm", { que: "Ancho" });
  d.dato("h", "h", g.h, "mm", { que: "Canto" });
  d.dato("r", "r", a.recubrimiento, "mm", { que: "Recubrimiento hasta el cerco" });
  d.dato("Dw", "Ø_{w}", cerco, "mm", { que: "Cercos" });
  d.bloque("Materiales");
  const m = getConcrete(g.fck);
  d.dato("fck", "f_{ck}", g.fck, "N/mm²", { que: "Hormigón" });
  d.dato("fcd", "f_{cd}", m.fcd, "N/mm²", { que: "Con γ_{c} = 1,5" });
  if (!acero) return;
  d.dato("fyk", "f_{yk}", a.fyk, "N/mm²", { que: "Acero de las armaduras" });
  d.dato("gs", "γ_{s}", GAMMA_S);
  d.paso("fyd", "f_{yd}", "fyk/gs", "N/mm²", { modulo: getFyd(a.fyk) });
}

/** La pared del torsor (§6.3.2): `tef` y `Ak`. */
function pared(d: Desarrollo, t: TorsionRC, cPrima: number): void {
  d.bloque("La sección como un tubo", { nota: "A torsión sólo trabaja una pared junto al perímetro, con el espesor eficaz." });
  d.dato("cp", "c′", cPrima, "mm", { que: "Del paramento al eje de las barras" });
  d.paso("tef", "t_{ef}", "max(b*h/(2*(b + h)), 2*cp)", "mm", { que: "Espesor de la pared", articulo: `${A}§6.3.2(1)`, modulo: t.tef });
  d.paso("Ak", "A_{k}", "(b - tef)*(h - tef)", "mm²", { que: "Lo que encierra su línea media", modulo: t.Ak });
}

export function desarrolloVigaMas(g: GeometriaViga, v: DemandasVano, a: ArmadoViga, f: FilaViga): DesarrolloMas | null {
  const id = f.id.slice(f.id.indexOf("/") + 1);
  if (id.startsWith("sismo-")) return sismo(g, v, a, id, f.zona!);
  const d = new Desarrollo();
  if (id === "una-barra") {
    d.bloque("Una sola barra por cara", { nota: "Con ganchos de una rama en lugar de cercos cerrados. El Código no da un ancho máximo: el límite es un criterio del programa." });
    d.dato("b", "b", g.b, "mm", { que: "Ancho de la viga" });
    d.dato("m", "b_{máx}", ANCHO_UNA_BARRA, "mm");
    return { d, u: g.b <= ANCHO_UNA_BARRA + 1e-6 ? null : d.paso("u", "η", "b/m", "", uso) };
  }
  if (id === "flecha-no-aplica") {
    d.bloque("La flecha no se comprueba", { nota: `La viga va apoyada en el terreno, sobre la losa de cimentación ${v.sobreCimentacion ?? ""}: no tiene una luz que flecte.` });
    return { d, u: null };
  }
  const o = origenDe<OrigenVigaHormigon>(f.fila);
  if (!o) return id === "torsion-cercos" ? sinCercosCerrados() : null;
  switch (o.que) {
    case "traccion":
      return traccion(g, a, o, id);
    case "esviada":
      return esviada(g, a, o);
    case "lateral":
      return lateral(g, a, o, id);
    case "compatibilidad": {
      d.bloque("Torsión de compatibilidad", { nota: "Aparece porque la viga está unida a lo que gira a su lado: si se fisura, gira más y casi se la quita. El Código no pide comprobarla en rotura. Se dice cuánto es." });
      datos(d, g, a, armaduraZona(a, f.zona!).cercos.diametro, false);
      d.dato("fctd", "f_{ctd}", resistencias(g.fck, a.fyk).fctd, "N/mm²", { que: "Tracción de cálculo del hormigón" });
      pared(d, o.t, o.cPrima);
      d.paso("TRc", "T_{Rd,c}", "2*Ak*tef*fctd/1000000", "kN·m", { que: "El torsor que la fisura", articulo: `${A}§6.3.2(5)`, modulo: o.t.TRdC });
      d.bloque("¿Se fisura?");
      d.dato("T", "T_{Ed}", o.TEd, "kN·m");
      d.dato("V", "V_{Ed}", o.VEd, "kN", { que: "El cortante de la misma sección" });
      d.dato("VRc", "V_{Rd,c}", o.VRdC, "kN", { que: "Lo que aguanta el hormigón sin cercos" });
      d.paso("c", "T_{Ed} / T_{Rd,c} + V_{Ed} / V_{Rd,c}", "T/TRc + V/VRc", "", { que: o.TEd / o.t.TRdC + o.VEd / o.VRdC <= 1 ? "No pasa de 1: no se fisura" : "Pasa de 1: la fisura la controlan los cercos mínimos", articulo: `${A}(6.31)` });
      return { d, u: null };
    }
    case "torsion":
      return torsion(g, a, o, id);
    case "suspension":
      return suspension(g, a, o);
  }
}

function sinCercosCerrados(): DesarrolloMas {
  const d = new Desarrollo();
  d.bloque("Cercos a torsión", { nota: "Para aguantar un torsor los cercos tienen que ser cerrados, con dos barras por cara, y esta viga lleva ganchos de una rama (CE Anejo 19 §9.2.3(1))." });
  return { d, u: Infinity };
}

// ─── La sección agotada ─────────────────────────────────────────────────────────────────────────

function traccion(g: GeometriaViga, a: ArmadoViga, o: Extract<OrigenVigaHormigon, { que: "traccion" }>, id: string): DesarrolloMas {
  const d = new Desarrollo();
  d.bloque("Solicitación");
  d.dato("N", "N_{Ed}", o.N, "kN", { que: "Tracción" });
  if (id !== "traccion") d.dato("M", "M_{Ed}", o.M, "kN·m", { que: o.M >= 0 ? "Momento que tracciona esta cara" : "El momento comprime esta cara: alivia la tracción" });
  datos(d, g, a, o.cercos.diametro);
  d.bloque("Sólo la tracción");
  d.paso("As", "A_{s}", areas(o.traccion), "mm²", { que: `${textoBarras(o.traccion)}, en la cara que se mira` });
  d.paso("Asc", "A_{s}′", areas(o.compresion), "mm²", { que: `${textoBarras(o.compresion)}, en la otra` });
  d.paso("Nt", "N_{t,Rd}", "(As + Asc)*fyd/1000", "kN", { que: "Lo que tiran todas las barras", articulo: `${A}§6.1`, modulo: o.mn.NtRd, tolerancia: 5e-4 });
  if (id === "traccion") return { d, u: d.paso("u", "η", "N/Nt", "", uso) };
  if (o.mn.mode !== "ok") {
    d.bloque("Flexión con esa tracción", { nota: "La tracción sola ya agota el acero: no queda momento que resistir." });
    return { d, u: Infinity };
  }
  // Con la excentricidad de sus armaduras una sección a tracción puede quedar sin momento que resistir hacia esta cara
  if (!(o.mn.MRd > 0) || o.M < 0) {
    d.bloque("Flexión con esa tracción", { nota: o.M < 0 ? "El momento ayuda en lugar de sumar: con él, esta cara no se agota." : "Con esa tracción, las barras de esta cara ya están agotadas sin momento." });
    d.dato("MRd", "M_{Rd}", o.mn.MRd, "kN·m", { que: "Lo que admite la sección hacia esta cara" });
    if (o.M < 0 || o.M <= o.mn.MRd) return { d, u: d.dato("u", "η", 0, "", uso) };
    return { d, u: Infinity };
  }
  const m = getConcrete(g.fck);
  const c = (b: BarrasSeccion) => a.recubrimiento + o.cercos.diametro + mayorDe(b) / 2;
  const area = (b: BarrasSeccion) => gruposDe(b).reduce((t, x) => t + x.n * getBarArea(x.diametro), 0);
  const uno = gruposDe(o.traccion).length === 1 && gruposDe(o.compresion).length === 1;
  if (!uno) {
    d.bloque("Agotamiento de la sección");
    d.dato("MRd", "M_{Rd}", o.mn.MRd, "kN·m", { que: "Momento resistente con esa tracción", nota: "Con las barras de dos diámetros reunidas en su centro de gravedad", articulo: `${A}§6.1` });
  } else {
    const R = bloqueAgotamiento(d, { b: g.b, h: g.h, fcd: m.fcd, fyd: getFyd(a.fyk), epsC2: m.eps_c2, epsCu: m.eps_cu, nExp: m.n, barras: [{ v: -(g.h / 2 - c(o.traccion)), w: 0, area: area(o.traccion) }, { v: g.h / 2 - c(o.compresion), w: 0, area: area(o.compresion) }] }, -o.N, 1, 0);
    if (Math.abs(R - o.mn.MRd) > NUMERICA * R + 0.01) throw new NoCuadra(`el momento de la sección es ${R} y la comprobación toma ${o.mn.MRd}`);
    d.dato("MRd", "M_{Rd}", o.mn.MRd, "kN·m", { que: "El de la comprobación", articulo: `${A}§6.1` });
  }
  d.bloque("Comparación");
  return { d, u: d.paso("u", "η", "M/MRd", "", uso) };
}

function esviada(g: GeometriaViga, a: ArmadoViga, o: Extract<OrigenVigaHormigon, { que: "esviada" }>): DesarrolloMas {
  const d = new Desarrollo();
  const N = Math.max(0, o.axil);
  // Manda el momento dado o el de lado solo (`usoLateral`)
  const solo = Math.abs(o.M - Math.abs(o.Mz)) < 1e-12 && Math.abs(o.My) > 1e-9;
  const My = solo ? 0 : o.My;
  d.bloque("Solicitación", solo ? { nota: "Manda el momento de lado con poca flexión vertical: otro punto de la zona lo puede llevar casi solo." } : {});
  d.dato("My", "M_{y,Ed}", Math.abs(My), "kN·m", { que: My >= 0 ? "Vertical, tracciona abajo" : "Vertical, tracciona arriba" });
  d.dato("Mz", "M_{z,Ed}", Math.abs(o.Mz), "kN·m", { que: "De lado" });
  if (N > 0) d.dato("N", "N_{Ed}", N, "kN", { que: "Tracción" });
  else if (o.axil < 0) d.dato("Nc", "N", -o.axil, "kN", { que: "Compresión, que no se cuenta a favor" });
  d.paso("M", "M_{Ed}", "sqrt(My^2 + Mz^2)", "kN·m", { que: "El de los dos", modulo: o.M });
  datos(d, g, a, o.zona.cercos.diametro);
  if (!Number.isFinite(o.M / o.MRd) || !(o.MRd > 1e-9)) {
    d.bloque("Agotamiento de la sección", { nota: "Con esa tracción no queda momento que resistir." });
    return { d, u: Infinity };
  }
  const R = bloqueAgotamiento(d, seccionVigaEsviada(g, a, o.zona), -N, My, o.Mz);
  if (o.MRd > R * (1 + NUMERICA) || o.MRd < R * (1 - POR_PUNTOS)) throw new NoCuadra(`el momento de la sección es ${R} y la comprobación toma ${o.MRd}`);
  d.dato("MRd", "M_{Rd}", o.MRd, "kN·m", { que: "El de la comprobación", nota: "Lo toma de una tabla de estados de la sección y se queda un poco por debajo, del lado seguro" });
  d.bloque("Comparación");
  return { d, u: d.paso("u", "η", "M/MRd", "", uso) };
}

/** Lo que resiste a cortante una dirección. Deja `VRd<s>`. */
function resiste(d: Desarrollo, s: "y" | "z", x: { bw: string; canto: string; d: number; formulaD: string; As: string; queAs: string; ramas: number; diametro: number; separacion: number }, axil: number, modulo: number): void {
  const n = (k: string) => `${k}${s}`;
  const nom = (k: string, sub = "") => `${k}_{${sub ? `${sub},` : ""}${s}}`;
  d.bloque(s === "z" ? "Lo que aguanta en vertical" : "Lo que aguanta de lado", s === "y" ? { nota: "La misma sección, girada: el canto es el ancho." } : {});
  d.paso(n("d"), nom("d"), x.formulaD, "mm", { que: "Canto útil", modulo: x.d });
  d.paso(n("As"), nom("A", "sl"), x.As, "mm²", { que: x.queAs });
  d.paso(n("k"), nom("k"), `min(1 + sqrt(200/${n("d")}), 2)`);
  d.paso(n("ro"), nom("ρ", "l"), `min(${n("As")}/(${x.bw}*${n("d")}), 0.02)`);
  d.paso(n("v"), nom("v", "c"), `max(0.18/1.5*${n("k")}*(100*${n("ro")}*fck)^(1/3), 0.051/1.5*${n("k")}^1.5*sqrt(fck))`, "N/mm²", { que: "Tensión que aguanta el hormigón, sin menos que la mínima", articulo: `${A}§6.2.2(1)` });
  d.paso(n("VRc"), nom("V", "Rd,c"), axil > 0 ? `max((${n("v")} - 0.15*1000*N/(b*h))*${x.bw}*${n("d")}/1000, 0)` : `${n("v")}*${x.bw}*${n("d")}/1000`, "kN", { que: axil > 0 ? "Lo que aguanta el hormigón solo, con lo que le quita la tracción" : "Lo que aguanta el hormigón solo", articulo: `${A}§6.2.2(1)` });
  if (x.ramas > 0 && x.separacion > 0) {
    if (!d.tiene("cot")) {
      d.dato("cot", "cot θ", COT_THETA_CORTANTE, "", { que: "Inclinación de las bielas", articulo: `${A}§6.2.3(2)` });
      d.paso("nu", "ν_{1}", "0.6*(1 - fck/250)", "", { que: "Reducción del hormigón fisurado", articulo: `${A}(6.6)` });
    }
    d.paso(n("z"), nom("z"), `0.9*${n("d")}`, "mm", { que: "Brazo mecánico" });
    d.paso(n("VRs"), nom("V", "Rd,s"), `${x.ramas}*${getBarArea(x.diametro)}/${x.separacion}*${n("z")}*fyd*cot/1000`, "kN", { que: `Los cercos Ø${x.diametro} cada ${x.separacion} mm, ${x.ramas === 1 ? "una rama" : `${x.ramas} ramas`}`, articulo: `${A}(6.8)` });
    d.paso(n("VRm"), nom("V", "Rd,máx"), `nu*fcd*${x.bw}*${n("z")}/(cot + 1/cot)/1000`, "kN", { que: "Las bielas", articulo: `${A}(6.9)` });
    d.paso(n("VRd"), nom("V", "Rd"), `max(${n("VRc")}, min(${n("VRs")}, ${n("VRm")}))`, "kN", { que: "La mayor: el hormigón solo o los cercos", modulo });
  } else d.paso(n("VRd"), nom("V", "Rd"), n("VRc"), "kN", { que: "Los ganchos no tienen ramas de lado: sólo el hormigón", modulo });
}

function lateral(g: GeometriaViga, a: ArmadoViga, o: Extract<OrigenVigaHormigon, { que: "lateral" }>, id: string): DesarrolloMas {
  const d = new Desarrollo();
  const { inferior, superior, cercos } = o.zona;
  const N = Math.max(0, o.axil);
  const c = cortanteLateral(g, a, o.zona, N);
  const biela = id === "cortante-lateral-biela";
  d.bloque("Solicitación");
  d.dato("Vy", "V_{y,Ed}", Math.abs(o.Vy), "kN", { que: "De lado" });
  if (!biela) d.dato("Vz", "V_{z,Ed}", Math.abs(o.Vz), "kN", { que: "Vertical, en la misma sección" });
  if (N > 0) d.dato("N", "N_{Ed}", N, "kN", { que: "Tracción" });
  datos(d, g, a, cercos.diametro);
  const [i, s] = [gruposDe(inferior)[0]!, gruposDe(superior)[0]!];
  const gancho = ramasDe(cercos) < 2;
  const formulaD = gancho ? "b/2" : `b - r - Dw - ${Math.max(i.diametro, s.diametro)}/2`;
  const dy = gancho ? g.b / 2 : g.b - a.recubrimiento - cercos.diametro - Math.max(i.diametro, s.diametro) / 2;
  if (biela) {
    d.bloque("Las bielas, de lado", { nota: "La misma sección, girada: el canto es el ancho." });
    d.paso("dy", "d_{y}", formulaD, "mm", { que: "Canto útil" });
    d.paso("nu", "ν_{1}", "0.6*(1 - fck/250)", "", { que: "Reducción del hormigón fisurado", articulo: `${A}(6.6)` });
    d.dato("cot", "cot θ", COT_THETA_CORTANTE, "", { que: "Inclinación de las bielas", articulo: `${A}§6.2.3(2)` });
    d.paso("VRm", "V_{Rd,máx,y}", "nu*fcd*h*0.9*dy/(cot + 1/cot)/1000", "kN", { articulo: `${A}(6.9)`, modulo: cortanteLateral(g, a, o.zona).VRdmax });
    return { d, u: d.paso("u", "η", "Vy/VRm", "", uso) };
  }
  const traccionada = o.abajo ? inferior : superior;
  const grupos = gruposDe(traccionada);
  const c1 = grupos.length === 1 ? `${grupos[0]!.diametro}/2` : `(${grupos.map((x) => `${x.n}*${getBarArea(x.diametro)}*${x.diametro}/2`).join(" + ")})/(${areas(traccionada)})`;
  const dz = g.h - a.recubrimiento - cercos.diametro - (grupos.length === 1 ? grupos[0]!.diametro / 2 : grupos.reduce((t, x) => t + (x.n * getBarArea(x.diametro) * x.diametro) / 2, 0) / grupos.reduce((t, x) => t + x.n * getBarArea(x.diametro), 0));
  if (o.Vz !== 0) resiste(d, "z", { bw: "b", canto: "h", d: dz, formulaD: `h - r - Dw - ${c1}`, As: areas(traccionada), queAs: `La armadura ${o.abajo ? "inferior" : "superior"}, ${textoBarras(traccionada)}`, ramas: ramasDe(cercos), diametro: cercos.diametro, separacion: cercos.separacion }, N, o.VRdZ);
  resiste(d, "y", { bw: "h", canto: "b", d: dy, formulaD, As: `${getBarArea(i.diametro)} + ${getBarArea(s.diametro)}`, queAs: "La barra de arriba y la de abajo de ese lado", ramas: gancho ? 0 : 2, diametro: cercos.diametro, separacion: cercos.separacion }, N, c.resiste);
  d.bloque("Las dos direcciones a la vez", { nota: "El Código no da una regla para el cortante en dos direcciones: se combinan los dos aprovechamientos como una elipse." });
  if (!(c.resiste > 0)) return { d, u: Infinity };
  return { d, u: d.paso("u", "η", o.Vz !== 0 ? "sqrt((Vy/VRdy)^2 + (Vz/VRdz)^2)" : "Vy/VRdy", "", uso) };
}

function torsion(g: GeometriaViga, a: ArmadoViga, o: Extract<OrigenVigaHormigon, { que: "torsion" }>, id: string): DesarrolloMas | null {
  const d = new Desarrollo();
  const { t, e, lateral: l } = o;
  const { cercos } = o.zona;
  const cociente = (formula: string, articulo?: string) => d.paso("u", "η", formula, "", { ...uso, ...(articulo ? { articulo: `${A}${articulo}` } : {}) });
  if (id === "torsion-separacion") {
    d.bloque("Separación de los cercos de torsión");
    d.dato("b", "b", g.b, "mm");
    d.dato("h", "h", g.h, "mm");
    d.dato("s", "s", cercos.separacion, "mm");
    d.paso("m", "s_{máx}", "min(2*(b + h)/8, b, h)", "mm", { que: "Un octavo del perímetro o el menor lado", articulo: `${A}§9.2.3(3)` });
    return { d, u: cociente("s/m") };
  }
  if (id === "torsion-barras") {
    d.bloque("Separación de las barras en el perímetro", { nota: "El torsor necesita barras repartidas por todo el contorno, también en los costados." });
    if (o.barras === "piel") {
      d.dato("h", "h", g.h, "mm");
      d.dato("cp", "c′", o.cPrima, "mm", { que: "Del paramento al eje de las barras" });
      d.paso("s", "s", `(h - 2*cp)/${(a.piel?.n ?? 0) + 1}`, "mm", { que: a.piel?.n ? `En los costados, con ${a.piel.n} de piel en cada uno` : "En los costados, de la armadura de arriba a la de abajo" });
    } else {
      const b = o.barras === "inferior" ? o.zona.inferior : o.zona.superior;
      const n = gruposDe(b).reduce((s, x) => s + x.n, 0);
      d.dato("b", "b", g.b, "mm");
      d.paso("s", "s", `(b - 2*(${a.recubrimiento} + ${cercos.diametro}) - ${b.diametro})/${Math.max(1, n - 1)}`, "mm", { que: `En la cara ${o.barras === "inferior" ? "inferior" : "superior"}, con ${textoBarras(b)}` });
    }
    d.dato("m", "s_{máx}", SEPARACION_BARRAS_TORSION, "mm", { articulo: `${A}§9.2.3(4)` });
    return { d, u: cociente("s/m") };
  }
  d.bloque("Solicitación");
  d.dato("T", "T_{Ed}", e.TEd, "kN·m");
  datos(d, g, a, cercos.diametro);
  pared(d, t, o.cPrima);
  d.dato("cot", "cot θ", COT_THETA_CORTANTE, "", { que: "Inclinación de las bielas, la misma que a cortante", articulo: `${A}§6.3.2(2)` });
  /** El cortante de la sección, con el de lado si lo hay. Deja `V`. */
  const cortante = (sufijo: "VRds" | "VRdmax") => {
    d.bloque("El cortante de la misma sección");
    d.dato("Vz", "V_{Ed}", o.Vz, "kN");
    d.dato("d", "d", e.d, "mm", { que: "Canto útil" });
    d.paso("z", "z", "0.9*d", "mm", { que: "Brazo mecánico" });
    if (!l) return void d.paso("V", "V", "Vz", "kN");
    d.dato("Vy", "V_{y,Ed}", l.Vy, "kN", { que: "De lado, el mayor de la zona" });
    d.dato("Ry", sufijo === "VRds" ? "V_{Rd,s,y}" : "V_{Rd,máx,y}", l[sufijo], "kN", { que: "Lo que aguanta de lado" });
    d.dato("Rz", sufijo === "VRds" ? "V_{Rd,s,z}" : "V_{Rd,máx,z}", sufijo === "VRds" ? l.VRdsZ : e.VRdMax, "kN", { que: "Lo que aguanta en vertical" });
    d.paso("V", "V", "sqrt(Vz^2 + (Vy*Rz/Ry)^2)", "kN", { que: "El vertical que gastaría lo mismo que los dos", modulo: sufijo === "VRds" ? e.VEd : (e.VEdBiela ?? e.VEd) });
  };
  if (id === "torsion-biela") {
    cortante("VRdmax");
    d.bloque("Las bielas, con el cortante y el torsor");
    d.paso("nu", "ν", "0.6*(1 - fck/250)", "", { que: "Reducción del hormigón fisurado", articulo: `${A}(6.6)` });
    d.paso("TRm", "T_{Rd,máx}", "2*nu*fcd*Ak*tef*cot/(1 + cot^2)/1000000", "kN·m", { articulo: `${A}(6.30)`, modulo: t.TRdMax });
    d.paso("VRm", "V_{Rd,máx}", "nu*fcd*b*z/(cot + 1/cot)/1000", "kN", { articulo: `${A}(6.9)`, modulo: e.VRdMax });
    return { d, u: cociente("T/TRm + V/VRm", "(6.29)") };
  }
  if (id === "torsion-cercos") {
    if (!(e.cercoSeparacion > 0)) return null;
    cortante("VRds");
    d.bloque("Los cercos, con el cortante y el torsor", { nota: "El cortante se reparte entre todas las ramas; el torsor, sólo en las de fuera. Manda una rama de fuera, que lleva los dos." });
    d.paso("aV", "a_{V}", `1000*V/(${e.ramas}*z*fyd*cot)`, "mm²/mm", { que: "Lo que pide el cortante en una rama", articulo: `${A}(6.8)` });
    d.paso("aT", "a_{T}", "10^6*T/(2*Ak*fyd*cot)", "mm²/mm", { que: "Lo que pide el torsor en ella", articulo: `${A}§6.3.2(2)` });
    d.paso("ah", "a_{sw}", `${getBarArea(e.cercoDiametro)}/${e.cercoSeparacion}`, "mm²/mm", { que: `Lo que hay: Ø${e.cercoDiametro} cada ${e.cercoSeparacion} mm` });
    return { d, u: cociente("(aV + aT)/ah") };
  }
  if (id !== "torsion-longitudinal") return null;
  d.bloque("Las barras longitudinales", { nota: "El torsor tracciona las barras de todo el perímetro. Su mitad se la lleva la armadura de cada cara, que en la traccionada se suma a la de la flexión." });
  d.paso("uk", "u_{k}", "2*(b + h - 2*tef)", "mm", { que: "Perímetro de la línea media de la pared", modulo: t.uk });
  d.paso("F", "F_{T}", "1000*T*uk*cot/(2*Ak)", "kN", { que: "Tracción de las barras", articulo: `${A}(6.28)` });
  const [tira, otra] = o.abajo ? [o.zona.inferior, o.zona.superior] : [o.zona.superior, o.zona.inferior];
  d.paso("As", "A_{s}", areas(tira), "mm²", { que: `La cara que tracciona la flexión, ${textoBarras(tira)}`, modulo: e.AsTraccion });
  d.paso("Asc", "A_{s}′", areas(otra), "mm²", { que: `La otra, ${textoBarras(otra)}`, modulo: e.AsCompresion });
  if (!(e.MRd > 0)) return { d, u: Infinity };
  d.dato("M", "M_{Ed}", e.MEd, "kN·m", { que: e.MEd > o.My + 1e-9 ? "Momento de la misma sección, con lo que gasta la flexión de lado" : "Momento de la misma sección" });
  d.dato("MRd", "M_{Rd}", e.MRd, "kN·m", { que: "Momento resistente de esa cara", nota: o.N > 0 ? "Con la tracción de la viga" : "El desarrollado en su comprobación a flexión" });
  d.paso("ut", "η_{1}", "M/MRd + 1000*F/2/(As*fyd)", "", { que: "En la cara traccionada" });
  d.paso("uc", "η_{2}", "1000*F/2/(Asc*fyd)", "", { que: "En la otra, sin contar que la flexión la comprime" });
  return { d, u: cociente("max(ut, uc)", "§6.3.2(3)") };
}

function suspension(g: GeometriaViga, a: ArmadoViga, o: Extract<OrigenVigaHormigon, { que: "suspension" }>): DesarrolloMas {
  const d = new Desarrollo();
  const { e, cercos } = o;
  const ramas = ramasDe(cercos);
  datos(d, g, a, cercos.diametro);
  d.bloque("Lo que cuelga", { nota: "El forjado llega a la viga por abajo: su carga hay que subirla hasta arriba con cercos, además de los del cortante. Si por un lado carga más, cuelga sólo de las ramas de esa mitad." });
  d.dato("F", "F", e.fuerza, "kN/m", { que: "Carga por metro que tienen que subir los cercos" });
  d.paso("aS", "a_{colgar}", "F/fyd", "mm²/mm", { articulo: `${A}§6.2.1(9)` });
  const suma = ["aS"];
  if (o.torsion || e.V > o.VRdC) {
    d.bloque("El cortante", { nota: o.torsion ? "La viga se arma a torsión: los cercos llevan el cortante entero." : "Pasa de lo que aguanta el hormigón solo: los cercos lo llevan entero." });
    d.dato("V", "V_{Ed}", e.V, "kN");
    if (!o.torsion) d.dato("VRc", "V_{Rd,c}", o.VRdC, "kN", { que: "Lo que aguanta el hormigón solo" });
    d.dato("d", "d", o.d, "mm", { que: "Canto útil" });
    d.dato("cot", "cot θ", COT_THETA_CORTANTE);
    d.paso("aV", "a_{V}", "1000*V/(0.9*d*fyd*cot)", "mm²/mm", { articulo: `${A}(6.8)` });
    suma.push("aV");
  } else d.bloque("El cortante", { nota: "No pasa de lo que aguanta el hormigón solo: los cercos quedan libres para colgar el forjado." }).dato("V", "V_{Ed}", e.V, "kN");
  if (o.torsion) {
    pared(d, o.torsion, o.cPrima);
    d.dato("T", "T_{Ed}", e.T, "kN·m");
    d.paso("aT", "a_{T}", `${ramas}*10^6*T/(2*Ak*fyd*cot)`, "mm²/mm", { que: "Lo que pide el torsor en una rama, en todas", articulo: `${A}§6.3.2(2)` });
    suma.push("aT");
  }
  d.bloque("Los cercos");
  d.paso("ah", "a_{sw}", `${ramas}*${getBarArea(cercos.diametro)}/${cercos.separacion}`, "mm²/mm", { que: `Lo que hay: Ø${cercos.diametro} cada ${cercos.separacion} mm, ${ramas === 1 ? "una rama" : `${ramas} ramas`}` });
  return { d, u: d.paso("u", "η", suma.length > 1 ? `(${suma.join(" + ")})/ah` : "aS/ah", "", uso) };
}

// ─── Las reglas de armado con sismo ─────────────────────────────────────────────────────────────

function sismo(g: GeometriaViga, v: DemandasVano, a: ArmadoViga, id: string, zona: ZonaViga): DesarrolloMas | null {
  if (!v.sismo) return null;
  const d = new Desarrollo();
  const z = armaduraZona(a, zona);
  const ART = "NCSE-02, art. 4.5.2.1";
  d.bloque("Regla de armado con sismo", { nota: "La pide la aceleración de cálculo de la obra, no un esfuerzo: es de las vigas principales con 0,16 g o más." });
  d.dato("ac", "a_{c}", v.sismo.ac, "g", { que: "Aceleración sísmica de cálculo" });
  switch (id) {
    case "sismo-inf-barras":
    case "sismo-sup-barras": {
      const b = id === "sismo-inf-barras" ? a.inferior : z.superior;
      const gs = [...gruposDe(b)].sort((x, y) => y.diametro - x.diametro);
      const segunda = gs[0]!.n >= 2 ? gs[0]!.diametro : (gs[1]?.diametro ?? 0);
      if (!(segunda > 0)) return { d, u: Infinity };
      d.dato("o", "Ø", segunda, "mm", { que: `La segunda barra más gruesa de ${textoBarras(b)}: tienen que ser dos` });
      d.dato("m", "Ø_{mín}", 16, "mm", { que: "Al menos 2Ø16 en cada cara", articulo: ART });
      return { d, u: d.paso("u", "η", "m/o", "", uso) };
    }
    case "sismo-inf-cuantia":
      d.dato("b", "b", g.b, "mm");
      d.dato("h", "h", g.h, "mm");
      d.paso("As", "A_{s}", `${a.inferior.n}*pi*${a.inferior.diametro}^2/4`, "mm²", { que: `La armadura inferior corrida, ${a.inferior.n}Ø${a.inferior.diametro}` });
      d.paso("m", "A_{s,mín}", "0.004*b*h", "mm²", { que: "El 4 ‰ de la sección", articulo: ART });
      return { d, u: d.paso("u", "η", "m/As", "", uso) };
    case "sismo-cercos":
      d.dato("h", "h", g.h, "mm");
      d.paso("l", "l", "2*h/1000", "m", { que: "Desde cada soporte, los cercos van más juntos" });
      d.dato("s", "s", z.cercos.separacion, "mm", { que: "Separación de los cercos en esa zona" });
      d.dato("m", "s_{máx}", 100, "mm", { articulo: ART });
      return { d, u: d.paso("u", "η", "s/m", "", uso) };
  }
  return null;
}
