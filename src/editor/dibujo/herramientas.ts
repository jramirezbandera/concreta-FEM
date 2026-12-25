/**
 * Las herramientas de dibujo de V2c-1 (`docs/fem3d/dibujo.md` §2.1 y §2.4): Ejes, Pilar y Viga, cada
 * una una máquina de estados pura. Recibe los eventos de la vista ya en coordenadas del modelo y
 * enganchados (`enganches.ts`) y devuelve su estado nuevo y, cuando termina un objeto, la `Operacion`
 * que lo crea (una acción, un paso de deshacer), con lo mismo que daría su fila en la tabla.
 *
 * - **Ejes:** dos clics. El primero que se dibuja en un modelo sin ejes guarda también los propuestos,
 *   que son los que se ven (si no, desaparecerían). Su nombre, la letra o el número siguiente según
 *   vaya como los ejes con letra o como los numerados (`compilador/ejes.ts`).
 * - **Pilar:** un clic, con la plantilla (desde, hasta, sección, giro y punto fijo); el punto del clic
 *   es el punto fijo. Con una ventana, uno en cada cruce de ejes de dentro, por filas de arriba abajo
 *   y de izquierda a derecha. Donde ya hay un pilar en las mismas plantas no se pone otro.
 *   Cotas temporales (CT1, `docs/fem3d/cotas.md` §2.1, `cotas.ts`): Tab elige una de las cotas del
 *   cursor, un número la fija (esa dirección queda a esa distancia de su referencia; la otra sigue al
 *   cursor), e Intro o un clic coloca el pilar con lo fijado. Esc suelta lo fijado.
 * - **Viga:** polilínea a clics; doble clic o Intro termina, Retroceso quita el último punto. Eje a eje
 *   por defecto (el punto enganchado, el punto fijo de un pilar); con `alinear`, cada tramo que nace o
 *   acaba en un pilar se desplaza hasta que su cara izquierda o derecha (según el sentido del dibujo)
 *   queda en la de la huella del pilar (V2c-b); en los demás, esa cara es lo dibujado.
 *
 * Esc anula lo que está en curso y, sin nada en curso, sale a Elegir.
 *
 * Las de V2c-2 están en `piezas.ts` (Forjado, Hueco, Muro, Apoyo y Apoyo lineal) y `cargas.ts`
 * (Puntual, Lineal, Superficie, En barra y Empuje), y las de editar de V2c-3, en `editar.ts` (Mover,
 * Copiar, Girar y Simetría), y Colocar y Girar la plantilla DXF de V2c-4, en `herramientaPlantilla.ts`,
 * y Barra de BN3 (en un alzado o en planta), en `barra.ts`; aquí, lo que las reparte.
 *
 * Puro: sin IO, sin React ni DOM.
 */
import type { PlantillaAbaco } from "./abaco.ts";
import type { PlantillaInclinar } from "./inclinar.ts";
import type { PlantillaEscalera } from "../escaleras.ts";
import type { PlantillaEncepado } from "./encepado.ts";
import type { PlantillaZapata } from "./zapata.ts";
import type { PlantillaZapataCorrida } from "./zapataCorrida.ts";
import type { PlantillaZonaIncendio } from "./zonaIncendio.ts";
import type { ObraProyecto } from "../../agente/obra.ts";
import type { PlantillaVigaCimentacion } from "../vigasCimentacion.ts";
import type { ArmadoProyecto } from "../../agente/armaduraBase.ts";
import { rotuloCota } from "../../agente/render/ejes.ts";
import { anchoViga, ejeSeccion, huellaSeccion, PlantaFisica } from "../../agente/render/modelo.ts";
import { direccionEjes, ejesDe, letraEje, proponerEjes } from "../../compilador/ejes.ts";
import type { EjeReplanteo, ModeloFisico, Pilar, PuntoFijo, Vec2, Viga } from "../../compilador/fisico.ts";
import type { Operacion } from "../operaciones.ts";
import { unionesPorMadera } from "../madera.ts";
import { indiceIds, type Objeto } from "../referencias.ts";
import { admitePeraltada } from "../ficha.ts";
import { idNuevo } from "../tablas.ts";
import { colocar, cotasEn, LADOS, ladosEn, nombreCota, referenciaEn, referenciasDe, type CotaTemporal, type Fijo, type Lado } from "./cotas.ts";
import { unitario, type Enganche, type IndiceEnganches, type PuntoModelo } from "./enganches.ts";
import { ayudaCarga, faltaCarga, borradorCarga, esCarga, pasoCarga, type NombreCarga, type PlantillaCargas } from "./cargas.ts";
import { faltaMuroFabrica, type PlantillaMuroFabrica } from "./muroFabrica.ts";
import { ayudaPieza, borradorPieza, esPieza, faltaForjado, faltaMuro, pasoPieza, plantillaLosaCimentacion, type NombrePieza, type PlantillaApoyo, type PlantillaForjado, type PlantillaHueco, type PlantillaMuro } from "./piezas.ts";
import { ayudaEditar, borradorEditar, esEditar, pasoEditar, type NombreEditar, type PlantillaEditar } from "./editar.ts";
import { ayudaPlantillaDxf, borradorPlantillaDxf, esPlantillaDxf, pasoPlantillaDxf, type NombrePlantillaDxf, type PlantillaHerramientaDxf } from "./herramientaPlantilla.ts";
import { ayudaBarra, borradorBarra, pasoBarra, SIN_SECCION, type NombreBarra, type PlantillaBarra } from "./barra.ts";
import { puntoEnVista } from "./alzado.ts";

/** Las de V2c-1 (ejes, pilar, viga), las de las piezas de V2c-2 (`piezas.ts`), las de las cargas (`cargas.ts`), las de editar de V2c-3 (`editar.ts`) y la Barra de BN3 (`barra.ts`). */
export type NombreHerramienta = "elegir" | "ejes" | "pilar" | "viga" | NombrePieza | NombreCarga | NombreEditar | NombrePlantillaDxf | NombreBarra;

