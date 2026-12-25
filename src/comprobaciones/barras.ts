/**
 * Fase AE (`docs/fem3d/acero.md`): las barras entre dos niveles (`barras`, fase BN: diagonales,
 * tornapuntas, vigas inclinadas) de un proyecto, comprobadas. Las de acero, con la comprobación de
 * las piezas de acero (`comprobar/pilaresAcero.ts`): en sus dos extremos y a media longitud, con
 * todas las combinaciones de ELU, su longitud entre nudos y β = 1 (o los escritos en `armado.acero`).
 * Las de madera (fase MD), con la suya (`madera/comprobar.ts`), en los mismos puntos.
 * Una barra de otro material no tiene comprobación: queda pendiente. Un angular o un UPN solo se
 * comprueban sólo a tracción, con su sección bruta; si se comprimen o tienen más flexión que la de su
 * peso propio, quedan pendientes.
 *
 * Fase MD3: a una barra a la que llegan otras, o que descansa en ellas, se le mira el pandeo entre lo que la
 * sujeta en cada plano (`pandeoBarras.ts`), en todas sus estaciones; y a la que trabaja a flexión, la flecha.
 *
 * Una barra «sólo a tracción» se comprueba a tracción; su esbeltez y su pandeo no son comprobaciones
 * suyas, y la compresión que el cálculo lineal le da la avisa ya la revisión (`barra/compresion`).
 */
import { origenSeccion } from "./otraSeccion.ts";
import { conjuntoCombinaciones } from "../agente/combinaciones.ts";
import { ternasPesimas } from "../agente/consultas.ts";
import type { Consultas, Respuesta } from "../compilador/consultas.ts";
import { betaUnoNoVale } from "../compilador/segundoOrden.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import { esAcero, GAMMA_M0, perfilAcero, traccionSimple, type DatosAcero, type DatosAceroProyecto } from "./acero/perfil.ts";
import { betas, cerrarAcero, comprobarDemandaAcero, FilasAcero } from "./comprobar/pilaresAcero.ts";
import type { ComprobacionTramo, Pendiente } from "./comprobar/pilares.ts";
import { demandasInteriores, SITUACIONES_ELU, type Demanda } from "./demandas/pilares.ts";
import { makeCheckQty } from "./concreta/lib/calculations/types.ts";
import { agotar, type Paso } from "./pasos.ts";
import type { FilaResumen } from "./pilares.ts";
import type { Situacion } from "../combinaciones/generador.ts";
import type { Material, Seccion } from "../compilador/fisico.ts";
import type { ContextoIncendio } from "./incendio/exigencia.ts";
import { incendioBarraAcero } from "./incendio/piezasAcero.ts";
import { incendioPendiente, proteccionDe, sinComprobar, type ResultadoIncendio } from "./incendio/resultado.ts";
import { comprobarBarraMadera, exigenciaActiva, flechasMadera, incendioBarraMadera } from "./madera/comprobar.ts";
import { claseServicioDe, esMadera, piezaMadera, type ContextoMadera } from "./madera/pieza.ts";
import { getKdef } from "./concreta/data/timberGrades.ts";
import { flechasAcero } from "./comprobar/vigasAcero.ts";
import type { FilaPilar } from "./comprobar/pilares.ts";
import { flechaDeVano } from "./demandas/vigas.ts";
import { notaPandeo, pandeoBarra, trozoEn, type PandeoBarra } from "./pandeoBarras.ts";
import { cifrasDe } from "./cifras.ts";
import type { OrigenTraccion } from "./justificar/acero.ts";

export interface BarraComprobada {
  barra: string;
  seccion: string;
  /** Las plantas de su inicio y de su fin. */
  plantas: [string, string];
  /** Entre sus nudos, m. */
  longitud: number;
  /** «acero»: un perfil; «madera»: una escuadría; «sin-comprobacion»: de otro material. */
  origen: "acero" | "madera" | "sin-comprobacion";
  /** «CHS Ø139,7×8 · S275». */
  texto?: string;
  cumple: boolean;
  aprovechamiento: number | null;
  manda?: FilaResumen;
  pendientes: Pendiente[];
  filas?: FilaResumen[];
  /** Combinaciones de ELU con las que se ha comprobado. */
  combinaciones: number;
  /** MD3: entre qué puntos pandea, si le llegan otras barras o descansa en ellas. */
  pandeo?: string;
  /** IN: su resistencia al fuego, si se le pide alguna. Aparte de `cumple`. */
  incendio?: ResultadoIncendio;
}

