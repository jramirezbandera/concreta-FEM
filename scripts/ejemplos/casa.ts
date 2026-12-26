/**
 * Casa entre medianeras en Antequera: 7,50 × 13,40 m, dos plantas y azotea con su casetón. Es la obra para
 * empezar: hormigón, forjados de viguetas, escalera de ida y vuelta y zapatas de medianera con centradoras.
 *
 *  - Los pilares de las medianeras, con la cara de fuera fija en el lindero (punto fijo).
 *  - La fachada vuela 1,05 m sobre la calle: las vigas de los pórticos siguen en voladizo.
 *  - La escalera sube de la cimentación a la azotea, con el rellano en una viga entre dos pilares y una junta
 *    que la deja deslizar, y abre su hueco en los dos forjados con sus brochales.
 */
import { ARMADO_OBRA, caso, casos, ejes, enViga, escalera, rect, rectangular, superficie, TERRENO, vigasCimentacion, zunchos, type J } from "./comun.ts";

const [XI, XC, XD] = [0, 3.9, 7.5];
/** Los ejes de las vigas de medianera: el del pilar, a 15 cm del lindero. */
const [VI, VD] = [0.15, 7.35];
const YS = [1.2, 5.2, 9.2, 13.25];
const Y0 = 0.15;

export function casa(): J {
  const pilares = YS.flatMap((y, j) =>
    [XI, XC, XD].map((x, i) => ({
      id: `P${(YS.length - 1 - j) * 3 + i + 1}`,
      x,
      y,
      desde: "CIM",
      // Los del casetón de la escalera, una planta más
      hasta: i > 0 && (j === 1 || j === 2) ? "CAS" : "CUB",
      seccion: "P30x30",
      ...(i === 1 ? {} : { fijo: i === 0 ? "mitad-izquierda" : "mitad-derecha" }),
    })),
  );
  const vigas: J[] = [];
  const carga: J[] = [];
  for (const [n, planta] of ["N1", "CUB"].entries()) {
    const azotea = planta === "CUB";
    for (const [i, x] of [VI, XC, VD].entries()) {
      const ys = [Y0, ...YS];
      for (let k = 1; k < ys.length; k++) {
        const id = `V${n + 1}${"ABC"[i]}${k}`;
        vigas.push({ id, planta, puntos: [[x, ys[k - 1]!], [x, ys[k]!]], seccion: i === 1 ? "V30x45" : "V30x30" });
        // El cerramiento de medianera de la planta de encima o el peto de la azotea
        if (i !== 1) carga.push(enViga("CM", id, azotea ? 3 : 6));
      }
    }
    // Las fachadas, y los atados entre pórticos
    for (const [k, y] of [Y0, ...YS].entries()) {
      if (k === 1) continue;
      const fachada = k === 0 || k === 4;
      for (const [i, [a, b]] of ([[VI, XC], [XC, VD]] as const).entries()) {
        // Entre los pórticos, sólo junto a la escalera: en el otro vano iría paralela a las viguetas
        if (!fachada && i === 0) continue;
        const id = `Z${n + 1}-${k + 1}${"AB"[i]}`;
        vigas.push({ id, planta, puntos: [[a, y], [b, y]], seccion: "V30x30" });
        if (fachada) carga.push(enViga("CM", id, azotea ? 3 : 7));
      }
    }
  }
  const forjado = (id: string, nombre: string, planta: string): J => ({
    id, nombre, planta, contorno: rect(VI, Y0, VD, YS[3]!), direccion: 0, intereje: 0.7,
    vigueta: { ancho: 0.14, bovedilla: 0.25, capa: 0.05, material: "HA-25" }, bovedilla: "hormigon",
  });
  let p: J = {
    esquema: "concreta-fem/proyecto@1",
    nombre: "Casa entre medianeras",
    descripcion:
      "Vivienda de dos plantas y azotea entre medianeras, en Antequera. Para empezar: pilares con la cara fija en el lindero, forjados de viguetas 25+5, fachada en voladizo, escalera de ida y vuelta con su hueco, casetón de losa maciza y zapatas de medianera con vigas centradoras. Las cargas y el terreno son de ejemplo, no de un estudio.",
    modelo: {
      plantas: [
        { id: "CAS", nombre: "Casetón", tipo: "cubierta", altura: null },
        { id: "CUB", nombre: "Azotea", altura: 2.6 },
        { id: "N1", nombre: "Planta primera", altura: 3 },
        { id: "CIM", nombre: "Cimentación", altura: 3.5 },
      ],
      materiales: [{ id: "HA-25", tipo: "hormigon", fck: 25 }],
      secciones: [rectangular("P30x30", "HA-25", 0.3, 0.3), rectangular("V30x45", "HA-25", 0.3, 0.45), rectangular("V30x30", "HA-25", 0.3, 0.3)],
      pilares,
      vigas,
      panos: [forjado("F1", "Techo de planta baja", "N1"), forjado("F2", "Azotea", "CUB")],
      losas: [{ id: "L1", nombre: "Casetón", planta: "CAS", contorno: rect(3.75, 5.05, 7.5, 9.35), espesor: 0.2, material: "HA-25" }],
      ejes: ejes([VI, XC, VD], YS),
      casos: casos(caso("Q", "Uso, vivienda", "Q", "uso-A"), caso("QC", "Mantenimiento del casetón", "Q", "uso-G1"), caso("S", "Nieve", "S", "nieve-hasta-1000")),
      cargas: [
        superficie("CM", "N1", { pano: "F1" }, 2),
        superficie("Q", "N1", { pano: "F1" }, 2),
        superficie("CM", "CUB", { pano: "F2" }, 2.5),
        superficie("Q", "CUB", { pano: "F2" }, 2),
        superficie("CM", "CAS", { losa: "L1" }, 1.5),
        superficie("QC", "CAS", { losa: "L1" }, 1),
        superficie("S", "CUB", { pano: "F2" }, 0.4),
        superficie("S", "CAS", { losa: "L1" }, 0.4),
        ...carga,
      ],
      acciones: {
        emplazamiento: { ine: "29015", municipio: "Antequera", altitud: 575 },
        viento: { zona: "A", aspereza: "IV", rasante: 0.5 },
        sismo: { terreno: "II", mu: 2, },
      },
    },
    obra: {
      uso: "A",
      materiales: { forjados: "HA-25", pilares: "HA-25", muros: "HA-25", zapatas: "HA-25" },
      armado: ARMADO_OBRA,
      terreno: TERRENO,
    },
    armado: {
      // Contra los vecinos y, en la fachada, también contra la calle: las de las esquinas, por los dos lados
      zapatas: Object.fromEntries(pilares.map((x) => [x.id, ({ linderos: [...(x.fijo ? [x.x === XI ? "-x" : "+x"] : []), ...(x.y === YS[0] ? ["-y"] : [])] })]).map(([id, z]: J) => [id, z.linderos.length ? z : {}])),
    },
  };
  p = zunchos(p);
  // Junto a la medianera de la derecha, entre las dos vigas de atado
  p = escalera(p, "CIM", [[5.1, 5.35], [5.1, 7], [7, 5.35]], { forma: "U", desde: "CIM", hasta: "CUB", ancho: 1, ojo: 0.1, huella: 0.3, izquierdo: { tipo: "barandilla", peso: 0.5 }, solado: 1, uso: 3, apoyo: "viga", pilares: ["P5", "P6"], deslizante: true });
  // Cada fila, con sus dos centradoras hasta el pilar del centro; y el atado de fila a fila
  const fila = (j: number) => [0, 1, 2].map((i) => `P${(3 - j) * 3 + i + 1}`) as [string, string, string];
  const pares: [string, string][] = [];
  for (let j = 0; j < 4; j++) {
    const [a, b, c] = fila(j);
    pares.push([a, b], [c, b]);
    if (j) for (let i = 0; i < 3; i++) pares.push([fila(j - 1)[i]!, fila(j)[i]!]);
  }
  return vigasCimentacion(p, pares);
}
