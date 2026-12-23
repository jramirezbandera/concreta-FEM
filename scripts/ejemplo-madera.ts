/**
 * El ejemplo de madera de la app (`ejemplos/app/madera.json`, lo escribe `scripts/ejemplos-app.ts`): una
 * casa de dos plantas de 12 × 7 m en Burgos, toda de madera. No sale de un proyecto: está hecho para que
 * se vea lo que el programa hace con la madera.
 *
 *  - Doce pilares de 180 × 180 GL24h, articulados en la base y continuos en las dos plantas; en la
 *    cubierta, los de la línea central suben hasta la cumbrera.
 *  - En la planta primera, vigas de laminada según X y un forjado de viguetas C24 cada 60 cm, con un
 *    tablero que se da por calculado como diafragma (sin él, la planta no sería rígida).
 *  - Una cubierta a dos aguas al 35 %: las viguetas van del alero a la viga de cumbrera.
 *  - Lo que la sujeta frente al viento: diagonales en las cuatro fachadas y en los dos faldones (sin las de
 *    la cubierta, los pórticos del centro se movían 38 mm, 1/68 de su altura).
 *  - R 30 para toda la obra (vivienda unifamiliar), con la madera a la vista
 *    salvo las diagonales, que van dentro de las fachadas.
 *
 * Las cargas, el terreno y las secciones son de ejemplo, no de un estudio.
 */
// biome-ignore lint: el proyecto se escribe como JSON
type J = any;

const ARTICULADA = { inicio: [false, false, false, false, true, true], fin: [false, false, false, true, true, true] };
const XS = [0, 4, 8, 12];
const YS = [0, 3.5, 7];
/** Lo que sube la cubierta del alero a la cumbrera, m (35 %). */
const CUMBRE = 1.225;