export interface PlantillaPilar {
  /** Planta de la base; por defecto, la más baja. */
  desde?: string;
  /** Planta de la cabeza; por defecto, la de la vista. */
  hasta?: string;
  seccion?: string;
  giro?: number;
  fijo?: PuntoFijo;
}

export type Alinear = "eje" | "izquierda" | "derecha";

export interface PlantillaViga {
  seccion?: string;
  /** Eje a eje (por defecto) o con una cara en la de los pilares (V2c-b). */
  alinear?: Alinear;
  /**
   * Una viga por tramo (por defecto, sí; de la prueba de uso): lo dibujado se corta en cada clic y en
   * cada pilar que la viga atraviesa, pase o no por su punto fijo. Con false, una sola viga con todos los
   * tramos, como antes. Para el cálculo da lo mismo (el compilador parte la viga en los pilares
   * igual): en la retícula con núcleo de A2 partida así, las mismas reacciones totales y el mismo
   * peso, y cada apoyo a ≤ 1,1e-5 de su Fz (la malla junto a los cortes cambia un poco).
   */
  porVanos?: boolean;
  /** Peraltada: su canto sube sobre el forjado (sólo con una sección rectangular de hormigón). */
  peraltada?: boolean;
}

export interface Plantillas {
  pilar: PlantillaPilar;
  viga: PlantillaViga;
  /** V2c-2 (`piezas.ts`). */
  forjado?: PlantillaForjado;
  /** La Losa de cimentación: la de un forjado con el tipo «cimentación» (`plantillaLosaCimentacion`). */
  losaCimentacion?: PlantillaForjado;
  hueco?: PlantillaHueco;
  muro?: PlantillaMuro;
  /** El muro de carga de fábrica (`muroFabrica.ts`), aparte del de hormigón. */
  muroFabrica?: PlantillaMuroFabrica;
  apoyo?: PlantillaApoyo;
  apoyoLineal?: PlantillaApoyo;
  /** V2c-2 (`cargas.ts`): el caso activo y lo de cada tipo de carga. */
  cargas?: PlantillaCargas;
  /** V2c-3 (`editar.ts`): Mover, Copiar, Girar y Simetría. */
  editar?: PlantillaEditar;
  /** V2c-4 (`herramientaPlantilla.ts`): la plantilla DXF que se coloca o se gira. */
  dxf?: PlantillaHerramientaDxf;
  /** BN3 (`barra.ts`): la Barra entre dos niveles. */
  barraNiveles?: PlantillaBarra;
  /** AC (`abaco.ts`): el Ábaco de un reticular. */
  abaco?: PlantillaAbaco;
  /** CO5 (`zapata.ts`): la Zapata de un pilar. */
  zapata?: PlantillaZapata;
  /** EP3 (`encepado.ts`): el Encepado de micropilotes de un pilar. */
  encepado?: PlantillaEncepado;
  /** CO5-j (`vigaCimentacion.ts`): la Viga de cimentación entre dos pilares. */
  vigaCimentacion?: PlantillaVigaCimentacion;
  /** MU5 (`zapataCorrida.ts`): la Zapata corrida de un muro. */
  zapataCorrida?: PlantillaZapataCorrida;
  /** IN (`zonaIncendio.ts`): la Zona de incendio. */
  zonaIncendio?: PlantillaZonaIncendio;
  /** LI (`inclinar.ts`): Inclinar un forjado que ya está. */
  inclinar?: PlantillaInclinar;
  /** ES3 (`escalera.ts`): la Escalera. */
  escalera?: PlantillaEscalera;
}

/** Un punto de lo que se dibuja; `pilar`, si se enganchó a uno. */
export interface PuntoDibujo {
  p: Vec2;
  pilar?: string;
  /** V2c-3 en un alzado: el punto del modelo del enganche (su planta y su (x, y)). */
  modelo?: PuntoModelo;
}

export interface EstadoHerramienta {
  puntos: readonly PuntoDibujo[];
  /** Pilar: las cotas fijadas (a lo sumo una por dirección). */
  fijos?: readonly Fijo[];
  /** Pilar: la cota que fija el número que se teclee (Tab). */
  activa?: Lado;
  /** V2c-2: el objeto sobre el que se trabaja (el muro o el forjado de un hueco, la viga de una carga en un tramo). */
  objeto?: string;
  /** Hueco: el objeto es un muro. */
  enMuro?: boolean;
  /** V2c-3: lo elegido que se transforma, ya confirmado. */
  elegidos?: readonly string[];
  /** BN3, Barra: el primer extremo, en el modelo (sigue al pasar a otra vista). */
  extremo?: PuntoModelo;
  /** Forjado: el contorno ya está (en `puntos`) y falta su dirección (un clic en una viga, un muro o un eje). */
  orientar?: boolean;
  /** Forjado inclinado (LI): el contorno ya está y falta el lado bajo, el alero (un clic en uno de sus lados). */
  alero?: boolean;
  /** Forjado inclinado: la dirección ya elegida con un clic, para cuando se dé el alero. */
  direccion?: number;
}

export const ESTADO_INICIAL: EstadoHerramienta = { puntos: [] };

export interface ContextoHerramienta {
  modelo: ModeloFisico;
  /** La planta de la vista en la que se dibuja. */
  planta: string;
  indice: IndiceEnganches;
  plantillas: Plantillas;
  /** V2c-3: lo elegido en las vistas, el navegador o la tabla. */
  elegidos?: readonly string[];
  /** AC: la distancia por debajo de la cual dos ábacos se unen (la mitad del tamaño de malla del proyecto). */
  toleranciaAbacos?: number;
  /** CO5: el armado del proyecto (las zapatas van en `armado.zapatas`, fuera del modelo). */
  armado?: ArmadoProyecto;
  /** IN: los datos de la obra (las zonas de incendio van en `obra.incendio.zonas`, fuera del modelo). */
  obra?: ObraProyecto;
  /** El radio de enganche, m, para el borrador (lo que se cogería con un clic encima: la viga que da la dirección de un forjado). */
  radio?: number;
}

