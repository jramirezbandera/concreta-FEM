/**
 * Fase UN4 (`docs/fem3d/unidireccionales.md` §6): las demandas de un forjado de chapa colaborante, todas sus
 * franjas juntas, porque llevan la misma chapa y el mismo armado.
 *
 * De cada franja y cada vano:
 *  - los momentos de cada zona, como en una vigueta (`demandasVigueta`);
 *  - **el rasante,** combinación a combinación: el mayor cortante de donde el momento es positivo (la chapa
 *    sólo trabaja ahí) con su luz de cortante Ls. Con carga repartida, L/4; con otras, el mayor momento entre
 *    el mayor cortante (CE Anejo 30 §9.7.3(5)), sin bajar de L/4, que es del lado seguro. Se guardan los pares
 *    que pueden mandar;
 *  - el mayor cortante de donde el momento es negativo, que lo resiste el hormigón con la armadura de arriba.
 *
 * **La torsión no cuenta.** El modelo pone una franja cada metro, y lo que carga el borde libre va a la última
 * con su momento de transporte; en la losa de verdad, esa carga la llevan los nervios que tiene debajo.
 *
 * Puro: sin IO.
 */
import { conjuntoCombinaciones } from "../../agente/combinaciones.ts";
import type { Consultas, Respuesta } from "../../compilador/consultas.ts";
import type { ChapaColaborante, FichaChapa, Material, PanoUnidireccional, Seccion } from "../../compilador/fisico.ts";
import { ppPano } from "../../compilador/pesoForjado.ts";
import type { Diagnostico } from "../../motor/diagnosticos.ts";
import { fichaDeChapa } from "../../secciones/chapas.ts";
import { TRACCION_MINIMA } from "./interaccion.ts";
import { SITUACIONES_ELU } from "./pilares.ts";
import { demandasVigueta, type ExtremoViga, type FlechaVano } from "./vigas.ts";
import type { PuntoVigueta } from "./viguetas.ts";

/** Una franja de chapa colaborante, mm y N/mm². */
export interface GeometriaChapa {
  /** Ancho de la franja de cálculo. */
  b: number;
  /** Canto del forjado y hormigón sobre la chapa. */
  h: number;
  hc: number;
  fck: number;
  fyp: number;
  perfil: string;
  espesor: number;
  ficha: FichaChapa;
  /** Peso propio, kN/m². */
  pp: number;
  /** ¿La losa es continua en el cálculo? Si no, va vano a vano. */
  continua: boolean;
}

/** Un cortante de rasante con su luz de cortante, m. */
export interface PuntoRasante extends PuntoVigueta {
  Ls: number;
}

export interface VanoChapa {
  /** Luz entre caras de apoyos, m. */
  luz: number;
  voladizo: boolean;
  vigueta: string;
  vano: number;
}

export interface DemandasChapa {
  pano: string;
  seccion: GeometriaChapa;
  viguetas: number;
  vanos: number;
  luz: number;
  /** El mayor vano entre apoyos y el mayor voladizo: los de la fase de hormigonado. */
  mayores: VanoChapa[];
  positivo: PuntoVigueta | null;
  /** Junto a los apoyos y en el resto del vano, donde por arriba sólo está la malla. */
  negativo: { apoyos: PuntoVigueta | null; centro: PuntoVigueta | null };
  cpNegativo: PuntoVigueta | null;
  rasante: PuntoRasante[];
  cortanteNegativo: PuntoVigueta | null;
  flechas: { vigueta: string; vano: number; flecha: FlechaVano }[];
  pendientes: string[];
  combinaciones: number;
}

const MINIMO = 1e-6;
const COMPRESION_RELEVANTE = 0.1;
const SIN_TRAMO = "consulta/sin-tramo-flexible";

/** La franja de un paño con chapa; o por qué no se comprueba. */
export function geometriaChapa(p: PanoUnidireccional, seccion: Seccion, material: Material): GeometriaChapa | { motivo: string } {
  const c: ChapaColaborante = p.chapa!;
  const ficha = fichaDeChapa(c);
  const pp = ppPano(p, seccion, material);
  if (!ficha || pp === undefined || material.tipo !== "hormigon") return { motivo: `no hay datos de la chapa ${c.perfil} de ${c.espesor} mm` };
  return { b: 1000 * p.intereje, h: 1000 * c.canto, hc: 1000 * c.canto - ficha.alto, fck: material.fck, fyp: c.fyp ?? ficha.fyp, perfil: c.perfil, espesor: c.espesor, ficha, pp, continua: p.continuas === true };
}

