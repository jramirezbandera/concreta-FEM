/**
 * Modos de vibración con la masa en los nudos (fase VS6, `docs/fem3d/viento-sismo.md` §15): para los
 * forjados sin diafragma rígido (semirrígidos), los inclinados y las cubiertas de barras. Con un
 * diafragma en todas las plantas, los modos siguen saliendo de la condensación de `modal.ts`.
 *
 * **La masa** de cada nudo se queda en él (la misma de `modal.ts`: la de las cargas que cuentan, entre
 * g), con inercia en ux y en uy. Si el nudo es esclavo de un diafragma o de un enlace, su inercia llega
 * al maestro con la transformación de siempre. La de una componente que no se puede mover (un apoyo) va
 * al terreno.
 *
 * **El problema propio.** Con y = √m·u en las componentes con masa (N, dos por nudo) y T la
 * transformación de las restricciones, K·φ = ω²·M·φ es
 *
 *     C·y = λ·y,   C = √m · (T·K⁻¹·Tᵀ) · √m,   λ = 1/ω²,
 *
 * simétrico y semidefinido. C no se forma: cada producto es una resolución con la factorización del
 * cálculo. Los mayores λ (los modos de mayor periodo) salen de un espacio de Krylov por bloques, con
 * reortogonalización completa y Rayleigh–Ritz, que arranca de los movimientos del suelo: √m·r en X, en Y
 * y el giro. Un modo que no está en ese espacio tiene participación nula en las tres direcciones: un
 * sismo no lo mueve, así que no falta.
 *
 * **Los modos que se dan** son los convergidos de periodo mayor que `periodoMinimo` (y los que hagan
 * falta hasta mover el 95 % de la masa en X y en Y), menos los de participación despreciable. **Lo que
 * no recogen no se pierde:** la masa que falta, w = r − Σ Γᵢ·φᵢ, da una respuesta estática por dirección
 * (`complemento: residual`), la de la inercia M·w. Con ella, la suma de las masas efectivas es 1 en X y
 * en Y, como con todos los modos. `respuestaEspectral` le da la mayor ordenada del espectro.
 *
 * **La excentricidad accidental.** Con todos los modos, el par de cada planta se escribe en ellos; aquí
 * no, así que va con una respuesta estática por nivel (`complemento: giro`) a un par unidad: en el
 * maestro si el nivel tiene diafragma, y si no, repartido como la inercia de un giro alrededor de su
 * centro de masas, m·(ẑ × r)/J, que tiene resultante nula y momento 1.
 *
 * **Los niveles** (`DefinicionModal.nudos`) agrupan los nudos por planta, sólo para dar las masas, las
 * fuerzas y los cortantes por planta y repartir esos pares: no cambian los modos.
 */
import { listaIds, type Diagnosticos } from "./diagnosticos.ts";
import type { Geometria } from "./geometria.ts";
import { desplazamientosFisicos, expandir, fuerzasIndependientes, TipoGdl, type Numeracion } from "./gdl.ts";
import { jacobi } from "./modal.ts";
import type { ComplementoModal, DiafragmaModal, ModeloAnalitico, ResultadoModal } from "./modelo.ts";

/** Fracción de la masa que tienen que mover los modos en X y en Y para dejar de buscar. */
export const MASA_OBJETIVO = 0.95;
/** Por debajo de esta masa efectiva en X y en Y, un modo no se da: su masa pasa a la residual. */
export const MASA_MODO_MINIMA = 1e-3;
/** Y por encima de ésta en el giro, sí, aunque no mueva masa en X ni en Y (para verlo). */
const GIRO_MODO_MINIMO = 1e-2;
/** Modos que se dan, como mucho: los de más masa efectiva. */
export const MODOS_MAXIMOS = 40;
/** Masa residual (fracción, en X o en Y) por debajo de la cual no hace falta su respuesta. */
const RESIDUAL_NULA = 1e-9;
/** Masa residual a partir de la cual se avisa. */
const RESIDUAL_AVISO = 0.1;
/** Vectores del espacio de Krylov, como mucho. */
const BASE_MAXIMA = 300;
/** Un par de Ritz está convergido si ‖C·y − λ·y‖ ≤ TOL·λ. */
const TOL_RITZ = 1e-8;
/** Un vector que pierde todo menos esta fracción al ortogonalizarlo ya estaba en el espacio. */
const TOL_DEFLACION = 1e-9;
/** Masa negativa (fracción de la total) que se absorbe en su nivel; más, es un error. */
const NEGATIVA_ADMISIBLE = 0.01;
const TOL_COTA = 1e-6;
/** Lados por resolución en las respuestas finales. */
export const LADOS_POR_BLOQUE = 16;