export type Evento =
  /**
   * Un clic, o un punto tecleado (sin enganche). `cursor`, el punto del ratón sin enganchar (lo que
   * se elige con un clic dentro o a un lado de algo: un recuadro, un forjado, el lado de un muro) y
   * `radio`, el de enganche en m (lo que se elige con un clic encima: una viga, un muro).
   */
  | {
      tipo: "punto";
      p: Vec2;
      enganche?: Enganche | null;
      cursor?: Vec2;
      radio?: number;
      ctrl?: boolean;
      /** En el 3D: el punto del modelo bajo el cursor (un nudo, un vértice de una viga, en el nivel de su planta). */
      modelo?: PuntoModelo;
      /** En el 3D: la pieza bajo el cursor (una viga, un pilar o una barra). */
      pieza?: string;
    }
  /** Doble clic o Intro; con el punto del cursor (ya enganchado), si lo hay. */
  | { tipo: "terminar"; p?: Vec2 | null; enganche?: Enganche | null }
  /** Tab (Mayús+Tab, `atras`): la cota siguiente del cursor. */
  | { tipo: "tab"; cursor: Vec2 | null; atras?: boolean }
  /** Un número tecleado: la distancia de la cota activa. */
  | { tipo: "fijar"; valor: number; cursor: Vec2 | null }
  /** Esc. */
  | { tipo: "anular" }
  | { tipo: "retroceso" }
  /** Una ventana, m: [x0, y0, x1, y1]. */
  | { tipo: "ventana"; caja: readonly [number, number, number, number]; /** En el 3D: las piezas de la ventana (la caja no cuenta). */ piezas?: readonly string[] }
  /** V2c-3: lo elegido para transformar (un clic sin Ctrl con la herramienta esperando elección, o al activarla). */
  | { tipo: "elegidos"; ids: readonly string[] };

export interface Hecho {
  operacion: Operacion;
  etiqueta: string;
  /** Lo que conviene saber de lo hecho (una viga que no sigue a su pilar, un apoyo que no gira). */
  avisos?: string[];
  /** Lo creado con un punto (un pilar): su id y dónde quedó, para decirlo y poder corregirlo. */
  creado?: { id: string; p: Vec2 };
  /** Lo que hay que dejar elegido después (AC: un ábaco unido con otro cambia de id de selección). */
  elegir?: string[];
}

export interface Paso {
  estado: EstadoHerramienta;
  hecho?: Hecho;
  /** Por qué no se hizo lo que se pedía. */
  error?: string;
  /** Vuelve a Elegir. */
  salir?: boolean;
}

/** Lo que se pinta encima mientras se dibuja: líneas abiertas, contornos cerrados, puntos y cotas temporales. */
export interface Borrador {
  lineas: Vec2[][];
  anillos: Vec2[][];
  puntos: Vec2[];
  cotas: CotaTemporal[];
}

export const igual = (a: Vec2, b: Vec2) => a[0] === b[0] && a[1] === b[1];

// ─── Plantas y plantilla del pilar ──────────────────────────────────────────────────────────────

const indicePlanta = (m: ModeloFisico, id: string) => m.plantas.findIndex((p) => p.id === id);

/** Desde y hasta de un pilar (o un muro, `de`) nuevo, con los de por defecto. Las plantas van de arriba abajo. */
export function plantasPilar(m: ModeloFisico, planta: string, t: { desde?: string; hasta?: string }, de = "del pilar"): { ok: true; desde: string; hasta: string } | { ok: false; mensaje: string } {
  const desde = t.desde || m.plantas[m.plantas.length - 1]?.id;
  const hasta = t.hasta || planta;
  if (!desde || indicePlanta(m, desde) < 0) return { ok: false, mensaje: `Elija en Propiedades la planta de la base ${de}.` };
  if (indicePlanta(m, hasta) < 0) return { ok: false, mensaje: `No hay ninguna planta «${hasta}».` };
  if (indicePlanta(m, desde) <= indicePlanta(m, hasta)) return { ok: false, mensaje: `La base (${desde}) tiene que estar por debajo de la cabeza (${hasta}): elija otras en Propiedades o dibuje en una planta más alta.` };
  return { ok: true, desde, hasta };
}

export const seccionValida = (m: ModeloFisico, s: string | undefined) => !!s && m.secciones.some((x) => x.id === s);

const SIN_SECCION_PILAR = "Elija en Propiedades la sección del pilar (o cree una).";
const SIN_SECCION_VIGA = "Elija en Propiedades la sección de la viga (o cree una).";

/** Un pilar de la plantilla en p, sin id, o por qué no se puede. */
function pilarEn(ctx: ContextoHerramienta, p: Vec2): { ok: true; pilar: Omit<Pilar, "id"> } | { ok: false; mensaje: string } {
  const t = ctx.plantillas.pilar;
  const pl = plantasPilar(ctx.modelo, ctx.planta, t);
  if (!pl.ok) return pl;
  if (!seccionValida(ctx.modelo, t.seccion)) return { ok: false, mensaje: SIN_SECCION_PILAR };
  return {
    ok: true,
    pilar: { x: p[0], y: p[1], desde: pl.desde, hasta: pl.hasta, seccion: t.seccion!, ...(t.giro ? { giro: t.giro } : {}), ...(t.fijo && t.fijo !== "centro" ? { fijo: t.fijo } : {}) },
  };
}

/** ¿Hay ya un pilar en p que comparta alguna planta con desde–hasta? */
function pilarRepetido(m: ModeloFisico, p: Vec2, desde: string, hasta: string): string | null {
  const [a, b] = [indicePlanta(m, hasta), indicePlanta(m, desde)];
  for (const x of m.pilares ?? []) {
    if (x.x !== p[0] || x.y !== p[1]) continue;
    const [c, d] = [indicePlanta(m, x.hasta), indicePlanta(m, x.desde)];
    // Tramos [cabeza, base) de arriba abajo: se solapan si comparten alguno
    if (a < d && c < b) return x.id;
  }
  return null;
}

// ─── Ejes ───────────────────────────────────────────────────────────────────────────────────────

