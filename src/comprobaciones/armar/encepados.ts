/**
 * Fase EP (`docs/fem3d/encepados.md` §7): proponer los micropilotes y el encepado de un pilar.
 *
 * - **El micropilote de la obra** (`elegirMicropilote`): cada tubo y cada longitud, con los micropilotes que
 *   salen en todos los pilares; se queda con los que menos cuestan, en metros de perforación equivalentes.
 * - **El encepado** (`proponerEncepado`): el menor número de micropilotes con el que hay un encepado que
 *   cumple y, de ese número, el de menos hormigón: la separación, el canto y, para ellos, el armado.
 *
 * Lo propuesto cumple. Lo que ha puesto el usuario (`fijas`) se conserva.
 */
import { calcPileCap } from "../concreta/lib/calculations/pileCap.ts";
import { getBarArea } from "../concreta/data/rebar.ts";
import { NUMEROS_MICROPILOTES, type BarrasEncepado, type Encepado, type EncepadoCompleto, type MicropiloteProyecto, type NumeroMicropilotes, type TuboMicropilote } from "../armadoEncepados.ts";
import { comprobarEncepado, entradaEncepado, reaccionesEncepado, transversalDe, type ComprobacionEncepado, type Contexto, type DatosEncepado, type GrupoEncepado, type Transversal } from "../comprobar/encepados.ts";
import type { DemandasZapata } from "../demandas/zapatas.ts";
import { conMarcas, esFija, motivoConFijas } from "../fijas.ts";
import { TUBOS, capacidadMicropilote, horizontalMicropilote, profundidadCapas, type Capacidad, type ObraMicropilotes } from "../micropilotes.ts";

/** Cantos, m. */
export const CANTOS: readonly number[] = Array.from({ length: 27 }, (_, i) => (50 + 5 * i) / 100);
/** Placas de cabeza, mm. */
export const PLACAS = [200, 250, 300, 350, 400] as const;
/** Lo que se abre la separación sobre la mínima, m. */
const ABRIR = [0, 0.15, 0.3, 0.5, 0.75, 1] as const;

const DIAMETROS_TIRANTE = [12, 16, 20, 25] as const;
const barras = (l: readonly (readonly [number, number])[]): BarrasEncepado[] => l.map(([diametro, separacion]) => ({ diametro, separacion }));
/** Mallas, cercos y caras, de menos a más acero. */
const REJILLA = barras([[12, 300], [12, 250], [12, 200], [12, 150], [12, 125], [16, 200], [12, 100], [16, 150], [16, 125], [16, 100], [20, 125], [20, 100]]);
const SUPERIOR = [[12, 2], [12, 3], [12, 4], [16, 3], [16, 4], [16, 5], [20, 4], [20, 5], [20, 6], [25, 5], [25, 6], [25, 7], [25, 8]].map(([diametro, n]) => ({ diametro: diametro!, n: n! }));

/** La separación mínima, m: 3 diámetros, 75 cm y las placas sin tocarse, a 5 cm. */
export const separacionMinima = (perforacion: number, placa = 0): number => Math.ceil(Math.max(3 * perforacion, 750, placa + 50) / 50 - 1e-9) / 20;

/** El kg de acero de un encepado, aproximado: para elegir entre armados del mismo hormigón. */
function acero(e: EncepadoCompleto, lados: readonly [number, number]): number {
  const [Lx, Ly] = e.giro === 90 ? [lados[1], lados[0]] : lados;
  const a = (d: number) => getBarArea(d) * 7.85e-3;
  const [bx, by] = e.n === 2 ? [1, 0] : e.n === 3 ? [3, 0] : e.n === 4 ? [2, 2] : [3, 2];
  const largo = bx * Lx + by * Ly;
  const inf = a(e.inferior.diametro) * (e.inferior.nx * bx * (Lx + 2 * e.h) + (e.inferior.ny ?? 0) * by * (Ly + 2 * e.h));
  const sup = a(e.superior.diametro) * e.superior.n * largo;
  const cer = (a(e.cercos.diametro) * (e.cercos.ramas ?? 2) * (e.h + 0.4) * largo * 1000) / e.cercos.separacion;
  const car = (a(e.caras.diametro) * 2 * (Lx + Ly) * e.h * 1000) / e.caras.separacion;
  return inf + sup + cer + car + (a(e.malla.diametro) * 4 * Lx * Ly * 1000) / e.malla.separacion;
}

