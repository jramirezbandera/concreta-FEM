/**
 * Fase CO2 (`docs/fem3d/comprobaciones.md` §4.2 y §4.3): las demandas de las vigas.
 *
 * Cada vano de una viga (entre las caras de sus apoyos, `Consultas.viga`) va en tres zonas: el cuarto
 * de su luz junto a cada apoyo y el centro (`FRACCIONES_ZONAS`). De cada zona:
 *  - en ELU, el mayor My (tracciona la cara inferior) y el menor (la superior), el mayor |Vz| y el
 *    mayor |T|, cada uno con su combinación y sus seis esfuerzos: los concomitantes o, con el sismo del
 *    programa, los de sus signos pésimos (VS-o, `esfuerzosPesimosViga`);
 *  - en la ELS cuasipermanente, el mayor y el menor My (fisuración).
 * Y del vano, su flecha elástica relativa en la ELS cuasipermanente, en la característica y con el
 * peso propio solo (CO-k: la flecha sale de la deformada del modelo).
 *
 * Los extremos bastan para lo que depende de un solo esfuerzo. Lo que junta varios (la flexión con
 * tracción, la torsión, la interacción del acero) va con `interaccion`: los puntos de todas las
 * combinaciones que pueden mandar (auditoría 5, F07 y F28; `interaccion.ts`).
 *
 * El contrato, como en los pilares: sólo se lee por `Consultas` (`vanoZonas`, `diagramaBarra`), sin
 * ver vectores por caso ni factores.
 */
import { conjuntoCombinaciones, type ConjuntoCombinaciones } from "../../agente/combinaciones.ts";
import { esfuerzosPesimosViga } from "../../agente/consultas.ts";
import type { Consultas, ExtremoDiagrama, Respuesta, VanoPieza } from "../../compilador/consultas.ts";
import { seccionDePano } from "../../compilador/vigueta.ts";
import { forjadosALosLados } from "../../compilador/desniveles.ts";
import type { Material, ModeloFisico, Seccion, Viga } from "../../compilador/fisico.ts";
import { fuerzaCuelgue, N_SUSPENSION } from "../../compilador/suspension.ts";
import { origenSeccion, type OrigenSeccion } from "../otraSeccion.ts";
import { formaSeccion } from "../../secciones/forma.ts";
import type { Situacion } from "../../combinaciones/generador.ts";
import type { Diagnostico } from "../../motor/diagnosticos.ts";
import { enVigas, reglasSismo, type ReglasSismoVano } from "../sismoArmado.ts";
import { porticoDe } from "../porticos.ts";
import { momentosEmpotramiento, type TrozoMomentos } from "./empotramiento.ts";
import { torsionRC } from "../comprobar/torsion.ts";
import { RecogerInteraccion, type InteraccionZona } from "./interaccion.ts";
import { SITUACIONES_ELU } from "./pilares.ts";
import { torsionDeEquilibrio, type MotivoTorsion } from "./torsionEquilibrio.ts";

/** Las zonas de un vano: el cuarto de la luz junto a cada apoyo y el centro. */
export const FRACCIONES_ZONAS = [0.25, 0.75] as const;
export const ZONAS = ["inicio", "centro", "fin"] as const;
export type ZonaViga = (typeof ZONAS)[number];

/** Muestras de la flecha a lo largo del vano (además de sus extremos). */
export const MUESTRAS_FLECHA = 20;

export interface ExtremoViga {
  /** My (kN·m, con su signo), |Vz| (kN) o |T| (kN·m). */
  valor: number;
  /** Estación a lo largo de la viga, m. */
  s: number;
  comb: string;
  /** [N, Vy, Vz, T, My, Mz] en ese punto: los concomitantes o, con el sismo del programa, los de sus signos pésimos. */
  esfuerzos: number[];
  pesimos?: true;
}

export interface DemandasZona {
  zona: ZonaViga;
  desde: number;
  hasta: number;
  /** ELU: el mayor My de la zona (si es > 0, tracciona la cara inferior). */
  positivo: ExtremoViga;
  /** ELU: el menor My (si es < 0, tracciona la cara superior). */
  negativo: ExtremoViga;
  /** ELU: el mayor |Vz|. */
  cortante: ExtremoViga;
  /** ELU: el mayor |T|. */
  torsion: ExtremoViga;
  /** ELS cuasipermanente: el mayor y el menor My; null sin combinaciones de ELS. */
  cpPositivo: ExtremoViga | null;
  cpNegativo: ExtremoViga | null;
  /** ELU: los puntos que pueden mandar en lo que junta varios esfuerzos. Sin ella (unas demandas hechas a mano), los cuatro extremos. */
  interaccion?: InteraccionZona;
  /** En una viga peraltada, lo que cuelga de ella en la zona con el cortante y el torsor de la misma combinación de ELU (sólo las combinaciones que pueden mandar). */
  suspension?: SuspensionZona[];
}