/** La operación de guardar los ejes propuestos (sin ejes en el modelo), o null si no hay propuesta. */
export function operacionProponerEjes(m: ModeloFisico): Hecho | null {
  if (m.ejes?.length) return null;
  const { ejes } = proponerEjes(m);
  if (!ejes.length) return null;
  return { operacion: { op: "lote", operaciones: ejes.map((e) => ({ op: "crear", coleccion: "ejes", objeto: e as unknown as Objeto })) }, etiqueta: `Guardar los ${ejes.length} ejes propuestos` };
}

/** El eje de a a b, con el nombre siguiente: letra si va como los ejes con letra, número si no. */
export function ejeNuevo(m: ModeloFisico, a: Vec2, b: Vec2): Hecho {
  const { ejes: actuales, propuestos } = ejesDe(m);
  const antes: EjeReplanteo[] = propuestos ? [...actuales] : [];
  const usados = new Set(actuales.flatMap((e) => [e.id, e.nombre ?? e.id]));
  const ocupados = new Set([...indiceIds(m).keys(), ...antes.map((e) => e.id)]);
  const d = unitario(direccionEjes(m));
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const conLetra = Math.abs(((b[0] - a[0]) * d[0] + (b[1] - a[1]) * d[1]) / l) >= Math.SQRT1_2;
  let nombre = "";
  for (let i = 0; ; i++) {
    nombre = conLetra ? letraEje(i) : String(i + 1);
    if (!usados.has(nombre)) break;
  }
  const id = !ocupados.has(nombre) ? nombre : !ocupados.has(`eje-${nombre}`) ? `eje-${nombre}` : idNuevo(m, "E", ocupados);
  const eje: EjeReplanteo = { id, ...(id !== nombre ? { nombre } : {}), desde: a, hasta: b };
  const crear = (e: EjeReplanteo): Operacion => ({ op: "crear", coleccion: "ejes", objeto: e as unknown as Objeto });
  const etiqueta = `Eje ${nombre}`;
  if (!antes.length) return { operacion: crear(eje), etiqueta };
  return { operacion: { op: "lote", operaciones: [...antes.map(crear), crear(eje)] }, etiqueta: `${etiqueta} (y los ${antes.length} propuestos)` };
}

// ─── Vigas ──────────────────────────────────────────────────────────────────────────────────────

/** Cuánto sale la huella del pilar `id` en la dirección unitaria n (máx. c·n de su huella), o null. */
function salida(pl: PlantaFisica, id: string, n: Vec2): number | null {
  const x = pl.pilares().find((y) => y.p.id === id);
  const h = x && huellaSeccion(x.p, x.seccion);
  if (!h) return null;
  if ("anillo" in h) return Math.max(...h.anillo.map((c) => c[0] * n[0] + c[1] * n[1]));
  return h.centro[0] * n[0] + h.centro[1] * n[1] + h.radio;
}

/**
 * El eje de una viga alineada a la cara de sus pilares (V2c-b): cada tramo con un pilar en un extremo
 * se desplaza en perpendicular hasta que la cara de la viga del lado `lado` (según el sentido del
 * dibujo) queda en la de la huella del pilar; los vértices son los cruces de los tramos desplazados.
 * En un tramo sin pilar, lo dibujado es esa cara (el eje va b/2 más allá, como en el Muro): así se
 * calca una viga perimetral por la línea de un DXF. Antes no se movía, y la viga salía centrada.
 */
export function alinearACara(m: ModeloFisico, planta: string, puntos: readonly PuntoDibujo[], lado: "izquierda" | "derecha", ancho: number): Vec2[] {
  const pl = new PlantaFisica(m, planta);
  const s = lado === "izquierda" ? 1 : -1;
  const lineas = puntos.slice(0, -1).map((x, k) => {
    const a = x.p;
    const b = puntos[k + 1]!.p;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const t: Vec2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const n: Vec2 = [-s * t[1] + 0, s * t[0] + 0];
    const [id, ref] = x.pilar ? [x.pilar, a] : puntos[k + 1]!.pilar ? [puntos[k + 1]!.pilar!, b] : [null, a];
    const e = id ? salida(pl, id, n) : null;
    // Con pilar, la cara de la viga en la suya; sin pilar, en lo dibujado
    const delta = e === null ? -ancho / 2 : e - ancho / 2 - (ref[0] * n[0] + ref[1] * n[1]);
    const mover = (p: Vec2): Vec2 => (delta === 0 ? p : [p[0] + delta * n[0], p[1] + delta * n[1]]);
    return { a: mover(a), b: mover(b), t };
  });
  if (!lineas.length) return puntos.map((x) => x.p);
  const r: Vec2[] = [lineas[0]!.a];
  for (let i = 1; i < lineas.length; i++) {
    const [u, v] = [lineas[i - 1]!, lineas[i]!];
    const den = u.t[0] * v.t[1] - u.t[1] * v.t[0];
    if (Math.abs(den) < 1e-12) r.push(v.a);
    else {
      const k = ((v.a[0] - u.a[0]) * v.t[1] - (v.a[1] - u.a[1]) * v.t[0]) / den;
      r.push([u.a[0] + k * u.t[0], u.a[1] + k * u.t[1]]);
    }
  }
  r.push(lineas[lineas.length - 1]!.b);
  return r;
}

/** A cuánto de un tramo tiene que estar el punto fijo de un pilar para que la viga pase por él, m. */
const SOBRE_TRAMO = 1e-6;

/**
 * Los puntos dibujados con los pilares que atraviesa cada tramo por su punto fijo (a ≤ `SOBRE_TRAMO`,
 * dentro del tramo), en orden, con el punto exacto del pilar: dibujar de P1 a P5 por P2, P3 y P4 corta
 * en los cinco.
 */
