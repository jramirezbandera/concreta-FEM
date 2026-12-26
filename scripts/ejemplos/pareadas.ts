/**
 * Dos viviendas pareadas en Ronda: 16 × 10 m, sótano de garaje, dos plantas y cubierta a dos aguas, con un
 * porche y su terraza en la parte de atrás.
 *
 *  - El sótano, sobre una losa de cimentación en la que arrancan los pilares y el muro, que lleva el empuje.
 *  - El techo del sótano, de losa maciza; la planta primera, reticular con ábacos; la cubierta, de losas
 *    inclinadas con la cumbrera en la fila de pilares del centro y el hueco de una chimenea.
 *  - La terraza, 15 cm más baja que la planta primera, sobre los pilares del porche (con sus zapatas).
 *  - Una escalera recta en cada vivienda, del sótano a la planta primera.
 *  - R 30 en las viviendas y R 90 en el techo del garaje.
 */
import { empujesDesdeTerreno } from "../../src/editor/muros.ts";
import { abacos, ARMADO_OBRA, caso, casos, ejes, enViga, escalera, hacer, rect, rectangular, superficie, TERRENO, vigasCimentacion, zunchos, type J } from "./comun.ts";

const XS = [0, 4, 8, 12, 16];
const YS = [0, 5, 10];
/** Lo que sube la cubierta del alero a la cumbrera, m (35 %). */
const CUMBRE = 1.75;
const FONDO = 13;