/** Resuelve K'·X = B (n × nrhs); con `refinar`, con el refinamiento de los casos y su error hacia atrás. */
export type Resolver = (B: Float64Array, nrhs: number, refinar: boolean) => { X: Float64Array; residuo: number };

export interface PlanNudos {
  g: number;
  masas: ResultadoModal["masas"];
  cm: [number, number];
  niveles: DiafragmaModal[];
  /** Nudos con masa que se mueve, su masa (t) y su nivel. */
  nudos: Uint32Array;
  masa: Float64Array;
  nivel: Int32Array;
  /** Componentes con inercia: el nudo de cada una (índice en `nudos`), su eje (0 = ux, 1 = uy) y √m. */
  de: Uint32Array;
  eje: Uint8Array;
  raiz: Float64Array;
  /** Por nivel, si su par unidad va al maestro (true), se reparte (false) o no se puede dar (null). */
  par: (boolean | null)[];
  periodoMinimo: number;
}

/** Un modo o un complemento: sus fuerzas nodales [Fx, Fy] en `plan.nudos` y, en un giro con diafragma, su par en el maestro. */
export interface FormaNudos {
  omega2: number;
  participacion: [number, number, number];
  masaEfectiva: [number, number, number];
  inercia: Float64Array;
  parEnMaestro?: number;
  complemento?: ComplementoModal;
}

/** ¿Se puede mover el GDL físico p? "sin-rigidez" si no hay nada que lo sujete ni lo mueva. */
function movil(num: Numeracion, p: number): "si" | "no" | "sin-rigidez" {
  let [libre, suelto] = [false, false];
  expandir(num, p, (q) => {
    if (num.tipo[q] === TipoGdl.Libre) libre = true;
    else if (num.tipo[q] === TipoGdl.SinRigidez) suelto = true;
  });
  return libre ? "si" : suelto ? "sin-rigidez" : "no";
}

