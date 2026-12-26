/**
 * Tablas del editor (V2a, `docs/fem3d/visor.md` §6.2; V2b, §7.2): plantas, ejes (I2), materiales,
 * secciones, pilares, vigas, forjados (losas macizas, reticulares y paños unidireccionales, con su
 * tipo, como los paños de CYPECAD), muros, apoyos, apoyos lineales, casos y cargas (con los empujes). Cada tabla pasa de un objeto del modelo físico a una fila de
 * textos (`fila`) y de una fila a un objeto (`objeto`); escribir en una celda, pegar desde Excel y
 * copiar a Excel usan las mismas dos funciones, así que lo que se ve es lo que se guarda.
 *
 * - Ida y vuelta: `objeto(fila(o))` es `o` para todo lo que la tabla edita.
 * - Lo que la tabla no edita (un perfil I del catálogo) se conserva del objeto anterior (`base`), y
 *   una fila nueva no puede crearlo. Desde V2b es lo único: lo demás se ve y se edita.
 * - Las columnas que no aplican a la variante de una fila (el D de una sección rectangular) tienen
 *   que estar vacías: así un dato no se pierde en silencio.
 *
 * Puro: sin IO.
 */
import type { AbacosPilares, AccionCaso, ApoyoFisico, BordeEscalera, Escalera, ExceptoBorde, ApoyoLineal, Barra, CargaFisica, CasoFisico, EjeReplanteo, Fachada, Faldon, Losa, Material, ModeloFisico, Muro, PanoUnidireccional, Pilar, Planta, Procedencia, Relleno, Seccion, Vec2, Viga } from "../compilador/fisico.ts";
import { gammaMaterial } from "../agente/sensatez.ts";
import { cotasPlantas } from "../compilador/cotas.ts";
import { CLASES_MADERA, type ClaseMadera } from "../secciones/madera.ts";
import { plantasDeMadera } from "../compilador/diafragma.ts";
import { esFabrica } from "../compilador/fabrica.ts";
import { admiteMaterial, piezaDeSeccion } from "../compilador/materialesPieza.ts";
import { losaCimentacionMuro, losaCimentacionPilar } from "../compilador/cimentacion.ts";
import { resolverOpciones } from "../compilador/fisico.ts";
import { PIEZAS_FABRICA } from "../normas/cteFabrica.ts";
import { PUNTOS_FIJOS } from "../compilador/puntoFijo.ts";
import { tabicasEnForma, TRAMOS } from "../compilador/plantaEscalera.ts";
import { seccionVigueta } from "../compilador/vigueta.ts";
import { CHAPAS, espesoresChapa, perfilChapa } from "../secciones/chapas.ts";
import { leerChapa, textoChapa } from "./chapas.ts";
import { BOVEDILLA_POR_DEFECTO, BOVEDILLAS, CASETON_POR_DEFECTO, CASETONES, pesoReticular, pesoUnidireccional, desglosePano, viguetaPesable, type Bovedilla, type Caseton, type DesglosePeso } from "../compilador/pesoForjado.ts";
import { describirCaso } from "./casos.ts";
import { conCambiosCota, moverCota, type CambioCota } from "./plantas.ts";
import { describirMaterial, describirSeccion } from "./gestores.ts";
import { Lector, LONGITUD_MAXIMA, leerNumero, leerPlano, textoPlano, textoBooleano, textoClaves, textoGdl, textoGrupos, textoNumero, textoPoligonos, textoPuntos, textoVector, type ErrorCelda, type Fila } from "./celdas.ts";
import { indiceIds, lista, type Coleccion, type Objeto } from "./referencias.ts";

export const TABLAS = ["plantas", "ejes", "materiales", "secciones", "pilares", "vigas", "barras", "forjados", "faldones", "fachadas", "muros", "murosFabrica", "escaleras", "apoyos", "apoyosLineales", "casos", "cargas"] as const;
export type NombreTabla = (typeof TABLAS)[number];

export interface Columna {
  clave: string;
  titulo: string;
  /**
   * UI2-11: el nombre en Propiedades, si el título de la columna es una abreviatura o un nombre del
   * fichero («lib. base», «pp», «id»): allí hay sitio. La hoja sigue con el título corto.
   */
  nombre?: string;
  unidad?: string;
  /** Qué va en la celda y en qué formato. */
  ayuda?: string;
  /** Sólo se ve: sale del modelo. */
  calculada?: boolean;
  /**
   * Sale del modelo, pero se puede escribir: cambia otros campos (la cota de una planta mueve su
   * forjado, `moverCota`). Al pegar no cuenta, como una calculada.
   */
  derivada?: boolean;
  /**
   * Los valores que admite (una lista cerrada o los ids de otra colección), para elegirlos en un
   * desplegable; la celda se sigue pudiendo escribir y pegar. En una columna opcional, la primera
   * es «» (sin dar: el valor por defecto).
   */
  opciones?: (ctx: Contexto, f?: Fila) => readonly Opcion[];
  /**
   * GE: la lista de la que elige la columna (`opciones` son sus ids), para que la interfaz ofrezca
   * «Nueva…» y «Editar…» junto a ellas. Sólo las que tienen gestor (GE1: secciones y materiales;
   * GE2: casos; GE3: plantas).
   */
  referencia?: "secciones" | "materiales" | "casos" | "plantas";
  /** Lo que vale si se deja vacía, en texto («7,5 = γ·canto»), para que el inspector lo diga (`ficha.ts`). */
  defecto?: (f: Fila, ctx: Contexto) => string | undefined;
}

/** Una opción de un desplegable: el texto de la celda y, si es otro, lo que se ve en la lista. */
export interface Opcion {
  valor: string;
  texto?: string;
}

/** Las opciones con el valor actual delante si no está entre ellas (escrito o pegado), para que se vea lo que hay. */
export function conActual(opciones: readonly Opcion[], valor: string): readonly Opcion[] {
  return opciones.some((o) => o.valor === valor) ? opciones : [{ valor, texto: valor || "—" }, ...opciones];
}

/** Lo leído de una fila; `coleccion`, la lista del modelo en que va (en una tabla de varias, como Forjados). */
export type Lectura = { ok: true; objeto: Objeto; coleccion?: Coleccion } | { ok: false; errores: ErrorCelda[] };

/** Lo que una tabla necesita del modelo: de qué colección es un id. */
export interface Contexto {
  modelo: ModeloFisico;
  coleccionDe(id: string): Coleccion | undefined;
}

export function contexto(modelo: ModeloFisico): Contexto {
  const idx = indiceIds(modelo);
  return { modelo, coleccionDe: (id) => idx.get(id)?.coleccion };
}

export interface DefTabla {
  nombre: NombreTabla;
  titulo: string;
  /**
   * Las listas del modelo que enseña, en este orden. Casi todas, una; Forjados, las losas (macizas y
   * reticulares) y los paños unidireccionales, porque para el ingeniero son la misma cosa con otro
   * tipo. En una de varias, `objeto` dice en cuál va cada fila.
   */
  colecciones: readonly Coleccion[];
  /** Prefijo de los ids nuevos. */
  prefijo: string;
  /** El prefijo de un id nuevo según la fila (Forjados: «F» para un unidireccional, como Renumerar). */
  prefijoDe?(f: Fila): string;
  /**
   * Los objetos de su lista que son suyos, si no lo son todos: los muros de fábrica van en su tabla,
   * aparte de los de hormigón, aunque en el modelo estén juntos (`muros`).
   */
  suyo?(o: Objeto, m: ModeloFisico): boolean;
  columnas: readonly Columna[];
  fila(o: Objeto, ctx: Contexto): Fila;
  objeto(f: Fila, ctx: Contexto, base?: Objeto): Lectura;
  /** Las plantas en las que se ve el objeto (null: en todas, como las plantas o los casos). */
  plantas(o: Objeto, ctx: Contexto): string[] | null;
  /** ¿La columna aplica a la fila? Lo que no aplica va vacío y la hoja lo apaga (Forjados: según su tipo). Sin ella, todas. */
  aplica?(clave: string, f: Fila): boolean;
  /** ¿Sobra la columna en la ficha con este modelo si está vacía? (La «medida» de una carga, sin losas inclinadas.) */
  sobra?(clave: string, ctx: Contexto, f?: Fila): boolean;
  /**
   * ¿La columna es obligatoria en la fila aunque la tabla la deje vacía? Lo que la tabla exige ya se
   * sabe leyéndola (`ficha.ts`); esto es lo que exige después el compilador (el pp de un reticular
   * con casetón perdido, C4-i).
   */
  obligatoria?(clave: string, f: Fila, ctx: Contexto): boolean;
  /**
   * La fila con `valor` escrito en `clave`. Por defecto, sólo esa celda; en Forjados, cambiar el tipo (o
   * poner o quitar la sección de la vigueta)
   * vacía lo que deja de aplicar y el pp (que es otro en cada tipo), para no arrastrar un dato que ya
   * no significa lo mismo.
   */
  conValor?(f: Fila, clave: string, valor: string): Fila;
  /**
   * Lo que una fila cambia además de su objeto (UI-15, Plantas: la altura de su tramo de debajo, que
   * el modelo guarda en la planta de debajo como «altura hasta la de encima»). Cada cambio, el
   * objeto entero de otra fila con un campo nuevo.
   */
  ademas?(f: Fila, ctx: Contexto, base?: Objeto): { ok: true; cambios: { id: string; campo: string; valor: unknown }[] } | { ok: false; errores: ErrorCelda[] };
}

/** La fila con `valor` escrito en `clave`, con lo que la tabla haga al cambiarla (`DefTabla.conValor`). */
export function filaConValor(def: DefTabla, f: Fila, clave: string, valor: string): Fila {
  return def.conValor ? def.conValor(f, clave, valor) : { ...f, [clave]: valor };
}

// ─── Utilidades ─────────────────────────────────────────────────────────────────────────────────

const n = (v: number | undefined | null): string => (v === undefined || v === null ? "" : textoNumero(v));
const s = (v: string | undefined): string => v ?? "";

/** Quita las claves con undefined (para que la ida y vuelta dé el mismo objeto). */
function limpio<T extends Record<string, unknown>>(o: T): T {
  const r: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) if (v !== undefined) r[k] = v;
  return r as T;
}

const resultado = (L: Lector, o: Record<string, unknown>): Lectura => (L.errores.length ? { ok: false, errores: L.errores } : { ok: true, objeto: limpio(o) as Objeto });

const GDL = "seis cifras 1 o 0, en el orden N Vy Vz T My Mz («000011»)";
/** La unión del extremo de una viga o de una barra: lo que libera (herramienta «Uniones»). */
const UNION = `empotrada (vacío) o lo que el extremo deja libre: ${GDL}; articulada, los dos giros de flexión`;
const UNIONES = (): readonly Opcion[] => [
  { valor: "", texto: "Empotrada" },
  { valor: "000011", texto: "Articulada" },
  { valor: "000111", texto: "Articulada y sin torsión" },
];
/** La unión de un tramo de pilar con su nudo: por defecto, rígida (el pilar es continuo). */
const UNION_PILAR = `rígida (vacío) o lo que el pilar deja libre en ese extremo: ${GDL}; articulada, los dos giros de flexión`;
const UNIONES_PILAR = (): readonly Opcion[] => UNIONES().map((o) => (o.valor ? o : { valor: "", texto: "Rígida" }));
const COARTADOS = "seis cifras 1 o 0, en el orden ux uy uz rx ry rz («111111»)";

/** Plantas entre dos (las de un pilar), en el orden del modelo. */
function rango(m: ModeloFisico, desde: unknown, hasta: unknown): string[] {
  const ids = m.plantas.map((p) => p.id);
  const a = ids.indexOf(desde as string);
  const b = ids.indexOf(hasta as string);
  return a < 0 || b < 0 ? [] : ids.slice(Math.min(a, b), Math.max(a, b) + 1);
}

/**
 * Lo que se ve en la lista de los valores del fichero que se escriben sin tilde (`auditoria-ui.md`,
 * C-29). El valor guardado no cambia, y la celda admite las dos formas (`Lector.opcion`).
 */
const TEXTO_FIJAS: Readonly<Record<string, string>> = { sotano: "sótano", rigido: "rígido", hormigon: "hormigón", instantanea: "instantánea", cimentacion: "cimentación", escalon: "escalón" };

/** Opciones de una lista cerrada; con `defecto`, la columna es opcional y la vacía va primero. */
const fijas =
  (valores: readonly string[], defecto?: string) =>
  (): readonly Opcion[] => [...(defecto === undefined ? [] : [{ valor: "", texto: `(${defecto})` }]), ...valores.map((valor) => (TEXTO_FIJAS[valor] ? { valor, texto: TEXTO_FIJAS[valor] } : { valor }))];

/** Las plantas, de arriba abajo como en el modelo, con su cota. */
function opcionesPlantas(ctx: Contexto): Opcion[] {
  const cotas = cotasPlantas(ctx.modelo.plantas);
  return ctx.modelo.plantas.map((p, i) => {
    const z = cotas[i];
    return { valor: p.id, texto: `${p.id}${p.nombre ? ` · ${p.nombre}` : ""}${z === null || z === undefined ? "" : ` (${z > 0 ? "+" : ""}${z.toFixed(2).replace(".", ",")} m)`}` };
  });
}

/**
 * GE: las secciones o los materiales, con lo que es cada uno («P30x30 · rect. 30 × 30 · HA-30»), y
 * la columna marcada para que la interfaz ofrezca crear y editar.
 */
const secciones_ = (defecto?: string) =>
  (ctx: Contexto): Opcion[] => [...(defecto === undefined ? [] : [{ valor: "", texto: `(${defecto})` }]), ...ctx.modelo.secciones.map((x) => ({ valor: x.id, texto: `${x.id} · ${describirSeccion(x)}` }))];
/** GE2: los casos, con su nombre y lo que son para las combinaciones («W+X · Viento +X · W · viento +X · familia W»). */
const casos_ = (defecto?: string) =>
  (ctx: Contexto): Opcion[] => [
    ...(defecto === undefined ? [] : [{ valor: "", texto: `(${defecto})` }]),
    // R-32: sin repetir el código de la acción cuando es el id («G · G · peso propio» → «G · peso propio»)
    ...(ctx.modelo.casos ?? []).map((x) => {
      const d = describirCaso(x);
      return { valor: x.id, texto: `${x.id}${x.nombre ? ` · ${x.nombre}` : ""} · ${x.accion && x.accion.tipo === x.id ? d.slice(x.id.length + 3) : d}` };
    }),
  ];
/** Los materiales, sólo los que valen: con la fila, los que admite su pieza (`materialesPieza.ts`). */
const materiales_ = (defecto: string | undefined, vale: (m: Material, f: Fila | undefined) => boolean) =>
  (ctx: Contexto, f?: Fila): Opcion[] => [...(defecto === undefined ? [] : [{ valor: "", texto: `(${defecto})` }]), ...ctx.modelo.materiales.filter((x) => vale(x, f)).map((x) => ({ valor: x.id, texto: `${x.id} · ${describirMaterial(x)}` }))];

/**
 * LC-c: la losa de cimentación en la que arranca el pilar o el muro de la fila, o undefined (también
 * si la fila no se lee). Con la base vacía, el compilador lo apoya en ella, no en el terreno.
 */
function losaBajo(ctx: Contexto, f: Fila, tabla: "pilares" | "muros"): string | undefined {
  if (!(ctx.modelo.losas ?? []).some((l) => l.cimentacion !== undefined)) return undefined;
  const r = (tabla === "pilares" ? pilares : muros).objeto({ ...f, base: "" }, ctx);
  if (!r.ok) return undefined;
  const eps = resolverOpciones().epsSnap;
  const l = tabla === "pilares" ? losaCimentacionPilar(ctx.modelo, r.objeto as unknown as Pilar, eps) : losaCimentacionMuro(ctx.modelo, r.objeto as unknown as Muro, eps);
  return l?.id;
}

/** Lo que vale la base vacía: apoyada en su losa de cimentación o empotrada. */
const baseDefecto = (losa: string | undefined) => (losa ? `sobre la losa ${losa}` : "empotrado");

const id: Columna = { clave: "id", titulo: "id", nombre: "Referencia", ayuda: "único en todo el modelo; vacío en una fila nueva: se pone solo" };
const nombre: Columna = { clave: "nombre", titulo: "nombre" };

// ─── Plantas ────────────────────────────────────────────────────────────────────────────────────

const plantas: DefTabla = {
  nombre: "plantas",
  titulo: "Plantas",
  colecciones: ["plantas"],
  prefijo: "N",
  columnas: [
    id,
    nombre,
    {
      clave: "tipo",
      titulo: "tipo",
      ayuda: "Cubierta: no avisa si le falta la sobrecarga de uso. Sótano: queda por debajo de la ±0,00. Escalón: un forjado muy cerca del de debajo (dos cubiertas a distinta altura), sin aviso por su poca altura",
      opciones: fijas(["planta", "sotano", "cubierta", "escalon"], "planta"),
    },
    {
      clave: "altura",
      titulo: "altura",
      nombre: "Altura de la planta",
      unidad: "m",
      ayuda: "De la cara superior del forjado de debajo a la de éste; la más baja no tiene. En una fila nueva, que va abajo del todo, la que la separa de la de encima",
    },
    {
      clave: "cota",
      titulo: "cota",
      unidad: "m",
      derivada: true,
      ayuda: "La de la cara superior del forjado. Al cambiarla se mueve sólo este forjado: cambian su altura y la de la planta de encima. Con 0, esta planta pasa a ser la ±0,00",
    },
    {
      clave: "diafragma",
      titulo: "diafragma",
      ayuda: "Rígido: el forjado no se deforma en su plano, lo normal en un forjado de hormigón continuo. Ninguno: lo atan sólo la losa o las vigas; para plantas sin forjado continuo, con huecos grandes o muy alargadas. Automático: rígido en todas salvo en la más baja, donde arrancan los pilares",
      opciones: (ctx, f) => {
        const ps = ctx.modelo.plantas;
        const id = (f?.id ?? "").trim();
        const auto = !id ? "automático" : ps[ps.length - 1]?.id === id ? "automático: ninguno, es la más baja" : plantasDeMadera(ctx.modelo).has(id) ? "automático: ninguno, es de madera" : "automático: rígido";
        return [{ valor: "", texto: `(${auto})` }, ...fijas(["rigido", "ninguno"])()];
      },
    },
  ],
  fila(o, ctx) {
    const p = o as unknown as Planta;
    const i = ctx.modelo.plantas.findIndex((x) => x.id === p.id);
    const cota = i >= 0 ? cotasPlantas(ctx.modelo.plantas)[i] : null;
    // UI-15: la altura de su tramo de debajo, que el modelo guarda en la planta de debajo
    const altura = i < 0 ? p.altura : (ctx.modelo.plantas[i + 1]?.altura ?? null);
    return { id: p.id, nombre: s(p.nombre), tipo: s(p.tipo), altura: n(altura), cota: n(cota === null || cota === undefined ? null : Math.round(cota * 1e9) / 1e9), diafragma: s(p.diafragma) };
  },
  objeto(f, ctx, base) {
    const L = new Lector(f);
    // La suya («hasta la de encima») no está en su fila: la de una planta que ya hay se queda (la
    // cambia la fila de la de encima, `ademas`); una nueva va abajo del todo y su celda es esa
    const ya = ctx.modelo.plantas.find((x) => x.id === (base?.id ?? (f.id ?? "").trim())) ?? (base as unknown as Planta | undefined);
    const o = {
      ...base,
      id: L.texto("id") ?? "",
      nombre: L.texto("nombre"),
      tipo: L.opcion("tipo", ["planta", "sotano", "cubierta", "escalon"] as const),
      altura: ya ? ya.altura : (L.numero("altura", { mayorQue: 0 }) ?? null),
      diafragma: L.opcion("diafragma", ["rigido", "ninguno"] as const),
    };
    // La cota escrita cambia su altura y su tipo (los de las demás, en `ademas`)
    const cambios = cambiosCota(f, ctx, base ? ya : undefined, L);
    return resultado(L, cambios ? { ...conCambiosCota({ ...o, id: ya!.id }, cambios), id: o.id } : o);
  },
  ademas(f, ctx, base) {
    if (!base) return { ok: true, cambios: [] };
    const cota = cambiosCota(f, ctx, ctx.modelo.plantas.find((x) => x.id === base.id), new Lector(f));
    if (cota) return { ok: true, cambios: cota.filter((c) => c.id !== base.id) };
    // Sólo si la celda se escribió: sin ella (pegar unas columnas), la altura no se toca
    if (f.altura === undefined) return { ok: true, cambios: [] };
    const ps = ctx.modelo.plantas;
    const i = ps.findIndex((x) => x.id === base.id);
    const abajo = i < 0 ? undefined : ps[i + 1];
    const L = new Lector(f);
    const v = L.numero("altura", { mayorQue: 0 }) ?? null;
    if (L.errores.length) return { ok: false, errores: L.errores };
    if (v === (abajo?.altura ?? null)) return { ok: true, cambios: [] };
    if (!abajo) return { ok: false, errores: [{ columna: "altura", mensaje: "la planta más baja no tiene tramo debajo" }] };
    if (v === null) return { ok: false, errores: [{ columna: "altura", mensaje: `falta: la altura del tramo de ${abajo.id} a ${base.id}` }] };
    return { ok: true, cambios: [{ id: abajo.id, campo: "altura", valor: v }] };
  },
  plantas: () => null,
};

