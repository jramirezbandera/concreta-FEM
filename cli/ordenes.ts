/**
 * Órdenes de la CLI `fem` (A0, A1; `docs/fem3d/agente.md` §7). Es la única parte de la capa de
 * agente con IO (regla A4): lee el proyecto, guarda y reutiliza los resultados en `.fem/<huella>/`
 * junto a él, y devuelve un único objeto JSON con su código de salida. Todo lo demás es de
 * `src/agente/`, `src/compilador/` y `src/motor/`, puros.
 *
 * Códigos de salida: 0 bien; 1 el modelo, el cálculo o la consulta tienen errores; 2 la orden está
 * mal dada (argumentos, fichero que no existe, JSON roto); 3 error interno.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { comprobarArmado } from "../src/agente/armaduraBase.ts";
import { comprobarObra } from "../src/agente/obra.ts";
import { conjuntoCombinaciones, seleccionPorDefecto, type ConjuntoCombinaciones, type Proposito, type Seleccion } from "../src/agente/combinaciones.ts";
import { consultar, CONSULTAS, resumen, TOP_POR_DEFECTO, type OpcionesConsulta } from "../src/agente/consultas.ts";
import { leerProyecto, VERSION_ESQUEMA, type Proyecto } from "../src/agente/proyecto.ts";
import { balastoCalculo, diagnosticoAjeno, modeloCalculo, type CimentacionModelo } from "../src/agente/cimentacionCalculo.ts";
import { BALASTO_CALCULO } from "../src/agente/armaduraBase.ts";
import { conCimentacion } from "../src/comprobaciones/enCalculo.ts";
import { leerCajetin } from "../src/planos/cajetin.ts";
import { comprobarPlanos } from "../src/planos/datos.ts";
import { dxfLaminas } from "../src/planos/dxf.ts";
import { motivosBorrador } from "../src/planos/estado.ts";
import { ESCALAS, FORMATOS } from "../src/planos/formato.ts";
import { juegoPlanos } from "../src/planos/juego.ts";
import { pdfLaminas } from "../src/planos/pdf.ts";
import { desempaquetarResultados, empaquetarResultados, type CabeceraResultados } from "../src/agente/resultados.ts";
import { revisar, type Revision } from "../src/agente/revision.ts";
import type { Justificacion } from "../src/comprobaciones/justificar/index.ts";
import { sinMarcas } from "../src/comprobaciones/justificar/expresion.ts";
import { alDia, comprobacionesInforme, obraZapatasDeObra, TIPOS_COMPROBACION, type ComprobacionSuelta, type TipoComprobacion } from "../src/visor/comprobaciones.ts";
import { letrasHojas, pasosHojas, pdfHojas, type PiezaHoja } from "../src/visor/hojas.ts";
import { CAMPOS, conjuntoPorDefecto, escalaDeTexto, escenaASvg, esfuerzoDeVista, necesitaCalculo, nombreFigura, propositoDe, ResultadosRender, VISTAS, vistaArmado, vistaAxiles, vistaBandas, vistaCampo, vistaReacciones, vistaCargas, vistaDiagnosticos, vistaDiagramas, vistaMalla, vistaModelo, vistaMuro, vistaMurosPlanta, type MagnitudMuro, type Armadura, type Campo, type Envolvente, type Escena, type Vista } from "../src/agente/render/index.ts";
import { sensatezPrevia } from "../src/agente/sensatez.ts";
import { importarDxf, type OpcionesImportar } from "../src/agente/importarDxf.ts";
import { FICHERO_APP, leerEstadoApp, seleccionApp } from "../src/agente/estadoApp.ts";
import { huellaSinCompilar } from "../src/compilador/compilar.ts";
import { aplanarDxf } from "../src/dxf/aplanar.ts";
import { ErrorDxf, leerDxf } from "../src/dxf/lector.ts";
import { esDwg, leerDwg } from "../src/dwg/lector.ts";
import { serializar } from "../src/editor/serializar.ts";
import { armadoPropuesto, comprobarPilares } from "../src/comprobaciones/pilares.ts";
import { contextosDe } from "../src/comprobaciones/madera/comprobar.ts";
import { contextoFabrica } from "../src/comprobaciones/fabrica/datos.ts";
import { resumenIncendio } from "../src/comprobaciones/incendio/resultado.ts";
import { filasDeIncendio } from "../src/comprobaciones/incendio/filas.ts";
import { comprobarBarras } from "../src/comprobaciones/barras.ts";
import { armadoPropuestoEscaleras, comprobarEscaleras } from "../src/comprobaciones/escaleras.ts";
import { armadoPropuestoChapas, armadoPropuestoViguetas, comprobarViguetas, panosDeViguetas } from "../src/comprobaciones/viguetas.ts";
import { armadoPropuestoVigas, comprobarVigas } from "../src/comprobaciones/vigas.ts";
import { armadoPropuestoLosas, comprobarLosas } from "../src/comprobaciones/losas.ts";
import { armadoPropuestoMuros, comprobarMuros } from "../src/comprobaciones/muros.ts";
import { armadoPropuestoPunzonamiento, comprobarPunzonamientos, placasPropuestas } from "../src/comprobaciones/punzonamiento.ts";
import { idsEnEncepado } from "../src/comprobaciones/armadoEncepadoCorrido.ts";
import { armadoPropuestoEncepados, comprobarEncepados } from "../src/comprobaciones/encepados.ts";
import { armadoPropuestoCombinadas, armadoPropuestoZapatasCorridas, armadoPropuestoVigasCimentacion, armadoPropuestoZapatas, comprobarZapatas } from "../src/comprobaciones/zapatas.ts";
import { DATOS_ARMADO } from "../src/comprobaciones/armado.ts";
import { crearFaldones, fichaFaldon, proponerFaldones } from "../src/editor/faldones.ts";
import { crearFachadas, fichaFachada, proponerFachadas } from "../src/editor/fachadas.ts";
import type { Fachada, Faldon } from "../src/compilador/fisico.ts";
import { proponerAlinear, textoGrupo, TOLERANCIA_ALINEAR } from "../src/editor/alinear.ts";
import { operacionVigasBorde, proponerVigasBorde } from "../src/editor/vigasBorde.ts";
import { aplicar } from "../src/editor/operaciones.ts";
import { SITUACIONES, type Situacion } from "../src/combinaciones/generador.ts";
import { compilar, type ResultadoCompilacion } from "../src/compilador/compilar.ts";
import { Consultas } from "../src/compilador/consultas.ts";
import { traducirDiagnosticos } from "../src/compilador/mapeo.ts";
import { tieneEspectro } from "../src/compilador/sismo.ts";
import { fraccionInclinacion } from "../src/compilador/imperfeccion.ts";
import { emplazamiento, LIMITE_EMPLAZAMIENTO } from "../src/agente/emplazamiento.ts";
import { buscarPerfiles, seccionDeEntrada, SERIES_ACERO } from "../src/secciones/catalogoAcero.ts";
import { calcular } from "../src/motor/calcular.ts";
import type { Diagnostico } from "../src/motor/diagnosticos.ts";
import type { ResultadoCaso, ResultadoModal } from "../src/motor/modelo.ts";
import { iniciarNucleo } from "../src/nucleo/index.ts";
import { svgAPng } from "./png.ts";

// La raíz del repo, o la del paquete de Claude Desktop (`scripts/paquete-mcpb.ts`), que copia los
// ficheros que se leen aquí en las mismas rutas relativas. Con `import.meta.url` y no
// `import.meta.dirname`, que el Node de Claude Desktop puede no tener.
export const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const WASM = join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm");
export const RUTA_ESQUEMA = join(RAIZ, "src", "agente", "proyecto.schema.json");

/** Diagnósticos que se listan, en total y de cada código; del resto sólo se cuentan por código. */
export const MAX_DIAGNOSTICOS = 30;
export const MAX_POR_CODIGO = 3;
/** Carpetas de resultados que se conservan en `.fem/` (las más recientes). */
const RESULTADOS_CONSERVADOS = 3;

export const CODIGO = { bien: 0, errores: 1, uso: 2, interno: 3 } as const;

export interface Salida {
  codigo: number;
  json: Record<string, unknown>;
}

export interface Argumentos {
  orden: string;
  posicionales: string[];
  banderas: Map<string, string[]>;
}

const BANDERAS_CON_VALOR = new Set(["modelo", "situacion", "combinacion", "caso", "planta", "tipo", "top", "objeto", "losa", "muro", "cifras", "vista", "escala", "armadura", "envolvente", "salida", "capa-pilares", "capa-losas", "capa-ejes", "unidades", "planta-losas", "material", "espesor", "lado-maximo", "nombre", "tolerancia", "ancho", "canto", "balastos", "formato", "cajetin"]);
const BANDERAS_SIN_VALOR = new Set(["exacto", "casos", "recalcular", "todos", "todas", "pasos", "estaciones", "ayuda", "escribir", "despiece"]);

export function analizarArgumentos(argv: readonly string[]): Argumentos | { error: string } {
  const [orden = "ayuda", ...resto] = argv;
  const posicionales: string[] = [];
  const banderas = new Map<string, string[]>();
  for (let i = 0; i < resto.length; i++) {
    const a = resto[i]!;
    if (!a.startsWith("--")) {
      posicionales.push(a);
      continue;
    }
    const [nombre, enLinea] = a.slice(2).split(/=(.*)/s, 2) as [string, string | undefined];
    if (BANDERAS_SIN_VALOR.has(nombre)) {
      if (enLinea !== undefined) return { error: `--${nombre} no lleva valor` };
      banderas.set(nombre, []);
    } else if (BANDERAS_CON_VALOR.has(nombre)) {
      const v = enLinea ?? resto[++i];
      if (v === undefined) return { error: `--${nombre} necesita un valor` };
      banderas.set(nombre, [...(banderas.get(nombre) ?? []), v]);
    } else return { error: `--${nombre} no es una opción de fem (${[...BANDERAS_SIN_VALOR, ...BANDERAS_CON_VALOR].map((b) => `--${b}`).join(", ")})` };
  }
  return { orden, posicionales, banderas };
}

const AYUDA = `fem — Concreta FEM 3D desde la línea de órdenes (docs/fem3d/agente.md §7)

  fem validar <proyecto.json>              esquema y compilación
  fem compilar <proyecto.json> [--modelo salida.json]
  fem calcular <proyecto.json> [--recalcular]
  fem resumen <proyecto.json>
  fem consultar <proyecto.json> <consulta> [opciones]   (consultas: ${CONSULTAS.join(", ")})
  fem render <proyecto.json> [--vista V] [--planta P] [--caso C] [--escala E] [--envolvente max|min]   PNG y SVG de cada planta (A4; vistas: ${VISTAS.join(", ")})
      --escala de los mapas (uz…v23, f11…f12): completa (por defecto), sin-picos o mín:máx:paso («-40:20:5», «::5»)
      --envolvente de los mapas con varias combinaciones: en cada nudo, la mayor o la menor (sin ella, la combinación de mayor |valor| de la planta)
  fem revisar <proyecto.json> [--recalcular]   sensatez e informe de revisión (A3)
  fem planos <proyecto.json> [--planta P]… [--formato A3|A2|A1|A0] [--escala 50|100|200] [--despiece] [--cajetin suyo.dxf] [--salida carpeta] [--recalcular]
      los planos del proyecto, ya montados, en un DXF (con una presentación por lámina) y un PDF, en la carpeta «planos» junto a él
      (el de antes queda como .bak): el replanteo de cada planta, la cimentación, los muros, el cuadro de pilares, el armado de los forjados y los pórticos. Sin formato ni escala, los elige según lo que ocupa la planta mayor.
      Una lámina con piezas sin armar, sin comprobar o que no cumplen sale con «BORRADOR»; los datos del cajetín, de «planos» en el proyecto
      --despiece: con las barras una a una y el acero por diámetros (en los muros, en láminas aparte). Sin él, los planos sólo llevan el armado
      --cajetin: el bloque con atributos (PROYECTO1, PLANO1, NUMERO, ESCALA…) de un DXF, en lugar del cajetín del programa
  fem importar-dxf <plano.dxf|plano.dwg> [--salida proyecto.json] [--capa-pilares C] [--capa-losas C] [--capa-ejes C]
      [--planta id:cota]… [--planta-losas id] [--material HA-30] [--espesor 0.30] [--unidades m|cm|mm] [--nombre N]
      sin --salida, sólo dice lo que reconoce (y las capas); con ella, escribe el proyecto (nunca encima de otro)
  fem seleccion <proyecto.json>            lo que el ingeniero tiene elegido en la app (planta, espacio y objetos, tal como están en el fichero)
  fem alinear <proyecto.json> [--tolerancia 0.03] [--escribir]
      pilares y vértices casi alineados según los ejes (a menos de la tolerancia, en m, sin coincidir) y adónde los llevaría;
      sólo propone: con --escribir, los mueve y reescribe el proyecto (deja el de antes en <proyecto>.json.bak)
  fem faldones <proyecto.json> [--escribir]
      los faldones que se ven en una cubierta de barras (contorno, piezas en que apoya el tablero, pendiente y m²), para darles cargas por m²;
      sólo propone: con --escribir, los pone y reescribe el proyecto (deja el de antes en <proyecto>.json.bak)
  fem fachadas <proyecto.json> [--escribir]
      las fachadas que faltan bajo los faldones (lado, pie, piezas que las sujetan y m²), que recogen el viento donde no hay un forjado rígido arriba;
      sólo propone: con --escribir, las pone y reescribe el proyecto (deja el de antes en <proyecto>.json.bak)
  fem vigas-borde <proyecto.json> [--losa L]… [--ancho 0.30] [--canto <el de la losa>] [--escribir]
      los zunchos de los bordes libres de cada losa, como «Vigas de borde» del editor (por el eje de los pilares del lado; enrasados por fuera si no los hay o si, siendo más anchos que la viga, tienen la cara en el borde);
      sólo propone: con --escribir, los pone y reescribe el proyecto (deja el de antes en <proyecto>.json.bak)
  fem comprobar <proyecto.json> [pieza…] [--tipo pilares|vigas|viguetas|barras|losas|muros|punzonamiento|zapatas|encepados|escaleras] [--top N] [--todos] [--recalcular]
      los pilares, las vigas, las losas, su punzonamiento y las zapatas de los pilares con el armado del proyecto (armado.pilares,
      armado.vigas, armado.forjados, armado.punzonamiento, armado.zapatas con sus vigas centradoras y de atado en
      armado.vigasCimentacion, las combinadas en armado.zapatasCombinadas, las corridas de los muros en armado.zapatasCorridas, y
      el terreno en obra.terreno): por tramo de pilar, por
      vano de viga, por forjado de viguetas (las de hormigón, con armado.viguetas; los de chapa colaborante, con armado.chapas), por losa, por unión de pilar y losa y por zapata, si cumple, su aprovechamiento y la fila y la combinación que
      mandan; las escaleras, con armado.escaleras: su losa, su murete y la viga de su rellano; con una o más piezas, todas sus filas. Una pieza sin armado no cumple (por defecto lista los --top peores tramos y los
      --top peores vanos, 10; con --todos, todos)
  fem justificar <proyecto.json> pieza… [--tipo pilares|vigas|losas|punzonamiento|muros|escaleras|zapatas|encepados] [--todas] [--pasos] [--salida hoja.pdf] [--recalcular]
      la hoja en PDF de unas piezas (o de una parte, «V1/0»), en la carpeta «hojas» junto al proyecto: sus comprobaciones y el desarrollo paso a paso
      de la que manda de cada clase y de las que no cumplen (con --todas, de todas): de qué hipótesis sale lo que se solicita y cómo sale lo que aguanta.
      --pasos: el desarrollo, también en la respuesta. En «vigas» van las barras y los forjados de viguetas
  fem armar <proyecto.json> [pieza…] [--tipo pilares|vigas|viguetas|losas|muros|punzonamiento|zapatas|encepados|escaleras] [--top N] [--todos] [--escribir] [--recalcular]
      propone el armado de cada tramo de pilar, de cada vano de viga, de las viguetas de hormigón de cada forjado (en uno de chapa colaborante, sus puntales, su malla y sus negativos), de cada losa y su punzonamiento, y la zapata de cada pilar (lado,
      canto y parrillas, con su posición del proyecto; las aisladas que se pisan con sus pilares alineados, unidas en una combinada):
      lo primero de las tablas con lo que no falla ninguna comprobación (en las vigas, corridas y refuerzos, también de otro
      diámetro, donde así llevan menos acero); sólo propone:
      con --escribir, lo guarda en armado.* y reescribe el proyecto (deja el de antes en <proyecto>.json.bak)
  fem balastos <proyecto.json> [pilar | combinada | muro…] --balastos 20000,40000 [--recalcular]
      la cimentación en el cálculo (armado.cimentacionEnCalculo) con cada balasto (kN/m³) frente a los pilares y los muros empotrados de siempre:
      por zapata (aislada, combinada o corrida de un muro), qb (la del área equivalente) y la máxima de su comprobación y la mayor de los muelles del modelo, y cuánto cambian; y por viga de
      cimentación, si cumple y su aprovechamiento. Sin --balastos, el del proyecto (no hay valor por defecto). No escribe el proyecto: guarda los resultados de cada variante en .fem/, sin borrar los del proyecto
  fem perfil <perfil | serie> [--material S275] [--top N]
      un perfil de acero del catálogo («HEB 200», «SHS 100x5», «CHS 139.7x5», «2UPN 200», «L 80x8») como sección del modelo, lista para
      copiarla en «secciones»; con una serie o el principio de un nombre («IPE», «RHS 200»), los que hay; no lleva proyecto
  fem emplazamiento <municipio | código INE> [--top N]
      el municipio de la obra para el sismo y el viento: su código INE («ine» de acciones.emplazamiento), ab y K del Anejo 1 de la NCSE-02
      y la zona eólica de la capital de su provincia, con el aviso si la provincia tiene más de una; no lleva proyecto
  fem esquema
  fem visor <proyecto.json> [--nuevo]      abre la app sobre el proyecto (no escribe JSON; Ctrl+C la cierra)

Combinaciones de las consultas: --casos | --situacion ELU-PT[,ELS-C…] | --combinacion "1.35*G+1.5*Q" (repetible) | --caso G
Otras: --planta P --muro M (render de muro-…) --tipo pilar|viga|vigueta --objeto id --losa id --armadura x-inf|x-sup|y-inf|y-sup (refuerzos, con la base del proyecto) --top N --todos --estaciones --exacto --cifras N
terreno: por losa de cimentación, en la ELS característica: σ máxima y mínima (kN/m²), asiento máximo, despegue (el cálculo es lineal) y distorsión angular entre pilares; --losa para una
escaleras [id]: por planta que sube, sus franjas de 1 m (momento, cortante y reacción de cada apoyo, en ELU y por caso), lo que baja por el murete del rellano y lo que llega al terreno en el arranque, en kN/m
modos: masas por planta y modos de vibración (periodos, masa efectiva y forma); necesita "acciones": { "sismo": {} } en el modelo y no depende de las combinaciones
sismo: el sismo del programa por espectros de respuesta (NCSE-02): emplazamiento y espectro y, según X y según Y, cortante en la base, cortantes y fuerzas de planta, desplazamientos, θ de segundo orden y el contraste con el método simplificado; necesita "ine" (el municipio, de fem emplazamiento) o "ab" y "K", y "terreno" y "mu", en "acciones": { "sismo": {…} }; sus casos EX+e, EX-e, EY+e y EY-e entran en las combinaciones sísmicas (--situacion ELU-SIS) y en --caso
Salida: un objeto JSON. Códigos: 0 bien, 1 errores del modelo o del cálculo, 2 orden mal dada, 3 error interno.`;

