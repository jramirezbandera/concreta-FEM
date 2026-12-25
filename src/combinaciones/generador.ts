/**
 * Generador de combinaciones de acciones CTE DB SE 4.2–4.3 y NCSE-02 para el modelo 3D (H30).
 *
 * Cada combinación es un vector de factores alineado con los casos de carga base: el motor
 * resuelve los casos una vez y Concreta superpone (H21). Reglas:
 *
 * - ELU persistente o transitoria (4.3): Σ γG·Gk + γQ·Qk,1 + Σ γQ·ψ0·Qk,i
 * - ELU extraordinaria (4.4): Σ Gk + Ad + ψ1·Qk,1 + Σ ψ2·Qk,i   (con `incendio`, también sin Ad)
 * - ELU sísmica (4.5): Σ Gk + Ad + Σ ψ2·Qk,i, con el 100/30 en dos direcciones (NCSE-02 3.6.2.4)
 *   y la excentricidad accidental como casos de una familia por dirección (NCSE-02 3.2)
 * - ELS característica (4.6), frecuente (4.7) y casi permanente (4.8)
 * - GEO y GEO-SIS: acciones para el terreno (DB SE-C 2.3.2.2, γ = 1)
 *
 * Además:
 * - las permanentes son favorables o desfavorables «consideradas globalmente» (4.2.2-1): todas con
 *   el mismo estado, cada una con su γ de la tabla 4.1;
 * - la sobrecarga de una cubierta sólo para conservación (G1, `solo`) va sin las demás variables
 *   (DB SE-AE tabla 3.1, nota 7);
 * - una variable favorable no está (γ = 0) y de cada familia excluyente (viento en 4 direcciones,
 *   sismo con ±e) entra como mucho un caso;
 * - las cargas nocionales (casos N, derivados de un caso vertical, RES-17: la imperfección geométrica
 *   global del CE Anejo 19 §5.2) entran en ELU-PT y en ELU-ACC (las situaciones persistentes y
 *   accidentales de su apartado 5.2(2)P; no en la sísmica ni en servicio) con el factor de su caso
 *   origen y el signo de la acción lateral presente; sin acción lateral, una combinación por
 *   dirección y signo. Una nocional sin `signo` vale para los dos sentidos: entra con el factor de su
 *   origen o con su opuesto;
 * - sin combinaciones repetidas (un ψ = 0 deja una combinación igual a otra), y como mucho
 *   `MAX_COMBINACIONES` por situación: si salen más, es un error antes de generar ninguna.
 *
 * El perfil «cype» reproduce los coeficientes de una memoria CYPE de CE/CTE (P2115, A.3): G
 * favorable 0,80 también en sísmica e incendio, y para el terreno todas las variables con γ = 1
 * sin ψ (sin viento con sismo).
 */
import type { Psi } from "./psi.ts";

/** G permanente · Q uso · S nieve · W viento · T temperatura · E sismo · A accidental · N nocional. */
export type TipoAccion = "G" | "Q" | "S" | "W" | "T" | "E" | "A" | "N";

/** Clase de duración (DB SE-M tabla 2.2), para el kmod de la madera. */
export type Duracion = "permanente" | "larga" | "media" | "corta" | "instantanea";

export interface CasoCarga {
  id: string;
  tipo: TipoAccion;
  /** Familia excluyente: como mucho un caso de la familia por combinación. No vale en G ni en N, y una de sismos es de una sola dirección. */
  familia?: string;
  /**
   * A2-6: grupo de casos de una misma acción variable (la sobrecarga de uso partida en varios casos):
   * van juntos, con el mismo coeficiente, principal o acompañante; cada uno puede faltar. Sin familia.
   */
  simultaneo?: string;
  /** ψ de la tabla 4.2 (Q, S, W y T). */
  psi?: Psi;
  /**
   * F03 (auditoría 5): no concomitante con el resto de acciones variables, como la sobrecarga de una
   * cubierta accesible sólo para conservación (G1; DB SE-AE tabla 3.1, nota 7). De principal no la
   * acompaña ninguna otra variable (salvo los casos de su propio grupo simultáneo), y nunca acompaña a otra.
   */
  solo?: boolean;
  /** G: fila de la tabla 4.1 (peso propio y del terreno por defecto). */
  permanente?: "peso" | "empuje" | "agua";
  /**
   * W, E y N: dirección horizontal; W y N, además, el signo. Una N sin signo es reversible: el
   * generador la pone en el sentido que toque, con el factor de su origen o con su opuesto.
   */
  direccion?: "X" | "Y";
  /** E: de cuál de dos cálculos alternativos sale (con las escaleras o sin ellas, ES4). Un sismo según X y otro según Y sólo van juntos si son del mismo. */
  variante?: string;
  signo?: 1 | -1;
  /** N: id del caso vertical del que deriva (Hi = φ·Ni). */
  derivadoDe?: string;
  /** Por defecto: G permanente, Q media, S corta, W y T corta, E y A instantánea; N la de su origen. */
  duracion?: Duracion;
}

