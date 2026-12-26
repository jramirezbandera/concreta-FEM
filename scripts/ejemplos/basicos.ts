/**
 * Los casos básicos de la app (`ejemplos/basicos/`, los escribe `scripts/ejemplos-app.ts`): estructuras de
 * manual, pequeñas, para ver cómo se mete cada una y comparar lo que sale con su fórmula de siempre. La
 * descripción de cada una dice qué mirar y cuánto tiene que dar; lo comprueba
 * `src/agente/ejemplosBasicos.test.ts` con estos mismos números, así que se cambian a la vez.
 */
import { ARMADO_OBRA, BIARTICULADA, caso, casos, cubierta, ejes, enViga, perfil, rect, rectangular, superficie, TERRENO, type J } from "./comun.ts";

const HA25 = { id: "HA-25", tipo: "hormigon", fck: 25 };
const S275 = { id: "S275", tipo: "acero" };
/** Coacciones [ux, uy, uz, rx, ry, rz] de una viga según X. */
const FIJO = [true, true, true, true, false, true];
const DESLIZA = [false, true, true, true, false, true];
const EMPOTRADO = [true, true, true, true, true, true];

const proyecto = (nombre: string, descripcion: string, modelo: J, mas: J = {}): J => ({
  esquema: "concreta-fem/proyecto@1",
  nombre,
  descripcion,
  modelo,
  obra: { uso: "A", materiales: Object.fromEntries(Object.entries({ perfiles: "S275", zapatas: "HA-25" }).filter(([, x]) => modelo.materiales.some((y: J) => y.id === x))), armado: ARMADO_OBRA, terreno: TERRENO },
  ...mas,
});

/** Una misma viga metálica con cuatro maneras de apoyarla: en todas, el momento mayor de la carga Q es 45 kN·m. */
export function vigas(): J {
  const Y = { biapoyada: 0, empotrada: 2, biempotrada: 4, voladizo: 6 };
  const apoyo = (id: string, x: number, y: number, coartados: boolean[]) => ({ id, planta: "VIG", x, y, coartados });
  const viga = (id: string, nombre: string, y: number, L: number) => ({ id, nombre, planta: "VIG", puntos: [[0, y], [L, y]], seccion: "IPE300" });
  const lista = [viga("V1", "Biapoyada", Y.biapoyada, 6), viga("V2", "Empotrada y apoyada", Y.empotrada, 6), viga("V3", "Biempotrada", Y.biempotrada, 6), viga("V4", "Voladizo", Y.voladizo, 3)];
  return proyecto(
    "Viga metálica: cuatro maneras de apoyarla",
    "La misma IPE 300 con 10 kN/m, cambiando sólo sus apoyos. En Resultados · Vigas, con el caso Q: la biapoyada de 6 m da q·L²/8 = 45 kN·m en el centro; empotrada en un lado, q·L²/8 = 45 en el empotramiento y 25,3 en el vano; empotrada en los dos, q·L²/12 = 30 y q·L²/24 = 15; y el voladizo de 3 m, q·L²/2 = 45. La flecha de la biapoyada, 5·q·L⁴/(384·E·I) = 9,6 mm, es cinco veces la de la biempotrada (el programa suma un poco más: la deformación por cortante).",
    {
      plantas: [{ id: "VIG", nombre: "Vigas", altura: null, diafragma: "ninguno" }],
      materiales: [S275],
      secciones: [perfil("IPE300")],
      vigas: lista,
      apoyos: [
        apoyo("A1", 0, Y.biapoyada, FIJO), apoyo("A2", 6, Y.biapoyada, DESLIZA),
        apoyo("A3", 0, Y.empotrada, EMPOTRADO), apoyo("A4", 6, Y.empotrada, DESLIZA),
        apoyo("A5", 0, Y.biempotrada, EMPOTRADO), apoyo("A6", 6, Y.biempotrada, EMPOTRADO),
        apoyo("A7", 0, Y.voladizo, EMPOTRADO),
      ],
      ejes: ejes([0, 6], Object.values(Y), 1),
      casos: [{ id: "G", nombre: "Peso propio", pesoPropio: true, accion: { tipo: "G" } }, caso("Q", "Uso, 10 kN/m", "Q", "uso-A")],
      cargas: lista.map((v) => enViga("Q", v.id, 10)),
    },
  );
}

