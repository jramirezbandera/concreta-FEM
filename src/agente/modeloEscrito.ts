/**
 * Fase ZT: el modelo como lo escribió el ingeniero, frente al que se calcula. La cimentación en el
 * cálculo (`modeloCalculo`) añade las zapatas (losas `Z-…`, sin peso) y las vigas de cimentación
 * (`C-…`) y quita la base de sus pilares. La sensatez de los datos (pesos propios, casi alineados,
 * pilares, bordes, carga por m² de planta) se mira en el modelo escrito: lo añadido no es un dato
 * del ingeniero, y sus avisos (una zapata «sin peso propio») taparían los de verdad.
 *
 * Va por la identidad del objeto, como `conCimentacion` con las consultas: el modelo del cálculo
 * recuerda de qué modelo escrito sale, sin cambiar la firma de quien lo recibe.
 */
import type { ModeloFisico } from "../compilador/fisico.ts";

const ESCRITO = new WeakMap<ModeloFisico, ModeloFisico>();

/** Apunta que `calculo` sale de `escrito`; devuelve `calculo`. */
export function registrarEscrito(calculo: ModeloFisico, escrito: ModeloFisico): ModeloFisico {
  if (calculo !== escrito) ESCRITO.set(calculo, escrito);
  return calculo;
}

/** El modelo escrito del que sale `f` (el mismo `f` si no es un modelo del cálculo). */
export function modeloEscrito(f: ModeloFisico): ModeloFisico {
  return ESCRITO.get(f) ?? f;
}
