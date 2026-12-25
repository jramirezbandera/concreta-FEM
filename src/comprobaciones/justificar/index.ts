/**
 * Fase JU (`docs/fem3d/justificacion.md`): la justificación de una comprobación, al pedirla. De dónde sale lo
 * que se solicita y el desarrollo hasta el aprovechamiento, con un fichero por tipo de pieza (`vigas.ts`, `muros.ts`…).
 * Quien comprueba apunta con qué ha sacado cada fila (`../origenFila.ts`). Una fila sin desarrollo lo dice (`sinDesarrollo`).
 *
 * Si algo no da el número de la comprobación, `justificacion/no-cuadra` y nada más.
 */
import type { Consultas, Respuesta } from "../../compilador/consultas.ts";
import { conjuntoCombinaciones } from "../../agente/combinaciones.ts";
import { woodArmerPesimo } from "../../dimensionado/woodArmer.ts";
import { armadoLosa } from "../comprobar/losas.ts";
import { demandasLosa } from "../demandas/losas.ts";
import type { Material, Muro } from "../../compilador/fisico.ts";
import { comprobarBarras } from "../barras.ts";
import type { Extremo } from "../comprobar/pilares.ts";
import { armadoChapa, comprobarChapa, type FilaChapa } from "../comprobar/chapas.ts";
import { armadoViguetas, comprobarViguetasHormigon, type FilaViguetaHormigon } from "../comprobar/viguetas.ts";
import { demandasChapa } from "../demandas/chapas.ts";
import { demandasViguetas } from "../demandas/viguetas.ts";
import { comprobarViguetas, panosDeViguetas, viguetasDe, type OpcionesViguetas, type VivaVigueta } from "../viguetas.ts";
import { desarrolloChapa, desarrolloViguetas, type DesarrolloPano } from "./viguetas.ts";
import { pandeoBarra } from "../pandeoBarras.ts";
import { desarrolloOrigen, desglosarFlecha, filaViva, igualUso, justificarOrigen, type DeDonde, type FilaViva } from "./origen.ts";
import { desarrolloLosa, type LeerEstacion } from "./losas.ts";
import { desarrolloMuro, type LeerFranja } from "./muros.ts";
import { desarrolloFabrica } from "./fabrica.ts";
import { comprobarFabrica } from "../fabrica/comprobar.ts";
import type { ContextoFabrica, FabricaObra } from "../fabrica/datos.ts";
import { esFabrica } from "../../compilador/fabrica.ts";
import { armadoMuroObra, comprobarMuro, type ArmadoMuroObra, type FilaMuro } from "../comprobar/muros.ts";
import { comoPantalla, demandasMuro, type DemandasMuro } from "../demandas/muros.ts";
import type { ArmadoMuro } from "../armadoMuros.ts";
import { armadoPilar, armadoViga, type ArmadoEscalera, type ArmadoForjado, type ArmadoTramoPilar, type ArmadoVanoViga, type ArmaduraPunzonamiento, type DatosArmado, type PlacaPunzonamiento, type Zapata } from "../armado.ts";
import { comprobarTramo } from "../comprobar/pilares.ts";
import { comprobarVano } from "../comprobar/vigas.ts";
import { demandasPilar } from "../demandas/pilares.ts";
import { demandasViga, flechaDeVano } from "../demandas/vigas.ts";
import { AGOTAMIENTO as AGOTAMIENTO_PILARES, comprobarPilares } from "../pilares.ts";
import { comprobarVigas, type OpcionesVigas } from "../vigas.ts";
import { unionPunzonamiento } from "../punzonamiento.ts";
import { comprobarZapatas, type ConQueZapata, type OpcionesZapatas } from "../zapatas.ts";
import type { ObraProyecto } from "../../agente/obra.ts";
import { desarrolloZapata } from "./zapatas.ts";
import type { ArmadoProyecto } from "../../agente/armaduraBase.ts";
import { comprobarEncepados } from "../encepados.ts";
import type { VistaEncepado } from "../encepadosCorridos.ts";
import { desarrolloEncepado } from "./encepados.ts";
import { comprobarEscaleras } from "../escaleras.ts";
import { desarrolloEscalera, porCasoEscalera } from "./escaleras.ts";
import { desarrolloCorrida } from "./corridas.ts";
import { desarrolloCombinada } from "./combinadas.ts";
import { desarrolloVigaCimentacion } from "./vigasCimentacion.ts";
import type { CombinadaCompleta } from "../combinadas.ts";
import type { DatosZapata, FilaZapata } from "../comprobar/zapatas.ts";
import type { Combinacion } from "../../combinaciones/generador.ts";
import { NoCuadra, type BloqueJustificacion } from "./desarrollo.ts";
import { desarrolloPilar } from "./pilares.ts";
import { desarrolloPunzonamiento, solicitacionPunzonamiento } from "./punzonamiento.ts";
import { combinacionDe, desglosar, solicitacionPieza, type Solicitacion } from "./solicitacion.ts";
import { columnasDeFila, demandaDeFila, desarrolloViga } from "./vigas.ts";

export type { BloqueJustificacion, DibujoAgotamiento, DibujoSeccion, PasoJustificacion, TablaJustificacion } from "./desarrollo.ts";
export type { HipotesisSolicitacion, Solicitacion } from "./solicitacion.ts";

/** La fila que se justifica, como sale en la ficha. */
export interface FilaJustificada {
  id: string;
  aprovechamiento: number | null;
  comb?: string;
  s?: number;
  lugar?: string;
}

export interface Justificacion {
  solicitacion?: Solicitacion;
  bloques: BloqueJustificacion[];
  /** Qué es lo que limita la resistencia, en palabras. */
  limita?: string;
  /** El desarrollo de esta comprobación no está hecho todavía. */
  sinDesarrollo?: true;
}

const metros = (s: number) => `s = ${s.toFixed(2).replace(".", ",")} m`;

