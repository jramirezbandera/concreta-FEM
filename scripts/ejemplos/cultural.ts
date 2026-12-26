/**
 * Un centro cultural en Lucena: una sala con graderío para unas ciento sesenta personas y su vestíbulo.
 *
 *  - El graderío es una losa inclinada que baja del vestíbulo alto al nivel de la escena, con sus vigas según la
 *    pendiente; unos pilares la cruzan y otros acaban en ella.
 *  - La fachada de la entrada va en ángulo: pilares girados y un forjado que no es un rectángulo.
 *  - La sala, sin pilares: vigas peraltadas de 12 m que dejan el techo liso, con cargas colgadas sobre la escena.
 *  - Una escalera en C con sus rellanos en muretes.
 *  - El terreno es un relleno: encepados de micropilotes, con el terreno por capas.
 */
import { ARMADO_OBRA, caso, casos, ejes, enViga, escalera, rectangular, superficie, TERRENO, vigasCimentacion, type J } from "./comun.ts";

/** Los ejes de la sala: el fondo del vestíbulo, el medio del graderío, la escena y su testero. */
const [B, C, D, E] = [6, 11.4, 17.2, 23.2];
/** Donde acaba el graderío, al pie de la escena. */
const PIE = 16.8;
const ANCHO = 12;
const YS = [0, 4, 8, ANCHO];
/** La fachada de la entrada, en ángulo: su x a la altura de cada y. */
const fachada = (y: number) => Math.round(-0.2 * y * 1000) / 1000;
/** El ángulo de la fachada con Y, en grados. */
const GIRO = Math.round((Math.atan(0.2) * 180 * 1000) / Math.PI) / 1000;

