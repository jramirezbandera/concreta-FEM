/**
 * Repone el estado de un formulario cuando cambia aquello de lo que parte (otra pieza, otro valor en
 * el proyecto). Se hace durante el render, no en un `useEffect`: el efecto corre después de pintar, y
 * lo que se escribía entre medias (nada más abrirse el formulario) se borraba sin decirlo.
 *
 * `claves` se compara elemento a elemento, como las dependencias de un efecto. En el primer render no
 * llama a `reponer`: el estado inicial ya es el bueno. `reponer` sólo puede cambiar estado del propio
 * componente.
 */
import { useState } from "react";

export function useAlCambiar(claves: readonly unknown[], reponer: () => void): void {
  const [vistas, setVistas] = useState(claves);
  if (vistas.length === claves.length && vistas.every((v, i) => Object.is(v, claves[i]))) return;
  setVistas(claves);
  reponer();
}
