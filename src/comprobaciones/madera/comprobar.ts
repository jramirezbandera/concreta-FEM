/**
 * Fase MD (`docs/fem3d/madera.md`): comprobar un tramo de pilar, un vano de viga y una barra de madera
 * (CTE DB SE-M) y, si se les pide una resistencia al fuego, su incendio (`incendio.ts`).
 *
 *  - **Los estados límite últimos** (`seccion.ts`), con todas las combinaciones de ELU, cada una con su kmod
 *    y su γM, en todos los puntos que se miran: las secciones del tramo o de la barra y, en una viga, todas
 *    las estaciones de su diagrama. Con el sismo del programa, los signos pésimos (VS-o), con el axil hacia
 *    los dos lados.
 *  - **El pandeo (MD-d):** β = 1 entre nudos, o el escrito. En una barra a la que llegan otras, entre lo que la
 *    sujeta en cada plano, con la tabla G.1 en un par con nudillo (MD3, `../pandeoBarras.ts`).
 *  - **El vuelco (MD-e):** el borde superior de una viga, sujeto en continuo si lleva un forjado encima; si
 *    no, y el inferior, la longitud de la pieza.
 *  - **La flecha de las vigas (MD-h),** de la deformada del modelo, con la fluencia de 7.1
 *    (δdif = kdef·δ de la casi permanente) y los tres criterios del DB SE 4.3.3.1: integridad (lo que se
 *    deforma tras el peso propio), confort (sólo las cargas variables) y apariencia (la casi permanente final).
 *
 * Lo que no se comprueba queda pendiente, y la pieza no cumple. Fuera de alcance, y dicho en el informe
 * (MD-l): las uniones y la compresión perpendicular a la fibra en los apoyos.
 *
 * Puro: sin IO.
 */
import { getKdef } from "../concreta/data/timberGrades.ts";
import { makeCheckNeutral, toStatus, type CheckRow } from "../concreta/lib/calculations/types.ts";
import { dec } from "../concreta/lib/units/format.ts";
import { ternasPesimas } from "../../agente/consultas.ts";
import { conjuntoCombinaciones, type ConjuntoCombinaciones } from "../../agente/combinaciones.ts";
import type { Consultas, Respuesta } from "../../compilador/consultas.ts";
import type { Material, Seccion } from "../../compilador/fisico.ts";
import type { ComprobacionTramo, Extremo, FilaPilar, Pendiente } from "../comprobar/pilares.ts";
import { fundirTrozos } from "../comprobar/pilares.ts";
import type { ComprobacionVano, FilaViga, PendienteViga } from "../comprobar/vigas.ts";
import { SITUACIONES_ELU, type Demanda, type DemandasTramo } from "../demandas/pilares.ts";
import { vigasBajoForjado } from "../../compilador/desniveles.ts";
import { forjadoResistente, forjadoSobre } from "../demandas/vigasAcero.ts";
import { FRACCIONES_ZONAS, ZONAS, type DemandasVano, type DemandasViga, type FlechaVano, type ZonaViga } from "../demandas/vigas.ts";
import { CARAS, type CaraPieza, type TipoIncendio } from "../incendio/datos.ts";
import { exigenciaDe, type ContextoIncendio, type Exigencia, type TramoPieza } from "../incendio/exigencia.ts";
import { combinacionesIncendio, proteccionDe, sinComprobar, type ResultadoIncendio } from "../incendio/resultado.ts";
import { conFilas, filasDeIncendio, peoresFilas } from "../incendio/filas.ts";
import { incendioMadera, type DemandaIncendio } from "./incendio.ts";
import type { DatosMadera } from "./datos.ts";
import { claseServicioDe, factoresMadera, filaMadera, piezaMadera, RecogerMadera, type ContextoMadera, type PiezaMadera } from "./pieza.ts";
import { prepararSeccion, type EntradaSeccion, type SeccionPreparada } from "./seccion.ts";
import { apuntar } from "../origenFila.ts";
import { trozoEn, type PandeoBarra } from "../pandeoBarras.ts";

export const escrito = (x: number | undefined): x is number => x !== undefined && Number.isFinite(x) && x >= 0;

/** Las longitudes de una sección (mm): las de pandeo y las de vuelco. `L`, m; `lateral`, m: la de pandeo de lado, si no es L. */
export function longitudes(L: number, d: DatosMadera | undefined, lcrSup: number, lcrInf: number, lateral = L): Pick<EntradaSeccion, "Lky" | "Lkz" | "lcrSup" | "lcrInf"> {
  return { Lky: 1000 * (d?.betaY ?? 1) * L, Lkz: 1000 * (d?.betaZ ?? 1) * lateral, lcrSup: 1000 * lcrSup, lcrInf: 1000 * lcrInf };
}

