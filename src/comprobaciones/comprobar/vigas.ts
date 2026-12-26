/**
 * Fase CO2 (`docs/fem3d/comprobaciones.md` §4.3): comprobar un vano de viga con un armado dado.
 *
 * El juez es el módulo de vigas de Concreta (`calcRCBeam`, copiado sin tocar en `../concreta/`): una
 * llamada por zona del vano (inicio, centro y fin), con su sección «vano» (tracción abajo: la armadura
 * inferior con el mayor My de la zona) y su sección «apoyo» (tracción arriba: la superior de esa zona
 * con el menor My). Cada fila del módulo depende de un solo esfuerzo (la flexión, de My; el cortante, de
 * Vz; la fisuración, del momento cuasipermanente) y basta su envolvente. Las que juntan varios, que son de
 * aquí, se miran en todos los puntos que pueden mandar (`DemandasZona.interaccion`).
 *
 * Qué filas del módulo se toman de cada sección:
 *  - las de la flexión (momento, cuantía mínima, separación de barras, fisuración), sólo si esa cara
 *    tracciona en alguna combinación; si no, sólo que sus barras quepan;
 *  - las del cortante, de la sección cuya cara tracciona donde el cortante es mayor;
 *  - la cuantía máxima, una vez por zona.
 *
 * Además de las filas del módulo:
 *  - la flecha (CO-k), de la deformada del modelo por el factor de sección fisurada y fluencia del
 *    módulo (`crackedDeflectionFactor`): la total a plazo infinito y la activa;
 *  - la torsión (CO-h, `torsion.ts`): la de equilibrio se comprueba, y también la que pasa del torsor de
 *    fisuración sin que se sepa de qué es (F20); la de compatibilidad, por debajo de él, se da;
 *  - la tracción sola y la flexión con tracción, con el M–N del módulo (`beamMNCapacity`);
 *  - con una sola barra por cara (CO2-p), que la viga sea estrecha; los ganchos de una rama no arman a torsión;
 *  - en una viga peraltada, los cercos de los que cuelga el forjado, además de los del cortante y la
 *    torsión (`suspension.ts`).
 *
 * Lo que no se comprueba no sale nunca como «cumple» (§4.2, punto 9): va a `pendientes`.
 *
 * Unidades del armado: mm y MPa, las del módulo.
 */
import { calcRCBeam, fisuracionRC, pickSectionInputs, type RCBeamSectionResult } from "../concreta/lib/calculations/rcBeams.ts";
import { beamMNCapacity } from "../concreta/lib/calculations/rcBeamMN.ts";
import { separacionLibreMinima } from "../concreta/lib/calculations/detalladoRC.ts";
import { crackedDeflectionFactor } from "../concreta/lib/calculations/crackedDeflection.ts";
import { makeCheck, makeDetailingCheck, toStatus, type CheckRow, type CheckStatus } from "../concreta/lib/calculations/types.ts";
import { getConcrete } from "../concreta/data/materials.ts";
import { getBarArea } from "../concreta/data/rebar.ts";
import { wkMax } from "../concreta/data/factors.ts";
import { dec } from "../concreta/lib/units/format.ts";
import type { RCBeamInputs } from "../concreta/data/defaults.ts";
import { ANCHO_UNA_BARRA, gruposDe, inferiorDeZona, ramasDe, superiorDeZona, unaBarra, type ArmadoViga, type BarrasSeccion, type CercosViga } from "../armado.ts";
import type { DemandasVano, DemandasViga, DemandasZona, ExtremoViga, FlechaVano, ZonaViga } from "../demandas/vigas.ts";
import { filasSismoViga, motivoVigaDuctil, MU_ALTA } from "../sismoArmado.ts";
import { losQueMandan, TRACCION_MINIMA, type InteraccionZona } from "../demandas/interaccion.ts";
import { resistencias } from "./gammas.ts";
import { bajaTraccion, cortanteLateral, superficieViga, usoLateral } from "./vigaLateral.ts";
import { combinaCortantes } from "./torsionPilar.ts";
import { filaSuspension } from "./suspension.ts";
import { filaTorsionCompatibilidad, filasTorsion, torsionRC, type EstadoTorsion, type TorsionRC } from "./torsion.ts";
import { apuntar } from "../origenFila.ts";

export type { ArmadoVanoViga, ArmadoViga } from "../armado.ts";

/** Lo que hay que aumentar si una fila falla: una armadura del vano, o la sección (nada que proponer). */
export type GrupoArmado = "inferior" | "superior" | "superiorInicio" | "superiorFin" | "cercos" | "cercosInicio" | "cercosFin" | "piel" | "seccion";

export interface FilaViga {
  /** `<zona>/<cara>-<fila del módulo>`, `<zona>/<fila>` o, las del vano entero, `flecha-…`. */
  id: string;
  zona?: ZonaViga;
  descripcion: string;
  articulo: string;
  /** El del módulo; infinito si la fila falla sin cociente, y 0 en las informativas. */
  aprovechamiento: number;
  estado: CheckStatus;
  informativa?: true;
  /** La combinación y la estación de la demanda de la fila (las reglas de armado no tienen). */
  comb?: string;
  s?: number;
  /** Con los signos pésimos del sismo (VS-o). */
  pesimos?: true;
  grupo: GrupoArmado;
  /** La fila del módulo, entera. */
  fila: CheckRow;
}

export interface PendienteViga {
  motivo: string;
  zona?: ZonaViga;
}

export interface ComprobacionVano {
  indice: number;
  desde: number;
  hasta: number;
  apoyos: [string | null, string | null];
  filas: FilaViga[];
  /** El mayor de las filas (0 sin ninguna; infinito si alguna falla sin cociente). */
  aprovechamiento: number;
  pendientes: PendienteViga[];
  /** Ninguna fila falla y nada queda pendiente. */
  cumple: boolean;
  /** Llamadas al módulo. */
  llamadas: number;
}

export interface ComprobacionViga {
  viga: string;
  cumple: boolean;
  vanos: ComprobacionVano[];
}

/** La sección y el hormigón de la viga en las unidades del módulo; o por qué no se comprueba. */
export interface GeometriaViga {
  /** mm */
  b: number;
  h: number;
  /** MPa */
  fck: number;
}

