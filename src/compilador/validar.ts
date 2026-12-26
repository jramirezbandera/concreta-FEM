/**
 * Paso 1 del compilador: esquema, referencias y cotas del modelo físico. Todo defecto es un
 * diagnóstico que nombra el objeto físico por su `id`; nada lanza, ni con datos basura (la
 * entrada puede venir de un fichero). Si hay errores, la compilación no sigue.
 */
import { defectoFamilia, type TipoAccion } from "../combinaciones/generador.ts";
import { PSI_NOMBRES, psiDe, type PsiNombrado } from "../combinaciones/psi.ts";
import type { MultiplicadoresLamina } from "../elementos/lamina.ts";
import { Diagnosticos } from "../motor/diagnosticos.ts";
import { CLASES_MADERA, esClaseMadera } from "../secciones/madera.ts";
import { cotasPlantas } from "./cotas.ts";
import { ejeBarraC, pasosPlanta, type EjeBarraC } from "./nudosBarras.ts";
import { plantasDeMadera } from "./diafragma.ts";
import { desnivelesVigas, forjadosDN, soportesVigas } from "./desniveles.ts";
import { cotaPlano, Inclinacion, planoDeLosa, TOL_COSTURA, TOL_EJE1_INCLINADA, type PlanoLosa } from "./inclinacion.ts";
import { cimentacionMuroNoValida, cimentacionNoValida, cimentacionVigaNoValida, erroresCimentacion, resolverCimentacion } from "./cimentacion.ts";
import { ladosAbacos, resolverAbacos } from "./abacos.ts";
import { problemaBorde, resolverBordes } from "./bordes.ts";
import { calcularEscalera, resolverEscaleras } from "./escaleras.ts";
import { cargasFaldon, geometriaFaldon, repartirFaldon, resolverFaldones } from "./faldones.ts";
import { defectoFabrica } from "../normas/cteFabrica.ts";
import { geometriaFachada, repartirFachada } from "./fachadas.ts";
import { erroresSegundoOrden } from "./segundoOrden.ts";
import { calcularSismo } from "./sismo.ts";
import { calcularViento, resolverViento } from "./viento.ts";
import { calcularImperfeccion, INCLINACION_MAXIMA, resolverImperfeccion } from "./imperfeccion.ts";
import { erroresEmplazamiento } from "./emplazamiento.ts";
import { erroresNieve } from "./nieve.ts";
import { conPuntoFijo, ejePilar, medidasForma, PUNTOS_FIJOS } from "./puntoFijo.ts";
import { huellaPilar } from "./geometria2d.ts";
import { FRACCION_MINIMA_BANDA, type ApoyoFisico, type ApoyoLineal, type Banda, type Barra, type CargaFisica, type CasoFisico, type Escalera, type Fachada, type Faldon, type Losa, type Material, type ModeloFisico, type Muro, type OpcionesResueltas, type PanoUnidireccional, type Pilar, type Planta, type Seccion, type Vec2, type Viga } from "./fisico.ts";
import { resolverViguetas, textoVigueta, viguetaNoValida } from "./vigueta.ts";
import { BOVEDILLAS, CASETONES, desglosePano, pesoReticular, textoOrigenPp } from "./pesoForjado.ts";
import { areaConSigno, areaInterseccionRegiones, defectoPoligono, distanciaABorde, distanciaEntreSegmentos, puntoEnPoligono, type Region } from "./poligonos.ts";
import { direccionEje1 } from "./losas.ts";
import { flexionUniforme, multiplicadoresAbacoUniforme, multiplicadoresReticular, volumenReticular } from "./reticular.ts";
import { admiteMaterial, defectoMaterial, piezaDeSeccion, TIPOS_MATERIAL, type PiezaConMaterial } from "./materialesPieza.ts";
import { compilarSeccion, materialElastico, type SeccionCompilada } from "./secciones.ts";

/** Una losa ya comprobada, con su material de lámina y su peso propio. */
export interface LosaCompilada {
  losa: Losa;
  region: Region;
  /** Material de las láminas (E en kN/m², ν, espesor en m); en un reticular, el de los ábacos. */
  material: { E: number; nu: number; t: number };
  /** Peso propio, kN/m² (H24, C2-g); en un reticular, el de la zona aligerada (C4-i). */
  pp: number;
  /** Peso específico del material, kN/m³. */
  gamma: number;
  /** Forjado reticular (C4): la zona aligerada y sus ábacos. */
  reticular?: ReticularCompilado;
  /** Fase LI: el plano de una losa inclinada. */
  plano?: PlanoLosa;
  /**
   * Fase LI2: una rampa, la losa inclinada que baja de su planta a la de debajo. Se malla en una capa
   * propia y se cose con las dos plantas por los lados de su contorno que están en sus cotas.
   */
  rampa?: true;
}

/** Un reticular ya comprobado (C4-h, C4-i). */
export interface ReticularCompilado {
  /** Multiplicadores de las láminas de la zona aligerada. */
  multiplicadores: MultiplicadoresLamina;
  /** ν de las láminas de la zona aligerada: 0 con los multiplicadores calculados, el del material con los dados. */
  nu: number;
  /** ¿Los ha dado el usuario? */
  dados: boolean;
  /** Rigidez «uniforme» (CY3): la de las láminas de los ábacos, que con «bruta» van macizos. */
  abaco?: { multiplicadores: MultiplicadoresLamina; nu: number };
  /** Peso propio de la zona aligerada y de los ábacos, kN/m². */
  ppAligerada: number;
  ppAbaco: number;
  /** Ábacos en orden canónico (por su vértice menor). */
  abacos: Vec2[][];
}

/** Un paño unidireccional ya comprobado (C4). */
export interface PanoCompilado {
  /** El paño, con su pp (el escrito o el de `pesoForjado.ts`). */
  pano: PanoUnidireccional & { pp: number };
  /** Cómo sale su pp, en una frase (`textoOrigenPp`), para las hipótesis. */
  origenPp: string;
  region: Region;
  /** Planta (índice). */
  k: number;
  seccion: SeccionCompilada;
  /** UN: su vigueta, en unas palabras, para las hipótesis («de hormigón de 25+5 con nervio de 12 cm», «de IPE160»). */
  textoVigueta: string;
  /** Dirección de las viguetas (unitaria, exacta en los múltiplos de 90°) y su normal (d girada 90°). */
  d: Vec2;
  n: Vec2;
  /** Fase LI5: el plano de un paño inclinado. */
  plano?: PlanoLosa;
}

/** Dirección de un ángulo en planta (grados desde +X): exacta en los múltiplos de 90°. */
export function direccionGrados(grados: number): Vec2 {
  const g = (((grados % 360) + 360) % 360) / 90;
  const ejes: Vec2[] = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ];
  if (Number.isInteger(g)) return ejes[g]!;
  return [Math.cos((grados * Math.PI) / 180), Math.sin((grados * Math.PI) / 180)];
}

/** Orden canónico de unos polígonos: por su vértice menor (x, y) y, si empatan, por sus vértices. */
export function ordenarPoligonos(ps: readonly (readonly Vec2[])[]): Vec2[][] {
  const menor = (p: readonly Vec2[]) => p.reduce((m, q) => (q[0] < m[0] || (q[0] === m[0] && q[1] < m[1]) ? q : m), p[0]!);
  const cmp = (a: readonly Vec2[], b: readonly Vec2[]) => {
    const [ma, mb] = [menor(a), menor(b)];
    if (ma[0] !== mb[0]) return ma[0] - mb[0];
    if (ma[1] !== mb[1]) return ma[1] - mb[1];
    const [sa, sb] = [JSON.stringify(a), JSON.stringify(b)];
    return sa < sb ? -1 : sa > sb ? 1 : 0;
  };
  return [...ps].sort(cmp).map((p) => p.map((q) => [q[0], q[1]] as Vec2));
}

/** Un muro ya comprobado (C3), con su material de lámina y la geometría de sus tramos. */
export interface MuroCompilado {
  muro: Muro;
  /** Material de las láminas (E en kN/m², ν, espesor en m). */
  material: { E: number; nu: number; t: number };
  /** Peso específico del material, kN/m³. */
  gamma: number;
  /** Plantas de la base y de la cabeza (índices, de arriba abajo: kh < kb). */
  kb: number;
  kh: number;
  /** Estación del primer punto de cada tramo y su longitud. */
  s0: number[];
  largo: number[];
  /** Huecos, con el tramo en el que caen. */
  huecos: { tramo: number; desde: number; hasta: number; z0: number; z1: number }[];
  /** Fase ZT2: con `cimentacion.seccion`, la sección de su zapata en cada tramo. */
  zapata?: SeccionCompilada[];
  /** Fase FA: de fábrica, así que entra en el cálculo como columnas sueltas (`fabrica.ts`). */
  fabrica?: true;
}

/** El modelo físico ya comprobado, con sus índices. Las listas de objetos van ordenadas por `id`. */
/** Extremo de una barra (fase BN): se coloca como un apoyo puntual. `id` es `<barra>@inicio` o `<barra>@fin`. */
export interface ExtremoC {
  id: string;
  barra: string;
  /** MD3: «paso», donde una barra que `descansa` cruza una viga, un muro o un pilar de la planta. */
  lado: "inicio" | "fin" | "paso";
  planta: string;
  x: number;
  y: number;
  nivel?: "planta" | "rampa";
  /** MD3: lo que el punto dibujado se separa de la cota de `planta`, a no más de ε_snap (un brazo rígido). */
  dz?: number;
  /** MD3: a media altura, m sobre la cota de `planta`: no es de ninguna planta. */
  aire?: number;
  /** MD3: en un paso, su distancia al inicio de la barra. */
  sigma?: number;
}

/** Id del extremo de una barra (fase BN). */
export const idExtremo = (barra: string, lado: "inicio" | "fin"): string => `${barra}@${lado}`;

export interface Contexto {
  op: OpcionesResueltas;
  plantas: readonly Planta[];
  /** Cota de cada planta (de arriba abajo); NaN si no se puede saber y nadie la usa. */
  cotas: readonly number[];
  planta: ReadonlyMap<string, number>;
  /** Planta más baja (la última de la lista). */
  plantaBaja: number;
  /** MD-k: las plantas de madera, sin diafragma rígido por defecto. */
  deMadera: ReadonlySet<string>;
  secciones: ReadonlyMap<string, SeccionCompilada>;
  pilares: readonly Pilar[];
  vigas: readonly Viga[];
  apoyos: readonly ApoyoFisico[];
  /** En el orden del modelo físico (es el de los resultados). */
  casos: readonly CasoFisico[];
  caso: ReadonlyMap<string, number>;
  cargas: readonly CargaFisica[];
  pilarDe: ReadonlyMap<string, Pilar>;
  vigaDe: ReadonlyMap<string, Viga>;
  /** Fase BN: barras entre dos niveles (por id). */
  barras: readonly Barra[];
  barraDe: ReadonlyMap<string, Barra>;
  /** Fase BN: los extremos de las barras, en el orden de `barras` (inicio y fin), como puntos de unión. */
  extremos: readonly ExtremoC[];
  /** MD3: el eje de cada barra, de su inicio a su fin, con sus `dz`. */
  ejesBarras: ReadonlyMap<string, EjeBarraC>;
  /** C2: losas (por id), apoyos lineales y bandas. */
  losas: readonly LosaCompilada[];
  losaDe: ReadonlyMap<string, LosaCompilada>;
  apoyosLineales: readonly ApoyoLineal[];
  bandas: readonly Banda[];
  /** C3: muros (por id). */
  muros: readonly MuroCompilado[];
  muroDe: ReadonlyMap<string, MuroCompilado>;
  /** C4: paños unidireccionales (por id). */
  panos: readonly PanoCompilado[];
  panoDe: ReadonlyMap<string, PanoCompilado>;
  /** Fase DN: el desnivel de las vigas que tocan un forjado con desnivel (DN-e); las demás, 0. */
  desnivelViga: ReadonlyMap<string, number>;
  /** Las vigas con el forjado apoyado encima (`desniveles.ts`). */
  vigasBajo: ReadonlySet<string>;
  /** Fase LI: las losas inclinadas y lo que sube cada punto; null si no hay ninguna. */
  inclinacion: Inclinacion | null;
}

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/**
 * Lo que está mal en un `relleno` (2026-11-05), o null: o un peso aparente ≥ 0 (kN/m³ de hueco, no más
 * que el hormigón macizo) o el peso de pieza y las piezas por m² (> 0), nunca las dos; y su procedencia.
 */
function rellenoNoValido(r: unknown): string | null {
  if (!esObjeto(r)) return "el relleno tiene que ser { pesoAparente } (kN/m³ de hueco) o { pesoPieza, piezasM2 } (kg y piezas por m²)";
  const aparente = r.pesoAparente !== undefined;
  const piezas = r.pesoPieza !== undefined || r.piezasM2 !== undefined;
  if (aparente === piezas) return aparente ? "el relleno es o un peso aparente (pesoAparente) o el de sus piezas (pesoPieza y piezasM2), no los dos: se contaría dos veces" : "el relleno necesita pesoAparente (kN/m³ de hueco) o pesoPieza y piezasM2";
  if (aparente && !(num(r.pesoAparente) && r.pesoAparente >= 0 && r.pesoAparente <= 30)) return "el peso aparente del relleno tiene que ser un número entre 0 y 30 kN/m³ (más que el hormigón macizo no puede pesar)";
  if (piezas && !(num(r.pesoPieza) && r.pesoPieza > 0 && num(r.piezasM2) && r.piezasM2 > 0)) return "el relleno por piezas necesita pesoPieza (kg) y piezasM2 (piezas por m²), los dos números > 0";
  return r.procedencia === undefined ? null : procedenciaNoValida(r.procedencia);
}