export interface ComprobacionBarras {
  barras: BarraComprobada[];
  resumen: { barras: number; cumplen: number; noCumplen: number; llamadas: number };
}

export interface OpcionesBarras {
  ids?: readonly string[];
  filas?: boolean;
  /** Los datos de pandeo de las piezas de acero (`armado.acero`), por el id de la barra. */
  acero?: DatosAceroProyecto;
  /** Fase MD: los datos de la madera (`obra.madera` y `armado.madera`). */
  madera?: ContextoMadera;
  /** Fase IN: la resistencia al fuego (`obra.incendio` y `armado.incendio`). Sin ninguna escrita, no se comprueba. */
  incendio?: ContextoIncendio;
  /** El denominador de la flecha que daña a lo construido encima (`obra.armado.flechaActiva`; por defecto, 400). */
  flechaActiva?: number;
  /** JU5: lo comprobado de cada barra, con sus filas enteras (`origenDe`). */
  ver?: (barra: string, c: ComprobacionTramo) => void;
}

const finito = (x: number) => (Number.isFinite(x) ? x : null);

/** Compresión, en fracción de Nt,Rd, desde la que un angular o un UPN solo queda pendiente (su pandeo no se comprueba). */
const RELEVANTE_SIMPLE = 0.01;
/**
 * La flexión de un angular o un UPN solo no se comprueba. La de su peso propio (hasta `MOMENTO_SIMPLE`
 * veces la de la barra biapoyada con su peso mayorado, γ·A·L²/8) se deja pasar, como se hace en un
 * arriostramiento; una mayor (extremos empotrados en un pórtico, una carga encima) queda pendiente.
 */
const MOMENTO_SIMPLE = 1.5;
const PESO_ACERO = 78.5;

type DemandasDeBarra = Respuesta<{ inicio: Demanda[]; centro: Demanda[]; fin: Demanda[]; interior: Demanda[]; combinaciones: number; betaUno: boolean }>;
/** Las demandas ya hechas, por consultas y barra (no dependen de su sección: con otra a prueba, las del cálculo). */
const GUARDADAS = new WeakMap<Consultas, Map<string, DemandasDeBarra>>();

/** Las demandas de una barra en sus dos extremos y su centro (y, con cargas a lo largo, en sus estaciones interiores: F22), en todas las combinaciones de ELU. */
export function demandasBarra(q: Consultas, id: string, incendio = false): DemandasDeBarra {
  const o = origenSeccion(q);
  if (o) return demandasBarra(o.q, id, incendio);
  let m = GUARDADAS.get(q);
  if (!m) GUARDADAS.set(q, (m = new Map()));
  const clave = `${id}${incendio ? "/incendio" : ""}`;
  let r = m.get(clave);
  if (!r) m.set(clave, (r = calcularDemandasBarra(q, id, incendio)));
  return r;
}

function calcularDemandasBarra(q: Consultas, id: string, incendio: boolean): DemandasDeBarra {
  const b = q.barra(id);
  if (!b.valido) return b;
  const situaciones: Situacion[] = incendio ? ["ELU-ACC"] : [...SITUACIONES_ELU];
  const cj = conjuntoCombinaciones(q, { tipo: "situaciones", situaciones, ...(incendio ? { incendio: true } : {}) });
  if (!cj.valido) return cj;
  const so = q.segundoOrden({ situaciones });
  if (!so.valido) return so;
  const { nombres, factores } = cj.valor;
  // MD3: en una barra partida por lo que le llega, cada demanda dice dónde está (su pandeo depende de ello)
  const varios = (q.mapeo.piezas[id]?.length ?? 0) > 1;
  const demandas = ({ s, esfuerzos: porCaso }: { s: number; esfuerzos: Float64Array }): Demanda[] => {
    const r: Demanda[] = [];
    const en = varios ? { s: s - b.valor.inicio.s } : {};
    factores.forEach((f, k) => {
      if (q.sup.esLineal(f)) r.push({ comb: nombres[k]!, esfuerzos: Array.from(q.combinar(porCaso, 6, f)), ...en });
      else for (const e of ternasPesimas(q.sup.partir(porCaso, 6, f))) r.push({ comb: nombres[k]!, esfuerzos: e, pesimos: true, ...en });
    });
    return r;
  };
  return {
    valido: true,
    valor: {
      inicio: demandas(b.valor.inicio),
      centro: demandas(b.valor.centro),
      fin: demandas(b.valor.fin),
      interior: b.valor.curvo ? demandasInteriores(q, id, b.valor.inicio.s, b.valor.fin.s, nombres, factores) : [],
      combinaciones: factores.length,
      betaUno: !betaUnoNoVale(so.diagnosticos),
    },
    diagnosticos: [...b.diagnosticos, ...cj.diagnosticos],
  };
}