export function geometriaViga(d: Pick<DemandasViga, "seccion" | "material">): GeometriaViga | { motivo: string } {
  if (d.material.tipo !== "hormigon") return { motivo: `el material ${d.material.id} no es hormigón` };
  const s = d.seccion;
  if (s.forma !== "rectangular") return { motivo: `la sección ${s.id} (${s.forma}) no es rectangular` };
  return { b: 1000 * s.b, h: 1000 * s.h, fck: d.material.fck };
}

/** Por debajo de esto (kN·m), una cara no tracciona. */
export const MOMENTO_MINIMO = 1e-6;
/**
 * La flexión lateral que cuenta: el momento, desde esta parte del que fisura la sección en esa dirección
 * (fctm·h·b²/6); el cortante, desde esta parte de VRd,c. Nunca por debajo de 1 kN·m o 1 kN. Es de la
 * sección, no del momento de al lado: con un cociente por My, una combinación más podía esconderla.
 */
export const LATERAL_RELEVANTE = 0.1;
/** La parte de la armadura inferior del vano que ha de llegar a los apoyos (CE A19 §9.2.1.4(1), β2). */
export const PARTE_EN_APOYOS = 0.25;
/** Compresión, en fracción de fcd·Ac, desde la que la viga trabaja como un pilar y no se comprueba. */
export const COMPRESION_RELEVANTE = 0.1;
/** La torsión de compatibilidad se da desde esta fracción del torsor de fisuración TRd,c. */
export const TORSION_INFORMATIVA = 0.05;
/** El momento en la cara de un apoyo, no menos que esta parte del de empotramiento perfecto (CE A19 §5.3.2.2(3)). */
export const FRACCION_EMPOTRAMIENTO = 0.65;
/** La flecha total admisible: L/300 (DB SE 4.3.3.1(3), apariencia, combinación casi permanente). */
export const FLECHA_TOTAL = 300;

export const FILAS_FLEXION = new Set(["bending", "bending-over", "as-min", "bar-spacing", "cracking"]);
export const FILAS_CORTANTE = new Set(["shear", "shear-max", "rho-w-min", "stirrup-spacing-max", "stirrup-legs-spacing"]);
const NOMBRE_ZONA: Record<ZonaViga, string> = { inicio: "Apoyo de inicio", centro: "Centro del vano", fin: "Apoyo del fin" };

/** La armadura de cada cara (las corridas con el refuerzo de la zona, CO2-m) y los cercos de una zona. */
export function armaduraZona(a: Omit<ArmadoViga, "recubrimiento" | "fyk" | "phiEf" | "exposicion" | "flechaActiva">, zona: ZonaViga): { inferior: BarrasSeccion; superior: BarrasSeccion; cercos: CercosViga } {
  return {
    inferior: inferiorDeZona(a, zona),
    superior: superiorDeZona(a, zona),
    cercos: (zona === "inicio" ? a.cercosInicio : zona === "fin" ? a.cercosFin : undefined) ?? a.cercos,
  };
}

/** Lo que una zona le pide al módulo, kN y kN·m en valor absoluto. */
export interface EsfuerzosZona {
  /** ELU: el momento que tracciona la cara inferior y el que tracciona la superior. */
  positivo: number;
  negativo: number;
  cortante: number;
  /** ELS cuasipermanente. */
  cpPositivo: number;
  cpNegativo: number;
}

export function esfuerzosZona(z: DemandasZona): EsfuerzosZona {
  return {
    positivo: Math.max(0, z.positivo.valor),
    negativo: Math.max(0, -z.negativo.valor),
    cortante: z.cortante.valor,
    cpPositivo: Math.max(0, z.cpPositivo?.valor ?? 0),
    cpNegativo: Math.max(0, -(z.cpNegativo?.valor ?? 0)),
  };
}

/**
 * La entrada del módulo para una zona: «vano» es la sección con la tracción abajo y «apoyo», con la
 * tracción arriba. El momento cuasipermanente va entero (`loadType: "custom"` con ψ₂ = 0, §4.2 punto
 * 7) y la flecha del módulo, que es de una fórmula de viga, no se pide (L = 0): sale del modelo.
 */
export function entradaModuloViga(g: GeometriaViga, a: ArmadoViga, zona: ZonaViga, e: EsfuerzosZona): RCBeamInputs {
  const { inferior, superior, cercos } = armaduraZona(a, zona);
  const estribos = { diam: cercos.diametro, sep: cercos.separacion, ramas: ramasDe(cercos) };
  return {
    mode: "portico",
    title: "",
    b: g.b,
    h: g.h,
    cover: a.recubrimiento,
    fck: g.fck,
    fyk: a.fyk,
    exposureClass: a.exposicion,
    loadType: "custom",
    psi2Custom: 0,
    L: 0,
    structSystem: "ss",
    vano_Md: e.positivo,
    vano_VEd: e.cortante,
    vano_M_G: e.cpPositivo,
    vano_M_Q: 0,
    vano_bot_nBars: inferior.n,
    vano_bot_barDiam: inferior.diametro,
    vano_top_nBars: superior.n,
    vano_top_barDiam: superior.diametro,
    vano_stirrupDiam: estribos.diam,
    vano_stirrupSpacing: estribos.sep,
    vano_stirrupLegs: estribos.ramas,
    apoyo_Md: e.negativo,
    apoyo_VEd: e.cortante,
    apoyo_M_G: e.cpNegativo,
    apoyo_M_Q: 0,
    apoyo_top_nBars: superior.n,
    apoyo_top_barDiam: superior.diametro,
    apoyo_bot_nBars: inferior.n,
    apoyo_bot_barDiam: inferior.diametro,
    apoyo_stirrupDiam: estribos.diam,
    apoyo_stirrupSpacing: estribos.sep,
    apoyo_stirrupLegs: estribos.ramas,
  };
}

/**
 * Las filas de una cara con barras de diámetros distintos (CO2-m). El módulo la recibe con sus barras
 * equivalentes, que dan exactos el acero y el canto útil; aquí van las dos reglas que dependen de cada barra:
 *  - la separación libre, con las que hay repartidas en el ancho y la mayor como referencia (CE A19 §8.2);
 *  - la fisuración, con el diámetro equivalente de una mezcla, Σn·Ø² / Σn·Ø (CE A19 §7.3.4(3), ec. 7.12),
 *    y la separación entre las que hay, con las cuentas del módulo (`fisuracionRC`).
 * Con un solo diámetro, las del módulo tal cual.
 */
