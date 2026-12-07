/**
 * Fase MU3 (`docs/fem3d/muros.md` §4.3 y §10): las demandas de un muro de hormigón.
 *
 * **Las franjas** (MU2, `compilador/franjasMuros.ts`): en cada estación de cada franja, para la
 * armadura de la dirección de la franja,
 *  - en ELU, combinación a combinación (`Consultas.demandasFranjaMuro`), el momento de dimensionado de
 *    cada cara (Wood–Armer) y la fuerza de membrana n de la franja (> 0 tracción). La flexocompresión
 *    necesita los pares (M, N), no la envolvente: de cada cara se guarda su **frontera** (abajo);
 *  - en ELU, el mayor |v| (el cortante fuera del plano) con su combinación, y el n de más tracción
 *    (para σcp del cortante, MU3-d);
 *  - en la ELS cuasipermanente, el momento de cada cara y el n de más tracción (fisuración).
 * Con el sismo del programa (VS-o), cada combinación da su Wood–Armer pésimo con los dos signos de n.
 *
 * **La frontera de una cara:** el momento resistente MRd(N) de una sección crece con la compresión
 * hasta el punto de equilibrio y luego baja. Así, un par (M, N) no puede mandar si otro tiene un M
 * mayor o igual y un N más lejos del equilibrio por el mismo lado. Se guardan los pares que no tiene
 * nadie así por los dos lados: los de más M y menos compresión (o más tracción) y los de más M y más
 * compresión. Comprobar sólo ésos da el mismo aprovechamiento que comprobarlos todos, sin saber dónde
 * está el equilibrio.
 *
 * **Los machones** (C5, `Consultas.machones`): en su base y en su cabeza, por combinación, el cortante
 * en el plano Vy con el N de la misma combinación (con el sismo, |Vy| pésimo y el N con menos
 * compresión), para el cortante en el plano (MU3-g).
 *
 * El contrato, como en las demás piezas: sólo se lee por `Consultas`, sin vectores por caso ni
 * factores escritos a mano.
 */
import { conjuntoCombinaciones } from "../../agente/combinaciones.ts";
import { cotasPlantas } from "../../compilador/cotas.ts";
import type { Consultas, Respuesta } from "../../compilador/consultas.ts";
import type { Material } from "../../compilador/fisico.ts";
import type { FranjaMuro, TipoEstacionMuro } from "../../compilador/franjasMuros.ts";
import type { Diagnostico } from "../../motor/diagnosticos.ts";
import type { CaraMuro } from "../armadoMuros.ts";
import { SITUACIONES_ELU } from "./pilares.ts";

/** Un par de la flexocompresión: el momento de una cara (≥ 0, kN·m/m) con su n (> 0 tracción, kN/m) y la combinación. */
export interface PuntoMN {
  m: number;
  n: number;
  comb: string;
}

export interface EstacionMuro {
  franja: string;
  /** Su índice entre las estaciones de la franja. */
  indice: number;
  /** A lo largo de la franja (la cota en una vertical, la estación a lo largo del muro en una horizontal), m. */
  l: number;
  tipo: TipoEstacionMuro;
  lado: -1 | 0 | 1;
  /** El punto del muro desarrollado del centro de la franja en la estación: s a lo largo del eje desde su primer punto, z la cota, m. */
  s: number;
  z: number;
  /** Las franjas verticales: la planta de la cabeza del tramo de muro entre forjados en el que está (el del pandeo). */
  planta?: string;
  /** ELU: la frontera de pares (M de la cara, n) de cada cara (los que pueden mandar en la flexocompresión). */
  izquierda: PuntoMN[];
  derecha: PuntoMN[];
  /** ELU: el mayor momento de cada cara con su combinación (0 y "" si no tracciona nunca). */
  mIzquierda: number;
  mDerecha: number;
  combIzquierda: string;
  combDerecha: string;
  /** ELU: el mayor |v|, kN/m, con su combinación; y el n de más tracción de todas (kN/m, > 0 tracción). */
  v: number;
  combV: string;
  nTraccion: number;
  /** ELS cuasipermanente: el momento de cada cara (kN·m/m) y el n de más tracción (0 sin combinaciones de ELS). */
  cpIzquierda: number;
  cpDerecha: number;
  nCp: number;
}

