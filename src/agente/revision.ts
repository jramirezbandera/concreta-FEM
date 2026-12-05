/**
 * Revisión de un proyecto calculado (A3, regla A3 de `docs/fem3d/agente.md`): las comprobaciones de
 * sensatez (`sensatez.ts`, `sensatezResultados.ts`) y el informe (`informe.ts`).
 *
 * No hay firma (decisión del usuario, 2026-11-05): el informe es la revisión de sensatez del modelo
 * y de sus resultados, no algo que se firme. Va ligado a la huella: si el proyecto cambia, se rehace.
 *
 * Puro: la CLI escribe los ficheros.
 */
import type { ResultadoCompilacion } from "../compilador/compilar.ts";
import type { Consultas } from "../compilador/consultas.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import { modos as consultaModos, resumen, segundoOrden as consultaSegundoOrden, sismo as consultaSismo, type ModosAgente, type Resumen, type SegundoOrdenAgente, type SismoAgente } from "./consultas.ts";
import { basePorMetro } from "./muros.ts";
import { calcularViento, type VientoCalculado } from "../compilador/viento.ts";
import type { ImperfeccionCalculada } from "../compilador/imperfeccion.ts";
import { documentoInforme, html, markdown, type Bloque, type ComprobacionesInforme, type ReaccionBase } from "./informe.ts";
import type { Proyecto } from "./proyecto.ts";
import { sensatezModelo, type Comprobacion, type DesglosePesoPropio, type PesoCalculado } from "./sensatez.ts";
import { conjuntosSensatez, sensatezResultados, type SensatezResultados, type TramoComparado } from "./sensatezResultados.ts";
import { escenaASvg } from "./render/svg.ts";
import { vistaModelo } from "./render/modelo.ts";
import { ResultadosRender, vistaCampo } from "./render/resultados.ts";

export interface Revision {
  comprobaciones: Comprobacion[];
  pesoPropio: DesglosePesoPropio | null;
  tributaria: TramoComparado[];
  /** Los avisos de sensatez, en el orden de las comprobaciones. */
  avisos: Diagnostico[];
  documento: Bloque[];
  markdown: string;
  html: string;
}

/**
 * `comprobaciones` (CO6): las del armado del proyecto, hechas fuera (`comprobacionesInforme` del visor:
 * la CLI y la app, con la misma caché que la pestaña Comprobación). Sin ellas, el informe no las lleva.
 */
type DatosRevisar = { motor: string; diagnosticos: readonly Diagnostico[]; equilibrio: readonly { id: string; fuerzas: number; momentos: number }[]; resumen?: Resumen; comprobaciones?: ComprobacionesInforme };

/** Lo que una revisión necesita de los resultados (lo que más cuesta), para componerla una o más veces. */
export interface RevisionPreparada {
  res: Resumen;
  resultados: SensatezResultados;
  figuras: { titulo: string; svg: string }[];
  cimentacion: ReaccionBase[];
  /** VS4: las acciones del programa (null sin ellas). */
  programa: { viento: VientoCalculado | null; modos: ModosAgente | null; sismo: SismoAgente | null; /** IG: la imperfección geométrica global del cálculo, si la lleva. */ imperfeccion?: ImperfeccionCalculada | null; /** SO: con hipótesis horizontales (del programa o escritas). */ segundoOrden: SegundoOrdenAgente | null } | null;
  otros: Omit<DatosRevisar, "resumen" | "comprobaciones">;
}

/**
 * Comprueba y arma el informe. `q`: las consultas del cálculo de `c`; `diagnosticos`, los avisos de
 * la compilación y del cálculo; `equilibrio`, el de cada caso; `resumen`, el de `c` si ya se tiene
 * (el visor lo hace al compilar; en el edificio objetivo, ~0,5 s).
 */
export function revisar(p: Proyecto, c: Extract<ResultadoCompilacion, { valido: true }>, q: Consultas, datos: DatosRevisar): Revision {
  return componerRevision(p, c, prepararRevision(p, c, q, datos), undefined, datos.comprobaciones);
}

/** La parte de `revisar` que sale de los resultados: la sensatez de los resultados, las figuras y la cimentación. */
export function prepararRevision(p: Proyecto, c: Extract<ResultadoCompilacion, { valido: true }>, q: Consultas, datos: DatosRevisar): RevisionPreparada {
  const { resumen: dado, comprobaciones: _c, ...otros } = datos;
  const res = dado ? { valido: true as const, valor: dado } : resumen(p, c);
  if (!res.valido) throw new Error("revisar: el resumen de un modelo compilado no puede fallar");
  return { res: res.valor, resultados: sensatezResultados(q, res.valor, p.opciones), figuras: figurasInforme(p, c, q, res.valor), cimentacion: cimentacion(q), programa: programa(p, q), otros };
}

/**
 * El informe de una revisión preparada, con la sensatez del modelo. `pesoCalculado`: sin darlo, el
 * peso propio calculado se compila (como `revisar`, el mismo informe byte a byte); `"pendiente"`, la
 * revisión sale antes, con esa comprobación pendiente (la Revisión de la app la enseña así y luego
 * pide la final). `armado` (CO6): las comprobaciones del armado; `"pendiente"`, mientras la app las comprueba.
 */