export function conPilaresDelTramo(m: ModeloFisico, planta: string, puntos: readonly PuntoDibujo[]): PuntoDibujo[] {
  const pilares = new PlantaFisica(m, planta).pilares().map(({ p }) => p);
  if (!pilares.length || puntos.length < 2) return [...puntos];
  const r: PuntoDibujo[] = [puntos[0]!];
  for (let k = 1; k < puntos.length; k++) {
    const [a, b] = [puntos[k - 1]!, puntos[k]!];
    const [dx, dy] = [b.p[0] - a.p[0], b.p[1] - a.p[1]];
    const l2 = dx * dx + dy * dy;
    const dentro: { t: number; pilar: Pilar }[] = [];
    for (const p of pilares) {
      if (p.id === a.pilar || p.id === b.pilar) continue;
      const t = ((p.x - a.p[0]) * dx + (p.y - a.p[1]) * dy) / l2;
      const l = Math.sqrt(l2);
      if (t * l <= SOBRE_TRAMO || (1 - t) * l <= SOBRE_TRAMO) continue;
      if (Math.abs((p.x - a.p[0]) * dy - (p.y - a.p[1]) * dx) / l > SOBRE_TRAMO) continue;
      dentro.push({ t, pilar: p });
    }
    dentro.sort((x, y) => x.t - y.t);
    for (const { pilar } of dentro) r.push({ p: [pilar.x, pilar.y], pilar: pilar.id });
    r.push(b);
  }
  return r;
}

/** ¿Está q en la huella del pilar `id` de la planta (o en su borde)? */
function enHuella(pl: PlantaFisica, id: string, q: Vec2): boolean {
  const x = pl.pilares().find((y) => y.p.id === id);
  const h = x && huellaSeccion(x.p, x.seccion);
  if (!h) return false;
  if (!("anillo" in h)) return Math.hypot(q[0] - h.centro[0], q[1] - h.centro[1]) <= h.radio + SOBRE_TRAMO;
  // Convexa (rectángulo, girado o no): del lado de dentro de todos sus lados
  const a = h.anillo;
  let signo = 0;
  for (let i = 0; i < a.length; i++) {
    const [p0, p1] = [a[i]!, a[(i + 1) % a.length]!];
    const c = (p1[0] - p0[0]) * (q[1] - p0[1]) - (p1[1] - p0[1]) * (q[0] - p0[0]);
    if (Math.abs(c) <= SOBRE_TRAMO * Math.hypot(p1[0] - p0[0], p1[1] - p0[1])) continue;
    if (signo === 0) signo = Math.sign(c);
    else if (Math.sign(c) !== signo) return false;
  }
  return true;
}

/**
 * Dónde se corta lo dibujado en una viga por tramo: los índices de todos los puntos interiores, los
 * pinchados y los pilares que atraviesa (con `puntosPorVanos` ya aplicado), así que cada clic y
 * cada pilar empiezan una viga (de la prueba de uso: una viga larga de varios tramos da unos
 * resultados ilegibles). Un trozo que queda entero dentro de la huella de un pilar (dibujado hasta la
 * cara de fuera del pilar de borde, o un clic en la huella junto a su punto fijo) no es un tramo: sin
 * tramo flexible el modelo no compilaría, y va con el de al lado.
 */
export function cortesPorVanos(m: ModeloFisico, planta: string, ps: readonly PuntoDibujo[]): number[] {
  const pl = new PlantaFisica(m, planta);
  const ids = pl.pilares().map(({ p }) => p.id);
  const cortes = ps.flatMap((_, k) => (k > 0 && k < ps.length - 1 ? [k] : []));
  const enUnPilar = (desde: number, hasta: number) => ids.some((id) => ps.slice(desde, hasta + 1).every((x) => enHuella(pl, id, x.p)));
  for (let k = 0; k <= cortes.length && cortes.length; ) {
    const [i, j] = [k === 0 ? 0 : cortes[k - 1]!, k === cortes.length ? ps.length - 1 : cortes[k]!];
    if (!enUnPilar(i, j)) {
      k++;
      continue;
    }
    // El trozo va con el anterior (el primero, con el siguiente); se vuelve a mirar el que resulta
    cortes.splice(k === 0 ? 0 : k - 1, 1);
    k = Math.max(0, k - 1);
  }
  return cortes;
}

/** Los puntos de la viga que se crea con la plantilla. */
function puntosViga(ctx: ContextoHerramienta, puntos: readonly PuntoDibujo[]): Vec2[] {
  const t = ctx.plantillas.viga;
  if (!t.alinear || t.alinear === "eje" || puntos.length < 2) return puntos.map((x) => x.p);
  const b = anchoViga(ctx.modelo.secciones.find((x) => x.id === t.seccion));
  return alinearACara(ctx.modelo, ctx.planta, puntos, t.alinear, b);
}

/**
 * Los puntos de una viga por tramos, con los pilares que atraviesa: `dibujados`, en la línea que se
 * dibuja, y `eje`, los de la viga (con `alinear`), uno a uno. Primero los que la línea atraviesa por
 * su punto fijo, con el punto exacto del pilar (`conPilaresDelTramo`); después, sobre el eje ya
 * colocado, los demás: los que tienen en su huella el pie de la perpendicular desde el centro de su
 * sección, y ahí se cortan. Son los de fachada con el punto fijo en la cara de fuera, dibujados por los
 * centros de los de esquina (de la prueba de uso: salían vigas de varios vanos). El eje no se mueve.
 */
export function puntosPorVanos(ctx: ContextoHerramienta, puntos: readonly PuntoDibujo[]): { dibujados: PuntoDibujo[]; eje: Vec2[] } {
  const ps = conPilaresDelTramo(ctx.modelo, ctx.planta, puntos);
  const qs = puntosViga(ctx, ps);
  const pl = new PlantaFisica(ctx.modelo, ctx.planta);
  const pilares = pl.pilares().map(({ p, seccion }) => ({ id: p.id, c: ejeSeccion(p, seccion) }));
  if (!pilares.length || ps.length < 2) return { dibujados: ps, eje: qs };
  const dibujados: PuntoDibujo[] = [ps[0]!];
  const eje: Vec2[] = [qs[0]!];
  for (let k = 1; k < ps.length; k++) {
    const [a, b] = [qs[k - 1]!, qs[k]!];
    const extremos = [ps[k - 1]!, ps[k]!];
    const dentro: { t: number; id: string; c: Vec2; q: Vec2 }[] = [];
    for (const { id, c } of pilares) {
      const { t, q } = pie(c, a, b);
      if (!(t > 0 && t < 1) || !enHuella(pl, id, q)) continue;
      // Un extremo del tramo en ese pilar ya corta en él
      if (extremos.some((x) => x.pilar === id || enHuella(pl, id, x.p)) || enHuella(pl, id, a) || enHuella(pl, id, b)) continue;
      dentro.push({ t, id, c, q });
    }
    dentro.sort((x, y) => x.t - y.t);
    for (const { id, c, q } of dentro) {
      dibujados.push({ p: pie(c, ps[k - 1]!.p, ps[k]!.p).q, pilar: id });
      eje.push(q);
    }
    dibujados.push(ps[k]!);
    eje.push(b);
  }
  return { dibujados, eje };
}