export function demandasChapa(q: Consultas, pano: PanoUnidireccional, ids: readonly string[], seccion: Seccion, material: Material): Respuesta<DemandasChapa> | { motivo: string } {
  const g = geometriaChapa(pano, seccion, material);
  if ("motivo" in g) return g;
  const elu = conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: [...SITUACIONES_ELU] });
  if (!elu.valido) return elu;
  const d: DemandasChapa = { pano: pano.id, seccion: g, viguetas: ids.length, vanos: 0, luz: 0, mayores: [], positivo: null, negativo: { apoyos: null, centro: null }, cpNegativo: null, rasante: [], cortanteNegativo: null, flechas: [], pendientes: [], combinaciones: elu.valor.factores.length };
  const pendientes = new Set<string>();
  const diagnosticos: Diagnostico[] = [];
  const Nc = (COMPRESION_RELEVANTE * (g.fck / 1.5) * g.b * (g.h - g.ficha.hueco)) / 1000;
  const mayor = (a: PuntoVigueta | null, b: PuntoVigueta) => (b.valor > MINIMO && b.valor > (a?.valor ?? 0) ? b : a);
  for (const id of ids) {
    const r = demandasVigueta(q, id, seccion, material);
    if (!r.valido) {
      pendientes.add(`los esfuerzos de alguna franja no se pueden leer (${r.diagnosticos.map((y) => y.mensaje).join(" ")})`);
      continue;
    }
    for (const v of r.valor.vanos) {
      d.vanos++;
      const L = v.hasta - v.desde;
      const voladizo = v.apoyos[0] === null || v.apoyos[1] === null;
      d.luz = Math.max(d.luz, L);
      const m = d.mayores.find((x) => x.voladizo === voladizo);
      if (!m) d.mayores.push({ luz: L, voladizo, vigueta: id, vano: v.indice });
      else if (L > m.luz) Object.assign(m, { luz: L, vigueta: id, vano: v.indice });
      const punto = (valor: number, e: Pick<ExtremoViga, "s" | "comb" | "pesimos">): PuntoVigueta => ({ valor, vigueta: id, vano: v.indice, s: e.s, comb: e.comb, ...(e.pesimos ? { pesimos: true as const } : {}) });
      for (const z of v.zonas) {
        const lugar = voladizo || z.zona !== "centro" ? "apoyos" : "centro";
        d.positivo = mayor(d.positivo, punto(z.positivo.valor, z.positivo));
        d.negativo[lugar] = mayor(d.negativo[lugar], punto(-z.negativo.valor, z.negativo));
        if (z.cpNegativo) d.cpNegativo = mayor(d.cpNegativo, punto(-z.cpNegativo.valor, z.cpNegativo));
        if (r.valor.axilSinValor) continue;
        const N = [z.positivo, z.negativo, z.cortante, ...(z.interaccion?.inferior ?? []), ...(z.interaccion?.superior ?? [])].map((e) => e.esfuerzos[0] ?? 0);
        if (Math.max(...N) > TRACCION_MINIMA) pendientes.add("el forjado trabaja también a tracción en su plano (una planta sin diafragma rígido o un forjado inclinado), y eso no se comprueba en una chapa colaborante");
        if ((z.interaccion?.compresion?.valor ?? 0) > Nc) pendientes.add(`alguna franja lleva una compresión de más del ${Math.round(100 * COMPRESION_RELEVANTE)} % de fcd·Ac, y eso no se comprueba`);
      }
      if (!cortantes(q, id, v.indice, L, elu.valor, d)) pendientes.add("el cortante de alguna franja no se puede leer");
      if (v.flecha) d.flechas.push({ vigueta: id, vano: v.indice, flecha: v.flecha });
      else if (v.sinFlecha) pendientes.add(v.sinFlecha.replace("la viga no tiene apoyos", "alguna franja no tiene apoyos"));
    }
  }
  d.pendientes = [...pendientes];
  return { valido: true, valor: d, diagnosticos };
}

/** Anota en `d` el rasante y el cortante de momento negativo de un vano, en todas las combinaciones de ELU. false si no se pueden leer. */
function cortantes(q: Consultas, id: string, vano: number, L: number, elu: { nombres: readonly string[]; factores: readonly ArrayLike<number>[] }, d: DemandasChapa): boolean {
  for (let kc = 0; kc < elu.factores.length; kc++) {
    const f = elu.factores[kc]!;
    const comb = elu.nombres[kc]!;
    const lineal = q.sup.esLineal(f);
    const pesimos = lineal ? {} : { pesimos: true as const };
    // (s, |V| y el mayor y el menor momento)
    const est: { s: number; V: number; M: number; m: number }[] = [];
    const r = q.vanoZonas(id, vano, f, [0.25, 0.75], undefined, (_k, s, e, partes) => {
      if (lineal) return void est.push({ s, V: Math.abs(e[2]!), M: e[4]!, m: e[4]! });
      const p = partes();
      est.push({ s, V: Math.abs(p.estatica[2]!) + p.sismo[2]!, M: p.estatica[4]! + p.sismo[4]!, m: p.estatica[4]! - p.sismo[4]! });
    });
    if (!r.valido) return r.diagnosticos.some((y) => y.codigo === SIN_TRAMO);
    const cero = 1e-6 * Math.max(1, ...est.map((x) => Math.abs(x.M)));
    let [Vp, sp, Mp, Vn, sn] = [0, 0, 0, 0, 0];
    est.sort((a, b) => a.s - b.s);
    est.forEach((x, i) => {
      if (x.M > Mp) Mp = x.M;
      if (x.M >= -cero && x.V > Vp) [Vp, sp] = [x.V, x.s];
      if (x.m < -cero && x.V > Vn) [Vn, sn] = [x.V, x.s];
      // Donde el momento cambia de signo entre dos estaciones, el cortante de ese punto
      const y = est[i + 1];
      if (lineal && y && y.s > x.s && x.M * y.M < 0) {
        const V = x.V + ((y.V - x.V) * x.M) / (x.M - y.M);
        if (V > Vp) [Vp, sp] = [V, x.s];
      }
    });
    if (Vn > (d.cortanteNegativo?.valor ?? MINIMO)) d.cortanteNegativo = { valor: Vn, vigueta: id, vano, s: sn, comb, ...pesimos };
    if (!(Vp > MINIMO) || !(Mp > MINIMO)) continue;
    const Ls = Math.max(L / 4, Mp / Vp);
    // Otro par con más cortante y más luz de cortante ya lo cubre
    if (d.rasante.some((x) => x.valor >= Vp && x.Ls >= Ls - 1e-9)) continue;
    d.rasante = d.rasante.filter((x) => !(Vp >= x.valor && Ls >= x.Ls - 1e-9));
    d.rasante.push({ valor: Vp, Ls, vigueta: id, vano, s: sp, comb, ...pesimos });
  }
  return true;
}
