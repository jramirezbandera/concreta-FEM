/**
 * Fase ES (`docs/fem3d/escaleras.md`): las escaleras de tramos rectos. Las de hormigón se calculan y se comprueban;
 * una ligera (§17, de madera o metálica) sólo pasa al edificio lo que pesa y lo que lleva, con el mismo reparto.
 *
 * No entran en la malla (ES-b): cada planta que suben se calcula aparte, como franjas de 1 m que son vigas
 * quebradas y deslizan en los forjados (ES-c), que es la cuenta de siempre y da el momento y el apoyo del
 * rellano mayores. Al edificio pasan sus reacciones, caso a caso, como cargas (`resolverEscaleras`):
 *
 * - en el borde de cada forjado, una carga lineal; en el terreno, ninguna (la dan las consultas);
 * - en un murete de la escalera, todo baja por él hasta su pie, con su peso;
 * - en un muro del modelo, una carga lineal en la planta de encima del rellano: el tramo de muro de más
 *   arriba del rellano la lleva también, del lado seguro;
 * - en una viga entre dos pilares, su parte a cada pilar, a la altura del rellano.
 *
 * El peso propio va al caso que lo lleva; el solado y los bordes, al de las cargas muertas, y el uso, al suyo.
 *
 * Ejes de la escalera: u, hacia donde sube el primer tramo, y v, a la izquierda; el origen, en `inicio`.
 *
 * Puro: sin IO.
 */
import { cotasPlantas } from "./cotas.ts";
import type { BordeEscalera, CargaFisica, Escalera, ModeloFisico, Muro, Vec2 } from "./fisico.ts";
import { areaConSigno, areaInterseccionRegiones, distanciaABorde, distanciaASegmento, puntoEnRegion } from "./poligonos.ts";
import { admiteMaterial, defectoMaterial } from "./materialesPieza.ts";
import { materialElastico } from "./secciones.ts";
import { inclinacionFisico } from "./inclinacion.ts";
import { enEsquina, esLigera, lineasPorRellano, pisosEscalera, plantaEscalera, TRAMOS } from "./plantaEscalera.ts";
import { tieneEspectro } from "./sismo.ts";
import { vigaQuebrada, type TrozoViga, type VigaQuebrada } from "./vigaQuebrada.ts";

/** Los casos en que se reparten sus cargas, en este orden. */
export const CASOS_ESCALERA = ["peso", "muertas", "uso"] as const;
/** Lo que puede separarse un borde de la escalera del forjado, la viga o el muro en que apoya, m. */
export const HOLGURA_APOYO = 0.05;
/** Lo que puede separarse el rellano del eje del muro del modelo en que apoya, además de medio espesor, m. */
const HOLGURA_MURO = 0.15;
/** Lo que puede cambiar de cota un borde de la escalera en un forjado inclinado, de punta a punta, m. */
export const DESNIVEL_BORDE = 0.03;

export interface ProblemaEscalera {
  codigo: string;
  mensaje: string;
  ids: string[];
}

/** Un apoyo de una franja. */
export interface ApoyoFranja {
  x: number;
  tipo: "abajo" | "arriba" | "rellano" | "lado" | "otra";
  /** Dónde está en planta: el segmento que ocupa. */
  linea: [Vec2, Vec2];
  /** De qué rellano es, de abajo arriba (0 o, en C, 1). */
  rellano?: number;
}

/** Una franja de 1 m de una planta de la escalera. */
export interface FranjaEscalera {
  /** "1", "2" y "3", los tramos (en una recta sin apoyo en medio, "1" es la losa entera); "rellano", la que salva el ancho entre sus lados. */
  id: "1" | "2" | "3" | "rellano";
  /** Lo que mide de ancho lo que representa, m. */
  ancho: number;
  viga: VigaQuebrada;
  apoyos: ApoyoFranja[];
  /**
   * Lo que pasa a cada apoyo, kN por metro de ancho: [caso][apoyo]. Son las reacciones de su viga, menos en los
   * tramos de una C (`repartoC`), en los de una L y en los de un rellano que va de lado a lado: ahí la viga llega hasta el apoyo o hasta el
   * centro del rellano (el momento mayor, del lado seguro), pero el rellano, sujeto junto al tramo, se lleva más
   * que ella. Se reparte como si el tramo acabase en el rellano (medido con la malla: `validacion/es/formas.ts`).
   */
  reacciones: number[][];
  /** Lo más que puede llegar a cada apoyo, donde `reacciones` es un reparto: en la que va de lado a lado del rellano, si los tramos llegasen a él empotrados (5/8 de su carga); en una C, `MAYOR_EN_C` veces más en sus rellanos. */
  mayores?: number[][];
}

/** Lo que sube de un forjado al siguiente. */
export interface PisoEscalera {
  abajo: string;
  arriba: string;
  /** La escalera con los peldaños y el rellano de esta subida (`escaleraDelPiso`). */
  escalera: Escalera;
  /** Cotas de los dos forjados, donde arranca y donde llega, y de sus rellanos, de abajo arriba, m. */
  z0: number;
  z1: number;
  zRellanos: number[];
  altura: number;
  /** Alto de cada tabica, m. */
  tabica: number;
  franjas: FranjaEscalera[];
  /** La viga del rellano entre dos pilares, biapoyada en sus ejes; su carga, kN/m por caso, con su peso. */
  vigaRellano?: { pilares: [string, string]; b: number; h: number; viga: VigaQuebrada };
  /** Lo que llevan los tramos y el rellano, kN/m² en planta por caso, con sus bordes repartidos. */
  porM2: { tramo: number[]; rellano: number[] };
  /** Lo que pesa y carga entera, kN por caso. */
  total: number[];
}

/** Lo que baja por un trozo del murete (o de los pies derechos de una ligera), kN/m por caso, en su pie (con su peso). */
export interface MureteEscalera {
  linea: [Vec2, Vec2];
  porMetro: number[];
  /** Sin el peso del murete: lo que cada rellano, de abajo arriba, le deja, kN/m por caso. */
  porRellano: number[][];
  /** Lo más que cada rellano puede dejarle (`FranjaEscalera.mayores`), para comprobarlo. */
  mayorPorRellano: number[][];
  /** Las cotas de cada rellano (su cara de arriba) y la del pie, m. */
  cotas: number[];
  zPie: number;
  largo: number;
  altura: number;
  pie: string;
  /** Su pie va al terreno, y no a un forjado. */
  terreno: boolean;
}

export interface EscaleraCalculada {
  escalera: Escalera;
  pisos: PisoEscalera[];
  murete: MureteEscalera[];
  /** Los ids de los casos: del peso propio, de las cargas muertas y del uso. */
  casos: [string, string, string];
  cargas: CargaFisica[];
  /** Lo que va al terreno en el arranque, kN/m por caso, si no hay forjado en él. */
  arranque: { linea: [Vec2, Vec2]; porMetro: number[] } | null;
  avisos: ProblemaEscalera[];
}

const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const pos = (x: unknown): x is number => num(x) && x > 0;
const esPunto = (q: unknown): q is Vec2 => Array.isArray(q) && q.length === 2 && q.every(num);
const cifra = (x: number, d = 2) => x.toFixed(d).replace(".", ",");