// ─── Diagnósticos y números ─────────────────────────────────────────────────────────────────────

/**
 * Errores primero; como mucho MAX_POR_CODIGO de cada código y MAX_DIAGNOSTICOS en total. Del resto,
 * cuántos hay de cada código (un aviso repetido en cada estación de una banda dice lo mismo).
 */
export function listaDiagnosticos(ds: readonly Diagnostico[]): { diagnosticos: Diagnostico[]; omitidos?: Record<string, number> } {
  const orden = [...ds].sort((a, b) => (a.severidad === "error" ? 0 : 1) - (b.severidad === "error" ? 0 : 1));
  const lista: Diagnostico[] = [];
  const omitidos: Record<string, number> = {};
  const porCodigo = new Map<string, number>();
  for (const d of orden) {
    const n = porCodigo.get(d.codigo) ?? 0;
    porCodigo.set(d.codigo, n + 1);
    if (n < MAX_POR_CODIGO && lista.length < MAX_DIAGNOSTICOS) lista.push(d);
    else omitidos[d.codigo] = (omitidos[d.codigo] ?? 0) + 1;
  }
  return Object.keys(omitidos).length ? { diagnosticos: lista, omitidos } : { diagnosticos: lista };
}

/** JSON de la salida: arrays tipados como listas y, salvo con --exacto, los no enteros a `cifras` cifras significativas. */
export function textoSalida(json: unknown, cifras: number | null): string {
  return JSON.stringify(json, (_k, v: unknown) => {
    if (ArrayBuffer.isView(v) && !(v instanceof DataView)) v = Array.from(v as unknown as ArrayLike<number>);
    if (cifras !== null && Array.isArray(v)) return v.map((x) => (typeof x === "number" ? redondear(x, cifras) : x));
    if (cifras !== null && typeof v === "number") return redondear(v, cifras);
    return v;
  });
}

const redondear = (x: number, cifras: number) => (Number.isInteger(x) || !Number.isFinite(x) ? x : Number(x.toPrecision(cifras)));

const hayErrores = (ds: readonly Diagnostico[]) => ds.some((d) => d.severidad === "error");

// ─── Proyecto, compilación y resultados ────────────────────────────────────────────────────────

/**
 * Un proyecto leído: el del fichero (`proyecto`, el que se escribe) y el que se calcula (`calculo`:
 * fase ZT, con la cimentación en el cálculo si el proyecto la pide; si no, el mismo objeto).
 */
interface ProyectoLeido {
  ruta: string;
  proyecto: Proyecto;
  calculo: Proyecto;
  cimentacion: CimentacionModelo | null;
  /** Los avisos de la cimentación en el cálculo. */
  avisos: Diagnostico[];
}
type Leido = ProyectoLeido | Salida;

/** Fase ZT: el proyecto que se calcula, con la cimentación en el cálculo si la pide (o con otro balasto: `fem balastos`). */
function conCalculo(ruta: string, proyecto: Proyecto, balasto?: number | null): ProyectoLeido {
  const mc = modeloCalculo(proyecto, balasto);
  return { ruta, proyecto, calculo: mc.cimentacion ? { ...proyecto, modelo: mc.modelo } : proyecto, cimentacion: mc.cimentacion, avisos: mc.diagnosticos };
}

/** Los diagnósticos de la compilación del proyecto que se calcula, con los de la cimentación en el cálculo (sin los que no dicen nada). */
const diagnosticosCalculo = (l: ProyectoLeido, ds: readonly Diagnostico[]): Diagnostico[] => [...l.avisos, ...ds.filter((d) => !diagnosticoAjeno(d, l.cimentacion))];

/** Las consultas del cálculo, con la cimentación que lleva su modelo. */
const consultasDe = (l: ProyectoLeido, r: Calculado): Consultas => conCimentacion(new Consultas(l.calculo.modelo, r.compilacion, r.casos, l.calculo.opciones, r.modal), l.cimentacion);

function leer(orden: string, ruta: string | undefined): Leido {
  if (!ruta) return { codigo: CODIGO.uso, json: { orden, ok: false, diagnosticos: [{ codigo: "cli/sin-proyecto", severidad: "error", mensaje: `fem ${orden} necesita la ruta del proyecto.json.` }] } };
  const abs = resolve(ruta);
  if (!existsSync(abs) || !statSync(abs).isFile()) return { codigo: CODIGO.uso, json: { orden, ok: false, diagnosticos: [{ codigo: "cli/no-existe", severidad: "error", mensaje: `No existe el fichero ${abs}.` }] } };
  const r = leerProyecto(readFileSync(abs, "utf8"));
  if (!r.valido) {
    const roto = r.diagnosticos.some((d) => d.codigo === "proyecto/json");
    return { codigo: roto ? CODIGO.uso : CODIGO.errores, json: { orden, ok: false, ...listaDiagnosticos(r.diagnosticos) } };
  }
  return conCalculo(abs, r.proyecto);
}

const huellaMotor = (() => {
  let h: string | undefined;
  return () => (h ??= createHash("sha256").update(readFileSync(WASM)).digest("hex"));
})();

let nucleoListo = false;
async function nucleo(): Promise<void> {
  if (nucleoListo) return;
  await iniciarNucleo(readFileSync(WASM));
  nucleoListo = true;
}

/** Carpeta de resultados de una huella, junto al proyecto. */
export const carpetaResultados = (rutaProyecto: string, huella: string) => join(dirname(rutaProyecto), ".fem", huella);

const sha256 = (texto: string) => createHash("sha256").update(texto, "utf8").digest("hex");
const sha256Bytes = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const rel = (ruta: string) => relative(process.cwd(), ruta).split(sep).join("/");

interface Calculado {
  compilacion: Extract<ResultadoCompilacion, { valido: true }>;
  casos: ResultadoCaso[];
  /** VS2: los modos, si el proyecto lleva `acciones.sismo`. */
  modal?: ResultadoModal;
  cabecera: CabeceraResultados;
  reutilizados: boolean;
  tiempos: Record<string, number>;
}

/** Compila y calcula, o reutiliza los resultados guardados de la misma huella. */
async function calculado(orden: string, l: ProyectoLeido, recalcular: boolean, proteger?: ReadonlySet<string>): Promise<Calculado | Salida> {
  const { ruta, calculo: p } = l;
  const t0 = performance.now();
  const c0 = compilar(p.modelo, p.opciones);
  const c = { ...c0, diagnosticos: diagnosticosCalculo(l, c0.diagnosticos) } as typeof c0;
  const tCompilar = (performance.now() - t0) / 1000;
  if (!c.valido) return { codigo: CODIGO.errores, json: { orden, ok: false, huella: c.huella, ...listaDiagnosticos(c.diagnosticos) } };
  const carpeta = carpetaResultados(ruta, c.huella);
  const [fCab, fBin] = [join(carpeta, "resultados.json"), join(carpeta, "resultados.bin")];
  if (!recalcular && existsSync(fCab) && existsSync(fBin)) {
    try {
      const cabecera = JSON.parse(readFileSync(fCab, "utf8")) as CabeceraResultados & { motor?: string; sha256?: string };
      const bin = new Uint8Array(readFileSync(fBin));
      // Misma huella, mismo núcleo, los mismos bytes que se guardaron y el mismo modelo analítico (el
      // visor comprueba lo mismo, V1): si no, se recalcula
      const r = cabecera.huella === c.huella && cabecera.motor === huellaMotor() && cabecera.sha256 === sha256Bytes(bin) ? desempaquetarResultados(cabecera, bin, c.modelo) : null;
      if (r && "casos" in r) return { compilacion: c, casos: r.casos, ...(r.modal ? { modal: r.modal } : {}), cabecera, reutilizados: true, tiempos: { compilar: tCompilar } };
    } catch {
      // resultados rotos: se recalculan
    }
  }
  await nucleo();
  const t1 = performance.now();
  const r = calcular(c.modelo);
  const tCalcular = (performance.now() - t1) / 1000;
  const diags = traducirDiagnosticos(r.diagnosticos, c.modelo, c.mapeo);
  if (!r.valido) return { codigo: CODIGO.errores, json: { orden, ok: false, huella: c.huella, ...listaDiagnosticos([...c.diagnosticos, ...diags]) } };
  const { cabecera, bytes } = empaquetarResultados(c.huella, c.modelo, r.casos, r.estadisticas, diags, r.modal);
  guardar(carpeta, { ...cabecera, motor: huellaMotor(), sha256: sha256Bytes(bytes) }, bytes, proteger);
  return { compilacion: c, casos: r.casos, ...(r.modal ? { modal: r.modal } : {}), cabecera, reutilizados: false, tiempos: { compilar: tCompilar, calcular: tCalcular } };
}

/** `proteger`: carpetas que no se borran (`fem balastos`: las de sus variantes y la del proyecto). */
function guardar(carpeta: string, cabecera: object, bytes: Uint8Array, proteger?: ReadonlySet<string>): void {
  mkdirSync(carpeta, { recursive: true });
  const tmp = `${carpeta}.tmp-${process.pid}`;
  mkdirSync(tmp, { recursive: true });
  writeFileSync(join(tmp, "resultados.bin"), bytes);
  writeFileSync(join(tmp, "resultados.json"), JSON.stringify(cabecera));
  for (const f of ["resultados.bin", "resultados.json"]) renameSync(join(tmp, f), join(carpeta, f));
  rmSync(tmp, { recursive: true, force: true });
  // Sólo las más recientes: son derivadas y pesan
  const raiz = dirname(carpeta);
  const otras = readdirSync(raiz)
    .map((n) => join(raiz, n))
    .filter((d) => d !== carpeta && !proteger?.has(d) && statSync(d).isDirectory())
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  for (const d of otras.slice(RESULTADOS_CONSERVADOS - 1)) rmSync(d, { recursive: true, force: true });
}

// ─── Revisión ───────────────────────────────────────────────────────────────────────────────────

function revision(l: ProyectoLeido, r: Calculado): Revision {
  const q = consultasDe(l, r);
  // CO6: con las comprobaciones del armado del proyecto, si lo tiene (las de «fem comprobar»)
  const comprobaciones = comprobacionesInforme(q, l.proyecto.armado, l.proyecto.obra?.armado, obraZapatasDeObra(l.proyecto.obra));
  return revisar(l.calculo, r.compilacion, q, {
    motor: huellaMotor(),
    diagnosticos: [...r.compilacion.diagnosticos, ...r.cabecera.diagnosticos],
    equilibrio: r.cabecera.casos.map((c) => ({ id: c.id, ...c.equilibrio })),
    ...(comprobaciones ? { comprobaciones } : {}),
  });
}

// ─── Órdenes ────────────────────────────────────────────────────────────────────────────────────

function seleccionDe(a: Argumentos): Seleccion | { error: string } | null {
  const sel: Seleccion[] = [];
  if (a.banderas.has("casos")) sel.push({ tipo: "casos" });
  const sit = a.banderas.get("situacion");
  if (sit) {
    const s = sit.flatMap((x) => x.split(",")).map((x) => x.trim());
    const malas = s.filter((x) => !SITUACIONES.includes(x as Situacion));
    if (malas.length) return { error: `situación desconocida: ${malas.join(", ")} (${SITUACIONES.join(", ")})` };
    sel.push({ tipo: "situaciones", situaciones: s as Situacion[] });
  }
  const ex = [...(a.banderas.get("combinacion") ?? []), ...(a.banderas.get("caso") ?? [])];
  if (ex.length) sel.push({ tipo: "expresiones", expresiones: ex });
  if (sel.length > 1) return { error: "usa sólo una de --casos, --situacion y --combinacion/--caso" };
  return sel[0] ?? null;
}

