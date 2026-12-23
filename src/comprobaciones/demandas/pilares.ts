/**
 * Fase CO1 (`docs/fem3d/comprobaciones.md` §4.2): las demandas de los pilares.
 *
 * Una **demanda** es una sección de una pieza en una combinación, con sus seis esfuerzos
 * [N, Vy, Vz, T, My, Mz] (kN, kN·m; N > 0 tracciona; ejes locales del pilar: z según el canto h).
 * Con el sismo del programa, una combinación da las ternas de sus signos pésimos (VS-o,
 * `ternasPesimas`): una o dos demandas, ninguna simultánea.
 *
 * El contrato:
 *  - sólo se lee por `Consultas` (los tramos, `combinar` y `sup.partir`); aquí no se ve nunca un
 *    vector por caso multiplicado por un factor (`src/pruebas/factores.test.ts`);
 *  - todas las combinaciones de las situaciones de ELU (H31; con el sismo, las ternas de los
 *    cuatro extremos no bastan: `validacion/co/out_medir.txt`);
 *  - las combinaciones del generador, ya amplificadas por γz (SO): la comprobación va con β = 1.
 *    Con el segundo orden desactivado y la estructura traslacional, β = 1 no vale (`betaUno`);
 *  - los dos extremos del tramo flexible, en las caras (LV-d, RV-b), y su longitud libre entre ellas
 *    (CO-g); y su sección central, a media altura (CO1-f: la de los cercos del centro del tramo);
 *  - si el tramo lleva cargas a lo largo (o un nudo en medio), también sus estaciones interiores: el
 *    mayor axil o momento puede estar entre esas tres secciones (auditoría 5, F22).
 */
import { origenSeccion } from "../otraSeccion.ts";
import { conjuntoCombinaciones } from "../../agente/combinaciones.ts";
import { ternasPesimas } from "../../agente/consultas.ts";
import type { Consultas, Respuesta } from "../../compilador/consultas.ts";
import { betaUnoNoVale, motivoBeta } from "../../compilador/segundoOrden.ts";
import type { Material, Seccion } from "../../compilador/fisico.ts";
import type { Situacion } from "../../combinaciones/generador.ts";
import type { Diagnostico } from "../../motor/diagnosticos.ts";
import { enPilares, reglasSismo, type ReglasSismo } from "../sismoArmado.ts";

/** Las situaciones de las comprobaciones resistentes (las que no hay, sin combinaciones). */
export const SITUACIONES_ELU: readonly Situacion[] = ["ELU-PT", "ELU-ACC", "ELU-SIS"];

export interface Demanda {
  /** Id de la combinación del generador. */
  comb: string;
  /** [N, Vy, Vz, T, My, Mz], kN y kN·m, en ejes locales; N > 0 tracciona. */
  esfuerzos: number[];
  /** Con el sismo del programa: los signos pésimos de la combinación, no un estado simultáneo (VS-o). */
  pesimos?: true;
  /** De la situación sísmica (ELU-SIS): los γ de los materiales son otros (`comprobar/gammas.ts`). */
  sismica?: true;
  /** En una estación interior: dónde, m desde la cara de abajo del tramo flexible. */
  s?: number;
}

export interface ExtremoDemandas {
  /** Coordenada del extremo del tramo flexible a lo largo del pilar, m. */
  s: number;
  demandas: Demanda[];
}

export interface DemandasTramo {
  planta: string;
  plantaBase: string;
  seccion: Seccion;
  material: Material;
  /** Giro del canto h en planta, grados desde +X. */
  giro: number;
  /** De cota a cota, m. */
  longitud: number;
  /** Del tramo flexible, entre las caras (la de la comprobación con β = 1, CO-g), m. */
  longitudLibre: number;
  base: ExtremoDemandas;
  cabeza: ExtremoDemandas;
  /** A media altura del tramo flexible (CO1-f). Sin ella, el tramo se comprueba sólo en sus extremos. */
  centro?: ExtremoDemandas;
  /** F22: en un tramo con cargas a lo largo, las de sus estaciones interiores, cada una con su `s`. */
  interior?: Demanda[];
  /** Fase LI (LI2): el tramo va en varias barras (una rampa lo cruza, o arranca en ella). */
  partido?: true;
  /**
   * Fase LI8: los trozos de un tramo sujeto a media altura, de abajo arriba, cada uno con su longitud y
   * sus tres secciones. Con ellos, el tramo se comprueba trozo a trozo (y cumple si cumplen todos).
   */
  trozos?: DemandasTramo[];
  /** A4-5: bajo una cubierta inclinada, el sismo del programa no le llega. */
  sinSismo?: true;
  /** A4-5: bajo un forjado inclinado unido a un diafragma, el sismo le llega aproximado. */
  sismoAproximado?: true;
  /** D1: con el sismo del programa, las reglas de armado de la NCSE-02 que le tocan (`../sismoArmado.ts`). */
  sismo?: ReglasSismo;
}

