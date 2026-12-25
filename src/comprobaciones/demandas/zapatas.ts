/**
 * Fase CO5 (`docs/fem3d/comprobaciones.md` §8.9): las demandas de las zapatas aisladas.
 *
 * La zapata no está en el modelo (CO-j): el cálculo sigue con la base del pilar empotrada, y lo que
 * llega a la zapata es la reacción de esa base (`Consultas.reacciones`, cada nudo una vez: A2-47),
 * cambiada de signo (lo que el pilar hace sobre ella). Se da:
 *
 *  - **en los ejes de la zapata,** los del tramo más bajo del pilar: x según su canto h (con giro 0,
 *    +X), y a 90°;
 *  - **en la cara inferior de la zapata,** con su canto h: la base del pilar es la cara superior, así
 *    que M = M + r × H con r = (0, 0, h) (el H·h de cada dirección, con su signo). Por eso las cargas
 *    se piden con el canto (`cargas(h)`), y la reducción va caso a caso, antes de combinar: con el
 *    sismo del programa, la amplitud de M + H·h no sale de las de M y de H;
 *  - **en todas las combinaciones** (H31): las de GEO y GEO-SIS (acciones características, para el
 *    terreno: tensiones, vuelco y deslizamiento, DB SE-C 2.3.2.2) y las de ELU-PT, ELU-ACC y ELU-SIS
 *    (para el armado y el punzonamiento), las del generador, ya amplificadas por γz;
 *  - **con el sismo del programa,** los signos pésimos (VS-o): N, Mx y My con los dos signos (8
 *    ternas: la menor compresión es la peor para el vuelco y el deslizamiento y la mayor para la
 *    presión y el armado; y en una medianera, el momento hacia el lindero aunque sea el menor en valor
 *    absoluto), y Hx y Hy con el signo que aumenta su valor absoluto. No son estados simultáneos.
 *
 * Fase ZT: con la cimentación en el cálculo (`comprobaciones/enCalculo.ts`), la zapata es una losa de
 * cimentación del modelo y lo que le llega es **lo que el terreno le devuelve** (`reaccionZapata`): la
 * fuerza de sus muelles (k·(−uz)·área de cada nudo, `Consultas.terreno`) y sus reacciones horizontales,
 * reducidas al pie del pilar. Va sin el peso de la zapata (la losa va sin peso propio), que la
 * comprobación suma como siempre, y con lo que le pasan las vigas de cimentación del modelo. Lo
 * geotécnico (GEO) va sólo con eso; el armado, el cortante y el punzonamiento (ELU), además, con el
 * axil entero del pilar (`cargaPilarZapata`): lo que se llevan las vigas cruza las secciones de la
 * zapata por la viga, y no se descuenta (como la descarga de una centradora, A3-5).
 *
 * El contrato es el de las demás demandas: sólo se lee por `Consultas` (las reacciones por caso,
 * `combinar` y `sup.partir`); aquí no se aplica nunca un factor a mano (`src/pruebas/factores.test.ts`).
 */
import type { Consultas, Respuesta } from "../../compilador/consultas.ts";
import type { Material, Pilar, Seccion } from "../../compilador/fisico.ts";
import type { Vec3 } from "../../motor/modelo.ts";
import type { Situacion } from "../../combinaciones/generador.ts";
import type { Diagnostico } from "../../motor/diagnosticos.ts";
import { SITUACIONES_ELU } from "./pilares.ts";
import { cimentacionDe } from "../enCalculo.ts";

/** Las situaciones del terreno: acciones características (DB SE-C 2.3.2.2). */
export const SITUACIONES_GEO: readonly Situacion[] = ["GEO", "GEO-SIS"];

/**
 * Lo que el pilar hace sobre la zapata en una combinación, en su cara inferior y en sus ejes: N > 0
 * comprime; Hx, Hy, kN; Mx, My, los momentos como vectores (regla de la mano derecha), kN·m.
 */
export interface CargaZapata {
  comb: string;
  situacion: Situacion;
  N: number;
  Hx: number;
  Hy: number;
  Mx: number;
  My: number;
  /** R5 (F19): el par alrededor de la vertical que da el pilar, kN·m (su signo no cuenta). */
  Mz?: number;
  /** Con el sismo del programa: unos signos pésimos de la combinación, no un estado simultáneo (VS-o). */
  pesimos?: true;
}