export async function ejecutar(argv: readonly string[]): Promise<Salida> {
  const a = analizarArgumentos(argv);
  if ("error" in a) return { codigo: CODIGO.uso, json: { orden: argv[0] ?? "", ok: false, diagnosticos: [{ codigo: "cli/argumentos", severidad: "error", mensaje: a.error }] } };
  const { orden } = a;
  const mal = (mensaje: string): Salida => ({ codigo: CODIGO.uso, json: { orden, ok: false, diagnosticos: [{ codigo: "cli/argumentos", severidad: "error", mensaje }] } });
  switch (orden) {
    case "ayuda":
    case "--ayuda":
    case "-h":
    case "--help":
      return { codigo: CODIGO.bien, json: { orden: "ayuda", ok: true, ayuda: AYUDA } };
    case "esquema":
      return { codigo: CODIGO.bien, json: { orden, ok: true, version: VERSION_ESQUEMA, ruta: RUTA_ESQUEMA } };
    case "validar":
    case "compilar": {
      const l = leer(orden, a.posicionales[0]);
      if ("codigo" in l) return l;
      const c0 = compilar(l.calculo.modelo, l.calculo.opciones);
      const c = { ...c0, diagnosticos: diagnosticosCalculo(l, c0.diagnosticos) } as typeof c0;
      // A3: las comprobaciones de sensatez que no necesitan el cálculo, también si no compila
      const previa = sensatezPrevia(l.calculo.modelo, l.calculo.opciones).flatMap((x) => x.avisos).filter((d) => !diagnosticoAjeno(d, l.cimentacion));
      // AB: la armadura base, fuera del modelo (no impide compilar, pero es un error del fichero)
      const armado = comprobarArmado(l.proyecto.armado, l.proyecto.modelo);
      // DO: los materiales por defecto de la obra, también fuera del modelo
      const obra = [...comprobarObra(l.proyecto.obra, l.proyecto.modelo), ...comprobarPlanos(l.proyecto.planos)];
      const ok = c.valido && !hayErrores(c.diagnosticos) && !armado.length && !obra.length;
      const json: Record<string, unknown> = { orden, ok, huella: c.huella, ...listaDiagnosticos([...c.diagnosticos, ...armado, ...obra, ...previa]) };
      if (orden === "compilar" && c.valido) {
        const { tiempos, ...estadisticas } = c.estadisticas;
        json.estadisticas = { ...estadisticas, segundos: Object.values(tiempos).reduce((s, t) => s + t, 0) / 1000 };
        json.hipotesis = c.hipotesis;
        const salida = a.banderas.get("modelo")?.[0];
        if (salida) {
          writeFileSync(resolve(salida), JSON.stringify({ huella: c.huella, modelo: c.modelo, mapeo: c.mapeo }));
          json.modelo = resolve(salida);
        }
      }
      return { codigo: ok ? CODIGO.bien : CODIGO.errores, json };
    }
    case "calcular": {
      const l = leer(orden, a.posicionales[0]);
      if ("codigo" in l) return l;
      const r = await calculado(orden, l, a.banderas.has("recalcular"));
      if ("codigo" in r) return r;
      const est = r.cabecera.estadisticas;
      // VS3: con el espectro en el sismo de las acciones, sus casos y el cortante en la base (el detalle, con `fem consultar sismo`)
      const qc = consultasDe(l, r);
      const sismo = tieneEspectro(l.proyecto.modelo) && r.modal ? qc.sismo() : null;
      // SO: el coeficiente de estabilidad global de cada hipótesis horizontal (el detalle, con `fem consultar segundo-orden`)
      const so = qc.segundoOrden();
      const soValor = so.valido && so.valor.hipotesis.length ? so.valor : null;
      // IG: la imperfección geométrica global que lleva el cálculo (su θ y sus casos)
      const ig = qc.imperfeccion();
      return {
        codigo: sismo && !sismo.valido ? CODIGO.errores : CODIGO.bien,
        json: {
          orden,
          ok: !sismo || sismo.valido,
          huella: r.compilacion.huella,
          resultados: relative(process.cwd(), carpetaResultados(l.ruta, r.compilacion.huella)).split(sep).join("/"),
          reutilizados: r.reutilizados,
          casos: r.cabecera.casos.map((c) => ({ id: c.id, equilibrio: c.equilibrio })),
          // VS2: con el sismo en las acciones, los modos (el detalle, con `fem consultar modos`)
          ...(r.modal ? { modos: { numero: r.modal.modos.length, T1: r.modal.modos[0]?.periodo ?? null, masa: r.modal.masas.diafragmas, equilibrio: Math.max(0, ...r.modal.modos.flatMap((m) => [m.equilibrio.fuerzas, m.equilibrio.momentos])) } } : {}),
          ...(sismo?.valido ? { sismo: { casos: sismo.valor.casos, periodo: sismo.valor.direcciones.map((d) => d.dominante.periodo), cortanteBasal: sismo.valor.direcciones.map((d) => d.basal), coeficiente: sismo.valor.direcciones.map((d) => d.coeficiente) } } : {}),
          ...(ig ? { imperfeccion: { inclinacion: ig.inclinacion, fraccion: fraccionInclinacion(ig.inclinacion), origen: ig.origen, altura: ig.altura, alfaH: ig.alfaH, elementos: ig.elementos, alfaM: ig.alfaM, casos: ig.casos.map((c) => c.id) } } : {}),
          ...(soValor ? { segundoOrden: { amplificar: soValor.amplificar, multiplicador: soValor.multiplicador, maximos: soValor.maximos } } : {}),
          estadisticas: { nudos: est.nudos, ecuaciones: est.ecuaciones, barras: r.compilacion.estadisticas.barras, laminas: r.compilacion.estadisticas.laminas },
          segundos: r.tiempos,
          ...listaDiagnosticos([...r.compilacion.diagnosticos, ...r.cabecera.diagnosticos, ...(sismo?.diagnosticos ?? []), ...(soValor ? so.diagnosticos : [])]),
        },
      };
    }
    case "resumen": {
      const l = leer(orden, a.posicionales[0]);
      if ("codigo" in l) return l;
      const c = compilar(l.calculo.modelo, l.calculo.opciones);
      if (!c.valido) return { codigo: CODIGO.errores, json: { orden, ok: false, huella: c.huella, ...listaDiagnosticos(diagnosticosCalculo(l, c.diagnosticos)) } };
      const res = resumen(l.calculo, c);
      return { codigo: res.valido ? CODIGO.bien : CODIGO.errores, json: { orden, ok: res.valido, ...(res.valido ? { valor: res.valor } : {}), ...listaDiagnosticos(res.diagnosticos) } };
    }
    case "consultar": {
      const l = leer(orden, a.posicionales[0]);
      if ("codigo" in l) return l;
      const consulta = a.posicionales[1];
      if (!consulta || !CONSULTAS.includes(consulta as never)) return mal(`fem consultar necesita una consulta: ${CONSULTAS.join(", ")}.`);
      const seleccion = seleccionDe(a);
      if (seleccion && "error" in seleccion) return mal(seleccion.error);
      const top = a.banderas.get("top")?.[0];
      if (top !== undefined && !(Number.isInteger(Number(top)) && Number(top) > 0)) return mal("--top tiene que ser un entero positivo");
      const r = await calculado(orden, l, a.banderas.has("recalcular"));
      if ("codigo" in r) return r;
      const q = consultasDe(l, r);
      const opciones: OpcionesConsulta = {
        ...(a.banderas.get("planta") ? { planta: a.banderas.get("planta")![0]! } : {}),
        ...(a.banderas.get("tipo") ? { tipo: a.banderas.get("tipo")![0]! } : {}),
        ...(a.banderas.get("objeto") ? { objeto: a.banderas.get("objeto")![0]! } : {}),
        ...(a.banderas.get("losa") ? { losa: a.banderas.get("losa")![0]! } : {}),
        ...(top !== undefined ? { top: Number(top) } : {}),
        ...(a.banderas.has("todos") ? { todos: true } : {}),
        ...(a.banderas.has("estaciones") ? { estaciones: true } : {}),
        ...(a.banderas.get("armadura") ? { armadura: a.banderas.get("armadura")![0]! } : {}),
        ...(l.proyecto.armado ? { armado: l.proyecto.armado } : {}),
        id: a.posicionales[2],
        // Los casos de las consultas: con los del programa (el viento y el sismo), que el fichero no lleva
        combinaciones: (proposito: Proposito) => conjuntoCombinaciones(q, seleccion ?? seleccionPorDefecto(q.fisico.casos, proposito)),
      };
      const res = consultar(q, consulta as (typeof CONSULTAS)[number], opciones);
      return {
        codigo: res.valido ? CODIGO.bien : CODIGO.errores,
        json: { orden, consulta, ok: res.valido, huella: r.compilacion.huella, ...(res.valido ? { valor: res.valor } : {}), ...listaDiagnosticos(res.diagnosticos) },
      };
    }
    case "render": {
      const l = leer(orden, a.posicionales[0]);
      if ("codigo" in l) return l;
      const vistas = (a.banderas.get("vista") ?? ["modelo"]).flatMap((x) => x.split(",")).map((x) => x.trim()) as Vista[];
      const malas = vistas.filter((v) => !VISTAS.includes(v));
      if (malas.length) return mal(`vista desconocida: ${malas.join(", ")} (${VISTAS.join(", ")})`);
      const f = l.calculo.modelo;
      const plantas = (a.banderas.get("planta") ?? f.plantas.map((p) => p.id)).flatMap((x) => x.split(","));
      const sinPlanta = plantas.filter((p) => !f.plantas.some((x) => x.id === p));
      if (sinPlanta.length) return mal(`planta desconocida: ${sinPlanta.join(", ")} (${f.plantas.map((p) => p.id).join(", ")})`);
      const seleccion = seleccionDe(a);
      if (seleccion && "error" in seleccion) return mal(seleccion.error);
      const escalas = a.banderas.get("escala") ?? [];
      if (escalas.length > 1) return mal("--escala sólo una vez");
      const escala = escalaDeTexto(escalas[0] ?? "");
      if ("error" in escala) return mal(escala.error);
      const envolventes = a.banderas.get("envolvente") ?? [];
      if (envolventes.length > 1 || (envolventes[0] !== undefined && envolventes[0] !== "max" && envolventes[0] !== "min")) return mal("--envolvente: max o min, una vez");
      const envolvente = envolventes[0] as Envolvente | undefined;
      const casos = a.banderas.get("caso") ?? f.casos.map((c) => c.id);
      const c = compilar(f, l.calculo.opciones);
      const d = { nombre: l.proyecto.nombre, huella: c.huella };
      // Lo que necesita el cálculo, y sus combinaciones
      let rr: ResultadosRender | null = null;
      let diags: Diagnostico[] = diagnosticosCalculo(l, c.diagnosticos);
      const conjuntos = new Map<string, ConjuntoCombinaciones>();
      if (vistas.some(necesitaCalculo)) {
        const r = await calculado(orden, l, a.banderas.has("recalcular"));
        if ("codigo" in r) return r;
        const q = consultasDe(l, r);
        rr = new ResultadosRender(q, r.compilacion);
        diags = [...r.compilacion.diagnosticos, ...r.cabecera.diagnosticos];
        const res = resumen(l.calculo, r.compilacion);
        if (!res.valido) return { codigo: CODIGO.errores, json: { orden, ok: false, huella: c.huella, ...listaDiagnosticos(res.diagnosticos) } };
        for (const proposito of ["desplazamientos", "esfuerzos", "reacciones"] as const) {
          if (seleccion || proposito === "reacciones") {
            // Las reacciones, por defecto, en la ELS característica (UI-11; por casos si no llevan su acción)
            const x = conjuntoCombinaciones(q, seleccion ?? seleccionPorDefecto(q.fisico.casos, "reacciones"));
            if (!x.valido) return { codigo: CODIGO.errores, json: { orden, ok: false, huella: c.huella, ...listaDiagnosticos(x.diagnosticos) } };
            conjuntos.set(proposito, x.valor);
          } else conjuntos.set(proposito, conjuntoPorDefecto(q, res.valor, proposito));
        }
      }
      const previa = sensatezPrevia(f, l.calculo.opciones).flatMap((x) => x.avisos).filter((d) => !diagnosticoAjeno(d, l.cimentacion));
      const carpeta = join(carpetaResultados(l.ruta, c.huella), "render");
      mkdirSync(carpeta, { recursive: true });
      const figuras: Record<string, unknown>[] = [];
      // MU2: cada muro desarrollado es una figura por muro, no por planta (todos, o los de --muro)
      const muros = (a.banderas.get("muro") ?? (f.muros ?? []).map((w) => w.id)).flatMap((x) => x.split(","));
      const sinMuro = muros.filter((m) => !(f.muros ?? []).some((w) => w.id === m));
      if (sinMuro.length) return mal(`muro desconocido: ${sinMuro.join(", ")} (${(f.muros ?? []).map((w) => w.id).join(", ") || "el modelo no tiene muros"})`);
      const porMuro = vistas.filter((v) => v.startsWith("muro-"));
      const pares: [string, Vista][] = [...plantas.flatMap((p) => vistas.filter((v) => !v.startsWith("muro-")).map((v): [string, Vista] => [p, v])), ...muros.flatMap((m) => porMuro.map((v): [string, Vista] => [m, v]))];
      for (const [planta, vista] of pares) {
          const escenas: [Escena, string | undefined][] = [];
          if (vista === "modelo") escenas.push([vistaModelo(f, planta, d), undefined]);
          else if (vista === "cargas") for (const caso of casos) escenas.push([vistaCargas(f, planta, caso, d), caso]);
          else if (vista === "diagnosticos") escenas.push([vistaDiagnosticos(f, planta, [...diags, ...previa], d), undefined]);
          else if (vista === "malla") escenas.push([vistaMalla(rr!, planta, d), undefined]);
          else if (esfuerzoDeVista(vista)) escenas.push([vistaDiagramas(rr!, planta, esfuerzoDeVista(vista)!, conjuntos.get("esfuerzos")!, d), undefined]);
          else if (vista === "pilares-n") escenas.push([vistaAxiles(rr!, planta, conjuntos.get("esfuerzos")!, d), undefined]);
          else if (vista === "reacciones") escenas.push([vistaReacciones(rr!, planta, conjuntos.get("reacciones")!, d), undefined]);
          else if (vista === "bandas") escenas.push([vistaBandas(rr!, planta, conjuntos.get("esfuerzos")!, d), undefined]);
          else if (vista.startsWith("muros-")) escenas.push([vistaMurosPlanta(rr!.q, planta, vista.slice("muros-".length) as MagnitudMuro, conjuntos.get("esfuerzos")!, d, escala ? { escala } : {}), undefined]);
          else if (vista.startsWith("muro-")) escenas.push([vistaMuro(rr!.q, planta, vista.slice("muro-".length) as MagnitudMuro, conjuntos.get("esfuerzos")!, d, escala ? { escala } : {}), undefined]);
          else if (vista.startsWith("armado-")) escenas.push([vistaArmado(rr!, planta, vista.slice("armado-".length) as Armadura, conjuntos.get("esfuerzos")!, d, { ...(escala ? { escala } : {}), ...(l.proyecto.armado ? { armado: l.proyecto.armado } : {}) }), undefined]);
          else escenas.push([vistaCampo(rr!, planta, vista as Campo, conjuntos.get(propositoDe(vista))!, d, escala, envolvente), undefined]);
          for (const [e, caso] of escenas) {
            const s = escenaASvg(e);
            const base = join(carpeta, nombreFigura(planta, vista, caso));
            writeFileSync(`${base}.svg`, s.svg);
            writeFileSync(`${base}.png`, await svgAPng(s.svg));
            const comb = e.extremos.find((x) => x.comb)?.comb;
            figuras.push({
              ...(vista.startsWith("muro-") ? { muro: planta } : { planta }),
              vista,
              ...(caso ? { caso } : {}),
              png: `${basename(base)}.png`,
              svg: `${basename(base)}.svg`,
              ancho: s.encuadre.ancho,
              alto: s.encuadre.alto,
              pxPorM: s.encuadre.escala,
              ...(e.mapa ? { escala: { limites: e.mapa.limites, ...(e.mapa.fueraAbajo ? { fueraAbajo: true } : {}), ...(e.mapa.fueraArriba ? { fueraArriba: true } : {}), ...(e.mapa.picos ? { picos: true } : {}), ...(e.mapa.nulo ? { nulo: true } : {}), ...(e.mapa.sinPicos ? { sinPicos: e.mapa.sinPicos.map((x) => Number(x.toPrecision(6))) } : {}) } } : {}),
              ...(necesitaCalculo(vista) && vista !== "malla" ? { combinaciones: conjuntos.get(propositoDe(vista))!.descripcion } : {}),
              ...(comb && (CAMPOS as readonly string[]).includes(vista) ? { combinacion: comb } : {}),
              extremos: e.extremos.slice(0, TOP_POR_DEFECTO).map((x) => ({ que: x.que, valor: x.valor, unidad: x.unidad, ...(x.objeto ? { objeto: x.objeto } : {}), ...(x.punto ? { punto: x.punto } : {}), ...(x.comb ? { comb: x.comb } : {}) })),
              ...(e.extremos.length > TOP_POR_DEFECTO ? { extremosOmitidos: e.extremos.length - TOP_POR_DEFECTO } : {}),
              ...(s.omitidos ? { rotulosOmitidos: s.omitidos } : {}),
            });
          }
        }
      return {
        codigo: CODIGO.bien,
        json: { orden, ok: true, huella: c.huella, valido: c.valido, carpeta: rel(carpeta), figuras, ...listaDiagnosticos(vistas.includes("diagnosticos") ? [] : diags.filter((x) => x.severidad === "error")) },
      };
    }
    case "revisar": {
      const l = leer(orden, a.posicionales[0]);
      if ("codigo" in l) return l;
      const r = await calculado(orden, l, a.banderas.has("recalcular"));
      if ("codigo" in r) return r;
      const rev = revision(l, r);
      const carpeta = carpetaResultados(l.ruta, r.compilacion.huella);
      mkdirSync(carpeta, { recursive: true });
      writeFileSync(join(carpeta, "informe.md"), rev.markdown);
      writeFileSync(join(carpeta, "informe.html"), rev.html);
      const sha = sha256(rev.markdown);
      return {
        codigo: CODIGO.bien,
        json: {
          orden,
          ok: true,
          huella: r.compilacion.huella,
          informe: { markdown: rel(join(carpeta, "informe.md")), html: rel(join(carpeta, "informe.html")), sha256: sha },
          avisos: rev.avisos.length,
          comprobaciones: rev.comprobaciones.map((c) => ({ codigo: c.codigo, estado: c.estado, avisos: c.avisos.length, ...(c.peor ? { peor: c.peor } : {}) })),
          ...listaDiagnosticos([...rev.avisos, ...r.compilacion.diagnosticos, ...r.cabecera.diagnosticos]),
        },
      };
    }
    case "planos": {
      const l = leer(orden, a.posicionales[0]);
      if ("codigo" in l) return l;
      const errores = comprobarPlanos(l.proyecto.planos);
      const suyo = a.banderas.get("cajetin")?.[0];
      let propio: ReturnType<typeof leerCajetin> | null = null;
      if (suyo !== undefined) {
        try {
          propio = leerCajetin(new Uint8Array(readFileSync(resolve(suyo))));
        } catch (e) {
          return { codigo: CODIGO.errores, json: { orden, ok: false, ...listaDiagnosticos([{ codigo: "planos/cajetin", severidad: "error", mensaje: `El cajetín «${suyo}» no se puede usar: ${e instanceof Error ? e.message : String(e)}` }]) } };
        }
      }
      if (errores.length) return { codigo: CODIGO.errores, json: { orden, ok: false, ...listaDiagnosticos(errores) } };
      const [formato, escala] = [a.banderas.get("formato")?.[0]?.toUpperCase(), a.banderas.get("escala")?.[0]];
      if (formato !== undefined && !(formato in FORMATOS)) return mal(`--formato es ${Object.keys(FORMATOS).join(", ")}, no «${formato}».`);
      if (escala !== undefined && !(ESCALAS as readonly number[]).includes(Number(escala))) return mal(`--escala de los planos es ${ESCALAS.join(", ")} (1:…), no «${escala}».`);
      const plantas = a.banderas.get("planta") ?? [];
      const falta = plantas.find((x) => !l.proyecto.modelo.plantas.some((y) => y.id === x));
      if (falta !== undefined) return mal(`No hay ninguna planta «${falta}» (plantas: ${l.proyecto.modelo.plantas.map((x) => x.id).join(", ")}).`);
      // Lo que falta por calcular o por comprobar no impide dibujar: la lámina sale como borrador
      const r = await calculado(orden, l, a.banderas.has("recalcular"));
      const consultas = "codigo" in r ? undefined : consultasDe(l, r);
      const comprobado = !consultas ? ("sin-resultados" as const) : comprobacionesInforme(consultas, l.proyecto.armado, l.proyecto.obra?.armado, obraZapatasDeObra(l.proyecto.obra));
      const planos = { ...l.proyecto.planos, ...(formato ? { formato: formato as keyof typeof FORMATOS } : {}), ...(escala ? { escala: Number(escala) as 50 | 100 | 200 } : {}), ...(a.banderas.has("despiece") ? { despiece: true } : {}) };
      const j = juegoPlanos({ ...l.proyecto, planos }, { borrador: motivosBorrador(l.proyecto.modelo, l.proyecto.armado, comprobado), ...(consultas ? { consultas } : {}), ...(propio ? { cajetin: propio.cajetin } : {}) });
      const laminas = plantas.length ? j.laminas.filter((x) => (x.plantas ?? [x.planta]).some((y) => y !== undefined && plantas.includes(y))) : j.laminas;
      if (!laminas.length) return { codigo: CODIGO.errores, json: { orden, ok: false, ...listaDiagnosticos([{ codigo: "planos/sin-laminas", severidad: "error", mensaje: "No hay nada que dibujar: ninguna de esas plantas tiene piezas." }]) } };
      const carpeta = a.banderas.get("salida")?.[0] ? resolve(a.banderas.get("salida")![0]!) : join(dirname(l.ruta), "planos");
      mkdirSync(carpeta, { recursive: true });
      const nombre = `${basename(l.ruta).replace(/\.json$/i, "")}-planos`;
      const { regularTtf, negritaTtf } = await import("../src/planos/fuentes/arimoTtf.ts");
      const ficheros = { dxf: join(carpeta, `${nombre}.dxf`), pdf: join(carpeta, `${nombre}.pdf`) };
      // Un DXF se retoca a mano: el de antes no se pierde
      for (const f of Object.values(ficheros)) if (existsSync(f)) renameSync(f, `${f}.bak`);
      writeFileSync(ficheros.dxf, dxfLaminas(laminas, planos.plumas ? { plumas: planos.plumas } : {}));
      writeFileSync(ficheros.pdf, pdfLaminas(laminas, { regularTtf, negritaTtf }, l.proyecto.nombre ?? ""));
      return {
        codigo: CODIGO.bien,
        json: {
          orden,
          ok: true,
          ficheros: { dxf: rel(ficheros.dxf), pdf: rel(ficheros.pdf) },
          formato: j.formato,
          escala: `1:${j.escala}`,
          laminas: laminas.map((x) => ({ numero: x.numero, titulo: x.titulo, ...(x.borrador.length ? { borrador: x.borrador } : {}), ...(x.avisos.length ? { avisos: x.avisos } : {}) })),
          ...(j.avisos.length ? { avisos: j.avisos } : {}),
          ...(j.quitadas.length ? { quitadas: j.quitadas } : {}),
          // Los ejes de los que hay alzado, con su motivo, y los demás, que se pueden añadir
          alzados: {
            puestos: j.alzados.filter((x) => x.puesto).map(({ id, nombre, motivo, lamina }) => ({ id, nombre, ...(motivo ? { motivo } : {}), ...(lamina ? { lamina: lamina.numero } : {}) })),
            otros: j.alzados.filter((x) => !x.puesto).map(({ id }) => id),
          },
          // Los que van, con las piezas por las que tocan, y los que se pueden añadir
          detalles: {
            puestos: j.detalles.filter((x) => x.puesto).map(({ id, nombre, motivo, lamina }) => ({ id, nombre, ...(motivo ? { motivo } : {}), ...(lamina ? { lamina: lamina.numero } : {}) })),
            otros: j.detalles.filter((x) => !x.puesto).map(({ id, nombre }) => ({ id, nombre })),
          },
          ...(propio ? { cajetin: { bloque: propio.cajetin.nombre, ...(propio.avisos.length ? { avisos: propio.avisos } : {}) } } : {}),
          ...("codigo" in r ? { diagnosticos: r.json.diagnosticos } : {}),
        },
      };
    }
    case "importar-dxf":
      return importarDxfOrden(a, mal);
    case "perfil": {
      // AE: un perfil de acero del catálogo, como sección del modelo. No lleva proyecto.
      const consulta = a.posicionales.join(" ").trim();
      if (!consulta) return mal("fem perfil necesita un perfil («HEB 200», «SHS 100x5») o una serie (IPE, HEA, HEB, IPN, UPN, 2UPN, SHS, RHS, CHS, L).");
      const top = a.banderas.get("top")?.[0];
      const limite = top === undefined ? 30 : Number(top);
      if (!(Number.isInteger(limite) && limite >= 1)) return mal(`--top: «${top}» no es un número entero mayor que cero.`);
      const material = a.banderas.get("material")?.[0] ?? "S275";
      const hallados = buscarPerfiles(consulta);
      const diagnosticos = hallados.length ? [] : [{ codigo: "perfil/no-encontrado", severidad: "error", mensaje: `«${consulta}» no es un perfil ni una serie del catálogo (${SERIES_ACERO.join(", ")}). No se dan sus valores de memoria: con otro perfil, una sección «general» con las propiedades que dé el ingeniero.` }];
      return {
        codigo: hallados.length ? CODIGO.bien : CODIGO.errores,
        json: {
          orden,
          ok: hallados.length > 0,
          total: hallados.length,
          // h, b, tf y tw en mm; A en cm²; Iy, Iz e It en cm⁴
          perfiles: hallados.slice(0, limite).map((e) => ({ nombre: e.nombre, serie: e.serie, seccion: seccionDeEntrada(e, material) })),
          ...(hallados.length > limite ? { sinListar: hallados.length - limite } : {}),
          diagnosticos,
        },
      };
    }
    case "emplazamiento": {
      // VS4: el municipio de la obra, para el sismo (ine, ab y K) y el viento (zona eólica). No lleva proyecto.
      const consulta = a.posicionales.join(" ").trim();
      if (!consulta) return mal("fem emplazamiento necesita el nombre del municipio (o parte) o su código INE de 5 cifras.");
      const top = a.banderas.get("top")?.[0];
      const limite = top === undefined ? LIMITE_EMPLAZAMIENTO : Number(top);
      if (!(Number.isInteger(limite) && limite >= 1)) return mal(`--top: «${top}» no es un número entero mayor que cero.`);
      const { noEncontrado, ...e } = emplazamiento(consulta, limite);
      // Sin municipios no se da nada por bueno: no estar en el Anejo 1 no es estar exento
      const diagnosticos = noEncontrado ? [{ codigo: "emplazamiento/no-encontrado", severidad: "error", mensaje: `«${consulta}»: ${noEncontrado[0]!.toLowerCase()}${noEncontrado.slice(1)}` }] : [];
      return { codigo: noEncontrado ? CODIGO.errores : CODIGO.bien, json: { orden, ok: !noEncontrado, ...e, diagnosticos } };
    }
    case "alinear":
      return alinearOrden(a, mal);
    case "faldones":
      return faldonesOrden(a);
    case "fachadas":
      return fachadasOrden(a);
    case "vigas-borde":
      return vigasBordeOrden(a, mal);
    case "comprobar":
    case "armar":
      return comprobarOrden(a, mal, orden === "armar");
    case "justificar":
      return justificarOrden(a, mal);
    case "balastos":
      return balastosOrden(a, mal);
    case "seleccion": {
      const l = leer(orden, a.posicionales[0]);
      if ("codigo" in l) return l;
      const f = join(dirname(l.ruta), ".fem", FICHERO_APP);
      const nada = (mensaje: string): Salida => ({ codigo: CODIGO.errores, json: { orden, ok: false, diagnosticos: [{ codigo: "seleccion/sin-app", severidad: "error", mensaje }] } });
      if (!existsSync(f)) return nada("La app no ha dejado lo que tiene elegido junto a este proyecto. Tiene que tenerlo abierto desde su carpeta (o con fem visor), no en «Mis proyectos» del navegador: allí, «Pasar a una carpeta».");
      const e = leerEstadoApp(readFileSync(f, "utf8"));
      if (!e) return nada(`${rel(f)} no es un estado de la app.`);
      if (e.proyecto !== basename(l.ruta)) return nada(`La app tiene abierto ${e.proyecto}, no ${basename(l.ruta)}.`);
      // ZT: la huella del modelo que se calcula, la que publica la app
      const s = seleccionApp(e, l.proyecto, huellaSinCompilar(l.calculo.modelo, l.calculo.opciones), new Date());
      const { avisos, ...valor } = s;
      return { codigo: CODIGO.bien, json: { orden, ok: true, valor, diagnosticos: avisos.map((m) => ({ codigo: "seleccion/aviso", severidad: "aviso", mensaje: m })) } };
    }
    default:
      return mal(`orden desconocida «${orden}». ${AYUDA}`);
  }
}