/** Lo que cuelga de una viga peraltada en una zona, en una combinación (CE Anejo 19 §6.2.1(9)): cada valor, el mayor de la zona. */
export interface SuspensionZona {
  /** La fuerza por metro que tiene que caber en todas las ramas de los cercos (`fuerzaCuelgue`), kN/m, en la estación donde es mayor. */
  fuerza: number;
  /** El mayor |Vz| (kN) y el mayor |T| (kN·m) de la zona. */
  V: number;
  T: number;
  s: number;
  comb: string;
  pesimos?: true;
}

/** La flecha elástica relativa de un vano en una combinación, muestra a muestra. */
export interface FlechaCombinacion {
  comb: string;
  /** m en cada muestra, positiva hacia abajo (hacia −z local): respecto a la cuerda entre las caras o, en un voladizo, respecto a su apoyo. */
  relativa: number[];
  /** El mayor |My| del vano en esa combinación, kN·m: lo que fisura la sección. */
  momento: number;
}

export interface FlechaVano {
  /** La luz de la comprobación, m: la del vano entre caras o, en un voladizo, el doble de su vuelo (DB SE 4.3.3.1(4)). */
  luz: number;
  /** El extremo libre de un voladizo; null entre dos apoyos. */
  voladizo: "inicio" | "fin" | null;
  /** Estaciones de las muestras, m. */
  s: number[];
  /** ELS cuasipermanente y característica. */
  cuasipermanente: FlechaCombinacion[];
  caracteristica: FlechaCombinacion[];
  /** El caso del peso propio solo (lo que hay cuando se levanta la tabiquería); null si no lo hay o si lleva cargas del usuario. */
  pesoPropio: FlechaCombinacion | null;
  /** MD: en una viga de madera, todas las cargas permanentes solas (para el confort, que es de las de corta duración); null en las demás. */
  permanente?: FlechaCombinacion | null;
}

export interface DemandasVano {
  indice: number;
  /** Las caras de sus apoyos (o el extremo libre), m a lo largo de la viga. */
  desde: number;
  hasta: number;
  apoyos: [string | null, string | null];
  /** Algún tramo suyo lleva torsión de equilibrio (C4-k): hay que comprobarla. */
  torsionEquilibrio: boolean;
  /** Auditoría 5, F20: por qué su torsión es de equilibrio, si no la marca ya el compilador (`torsionEquilibrio.ts`). */
  torsionAplicada?: MotivoTorsion;
  zonas: DemandasZona[];
  /**
   * CO2-j: el momento de empotramiento perfecto del vano en la cara de cada apoyo por el que la viga
   * continúa ([inicio, fin]; kN·m con su signo, el mayor en valor absoluto de las combinaciones de ELU
   * sin sismo), para el momento mínimo del CE A19 §5.3.2.2(3). null: no hay apoyo, la viga no sigue
   * al otro lado o no se puede calcular.
   */
  empotramiento: [ExtremoViga | null, ExtremoViga | null];
  /** null si no se puede: sin combinaciones de ELS o sin ningún apoyo (`sinFlecha` dice por qué). */
  flecha: FlechaVano | null;
  sinFlecha?: string;
  /**
   * La losa de cimentación sobre la que va el vano entero (todos los nudos de sus tramos flexibles
   * llevan su muelle, LC-g): la viga apoya en el terreno y su flecha no tiene sentido (no se pide:
   * `flecha` es null y no queda pendiente).
   */
  sobreCimentacion?: string;
  /** D1: en una viga principal con el sismo del programa, las reglas de armado de la NCSE-02 (`../sismoArmado.ts`). */
  sismo?: ReglasSismoVano;
}

export interface DemandasViga {
  viga: string;
  seccion: Seccion;
  material: Material;
  /** El axil de la viga no tiene valor: está en el plano de un diafragma rígido (C1-d). */
  axilSinValor: boolean;
  /** Va peraltada, con más canto que sus forjados: cuelgan de ella (`DemandasZona.suspension`). */
  peraltada?: true;
  situaciones: Situacion[];
  /** Combinaciones de ELU. */
  combinaciones: number;
  vanos: DemandasVano[];
}

