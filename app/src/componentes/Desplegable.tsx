/**
 * UI2-5: un desplegable de Propiedades enseña cerrado sólo el id de lo elegido («P30x30») y abierto,
 * cada opción con su descripción («P30x30 · 30 × 30 cm, HA-30»).
 *
 * Va con el select personalizable (`appearance: base-select`, Chrome y Edge ≥ 135): un `<button>`
 * con `<selectedcontent>` copia la opción elegida y la hoja de estilo oculta en ella `.op-desc`.
 * Ese botón se pone sólo donde el navegador lo entiende y se crea por DOM (React no conoce
 * `<selectedcontent>` y avisa); en los demás, la opción se lee igual que antes, con su texto entero.
 */
import { useLayoutEffect, useRef } from "react";

const CON_ELEGIDO = typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports("appearance", "base-select");

/** El texto de una opción, con lo que va tras el id aparte («P30x30» + « · 30 × 30 cm»). */
export function TextoOpcion({ valor, texto }: { valor: string; texto?: string }) {
  const t = texto ?? valor;
  if (!valor || !t.startsWith(valor) || t.length === valor.length || !/^ (·|\()/.test(t.slice(valor.length))) return <>{t}</>;
  return (
    <span className="op-texto">
      {valor}
      <span className="op-desc">{t.slice(valor.length)}</span>
    </span>
  );
}

/** El botón de lo elegido: primer hijo del `<select>`. Fuera del select personalizable, nada. */
export function Elegido() {
  const ref = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const b = ref.current;
    if (b && !b.firstChild) b.appendChild(document.createElement("selectedcontent"));
  }, []);
  return CON_ELEGIDO ? <button type="button" className="sel-elegido" ref={ref} /> : null;
}