export function conError(f: () => Justificacion | null): Respuesta<Justificacion> {
  try {
    return { valido: true, valor: f() ?? { bloques: [], sinDesarrollo: true }, diagnosticos: [] };
  } catch (e) {
    if (!(e instanceof NoCuadra)) throw e;
    return { valido: false, diagnosticos: [{ codigo: "justificacion/no-cuadra", severidad: "error", mensaje: `El desarrollo de esta comprobación no llega a su resultado y no se enseña (${e.message}). El aprovechamiento de la tabla es el de la comprobación; avise de este fallo.` }] };
  }
}

/** Lo de acero y de madera con lo que se comprueban las piezas del proyecto. */
export type ContextoPiezas = Pick<OpcionesVigas, "acero" | "madera">;

/** La de una fila de un vano de una viga de hormigón (`armado`: el del vano). */
export function justificarViga(q: Consultas, viga: string, vano: number, fila: FilaJustificada, armado: ArmadoVanoViga, datos: DatosArmado | undefined): Respuesta<Justificacion> {
  const dv = demandasViga(q, viga);
  if (!dv.valido) return dv;
  const v = dv.valor.vanos.find((x) => x.indice === vano);
  if (!v) return { valido: true, valor: { bloques: [], sinDesarrollo: true }, diagnosticos: [] };
  return conError(() => {
    const a = armadoViga(armado, datos);
    const f = comprobarVano(dv.valor, v, a).filas.find((x) => x.id === fila.id);
    if (!f) throw new NoCuadra(`la comprobación ya no da la fila ${fila.id}`);
    if (Number.isFinite(f.aprovechamiento) && f.aprovechamiento !== fila.aprovechamiento) throw new NoCuadra(`al repetir la comprobación sale ${f.aprovechamiento} y la tabla tiene ${fila.aprovechamiento}`);
    let solicitacion: Solicitacion | undefined;
    if (/^flecha-(total|activa)$/.test(fila.id) && fila.comb !== undefined && fila.s !== undefined) solicitacion = desgloseFlecha(q, viga, vano, fila.comb, fila.s) ?? undefined;
    else {
      const x = demandaDeFila(v, f);
      const columnas = x ? columnasDeFila(x.que, dv.valor.axilSinValor) : [];
      if (x?.punto && columnas.length) solicitacion = solicitacionPieza(q, viga, x.punto.comb, x.punto.s, columnas, x.punto.esfuerzos, metros(x.punto.s));
    }
    const r = desarrolloViga(dv.valor, v, a, f);
    if (!r) return { ...(solicitacion ? { solicitacion } : {}), bloques: [], sinDesarrollo: true };
    if (r.u !== null && !igualUso(r.u, Number.isFinite(f.aprovechamiento) ? f.aprovechamiento : null)) throw new NoCuadra(`el desarrollo da ${r.u} y la comprobación, ${f.aprovechamiento}`);
    return { ...(solicitacion ? { solicitacion } : {}), bloques: r.d.bloques, ...(r.limita ? { limita: r.limita } : {}) };
  });
}

/** La de una fila de un vano de una viga de acero o de madera. */
export function justificarVigaPerfil(q: Consultas, viga: string, vano: number, fila: FilaJustificada, datos: DatosArmado | undefined, ctx: ContextoPiezas): Respuesta<Justificacion> {
  let [filas, material]: [readonly FilaViva[], Material | undefined] = [[], undefined];
  const r = comprobarVigas(q, undefined, datos, { ...ctx, ids: [viga], ver: (_, i, c, d) => i === vano && ([filas, material] = [c.filas, d.material]) });
  if (!r.valido) return r;
  return conError(() => {
    const f = filaViva(filas, fila);
    const vq = q.viga(viga);
    return justificarOrigen(q, viga, f, f.s === undefined || !vq.valido ? null : { s: f.s, donde: metros(f.s), flecha: (casos) => flechaDeVano(q, viga, vq.valor.vanos[vano]!, material!, casos, casos).flecha });
  });
}

const DE_BARRA = { base: "inicio", centro: "centro", cabeza: "fin" } as const;

/** La de una fila de una barra entre dos nudos. */
export function justificarBarra(q: Consultas, barra: string, fila: FilaJustificada, datos: DatosArmado | undefined, ctx: ContextoPiezas): Respuesta<Justificacion> {
  let filas: readonly (FilaViva & { extremo: Extremo })[] = [];
  const r = comprobarBarras(q, { ...ctx, ids: [barra], ...(datos?.flechaActiva !== undefined ? { flechaActiva: datos.flechaActiva } : {}), ver: (_, c) => (filas = c.filas) });
  if (!r.valido) return r;
  const b = q.barra(barra);
  if (!b.valido) return b;
  return conError(() => {
    const f = filaViva(filas, fila, (x) => !fila.lugar || DE_BARRA[x.extremo] === fila.lugar);
    const extremo = DE_BARRA[f.extremo];
    const s = f.s !== undefined ? b.valor.inicio.s + f.s : b.valor[extremo].s;
    const donde = f.s !== undefined ? `a ${f.s.toFixed(2).replace(".", ",")} m de su inicio` : extremo === "centro" ? "en el centro" : `en el ${extremo}`;
    const seccion = q.fisico.secciones.find((x) => x.id === b.valor.seccion)!;
    const material = q.fisico.materiales.find((x) => x.id === seccion.material)!;
    const flecha: DeDonde["flecha"] = (casos, de) => {
      const p = pandeoBarra(q, barra);
      const v = p?.vanos.find((x) => Math.abs(x.desde - de.s[0]!) < 1e-9);
      return p && v ? flechaDeVano(q, barra, v as unknown as Parameters<typeof flechaDeVano>[2], material, casos, casos, p.vertical).flecha : null;
    };
    return justificarOrigen(q, barra, f, { s, donde, flecha });
  });
}

