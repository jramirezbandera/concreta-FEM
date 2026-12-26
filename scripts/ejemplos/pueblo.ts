/**
 * Una casa de pueblo en Sigüenza, entre dos vecinos, con muros de carga de ladrillo: 7,00 × 11,00 m, dos
 * plantas y azotea.
 *
 *  - Las medianeras y el muro de la escalera, de un pie de ladrillo perforado; llevan los forjados, pero no el
 *    viento: eso lo hacen los pórticos de hormigón de las dos fachadas y del centro.
 *  - Forjados de viguetas metálicas con bovedilla cerámica, vano a vano.
 *  - Zapatas corridas bajo los muros, las de medianera con vigas centradoras hasta los pilares del centro.
 *  - Sin sismo: el municipio no está en el anejo de la norma. Nieve de más de 1000 m de altitud.
 */
import { ARMADO_OBRA, caso, casos, ejes, enViga, escalera, perfil, rect, rectangular, superficie, TERRENO, vigasCimentacion, type J } from "./comun.ts";

/** Los ejes de los muros de medianera (24 cm, con 3 cm de junta con el vecino), del muro del centro y de las fachadas. */
const [XI, XC, XD] = [0.15, 3.5, 6.85];
const [Y0, YA, YB, Y1] = [0.15, 3.7, 7.3, 10.85];

