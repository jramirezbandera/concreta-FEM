import { useEffect, useRef } from "react";
import { useVisor } from "../contexto.ts";
import { useVistas, vistasDe } from "./estado.ts";

/**
 * Al entrar en un modo de resultados, las plantas a la vista en las que no hay nada que enseñar (las
 * reacciones de una planta sin apoyos, el armado de una sin losas) pasan a la primera que sí tiene
 * (B-14 de `interfaz-v5.md`). Una sola vez, cuando llegan los datos: después manda quien mira.
 */
export function usePlantaConDatos(plantas: readonly string[] | null | undefined): void {
  const todas = useVisor().proyecto.estado?.plantas;
  const { vistas, disposicion, poner } = useVistas();
  const hecho = useRef(false);
  useEffect(() => {
    if (!plantas?.length || !todas?.length || hecho.current) return;
    hecho.current = true;
    vistas.slice(0, vistasDe(disposicion)).forEach((v, i) => {
      if (v.tipo !== "planta") return;
      // Una vista sin planta elegida (o con una que ya no está) dibuja la primera
      const p = todas.some((x) => x.id === v.planta) ? v.planta! : todas[0]!.id;
      if (!plantas.includes(p)) poner(i, { planta: plantas[0]! });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- una vez, cuando llegan los datos
  }, [plantas, todas]);
}
