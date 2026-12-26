/**
 * Fase MU4 (`docs/fem3d/muros.md` §4.4 y §11): la zapata corrida de un muro. Está fuera del modelo
 * (MU-h), como las aisladas: la base del muro sigue empotrada y la zapata se comprueba con lo que el
 * muro le da.
 *
 * **Lo que recibe** (`demandasCorrida`): el perfil de la base del muro (`Consultas.perfilBaseMuro`),
 * por metro, y lo que añaden los pilares que arrancan en ella (`pilaresEnBaseMuro`); en todas las
 * combinaciones de GEO (terreno) y de ELU (armado), **por ventanas de 1 m cada 0,25 m** (MU-i): la
 * carga no es uniforme a lo largo del muro (MU-3) y la resultante del tramo entre su largo queda del
 * lado inseguro. En los ejes del tramo, por metro: N > 0 comprime; M > 0 lleva la resultante hacia la
 * derecha del muro (tracciona su cara izquierda, como el mx de sus franjas); H > 0, hacia la derecha.
 * A la cara inferior de la zapata, M + H·h, caso a caso antes de combinar.
 *
 * **La sección** no es centrada por definición: un vuelo a cada lado (`armadoCorridas.ts`). Con la
 * resultante fuera del centro, tres maneras de equilibrarla, por tramo:
 *  - **lineal:** la presión del terreno, trapecial o triangular (DB SE-C 4.3), sobre el ancho
 *    equivalente B − 2e frente a la admisible; vuelco y deslizamiento, informativos si un forjado
 *    sujeta el muro (MU-j).
 *  - **uniforme** (MU-j, la medianera sin centradoras): presión uniforme; el par que falta, N·e, lo
 *    pone el muro, cuyo arranque se comprueba con él (con el armado del muro), y lo cierran un tirante
 *    en el forjado que lo sujeta y el rozamiento de la zapata, que se comprueba con esa fuerza de más.
 *    Sin forjado que lo sujete, no vale.
 *  - **centradoras:** cada viga centradora, perpendicular al muro hasta un pilar interior, equilibra
 *    el trozo de muro que le toca (hasta la mitad de la distancia a la siguiente): con N y M los de ese
 *    trozo, Q = (N·yc − M)/(ℓ − yc) (yc, el centro de la zapata desde el eje del muro; ℓ, el pilar
 *    interior). La zapata recibe N + Q, con presión uniforme; el pilar interior se descarga Q (lineal
 *    en las cargas: por caso base, como CO5-j6), y la viga lleva Q de cortante y Q·(ℓ − cara) de
 *    momento en la cara de la zapata, y se comprueba con `vigasAtado.ts`.
 *
 * **El hormigón,** por metro, con la presión neta de las cargas de cálculo: cada vuelo, rígido (v ≤ 2h:
 * biela y tirante, EHE-08 58.4.1.1) o flexible (flexión en la sección a 0,15·t dentro de la cara y
 * cortante a un canto útil); la cara superior del vuelo que despega, con su peso y sus tierras, frente
 * a la tracción del hormigón en masa; la zapata bajo un hueco que llega a la base, como viga entre las
 * jambas; cuantías, separaciones y anclaje.
 *
 * **La esquina** (§14, `esquinasCorrida.ts`): en un quiebro, las ventanas que llegan a la junta de los
 * dos tramos no ven la zapata (los rectángulos se solapan por dentro y no llegan por fuera). Su presión
 * es la del bloque de la esquina, de una pieza: la zapata unida a inglete en esos trozos de los dos
 * tramos, con lo que dan y su peso, uniforme o sobre su área equivalente (la parte simétrica respecto
 * a la carga). Lo demás de esas ventanas (vuelco, deslizamiento, el hormigón), por metro como siempre.
 *
 * **Un muro de fábrica** (fase FA, `docs/fem3d/fabrica.md` §13) no lleva esperas ni toma un par en su base, así
 * que su zapata sólo puede ir con reparto lineal o con centradoras; la flexión de un vuelo flexible se mira a
 * 0,25·t dentro de la cara, y no a 0,15·t (EHE-08 58.4.2.1.1); y si tira en alguna ventana no hay sólido
 * rígido que valga, porque no reparte a lo largo.
 *
 * Lo que no se comprueba no sale como «cumple»: va a `pendientes`.
 */
import { conMarcas, motivoConFijas } from "./fijas.ts";
import type { Consultas, Respuesta } from "../compilador/consultas.ts";
import type { Situacion } from "../combinaciones/generador.ts";
import { esFabrica } from "../compilador/fabrica.ts";
import type { Material, Muro } from "../compilador/fisico.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import type { ObraProyecto } from "../agente/obra.ts";
import { ventanasBase } from "../agente/muros.ts";
import type { PerfilBaseTramo } from "../compilador/franjasMuros.ts";
import { cuantiaGeometrica, DATOS_ARMADO, type ArmadoVanoViga, type BarrasZapata, type DatosArmado } from "./armado.ts";
import { areaBarrasMuro, cubre, type ArmadoMuro, type CaraMuro } from "./armadoMuros.ts";
import { corridaCompleta, textoZapataCorrida, tierrasCorrida, vuelosDeTramo, type CentradoraCorrida, type CorridaCompleta, type ParrillaCorrida, type ZapataCorrida } from "./armadoCorridas.ts";
import { CANTOS, tablaBarrasZapata, tablaDe } from "./armar/zapatas.ts";
import { dentroDeZapata, type CargasCentradora } from "./dentroZapata.ts";
import { areaPorMetro, cortanteResistente, fydTirante, momentoResistente } from "./combinadas.ts";
import { capacidadFranja } from "./comprobar/muros.ts";
import { comprobarComun, geometriaComun, proponerComun, type OrigenComun } from "./corridaComun.ts";
import { AreasEquivalentes, bloquesEsquina } from "./esquinasCorrida.ts";
import { bloqueJunta, contactosMuros, type ContactoMuros, type MuroCorrida, type MuroEje } from "./juntasMuros.ts";
import { ANGULO_CENTRADORA, datosZapata, limiteDe, valorDe, type CentradoraZapata, type DatosZapata, type EsfuerzoCentradora } from "./comprobar/zapatas.ts";
import { SITUACIONES_ELU } from "./demandas/pilares.ts";
import { SITUACIONES_GEO } from "./demandas/zapatas.ts";
import { getConcrete, getFyd } from "./concreta/data/materials.ts";
import { asMinRectangular } from "./concreta/lib/calculations/cuantiaMinima.ts";
import type { CheckStatus } from "./concreta/lib/calculations/types.ts";
import type { Paso } from "./pasos.ts";
import { comprobarVigaCimentacion, proponerVigaCimentacion, type DemandasVigaCimentacion, type FilaAtado } from "./vigasAtado.ts";
import { apuntar, origenDe } from "./origenFila.ts";
import { coeficientesTerreno } from "./terrenoSituacion.ts";
import { salidaCentradora, tramosDeMuro } from "./corridasEnCalculo.ts";
import { torsionRC, type TorsionRC } from "./comprobar/torsion.ts";
import { cimentacionDe } from "./enCalculo.ts";
import { presionCorridaModelo, vigaDelModelo, type PresionTerreno } from "./terrenoEnCalculo.ts";
import { alfaPatilla } from "./patilla.ts";

/** kN/m³. */
/**
 * La mayor luz interior (m) del recinto de un muro para que se le proponga sola una zapata común: la de
 * un núcleo de escalera o de ascensor. Más allá es una losa de cimentación, que va en el modelo
 * (`Losa.cimentacion`); escrita a mano (`comun`), se comprueba con cualquier luz.
 */
export const LUZ_COMUN_PROPUESTA = 4;

export const PESO_HORMIGON_CORRIDA = 25;
/** El signo con el que el Vy del perfil de la base es la fuerza del muro sobre su zapata hacia el final del tramo (medido: `corridas.test.ts`). */
const SIGNO_HL = -1;
/** El hormigón de una zapata corrida sin el suyo ni el de la obra. */
const FCK_CORRIDA = 25;
/** mm. */
const S_MAX = 300;
/** Los vuelos que se proponen, m: de `VUELO_MINIMO_CORRIDA` a 4, cada 5 cm. */
export const VUELO_MINIMO_CORRIDA = 0.15;
const PASO_VUELO = 0.05;
const VUELO_MAXIMO = 4;
/** La carga de un pilar que arranca en el muro se reparte en este largo de su base, m. */
const HUELLA_PILAR = 0.3;
/** Por encima de la base, un forjado sujeta el muro si está al menos a esta altura, m. */
const HOLGURA_SUJECION = 0.05;

// ─── Demandas ───────────────────────────────────────────────────────────────────────────────────

/** Lo que una ventana (o un trozo) del muro da a su zapata en una combinación, por metro y en la cara inferior de la zapata. */
export interface CargaCorrida {
  comb: string;
  situacion: Situacion;
  N: number;
  M: number;
  H: number;
  /** Con el sismo del programa: unos signos pésimos, no un estado simultáneo (VS-o). */
  pesimos?: true;
}

export interface CombinacionCorrida {
  id: string;
  situacion: Situacion;
  factores: Float64Array;
}

export interface TramoCorrida {
  /** Desde 0. */
  tramo: number;
  s0: number;
  largo: number;
  /** Su primer punto y su dirección en planta. */
  A: [number, number];
  u: [number, number];
  valido: boolean;
  /** Las ventanas de 1 m cada 0,25 m: por caso base, [N, M, H] por metro en la base del muro. */
  ventanas: { desde: number; hasta: number; porCaso: Float64Array; sinMuro?: true }[];
  /** Lo que el tramo da entre dos estaciones: por caso base, [N, M, H] (kN, kN·m, kN). */
  entre(a: number, b: number): Float64Array;
  /** Lo mismo con el cortante en el plano del muro, hacia el final del tramo: por caso base, [N, M, H, HL] (kN, kN·m, kN, kN). */
  entreConPlano(a: number, b: number): Float64Array;
  /** El tramo entero: por caso base, [N, M, H, ML, HL] (kN, kN·m, kN, kN·m, kN), con ML el momento de N a lo largo del muro respecto al centro del tramo (positivo si carga más su final) y HL el cortante en el plano del muro, hacia su final. */
  entero: Float64Array;
  /** Los trozos de la base sin muro (un hueco que llega a ella), m. */
  huecos: [number, number][];
  /** La altura sobre la base a la que un forjado sujeta el muro fuera de su plano, m; null si nada lo sujeta. */
  alturaSujeta: number | null;
  /** ZT2: lo que el terreno de sus extremos (la esquina, más allá del último nudo) lleva a lo largo del muro entre dos estaciones, por caso base, kN·m (hacia su final). */
  largoTerreno?(a: number, b: number): Float64Array;
}

export interface DemandasCorrida {
  muro: string;
  planta: string;
  /** m. */
  espesor: number;
  material: Material | undefined;
  /** Fase FA: el muro es de fábrica: sin esperas, no toma un par en su base ni reparte a lo largo. */
  fabrica?: true;
  /** Cota de la base, m. */
  z: number;
  tramos: TramoCorrida[];
  /** Los pilares que arrancan en la base del muro: su carga va a esta zapata. */
  pilares: string[];
  geo: CombinacionCorrida[];
  elu: CombinacionCorrida[];
  cp: CombinacionCorrida[];
  /** Las cargas de un vector por caso base ([N, M, H] en la base del muro), en la cara inferior de una zapata de canto h. */
  cargas(v: Float64Array, h: number, lista: readonly CombinacionCorrida[]): CargaCorrida[];
  /** El tramo entero (`TramoCorrida.entero`) en cada combinación, con M en la cara inferior de una zapata de canto h; con el sismo, los signos pésimos de N, M y ML. */
  enteras(v: Float64Array, h: number, lista: readonly CombinacionCorrida[]): (CargaCorrida & { ML: number })[];
  /** Un vector de n magnitudes por caso base, en cada combinación: su parte estática y, con el sismo, la amplitud de cada una (null sin él). */
  partes(v: Float64Array, n: number, lista: readonly CombinacionCorrida[]): { comb: string; situacion: Situacion; estatica: number[]; sismo: number[] | null }[];
  /** Una magnitud escalar por caso base, en cada combinación (con el sismo, los dos signos de su amplitud). */
  escalar(v: Float64Array, lista: readonly CombinacionCorrida[]): { comb: string; situacion: Situacion; valores: number[] }[];
  /** Un bloque de la zapata (la esquina, `esquinasCorrida.ts`): por caso base, [N, Mx, My] (kN, kN·m: los momentos de N respecto a un punto, en la cara inferior), en cada combinación; con el sismo, los pares de N con cada momento que pueden darse a la vez (MU4-h), con el otro momento con sus dos signos. */
  bloques(v: Float64Array, lista: readonly CombinacionCorrida[]): { comb: string; situacion: Situacion; N: number; Mx: number; My: number; pesimos?: true }[];
  nb: number;
  /**
   * Fase ZT2: el muro va sobre su zapata en el cálculo. N y M de las ventanas y de los tramos son los que
   * devuelve el terreno (`Consultas.terrenoMuro`); en ELU y en la cuasipermanente, `cargas` da además las
   * del axil entero (con lo que se llevan sus vigas centradoras).
   */
  enCalculo?: { articulado: boolean; comun: boolean; /** Fase ZT3: las secciones de la zapata a lo largo del muro. */ largo: SeccionLargo[] };
}

/**
 * Fase ZT3 (`docs/fem3d/comprobaciones.md` §8.50): una sección de la zapata a lo largo del muro, con lo que
 * lleva en cada combinación de ELU. Los esfuerzos, de su barra en el cálculo (`Consultas.zapataMuro`; ninguno
 * con la base articulada, sin barra: la flexión a lo largo es del muro); el tirante, de la reacción
 * horizontal de la base (`tirantesBase`).
 */
export interface SeccionLargo {
  tramo: number;
  /** Su estación en el muro, m. */
  s: number;
  barra: boolean;
  /** Sin muro encima (bajo una puerta): el trozo entre las jambas, que el terreno carga por debajo. */
  hueco?: [number, number];
  /** Por combinación de ELU: [V, T, My, tirante] (kN, kN·m, kN·m, kN; My > 0 tracciona la cara de abajo y el tirante, > 0 tracciona), la parte estática y la amplitud del sismo. */
  partes(): { comb: string; situacion: Situacion; estatica: number[]; sismo: number[] | null }[];
}

const GUARDADAS = new WeakMap<Consultas, Map<string, Respuesta<DemandasCorrida>>>();

/** Las demandas de la zapata corrida de un muro con base. */
export function demandasCorrida(q: Consultas, muro: string): Respuesta<DemandasCorrida> {
  let m = GUARDADAS.get(q);
  if (!m) GUARDADAS.set(q, (m = new Map()));
  let r = m.get(muro);
  if (!r) m.set(muro, (r = calcularDemandas(q, muro)));
  return r;
}

