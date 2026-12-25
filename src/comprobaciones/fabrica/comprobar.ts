/**
 * Fase FA, FA2 (`docs/fem3d/fabrica.md` §12): la comprobación de un muro de carga de fábrica de una hoja,
 * con el CTE DB SE-F (5.2) y, con el sismo del programa, los límites de la NCSE-02 (1.2.3 y 4.4).
 *
 * - **Compresión con excentricidad,** en ventanas de 1 m de cada machón (enteros los de menos), combinación a
 *   combinación: en la cabeza, a media altura y en el pie. NSd, el del modelo con todas las cargas.
 * - **La excentricidad es la de la norma y no la del modelo** (FA-b): cada forjado carga a t/4 del eje por su
 *   lado, así que M = 0,25·t·(Ni − Nj), con un lado con toda la carga y el otro sólo con la permanente si es
 *   peor (5.2.1(3)); todo ese momento baja por el muro de debajo, articulado en el pie (5.2.1(5) deja
 *   cualquier reparto en equilibrio), así que a media altura queda la mitad. e = M/N, con el N de las plantas
 *   de encima sin sobrecarga (5.2.3(3)). Donde pasaría de 0,4·t el muro
 *   reacciona por capacidad (5.2.1(8)): se queda en 0,4·t, con lo que resiste un quinto del espesor.
 * - **La altura de cálculo** (FA-c): la libre entre forjados que sujetan al muro; 0,75 veces con la entrega
 *   escrita que pide 5.2.4(5) y una excentricidad en cabeza menor que t/4; el doble sin nada que lo sujete
 *   arriba. Los muros transversales no se cuentan.
 * - **Cargas concentradas** (5.2.7): la tensión bajo cada viga, pilar o barra, más la que baja del muro de
 *   encima. En una losa, lo que entra en el ancho de la viga: por cada lado, en su entrega, y en total. La compresión repartida en su longitud eficaz es la de la ventana de 1 m, que es más corta.
 * - **Lo que no se sabe comprobar queda pendiente:** un muro que tira, el viento contra un muro de fachada
 *   (FA-f), el fuego. Los dinteles y los refuerzos que pide el sismo, como avisos.
 *
 * Con el sismo del programa cada esfuerzo va con su amplitud sin signo (VS-o): NSd con la que aprieta y la
 * excentricidad con la que descarga. N en kN/m (= N/mm), t en mm, fd en N/mm².
 */
import type { ApoyoConcentrado, MachonFabrica, NudoAxil, PlantaFabrica } from "../../compilador/cargasFabrica.ts";
import type { Consultas, Respuesta } from "../../compilador/consultas.ts";
import type { Material, Muro } from "../../compilador/fisico.ts";
import type { Diagnostico } from "../../motor/diagnosticos.ts";
import { fkFabrica, type PiezaFabrica } from "../../normas/cteFabrica.ts";
import {
  compresionFabrica,
  EXCENTRICIDAD_CAPACIDAD,
  esBloque,
  ESBELTEZ_MAXIMA_FABRICA,
  ESPESOR_MINIMO_FABRICA,
  excentricidadEjecucion,
  excentricidadFabrica,
  excentricidadMedia,
  factorConcentrada,
  factorFabrica,
  fdFabrica,
  fluenciaFabrica,
  gammaFabrica,
  type EjecucionFabrica,
} from "../../normas/cteFabricaCalculo.ts";
import { cotasPlantas } from "../../compilador/cotas.ts";
import { conjuntoCombinaciones } from "../../agente/combinaciones.ts";
import { estadoCapas } from "../capas.ts";
import { apuntar } from "../origenFila.ts";
import { SITUACIONES_ELU } from "../demandas/pilares.ts";
import { FABRICA_DEFECTO, type DatosFabricaMuro, type FabricaObra } from "./datos.ts";

/** Largo de las ventanas en que se reparte el axil, m. */
export const VENTANA_FABRICA = 1;
/** Por debajo de esta tracción no se dice que el muro tire, kN/m. */
export const TRACCION_FABRICA = 0.5;
/** Una pieza que deja menos que esto no es una carga concentrada, kN. */
const REACCION_MINIMA = 1;
/** Los gruesos que se prueban para decir cuál haría falta, mm. */
export const GRUESOS_FABRICA = [115, 140, 190, 240, 290, 365, 490] as const;

export interface FilaFabrica {
  /** `compresion/<machón>/<cabeza|centro|pie>`, `esbeltez/<machón>`, `espesor`, `apoyo/<pieza>@<planta>/<tension|excentricidad>` o `sismo/<regla>`. */
  id: string;
  descripcion: string;
  articulo: string;
  aprovechamiento: number;
  estado: "ok" | "fail" | "neutral";
  valor?: string;
  limite?: string;
  /** El machón y el centro de la ventana, m a lo largo del muro. */
  franja?: string;
  l?: number;
  comb?: string;
}

