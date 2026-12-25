/**
 * Fase EP4 (`docs/fem3d/encepados.md` §9): los encepados corridos de los muros de la obra, con el mismo
 * micropilote que los de los pilares. Lo usa `encepados.ts`, que elige el micropilote de todos.
 *
 * Donde dos muros se encuentran y los dos van en una fila, hay un micropilote común: lo pone uno de ellos y
 * lleva también el trozo del otro (`juntasEncepados`). Por eso un muro se comprueba con la disposición de
 * los que se juntan con él, y al proponer se repite mientras cambien.
 */
import type { ObraProyecto } from "../agente/obra.ts";
import type { Consultas, Respuesta } from "../compilador/consultas.ts";
import type { Muro, Vec2 } from "../compilador/fisico.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import {
  colocarMicropilotes,
  contornosEncepados,
  disposicionCorrido,
  encepadoCorridoCompleto,
  type EncepadoCorridoCompleto,
  juntasEncepados,
  puertasDe,
  textoEncepadoCorrido,
  type DisposicionCorrido,
  type EncepadoCorrido,
  type MuroEncepado,
  type PlantaEncepadoCorrido,
} from "./armadoEncepadoCorrido.ts";
import type { ArmadoMuro } from "./armadoMuros.ts";
import { H_ELEGIR, filasPosibles, opcionesCorrido, proponerCorrido, type EntornoPropuesta, type PropuestaCorrido } from "./armar/encepadoCorrido.ts";
import type { MuroElegir } from "./armar/encepados.ts";
import { cargaTrozos, comprobarCorrido, pesoCorrido, type AporteCorrido, type ComprobacionCorrido } from "./comprobar/encepadoCorrido.ts";
import type { ComprobacionEncepado, Contexto, DatosEncepado, FilaEncepado } from "./comprobar/encepados.ts";
import type { EncepadoCompleto } from "./armadoEncepados.ts";
import type { DemandasZapata } from "./demandas/zapatas.ts";
import type { DemandasVigaCimentacion, FilaAtado, VigaCompleta } from "./vigasAtado.ts";
import { arranqueDeMuro, demandasCorrida, murosConCorrida, type DemandasCorrida } from "./corridas.ts";
import type { Paso } from "./pasos.ts";

/** JU5: lo que la justificación necesita de un encepado, del corrido de un muro o de una viga entre encepados. */
export type VistaEncepado =
  | { que: "pilar"; D: DemandasZapata; e: EncepadoCompleto; cx: Contexto; datos: DatosEncepado; c: ComprobacionEncepado; filas: readonly FilaEncepado[] }
  | { que: "muro"; e: EncepadoCorridoCompleto; cx: Contexto; datos: DatosEncepado; filas: readonly FilaEncepado[] }
  | { que: "viga"; d: DemandasVigaCimentacion; viga: VigaCompleta; fck: number; filas: readonly FilaAtado[] };
export type VerEncepado = (id: string, x: VistaEncepado) => void;

export interface CorridoComprobado {
  muro: string;
  planta: string;
  origen: "proyecto" | "propuesto" | "sin-encepado";
  encepado?: EncepadoCorrido;
  texto?: string;
  hormigon: string;
  cumple: boolean;
  aprovechamiento: number | null;
  manda?: Omit<FilaEncepado, "aprovechamiento"> & { aprovechamiento: number | null };
  fallan: number;
  pendientes: { motivo: string }[];
  /** Cada micropilote, en planta (m), con su estación en el muro y la mayor y la menor de sus reacciones de cálculo (kN; negativa, tira). */
  micropilotes?: { punto: Vec2; s: number; maxima: number; minima: number }[];
  /** Los que son también de otro muro (los pone aquél), por su muro. */
  comparte?: string[];
  maxima?: ComprobacionCorrido["maxima"];
  minima?: ComprobacionCorrido["minima"];
  resiste?: { compresion: number; traccion: number | null };
  /** El contorno en planta, unido en las esquinas y con los otros muros (los anillos), y su ancho, m. */
  contorno?: Vec2[][];
  ancho?: number;
  /** Sus bordes y sus filas, respecto al eje del muro, m. */
  seccion?: { y0: number; y1: number; filas: number[] };
  /** m³. */
  volumen?: number;
  solera?: ComprobacionCorrido["solera"];
  tirante?: ComprobacionCorrido["tirante"];
  /** Los pilares que nacen en el muro: van en este encepado. */
  pilares: string[];
  /** La base va articulada y no va en una fila: por qué. */
  nota?: string;
  filas?: (Omit<FilaEncepado, "aprovechamiento"> & { aprovechamiento: number | null })[];
  probados?: number;
}