/** La flecha elástica de cada hipótesis en la estación de la fila, mm. */
function desgloseFlecha(q: Consultas, viga: string, vano: number, comb: string, s: number): Solicitacion | null {
  const [dv, vq] = [demandasViga(q, viga), q.viga(viga)];
  const f = dv.valido ? dv.valor.vanos.find((x) => x.indice === vano)?.flecha : undefined;
  if (!dv.valido || !vq.valido || !f) return null;
  return desglosarFlecha(q, comb, s, f, (casos) => flechaDeVano(q, viga, vq.valor.vanos[vano]!, dv.valor.material, casos, casos).flecha, metros(s), true);
}

const COLUMNAS_PILAR = (id: string): number[] => (/^torsion/.test(id) ? [0, 1, 2, 3, 4, 5] : /^(cortante|biela)/.test(id) ? [0, 1, 2] : /^(traccion|nd-max|NRd|as-min-mech)/.test(id) ? [0] : [0, 4, 5]);

/** La de una fila de un tramo de pilar (`armado`: el del tramo, si es de hormigón). */
export function justificarPilar(q: Consultas, pilar: string, planta: string, fila: FilaJustificada & { extremo?: string; trozo?: number }, armado: ArmadoTramoPilar | undefined, datos: DatosArmado | undefined, ctx: ContextoPiezas = {}): Respuesta<Justificacion> {
  const [d, t] = [demandasPilar(q, pilar), q.pilar(pilar)];
  if (!d.valido) return d;
  if (!t.valido) return t;
  // De acero o de madera: lo que ha dado su comprobación
  let ligeras: readonly (FilaViva & { extremo: Extremo; trozo?: number })[] | undefined;
  if (!armado) {
    const c = comprobarPilares(q, undefined, datos, { ...ctx, ids: [pilar], ver: (_, p, x) => p === planta && (ligeras = x.filas) });
    if (!c.valido) return c;
  }
  return conError(() => {
    let [dt, tq] = [d.valor.tramos.find((x) => x.planta === planta), t.valor.find((x) => x.planta === planta) as Pick<(typeof t.valor)[number], "base" | "centro" | "cabeza"> | undefined];
    if (fila.trozo && dt?.trozos) {
      const suyos = t.valor.find((x) => x.planta === planta)?.trozos;
      [dt, tq] = [dt.trozos[fila.trozo - 1], suyos?.[fila.trozo - 1]];
    }
    if (!dt || !tq) return null;
    const a = armado && armadoPilar(armado, datos);
    let r: ReturnType<typeof desarrolloPilar> = null;
    if (a) {
      const f = comprobarTramo(dt, a, d.valor.betaUno).filas.find((x) => x.id === fila.id);
      if (!f) throw new NoCuadra(`la comprobación ya no da la fila ${fila.id}`);
      if (!igualUso(f.aprovechamiento, fila.aprovechamiento)) throw new NoCuadra(`al repetir la comprobación sale ${f.aprovechamiento} y la tabla tiene ${fila.aprovechamiento}`);
      r = desarrolloPilar(dt, a, f);
    }
    const l = ligeras && desarrolloOrigen(filaViva(ligeras, fila, (x) => x.extremo === fila.extremo && x.trozo === fila.trozo));
    const hecho = r ?? l;
    const resto = hecho ? { bloques: hecho.d.bloques, ...(hecho.limita ? { limita: hecho.limita } : {}) } : { bloques: [], sinDesarrollo: true as const };
    // Las reglas de armado no salen de unos esfuerzos
    if (fila.comb === undefined || (ligeras ? !l?.de : !(AGOTAMIENTO_PILARES.test(fila.id) || fila.id === "as-min-mech"))) return resto;
    const columnas = l?.de ? l.de.columnas : COLUMNAS_PILAR(fila.id);
    const demanda = l?.de ?? r?.demanda;
    if (fila.s !== undefined) {
      const x = demanda ?? dt.interior?.find((y) => y.comb === fila.comb && y.s === fila.s);
      return x ? { solicitacion: solicitacionPieza(q, pilar, fila.comb, tq.base.s + fila.s, columnas, x.esfuerzos, `a ${fila.s.toFixed(2).replace(".", ",")} m de su base`), ...resto } : resto;
    }
    const extremo = fila.extremo as "base" | "centro" | "cabeza";
    const [x, c] = [demanda ?? dt[extremo]?.demandas.find((y) => y.comb === fila.comb), combinacionDe(q, fila.comb)];
    if (!x || !c || !tq[extremo]) return resto;
    const porCaso = tq[extremo].esfuerzos;
    return { solicitacion: desglosar(q, c, columnas, extremo === "centro" ? "a media altura" : `en la ${extremo}`, (uno) => q.combinar(porCaso, 6, uno), x.esfuerzos), ...resto };
  });
}

/** La de una fila del punzonamiento de una unión (`pilar`, o la punta de un muro), con el armado de la losa y el suyo. */
export function justificarPunzonamiento(q: Consultas, pilar: string, planta: string, fila: FilaJustificada, forjados: Record<string, ArmadoForjado> | undefined, armadura: ArmaduraPunzonamiento | undefined, placa: PlacaPunzonamiento | undefined, datos: DatosArmado | undefined): Respuesta<Justificacion> {
  const x = unionPunzonamiento(q, pilar, planta, forjados, armadura, placa, datos);
  if (!x.valido) return x;
  const { valor } = x;
  if (!valor) return { valido: true, valor: { bloques: [], sinDesarrollo: true }, diagnosticos: [] };
  return conError(() => {
    const r = desarrolloPunzonamiento(valor.demanda, valor.armado, fila.id);
    if (!r) return null;
    if (!igualUso(r.fila.aprovechamiento, fila.aprovechamiento)) throw new NoCuadra(`al repetir la comprobación sale ${r.fila.aprovechamiento} y la tabla tiene ${fila.aprovechamiento}`);
    if (!igualUso(r.u, fila.aprovechamiento)) throw new NoCuadra(`el desarrollo da ${r.u} y la comprobación, ${fila.aprovechamiento}`);
    const solicitacion = solicitacionPunzonamiento(q, valor.demanda, r);
    return { ...(solicitacion ? { solicitacion } : {}), bloques: r.d.bloques, ...(r.limita ? { limita: r.limita } : {}) };
  });
}