/**
 * Lo que cambia la cota escrita en la fila de la planta `ya` (`moverCota`), o null si no cambia (o
 * no vale: el error queda en `L`). Con la altura cambiada también, no se sabe cuál manda: error.
 */
function cambiosCota(f: Fila, ctx: Contexto, ya: Planta | undefined, L: Lector): CambioCota[] | null {
  if (!ya || f.cota === undefined) return null;
  const ps = ctx.modelo.plantas;
  const i = ps.findIndex((x) => x.id === ya.id);
  const v = i < 0 ? undefined : L.numero("cota");
  if (v === undefined) return null;
  const r = moverCota(ps, ya.id, v);
  if (!r.ok) {
    L.errores.push({ columna: "cota", mensaje: r.mensaje });
    return null;
  }
  if (!r.cambios.length) return null;
  const abajo = ps[i + 1];
  const a = f.altura === undefined || f.altura.trim() === "" ? null : leerNumero(f.altura);
  if (typeof a === "number" && abajo && abajo.altura !== null && Math.abs(a - abajo.altura) > 1e-9) {
    L.errores.push({ columna: "cota", mensaje: "cambie la altura o la cota, no las dos a la vez" });
    return null;
  }
  return r.cambios;
}

// ─── Materiales ─────────────────────────────────────────────────────────────────────────────────

const materiales: DefTabla = {
  nombre: "materiales",
  titulo: "Materiales",
  colecciones: ["materiales"],
  prefijo: "M",
  columnas: [
    id,
    { clave: "tipo", titulo: "tipo", ayuda: "hormigón, acero, madera, fábrica (sólo muros) o general", opciones: fijas(["hormigon", "acero", "madera", "fabrica", "general"]) },
    { clave: "clase", titulo: "clase", ayuda: "sólo madera: C14 a C50 (conífera aserrada), D18 a D80 (frondosa) o GL24h a GL32h (laminada)", opciones: fijas(Object.keys(CLASES_MADERA), "no es madera") },
    { clave: "fck", titulo: "fck", unidad: "MPa", ayuda: "hormigón: E = 22000·((fck + 8)/10)^0,3 (Código Estructural)" },
    // El modelo físico da el E del acero en MPa y el de un material general en kN/m²: dos columnas, cada una con su unidad
    { clave: "Eacero", titulo: "E acero", unidad: "MPa", ayuda: "sólo acero; por defecto, 210 000" },
    { clave: "E", titulo: "E general", unidad: "kN/m²", ayuda: "sólo general" },
    { clave: "G", titulo: "G general", unidad: "kN/m²", ayuda: "sólo general" },
    { clave: "nu", titulo: "ν", ayuda: "sólo hormigón; por defecto, 0,2" },
    { clave: "pieza", titulo: "pieza", ayuda: "sólo fábrica: el ladrillo o el bloque", opciones: fijas([...PIEZAS_FABRICA], "no es fábrica") },
    { clave: "fb", titulo: "fb", unidad: "N/mm²", ayuda: "sólo fábrica: resistencia normalizada de las piezas (tabla 4.4 del DB SE-F)" },
    { clave: "fm", titulo: "fm", unidad: "N/mm²", ayuda: "sólo fábrica: resistencia del mortero (tabla 4.4 del DB SE-F)" },
    { clave: "fk", titulo: "fk", unidad: "N/mm²", ayuda: "sólo fábrica: resistencia característica; vacía, la de la tabla 4.4 con fb y fm. E = 1000·fk" },
    { clave: "peso", titulo: "γ", unidad: "kN/m³", ayuda: "por defecto, 25 (hormigón), 78,5 (acero), el de la densidad media de su clase (madera) o uno corriente de su pieza (fábrica)" },
  ],
  fila(o) {
    const m = o as unknown as Material;
    return {
      id: m.id,
      tipo: m.tipo,
      clase: m.tipo === "madera" ? m.clase : "",
      fck: m.tipo === "hormigon" ? n(m.fck) : "",
      Eacero: m.tipo === "acero" ? n(m.E) : "",
      E: m.tipo === "general" ? n(m.E) : "",
      G: m.tipo === "general" ? n(m.G) : "",
      nu: m.tipo === "hormigon" ? n(m.nu) : "",
      pieza: m.tipo === "fabrica" ? m.pieza : "",
      fb: m.tipo === "fabrica" ? n(m.fb) : "",
      fm: m.tipo === "fabrica" ? n(m.fm) : "",
      fk: m.tipo === "fabrica" ? n(m.fk) : "",
      peso: n(m.peso),
    };
  },
  objeto(f, _ctx, base) {
    const L = new Lector(f);
    const tipo = L.opcion("tipo", ["hormigon", "acero", "madera", "fabrica", "general"] as const, { obligatorio: true });
    const comun = { id: L.texto("id") ?? "", tipo };
    const sinBase = (b: Objeto | undefined) => (b && b.tipo === tipo ? b : undefined);
    if (tipo === "fabrica") {
      L.vacias(["clase", "fck", "Eacero", "E", "G", "nu"], "a la fábrica (su E sale de fk)");
      return resultado(L, { ...sinBase(base), ...comun, pieza: L.opcion("pieza", PIEZAS_FABRICA, { obligatorio: true }), fb: L.numero("fb", { mayorQue: 0 }), fm: L.numero("fm", { mayorQue: 0 }), fk: L.numero("fk", { mayorQue: 0 }), peso: L.numero("peso", { min: 0 }) });
    }
    if (tipo) L.vacias(["pieza", "fb", "fm", "fk"], "a un material que no es fábrica");
    if (tipo === "hormigon") {
      L.vacias(["clase", "Eacero", "E", "G"], "al hormigón (su E sale de fck)");
      return resultado(L, { ...sinBase(base), ...comun, fck: L.numero("fck", { obligatorio: true, mayorQue: 0 }), nu: L.numero("nu", { min: 0, max: 0.5 }), peso: L.numero("peso", { min: 0 }) });
    }
    if (tipo === "acero") {
      L.vacias(["clase", "fck", "E", "G", "nu"], "al acero (su E va en «E acero», en MPa)");
      return resultado(L, { ...sinBase(base), ...comun, E: L.numero("Eacero", { mayorQue: 0 }), peso: L.numero("peso", { min: 0 }) });
    }
    if (tipo === "madera") {
      L.vacias(["fck", "Eacero", "E", "G", "nu"], "a la madera (sus módulos salen de su clase)");
      return resultado(L, { ...sinBase(base), ...comun, clase: L.opcion("clase", Object.keys(CLASES_MADERA) as ClaseMadera[], { obligatorio: true }), peso: L.numero("peso", { min: 0 }) });
    }
    if (tipo === "general") {
      L.vacias(["clase", "fck", "Eacero", "nu"], "a un material general (E y G en kN/m²)");
      return resultado(L, { ...sinBase(base), ...comun, E: L.numero("E", { obligatorio: true, mayorQue: 0 }), G: L.numero("G", { obligatorio: true, mayorQue: 0 }), peso: L.numero("peso", { obligatorio: true, min: 0 }) });
    }
    return { ok: false, errores: L.errores };
  },
  plantas: () => null,
};

// ─── Secciones ──────────────────────────────────────────────────────────────────────────────────

const DIM = ["b", "h", "D", "bf", "hf", "bw", "A", "Iy", "Iz", "J", "Avy", "Avz"] as const;
const secciones: DefTabla = {
  nombre: "secciones",
  titulo: "Secciones",
  colecciones: ["secciones"],
  prefijo: "S",
  columnas: [
    id,
    { clave: "material", titulo: "material", opciones: materiales_(undefined, (x, f) => admiteMaterial(piezaDeSeccion(f?.forma?.trim()), x.tipo)), referencia: "materiales" },
    { clave: "forma", titulo: "forma", ayuda: "rectangular, circular, T o general (los perfiles I, desde «Nueva sección…»)", opciones: fijas(["rectangular", "circular", "T", "general"]) },
    { clave: "b", titulo: "b", unidad: "m", ayuda: "ancho (según y local); en general, la huella del pilar" },
    { clave: "h", titulo: "h", unidad: "m", ayuda: "canto (según z local)" },
    { clave: "D", titulo: "D", unidad: "m", ayuda: "diámetro" },
    { clave: "bf", titulo: "bf", unidad: "m", ayuda: "T: ancho del ala" },
    { clave: "hf", titulo: "hf", unidad: "m", ayuda: "T: espesor del ala" },
    { clave: "bw", titulo: "bw", unidad: "m", ayuda: "T: ancho del alma" },
    { clave: "A", titulo: "A", unidad: "m²", ayuda: "general" },
    { clave: "Iy", titulo: "Iy", unidad: "m⁴", ayuda: "general: la de My" },
    { clave: "Iz", titulo: "Iz", unidad: "m⁴", ayuda: "general: la de Mz" },
    { clave: "J", titulo: "J", unidad: "m⁴", ayuda: "general" },
    { clave: "Avy", titulo: "Avy", unidad: "m²", ayuda: "general; sin ella, Euler–Bernoulli" },
    { clave: "Avz", titulo: "Avz", unidad: "m²", ayuda: "general; sin ella, Euler–Bernoulli" },
  ],
  fila(o) {
    const x = o as unknown as Seccion & Record<string, unknown>;
    const r: Record<string, string> = { id: x.id, material: x.material, forma: x.forma };
    for (const k of DIM) r[k] = typeof x[k] === "number" ? n(x[k] as number) : "";
    return r;
  },
  objeto(f, _ctx, base) {
    const L = new Lector(f);
    const forma = L.opcion("forma", ["rectangular", "circular", "T", "general", "I", "perfil"] as const, { obligatorio: true });
    const comun = { id: L.texto("id") ?? "", material: L.texto("material", { obligatorio: true }), forma };
    const usa = (cs: readonly (typeof DIM)[number][]) => L.vacias(DIM.filter((k) => !cs.includes(k)), `a la forma ${forma}`);
    const pos = (c: string, obligatorio = true) => L.numero(c, { obligatorio, mayorQue: 0 });
    // Las medidas, con su unidad si se escribe («30 cm») y sin pasar de lo posible (UI-4)
    const lon = (c: string, obligatorio = true, max: number = LONGITUD_MAXIMA.seccion) => L.longitud(c, { obligatorio, max });
    switch (forma) {
      case "rectangular":
        usa(["b", "h"]);
        return resultado(L, { ...comun, b: lon("b"), h: lon("h") });
      case "circular":
        usa(["D"]);
        return resultado(L, { ...comun, D: lon("D") });
      case "T":
        usa(["bf", "hf", "bw", "h"]);
        return resultado(L, { ...comun, bf: lon("bf"), hf: lon("hf", true, LONGITUD_MAXIMA.ala), bw: lon("bw"), h: lon("h") });
      case "general":
        usa(["A", "Iy", "Iz", "J", "Avy", "Avz", "b", "h"]);
        return resultado(L, { ...comun, A: pos("A"), Iy: pos("Iy"), Iz: pos("Iz"), J: pos("J"), Avy: pos("Avy", false), Avz: pos("Avz", false), b: lon("b", false), h: lon("h", false) });
      case "I":
        usa([]);
        if (!base || base.forma !== "I") L.errores.push({ columna: "forma", mensaje: "los perfiles I se crean con «Nueva sección…» (del catálogo)" });
        return resultado(L, { ...comun, perfil: base?.perfil });
      case "perfil":
        usa([]);
        if (!base || base.forma !== "perfil") L.errores.push({ columna: "forma", mensaje: "los perfiles de acero se crean con «Nueva sección…» (del catálogo)" });
        return resultado(L, { ...comun, serie: base?.forma === "perfil" ? base.serie : undefined, perfil: base?.forma === "perfil" ? base.perfil : undefined });
    }
    return { ok: false, errores: L.errores };
  },
  plantas: () => null,
};

// ─── Pilares ────────────────────────────────────────────────────────────────────────────────────

/** La celda de los tramos de un pilar, «N3: P30x30; N5: P25x25»: lo que se lee hasta el primero mal escrito. */
export function leerTramos(texto: string): { tramos: { planta: string; seccion: string }[]; error?: string } {
  const tramos: { planta: string; seccion: string }[] = [];
  for (const x of texto.split(";").map((y) => y.trim()).filter(Boolean)) {
    const m = /^([^:]+):\s*(.+)$/.exec(x);
    if (!m) return { tramos, error: `«${x}» tiene que ser «planta: sección»` };
    tramos.push({ planta: m[1]!.trim(), seccion: m[2]!.trim() });
  }
  return { tramos };
}

const pilares: DefTabla = {
  nombre: "pilares",
  titulo: "Pilares",
  colecciones: ["pilares"],
  prefijo: "P",
  columnas: [
    id,
    nombre,
    { clave: "x", titulo: "x", unidad: "m" },
    { clave: "y", titulo: "y", unidad: "m" },
    { clave: "desde", titulo: "desde", ayuda: "planta de la base", opciones: opcionesPlantas, referencia: "plantas" },
    { clave: "hasta", titulo: "hasta", ayuda: "planta de la cabeza", opciones: opcionesPlantas, referencia: "plantas" },
    { clave: "seccion", titulo: "sección", opciones: secciones_(), referencia: "secciones" },
    { clave: "tramos", titulo: "tramos", ayuda: "sección de los tramos que cambian, por la planta de su cabeza: «N3: P30x30; N5: P25x25». En Propiedades, uno por línea con un desplegable" },
    {
      clave: "cambioSeccion",
      titulo: "cambio en",
      nombre: "Cambio de sección",
      ayuda: "si una rampa (un graderío) cruza el pilar donde cambia de sección (LI8): automático (la sección de arriba arranca en la rampa, que es su forjado), planta (arranca en la cota de la planta) o rampa (como automático, y es un error si no la hay)",
      opciones: fijas(["planta", "rampa"], "automático"),
    },
    {
      clave: "nivelCabeza",
      titulo: "cabeza en",
      nombre: "Nivel de la cabeza",
      ayuda: "si el pilar acaba en la planta de una rampa (un graderío), dentro de ella (LI9): automático (acaba en la rampa si nada más le llega a la cota de la planta), planta (sigue hasta la cota de la planta) o rampa",
      opciones: fijas(["planta", "rampa"], "automático"),
    },
    { clave: "giro", titulo: "giro", unidad: "°", ayuda: "del canto h desde +X; por defecto, 0", defecto: () => "0" },
    {
      clave: "fijo",
      titulo: "punto fijo",
      ayuda: "el punto de la sección que está en (x, y) en todas las plantas: centro (por defecto), mitad-… o esquina-… («derecha» según el canto h; con giro 0, +X, y «superior», +Y)",
      opciones: fijas(PUNTOS_FIJOS, "centro"),
    },
    {
      clave: "base",
      titulo: "base",
      ayuda: "empotrado (por defecto), articulado o ninguno (apeado: nace sobre una viga, una losa, un muro u otro pilar). Vacía en una losa de cimentación, se apoya en ella",
      opciones: (ctx, f) => fijas(["empotrado", "articulado", "ninguno"], baseDefecto(f && losaBajo(ctx, f, "pilares")))(),
    },
    { clave: "libBase", titulo: "lib. base", nombre: "En la base", ayuda: UNION_PILAR, opciones: UNIONES_PILAR },
    { clave: "libCabeza", titulo: "lib. cabeza", nombre: "En la cabeza", ayuda: UNION_PILAR, opciones: UNIONES_PILAR },
  ],
  fila(o) {
    const p = o as unknown as Pilar;
    return {
      id: p.id,
      nombre: s(p.nombre),
      x: n(p.x),
      y: n(p.y),
      desde: p.desde,
      hasta: p.hasta,
      seccion: p.seccion,
      tramos: (p.tramos ?? []).map((t) => `${t.planta}: ${t.seccion}`).join("; "),
      cambioSeccion: s(p.cambioSeccion),
      nivelCabeza: s(p.nivelCabeza),
      giro: n(p.giro),
      fijo: s(p.fijo),
      base: s(p.base),
      libBase: p.liberaciones?.base ? textoGdl(p.liberaciones.base) : "",
      libCabeza: p.liberaciones?.cabeza ? textoGdl(p.liberaciones.cabeza) : "",
    };
  },
  objeto(f, _ctx, base) {
    const L = new Lector(f);
    const t = L.texto("tramos");
    let tramos: { planta: string; seccion: string }[] | undefined;
    if (t !== undefined) {
      const r = leerTramos(t);
      tramos = r.tramos;
      if (r.error) L.errores.push({ columna: "tramos", mensaje: r.error });
    }
    const lb = L.gdl("libBase");
    const lc = L.gdl("libCabeza");
    return resultado(L, {
      ...base,
      id: L.texto("id") ?? "",
      nombre: L.texto("nombre"),
      x: L.numero("x", { obligatorio: true }),
      y: L.numero("y", { obligatorio: true }),
      desde: L.texto("desde", { obligatorio: true }),
      hasta: L.texto("hasta", { obligatorio: true }),
      seccion: L.texto("seccion", { obligatorio: true }),
      tramos,
      cambioSeccion: L.opcion("cambioSeccion", ["planta", "rampa"] as const),
      nivelCabeza: L.opcion("nivelCabeza", ["planta", "rampa"] as const),
      giro: L.numero("giro"),
      fijo: L.opcion("fijo", PUNTOS_FIJOS),
      base: L.opcion("base", ["empotrado", "articulado", "ninguno"] as const),
      liberaciones: lb || lc ? limpio({ base: lb, cabeza: lc }) : undefined,
    });
  },
  plantas: (o, ctx) => rango(ctx.modelo, o.desde, o.hasta),
};

