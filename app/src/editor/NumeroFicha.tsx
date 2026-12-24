/** Un número de una ficha que se da sobre su dibujo (las alturas y la pendiente de un forjado). */
import { useState } from "react";
import { leerNumero } from "../../../src/editor/celdas.ts";
import { fmt } from "../fmt.ts";

/** Un tanto por ciento, con un decimal si lo tiene. */
export const porciento = (p: number) => fmt(100 * p, Math.abs(100 * p - Math.round(100 * p)) < 0.05 ? 0 : 1);
/** Un número para un campo: con coma y hasta `d` decimales. */
const texto = (v: number, d: number) => String(Number(v.toFixed(d))).replace(".", ",");

/** Un número con su nombre encima y su unidad; se escribe con Intro o al salir. `valor` null, vacío (con `vacio` en gris). */
export function Numero({ etiqueta, unidad, valor, decimales, fijo, vacio, onCambio, ayuda }: { etiqueta: string; unidad: string; valor: number | null; decimales: number; fijo?: boolean; vacio?: string; onCambio: (v: number) => void; ayuda: string }) {
  const [t, setT] = useState<string | null>(null);
  const guardado = valor === null ? "" : texto(valor, decimales);
  const mostrado = t ?? guardado;
  const v = leerNumero(mostrado.trim());
  const mal = typeof v !== "number" && !(valor === null && !mostrado.trim());
  const escribir = () => {
    if (t === null || mal) return;
    if (typeof v !== "number") return setT(null);
    if (t.trim() !== guardado) onCambio(v);
    setT(null);
  };
  return (
    <label className="campo">
      <span className="campo-nombre">{etiqueta}</span>
      <span className="unidad" data-unidad={unidad}>
        <input
          value={mostrado}
          placeholder={vacio}
          readOnly={fijo}
          aria-label={etiqueta}
          aria-invalid={mal}
          data-error={mal}
          inputMode="decimal"
          onFocus={(e) => !fijo && e.currentTarget.select()}
          onChange={(e) => setT(e.target.value)}
          onBlur={escribir}
          onKeyDown={(e) => {
            if (e.key === "Enter") escribir();
            if (e.key === "Escape") setT(null);
          }}
        />
      </span>
      <p className="v5-ayuda">{ayuda}</p>
    </label>
  );
}