/** El pie de la perpendicular desde c a la recta ab (exacto en una según X o según Y) y su parámetro. */
function pie(c: Vec2, a: Vec2, b: Vec2): { t: number; q: Vec2 } {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = ((c[0] - a[0]) * dx + (c[1] - a[1]) * dy) / (dx * dx + dy * dy);
  return { t, q: dy === 0 ? [c[0], a[1]] : dx === 0 ? [a[0], c[1]] : [a[0] + t * dx, a[1] + t * dy] };
}

// ─── El paso de cada herramienta ────────────────────────────────────────────────────────────────

function pasoEjes(e: EstadoHerramienta, ev: Evento, ctx: ContextoHerramienta): Paso {
  if (ev.tipo !== "punto") return { estado: e };
  const a = e.puntos[0];
  if (!a) return { estado: { puntos: [{ p: ev.p }] } };
  // El segundo clic de un doble clic, en el mismo punto, no es un eje
  if (igual(a.p, ev.p)) return { estado: e };
  return { estado: ESTADO_INICIAL, hecho: ejeNuevo(ctx.modelo, a.p, ev.p) };
}

/** Los cruces de ejes de la caja, por filas de arriba abajo y de izquierda a derecha. */
const crucesEn = (ix: IndiceEnganches, [x0, y0, x1, y1]: readonly [number, number, number, number]) =>
  ix.crucesEjes.filter((c) => c[0] >= x0 && c[0] <= x1 && c[1] >= y0 && c[1] <= y1).sort((a, b) => b[1] - a[1] || a[0] - b[0]);

/** El pilar en el punto del cursor con lo fijado; lo fijado se suelta al colocarlo. */
function ponerPilar(e: EstadoHerramienta, cursor: Vec2, ctx: ContextoHerramienta): Paso {
  const m = ctx.modelo;
  const p = colocar(referenciasDe(m, ctx.indice), cursor, e.fijos);
  const r = pilarEn(ctx, p);
  if (!r.ok) return { estado: e, error: r.mensaje };
  const ya = pilarRepetido(m, p, r.pilar.desde, r.pilar.hasta);
  if (ya) return { estado: e, error: `Ya hay un pilar (${ya}) en ese punto en esas plantas.` };
  const id = idNuevo(m, "P");
  return { estado: ESTADO_INICIAL, hecho: { operacion: { op: "crear", coleccion: "pilares", objeto: { id, ...r.pilar } as unknown as Objeto }, etiqueta: `Pilar ${id}`, creado: { id, p } } };
}

const SIN_CURSOR = "Lleve el cursor a la planta.";

/** ¿Van l y k por la misma dirección (izquierda y derecha, o abajo y arriba)? */
const mismaDireccion = (l: Lado, k: Lado) => (l === "izquierda" || l === "derecha") === (k === "izquierda" || k === "derecha");

function pasoPilar(e: EstadoHerramienta, ev: Evento, ctx: ContextoHerramienta): Paso {
  const m = ctx.modelo;
  if (ev.tipo === "punto") return ponerPilar(e, ev.p, ctx);
  if (ev.tipo === "terminar") {
    // Intro coloca con lo fijado; sin nada fijado, no hace nada (coloca el clic)
    if (!e.fijos?.length) return { estado: e };
    if (!ev.p) return { estado: e, error: SIN_CURSOR };
    return ponerPilar(e, ev.p, ctx);
  }
  if (ev.tipo === "tab") {
    if (!ev.cursor) return { estado: e, error: SIN_CURSOR };
    const R = referenciasDe(m, ctx.indice);
    const lados = ladosEn(R, colocar(R, ev.cursor, e.fijos), e.fijos);
    if (!lados.length) return { estado: e, error: "No hay ningún eje ni pilar al que acotar." };
    const orden = ev.atras ? [...LADOS].reverse() : LADOS;
    const k = e.activa ? orden.indexOf(e.activa) : -1;
    const sig = [...orden.slice(k + 1), ...orden.slice(0, k + 1)].find((l) => lados.includes(l))!;
    return { estado: { ...e, activa: sig } };
  }
  if (ev.tipo === "fijar") {
    const lado = e.activa;
    if (!lado) return { estado: e, error: "Pulse Tab para elegir la cota que fija el número." };
    if (!ev.cursor) return { estado: e, error: SIN_CURSOR };
    if (!(ev.valor >= 0)) return { estado: e, error: "La distancia no puede ser negativa: para el otro lado, elija con Tab la cota de ese lado." };
    const R = referenciasDe(m, ctx.indice);
    // La referencia: la de lo ya fijado en ese lado o la más cercana del cursor
    const ref = e.fijos?.find((f) => f.lado === lado)?.ref ?? referenciaEn(R, colocar(R, ev.cursor, e.fijos), lado);
    if (!ref) return { estado: e, error: `No hay ningún eje ni pilar a ese lado (${lado}).` };
    const fijos = [...(e.fijos ?? []).filter((f) => !mismaDireccion(f.lado, lado)), { lado, ref, valor: ev.valor }];
    // La cota activa pasa a la primera de la otra dirección, si no está fijada
    const otra = fijos.length < 2 ? ladosEn(R, colocar(R, ev.cursor, fijos), fijos).find((l) => !mismaDireccion(l, lado)) : undefined;
    return { estado: { puntos: e.puntos, fijos, ...(otra ? { activa: otra } : {}) } };
  }
  if (ev.tipo === "ventana") {
    const cs = crucesEn(ctx.indice, ev.caja);
    if (!cs.length) return { estado: e, error: "No hay cruces de ejes dentro de la ventana." };
    const ocupados = new Set<string>();
    const ops: Operacion[] = [];
    for (const c of cs) {
      const r = pilarEn(ctx, c);
      if (!r.ok) return { estado: e, error: r.mensaje };
      if (pilarRepetido(m, c, r.pilar.desde, r.pilar.hasta)) continue;
      const id = idNuevo(m, "P", ocupados);
      ocupados.add(id);
      ops.push({ op: "crear", coleccion: "pilares", objeto: { id, ...r.pilar } as unknown as Objeto });
    }
    if (!ops.length) return { estado: e, error: "Ya hay un pilar en todos los cruces de la ventana." };
    // La ventana no usa lo fijado, y lo suelta
    return { estado: ESTADO_INICIAL, hecho: { operacion: ops.length === 1 ? ops[0]! : { op: "lote", operaciones: ops }, etiqueta: ops.length === 1 ? `Pilar ${[...ocupados][0]}` : `${ops.length} pilares en los cruces de ejes` } };
  }
  return { estado: e };
}