/** Por qué no valen los β de una pieza, o null. */
export function motivoBetas(d: DatosMadera | undefined, betaUno: boolean): string | null {
  return !betaUno && (d?.betaY === undefined || d?.betaZ === undefined) ? "β = 1 no vale: el segundo orden global está desactivado y la estructura es traslacional (actívelo o escriba los β de la pieza)" : null;
}


// ─── Pilares y barras ───────────────────────────────────────────────────────────────────────────

type Lugar = Extremo;
type Secciones = readonly (readonly [Extremo, readonly Demanda[]])[];

function cerrar(base: Pick<ComprobacionTramo, "planta" | "plantaBase" | "seccion">, filas: FilaPilar[], pendientes: Pendiente[], llamadas: number): ComprobacionTramo {
  return {
    ...base,
    filas,
    aprovechamiento: filas.reduce((m, f) => (f.informativa ? m : Math.max(m, f.aprovechamiento)), 0),
    pendientes,
    cumple: !pendientes.length && filas.every((f) => f.estado !== "fail"),
    llamadas,
  };
}

/**
 * Las longitudes de pandeo y de vuelco de una barra en la estación s (MD3): las del trozo en que cae, entre lo
 * que la sujeta en cada plano; lo escrito manda, y su β va por toda la barra. El borde superior vuelca entre
 * lo que la sujeta de lado; el inferior, en toda su longitud (lo que llega puede no sujetarlo). En incendio no
 * se cuentan las sujeciones escritas, como en las demás piezas.
 */
function longitudesBarra(L: number, d: DatosMadera | undefined, pandeo: PandeoBarra | null | undefined, s: number, fuego = false): ReturnType<typeof longitudes> {
  const [cy, cz] = pandeo ? [trozoEn(pandeo.canto, s), trozoEn(pandeo.ancho, s)] : [null, null];
  const r = longitudes(L, d, !fuego && escrito(d?.lcrSup) ? d.lcrSup : (cz?.L ?? L), !fuego && escrito(d?.lcrInf) ? d.lcrInf : L);
  return { ...r, ...(cy && !escrito(d?.betaY) ? { Lky: 1000 * cy.L } : {}), ...(cz && !escrito(d?.betaZ) ? { Lkz: 1000 * cz.L } : {}) };
}

/** Los ELU de una pieza recta entre dos nudos (un tramo de pilar o una barra). */
function filasPieza(q: Consultas, id: string, p: PiezaMadera, L: number, secciones: Secciones, ctx: ContextoMadera | undefined, pandeo?: PandeoBarra | null): { filas: FilaPilar[]; llamadas: number } {
  const d = ctx?.piezas?.[id];
  const secs = new Map<string, SeccionPreparada>();
  const seccionEn = (s: number): SeccionPreparada => {
    const l = longitudesBarra(L, d, pandeo, s);
    const clave = `${l.Lky}|${l.Lkz}|${l.lcrSup}`;
    let r = secs.get(clave);
    if (!r) secs.set(clave, (r = prepararSeccion({ grado: p.grado, b: p.b, h: p.h, ...l })));
    return r;
  };
  const factor = factoresMadera(q, p.grado, claseServicioDe(ctx, id));
  const rec = new RecogerMadera<{ extremo: Lugar; sec: SeccionPreparada }>();
  for (const [extremo, demandas] of secciones)
    for (const x of demandas) {
      const sec = seccionEn(x.s ?? 0);
      rec.poner(sec, factor(x.comb), x, { extremo, sec });
    }
  const filas = [...rec.peores.values()]
    .sort((a, b) => a.fila - b.fila)
    .map((w): FilaPilar => {
      const fila = filaMadera(w.lugar.sec, w);
      return { id: fila.id, descripcion: fila.description, articulo: fila.article, aprovechamiento: w.u, estado: fila.status, comb: w.comb, extremo: w.lugar.extremo, ...(w.s !== undefined ? { s: w.s } : {}), ...(w.pesimos ? { pesimos: true as const } : {}), fila };
    });
  return { filas, llamadas: rec.evaluaciones };
}

const seccionesTramo = (t: DemandasTramo): Secciones => [
  ["base", t.base.demandas],
  ...(t.centro ? [["centro", t.centro.demandas] as const] : []),
  ...(t.interior ? [["centro", t.interior] as const] : []),
  ["cabeza", t.cabeza.demandas],
];

