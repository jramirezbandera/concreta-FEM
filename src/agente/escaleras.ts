/**
 * Fase ES: lo que da `fem consultar escaleras` (`docs/fem3d/escaleras.md`). Por escalera y planta, sus
 * franjas de 1 m con el momento, el cortante y la reacción de cada apoyo, y lo que baja por el murete del
 * rellano y lo que llega al terreno en el arranque. Las reacciones, además, por caso: son las cargas que el
 * edificio lleva ya puestas.
 *
 * No necesita los resultados del edificio: una escalera se calcula aparte (`src/compilador/escaleras.ts`), y
 * de las combinaciones sólo cuentan los factores de sus tres casos.
 */
import type { Consultas } from "../compilador/consultas.ts";
import { MENSAJE_SIN_COMPROBAR, type EscaleraCalculada, type FranjaEscalera } from "../compilador/escaleras.ts";
import type { Vec2 } from "../compilador/fisico.ts";
import { cortante, estacionesViga, momento } from "../compilador/vigaQuebrada.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import type { ConjuntoCombinaciones } from "./combinaciones.ts";
import type { Respuesta } from "./consultas.ts";

/** Un valor, dónde (m desde el principio de la franja, en planta) y con qué combinación. */
export interface ExtremoFranja {
  v: number;
  x: number;
  comb: string;
}

export interface FranjaConsulta {
  franja: FranjaEscalera["id"];
  /** Largo y ancho en planta, m. */
  largo: number;
  ancho: number;
  /** kN·m por metro de ancho: Mpos, tracción abajo; Mneg, arriba. */
  Mpos: ExtremoFranja;
  Mneg: ExtremoFranja;
  /** El mayor cortante, kN por metro de ancho. */
  V: ExtremoFranja;
  /** Reacciones, kN por metro de apoyo: por caso y la mayor de las combinaciones. */
  apoyos: { apoyo: string; x: number; linea: readonly [Vec2, Vec2]; casos: Record<string, number>; max: { v: number; comb: string } }[];
}

export interface EscaleraConsulta {
  escalera: string;
  casos: { peso: string; muertas: string; uso: string };
  pisos: { de: string; a: string; tabica: number; zRellano: number | null; total: Record<string, number>; franjas: FranjaConsulta[] }[];
  /** Lo que baja por el murete del rellano hasta su pie, con su peso, kN/m. */
  murete?: { linea: readonly [Vec2, Vec2]; pie: string; alTerreno: boolean; altura: number; casos: Record<string, number>; max: { v: number; comb: string } }[];
  /** Lo que llega al terreno en el arranque, kN/m: la zapata de la escalera (el programa no la comprueba). */
  arranque?: { linea: readonly [Vec2, Vec2]; casos: Record<string, number>; max: { v: number; comb: string } };
}

const APOYO: Record<string, string> = { abajo: "arranque", arriba: "llegada", rellano: "rellano", lado: "lado del rellano", otra: "el rellano, que va de lado a lado" };

export function escaleras(q: Consultas, conjunto: ConjuntoCombinaciones, o: { id?: string } = {}): Respuesta<EscaleraConsulta[]> {
  const todas = q.escaleras;
  const mal = (codigo: string, mensaje: string): Respuesta<EscaleraConsulta[]> => ({ valido: false, diagnosticos: [{ codigo, severidad: "error", mensaje, ids: [] }] });
  if (!todas.length) return mal("consulta/sin-escaleras", "El modelo no tiene escaleras.");
  const xs = o.id ? todas.filter((x) => x.escalera.id === o.id) : todas;
  if (!xs.length) return mal("consulta/objeto", `No hay ninguna escalera «${o.id}». Las del modelo: ${todas.map((x) => x.escalera.id).join(", ")}.`);
  const diagnosticos: Diagnostico[] = [
    {
      codigo: "escalera/sin-comprobar",
      severidad: "aviso",
      mensaje: MENSAJE_SIN_COMPROBAR,
      ids: xs.map((x) => x.escalera.id),
    },
  ];
  return { valido: true, valor: xs.map((x) => una(q, conjunto, x)), diagnosticos };
}

function una(q: Consultas, conjunto: ConjuntoCombinaciones, x: EscaleraCalculada): EscaleraConsulta {
  const k = x.casos.map((id) => q.fisico.casos.findIndex((c) => c.id === id));
  const combs = conjunto.factores.map((f, i) => ({ nombre: conjunto.nombres[i]!, f: k.map((j) => f[j]!) }));
  const suma = (f: readonly number[], v: readonly number[]) => v.reduce((s, y, i) => s + f[i]! * y, 0);
  const porCaso = (v: readonly number[]) => {
    const r: Record<string, number> = {};
    v.forEach((y, i) => (r[x.casos[i]!] = (r[x.casos[i]!] ?? 0) + y));
    return r;
  };
  const mayor = (v: readonly number[]) => {
    let r = { v: -Infinity, comb: "" };
    for (const c of combs) {
      const y = suma(c.f, v);
      if (y > r.v) r = { v: y, comb: c.nombre };
    }
    return r;
  };
  const franja = (f: FranjaEscalera): FranjaConsulta => {
    let [Mpos, Mneg, V]: ExtremoFranja[] = [
      { v: 0, x: 0, comb: "" },
      { v: 0, x: 0, comb: "" },
      { v: 0, x: 0, comb: "" },
    ] as [ExtremoFranja, ExtremoFranja, ExtremoFranja];
    for (const s of estacionesViga(f.viga, 0.05)) {
      const M = x.casos.map((_, i) => momento(f.viga, i, s));
      const Vs = (["izquierda", "derecha"] as const).map((l) => x.casos.map((_, i) => cortante(f.viga, i, s, l)));
      for (const c of combs) {
        const m = suma(c.f, M);
        if (m > Mpos!.v) Mpos = { v: m, x: s, comb: c.nombre };
        if (m < Mneg!.v) Mneg = { v: m, x: s, comb: c.nombre };
        for (const v of Vs) {
          const y = Math.abs(suma(c.f, v));
          if (y > V!.v) V = { v: y, x: s, comb: c.nombre };
        }
      }
    }
    return {
      franja: f.id,
      largo: f.viga.largo,
      ancho: f.ancho,
      Mpos: Mpos!,
      Mneg: Mneg!,
      V: V!,
      apoyos: f.apoyos.map((a, i) => {
        const l = Math.hypot(a.linea[1][0] - a.linea[0][0], a.linea[1][1] - a.linea[0][1]);
        const v = f.reacciones.map((r) => (r[i]! * f.ancho) / l);
        return { apoyo: APOYO[a.tipo]!, x: a.x, linea: a.linea, casos: porCaso(v), max: mayor(v) };
      }),
    };
  };
  return {
    escalera: x.escalera.id,
    casos: { peso: x.casos[0], muertas: x.casos[1], uso: x.casos[2] },
    pisos: x.pisos.map((p) => ({ de: p.abajo, a: p.arriba, tabica: p.tabica, zRellano: p.zRellano, total: porCaso(p.total), franjas: p.franjas.map(franja) })),
    ...(x.murete.length ? { murete: x.murete.map((m) => ({ linea: m.linea, pie: m.pie, alTerreno: m.terreno, altura: m.altura, casos: porCaso(m.porMetro), max: mayor(m.porMetro) })) } : {}),
    ...(x.arranque ? { arranque: { linea: x.arranque.linea, casos: porCaso(x.arranque.porMetro), max: mayor(x.arranque.porMetro) } } : {}),
  };
}
