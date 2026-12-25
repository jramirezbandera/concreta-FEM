/** Espacio Resultados: un modo por cada pantalla de resultados de V1 (`docs/fem3d/interfaz.md` §4). */
import { useVisor } from "../contexto.ts";
import { ModoArmado } from "../pantallas/Armado.tsx";
import { ModoDeformada } from "../pantallas/Desplomes.tsx";
import { ModoLosas } from "../pantallas/Losas.tsx";
import { ModoPilares } from "../pantallas/Pilares.tsx";
import { ModoVigas } from "../pantallas/CuadroVigas.tsx";
import { ModoBarras } from "../pantallas/CuadroBarras.tsx";
import { ModoReacciones } from "../pantallas/Reacciones.tsx";
import { ModoDiagramas } from "../pantallas/Vigas.tsx";
import { ModoModal } from "../pantallas/Modal.tsx";
import { ModoMuros } from "../pantallas/Muros.tsx";
import { ModoEscaleras } from "../pantallas/Escaleras.tsx";

export function EspacioResultados() {
  const { modo } = useVisor();
  if (modo === "losas") return <ModoLosas />;
  if (modo === "diagramas") return <ModoDiagramas />;
  if (modo === "vigas") return <ModoVigas />;
  if (modo === "barras") return <ModoBarras />;
  if (modo === "pilares") return <ModoPilares />;
  if (modo === "armado") return <ModoArmado />;
  if (modo === "reacciones") return <ModoReacciones />;
  if (modo === "modal") return <ModoModal />;
  if (modo === "muros") return <ModoMuros />;
  if (modo === "escaleras") return <ModoEscaleras />;
  return <ModoDeformada />;
}