export type Situacion = "ELU-PT" | "ELU-ACC" | "ELU-SIS" | "ELS-C" | "ELS-F" | "ELS-CP" | "GEO" | "GEO-SIS";
export const SITUACIONES: readonly Situacion[] = ["ELU-PT", "ELU-ACC", "ELU-SIS", "ELS-C", "ELS-F", "ELS-CP", "GEO", "GEO-SIS"];

export interface Combinacion {
  id: string;
  situacion: Situacion;
  /** Factores alineados con los casos de carga. */
  factores: Float64Array;
  etiqueta: string;
  duracion: Duracion;
  /**
   * Fase SO (`src/compilador/segundoOrden.ts`): las hipótesis horizontales cuyo factor va multiplicado
   * por su coeficiente de estabilidad global γz = 1 / (1 − Q) en `factores`. El generador no lo pone;
   * lo ponen las consultas.
   */
  amplificacion?: { caso: string; Q: number; coeficiente: number }[];
}

export interface OpcionesCombinaciones {
  situaciones?: readonly Situacion[];
  perfil?: "cte" | "cype";
  /** ELU-ACC también sin acción accidental: la situación de incendio. */
  incendio?: boolean;
}

/** Coeficientes de un caso en una situación: γ favorable y desfavorable, y ψ como principal y como acompañante. */
interface Coef {
  fav: number;
  desf: number;
  psiP: number;
  psiA: number;
}

const PSI_NULO: Psi = { psi0: 0, psi1: 0, psi2: 0 };

/** Tabla 4.1 (resistencia): γ de las permanentes. */
const GAMMA_G = {
  peso: { fav: 0.8, desf: 1.35 },
  empuje: { fav: 0.7, desf: 1.35 },
  agua: { fav: 0.9, desf: 1.2 },
};

function coeficientes(perfil: "cte" | "cype", s: Situacion, c: CasoCarga): Coef | null {
  const psi = c.psi ?? PSI_NULO;
  const cype = perfil === "cype";
  switch (c.tipo) {
    case "G": {
      if (s === "ELU-PT") {
        const g = GAMMA_G[c.permanente ?? "peso"];
        return { fav: g.fav, desf: g.desf, psiP: 1, psiA: 1 };
      }
      // Extraordinarias: G sin mayorar; CYPE la toma además como favorable a 0,80.
      const fav = cype && (s === "ELU-ACC" || s === "ELU-SIS") ? 0.8 : 1;
      return { fav, desf: 1, psiP: 1, psiA: 1 };
    }
    case "Q":
    case "S":
    case "W":
    case "T":
      switch (s) {
        case "ELU-PT":
          return { fav: 0, desf: 1.5, psiP: 1, psiA: psi.psi0 };
        case "ELU-ACC":
          return { fav: 0, desf: 1, psiP: psi.psi1, psiA: psi.psi2 };
        case "ELU-SIS":
          return { fav: 0, desf: 1, psiP: psi.psi2, psiA: psi.psi2 };
        case "ELS-C":
          return { fav: 0, desf: 1, psiP: 1, psiA: psi.psi0 };
        case "ELS-F":
          return { fav: 0, desf: 1, psiP: psi.psi1, psiA: psi.psi2 };
        case "ELS-CP":
          return { fav: 0, desf: 1, psiP: psi.psi2, psiA: psi.psi2 };
        case "GEO":
          return cype ? { fav: 0, desf: 1, psiP: 1, psiA: 1 } : { fav: 0, desf: 1, psiP: 1, psiA: psi.psi0 };
        case "GEO-SIS":
          if (!cype) return { fav: 0, desf: 1, psiP: psi.psi2, psiA: psi.psi2 };
          return c.tipo === "W" ? { fav: 0, desf: 0, psiP: 0, psiA: 0 } : { fav: 0, desf: 1, psiP: 1, psiA: 1 };
      }
      break;
    case "E":
      // Signo reversible (−1/+1) y 30 % en la dirección ortogonal.
      return s === "ELU-SIS" || s === "GEO-SIS" ? { fav: -1, desf: 1, psiP: 1, psiA: 0.3 } : null;
    case "A":
      return s === "ELU-ACC" ? { fav: 0, desf: 1, psiP: 1, psiA: 1 } : null;
    case "N":
      return null; // se añaden aparte, ligadas a su caso origen
  }
  return null;
}

