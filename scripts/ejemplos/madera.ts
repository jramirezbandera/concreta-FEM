/**
 * Una casa de madera en Burgos: 12 × 7 m, dos plantas, cubierta a dos aguas de pares y correas y un porche.
 *
 *  - Doce pilares de 180 × 180 GL24h, articulados en la base y continuos en las dos plantas.
 *  - En la planta primera, vigas de laminada y viguetas C24, con un tablero que se da por calculado como
 *    diafragma; y el hueco de una escalera ligera de madera, con sus brochales.
 *  - La cubierta, de barras: cuatro pórticos de pares con su pendolón y su tirante, y encima la hilera y las
 *    correas, que descansan en ellos y vuelan en los hastiales. Sin forjado: el tablero son los faldones.
 *  - El porche, de una vertiente, sobre pies derechos con sus jabalcones; por debajo pasa el viento.
 *  - Lo que la sujeta: diagonales en las cuatro fachadas y tirantes cruzados en los faldones.
 *  - R 30 en toda la obra, con la madera a la vista salvo las diagonales, que van dentro de las fachadas.
 */
import { ARMADO_OBRA, ARTICULADA, BIARTICULADA, caso, casos, cubierta, ejes, escalera, perfil, rect, rectangular, superficie, TERRENO, enViga, vigasCimentacion, type J } from "./comun.ts";

const XS = [0, 4, 8, 12];
const YS = [0, 3.5, 7];
/** Lo que sube la cubierta de los aleros a la cumbrera, m (24°), y lo que vuelan los pares y las correas. */
const [CUMBRE, VUELO] = [1.6, 0.5];
const PENDIENTE = CUMBRE / 3.5;
/** El porche: hasta dónde sale y la cota de su cubierta en la casa (la planta primera) y en los pies derechos, m. */
const PORCHE = { y: -3, alto: 3, bajo: 2.35 };
/** La nieve de Burgos a 860 m, kN/m² (DB SE-AE, tabla 3.8; se comprueba en la prueba de los ejemplos). */
const NIEVE = 0.6;

const r3 = (x: number) => Math.round(x * 1000) / 1000;
type Punto = [planta: string, x: number, y: number, dz?: number];
const barra = (id: string, a: Punto, b: Punto, seccion: string, mas: J = {}): J => {
  const p = ([planta, x, y, dz]: Punto) => ({ planta, x, y, ...(dz ? { dz: r3(dz) } : {}) });
  return { id, inicio: p(a), fin: p(b), seccion, liberaciones: BIARTICULADA, ...mas };
};

