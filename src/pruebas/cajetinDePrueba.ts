/** Un DXF con un cajetín inventado, para las pruebas de los planos (PL5). */
import type { Vec2 } from "../planos/dibujo.ts";

export type Par = [number, string | number];
const pares = (ps: readonly Par[]) => ps.map(([c, v]) => `${c}\n${v}`).join("\n");
/** Un cajetín de 140 × 56 mm, dibujado con `u` unidades por cm y la esquina de abajo a la derecha en el origen. */
export function cajetinDePrueba(u: number, extra: readonly Par[][] = []): Uint8Array {
  const k = (x: number) => x * u;
  const linea = (a: Vec2, b: Vec2): Par[] => [[0, "LINE"], [8, "0"], [10, k(a[0])], [20, k(a[1])], [30, 0], [11, k(b[0])], [21, k(b[1])], [31, 0]];
  const atributo = (etiqueta: string, p: Vec2, h: number, o: { derecha?: boolean; valor?: string; oculto?: boolean } = {}): Par[] => [[0, "ATTDEF"], [8, "0"], [10, k(p[0])], [20, k(p[1])], [30, 0], [40, k(h)], [1, o.valor ?? ""], [7, "Medium"], [72, o.derecha ? 2 : 0], ...(o.derecha ? [[11, k(p[0])], [21, k(p[1])], [31, 0]] as Par[] : []), [3, "?"], [2, etiqueta], [70, o.oculto ? 1 : 0], [74, 0]];
  const texto = (t: string, p: Vec2): Par[] => [[0, "TEXT"], [8, "0"], [10, k(p[0])], [20, k(p[1])], [30, 0], [40, k(0.15)], [1, t]];
  const bloque = (nombre: string, dentro: readonly Par[][]): Par[] => [[0, "BLOCK"], [8, "0"], [2, nombre], [70, 2], [10, 0], [20, 0], [30, 0], ...dentro.flat(), [0, "ENDBLK"], [8, "0"]];
  // Un cuadrado de 1 cm con un hueco redondo de 3 mm de radio, en dos contornos: líneas y un arco entero
  const logo: Par[] = [[0, "HATCH"], [8, "0"], [10, 0], [20, 0], [30, 0], [210, 0], [220, 0], [230, 1], [2, "SOLID"], [70, 1], [71, 0], [91, 2], [92, 1], [93, 4], [72, 1], [10, k(0)], [20, k(0)], [11, k(1)], [21, k(0)], [72, 1], [10, k(1)], [20, k(0)], [11, k(1)], [21, k(1)], [72, 1], [10, k(1)], [20, k(1)], [11, k(0)], [21, k(1)], [72, 1], [10, k(0)], [20, k(1)], [11, k(0)], [21, k(0)], [97, 0], [92, 16], [93, 1], [72, 2], [10, k(0.5)], [20, k(0.5)], [40, k(0.3)], [50, 0], [51, 360], [73, 1], [97, 0], [75, 0], [76, 1], [98, 0]];
  const cajetin = [
    linea([-14, 0], [0, 0]), linea([0, 0], [0, 5.6]), linea([0, 5.6], [-14, 5.6]), linea([-14, 5.6], [-14, 0]), linea([-9, 0], [-9, 5.6]), linea([-2.6, 1.4], [-2.6, 3.6]),
    [[0, "INSERT"], [8, "0"], [2, "LOGO"], [10, k(-13.5)], [20, k(4)], [30, 0]] as Par[],
    [[0, "INSERT"], [8, "0"], [2, "MI FIRMA"], [10, k(-12)], [20, k(1)], [30, 0]] as Par[],
    texto("PLANO", [-8.7, 3.2]), texto("FORMATO A3", [-8.7, 0.15]), texto("FECHA", [-6.3, 0.9]),
    atributo("PROYECTO1", [-8.7, 4.8], 0.28), atributo("PROYECTO2", [-8.7, 4.3], 0.28), atributo("PLANO1", [-8.7, 2.6], 0.27), atributo("PLANO2", [-8.7, 2.1], 0.27),
    atributo("NÚMERO", [-0.3, 1.8], 1, { derecha: true }), atributo("ESCALA", [-8.7, 0.44], 0.22), atributo("FECHA", [-6.3, 0.44], 0.22), atributo("TELEFONO", [-13.5, 0.3], 0.15, { valor: "000" }), atributo("SECRETO", [-13.5, 0.6], 0.15, { oculto: true }),
    ...extra,
  ];
  const t = pares([
    [0, "SECTION"], [2, "HEADER"], [9, "$ACADVER"], [1, "AC1032"], [0, "ENDSEC"],
    [0, "SECTION"], [2, "BLOCKS"], ...bloque("LOGO", [logo]), ...bloque("MI FIRMA", [linea([0, 0], [2, 0.7])]), ...bloque("CAJETIN", cajetin), [0, "ENDSEC"],
    [0, "SECTION"], [2, "ENTITIES"], [0, "INSERT"], [8, "0"], [2, "CAJETIN"], [10, 7], [20, 3], [30, 0], [0, "ENDSEC"], [0, "EOF"],
  ]);
  return new TextEncoder().encode(`${t}\n`);
}