/** La de una fila de las viguetas o de la chapa de un paño (`armado`: el suyo, si es de hormigón o de chapa). */
export function justificarPano(q: Consultas, pano: string, fila: FilaJustificada, op: Omit<OpcionesViguetas, "ids" | "filas" | "ver">): Respuesta<Justificacion> {
  const x = panosDeViguetas(q.fisico).find((y) => y.pano.id === pano);
  const nada: Respuesta<Justificacion> = { valido: true, valor: { bloques: [], sinDesarrollo: true }, diagnosticos: [] };
  if (!x) return nada;
  const { material, seccion } = x;
  /** Dónde está una vigueta y cómo se vuelve a leer su flecha. */
  const lugar = (vigueta: string | undefined, vano: number, s: number | undefined): DeDonde | null => {
    const v = vigueta ? q.viga(vigueta) : null;
    return s === undefined || !v?.valido ? null : { s, donde: `en ${vigueta}, ${metros(s)}`, flecha: (casos) => flechaDeVano(q, vigueta!, v.valor.vanos[vano]!, material, casos, casos).flecha };
  };
  if (!x.pano.chapa && material.tipo !== "hormigon") {
    let filas: readonly VivaVigueta[] = [];
    const r = comprobarViguetas(q, { ...op, ids: [pano], ver: (_, fs) => (filas = fs) });
    if (!r.valido) return r;
    return conError(() => {
      const f = filaViva(filas, fila);
      return justificarOrigen(q, f.vigueta, f, lugar(f.vigueta, f.vano, f.s));
    });
  }
  const ids = viguetasDe(q, pano);
  return conError(() => {
    let r: DesarrolloPano | null;
    let f: FilaChapa | FilaViguetaHormigon;
    if (x.pano.chapa) {
      const [d, suyo] = [demandasChapa(q, x.pano, ids, seccion, material), op.chapas?.[pano]];
      if ("motivo" in d || !d.valido || !suyo) return null;
      const a = armadoChapa(suyo, op.datos);
      f = filaViva(comprobarChapa(d.valor, a).filas.map((y) => ({ ...y, ...(y.de?.comb ? { comb: y.de.comb } : {}), ...(y.de?.s !== undefined ? { s: y.de.s } : {}) })), fila);
      r = desarrolloChapa(d.valor, a, f);
    } else {
      const [d, suyo] = [demandasViguetas(q, pano, ids, seccion, material), op.armado?.[pano]];
      if ("motivo" in d || !d.valido || !suyo) return null;
      const a = armadoViguetas(suyo, op.datos);
      f = filaViva(comprobarViguetasHormigon(d.valor, a).filas.map((y) => ({ ...y, ...(y.de?.comb ? { comb: y.de.comb } : {}), ...(y.de?.s !== undefined ? { s: y.de.s } : {}) })), fila);
      r = desarrolloViguetas(d.valor, a, f);
    }
    if (!r) return null;
    if (r.u !== null && !igualUso(r.u, fila.aprovechamiento)) throw new NoCuadra(`el desarrollo da ${r.u} y la comprobación, ${fila.aprovechamiento}`);
    const l = r.punto ? lugar(r.punto.vigueta, r.punto.vano ?? 0, r.punto.s) : null;
    let solicitacion: Solicitacion | null = null;
    if (l && r.punto?.comb && r.de) {
      try {
        solicitacion = solicitacionPieza(q, r.punto.vigueta!, r.punto.comb, l.s, r.de.columnas, r.de.esfuerzos, l.donde);
      } catch (e) {
        // El cortante a un canto del apoyo no es siempre el de una sección: se descuenta la carga que va directa a él
        if (!(e instanceof NoCuadra) || r.de.columnas[0] !== 2) throw e;
      }
    }
    return { ...(solicitacion ? { solicitacion } : {}), bloques: r.d.bloques, ...(r.limita ? { limita: r.limita } : {}) };
  });
}

const COMPONENTES_LOSA = [
  { nombre: "mx", unidad: "kN·m/m" },
  { nombre: "my", unidad: "kN·m/m" },
  { nombre: "mxy", unidad: "kN·m/m" },
] as const;