export interface CargasZapata {
  geo: CargaZapata[];
  elu: CargaZapata[];
  /** CO5-j: las de la ELS cuasipermanente (la fisuración de las vigas centradoras); vacía sin ellas. */
  cp?: CargaZapata[];
}

export interface DemandasZapata {
  pilar: string;
  /** Fase ZT: la losa del modelo que es la zapata (con la cimentación en el cálculo). */
  losa?: string;
  /** La planta de la base del pilar (la cara superior de la zapata). */
  planta: string;
  /** El eje del pilar en su base (el nudo de su reacción), m. */
  punto: Vec3;
  /** Giro de los ejes de la zapata (los del canto h del pilar), grados desde +X. */
  giro: number;
  /** La sección del tramo más bajo, y sus lados según los ejes de la zapata, m (circular: su diámetro). */
  seccion: Seccion;
  material: Material | undefined;
  cx: number;
  cy: number;
  circular: boolean;
  /** Combinaciones de cada grupo de situaciones. */
  combinaciones: { geo: number; elu: number };
  /** Las cargas en la cara inferior de una zapata de canto h (m). */
  cargas(h: number): CargasZapata;
  /**
   * CO5-j6: por caso base, [Hx, Hy, N, Mx, My, 0] en la cara inferior de una zapata de canto h (lo que
   * `cargas` combina). Sin él (unas demandas hechas a mano), no hay casos base.
   */
  porCaso?(h: number): Float64Array;
  /**
   * CO5-j6: `cargas` con el axil de cada caso base menos `dN[k]` (lo que le descargan las vigas
   * centradoras, por caso base, kN): la descarga se combina con las cargas del pilar, con una sola
   * amplitud del sismo para todo (VS-o), no sumando las pésimas de cada viga.
   */
  cargasCon?(h: number, dN: Float64Array): CargasZapata;
  /**
   * A3-5: con las descargas de las centradoras que le llegan (`conDescargas`), `porCaso` es el del pilar
   * descargado y éste, el de sin descargar: la zapata se comprueba «con y sin», y sus propias
   * centradoras, también con los dos.
   */
  porCasoSinDescarga?(h: number): Float64Array;
  /** Fase ZT: como `porCaso`, con el axil entero del pilar (sin lo que se llevan las vigas de cimentación del modelo). */
  porCasoPilar?(h: number): Float64Array;
  /**
   * A3-5: una magnitud escalar por caso base (`v[k]`, lineal en las cargas: la descarga de una viga
   * centradora, la reacción del terreno), en cada combinación de cada grupo: su valor; con el sismo del
   * programa, los dos signos de su propia amplitud (VS-o), S + A y S − A.
   */
  combinarEscalar?(v: Float64Array): EscalarCombinado;
}

/** A3-5: los valores de una magnitud escalar en cada combinación. */
export interface ValoresCombinacion {
  comb: string;
  situacion: Situacion;
  valores: number[];
}
export interface EscalarCombinado {
  geo: ValoresCombinacion[];
  elu: ValoresCombinacion[];
  cp: ValoresCombinacion[];
}

/** Los pilares que llevan zapata: los que tienen reacción en su base (no los apeados ni los que nacen en una losa de cimentación). */
export function pilaresConZapata(q: Consultas): string[] {
  const con = q.objetosReaccion().filter((o) => o.tipo === "pilar").map((o) => o.id);
  // Fase ZT: y los que se apoyan en su zapata, que va en el cálculo
  const cim = cimentacionDe(q);
  if (!cim) return con;
  const todos = new Set([...con, ...cim.zapatas.keys(), ...cim.pilaresCombinada.keys()]);
  return (q.fisico.pilares ?? []).map((p) => p.id).filter((id) => todos.has(id));
}

/**
 * Fase ZT: lo que el terreno devuelve a la zapata `losa` (una losa de cimentación del modelo) del
 * pilar `id`, por caso, reducido al pie del pilar, como la reacción de su base: lo vertical, de sus
 * muelles (k·(−uz)·área, sólo los de la losa: en el nudo de su borde por el que sale una viga de
 * cimentación, lo de la viga es de la viga); lo horizontal y el giro, de sus apoyos.
 */
