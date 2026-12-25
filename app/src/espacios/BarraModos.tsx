/** Los modos de Resultados en la barra (lo que eran las pantallas de resultados de V1). */
import { Herramienta } from "../armazon/Disposicion.tsx";
import { IcBanda, IcDeformada, IcDiagramas, IcEscalera, IcLosas, IcModal, IcMuro, IcPilares, IcReacciones, IcViga, type Icono } from "../armazon/iconos.tsx";
import { Chip } from "../armazon/Disposicion.tsx";
import { modosConDatos } from "./modosConDatos.ts";
import { useVisor, type ModoResultados } from "../contexto.ts";

const MODOS: { id: ModoResultados; nombre: string; icono: Icono; title: string }[] = [
  { id: "losas", nombre: "Losas", icono: IcLosas, title: "uz, M11, M22, M12, V13 y V23 por planta" },
  { id: "diagramas", nombre: "Diagramas", icono: IcDiagramas, title: "Diagramas de las vigas y su envolvente por vanos" },
  { id: "vigas", nombre: "Vigas", icono: IcViga, title: "Diagramas de las vigas de la planta y cuadro de vigas: los extremos de cada vano con sus concomitantes" },
  { id: "pilares", nombre: "Pilares", icono: IcPilares, title: "Axil de los tramos y cuadro de pilares" },
  { id: "muros", nombre: "Muros", icono: IcMuro, title: "Los muros desarrollados con sus franjas de armado, machones, dinteles y la base por metro" },
  { id: "escaleras", nombre: "Escaleras", icono: IcEscalera, title: "Momentos, flecha y reacciones de las escaleras" },
  { id: "armado", nombre: "Armado", icono: IcBanda, title: "Franjas de armado de las losas: demanda de Wood–Armer por metro en X e Y, inferior y superior" },
  { id: "deformada", nombre: "Deformada", icono: IcDeformada, title: "Deformada en 3D y desplomes por planta" },
  { id: "reacciones", nombre: "Reacciones", icono: IcReacciones, title: "Reacciones en los apoyos: flechas en la planta y en 3D, y la tabla por casos" },
  { id: "modal", nombre: "Modal", icono: IcModal, title: "Masas y modos de vibración (con el sismo en las acciones), la forma de cada modo en 3D y los cortantes de planta del sismo" },
];

/** En la cabecera de un modo que no tiene nada en ninguna planta: que no lo hay y a qué modos ir. */
export function OtrosModos({ falta }: { falta: string }) {
  const { proyecto, modo, irA } = useVisor();
  return (
    <>
      <Chip>{falta}</Chip>
      {modosConDatos(proyecto.estado)
        .filter((x) => x !== modo && x !== "losas")
        .map((x) => (
          <button key={x} type="button" className="chip" data-acento onClick={() => irA("resultados", x)}>
            Ver {MODOS.find((m) => m.id === x)!.nombre}
          </button>
        ))}
    </>
  );
}

export function BarraModos() {
  const { modo, irA, proyecto } = useVisor();
  // El de las escaleras, sólo en una obra que las tenga
  const conEscaleras = modo === "escaleras" || !!proyecto.edicion?.proyecto.modelo.escaleras?.length;
  return (
    // Su tamaño sale del ancho de la ventana, no de lo que lleve detrás cada modo: así Reacciones está en
    // el mismo sitio en Losas y en Pilares (antes, Losas dejaba los modos sin nombre y los corría de sitio)
    <span className="herr-modos">
      {MODOS.filter((m) => m.id !== "escaleras" || conEscaleras).map((m) => (
        <Herramienta key={m.id} icono={m.icono} nombre={m.nombre} activa={modo === m.id} title={m.title} onClick={() => irA("resultados", m.id)} />
      ))}
    </span>
  );
}