export function componerRevision(p: Proyecto, c: Extract<ResultadoCompilacion, { valido: true }>, prep: RevisionPreparada, pesoCalculado?: PesoCalculado, armado?: ComprobacionesInforme | "pendiente"): Revision {
  const { res, resultados, figuras } = prep;
  const modelo = sensatezModelo(p.modelo, p.opciones, res, pesoCalculado);
  const documento = documentoInforme({ proyecto: p, huella: c.huella, resumen: res, hipotesis: c.hipotesis, modelo, resultados, cimentacion: prep.cimentacion, figuras, ...(prep.programa ? { programa: prep.programa } : {}), ...(armado ? { comprobaciones: armado } : {}), ...prep.otros });
  const comprobaciones = [...modelo.comprobaciones, ...resultados.comprobaciones];
  return {
    comprobaciones,
    pesoPropio: modelo.pesoPropio,
    tributaria: resultados.tributaria,
    avisos: comprobaciones.flatMap((x) => x.avisos),
    documento,
    markdown: markdown(documento),
    html: html(documento),
  };
}

/**
 * Figuras del informe (A4, criterio 5): por cada planta con losas o paños, su vista `modelo` y, si
 * tiene losas, la `uz` en las combinaciones de las flechas de A3 (la que gobierna en la planta).
 */
export function figurasInforme(p: Proyecto, c: Extract<ResultadoCompilacion, { valido: true }>, q: Consultas, res: Resumen): { titulo: string; svg: string }[] {
  const f = p.modelo;
  const cj = conjuntosSensatez(q, res).flechas;
  const rr = new ResultadosRender(q, c);
  const d = { nombre: p.nombre, huella: c.huella };
  const r: { titulo: string; svg: string }[] = [];
  for (const pl of f.plantas) {
    const losas = (f.losas ?? []).some((l) => l.planta === pl.id);
    if (!losas && !(f.panos ?? []).some((x) => x.planta === pl.id)) continue;
    r.push({ titulo: `Planta ${pl.id}: modelo`, svg: escenaASvg(vistaModelo(f, pl.id, d)).svg });
    if (losas && cj) {
      // La flecha: con varias combinaciones, su envolvente mínima en cada nudo (UI-1)
      const e = vistaCampo(rr, pl.id, "uz", cj, d, {}, "min");
      const de = (env: string) => (cj.factores.length > 1 ? `envolvente ${env} de ${cj.descripcion}` : (cj.nombres[0] ?? cj.descripcion));
      r.push({ titulo: `Planta ${pl.id}: uz (mm), ${de("mínima")}`, svg: escenaASvg(e).svg });
      // LC2: con una losa de cimentación, la tensión en el terreno (la máxima y, si despega en algo, la mínima)
      if ((f.losas ?? []).some((l) => l.planta === pl.id && l.cimentacion)) {
        const max = vistaCampo(rr, pl.id, "sigma", cj, d, {}, "max");
        r.push({ titulo: `Planta ${pl.id}: σ del terreno (kN/m²), ${de("máxima")}`, svg: escenaASvg(max).svg });
        const min = vistaCampo(rr, pl.id, "sigma", cj, d, {}, "min");
        if ((min.mapa?.minimo ?? 0) < 0) r.push({ titulo: `Planta ${pl.id}: σ del terreno (kN/m²), ${de("mínima")}: lo que despega`, svg: escenaASvg(min).svg });
      }
    }
  }
  return r;
}

/** Reacciones de cada pilar, muro y apoyo con base, en el orden del modelo (las cargas en cimentación del informe). */
export function cimentacion(q: Consultas): ReaccionBase[] {
  // Con las bases de la compilación (LC-c) y las losas de cimentación al final
  const objetos: [string, ReaccionBase["tipo"]][] = q.objetosReaccion().map((x) => [x.id, x.tipo]);
  const r: ReaccionBase[] = [];
  for (const [id, tipo] of objetos) {
    const x = q.reacciones(id);
    if (!x.valido || !x.valor.nudos) continue;
    // MU2: la base de un muro, también por metro
    const pm = tipo === "muro" ? basePorMetro(q, id) : null;
    r.push({
      id,
      tipo,
      punto: x.valor.punto,
      R: x.valor.resultante,
      ...(pm?.length ? { porMetro: pm.map((t) => ({ tramo: t.tramo, largo: t.largo, media: Array.from(t.media), maximo: Array.from(t.media, (_, k) => Math.max(...t.ventanas.map((w) => w.fz[k]!))) })) } : {}),
    });
  }
  return r;
}

/** VS4: lo que las acciones del programa dan en este cálculo, para el informe (null sin acciones). */
function programa(p: Proyecto, q: Consultas): RevisionPreparada["programa"] {
  const a = p.modelo.acciones;
  // SO: el segundo orden global, también con hipótesis horizontales escritas a mano
  const so = consultaSegundoOrden(q, { top: 12 });
  const imperfeccion = q.imperfeccion();
  if (!a?.viento && !a?.sismo && !so.valido && !imperfeccion) return null;
  const viento = a?.viento ? (calcularViento(p.modelo)?.viento ?? null) : null;
  const m = a?.sismo ? consultaModos(q, { top: 12 }) : null;
  const s = a?.sismo ? consultaSismo(q, { todos: true }) : null;
  return { viento, modos: m?.valido ? m.valor : null, sismo: s?.valido ? s.valor : null, ...(imperfeccion ? { imperfeccion } : {}), segundoOrden: so.valido ? so.valor : null };
}
