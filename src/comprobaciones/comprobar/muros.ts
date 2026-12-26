/**
 * Fase MU3 (`docs/fem3d/muros.md` §4.3 y §10): comprobar un muro de hormigón con un armado dado.
 *
 * Por franja (de 1 m, MU-d), con la armadura de su dirección:
 *  - **flexocompresión** (MU-e): la sección de 1 m × t con las barras de las dos caras (`capacidadFranja`:
 *    la de `beamMNCapacity` de Concreta, con los mismos primitivos del módulo de pilares, `computeAxis`, y
 *    sus mismos cortes, pero con cada capa a su profundidad: con la horizontal por fuera, la vertical de
 *    cada cara va tras la horizontal de esa cara, y `beamMNCapacity` pone un solo «cerco» para las dos;
 *    con las dos horizontales iguales da lo mismo bit a bit), con el momento de Wood–Armer de la cara que tracciona y
 *    la n de la misma combinación (en una horizontal, flexotracción con el tirante de membrana). Los
 *    pares que se comprueban son los de la frontera de cada estación (`demandas/muros.ts`): el mismo
 *    aprovechamiento que comprobarlos todos;
 *  - **pandeo** (MU-f), en las verticales: cada franja entre dos forjados, como un pilar de 1 m de
 *    canto t, con la curvatura nominal del módulo de pilares de Concreta (CE A19 §5.8.8): excentricidad
 *    mínima, imperfección Lk/400 y e2 si λ > λlím, con Lk = β·(la altura entre las cotas) y β = 1 sobre
 *    los esfuerzos amplificados por el segundo orden global (MU-f, como CO1);
 *  - **cortante fuera del plano:** VRd,c sin cercos (`calcRcShear`), con ρl de la cara que tracciona
 *    en la estación (la de mayor momento) y σcp sólo si tracciona (MU3-d: la compresión no se cuenta);
 *  - **fisuración** con la ELS cuasipermanente (`fisuracionRC`), con la exposición de la obra; una n de
 *    tracción se suma como n·t/2 al momento (MU3-e, cambiado por A3-17: antes n·(d − t/2), del lado
 *    inseguro); la compresión no se cuenta.
 * Por muro:
 *  - **mínimos y separaciones** (CE A19 §9.6.2 y §9.6.3, los de `retainingWall.ts` de Concreta): la
 *    vertical, 0,002·Ac entre las dos caras con al menos el 40 % de eso en cada una (MU3-c) y como mucho
 *    0,04·Ac; la horizontal, en cada cara, la mitad de 0,0032·Ac (B500; 0,004 con B400; con más de 50 cm
 *    de espesor, Ac con 50 cm, R5/F27) y el 25 % de la vertical de esa cara; la separación de la vertical, ≤ mín(3t, 400 mm), y de la horizontal, ≤ 400;
 *  - **atado transversal** (§9.6.4): si la vertical pasa del 2 % de Ac, queda pendiente; y (R5, F29) si
 *    alguna barra pasa de Ø16 o tiene un recubrimiento de no más de 2Ø, las horquillas del armado (al
 *    menos 4 por m²) o, sin ellas, pendiente;
 *  - **cortante en el plano** de cada machón (MU3-g), como un pilar de canto el largo del machón:
 *    bw = t, d = 0,8·L, la horizontal de las dos caras como cercos, ρl de la vertical de las dos caras y
 *    σcp de su N; VRd = máx(VRd,c, mín(VRd,s, VRd,max)), la regla de los pilares (§6.2.1(4));
 *  - **flexión en el plano** de cada machón (A3-14), en su base y su cabeza: la sección L × t con las
 *    barras verticales de las dos caras repartidas a lo largo (cada una con el área de su tributaria, la
 *    base y los refuerzos que la cubren), con su N y su Mz (`momentoSeccion`). La franja de 1 m lleva el
 *    n medio del muro y no ve lo que el momento en su plano concentra en los bordes de un machón;
 *  - **los machones cortos como pilar** (L < 4t, CE A19 §9.5: por debajo no es un muro): además, la
 *    flexión esviada de §5.8.9(4) con el momento de fuera de su plano aumentado como en el pandeo de las
 *    franjas (excentricidad mínima, Lk/400 y e2), con su propio N y su tramo de pandeo;
 *  - **los dinteles** (A3-15) como vigas de b = t y h su canto, con el módulo de vigas de Concreta en su
 *    inicio, su centro y su fin (flexión de cada cara, cuantías, fisuración y cortante), con su armado
 *    propio o, sin él, el de la parrilla (`armadoDintelParrilla`);
 *  - **los dinteles de gran canto** (luz < 3·canto, CE A19 §5.3.1(3)) por bielas y tirantes (§6.5,
 *    `bielasTirantesDintel`): una celosía de cordones paralelos con el brazo de las vigas de gran canto
 *    continuas (empotradas en sus machones), z = 0,2·(l + 1,5h), o 0,5·l si l < h, sin pasar de 0,9·d; los
 *    tirantes de cada cara en sus tres secciones, con M/z más el decalaje 0,5·V (§6.2.3(7) con cot θ = 1);
 *    las bielas a 45° con la tensión de la biela fisurada, 0,6·ν'·fcd (§6.5.2, del lado seguro frente a los
 *    nudos CCT, 0,85·ν'·fcd); los cercos, V ≤ Asw/s·z·fywd; y la malla mínima de §9.7(1) en cada cara y
 *    dirección (el 0,1 % de la sección y ≥ 150 mm²/m). Los tirantes, sólo con las barras del dintel.
 *
 * Qué se le da a la sección: la horizontal va por fuera (MU3-a, `armadoMuros.ts`), así que el canto
 * útil de la vertical es t − r − Øh − Øv/2 (el Øh de la cara que tracciona, como el cerco del módulo)
 * y el de la horizontal, t − r − Øh/2. Una cara con la base y refuerzos que cubren la estación, como
 * una sola armadura del mayor diámetro con su área (como en las losas).
 *
 * Las estaciones se agrupan por la sección (la dirección, la cara que tracciona y los refuerzos de las
 * dos caras): cada grupo, una fila por comprobación con la peor estación. Lo que no se comprueba no
 * sale nunca como «cumple»: va a `pendientes`.
 *
 * Unidades del armado: mm y MPa.
 */
import { computeAxis, type BarGroup, type PRDiagram } from "../concreta/lib/calculations/rcColumns.ts";
import { seccionNM } from "../seccionNM.ts";
import { getBarArea } from "../concreta/data/rebar.ts";
import { calcRCBeam, calcRcShear, fisuracionRC, type SectionInputs } from "../concreta/lib/calculations/rcBeams.ts";
import type { RCBeamInputs } from "../concreta/data/defaults.ts";
import { computeAnchorage, fctmAdherencia } from "../concreta/lib/calculations/rcSlabs.ts";
import { FILAS_CORTANTE, FILAS_FLEXION } from "./vigas.ts";
import { toStatus, type CheckRow, type CheckStatus } from "../concreta/lib/calculations/types.ts";
import { getConcrete, getFyd } from "../concreta/data/materials.ts";
import { wkMax } from "../concreta/data/factors.ts";
import { DATOS_ARMADO, type DatosArmado, type Exposicion } from "../armado.ts";
import { areaBarrasMuro, armadoDintelParrilla, type ArmadoDintel, CARAS_MURO, cubre, DIRECCIONES_MURO, textoArmadoDintel, textoBarrasMuro, textoHorquillas, type ArmadoMuro, type CaraMuro, type DireccionMuro } from "../armadoMuros.ts";
import { filasSismoMuro, motivoCercosBorde, motivoHuecosBorde } from "../sismoArmado.ts";
import { cantoCapas, estadoCapas, mayorDiametro, separacionCapa, type Capa, type CantoCapas, type SeparacionCapa } from "../capas.ts";
import { apuntar } from "../origenFila.ts";
import { comoPantalla, type DemandaMachon, type DemandasMuro, type DintelDemandas, type EstacionMuro, type MachonDemandas, type PuntoMN, type SeccionDintel } from "../demandas/muros.ts";

/** El armado de un muro con los datos de la obra. */
export interface ArmadoMuroObra extends ArmadoMuro {
  recubrimiento: number;
  /** D3: el de las caras contra el terreno, mm. */
  recubrimientoTierras?: number;
  fyk: number;
  exposicion: Exposicion;
  phiEf: number;
}

export function armadoMuroObra(a: ArmadoMuro, d?: DatosArmado): ArmadoMuroObra {
  return { ...a, recubrimiento: d?.recubrimiento ?? DATOS_ARMADO.recubrimiento, ...(d?.recubrimientoTierras !== undefined ? { recubrimientoTierras: d.recubrimientoTierras } : {}), fyk: d?.fyk ?? DATOS_ARMADO.fyk, exposicion: d?.exposicion ?? DATOS_ARMADO.exposicion, phiEf: d?.phiEf ?? DATOS_ARMADO.phiEf };
}

/** D3: el recubrimiento de una cara, mm: el de las tierras en las que reciben un empuje, si se da. */
export const recubrimientoCara = (a: Pick<ArmadoMuroObra, "recubrimiento" | "recubrimientoTierras">, c: CaraMuro, tierras?: readonly CaraMuro[]): number => (tierras?.includes(c) ? (a.recubrimientoTierras ?? a.recubrimiento) : a.recubrimiento);

/** Cuantía geométrica mínima de la vertical (las dos caras) y su reparto mínimo por cara (MU3-c). */
export const CUANTIA_VERTICAL = 0.002;
export const PARTE_MINIMA_CARA = 0.4;
export const CUANTIA_VERTICAL_MAXIMA = 0.04;
/** §9.6.4: por encima de esto la vertical comprimida pide atado transversal. */
export const CUANTIA_ATADO = 0.02;
export const cuantiaHorizontal = (fyk: number): number => (fyk <= 400 ? 0.004 : 0.0032);
/** R5 (F27): CE A19 §9.6.3(1): en un muro más grueso, la horizontal mínima va con 50 cm (25 por cara). */
export const ESPESOR_EFICAZ_HORIZONTAL = 500;
/** R5 (F29): §9.6.4(2): las horquillas por m² que atan las parrillas, y la exención de su nota. */
export const HORQUILLAS_M2 = 4;
export const DIAMETRO_SIN_HORQUILLAS = 16;

