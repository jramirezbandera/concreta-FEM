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
 *    tracción se suma como n·(d − t/2) al momento (MU3-e); la compresión no se cuenta.
 * Por muro:
 *  - **mínimos y separaciones** (CE A19 §9.6.2 y §9.6.3, los de `retainingWall.ts` de Concreta): la
 *    vertical, 0,002·Ac entre las dos caras con al menos el 40 % de eso en cada una (MU3-c) y como mucho
 *    0,04·Ac; la horizontal, en cada cara, la mitad de 0,0032·Ac (B500; 0,004 con B400) y el 25 % de la
 *    vertical de esa cara; la separación de la vertical, ≤ mín(3t, 400 mm), y de la horizontal, ≤ 400;
 *  - **atado transversal** (§9.6.4): si la vertical pasa del 2 % de Ac, queda pendiente;
 *  - **cortante en el plano** de cada machón (MU3-g), como un pilar de canto el largo del machón:
 *    bw = t, d = 0,8·L, la horizontal de las dos caras como cercos, ρl de la vertical de las dos caras y
 *    σcp de su N; VRd = máx(VRd,c, mín(VRd,s, VRd,max)), la regla de los pilares (§6.2.1(4)).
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
import { getBarArea } from "../concreta/data/rebar.ts";
import { calcRcShear, fisuracionRC, type SectionInputs } from "../concreta/lib/calculations/rcBeams.ts";
import { toStatus, type CheckRow, type CheckStatus } from "../concreta/lib/calculations/types.ts";
import { getConcrete, getFyd } from "../concreta/data/materials.ts";
import { wkMax } from "../concreta/data/factors.ts";
import { DATOS_ARMADO, type DatosArmado, type Exposicion } from "../armado.ts";
import { areaBarrasMuro, CARAS_MURO, cubre, textoBarrasMuro, type ArmadoMuro, type CaraMuro, type DireccionMuro } from "../armadoMuros.ts";
import type { DemandasMuro, EstacionMuro, PuntoMN } from "../demandas/muros.ts";

/** El armado de un muro con los datos de la obra. */
export interface ArmadoMuroObra extends ArmadoMuro {
  recubrimiento: number;
  fyk: number;
  exposicion: Exposicion;
  phiEf: number;
}

export function armadoMuroObra(a: ArmadoMuro, d?: DatosArmado): ArmadoMuroObra {
  return { ...a, recubrimiento: d?.recubrimiento ?? DATOS_ARMADO.recubrimiento, fyk: d?.fyk ?? DATOS_ARMADO.fyk, exposicion: d?.exposicion ?? DATOS_ARMADO.exposicion, phiEf: d?.phiEf ?? DATOS_ARMADO.phiEf };
}

/** Cuantía geométrica mínima de la vertical (las dos caras) y su reparto mínimo por cara (MU3-c). */
export const CUANTIA_VERTICAL = 0.002;
export const PARTE_MINIMA_CARA = 0.4;
export const CUANTIA_VERTICAL_MAXIMA = 0.04;
/** §9.6.4: por encima de esto la vertical comprimida pide atado transversal. */
export const CUANTIA_ATADO = 0.02;
export const cuantiaHorizontal = (fyk: number): number => (fyk <= 400 ? 0.004 : 0.0032);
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

/** Lo que hay que aumentar si una fila falla: una armadura base, un refuerzo, o nada (la sección). */
export type GrupoMuro = `base:${DireccionMuro}:${CaraMuro}` | `refuerzo:${number}` | "seccion";