function pasoViga(e: EstadoHerramienta, ev: Evento, ctx: ContextoHerramienta): Paso {
  switch (ev.tipo) {
    case "punto": {
      const u = e.puntos[e.puntos.length - 1];
      // Un clic en el mismo punto (el segundo de un doble clic) no añade nada
      if (u && igual(u.p, ev.p)) return { estado: e };
      const pilar = ev.enganche && ctx.indice.siluetas.some((s) => s.tipo === "pilar" && s.id === ev.enganche!.objeto) ? ev.enganche.objeto : undefined;
      return { estado: { puntos: [...e.puntos, { p: ev.p, ...(pilar ? { pilar } : {}) }] } };
    }
    case "retroceso":
      return { estado: { puntos: e.puntos.slice(0, -1) } };
    case "terminar": {
      if (e.puntos.length < 2) return { estado: e, ...(e.puntos.length ? { error: "Una viga necesita al menos dos puntos." } : {}) };
      const s = ctx.plantillas.viga.seccion;
      if (!seccionValida(ctx.modelo, s)) return { estado: e, error: SIN_SECCION_VIGA };
      const posicion = ctx.plantillas.viga.peraltada && admitePeraltada(ctx.modelo, ctx.modelo.secciones.find((x) => x.id === s)) ? { posicion: "peraltada" as const } : {};
      if (ctx.plantillas.viga.porVanos === false) {
        const id = idNuevo(ctx.modelo, "V");
        const viga: Viga = { id, planta: ctx.planta, puntos: puntosViga(ctx, e.puntos), seccion: s!, ...unionesPorMadera(ctx.modelo, s), ...posicion };
        return { estado: ESTADO_INICIAL, hecho: { operacion: { op: "crear", coleccion: "vigas", objeto: viga as unknown as Objeto }, etiqueta: `Viga ${id}` } };
      }
      // Una viga por tramo: se corta en cada clic y en cada pilar que atraviesa (alineada a una cara, con los mismos vértices)
      const { dibujados: ps, eje: qs } = puntosPorVanos(ctx, e.puntos);
      const ocupados = new Set<string>();
      const ops: Operacion[] = [];
      let i0 = 0;
      for (const k of [...cortesPorVanos(ctx.modelo, ctx.planta, ps), ps.length - 1]) {
        const id = idNuevo(ctx.modelo, "V", ocupados);
        ocupados.add(id);
        const viga: Viga = { id, planta: ctx.planta, puntos: qs.slice(i0, k + 1), seccion: s!, ...unionesPorMadera(ctx.modelo, s), ...posicion };
        ops.push({ op: "crear", coleccion: "vigas", objeto: viga as unknown as Objeto });
        i0 = k;
      }
      const ids = [...ocupados];
      const etiqueta = ids.length === 1 ? `Viga ${ids[0]}` : `${ids.length} vigas, una por tramo (${ids[0]}…${ids.at(-1)})`;
      return { estado: ESTADO_INICIAL, hecho: { operacion: ops.length === 1 ? ops[0]! : { op: "lote", operaciones: ops }, etiqueta } };
    }
    default:
      return { estado: e };
  }
}

/** El paso de la herramienta `h` con el evento `ev`. */
export function paso(h: NombreHerramienta, e: EstadoHerramienta, ev: Evento, ctx: ContextoHerramienta): Paso {
  if (esEditar(h)) return pasoEditar(h, e, ev, ctx);
  if (ev.tipo === "anular") return e.puntos.length || e.fijos?.length || e.activa || e.objeto ? { estado: ESTADO_INICIAL } : { estado: e, salir: true };
  if (esPlantillaDxf(h)) return pasoPlantillaDxf(h, e, ev, ctx);
  if (h === "ejes") return pasoEjes(e, ev, ctx);
  if (h === "pilar") return pasoPilar(e, ev, ctx);
  if (h === "viga") return pasoViga(e, ev, ctx);
  if (h === "barraNiveles") return pasoBarra(e, ev, ctx);
  if (esPieza(h)) return pasoPieza(h, e, ev, ctx);
  if (esCarga(h)) return pasoCarga(h, e, ev, ctx);
  return { estado: e };
}