export interface EntornoCorridos {
  q: Consultas;
  escritos: Record<string, EncepadoCorrido>;
  /** Los que se piden. */
  ids: readonly string[];
  obra: ObraProyecto | undefined;
  armadoMuros: Record<string, ArmadoMuro> | undefined;
  datosDe(e: EncepadoCorrido | undefined): DatosEncepado;
  hormigonDe(id: string | undefined): { nombre: string };
  perforacion: number;
}

/** El aviso de los muros en los que manda la fuerza horizontal y la solera no se la lleva (EP-i). */
export function avisoEmpujeCorridos(muros: readonly string[]): Diagnostico | null {
  if (!muros.length) return null;
  return { codigo: "comprobacion/encepados-corridos-empuje", severidad: "info", mensaje: `En ${muros.join(", ")} manda la fuerza horizontal en la cabeza de los micropilotes. Si la solera se lleva el empuje de la base del muro (se dice en Modelo, en su encepado corrido), hacen falta menos: lo decide el ingeniero.`, ids: [...muros] };
}

/** Los muros que llevan (o pueden llevar) encepado corrido: los que tienen reacción en su base. */
export const murosConEncepado = murosConCorrida;

interface Uno {
  id: string;
  w: Muro;
  D: DemandasCorrida;
  m: MuroEncepado;
  articulado: boolean;
}

/** Los encepados corridos de una obra: se les pide lo que cargan (para elegir el micropilote), la propuesta y la comprobación. */
export class Corridos {
  private readonly todos = new Map<string, Uno>();
  /** La disposición vigente de cada uno: la escrita, la propuesta o, mientras no la hay, una de partida. */
  private readonly vigentes = new Map<string, EncepadoCorrido>();
  readonly diagnosticos: Diagnostico[] = [];
  readonly sueltas = new Set<string>();

  private readonly X: EntornoCorridos;

  private constructor(X: EntornoCorridos) {
    this.X = X;
  }

  static de(X: EntornoCorridos): Respuesta<Corridos> {
    const r = new Corridos(X);
    const pueden = new Set(murosConEncepado(X.q));
    for (const id of new Set([...X.ids, ...Object.keys(X.escritos)])) {
      const w = X.q.fisico.muros?.find((y) => y.id === id);
      if (!w || !pueden.has(id)) continue;
      const D = demandasCorrida(X.q, id);
      if (!D.valido) return D;
      const pe = X.q.pilaresEnBaseMuro(id);
      if (!pe.valido) return pe;
      if (X.ids.includes(id)) for (const d of D.diagnosticos) if (!r.diagnosticos.some((y) => y.codigo === d.codigo && y.mensaje === d.mensaje)) r.diagnosticos.push(d);
      const m: MuroEncepado = { id, puntos: w.puntos, espesor: w.espesor, puertas: puertasDe(w), pilares: [...new Set(pe.valor.map((y) => Math.round(y.s * 1e6) / 1e6))] };
      r.todos.set(id, { id, w, D: D.valor, m, articulado: w.base === "articulado" });
      const e = X.escritos[id];
      r.vigentes.set(id, disposicionCorrido(e) ? e : r.partida(id, e));
    }
    return { valido: true, valor: r, diagnosticos: [] };
  }

  get ids(): string[] {
    return this.X.ids.filter((id) => this.todos.has(id));
  }

  private partida(id: string, e: EncepadoCorrido | undefined): DisposicionCorrido {
    const u = this.todos.get(id)!;
    const filas = e?.filas ?? filasPosibles(e, u.articulado)[0]!;
    return { ...e, filas, separacion: e?.separacion ?? 1.5, ...(filas !== 1 ? { entreFilas: e?.entreFilas ?? 0.6 } : {}) };
  }