export function reaccionZapata(q: Consultas, id: string, losa: string): Respuesta<{ punto: Vec3; resultante: Float64Array }> {
  const t = q.terreno(losa);
  if (!t.valido) return t;
  const h = q.reacciones(losa);
  if (!h.valido) return h;
  const T = t.valor;
  const P = T.pilares.find((x) => x.id === id)?.punto;
  if (!P) return { valido: false, diagnosticos: [{ codigo: "comprobacion/zapata-sin-pilar", severidad: "error", mensaje: `El pilar ${id} no se apoya en su zapata ${losa} del cálculo.`, ids: [id, losa] }] };
  const nb = h.valor.resultante.length / 6;
  const n = T.nudos.length;
  const C = h.valor.punto;
  const R = new Float64Array(6 * nb);
  for (let k = 0; k < nb; k++) {
    const H = h.valor.resultante.subarray(6 * k, 6 * k + 6);
    let [Fz, Mx, My] = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const f = T.balasto * -T.uz[k * n + i]! * T.areas[i]!;
      const [rx, ry] = [T.puntos[i]![0] - P[0], T.puntos[i]![1] - P[1]];
      Fz += f;
      Mx += ry * f;
      My -= rx * f;
    }
    // Lo horizontal, de sus apoyos: Fx, Fy y Mz respecto al pie del pilar (y el brazo vertical, si lo hay)
    const [dx, dy, dz] = [C[0] - P[0], C[1] - P[1], C[2] - P[2]];
    R[6 * k] = H[0]!;
    R[6 * k + 1] = H[1]!;
    R[6 * k + 2] = Fz;
    R[6 * k + 3] = Mx - dz * H[1]!;
    R[6 * k + 4] = My + dz * H[0]!;
    R[6 * k + 5] = H[5]! + dx * H[1]! - dy * H[0]!;
  }
  return { valido: true, valor: { punto: P, resultante: R }, diagnosticos: [] };
}

/**
 * Fase ZT: la carga entera del pilar sobre su zapata del cálculo, por caso, como la reacción de una base
 * empotrada en el pie del pilar (su nudo en la losa de la zapata): de los esfuerzos de la base de su
 * tramo más bajo, cambiados de signo, en ejes globales, y llevados de la sección (encima de su zona
 * rígida) al pie. Es lo que le llega a la zapata antes de lo que se llevan las vigas de cimentación: la zapata se
 * arma también con ella (`demandasZapata`). Sin vigas, es lo que devuelve el terreno (`reaccionZapata`).
 */
export function cargaPilarZapata(q: Consultas, p: Pilar): Respuesta<Float64Array> {
  const r = q.cargaPiePilar(p.id);
  if (!r.valido) return r;
  if (!r.valor) return { valido: false, diagnosticos: [{ codigo: "comprobacion/zapata-sin-pilar", severidad: "error", mensaje: `El pilar ${p.id} no tiene tramo sobre su zapata.`, ids: [p.id] }] };
  return { valido: true, valor: r.valor, diagnosticos: [] };
}

/**
 * Lo que un pilar da a su cimentación, por caso, como la reacción de su base en `punto`: con su zapata
 * aislada en el cálculo, lo que el terreno le devuelve (`reaccionZapata`); en una combinada del cálculo
 * (ZT2), la carga de su pie, que la zapata rígida reparte entre todos; si no, la reacción de su base.
 */
export function reaccionBase(q: Consultas, id: string): Respuesta<{ punto: Vec3; resultante: Float64Array }> {
  const cim = cimentacionDe(q);
  const losa = cim?.zapatas.get(id);
  if (losa) return reaccionZapata(q, id, losa);
  const zc = cim?.pilaresCombinada.get(id);
  if (!zc) return q.reacciones(id);
  const t = q.terreno(zc);
  if (!t.valido) return t;
  const punto = t.valor.pilares.find((x) => x.id === id)?.punto;
  if (!punto) return { valido: false, diagnosticos: [{ codigo: "comprobacion/zapata-sin-pilar", severidad: "error", mensaje: `El pilar ${id} no se apoya en su zapata ${zc} del cálculo.`, ids: [id, zc] }] };
  const r = cargaPilarZapata(q, q.fisico.pilares!.find((x) => x.id === id)!);
  return r.valido ? { valido: true, valor: { punto, resultante: r.valor }, diagnosticos: [] } : r;
}

/** La sección del tramo más bajo de un pilar (la planta de su cabeza es la de encima de `desde`). */
function seccionBase(q: Consultas, p: Pilar): Seccion | undefined {
  const plantas = q.fisico.plantas;
  const k = plantas.findIndex((x) => x.id === p.desde);
  const cabeza = k > 0 ? plantas[k - 1]!.id : undefined;
  const id = p.tramos?.find((t) => t.planta === cabeza)?.seccion ?? p.seccion;
  return q.fisico.secciones.find((s) => s.id === id);
}