/** La de la fila `n` (su orden en la ficha) de una losa maciza o reticular. */
export function justificarLosa(q: Consultas, losa: string, n: number, fila: FilaJustificada, armado: ArmadoForjado | undefined, datos: DatosArmado | undefined): Respuesta<Justificacion> {
  const dl = demandasLosa(q, losa);
  if (!dl.valido) return dl;
  if (!armado) return { valido: true, valor: { bloques: [], sinDesarrollo: true }, diagnosticos: [] };
  const D = dl.valor;
  /** La estación de las consultas de una de las demandas. */
  const estacion = (franja: string, indice: number) => {
    const f = q.franja(franja);
    return f.valido ? f.valor.estaciones[indice]! : null;
  };
  const leer: LeerEstacion = (e, comb, cara) => {
    const x = estacion(e.franja, e.indice);
    if (!x) return null;
    const momentos = (factores: ArrayLike<number>) => {
      const p = q.sup.partir(x.medios, 3, factores);
      return { estatica: [...p.estatica], sismo: [...p.sismo].map(Math.abs) };
    };
    if (comb === null) {
      // La casi permanente que da el mayor momento de la cara
      const cp = conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: ["ELS-CP"] });
      if (!cp.valido) return null;
      const valor = cara === "inferior" ? e.cpInferior : e.cpSuperior;
      for (let i = 0; i < cp.valor.factores.length; i++) {
        const m = momentos(cp.valor.factores[i]!);
        const w = woodArmerPesimo(m.estatica[0]!, m.estatica[1]!, m.estatica[2]!, m.sismo[0]!, m.sismo[1]!, m.sismo[2]!);
        if (Math.abs((cara === "inferior" ? w.inferiorX : w.superiorX) - valor) <= 1e-9 * Math.max(1, valor)) return { comb: cp.valor.nombres[i]!, m };
      }
      return null;
    }
    const c = combinacionDe(q, comb);
    if (!c) return null;
    let axil: { n: { estatica: number[]; sismo: number[] } } | undefined;
    if (x.axiles && x.rasantes) {
      const [a, t] = [q.sup.partir(x.axiles, 1, c.factores), q.sup.partir(x.rasantes, 1, c.factores)];
      axil = { n: { estatica: [a.estatica[0]!, t.estatica[0]!], sismo: [a.sismo[0]!, t.sismo[0]!] } };
    }
    return { comb, m: momentos(c.factores), ...axil };
  };
  return conError(() => {
    const r = desarrolloLosa(D, armadoLosa(armado, datos), n, leer);
    if (!r) return null;
    if (r.fila.id !== fila.id || !igualUso(r.fila.aprovechamiento, fila.aprovechamiento)) throw new NoCuadra(`al repetir la comprobación sale ${r.fila.id} con ${r.fila.aprovechamiento} y la tabla tiene ${fila.id} con ${fila.aprovechamiento}`);
    if (!igualUso(r.u, fila.aprovechamiento)) throw new NoCuadra(`el desarrollo da ${r.u} y la comprobación, ${fila.aprovechamiento}`);
    const resto = { bloques: r.d.bloques, ...(r.limita ? { limita: r.limita } : {}) };
    const c = r.de && combinacionDe(q, r.de.comb);
    const x = r.de && estacion(r.de.estacion.franja, r.de.estacion.indice);
    if (!r.de || !c || !x) return resto;
    const corte = r.de.que === "cortante";
    const v = corte ? x.cortantes : x.medios;
    const p = q.sup.partir(v, corte ? 1 : 3, c.factores);
    const total = [...p.estatica].map((y, i) => y + Math.abs(p.sismo[i]!));
    const solicitacion = desglosar(q, c, corte ? [0] : [0, 1, 2], `en ${r.de.estacion.franja}, ${metros(r.de.estacion.s)}`, (uno) => q.combinar(v, corte ? 1 : 3, uno), total, corte ? [{ nombre: "v", unidad: "kN/m" }] : COMPONENTES_LOSA);
    const nota = corte ? "El cortante, en valor absoluto." : "Los momentos medios de la losa en la franja: mx, en su dirección; my, en la otra; mxy, la torsión.";
    return { solicitacion: { ...solicitacion, nota: [solicitacion.nota, nota].filter(Boolean).join(" ") }, ...resto };
  });
}

/** El número de una fila de un muro: null si falla sin cociente. */
const finitoONull = (x: number) => (Number.isFinite(x) ? x : null);

/** Las filas del último muro que se ha justificado: con el mismo armado no se vuelve a comprobar en cada fila que se pide. */
const ULTIMO_MURO = new WeakMap<Consultas, { clave: string; filas: FilaMuro[] }>();
function filasMuro(q: Consultas, muro: string, D: DemandasMuro, a: ArmadoMuroObra): FilaMuro[] {
  const clave = JSON.stringify([muro, a]);
  let x = ULTIMO_MURO.get(q);
  if (x?.clave !== clave) ULTIMO_MURO.set(q, (x = { clave, filas: comprobarMuro(D, a).filas }));
  return x!.filas;
}

