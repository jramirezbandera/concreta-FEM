/**
 * Resultados guardados de la capa de agente (A0): los de un cálculo válido, empaquetados en una
 * cabecera JSON y un bloque binario con los `Float64Array` de cada caso, tal cual (mismos bits).
 * Son derivados del proyecto (regla A2): la CLI los guarda en `.fem/<huella>/` y los reutiliza
 * mientras la huella no cambie.
 *
 * La huella es la del modelo físico, las opciones y la versión del compilador: si el compilador
 * cambia su salida sin cambiar de versión (mientras se desarrolla, o por un descuido), la misma
 * huella da otro modelo analítico, y unos resultados de la malla de antes se leían sobre la de ahora
 * sin ningún aviso (franjas de 1 000 kN·m/m en vez de 20, `docs/fem3d/firma-resultados.md`). Por eso
 * la cabecera lleva también la firma del modelo analítico calculado (`firmaModelo`), y unos
 * resultados sólo se desempaquetan sobre un modelo con la misma firma.
 *
 * Con el análisis modal (VS2), la cabecera lleva además las masas de los diafragmas y los números de
 * cada modo, y el bloque, tras los casos, los vectores de cada modo: su forma y sus fuerzas por
 * diafragma y, desde VS3, los cuatro vectores de su caso (cada modo es un caso base de la combinación
 * espectral).
 *
 * Puro: entra y sale texto y bytes; la CLI los escribe.
 */
import { resultanteAnalitica } from "../compilador/cargas.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import { respuestasModales } from "../motor/espectral.ts";
import type { CargasCaso, EstadisticasCalculo, ModeloAnalitico, ModoVibracion, ResultadoCaso, ResultadoModal } from "../motor/modelo.ts";

export const FORMATO_RESULTADOS = "concreta-fem/resultados@1";

const CAMPOS = ["u", "reacciones", "esfuerzosBarras", "esfuerzosLaminas"] as const;

/**
 * Firma del modelo analítico, sin sus cargas. La estructura es exacta: los ids (también los de los
 * casos), los tipos, las coacciones, la conectividad (los índices de nudos, barras y láminas) y
 * cuántos números hay en cada sitio, con un hash de 64 bits. Los demás números (coordenadas, secciones,
 * materiales…) van en sumas ponderadas por el nombre de su campo, que se comparan con tolerancia: el
 * mismo modelo sale en V8 y en JavaScriptCore con la misma malla pero no con los mismos bits
 * (coordenadas a 1e-12, secciones a 1–2 ulp: `huella.ts`), y la CLI (Bun) guarda resultados que el
 * visor usa en Chrome. Las cargas de cada caso, por su resultante (`resultanteAnalitica`, la del
 * control sin pérdidas): la lista no sirve, porque un motor parte una carga de barra donde el otro
 * no (en la planta circular de G, 19 150 cargas de barra en Bun y 19 098 en Node, con la misma
 * resultante).
 */
export interface FirmaModelo {
  estructura: string;
  /** Por campo: [Σ v·w, Σ |v|·w, n], con w ∈ [1, 2) según el orden del número en el modelo. */
  sumas: Record<string, [number, number, number]>;
  /** Por caso: [Fx, Fy, Fz, Mx, My, Mz, Σ|F|, Σ|M|] de sus cargas, respecto al origen. */
  cargas: number[][];
}

/** Campos cuyos números son índices (exactos, en la estructura). */
const INDICES = new Set(["nudos", "nudo", "barra", "lamina", "maestro", "esclavos", "gdl"]);

/**
 * Tolerancia relativa de las sumas: con números a 1e-12 entre motores, las sumas difieren ≲ 1e-12 de
 * Σ |v|·w; un nudo que se mueve 0,1 mm en una planta de 20 m con 50 000 nudos las mueve ~1e-4/1e6.
 */
const TOL_SUMAS = 1e-10;
/** Tolerancia relativa de la resultante de las cargas de un caso (la del control sin pérdidas es 1e-9). */
const TOL_CARGAS = 1e-9;

/** Por debajo de esto (en valor absoluto), un número que no es un índice cuenta como cero. */
const CERO = 1e-12;