/** `fem importar-dxf` (MA6, `docs/fem3d/modelado.md` §2.6). */
function importarDxfOrden(a: Argumentos, mal: (m: string) => Salida): Salida {
  const orden = "importar-dxf";
  const ruta = a.posicionales[0];
  if (!ruta) return mal("fem importar-dxf necesita la ruta del plano (.dxf o .dwg).");
  const abs = resolve(ruta);
  if (!existsSync(abs) || !statSync(abs).isFile()) return { codigo: CODIGO.uso, json: { orden, ok: false, diagnosticos: [{ codigo: "cli/no-existe", severidad: "error", mensaje: `No existe el fichero ${abs}.` }] } };
  const b = (n: string) => a.banderas.get(n);
  const uno = (n: string) => b(n)?.[b(n)!.length - 1];
  const capas = (n: string) => b(n)?.flatMap((x) => x.split(",")).map((x) => x.trim()).filter(Boolean);
  const plantas: { id: string; cota: number }[] = [];
  for (const x of (b("planta") ?? []).flatMap((y) => y.split(","))) {
    const m = /^\s*([^:\s]+)\s*:\s*(-?\d+(?:[.,]\d+)?)\s*$/.exec(x);
    if (!m) return mal(`--planta: «${x}» no es id:cota («N1:3.40»).`);
    plantas.push({ id: m[1]!, cota: Number(m[2]!.replace(",", ".")) });
  }
  const numero = (n: string): number | undefined | null => {
    const v = uno(n);
    if (v === undefined) return undefined;
    const x = Number(v.replace(",", "."));
    return Number.isFinite(x) && x > 0 ? x : null;
  };
  const espesor = numero("espesor");
  const ladoMaximo = numero("lado-maximo");
  if (espesor === null) return mal("--espesor tiene que ser un número positivo, en m.");
  if (ladoMaximo === null) return mal("--lado-maximo tiene que ser un número positivo, en m.");
  const unidades = uno("unidades");
  if (unidades !== undefined && !["m", "cm", "mm", "in", "ft"].includes(unidades)) return mal("--unidades: m, cm, mm, in o ft.");
  const salida = uno("salida") ? resolve(uno("salida")!) : null;
  if (salida && existsSync(salida)) return { codigo: CODIGO.uso, json: { orden, ok: false, diagnosticos: [{ codigo: "cli/ya-existe", severidad: "error", mensaje: `Ya existe ${salida}: importar-dxf no escribe encima de un proyecto. Elija otro nombre o bórrelo antes.` }] } };
  if (salida && !existsSync(dirname(salida))) return { codigo: CODIGO.uso, json: { orden, ok: false, diagnosticos: [{ codigo: "cli/no-existe", severidad: "error", mensaje: `No existe la carpeta ${dirname(salida)}.` }] } };
  const bytes = new Uint8Array(readFileSync(abs));
  let dxf: ReturnType<typeof leerDxf>;
  try {
    // Un DWG (R14 a 2018, fase DW) da el mismo Dxf que su DXF
    dxf = esDwg(bytes) ? leerDwg(bytes) : leerDxf(bytes);
  } catch (e) {
    if (e instanceof ErrorDxf) return { codigo: CODIGO.uso, json: { orden, ok: false, diagnosticos: [{ codigo: "dxf/no-se-lee", severidad: "error", mensaje: `No se puede leer ${basename(abs)} como ${esDwg(bytes) ? "DWG" : "DXF"}: ${e.message}` }] } };
    throw e;
  }
  const d = aplanarDxf(dxf);
  // La plantilla, si el DXF está junto al proyecto (la app lo busca ahí)
  const junto = salida !== null && dirname(salida) === dirname(abs);
  const o: OpcionesImportar = {
    ...(capas("capa-pilares") ? { capasPilares: capas("capa-pilares")! } : {}),
    ...(capas("capa-losas") ? { capasLosas: capas("capa-losas")! } : {}),
    ...(capas("capa-ejes") ? { capasEjes: capas("capa-ejes")! } : {}),
    ...(unidades ? { unidades: unidades as OpcionesImportar["unidades"] & string } : {}),
    ...(plantas.length ? { plantas } : {}),
    ...(uno("planta-losas") ? { plantaLosas: uno("planta-losas")! } : {}),
    ...(uno("material") ? { material: uno("material")! } : {}),
    ...(espesor ? { espesor } : {}),
    ...(ladoMaximo ? { ladoMaximo } : {}),
    nombre: uno("nombre") ?? basename(salida ?? abs).replace(/\.(json|dxf|dwg)$/i, ""),
    ...(junto ? { plantilla: { fichero: basename(abs), sha256: sha256Bytes(bytes) } } : {}),
  };
  const r = importarDxf(dxf, d, o);
  if (!r.ok) return { codigo: CODIGO.errores, json: { orden, ok: false, ...(r.informe ? { capas: r.informe.capas, propuesta: r.informe.propuesta } : {}), diagnosticos: r.errores.map((m) => ({ codigo: "importar/dato", severidad: "error", mensaje: m })) } };
  const { capas: listaCapas, ...informe } = r.informe;
  if (salida && !junto) informe.avisos.push(`El DXF no está en la carpeta del proyecto: no va como plantilla. Para verlo detrás en la app, cópielo junto a ${basename(salida)} y añádalo desde «Plantilla DXF».`);
  const c = compilar(r.proyecto.modelo, r.proyecto.opciones);
  const json: Record<string, unknown> = { orden, ok: true, ...informe, capas: listaCapas.filter((x) => x.segmentos || x.textos) };
  if (salida) {
    writeFileSync(salida, serializar(r.proyecto), "utf8");
    json.proyecto = rel(salida);
  } else json.escrito = false;
  Object.assign(json, { valido: c.valido, ...listaDiagnosticos(c.diagnosticos.filter((x) => x.severidad === "error")) });
  return { codigo: CODIGO.bien, json };
}