/** Comprueba un tramo de un pilar de madera. */
export function comprobarTramoMadera(q: Consultas, pilar: string, t: DemandasTramo, ctx: ContextoMadera | undefined, betaUno: boolean): ComprobacionTramo {
  if (t.trozos) return fundirTrozos(t, t.trozos.map((x) => comprobarTramoMadera(q, pilar, x, ctx, betaUno)));
  const base = { planta: t.planta, plantaBase: t.plantaBase, seccion: t.seccion.id };
  const p = piezaMadera(t.seccion, t.material);
  if ("motivo" in p) return cerrar(base, [], [{ motivo: p.motivo, demandas: 0 }], 0);
  const mal = motivoBetas(ctx?.piezas?.[pilar], betaUno);
  if (mal) return cerrar(base, [], [{ motivo: mal, demandas: 0 }], 0);
  const r = filasPieza(q, pilar, p, t.longitud, seccionesTramo(t), ctx);
  return cerrar(base, r.filas, [], r.llamadas);
}

/** Comprueba una barra de madera entre dos nudos; `secciones`, sus demandas. */
export function comprobarBarraMadera(q: Consultas, id: string, seccion: Seccion, material: Material, L: number, secciones: Secciones, ctx: ContextoMadera | undefined, betaUno: boolean, soloTraccion = false, pandeo?: PandeoBarra | null): ComprobacionTramo {
  const base = { planta: "", plantaBase: "", seccion: seccion.id };
  const p = piezaMadera(seccion, material);
  if ("motivo" in p) return cerrar(base, [], [{ motivo: p.motivo, demandas: 0 }], 0);
  const mal = soloTraccion ? null : motivoBetas(ctx?.piezas?.[id], betaUno);
  if (mal) return cerrar(base, [], [{ motivo: mal, demandas: 0 }], 0);
  // Un tirante sólo trabaja a tracción: la compresión del cálculo lineal no es suya (la avisa la revisión)
  const suyas: Secciones = soloTraccion ? secciones.map(([e, d]) => [e, d.filter((x) => x.esfuerzos[0]! > 0)] as const) : secciones;
  const r = filasPieza(q, id, p, L, suyas, ctx, pandeo);
  return cerrar(base, r.filas, [], r.llamadas);
}

/** El incendio de una pieza recta de madera (un tramo de pilar, trozo a trozo, o una barra). */
function incendioRecta(id: string, tipo: TipoIncendio, p: PiezaMadera, e: Exigencia, trozos: readonly { L: number; demandas: readonly DemandaIncendio[]; longitudes?: ReturnType<typeof longitudes> }[], ctx: ContextoMadera | undefined, inc: ContextoIncendio): ResultadoIncendio {
  const caras = inc.piezas?.[id]?.caras ?? CARAS;
  const rs = trozos.map((x) => incendioMadera(p, e, caras, proteccionDe(inc, id, tipo), x.longitudes ?? longitudes(x.L, ctx?.piezas?.[id], x.L, x.L), x.demandas));
  const r = rs.reduce((a, b) => ((b.llega ?? 0) < (a.llega ?? 0) || ((b.llega ?? 0) === (a.llega ?? 0) && (b.manda?.aprovechamiento ?? 0) > (a.manda?.aprovechamiento ?? 0)) ? b : a));
  return rs.length > 1 ? conFilas(r, peoresFilas(rs.map(filasDeIncendio))) : r;
}

/** El incendio de un tramo de pilar de madera; `t`, sus demandas en las combinaciones de incendio. */
export function incendioTramoMadera(pilar: string, t: DemandasTramo, ctx: ContextoMadera | undefined, inc: ContextoIncendio, e: Exigencia): ResultadoIncendio {
  const p = piezaMadera(t.seccion, t.material);
  if ("motivo" in p) return sinComprobar(e, p.motivo);
  const trozos = (t.trozos ?? [t]).map((x, i) => ({ L: x.longitud, demandas: seccionesTramo(x).flatMap(([lugar, d]) => d.map((y) => ({ ...y, lugar, ...(t.trozos ? { trozo: i + 1 } : {}) }))) }));
  return incendioRecta(pilar, "pilares", p, e, trozos, ctx, inc);
}

