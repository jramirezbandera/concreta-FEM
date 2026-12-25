/**
 * La marca del foco (el recuadro azul), sólo para quien se mueve con el teclado. `:focus-visible` no
 * basta: el navegador lo da también al último control pulsado con el ratón en cuanto se toca una tecla
 * cualquiera (Esc, Ctrl+Z, un atajo) y al que recupera el foco al cerrar un diálogo, y el recuadro
 * aparecía sin venir a cuento.
 *
 * `<html data-teclado>` está puesto desde que se pulsa Tab (o una flecha dentro de un menú, unas
 * pestañas o una lista) hasta que se vuelve a usar el ratón. En las hojas de estilo, toda marca de foco
 * de un control va con `:focus-visible:where([data-teclado] *)`; los campos de texto llevan la suya
 * siempre (`:focus`), porque dicen dónde se escribe.
 */
const CON_FLECHAS = '[role="menu"], [role="tablist"], [role="radiogroup"], [role="listbox"], [role="tree"], [role="toolbar"]';
const FLECHAS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End"]);

/** Vigila con qué se maneja la app; devuelve cómo dejar de hacerlo. */
export function vigilarFoco(doc: Document = document): () => void {
  const raiz = doc.documentElement;
  const tecla = (e: KeyboardEvent) => {
    if (e.key === "Tab" ? !e.ctrlKey && !e.altKey && !e.metaKey : FLECHAS.has(e.key) && !!doc.activeElement?.closest(CON_FLECHAS)) raiz.dataset.teclado = "";
  };
  const raton = () => delete raiz.dataset.teclado;
  // En la captura: antes de que un diálogo o la hoja se queden con la tecla
  doc.addEventListener("keydown", tecla, true);
  doc.addEventListener("pointerdown", raton, true);
  return () => {
    doc.removeEventListener("keydown", tecla, true);
    doc.removeEventListener("pointerdown", raton, true);
    raton();
  };
}
