/**
 * Un segundo análisis modal con elementos añadidos (fase ES4, `docs/fem3d/escaleras.md` §15).
 *
 * `modelo.modal.alternativa` son elementos que no están en el modelo (nudos, barras, láminas, apoyos y
 * restricciones, con sus índices contados tras los del modelo) y que pueden trabajar en el sismo: una
 * escalera unida a los forjados. Se calculan aparte los modos del modelo con ellos, con las mismas cargas
 * y por tanto la misma masa, y de cada modo se devuelve lo del modelo tal como es.
 *
 * Vale porque los elementos del modelo son los mismos en los dos análisis, y van delante: con los
 * desplazamientos del segundo, sus esfuerzos (los de extremo, las fuerzas nodales k·u, los cortes y los
 * campos) son los que tienen con lo añadido trabajando. Así esos modos son unos casos base más. Lo de los
 * elementos añadidos va detrás, en `ModoVibracion.anejo`.
 *
 * Si sus barras sólo pueden comprimirse (`soloComprimen`), hay un tercer análisis sin ellas, en la alternativa de la alternativa: sólo se
 * lee lo de los elementos añadidos, así que sus modos no guardan nada del modelo.
 */
import type { ElementosAnadidos, ModeloAnalitico, ModoVibracion, ResultadoCalculo, ResultadoModal } from "./modelo.ts";

/** El modelo con los elementos de su alternativa dentro; null si no la lleva. */
export function modeloAlternativo(m: ModeloAnalitico): ModeloAnalitico | null {
  const a = m.modal?.alternativa;
  if (!a) return null;
  const { alternativa: _, ...modal } = m.modal!;
  const nivel = modal.nudos ? { nudos: { ...modal.nudos, nivel: Int32Array.from({ length: m.nudos.length + a.nudos.length }, (_, i) => (i < m.nudos.length ? modal.nudos!.nivel[i]! : -1)) } } : {};
  return {
    ...m,
    nudos: [...m.nudos, ...a.nudos],
    barras: [...(m.barras ?? []), ...(a.barras ?? [])],
    laminas: [...(m.laminas ?? []), ...(a.laminas ?? [])],
    apoyos: [...(m.apoyos ?? []), ...(a.apoyos ?? [])],
    restricciones: [...(m.restricciones ?? []), ...(a.restricciones ?? [])],
    modal: { ...modal, ...nivel },
  };
}

/** Los elementos añadidos sin sus barras, que sólo comprimen; null si no es el caso. */
export function sinBarras(a: ElementosAnadidos): ElementosAnadidos | null {
  if (!a.soloComprimen || !a.barras?.length) return null;
  const { soloComprimen: _, ...resto } = a;
  // Un nudo que sólo tocaban las barras (el pie de un murete) se queda quieto: no tiene rigidez
  const vivos = new Set([...(a.laminas ?? []).flatMap((l) => [...l.nudos])]);
  const atados = new Set((a.restricciones ?? []).flatMap((r) => [...r.esclavos]));
  const fijos = new Set((a.apoyos ?? []).map((x) => x.nudo));
  const sueltos = [...new Set(a.barras.flatMap((b) => [...b.nudos]))].filter((n) => !vivos.has(n) && !atados.has(n) && !fijos.has(n));
  return { ...resto, barras: [], apoyos: [...(a.apoyos ?? []), ...sueltos.map((nudo) => ({ nudo, coartados: [true, true, true, true, true, true] as const }))] };
}

const NADA = new Float64Array(0);

/** Los modos de un modelo alternativo, con los vectores de los nudos y los elementos de `m`; lo demás, en su anejo. `soloAnejo`: nada de `m`. */
function recortar(m: ModeloAnalitico, a: ElementosAnadidos, r: ResultadoModal, soloAnejo = false): ResultadoModal {
  const [nn, nb, nl] = [m.nudos.length, m.barras?.length ?? 0, m.laminas?.length ?? 0];
  const modo = (x: ModoVibracion): ModoVibracion => {
    const [u, reac, b, l] = [6 * nn, 6 * nn, 12 * nb, 8 * nl];
    const anejo = new Float64Array(largoAnejo(a));
    let o = 0;
    for (const v of [x.u.subarray(u), x.reacciones.subarray(reac), x.esfuerzosBarras.subarray(b), x.esfuerzosLaminas.subarray(l)]) {
      anejo.set(v, o);
      o += v.length;
    }
    if (soloAnejo) return { ...x, u: NADA, reacciones: NADA, esfuerzosBarras: NADA, esfuerzosLaminas: NADA, anejo };
    return { ...x, u: x.u.slice(0, u), reacciones: x.reacciones.slice(0, reac), esfuerzosBarras: x.esfuerzosBarras.slice(0, b), esfuerzosLaminas: x.esfuerzosLaminas.slice(0, l), anejo };
  };
  return { ...r, modos: r.modos.map(modo), ...(r.complementos ? { complementos: r.complementos.map(modo) } : {}) };
}

/** Lo que mide un anejo: 12 por nudo (desplazamientos y reacciones), 12 por barra y 8 por lámina. */
export const largoAnejo = (a: ElementosAnadidos): number => 12 * a.nudos.length + 12 * (a.barras?.length ?? 0) + 8 * (a.laminas?.length ?? 0);

/** Las partes de un anejo, sin copiar. */
export function partesAnejo(a: ElementosAnadidos, v: Float64Array): { u: Float64Array; reacciones: Float64Array; barras: Float64Array; laminas: Float64Array } {
  const [n, b] = [6 * a.nudos.length, 12 * (a.barras?.length ?? 0)];
  return { u: v.subarray(0, n), reacciones: v.subarray(n, 2 * n), barras: v.subarray(2 * n, 2 * n + b), laminas: v.subarray(2 * n + b) };
}

/** Un cálculo válido con el segundo análisis, si el modelo lo pide. Si éste falla, el aviso dice por qué y no hay alternativa. */
export function conAlternativa(m: ModeloAnalitico, r: ResultadoCalculo, calcular: (m: ModeloAnalitico) => ResultadoCalculo): ResultadoCalculo {
  if (!r.valido || !r.modal) return r;
  const otro = modeloAlternativo(m);
  if (!otro) return r;
  const a = m.modal!.alternativa!;
  const porque = (y: ResultadoCalculo) => y.diagnosticos.find((d) => d.severidad === "error")?.mensaje ?? "no da modos";
  const x = calcular(otro);
  if (x.valido && x.modal) {
    const alternativa = recortar(m, a, x.modal);
    const sin = sinBarras(a);
    if (!sin) return { ...r, modal: { ...r.modal, alternativa } };
    const y = calcular(modeloAlternativo({ ...m, modal: { ...m.modal!, alternativa: sin } })!);
    if (y.valido && y.modal) return { ...r, modal: { ...r.modal, alternativa: { ...alternativa, alternativa: recortar(m, sin, y.modal, true) } } };
    return { ...r, modal: { ...r.modal, alternativa }, diagnosticos: [...r.diagnosticos, { codigo: "modal/alternativa", severidad: "aviso", mensaje: `No se han podido calcular los modos con las escaleras dentro y sin sus muretes: ${porque(y)}` }] };
  }
  const motivo = porque(x);
  return { ...r, diagnosticos: [...r.diagnosticos, { codigo: "modal/alternativa", severidad: "aviso", mensaje: `No se han podido calcular los modos con las escaleras dentro: ${motivo}` }] };
}