function calcularDemandas(q: Consultas, muro: string): Respuesta<DemandasCorrida> {
  const w = (q.fisico.muros ?? []).find((x) => x.id === muro);
  if (!w) return { valido: false, diagnosticos: [{ codigo: "consulta/no-existe", severidad: "error", mensaje: `No hay ningún muro «${muro}».`, ids: [muro] }] };
  const pb = q.perfilBaseMuro(muro);
  if (!pb.valido) return pb;
  const pe = q.pilaresEnBaseMuro(muro);
  if (!pe.valido) return pe;
  const su = q.nudosSujetosMuro(muro);
  if (!su.valido) return su;
  const diagnosticos: Diagnostico[] = [...pb.diagnosticos];
  const combs = (situaciones: readonly Situacion[]) => q.combinaciones({ situaciones });
  const [cg, ce] = [combs(SITUACIONES_GEO), combs(SITUACIONES_ELU)];
  if (!cg.valido) return cg;
  if (!ce.valido) return ce;
  diagnosticos.push(...cg.diagnosticos, ...ce.diagnosticos);
  const rcp = combs(["ELS-CP"]);
  const nb = q.nb;
  const tm = w.cimentacion ? q.terrenoMuro(muro) : null;
  if (tm && !tm.valido) return tm;
  // Con la zapata común (un sólido rígido), lo que devuelve el terreno es la resultante del muro y sus pilares
  const suelo = tm?.valido && !tm.valor.comun ? tm.valor : null;
  // ZT2-f: «el axil entero» es lo que devuelve el terreno más lo que se llevan las vigas centradoras, repartido
  // en el trozo de muro de cada una y en su eje. No vale el del muro ventana a ventana: su momento llega a las
  // esquinas por la torsión de la zapata, y allí no es una carga que apoye en esa ventana
  const deViga: { tramo: number; a: number; b: number; N: Float64Array }[] = suelo ? cargasDeCentradoras(q, w) : [];
  /** De un vector del terreno, el mismo con el axil entero. */
  const delMuro = new WeakMap<Float64Array, Float64Array>();
  const largos = w.puntos.slice(1).map((B, i) => Math.hypot(B[0] - w.puntos[i]![0], B[1] - w.puntos[i]![1]));
  const tramos: TramoCorrida[] = pb.valor.map((p) => {
    const i = p.tramo;
    const [A, B] = [w.puntos[i]!, w.puntos[i + 1]!];
    const largo = largos[i]!;
    const s0 = largos.slice(0, i).reduce((a, b) => a + b, 0);
    const u: [number, number] = [(B[0] - A[0]) / largo, (B[1] - A[1]) / largo];
    // Los trozos que cargan: cada nudo del perfil en su intervalo, y cada pilar en su huella
    type Trozo = { a: number; b: number; total: Float64Array; plano?: Float64Array; ML?: Float64Array };
    const trozos: Trozo[] = [];
    const enPlano = new Float64Array(nb);
    if (p.valido)
      p.porMetro.forEach((v, j) => {
        const L = p.tributaria[j]!;
        const total = new Float64Array(3 * nb);
        const plano = new Float64Array(nb);
        for (let k = 0; k < nb; k++) {
          total[3 * k] = -v[6 * k]! * L;
          total[3 * k + 1] = v[6 * k + 4]! * L;
          total[3 * k + 2] = v[6 * k + 2]! * L;
          plano[k] = SIGNO_HL * v[6 * k + 1]! * L;
          enPlano[k]! += plano[k]!;
        }
        trozos.push({ a: p.intervalo[j]![0], b: p.intervalo[j]![1], total, plano });
      });
    const pilares = pe.valor.filter((x) => x.tramo === i);
    for (const x of pilares) {
      const a = Math.max(s0, Math.min(x.s - HUELLA_PILAR / 2, s0 + largo - HUELLA_PILAR));
      trozos.push({ a, b: Math.min(s0 + largo, a + HUELLA_PILAR), total: x.porCaso });
    }
    const parte = (t: { a: number; b: number }, a: number, b: number) => {
      const L = t.b - t.a;
      return L > 0 ? Math.max(0, Math.min(b, t.b) - Math.max(a, t.a)) / L : t.a >= a - 1e-9 && t.a <= b + 1e-9 ? 1 : 0;
    };
    // ZT2: N y M, los que el terreno devuelve a la zapata del tramo en cada nudo de la base; lo horizontal, el
    // del muro (y sus pilares), que se queda en su apoyo
    const terreno: Trozo[] | null = suelo && p.valido ? trozosTerreno(suelo.tramos[i]!, p, (n) => {
      const X = q.modelo.nudos[n]!;
      return s0 + (X.x - A[0]) * u[0] + (X.y - A[1]) * u[1];
    }, trozos, nb) : null;
    /** Anota de `v` (lo del terreno de a a b, entre `L`) lo mismo con lo que se llevan las centradoras. */
    const conVigas = (v: Float64Array, a: number, b: number, L: number) => {
      const suyas = deViga.filter((x) => x.tramo === i && parte(x, a, b) > 0);
      if (!suyas.length) return;
      const r = v.slice();
      for (const x of suyas) for (let k = 0; k < nb; k++) r[3 * k]! += (x.N[k]! * parte(x, a, b)) / L;
      delMuro.set(v, r);
    };
    const entreDe = (trozos: readonly Trozo[], a: number, b: number): Float64Array => {
      const r = new Float64Array(3 * nb);
      for (const t of trozos) {
        const ov = parte(t, a, b);
        if (ov > 0) for (let k = 0; k < 3 * nb; k++) r[k]! += t.total[k]! * ov;
      }
      return r;
    };
    const entre = (a: number, b: number): Float64Array => {
      if (!terreno) return entreDe(trozos, a, b);
      const r = entreDe(terreno, a, b);
      conVigas(r, a, b, 1);
      return r;
    };
    const entreConPlano = (a: number, b: number): Float64Array => {
      const r = new Float64Array(4 * nb);
      for (const t of terreno ?? trozos) {
        const ov = parte(t, a, b);
        if (ov > 0)
          for (let k = 0; k < nb; k++) {
            r[4 * k]! += t.total[3 * k]! * ov;
            r[4 * k + 1]! += t.total[3 * k + 1]! * ov;
            r[4 * k + 2]! += t.total[3 * k + 2]! * ov;
            if (t.plano) r[4 * k + 3]! += t.plano[k]! * ov;
          }
      }
      return r;
    };
    // Las ventanas del muro (las de `fem consultar muro`), con los pilares
    const ventanas = p.valido
      ? ventanasBase(p, largo, s0, nb).map((x) => {
          const L = x.hasta - x.desde;
          const porCaso = new Float64Array(3 * nb);
          for (let k = 0; k < nb; k++) {
            porCaso[3 * k] = -x.porCaso[3 * k]!;
            porCaso[3 * k + 1] = x.porCaso[3 * k + 1]!;
            porCaso[3 * k + 2] = x.porCaso[3 * k + 2]!;
          }
          for (const y of pilares) {
            const a = Math.max(s0, Math.min(y.s - HUELLA_PILAR / 2, s0 + largo - HUELLA_PILAR));
            const ov = Math.max(0, Math.min(x.hasta, a + HUELLA_PILAR) - Math.max(x.desde, a)) / HUELLA_PILAR;
            if (ov > 0) for (let k = 0; k < 3 * nb; k++) porCaso[k]! += (y.porCaso[k]! * ov) / L;
          }
          // Entera en un hueco que llega a la base (una puerta): no hay muro que cargue
          const sinMuro = !trozos.some((t) => Math.min(x.hasta, t.b) - Math.max(x.desde, t.a) > 1e-9);
          if (terreno) {
            const suyo = entreDe(terreno, x.desde, x.hasta).map((v) => v / L);
            conVigas(suyo, x.desde, x.hasta, L);
            return { desde: x.desde, hasta: x.hasta, porCaso: suyo, ...(sinMuro ? { sinMuro: true as const } : {}) };
          }
          return { desde: x.desde, hasta: x.hasta, porCaso, ...(sinMuro ? { sinMuro: true as const } : {}) };
        })
      : [];
    const huecos: [number, number][] = [];
    if (p.valido) {
      const is = [...p.intervalo].sort((a, b) => a[0] - b[0]);
      let hasta = s0;
      for (const [a, b] of is) {
        if (a > hasta + 1e-6) huecos.push([hasta, a]);
        hasta = Math.max(hasta, b);
      }
      if (s0 + largo > hasta + 1e-6) huecos.push([hasta, s0 + largo]);
    }
    // El tramo entero, por rebanadas de 0,25 m
    const entero = new Float64Array(5 * nb);
    for (let k = 0; k < nb; k++) entero[5 * k + 4] = enPlano[k]!;
    if (p.valido) {
      const n = Math.max(1, Math.round(largo / 0.25));
      for (let j = 0; j < n; j++) {
        const [a, b] = [s0 + (j * largo) / n, s0 + ((j + 1) * largo) / n];
        const r = entre(a, b);
        const brazo = (a + b) / 2 - (s0 + largo / 2);
        for (let k = 0; k < nb; k++) {
          entero[5 * k]! += r[3 * k]!;
          entero[5 * k + 1]! += r[3 * k + 1]!;
          entero[5 * k + 2]! += r[3 * k + 2]!;
          entero[5 * k + 3]! += r[3 * k]! * brazo;
        }
      }
      // Lo que el terreno de una esquina, más allá del último nudo, lleva a lo largo del muro
      for (const t of terreno ?? []) if (t.ML) for (let k = 0; k < nb; k++) entero[5 * k + 3]! += t.ML[k]!;
    }
    const zs = su.valor.filter((n) => n.tramo === i && n.z > p.z + HOLGURA_SUJECION).map((n) => n.z);
    return { tramo: i, s0, largo, A: [A[0], A[1]], u, valido: p.valido, ventanas, entre, entreConPlano, entero, huecos, alturaSujeta: zs.length ? Math.min(...zs) - p.z : null, ...(terreno ? { largoTerreno: (a: number, b: number) => terreno.reduce((r, t) => (t.ML ? r.map((v, k) => v + t.ML![k]! * parte(t, a, b)) : r), new Float64Array(nb)) } : {}) };
  });
  const lista = (cs: readonly { id: string; situacion: Situacion; factores: Float64Array }[]): CombinacionCorrida[] => cs.map((c) => ({ id: c.id, situacion: c.situacion, factores: c.factores }));
  const listas = { geo: lista(cg.valor), elu: lista(ce.valor), cp: rcp.valido ? lista(rcp.valor) : [] };
  // Lo combinado de cada ventana con cada canto se guarda: al proponer se repite con cada vuelo, y con
  // el sismo cada combinación es una partición modo a modo
  const hechas = new WeakMap<Float64Array, Map<number, Map<readonly CombinacionCorrida[], CargaCorrida[]>>>();
  const cargas = (v: Float64Array, h: number, cs: readonly CombinacionCorrida[]): CargaCorrida[] => {
    let porH = hechas.get(v);
    if (!porH) hechas.set(v, (porH = new Map()));
    let porLista = porH.get(h);
    if (!porLista) porH.set(h, (porLista = new Map()));
    let r = porLista.get(cs);
    if (!r) {
      r = combinadas(v, h, cs);
      // ZT2 (ZT2-f): el hormigón, también con el axil entero del muro
      const w = cs === listas.geo ? undefined : delMuro.get(v);
      if (w) r = [...r, ...combinadas(w, h, cs)];
      porLista.set(cs, r);
    }
    return r;
  };
  /**
   * MU4-h: con el sismo, los pares (a, b) de dos magnitudes que pueden darse a la vez. Cada una va de
   * S − A a S + A, pero no las dos en su extremo a la vez: la amplitud de a/Aa ± b/Ab (lineales por
   * caso base, así que se combinan con la misma regla) acota también sus sumas y diferencias. Los
   * vértices del octógono que queda (por fuera del dominio, del lado seguro); null si alguna no tiene
   * sismo. Lo que se comprueba es convexo en (N, M): basta con los vértices.
   */
  const octogono = (x: Float64Array, n: number, ia: number, ib: number, c: CombinacionCorrida, S: ArrayLike<number>, A: ArrayLike<number>): [number, number][] | null => {
    const [Aa, Ab] = [A[ia]!, A[ib]!];
    if (!(Aa > 0) || !(Ab > 0)) return null;
    const y = new Float64Array(2 * nb);
    for (let k = 0; k < nb; k++) {
      const [a, b] = [x[n * k + ia]! / Aa, x[n * k + ib]! / Ab];
      y[2 * k] = a + b;
      y[2 * k + 1] = a - b;
    }
    const am = q.sup.partir(y, 2, c.factores).sismo;
    const [c1, c2] = [Math.min(2, am[0]!), Math.min(2, am[1]!)];
    const u: [number, number][] = [[1, c1 - 1], [c1 - 1, 1], [1 - c2, 1], [-1, c2 - 1], [-1, 1 - c1], [1 - c1, -1], [c2 - 1, -1], [1, 1 - c2]];
    return u.map(([a, b]) => [S[ia]! + a * Aa, S[ib]! + b * Ab]);
  };
  const combinadas = (v: Float64Array, h: number, cs: readonly CombinacionCorrida[]): CargaCorrida[] => {
    const x = new Float64Array(3 * nb);
    for (let k = 0; k < nb; k++) {
      x[3 * k] = v[3 * k]!;
      x[3 * k + 1] = v[3 * k + 1]! + h * v[3 * k + 2]!;
      x[3 * k + 2] = v[3 * k + 2]!;
    }
    const r: CargaCorrida[] = [];
    for (const c of cs) {
      if (q.sup.esLineal(c.factores)) {
        const y = q.combinar(x, 3, c.factores);
        r.push({ comb: c.id, situacion: c.situacion, N: y[0]!, M: y[1]!, H: y[2]! });
        continue;
      }
      const { estatica: S, sismo: A } = q.sup.partir(x, 3, c.factores);
      const signos = (i: number) => (A[i] ? [S[i]! + A[i]!, S[i]! - A[i]!] : [S[i]!]);
      const NM = octogono(x, 3, 0, 1, c, S, A);
      if (NM) for (const [N, M] of NM) for (const H of signos(2)) r.push({ comb: c.id, situacion: c.situacion, N, M, H, pesimos: true });
      else for (const N of signos(0)) for (const M of signos(1)) for (const H of signos(2)) r.push({ comb: c.id, situacion: c.situacion, N, M, H, pesimos: true });
    }
    return r;
  };
  const enterasHechas = new WeakMap<Float64Array, Map<number, Map<readonly CombinacionCorrida[], (CargaCorrida & { ML: number })[]>>>();
  const enteras: DemandasCorrida["enteras"] = (v, h, cs) => {
    let porH = enterasHechas.get(v);
    if (!porH) enterasHechas.set(v, (porH = new Map()));
    let porLista = porH.get(h);
    if (!porLista) porH.set(h, (porLista = new Map()));
    let r = porLista.get(cs);
    if (r) return r;
    const x = new Float64Array(4 * nb);
    for (let k = 0; k < nb; k++) {
      x[4 * k] = v[5 * k]!;
      x[4 * k + 1] = v[5 * k + 1]! + h * v[5 * k + 2]!;
      x[4 * k + 2] = v[5 * k + 2]!;
      // A la cara inferior: el cortante en el plano del muro, con el canto de brazo
      x[4 * k + 3] = v[5 * k + 3]! + h * v[5 * k + 4]!;
    }
    r = [];
    for (const c of cs) {
      if (q.sup.esLineal(c.factores)) {
        const y = q.combinar(x, 4, c.factores);
        r.push({ comb: c.id, situacion: c.situacion, N: y[0]!, M: y[1]!, H: y[2]!, ML: y[3]! });
        continue;
      }
      const { estatica: S, sismo: A } = q.sup.partir(x, 4, c.factores);
      const signos = (i: number) => (A[i] ? [S[i]! + A[i]!, S[i]! - A[i]!] : [S[i]!]);
      // N y su momento a lo largo, los pares que pueden darse a la vez; el momento a través, con sus dos signos
      const NL = octogono(x, 4, 0, 3, c, S, A);
      if (NL) for (const [N, ML] of NL) for (const M of signos(1)) r.push({ comb: c.id, situacion: c.situacion, N, M, H: S[2]!, ML, pesimos: true });
      else for (const N of signos(0)) for (const M of signos(1)) for (const ML of signos(3)) r.push({ comb: c.id, situacion: c.situacion, N, M, H: S[2]!, ML, pesimos: true });
    }
    porLista.set(cs, r);
    return r;
  };
  const partes: DemandasCorrida["partes"] = (v, n, cs) =>
    cs.map((c) => {
      if (q.sup.esLineal(c.factores)) return { comb: c.id, situacion: c.situacion, estatica: Array.from(q.combinar(v, n, c.factores)), sismo: null };
      const { estatica, sismo } = q.sup.partir(v, n, c.factores);
      return { comb: c.id, situacion: c.situacion, estatica: Array.from(estatica), sismo: Array.from(sismo) };
    });
  const escalar: DemandasCorrida["escalar"] = (v, cs) =>
    cs.map((c) => {
      if (q.sup.esLineal(c.factores)) return { comb: c.id, situacion: c.situacion, valores: [q.combinar(v, 1, c.factores)[0]!] };
      const { estatica: S, sismo: A } = q.sup.partir(v, 1, c.factores);
      return { comb: c.id, situacion: c.situacion, valores: A[0] ? [S[0]! + A[0]!, S[0]! - A[0]!] : [S[0]!] };
    });
  const bloques: DemandasCorrida["bloques"] = (x, cs) => {
    const r: ReturnType<DemandasCorrida["bloques"]> = [];
    for (const c of cs) {
      if (q.sup.esLineal(c.factores)) {
        const y = q.combinar(x, 3, c.factores);
        r.push({ comb: c.id, situacion: c.situacion, N: y[0]!, Mx: y[1]!, My: y[2]! });
        continue;
      }
      const { estatica: S, sismo: A } = q.sup.partir(x, 3, c.factores);
      const signos = (i: number) => (A[i] ? [S[i]! + A[i]!, S[i]! - A[i]!] : [S[i]!]);
      const NX = octogono(x, 3, 0, 1, c, S, A);
      const NY = octogono(x, 3, 0, 2, c, S, A);
      if (NX) for (const [N, Mx] of NX) for (const My of signos(2)) r.push({ comb: c.id, situacion: c.situacion, N, Mx, My, pesimos: true });
      if (NY) for (const [N, My] of NY) for (const Mx of signos(1)) r.push({ comb: c.id, situacion: c.situacion, N, Mx, My, pesimos: true });
      if (!NX && !NY) for (const N of signos(0)) for (const Mx of signos(1)) for (const My of signos(2)) r.push({ comb: c.id, situacion: c.situacion, N, Mx, My, pesimos: true });
    }
    return r;
  };
  const material = q.fisico.materiales.find((x) => x.id === w.material);
  return {
    valido: true,
    valor: { muro, planta: w.desde, espesor: w.espesor, material, ...(esFabrica(material) ? { fabrica: true as const } : {}), z: pb.valor[0]?.z ?? NaN, tramos, pilares: [...new Set(pe.valor.map((x) => x.pilar))], ...listas, ...(tm?.valido ? { enCalculo: { articulado: tm.valor.articulado, comun: tm.valor.comun, largo: tm.valor.comun ? [] : seccionesLargo(q, w, pb.valor, tramos, (v) => partes(v, 4, listas.elu)) } } : {}), cargas, enteras, partes, escalar, bloques, nb },
    diagnosticos,
  };
}

/**
 * ZT3: el tirante de la base de un tramo, por caso base, detrás de cada nudo de su perfil (kN, > 0 tracciona).
 * En el cálculo la base va coartada en horizontal, y las barras de la zapata no llevan axil: lo que la zapata
 * tendría que coser lo da el apoyo. Es lo que su reacción acumula a lo largo, menos la fuerza neta del tramo,
 * que se la lleva el rozamiento por igual. Soltando la base, la zapata lleva algo menos (el resto, el muro):
 * `validacion/zt3/tirante.ts`.
 */
export function tirantesBase(p: { porMetro: readonly Float64Array[]; tributaria: readonly number[] }, nb: number): Float64Array[] {
  const L = p.tributaria.reduce((a, b) => a + b, 0);
  const total = new Float64Array(nb);
  p.porMetro.forEach((v, j) => {
    for (let k = 0; k < nb; k++) total[k]! += v[6 * k + 1]! * p.tributaria[j]!;
  });
  const ac = new Float64Array(nb);
  return p.porMetro.map((v, j) => {
    for (let k = 0; k < nb; k++) ac[k]! += (v[6 * k + 1]! - total[k]! / L) * p.tributaria[j]!;
    return ac.slice();
  });
}

/** ZT3: las secciones de la zapata a lo largo del muro: los dos extremos de cada barra suya o, sin ellas (la base articulada), detrás de cada nudo del perfil de la base, sólo con el tirante. */
function seccionesLargo(q: Consultas, w: Muro, perfil: readonly PerfilBaseTramo[], tramos: readonly TramoCorrida[], partes: (v: Float64Array) => ReturnType<SeccionLargo["partes"]>): SeccionLargo[] {
  const nb = q.nb;
  const r: SeccionLargo[] = [];
  const barras = q.zapataMuro(w.id);
  const seccion = (x: Omit<SeccionLargo, "partes">, v: Float64Array): void => {
    let hechas: ReturnType<SeccionLargo["partes"]> | undefined;
    r.push({ ...x, partes: () => (hechas ??= partes(v)) });
  };
  for (const t of tramos) {
    const p = perfil.find((x) => x.tramo === t.tramo);
    if (!t.valido || !p) continue;
    const tirantes = tirantesBase(p, nb);
    const suyas = barras.filter((b) => b.tramo === t.tramo);
    if (!suyas.length) {
      p.s.forEach((_, j) => {
        const v = new Float64Array(4 * nb);
        for (let k = 0; k < nb; k++) v[4 * k + 3] = tirantes[j]![k]!;
        seccion({ tramo: t.tramo, s: p.intervalo[j]![1], barra: false }, v);
      });
      continue;
    }
    for (const b of suyas) {
      const [s0, s1] = b.nudos.map((n) => {
        const X = q.modelo.nudos[n]!;
        return t.s0 + (X.x - t.A[0]) * t.u[0] + (X.y - t.A[1]) * t.u[1];
      }) as [number, number];
      const medio = (s0 + s1) / 2;
      const hueco = t.huecos.find(([a, c]) => medio > a && medio < c);
      // El tirante de la barra: el de detrás del último nudo del perfil antes de su medio
      let j = -1;
      p.s.forEach((s, i) => {
        if (s <= medio && (j < 0 || s > p.s[j]!)) j = i;
      });
      b.extremos.forEach((e, i) => {
        const v = new Float64Array(4 * nb);
        for (let k = 0; k < nb; k++) {
          v[4 * k] = e[6 * k + 2]!;
          v[4 * k + 1] = e[6 * k + 3]!;
          v[4 * k + 2] = e[6 * k + 4]!;
          v[4 * k + 3] = j >= 0 ? tirantes[j]![k]! : 0;
        }
        seccion({ tramo: t.tramo, s: i ? s1 : s0, barra: true, ...(hueco ? { hueco } : {}) }, v);
      });
    }
  }
  return r;
}

/** ZT2: lo que cada viga centradora del cálculo se lleva del muro (kN por caso base), con el trozo de muro que le toca: de medio a medio entre ellas. */
function cargasDeCentradoras(q: Consultas, w: Muro): { tramo: number; a: number; b: number; N: Float64Array }[] {
  const vigas = cimentacionDe(q)?.centradoras;
  const r: { tramo: number; s: number; a: number; b: number; N: Float64Array }[] = [];
  const largos = tramosDeMuro(w).map((t) => t.largo);
  for (const [clave, vm] of vigas ?? []) {
    if (!clave.startsWith(`${w.id}/`)) continue;
    const v = q.fisico.vigas?.find((x) => x.id === vm);
    const N = q.cargaArranqueViga(vm);
    const P = v?.puntos[v.puntos.length - 1];
    const x = P && salidaCentradora(w, [P[0], P[1]]);
    if (!N || !x) continue;
    const t = tramosDeMuro(w)[x.tramo]!;
    r.push({ tramo: x.tramo, s: largos.slice(0, x.tramo).reduce((a, b) => a + b, 0) + (x.S[0] - t.A[0]) * t.u[0] + (x.S[1] - t.A[1]) * t.u[1], a: 0, b: 0, N });
  }
  largos.forEach((L, i) => {
    const s0 = largos.slice(0, i).reduce((a, b) => a + b, 0);
    const cs = r.filter((c) => c.tramo === i).sort((x, y) => x.s - y.s);
    cs.forEach((c, k) => {
      c.a = k === 0 ? s0 : (cs[k - 1]!.s + c.s) / 2;
      c.b = k === cs.length - 1 ? s0 + L : (c.s + cs[k + 1]!.s) / 2;
    });
  });
  return r;
}

/**
 * ZT2: lo que el terreno devuelve a la zapata de un tramo, como los trozos de `calcularDemandas`: N y M de
 * cada nudo de su base (`terrenoMuro`) en su intervalo del perfil de la base, con lo horizontal del muro y,
 * aparte, el de los pilares que nacen en él.
 */
function trozosTerreno(
  t: { nudos: number[]; fuerzas: Float64Array },
  p: { s: number[]; intervalo: [number, number][] },
  estacion: (n: number) => number,
  delMuro: readonly { a: number; b: number; total: Float64Array; plano?: Float64Array }[],
  nb: number,
): { a: number; b: number; total: Float64Array; plano?: Float64Array; ML?: Float64Array }[] {
  const nj = t.nudos.length;
  // Cada nudo del terreno, en el intervalo del nudo del perfil en el que está
  const r = p.intervalo.map(([a, b], j) => ({ a, b, total: new Float64Array(3 * nb), plano: delMuro[j]!.plano!, ML: new Float64Array(nb) }));
  t.nudos.forEach((n, i) => {
    const s = estacion(n);
    let j = 0;
    p.s.forEach((x, k) => {
      if (Math.abs(x - s) < Math.abs(p.s[j]! - s)) j = k;
    });
    for (let k = 0; k < nb; k++) {
      const o = 3 * (k * nj + i);
      r[j]!.total[3 * k]! += t.fuerzas[o]!;
      r[j]!.total[3 * k + 1]! += t.fuerzas[o + 1]!;
      r[j]!.ML[k]! += t.fuerzas[o + 2]!;
    }
  });
  r.forEach((x, j) => {
    for (let k = 0; k < nb; k++) x.total[3 * k + 2] = delMuro[j]!.total[3 * k + 2]!;
  });
  return [
    ...r,
    ...delMuro.slice(p.s.length).map((x) => {
      const total = new Float64Array(3 * nb);
      for (let k = 0; k < nb; k++) total[3 * k + 2] = x.total[3 * k + 2]!;
      return { a: x.a, b: x.b, total };
    }),
  ];
}