export interface PropuestaEncepado {
  encepado: EncepadoCompleto | null;
  comprobacion: ComprobacionEncepado | null;
  probados: number;
  /** m³. */
  hormigon: number;
  motivo?: string;
  /** EP-b: con dos bastaría el axil, si una viga se llevara este momento de lado (kN·m). */
  conVigas?: { momento: number };
}

/** Lo que decide el que llama. */
export interface OpcionesPropuesta {
  /** EP-b: ¿hay una viga que se lleve el momento de lado de un encepado de dos? */
  viga: (t: Transversal) => boolean;
  /** ¿Puede llevar dos micropilotes con ese giro? (hay una viga en esa dirección) */
  dos: (giro: 0 | 90) => boolean;
}

/** Con el mismo canto y la misma planta, el primer armado que cumple; o la fila que lo impide. */
function armar(D: DemandasZapata, e0: Pick<EncepadoCompleto, "n" | "separacion" | "separacionX" | "giro" | "h">, previa: Encepado | undefined, cx: Contexto, d: DatosEncepado): { e: EncepadoCompleto; c: ComprobacionEncepado; ok: boolean; probados: number; falla?: GrupoEncepado } {
  const fijo = <K extends "inferior" | "superior" | "cercos" | "caras" | "malla">(k: K): Encepado[K] | undefined => (esFija(previa, k) ? previa![k] : undefined);
  const tabla = {
    superior: fijo("superior") ? [fijo("superior")!] : SUPERIOR,
    cercos: fijo("cercos") ? [fijo("cercos")!] : REJILLA,
    caras: fijo("caras") ? [fijo("caras")!] : REJILLA,
    malla: fijo("malla") ? [fijo("malla")!] : REJILLA,
  };
  const enY = e0.n === 4 || e0.n === 6;
  let mejor: { e: EncepadoCompleto; c: ComprobacionEncepado; kg: number } | null = null;
  let ultimo: { e: EncepadoCompleto; c: ComprobacionEncepado; falla: GrupoEncepado } | null = null;
  let probados = 0;
  for (const diametro of fijo("inferior") ? [fijo("inferior")!.diametro] : DIAMETROS_TIRANTE) {
    const inf = fijo("inferior") ?? { diametro, nx: 1, ...(enY ? { ny: 1 } : {}) };
    const i = { superior: 0, cercos: 0, caras: 0, malla: 0 };
    const de = (): EncepadoCompleto => ({ ...e0, ...(previa?.material !== undefined ? { material: previa.material } : {}), ...(previa?.tierras !== undefined ? { tierras: previa.tierras } : {}), inferior: { ...inf }, superior: tabla.superior[i.superior]!, cercos: tabla.cercos[i.cercos]!, caras: tabla.caras[i.caras]!, malla: tabla.malla[i.malla]! });
    let falla: GrupoEncepado | undefined;
    for (;;) {
      const e = de();
      const c = comprobarEncepado(D, e, cx, d);
      probados++;
      const f = c.filas.find((x) => x.estado === "fail");
      if (!f) {
        if (c.cumple) {
          // Con menos de 4 cm entre barras, sólo si no hay otra: se hormigona mal
          const r = c.resultado!;
          const kg = acero(e, c.lados) + (Math.min(r.s_bar_x, r.s_bar_y ?? Infinity) - inf.diametro < 40 ? 1e6 : 0);
          if (!mejor || kg < mejor.kg - 1e-9) mejor = { e, c, kg };
        } else ultimo = { e, c, falla: "planta" };
        break;
      }
      falla = f.grupo;
      ultimo = { e, c, falla };
      if (falla === "inferior" && !fijo("inferior")) {
        const r = c.resultado!;
        // La que falta: las barras que pide el módulo o, si es la separación, una más donde sobra
        const [nx, ny] = [Math.max(inf.nx, r.n_bars_min_x), enY ? Math.max(inf.ny ?? 1, r.n_bars_min_y ?? 1) : undefined];
        const cambia = nx !== inf.nx || ny !== inf.ny;
        inf.nx = nx;
        if (enY) inf.ny = ny!;
        if (!cambia) {
          if (f.id === "bar-spacing-min" || f.id === "bar-spacing-libre") break;
          const pide = (s: number | null) => s !== null && s > r.s_max;
          if (e0.n === 2 || !enY || pide(r.s_bar_x)) inf.nx++;
          if (enY && pide(r.s_bar_y)) inf.ny!++;
          if (enY && inf.nx === nx && inf.ny === ny) inf.nx++, inf.ny!++;
        }
        if (inf.nx > 30 || (inf.ny ?? 0) > 30) break;
        continue;
      }
      if (falla === "superior" || falla === "cercos" || falla === "caras" || falla === "malla") {
        if (++i[falla] < tabla[falla].length) continue;
      }
      break;
    }
  }
  if (mejor) return { e: mejor.e, c: mejor.c, ok: true, probados };
  return { e: ultimo!.e, c: ultimo!.c, ok: false, probados, falla: ultimo!.falla };
}