/** Reparte la masa de los nudos en niveles y arma el plan. null con su error en `diag`. */
export function prepararModalNudos(modelo: ModeloAnalitico, geo: Geometria, num: Numeracion, masa: Float64Array, g: number, diag: Diagnosticos): PlanNudos | null {
  const def = modelo.modal!.nudos!;
  const nn = modelo.nudos.length;
  const { xyz } = geo;
  const restricciones = modelo.restricciones ?? [];
  const mal = (mensaje: string): null => {
    diag.error("modal/definicion-no-valida", mensaje);
    return null;
  };
  if (!Array.isArray(def.niveles) || !def.niveles.length || !def.nivel || def.nivel.length !== nn) return mal("El análisis modal con la masa en los nudos necesita sus niveles y el nivel de cada nudo.");
  for (const n of def.niveles) {
    if (!Number.isFinite(n.z) || (n.diafragma !== undefined && restricciones[n.diafragma]?.tipo !== "diafragma")) return mal(`El nivel ${n.id} del análisis modal no tiene una cota finita o nombra un diafragma que no existe.`);
  }
  if (def.periodoMinimo !== undefined && !(Number.isFinite(def.periodoMinimo) && def.periodoMinimo >= 0)) return mal("El periodo mínimo del análisis modal tiene que ser un número ≥ 0.");

  // 1. Los nudos que se mueven, con su nivel; los que no, al terreno
  let [total, terreno, escala] = [0, 0, 0];
  const nudos: number[] = [];
  const m: number[] = [];
  const libres: [boolean, boolean][] = [];
  const sueltos: number[] = [];
  for (let v = 0; v < nn; v++) {
    const mv = masa[v]!;
    if (mv === 0) continue;
    total += mv;
    escala += Math.abs(mv);
    const [x, y] = [movil(num, 6 * v), movil(num, 6 * v + 1)];
    if (x === "sin-rigidez" || y === "sin-rigidez") sueltos.push(v);
    if (x !== "si" && y !== "si") {
      terreno += mv;
      continue;
    }
    nudos.push(v);
    m.push(mv);
    libres.push([x === "si", y === "si"]);
  }
  if (!(escala > 0)) {
    diag.error("modal/sin-masa", "El análisis modal no tiene masa: los casos que hacen de masa no tienen cargas verticales y no hay masas puestas en los nudos.");
    return null;
  }
  if (sueltos.length) {
    const ids = sueltos.map((v) => modelo.nudos[v]!.id);
    diag.error("modal/masa-sin-rigidez", `Hay masa en nudos sin nada que los sujete en horizontal (${listaIds(ids)}): el análisis modal no se puede hacer.`, ids);
    return null;
  }
  if (!nudos.length) {
    diag.error("modal/sin-masa", "Ningún nudo con masa se puede mover: la de los casos que hacen de masa va entera al terreno.");
    return null;
  }
  // Un nudo sin nivel (las filas intermedias de un muro), al más cercano de los que se mueven
  const usado = new Uint8Array(def.niveles.length);
  for (const v of nudos) if (def.nivel[v]! >= 0) usado[def.nivel[v]!] = 1;
  if (!usado.includes(1)) usado.fill(1);
  const nivelDe = nudos.map((v) => {
    const dado = def.nivel[v]!;
    if (dado >= 0) return dado;
    let [mejor, dMin] = [-1, Infinity];
    def.niveles.forEach((n, i) => {
      const d = Math.abs(n.z - xyz[3 * v + 2]!);
      if (usado[i] && (d < dMin - TOL_COTA || (d <= dMin + TOL_COTA && n.z > def.niveles[mejor]!.z))) [mejor, dMin] = [i, d];
    });
    return mejor;
  });

  // 2. Una masa negativa (el reparto de una carga hacia arriba) se absorbe en su nivel, sin cambiar su total
  const positiva = new Float64Array(def.niveles.length);
  const negativa = new Float64Array(def.niveles.length);
  nudos.forEach((_, i) => ((m[i]! > 0 ? positiva : negativa)[nivelDe[i]!]! += m[i]!));
  const malos = def.niveles.filter((_, k) => -negativa[k]! > NEGATIVA_ADMISIBLE * positiva[k]!);
  if (malos.length) {
    diag.error("modal/masa-no-positiva", `La masa de algunos nudos de ${malos.map((n) => n.id).join(", ")} sale negativa: los casos que hacen de masa tienen cargas hacia arriba.`, malos.map((n) => n.id));
    return null;
  }
  const quedan: number[] = [];
  nudos.forEach((_, i) => {
    if (!(m[i]! > 0)) return;
    const k = nivelDe[i]!;
    if (negativa[k]! < 0) m[i]! *= (positiva[k]! + negativa[k]!) / positiva[k]!;
    quedan.push(i);
  });

  // 3. Los niveles con masa: centro de masas, inercia de giro y caja en planta
  const enDiafragma = new Int32Array(nn).fill(-1);
  def.niveles.forEach((n, k) => {
    if (n.diafragma === undefined) return;
    const r = restricciones[n.diafragma]!;
    for (const v of [r.maestro, ...r.esclavos]) enDiafragma[v] = k;
  });
  for (let cambia = true; cambia; ) {
    cambia = false;
    for (const r of restricciones) {
      if (r.tipo !== "enlace-rigido" || enDiafragma[r.maestro]! < 0) continue;
      for (const s of r.esclavos)
        if (enDiafragma[s]! < 0) {
          enDiafragma[s] = enDiafragma[r.maestro]!;
          cambia = true;
        }
    }
  }
  const indice = new Int32Array(def.niveles.length).fill(-1);
  const niveles: DiafragmaModal[] = [];
  const porNivel: number[][] = [];
  def.niveles.forEach((n, k) => {
    const suyos = quedan.filter((i) => nivelDe[i] === k);
    if (!suyos.length) return;
    let [mk, sx, sy, sz, rep] = [0, 0, 0, 0, 0];
    const caja: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const i of suyos) {
      const v = nudos[i]!;
      const [x, y, z] = [xyz[3 * v]!, xyz[3 * v + 1]!, xyz[3 * v + 2]!];
      mk += m[i]!;
      sx += m[i]! * x;
      sy += m[i]! * y;
      sz += m[i]! * z;
      if (n.diafragma !== undefined && enDiafragma[v] !== k) rep += m[i]!;
      caja[0] = Math.min(caja[0], x);
      caja[1] = Math.min(caja[1], y);
      caja[2] = Math.max(caja[2], x);
      caja[3] = Math.max(caja[3], y);
    }
    const cm: [number, number] = [sx / mk, sy / mk];
    let J = 0;
    for (const i of suyos) J += m[i]! * ((xyz[3 * nudos[i]!]! - cm[0]) ** 2 + (xyz[3 * nudos[i]! + 1]! - cm[1]) ** 2);
    const maestro = n.diafragma === undefined ? -1 : restricciones[n.diafragma]!.maestro;
    const z = maestro >= 0 ? xyz[3 * maestro + 2]! : Math.abs(sz / mk - n.z) <= TOL_COTA ? n.z : sz / mk;
    indice[k] = niveles.length;
    niveles.push({ restriccion: n.diafragma ?? -1, id: n.id, maestro, z, masa: mk, cm, J, repartida: rep, caja });
    porNivel.push(suyos);
  });

  // 4. Las componentes con inercia
  const de: number[] = [];
  const eje: number[] = [];
  const raiz: number[] = [];
  quedan.forEach((i, j) => {
    for (const c of [0, 1] as const) {
      if (!libres[i]![c]) continue;
      de.push(j);
      eje.push(c);
      raiz.push(Math.sqrt(m[i]!));
    }
  });
  const par = niveles.map((n, k): boolean | null => {
    if (n.maestro >= 0) return num.tipo[6 * n.maestro + 5] === TipoGdl.Libre ? true : null;
    const libre = porNivel[k]!.every((i) => libres[i]![0] && libres[i]![1]);
    return libre && n.J > 1e-12 * n.masa * geo.tamano ** 2 ? false : null;
  });
  let [mt, cx, cy, rep] = [0, 0, 0, 0];
  for (const n of niveles) {
    mt += n.masa;
    cx += n.masa * n.cm[0];
    cy += n.masa * n.cm[1];
    rep += n.repartida;
  }
  return {
    g,
    masas: { total, diafragmas: mt, terreno, repartida: rep },
    cm: [cx / mt, cy / mt],
    niveles,
    nudos: Uint32Array.from(quedan.map((i) => nudos[i]!)),
    masa: Float64Array.from(quedan.map((i) => m[i]!)),
    nivel: Int32Array.from(quedan.map((i) => indice[nivelDe[i]!]!)),
    de: Uint32Array.from(de),
    eje: Uint8Array.from(eje),
    raiz: Float64Array.from(raiz),
    par,
    periodoMinimo: def.periodoMinimo ?? 0,
  };
}