// ─── La sección ─────────────────────────────────────────────────────────────────────────────────

/** La sección de la zapata en un tramo, a través del muro: y = 0 en su eje, positiva hacia la derecha. m. */
export interface SeccionCorrida {
  t: number;
  vi: number;
  vd: number;
  B: number;
  /** El centro de la zapata. */
  yc: number;
  /** Sus bordes izquierdo y derecho. */
  y0: number;
  y1: number;
  h: number;
}

export function seccionCorrida(t: number, vi: number, vd: number, h: number): SeccionCorrida {
  return { t, vi, vd, B: t + vi + vd, yc: (vd - vi) / 2, y0: -t / 2 - vi, y1: t / 2 + vd, h };
}

/** La presión neta de cálculo a través de la zapata: σ(y) = máx(0, a + b·y), kN/m² (por metro de muro). */
export interface PresionCorrida {
  a: number;
  b: number;
  /** Lo que despega desde un borde, m (0 si apoya entera), y de qué lado. */
  despega: number;
  lado?: CaraMuro;
  /** La resultante cae fuera de la zapata. */
  vuelca?: true;
}

/** La presión con N (kN/m, > 0) y M (kN·m/m, respecto al eje del muro, > 0 hacia la derecha); uniforme si se pide. */
export function presionCorrida(s: SeccionCorrida, N: number, M: number, uniforme: boolean): PresionCorrida {
  if (uniforme) return { a: N / s.B, b: 0, despega: 0 };
  const e = M / N - s.yc;
  if (Math.abs(e) <= s.B / 6) {
    const b = (12 * N * e) / s.B ** 3;
    return { a: N / s.B - b * s.yc, b, despega: 0 };
  }
  const c = 3 * (s.B / 2 - Math.abs(e));
  if (!(c > 0)) return { a: 0, b: 0, despega: s.B, vuelca: true };
  const smax = (2 * N) / c;
  // Triangular: máxima en el borde del lado de e y nula a c de él
  if (e > 0) {
    const b = smax / c;
    return { a: -b * (s.y1 - c), b, despega: s.B - c, lado: "izquierda" };
  }
  const b = -smax / c;
  return { a: -b * (s.y0 + c), b, despega: s.B - c, lado: "derecha" };
}

/** ∫σ dy y ∫σ·y dy de σ = máx(0, a + b·y) entre y0 e y1. */
export function integralPresion(p: Pick<PresionCorrida, "a" | "b">, y0: number, y1: number): { F: number; S: number } {
  if (!(y1 > y0)) return { F: 0, S: 0 };
  let [lo, hi] = [y0, y1];
  if (p.b !== 0) {
    const raiz = -p.a / p.b;
    if (p.b > 0) lo = Math.max(lo, raiz);
    else hi = Math.min(hi, raiz);
  } else if (p.a <= 0) return { F: 0, S: 0 };
  if (!(hi > lo)) return { F: 0, S: 0 };
  const F = p.a * (hi - lo) + (p.b * (hi * hi - lo * lo)) / 2;
  const S = (p.a * (hi * hi - lo * lo)) / 2 + (p.b * (hi ** 3 - lo ** 3)) / 3;
  return { F, S };
}

// ─── Comprobar ──────────────────────────────────────────────────────────────────────────────────

/** Lo que hay que cambiar si una fila falla. */
export type GrupoCorrida = "vuelos" | "canto" | "transversal" | "longitudinal" | "superior" | "muro" | "viga";

export interface FilaCorrida {
  id: string;
  descripcion: string;
  articulo: string;
  aprovechamiento: number;
  estado: CheckStatus;
  comb?: string;
  grupo: GrupoCorrida;
  /** El tramo (desde 0), si la fila es de uno. */
  tramo?: number;
  /** La centradora (su pilar interior), si la fila es de una. */
  centradora?: string;
  valor?: string;
  limite?: string;
  informativa?: true;
}

export type ModoCorrida = "lineal" | "uniforme" | "centradoras";

/** Una viga centradora de la corrida, con lo que lleva. */
export interface CentradoraComprobada {
  pilar: string;
  tramo: number;
  /** Su estación en el muro y el trozo de muro que equilibra, m. */
  s: number;
  tributaria: [number, number];
  /** Del eje del muro al del pilar interior, y a la cara interior de la zapata, m. */
  luz: number;
  cara: number;
  /** Lo que descarga en el pilar interior, por caso base, kN (positivo lo levanta). */
  casos: Float64Array;
  descarga: { geo: Record<string, [number, number]>; elu: Record<string, [number, number]> };
  /** De cálculo: el cortante y el mayor momento en la cara de la zapata, kN y kN·m. */
  Vd: number;
  Md: number;
  viga?: CentradoraCorrida;
  origen: "proyecto" | "propuesto" | "sin-viga";
  cumple: boolean;
}

export interface ComprobacionCorrida {
  muro: string;
  cumple: boolean;
  filas: FilaCorrida[];
  pendientes: { motivo: string; comb?: string }[];
  /** De la ventana y la combinación de mayor presión, kPa. */
  presion?: { qb: number; tensionAdmisible: number; comb: string; tramo: number; desde: number };
  rigida: boolean;
  modos: ModoCorrida[];
  secciones: SeccionCorrida[];
  /** MU-j: lo más que tira el forjado que sujeta el muro, de cálculo, kN/m. */
  tirante?: { valor: number; comb: string; tramo: number };
  centradoras: CentradoraComprobada[];
  /** Las juntas con las zapatas de otros muros (§15) que se han comprobado, con su fila. */
  juntas: { otro: string; id: string; estado: CheckStatus }[];
  llamadas: number;
}

/** El armado vertical del muro en su arranque, en una estación: mm²/m de cada cara y su profundidad desde su cara, mm. */
export interface ArranqueMuro {
  fck: number;
  fyk: number;
  izquierda: { As: number; c: number };
  derecha: { As: number; c: number };
}

export interface EntornoCorrida {
  /** El eje en planta del pilar interior de una centradora. */
  punto(pilar: string): readonly [number, number] | undefined;
  /** El armado vertical del arranque del muro en la estación s del tramo; null si el muro no tiene armado. */
  arranque(tramo: number, s: number): ArranqueMuro | null;
  /** Lo que la zapata del pilar interior tapa de la viga desde su eje, m. */
  caraPilar?(pilar: string): number;
  /** ZT2: la viga centradora a un pilar que va en el cálculo: sus demandas del modelo, con su tramo y su estación en el muro; o por qué no va. */
  centradoraModelo?(pilar: string, cara: (tramo: number, lado: number) => number): { dem: DemandasVigaCimentacion; tramo: number; s: number } | { motivo: string };
  datosArmado?: DatosArmado;
  /** Las juntas con las zapatas corridas de otros muros (§15): de cada una, lo que hace falta del otro (null en una que no se une). */
  juntas?: readonly JuntaEntorno[];
}

/** Una junta con la zapata corrida de otro muro (§15, `juntasMuros.ts`), con lo que hace falta de ella. */
export interface JuntaEntorno {
  contacto: ContactoMuros;
  otro: { D: DemandasCorrida; vuelos: readonly (readonly [number, number])[]; h: number; tierras: { izquierda: number; derecha: number }; modos: readonly ModoCorrida[]; centradoras: ReadonlyMap<number, readonly CargaCentradora[]> } | null;
}

export interface OpcionesComprobarCorrida {
  /** Sólo el terreno (al buscar los vuelos). */
  soloTerreno?: boolean;
  /** Sólo este tramo. */
  tramo?: number;
  /** Proponer la sección y el armado de las centradoras. */
  proponerVigas?: boolean;
}

/** Sin sismo. */
const CERO4 = [0, 0, 0, 0];

const m1 = (x: number) => x.toFixed(1).replace(".", ",");
const m2 = (x: number) => x.toFixed(2).replace(".", ",");
const f1 = (x: number) => x.toFixed(1).replace(".", ",");

/** JU5: con qué se ha sacado una fila (`justificar/corridas.ts`). */
export type OrigenCorrida =
  | ({ que: "vuelco" } & VentanaCorrida)
  | ({ que: "deslizamiento" } & VentanaCorrida)
  | ({ que: "equilibrio" } & VentanaCorrida)
  | ({ que: "presion"; adm: number } & VentanaCorrida)
  | ({ que: "tirante" | "cortante"; lado: CaraMuro; conPeso: boolean; valor: number } & VentanaCorrida)
  | ({ que: "flexion"; lado: CaraMuro; conPeso: boolean; valor: number; S1: number } & VentanaCorrida)
  | ({ que: "arranque"; arranque: ArranqueMuro; tracciona: CaraMuro; MRd: number | null } & VentanaCorrida)
  | { que: "cuelga"; largo: number; g: number; tierras: number; despega?: true }
  | { que: "levantamiento"; T: number; W: number; g: number }
  | { que: "solido"; c: CargaCorrida & { ML: number }; W: number; momW: number; L: number; sec: SeccionCorrida; uniforme: boolean; adm?: number }
  | { que: "hueco"; q: number; L: number; B: number; superior?: true }
  | { que: "largo"; cual: "inferior" | "superior" | "cortante"; S: number[]; A: number[]; q: number; Lh: number; barra: boolean; B: number; tor?: TorsionRC | null }
  | { que: "bloque"; N: number; W: number; A: number; Ae: number; largo: number; uniforme: boolean; adm: number; sismo: boolean }
  | { que: "viga"; dem: DemandasVigaCimentacion; viga: CentradoraCompleta; fila: FilaAtado }
  | { que: "cuantia"; barras: BarrasZapata; /** También la geométrica (la zapata común). */ geometrica?: true }
  | { que: "reparto" }
  | { que: "separacion"; s: number }
  | { que: "anclaje"; vuelo: number; uso: number }
  | { que: "dato" }
  | OrigenComun;
/** Una ventana de 1 m en una combinación: su carga (con M en la cara inferior de la zapata) y lo que da el muro por caso base. */
export interface VentanaCorrida {
  c: CargaCorrida;
  v: Float64Array;
  sec: SeccionCorrida;
  W: number;
  momW: number;
  modo: ModoCorrida;
  Hs: number | null;
  donde: string;
  centradora: boolean;
}
export type CentradoraCompleta = { b: number; h: number; armado: ArmadoVanoViga };

/** Las centradoras de una corrida en sus tramos, con el trozo de muro de cada una. */
function repartoCentradoras(D: DemandasCorrida, z: ZapataCorrida, secciones: readonly SeccionCorrida[], E: EntornoCorrida, pendiente: (m: string) => void): { pilar: string; tramo: number; s: number; a: number; b: number; luz: number }[] {
  const r: { pilar: string; tramo: number; s: number; a: number; b: number; luz: number }[] = [];
  for (const pilar of Object.keys(z.centradoras ?? {}).sort()) {
    const P = E.punto(pilar);
    if (!P) {
      pendiente(`la centradora a ${pilar}: no se conoce su posición`);
      continue;
    }
    // El tramo frente al que cae: su proyección dentro del tramo y, de ellos, el más cercano
    let mejor: { tramo: number; s: number; luz: number } | null = null;
    for (const t of D.tramos) {
      const [dx, dy] = [P[0] - t.A[0], P[1] - t.A[1]];
      const a = dx * t.u[0] + dy * t.u[1];
      const luz = dx * t.u[1] - dy * t.u[0];
      if (a < -1e-6 || a > t.largo + 1e-6) continue;
      if (!mejor || Math.abs(luz) < Math.abs(mejor.luz)) mejor = { tramo: t.tramo, s: t.s0 + a, luz };
    }
    if (!mejor) {
      pendiente(`la centradora a ${pilar} no cae frente a ningún tramo del muro (va perpendicular a él, como mucho a ${ANGULO_CENTRADORA}°)`);
      continue;
    }
    const sec = secciones[mejor.tramo]!;
    // Del lado del vuelo, y más allá del borde de la zapata
    if (Math.sign(mejor.luz) !== Math.sign(sec.yc || mejor.luz) || Math.abs(mejor.luz) <= Math.max(Math.abs(sec.y0), Math.abs(sec.y1))) {
      pendiente(`la centradora a ${pilar} no sale por el lado al que vuela la zapata, o su pilar cae sobre ella`);
      continue;
    }
    r.push({ pilar, ...mejor, a: 0, b: 0 });
  }
  for (const t of D.tramos) {
    const cs = r.filter((c) => c.tramo === t.tramo).sort((x, y) => x.s - y.s);
    cs.forEach((c, k) => {
      c.a = k === 0 ? t.s0 : (cs[k - 1]!.s + c.s) / 2;
      c.b = k === cs.length - 1 ? t.s0 + t.largo : (c.s + cs[k + 1]!.s) / 2;
    });
  }
  return r;
}

/** Con el muro sobre su zapata en el cálculo (ZT2-b), el terreno es lineal: el par lo han repartido ya el muro y los forjados del modelo, y sus centradoras son vigas de él. */
const sinReparto = (z: ZapataCorrida): ZapataCorrida => {
  const { centradoras: _, reparto: __, ...resto } = z;
  return { ...resto, reparto: "lineal" };
};

/** Fase FA: por qué un muro de fábrica no lleva una zapata común. */
const MOTIVO_COMUN_FABRICA = "la zapata común cuenta con que los tramos del muro trabajan juntos como una caja, y éste es de fábrica: hace falta una zapata por tramo o una losa de cimentación";

/** El modo de cada tramo: con centradoras en él, por ellas; si no, el reparto escrito o, por defecto, uniforme con lindero y lineal sin él o en un muro de fábrica, que no toma el par. */
export function modosCorrida(z: ZapataCorrida, tramos: number, conCentradora: (tramo: number) => boolean, fabrica = false): ModoCorrida[] {
  return Array.from({ length: tramos }, (_, i) => (conCentradora(i) ? "centradoras" : (z.reparto ?? (z.lindero && !fabrica ? "uniforme" : "lineal"))));
}

/** Las cargas de las centradoras de una corrida en cada tramo (por caso base, lo que añaden a su trozo) y el modo de cada tramo. */
export function centradorasDeCorrida(D: DemandasCorrida, z: CorridaCompleta, E: EntornoCorrida): { modos: ModoCorrida[]; cargas: Map<number, CargaCentradora[]> } {
  if (D.enCalculo) z = sinReparto(z) as CorridaCompleta;
  const secciones = D.tramos.map((t) => {
    const v = vuelosDeTramo(z, t.tramo);
    return seccionCorrida(D.espesor, v.izquierda!, v.derecha!, z.h);
  });
  const reparto = repartoCentradoras(D, z, secciones, E, () => {});
  const modos = modosCorrida(z, D.tramos.length, (i) => reparto.some((c) => c.tramo === i), D.fabrica);
  const cargas = new Map<number, CargaCentradora[]>();
  for (const t of D.tramos) {
    if (!t.valido) continue;
    const sec = secciones[t.tramo]!;
    cargas.set(t.tramo, reparto.filter((c) => c.tramo === t.tramo).map((c) => ({ c, casos: cargaCentradora(D, t, c, sec, z.h) })));
  }
  return { modos, cargas };
}

/** Q = (N·yc − M)/(ℓ − yc) de una centradora, por caso base, con M en la cara inferior (M + h·H); del lado del vuelo. */
function cargaCentradora(D: DemandasCorrida, t: TramoCorrida, c: { a: number; b: number; luz: number }, sec: SeccionCorrida, h: number): Float64Array {
  const v = t.entre(c.a, c.b);
  const casos = new Float64Array(D.nb);
  const brazo = Math.abs(c.luz) - Math.abs(sec.yc);
  const sg = Math.sign(c.luz);
  for (let k = 0; k < D.nb; k++) casos[k] = (v[3 * k]! * Math.abs(sec.yc) - sg * (v[3 * k + 1]! + h * v[3 * k + 2]!)) / brazo;
  return casos;
}

/** El eje de un muro desde sus tramos (los de las demandas). */
function ejeDe(D: DemandasCorrida): [number, number][] {
  const t = D.tramos[D.tramos.length - 1];
  return [...D.tramos.map((x): [number, number] => [x.A[0], x.A[1]]), ...(t ? [[t.A[0] + t.u[0] * t.largo, t.A[1] + t.u[1] * t.largo] as [number, number]] : [])];
}