export function filasCara(entrada: RCBeamInputs, cara: "inf" | "sup", sec: RCBeamSectionResult, barras: BarrasSeccion): CheckRow[] {
  if (!barras.grupos) return sec.checks;
  const inp = pickSectionInputs(entrada, cara === "inf" ? "vano" : "apoyo");
  const g = barras.grupos;
  const n = g.reduce((t, x) => t + x.n, 0);
  const suma = g.reduce((t, x) => t + x.n * x.diametro, 0);
  const mayor = Math.max(...g.map((x) => x.diametro));
  const libre = inp.b - 2 * inp.cover - 2 * inp.stirrupDiam - suma;
  let separacion: CheckRow;
  if (libre <= 0) separacion = { id: "bar-spacing-impossible", description: "Barras no caben en la seccion", value: `Espacio disponible: ${libre.toFixed(0)} mm`, limit: "> 0 mm", utilization: Infinity, status: "fail", article: "CE Anejo 19 §8.2" };
  else {
    const s = libre / (n - 1);
    const [min, max] = [separacionLibreMinima(mayor, inp.aggSize), Math.min(300, 3 * inp.h)];
    separacion = makeDetailingCheck("bar-spacing", "Separacion entre barras", s < min ? min : s, s < min ? s : max, `s = ${s.toFixed(0)} mm`, `${min}-${max} mm`, "CE Anejo 19 §8.2");
  }
  const { wk } = fisuracionRC({ ...inp, nBars: n, barDiam: g.reduce((t, x) => t + x.n * x.diametro ** 2, 0) / suma }, sec.As, sec.d);
  const limite = wkMax[inp.exposureClass] ?? 0.3;
  return sec.checks.map((f) => {
    if (f.id === "bar-spacing" || f.id === "bar-spacing-impossible") return separacion;
    return f.id === "cracking" ? makeCheck("cracking", f.description, wk, limite, `wk = ${dec(wk, 3)} mm`, `wmax = ${dec(limite, 2)} mm`, f.article) : f;
  });
}

/** El mayor Ø de una cara, mm. */
const mayorDe = (b: BarrasSeccion) => Math.max(...gruposDe(b).map((g) => g.diametro));
/** Cuántas barras lleva una cara. */
const barrasDe = (b: BarrasSeccion) => gruposDe(b).reduce((t, g) => t + g.n, 0);

const gravedad = (e: CheckStatus) => (e === "fail" ? 2 : e === "warn" ? 1 : 0);
const informativa = (f: CheckRow) => f.status !== "fail" && (f.neutral === true || f.status === "neutral" || !Number.isFinite(f.utilization));
const aprovechamientoDe = (f: CheckRow) => (f.status === "neutral" ? 0 : Number.isFinite(f.utilization) ? f.utilization : f.status === "fail" ? Infinity : 0);

/** La flecha de un vano con su armado: la total a plazo infinito y la activa, m, con sus factores. */
export interface FlechaComprobada {
  /** Factor de la flecha cuasipermanente a plazo infinito (fisuración y fluencia) y de la instantánea (fisuración). */
  kDiferida: number;
  kInstantanea: number;
  /** Factor de la instantánea del peso propio (0 si no se descuenta). */
  kPesoPropio: number;
  zeta: number;
  /** m, en valor absoluto, con la estación y las combinaciones que las dan. */
  total: { valor: number; s: number; comb: string };
  activa: { valor: number; s: number; comb: string };
}

/**
 * La flecha (CO-k): la elástica del modelo por el factor de sección fisurada del módulo.
 *
 *   total  = k_dif·δ_cp                                   (apariencia: ≤ L/300)
 *   activa = k_dif·δ_cp + k_inst·(δ_c − δ_cp) − k_pp·δ_pp  (lo que se deforma tras la tabiquería)
 *
 * δ_cp, δ_c y δ_pp: las flechas elásticas relativas en la ELS cuasipermanente, en la característica y
 * con el peso propio solo. k_dif lleva la fisuración y la fluencia (φef) con el mayor momento
 * cuasipermanente del vano; k_inst, la fisuración sin fluencia con el mayor momento característico; y
 * k_pp, la del peso propio con su momento (lo que ya se había deformado al levantar la tabiquería:
 * sólo su flecha instantánea, que es del lado seguro). Sin caso de peso propio, no se descuenta nada.
 * La armadura, la de la cara que gobierna la flecha: la inferior o, en un voladizo, la superior de su
 * apoyo (como el módulo).
 */
export function flechaVano(g: GeometriaViga, a: ArmadoViga, v: DemandasVano): FlechaComprobada | null {
  const f = v.flecha;
  if (!f) return null;
  const zona: ZonaViga | null = f.voladizo === "fin" ? "inicio" : f.voladizo === "inicio" ? "fin" : null;
  const barras = zona ? armaduraZona(a, zona).superior : armaduraZona(a, "centro").inferior;
  const cercos = zona ? armaduraZona(a, zona).cercos : a.cercos;
  const d = g.h - a.recubrimiento - cercos.diametro - barras.diametro / 2;
  const As = barras.n * getBarArea(barras.diametro);
  return flechaConFactor(f, a.phiEf, (M, phiEf) => crackedDeflectionFactor({ b: g.b, h: g.h, fck: g.fck, As, d, Mcp: M, phiEf }));
}

/** La flecha de `flechaVano` con el factor de sección fisurada que se dé (el de una sección en T, en las viguetas): de un momento (kN·m) y un φef. */
export function flechaConFactor(f: FlechaVano, fluencia: number, factor: (M: number, phiEf: number) => { k: number; zeta: number }): FlechaComprobada {
  const mayor = (l: readonly { momento: number }[]) => l.reduce((m, x) => Math.max(m, x.momento), 0);
  const dif = factor(mayor(f.cuasipermanente), Math.max(0, fluencia));
  const kInst = factor(mayor(f.caracteristica), 0).k;
  const kPp = f.pesoPropio ? factor(f.pesoPropio.momento, 0).k : 0;
  let total = { valor: 0, s: f.s[0]!, comb: f.cuasipermanente[0]?.comb ?? "" };
  let activa = { valor: 0, s: f.s[0]!, comb: f.caracteristica[0]?.comb ?? "" };
  // 0 × ∞ (sin flecha y k = ∞ por una cara sin armadura) es 0, no NaN
  const por = (k: number, x: number) => (x === 0 ? 0 : k * x);
  for (const cp of f.cuasipermanente) {
    for (let j = 0; j < f.s.length; j++) {
      const t = Math.abs(por(dif.k, cp.relativa[j]!));
      if (t > total.valor) total = { valor: t, s: f.s[j]!, comb: cp.comb };
      for (const c of f.caracteristica) {
        const x = Math.abs(por(dif.k, cp.relativa[j]!) + por(kInst, c.relativa[j]! - cp.relativa[j]!) - por(kPp, f.pesoPropio?.relativa[j] ?? 0));
        if (x > activa.valor) activa = { valor: x, s: f.s[j]!, comb: c.comb };
      }
    }
  }
  return { kDiferida: dif.k, kInstantanea: kInst, kPesoPropio: kPp, zeta: dif.zeta, total, activa };
}