/**
 * `fem alinear` (MA5, `docs/fem3d/modelado.md` §2.5 y §7): sólo propone (MA-e); con `--escribir`,
 * aplica la propuesta como el editor (`aplicar`), deja el fichero de antes en `.bak` y escribe el
 * proyecto en el formato canónico.
 */
function alinearOrden(a: Argumentos, mal: (m: string) => Salida): Salida {
  const orden = "alinear";
  const l = leer(orden, a.posicionales[0]);
  if ("codigo" in l) return l;
  const t = a.banderas.get("tolerancia")?.at(-1);
  let tol = TOLERANCIA_ALINEAR;
  if (t !== undefined) {
    const x = Number(t.replace(",", "."));
    if (!Number.isFinite(x) || x <= 0 || x > 0.2) return mal("--tolerancia tiene que ser un número positivo, en m (por defecto 0.03; como mucho 0.2).");
    tol = x;
  }
  const p = proponerAlinear(l.proyecto.modelo, tol);
  const ruta = (r: readonly (string | number)[]) => (r[0] === "x" && r.length === 1 ? "" : r.join("."));
  const json: Record<string, unknown> = {
    orden,
    ok: true,
    tolerancia: tol,
    ...(p.direccion ? { direccion: p.direccion } : {}),
    grupos: p.grupos.map((g) => ({ ...g, aviso: textoGrupo(g, p.direccion) })),
    movimientos: p.movimientos.map((x) => ({ id: x.id, coleccion: x.coleccion, ...(ruta(x.ruta) ? { punto: ruta(x.ruta) } : {}), de: x.de, a: x.a })),
    ...(p.avisos.length ? { avisos: p.avisos } : {}),
    quedan: p.quedan,
  };
  if (!a.banderas.has("escribir") || !p.operacion) {
    json.escrito = false;
    return { codigo: CODIGO.bien, json };
  }
  const r = aplicar(l.proyecto, p.operacion);
  if (!r.ok) return { codigo: CODIGO.errores, json: { ...json, ok: false, escrito: false, ...listaDiagnosticos(r.errores) } };
  writeFileSync(`${l.ruta}.bak`, readFileSync(l.ruta));
  writeFileSync(l.ruta, serializar(r.proyecto), "utf8");
  // La huella del modelo que se calcula (ZT: con la cimentación en el cálculo, si la pide), como `validar`
  const lc = conCalculo(l.ruta, r.proyecto);
  const c0 = compilar(lc.calculo.modelo, lc.calculo.opciones);
  const c = { ...c0, diagnosticos: diagnosticosCalculo(lc, c0.diagnosticos) } as typeof c0;
  Object.assign(json, { escrito: true, proyecto: rel(l.ruta), copia: rel(`${l.ruta}.bak`), huella: c.huella, valido: c.valido, ...listaDiagnosticos(c.diagnosticos.filter((x) => x.severidad === "error")) });
  return { codigo: CODIGO.bien, json };
}

/**
 * `fem comprobar` y `fem armar` (CO1 a CO5, `docs/fem3d/comprobaciones.md` §4.6): los pilares, las
 * vigas, las losas (macizas y reticulares), su punzonamiento junto a los pilares y las zapatas de los
 * pilares, con el armado del proyecto o con el que se propone de las tablas. `armar` sólo propone; con
 * `--escribir`, guarda lo propuesto en `armado.pilares`, `armado.vigas`, `armado.viguetas`, `armado.chapas`, `armado.forjados`,
 * `armado.punzonamiento` y `armado.zapatas` (fuera de la huella: no recalcula, salvo las medidas de
 * las zapatas con la cimentación en el cálculo, fase ZT), deja el fichero de
 * antes en `.bak` y escribe el formato canónico.
 *
 * El punzonamiento (CO4) va con el armado de las losas: el del proyecto o, al armar, el que se acaba
 * de proponer. Con un pilar dado, además de sus tramos, su punzonamiento y su zapata (CO5).
 */
/** Un desarrollo, en renglones: «MRd = Fc·(d − zc) = 185,8·… = 80,48 kN·m (CE Anejo 19 §6.1)». */
function pasosEnTexto(j: Justificacion): string[] {
  const r: string[] = [];
  if (j.solicitacion) {
    const s = j.solicitacion;
    r.push(`De dónde sale (${s.comb}, ${s.donde}): ${s.columnas.map((c, i) => `${c.nombre} = ${Number(s.suma[i]!.toPrecision(6))}${s.amplitud ? ` ± ${Number(s.amplitud[i]!.toPrecision(6))}` : ""} ${c.unidad}`).join(", ")}`);
    for (const h of s.hipotesis) r.push(`  ${h.caso} × ${Number(h.factor.toPrecision(4))}${h.segundoOrden !== undefined ? ` × ${Number(h.segundoOrden.toPrecision(4))}` : ""}: ${h.productos.map((p) => Number(p.toPrecision(6))).join(", ")}`);
  }
  for (const b of j.bloques) {
    r.push(`${b.titulo}:`);
    for (const p of b.pasos) r.push(`  ${sinMarcas([p.simbolo, p.formula, p.sustitucion, `${p.valor}${p.unidad ? ` ${p.unidad}` : ""}`].filter(Boolean).join(" = "))}${p.articulo ? ` (${p.articulo})` : ""}${p.que ? ` · ${sinMarcas(p.que)}` : ""}`);
  }
  if (j.limita) r.push(`Limita ${j.limita}.`);
  if (j.sinDesarrollo) r.push("Sin desarrollo paso a paso.");
  return r;
}

/** `fem justificar` (JU6, `docs/fem3d/justificacion.md` §11): la hoja en PDF de unas piezas. */
async function justificarOrden(a: Argumentos, mal: (m: string) => Salida): Promise<Salida> {
  const orden = "justificar";
  const l = leer(orden, a.posicionales[0]);
  if ("codigo" in l) return l;
  const ids = a.posicionales.slice(1);
  if (!ids.length) return mal("fem justificar necesita al menos una pieza (un pilar, una viga, una losa, un muro…).");
  const tipo = a.banderas.get("tipo")?.[0];
  if (tipo !== undefined && !(TIPOS_COMPROBACION as readonly string[]).includes(tipo)) return mal(`--tipo tiene que ser ${TIPOS_COMPROBACION.join(", ")}`);
  const errores = [...comprobarArmado(l.proyecto.armado, l.proyecto.modelo), ...comprobarObra(l.proyecto.obra, l.proyecto.modelo)].filter((d) => d.severidad === "error");
  if (errores.length) return { codigo: CODIGO.errores, json: { orden, ok: false, ...listaDiagnosticos(errores) } };
  const r = await calculado(orden, l, a.banderas.has("recalcular"));
  if ("codigo" in r) return r;
  const suelta: ComprobacionSuelta = { q: consultasDe(l, r), datosArmado: l.proyecto.obra?.armado, obraZapatas: obraZapatasDeObra(l.proyecto.obra) };
  // Los tipos en los que puede salir cada pieza: comprobar uno son todas sus piezas
  const m = l.proyecto.modelo;
  const hay = (xs: readonly { id: string }[] | undefined, id: string) => (xs ?? []).some((x) => x.id === id);
  const tiposDe = (pieza: string): readonly TipoComprobacion[] => {
    const id = pieza.split("/")[0]!;
    if (hay(m.pilares, id)) return ["pilares", "punzonamiento", "zapatas", "encepados"];
    if (hay(m.vigas, id) || hay(m.barras, id) || hay(m.panos, id)) return ["vigas"];
    if (hay(m.losas, id)) return ["losas"];
    if (hay(m.muros, id)) return ["muros", "punzonamiento", "zapatas", "encepados"];
    if (hay(m.escaleras, id)) return ["escaleras"];
    return ["zapatas", "encepados", "punzonamiento"];
  };
  const tipos = TIPOS_COMPROBACION.filter((t) => (tipo === undefined || t === tipo) && ids.some((id) => tiposDe(id).includes(t)));
  const piezas: PiezaHoja[] = [];
  const vistas = new Set<string>();
  const diagnosticos: Diagnostico[] = [];
  for (const t of tipos) {
    const x = alDia(suelta, t, l.proyecto.armado);
    if (!x.valido) return { codigo: CODIGO.errores, json: { orden, ok: false, huella: r.compilacion.huella, ...listaDiagnosticos(x.diagnosticos) } };
    for (const f of x.valor.fichas) {
      const suyas = ids.filter((id) => f.pieza === id || f.clave === id || f.clave.split(/[/:]/).includes(id));
      if (!suyas.length) continue;
      for (const id of suyas) vistas.add(id);
      if (f.filas.length) piezas.push({ tipo: t, clave: f.clave });
      else if (f.origen === "sin-armado") diagnosticos.push({ codigo: "justificar/sin-armado", severidad: "aviso", mensaje: `${f.pieza} · ${f.parte} no tiene armado: no hay nada que justificar (en ${t}).`, ids: [f.pieza] });
    }
  }
  const ajenas = ids.filter((id) => !vistas.has(id));
  if (ajenas.length) return { codigo: CODIGO.errores, json: { orden, ok: false, huella: r.compilacion.huella, ...listaDiagnosticos([{ codigo: "consulta/no-existe", severidad: "error", mensaje: `No hay ninguna comprobación de ${ajenas.map((x) => `«${x}»`).join(", ")}${tipo ? ` en ${tipo}` : ""}.`, ids: ajenas }]) } };
  if (!piezas.length) return { codigo: CODIGO.errores, json: { orden, ok: false, huella: r.compilacion.huella, ...listaDiagnosticos(diagnosticos.map((d) => ({ ...d, severidad: "error" as const }))) } };
  const g = pasosHojas(suelta, piezas, a.banderas.has("todas") ? "todas" : "mandan", l.proyecto.armado);
  let x = g.next();
  while (!x.done) x = g.next();
  const { hojas } = x.value;
  diagnosticos.push(...x.value.diagnosticos);
  const pdf = pdfHojas(hojas, await letrasHojas(), { ...(l.proyecto.nombre ? { obra: l.proyecto.nombre } : {}), huella: r.compilacion.huella });
  const limpio = (t: string) => t.replace(/[^\p{L}\p{N}.,_-]+/gu, "-");
  const fichero = a.banderas.get("salida")?.[0] ? resolve(a.banderas.get("salida")![0]!) : join(dirname(l.ruta), "hojas", `${basename(l.ruta).replace(/\.json$/i, "")}-${ids.length > 4 ? `${ids.length}-piezas` : limpio(ids.join("-"))}.pdf`);
  if (!/\.pdf$/i.test(fichero)) return mal("--salida tiene que ser un fichero .pdf");
  mkdirSync(dirname(fichero), { recursive: true });
  writeFileSync(fichero, pdf.bytes);
  const pasos = a.banderas.has("pasos");
  return {
    codigo: CODIGO.bien,
    json: {
      orden,
      ok: true,
      huella: r.compilacion.huella,
      fichero: rel(fichero),
      paginas: pdf.paginas,
      piezas: hojas.map((h) => ({
        tipo: h.tipo,
        clave: h.ficha.clave,
        pieza: `${h.ficha.pieza} · ${h.ficha.parte}`,
        cumple: h.ficha.cumple,
        aprovechamiento: h.ficha.aprovechamiento,
        ...(h.ficha.pendientes.length ? { pendientes: h.ficha.pendientes } : {}),
        comprobaciones: h.total,
        desarrolladas: h.desarrolladas.map(({ fila: f, justificacion: j }) => ({
          id: f.id,
          descripcion: f.descripcion,
          articulo: f.articulo,
          ...(f.valor ? { valor: f.valor } : {}),
          ...(f.limite ? { limite: f.limite } : {}),
          aprovechamiento: f.aprovechamiento,
          ...(f.comb ? { comb: f.comb } : {}),
          ...(f.lugar ? { lugar: f.lugar } : {}),
          ...("error" in j ? { error: j.error } : pasos ? { pasos: pasosEnTexto(j) } : {}),
        })),
      })),
      ...listaDiagnosticos(diagnosticos),
    },
  };
}