/** Comprueba la zapata corrida de un muro en todas sus ventanas y combinaciones: de cada fila, la peor. */
export function comprobarCorrida(D: DemandasCorrida, z: CorridaCompleta, d: DatosZapata, E: EntornoCorrida, op: OpcionesComprobarCorrida = {}): ComprobacionCorrida {
  const suyas = z.centradoras ?? {};
  if (D.enCalculo && !z.comun) z = sinReparto(z) as CorridaCompleta;
  if (z.comun) {
    const c = comprobarComun(D, z, d, op.soloTerreno ? { soloTerreno: true } : {});
    // Una zapata común cuenta con que el muro trabaja como una caja, y la fábrica no
    return D.fabrica ? { ...c, cumple: false, pendientes: [...c.pendientes, { motivo: MOTIVO_COMUN_FABRICA }] } : c;
  }
  const filas = new Map<string, FilaCorrida>();
  const pendientes: ComprobacionCorrida["pendientes"] = [];
  // Lo más que el muro tira de su zapata en cada tramo (N ≤ 0 en una ventana): no se comprueba
  const tirones = new Map<number, { N: number; comb: string; donde: string }>();
  const tirar = (tramo: number, N: number, comb: string, donde: string) => {
    const x = tirones.get(tramo);
    if (!x || N < x.N) tirones.set(tramo, { N, comb, donde });
  };
  const pendiente = (motivo: string, comb?: string) => {
    if (!pendientes.some((p) => p.motivo === motivo)) pendientes.push({ motivo, ...(comb ? { comb } : {}) });
  };
  const peso = (y: FilaCorrida) => (y.estado === "fail" ? 1 : 0);
  const fila = (f: Omit<FilaCorrida, "estado"> & { estado?: CheckStatus }, origen: () => OrigenCorrida) => {
    const x: FilaCorrida = { ...f, estado: f.estado ?? (f.aprovechamiento <= 1 + 1e-9 ? "ok" : "fail") };
    const prev = filas.get(x.id);
    if (!prev || peso(x) > peso(prev) || (peso(x) === peso(prev) && x.aprovechamiento > prev.aprovechamiento)) {
      apuntar(x, origen());
      filas.set(x.id, x);
    }
  };
  // Si una fila con ese aprovechamiento sustituiría a la que hay: para no escribir sus textos en balde
  // (al proponer, el terreno se repite con cada vuelo, ventana y combinación)
  const gana = (id: string, u: number, neutral: boolean) => {
    const prev = filas.get(id);
    if (!prev) return true;
    const w = !neutral && !(u <= 1 + 1e-9) ? 1 : 0;
    return w > peso(prev) || (w === peso(prev) && u > prev.aprovechamiento);
  };
  let llamadas = 0;
  const h = z.h;
  const tierras = tierrasCorrida(z, d.tierras);
  const secciones = D.tramos.map((t) => {
    const v = vuelosDeTramo(z, t.tramo);
    return seccionCorrida(D.espesor, v.izquierda!, v.derecha!, h);
  });
  const reparto = repartoCentradoras(D, z, secciones, E, pendiente);
  const modos = modosCorrida(z, D.tramos.length, (i) => reparto.some((c) => c.tramo === i), D.fabrica);
  if (D.fabrica && modos.includes("uniforme")) pendiente("el muro es de fábrica y no puede tomar en su base el par de la zapata excéntrica (reparto uniforme): hace falta reparto lineal o vigas centradoras");
  // Lo que la sección de la flexión de un vuelo flexible entra desde la cara (EHE-08 58.4.2.1.1)
  const S1 = D.fabrica ? 0.25 : 0.15;
  const conc = getConcrete(d.fck);
  const fyd = getFyd(d.fyk);
  const fydT = fydTirante(d.fyk);
  const tr = z.inferior.transversal;
  const lg = z.inferior.longitudinal;
  const dt = h * 1000 - d.recubrimiento - tr.diametro / 2;
  const dl = h * 1000 - d.recubrimiento - tr.diametro - lg.diametro / 2;
  const [AsT, AsL] = [areaPorMetro(tr), areaPorMetro(lg)];
  const rigida = secciones.every((s) => Math.max(s.vi, s.vd) <= 2 * h + 1e-9);
  let presion: ComprobacionCorrida["presion"];
  let tirante: ComprobacionCorrida["tirante"];
  const centradoras: CentradoraComprobada[] = [];
  if (dt <= 0 || dl <= 0) {
    pendiente("el canto no da para el recubrimiento y las barras");
    return { muro: D.muro, cumple: false, filas: [], pendientes, rigida, modos, secciones, centradoras, juntas: [], llamadas };
  }
  if (d.tensionAdmisible === undefined) pendiente("sin la tensión admisible del terreno (obra.terreno.tensionAdmisible), la zapata no se comprueba frente a él");
  let utilT = 0;
  // Lo que las centradoras de cada tramo descargan, por caso base, y lo que añaden por metro a su trozo
  const deTrozos = new Map<number, { c: (typeof reparto)[number]; casos: Float64Array }[]>();
  for (const t of D.tramos) {
    if (!t.valido) continue;
    const sec = secciones[t.tramo]!;
    deTrozos.set(
      t.tramo,
      reparto.filter((c) => c.tramo === t.tramo).map((c) => ({ c, casos: cargaCentradora(D, t, c, sec, h) })),
    );
  }
  // La esquina como una pieza (§14): en cada quiebro, la presión de las ventanas que llegan a la junta
  // es la del bloque de la esquina, de una pieza
  const esquinas = bloquesEsquina(D.tramos, D.espesor, secciones.map((x) => [x.vi, x.vd] as const));
  const enEsquina = new Map<number, Set<number>>();
  for (const b of esquinas) {
    if (op.tramo !== undefined && op.tramo !== b.a && op.tramo !== b.c) continue;
    if (!b.valido) {
      pendiente(`la esquina de T${b.a + 1} y T${b.c + 1}: un tramo es más corto que el ancho de su zapata y la esquina no se comprueba como una pieza`);
      continue;
    }
    for (const [tramo, ks] of [[b.a, b.ventanasA], [b.c, b.ventanasC]] as const) {
      let x = enEsquina.get(tramo);
      if (!x) enEsquina.set(tramo, (x = new Set()));
      for (const k of ks) x.add(k);
    }
  }
  // §15: la junta con la zapata de otro muro, de una pieza. Sus ventanas que llegan a ella, como las de
  // una esquina
  const juntas: { j: JuntaEntorno & { otro: NonNullable<JuntaEntorno["otro"]> }; b: NonNullable<ReturnType<typeof bloqueJunta>> }[] = [];
  const yo: MuroCorrida = { id: D.muro, puntos: ejeDe(D), espesor: D.espesor, vuelos: secciones.map((x) => [x.vi, x.vd] as const) };
  for (const j of E.juntas ?? []) {
    if (!j.otro) {
      if (j.contacto.tipo === "otro" && op.tramo === undefined) pendiente(`${j.contacto.motivo}: sus zapatas corridas no se comprueban como una pieza en esa junta`);
      continue;
    }
    const otro: MuroCorrida = { id: j.otro.D.muro, puntos: ejeDe(j.otro.D), espesor: j.otro.D.espesor, vuelos: j.otro.vuelos };
    const b = bloqueJunta(j.contacto, [
      { muro: yo, tramos: D.tramos },
      { muro: otro, tramos: j.otro.D.tramos },
    ]);
    const mio = b?.lados.find((l) => l.muro === D.muro);
    if (!b || !mio) continue;
    if (op.tramo !== undefined && op.tramo !== mio.tramo) continue;
    if (!b.valido) {
      pendiente(`la junta con ${otro.id}: un tramo es más corto que el ancho de su zapata y la junta no se comprueba como una pieza`);
      continue;
    }
    let x = enEsquina.get(mio.tramo);
    if (!x) enEsquina.set(mio.tramo, (x = new Set()));
    for (const k of mio.ventanas) x.add(k);
    juntas.push({ j: j as JuntaEntorno & { otro: NonNullable<JuntaEntorno["otro"]> }, b });
  }
  const filasJuntas: ComprobacionCorrida["juntas"] = [];
  /** El mayor axil por metro de cada tramo en ELU: lo que el terreno carga bajo una puerta. */
  const maximos = new Map<number, number>();

  for (const t of D.tramos) {
    if (op.tramo !== undefined && op.tramo !== t.tramo) continue;
    const i = t.tramo;
    const T = `T${i + 1}`;
    // Los ids de sus filas, hechos una vez: `gana` se pregunta con cada carga de cada ventana
    const ID = { vuelco: `${T}:vuelco`, presion: `${T}:presion`, deslizamiento: `${T}:deslizamiento`, traccion: `${T}:traccion-superior`, equilibrio: `${T}:equilibrio`, arranque: `${T}:arranque-muro` };
    const IDS = { izquierda: { tirante: `${T}:tirante-izquierda`, flexion: `${T}:flexion-izquierda`, cortante: `${T}:cortante-izquierda` }, derecha: { tirante: `${T}:tirante-derecha`, flexion: `${T}:flexion-derecha`, cortante: `${T}:cortante-derecha` } };
    const sec = secciones[i]!;
    const modo = modos[i]!;
    if (!t.valido) {
      pendiente(`el tramo ${i + 1} no tiene perfil de la base (los cortes no encuentran la malla del muro)`);
      continue;
    }
    const deTrozo = deTrozos.get(i) ?? [];
    const esquina = enEsquina.get(i);
    const uniforme = modo !== "lineal";
    const Hs = t.alturaSujeta;
    if (modo === "uniforme" && Hs === null) pendiente(`el tramo ${i + 1} va con reparto uniforme (el par de la zapata excéntrica, al muro) y ningún forjado sujeta el muro: hace falta reparto lineal o vigas centradoras`);
    const W = PESO_HORMIGON_CORRIDA * sec.B * h + d.pesoEspecifico * (tierras.izquierda * sec.vi + tierras.derecha * sec.vd);
    const momW = PESO_HORMIGON_CORRIDA * sec.B * h * sec.yc + d.pesoEspecifico * (tierras.izquierda * sec.vi * (sec.y0 + sec.vi / 2) + tierras.derecha * sec.vd * (sec.y1 - sec.vd / 2));
    const sujeta = Hs !== null;
    let maxNd = 0;
    for (const [kv, w] of t.ventanas.entries()) {
      if (w.sinMuro) continue;
      // La junta de un quiebro la alcanza: su presión es la del bloque de la esquina
      const deEsquina = !!esquina?.has(kv);
      // En el trozo de una centradora, su Q repartido en él
      const centro = (w.desde + w.hasta) / 2;
      const x = deTrozo.find((y) => centro >= y.c.a - 1e-9 && centro <= y.c.b + 1e-9);
      let v = w.porCaso;
      if (x) {
        v = w.porCaso.slice();
        const L = x.c.b - x.c.a;
        for (let k = 0; k < D.nb; k++) v[3 * k]! += x.casos[k]! / L;
      } else if (modo === "centradoras") pendiente(`el tramo ${i + 1} tiene centradoras, pero no cubren toda su base`);
      const donde = `${T}, de ${m2(w.desde)} a ${m2(w.hasta)} m`;
      // ── El terreno ──
      const ventana = (c: CargaCorrida) => ({ c, v, sec, W, momW, modo, Hs, donde: `de ${m2(w.desde)} a ${m2(w.hasta)} m del tramo ${i + 1}`, centradora: !!x });
      const terreno = (c: CargaCorrida) => {
          if (d.tensionAdmisible === undefined) return;
          const Nt = c.N + W;
          const adm: number = c.situacion === "GEO-SIS" ? (d.tensionAdmisibleSismo ?? d.tensionAdmisible) : d.tensionAdmisible;
          let qb: number;
          let Hd = Math.abs(c.H);
          if (uniforme) {
            qb = Nt / sec.B;
            // MU-j: el par que pone el muro, con su tirante en el forjado y en la zapata
            if (modo === "uniforme" && Hs !== null) Hd += Math.abs(Nt * sec.yc - (c.M + momW)) / (Hs + h);
          } else {
            const e = (c.M + momW) / Nt - sec.yc;
            qb = Math.abs(e) < sec.B / 2 ? Nt / (sec.B - 2 * Math.abs(e)) : Infinity;
            if (gana(ID.vuelco, (4 * Math.abs(e)) / sec.B, sujeta)) fila({ id: `${T}:vuelco`, descripcion: `Vuelco (${donde})${sujeta ? ": un forjado sujeta el muro" : ""}`, articulo: "CTE DB SE-C 4.4.1", aprovechamiento: (4 * Math.abs(e)) / sec.B, comb: c.comb, grupo: "vuelos", tramo: i, valor: `e = ${m2(Math.abs(e))} m`, limite: `B/4 = ${m2(sec.B / 4)} m`, ...(sujeta ? { informativa: true as const, estado: "neutral" as const } : {}) }, () => ({ que: "vuelco", ...ventana(c) }));
          }
          if (!deEsquina) {
            if (gana(ID.presion, qb / adm, false)) fila({ id: `${T}:presion`, descripcion: `Presión sobre el terreno (${donde}, ${uniforme ? "uniforme" : "sobre el ancho equivalente B − 2e"})`, articulo: "CTE DB SE-C 4.3.1.3", aprovechamiento: qb / adm, comb: c.comb, grupo: "vuelos", tramo: i, valor: `${m1(qb)} kPa`, limite: `${m1(adm)} kPa` }, () => ({ que: "presion", ...ventana(c), adm }));
            if (Number.isFinite(qb) && (!presion || qb / adm > presion.qb / presion.tensionAdmisible)) presion = { qb, tensionAdmisible: adm, comb: c.comb, tramo: i, desde: w.desde };
          }
          const informa = sujeta && modo !== "uniforme";
          // R5 (F14): γR de la situación (CTE DB SE-C, tabla 2.1: 1,5; con sismo, 1,1)
          const gR = coeficientesTerreno(c.situacion);
          if (gana(ID.deslizamiento, (gR.deslizamiento * Hd) / (d.rozamiento * Nt), informa)) fila({ id: `${T}:deslizamiento`, descripcion: `Deslizamiento (${donde})${modo === "uniforme" ? ", con el tirante de la zapata excéntrica" : informa ? ": un forjado sujeta el muro" : ""}`, articulo: "CTE DB SE-C 4.4.1 (tabla 2.1)", aprovechamiento: (gR.deslizamiento * Hd) / (d.rozamiento * Nt), comb: c.comb, grupo: "vuelos", tramo: i, valor: `H = ${m1(Hd)} kN/m`, limite: `μ·N/${gR.textoDeslizamiento} = ${m1((d.rozamiento * Nt) / gR.deslizamiento)} kN/m`, ...(informa ? { informativa: true as const, estado: "neutral" as const } : {}) }, () => ({ que: "deslizamiento", ...ventana(c) }));
      };
      for (const c of D.cargas(v, h, D.geo)) {
        llamadas++;
        if (!(c.N > 0)) {
          // MU4-g: el muro tira de su zapata en esta ventana. El muro reparte a lo largo como una
          // viga de gran canto: se comprueba el tramo entero como sólido rígido (abajo)
          tirar(i, c.N, c.comb, donde);
          continue;
        }
        terreno(c);
      }
      if (op.soloTerreno) continue;
      // ── El hormigón ──
      for (const c of D.cargas(v, h, D.elu)) {
        llamadas++;
        if (!(c.N > 0)) {
          // El muro tira: no hay presión neta que arme la cara inferior. Del lado seguro, cada vuelo
          // cuelga del muro con su peso y sus tierras, con la tracción del hormigón en masa arriba
          tirar(i, c.N, c.comb, donde);
          for (const lado of ["izquierda", "derecha"] as const) {
            const vuelo = lado === "izquierda" ? sec.vi : sec.vd;
            if (!(vuelo > 1e-9)) continue;
            const g = c.situacion === "ELU-PT" ? 1.35 : 1;
            const Ms = (g * (PESO_HORMIGON_CORRIDA * h + d.pesoEspecifico * tierras[lado]) * vuelo * vuelo) / 2;
            const Mcr = (((0.7 * conc.fctm) / 1.5) * 1000 * h * h) / 6;
            if (gana(ID.traccion, Ms / Mcr, false)) fila({ id: `${T}:traccion-superior`, descripcion: `Cara superior del vuelo que cuelga del muro que tira (${m2(vuelo)} m; ${donde}): sin armadura superior`, articulo: "CE Anejo 19 §12.6.1", aprovechamiento: Ms / Mcr, comb: c.comb, grupo: "canto", tramo: i, valor: `MEd = ${m1(Ms)} kN·m/m`, limite: `fctd·h²/6 = ${m1(Mcr)} kN·m/m` }, () => ({ que: "cuelga", largo: vuelo, g, tierras: tierras[lado] }));
          }
          continue;
        }
        maxNd = Math.max(maxNd, c.N);
        let conPeso = false;
        let p = presionCorrida(sec, c.N, c.M, uniforme);
        // Con poco axil, la resultante de lo que da el muro sale de la zapata aunque con su peso no
        // vuelque: entonces, del lado seguro, la presión total (sin descontar el peso) arma los vuelos
        if (p.vuelca) [p, conPeso] = [presionCorrida(sec, c.N + W, c.M + momW, uniforme), true];
        if (p.vuelca) {
          if (gana(ID.equilibrio, Infinity, false)) fila({ id: `${T}:equilibrio`, descripcion: `La resultante de cálculo cae fuera de la zapata (${donde})`, articulo: "CTE DB SE-C 4.4.1", aprovechamiento: Infinity, comb: c.comb, grupo: "vuelos", tramo: i }, () => ({ que: "equilibrio", ...ventana(c) }));
          continue;
        }
        for (const lado of ["izquierda", "derecha"] as const) {
          const vuelo = lado === "izquierda" ? sec.vi : sec.vd;
          if (!(vuelo > 1e-9)) continue;
          const sg = lado === "izquierda" ? -1 : 1;
          const borde = lado === "izquierda" ? sec.y0 : sec.y1;
          const entre = (a: number, b: number) => integralPresion(p, Math.min(a, b), Math.max(a, b));
          if (vuelo <= 2 * h + 1e-9) {
            // Rígido: la biela desde 0,25·t dentro del eje (EHE-08 58.4.1.1)
            const { F, S } = entre(0, borde);
            const x1 = F > 0 ? Math.abs(S / F) : 0;
            const Td = Math.max(0, (F * (x1 - 0.25 * sec.t)) / (0.85 * (dt / 1000)));
            const u = (Td * 1000) / (AsT * fydT);
            utilT = Math.max(utilT, u);
            if (gana(IDS[lado].tirante, u, false)) fila({ id: `${T}:tirante-${lado}`, descripcion: `Armadura transversal del vuelo ${lado === "izquierda" ? "izquierdo" : "derecho"} (biela y tirante; ${donde})`, articulo: "CE Anejo 19 §6.5 (EHE-08 58.4.1.1)", aprovechamiento: u, comb: c.comb, grupo: "transversal", tramo: i, valor: `Td = ${m1(Td)} kN/m`, limite: `As·fyd = ${m1((AsT * fydT) / 1000)} kN/m` }, () => ({ que: "tirante", ...ventana(c), lado, conPeso, valor: Td }));
          } else {
            const ref = sg * (0.5 - S1) * sec.t;
            const { F, S } = entre(ref, borde);
            const Md = Math.abs(S - ref * F);
            const r = momentoResistente(AsT, 1000, dt, conc.fcd, fyd);
            const u = r.sobrearmada ? Infinity : Md / Math.max(r.MRd, 1e-9);
            if (Number.isFinite(u)) utilT = Math.max(utilT, u);
            if (gana(IDS[lado].flexion, u, false)) fila({ id: `${T}:flexion-${lado}`, descripcion: `Flexión del vuelo ${lado === "izquierda" ? "izquierdo" : "derecho"} (a ${m2(S1)}·t dentro de la cara; ${donde})`, articulo: "CE Anejo 19 §6.1 (EHE-08 58.4.2.1.1)", aprovechamiento: u, comb: c.comb, grupo: r.sobrearmada ? "canto" : "transversal", tramo: i, valor: `MEd = ${m1(Md)} kN·m/m`, limite: `MRd = ${m1(r.MRd)} kN·m/m` }, () => ({ que: "flexion", ...ventana(c), lado, conPeso, valor: Md, S1 }));
            if (vuelo > dt / 1000) {
              const Vd = entre(sg * (sec.t / 2 + dt / 1000), borde).F;
              const VRd = cortanteResistente(1000, dt, AsT / (1000 * dt), d.fck);
              if (gana(IDS[lado].cortante, Vd / VRd, false)) fila({ id: `${T}:cortante-${lado}`, descripcion: `Cortante del vuelo ${lado === "izquierda" ? "izquierdo" : "derecho"}, a un canto útil de la cara (${donde})`, articulo: "CE Anejo 19 §6.2.2", aprovechamiento: Vd / VRd, comb: c.comb, grupo: "canto", tramo: i, valor: `VEd = ${m1(Vd)} kN/m`, limite: `VRd,c = ${m1(VRd)} kN/m` }, () => ({ que: "cortante", ...ventana(c), lado, conPeso, valor: Vd }));
            }
          }
        }
        // El vuelo que despega: su peso y sus tierras, con la tracción del hormigón en masa arriba
        if (p.despega > 1e-9 && p.lado) {
          const vuelo = p.lado === "izquierda" ? sec.vi : sec.vd;
          const L = Math.min(p.despega, vuelo);
          if (L > 1e-9) {
            const Ms = (1.35 * (PESO_HORMIGON_CORRIDA * h + d.pesoEspecifico * tierras[p.lado]) * L * L) / 2;
            const Mcr = (((0.7 * conc.fctm) / 1.5) * 1000 * h * h) / 6;
            if (gana(ID.traccion, Ms / Mcr, false)) fila({ id: `${T}:traccion-superior`, descripcion: `Cara superior del vuelo que despega (${m2(L)} m; ${donde}): sin armadura superior`, articulo: "CE Anejo 19 §12.6.1", aprovechamiento: Ms / Mcr, comb: c.comb, grupo: "canto", tramo: i, valor: `MEd = ${m1(Ms)} kN·m/m`, limite: `fctd·h²/6 = ${m1(Mcr)} kN·m/m` }, () => ({ que: "cuelga", largo: L, g: 1.35, tierras: tierras[p.lado!], despega: true }));
          }
        }
        // MU-j: el arranque del muro con el par de la zapata excéntrica
        if (modo === "uniforme" && Hs !== null) {
          // En la base del muro: N·yc, menos lo que el rozamiento de la zapata trae desde su cara inferior
          const m = c.N * sec.yc - c.H * h;
          const Td = Math.abs(c.N * sec.yc - c.M) / (Hs + h);
          if (!tirante || Td > tirante.valor) tirante = { valor: Td, comb: c.comb, tramo: i };
          const a = E.arranque(i, centro);
          if (D.fabrica) continue;
          if (!a) pendiente(`el muro no tiene armado (armado.muros.${D.muro}): su arranque con el par de la zapata excéntrica no se comprueba`);
          else if (Math.abs(m) > 1e-9) {
            const [ten, com] = m > 0 ? [a.izquierda, a.derecha] : [a.derecha, a.izquierda];
            const cap = capacidadFranja({ b: 1000, h: sec.t * 1000, fck: a.fck, fyk: a.fyk, yComp: com.c, AsComp: com.As, yTens: sec.t * 1000 - ten.c, AsTens: ten.As }, c.N);
            if (gana(ID.arranque, cap.mode === "ok" ? Math.abs(m) / Math.max(cap.MRd, 1e-9) : Infinity, false)) fila({ id: `${T}:arranque-muro`, descripcion: `Arranque del muro con el par de la zapata excéntrica (tracciona su cara ${m > 0 ? "izquierda" : "derecha"}; ${donde})`, articulo: "CE Anejo 19 §6.1", aprovechamiento: cap.mode === "ok" ? Math.abs(m) / Math.max(cap.MRd, 1e-9) : Infinity, comb: c.comb, grupo: "muro", tramo: i, valor: `MEd = ${m1(Math.abs(m))} kN·m/m, N = ${m1(c.N)} kN/m`, limite: `MRd = ${m1(cap.MRd)} kN·m/m` }, () => ({ que: "arranque", ...ventana(c), arranque: a, tracciona: m > 0 ? "izquierda" : "derecha", MRd: cap.mode === "ok" ? cap.MRd : null }));
          }
        }
      }
    }
    // ── MU4-g: el tramo entero como sólido rígido, si el muro tira en alguna ventana ──
    if (tirones.has(i) && D.fabrica) {
      const x = tirones.get(i)!;
      pendiente(`el muro es de fábrica y tira de su zapata (${f1(-x.N)} kN/m en ${x.donde}): ni resiste esa tracción ni reparte a lo largo`, x.comb);
    } else if (tirones.has(i) && d.tensionAdmisible !== undefined) {
      const L = t.largo;
      const [Wt, momWt] = [W * L, momW * L];
      const donde = `${T} entero, ${m2(L)} m`;
      for (const c of D.enteras(t.entero, h, D.geo)) {
        llamadas++;
        const Nt = c.N + Wt;
        if (!(c.N > 0)) {
          // Vale la tracción que tapa el peso de la zapata y de sus tierras, con los coeficientes de
          // estabilidad del DB SE-C (tabla 2.1: 0,9 lo que estabiliza; 1,8 lo que no, 1,2 con sismo)
          const g = c.situacion === "GEO-SIS" ? 1.2 : 1.8;
          if (gana(`${T}:levantamiento`, Wt > 0 ? (g * -c.N) / (0.9 * Wt) : Infinity, false)) fila({ id: `${T}:levantamiento`, descripcion: `El muro tira de su zapata (${donde}): la tracción, con el peso de la zapata y de sus tierras`, articulo: "CTE DB SE-C 2.4.2.2", aprovechamiento: Wt > 0 ? (g * -c.N) / (0.9 * Wt) : Infinity, comb: c.comb, grupo: "vuelos", tramo: i, valor: `${f1(g)}·T = ${m1(g * -c.N)} kN`, limite: `0,9·W = ${m1(0.9 * Wt)} kN` }, () => ({ que: "levantamiento", T: -c.N, W: Wt, g }));
          if (!(Nt > 0)) continue;
        }
        const adm = c.situacion === "GEO-SIS" ? (d.tensionAdmisibleSismo ?? d.tensionAdmisible) : d.tensionAdmisible;
        const eL = c.ML / Nt;
        const eB = uniforme ? 0 : (c.M + momWt) / Nt - sec.yc;
        const [Le, Be] = [L - 2 * Math.abs(eL), sec.B - 2 * Math.abs(eB)];
        const qb = Le > 0 && Be > 0 ? Nt / (Le * Be) : Infinity;
        if (gana(`${T}:solido-vuelco`, (4 * Math.abs(eL)) / L, false)) fila({ id: `${T}:solido-vuelco`, descripcion: `Vuelco a lo largo del muro (${donde}, como sólido rígido)`, articulo: "CTE DB SE-C 4.4.1", aprovechamiento: (4 * Math.abs(eL)) / L, comb: c.comb, grupo: "vuelos", tramo: i, valor: `e = ${m2(Math.abs(eL))} m`, limite: `L/4 = ${m2(L / 4)} m` }, () => ({ que: "solido", c, W: Wt, momW: momWt, L, sec, uniforme }));
        if (gana(`${T}:solido-presion`, qb / adm, false)) fila({ id: `${T}:solido-presion`, descripcion: `Presión sobre el terreno (${donde}, como sólido rígido, sobre el área equivalente)`, articulo: "CTE DB SE-C 4.3.1.3", aprovechamiento: qb / adm, comb: c.comb, grupo: "vuelos", tramo: i, valor: `${m1(qb)} kPa`, limite: `${m1(adm)} kPa` }, () => ({ que: "solido", c, W: Wt, momW: momWt, L, sec, uniforme, adm }));
      }
    }
    if (op.soloTerreno) continue;
    maximos.set(i, maxNd);
    // Bajo un hueco que llega a la base, la zapata es una viga entre las jambas, cargada por el terreno (ZT3:
    // con su barra en el cálculo, va con lo demás de la zapata a lo largo del muro)
    if (!D.enCalculo?.largo.some((x) => x.tramo === i && x.hueco)) t.huecos.forEach(([a, b], k) => {
      const L = b - a;
      if (!(L > 0.05) || !(maxNd > 0)) return;
      const r = momentoResistente(AsL * sec.B, sec.B * 1000, dl, conc.fcd, fyd);
      const Ma = (maxNd * L * L) / 12;
      fila({ id: `${T}:hueco-${k + 1}-inferior`, descripcion: `Bajo el hueco de ${m2(a)} a ${m2(b)} m: la zapata como viga entre las jambas, armadura longitudinal`, articulo: "CE Anejo 19 §6.1", aprovechamiento: r.sobrearmada ? Infinity : Ma / Math.max(r.MRd, 1e-9), grupo: "longitudinal", tramo: i, valor: `MEd = ${m1(Ma)} kN·m`, limite: `MRd = ${m1(r.MRd)} kN·m` }, () => ({ que: "hueco", q: maxNd, L, B: sec.B }));
      const Mc = (maxNd * L * L) / 24;
      const Mcr = (((0.7 * conc.fctm) / 1.5) * 1000 * sec.B * h * h) / 6;
      fila({ id: `${T}:hueco-${k + 1}-superior`, descripcion: `Bajo el hueco de ${m2(a)} a ${m2(b)} m: la cara superior en el centro, sin armadura superior`, articulo: "CE Anejo 19 §12.6.1", aprovechamiento: Mc / Mcr, grupo: "canto", tramo: i, valor: `MEd = ${m1(Mc)} kN·m`, limite: `fctd·B·h²/6 = ${m1(Mcr)} kN·m` }, () => ({ que: "hueco", q: maxNd, L, B: sec.B, superior: true }));
    });
    // ── Las vigas centradoras del tramo ──
    for (const { c, casos } of deTrozo) {
      const cara = Math.max(Math.abs(sec.y0), Math.abs(sec.y1));
      const luz = Math.abs(c.luz);
      const brazo = luz - cara;
      const de = (lista: readonly CombinacionCorrida[], sismo: boolean | null) => {
        let sup: EsfuerzoCentradora | undefined;
        let inf: EsfuerzoCentradora | undefined;
        const rango: Record<string, [number, number]> = {};
        for (const x of D.escalar(casos, lista)) {
          rango[x.comb] = [Math.min(...x.valores), Math.max(...x.valores)];
          if (sismo !== null && (x.situacion === "ELU-SIS") !== sismo) continue;
          for (const Q of x.valores) {
            const e = { Vd: Math.abs(Q), Md: Math.abs(Q) * brazo, comb: x.comb };
            if (Q > 0 && (!sup || e.Md > sup.Md)) sup = e;
            if (Q < 0 && (!inf || e.Md > inf.Md)) inf = e;
          }
        }
        return { sup, inf, rango };
      };
      const [est, sis, cp, geo] = [de(D.elu, false), de(D.elu, true), de(D.cp, null), de(D.geo, null)];
      const todos = [est.sup, est.inf, sis.sup, sis.inf].filter((x) => !!x);
      const peor = todos.reduce<EsfuerzoCentradora | undefined>((m, x) => (!m || x.Md > m.Md ? x : m), undefined);
      const elu = de(D.elu, null);
      const cz: CentradoraZapata = {
        pilar: c.pilar,
        direccion: "x",
        luz,
        angulo: 0,
        dCara: cara,
        ...(peor ? { Vd: peor.Vd, Md: peor.Md, comb: peor.comb } : {}),
        ...(est.sup ? { superior: est.sup } : {}),
        ...(est.inf ? { inferior: est.inf } : {}),
        ...(sis.sup ? { superiorSismo: sis.sup } : {}),
        ...(sis.inf ? { inferiorSismo: sis.inf } : {}),
        ...(cp.sup ? { cpSuperior: cp.sup } : {}),
        ...(cp.inf ? { cpInferior: cp.inf } : {}),
        descarga: { geo: geo.rango, elu: elu.rango },
      };
      // Dentro de la zapata, donde está el flector máximo: el muro del trozo, con su resultante N en el eje y su M en la cara inferior
      const suyo = t.entre(c.a, c.b);
      const sg = Math.sign(c.luz);
      const P = casos.map((_, k) => suyo[3 * k]!);
      const cargas: CargasCentradora = { P, R: P.map((N, k) => N + casos[k]!), M0: P.map((_, k) => sg * (suyo[3 * k + 1]! + h * suyo[3 * k + 2]!)) };
      const dentro = dentroDeZapata({ yL: cara - sec.B, pilar: sec.t / 2, cara }, (por) => {
        const x = por(cargas);
        return { elu: D.escalar(x, D.elu), cp: D.escalar(x, D.cp) };
      });
      if (dentro) cz.dentro = dentro;
      const dem: DemandasVigaCimentacion = { id: `${D.muro} → ${c.pilar}`, de: D.muro, a: c.pilar, tipo: "centradora", luz, caraDe: cara, caraA: E.caraPilar?.(c.pilar) ?? 0, centradora: cz, conCp: D.cp.length > 0, axil: null, pendientes: [] };
      const previa = suyas[c.pilar];
      let viga: CentradoraCorrida | undefined = previa;
      let origen: CentradoraComprobada["origen"] = previa?.b !== undefined && previa.h !== undefined && previa.armado ? "proyecto" : "sin-viga";
      let cv: ReturnType<typeof comprobarVigaCimentacion> | null = null;
      if (op.proponerVigas) {
        const pr = proponerVigaCimentacion(dem, { de: D.muro, a: c.pilar, ...(previa?.b !== undefined && previa.h !== undefined ? { b: previa.b, h: previa.h } : {}) }, d.fck, E.datosArmado);
        cv = pr.comprobacion;
        if (pr.viga) [viga, origen] = [{ b: pr.viga.b, h: pr.viga.h, armado: pr.viga.armado }, "propuesto"];
        else pendiente(`la centradora a ${c.pilar} no tiene propuesta: ${pr.motivo}`);
      } else if (origen === "proyecto") cv = comprobarVigaCimentacion(dem, previa!.b!, previa!.h!, d.fck, previa!.armado as ArmadoVanoViga, E.datosArmado);
      else pendiente(`la centradora a ${c.pilar} no tiene sección o armado (armado.zapatasCorridas.${D.muro}.centradoras): no se comprueba`);
      for (const p of cv?.pendientes ?? []) pendiente(`la centradora a ${c.pilar}: ${p.motivo}`);
      for (const f of cv?.filas ?? [])
        fila({ id: `centradora-${c.pilar}/${f.id}`, descripcion: `Centradora a ${c.pilar}: ${f.descripcion}`, articulo: f.articulo, aprovechamiento: f.aprovechamiento, estado: f.estado, grupo: "viga", centradora: c.pilar, tramo: i, ...(f.comb ? { comb: f.comb } : {}), ...(valorDe(f.fila) ? { valor: valorDe(f.fila) } : {}), ...(limiteDe(f.fila) ? { limite: limiteDe(f.fila) } : {}), ...(f.informativa ? { informativa: true as const } : {}) }, () => ({ que: "viga", dem, viga: viga as CentradoraCompleta, fila: f }));
      // El par de su trozo llega a la viga a lo largo del muro y de la zapata: su torsor, como información
      if (peor) fila({ id: `centradora-${c.pilar}/torsor`, descripcion: `Centradora a ${c.pilar}: el par de su trozo de muro (de ${m2(c.a)} a ${m2(c.b)} m) llega a la viga a lo largo del muro y de la zapata; no se comprueba`, articulo: "—", aprovechamiento: 0, estado: "neutral", informativa: true, grupo: "viga", centradora: c.pilar, tramo: i, comb: peor.comb, valor: `T ≈ ${m1((peor.Vd * (luz - Math.abs(sec.yc))) / 2)} kN·m a cada lado` }, () => ({ que: "dato" }));
      centradoras.push({ pilar: c.pilar, tramo: i, s: c.s, tributaria: [c.a, c.b], luz, cara, casos, descarga: cz.descarga!, Vd: peor?.Vd ?? 0, Md: peor?.Md ?? 0, ...(viga ? { viga } : {}), origen, cumple: !!cv?.cumple });
    }
  }
  // ── ZT2: las centradoras que van en el cálculo, con sus esfuerzos del modelo ──
  if (D.enCalculo && !op.soloTerreno && op.tramo === undefined)
    for (const pilar of Object.keys(suyas).sort()) {
      const x = E.centradoraModelo?.(pilar, (tramo, lado) => Math.abs(lado > 0 ? secciones[tramo]!.y1 : secciones[tramo]!.y0)) ?? { motivo: "no está en el modelo" };
      if ("motivo" in x) {
        pendiente(`la centradora a ${pilar} no va en el cálculo (${x.motivo}): no se comprueba`);
        continue;
      }
      const previa = suyas[pilar]!;
      const { dem, tramo, s } = x;
      let viga: CentradoraCorrida | undefined = previa;
      let origen: CentradoraComprobada["origen"] = previa.armado ? "proyecto" : "sin-viga";
      let cv: ReturnType<typeof comprobarVigaCimentacion> | null = null;
      if (op.proponerVigas) {
        const pr = proponerVigaCimentacion(dem, { de: D.muro, a: pilar, b: previa.b!, h: previa.h! }, d.fck, E.datosArmado);
        cv = pr.comprobacion;
        if (pr.viga) [viga, origen] = [{ b: pr.viga.b, h: pr.viga.h, armado: pr.viga.armado }, "propuesto"];
        else pendiente(`la centradora a ${pilar} no tiene propuesta: ${pr.motivo}`);
      } else if (previa.armado) cv = comprobarVigaCimentacion(dem, previa.b!, previa.h!, d.fck, previa.armado as ArmadoVanoViga, E.datosArmado);
      else pendiente(`la centradora a ${pilar} no tiene armado (armado.zapatasCorridas.${D.muro}.centradoras): no se comprueba`);
      for (const p of cv?.pendientes ?? []) pendiente(`la centradora a ${pilar}: ${p.motivo}`);
      for (const f of cv?.filas ?? [])
        fila({ id: `centradora-${pilar}/${f.id}`, descripcion: `Centradora a ${pilar} (en el cálculo): ${f.descripcion}`, articulo: f.articulo, aprovechamiento: f.aprovechamiento, estado: f.estado, grupo: "viga", centradora: pilar, tramo, ...(f.comb ? { comb: f.comb } : {}), ...(valorDe(f.fila) ? { valor: valorDe(f.fila) } : {}), ...(limiteDe(f.fila) ? { limite: limiteDe(f.fila) } : {}), ...(f.informativa ? { informativa: true as const } : {}) }, () => ({ que: "viga", dem, viga: viga as CentradoraCompleta, fila: f }));
      const zonas = dem.modelo?.zonas ?? [];
      const Md = Math.max(0, ...zonas.flatMap((y) => [Math.abs(y.positivo.valor), Math.abs(y.negativo.valor)]));
      const Vd = Math.max(0, ...zonas.map((y) => Math.abs(y.cortante.valor)));
      centradoras.push({ pilar, tramo, s, tributaria: [s, s], luz: dem.luz, cara: dem.caraDe, casos: new Float64Array(D.nb), descarga: { geo: {}, elu: {} }, Vd, Md, ...(viga ? { viga } : {}), origen, cumple: !!cv?.cumple });
    }
  // ── ZT3: la zapata a lo largo del muro, que en el cálculo es una barra de su sección bruta ──
  if (D.enCalculo?.largo.length && !op.soloTerreno)
    for (const t of D.tramos) {
      if (op.tramo !== undefined && op.tramo !== t.tramo) continue;
      const T = `T${t.tramo + 1}`;
      const B = secciones[t.tramo]!.B;
      const [bmm, hmm, z9] = [B * 1000, h * 1000, 0.9 * dl];
      const tor = torsionRC({ b: bmm, h: hmm, fck: d.fck, fyk: d.fyk, cPrima: d.recubrimiento + tr.diametro + lg.diametro / 2 });
      const VRdc = cortanteResistente(bmm, dl, AsL / (1000 * dl), d.fck);
      // La sección en masa, y las barras de cada cara
      const Mcr = (((0.7 * conc.fctm) / 1.5) * bmm * hmm * hmm) / 6e6;
      const FRdInf = (AsL * B * fyd) / 1000;
      const sup = z.superior;
      const zs = 0.9 * (hmm - d.recubrimiento - (sup?.diametro ?? 0) / 2);
      const FRdSup = sup ? (areaPorMetro(sup) * B * fyd) / 1000 : 0;
      const [idI, idS, idV] = [`${T}:largo-inferior`, `${T}:largo-superior`, `${T}:largo-cortante`];
      for (const x of D.enCalculo.largo) {
        if (x.tramo !== t.tramo) continue;
        const donde = `a ${m2(x.s - t.s0)} m del inicio de ${T}`;
        // Bajo una puerta, el terreno carga la zapata entre las jambas: como viga empotrada en ellas, sobre lo que
        // le da el muro (su carga entra en la barra por los nudos)
        const Lh = x.hueco ? x.hueco[1] - x.hueco[0] : 0;
        const q = Lh > 0.05 ? (maximos.get(t.tramo) ?? 0) : 0;
        for (const c of x.partes()) {
          const S = c.estatica;
          const A = c.sismo ?? CERO4;
          const tira = Math.max(0, S[3]! + A[3]!);
          const Mi = Math.max(0, S[2]! + A[2]! + (q * Lh * Lh) / 12);
          const Fi = (Mi * 1000) / z9 + tira;
          if (gana(idI, Fi / FRdInf, false)) fila({ id: idI, descripcion: `Armadura longitudinal de abajo: ${x.barra ? "la flexión de la zapata a lo largo del muro y el tirante de la base" : "el tirante de la base del muro (articulada: la flexión a lo largo es del muro)"} (${donde}${q ? ", junto a la puerta" : ""})`, articulo: "CE Anejo 19 §6.1", aprovechamiento: Fi / FRdInf, grupo: "longitudinal", comb: c.comb, tramo: t.tramo, valor: x.barra ? `M/z + T = ${m1((Mi * 1000) / z9)} + ${m1(tira)} kN` : `T = ${m1(tira)} kN`, limite: `As·fyd = ${m1(FRdInf)} kN` }, () => ({ que: "largo", cual: "inferior", S, A, q, Lh, barra: x.barra, B }));
          if (!x.barra) continue;
          const Ms = Math.max(0, A[2]! - S[2]! + (q * Lh * Lh) / 24);
          const us = sup ? (Ms * 1000) / zs / FRdSup : Ms / Mcr;
          if (gana(idS, us, false)) fila({ id: idS, descripcion: `Cara de arriba de la zapata a lo largo del muro (${donde}${q ? ", bajo la puerta" : ""}): ${sup ? "armadura longitudinal superior" : "sin armadura superior"}`, articulo: sup ? "CE Anejo 19 §6.1" : "CE Anejo 19 §12.6.1", aprovechamiento: us, grupo: "superior", comb: c.comb, tramo: t.tramo, valor: `MEd = ${m1(Ms)} kN·m`, limite: sup ? `MRd = ${m1((FRdSup * zs) / 1000)} kN·m` : `fctd·B·h²/6 = ${m1(Mcr)} kN·m` }, () => ({ que: "largo", cual: "superior", S, A, q, Lh, barra: true, B }));
          // Sin cercos: con el tirante, el cortante que aguanta el hormigón baja (6.2)
          const V = Math.abs(S[0]!) + A[0]! + (q * Lh) / 2;
          const Tx = Math.abs(S[1]!) + A[1]!;
          const VRd = Math.max(1e-9, VRdc - (0.15 * tira * dl) / hmm);
          const uv = V / VRd + (tor ? Tx / tor.TRdC : Tx > 1e-9 ? Infinity : 0);
          if (gana(idV, uv, false)) fila({ id: idV, descripcion: `Cortante y torsión de la zapata a lo largo del muro, sin cercos (${donde}${q ? ", junto a la puerta" : ""})`, articulo: "CE Anejo 19 §6.3.2(5)", aprovechamiento: uv, grupo: "canto", comb: c.comb, tramo: t.tramo, valor: `V = ${m1(V)} kN, T = ${m1(Tx)} kN·m`, limite: `VRd,c = ${m1(VRd)} kN, TRd,c = ${tor ? m1(tor.TRdC) : "—"} kN·m` }, () => ({ que: "largo", cual: "cortante", S, A, q, Lh, barra: true, B, tor }));
        }
      }
    }
  // ── La esquina como una pieza (§14): el terreno bajo el bloque de cada quiebro ──
  if (d.tensionAdmisible !== undefined)
    for (const b of esquinas) {
      if (!b.valido || (op.tramo !== undefined && op.tramo !== b.a && op.tramo !== b.c)) continue;
      const r = terrenoBloque(
        {
          V: b.V,
          brazos: [
            { D, tramo: b.a, desde: b.brazoA[0], hasta: b.brazoA[1], h, centradoras: deTrozos.get(b.a) ?? [] },
            { D, tramo: b.c, desde: b.brazoC[0], hasta: b.brazoC[1], h, centradoras: deTrozos.get(b.c) ?? [] },
          ],
          piezas: [{ poligonos: b.piezas, h, tierras, total: { A: b.A, S: [b.A * b.G[0], b.A * b.G[1]] }, izquierda: b.izquierda, derecha: b.derecha }],
          uniforme: modos[b.a] !== "lineal" || modos[b.c] !== "lineal",
          id: `T${b.a + 1}-T${b.c + 1}:presion`,
          donde: `en la esquina de T${b.a + 1} y T${b.c + 1}`,
          // Si falla, que crezca el tramo más estrecho de los dos
          tramo: secciones[b.c]!.B < secciones[b.a]!.B ? b.c : b.a,
          desde: b.brazoA[0],
        },
        D.geo,
        D.bloques,
        D.nb,
        d,
      );
      llamadas += r.llamadas;
      for (const f of r.filas) if (gana(f.id, f.aprovechamiento, false)) fila(f, () => origenDe<OrigenCorrida>(f)!);
      if (r.peor && (!presion || r.peor.qb / r.peor.tensionAdmisible > presion.qb / presion.tensionAdmisible)) presion = r.peor;
    }
  // ── §15: el terreno bajo el bloque de cada junta con la zapata de otro muro ──
  if (d.tensionAdmisible !== undefined)
    for (const { j, b } of juntas) {
      const mio = b.lados.find((l) => l.muro === D.muro)!;
      const suyo = b.lados.find((l) => l.muro !== D.muro)!;
      const T = `T${mio.tramo + 1}`;
      const id = `${T}-${suyo.muro}:presion`;
      const r = terrenoBloque(
        {
          V: b.V,
          brazos: [
            { D, tramo: mio.tramo, desde: mio.brazo[0], hasta: mio.brazo[1], h, centradoras: deTrozos.get(mio.tramo) ?? [] },
            { D: j.otro.D, tramo: suyo.tramo, desde: suyo.brazo[0], hasta: suyo.brazo[1], h: j.otro.h, centradoras: j.otro.centradoras.get(suyo.tramo) ?? [] },
          ],
          piezas: [
            { poligonos: mio.piezas, h, tierras, total: mio.total, izquierda: mio.izquierda, derecha: mio.derecha },
            { poligonos: suyo.piezas, h: j.otro.h, tierras: j.otro.tierras, total: suyo.total, izquierda: suyo.izquierda, derecha: suyo.derecha },
          ],
          uniforme: modos[mio.tramo] !== "lineal" || (j.otro.modos[suyo.tramo] ?? "lineal") !== "lineal",
          id,
          donde: `en la junta de ${T} con ${suyo.muro} (${b.contacto.tipo === "esquina" ? "en esquina" : "en T"})`,
          tramo: mio.tramo,
          desde: mio.brazo[0],
        },
        D.geo,
        D.bloques,
        D.nb,
        d,
      );
      llamadas += r.llamadas;
      for (const f of r.filas) if (gana(f.id, f.aprovechamiento, false)) fila(f, () => origenDe<OrigenCorrida>(f)!);
      if (r.peor && (!presion || r.peor.qb / r.peor.tensionAdmisible > presion.qb / presion.tensionAdmisible)) presion = r.peor;
      const f = filas.get(id);
      if (f && !filasJuntas.some((x) => x.id === id)) filasJuntas.push({ otro: suyo.muro, id, estado: f.estado });
    }
  // ── Reglas de armado ──
  if (!op.soloTerreno) {
    const asMin = asMinRectangular(1000, h * 1000, conc.fctm, fyd);
    fila({ id: "cuantia-min-transversal", descripcion: "Cuantía mínima de la armadura transversal", articulo: "CE Anejo 19 §9.2.1.1 (9.1)", aprovechamiento: asMin / Math.max(AsT, 1e-9), grupo: "transversal", valor: `${asMin.toFixed(0)} mm²/m`, limite: `${AsT.toFixed(0)} mm²/m` }, () => ({ que: "cuantia", barras: tr }));
    // La de reparto: la geométrica y el 20 % de la principal
    const asRep = Math.max(cuantiaGeometrica(d.fyk) * 1000 * h * 1000, 0.2 * AsT);
    fila({ id: "cuantia-min-longitudinal", descripcion: "Armadura longitudinal de reparto (la geométrica mínima y el 20 % de la transversal)", articulo: "CE Anejo 19 §9.3.1.1(2)", aprovechamiento: asRep / Math.max(AsL, 1e-9), grupo: "longitudinal", valor: `${asRep.toFixed(0)} mm²/m`, limite: `${AsL.toFixed(0)} mm²/m` }, () => ({ que: "reparto" }));
    for (const [id, que, b, grupo] of [["separacion-transversal", "transversales", tr, "transversal"], ["separacion-longitudinal", "longitudinales", lg, "longitudinal"]] as const)
      fila({ id, descripcion: `Separación de las barras ${que}`, articulo: "CE Anejo 19 §9.3.1.1", aprovechamiento: b.separacion / S_MAX, grupo, valor: `${b.separacion} mm`, limite: `${S_MAX} mm` }, () => ({ que: "separacion", s: b.separacion }));
    if (z.superior) {
      const AsS = areaPorMetro(z.superior);
      fila({ id: "cuantia-min-superior", descripcion: "Cuantía mínima de la armadura longitudinal superior", articulo: "CE Anejo 19 §9.2.1.1 (9.1)", aprovechamiento: asMin / Math.max(AsS, 1e-9), grupo: "superior", valor: `${asMin.toFixed(0)} mm²/m`, limite: `${AsS.toFixed(0)} mm²/m` }, () => ({ que: "cuantia", barras: z.superior! }));
      fila({ id: "separacion-superior", descripcion: "Separación de las barras longitudinales superiores", articulo: "CE Anejo 19 §9.3.1.1", aprovechamiento: z.superior.separacion / S_MAX, grupo: "superior", valor: `${z.superior.separacion} mm`, limite: `${S_MAX} mm` }, () => ({ que: "separacion", s: z.superior!.separacion }));
    }
    // Anclaje de la transversal desde la cara del muro (CE A19 §8.4 y §9.8.2.1); si la recta no cabe y la patilla sí, aviso
    const vuelo = Math.max(...secciones.flatMap((s) => [s.vi, s.vd]));
    if (vuelo > 1e-9) {
      const fbd = 2.25 * ((0.7 * conc.fctm) / 1.5);
      const lb = (tr.diametro / 4) * (fyd / fbd);
      const lbd = Math.max(lb * Math.min(1, Math.max(utilT, asMin / Math.max(AsT, 1e-9))), 0.3 * lb, 10 * tr.diametro, 100);
      const disponible = Math.max(vuelo * 1000 + 0.35 * D.espesor * 1000 - d.recubrimiento, 1);
      const u = lbd / disponible;
      const patilla = alfaPatilla((tr.separacion - tr.diametro) / 2, tr.diametro) * lbd <= disponible;
      fila({ id: "anclaje-transversal", descripcion: `Anclaje de la armadura transversal${u > 1 ? (patilla ? ": recta no cabe, detallar con patilla" : ": no cabe ni con patilla") : ""}`, articulo: "CE Anejo 19 §8.4 y §9.8.2.1", aprovechamiento: u, estado: u <= 1 ? "ok" : "warn", informativa: true, grupo: "vuelos", valor: `lbd = ${lbd.toFixed(0)} mm`, limite: `disp. = ${disponible.toFixed(0)} mm` }, () => ({ que: "anclaje", vuelo, uso: utilT }));
    }
    if (tirante) fila({ id: "tirante-forjado", descripcion: `El forjado que sujeta el muro, como tirante del par de la zapata excéntrica (tramo ${tirante.tramo + 1}): no se comprueba aquí`, articulo: "—", aprovechamiento: 0, estado: "neutral", informativa: true, grupo: "muro", comb: tirante.comb, valor: `T = ${m1(tirante.valor)} kN/m` }, () => ({ que: "dato" }));
  }
  // Con el muro tirando, sus esperas tienen que anclar esa tracción en la zapata: no se comprueba aquí
  for (const [i, x] of D.fabrica ? [] : [...tirones].sort((p, q) => p[0] - q[0]))
    fila({ id: `T${i + 1}:arranque-traccion`, descripcion: `El muro tira de su zapata (hasta ${f1(-x.N)} kN/m en ${x.donde}): se comprueba el tramo entero como sólido rígido (el muro reparte a lo largo); el anclaje de sus esperas en la zapata no se comprueba aquí`, articulo: "CE Anejo 19 §8.4", aprovechamiento: 0, estado: "neutral", informativa: true, grupo: "muro", comb: x.comb, tramo: i, valor: `T = ${f1(-x.N)} kN/m` }, () => ({ que: "dato" }));
  const lista = [...filas.values()];
  const cumple = !pendientes.length && lista.length > 0 && !lista.some((f) => f.estado === "fail") && centradoras.every((c) => c.cumple);
  for (const x of filasJuntas) x.estado = filas.get(x.id)?.estado ?? x.estado;
  return { muro: D.muro, cumple, filas: lista, pendientes, ...(presion ? { presion } : {}), rigida, modos, secciones, ...(tirante ? { tirante } : {}), centradoras, juntas: filasJuntas, llamadas };
}