/** El incendio de una barra de madera. */
export function incendioBarraMadera(id: string, seccion: Seccion, material: Material, L: number, demandas: readonly DemandaIncendio[], ctx: ContextoMadera | undefined, inc: ContextoIncendio, e: Exigencia, pandeo?: PandeoBarra | null): ResultadoIncendio {
  const p = piezaMadera(seccion, material);
  if ("motivo" in p) return sinComprobar(e, p.motivo);
  // MD3: por trozos con las mismas longitudes de pandeo, como en los ELU
  const grupos = new Map<string, { L: number; demandas: DemandaIncendio[]; longitudes: ReturnType<typeof longitudes> }>();
  for (const x of demandas) {
    const l = longitudesBarra(L, ctx?.piezas?.[id], pandeo, x.s ?? 0, true);
    const clave = `${l.Lky}|${l.Lkz}|${l.lcrSup}`;
    const g = grupos.get(clave);
    if (g) g.demandas.push(x);
    else grupos.set(clave, { L, demandas: [x], longitudes: l });
  }
  return incendioRecta(id, "barras", p, e, grupos.size ? [...grupos.values()] : [{ L, demandas }], ctx, inc);
}

// ─── Vigas ──────────────────────────────────────────────────────────────────────────────────────

/** Recorre las estaciones de un vano con todas las combinaciones de un conjunto. */
export function recorrerVano(q: Consultas, viga: string, i: number, c: ConjuntoCombinaciones, sinAxil: boolean, cada: (zona: ZonaViga, d: { comb: string; esfuerzos: ArrayLike<number>; s: number; pesimos?: true }) => void): Respuesta<null> {
  const limpio = (e: ArrayLike<number>): ArrayLike<number> => {
    if (!sinAxil) return e;
    const r = Array.from(e);
    r[0] = 0;
    return r;
  };
  for (let k = 0; k < c.factores.length; k++) {
    const f = c.factores[k]!;
    const comb = c.nombres[k]!;
    const lineal = q.sup.esLineal(f);
    const r = q.vanoZonas(viga, i, f, FRACCIONES_ZONAS, undefined, (z, s, e, partes) => {
      if (lineal) cada(ZONAS[z]!, { comb, esfuerzos: limpio(e), s });
      else for (const x of ternasPesimas(partes())) cada(ZONAS[z]!, { comb, esfuerzos: limpio(x), s, pesimos: true });
    });
    if (!r.valido) return r;
  }
  return { valido: true, valor: null, diagnosticos: [] };
}

/** Lo que sujeta de lado los bordes de un vano, m. */
export function sujecionVano(q: Consultas, viga: string, v: Pick<DemandasVano, "desde" | "hasta">, d: DatosMadera | undefined): { lcrSup: number; lcrInf: number; forjado: boolean; forjadoResistente: boolean } {
  const L = v.hasta - v.desde;
  const forjado = forjadoSobre(q, viga, v.desde, v.hasta);
  return {
    lcrSup: escrito(d?.lcrSup) ? d.lcrSup : forjado ? 0 : L,
    lcrInf: escrito(d?.lcrInf) ? d.lcrInf : L,
    forjado,
    forjadoResistente: forjado && forjadoResistente(q, viga, v.desde, v.hasta),
  };
}

export interface OpcionesVanoMadera {
  /** El denominador de la flecha de integridad (`obra.armado.flechaActiva`; por defecto, 400). */
  flechaActiva?: number;
}

/** Flechas de confort y de apariencia admisibles, L/… (DB SE 4.3.3.1(2) y (3)). */
export const FLECHA_CONFORT = 350;
export const FLECHA_APARIENCIA = 300;

/** JU5: de qué sale una de las tres flechas (m). */
export interface OrigenFlechaMadera {
  que: "flecha-madera";
  tipo: "integridad" | "confort" | "apariencia";
  f: FlechaVano;
  kdef: number;
  valor: number;
  s: number;
  comb: string;
  denominador: number;
}

