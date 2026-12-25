/**
 * El dibujo de un proyecto en el inicio: su estructura, encuadrada en el hueco que tenga. En la
 * portada lleva además las cotas de sus plantas.
 */
import { useEffect, useRef, useState } from "react";
import { cota } from "../fmt.ts";
import { useTheme } from "../tema/useTheme.ts";
import { encuadrar, marcasNiveles, type Estampa, type Margenes } from "./estampa.ts";
import { pintar } from "./pintor.ts";

const MINIATURA: Margenes = { arriba: 14, derecha: 18, abajo: 14, izquierda: 18 };

export function Lamina({ estampa, margenes = MINIATURA, niveles = false }: { estampa: Estampa | null | undefined; margenes?: Margenes; niveles?: boolean }) {
  const { theme } = useTheme();
  const caja = useRef<HTMLSpanElement>(null);
  const lienzo = useRef<HTMLCanvasElement>(null);
  const [px, setPx] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    const c = caja.current;
    if (!c || typeof ResizeObserver === "undefined") return;
    const medir = () => setPx((p) => (p && p.w === c.clientWidth && p.h === c.clientHeight ? p : { w: c.clientWidth, h: c.clientHeight }));
    const ro = new ResizeObserver(medir);
    ro.observe(c);
    medir();
    return () => ro.disconnect();
  }, []);
  const conDibujo = !!estampa?.triangulos.length;
  const q = conDibujo && px && px.w > 0 && px.h > 0 ? encuadrar(estampa, px.w, px.h, margenes) : null;
  useEffect(() => {
    if (lienzo.current && estampa && q && px) pintar(lienzo.current, estampa, q, px.w, px.h, theme);
  }, [estampa, px, q, theme]);
  return (
    <span ref={caja} className="ini-lamina" aria-hidden="true" data-lista={estampa !== undefined}>
      <canvas ref={lienzo} />
      {niveles && q && px && (
        <svg className="ini-niveles" width={px.w} height={px.h}>
          {marcasNiveles(estampa!, q).map((n) => (
            <g key={n.id} transform={`translate(${Math.round(n.x) + 14.5} ${Math.round(n.y) + 0.5})`}>
              <path d="M0 0H26" />
              <path className="ini-nivel-punta" d="M4 0l4 -6h-8z" />
              <text x="32" y="4">
                {cota(n.cota)}
              </text>
              <text className="ini-nivel-id" x="78" y="4">
                {n.id}
              </text>
            </g>
          ))}
        </svg>
      )}
      {estampa !== undefined && !conDibujo && <span className="ini-vacia">{estampa ? "Sin estructura todavía" : "Sin vista previa"}</span>}
    </span>
  );
}