/** JU5: con qué se ha sacado una fila (`../justificar/fabrica.ts`). mm, kN y N/mm². */
export type OrigenFabrica =
  | {
      que: "compresion";
      donde: "cabeza" | "centro" | "pie";
      t: number;
      h: number;
      libre: boolean;
      hd: number;
      fk: number;
      gamma: number;
      extraordinaria: boolean;
      ejecucion: EjecucionFabrica;
      pieza: PiezaFabrica;
      /** m². */
      area: number;
      /** N, la que acompaña a la excentricidad y lo que carga de más un lado, kN/m. */
      N: number;
      Ne: number;
      Nc: number;
      D: number;
      /** Lo que se remete la tabica del forjado, y si cuenta en el pie. */
      a: number;
      conBase: boolean;
      e: number;
      factor: number;
      NRd: number;
      /** La compresión de la sección, por caso base. */
      porCaso: Float64Array;
    }
  | { que: "esbeltez"; t: number; h: number; libre: boolean; hd: number }
  | { que: "espesor"; t: number; minimo: number; motivo: string; articulo: string }
  | { que: "tension"; objeto: string; t: number; ancho: number; entrega: number; R: number; largo: number; encima: number; fk: number; gamma: number; area: number; xi: number; sigma: number; limite: number; porCaso: Float64Array }
  | { que: "excentricidad"; t: number; entrega: number }
  | { que: "limite"; valor: number; limite: number; unidad: string; queValor: string; articulo: string; alReves?: true };

/** Con qué se ha comprobado, para enseñarlo. */
export interface HipotesisFabrica {
  /** fk, N/mm². */
  fk: number;
  gamma: number;
  gammaExtraordinaria: number;
  control: string;
  ejecucion: string;
  /** El control o la ejecución no están escritos en la obra. */
  porDefecto: boolean;
  /** Entrega escrita, mm. */
  entrega?: number;
}

/** La sección que manda, para dibujarla: su machón, su excentricidad y su bloque comprimido. */
export interface SeccionFabrica {
  machon: string;
  donde: "cabeza" | "centro" | "pie";
  /** Compresión, kN/m; excentricidad total, mm; factor Φ; altura de cálculo y espesor, mm. */
  N: number;
  e: number;
  factor: number;
  hd: number;
  t: number;
}

export interface ComprobacionFabrica {
  muro: string;
  filas: FilaFabrica[];
  cumple: boolean;
  aprovechamiento: number;
  pendientes: { motivo: string }[];
  hipotesis: HipotesisFabrica;
  seccion?: SeccionFabrica;
  /** Qué haría falta si falla a compresión: la fk con este grueso y el grueso con esta fk (null si ninguno de los corrientes basta). */
  harianFalta?: { fk: number; espesor: number | null };
  combinaciones: number;
  ventanas: number;
  diagnosticos: Diagnostico[];
}

const n0 = (x: number) => String(Math.round(x));
const n1 = (x: number) => x.toFixed(1).replace(".", ",");
const n2 = (x: number) => x.toFixed(2).replace(".", ",");

/** Una ventana en una combinación, sin el grueso del muro: N en kN/m. */
interface Punto {
  comb: string;
  extraordinaria: boolean;
  /** Compresión en la cabeza, a media altura y en el pie. */
  N: [number, number, number];
  /** La que acompaña a la excentricidad, en la cabeza y a media altura. */
  Ne: [number, number];
  /** Lo que carga de más un lado, kN/m: M = D·(t + a)/4. */
  D: number;
}

interface Ventana {
  machon: MachonFabrica;
  s: number;
  puntos: Punto[];
  /** [cabeza, pie, izquierda, derecha, centrado] por caso base, kN/m. */
  porCaso: Float64Array;
}

/** Lo que cada machón tiene de altura: la libre y si está sujeto arriba. */
interface Altura {
  /** mm. */
  h: number;
  libre: boolean;
  /** El forjado de su cabeza es de hormigón. */
  deHormigon: boolean;
  /** Le llega forjado por un solo lado: la tabica remetida cuenta. */
  unLado: boolean;
}

/** Σ de una sección en una ventana [a, b], por caso base y por metro. */
function enVentana(nudos: readonly NudoAxil[], a: number, b: number, nb: number): Float64Array {
  const r = new Float64Array(nb);
  for (const x of nudos) {
    const largo = x.b - x.a;
    const dentro = Math.min(b, x.b) - Math.max(a, x.a);
    if (!(largo > 0) || dentro <= 0) continue;
    const f = dentro / largo / (b - a);
    for (let k = 0; k < nb; k++) r[k]! += f * x.N[k]!;
  }
  return r;
}

