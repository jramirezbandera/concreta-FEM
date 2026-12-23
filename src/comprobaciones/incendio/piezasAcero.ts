/**
 * Fase IN3 (`docs/fem3d/incendio.md` §9): el incendio de un tramo de pilar, un vano de viga y una barra de
 * acero: lo cargados que están (μfi) y si la tabla D.1 vale para ellos (`acero.ts` hace el resto).
 *
 *  - **El μfi** = Efi,d / Rfi,d,0 (SI 6, 6.1): el mayor aprovechamiento de las mismas comprobaciones de
 *    resistencia y de estabilidad que en frío (`comprobar/pilaresAcero.ts`, `comprobar/vigasAcero.ts`), con las
 *    combinaciones de incendio, entre el γM del acero, que en incendio es 1 (SI 6 §6(4)). La flecha y la
 *    esbeltez límite no cuentan.
 *  - **Las vigas** tienen que estar arriostradas de lado (D.2.1(1)): por un forjado encima que no sea de
 *    madera, por ser un perfil cerrado o con la distancia entre arriostramientos escrita. El vuelco que quede
 *    entra en el μfi.
 *  - **Los pilares y las barras comprimidas** van por la tabla en una estructura arriostrada, con un sector por
 *    planta y una longitud de pandeo de al menos 0,7 veces la altura (D.2.2.1(2)). Arriostrada se toma aquí por
 *    intraslacional: γz ≤ 1,10 en las dos direcciones. Lo del sector lo dice el proyecto
 *    (`obra.incendio.sectorPorPlanta`), salvo en un edificio de una planta.
 *  - **Los tirantes,** por la tabla sin más condiciones.
 *
 * Lo que no cumple esas condiciones sale «sin comprobar», con su motivo: le haría falta el método general.
 *
 * Puro: sin IO.
 */
import type { Consultas } from "../../compilador/consultas.ts";
import type { Material, ModeloFisico, Seccion } from "../../compilador/fisico.ts";
import { GAMMA_TRASLACIONAL } from "../../compilador/segundoOrden.ts";
import { dec } from "../concreta/lib/units/format.ts";
import { GAMMA_M0, perfilAcero, type DatosAcero } from "../acero/perfil.ts";
import { comprobarTramoAcero } from "../comprobar/pilaresAcero.ts";
import type { ComprobacionTramo } from "../comprobar/pilares.ts";
import { comprobarVanoAcero } from "../comprobar/vigasAcero.ts";
import { RecogerInteraccion } from "../demandas/interaccion.ts";
import { demandasPilarIncendio, type Demanda, type DemandasTramo } from "../demandas/pilares.ts";
import { FRACCIONES_ZONAS, ZONAS, type DemandasVano, type DemandasViga, type DemandasZona, type ExtremoViga, type ZonaViga } from "../demandas/vigas.ts";
import { forjadoResistente, vuelcoVano } from "../demandas/vigasAcero.ts";
import { recorrerVano } from "../madera/comprobar.ts";
import { incendioAcero, type CargaAcero } from "./acero.ts";
import { CARAS, type CaraPieza } from "./datos.ts";
import type { ContextoIncendio, Exigencia } from "./exigencia.ts";
import { combinacionesIncendio, porEnsayo, proteccionDe, sinComprobar, type ResultadoIncendio } from "./resultado.ts";

/** La menor longitud de pandeo con la que un pilar va por la tabla, en veces su altura (D.2.2.1(2)). */
const BETA_MINIMO = 0.7;
/** Compresión, en fracción de la que agota la sección, por debajo de la cual una barra es un tirante. */
const COMPRESION_MINIMA = 0.01;

/** Lo que no entra en el μfi: la esbeltez límite (también la de una viga con axil) y las flechas. */
const FUERA = new Set(["sy", "sz", "axil/sy", "axil/sz", "flecha-total", "flecha-activa"]);

interface FilaComprobada {
  id: string;
  descripcion: string;
  aprovechamiento: number;
  informativa?: true;
  comb?: string;
  s?: number;
}