/**
 * R5 (F29): por qué las parrillas de un muro piden horquillas (§9.6.4(2)), o null si valen sin ellas:
 * la nota las exime con barras de Ø ≤ 16 y un recubrimiento de más de 2Ø. La horizontal va por fuera
 * (MU3-a): su recubrimiento es el de la obra, y el de la vertical, ése más el Ø de la horizontal de su
 * cara. Cuentan la base y los refuerzos.
 */
export function motivoHorquillas(a: Pick<ArmadoMuroObra, "vertical" | "horizontal" | "refuerzos" | "recubrimiento" | "recubrimientoTierras">, tierras?: readonly CaraMuro[]): string | null {
  for (const c of CARAS_MURO) {
    const barras: { dir: DireccionMuro; d: number; rec: number }[] = [];
    for (const dir of DIRECCIONES_MURO) {
      const r = recubrimientoCara(a, c, tierras);
      const rec = dir === "horizontal" ? r : r + a.horizontal[c].diametro;
      barras.push({ dir, d: a[dir][c].diametro, rec });
      for (const r of a.refuerzos ?? []) if (r.direccion === dir && r.cara === c) barras.push({ dir, d: r.barras.diametro, rec });
    }
    for (const b of barras) {
      if (b.d > DIAMETRO_SIN_HORQUILLAS) return `Ø${b.d} en la ${b.dir} de la cara ${c} (más de Ø${DIAMETRO_SIN_HORQUILLAS})`;
      if (!(b.rec > 2 * b.d)) return `la ${b.dir} Ø${b.d} de la cara ${c} con ${b.rec} mm de recubrimiento (no más de 2Ø = ${2 * b.d} mm)`;
    }
  }
  return null;
}
/** El canto útil de la sección de cortante en el plano de un machón, en largos del machón. */
export const CANTO_MACHON = 0.8;
const ES = 200000;

/** La capacidad de la sección de 1 m (como `BeamMNResult`: MRd en kN·m, axiles en kN, el modo). */
export interface CapacidadFranja {
  MRd: number;
  NtRd: number;
  NRdMax: number;
  mode: "ok" | "nd-max" | "nt-max";
}

/**
 * MRd de una sección rectangular b × h con dos capas a las profundidades dadas desde la cara comprimida
 * (mm), con N (kN, > 0 compresión). Es `beamMNCapacity` de `rcBeamMN.ts` (los mismos primitivos y los
 * mismos cortes de compresión y tracción pura), con la capa comprimida a su propia profundidad.
 */
export function capacidadFranja(s: { b: number; h: number; fck: number; fyk: number; yComp: number; AsComp: number; yTens: number; AsTens: number }, NEd_kN: number): CapacidadFranja {
  const mat = getConcrete(s.fck);
  const fcd = mat.fcd;
  const fyd = getFyd(s.fyk);
  const pr: PRDiagram = { epsC2: mat.eps_c2, epsCu: mat.eps_cu, nExp: mat.n };
  const AsTot = s.AsTens + s.AsComp;
  const bars: BarGroup[] = [
    { y: s.yComp, area: s.AsComp },
    { y: s.yTens, area: s.AsTens },
  ];
  const NRdMax = (fcd * (s.b * s.h - AsTot) + Math.min(fyd, 400) * AsTot) / 1000;
  const NtRd = (AsTot * fyd) / 1000;
  if (NEd_kN >= NRdMax) return { MRd: 0, NtRd, NRdMax, mode: "nd-max" };
  if (NEd_kN <= -NtRd) return { MRd: 0, NtRd, NRdMax, mode: "nt-max" };
  const { MRd_Nmm } = computeAxis(NEd_kN * 1000, s.h, s.b, bars, fcd, fyd, pr, NRdMax * 1000);
  return { MRd: MRd_Nmm / 1e6, NtRd, NRdMax, mode: "ok" };
}

/**
 * Un MRd (kN·m) que el de `capacidadFranja` con ese N no baja de él, sin resolver la sección, y su NtRd (kN);
 * 0 si no se sabe (`SeccionNM.momentoMinimo`). Para no resolver los pares (M, N) que no pueden ser el peor.
 */
export function minimoFranja(s: Parameters<typeof capacidadFranja>[0], NEd_kN: number): { MRd: number; NtRd: number } {
  const mat = getConcrete(s.fck);
  const fyd = getFyd(s.fyk);
  const AsTot = s.AsTens + s.AsComp;
  const NRdMax = (mat.fcd * (s.b * s.h - AsTot) + Math.min(fyd, 400) * AsTot) / 1000;
  const NtRd = (AsTot * fyd) / 1000;
  if (NEd_kN >= NRdMax || NEd_kN <= -NtRd) return { MRd: 0, NtRd };
  const sec = seccionNM(s.h, s.b, [{ y: s.yComp, area: s.AsComp }, { y: s.yTens, area: s.AsTens }], mat.fcd, fyd, { epsC2: mat.eps_c2, epsCu: mat.eps_cu, nExp: mat.n }, NRdMax * 1000);
  return { MRd: sec.momentoMinimo(NEd_kN * 1000) / 1e6, NtRd };
}

/**
 * A3-14: MRd (kN·m) de una sección b × h con N (kN, > 0 compresión) y barras sueltas a su profundidad
 * desde una cara (mm, mm²), por los mismos primitivos que `capacidadFranja` (`computeAxis`). Con las
 * barras asimétricas, el menor de los dos sentidos del momento. 0 si el axil agota la sección.
 */
export function momentoSeccion(N: number, h: number, b: number, barras: readonly BarGroup[], fcd: number, fyd: number, pr: PRDiagram): number {
  const As = barras.reduce((x, y) => x + y.area, 0);
  const NRdMax = (fcd * (b * h - As) + Math.min(fyd, 400) * As) / 1000;
  const NtRd = (As * fyd) / 1000;
  if (N >= NRdMax || N <= -NtRd) return 0;
  const uno = computeAxis(N * 1000, h, b, [...barras], fcd, fyd, pr, NRdMax * 1000).MRd_Nmm;
  const otro = computeAxis(N * 1000, h, b, barras.map((x) => ({ y: h - x.y, area: x.area })), fcd, fyd, pr, NRdMax * 1000).MRd_Nmm;
  return Math.min(uno, otro) / 1e6;
}

/** Lo que hay que aumentar si una fila falla: una armadura base, un refuerzo, o nada (la sección). */
export type GrupoMuro = `base:${DireccionMuro}:${CaraMuro}` | `refuerzo:${number}` | `dintel:${string}` | "seccion";

/** A3-15: un dintel con la luz menor que esto por su canto es de gran canto (CE A19 §5.3.1(3)). */
export const GRAN_CANTO = 3;
/** CE A19 §9.7(1): la malla mínima del alma de una viga de gran canto, en cada cara y dirección. */
export const MALLA_GRAN_CANTO = 0.001;
export const MALLA_GRAN_CANTO_MINIMA = 150;
const DIRECCIONES_DINTEL = ["horizontal", "vertical"] as const;

/** Una comprobación del dintel de gran canto. */
export interface FilaBielasTirantes {
  /** `<sección>/tirante-inf`, `<sección>/tirante-sup`, `biela`, `cercos` o `<inicio|fin>/anclaje-<inf|sup>`. */
  id: string;
  descripcion: string;
  articulo: string;
  util: number;
  /** El estado, si no es el del cociente (el anclaje que sólo cabe con patilla: aviso). */
  estado?: CheckStatus;
  valor: string;
  limite: string;
  comb?: string;
  grupo: "inferior" | "superior" | "cercos" | "seccion";
}

/**
 * El brazo de palanca de un dintel de gran canto (mm): el de las vigas de gran canto continuas, porque el
 * dintel está empotrado en sus machones (CEB-FIP 1978, Leonhardt): z = 0,2·(l + 1,5h) para 1 ≤ l/h, y
 * 0,5·l para l/h < 1. Sin pasar de 0,9·d (en l = 3h da 0,9h: enlaza con la viga normal).
 */
export function brazoGranCanto(l: number, h: number, d: number): number {
  return Math.min(l < h ? 0.5 * l : 0.2 * (l + 1.5 * h), 0.9 * d);
}

/**
 * Bielas y tirantes de un dintel de gran canto (CE A19 §6.5): una celosía de cordones paralelos separados
 * z (`brazoGranCanto`) con bielas a 45°.
 *  - **Tirantes** (§6.5.3): en cada sección (inicio, centro y fin) y cada cara, T = M/z + 0,5·V (el
 *    decalaje de §6.2.3(7) con cot θ = 1) frente a las barras de esa cara del dintel, As·fyd.
 *  - **Bielas** (§6.5.2): V ≤ b·z·σRd,max·sen θ·cos θ con θ = 45° y σRd,max = 0,6·ν'·fcd (la biela
 *    fisurada; los nudos CCT, 0,85·ν'·fcd, quedan del lado seguro).
 *  - **Cercos** (los tirantes verticales): V ≤ Asw/s·z·fywd·cot θ.
 *  - **Anclaje** de los tirantes en los machones de cada extremo, con `anclaje` (lo disponible en cada
 *    uno, mm): `anclajeTirantes`.
 * Unidades: mm y MPa en `seccion`; las demandas del dintel en kN·m y kN.
 */