/** Tres vanos iguales de hormigón: los coeficientes 0,10 en los apoyos, 0,08 y 0,025 en los vanos. */
export function continua(): J {
  const L = 5;
  return proyecto(
    "Viga continua de hormigón",
    "Tres vanos de 5 m con 20 kN/m de cargas muertas y 10 de uso. En Resultados · Vigas, con el caso CM: 0,10·q·L² = 50 kN·m en los apoyos del centro, 0,08·q·L² = 40 en los vanos de los extremos y 0,025·q·L² = 12,5 en el del medio. En Comprobación se ve cómo el armado sigue esa gráfica: arriba en los apoyos, abajo en los vanos.",
    {
      plantas: [{ id: "VIG", nombre: "Viga", altura: null, diafragma: "ninguno" }],
      materiales: [HA25],
      secciones: [rectangular("V30x50", "HA-25", 0.3, 0.5)],
      vigas: [{ id: "V1", planta: "VIG", puntos: [0, 1, 2, 3].map((i) => [i * L, 0]), seccion: "V30x50" }],
      apoyos: [0, 1, 2, 3].map((i) => ({ id: `A${i + 1}`, planta: "VIG", x: i * L, y: 0, coartados: i ? DESLIZA : FIJO })),
      ejes: ejes([0, L, 2 * L, 3 * L], [0], 1),
      casos: casos(caso("Q", "Uso", "Q", "uso-A")),
      cargas: [enViga("CM", "V1", 20), enViga("Q", "V1", 10)],
    },
  );
}

/** Un pórtico de nudos rígidos con las bases empotradas, con carga vertical y un empuje arriba. */
export function portico(): J {
  return proyecto(
    "Pórtico de acero de nudos rígidos",
    "Dos pilares HEB 200 de 4 m empotrados abajo y una IPE 400 de 8 m unida a ellos con nudos rígidos. Con el caso CM (15 kN/m), la viga da 96 kN·m en el centro y no los q·L²/8 = 120 de una biapoyada: lo que falta está en los nudos y pasa a los pilares. Con el caso W (20 kN en un nudo) el pórtico se mueve de lado, cada pilar se lleva 10 kN y se dobla en S. Pruebe a articular la viga con «Uniones», en Modelo, o a cambiar la base de los pilares, y vuelva a calcular.",
    {
      plantas: [{ id: "CUB", nombre: "Dintel", altura: null, diafragma: "ninguno" }, { id: "CIM", nombre: "Cimentación", altura: 4 }],
      materiales: [S275, HA25],
      secciones: [perfil("HEB200"), perfil("IPE400")],
      pilares: [0, 8].map((x, i) => ({ id: `P${i + 1}`, x, y: 0, desde: "CIM", hasta: "CUB", seccion: "HEB200" })),
      vigas: [{ id: "V1", planta: "CUB", puntos: [[0, 0], [8, 0]], seccion: "IPE400" }],
      ejes: ejes([0, 8], [0]),
      casos: casos(caso("Q", "Uso", "Q", "uso-G1"), { id: "W", nombre: "Viento, 20 kN en el nudo", accion: { tipo: "W", psi: "viento", direccion: "X", signo: 1 } }),
      cargas: [enViga("CM", "V1", 15), enViga("Q", "V1", 5), { tipo: "puntual", id: "W-1", caso: "W", planta: "CUB", x: 0, y: 0, F: [20, 0, 0] }],
    },
    // Las correas, cada 2 m y con sus tornapuntas, sujetan la viga de lado por arriba y por abajo
    { vistas: [{ nombre: "Alzado del pórtico", tipo: "alzado", eje: "1", modoAlzado: "solido" }], armado: { zapatas: { P1: {}, P2: {} }, acero: { V1: { lcrSup: 2, lcrInf: 2, betaZ: 0.25 } } } },
  );
}