const MOTIVO: Record<GrupoEncepado, string> = {
  planta: "los micropilotes no llegan",
  canto: "ningún canto de la tabla (hasta 1,80 m) basta",
  placa: "la biela no cabe en la cabeza del micropilote: hace falta una placa mayor",
  micropilote: "seis micropilotes no llegan: hace falta otro tubo o más longitud",
  hormigon: "el hormigón del encepado no aguanta la tensión bajo el pilar: hace falta más fck o un pilar mayor",
  muro: "el arranque del muro no basta",
  transversal: "las barras transversales no bastan",
  inferior: "los tirantes no caben en su banda",
  superior: "la armadura de arriba no basta",
  cercos: "los cercos no bastan",
  caras: "la armadura de las caras no basta",
  malla: "la malla no basta",
  viga: "la viga que se lleva el momento de lado no basta",
};

/** Propone el encepado de un pilar con el micropilote de la obra. */
export function proponerEncepado(D: DemandasZapata, previa: Encepado | undefined, cx: Contexto, d: DatosEncepado, op: OpcionesPropuesta): PropuestaEncepado {
  const perforacion = cx.O.datos.perforacion;
  const smin = separacionMinima(perforacion, cx.micropilote?.placa);
  const fijo = <K extends keyof Encepado>(k: K): Encepado[K] | undefined => (esFija(previa, k) ? previa![k] : undefined);
  const ns: readonly NumeroMicropilotes[] = fijo("n") !== undefined ? [fijo("n")!] : NUMEROS_MICROPILOTES;
  let probados = 0;
  let ultima: { c: ComprobacionEncepado; motivo: string } | null = null;
  const conVigas = (): PropuestaEncepado["conVigas"] => {
    if (fijo("n") !== undefined || op.dos(0) || op.dos(90)) return undefined;
    // Con dos, ¿llegaría el axil? El momento de lado del mejor giro
    let m: number | undefined;
    for (const giro of [0, 90] as const) {
      const e = { n: 2 as const, separacion: smin, giro, h: 0.8 };
      const cap = capacidad(cx, D.punto[2]! - e.h);
      if (!cap) return undefined;
      const R = reaccionesEncepado(D, e, 25);
      if (R.maxima.valor > cap.compresion || -R.minima.valor > (cap.traccion ?? 0)) continue;
      const t = transversalDe(D, e, perforacion);
      const M = Math.max(...t.elu.map((x) => Math.max(Math.abs(x.max), Math.abs(x.min))));
      if (m === undefined || M < m) m = M;
    }
    return m === undefined ? undefined : { momento: m };
  };
  for (const n of ns) {
    const giros: readonly (0 | 90)[] = fijo("giro") !== undefined ? [fijo("giro")!] : n === 4 ? [0] : [0, 90];
    let mejor: { e: EncepadoCompleto; c: ComprobacionEncepado; V: number } | null = null;
    for (const giro of giros) {
      // EP-b: dos, sólo si hay viga en la otra dirección (o los ha puesto el usuario)
      if (n === 2 && fijo("n") === undefined && !op.dos(giro)) continue;
      for (const separacion of fijo("separacion") !== undefined ? [fijo("separacion")!] : ABRIR.map((x) => Math.round((smin + x) * 100) / 100)) {
        for (const separacionX of n !== 6 ? [undefined] : fijo("separacionX") !== undefined ? [fijo("separacionX")!] : [separacion, Math.round(150 * separacion) / 100]) {
          for (const h of fijo("h") !== undefined ? [fijo("h")!] : CANTOS) {
            const e0 = { n, separacion, ...(separacionX !== undefined ? { separacionX } : {}), ...(giro ? { giro } : {}), h };
            const minimo: EncepadoCompleto = { ...e0, inferior: { diametro: 12, nx: 5, ny: 5 }, superior: { diametro: 12, n: 2 }, cercos: REJILLA[0]!, caras: REJILLA[0]!, malla: REJILLA[0]! };
            const geo = calcPileCap(entradaEncepado(D, minimo, cx.micropilote?.placa, perforacion, d));
            if (!geo.valid) {
              ultima ??= { c: comprobarEncepado(D, minimo, cx, d), motivo: geo.error ?? "geometría imposible" };
              break;
            }
            const V = (geo.A_cap / 1e6) * h;
            if (mejor && V >= mejor.V - 1e-9) break;
            // Primero, lo que no depende del armado
            const previo = comprobarEncepado(D, minimo, cx, d);
            probados++;
            const g = previo.filas.find((f) => f.estado === "fail" && (f.grupo === "micropilote" || f.grupo === "planta" || f.grupo === "hormigon"))?.grupo;
            if (g || previo.pendientes.length) {
              ultima = { c: previo, motivo: previo.pendientes.length ? previo.pendientes.map((x) => x.motivo).join("; ") : MOTIVO[g!] };
              // Más canto pesa más y sube H·h: no lo arregla
              break;
            }
            const c0 = previo.filas.find((f) => f.estado === "fail" && ((f.grupo === "canto" && f.id !== "anchorage") || f.grupo === "placa"));
            if (c0) {
              ultima = { c: previo, motivo: MOTIVO[c0.grupo] };
              continue;
            }
            const a = armar(D, e0, previa, cx, d);
            probados += a.probados;
            if (!a.ok) {
              ultima = { c: a.c, motivo: a.c.pendientes.length ? a.c.pendientes.map((x) => x.motivo).join("; ") : MOTIVO[a.falla!] };
              continue;
            }
            if (n === 2 && !op.viga(a.c.transversal!)) {
              ultima = { c: a.c, motivo: MOTIVO.viga };
              if (fijo("n") === undefined) break;
            }
            mejor = { e: a.e, c: a.c, V };
            break;
          }
        }
      }
    }
    if (mejor) {
      const v = n > 2 ? conVigas() : undefined;
      return { encepado: conMarcas(mejor.e, previa), comprobacion: mejor.c, probados, hormigon: mejor.V, ...(v ? { conVigas: v } : {}) };
    }
  }
  return { encepado: null, comprobacion: ultima?.c ?? null, probados, hormigon: 0, motivo: motivoConFijas(ultima?.motivo ?? "no hay ninguna disposición que valga", previa) };
}

