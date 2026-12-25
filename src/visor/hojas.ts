/**
 * JU6 (`docs/fem3d/justificacion.md` §11): las hojas de unas piezas, de sus fichas de Comprobación y sus
 * justificaciones. Las usan la app (pedido `hojas`, por turnos) y la CLI (`fem justificar`).
 */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import { laminasHojas, type ContenidoHoja, type DatosHoja, type Desarrollada } from "../hojas/hoja.ts";
import { pdfLaminas } from "../planos/pdf.ts";
import { datosComprobacion, datosJustificacion, type ComprobacionSuelta, type FichaComprobacion, type FilaModulo, type TipoComprobacion } from "./comprobaciones.ts";
import type { Sesion } from "./sesion.ts";

/** Qué se desarrolla: de cada clase de comprobación, la que manda (y las que no cumplen), o todas. */
export type AlcanceHoja = "mandan" | "todas";

/**
 * La clase de una fila: la misma comprobación en otra zona de la viga, en otro tramo del muro, en otro machón o en
 * otro dintel es la misma. Una regla de armado, también la de la otra cara y la otra dirección.
 */
export function claseFila(f: Pick<FilaModulo, "id" | "regla" | "incendio">): string {
  // Las de incendio, una sola clase: de ellas va la que manda
  if (f.incendio) return "incendio";
  const id = f.id
    .replace(/^(machon|dintel)\/[^/]+\//, "$1/")
    .replace(/(^|\/)(inicio|centro|fin)\//, "$1")
    .replace(/^T\d+(-T\d+)?:/, "")
    .replace(/^hueco-\d+-/, "hueco-");
  return f.regla ? id.slice(id.lastIndexOf("/") + 1).replace(/-(izquierda|derecha)$/, "") : id;
}

const peso = (f: FilaModulo) => (f.informativa ? -1 : f.estado === "fail" ? 1e9 + (f.aprovechamiento ?? 0) : (f.aprovechamiento ?? 0));

/** Las filas de la hoja: las de la tabla y, de ellas, las que se desarrollan (las reglas de armado, sólo si no cumplen). */
export function filasDeHoja(filas: readonly FilaModulo[], alcance: AlcanceHoja): { tabla: FilaModulo[]; desarrollar: FilaModulo[] } {
  const mayor = new Map<string, FilaModulo>();
  for (const f of filas) {
    const m = mayor.get(claseFila(f));
    if (!m || peso(f) > peso(m)) mayor.set(claseFila(f), f);
  }
  const falla = (f: FilaModulo) => f.estado === "fail" && !f.informativa;
  const elegidas = alcance === "todas" ? [...filas] : filas.filter((f) => falla(f) || mayor.get(claseFila(f)) === f);
  // Las que no cumplen, primero; luego las de esfuerzos por aprovechamiento; detrás, las reglas y los datos
  const orden = (f: FilaModulo) => (falla(f) ? 0 : f.informativa ? 3 : f.regla && !f.incendio ? 2 : 1);
  const tabla = elegidas.sort((a, b) => orden(a) - orden(b) || (b.aprovechamiento ?? 1e9) - (a.aprovechamiento ?? 1e9));
  // Las de incendio con esfuerzos llevan todas la misma sección quemada: basta con el desarrollo de la peor
  const repetida = (f: FilaModulo) => alcance !== "todas" && !!f.incendio && !f.regla && mayor.get("incendio") !== f;
  return { tabla, desarrollar: tabla.filter((f) => orden(f) < 2 && !repetida(f)) };
}

export interface PiezaHoja {
  tipo: TipoComprobacion;
  clave: string;
}

export interface AvanceHojas {
  hechas: number;
  total: number;
  pieza: string;
}

/** El contenido de cada hoja, por pasos: tras cada comprobación desarrollada. Lo que falla de una pieza, en `diagnosticos`. */
export function* pasosHojas(s: Sesion | ComprobacionSuelta, piezas: readonly PiezaHoja[], alcance: AlcanceHoja, armado: ArmadoProyecto | undefined): Generator<AvanceHojas, { hojas: ContenidoHoja[]; diagnosticos: Diagnostico[] }> {
  const diagnosticos: Diagnostico[] = [];
  const fichas: { tipo: TipoComprobacion; ficha: FichaComprobacion; filas: ReturnType<typeof filasDeHoja> }[] = [];
  for (const p of piezas) {
    const f = datosComprobacion(s, p.tipo, p.clave, armado);
    if (f.valido) fichas.push({ tipo: p.tipo, ficha: f.valor, filas: filasDeHoja(f.valor.filas, alcance) });
    else diagnosticos.push(...f.diagnosticos);
  }
  const total = fichas.reduce((t, f) => t + f.filas.desarrollar.length, 0);
  let hechas = 0;
  const hojas: ContenidoHoja[] = [];
  for (const { tipo, ficha, filas } of fichas) {
    const desarrolladas: Desarrollada[] = [];
    for (const fila of filas.desarrollar) {
      yield { hechas: hechas++, total, pieza: ficha.clave };
      const j = datosJustificacion(s, tipo, ficha.clave, fila, armado);
      desarrolladas.push({ fila, justificacion: j.valido ? j.valor : { error: j.diagnosticos.map((d) => d.mensaje).join(" ") } });
    }
    hojas.push({ tipo, ficha, filas: filas.tabla, total: ficha.filas.length, desarrolladas });
  }
  return { hojas, diagnosticos };
}

export interface PdfHojas {
  bytes: Uint8Array;
  paginas: number;
}

export type Letras = { regularTtf: string; negritaTtf: string };
/** Los TTF que van dentro del PDF: sólo se cargan al hacer uno. */
export const letrasHojas = async (): Promise<Letras> => {
  const { regularTtf, negritaTtf } = await import("../planos/fuentes/arimoTtf.ts");
  return { regularTtf, negritaTtf };
};

export function pdfHojas(hojas: readonly ContenidoHoja[], letras: Letras, o: DatosHoja = {}): PdfHojas {
  const laminas = laminasHojas(hojas, o);
  return { bytes: pdfLaminas(laminas, letras, [o.obra, "Hojas de comprobación"].filter(Boolean).join(" · ")), paginas: laminas.length };
}
