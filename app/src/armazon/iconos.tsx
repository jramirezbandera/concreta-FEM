/**
 * Iconos de la barra de herramientas que no están en lucide (piezas de estructura y modos de
 * resultados): trazo de 1,5 en una caja de 24, como los de lucide, para que convivan.
 */
import type { ReactNode } from "react";

export type Icono = (p: { size?: number }) => ReactNode;

const icono =
  (d: ReactNode): Icono =>
  ({ size = 20 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {d}
    </svg>
  );

export const IcPilar = icono(
  <>
    {/* UI2-32: un prisma estrecho y alto, que no se confunda con el muro (ancho y bajo) */}
    <path d="M9 7l2.5-3H16l-2.5 3z" fill="currentColor" fillOpacity={0.35} />
    <path d="M9 7h4.5v14H9zM13.5 21L16 18V4" />
    <path d="M5 21h14" />
  </>,
);
export const IcViga = icono(
  <>
    <rect x="2" y="9" width="20" height="6" rx="1" />
    <path d="M5 15v5M19 15v5" />
  </>,
);
/** Barra entre dos niveles (fase BN): una diagonal de un nivel al de encima. */
export const IcBarra = icono(
  <>
    <path d="M3 20h8M13 4h8" strokeWidth={1.2} />
    <path d="M6 20L18 4" strokeWidth={2.4} />
  </>,
);
/** Un faldón de cubierta: el plano inclinado entre el alero y la cumbrera, con sus correas. */
export const IcFaldon = icono(
  <>
    <path d="M3 18L10 6h11l-7 12z" fill="currentColor" fillOpacity={0.2} />
    <path d="M5.3 14h11M7.7 10h11" strokeWidth={1.1} />
  </>,
);
/** Una fachada: la pared con su hastial y el viento que le llega. */
export const IcFachada = icono(
  <>
    <path d="M10 20V10l5-5 5 5v10z" fill="currentColor" fillOpacity={0.2} />
    <path d="M2.5 11h4.5M2.5 16h4.5M5.4 9.4L7 11l-1.6 1.6M5.4 14.4L7 16l-1.6 1.6" strokeWidth={1.3} />
  </>,
);
/** Una cubierta ligera: dos aguas de barras sobre sus paredes. */
export const IcCubierta = icono(
  <>
    <path d="M2.5 13L12 5l9.5 8" strokeWidth={2.2} />
    <path d="M6 12v8M18 12v8" />
    <path d="M7.3 12.2h9.4M12 6v6" strokeWidth={1.1} />
  </>,
);
/** Uniones de los extremos de vigas y barras: una pieza con un extremo articulado (círculo hueco) y el otro empotrado (cuadrado lleno). */
export const IcUniones = icono(
  <>
    <path d="M8 12h9" strokeWidth={2.2} />
    <circle cx="5" cy="12" r="2.6" />
    <rect x="17" y="9" width="5" height="6" fill="currentColor" stroke="none" />
  </>,
);
export const IcLosa = icono(
  <>
    <path d="M3 13l5-6h13l-5 6z" />
    <path d="M3 13v3h13l5-6V7M16 13v3" />
  </>,
);
/** Inclinar un forjado: una losa que sube sobre su horizontal, con el ángulo. */
export const IcInclinar = icono(
  <>
    <path d="M3 19h18" />
    <path d="M3 19L20 6v4L8.2 19" />
    <path d="M14 19a11 11 0 0 0-1.6-3.4" />
  </>,
);
export const IcApoyo = icono(
  <>
    <path d="M12 5l6 10H6z" />
    <path d="M4 18h16M6 18l-2 3M10 18l-2 3M14 18l-2 3M18 18l-2 3" />
  </>,
);
/** Muro de hormigón: un paño vertical con su espesor. */
export const IcMuro = icono(
  <>
    {/* UI2-32: un paño ancho y bajo con su espesor, que no se confunda con el pilar */}
    <path d="M2 10l2-2.5h18L20 10z" fill="currentColor" fillOpacity={0.35} />
    <path d="M2 10h18v9H2zM20 19l2-2.5v-9" />
    <path d="M1 21.5h22" />
  </>,
);
/** Muro de carga de fábrica: el mismo paño, con su aparejo de ladrillo. */
export const IcFabrica = icono(
  <>
    <path d="M3 5h18v14H3z" />
    <path d="M3 9.7h18M3 14.3h18" />
    <path d="M9 5v4.7M16 5v4.7M6 9.7v4.6M12.5 9.7v4.6M18.5 9.7v4.6M9 14.3V19M16 14.3V19" />
  </>,
);
export const IcForjado = icono(
  <>
    <path d="M3 13l5-6h13l-5 6z" />
    <path d="M7 13l5-6M11 13l5-6M15 13l5-6" />
  </>,
);
/** Ábacos: la planta de un reticular con su cuadrícula y un cuadrado macizo en el pilar. */
export const IcAbacos = icono(
  <>
    <rect x="3" y="3" width="18" height="18" rx="1" />
    <path d="M3 9h4M17 9h4M3 15h4M17 15h4M9 3v4M15 3v4M9 17v4M15 17v4" strokeWidth={1} />
    <rect x="8" y="8" width="8" height="8" fill="currentColor" fillOpacity={0.35} />
    <rect x="10.5" y="10.5" width="3" height="3" fill="currentColor" />
  </>,
);
/** CO5: la zapata, en alzado: el pilar sobre un bloque ancho y bajo. */
export const IcZapata = icono(
  <>
    <path d="M10 3h4v10h-4z" fill="currentColor" fillOpacity={0.35} />
    <path d="M4 13h16v5H4z" />
    <path d="M2 21h20" strokeWidth={1} />
  </>,
);
/** Las zapatas corridas y la losa de cimentación, en alzado: varios pilares (o el muro) sobre su base. */
export const IcZapataCorrida = icono(
  <>
    <path d="M9 3h2v10H9zM13 3h2v10h-2z" fill="currentColor" fillOpacity={0.35} />
    <path d="M11 3h2M4 13h16v5H4z" />
    <path d="M2 21h20" strokeWidth={1} />
  </>,
);
export const IcLosaCimentacion = icono(
  <>
    <path d="M5 4h2v9H5zM11 4h2v9h-2zM17 4h2v9h-2z" fill="currentColor" fillOpacity={0.35} />
    <path d="M2 13h20v5H2z" />
    <path d="M4 21h2M9 21h2M14 21h2M19 21h2" strokeWidth={1} />
  </>,
);
/** EP3: el encepado, en alzado: el pilar sobre su bloque y los micropilotes debajo. */
export const IcEncepado = icono(
  <>
    <path d="M10 2h4v7h-4z" fill="currentColor" fillOpacity={0.35} />
    <path d="M4 9h16v5H4z" />
    <path d="M7 14v8M12 14v8M17 14v8" strokeWidth={2} />
  </>,
);
/** CO5-j: la viga de cimentación, en alzado: dos zapatas con sus pilares y la viga entre ellas. */
export const IcVigaCimentacion = icono(
  <>
    <path d="M2 14h6v5H2zM16 14h6v5h-6z" />
    <path d="M8 15h8v3H8z" fill="currentColor" fillOpacity={0.35} />
    <path d="M4 5h2v9H4zM18 5h2v9h-2z" fill="currentColor" fillOpacity={0.35} />
  </>,
);
/** Vigas de borde: la planta de un forjado con su contorno grueso (el zuncho) y la losa dentro. */
export const IcVigaBorde = icono(
  <>
    <rect x="3" y="5" width="18" height="14" rx="1" strokeWidth={3} />
    <path d="M8 10h8M8 14h8" strokeWidth={1} />
  </>,
);
export const IcApoyoLineal = icono(
  <>
    <path d="M3 12h18" />
    <path d="M6 12l-2 4h4zM12 12l-2 4h4zM18 12l-2 4h4z" />
    <path d="M3 19h18" />
  </>,
);
export const IcBanda = icono(
  <>
    <rect x="3" y="8" width="18" height="8" rx="1" strokeDasharray="3 2" />
    <path d="M7 12h10" />
  </>,
);
export const IcEmpuje = icono(
  <>
    <path d="M17 3v18" />
    <path d="M4 6h10M4 11h8M4 16h6" />
    <path d="M12 4l2 2-2 2M10 9l2 2-2 2M8 14l2 2-2 2" />
  </>,
);
export const IcAPlantas = icono(
  <>
    <path d="M12 3l9 5-9 5-9-5z" />
    <path d="M3 13l9 5 9-5" />
  </>,
);
/** Obra: un edificio con su chincheta de emplazamiento (los datos de la obra, DO). */
export const IcObra = icono(
  <>
    <path d="M4 21V9l6-4v16M10 21V11h7v10M3 21h18" />
    <path d="M13 14h1M13 17h1" />
    <path d="M18 3.5a2 2 0 0 1 2 2c0 1.6-2 3.5-2 3.5s-2-1.9-2-3.5a2 2 0 0 1 2-2z" strokeWidth={1.2} />
  </>,
);
/** Plantas: tres niveles en alzado con los pilares que los cruzan (no una hamburguesa, UI-52). */
export const IcPlantas = icono(
  <>
    <path d="M3 5h18M3 12h18M3 19h18" />
    <path d="M7 5v14M17 5v14" strokeWidth={1.1} />
  </>,
);
/** Materiales: un muestrario de fichas (el cubo es el 3D, UI-52). */
export const IcMateriales = icono(
  <>
    <rect x="3" y="3" width="6" height="18" rx="1.5" />
    <path d="M9 7.5l4.2-2.4a1.5 1.5 0 0 1 2 .5l3 5.2a1.5 1.5 0 0 1-.5 2L9 18" />
    <path d="M9 21h10.5a1.5 1.5 0 0 0 1.5-1.5V15" />
    <circle cx="6" cy="17.5" r="1" />
  </>,
);
export const IcSecciones = icono(<path d="M6 4h12M6 20h12M12 4v16" />);
/** Planta: una retícula de pilares vista desde arriba (el rectángulo solo era la disposición «1», UI-52). */
export const IcPlanta = icono(
  <>
    <path d="M4 7h16M4 17h16M7 4v16M17 4v16" strokeWidth={1.1} />
    <rect x="5.5" y="5.5" width="3" height="3" fill="currentColor" stroke="none" />
    <rect x="15.5" y="5.5" width="3" height="3" fill="currentColor" stroke="none" />
    <rect x="5.5" y="15.5" width="3" height="3" fill="currentColor" stroke="none" />
    <rect x="15.5" y="15.5" width="3" height="3" fill="currentColor" stroke="none" />
  </>,
);
export const Ic3D = icono(
  <>
    <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" />
    <path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" />
  </>,
);
export const IcCarga = icono(
  <>
    <path d="M6 3v9M12 3v9M18 3v9M4 10l2 2 2-2M10 10l2 2 2-2M16 10l2 2 2-2" />
    <rect x="3" y="15" width="18" height="5" rx="1" />
  </>,
);
/** Hueco: un forjado en perspectiva con un hueco y su aspa. */
export const IcHueco = icono(
  <>
    {/* UI2-32: un forjado con el hueco y su aspa, que no se confunda con el ábaco (en planta) */}
    <path d="M2 15l5-7h15l-5 7z" />
    <path d="M2 15v3h15l5-7V8M17 15v3" />
    <path d="M8.5 13.5l2-3h5l-2 3zM8.5 13.5l7-3M10.5 10.5l3 3" />
  </>,
);
/** ES3: una losa de escalera con sus peldaños. */
export const IcEscalera = icono(
  <>
    <path d="M3 20v-4h4.5v-4H12V8h4.5V4H21" />
    <path d="M7 20 21 8" />
  </>,
);
/** Cargas por tipo: una flecha; una línea de flechas; un rectángulo con ellas; una viga con ellas. */
export const IcPuntual = icono(
  <>
    <path d="M12 3v13M8.5 12.5 12 16l3.5-3.5" />
    <path d="M4 20h16" />
  </>,
);
export const IcLineal = icono(
  <>
    <path d="M4 8h16M6 8v8M12 8v8M18 8v8M4.5 14 6 16l1.5-2M10.5 14l1.5 2 1.5-2M16.5 14l1.5 2 1.5-2" />
    <path d="M3 20h18" />
  </>,
);
export const IcSuperficie = icono(
  <>
    <path d="M3 17l4-5h14l-4 5z" />
    <path d="M9 3v7M15 3v7M7.5 8.5 9 10l1.5-1.5M13.5 8.5 15 10l1.5-1.5" />
  </>,
);
export const IcEnBarra = icono(
  <>
    <rect x="2" y="14" width="20" height="5" rx="1" />
    <path d="M7 4v8M12 4v8M17 4v8M5.5 10.5 7 12l1.5-1.5M10.5 10.5 12 12l1.5-1.5M15.5 10.5 17 12l1.5-1.5" />
  </>,
);
export const IcCasos = icono(<path d="M4 6h16M4 12h10M4 18h13" />);
/** Las cargas de cada planta: dos forjados con las suyas encima. */
export const IcPorPlantas = icono(<path d="M3 9h18M3 20h18M5 9v11M19 9v11M8 2.5v4M12 2.5v4M16 2.5v4M6.8 5.2 8 6.5l1.2-1.3M10.8 5.2 12 6.5l1.2-1.3M14.8 5.2 16 6.5l1.2-1.3M8 13v4M12 13v4M16 13v4M6.8 15.7 8 17l1.2-1.3M10.8 15.7 12 17l1.2-1.3M14.8 15.7 16 17l1.2-1.3" />);
export const IcCombinaciones = icono(<path d="M6 4v16M18 4v16M6 12h12M6 7l12 10" />);
/** Losas (los mapas): un recuadro con sus isolíneas (el ojo decía «visibilidad», UI-52). */
export const IcLosas = icono(
  <>
    <rect x="3" y="3" width="18" height="18" rx="1.5" />
    <ellipse cx="12" cy="12" rx="3" ry="2.2" />
    <ellipse cx="12" cy="12" rx="6.5" ry="5" />
  </>,
);
export const IcDiagramas = icono(
  <>
    <path d="M3 9h18" />
    <path d="M3 9c3 9 6 9 9 5s6-5 9 0" />
  </>,
);
export const IcPilares = icono(
  <>
    <rect x="9" y="6" width="6" height="15" rx="1" />
    <path d="M12 1v3M10 3l2 2 2-2" />
  </>,
);
export const IcDeformada = icono(
  <>
    <path d="M3 18c4 0 5-10 9-10s5 10 9 10" />
    <path d="M3 18h18" strokeDasharray="2 2" />
  </>,
);
/** VS4: el viento (dos rachas) y el sismo (un edificio que oscila sobre una onda). */
export const IcViento = icono(
  <>
    <path d="M3 8h11a3 3 0 1 0-3-3" />
    <path d="M3 13h15a3 3 0 1 1-3 3" />
    <path d="M3 18h7" />
  </>,
);
export const IcNieve = icono(
  <>
    <path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9" />
    <path d="M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5" />
  </>,
);

export const IcSismo = icono(
  <>
    <path d="M7 20V8l10-2v14" />
    <path d="M7 12l10-2M7 16l10-2" />
    <path d="M2 21l2-3 2 3 2-3 2 3M14 21l2-3 2 3 2-3 2 3" />
  </>,
);
export const IcModal = icono(
  <>
    <path d="M12 21V3" strokeDasharray="2 2" />
    <path d="M12 21c-6-4-6-8 0-12s6-8 0-12" />
    <path d="M12 21c6-4 6-8 0-12s-6-8 0-12" />
  </>,
);
export const IcComprobacion = icono(
  <>
    <rect x="4" y="4" width="16" height="16" rx="2" />
    <path d="M8 12.5l3 3 5-6.5" />
  </>,
);
export const IcReacciones = icono(
  <>
    <path d="M3 21h18" />
    <path d="M7 18V8M4.5 10.5 7 8l2.5 2.5M17 18V5M14.5 7.5 17 5l2.5 2.5" />
  </>,
);
/** El informe de revisión: una hoja con una marca. */
export const IcInforme = icono(
  <>
    <path d="M6 3h9l4 4v14H6z" />
    <path d="M15 3v4h4M9 14l2 2 4-4" />
  </>,
);
export const IcEjes = icono(
  <>
    <circle cx="6" cy="5" r="2.5" />
    <circle cx="18" cy="5" r="2.5" />
    <path d="M6 7.5V21M18 7.5V21M3 15h18" strokeDasharray="3 2" />
  </>,
);
export const IcAlzado = icono(
  <>
    <path d="M4 20h16M6 20V6M18 20V6M4 6h16M4 13h16" />
  </>,
);
/** Disposiciones de las vistas: una, dos lado a lado, dos una encima de otra y cuatro. */
export const IcDisp1 = icono(<rect x="3.5" y="4.5" width="17" height="15" rx="1.5" />);
export const IcDisp2 = icono(
  <>
    <rect x="3.5" y="4.5" width="17" height="15" rx="1.5" />
    <path d="M12 4.5v15" />
  </>,
);
export const IcDisp3 = icono(
  <>
    <rect x="3.5" y="4.5" width="17" height="15" rx="1.5" />
    <path d="M3.5 12h17" />
  </>,
);
export const IcDisp4 = icono(
  <>
    <rect x="3.5" y="4.5" width="17" height="15" rx="1.5" />
    <path d="M12 4.5v15M3.5 12h17" />
  </>,
);