/** Las ventanas de un machón: de `VENTANA_FABRICA` desde cada trozo, y la última hasta su extremo. */
export function ventanasDe(m: Pick<MachonFabrica, "desde" | "hasta" | "base">): [number, number][] {
  const L = m.hasta - m.desde;
  if (L <= VENTANA_FABRICA + 1e-6) return [[m.desde, m.hasta]];
  const inicios = [...new Set([m.desde, ...m.base.map((x) => x.a), m.hasta - VENTANA_FABRICA].filter((a) => a + VENTANA_FABRICA <= m.hasta + 1e-9).map((a) => Math.round(a * 1e9) / 1e9))].sort((x, y) => x - y);
  return inicios.map((a) => [a, a + VENTANA_FABRICA]);
}

export function comprobarFabrica(q: Consultas, muro: Muro, material: Extract<Material, { tipo: "fabrica" }>, obra: FabricaObra | undefined, datos: DatosFabricaMuro | undefined): Respuesta<ComprobacionFabrica> {
  const elu = conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: [...SITUACIONES_ELU] });
  if (!elu.valido) return elu;
  const cr = q.cargasFabrica(muro.id);
  if (!cr.valido) return cr;
  const su = q.nudosSujetosMuro(muro.id);
  if (!su.valido) return su;
  const c = cr.valor;
  const t = muro.espesor * 1000;
  const fk = fkFabrica(material)!;
  const control = obra?.control ?? FABRICA_DEFECTO.control;
  const ejecucion = obra?.ejecucion ?? FABRICA_DEFECTO.ejecucion;
  const hipotesis: HipotesisFabrica = {
    fk,
    gamma: gammaFabrica(control, ejecucion),
    gammaExtraordinaria: gammaFabrica(control, ejecucion, true),
    control,
    ejecucion,
    porDefecto: !obra?.control || !obra.ejecucion,
    ...(datos?.entrega !== undefined ? { entrega: datos.entrega } : {}),
  };
  const filas: FilaFabrica[] = [];
  const pendientes: { motivo: string }[] = [];
  const diagnosticos: Diagnostico[] = [...elu.diagnosticos];
  const fila = (f: Omit<FilaFabrica, "estado">, o: OrigenFabrica) => {
    const x = { ...f, estado: estadoCapas(f.aprovechamiento) };
    apuntar(x, o);
    filas.push(x);
  };

  // La sobrecarga y la nieve, a cero: lo que baja de las plantas de encima al medir la excentricidad (5.2.3(3))
  const variable = q.fisico.casos.map((x) => x.accion?.tipo === "Q" || x.accion?.tipo === "S");
  const combinaciones = elu.valor.factores.map((f, k) => ({
    comb: elu.valor.nombres[k]!,
    f,
    sin: f.map((x, i) => (variable[i] ? 0 : x)),
    extraordinaria: elu.valor.situaciones?.[k] !== "ELU-PT",
  }));
  const nb = c.machones[0]?.base[0]?.N.length ?? c.apoyos[0]?.R.length ?? 0;

  // Las alturas, entre forjados que lo sujetan
  const base = c.plantas[0]?.z0 ?? 0;
  const sujeto = (m: MachonFabrica, z: number) => su.valor.some((x) => x.tramo === m.tramo && Math.abs(x.z - z) <= 0.05 && x.s >= m.desde - 0.05 && x.s <= m.hasta + 0.05);
  const altura = (m: MachonFabrica): Altura => {
    const k = c.plantas.findIndex((p) => p.planta === m.planta);
    let [i, j] = [k, k];
    while (i > 0 && !sujeto(m, c.plantas[i]!.z0)) i--;
    while (j < c.plantas.length - 1 && !sujeto(m, c.plantas[j]!.z1)) j++;
    const libre = !sujeto(m, c.plantas[j]!.z1);
    const arriba = c.plantas[j]!;
    const [izq, der] = arriba.lados[m.tramo]!;
    return { h: 1000 * (arriba.z1 - c.plantas[i]!.z0 - (libre ? 0 : arriba.canto)), libre, deHormigon: arriba.deHormigon, unLado: izq !== der };
  };

  const plantaDe = new Map<string, PlantaFabrica>(c.plantas.map((p) => [p.planta, p]));
  const ventanas: Ventana[] = [];
  const tira = new Set<string>();
  for (const m of c.machones) {
    const forjado = plantaDe.get(m.planta)!.forjado[m.tramo]!.filter((x) => x.s >= m.desde - 1e-6 && x.s <= m.hasta + 1e-6);
    // Lo del forjado, con los trozos de sus nudos en el machón
    const trozos = forjado.map((x, j): [number, number] => [j ? (forjado[j - 1]!.s + x.s) / 2 : m.desde, j < forjado.length - 1 ? (x.s + forjado[j + 1]!.s) / 2 : m.hasta]);
    for (const [a, b] of ventanasDe(m)) {
      const [Nc, Np] = [enVentana(m.cabeza, a, b, nb), enVentana(m.base, a, b, nb)];
      const F = [0, 1, 2, 3].map((lado) => enVentana(forjado.map((x, j) => ({ s: x.s, a: trozos[j]![0], b: trozos[j]![1], N: Float64Array.from({ length: nb }, (_, k) => x.F[4 * k + lado]!) })), a, b, nb));
      // [cabeza, pie, izquierda, derecha, centrado] por caso base
      const v = new Float64Array(5 * nb);
      for (let k = 0; k < nb; k++) v.set([Nc[k]!, Np[k]!, F[0]![k]!, F[1]![k]!, F[2]![k]! + F[3]![k]!], 5 * k);
      const logico = q.sup.porLogico(v, 5);
      const puntos: Punto[] = [];
      for (const x of combinaciones) {
        const [T, G] = [q.sup.partirLogico(logico, 5, x.f), q.sup.partirLogico(logico, 5, x.sin)];
        const mas = (p: typeof T, i: number) => p.estatica[i]! + p.sismo[i]!;
        const menos = (p: typeof T, i: number) => p.estatica[i]! - p.sismo[i]!;
        const [cabeza, pie] = [mas(T, 0), mas(T, 1)];
        if (menos(T, 0) < -TRACCION_FABRICA || menos(T, 1) < -TRACCION_FABRICA) tira.add(m.id);
        // Lo que baja de encima, sin sobrecarga, y el peso de media planta
        const encima = menos(G, 0) - mas(G, 2) - mas(G, 3) - mas(G, 4);
        const medio = Math.max(0, (G.estatica[1]! - G.estatica[0]!) / 2);
        for (const [i, j] of [[2, 3], [3, 2]] as const) {
          const D = Math.max(Math.abs(mas(T, i) - menos(G, j)), Math.abs(menos(T, i) - mas(G, j)));
          const Ne = Math.max(0, encima) + menos(T, i) + menos(G, j) + menos(T, 4);
          puntos.push({ comb: x.comb, extraordinaria: x.extraordinaria, N: [cabeza, (cabeza + pie) / 2, pie], Ne: [Ne, Ne + medio], D });
        }
      }
      ventanas.push({ machon: m, s: (a + b) / 2, puntos, porCaso: v });
    }
  }

  const alturas = new Map(c.machones.map((m) => [m.id, altura(m)]));
  interface Peor {
    u: number;
    N: number;
    NRd: number;
    e: number;
    factor: number;
    hd: number;
    s: number;
    comb: string;
    de?: { v: Ventana; p: Punto; gamma: number; area: number; a: number; conBase: boolean };
  }
  /** Las tres secciones de un machón con un grueso dado, y su mayor altura de cálculo. */
  const machonCon = (m: MachonFabrica, grueso: number): { peor: Record<"cabeza" | "centro" | "pie", Peor>; hd: number } => {
    const al = alturas.get(m.id)!;
    const area = (m.hasta - m.desde) * (grueso / 1000);
    const entrega = datos?.entrega === undefined ? undefined : (datos.entrega / t) * grueso;
    const a = al.unLado && entrega !== undefined ? grueso - entrega : 0;
    const reducible = entrega !== undefined && al.deHormigon && !al.libre && entrega >= Math.max((2 * grueso) / 3, 85) - 1e-6;
    const conBase = m.z0 > base + 1e-6;
    const vacio = (): Peor => ({ u: -1, N: 0, NRd: 0, e: 0, factor: 1, hd: al.h, s: 0, comb: "" });
    const peor = { cabeza: vacio(), centro: vacio(), pie: vacio() };
    let hdMax = 0;
    for (const v of ventanas) {
      if (v.machon !== m) continue;
      for (const p of v.puntos) {
        const gamma = p.extraordinaria ? hipotesis.gammaExtraordinaria : hipotesis.gamma;
        const fd = fdFabrica(fk, gamma, area);
        const M = Math.min((p.D * (grueso + a)) / 4, EXCENTRICIDAD_CAPACIDAD * grueso * Math.max(0, p.Ne[0]));
        const cabeza = (m: number, ea: number) => Math.min(excentricidadFabrica(m, ea, grueso), EXCENTRICIDAD_CAPACIDAD * grueso);
        const rel = (momento: number, N: number) => (momento <= 1e-9 ? 0 : N > 1e-9 ? momento / N : Infinity);
        const entera = al.libre ? 2 * al.h : al.h;
        const eEntera = cabeza(rel(M, p.Ne[0]), excentricidadEjecucion(ejecucion, entera, al.libre));
        const hd = reducible && eEntera < grueso / 4 ? 0.75 * al.h : entera;
        hdMax = Math.max(hdMax, hd);
        const ea = excentricidadEjecucion(ejecucion, hd, al.libre);
        const probar = (donde: "cabeza" | "centro" | "pie", N: number, e: number, remetido = 0) => {
          const factor = factorFabrica(e, grueso, remetido);
          const NRd = compresionFabrica(factor, grueso, fd);
          const u = N <= 1e-9 ? 0 : NRd > 0 ? N / NRd : Infinity;
          if (u > peor[donde].u) peor[donde] = { u, N, NRd, e, factor, hd, s: v.s, comb: p.comb, de: { v, p, gamma, area, a, conBase } };
        };
        probar("cabeza", p.N[0], cabeza(rel(M, p.Ne[0]), ea));
        probar("centro", p.N[1], excentricidadMedia(excentricidadFabrica(rel(M / 2, p.Ne[1]), ea, grueso), grueso, hd, fluenciaFabrica(material.pieza)));
        probar("pie", p.N[2], excentricidadFabrica(0, ea, grueso), conBase ? a : 0);
      }
    }
    return { peor, hd: hdMax || (al.libre ? 2 * al.h : al.h) };
  };

  const NOMBRE = { cabeza: "Compresión en la cabeza", centro: "Compresión a media altura", pie: "Compresión en el pie" } as const;
  const origenCompresion = (m: MachonFabrica, donde: "cabeza" | "centro" | "pie", p: Peor): OrigenFabrica => {
    const [al, { v, p: q0, gamma, area, a, conBase }] = [alturas.get(m.id)!, p.de!];
    const porCaso = Float64Array.from({ length: nb }, (_, k) => (donde === "cabeza" ? v.porCaso[5 * k]! : donde === "pie" ? v.porCaso[5 * k + 1]! : (v.porCaso[5 * k]! + v.porCaso[5 * k + 1]!) / 2));
    return { que: "compresion", donde, t, h: al.h, libre: al.libre, hd: p.hd, fk, gamma, extraordinaria: q0.extraordinaria, ejecucion, pieza: material.pieza, area, N: p.N, Ne: donde === "centro" ? q0.Ne[1] : q0.Ne[0], Nc: q0.Ne[0], D: q0.D, a, conBase, e: p.e, factor: p.factor, NRd: p.NRd, porCaso };
  };
  let [uCompresion, seccion] = [0, undefined as SeccionFabrica | undefined];
  let uSeccion = -1;
  for (const m of c.machones) {
    const { peor, hd } = machonCon(m, t);
    for (const donde of ["cabeza", "centro", "pie"] as const) {
      const p = peor[donde];
      if (p.u < 0) continue;
      fila({ id: `compresion/${m.id}/${donde}`, descripcion: `${NOMBRE[donde]} (${m.planta})`, articulo: "DB SE-F 5.2.2 y 5.2.3", aprovechamiento: p.u, valor: `${n1(p.N)} kN/m, con e = ${n0(p.e)} mm`, limite: `${n1(p.NRd)} kN/m (Φ = ${n2(p.factor)})`, franja: m.id, l: p.s, comb: p.comb }, origenCompresion(m, donde, p));
      uCompresion = Math.max(uCompresion, p.u);
      if (p.u > uSeccion) [uSeccion, seccion] = [p.u, { machon: m.id, donde, N: p.N, e: p.e, factor: p.factor, hd: p.hd, t }];
    }
    fila({ id: `esbeltez/${m.id}`, descripcion: `Esbeltez (${m.planta})`, articulo: "DB SE-F 5.2.6", aprovechamiento: hd / t / ESBELTEZ_MAXIMA_FABRICA, valor: `${n1(hd / t)} (hd = ${n2(hd / 1000)} m)`, limite: String(ESBELTEZ_MAXIMA_FABRICA), franja: m.id }, { que: "esbeltez", t, h: alturas.get(m.id)!.h, libre: alturas.get(m.id)!.libre, hd });
  }
  fila({ id: "espesor", descripcion: "Espesor mínimo de un muro de carga", articulo: "DB SE-F 5.2.1(10)", aprovechamiento: ESPESOR_MINIMO_FABRICA / t, valor: `${n0(t)} mm`, limite: `${ESPESOR_MINIMO_FABRICA} mm` }, { que: "espesor", t, minimo: ESPESOR_MINIMO_FABRICA, motivo: "Un muro de carga, por fino que sea lo que aguanta", articulo: "DB SE-F 5.2.1(10)" });

  // Lo que apoya en un punto
  const junto = new Map<string, number>();
  for (const x of c.apoyos) {
    const m = c.machones.find((y) => y.planta === x.planta && y.tramo === x.tramo && x.s >= y.desde - 0.05 && x.s <= y.hasta + 0.05);
    const { u, comb, sigma, limite, entrega, ancho, ...suya } = concentrada(x, m);
    if (comb === "") continue;
    const repetido = junto.get(`${x.objeto}@${x.planta}`) ?? 0;
    junto.set(`${x.objeto}@${x.planta}`, repetido + 1);
    const id = `apoyo/${x.objeto}@${x.planta}${repetido ? `#${repetido + 1}` : ""}`;
    if (!(ancho > 0)) {
      pendientes.push({ motivo: `No se comprueba el apoyo de ${x.objeto} en ${muro.id} (${x.planta}): su sección no tiene un ancho conocido.` });
      continue;
    }
    fila({ id: `${id}/tension`, descripcion: `Tensión bajo el apoyo de ${x.objeto} (${x.planta}), de ${n0(ancho)} × ${n0(entrega)} mm`, articulo: "DB SE-F 5.2.7", aprovechamiento: u, valor: `${n2(sigma)} N/mm²`, limite: `${n2(limite)} N/mm²`, ...(m ? { franja: m.id } : {}), l: x.s, comb }, { que: "tension", objeto: x.objeto, t, ancho, entrega, sigma, limite, fk, ...suya });
    if (!x.pasa && x.tipo !== "pilar") fila({ id: `${id}/excentricidad`, descripcion: `Excentricidad del apoyo de ${x.objeto} (${x.planta})`, articulo: "DB SE-F 5.2.7(3)", aprovechamiento: (t - entrega) / 2 / (t / 4), valor: `${n0((t - entrega) / 2)} mm`, limite: `${n0(t / 4)} mm (t/4)`, ...(m ? { franja: m.id } : {}), l: x.s }, { que: "excentricidad", t, entrega });
  }
  function concentrada(x: ApoyoConcentrado, m: MachonFabrica | undefined) {
    const ancho = 1000 * x.ancho;
    const entrega = x.tipo === "pilar" ? Math.min(t, 1000 * (x.fondo ?? 0)) : x.pasa ? t : Math.min(t, datos?.entrega ?? t / 2);
    const suyo = m && forjadoEn(m, x.s);
    // Lo que entra por cada lado, en su entrega; y el total, en todo el espesor si el forjado sigue al otro lado
    const p = m && plantaDe.get(m.planta)!;
    const sigue = x.pasa || !!p?.lados[x.tramo]!.every(Boolean);
    const v = new Float64Array(4 * nb);
    for (let k = 0; k < nb; k++) v.set([x.R[k]!, suyo ? suyo[k]! : 0, x.porLado?.[0][k] ?? 0, x.porLado?.[1][k] ?? 0], 4 * k);
    const logico = q.sup.porLogico(v, 4);
    const al = m && alturas.get(m.id)!;
    const xi = m ? factorConcentrada(material.pieza, 1000 * Math.min(x.s - m.desde, m.hasta - x.s) - ancho / 2, al!.h) : 1;
    const area = m ? (m.hasta - m.desde) * muro.espesor : Infinity;
    let r = { u: 0, comb: "", sigma: 0, limite: 0, entrega, ancho, R: 0, largo: 0, encima: 0, gamma: 0, area, xi, porCaso: new Float64Array() };
    for (const y of combinaciones) {
      const z = q.sup.partirLogico(logico, 4, y.f);
      const mas = (i: number) => z.estatica[i]! + z.sismo[i]!;
      if (Math.max(mas(0), mas(2), mas(3)) <= REACCION_MINIMA) continue;
      const largos = [sigue && x.tipo !== "pilar" ? t : entrega, entrega, entrega];
      const R = Math.max(mas(0) / largos[0]!, mas(2) / entrega, mas(3) / entrega);
      const sigma = (1000 * R) / ancho + Math.max(0, mas(1)) / t;
      const gamma = y.extraordinaria ? hipotesis.gammaExtraordinaria : hipotesis.gamma;
      const limite = xi * fdFabrica(fk, gamma, area);
      if (sigma / limite > r.u) {
        const i = [mas(0) / largos[0]!, mas(2) / entrega, mas(3) / entrega].indexOf(R);
        const j = [0, 2, 3][i]!;
        r = { u: sigma / limite, comb: y.comb, sigma, limite, entrega, ancho, R: mas(j), largo: largos[i]!, encima: Math.max(0, mas(1)), gamma, area, xi, porCaso: Float64Array.from({ length: nb }, (_, k) => v[4 * k + j]!) };
      }
    }
    return r;
  }
  /** Lo que baja del muro de encima junto a s, kN/m por caso base: el pie del machón de la planta de encima. */
  function forjadoEn(m: MachonFabrica, s: number): Float64Array | undefined {
    const k = c.plantas.findIndex((p) => p.planta === m.planta);
    const arriba = c.plantas[k + 1];
    const e = arriba && c.machones.find((y) => y.planta === arriba.planta && y.tramo === m.tramo && s >= y.desde - 0.05 && s <= y.hasta + 0.05);
    if (!e) return undefined;
    const a = Math.max(e.desde, Math.min(s - VENTANA_FABRICA / 2, e.hasta - VENTANA_FABRICA));
    return enVentana(e.base, a, Math.min(e.hasta, a + VENTANA_FABRICA), nb);
  }

  // Lo que no se sabe comprobar
  if (tira.size) pendientes.push({ motivo: `En alguna combinación ${tira.size === 1 ? "tira el machón" : "tiran los machones"} ${[...tira].join(", ")}: la fábrica no resiste tracción y habría que atarla.` });
  const deFachada = c.plantas.some((p) => p.lados.some(([i, d]) => i !== d) || p.lados.every(([i, d]) => !i && !d));
  const exterior = deFachada && !datos?.interior;
  const conViento = q.fisico.casos.some((x) => x.accion?.tipo === "W");
  if (exterior && conViento)
    pendientes.push({ motivo: `A ${muro.id} le llega forjado por un solo lado: si da al exterior, falta comprobarlo con el viento que le empuja de cara, y el programa todavía no lo hace. Si da al interior (un hueco de escalera), dígalo en sus datos.` });
  // FA3: de extremo y sin entrega escrita, lo supuesto queda del lado inseguro si el forjado se retranquea para forrarlo
  if (datos?.entrega === undefined && c.plantas.some((p) => p.lados.some(([i, d]) => i !== d)))
    diagnosticos.push({
      codigo: "comprobacion/fabrica-entrega",
      severidad: "aviso",
      mensaje: `A ${muro.id} le llega forjado por un solo lado y no se ha dicho cuánto entra en él: se supone que lo cubre entero. Si se retranquea para forrar el canto con ladrillo, el muro va más descentrado y resiste menos: escriba la entrega.`,
      ids: [muro.id],
    });
  if (muro.huecos?.length)
    diagnosticos.push({ codigo: "comprobacion/fabrica-dinteles", severidad: "info", mensaje: `Los dinteles de los huecos de ${muro.id} no se comprueban: en el cálculo, el hueco lo salva el forjado o la viga que tiene encima.`, ids: [muro.id] });

  // Las reglas del sismo
  const sismo = q.sismoCalculado;
  if (sismo?.logicos.length) {
    const { ab, ac } = sismo.espectro.emplazamiento;
    const llega = (x: number, u: number) => x >= u - 1e-9;
    // Las plantas sobre la ±0,00 (una de escalón no es otra planta)
    const cotas = cotasPlantas(q.fisico.plantas);
    const alturasEdificio = q.fisico.plantas.filter((p, i) => p.tipo !== "escalon" && (cotas[i] ?? 0) > 1e-6).length;
    if (llega(ab, 0.08) || llega(ac, 0.08)) {
      const maximo = llega(ab, 0.12) || ac > 0.12 + 1e-9 ? 2 : 4;
      fila({ id: "sismo/alturas", descripcion: "Plantas de un edificio con muros de carga de fábrica", articulo: "NCSE-02 1.2.3 y 4.4.1", aprovechamiento: alturasEdificio / maximo, valor: String(alturasEdificio), limite: `${maximo} (ab = ${n2(ab)} g, ac = ${n2(ac)} g)` }, { que: "limite", valor: alturasEdificio, limite: maximo, unidad: "", queValor: "Plantas del edificio sobre la rasante", articulo: "NCSE-02 1.2.3 y 4.4.1" });
    }
    const alto = llega(ac, 0.12);
    const minimo = exterior ? (alto ? (esBloque(material.pieza) ? 180 : 240) : 140) : alto ? 140 : 120;
    fila({ id: "sismo/espesor", descripcion: `Espesor mínimo con sismo de un muro ${exterior ? "exterior" : "interior"}`, articulo: "NCSE-02 4.4.1", aprovechamiento: minimo / t, valor: `${n0(t)} mm`, limite: `${minimo} mm` }, { que: "espesor", t, minimo, motivo: `Con sismo, un muro ${exterior ? "exterior" : "interior"} de esta fábrica`, articulo: "NCSE-02 4.4.1" });
    if (llega(ac, 0.08)) {
      const h = Math.max(0, ...[...alturas.values()].map((x) => x.h));
      fila({ id: "sismo/altura", descripcion: "Altura de la planta con sismo", articulo: "NCSE-02 4.4.1", aprovechamiento: h / (20 * t), valor: `${n2(h / 1000)} m`, limite: `${n2((20 * t) / 1000)} m (20 veces el espesor)` }, { que: "limite", valor: h, limite: 20 * t, unidad: "mm", queValor: "Altura libre de la planta más alta; su límite, 20 veces el espesor", articulo: "NCSE-02 4.4.1" });
      diagnosticos.push({
        codigo: "comprobacion/fabrica-sismo-mixta",
        severidad: "aviso",
        mensaje: `Con ac = ${n2(ac)} g la NCSE-02 (art. 4.4.1) pide que todos los elementos portantes del edificio tengan la misma solución constructiva, y aquí ${muro.id} es de fábrica en un edificio de hormigón o de acero. Decida si cuenta como elemento portante del edificio. Tampoco se comprueba el empuje del sismo sobre el propio muro, de cara.`,
        ids: [muro.id],
      });
    }
    if (alto) {
      const largos = c.machones.flatMap((m) => {
        const tr = c.machones.filter((y) => y.tramo === m.tramo && y.planta === m.planta);
        if (tr.length === 1 && !(muro.huecos ?? []).length) return [];
        const [primero, ultimo] = [m === tr.reduce((a, b) => (b.desde < a.desde ? b : a)), m === tr.reduce((a, b) => (b.hasta > a.hasta ? b : a))];
        if (primero && ultimo && tr.length === 1) return [];
        return [{ m, L: 1000 * (m.hasta - m.desde), min: primero || ultimo ? 800 : 600 }];
      });
      const peor = largos.reduce<(typeof largos)[number] | null>((a, b) => (!a || b.min / b.L > a.min / a.L ? b : a), null);
      if (peor) fila({ id: "sismo/huecos", descripcion: peor.min === 800 ? "Distancia de un hueco a la esquina" : "Distancia entre huecos", articulo: "NCSE-02 4.4.2", aprovechamiento: peor.min / peor.L, valor: `${n0(peor.L)} mm`, limite: `${peor.min} mm`, franja: peor.m.id }, { que: "limite", valor: peor.L, limite: peor.min, unidad: "mm", queValor: "Largo del machón más corto", articulo: "NCSE-02 4.4.2", alReves: true });
      const h = Math.max(0, ...[...alturas.values()].map((x) => x.h));
      const cuadrado = (40 * t) ** 2 - h * h;
      if (cuadrado <= 0) fila({ id: "sismo/diagonal", descripcion: "Diagonal de un paño entre refuerzos", articulo: "NCSE-02 4.4.4", aprovechamiento: h / (40 * t), valor: `más de ${n2(h / 1000)} m`, limite: `${n2((40 * t) / 1000)} m (40 veces el espesor)` }, { que: "limite", valor: h, limite: 40 * t, unidad: "mm", queValor: "La altura sola ya pasa de lo que admite la diagonal del paño: 40 veces el espesor", articulo: "NCSE-02 4.4.4" });
      else
        diagnosticos.push({
          codigo: "comprobacion/fabrica-refuerzos",
          severidad: "aviso",
          mensaje: `Con ac = ${n2(ac)} g, ${muro.id} necesita refuerzos verticales y horizontales (NCSE-02 art. 4.4.4): los verticales, a menos de ${n2(Math.min(5000, Math.sqrt(cuadrado)) / 1000)} m, para que la diagonal de cada paño no llegue a 40 veces el espesor. El programa no los mira.`,
          ids: [muro.id],
        });
    }
  }

  if (hipotesis.porDefecto)
    diagnosticos.push({ codigo: "comprobacion/fabrica-control", severidad: "aviso", mensaje: `La fábrica se comprueba con γM = ${n1(hipotesis.gamma)}, el del control de fabricación ${control} y la ejecución ${ejecucion}, porque los datos de la obra no los dicen todos.` });

  let harianFalta: ComprobacionFabrica["harianFalta"];
  if (filas.some((f) => f.estado === "fail" && (f.id.startsWith("compresion/") || f.id.startsWith("esbeltez/")))) {
    // Φ no depende de fk, así que basta con multiplicarla por lo que falta
    const vale = (g: number) => c.machones.every((m) => {
      const { peor, hd } = machonCon(m, g);
      return hd / g <= ESBELTEZ_MAXIMA_FABRICA && Object.values(peor).every((p) => p.u <= 1 + 1e-9);
    });
    harianFalta = { fk: fk * Math.max(1, uCompresion), espesor: GRUESOS_FABRICA.find((g) => g > t + 1e-6 && vale(g)) ?? null };
  }
  const aprovechamiento = Math.max(0, ...filas.map((f) => f.aprovechamiento));
  return {
    valido: true,
    valor: {
      muro: muro.id,
      filas,
      cumple: !pendientes.length && filas.every((f) => f.estado !== "fail"),
      aprovechamiento,
      pendientes,
      hipotesis,
      ...(seccion ? { seccion } : {}),
      ...(harianFalta ? { harianFalta } : {}),
      combinaciones: combinaciones.length,
      ventanas: ventanas.length,
      diagnosticos,
    },
    diagnosticos,
  };
}