export function bielasTirantesDintel(x: { luz: number; canto: number; secciones: readonly { donde: string; positivo: number; combPositivo: string; negativo: number; combNegativo: string; cortante: number; combCortante: string }[] }, ad: { inferior: { n: number; diametro: number }; superior: { n: number; diametro: number }; cercos: { diametro: number; separacion: number; ramas?: number } }, seccion: { t: number; r: number; fck: number; fyd: number }, anclaje?: { disponible: { inicio?: number; fin?: number } }): { z: number; filas: FilaBielasTirantes[] } {
  const { t, r, fck, fyd } = seccion;
  const [l, h] = [x.luz * 1000, x.canto * 1000];
  const dInf = h - r - ad.cercos.diametro - ad.inferior.diametro / 2;
  const dSup = h - r - ad.cercos.diametro - ad.superior.diametro / 2;
  const z = brazoGranCanto(l, h, Math.min(dInf, dSup));
  const fcd = getConcrete(fck).fcd;
  const nu = 1 - fck / 250;
  const filas: FilaBielasTirantes[] = [];
  const TRd = { inf: (ad.inferior.n * getBarArea(ad.inferior.diametro) * fyd) / 1000, sup: (ad.superior.n * getBarArea(ad.superior.diametro) * fyd) / 1000 };
  let vMax = { v: 0, comb: "" };
  for (const s of x.secciones) {
    if (s.cortante > vMax.v) vMax = { v: s.cortante, comb: s.combCortante };
    for (const [cara, M, comb] of [["inf", s.positivo, s.combPositivo], ["sup", s.negativo, s.combNegativo]] as const) {
      const T = (M * 1000) / z + 0.5 * s.cortante;
      if (!(T > 1e-6)) continue;
      const u = TRd[cara] > 0 ? T / TRd[cara] : Infinity;
      filas.push({ id: `${s.donde}/tirante-${cara}`, descripcion: `Tirante de la cara ${cara === "inf" ? "inferior" : "superior"} (${s.donde}), T = M/z + 0,5·V`, articulo: "CE A19 §6.5.3", util: u, valor: `T = ${f1(T)} kN (M = ${f1(M)} kN·m, V = ${f1(s.cortante)} kN)`, limite: `As·fyd = ${f1(TRd[cara])} kN`, ...(comb || s.combCortante ? { comb: M > 1e-6 ? comb : s.combCortante } : {}), grupo: cara === "inf" ? "inferior" : "superior" });
    }
  }
  if (vMax.v > 1e-6) {
    const VRd = (t * z * 0.6 * nu * fcd) / 2 / 1000;
    filas.push({ id: "biela", descripcion: "Bielas a 45°, con la tensión de la biela fisurada 0,6·ν'·fcd", articulo: "CE A19 §6.5.2", util: vMax.v / VRd, valor: `V = ${f1(vMax.v)} kN`, limite: `b·z·0,6·ν'·fcd/2 = ${f1(VRd)} kN`, comb: vMax.comb, grupo: "seccion" });
    const ramas = ad.cercos.ramas ?? 2;
    const VRds = ((ramas * getBarArea(ad.cercos.diametro)) / ad.cercos.separacion) * z * fyd / 1000;
    filas.push({ id: "cercos", descripcion: "Cercos (tirantes verticales), V ≤ Asw/s·z·fywd", articulo: "CE A19 §6.5.3", util: VRds > 0 ? vMax.v / VRds : Infinity, valor: `V = ${f1(vMax.v)} kN`, limite: `Asw/s·z·fywd = ${f1(VRds)} kN`, comb: vMax.comb, grupo: "cercos" });
  }
  if (anclaje) filas.push(...anclajeTirantes(x, ad, { ...seccion, h }, z, anclaje));
  return { z, filas };
}

/**
 * El anclaje de los tirantes de un dintel de gran canto en los machones de sus extremos (CE A19 §9.7(3)
 * y §6.5.4(7)): la barra se ancla desde la cara del hueco (el borde del nudo de apoyo) con la tensión de
 * su tirante en esa sección, σsd = T/As ≤ fyd, y la longitud de `computeAnchorage` (la del módulo de
 * forjados: la posición de adherencia de la barra por su cara y el canto del dintel, y el mínimo con
 * fyd). Lo disponible es el largo del machón menos el recubrimiento del otro lado (un machón más corto
 * que su muro a esa altura, porque lo corta un hueco más bajo, queda del lado seguro). Si la recta no
 * cabe y con patilla (α1 = 0,7) sí, la fila es un aviso que dice cómo detallarla; si tampoco, falla. Sin
 * machón junto a un extremo (el hueco llega al final del tramo), no hay fila: va a `pendientes`.
 */
function anclajeTirantes(x: Parameters<typeof bielasTirantesDintel>[0], ad: Parameters<typeof bielasTirantesDintel>[1], seccion: { r: number; fck: number; fyd: number; h: number }, z: number, anclaje: { disponible: { inicio?: number; fin?: number } }): FilaBielasTirantes[] {
  const { r, fck, fyd, h } = seccion;
  const fctm = fctmAdherencia(fck);
  const filas: FilaBielasTirantes[] = [];
  for (const s of x.secciones) {
    if (s.donde !== "inicio" && s.donde !== "fin") continue;
    const largo = anclaje.disponible[s.donde];
    if (largo === undefined) continue;
    const disponible = Math.max(largo - r, 1);
    for (const [cara, M, comb, b] of [["inf", s.positivo, s.combPositivo, ad.inferior], ["sup", s.negativo, s.combNegativo, ad.superior]] as const) {
      const T = (M * 1000) / z + 0.5 * s.cortante;
      if (!(T > 1e-6)) continue;
      const As = b.n * getBarArea(b.diametro);
      if (!(As > 0)) continue;
      const sigma = Math.min((T * 1000) / As, fyd);
      const a = computeAnchorage(b.diametro, fctm, fyd, cara, h, sigma);
      const recta = Math.max(a.lb_rqd, a.lb_min);
      const patilla = Math.max(0.7 * a.lb_rqd, a.lb_min);
      const conPatilla = recta > disponible && patilla <= disponible;
      const util = (conPatilla ? patilla : recta) / disponible;
      const nombre = cara === "inf" ? "inferior" : "superior";
      filas.push({
        id: `${s.donde}/anclaje-${cara}`,
        descripcion: `Anclaje del tirante ${nombre} en el machón del ${s.donde}${conPatilla ? ": la recta no cabe; con patilla o en U (α1 = 0,7)" : ""}`,
        articulo: "CE A19 §9.7(3) y §8.4",
        util,
        ...(conPatilla ? { estado: "warn" as const } : {}),
        valor: `lbd = ${(conPatilla ? patilla : recta).toFixed(0)} mm (σsd = ${sigma.toFixed(0)} MPa, posición ${a.position}${conPatilla ? `; recta ${recta.toFixed(0)} mm` : ""})`,
        limite: `disp. = ${disponible.toFixed(0)} mm`,
        ...(comb || s.combCortante ? { comb: M > 1e-6 ? comb : s.combCortante } : {}),
        grupo: nombre,
      });
    }
  }
  return filas;
}

export interface FilaMuro {
  /** `<dirección>-<cara>/<comprobación>`, `<dirección>/<comprobación>`, `machon/<id>/<cortante|flexion|pilar>` o `dintel/<id>/<sección>/<comprobación>`. */
  id: string;
  direccion?: DireccionMuro;
  cara?: CaraMuro;
  descripcion: string;
  articulo: string;
  /** Infinito si la fila falla sin cociente. */
  aprovechamiento: number;
  estado: CheckStatus;
  /** La franja, la estación (l a lo largo de ella) y la combinación de la demanda (las reglas de armado no tienen). */
  franja?: string;
  l?: number;
  comb?: string;
  /** Los refuerzos (sus índices) de la cara de la fila en sus estaciones. */
  refuerzos: number[];
  grupo: GrupoMuro;
  fila: CheckRow;
}

export interface ComprobacionMuro {
  muro: string;
  filas: FilaMuro[];
  aprovechamiento: number;
  pendientes: { motivo: string }[];
  cumple: boolean;
  /** Secciones resueltas por el módulo (`beamMNCapacity`). */
  llamadas: number;
  /** Refuerzos que no cubren ninguna estación de su dirección. */
  sinEstaciones: number[];
}

/** La armadura de una cara de una dirección en una estación: el área (mm²/m), el mayor diámetro y los refuerzos que la cubren. */
export interface CaraFranja {
  As: number;
  diametro: number;
  refuerzos: number[];
}

/**
 * Con `banda`, la extensión transversal de la franja (estaciones [s0, s1] en una vertical, cotas [z0, z1]
 * en una horizontal), un refuerzo que la cubre en la estación cuenta sólo por la parte de su ancho que
 * cae en ella (antes, entero si cubría el centro de la franja: uno de 10 cm contaba como un metro). Sin
 * ella, el de un punto: entero si lo cubre.
 */
function caraEn(a: ArmadoMuro, d: DireccionMuro, c: CaraMuro, e: Pick<EstacionMuro, "s" | "z">, banda?: readonly [number, number]): CaraFranja {
  const base = a[d][c];
  let As = areaBarrasMuro(base);
  let diametro = base.diametro;
  const refuerzos: number[] = [];
  (a.refuerzos ?? []).forEach((r, i) => {
    if (r.direccion !== d || r.cara !== c) return;
    let parte = 1;
    if (banda && banda[1] - banda[0] > 1e-9) {
      // A lo largo de la franja, que cubra la estación; a través, lo que cae en la franja
      const [largo, ancho] = d === "vertical" ? [r.z, r.s] : [r.s, r.z];
      const enLaEstacion = d === "vertical" ? e.z : e.s;
      if (!(enLaEstacion >= largo[0] - 1e-3 && enLaEstacion <= largo[1] + 1e-3)) return;
      const solape = Math.min(ancho[1], banda[1]) - Math.max(ancho[0], banda[0]);
      if (!(solape > 1e-3)) return;
      parte = Math.min(1, solape / (banda[1] - banda[0]));
    } else if (!cubre(r, e.s, e.z)) return;
    As += areaBarrasMuro(r.barras) * parte;
    diametro = Math.max(diametro, r.barras.diametro);
    refuerzos.push(i);
  });
  return { As, diametro, refuerzos };
}

/** La extensión transversal de una franja. */
const banda = (fr: { franja: { t0: number; t1: number } }): [number, number] => [fr.franja.t0, fr.franja.t1];
/** kN·m/m: un momento menor no decide qué cara tracciona en el cortante. */
const M_NULO = 1e-6;

const otra = (c: CaraMuro): CaraMuro => (c === "izquierda" ? "derecha" : "izquierda");
const AREA = (d: number) => (Math.PI * d * d) / 4;
const f1 = (x: number) => x.toFixed(1);
const f2 = (x: number) => x.toFixed(2);

function fila(id: string, descripcion: string, articulo: string, util: number, valor: string, limite: string): CheckRow {
  return { id, description: descripcion, valueStr: valor, limitStr: limite, utilization: util, status: toStatus(util), article: articulo };
}