type DemandasBarra = { inicio: Demanda[]; centro: Demanda[]; fin: Demanda[]; interior: Demanda[]; betaUno: boolean };

/** Comprueba una barra de acero con unas demandas (las de ELU o, en incendio, las suyas). */
function comprobarBarraAcero(seccion: Seccion, material: Material, b: { plantas: [string, string]; longitud: number; soloTraccion: boolean }, d: DemandasBarra, datos: DatosAcero | undefined, incendio = false, pandeo: PandeoBarra | null = null): ComprobacionTramo {
  const r = new FilasAcero();
  const cierre = { planta: b.plantas[1], plantaBase: b.plantas[0], seccion: seccion.id };
  const secciones = [["base", d.inicio], ["centro", d.centro], ["centro", d.interior], ["cabeza", d.fin]] as const;
  const p = perfilAcero(seccion, material);
  if ("motivo" in p) {
    const simple = traccionSimple(seccion, material);
    if (!simple) {
      r.pendiente(p.motivo);
      return cerrarAcero(r, cierre);
    }
    // Un angular o un UPN solo: a tracción con su sección bruta; lo demás no tiene comprobación
    const NtRd = (simple.A * simple.fy) / GAMMA_M0 / 1000;
    const cuenta = RELEVANTE_SIMPLE * NtRd;
    const flexionPropia = (MOMENTO_SIMPLE * 1.35 * PESO_ACERO * simple.A * 1e-6 * b.longitud ** 2) / 8;
    for (const [extremo, demandas] of secciones)
      for (const x of demandas) {
        const [N, , , , My, Mz] = x.esfuerzos as [number, number, number, number, number, number];
        if (N > 0) r.poner(makeCheckQty("traccion", "Tracción (sección bruta, sin la flexión de su peso)  NEd / Nt,Rd", N, NtRd, "force", "CE Anejo 22 §6.2.3"), x, extremo, { que: "traccion", p: simple, N } satisfies OrigenTraccion);
        else if (!b.soloTraccion && -N > cuenta) r.pendiente(`${simple.texto} se comprime: su pandeo no tiene comprobación (un angular o un UPN solo, sólo a tracción)`, x, extremo);
        if (Math.hypot(My, Mz) > flexionPropia) r.pendiente(`${simple.texto} tiene más flexión que la de su peso propio: no tiene comprobación (articule sus extremos o use un tubo)`, x, extremo);
      }
    // En incendio puede no llevar nada (un arriostramiento de viento con poco viento): no queda pendiente
    if (!incendio && !r.filas.size && !r.pendientes.size) r.pendiente(`${simple.texto} no trabaja a tracción en ninguna combinación`);
    return cerrarAcero(r, cierre);
  }
  const be = betas(r, datos, d.betaUno);
  if (be)
    for (const [extremo, demandas] of secciones)
      for (const x of demandas) {
        // Un tirante sólo trabaja a tracción: la compresión del cálculo lineal no es suya (la avisa la revisión)
        if (b.soloTraccion && !(x.esfuerzos[0]! > 0)) continue;
        // En acero, el par con nudillo, entero: la tabla G.1 es de la madera
        const L = (ts: PandeoBarra["canto"], beta: number | undefined) => ((t) => (beta !== undefined || !t ? b.longitud : t.L / (t.nudillo ?? 1)))(pandeo ? trozoEn(ts, x.s ?? 0) : null);
        comprobarDemandaAcero(r, p, L(pandeo?.canto ?? [], datos?.betaY), L(pandeo?.ancho ?? [], datos?.betaZ), be[0], be[1], x, extremo, { soloTraccion: b.soloTraccion });
      }
  return cerrarAcero(r, cierre);
}