/** Las tres flechas de un vano de madera (MD-h), con la fluencia kdef. */
export function flechasMadera(f: FlechaVano, kdef: number, denominador: number): { fila: CheckRow; comb: string; s: number }[] {
  type Pico = { valor: number; s: number; comb: string };
  const nuevo = (): Pico => ({ valor: 0, s: f.s[0]!, comb: f.caracteristica[0]?.comb ?? f.cuasipermanente[0]?.comb ?? "" });
  const [integridad, confort, apariencia] = [nuevo(), nuevo(), nuevo()];
  const mirar = (p: Pico, valor: number, s: number, comb: string) => {
    if (valor > p.valor) Object.assign(p, { valor, s, comb });
  };
  for (let j = 0; j < f.s.length; j++) {
    const s = f.s[j]!;
    const [pp, g] = [f.pesoPropio?.relativa[j] ?? 0, f.permanente?.relativa[j] ?? 0];
    // La fluencia, la mayor de las casi permanentes hacia cada lado (no tiene por qué ser la de la combinación: del lado seguro)
    let [abajo, arriba] = [0, 0];
    for (const c of f.cuasipermanente) {
      const x = c.relativa[j]!;
      abajo = Math.max(abajo, kdef * x);
      arriba = Math.max(arriba, -kdef * x);
      mirar(apariencia, (1 + kdef) * Math.abs(x), s, c.comb);
    }
    for (const c of f.caracteristica) {
      const x = c.relativa[j]!;
      mirar(integridad, Math.max(x - pp + abajo, pp - x + arriba), s, c.comb);
      mirar(confort, Math.abs(x - g), s, c.comb);
    }
  }
  const fila = (id: `flecha-${OrigenFlechaMadera["tipo"]}`, description: string, p: Pico, den: number, article: string) => {
    const adm = f.luz / den;
    const u = adm > 0 ? p.valor / adm : Infinity;
    const row: CheckRow = { id, description, value: `δ = ${dec(1000 * p.valor, 1)} mm`, limit: `${f.voladizo ? "2L" : "L"}/${den} = ${dec(1000 * adm, 1)} mm`, utilization: u, status: toStatus(u), article };
    apuntar(row, { que: "flecha-madera", tipo: id.slice(7) as OrigenFlechaMadera["tipo"], f, kdef, valor: p.valor, s: p.s, comb: p.comb, denominador: den } satisfies OrigenFlechaMadera);
    return { fila: row, comb: p.comb, s: p.s };
  };
  const k = `kdef = ${dec(kdef, 2)}`;
  return [
    fila("flecha-integridad", `Flecha que daña a lo construido encima: característica ${f.pesoPropio ? "menos la del peso propio" : "sin descontar nada"}, más la fluencia (${k})`, integridad, denominador, "CTE DB SE 4.3.3.1(1) y DB SE-M 7.1"),
    fila("flecha-confort", "Flecha de confort: sólo las cargas variables de la característica", confort, FLECHA_CONFORT, "CTE DB SE 4.3.3.1(2)"),
    fila("flecha-apariencia", `Flecha de apariencia: casi permanente con la fluencia (${k})`, apariencia, FLECHA_APARIENCIA, "CTE DB SE 4.3.3.1(3) y DB SE-M 7.1"),
  ];
}

/** Comprueba un vano de una viga de madera. */
export function comprobarVanoMadera(q: Consultas, d: DemandasViga, v: DemandasVano, ctx: ContextoMadera | undefined, op: OpcionesVanoMadera = {}): ComprobacionVano {
  const filas: FilaViga[] = [];
  const pendientes: PendienteViga[] = [];
  let llamadas = 0;
  const acabar = (): ComprobacionVano => ({
    indice: v.indice,
    desde: v.desde,
    hasta: v.hasta,
    apoyos: v.apoyos,
    filas,
    aprovechamiento: filas.reduce((m, f) => Math.max(m, f.aprovechamiento), 0),
    pendientes,
    cumple: pendientes.length === 0 && filas.length > 0 && filas.every((f) => f.estado !== "fail"),
    llamadas,
  });
  const p = piezaMadera(d.seccion, d.material);
  if ("motivo" in p) {
    pendientes.push({ motivo: p.motivo });
    return acabar();
  }
  const datos = ctx?.piezas?.[d.viga];
  const servicio = claseServicioDe(ctx, d.viga);
  const L = v.hasta - v.desde;
  const su = sujecionVano(q, d.viga, v, datos);
  const lateral = Math.max(su.lcrSup, su.lcrInf);
  const sec = prepararSeccion({ grado: p.grado, b: p.b, h: p.h, ...longitudes(L, datos, su.lcrSup, su.lcrInf, lateral) });
  const factor = factoresMadera(q, p.grado, servicio);
  const elu = conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: [...SITUACIONES_ELU] });
  const rec = new RecogerMadera<ZonaViga>();
  const r = elu.valido ? recorrerVano(q, d.viga, v.indice, elu.valor, d.axilSinValor, (zona, x) => rec.poner(sec, factor(x.comb), x, zona)) : elu;
  llamadas = rec.evaluaciones;
  if (!r.valido) {
    pendientes.push({ motivo: `sus esfuerzos no se pueden leer (${r.diagnosticos.map((x) => x.mensaje).join(" ")})` });
    return acabar();
  }
  for (const w of [...rec.peores.values()].sort((a, b) => a.fila - b.fila)) {
    const fila = filaMadera(sec, w);
    filas.push({ id: fila.id, zona: w.lugar, descripcion: fila.description, articulo: fila.article, aprovechamiento: w.u, estado: fila.status, comb: w.comb, ...(w.s !== undefined ? { s: w.s } : {}), ...(w.pesimos ? { pesimos: true as const } : {}), grupo: "seccion", fila });
  }
  if (v.sinFlecha) pendientes.push({ motivo: v.sinFlecha });
  if (v.sobreCimentacion) {
    const n = makeCheckNeutral("flecha-no-aplica", `Flecha (no se comprueba): la viga va sobre la losa de cimentación ${v.sobreCimentacion}`, "NO APLICA", "CTE DB SE 4.3.3.1");
    filas.push({ id: n.id, descripcion: n.description, articulo: n.article, aprovechamiento: 0, estado: n.status, informativa: true, grupo: "seccion", fila: n });
  }
  if (v.flecha)
    for (const x of flechasMadera(v.flecha, getKdef(p.grado.type, servicio), op.flechaActiva ?? 400))
      filas.push({ id: x.fila.id, descripcion: x.fila.description, articulo: x.fila.article, aprovechamiento: x.fila.utilization, estado: x.fila.status, comb: x.comb, s: x.s, grupo: "seccion", fila: x.fila });
  return acabar();
}