async function comprobarOrden(a: Argumentos, mal: (m: string) => Salida, armar: boolean): Promise<Salida> {
  const orden = armar ? "armar" : "comprobar";
  const l = leer(orden, a.posicionales[0]);
  if ("codigo" in l) return l;
  const ids = a.posicionales.slice(1);
  const top = a.banderas.get("top")?.[0];
  if (top !== undefined && !(Number.isInteger(Number(top)) && Number(top) > 0)) return mal("--top tiene que ser un entero positivo");
  const tipo = a.banderas.get("tipo")?.[0];
  if (tipo !== undefined && tipo !== "pilares" && tipo !== "vigas" && tipo !== "viguetas" && tipo !== "barras" && tipo !== "losas" && tipo !== "muros" && tipo !== "punzonamiento" && tipo !== "zapatas" && tipo !== "encepados" && tipo !== "escaleras") return mal("--tipo tiene que ser pilares, vigas, viguetas, barras, losas, muros, punzonamiento, zapatas, encepados o escaleras");
  const errores = [...comprobarArmado(l.proyecto.armado, l.proyecto.modelo), ...comprobarObra(l.proyecto.obra, l.proyecto.modelo)].filter((d) => d.severidad === "error");
  if (errores.length) return { codigo: CODIGO.errores, json: { orden, ok: false, ...listaDiagnosticos(errores) } };
  // Cada pieza dada, un pilar, una viga o una losa
  const modelo = l.proyecto.modelo;
  const sonPilares = new Set((modelo.pilares ?? []).map((x) => x.id));
  const sonVigas = new Set((modelo.vigas ?? []).map((x) => x.id));
  const sonLosas = new Set((modelo.losas ?? []).map((x) => x.id));
  const sonBarras = new Set((modelo.barras ?? []).map((x) => x.id));
  const sonMuros = new Set((modelo.muros ?? []).map((x) => x.id));
  // MD2 y UN2: los forjados de viguetas, por el id del paño
  const sonPanos = new Set(panosDeViguetas(modelo).map((x) => x.pano.id));
  // ES2: las escaleras
  const sonEscaleras = new Set((modelo.escaleras ?? []).map((x) => x.id));
  // ZC: una zapata combinada del proyecto, por su id
  const sonCombinadas = new Set(Object.keys(l.proyecto.armado?.zapatasCombinadas ?? {}));
  const ajenas = ids.filter((id) => !sonPilares.has(id) && !sonVigas.has(id) && !sonLosas.has(id) && !sonBarras.has(id) && !sonMuros.has(id) && !sonPanos.has(id) && !sonCombinadas.has(id) && !sonEscaleras.has(id));
  if (ajenas.length)
    return { codigo: CODIGO.errores, json: { orden, ok: false, ...listaDiagnosticos([{ codigo: "consulta/no-existe", severidad: "error", mensaje: `No hay ningún pilar, ninguna viga, ninguna barra, ninguna losa, ningún muro, ningún forjado de viguetas ni ninguna escalera ${ajenas.map((x) => `«${x}»`).join(", ")} en el modelo.`, ids: ajenas }]) } };
  const idsPilares = ids.filter((id) => sonPilares.has(id));
  const idsVigas = ids.filter((id) => sonVigas.has(id));
  const idsLosas = ids.filter((id) => sonLosas.has(id));
  const idsBarras = ids.filter((id) => sonBarras.has(id));
  const idsMuros = ids.filter((id) => sonMuros.has(id));
  const idsCombinadas = ids.filter((id) => sonCombinadas.has(id));
  const conBarras = (tipo === undefined || tipo === "barras") && sonBarras.size > 0 && (!ids.length || idsBarras.length > 0);
  const idsPanos = ids.filter((id) => sonPanos.has(id));
  const conViguetas = (tipo === undefined || tipo === "viguetas") && sonPanos.size > 0 && (!ids.length || idsPanos.length > 0);
  const idsEscaleras = ids.filter((id) => sonEscaleras.has(id));
  const conEscaleras = (tipo === undefined || tipo === "escaleras") && sonEscaleras.size > 0 && (!ids.length || idsEscaleras.length > 0);
  const conPilares = (tipo === undefined || tipo === "pilares") && (!ids.length || idsPilares.length > 0);
  // MU4: la zapata corrida de un muro, con las zapatas
  const idsZapatas = [...idsPilares, ...idsCombinadas, ...idsMuros];
  const conVigas = (tipo === undefined || tipo === "vigas") && (!ids.length || idsVigas.length > 0);
  const conLosas = (tipo === undefined || tipo === "losas") && (!ids.length || idsLosas.length > 0);
  // MU3: los muros de hormigón
  const conMuros = (tipo === undefined || tipo === "muros") && sonMuros.size > 0 && (!ids.length || idsMuros.length > 0);
  // CO4-9: con un muro dado, el de sus puntas
  const idsPunzonamiento = [...idsPilares, ...idsMuros];
  const conPunzonamiento = (tipo === undefined || tipo === "punzonamiento") && (!ids.length || idsPunzonamiento.length > 0);
  const conZapatas = (tipo === undefined || tipo === "zapatas") && (!ids.length || idsZapatas.length > 0);
  const r = await calculado(orden, l, a.banderas.has("recalcular"));
  if ("codigo" in r) return r;
  const q = consultasDe(l, r);
  const t0 = performance.now();
  const datos = l.proyecto.obra?.armado;
  const filas = ids.length > 0 && !armar;
  const mala = (d: Diagnostico[]): Salida => ({ codigo: CODIGO.errores, json: { orden, ok: false, huella: r.compilacion.huella, ...listaDiagnosticos(d) } });
  // AE, MD, IN: los datos de las piezas de acero y de madera (β y arriostramientos) y la resistencia al fuego; las barras entre niveles, sólo se comprueban
  const fuego = contextosDe(l.proyecto.obra, l.proyecto.armado).incendio;
  const acero = { ...(l.proyecto.armado?.acero ? { acero: l.proyecto.armado.acero } : {}), ...contextosDe(l.proyecto.obra, l.proyecto.armado) };
  const rp = conPilares ? comprobarPilares(q, l.proyecto.armado?.pilares, datos, { ...(idsPilares.length ? { ids: idsPilares } : {}), proponer: armar, filas, ...acero }) : null;
  if (rp && !rp.valido) return mala(rp.diagnosticos);
  const rv = conVigas ? comprobarVigas(q, l.proyecto.armado?.vigas, datos, { ...(idsVigas.length ? { ids: idsVigas } : {}), proponer: armar, filas, ...acero }) : null;
  if (rv && !rv.valido) return mala(rv.diagnosticos);
  const rb = conBarras ? comprobarBarras(q, { ...(idsBarras.length ? { ids: idsBarras } : {}), filas, ...acero, ...(datos?.flechaActiva !== undefined ? { flechaActiva: datos.flechaActiva } : {}) }) : null;
  if (rb && !rb.valido) return mala(rb.diagnosticos);
  const rg = conViguetas ? comprobarViguetas(q, { ...(idsPanos.length ? { ids: idsPanos } : {}), proponer: armar, filas, ...(l.proyecto.armado?.acero ? { acero: l.proyecto.armado.acero } : {}), ...(l.proyecto.armado?.viguetas ? { armado: l.proyecto.armado.viguetas } : {}), ...(l.proyecto.armado?.chapas ? { chapas: l.proyecto.armado.chapas } : {}), ...(datos ? { datos } : {}), ...contextosDe(l.proyecto.obra, l.proyecto.armado), ...(datos?.flechaActiva !== undefined ? { flechaActiva: datos.flechaActiva } : {}) }) : null;
  if (rg && !rg.valido) return mala(rg.diagnosticos);
  const rs = conEscaleras ? comprobarEscaleras(q, l.proyecto.armado?.escaleras, datos, { ...(idsEscaleras.length ? { ids: idsEscaleras } : {}), proponer: armar, filas, ...(l.proyecto.obra?.fabrica ? { fabrica: l.proyecto.obra.fabrica } : {}), ...(fuego ? { incendio: true } : {}) }) : null;
  if (rs && !rs.valido) return mala(rs.diagnosticos);
  const rl = conLosas ? comprobarLosas(q, l.proyecto.armado?.forjados, datos, { ...(idsLosas.length ? { ids: idsLosas } : {}), proponer: armar, filas, ...(fuego ? { incendio: fuego } : {}), ...(l.proyecto.armado ? { bases: l.proyecto.armado } : {}) }) : null;
  if (rl && !rl.valido) return mala(rl.diagnosticos);
  const rm = conMuros ? comprobarMuros(q, l.proyecto.armado?.muros, datos, { ...contextoFabrica(l.proyecto.obra, l.proyecto.armado), ...(idsMuros.length ? { ids: idsMuros } : {}), proponer: armar, filas, ...(fuego ? { incendio: fuego } : {}) }) : null;
  if (rm && !rm.valido) return mala(rm.diagnosticos);
  // El punzonamiento, con el armado de las losas: al armar, el que se propone (el de todas: hace falta el de las losas de los pilares dados)
  let forjados = l.proyecto.armado?.forjados;
  if (conPunzonamiento && armar) {
    const todas = rl?.valido && !idsLosas.length ? rl : comprobarLosas(q, forjados, datos, { proponer: true, ...(l.proyecto.armado ? { bases: l.proyecto.armado } : {}) });
    if (!todas.valido) return mala(todas.diagnosticos);
    forjados = armadoPropuestoLosas(todas.valor, forjados);
  }
  const rz = conPunzonamiento ? comprobarPunzonamientos(q, forjados, l.proyecto.armado?.punzonamiento, datos, { ...(idsPunzonamiento.length ? { ids: idsPunzonamiento } : {}), proponer: armar, filas, ...(l.proyecto.armado?.placas ? { placas: l.proyecto.armado.placas } : {}) }) : null;
  if (rz && !rz.valido) return mala(rz.diagnosticos);
  const enEncepado = idsEnEncepado(l.proyecto.armado);
  // MU4: el arranque de un muro con zapata corrida excéntrica, con su armado: al armar, el que se propone
  const armadoDeMuros = armar && rm?.valido ? armadoPropuestoMuros(rm.valor, l.proyecto.armado?.muros) : l.proyecto.armado?.muros;
  const rf = conZapatas ? comprobarZapatas(q, l.proyecto.armado?.zapatas, l.proyecto.obra, { ...(enEncepado.length ? { enEncepado } : {}), ...(idsZapatas.length ? { ids: idsZapatas } : {}), proponer: armar, filas, ...(l.proyecto.armado?.vigasCimentacion ? { vigas: l.proyecto.armado.vigasCimentacion } : {}), ...(l.proyecto.armado?.zapatasCombinadas ? { combinadas: l.proyecto.armado.zapatasCombinadas } : {}), ...(l.proyecto.armado?.zapatasCorridas ? { corridas: l.proyecto.armado.zapatasCorridas } : {}), ...(armadoDeMuros ? { armadoMuros: armadoDeMuros } : {}) }) : null;
  if (rf && !rf.valido) return mala(rf.diagnosticos);
  // EP: los encepados de micropilotes. Con --tipo encepados y ninguno escrito, al armar, los de todos los pilares y muros sin zapata
  const idsEncepados = [...idsPilares, ...idsMuros];
  const re = (tipo === "encepados" || (tipo === undefined && enEncepado.length > 0)) && (!ids.length || idsEncepados.length > 0) ? comprobarEncepados(q, { ...l.proyecto.armado, ...(armadoDeMuros ? { muros: armadoDeMuros } : {}) }, l.proyecto.obra, { ...(idsEncepados.length ? { ids: idsEncepados } : {}), proponer: armar, filas, ...(tipo === "encepados" ? { todos: true } : {}) }) : null;
  if (re && !re.valido) return mala(re.diagnosticos);
  const conEncepados = re?.valido && (re.valor.encepados.length || re.valor.corridos?.length) ? re.valor : null;
  // Sin piezas dadas y sin --todos: los peores tramos y los peores vanos (los que no cumplen, primero)
  const limite = ids.length || a.banderas.has("todos") ? Infinity : Number(top ?? TOP_POR_DEFECTO);
  const peso = (t: { cumple: boolean; aprovechamiento: number | null }) => (t.cumple ? 0 : 1e9) + (t.aprovechamiento ?? 1e6);
  /** Las piezas con sólo sus `limite` peores partes (tramos o vanos), y cuántas se omiten. */
  const peores = <P, T extends { cumple: boolean; aprovechamiento: number | null }>(piezas: readonly P[], partes: (p: P) => T[], con: (p: P, t: T[]) => P): { lista: P[]; omitidos: number } => {
    const orden_ = piezas.flatMap((x, i) => partes(x).map((t, j) => ({ i, j, p: peso(t) }))).sort((x, y) => y.p - x.p || x.i - y.i || x.j - y.j);
    const dentro = new Set(orden_.slice(0, limite).map((x) => `${x.i}/${x.j}`));
    const lista = piezas.map((x, i) => con(x, partes(x).filter((_, j) => dentro.has(`${i}/${j}`)))).filter((x) => partes(x).length);
    return { lista, omitidos: orden_.length - dentro.size };
  };
  const pilares = rp?.valido ? peores(rp.valor.pilares, (x) => x.tramos, (x, tramos) => ({ ...x, tramos })) : null;
  const vigas = rv?.valido ? peores(rv.valor.vigas, (x) => x.vanos, (x, vanos) => ({ ...x, vanos })) : null;
  // IN: la resistencia al fuego de todas (también de las que no se listan: una que necesita protección puede ser la que mejor cumple)
  const incendio = [
    ...(rp?.valido ? rp.valor.pilares.flatMap((x) => x.tramos.map((t) => ({ pieza: `${x.pilar}/${t.planta}`, r: t.incendio }))) : []),
    ...(rv?.valido ? rv.valor.vigas.flatMap((x) => x.vanos.map((t) => ({ pieza: `${x.viga}/${t.vano}`, r: t.incendio }))) : []),
    ...(rb?.valido ? rb.valor.barras.map((t) => ({ pieza: t.barra, r: t.incendio })) : []),
    ...(rg?.valido ? rg.valor.panos.map((t) => ({ pieza: t.incendio?.vigueta ?? t.pano, r: t.incendio })) : []),
    ...(rl?.valido ? rl.valor.losas.map((t) => ({ pieza: t.losa, r: t.incendio })) : []),
    ...(rm?.valido ? rm.valor.muros.map((t) => ({ pieza: t.muro, r: t.incendio })) : []),
  ].flatMap((x) => (x.r ? [{ pieza: x.pieza, r: x.r }] : []));
  // Con las filas de una pieza, también las de su incendio
  if (filas) for (const { r: x } of incendio) if (filasDeIncendio(x).length) Object.assign(x, { filas: filasDeIncendio(x) });
  // (`omitidos` es de los diagnósticos, `listaDiagnosticos`)
  const sinListar = { ...(pilares?.omitidos ? { pilares: pilares.omitidos } : {}), ...(vigas?.omitidos ? { vigas: vigas.omitidos } : {}) };
  const json: Record<string, unknown> = {
    orden,
    ok: true,
    huella: r.compilacion.huella,
    datos: { ...DATOS_ARMADO, ...datos },
    resumen: { ...(rp?.valido ? { pilares: rp.valor.resumen } : {}), ...(rv?.valido ? { vigas: rv.valor.resumen } : {}), ...(rg?.valido ? { viguetas: rg.valor.resumen } : {}), ...(rb?.valido ? { barras: rb.valor.resumen } : {}), ...(rs?.valido ? { escaleras: rs.valor.resumen } : {}), ...(rl?.valido ? { losas: rl.valor.resumen } : {}), ...(rm?.valido ? { muros: rm.valor.resumen } : {}), ...(rz?.valido ? { punzonamiento: rz.valor.resumen } : {}), ...(rf?.valido ? { zapatas: rf.valor.resumen } : {}), ...(rf?.valido && rf.valor.resumenVigas ? { vigasCimentacion: rf.valor.resumenVigas } : {}), ...(rf?.valido && rf.valor.resumenCombinadas ? { zapatasCombinadas: rf.valor.resumenCombinadas } : {}), ...(rf?.valido && rf.valor.resumenCorridas ? { zapatasCorridas: rf.valor.resumenCorridas } : {}), ...(conEncepados ? { encepados: conEncepados.resumen } : {}), segundos: (performance.now() - t0) / 1000 },
    ...(incendio.length ? { incendio: resumenIncendio(incendio) } : {}),
    ...(Object.keys(sinListar).length ? { sinListar } : {}),
    ...(pilares ? { pilares: pilares.lista } : {}),
    ...(vigas ? { vigas: vigas.lista } : {}),
    // MD2 y UN2: los forjados de viguetas, cada uno con la vigueta y la fila que mandan
    ...(rg?.valido ? { viguetas: rg.valor.panos } : {}),
    // AE: las barras entre niveles (diagonales, tornapuntas), todas: cada una, con la fila que manda
    ...(rb?.valido ? { barras: rb.valor.barras } : {}),
    // ES2: las escaleras, todas, cada una con la fila que manda
    ...(rs?.valido ? { escaleras: rs.valor.escaleras } : {}),
    // Las losas, todas: son pocas, y cada una con la fila que manda (todas sus filas, si se pide la losa)
    ...(rl?.valido ? { losas: rl.valor.losas } : {}),
    // MU3: los muros, todos, cada uno con la fila que manda (todas sus filas, si se pide el muro)
    ...(rm?.valido ? { muros: rm.valor.muros } : {}),
    // El punzonamiento, todas las uniones de pilar (o punta de muro, «M2:inicio») y losa (son pocas): cada una, con la fila que manda
    ...(rz?.valido ? { punzonamiento: rz.valor.pilares } : {}),
    // Los pilares que atraviesan una losa sin unión por su huella (dentro del ancho de sus vigas): no se comprueban, y por qué
    ...(rz?.valido && rz.valor.sinUnion.length ? { punzonamientoSinComprobar: rz.valor.sinUnion.map(({ pilar, planta, losa, vigas, motivo }) => ({ pilar, planta, losa, vigas, motivo })) } : {}),
    // Las zapatas, todas (una por pilar con base): cada una, con la fila que manda
    ...(rf?.valido ? { zapatas: rf.valor.zapatas } : {}),
    // CO5-j: las vigas de cimentación (centradoras y de atado), con las zapatas
    ...(rf?.valido && rf.valor.vigas ? { vigasCimentacion: rf.valor.vigas } : {}),
    // ZC: las zapatas combinadas (las del proyecto y, al armar, las que unen aisladas que se pisan)
    ...(rf?.valido && rf.valor.combinadas ? { zapatasCombinadas: rf.valor.combinadas } : {}),
    // MU4: las zapatas corridas de los muros con base
    ...(rf?.valido && rf.valor.corridas ? { zapatasCorridas: rf.valor.corridas } : {}),
    // EP: el micropilote de la obra, los encepados y las vigas de cimentación que les llegan
    ...(conEncepados ? { ...(conEncepados.micropilote ? { micropilote: conEncepados.micropilote } : {}), encepados: conEncepados.encepados, ...(conEncepados.corridos?.length ? { encepadosCorridos: conEncepados.corridos } : {}), ...(conEncepados.vigas ? { vigasEncepados: conEncepados.vigas } : {}) } : {}),
    ...listaDiagnosticos([...l.avisos, ...(rp?.diagnosticos ?? []), ...(rv?.diagnosticos ?? []), ...(rg?.diagnosticos ?? []), ...(rb?.diagnosticos ?? []), ...(rs?.diagnosticos ?? []), ...(rl?.diagnosticos ?? []), ...(rm?.diagnosticos ?? []), ...(rz?.diagnosticos ?? []), ...(rf?.diagnosticos ?? []), ...(re?.diagnosticos ?? [])]),
  };
  if (!armar) return { codigo: CODIGO.bien, json };
  if (!a.banderas.has("escribir")) return { codigo: CODIGO.bien, json: { ...json, escrito: false } };
  const armado = {
    ...l.proyecto.armado,
    ...(rp?.valido ? { pilares: armadoPropuesto(rp.valor, l.proyecto.armado?.pilares) } : {}),
    ...(rv?.valido ? { vigas: armadoPropuestoVigas(rv.valor, l.proyecto.armado?.vigas) } : {}),
    ...(rg?.valido ? { viguetas: armadoPropuestoViguetas(rg.valor, l.proyecto.armado?.viguetas), chapas: armadoPropuestoChapas(rg.valor, l.proyecto.armado?.chapas) } : {}),
    ...(rs?.valido ? { escaleras: armadoPropuestoEscaleras(rs.valor, l.proyecto.armado?.escaleras) } : {}),
    ...(rl?.valido ? { forjados: armadoPropuestoLosas(rl.valor, l.proyecto.armado?.forjados) } : {}),
    ...(rm?.valido ? { muros: armadoPropuestoMuros(rm.valor, l.proyecto.armado?.muros) } : {}),
    ...(rz?.valido ? { punzonamiento: armadoPropuestoPunzonamiento(rz.valor, l.proyecto.armado?.punzonamiento), placas: placasPropuestas(rz.valor, l.proyecto.armado?.placas) } : {}),
    ...(rf?.valido ? { zapatas: armadoPropuestoZapatas(rf.valor, l.proyecto.armado?.zapatas) } : {}),
    ...(rf?.valido && rf.valor.vigas ? { vigasCimentacion: armadoPropuestoVigasCimentacion(rf.valor, l.proyecto.armado?.vigasCimentacion) } : {}),
    ...(rf?.valido && rf.valor.combinadas ? { zapatasCombinadas: armadoPropuestoCombinadas(rf.valor, l.proyecto.armado?.zapatasCombinadas) } : {}),
    ...(rf?.valido && rf.valor.corridas ? { zapatasCorridas: armadoPropuestoZapatasCorridas(rf.valor, l.proyecto.armado?.zapatasCorridas) } : {}),
  };
  if (conEncepados) Object.assign(armado, armadoPropuestoEncepados(conEncepados, armado));
  const ap = aplicar(l.proyecto, { op: "armado", armado });
  if (!ap.ok) return { codigo: CODIGO.errores, json: { ...json, ok: false, escrito: false, ...listaDiagnosticos(ap.errores) } };
  writeFileSync(`${l.ruta}.bak`, readFileSync(l.ruta));
  writeFileSync(l.ruta, serializar(ap.proyecto), "utf8");
  return { codigo: CODIGO.bien, json: { ...json, escrito: true, proyecto: rel(l.ruta), copia: rel(`${l.ruta}.bak`) } };
}