  /** Los muros de la misma planta con encepado corrido, con la disposición de cada uno (la de `id`, `e`). */
  private planta(id: string, e: EncepadoCorrido): { muros: Muro[]; disp: Record<string, EncepadoCorrido> } {
    const desde = this.todos.get(id)!.w.desde;
    const muros = [...this.todos.values()].filter((u) => u.w.desde === desde).map((u) => u.w);
    return { muros, disp: Object.fromEntries(muros.map((w) => [w.id, w.id === id ? e : this.vigentes.get(w.id)!])) };
  }

  private juntas(id: string, e: EncepadoCorrido, placa: number | undefined) {
    const { muros, disp } = this.planta(id, e);
    return { disp, ...juntasEncepados(muros, disp, this.X.perforacion, placa) };
  }

  colocar(id: string, e: DisposicionCorrido, placa: number | undefined): PlantaEncepadoCorrido | null {
    const u = this.todos.get(id)!;
    const { juntas, sueltas } = this.juntas(id, e, placa);
    for (const s of sueltas) if (s.muros.includes(id)) this.sueltas.add(s.motivo);
    return colocarMicropilotes({ ...u.m, juntas: juntas.get(id) ?? [] }, e, this.X.perforacion, placa);
  }

  /** Lo que los otros muros descargan en los micropilotes de éste. */
  private aportes(id: string, e: EncepadoCorrido, h: number, placa: number | undefined): AporteCorrido[] {
    const { disp, juntas } = this.juntas(id, e, placa);
    const otros = [...new Set((juntas.get(id) ?? []).filter((j) => j.recibe).map((j) => j.otro))];
    return otros.flatMap((o) => {
      const u = this.todos.get(o)!;
      const eo = disp[o]!;
      if (!disposicionCorrido(eo)) return [];
      const p = colocarMicropilotes({ ...u.m, juntas: juntas.get(o) ?? [] }, eo, this.X.perforacion, placa);
      const d = this.X.datosDe(eo);
      return (p?.modulos ?? []).filter((m) => m.va?.muro === id).map((m): AporteCorrido => {
        const v = cargaTrozos(u.D, m.trozos, !!eo.solera);
        const casos = new Float64Array(3 * u.D.nb);
        for (let k = 0; k < u.D.nb; k++) {
          casos[3 * k] = v[5 * k]!;
          casos[3 * k + 1] = v[5 * k + 3]!;
          casos[3 * k + 2] = v[5 * k + 4]!;
        }
        return { s: m.va!.s, de: o, casos, peso: pesoCorrido(p!.b, eo.h ?? h, u.w.espesor, d.tierras, d.pesoEspecifico) * m.trozos.reduce((x, [a, b]) => x + b - a, 0) };
      });
    });
  }

  private entorno(id: string, e: EncepadoCorrido, placa: number | undefined): EntornoPropuesta {
    const u = this.todos.get(id)!;
    const fck = u.D.material?.tipo === "hormigon" ? u.D.material.fck : 25;
    const arranque = arranqueDeMuro(this.X.armadoMuros?.[id], this.X.obra?.armado, fck, u.D.z);
    const hechos = new Map<string, AporteCorrido[]>();
    return {
      colocar: (y) => this.colocar(id, y, placa),
      entorno: (p, h) => {
        // Lo que llega de los otros no depende de la separación de éste
        const k = `${p.filas.length}|${h}`;
        let a = hechos.get(k);
        if (!a) hechos.set(k, (a = this.aportes(id, { ...e, filas: p.filas.length === 1 ? 1 : 2, separacion: 1, entreFilas: p.filas.length === 1 ? 0 : p.filas[1]! - p.filas[0]! }, h, placa)));
        return { articulado: u.articulado, arranque: (_t, s) => arranque(s), aportes: a };
      },
    };
  }

  /** Las cotas de la cabeza de los micropilotes de los que ya tienen canto, m. */
  cabezas(): number[] {
    return this.ids.flatMap((id) => (this.vigentes.get(id)!.h !== undefined ? [this.todos.get(id)!.D.z - this.vigentes.get(id)!.h!] : []));
  }