/**
 * Los lados del pilar sobre su zapata según el canto h (x) y el ancho b (y), m; null si no es
 * rectangular, circular ni un perfil de acero. Un perfil de acero, por su caja h × b (un tubo circular,
 * por su diámetro): sin la placa de anclaje, que no está en el modelo, es lo del lado seguro (la placa,
 * mayor, acorta el vuelo de la zapata y alarga el perímetro de punzonamiento).
 */
export function ladosPilarZapata(s: Seccion): { cx: number; cy: number; circular: boolean } | null {
  if (s.forma === "rectangular") return { cx: s.h, cy: s.b, circular: false };
  if (s.forma === "circular") return { cx: s.D, cy: s.D, circular: true };
  if (s.forma === "I" || s.forma === "perfil") {
    const [h, b] = [s.perfil.h * 1e-3, s.perfil.b * 1e-3];
    if (!(h > 0 && b > 0)) return null;
    return s.forma === "perfil" && s.serie === "CHS" ? { cx: h, cy: h, circular: true } : { cx: h, cy: b, circular: false };
  }
  return null;
}
const lados = ladosPilarZapata;

/** Las demandas de la zapata de un pilar (un pilar con reacción en su base). */
export function demandasZapata(q: Consultas, id: string): Respuesta<DemandasZapata> {
  const p = q.fisico.pilares?.find((x) => x.id === id);
  if (!p) return { valido: false, diagnosticos: [{ codigo: "consulta/no-existe", severidad: "error", mensaje: `No hay ningún pilar «${id}».`, ids: [id] }] };
  // Fase ZT: con su zapata en el cálculo, lo que le devuelve el terreno
  const losa = cimentacionDe(q)?.zapatas.get(id);
  const rr = reaccionBase(q, id);
  if (!rr.valido) return rr;
  const seccion = seccionBase(q, p);
  if (!seccion) return { valido: false, diagnosticos: [{ codigo: "comprobacion/sin-seccion", severidad: "error", mensaje: `El tramo más bajo de ${id} no tiene sección.`, ids: [id] }] };
  const material = q.fisico.materiales.find((m) => m.id === seccion.material);
  const l = lados(seccion);
  const diagnosticos: Diagnostico[] = [];
  const combs = (situaciones: readonly Situacion[]) => {
    const r = q.combinaciones({ situaciones });
    if (!r.valido) return r;
    diagnosticos.push(...r.diagnosticos);
    return { valido: true as const, valor: r.valor };
  };
  const cg = combs(SITUACIONES_GEO);
  if (!cg.valido) return cg;
  const ce = combs(SITUACIONES_ELU);
  if (!ce.valido) return ce;
  // CO5-j: la ELS cuasipermanente, para la fisuración de las vigas centradoras (sin ella, no se comprueba)
  const rcp = q.combinaciones({ situaciones: ["ELS-CP"] });
  const cp = rcp.valido ? rcp.valor : [];
  const giro = p.giro ?? 0;
  const t = (giro * Math.PI) / 180;
  const [c, s] = [Math.cos(t), Math.sin(t)];
  const R = rr.valor.resultante;
  const nb = R.length / 6;
  // Fase ZT: con el axil entero del pilar (sin lo que se llevan las vigas de cimentación) y los momentos
  // y lo horizontal del terreno (con el centrado de las vigas): el armado, el cortante y el punzonamiento
  // de la zapata, «con y sin» lo que se llevan, como las centradoras (A3-5)
  let Rpilar: Float64Array | null = null;
  if (losa) {
    const k = cargaPilarZapata(q, p);
    if (!k.valido) return k;
    Rpilar = R.slice();
    for (let i = 0; i < nb; i++) Rpilar[6 * i + 2] = k.valor[6 * i + 2]!;
  }
  const cache = new Map<number, CargasZapata>();
  const casos = new Map<string, Float64Array>();
  /** Por caso base: [Hx, Hy, N, Mx, My, Mz] sobre la zapata, en sus ejes y en su cara inferior (R5, F19: antes, Mz = 0). */
  const porCaso = (h: number): Float64Array => porCasoDe(R, h, "");
  const porCasoDe = (R: Float64Array, h: number, clave: string): Float64Array => {
    const hit = casos.get(clave + h);
    if (hit) return hit;
    const v = new Float64Array(6 * nb);
    for (let k = 0; k < nb; k++) {
      const [Fx, Fy, Fz, Mx, My, Mz] = [R[6 * k]!, R[6 * k + 1]!, R[6 * k + 2]!, R[6 * k + 3]!, R[6 * k + 4]!, R[6 * k + 5]!];
      // La carga es la reacción cambiada de signo; en los ejes de la zapata
      const Hx = -(c * Fx + s * Fy);
      const Hy = -(-s * Fx + c * Fy);
      const mx = -(c * Mx + s * My);
      const my = -(-s * Mx + c * My);
      v[6 * k] = Hx;
      v[6 * k + 1] = Hy;
      v[6 * k + 2] = Fz;
      v[6 * k + 3] = mx - h * Hy;
      v[6 * k + 4] = my + h * Hx;
      v[6 * k + 5] = -Mz;
    }
    casos.set(clave + h, v);
    return v;
  };
  /** Las cargas de unas por caso base, combinación a combinación. */
  const combinadas = (v: Float64Array): CargasZapata => {
    const de = (lista: readonly { id: string; situacion: Situacion; factores: Float64Array }[]): CargaZapata[] => {
      const r: CargaZapata[] = [];
      for (const cb of lista) {
        if (q.sup.esLineal(cb.factores)) {
          const x = q.combinar(v, 6, cb.factores);
          r.push({ comb: cb.id, situacion: cb.situacion, N: x[2]!, Hx: x[0]!, Hy: x[1]!, Mx: x[3]!, My: x[4]!, Mz: x[5]! });
          continue;
        }
        const { estatica: S, sismo: A } = q.sup.partir(v, 6, cb.factores);
        const aumentado = (i: number) => S[i]! + (S[i]! >= 0 ? 1 : -1) * A[i]!;
        const signos = (i: number) => (A[i] ? [S[i]! + A[i]!, S[i]! - A[i]!] : [S[i]!]);
        const vistos = new Set<string>();
        for (const N of signos(2))
          for (const Mx of signos(3))
            for (const My of signos(4)) {
              const k = `${N}|${Mx}|${My}`;
              if (vistos.has(k)) continue;
              vistos.add(k);
              r.push({ comb: cb.id, situacion: cb.situacion, N, Hx: aumentado(0), Hy: aumentado(1), Mx, My, Mz: aumentado(5), pesimos: true });
            }
      }
      return r;
    };
    return { geo: de(cg.valor), elu: de(ce.valor), cp: de(cp) };
  };
  const cargas = (h: number): CargasZapata => {
    const hit = cache.get(h);
    if (hit) return hit;
    const x = combinadas(porCaso(h));
    // ZT: el armado, también con el axil entero del pilar
    if (Rpilar) x.elu = [...x.elu, ...combinadas(porCasoDe(Rpilar, h, "pilar")).elu];
    cache.set(h, x);
    return x;
  };
  const cargasCon = (h: number, dN: Float64Array): CargasZapata => {
    const v = porCaso(h).slice();
    for (let k = 0; k < nb; k++) v[6 * k + 2]! -= dN[k] ?? 0;
    return combinadas(v);
  };
  const combinarEscalar = (v: Float64Array): EscalarCombinado => {
    const de = (lista: readonly { id: string; situacion: Situacion; factores: Float64Array }[]): ValoresCombinacion[] =>
      lista.map((cb) => {
        if (q.sup.esLineal(cb.factores)) return { comb: cb.id, situacion: cb.situacion, valores: [q.combinar(v, 1, cb.factores)[0]!] };
        const { estatica: S, sismo: A } = q.sup.partir(v, 1, cb.factores);
        return { comb: cb.id, situacion: cb.situacion, valores: A[0] ? [S[0]! + A[0]!, S[0]! - A[0]!] : [S[0]!] };
      });
    return { geo: de(cg.valor), elu: de(ce.valor), cp: de(cp) };
  };
  return {
    valido: true,
    valor: {
      pilar: id,
      ...(losa ? { losa } : {}),
      planta: p.desde,
      punto: rr.valor.punto,
      giro,
      seccion,
      material,
      cx: l?.cx ?? 0,
      cy: l?.cy ?? 0,
      circular: l?.circular ?? false,
      combinaciones: { geo: cg.valor.length, elu: ce.valor.length },
      cargas,
      porCaso,
      ...(Rpilar ? { porCasoPilar: (h: number) => porCasoDe(Rpilar!, h, "pilar") } : {}),
      cargasCon,
      combinarEscalar,
    },
    diagnosticos,
  };
}