/** Lo que está mal en una `procedencia`, o null. */
function procedenciaNoValida(p: unknown): string | null {
  if (!esObjeto(p) || !["estimado", "fabricante", "usuario"].includes(p.origen as string)) return "la procedencia tiene que ser { origen: «estimado», «fabricante» o «usuario», fuente? }";
  if (p.fuente !== undefined && typeof p.fuente !== "string") return "la fuente de la procedencia tiene que ser un texto";
  return null;
}
const pos = (v: unknown): v is number => num(v) && v > 0;
const vec3 = (v: unknown): boolean => Array.isArray(v) && v.length === 3 && v.every(num);
const vec2 = (v: unknown): boolean => Array.isArray(v) && v.length === 2 && v.every(num);
const seis = (v: unknown): boolean => Array.isArray(v) && v.length === 6 && v.every((x) => typeof x === "boolean");
const porId = <T extends { id: string }>(a: T, b: T) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Qué falla en los modificadores de rigidez de las opciones, o null si están bien. */
function modificadoresNoValidos(m: unknown): string | null {
  if (!esObjeto(m)) return "no son un objeto";
  for (const [pieza, g] of Object.entries(m)) {
    if (g === undefined) continue;
    if (pieza !== "pilares" && pieza !== "vigas" && pieza !== "viguetas" && pieza !== "barras") return `pieza desconocida «${pieza}»`;
    if (!esObjeto(g)) return `${pieza} no es un objeto`;
    for (const [mat, mods] of Object.entries(g)) {
      if (mods === undefined) continue;
      if (!["todos", "hormigon", "acero", "madera", "general"].includes(mat)) return `material desconocido «${mat}» en ${pieza}`;
      if (!esObjeto(mods)) return `${pieza}.${mat} no es un objeto`;
      for (const [k, x] of Object.entries(mods)) {
        if (x === undefined) continue;
        if (!["A", "Avy", "Avz", "J", "Iy", "Iz"].includes(k)) return `propiedad desconocida «${k}» en ${pieza}.${mat}`;
        if (!(num(x) && x > 0 && x <= 100)) return `${pieza}.${mat}.${k} = ${String(x)}`;
      }
    }
  }
  return null;
}

/** Qué le falta a un polígono de la entrada (forma y simplicidad), o null. */
function poligonoNoValido(p: unknown): string | null {
  if (!Array.isArray(p) || !p.every(vec2)) return "tiene que ser una lista de pares [x, y] de números";
  const d = defectoPoligono(p as Vec2[], 1e-9);
  return d ? `no es un polígono simple: ${d}` : null;
}

/** Qué le falta a una polilínea de la entrada, o null. */
function polilineaNoValida(p: unknown): string | null {
  if (!Array.isArray(p) || p.length < 2 || !p.every(vec2)) return "los puntos tienen que ser una lista de al menos dos pares [x, y] de números";
  for (let k = 1; k < p.length; k++) {
    const [a, b] = [p[k - 1] as Vec2, p[k] as Vec2];
    if (!(Math.sqrt((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2) > 1e-9)) return `los puntos ${k} y ${k + 1} coinciden`;
  }
  return null;
}

/** ¿Se tocan o se cortan los lados de dos polígonos? */
function tocan(a: readonly Vec2[], b: readonly Vec2[]): boolean {
  for (let i = 0; i < a.length; i++)
    for (let j = 0; j < b.length; j++) if (distanciaEntreSegmentos(a[i]!, a[(i + 1) % a.length]!, b[j]!, b[(j + 1) % b.length]!) <= 1e-9) return true;
  return false;
}

const lados = (p: readonly Vec2[]) => p.map((a, i) => [a, p[(i + 1) % p.length]!] as const);

/** Distancia mínima entre los lados de dos polígonos. */
function distanciaPoligonos(a: readonly Vec2[], b: readonly Vec2[]): number {
  let d = Infinity;
  for (const [p, q] of lados(a)) for (const [r, s] of lados(b)) d = Math.min(d, distanciaEntreSegmentos(p, q, r, s));
  return d;
}

/** Largo de CD que corre a menos de `eps` de AB y se proyecta dentro de AB. */
function solapeParalelo(A: Vec2, B: Vec2, C: Vec2, D: Vec2, eps: number): number {
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
  const u: Vec2 = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
  const sigma = (P: Vec2) => (P[0] - A[0]) * u[0] + (P[1] - A[1]) * u[1];
  const normal = (P: Vec2) => u[0] * (P[1] - A[1]) - u[1] * (P[0] - A[0]);
  // t ∈ [0, 1] con lo ≤ f0 + t·(f1 − f0) ≤ hi
  const intervalo = (f0: number, f1: number, lo: number, hi: number): [number, number] => {
    const df = f1 - f0;
    if (Math.abs(df) < 1e-15) return f0 >= lo && f0 <= hi ? [0, 1] : [1, 0];
    const [t0, t1] = [(lo - f0) / df, (hi - f0) / df].sort((x, y) => x - y) as [number, number];
    return [Math.max(0, t0), Math.min(1, t1)];
  };
  const [a0, a1] = intervalo(sigma(C), sigma(D), 0, L);
  const [b0, b1] = intervalo(normal(C), normal(D), -eps, eps);
  const t0 = Math.max(a0, b0);
  const t1 = Math.min(a1, b1);
  return t1 > t0 ? (t1 - t0) * Math.hypot(D[0] - C[0], D[1] - C[1]) : 0;
}

/**
 * AU-2: dos lados no contiguos de un polígono que corren uno frente a otro a menos de `eps` a lo
 * largo de más de `eps` (una ranura o una lengüeta estrecha, que el arreglo cerraría), con su
 * distancia; o null. Un lado corto entre dos (un escalón) no cuenta: sus vecinos no se solapan.
 */
function ranura(p: readonly Vec2[], eps: number): { i: number; j: number; d: number } | null {
  const n = p.length;
  for (let i = 0; i < n; i++)
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const [A, B, C, D] = [p[i]!, p[(i + 1) % n]!, p[j]!, p[(j + 1) % n]!];
      const d = distanciaEntreSegmentos(A, B, C, D);
      if (d >= eps) continue;
      if (Math.max(solapeParalelo(A, B, C, D, eps), solapeParalelo(C, D, A, B, eps)) > eps) return { i, j, d };
    }
  return null;
}

const cm = (d: number) => `${(d * 100).toFixed(1)} cm`;

const LISTAS = ["plantas", "materiales", "secciones", "pilares", "vigas", "barras", "apoyos", "losas", "apoyosLineales", "bandas", "muros", "panos", "faldones", "fachadas", "escaleras", "casos", "cargas", "ejes"] as const;
const ACCIONES = ["emplazamiento", "viento", "sismo", "nieve", "segundoOrden"] as const;

/**
 * A2-61: la forma del modelo antes de resolverlo (ábacos, bordes, viento) y de validarlo: un objeto,
 * sus listas, listas de objetos, los contornos y huecos de losas y paños, listas de pares de números,
 * y las acciones, objetos. Sin esto, `compilar` llamado sin el esquema de la CLI (la integración en
 * Concreta) acababa en `compilador/error-interno` con un elemento null o una lista que no lo es.
 * Devuelve si la forma vale; los errores, en `diag`.
 */
export function formaValida(fisico: unknown, diag: Diagnosticos): boolean {
  if (!esObjeto(fisico)) {
    diag.error("fisico/no-valido", "El modelo físico no es un objeto.");
    return false;
  }
  const antes = diag.lista.length;
  const par = (p: unknown) => Array.isArray(p) && p.length === 2 && p.every(num);
  const poligono = (p: unknown) => Array.isArray(p) && p.every(par);
  for (const k of LISTAS) {
    const v = fisico[k];
    if (v === undefined && k !== "plantas" && k !== "materiales" && k !== "secciones" && k !== "casos") continue;
    // Con los mismos códigos y mensajes que la comprobación de las listas de `validar`
    if (!Array.isArray(v)) {
      diag.error("fisico/no-valido", `El modelo físico no tiene la lista «${k}».`);
      continue;
    }
    v.forEach((x, i) => {
      if (!esObjeto(x)) return diag.error("fisico/sin-id", `El elemento ${i + 1} de «${k}» no es un objeto con un id de texto no vacío.`);
      if (k !== "losas" && k !== "panos") return;
      const id = typeof x.id === "string" ? x.id : `${k}[${i}]`;
      if (!poligono(x.contorno)) diag.error("fisico/valor-no-valido", `${id}: el contorno tiene que ser una lista de puntos [x, y].`, [id]);
      if (x.huecos !== undefined && !(Array.isArray(x.huecos) && x.huecos.every(poligono))) diag.error("fisico/valor-no-valido", `${id}: los huecos tienen que ser listas de puntos [x, y].`, [id]);
    });
  }
  const a = fisico.acciones;
  if (a !== undefined) {
    if (!esObjeto(a)) diag.error("fisico/valor-no-valido", "acciones tiene que ser un objeto.");
    else for (const k of ACCIONES) if (a[k] !== undefined && !esObjeto(a[k])) diag.error("fisico/valor-no-valido", `acciones.${k} tiene que ser un objeto.`);
  }
  if (diag.lista.length === antes) lejosDelOrigen(fisico, diag);
  return diag.lista.length === antes;
}

/**
 * Coordenada en planta más lejana del origen que se admite (m). A2-15: las tolerancias del compilador
 * son absolutas (ε_geom = 1e-6 m), y con coordenadas de decenas de kilómetros el redondeo se las come.
 * Con el control sin pérdidas respecto al centro del modelo (`cargas.ts`), cuatro modelos dan la misma
 * malla hasta 10 km, y a 30 km uno da `malla/area` y otro otra malla; antes, desde 1,5 km, el control
 * fallaba con «Es un fallo del compilador». El límite es la mitad de lo medido. Un dibujo en UTM se trae
 * al origen (la app ya lo hace al importar un DXF).
 */
export const LEJOS_DEL_ORIGEN = 5000;

/** A2-15: error de modelo si algún punto en planta (pares [x, y] y objetos con x e y) pasa de LEJOS_DEL_ORIGEN. */
function lejosDelOrigen(fisico: Record<string, unknown>, diag: Diagnosticos): void {
  let peor: { d: number; id: string } | null = null;
  const ver = (x: unknown, y: unknown, id: string) => {
    if (!num(x) || !num(y)) return;
    const d = Math.max(Math.abs(x), Math.abs(y));
    if (d > LEJOS_DEL_ORIGEN && (!peor || d > peor.d)) peor = { d, id };
  };
  const recorrer = (v: unknown, id: string, prof: number): void => {
    if (prof > 6) return;
    if (Array.isArray(v)) {
      if (v.length === 2 && v.every(num)) return ver(v[0], v[1], id);
      for (const x of v) recorrer(x, id, prof + 1);
    } else if (esObjeto(v)) {
      ver(v.x, v.y, id);
      for (const [k, x] of Object.entries(v)) if (k !== "x" && k !== "y") recorrer(x, id, prof + 1);
    }
  };
  for (const k of LISTAS) {
    if (k === "plantas" || k === "materiales" || k === "secciones" || k === "casos") continue;
    const l = fisico[k];
    if (Array.isArray(l)) for (const [i, x] of l.entries()) recorrer(x, esObjeto(x) && typeof x.id === "string" ? x.id : `${k}[${i}]`, 0);
  }
  const p = peor as { d: number; id: string } | null;
  if (p)
    diag.error(
      "fisico/lejos-del-origen",
      `${p.id} está a ${(p.d / 1000).toFixed(1)} km del origen, y el compilador admite hasta ${LEJOS_DEL_ORIGEN / 1000} km en cada coordenada: sus tolerancias son absolutas (micras) y con coordenadas de kilómetros el redondeo las supera. Traslade el modelo cerca del origen (por ejemplo, restando a todas las coordenadas las de un pilar).`,
      [p.id],
    );
}

/** El modelo con los ábacos de los pilares (MA2) y las cargas de borde (MA4) resueltos, como lo valida y compila el compilador. */
export function fisicoResuelto(fisico: ModeloFisico, op: Pick<OpcionesResueltas, "tamanoMalla" | "epsGeom" | "epsSnap">): ModeloFisico {
  // VS1: los casos y las cargas del viento del programa, al final de las listas
  // IG: detrás, los casos de la imperfección geométrica global
  // LC-c: los pilares y muros sin base escrita que arrancan en una losa de cimentación, apoyados en ella
  // UN: la T de los forjados de vigueta de hormigón dados por sus medidas
  // ES: las escaleras, en las cargas que pasan al edificio
  return resolverCimentacion(resolverImperfeccion(resolverViento(resolverFaldones(resolverEscaleras(resolverBordes(resolverAbacos(resolverViguetas(fisico), op.tamanoMalla / 2, op.epsGeom).modelo, op.epsSnap).modelo).modelo).modelo).modelo).modelo, op.epsSnap);
}