  /** Para elegir el micropilote de la obra: lo que se puede poner en cada muro. */
  elegir(placa: number | undefined): MuroElegir[] {
    return this.ids.map((id) => {
      const u = this.todos.get(id)!;
      const e = this.X.escritos[id];
      return { id, z: Math.round((u.D.z - H_ELEGIR[0]) * 100) / 100, l: opcionesCorrido(u.D, e, u.articulado, this.X.perforacion, placa, this.X.datosDe(e), this.entorno(id, this.vigentes.get(id)!, placa)) };
    });
  }

  /** Propone los de `ids` con el micropilote de la obra. */
  *proponer(ids: readonly string[], cx: Contexto): Generator<Paso, Map<string, PropuestaCorrido>> {
    const placa = cx.micropilote?.placa;
    const r = new Map<string, PropuestaCorrido>();
    // De partida, como si no hubiera nada propuesto (con otra placa pudo quedar lo de antes)
    for (const id of ids) {
      const e = this.X.escritos[id];
      this.vigentes.set(id, disposicionCorrido(e) ? e : this.partida(id, e));
    }
    const conJunta = (id: string) => (this.juntas(id, this.vigentes.get(id)!, placa).juntas.get(id) ?? []).length > 0;
    for (let ronda = 0; ronda < 3; ronda++) {
      let cambia = false;
      for (const [k, id] of ids.entries()) {
        if (ronda && !conJunta(id)) continue;
        const u = this.todos.get(id)!;
        const e = this.X.escritos[id];
        const p = proponerCorrido(u.D, e, u.articulado, cx, this.X.datosDe(e), this.entorno(id, this.vigentes.get(id)!, placa));
        const antes = r.get(id);
        r.set(id, { ...p, probados: p.probados + (antes?.probados ?? 0) });
        if (p.encepado) {
          if (JSON.stringify(p.encepado) !== JSON.stringify(antes?.encepado)) cambia = true;
          this.vigentes.set(id, p.encepado);
        }
        yield { fase: ronda ? "encuentros entre muros" : "encepados corridos", hecho: k + 1, total: ids.length, pieza: id };
      }
      if (!cambia) break;
    }
    return r;
  }

  /** Comprueba uno con la disposición vigente de los demás. */
  comprobar(id: string, e: EncepadoCorrido, cx: Contexto): { c: ComprobacionCorrido; p: PlantaEncepadoCorrido } | null {
    if (!encepadoCorridoCompleto(e)) return null;
    const placa = cx.micropilote?.placa;
    this.vigentes.set(id, e);
    const p = this.colocar(id, e, placa);
    if (!p) return null;
    const u = this.todos.get(id)!;
    return { c: comprobarCorrido(u.D, e, p, cx, this.X.datosDe(e), this.entorno(id, e, placa).entorno(p, e.h)), p };
  }