/** Situaciones con acción variable principal (ψ distinto como principal y como acompañante). */
const CON_PRINCIPAL: Record<Situacion, boolean> = {
  "ELU-PT": true,
  "ELU-ACC": true,
  "ELU-SIS": false,
  "ELS-C": true,
  "ELS-F": true,
  "ELS-CP": false,
  GEO: true,
  "GEO-SIS": false,
};

const ORDEN_DURACION: readonly Duracion[] = ["permanente", "larga", "media", "corta", "instantanea"];
const DURACION_POR_TIPO: Record<Exclude<TipoAccion, "N">, Duracion> = {
  G: "permanente",
  Q: "media",
  S: "corta",
  W: "corta",
  T: "corta",
  E: "instantanea",
  A: "instantanea",
};

const esVariable = (c: CasoCarga) => c.tipo === "Q" || c.tipo === "S" || c.tipo === "W" || c.tipo === "T";

const TIPOS: readonly TipoAccion[] = ["G", "Q", "S", "W", "T", "E", "A", "N"];

/**
 * F12 (auditoría 5): la familia sólo excluye donde el generador elige entre casos. Las permanentes van
 * todas a la vez, las nocionales siguen a su caso de origen y el sismo combina siempre las dos
 * direcciones (100/30): ahí una familia se aceptaba y no hacía nada. El motivo, o null si vale.
 */
export function defectoFamilia(familia: string, tipo: TipoAccion, direccionesSismo: readonly unknown[]): string | null {
  if (familia.trim() === "") return "la familia está vacía: quítela o póngale un nombre";
  if (tipo === "G") return `una familia («${familia}») excluye acciones variables, y las permanentes (G) van siempre todas a la vez: quítela; si son alternativas, calcule un proyecto con cada una`;
  if (tipo === "N") return `una familia («${familia}») no vale en una carga nocional (N), que sigue a su caso de origen: quítela`;
  if (tipo === "E" && new Set(direccionesSismo).size > 1) return `la familia «${familia}» junta sismos según X y según Y, que la norma combina siempre (100 % de uno con el 30 % del otro): use una familia por dirección`;
  return null;
}

