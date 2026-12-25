/**
 * Resultados · Escaleras (`docs/fem3d/escaleras.md` §13): los esfuerzos, la flecha y lo que cada escalera deja en sus
 * apoyos. Los extremos y las reacciones son los de `fem consultar escaleras`; las envolventes, los momentos de sus
 * franjas en cada estación, a lo largo de la escalera desarrollada.
 *
 * Puro: sin IO.
 */
import { escaleras, type EscaleraConsulta, type ExtremoFranja } from "../agente/escaleras.ts";
import type { Escalera } from "../compilador/fisico.ts";
import { largoRellano } from "../compilador/plantaEscalera.ts";
import { estacionesViga, flechasUnidad, momento } from "../compilador/vigaQuebrada.ts";
import { rcElasticModulusMPa } from "../comprobaciones/concreta/lib/frame-core/sections.ts";
import type { Combinaciones, Resultado } from "./datos.ts";
import { resumenConjunto } from "./datos.ts";
import type { EleccionCombinaciones, Sesion } from "./sesion.ts";

export interface TramoEscalera {
  id: "1" | "2" | "3" | "rellano";
  nombre: string;
  /** En una sección desarrollada, dónde empieza y hacia dónde va (la del último tramo se cuenta desde su llegada); en la del rellano de lado a lado, null. */
  x0: number | null;
  sentido: 1 | -1;
  /** Momento por metro de ancho, kN·m/m, en cada estación de la sección: el mayor con la cara de abajo traccionada y con la de arriba (negativo). */
  M: { x: number; max: number; min: number }[];
  Mpos: ExtremoFranja;
  Mneg: ExtremoFranja;
  V: ExtremoFranja;
  /** La mayor flecha elástica, con la sección entera, mm hacia abajo. */
  flecha: { mm: number; luz: number; comb: string } | null;
  /** Lo que deja en cada apoyo, kN por metro de él, y dónde está en la sección desarrollada. */
  apoyos: { nombre: string; x: number | null; v: number; comb: string }[];
}

export interface PisoResultado {
  de: string;
  a: string;
  escalera: Escalera;
  alto: number;
  tabica: number;
  tramos: TramoEscalera[];
}

export interface EscaleraResultado {
  id: string;
  nombre: string | null;
  pisos: PisoResultado[];
  murete: NonNullable<EscaleraConsulta["murete"]>;
  arranque: EscaleraConsulta["arranque"] | null;
}

export interface DatosEscaleras {
  combinaciones: Combinaciones;
  desplazamientos: Combinaciones | null;
  escaleras: EscaleraResultado[];
}

const NOMBRE = { "1": "Primer tramo", "2": "Segundo tramo", "3": "Tercer tramo", rellano: "Rellano, de lado a lado" } as const;