export interface FilaMuro {
  /** `<dirección>-<cara>/<comprobación>`, `<dirección>/<comprobación>` o `machon/<id>/cortante`. */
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
interface Cara {
  As: number;
  diametro: number;
  refuerzos: number[];
}

function caraEn(a: ArmadoMuro, d: DireccionMuro, c: CaraMuro, e: Pick<EstacionMuro, "s" | "z">): Cara {
  const base = a[d][c];
  let As = areaBarrasMuro(base);
  let diametro = base.diametro;
  const refuerzos: number[] = [];
  (a.refuerzos ?? []).forEach((r, i) => {
    if (r.direccion !== d || r.cara !== c || !cubre(r, e.s, e.z)) return;
    As += areaBarrasMuro(r.barras);
    diametro = Math.max(diametro, r.barras.diametro);
    refuerzos.push(i);
  });
  return { As, diametro, refuerzos };
}

const otra = (c: CaraMuro): CaraMuro => (c === "izquierda" ? "derecha" : "izquierda");
const AREA = (d: number) => (Math.PI * d * d) / 4;
const f1 = (x: number) => x.toFixed(1);
const f2 = (x: number) => x.toFixed(2);

function fila(id: string, descripcion: string, articulo: string, util: number, valor: string, limite: string): CheckRow {
  return { id, description: descripcion, valueStr: valor, limitStr: limite, utilization: util, status: toStatus(util), article: articulo };
}

/** Un grupo de estaciones con la misma sección para la flexión de una cara. */
interface Grupo {
  direccion: DireccionMuro;
  cara: CaraMuro;
  tension: Cara;
  comp: Cara;
  estaciones: { franja: string; e: EstacionMuro }[];
}

export function comprobarMuro(d: DemandasMuro, a: ArmadoMuroObra): ComprobacionMuro {
  const filas: FilaMuro[] = [];
  const pendientes: { motivo: string }[] = [];
  let llamadas = 0;
  const t = d.espesor * 1000;
  const mat = d.material;
  if (mat.tipo !== "hormigon") {
    pendientes.push({ motivo: `El muro ${d.muro} no es de hormigón (${mat.id}): sólo se comprueban los muros de hormigón armado.` });
    return { muro: d.muro, filas, aprovechamiento: 0, pendientes, cumple: false, llamadas, sinEstaciones: [] };
  }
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
  const r = a.recubrimiento;
  /** Recubrimiento de la dirección hasta su barra en la cara: la horizontal por fuera (MU3-a). */
  const cerco = (dir: DireccionMuro, c: CaraMuro) => (dir === "vertical" ? a.horizontal[c].diametro : 0);
  const canto = (dir: DireccionMuro, c: CaraMuro, diametro: number) => t - r - cerco(dir, c) - diametro / 2;

  // Los grupos de la flexión: por dirección, cara que tracciona y la armadura de las dos caras
  const grupos = new Map<string, Grupo>();
  const usados = new Set<number>();
  for (const fr of d.franjas) {
    const dir = fr.franja.direccion;
    for (const e of fr.estaciones) {
      for (const c of CARAS_MURO) {
        const tension = caraEn(a, dir, c, e);
        const comp = caraEn(a, dir, otra(c), e);
        for (const i of [...tension.refuerzos, ...comp.refuerzos]) usados.add(i);
        const clave = `${dir}|${c}|${tension.refuerzos.join(",")}|${comp.refuerzos.join(",")}`;
        let g = grupos.get(clave);
        if (!g) grupos.set(clave, (g = { direccion: dir, cara: c, tension, comp, estaciones: [] }));
        g.estaciones.push({ franja: fr.franja.id, e });
      }
    }
  }
  const sinEstaciones = (a.refuerzos ?? []).map((_, i) => i).filter((i) => !usados.has(i));

  /** MRd(N) de un grupo (con N > 0 compresión, kN por metro), guardado por N. */
  const capacidades = new Map<Grupo, Map<number, CapacidadFranja>>();
  const capacidad = (g: Grupo, N: number) => {
    let m = capacidades.get(g);
    if (!m) capacidades.set(g, (m = new Map()));
    let c = m.get(N);
    if (!c) {
      llamadas++;
      const [dt, dc] = [g.tension.diametro, g.comp.diametro];
      // Las áreas, con la tabulada de su mayor diámetro (la de `beamMNCapacity`)
      const As = (x: Cara) => (x.As / AREA(x.diametro)) * getBarArea(x.diametro);
      c = capacidadFranja({ b: 1000, h: t, fck, fyk: a.fyk, yComp: r + cerco(g.direccion, otra(g.cara)) + dc / 2, AsComp: As(g.comp), yTens: t - r - cerco(g.direccion, g.cara) - dt / 2, AsTens: As(g.tension) }, N);
      m.set(N, c);
    }
    return c;
  };
  const eta = (g: Grupo, m: number, N: number, Md = m) => {
    const c = capacidad(g, N);
    if (c.mode !== "ok" || !(c.MRd > 0)) return { util: Infinity, MRd: 0, modo: c.mode };
    return { util: Md / c.MRd, MRd: c.MRd, modo: c.mode };
  };
  const grupoDe = (g: Grupo): GrupoMuro => (g.tension.refuerzos.length ? `refuerzo:${g.tension.refuerzos[g.tension.refuerzos.length - 1]!}` : `base:${g.direccion}:${g.cara}`);
  const textoCara = (g: Grupo) => `${textoBarrasMuro(a[g.direccion][g.cara])}${g.tension.refuerzos.map((i) => ` + R${i + 1} ${textoBarrasMuro(a.refuerzos![i]!.barras)}`).join("")}`;

  // ─── Flexocompresión (o flexotracción) de cada grupo ───────────────────────────────────────
  for (const g of grupos.values()) {
    let peor: { util: number; MRd: number; modo: string; p: PuntoMN; franja: string; e: EstacionMuro } | null = null;
    for (const { franja, e } of g.estaciones)
      for (const p of e[g.cara]) {
        if (!(p.m > 1e-9) && p.n > -1e-9 && p.n < 1e-9) continue;
        const x = eta(g, p.m, -p.n);
        if (!peor || x.util > peor.util) peor = { ...x, p, franja, e };
      }
    if (!peor) continue;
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
      fila: fila(`${g.direccion}-${g.cara}/flexion`, `${que}, cara ${g.cara}`, art, peor.util, valor, Number.isFinite(peor.util) ? `MRd = ${f1(peor.MRd)} kN·m/m` : "—"),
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
        let peor: { util: number; MRd: number; Md: number; N: number; p: PuntoMN; e: EstacionMuro; g: Grupo; e2: number; lim: number } | null = null;
        for (const e of fr.estaciones) {
          if (e.planta !== pl.planta) continue;
          for (const c of CARAS_MURO) {
            const tension = caraEn(a, "vertical", c, e);
            const comp = caraEn(a, "vertical", otra(c), e);
            const g = grupos.get(`vertical|${c}|${tension.refuerzos.join(",")}|${comp.refuerzos.join(",")}`)!;
            const dUtil = canto("vertical", c, tension.diametro);
            for (const p of e[c]) {
              const N = -p.n;
              if (!(N > 1e-6)) continue;
              const nAx = (N * 1000) / (1000 * t * hormigon.fcd);
              const lim = Math.min((20 * 0.7 * 1.1 * 0.7) / Math.sqrt(Math.max(nAx, 1e-9)), 25);
              const Kphi = Math.max(1, 1 + (0.35 + fck / 200 - lambda / 150) * a.phiEf);
              const e2 = lambda > lim ? ((Kphi * fyd) / (ES * 0.45 * dUtil)) * (Lk * Lk) / 10 : 0;
              const e1 = Math.max((p.m * 1000) / N, Math.max(t / 30, 20));
              const Md = (N * (e1 + Lk / 400 + e2)) / 1000;
              const x = eta(g, Md, N);
              if (!peor || x.util > peor.util) peor = { util: x.util, MRd: x.MRd, Md, N, p, e, g, e2, lim };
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
          fila: fila(id, `Pandeo entre forjados (${pl.planta}), cara ${peor.g.cara}`, "CE A19 §5.8.8", peor.util, valor, Number.isFinite(peor.util) ? `MRd = ${f1(peor.MRd)} kN·m/m` : "—"),
        });
        if (lambda > 100) pendientes.push({ motivo: `La esbeltez de ${fr.franja.id} en ${pl.planta} es ${f1(lambda)} (> 100): el método de la curvatura nominal no vale.` });
      }
    }

  // ─── Cortante fuera del plano (VRd,c sin cercos) ───────────────────────────────────────────
  {
    const porSeccion = new Map<string, { util: number; v: number; VRdc: number; franja: string; e: EstacionMuro; dir: DireccionMuro; c: CaraMuro; cara: Cara }>();
    for (const fr of d.franjas) {
      const dir = fr.franja.direccion;
      for (const e of fr.estaciones) {
        if (!(e.v > 1e-9)) continue;
        const c: CaraMuro = e.mDerecha > e.mIzquierda ? "derecha" : "izquierda";
        const cara = caraEn(a, dir, c, e);
        const dd = canto(dir, c, cara.diametro);
        const sigmaCp = e.nTraccion > 0 ? -e.nTraccion / t : 0;
        const s = calcRcShear({ b: 1000, d: dd, fck, fcd: hormigon.fcd, fyd, As: cara.As, Asw: 0, hasStirrups: false, sigmaCp });
        const util = s.VRdc > 0 ? e.v / s.VRdc : Infinity;
        const clave = `${dir}|${c}|${cara.refuerzos.join(",")}`;
        const x = porSeccion.get(clave);
        if (!x || util > x.util) porSeccion.set(clave, { util, v: e.v, VRdc: s.VRdc, franja: fr.franja.id, e, dir, c, cara });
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
        fila: fila(id, "Cortante fuera del plano", "CE A19 §6.2.2", x.util, `VEd = ${f1(x.v)} kN/m`, `VRd,c = ${f1(x.VRdc)} kN/m`),
      });
    }
  }