export function pueblo(): J {
  const pilar = (n: number, x: number, y: number): J => ({ id: `P${n}`, x, y, desde: "CIM", hasta: "CUB", seccion: "P30x30" });
  const pilares = [pilar(1, 0.15, Y1), pilar(2, XC, Y1), pilar(3, 6.85, Y1), pilar(4, XC, YB), pilar(5, XC, YA), pilar(6, 0.15, Y0), pilar(7, XC, Y0), pilar(8, 6.85, Y0)];
  const vigas: J[] = [];
  const cargas: J[] = [];
  for (const [n, planta] of ["N1", "CUB"].entries()) {
    const viga = (id: string, a: number[], b: number[], seccion: string, q = 0) => {
      vigas.push({ id: `${id}-${n + 1}`, planta, puntos: [a, b], seccion });
      if (q) cargas.push(enViga("CM", `${id}-${n + 1}`, q));
    };
    // Las fachadas, con su cerramiento o su peto, y los dos tramos del pórtico del centro
    const f = planta === "CUB" ? 3 : 8;
    viga("VF1", [0.15, Y0], [XC, Y0], "V30x35", f);
    viga("VF2", [XC, Y0], [6.85, Y0], "V30x35", f);
    viga("VF3", [0.15, Y1], [XC, Y1], "V30x35", f);
    viga("VF4", [XC, Y1], [6.85, Y1], "V30x35", f);
    viga("VC1", [XC, Y0], [XC, YA], "V30x40");
    viga("VC2", [XC, YB], [XC, Y1], "V30x40");
    // A los lados de la escalera, del pilar al muro de la medianera
    viga("VE1", [XC, YA], [XD, YA], "V30x30");
    viga("VE2", [XC, YB], [XD, YB], "V30x30");
  }
  const forjado = (id: string, nombre: string, planta: string, x0: number, x1: number): J => ({
    id, nombre, planta, contorno: rect(x0, Y0, x1, Y1), direccion: 0, intereje: 0.7, seccion: "IPE160", capa: 0.05, bovedilla: "ceramica", continuas: false,
  });
  const panos = [forjado("F1", "Planta primera, izquierda", "N1", XI, XC), forjado("F2", "Planta primera, derecha", "N1", XC, XD), forjado("F3", "Azotea, izquierda", "CUB", XI, XC), forjado("F4", "Azotea, derecha", "CUB", XC, XD)];
  let p: J = {
    esquema: "concreta-fem/proyecto@1",
    nombre: "Casa de pueblo con muros de carga",
    descripcion:
      "Casa de dos plantas y azotea entre dos vecinos, en Sigüenza. Para ver los muros de carga de ladrillo con su comprobación, el hueco de una puerta en un muro, los forjados de viguetas metálicas, la escalera de ida y vuelta sobre un murete y las zapatas corridas de medianera con centradoras. Sin sismo y con nieve de altitud. Las cargas y el terreno son de ejemplo, no de un estudio.",
    modelo: {
      plantas: [
        { id: "CUB", nombre: "Azotea", tipo: "cubierta", altura: null },
        { id: "N1", nombre: "Planta primera", altura: 2.8 },
        { id: "CIM", nombre: "Cimentación", altura: 3.3 },
      ],
      materiales: [
        { id: "HA-25", tipo: "hormigon", fck: 25 },
        { id: "S275", tipo: "acero" },
        { id: "LP24", tipo: "fabrica", pieza: "perforado", fb: 15, fm: 7.5 },
      ],
      secciones: [rectangular("P30x30", "HA-25", 0.3, 0.3), rectangular("V30x30", "HA-25", 0.3, 0.3), rectangular("V30x35", "HA-25", 0.3, 0.35), rectangular("V30x40", "HA-25", 0.3, 0.4), perfil("IPE160")],
      pilares,
      vigas,
      panos,
      muros: [
        { id: "M1", nombre: "Medianera izquierda", puntos: [[XI, Y0], [XI, Y1]], desde: "CIM", hasta: "CUB", espesor: 0.24, material: "LP24" },
        { id: "M2", nombre: "Medianera derecha", puntos: [[XD, Y0], [XD, Y1]], desde: "CIM", hasta: "CUB", espesor: 0.24, material: "LP24" },
        // El de la escalera, con una puerta en cada planta
        { id: "M3", nombre: "Muro de la escalera", puntos: [[XC, 3.85], [XC, 7.15]], desde: "CIM", hasta: "CUB", espesor: 0.24, material: "LP24", huecos: [{ desde: 0.7, hasta: 1.6, z0: 0.3, z1: 2.4 }, { desde: 0.7, hasta: 1.6, z0: 3.3, z1: 5.4 }] },
      ],
      ejes: ejes([XI, XC, XD], [Y0, YA, YB, Y1]),
      casos: casos(caso("Q", "Uso, vivienda", "Q", "uso-A"), caso("S", "Nieve", "S", "nieve-mas-de-1000")),
      cargas: [
        ...["F1", "F2"].flatMap((x) => [superficie("CM", "N1", { pano: x }, 2), superficie("Q", "N1", { pano: x }, 2)]),
        ...["F3", "F4"].flatMap((x) => [superficie("CM", "CUB", { pano: x }, 2.5), superficie("Q", "CUB", { pano: x }, 1), superficie("S", "CUB", { pano: x }, 1)]),
        ...cargas,
      ],
      acciones: {
        emplazamiento: { provincia: "19", municipio: "Sigüenza", altitud: 1005 },
        viento: { zona: "A", aspereza: "IV" },
        nieve: { zonaInvernal: 3 },
      },
    },
    obra: {
      uso: "A",
      materiales: { forjados: "HA-25", pilares: "HA-25", muros: "HA-25", perfiles: "S275", zapatas: "HA-25" },
      armado: ARMADO_OBRA,
      terreno: TERRENO,
      fabrica: { control: "I", ejecucion: "B" },
    },
    armado: {
      // Los pilares de las esquinas arrancan en los muros: su carga va a la zapata corrida
      zapatas: Object.fromEntries(pilares.filter((x) => x.x === XC).map((x) => [x.id, {}])),
      zapatasCorridas: {
        M1: { lindero: "izquierda", centradoras: { P2: {}, P4: {}, P5: {}, P7: {} } },
        M2: { lindero: "derecha", centradoras: { P2: {}, P4: {}, P5: {}, P7: {} } },
        M3: {},
      },
      // Al otro lado de las medianeras están las casas de los vecinos: el viento no les da
      fabrica: { M1: { entrega: 200, interior: true }, M2: { entrega: 200, interior: true } },
    },
  };
  p = escalera(p, "CIM", [[4.63, 3.85], [4.63, 6], [6, 3.85]], { forma: "U", desde: "CIM", hasta: "CUB", ancho: 1, ojo: 0.1, huella: 0.28, izquierdo: { tipo: "barandilla", peso: 0.5 }, solado: 1, uso: 3, apoyo: "murete", materialMurete: "LP24", espesor: 0.12 });
  return vigasCimentacion(p, [["P2", "P4"], ["P5", "P7"]]);
}