export function datosEscaleras(s: Sesion, eleccion: EleccionCombinaciones): Resultado<DatosEscaleras> {
  const q = s.q;
  if (!q) return { valido: false, diagnosticos: [{ codigo: "visor/sin-resultados", severidad: "error", mensaje: "No hay resultados de esta huella.", ids: [] }] };
  const conj = s.conjunto(eleccion, "esfuerzos");
  if (!conj.valido) return conj;
  const des = s.conjunto(eleccion, "desplazamientos");
  if (!q.escaleras.length) return { valido: true, valor: { combinaciones: resumenConjunto(conj.valor), desplazamientos: des.valido ? resumenConjunto(des.valor) : null, escaleras: [] } };
  const r = escaleras(q, conj.valor);
  if (!r.valido) return r;
  const valor = r.valor.map((x): EscaleraResultado => {
    const c = q.escaleras.find((y) => y.escalera.id === x.escalera)!;
    const E = c.escalera;
    const k = c.casos.map((id) => q.fisico.casos.findIndex((y) => y.id === id));
    /** Los factores de sus tres casos, sin repetir las combinaciones que sólo cambian en el viento o el sismo. */
    const suyos = (f: readonly ArrayLike<number>[], nombres: readonly string[]) => {
      const m = new Map<string, { f: number[]; nombre: string }>();
      f.forEach((y, i) => {
        const z = k.map((j) => y[j]!);
        if (!m.has(z.join())) m.set(z.join(), { f: z, nombre: nombres[i]! });
      });
      return [...m.values()];
    };
    const [elu, els] = [suyos(conj.valor.factores, conj.valor.nombres), des.valido ? suyos(des.valor.factores, des.valor.nombres) : []];
    const suma = (f: readonly number[], v: readonly number[]) => v.reduce((t, y, i) => t + f[i]! * y, 0);
    const mat = q.fisico.materiales.find((y) => y.id === E.material);
    // kN·m² por metro de ancho
    const EI = mat?.tipo === "hormigon" ? (rcElasticModulusMPa(mat.fck) * 1000 * E.canto ** 3) / 12 : null;
    return {
      id: E.id,
      nombre: E.nombre ?? null,
      murete: x.murete ?? [],
      arranque: x.arranque ?? null,
      pisos: x.pisos.map((p, i): PisoResultado => {
        const pc = c.pisos[i]!;
        const e = pc.escalera;
        const largo = e.tabicas.reduce((t, n) => t + (n - 1) * e.huella, 0) + (e.tabicas.length - 1) * largoRellano(e);
        return {
          de: p.de,
          a: p.a,
          escalera: e,
          alto: pc.altura,
          tabica: p.tabica,
          tramos: p.franjas.map((f, j): TramoEscalera => {
            const v = pc.franjas[j]!.viga;
            const vuelve = f.franja !== "1" && f.franja === String(e.tabicas.length);
            // El de en medio de una en C va de centro a centro de los rellanos
            const x0 = vuelve ? largo : f.franja === "2" ? (e.tabicas[0]! - 1) * e.huella + e.ancho / 2 : 0;
            const en = (y: number) => (vuelve ? x0 - y : x0 + y);
            const M = estacionesViga(v, 0.1).map((y) => {
              const m = c.casos.map((_, n) => momento(v, n, y));
              const ms = elu.map((z) => suma(z.f, m));
              return { x: en(y), max: Math.max(0, ...ms), min: Math.min(0, ...ms) };
            });
            let flecha: TramoEscalera["flecha"] = null;
            if (EI !== null && els.length) {
              const xs = Array.from({ length: 41 }, (_, n) => (v.largo * n) / 40);
              const ys = c.casos.map((_, n) => flechasUnidad(v, n, xs));
              for (const z of els) xs.forEach((_, n) => { const mm = (1000 * suma(z.f, ys.map((y) => y[n]!))) / EI; if (!flecha || mm > flecha.mm) flecha = { mm, luz: v.apoyos[v.apoyos.length - 1]! - v.apoyos[0]!, comb: z.nombre }; });
            }
            return {
              id: f.franja,
              nombre: e.tabicas.length < 2 || (e.forma === "recta" && f.franja === "1" && p.franjas.length < 2) ? "Losa" : NOMBRE[f.franja],
              x0: f.franja === "rellano" ? null : x0,
              sentido: vuelve ? -1 : 1,
              M: vuelve ? M.reverse() : M,
              Mpos: f.Mpos,
              Mneg: f.Mneg,
              V: f.V,
              flecha,
              apoyos: f.apoyos.filter((a) => a.apoyo !== "el rellano, que va de lado a lado").map((a) => ({ nombre: a.apoyo, x: f.franja === "rellano" ? null : en(a.x), v: a.max.v, comb: a.max.comb })),
            };
          }),
        };
      }),
    };
  });
  return { valido: true, valor: { combinaciones: resumenConjunto(conj.valor), desplazamientos: des.valido ? resumenConjunto(des.valor) : null, escaleras: valor } };
}