function validar(casos: readonly CasoCarga[]): void {
  const ids = new Set<string>();
  for (const c of casos) {
    if (ids.has(c.id)) throw new Error(`caso de carga repetido: ${c.id}`);
    ids.add(c.id);
    // A2-30: llamado directamente (sin el compilador), un tipo, un ψ, una dirección o un signo que no
    // valen eran un silencio o un TypeError opaco
    if (!TIPOS.includes(c.tipo)) throw new Error(`el caso ${c.id} tiene un tipo de acción desconocido (${String(c.tipo)}): ${TIPOS.join(", ")}`);
    if (esVariable(c) && !c.psi) throw new Error(`la variable ${c.id} no tiene ψ`);
    if (c.solo && !esVariable(c)) throw new Error(`el caso ${c.id} no es una acción variable: sólo una variable puede ir sola (solo)`);
    if (c.psi && !(["psi0", "psi1", "psi2"] as const).every((k) => typeof c.psi![k] === "number" && c.psi![k] >= 0 && c.psi![k] <= 1)) throw new Error(`el ψ del caso ${c.id} no vale: psi0, psi1 y psi2, números entre 0 y 1`);
    if (c.direccion !== undefined && c.direccion !== "X" && c.direccion !== "Y") throw new Error(`la dirección del caso ${c.id} es "X" o "Y" (es ${JSON.stringify(c.direccion)})`);
    if (c.signo !== undefined && c.signo !== 1 && c.signo !== -1) throw new Error(`el signo del caso ${c.id} es 1 o −1 (es ${JSON.stringify(c.signo)})`);
    if (c.tipo === "E" && !c.direccion) throw new Error(`el sismo ${c.id} no tiene dirección`);
    if (c.tipo === "N") {
      if (!c.direccion) throw new Error(`la nocional ${c.id} no tiene dirección`);
      const origen = casos.find((o) => o.id === c.derivadoDe);
      if (!origen || !(origen.tipo === "G" || origen.tipo === "Q" || origen.tipo === "S")) {
        throw new Error(`la nocional ${c.id} no deriva de un caso vertical (G, Q o S)`);
      }
    }
    if (c.familia !== undefined) {
      const f = defectoFamilia(c.familia, c.tipo, casos.filter((o) => o.tipo === "E" && o.familia === c.familia).map((o) => o.direccion));
      if (f) throw new Error(`el caso ${c.id}: ${f}`);
      const tipos = new Set(casos.filter((o) => o.familia === c.familia).map((o) => o.tipo));
      if (tipos.size > 1) throw new Error(`la familia ${c.familia} mezcla tipos de acción`);
    }
  }
}

/**
 * F01, F02 (auditoría 5): el máximo de combinaciones por situación. Los edificios de uso corriente no
 * pasan de unos cientos; cada caso de más de una misma sobrecarga las dobla, y con muchos el programa se
 * colgaba (y con 32 se perdían). Se cuentan antes de generarlas.
 */
export const MAX_COMBINACIONES = 10_000;

export interface ExcesoCombinaciones {
  situacion: Situacion;
  cuantas: number;
  mensaje: string;
}

/** Un grupo de variables: de una familia o un caso suelto entra como mucho uno; de un grupo simultáneo, cualquiera (A2-6). */
interface GrupoVariables {
  simultaneo: boolean;
  casos: number[];
}

/** Lo que entra en las combinaciones de una situación. */
interface Plan {
  s: Situacion;
  coef: (Coef | null)[];
  /** La parte que no es variable: sismo (100/30) o accidental, según la situación. */
  partes: { i: number; f: number }[][];
  /** Estados de las permanentes: desfavorables o favorables, todas a la vez. */
  estadosG: number[][];
  /** La variable principal (null: sólo permanentes, o una situación sin principal). */
  principales: (number | null)[];
  /** F03: los casos que no son concomitantes con las demás variables. */
  solo: boolean[];
}

/** Los casos, por su papel. */
function clasificar(casos: readonly CasoCarga[]) {
  const de = (que: (c: CasoCarga) => boolean) => casos.map((c, i) => (que(c) ? i : -1)).filter((i) => i >= 0);
  const variables = de(esVariable);
  // F04: un mapa por clase, para que el nombre de una familia no se confunda con el de un grupo o un caso
  const familias = new Map<string, GrupoVariables>();
  const simultaneos = new Map<string, GrupoVariables>();
  const grupos: GrupoVariables[] = [];
  for (const i of variables) {
    const c = casos[i]!;
    const simultaneo = !c.familia && c.simultaneo !== undefined;
    const mapa = c.familia ? familias : simultaneo ? simultaneos : null;
    const clave = c.familia ? c.familia : c.simultaneo;
    let g = mapa?.get(clave!);
    if (!g) {
      g = { simultaneo, casos: [] };
      grupos.push(g);
      mapa?.set(clave!, g);
    }
    g.casos.push(i);
  }
  return {
    variables,
    grupos,
    permanentes: de((c) => c.tipo === "G"),
    sismos: { X: de((c) => c.tipo === "E" && c.direccion === "X"), Y: de((c) => c.tipo === "E" && c.direccion === "Y") },
    accidentales: de((c) => c.tipo === "A"),
    nocionales: de((c) => c.tipo === "N"),
  };
}
type Papeles = ReturnType<typeof clasificar>;

