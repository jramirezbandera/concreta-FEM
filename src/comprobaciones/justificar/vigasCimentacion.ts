/**
 * JU5 (`docs/fem3d/justificacion.md` §10): el desarrollo de las comprobaciones de una viga de cimentación, centradora o de
 * atado: las de su vano, con el de las vigas, y las del axil de atado de la NCSE-02.
 */
import { armadoViga, textoBarras, type ArmadoVanoViga, type BarrasCara, type DatosArmado } from "../armado.ts";
import { getConcrete, getFyd } from "../concreta/data/materials.ts";
import { getBarArea } from "../concreta/data/rebar.ts";
import { beamMNCapacity } from "../concreta/lib/calculations/rcBeamMN.ts";
import { comoViga, datosAtado, vanoDe, type DemandasVigaCimentacion, type FilaAtado } from "../vigasAtado.ts";
import type { FilaViga } from "../comprobar/vigas.ts";
import { Desarrollo, NoCuadra } from "./desarrollo.ts";
import { bloqueAgotamiento } from "./seccionAgotada.ts";
import { desarrolloViga, type DesarrolloViga } from "./vigas.ts";

const uso = { que: "Aprovechamiento" };
const NCSE = "NCSE-02 §4.3.2";

export function desarrolloVigaCimentacion(D: DemandasVigaCimentacion, b: number, h: number, fck: number, armado: ArmadoVanoViga, datos: DatosArmado | undefined, f: FilaAtado): DesarrolloViga | null {
  const a = armadoViga({ inferior: armado.inferior, superior: armado.superior, cercos: armado.cercos, ...(armado.piel ? { piel: armado.piel } : {}) }, datosAtado(datos));
  const v = vanoDe(D);
  if ("motivo" in v) return null;
  const dv = comoViga(D, b, h, fck);
  // La armadura mínima de una cara que no tracciona, como en cualquier zona
  if (f.id.startsWith("minimos/")) {
    const zona = v.zonas[1]!;
    return desarrolloViga(dv, v, a, { ...f, id: `centro/${f.id.slice(8)}`, zona: zona.zona } as unknown as FilaViga);
  }
  if (!/^atado-|-flexotraccion-sismo$/.test(f.id)) return desarrolloViga(dv, v, a, f as unknown as FilaViga);
  const d = new Desarrollo();
  if (f.id === "atado-axil") {
    d.bloque("Sin axil de atado", { nota: "La obra no lleva sismo: esta viga sólo tiene sus mínimos y, si es centradora, su flexión." });
    return { d, u: null };
  }
  const N = D.axil!.valor;
  d.bloque("Axil de atado", { nota: "Con sismo, las vigas de cimentación tienen que poder tirar y empujar de las zapatas que unen." });
  d.dato("N", "N_{Ed}", N, "kN", { que: `La mayor fuerza horizontal de la base de ${D.axil!.pilar} con sismo`, articulo: NCSE });
  const m = getConcrete(fck);
  const areas = (x: BarrasCara) => `${x.n}*${getBarArea(x.diametro)}`;
  d.bloque("Sección");
  d.dato("b", "b", 1000 * b, "mm", { que: "Ancho" });
  d.dato("h", "h", 1000 * h, "mm", { que: "Canto" });
  d.paso("As", "A_{s}", `${areas(a.inferior)} + ${areas(a.superior)}`, "mm²", { que: `Las dos caras: ${textoBarras(a.inferior)} y ${textoBarras(a.superior)}` });
  d.dato("fcd", "f_{cd}", m.fcd, "N/mm²", { que: "Hormigón, con γ_{c} = 1,5" });
  d.dato("fyd", "f_{yd}", getFyd(a.fyk), "N/mm²", { que: "Acero, con γ_{s} = 1,15" });
  if (f.id === "atado-traccion") {
    d.bloque("A tracción");
    d.paso("NR", "N_{t,Rd}", "As*fyd/1000", "kN", { que: "Todo el acero longitudinal" });
    return { d, u: d.paso("u", "η", "N/NR", "", uso) };
  }
  if (f.id === "atado-compresion") {
    d.bloque("A compresión", { nota: "Va contra el terreno: no pandea." });
    d.paso("NR", "N_{Rd}", "(fcd*(b*h - As) + min(fyd, 400)*As)/1000", "kN");
    return { d, u: d.paso("u", "η", "N/NR", "", uso) };
  }
  const superior = f.id.includes("sup-");
  const e = superior ? (D.centradora?.superiorSismo ?? D.flexionSismo?.superior) : (D.centradora?.inferiorSismo ?? D.flexionSismo?.inferior);
  if (!e) return null;
  const [tira, otra] = superior ? [a.superior, a.inferior] : [a.inferior, a.superior];
  d.bloque("Flexión con esa tracción");
  d.dato("M", "M_{Ed}", e.Md, "kN·m", { que: `El mayor con sismo que tracciona la cara ${superior ? "superior" : "inferior"}` });
  const x = beamMNCapacity({ b: 1000 * b, h: 1000 * h, fck, fyk: a.fyk, cover: a.recubrimiento, stirrupDiam: a.cercos.diametro, tensNBars: tira.n, tensBarDiam: tira.diametro, compNBars: otra.n, compBarDiam: otra.diametro }, -N);
  if (!(x.mode === "ok" && x.MRd > 0)) return { d, u: Infinity };
  const c = (y: BarrasCara) => 500 * h - a.recubrimiento - a.cercos.diametro - y.diametro / 2;
  const R = bloqueAgotamiento(d, { b: 1000 * b, h: 1000 * h, fcd: m.fcd, fyd: getFyd(a.fyk), epsC2: m.eps_c2, epsCu: m.eps_cu, nExp: m.n, barras: [{ v: -c(tira), w: 0, area: tira.n * getBarArea(tira.diametro) }, { v: c(otra), w: 0, area: otra.n * getBarArea(otra.diametro) }] }, -N, 1, 0);
  if (Math.abs(R - x.MRd) > 3e-3 * R + 0.01) throw new NoCuadra(`el momento de la sección es ${R} y la comprobación toma ${x.MRd}`);
  d.dato("MRd", "M_{Rd}", x.MRd, "kN·m", { que: "El de la comprobación" });
  d.bloque("Comparación");
  return { d, u: d.paso("u", "η", "M/MRd", "", uso) };
}