const capacidad = (cx: Contexto, z: number): Capacidad | null => {
  const c = cx.capacidad ? cx.capacidad(z) : capacidadMicropilote(cx.O, cx.micropilote?.tubo, cx.micropilote?.longitud, z);
  return "motivo" in c ? null : c;
};

// ─── El micropilote de la obra ──────────────────────────────────────────────────────────────────

/** Una alternativa: un tubo con su mejor longitud. */
export interface AlternativaMicropilote {
  tubo: TuboMicropilote;
  longitud: number;
  /** En toda la obra. */
  micropilotes: number;
  metros: number;
  /** De tubo. */
  kg: number;
  /** kN, en el encepado más alto de la obra. */
  compresion: number;
  traccion: number;
  /** Pilares a los que no llega con seis. */
  sin: string[];
}

/** Kilos por metro de un tubo. */
export const pesoTubo = (t: TuboMicropilote): number => Math.PI * t.e * (t.de - t.e) * 7.85e-3;
/** Lo que se compara: los metros de perforación, con el acero del tubo (40 kg, un metro), lo fijo de cada micropilote (2 m) y el hormigón del encepado (1 m³, 4 m). Son pesos de elección, no un presupuesto. */
export const PESOS_ELECCION = { kg: 1 / 40, micropilote: 2, hormigon: 4 } as const;

