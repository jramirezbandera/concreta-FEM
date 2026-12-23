/**
 * El punto fijo de un pilar sobre un dibujo de su sección: en la plantilla de Pilar y en su ficha.
 */
import type { KeyboardEvent } from "react";
import type { PuntoFijo, Seccion as SeccionFisica } from "../../../src/compilador/fisico.ts";
import { medidasSeccion, SIGNOS_PUNTO_FIJO } from "../../../src/compilador/puntoFijo.ts";

export const FIJO: Record<PuntoFijo, string> = {
  centro: "centro",
  "mitad-derecha": "centro del lado derecho",
  "mitad-izquierda": "centro del lado izquierdo",
  "mitad-superior": "centro del lado superior",
  "mitad-inferior": "centro del lado inferior",
  "esquina-superior-derecha": "esquina superior derecha",
  "esquina-superior-izquierda": "esquina superior izquierda",
  "esquina-inferior-derecha": "esquina inferior derecha",
  "esquina-inferior-izquierda": "esquina inferior izquierda",
};

/**
 * El punto fijo sobre un dibujo de la sección, girada como en la planta: los nueve puntos, como
 * botones de radio (las flechas mueven el punto en los ejes de la sección).
 */
export function SelectorPuntoFijo({ seccion, giro, valor, onCambio }: { seccion: SeccionFisica | undefined; giro: number; valor: PuntoFijo; onCambio: (f: PuntoFijo) => void }) {
  const med = medidasSeccion(seccion) ?? { h: 1, b: 1 };
  const circular = seccion?.forma === "circular";
  // Escala para que la huella girada quepa en la caja; ningún lado por debajo de 30 px
  const r = (giro * Math.PI) / 180;
  const [c, s] = [Math.abs(Math.cos(r)), Math.abs(Math.sin(r))];
  const k = Math.min(132 / (med.h * c + med.b * s), 80 / (med.h * s + med.b * c));
  const [w, alto] = [Math.max(40, med.h * k), Math.max(40, med.b * k)];
  const [u0, v0] = SIGNOS_PUNTO_FIJO[valor];
  const buscar = (u: number, v: number) => (Object.keys(SIGNOS_PUNTO_FIJO) as PuntoFijo[]).find((f) => SIGNOS_PUNTO_FIJO[f][0] === u && SIGNOS_PUNTO_FIJO[f][1] === v)!;
  const tecla = (x: KeyboardEvent) => {
    const d: Record<string, [number, number]> = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    const m = d[x.key];
    if (!m) return;
    x.preventDefault();
    const f = buscar(Math.max(-1, Math.min(1, u0 + m[0])), Math.max(-1, Math.min(1, v0 + m[1])));
    onCambio(f);
    (x.currentTarget.querySelector(`[data-fijo="${f}"]`) as HTMLElement | null)?.focus();
  };
  return (
    <div className="dib-pf" role="radiogroup" aria-label="Punto fijo" onKeyDown={tecla}>
      <div className="dib-pf-sec" data-circular={circular} style={{ width: w, height: alto, transform: `rotate(${-giro}deg)` }}>
        {(Object.keys(SIGNOS_PUNTO_FIJO) as PuntoFijo[]).map((f) => {
          const [u, v] = SIGNOS_PUNTO_FIJO[f];
          return (
            <button
              key={f}
              type="button"
              role="radio"
              data-fijo={f}
              aria-checked={f === valor}
              aria-label={FIJO[f]}
              title={FIJO[f]}
              tabIndex={f === valor ? 0 : -1}
              style={{ left: `${((u + 1) / 2) * 100}%`, top: `${((1 - v) / 2) * 100}%` }}
              onClick={() => onCambio(f)}
            />
          );
        })}
      </div>
    </div>
  );
}