/** De qué es la sección de una fila. */
const materialSeccion = (ctx: Contexto, seccion: string | undefined) => {
  const s = ctx.modelo.secciones.find((x) => x.id === (seccion ?? "").trim());
  return ctx.modelo.materiales.find((x) => x.id === s?.material)?.tipo;
};

// ─── Vigas ──────────────────────────────────────────────────────────────────────────────────────

const vigas: DefTabla = {
  nombre: "vigas",
  titulo: "Vigas",
  colecciones: ["vigas"],
  prefijo: "V",
  columnas: [
    id,
    nombre,
    { clave: "planta", titulo: "planta", opciones: opcionesPlantas, referencia: "plantas" },
    { clave: "puntos", titulo: "puntos", unidad: "m", ayuda: "eje en planta: «x y; x y; …» (al menos 2)" },
    { clave: "seccion", titulo: "sección", opciones: secciones_(), referencia: "secciones" },
    {
      clave: "posicion",
      titulo: "posición",
      ayuda: "hacia dónde sale el canto que no cabe en el forjado: descolgada (por defecto), por debajo; peraltada, por encima. Una viga con el canto del forjado o menos queda dentro de él, y da lo mismo. bajo-forjado: el forjado apoya encima (madera y acero). Vacío, una viga de madera sobre la que apoyan viguetas de madera va bajo ellas; con descolgada, enrasada",
      opciones: () => [
        { valor: "", texto: "(por defecto)" },
        { valor: "descolgada", texto: "descolgada · enrasada por arriba con el forjado" },
        { valor: "peraltada", texto: "peraltada · enrasada por abajo (hormigón)" },
        { valor: "bajo-forjado", texto: "bajo-forjado · el forjado apoya encima (madera, acero)" },
      ],
    },
    {
      clave: "insercion",
      titulo: "eje de cálculo",
      ayuda: "dónde va el eje de la viga en el cálculo; no la mueve. En el forjado (por defecto): en su plano, con los nudos, y la viga trabaja con su propio canto. superior: en el centro de la viga, a medio canto de su cara de arriba; con diafragma rígido sale más rígida de lo que es",
      opciones: () => [
        { valor: "", texto: "(en el forjado)" },
        { valor: "superior", texto: "superior · en el centro de la viga" },
      ],
    },
    { clave: "nivel", titulo: "nivel", ayuda: "bajo una rampa (LI7): automático (dentro de la rampa, va con ella), planta (a nivel) o rampa", opciones: fijas(["planta", "rampa"], "automático") },
    { clave: "libInicio", titulo: "lib. inicio", nombre: "Unión en el inicio", ayuda: UNION, opciones: UNIONES },
    { clave: "libFin", titulo: "lib. fin", nombre: "Unión en el fin", ayuda: UNION, opciones: UNIONES },
  ],
  fila(o) {
    const v = o as unknown as Viga;
    return {
      id: v.id,
      nombre: s(v.nombre),
      planta: v.planta,
      puntos: textoPuntos(v.puntos),
      seccion: v.seccion,
      posicion: s(v.posicion),
      insercion: s(v.insercion),
      nivel: s(v.nivel),
      libInicio: v.liberaciones?.inicio ? textoGdl(v.liberaciones.inicio) : "",
      libFin: v.liberaciones?.fin ? textoGdl(v.liberaciones.fin) : "",
    };
  },
  objeto(f, _ctx, base) {
    const L = new Lector(f);
    const li = L.gdl("libInicio");
    const lf = L.gdl("libFin");
    return resultado(L, {
      ...base,
      id: L.texto("id") ?? "",
      nombre: L.texto("nombre"),
      planta: L.texto("planta", { obligatorio: true }),
      puntos: L.puntos("puntos", { obligatorio: true, min: 2 }),
      seccion: L.texto("seccion", { obligatorio: true }),
      posicion: L.opcion("posicion", ["descolgada", "peraltada", "bajo-forjado"] as const),
      insercion: L.opcion("insercion", ["plano", "superior"] as const),
      nivel: L.opcion("nivel", ["planta", "rampa"] as const),
      liberaciones: li || lf ? limpio({ inicio: li, fin: lf }) : undefined,
    });
  },
  // El eje en el centro de la viga es para que trabaje con la losa como una T: en una de madera no tiene sentido
  sobra: (clave, ctx, f) => clave === "insercion" && !!f && materialSeccion(ctx, f.seccion) === "madera",
  plantas: (o) => [o.planta as string],
};

// ─── Barras entre dos niveles (fase BN) ──────────────────────────────────────────────────────────

const barras: DefTabla = {
  nombre: "barras",
  titulo: "Barras",
  colecciones: ["barras"],
  prefijo: "B",
  columnas: [
    id,
    nombre,
    { clave: "plantaInicio", titulo: "planta inicio", ayuda: "la planta de su inicio: va a su cota", opciones: opcionesPlantas, referencia: "plantas" },
    { clave: "xInicio", titulo: "x inicio", unidad: "m" },
    { clave: "yInicio", titulo: "y inicio", unidad: "m" },
    { clave: "dzInicio", titulo: "dz inicio", nombre: "Altura sobre la planta (inicio)", unidad: "m", ayuda: "lo que su inicio está por encima (o, negativo, por debajo) de la cota de la planta: el nudo de un par y un nudillo, una correa. A media altura tiene que dar en un pilar o en otra barra", defecto: () => "0" },
    { clave: "plantaFin", titulo: "planta fin", ayuda: "la planta de su fin (la misma que la del inicio: una barra en el plano de la planta)", opciones: opcionesPlantas, referencia: "plantas" },
    { clave: "xFin", titulo: "x fin", unidad: "m" },
    { clave: "yFin", titulo: "y fin", unidad: "m" },
    { clave: "dzFin", titulo: "dz fin", nombre: "Altura sobre la planta (fin)", unidad: "m", ayuda: "como la del inicio, para su fin", defecto: () => "0" },
    { clave: "nivelInicio", titulo: "nivel inicio", ayuda: "sobre un pilar que una rampa de su planta cruza (LI9): automático (nace en la rampa, en el nudo del pilar en ella), planta (a la cota de la planta) o rampa", opciones: fijas(["planta", "rampa"], "automático") },
    { clave: "nivelFin", titulo: "nivel fin", ayuda: "como el del inicio, para su fin", opciones: fijas(["planta", "rampa"], "automático") },
    { clave: "seccion", titulo: "sección", opciones: secciones_(), referencia: "secciones" },
    { clave: "giro", titulo: "giro", unidad: "°", ayuda: "de la sección alrededor de su eje; con 0, el canto h en el plano vertical de la barra (en una vertical, según +X)", defecto: () => "0" },
    { clave: "soloTraccion", titulo: "sólo tracción", ayuda: "sí: una diagonal esbelta que sólo trabaja a tracción. Se calcula lineal y se avisa si queda comprimida en alguna combinación", opciones: fijas(["sí", "no"], "no") },
    { clave: "descansa", titulo: "descansa", nombre: "Descansa en lo que cruza", ayuda: "sí: sigue entera por encima de las barras, vigas, muros y pilares por los que pasa y les da su carga sin empotrarse en ellos (una correa sobre los pares, una hilera), y puede volar más allá del último; en las sólo a tracción no descansa. No: dos barras que se cruzan no se tocan", opciones: fijas(["sí", "no"], "no") },
    { clave: "libInicio", titulo: "lib. inicio", nombre: "Unión en el inicio", ayuda: UNION, opciones: UNIONES },
    { clave: "libFin", titulo: "lib. fin", nombre: "Unión en el fin", ayuda: UNION, opciones: UNIONES },
  ],
  fila(o) {
    const b = o as unknown as Barra;
    return {
      id: b.id,
      nombre: s(b.nombre),
      plantaInicio: b.inicio.planta,
      xInicio: n(b.inicio.x),
      yInicio: n(b.inicio.y),
      dzInicio: n(b.inicio.dz),
      plantaFin: b.fin.planta,
      xFin: n(b.fin.x),
      yFin: n(b.fin.y),
      dzFin: n(b.fin.dz),
      nivelInicio: s(b.inicio.nivel),
      nivelFin: s(b.fin.nivel),
      seccion: b.seccion,
      giro: n(b.giro),
      soloTraccion: b.soloTraccion === undefined ? "" : textoBooleano(b.soloTraccion),
      descansa: b.descansa === undefined ? "" : textoBooleano(b.descansa),
      libInicio: b.liberaciones?.inicio ? textoGdl(b.liberaciones.inicio) : "",
      libFin: b.liberaciones?.fin ? textoGdl(b.liberaciones.fin) : "",
    };
  },
  objeto(f, _ctx, base) {
    const L = new Lector(f);
    const li = L.gdl("libInicio");
    const lf = L.gdl("libFin");
    const extremo = (lado: "Inicio" | "Fin") => limpio({ planta: L.texto(`planta${lado}`, { obligatorio: true }), x: L.numero(`x${lado}`, { obligatorio: true }), y: L.numero(`y${lado}`, { obligatorio: true }), dz: L.numero(`dz${lado}`), nivel: L.opcion(`nivel${lado}`, ["planta", "rampa"] as const) });
    return resultado(L, {
      ...base,
      id: L.texto("id") ?? "",
      nombre: L.texto("nombre"),
      inicio: extremo("Inicio"),
      fin: extremo("Fin"),
      seccion: L.texto("seccion", { obligatorio: true }),
      giro: L.numero("giro"),
      soloTraccion: L.booleano("soloTraccion"),
      descansa: L.booleano("descansa"),
      liberaciones: li || lf ? limpio({ inicio: li, fin: lf }) : undefined,
    });
  },
  plantas: (o) => {
    const b = o as unknown as Barra;
    return [...new Set([b.inicio?.planta, b.fin?.planta].filter((p): p is string => typeof p === "string"))];
  },
};

// ─── Forjados: losas macizas, reticulares y paños unidireccionales ────────────────────────────────

/** Multiplicadores de lámina de un reticular, en su orden (H47). */
const MULT = ["f11", "f22", "f12", "m11", "m22", "m12", "v13", "v23"] as const;

/**
 * Tipos de forjado de la tabla: maciza, reticular y cimentación son losas (láminas; la de cimentación,
 * una maciza sobre el terreno, fase LC) y unidireccional, un paño (viguetas como barras, D2).
 */
export const TIPOS_FORJADO = ["maciza", "reticular", "unidireccional", "cimentacion"] as const;
export type TipoForjado = (typeof TIPOS_FORJADO)[number];

/** «2» o «2 x 1,6» (MA2). */
function textoAbacosPilares(a: AbacosPilares | undefined): string {
  if (!a) return "";
  return "lado" in a ? n(a.lado) : `${n(a.lados[0])} x ${n(a.lados[1])}`;
}

/** Lee «2» o «2 x 1,6» (también con «×» o «*»): los ábacos en los pilares (MA2). */
function abacosPilaresFila(L: Lector, f: Fila): AbacosPilares | undefined {
  const t = (f.abacosPilares ?? "").trim();
  if (!t) return undefined;
  const v = t.split(/\s*[x×*]\s*/i).map((p) => leerNumero(p));
  if ((v.length === 1 || v.length === 2) && v.every((x) => typeof x === "number" && x > 0 && x <= 10)) return v.length === 1 ? { lado: v[0] as number } : { lados: [v[0] as number, v[1] as number] };
  L.errores.push({ columna: "abacosPilares", mensaje: "un número («2», cuadrados de 2 m) o dos («2 x 1,6», según los nervios por la perpendicular), mayores que 0 y de 10 m como mucho" });
  return undefined;
}

/** El punto de paso de los nervios: un solo punto «x y». */
function puntoPasoFila(L: Lector): Vec2 | undefined {
  const ps = L.puntos("paso", { min: 1 });
  if (!ps) return undefined;
  if (ps.length === 1) return ps[0];
  L.errores.push({ columna: "paso", mensaje: "un solo punto «x y»" });
  return undefined;
}

const DEL_RETICULAR = ["nervio", "capa", "paso", "caseton", "abacos", "abacosPilares", "multiplicadores"] as const;
/** Las columnas de una losa de cimentación (LC2). */
const DE_CIMENTACION = ["balasto", "horizontal", "tension"] as const;

/** La cimentación de una fila de tipo cimentación: el balasto (obligatorio), lo horizontal y la tensión admisible. */
function cimentacionFila(L: Lector): Losa["cimentacion"] {
  const tb = L.texto("balasto", { obligatorio: true });
  let balasto: number | undefined;
  if (tb !== undefined) {
    const k = leerBalasto(tb);
    if (typeof k === "string") L.errores.push({ columna: "balasto", mensaje: k });
    else balasto = k;
  }
  let horizontal: NonNullable<Losa["cimentacion"]>["horizontal"];
  const th = L.texto("horizontal");
  if (th !== undefined) {
    if (/^coartad[oa]$/i.test(th)) horizontal = "coartado";
    else {
      const k = leerBalasto(th);
      if (typeof k === "string") L.errores.push({ columna: "horizontal", mensaje: `«coartado» o el balasto horizontal kh: ${k}` });
      else horizontal = { kh: k };
    }
  }
  const tensionAdmisible = L.numero("tension", { mayorQue: 0 });
  if (balasto === undefined) return undefined;
  return { balasto, ...(horizontal !== undefined ? { horizontal } : {}), ...(tensionAdmisible !== undefined ? { tensionAdmisible } : {}) };
}

/** Las columnas propias de cada tipo; las demás (id, planta, contorno, pp, dirección…) son de todos. */
const PROPIAS: Readonly<Record<TipoForjado, readonly string[]>> = {
  maciza: ["espesor", "material", "plano"],
  cimentacion: ["espesor", "material", "balasto", "horizontal", "tension"],
  reticular: ["espesor", "material", "plano", "intereje", ...DEL_RETICULAR, "relleno"],
  unidireccional: ["plano", "intereje", "nervio", "cantoBovedilla", "capa", "material", "seccion", "chapa", "continuas", "bovedilla", "relleno"],
};

/**
 * El relleno de un aligerado escrito en la tabla (2026-11-05): «6,5» es un peso específico aparente
 * equivalente (kN/m³ de hueco; admite la unidad detrás) y «12 kg × 6,25» es el peso de una pieza por
 * las piezas por m² (admite «x» y «/m²»).
 */
export function leerRelleno(texto: string): { pesoAparente: number } | { pesoPieza: number; piezasM2: number } | string {
  const t = texto.trim().replace(/\s+/g, " ");
  const num = (x: string) => {
    const v = leerNumero(x);
    return typeof v === "number" ? v : null;
  };
  const piezas = /^([^kx×]+?)\s*kg\s*[x×*]\s*([^/]+?)\s*(?:\/\s*m[²2])?$/i.exec(t);
  if (piezas) {
    const [a, b] = [num(piezas[1]!), num(piezas[2]!)];
    if (a === null || b === null || !(a > 0) || !(b > 0)) return "el peso de la pieza (kg) y las piezas por m² tienen que ser números > 0: «12 kg × 6,25»";
    return { pesoPieza: a, piezasM2: b };
  }
  const aparente = /^(.+?)\s*(?:kn\s*\/\s*m[³3])?$/i.exec(t);
  const v = aparente ? num(aparente[1]!) : null;
  if (v === null || !(v >= 0)) return "un peso aparente en kN/m³ de hueco («6,5») o el peso de pieza por piezas/m² («12 kg × 6,25»)";
  return { pesoAparente: v };
}

/** El relleno como se escribe en la tabla. */
export function textoRelleno(r: Relleno | undefined): string {
  if (!r) return "";
  return r.pesoPieza !== undefined ? `${textoNumero(r.pesoPieza)} kg × ${textoNumero(r.piezasM2 ?? 0)}` : r.pesoAparente !== undefined ? textoNumero(r.pesoAparente) : "";
}


/** La procedencia escrita: «fabricante: Ficha X, 2025», «usuario» o «estimado». */
export function leerProcedencia(texto: string): Procedencia | string {
  const m = /^\s*(?:de(?:l)?\s+)?(estimado|fabricante|usuario)\s*(?::\s*(.*))?$/i.exec(texto);
  if (!m) return "«fabricante», «usuario» o «estimado», y si quiere la fuente detrás de «:» («fabricante: Ficha X, 2025»)";
  const origen = m[1]!.toLowerCase() as Procedencia["origen"];
  const fuente = (m[2] ?? "").trim();
  return fuente ? { origen, fuente } : { origen };
}

export const textoProcedenciaFila = (p: Procedencia | undefined): string => (p ? `${p.origen}${p.fuente ? `: ${p.fuente}` : ""}` : "");

/** Lo que es cada casetón y cada bovedilla, en las opciones. */
export const TEXTO_CASETON: Readonly<Record<Caseton, string>> = {
  hormigon: "perdido de hormigón",
  ceramica: "perdido cerámico",
  poliestireno: "perdido de poliestireno",
  recuperable: "recuperable (el hueco no pesa)",
  perdido: "perdido de otro material (escriba el pp)",
};
export const TEXTO_BOVEDILLA: Readonly<Record<Bovedilla, string>> = { hormigon: "de hormigón", ceramica: "cerámica", poliestireno: "de poliestireno" };
const opcionesCaseton = (): readonly Opcion[] => [{ valor: "", texto: `(${TEXTO_CASETON[CASETON_POR_DEFECTO]})` }, ...CASETONES.map((valor) => ({ valor, texto: TEXTO_CASETON[valor] }))];
const opcionesBovedilla = (): readonly Opcion[] => [{ valor: "", texto: `(${TEXTO_BOVEDILLA[BOVEDILLA_POR_DEFECTO]})` }, ...BOVEDILLAS.map((valor) => ({ valor, texto: TEXTO_BOVEDILLA[valor] }))];

/**
 * UN: de qué son las viguetas de un unidireccional. De hormigón, por sus medidas (la T sale de ellas);
 * metálicas o de madera, por su sección del modelo; de chapa colaborante, por su chapa y su canto (UN4).
 * «seccion» es una de hormigón dada con su sección
 * (los proyectos de antes) y «otra», una de un material general.
 */
export type TipologiaVigueta = "hormigon" | "metalica" | "madera" | "chapa";
/** Un forjado de chapa colaborante de partida: la primera del catálogo, con 12 cm de canto, en franjas de cálculo de 1 m. */
export const CHAPA_TIPICA = { chapa: textoChapa({ perfil: CHAPAS[0]!.id, espesor: 0.75 }), canto: 0.12, intereje: 1 } as const;
/** Las medidas de partida de un forjado de vigueta de hormigón, m: 25+5 a 70 con nervio de 12. */
export const VIGUETA_TIPICA = { intereje: 0.7, nervio: 0.12, bovedilla: 0.25, capa: 0.05 } as const;