/** Lo que una centradora añade a su trozo de muro, por caso base. */
type CargaCentradora = { c: { a: number; b: number }; casos: Float64Array };

/**
 * Un bloque de la zapata que se comprueba frente al terreno de una pieza: la esquina de un quiebro del
 * muro (§14) o la junta con otro muro (§15). Los brazos, los trozos de muro que cargan en él (cada uno de
 * su muro, con el canto de su zapata y sus centradoras); las piezas, la zapata (cada una con su canto y
 * sus tierras).
 */
interface BloqueTerreno {
  V: readonly [number, number];
  brazos: { D: DemandasCorrida; tramo: number; desde: number; hasta: number; h: number; centradoras: readonly CargaCentradora[] }[];
  piezas: { poligonos: readonly (readonly [number, number])[][]; h: number; tierras: { izquierda: number; derecha: number }; total: { A: number; S: readonly [number, number] }; izquierda: { A: number; S: readonly [number, number] }; derecha: { A: number; S: readonly [number, number] } }[];
  uniforme: boolean;
  id: string;
  /** «en la esquina de T1 y T2», «en la junta de T1 con M2». */
  donde: string;
  /** El tramo que crece al proponer si no cumple, y lo que se da en `presion`. */
  tramo: number;
  desde: number;
}

/**
 * El terreno bajo un bloque, en cada combinación de GEO: lo que dan los brazos (con lo que añaden sus
 * centradoras) y el peso de la zapata y de sus tierras, de una pieza; la presión, uniforme sobre su área
 * si algún tramo va con reparto uniforme o con centradoras, y si no, sobre su área equivalente.
 */