const error = (codigo: string, mensaje: string, ids: string[]): { valido: false; diagnosticos: Diagnostico[] } => ({ valido: false, diagnosticos: [{ codigo, severidad: "error", mensaje, ids }] });

/** Las demandas ya hechas, por consultas y viga (como las de los pilares: no dependen del armado). */
const GUARDADAS = new WeakMap<Consultas, Map<string, Respuesta<DemandasViga>>>();

/** Las demandas de una viga (por defecto, con las situaciones de ELU; la fisuración y la flecha, con las de ELS). */
export function demandasViga(q: Consultas, id: string, situaciones: readonly Situacion[] = SITUACIONES_ELU): Respuesta<DemandasViga> {
  if (situaciones !== SITUACIONES_ELU) return calcularDemandasViga(q, id, situaciones);
  let m = GUARDADAS.get(q);
  if (!m) GUARDADAS.set(q, (m = new Map()));
  let r = m.get(id);
  if (!r) m.set(id, (r = calcularDemandasViga(q, id, situaciones)));
  return r;
}

/**
 * UN2: las demandas de una vigueta de un paño («F1:v3») con la sección y el material de sus viguetas: las de
 * una viga, sin lo que es de las vigas (la torsión de equilibrio que se busca en el modelo, el momento
 * mínimo de los pórticos, lo que cuelga de una peraltada y las reglas de armado del sismo).
 */
export function demandasVigueta(q: Consultas, id: string, seccion: Seccion, material: Material): Respuesta<DemandasViga> {
  let m = GUARDADAS.get(q);
  if (!m) GUARDADAS.set(q, (m = new Map()));
  let r = m.get(id);
  if (!r) m.set(id, (r = calcularDemandasViga(q, id, SITUACIONES_ELU, undefined, { seccion, material })));
  return r;
}

/**
 * En qué apoyos del vano continúa la viga al otro lado ([inicio, fin]): otro vano del mismo pórtico
 * (de esta viga o de la que la sigue) que se apoya en él. En un apoyo extremo, no: allí el momento es
 * el que da la rigidez de lo que sujeta a la viga.
 */
function continuidad(q: Consultas, viga: string, vano: number): [boolean, boolean] {
  const p = porticoDe(q, viga);
  const v = p?.vanos.find((x) => x.viga === viga && x.vano === vano);
  if (!p || !v) return [false, false];
  const lado = (l: 0 | 1) => v.apoyos[l] !== null && p.vanos.some((w) => w !== v && w.apoyos[1 - l] === v.apoyos[l]);
  return v.invertida ? [lado(1), lado(0)] : [lado(0), lado(1)];
}

/** Los nudos con muelle de cada losa de cimentación, por consultas. */
const NUDOS_CIMENTACION = new WeakMap<Consultas, Map<number, string>>();

/**
 * La losa de cimentación sobre la que va entero el tramo [desde, hasta] de la viga: todos los nudos de
 * sus tramos flexibles llevan el muelle de una losa de cimentación (los del eje lo llevan por el ancho de la viga,
 * LC-g). Si algún nudo no lo lleva (un vano que sale de la losa), null: su flecha se comprueba.
 */
export function sobreCimentacion(q: Consultas, id: string, desde: number, hasta: number): string | null {
  const cim = q.mapeo.cimentacion;
  if (!cim) return null;
  let nudos = NUDOS_CIMENTACION.get(q);
  if (!nudos) {
    nudos = new Map();
    for (const [losa, c] of Object.entries(cim)) c.nudos.forEach((n, k) => (c.areas[k]! > 0 ? nudos!.set(n, losa) : undefined));
    NUDOS_CIMENTACION.set(q, nudos);
  }
  const barras = q.modelo.barras ?? [];
  const ts = q.esfuerzosPiezas.tramos(id).filter((t) => t.s1 > desde + 1e-9 && t.s0 < hasta - 1e-9);
  let losa: string | null = null;
  for (const t of ts) {
    for (const n of barras[t.barra]!.nudos) {
      const l = nudos.get(n);
      if (l === undefined) return null;
      // Por la junta de dos losas de cimentación, la primera
      losa ??= l;
    }
  }
  return losa;
}

/**
 * Fase ZT: las demandas de una viga de cimentación que está en el modelo (sobre el terreno), entre las
 * caras de sus zapatas ([desde, hasta], m a lo largo de la viga): un solo vano, en tres zonas, sin
 * momento de empotramiento ni flecha (va sobre el terreno).
 */