/** La flecha de una barra que trabaja a flexión, en la vertical: entre sus apoyos y entre lo que la sujeta (la peor de cada fila). */
function flechasBarra(q: Consultas, id: string, material: Material, pandeo: PandeoBarra | null, desde: number, filasDe: (f: NonNullable<ReturnType<typeof flechaDeVano>["flecha"]>) => ReturnType<typeof flechasAcero>): { filas: FilaPilar[]; pendientes: Pendiente[] } {
  const peores = new Map<string, FilaPilar>();
  const pendientes = new Map<string, Pendiente>();
  if (!pandeo?.vanos.length) return { filas: [], pendientes: [] };
  const [cp, car] = (["ELS-CP", "ELS-C"] as const).map((s) => conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: [s] })).map((r) => (r.valido ? r.valor : null));
  for (const v of pandeo.vanos) {
    const r = flechaDeVano(q, id, { desde: v.desde, hasta: v.hasta, apoyoInicio: v.apoyoInicio, apoyoFin: v.apoyoFin } as unknown as Parameters<typeof flechaDeVano>[2], material, cp!, car!, pandeo.vertical);
    if (r.sinFlecha) pendientes.set(r.sinFlecha, { motivo: r.sinFlecha, demandas: 0 });
    if (r.flecha)
      for (const x of filasDe(r.flecha)) {
        const y = peores.get(x.fila.id);
        if (!y || x.fila.utilization > y.aprovechamiento) peores.set(x.fila.id, { id: x.fila.id, descripcion: x.fila.description, articulo: x.fila.article, aprovechamiento: x.fila.utilization, estado: x.fila.status, comb: x.comb, extremo: "centro", s: x.s - desde, fila: x.fila });
      }
  }
  return { filas: [...peores.values()], pendientes: [...pendientes.values()] };
}

export function comprobarBarras(q: Consultas, op: OpcionesBarras = {}): Respuesta<ComprobacionBarras> {
  return agotar(pasosBarras(q, op));
}