/** Cuatro plantas de acero con las vigas articuladas: lo horizontal lo llevan las diagonales. */
export function arriostrado(): J {
  const [XS, YS] = [[0, 6, 12], [0, 5]];
  const PLANTAS = ["CIM", "N1", "N2", "N3", "CUB"];
  const pilares = YS.flatMap((y, j) => XS.map((x, i) => ({ id: `P${(1 - j) * 3 + i + 1}`, x, y, desde: "CIM", hasta: "CUB", seccion: "HEB200", giro: 90, base: "articulado" })));
  const vigas_: J[] = [];
  const barras: J[] = [];
  for (const [k, pl] of PLANTAS.slice(1).entries()) {
    for (const [j, y] of YS.entries()) for (const i of [0, 1]) vigas_.push({ id: `VX${k + 1}-${2 * j + i + 1}`, planta: pl, puntos: [[XS[i], y], [XS[i + 1], y]], seccion: "IPE330", liberaciones: BIARTICULADA });
    for (const [i, x] of XS.entries()) vigas_.push({ id: `VY${k + 1}-${i + 1}`, planta: pl, puntos: [[x, 0], [x, 5]], seccion: "IPE240", liberaciones: BIARTICULADA });
    const de = PLANTAS[k]!;
    const d = (id: string, a: number[], b: number[]) => barras.push({ id, inicio: { planta: de, x: a[0], y: a[1] }, fin: { planta: pl, x: b[0], y: b[1] }, seccion: "SHS120x5", liberaciones: BIARTICULADA });
    // Un vano de cada fachada larga y los dos testeros, en zigzag
    for (const [j, y] of YS.entries()) k % 2 ? d(`DX${k + 1}-${j + 1}`, [6, y], [0, y]) : d(`DX${k + 1}-${j + 1}`, [0, y], [6, y]);
    for (const [i, x] of [0, 12].entries()) k % 2 ? d(`DY${k + 1}-${i + 1}`, [x, 5], [x, 0]) : d(`DY${k + 1}-${i + 1}`, [x, 0], [x, 5]);
  }
  const deX = vigas_.filter((v) => v.id.startsWith("VX"));
  return proyecto(
    "Estructura de acero arriostrada",
    "Cuatro plantas con todas las uniones articuladas: vigas biapoyadas, pilares que sólo llevan su peso y diagonales que se llevan lo horizontal. El viento lo pone el programa. En Resultados · Barras, con un caso de viento, las diagonales trabajan sólo a tracción o a compresión, y cada una lleva el empuje de todas las plantas que tiene encima dividido por el coseno de su ángulo. Pruebe a quitar las de una fachada: sin ellas la estructura no se sostiene y el programa lo dice.",
    {
      plantas: [
        { id: "CUB", nombre: "Cubierta", tipo: "cubierta", altura: null, diafragma: "rigido" },
        ...["N3", "N2", "N1"].map((id) => ({ id, nombre: `Planta ${id[1]}`, altura: 3, diafragma: "rigido" })),
        { id: "CIM", nombre: "Cimentación", altura: 3 },
      ],
      materiales: [S275, HA25],
      secciones: [perfil("HEB200"), perfil("IPE330"), perfil("IPE240"), perfil("SHS120x5")],
      pilares,
      vigas: vigas_,
      barras,
      ejes: ejes(XS, YS),
      casos: casos(caso("Q", "Uso", "Q", "uso-B")),
      cargas: vigas_.flatMap((v) => (deX.includes(v) ? [enViga("CM", v.id, 10), enViga("Q", v.id, 5)] : [enViga("CM", v.id, 6)])),
      acciones: { emplazamiento: { provincia: "29", ine: "29067", municipio: "Málaga", altitud: 10 }, viento: { zona: "A", aspereza: "IV" } },
    },
    // El forjado, que no está dibujado, sujeta las vigas por arriba
    { vistas: [{ nombre: "Alzado de las diagonales", tipo: "alzado", eje: "1", modoAlzado: "solido" }], armado: { zapatas: Object.fromEntries(pilares.map((p) => [p.id, {}])), acero: Object.fromEntries(vigas_.map((v) => [v.id, { lcrSup: 0 }])) } },
  );
}