export function demandasTramoViga(q: Consultas, id: string, desde: number, hasta: number, situaciones: readonly Situacion[] = SITUACIONES_ELU): Respuesta<DemandasViga> {
  return calcularDemandasViga(q, id, situaciones, [desde, hasta]);
}

/** ¿Va peraltada y con más canto que los forjados que le llegan? Con el mismo o menos es una viga plana: el forjado le llega en toda su altura. */
function sobresale(f: ModeloFisico, viga: Viga, seccion: Seccion): boolean {
  if (viga.posicion !== "peraltada") return false;
  const h = formaSeccion(seccion)?.h ?? 0;
  const cantos = forjadosALosLados(f, viga).flatMap((id) => {
    const losa = f.losas?.find((x) => x.id === id);
    if (losa) return [losa.espesor];
    const p = f.panos?.find((x) => x.id === id);
    const s = p && seccionDePano(f, p);
    return s ? [(formaSeccion(s)?.h ?? 0) + (p.capa ?? 0)] : [];
  });
  return !cantos.length || cantos.some((t) => h > t + 1e-6);
}

/**
 * Lo que cuelga de una viga peraltada en cada zona de un vano, combinación a combinación, con el mayor
 * |Vz| y |T| de esa combinación en la zona (`vt`); sólo las que otra no cubre en las tres cosas. Con el
 * sismo del programa, la parte estática más su amplitud (VS-o). Lo que empuja hacia arriba (el terreno
 * bajo una losa de cimentación) no cuelga.
 */
function suspensionZonas(q: Consultas, id: string, desde: number, hasta: number, zonas: readonly { desde: number; hasta: number }[], elu: ConjuntoCombinaciones, vt: readonly (readonly [number, number])[][]): SuspensionZona[][] {
  const r = q.suspensionViga(id, desde, hasta);
  if (!r.valido) return zonas.map(() => []);
  const { s, porBase } = r.valor;
  const todas: SuspensionZona[][] = zonas.map(() => []);
  elu.factores.forEach((f, kc) => {
    const { estatica, sismo } = q.sup.partir(porBase, N_SUSPENSION * s.length, f);
    const v = estatica.map((x, i) => x + sismo[i]!);
    zonas.forEach((z, k) => {
      let mejor: SuspensionZona | null = null;
      s.forEach((x, i) => {
        if (x < z.desde - 1e-9 || x > z.hasta + 1e-9) return;
        const c: SuspensionZona = { fuerza: fuerzaCuelgue(v, N_SUSPENSION * i), V: vt[kc]![k]![0], T: vt[kc]![k]![1], s: x, comb: elu.nombres[kc]!, ...(q.sup.esLineal(f) ? {} : { pesimos: true as const }) };
        if (!mejor || c.fuerza > mejor.fuerza) mejor = c;
      });
      if (mejor) todas[k]!.push(mejor);
    });
  });
  const cubre = (a: SuspensionZona, b: SuspensionZona) => a.fuerza >= b.fuerza && a.V >= b.V && a.T >= b.T;
  return todas.map((l) => l.filter((x, i) => !l.some((y, j) => j !== i && cubre(y, x) && (j < i || !cubre(x, y)))));
}

/**
 * La flecha elástica relativa de un vano de una viga (o de una vigueta) en las combinaciones de ELS; null
 * si no se puede, y `sinFlecha` dice por qué. `direccion`: la de la flecha en la sección, (y, z) (por defecto,
 * la del canto).
 */