export function pareadas(): J {
  const fila = (y: number, k: number) => XS.map((x, i) => {
    const centro = y === 5 && x > 0 && x < 16;
    // Los del perímetro nacen en el muro del sótano; los del centro, en la losa de cimentación
    return { id: `P${k + i + 1}`, x, y, desde: centro ? "SOT" : "PB", hasta: "CUB", seccion: "P30x30", tramos: [...(centro ? [{ planta: "PB", seccion: "P35x35" }] : []), { planta: "N1", seccion: "P35x35" }], ...(centro ? {} : { base: "ninguno" }) };
  });
  const pilares: J[] = [
    ...fila(10, 0), ...fila(5, 5), ...fila(0, 10),
    // El porche, fuera del sótano: arranca en la planta baja
    ...XS.map((x, i) => ({ id: `P${16 + i}`, x, y: FONDO - 0.15, desde: "PB", hasta: "N1", seccion: "P35x35" })),
  ];
  const vigas: J[] = [];
  // Cubierta: aleros, cumbrera y una viga por cada fila de pilares, en la pendiente
  YS.forEach((y, j) => vigas.push({ id: `VC-X${j + 1}`, nombre: j === 1 ? "Cumbrera" : "Alero", planta: "CUB", puntos: XS.map((x) => [x, y]), seccion: "V30x40" }));
  XS.forEach((x, i) => vigas.push({ id: `VC-Y${i + 1}`, nombre: x === 8 ? "Medianera" : x % 16 ? "Viga de faldón" : "Hastial", planta: "CUB", puntos: YS.map((y) => [x, y]), seccion: "V30x40" }));
  // La medianera, bajo el muro que separa las dos viviendas
  vigas.push({ id: "VM-PB", nombre: "Medianera", planta: "PB", puntos: [[8, 0], [8, 5], [8, 10]], seccion: "V35x45" });
  vigas.push({ id: "VM-N1", nombre: "Medianera", planta: "N1", puntos: [[8, 0], [8, 5], [8, 10]], seccion: "V35x45" });

  const casa = rect(0, 0, 16, 10);
  /** Los forjados llegan a la cara de fuera de los zunchos y de las vigas: `d` más allá de los ejes. */
  const hasta = (d: number, y0 = 0, y1 = 10) => rect(-d, y0 === 0 ? -d : y0, 16 + d, y1 === 10 ? 10 + d : y1);
  let p: J = {
    esquema: "concreta-fem/proyecto@1",
    nombre: "Viviendas pareadas con sótano",
    descripcion:
      "Dos viviendas pareadas en Ronda, con garaje en el sótano, porche con terraza y cubierta a dos aguas. Para ver el muro de sótano con el empuje del terreno, la losa de cimentación sobre balasto, un forjado macizo y otro reticular, el desnivel de la terraza, las losas inclinadas, las escaleras rectas y la resistencia al fuego. Las cargas y el terreno son de ejemplo, no de un estudio.",
    modelo: {
      plantas: [
        { id: "CUB", nombre: "Cubierta", tipo: "cubierta", altura: null },
        { id: "N1", nombre: "Planta primera", altura: 2.9 },
        { id: "PB", nombre: "Planta baja", altura: 3 },
        { id: "SOT", nombre: "Sótano", tipo: "sotano", altura: 3 },
      ],
      materiales: [{ id: "HA-25", tipo: "hormigon", fck: 25 }],
      secciones: [rectangular("P30x30", "HA-25", 0.3, 0.3), rectangular("P35x35", "HA-25", 0.35, 0.35), rectangular("V30x40", "HA-25", 0.3, 0.4), rectangular("V35x35", "HA-25", 0.35, 0.35), rectangular("V35x45", "HA-25", 0.35, 0.45)],
      pilares,
      vigas,
      muros: [{ id: "M1", nombre: "Muro de sótano", puntos: [...casa, [0, 0]], desde: "SOT", hasta: "PB", espesor: 0.3, material: "HA-25" }],
      losas: [
        { id: "L-SOT", nombre: "Losa de cimentación", planta: "SOT", contorno: rect(-0.6, -0.6, 16.6, 10.6), espesor: 0.5, material: "HA-25", cimentacion: { balasto: 30000, tensionAdmisible: 200 } },
        { id: "L-PB", nombre: "Techo del sótano", planta: "PB", contorno: casa, espesor: 0.25, material: "HA-25" },
        { id: "L-N1", nombre: "Planta primera", planta: "N1", contorno: hasta(0.175), espesor: 0.35, material: "HA-25", reticular: { intereje: 0.8, nervio: 0.12, capa: 0.05, caseton: "hormigon" } },
        { id: "L-TER", nombre: "Terraza", planta: "N1", contorno: rect(-0.175, 10.175, 16.175, FONDO + 0.025), espesor: 0.2, material: "HA-25", desnivel: -0.15 },
        { id: "L-CUB-S", nombre: "Faldón sur", planta: "CUB", contorno: hasta(0.15, 0, 5), espesor: 0.2, material: "HA-25", plano: [{ x: 0, y: 0 }, { x: 0, y: 5, dz: CUMBRE }] },
        // La chimenea de cada vivienda sale por el faldón de atrás
        { id: "L-CUB-N", nombre: "Faldón norte", planta: "CUB", contorno: hasta(0.15, 5, 10), huecos: [rect(1.6, 6.6, 2.4, 7.4), rect(13.6, 6.6, 14.4, 7.4)], espesor: 0.2, material: "HA-25", plano: [{ x: 0, y: 10 }, { x: 0, y: 5, dz: CUMBRE }] },
      ],
      ejes: ejes(XS, [...YS, FONDO - 0.15]),
      casos: casos(
        { id: "ET", nombre: "Empuje del terreno", accion: { tipo: "G", permanente: "empuje" } },
        caso("Q", "Uso, vivienda", "Q", "uso-A"),
        caso("QG", "Uso, garaje", "Q", "uso-E"),
        caso("QC", "Mantenimiento de la cubierta", "Q", "uso-G1"),
        caso("S", "Nieve", "S", "nieve-hasta-1000"),
      ),
      cargas: [
        superficie("CM", "SOT", { losa: "L-SOT" }, 1),
        superficie("QG", "SOT", { losa: "L-SOT" }, 2),
        ...["L-PB", "L-N1"].flatMap((l) => [superficie("CM", l.slice(2), { losa: l }, 2), superficie("Q", l.slice(2), { losa: l }, 2), { tipo: "borde", id: `CM-FACHADA-${l.slice(2)}`, caso: "CM", losa: l, q: [0, 0, -7] }]),
        // El muro que separa las dos viviendas
        enViga("CM", "VM-PB", 7), enViga("CM", "VM-N1", 7),
        superficie("CM", "N1", { losa: "L-TER" }, 2.5),
        superficie("Q", "N1", { losa: "L-TER" }, 2),
        { tipo: "borde", id: "CM-PETO-TER", caso: "CM", losa: "L-TER", q: [0, 0, -2.5], excepto: [{ junto: "L-N1" }] },
        ...["S", "N"].flatMap((k) => {
          const l = `L-CUB-${k}`;
          return [superficie("CM", "CUB", { losa: l }, 1.5), superficie("QC", "CUB", { losa: l }, 1), superficie("S", "CUB", { losa: l }, 0.58)];
        }),
      ],
      acciones: {
        emplazamiento: { ine: "29084", municipio: "Ronda", altitud: 740 },
        viento: { zona: "A", aspereza: "III" },
        sismo: { terreno: "II", mu: 2 },
      },
    },
    obra: {
      uso: "A",
      materiales: { forjados: "HA-25", pilares: "HA-25", muros: "HA-25", zapatas: "HA-25" },
      armado: ARMADO_OBRA,
      terreno: TERRENO,
      incendio: { resistencia: 30, plantas: { PB: 90 } },
    },
    armado: { zapatas: Object.fromEntries(XS.map((_, i) => [`P${16 + i}`, {}])) },
  };
  // El terreno, hasta la planta baja, con 5 kN/m² encima: en reposo, porque los forjados sujetan el muro
  const e = empujesDesdeTerreno(p.modelo, "M1", "derecho", "ET", { gamma: 18, phi: 30, altura: 3, q: 5, coeficiente: "reposo" }, true);
  if (!e.ok) throw new Error(e.mensaje);
  p = hacer(p, e.operacion, "empuje");
  p = zunchos(p, 0.35, ["L-N1", "L-TER"]);
  p = zunchos(p, 0.3, ["L-CUB-N"]);
  // Suben hacia el fondo, apartadas de los pilares de la medianera; la de la derecha, en simetría
  const t = { forma: "recta", desde: "SOT", hasta: "N1", ancho: 0.95, huella: 0.28, tabicas: [16], canto: 0.18, solado: 1, uso: 3, restringida: true, deslizante: true } as const;
  p = escalera(p, "SOT", [[6.9, 2.4], [6.9, 4], [6, 2.4]], t);
  p = escalera(p, "SOT", [[9.1, 2.4], [9.1, 4], [10, 2.4]], t);
  p = vigasCimentacion(p, [["P16", "P17"], ["P17", "P18"], ["P18", "P19"], ["P19", "P20"]]);
  return abacos(p);
}