/** La de la fila `n` (su orden en la ficha) de un muro de hormigón (`armado`: el suyo). */
export function justificarMuro(q: Consultas, muro: string, n: number, fila: FilaJustificada, armado: ArmadoMuro | undefined, datos: DatosArmado | undefined, fabrica?: ContextoFabrica): Respuesta<Justificacion> {
  const w = q.fisico.muros?.find((x) => x.id === muro);
  const mat = q.fisico.materiales.find((x) => x.id === w?.material);
  if (w && esFabrica(mat)) return justificarMuroFabrica(q, w, mat, n, fila, fabrica);
  const dm = demandasMuro(q, muro);
  if (!dm.valido) return dm;
  if (!armado) return { valido: true, valor: { bloques: [], sinDesarrollo: true }, diagnosticos: [] };
  const a = armadoMuroObra(armado, datos);
  const D = comoPantalla(dm.valor, a.pantalla);
  const estacion = (franja: string, indice: number) => {
    const f = q.franjaMuro(franja);
    return f.valido ? f.valor.estaciones[indice]! : null;
  };
  const leer: LeerFranja = (franja, indice, comb, cara, valor) => {
    const x = estacion(franja, indice);
    if (!x) return null;
    const momentos = (f: ArrayLike<number>) => {
      const p = q.sup.partir(x.medios, 3, f);
      return { estatica: [...p.estatica], sismo: [...p.sismo].map(Math.abs) };
    };
    const axil = (f: ArrayLike<number>) => {
      const p = q.sup.partir(x.membrana, 2, f);
      return { estatica: p.estatica[0]!, sismo: p.sismo[0]! };
    };
    if (comb !== null) {
      const c = combinacionDe(q, comb);
      return c && { comb, m: momentos(c.factores), n: axil(c.factores) };
    }
    const cp = conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: ["ELS-CP"] });
    if (!cp.valido) return null;
    for (let i = 0; i < cp.valor.factores.length; i++) {
      const m = momentos(cp.valor.factores[i]!);
      const w = woodArmerPesimo(m.estatica[0]!, m.estatica[1]!, m.estatica[2]!, m.sismo[0]!, m.sismo[1]!, m.sismo[2]!);
      if (Math.abs((cara === "izquierda" ? w.inferiorX : w.superiorX) - valor) <= 1e-9 * Math.max(1, valor)) return { comb: cp.valor.nombres[i]!, m, n: axil(cp.valor.factores[i]!) };
    }
    return null;
  };
  return conError(() => {
    const f = filasMuro(q, muro, dm.valor, a)[n];
    if (f?.id !== fila.id) throw new NoCuadra(`la comprobación ya no da la fila ${fila.id}`);
    if (!igualUso(f.aprovechamiento, fila.aprovechamiento)) throw new NoCuadra(`al repetir la comprobación sale ${f.aprovechamiento} y la tabla tiene ${fila.aprovechamiento}`);
    const r = desarrolloMuro(D, a, f, leer);
    if (!r) return null;
    if (!igualUso(r.u, finitoONull(f.aprovechamiento))) throw new NoCuadra(`el desarrollo da ${r.u} y la comprobación, ${f.aprovechamiento}`);
    const resto = { bloques: r.d.bloques, ...(r.limita ? { limita: r.limita } : {}) };
    const c = r.de && combinacionDe(q, r.de.comb);
    if (!r.de || !c) return resto;
    /** La parte estática más la amplitud del sismo: uno de los dos signos con los que se comprueba. */
    const total = (v: Float64Array, n: number) => {
      const p = q.sup.partir(v, n, c.factores);
      return [...p.estatica].map((y, i) => y + Math.abs(p.sismo[i]!));
    };
    if (r.de.que === "franja") {
      const x = estacion(r.de.franja, r.de.indice);
      if (!x) return resto;
      const donde = `en ${r.de.franja}, ${r.de.franja.includes(":V") ? "a la cota" : "a"} ${x.l.toFixed(2).replace(".", ",")} m`;
      if (r.de.cortante) return { solicitacion: { ...desglosar(q, c, [0], donde, (uno) => q.combinar(x.cortantes, 1, uno), total(x.cortantes, 1), [{ nombre: "v", unidad: "kN/m" }]) }, ...resto };
      const s = desglosar(q, c, [0, 1, 2, 3], donde, (uno) => [...q.combinar(x.medios, 3, uno), q.combinar(x.membrana, 2, uno)[0]!], [...total(x.medios, 3), total(x.membrana, 2)[0]!], COMPONENTES_MURO);
      return { solicitacion: { ...s, nota: [s.nota, "Los medios de la franja en la estación: mx, en su dirección; my, en la otra; mxy, la torsión; n, su axil, con la tracción positiva."].filter(Boolean).join(" ") }, ...resto };
    }
    const { id, columnas } = r.de;
    let v: { esfuerzos: Float64Array } | undefined;
    let donde: string;
    if (r.de.que === "machon") {
      const { z } = r.de;
      const m = q.machones(muro);
      const suyo = m.valido ? m.valor.find((x) => x.id === id) : undefined;
      const abajo = suyo !== undefined && Math.abs(suyo.z0 - z) < 1e-9;
      v = suyo && (abajo ? suyo.base : suyo.cabeza);
      donde = `en la ${abajo ? "base" : "cabeza"} de ${id}`;
    } else {
      const { donde: k } = r.de;
      const x = q.dinteles(muro);
      v = x.valido ? x.valor.find((y) => y.id === id)?.[k] : undefined;
      donde = `en el ${k} de ${id}`;
    }
    return v ? { solicitacion: desglosar(q, c, columnas, donde, (uno) => q.combinar(v.esfuerzos, 6, uno), total(v.esfuerzos, 6)), ...resto } : resto;
  });
}

/** La de una fila de un muro de carga de fábrica. */
function justificarMuroFabrica(q: Consultas, muro: Muro, material: Extract<Material, { tipo: "fabrica" }>, n: number, fila: FilaJustificada, fabrica: ContextoFabrica | undefined): Respuesta<Justificacion> {
  const r = comprobarFabrica(q, muro, material, fabrica?.obra, fabrica?.muros?.[muro.id]);
  if (!r.valido) return r;
  return conError(() => {
    const f = r.valor.filas[n];
    if (f?.id !== fila.id) throw new NoCuadra(`la comprobación ya no da la fila ${fila.id}`);
    const y = desarrolloFabrica(f);
    if (!y) return null;
    if (!igualUso(f.aprovechamiento, fila.aprovechamiento) || !igualUso(y.u, fila.aprovechamiento)) throw new NoCuadra(`el desarrollo da ${y.u} y la tabla tiene ${fila.aprovechamiento}`);
    const resto = { bloques: y.d.bloques };
    const c = f.comb !== undefined && y.porCaso ? combinacionDe(q, f.comb) : null;
    if (!c) return resto;
    const v = y.porCaso!;
    const p = q.sup.partir(v, 1, c.factores);
    const punto = f.id.startsWith("apoyo/");
    return { solicitacion: desglosar(q, c, [0], `en ${f.franja ?? muro.id}, a ${f.l!.toFixed(2).replace(".", ",")} m`, (uno) => q.combinar(v, 1, uno), [p.estatica[0]! + Math.abs(p.sismo[0]!)], [punto ? { nombre: "R", unidad: "kN" } : { nombre: "N", unidad: "kN/m" }]), ...resto };
  });
}

const COMPONENTES_MURO = [...COMPONENTES_LOSA, { nombre: "n", unidad: "kN/m" }] as const;

const COMPONENTES_ZAPATA = [
  { nombre: "Hx", unidad: "kN" },
  { nombre: "Hy", unidad: "kN" },
  { nombre: "N", unidad: "kN" },
  { nombre: "Mx", unidad: "kN·m" },
  { nombre: "My", unidad: "kN·m" },
  { nombre: "Mz", unidad: "kN·m" },
] as const;

/** La de una fila de una zapata combinada. */
export function justificarCombinada(q: Consultas, id: string, fila: FilaJustificada, zapatas: Record<string, Zapata> | undefined, obra: ObraProyecto | undefined, op: OpcionesZapatas): Respuesta<Justificacion> {
  let x: { zapata: CombinadaCompleta; datos: DatosZapata; filas: readonly FilaZapata[] } | undefined;
  const r = comprobarZapatas(q, zapatas, obra, { ...op, ids: [id], verCombinada: (y, z) => y === id && (x = z) });
  if (!r.valido) return r;
  if (!x) return { valido: true, valor: { bloques: [], sinDesarrollo: true }, diagnosticos: [] };
  const { zapata, datos, filas } = x;
  return conError(() => {
    const f = filas.find((y) => y.id === fila.id);
    if (!f || !igualUso(f.aprovechamiento, fila.aprovechamiento)) throw new NoCuadra(`al repetir la comprobación sale ${f?.aprovechamiento} y la tabla tiene ${fila.aprovechamiento}`);
    const y = desarrolloCombinada(zapata, datos, f);
    if (!y) return null;
    if (!igualUso(y.u, fila.aprovechamiento)) throw new NoCuadra(`el desarrollo da ${y.u} y la comprobación, ${fila.aprovechamiento}`);
    const resto = { bloques: y.d.bloques };
    const c = y.de && combinacionDe(q, y.de.comb);
    return y.de && c ? { solicitacion: desgloseVariables(q, c, y.de), ...resto } : resto;
  });
}