/** El μfi de unas filas comprobadas con las combinaciones de incendio. */
function cargaDe(filas: readonly FilaComprobada[]): CargaAcero & { id?: string } {
  let m: FilaComprobada | undefined;
  for (const f of filas) if (!f.informativa && !FUERA.has(f.id) && (!m || f.aprovechamiento > m.aprovechamiento)) m = f;
  if (!m) return { mufi: 0 };
  // «Vuelco del ala inferior  Mb,Rd (…)», «Flexión Mc,Rd (…)»: el nombre de la comprobación, sin sus símbolos
  const nombre = m.descripcion.split(/ {2,}|\(/)[0]!.replace(/\s+[A-Z]\w*,Rd\s*$/, "").trim();
  return { mufi: m.aprovechamiento / GAMMA_M0, id: m.id, descripcion: `${nombre[0]!.toLowerCase()}${nombre.slice(1)}`, ...(m.comb ? { comb: m.comb } : {}), ...(m.s !== undefined ? { s: m.s } : {}) };
}

/** ¿Tiene el edificio un solo forjado, sin contar la cimentación ni los escalones? Entonces cada sector es de una planta. */
export const unaPlanta = (m: ModeloFisico): boolean => m.plantas.slice(0, -1).filter((p) => p.tipo !== "escalon").length <= 1;

const TRASLACIONAL = new WeakMap<Consultas, string | null>();
/** Por qué la estructura no se puede tomar por arriostrada, o null. */
function noArriostrada(q: Consultas): string | null {
  const hecho = TRASLACIONAL.get(q);
  if (hecho !== undefined) return hecho;
  const so = q.segundoOrden({ situaciones: ["ELU-PT"] });
  const peor = so.valido ? so.valor.maximos.reduce<number>((a, x) => Math.max(a, x.coeficiente ?? Infinity), 0) : 0;
  const r =
    !so.valido || !so.valor.maximos.length || so.valor.sinMomento.length
      ? "no se sabe si la estructura está arriostrada (sin viento ni imperfección con que medirlo)"
      : peor > GAMMA_TRASLACIONAL
        ? `la estructura es traslacional (${Number.isFinite(peor) ? `γz = ${dec(peor, 2)}` : "inestable"})`
        : null;
  TRASLACIONAL.set(q, r);
  return r;
}

/** Las condiciones de la tabla D.1 para una pieza comprimida (D.2.2.1(2)): por qué no se cumplen, o null. */
function condicionesSoporte(q: Consultas, datos: DatosAcero | undefined): string | null {
  const mal = noArriostrada(q);
  if (mal) return `${mal}, y la tabla D.1 es para pilares de estructuras arriostradas: hace falta un sistema ensayado o el método general (D.2.2.1(3))`;
  const beta = Math.min(datos?.betaY ?? 1, datos?.betaZ ?? 1);
  if (beta < BETA_MINIMO) return `su longitud de pandeo es ${dec(beta, 2)} veces su altura, y la tabla D.1 pide al menos ${dec(BETA_MINIMO, 1)}`;
  return null;
}

/** Con el sector sin decir, lo que saldría si fuera de una planta. */
function conSector(q: Consultas, inc: ContextoIncendio, e: Exigencia, r: ResultadoIncendio): ResultadoIncendio {
  if (unaPlanta(q.fisico) || inc.obra?.sectorPorPlanta || r.estado === "sin-comprobar") return r;
  const x = sinComprobar(e, `${inc.obra?.sectorPorPlanta === false ? "hay sectores de incendio de más de una planta" : "falta decir si cada sector de incendio ocupa una sola planta (Datos de la obra, Incendio)"}, que es lo que pide la tabla D.1 en un pilar. Si lo fuera: ${r.texto}`);
  return { ...x, ...(r.acero ? { acero: r.acero } : {}), ...(r.proteccion ? { proteccion: r.proteccion } : {}), ...(r.avisos ? { avisos: r.avisos } : {}) };
}

const pendienteDe = (c: { pendientes: readonly { motivo: string }[] }) => c.pendientes[0]?.motivo;

// ─── Pilares ────────────────────────────────────────────────────────────────────────────────────

/** El incendio del tramo `k` de un pilar de acero. */
export function incendioTramoAcero(q: Consultas, pilar: string, t: DemandasTramo, k: number, datos: DatosAcero | undefined, inc: ContextoIncendio, e: Exigencia): ResultadoIncendio {
  const prot = proteccionDe(inc, pilar, "pilares");
  if (prot?.tipo === "ensayo") return porEnsayo(e, prot);
  const mal = condicionesSoporte(q, datos);
  if (mal) return sinComprobar(e, mal);
  const di = demandasPilarIncendio(q, pilar);
  const ti = di.valido ? di.valor.tramos[k] : undefined;
  if (!ti) return sinComprobar(e, "no hay combinaciones de incendio");
  // En incendio no hay sismo: lo que le falte de él no cuenta aquí
  const sinMarca = ({ sinSismo: _, trozos, ...x }: DemandasTramo): DemandasTramo => ({ ...x, ...(trozos ? { trozos: trozos.map(sinMarca) } : {}) });
  const c = comprobarTramoAcero(sinMarca(ti), datos, true);
  const p = pendienteDe(c);
  if (p) return sinComprobar(e, p);
  return conSector(q, inc, e, incendioAcero(t.seccion, e, inc.piezas?.[pilar]?.caras ?? CARAS, prot, cargaDe(c.filas)));
}

// ─── Barras ─────────────────────────────────────────────────────────────────────────────────────

/** El incendio de una barra de acero; `c`, sus comprobaciones con las combinaciones de incendio, y `demandas`, sus esfuerzos en ellas. */
export function incendioBarraAcero(q: Consultas, id: string, seccion: Seccion, material: Material, c: ComprobacionTramo, demandas: readonly Demanda[], soloTraccion: boolean, datos: DatosAcero | undefined, inc: ContextoIncendio, e: Exigencia): ResultadoIncendio {
  const prot = proteccionDe(inc, id, "barras");
  if (prot?.tipo === "ensayo") return porEnsayo(e, prot);
  const carga = cargaDe(c.filas);
  const caras = inc.piezas?.[id]?.caras ?? CARAS;
  const p = perfilAcero(seccion, material);
  const NRk = "motivo" in p ? 0 : (100 * p.seccion.A * (p.grado === "S275" ? 275 : 355)) / 1000;
  const comprimida = !soloTraccion && demandas.some((d) => -d.esfuerzos[0]! > COMPRESION_MINIMA * NRk && NRk > 0);
  if (comprimida) {
    const mal = condicionesSoporte(q, datos);
    if (mal) return sinComprobar(e, mal);
  }
  const pend = pendienteDe(c);
  if (pend) return sinComprobar(e, pend);
  // Una barra que trabaja como viga (manda su vuelco) no está arriostrada de lado
  if (carga.id === "LTB") return sinComprobar(e, "trabaja a flexión y manda su vuelco: la tabla D.1 es para vigas arriostradas de lado (D.2.1(1))");
  const r = incendioAcero(seccion, e, caras, prot, carga);
  return comprimida ? conSector(q, inc, e, r) : r;
}

// ─── Vigas ──────────────────────────────────────────────────────────────────────────────────────

/** Las demandas de un vano con las combinaciones de incendio: sólo lo que miran las comprobaciones del acero. null si no se pueden leer. */
function demandasVanoIncendio(q: Consultas, d: DemandasViga, v: DemandasVano): DemandasVano | null {
  const cj = combinacionesIncendio(q);
  if (!cj.valido) return null;
  const nulo = (): ExtremoViga => ({ valor: 0, s: v.desde, comb: "", esfuerzos: [0, 0, 0, 0, 0, 0] });
  const recoger = new Map<ZonaViga, { inter: RecogerInteraccion; torsion: ExtremoViga }>(ZONAS.map((z) => [z, { inter: new RecogerInteraccion(true, d.axilSinValor), torsion: nulo() }]));
  const r = recorrerVano(q, d.viga, v.indice, cj.valor, d.axilSinValor, (zona, x) => {
    const y = recoger.get(zona)!;
    y.inter.punto(x.s, x.comb, x.esfuerzos, null);
    const T = Math.abs(x.esfuerzos[3]!);
    if (T > y.torsion.valor) y.torsion = { valor: T, s: x.s, comb: x.comb, esfuerzos: Array.from(x.esfuerzos) };
  });
  if (!r.valido) return null;
  const L = v.hasta - v.desde;
  let a = 0;
  const zonas = ZONAS.map((zona, i): DemandasZona => {
    const b = FRACCIONES_ZONAS[i] ?? 1;
    const y = recoger.get(zona)!;
    const z: DemandasZona = { zona, desde: v.desde + a * L, hasta: v.desde + b * L, positivo: nulo(), negativo: nulo(), cortante: nulo(), torsion: y.torsion, cpPositivo: null, cpNegativo: null, interaccion: y.inter.valor() };
    a = b;
    return z;
  });
  const { sinFlecha: _s, sismo: _x, ...resto } = v;
  return { ...resto, zonas, flecha: null, empotramiento: [null, null] };
}

/** El incendio de un vano de una viga de acero. undefined: va sobre una losa de cimentación y no hay fuego debajo. */
export function incendioVanoAcero(q: Consultas, d: DemandasViga, v: DemandasVano, datos: DatosAcero | undefined, inc: ContextoIncendio, e: Exigencia): ResultadoIncendio | undefined {
  if (v.sobreCimentacion) return undefined;
  const prot = proteccionDe(inc, d.viga, "vigas");
  if (prot?.tipo === "ensayo") return porEnsayo(e, prot);
  const vu = vuelcoVano(q, d.viga, v, datos, true);
  const fuego = demandasVanoIncendio(q, d, v);
  if (!vu.valido || !fuego) return sinComprobar(e, "no hay combinaciones de incendio");
  const c = comprobarVanoAcero(d, fuego, vu.valor, datos);
  const p = pendienteDe(c);
  if (p) return sinComprobar(e, p);
  if (vu.valor.lcrSup > 0 && vu.valor.origenSup === "luz" && c.filas.some((f) => f.id === "vuelco-sup" && !f.informativa))
    return sinComprobar(e, "nada la sujeta de lado en incendio (un forjado encima que no sea de madera) y la tabla D.1 es para vigas arriostradas (D.2.1(1)): escriba cada cuánto está arriostrada el ala superior, o use un sistema ensayado");
  const caras: readonly CaraPieza[] = inc.piezas?.[d.viga]?.caras ?? (forjadoResistente(q, d.viga, v.desde, v.hasta) ? CARAS.filter((x) => x !== "superior") : CARAS);
  return incendioAcero(d.seccion, e, caras, prot, cargaDe(c.filas));
}