/**
 * `fem balastos` (fase ZT, `docs/fem3d/comprobaciones.md` §8.43): la presión de cada zapata con los
 * pilares empotrados (lo de siempre) y con la cimentación en el cálculo con cada balasto dado, para
 * ver cuánto pesa el balasto cuando no se conoce bien (sin estudio geotécnico). Calcula cada variante
 * (o reutiliza sus resultados), y no escribe el proyecto.
 */
async function balastosOrden(a: Argumentos, mal: (m: string) => Salida): Promise<Salida> {
  const orden = "balastos";
  const l0 = leer(orden, a.posicionales[0]);
  if ("codigo" in l0) return l0;
  const dados = (a.banderas.get("balastos") ?? []).flatMap((x) => x.split(",")).map((x) => x.trim()).filter(Boolean);
  const malos = dados.filter((x) => !(Number.isFinite(Number(x)) && Number(x) >= BALASTO_CALCULO[0] && Number(x) <= BALASTO_CALCULO[1]));
  if (malos.length) return mal(`--balastos: ${malos.join(", ")} no ${malos.length > 1 ? "valen" : "vale"} (kN/m³, entre ${BALASTO_CALCULO[0]} y ${BALASTO_CALCULO[1]})`);
  const delProyecto = balastoCalculo(l0.proyecto.armado);
  const ks = [...new Set(dados.length ? dados.map(Number) : delProyecto !== null ? [delProyecto] : [])];
  if (!ks.length) return mal("fem balastos necesita los balastos que comparar (--balastos 20000,40000, en kN/m³): el balasto lo da el ingeniero y no hay valor por defecto");
  const errores = [...comprobarArmado(l0.proyecto.armado, l0.proyecto.modelo), ...comprobarObra(l0.proyecto.obra, l0.proyecto.modelo)].filter((d) => d.severidad === "error");
  if (errores.length) return { codigo: CODIGO.errores, json: { orden, ok: false, ...listaDiagnosticos(errores) } };
  const ids = a.posicionales.slice(1);
  const armado = l0.proyecto.armado;
  // Las piezas pedidas, antes de calcular nada: pilares (o una combinada o corrida del armado)
  const conocidas = new Set([...(l0.proyecto.modelo.pilares ?? []).map((x) => x.id), ...Object.keys(armado?.zapatasCombinadas ?? {}), ...Object.keys(armado?.zapatasCorridas ?? {})]);
  const noHay = ids.filter((id) => !conocidas.has(id));
  if (noHay.length) return { codigo: CODIGO.errores, json: { orden, ok: false, ...listaDiagnosticos(noHay.map((id) => ({ codigo: "consulta/no-existe", severidad: "error" as const, mensaje: `No hay ningún pilar, zapata combinada ni zapata corrida ${id}: fem balastos compara las zapatas.`, ids: [id] }))) } };
  // Y que haya algo que meter en el cálculo, también antes de calcular
  const prueba = conCalculo(l0.ruta, l0.proyecto, ks[0]!);
  if (!prueba.cimentacion) return { codigo: CODIGO.errores, json: { orden, ok: false, ...listaDiagnosticos([...prueba.avisos.filter((d) => d.severidad !== "info"), { codigo: "cimentacion-calculo/nada", severidad: "error", mensaje: "No hay ninguna zapata que meter en el cálculo (con sus medidas): no hay nada que comparar." }]) } };
  type Fila = { qb: number | null; sigmaMax: number | null; comb: string | null; terreno: boolean | null; cumple: boolean; modelo?: number; enCalculo: boolean };
  // Lo geotécnico de la zapata (la presión, el vuelco y el deslizamiento), aparte de su armado
  const GEOTECNICO = /^(bearing|overturn|sliding)/;
  const variantes: { nombre: string; balasto: number | null }[] = [{ nombre: "empotrados", balasto: null }, ...ks.map((k) => ({ nombre: String(k), balasto: k }))];
  const zapatas = new Map<string, Record<string, Fila>>();
  // ZT2: las combinadas y las corridas de los muros, con las mismas magnitudes
  const combinadas = new Map<string, Record<string, Fila>>();
  const corridas = new Map<string, Record<string, Fila>>();
  const GEOTECNICO_CORRIDA = /:(presion|vuelco|vuelco-u|vuelco-n|deslizamiento|levantamiento|solido-presion|solido-vuelco)$/;
  const anotar = (en: Map<string, Record<string, Fila>>, id: string, nombre: string, f: Fila) => en.set(id, { ...en.get(id), [nombre]: f });
  const vigas = new Map<string, Record<string, { cumple: boolean; aprovechamiento: number | null; manda?: string; enCalculo: boolean }>>();
  const diagnosticos: Diagnostico[] = [];
  const t0 = performance.now();
  // Los resultados de cada variante se guardan en .fem/ sin borrar los de las otras ni los del
  // proyecto (los que lee la app): guardar sólo conserva los más recientes
  const leidos = variantes.map((v) => conCalculo(l0.ruta, l0.proyecto, v.balasto));
  const proteger = new Set([l0, ...leidos].map((x) => carpetaResultados(x.ruta, huellaSinCompilar(x.calculo.modelo, x.calculo.opciones))));
  for (const [i, v] of variantes.entries()) {
    const l = leidos[i]!;
    for (const d of l.avisos) if (d.severidad !== "info" && !diagnosticos.some((x) => x.codigo === d.codigo)) diagnosticos.push(d);
    const r = await calculado(orden, l, a.banderas.has("recalcular"), proteger);
    if ("codigo" in r) return r;
    const q = consultasDe(l, r);
    const rf = comprobarZapatas(q, armado?.zapatas, l.proyecto.obra, { filas: true, ...(idsEnEncepado(armado).length ? { enEncepado: idsEnEncepado(armado) } : {}), ...(ids.length ? { ids } : {}), ...(armado?.vigasCimentacion ? { vigas: armado.vigasCimentacion } : {}), ...(armado?.zapatasCombinadas ? { combinadas: armado.zapatasCombinadas } : {}), ...(armado?.zapatasCorridas ? { corridas: armado.zapatasCorridas } : {}) });
    if (!rf.valido) return { codigo: CODIGO.errores, json: { orden, ok: false, ...listaDiagnosticos(rf.diagnosticos) } };
    for (const z of rf.valor.zapatas) {
      const x = zapatas.get(z.pilar) ?? {};
      const geo = (z.filas ?? []).filter((f) => GEOTECNICO.test(f.id));
      x[v.nombre] = { qb: z.presion?.qb ?? null, sigmaMax: z.presion?.sigmaMax ?? null, comb: z.presion?.comb ?? null, terreno: geo.length ? geo.every((f) => f.estado !== "fail") : null, cumple: z.cumple, ...(z.terreno ? { modelo: z.terreno.maxima } : {}), enCalculo: !!l.cimentacion?.zapatas.has(z.pilar) };
      zapatas.set(z.pilar, x);
    }
    for (const z of rf.valor.combinadas ?? []) {
      const geo = (z.filas ?? []).filter((f) => GEOTECNICO.test(f.id));
      anotar(combinadas, z.id, v.nombre, { qb: z.presion?.qb ?? null, sigmaMax: z.presion?.sigmaMax ?? null, comb: z.presion?.comb ?? null, terreno: geo.length ? geo.every((f) => f.estado !== "fail") : null, cumple: z.cumple, ...(z.terreno ? { modelo: z.terreno.maxima } : {}), enCalculo: !!l.cimentacion?.combinadas.has(z.id) });
    }
    for (const z of rf.valor.corridas ?? []) {
      if (z.origen === "sin-zapata") continue;
      const geo = (z.filas ?? []).filter((f) => GEOTECNICO_CORRIDA.test(f.id) && !f.informativa);
      anotar(corridas, z.muro, v.nombre, { qb: z.presion?.qb ?? null, sigmaMax: null, comb: z.presion?.comb ?? null, terreno: geo.length ? geo.every((f) => f.estado !== "fail") : null, cumple: z.cumple, ...(z.terreno ? { modelo: z.terreno.maxima } : {}), enCalculo: !!l.cimentacion?.muros.has(z.muro) });
    }
    for (const w of rf.valor.vigas ?? []) {
      const x = vigas.get(w.id) ?? {};
      x[v.nombre] = { cumple: w.cumple, aprovechamiento: w.aprovechamiento, ...(w.manda ? { manda: w.manda.descripcion } : {}), enCalculo: !!l.cimentacion?.vigas.has(w.id) };
      vigas.set(w.id, x);
    }
  }
  // Sin presión que comparar (sin parrilla, o infinita: la resultante se sale de la zapata), sin cambio
  const cambio = (x: number | null | undefined, y: number | null | undefined) => (typeof x === "number" && typeof y === "number" && Number.isFinite(x) && Number.isFinite(y) && x > 0 ? y / x - 1 : null);
  // Los balastos van en listas: un objeto con claves numéricas las ordenaría antes que las demás
  const filas = [...zapatas].map(([pilar, x]) => {
    const z = armado?.zapatas?.[pilar];
    const base = x.empotrados;
    return {
      pilar,
      ...(z?.B !== undefined && z.L !== undefined && z.h !== undefined ? { zapata: `${z.B} × ${z.L} × ${z.h}` } : {}),
      ...(base ? { empotrados: base } : {}),
      // Con cada balasto, y lo que cambian qb y la máxima frente a los pilares empotrados
      conBalasto: ks.map((k) => {
        const y = x[String(k)];
        return { balasto: k, ...y, cambioQb: cambio(base?.qb, y?.qb), cambioMaxima: cambio(base?.sigmaMax, y?.sigmaMax) };
      }),
    };
  });
  // ZT2: las combinadas y las corridas (de éstas, sólo qb: la mayor de sus ventanas y sus esquinas)
  const comparadas = (de: Map<string, Record<string, Fila>>, clave: string) =>
    [...de].map(([id, x]) => ({ [clave]: id, ...(x.empotrados ? { empotrados: x.empotrados } : {}), conBalasto: ks.map((k) => ({ balasto: k, ...x[String(k)], cambioQb: cambio(x.empotrados?.qb, x[String(k)]?.qb), ...(clave === "id" ? { cambioMaxima: cambio(x.empotrados?.sigmaMax, x[String(k)]?.sigmaMax) } : {}) })) }));
  const mayor = (que: "cambioQb" | "cambioMaxima", i: number) =>
    filas.reduce<{ pilar: string; cambio: number } | null>((m, f) => {
      const c = f.conBalasto[i]?.[que];
      return c !== null && c !== undefined && Number.isFinite(c) && Math.abs(c) > Math.abs(m?.cambio ?? 0) ? { pilar: f.pilar, cambio: c } : m;
    }, null);
  return {
    codigo: CODIGO.bien,
    json: {
      orden,
      ok: true,
      balastos: ks,
      tensionAdmisible: l0.proyecto.obra?.terreno?.tensionAdmisible ?? null,
      resumen: {
        zapatas: filas.length,
        cumplenEmpotrados: [...zapatas.values()].filter((x) => x.empotrados?.cumple).length,
        terrenoEmpotrados: [...zapatas.values()].filter((x) => x.empotrados?.terreno).length,
        conBalasto: ks.map((k, i) => ({ balasto: k, cumplen: [...zapatas.values()].filter((x) => x[String(k)]?.cumple).length, terreno: [...zapatas.values()].filter((x) => x[String(k)]?.terreno).length, mayorCambioQb: mayor("cambioQb", i), mayorCambioMaxima: mayor("cambioMaxima", i) })),
      },
      zapatas: filas,
      ...(combinadas.size ? { zapatasCombinadas: comparadas(combinadas, "id") } : {}),
      ...(corridas.size ? { zapatasCorridas: comparadas(corridas, "muro") } : {}),
      ...(vigas.size ? { vigasCimentacion: [...vigas].map(([id, x]) => ({ id, ...(x.empotrados ? { empotrados: x.empotrados } : {}), conBalasto: ks.map((k) => ({ balasto: k, ...x[String(k)] })) })) } : {}),
      segundos: (performance.now() - t0) / 1000,
      ...listaDiagnosticos([
        { codigo: "balastos/lectura", severidad: "info", mensaje: "Por zapata: «empotrados», con los pilares empotrados y la zapata fuera del modelo (lo de siempre); cada balasto, con las zapatas (también las combinadas y las corridas de los muros) y las vigas de cimentación en el cálculo. qb, la presión sobre el área equivalente (DB SE-C 4.4, la que se compara con la admisible), y sigmaMax, la máxima de la zapata rígida (kPa, con su peso y sus tierras, en la combinación GEO que manda); «modelo», la mayor de los muelles del modelo (en un nudo, con el peso repartido); «terreno», si cumple lo geotécnico (presión, vuelco y deslizamiento), y «cumple», la zapata entera (con su armado); «cambio», (con balasto / empotrados) − 1. Sin parrilla inferior, la zapata no se comprueba y no tiene presión; con la resultante fuera de la zapata (vuelco), qb y sigmaMax salen null (infinitas) y no hay cambio. De una corrida, qb es la mayor de sus ventanas de 1 m, sus esquinas y sus juntas, sin sigmaMax; una común a todo el muro no da qb: mira «modelo» y «terreno»." },
        ...diagnosticos,
      ]),
    },
  };
}