export function ejemploMadera(armado: J, terreno: J): J {
  const pilares = YS.flatMap((y, j) => XS.map((x, i) => ({ id: `P${j * XS.length + i + 1}`, x, y, desde: "CIM", hasta: "CUB", seccion: "P180x180", base: "articulado" })));
  const viga = (id: string, planta: string, puntos: number[][], seccion: string) => ({ id, planta, puntos, seccion, liberaciones: ARTICULADA });
  const vigas = [
    // Según X, un vano por viga: la planta y los aleros en las fachadas, y la línea central
    ...YS.flatMap((y, j) => XS.slice(1).map((x, i) => viga(`VX${j + 1}-${i + 1}`, "PL1", [[XS[i]!, y], [x, y]], j === 1 ? "V180x400" : "V140x320"))),
    ...YS.flatMap((y, j) => XS.slice(1).map((x, i) => viga(`${j === 1 ? "CU" : `AL${j ? 2 : 1}`}-${i + 1}`, "CUB", [[XS[i]!, y], [x, y]], j === 1 ? "V180x400" : "V140x280"))),
    // Según Y, los testeros de la planta primera
    ...[0, 12].flatMap((x, i) => YS.slice(1).map((y, j) => viga(`VY${i + 1}-${j + 1}`, "PL1", [[x, YS[j]!], [x, y]], "V120x240"))),
    // Los pares de los testeros, con la pendiente de su faldón
    ...[0, 12].flatMap((x) => YS.slice(1).map((y, j) => viga(`PA${x ? "E" : "O"}-${j + 1}`, "CUB", [[x, YS[j]!], [x, y]], "V120x240"))),
  ];
  const diagonal = (id: string, a: [string, number, number], b: [string, number, number]) => ({ id, inicio: { planta: a[0], x: a[1], y: a[2] }, fin: { planta: b[0], x: b[1], y: b[2] }, seccion: "B140x140", liberaciones: ARTICULADA });
  const barras: J[] = [];
  for (const [k, [de, a]] of ([["CIM", "PL1"], ["PL1", "CUB"]] as const).entries()) {
    for (const y of [0, 7]) {
      barras.push(diagonal(`D${k}-${y ? "N" : "S"}1`, [de, 0, y], [a, 4, y]));
      barras.push(diagonal(`D${k}-${y ? "N" : "S"}2`, [de, 12, y], [a, 8, y]));
    }
    for (const x of [0, 12]) {
      barras.push(diagonal(`D${k}-${x ? "E" : "O"}1`, [de, x, 0], [a, x, 3.5]));
      barras.push(diagonal(`D${k}-${x ? "E" : "O"}2`, [de, x, 7], [a, x, 3.5]));
    }
  }
  // En el plano de los faldones, en los vanos de los extremos: llevan a los testeros el viento de los pórticos del centro
  for (const [f, y] of [["S", 0], ["N", 7]] as const) {
    barras.push(diagonal(`DC-${f}1`, ["CUB", 0, y], ["CUB", 4, 3.5]));
    barras.push(diagonal(`DC-${f}2`, ["CUB", 12, y], ["CUB", 8, 3.5]));
  }
  const pano = (id: string, nombre: string, planta: string, contorno: number[][], pp: number, mas: J = {}) => ({ id, nombre, planta, contorno, direccion: 90, intereje: 0.6, seccion: "VG100x200", pp, ...mas });
  const panos = [
    pano("F1", "Planta primera, sur", "PL1", [[0, 0], [12, 0], [12, 3.5], [0, 3.5]], 0.45),
    pano("F2", "Planta primera, norte", "PL1", [[0, 3.5], [12, 3.5], [12, 7], [0, 7]], 0.45),
    pano("C1", "Faldón sur", "CUB", [[0, 0], [12, 0], [12, 3.5], [0, 3.5]], 0.35, { plano: [{ x: 6, y: 0 }, { x: 6, y: 3.5, dz: CUMBRE }] }),
    pano("C2", "Faldón norte", "CUB", [[0, 3.5], [12, 3.5], [12, 7], [0, 7]], 0.35, { plano: [{ x: 6, y: 7 }, { x: 6, y: 3.5, dz: CUMBRE }] }),
  ];
  const superficie = (id: string, caso: string, planta: string, p: string, q: number, mas: J = {}) => ({ tipo: "superficie", id, caso, planta, pano: p, q: [0, 0, -q], ...mas });
  const cargas: J[] = [
    ...["F1", "F2"].flatMap((p) => [superficie(`CM-${p}`, "CM", "PL1", p, 1.5), superficie(`Q-${p}`, "Q", "PL1", p, 2)]),
    // La nieve, sk de Burgos (se comprueba en la prueba de los ejemplos), y el mantenimiento, en proyección
    ...["C1", "C2"].flatMap((p) => [superficie(`CM-${p}`, "CM", "CUB", p, 0.8), superficie(`S-${p}`, "S", "CUB", p, SK_BURGOS), superficie(`M-${p}`, "M", "CUB", p, 1)]),
    // El cerramiento de entramado, sobre las vigas de fachada de la planta primera
    ...vigas.filter((v) => /^VX[13]-|^VY/.test(v.id)).map((v) => ({ tipo: "viga", id: `CM-${v.id}`, caso: "CM", viga: v.id, ejes: "global", q: [0, 0, -1.5] })),
  ];
  return {
    esquema: "concreta-fem/proyecto@1",
    nombre: "Casa de madera de dos plantas",
    descripcion: "Vigas, pilares y viguetas de madera, cubierta a dos aguas y diagonales en fachadas y cubierta. Las cargas y el terreno son de ejemplo.",
    modelo: {
      plantas: [
        // Los faldones quedan fuera del diafragma; el de la planta es el tablero de los aleros, para el viento
        { id: "CUB", nombre: "Aleros", altura: null, diafragma: "rigido" },
        // El tablero, clavado y calculado como diafragma
        { id: "PL1", nombre: "Planta primera", altura: 2.6, diafragma: "rigido" },
        { id: "CIM", nombre: "Cimentación", altura: 3 },
      ],
      materiales: [
        { id: "GL24h", tipo: "madera", clase: "GL24h" },
        { id: "C24", tipo: "madera", clase: "C24" },
        // El de las zapatas
        { id: "HA-25", tipo: "hormigon", fck: 25 },
      ],
      secciones: [
        ["P180x180", "GL24h", 0.18, 0.18],
        ["V180x400", "GL24h", 0.18, 0.4],
        ["V140x320", "GL24h", 0.14, 0.32],
        ["V140x280", "GL24h", 0.14, 0.28],
        ["V120x240", "GL24h", 0.12, 0.24],
        ["VG100x200", "C24", 0.1, 0.2],
        ["B140x140", "C24", 0.14, 0.14],
      ].map(([id, material, b, h]) => ({ id, material, forma: "rectangular", b, h })),
      pilares,
      vigas,
      panos,
      barras,
      casos: [
        { id: "G", nombre: "Peso propio", pesoPropio: true, accion: { tipo: "G" } },
        { id: "CM", nombre: "Cargas muertas", accion: { tipo: "G" } },
        { id: "Q", nombre: "Uso, vivienda", accion: { tipo: "Q", psi: "uso-A" } },
        { id: "M", nombre: "Mantenimiento de la cubierta", accion: { tipo: "Q", psi: "uso-G1" } },
        { id: "S", nombre: "Nieve", accion: { tipo: "S", psi: "nieve-hasta-1000" } },
      ],
      cargas,
      acciones: { emplazamiento: { provincia: "09", municipio: "Burgos", altitud: 860 }, viento: { zona: "B", aspereza: "III" } },
    },
    obra: {
      uso: "A",
      materiales: { zapatas: "HA-25" },
      armado,
      terreno,
      madera: { claseServicio: 1 },
      // Las diagonales, dentro del entramado de las fachadas, con su placa de yeso; lo demás, a la vista
      incendio: { resistencia: 30, proteccion: { barras: { tipo: "yeso", clase: "A", espesor: 15 } } },
    },
  };
}

/** La carga de nieve de Burgos a 860 m, kN/m² (DB SE-AE, tabla 3.8). */
const SK_BURGOS = 0.6;