function terrenoBloque(b: BloqueTerreno, geo: readonly CombinacionCorrida[], bloques: DemandasCorrida["bloques"], nb: number, d: DatosZapata): { filas: FilaCorrida[]; peor?: NonNullable<ComprobacionCorrida["presion"]>; llamadas: number } {
  // Por caso base, respecto al vértice: N, su primer momento (con el de M a través, y el de lo horizontal
  // con el canto de su zapata: en su cara inferior)
  const x = new Float64Array(3 * nb);
  let largo = 0;
  for (const br of b.brazos) {
    const t = br.D.tramos[br.tramo]!;
    const n: [number, number] = [t.u[1], -t.u[0]];
    const [s0, s1] = [br.desde, br.hasta];
    largo += s1 - s0;
    const ns = Math.max(1, Math.round((s1 - s0) / 0.25));
    for (let j = 0; j < ns; j++) {
      const [sa, sb] = [s0 + ((s1 - s0) * j) / ns, s0 + ((s1 - s0) * (j + 1)) / ns];
      const r = t.entreConPlano(sa, sb);
      const ml = t.largoTerreno?.(sa, sb);
      const sm = (sa + sb) / 2 - t.s0;
      const C: [number, number] = [t.A[0] + sm * t.u[0] - b.V[0], t.A[1] + sm * t.u[1] - b.V[1]];
      for (let k = 0; k < nb; k++) {
        let N = r[4 * k]!;
        // En el trozo de una centradora, su Q repartido en él (en el eje del muro, como en las ventanas)
        for (const y of br.centradoras) {
          const ov = Math.max(0, Math.min(sb, y.c.b) - Math.max(sa, y.c.a));
          if (ov > 0 && y.c.b > y.c.a) N += (y.casos[k]! * ov) / (y.c.b - y.c.a);
        }
        const [M, H, HL] = [r[4 * k + 1]!, r[4 * k + 2]!, r[4 * k + 3]!];
        const F: [number, number] = [H * n[0] + HL * t.u[0], H * n[1] + HL * t.u[1]];
        x[3 * k]! += N;
        x[3 * k + 1]! += N * C[0] + M * n[0] + br.h * F[0] + (ml ? ml[k]! * t.u[0] : 0);
        x[3 * k + 2]! += N * C[1] + M * n[1] + br.h * F[1] + (ml ? ml[k]! * t.u[1] : 0);
      }
    }
  }
  // El área, el centro y el peso de la zapata y de sus tierras
  let [A, Sx, Sy, W, Wx, Wy] = [0, 0, 0, 0, 0, 0];
  for (const p of b.piezas) {
    A += p.total.A;
    Sx += p.total.S[0];
    Sy += p.total.S[1];
    const [wh, wi, wd] = [PESO_HORMIGON_CORRIDA * p.h, d.pesoEspecifico * p.tierras.izquierda, d.pesoEspecifico * p.tierras.derecha];
    W += wh * p.total.A + wi * p.izquierda.A + wd * p.derecha.A;
    Wx += wh * p.total.S[0] + wi * p.izquierda.S[0] + wd * p.derecha.S[0];
    Wy += wh * p.total.S[1] + wi * p.izquierda.S[1] + wd * p.derecha.S[1];
  }
  const G: [number, number] = [Sx / A, Sy / A];
  // Respecto al centro del bloque
  const v = new Float64Array(3 * nb);
  for (let k = 0; k < nb; k++) {
    const N = x[3 * k]!;
    v[3 * k] = N;
    v[3 * k + 1] = x[3 * k + 1]! - N * (G[0] - b.V[0]);
    v[3 * k + 2] = x[3 * k + 2]! - N * (G[1] - b.V[1]);
  }
  const SW: [number, number] = [Wx - W * G[0], Wy - W * G[1]];
  const piezas = b.piezas.flatMap((p) => p.poligonos.map((q) => q.map((y): [number, number] => [y[0], y[1]])));
  const filas: FilaCorrida[] = [];
  let peor: NonNullable<ComprobacionCorrida["presion"]> | undefined;
  let llamadas = 0;
  let fila: FilaCorrida | undefined;
  const areas = new AreasEquivalentes(piezas);
  for (const c of bloques(v, geo)) {
    llamadas++;
    // El muro tira del bloque: lo ven las ventanas y el tramo entero como sólido rígido
    if (!(c.N > 0)) continue;
    const Nt = c.N + W;
    const adm: number = c.situacion === "GEO-SIS" ? (d.tensionAdmisibleSismo ?? d.tensionAdmisible!) : d.tensionAdmisible!;
    let qb: number;
    let Ae = A;
    if (b.uniforme) qb = Nt / A;
    else {
      const p: [number, number] = [G[0] + (c.Mx + SW[0]) / Nt, G[1] + (c.My + SW[1]) / Nt];
      // Con un área mayor que ésta no llega a la peor: no hace falta calcularla
      if (peor && areas.pasa(p, (Nt / (adm * (peor.qb / peor.tensionAdmisible))) * (1 + 1e-9) + 1e-6)) continue;
      Ae = areas.area(p);
      qb = Ae > 1e-9 ? Nt / Ae : Infinity;
    }
    const u = qb / adm;
    if (!fila || u > fila.aprovechamiento) {
      fila = { id: b.id, descripcion: `Presión sobre el terreno ${b.donde} (de una pieza: ${m2(largo)} m de muro, ${m2(A)} m² de zapata; ${b.uniforme ? "uniforme" : "sobre el área equivalente"})`, articulo: "CTE DB SE-C 4.3.1.3", aprovechamiento: u, estado: u <= 1 + 1e-9 ? "ok" : "fail", comb: c.comb, grupo: "vuelos", tramo: b.tramo, valor: Number.isFinite(qb) ? `${m1(qb)} kPa` : "la carga cae fuera", limite: `${m1(adm)} kPa` };
      apuntar(fila, { que: "bloque", N: c.N, W, A, Ae, largo, uniforme: b.uniforme, adm, sismo: c.situacion === "GEO-SIS" } satisfies OrigenCorrida);
    }
    if (Number.isFinite(qb) && (!peor || u > peor.qb / peor.tensionAdmisible)) peor = { qb, tensionAdmisible: adm, comb: c.comb, tramo: b.tramo, desde: b.desde };
  }
  if (fila) filas.push(fila);
  return { filas, ...(peor ? { peor } : {}), llamadas };
}

// ─── Proponer ───────────────────────────────────────────────────────────────────────────────────

export interface PropuestaCorrida {
  /** null: no hay propuesta (`motivo`). */
  zapata: CorridaCompleta | null;
  comprobacion: ComprobacionCorrida | null;
  probados: number;
  motivo?: string;
}

const redondo = (x: number) => Math.round(x * 100) / 100;

/** Con qué ahorro de hormigón se propone la puntera distinta del talón en vez de los dos vuelos iguales. */
export const AHORRO_ASIMETRICA = 0.05;

/**
 * Propone la zapata corrida de un muro: conserva de `previa` el lindero, el reparto, las centradoras,
 * el hormigón y las tierras; y busca el menor canto de la tabla con el que, con los vuelos mínimos que
 * pide el terreno en cada tramo, la zapata es rígida (si se piden rígidas) y cumple con alguna
 * parrilla. Con lindero, sólo el vuelo libre. Sin él, los dos iguales y, además, con la puntera
 * distinta del talón (MU4-f): se propone ésta sólo si ahorra al menos `AHORRO_ASIMETRICA` de hormigón.
 * Las centradoras, con su sección y su armado de las tablas de las vigas.
 */
export function proponerCorrida(D: DemandasCorrida, previa: ZapataCorrida | undefined, d: DatosZapata, E: EntornoCorrida): PropuestaCorrida {
  if (d.tensionAdmisible === undefined) return { zapata: null, comprobacion: null, probados: 0, motivo: "sin la tensión admisible del terreno no se propone" };
  if (D.tramos.some((t) => !t.valido)) return { zapata: null, comprobacion: null, probados: 0, motivo: "algún tramo del muro no tiene perfil de la base" };
  if (previa?.comun) return D.fabrica ? { zapata: null, comprobacion: null, probados: 0, motivo: MOTIVO_COMUN_FABRICA } : proponerComun(D, previa, d);
  // Lo que el terreno da con cada vuelo, de una búsqueda a la otra (la distinta vuelve a pasar por los iguales)
  const terrenos: Terrenos = new Map();
  const igual = buscarCorrida(D, previa, d, E, false, 0, terrenos);
  if (previa?.lindero || !igual.zapata || igual.motivo || vuelosFijos(previa)) return igual;
  // Con menos canto que el de los iguales tampoco valdría (no sería rígida o no cumpliría): desde él
  const distinta = buscarCorrida(D, previa, d, E, true, igual.zapata.h, terrenos);
  const probados = igual.probados + distinta.probados;
  const volumen = (z: CorridaCompleta) => D.tramos.reduce((a, t) => a + (D.espesor + vuelosDeTramo(z, t.tramo).izquierda! + vuelosDeTramo(z, t.tramo).derecha!) * t.largo * z.h, 0);
  if (distinta.zapata && !distinta.motivo && volumen(distinta.zapata) <= (1 - AHORRO_ASIMETRICA) * volumen(igual.zapata)) return { ...distinta, probados };
  return { ...igual, probados };
}

/** Las filas del terreno de un tramo ya comprobadas, por el canto, el tramo y sus dos vuelos: de lo demás de la zapata no dependen. */
type Terrenos = Map<string, readonly FilaCorrida[]>;