export interface DemandasPilar {
  pilar: string;
  situaciones: Situacion[];
  combinaciones: number;
  /**
   * Si la comprobación puede ir con β = 1: el segundo orden global está en los esfuerzos, o la
   * estructura es intraslacional (γz ≤ 1,10). Si no, el pilar no se da por comprobado.
   */
  betaUno: boolean;
  tramos: DemandasTramo[];
}

/**
 * Las demandas de ELU ya hechas, por consultas (unos resultados) y pilar: no dependen del armado, y
 * comprobar, proponer y volver a comprobar las pedían cada vez (en el edificio de 7 plantas con el
 * sismo, 2,5 s por pasada). Quien las recibe no las cambia.
 */
const GUARDADAS = new WeakMap<Consultas, Map<string, Respuesta<DemandasPilar>>>();

/** Las demandas de un pilar en las combinaciones de unas situaciones (por defecto, las de ELU). */
export function demandasPilar(q: Consultas, id: string, situaciones: readonly Situacion[] = SITUACIONES_ELU): Respuesta<DemandasPilar> {
  if (situaciones !== SITUACIONES_ELU) return calcularDemandasPilar(q, id, situaciones);
  let m = GUARDADAS.get(q);
  if (!m) GUARDADAS.set(q, (m = new Map()));
  let r = m.get(id);
  if (!r) m.set(id, (r = calcularDemandasPilar(q, id, situaciones)));
  return r;
}

/**
 * F22: las demandas de una pieza en sus estaciones interiores, entre `desde` y `hasta` (m a lo largo de
 * ella), en todas las combinaciones. `Demanda.s`, desde `desde`.
 */
export function demandasInteriores(q: Consultas, id: string, desde: number, hasta: number, nombres: readonly string[], factores: readonly ArrayLike<number>[], sismica: (k: number) => boolean = () => false): Demanda[] {
  const r: Demanda[] = [];
  factores.forEach((f, k) => {
    const sis = sismica(k) ? { sismica: true as const } : {};
    const lineal = q.sup.esLineal(f);
    q.interiorPieza(id, desde, hasta, f, (s, p) => {
      if (lineal) r.push({ comb: nombres[k]!, esfuerzos: Array.from(p.estatica), ...sis, s: s - desde });
      else for (const e of ternasPesimas(p)) r.push({ comb: nombres[k]!, esfuerzos: e, pesimos: true, ...sis, s: s - desde });
    });
  });
  return r;
}

const GUARDADAS_INCENDIO = new WeakMap<Consultas, Map<string, Respuesta<DemandasPilar>>>();

/** Fase IN: las demandas de un pilar en las combinaciones de incendio. */
export function demandasPilarIncendio(q: Consultas, id: string): Respuesta<DemandasPilar> {
  let m = GUARDADAS_INCENDIO.get(q);
  if (!m) GUARDADAS_INCENDIO.set(q, (m = new Map()));
  let r = m.get(id);
  if (!r) m.set(id, (r = calcularDemandasPilar(q, id, ["ELU-ACC"], true)));
  return r;
}