/**
 * ¿Es nulo v: sólo números de |v| ≤ CERO, en listas u objetos, o vacío? Sólo para los offsets de las
 * barras, donde no tener ninguno es lo mismo que tenerlo nulo (no así en `empotramiento`, donde 0 es
 * articulado): el compilador pone un offset de un ulp (−4,4e-16 m) donde en el otro motor no pone
 * ninguno (los pilares circulares de la planta circular de G), y eso no es otro modelo.
 */
function nulo(v: unknown): boolean {
  if (v === null || v === undefined) return true;
  if (typeof v === "number") return Math.abs(v) <= CERO;
  if (Array.isArray(v) || ArrayBuffer.isView(v)) {
    const a = v as ArrayLike<unknown>;
    for (let i = 0; i < a.length; i++) if (!nulo(a[i])) return false;
    return true;
  }
  if (typeof v === "object") return Object.values(v as Record<string, unknown>).every(nulo);
  return false;
}

export function firmaModelo(m: ModeloAnalitico): FirmaModelo {
  // Hash de 64 bits de la estructura, con aritmética entera de 32 bits (exacta en cualquier motor): un
  // SHA-256 del texto de la estructura costaba 0,7–1,4 s en los edificios objetivo, y la firma no
  // tiene que resistir a nadie, sólo distinguir un modelo de otro
  let h1 = 0x811c9dc5;
  let h2 = 0x9747b28c;
  const mezclar = (x: number): void => {
    h1 = Math.imul(h1 ^ x, 0x01000193);
    h2 = Math.imul(h2 ^ x, 0x5bd1e995);
    h2 ^= h2 >>> 15;
  };
  const texto = (t: string): void => {
    mezclar(0x40000000 | t.length);
    for (let i = 0; i < t.length; i++) mezclar(t.charCodeAt(i));
  };
  const [NULO, NUMERO, INDICE, TEXTO, SI, NO, LISTA, OBJETO, FIN] = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const sumas: Record<string, [number, number, number]> = {};
  let k = 0;
  const ir = (v: unknown, campo: string, indice: boolean, s: [number, number, number] | null): void => {
    if (v === null || v === undefined) mezclar(NULO);
    else if (typeof v === "number") {
      if (indice && Number.isInteger(v) && Math.abs(v) < 2 ** 31) {
        mezclar(INDICE);
        mezclar(v | 0);
      } else if (indice || !Number.isFinite(v)) {
        mezclar(INDICE);
        texto(String(v));
      } else {
        mezclar(NUMERO);
        // Peso en [1, 2) por el orden del número: exacto en cualquier motor (aritmética entera)
        const w = 1 + (Math.imul(k++, 0x9e3779b1) >>> 0) / 4294967296;
        const t = s ?? (sumas[campo] ??= [0, 0, 0]);
        t[0] += v * w;
        t[1] += Math.abs(v) * w;
        t[2]++;
      }
    } else if (typeof v === "string") {
      mezclar(TEXTO);
      texto(v);
    } else if (typeof v === "boolean") mezclar(v ? SI : NO);
    else if (Array.isArray(v) || ArrayBuffer.isView(v)) {
      const a = v as ArrayLike<unknown>;
      mezclar(LISTA);
      mezclar(a.length);
      for (let i = 0; i < a.length; i++) ir(a[i], campo, indice, s);
      mezclar(FIN);
    } else if (typeof v === "object") {
      const o = v as Record<string, unknown>;
      // Un offset nulo, como ausente (en `offsets` y en sus extremos i y j)
      const claves = Object.keys(o)
        .filter((c) => o[c] !== undefined && !((c === "offsets" || campo === "offsets") && nulo(o[c])))
        .sort();
      mezclar(OBJETO);
      for (const c of claves) {
        texto(c);
        ir(o[c], c, INDICES.has(c), null);
      }
      mezclar(FIN);
    } else mezclar(0);
  };
  // IG: de un caso derivado, también de quién deriva, en qué GDL y con qué factor (no lleva cargas
  // propias, así que su resultante de abajo es nula)
  ir({ ...m, casos: m.casos.map((c) => (c.derivado ? { id: c.id, derivado: c.derivado } : c.id)) }, "", false, null);
  const cargas = m.casos.map((_, c) => {
    const r = resultanteAnalitica(m, c, [0, 0, 0]);
    return [...r.F, ...r.M, r.escalaF, r.escalaM];
  });
  const hex = (x: number) => (x >>> 0).toString(16).padStart(8, "0");
  return { estructura: hex(h1) + hex(h2), sumas, cargas };
}