function buscarCorrida(D: DemandasCorrida, previa: ZapataCorrida | undefined, d: DatosZapata, E: EntornoCorrida, asimetrica: boolean, desde = 0, terrenos: Terrenos = new Map()): PropuestaCorrida {
  const base: ZapataCorrida = { ...(previa?.lindero ? { lindero: previa.lindero } : {}), ...(previa?.reparto ? { reparto: previa.reparto } : {}), ...(previa?.centradoras ? { centradoras: previa.centradoras } : {}), ...(previa?.material !== undefined ? { material: previa.material } : {}), ...(previa?.tierras !== undefined ? { tierras: previa.tierras } : {}) };
  // Lo que ha puesto el usuario: una tabla de un solo puesto; y sus vuelos, los que ha dado
  const todas = tablaBarrasZapata();
  const T = { transversal: tablaDe(previa, "inferior.transversal", todas), longitudinal: tablaDe(previa, "inferior.longitudinal", todas), superior: tablaDe(previa, "superior", todas) };
  const suyos = vuelosFijos(previa);
  const minima: ParrillaCorrida = { transversal: T.transversal[0]!, longitudinal: T.longitudinal[0]! };
  let probados = 0;
  let ultimo: ComprobacionCorrida | null = null;
  let motivo = "ningún canto de la tabla cumple";
  /** Los vuelos de un tramo: [izquierdo, derecho]; con lindero, el libre en los dos sitios. */
  type Par = readonly [number, number];
  const lados = (v: Par) => (base.lindero === "izquierda" ? { vueloIzquierda: 0, vueloDerecha: v[1] } : base.lindero === "derecha" ? { vueloIzquierda: v[0], vueloDerecha: 0 } : { vueloIzquierda: v[0], vueloDerecha: v[1] });
  const con = (h: number, vuelos: readonly Par[], inferior: ParrillaCorrida, superior?: BarrasZapata): CorridaCompleta => {
    const iguales = vuelos.every((v) => v[0] === vuelos[0]![0] && v[1] === vuelos[0]![1]);
    return { ...base, ...lados(vuelos[0]!), ...(iguales ? {} : { tramos: Object.fromEntries(vuelos.map((v, i) => [String(i + 1), lados(v)])) }), h, inferior, ...(superior ? { superior } : {}) };
  };
  const falla = (c: ComprobacionCorrida, g: GrupoCorrida) => c.filas.find((f) => f.estado === "fail" && f.grupo === g);
  const k0 = Math.round((base.lindero ? 2 * VUELO_MINIMO_CORRIDA : VUELO_MINIMO_CORRIDA) / PASO_VUELO);
  const kMax = Math.round(VUELO_MAXIMO / PASO_VUELO);
  const m = (k: number) => redondo(k * PASO_VUELO);
  for (const h of tablaDe(previa, "h", CANTOS)) {
    if (h < desde - 1e-9) continue;
    // Los vuelos de cada tramo, los menores con los que el terreno cumple
    const vuelos: Par[] = [];
    let sin = false;
    for (const t of D.tramos) {
      if (suyos) {
        const v = vuelosDeTramo(previa!, t.tramo);
        vuelos.push(base.lindero === "izquierda" ? [v.derecha ?? 0, v.derecha ?? 0] : base.lindero === "derecha" ? [v.izquierda ?? 0, v.izquierda ?? 0] : [v.izquierda ?? v.derecha ?? 0, v.derecha ?? v.izquierda ?? 0]);
        continue;
      }
      const terreno = (ki: number, kd: number) => {
        probados++;
        const clave = `${h}|${t.tramo}|${ki}|${kd}`;
        let filas = terrenos.get(clave);
        if (!filas) terrenos.set(clave, (filas = comprobarCorrida(D, con(h, D.tramos.map(() => [m(ki), m(kd)] as const), minima), d, E, { soloTerreno: true, tramo: t.tramo }).filas));
        return filas;
      };
      const fallan = (k: number) => terreno(k, k).filter((f) => f.estado === "fail");
      const vale = (k: number) => !fallan(k).length;
      // Iguales a los dos lados: el menor de la rejilla de 5 cm, por bisección (con más vuelo hay
      // más ancho y más peso): el propuesto cumple y con 5 cm menos, no
      let hi = k0;
      if (!vale(k0)) {
        const arriba = fallan(kMax);
        if (!arriba.length) {
          let lo = k0;
          hi = kMax;
          while (hi - lo > 1) {
            const mid = (lo + hi) >> 1;
            if (vale(mid)) hi = mid;
            else lo = mid;
          }
        } else if (arriba.some((f) => f.id.endsWith(":levantamiento"))) hi = kMax + 1;
        else {
          // No es monótono (la excéntrica con reparto uniforme: con más vuelo, más par): uno a uno
          for (hi = k0 + 1; hi <= kMax && !vale(hi); hi++);
        }
      }
      if (hi > kMax) {
        sin = true;
        break;
      }
      let [ki, kd] = [hi, hi];
      if (asimetrica && !base.lindero && hi > k0) {
        // La puntera distinta del talón: desde los iguales, se lleva vuelo de un lado al otro
        // mientras baje el mayor aprovechamiento del terreno, y se quita de 5 en 5 cm del lado que
        // lo admita, hasta que no se pueda quitar más
        const peor = (a: number, b: number) => terreno(a, b).reduce((u, f) => (f.estado === "neutral" ? u : Math.max(u, f.aprovechamiento)), 0);
        let u = peor(ki, kd);
        const mover = () => {
          for (;;) {
            const cs = ([[ki + 1, kd - 1], [ki - 1, kd + 1]] as const).filter(([a, b]) => a >= k0 && b >= k0 && a <= kMax && b <= kMax).map(([a, b]) => ({ a, b, u: peor(a, b) }));
            const mejor = cs.sort((x, y) => x.u - y.u)[0];
            if (!mejor || !(mejor.u < 0.99 * u)) return;
            [ki, kd, u] = [mejor.a, mejor.b, mejor.u];
          }
        };
        mover();
        for (;;) {
          const cs = ([[ki - 1, kd], [ki, kd - 1]] as const).filter(([a, b]) => a >= k0 && b >= k0).map(([a, b]) => ({ a, b, u: peor(a, b) })).filter((x) => x.u <= 1 + 1e-9);
          const mejor = cs.sort((x, y) => x.u - y.u)[0];
          if (!mejor) break;
          [ki, kd, u] = [mejor.a, mejor.b, mejor.u];
          mover();
        }
      }
      vuelos.push([m(ki), m(kd)]);
    }
    if (sin) {
      motivo = `con h = ${m2(h)} m el terreno no cumple ni con vuelos de ${VUELO_MAXIMO} m`;
      continue;
    }
    const rigida = () => !(d.rigidas ?? DATOS_ARMADO.zapatasRigidas) || Math.max(...vuelos.flat()) <= 2 * h + 1e-9;
    // Si con los vuelos del terreno ya no es rígida, este canto no vale: sin comprobarlo entero
    if (!rigida()) {
      motivo = `con h = ${m2(h)} m no es rígida`;
      continue;
    }
    // La parrilla: se sube lo que arregla la fila que falla (y el vuelo del tramo, si es la resultante de cálculo la que se sale)
    // ZT3: la superior, sólo si el hormigón en masa no basta a lo largo del muro (-1, sin ella)
    let [it, il, is] = [0, 0, -1];
    if (T.superior.length === 1) is = 0;
    const sup = () => (is < 0 ? undefined : T.superior[is]!);
    let c: ComprobacionCorrida;
    for (;;) {
      probados++;
      c = comprobarCorrida(D, con(h, vuelos, { transversal: T.transversal[it]!, longitudinal: T.longitudinal[il]! }, sup()), d, E);
      const fv = falla(c, "vuelos");
      if (fv && !suyos && fv.tramo !== undefined && Math.max(...vuelos[fv.tramo]!) < VUELO_MAXIMO) {
        // De 25 en 25 cm: cada paso es una comprobación entera
        const mas = (v: number) => Math.min(VUELO_MAXIMO, redondo(v + 5 * PASO_VUELO));
        vuelos[fv.tramo] = [mas(vuelos[fv.tramo]![0]), mas(vuelos[fv.tramo]![1])];
        continue;
      }
      if (fv || falla(c, "canto")) break;
      if (falla(c, "transversal") && it < T.transversal.length - 1) it++;
      else if (falla(c, "longitudinal") && il < T.longitudinal.length - 1) il++;
      else if (falla(c, "superior") && is < T.superior.length - 1) is++;
      else break;
    }
    ultimo = c;
    if (!rigida()) {
      motivo = `con h = ${m2(h)} m no es rígida`;
      continue;
    }
    const f = c.filas.find((x) => x.estado === "fail" && x.grupo !== "muro" && x.grupo !== "viga");
    if (f) {
      motivo = `con h = ${m2(h)} m no cumple «${f.descripcion}»`;
      continue;
    }
    // Las centradoras, con su sección y su armado
    const z = conMarcas(con(h, vuelos, { transversal: T.transversal[it]!, longitudinal: T.longitudinal[il]! }, sup()), previa);
    const fin = comprobarCorrida(D, z, d, E, { proponerVigas: true });
    probados++;
    const centradoras = fin.centradoras.length ? Object.fromEntries(Object.keys(z.centradoras ?? {}).map((p) => [p, fin.centradoras.find((x) => x.pilar === p)?.viga ?? z.centradoras![p]!])) : undefined;
    const muro = falla(fin, "muro");
    return { zapata: { ...z, ...(centradoras ? { centradoras } : {}) }, comprobacion: fin, probados, ...(muro ? { motivo: "el arranque del muro no resiste el par de la zapata excéntrica: más armadura vertical en su base, vigas centradoras o reparto lineal" } : {}) };
  }
  // En una medianera la fábrica no puede llevar el par, así que sin centradoras casi nunca sale
  if (D.fabrica && base.lindero && !base.centradoras) motivo += "; el muro es de fábrica y no toma el par de la zapata excéntrica: póngale vigas centradoras a unos pilares interiores";
  return { zapata: null, comprobacion: ultimo, probados, motivo: motivoConFijas(motivo, previa) };
}

/** ¿Ha puesto el usuario los vuelos (los de todo el muro o los de algún tramo)? Entonces se quedan todos. */
const vuelosFijos = (z: ZapataCorrida | undefined): boolean => !!z?.fijas?.some((k) => k === "vueloIzquierda" || k === "vueloDerecha" || k.startsWith("tramos."));

// ─── Las de un proyecto ─────────────────────────────────────────────────────────────────────────

export interface FilaResumenCorrida {
  id: string;
  descripcion: string;
  articulo: string;
  aprovechamiento: number | null;
  estado: CheckStatus;
  comb?: string;
  valor?: string;
  limite?: string;
  informativa?: true;
}

export interface CorridaComprobada {
  muro: string;
  planta: string;
  origen: "proyecto" | "propuesto" | "sin-zapata";
  zapata?: ZapataCorrida;
  texto?: string;
  hormigon: string;
  cumple: boolean;
  aprovechamiento: number | null;
  manda?: FilaResumenCorrida;
  fallan: number;
  pendientes: { motivo: string; comb?: string }[];
  presion?: ComprobacionCorrida["presion"];
  /** Fase ZT2: con la cimentación en el cálculo, la presión de sus muelles en las combinaciones de GEO (como la de la aislada). */
  terreno?: PresionTerreno;
  rigida?: boolean;
  /** Por tramo (desde 1): su largo, su ancho, sus vuelos y cómo se equilibra. */
  tramos?: { tramo: number; largo: number; B: number; vueloIzquierda: number; vueloDerecha: number; modo: ModoCorrida; contorno: [number, number][] }[];
  /** La zapata común a todo el muro: sus lados (según su primer tramo y a través), su vuelo, la menor luz libre entre muros y su contorno en planta. */
  comun?: { Lu: number; Ln: number; vuelo: number; luz: number; contorno: [number, number][] };
  tirante?: ComprobacionCorrida["tirante"];
  centradoras?: (Omit<CentradoraComprobada, "casos" | "descarga"> & { descargaMinima: number; descargaMaxima: number })[];
  /** Los pilares que arrancan en el muro: van en esta zapata. */
  pilares: string[];
  filas?: FilaResumenCorrida[];
  probados?: number;
}

export interface ComprobacionCorridas {
  corridas: CorridaComprobada[];
  resumen: { corridas: number; cumplen: number; noCumplen: number; sinZapata: number };
  /** Lo que las centradoras de las corridas descargan en cada pilar interior (para su zapata). */
  descargas: Map<string, { de: string; geo: Record<string, [number, number]>; elu: Record<string, [number, number]>; casos: Float64Array }[]>;
  /** Los pilares que arrancan en la base de un muro: no llevan zapata aislada. */
  pilaresEnMuros: Map<string, string>;
}

export interface OpcionesCorridas {
  /** EP4: los muros con encepado corrido: no llevan zapata (sus pilares siguen siendo suyos). */
  enEncepado?: readonly string[];
  /** Sólo los de estos muros. */
  ids?: readonly string[];
  proponer?: boolean;
  filas?: boolean;
  /** Al proponer: la que el proyecto ya da entera se comprueba y no se propone. */
  conservar?: boolean;
  /** El armado de los muros (`armado.muros`), para su arranque (MU-j). */
  armadoMuros?: Record<string, ArmadoMuro>;
  /** Lo que la zapata de un pilar interior tapa de una centradora desde su eje, m. */
  caraPilar?(pilar: string): number;
  /** JU5: con qué se comprueba la de cada muro pedido, con sus filas recién hechas (la justificación). */
  ver?: (muro: string, x: { zapata: CorridaCompleta; datos: DatosZapata; espesor: number; filas: readonly FilaCorrida[] }) => void;
}

export const AGOTAMIENTO = /:(presion|vuelco|vuelco-u|vuelco-n|deslizamiento|levantamiento|solido-presion|solido-vuelco|tirante-vuelo|flexion-vuelo|cortante-vuelo|interior-superior|interior-cortante|tirante-|flexion-|cortante-|traccion-superior|arranque-muro|hueco-|largo-|equilibrio)|^centradora-/;
const finito = (x: number) => (Number.isFinite(x) ? x : null);
const resumida = (f: FilaCorrida): FilaResumenCorrida => ({ id: f.id, descripcion: f.descripcion, articulo: f.articulo, aprovechamiento: finito(f.aprovechamiento), estado: f.estado, ...(f.comb ? { comb: f.comb } : {}), ...(f.valor ? { valor: f.valor } : {}), ...(f.limite ? { limite: f.limite } : {}), ...(f.informativa ? { informativa: true as const } : {}) });

/** El armado vertical del arranque de un muro, de su parrilla y de los refuerzos que cubren el punto. */
export function arranqueDeMuro(a: ArmadoMuro | undefined, datos: DatosArmado | undefined, fck: number, z: number): (s: number) => ArranqueMuro | null {
  return (s) => {
    if (!a?.vertical || !a.horizontal) return null;
    const rec = datos?.recubrimiento ?? DATOS_ARMADO.recubrimiento;
    const cara = (c: CaraMuro) => {
      let As = areaBarrasMuro(a.vertical[c]);
      for (const r of a.refuerzos ?? []) if (r.direccion === "vertical" && r.cara === c && cubre(r, s, z + 0.01)) As += areaBarrasMuro(r.barras);
      // MU3-a: la horizontal va por fuera
      return { As, c: rec + a.horizontal[c].diametro + a.vertical[c].diametro / 2 };
    };
    return { fck, fyk: datos?.fyk ?? DATOS_ARMADO.fyk, izquierda: cara("izquierda"), derecha: cara("derecha") };
  };
}

/** Los muros que llevan zapata corrida: los que tienen reacción en su base. */
export function murosConCorrida(q: Consultas): string[] {
  return q.objetosReaccion().filter((o) => o.tipo === "muro").map((o) => o.id);
}

/** ZT2: la centradora de una corrida que es una viga del modelo, entre la cara de la zapata del muro y la del pilar interior. */
function centradoraEnCalculo(q: Consultas, D: DemandasCorrida, pilar: string, cara: (tramo: number, lado: number) => number): { dem: DemandasVigaCimentacion; tramo: number; s: number } | { motivo: string } {
  const vm = cimentacionDe(q)?.centradoras.get(`${D.muro}/${pilar}`);
  const v = vm !== undefined ? q.fisico.vigas?.find((x) => x.id === vm) : undefined;
  if (!vm || !v) return { motivo: "le falta su sección (b, h) o la zapata aislada de su pilar no está en el modelo" };
  const [S, P] = [v.puntos[0]!, v.puntos[v.puntos.length - 1]!];
  const x = salidaCentradora({ puntos: ejeDe(D) }, [P[0], P[1]]);
  if (!x) return { motivo: "no cae frente a ningún tramo del muro" };
  const luz = Math.hypot(P[0] - S[0], P[1] - S[1]);
  const caraDe = cara(x.tramo, x.lado);
  // La viga va partida en la cara de la zapata interior (`modeloCalculo`): su último trozo es el de dentro
  const F = v.puntos[v.puntos.length - 2]!;
  const caraA = v.puntos.length > 2 ? Math.hypot(P[0] - F[0], P[1] - F[1]) : 0;
  const m = vigaDelModelo(q, vm, false, luz, caraDe, caraA);
  if ("motivo" in m) return m;
  const t = D.tramos[x.tramo]!;
  return {
    tramo: x.tramo,
    s: t.s0 + (S[0] - t.A[0]) * t.u[0] + (S[1] - t.A[1]) * t.u[1],
    dem: { id: `${D.muro} → ${pilar}`, de: D.muro, a: pilar, tipo: "centradora", luz, caraDe, caraA, conCp: D.cp.length > 0, axil: null, pendientes: [], ...m },
  };
}