/** Lo que se pinta con el cursor en `cursor` (ya enganchado); `crudo`, el del ratón sin enganchar (el recuadro de Forjado, el lado de un empuje). */
export function borrador(h: NombreHerramienta, e: EstadoHerramienta, cursor: Vec2 | null, ctx: ContextoHerramienta, crudo: Vec2 | null = cursor): Borrador {
  const r: Borrador = { lineas: [], anillos: [], puntos: e.puntos.map((x) => x.p), cotas: [] };
  if (h === "ejes" && e.puntos[0] && cursor) r.lineas.push([e.puntos[0].p, cursor]);
  if (h === "pilar" && cursor) {
    const R = referenciasDe(ctx.modelo, ctx.indice);
    cursor = colocar(R, cursor, e.fijos);
    r.cotas = cotasEn(R, cursor, e.fijos, e.activa);
    const t = ctx.plantillas.pilar;
    const s = ctx.modelo.secciones.find((x) => x.id === t.seccion);
    const huella = huellaSeccion({ id: "", x: cursor[0], y: cursor[1], desde: "", hasta: "", seccion: t.seccion ?? "", ...(t.giro ? { giro: t.giro } : {}), ...(t.fijo ? { fijo: t.fijo } : {}) }, s);
    if (huella && "anillo" in huella) r.anillos.push(huella.anillo);
    else if (huella) r.anillos.push(Array.from({ length: 32 }, (_, i): Vec2 => [huella.centro[0] + huella.radio * Math.cos((i * Math.PI) / 16), huella.centro[1] + huella.radio * Math.sin((i * Math.PI) / 16)]));
  }
  if (h === "viga" && e.puntos.length) {
    const ps = cursor && !igual(cursor, e.puntos[e.puntos.length - 1]!.p) ? [...e.puntos, { p: cursor }] : [...e.puntos];
    r.lineas.push(ps.map((x) => x.p));
    const t = ctx.plantillas.viga;
    // Por vanos: los puntos son también los pilares que atraviesa (donde se cortará)
    if (t.porVanos !== false && ps.length > 1) r.puntos = puntosPorVanos(ctx, ps).dibujados.map((x) => x.p);
    if (t.alinear && t.alinear !== "eje" && ps.length > 1) r.lineas.push(puntosViga(ctx, ps));
  }
  if (esPieza(h)) borradorPieza(h, e, cursor, ctx, r, crudo);
  if (esCarga(h)) borradorCarga(h, e, cursor, ctx, r, crudo);
  if (esPlantillaDxf(h)) borradorPlantillaDxf(h, e, cursor, r);
  if (h === "barraNiveles") borradorBarra(e, cursor, ctx, r);
  if (esEditar(h)) {
    // Lo elegido se ve ya resaltado; los puntos del borrador son los transformados
    r.puntos = [];
    borradorEditar(h, e, cursor, ctx, r);
  }
  return r;
}

/**
 * Lo que le falta a la plantilla de `h` para que un clic coloque algo (la sección, el valor de la
 * carga…), o null: se pide al activar la herramienta, no después del primer clic. Son los mismos
 * mensajes con los que `paso` rechaza ese clic.
 */
export function faltaPlantilla(h: NombreHerramienta, m: ModeloFisico, t: Plantillas): string | null {
  if (h === "pilar") return seccionValida(m, t.pilar.seccion) ? null : SIN_SECCION_PILAR;
  if (h === "viga") return seccionValida(m, t.viga.seccion) ? null : SIN_SECCION_VIGA;
  if (h === "barraNiveles") return seccionValida(m, t.barraNiveles?.seccion) ? null : SIN_SECCION;
  if (h === "forjado") return faltaForjado(m, t.forjado ?? {});
  if (h === "losaCimentacion") return faltaForjado(m, plantillaLosaCimentacion(t.losaCimentacion));
  if (h === "muro") return faltaMuro(m, t.muro ?? {});
  if (h === "muroFabrica") return faltaMuroFabrica(m, t.muroFabrica ?? {});
  if (esCarga(h)) return faltaCarga(h, m, t.cargas ?? {});
  return null;
}

/** Lo que dice la herramienta que hay que hacer ahora; `t`, con lo que cambia según la plantilla (el modo); `alzado`, si el cursor está en un alzado (BN3). */
export function ayuda(h: NombreHerramienta, e: EstadoHerramienta, t: Plantillas = { pilar: {}, viga: {} }, alzado = false): string {
  if (h === "barraNiveles") return ayudaBarra(e, t, alzado);
  if (esPieza(h)) return ayudaPieza(h, e, t, alzado);
  if (esCarga(h)) return ayudaCarga(h, e, t, alzado);
  if (esEditar(h)) return ayudaEditar(h, e, t, alzado);
  if (esPlantillaDxf(h)) return ayudaPlantillaDxf(h, e, t);
  if (h === "ejes") return e.puntos.length ? "Eje: el segundo punto. Esc anula." : "Eje: el primer punto (clic, o «x; y» e Intro). Esc vuelve a Elegir.";
  if (h === "pilar") {
    if (e.fijos?.length) return `Pilar: ${e.fijos.map((f) => `${rotuloCota(f.valor)} ${nombreCota(f)}`).join(" y ")}. Clic o Intro lo coloca; Tab y un número fijan otra cota; Esc suelta lo fijado.`;
    if (e.activa) return `Pilar: escriba la distancia de la cota ${e.activa} e Intro. Tab cambia de cota; Esc la suelta.`;
    return "Pilar: un clic donde va su punto fijo, o una ventana para uno en cada cruce de ejes. Tab elige una cota para escribir su distancia. Esc vuelve a Elegir.";
  }
  if (h === "viga")
    return e.puntos.length
      ? `Viga: el punto siguiente (${e.puntos.length} puesto${e.puntos.length > 1 ? "s" : ""}). Doble clic o Intro termina${t.viga.porVanos === false ? " (una sola viga)" : " (una viga por tramo)"}; Retroceso quita el último; Esc anula.`
      : `Viga: el primer punto${t.viga.porVanos === false ? "" : "; cada clic y cada pilar empiezan otra viga"}. Esc vuelve a Elegir.`;
  return "";
}

/**
 * El último punto de lo que se dibuja (para la perpendicular, las relativas y el ortogonal); el primer
 * extremo de una barra (BN3), donde se ve en la vista del índice `ix`.
 */
export const ultimoPunto = (e: EstadoHerramienta, ix?: IndiceEnganches | null): Vec2 | null => (e.extremo ? (ix ? puntoEnVista(e.extremo, ix) : null) : (e.puntos[e.puntos.length - 1]?.p ?? null));