export function tipologiaFila(f: Fila, ctx: Contexto): TipologiaVigueta | "seccion" | "otra" {
  if ((f.chapa ?? "").trim()) return "chapa";
  if (!(f.seccion ?? "").trim()) return "hormigon";
  const t = materialSeccion(ctx, f.seccion);
  return t === "acero" ? "metalica" : t === "madera" ? "madera" : t === "hormigon" ? "seccion" : "otra";
}

/** Lo que cambia en una fila al pasar a chapa colaborante: su canto (el corriente o, si es poco para ella, el menor suyo) y franjas de 1 m. */
export function aChapa(chapa: string, material: string | undefined): Record<string, string> {
  const c = leerChapa(chapa);
  const minimo = (typeof c === "object" && perfilChapa(c.perfil)?.cantoMinimo) || 0;
  return { chapa, espesor: textoNumero(Math.max(CHAPA_TIPICA.canto, minimo)), intereje: textoNumero(CHAPA_TIPICA.intereje), material: material ?? "", seccion: "", nervio: "", cantoBovedilla: "", capa: "", bovedilla: "", relleno: "", procedencia: "", pp: "", continuas: "" };
}

/** Las secciones que puede llevar la vigueta de la fila: si ya es metálica o de madera, las de su material. */
function opcionesVigueta(ctx: Contexto, f?: Fila): Opcion[] {
  const todas = secciones_("ninguna: por sus medidas")(ctx);
  const tp = f && tipoFila(f) === "unidireccional" ? tipologiaFila(f, ctx) : "hormigon";
  // Una de hormigón con su sección, sólo las de hormigón (y vacía: por sus medidas)
  if (tp === "seccion") return todas.filter((o) => !o.valor || materialSeccion(ctx, o.valor) === "hormigon");
  if (tp !== "metalica" && tp !== "madera") return todas;
  const suyas = todas.filter((o) => o.valor && materialSeccion(ctx, o.valor) === (tp === "metalica" ? "acero" : "madera"));
  return suyas;
}

/** Si las viguetas pasan de un vano al siguiente: lo que admite y lo que vale vacío, según su material. */
function opcionesContinuas(ctx: Contexto, f?: Fila): Opcion[] {
  if (f && tipologiaFila(f, ctx) === "metalica")
    return [
      { valor: "no", texto: "no: apoyadas vano a vano" },
      { valor: "", texto: "(sí: de un vano al siguiente)" },
    ];
  if (f && tipologiaFila(f, ctx) === "chapa") return [{ valor: "", texto: "(no: vano a vano)" }, { valor: "sí", texto: "sí: losa continua, con negativos" }];
  return [{ valor: "", texto: "(no: articuladas en cada apoyo)" }, { valor: "sí" }, ...(f ? [] : [{ valor: "no" }])];
}