/** Las zapatas corridas de los muros de un proyecto, comprobadas o propuestas, por pasos. */
export function* pasosCorridas(q: Consultas, corridas: Record<string, ZapataCorrida> | undefined, obra: ObraProyecto | undefined, op: OpcionesCorridas = {}): Generator<Paso, Respuesta<ComprobacionCorridas>> {
  const todos = murosConCorrida(q);
  const diagnosticos: Diagnostico[] = [];
  const valor: ComprobacionCorridas = { corridas: [], resumen: { corridas: 0, cumplen: 0, noCumplen: 0, sinZapata: 0 }, descargas: new Map(), pilaresEnMuros: new Map() };
  if (!todos.length) return { valido: true, valor, diagnosticos };
  const materiales = new Map(q.fisico.materiales.map((m) => [m.id, m]));
  const punto = (id: string): readonly [number, number] | undefined => {
    const p = q.fisico.pilares?.find((x) => x.id === id);
    if (!p) return undefined;
    const r = (p.base ?? "empotrado") !== "ninguno" ? q.reacciones(id) : null;
    return r?.valido ? [r.valor.punto[0], r.valor.punto[1]] : [p.x, p.y];
  };
  let porDefecto = 0;
  const flexibles: string[] = [];
  const lastre: string[] = [];
  const articulables: string[] = [];
  const comunes: string[] = [];
  // §15: las juntas entre los muros de una misma planta, y la zapata vigente de cada uno (la del proyecto
  // entera o, al proponer, la propuesta)
  const fisicos = new Map((q.fisico.muros ?? []).map((w) => [w.id, w]));
  const porPlanta = new Map<string, MuroEje[]>();
  for (const id of todos) {
    const w = fisicos.get(id);
    if (w) porPlanta.set(w.desde, [...(porPlanta.get(w.desde) ?? []), { id: w.id, puntos: w.puntos, espesor: w.espesor }]);
  }
  const contactos = [...porPlanta.values()].flatMap((ws) => contactosMuros(ws));
  const juntasDe = (muro: string) => contactos.filter((c) => (c.tipo === "otro" ? c.muros.includes(muro) : c.tipo === "esquina" ? c.a.muro === muro || c.b.muro === muro : c.pasa.muro === muro || c.llega.muro === muro));
  const otroDe = (c: ContactoMuros, muro: string) => (c.tipo === "otro" ? c.muros.find((x) => x !== muro)! : c.tipo === "esquina" ? (c.a.muro === muro ? c.b.muro : c.a.muro) : c.pasa.muro === muro ? c.llega.muro : c.pasa.muro);
  const vigentes = new Map<string, CorridaCompleta>();
  const enJunta = new Set(contactos.flatMap((c) => (c.tipo === "otro" ? c.muros : c.tipo === "esquina" ? [c.a.muro, c.b.muro] : [c.pasa.muro, c.llega.muro])));
  for (const id of todos) {
    if (!enJunta.has(id)) continue;
    const dr = demandasCorrida(q, id);
    const z = corridas?.[id];
    if (dr.valido && z && !z.comun && corridaCompleta(z, dr.valor.tramos.length)) vigentes.set(id, z);
  }
  const datosDe = (z: ZapataCorrida | undefined) => {
    const idMat = z?.material ?? obra?.materiales?.zapatas;
    const mat = idMat !== undefined ? materiales.get(idMat) : undefined;
    const hz = mat && mat.tipo === "hormigon" ? { fck: mat.fck, nombre: mat.id } : { fck: FCK_CORRIDA, nombre: `HA-${FCK_CORRIDA}` };
    return { hz, defecto: !(mat && mat.tipo === "hormigon"), d: datosZapata(hz.fck, obra?.armado, obra?.terreno, 0) };
  };
  /** Lo que un muro necesita de los que se juntan con él: la junta, y su zapata vigente con lo que da su muro. */
  const juntasEntorno = (muro: string, d: DatosZapata, sinArranque: EntornoCorrida): JuntaEntorno[] =>
    juntasDe(muro).flatMap((c): JuntaEntorno[] => {
      if (c.tipo === "otro") return [{ contacto: c, otro: null }];
      const id = otroDe(c, muro);
      const zo = vigentes.get(id);
      const dr = demandasCorrida(q, id);
      if (!zo || !dr.valido) return [];
      const Do = dr.valor;
      const { modos, cargas } = centradorasDeCorrida(Do, zo, sinArranque);
      return [{ contacto: c, otro: { D: Do, vuelos: Do.tramos.map((t) => { const v = vuelosDeTramo(zo, t.tramo); return [v.izquierda!, v.derecha!] as const; }), h: zo.h, tierras: tierrasCorrida(zo, d.tierras), modos, centradoras: cargas } }];
    });
  interface Estado {
    muro: string;
    pedido: boolean;
    D: DemandasCorrida;
    d: DatosZapata;
    E: EntornoCorrida;
    hormigon: string;
    previa: ZapataCorrida | undefined;
    completa: boolean;
    proponer: boolean;
    c: ComprobacionCorrida | null;
    zapata: ZapataCorrida | undefined;
    origen: CorridaComprobada["origen"];
    probados?: number;
    motivos: { motivo: string }[];
  }
  const estados: Estado[] = [];
  const proponerUno = (x: Estado) => {
    const { D, d, E, previa, completa, muro } = x;
    let p = proponerCorrida(D, previa, d, E);
    // Un muro que encierra un recinto (un núcleo) y que tira de su zapata en alguna ventana: sus
    // tramos trabajan juntos. Se propone también una zapata común a todo él, y se queda si tramo a
    // tramo no hay propuesta o si gasta menos hormigón
    const recinto = D.fabrica ? null : geometriaComun(D, 0);
    if (!previa?.comun && !previa?.lindero && !previa?.centradoras && !previa?.reparto && !previa?.tramos && !vuelosFijos(previa) && recinto && recinto.luz <= LUZ_COMUN_PROPUESTA && (!p.zapata || p.comprobacion?.filas.some((f) => /^T\d+:(levantamiento|solido-)/.test(f.id)))) {
      const pc = proponerComun(D, previa, d);
      const volumen = (z: ZapataCorrida) => {
        const g = z.comun ? geometriaComun(D, z.comun.vuelo ?? 0) : null;
        return g ? g.Lu * g.Ln * z.h! : D.tramos.reduce((a, t) => a + (D.espesor + vuelosDeTramo(z, t.tramo).izquierda! + vuelosDeTramo(z, t.tramo).derecha!) * t.largo * z.h!, 0);
      };
      if (pc.zapata && (!p.zapata || volumen(pc.zapata) < volumen(p.zapata))) {
        p = { ...pc, probados: p.probados + pc.probados };
        if (!comunes.includes(muro)) comunes.push(muro);
      } else p = { ...p, probados: p.probados + pc.probados };
    }
    x.probados = (x.probados ?? 0) + p.probados;
    x.c = p.comprobacion;
    x.motivos = [];
    if (p.zapata) [x.zapata, x.origen] = [p.zapata, "propuesto"];
    else [x.zapata, x.origen] = [previa, completa ? "proyecto" : "sin-zapata"];
    if (p.motivo) x.motivos.push({ motivo: p.zapata ? p.motivo : `sin propuesta: ${p.motivo}` });
    if (p.zapata && !p.zapata.comun) vigentes.set(muro, p.zapata as CorridaCompleta);
    else if (p.zapata?.comun) vigentes.delete(muro);
  };
  for (const muro of todos) {
    const pedido = !op.ids || op.ids.includes(muro);
    const previa = corridas?.[muro];
    // Los pilares que arrancan en él se saben siempre (no llevan aislada); lo demás, si se pide o si descarga en un pilar
    const pe = q.pilaresEnBaseMuro(muro);
    if (pe.valido) for (const x of pe.valor) valor.pilaresEnMuros.set(x.pilar, muro);
    if (op.enEncepado?.includes(muro) || (!pedido && !Object.keys(previa?.centradoras ?? {}).length)) continue;
    const dr = demandasCorrida(q, muro);
    if (!dr.valido) return dr;
    const D = dr.valor;
    for (const x of dr.diagnosticos) if (!diagnosticos.some((y) => y.codigo === x.codigo && y.mensaje === x.mensaje)) diagnosticos.push(x);
    const { hz, defecto, d } = datosDe(previa);
    if (pedido && defecto) porDefecto++;
    const fckMuro = D.material?.tipo === "hormigon" ? D.material.fck : FCK_CORRIDA;
    const arranque = arranqueDeMuro(op.armadoMuros?.[muro], obra?.armado, fckMuro, D.z);
    const sinJuntas: EntornoCorrida = { punto, arranque: (_t, s) => arranque(s), ...(op.caraPilar ? { caraPilar: op.caraPilar } : {}), ...(D.enCalculo ? { centradoraModelo: (pilar, cara) => centradoraEnCalculo(q, D, pilar, cara) } : {}), ...(obra?.armado ? { datosArmado: obra.armado } : {}) };
    const E: EntornoCorrida = { ...sinJuntas, juntas: juntasEntorno(muro, d, sinJuntas) };
    const completa = corridaCompleta(previa, D.tramos.length);
    const proponer = !!op.proponer && pedido && !(op.conservar && completa);
    const x: Estado = { muro, pedido, D, d, E, hormigon: hz.nombre, previa, completa, proponer, c: null, zapata: previa, origen: "proyecto", motivos: [] };
    if (proponer) proponerUno(x);
    else if (!completa) {
      if (pedido) {
        x.origen = "sin-zapata";
        estados.push(x);
        yield { fase: "comprobación", hecho: estados.length, total: todos.length, pieza: muro };
      }
      continue;
    } else x.c = comprobarCorrida(D, previa as CorridaCompleta, d, E);
    estados.push(x);
    yield { fase: proponer ? "propuesta de la tabla" : "comprobación", hecho: estados.length, total: todos.length, pieza: muro };
  }
  // §15: al proponer, un muro que se junta con otro se propuso con lo que había entonces del otro. Se
  // vuelve a proponer con la zapata propuesta de los demás mientras alguna de sus juntas no cumpla, y al
  // final se comprueba con lo que queda
  const conJuntas = estados.filter((x) => x.origen !== "sin-zapata" && juntasDe(x.muro).length);
  const juntaFalla = (x: Estado) => !x.c || x.c.juntas.some((j) => j.estado === "fail") || juntasDe(x.muro).some((c) => c.tipo !== "otro" && vigentes.has(otroDe(c, x.muro)) && !x.c!.juntas.some((j) => j.otro === otroDe(c, x.muro)));
  for (let ronda = 0; ronda < 3 && op.proponer; ronda++) {
    let cambia = false;
    for (const x of conJuntas) {
      if (!x.proponer) continue;
      x.E = { ...x.E, juntas: juntasEntorno(x.muro, x.d, x.E) };
      if (x.zapata && !x.zapata.comun && x.origen !== "sin-zapata") x.c = comprobarCorrida(x.D, x.zapata as CorridaCompleta, x.d, x.E);
      if (!juntaFalla(x)) continue;
      const antes = JSON.stringify(x.zapata);
      proponerUno(x);
      if (JSON.stringify(x.zapata) !== antes) cambia = true;
      yield { fase: "juntas entre muros", hecho: ronda + 1, total: 3, pieza: x.muro };
    }
    if (!cambia) break;
  }
  // Lo que queda, con las zapatas de los demás como quedan (sin proponer, ya eran las del proyecto)
  if (op.proponer)
    for (const x of conJuntas) {
      x.E = { ...x.E, juntas: juntasEntorno(x.muro, x.d, x.E) };
      if (x.zapata && !x.zapata.comun && x.origen !== "sin-zapata" && corridaCompleta(x.zapata, x.D.tramos.length)) x.c = comprobarCorrida(x.D, x.zapata as CorridaCompleta, x.d, x.E);
    }
  for (const x of estados) {
    const { muro, pedido, D, c, zapata, origen, probados, motivos } = x;
    const base = { muro, planta: D.planta, hormigon: x.hormigon, pilares: D.pilares };
    if (origen === "sin-zapata" && !c) {
      valor.corridas.push({ ...base, origen: "sin-zapata", ...(x.previa ? { zapata: x.previa } : {}), cumple: false, aprovechamiento: null, fallan: 0, pendientes: x.motivos.length ? x.motivos : [{ motivo: x.previa ? "la zapata corrida del proyecto no tiene sus vuelos, su canto o su parrilla" : "el muro no tiene zapata corrida en el proyecto (armado.zapatasCorridas)" }] });
      continue;
    }
    if (origen === "propuesto" && zapata && c && !c.rigida) flexibles.push(muro);
    // Lo que sus centradoras descargan en los pilares interiores
    if (!D.enCalculo) for (const y of c?.centradoras ?? []) valor.descargas.set(y.pilar, [...(valor.descargas.get(y.pilar) ?? []), { de: muro, geo: y.descarga.geo, elu: y.descarga.elu, casos: y.casos }]);
    if (!pedido) continue;
    const filas = c?.filas ?? [];
    if (c && zapata) op.ver?.(muro, { zapata: zapata as CorridaCompleta, datos: x.d, espesor: D.espesor, filas });
    if (zapata && filas.some((f) => f.id.endsWith(":levantamiento"))) lastre.push(muro);
    // MU4-i: un muro con la base empotrada y sujeto por un forjado, cuya zapata pierde la mitad de
    // su ancho o más (e ≥ B/4) por el momento de su base, que es de compatibilidad (la fila del vuelco
    // de un tramo es informativa sólo si un forjado lo sujeta)
    if (zapata && !D.enCalculo && !zapata.comun && !zapata.lindero && !zapata.centradoras && (q.fisico.muros?.find((y) => y.id === muro)?.base ?? "empotrado") === "empotrado" && filas.some((f) => /^T\d+:vuelco$/.test(f.id) && f.informativa && f.aprovechamiento >= 1))
      articulables.push(muro);
    const peso = (f: FilaCorrida) => (f.estado === "fail" ? 2 : !f.informativa && AGOTAMIENTO.test(f.id) ? 1 : 0);
    const m = filas.reduce<FilaCorrida | undefined>((y, f) => (!y || peso(f) > peso(y) || (peso(f) === peso(y) && f.aprovechamiento > y.aprovechamiento) ? f : y), undefined);
    const fin = c && zapata && origen !== "sin-zapata" ? c : null;
    const suelo = tierrasCorrida(zapata ?? {}, x.d.tierras);
    const terreno =
      D.enCalculo && corridaCompleta(zapata, D.tramos.length)
        ? presionCorridaModelo(q, muro, (i) => {
            if (zapata.comun) return PESO_HORMIGON_CORRIDA * zapata.h + x.d.pesoEspecifico * Math.max(suelo.izquierda, suelo.derecha);
            const v = vuelosDeTramo(zapata, i);
            return PESO_HORMIGON_CORRIDA * zapata.h + (x.d.pesoEspecifico * (suelo.izquierda * v.izquierda! + suelo.derecha * v.derecha!)) / (D.espesor + v.izquierda! + v.derecha!);
          })
        : undefined;
    valor.corridas.push({
      ...base,
      origen,
      ...(zapata ? { zapata, texto: textoZapataCorrida(zapata) } : {}),
      cumple: !!c?.cumple && !motivos.length && origen !== "sin-zapata",
      aprovechamiento: m ? finito(m.aprovechamiento) : null,
      ...(m ? { manda: resumida(m) } : {}),
      fallan: filas.filter((f) => f.estado === "fail").length,
      pendientes: [...(c?.pendientes ?? []), ...motivos.filter((y) => !(c?.pendientes ?? []).some((z) => y.motivo.includes(z.motivo)))],
      ...(c?.presion ? { presion: c.presion } : {}),
      ...(terreno ? { terreno } : {}),
      ...(c ? { rigida: c.rigida } : {}),
      ...(fin && zapata?.comun
        ? (() => {
            const g = geometriaComun(D, zapata.comun!.vuelo ?? 0);
            return g ? { comun: { Lu: g.Lu, Ln: g.Ln, vuelo: g.vuelo, luz: g.luz, contorno: g.contorno } } : {};
          })()
        : fin
        ? {
            tramos: D.tramos.map((t) => {
              const s = fin.secciones[t.tramo]!;
              const n: [number, number] = [t.u[1], -t.u[0]];
              const P = (a: number, y: number): [number, number] => [t.A[0] + a * t.u[0] + y * n[0], t.A[1] + a * t.u[1] + y * n[1]];
              return { tramo: t.tramo + 1, largo: t.largo, B: s.B, vueloIzquierda: s.vi, vueloDerecha: s.vd, modo: fin.modos[t.tramo]!, contorno: [P(0, s.y0), P(t.largo, s.y0), P(t.largo, s.y1), P(0, s.y1)] };
            }),
          }
        : {}),
      ...(c?.tirante ? { tirante: c.tirante } : {}),
      ...(c?.centradoras.length ? { centradoras: c.centradoras.map(({ casos: _c, descarga, ...y }) => ({ ...y, descargaMinima: Math.min(0, ...Object.values(descarga.geo).map((v) => v[0])), descargaMaxima: Math.max(0, ...Object.values(descarga.geo).map((v) => v[1])) })) } : {}),
      ...(op.filas ? { filas: filas.map(resumida) } : {}),
      ...(probados !== undefined ? { probados } : {}),
    });
  }
  for (const z of valor.corridas) {
    valor.resumen.corridas++;
    if (z.origen === "sin-zapata") valor.resumen.sinZapata++;
    if (z.cumple) valor.resumen.cumplen++;
    else valor.resumen.noCumplen++;
  }
  if (!op.proponer && valor.resumen.sinZapata)
    diagnosticos.push({ codigo: "comprobacion/sin-zapata-corrida", severidad: "aviso", mensaje: `${valor.resumen.sinZapata} de los ${valor.resumen.corridas} muros con base no tienen zapata corrida en el proyecto, o le faltan sus vuelos, su canto o su parrilla (armado.zapatasCorridas): no se comprueban. «fem armar» las propone.`, ids: valor.corridas.filter((z) => z.origen === "sin-zapata").map((z) => z.muro) });
  if (porDefecto) diagnosticos.push({ codigo: "comprobacion/zapatas-hormigon-por-defecto", severidad: "aviso", mensaje: `${porDefecto} zapata${porDefecto > 1 ? "s corridas van" : " corrida va"} con HA-${FCK_CORRIDA}: no tienen hormigón propio ni de la obra (obra.materiales.zapatas).` });
  if (lastre.length) diagnosticos.push({ codigo: "comprobacion/zapata-corrida-lastre", severidad: "aviso", mensaje: `Algún tramo entero de ${lastre.join(", ")} tira de su zapata (con viento o sismo): lo que cumple es el peso de la zapata haciendo de lastre, no una zapata corrida razonable. Hace falta una cimentación común con los otros tramos o muros (una losa o un encepado).`, ids: lastre });
  if (articulables.length)
    diagnosticos.push({
      codigo: "comprobacion/zapata-corrida-base-empotrada",
      severidad: "aviso",
      mensaje: `La zapata corrida de ${articulables.join(", ")} pierde la mitad de su ancho o más por el momento de la base del muro (la resultante, a más de B/4 del centro). Ese momento sale de suponer la base empotrada; un forjado sujeta el muro arriba, así que puede darse la base articulada en el modelo (la base del muro, «articulado»): el muro se calcula y se arma entonces con su vano entre la zapata y el forjado, y la zapata sale más estrecha. La decisión es del ingeniero: aquí no se cambia nada.`,
      ids: articulables,
    });
  if (comunes.length) diagnosticos.push({ codigo: "comprobacion/zapata-comun-propuesta", severidad: "aviso", mensaje: `Tramo a tramo, ${comunes.join(", ")} no tiene zapata corrida o gasta más hormigón (el muro tira de ella en alguna ventana, con viento o sismo): se propone una zapata común a todo el muro, una losa bajo el recinto que encierra. Es un predimensionado como sólido rígido: la losa se calcula como losa de cimentación en el modelo.`, ids: comunes });
  if (flexibles.length) diagnosticos.push({ codigo: "comprobacion/zapata-flexible", severidad: "aviso", mensaje: `La zapata corrida de ${flexibles.join(", ")} se propone flexible (algún vuelo pasa de 2h).`, ids: flexibles });
  const conPilares = valor.corridas.filter((z) => z.pilares.length);
  if (conPilares.length) diagnosticos.push({ codigo: "comprobacion/pilares-en-muro", severidad: "info", mensaje: `Los pilares que arrancan en la base de un muro (${conPilares.map((z) => `${z.pilares.join(", ")} en ${z.muro}`).join("; ")}) no llevan zapata aislada: su carga va a la zapata corrida del muro, en la ventana en la que caen.`, ids: conPilares.flatMap((z) => z.pilares) });
  const enCalculo = cimentacionDe(q)?.muros;
  const suyas = valor.corridas.filter((z) => z.origen !== "sin-zapata" && enCalculo?.has(z.muro)).map((z) => z.muro);
  if (suyas.length)
    diagnosticos.push({
      codigo: "comprobacion/corridas-calculo",
      severidad: "info",
      mensaje: `${suyas.length > 1 ? "Las zapatas corridas" : "La zapata corrida"} de ${suyas.join(", ")} ${suyas.length > 1 ? "van" : "va"} en el cálculo (sobre el terreno): ${suyas.length > 1 ? "se comprueban" : "se comprueba"} por metro con lo que el terreno le devuelve, con reparto lineal (el par de una excéntrica se lo han repartido ya el muro, los forjados y las centradoras del modelo: el reparto escrito no actúa), y su hormigón, también con el axil entero del muro (con lo que se llevan las centradoras). A lo largo del muro, con los esfuerzos que la zapata lleva en el cálculo y el tirante de la base, sin cercos.`,
      ids: suyas,
    });
  const traccionan = valor.corridas.filter((z) => z.terreno && z.terreno.minima < -0.01);
  if (traccionan.length)
    diagnosticos.push({
      codigo: "comprobacion/terreno-tracciona",
      severidad: "aviso",
      mensaje: `En el cálculo, con el peso de la zapata, el terreno tira de ${traccionan.map((z) => `la corrida de ${z.muro} (hasta ${f1(-z.terreno!.minima)} kPa)`).join(" y ")}: el modelo es lineal y no lo quita. Su comprobación sí cuenta con que despega; pero si es en mucha superficie, el reparto entre zapatas del modelo deja de valer.`,
      ids: traccionan.map((z) => z.muro),
    });
  if (valor.corridas.some((z) => z.origen !== "sin-zapata" && !enCalculo?.has(z.muro)))
    diagnosticos.push({ codigo: "comprobacion/corridas-hipotesis", severidad: "info", mensaje: `${suyas.length ? "Las demás zapatas corridas" : "Las zapatas corridas"} no están en el modelo de cálculo (la base del muro sigue empotrada): se comprueban por metro con lo que el muro da en su base, en ventanas de 1 m; en cada quiebro del muro, la esquina de una pieza (la zapata de verdad, unida a inglete, con lo que dan los dos tramos). Con la resultante fuera de su centro: reparto lineal del terreno; o uniforme, con el par al muro (su arranque se comprueba con él) y a un tirante en el forjado que lo sujeta, que no se comprueba; o con vigas centradoras, cada una con el trozo de muro que le toca (el par llega a la viga a lo largo del muro y de la zapata, sin comprobar su torsión).` });
  return { valido: true, valor, diagnosticos };
}

/** El bloque `armado.zapatasCorridas` con lo propuesto. */
export function armadoPropuestoCorridas(c: ComprobacionCorridas, previo: Record<string, ZapataCorrida> | undefined): Record<string, ZapataCorrida> {
  const r: Record<string, ZapataCorrida> = { ...(previo ?? {}) };
  for (const z of c.corridas) if (z.origen === "propuesto" && z.zapata) r[z.muro] = z.zapata;
  return r;
}