const CAUSAS = ["la compresión", "la tracción", "la fuerza horizontal (el tubo se dobla)"] as const;

export interface EleccionMicropilote {
  tubo: TuboMicropilote;
  longitud: number;
  alternativas: AlternativaMicropilote[];
  /** Las piezas para las que no basta ningún tubo a ninguna longitud, y qué manda. */
  porque: Record<string, string>;
}

/**
 * El tubo y la longitud de la obra (EP-c), con lo que haya puesto el usuario: para cada pilar, el menor
 * número con el que ningún micropilote pasa de lo que resiste, con la separación que haga falta y un
 * canto de 80 cm (el de verdad lo da después `proponerEncepado`).
 */
/** Lo que se puede poner en un pilar o en un muro: cuántos, con qué hormigón, y lo que carga el peor. */
export interface OpcionMicropilotes {
  n: number;
  /** m³ de encepado. */
  V: number;
  C: number;
  T: number;
  H: { V: number; Nmax: number }[];
}
/** Los muros con encepado corrido (EP4), con la cota de la cabeza de sus micropilotes y sus disposiciones, de menos a más. */
export interface MuroElegir {
  id: string;
  z: number;
  l: OpcionMicropilotes[];
}

export function elegirMicropilote(Ds: readonly DemandasZapata[], O: ObraMicropilotes, previo: MicropiloteProyecto | undefined, dos: (pilar: string, giro: 0 | 90) => boolean, encepados: Record<string, Encepado> = {}, muros: readonly MuroElegir[] = []): EleccionMicropilote | { motivo: string } {
  const capas = O.capas;
  if (!capas?.length) return { motivo: "sin las capas del terreno no se elige el micropilote" };
  if (!Ds.length && !muros.length) return { motivo: "no hay ningún pilar ni ningún muro con encepado" };
  const h = 0.8;
  const smin = separacionMinima(O.datos.perforacion, previo?.placa);
  const zs = [...new Set([...Ds.map((D) => Math.round((D.punto[2]! - h) * 100) / 100), ...muros.map((m) => m.z)])];
  // De cada pilar, las disposiciones que se pueden poner, de menos a más micropilotes
  const pilares: MuroElegir[] = [...Ds.map((D) => {
    const p = encepados[D.pilar];
    const l: OpcionMicropilotes[] = [];
    for (const n of esFija(p, "n") ? [p!.n!] : NUMEROS_MICROPILOTES)
      for (const giro of n === 4 ? ([0] as const) : ([0, 90] as const)) {
        if (n === 2 && !esFija(p, "n") && !dos(D.pilar, giro)) continue;
        for (const x of esFija(p, "separacion") ? [p!.separacion! - smin] : ABRIR) {
          const s = smin + x;
          const [a, b] = n === 2 ? [s + 0.7, 0.9] : n === 3 ? [s + 0.7, 0.85 * s + 0.7] : n === 4 ? [s + 0.7, s + 0.7] : [s + 0.7, 2 * s + 0.7];
          const R = reaccionesEncepado(D, { n, separacion: s, giro, h }, 25 * a * b * h);
          l.push({ n, V: a * b * h, C: R.maxima.valor, T: Math.max(0, -R.minima.valor), H: R.horizontales.filter((q, i, w) => !w.some((o, j) => j !== i && o.V >= q.V && o.Nmax >= q.Nmax && (o.V > q.V || o.Nmax > q.Nmax || j < i))) });
        }
      }
    return { id: D.pilar, z: Math.round((D.punto[2]! - h) * 100) / 100, l };
  }), ...muros];
  const tubos = O.datos.tubo ? [O.datos.tubo] : esFija(previo, "tubo") && previo?.tubo ? [previo.tubo] : TUBOS.filter((t) => t.de + 40 <= O.datos.perforacion);
  if (!tubos.length) return { motivo: `ningún tubo del catálogo cabe en una perforación de ${O.datos.perforacion} mm con 20 mm de recubrimiento` };
  const fondo = Math.min(...zs.map((z) => profundidadCapas(capas) - Math.max(0, O.cota - z)));
  const longitudes = esFija(previo, "longitud") && previo?.longitud !== undefined ? [previo.longitud] : Array.from({ length: Math.max(0, Math.floor(fondo + 1e-9) - 4) }, (_, i) => 5 + i);
  if (!longitudes.length) return { motivo: `las capas del terreno llegan a ${profundidadCapas(capas).toFixed(1).replace(".", ",")} m de profundidad: no cabe un micropilote de 5 m bajo los encepados` };
  const alternativas: (AlternativaMicropilote & { nota: number })[] = [];
  let error: string | undefined;
  /** De cada pieza, hasta dónde llega con algún tubo: por qué no vale ninguno. */
  const llega = new Map<string, number>();
  for (const tubo of tubos) {
    let mejor: (AlternativaMicropilote & { nota: number }) | null = null;
    // La horizontal no depende de la longitud
    const horizontal = new Map<object, boolean>();
    const aguanta = (x: (typeof pilares)[number]["l"][number], z: number): boolean => {
      const v = horizontal.get(x);
      if (v !== undefined) return v;
      const r = x.H.every((q) => (horizontalMicropilote(O, tubo, longitudes[longitudes.length - 1]!, z, q.Nmax, q.V)?.aprovechamiento ?? 0) < 1);
      horizontal.set(x, r);
      return r;
    };
    for (const longitud of longitudes) {
      const caps = new Map<number, Capacidad>();
      let vale = true;
      for (const z of zs) {
        const c = capacidadMicropilote(O, tubo, longitud, z);
        if ("motivo" in c) {
          error = c.motivo;
          vale = false;
          break;
        }
        caps.set(z, c);
      }
      if (!vale) continue;
      let [N, V] = [0, 0];
      const sin: string[] = [];
      for (const p of pilares) {
        const c = caps.get(p.z)!;
        const caben = p.l.filter((x) => x.C <= c.compresion && x.T <= (c.traccion ?? 0));
        const n = Math.min(...caben.map((x) => x.n));
        const x = caben.sort((a, b) => a.n - b.n || a.V - b.V).find((y) => aguanta(y, p.z));
        if (!Number.isFinite(n) || !x) {
          llega.set(p.id, Math.max(llega.get(p.id) ?? 0, caben.length ? 2 : p.l.some((y) => y.C <= c.compresion) ? 1 : 0));
          sin.push(p.id);
          N += Math.max(6, ...p.l.map((y) => y.n));
          continue;
        }
        N += x.n;
        V += x.V;
      }
      const metros = N * longitud;
      const kg = metros * pesoTubo(tubo);
      const nota = 1e6 * sin.length + metros + PESOS_ELECCION.kg * kg + PESOS_ELECCION.micropilote * N + PESOS_ELECCION.hormigon * V;
      const alto = caps.get(Math.max(...zs))!;
      if (!mejor || nota < mejor.nota - 1e-9) mejor = { tubo, longitud, micropilotes: N, metros, kg, compresion: alto.compresion, traccion: alto.traccion ?? 0, sin, nota };
    }
    if (mejor) alternativas.push(mejor);
  }
  if (!alternativas.length) return { motivo: error ?? "ningún tubo vale" };
  alternativas.sort((a, b) => a.nota - b.nota);
  const m = alternativas[0]!;
  const porque = Object.fromEntries(m.sin.filter((id) => alternativas.every((a) => a.sin.includes(id))).map((id) => [id, CAUSAS[llega.get(id) ?? 0]!]));
  // Si no vale para ninguna pieza, no se escribe un micropilote cualquiera: se dice qué manda
  if (pilares.length && m.sin.length === pilares.length) {
    const de = (que: string) => {
      const l = pilares.filter((p) => porque[p.id] === que).map((p) => p.id);
      return l.length ? [`${que} en ${l.slice(0, 6).join(", ")}${l.length > 6 ? ` y ${l.length - 6} más` : ""}`] : [];
    };
    return { motivo: `ningún tubo ${O.datos.tubo ? "como el de la obra" : "del catálogo"}, a ninguna longitud, basta: manda ${CAUSAS.flatMap(de).join("; ")}` };
  }
  return { tubo: m.tubo, longitud: m.longitud, alternativas: alternativas.map(({ nota: _n, ...a }) => a), porque };
}