/** JU5: con qué se ha sacado una fila de las que juntan esfuerzos (`justificar/vigasMas.ts`). */
export type OrigenVigaHormigon =
  | { que: "traccion"; N: number; M: number; mn: ReturnType<typeof beamMNCapacity>; traccion: BarrasSeccion; compresion: BarrasSeccion; cercos: CercosViga }
  | { que: "esviada"; zona: ArmaduraDeZona; axil: number; My: number; Mz: number; M: number; MRd: number }
  | { que: "lateral"; zona: ArmaduraDeZona; axil: number; Vy: number; Vz: number; abajo: boolean; VRdY: number; VRdZ: number }
  | { que: "compatibilidad"; t: TorsionRC; cPrima: number; TEd: number; VEd: number; VRdC: number }
  | { que: "torsion"; t: TorsionRC; cPrima: number; e: EstadoTorsion; /** La tracción con la que sale MRd, kN. */ N: number; Vz: number; lateral: { Vy: number; VRds: number; VRdmax: number; VRdsZ: number } | null; My: number; abajo: boolean; barras: GrupoArmado; zona: ArmaduraDeZona }
  | { que: "suspension"; e: { fuerza: number; V: number; T: number }; d: number; VRdC: number; torsion: TorsionRC | null; cPrima: number; cercos: CercosViga };
export interface ArmaduraDeZona {
  inferior: BarrasSeccion;
  superior: BarrasSeccion;
  cercos: CercosViga;
}

/** Los puntos de una zona que pueden mandar; los de unas demandas hechas a mano, sus cuatro extremos. */
export function interaccionZona(z: DemandasZona): InteraccionZona {
  if (z.interaccion) return z.interaccion;
  const todos = [z.positivo, z.negativo, z.cortante, z.torsion].filter((x) => x.esfuerzos.length === 6);
  const mayor = (f: (e: number[]) => number): ExtremoViga | null => todos.reduce<ExtremoViga | null>((m, x) => (f(x.esfuerzos) > (m?.valor ?? 0) ? { ...x, valor: f(x.esfuerzos) } : m), null);
  return {
    inferior: todos.filter((x) => x.esfuerzos[4]! >= 0),
    superior: todos.filter((x) => x.esfuerzos[4]! < 0),
    acero: todos,
    compresion: mayor((e) => -e[0]!),
    mz: mayor((e) => Math.abs(e[5]!)),
    vy: mayor((e) => Math.abs(e[1]!)),
    lateral: todos.filter((x) => x.esfuerzos[5] !== 0),
    cortantes: todos.filter((x) => x.esfuerzos[1] !== 0),
  };
}