/** null si las dos firmas son del mismo modelo; si no, en qué difieren. */
export function difiereFirma(a: FirmaModelo, b: FirmaModelo): string | null {
  if (a.estructura !== b.estructura) return "la malla, la conectividad o los casos del modelo no son los mismos";
  const campos = new Set([...Object.keys(a.sumas), ...Object.keys(b.sumas)]);
  for (const c of [...campos].sort()) {
    const [x, y] = [a.sumas[c], b.sumas[c]];
    if (!x || !y || x[2] !== y[2]) return `los valores de «${c}» del modelo no son los mismos`;
    // Más un suelo de 1e-11 por número: lo que difiere a 1e-12 un número de |v| < 1 (una coordenada junto al origen)
    if (!(Math.abs(x[0] - y[0]) <= TOL_SUMAS * Math.max(x[1], y[1]) + 1e-11 * x[2])) return `los valores de «${c}» del modelo no son los mismos`;
  }
  if (a.cargas.length !== b.cargas.length) return "los casos del modelo no son los mismos";
  for (let k = 0; k < a.cargas.length; k++) {
    const [x, y] = [a.cargas[k]!, b.cargas[k]!];
    const [eF, eM] = [Math.max(x[6]!, y[6]!), Math.max(x[7]!, y[7]!)];
    const dF = Math.hypot(x[0]! - y[0]!, x[1]! - y[1]!, x[2]! - y[2]!);
    const dM = Math.hypot(x[3]! - y[3]!, x[4]! - y[4]!, x[5]! - y[5]!);
    if (!(dF <= TOL_CARGAS * eF + 1e-12) || !(dM <= TOL_CARGAS * eM + 1e-12) || !(Math.abs(x[6]! - y[6]!) <= TOL_CARGAS * eF + 1e-12)) return `las cargas del caso ${k + 1} del modelo no son las mismas`;
  }
  return null;
}

export interface CabeceraResultados {
  formato: typeof FORMATO_RESULTADOS;
  /** Huella de compilación del proyecto calculado. */
  huella: string;
  /** Firma del modelo analítico calculado: unos resultados sólo valen para un modelo con la misma. */
  modelo: FirmaModelo;
  casos: { id: string; equilibrio: { fuerzas: number; momentos: number }; residuo: number; /** SO: la resultante de las cargas y el trabajo P·δ (`CargasCaso`, con listas). */ cargas: CargasCabecera }[];
  /** Longitud de cada vector de un caso; en el bloque, los de cada caso van seguidos en este orden. */
  longitudes: Record<(typeof CAMPOS)[number], number>;
  estadisticas: EstadisticasCalculo;
  /** Diagnósticos del cálculo (avisos), ya con los ids físicos. */
  diagnosticos: Diagnostico[];
  /** VS2: el análisis modal, si el modelo lo pide. Los vectores de cada modo van en el bloque, tras los casos. */
  modal?: CabeceraModal;
}

/**
 * El análisis modal sin los vectores de sus modos, que van en el bloque: de cada uno, forma y fuerzas
 * (3 por diafragma), con la masa en los nudos (VS6) sus fuerzas de inercia (2 por nudo con masa) y los
 * vectores de su caso (`CAMPOS`, con las `longitudes` de los casos), en este orden; detrás de los modos,
 * los complementos.
 */
export type CabeceraModal = Omit<ResultadoModal, "modos" | "complementos" | "nudosMasa" | "alternativa"> & {
  /** ES4: los modos con las escaleras dentro, detrás de los demás en el bloque, y lo que mide el anejo de cada uno. */
  alternativa?: CabeceraModal;
  anejo?: number;
  /** Sus modos no llevan los vectores del modelo, sólo el anejo (el tercer análisis de `motor/alternativa.ts`). */
  soloAnejo?: true;
  modos: ModoCabecera[];
  complementos?: ModoCabecera[];
  nudosMasa?: number[];
  /** VS3: cada modo lleva los vectores de un caso. Unos resultados sin esto son de antes y no valen. */
  vectores: "caso";
};

type ModoCabecera = Omit<ModoVibracion, "forma" | "fuerzas" | "inercia" | "anejo" | "cargas" | (typeof CAMPOS)[number]> & { cargas: CargasCabecera };