/** La de una fila de la zapata corrida de un muro (o de la común a todo él). */
export function justificarCorrida(q: Consultas, muro: string, fila: FilaJustificada, zapatas: Record<string, Zapata> | undefined, obra: ObraProyecto | undefined, op: OpcionesZapatas): Respuesta<Justificacion> {
  let x: Parameters<NonNullable<OpcionesZapatas["verCorrida"]>>[1] | undefined;
  const r = comprobarZapatas(q, zapatas, obra, { ...op, ids: [muro], verCorrida: (m, z) => m === muro && (x = z) });
  if (!r.valido) return r;
  if (!x) return { valido: true, valor: { bloques: [], sinDesarrollo: true }, diagnosticos: [] };
  const { zapata, datos, espesor, filas } = x;
  return conError(() => {
    const f = filas.find((y) => y.id === fila.id);
    if (!f || !igualUso(f.aprovechamiento, fila.aprovechamiento)) throw new NoCuadra(`al repetir la comprobación sale ${f?.aprovechamiento} y la tabla tiene ${fila.aprovechamiento}`);
    const y = desarrolloCorrida(zapata, datos, espesor, obra?.armado, f);
    if (!y) return null;
    if (y.u !== null && !igualUso(y.u, fila.aprovechamiento)) throw new NoCuadra(`el desarrollo da ${y.u} y la comprobación, ${fila.aprovechamiento}`);
    const resto = { bloques: y.d.bloques, ...(y.limita ? { limita: y.limita } : {}) };
    const c = y.de && combinacionDe(q, y.de.comb);
    return y.de && c ? { solicitacion: desgloseVariables(q, c, y.de), ...resto } : resto;
  });
}

/** La de una fila del encepado de un pilar o de un muro, o de una viga entre encepados (`id`, el del pilar, el muro o la viga; `de`, los pilares o el muro que hay que comprobar). */
export function justificarEncepado(q: Consultas, id: string, de: readonly string[], fila: FilaJustificada, armado: ArmadoProyecto | undefined, obra: ObraProyecto | undefined): Respuesta<Justificacion> {
  let x: VistaEncepado | undefined;
  const r = comprobarEncepados(q, armado, obra, { ids: de, filas: true, ver: (y, z) => y === id && (x = z) });
  if (!r.valido) return r;
  if (!x) return { valido: true, valor: { bloques: [], sinDesarrollo: true }, diagnosticos: [] };
  const v = x;
  return conError(() => {
    const y = desarrolloEncepado(v, fila, obra?.armado, (f) => {
      if (!f || !igualUso(f.aprovechamiento, fila.aprovechamiento)) throw new NoCuadra(`al repetir la comprobación sale ${f?.aprovechamiento} y la tabla tiene ${fila.aprovechamiento}`);
    });
    if (!y) return null;
    if (y.u !== null && !igualUso(y.u, fila.aprovechamiento)) throw new NoCuadra(`el desarrollo da ${y.u} y la comprobación, ${fila.aprovechamiento}`);
    const resto = { bloques: y.d.bloques, ...(y.limita ? { limita: y.limita } : {}) };
    const c = y.de && combinacionDe(q, y.de.comb);
    return y.de && c ? { solicitacion: desgloseVariables(q, c, y.de), ...resto } : resto;
  });
}

/** La de una fila de una escalera. */
export function justificarEscalera(q: Consultas, escalera: string, fila: FilaJustificada, armado: Record<string, ArmadoEscalera> | undefined, datos: DatosArmado | undefined, fabrica: FabricaObra | undefined): Respuesta<Justificacion> {
  const r = comprobarEscaleras(q, armado, datos, { ids: [escalera], filas: true, ...(fabrica ? { fabrica } : {}) });
  if (!r.valido) return r;
  return conError(() => {
    const suyas = r.valor.escaleras[0]?.filas?.filter((y) => y.id === fila.id) ?? [];
    // La losa da una fila por cada grupo de estaciones, con el mismo id
    const f = suyas.find((y) => igualUso(y.aprovechamiento ?? Infinity, fila.aprovechamiento));
    if (!f) throw new NoCuadra(`al repetir la comprobación sale ${suyas.map((y) => y.aprovechamiento).join(", ")} y la tabla tiene ${fila.aprovechamiento}`);
    const y = desarrolloEscalera(f);
    if (!y) return null;
    if (y.u !== null && !igualUso(y.u, fila.aprovechamiento)) throw new NoCuadra(`el desarrollo da ${y.u} y la comprobación, ${fila.aprovechamiento}`);
    const resto = { bloques: y.d.bloques, ...(y.limita ? { limita: y.limita } : {}) };
    const E = q.escaleras.find((x) => x.escalera.id === escalera)!;
    const [v, c] = [porCasoEscalera(E, f, y), f.comb === undefined ? null : combinacionDe(q, f.comb)];
    if (!v || !c) return resto;
    const porBase = new Float64Array(q.casos.length);
    E.casos.forEach((id, k) => (porBase[q.fisico.casos.findIndex((x) => x.id === id)] = v.valores[k]!));
    const solicitacion = desgloseVariables(q, c, { n: 1, porBase, columnas: [{ j: 0, nombre: v.nombre, unidad: v.unidad }], donde: v.donde });
    if (Math.abs(Math.abs(solicitacion.suma[0]!) - v.total) <= 1e-6 * Math.max(1, v.total)) return { solicitacion, ...resto };
    if (!/^losa\/.*sup/.test(f.id)) return resto;
    // Arriba, en un apoyo o en un quiebro, manda el momento mínimo, que no es el de esa sección
    y.d.bloques[0]!.nota = [y.d.bloques[0]!.nota, "El momento no sale de los esfuerzos de esta sección: es el mínimo que se pide arriba, un cuarto del mayor del vano donde la losa se hormigona con el forjado (CE Anejo 19 §9.3.1.2(2)) o el de un tramo empotrado, q·R²/8, donde el rellano la sujeta."].filter(Boolean).join(" ");
    return resto;
  });
}