export function madera(): J {
  const pilares: J[] = YS.flatMap((y, j) => XS.map((x, i) => ({ id: `P${(2 - j) * XS.length + i + 1}`, x, y, desde: "CIM", hasta: "CUB", seccion: "P180x180", base: "articulado" })));
  const viga = (id: string, planta: string, a: number[], b: number[], seccion: string): J => ({ id, planta, puntos: [a, b], seccion, liberaciones: BIARTICULADA });
  const vigas: J[] = [
    // La planta primera, según X, y sus testeros
    ...YS.flatMap((y, j) => XS.slice(1).map((x, i) => viga(`VX${j + 1}-${i + 1}`, "PL1", [XS[i]!, y], [x, y], j === 1 ? "V180x400" : "V140x360"))),
    ...[0, 12].flatMap((x, i) => YS.slice(1).map((y, j) => viga(`VY${i + 1}-${j + 1}`, "PL1", [x, YS[j]!], [x, y], "V120x240"))),
    // En la cubierta: los durmientes, y el tirante de cada pórtico
    ...[0, 7].flatMap((y, j) => XS.slice(1).map((x, i) => viga(`DU${j + 1}-${i + 1}`, "CUB", [XS[i]!, y], [x, y], "V140x240"))),
    ...XS.slice(1).map((x, i) => viga(`AT-${i + 1}`, "CUB", [XS[i]!, 3.5], [x, 3.5], "V120x240")),
    // Los testeros, sujetos al alero desde su pilar del centro
    ...([[0, 4], [12, 8]] as const).flatMap(([a, b], i) => [0, 7].map((y, j) => viga(`CV${2 * i + j + 1}`, "CUB", [a, 3.5], [b, y], "V120x240"))),
    ...XS.flatMap((x, i) => YS.slice(1).map((y, j) => viga(`TI${i + 1}-${j + 1}`, "CUB", [x, YS[j]!], [x, y], "V120x240"))),
  ];
  const barras: J[] = [];
  // El par, articulado en la cumbrera y suelto en la punta del alero, pasa por encima del durmiente
  const PAR = { descansa: true, liberaciones: { fin: ARTICULADA } };
  // Los pórticos de cubierta: pendolón y dos pares, que vuelan en el alero
  for (const [i, x] of XS.entries()) {
    barras.push(barra(`PE${i + 1}`, ["CUB", x, 3.5], ["CUB", x, 3.5, CUMBRE], "B140x140"));
    barras.push(barra(`PAS${i + 1}`, ["CUB", x, -VUELO, -VUELO * PENDIENTE], ["CUB", x, 3.5, CUMBRE], "V160x320", PAR));
    barras.push(barra(`PAN${i + 1}`, ["CUB", x, 7 + VUELO, -VUELO * PENDIENTE], ["CUB", x, 3.5, CUMBRE], "V160x320", PAR));
  }
  // La hilera, a tramos entre pórticos, y las correas, enteras de hastial a hastial, descansando en los pares
  const correa = (id: string, y: number, seccion: string) => barra(id, ["CUB", -VUELO, y, CUMBRE - Math.abs(y - 3.5) * PENDIENTE], ["CUB", 12 + VUELO, y, CUMBRE - Math.abs(y - 3.5) * PENDIENTE], seccion, { descansa: true, liberaciones: undefined });
  for (const [k, [a, b]] of [[-VUELO, 4], [4, 8], [8, 12 + VUELO]].entries()) barras.push(barra(`HI${k + 1}`, ["CUB", a!, 3.5, CUMBRE], ["CUB", b!, 3.5, CUMBRE], "V140x240", { descansa: true, liberaciones: k === 1 ? BIARTICULADA : k ? { inicio: ARTICULADA } : { fin: ARTICULADA } }));
  for (const [k, y] of [-0.4, 1.1667, 2.3333, 4.6667, 5.8333, 7.4].entries()) barras.push(correa(`CO${k + 1}`, y, "V140x240"));
  // Los tirantes de los faldones, en los vanos de los extremos: llevan el viento a los durmientes
  for (const [k, y] of [0, 7].entries())
    for (const [n, a, b] of [[1, 0, 4], [2, 12, 8]] as const) {
      barras.push(barra(`TF${2 * k + n}A`, ["CUB", a, y], ["CUB", b, 3.5, CUMBRE], "CHS48.3x3.2", { soloTraccion: true }));
      barras.push(barra(`TF${2 * k + n}B`, ["CUB", b, y], ["CUB", a, 3.5, CUMBRE], "CHS48.3x3.2", { soloTraccion: true }));
    }
  // Las diagonales de las fachadas, en las dos plantas
  for (const [k, [de, a]] of ([["CIM", "PL1"], ["PL1", "CUB"]] as const).entries()) {
    for (const [l, y] of [["S", 0], ["N", 7]] as const) {
      barras.push(barra(`D${k}-${l}1`, [de, 0, y], [a, 4, y], "B140x140"), barra(`D${k}-${l}2`, [de, 12, y], [a, 8, y], "B140x140"));
    }
    for (const [l, x] of [["O", 0], ["E", 12]] as const) {
      barras.push(barra(`D${k}-${l}1`, [de, x, 0], [a, x, 3.5], "B140x140"), barra(`D${k}-${l}2`, [de, x, 7], [a, x, 3.5], "B140x140"));
    }
  }
  // El porche: pies derechos, viga de borde, pares a los pilares de la casa, correas y jabalcones
  const { y: YP, alto, bajo } = PORCHE;
  for (const [i, x] of XS.entries()) {
    barras.push(barra(`PP${i + 1}`, ["CIM", x, YP], ["CIM", x, YP, bajo], "B140x140"));
    barras.push(barra(`PO${i + 1}`, ["CIM", x, YP, bajo], ["PL1", x, 0], "V140x280"));
    for (const s of [-1, 1]) {
      const xj = x + s * 0.7;
      if (xj > 0 && xj < 12) barras.push(barra(`JA${i + 1}${s < 0 ? "I" : "D"}`, ["CIM", x, YP, bajo - 0.7], ["CIM", xj, YP, bajo], "B100x100"));
    }
  }
  barras.push(barra("VB", ["CIM", 0, YP, bajo], ["CIM", 12, YP, bajo], "V140x240", { descansa: true }));
  for (const [k, y] of [-2, -1].entries()) barras.push(barra(`CP${k + 1}`, ["CIM", 0, y, bajo + ((y - YP) / 3) * (alto - bajo)], ["CIM", 12, y, bajo + ((y - YP) / 3) * (alto - bajo)], "V140x240", { descansa: true }));
  for (const [n, a, b] of [[1, 0, 4], [2, 12, 8]] as const) barras.push(barra(`TP${n}A`, ["CIM", a, YP, bajo], ["PL1", b, 0], "CHS48.3x3.2", { soloTraccion: true }), barra(`TP${n}B`, ["CIM", b, YP, bajo], ["PL1", a, 0], "CHS48.3x3.2", { soloTraccion: true }));

  const forjado = (id: string, nombre: string, y0: number, y1: number): J => ({ id, nombre, planta: "PL1", contorno: rect(0, y0, 12, y1), direccion: 90, intereje: 0.6, seccion: "VG120x240", pp: 0.45 });
  let p: J = {
    esquema: "concreta-fem/proyecto@1",
    nombre: "Casa de madera con porche",
    descripcion:
      "Casa de dos plantas en Burgos, toda de madera. Para ver las vigas y viguetas de madera, las barras a media altura (pares, pendolones, correas, jabalcones y tirantes), los faldones y las fachadas que recogen la teja, la nieve y el viento, el porche abierto, una escalera ligera y la resistencia al fuego. Las cargas y el terreno son de ejemplo, no de un estudio.",
    modelo: {
      plantas: [
        // Sin forjado: lo que recoge el viento son los faldones y las fachadas
        { id: "CUB", nombre: "Aleros", tipo: "cubierta", altura: null, diafragma: "ninguno" },
        // El tablero, clavado y calculado como diafragma
        { id: "PL1", nombre: "Planta primera", altura: 2.6, diafragma: "rigido" },
        { id: "CIM", nombre: "Cimentación", altura: 3 },
      ],
      materiales: [
        { id: "GL24h", tipo: "madera", clase: "GL24h" },
        { id: "C24", tipo: "madera", clase: "C24" },
        { id: "S275", tipo: "acero" },
        { id: "HA-25", tipo: "hormigon", fck: 25 },
      ],
      secciones: [
        rectangular("P180x180", "GL24h", 0.18, 0.18), rectangular("V180x400", "GL24h", 0.18, 0.4), rectangular("V140x360", "GL24h", 0.14, 0.36), rectangular("V160x320", "GL24h", 0.16, 0.32), rectangular("V140x280", "GL24h", 0.14, 0.28), rectangular("V140x240", "GL24h", 0.14, 0.24),
        rectangular("V120x240", "GL24h", 0.12, 0.24), rectangular("B120x200", "GL24h", 0.12, 0.2), rectangular("VG120x240", "C24", 0.12, 0.24), rectangular("B140x140", "C24", 0.14, 0.14), rectangular("B100x100", "C24", 0.1, 0.1),
        perfil("CHS48.3x3.2"),
      ],
      pilares,
      vigas,
      barras,
      // Los pies derechos del porche, en su dado
      apoyos: XS.map((x, i) => ({ id: `AP${i + 1}`, planta: "CIM", x, y: YP, coartados: [true, true, true, false, false, true] })),
      panos: [forjado("F1", "Planta primera, sur", 0, 3.5), forjado("F2", "Planta primera, norte", 3.5, 7)],
      ejes: ejes(XS, [YP, ...YS]),
      casos: casos(caso("Q", "Uso, vivienda", "Q", "uso-A"), caso("M", "Mantenimiento de la cubierta", "Q", "uso-G1"), caso("S", "Nieve", "S", "nieve-hasta-1000")),
      cargas: [
        ...["F1", "F2"].flatMap((f) => [superficie("CM", "PL1", { pano: f }, 1.5), superficie("Q", "PL1", { pano: f }, 2)]),
        // El cerramiento de entramado, sobre las vigas de fachada de la planta primera
        ...vigas.filter((v) => /^VX[13]-|^VY/.test(v.id)).map((v) => enViga("CM", v.id, 2.5)),
      ],
      acciones: { emplazamiento: { provincia: "09", municipio: "Burgos", altitud: 860 }, viento: { zona: "B", aspereza: "IV" } },
    },
    obra: {
      uso: "A",
      materiales: { zapatas: "HA-25", perfiles: "S275" },
      armado: ARMADO_OBRA,
      terreno: TERRENO,
      madera: { claseServicio: 1 },
      incendio: { resistencia: 30, proteccion: { barras: { tipo: "yeso", clase: "A", espesor: 15 } } },
    },
    armado: { zapatas: Object.fromEntries(pilares.map((x) => [x.id, {}])) },
  };
  p = cubierta(p);
  for (const f of p.modelo.faldones) {
    // El del porche, abierto por debajo
    if (f.contorno.every((q: number[]) => q[1]! <= 0.01) && f.planta === "CIM") f.abierta = true;
    p.modelo.cargas.push(superficie("CM", f.planta, { faldon: f.id }, 1.2), superficie("S", f.planta, { faldon: f.id }, NIEVE), superficie("M", f.planta, { faldon: f.id }, 1));
  }
  // Junto a la viga del centro, en el forjado del norte
  p = escalera(p, "CIM", [[8.2, 4.55], [6, 4.55], [8.2, 5.5]], { tipo: "madera", material: "C24", forma: "recta", desde: "CIM", hasta: "PL1", ancho: 0.95, huella: 0.25, tabicas: [16], restringida: true, peso: 0.5, uso: 3 });
  return vigasCimentacion(p, []);
}