function calcularDemandasPilar(q: Consultas, id: string, situaciones: readonly Situacion[], incendio = false): Respuesta<DemandasPilar> {
  const o = origenSeccion(q);
  if (o) {
    // Con otra sección a prueba: las del cálculo, con la que lleva cada tramo
    const r = incendio ? demandasPilarIncendio(o.q, id) : demandasPilar(o.q, id, situaciones);
    const p = q.fisico.pilares?.find((x) => x.id === id);
    if (!r.valido || !p) return r;
    const con = (t: DemandasTramo): DemandasTramo => {
      const sid = p.tramos?.find((x) => x.planta === t.planta)?.seccion ?? p.seccion;
      const seccion = q.fisico.secciones.find((x) => x.id === sid)!;
      return { ...t, seccion, material: q.fisico.materiales.find((m) => m.id === seccion.material)!, ...(t.trozos ? { trozos: t.trozos.map(con) } : {}) };
    };
    return { ...r, valor: { ...r.valor, tramos: r.valor.tramos.map(con) } };
  }
  const tr = q.pilar(id);
  if (!tr.valido) return tr;
  const cj = conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: [...situaciones], ...(incendio ? { incendio: true } : {}) });
  if (!cj.valido) return cj;
  const diagnosticos: Diagnostico[] = [...tr.diagnosticos, ...cj.diagnosticos];
  const so = q.segundoOrden({ situaciones: [...situaciones] });
  if (!so.valido) return so;
  const sinAmplificar = betaUnoNoVale(so.diagnosticos);
  if (sinAmplificar)
    diagnosticos.push({
      codigo: "comprobacion/beta-no-vale",
      severidad: "aviso",
      mensaje: `Los pilares se comprueban con β = 1 sobre los esfuerzos amplificados por el segundo orden global, y ${motivoBeta(so.diagnosticos)}: ${id} no se da por comprobado.`,
      ids: [id],
    });
  const { nombres, factores } = cj.valor;
  const sismica = (k: number) => cj.valor.situaciones?.[k] === "ELU-SIS";
  const extremo = (porCaso: Float64Array, s: number): ExtremoDemandas => {
    const demandas: Demanda[] = [];
    factores.forEach((f, k) => {
      const sis = sismica(k) ? { sismica: true as const } : {};
      if (q.sup.esLineal(f)) demandas.push({ comb: nombres[k]!, esfuerzos: Array.from(q.combinar(porCaso, 6, f)), ...sis });
      else for (const e of ternasPesimas(q.sup.partir(porCaso, 6, f))) demandas.push({ comb: nombres[k]!, esfuerzos: e, pesimos: true, ...sis });
    });
    return { s, demandas };
  };
  const reglas = reglasSismo(q);
  const tramos: DemandasTramo[] = [];
  for (const t of tr.valor) {
    const seccion = q.fisico.secciones.find((x) => x.id === t.seccion);
    const marcas = { ...(t.sinSismo ? { sinSismo: true as const } : {}), ...(t.sismoAproximado ? { sismoAproximado: true as const } : {}), ...(enPilares(reglas) ? { sismo: reglas } : {}) };
    const material = seccion && q.fisico.materiales.find((m) => m.id === seccion.material);
    if (!seccion || !material) return { valido: false, diagnosticos: [{ codigo: "comprobacion/sin-seccion", severidad: "error", mensaje: `El tramo de ${id} en ${t.planta} no tiene la sección ${t.seccion} o su material.`, ids: [id] }] };
    tramos.push({
      planta: t.planta,
      plantaBase: t.plantaBase,
      seccion,
      material,
      giro: t.giro,
      longitud: t.longitud,
      longitudLibre: t.cabeza.s - t.base.s,
      base: extremo(t.base.esfuerzos, t.base.s),
      cabeza: extremo(t.cabeza.esfuerzos, t.cabeza.s),
      centro: extremo(t.centro.esfuerzos, t.centro.s),
      // (con trozos se comprueban ellos)
      ...(t.curvo && !t.trozos ? { interior: demandasInteriores(q, id, t.base.s, t.cabeza.s, nombres, factores, sismica) } : {}),
      ...(t.partido ? { partido: true as const } : {}),
      ...(t.trozos
        ? {
            trozos: t.trozos.map((x) => ({
              planta: t.planta,
              plantaBase: t.plantaBase,
              seccion,
              material,
              giro: t.giro,
              longitud: x.longitud,
              longitudLibre: x.cabeza.s - x.base.s,
              base: extremo(x.base.esfuerzos, x.base.s),
              cabeza: extremo(x.cabeza.esfuerzos, x.cabeza.s),
              centro: extremo(x.centro.esfuerzos, x.centro.s),
              ...(x.curvo ? { interior: demandasInteriores(q, id, x.base.s, x.cabeza.s, nombres, factores, sismica) } : {}),
              ...marcas,
            })),
          }
        : {}),
      ...marcas,
    });
  }
  return { valido: true, valor: { pilar: id, situaciones: [...situaciones], combinaciones: factores.length, betaUno: !sinAmplificar, tramos }, diagnosticos };
}