export function flechaDeVano(q: Consultas, id: string, va: Pick<VanoPieza, "desde" | "hasta" | "apoyoInicio" | "apoyoFin">, material: Material, cp: ConjuntoCombinaciones | null, car: ConjuntoCombinaciones | null, direccion?: readonly [number, number]): { flecha: FlechaVano | null; sinFlecha?: string } {
  const voladizo = !va.apoyoInicio && !va.apoyoFin ? undefined : !va.apoyoInicio ? ("inicio" as const) : !va.apoyoFin ? ("fin" as const) : null;
  const L = va.hasta - va.desde;
  if (voladizo === undefined) return { flecha: null, sinFlecha: "la viga no tiene apoyos (pilares, muros, apoyos u otras vigas en sus extremos): su flecha no se comprueba" };
  if (!cp || !car) return { flecha: null, sinFlecha: "sin combinaciones de ELS (casos sin su acción) no hay flecha" };
  if (!(L > 0)) return { flecha: null, sinFlecha: "el vano no tiene longitud" };
  // Los tramos flexibles del vano (los de toda la viga no hacen falta: una viga de nueve vanos tiene cientos)
  const todos = q.esfuerzosPiezas.tramos(id);
  const delVano = todos.filter((t) => t.s1 > va.desde + 1e-9 && t.s0 < va.hasta - 1e-9);
  const ts = delVano.length ? delVano : todos;
  const s = Array.from({ length: MUESTRAS_FLECHA + 1 }, (_, j) => va.desde + (L * j) / MUESTRAS_FLECHA);
  /** La flecha relativa de una combinación (sus factores) en las muestras, y el mayor |My| del vano, con un diagrama por tramo. */
  const relativa = (f: ArrayLike<number>, comb: string): FlechaCombinacion => {
    const Ds = ts.map((t) => ({ ...t, D: q.diagramaBarra(t.barra, f) }));
    const u = (x: number) => {
      let t = Ds[0]!;
      for (const y of Ds) if (x >= y.s0 - 1e-9) t = y;
      const xt = Math.min(t.D.L, Math.max(0, x - t.s0));
      return direccion ? direccion[0] * t.D.desplazamientoEn(1, xt) + direccion[1] * t.D.desplazamientoEn(2, xt) : t.D.desplazamientoEn(2, xt);
    };
    const [ua, ub] = [u(va.desde), u(va.hasta)];
    const rel = s.map((x) => (voladizo === "fin" ? ua : voladizo === "inicio" ? ub : ua + ((ub - ua) * (x - va.desde)) / L) - u(x));
    // El mayor |My| entre las caras: en los extremos de cada tramo y en las estaciones de su diagrama
    let momento = 0;
    for (const t of Ds) {
      const [a, b] = [Math.max(va.desde, t.s0) - t.s0, Math.min(va.hasta, t.s1) - t.s0];
      if (!(b > a)) continue;
      for (const x of [a, b, ...t.D.estaciones().filter((y) => y > a && y < b)]) for (const lado of [-1, 1] as const) momento = Math.max(momento, Math.abs(t.D.esfuerzoEn(4, x, lado)));
    }
    return { comb, relativa: escala === 1 ? rel : rel.map((x) => x * escala), momento };
  };
  // (con otra sección a prueba, por el cociente de E·Iy)
  const escala = origenSeccion(q)?.flecha ?? 1;
  const cuasipermanente = cp.factores.map((f, kc) => relativa(f, cp.nombres[kc]!));
  const caracteristica = car.factores.map((f, kc) => relativa(f, car.nombres[kc]!));
  // El peso propio solo: el caso que lo lleva, si no tiene además cargas del usuario
  const kpp = q.fisico.casos.findIndex((c) => c.pesoPropio);
  const pesoPropio = kpp >= 0 && !(q.fisico.cargas ?? []).some((c) => c.caso === q.fisico.casos[kpp]!.id) ? relativa(q.sup.factoresCaso(kpp), q.fisico.casos[kpp]!.id) : null;
  const permanente = material.tipo === "madera" ? relativa(Float64Array.from(q.fisico.casos, (c) => (c.accion?.tipo === "G" ? 1 : 0)), "permanentes") : undefined;
  return { flecha: { luz: voladizo ? 2 * L : L, voladizo, s, cuasipermanente, caracteristica, pesoPropio, ...(permanente ? { permanente } : {}) } };
}

/** Las demandas de una viga con otra sección a prueba: las del cálculo, con esa sección y la flecha a su escala. */
function demandasConOtra(q: Consultas, o: OrigenSeccion, id: string, situaciones: readonly Situacion[]): Respuesta<DemandasViga> {
  const r = demandasViga(o.q, id, situaciones);
  if (!r.valido) return r;
  const viga = q.fisico.vigas!.find((v) => v.id === id)!;
  const seccion = q.fisico.secciones.find((x) => x.id === viga.seccion)!;
  const material = q.fisico.materiales.find((m) => m.id === seccion.material)!;
  const una = (c: FlechaCombinacion): FlechaCombinacion => ({ ...c, relativa: c.relativa.map((x) => x * o.flecha) });
  const vanos = r.valor.vanos.map((v) => (v.flecha ? { ...v, flecha: { ...v.flecha, cuasipermanente: v.flecha.cuasipermanente.map(una), caracteristica: v.flecha.caracteristica.map(una), pesoPropio: v.flecha.pesoPropio && una(v.flecha.pesoPropio), ...(v.flecha.permanente ? { permanente: una(v.flecha.permanente) } : {}) } } : v));
  return { ...r, valor: { ...r.valor, seccion, material, vanos } };
}