/** Dos cerchas de canto constante unidas por sus correas: los cordones hacen el par, las diagonales el cortante. */
export function cercha(): J {
  const [L, H, N, SEP] = [16, 2, 8, 4];
  const a = L / N;
  const barras: J[] = [];
  const p = (x: number, y: number, dz = 0) => ({ planta: "CUB", x, y, ...(dz ? { dz } : {}) });
  for (const [k, y] of [0, SEP].entries()) {
    const c = `C${k + 1}`;
    barras.push({ id: `${c}-CS`, nombre: "Cordón superior", inicio: p(0, y, H), fin: p(L, y, H), seccion: "SHS120x6" });
    barras.push({ id: `${c}-CI`, nombre: "Cordón inferior", inicio: p(0, y), fin: p(L, y), seccion: "SHS120x6" });
    for (let i = 0; i <= N; i++) barras.push({ id: `${c}-M${i + 1}`, nombre: "Montante", inicio: p(i * a, y), fin: p(i * a, y, H), seccion: "SHS80x5", liberaciones: BIARTICULADA });
    // Bajan hacia el centro: con la carga hacia abajo, a tracción
    for (let i = 0; i < N; i++) {
      const [sup, inf] = i < N / 2 ? [i, i + 1] : [i + 1, i];
      barras.push({ id: `${c}-D${i + 1}`, nombre: "Diagonal", inicio: p(sup! * a, y, H), fin: p(inf! * a, y), seccion: "SHS80x5", liberaciones: BIARTICULADA });
    }
  }
  const correas = Array.from({ length: N + 1 }, (_, i) => ({ id: `CO${i + 1}`, nombre: "Correa", inicio: p(i * a, 0, H), fin: p(i * a, SEP, H), seccion: "HEA140", liberaciones: BIARTICULADA }));
  // Lo que las sujeta de lado: un marco con su diagonal entre las dos en los apoyos y en el centro, y una diagonal en el plano de arriba en cada extremo
  const riostra = (id: string, inicio: J, fin: J) => barras.push({ id, nombre: "Arriostramiento", inicio, fin, seccion: "CHS88.9x4", liberaciones: BIARTICULADA });
  for (const [k, x] of [0, L / 2, L].entries()) riostra(`RV${k + 1}`, p(x, 0), p(x, SEP, H));
  riostra("RV4", p(L / 2, SEP), p(L / 2, 0, H));
  for (const [k, x] of [0, L / 2, L].entries()) riostra(`RB${k + 1}`, p(x, 0), p(x, SEP));
  riostra("RH1", p(0, 0, H), p(a, SEP, H));
  riostra("RH2", p(L, 0, H), p(L - a, SEP, H));
  barras.push(...correas);
  return proyecto(
    "Cercha metálica",
    "Dos cerchas de 16 m de luz y 2 m de canto, unidas por correas cada 2 m. Cada correa deja 8 kN en cada cercha con el caso CM. En Resultados · Barras, en el alzado del eje 1: el cordón de arriba va comprimido, con M/h = (4·16²/8)/2 = 64 kN en el centro, y el de abajo, traccionado, con 60; las diagonales, a tracción, llevan el cortante, y la primera es la más cargada: 28/sen 45° = 39,6 kN. Las diagonales entre las dos sólo las sujetan de lado.",
    {
      plantas: [{ id: "CUB", nombre: "Apoyo de las cerchas", altura: null, diafragma: "ninguno" }],
      materiales: [S275],
      secciones: [perfil("SHS120x6"), perfil("SHS80x5"), perfil("HEA140"), perfil("CHS88.9x4")],
      barras,
      apoyos: [0, SEP].flatMap((y, k) => [0, L].map((x, i) => ({ id: `A${2 * k + i + 1}`, planta: "CUB", x, y, coartados: [i === 0, true, true, false, false, false] }))),
      ejes: ejes([0, L / 2, L], [0, SEP]),
      casos: casos(caso("Q", "Mantenimiento", "Q", "uso-G1"), caso("S", "Nieve", "S", "nieve-hasta-1000")),
      cargas: correas.flatMap((c, i) => (["CM", "Q", "S"] as const).map((k) => ({ tipo: "barra", id: `${k}-${c.id}`, caso: k, barra: c.id, ejes: "global", q: [0, 0, -({ CM: 4, Q: 0.8, S: 1.2 }[k] * (i % N ? 1 : 0.5))] }))),
    },
    // El panel de cubierta sujeta el ala de arriba de las correas
    { vistas: [{ nombre: "Alzado de la cercha", tipo: "alzado", eje: "1", modoAlzado: "solido" }], armado: { acero: Object.fromEntries(correas.map((c) => [c.id, { lcrSup: 0 }])) } },
  );
}

