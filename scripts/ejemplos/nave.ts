/**
 * Una nave de exposición y taller en Alcalá de Guadaíra, en una parcela con desnivel: 30 × 18 m, con el taller
 * abajo y la exposición arriba, a la que se entra por la calle de más altura.
 *
 *  - Arriba, siete pórticos de acero a dos aguas cada 5 m, con pilares HEB y dinteles IPE de nudos rígidos.
 *  - Correas continuas que descansan en los dinteles, y cruces de San Andrés en los vanos de los extremos.
 *  - Sin forjado arriba: el panel de la cubierta y el de las fachadas son faldones y fachadas, que recogen la nieve
 *    y el viento; en el hastial de la entrada, el portón que puede estar abierto.
 *  - El forjado de la exposición, de chapa colaborante sobre vigas IPE, con una escalera metálica ligera.
 *  - R 60 en la planta de abajo, con sus pilares y sus vigas protegidos.
 */
import { ARMADO_OBRA, BIARTICULADA, caso, casos, cubierta, ejes, enViga, escalera, perfil, rect, superficie, TERRENO, vigasCimentacion, type J } from "./comun.ts";

const XS = [0, 5, 10, 15, 20, 25, 30];
const YS = [0, 6, 12, 18];
const [ANCHO, MEDIO] = [18, 9];
/** Lo que sube la cumbrera sobre los aleros, m (15 %). */
const CUMBRE = 1.35;

const r3 = (x: number) => Math.round(x * 1000) / 1000;
const cota = (y: number) => CUMBRE * (1 - Math.abs(y - MEDIO) / MEDIO);
type Punto = [planta: string, x: number, y: number, dz?: number];
const barra = (id: string, a: Punto, b: Punto, seccion: string, mas: J = {}): J => {
  const p = ([planta, x, y, dz]: Punto) => ({ planta, x, y, ...(dz ? { dz: r3(dz) } : {}) });
  return { id, inicio: p(a), fin: p(b), seccion, ...mas };
};
/** Un tirante de arriostramiento: articulado y sólo a tracción. */
const TIRANTE = { liberaciones: BIARTICULADA, soloTraccion: true };