  // ─── Fisuración (ELS cuasipermanente) ──────────────────────────────────────────────────────
  if (d.sinELS) pendientes.push({ motivo: `No hay combinaciones de ELS cuasipermanente (casos sin acción): la fisuración de ${d.muro} no se comprueba.` });
  else {
    const lim = wkMax[a.exposicion] ?? 0.3;
    for (const g of grupos.values()) {
      let peor: { wk: number; Ms: number; franja: string; e: EstacionMuro } | null = null;
      const dd = canto(g.direccion, g.cara, g.tension.diametro);
      for (const { franja, e } of g.estaciones) {
        const m = g.cara === "izquierda" ? e.cpIzquierda : e.cpDerecha;
        // A3-17: con una tracción N en el centro de la sección, la fuerza del acero es
        // (M + N·(z − (d − t/2)))/z; como el módulo sólo recibe un momento, se le da M + N·t/2, que con
        // z < d la acota por arriba (antes, M + N·(d − t/2): del 6 al 25 % baja). Y con sólo tracción
        // (M ≈ 0) también hay fila
        const Ms = m + (e.nCp > 0 ? (e.nCp * (t / 2)) / 1000 : 0);
        if (!(Ms > 1e-6)) continue;
        const inp: SectionInputs = { b: 1000, h: t, cover: r, stirrupDiam: cerco(g.direccion, g.cara), stirrupLegs: 0, fck, fyk: a.fyk, exposureClass: a.exposicion, Md: 0, VEd: 0, Ms, nBars: g.tension.As / AREA(g.tension.diametro), barDiam: g.tension.diametro, nBarsComp: 0, barDiamComp: 0, stirrupSpacing: 0, bondClass: "good" };
        const wk = fisuracionRC(inp, g.tension.As, dd).wk;
        if (!peor || wk > peor.wk) peor = { wk, Ms, franja, e };
      }
      if (!peor) continue;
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
        fila: fila(id, `Fisuración, cara ${g.cara}`, "CE A19 §7.3", util, `wk = ${peor.wk.toFixed(3)} mm (Ms = ${f1(peor.Ms)} kN·m/m)`, `wmáx = ${lim} mm (${a.exposicion})`),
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
      const minH = Math.max((cuantiaHorizontal(a.fyk) / 2) * Ac, 0.25 * As);
      regla(`horizontal-${c}/as-min`, `Armadura horizontal mínima de la cara ${c}`, "CE A19 §9.6.3", minH / Ah, `As = ${Ah.toFixed(0)} mm²/m`, `máx(${(cuantiaHorizontal(a.fyk) * 500).toFixed(1)} ‰ · Ac; 25 % de la vertical) = ${minH.toFixed(0)} mm²/m`, `base:horizontal:${c}`, "horizontal", c);
      regla(`horizontal-${c}/separacion`, `Separación de la horizontal, cara ${c}`, "CE A19 §9.6.3(2)", a.horizontal[c].separacion / 400, `s = ${a.horizontal[c].separacion} mm`, "≤ 400 mm", `base:horizontal:${c}`, "horizontal", c);
    }
    // La máxima y el atado, con la mayor vertical de las estaciones (base y refuerzos)
    let vMax = vi + vd;
    for (const fr of d.franjas) if (fr.franja.direccion === "vertical") for (const e of fr.estaciones) vMax = Math.max(vMax, caraEn(a, "vertical", "izquierda", e).As + caraEn(a, "vertical", "derecha", e).As);
    const filaMax = (CUANTIA_VERTICAL_MAXIMA * Ac) / vMax;
    filas.push({ id: "vertical/as-max", direccion: "vertical", descripcion: "Armadura vertical máxima", articulo: "CE A19 §9.6.2(1)", aprovechamiento: vMax / (CUANTIA_VERTICAL_MAXIMA * Ac), estado: toStatus(vMax / (CUANTIA_VERTICAL_MAXIMA * Ac)), refuerzos: [], grupo: "seccion", fila: fila("vertical/as-max", "Armadura vertical máxima", "CE A19 §9.6.2(1)", 1 / filaMax, `As = ${vMax.toFixed(0)} mm²/m`, `4 % · Ac = ${(CUANTIA_VERTICAL_MAXIMA * Ac).toFixed(0)} mm²/m`) });
    if (vMax > CUANTIA_ATADO * Ac) pendientes.push({ motivo: `La vertical de ${d.muro} llega al ${((100 * vMax) / Ac).toFixed(1)} % de Ac (> 2 %): pide atado transversal (CE A19 §9.6.4), que no se comprueba.` });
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
      let peor: { util: number; v: number; VRd: number; comb: string } | null = null;
      for (const q of m.demandas) {
        const sigmaCp = (-q.n * 1000) / (t * L);
        const s = calcRcShear({ b: t, d: dd, fck, fcd: hormigon.fcd, fyd, As, Asw, hasStirrups: Asw > 0, sigmaCp });
        const VRd = q.v > s.VRdmax ? s.VRdmax : Math.max(s.VRdc, Math.min(s.VRds, s.VRdmax));
        const util = VRd > 0 ? q.v / VRd : Infinity;
        if (!peor || util > peor.util) peor = { util, v: q.v, VRd, comb: q.comb };
      }
      if (!peor) continue;
      const id = `machon/${m.id}/cortante`;
      filas.push({ id, direccion: "horizontal", descripcion: `Cortante en el plano del machón ${m.id} (${m.planta}, ${f2(m.largo)} m)`, articulo: "CE A19 §6.2", aprovechamiento: peor.util, estado: toStatus(peor.util), comb: peor.comb, refuerzos: [], grupo: `base:horizontal:${areaBarrasMuro(a.horizontal.izquierda) <= areaBarrasMuro(a.horizontal.derecha) ? "izquierda" : "derecha"}`, fila: fila(id, `Cortante en el plano del machón ${m.id}`, "CE A19 §6.2", peor.util, `VEd = ${f1(peor.v)} kN`, `VRd = ${f1(peor.VRd)} kN`) });
    }
  }

  const aprovechamiento = filas.reduce((x, f) => Math.max(x, f.aprovechamiento), 0);
  const cumple = !filas.some((f) => f.estado === "fail") && !pendientes.length;
  return { muro: d.muro, filas, aprovechamiento, pendientes, cumple, llamadas, sinEstaciones };
}