/** Lo que no vale de los datos de una escalera, sin mirar en qué apoya. */
function datosNoValidos(m: ModeloFisico, e: Escalera): string[] {
  const r: string[] = [];
  // Resuelta desaparece del modelo, y el validador no vería el id repetido
  if (typeof e.id !== "string" || Object.values(m).filter(Array.isArray).flat().filter((x: { id?: unknown } | null) => x?.id === e.id).length > 1) r.push("su id está repetido");
  if (!(e.forma in TRAMOS)) r.push("la forma tiene que ser recta, L, U o C");
  if (!esPunto(e.inicio)) r.push("el arranque (inicio) tiene que ser un punto [x, y]");
  if (!num(e.direccion)) r.push("la dirección tiene que ser un número (grados)");
  for (const [k, que] of [["ancho", "el ancho"], ["huella", "la huella"], ["canto", esLigera(e) ? "el canto de las zancas" : "el canto de la losa"]] as const) if (!pos(e[k])) r.push(`${que} tiene que ser un número > 0 (m)`);
  for (const [k, que] of [["solado", "el solado"], ["uso", "la sobrecarga de uso"]] as const) if (!(num(e[k]) && e[k] >= 0)) r.push(`${que} tiene que ser un número ≥ 0 (kN/m²)`);
  if (e.meseta !== undefined && !pos(e.meseta)) r.push("la meseta tiene que ser un número > 0 (m)");
  if (e.ojo !== undefined && !(num(e.ojo) && e.ojo >= 0)) r.push("el ojo tiene que ser un número ≥ 0 (m)");
  const max = TRAMOS[e.forma] ?? [2];
  if (!Array.isArray(e.tabicas) || !max.includes(e.tabicas.length)) r.push(e.forma === "recta" ? "una escalera recta lleva uno o dos tramos: tabicas, con una o dos cantidades" : `una escalera en ${e.forma} lleva ${e.forma === "C" ? "tres" : "dos"} tramos: tabicas, con ${e.forma === "C" ? "tres" : "dos"} cantidades`);
  else if (!e.tabicas.every((n) => Number.isInteger(n) && n >= 2 && n <= 60)) r.push("las tabicas de cada tramo tienen que ser un entero entre 2 y 60");
  if (e.pisos !== undefined) {
    const ids = Array.isArray(e.pisos) ? e.pisos.map((x) => x?.planta) : [];
    const [i, j] = [e.desde, e.hasta].map((id) => m.plantas.findIndex((p) => p.id === id)) as [number, number];
    if (!Array.isArray(e.pisos)) r.push("las tabicas de otras plantas (pisos) tienen que ser una lista");
    else if (new Set(ids).size < ids.length) r.push("las tabicas de una planta están dos veces");
    else
      for (const x of e.pisos) {
        const k = m.plantas.findIndex((p) => p.id === x?.planta);
        if (k < 0 || k >= i || k < j) r.push(`da las tabicas de la subida a «${String(x?.planta)}», y no pasa por ella`);
        else if (!Array.isArray(x.tabicas) || x.tabicas.length !== e.tabicas?.length || !x.tabicas.every((n: number) => Number.isInteger(n) && n >= 2 && n <= 60)) r.push(`las tabicas de la subida a ${x.planta} tienen que ser ${e.tabicas?.length === 1 ? "una cantidad" : e.tabicas?.length === 3 ? "tres cantidades" : "dos cantidades"}, entre 2 y 60, como en las demás plantas`);
      }
  }
  if (e.forma !== "recta" && e.giro !== "izquierda" && e.giro !== "derecha") r.push(`en una escalera en ${e.forma} hay que decir hacia dónde gira subiendo: izquierda o derecha`);
  const mat = m.materiales.find((x) => x.id === e.material);
  if (!mat) r.push(`el material «${String(e.material)}» no existe`);
  else if (mat.tipo === "madera" || mat.tipo === "acero") {
    if (!pos(e.peso)) r.push(`es ${mat.tipo === "madera" ? "de madera" : "metálica"}: falta lo que pesan su estructura y sus peldaños (peso, kN/m² en planta), un número > 0`);
  } else if (!admiteMaterial("escalera", mat.tipo)) r.push(defectoMaterial("escalera", mat.tipo)!);
  else if (e.peso !== undefined) r.push("una escalera de hormigón la pesa el programa: el peso sólo se escribe en una de madera o metálica");
  for (const lado of ["izquierdo", "derecho"] as const) {
    const b = e.bordes?.[lado] as BordeEscalera | undefined;
    if (b === undefined) continue;
    if (b.tipo !== "barandilla" && b.tipo !== "cerramiento") r.push(`el borde ${lado} tiene que ser una barandilla o un cerramiento`);
    else if (!(num(b.peso) && b.peso >= 0)) r.push(`el peso del borde ${lado} tiene que ser un número ≥ 0`);
    else if (b.tipo === "cerramiento" && b.altura !== undefined && !pos(b.altura)) r.push(`la altura del cerramiento ${lado} tiene que ser un número > 0 (m)`);
  }
  const a = e.rellano;
  const dos = Array.isArray(e.tabicas) && e.tabicas.length >= 2;
  if (a === undefined) {
    if (e.forma === "C") r.push("los rellanos de una escalera en C tienen que apoyar en algo (rellano): en muretes o en muros");
    else if (e.forma === "L" || e.forma === "U") r.push(`el rellano de una escalera en ${e.forma} tiene que apoyar en algo (rellano): un murete, un muro o una viga. Una escalera con el rellano al aire no la calcula el programa`);
  } else if (!dos) r.push("una escalera de un solo tramo no tiene rellano");
  else {
    if (a.en !== "fondo" && a.en !== "arranque" && a.en !== "lados") r.push("el rellano apoya en el fondo, en el arranque o en los lados");
    else if (enEsquina(e.forma) && a.en !== "fondo") r.push(`el rellano de una escalera en ${e.forma} apoya en el fondo (sus dos bordes de fuera)`);
    if (a.apoyo === "murete") {
      if (!pos(a.espesor)) r.push("el espesor del murete tiene que ser un número > 0 (m)");
      const mm = m.materiales.find((x) => x.id === a.material);
      if (!mm) r.push(`el material del murete «${String(a.material)}» no existe`);
      else if (!admiteMaterial("murete", mm.tipo)) r.push(defectoMaterial("murete", mm.tipo)!);
    } else if (a.apoyo === "pies") {
      if (!esLigera(e)) r.push("el rellano de una escalera de hormigón no apoya en pies derechos: en un murete, en un muro o en una viga");
    } else if (a.apoyo === "muro") {
      if (!Array.isArray(a.muros) || !a.muros.length) r.push("hay que decir en qué muros apoya el rellano");
      else for (const id of a.muros) if (!(m.muros ?? []).some((w) => w.id === id)) r.push(`el muro «${String(id)}», en que apoya el rellano, no existe`);
    } else if (a.apoyo === "viga") {
      if (!pos(a.b) || !pos(a.h)) r.push("la viga del rellano necesita su ancho y su canto (m)");
      if (!Array.isArray(a.pilares) || a.pilares.length !== 2 || a.pilares[0] === a.pilares[1]) r.push("la viga del rellano va entre dos pilares distintos");
      else for (const id of a.pilares) if (!(m.pilares ?? []).some((p) => p.id === id)) r.push(`el pilar «${String(id)}», de la viga del rellano, no existe`);
      if (enEsquina(e.forma) || a.en === "lados") r.push(`la viga del rellano va en su fondo o en su arranque, y no en una escalera en ${e.forma === "C" ? "C" : "L"}`);
    } else r.push(`el rellano apoya en un murete, en un muro${esLigera(e) ? ", en pies derechos" : ""} o en una viga`);
  }
  return r;
}

/** Las plantas entre las que sube, de abajo arriba, con su cota; o por qué no se puede. */
function plantasDe(m: ModeloFisico, e: Escalera): { plantas: { id: string; z: number }[] } | { error: string } {
  const i = m.plantas.findIndex((p) => p.id === e.desde);
  const j = m.plantas.findIndex((p) => p.id === e.hasta);
  if (i < 0 || j < 0) return { error: `la planta «${String(i < 0 ? e.desde : e.hasta)}» no existe` };
  if (j >= i) return { error: `sube de ${e.desde} a ${e.hasta}, y ${e.hasta} no está por encima` };
  const cotas = cotasPlantas(m.plantas);
  const r: { id: string; z: number }[] = [];
  for (let k = i; k >= j; k--) {
    if (k !== i && k !== j && m.plantas[k]!.tipo === "escalon") continue;
    const z = cotas[k];
    if (z === null || z === undefined) return { error: `falta la altura de alguna planta entre ${e.desde} y ${e.hasta}` };
    if (r.length && !(z > r[r.length - 1]!.z + 0.3)) return { error: `las plantas ${r[r.length - 1]!.id} y ${m.plantas[k]!.id} están a menos de 30 cm` };
    r.push({ id: m.plantas[k]!.id, z });
  }
  return { plantas: r };
}