export interface FranjaDemandasMuro {
  franja: FranjaMuro;
  estaciones: EstacionMuro[];
  /** Estaciones sin valor (un corte que no vale): no se comprueban. */
  sinValor: number;
  /**
   * A3-3, las verticales: sus tramos de pandeo, entre las cotas en las que un forjado o un diafragma
   * sujeta al muro en el ancho de la franja (una planta sin forjado no parte el tramo: una doble altura).
   */
  pandeo?: PlantaMuro[];
}

export interface DemandaMachon {
  comb: string;
  /** |Vy| en el plano, kN, y el N de la misma combinación (> 0 tracción), kN. */
  v: number;
  n: number;
}

export interface MachonDemandas {
  id: string;
  /** El tramo, desde 1. */
  tramo: number;
  planta: string;
  /** Largo del machón a lo largo del muro, m. */
  largo: number;
  /** En la base y en la cabeza, una demanda por combinación (o por signo pésimo con el sismo). */
  demandas: DemandaMachon[];
  /** Cortes (la base o la cabeza) que no valen: sus esfuerzos no son números (A2-60). */
  sinValor: number;
}

/** Un tramo de muro entre dos forjados, el del pandeo de las franjas verticales: su planta de cabeza y sus cotas. */
export interface PlantaMuro {
  planta: string;
  z0: number;
  z1: number;
  /** A3-3: la cabeza del tramo no tiene forjado ni diafragma que la sujete: pandea como un voladizo (β = 2). */
  libre?: boolean;
}

export interface DemandasMuro {
  muro: string;
  /** Espesor, m. */
  espesor: number;
  material: Material;
  /** Los tramos de muro entre forjados, de abajo arriba. */
  plantas: PlantaMuro[];
  franjas: FranjaDemandasMuro[];
  machones: MachonDemandas[];
  combinaciones: number;
  sinELS: boolean;
  /** Como en los pilares: el pandeo va con β = 1 sobre los esfuerzos amplificados por el segundo orden global. */
  betaUno: boolean;
}

const EPS = 1e-6;

/**
 * La frontera de una cara: los pares que no tienen otro con M ≥ y N más lejos del equilibrio por el
 * mismo lado. Por los dos lados: menos compresión (n mayor) y más compresión (n menor). Ordenados por M
 * descendente; sin duplicados.
 */
export function frontera(puntos: readonly PuntoMN[]): PuntoMN[] {
  const orden = [...puntos].sort((a, b) => b.m - a.m || a.n - b.n);
  const r = new Set<PuntoMN>();
  // Al bajar M, sólo cuenta un n mayor (o menor) que todos los de M mayor o igual: de cada grupo de M
  // igual, el de n mayor y el de n menor (con M = 0 en muchas combinaciones, si no, entraban casi todos)
  let nMax = -Infinity;
  let nMin = Infinity;
  for (let i = 0; i < orden.length; ) {
    let j = i;
    while (j + 1 < orden.length && orden[j + 1]!.m === orden[i]!.m) j++;
    const [bajo, alto] = [orden[i]!, orden[j]!];
    if (alto.n > nMax) r.add(alto);
    if (bajo.n < nMin) r.add(bajo);
    nMax = Math.max(nMax, alto.n);
    nMin = Math.min(nMin, bajo.n);
    i = j + 1;
  }
  return orden.filter((p) => r.has(p));
}

/** Las demandas de ELU ya hechas, por consultas y muro: no dependen del armado (comprobar y proponer las piden varias veces). */
const GUARDADAS = new WeakMap<Consultas, Map<string, Respuesta<DemandasMuro>>>();

export function demandasMuro(q: Consultas, id: string): Respuesta<DemandasMuro> {
  let m = GUARDADAS.get(q);
  if (!m) GUARDADAS.set(q, (m = new Map()));
  let r = m.get(id);
  if (!r) m.set(id, (r = calcular(q, id)));
  return r;
}

