/**
 * Catálogo de modelos físicos no válidos de C2 (sacado de `src/compilador/invalidos-c2.test.ts`,
 * que lo prueba contra el compilador; A0 lo prueba también contra el esquema de `proyecto.json`).
 * Cada entrada es una mutación del modelo `base()` con el código de error y el id físico que tiene
 * que nombrar.
 */
import type { Losa, ModeloFisico, OpcionesCompilacion, Vec2 } from "../compilador/fisico.ts";

const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

export function base(): ModeloFisico {
  const esquinas: Vec2[] = [
    [0, 0],
    [6, 0],
    [6, 5],
    [0, 5],
  ];
  return {
    plantas: [
      { id: "P1", altura: null },
      { id: "C", tipo: "sotano", altura: 3 },
    ],
    materiales: [
      { id: "HA", tipo: "hormigon", fck: 25 },
      { id: "S", tipo: "acero" },
      { id: "Gm", tipo: "general", E: 3e7, G: 1.25e7, peso: 25 },
    ],
    secciones: [
      { id: "p", material: "HA", forma: "rectangular", b: 0.3, h: 0.4 },
      { id: "v", material: "HA", forma: "rectangular", b: 0.3, h: 0.6 },
    ],
    pilares: esquinas.map(([x, y], i) => ({ id: `A${i}`, x, y, desde: "C", hasta: "P1", seccion: "p" })),
    vigas: esquinas.map((a, i) => ({ id: `V${i}`, planta: "P1", puntos: [a, esquinas[(i + 1) % 4]!], seccion: "v" })),
    losas: [{ id: "L", planta: "P1", contorno: rect(0, 0, 6, 5), huecos: [rect(3.6, 3.1, 4.6, 4.1)], espesor: 0.25, material: "HA" }],
    apoyosLineales: [{ id: "AL", planta: "P1", puntos: [[2.0123, 1.0123], [2.0123, 3.5123]], coartados: [false, false, true, false, false, false] }],
    bandas: [{ id: "B", planta: "P1", desde: [0.2123, 2.5], hasta: [5.7877, 2.5], ancho: 1.5123 }],
    casos: [{ id: "G", pesoPropio: true }, { id: "Q" }],
    cargas: [
      { tipo: "superficie", id: "s", caso: "G", planta: "P1", losa: "L", q: [0, 0, -2] },
      { tipo: "superficie", id: "z", caso: "Q", planta: "P1", zona: rect(0.8123, 0.8123, 2.9123, 2.4123), q: [0, 0, -3] },
      { tipo: "lineal", id: "t", caso: "G", planta: "P1", puntos: [[4.2123, 0.6123], [4.2123, 2.7123]], q: [0, 0, -6] },
      { tipo: "puntual", id: "f", caso: "Q", planta: "P1", x: 1.4123, y: 3.6123, F: [0, 0, -10] },
    ],
  };
}

export type Caso = [nombre: string, mutar: (f: Record<string, unknown> & ModeloFisico) => void, codigo: string, id?: string, opciones?: OpcionesCompilacion];
const m = (o: unknown) => o as never;
const losa = (f: ModeloFisico) => f.losas![0] as unknown as Record<string, unknown>;
const carga = (f: ModeloFisico, id: string) => f.cargas!.find((c) => c.id === id) as unknown as Record<string, unknown>;
/** Una losa de cimentación bajo los pilares, en la planta C (fase LC). */
const cimentacion = (c: unknown) => ({ id: "LC", planta: "C", contorno: rect(-0.5, -0.5, 6.5, 5.5), espesor: 0.6, material: "HA", cimentacion: c }) as unknown as Losa;