/** El plan de una situación; null si no la hay (sin sismo, sin accidental). */
function planDe(casos: readonly CasoCarga[], p: Papeles, s: Situacion, opciones: OpcionesCombinaciones): Plan | null {
  const coef = casos.map((c) => coeficientes(opciones.perfil ?? "cte", s, c));
  const partes: Plan["partes"] = [];
  if (s === "ELU-SIS" || s === "GEO-SIS") {
    for (const [d, o] of [["X", "Y"], ["Y", "X"]] as const) {
      for (const im of p.sismos[d]) {
        const cm = coef[im]!;
        const signos = cm.fav < 0 ? [1, -1] : [1];
        for (const sm of signos) {
          const base = { i: im, f: sm * cm.desf * cm.psiP };
          if (p.sismos[o].length === 0 || cm.psiA === 0) partes.push([base]);
          for (const io of p.sismos[o]) if (casos[io]!.variante === undefined || casos[im]!.variante === undefined || casos[io]!.variante === casos[im]!.variante) for (const so of signos) partes.push([base, { i: io, f: so * coef[io]!.desf * coef[io]!.psiA }]);
        }
      }
    }
  } else if (s === "ELU-ACC") {
    for (const ia of p.accidentales) partes.push([{ i: ia, f: coef[ia]!.desf }]);
    if (opciones.incendio) partes.push([]);
  } else {
    partes.push([]);
  }
  if (partes.length === 0) return null;
  const estadosG = [...new Set(["desf", "fav"].map((e) => p.permanentes.map((i) => (e === "desf" ? coef[i]!.desf : coef[i]!.fav)).join(",")))].map((k) =>
    k === "" ? [] : k.split(",").map(Number),
  );
  const principales = [null, ...(CON_PRINCIPAL[s] ? p.variables.filter((i) => coef[i]!.desf * coef[i]!.psiP !== 0) : [])];
  return { s, coef, partes, estadosG, principales, solo: casos.map((c) => !!c.solo) };
}

/**
 * Los casos de un grupo que pueden añadirse con `pr` de principal, con su factor. En el grupo del
 * principal van con el coeficiente de principal, y sólo los que le siguen (con los de antes salen las
 * combinaciones que ya dio ese otro principal); en los demás, con el de acompañante. F03: con una
 * principal que va sola, sólo su grupo; y una que va sola nunca acompaña.
 */
function anadibles({ s, coef, solo }: Plan, g: GrupoVariables, pr: number | null): { i: number; f: number }[] {
  const suyo = pr !== null && g.casos.includes(pr);
  if (suyo && !g.simultaneo) return [];
  // Sin principal en una situación con principal: sólo permanentes (y la parte fija)
  if (pr === null && CON_PRINCIPAL[s]) return [];
  if (pr !== null && solo[pr] && !suyo) return [];
  const otros = suyo ? g.casos.slice(g.casos.indexOf(pr) + 1) : g.casos.filter((i) => !solo[i]);
  return otros.map((i) => ({ i, f: coef[i]!.desf * (suyo ? coef[i]!.psiP : coef[i]!.psiA) })).filter((x) => x.f !== 0);
}

/** ¿Es el caso un viento con su dirección y su sentido? Con él, las nocionales van sólo en su sentido. */
const esLateral = (c: CasoCarga) => c.tipo === "W" && !!c.direccion && !!c.signo;

/** Los sentidos de las nocionales («X1», «Y-1»): una sin signo vale para los dos. */
function sentidosNocionales(casos: readonly CasoCarga[], p: Papeles): Set<string> {
  return new Set(p.nocionales.flatMap((i) => (casos[i]!.signo ? [casos[i]!.signo!] : [1, -1]).map((sg) => `${casos[i]!.direccion}${sg}`)));
}