export function nave(): J {
  /** Los pilares, por filas: los de las fachadas largas suben hasta los aleros; los de dentro, hasta el forjado. */
  const pilar = (i: number, j: number) => `P${j * XS.length + i + 1}`;
  const pilares: J[] = YS.flatMap((y, j) => XS.map((x, i) => ({ id: pilar(i, j), x, y, desde: "CIM", hasta: j === 0 || j === 3 ? "ALE" : "EXP", seccion: j === 0 || j === 3 ? "HEB280" : "HEB200", giro: 90 })));
  const viga = (id: string, planta: string, a: number[], b: number[], seccion: string): J => ({ id, planta, puntos: [a, b], seccion, liberaciones: BIARTICULADA });
  const vigas: J[] = [];
  for (const [j, y] of [0, ANCHO].entries()) for (let i = 1; i < XS.length; i++) vigas.push(viga(`AL${j + 1}-${i}`, "ALE", [XS[i - 1]!, y], [XS[i]!, y], "HEA160"));
  // El forjado: las jácenas según X, y las vigas que llevan la chapa según Y, en los pórticos y a media luz
  for (const [j, y] of YS.entries()) for (let i = 1; i < XS.length; i++) vigas.push(viga(`J${j + 1}-${i}`, "EXP", [XS[i - 1]!, y], [XS[i]!, y], "IPE450"));
  for (const [i, x] of XS.entries()) for (let k = 1; k < YS.length; k++) vigas.push(viga(`P${i + 1}-${k}`.replace("P", "VP"), "EXP", [x, YS[k - 1]!], [x, YS[k]!], "IPE360"));
  for (let i = 1; i < XS.length; i++) for (let k = 1; k < YS.length; k++) vigas.push(viga(`VM${i}-${k}`, "EXP", [XS[i]! - 2.5, YS[k - 1]!], [XS[i]! - 2.5, YS[k]!], "IPE360"));

  const barras: J[] = [];
  for (const [i, x] of XS.entries()) {
    barras.push(barra(`DS${i + 1}`, ["ALE", x, 0], ["ALE", x, MEDIO, CUMBRE], "IPE400"));
    barras.push(barra(`DN${i + 1}`, ["ALE", x, ANCHO], ["ALE", x, MEDIO, CUMBRE], "IPE400"));
  }
  const ys = [1.8, 3.6, 5.4, 7.2, 8.8];
  for (const [k, y] of [...ys, ...ys.map((v) => r3(ANCHO - v)).reverse()].entries()) barras.push(barra(`CO${k + 1}`, ["ALE", 0, y, cota(y)], ["ALE", 30, y, cota(y)], "HEA140", { descansa: true }));
  // Las cruces, en el segundo vano y en el penúltimo: en cada faldón y en las fachadas largas
  for (const [k, [a, b]] of [[5, 10], [25, 20]].entries()) {
    const cruz = (id: string, p: Punto, q: Punto, r: Punto, s: Punto, seccion: string) => barras.push(barra(`${id}A`, p, q, seccion, TIRANTE), barra(`${id}B`, r, s, seccion, TIRANTE));
    for (const [l, y0, y1] of [["S", 0, 4.5], ["T", 4.5, 9], ["M", 18, 13.5], ["N", 13.5, 9]] as const)
      cruz(`CC${k + 1}${l}`, ["ALE", a!, y0, cota(y0)], ["ALE", b!, y1, cota(y1)], ["ALE", b!, y0, cota(y0)], ["ALE", a!, y1, cota(y1)], "L70x7");
    for (const [l, y] of [["S", 0], ["N", ANCHO]] as const) {
      cruz(`CF${k + 1}${l}`, ["EXP", a!, y], ["ALE", b!, y], ["EXP", b!, y], ["ALE", a!, y], "L80x8");
    }
  }
  // Los hastiales de arriba: dos montantes sobre los pilares de abajo y los travesaños; en la entrada, también sobre el portón
  for (const [h, x] of [0, 30].entries()) {
    for (const [j, y] of [6, 12].entries()) barras.push(barra(`MO${h + 1}-${j + 1}`, ["EXP", x, y], ["ALE", x, y, cota(y)], "SHS160x6", { liberaciones: BIARTICULADA }));
    for (let k = 1; k < YS.length; k++) barras.push(barra(`TA${h + 1}-${k}`, ["ALE", x, YS[k - 1]!], ["ALE", x, YS[k]!], "RHS150x100x5", { liberaciones: BIARTICULADA }));
  }
  barras.push(barra("TP", ["EXP", 0, 6, 4], ["EXP", 0, 12, 4], "RHS150x100x5", { liberaciones: BIARTICULADA }));

  let p: J = {
    esquema: "concreta-fem/proyecto@1",
    nombre: "Nave de exposición y taller",
    descripcion:
      "Nave de 30 × 18 m en Alcalá de Guadaíra, en una parcela con desnivel: el taller abajo y la exposición arriba, bajo pórticos de acero a dos aguas. Para ver los perfiles del catálogo, los nudos rígidos y los articulados, las correas y las cruces de arriostramiento, los faldones y las fachadas con un portón, el forjado de chapa colaborante, una escalera metálica y la protección del acero frente al fuego. Las cargas y el terreno son de ejemplo, no de un estudio.",
    modelo: {
      plantas: [
        { id: "ALE", nombre: "Aleros", tipo: "cubierta", altura: null, diafragma: "ninguno" },
        { id: "EXP", nombre: "Exposición", altura: 5, diafragma: "rigido" },
        { id: "CIM", nombre: "Taller", altura: 3.6 },
      ],
      materiales: [{ id: "S275", tipo: "acero" }, { id: "HA-25", tipo: "hormigon", fck: 25 }],
      secciones: ["HEB280", "HEB200", "IPE450", "IPE400", "IPE360", "HEA160", "HEA140", "L70x7", "L80x8", "SHS160x6", "RHS150x100x5"].map((x) => perfil(x)),
      pilares,
      vigas,
      barras,
      panos: YS.slice(1).map((y, k) => ({ id: `F${k + 1}`, nombre: ["Entrada", "Exposición", "Almacén"][k], planta: "EXP", contorno: rect(0, YS[k]!, 30, y), direccion: 0, intereje: 1, chapa: { perfil: "MT-60", espesor: 1.2, canto: 0.12, material: "HA-25" } })),
      ejes: ejes(XS, YS, 2),
      casos: casos(caso("Q", "Uso, exposición", "Q", "uso-D"), caso("M", "Mantenimiento de la cubierta", "Q", "uso-G1"), caso("S", "Nieve", "S", "nieve-hasta-1000")),
      cargas: [
        ...[1, 2, 3].flatMap((k) => [superficie("CM", "EXP", { pano: `F${k}` }, 1.5), superficie("Q", "EXP", { pano: `F${k}` }, 5)]),
        // Las instalaciones: colgadas de los dinteles, y los montantes por dos pilares de dentro
        ...XS.flatMap((_, i) => ["DS", "DN"].map((d) => ({ tipo: "barra", id: `CM-${d}${i + 1}`, caso: "CM", barra: `${d}${i + 1}`, ejes: "global", q: [0, 0, -0.3] }))),
        ...["P10", "P19"].map((id) => ({ tipo: "pilar", id: `CM-${id}`, caso: "CM", pilar: id, ejes: "global", q: [0, 0, -0.8] })),
        // El zócalo de hormigón y el panel de las fachadas largas
        ...[1, 4].flatMap((j) => XS.slice(1).map((_, i) => enViga("CM", `J${j}-${i + 1}`, 7.5))),
      ],
      acciones: {
        emplazamiento: { ine: "41004", municipio: "Alcalá de Guadaíra", altitud: 45 },
        viento: { zona: "A", aspereza: "IV" },
        // El terreno, por los estratos de los 30 primeros metros del estudio
        sismo: { terreno: [{ tipo: "III", espesor: 6 }, { tipo: "II", espesor: 24 }], mu: 2 },
      },
    },
    obra: {
      uso: "D",
      materiales: { perfiles: "S275", forjados: "HA-25", zapatas: "HA-25" },
      armado: ARMADO_OBRA,
      terreno: { ...TERRENO, tensionAdmisible: 180 },
      incendio: {
        plantas: { EXP: 60 },
        sectorPorPlanta: true,
        proteccion: { pilares: { tipo: "aislamiento", dLambda: 0.2, forma: "cajon", producto: "Placa de silicato" }, vigas: { tipo: "aislamiento", dLambda: 0.2, forma: "contorno", producto: "Mortero proyectado" } },
      },
    },
    armado: { zapatas: Object.fromEntries(pilares.map((x) => [x.id, {}])) },
  };
  p = cubierta(p, false);
  // Las fachadas de arriba: las largas, de panel horizontal de pilar a pilar; los hastiales, de abajo arriba. El
  // portón, en el de la entrada: puede estar abierto con el viento
  const fachada = (id: string, a: number[], b: number[], apoya: string[], mas: J = {}): J => ({ id, planta: "ALE", desde: "EXP", puntos: [a, b], apoya, ...mas });
  const hastial = (h: number) => [`DS${h === 1 ? 1 : 7}`, `DN${h === 1 ? 1 : 7}`, ...[1, 2, 3].map((k) => `TA${h}-${k}`)];
  p.modelo.fachadas = [
    fachada("FC1", [0, 0], [30, 0], XS.map((_, i) => pilar(i, 0)), { trabaja: "horizontal" }),
    fachada("FC2", [30, 0], [30, ANCHO], hastial(2)),
    fachada("FC3", [30, ANCHO], [0, ANCHO], XS.map((_, i) => pilar(i, 3)), { trabaja: "horizontal" }),
    fachada("FC4", [0, ANCHO], [0, 0], hastial(1), { huecos: 20 }),
  ];
  for (const f of p.modelo.faldones) p.modelo.cargas.push(superficie("CM", f.planta, { faldon: f.id }, 0.4), superficie("M", f.planta, { faldon: f.id }, 0.4), superficie("S", f.planta, { faldon: f.id }, 0.2));
  // La escalera, de dos tramos, entre dos vigas del forjado
  p = escalera(p, "CIM", [[17.65, 12.9], [17.65, 15], [19.85, 12.9]], { tipo: "acero", material: "S275", forma: "U", desde: "CIM", hasta: "EXP", ancho: 1.05, huella: 0.28, partida: true, peso: 1, uso: 3 });
  // El atado de las zapatas, en las dos direcciones
  const pares: [string, string][] = [];
  for (let j = 0; j < 4; j++) for (let i = 0; i < XS.length; i++) {
    if (i + 1 < XS.length) pares.push([pilar(i, j), pilar(i + 1, j)]);
    if (j < 3) pares.push([pilar(i, j), pilar(i, j + 1)]);
  }
  return vigasCimentacion(p, pares);
}