/** Las chapas del catálogo con sus espesores y, si la de la fila es otra, ella. */
function opcionesChapa(_ctx: Contexto, f?: Fila): Opcion[] {
  const suya = (f?.chapa ?? "").trim();
  const todas = CHAPAS.flatMap((c) => espesoresChapa(c.id).map((espesor) => ({ valor: textoChapa({ perfil: c.id, espesor }), texto: `${c.id} de ${textoNumero(espesor)} mm (${c.fabricante})` })));
  return [{ valor: "", texto: "(ninguna)" }, ...todas, ...(suya && !todas.some((o) => o.valor === suya) ? [{ valor: suya, texto: suya.replace(/\s*\{.*$/, "") }] : [])];
}

const DE_ALGUNO = new Set(Object.values(PROPIAS).flat());
/** Con chapa colaborante, el canto del forjado va en su columna. */
const conChapa = (f: Fila) => tipoFila(f) === "unidireccional" && !!(f.chapa ?? "").trim();

/** El tipo de un forjado del modelo. */
export function tipoForjado(o: Objeto, ctx: Contexto): TipoForjado {
  if (ctx.coleccionDe(o.id) === "panos") return "unidireccional";
  const l = o as unknown as Losa;
  return l.cimentacion ? "cimentacion" : l.reticular ? "reticular" : "maciza";
}

/** Factores a kN/m³ de las unidades del balasto que se admiten escritas. */
const UNIDAD_BALASTO: Readonly<Record<string, number>> = { "kn/m3": 1, "mn/m3": 1000, "kg/cm3": 9.80665 * 1000 };

/**
 * Un balasto en kN/m³ (LC2): admite la unidad escrita («50 MN/m³», «5 kg/cm³») y, sin ella, rechaza lo
 * que es menos de 500 kN/m³ con su causa probable (como `longitud`, UI-4: un «5» en kg/cm³ entraba como
 * 5 kN/m³, un terreno diez mil veces más blando, y calculaba).
 */
export function leerBalasto(texto: string): number | string {
  const t = texto.trim();
  const u = /^(.*?)\s*(kn|mn|kg)\s*\/\s*(m|cm)\s*[³3]$/i.exec(t);
  const v = leerNumero(u ? u[1]! : t);
  if (typeof v === "string") return v;
  const f = u ? UNIDAD_BALASTO[`${u[2]!.toLowerCase()}/${u[3]!.toLowerCase()}3`] : 1;
  if (f === undefined) return "la unidad tiene que ser kN/m³, MN/m³ o kg/cm³";
  const k = v * f;
  if (!(k > 0)) return "tiene que ser mayor que 0";
  if (!u && k < 500) return `¿${t} kN/m³? Es un terreno casi sin rigidez (uno blando tiene del orden de 10 000). Si son kg/cm³, escriba «${t} kg/cm³» (${textoNumero(Math.round(k * UNIDAD_BALASTO["kg/cm3"]!))} kN/m³); si son MN/m³, «${t} MN/m³»`;
  return k;
}

/** Lo horizontal de una losa de cimentación como se escribe: vacío o «coartado», o el kh. */
const textoHorizontal = (h: NonNullable<Losa["cimentacion"]>["horizontal"]): string => (h === undefined ? "" : h === "coartado" ? "coartado" : textoNumero(h.kh));

/** El tipo de una fila: el de su celda (sin distinguir mayúsculas ni tildes: «cimentación») o, vacía, maciza. */
const tipoFila = (f: Fila): string => (f.tipo ?? "").trim().normalize("NFD").replace(/\p{M}/gu, "").toLowerCase() || "maciza";

/** Un número de la fila, o undefined si no lo es (para decir el valor por defecto mientras se escribe). */
const numeroDe = (f: Fila, c: string): number | undefined => {
  const v = leerNumero(f[c] ?? "");
  return typeof v === "number" ? v : undefined;
};

/** El casetón de una fila (vacía, el de por defecto); undefined si no es uno. */
function casetonFila(f: Fila): Caseton | undefined {
  const c = (f.caseton ?? "").trim().toLowerCase() || CASETON_POR_DEFECTO;
  return (CASETONES as readonly string[]).includes(c) ? (c as Caseton) : undefined;
}

/** El paño de una fila con chapa colaborante, para sacar su sección y su peso; undefined si le falta algo. */
function panoChapaFila(f: Fila): PanoUnidireccional | undefined {
  const c = leerChapa(f.chapa ?? "");
  const [canto, intereje] = [numeroDe(f, "espesor"), numeroDe(f, "intereje")];
  if (typeof c === "string" || !canto || !intereje) return undefined;
  return { id: (f.id ?? "").trim() || "·", planta: "", contorno: [], direccion: 0, intereje, chapa: { ...c, canto, material: (f.material ?? "").trim() } };
}

/** La sección de la vigueta de una fila: la suya, si está en el modelo, o la T de sus medidas. */
export function viguetaFila(f: Fila, ctx: Contexto): Seccion | undefined {
  if ((f.chapa ?? "").trim()) {
    const p = panoChapaFila(f);
    return p && seccionVigueta(p);
  }
  const id = (f.seccion ?? "").trim();
  if (id) return ctx.modelo.secciones.find((x) => x.id === id);
  const [intereje, ancho, bovedilla, capa] = [numeroDe(f, "intereje"), numeroDe(f, "nervio"), numeroDe(f, "cantoBovedilla"), numeroDe(f, "capa")];
  if (!intereje || !ancho || !bovedilla || !capa) return undefined;
  return seccionVigueta({ id: (f.id ?? "").trim() || "·", intereje, vigueta: { ancho, bovedilla, capa, material: (f.material ?? "").trim() } });
}

/**
 * Cómo sale el pp de una fila de Forjados sin pp escrito, como en el compilador (`pesoForjado.ts`):
 * γ·canto en una maciza, el hormigón y el casetón en lo aligerado de un reticular (los ábacos, γ·canto)
 * y la vigueta en T y la bovedilla en un unidireccional (con viguetas metálicas y su capa, los perfiles,
 * la capa y la bovedilla). undefined si falta un dato, con un casetón "perdido" o con otra vigueta.
 */
export function desglosePesoFila(f: Fila, ctx: Contexto): DesglosePeso | undefined {
  const tipo = tipoFila(f);
  const rl = (f.relleno ?? "").trim() ? leerRelleno(f.relleno!) : undefined;
  if (typeof rl === "string") return undefined;
  const relleno = rl && conProcedenciaRelleno(rl, f);
  if (tipo === "unidireccional") {
    const v = viguetaFila(f, ctx);
    const mat = v && ctx.modelo.materiales.find((x) => x.id === v.material);
    const s = numeroDe(f, "intereje");
    const b = (f.bovedilla ?? "").trim().toLowerCase() || BOVEDILLA_POR_DEFECTO;
    const capa = numeroDe(f, "capa");
    if (conChapa(f)) return v && mat && desglosePano(panoChapaFila(f)!, v, mat);
    if (v && mat?.tipo === "acero" && s && capa !== undefined && (BOVEDILLAS as readonly string[]).includes(b))
      return desglosePano({ id: "", planta: "", contorno: [], direccion: 0, intereje: s, seccion: v.id, capa, bovedilla: b as Bovedilla, ...(relleno ? { relleno } : {}) }, v, mat);
    if (!v || v.forma !== "T" || !mat || !s || !viguetaPesable(v, s) || !(BOVEDILLAS as readonly string[]).includes(b)) return undefined;
    return pesoUnidireccional(v, s, gammaMaterial(mat), b as Bovedilla, relleno);
  }
  const mat = ctx.modelo.materiales.find((x) => x.id === (f.material ?? "").trim());
  const h = numeroDe(f, "espesor");
  if (!mat || !h || h <= 0) return undefined;
  const g = gammaMaterial(mat);
  if (tipo === "maciza" || tipo === "cimentacion") return { hormigon: h, gamma: g, hueco: 0, pesoHueco: 0, relleno: 0, metodo: "estimado", pp: g * h };
  const [s, bw, hf, c] = [numeroDe(f, "intereje"), numeroDe(f, "nervio"), numeroDe(f, "capa"), casetonFila(f)];
  if (tipo !== "reticular" || !s || !bw || !hf || !c || !(bw < s) || !(hf < h)) return undefined;
  if (c === "recuperable" && relleno) return undefined;
  return pesoReticular({ h, hf, bw, s }, g, c, relleno);
}

/** El relleno de una fila con la procedencia escrita, si es suya (sin pp escrito). */
function conProcedenciaRelleno(r: { pesoAparente: number } | { pesoPieza: number; piezasM2: number }, f: Fila): Relleno {
  const p = (f.pp ?? "").trim() || !(f.procedencia ?? "").trim() ? undefined : leerProcedencia(f.procedencia!);
  return p && typeof p !== "string" ? { ...r, procedencia: p } : r;
}

/** El pp es obligatorio: un reticular con casetón "perdido" de otro material, o un unidireccional con una vigueta que no es una T ni metálica con su capa. */
export function ppObligatorio(f: Fila, ctx: Contexto): boolean {
  const tipo = tipoFila(f);
  // Con un relleno dado, un casetón «perdido» ya pesa
  if (tipo === "reticular") return casetonFila(f) === "perdido" && !(f.relleno ?? "").trim();
  if (tipo !== "unidireccional") return false;
  const v = viguetaFila(f, ctx);
  const s = numeroDe(f, "intereje");
  if (conChapa(f)) return false;
  if (v && tipologiaFila(f, ctx) === "metalica" && numeroDe(f, "capa") !== undefined) return false;
  return !!v && (v.forma !== "T" || (!!s && !viguetaPesable(v, s)));
}

/** El pp que toma un forjado sin él (`desglosePesoFila`), como texto; undefined si es obligatorio. */
function ppPorDefecto(f: Fila, ctx: Contexto): string | undefined {
  if (ppObligatorio(f, ctx)) return undefined;
  const tipo = tipoFila(f);
  const d = desglosePesoFila(f, ctx);
  const conRelleno = !!(f.relleno ?? "").trim();
  const que = conChapa(f) ? "hormigón + chapa" : tipo === "maciza" || tipo === "cimentacion" ? "γ·canto" : tipo === "reticular" ? (casetonFila(f) === "recuperable" ? "hormigón" : conRelleno ? "hormigón + relleno" : "hormigón + casetón") : `${tipologiaFila(f, ctx) === "metalica" ? "perfiles + capa" : "vigueta"} + ${conRelleno ? "relleno" : "bovedilla"}`;
  return d ? `${textoNumero(Math.round(d.pp * 100) / 100)} = ${que}` : que;
}

/**
 * Forjados (como los paños de CYPECAD): una sola tabla con una columna «tipo». En el modelo siguen
 * siendo dos listas, las losas (maciza o reticular: láminas) y los paños unidireccionales (viguetas
 * como barras, D2), así que el fichero y el cálculo no cambian. Cambiar el tipo de una fila pasa el
 * objeto de una lista a la otra con su id y sus cargas (`convertir` en `operaciones.ts`).
 *
 * «dirección» es el eje 1 de una losa (la dirección de los nervios de un reticular) o la de las
 * viguetas de un unidireccional. Lo que no aplica al tipo de una fila tiene que estar vacío.
 */
const forjados: DefTabla = {
  nombre: "forjados",
  titulo: "Forjados",
  colecciones: ["losas", "panos"],
  prefijo: "L",
  prefijoDe: (f) => (tipoFila(f) === "unidireccional" ? "F" : "L"),
  columnas: [
    id,
    nombre,
    { clave: "planta", titulo: "planta", opciones: opcionesPlantas, referencia: "plantas" },
    { clave: "tipo", titulo: "tipo", ayuda: "maciza (por defecto), reticular, unidireccional o cimentación (una losa maciza sobre el terreno, con su balasto); cambiarlo cambia las columnas que tocan", opciones: fijas(TIPOS_FORJADO) },
    { clave: "contorno", titulo: "contorno", unidad: "m", ayuda: "a ejes de las vigas y los muros en que se apoya: «x y; x y; …» (al menos 3, sin repetir el primero)" },
    { clave: "huecos", titulo: "huecos", unidad: "m", ayuda: "polígonos separados por «|»", defecto: () => "ninguno" },
    { clave: "espesor", titulo: "canto", unidad: "m", ayuda: "maciza y reticular: el canto total; vacío en un unidireccional (sale de la bovedilla y la capa, o de su perfil)" },
    {
      clave: "desnivel",
      titulo: "desnivel",
      unidad: "m",
      ayuda:
        "de la cara superior respecto a la cota de la planta: negativo, más bajo (una terraza, −0,10). Vacío, en la cota. Para que quede a ras de otro forjado, «Enrasar con…» en sus propiedades, por arriba o por abajo. Dos forjados con desniveles distintos que no se solapan en canto necesitan una viga, un muro o un apoyo en su borde común",
      defecto: () => "0 (en la cota)",
    },
    {
      clave: "plano",
      titulo: "plano",
      nombre: "Plano inclinado",
      unidad: "m",
      ayuda:
        "de una cubierta inclinada o una rampa; vacío, horizontal. Lo fácil es darlo en Propiedades («Cota y pendiente»), con un clic en su lado bajo, o con la herramienta «Inclinar». Escrito: dos puntos de la línea de máxima pendiente, o tres cualesquiera, cada uno «x y dz» (dz, m sobre la cota de la planta) separados por «;». Un faldón que sube 1,80 m en 6 m: «0 0; 6 0 1,8». Un punto sobre la cota de otra planta: «0 0 @N1»",
      defecto: (f) => (tipoFila(f) !== "cimentacion" ? "horizontal" : undefined),
    },
    { clave: "material", titulo: "material", ayuda: "el hormigón de una losa o de unas viguetas de hormigón; vacío con viguetas metálicas o de madera (el de su sección)", opciones: materiales_("ninguno: el de la vigueta", (x, f) => admiteMaterial(f && tipoFila(f) === "unidireccional" ? "viguetas" : "losa", x.tipo)), referencia: "materiales" },
    {
      clave: "pp",
      titulo: "pp",
      nombre: "Peso propio",
      unidad: "kN/m²",
      ayuda:
        "peso propio. Vacío, sale solo: γ·canto en una maciza; en un reticular, el hormigón de nervios y capa más el casetón en el hueco (los ábacos, γ·canto); en un unidireccional de hormigón, el nervio y la capa más la bovedilla; con viguetas metálicas y su capa, los perfiles, la capa y la bovedilla. Lo escrito manda (en un reticular, es el de la zona aligerada: los ábacos pesan γ·canto). Obligatorio con un casetón «perdido de otro material», con viguetas metálicas sin capa escrita y con las de madera",
      defecto: ppPorDefecto,
    },
    {
      clave: "direccion",
      titulo: "dirección",
      unidad: "°",
      ayuda: "desde +X. Maciza: la del eje 1 de las láminas (por defecto, 0). Reticular: la de los nervios y su perpendicular. Unidireccional: la de las viguetas (obligatoria)",
      defecto: (f) => (tipoFila(f) === "unidireccional" ? undefined : "0 (según +X)"),
    },
    {
      clave: "balasto",
      titulo: "balasto",
      unidad: "kN/m³",
      ayuda:
        "cimentación: el módulo de balasto vertical k del terreno, ya corregido por el tamaño y la forma de la losa (del estudio geotécnico; lo decide el ingeniero). Admite «50 MN/m³» o «5 kg/cm³». Cada nudo de la malla lleva un muelle con k por su área (Winkler, cálculo lineal) y la losa se malla a l/4 como mucho, con l = (D/k)^¼",
    },
    { clave: "horizontal", titulo: "horizontal", unidad: "kN/m³", ayuda: "cimentación: lo horizontal. Vacío o «coartado» (por defecto): ux y uy coartados en todos sus nudos. Un número: el balasto horizontal kh (rozamiento, empuje pasivo), con muelles en ux y uy; no con el sismo del programa", defecto: (f) => (tipoFila(f) === "cimentacion" ? "coartado" : undefined) },
    { clave: "tension", titulo: "σ admisible", unidad: "kN/m²", ayuda: "cimentación (opcional): la tensión admisible del terreno. Sólo para avisar si la σ máxima de la ELS característica la pasa; la comprobación geotécnica es aparte", defecto: (f) => (tipoFila(f) === "cimentacion" ? "sin aviso" : undefined) },
    { clave: "intereje", titulo: "intereje", unidad: "m", ayuda: "reticular: entre ejes de nervios; unidireccional: entre ejes de viguetas; vacío en una maciza" },
    { clave: "nervio", titulo: "nervio", unidad: "m", ayuda: "reticular y viguetas de hormigón: ancho del nervio (bw)" },
    { clave: "cantoBovedilla", titulo: "canto bov.", nombre: "Canto de bovedilla", unidad: "m", ayuda: "viguetas de hormigón: el alto de la bovedilla. Con la capa hace el canto del forjado: 25 de bovedilla y 5 de capa es un 25+5" },
    { clave: "capa", titulo: "capa", unidad: "m", ayuda: "reticular y viguetas de hormigón: espesor de la capa de compresión (hf). Viguetas metálicas: la capa de hormigón que llevan encima, que cuenta en el peso y en el canto; el perfil trabaja solo (0, sin capa)" },
    { clave: "paso", titulo: "punto de paso", unidad: "m", ayuda: "reticular: un punto «x y» por el que pasan los ejes de un nervio de cada dirección. Vacío, la retícula va centrada en el forjado. En la planta, con el forjado elegido, se mueve arrastrando el círculo con cruz de su cruce de nervios. Sólo cambia dónde se dibujan los nervios y los casetones y adónde redondean los ábacos según las luces, no el cálculo", defecto: (f) => (tipoFila(f) === "reticular" ? "centrado" : undefined) },
    { clave: "caseton", titulo: "casetón", ayuda: "reticular: de qué es el casetón, para el peso propio. Perdido de hormigón (por defecto), cerámico o de poliestireno, recuperable o perdido de otro material (entonces se escribe el pp)", opciones: opcionesCaseton },
    { clave: "abacos", titulo: "ábacos", nombre: "Ábacos dibujados", unidad: "m", ayuda: "reticular: los ábacos con su propia medida, uno a uno (polígonos separados por «|»). Mandan sobre la medida igual para todos. Los que se tocan o casi se unen en un rectángulo", defecto: () => "ninguno" },
    { clave: "abacosPilares", titulo: "ábacos en pilares", nombre: "Ábaco por pilar", unidad: "m", ayuda: "reticular: la misma medida fija para todos los pilares sin un ábaco dibujado. «2» es de 2 × 2 m; «2 x 1,6», 2 según los nervios y 1,6 en perpendicular. No depende de la luz", defecto: () => "ninguno" },
    {
      clave: "multiplicadores",
      titulo: "multiplicadores",
      ayuda: `reticular: la rigidez del aligerado frente a la losa maciza del mismo canto. Vacío, la calculada con los nervios. Si escribe alguno, «m11=0,32 m22=0,27 …» (${MULT.join(", ")}, cada uno en (0, 100]), mandan todos los suyos: los que no escriba valen 1 (la maciza), van con el ν del hormigón y los ábacos, macizos`,
      defecto: () => "los calculados",
    },
    { clave: "chapa", titulo: "chapa", nombre: "Chapa colaborante", ayuda: "unidireccional de chapa colaborante: el perfil y el espesor en mm («MT-60 0,75») y, si no es el de la ficha, su acero («MT-60 0,75 S280»). El canto del forjado va en su columna y el intereje es el ancho de las franjas en que se calcula, 1 m. Otra chapa, con los datos de su ficha, desde Propiedades", opciones: opcionesChapa },
    { clave: "seccion", titulo: "vigueta", ayuda: "unidireccional: el perfil de unas viguetas metálicas o la escuadría de unas de madera. Vacía en unas de hormigón: su sección en T sale del intereje, el nervio, la bovedilla y la capa", opciones: opcionesVigueta, referencia: "secciones" },
    { clave: "continuas", titulo: "continuas", nombre: "Viguetas continuas", ayuda: "viguetas metálicas y de madera. «no», cada vano se apoya en sus vigas, articulado; «sí», la vigueta pasa de un vano al siguiente y tiene momento negativo en el apoyo. Vacío: las de madera, no; las metálicas, sí. Las de hormigón son siempre continuas. Una chapa colaborante, vacío, va vano a vano; con «sí» es una losa continua, con negativos en sus apoyos", opciones: opcionesContinuas },
    { clave: "bovedilla", titulo: "bovedilla", ayuda: "unidireccional: de qué es la bovedilla, para el peso propio. De hormigón (por defecto), cerámica o de poliestireno", opciones: opcionesBovedilla },
    {
      clave: "relleno",
      titulo: "relleno",
      ayuda:
        "reticular y unidireccional: el peso del casetón o la bovedilla de su ficha, en lugar del estimado. «6,5» es un peso específico aparente equivalente, en kN por m³ del hueco entre nervios (no la densidad del material: la pieza tiene sus propios huecos); «12 kg × 6,25», el peso de una pieza por las piezas por m². Lo estimado (7,5, 6, 3,2 y 0,2 kN/m³) es de predimensionamiento, no un peso certificado ni de norma. Un pp escrito manda sobre él",
      defecto: (f) => (tipoFila(f) === "maciza" || tipoFila(f) === "cimentacion" ? undefined : "el estimado del tipo"),
    },
    {
      clave: "procedencia",
      titulo: "procedencia",
      ayuda: "de dónde sale el pp escrito o, sin él, el relleno: «fabricante», «usuario» o «estimado», y si quiere la fuente detrás de «:» («fabricante: Ficha X, 2025»). Sólo se informa (en la ficha y en las hipótesis): no cambia el cálculo",
    },
  ],
  fila(o, ctx) {
    const tipo = tipoForjado(o, ctx);
    if (tipo === "unidireccional") {
      const p = o as unknown as PanoUnidireccional;
      return {
        id: p.id,
        nombre: s(p.nombre),
        planta: p.planta,
        tipo,
        contorno: textoPuntos(p.contorno),
        huecos: p.huecos?.length ? textoPoligonos(p.huecos) : "",
        espesor: n(p.chapa?.canto),
        desnivel: n(p.desnivel),
        plano: p.plano ? textoPlano(p.plano) : "",
        material: s(p.chapa?.material ?? p.vigueta?.material),
        pp: n(p.pp),
        direccion: n(p.direccion),
        intereje: n(p.intereje),
        nervio: n(p.vigueta?.ancho),
        cantoBovedilla: n(p.vigueta?.bovedilla),
        capa: n(p.vigueta?.capa ?? p.capa),
        paso: "",
        caseton: "",
        abacos: "",
        abacosPilares: "",
        multiplicadores: "",
        balasto: "",
        horizontal: "",
        tension: "",
        seccion: s(p.seccion),
        chapa: p.chapa ? textoChapa(p.chapa) : "",
        continuas: p.continuas === undefined ? "" : p.continuas ? "sí" : "no",
        bovedilla: s(p.bovedilla),
        relleno: textoRelleno(p.relleno),
        procedencia: textoProcedenciaFila(p.pp !== undefined ? p.ppProcedencia : p.relleno?.procedencia),
      };
    }
    const l = o as unknown as Losa;
    const r = l.reticular;
    return {
      id: l.id,
      nombre: s(l.nombre),
      planta: l.planta,
      tipo,
      contorno: textoPuntos(l.contorno),
      huecos: l.huecos?.length ? textoPoligonos(l.huecos) : "",
      espesor: n(l.espesor),
      desnivel: n(l.desnivel),
      plano: l.plano ? textoPlano(l.plano) : "",
      material: l.material,
      pp: n(l.pp),
      direccion: n(l.eje1),
      intereje: n(r?.intereje),
      nervio: n(r?.nervio),
      cantoBovedilla: "",
      capa: n(r?.capa),
      paso: r?.paso ? textoPuntos([r.paso]) : "",
      caseton: s(r?.caseton),
      abacos: r?.abacos?.length ? textoPoligonos(r.abacos) : "",
      abacosPilares: textoAbacosPilares(r?.abacosPilares),
      multiplicadores: r?.multiplicadores ? textoClaves(r.multiplicadores as Record<string, number>, MULT) : "",
      balasto: n(l.cimentacion?.balasto),
      horizontal: textoHorizontal(l.cimentacion?.horizontal),
      tension: n(l.cimentacion?.tensionAdmisible),
      seccion: "",
      chapa: "",
      continuas: "",
      bovedilla: "",
      relleno: textoRelleno(r?.relleno),
      procedencia: textoProcedenciaFila(l.pp !== undefined ? l.ppProcedencia : r?.relleno?.procedencia),
    };
  },
  objeto(f) {
    const L = new Lector(f);
    const tipo = tipoFila(f);
    const comun = { id: L.texto("id") ?? "", nombre: L.texto("nombre"), planta: L.texto("planta", { obligatorio: true }), contorno: L.puntos("contorno", { obligatorio: true, min: 3 }), huecos: L.poligonos("huecos"), desnivel: L.numero("desnivel") };
    // El relleno y la procedencia (2026-11-05): la procedencia es la del pp escrito o, sin él, la del relleno
    const tr = L.texto("relleno");
    const rl = tr === undefined ? undefined : leerRelleno(tr);
    if (typeof rl === "string") L.errores.push({ columna: "relleno", mensaje: rl });
    const tp = L.texto("procedencia");
    const pr = tp === undefined ? undefined : leerProcedencia(tp);
    if (typeof pr === "string") L.errores.push({ columna: "procedencia", mensaje: pr });
    const conPp = L.texto("pp") !== undefined;
    if (pr && typeof pr !== "string" && !conPp && !rl) L.errores.push({ columna: "procedencia", mensaje: "es la del pp o la del relleno escritos: escriba uno de los dos" });
    const ppProcedencia = conPp && typeof pr === "object" ? pr : undefined;
    const relleno = rl && typeof rl === "object" ? (!conPp && typeof pr === "object" ? { ...rl, procedencia: pr } : rl) : undefined;
    if (tipo !== "cimentacion") L.vacias(DE_CIMENTACION, tipo === "unidireccional" ? "a un unidireccional" : `a una losa ${tipo}`);
    if (tipo === "unidireccional") {
      const tc = L.texto("chapa");
      L.vacias([...(tc === undefined ? ["espesor"] : []), ...DEL_RETICULAR.filter((c) => c !== "nervio" && c !== "capa")], "a un unidireccional");
      // UN4: de chapa colaborante, con su canto y su hormigón
      const lc = tc === undefined ? undefined : leerChapa(tc);
      if (typeof lc === "string") L.errores.push({ columna: "chapa", mensaje: lc });
      const chapa = typeof lc === "object" ? { ...lc, canto: L.longitud("espesor", { obligatorio: true, max: 0.5 }), material: L.texto("material", { obligatorio: true }) } : undefined;
      if (tc !== undefined) L.vacias(["seccion", "nervio", "cantoBovedilla", "capa", "bovedilla", "relleno"], "a una chapa colaborante (el canto, en su columna)");
      // UN: por sus medidas (hormigón) o por su sección (metálicas, de madera)
      const seccion = tc !== undefined ? undefined : L.texto("seccion");
      const vigueta =
        seccion !== undefined || tc !== undefined
          ? undefined
          : {
              ancho: L.longitud("nervio", { obligatorio: true, max: LONGITUD_MAXIMA.nervio }),
              bovedilla: L.longitud("cantoBovedilla", { obligatorio: true, max: LONGITUD_MAXIMA.nervio }),
              capa: L.longitud("capa", { obligatorio: true, max: LONGITUD_MAXIMA.nervio }),
              material: L.texto("material", { obligatorio: true }),
            };
      if (seccion !== undefined) L.vacias(["nervio", "cantoBovedilla", "material"], "a unas viguetas con su sección (sus medidas y su material van en ella)");
      const continuas = L.opcion("continuas", ["sí", "no"] as const);
      // LI5: el plano de un paño de viguetas inclinado
      const tplU = L.texto("plano");
      const planoU = tplU === undefined ? undefined : leerPlano(tplU);
      if (typeof planoU === "string") L.errores.push({ columna: "plano", mensaje: planoU });
      const r = resultado(L, {
        ...comun,
        plano: typeof planoU === "object" ? planoU : undefined,
        direccion: L.numero("direccion", { obligatorio: true }),
        intereje: L.longitud("intereje", { obligatorio: true, max: LONGITUD_MAXIMA.intereje }),
        vigueta,
        chapa,
        seccion,
        capa: seccion === undefined ? undefined : L.numero("capa", { min: 0, max: LONGITUD_MAXIMA.nervio }),
        pp: L.numero("pp", { min: 0 }),
        ppProcedencia,
        continuas: continuas === undefined ? undefined : continuas === "sí",
        bovedilla: tc !== undefined ? undefined : L.opcion("bovedilla", BOVEDILLAS),
        relleno: tc !== undefined ? undefined : relleno,
      });
      return r.ok ? { ...r, coleccion: "panos" } : r;
    }
    if (tipo !== "maciza" && tipo !== "reticular" && tipo !== "cimentacion") {
      L.errores.push({ columna: "tipo", mensaje: `«${f.tipo}» no es un tipo de forjado: ${TIPOS_FORJADO.join(", ")}` });
      return { ok: false, errores: L.errores };
    }
    L.vacias(["seccion", "chapa", "cantoBovedilla", "bovedilla", "continuas"], `a una losa ${tipo}`);
    let reticular: Losa["reticular"];
    let cimentacion: Losa["cimentacion"];
    if (tipo === "maciza" || tipo === "cimentacion") L.vacias(["intereje", ...DEL_RETICULAR, "relleno"], tipo === "maciza" ? "a una losa maciza" : "a una losa de cimentación");
    if (tipo === "cimentacion") L.vacias(["plano"], "a una losa de cimentación");
    // LI: el plano de una losa inclinada
    const tpl = tipo === "cimentacion" ? undefined : L.texto("plano");
    const plano = tpl === undefined ? undefined : leerPlano(tpl);
    if (typeof plano === "string") L.errores.push({ columna: "plano", mensaje: plano });
    if (tipo === "cimentacion") cimentacion = cimentacionFila(L);
    else if (tipo === "reticular")
      reticular = limpio({
        intereje: L.longitud("intereje", { obligatorio: true, max: LONGITUD_MAXIMA.intereje }),
        nervio: L.longitud("nervio", { obligatorio: true, max: LONGITUD_MAXIMA.nervio }),
        capa: L.longitud("capa", { obligatorio: true, max: LONGITUD_MAXIMA.nervio }),
        paso: puntoPasoFila(L),
        caseton: L.opcion("caseton", CASETONES),
        abacos: L.poligonos("abacos"),
        abacosPilares: abacosPilaresFila(L, f),
        multiplicadores: L.claves("multiplicadores", MULT, { max: 100 }),
        relleno,
      }) as Losa["reticular"];
    const r = resultado(L, {
      ...comun,
      espesor: L.longitud("espesor", { obligatorio: true, max: LONGITUD_MAXIMA.espesor }),
      material: L.texto("material", { obligatorio: true }),
      pp: L.numero("pp", { min: 0 }),
      ppProcedencia,
      eje1: L.numero("direccion"),
      plano: typeof plano === "object" ? plano : undefined,
      reticular,
      cimentacion,
    });
    return r.ok ? { ...r, coleccion: "losas" } : r;
  },
  plantas: (o) => [o.planta as string],
  aplica(clave, f) {
    const propias = PROPIAS[tipoFila(f) as TipoForjado];
    return !propias || !DE_ALGUNO.has(clave) || propias.includes(clave) || (clave === "espesor" && conChapa(f));
  },
  // UN: lo que no es de sus viguetas. De madera, sin bovedillas; de hormigón, sin sección y siempre continuas
  sobra(clave, ctx, f) {
    if (!f || tipoFila(f) !== "unidireccional") return false;
    const tp = tipologiaFila(f, ctx);
    if (clave === "chapa") return tp !== "chapa";
    if (tp === "chapa") return ["seccion", "nervio", "cantoBovedilla", "capa", "bovedilla", "relleno"].includes(clave);
    if (clave === "seccion") return tp === "hormigon";
    if (clave === "nervio" || clave === "cantoBovedilla" || clave === "material") return tp !== "hormigon";
    if (clave === "capa") return tp !== "hormigon" && tp !== "metalica";
    if (clave === "continuas") return tp !== "metalica" && tp !== "madera";
    return (clave === "bovedilla" || clave === "relleno") && tp === "madera";
  },
  obligatoria: (clave, f, ctx) => clave === "pp" && ppObligatorio(f, ctx),
  conValor(f, clave, valor) {
    const r: Record<string, string> = { ...f, [clave]: valor };
    if (clave === "chapa" && tipoFila(f) === "unidireccional") {
      // UN4: con chapa, sólo lo suyo; sin ella, unas viguetas de hormigón corrientes
      const [antes, ahora] = [!!(f.chapa ?? "").trim(), !!valor.trim()];
      if (ahora && !antes) return { ...r, ...aChapa(valor, r.material) };
      if (!ahora && antes) return { ...r, espesor: "", intereje: textoNumero(VIGUETA_TIPICA.intereje), nervio: textoNumero(VIGUETA_TIPICA.nervio), cantoBovedilla: textoNumero(VIGUETA_TIPICA.bovedilla), capa: textoNumero(VIGUETA_TIPICA.capa), continuas: "" };
      return r;
    }
    if (clave === "seccion" && tipoFila(f) === "unidireccional") {
      // UN: con su sección, las medidas sobran; sin ella, unas de hormigón corrientes
      const [antes, ahora] = [!!(f.seccion ?? "").trim(), !!valor.trim()];
      if (ahora && !antes) for (const k of ["nervio", "cantoBovedilla", "capa", "material"]) r[k] = "";
      if (!ahora && antes) Object.assign(r, { nervio: textoNumero(VIGUETA_TIPICA.nervio), cantoBovedilla: textoNumero(VIGUETA_TIPICA.bovedilla), capa: textoNumero(VIGUETA_TIPICA.capa), continuas: "" });
      return r;
    }
    if (clave !== "tipo" || tipoFila(r) === tipoFila(f)) return r;
    // UN: a unas viguetas de hormigón, con lo que se sabe de la losa y, si no, con unas medidas corrientes; y al revés
    const [h, hf, hb] = [numeroDe(f, "espesor"), numeroDe(f, "capa"), numeroDe(f, "cantoBovedilla")];
    const m9 = (v: number) => textoNumero(Math.round(v * 1e9) / 1e9);
    if (tipoFila(r) === "unidireccional") {
      const capa = hf ?? VIGUETA_TIPICA.capa;
      r.cantoBovedilla = m9(tipoFila(f) === "reticular" && h && h > capa ? h - capa : VIGUETA_TIPICA.bovedilla);
      for (const [k, v] of [["intereje", VIGUETA_TIPICA.intereje], ["nervio", VIGUETA_TIPICA.nervio], ["capa", capa]] as const) if (!(r[k] ?? "").trim()) r[k] = m9(v);
    } else if (tipoFila(f) === "unidireccional" && !(r.espesor ?? "").trim() && hb && hf) r.espesor = m9(hb + hf);
    for (const k of DE_ALGUNO) if (forjados.aplica!(k, f) && !forjados.aplica!(k, r)) r[k] = "";
    r.pp = "";
    return r;
  },
};

/** El principio del id de un muro de fábrica («MF1»): el de uno de hormigón es «M1». */
export const PREFIJO_MURO_FABRICA = "MF";

/** ¿Es de fábrica el muro? */
export const esMuroFabrica = (o: Objeto, m: ModeloFisico): boolean => esFabrica(m.materiales.find((x) => x.id === o.material));

// ─── Muros ──────────────────────────────────────────────────────────────────────────────────────

const muros: DefTabla = {
  nombre: "muros",
  titulo: "Muros",
  colecciones: ["muros"],
  prefijo: "M",
  suyo: (o, m) => !esMuroFabrica(o, m),
  columnas: [
    id,
    nombre,
    { clave: "puntos", titulo: "puntos", unidad: "m", ayuda: "eje en planta: «x y; x y; …» (al menos 2); un núcleo cerrado repite el primero al final" },
    { clave: "desde", titulo: "desde", ayuda: "planta de la base", opciones: opcionesPlantas, referencia: "plantas" },
    { clave: "hasta", titulo: "hasta", ayuda: "planta de la cabeza", opciones: opcionesPlantas, referencia: "plantas" },
    { clave: "espesor", titulo: "espesor", unidad: "m" },
    { clave: "material", titulo: "material", opciones: materiales_(undefined, (x) => !esFabrica(x) && admiteMaterial("muro", x.tipo)), referencia: "materiales" },
    {
      clave: "base",
      titulo: "base",
      ayuda: "empotrado (por defecto), articulado o ninguno (nace sobre una viga, una losa u otro muro). Vacía en una losa de cimentación, se apoya en ella",
      opciones: (ctx, f) => fijas(["empotrado", "articulado", "ninguno"], baseDefecto(f && losaBajo(ctx, f, "muros")))(),
    },
    { clave: "huecos", titulo: "huecos", unidad: "m", ayuda: "rectángulos en alzado, «desde hasta z0 z1 | …»: estaciones a lo largo del eje y alturas sobre la base" },
  ],
  fila(o) {
    const w = o as unknown as Muro;
    return {
      id: w.id,
      nombre: s(w.nombre),
      puntos: textoPuntos(w.puntos),
      desde: w.desde,
      hasta: w.hasta,
      espesor: n(w.espesor),
      material: w.material,
      base: s(w.base),
      huecos: w.huecos?.length ? textoGrupos(w.huecos.map((h) => [h.desde, h.hasta, h.z0, h.z1])) : "",
    };
  },
  objeto(f) {
    const L = new Lector(f);
    const h = L.grupos("huecos", 4);
    return resultado(L, {
      id: L.texto("id") ?? "",
      nombre: L.texto("nombre"),
      puntos: L.puntos("puntos", { obligatorio: true, min: 2 }),
      desde: L.texto("desde", { obligatorio: true }),
      hasta: L.texto("hasta", { obligatorio: true }),
      espesor: L.longitud("espesor", { obligatorio: true, max: LONGITUD_MAXIMA.espesor }),
      material: L.texto("material", { obligatorio: true }),
      base: L.opcion("base", ["empotrado", "articulado", "ninguno"] as const),
      huecos: h?.map(([desde, hasta, z0, z1]) => ({ desde, hasta, z0, z1 })),
    });
  },
  plantas: (o, ctx) => rango(ctx.modelo, o.desde, o.hasta),
};

/** Los muros de carga de fábrica: los mismos datos, con lo que en ellos significa cada uno. */
const murosFabrica: DefTabla = {
  ...muros,
  nombre: "murosFabrica",
  titulo: "Muros de fábrica",
  prefijo: PREFIJO_MURO_FABRICA,
  suyo: esMuroFabrica,
  columnas: muros.columnas.map((c) =>
    c.clave === "material"
      ? { ...c, titulo: "fábrica", ayuda: "la pieza y su resistencia: un material de fábrica", opciones: materiales_(undefined, esFabrica) }
      : c.clave === "base"
        ? { ...c, ayuda: "vacía, en la cimentación; ninguno, si nace sobre una viga, un forjado u otro muro. Un muro de fábrica no lleva momento a su base" }
        : c.clave === "espesor"
          ? { ...c, ayuda: "sin revestir; al menos 0,115 (medio pie)" }
          : c,
  ),
};

// ─── Apoyos lineales ────────────────────────────────────────────────────────────────────────────

const apoyosLineales: DefTabla = {
  nombre: "apoyosLineales",
  titulo: "Apoyos lineales",
  colecciones: ["apoyosLineales"],
  prefijo: "AL",
  columnas: [
    id,
    { clave: "planta", titulo: "planta", opciones: opcionesPlantas, referencia: "plantas" },
    { clave: "puntos", titulo: "puntos", unidad: "m", ayuda: "polilínea sobre una losa o el eje de un muro: «x y; x y; …» (al menos 2)" },
    { clave: "coartados", titulo: "coartados", ayuda: COARTADOS },
  ],
  fila(o) {
    const a = o as unknown as ApoyoLineal;
    return { id: a.id, planta: a.planta, puntos: textoPuntos(a.puntos), coartados: textoGdl(a.coartados) };
  },
  objeto(f) {
    const L = new Lector(f);
    return resultado(L, { id: L.texto("id") ?? "", planta: L.texto("planta", { obligatorio: true }), puntos: L.puntos("puntos", { obligatorio: true, min: 2 }), coartados: L.gdl("coartados", { obligatorio: true }) });
  },
  plantas: (o) => [o.planta as string],
};

// ─── Ejes de replanteo ──────────────────────────────────────────────────────────────────────────

const ejes: DefTabla = {
  nombre: "ejes",
  titulo: "Ejes",
  colecciones: ["ejes"],
  prefijo: "E",
  columnas: [
    { ...id, ayuda: "lo que dicen sus burbujas si no tiene nombre («A», «1»); único en todo el modelo" },
    { ...nombre, ayuda: "lo que dicen sus burbujas, si no es el id" },
    { clave: "x0", titulo: "x desde", unidad: "m" },
    { clave: "y0", titulo: "y desde", unidad: "m" },
    { clave: "x1", titulo: "x hasta", unidad: "m" },
    { clave: "y1", titulo: "y hasta", unidad: "m" },
  ],
  fila(o) {
    const e = o as unknown as EjeReplanteo;
    return { id: e.id, nombre: s(e.nombre), x0: n(e.desde[0]), y0: n(e.desde[1]), x1: n(e.hasta[0]), y1: n(e.hasta[1]) };
  },
  objeto(f, _ctx, base) {
    const L = new Lector(f);
    const [x0, y0, x1, y1] = (["x0", "y0", "x1", "y1"] as const).map((c) => L.numero(c, { obligatorio: true }));
    if (x0 !== undefined && y0 !== undefined && x1 === x0 && y1 === y0) L.errores.push({ columna: "x1", mensaje: "los dos extremos del eje son el mismo punto" });
    return resultado(L, { ...base, id: L.texto("id") ?? "", nombre: L.texto("nombre"), desde: [x0, y0], hasta: [x1, y1] });
  },
  plantas: () => null,
};

// ─── Apoyos ─────────────────────────────────────────────────────────────────────────────────────

const apoyos: DefTabla = {
  nombre: "apoyos",
  titulo: "Apoyos",
  colecciones: ["apoyos"],
  prefijo: "A",
  columnas: [id, { clave: "planta", titulo: "planta", opciones: opcionesPlantas, referencia: "plantas" }, { clave: "x", titulo: "x", unidad: "m" }, { clave: "y", titulo: "y", unidad: "m" }, { clave: "coartados", titulo: "coartados", ayuda: COARTADOS }],
  fila(o) {
    const a = o as unknown as ApoyoFisico;
    return { id: a.id, planta: a.planta, x: n(a.x), y: n(a.y), coartados: textoGdl(a.coartados) };
  },
  objeto(f, _ctx, base) {
    const L = new Lector(f);
    return resultado(L, { ...base, id: L.texto("id") ?? "", planta: L.texto("planta", { obligatorio: true }), x: L.numero("x", { obligatorio: true }), y: L.numero("y", { obligatorio: true }), coartados: L.gdl("coartados", { obligatorio: true }) });
  },
  plantas: (o) => [o.planta as string],
};

// ─── Casos ──────────────────────────────────────────────────────────────────────────────────────

/** Las acciones de las combinaciones (`TipoAccion`), con lo que es cada una. */
const ACCIONES = [
  ["G", "permanente (peso, empuje o agua)"],
  ["Q", "sobrecarga de uso"],
  ["S", "nieve"],
  ["W", "viento"],
  ["T", "temperatura"],
  ["E", "sismo"],
  ["A", "accidental"],
  ["N", "nocional (de un caso vertical)"],
] as const;
const PSI = ["uso-A", "uso-B", "uso-C", "uso-D", "uso-E", "uso-G1", "uso-G2", "nieve-hasta-1000", "nieve-mas-de-1000", "viento", "temperatura"] as const;
const casos: DefTabla = {
  nombre: "casos",
  titulo: "Casos",
  colecciones: ["casos"],
  prefijo: "C",
  columnas: [
    id,
    nombre,
    { clave: "pesoPropio", titulo: "peso propio", ayuda: "«sí»: el peso de pilares, vigas, losas y muros, sacado del modelo, va a este caso; sólo uno puede llevarlo", opciones: fijas(["sí", "no"], "no") },
    {
      clave: "tipo",
      titulo: "acción",
      ayuda: "el tipo de acción del CTE, que decide sus γ y ψ y con qué otras se combina: G permanente, Q uso, S nieve, W viento, T temperatura, E sismo, A accidental o N nocional; vacía: se calcula, pero no entra en las combinaciones CTE/NCSE",
      opciones: () => [{ valor: "", texto: "(sin acción: fuera de las combinaciones)" }, ...ACCIONES.map(([valor, nombre]) => ({ valor, texto: `${valor} · ${nombre}` }))],
    },
    { clave: "psi", titulo: "ψ", ayuda: `simultaneidad (DB SE, tabla 4.2): ψ0 al acompañar a otra variable, ψ1 frecuente, ψ2 casi permanente; por su nombre (${PSI.join(", ")}) o «ψ0 ψ1 ψ2»`, opciones: fijas(PSI, "sin dar") },
    { clave: "familia", titulo: "familia", ayuda: "un nombre común a casos que se excluyen (el viento en ±X y ±Y): en cada combinación entra como mucho uno. No en G ni en N; en sismo, sólo entre los de una misma dirección" },
    { clave: "permanente", titulo: "permanente", ayuda: "sólo en G, la fila de la tabla 4.1: peso (γ 1,35 / 0,80, por defecto), empuje del terreno (1,35 / 0,70) o agua (1,20 / 0,90)", opciones: fijas(["peso", "empuje", "agua"], "peso") },
    { clave: "direccion", titulo: "dirección", ayuda: "W, E y N: el eje global en que empuja, X o Y; en sismo, la otra dirección entra al 30 %", opciones: fijas(["X", "Y"], "sin dirección") },
    { clave: "signo", titulo: "signo", ayuda: "W y N: el sentido, hacia +eje (1) o −eje (-1); una N sin signo vale para los dos sentidos", opciones: fijas(["1", "-1"], "sin signo") },
    { clave: "derivadoDe", titulo: "deriva de", ayuda: "N: el caso vertical (G, Q o S) cuyo peso la genera; entra con su mismo factor", opciones: casos_("ninguno"), referencia: "casos" },
    { clave: "duracion", titulo: "duración", ayuda: "clase de duración (DB SE-M, tabla 2.2), sólo para el kmod de la madera: permanente, larga, media, corta o instantánea; por defecto, la de la acción", opciones: fijas(["permanente", "larga", "media", "corta", "instantanea"], "la del tipo") },
  ],
  // Lo que pide cada acción (`CasoCarga` de `src/combinaciones/generador.ts`); lo que no, la hoja lo apaga
  aplica(clave, f) {
    const t = (f.tipo ?? "").trim().toUpperCase();
    if (clave === "id" || clave === "nombre" || clave === "pesoPropio") return true;
    if (!t) return false;
    if (clave === "psi") return "QSWT".includes(t);
    // F12: una familia no vale en G ni en N; si el fichero la trae, se enseña para poder quitarla
    if (clave === "familia") return (t !== "G" && t !== "N") || !!(f.familia ?? "").trim();
    if (clave === "permanente") return t === "G";
    if (clave === "direccion") return "WEN".includes(t);
    if (clave === "signo") return t === "W" || t === "N";
    if (clave === "derivadoDe") return t === "N";
    return true;
  },
  fila(o) {
    const c = o as unknown as CasoFisico;
    const a = c.accion;
    return {
      id: c.id,
      nombre: s(c.nombre),
      pesoPropio: textoBooleano(c.pesoPropio),
      tipo: s(a?.tipo),
      psi: a?.psi === undefined ? "" : typeof a.psi === "string" ? a.psi : `${n(a.psi.psi0)} ${n(a.psi.psi1)} ${n(a.psi.psi2)}`,
      familia: s(a?.familia),
      permanente: s(a?.permanente),
      direccion: s(a?.direccion),
      signo: a?.signo === undefined ? "" : String(a.signo),
      derivadoDe: s(a?.derivadoDe),
      duracion: s(a?.duracion),
    };
  },
  objeto(f, _ctx, base) {
    const L = new Lector(f);
    const tipo = L.opcion("tipo", ["G", "Q", "S", "W", "T", "E", "A", "N"] as const);
    let accion: AccionCaso | undefined;
    const ACCION = ["psi", "familia", "permanente", "direccion", "signo", "derivadoDe", "duracion"];
    if (tipo === undefined) L.vacias(ACCION, "sin acción");
    else {
      let psi: AccionCaso["psi"];
      const tp = L.texto("psi");
      if (tp !== undefined) {
        const nombrado = PSI.find((x) => x.toLowerCase() === tp.toLowerCase());
        if (nombrado) psi = nombrado;
        else {
          const v = L.vector("psi");
          if (v) psi = { psi0: v[0], psi1: v[1], psi2: v[2] };
        }
      }
      const signo = L.opcion("signo", ["1", "-1", "+1"] as const);
      accion = limpio({
        ...(base?.accion as object | undefined),
        tipo,
        psi,
        familia: L.texto("familia"),
        permanente: L.opcion("permanente", ["peso", "empuje", "agua"] as const),
        direccion: L.opcion("direccion", ["X", "Y"] as const),
        signo: signo === undefined ? undefined : signo === "-1" ? -1 : 1,
        derivadoDe: L.texto("derivadoDe"),
        duracion: L.opcion("duracion", ["permanente", "larga", "media", "corta", "instantanea"] as const),
      }) as AccionCaso;
    }
    return resultado(L, { ...base, id: L.texto("id") ?? "", nombre: L.texto("nombre"), pesoPropio: L.booleano("pesoPropio"), accion });
  },
  plantas: () => null,
};

/** Los coeficientes de viento a mano de una cara (VC-a), por sentido. */
const SENTIDOS_CPE = ["+X", "-X", "+Y", "-Y"] as const;
const COLUMNAS_CPE: Columna[] = SENTIDOS_CPE.map((x) => ({
  clave: `cpe${x}`,
  titulo: `cpe ${x.replace("-", "−")}`,
  nombre: `Viento ${x.replace("-", "−")}`,
  ayuda: `el coeficiente de presión de toda la cara con el viento hacia ${x.replace("-", "−")}, en lugar del de la norma: positivo empuja contra la cara, negativo tira de ella`,
  defecto: () => "el de la norma",
}));
const filaCpe = (c: Fachada["cpe"]): Fila => Object.fromEntries(SENTIDOS_CPE.map((x) => [`cpe${x}`, c?.[x] === undefined ? "" : textoNumero(c[x])]));
function leerCpe(L: Lector): Fachada["cpe"] | undefined {
  const r = Object.fromEntries(SENTIDOS_CPE.map((x) => [x, L.numero(`cpe${x}`, { min: -5, max: 5 })]).filter(([, v]) => v !== undefined));
  return Object.keys(r).length ? r : undefined;
}

// ─── Escaleras (fase ES) ─────────────────────────────────────────────────────────────────────────

/** «barandilla 0,5», «cerramiento 2» o «cerramiento 2 x 1,2» (kN/m² y m de alto). */
const textoBorde = (b: BordeEscalera | undefined): string => (!b ? "" : `${b.tipo} ${n(b.peso)}${b.tipo === "cerramiento" && b.altura !== undefined ? ` x ${n(b.altura)}` : ""}`);
function leerBorde(L: Lector, c: string): BordeEscalera | undefined {
  const t = L.texto(c);
  if (t === undefined) return undefined;
  const x = /^(barandilla|cerramiento)\s+([\d.,]+)(?:\s*[x×]\s*([\d.,]+))?$/i.exec(t);
  const [peso, altura] = [x?.[2], x?.[3]].map((y) => (y === undefined ? undefined : leerNumero(y)));
  if (!x || typeof peso !== "number" || typeof altura === "string" || (altura !== undefined && x[1]!.toLowerCase() === "barandilla")) {
    L.errores.push({ columna: c, mensaje: "tiene que ser «barandilla 0,5» (kN/m) o «cerramiento 2» (kN/m²), con su altura si no llega arriba: «cerramiento 2 x 1,2»" });
    return undefined;
  }
  return x[1]!.toLowerCase() === "barandilla" ? { tipo: "barandilla", peso } : { tipo: "cerramiento", peso, ...(altura !== undefined ? { altura } : {}) };
}
/** Los cantos con que empieza cada tipo, m (los de la herramienta). */
const [LIGERA_CANTO, LOSA_CANTO] = [0.25, 0.16];
const dosTramos = (f: Fila) => (f.tabicas ?? "").split(/[+\s]+/).filter(Boolean).length > 1;
const casosDeTipo = (tipo: "G" | "Q") => (ctx: Contexto): Opcion[] => [{ valor: "", texto: "(el primero)" }, ...ctx.modelo.casos.filter((c) => c.accion?.tipo === tipo && !c.pesoPropio).map((c) => ({ valor: c.id, texto: c.nombre ? `${c.id} · ${c.nombre}` : c.id }))];
const APOYO_RELLANO: Readonly<Record<string, readonly string[]>> = { pies: ["pie"], murete: ["espesor", "materialMurete", "pie"], muro: ["sobre"], viga: ["sobre", "b", "h"] };

const escaleras: DefTabla = {
  nombre: "escaleras",
  titulo: "Escaleras",
  colecciones: ["escaleras"],
  prefijo: "ES",
  columnas: [
    id,
    nombre,
    { clave: "desde", titulo: "desde", ayuda: "la planta de la que arranca", opciones: opcionesPlantas, referencia: "plantas" },
    { clave: "hasta", titulo: "hasta", ayuda: "la planta a la que llega, pasando por las de en medio", opciones: opcionesPlantas, referencia: "plantas" },
    { clave: "forma", titulo: "forma", opciones: () => [{ valor: "recta" }, { valor: "L", texto: "en L" }, { valor: "U", texto: "de ida y vuelta" }, { valor: "C", texto: "en C, de tres tramos" }] },
    { clave: "giro", titulo: "giro", nombre: "Gira a la", ayuda: "hacia dónde gira subiendo", opciones: fijas(["izquierda", "derecha"]) },
    { clave: "x", titulo: "x", unidad: "m", ayuda: "el medio de su primera tabica" },
    { clave: "y", titulo: "y", unidad: "m", ayuda: "el medio de su primera tabica" },
    { clave: "direccion", titulo: "dirección", nombre: "Dirección", unidad: "°", ayuda: "hacia dónde sube el primer tramo, desde +X" },
    { clave: "ancho", titulo: "ancho", unidad: "m", ayuda: "el de cada tramo" },
    { clave: "ojo", titulo: "ojo", unidad: "m", ayuda: "la separación entre los dos tramos", defecto: () => "0" },
    { clave: "meseta", titulo: "rellano", nombre: "Largo del rellano", unidad: "m", ayuda: "en el sentido del primer tramo", defecto: () => "el ancho" },
    { clave: "tabicas", titulo: "tabicas", nombre: "Tabicas por tramo", ayuda: "las de cada tramo, de abajo arriba: «9 + 9», «6 + 6 + 6» en C, o «16» en una recta sin rellano. Su alto sale de la altura de la planta" },
    { clave: "pisos", titulo: "otras plantas", nombre: "Tabicas de otras plantas", ayuda: "las de la subida a una planta de otra altura: «N2: 12 + 12; N3: 10 + 10». Las demás, las de arriba", defecto: () => "las mismas" },
    { clave: "huella", titulo: "huella", unidad: "m" },
    { clave: "tipo", titulo: "tipo", nombre: "Tipo", ayuda: "de hormigón, y el programa la calcula y la arma; o ligera, de madera o metálica: carga el edificio con su peso, y la calcula quien la fabrica", opciones: () => [{ valor: "hormigón", texto: "de hormigón" }, { valor: "ligera", texto: "ligera (madera o metálica)" }] },
    { clave: "canto", titulo: "canto", nombre: "Canto", unidad: "m", ayuda: "el grueso de la losa, en perpendicular a ella, sin los peldaños; en una ligera, el canto de las zancas" },
    { clave: "peso", titulo: "peso", nombre: "Peso propio", unidad: "kN/m²", ayuda: "de una ligera: lo que pesan su estructura y sus peldaños, en planta. Lo da quien la fabrica" },
    { clave: "material", titulo: "material", nombre: "Material", opciones: materiales_(undefined, (x, f) => admiteMaterial("escalera", x.tipo) && (!f?.tipo?.trim() || (f.tipo.trim() === "ligera") === (x.tipo !== "hormigon"))), referencia: "materiales" },
    { clave: "apoyo", titulo: "apoyo", nombre: "El rellano apoya en", ayuda: "un murete que es de la escalera, muros del modelo o una viga entre dos pilares; una ligera, también en pies derechos. Una recta puede ir sin él, de forjado a forjado", opciones: (_ctx, f) => [{ valor: "", texto: "(nada)" }, ...(f && (f.tipo ?? "") !== "ligera" ? [] : [{ valor: "pies", texto: "pies derechos" }]), { valor: "murete" }, { valor: "muro" }, { valor: "viga" }] },
    { clave: "en", titulo: "dónde", nombre: "Por dónde", ayuda: "por el fondo (en L y en C, los dos lados de fuera de cada rellano), por la arista en que acaba el primer tramo o por sus dos lados", opciones: () => [{ valor: "", texto: "(el fondo)" }, { valor: "fondo", texto: "el fondo" }, { valor: "arranque", texto: "la arista de los tramos" }, { valor: "lados", texto: "los dos lados" }], defecto: () => "el fondo" },
    { clave: "espesor", titulo: "e. murete", nombre: "Espesor del murete", unidad: "m" },
    { clave: "materialMurete", titulo: "mat. murete", nombre: "Material del murete", opciones: materiales_(undefined, (x) => admiteMaterial("murete", x.tipo)), referencia: "materiales" },
    { clave: "pie", titulo: "pie", nombre: "Nace en", ayuda: "la planta del pie del murete o de los pies derechos. Por encima de la cimentación, su carga va al forjado", opciones: (ctx) => [{ valor: "", texto: "(la de arranque)" }, ...opcionesPlantas(ctx)], referencia: "plantas" },
    { clave: "sobre", titulo: "sobre", nombre: "Muros o pilares", ayuda: "los muros en que apoya el rellano, o los dos pilares entre los que va su viga, separados por comas" },
    { clave: "b", titulo: "b viga", nombre: "Ancho de la viga", unidad: "m" },
    { clave: "h", titulo: "h viga", nombre: "Canto de la viga", unidad: "m" },
    { clave: "solado", titulo: "solado", unidad: "kN/m²", ayuda: "el solado y el revestimiento, en planta. La losa y los peldaños los pesa el programa" },
    { clave: "uso", titulo: "uso", nombre: "Sobrecarga de uso", unidad: "kN/m²", ayuda: "entera, con el 1 kN/m² de más de las escaleras en viviendas y oficinas (DB SE-AE 3.1.1): 3 en viviendas" },
    { clave: "izquierdo", titulo: "borde izq.", nombre: "Borde izquierdo", ayuda: "subiendo: «barandilla 0,5» (kN/m) o «cerramiento 2» (kN/m²); con su altura si no llega al tramo de encima, «cerramiento 2 x 1,2»" },
    { clave: "derecho", titulo: "borde der.", nombre: "Borde derecho", ayuda: "subiendo: «barandilla 0,5» (kN/m) o «cerramiento 2» (kN/m²); con su altura si no llega al tramo de encima, «cerramiento 2 x 1,2»" },
    { clave: "muertas", titulo: "caso CM", nombre: "Caso de las cargas muertas", opciones: casosDeTipo("G"), referencia: "casos" },
    { clave: "casoUso", titulo: "caso uso", nombre: "Caso del uso", opciones: casosDeTipo("Q"), referencia: "casos" },
    { clave: "deslizante", titulo: "desliza", nombre: "Llegada con junta", ayuda: "sí: la llegada a cada forjado puede deslizar, y la escalera no participa en el sismo. Si no, se puede tener en cuenta en Cargas, Sismo", opciones: fijas(["sí", "no"], "no") },
    { clave: "restringida", titulo: "uso restringido", nombre: "Uso restringido", ayuda: "sí: dentro de una vivienda. Sus peldaños, con los límites del DB SUA 1, 4.1", opciones: fijas(["sí", "no"], "no") },
  ],
  fila(o) {
    const e = o as unknown as Escalera;
    const r = e.rellano;
    return {
      id: e.id, nombre: s(e.nombre), desde: e.desde, hasta: e.hasta, forma: e.forma, giro: s(e.giro), x: n(e.inicio[0]), y: n(e.inicio[1]), direccion: n(e.direccion),
      ancho: n(e.ancho), ojo: n(e.ojo), meseta: n(e.meseta), tabicas: e.tabicas.join(" + "), pisos: (e.pisos ?? []).map((x) => `${x.planta}: ${x.tabicas.join(" + ")}`).join("; "), huella: n(e.huella), tipo: e.peso !== undefined ? "ligera" : "hormigón", canto: n(e.canto), peso: n(e.peso), material: e.material,
      apoyo: s(r?.apoyo), en: s(r?.en), espesor: r?.apoyo === "murete" ? n(r.espesor) : "", materialMurete: r?.apoyo === "murete" ? r.material : "", pie: r?.apoyo === "murete" || r?.apoyo === "pies" ? s(r.pie) : "",
      sobre: r?.apoyo === "muro" ? r.muros.join(", ") : r?.apoyo === "viga" ? r.pilares.join(", ") : "", b: r?.apoyo === "viga" ? n(r.b) : "", h: r?.apoyo === "viga" ? n(r.h) : "",
      solado: n(e.solado), uso: n(e.uso), izquierdo: textoBorde(e.bordes?.izquierdo), derecho: textoBorde(e.bordes?.derecho), muertas: s(e.casos?.muertas), casoUso: s(e.casos?.uso),
      deslizante: e.deslizante === undefined ? "" : e.deslizante ? "sí" : "no", restringida: e.restringida === undefined ? "" : e.restringida ? "sí" : "no",
    };
  },
  objeto(f) {
    const L = new Lector(f);
    const largo = (c: string, max: number, obligatorio = true) => L.longitud(c, { obligatorio, max });
    const forma = L.opcion("forma", ["recta", "L", "U", "C"] as const, { obligatorio: true });
    const tabicas = (L.texto("tabicas", { obligatorio: true }) ?? "").split(/[+\s]+/).filter(Boolean).map(Number);
    if (tabicas.some((x) => !Number.isInteger(x) || x < 2) || (forma === "C" ? tabicas.length !== 3 : tabicas.length > 2)) L.errores.push({ columna: "tabicas", mensaje: forma === "C" ? "son tres cantidades, una por tramo: «6 + 6 + 6»" : "son una o dos cantidades: «16», o «9 + 9» con rellano" });
    const pisos = (L.texto("pisos") ?? "").split(";").map((x) => x.trim()).filter(Boolean).map((x) => {
      const y = /^(.+?)\s*:\s*([\d+\s]+)$/.exec(x);
      const suyas = (y?.[2] ?? "").split(/[+\s]+/).filter(Boolean).map(Number);
      if (!y || suyas.length !== tabicas.length || suyas.some((n) => n < 2)) L.errores.push({ columna: "pisos", mensaje: `«${x}» no se entiende: es la planta a la que sube y sus tabicas, «N2: ${tabicas.length === 1 ? "20" : tabicas.length === 3 ? "8 + 8 + 8" : "12 + 12"}»` });
      return { planta: y?.[1] ?? "", tabicas: suyas };
    });
    const apoyo = L.opcion("apoyo", ["pies", "murete", "muro", "viga"] as const);
    const ligera = (L.opcion("tipo", ["hormigón", "ligera"] as const) ?? ((f.peso ?? "").trim() ? "ligera" : "hormigón")) === "ligera";
    const en = L.opcion("en", ["fondo", "arranque", "lados"] as const) ?? "fondo";
    const sobre = () => (L.texto("sobre", { obligatorio: true }) ?? "").split(/[,;\s]+/).filter(Boolean);
    const rellano = !apoyo ? undefined : apoyo === "pies" ? limpio({ en, apoyo, pie: L.texto("pie") }) : apoyo === "murete" ? limpio({ en, apoyo, espesor: largo("espesor", 1), material: L.texto("materialMurete", { obligatorio: true }), pie: L.texto("pie") }) : apoyo === "muro" ? { en, apoyo, muros: sobre() } : { en, apoyo, pilares: sobre(), b: largo("b", 2), h: largo("h", 2) };
    if (apoyo === "viga" && sobre().length !== 2) L.errores.push({ columna: "sobre", mensaje: "son dos pilares, separados por una coma" });
    const [izquierdo, derecho] = [leerBorde(L, "izquierdo"), leerBorde(L, "derecho")];
    const [muertas, uso] = [L.texto("muertas"), L.texto("casoUso")];
    return resultado(L, {
      id: L.texto("id") ?? "", nombre: L.texto("nombre"), desde: L.texto("desde", { obligatorio: true }), hasta: L.texto("hasta", { obligatorio: true }), forma,
      inicio: [L.numero("x", { obligatorio: true }), L.numero("y", { obligatorio: true })], direccion: L.numero("direccion", { obligatorio: true }), giro: L.opcion("giro", ["izquierda", "derecha"] as const, { obligatorio: forma !== undefined && forma !== "recta" }),
      ancho: largo("ancho", 10), huella: largo("huella", 1), tabicas, pisos: pisos.length ? pisos : undefined, meseta: largo("meseta", 10, false), ojo: L.numero("ojo", { min: 0, max: 10 }), canto: largo("canto", 1), material: L.texto("material", { obligatorio: true }), peso: ligera ? L.numero("peso", { obligatorio: true, min: 0 }) : undefined,
      rellano, solado: L.numero("solado", { obligatorio: true, min: 0 }), uso: L.numero("uso", { obligatorio: true, min: 0 }),
      bordes: izquierdo || derecho ? limpio({ izquierdo, derecho }) : undefined, casos: muertas || uso ? limpio({ muertas, uso }) : undefined, deslizante: L.booleano("deslizante"), restringida: L.booleano("restringida"),
    });
  },
  plantas: (o, ctx) => rango(ctx.modelo, o.desde, o.hasta),
  aplica(clave, f) {
    const [forma, apoyo] = [(f.forma ?? "").trim(), (f.apoyo ?? "").trim()];
    if (clave === "giro") return forma !== "recta";
    if (clave === "ojo") return forma === "U";
    if (clave === "meseta") return forma !== "L" && forma !== "C" && dosTramos(f);
    if (clave === "apoyo") return dosTramos(f);
    if (clave === "peso") return f.tipo === "ligera" || !!(f.peso ?? "").trim();
    if (clave === "deslizante") return f.tipo !== "ligera";
    if (clave === "en") return dosTramos(f) && !!apoyo && forma !== "L" && forma !== "C";
    if (["espesor", "materialMurete", "pie", "sobre", "b", "h"].includes(clave)) return dosTramos(f) && (APOYO_RELLANO[apoyo] ?? []).includes(clave);
    return true;
  },
  conValor(f, clave, valor) {
    const r: Record<string, string> = { ...f, [clave]: valor };
    // Lo que deja de aplicar no se arrastra; el material es otro, y lo elige quien la cambia
    if (clave === "tipo" && valor !== (f.tipo ?? "hormigón")) {
      r.material = "";
      if (valor === "ligera") [r.peso, r.deslizante, r.canto] = ["", "", n(LIGERA_CANTO)];
      else {
        [r.peso, r.canto] = ["", n(LOSA_CANTO)];
        if (f.apoyo === "pies") [r.apoyo, r.espesor, r.pie] = ["murete", "0,12", f.pie ?? ""];
      }
    }
    if (clave === "forma" || clave === "apoyo" || clave === "tabicas") {
      if (clave === "apoyo") r.sobre = "";
      if (clave === "forma" && (valor === "L" || valor === "C")) r.en = "";
      if (clave === "forma" && valor in TRAMOS) {
        const en = (t: string) => tabicasEnForma(t.split(/[+\s]+/).filter(Boolean).map(Number), valor as Escalera["forma"]).join(" + ");
        if (/^[\d+\s]+$/.test(f.tabicas ?? "")) r.tabicas = en(f.tabicas!);
        r.pisos = (f.pisos ?? "").replace(/:\s*([\d+\s]+?)\s*(?=;|$)/g, (_, t: string) => `: ${en(t)}`);
      }
      for (const c of ["giro", "ojo", "meseta", "apoyo", "en", "espesor", "materialMurete", "pie", "sobre", "b", "h"]) if (!escaleras.aplica!(c, r)) r[c] = "";
      if (clave === "forma" && valor !== "recta" && !r.giro) r.giro = "izquierda";
      if (clave === "apoyo" && valor === "murete" && !r.espesor) r.espesor = "0,12";
      if (clave === "apoyo" && valor === "viga") [r.b, r.h] = [r.b || "0,25", r.h || "0,35"];
    }
    return r;
  },
};

// ─── Faldones de una cubierta de barras (fase VC) ────────────────────────────────────────────────

const faldones: DefTabla = {
  nombre: "faldones",
  titulo: "Faldones",
  colecciones: ["faldones"],
  prefijo: "FA",
  columnas: [
    id,
    nombre,
    { clave: "planta", titulo: "planta", ayuda: "la planta en que se dibuja: la de los durmientes", opciones: opcionesPlantas, referencia: "plantas" },
    { clave: "contorno", titulo: "contorno", unidad: "m", ayuda: "en planta, con sus aleros: «x y; x y; x y…»" },
    { clave: "huecos", titulo: "huecos", unidad: "m", ayuda: "una claraboya, una chimenea: «x y; x y; x y | x y; …»" },
    { clave: "apoya", titulo: "apoya en", ayuda: "las piezas que reciben el tablero, separadas por comas: las correas, la hilera y el durmiente o, sin correas, los pares. El tablero trabaja en perpendicular a ellas, de una a otra" },
    { clave: "abierta", titulo: "porche", nombre: "Porche", ayuda: "sí: un porche o una marquesina, sin cerrar por debajo. El viento le da por las dos caras y no lleva fachadas", opciones: fijas(["sí", "no"], "no") },
    { clave: "obstruccion", titulo: "obstrucción", nombre: "Cerrado debajo", ayuda: "de un porche, la parte del paso del viento por debajo que está cerrada, de 0 (nada) a 1 (todo): una pared, coches, mercancía", defecto: () => "la peor" },
    ...COLUMNAS_CPE,
  ],
  fila(o) {
    const f = o as unknown as Faldon;
    return { id: f.id, nombre: s(f.nombre), planta: f.planta, contorno: textoPuntos(f.contorno), huecos: f.huecos?.length ? textoPoligonos(f.huecos) : "", apoya: f.apoya.join(", "), abierta: f.abierta ? "sí" : "", obstruccion: f.obstruccion === undefined ? "" : textoNumero(f.obstruccion), ...filaCpe(f.cpe) };
  },
  objeto(f, _ctx, base) {
    const L = new Lector(f);
    const apoya = (L.texto("apoya", { obligatorio: true }) ?? "").split(/[,;\s]+/).filter(Boolean);
    return resultado(L, { ...base, id: L.texto("id") ?? "", nombre: L.texto("nombre"), planta: L.texto("planta", { obligatorio: true }), contorno: L.puntos("contorno", { obligatorio: true, min: 3 }), huecos: L.poligonos("huecos"), apoya, abierta: L.booleano("abierta") || undefined, obstruccion: L.numero("obstruccion", { min: 0, max: 1 }), cpe: leerCpe(L) });
  },
  plantas: (o) => [o.planta as string],
};

const fachadas: DefTabla = {
  nombre: "fachadas",
  titulo: "Fachadas",
  colecciones: ["fachadas"],
  prefijo: "FC",
  columnas: [
    id,
    nombre,
    { clave: "planta", titulo: "planta", ayuda: "la planta en la que acaba, sin diafragma rígido: la de los durmientes. Sube hasta los faldones que tenga encima", opciones: opcionesPlantas, referencia: "plantas" },
    { clave: "desde", titulo: "pie", nombre: "Pie", ayuda: "la planta de su pie: el suelo o el forjado del que arranca. En un hastial sobre un forjado, la misma en la que acaba", opciones: opcionesPlantas, referencia: "plantas" },
    { clave: "puntos", titulo: "extremos", unidad: "m", ayuda: "en planta, «x y; x y»: yendo del primero al segundo, el edificio queda a la izquierda" },
    { clave: "trabaja", titulo: "trabaja", nombre: "Pasa el viento", ayuda: "vertical, del pie a la viga o el durmiente de arriba; horizontal, de pilar a pilar", opciones: fijas(["vertical", "horizontal"], "vertical"), defecto: () => "vertical" },
    { clave: "apoya", titulo: "apoya en", ayuda: "las piezas de su plano que la sujetan, separadas por comas: las vigas, el durmiente y los pares del hastial o, si trabaja de pilar a pilar, los pilares. El pie la sujeta solo" },
    { clave: "huecos", titulo: "grandes huecos", nombre: "Grandes huecos", unidad: "m²", ayuda: "los portones y frentes que pueden estar abiertos con el viento, en m²: con ellos entra presión en el edificio", defecto: () => "cerrada" },
    ...COLUMNAS_CPE,
  ],
  fila(o) {
    const f = o as unknown as Fachada;
    return { id: f.id, nombre: s(f.nombre), planta: f.planta, desde: f.desde, puntos: textoPuntos(f.puntos), trabaja: s(f.trabaja), apoya: f.apoya.join(", "), huecos: f.huecos === undefined ? "" : textoNumero(f.huecos), ...filaCpe(f.cpe) };
  },
  objeto(f, _ctx, base) {
    const L = new Lector(f);
    const apoya = (L.texto("apoya") ?? "").split(/[,;\s]+/).filter(Boolean);
    const puntos = L.puntos("puntos", { obligatorio: true, min: 2 });
    if (puntos && puntos.length !== 2) L.errores.push({ columna: "puntos", mensaje: "son dos puntos: sus extremos" });
    return resultado(L, { ...base, id: L.texto("id") ?? "", nombre: L.texto("nombre"), planta: L.texto("planta", { obligatorio: true }), desde: L.texto("desde", { obligatorio: true }), puntos, apoya, trabaja: L.opcion("trabaja", ["vertical", "horizontal"] as const), huecos: L.numero("huecos", { min: 0 }), cpe: leerCpe(L) });
  },
  plantas: (o) => [o.planta as string],
};

// ─── Cargas ─────────────────────────────────────────────────────────────────────────────────────

const CARGA = ["planta", "sobre", "ejes", "x", "y", "F", "M", "q", "qb", "desde", "hasta", "puntos", "medida", "huecos", "excepto", "lado", "z0", "z1", "p0", "p1"] as const;
const TIPOS_CARGA = ["puntual", "viga", "pilar", "barra", "superficie", "lineal", "borde", "empuje"] as const;
/** Las columnas de cada tipo de carga (además de id, tipo y caso); las demás van vacías. */
const PROPIAS_CARGA: Readonly<Record<(typeof TIPOS_CARGA)[number], readonly (typeof CARGA)[number][]>> = {
  puntual: ["planta", "x", "y", "F", "M"],
  viga: ["sobre", "ejes", "q", "qb", "desde", "hasta"],
  pilar: ["sobre", "ejes", "q", "qb", "desde", "hasta"],
  barra: ["sobre", "ejes", "q", "qb", "desde", "hasta"],
  superficie: ["planta", "sobre", "q", "puntos", "medida"],
  lineal: ["planta", "puntos", "q"],
  borde: ["sobre", "q", "huecos", "excepto"],
  empuje: ["sobre", "lado", "z0", "z1", "p0", "p1"],
};
/** Lee «x y; x y | junto L2 | …»: los tramos sin la carga de borde (MA4). */
function exceptoFila(L: Lector, f: Fila): ExceptoBorde[] | undefined {
  const t = (f.excepto ?? "").trim();
  if (!t) return undefined;
  const r: ExceptoBorde[] = [];
  for (const parte of t.split("|").map((p) => p.trim())) {
    const j = /^junto\s+(.+)$/i.exec(parte);
    if (j) {
      r.push({ junto: j[1]!.trim() });
      continue;
    }
    const ps = parte.split(";").map((q) => q.trim().split(/\s+/).map(leerNumero));
    if (ps.length === 2 && ps.every((q) => q.length === 2 && q.every((x) => typeof x === "number"))) r.push([ps[0] as unknown as Vec2, ps[1] as unknown as Vec2]);
    else {
      L.errores.push({ columna: "excepto", mensaje: `«${parte}»: un segmento «x y; x y» o «junto <losa>»` });
      return undefined;
    }
  }
  return r;
}

const tipoCarga = (f: Fila) => (f.tipo ?? "").trim().toLowerCase() as (typeof TIPOS_CARGA)[number];
/** Las piezas sobre las que puede ir una carga, según su tipo (sin la fila, todas). */
function opcionesSobre(ctx: Contexto, f?: Fila): Opcion[] {
  const m = ctx.modelo;
  const de = (l: readonly { id: string; nombre?: string }[] | undefined): Opcion[] => (l ?? []).map((x) => ({ valor: x.id, ...(x.nombre ? { texto: `${x.id} · ${x.nombre}` } : {}) }));
  const forjados = [...de(m.losas), ...de(m.panos), ...de(m.faldones)];
  switch (f && tipoCarga(f)) {
    case "viga":
      return de(m.vigas);
    case "pilar":
      return de(m.pilares);
    case "barra":
      return de(m.barras);
    case "empuje":
      return de(m.muros);
    case "borde":
      return de(m.losas);
    case "superficie":
      return [{ valor: "", texto: "(los de la zona)" }, ...forjados];
    default:
      return [{ valor: "", texto: "(ninguna)" }, ...de(m.vigas), ...de(m.pilares), ...de(m.barras), ...forjados, ...de(m.muros)];
  }
}

const cargas: DefTabla = {
  nombre: "cargas",
  titulo: "Cargas",
  colecciones: ["cargas"],
  prefijo: "C-",
  // Con el de su caso (UI-2): «G-1»
  prefijoDe: (f) => `${(f.caso ?? "").trim() || "C"}-`,
  columnas: [
    id,
    { clave: "tipo", titulo: "tipo", ayuda: "puntual (en un punto de la planta), viga, pilar o barra (repartida a lo largo de la pieza), superficie (por m² de forjado o de faldón), lineal (por metro de una línea de la planta), borde (por metro del borde de una losa: un peto, una fachada) o empuje (del terreno sobre un muro)", opciones: fijas(TIPOS_CARGA) },
    { clave: "caso", titulo: "caso", ayuda: "el caso de carga en que va: peso, uso, viento…", opciones: casos_(), referencia: "casos" },
    { clave: "planta", titulo: "planta", ayuda: "la planta en que está la carga (en viga, pilar, barra y empuje, la de su pieza)", opciones: (ctx) => [{ valor: "", texto: "(la de la pieza)" }, ...opcionesPlantas(ctx)], referencia: "plantas" },
    {
      clave: "sobre",
      titulo: "sobre",
      ayuda: "la pieza que carga: la viga, el pilar, la barra, el muro de un empuje, la losa de una de borde, o la losa, el paño o el faldón de una de superficie (una de superficie sin ninguno necesita su zona en «puntos»)",
      defecto: (f) => (tipoCarga(f) === "superficie" && (f.puntos ?? "").trim() ? "los forjados de la zona" : undefined),
      opciones: opcionesSobre,
    },
    { clave: "ejes", titulo: "ejes", ayuda: "en qué ejes van las componentes: global (los de la planta, z hacia arriba) o local (los de la pieza: x a lo largo de ella, z según su canto)", opciones: fijas(["global", "local"], "global") },
    { clave: "x", titulo: "x", unidad: "m", ayuda: "coordenada X del punto donde actúa, en la planta" },
    { clave: "y", titulo: "y", unidad: "m", ayuda: "coordenada Y del punto donde actúa, en la planta" },
    { clave: "F", titulo: "F", unidad: "kN", ayuda: "la fuerza, «Fx Fy Fz» en ejes globales; hacia abajo es Fz < 0" },
    { clave: "M", titulo: "M", unidad: "kN·m", ayuda: "un momento en el punto, «Mx My Mz» en ejes globales (casi nunca hace falta)" },
    { clave: "q", titulo: "q", ayuda: "«qx qy qz»: kN/m (viga, pilar, lineal) o kN/m² (superficie); hacia abajo es qz < 0" },
    { clave: "qb", titulo: "qb", ayuda: "q al final de la pieza o del tramo, si varía (vacía: uniforme)" },
    { clave: "desde", titulo: "desde", unidad: "m", ayuda: "un tramo de la pieza: dónde empieza, en m desde su primer extremo", defecto: () => "la pieza entera" },
    { clave: "hasta", titulo: "hasta", unidad: "m", ayuda: "un tramo de la pieza: dónde acaba, en m desde su primer extremo", defecto: () => "la pieza entera" },
    {
      clave: "puntos",
      titulo: "puntos",
      unidad: "m",
      ayuda: "lineal: la línea por la que va, «x y; x y; …»; superficie: la zona, si no es el forjado entero",
      defecto: (f) => (tipoCarga(f) === "superficie" && (f.sobre ?? "").trim() ? "todo el forjado" : undefined),
    },
    {
      clave: "medida",
      titulo: "medida",
      nombre: "Medida en lo inclinado",
      ayuda: "superficie, sobre una losa inclinada o un faldón: «real» (por m² de faldón: el peso de un pavimento o una teja) o «proyeccion» (por m² en planta: la nieve, la sobrecarga de uso). Vacía, según la acción del caso: uso y nieve, en proyección; lo demás, real. En una losa horizontal no cambia nada",
      opciones: fijas(["real", "proyeccion"], "según el caso"),
    },
    { clave: "huecos", titulo: "huecos", ayuda: "borde: también por el borde de los huecos de la losa", opciones: fijas(["sí", "no"], "no") },
    { clave: "excepto", titulo: "excepto", unidad: "m", ayuda: "borde: los tramos que no la llevan, separados por «|»: un segmento «x y; x y» o «junto L2» (lo que toca la losa L2 en planta, como el encuentro de dos cubiertas)", defecto: (f) => (tipoCarga(f) === "borde" ? "todo el borde" : undefined) },
    { clave: "lado", titulo: "lado", ayuda: "la cara del muro donde está el terreno, mirando de su primer punto al último; empuja hacia la otra", opciones: fijas(["izquierdo", "derecho"], "sólo empuje") },
    { clave: "z0", titulo: "z0", nombre: "Desde z0", unidad: "m", ayuda: "altura sobre la base del muro donde vale p0" },
    { clave: "z1", titulo: "z1", nombre: "Hasta z1", unidad: "m", ayuda: "altura donde vale p1; nula fuera de z0–z1" },
    { clave: "p0", titulo: "p0", nombre: "Presión en z0", unidad: "kN/m²", ayuda: "presión del terreno en z0" },
    { clave: "p1", titulo: "p1", nombre: "Presión en z1", unidad: "kN/m²", ayuda: "presión del terreno en z1" },
  ],
  sobra: (clave, ctx) => clave === "medida" && ![...(ctx.modelo.losas ?? []), ...(ctx.modelo.panos ?? [])].some((l) => l.plano !== undefined),
  aplica(clave, f) {
    const propias = PROPIAS_CARGA[tipoCarga(f)];
    return !propias || !(CARGA as readonly string[]).includes(clave) || (propias as readonly string[]).includes(clave);
  },
  conValor(f, clave, valor) {
    const r: Record<string, string> = { ...f, [clave]: valor };
    if (clave !== "tipo") return r;
    // Lo que deja de aplicar al nuevo tipo se vacía: no se arrastra un dato que ya no significa nada
    for (const k of CARGA) if (!cargas.aplica!(k, r)) r[k] = "";
    return r;
  },
  fila(o) {
    const c = o as unknown as CargaFisica;
    const r: Record<string, string> = { id: c.id, tipo: c.tipo, caso: c.caso };
    for (const k of CARGA) r[k] = "";
    switch (c.tipo) {
      case "puntual":
        Object.assign(r, { planta: c.planta, x: n(c.x), y: n(c.y), F: c.F ? textoVector(c.F) : "", M: c.M ? textoVector(c.M) : "" });
        break;
      case "viga":
      case "pilar":
      case "barra":
        Object.assign(r, { sobre: c.tipo === "viga" ? c.viga : c.tipo === "pilar" ? c.pilar : c.barra, ejes: c.ejes, q: textoVector(c.q), qb: c.qb ? textoVector(c.qb) : "", desde: n(c.desde), hasta: n(c.hasta) });
        break;
      case "superficie":
        Object.assign(r, { planta: c.planta, sobre: c.losa ?? c.pano ?? c.faldon ?? "", q: textoVector(c.q), puntos: c.zona ? textoPuntos(c.zona) : "", medida: s(c.medida) });
        break;
      case "lineal":
        Object.assign(r, { planta: c.planta, q: textoVector(c.q), puntos: textoPuntos(c.puntos) });
        break;
      case "borde":
        Object.assign(r, { sobre: c.losa, q: textoVector(c.q), huecos: c.huecos ? "sí" : "", excepto: (c.excepto ?? []).map((e) => (Array.isArray(e) ? textoPuntos(e as readonly Vec2[]) : `junto ${(e as { junto: string }).junto}`)).join(" | ") });
        break;
      case "empuje":
        Object.assign(r, { sobre: c.muro, lado: c.lado, z0: n(c.z0), z1: n(c.z1), p0: n(c.p0), p1: n(c.p1) });
        break;
    }
    return r;
  },
  objeto(f, ctx) {
    const L = new Lector(f);
    const tipo = L.opcion("tipo", TIPOS_CARGA, { obligatorio: true });
    const comun = { tipo, id: L.texto("id") ?? "", caso: L.texto("caso", { obligatorio: true }) };
    const usa = (cs: readonly (typeof CARGA)[number][]) => L.vacias(CARGA.filter((k) => !cs.includes(k)), `a una carga ${tipo}`);
    switch (tipo) {
      case "puntual":
        usa(["planta", "x", "y", "F", "M"]);
        return resultado(L, { ...comun, planta: L.texto("planta", { obligatorio: true }), x: L.numero("x", { obligatorio: true }), y: L.numero("y", { obligatorio: true }), F: L.vector("F"), M: L.vector("M") });
      case "viga":
      case "pilar":
      case "barra":
        usa(["sobre", "ejes", "q", "qb", "desde", "hasta"]);
        return resultado(L, {
          ...comun,
          [tipo]: L.texto("sobre", { obligatorio: true }),
          ejes: L.opcion("ejes", ["global", "local"] as const) ?? "global",
          q: L.vector("q", { obligatorio: true }),
          qb: L.vector("qb"),
          desde: L.numero("desde", { min: 0 }),
          hasta: L.numero("hasta", { min: 0 }),
        });
      case "superficie": {
        usa(["planta", "sobre", "q", "puntos", "medida"]);
        const sobre = L.texto("sobre");
        const pano = sobre !== undefined && ctx.coleccionDe(sobre) === "panos";
        const faldon = sobre !== undefined && ctx.coleccionDe(sobre) === "faldones";
        return resultado(L, { ...comun, planta: L.texto("planta", { obligatorio: true }), q: L.vector("q", { obligatorio: true }), losa: pano || faldon ? undefined : sobre, pano: pano ? sobre : undefined, faldon: faldon ? sobre : undefined, zona: L.puntos("puntos", { min: 3 }), medida: L.opcion("medida", ["real", "proyeccion"] as const) });
      }
      case "lineal":
        usa(["planta", "puntos", "q"]);
        return resultado(L, { ...comun, planta: L.texto("planta", { obligatorio: true }), puntos: L.puntos("puntos", { obligatorio: true, min: 2 }), q: L.vector("q", { obligatorio: true }) });
      case "borde": {
        usa(["sobre", "q", "huecos", "excepto"]);
        const h = (f.huecos ?? "").trim().toLowerCase();
        if (h && !["sí", "si", "no"].includes(h)) L.errores.push({ columna: "huecos", mensaje: "sí o no" });
        return resultado(L, { ...comun, losa: L.texto("sobre", { obligatorio: true }), q: L.vector("q", { obligatorio: true }), huecos: h === "sí" || h === "si" ? true : undefined, excepto: exceptoFila(L, f) });
      }
      case "empuje": {
        usa(["sobre", "lado", "z0", "z1", "p0", "p1"]);
        const z0 = L.numero("z0", { obligatorio: true, min: 0 });
        const z1 = L.numero("z1", { obligatorio: true, min: 0 });
        if (z0 !== undefined && z1 !== undefined && !(z1 > z0)) L.errores.push({ columna: "z1", mensaje: "tiene que ser mayor que z0" });
        return resultado(L, { ...comun, muro: L.texto("sobre", { obligatorio: true }), lado: L.opcion("lado", ["izquierdo", "derecho"] as const, { obligatorio: true }), z0, z1, p0: L.numero("p0", { obligatorio: true }), p1: L.numero("p1", { obligatorio: true }) });
      }
    }
    return { ok: false, errores: L.errores };
  },
  plantas(o, ctx) {
    const c = o as unknown as CargaFisica;
    if (c.tipo === "viga") return [(lista(ctx.modelo, "vigas").find((v) => v.id === c.viga)?.planta as string) ?? ""];
    if (c.tipo === "pilar") {
      const p = lista(ctx.modelo, "pilares").find((v) => v.id === c.pilar);
      return p ? rango(ctx.modelo, p.desde, p.hasta) : [];
    }
    if (c.tipo === "barra") {
      const b = lista(ctx.modelo, "barras").find((v) => v.id === c.barra);
      const [i, f] = [b?.inicio, b?.fin] as ({ planta?: unknown } | undefined)[];
      return b ? [...new Set([i?.planta, f?.planta].filter((p): p is string => typeof p === "string"))] : [];
    }
    if (c.tipo === "empuje") {
      const m = lista(ctx.modelo, "muros").find((v) => v.id === c.muro);
      return m ? rango(ctx.modelo, m.desde, m.hasta) : [];
    }
    if (c.tipo === "borde") {
      const l = lista(ctx.modelo, "losas").find((v) => v.id === c.losa);
      return l ? [l.planta as string] : [];
    }
    return [c.planta];
  },
};

export const DEF_TABLAS: Readonly<Record<NombreTabla, DefTabla>> = { plantas, ejes, materiales, secciones, pilares, vigas, barras, forjados, faldones, fachadas, muros, murosFabrica, escaleras, apoyos, apoyosLineales, casos, cargas };

/** Un id libre con el prefijo de la tabla: el primero de `<prefijo>1`, `<prefijo>2`… que no está en el modelo. */
export function idNuevo(m: ModeloFisico, prefijo: string, ocupados: ReadonlySet<string> = new Set()): string {
  const idx = indiceIds(m);
  for (let i = 1; ; i++) {
    const x = `${prefijo}${i}`;
    if (!idx.has(x) && !ocupados.has(x)) return x;
  }
}

/**
 * El id de una carga nueva (UI-2): con el prefijo de su caso, «G-1», «Q-2»…, para que no se confunda
 * con un caso (antes, «Q1» también en el caso G).
 */
export function idCarga(m: ModeloFisico, caso: string, ocupados: ReadonlySet<string> = new Set()): string {
  return idNuevo(m, `${caso.trim() || "C"}-`, ocupados);
}

/** Los objetos de una tabla, de todas sus listas y en el orden del modelo (las losas antes que los paños). */
export function objetosTabla(m: ModeloFisico, t: NombreTabla): Objeto[] {
  const { colecciones, suyo } = DEF_TABLAS[t];
  const r = colecciones.flatMap((c) => lista(m, c));
  return suyo ? r.filter((o) => suyo(o, m)) : r;
}

/** El objeto `id` de las listas de una tabla, sea suyo o de su hermana (un muro al que se le cambia el material pasa de una a otra). */
export const objetoDeTabla = (m: ModeloFisico, t: NombreTabla, id: string): Objeto | undefined => DEF_TABLAS[t].colecciones.flatMap((c) => lista(m, c)).find((o) => o.id === id);

/** La tabla en la que se edita un objeto (null si no está en el modelo). */
export function tablaDeObjeto(m: ModeloFisico, id: string): NombreTabla | null {
  const x = indiceIds(m).get(id);
  if (!x) return null;
  const suyas = TABLAS.filter((t) => DEF_TABLAS[t].colecciones.includes(x.coleccion));
  return suyas.find((t) => !DEF_TABLAS[t].suyo || DEF_TABLAS[t].suyo!(objetoDeTabla(m, t, id)!, m)) ?? null;
}

/** La tabla en la que se edita una colección (losas y paños, en Forjados; de los muros, la primera: la de un muro dado, `tablaDeObjeto`). */
export function tablaDeColeccion(c: Coleccion): NombreTabla | null {
  return TABLAS.find((t) => DEF_TABLAS[t].colecciones.includes(c)) ?? null;
}