/** SO: `CargasCaso` con su `pdelta` como lista, para la cabecera JSON. */
export interface CargasCabecera {
  F: number[];
  zF: number[];
  Fapoyos: number[];
  zFapoyos: number[];
  pdelta: number[];
}

const aCabecera = (c: CargasCaso): CargasCabecera => ({ F: [...c.F], zF: [...c.zF], Fapoyos: [...c.Fapoyos], zFapoyos: [...c.zFapoyos], pdelta: Array.from(c.pdelta) });

/** Las cargas de una cabecera, o null si no tienen el formato (los guardó una versión anterior). */
function deCabecera(c: unknown): CargasCaso | null {
  if (!c || typeof c !== "object") return null;
  const x = c as Partial<CargasCabecera>;
  const par = (a: unknown): a is [number, number] => Array.isArray(a) && a.length === 2;
  if (!Array.isArray(x.F) || x.F.length !== 3 || !par(x.zF) || !par(x.Fapoyos) || !par(x.zFapoyos) || !Array.isArray(x.pdelta)) return null;
  return { F: [x.F[0]!, x.F[1]!, x.F[2]!], zF: [x.zF[0], x.zF[1]], Fapoyos: [x.Fapoyos[0], x.Fapoyos[1]], zFapoyos: [x.zFapoyos[0], x.zFapoyos[1]], pdelta: Float64Array.from(x.pdelta) };
}

type Longitudes = Record<(typeof CAMPOS)[number], number>;

/** Lo que mide en el bloque cada modo de un análisis: sus vectores de diafragmas y nudos, los de un caso y su anejo. */
const largoModo = (m: Pick<ResultadoModal, "diafragmas">, nudosMasa: number, anejo: number, longitudes: Longitudes): number => 6 * m.diafragmas.length + 2 * nudosMasa + CAMPOS.reduce((s, k) => s + longitudes[k], 0) + anejo;

function empaquetarModal(modal: ResultadoModal, longitudes: Longitudes, datos: Float64Array, desde: number): CabeceraModal {
  const nd3 = 3 * modal.diafragmas.length;
  const ni = 2 * (modal.nudosMasa?.length ?? 0);
  const anejo = modal.modos[0]?.anejo?.length ?? 0;
  const porModo = largoModo(modal, ni / 2, anejo, longitudes);
  respuestasModales(modal).forEach((m, i) => {
    if (m.forma.length !== nd3 || m.fuerzas.length !== nd3 || (m.inercia?.length ?? 0) !== ni || (m.anejo?.length ?? 0) !== anejo || CAMPOS.some((campo) => m[campo].length !== longitudes[campo])) throw new Error(`El modo ${i + 1} no tiene los vectores del tamaño de los de los casos`);
    let o = desde + i * porModo;
    datos.set(m.forma, o);
    datos.set(m.fuerzas, o + nd3);
    o += 2 * nd3;
    if (m.inercia) datos.set(m.inercia, o);
    o += ni;
    for (const campo of CAMPOS) {
      datos.set(m[campo], o);
      o += longitudes[campo];
    }
    if (m.anejo) datos.set(m.anejo, o);
  });
  const deModo = ({ forma: _f, fuerzas: _q, inercia: _i, anejo: _a, u: _u, reacciones: _r, esfuerzosBarras: _b, esfuerzosLaminas: _l, cargas, ...resto }: ModoVibracion): ModoCabecera => ({ ...resto, cargas: aCabecera(cargas) });
  const { modos, complementos, nudosMasa, alternativa: _alt, ...resto } = modal;
  return { ...resto, modos: modos.map(deModo), ...(complementos ? { complementos: complementos.map(deModo) } : {}), ...(nudosMasa ? { nudosMasa: Array.from(nudosMasa) } : {}), ...(anejo ? { anejo } : {}), vectores: "caso" };
}