/** Los casos del peso propio, de las cargas muertas y del uso; o qué falta. */
function casosDe(m: ModeloFisico, e: Escalera): { casos: [string, string, string] } | { error: string } {
  const peso = m.casos.find((c) => c.pesoPropio);
  if (!peso) return { error: "ningún caso lleva el peso propio" };
  for (const id of [e.casos?.muertas, e.casos?.uso]) if (id !== undefined && !m.casos.some((c) => c.id === id)) return { error: `el caso «${String(id)}» no existe` };
  const muertas = e.casos?.muertas ?? (m.casos.find((c) => !c.pesoPropio && c.accion?.tipo === "G") ?? peso).id;
  let uso = e.casos?.uso;
  if (uso === undefined) {
    const deUso = m.casos.filter((c) => c.accion?.tipo === "Q" && c.accion.psi !== "uso-G1" && c.accion.psi !== "uso-G2");
    if (!deUso.length) return { error: "no hay ningún caso de sobrecarga de uso: añádalo o diga cuál es en los casos de la escalera" };
    uso = deUso[0]!.id;
  }
  return { casos: [peso.id, muertas, uso] };
}

interface ApoyoEnPlanta {
  linea: [Vec2, Vec2];
  cimentacion: boolean;
  /** La viga que lo recibe, de qué a qué estación, m. */
  viga?: { id: string; desde: number; hasta: number };
}

/**
 * Dónde apoya en una planta un segmento del borde de la escalera; null si no da con nada.
 * - En una losa, en su borde o dentro, dentro de un paño, o en el eje de un muro: ahí mismo.
 * - Si no, en la cara de un muro, a lo largo de él: en su eje (una escalera entre pantallas).
 * - Si no, en una viga, sobre su ancho: en su eje. Es la que recibe un hueco dibujado por los ejes de sus
 *   zunchos o de sus brochales, con la escalera hasta su cara; el par de esa media anchura no se cuenta. Si
 *   ahí no hay ninguna losa, la carga va a la viga (`viga`): en un forjado de viguetas la recibe ella, no él.
 *
 * El borde de un paño sin una viga no sujeta nada: ahí las viguetas acaban en el aire.
 */