/** `comprobarBarras`, avisando tras cada barra (`pasos.ts`). */
export function* pasosBarras(q: Consultas, op: OpcionesBarras = {}): Generator<Paso, Respuesta<ComprobacionBarras>> {
  const todas = (q.fisico.barras ?? []).map((b) => b.id);
  const ids = op.ids?.length ? op.ids : todas;
  const diagnosticos: Diagnostico[] = [];
  const vistos = new Set<string>();
  const barras: BarraComprobada[] = [];
  const resumen = { barras: 0, cumplen: 0, noCumplen: 0, llamadas: 0 };
  const avisar = (ds: readonly Diagnostico[]) => {
    for (const x of ds) {
      const clave = `${x.codigo}|${x.mensaje}`;
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      diagnosticos.push(x);
    }
  };
  for (const id of ids) {
    const b = q.barra(id);
    if (!b.valido) return b;
    const seccion = q.fisico.secciones.find((x) => x.id === b.valor.seccion);
    const material = seccion && q.fisico.materiales.find((m) => m.id === seccion.material);
    if (!seccion || !material) return { valido: false, diagnosticos: [{ codigo: "comprobacion/sin-seccion", severidad: "error", mensaje: `La barra ${id} no tiene la sección ${b.valor.seccion} o su material.`, ids: [id] }] };
    const base = { barra: id, seccion: seccion.id, plantas: b.valor.plantas, longitud: b.valor.longitud };
    let c: ComprobacionTramo;
    let combinaciones = 0;
    const pandeo = pandeoBarra(q, id);
    const nota = pandeo && notaPandeo(pandeo);
    if (!esAcero(material) && !esMadera(material)) {
      barras.push({ ...base, origen: "sin-comprobacion", cumple: false, aprovechamiento: null, pendientes: [{ motivo: `la barra es de ${material.id}, que no es acero ni madera: no tiene comprobación`, demandas: 0 }], combinaciones });
    } else {
      const pm = esMadera(material) ? piezaMadera(seccion, material) : null;
      const p = perfilAcero(seccion, material);
      const simple = "motivo" in p ? traccionSimple(seccion, material) : null;
      if (esMadera(material)) {
        const d = demandasBarra(q, id);
        if (!d.valido) return d;
        avisar(d.diagnosticos);
        combinaciones = d.valor.combinaciones;
        c = comprobarBarraMadera(q, id, seccion, material, b.valor.longitud, [["base", d.valor.inicio], ["centro", d.valor.centro], ["centro", d.valor.interior], ["cabeza", d.valor.fin]], op.madera, d.valor.betaUno, b.valor.soloTraccion, pandeo);
      } else if ("motivo" in p && !simple) {
        // Un perfil que no se comprueba lo dice sin mirar sus demandas
        c = comprobarBarraAcero(seccion, material, b.valor, { inicio: [], centro: [], fin: [], interior: [], betaUno: true }, undefined);
      } else {
        const d = demandasBarra(q, id);
        if (!d.valido) return d;
        if (!simple) avisar(d.diagnosticos);
        combinaciones = d.valor.combinaciones;
        c = comprobarBarraAcero(seccion, material, b.valor, d.valor, op.acero?.[id], false, pandeo);
      }
      // MD3: la flecha de las que trabajan a flexión (no la de un tirante, la de un angular suelto o la de lo que ya queda sin comprobar)
      const madera = pm && !("motivo" in pm) ? pm : null;
      if (!b.valor.soloTraccion && (madera || !("motivo" in p)) && c.filas.length) {
        const den = op.flechaActiva ?? 400;
        const f = flechasBarra(q, id, material, pandeo, b.valor.inicio.s, (x) => (madera ? flechasMadera(x, getKdef(madera.grado.type, claseServicioDe(op.madera, id)), den) : flechasAcero(x, den)));
        c.filas.push(...f.filas);
        c.pendientes.push(...f.pendientes);
        c.aprovechamiento = Math.max(c.aprovechamiento, ...f.filas.map((x) => x.aprovechamiento));
        c.cumple &&= !f.pendientes.length && f.filas.every((x) => x.estado !== "fail");
      }
      resumen.llamadas += c.llamadas;
      op.ver?.(id, c);
      let m: (typeof c.filas)[number] | undefined;
      const peso = (f: (typeof c.filas)[number]) => (f.estado === "fail" ? 1 : 0);
      for (const f of c.filas) if (!f.informativa && (!m || peso(f) > peso(m) || (peso(f) === peso(m) && f.aprovechamiento > m.aprovechamiento))) m = f;
      const fila = (f: (typeof c.filas)[number]): FilaResumen => ({
        id: f.id,
        descripcion: f.descripcion,
        articulo: f.articulo,
        aprovechamiento: finito(f.aprovechamiento),
        estado: f.estado,
        comb: f.comb,
        extremo: f.extremo,
        ...cifrasDe(f.fila),
        ...(f.s !== undefined ? { s: f.s } : {}),
        ...(f.pesimos ? { pesimos: true as const } : {}),
        ...(f.informativa ? { informativa: true as const } : {}),
      });
      barras.push({
        ...base,
        origen: esMadera(material) ? "madera" : "acero",
        ...(pm ? ("motivo" in pm ? {} : { texto: pm.texto }) : "motivo" in p ? (simple ? { texto: simple.texto } : {}) : { texto: p.texto }),
        cumple: c.cumple,
        aprovechamiento: m ? finito(m.aprovechamiento) : null,
        ...(m ? { manda: fila(m) } : {}),
        pendientes: c.pendientes,
        ...(op.filas ? { filas: c.filas.map(fila) } : {}),
        combinaciones,
        ...(nota ? { pandeo: nota } : {}),
      });
    }
    const x = barras[barras.length - 1]!;
    const e = exigenciaActiva(q, op.incendio, id);
    if (e) {
      let ri: ResultadoIncendio | undefined;
      if (esMadera(material)) {
        const di = demandasBarra(q, id, true);
        ri = di.valido ? incendioBarraMadera(id, seccion, material, b.valor.longitud, ([["inicio", di.valor.inicio], ["centro", di.valor.centro], ["centro", di.valor.interior], ["fin", di.valor.fin]] as const).flatMap(([lugar, ds]) => ds.map((y) => ({ ...y, lugar }))), op.madera, op.incendio!, e, pandeo) : sinComprobar(e, "no hay combinaciones de incendio");
      } else if (esAcero(material)) {
        const di = demandasBarra(q, id, true);
        ri = di.valido ? incendioBarraAcero(q, id, seccion, material, comprobarBarraAcero(seccion, material, b.valor, { ...di.valor, betaUno: true }, op.acero?.[id], true, pandeo), [...di.valor.inicio, ...di.valor.centro, ...di.valor.interior, ...di.valor.fin], b.valor.soloTraccion, op.acero?.[id], op.incendio!, e) : sinComprobar(e, "no hay combinaciones de incendio");
      } else ri = incendioPendiente(e, proteccionDe(op.incendio, id, "barras"), material);
      if (ri) x.incendio = ri;
    }
    resumen.barras++;
    if (x.cumple) resumen.cumplen++;
    else resumen.noCumplen++;
    yield { fase: "comprobación", hecho: barras.length, total: ids.length, pieza: id };
  }
  return { valido: true, valor: { barras, resumen }, diagnosticos };
}