const punto = (a: Float64Array, b: Float64Array): number => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return s;
};

/** y ← y − c·q. Con índices sueltos: con una desestructuración en estos bucles, Bun los deja sin optimizar (×8). */
function restar(y: Float64Array, c: number, q: Float64Array): void {
  for (let i = 0; i < y.length; i++) y[i]! -= c * q[i]!;
}

/** y ← y − Σ (qᵀy)·q, dos veces (Gram–Schmidt clásico repetido); suma en `h` los coeficientes. */
function ortogonalizar(y: Float64Array, base: readonly Float64Array[], h?: Float64Array): void {
  const c = new Float64Array(base.length);
  for (let vuelta = 0; vuelta < 2; vuelta++) {
    for (let k = 0; k < base.length; k++) c[k] = punto(base[k]!, y);
    for (let k = 0; k < base.length; k++) restar(y, c[k]!, base[k]!);
    if (h) for (let k = 0; k < base.length; k++) h[k]! += c[k]!;
  }
}

/** Los modos y los complementos del plan, en fuerzas nodales. null si no salen, con el error en `diag`. */
export function modosNudos(plan: PlanNudos, geo: Geometria, num: Numeracion, resolver: Resolver, diag: Diagnosticos): { modos: FormaNudos[]; complementos: FormaNudos[]; residual: [number, number] } | null {
  const { de, eje, raiz, nudos } = plan;
  const N = de.length;
  const n = num.nEcuaciones;
  const P = 6 * num.nNudos;
  const gdl = (i: number) => 6 * nudos[de[i]!]! + eje[i]!;

  /** C·y de cada y. */
  const aplicar = (ys: readonly Float64Array[]): Float64Array[] => {
    const B = new Float64Array(n * ys.length);
    const f = new Float64Array(P);
    const b = new Float64Array(P);
    ys.forEach((y, k) => {
      f.fill(0);
      for (let i = 0; i < N; i++) f[gdl(i)] = raiz[i]! * y[i]!;
      fuerzasIndependientes(num, f, b);
      for (let e = 0; e < n; e++) B[n * k + e] = b[num.gdlDeEcuacion[e]!]!;
    });
    const { X } = resolver(B, ys.length, false);
    const uI = new Float64Array(P);
    const u = new Float64Array(P);
    return ys.map((_, k) => {
      for (let e = 0; e < n; e++) uI[num.gdlDeEcuacion[e]!] = X[n * k + e]!;
      desplazamientosFisicos(num, uI, u);
      const r = new Float64Array(N);
      for (let i = 0; i < N; i++) r[i] = raiz[i]! * u[gdl(i)]!;
      return r;
    });
  };

  // Los movimientos del suelo: √m·r en X, en Y y el giro alrededor del centro de masas
  const r = [0, 1, 2].map((d) => {
    const v = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const nd = nudos[de[i]!]!;
      if (d === 2) v[i] = raiz[i]! * (eje[i] === 0 ? -(geo.xyz[3 * nd + 1]! - plan.cm[1]) : geo.xyz[3 * nd]! - plan.cm[0]);
      else if (eje[i] === d) v[i] = raiz[i]!;
    }
    return v;
  });
  const totales = r.map((v) => punto(v, v));

  // El espacio de Krylov, por bloques
  const base: Float64Array[] = [];
  const H: Float64Array[] = []; // H[j] = Qᵀ·C·q_j
  /** Añade al espacio lo que cada vector tiene de nuevo; `escala`, la norma por debajo de la cual es redondeo. */
  const ampliar = (ys: Float64Array[], escala: number, R?: Float64Array[]): number => {
    const antes = base.length;
    ys.forEach((y, j) => {
      const inicial = Math.sqrt(punto(y, y));
      const h = new Float64Array(base.length);
      ortogonalizar(y, base, h);
      if (R) R[j] = h.slice(antes);
      const queda = Math.sqrt(punto(y, y));
      if (!(queda > Math.max(TOL_DEFLACION * inicial, escala))) return;
      for (let i = 0; i < N; i++) y[i]! /= queda;
      base.push(y);
      if (R) R[j] = Float64Array.from([...R[j]!, queda]);
    });
    return base.length - antes;
  };
  ampliar(r.map((v) => v.slice()), 0);
  const tope = Math.min(N, BASE_MAXIMA);
  let desde = 0;
  let lambdaMax = 0;
  /** Los pares de Ritz convergidos, de mayor a menor λ, sin saltarse ninguno. */
  let pares: { lambda: number; s: Float64Array; gamma: [number, number, number] }[] = [];
  // r·q: los movimientos del suelo están en el primer bloque, así que con él basta para las participaciones
  const enBase = r.map((v) => base.map((q) => punto(v, q)));
  let mirar = 4 * base.length;
  const lambdaCorte = (plan.periodoMinimo / (2 * Math.PI)) ** 2;
  for (;;) {
    const bloque = base.slice(desde);
    const W = aplicar(bloque);
    if (!W.every((w) => w.every(Number.isFinite))) {
      diag.error("modal/flexibilidad-no-valida", "Las resoluciones del análisis modal dan valores no finitos.");
      return null;
    }
    const nb = base.length;
    for (const w of W) {
      const h = new Float64Array(nb);
      ortogonalizar(w, base, h);
      H.push(h);
      lambdaMax = Math.max(lambdaMax, Math.sqrt(punto(h, h)));
    }
    // Lo que sobresale del espacio: el bloque siguiente, con R tal que W = Q_nuevo·R
    const R: Float64Array[] = [];
    const nuevos = ampliar(W, 1e-15 * lambdaMax, R);
    const fin = nuevos === 0 || base.length > tope;
    if (fin || nb >= mirar) {
      mirar = Math.max(nb + 4 * nuevos, 1.2 * nb);
      const A = new Float64Array(nb * nb);
      for (let j = 0; j < nb; j++) for (let i = 0; i < H[j]!.length; i++) A[nb * i + j] = H[j]![i]!;
      // C es simétrica: H[j] sólo llega hasta el bloque de j, y lo de debajo es su traspuesto
      for (let j = 0; j < nb; j++) for (let i = 0; i < j; i++) A[nb * j + i] = A[nb * i + j]!;
      for (let j = desde; j < nb; j++) for (let i = desde; i < j; i++) A[nb * i + j] = A[nb * j + i] = 0.5 * (H[j]![i]! + H[i]![j]!);
      const { valores, vectores } = jacobi(A, nb);
      const orden = Array.from({ length: nb }, (_, k) => k).sort((a, b) => valores[b]! - valores[a]!);
      pares = [];
      const suma: [number, number] = [0, 0];
      let completo = false;
      for (const k of orden) {
        const lambda = valores[k]!;
        if (!(lambda > 1e-13 * valores[orden[0]!]!)) break;
        // ‖C·y − λ·y‖ = ‖R·s‖, con s las componentes en el último bloque
        const res = new Float64Array(nuevos);
        R.forEach((col, j) => col.forEach((v, i) => (res[i]! += v * vectores[nb * (desde + j) + k]!)));
        if (!(Math.sqrt(punto(res, res)) <= TOL_RITZ * lambda)) break;
        const s = Float64Array.from({ length: nb }, (_, j) => vectores[nb * j + k]!);
        const gamma = enBase.map((v) => v.reduce((t, x, j) => t + x * s[j]!, 0)) as [number, number, number];
        suma[0] += totales[0]! > 0 ? gamma[0] ** 2 / totales[0]! : 0;
        suma[1] += totales[1]! > 0 ? gamma[1] ** 2 / totales[1]! : 0;
        pares.push({ lambda, s, gamma });
        if (lambda < lambdaCorte || lambdaCorte === 0) completo = [0, 1].every((d) => totales[d] === 0 || suma[d]! >= MASA_OBJETIVO);
        if (completo) break;
      }
      if (completo || fin) break;
    }
    desde = nb;
  }
  if (!pares.length) {
    diag.error("modal/no-converge", "El análisis modal no encuentra ningún modo de vibración: el modelo está mal condicionado o su masa no se puede mover.");
    return null;
  }

  // Los que se dan: los que mueven masa, y como mucho MODOS_MAXIMOS
  const conMasa = pares
    .map((p) => ({ ...p, efectiva: p.gamma.map((v, d) => (totales[d]! > 0 ? v ** 2 / totales[d]! : 0)) as [number, number, number] }))
    .filter((p, i) => i === 0 || Math.max(p.efectiva[0], p.efectiva[1]) >= MASA_MODO_MINIMA || p.efectiva[2] >= GIRO_MODO_MINIMO);
  const elegidos = new Set([...conMasa].sort((a, b) => Math.max(b.efectiva[0], b.efectiva[1]) - Math.max(a.efectiva[0], a.efectiva[1])).slice(0, MODOS_MAXIMOS));
  const inercia = (y: Float64Array, escala: number): Float64Array => {
    const f = new Float64Array(2 * nudos.length);
    for (let i = 0; i < N; i++) f[2 * de[i]! + eje[i]!] = escala * raiz[i]! * y[i]!;
    return f;
  };
  const w = [r[0]!.slice(), r[1]!.slice()];
  const modos = conMasa
    .filter((p) => elegidos.has(p))
    .map((p): FormaNudos => {
      const y = new Float64Array(N);
      p.s.forEach((sj, j) => {
        const q = base[j]!;
        for (let i = 0; i < N; i++) y[i]! += sj * q[i]!;
      });
      for (const d of [0, 1] as const) for (let i = 0; i < N; i++) w[d]![i]! -= p.gamma[d] * y[i]!;
      // Signo: Γ ≥ 0 en la traslación con más masa efectiva; si no se traslada, en el giro
      const d = Math.max(p.efectiva[0], p.efectiva[1]) > 1e-12 ? (p.efectiva[0] >= p.efectiva[1] ? 0 : 1) : 2;
      const s = p.gamma[d]! < 0 ? -1 : 1;
      return { omega2: 1 / p.lambda, participacion: p.gamma.map((v) => s * v) as [number, number, number], masaEfectiva: p.efectiva, inercia: inercia(y, s / p.lambda) };
    });

  // La masa que falta, por dirección
  const complementos: FormaNudos[] = [];
  const residual: [number, number] = [0, 0];
  const ejes = ([0, 1] as const).filter((d) => {
    if (!(totales[d]! > 0)) return false;
    residual[d] = punto(w[d]!, w[d]!) / totales[d]!;
    return residual[d] > RESIDUAL_NULA;
  });
  if (ejes.length) {
    const qs = ejes.map((d) => w[d]!.map((v) => v / Math.sqrt(residual[d] * totales[d]!)));
    aplicar(qs).forEach((Cq, j) => {
      const d = ejes[j]!;
      const lambda = punto(qs[j]!, Cq);
      if (!(lambda > 0)) return;
      const gamma: [number, number, number] = [0, 0, 0];
      const efectiva: [number, number, number] = [0, 0, 0];
      gamma[d] = Math.sqrt(residual[d] * totales[d]!);
      efectiva[d] = residual[d];
      complementos.push({ omega2: 1 / lambda, participacion: gamma, masaEfectiva: efectiva, inercia: inercia(qs[j]!, 1 / lambda), complemento: { tipo: "residual", eje: d } });
    });
  }
  const peor = Math.max(...residual);
  if (peor > RESIDUAL_AVISO)
    diag.aviso(
      "modal/masa-residual",
      `Los modos de vibración mueven el ${(100 * (1 - residual[0])).toFixed(1)} % de la masa en X y el ${(100 * (1 - residual[1])).toFixed(1)} % en Y. La que falta se añade como una respuesta estática con la mayor aceleración del espectro, del lado de la seguridad.`,
      undefined,
      { residual },
    );

  // El par unidad de cada nivel
  plan.niveles.forEach((nv, k) => {
    const modo = plan.par[k]!;
    if (modo === null) return;
    const f = new Float64Array(2 * nudos.length);
    if (!modo)
      for (let j = 0; j < nudos.length; j++) {
        if (plan.nivel[j] !== k) continue;
        const v = nudos[j]!;
        f[2 * j] = (-plan.masa[j]! * (geo.xyz[3 * v + 1]! - nv.cm[1])) / nv.J;
        f[2 * j + 1] = (plan.masa[j]! * (geo.xyz[3 * v]! - nv.cm[0])) / nv.J;
      }
    complementos.push({ omega2: 1, participacion: [0, 0, 0], masaEfectiva: [0, 0, 0], inercia: f, ...(modo ? { parEnMaestro: 1 } : {}), complemento: { tipo: "giro", nivel: k } });
  });
  return { modos, complementos, residual };
}