/** Comprueba un vano de una viga con su armado. */
export function comprobarVano(d: DemandasViga, v: DemandasVano, a: ArmadoViga): ComprobacionVano {
  const filas = new Map<string, FilaViga>();
  const pendientes = new Map<string, PendienteViga>();
  let llamadas = 0;
  const pendiente = (motivo: string, zona?: ZonaViga) => {
    if (!pendientes.has(motivo)) pendientes.set(motivo, { motivo, ...(zona ? { zona } : {}) });
  };
  /** Se queda con la peor de cada fila. */
  const anotar = (id: string, fila: CheckRow, grupo: GrupoArmado, descripcion: string, zona?: ZonaViga, e?: ExtremoViga | null, origen?: OrigenVigaHormigon) => {
    const u = aprovechamientoDe(fila);
    const previa = filas.get(id);
    if (previa && !(gravedad(fila.status) > gravedad(previa.estado) || (gravedad(fila.status) === gravedad(previa.estado) && u > previa.aprovechamiento))) return;
    if (origen) apuntar(fila, origen);
    filas.set(id, {
      id,
      ...(zona ? { zona } : {}),
      descripcion,
      articulo: fila.article,
      aprovechamiento: u,
      estado: fila.status,
      ...(informativa(fila) ? { informativa: true as const } : {}),
      ...(e ? { comb: e.comb, s: e.s, ...(e.pesimos ? { pesimos: true as const } : {}) } : {}),
      grupo,
      fila,
    });
  };
  const acabar = (): ComprobacionVano => {
    const lista = [...filas.values()];
    return {
      indice: v.indice,
      desde: v.desde,
      hasta: v.hasta,
      apoyos: v.apoyos,
      filas: lista,
      aprovechamiento: lista.reduce((m, f) => Math.max(m, f.aprovechamiento), 0),
      pendientes: [...pendientes.values()],
      cumple: pendientes.size === 0 && lista.length > 0 && lista.every((f) => f.estado !== "fail"),
      llamadas,
    };
  };

  const g = geometriaViga(d);
  if ("motivo" in g) {
    pendiente(g.motivo);
    return acabar();
  }
  if (d.peraltada && v.zonas.some((z) => !z.suspension)) pendiente("la viga es peraltada y el forjado cuelga de ella: sin la carga que le llega, los cercos que la suben hasta la cara superior (CE Anejo 19 §6.2.1(9)) no se comprueban");
  // CO2-p: una sola barra por cara, sólo en una viga estrecha
  if (unaBarra(a)) {
    const cabe = g.b <= ANCHO_UNA_BARRA + 1e-6;
    const descripcion = "Una sola barra por cara, con ganchos de una rama: sólo en una viga estrecha";
    anotar("una-barra", { id: "una-barra", description: descripcion, value: `b = ${dec(g.b, 0)} mm`, limit: `<= ${ANCHO_UNA_BARRA} mm`, utilization: cabe ? 0 : g.b / ANCHO_UNA_BARRA, status: cabe ? "neutral" : "fail", ...(cabe ? { neutral: true } : {}), article: "CE Anejo 19 §8.5(1) (el ancho, criterio propio)" }, "seccion", descripcion);
  }
  const mat = getConcrete(g.fck);
  const sinEls = v.zonas.some((z) => !z.cpPositivo || !z.cpNegativo);
  if (sinEls) pendiente("sin combinaciones de ELS (casos sin su acción): la fisuración no se comprueba");

  const seccionTorsion = (z: DemandasZona) => {
    const { inferior, superior, cercos } = armaduraZona(a, z.zona);
    const seccion = { b: g.b, h: g.h, fck: g.fck, fyk: a.fyk, cPrima: a.recubrimiento + cercos.diametro + Math.max(mayorDe(inferior), mayorDe(superior)) / 2 };
    return { seccion, t: torsionRC(seccion) };
  };
  // F20: si en algún punto del vano pasa del torsor de fisuración, se arma entero para ella
  const torsionAlta = v.zonas.some((z) => z.torsion.valor > (seccionTorsion(z).t?.TRdC ?? Infinity));

  for (const z of v.zonas) {
    const { inferior, superior, cercos } = armaduraZona(a, z.zona);
    const inter = interaccionZona(z);
    const e = esfuerzosZona(z);
    const entrada = entradaModuloViga(g, a, z.zona, e);
    const r = calcRCBeam(entrada);
    llamadas++;
    if (!r.valid || !r.vano.valid || !r.apoyo.valid) {
      pendiente(`el módulo no admite la entrada: ${r.error ?? r.vano.error ?? r.apoyo.error ?? "sin motivo"}`, z.zona);
      continue;
    }
    const grupoSuperior: GrupoArmado = z.zona === "inicio" ? "superiorInicio" : z.zona === "fin" ? "superiorFin" : "superior";
    const grupoCercos: GrupoArmado = z.zona === "inicio" ? "cercosInicio" : z.zona === "fin" ? "cercosFin" : "cercos";
    const nombre = NOMBRE_ZONA[z.zona];
    const caras = [
      { cara: "inf", texto: "cara inferior", sec: r.vano, grupo: "inferior" as GrupoArmado, M: e.positivo, Ms: e.cpPositivo, elu: z.positivo, cp: z.cpPositivo, traccion: inferior, compresion: superior },
      { cara: "sup", texto: "cara superior", sec: r.apoyo, grupo: grupoSuperior, M: e.negativo, Ms: e.cpNegativo, elu: z.negativo, cp: z.cpNegativo, traccion: superior, compresion: inferior },
    ];
    // ─── Flexión, cuantías y fisuración de cada cara ───────────────────────────────────────────
    for (const c of caras) {
      const tracciona = c.M > MOMENTO_MINIMO || c.Ms > MOMENTO_MINIMO;
      for (const fila of filasCara(entrada, c.cara as "inf" | "sup", c.sec, c.traccion)) {
        if (fila.id === "bar-spacing-impossible") anotar(`${z.zona}/${c.cara}-${fila.id}`, fila, c.grupo, `${nombre}, ${c.texto}: ${fila.description}`, z.zona);
        if (!tracciona || !FILAS_FLEXION.has(fila.id)) continue;
        if (fila.id === "cracking" && sinEls) continue;
        const demanda = fila.id === "cracking" ? c.cp : fila.id === "bending" || fila.id === "bending-over" ? c.elu : null;
        anotar(`${z.zona}/${c.cara}-${fila.id}`, fila, c.grupo, `${nombre}, ${c.texto}: ${fila.description}`, z.zona, demanda);
      }
    }
    // ─── Con tracción en la viga (su axil tiene valor): el axil solo y la flexión con él (F07, F08) ────
    /** MRd de una cara con la tracción N (kN), del M–N del módulo; 0 si el axil solo agota el acero. */
    const capacidades = new Map<string, ReturnType<typeof beamMNCapacity>>();
    const conTraccion = (c: (typeof caras)[number], N: number) => {
      const clave = `${c.cara}:${N}`;
      let mn = capacidades.get(clave);
      if (!mn) {
        mn = beamMNCapacity(
          { b: g.b, h: g.h, fck: g.fck, fyk: a.fyk, cover: a.recubrimiento, stirrupDiam: cercos.diametro, tensNBars: c.traccion.n, tensBarDiam: c.traccion.diametro, compNBars: c.compresion.n, compBarDiam: c.compresion.diametro },
          -N,
        );
        capacidades.set(clave, mn);
      }
      return mn;
    };
    if (!d.axilSinValor)
      for (const c of caras)
        for (const x of c.cara === "inf" ? losQueMandan(inter.inferior, "N-M", (e) => [e[0]!, e[4]!]) : losQueMandan(inter.superior, "N-M", (e) => [e[0]!, -e[4]!])) {
          const N = x.esfuerzos[0]!;
          if (!(N > TRACCION_MINIMA)) continue;
          // El momento que tracciona esta cara; si es negativo, el que la comprime: alivia el axil
          const M = c.cara === "inf" ? x.esfuerzos[4]! : -x.esfuerzos[4]!;
          const mn = conTraccion(c, N);
          const puro = N / mn.NtRd;
          const menor = inferior.n * getBarArea(inferior.diametro) <= superior.n * getBarArea(superior.diametro) ? "inferior" : grupoSuperior;
          anotar(
            `${z.zona}/traccion`,
            { id: "traccion", description: "Traccion: NEd <= As,tot·fyd", value: `${dec(N, 1)} kN`, limit: `${dec(mn.NtRd, 1)} kN`, utilization: puro, status: toStatus(puro), article: "CE Anejo 19 §6.1" },
            menor,
            `${nombre}: Traccion: NEd <= As,tot·fyd`,
            z.zona,
            x,
            { que: "traccion", N, M, mn, traccion: c.traccion, compresion: c.compresion, cercos },
          );
          const u = mn.mode !== "ok" ? Infinity : mn.MRd > 0 ? Math.max(0, M) / mn.MRd : M <= mn.MRd ? 0 : Infinity;
          anotar(
            `${z.zona}/${c.cara}-flexotraccion`,
            { id: "flexotraccion", description: "Flexion con traccion: MEd <= MRd(N)", value: `${dec(M, 1)} kN·m (N = ${dec(N, 1)} kN)`, limit: `${dec(mn.MRd, 1)} kN·m`, utilization: u, status: toStatus(u), article: "CE Anejo 19 §6.1" },
            c.grupo,
            `${nombre}, ${c.texto}: Flexion con traccion: MEd <= MRd(N)`,
            z.zona,
            x,
            { que: "traccion", N, M, mn, traccion: c.traccion, compresion: c.compresion, cercos },
          );
        }
    // ─── El momento mínimo en la cara de un apoyo con continuidad (CO2-j, CE A19 §5.3.2.2(3)) ───
    const emp = z.zona === "inicio" ? v.empotramiento?.[0] : z.zona === "fin" ? v.empotramiento?.[1] : null;
    if (emp && emp.valor < -MOMENTO_MINIMO) {
      const M = FRACCION_EMPOTRAMIENTO * -emp.valor;
      const u = r.apoyo.MRd > 0 ? M / r.apoyo.MRd : Infinity;
      const descripcion = "Momento minimo en la cara del apoyo: 0,65·M de empotramiento perfecto <= MRd";
      anotar(
        `${z.zona}/sup-empotramiento`,
        { id: "empotramiento", description: descripcion, value: `${dec(M, 1)} kN·m (0,65 × ${dec(-emp.valor, 1)})`, limit: `${dec(Math.max(0, r.apoyo.MRd), 1)} kN·m`, utilization: u, status: toStatus(u), article: "CE Anejo 19 §5.3.2.2(3)" },
        grupoSuperior,
        `${nombre}, cara superior: ${descripcion}`,
        z.zona,
        emp,
      );
    }
    anotar(`${z.zona}/as-max`, r.vano.checks.find((f) => f.id === "as-max")!, "seccion", `${nombre}: Armadura maxima (traccion o compresion)`, z.zona);

    // ─── Cortante: la sección cuya cara tracciona donde el cortante es mayor ────────────────────
    const delCortante = z.cortante.esfuerzos[4]! >= 0 ? r.vano : r.apoyo;
    for (const fila of delCortante.checks) {
      if (!FILAS_CORTANTE.has(fila.id)) continue;
      const esfuerzo = fila.id === "shear" || fila.id === "shear-max";
      anotar(`${z.zona}/${fila.id}`, fila, fila.id === "shear-max" ? "seccion" : grupoCercos, `${nombre}: ${fila.description}`, z.zona, esfuerzo ? z.cortante : null);
    }

    // ─── Suspensión: en una peraltada, los cercos de los que cuelga el forjado, además de los demás ────
    if (d.peraltada)
      for (const x of z.suspension ?? []) {
        const { t } = seccionTorsion(z);
        const armada = !!t && x.T > MOMENTO_MINIMO && (v.torsionEquilibrio || !!v.torsionAplicada || torsionAlta);
        const fila = filaSuspension(x, { d: Math.min(r.vano.d, r.apoyo.d), VRdC: Math.min(r.vano.VRdc, r.apoyo.VRdc), fyd: resistencias(g.fck, a.fyk).fyd, torsion: armada ? t : null }, { diametro: cercos.diametro, separacion: cercos.separacion, ramas: ramasDe(cercos) });
        anotar(`${z.zona}/suspension`, fila, grupoCercos, `${nombre}: ${fila.description}`, z.zona, { valor: x.fuerza, s: x.s, comb: x.comb, esfuerzos: [], ...(x.pesimos ? { pesimos: true as const } : {}) }, { que: "suspension", e: x, d: Math.min(r.vano.d, r.apoyo.d), VRdC: Math.min(r.vano.VRdc, r.apoyo.VRdc), torsion: armada ? t : null, cPrima: seccionTorsion(z).seccion.cPrima, cercos });
      }

    // ─── La compresión de pilar, que el módulo no comprueba, y la flexión lateral (CO2-o) ─────────
    if (!d.axilSinValor && (inter.compresion?.valor ?? 0) > (COMPRESION_RELEVANTE * mat.fcd * g.b * g.h) / 1000)
      pendiente(`la viga lleva una compresión de más del ${Math.round(100 * COMPRESION_RELEVANTE)} % de fcd·Ac: trabaja como un pilar y el módulo de vigas no la comprueba`);
    let lateral = false;
    const fisuraLateral = (mat.fctm * g.h * g.b * g.b) / 6e6;
    if ((inter.mz?.valor ?? 0) > Math.max(1, LATERAL_RELEVANTE * fisuraLateral) || (inter.vy?.valor ?? 0) > Math.max(1, LATERAL_RELEVANTE * Math.min(r.vano.VRdc, r.apoyo.VRdc)))
      lateral = true;

    const zona = { inferior, superior, cercos };
    const deLado = lateral ? cortanteLateral(g, a, zona) : null;
    const superficie = lateral ? superficieViga(g, a, zona) : null;
    /** El cortante vertical que resiste la sección de una demanda, con su tracción. */
    const VRdZ = (My: number, N: number) => {
      const sec = My >= 0 ? r.vano : r.apoyo;
      return Math.max(sec.VRdc - bajaTraccion(g, N, g.b, sec.d), Math.min(sec.VRds, sec.VRdmax));
    };
    if (deLado && superficie) {
      for (const x of inter.lateral) {
        const [N, , , , My, Mz] = x.esfuerzos as [number, number, number, number, number, number];
        const axil = d.axilSinValor ? 0 : N;
        const m = usoLateral(superficie, axil, My, Mz);
        const c = caras[My >= 0 ? 0 : 1]!;
        const descripcion = "Flexión esviada, con la sección exacta: MEd ≤ MRd en la dirección del momento";
        anotar(
          `${z.zona}/${c.cara}-esviada`,
          { id: "esviada", description: descripcion, value: `${dec(m.M, 1)} kN·m (Mz = ${dec(Math.abs(Mz), 1)}${axil > TRACCION_MINIMA ? `, N = ${dec(axil, 1)} kN` : ""})`, limit: `${dec(m.MRd, 1)} kN·m`, utilization: m.u, status: toStatus(m.u), article: "CE Anejo 19 §6.1" },
          c.grupo,
          `${nombre}, ${c.texto}: ${descripcion}`,
          z.zona,
          x,
          { que: "esviada", zona, axil, My, Mz, MRd: m.MRd, M: m.M },
        );
      }
      for (const x of inter.cortantes) {
        const [N, Vy, Vz, , My] = x.esfuerzos as [number, number, number, number, number, number];
        const axil = d.axilSinValor ? 0 : N;
        const VRdY = axil > 0 ? cortanteLateral(g, a, zona, axil).resiste : deLado.resiste;
        const biela = makeCheck("cortante-lateral-biela", "Biela comprimida del cortante lateral: VEd,y ≤ VRd,máx", Math.abs(Vy), deLado.VRdmax, `${dec(Math.abs(Vy), 1)} kN`, `${dec(deLado.VRdmax, 1)} kN`, "CE Anejo 19 §6.2.3(3)");
        anotar(`${z.zona}/${biela.id}`, biela, "seccion", `${nombre}: ${biela.description}`, z.zona, x, { que: "lateral", zona, axil: 0, Vy, Vz, abajo: My >= 0, VRdY: deLado.resiste, VRdZ: 0 });
        const u = combinaCortantes([VRdY > 0 ? Math.abs(Vy) / VRdY : Infinity, Vz === 0 ? 0 : Math.abs(Vz) / VRdZ(My, axil)]);
        const descripcion = "Cortante en las dos direcciones: √((VEdy/VRdy)² + (VEdz/VRdz)²) ≤ 1";
        anotar(
          `${z.zona}/cortante-esviado`,
          { id: "cortante-esviado", description: descripcion, value: `${Number.isFinite(u) ? dec(u, 3) : "—"} (Vy = ${dec(Math.abs(Vy), 1)} kN)`, limit: "≤ 1,0", utilization: u, status: toStatus(u), article: "CE Anejo 19 §6.2 (interacción cuadrática)" },
          grupoCercos,
          `${nombre}: ${descripcion}`,
          z.zona,
          x,
          { que: "lateral", zona, axil, Vy, Vz, abajo: My >= 0, VRdY, VRdZ: VRdZ(My, axil) },
        );
      }
    }

    // ─── Torsión (CO-h) ────────────────────────────────────────────────────────────────────────
    if (z.torsion.valor > MOMENTO_MINIMO) {
      const { seccion, t } = seccionTorsion(z);
      const cPrima = seccion.cPrima;
      if (!t) pendiente("la sección es demasiado pequeña para su recubrimiento: la torsión no se comprueba", z.zona);
      // Si no es ruido: desde el 5 % del torsor de fisuración (la que marca el compilador, siempre)
      else if (!v.torsionEquilibrio && z.torsion.valor < TORSION_INFORMATIVA * t.TRdC) continue;
      else if (!v.torsionEquilibrio && !v.torsionAplicada && !torsionAlta) {
        const sec = z.torsion.esfuerzos[4]! >= 0 ? r.vano : r.apoyo;
        anotar(`${z.zona}/torsion-compatibilidad`, filaTorsionCompatibilidad(t, z.torsion.valor, Math.abs(z.torsion.esfuerzos[2]!), sec.VRdc), grupoCercos, `${nombre}: Torsion de compatibilidad (no se comprueba)`, z.zona, z.torsion, { que: "compatibilidad", t, cPrima, TEd: z.torsion.valor, VEd: Math.abs(z.torsion.esfuerzos[2]!), VRdC: sec.VRdc });
      } else if (ramasDe(cercos) < 2) {
        const descripcion = "Cercos a torsion: hacen falta cerrados, con dos barras por cara";
        anotar(`${z.zona}/torsion-cercos`, { id: "torsion-cercos", description: descripcion, value: "ganchos de una rama", limit: "cerrados", utilization: Infinity, status: "fail", article: "CE Anejo 19 §9.2.3(1)" }, "seccion", `${nombre}: ${descripcion}`, z.zona, z.torsion);
      } else {
        // Las barras, a lo largo del perímetro: en cada cara y entre las dos (con las de piel)
        const libre = (b: BarrasSeccion) => (g.b - 2 * (a.recubrimiento + cercos.diametro) - b.diametro) / Math.max(1, barrasDe(b) - 1);
        const lateral = (g.h - 2 * cPrima) / ((a.piel?.n ?? 0) + 1);
        const separaciones: [number, GrupoArmado][] = [
          [lateral, "piel"],
          [libre(inferior), "inferior"],
          [libre(superior), grupoSuperior],
        ];
        const [separacionBarras, grupoBarras] = separaciones.reduce((m, x) => (x[0] > m[0] ? x : m));
        // En cada punto que puede mandar, con el cortante, la flexión y la tracción que le acompañan (F28)
        for (const x of [...inter.inferior, ...inter.superior]) {
          const [N, , Vz, T, My] = x.esfuerzos as [number, number, number, number, number, number];
          if (!(Math.abs(T) > MOMENTO_MINIMO)) continue;
          const traccionAbajo = My >= 0;
          const sec: RCBeamSectionResult = traccionAbajo ? r.vano : r.apoyo;
          const tira = !d.axilSinValor && N > TRACCION_MINIMA ? conTraccion(caras[traccionAbajo ? 0 : 1]!, N) : null;
          const MRd = tira ? (tira.mode === "ok" ? tira.MRd : 0) : sec.MRd;
          // Con flexión lateral, el momento y los cortantes verticales que gastan lo mismo que los dos juntos: el de
          // los cercos, frente a los cercos de cada dirección, y el de la biela, frente a cada VRd,máx. Con los
          // mayores laterales de la zona (los puntos de la torsión no los guardan; del lado seguro)
          const uM = superficie ? usoLateral(superficie, d.axilSinValor ? 0 : N, My, inter.mz?.valor ?? 0).u : 0;
          const Vy = inter.vy?.valor ?? 0;
          const VEd = deLado ? Math.hypot(Vz, (Vy * sec.VRds) / deLado.VRds) : Math.abs(Vz);
          const estado: EstadoTorsion = {
            TEd: Math.abs(T),
            VEd,
            ...(deLado ? { VEdBiela: Math.hypot(Vz, (Vy * sec.VRdmax) / deLado.VRdmax) } : {}),
            MEd: superficie && MRd > 0 ? Math.max(Math.abs(My), uM * MRd) : Math.abs(My),
            MRd,
            VRdMax: sec.VRdmax,
            VRdC: sec.VRdc,
            d: sec.d,
            AsTraccion: sec.As,
            AsCompresion: sec.AsComp,
            cercoDiametro: cercos.diametro,
            cercoSeparacion: cercos.separacion,
            ramas: ramasDe(cercos),
            separacionBarras,
          };
          for (const fila of filasTorsion(t, seccion, estado)) {
            const grupo: GrupoArmado =
              fila.id === "torsion-biela"
                ? "seccion"
                : fila.id === "torsion-barras"
                  ? grupoBarras
                  : fila.id === "torsion-longitudinal"
                    ? (fila.value ?? "").includes("comprimido") === traccionAbajo
                      ? grupoSuperior
                      : "inferior"
                    : grupoCercos;
            anotar(`${z.zona}/${fila.id}`, fila, grupo, `${nombre}: ${fila.description}`, z.zona, fila.id === "torsion-separacion" || fila.id === "torsion-barras" ? null : x, {
              que: "torsion",
              t,
              cPrima,
              e: estado,
              N: tira ? N : 0,
              Vz: Math.abs(Vz),
              lateral: deLado ? { Vy, VRds: deLado.VRds, VRdmax: deLado.VRdmax, VRdsZ: sec.VRds } : null,
              My: Math.abs(My),
              abajo: traccionAbajo,
              barras: grupoBarras,
              zona: { inferior, superior, cercos },
            });
          }
        }
      }
    }
  }

  // ─── D1: las reglas de armado de la NCSE-02 en una viga principal ─────────────────────────────
  if (v.sismo) {
    if (v.sismo.mu >= MU_ALTA) pendiente(motivoVigaDuctil(v.sismo));
    const de = (z: ZonaViga) => armaduraZona(a, z);
    const largo = (z: ZonaViga) => {
      const x = v.zonas.find((y) => y.zona === z);
      return x ? x.hasta - x.desde : 0;
    };
    for (const x of filasSismoViga(v.sismo, g, a.inferior, { inicio: de("inicio"), centro: de("centro"), fin: de("fin") }, { inicio: largo("inicio"), centro: largo("centro"), fin: largo("fin") })) {
      const sufijo = x.zona === "inicio" ? "Inicio" : x.zona === "fin" ? "Fin" : "";
      const grupo = (x.que === "inferior" ? "inferior" : `${x.que}${sufijo}`) as GrupoArmado;
      anotar(`${x.zona}/${x.fila.id}`, x.fila, grupo, x.que === "inferior" ? x.fila.description : `${NOMBRE_ZONA[x.zona]}: ${x.fila.description}`, x.zona);
    }
  }

  // ─── Flecha (CO-k) ───────────────────────────────────────────────────────────────────────────
  if (v.sinFlecha) pendiente(v.sinFlecha);
  if (v.sobreCimentacion) {
    const fila: CheckRow = {
      id: "flecha-no-aplica",
      description: `Flecha (no se comprueba): la viga va sobre la losa de cimentación ${v.sobreCimentacion}`,
      value: "apoya en el terreno",
      limit: "—",
      utilization: 0,
      status: "neutral",
      neutral: true,
      article: "CTE DB-SE 4.3.3.1",
    };
    anotar(fila.id, fila, "inferior", fila.description);
  }
  const fl = flechaVano(g, a, v);
  if (fl && v.flecha) {
    const luz = v.flecha.luz;
    const grupo: GrupoArmado = v.flecha.voladizo === "fin" ? "superiorInicio" : v.flecha.voladizo === "inicio" ? "superiorFin" : "inferior";
    const k = (x: number) => (Number.isFinite(x) ? dec(x, 2) : "∞");
    const fila = (id: string, description: string, valor: number, denominador: number, detalle: string, article: string): CheckRow => {
      const adm = luz / denominador;
      const u = valor / adm;
      return { id, description, value: `δ = ${Number.isFinite(valor) ? dec(1000 * valor, 1) : "∞"} mm (${detalle})`, limit: `${v.flecha!.voladizo ? "2L" : "L"}/${denominador} = ${dec(1000 * adm, 1)} mm`, utilization: u, status: toStatus(u), article };
    };
    const total = fila("flecha-total", "Flecha total a plazo infinito (ELS cuasipermanente, seccion fisurada)", fl.total.valor, FLECHA_TOTAL, `k = ${k(fl.kDiferida)}, ζ = ${dec(fl.zeta, 2)}`, "CE Anejo 19 §7.4.3 · CTE DB-SE 4.3.3.1(3)");
    anotar(total.id, total, grupo, total.description, undefined, { valor: fl.total.valor, s: fl.total.s, comb: fl.total.comb, esfuerzos: [] });
    const activa = fila(
      "flecha-activa",
      v.flecha.pesoPropio ? "Flecha activa (ELS caracteristica, tras la instantanea del peso propio)" : "Flecha activa (ELS caracteristica, sin descontar nada)",
      fl.activa.valor,
      a.flechaActiva,
      `k = ${k(fl.kDiferida)} y ${k(fl.kInstantanea)}`,
      "CE Anejo 19 §7.4.3 · CTE DB-SE 4.3.3.1(1)",
    );
    anotar(activa.id, activa, grupo, activa.description, undefined, { valor: fl.activa.valor, s: fl.activa.s, comb: fl.activa.comb, esfuerzos: [] });
  }
  // CO2-n: con refuerzo en el centro, las corridas de abajo son las que llegan a los apoyos
  if (a.refuerzoInferior) {
    const [llega, centro] = [a.inferior.n * getBarArea(a.inferior.diametro), a.inferior.n * getBarArea(a.inferior.diametro) + a.refuerzoInferior.n * getBarArea(a.refuerzoInferior.diametro)];
    const u = (PARTE_EN_APOYOS * centro) / llega;
    const descripcion = "Armadura inferior que llega a los apoyos: al menos la cuarta parte de la del centro";
    anotar("inf-apoyos", { id: "inf-apoyos", description: descripcion, value: `${dec(llega, 0)} mm²`, limit: `>= ${dec(PARTE_EN_APOYOS * centro, 0)} mm²`, utilization: u, status: u > 1 + 1e-9 ? "fail" : "ok", article: "CE Anejo 19 §9.2.1.4(1)" }, "inferior", descripcion);
  }
  return acabar();
}

/** Comprueba una viga: `armado` da el de cada vano (null si no lo tiene: ese vano no cumple). */
export function comprobarViga(d: DemandasViga, armado: (v: DemandasVano) => ArmadoViga | null): ComprobacionViga {
  const vanos = d.vanos.map((v) => {
    const a = armado(v);
    if (a) return comprobarVano(d, v, a);
    return { indice: v.indice, desde: v.desde, hasta: v.hasta, apoyos: v.apoyos, filas: [], aprovechamiento: 0, pendientes: [{ motivo: "el vano no tiene armado" }], cumple: false, llamadas: 0 };
  });
  return { viga: d.viga, cumple: vanos.every((v) => v.cumple), vanos };
}
