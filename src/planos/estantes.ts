/** Fase PL, PL4: dibujos sueltos en una hoja, por estantes: en su orden, de izquierda a derecha y de arriba abajo. Puro. */

export interface Puesto {
  /** Cuál es de los que se dieron. */
  i: number;
  /** Desde la esquina de arriba a la izquierda del dibujo de la hoja, mm. */
  x: number;
  y: number;
}

/**
 * Reparte cajas de `ancho` × `alto` mm en hojas de W × H, con `calle` entre dos. La que no cabe en
 * ninguna hoja se da en `fuera`. Con `corte`, la caja i empieza estante (o no: `false`).
 */
export function enEstantes(cajas: readonly { ancho: number; alto: number }[], W: number, H: number, calle: number, corte: (i: number) => boolean = () => false): { hojas: Puesto[][]; fuera: number[] } {
  const hojas: Puesto[][] = [];
  const fuera: number[] = [];
  let [x, y, alto] = [0, 0, 0];
  cajas.forEach((c, i) => {
    if (c.ancho > W + 1e-9 || c.alto > H + 1e-9) {
      fuera.push(i);
      return;
    }
    if (!hojas.length) hojas.push([]);
    if (x > 0 && (x + c.ancho > W + 1e-9 || corte(i))) {
      y += alto + calle;
      [x, alto] = [0, 0];
    }
    if (y + c.alto > H + 1e-9) {
      hojas.push([]);
      [x, y, alto] = [0, 0, 0];
    }
    hojas[hojas.length - 1]!.push({ i, x, y });
    x += c.ancho + calle;
    alto = Math.max(alto, c.alto);
  });
  return { hojas, fuera };
}