export function validar(fisico: ModeloFisico, op: OpcionesResueltas, diag: Diagnosticos): Contexto | null {
  // A2-61: la forma, antes de resolver nada
  if (!formaValida(fisico, diag)) return null;
  // MA2 y MA4: los ábacos de los pilares y las cargas de borde, resueltos (idempotente: el compilador
  // ya los trae resueltos; las consultas, las bandas y los muros validan el modelo tal como se guarda)
  // LC: las bases escritas en una losa de cimentación se miran en el modelo tal como se escribió
  const crudo = fisico;
  fisico = fisicoResuelto(fisico, op);
  const f = fisico as unknown as Record<string, unknown>;
  // VS4: el emplazamiento común al viento y al sismo
  for (const e of erroresEmplazamiento(fisico)) diag.error(e.codigo, e.mensaje);
  for (const e of erroresNieve(fisico)) diag.error(e.codigo, e.mensaje);
  // VS1: si el viento sigue sin resolver, es que no se puede calcular; por qué
  if (fisico.acciones?.viento) for (const e of calcularViento(fisico)?.errores ?? []) diag.error(e.codigo, e.mensaje, e.ids);
  // VS2: las fracciones de masa del sismo que no se pueden saber
  if (fisico.acciones?.sismo !== undefined) for (const e of calcularSismo(fisico)?.errores ?? []) diag.error(e.codigo, e.mensaje, e.ids);
  // SO: el segundo orden global
  for (const e of erroresSegundoOrden(fisico.acciones?.segundoOrden)) diag.error(e.codigo, e.mensaje);
  // IG: la imperfección global (si sus casos no se han podido añadir, por qué)
  for (const e of calcularImperfeccion(fisico).errores) diag.error(e.codigo, e.mensaje, e.ids);
  if (!(num(op.epsGeom) && op.epsGeom > 0 && num(op.epsSnap) && op.epsSnap >= op.epsGeom && num(op.factorZonaRigida) && op.factorZonaRigida >= 0 && op.factorZonaRigida <= 1)) {
    diag.error("opciones/no-validas", "Las opciones no son válidas: hace falta 0 < ε_geom ≤ ε_snap y un factor de zona rígida en [0, 1].");
    return null;
  }
  if (!(num(op.factorZonaRigidaPilares) && op.factorZonaRigidaPilares >= 0 && op.factorZonaRigidaPilares <= 1)) {
    diag.error("opciones/no-validas", "El factor de zona rígida de los pilares tiene que estar entre 0 (de eje a eje) y 1 (hasta la cara del nudo).");
    return null;
  }
  if (op.planoForjado !== "superior" && op.planoForjado !== "medio") {
    diag.error("opciones/no-validas", "El plano de los nudos del forjado tiene que ser superior (su cara superior, por defecto) o medio (el plano medio de la losa).");
    return null;
  }
  if (!(num(op.empotramientoCabeza) && op.empotramientoCabeza >= 0 && op.empotramientoCabeza <= 1)) {
    diag.error("opciones/no-validas", "El coeficiente de empotramiento de la cabeza de los pilares tiene que estar entre 0 (articulado) y 1 (empotrado).");
    return null;
  }
  if (op.rigidezReticular !== "uniforme" && op.rigidezReticular !== "bruta") {
    diag.error("opciones/no-validas", "La rigidez del reticular tiene que ser uniforme (por defecto) o bruta (C4-h).");
    return null;
  }
  if (!(num(op.rigidezVigasPlanas) && op.rigidezVigasPlanas > 0 && op.rigidezVigasPlanas <= 1)) {
    diag.error("opciones/no-validas", "La flexión de las vigas planas en un reticular (RV-a) es un factor en (0, 1]: 1 no las rebaja.");
    return null;
  }
  if (op.unionLosaViga !== "cara" && op.unionLosaViga !== "eje") {
    diag.error("opciones/no-validas", "La unión de las losas con las vigas tiene que ser cara (por defecto) o eje (C2-c, C2-e).");
    return null;
  }
  if (!(num(op.tamanoMalla) && op.tamanoMalla >= 2 * op.epsSnap)) {
    diag.error("opciones/no-validas", `El tamaño de malla tiene que ser un número de al menos 2·ε_snap (${2 * op.epsSnap} m).`);
    return null;
  }
  if (op.mallaCimentacion !== undefined && !(num(op.mallaCimentacion) && op.mallaCimentacion >= 1 && op.mallaCimentacion <= 20)) {
    diag.error("opciones/no-validas", "La opción mallaCimentacion (n de h = l/n en las losas de cimentación) tiene que ser un número entre 1 y 20.");
    return null;
  }
  if (typeof op.rejilla !== "boolean") {
    diag.error("opciones/no-validas", "La opción rejilla tiene que ser true o false.");
    return null;
  }
  if (typeof op.torsionEquilibrio !== "boolean") {
    diag.error("opciones/no-validas", "La opción torsionEquilibrio tiene que ser true o false.");
    return null;
  }
  if (typeof op.franjas !== "boolean") {
    diag.error("opciones/no-validas", "La opción franjas tiene que ser true o false.");
    return null;
  }
  if (typeof op.refinoCaras !== "boolean") {
    diag.error("opciones/no-validas", "La opción refinoCaras tiene que ser true o false.");
    return null;
  }
  if (typeof op.refinoEsquinas !== "boolean") {
    diag.error("opciones/no-validas", "La opción refinoEsquinas tiene que ser true o false.");
    return null;
  }
  if (op.plantillaEsquina !== undefined) {
    const pe = op.plantillaEsquina as unknown;
    const entero = (x: unknown, max: number): boolean => Number.isInteger(x) && (x as number) >= 1 && (x as number) <= max;
    if (!(esObjeto(pe) && (pe.tipo === "tercios" || pe.tipo === "graduada") && entero(pe.niveles, 4) && (pe.nivelesSinPilar === undefined || entero(pe.nivelesSinPilar, pe.niveles as number)))) {
      diag.error("opciones/no-validas", "La opción plantillaEsquina tiene que ser { tipo: \"graduada\" o \"tercios\", niveles: un entero de 1 a 4, nivelesSinPilar (opcional): un entero de 1 a niveles }.");
      return null;
    }
  }
  if (op.jacobianoRefino !== undefined && !(num(op.jacobianoRefino) && op.jacobianoRefino > 0 && op.jacobianoRefino <= 2)) {
    diag.error("opciones/no-validas", "La opción jacobianoRefino tiene que ser un número en (0, 2].");
    return null;
  }
  if (typeof op.zonaRigidaBase !== "boolean") {
    diag.error("opciones/no-validas", "La opción zonaRigidaBase tiene que ser true o false.");
    return null;
  }
  if (typeof op.tirasBorde !== "boolean") {
    diag.error("opciones/no-validas", "La opción tirasBorde tiene que ser true o false.");
    return null;
  }
  if (!(num(op.anchoFranja) && op.anchoFranja >= 2 * op.epsSnap)) {
    diag.error("opciones/no-validas", `El ancho de las franjas tiene que ser un número de al menos 2·ε_snap (${2 * op.epsSnap} m).`);
    return null;
  }
  const malMod = modificadoresNoValidos(op.modificadores);
  if (malMod) {
    diag.error(
      "opciones/no-validas",
      `Los modificadores de rigidez no son válidos (${malMod}): van por pilares, vigas, viguetas y barras, para todos o por material (hormigon, acero, madera, general), y cada uno de A, Avy, Avz, J, Iy o Iz tiene que estar en (0, 100] (uno mayor es una penalización, E6-1).`,
    );
    return null;
  }
  const lista = (clave: string, obligatoria: boolean): Record<string, unknown>[] => {
    const v = f[clave];
    if (v === undefined && !obligatoria) return [];
    if (!Array.isArray(v)) {
      diag.error("fisico/no-valido", `El modelo físico no tiene la lista «${clave}».`);
      return [];
    }
    const r: Record<string, unknown>[] = [];
    v.forEach((x, i) => {
      if (esObjeto(x) && typeof x.id === "string" && x.id !== "") r.push(x);
      else diag.error("fisico/sin-id", `El elemento ${i + 1} de «${clave}» no es un objeto con un id de texto no vacío.`);
    });
    return r;
  };
  const plantas = lista("plantas", true) as unknown as Planta[];
  const materiales = lista("materiales", true) as unknown as Material[];
  const secciones = lista("secciones", true) as unknown as Seccion[];
  const pilares = (lista("pilares", false) as unknown as Pilar[]).sort(porId);
  const vigas = (lista("vigas", false) as unknown as Viga[]).sort(porId);
  const barras = (lista("barras", false) as unknown as Barra[]).sort(porId);
  const apoyos = (lista("apoyos", false) as unknown as ApoyoFisico[]).sort(porId);
  const casos = lista("casos", true) as unknown as CasoFisico[];
  const cargas = (lista("cargas", false) as unknown as CargaFisica[]).sort(porId);
  const losas = (lista("losas", false) as unknown as Losa[]).sort(porId);
  const apoyosLineales = (lista("apoyosLineales", false) as unknown as ApoyoLineal[]).sort(porId);
  const bandas = (lista("bandas", false) as unknown as Banda[]).sort(porId);
  const muros = (lista("muros", false) as unknown as Muro[]).sort(porId);
  const panos = (lista("panos", false) as unknown as PanoUnidireccional[]).sort(porId);
  const faldones = (lista("faldones", false) as unknown as Faldon[]).sort(porId);
  const fachadas = (lista("fachadas", false) as unknown as Fachada[]).sort(porId);
  const escaleras = (lista("escaleras", false) as unknown as Escalera[]).sort(porId);
  if (diag.hayErrores) return null;

  // Ids únicos en todo el modelo
  const vistos = new Map<string, string>();
  for (const [clave, objs] of [
    ["plantas", plantas],
    ["materiales", materiales],
    ["secciones", secciones],
    ["pilares", pilares],
    ["vigas", vigas],
    ["barras", barras],
    ["apoyos", apoyos],
    ["casos", casos],
    ["cargas", cargas],
    ["losas", losas],
    ["apoyosLineales", apoyosLineales],
    ["bandas", bandas],
    ["muros", muros],
    ["panos", panos],
    ["faldones", faldones],
    ["fachadas", fachadas],
    ["escaleras", escaleras],
  ] as const) {
    for (const o of objs) {
      const antes = vistos.get(o.id);
      if (antes) diag.error("fisico/id-duplicado", `El id «${o.id}» está repetido (en ${antes} y en ${clave}): los ids tienen que ser únicos en todo el modelo.`, [o.id]);
      else vistos.set(o.id, clave);
    }
  }
  if (plantas.length === 0) diag.error("fisico/sin-plantas", "El modelo no tiene plantas.");
  if (casos.length === 0) diag.error("fisico/sin-casos", "El modelo no tiene casos de carga.");
  if (diag.hayErrores) return null;

  const mal = (id: string, que: string) => diag.error("fisico/valor-no-valido", `${id}: ${que}.`, [id]);

  // Plantas
  const planta = new Map<string, number>();
  plantas.forEach((p, i) => {
    planta.set(p.id, i);
    if (p.tipo !== undefined && p.tipo !== "cubierta" && p.tipo !== "planta" && p.tipo !== "sotano" && p.tipo !== "escalon") mal(p.id, "el tipo de planta tiene que ser cubierta, planta, sotano o escalon");
    if (p.altura !== null && !(num(p.altura) && p.altura >= 0)) mal(p.id, "la altura tiene que ser un número ≥ 0 (o null si falta)");
    if (p.diafragma !== undefined && p.diafragma !== "rigido" && p.diafragma !== "ninguno") mal(p.id, "el diafragma tiene que ser rigido o ninguno");
  });

  // Materiales
  const material = new Map<string, Material>();
  /** El error de una pieza que no puede ser de ese material (el de un tipo que no existe ya está dicho). */
  const materialPieza = (id: string, pieza: PiezaConMaterial, m: Material) => {
    const defecto = TIPOS_MATERIAL.includes(m.tipo) ? defectoMaterial(pieza, m.tipo) : null;
    if (defecto) mal(id, defecto);
  };
  for (const m of materiales) {
    material.set(m.id, m);
    const r = m as unknown as Record<string, unknown>;
    if (m.tipo === "hormigon") {
      if (!pos(r.fck)) mal(m.id, "fck tiene que ser un número > 0 (MPa)");
      if (r.nu !== undefined && !(num(r.nu) && (r.nu as number) > -1 && (r.nu as number) < 0.5)) mal(m.id, "ν tiene que estar en (−1, 0,5)");
      if (r.peso !== undefined && !(num(r.peso) && (r.peso as number) >= 0)) mal(m.id, "el peso específico tiene que ser ≥ 0");
    } else if (m.tipo === "acero") {
      if (r.E !== undefined && !pos(r.E)) mal(m.id, "E tiene que ser un número > 0 (MPa)");
      if (r.peso !== undefined && !(num(r.peso) && (r.peso as number) >= 0)) mal(m.id, "el peso específico tiene que ser ≥ 0");
    } else if (m.tipo === "madera") {
      if (!esClaseMadera(r.clase)) mal(m.id, `la clase de la madera tiene que ser una de ${Object.keys(CLASES_MADERA).join(", ")}`);
      if (r.peso !== undefined && !(num(r.peso) && (r.peso as number) >= 0)) mal(m.id, "el peso específico tiene que ser ≥ 0");
    } else if (m.tipo === "general") {
      if (!pos(r.E) || !pos(r.G)) mal(m.id, "E y G tienen que ser números > 0 (kN/m²)");
      if (!(num(r.peso) && (r.peso as number) >= 0)) mal(m.id, "el peso específico tiene que ser un número ≥ 0 (kN/m³)");
    } else if (m.tipo === "fabrica") {
      const defecto = defectoFabrica(r);
      if (defecto) mal(m.id, defecto);
      if (r.peso !== undefined && !(num(r.peso) && (r.peso as number) >= 0)) mal(m.id, "el peso específico tiene que ser ≥ 0");
    } else mal((m as { id: string }).id, "el tipo de material tiene que ser hormigon, acero, madera, fabrica o general");
  }

  // Secciones
  const seccionFisica = new Map<string, Seccion>();
  for (const s of secciones) {
    seccionFisica.set(s.id, s);
    const r = s as unknown as Record<string, unknown>;
    if (typeof r.material !== "string" || !material.has(r.material)) diag.error("fisico/referencia", `${s.id}: el material «${String(r.material)}» no existe.`, [s.id]);
    else materialPieza(s.id, piezaDeSeccion(s.forma), material.get(r.material)!);
    switch (s.forma) {
      case "rectangular":
        if (!pos(r.b) || !pos(r.h)) mal(s.id, "b y h tienen que ser números > 0 (m)");
        break;
      case "circular":
        if (!pos(r.D)) mal(s.id, "D tiene que ser un número > 0 (m)");
        break;
      case "I": {
        const p = r.perfil as Record<string, unknown> | undefined;
        if (!esObjeto(p) || !["A", "Iy", "Iz", "It", "h", "b", "tf", "tw"].every((k) => pos(p[k]))) mal(s.id, "el perfil necesita A, Iy, Iz, It, h, b, tf y tw > 0 (cm², cm⁴ y mm)");
        break;
      }
      case "perfil": {
        const p = r.perfil as Record<string, unknown> | undefined;
        if (!["UPN", "2UPN", "SHS", "RHS", "CHS", "L"].includes(r.serie as string)) mal(s.id, "la serie del perfil tiene que ser UPN, 2UPN, SHS, RHS, CHS o L");
        if (!esObjeto(p) || !["A", "Iy", "Iz", "It", "h", "b", "tf", "tw"].every((k) => pos(p[k]))) mal(s.id, "el perfil necesita A, Iy, Iz, It, h, b, tf y tw > 0 (cm², cm⁴ y mm)");
        else if (!(2 * (p.tf as number) < (p.h as number) && 2 * (p.tw as number) < (p.b as number)) && r.serie !== "L") mal(s.id, "los espesores del perfil no caben en su canto y su ancho");
        else if (r.serie === "L" && !((p.tf as number) < (p.h as number) && (p.tw as number) < (p.b as number))) mal(s.id, "el espesor del angular no cabe en su lado");
        break;
      }
      case "T":
        if (![r.bf, r.hf, r.bw, r.h].every(pos)) mal(s.id, "bf, hf, bw y h tienen que ser números > 0 (m)");
        else if (!((r.hf as number) < (r.h as number) && (r.bw as number) <= (r.bf as number))) mal(s.id, "la T necesita hf < h y bw ≤ bf");
        break;
      case "general":
        if (![r.A, r.Iy, r.Iz, r.J].every(pos)) mal(s.id, "A, Iy, Iz y J tienen que ser números > 0");
        for (const k of ["Avy", "Avz", "b", "h"]) if (r[k] !== undefined && !pos(r[k])) mal(s.id, `${k} tiene que ser un número > 0`);
        break;
      default:
        mal((s as { id: string }).id, "la forma tiene que ser rectangular, circular, I, perfil, T o general");
    }
  }
  const usaSeccion = (id: string, s: unknown) => {
    if (typeof s !== "string" || !seccionFisica.has(s)) diag.error("fisico/referencia", `${id}: la sección «${String(s)}» no existe.`, [id]);
  };
  const usaPlanta = (id: string, p: unknown, que = "la planta") => {
    if (typeof p !== "string" || !planta.has(p)) {
      diag.error("fisico/referencia", `${id}: ${que} «${String(p)}» no existe.`, [id]);
      return false;
    }
    return true;
  };
  const liberaciones = (id: string, l: unknown, claves: readonly string[]) => {
    if (l === undefined) return;
    if (!esObjeto(l) || Object.keys(l).some((k) => !claves.includes(k)) || claves.some((k) => l[k] !== undefined && !seis(l[k])))
      mal(id, `las liberaciones tienen que ser { ${claves.join(", ")} } con 6 booleanos cada una ([N, Vy, Vz, T, My, Mz])`);
  };

  // Pilares
  for (const p of pilares) {
    if (!num(p.x) || !num(p.y)) mal(p.id, "x e y tienen que ser números (m)");
    if (p.cambioSeccion !== undefined && p.cambioSeccion !== "rampa" && p.cambioSeccion !== "planta") mal(p.id, "cambioSeccion tiene que ser rampa o planta");
    if (p.nivelCabeza !== undefined && p.nivelCabeza !== "rampa" && p.nivelCabeza !== "planta") mal(p.id, "nivelCabeza tiene que ser rampa o planta");
    const okD = usaPlanta(p.id, p.desde, "la planta de arranque");
    const okH = usaPlanta(p.id, p.hasta, "la planta de cabeza");
    if (okD && okH && !(planta.get(p.desde)! > planta.get(p.hasta)!)) mal(p.id, "la planta de arranque tiene que estar por debajo de la de cabeza");
    usaSeccion(p.id, p.seccion);
    if (p.tramos !== undefined) {
      if (!Array.isArray(p.tramos)) mal(p.id, "los tramos tienen que ser una lista de { planta, seccion }");
      else {
        const vistas = new Set<string>();
        for (const t of p.tramos) {
          if (!esObjeto(t)) {
            mal(p.id, "cada tramo tiene que ser { planta, seccion }");
            continue;
          }
          usaSeccion(p.id, t.seccion);
          if (!usaPlanta(p.id, t.planta, "la planta del tramo")) continue;
          const k = planta.get(t.planta as string)!;
          if (okD && okH && !(k >= planta.get(p.hasta)! && k < planta.get(p.desde)!)) mal(p.id, `el tramo con cabeza en ${String(t.planta)} no está entre su arranque y su cabeza`);
          if (vistas.has(t.planta as string)) mal(p.id, `el tramo con cabeza en ${String(t.planta)} está repetido`);
          vistas.add(t.planta as string);
        }
      }
    }
    if (p.giro !== undefined && !num(p.giro)) mal(p.id, "el giro tiene que ser un número (grados)");
    // PF: el punto fijo, y las medidas de la huella para situar el eje de cada tramo
    if (p.fijo !== undefined) {
      if (!(PUNTOS_FIJOS as readonly unknown[]).includes(p.fijo)) mal(p.id, `el punto fijo tiene que ser ${PUNTOS_FIJOS.join(", ")}`);
      else if (p.fijo !== "centro") {
        const ids = [p.seccion, ...(Array.isArray(p.tramos) ? p.tramos.filter(esObjeto).map((t) => t.seccion) : [])];
        for (const id of new Set(ids)) {
          const sf = typeof id === "string" ? seccionFisica.get(id) : undefined;
          if (sf?.forma === "general" && (sf.b === undefined || sf.h === undefined)) mal(p.id, `con el punto fijo ${p.fijo}, la sección ${id} necesita b y h`);
        }
      }
    }
    if (p.base !== undefined && p.base !== "empotrado" && p.base !== "articulado" && p.base !== "ninguno") mal(p.id, "la base tiene que ser empotrado, articulado o ninguno");
    liberaciones(p.id, p.liberaciones, ["base", "cabeza"]);
    const e = p.empotramiento as unknown;
    if (e !== undefined && (!esObjeto(e) || Object.keys(e).some((k) => k !== "base" && k !== "cabeza") || ["base", "cabeza"].some((k) => e[k] !== undefined && !(num(e[k]) && (e[k] as number) >= 0 && (e[k] as number) <= 1))))
      mal(p.id, "el empotramiento tiene que ser { base, cabeza } con coeficientes entre 0 (articulado) y 1 (empotrado)");
  }

  // Vigas
  for (const v of vigas) {
    usaPlanta(v.id, v.planta);
    usaSeccion(v.id, v.seccion);
    liberaciones(v.id, v.liberaciones, ["inicio", "fin"]);
    if (v.insercion !== undefined && v.insercion !== "plano" && v.insercion !== "superior") mal(v.id, "la inserción tiene que ser plano o superior");
    if (v.posicion !== undefined && v.posicion !== "descolgada" && v.posicion !== "peraltada" && v.posicion !== "bajo-forjado") mal(v.id, "la posición tiene que ser descolgada, peraltada o bajo-forjado");
    if (v.posicion === "bajo-forjado") {
      const sp = typeof v.seccion === "string" ? seccionFisica.get(v.seccion) : undefined;
      if (sp && material.get(sp.material)?.tipo === "hormigon") mal(v.id, "una viga de hormigón no va bajo el forjado: se hormigona con él (descolgada o peraltada)");
    }
    if (v.posicion === "peraltada") {
      const sp = typeof v.seccion === "string" ? seccionFisica.get(v.seccion) : undefined;
      if (sp && (sp.forma !== "rectangular" || material.get(sp.material)?.tipo !== "hormigon")) mal(v.id, "una viga peraltada tiene que ser de sección rectangular de hormigón");
    }
    if (v.nivel !== undefined && v.nivel !== "planta" && v.nivel !== "rampa") mal(v.id, "el nivel tiene que ser planta o rampa");
    // Fase ZT: la viga sobre el terreno
    const sv = typeof v.seccion === "string" ? seccionFisica.get(v.seccion) : undefined;
    const ev = cimentacionVigaNoValida(v, sv, sv ? material.get(sv.material) : undefined);
    if (ev) mal(v.id, ev);
    if (!Array.isArray(v.puntos) || v.puntos.length < 2 || !v.puntos.every(vec2)) {
      mal(v.id, "los puntos tienen que ser una lista de al menos dos pares [x, y] de números");
      continue;
    }
    for (let k = 1; k < v.puntos.length; k++) {
      const [a, b] = [v.puntos[k - 1]!, v.puntos[k]!];
      if (!(Math.sqrt((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2) > op.epsGeom)) {
        mal(v.id, `los puntos ${k} y ${k + 1} coinciden`);
        break;
      }
      if (k >= 2) {
        const c = v.puntos[k - 2]!;
        const u = [a[0] - c[0], a[1] - c[1]];
        const w = [b[0] - a[0], b[1] - a[1]];
        const cruz = u[0]! * w[1]! - u[1]! * w[0]!;
        const prod = u[0]! * w[0]! + u[1]! * w[1]!;
        if (prod < 0 && Math.abs(cruz) <= 1e-9 * Math.abs(prod)) {
          mal(v.id, `la polilínea vuelve sobre sí misma en el punto ${k}`);
          break;
        }
      }
    }
  }

  // Barras (fase BN): de planta a planta o, con dz, a media altura (MD3)
  for (const b of barras) {
    usaSeccion(b.id, b.seccion);
    liberaciones(b.id, b.liberaciones, ["inicio", "fin"]);
    if (b.giro !== undefined && !num(b.giro)) mal(b.id, "el giro tiene que ser un número (grados)");
    if (b.soloTraccion !== undefined && typeof b.soloTraccion !== "boolean") mal(b.id, "soloTraccion tiene que ser true o false");
    if (b.descansa !== undefined && typeof b.descansa !== "boolean") mal(b.id, "descansa tiene que ser true o false");
    let bien = true;
    for (const [lado, x] of [["el inicio", b.inicio], ["el fin", b.fin]] as const) {
      if (!esObjeto(x)) {
        mal(b.id, `${lado} tiene que ser { planta, x, y }`);
        bien = false;
        continue;
      }
      if (!usaPlanta(b.id, x.planta, `la planta de ${lado}`)) bien = false;
      if (!num(x.x) || !num(x.y)) {
        mal(b.id, `x e y de ${lado} tienen que ser números (m)`);
        bien = false;
      }
      if (x.nivel !== undefined && x.nivel !== "planta" && x.nivel !== "rampa") {
        mal(b.id, `nivel de ${lado} tiene que ser planta o rampa`);
        bien = false;
      }
      if (x.dz !== undefined && !num(x.dz)) {
        mal(b.id, `dz de ${lado} tiene que ser un número (m)`);
        bien = false;
      }
    }
    if (bien && b.inicio.planta === b.fin.planta && !(Math.hypot(b.fin.x - b.inicio.x, b.fin.y - b.inicio.y, (b.fin.dz ?? 0) - (b.inicio.dz ?? 0)) > op.epsGeom))
      diag.error("barra/longitud-nula", `Los dos extremos de la barra ${b.id} están en el mismo punto.`, [b.id]);
  }

  // Apoyos
  for (const a of apoyos) {
    usaPlanta(a.id, a.planta);
    if (!num(a.x) || !num(a.y)) mal(a.id, "x e y tienen que ser números (m)");
    if (!seis(a.coartados) || !a.coartados.some(Boolean)) mal(a.id, "coartados tienen que ser 6 booleanos, con alguno verdadero");
  }

  // Casos y cargas
  const caso = new Map<string, number>();
  casos.forEach((c, i) => caso.set(c.id, i));
  // A2-62: un pesoPropio que no es un booleano («sí», 1) quitaba el peso propio sin decir nada
  for (const c of casos) if (c.pesoPropio !== undefined && typeof c.pesoPropio !== "boolean") mal(c.id, "pesoPropio tiene que ser true o false");
  const conPeso = casos.filter((c) => c.pesoPropio === true);
  if (conPeso.length > 1)
    diag.error(
      "caso/peso-propio-repetido",
      `Hay ${conPeso.length} casos con el peso propio (${conPeso.map((c) => c.id).join(", ")}); como mucho, uno.`,
      conPeso.map((c) => c.id),
    );
  validarAcciones(casos, caso, mal);
  psiConNumeros(casos, diag);
  // IG: una nocional con su inclinación no lleva cargas (las pone el programa) ni el peso propio
  const inclinados = new Set(casos.filter((c) => (c as unknown as { accion?: { inclinacion?: unknown } }).accion?.inclinacion !== undefined).map((c) => c.id));
  for (const c of casos) if (inclinados.has(c.id) && c.pesoPropio === true) mal(c.id, "un caso de la imperfección (con su inclinación) no puede llevar el peso propio");
  for (const c of cargas) if (inclinados.has(c.caso)) mal(c.id, `el caso ${c.caso} es de la imperfección global (lleva su inclinación): sus cargas las pone el programa y no admite otras`);
  const pilarDe = new Map(pilares.map((p) => [p.id, p] as const));
  const vigaDe = new Map(vigas.map((v) => [v.id, v] as const));
  const barraDe = new Map(barras.map((b) => [b.id, b] as const));
  // VC: los faldones, con sus piezas y su reparto
  for (const x of faldones) {
    const g = geometriaFaldon(fisico, x);
    const r = g.ok ? repartirFaldon(g.valor) : g;
    if (!r.ok) diag.error(r.problema.codigo, r.problema.mensaje, r.problema.ids);
    else for (const a of r.avisos) diag.aviso(a.codigo, a.mensaje, a.ids);
  }
  for (const x of fachadas) {
    const g = geometriaFachada(fisico, x);
    const r = g.ok ? repartirFachada(g.valor) : g;
    if (!r.ok) diag.error(r.problema.codigo, r.problema.mensaje, r.problema.ids);
  }
  // ES: las que se pueden calcular llegan en sus cargas (`resolverEscaleras`); éstas, no: por qué
  for (const e of escaleras) {
    const r = calcularEscalera(fisico, e);
    if (!r.ok) for (const p of r.problemas) diag.error(p.codigo, p.mensaje, p.ids);
  }
  for (const c of cargas) {
    const r = c as unknown as Record<string, unknown>;
    if (typeof r.caso !== "string" || !caso.has(r.caso)) diag.error("fisico/referencia", `${c.id}: el caso «${String(r.caso)}» no existe.`, [c.id]);
    if (c.tipo === "puntual") {
      usaPlanta(c.id, c.planta);
      if (!num(c.x) || !num(c.y)) mal(c.id, "x e y tienen que ser números (m)");
      if ((c.F !== undefined && !vec3(c.F)) || (c.M !== undefined && !vec3(c.M)) || (c.F === undefined && c.M === undefined)) mal(c.id, "la carga puntual necesita F o M, vectores de 3 números");
    } else if (c.tipo === "viga" || c.tipo === "pilar" || c.tipo === "barra") {
      const destino = c.tipo === "viga" ? r.viga : c.tipo === "pilar" ? r.pilar : r.barra;
      const que = c.tipo === "viga" ? "la viga" : c.tipo === "pilar" ? "el pilar" : "la barra";
      if (typeof destino !== "string" || !(c.tipo === "viga" ? vigaDe : c.tipo === "pilar" ? pilarDe : barraDe).has(destino)) diag.error("fisico/referencia", `${c.id}: ${que} «${String(destino)}» no existe.`, [c.id]);
      if (c.ejes !== "global" && c.ejes !== "local") mal(c.id, "los ejes tienen que ser global o local");
      if (!vec3(c.q) || (c.qb !== undefined && !vec3(c.qb))) mal(c.id, "q (y qb) tienen que ser vectores de 3 números (kN/m)");
      if ((c.desde !== undefined && !num(c.desde)) || (c.hasta !== undefined && !num(c.hasta))) mal(c.id, "desde y hasta tienen que ser números (m)");
      else if (c.desde !== undefined && c.hasta !== undefined && !(c.hasta > c.desde)) mal(c.id, "hasta tiene que ser mayor que desde");
    } else if (c.tipo === "superficie" && c.faldon !== undefined) {
      // VC: las que se pueden repartir llegan en sus barras (`resolverFaldones`); ésta no. Si es por el faldón, ya está dicho
      const x = cargasFaldon(fisico, c);
      if (!x.ok && x.problema.ids[0] === c.id) diag.error(x.problema.codigo, x.problema.mensaje, x.problema.ids);
    } else if (c.tipo === "superficie") {
      usaPlanta(c.id, c.planta);
      if (!vec3(c.q)) mal(c.id, "q tiene que ser un vector de 3 números (kN/m²)");
      if (c.medida !== undefined && c.medida !== "real" && c.medida !== "proyeccion") mal(c.id, "la medida tiene que ser real o proyeccion");
      if (c.losa === undefined && c.pano === undefined && c.zona === undefined) mal(c.id, "la carga de superficie necesita una losa, un paño, un faldón o una zona (o la losa o el paño con una zona)");
      if (c.losa !== undefined && c.pano !== undefined) mal(c.id, "la carga de superficie va sobre una losa o sobre un paño, no sobre los dos");
      if (c.losa !== undefined) {
        const l = losas.find((x) => x.id === c.losa);
        if (!l) diag.error("fisico/referencia", `${c.id}: la losa «${String(c.losa)}» no existe.`, [c.id]);
        else if (l.planta !== c.planta) mal(c.id, `la losa ${l.id} no está en la planta ${String(c.planta)}`);
      }
      if (c.pano !== undefined) {
        const p = panos.find((x) => x.id === c.pano);
        if (!p) diag.error("fisico/referencia", `${c.id}: el paño «${String(c.pano)}» no existe.`, [c.id]);
        else if (p.planta !== c.planta) mal(c.id, `el paño ${p.id} no está en la planta ${String(c.planta)}`);
      }
      if (c.zona !== undefined) {
        const d = poligonoNoValido(c.zona);
        if (d) mal(c.id, `la zona ${d}`);
      }
    } else if (c.tipo === "lineal") {
      usaPlanta(c.id, c.planta);
      if (!vec3(c.q)) mal(c.id, "q tiene que ser un vector de 3 números (kN/m)");
      const d = polilineaNoValida(c.puntos);
      if (d) mal(c.id, d);
    } else if (c.tipo === "empuje") {
      if (typeof r.muro !== "string" || !muros.some((m) => m.id === r.muro)) diag.error("fisico/referencia", `${c.id}: el muro «${String(r.muro)}» no existe.`, [c.id]);
      if (material.get(muros.find((m) => m.id === r.muro)?.material ?? "")?.tipo === "fabrica") mal(c.id, `el muro ${String(r.muro)} es de fábrica, y el programa no cuenta con ella para cargas horizontales: un muro que contiene tierras tiene que ser de hormigón`);
      if (c.lado !== "izquierdo" && c.lado !== "derecho") mal(c.id, "el lado tiene que ser izquierdo o derecho");
      if (![c.z0, c.z1, c.p0, c.p1].every(num)) mal(c.id, "z0, z1, p0 y p1 tienen que ser números (m y kN/m²)");
      else if (!(c.z1 > c.z0)) mal(c.id, "z1 tiene que ser mayor que z0");
    } else if (c.tipo === "borde") {
      // MA4: las que se pueden resolver llegan como lineales (`resolverBordes`); ésta no
      const p = problemaBorde(fisico, c);
      if (p?.startsWith("no hay ninguna losa") || p?.startsWith("excepto: no hay")) diag.error("fisico/referencia", `${c.id}: ${p}.`, [c.id]);
      else mal(c.id, p ?? "la carga de borde se queda sin ningún tramo: sus excepciones cubren todo el borde");
    } else mal((c as { id: string }).id, "el tipo de carga tiene que ser puntual, viga, pilar, barra, superficie, lineal, borde o empuje");
  }

  // Losas, apoyos lineales y bandas (C2)
  const losasC: LosaCompilada[] = [];
  for (const l of losas) {
    usaPlanta(l.id, l.planta);
    if (!pos(l.espesor)) mal(l.id, "el espesor tiene que ser un número > 0 (m)");
    if (l.desnivel !== undefined && !num(l.desnivel)) mal(l.id, "el desnivel tiene que ser un número (m; negativo, más bajo que la cota de la planta)");
    if (l.plano !== undefined) {
      // Fase LI: el plano se calcula con las cotas, más abajo; aquí, lo que no puede llevar
      if (l.desnivel !== undefined && l.desnivel !== 0) mal(l.id, "una losa con plano no lleva desnivel: la cota va en los puntos del plano");
      if (l.cimentacion !== undefined) mal(l.id, "una losa de cimentación no puede ser inclinada");
      if (Array.isArray(l.plano)) for (const q of l.plano) if (typeof q?.planta === "string") usaPlanta(l.id, q.planta);
    }
    if (l.pp !== undefined && !(num(l.pp) && l.pp >= 0)) mal(l.id, "el peso propio pp tiene que ser un número ≥ 0 (kN/m²)");
    // A2-33: un pp de 0 escrito deja la losa sin peso propio
    else if (l.pp === 0) diag.aviso("forjado/pp-nulo", `${l.id}: tiene escrito pp = 0, así que no pesa. Si su peso va en otra carga, está bien; si no, quite pp y el programa lo calcula.`, [l.id]);
    if (l.ppProcedencia !== undefined) {
      const e = procedenciaNoValida(l.ppProcedencia);
      if (e) mal(l.id, e);
      else if (l.pp === undefined) mal(l.id, "la procedencia del pp (ppProcedencia) es la de un pp escrito, y no lo hay");
    }
    if (l.eje1 !== undefined && !num(l.eje1)) mal(l.id, "el eje 1 tiene que ser un número (grados)");
    // Fase LC: la losa de cimentación
    const ec = cimentacionNoValida(l);
    if (ec) mal(l.id, ec);
    const m = typeof l.material === "string" ? material.get(l.material) : undefined;
    if (!m) diag.error("fisico/referencia", `${l.id}: el material «${String(l.material)}» no existe.`, [l.id]);
    else materialPieza(l.id, "losa", m);
    const dc = poligonoNoValido(l.contorno);
    if (dc) {
      mal(l.id, `el contorno ${dc}`);
      continue;
    }
    if (l.huecos !== undefined && !Array.isArray(l.huecos)) {
      mal(l.id, "los huecos tienen que ser una lista de polígonos");
      continue;
    }
    const huecos = (l.huecos ?? []) as readonly (readonly Vec2[])[];
    let huecosBien = true;
    huecos.forEach((h, i) => {
      const dh = poligonoNoValido(h);
      if (dh) {
        mal(l.id, `el hueco ${i + 1} ${dh}`);
        huecosBien = false;
      } else if (!h.every((q) => puntoEnPoligono(q, l.contorno)) || tocan(h, l.contorno)) {
        mal(l.id, `el hueco ${i + 1} no está dentro del contorno (o lo toca)`);
        huecosBien = false;
      }
    });
    for (let i = 0; i < huecos.length && huecosBien; i++)
      for (let j = i + 1; j < huecos.length; j++)
        if (tocan(huecos[i]!, huecos[j]!) || huecos[i]!.some((q) => puntoEnPoligono(q, huecos[j]!)) || huecos[j]!.some((q) => puntoEnPoligono(q, huecos[i]!))) {
          mal(l.id, `los huecos ${i + 1} y ${j + 1} se solapan o se tocan`);
          huecosBien = false;
        }
    // AU-2 y AU-3: lo que el arreglo uniría a ε_snap (un hueco junto al contorno o a otro hueco, una
    // ranura) no se cierra en silencio
    if (huecosBien) {
      const eps = op.epsSnap;
      huecos.forEach((h, i) => {
        const d = distanciaPoligonos(h, l.contorno);
        if (d < eps) {
          mal(l.id, `el hueco ${i + 1} queda a ${cm(d)} del contorno, menos que ε_snap (${cm(eps)}): el arreglo cerraría esa tira de losa. Haga del hueco un entrante del contorno o sepárelo más de ε_snap`);
          huecosBien = false;
        }
        for (let j = i + 1; j < huecos.length; j++) {
          const dj = distanciaPoligonos(h, huecos[j]!);
          if (dj < eps) {
            mal(l.id, `los huecos ${i + 1} y ${j + 1} quedan a ${cm(dj)}, menos que ε_snap (${cm(eps)}): el arreglo cerraría la tira de losa entre ellos. Únalos en un hueco o sepárelos más de ε_snap`);
            huecosBien = false;
          }
        }
      });
      for (const [nombre, p] of [["del contorno", l.contorno] as const, ...huecos.map((h, i) => [`del hueco ${i + 1}`, h] as const)]) {
        const x = ranura(p, eps);
        if (!x) continue;
        mal(l.id, `los lados ${x.i + 1} y ${x.j + 1} ${nombre} corren a ${cm(x.d)} uno de otro, menos que ε_snap (${cm(eps)}): el arreglo los uniría y cerraría la ranura (o la tira de losa) entre ellos. Quítela o ensánchela más de ε_snap`);
        huecosBien = false;
      }
    }
    const region: Region = { contorno: l.contorno, huecos };
    const reticular = l.reticular !== undefined && huecosBien ? validarReticular(l, region, mal, op, diag) : undefined;
    if (!huecosBien || !m || !admiteMaterial("losa", m.tipo) || !pos(l.espesor) || reticular === null) continue;
    const { elastico, peso } = materialElastico(m);
    const nu = elastico.E / (2 * elastico.G) - 1;
    if (!(nu > -1 && nu < 0.5)) {
      mal(l.id, `el material ${m.id} da ν = ${nu.toPrecision(4)} (con E y G), fuera de (−1, 0,5)`);
      continue;
    }
    if (!reticular) {
      losasC.push({ losa: l, region, material: { E: elastico.E, nu, t: l.espesor }, pp: l.pp ?? peso * l.espesor, gamma: peso });
      continue;
    }
    // C4-h y C4-i: multiplicadores (los calculados, con ν = 0; los dados, con el del material) y pesos
    const r = l.reticular!;
    const g = { h: l.espesor, hf: r.capa, bw: r.nervio, s: r.intereje };
    const dados = r.multiplicadores !== undefined;
    // Sin pp, el de su casetón (`pesoForjado.ts`); con "perdido" sin pp ya hay un error (reticular/sin-pp)
    const ppAligerada = l.pp ?? pesoReticular(g, peso, r.caseton, r.relleno)?.pp ?? peso * volumenReticular(g);
    // CY3: con «uniforme», la flexión y la torsión de CYPECAD en las dos zonas; la membrana y el cortante, por zonas
    const uniforme = !dados && op.rigidezReticular === "uniforme";
    const calculados = multiplicadoresReticular(g, nu);
    losasC.push({
      losa: l,
      region,
      material: { E: elastico.E, nu, t: l.espesor },
      pp: ppAligerada,
      gamma: peso,
      reticular: {
        multiplicadores: dados ? { ...r.multiplicadores } : uniforme ? { ...calculados, ...flexionUniforme(nu) } : calculados,
        nu: dados ? nu : 0,
        dados,
        ...(uniforme ? { abaco: { multiplicadores: multiplicadoresAbacoUniforme(nu), nu: 0 } } : {}),
        ppAligerada,
        ppAbaco: peso * l.espesor,
        abacos: reticular.abacos,
      },
    });
  }
  // Losas solapadas en una planta
  for (let i = 0; i < losasC.length; i++) {
    for (let j = i + 1; j < losasC.length; j++) {
      const [a, b] = [losasC[i]!, losasC[j]!];
      if (a.losa.planta !== b.losa.planta) continue;
      const A = areaInterseccionRegiones(a.region, b.region);
      if (A > op.epsSnap * op.epsSnap) {
        diag.error("losa/solapadas", `Las losas ${a.losa.id} y ${b.losa.id} se solapan en ${A.toPrecision(3)} m² en la planta ${a.losa.planta}.`, [a.losa.id, b.losa.id]);
        continue;
      }
      // AU-2: un lado de cada una frente a frente a menos de ε_snap: el arreglo las uniría (una junta de
      // dilatación dibujada a 2 cm transmitiría momento). Los lados que se tocan (a ε_geom) se unen a
      // sabiendas, y un escalón junto a ellos no cuenta (sus lados no se solapan).
      const eps = op.epsSnap;
      const anillos = (r: Region) => [r.contorno, ...r.huecos];
      let d = Infinity;
      for (const p of anillos(a.region))
        for (const q of anillos(b.region))
          for (const [P, Q] of lados(p))
            for (const [R, S] of lados(q)) {
              const x = distanciaEntreSegmentos(P, Q, R, S);
              if (x > op.epsGeom && x < Math.min(d, eps) && Math.max(solapeParalelo(P, Q, R, S, eps), solapeParalelo(R, S, P, Q, eps)) > eps) d = x;
            }
      if (d < eps)
        diag.error(
          "losa/casi-juntas",
          `Las losas ${a.losa.id} y ${b.losa.id} de la planta ${a.losa.planta} quedan a ${cm(d)}, menos que ε_snap (${cm(op.epsSnap)}): el arreglo las uniría y transmitirían esfuerzos. Si van unidas, dibújelas tocándose; si hay una junta, sepárelas más de ε_snap.`,
          [a.losa.id, b.losa.id],
        );
    }
  }
  // Paños unidireccionales (C4)
  const panosC: PanoCompilado[] = [];
  for (const p of panos) {
    const okP = usaPlanta(p.id, p.planta);
    // UN: la de hormigón llega ya con su T como sección; si no, es que sus medidas no valen
    const malVigueta = viguetaNoValida(p, (id) => material.get(id));
    if (malVigueta) mal(p.id, malVigueta);
    else usaSeccion(p.id, p.seccion);
    const okDir = num(p.direccion);
    if (p.desnivel !== undefined && !num(p.desnivel)) mal(p.id, "el desnivel tiene que ser un número (m; negativo, más bajo que la cota de la planta)");
    if (p.plano !== undefined) {
      // Fase LI5: el plano se calcula con las cotas, más abajo; aquí, lo que no puede llevar
      if (p.desnivel !== undefined && p.desnivel !== 0) mal(p.id, "un paño con plano no lleva desnivel: la cota va en los puntos del plano");
      if (Array.isArray(p.plano)) for (const q of p.plano) if (typeof q?.planta === "string") usaPlanta(p.id, q.planta);
    }
    const okS = num(p.intereje) && p.intereje > 2 * op.epsSnap;
    const okBov = p.bovedilla === undefined || (BOVEDILLAS as readonly unknown[]).includes(p.bovedilla);
    const matV = typeof p.seccion === "string" ? material.get(seccionFisica.get(p.seccion)?.material ?? "") : undefined;
    if (p.continuas !== undefined && typeof p.continuas !== "boolean") mal(p.id, "continuas tiene que ser true o false");
    else if (p.continuas !== undefined && matV && matV.tipo !== "madera" && matV.tipo !== "acero" && !p.chapa) mal(p.id, "continuas sólo vale con viguetas de madera o metálicas y con chapa colaborante: las demás son siempre continuas");
    const okCapa = p.capa === undefined || malVigueta !== null || (num(p.capa) && p.capa >= 0);
    if (!okCapa) mal(p.id, "la capa de hormigón tiene que ser un número ≥ 0 (m)");
    else if (p.capa !== undefined && !malVigueta && matV && matV.tipo !== "acero") mal(p.id, "capa sólo vale con viguetas metálicas: la de una vigueta de hormigón va en sus medidas (vigueta.capa)");
    if (!okBov) mal(p.id, `la bovedilla tiene que ser ${BOVEDILLAS.map((x) => `«${x}»`).join(", ")}`);
    const malRelleno = p.relleno === undefined ? null : rellenoNoValido(p.relleno);
    if (malRelleno) mal(p.id, malRelleno);
    else if (p.relleno !== undefined && p.pp !== undefined)
      diag.aviso("forjado/relleno-sin-efecto", `${p.id}: tiene el pp escrito y un relleno; manda el pp, y el relleno no se usa (no se suman). Quite uno de los dos.`, [p.id]);
    if (p.ppProcedencia !== undefined) {
      const e = procedenciaNoValida(p.ppProcedencia);
      if (e) mal(p.id, e);
      else if (p.pp === undefined) mal(p.id, "la procedencia del pp (ppProcedencia) es la de un pp escrito, y no lo hay");
    }
    // Sin pp, el de su vigueta en T y su bovedilla (`pesoForjado.ts`)
    const sv = typeof p.seccion === "string" ? seccionFisica.get(p.seccion) : undefined;
    const dp = p.pp === undefined && okBov && okCapa && !malVigueta && !malRelleno && num(p.intereje) ? desglosePano(p, sv, sv && materiales.find((x) => x.id === sv.material)) : undefined;
    const pp = p.pp !== undefined ? p.pp : dp?.pp;
    const okPp = num(pp) && pp >= 0;
    if (!okDir) mal(p.id, "la dirección de las viguetas tiene que ser un número (grados)");
    if (!okS) mal(p.id, `el intereje tiene que ser un número mayor que 2·ε_snap (${2 * op.epsSnap} m)`);
    // Sin una vigueta que valga no hay de dónde sacar el peso: ya está dicho
    if (malVigueta && p.pp === undefined) continue;
    if (!okPp)
      mal(p.id, p.pp === undefined ? "falta el peso propio pp (kN/m², con las bovedillas): sólo sale solo con una vigueta de hormigón más estrecha que el intereje, con una chapa colaborante o con una metálica con su capa" : "el peso propio pp tiene que ser un número ≥ 0 (kN/m²): incluye las bovedillas, que la sección de la vigueta no conoce");
    else if (p.pp === 0) diag.aviso("forjado/pp-nulo", `${p.id}: tiene escrito pp = 0, así que no pesa. Si su peso va en otra carga, está bien; si no, quite pp y el programa lo calcula.`, [p.id]);
    const dc = poligonoNoValido(p.contorno);
    if (dc) {
      mal(p.id, `el contorno ${dc}`);
      continue;
    }
    if (p.huecos !== undefined && !Array.isArray(p.huecos)) {
      mal(p.id, "los huecos tienen que ser una lista de polígonos");
      continue;
    }
    const huecos = (p.huecos ?? []) as readonly (readonly Vec2[])[];
    if (!huecosValidos(p.id, p.contorno, huecos, mal)) continue;
    if (!okP || !okDir || !okS || !okPp || !okBov || !okCapa || typeof p.seccion !== "string" || !seccionFisica.has(p.seccion)) continue;
    const d = direccionGrados(p.direccion);
    panosC.push({ pano: { ...p, pp: pp! }, origenPp: textoOrigenPp({ pp: p.pp, ppProcedencia: p.ppProcedencia, tipo: "unidireccional", caseton: p.bovedilla ?? "hormigon" }, dp), region: { contorno: p.contorno, huecos }, k: planta.get(p.planta)!, seccion: null as unknown as SeccionCompilada, textoVigueta: textoVigueta(p, sv!), d, n: [-d[1], d[0]] });
  }
  // Paños solapados entre sí o con una losa de su planta
  for (let i = 0; i < panosC.length; i++) {
    const a = panosC[i]!;
    for (let j = i + 1; j < panosC.length; j++) {
      const b = panosC[j]!;
      if (a.pano.planta !== b.pano.planta) continue;
      const A = areaInterseccionRegiones(a.region, b.region);
      if (A > op.epsSnap * op.epsSnap) diag.error("pano/solapados", `Los paños ${a.pano.id} y ${b.pano.id} se solapan en ${A.toPrecision(3)} m² en la planta ${a.pano.planta}.`, [a.pano.id, b.pano.id]);
    }
    for (const l of losasC) {
      if (l.losa.planta !== a.pano.planta) continue;
      const A = areaInterseccionRegiones(a.region, l.region);
      if (A > op.epsSnap * op.epsSnap) diag.error("pano/solapado-con-losa", `El paño ${a.pano.id} y la losa ${l.losa.id} se solapan en ${A.toPrecision(3)} m² en la planta ${a.pano.planta}.`, [a.pano.id, l.losa.id]);
    }
  }
  for (const a of apoyosLineales) {
    usaPlanta(a.id, a.planta);
    const d = polilineaNoValida(a.puntos);
    if (d) mal(a.id, d);
    if (!seis(a.coartados) || !a.coartados.some(Boolean)) mal(a.id, "coartados tienen que ser 6 booleanos, con alguno verdadero");
  }
  for (const b of bandas) {
    usaPlanta(b.id, b.planta);
    if (!vec2(b.desde) || !vec2(b.hasta)) mal(b.id, "desde y hasta tienen que ser pares [x, y] de números");
    else if (!(Math.sqrt((b.hasta[0] - b.desde[0]) ** 2 + (b.hasta[1] - b.desde[1]) ** 2) > op.epsGeom)) mal(b.id, "desde y hasta coinciden");
    if (!pos(b.ancho)) mal(b.id, "el ancho tiene que ser un número > 0 (m)");
    if (b.tipo !== undefined && b.tipo !== "pilares" && b.tipo !== "central") mal(b.id, "el tipo tiene que ser \"pilares\" o \"central\"");
    if (b.origen !== undefined && b.origen !== "propuesta" && b.origen !== "usuario") mal(b.id, "el origen tiene que ser \"propuesta\" o \"usuario\"");
    if (b.apoyos !== undefined) {
      const L = vec2(b.desde) && vec2(b.hasta) ? Math.sqrt((b.hasta[0] - b.desde[0]) ** 2 + (b.hasta[1] - b.desde[1]) ** 2) : NaN;
      if (!Array.isArray(b.apoyos) || !b.apoyos.every((a) => vec2(a) && a[0] >= -op.epsGeom && a[0] <= a[1] && a[1] <= L + op.epsGeom)) mal(b.id, "los apoyos tienen que ser tramos [desde, hasta] del eje de la banda, con 0 ≤ desde ≤ hasta ≤ su longitud (m)");
    }
    // En las losas de su planta (C5, criterio 6): sin losa no hay nada que cortar
    if (!planta.has(b.planta) || !vec2(b.desde) || !vec2(b.hasta) || !pos(b.ancho)) continue;
    const L = Math.sqrt((b.hasta[0] - b.desde[0]) ** 2 + (b.hasta[1] - b.desde[1]) ** 2);
    if (!(L > op.epsGeom)) continue;
    const losasB = losasC.filter((l) => l.losa.planta === b.planta);
    if (!losasB.length) {
      diag.error("banda/sin-losa", `La banda ${b.id} está en la planta ${b.planta}, que no tiene losas macizas ni reticulares: no hay nada que cortar.`, [b.id]);
      continue;
    }
    const m: Vec2 = [(-(b.hasta[1] - b.desde[1]) / L) * (b.ancho / 2), ((b.hasta[0] - b.desde[0]) / L) * (b.ancho / 2)];
    const rect: Region = {
      contorno: [
        [b.desde[0] - m[0], b.desde[1] - m[1]],
        [b.hasta[0] - m[0], b.hasta[1] - m[1]],
        [b.hasta[0] + m[0], b.hasta[1] + m[1]],
        [b.desde[0] + m[0], b.desde[1] + m[1]],
      ],
      huecos: [],
    };
    const fraccion = losasB.reduce((s, l) => s + areaInterseccionRegiones(rect, l.region), 0) / (L * b.ancho);
    if (!(fraccion > 1e-9)) diag.error("banda/fuera-de-losa", `La banda ${b.id} queda entera fuera de las losas de la planta ${b.planta} (o en sus huecos).`, [b.id]);
    else if (fraccion < FRACCION_MINIMA_BANDA) diag.aviso("banda/fuera-de-losa", `La banda ${b.id} sólo tiene el ${(100 * fraccion).toFixed(0)} % de su área en las losas de la planta ${b.planta}: sus estaciones fuera de la losa no tienen esfuerzos.`, [b.id], { fraccion });
  }

  // Muros (C3)
  const murosC: MuroCompilado[] = [];
  for (const w of muros) {
    const okD = usaPlanta(w.id, w.desde, "la planta de la base");
    const okH = usaPlanta(w.id, w.hasta, "la planta de la cabeza");
    if (okD && okH && !(planta.get(w.desde)! > planta.get(w.hasta)!)) mal(w.id, "la planta de la base tiene que estar por debajo de la de cabeza");
    if (!pos(w.espesor)) mal(w.id, "el espesor tiene que ser un número > 0 (m)");
    if (w.base !== undefined && w.base !== "empotrado" && w.base !== "articulado" && w.base !== "ninguno") mal(w.id, "la base tiene que ser empotrado, articulado o ninguno");
    const m = typeof w.material === "string" ? material.get(w.material) : undefined;
    if (!m) diag.error("fisico/referencia", `${w.id}: el material «${String(w.material)}» no existe.`, [w.id]);
    else materialPieza(w.id, "muro", m);
    const dp = polilineaNoValida(w.puntos);
    if (dp) {
      mal(w.id, dp);
      continue;
    }
    const ec = cimentacionMuroNoValida(w, (id) => material.get(id));
    if (ec) mal(w.id, ec);
    const sz = w.cimentacion?.seccion;
    const s0: number[] = [];
    const largo: number[] = [];
    let s = 0;
    let bien = true;
    for (let k = 1; k < w.puntos.length; k++) {
      const [a, b] = [w.puntos[k - 1]!, w.puntos[k]!];
      const L = Math.sqrt((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2);
      if (!(L > 2 * op.epsSnap)) {
        mal(w.id, `el tramo ${k} mide ${L.toPrecision(3)} m, y un tramo de muro tiene que medir más de 2·ε_snap (${2 * op.epsSnap} m)`);
        bien = false;
        break;
      }
      if (k >= 2) {
        const c = w.puntos[k - 2]!;
        const u = [a[0] - c[0], a[1] - c[1]];
        const v = [b[0] - a[0], b[1] - a[1]];
        const cruz = u[0]! * v[1]! - u[1]! * v[0]!;
        const prod = u[0]! * v[0]! + u[1]! * v[1]!;
        if (prod < 0 && Math.abs(cruz) <= 1e-9 * Math.abs(prod)) {
          mal(w.id, `la polilínea vuelve sobre sí misma en el punto ${k}`);
          bien = false;
          break;
        }
      }
      s0.push(s);
      largo.push(L);
      s += L;
    }
    if (!bien) continue;
    const huecos: MuroCompilado["huecos"] = [];
    if (w.huecos !== undefined && !Array.isArray(w.huecos)) mal(w.id, "los huecos tienen que ser una lista de { desde, hasta, z0, z1 }");
    else {
      (w.huecos ?? []).forEach((h, i) => {
        const o = h as unknown;
        if (!esObjeto(o) || ![o.desde, o.hasta, o.z0, o.z1].every(num)) {
          mal(w.id, `el hueco ${i + 1} tiene que ser { desde, hasta, z0, z1 } con números (m)`);
          return;
        }
        if (!(h.hasta - h.desde > op.epsSnap && h.z1 - h.z0 > op.epsSnap)) {
          mal(w.id, `el hueco ${i + 1} tiene que medir más de ε_snap (${op.epsSnap} m) de ancho y de alto`);
          return;
        }
        const t = s0.findIndex((a, k) => h.desde >= a - op.epsGeom && h.hasta <= a + largo[k]! + op.epsGeom);
        if (t < 0) {
          mal(w.id, `el hueco ${i + 1} (de ${h.desde} a ${h.hasta} m) no cae entero en un tramo del muro`);
          return;
        }
        if (h.z0 < -op.epsGeom) {
          mal(w.id, `el hueco ${i + 1} empieza por debajo de la base del muro`);
          return;
        }
        huecos.push({ tramo: t, desde: h.desde, hasta: h.hasta, z0: h.z0, z1: h.z1 });
      });
      for (let i = 0; i < huecos.length; i++)
        for (let j = i + 1; j < huecos.length; j++) {
          const [a, b] = [huecos[i]!, huecos[j]!];
          if (a.tramo === b.tramo && Math.min(a.hasta, b.hasta) - Math.max(a.desde, b.desde) > op.epsGeom && Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > op.epsGeom)
            mal(w.id, `los huecos ${i + 1} y ${j + 1} se solapan`);
        }
    }
    if (!m || !admiteMaterial("muro", m.tipo) || !pos(w.espesor) || !okD || !okH) continue;
    if (m.tipo === "fabrica" && defectoFabrica(m as unknown as Record<string, unknown>)) continue;
    const { elastico, peso } = materialElastico(m);
    const nu = elastico.E / (2 * elastico.G) - 1;
    if (!(nu > -1 && nu < 0.5)) {
      mal(w.id, `el material ${m.id} da ν = ${nu.toPrecision(4)} (con E y G), fuera de (−1, 0,5)`);
      continue;
    }
    murosC.push({ muro: w, material: { E: elastico.E, nu, t: w.espesor }, ...(m.tipo === "fabrica" ? { fabrica: true as const } : {}), gamma: peso, kb: planta.get(w.desde)!, kh: planta.get(w.hasta)!, s0, largo, huecos, ...(sz && !ec ? { zapata: sz.anchos.map((b) => compilarSeccion({ id: `${w.id}:zapata`, material: sz.material, forma: "rectangular", b, h: sz.canto }, material.get(sz.material)!, op.cortante)) } : {}) });
  }
  // Muros solapados: tramos casi colineales que comparten una planta (de forjado a forjado)
  for (let i = 0; i < murosC.length; i++)
    for (let j = i + 1; j < murosC.length; j++) {
      const [a, b] = [murosC[i]!, murosC[j]!];
      if (!(a.kh < b.kb && b.kh < a.kb)) continue;
      const sol = solapeMuros(a.muro.puntos, b.muro.puntos, op.epsSnap);
      if (sol > op.epsSnap) diag.error("muro/solapados", `Los muros ${a.muro.id} y ${b.muro.id} se solapan a lo largo de ${sol.toPrecision(3)} m en las mismas plantas.`, [a.muro.id, b.muro.id]);
    }
  for (const w of murosC) {
    for (let k = 1; k < w.muro.puntos.length; k++)
      for (let l = k + 2; l < w.muro.puntos.length; l++) {
        const sol = solapeMuros([w.muro.puntos[k - 1]!, w.muro.puntos[k]!], [w.muro.puntos[l - 1]!, w.muro.puntos[l]!], op.epsSnap);
        if (sol > op.epsSnap) diag.error("muro/solapados", `El muro ${w.muro.id} se solapa consigo mismo (tramos ${k} y ${l}).`, [w.muro.id]);
      }
  }
  if (diag.hayErrores) return null;

  // Cotas: las de las plantas que se usan tienen que poder saberse
  const cotas = cotasPlantas(plantas);
  const usadas = new Map<number, string>();
  const usar = (k: number, id: string) => {
    if (!usadas.has(k)) usadas.set(k, id);
  };
  for (const p of pilares) for (let k = planta.get(p.hasta)!; k <= planta.get(p.desde)!; k++) usar(k, p.id);
  for (const v of vigas) usar(planta.get(v.planta)!, v.id);
  for (const b of barras) for (const x of [b.inicio, b.fin]) usar(planta.get(x.planta)!, b.id);
  for (const a of apoyos) usar(planta.get(a.planta)!, a.id);
  for (const c of cargas) if (c.tipo === "puntual" || c.tipo === "superficie" || c.tipo === "lineal") usar(planta.get(c.planta)!, c.id);
  for (const o of [...losas, ...apoyosLineales, ...bandas, ...panosC.map((p) => p.pano)]) usar(planta.get(o.planta)!, o.id);
  for (const w of murosC) for (let k = w.kh; k <= w.kb; k++) usar(k, w.muro.id);
  for (const [k, id] of [...usadas].sort((a, b) => a[0] - b[0])) {
    if (cotas[k] === null) {
      const p = plantas[k]!;
      diag.error(
        "planta/sin-cota",
        `No se puede saber la cota de la planta ${p.nombre ?? p.id} (la usa ${id}): falta la altura de alguna planta entre ella y la planta sobre rasante más baja.`,
        [p.id, id],
      );
    }
  }
  if (diag.hayErrores) return null;
  for (const p of pilares) {
    for (let k = planta.get(p.hasta)!; k < planta.get(p.desde)!; k++) {
      if (!(cotas[k]! - cotas[k + 1]! > op.epsGeom)) mal(p.id, `el tramo con cabeza en ${plantas[k]!.id} tiene altura nula`);
    }
  }
  for (const w of murosC) {
    for (let k = w.kh; k < w.kb; k++) if (!(cotas[k]! - cotas[k + 1]! > 2 * op.epsSnap)) mal(w.muro.id, `la planta con cabeza en ${plantas[k]!.id} mide menos de 2·ε_snap de alto`);
    const H = cotas[w.kh]! - cotas[w.kb]!;
    w.huecos.forEach((h, i) => {
      if (h.z1 > H + op.epsGeom) mal(w.muro.id, `el hueco ${i + 1} acaba por encima de la cabeza del muro (${H.toPrecision(4)} m)`);
    });
  }
  if (diag.hayErrores) return null;

  const compiladas = new Map<string, SeccionCompilada>();
  for (const s of secciones) compiladas.set(s.id, compilarSeccion(s, material.get(s.material)!, op.cortante));
  // Fase LI: el plano de las losas inclinadas y lo que sube cada punto de su planta
  let inclinacion: Inclinacion | null = new Inclinacion(cotas.map((c) => c ?? Number.NaN), op.epsGeom, op.epsSnap);
  for (const [i, lc] of losasC.entries()) {
    const k = planta.get(lc.losa.planta)!;
    if (lc.losa.plano === undefined) {
      inclinacion.horizontal(k, lc.losa.contorno);
      continue;
    }
    const pl = planoDeLosa(lc.losa, (id) => (planta.has(id) ? (cotas[planta.get(id)!] ?? Number.NaN) : undefined));
    if (pl === null) inclinacion.horizontal(k, lc.losa.contorno);
    else if ("error" in pl) diag.error(pl.codigo ?? "fisico/valor-no-valido", `${lc.losa.id}: ${pl.error}.`, [lc.losa.id]);
    else {
      lc.plano = pl;
      // LI-d: el eje 1 de una losa inclinada, según su línea de máxima pendiente o según la horizontal:
      // así sus franjas de armado, que se trazan en planta, son rectángulos también en el plano de la losa
      {
        const e1 = direccionEje1(lc.losa.eje1 ?? 0);
        const [g1, g2] = [pl.gx * e1[0] + pl.gy * e1[1], -pl.gx * e1[1] + pl.gy * e1[0]];
        if (Math.min(Math.abs(g1), Math.abs(g2)) > TOL_EJE1_INCLINADA * pl.pendiente) {
          const a = (Math.atan2(pl.gy, pl.gx) * 180) / Math.PI;
          const fmt = (x: number) => String(Math.round((((x % 180) + 180) % 180) * 1e4) / 1e4);
          diag.error(
            "losa/eje1-inclinada",
            `${lc.losa.id}: el eje 1 de una losa inclinada (eje1, ${lc.losa.eje1 ?? 0}°) tiene que ir según su línea de máxima pendiente (${fmt(a)}°) o según la horizontal (${fmt(a + 90)}°): sus armaduras van en esas dos direcciones.`,
            [lc.losa.id],
          );
        }
      }
      // LI2: ¿baja hasta la planta de debajo? Entonces es una rampa, con su capa propia
      const zs = lc.losa.contorno.map((q) => cotaPlano(pl, q[0], q[1]));
      const [lo, hi] = [Math.min(...zs), Math.max(...zs)];
      const [zk, zd] = [cotas[k]!, k + 1 < cotas.length ? cotas[k + 1]! : Number.NaN];
      if (Number.isFinite(zd) && lo <= zd + TOL_COSTURA) {
        if (lo < zd - TOL_COSTURA)
          diag.error("losa/rampa-fuera-de-plantas", `${lc.losa.id}: la losa baja ${(zd - lo).toFixed(3)} m por debajo de la planta ${plantas[k + 1]!.id}. Una rampa va de su planta a la de debajo: recorte su contorno donde llega a esa cota.`, [lc.losa.id]);
        else if (hi > zk + TOL_COSTURA)
          diag.error("losa/rampa-fuera-de-plantas", `${lc.losa.id}: la losa llega a la planta ${plantas[k + 1]!.id} y sube ${(hi - zk).toFixed(3)} m por encima de la suya (${lc.losa.planta}). Una rampa es de la planta de arriba y va de su cota a la de debajo.`, [lc.losa.id]);
        else {
          lc.rampa = true;
          inclinacion.rampa(i, pl);
        }
      } else {
        inclinacion.faldon(k, i, lc.losa.id, lc.losa.contorno, pl);
        // A4-1, A4-2: lo que parece una rampa y no lo es para el compilador
        if (k > 0 && hi >= cotas[k - 1]! - TOL_COSTURA)
          diag.aviso(
            "losa/llega-a-planta-de-encima",
            `${lc.losa.id}: la losa inclinada sube hasta la planta ${plantas[k - 1]!.id} (${(hi - zk).toFixed(2)} m sobre la suya, ${lc.losa.planta}) y no se une a ella: su borde alto queda libre. Si es una rampa entre las dos plantas, escríbala en la de arriba (${plantas[k - 1]!.id}), con el punto bajo de su plano en ${lc.losa.planta}.`,
            [lc.losa.id],
          );
        else if (Number.isFinite(zd) && lo - zd <= lc.losa.espesor)
          diag.aviso(
            "losa/casi-rampa",
            `${lc.losa.id}: el punto más bajo de la losa inclinada queda a ${(100 * (lo - zd)).toFixed(1)} cm de la cota de la planta ${plantas[k + 1]!.id} y no se une a ella. Si es una rampa, su lado bajo tiene que estar justo en esa cota (dé el punto bajo del plano con «planta», no con un desnivel).`,
            [lc.losa.id],
          );
      }
    }
  }
  // Fase LI5 (LI-h): los paños inclinados, faldones como las losas (sin rampas)
  for (const [i, p] of panosC.entries()) {
    if (p.pano.plano === undefined) continue;
    const pl = planoDeLosa(p.pano, (id) => (planta.has(id) ? (cotas[planta.get(id)!] ?? Number.NaN) : undefined));
    if (pl === null) continue;
    if ("error" in pl) {
      diag.error(pl.codigo ?? "fisico/valor-no-valido", `${p.pano.id}: ${pl.error}.`, [p.pano.id]);
      continue;
    }
    const zd = p.k + 1 < cotas.length ? cotas[p.k + 1]! : Number.NaN;
    const lo = Math.min(...p.pano.contorno.map((q) => cotaPlano(pl, q[0], q[1])));
    if (Number.isFinite(zd) && lo <= zd + TOL_COSTURA) {
      diag.error("losa/rampa-fuera-de-plantas", `${p.pano.id}: el paño baja hasta la planta ${plantas[p.k + 1]!.id}. Una rampa tiene que ser una losa: los paños de viguetas inclinados son de cubierta.`, [p.pano.id]);
      continue;
    }
    p.plano = pl;
    inclinacion.faldon(p.k, Inclinacion.pano(i), p.pano.id, p.pano.contorno, pl);
  }
  if (diag.hayErrores) return null;
  if (!inclinacion.hay) inclinacion = null;
  else {
    for (const p of panosC) if (!p.plano) inclinacion.horizontal(planta.get(p.pano.planta)!, p.pano.contorno);
    for (const v of vigas) {
      const h = compiladas.get(v.seccion)!.huella;
      inclinacion.alcance(planta.get(v.planta)!, h?.tipo === "rectangulo" ? h.b : 0.3);
    }
  }
  // UN: la capa sobre unas viguetas metálicas cuenta en el canto del forjado
  for (const p of panosC) {
    const s = compiladas.get(p.pano.seccion!)!;
    p.seccion = p.pano.capa ? { ...s, canto: s.canto + p.pano.capa } : s;
  }
  // MD3: el eje de cada barra y sus extremos: el que tiene dz es de la planta a cuya cota queda (a ≤ ε_snap)
  // o va a media altura. Y los pasos de las que descansan en lo que cruzan
  const ejesBarras = new Map<string, EjeBarraC>();
  const extremos: ExtremoC[] = [];
  for (const b of barras) {
    const P = (x: Barra["inicio"]): [number, number, number] => [x.x, x.y, cotas[planta.get(x.planta)!]! + (x.dz ?? 0)];
    const e = ejeBarraC(P(b.inicio), P(b.fin));
    if (!(e.L > op.epsGeom)) {
      diag.error("barra/longitud-nula", `Los dos extremos de la barra ${b.id} están en el mismo punto.`, [b.id]);
      continue;
    }
    ejesBarras.set(b.id, e);
    for (const lado of ["inicio", "fin"] as const) {
      const x = b[lado];
      const base = { id: idExtremo(b.id, lado), barra: b.id, lado, x: x.x, y: x.y, ...(x.nivel ? { nivel: x.nivel } : {}) };
      if (!x.dz) {
        extremos.push({ ...base, planta: x.planta });
        continue;
      }
      const z = cotas[planta.get(x.planta)!]! + x.dz;
      let k = -1;
      cotas.forEach((c, i) => {
        if (c !== null && usadas.has(i) && Math.abs(z - c) <= op.epsSnap && (k < 0 || Math.abs(z - c) < Math.abs(z - cotas[k]!))) k = i;
      });
      if (k < 0) extremos.push({ ...base, planta: x.planta, aire: x.dz });
      else extremos.push({ ...base, planta: plantas[k]!.id, ...(Math.abs(z - cotas[k]!) > op.epsGeom ? { dz: z - cotas[k]! } : {}) });
    }
    if (b.descansa) {
      const huellas = (k: number) =>
        pilares.flatMap((p) => {
          const [kh, kb] = [planta.get(p.hasta)!, planta.get(p.desde)!];
          if (k < kh || k > kb) return [];
          const kt = k < kb ? k : k - 1;
          const s = compiladas.get(p.tramos?.find((t) => t.planta === plantas[kt]!.id)?.seccion ?? p.seccion);
          const c: Vec2 = conPuntoFijo(p) ? ejePilar(p, medidasForma(s?.huella ?? null)) : [p.x, p.y];
          return [huellaPilar(c[0], c[1], p.giro ?? 0, s?.huella ?? null)];
        });
      extremos.push(...pasosPlanta(b.id, e, { epsGeom: op.epsGeom, epsSnap: op.epsSnap, plantas, cotas: cotas.map((c, i) => (c !== null && usadas.has(i) ? c : Number.NaN)), vigas, muros: murosC, planta, huellas }));
    }
  }
  if (diag.hayErrores) return null;

  // Fase DN: el desnivel de cada viga (DN-e); los escalones, en `compilar` (con las huellas de los pilares)
  const vigasBajo = new Set<string>();
  const desnivelViga = desnivelesVigas(forjadosDN(losasC, panosC), soportesVigas(vigas, compiladas), op.epsSnap, vigasBajo);
  const ctx: Contexto = {
    op,
    desnivelViga,
    vigasBajo,
    inclinacion,
    plantas,
    cotas: cotas.map((c) => c ?? Number.NaN),
    planta,
    plantaBaja: plantas.length - 1,
    deMadera: plantasDeMadera(fisico),
    secciones: compiladas,
    pilares,
    vigas,
    apoyos,
    casos,
    caso,
    cargas,
    pilarDe,
    vigaDe,
    barras,
    barraDe,
    extremos,
    ejesBarras,
    losas: losasC,
    losaDe: new Map(losasC.map((l) => [l.losa.id, l] as const)),
    apoyosLineales,
    bandas,
    muros: murosC,
    muroDe: new Map(murosC.map((w) => [w.muro.id, w] as const)),
    panos: panosC,
    panoDe: new Map(panosC.map((p) => [p.pano.id, p] as const)),
  };
  // Fase LC: lo que sólo se ve con el modelo entero
  erroresCimentacion(ctx, crudo, diag);
  return diag.hayErrores ? null : ctx;
}

/**
 * ¿Son válidos los huecos de un paño? (simples, dentro de su contorno y disjuntos). Pueden llegar hasta él: las
 * viguetas acaban en el borde del hueco, y ahí está la viga del contorno (`escaleras.md` §16).
 */
function huecosValidos(id: string, contorno: readonly Vec2[], huecos: readonly (readonly Vec2[])[], mal: (id: string, que: string) => void): boolean {
  let bien = true;
  huecos.forEach((h, i) => {
    const dh = poligonoNoValido(h);
    if (dh) {
      mal(id, `el hueco ${i + 1} ${dh}`);
      bien = false;
    } else if (h.some((q) => !puntoEnPoligono(q, contorno) && distanciaABorde(q, contorno) > 1e-6) || (tocan(h, contorno) && seSale(h, contorno))) {
      mal(id, `el hueco ${i + 1} se sale del contorno`);
      bien = false;
    } else if (Math.abs(areaConSigno(h)) >= Math.abs(areaConSigno(contorno)) * (1 - 1e-9)) {
      mal(id, `el hueco ${i + 1} ocupa todo el paño`);
      bien = false;
    }
  });
  for (let i = 0; i < huecos.length && bien; i++)
    for (let j = i + 1; j < huecos.length; j++)
      if (tocan(huecos[i]!, huecos[j]!) || huecos[i]!.some((q) => puntoEnPoligono(q, huecos[j]!)) || huecos[j]!.some((q) => puntoEnPoligono(q, huecos[i]!))) {
        mal(id, `los huecos ${i + 1} y ${j + 1} se solapan o se tocan`);
        bien = false;
      }
  return bien;
}

/** Si parte de un polígono, con sus vértices dentro de otro o en su borde, queda fuera de él. */
function seSale(h: readonly Vec2[], contorno: readonly Vec2[]): boolean {
  const A = Math.abs(areaConSigno(h));
  return areaInterseccionRegiones({ contorno: h, huecos: [] }, { contorno, huecos: [] }) < A * (1 - 1e-6);
}

const MULTIPLICADORES = ["f11", "f22", "f12", "m11", "m22", "m12", "v13", "v23"] as const;

/**
 * Comprueba el reticular de una losa (C4): nervios, ábacos y multiplicadores. Devuelve sus ábacos en
 * orden canónico, o null si algo falla.
 */
function validarReticular(l: Losa, region: Region, mal: (id: string, que: string) => void, op: OpcionesResueltas, diag: Diagnosticos): { abacos: Vec2[][] } | null {
  const r = l.reticular as unknown;
  if (!esObjeto(r)) {
    mal(l.id, "el reticular tiene que ser { intereje, nervio, capa, paso?, caseton?, abacos?, abacosPilares?, multiplicadores? }");
    return null;
  }
  let bien = true;
  const no = (que: string) => {
    mal(l.id, que);
    bien = false;
  };
  if (![r.intereje, r.nervio, r.capa].every(pos)) no("el reticular necesita intereje, nervio y capa > 0 (m)");
  else {
    if (!((r.nervio as number) < (r.intereje as number))) no("el nervio del reticular tiene que ser más estrecho que su intereje");
    if (pos(l.espesor) && !((r.capa as number) < l.espesor)) no("la capa de compresión del reticular tiene que ser más delgada que el canto total (el espesor de la losa)");
  }
  if (r.paso !== undefined && !(Array.isArray(r.paso) && r.paso.length === 2 && r.paso.every(num))) no("el punto de paso de los nervios tiene que ser [x, y] (m)");
  if (r.relleno !== undefined) {
    const e = rellenoNoValido(r.relleno);
    if (e) no(e);
    else if (r.caseton === "recuperable") no("un casetón recuperable deja el hueco vacío: no lleva relleno. Quite el relleno o diga de qué es el casetón perdido");
    else if (l.pp !== undefined)
      diag.aviso("forjado/relleno-sin-efecto", `${l.id}: tiene el pp escrito y un relleno; manda el pp, y el relleno no se usa (no se suman). Quite uno de los dos.`, [l.id]);
  }
  if (r.caseton !== undefined && !(CASETONES as readonly unknown[]).includes(r.caseton)) no(`el casetón del reticular tiene que ser ${CASETONES.map((x) => `«${x}»`).join(", ")}`);
  // C4-i: con un casetón perdido de otro material, el peso sólo lo sabe el usuario (su pp o su relleno)
  else if (r.caseton === "perdido" && l.pp === undefined && r.relleno === undefined)
    diag.error(
      "reticular/sin-pp",
      `${l.id}: un reticular con caseton: "perdido" (de un material sin decir) necesita su peso propio pp (C4-i). Dé el pp de la zona aligerada (los ábacos pesan γ·canto) o diga el casetón ("hormigon", "ceramica", "poliestireno" o "recuperable") y el peso saldrá de él.`,
      [l.id],
    );
  if (r.multiplicadores !== undefined) {
    const m = r.multiplicadores;
    if (!esObjeto(m) || Object.keys(m).some((k) => !(MULTIPLICADORES as readonly string[]).includes(k)) || Object.values(m).some((x) => x !== undefined && !(num(x) && x > 0 && x <= 100)))
      no(`los multiplicadores del reticular van por ${MULTIPLICADORES.join(", ")}, cada uno en (0, 100]`);
  }
  // MA2: `abacosPilares` lo resuelve `resolverAbacos` antes de validar; si sigue aquí, está mal formado
  if (r.abacosPilares !== undefined) no(ladosAbacos(r.abacosPilares as never) ? "los ábacos en los pilares no se pudieron poner (los ábacos dados o la losa están mal formados)" : "los ábacos en los pilares (abacosPilares) tienen que ser { lado } o { lados: [a, b] }, con medidas > 0 (m)");
  const abacos = r.abacos ?? [];
  if (!Array.isArray(abacos)) {
    no("los ábacos tienen que ser una lista de polígonos");
    return null;
  }
  abacos.forEach((a, i) => {
    const d = poligonoNoValido(a);
    if (d) no(`el ábaco ${i + 1} ${d}`);
  });
  if (!bien) return null;
  const ab = abacos as readonly (readonly Vec2[])[];
  for (let i = 0; i < ab.length; i++) {
    const reg: Region = { contorno: ab[i]!, huecos: [] };
    if (!(areaInterseccionRegiones(region, reg) > op.epsSnap * op.epsSnap)) no(`el ábaco ${i + 1} no cae en la losa`);
    for (let j = i + 1; j < ab.length; j++)
      if (areaInterseccionRegiones(reg, { contorno: ab[j]!, huecos: [] }) > op.epsGeom * Math.abs(areaConSigno(ab[i]!))) no(`los ábacos ${i + 1} y ${j + 1} se solapan`);
  }
  return bien ? { abacos: ordenarPoligonos(ab) } : null;
}

/**
 * Longitud que comparten dos polilíneas de muro casi colineales: por cada par de tramos, si los dos
 * extremos de uno están a ≤ ε de la recta del otro, la de sus proyecciones dentro de él.
 */
function solapeMuros(pa: readonly Vec2[], pb: readonly Vec2[], eps: number): number {
  let r = 0;
  for (let i = 1; i < pa.length; i++)
    for (let j = 1; j < pb.length; j++) {
      const [A, B] = [pa[i - 1]!, pa[i]!];
      const L = Math.sqrt((B[0] - A[0]) ** 2 + (B[1] - A[1]) ** 2);
      const u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
      const pr = (Q: Vec2) => {
        const dx = Q[0] - A[0];
        const dy = Q[1] - A[1];
        return { s: dx * u[0]! + dy * u[1]!, d: Math.abs(dx * u[1]! - dy * u[0]!) };
      };
      const [c, d] = [pr(pb[j - 1]!), pr(pb[j]!)];
      if (c.d > eps || d.d > eps) continue;
      r = Math.max(r, Math.min(L, Math.max(c.s, d.s)) - Math.max(0, Math.min(c.s, d.s)));
    }
  return r;
}

/**
 * F05: los casos Q sin familia con el mismo ψ por su nombre van juntos en las combinaciones (son partes
 * de una misma sobrecarga, A2-6); uno con esos mismos ψ escritos con números va aparte, como otra
 * acción, y la combinación sale menor (en el ensayo de la auditoría, 390 kN en lugar de 435). Si los
 * dos son la misma sobrecarga, el aviso dice que se escriba por su nombre; si no, no cambia nada.
 */
function psiConNumeros(casos: readonly CasoFisico[], diag: Diagnosticos): void {
  type A = { tipo?: unknown; psi?: unknown; familia?: unknown };
  const sueltos = casos.filter((c) => {
    const a = (c as unknown as { accion?: A }).accion;
    return esObjeto(a) && a.tipo === "Q" && a.familia === undefined;
  });
  const porNombre = new Map<PsiNombrado, string[]>();
  for (const c of sueltos) {
    const p = (c.accion as A).psi;
    if (typeof p === "string" && PSI_NOMBRES.includes(p as PsiNombrado)) porNombre.set(p as PsiNombrado, [...(porNombre.get(p as PsiNombrado) ?? []), c.id]);
  }
  if (!porNombre.size) return;
  for (const c of sueltos) {
    const p = (c.accion as A).psi;
    if (!esObjeto(p) || !["psi0", "psi1", "psi2"].every((k) => num(p[k]))) continue;
    const iguales = [...porNombre].filter(([n]) => {
      const q = psiDe(n);
      return Math.abs(q.psi0 - (p.psi0 as number)) <= 1e-12 && Math.abs(q.psi1 - (p.psi1 as number)) <= 1e-12 && Math.abs(q.psi2 - (p.psi2 as number)) <= 1e-12;
    });
    if (!iguales.length) continue;
    const dicho = iguales.map(([n, ids]) => `«${n}» (${ids.join(", ")})`).join(" o ");
    diag.aviso(
      "caso/psi-con-numeros",
      `${c.id}: lleva escritos con números los ψ de ${dicho}. Los casos con el mismo ψ por su nombre van juntos en las combinaciones, como partes de una misma sobrecarga; ${c.id} va aparte, como otra acción, y con él la combinación sale menor. Si es la misma sobrecarga, escriba su ψ por su nombre; si es otra acción, está bien.`,
      [c.id, ...iguales.flatMap(([, ids]) => ids)],
    );
  }
}

const TIPOS_ACCION = ["G", "Q", "S", "W", "T", "E", "A", "N"];
const DURACIONES = ["permanente", "larga", "media", "corta", "instantanea"];

/**
 * La acción de cada caso (C5.4, C5-f): el esquema de `CasoCarga` y las reglas del generador de
 * combinaciones (`src/combinaciones/generador.ts`: ψ en las variables, dirección en el sismo,
 * dirección y caso vertical de origen en las nocionales, familias de un solo tipo), para que
 * un dato mal puesto sea un error con el id del caso y no una excepción al combinar.
 */
function validarAcciones(casos: readonly CasoFisico[], caso: ReadonlyMap<string, number>, mal: (id: string, que: string) => void): void {
  const tipoDe = new Map<string, string>();
  for (const c of casos) {
    const a = (c as unknown as Record<string, unknown>).accion;
    if (a === undefined) continue;
    if (!esObjeto(a)) {
      mal(c.id, "la acción tiene que ser un objeto con su tipo (G, Q, S, W, T, E, A o N)");
      continue;
    }
    if (typeof a.tipo !== "string" || !TIPOS_ACCION.includes(a.tipo)) {
      mal(c.id, "el tipo de la acción tiene que ser G, Q, S, W, T, E, A o N");
      continue;
    }
    tipoDe.set(c.id, a.tipo);
    const variable = a.tipo === "Q" || a.tipo === "S" || a.tipo === "W" || a.tipo === "T";
    if (a.psi !== undefined) {
      const p = a.psi;
      if (typeof p === "string") {
        if (!PSI_NOMBRES.includes(p as PsiNombrado)) mal(c.id, `ψ «${p}» no es ninguno de los nombres admitidos (${PSI_NOMBRES.join(", ")})`);
      } else if (!esObjeto(p) || !["psi0", "psi1", "psi2"].every((k) => num(p[k]) && (p[k] as number) >= 0 && (p[k] as number) <= 1)) mal(c.id, `ψ tiene que ser un nombre (${PSI_NOMBRES.join(", ")}) o { psi0, psi1, psi2 }, números entre 0 y 1`);
    } else if (variable) mal(c.id, `la acción variable (${a.tipo}) necesita sus ψ`);
    if (a.familia !== undefined && typeof a.familia !== "string") mal(c.id, "la familia tiene que ser un texto");
    else if (a.familia !== undefined) {
      // F12: donde una familia no excluye nada, se rechaza (también sus sismos según X y según Y)
      const sismos = casos.map((o) => (o as unknown as { accion?: Record<string, unknown> }).accion).filter((o) => esObjeto(o) && o.tipo === "E" && o.familia === a.familia);
      const f = defectoFamilia(a.familia as string, a.tipo as TipoAccion, sismos.map((o) => o!.direccion));
      if (f) mal(c.id, f);
    }
    if (a.permanente !== undefined && a.permanente !== "peso" && a.permanente !== "empuje" && a.permanente !== "agua") mal(c.id, "permanente tiene que ser peso, empuje o agua");
    if (a.direccion !== undefined && a.direccion !== "X" && a.direccion !== "Y") mal(c.id, "la dirección tiene que ser X o Y");
    if (a.signo !== undefined && a.signo !== 1 && a.signo !== -1) mal(c.id, "el signo tiene que ser 1 o −1");
    if (a.duracion !== undefined && (typeof a.duracion !== "string" || !DURACIONES.includes(a.duracion))) mal(c.id, "la duración tiene que ser permanente, larga, media, corta o instantanea");
    if (a.tipo === "E" && a.direccion === undefined) mal(c.id, "el sismo necesita su dirección (X o Y)");
    if (a.tipo === "N") {
      // IG: sin signo, vale para los dos sentidos
      if (a.direccion === undefined) mal(c.id, "la carga nocional necesita su dirección (X o Y)");
      if (typeof a.derivadoDe !== "string" || !caso.has(a.derivadoDe)) mal(c.id, `la carga nocional deriva de un caso que no existe («${String(a.derivadoDe)}»)`);
      if (a.inclinacion !== undefined && !(num(a.inclinacion) && (a.inclinacion as number) > 0 && (a.inclinacion as number) <= INCLINACION_MAXIMA))
        mal(c.id, `la inclinación de la imperfección va en radianes y tiene que ser mayor que 0 y no mayor que ${String(INCLINACION_MAXIMA)}`);
    } else {
      if (a.derivadoDe !== undefined) mal(c.id, "sólo una carga nocional (N) deriva de otro caso");
      if (a.inclinacion !== undefined) mal(c.id, "sólo una carga nocional (N) lleva la inclinación de la imperfección");
    }
  }
  for (const c of casos) {
    const a = (c as unknown as Record<string, unknown>).accion as Record<string, unknown> | undefined;
    if (tipoDe.get(c.id) === "N" && typeof a?.derivadoDe === "string" && caso.has(a.derivadoDe)) {
      const t = tipoDe.get(a.derivadoDe);
      if (t !== "G" && t !== "Q" && t !== "S") mal(c.id, `la carga nocional tiene que derivar de un caso vertical (G, Q o S); ${a.derivadoDe} es ${t ?? "un caso sin acción"}`);
    }
  }
  // Una familia excluyente es de un solo tipo de acción
  const familias = new Map<string, Set<string>>();
  for (const c of casos) {
    const f = (c as unknown as { accion?: { familia?: unknown } }).accion?.familia;
    const t = tipoDe.get(c.id);
    if (typeof f === "string" && t) familias.set(f, (familias.get(f) ?? new Set()).add(t));
  }
  for (const c of casos) {
    const f = (c as unknown as { accion?: { familia?: unknown } }).accion?.familia;
    if (typeof f === "string" && (familias.get(f)?.size ?? 0) > 1) mal(c.id, `la familia «${f}» mezcla tipos de acción (${[...familias.get(f)!].join(", ")})`);
  }
}