function apoyaEnPlanta(m: ModeloFisico, planta: string, linea: readonly [Vec2, Vec2]): ApoyoEnPlanta | null {
  const [a, b] = linea;
  const en = (t: number): Vec2 => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
  const puntos = [0.02, 0.5, 0.98].map(en);
  let cimentacion = false;
  const inc = inclinacionFisico(m);
  const k = m.plantas.findIndex((p) => p.id === planta);
  const enForjado = (q: Vec2): boolean => {
    for (const l of [...(m.losas ?? []), ...(m.panos ?? [])]) {
      if (l.planta !== planta || (l.plano && inc.esRampa(l.id))) continue;
      const anillos = [l.contorno, ...(l.huecos ?? [])] as Vec2[][];
      // Un borde que va por el de un paño no apoya en él, sino en la viga que haya debajo
      if ("intereje" in l && anillos.some((x) => distanciaABorde(puntos[1]!, x) <= HOLGURA_APOYO)) continue;
      if (!puntoEnRegion(q, { contorno: anillos[0]!, huecos: anillos.slice(1) }) && !anillos.some((x) => distanciaABorde(q, x) <= HOLGURA_APOYO)) continue;
      if ("cimentacion" in l && l.cimentacion) cimentacion = true;
      return true;
    }
    return (m.muros ?? []).some((w) => {
      const [i, j] = [m.plantas.findIndex((p) => p.id === w.desde), m.plantas.findIndex((p) => p.id === w.hasta)];
      return k <= i && k >= j && w.puntos.some((p, n) => n > 0 && distanciaASegmento(q, w.puntos[n - 1]! as Vec2, p as Vec2) <= HOLGURA_APOYO);
    });
  };
  if (puntos.every(enForjado)) return { linea: [a, b], cimentacion };
  for (const w of m.muros ?? []) {
    // (en la planta de la que nace, la escalera arranca del mismo cimiento, no de él)
    if (!llegaMuro(m, w, planta, planta) || w.desde === planta) continue;
    const eje = alEjeDe(w, linea);
    if (eje) return { linea: eje, cimentacion: false };
  }
  // Primero la viga a cuya cara llega; si no, una a no más de la holgura
  for (const holgura of [1e-6, HOLGURA_APOYO])
  for (const v of m.vigas ?? []) {
    if (v.planta !== planta) continue;
    const s = m.secciones.find((x) => x.id === v.seccion);
    const medio = !s ? 0 : "b" in s && typeof s.b === "number" ? s.b / 2 : s.forma === "I" || s.forma === "perfil" ? s.perfil.b / 2000 : s.forma === "T" ? s.bw / 2 : s.forma === "circular" ? s.D / 2 : 0;
    let antes = 0;
    for (let i = 1; i < v.puntos.length; i++) {
      const [A, B] = [v.puntos[i - 1]! as Vec2, v.puntos[i]! as Vec2];
      const s0 = antes;
      antes += Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (!puntos.every((q) => distanciaASegmento(q, A, B) <= medio + holgura)) continue;
      const d: Vec2 = [B[0] - A[0], B[1] - A[1]];
      const eje = (q: Vec2): Vec2 => {
        const t = Math.min(1, Math.max(0, ((q[0] - A[0]) * d[0] + (q[1] - A[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2)));
        return [A[0] + t * d[0], A[1] + t * d[1]];
      };
      const [p, q] = [eje(a), eje(b)];
      // A través de la viga no hay largo en que repartirla
      if (Math.hypot(q[0] - p[0], q[1] - p[1]) > 0.5 * Math.hypot(b[0] - a[0], b[1] - a[1])) {
        const deLosa = (m.losas ?? []).some((l) => l.planta === planta && ([l.contorno, ...(l.huecos ?? [])] as Vec2[][]).some((x) => distanciaABorde([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], x) <= medio + HOLGURA_APOYO));
        if (deLosa) return { linea: [p, q], cimentacion: false };
        const [sp, sq] = [p, q].map((w) => s0 + Math.hypot(w[0] - A[0], w[1] - A[1])) as [number, number];
        return { linea: [p, q], cimentacion: false, viga: { id: v.id, desde: Math.min(sp, sq), hasta: Math.max(sp, sq) } };
      }
    }
  }
  return null;
}

/** Si un borde de la escalera va por el de un forjado de viguetas (el de un hueco suyo, por ejemplo). */
const enBordeDePano = (m: ModeloFisico, planta: string, [a, b]: readonly [Vec2, Vec2]): boolean =>
  (m.panos ?? []).some((p) => p.planta === planta && ([p.contorno, ...(p.huecos ?? [])] as Vec2[][]).some((x) => distanciaABorde([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], x) <= HOLGURA_APOYO));

/** Si un muro va, por lo menos, de una planta a otra. */
export function llegaMuro(m: Pick<ModeloFisico, "plantas">, w: Pick<Muro, "desde" | "hasta">, abajo: string, arriba: string): boolean {
  const i = (p: string) => m.plantas.findIndex((y) => y.id === p);
  return i(w.hasta) <= i(arriba) && i(w.desde) >= i(abajo);
}

/** Un segmento paralelo a un tramo de un muro y junto a él, llevado a su eje; null si no lo es. */
export function alEjeDe(w: Muro, [a, b]: readonly [Vec2, Vec2]): [Vec2, Vec2] | null {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  for (let i = 1; i < w.puntos.length; i++) {
    const [A, B] = [w.puntos[i - 1]!, w.puntos[i]!];
    const l = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (!(l > 0)) continue;
    const u: Vec2 = [(B[0] - A[0]) / l, (B[1] - A[1]) / l];
    if (Math.abs((b[0] - a[0]) * u[1] - (b[1] - a[1]) * u[0]) > 0.05 * L) continue;
    const s = (q: Vec2) => (q[0] - A[0]) * u[0] + (q[1] - A[1]) * u[1];
    const d = (q: Vec2) => Math.abs((q[0] - A[0]) * u[1] - (q[1] - A[1]) * u[0]);
    if (Math.max(d(a), d(b)) > w.espesor / 2 + HOLGURA_MURO) continue;
    // El rellano puede pasarse del muro en lo que mide un tabique; se queda dentro
    const [sa, sb] = [s(a), s(b)].map((x) => Math.min(l, Math.max(0, x))) as [number, number];
    if (Math.abs(sa - s(a)) > HOLGURA_MURO + w.espesor / 2 || Math.abs(sb - s(b)) > HOLGURA_MURO + w.espesor / 2 || Math.abs(sb - sa) < 0.5 * L) continue;
    return [[A[0] + sa * u[0], A[1] + sa * u[1]], [A[0] + sb * u[0], A[1] + sb * u[1]]];
  }
  return null;
}

interface RepartoC {
  arranque: number;
  llegada: number;
  /** En el fondo y en el costado de cada rellano. */
  fondo: [number, number];
  costado: [number, number];
}

/** Lo que puede pasar de lo que da `repartoC` en un borde de un rellano, medido con la malla (hasta 1,27). */
export const MAYOR_EN_C = 1.3;

/**
 * Lo que una escalera en C deja en cada apoyo, kN por metro de ancho, con `q` en los tramos y `qr` en los rellanos
 * (kN/m²): trabaja como una lámina plegada, y ninguna viga lo da. Ajustado a la malla en 176 casos, de 0,8 a 2 m de
 * ancho y de 3 a 12 tabicas por tramo (`validacion/es/formaC.ts`), y siempre en equilibrio:
 *  - en cada forjado, 3/8 de su tramo y, por la palanca hasta el fondo, el rellano con medio tramo de en medio. Si el
 *    otro tramo es más largo, por lo menos la media de los dos. Con los dos iguales, del −1 al +18 %;
 *  - lo demás, a los bordes de los rellanos: al fondo, sobre todo el tramo de en medio, que va junto a él; al costado,
 *    los otros dos. Con los dos iguales, a menos del 22 %; si no, a menos del 30 %.
 */
export function repartoC(q: number, qr: number, b: number, [R1, R2, R3]: readonly [number, number, number]): RepartoC {
  const L = qr * b;
  const [T1, T2, T3] = [q * R1, q * R2, q * R3];
  const F = (R: number) => (3 / 8) * q * R + ((L + T2 / 2) * b) / 2 / (R + b);
  const media = (F(R1) + F(R3)) / 2;
  const [arranque, llegada] = [Math.max(F(R1), media), Math.max(F(R3), media)];
  const fondo = (T: number) => 0.35 * T + 0.3 * L + 0.45 * T2;
  const costado = (T: number, otro: number) => 0.7 * T + 0.55 * otro;
  const s = fondo(T1) + fondo(T3) + costado(T1, T3) + costado(T3, T1);
  const k = s > 0 ? (T1 + T2 + T3 + 2 * L - arranque - llegada) / s : 0;
  return { arranque, llegada, fondo: [k * fondo(T1), k * fondo(T3)], costado: [k * costado(T1, T3), k * costado(T3, T1)] };
}

/** La escalera entera: su geometría, sus franjas en cada planta y las cargas que pasa al edificio; o por qué no se puede. */
export function calcularEscalera(m: ModeloFisico, e: Escalera): { ok: true; valor: EscaleraCalculada } | { ok: false; problemas: ProblemaEscalera[] } {
  const mal = (codigo: string, mensaje: string, ids: string[] = []): ProblemaEscalera => ({ codigo, mensaje: `Escalera ${e.id}: ${mensaje}.`, ids: [e.id, ...ids] });
  const datos = datosNoValidos(m, e);
  if (datos.length) return { ok: false, problemas: datos.map((x) => mal("escalera/no-valida", x)) };
  const pl = plantasDe(m, e);
  if ("error" in pl) return { ok: false, problemas: [mal("escalera/plantas", pl.error)] };
  const cs = casosDe(m, e);
  if ("error" in cs) return { ok: false, problemas: [mal("escalera/casos", cs.error)] };
  const problemas: ProblemaEscalera[] = [];
  const avisos: ProblemaEscalera[] = [];

  const sg = e.giro === "derecha" ? -1 : 1;
  const b = e.ancho;
  const en = e.rellano?.en ?? null;
  const v1 = b / 2;

  // ── Las cargas por m² en planta ──
  const ligera = esLigera(e);
  const gamma = ligera ? 0 : materialElastico(m.materiales.find((x) => x.id === e.material)!).peso;
  const subidas = pisosEscalera(m, e);
  for (const x of subidas) {
    if (!(x.z1 > x.z0 + 0.3)) return { ok: false, problemas: [mal("escalera/plantas", `entre ${x.abajo} y ${x.arriba} hay menos de 30 cm de altura donde arranca y donde llega`, [x.arriba])] };
    for (const { planta, llega, z } of x.inclinados) {
      const cota = (y: number) => `${y < 0 ? "−" : "+"}${cifra(Math.abs(y))}`;
      const otra = subidas.length > 1 && llega && x === subidas[subidas.length - 1] ? ` Si la escalera acaba en ${x.abajo}, cámbielo en «Hasta»` : "";
      if (Math.abs(z[0] - z[1]) > DESNIVEL_BORDE) problemas.push(mal("escalera/forjado-inclinado", `${llega ? "llega a" : "arranca de"} un forjado inclinado, en ${planta}, y su borde no queda a nivel: va de ${cota(Math.min(...z))} a ${cota(Math.max(...z))} m. Tiene que ir a lo largo de una horizontal del forjado.${otra}`.replace(/\.$/, ""), [planta]));
      else avisos.push(mal("escalera/forjado-inclinado", `${llega ? "llega a" : "arranca de"} un forjado inclinado, en ${planta}: a la cota ${cota((z[0] + z[1]) / 2)} m, que es la que tiene en ese borde.${otra}`.replace(/\.$/, ""), [planta]));
    }
  }
  const pisos: PisoEscalera[] = [];
  const cargas: CargaFisica[] = [];
  const casos = cs.casos;
  /** Una carga lineal hacia abajo por caso (las nulas no se ponen); los casos que coinciden, sumados. */
  const lineal = (id: string, planta: string, puntos: [Vec2, Vec2], porMetro: readonly number[], viga?: ApoyoEnPlanta["viga"]) => {
    const q = new Map<string, number>();
    porMetro.forEach((x, i) => q.set(casos[i]!, (q.get(casos[i]!) ?? 0) + x));
    for (const [caso, x] of q) if (Math.abs(x) > 1e-12) cargas.push(viga ? { tipo: "viga", id: `${e.id}:${id}:${caso}`, caso, viga: viga.id, ejes: "global", q: [0, 0, -x], desde: viga.desde, hasta: viga.hasta } : { tipo: "lineal", id: `${e.id}:${id}:${caso}`, caso, planta, puntos, q: [0, 0, -x] });
  };
  const enMurete = new Map<string, { linea: [Vec2, Vec2]; rellano: number; porRellano: number[][]; mayor: number[][] }>();
  let pieTerreno: EscaleraCalculada["arranque"] = null;

  for (const s of subidas) {
    const [abajo, arriba] = [{ id: s.abajo, z: s.z0 }, { id: s.arriba, z: s.z1 }];
    const px = plantaEscalera(s.e);
    const { G, arranque, llegada, meseta: mes, ojo } = px;
    const [R1, R2] = [px.R[0]!, px.R[1] ?? 0];
    const n2 = s.e.tabicas[1] ?? 0;
    const [vFuera, vU] = [-v1, v1 + b + ojo];
    const altura = arriba.z - abajo.z;
    const tabica = altura / s.e.tabicas.reduce((x, y) => x + y, 0);
    const kt = Math.hypot(1, tabica / e.huella);
    const altoLibre = Math.max(0, altura - e.canto * kt);
    /** Lo que pesa un borde, kN por metro en planta. */
    const borde = (x: BordeEscalera | undefined) => (x === undefined ? 0 : x.tipo === "barandilla" ? x.peso : x.peso * (x.altura ?? altoLibre));
    const [wi, wd] = [borde(e.bordes?.izquierdo), borde(e.bordes?.derecho)];
    const qTramo = [ligera ? e.peso! : gamma * (e.canto * kt + tabica / 2), e.solado + (wi + wd) / b, e.uso];
    // En el rellano (en C, en cada uno), sus bordes repartidos en él: el de fuera del giro lo rodea y el de dentro, sólo el ojo
    const [wFuera, wDentro] = sg > 0 ? [wd, wi] : [wi, wd];
    const areaRellano = !n2 ? 0 : e.forma === "U" ? mes * (2 * b + ojo) : mes * b;
    const bordesRellano = !n2 ? 0 : e.forma === "recta" ? mes * (wi + wd) : e.forma === "U" ? (2 * mes + 2 * b + ojo) * wFuera + ojo * wDentro : 2 * b * wFuera;
    const qRellano = n2 ? [ligera ? e.peso! : gamma * e.canto, e.solado + bordesRellano / areaRellano, e.uso] : [0, 0, 0];
    const por = (q: readonly number[], f: number) => q.map((x) => x * f);
    const trozo = (x0: number, x1: number, q: readonly number[], kk: number): TrozoViga => ({ x0, x1, k: kk, q });

    // ── Las franjas ──
    const franjas: FranjaEscalera[] = [];
    const franja = (id: FranjaEscalera["id"], ancho: number, largo: number, trozos: TrozoViga[], apoyos: ApoyoFranja[], reacciones?: number[][]) => {
      const viga = vigaQuebrada(largo, apoyos.map((x) => x.x), trozos);
      const f: FranjaEscalera = { id, ancho, viga, apoyos, reacciones: reacciones ?? viga.reacciones };
      franjas.push(f);
      return f;
    };
    /** Medio tramo a cada lado, y al rellano, además, su parte (`qr` en `lr` metros). */
    const alBorde = (R: number, qr: readonly number[], lr: number) => qTramo.map((q, i) => [(q * R) / 2, (q * R) / 2 + qr[i]! * lr]);
    const A: ApoyoFranja = { x: 0, tipo: "abajo", linea: arranque };
    const LL = (x: number): ApoyoFranja => ({ x, tipo: "arriba", linea: llegada });
    if (!n2) franja("1", b, R1, [trozo(0, R1, qTramo, kt)], [A, LL(R1)]);
    else if (en === "lados") {
      // Cada tramo, hasta el centro del rellano; el rellano salva el ancho con su carga y la de los tramos
      const [f1, f2] = [
        franja("1", b, R1 + mes / 2, [trozo(0, R1, qTramo, kt), trozo(R1, R1 + mes / 2, [0, 0, 0], 1)], [A, { x: R1 + mes / 2, tipo: "otra", linea: [G(R1 + mes / 2, vFuera), G(R1 + mes / 2, v1)] }], alBorde(R1, qRellano, 0)),
        franja("2", b, R2 + mes / 2, [trozo(0, R2, qTramo, kt), trozo(R2, R2 + mes / 2, [0, 0, 0], 1)], [LL(0), { x: R2 + mes / 2, tipo: "otra", linea: e.forma === "U" ? [G(R1 + mes / 2, v1 + ojo), G(R1 + mes / 2, vU)] : [G(R1 + mes / 2, vFuera), G(R1 + mes / 2, v1)] }], alBorde(R2, qRellano, 0)),
      ];
      const largo = e.forma === "U" ? 2 * b + ojo : b;
      const [r1, r2] = [f1, f2].map((f) => f.reacciones.map((r) => r[1]! / mes)) as [number[], number[]];
      const mas = (...qs: number[][]) => qRellano.map((x, i) => x + qs.reduce((s, q) => s + q[i]!, 0));
      const lado = (v: number): [Vec2, Vec2] => [G(R1, v), G(R1 + mes, v)];
      const trozos = e.forma === "U" ? [trozo(0, b, mas(r1), 1), ...(ojo > 0 ? [trozo(b, b + ojo, qRellano, 1)] : []), trozo(b + ojo, largo, mas(r2), 1)] : [trozo(0, b, mas(r1, r2), 1)];
      const alRellano = (r: number[]) => r.map((x) => (5 / 4) * x);
      const masCargado = e.forma === "U" ? [trozo(0, b, mas(alRellano(r1)), 1), ...(ojo > 0 ? [trozo(b, b + ojo, qRellano, 1)] : []), trozo(b + ojo, largo, mas(alRellano(r2)), 1)] : [trozo(0, b, mas(alRellano(r1), alRellano(r2)), 1)];
      const cruza = franja("rellano", mes, largo, trozos, [{ x: 0, tipo: "lado", linea: lado(vFuera) }, { x: largo, tipo: "lado", linea: lado(vFuera + largo) }]);
      cruza.mayores = vigaQuebrada(largo, [0, largo], masCargado).reacciones;
    } else if (e.forma === "recta") {
      const L = R1 + mes + R2;
      const x = en === "arranque" ? R1 : R1 + mes;
      franja("1", b, L, [trozo(0, R1, qTramo, kt), trozo(R1, R1 + mes, qRellano, 1), trozo(R1 + mes, L, qTramo, kt)], [A, ...(en ? [{ x, tipo: "rellano" as const, linea: [G(x, vFuera), G(x, v1)] as [Vec2, Vec2] }] : []), LL(L)]);
    } else if (e.forma === "C") {
      // El primer tramo y el último, hasta el fondo de su rellano, con todo él y la mitad del de en medio encima; el
      // de en medio, de centro a centro de los rellanos. Lo que pasa a cada apoyo, como en la malla (`repartoC`)
      const [l1, l2] = lineasPorRellano(s.e, px) as [[Vec2, Vec2][], [Vec2, Vec2][]];
      const R3 = px.R[2]!;
      const cargado = qRellano.map((x, i) => x + (qTramo[i]! * R2) / (2 * mes));
      const rs = qTramo.map((q, i) => repartoC(q, qRellano[i]!, b, [R1, R2, R3]));
      const deC = (f: FranjaEscalera, a: (r: RepartoC) => [number, number], enRellano: [boolean, boolean]) => {
        f.reacciones = rs.map(a);
        f.mayores = f.reacciones.map((r) => r.map((x, i) => (enRellano[i] ? MAYOR_EN_C * x : x)));
      };
      const en = (x: number, rellano: number, linea: [Vec2, Vec2]): ApoyoFranja => ({ x, tipo: "rellano", linea, rellano });
      const c = mes / 2;
      deC(franja("1", b, R1 + mes, [trozo(0, R1, qTramo, kt), trozo(R1, R1 + mes, cargado, 1)], [A, en(R1 + mes, 0, l1[0]!)]), (r) => [r.arranque, r.fondo[0]], [false, true]);
      deC(franja("2", b, R2 + mes, [trozo(0, c, [0, 0, 0], 1), trozo(c, c + R2, qTramo, kt), trozo(c + R2, R2 + mes, [0, 0, 0], 1)], [en(0, 0, l1[1]!), en(R2 + mes, 1, l2[1]!)]), (r) => r.costado, [true, true]);
      deC(franja("3", b, R3 + mes, [trozo(0, R3, qTramo, kt), trozo(R3, R3 + mes, cargado, 1)], [LL(0), en(R3 + mes, 1, l2[0]!)]), (r) => [r.llegada, r.fondo[1]], [false, true]);
    } else {
      // Cada tramo con su parte del rellano: la mitad del ancho con el ojo en una U; la mitad de la carga en una L
      const parte = e.forma === "U" ? (b + ojo / 2) / b : 0.5;
      const x = (R: number) => (en === "arranque" ? R : R + mes);
      const enL = (R: number) => (e.forma === "L" ? alBorde(R, por(qRellano, parte), mes) : undefined);
      const linea1: [Vec2, Vec2] = e.forma === "U" ? [G(x(R1), vFuera), G(x(R1), v1 + ojo / 2)] : [G(R1 + b, vFuera), G(R1 + b, v1)];
      const linea2: [Vec2, Vec2] = e.forma === "U" ? [G(x(R1), v1 + ojo / 2), G(x(R1), vU)] : [G(R1, vFuera), G(R1 + b, vFuera)];
      franja("1", b, R1 + mes, [trozo(0, R1, qTramo, kt), trozo(R1, R1 + mes, por(qRellano, parte), 1)], [A, { x: x(R1), tipo: "rellano", linea: linea1 }], enL(R1));
      franja("2", b, R2 + mes, [trozo(0, R2, qTramo, kt), trozo(R2, R2 + mes, por(qRellano, parte), 1)], [LL(0), { x: x(R2), tipo: "rellano", linea: linea2 }], enL(R2));
    }
    const areaTramos = b * px.R.reduce((x, y) => x + y, 0);
    const zRellanos: number[] = [];
    for (let j = 0, n = 0; j < px.rellanos.length; j++) zRellanos.push(abajo.z + (n += s.e.tabicas[j]!) * tabica);
    const total = qTramo.map((q, i) => q * areaTramos + qRellano[i]! * areaRellano * Math.max(1, px.rellanos.length));
    pisos.push({ abajo: abajo.id, arriba: arriba.id, escalera: s.e, z0: abajo.z, z1: arriba.z, zRellanos, altura, tabica, franjas, porM2: { tramo: qTramo, rellano: qRellano }, total });

    // ── Lo que pasa a cada apoyo ──
    const aViga: { linea: [Vec2, Vec2]; F: number[] }[] = [];
    for (const f of franjas)
      f.apoyos.forEach((ap, i) => {
        if (ap.tipo === "otra") return;
        const l = Math.hypot(ap.linea[1][0] - ap.linea[0][0], ap.linea[1][1] - ap.linea[0][1]);
        /** Por metro del apoyo. */
        const q = f.reacciones.map((r) => (r[i]! * f.ancho) / l);
        const id = `${arriba.id}:${f.id}${ap.tipo === "lado" ? (i ? "b" : "a") : ""}`;
        if (ap.tipo === "abajo" || ap.tipo === "arriba") {
          const planta = ap.tipo === "abajo" ? abajo : arriba;
          const sobre = apoyaEnPlanta(m, planta.id, ap.linea);
          if (sobre) {
            const le = Math.hypot(sobre.linea[1][0] - sobre.linea[0][0], sobre.linea[1][1] - sobre.linea[0][1]);
            return lineal(`${id}:${ap.tipo}`, planta.id, sobre.linea, le === l ? q : por(q, l / le), sobre.viga);
          }
          if (ap.tipo === "abajo" && planta.id === m.plantas[m.plantas.length - 1]!.id) return void (pieTerreno = { linea: ap.linea, porMetro: q });
          const [p0, p1] = ap.linea.map((p) => `(${cifra(p[0])}; ${cifra(p[1])})`);
          problemas.push(mal("escalera/sin-apoyo", `el borde en que ${ap.tipo === "abajo" ? "arranca" : "llega"} en la planta ${planta.id}, de ${p0} a ${p1}, no da con ${enBordeDePano(m, planta.id, ap.linea) ? "ninguna viga ni muro: el forjado de viguetas acaba ahí y no la sujeta. Ponga un brochal en ese borde del hueco" : "un forjado, una viga ni un muro. Lleve hasta él el borde del hueco"}`, [planta.id]));
          return;
        }
        const rel = e.rellano!;
        if (rel.apoyo === "murete" || rel.apoyo === "pies") {
          const clave = `${f.id}${i}`;
          const x = enMurete.get(clave) ?? { linea: ap.linea, rellano: ap.rellano ?? 0, porRellano: [], mayor: [] };
          if (x.linea.some((p, j) => Math.hypot(p[0] - ap.linea[j]![0], p[1] - ap.linea[j]![1]) > 1e-3)) {
            if (!problemas.some((y) => y.codigo === "escalera/murete-desalineado"))
              problemas.push(mal("escalera/murete-desalineado", `con los peldaños de la subida a ${arriba.id}, el rellano no cae sobre ${rel.apoyo === "pies" ? "los pies derechos" : "el murete"} de las de abajo. Ponga en ${e.forma === "C" ? "sus dos primeros tramos" : "su primer tramo"} tantos como en las demás${enEsquina(e.forma) ? "" : ", o apoye el rellano en el fondo"}`, [arriba.id]));
            return;
          }
          x.porRellano.push(q);
          x.mayor.push((f.mayores ?? f.reacciones).map((r) => (r[i]! * f.ancho) / l));
          enMurete.set(clave, x);
        } else if (rel.apoyo === "muro") {
          for (const idm of rel.muros) {
            const w = (m.muros ?? []).find((y) => y.id === idm)!;
            const eje = alEjeDe(w, ap.linea);
            if (!eje) continue;
            if (!llegaMuro(m, w, abajo.id, arriba.id)) {
              problemas.push(mal("escalera/muro-corto", `el muro ${w.id} no va de ${abajo.id} a ${arriba.id}, y el rellano que hay entre ellas apoya en él`, [w.id]));
              return;
            }
            const le = Math.hypot(eje[1][0] - eje[0][0], eje[1][1] - eje[0][1]);
            return lineal(`${id}:rellano${ap.rellano ? ap.rellano + 1 : ""}`, arriba.id, eje, por(q, l / le));
          }
          problemas.push(mal("escalera/sin-apoyo", `el rellano entre ${abajo.id} y ${arriba.id} no da con ${rel.muros.length > 1 ? "ninguno de los muros" : "el muro"} ${rel.muros.join(", ")}: su borde tiene que ir junto a él y paralelo`, [...rel.muros]));
        } else aViga.push({ linea: ap.linea, F: por(q, l) });
      });

    // La viga del rellano: con su peso, a sus dos pilares por estática
    if (aViga.length && e.rellano?.apoyo === "viga") {
      const rel = e.rellano;
      const ps = rel.pilares.map((id) => (m.pilares ?? []).find((p) => p.id === id)!);
      const [P, Q] = ps.map((p): Vec2 => [p.x, p.y]) as [Vec2, Vec2];
      const L2 = (Q[0] - P[0]) ** 2 + (Q[1] - P[1]) ** 2;
      const iP = (id: string) => m.plantas.findIndex((y) => y.id === id);
      const corto = ps.find((p) => !(iP(p.hasta) <= iP(arriba.id) && iP(p.desde) >= iP(abajo.id)));
      const R = [[0, 0, 0], [0, 0, 0]];
      let fuera = !(L2 > 0.01);
      const luz = Math.sqrt(L2);
      const trozosViga: TrozoViga[] = [{ x0: 0, x1: luz, k: 1, q: [gamma * rel.b * rel.h, 0, 0] }];
      for (const x of aViga) {
        const c: Vec2 = [(x.linea[0][0] + x.linea[1][0]) / 2, (x.linea[0][1] + x.linea[1][1]) / 2];
        const t = ((c[0] - P[0]) * (Q[0] - P[0]) + (c[1] - P[1]) * (Q[1] - P[1])) / L2;
        if (!(t > 0 && t < 1) || distanciaASegmento(c, P, Q) > rel.b / 2 + HOLGURA_MURO) fuera = true;
        const [sa, sb] = x.linea.map((p) => Math.min(luz, Math.max(0, ((p[0] - P[0]) * (Q[0] - P[0]) + (p[1] - P[1]) * (Q[1] - P[1])) / luz))).sort((u, v) => u - v) as [number, number];
        if (sb > sa) trozosViga.push({ x0: sa, x1: sb, k: 1, q: x.F.map((F) => F / (sb - sa)) });
        x.F.forEach((F, i) => {
          R[0]![i]! += F * (1 - t);
          R[1]![i]! += F * t;
        });
      }
      const propio = (gamma * rel.b * rel.h * Math.sqrt(L2)) / 2;
      R[0]![0]! += propio;
      R[1]![0]! += propio;
      if (corto) problemas.push(mal("escalera/pilar-corto", `el pilar ${corto.id} no va de ${abajo.id} a ${arriba.id}, y la viga del rellano que hay entre ellas apoya en él`, [corto.id]));
      else if (fuera) problemas.push(mal("escalera/sin-apoyo", `el rellano no da con la viga entre ${rel.pilares.join(" y ")}: tiene que pasar bajo el borde en que apoya`, [...rel.pilares]));
      else {
        pisos[pisos.length - 1]!.vigaRellano = { pilares: [ps[0]!.id, ps[1]!.id], b: rel.b, h: rel.h, viga: vigaQuebrada(luz, [0, luz], trozosViga) };
        ps.forEach((p, i) => {
          // Una carga puntual en el pilar, a la altura del rellano: repartida en 10 cm
          const s = zRellanos[0]! - e.canto / 2 - niveles0(m, p.desde);
          const q = new Map<string, number>();
          R[i]!.forEach((x, j) => q.set(casos[j]!, (q.get(casos[j]!) ?? 0) + x));
          for (const [caso, x] of q) if (Math.abs(x) > 1e-12) cargas.push({ tipo: "pilar", id: `${e.id}:${arriba.id}:${p.id}:${caso}`, caso, pilar: p.id, ejes: "global", q: [0, 0, -x / 0.1], desde: s - 0.05, hasta: s + 0.05 });
        });
      }
    }
  }

  // ── El murete: baja a su pie lo de todos los rellanos y su peso ──
  const murete: MureteEscalera[] = [];
  if ((e.rellano?.apoyo === "murete" || e.rellano?.apoyo === "pies") && enMurete.size) {
    const rel = e.rellano;
    const pies = rel.apoyo === "pies";
    const pie = rel.pie ?? e.desde;
    const ip = m.plantas.findIndex((p) => p.id === pie);
    if (ip < 0) problemas.push(mal("escalera/plantas", `la planta «${String(rel.pie)}», del pie del murete, no existe`));
    else if (ip < m.plantas.findIndex((p) => p.id === e.desde)) problemas.push(mal("escalera/plantas", `${pies ? "los pies derechos arrancan" : "el murete arranca"} de ${pie}, por encima de ${e.desde}, de donde arranca la escalera`));
    else {
      const zp = cotasPlantas(m.plantas)[ip];
      if (zp === null || zp === undefined) problemas.push(mal("escalera/plantas", `falta la altura de alguna planta entre ${pie} y ${e.desde}`));
      else {
        const gammaM = rel.apoyo === "pies" ? 0 : materialElastico(m.materiales.find((x) => x.id === rel.material)!).peso;
        const ultima = ip === m.plantas.length - 1;
        for (const [clave, x] of enMurete) {
          const alto = pisos[pisos.length - 1]!.zRellanos[x.rellano]! - e.canto - zp;
          const w = rel.apoyo === "pies" ? 0 : rel.espesor * alto * gammaM;
          const porMetro = casos.map((_, i) => x.porRellano.reduce((s, q) => s + q[i]!, 0) + (i === 0 ? w : 0));
          const apoya = apoyaEnPlanta(m, pie, x.linea);
          if (!apoya && !ultima) {
            problemas.push(mal("escalera/sin-apoyo", `${pies ? "los pies derechos del rellano, en la planta" : "el pie del murete del rellano, en la planta"} ${pie}, no ${pies ? "dan" : "da"} con un forjado, una viga ni un muro. ${pies ? "Arránquelos" : "Súbalo"} de más abajo (pie) o lleve el forjado hasta ${pies ? "ellos" : "él"}`, [pie]));
            break;
          }
          if (apoya) {
            const [l, le] = [x.linea, apoya.linea].map(([p, q]) => Math.hypot(q[0] - p[0], q[1] - p[1])) as [number, number];
            lineal(`murete:${clave}`, pie, apoya.linea, le === l ? porMetro : porMetro.map((y) => (y * l) / le), apoya.viga);
            if (!apoya.cimentacion && !avisos.some((y) => y.codigo === "escalera/murete-apeado"))
              avisos.push(mal("escalera/murete-apeado", `${pies ? "los pies derechos del rellano nacen" : "el murete del rellano nace"} sobre el forjado de ${pie}, con ${cifra(porMetro.reduce((s, y) => s + y, 0), 1)} kN/m entre peso, cargas muertas y uso. Lo normal es ${pies ? "llevarlos a la cimentación o ponerles" : "llevarlo a la cimentación o ponerle"} una viga debajo`, [pie]));
          }
          murete.push({ linea: x.linea, porMetro, porRellano: x.porRellano, mayorPorRellano: x.mayor, cotas: pisos.map((p) => p.zRellanos[x.rellano]!), zPie: zp, largo: Math.hypot(x.linea[1][0] - x.linea[0][0], x.linea[1][1] - x.linea[0][1]), altura: alto, pie, terreno: !apoya });
        }
      }
    }
  }
  if (problemas.length) return { ok: false, problemas };
  avisos.push(...avisosHueco(m, subidas, mal));
  avisos.push(...avisosSUA(e, pisos, mal));
  // ES4: si se pide, entra en el cálculo del sismo (`escaleraSismo.ts`, y si no puede, lo dice la compilación)
  if (haySismo(m) && !ligera && !e.deslizante && !(tieneEspectro(m) && escalerasPedidas(m)))
    avisos.push(mal("escalera/sismo", AVISO_SIN_SISMO));
  return { ok: true, valor: { escalera: e, pisos, murete, casos, cargas, arranque: pieTerreno, avisos } };
}

/** Lo que un forjado puede meterse en el sitio de una escalera sin que cuente como que la atraviesa, m². */
const SOLAPE_FORJADO = 0.15;

/** Lo que no casa entre la escalera y los forjados a los que llega: uno que la atraviesa, sin su hueco, o una llegada sin suelo delante. */
function avisosHueco(m: ModeloFisico, subidas: readonly { arriba: string; e: Escalera }[], mal: (codigo: string, mensaje: string, ids?: string[]) => ProblemaEscalera): ProblemaEscalera[] {
  const inc = inclinacionFisico(m);
  const r: ProblemaEscalera[] = [];
  for (const s of subidas) {
    const px = plantaEscalera(s.e);
    const suyos = [...(m.losas ?? []), ...(m.panos ?? [])].filter((l) => l.planta === s.arriba && !(l.plano && inc.esRampa(l.id))).map((l) => ({ id: l.id, region: { contorno: l.contorno as Vec2[], huecos: (l.huecos ?? []) as Vec2[][] } }));
    if (!suyos.length) continue;
    const huella = { contorno: px.huella, huecos: [] };
    const cruzan = suyos.map((l) => ({ id: l.id, A: areaInterseccionRegiones(l.region, huella) })).filter((x) => x.A > SOLAPE_FORJADO);
    if (cruzan.length) {
      const A = cruzan.reduce((t, x) => t + x.A, 0);
      const [uno, ids] = [cruzan.length === 1, cruzan.map((x) => x.id)];
      r.push(mal("escalera/sin-hueco", `${ids.join(" y ")} ${uno ? "la atraviesa" : "la atraviesan"} en ${s.arriba}: ${uno ? "le" : "les"} falta el hueco en ${cifra(A, 1)} de los ${cifra(Math.abs(areaConSigno(px.huella)), 1)} m² que ocupa. El forjado se calcula como si siguiera por encima de ella`, [s.arriba, ...ids]));
    }
    const d = px.subidas[px.subidas.length - 1]!.d;
    const [a, b] = px.llegada;
    const suelo = [0.2, 0.5, 0.8].some((t) => [0.4, 0.8].some((x) => suyos.some((l) => puntoEnRegion([a[0] + t * (b[0] - a[0]) + x * d[0], a[1] + t * (b[1] - a[1]) + x * d[1]], l.region))));
    if (!suelo) r.push(mal("escalera/llegada-sin-suelo", `al llegar a ${s.arriba} no hay forjado delante: el último peldaño da al vacío. Compruebe hacia dónde sube`, [s.arriba]));
  }
  return r;
}

/**
 * Lo que un tramo pide arriba donde llega a un rellano que lo sujeta (en una esquina o entre lados) y la viga no ve, kN·m/m por caso: q·R²/8,
 * y en qué x de su franja. null si no lo hay. En una C ancha y corta, con el ancho: medido con la malla.
 */
export function empotradoEnQuiebro(e: Escalera, f: FranjaEscalera): { m: number[]; xs: number[] } | null {
  if (f.id === "rellano" || !(enEsquina(e.forma) || e.rellano?.en === "lados")) return null;
  const enMedio = e.forma === "C" && f.id === "2";
  const t = f.viga.trozos[enMedio ? 1 : 0]!;
  const R = Math.max(t.x1 - t.x0, e.forma === "C" ? e.ancho : 0);
  return { m: t.q.map((y) => (y * R ** 2) / 8), xs: enMedio ? [t.x0, t.x1] : [t.x1] };
}

/** Si se han pedido las escaleras en el cálculo del sismo (`acciones.sismo.escaleras`). */
export const escalerasPedidas = (m: ModeloFisico): boolean => m.acciones?.sismo?.escaleras === true;
/** Lo que se dice de una escalera unida a los forjados que el sismo no cuenta. */
export const AVISO_SIN_SISMO = "va unida a los forjados y el sismo se calcula sin ella. Una escalera puede llevarse buena parte de la fuerza, sobre todo si es recta (NCSE-02, 4.2.4). Se puede tener en cuenta en Cargas, Sismo, o construirse con una junta que la deje deslizar en su llegada: entonces dígalo en su ficha y no participa";
/** Si la obra lleva sismo, calculado o puesto a mano. */
export const haySismo = (m: ModeloFisico): boolean => m.acciones?.sismo !== undefined || (Array.isArray(m.casos) && m.casos.some((c) => c?.accion?.tipo === "E"));

const niveles0 = (m: ModeloFisico, planta: string): number => cotasPlantas(m.plantas)[m.plantas.findIndex((p) => p.id === planta)] ?? 0;

/**
 * Lo que tiraría un tramo de su llegada, kN por caso y en horizontal, si los dos forjados sujetasen la
 * escalera (ES-c): los dos tramos trabajan entonces como una celosía que cuelga el rellano y medio tramo a cada
 * lado, el de arriba tirando y el de abajo apretando (en C, el primero y el último, con todo el de en medio). Se supone que el apoyo del rellano no ayuda: es una cota,
 * por encima de la malla en todas las formas (`validacion/es/formas.ts`). 0 sin rellano o si éste apoya en
 * el quiebro, que ya sujeta los tramos.
 */
export function tiroSujeta(p: PisoEscalera): number[] {
  const e = p.escalera;
  if (!p.zRellanos.length || !e.rellano || (e.rellano.en === "arranque" && e.forma === "U")) return p.total.map(() => 0);
  const tramo = p.franjas[0]!.viga.trozos[0]!.q;
  const medios = (e.ancho * e.huella * (e.tabicas[0]! - 1 + e.tabicas[e.tabicas.length - 1]! - 1)) / 2;
  return p.total.map((x, k) => (x - tramo[k]! * medios) / 2 / (p.tabica / e.huella));
}

/** Los límites del DB SUA 1 (4.1 y 4.2; edición leída el 2026-12-25), en m. */
export const LIMITES_SUA = {
  general: { huella: 0.28, tabicaMin: 0.13, tabicaMax: 0.185, tabicaPublico: 0.175, regla: [0.54, 0.7] as const, tramoMax: 3.2, tramoPublico: 2.25, tabicasMin: 3, meseta: 1, ancho: 0.8 },
  restringida: { huella: 0.22, tabicaMax: 0.2, ancho: 0.8 },
} as const;

/** Lo que no cumplen del DB SUA las medidas de una escalera que sube `altos` (m), con sus peldaños en cada una: para la herramienta. */
export function avisosMedidas(e: Escalera, altos: readonly { alto: number; escalera: Escalera }[]): string[] {
  const pisos = altos.map(({ alto, escalera }) => ({ abajo: "", arriba: "", escalera, tabica: alto / escalera.tabicas.reduce((a, b) => a + b, 0) }));
  return avisosSUA(e, pisos, (codigo, mensaje) => ({ codigo, mensaje, severidad: "aviso", ids: [] }) as unknown as ProblemaEscalera).map((x) => `${x.mensaje.charAt(0).toUpperCase()}${x.mensaje.slice(1)}.`);
}

/** ES-g: lo que no cumple del DB SUA, como avisos. */
function avisosSUA(e: Escalera, pisos: readonly Pick<PisoEscalera, "abajo" | "arriba" | "tabica" | "escalera">[], mal: (codigo: string, mensaje: string, ids?: string[]) => ProblemaEscalera): ProblemaEscalera[] {
  const que = new Set<string>();
  const cm = (x: number) => `${cifra(100 * x, 1).replace(/,0$/, "")} cm`;
  const L = LIMITES_SUA.general;
  const T = 1e-6;
  if (e.ancho < 0.8 - T) que.add(`el ancho, de ${cm(e.ancho)}, no llega a 80 cm`);
  if (e.restringida) {
    const r = LIMITES_SUA.restringida;
    if (e.huella < r.huella - T) que.add(`la huella, de ${cm(e.huella)}, no llega a ${cm(r.huella)}`);
    for (const p of pisos) if (p.tabica > r.tabicaMax + T) que.add(`la tabica, de ${cm(p.tabica)}${p.abajo ? ` entre ${p.abajo} y ${p.arriba}` : ""}, pasa de ${cm(r.tabicaMax)}`);
  } else {
    if (e.huella < L.huella - T) que.add(`la huella, de ${cm(e.huella)}, no llega a ${cm(L.huella)}`);
    if (pisos.some((p) => p.escalera.tabicas.some((n) => n < L.tabicasMin))) que.add(`un tramo tiene menos de ${L.tabicasMin} peldaños`);
    const meseta = e.tabicas.length < 2 ? 0 : enEsquina(e.forma) ? e.ancho : Math.min(...pisos.map((p) => p.escalera.meseta ?? e.ancho));
    if (meseta && meseta < Math.max(L.meseta, e.forma === "recta" ? 0 : e.ancho) - T) que.add(`el rellano, de ${cm(meseta)}, es más corto que ${e.forma === "recta" || e.ancho < L.meseta ? "1 m" : "el ancho de la escalera"}`);
    for (const p of pisos) {
      const donde = p.abajo ? ` entre ${p.abajo} y ${p.arriba}` : "";
      if (p.tabica > L.tabicaMax + T) que.add(`la tabica, de ${cm(p.tabica)}${donde}, pasa de ${cm(L.tabicaMax)}`);
      if (p.tabica < L.tabicaMin - T) que.add(`la tabica, de ${cm(p.tabica)}${donde}, no llega a ${cm(L.tabicaMin)}`);
      const s = 2 * p.tabica + e.huella;
      if (s < L.regla[0] - T || s > L.regla[1] + T) que.add(`dos tabicas y una huella suman ${cm(s)}${donde}, fuera de 54 a 70 cm`);
      const h = Math.max(...p.escalera.tabicas) * p.tabica;
      if (h > L.tramoMax + T) que.add(`un tramo sube ${cifra(h)} m${donde}, más de ${cifra(L.tramoMax)}`);
    }
  }
  return que.size ? [mal("escalera/sua", `no cumple el DB SUA 1 (${e.restringida ? "4.1, uso restringido" : "4.2, uso general"}): ${[...que].join("; ")}`)] : [];
}


/** ¿Hay escaleras que resolver? */
const hay = (m: ModeloFisico): boolean => typeof m === "object" && m !== null && Array.isArray(m.escaleras) && m.escaleras.length > 0;

/**
 * El modelo sin escaleras y con lo que pasan al edificio como cargas suyas, al final de la lista; las que no
 * se pueden calcular se quedan para el validador. Sin escaleras, el mismo objeto.
 */
export function resolverEscaleras(m: ModeloFisico): { modelo: ModeloFisico; calculadas: EscaleraCalculada[]; origen: Map<string, string> } {
  const calculadas: EscaleraCalculada[] = [];
  const origen = new Map<string, string>();
  if (!hay(m)) return { modelo: m, calculadas, origen };
  try {
    const quedan: Escalera[] = [];
    const nuevas: CargaFisica[] = [];
    for (const e of [...m.escaleras!].sort((x, y) => (x.id < y.id ? -1 : 1))) {
      const r = calcularEscalera(m, e);
      if (!r.ok) {
        quedan.push(e);
        continue;
      }
      calculadas.push(r.valor);
      nuevas.push(...r.valor.cargas);
      for (const c of r.valor.cargas) origen.set(c.id, e.id);
    }
    const { escaleras: _, ...resto } = m;
    return { modelo: { ...resto, ...(quedan.length ? { escaleras: quedan } : {}), cargas: [...(m.cargas ?? []), ...nuevas] }, calculadas, origen };
  } catch {
    return { modelo: m, calculadas: [], origen: new Map() };
  }
}

/** Lo que el cálculo supone de las escaleras, para las hipótesis; null si no hay. */
export function hipotesisEscaleras(calculadas: readonly EscaleraCalculada[]): string | null {
  if (!calculadas.length) return null;
  const ligeras = calculadas.filter((x) => esLigera(x.escalera));
  const deLigeras = ligeras.length ? ` ${ligeras.map((x) => x.escalera.id).join(", ")} ${ligeras.length === 1 ? "es una escalera ligera (de madera o metálica): sólo carga" : "son escaleras ligeras (de madera o metálicas): sólo cargan"} el edificio, con el peso escrito, y ${ligeras.length === 1 ? "no se comprueba" : "no se comprueban"}.` : "";
  const una = calculadas.length === 1;
  return `${una ? "La escalera" : "Las escaleras"} ${calculadas.map((x) => x.escalera.id).join(", ")} no ${una ? "está" : "están"} en la malla: ${una ? "se calcula" : "se calculan"} aparte, como franjas de 1 m que apoyan sin empuje en los forjados y en su rellano, y sus reacciones pasan al edificio como cargas en los casos ${[...new Set(calculadas.flatMap((x) => x.casos))].join(", ")}. ${calculadas.some((x) => x.murete.some((w) => w.terreno)) ? "En el sismo, el peso de los rellanos que baja por un murete al terreno cuenta como masa en las plantas que une la escalera. " : ""}Frente a esas cargas no ${una ? "rigidiza" : "rigidizan"} el edificio.${deLigeras}`;
}