/** JU5: con qué se ha sacado una fila (`justificar/muros.ts`); las reglas de armado no lo llevan: salen del armado. */
export type OrigenMuro =
  | ({ que: "flexion"; p: PuntoMN; MRd: number; modo: string } & SeccionFranjaMuro)
  | ({ que: "pandeo"; p: PuntoMN; MRd: number; modo: string; planta: string; altura: number; beta: number; Md: number; e2: number; d: number } & SeccionFranjaMuro)
  | { que: "cortante"; franja: string; indice: number; direccion: DireccionMuro; cara: CaraMuro; tension: CaraFranja; d: number; v: number; nTraccion: number; VRdc: number }
  | { que: "fisuracion"; franja: string; indice: number; direccion: DireccionMuro; cara: CaraMuro; tension: CaraFranja; d: number; m: number; n: number; Ms: number; wk: number; limite: number }
  | { que: "as-max"; As: number }
  | { que: "capas"; k: CantoCapas; r: Record<CaraMuro, number> }
  | { que: "libre"; sp: SeparacionCapa; capa: Capa }
  | { que: "machon"; tipo: "flexion" | "pilar"; m: MachonDemandas; dem: DemandaMachon; barras: { cara: CaraMuro; y: number; area: number }[]; MRdz: number; pilar?: { MRdy: number; MEdy: number; a: number; altura: number; beta: number } }
  | { que: "machon-cortante"; m: MachonDemandas; dem: DemandaMachon; VRd: number }
  | { que: "dintel"; x: DintelDemandas; s: SeccionDintel; armado: ArmadoDintel; r: number }
  | { que: "gran-canto"; x: DintelDemandas; armado: ArmadoDintel; r: number; z: number; machones: { inicio?: number; fin?: number } }
  | { que: "malla"; As: number };
export interface SeccionFranjaMuro {
  franja: string;
  indice: number;
  direccion: DireccionMuro;
  cara: CaraMuro;
  tension: CaraFranja;
  comp: CaraFranja;
  seccion: Parameters<typeof capacidadFranja>[0];
}
/** La fila, con su origen apuntado. */
function de(f: CheckRow, o: OrigenMuro): CheckRow {
  apuntar(f, o);
  return f;
}

/**
 * La clave de una sección: los refuerzos que la tocan y su acero. No basta con qué refuerzos: dos franjas
 * vecinas tocan el mismo, una entera y la otra por 4 cm.
 */
const claveSeccion = (dir: DireccionMuro, c: CaraMuro, tension: CaraFranja, comp: CaraFranja) => `${claveFila(dir, c, tension, comp)}|${tension.As.toFixed(6)}|${comp.As.toFixed(6)}`;
/** La de su fila: una por cada juego de refuerzos, con la peor de sus secciones. */
const claveFila = (dir: DireccionMuro, c: CaraMuro, tension: CaraFranja, comp: CaraFranja) => `${dir}|${c}|${tension.refuerzos.join(",")}|${comp.refuerzos.join(",")}`;

/** Un grupo de estaciones con la misma sección para la flexión de una cara. */
interface Grupo {
  direccion: DireccionMuro;
  cara: CaraMuro;
  tension: CaraFranja;
  comp: CaraFranja;
  estaciones: { franja: string; e: EstacionMuro }[];
}