function calcular(q: Consultas, id: string): Respuesta<DemandasMuro> {
  const muro = (q.fisico.muros ?? []).find((w) => w.id === id);
  if (!muro) return { valido: false, diagnosticos: [{ codigo: "comprobacion/sin-muro", severidad: "error", mensaje: `El muro ${id} no existe.`, ids: [id] }] };
  const material = q.fisico.materiales.find((x) => x.id === muro.material);
  if (!material) return { valido: false, diagnosticos: [{ codigo: "comprobacion/sin-material", severidad: "error", mensaje: `El muro ${id} no tiene su material ${muro.material}.`, ids: [id] }] };
  const elu = conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: [...SITUACIONES_ELU] });
  if (!elu.valido) return elu;
  const cpR = conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: ["ELS-CP"] });
  const cp = cpR.valido && cpR.valor.factores.length ? cpR.valor : null;
  const diagnosticos: Diagnostico[] = [...elu.diagnosticos];
  const so = q.segundoOrden({ situaciones: [...SITUACIONES_ELU] });
  if (!so.valido) return so;
  const betaUno = !so.diagnosticos.some((d) => d.codigo === "segundo-orden/sin-amplificar");
  if (!betaUno)
    diagnosticos.push({ codigo: "comprobacion/beta-no-vale", severidad: "aviso", mensaje: `El pandeo de los muros va con β = 1 sobre los esfuerzos amplificados por el segundo orden global, y está desactivado con la estructura traslacional: ${id} no se da por comprobado.`, ids: [id] });

  // Los tramos de muro entre forjados, de abajo arriba
  const cotas = cotasPlantas(q.fisico.plantas);
  const ids = q.fisico.plantas.map((p) => p.id);
  const [kh, kb] = [ids.indexOf(muro.hasta), ids.indexOf(muro.desde)];
  const plantas: PlantaMuro[] = [];
  for (let k = kb - 1; k >= kh; k--) plantas.push({ planta: ids[k]!, z0: cotas[k + 1] ?? NaN, z1: cotas[k] ?? NaN });

  const fr = q.franjasMuro(id);
  if (!fr.valido) return fr;
  // A3-3: los tramos de pandeo de cada franja vertical, entre las cotas en las que algo la sujeta
  const sujetos = q.nudosSujetosMuro(id);
  if (!sujetos.valido) return sujetos;
  const HOLGURA = 0.05;
  const pandeoDe = (f: FranjaMuro): PlantaMuro[] => {
    const sujeta = (z: number) => sujetos.valor.some((n) => n.tramo === f.tramo && Math.abs(n.z - z) <= HOLGURA && n.s >= f.t0 - HOLGURA && n.s <= f.t1 + HOLGURA);
    const r: PlantaMuro[] = [];
    let z0 = plantas[0]?.z0 ?? NaN;
    plantas.forEach((p, i) => {
      const ultima = i === plantas.length - 1;
      const s = sujeta(p.z1);
      if (!s && !ultima) return;
      r.push({ planta: p.planta, z0, z1: p.z1, ...(s ? {} : { libre: true }) });
      z0 = p.z1;
    });
    return r;
  };
  const enPandeo = (ps: PlantaMuro[], l: number, lado: -1 | 0 | 1): string | undefined => {
    for (const p of ps) if (lado > 0 ? l >= p.z0 - EPS && l < p.z1 - EPS : l > p.z0 + EPS && l <= p.z1 + EPS) return p.planta;
    return ps.find((p) => l >= p.z0 - EPS && l <= p.z1 + EPS)?.planta;
  };
  const nombres = elu.valor.nombres;
  const franjas: FranjaDemandasMuro[] = [];
  for (const f of fr.valor) {
    const est = q.franjaMuro(f.id);
    if (!est.valido) return est;
    const de = q.demandasFranjaMuro(f.id, elu.valor.factores);
    if (!de.valido) return de;
    const dcp = cp ? q.demandasFranjaMuro(f.id, cp.factores) : null;
    if (dcp && !dcp.valido) return dcp;
    const estaciones: EstacionMuro[] = [];
    const pandeo = f.direccion === "vertical" ? pandeoDe(f) : undefined;
    let sinValor = 0;
    est.valor.estaciones.forEach((e, i) => {
      const d = de.valor[i]!;
      const c = dcp?.valor[i];
      if (!d.valido || (c && !c.valido)) {
        sinValor++;
        return;
      }
      const puntos: Record<CaraMuro, PuntoMN[]> = { izquierda: [], derecha: [] };
      const mayor: Record<CaraMuro, [number, string]> = { izquierda: [0, ""], derecha: [0, ""] };
      let [v, combV, nTraccion] = [0, "", -Infinity];
      for (let k = 0; k < nombres.length; k++) {
        for (const cara of ["izquierda", "derecha"] as const) {
          const m = d[cara][k]!;
          puntos[cara].push({ m, n: d.nMenos[k]!, comb: nombres[k]! });
          if (d.nMas[k] !== d.nMenos[k]) puntos[cara].push({ m, n: d.nMas[k]!, comb: nombres[k]! });
          if (m > mayor[cara][0]) mayor[cara] = [m, nombres[k]!];
        }
        if (d.v[k]! > v) [v, combV] = [d.v[k]!, nombres[k]!];
        nTraccion = Math.max(nTraccion, d.nMas[k]!);
      }
      let [cpI, cpD, nCp] = [0, 0, 0];
      if (c) for (let k = 0; k < c.izquierda.length; k++) [cpI, cpD, nCp] = [Math.max(cpI, c.izquierda[k]!), Math.max(cpD, c.derecha[k]!), Math.max(nCp, c.nMas[k]!)];
      const centro = (f.t0 + f.t1) / 2;
      const [s, z] = f.direccion === "vertical" ? [centro, e.l] : [e.l, centro];
      estaciones.push({
        franja: f.id,
        indice: i,
        l: e.l,
        tipo: e.tipo,
        lado: e.lado,
        s,
        z,
        ...(pandeo ? { planta: enPandeo(pandeo, e.l, e.lado) } : {}),
        izquierda: frontera(puntos.izquierda),
        derecha: frontera(puntos.derecha),
        mIzquierda: mayor.izquierda[0],
        mDerecha: mayor.derecha[0],
        combIzquierda: mayor.izquierda[1],
        combDerecha: mayor.derecha[1],
        v,
        combV,
        nTraccion,
        cpIzquierda: cpI,
        cpDerecha: cpD,
        nCp,
      });
    });
    if (sinValor) diagnosticos.push({ codigo: "comprobacion/estacion-sin-valor", severidad: "aviso", mensaje: `${sinValor} estación${sinValor > 1 ? "es" : ""} de la franja ${f.id} no tiene${sinValor > 1 ? "n" : ""} valor (un corte que no vale): no se comprueba${sinValor > 1 ? "n" : ""}.`, ids: [id] });
    franjas.push({ franja: f, estaciones, sinValor, ...(pandeo ? { pandeo } : {}) });
  }

  // Los machones: el cortante en el plano con su N
  const machones: MachonDemandas[] = [];
  const mr = q.machones(id);
  if (mr.valido) {
    for (const m of mr.valor) {
      const demandas: DemandaMachon[] = [];
      let sinValor = 0;
      for (const corte of [m.base, m.cabeza]) {
        if (!corte.valido || !corte.esfuerzos.every(Number.isFinite)) {
          sinValor++;
          continue;
        }
        elu.valor.factores.forEach((f, k) => {
          if (q.sup.esLineal(f)) {
            const e = q.combinar(corte.esfuerzos, 6, f);
            demandas.push({ comb: nombres[k]!, v: Math.abs(e[1]!), n: e[0]! });
          } else {
            const p = q.sup.partir(corte.esfuerzos, 6, f);
            demandas.push({ comb: nombres[k]!, v: Math.abs(p.estatica[1]!) + Math.abs(p.sismo[1]!), n: p.estatica[0]! + Math.abs(p.sismo[0]!) });
          }
        });
      }
      machones.push({ id: m.id, tramo: m.tramo + 1, planta: m.planta, largo: m.hasta - m.desde, demandas, sinValor });
    }
    // MU3-1: la cabeza de un machón en la cota de un forjado con diafragma rígido no tiene valor (el
    // diafragma parte el corte: `corte/restriccion-partida`); se comprueba con su base
    const sinCabeza = machones.filter((x) => x.sinValor && x.demandas.length).map((x) => x.id);
    if (sinCabeza.length) diagnosticos.push({ codigo: "comprobacion/machon-sin-cabeza", severidad: "info", mensaje: `${sinCabeza.length === 1 ? "El machón" : "Los machones"} ${sinCabeza.join(", ")} de ${id} no ${sinCabeza.length === 1 ? "tiene" : "tienen"} valor en la cabeza (la corta el diafragma del forjado): su cortante en el plano va con la base.`, ids: [id] });
  }
  return { valido: true, valor: { muro: id, espesor: muro.espesor, material, plantas, franjas, machones, combinaciones: nombres.length, sinELS: cp === null, betaUno }, diagnosticos };
}