/** Una cubierta de madera de par y nudillo sobre dos durmientes. */
export function nudillo(): J {
  const [LUZ, ALTO, SEP, PARES] = [7, 2.45, 0.8, 8];
  const LARGO = SEP * (PARES - 1);
  /** El nudillo, a dos tercios de la altura. */
  const zn = 1.6;
  const xn = (zn / ALTO) * (LUZ / 2);
  const p = (x: number, y: number, dz = 0) => ({ planta: "ALE", x, y, ...(dz ? { dz } : {}) });
  const barras: J[] = [];
  const apoyos: J[] = [];
  for (let i = 0; i < PARES; i++) {
    const y = Math.round(i * SEP * 1000) / 1000;
    const n = i + 1;
    barras.push({ id: `PI${n}`, nombre: "Par", inicio: p(0, y), fin: p(LUZ / 2, y, ALTO), seccion: "V100x200", liberaciones: BIARTICULADA });
    barras.push({ id: `PD${n}`, nombre: "Par", inicio: p(LUZ, y), fin: p(LUZ / 2, y, ALTO), seccion: "V100x200", liberaciones: BIARTICULADA });
    barras.push({ id: `NU${n}`, nombre: "Nudillo", inicio: p(xn, y, zn), fin: p(LUZ - xn, y, zn), seccion: "V100x140", liberaciones: BIARTICULADA });
    apoyos.push({ id: `AI${n}`, planta: "ALE", x: 0, y, coartados: [true, true, true, false, false, true] }, { id: `AD${n}`, planta: "ALE", x: LUZ, y, coartados: [true, true, true, false, false, true] });
  }
  for (let i = 1; i < PARES; i++) barras.push({ id: `HI${i}`, nombre: "Hilera", inicio: p(LUZ / 2, Math.round((i - 1) * SEP * 1000) / 1000, ALTO), fin: p(LUZ / 2, Math.round(i * SEP * 1000) / 1000, ALTO), seccion: "V100x200", liberaciones: BIARTICULADA });
  // Las riostras de los faldones, del pie de los pares de los extremos a la hilera: sin ellas se tumbarían como un libro
  for (const [k, x] of [0, LUZ].entries()) for (const [n, a, b] of [[1, 0, 3], [2, PARES - 1, PARES - 4]] as const) barras.push({ id: `R${2 * k + n}`, nombre: "Riostra", inicio: p(x, Math.round(a * SEP * 1000) / 1000), fin: p(LUZ / 2, Math.round(b * SEP * 1000) / 1000, ALTO), seccion: "V120x120", liberaciones: BIARTICULADA });
  let q = proyecto(
    "Cubierta de madera de par y nudillo",
    "Pares de madera cada 80 cm, que se apoyan uno contra otro en la hilera, con un nudillo que los une a media altura. La teja y la nieve se ponen por m² en los faldones y el programa las reparte entre los pares. En Resultados · Barras se ve lo propio de esta cubierta: los pares, comprimidos y flectados, y el nudillo, comprimido, porque impide que se cierren. En los apoyos, el empuje hacia fuera que tienen que aguantar los muros o un tirante.",
    {
      plantas: [{ id: "ALE", nombre: "Aleros", altura: null, diafragma: "ninguno" }],
      materiales: [{ id: "C24", tipo: "madera", clase: "C24" }],
      secciones: [rectangular("V100x200", "C24", 0.1, 0.2), rectangular("V100x140", "C24", 0.1, 0.14), rectangular("V120x120", "C24", 0.12, 0.12)],
      barras,
      apoyos,
      ejes: ejes([0, LUZ / 2, LUZ], [0, LARGO], 1),
      casos: casos(caso("Q", "Mantenimiento", "Q", "uso-G1"), caso("S", "Nieve", "S", "nieve-hasta-1000")),
      cargas: [],
    },
  );
  q.obra.madera = { claseServicio: 1 };
  q.vistas = [{ nombre: "Alzado de un par", tipo: "alzado", eje: "1", modoAlzado: "solido" }];
  q = cubierta(q, false);
  for (const f of q.modelo.faldones) q.modelo.cargas.push(superficie("CM", f.planta, { faldon: f.id }, 1), superficie("Q", f.planta, { faldon: f.id }, 0.4), superficie("S", f.planta, { faldon: f.id }, 0.6));
  return q;
}

