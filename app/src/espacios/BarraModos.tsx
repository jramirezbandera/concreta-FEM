/** Los modos de Resultados en la barra (lo que eran las pantallas de resultados de V1). */
import { Herramienta } from "../armazon/Disposicion.tsx";
import { IcBanda, IcDeformada, IcDiagramas, IcLosas, IcModal, IcMuro, IcPilares, IcReacciones, IcViga, type Icono } from "../armazon/iconos.tsx";
import { useVisor, type ModoResultados } from "../contexto.ts";

const MODOS: { id: ModoResultados; nombre: string; icono: Icono; title: string }[] = [
  { id: "losas", nombre: "Losas", icono: IcLosas, title: "uz, M11, M22, M12, V13 y V23 por planta" },
  { id: "diagramas", nombre: "Diagramas", icono: IcDiagramas, title: "Diagramas de las vigas y su envolvente por vanos" },
  { id: "vigas", nombre: "Vigas", icono: IcViga, title: "Diagramas de las vigas de la planta y cuadro de vigas: los extremos de cada vano con sus concomitantes" },
  { id: "pilares", nombre: "Pilares", icono: IcPilares, title: "Axil de los tramos y cuadro de pilares" },
  { id: "muros", nombre: "Muros", icono: IcMuro, title: "Los muros desarrollados con sus franjas de armado, machones, dinteles y la base por metro" },
  { id: "armado", nombre: "Armado", icono: IcBanda, title: "Franjas de armado de las losas: demanda de Wood–Armer por metro en X e Y, inferior y superior" },
  { id: "deformada", nombre: "Deformada", icono: IcDeformada, title: "Deformada en 3D y desplomes por planta" },
  { id: "reacciones", nombre: "Reacciones", icono: IcReacciones, title: "Reacciones en los apoyos: flechas en la planta y en 3D, y la tabla por casos" },
  { id: "modal", nombre: "Modal", icono: IcModal, title: "Masas y modos de vibración (con el sismo en las acciones), la forma de cada modo en 3D y los cortantes de planta del sismo" },
];

export function BarraModos() {
  const { modo, irA } = useVisor();
  return (
    <>
      {MODOS.map((m) => (
        <Herramienta key={m.id} icono={m.icono} nombre={m.nombre} activa={modo === m.id} title={m.title} onClick={() => irA("resultados", m.id)} />
      ))}
    </>
  );
}