export function comprobarMuro(demandas: DemandasMuro, a: ArmadoMuroObra): ComprobacionMuro {
  const d = comoPantalla(demandas, a.pantalla);
  const filas: FilaMuro[] = [];
  const pendientes: { motivo: string }[] = [];
  let llamadas = 0;
  const t = d.espesor * 1000;
  const mat = d.material;
  if (mat.tipo !== "hormigon") {
    pendientes.push({ motivo: `El muro ${d.muro} no es de hormigón (${mat.id}): sólo se comprueban los muros de hormigón armado.` });
    return { muro: d.muro, filas, aprovechamiento: 0, pendientes, cumple: false, llamadas, sinEstaciones: [] };
  }
  // A4-4: lo que el muro sube bajo una losa inclinada no tiene franjas: no está comprobado
  if (d.sobreCabeza)
    pendientes.push({
      motivo: `El muro ${d.muro} sube hasta ${f2(d.sobreCabeza)} m por encima de la cota de su planta, bajo una losa inclinada. Sus franjas de armado sólo llegan a esa cota: lo que queda por encima (el hastial) no se comprueba, y el pandeo de su último tramo va con la altura hasta la cota de la planta, no con la real.`,
    });
  // A3-16: una franja sin estaciones, o con estaciones sin valor, no está comprobada (regla de oro 2)
  {
    const vacias = d.franjas.filter((f) => !f.estaciones.length).map((f) => f.franja.id);
    const sinValor = d.franjas.filter((f) => f.estaciones.length && f.sinValor).map((f) => f.franja.id);
    const lista = (ids: string[]) => (ids.length > 6 ? `${ids.slice(0, 6).join(", ")} y ${ids.length - 6} más` : ids.join(", "));
    if (vacias.length) pendientes.push({ motivo: `${vacias.length === 1 ? "La franja" : "Las franjas"} ${lista(vacias)} de ${d.muro} no ${vacias.length === 1 ? "tiene" : "tienen"} ninguna estación con valor (los cortes no encuentran la malla del muro): no se ${vacias.length === 1 ? "comprueba" : "comprueban"}.` });
    if (sinValor.length) pendientes.push({ motivo: `${sinValor.length === 1 ? "La franja" : "Las franjas"} ${lista(sinValor)} de ${d.muro} ${sinValor.length === 1 ? "tiene" : "tienen"} estaciones sin valor (un corte que no vale): no se ${sinValor.length === 1 ? "comprueba" : "comprueban"} ${sinValor.length === 1 ? "entera" : "enteras"}.` });
  }
  const fck = mat.fck;
  const hormigon = getConcrete(fck);
  const fyd = getFyd(a.fyk);
  // D3: el de cada cara; donde cuentan las dos (los dinteles), el mayor
  const rc: Record<CaraMuro, number> = { izquierda: recubrimientoCara(a, "izquierda", d.tierras), derecha: recubrimientoCara(a, "derecha", d.tierras) };
  const r = Math.max(rc.izquierda, rc.derecha);
  /** Recubrimiento de la dirección hasta su barra en la cara: la horizontal por fuera (MU3-a). */
  const cerco = (dir: DireccionMuro, c: CaraMuro) => (dir === "vertical" ? a.horizontal[c].diametro : 0);
  const canto = (dir: DireccionMuro, c: CaraMuro, diametro: number) => t - rc[c] - cerco(dir, c) - diametro / 2;

  // Los grupos de la flexión: por dirección, cara que tracciona y la armadura de las dos caras
  const grupos = new Map<string, Grupo>();
  const porFila = new Map<string, Grupo[]>();
  const usados = new Set<number>();
  for (const fr of d.franjas) {
    const dir = fr.franja.direccion;
    for (const e of fr.estaciones) {
      for (const c of CARAS_MURO) {
        const tension = caraEn(a, dir, c, e, banda(fr));
        const comp = caraEn(a, dir, otra(c), e, banda(fr));
        for (const i of [...tension.refuerzos, ...comp.refuerzos]) usados.add(i);
        const clave = claveSeccion(dir, c, tension, comp);
        let g = grupos.get(clave);
        if (!g) {
          grupos.set(clave, (g = { direccion: dir, cara: c, tension, comp, estaciones: [] }));
          const f = claveFila(dir, c, tension, comp);
          porFila.set(f, [...(porFila.get(f) ?? []), g]);
        }
        g.estaciones.push({ franja: fr.franja.id, e });
      }
    }
  }
  const sinEstaciones = (a.refuerzos ?? []).map((_, i) => i).filter((i) => !usados.has(i));

  /** MRd(N) de un grupo (con N > 0 compresión, kN por metro), guardado por N. */
  const capacidades = new Map<Grupo, { seccion: Parameters<typeof capacidadFranja>[0]; porN: Map<number, CapacidadFranja> }>();
  const seccionDe = (g: Grupo) => {
    let x = capacidades.get(g);
    if (!x) {
      const [dt, dc] = [g.tension.diametro, g.comp.diametro];
      // Las áreas, con la tabulada de su mayor diámetro (la de `beamMNCapacity`)
      const As = (x: CaraFranja) => (x.As / AREA(x.diametro)) * getBarArea(x.diametro);
      const seccion = { b: 1000, h: t, fck, fyk: a.fyk, yComp: rc[otra(g.cara)] + cerco(g.direccion, otra(g.cara)) + dc / 2, AsComp: As(g.comp), yTens: t - rc[g.cara] - cerco(g.direccion, g.cara) - dt / 2, AsTens: As(g.tension) };
      capacidades.set(g, (x = { seccion, porN: new Map() }));
    }
    return x;
  };
  /**
   * El aprovechamiento M/MRd(N) de un par. Con `aBatir`, el del peor hasta ahora: null si el par no puede
   * pasar de él (una cota de MRd(N) por debajo ya no llega), sin resolver la sección.
   */
  const eta = (g: Grupo, N: number, Md: number, aBatir?: number) => {
    const { seccion, porN } = seccionDe(g);
    let c = porN.get(N);
    if (!c) {
      if (aBatir !== undefined && Md >= 0) {
        const { MRd } = minimoFranja(seccion, N);
        if (MRd > 0 && Md * (1 + 1e-9) <= aBatir * MRd) return null;
      }
      llamadas++;
      porN.set(N, (c = capacidadFranja(seccion, N)));
    }
    if (c.mode !== "ok" || !(c.MRd > 0)) return { util: Infinity, MRd: 0, modo: c.mode };
    return { util: Md / c.MRd, MRd: c.MRd, modo: c.mode };
  };
  const seccionMuro = (g: Grupo, franja: string, e: EstacionMuro): SeccionFranjaMuro => ({ franja, indice: e.indice, direccion: g.direccion, cara: g.cara, tension: g.tension, comp: g.comp, seccion: seccionDe(g).seccion });
  const grupoDe = (g: Grupo): GrupoMuro => (g.tension.refuerzos.length ? `refuerzo:${g.tension.refuerzos[g.tension.refuerzos.length - 1]!}` : `base:${g.direccion}:${g.cara}`);
  const textoCara = (g: Grupo) => `${textoBarrasMuro(a[g.direccion][g.cara])}${g.tension.refuerzos.map((i) => ` + R${i + 1} ${textoBarrasMuro(a.refuerzos![i]!.barras)}`).join("")}`;

  // ─── Flexocompresión (o flexotracción) de cada grupo ───────────────────────────────────────
  for (const gs of porFila.values()) {
    let peor: { util: number; MRd: number; modo: string; p: PuntoMN; franja: string; e: EstacionMuro; g: Grupo } | null = null;
    for (const g of gs)
      for (const { franja, e } of g.estaciones)
        for (const p of e[g.cara]) {
          if (!(p.m > 1e-9) && p.n > -1e-9 && p.n < 1e-9) continue;
          const x = eta(g, -p.n, p.m, peor?.util);
          if (!x) continue;
          if (!peor || x.util > peor.util) peor = { ...x, p, franja, e, g };
        }
    if (!peor) continue;
    const g = peor.g;
    // Sin momento en ninguna estación y sin agotar por axil, la cara no tracciona: sin fila
    if (!(peor.p.m > 1e-6) && Number.isFinite(peor.util)) continue;
    const [que, art] = g.direccion === "vertical" ? ["Flexocompresión", "CE A19 §6.1"] : ["Flexión con el axil horizontal", "CE A19 §6.1"];
    const valor = Number.isFinite(peor.util) ? `M = ${f1(peor.p.m)} kN·m/m con N = ${f1(-peor.p.n)} kN/m` : `N = ${f1(-peor.p.n)} kN/m (${peor.modo === "nd-max" ? "agota la compresión" : "agota la tracción"})`;
    filas.push({
      id: `${g.direccion}-${g.cara}/flexion`,
      direccion: g.direccion,
      cara: g.cara,
      descripcion: `${que}, cara ${g.cara} (${textoCara(g)})`,
      articulo: art,
      aprovechamiento: peor.util,
      estado: toStatus(peor.util),
      franja: peor.franja,
      l: peor.e.l,
      comb: peor.p.comb,
      refuerzos: g.tension.refuerzos,
      grupo: grupoDe(g),
      fila: de(fila(`${g.direccion}-${g.cara}/flexion`, `${que}, cara ${g.cara}`, art, peor.util, valor, Number.isFinite(peor.util) ? `MRd = ${f1(peor.MRd)} kN·m/m` : "—"), { que: "flexion", ...seccionMuro(g, peor.franja, peor.e), p: peor.p, MRd: peor.MRd, modo: peor.modo }),
    });
  }

  // ─── Pandeo de las franjas verticales entre forjados ───────────────────────────────────────
  if (!d.betaUno && a.beta === undefined) pendientes.push({ motivo: `El pandeo de ${d.muro} va con β = 1 sobre los esfuerzos del segundo orden global, que está desactivado con la estructura traslacional: escriba su β o active el segundo orden.` });
  else
    for (const fr of d.franjas) {
      if (fr.franja.direccion !== "vertical") continue;
      for (const pl of fr.pandeo ?? d.plantas) {
        // A3-3: sin forjado que sujete la cabeza, el voladizo (β = 2), salvo que se escriba el β
        const Lk = (a.beta ?? (pl.libre ? 2 : 1)) * (pl.z1 - pl.z0) * 1000;
        const lambda = (Lk * Math.sqrt(12)) / t;
        let peor: { util: number; MRd: number; modo: string; Md: number; N: number; p: PuntoMN; e: EstacionMuro; g: Grupo; e2: number; lim: number } | null = null;
        for (const e of fr.estaciones) {
          if (e.planta !== pl.planta) continue;
          for (const c of CARAS_MURO) {
            const tension = caraEn(a, "vertical", c, e, banda(fr));
            const comp = caraEn(a, "vertical", otra(c), e, banda(fr));
            const g = grupos.get(claveSeccion("vertical", c, tension, comp))!;
            const dUtil = canto("vertical", c, tension.diametro);
            // M2-6: todos los pares con compresión, no sólo la frontera de la flexocompresión
            for (const p of e.compresiones?.[c] ?? e[c]) {
              const N = -p.n;
              if (!(N > 1e-6)) continue;
              const nAx = (N * 1000) / (1000 * t * hormigon.fcd);
              const lim = Math.min((20 * 0.7 * 1.1 * 0.7) / Math.sqrt(Math.max(nAx, 1e-9)), 25);
              const Kphi = Math.max(1, 1 + (0.35 + fck / 200 - lambda / 150) * a.phiEf);
              const e2 = lambda > lim ? ((Kphi * fyd) / (ES * 0.45 * dUtil)) * (Lk * Lk) / 10 : 0;
              const e1 = Math.max((p.m * 1000) / N, Math.max(t / 30, 20));
              const Md = (N * (e1 + Lk / 400 + e2)) / 1000;
              const x = eta(g, N, Md, peor?.util);
              if (!x) continue;
              if (!peor || x.util > peor.util) peor = { util: x.util, MRd: x.MRd, modo: x.modo, Md, N, p, e, g, e2, lim };
            }
          }
        }
        if (!peor) continue;
        const valor = `Md = ${f1(peor.Md)} kN·m/m con N = ${f1(peor.N)} kN/m (λ = ${f1(lambda)}${peor.e2 > 0 ? `, e2 = ${f1(peor.e2)} mm` : `, sin 2º orden: λlím = ${f1(peor.lim)}`})`;
        const id = `vertical-${peor.g.cara}/pandeo`;
        filas.push({
          id,
          direccion: "vertical",
          cara: peor.g.cara,
          descripcion: `Pandeo entre forjados (${pl.planta}, Lk = ${f2(Lk / 1000)} m), cara ${peor.g.cara}`,
          articulo: "CE A19 §5.8.8",
          aprovechamiento: peor.util,
          estado: toStatus(peor.util),
          franja: fr.franja.id,
          l: peor.e.l,
          comb: peor.p.comb,
          refuerzos: peor.g.tension.refuerzos,
          grupo: grupoDe(peor.g),
          fila: de(fila(id, `Pandeo entre forjados (${pl.planta}), cara ${peor.g.cara}`, "CE A19 §5.8.8", peor.util, valor, Number.isFinite(peor.util) ? `MRd = ${f1(peor.MRd)} kN·m/m` : "—"), { que: "pandeo", ...seccionMuro(peor.g, fr.franja.id, peor.e), p: peor.p, MRd: peor.MRd, modo: peor.modo, planta: pl.planta, altura: pl.z1 - pl.z0, beta: a.beta ?? (pl.libre ? 2 : 1), Md: peor.Md, e2: peor.e2, d: canto("vertical", peor.g.cara, peor.g.tension.diametro) }),
        });
        if (lambda > 100) pendientes.push({ motivo: `La esbeltez de ${fr.franja.id} en ${pl.planta} es ${f1(lambda)} (> 100): el método de la curvatura nominal no vale.` });
      }
    }

  // ─── Cortante fuera del plano (VRd,c sin cercos) ───────────────────────────────────────────
  {
    const porSeccion = new Map<string, { util: number; v: number; VRdc: number; franja: string; e: EstacionMuro; dir: DireccionMuro; c: CaraMuro; cara: CaraFranja }>();
    for (const fr of d.franjas) {
      const dir = fr.franja.direccion;
      for (const e of fr.estaciones) {
        if (!(e.v > 1e-9)) continue;
        // La cara que tracciona; sin momento en ninguna, las dos (antes, la izquierda)
        const caras: CaraMuro[] = Math.max(e.mDerecha, e.mIzquierda) > M_NULO ? [e.mDerecha > e.mIzquierda ? "derecha" : "izquierda"] : [...CARAS_MURO];
        for (const c of caras) {
          const cara = caraEn(a, dir, c, e, banda(fr));
          const dd = canto(dir, c, cara.diametro);
          const sigmaCp = e.nTraccion > 0 ? -e.nTraccion / t : 0;
          const s = calcRcShear({ b: 1000, d: dd, fck, fcd: hormigon.fcd, fyd, As: cara.As, Asw: 0, hasStirrups: false, sigmaCp });
          const util = s.VRdc > 0 ? e.v / s.VRdc : Infinity;
          const clave = `${dir}|${c}|${cara.refuerzos.join(",")}`;
          const x = porSeccion.get(clave);
          if (!x || util > x.util) porSeccion.set(clave, { util, v: e.v, VRdc: s.VRdc, franja: fr.franja.id, e, dir, c, cara });
        }
      }
    }
    for (const x of porSeccion.values()) {
      const id = `${x.dir}-${x.c}/cortante`;
      filas.push({
        id,
        direccion: x.dir,
        cara: x.c,
        descripcion: `Cortante fuera del plano, sin armadura (tracciona la cara ${x.c})`,
        articulo: "CE A19 §6.2.2",
        aprovechamiento: x.util,
        estado: toStatus(x.util),
        franja: x.franja,
        l: x.e.l,
        comb: x.e.combV,
        refuerzos: x.cara.refuerzos,
        grupo: x.cara.refuerzos.length ? `refuerzo:${x.cara.refuerzos[x.cara.refuerzos.length - 1]!}` : `base:${x.dir}:${x.c}`,
        fila: de(fila(id, "Cortante fuera del plano", "CE A19 §6.2.2", x.util, `VEd = ${f1(x.v)} kN/m`, `VRd,c = ${f1(x.VRdc)} kN/m`), { que: "cortante", franja: x.franja, indice: x.e.indice, direccion: x.dir, cara: x.c, tension: x.cara, d: canto(x.dir, x.c, x.cara.diametro), v: x.v, nTraccion: x.e.nTraccion, VRdc: x.VRdc }),
      });
    }
  }

  // ─── Fisuración (ELS cuasipermanente) ──────────────────────────────────────────────────────
  if (d.sinELS) pendientes.push({ motivo: `No hay combinaciones de ELS cuasipermanente (casos sin acción): la fisuración de ${d.muro} no se comprueba.` });
  else {
    const lim = wkMax[a.exposicion] ?? 0.3;
    for (const gs of porFila.values()) {
      let peor: { wk: number; m: number; Ms: number; franja: string; e: EstacionMuro; g: Grupo } | null = null;
      const dd = canto(gs[0]!.direccion, gs[0]!.cara, gs[0]!.tension.diametro);
      for (const { franja, e, g } of gs.flatMap((g) => g.estaciones.map((x) => ({ ...x, g })))) {
        const m = g.cara === "izquierda" ? e.cpIzquierda : e.cpDerecha;
        // A3-17: con una tracción N en el centro de la sección, la fuerza del acero es
        // (M + N·(z − (d − t/2)))/z; como el módulo sólo recibe un momento, se le da M + N·t/2, que con
        // z < d la acota por arriba (antes, M + N·(d − t/2): del 6 al 25 % baja). Y con sólo tracción
        // (M ≈ 0) también hay fila
        const Ms = m + (e.nCp > 0 ? (e.nCp * (t / 2)) / 1000 : 0);
        if (!(Ms > 1e-6)) continue;
        const inp: SectionInputs = { b: 1000, h: t, cover: rc[g.cara], stirrupDiam: cerco(g.direccion, g.cara), stirrupLegs: 0, fck, fyk: a.fyk, exposureClass: a.exposicion, Md: 0, VEd: 0, Ms, nBars: g.tension.As / AREA(g.tension.diametro), barDiam: g.tension.diametro, nBarsComp: 0, barDiamComp: 0, stirrupSpacing: 0, bondClass: "good" };
        const wk = fisuracionRC(inp, g.tension.As, dd).wk;
        if (!peor || wk > peor.wk) peor = { wk, m, Ms, franja, e, g };
      }
      if (!peor) continue;
      const g = peor.g;
      const util = peor.wk / lim;
      const id = `${g.direccion}-${g.cara}/fisuracion`;
      filas.push({
        id,
        direccion: g.direccion,
        cara: g.cara,
        descripcion: `Fisuración, cara ${g.cara} (${textoCara(g)})`,
        articulo: "CE A19 §7.3",
        aprovechamiento: util,
        estado: toStatus(util),
        franja: peor.franja,
        l: peor.e.l,
        refuerzos: g.tension.refuerzos,
        grupo: grupoDe(g),
        fila: de(fila(id, `Fisuración, cara ${g.cara}`, "CE A19 §7.3", util, `wk = ${peor.wk.toFixed(3)} mm (Ms = ${f1(peor.Ms)} kN·m/m)`, `wmáx = ${lim} mm (${a.exposicion})`), { que: "fisuracion", franja: peor.franja, indice: peor.e.indice, direccion: g.direccion, cara: g.cara, tension: g.tension, d: dd, m: peor.m, n: Math.max(0, peor.e.nCp), Ms: peor.Ms, wk: peor.wk, limite: lim }),
      });
    }
  }

  // ─── Mínimos, máximos y separaciones ───────────────────────────────────────────────────────
  const Ac = 1000 * t;
  const regla = (id: string, descripcion: string, articulo: string, util: number, valor: string, limite: string, grupo: GrupoMuro, direccion: DireccionMuro, cara?: CaraMuro) =>
    filas.push({ id, direccion, ...(cara ? { cara } : {}), descripcion, articulo, aprovechamiento: util, estado: toStatus(util), refuerzos: [], grupo, fila: fila(id, descripcion, articulo, util, valor, limite) });
  {
    const [vi, vd] = [areaBarrasMuro(a.vertical.izquierda), areaBarrasMuro(a.vertical.derecha)];
    const min = CUANTIA_VERTICAL * Ac;
    const debil: CaraMuro = vi <= vd ? "izquierda" : "derecha";
    regla("vertical/as-min", "Armadura vertical mínima (las dos caras)", "CE A19 §9.6.2", min / (vi + vd), `As = ${(vi + vd).toFixed(0)} mm²/m`, `${CUANTIA_VERTICAL * 1000} ‰ · Ac = ${min.toFixed(0)} mm²/m`, `base:vertical:${debil}`, "vertical");
    for (const c of CARAS_MURO) {
      const As = c === "izquierda" ? vi : vd;
      regla(`vertical-${c}/as-min`, `Armadura vertical mínima de la cara ${c}`, "CE A19 §9.6.2", (PARTE_MINIMA_CARA * min) / As, `As = ${As.toFixed(0)} mm²/m`, `${PARTE_MINIMA_CARA * 100} % del mínimo = ${(PARTE_MINIMA_CARA * min).toFixed(0)} mm²/m`, `base:vertical:${c}`, "vertical", c);
      const sMax = Math.min(3 * t, 400);
      regla(`vertical-${c}/separacion`, `Separación de la vertical, cara ${c}`, "CE A19 §9.6.2(3)", a.vertical[c].separacion / sMax, `s = ${a.vertical[c].separacion} mm`, `≤ ${sMax.toFixed(0)} mm`, `base:vertical:${c}`, "vertical", c);
      const Ah = areaBarrasMuro(a.horizontal[c]);
      // R5 (F27): con más de 50 cm de espesor, el área eficaz es la de 50 cm (§9.6.3(1))
      const AcH = 1000 * Math.min(t, ESPESOR_EFICAZ_HORIZONTAL);
      const minH = Math.max((cuantiaHorizontal(a.fyk) / 2) * AcH, 0.25 * As);
      regla(`horizontal-${c}/as-min`, `Armadura horizontal mínima de la cara ${c}`, "CE A19 §9.6.3", minH / Ah, `As = ${Ah.toFixed(0)} mm²/m`, `máx(${(cuantiaHorizontal(a.fyk) * 500).toFixed(1)} ‰ · Ac${t > ESPESOR_EFICAZ_HORIZONTAL ? " (con 50 cm)" : ""}; 25 % de la vertical) = ${minH.toFixed(0)} mm²/m`, `base:horizontal:${c}`, "horizontal", c);
      regla(`horizontal-${c}/separacion`, `Separación de la horizontal, cara ${c}`, "CE A19 §9.6.3(2)", a.horizontal[c].separacion / 400, `s = ${a.horizontal[c].separacion} mm`, "≤ 400 mm", `base:horizontal:${c}`, "horizontal", c);
    }
    // La máxima y el atado, con la mayor vertical de las estaciones (base y refuerzos)
    let vMax = vi + vd;
    for (const fr of d.franjas) if (fr.franja.direccion === "vertical") for (const e of fr.estaciones) vMax = Math.max(vMax, caraEn(a, "vertical", "izquierda", e, banda(fr)).As + caraEn(a, "vertical", "derecha", e, banda(fr)).As);
    const filaMax = (CUANTIA_VERTICAL_MAXIMA * Ac) / vMax;
    filas.push({ id: "vertical/as-max", direccion: "vertical", descripcion: "Armadura vertical máxima", articulo: "CE A19 §9.6.2(1)", aprovechamiento: vMax / (CUANTIA_VERTICAL_MAXIMA * Ac), estado: toStatus(vMax / (CUANTIA_VERTICAL_MAXIMA * Ac)), refuerzos: [], grupo: "seccion", fila: de(fila("vertical/as-max", "Armadura vertical máxima", "CE A19 §9.6.2(1)", 1 / filaMax, `As = ${vMax.toFixed(0)} mm²/m`, `4 % · Ac = ${(CUANTIA_VERTICAL_MAXIMA * Ac).toFixed(0)} mm²/m`), { que: "as-max", As: vMax }) });
    if (vMax > CUANTIA_ATADO * Ac) pendientes.push({ motivo: `La vertical de ${d.muro} llega al ${((100 * vMax) / Ac).toFixed(1)} % de Ac (> 2 %): pide atado transversal como el de un pilar (CE A19 §9.6.4(1)), que no se comprueba.` });
    // R5 (F29, R-e): las horquillas de §9.6.4(2), salvo la exención de su nota; sin ellas, pendiente
    const porQue = motivoHorquillas(a, d.tierras);
    if (porQue && !a.horquillas) pendientes.push({ motivo: `Las parrillas de ${d.muro} piden al menos ${HORQUILLAS_M2} horquillas por m² (CE A19 §9.6.4(2)): ${porQue}. Escríbalas en el armado del muro (horquillas).` });
    else if (porQue && a.horquillas) {
      // 4 por m² justas cumplen (no el «≥ 1 falla» de Concreta)
      const u = HORQUILLAS_M2 / a.horquillas.porM2;
      filas.push({ id: "atado/horquillas", direccion: "vertical", descripcion: "Horquillas que atan las parrillas", articulo: "CE A19 §9.6.4(2)", aprovechamiento: u, estado: estadoCapas(u), refuerzos: [], grupo: "seccion", fila: { ...fila("atado/horquillas", "Horquillas que atan las parrillas", "CE A19 §9.6.4(2)", u, `${textoHorquillas(a.horquillas)} (${porQue})`, `≥ ${HORQUILLAS_M2}/m²`), status: estadoCapas(u) } });
    }
  }

  // ─── D1: las reglas de armado de la NCSE-02 para las pantallas ──────────────────────────────
  if (d.sismo) {
    const alto = d.plantas.length ? Math.max(...d.plantas.map((p) => p.z1)) - Math.min(...d.plantas.map((p) => p.z0)) : 0;
    for (const x of filasSismoMuro(d.sismo, t, d.machones.map((m) => m.largo), alto, a, d.bordes?.bordes)) {
      const f = x.fila;
      filas.push({ id: f.id, ...(x.direccion ? { direccion: x.direccion } : {}), ...(x.cara ? { cara: x.cara } : {}), descripcion: f.description, articulo: f.article, aprovechamiento: f.utilization, estado: f.status, refuerzos: [], grupo: x.que === "base" ? `base:${x.direccion!}:${x.cara ?? "izquierda"}` : "seccion", fila: f });
    }
    if (!a.cercosBorde && d.machones.length) pendientes.push({ motivo: motivoCercosBorde(d.muro) });
    if (d.bordes?.sinCubrir.length && d.machones.length) pendientes.push({ motivo: `${d.muro}: ${motivoHuecosBorde(d.bordes.sinCubrir)}.` });
  }

  // ─── R4 (F26, `../capas.ts`): que quepan las cuatro capas y su separación libre ─────────────
  {
    const capa = (dir: DireccionMuro, c: CaraMuro): Capa => ({
      base: a[dir][c],
      refuerzos: (a.refuerzos ?? []).flatMap((x, i) => (x.direccion === dir && x.cara === c ? [{ indice: i, barras: x.barras }] : [])),
    });
    // La horizontal por fuera y la vertical por dentro, en cada cara (MU3-a)
    const k = cantoCapas(t, (rc.izquierda + rc.derecha) / 2, [
      [capa("horizontal", "izquierda"), capa("vertical", "izquierda")],
      [capa("horizontal", "derecha"), capa("vertical", "derecha")],
    ]);
    const desc = "Caben las cuatro capas de la parrilla: 2·r + Σ Ø + libre ≤ t";
    const valor = `${rc.izquierda === rc.derecha ? `2·${r}` : `${rc.izquierda} + ${rc.derecha}`} + ${k.diametros.join(" + ")} + ${k.libreMinima.toFixed(0)} = ${k.necesario.toFixed(0)} mm`;
    for (const dir of DIRECCIONES_MURO)
      for (const c of CARAS_MURO) {
        const m = mayorDiametro(capa(dir, c));
        const grupo: GrupoMuro = m.refuerzo >= 0 ? `refuerzo:${m.refuerzo}` : `base:${dir}:${c}`;
        const id = `${dir}-${c}/capas`;
        filas.push({ id, direccion: dir, cara: c, descripcion: desc, articulo: "CE A19 §8.2(2)", aprovechamiento: k.aprovechamiento, estado: estadoCapas(k.aprovechamiento), refuerzos: m.refuerzo >= 0 ? [m.refuerzo] : [], grupo, fila: de({ ...fila(id, desc, "CE A19 §8.2(2)", k.aprovechamiento, valor, `t = ${t.toFixed(0)} mm`), status: estadoCapas(k.aprovechamiento) }, { que: "capas", k, r: rc }) });
        const sp = separacionCapa(capa(dir, c));
        const idl = `${dir}-${c}/libre`;
        const dl = `Distancia libre entre barras de la ${dir}, cara ${c}${sp.refuerzo >= 0 ? `, con el refuerzo ${sp.refuerzo + 1}` : ""}`;
        filas.push({ id: idl, direccion: dir, cara: c, descripcion: dl, articulo: "CE A19 §8.2(2)", aprovechamiento: sp.aprovechamiento, estado: estadoCapas(sp.aprovechamiento), refuerzos: sp.refuerzo >= 0 ? [sp.refuerzo] : [], grupo: sp.refuerzo >= 0 ? `refuerzo:${sp.refuerzo}` : `base:${dir}:${c}`, fila: de({ ...fila(idl, dl, "CE A19 §8.2(2)", sp.aprovechamiento, `${sp.libre.toFixed(0)} mm`, `≥ máx(Ø; 20) = ${sp.libreMinima.toFixed(0)} mm`), status: estadoCapas(sp.aprovechamiento) }, { que: "libre", sp, capa: capa(dir, c) }) });
      }
  }

  // ─── Flexión de los machones en su plano, y los cortos como pilar (A3-14) ───────────────────
  {
    const pr: PRDiagram = { epsC2: hormigon.eps_c2, epsCu: hormigon.eps_cu, nExp: hormigon.n };
    const grupoMachon: GrupoMuro = `base:vertical:${areaBarrasMuro(a.vertical.izquierda) <= areaBarrasMuro(a.vertical.derecha) ? "izquierda" : "derecha"}`;
    for (const m of d.machones) {
      if (!m.demandas.length || !(m.largo > 0)) continue;
      const L = m.largo * 1000;
      /** Las barras verticales de cada cara a la cota z: posición a lo largo del machón (mm) y área (mm²). */
      const barras = (z: number): { cara: CaraMuro; y: number; area: number }[] | null => {
        const r0: { cara: CaraMuro; y: number; area: number }[] = [];
        for (const c of CARAS_MURO) {
          const b = a.vertical[c];
          const cv = rc[c] + a.horizontal[c].diametro + b.diametro / 2;
          if (!(L - 2 * cv > 0)) return null;
          const n = Math.max(2, Math.ceil((L - 2 * cv) / b.separacion - 1e-9) + 1);
          const paso = (L - 2 * cv) / (n - 1);
          for (let i = 0; i < n; i++) {
            const y = cv + i * paso;
            const w = i === 0 || i === n - 1 ? paso / 2 + cv : paso;
            r0.push({ cara: c, y, area: (caraEn(a, "vertical", c, { s: m.desde + y / 1000, z }).As * w) / 1000 });
          }
        }
        return r0;
      };
      const peor = { flexion: null as null | { util: number; dem: (typeof m.demandas)[number]; MRd: number }, pilar: null as null | { util: number; dem: (typeof m.demandas)[number]; MEdz: number; MEdy: number; MRdz: number; MRdy: number; a: number; lambda: number } };
      const corto = L < 4 * t;
      const pl = m.pandeo ?? d.plantas.find((x) => x.planta === m.planta);
      const Lk = pl ? (a.beta ?? (pl.libre ? 2 : 1)) * (pl.z1 - pl.z0) * 1000 : NaN;
      const lambda = (Lk * Math.sqrt(12)) / t;
      let sinBarras = false;
      for (const dem of m.demandas) {
        const bs = barras(dem.z);
        if (!bs) {
          sinBarras = true;
          continue;
        }
        const N = -dem.n;
        const enPlano = momentoSeccion(N, L, t, bs.map((x) => ({ y: x.y, area: x.area })), hormigon.fcd, fyd, pr);
        llamadas++;
        const uF = enPlano > 0 ? dem.mz / enPlano : Infinity;
        if ((dem.mz > 1e-6 || !Number.isFinite(uF)) && (!peor.flexion || uF > peor.flexion.util)) peor.flexion = { util: uF, dem, MRd: enPlano };
        if (!corto || !pl) continue;
        // Fuera de su plano: las dos caras como dos capas con todo su área
        const capa = (c: CaraMuro) => ({ y: rc[c] + a.horizontal[c].diametro + a.vertical[c].diametro / 2, area: bs.filter((x) => x.cara === c).reduce((x, y) => x + y.area, 0) });
        const [ci, cd] = [capa("izquierda"), capa("derecha")];
        const fuera = momentoSeccion(N, t, L, [ci, { y: t - cd.y, area: cd.area }], hormigon.fcd, fyd, pr);
        llamadas++;
        const dUtil = t - Math.max(ci.y, cd.y);
        let MEdy = dem.my;
        if (N > 1e-6) {
          const nAx = (N * 1000) / (L * t * hormigon.fcd);
          const lim = Math.min((20 * 0.7 * 1.1 * 0.7) / Math.sqrt(Math.max(nAx, 1e-9)), 25);
          const Kphi = Math.max(1, 1 + (0.35 + fck / 200 - lambda / 150) * a.phiEf);
          const e2 = lambda > lim ? ((Kphi * fyd) / (ES * 0.45 * dUtil)) * (Lk * Lk) / 10 : 0;
          const e1 = Math.max((dem.my * 1000) / N, Math.max(t / 30, 20));
          MEdy = (N * (e1 + Lk / 400 + e2)) / 1000;
        }
        const As = bs.reduce((x, y) => x + y.area, 0);
        const NRd = (L * t * hormigon.fcd + As * fyd) / 1000;
        const ratio = N / NRd;
        const ex = ratio <= 0.1 ? 1 : ratio >= 1 ? 2 : ratio <= 0.7 ? 1 + ((ratio - 0.1) / 0.6) * 0.5 : 1.5 + ((ratio - 0.7) / 0.3) * 0.5;
        const uP = enPlano > 0 && fuera > 0 ? ((dem.mz / enPlano) ** ex + (MEdy / fuera) ** ex) ** (1 / ex) : Infinity;
        if (!peor.pilar || uP > peor.pilar.util) peor.pilar = { util: uP, dem, MEdz: dem.mz, MEdy, MRdz: enPlano, MRdy: fuera, a: ex, lambda };
      }
      if (sinBarras) pendientes.push({ motivo: `El machón ${m.id} (${f2(m.largo)} m) es más corto que los recubrimientos de sus barras: su flexión no se comprueba.` });
      const f = peor.flexion;
      if (f) {
        const id = `machon/${m.id}/flexion`;
        const valor = Number.isFinite(f.util) ? `Mz = ${f1(f.dem.mz)} kN·m con N = ${f1(-f.dem.n)} kN` : `N = ${f1(-f.dem.n)} kN (agota la sección)`;
        filas.push({ id, direccion: "vertical", descripcion: `Flexocompresión en el plano del machón ${m.id} (${m.planta}, ${f2(m.largo)} m)`, articulo: "CE A19 §6.1", aprovechamiento: f.util, estado: toStatus(f.util), comb: f.dem.comb, refuerzos: [], grupo: grupoMachon, fila: de(fila(id, `Flexocompresión en el plano del machón ${m.id}`, "CE A19 §6.1", f.util, valor, Number.isFinite(f.util) ? `MRd = ${f1(f.MRd)} kN·m` : "—"), { que: "machon", tipo: "flexion", m, dem: f.dem, barras: barras(f.dem.z)!, MRdz: f.MRd }) });
      }
      const pp = peor.pilar;
      if (pp) {
        const id = `machon/${m.id}/pilar`;
        const valor = `Mz = ${f1(pp.MEdz)} / ${f1(pp.MRdz)}, My = ${f1(pp.MEdy)} / ${f1(pp.MRdy)} kN·m con N = ${f1(-pp.dem.n)} kN (a = ${pp.a.toFixed(2)}, λ = ${f1(pp.lambda)})`;
        filas.push({ id, direccion: "vertical", descripcion: `Machón corto ${m.id} como pilar (${f2(m.largo)} m < 4t): flexión esviada con el pandeo fuera del plano (Lk = ${f2(Lk / 1000)} m)`, articulo: "CE A19 §5.8.9(4)", aprovechamiento: pp.util, estado: toStatus(pp.util), comb: pp.dem.comb, refuerzos: [], grupo: grupoMachon, fila: de(fila(id, `Machón corto ${m.id} como pilar`, "CE A19 §5.8.9(4)", pp.util, valor, "≤ 1"), { que: "machon", tipo: "pilar", m, dem: pp.dem, barras: barras(pp.dem.z)!, MRdz: pp.MRdz, pilar: { MRdy: pp.MRdy, MEdy: pp.MEdy, a: pp.a, altura: pl!.z1 - pl!.z0, beta: a.beta ?? (pl!.libre ? 2 : 1) } }) });
        if (lambda > 100) pendientes.push({ motivo: `La esbeltez del machón ${m.id} fuera de su plano es ${f1(lambda)} (> 100): el método de la curvatura nominal no vale.` });
      }
    }
  }

  // ─── Cortante en el plano de los machones ──────────────────────────────────────────────────
  {
    const Av = areaBarrasMuro(a.vertical.izquierda) + areaBarrasMuro(a.vertical.derecha);
    const Asw = (areaBarrasMuro(a.horizontal.izquierda) + areaBarrasMuro(a.horizontal.derecha)) / 1000;
    for (const m of d.machones) {
      if (!m.demandas.length && m.sinValor) pendientes.push({ motivo: `Los cortes del machón ${m.id} no tienen valor: su cortante en el plano no se comprueba.` });
      if (!m.demandas.length || !(m.largo > 0)) continue;
      const L = m.largo * 1000;
      const dd = CANTO_MACHON * L;
      const As = (Av / (1000 * t)) * t * dd;
      let peor: { util: number; v: number; VRd: number; comb: string; q: DemandaMachon } | null = null;
      for (const q of m.demandas) {
        const sigmaCp = (-q.n * 1000) / (t * L);
        const s = calcRcShear({ b: t, d: dd, fck, fcd: hormigon.fcd, fyd, As, Asw, hasStirrups: Asw > 0, sigmaCp });
        const VRd = q.v > s.VRdmax ? s.VRdmax : Math.max(s.VRdc, Math.min(s.VRds, s.VRdmax));
        const util = VRd > 0 ? q.v / VRd : Infinity;
        if (!peor || util > peor.util) peor = { util, v: q.v, VRd, comb: q.comb, q };
      }
      if (!peor) continue;
      const id = `machon/${m.id}/cortante`;
      filas.push({ id, direccion: "horizontal", descripcion: `Cortante en el plano del machón ${m.id} (${m.planta}, ${f2(m.largo)} m)`, articulo: "CE A19 §6.2", aprovechamiento: peor.util, estado: toStatus(peor.util), comb: peor.comb, refuerzos: [], grupo: `base:horizontal:${areaBarrasMuro(a.horizontal.izquierda) <= areaBarrasMuro(a.horizontal.derecha) ? "izquierda" : "derecha"}`, fila: de(fila(id, `Cortante en el plano del machón ${m.id}`, "CE A19 §6.2", peor.util, `VEd = ${f1(peor.v)} kN`, `VRd = ${f1(peor.VRd)} kN`), { que: "machon-cortante", m, dem: peor.q, VRd: peor.VRd }) });
    }
  }

  // ─── Los dinteles, como vigas (A3-15) ──────────────────────────────────────────────────────
  for (const x of d.dinteles ?? []) {
    if (!x.secciones.length) {
      if (x.sinValor) pendientes.push({ motivo: `Los cortes del dintel ${x.id} no tienen valor: no se comprueba.` });
      continue;
    }
    if (x.sinValor) pendientes.push({ motivo: `Alguno de los cortes del dintel ${x.id} no tiene valor: se comprueba con los demás.` });
    const ad = a.dinteles?.[x.id] ?? armadoDintelParrilla(a);
    const propio = a.dinteles?.[x.id] !== undefined;
    const h = x.canto * 1000;
    const g = (que: "inferior" | "superior" | "cercos"): GrupoMuro => `dintel:${x.id}:${que}`;
    if (x.luz < GRAN_CANTO * x.canto) {
      // El anclaje de sus tirantes, en los machones de sus extremos (los del mismo tramo y planta que
      // empiezan o acaban en el hueco)
      const junto = (s: number, lado: "hasta" | "desde") => d.machones.find((m) => m.planta === x.planta && (x.tramo === undefined || m.tramo === x.tramo) && Math.abs(m[lado] - s) <= 1e-6);
      const [mi, mf] = [junto(x.desde, "hasta"), junto(x.hasta, "desde")];
      for (const [m, lado] of [[mi, "inicio"], [mf, "fin"]] as const)
        if (!m) pendientes.push({ motivo: `El dintel de gran canto ${x.id} no tiene machón junto a su ${lado} (el hueco llega al final del tramo): el anclaje de sus tirantes ahí no se comprueba.` });
      const bt = bielasTirantesDintel(x, ad, { t, r, fck, fyd }, { disponible: { ...(mi ? { inicio: mi.largo * 1000 } : {}), ...(mf ? { fin: mf.largo * 1000 } : {}) } });
      const nombre = `Dintel de gran canto ${x.id} (${x.planta}, ${f2(x.luz)} × ${f2(x.canto)} m, ${propio ? textoArmadoDintel(ad) : `de la parrilla: ${textoArmadoDintel(ad)}`}; bielas y tirantes, z = ${f2(bt.z / 1000)} m)`;
      for (const f of bt.filas) {
        const id = `dintel/${x.id}/${f.id}`;
        const grupo: GrupoMuro = f.grupo === "seccion" ? "seccion" : g(f.grupo);
        filas.push({ id, descripcion: `${nombre}: ${f.descripcion}`, articulo: f.articulo, aprovechamiento: f.util, estado: f.estado ?? toStatus(f.util), ...(f.comb ? { comb: f.comb } : {}), refuerzos: [], grupo, fila: de(fila(id, f.descripcion, f.articulo, f.util, f.valor, f.limite), { que: "gran-canto", x, armado: ad, r, z: bt.z, machones: { ...(mi ? { inicio: mi.largo * 1000 } : {}), ...(mf ? { fin: mf.largo * 1000 } : {}) } }) });
      }
      // La malla mínima del alma (§9.7(1)), en cada cara y dirección, con lo que cubre el centro del dintel
      const minimo = Math.max(MALLA_GRAN_CANTO * 1000 * t, MALLA_GRAN_CANTO_MINIMA);
      for (const dir of DIRECCIONES_DINTEL)
        for (const c of CARAS_MURO) {
          const As = caraEn(a, dir, c, { s: (x.desde + x.hasta) / 2, z: (x.z0 + x.z1) / 2 }).As;
          const u = minimo / Math.max(As, 1e-9);
          const id = `dintel/${x.id}/malla-${dir}-${c}`;
          filas.push({ id, direccion: dir, cara: c, descripcion: `${nombre}: Malla mínima del alma, ${dir} de la cara ${c}`, articulo: "CE A19 §9.7(1)", aprovechamiento: u, estado: toStatus(u), refuerzos: [], grupo: `base:${dir}:${c}`, fila: de(fila(id, `Malla mínima del alma del dintel ${x.id}, ${dir} ${c}`, "CE A19 §9.7(1)", u, `${As.toFixed(0)} mm²/m`, `${minimo.toFixed(0)} mm²/m`), { que: "malla", As }) });
        }
      continue;
    }
    for (const s of x.secciones) {
      const ramas = ad.cercos.ramas ?? 2;
      const entrada: RCBeamInputs = {
        mode: "portico", title: "", b: t, h, cover: r, fck, fyk: a.fyk, exposureClass: a.exposicion, loadType: "custom", psi2Custom: 0, L: 0, structSystem: "ss",
        vano_Md: s.positivo, vano_VEd: s.cortante, vano_M_G: s.cpPositivo, vano_M_Q: 0, vano_bot_nBars: ad.inferior.n, vano_bot_barDiam: ad.inferior.diametro, vano_top_nBars: ad.superior.n, vano_top_barDiam: ad.superior.diametro, vano_stirrupDiam: ad.cercos.diametro, vano_stirrupSpacing: ad.cercos.separacion, vano_stirrupLegs: ramas,
        apoyo_Md: s.negativo, apoyo_VEd: s.cortante, apoyo_M_G: s.cpNegativo, apoyo_M_Q: 0, apoyo_top_nBars: ad.superior.n, apoyo_top_barDiam: ad.superior.diametro, apoyo_bot_nBars: ad.inferior.n, apoyo_bot_barDiam: ad.inferior.diametro, apoyo_stirrupDiam: ad.cercos.diametro, apoyo_stirrupSpacing: ad.cercos.separacion, apoyo_stirrupLegs: ramas,
      };
      const res = calcRCBeam(entrada);
      llamadas++;
      if (!res.valid || !res.vano.valid || !res.apoyo.valid) {
        pendientes.push({ motivo: `El módulo de vigas no admite el dintel ${x.id} (${s.donde}): ${res.error ?? res.vano.error ?? res.apoyo.error ?? "sin motivo"}.` });
        continue;
      }
      const nombre = `Dintel ${x.id} (${x.planta}, ${f2(x.luz)} × ${f2(x.canto)} m, ${propio ? textoArmadoDintel(ad) : `de la parrilla: ${textoArmadoDintel(ad)}`}), ${s.donde}`;
      const poner = (id: string, f: CheckRow, grupo: GrupoMuro, que: string, comb?: string) => {
        const u = f.status === "neutral" ? 0 : Number.isFinite(f.utilization) ? f.utilization : f.status === "fail" ? Infinity : 0;
        filas.push({ id, descripcion: `${nombre}: ${que}`, articulo: f.article ?? "", aprovechamiento: u, estado: f.status === "neutral" ? "ok" : f.status, ...(comb ? { comb } : {}), refuerzos: [], grupo, fila: de({ ...f, id }, { que: "dintel", x, s, armado: ad, r }) });
      };
      for (const [sec, cara, M, Ms, grupo, comb] of [
        [res.vano, "inf", s.positivo, s.cpPositivo, g("inferior"), s.combPositivo],
        [res.apoyo, "sup", s.negativo, s.cpNegativo, g("superior"), s.combNegativo],
      ] as const) {
        if (!(M > 1e-6 || Ms > 1e-6)) continue;
        for (const f of sec.checks) {
          if (!FILAS_FLEXION.has(f.id) || (f.id === "cracking" && d.sinELS)) continue;
          poner(`dintel/${x.id}/${s.donde}/${cara}-${f.id}`, f, grupo, `${cara === "inf" ? "cara inferior" : "cara superior"}, ${f.description}`, f.id === "cracking" ? undefined : comb);
        }
      }
      for (const f of res.vano.checks) {
        if (!FILAS_CORTANTE.has(f.id)) continue;
        poner(`dintel/${x.id}/${s.donde}/${f.id}`, f, f.id === "shear-max" ? "seccion" : g("cercos"), f.description, f.id === "shear" || f.id === "shear-max" ? s.combCortante : undefined);
      }
    }
  }

  const aprovechamiento = filas.reduce((x, f) => Math.max(x, f.aprovechamiento), 0);
  const cumple = !filas.some((f) => f.estado === "fail") && !pendientes.length;
  return { muro: d.muro, filas, aprovechamiento, pendientes, cumple, llamadas, sinEstaciones };
}