  /** La fila de cada muro pedido, con lo propuesto o lo escrito. */
  *resultados(propuestas: ReadonlyMap<string, PropuestaCorrido>, cx: Contexto, motivo: string | null, conFilas: boolean, ver?: VerEncepado): Generator<Paso, CorridoComprobado[]> {
    const placa = cx.micropilote?.placa;
    const finito = (x: number) => (Number.isFinite(x) ? x : null);
    const fila = (f: FilaEncepado) => ({ ...f, aprovechamiento: finito(f.aprovechamiento) });
    const l: CorridoComprobado[] = [];
    const plantas = new Map<string, PlantaEncepadoCorrido>();
    for (const [k, id] of this.ids.entries()) {
      const u = this.todos.get(id)!;
      const escrito = this.X.escritos[id];
      const pr = propuestas.get(id);
      const e = pr?.encepado ?? escrito;
      const base = { muro: id, planta: u.w.desde, hormigon: this.X.hormigonDe(e?.material).nombre, pilares: u.D.pilares };
      const x = motivo || !e ? null : this.comprobar(id, e, cx);
      const origen: CorridoComprobado["origen"] = pr?.encepado ? "propuesto" : encepadoCorridoCompleto(escrito) ? "proyecto" : "sin-encepado";
      const motivos: { motivo: string }[] = [];
      if (motivo) motivos.push({ motivo });
      else if (pr && !pr.encepado) motivos.push({ motivo: `sin propuesta: ${pr.motivo}` });
      else if (!x) motivos.push({ motivo: "el encepado corrido del proyecto no tiene sus filas, su separación, su canto o su armado (armado.encepadosCorridos); «fem armar» lo propone" });
      if (x) for (const s of this.sueltas) if (s.split(" ").includes(id)) motivos.push({ motivo: `${s}: sus encepados corridos no se comprueban como una pieza en ese encuentro` });
      const filas = x?.c.filas ?? [];
      if (x && e) ver?.(id, { que: "muro", e: e as EncepadoCorridoCompleto, cx, datos: this.X.datosDe(e), filas });
      const peso = (f: FilaEncepado) => (f.estado === "fail" ? 2 : !f.informativa && f.comb ? 1 : 0);
      const m = filas.reduce<FilaEncepado | undefined>((a, f) => (!a || peso(f) > peso(a) || (peso(f) === peso(a) && f.aprovechamiento > a.aprovechamiento) ? f : a), undefined);
      const pendientes = [...(x?.c.pendientes ?? []), ...motivos];
      if (x) plantas.set(id, x.p);
      const comparte = x ? [...new Set(x.p.modulos.flatMap((y) => (y.va ? [y.va.muro] : [])))] : [];
      l.push({
        ...base,
        origen,
        ...(e ? { encepado: e, ...(textoEncepadoCorrido(e, x?.p.micropilotes.length) ? { texto: textoEncepadoCorrido(e, x?.p.micropilotes.length) } : {}) } : {}),
        cumple: !!x?.c.cumple && !pendientes.length,
        aprovechamiento: m ? finito(m.aprovechamiento) : null,
        ...(m ? { manda: fila(m) } : {}),
        fallan: filas.filter((f) => f.estado === "fail").length,
        pendientes,
        ...(x
          ? {
              micropilotes: x.p.micropilotes.map((q, i) => ({ punto: q.P, s: q.s, maxima: x.c.micropilotes[i]?.max ?? 0, minima: x.c.micropilotes[i]?.min ?? 0 })),
              ...(comparte.length ? { comparte } : {}),
              ...(x.c.maxima ? { maxima: x.c.maxima } : {}),
              ...(x.c.minima ? { minima: x.c.minima } : {}),
              ...(x.c.capacidad ? { resiste: { compresion: x.c.capacidad.compresion, traccion: x.c.capacidad.traccion } } : {}),
              ancho: x.p.b,
              seccion: { y0: x.p.y0, y1: x.p.y1, filas: x.p.filas },
              ...(x.c.solera ? { solera: x.c.solera } : {}),
              ...(x.c.tirante ? { tirante: x.c.tirante } : {}),
            }
          : {}),
        ...(conFilas && x ? { filas: filas.map(fila) } : {}),
        ...(pr ? { probados: pr.probados } : {}),
        ...(pr?.nota ? { nota: `con la base articulada iría en una fila, y no vale: ${pr.nota}` } : {}),
      });
      yield { fase: propuestas.size ? "propuesta" : "comprobación", hecho: k + 1, total: this.ids.length, pieza: id };
    }
    // El contorno de todos los de cada planta, unidos (también con los que no se piden)
    for (const [id, e] of this.vigentes) if (!plantas.has(id) && encepadoCorridoCompleto(e) && e === this.X.escritos[id]) {
      const p = this.colocar(id, e, placa);
      if (p) plantas.set(id, p);
    }
    const porPlanta = new Map<string, string[]>();
    for (const id of plantas.keys()) porPlanta.set(this.todos.get(id)!.w.desde, [...(porPlanta.get(this.todos.get(id)!.w.desde) ?? []), id]);
    const area = (a: readonly Vec2[]) => Math.abs(a.reduce((s, p, i) => s + p[0] * a[(i + 1) % a.length]![1] - a[(i + 1) % a.length]![0] * p[1], 0)) / 2;
    for (const ids of porPlanta.values()) {
      const c = contornosEncepados(ids.map((id) => ({ id, puntos: this.todos.get(id)!.w.puntos, espesor: this.todos.get(id)!.w.espesor, planta: plantas.get(id)! })));
      for (const x of l) {
        const y = c.get(x.muro);
        if (!y) continue;
        x.contorno = y.anillos;
        if (x.encepado?.h !== undefined) x.volumen = [...y.trozos, ...y.cunas].reduce((s, a) => s + area(a), 0) * x.encepado.h;
      }
    }
    return l;
  }
}