export function cultural(): J {
  const pilares: J[] = [
    ...YS.map((y, j) => ({ id: `P${j + 1}`, x: fachada(y), y, giro: GIRO, desde: "CIM", hasta: "CUB", seccion: "P30x40" })),
    ...YS.map((y, j) => ({ id: `P${j + 5}`, x: B, y, desde: "CIM", hasta: "CUB", seccion: j === 0 || j === 3 ? "P40x40" : "Ø40" })),
    ...[C, D, E].flatMap((x, i) => [0, ANCHO].map((y, j) => ({ id: `P${9 + 2 * i + j}`, x, y, giro: 90, desde: "CIM", hasta: "CUB", seccion: "P35x60" }))),
    // Los del graderío acaban en él
    ...[4, 8].map((y, j) => ({ id: `P${15 + j}`, x: C, y, desde: "CIM", hasta: "VES", seccion: "Ø40" })),
  ];
  const viga = (id: string, planta: string, puntos: number[][], seccion: string, mas: J = {}): J => ({ id, planta, puntos, seccion, ...mas });
  const f = YS.map((y) => [fachada(y), y]);
  const vigas: J[] = [
    // El vestíbulo alto
    ...[1, 2, 3].flatMap((k) => [viga(`VF-${k}`, "VES", [f[k - 1]!, f[k]!], "V30x50"), viga(`VB-${k}`, "VES", [[B, YS[k - 1]!], [B, YS[k]!]], "V40x50")]),
    ...YS.map((y, j) => viga(`VV${j + 1}`, "VES", [f[j]!, [B, y]], "V40x50")),
    // El graderío: según la pendiente y, en medio, de lado a lado
    ...YS.flatMap((y, j) => [viga(`GR${j + 1}-1`, "VES", [[B, y], [C, y]], "V40x50"), viga(`GR${j + 1}-2`, "VES", [[C, y], [PIE, y]], "V30x50")]),
    ...[1, 2, 3].map((k) => viga(`GT-${k}`, "VES", [[C, YS[k - 1]!], [C, YS[k]!]], "V30x50")),
    // La cubierta: las de la sala, peraltadas
    ...[1, 2, 3].flatMap((k) => [viga(`CF-${k}`, "CUB", [f[k - 1]!, f[k]!], "V30x50"), viga(`CB-${k}`, "CUB", [[B, YS[k - 1]!], [B, YS[k]!]], "V30x50")]),
    ...[C, D].map((x, i) => viga(`CS${i + 1}`, "CUB", [[x, 0], [x, ANCHO]], "V40x100", { posicion: "peraltada" })),
    viga("CS3", "CUB", [[E, 0], [E, ANCHO]], "V35x90"),
    ...[0, ANCHO].flatMap((y, j) => [[fachada(y), B], [B, C], [C, D], [D, E]].map(([a, b], i) => viga(`CL${j + 1}-${i + 1}`, "CUB", [[a!, y], [b!, y]], "V30x50"))),
  ];

  let p: J = {
    esquema: "concreta-fem/proyecto@1",
    nombre: "Centro cultural con graderío",
    descripcion:
      "Sala con graderío y vestíbulo en Lucena, con la entrada en ángulo. Para ver un forjado inclinado entre dos plantas con sus vigas y sus pilares, pilares circulares y girados, vigas peraltadas de 12 m, cargas puntuales colgadas, un apoyo lineal, una escalera en C y una cimentación de encepados con micropilotes. Las cargas y el terreno son de ejemplo, no de un estudio.",
    modelo: {
      plantas: [
        { id: "CUB", nombre: "Cubierta", tipo: "cubierta", altura: null, diafragma: "rigido" },
        { id: "VES", nombre: "Vestíbulo alto", altura: 4.2, diafragma: "rigido" },
        { id: "CIM", nombre: "Sala", altura: 3.6 },
      ],
      materiales: [{ id: "HA-30", tipo: "hormigon", fck: 30 }],
      secciones: [
        rectangular("P30x40", "HA-30", 0.3, 0.4),
        rectangular("P40x40", "HA-30", 0.4, 0.4),
        rectangular("P35x60", "HA-30", 0.35, 0.6),
        { id: "Ø40", material: "HA-30", forma: "circular", D: 0.4 },
        rectangular("V30x50", "HA-30", 0.3, 0.5),
        rectangular("V40x50", "HA-30", 0.4, 0.5),
        rectangular("V35x90", "HA-30", 0.35, 0.9),
        rectangular("V40x100", "HA-30", 0.4, 1),
      ],
      pilares,
      vigas,
      losas: [
        // Armada según la fachada en ángulo
        { id: "L1", nombre: "Vestíbulo alto", planta: "VES", contorno: [f[0], [B, 0], [B, ANCHO], f[3]], material: "HA-30", espesor: 0.25, eje1: GIRO },
        { id: "L2", nombre: "Graderío", planta: "VES", contorno: [[B, 0], [PIE, 0], [PIE, ANCHO], [B, ANCHO]], material: "HA-30", espesor: 0.2, plano: [{ x: B, y: 0 }, { x: PIE, y: 0, planta: "CIM" }] },
      ],
      panos: [[fachada(0), B], [B, C], [C, D], [D, E]].map(([a, b], i) => ({
        id: `F${i + 1}`,
        nombre: ["Vestíbulo", "Sala, atrás", "Sala, delante", "Escena"][i],
        planta: "CUB",
        contorno: i ? [[a, 0], [b, 0], [b, ANCHO], [a, ANCHO]] : [f[0], [B, 0], [B, ANCHO], f[3]],
        direccion: 0,
        intereje: 0.7,
        vigueta: { ancho: 0.12, bovedilla: 0.25, capa: 0.05, material: "HA-30" },
        bovedilla: "poliestireno",
      })),
      // El arranque del graderío, en su zapata a pie de escena
      apoyosLineales: [{ id: "AL1", planta: "CIM", puntos: [[PIE, 0], [PIE, 6], [PIE, ANCHO]], coartados: [true, true, true, false, false, false] }],
      ejes: [
        // El de la fachada, en ángulo; los demás, detrás de él
        { id: "A", desde: [0.4, -2], hasta: [-2.8, 14] },
        ...ejes([B, C, D, E], YS, 2).map((e) => (/^[A-D]$/.test(e.id) ? { ...e, id: "BCDE"["ABCD".indexOf(e.id)] } : { ...e, desde: [-4.4, e.desde[1]] })),
      ],
      casos: casos(caso("Q", "Uso, asientos y vestíbulos", "Q", "uso-C"), caso("M", "Mantenimiento de la cubierta", "Q", "uso-G1"), caso("S", "Nieve", "S", "nieve-hasta-1000")),
      cargas: [
        superficie("CM", "VES", { losa: "L1" }, 1.5),
        superficie("Q", "VES", { losa: "L1" }, 5),
        // El peldañeado del graderío, de fábrica ligera, y los asientos fijos
        superficie("CM", "VES", { losa: "L2" }, 2),
        superficie("Q", "VES", { losa: "L2" }, 4),
        ...[1, 2, 3, 4].flatMap((k) => [superficie("CM", "CUB", { pano: `F${k}` }, 2.5), superficie("M", "CUB", { pano: `F${k}` }, 1), superficie("S", "CUB", { pano: `F${k}` }, 0.3)]),
        // Las fachadas de la sala, de fábrica, en las vigas del graderío
        ...[1, 4].flatMap((j) => [1, 2].map((k) => enViga("CM", `GR${j}-${k}`, 9))),
        ...[1, 2, 3].map((k) => enViga("CM", `VF-${k}`, 6)),
        // Los equipos colgados sobre la escena: el telón, y los altavoces en una ménsula
        ...[4, 8].map((y, i) => ({ tipo: "puntual", id: `CM-telon-${i + 1}`, caso: "CM", planta: "CUB", x: D, y, F: [0, 0, -12] })),
        ...[2.5, 9.5].map((y, i) => ({ tipo: "puntual", id: `CM-altavoces-${i + 1}`, caso: "CM", planta: "CUB", x: D, y, F: [0, 0, -4], M: [0, 3, 0] })),
      ],
      acciones: {
        emplazamiento: { ine: "14038", municipio: "Lucena", altitud: 487 },
        viento: { zona: "A", aspereza: "IV" },
        sismo: { terreno: "III", mu: 2, importancia: "especial", escaleras: true },
      },
    },
    obra: {
      uso: "C",
      materiales: { pilares: "HA-30", forjados: "HA-30", zapatas: "HA-30" },
      armado: ARMADO_OBRA,
      terreno: {
        ...TERRENO,
        cota: -0.5,
        nivelFreatico: 6,
        capas: [
          { nombre: "Relleno", espesor: 3, tipo: "granular", rflim: 0, nspt: 5, E: 6000 },
          { nombre: "Arcilla", espesor: 5, tipo: "cohesivo", rflim: 0.12, nspt: 14, su: 80, E: 15000 },
          { nombre: "Marga", espesor: 15, tipo: "cohesivo", rflim: 0.3, nspt: 45, su: 300, E: 60000 },
        ],
      },
      micropilotes: { inyeccion: "IR", ejecucion: "revestimiento-recuperable" },
      incendio: { plantas: { VES: 90, CUB: 90 } },
    },
    armado: { encepados: Object.fromEntries(pilares.map((x) => [x.id, {}])) },
  };
  p = escalera(p, "CIM", [[0.2, 8.45], [0.2, 10], [1.6, 8.45]], { forma: "C", desde: "CIM", hasta: "VES", ancho: 1.4, huella: 0.29, solado: 1.2, uso: 5, izquierdo: { tipo: "barandilla", peso: 0.8 }, apoyo: "murete", materialMurete: "LP24", espesor: 0.24 });
  // Las vigas de los lados de su hueco, hasta las del forjado
  for (const v of p.modelo.vigas) if (/^Z-L1-/.test(v.id)) v.puntos = v.puntos.map(([x, y]: number[]) => [x, y! > 10 ? ANCHO : 8]);
  return vigasCimentacion(p, [
    ["P1", "P2"], ["P2", "P3"], ["P3", "P4"], ["P5", "P6"], ["P6", "P7"], ["P7", "P8"], ["P1", "P5"], ["P2", "P6"], ["P3", "P7"], ["P4", "P8"],
    ["P5", "P9"], ["P9", "P11"], ["P11", "P13"], ["P8", "P10"], ["P10", "P12"], ["P12", "P14"], ["P6", "P15"], ["P7", "P16"], ["P9", "P15"], ["P15", "P16"], ["P16", "P10"], ["P13", "P14"],
  ]);
}
