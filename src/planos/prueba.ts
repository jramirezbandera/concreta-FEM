/** Dos láminas pequeñas con todas las primitivas, para probar los escritores de DXF y PDF. */
import { cajaPrimitivas, mPorMm, type Dibujo, type Lamina, type Primitiva, type Vec2 } from "./dibujo.ts";

const cuadro = (x: number, y: number, b: number, h: number): Vec2[] => [[x, y], [x + b, y], [x + b, y + h], [x, y + h]];

export function laminasPrueba(): Lamina[] {
  const primitivas: Primitiva[] = [
    { tipo: "linea", capa: "ejes", puntos: [[-1, 0], [7, 0]] },
    { tipo: "circulo", capa: "burbujas", c: [-1.2, 0], r: 0.2 },
    { tipo: "texto", capa: "texto", p: [-1.2, 0], texto: "A", h: 2.5, anclaH: "centro", anclaV: "medio" },
    { tipo: "linea", capa: "pilares", puntos: cuadro(-0.15, -0.15, 0.3, 0.3), cerrada: true },
    { tipo: "rayado", capa: "rayado", anillos: [cuadro(-0.15, -0.15, 0.3, 0.3)], angulo: 45, paso: 1 },
    { tipo: "linea", capa: "muros", puntos: cuadro(2, 1, 2, 2), cerrada: true },
    { tipo: "rayado", capa: "rayado", anillos: [cuadro(2, 1, 2, 2), cuadro(2.5, 1.5, 1, 1)], angulo: 45, paso: 1.5 },
    { tipo: "relleno", capa: "simbolos", anillos: [[[5, 1], [5.2, 1], [5.1, 1.2]]] },
    { tipo: "cota", capa: "cotas", a: [0, 0], b: [6, 0], por: [0, -0.8], texto: "6,00", h: 1.8 },
    { tipo: "cota", capa: "cotas", a: [6, 0], b: [6, 3.123456], por: [6.6, 0], texto: "≈ 3,12", h: 1.8 },
    { tipo: "cota", capa: "cotas", a: [0, 0], b: [4, 3], por: [-0.6, 0.8], texto: "5,00", h: 1.8 },
    { tipo: "texto", capa: "texto", p: [1, 2], texto: "3Ø16 γs ≤ 1,15 · niño", h: 2, giro: 30, negrita: true },
    { tipo: "texto", capa: "texto", p: [4, 2.5], texto: "arriba derecha", h: 2, anclaH: "derecha", anclaV: "arriba" },
  ];
  const dibujo: Dibujo = { id: "d", primitivas, escala: 50, caja: cajaPrimitivas(primitivas, mPorMm(50)) };
  const hoja = (numero: string, v: Pick<Lamina, "ventanas">): Lamina => ({
    id: numero,
    tipo: "replanteo",
    numero,
    titulo: "Prueba",
    formato: "A3",
    ancho: 420,
    alto: 297,
    escala: "1:50",
    papel: [
      { tipo: "linea", capa: "marco", puntos: cuadro(10, 10, 400, 277), cerrada: true },
      { tipo: "texto", capa: "texto", p: [400, 15], texto: `LÁMINA ${numero}`, h: 5, anclaH: "derecha", negrita: true },
    ],
    borrador: [],
    avisos: [],
    ...v,
  });
  return [
    hoja("E-01", { ventanas: [{ dibujo, rect: [15, 30, 390, 250], centro: [3, 1.5] }] }),
    // El mismo dibujo, recortado, y otro a otra escala
    hoja("E-02", {
      ventanas: [
        { dibujo, rect: [15, 30, 60, 60], centro: [0, 0] },
        { dibujo: { ...dibujo, id: "e", escala: 100 }, rect: [100, 30, 200, 200], centro: [3, 1.5] },
      ],
    }),
  ];
}