/** El desglose de unas variables que salen de las reacciones, caso a caso. */
function desgloseVariables(q: Consultas, c: Combinacion, de: { n: number; porBase: Float64Array; columnas: { j: number; nombre: string; unidad: string }[]; donde: string }): Solicitacion {
  const { porBase, n, columnas } = de;
  const nb = porBase.length / n;
  const v = new Float64Array(nb * columnas.length);
  for (let k = 0; k < nb; k++) columnas.forEach((x, i) => (v[k * columnas.length + i] = porBase[k * n + x.j]!));
  const p = q.sup.partir(v, columnas.length, c.factores);
  return desglosar(q, c, columnas.map((_, i) => i), de.donde, (uno) => q.combinar(v, columnas.length, uno), [...p.estatica].map((x, i) => x + Math.abs(p.sismo[i]!)), columnas);
}

/** La de una fila de una viga de cimentación (centradora o de atado) entre dos pilares. */
export function justificarVigaCimentacion(q: Consultas, de: string, a: string, fila: FilaJustificada, zapatas: Record<string, Zapata> | undefined, obra: ObraProyecto | undefined, op: OpcionesZapatas): Respuesta<Justificacion> {
  let x: Parameters<NonNullable<OpcionesZapatas["verViga"]>>[2] | undefined;
  const r = comprobarZapatas(q, zapatas, obra, { ...op, ids: [de, a], verViga: (d0, a0, y) => d0 === de && a0 === a && (x = y) });
  if (!r.valido) return r;
  if (!x) return { valido: true, valor: { bloques: [], sinDesarrollo: true }, diagnosticos: [] };
  const v = x;
  return conError(() => {
    const f = v.filas.find((y) => y.id === fila.id);
    if (!f || !igualUso(f.aprovechamiento, fila.aprovechamiento)) throw new NoCuadra(`al repetir la comprobación sale ${f?.aprovechamiento} y la tabla tiene ${fila.aprovechamiento}`);
    const y = desarrolloVigaCimentacion(v.demandas, v.b, v.h, v.fck, v.armado, obra?.armado, f);
    if (!y) return null;
    if (y.u !== null && !igualUso(y.u, fila.aprovechamiento)) throw new NoCuadra(`el desarrollo da ${y.u} y la comprobación, ${fila.aprovechamiento}`);
    return { bloques: y.d.bloques, ...(y.limita ? { limita: y.limita } : {}) };
  });
}

/** La de una fila de la zapata aislada de un pilar. `op`, lo mismo con lo que se comprueban las zapatas de la obra. */
export function justificarZapata(q: Consultas, pilar: string, fila: FilaJustificada, zapatas: Record<string, Zapata> | undefined, obra: ObraProyecto | undefined, op: OpcionesZapatas): Respuesta<Justificacion> {
  let x: ConQueZapata | undefined;
  const r = comprobarZapatas(q, zapatas, obra, { ...op, ids: [pilar], ver: (id, y) => id === pilar && (x = y) });
  if (!r.valido) return r;
  if (!x) return { valido: true, valor: { bloques: [], sinDesarrollo: true }, diagnosticos: [] };
  const { D, zapata, datos, otros } = x;
  return conError(() => {
    const y = desarrolloZapata(D, zapata, datos, otros, fila.id);
    if (!y) return null;
    if (!igualUso(y.fila.aprovechamiento, fila.aprovechamiento)) throw new NoCuadra(`al repetir la comprobación sale ${y.fila.aprovechamiento} y la tabla tiene ${fila.aprovechamiento}`);
    if (!igualUso(y.u, fila.aprovechamiento)) throw new NoCuadra(`el desarrollo da ${y.u} y la comprobación, ${fila.aprovechamiento}`);
    const resto = { bloques: y.d.bloques, ...(y.limita ? { limita: y.limita } : {}) };
    const c = y.carga && combinacionDe(q, y.carga.comb);
    if (!y.carga || !y.columnas || !c) return resto;
    const { Hx, Hy, N, Mx, My, Mz } = y.carga;
    // La carga del pilar, la descargada por las centradoras que le llegan o la de su axil entero: la que la da
    const nota = "En la base de la zapata y en sus ejes.";
    const de = [
      { v: D.porCasoSinDescarga, nota },
      { v: D.porCaso, nota: D.porCasoSinDescarga ? `${nota} Con lo que le quitan al pilar las vigas centradoras que le llegan.` : D.losa ? `${nota} Lo que devuelve el terreno del cálculo.` : nota },
      { v: D.porCasoPilar, nota: `${nota} Con todo el axil del pilar, sin lo que se llevan las vigas de cimentación.` },
    ];
    let fallo: unknown;
    for (const k of de) {
      const v = k.v?.(zapata.h);
      if (!v) continue;
      try {
        const s = desglosar(q, c, y.columnas, "en la base de la zapata", (uno) => q.combinar(v, 6, uno), [Hx, Hy, N, Mx, My, Mz ?? 0], COMPONENTES_ZAPATA);
        return { solicitacion: { ...s, nota: [s.nota, k.nota].filter(Boolean).join(" ") }, ...resto };
      } catch (e) {
        if (!(e instanceof NoCuadra)) throw e;
        fallo = e;
      }
    }
    if (fallo) throw fallo;
    return resto;
  });
}