/** El incendio de un vano de una viga de madera. */
export function incendioVanoMadera(q: Consultas, d: DemandasViga, v: DemandasVano, ctx: ContextoMadera | undefined, inc: ContextoIncendio, e: Exigencia): ResultadoIncendio {
  const p = piezaMadera(d.seccion, d.material);
  if ("motivo" in p) return sinComprobar(e, p.motivo);
  const cj = combinacionesIncendio(q);
  if (!cj.valido) return sinComprobar(e, `no hay combinaciones de incendio (${cj.diagnosticos.map((x) => x.mensaje).join(" ")})`);
  const demandas: DemandaIncendio[] = [];
  const r = recorrerVano(q, d.viga, v.indice, cj.valor, d.axilSinValor, (lugar, x) => demandas.push({ ...x, esfuerzos: Array.from(x.esfuerzos), lugar }));
  if (!r.valido) return sinComprobar(e, "sus esfuerzos no se pueden leer");
  const L = v.hasta - v.desde;
  const datos = ctx?.piezas?.[d.viga];
  const su = sujecionVano(q, d.viga, v, datos);
  // Con las viguetas de madera apoyadas encima, el fuego llega también a la cara de arriba, entre ellas
  const caras: readonly CaraPieza[] = inc.piezas?.[d.viga]?.caras ?? (su.forjado && !(vigasBajoForjado(q.fisico).has(d.viga) && !su.forjadoResistente) ? CARAS.filter((c) => c !== "superior") : CARAS);
  return incendioMadera(p, e, caras, proteccionDe(inc, d.viga, "vigas"), longitudes(L, datos, su.forjadoResistente ? 0 : L, L), demandas);
}

/** Lo de la madera y el incendio de un proyecto (`obra` y `armado`), como opciones de las comprobaciones de pilares, vigas y barras. */
export function contextosDe(obra: { madera?: ContextoMadera["obra"]; incendio?: ContextoIncendio["obra"] } | undefined, armado: { madera?: ContextoMadera["piezas"]; incendio?: ContextoIncendio["piezas"] } | undefined): { madera?: ContextoMadera; incendio?: ContextoIncendio } {
  const de = <O, P>(o: O | undefined, p: P | undefined) => ({ ...(o ? { obra: o } : {}), ...(p ? { piezas: p } : {}) });
  return { ...(obra?.madera || armado?.madera ? { madera: de(obra?.madera, armado?.madera) } : {}), ...(obra?.incendio || armado?.incendio ? { incendio: de(obra?.incendio, armado?.incendio) } : {}) };
}

/** La exigencia de una pieza que lleve alguna R (mayor que 0); null si no se le pide nada. */
export function exigenciaActiva(q: Consultas, inc: ContextoIncendio | undefined, pieza: string, tramo?: TramoPieza): Exigencia | null {
  const e = exigenciaDe(q.fisico, inc, pieza, tramo);
  return e && e.resistencia > 0 ? e : null;
}