function desempaquetarModal(cm: CabeceraModal, longitudes: Longitudes, datos: Float64Array, desde: number, cargas: readonly CargasCaso[]): ResultadoModal {
  const { vectores: _v, modos, complementos, nudosMasa, anejo = 0, alternativa: _alt, soloAnejo: _solo, ...resto } = cm;
  const nd3 = 3 * cm.diafragmas.length;
  const ni = 2 * (nudosMasa?.length ?? 0);
  const porModo = largoModo(cm, ni / 2, anejo, longitudes);
  const respuestas = [...modos, ...(complementos ?? [])].map((m, i): ModoVibracion => {
    let o = desde + i * porModo;
    const [forma, fuerzas] = [datos.slice(o, o + nd3), datos.slice(o + nd3, o + 2 * nd3)];
    o += 2 * nd3;
    const inercia = ni ? datos.slice(o, o + ni) : undefined;
    o += ni;
    const r = {} as Record<(typeof CAMPOS)[number], Float64Array>;
    for (const campo of CAMPOS) {
      r[campo] = datos.slice(o, o + longitudes[campo]);
      o += longitudes[campo];
    }
    return { ...m, forma, fuerzas, ...(inercia ? { inercia } : {}), ...r, ...(anejo ? { anejo: datos.slice(o, o + anejo) } : {}), cargas: cargas[i]! };
  });
  return {
    ...resto,
    modos: respuestas.slice(0, modos.length),
    ...(complementos ? { complementos: respuestas.slice(modos.length) } : {}),
    ...(nudosMasa ? { nudosMasa: Uint32Array.from(nudosMasa) } : {}),
  };
}

/** Los análisis modales de unos resultados o de su cabecera: el del modelo y, detrás, el de su alternativa. */
const analisis = <T extends { alternativa?: T }>(m: T | undefined): T[] => (m ? [m, ...analisis(m.alternativa)] : []);
/** El primero, con los demás uno dentro de otro. */
const encadenar = <T extends { alternativa?: T }>(l: readonly T[]): T | undefined => l.reduceRight<T | undefined>((dentro, m) => (dentro ? { ...m, alternativa: dentro } : m), undefined);
const SIN_VECTORES: Longitudes = { u: 0, reacciones: 0, esfuerzosBarras: 0, esfuerzosLaminas: 0 };
/** Lo que miden los vectores de los modos de un análisis: los de los casos o, si sólo lleva su anejo, nada. */
const longitudesDe = (m: ResultadoModal, longitudes: Longitudes): Longitudes => (m.modos.length && m.modos[0]!.u.length === 0 ? SIN_VECTORES : longitudes);
const largoBloque = (m: ResultadoModal, longitudes: Longitudes): number => respuestasModales(m).length * largoModo(m, m.nudosMasa?.length ?? 0, m.modos[0]?.anejo?.length ?? 0, longitudes);

const LITTLE_ENDIAN = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

/** Empaqueta los resultados de `modelo` (el modelo analítico que se calculó). */
export function empaquetarResultados(
  huella: string,
  modelo: ModeloAnalitico,
  casos: readonly ResultadoCaso[],
  estadisticas: EstadisticasCalculo,
  diagnosticos: Diagnostico[],
  modal?: ResultadoModal,
): { cabecera: CabeceraResultados; bytes: Uint8Array } {
  if (!LITTLE_ENDIAN) throw new Error("Los resultados se guardan en little-endian y esta máquina no lo es");
  const c0 = casos[0];
  const longitudes = { u: c0?.u.length ?? 0, reacciones: c0?.reacciones.length ?? 0, esfuerzosBarras: c0?.esfuerzosBarras.length ?? 0, esfuerzosLaminas: c0?.esfuerzosLaminas.length ?? 0 };
  const porCaso = CAMPOS.reduce((s, k) => s + longitudes[k], 0);
  const modales = analisis(modal);
  const datos = new Float64Array(porCaso * casos.length + modales.reduce((s, m) => s + largoBloque(m, longitudesDe(m, longitudes)), 0));
  casos.forEach((c, k) => {
    let o = k * porCaso;
    for (const campo of CAMPOS) {
      if (c[campo].length !== longitudes[campo]) throw new Error(`El caso ${c.id} tiene ${c[campo].length} valores de ${campo} y el primero ${longitudes[campo]}`);
      datos.set(c[campo], o);
      o += longitudes[campo];
    }
  });
  let desde = porCaso * casos.length;
  const cabeceras = modales.map((m) => {
    const suyas = longitudesDe(m, longitudes);
    const c = empaquetarModal(m, suyas, datos, desde);
    desde += largoBloque(m, suyas);
    return suyas === SIN_VECTORES && longitudes.u > 0 ? { ...c, soloAnejo: true as const } : c;
  });
  const cabeceraModal: CabeceraModal | undefined = encadenar(cabeceras);
  return {
    cabecera: {
      formato: FORMATO_RESULTADOS,
      huella,
      modelo: firmaModelo(modelo),
      casos: casos.map((c) => ({ id: c.id, equilibrio: c.equilibrio, residuo: c.residuo, cargas: aCabecera(c.cargas) })),
      longitudes,
      estadisticas,
      diagnosticos,
      ...(cabeceraModal ? { modal: cabeceraModal } : {}),
    },
    bytes: new Uint8Array(datos.buffer),
  };
}

