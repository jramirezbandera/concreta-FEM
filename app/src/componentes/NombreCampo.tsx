/**
 * El nombre de un campo de una plantilla o una ficha. Un símbolo suelto («q», «z0», «B») no dice qué se
 * escribe: va con su nombre delante («Carga q», «Canto h»), y el símbolo se queda como es, porque Q no es
 * q (interfaz v5; antes la mayúscula inicial de las etiquetas lo cambiaba).
 */
import { esSimbolo } from "../fmt.ts";

/** El nombre de cada símbolo; con el segundo a `false`, el nombre solo. */
const NOMBRES: Readonly<Record<string, readonly [string, boolean]>> = {
  F: ["Fuerza", true],
  M: ["Momento", true],
  q: ["Carga", true],
  qb: ["Carga al final", false],
  z0: ["Desde", true],
  z1: ["Hasta", true],
  p0: ["Presión en z0", false],
  p1: ["Presión en z1", false],
  b: ["Ancho", true],
  h: ["Canto", true],
  B: ["Lado", true],
  L: ["Largo", true],
  pp: ["Peso propio", false],
  kh: ["Horizontal", true],
};

export function NombreCampo({ texto }: { texto: string }) {
  const n = NOMBRES[texto];
  return (
    <span className="campo-nombre" data-simbolo={(!n && esSimbolo(texto)) || undefined}>
      {n ? n[0] : texto}
      {n?.[1] && <span className="v5-simbolo"> {texto}</span>}
    </span>
  );
}