/** Cuántas combinaciones se recorren en una situación (las repetidas, que no salen, también cuentan). */
function contar(casos: readonly CasoCarga[], p: Papeles, plan: Plan): number {
  const sentidos = plan.s === "ELU-PT" || plan.s === "ELU-ACC" ? Math.max(1, sentidosNocionales(casos, p).size) : 1;
  let n = 0;
  for (const pr of plan.principales) {
    let todas = 1;
    let sinLateral = pr !== null && esLateral(casos[pr]!) ? 0 : 1;
    for (const g of p.grupos) {
      const a = anadibles(plan, g, pr);
      const b = a.filter((x) => !esLateral(casos[x.i]!));
      todas *= g.simultaneo ? 2 ** a.length : 1 + a.length;
      sinLateral *= g.simultaneo ? 2 ** b.length : 1 + b.length;
    }
    n += todas - sinLateral + sinLateral * sentidos;
  }
  return n * plan.partes.length * plan.estadosG.length;
}

const lista = (ids: readonly string[]) => (ids.length > 6 ? `${ids.slice(0, 5).join(", ")} y ${ids.length - 5} más` : ids.join(", "));

function exceso(casos: readonly CasoCarga[], p: Papeles, plan: Plan): ExcesoCombinaciones | null {
  const cuantas = contar(casos, p, plan);
  if (cuantas <= MAX_COMBINACIONES) return null;
  const ids = (is: readonly number[]) => lista(is.map((i) => casos[i]!.id));
  const juntos = p.grupos.filter((g) => g.simultaneo && g.casos.length > 1).sort((a, b) => b.casos.length - a.casos.length);
  const que = juntos.length
    ? `junte en un solo caso las cargas de una misma sobrecarga que no necesite alternar (${juntos.map((g) => `${casos[g.casos[0]!]!.simultaneo}: ${ids(g.casos)}`).join("; ")})`
    : `junte los casos variables que actúen siempre a la vez (${ids(p.variables)})`;
  const total = cuantas < 1e6 ? cuantas.toLocaleString("es-ES") : "más de un millón de";
  return {
    situacion: plan.s,
    cuantas,
    mensaje: `los casos dan ${total} combinaciones en ${plan.s}, y el máximo es ${MAX_COMBINACIONES.toLocaleString("es-ES")}: ${que}, o ponga la misma familia a los que no puedan coincidir`,
  };
}

/** La primera situación que pasa de `MAX_COMBINACIONES`, sin generar nada; null si ninguna pasa. */
export function excesoCombinaciones(casos: readonly CasoCarga[], opciones: OpcionesCombinaciones = {}): ExcesoCombinaciones | null {
  validar(casos);
  const p = clasificar(casos);
  for (const s of opciones.situaciones ?? SITUACIONES) {
    const plan = planDe(casos, p, s, opciones);
    const e = plan && exceso(casos, p, plan);
    if (e) return e;
  }
  return null;
}