/**
 * Los casos de unos resultados guardados, si son de `modelo` (el modelo analítico de la compilación
 * de ahora); si no, el motivo: la cabecera y los bytes no casan, o son de otro modelo analítico
 * aunque la huella sea la misma (o no llevan su firma: los guardó una versión anterior). Con ellos,
 * el análisis modal, si el modelo lo pide (y si lo pide y no lo llevan, no valen).
 */
export function desempaquetarResultados(cabecera: CabeceraResultados, bytes: Uint8Array, modelo: ModeloAnalitico): { casos: ResultadoCaso[]; modal?: ResultadoModal } | { motivo: string } {
  if (cabecera.formato !== FORMATO_RESULTADOS || !LITTLE_ENDIAN) return { motivo: "no tienen el formato de esta versión" };
  const f = cabecera.modelo as Partial<FirmaModelo> | undefined;
  if (!f || typeof f.estructura !== "string" || typeof f.sumas !== "object" || f.sumas === null || !Array.isArray(f.cargas)) return { motivo: "no llevan la firma del modelo calculado (los guardó una versión anterior)" };
  const otro = difiereFirma(f as FirmaModelo, firmaModelo(modelo));
  if (otro) return { motivo: `son de otro modelo analítico: ${otro}` };
  const porCaso = CAMPOS.reduce((s, k) => s + cabecera.longitudes[k], 0);
  const cm = cabecera.modal;
  if (!!modelo.modal !== !!cm) return { motivo: cm ? "llevan un análisis modal que el modelo no pide" : "no llevan los modos de vibración que pide el modelo" };
  if (cm && !(Array.isArray(cm.modos) && Array.isArray(cm.diafragmas) && cm.vectores === "caso")) return { motivo: "su análisis modal no tiene el formato de esta versión (cada modo lleva ahora los vectores de un caso)" };
  // SO: la resultante de las cargas y el trabajo P·δ de cada caso y de cada modo
  const cargasCasos = cabecera.casos.map((c) => deCabecera(c.cargas));
  const modales = analisis(cm);
  const cargasModos = modales.map((x) => [...x.modos, ...(x.complementos ?? [])].map((m) => deCabecera(m.cargas)));
  if (cargasCasos.some((c) => c === null) || cargasModos.flat().some((c) => c === null)) return { motivo: "no llevan la resultante de las cargas y el trabajo P·δ de cada caso (los guardó una versión anterior al segundo orden, o a la R6, que separa lo que cae en los apoyos)" };
  const largos = modales.map((x) => (x.modos.length + (x.complementos?.length ?? 0)) * largoModo(x, x.nudosMasa?.length ?? 0, x.anejo ?? 0, x.soloAnejo ? SIN_VECTORES : cabecera.longitudes));
  if (bytes.byteLength !== 8 * largos.reduce((s, x) => s + x, porCaso * cabecera.casos.length)) return { motivo: "resultados.bin no casa con su cabecera" };
  // Copia alineada: los bytes de un fichero no tienen por qué empezar en múltiplo de 8
  const datos = new Float64Array(bytes.slice().buffer);
  const modal = encadenar(modales.map((x, i) => desempaquetarModal(x, x.soloAnejo ? SIN_VECTORES : cabecera.longitudes, datos, porCaso * cabecera.casos.length + largos.slice(0, i).reduce((s, y) => s + y, 0), cargasModos[i] as CargasCaso[])));
  return {
    ...(modal ? { modal } : {}),
    casos: cabecera.casos.map((c, k) => {
      let o = k * porCaso;
      const r = {} as Record<(typeof CAMPOS)[number], Float64Array>;
      for (const campo of CAMPOS) {
        r[campo] = datos.slice(o, o + cabecera.longitudes[campo]);
        o += cabecera.longitudes[campo];
      }
      return { id: c.id, ...r, equilibrio: c.equilibrio, residuo: c.residuo, cargas: cargasCasos[k]! };
    }),
  };
}