export const CATALOGO: Caso[] = [
  // Losas
  ["losa en una planta que no existe", (f) => (losa(f).planta = "X"), "fisico/referencia", "L"],
  ["contorno de 2 puntos", (f) => (losa(f).contorno = [[0, 0], [6, 0]]), "fisico/valor-no-valido", "L"],
  ["contorno que no es una lista", (f) => (losa(f).contorno = m({ a: 1 })), "fisico/valor-no-valido", "L"],
  ["contorno en pajarita", (f) => (losa(f).contorno = [[0, 0], [6, 5], [6, 0], [0, 4]]), "fisico/valor-no-valido", "L"],
  ["contorno con un punto repetido", (f) => (losa(f).contorno = [[0, 0], [6, 0], [6, 0], [6, 5], [0, 5]]), "fisico/valor-no-valido", "L"],
  ["contorno con un número no finito", (f) => (losa(f).contorno = [[0, 0], [6, Number.NaN], [6, 5], [0, 5]]), "fisico/valor-no-valido", "L"],
  ["hueco fuera del contorno", (f) => (losa(f).huecos = [rect(7, 1, 8, 2)]), "fisico/valor-no-valido", "L"],
  ["hueco que toca el contorno", (f) => (losa(f).huecos = [rect(0, 1, 1, 2)]), "fisico/valor-no-valido", "L"],
  ["huecos solapados", (f) => (losa(f).huecos = [rect(1, 1, 2, 2), rect(1.5, 1.5, 2.5, 2.5)]), "fisico/valor-no-valido", "L"],
  ["huecos que no son una lista", (f) => (losa(f).huecos = m(3)), "fisico/valor-no-valido", "L"],
  ["espesor nulo", (f) => (losa(f).espesor = 0), "fisico/valor-no-valido", "L"],
  ["espesor negativo", (f) => (losa(f).espesor = -0.2), "fisico/valor-no-valido", "L"],
  ["material que no existe", (f) => (losa(f).material = "X"), "fisico/referencia", "L"],
  ["material de acero", (f) => (losa(f).material = "S"), "fisico/valor-no-valido", "L"],
  ["material general con ν fuera de rango", (f) => ((f.materiales as unknown as Record<string, unknown>[])[2]!.G = 1e6) && (losa(f).material = "Gm"), "fisico/valor-no-valido", "L"],
  ["pp negativo", (f) => (losa(f).pp = -1), "fisico/valor-no-valido", "L"],
  ["eje 1 que no es un número", (f) => (losa(f).eje1 = m("x")), "fisico/valor-no-valido", "L"],
  ["losas solapadas en la misma planta", (f) => (f.losas = [...f.losas!, { id: "L2", planta: "P1", contorno: rect(4, 3, 9, 7), espesor: 0.2, material: "HA" }]), "losa/solapadas", "L2"],
  ["hueco a menos de ε_snap del contorno (AU-3)", (f) => (losa(f).huecos = [rect(2, 0.02, 4, 1)]), "fisico/valor-no-valido", "L"],
  ["huecos a menos de ε_snap entre sí (AU-3)", (f) => (losa(f).huecos = [rect(1, 1, 2, 2), rect(2.03, 1, 3, 2)]), "fisico/valor-no-valido", "L"],
  ["ranura más estrecha que ε_snap en el contorno (AU-2)", (f) => ((losa(f).contorno = [[0, 0], [3, 0], [3, 2], [3.02, 2], [3.02, 0], [6, 0], [6, 5], [0, 5]]), (losa(f).huecos = [])), "fisico/valor-no-valido", "L"],
  ["dos losas separadas menos que ε_snap (AU-2)", (f) => ((losa(f).contorno = rect(0, 0, 3, 5)), (losa(f).huecos = []), (f.losas = [...f.losas!, { id: "L2", planta: "P1", contorno: rect(3.02, 0, 6, 5), espesor: 0.25, material: "HA" }])), "losa/casi-juntas", "L2"],
  ["borde de losa dentro del ancho de una viga (C2-c, con la unión por el eje)", (f) => (losa(f).contorno = rect(0, 0.12, 6, 5)), "losa/borde-en-viga", "L", { unionLosaViga: "eje" }],
  ["borde de losa dentro del ancho de una viga metálica (C2-c)", (f) => ((losa(f).contorno = rect(0, 0.12, 6, 5)), (f.secciones = [...f.secciones, { id: "ipe", material: "S", forma: "general", A: 0.0053, Iy: 8.36e-5, Iz: 6.04e-6, J: 2.0e-7, b: 0.3, h: 0.6 } as never]), (f.vigas![0]!.seccion = "ipe")), "losa/borde-en-viga", "L"],
  ["planta sin cota", (f) => (f.plantas = [{ id: "P1", altura: null }, { id: "C", tipo: "sotano", altura: null }]), "planta/sin-cota"],
  ["hueco más pequeño que ε_snap", (f) => (losa(f).huecos = [rect(3, 2, 3.03, 2.03)]), "losa/degenerada", "L"],
  ["huellas de dos pilares solapadas", (f) => (f.pilares = [...f.pilares!, { id: "A8", x: 3, y: 2.5, desde: "C", hasta: "P1", seccion: "p" }, { id: "A9", x: 3.3, y: 2.5, desde: "C", hasta: "P1", seccion: "p" }]), "losa/huellas-solapadas"],
  // Apoyos lineales
  ["apoyo lineal de un punto", (f) => ((f.apoyosLineales![0] as unknown as Record<string, unknown>).puntos = [[1, 1]]), "fisico/valor-no-valido", "AL"],
  ["apoyo lineal sin coacciones", (f) => ((f.apoyosLineales![0] as unknown as Record<string, unknown>).coartados = [false, false, false, false, false, false]), "fisico/valor-no-valido", "AL"],
  ["apoyo lineal en una planta que no existe", (f) => ((f.apoyosLineales![0] as unknown as Record<string, unknown>).planta = "X"), "fisico/referencia", "AL"],
  ["apoyo lineal en una planta sin losas ni muros (AU-1)", (f) => ((f.apoyosLineales![0] as unknown as Record<string, unknown>).planta = "C"), "apoyo/sin-destino", "AL"],
  ["apoyo lineal fuera de la losa", (f) => ((f.apoyosLineales![0] as unknown as Record<string, unknown>).puntos = [[2, 1], [2, 8]]), "apoyo/fuera-de-losa", "AL"],
  // Un apoyo que entra en la huella de un pilar acaba en su cara, y uno en el ancho de una viga va a su
  // eje (`apoyosViga.test.ts`); sólo es un error si no le queda ningún nudo
  ["apoyo lineal entero dentro de la huella de un pilar", (f) => ((f.apoyosLineales![0] as unknown as Record<string, unknown>).puntos = [[0.0123, 0.0623], [0.1123, 0.1623]]), "apoyo/sin-destino", "AL", { unionLosaViga: "eje" }],
  ["apoyo lineal en ux con diafragma rígido", (f) => ((f.apoyosLineales![0] as unknown as Record<string, unknown>).coartados = [true, false, true, false, false, false]), "apoyo/en-diafragma"],
  ["apoyo puntual fuera de todo", (f) => (f.apoyos = [{ id: "AP", planta: "P1", x: 9, y: 9, coartados: [false, false, true, false, false, false] }]), "apoyo/sin-destino", "AP"],
  // Bandas
  ["banda de ancho nulo", (f) => ((f.bandas![0] as unknown as Record<string, unknown>).ancho = 0), "fisico/valor-no-valido", "B"],
  ["banda de longitud nula", (f) => ((f.bandas![0] as unknown as Record<string, unknown>).hasta = [0.2123, 2.5]), "fisico/valor-no-valido", "B"],
  ["banda en una planta que no existe", (f) => ((f.bandas![0] as unknown as Record<string, unknown>).planta = "X"), "fisico/referencia", "B"],
  ["banda con puntos que no son pares", (f) => ((f.bandas![0] as unknown as Record<string, unknown>).desde = [1]), "fisico/valor-no-valido", "B"],
  // Cargas de superficie
  ["superficie sin losa ni zona", (f) => delete carga(f, "z").zona, "fisico/valor-no-valido", "z"],
  ["superficie sobre una losa que no existe", (f) => (carga(f, "s").losa = "X"), "fisico/referencia", "s"],
  ["superficie sobre una losa de otra planta", (f) => (carga(f, "s").planta = "C"), "fisico/valor-no-valido", "s"],
  ["superficie con una zona que no es simple", (f) => (carga(f, "z").zona = [[1, 1], [2, 2], [2, 1], [1, 2]]), "fisico/valor-no-valido", "z"],
  ["superficie con q que no es un vector", (f) => (carga(f, "z").q = m([0, -3])), "fisico/valor-no-valido", "z"],
  ["superficie con una zona fuera de las losas", (f) => (carga(f, "z").zona = rect(8, 8, 9, 9)), "carga/fuera-de-losa", "z"],
  // A2-7: la intersección sin área común daba un resto de redondeo > 0 y la carga se perdía con un aviso
  ["superficie con la zona entera en el hueco", (f) => (carga(f, "z").zona = rect(3.7, 3.2, 4.5, 4.0)), "carga/fuera-de-losa", "z"],
  ["superficie con la zona pegada por fuera al borde de la losa", (f) => (carga(f, "z").zona = rect(6, 1.2, 7, 2.2)), "carga/fuera-de-losa", "z"],
  ["superficie con la zona en el hueco de una losa junto a otra", (f) => {
    (f.losas as unknown as object[]).push({ id: "L2", planta: "P1", contorno: rect(6, 0, 9, 5), espesor: 0.25, material: "HA" });
    carga(f, "z").zona = rect(3.7, 3.2, 4.5, 4.0);
  }, "carga/fuera-de-losa", "z"],
  ["superficie en un caso que no existe", (f) => (carga(f, "z").caso = "X"), "fisico/referencia", "z"],
  // Desniveles (fase DN)
  ["desnivel que no es un número", (f) => (f.losas![0]!.desnivel = m("-0,1")), "fisico/valor-no-valido", "L"],
  ["desnivel no finito", (f) => (f.losas![0]!.desnivel = Number.NaN), "fisico/valor-no-valido", "L"],
  [
    "losa en el hueco 40 cm más baja, sin viga en el escalón",
    (f) => (f.losas = [...f.losas!, { id: "L2", planta: "P1", contorno: rect(3.6, 3.1, 4.6, 4.1), espesor: 0.25, material: "HA", desnivel: -0.4 }]),
    "losa/escalon-sin-apoyo",
    "L2",
  ],
  // Losas inclinadas (fase LI)
  ["plano con más de 45°", (f) => (f.losas![0]!.plano = [{ x: 0, y: 0 }, { x: 1, y: 0, dz: 1.2 }]), "losa/pendiente-excesiva", "L"],
  ["plano en diagonal respecto al eje 1 de la losa (LI-d)", (f) => (f.losas![0]!.plano = [{ x: 0, y: 0 }, { x: 1, y: 1, dz: 0.3 }]), "losa/eje1-inclinada", "L"],
  ["plano con sus dos puntos en el mismo sitio", (f) => (f.losas![0]!.plano = [{ x: 0, y: 0 }, { x: 0, y: 0, dz: 1 }]), "fisico/valor-no-valido", "L"],
  ["plano con tres puntos alineados", (f) => (f.losas![0]!.plano = [{ x: 0, y: 0 }, { x: 1, y: 0, dz: 0.1 }, { x: 2, y: 0, dz: 0.2 }]), "fisico/valor-no-valido", "L"],
  ["plano con un solo punto", (f) => (f.losas![0]!.plano = [{ x: 0, y: 0 }] as unknown as Losa["plano"]), "fisico/valor-no-valido", "L"],
  ["plano con una cota que no es un número", (f) => (f.losas![0]!.plano = [{ x: 0, y: 0 }, { x: 1, y: 0, dz: m("0,3") }]), "fisico/valor-no-valido", "L"],
  ["plano con un punto en una planta que no existe", (f) => (f.losas![0]!.plano = [{ x: 0, y: 0 }, { x: 1, y: 0, planta: "NO" }]), "fisico/referencia", "L"],
  ["plano y desnivel a la vez", (f) => ((f.losas![0]!.plano = [{ x: 0, y: 0 }, { x: 1, y: 0, dz: 0.1 }]), (f.losas![0]!.desnivel = -0.1)), "fisico/valor-no-valido", "L"],
  ["rampa que baja más allá de la planta de debajo", (f) => (f.losas![0]!.plano = [{ x: 6, y: 0 }, { x: 0, y: 0, planta: "C", dz: -0.3 }]), "losa/rampa-fuera-de-plantas", "L"],
  ["superficie con una medida que no existe", (f) => ((carga(f, "z") as unknown as Record<string, unknown>).medida = "plana"), "fisico/valor-no-valido", "z"],
  // Losas de cimentación (fase LC)
  ["cimentación con balasto nulo", (f) => (f.losas = [...f.losas!, cimentacion({ balasto: 0 })]), "fisico/valor-no-valido", "LC"],
  ["cimentación con lo horizontal desconocido", (f) => (f.losas = [...f.losas!, cimentacion({ balasto: 30000, horizontal: "libre" })]), "fisico/valor-no-valido", "LC"],
  ["cimentación con kh negativo", (f) => (f.losas = [...f.losas!, cimentacion({ balasto: 30000, horizontal: { kh: -1 } })]), "fisico/valor-no-valido", "LC"],
  ["cimentación con tensión admisible nula", (f) => (f.losas = [...f.losas!, cimentacion({ balasto: 30000, tensionAdmisible: 0 })]), "fisico/valor-no-valido", "LC"],
  ["cimentación reticular", (f) => (f.losas = [...f.losas!, { ...cimentacion({ balasto: 30000 }), espesor: 0.3, reticular: { intereje: 0.8, nervio: 0.12, capa: 0.05 } } as unknown as Losa]), "fisico/valor-no-valido", "LC"],
  ["pilar empotrado escrito sobre la cimentación", (f) => ((f.losas = [...f.losas!, cimentacion({ balasto: 30000 })]), (((f.pilares as unknown as Record<string, unknown>[])[0]!.base = "empotrado"))), "pilar/apoyo-sobre-cimentacion", "A0"],
  ["diafragma rígido escrito en la planta de la cimentación", (f) => ((f.losas = [...f.losas!, cimentacion({ balasto: 30000 })]), (((f.plantas as unknown as Record<string, unknown>[])[1]!.diafragma = "rigido"))), "cimentacion/diafragma", "C"],
  // Cargas lineales
  ["lineal de un punto", (f) => (carga(f, "t").puntos = [[1, 1]]), "fisico/valor-no-valido", "t"],
  ["lineal con dos puntos iguales", (f) => (carga(f, "t").puntos = [[1, 1], [1, 1], [2, 2]]), "fisico/valor-no-valido", "t"],
  ["lineal con q que no es un vector", (f) => (carga(f, "t").q = m(5)), "fisico/valor-no-valido", "t"],
  ["lineal que se sale de la losa", (f) => (carga(f, "t").puntos = [[4.2123, 0.6123], [4.2123, 7.1]]), "carga/fuera-de-losa", "t"],
  ["lineal que cruza el hueco", (f) => (carga(f, "t").puntos = [[4.1123, 2.6123], [4.1123, 4.6123]]), "carga/fuera-de-losa", "t"],
  ["lineal en una planta que no existe", (f) => (carga(f, "t").planta = "X"), "fisico/referencia", "t"],
  // Cargas puntuales
  ["puntual fuera de todo", (f) => (carga(f, "f").x = 9), "carga/sin-destino", "f"],
  ["puntual en el hueco", (f) => Object.assign(carga(f, "f"), { x: 4.1, y: 3.6 }), "carga/sin-destino", "f"],
  // Opciones
  ["tamaño de malla menor que 2·ε_snap", () => undefined, "opciones/no-validas", undefined, { tamanoMalla: 0.05 }],
  ["tamaño de malla no finito", () => undefined, "opciones/no-validas", undefined, { tamanoMalla: Number.POSITIVE_INFINITY }],
  ["rejilla que no es un booleano", () => undefined, "opciones/no-validas", undefined, { rejilla: "sí" as unknown as boolean }],
  ["plantilla de esquina de un tipo desconocido", () => undefined, "opciones/no-validas", undefined, { plantillaEsquina: { tipo: "cuartos" as "tercios", niveles: 2 } }],
  ["plantilla de esquina con 5 niveles", () => undefined, "opciones/no-validas", undefined, { plantillaEsquina: { tipo: "graduada", niveles: 5 } }],
  ["plantilla de esquina con más niveles sin pilar que con pilar", () => undefined, "opciones/no-validas", undefined, { plantillaEsquina: { tipo: "graduada", niveles: 2, nivelesSinPilar: 3 } }],
  ["jacobiano del refinamiento nulo", () => undefined, "opciones/no-validas", undefined, { jacobianoRefino: 0 }],
  ["n de la malla de cimentación nulo", () => undefined, "opciones/no-validas", undefined, { mallaCimentacion: 0 }],
];