/** Una losa cuadrada apoyada en sus cuatro bordes: la placa de Navier. */
export function losa(): J {
  const L = 6;
  const C = rect(0, 0, L, L);
  return proyecto(
    "Losa apoyada en sus cuatro lados",
    "Una losa maciza de 6 × 6 m y 20 cm, apoyada en todo su borde, con 5 kN/m² de uso. En Resultados · Losas, con el caso Q: los momentos del centro son iguales en las dos direcciones, 0,044·q·L² = 8 kN·m por metro, un tercio de los 22,5 de una losa que trabajase en una sola, y la flecha, 0,00406·q·L⁴/D = 1,2 mm. En M12 se ven las esquinas, que se retuercen y tiran del apoyo hacia arriba: por eso se arman.",
    {
      plantas: [{ id: "LOS", nombre: "Losa", altura: null, diafragma: "ninguno" }],
      materiales: [HA25],
      secciones: [],
      losas: [{ id: "L1", planta: "LOS", contorno: C, espesor: 0.2, material: "HA-25" }],
      apoyosLineales: [{ id: "AL1", planta: "LOS", puntos: [...C, C[0]!], coartados: [true, true, true, false, false, false] }],
      ejes: ejes([0, L], [0, L], 1),
      casos: casos(caso("Q", "Uso, 5 kN/m²", "Q", "uso-C")),
      cargas: [superficie("CM", "LOS", { losa: "L1" }, 1.5), superficie("Q", "LOS", { losa: "L1" }, 5)],
    },
  );
}

/** Un muro en ménsula con el empuje de las tierras, y su zapata corrida. */
export function muro(): J {
  const [H, K, GAMMA] = [3, 0.33, 18];
  return proyecto(
    "Muro de contención en ménsula",
    "Un muro de 3 m de alto y 30 cm, empotrado en su zapata y libre arriba, que sujeta tierras (18 kN/m³, empuje activo de 0,33). El empuje crece hasta 17,8 kN/m² abajo. En Resultados · Muros, con el caso E: el momento es nulo arriba, crece con el cubo de la altura y abajo vale K·γ·h³/6 = 26,7 kN·m por metro, con el cortante K·γ·h²/2 = 26,7 kN por metro. En Comprobación, la armadura vertical de la cara de las tierras y la zapata, con el talón debajo de ellas.",
    {
      plantas: [{ id: "COR", nombre: "Coronación", altura: null, diafragma: "ninguno" }, { id: "CIM", nombre: "Cimentación", altura: H }],
      materiales: [HA25],
      secciones: [],
      muros: [{ id: "M1", nombre: "Muro de contención", puntos: [[0, 0], [8, 0]], desde: "CIM", hasta: "COR", espesor: 0.3, material: "HA-25" }],
      ejes: ejes([0, 8], [0], 1),
      casos: [{ id: "G", nombre: "Peso propio", pesoPropio: true, accion: { tipo: "G" } }, { id: "E", nombre: "Empuje de tierras", accion: { tipo: "G" } }],
      cargas: [{ tipo: "empuje", id: "E-M1", caso: "E", muro: "M1", lado: "izquierdo", z0: 0, z1: H, p0: Math.round(K * GAMMA * H * 100) / 100, p1: 0 }],
    },
    { armado: { zapatasCorridas: { M1: {} } } },
  );
}

export const BASICOS: Record<string, () => J> = { vigas, continua, portico, arriostrado, cercha, nudillo, losa, muro };