export function generarCombinaciones(casos: readonly CasoCarga[], opciones: OpcionesCombinaciones = {}): Combinacion[] {
  const e = excesoCombinaciones(casos, opciones);
  if (e) throw new Error(e.mensaje);
  const n = casos.length;
  const indice = new Map(casos.map((c, i) => [c.id, i]));
  const p = clasificar(casos);
  const { nocionales } = p;
  const sentidos = sentidosNocionales(casos, p);

  const salida: Combinacion[] = [];
  for (const s of opciones.situaciones ?? SITUACIONES) {
    const plan = planDe(casos, p, s, opciones);
    if (!plan) continue;
    const { coef } = plan;
    const vistos = new Set<string>();
    let num = 0;
    const emitir = (f: Float64Array) => {
      // Factores limpios (1,5·0,7 = 1,05 y no 1,0499999999999998) y sin −0
      for (let i = 0; i < n; i++) f[i] = Math.round(f[i]! * 1e12) / 1e12 || 0;
      const clave = Array.from(f).join(",");
      if (vistos.has(clave)) return;
      vistos.add(clave);
      salida.push({ id: `${s}-${++num}`, situacion: s, factores: f, etiqueta: etiqueta(casos, f), duracion: duracion(casos, indice, f) });
    };

    for (const gs of plan.estadosG) {
      for (const parte of plan.partes) {
        for (const pr of plan.principales) {
          const libres = p.grupos.map((g) => anadibles(plan, g, pr));
          const recorrer = (k: number, f: Float64Array) => {
            if (k === libres.length) {
              for (const fe of conNocionales(s, f)) emitir(fe);
              return;
            }
            const a = libres[k]!;
            if (p.grupos[k]!.simultaneo) {
              // A2-6: cualquier subconjunto de los casos del grupo, todos con el coeficiente del grupo.
              // El tope acota a.length muy por debajo de los 31 bits de la máscara
              for (let mask = 0; mask < 2 ** a.length; mask++) {
                const f2 = f.slice();
                a.forEach(({ i, f: v }, b) => {
                  if (mask & (1 << b)) f2[i] = v;
                });
                recorrer(k + 1, f2);
              }
              return;
            }
            recorrer(k + 1, f); // ausente: favorable, γ = 0
            for (const { i, f: v } of a) {
              const f2 = f.slice();
              f2[i] = v;
              recorrer(k + 1, f2);
            }
          };
          const f0 = new Float64Array(n);
          p.permanentes.forEach((i, j) => (f0[i] = gs[j]!));
          for (const { i, f } of parte) f0[i] = f;
          if (pr !== null) f0[pr] = coef[pr]!.desf * coef[pr]!.psiP;
          recorrer(0, f0);
        }
      }
    }
  }
  return salida;

  /**
   * Cargas nocionales: sólo en ELU-PT y ELU-ACC (CE A19 §5.2(2)P), con el factor de su caso origen. Con
   * viento en la combinación, en su dirección y su sentido; sin él, una combinación por dirección y
   * sentido. Una nocional sin signo entra en los dos sentidos de su dirección, con el factor de su
   * origen o con su opuesto.
   */
  function conNocionales(s: Situacion, f: Float64Array): Float64Array[] {
    if ((s !== "ELU-PT" && s !== "ELU-ACC") || nocionales.length === 0) return [f];
    const laterales = new Set<string>();
    casos.forEach((c, i) => {
      if (esLateral(c) && f[i]! > 0) laterales.add(`${c.direccion}${c.signo}`);
    });
    const pares = laterales.size > 0 ? [laterales] : [...sentidos].map((x) => new Set([x]));
    return pares.map((activos) => {
      const g = f.slice();
      for (const i of nocionales) {
        const c = casos[i]!;
        const fo = f[indice.get(c.derivadoDe!)!]!;
        if (c.signo) {
          if (activos.has(`${c.direccion}${c.signo}`)) g[i] = fo;
        } else g[i] = (activos.has(`${c.direccion}1`) ? fo : 0) - (activos.has(`${c.direccion}-1`) ? fo : 0);
      }
      return g;
    });
  }
}

function duracion(casos: readonly CasoCarga[], indice: Map<string, number>, f: Float64Array): Duracion {
  let peor = 0;
  casos.forEach((c, i) => {
    if (f[i] === 0) return;
    const origen = c.tipo === "N" ? casos[indice.get(c.derivadoDe!)!]! : c;
    const d = c.duracion ?? origen.duracion ?? DURACION_POR_TIPO[origen.tipo as Exclude<TipoAccion, "N">];
    peor = Math.max(peor, ORDEN_DURACION.indexOf(d));
  });
  return ORDEN_DURACION[peor]!;
}

const fmt = (v: number) => String(Math.round(v * 1e4) / 1e4);

function etiqueta(casos: readonly CasoCarga[], f: Float64Array): string {
  const partes: string[] = [];
  casos.forEach((c, i) => {
    const v = f[i]!;
    if (v === 0) return;
    const signo = v < 0 ? "−" : partes.length ? "+" : "";
    partes.push(`${signo}${partes.length && signo ? " " : ""}${fmt(Math.abs(v))}·${c.id}`);
  });
  return partes.join(" ");
}

/** Matriz de factores (combinaciones × casos, por filas) para superponer resultados (H36). */
export function matrizFactores(combinaciones: readonly Combinacion[], nCasos: number): Float64Array {
  const m = new Float64Array(combinaciones.length * nCasos);
  combinaciones.forEach((c, k) => m.set(c.factores, k * nCasos));
  return m;
}