function calcularDemandasViga(q: Consultas, id: string, situaciones: readonly Situacion[], rango?: readonly [number, number], vigueta?: { seccion: Seccion; material: Material }): Respuesta<DemandasViga> {
  const o = rango || vigueta ? undefined : origenSeccion(q);
  if (o) return demandasConOtra(q, o, id, situaciones);
  const viga = vigueta ? undefined : q.fisico.vigas?.find((v) => v.id === id);
  if (!viga && !vigueta) return error("consulta/no-existe", `La viga «${id}» no existe en el modelo.`, [id]);
  const v = q.viga(id);
  if (!v.valido) return v;
  const seccion = vigueta?.seccion ?? q.fisico.secciones.find((x) => x.id === viga?.seccion);
  const material = vigueta?.material ?? (seccion && q.fisico.materiales.find((m) => m.id === seccion.material));
  if (!seccion || !material) return error("comprobacion/sin-seccion", `La viga ${id} no tiene la sección ${viga?.seccion} o su material.`, [id]);
  const elu = conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: [...situaciones] });
  if (!elu.valido) return elu;
  const diagnosticos: Diagnostico[] = [...v.diagnosticos, ...elu.diagnosticos];
  // Las de ELS pueden no existir (casos sin acción): la fisuración y la flecha quedan sin comprobar
  const conjunto = (s: Situacion): ConjuntoCombinaciones | null => {
    const c = conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: [s] });
    return c.valido ? c.valor : null;
  };
  const cp = conjunto("ELS-CP");
  const car = conjunto("ELS-C");

  const peraltada = !rango && !!viga && sobresale(q.fisico, viga, seccion);
  const reglas = viga && material.tipo === "hormigon" ? reglasSismo(q) : undefined;
  const esSoporte = (x: string | null | undefined) => !!x && ((q.fisico.pilares ?? []).some((p) => p.id === x) || (q.fisico.muros ?? []).some((m) => m.id === x));
  const vanos: DemandasVano[] = [];
  vano: for (let i = 0; i < v.valor.vanos.length; i++) {
    const va = v.valor.vanos[i]!;
    // Fase ZT: sólo el vano en el que cae el trozo pedido
    if (rango && (vanos.length > 0 || !(rango[0] < va.hasta - 1e-9 && rango[1] > va.desde + 1e-9))) continue;
    // ─── Los extremos de cada zona ─────────────────────────────────────────────────────────────
    const zonas: DemandasZona[] = [];
    type Parcial = { positivo?: ExtremoViga; negativo?: ExtremoViga; cortante?: ExtremoViga; torsion?: ExtremoViga; cpPositivo?: ExtremoViga; cpNegativo?: ExtremoViga; desde: number; hasta: number };
    const parciales: Parcial[] = ZONAS.map(() => ({ desde: 0, hasta: 0 }));
    const aplicada = va.torsionEquilibrio || vigueta ? null : torsionDeEquilibrio(q, id, rango ? rango[0] : va.desde, rango ? rango[1] : va.hasta, rango ? [false, false] : [!va.apoyoInicio, !va.apoyoFin]);
    // La torsión se arma si es de equilibrio o si pasa de la de fisuración (con margen, desde la mitad): entonces
    // hacen falta todos los puntos; si no se sabe hasta ver el mayor torsor, en una segunda pasada
    const tc = seccion.forma === "rectangular" && material.tipo === "hormigon" ? torsionRC({ b: 1000 * seccion.b, h: 1000 * seccion.h, fck: material.fck, fyk: 500, cPrima: 50 }) : null;
    const escalera = va.torsionEquilibrio || aplicada !== null || (!tc && !vigueta);
    const nuevos = (todos: boolean) => ZONAS.map(() => new RecogerInteraccion(material.tipo === "acero", v.valor.axilSinValor, todos));
    let recoger = nuevos(escalera);
    const combinacion = (kc: number) => {
      const [f, comb] = [elu.valor.factores[kc]!, elu.valor.nombres[kc]!];
      const sismo = !q.sup.esLineal(f);
      return q.vanoZonas(id, i, f, FRACCIONES_ZONAS, rango, (k, s, e, partes) => {
        if (!sismo) return recoger[k]!.punto(s, comb, e, null);
        const p = partes();
        recoger[k]!.punto(s, comb, p.estatica, p.sismo);
      });
    };
    /** El extremo de una combinación: con el sismo del programa, sus esfuerzos pésimos (`my`: el signo de My que pide el extremo). */
    const extremo = (c: ExtremoDiagrama, comb: string, sismo: boolean, my: 1 | -1 | 0, valor: (e: number[]) => number): ExtremoViga => {
      const esfuerzos = sismo ? esfuerzosPesimosViga(c.partes, my) : Array.from(c.partes.estatica);
      return { valor: valor(esfuerzos), s: c.s, comb, esfuerzos, ...(sismo ? { pesimos: true as const } : {}) };
    };
    /** De cada combinación, el mayor |Vz| y el mayor |T| de cada zona (sólo en una peraltada). */
    const cortanteTorsor: [number, number][][] = [];
    for (let kc = 0; kc < elu.valor.factores.length; kc++) {
      const f = elu.valor.factores[kc]!;
      const sismo = !q.sup.esLineal(f);
      const comb = elu.valor.nombres[kc]!;
      const z = combinacion(kc);
      if (!z.valido) {
        // Un vano entero dentro de las zonas rígidas de sus apoyos (dos pilares muy juntos) no tiene nada que comprobar
        if (z.diagnosticos.some((x) => x.codigo === "consulta/sin-tramo-flexible")) {
          diagnosticos.push({ codigo: "comprobacion/vano-rigido", severidad: "info", mensaje: `El vano ${i} de la viga ${id} cae entero en las zonas rígidas de sus apoyos: no tiene tramo flexible y no se comprueba.`, ids: [id] });
          continue vano;
        }
        return z;
      }
      const vt: [number, number][] = ZONAS.map(() => [0, 0]);
      if (peraltada) cortanteTorsor.push(vt);
      z.valor.forEach((x, k) => {
        const p = parciales[k]!;
        p.desde = x.inicio.s;
        p.hasta = x.fin.s;
        const pos = extremo(x.maxMy, comb, sismo, 1, (e) => e[4]!);
        if (!p.positivo || pos.valor > p.positivo.valor) p.positivo = pos;
        const neg = extremo(x.minMy, comb, sismo, -1, (e) => e[4]!);
        if (!p.negativo || neg.valor < p.negativo.valor) p.negativo = neg;
        for (const c of [x.maxVz, x.minVz]) {
          const e = extremo(c, comb, sismo, 0, (y) => Math.abs(y[2]!));
          vt[k]![0] = Math.max(vt[k]![0], e.valor);
          if (!p.cortante || e.valor > p.cortante.valor) p.cortante = e;
        }
        for (const c of [x.maxT, x.minT]) {
          const e = extremo(c, comb, sismo, 0, (y) => Math.abs(y[3]!));
          vt[k]![1] = Math.max(vt[k]![1], e.valor);
          if (!p.torsion || e.valor > p.torsion.valor) p.torsion = e;
        }
      });
    }
    for (let kc = 0; cp && kc < cp.factores.length; kc++) {
      const f = cp.factores[kc]!;
      const z = q.vanoZonas(id, i, f, FRACCIONES_ZONAS, rango);
      if (!z.valido) return z;
      const comb = cp.nombres[kc]!;
      const sismo = !q.sup.esLineal(f);
      z.valor.forEach((x, k) => {
        const p = parciales[k]!;
        const pos = extremo(x.maxMy, comb, sismo, 1, (e) => e[4]!);
        if (!p.cpPositivo || pos.valor > p.cpPositivo.valor) p.cpPositivo = pos;
        const neg = extremo(x.minMy, comb, sismo, -1, (e) => e[4]!);
        if (!p.cpNegativo || neg.valor < p.cpNegativo.valor) p.cpNegativo = neg;
      });
    }
    // ─── El momento de empotramiento perfecto en las caras con continuidad (CO2-j) ─────────────
    const empotramiento: [ExtremoViga | null, ExtremoViga | null] = [null, null];
    // Sólo entre dos apoyos: en un voladizo el momento del apoyo es el de la estática
    const sigue: [boolean, boolean] = !rango && !vigueta && va.apoyoInicio && va.apoyoFin ? continuidad(q, id, i) : [false, false];
    if (sigue[0] || sigue[1]) {
      const todos = q.esfuerzosPiezas.tramos(id);
      const suyos = todos.filter((t) => t.s1 > va.desde + 1e-9 && t.s0 < va.hasta - 1e-9).sort((a, b) => a.s0 - b.s0);
      // Entre las caras o, si una cae en una zona rígida, desde el extremo del tramo flexible; sin huecos
      const [xa, xb] = suyos.length ? [Math.max(va.desde, suyos[0]!.s0), Math.min(va.hasta, suyos[suyos.length - 1]!.s1)] : [0, 0];
      const seguidos = suyos.every((t, k) => k === 0 || Math.abs(t.s0 - suyos[k - 1]!.s1) <= 1e-6);
      for (let kc = 0; suyos.length && seguidos && xb - xa > 1e-6 && kc < elu.valor.factores.length; kc++) {
        const f = elu.valor.factores[kc]!;
        // Con el sismo del programa la ley no es la de unas cargas (modos combinados): no entra
        if (!q.sup.esLineal(f)) continue;
        const trozos: TrozoMomentos[] = [];
        let [Ma, Mb] = [0, 0];
        suyos.forEach((t, k) => {
          const D = q.diagramaBarra(t.barra, f);
          const [a, b] = [Math.max(xa, t.s0) - t.s0, Math.min(xb, t.s1) - t.s0];
          if (!(b > a)) return;
          if (k === 0) Ma = D.esfuerzosEn(a, 1)[4]!;
          if (k === suyos.length - 1) Mb = D.esfuerzosEn(b, -1)[4]!;
          const cortes = [a, ...D.estaciones().filter((y) => y > a + 1e-9 && y < b - 1e-9), b];
          for (let j = 0; j + 1 < cortes.length; j++) trozos.push({ x0: t.s0 + cortes[j]!, x1: t.s0 + cortes[j + 1]!, M: (x) => D.esfuerzoEn(4, x - t.s0, 1) });
        });
        const m = momentosEmpotramiento(trozos, xa, xb, Ma, Mb);
        if (!m) continue;
        ([0, 1] as const).forEach((lado) => {
          if (!sigue[lado] || !Number.isFinite(m[lado])) return;
          const previo = empotramiento[lado];
          if (!previo || Math.abs(m[lado]) > Math.abs(previo.valor)) empotramiento[lado] = { valor: m[lado], s: lado ? xb : xa, comb: elu.valor.nombres[kc]!, esfuerzos: [] };
        });
      }
    }

    if (!escalera && tc && parciales.some((p) => p.torsion!.valor > 0.5 * tc.TRdC)) {
      recoger = nuevos(true);
      for (let kc = 0; kc < elu.valor.factores.length; kc++) combinacion(kc);
    }
    const cuelga = peraltada ? suspensionZonas(q, id, va.desde, va.hasta, parciales, elu.valor, cortanteTorsor) : null;
    ZONAS.forEach((zona, k) => {
      const p = parciales[k]!;
      zonas.push({ zona, desde: p.desde, hasta: p.hasta, positivo: p.positivo!, negativo: p.negativo!, cortante: p.cortante!, torsion: p.torsion!, cpPositivo: p.cpPositivo ?? null, cpNegativo: p.cpNegativo ?? null, interaccion: recoger[k]!.valor(), ...(cuelga ? { suspension: cuelga[k]! } : {}) });
    });

    // ─── La flecha elástica relativa ───────────────────────────────────────────────────────────
    // Sobre el terreno (ZT: entre sus zapatas; o sobre la losa de cimentación): ni flecha ni pendiente
    const cimentacion = rango ? null : sobreCimentacion(q, id, va.desde, va.hasta);
    const { flecha, sinFlecha } = rango || cimentacion ? { flecha: null, sinFlecha: undefined } : flechaDeVano(q, id, va, material, cp, car);
    vanos.push({
      indice: i,
      desde: rango ? (zonas[0]?.desde ?? rango[0]) : va.desde,
      hasta: rango ? (zonas[zonas.length - 1]?.hasta ?? rango[1]) : va.hasta,
      apoyos: [va.apoyoInicio?.objeto ?? null, va.apoyoFin?.objeto ?? null],
      torsionEquilibrio: va.torsionEquilibrio,
      ...(aplicada ? { torsionAplicada: aplicada } : {}),
      zonas,
      empotramiento,
      flecha,
      ...(sinFlecha ? { sinFlecha } : {}),
      ...(cimentacion ? { sobreCimentacion: cimentacion } : {}),
      // (una viga de cimentación o sobre la losa de cimentación no es del pórtico)
      ...(enVigas(reglas) && !rango && !cimentacion && (esSoporte(va.apoyoInicio?.objeto) || esSoporte(va.apoyoFin?.objeto)) ? { sismo: { ...reglas, soportes: [esSoporte(va.apoyoInicio?.objeto), esSoporte(va.apoyoFin?.objeto)] as [boolean, boolean] } } : {}),
    });
  }
  return { valido: true, valor: { viga: id, seccion, material, axilSinValor: v.valor.axilSinValor, ...(peraltada ? { peraltada: true as const } : {}), situaciones: [...situaciones], combinaciones: elu.valor.factores.length, vanos }, diagnosticos };
}