/**
 * `fem fachadas` (VC, `docs/fem3d/viento-cubiertas.md` §8): los lados de las cubiertas con faldones que no
 * tienen fachada, y las que ya están, con lo que recoge cada pieza y lo que baja al pie. Sólo propone; con
 * `--escribir`, las pone todas (una que no se sostiene da su error al validar), deja el fichero de antes en `.bak`.
 */
function fachadasOrden(a: Argumentos): Salida {
  const orden = "fachadas";
  const l = leer(orden, a.posicionales[0]);
  if ("codigo" in l) return l;
  const m = l.proyecto.modelo;
  const datos = (id: string, f: Omit<Fachada, "id">) => {
    const d = fichaFachada(m, { id, ...f });
    const recogen = new Map(d.piezas.filter((p) => p.Q !== undefined).map((p) => [p.id, { pieza: p.id, m2: p.Q! }]));
    return { ...(d.geometria ? { largo: d.geometria.L, m2: d.geometria.pared.area, m2Pie: d.pie } : {}), ...(recogen.size ? { recogen: [...recogen.values()] } : {}), ...(d.problema ? { problema: d.problema } : {}) };
  };
  const ps = proponerFachadas(m);
  const nuevas = ps.length ? crearFachadas(m, ps) : null;
  const json: Record<string, unknown> = {
    orden,
    ok: true,
    propuestas: ps.map((p, i) => ({ id: nuevas!.ids[i], ...p.fachada, ...datos("propuesta", p.fachada) })),
    yaEstan: (m.fachadas ?? []).map((f) => ({ id: f.id, planta: f.planta, desde: f.desde, puntos: f.puntos, apoya: f.apoya, ...(f.huecos ? { huecos: f.huecos } : {}), ...datos(f.id, f) })),
  };
  if (!a.banderas.has("escribir") || !nuevas) return { codigo: CODIGO.bien, json: { ...json, escrito: false } };
  const r = aplicar(l.proyecto, nuevas.operacion);
  if (!r.ok) return { codigo: CODIGO.errores, json: { ...json, ok: false, escrito: false, ...listaDiagnosticos(r.errores) } };
  writeFileSync(`${l.ruta}.bak`, readFileSync(l.ruta));
  writeFileSync(l.ruta, serializar(r.proyecto), "utf8");
  const lc = conCalculo(l.ruta, r.proyecto);
  const c0 = compilar(lc.calculo.modelo, lc.calculo.opciones);
  const c = { ...c0, diagnosticos: diagnosticosCalculo(lc, c0.diagnosticos) } as typeof c0;
  Object.assign(json, { escrito: true, proyecto: rel(l.ruta), copia: rel(`${l.ruta}.bak`), huella: c.huella, valido: c.valido, ...listaDiagnosticos(c.diagnosticos.filter((x) => x.severidad === "error")) });
  return { codigo: CODIGO.bien, json };
}

/**
 * `fem faldones` (VC, `docs/fem3d/viento-cubiertas.md` §4): los faldones que se ven en las barras del
 * proyecto y que todavía no están en él, y los que ya están con lo que recoge cada pieza. Sólo propone;
 * con `--escribir`, pone los que se pueden repartir, deja el fichero de antes en `.bak` y escribe el
 * formato canónico.
 */
function faldonesOrden(a: Argumentos): Salida {
  const orden = "faldones";
  const l = leer(orden, a.posicionales[0]);
  if ("codigo" in l) return l;
  const m = l.proyecto.modelo;
  const datos = (id: string, f: Omit<Faldon, "id">) => {
    const d = fichaFaldon(m, { id, ...f });
    const g = d.geometria;
    const recogen = new Map(d.piezas.filter((p) => p.Q !== undefined).map((p) => [p.id, { pieza: p.id, tablero: p.ancho!, m2: p.Q! }]));
    return { ...(g ? { pendiente: g.pendiente, m2Planta: g.area, m2Reales: g.areaReal } : {}), ...(recogen.size ? { recogen: [...recogen.values()] } : {}), ...(d.problema ? { problema: d.problema } : {}), ...(d.avisos.length ? { avisos: d.avisos } : {}) };
  };
  const ps = proponerFaldones(m);
  const bien = ps.filter((p) => !p.problema);
  const nuevos = bien.length ? crearFaldones(m, bien) : null;
  const json: Record<string, unknown> = {
    orden,
    ok: true,
    propuestos: ps.map((p) => ({ ...(p.problema ? {} : { id: nuevos!.ids[bien.indexOf(p)] }), ...p.faldon, pares: p.pares, ...datos("propuesto", p.faldon) })),
    yaEstan: (m.faldones ?? []).map((f) => ({ id: f.id, planta: f.planta, apoya: f.apoya, ...(f.abierta ? { abierta: true } : {}), ...(f.obstruccion === undefined ? {} : { obstruccion: f.obstruccion }), ...datos(f.id, f) })),
  };
  if (!a.banderas.has("escribir") || !nuevos) {
    json.escrito = false;
    return { codigo: CODIGO.bien, json };
  }
  const r = aplicar(l.proyecto, nuevos.operacion);
  if (!r.ok) return { codigo: CODIGO.errores, json: { ...json, ok: false, escrito: false, ...listaDiagnosticos(r.errores) } };
  writeFileSync(`${l.ruta}.bak`, readFileSync(l.ruta));
  writeFileSync(l.ruta, serializar(r.proyecto), "utf8");
  const lc = conCalculo(l.ruta, r.proyecto);
  const c0 = compilar(lc.calculo.modelo, lc.calculo.opciones);
  const c = { ...c0, diagnosticos: diagnosticosCalculo(lc, c0.diagnosticos) } as typeof c0;
  Object.assign(json, { escrito: true, proyecto: rel(l.ruta), copia: rel(`${l.ruta}.bak`), huella: c.huella, valido: c.valido, ...listaDiagnosticos(c.diagnosticos.filter((x) => x.severidad === "error")) });
  return { codigo: CODIGO.bien, json };
}

/**
 * `fem vigas-borde` (MA, `docs/fem3d/modelado.md` §8): «Vigas de borde» del editor
 * (`proponerVigasBorde`) en todas las losas o en las de `--losa`, con la sección ancho × canto (por
 * defecto, 0,30 × el canto de cada losa). Como `fem alinear`, sólo propone; con `--escribir`, aplica
 * las vigas, deja el fichero de antes en `.bak` y escribe el formato canónico.
 */
function vigasBordeOrden(a: Argumentos, mal: (m: string) => Salida): Salida {
  const orden = "vigas-borde";
  const l = leer(orden, a.posicionales[0]);
  if ("codigo" in l) return l;
  const num = (k: string): number | null | undefined => {
    const t = a.banderas.get(k)?.at(-1);
    if (t === undefined) return undefined;
    const x = Number(t.replace(",", "."));
    return Number.isFinite(x) && x > 0 && x <= 3 ? x : null;
  };
  const [ancho, canto] = [num("ancho"), num("canto")];
  if (ancho === null || canto === null) return mal("--ancho y --canto tienen que ser números positivos, en m (como mucho 3).");
  const todas = l.proyecto.modelo.losas ?? [];
  const pedidas = a.banderas.get("losa") ?? todas.map((x) => x.id);
  const faltan = pedidas.filter((id) => !todas.some((x) => x.id === id));
  if (faltan.length) return mal(`No hay ninguna losa ${faltan.map((x) => `«${x}»`).join(", ")}.`);
  let proyecto = l.proyecto;
  const losas: Record<string, unknown>[] = [];
  for (const id of pedidas) {
    const losa = proyecto.modelo.losas!.find((x) => x.id === id)!;
    const p = proponerVigasBorde(proyecto.modelo, id, ancho ?? 0.3, canto ?? losa.espesor);
    if ("error" in p) {
      losas.push({ losa: id, error: p.error });
      continue;
    }
    losas.push({ losa: id, seccion: p.seccion.id, ...(p.nueva ? { seccionNueva: p.seccion } : {}), vigas: p.vigas.map((v) => ({ id: v.id, puntos: v.puntos, regla: v.regla, ...(v.pilares.length ? { pilares: v.pilares } : {}) })), ...(p.avisos.length ? { avisos: p.avisos } : {}) });
    // Las de cada losa, sobre el proyecto con las de las anteriores: sus ids y su sección no se repiten
    const op = operacionVigasBorde(proyecto.modelo, p);
    if (!op) continue;
    const r = aplicar(proyecto, op);
    if (!r.ok) return { codigo: CODIGO.errores, json: { orden, ok: false, escrito: false, losas, ...listaDiagnosticos(r.errores) } };
    proyecto = r.proyecto;
  }
  const json: Record<string, unknown> = { orden, ok: true, losas };
  if (!a.banderas.has("escribir") || proyecto === l.proyecto) {
    json.escrito = false;
    return { codigo: CODIGO.bien, json };
  }
  writeFileSync(`${l.ruta}.bak`, readFileSync(l.ruta));
  writeFileSync(l.ruta, serializar(proyecto), "utf8");
  // La huella del modelo que se calcula (ZT: con la cimentación en el cálculo, si la pide), como `validar`
  const lc = conCalculo(l.ruta, proyecto);
  const c0 = compilar(lc.calculo.modelo, lc.calculo.opciones);
  const c = { ...c0, diagnosticos: diagnosticosCalculo(lc, c0.diagnosticos) } as typeof c0;
  Object.assign(json, { escrito: true, proyecto: rel(l.ruta), copia: rel(`${l.ruta}.bak`), huella: c.huella, valido: c.valido, ...listaDiagnosticos(c.diagnosticos.filter((x) => x.severidad === "error")) });
  return { codigo: CODIGO.bien, json };
}

/** Cifras significativas de la salida: null (todas) con --exacto. */
export function cifrasDe(argv: readonly string[]): number | null {
  if (argv.includes("--exacto")) return null;
  const i = argv.findIndex((x) => x === "--cifras" || x.startsWith("--cifras="));
  if (i < 0) return 6;
  const v = Number(argv[i]!.includes("=") ? argv[i]!.split("=")[1] : argv[i + 1]);
  return Number.isInteger(v) && v >= 1 && v <= 17 ? v : 6;
}
