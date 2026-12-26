/**
 * Compilador: modelo físico → modelo analítico del motor (C1: barras; C2: losas; C3: muros). Plan,
 * reglas y decisiones por defecto en `docs/fem3d/compilador.md`.
 *
 * Pasos, cada uno con sus diagnósticos (si alguno deja un error, la compilación no sigue):
 * 1. Campos desconocidos (`campos.ts`, A-1); esquema, referencias y cotas (`validar.ts`).
 * 2. Topología por planta con dos tolerancias (`topologia.ts`).
 * 2b. Vértices de los muros ajustados (`muros.ts`) y viguetas de los paños unidireccionales, con
 *     sus nudos (`unidireccional.ts`, C4): son nudos de C1 más para las losas y los muros.
 * 2c. Losas y muros: arreglo plano, estaciones de los muros, malla y su unión con pilares
 *     (huellas), vigas, apoyos y cargas, y rejilla de los muros (`losas.ts`, `muros.ts`).
 * 3. Barras con zonas rígidas y excentricidades, apoyos y diafragmas (`piezas.ts`).
 * 4. Numeración canónica de los nudos: por cota, x e y; los maestros de diafragma al final.
 * 5. Cargas y peso propio (`cargas.ts`), con el control «sin pérdidas» por caso.
 * 6. Mapeo físico ↔ analítico (`mapeo.ts`) y huella.
 *
 * Es puro (sin DOM ni IO) y nunca lanza: un dato no válido es un diagnóstico, y cualquier otra
 * excepción acaba en `compilador/error-interno`.
 */
import { Diagnosticos, MAX_IDS, type Diagnostico } from "../motor/diagnosticos.ts";
import { GRAVEDAD } from "../motor/modelo.ts";
import type { Apoyo, BarraAnalitica, CargaLamina, CargaNodal, CasoCarga, LaminaAnalitica, ModeloAnalitico, Muelle, NudoAnalitico, Restriccion, Vec3 } from "../motor/modelo.ts";
import { avisarAbacosUnidos, errorPilaresSinAbaco, resolverAbacos } from "./abacos.ts";
import { anchoUnion } from "./anchosVigas.ts";
import { construirCimentacion, hipotesisCimentacion, hipotesisTerrenoMuros, hipotesisTerrenoVigas } from "./cimentacion.ts";
import { resolverBordes } from "./bordes.ts";
import { hipotesisFabrica, MULTIPLICADORES_FABRICA, sinArriostrar } from "./fabrica.ts";
import { AVISO_FABRICANTE } from "../secciones/chapas.ts";
import { resolverViguetas } from "./vigueta.ts";
import { escalerasEnSismo, hipotesisEscalerasSismo, masaRellanos, unidas } from "./escaleraSismo.ts";
import { escalerasPedidas, hipotesisEscaleras, resolverEscaleras } from "./escaleras.ts";
import { hipotesisFaldones, resolverFaldones } from "./faldones.ts";
import { avisarEscalones, avisarPeraltadas } from "./desniveles.ts";
import { esHipotesisHorizontal, hipotesisSegundoOrden } from "./segundoOrden.ts";
import { calcularSismo, casosSismo, casosSismoDobles, hipotesisEspectro, hipotesisSismo } from "./sismo.ts";
import { masaEnNudos } from "./masaEnNudos.ts";
import { avisosNieve, hipotesisNieve } from "./nieve.ts";
import { hipotesisViento, resolverViento } from "./viento.ts";
import { excesoDelModelo } from "./accionesCaso.ts";
import { esCasoImperfeccion, hipotesisImperfeccion, resolverImperfeccion } from "./imperfeccion.ts";
import { avisarApoyosBandas } from "./bandas.ts";
import { camposDesconocidos } from "./campos.ts";
import { construirCargas, diferenciaResultantes, resultanteAnalitica, TOL_SIN_PERDIDAS } from "./cargas.ts";
import { resolverOpciones, type ModeloFisico, type OpcionesCompilacion, type OpcionesResueltas } from "./fisico.ts";
import { girosLibres } from "./girosLibres.ts";
import { CUANTO_ORDEN } from "./geometria2d.ts";
import { huellaDe } from "./huella.ts";
import { construirLosas, direccionEje1, pilaresSolapadosSinLosa, type Losas } from "./losas.ts";
import { VERSIONES_MALLADOR } from "./mallado.ts";
import type { Mapeo, NudoMapeado } from "./mapeo.ts";
import { ajustarMuros } from "./muros.ts";
import { barrasTorsionEquilibrio, construirPiezas, diafragmaDe, type BarraP, type Piezas, type Recta } from "./piezas.ts";
import { conPuntoFijo } from "./puntoFijo.ts";
import { construirTopologia, cotaNudo, ejeTramo, type Topologia } from "./topologia.ts";
import { cotaPlano, FILA_MINIMA, inclinarModelo, inclinarRecta, TOL_PLANOS, TRAMO_MINIMO_PILAR, type ModeloInclinado } from "./inclinacion.ts";
import { construirPanos, type PanosU } from "./unidireccional.ts";
import { formaValida, ordenarPoligonos, validar, type Contexto } from "./validar.ts";
import { pesoReticular, textoOrigenPp } from "./pesoForjado.ts";
import type { Vec2 } from "./fisico.ts";
import type { ModificadoresBarra } from "../elementos/barra.ts";
import { puntoEnRegion } from "./poligonos.ts";

/** Versión del compilador: entra en la huella, así que cambia cuando cambia su salida. */
export const VERSION_COMPILADOR = "LI5.1";

export interface EstadisticasCompilacion {
  nudos: number;
  barras: number;
  /** Láminas de las losas (C2) y de los muros (C3). */
  laminas: number;
  /** Láminas de los muros (C3). */
  laminasMuros: number;
  diafragmas: number;
  /** Huellas de pilar en losa (enlaces rígidos, C2-d). */
  huellas: number;
  /** Enlaces rígidos de las caras de las vigas con su eje (fase LV) y nudos de la losa que unen. */
  enlacesVigas: { enlaces: number; nudos: number };
  /**
   * Malla de las losas: jacobiano escalado mínimo, cuadriláteros bajo el umbral, láminas de la
   * rejilla alineada (H52) y plantillas de pilar.
   */
  /** `plantillasRefinadas`: las de pilares con las caras refinadas (F2). */
  malla: { jacobianoMin: number; bajos: number; laminasRejilla: number; plantillas: number; plantillasRefinadas: number };
  /** Muros (C3): relación de aspecto máxima de sus elementos, cuántos pasan de 4, y barras auxiliares (C3-e). */
  muros: { aspectoMax: number; altos: number; auxiliares: number };
  /**
   * Forjados (C4): paños unidireccionales, sus viguetas, los nudos que crean y las que sólo tienen un
   * apoyo; láminas de los ábacos de los reticulares.
   */
  forjados: { panos: number; viguetas: number; nudosViguetas: number; voladizos: number; laminasAbaco: number };
  /** Peor error relativo del control «sin pérdidas» entre los casos (regla 3 del plan). */
  sinPerdidas: { fuerzas: number; momentos: number };
  /** Milisegundos de cada paso. */
  tiempos: Record<string, number>;
}

export type ResultadoCompilacion =
  | {
      valido: true;
      modelo: ModeloAnalitico;
      mapeo: Mapeo;
      diagnosticos: Diagnostico[];
      /** Hipótesis de modelado aplicadas, en texto, para la memoria de cálculo. */
      hipotesis: string[];
      huella: string;
      estadisticas: EstadisticasCompilacion;
    }
  | { valido: false; diagnosticos: Diagnostico[]; huella: string };

/**
 * Huella de la compilación (H13): SHA-256 del modelo físico canónico, las opciones resueltas y la
 * versión del compilador. Es la clave para reutilizar un modelo analítico o sus resultados.
 *
 * Canónico: las listas cuyo orden no significa nada (materiales, secciones, pilares, vigas, apoyos
 * y cargas, y los tramos de cada pilar) van ordenadas por id; las plantas, los casos y los puntos
 * de las vigas conservan el suyo. Así la huella no cambia al reordenar, como el modelo analítico.
 * Los ejes de replanteo no entran: son sólo del dibujo.
 */
export function huellaCompilacion(fisico: ModeloFisico, op: OpcionesResueltas): string {
  return huellaDe({ compilador: VERSION_COMPILADOR, mallador: VERSIONES_MALLADOR, fisico: fisicoCanonico(fisico), opciones: op });
}

function fisicoCanonico(f: ModeloFisico): unknown {
  if (typeof f !== "object" || f === null) return f;
  const clave = (x: unknown, campo = "id") => (typeof x === "object" && x !== null ? String((x as Record<string, unknown>)[campo]) : "");
  const ordenar = (v: unknown, campo = "id") => (Array.isArray(v) ? [...v].sort((a, b) => (clave(a, campo) < clave(b, campo) ? -1 : clave(a, campo) > clave(b, campo) ? 1 : 0)) : v);
  const r: Record<string, unknown> = { ...f };
  // Los ejes de replanteo son sólo del dibujo (I2): no cambian el modelo analítico
  delete r.ejes;
  // La procedencia de un pp o de un relleno sólo se informa (2026-11-05): no cambia el cálculo
  const sinProcedencia = (v: unknown): unknown => {
    if (typeof v !== "object" || v === null) return v;
    const o = { ...(v as Record<string, unknown>) };
    delete o.ppProcedencia;
    // La de un relleno: el objeto que tiene su peso
    if ("pesoAparente" in o || "pesoPieza" in o) delete o.procedencia;
    for (const k of ["relleno", "reticular"]) if (typeof o[k] === "object" && o[k] !== null) o[k] = sinProcedencia(o[k]);
    return o;
  };
  for (const k of ["losas", "panos"]) if (Array.isArray(r[k])) r[k] = (r[k] as unknown[]).map(sinProcedencia);
  for (const k of ["materiales", "secciones", "vigas", "barras", "apoyos", "cargas", "losas", "apoyosLineales", "bandas", "muros", "panos"]) if (r[k] !== undefined) r[k] = ordenar(r[k]);
  // Los ábacos de un reticular, por su vértice menor (C4): su orden no significa nada
  if (Array.isArray(r.losas))
    r.losas = (r.losas as unknown[]).map((l) => {
      const ret = typeof l === "object" && l !== null ? (l as Record<string, unknown>).reticular : undefined;
      if (typeof ret !== "object" || ret === null || !Array.isArray((ret as Record<string, unknown>).abacos)) return l;
      const ab = (ret as Record<string, unknown>).abacos as unknown[];
      if (!ab.every((p) => Array.isArray(p) && p.length > 0 && p.every((q) => Array.isArray(q) && q.length === 2 && q.every((x) => typeof x === "number")))) return l;
      return { ...(l as object), reticular: { ...(ret as object), abacos: ordenarPoligonos(ab as Vec2[][]) } };
    });
  r.pilares = Array.isArray(f.pilares)
    ? (ordenar(f.pilares) as unknown[]).map((p) => (typeof p === "object" && p !== null && Array.isArray((p as Record<string, unknown>).tramos) ? { ...p, tramos: ordenar((p as Record<string, unknown>).tramos, "planta") } : p))
    : f.pilares;
  return r;
}

/**
 * La huella que dará `compilar` con estos datos, sin compilar: "" si las opciones no se pueden
 * resolver, como en `compilar`. El visor la usa mientras compila (lo que sólo necesita el modelo
 * físico se dibuja antes).
 */
export function huellaSinCompilar(fisico: ModeloFisico, opciones: OpcionesCompilacion = {}): string {
  try {
    return huellaCompilacion(fisico, resolverOpciones(opciones));
  } catch {
    return "";
  }
}

export function compilar(fisico: ModeloFisico, opciones: OpcionesCompilacion = {}): ResultadoCompilacion {
  let huella = "";
  // A2-61: la forma del modelo, antes de su huella y de resolverlo (sin el esquema de la CLI, un
  // elemento null o una lista que no lo es acababa en compilador/error-interno)
  const forma = new Diagnosticos();
  if (!formaValida(fisico, forma)) return { valido: false, huella, diagnosticos: forma.lista };
  try {
    const op = resolverOpciones(opciones);
    huella = huellaCompilacion(fisico, op);
    return compilarModelo(fisico, op, huella, opciones);
  } catch (e) {
    const texto = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    return {
      valido: false,
      huella,
      diagnosticos: [
        {
          codigo: "compilador/error-interno",
          severidad: "error",
          mensaje: `El compilador no ha podido convertir el modelo (${texto}). Es un fallo del compilador: el modelo físico ya se había comprobado.`,
        },
      ],
    };
  }
}

const ahora = () => performance.now();

function compilarModelo(fisico: ModeloFisico, op: OpcionesResueltas, huella: string, opciones: OpcionesCompilacion): ResultadoCompilacion {
  const diag = new Diagnosticos();
  const tiempos: Record<string, number> = {};
  let t0 = ahora();
  const marca = (fase: string) => {
    const t = ahora();
    tiempos[fase] = t - t0;
    t0 = t;
  };
  const fallo = (): ResultadoCompilacion => ({ valido: false, diagnosticos: diag.lista, huella });

  camposDesconocidos(fisico, opciones, diag);
  // MA2: los ábacos en los pilares y los que se tocan, unidos, antes de validar
  // UN: antes, la T de los forjados de vigueta de hormigón dados por sus medidas
  const abacos = resolverAbacos(resolverViguetas(fisico), op.tamanoMalla / 2, op.epsGeom);
  avisarAbacosUnidos(abacos.porLosa, op.tamanoMalla / 2, diag);
  // MA4: las cargas de borde, en lineales por los tramos del borde que las llevan
  // VC: las cargas por m² de los faldones, en sus barras y vigas
  // VS1: el viento del programa, en sus casos y sus cargas (si no se puede, `validar` dice por qué)
  // ES: las escaleras, en las cargas que pasan al edificio (si no se puede, `validar` dice por qué)
  const escaleras = resolverEscaleras(resolverBordes(abacos.modelo, op.epsSnap).modelo);
  for (const e of escaleras.calculadas) for (const a of e.avisos) diag.aviso(a.codigo, a.mensaje, a.ids);
  const viento = resolverViento(resolverFaldones(escaleras.modelo).modelo);
  for (const a of viento.calculo?.avisos ?? []) diag.aviso(a.codigo, a.mensaje, a.ids);
  const delViento = new Set(viento.calculo?.viento ? (viento.modelo.cargas ?? []).filter((c) => viento.calculo!.viento!.casos.includes(c.caso)).map((c) => c.id) : []);
  // IG: detrás de los del viento, los casos de la imperfección geométrica global (sin cargas en el
  // modelo físico: en el analítico, derivados de su caso vertical)
  const imperfeccion = resolverImperfeccion(viento.modelo);
  for (const a of imperfeccion.calculo.avisos) diag.aviso(a.codigo, a.mensaje, a.ids);
  const resuelto = imperfeccion.modelo;
  const ctx = validar(resuelto, op, diag);
  // AC-d: un reticular lleva un ábaco en cada pilar (detrás de la validación, para que sus errores vayan antes)
  if (ctx) errorPilaresSinAbaco(abacos.modelo, abacos.porLosa, diag);
  // DN-b: los escalones entre forjados con desniveles distintos
  if (ctx && !diag.hayErrores) avisarEscalones(ctx, diag);
  if (ctx && !diag.hayErrores) avisarPeraltadas(ctx, diag);
  marca("validacion");
  if (!ctx || diag.hayErrores) return fallo();
  // F01, F02: antes de calcular, si las combinaciones pasan del máximo (las consultas las rechazan)
  const exceso = excesoDelModelo(resuelto, escalerasPedidas(resuelto) && unidas(escaleras.calculadas).length > 0);
  if (exceso) diag.aviso("combinaciones/demasiadas", `Sin combinaciones no hay comprobaciones, sólo resultados por caso: ${exceso.mensaje}.`, ctx.casos.filter((c) => c.accion?.tipo === "Q").map((c) => c.id).slice(0, MAX_IDS));
  // VS2: las masas del sismo, de los casos (con los del viento); sus errores ya los ha dado `validar`
  const calculoSismo = calcularSismo(resuelto);
  const sismo = calculoSismo?.masas ?? null;
  // VS3: el espectro y los casos del sismo no cambian el modelo analítico (son casos lógicos sobre los modos)
  const espectro = calculoSismo?.espectro ?? null;
  for (const a of calculoSismo?.avisos ?? []) diag.aviso(a.codigo, a.mensaje, a.ids);
  // La nieve: el ψ de sus casos frente a la altitud de la obra (sus cargas las pone el usuario)
  for (const a of avisosNieve(resuelto)) diag.aviso(a.codigo, a.mensaje, a.ids);
  avisarApoyosBandas(ctx, diag);
  const topo = construirTopologia(ctx, diag);
  marca("topologia");
  if (diag.hayErrores) return fallo();
  // Muros ajustados antes que las viguetas, para que sus nudos no los muevan (C4)
  const puntosMuros = ctx.muros.length ? ajustarMuros(ctx, topo, diag) : [];
  if (!puntosMuros || diag.hayErrores) return fallo();
  const panos = construirPanos(ctx, topo, puntosMuros, diag);
  marca("panos");
  if (diag.hayErrores) return fallo();
  const losas = construirLosas(ctx, topo, ctx.cargas, diag, puntosMuros, panos);
  marca("losas");
  if (diag.hayErrores) return fallo();
  const piezas = construirPiezas(ctx, topo, losas, diag, panos);
  // Fase LC: los muelles de las losas de cimentación y, con lo horizontal coartado, sus apoyos
  const cimentacion = construirCimentacion(ctx, topo, losas, piezas);
  marca("piezas");
  // A2-35: al final, lo que no ha parado antes otro error (en una planta con losa ya lo es)
  if (!diag.hayErrores) pilaresSolapadosSinLosa(ctx, topo, diag);
  if (diag.hayErrores) return fallo();
  avisarDintelesEnDiafragma(ctx, diag);
  // Fase LI: lo que sube cada nudo hasta el plano de su losa inclinada
  const subidas = ctx.inclinacion ? subidasNudos(ctx, topo, losas, diag) : null;
  if (diag.hayErrores) return fallo();

  // Numeración canónica: por cota, x e y (no depende del orden de la entrada)
  const zDe = (n: number) => cotaNudo(ctx, topo.nudos[n]!);
  // Por coordenadas cuantizadas a CUANTO_ORDEN y luego por orden de creación: dos nudos con la misma
  // x salvo un ulp (el seno de un giro difiere entre V8 y JSC, COM-12) se ordenan por su y en los
  // dos motores, y dos en el mismo sitio (la base de un pilar y la de un muro) no cambian de orden
  // por un ulp al trasladar o girar la planta
  const qx = (n: number) => Math.round(topo.nudos[n]!.x / CUANTO_ORDEN);
  const qy = (n: number) => Math.round(topo.nudos[n]!.y / CUANTO_ORDEN);
  const orden = topo.nudos
    .map((_, i) => i)
    .sort((a, b) => zDe(a) - zDe(b) || qx(a) - qx(b) || qy(a) - qy(b) || a - b);
  const nuevo = new Int32Array(topo.nudos.length);
  orden.forEach((n, i) => (nuevo[n] = i));
  const nudos: NudoAnalitico[] = [];
  const mapNudos: NudoMapeado[] = [];
  const usados = new Map<string, number>();
  const idUnico = (base: string) => {
    const k = usados.get(base) ?? 0;
    usados.set(base, k + 1);
    return k === 0 ? base : `${base}#${k + 1}`;
  };
  for (const n of orden) {
    const nd = topo.nudos[n]!;
    const planta = ctx.plantas[nd.k]!.id;
    nudos.push({ id: idUnico(`${planta}:${nd.x.toFixed(3)},${nd.y.toFixed(3)}`), x: nd.x, y: nd.y, z: zDe(n) });
    mapNudos.push({ fisicos: [...nd.fisicos].sort(), planta });
  }
  // Maestros de diafragma: en el centro de los nudos de su planta (sumados en orden canónico)
  const restricciones: Restriccion[] = [];
  const mapRestr: Mapeo["restricciones"] = [];
  for (const d of [...piezas.diafragmas].sort((a, b) => ctx.cotas[a.k]! - ctx.cotas[b.k]!)) {
    const esclavos = d.nudos.map((n) => nuevo[n]!).sort((a, b) => a - b);
    let sx = 0;
    let sy = 0;
    for (const n of esclavos) {
      sx += nudos[n]!.x;
      sy += nudos[n]!.y;
    }
    const planta = ctx.plantas[d.k]!.id;
    nudos.push({ id: `${planta}:maestro`, x: sx / esclavos.length, y: sy / esclavos.length, z: ctx.cotas[d.k]! });
    mapNudos.push({ fisicos: [], planta, maestro: true });
    restricciones.push({ tipo: "diafragma", id: `${planta}:diafragma`, maestro: nudos.length - 1, esclavos });
    mapRestr.push({ planta });
  }
  // Huellas de los pilares en las losas (C2-d): enlace rígido con maestro en el nudo del pilar
  for (const h of [...losas.huellas].sort((a, b) => ctx.cotas[a.k]! - ctx.cotas[b.k]! || (a.pilar < b.pilar ? -1 : a.pilar > b.pilar ? 1 : 0))) {
    const planta = ctx.plantas[h.k]!.id;
    restricciones.push({ tipo: "enlace-rigido", id: `${h.pilar}@${h.rampa ?? planta}:huella`, maestro: nuevo[h.maestro]!, esclavos: h.esclavos.map((n) => nuevo[n]!).sort((a, b) => a - b) });
    mapRestr.push({ planta, pilar: h.pilar });
  }
  // Caras de las vigas (fase LV): los nudos de la losa en ellas, con maestro en su eje
  const cuentaEnlace = new Map<string, number>();
  for (const h of [...losas.enlacesVigas].sort((a, b) => ctx.cotas[a.k]! - ctx.cotas[b.k]! || nuevo[a.maestro]! - nuevo[b.maestro]!)) {
    const planta = ctx.plantas[h.k]!.id;
    const base = `${h.viga}@${planta}:cara`;
    const i = (cuentaEnlace.get(base) ?? 0) + 1;
    cuentaEnlace.set(base, i);
    restricciones.push({ tipo: "enlace-rigido", id: `${base}${i}`, maestro: nuevo[h.maestro]!, esclavos: h.esclavos.map((n) => nuevo[n]!).sort((a, b) => a - b) });
    mapRestr.push({ planta, viga: h.viga });
  }
  // Huellas de las vigas que acaban en un muro fuera de su plano (C3-i)
  for (const h of [...losas.huellasVigas].sort((a, b) => ctx.cotas[a.k]! - ctx.cotas[b.k]! || nuevo[a.maestro]! - nuevo[b.maestro]!)) {
    const planta = ctx.plantas[h.k]!.id;
    restricciones.push({ tipo: "enlace-rigido", id: `${h.viga}@${planta}:huella-muro`, maestro: nuevo[h.maestro]!, esclavos: h.esclavos.map((n) => nuevo[n]!).sort((a, b) => a - b) });
    mapRestr.push({ planta, viga: h.viga });
  }
  // Fase MD3: las barras que descansan en lo que cruzan, con sus giros libres salvo el de su eje
  const cuentaArt = new Map<string, number>();
  for (const x of [...topo.barras.articulaciones].sort((a, b) => nuevo[a.esclavo]! - nuevo[b.esclavo]!)) {
    const i = (cuentaArt.get(x.barra) ?? 0) + 1;
    cuentaArt.set(x.barra, i);
    restricciones.push({ tipo: "articulacion", id: `${x.barra}:descansa${i}`, maestro: nuevo[x.maestro]!, esclavos: [nuevo[x.esclavo]!], eje: x.eje });
    mapRestr.push({ planta: ctx.plantas[topo.nudos[x.esclavo]!.k]!.id, barra: x.barra });
  }
  // Fase ZT2: las zapatas comunes de los muros, toda su base como un sólido rígido
  for (const x of cimentacion.porMuro) {
    if (!x.enlace) continue;
    const planta = ctx.plantas[x.enlace.k]!.id;
    if (x.enlace.esclavos.length) {
      restricciones.push({ tipo: "enlace-rigido", id: `${x.muro}@${planta}:zapata-comun`, maestro: nuevo[x.enlace.maestro]!, esclavos: x.enlace.esclavos.map((n) => nuevo[n]!).sort((a, b) => a - b) });
      mapRestr.push({ planta, muro: x.muro });
    }
  }
  // Láminas (C2), ya en orden canónico; su id, la losa y el orden dentro de ella
  const cuenta = new Map<string, number>();
  // LI2: los nudos que una rampa comparte con la planta de debajo están en otra cota. Mientras el
  // modelo está «en planta» (las cargas y su control), sus láminas llevan en su lugar un clon en la
  // cota de la planta de la rampa, al final de los nudos; `inclinarModelo` lo baja hasta el nudo de
  // verdad y después se deshace
  const clones = new Map<number, number>();
  const dzClones: number[] = [];
  const nudosSinClones = nudos.length;
  const nudoLamina = (lc: Contexto["losas"][number], n: number): number => {
    const nd = topo.nudos[n]!;
    const kr = ctx.planta.get(lc.losa.planta)!;
    if (!lc.rampa || nd.rampa !== undefined || nd.k === kr) return nuevo[n]!;
    let c = clones.get(nuevo[n]!);
    if (c === undefined) {
      const real = nudos[nuevo[n]!]!;
      nudos.push({ id: `${real.id}:clon`, x: real.x, y: real.y, z: ctx.cotas[kr]! });
      mapNudos.push({ fisicos: [], planta: ctx.plantas[kr]!.id });
      dzClones.push(real.z - ctx.cotas[kr]!);
      clones.set(nuevo[n]!, (c = nudos.length - 1));
    }
    return c;
  };
  const laminas: LaminaAnalitica[] = losas.laminas.map((l) => {
    const lc = ctx.losas[l.losa]!;
    const k = (cuenta.get(lc.losa.id) ?? 0) + 1;
    cuenta.set(lc.losa.id, k);
    const [ex, ey] = direccionEje1(lc.losa.eje1 ?? 0);
    const r: LaminaAnalitica = { id: `${lc.losa.id}:${k}`, nudos: l.nudos.map((n) => nudoLamina(lc, n)) as unknown as LaminaAnalitica["nudos"], material: lc.material, eje1: [ex, ey, 0] };
    // Zona aligerada de un reticular (C4-h): sus multiplicadores y su ν
    const ret = lc.reticular;
    if (ret && !l.abaco) return { ...r, material: { ...lc.material, nu: ret.nu }, multiplicadores: ret.multiplicadores };
    // Ábaco de un reticular «uniforme» (CY3)
    if (ret?.abaco && l.abaco) return { ...r, material: { ...lc.material, nu: ret.abaco.nu }, multiplicadores: ret.abaco.multiplicadores };
    return r;
  });
  // Láminas de los muros (C3), tras las de las losas: eje 1 horizontal a lo largo del tramo
  for (const lm of losas.muros) {
    const mw = ctx.muros[lm.w]!;
    const k = (cuenta.get(mw.muro.id) ?? 0) + 1;
    cuenta.set(mw.muro.id, k);
    laminas.push({ id: `${mw.muro.id}:${k}`, nudos: lm.nudos.map((n) => nuevo[n]!) as unknown as LaminaAnalitica["nudos"], material: mw.material, eje1: [lm.eje1[0], lm.eje1[1], 0], ...(mw.fabrica ? { multiplicadores: MULTIPLICADORES_FABRICA } : {}) });
  }

  // Barras con offsets (del nudo al extremo del tramo flexible)
  const offset = (p: Vec3, n: number): Vec3 | undefined => {
    const X = nudos[nuevo[n]!]!;
    const d: Vec3 = [p[0] - X.x, p[1] - X.y, p[2] - X.z];
    return d[0] === 0 && d[1] === 0 && d[2] === 0 ? undefined : d;
  };
  // Modificadores de rigidez (D4): los de todos los materiales y, encima, los del material de la barra.
  // En los tramos con torsión de equilibrio (C4-k), la torsión no se reduce
  const equilibrio = new Set([...(op.torsionEquilibrio ? barrasTorsionEquilibrio(ctx, topo, piezas, panos) : [])].map((i) => piezas.barras[i]!));
  // RV-a: la flexión de las vigas planas en un reticular «uniforme»
  const planas = op.rigidezVigasPlanas < 1 ? vigasPlanasEnReticular(ctx, losas, piezas) : new Set<BarraP>();
  const modificadoresDe = (b: BarraP): ModificadoresBarra | undefined => {
    if (b.zapata) return undefined;
    const g = op.modificadores[b.tipo === "pilar" ? "pilares" : b.tipo === "vigueta" ? "viguetas" : b.tipo === "barra" ? "barras" : "vigas"];
    const m: ModificadoresBarra = { ...g?.todos, ...g?.[b.material] };
    // MD-j: un 1 es no llevarlo (el axil ×2 de los pilares no va con los de madera)
    if (b.material === "madera") for (const k of Object.keys(m) as (keyof ModificadoresBarra)[]) if (m[k] === 1) delete m[k];
    if (equilibrio.has(b) && m.J !== undefined && m.J < 1) delete m.J;
    if (planas.has(b)) m.Iy = (m.Iy ?? 1) * op.rigidezVigasPlanas;
    return Object.keys(m).length ? m : undefined;
  };
  // LI7: una viga que va con una rampa. Sus nudos propios bajan a su plano como los de la malla de la
  // rampa; los demás (el que parte un pilar, el de un pilar o una viga de una de las dos plantas) ya
  // están en su cota, que puede no ser la del plano. Mientras el modelo está «en planta», la barra
  // lleva en su lugar un clon en la cota de la planta de la rampa, que `inclinarModelo` baja al plano;
  // después se deshace, y lo que separa el plano del nudo de verdad pasa al offset de la barra
  const clonesBarra = new Map<string, number>();
  const saltoClon = new Map<number, number>();
  const nudoBarra = (b: BarraP, n: number): number => {
    if (b.rampa === undefined) return nuevo[n]!;
    const nd = topo.nudos[n]!;
    if (nd.rampa === b.rampa && nd.z === undefined) return nuevo[n]!;
    const clave = `${b.rampa}|${n}`;
    let c = clonesBarra.get(clave);
    if (c === undefined) {
      const lc = ctx.losas[b.rampa]!;
      const zk = ctx.cotas[ctx.planta.get(lc.losa.planta)!]!;
      const real = nudos[nuevo[n]!]!;
      const zp = cotaPlano(lc.plano!, real.x, real.y);
      nudos.push({ id: `${real.id}:clon-viga`, x: real.x, y: real.y, z: zk });
      mapNudos.push({ fisicos: [], planta: lc.losa.planta });
      dzClones.push(zp - zk);
      clonesBarra.set(clave, (c = nudos.length - 1));
      clones.set(-1 - c, c);
      saltoClon.set(c, zp - real.z);
      realDeClon.set(c, nuevo[n]!);
    }
    return c;
  };
  const realDeClon = new Map<number, number>();
  const offsetDe = (p: Vec3, c: number): Vec3 | undefined => {
    const X = nudos[c]!;
    const d: Vec3 = [p[0] - X.x, p[1] - X.y, p[2] - X.z];
    return d[0] === 0 && d[1] === 0 && d[2] === 0 ? undefined : d;
  };
  const barras: BarraAnalitica[] = piezas.barras.map((b) => {
    const [ci, cj] = [nudoBarra(b, b.i), nudoBarra(b, b.j)];
    const r: BarraAnalitica = { id: b.id, nudos: [ci, cj], seccion: b.seccion, vz: b.vz };
    const di = b.rampa === undefined ? offset(b.ip, b.i) : offsetDe(b.ip, ci);
    const dj = b.rampa === undefined ? offset(b.jp, b.j) : offsetDe(b.jp, cj);
    if (di || dj) r.offsets = { ...(di ? { i: di } : {}), ...(dj ? { j: dj } : {}) };
    if (b.liberaciones) r.liberaciones = b.liberaciones;
    if (b.empotramiento) r.empotramiento = b.empotramiento;
    const m = modificadoresDe(b);
    if (m) r.modificadores = m;
    return r;
  });
  const apoyos: Apoyo[] = [...piezas.apoyos]
    .map(([n, c]) => ({ nudo: nuevo[n]!, coartados: c as unknown as Apoyo["coartados"] }))
    .sort((a, b) => a.nudo - b.nudo);
  const muelles: Muelle[] = [...cimentacion.muelles]
    .map(([n, k]) => ({ n: nuevo[n]!, k }))
    .sort((a, b) => a.n - b.n)
    .map(({ n, k }) => ({ id: `${nudos[n]!.id}:balasto`, nudos: [n] as const, k: [k[0], k[1], k[2], 0, 0, 0] }));
  // Fase ZT2: el terreno bajo los muros, un muelle 6×6 por nudo de su base (en una esquina, la suma de sus tramos)
  if (cimentacion.porMuro.length) {
    const K = new Map<number, number[]>();
    const sumar = (n: number, k3: readonly number[]) => {
      let M = K.get(nuevo[n]!);
      if (!M) K.set(nuevo[n]!, (M = new Array<number>(36).fill(0)));
      for (let g = 0; g < 3; g++) for (let h = 0; h < 3; h++) M[6 * (2 + g) + 2 + h]! += k3[3 * g + h]!;
    };
    for (const x of cimentacion.porMuro) {
      if (x.enlace) sumar(x.enlace.maestro, x.enlace.K);
      for (const t of x.tramos) t.nudos.forEach((n, j) => sumar(n, t.K[j]!));
    }
    for (const [n, k] of [...K].sort((a, b) => a[0] - b[0])) muelles.push({ id: `${nudos[n]!.id}:zapata`, nudos: [n], k });
  }
  marca("numeracion");

  // Cargas, respecto al centro del modelo
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const n of nudos) {
    [n.x, n.y, n.z].forEach((v, c) => {
      min[c] = Math.min(min[c]!, v);
      max[c] = Math.max(max[c]!, v);
    });
  }
  const centro: Vec3 = nudos.length ? [(min[0]! + max[0]!) / 2, (min[1]! + max[1]!) / 2, (min[2]! + max[2]!) / 2] : [0, 0, 0];
  // Fase LI: las barras (fase BN) con un extremo en una losa inclinada, ya en su sitio: sus cargas van por
  // su longitud, sus estaciones y sus ejes reales, aparte de las demás, que se calculan en plano
  if (subidas) sinApoyarEnInclinadas(topo, piezas, subidas, diag);
  if (diag.hayErrores) return fallo();
  const rectasInclinadas = subidas ? inclinarBarras(ctx, topo, piezas, subidas, diag) : null;
  if (diag.hayErrores) return fallo();
  const cargas = construirCargas(ctx, topo, piezas, losas, centro, diag, panos, rectasInclinadas);
  marca("cargas");
  if (diag.hayErrores) return fallo();
  const casos: CasoCarga[] = ctx.casos.map((c, k) => {
    // IG: un caso de la imperfección, derivado de su caso vertical: θ·P en cada nudo, en su dirección
    // F10: con `signo`, la inclinación va en su sentido (la combinación la pone con el factor de su origen,
    // como a una nocional con sus cargas escritas, que ya lo llevan); sin él, hacia +, y el factor la invierte
    if (esCasoImperfeccion(c)) return { id: c.id, derivado: { de: c.accion!.derivadoDe!, gdl: c.accion!.direccion === "Y" ? 1 : 0, factor: (c.accion!.signo ?? 1) * c.accion!.inclinacion! } };
    const cc = cargas.casos[k]!;
    const nodales = [...cc.nodales]
      .map(([n, f]) => ({ nudo: nuevo[n]!, f: f as unknown as readonly [number, number, number, number, number, number] }))
      .sort((a, b) => a.nudo - b.nudo);
    const enLaminas: CargaLamina[] = [
      ...[...cc.laminas].map(([l, q]): [number, CargaLamina] => [l, { tipo: "superficie", lamina: l, ejes: "global", q: [q[0]!, q[1]!, q[2]!] }]),
      ...[...cc.laminasNodos].map(([l, q]): [number, CargaLamina] => [l, { tipo: "superficie", lamina: l, ejes: "global", q: q.map((v) => [v[0]!, v[1]!, v[2]!] as const) as unknown as readonly [Vec3, Vec3, Vec3, Vec3] }]),
    ]
      .sort((a, b) => a[0] - b[0])
      .map(([, cl]) => cl);
    return { id: c.id, ...(nodales.length ? { nodales } : {}), ...(cc.barras.length ? { barras: cc.barras } : {}), ...(enLaminas.length ? { laminas: enLaminas } : {}) };
  });
  const plano: ModeloAnalitico = {
    nudos,
    barras,
    ...(laminas.length ? { laminas } : {}),
    ...(muelles.length ? { muelles } : {}),
    apoyos,
    restricciones,
    casos,
    // VS2: los casos que hacen de masa en el análisis modal, con su fracción
    ...(sismo ? { modal: { masas: sismo.casos.filter((c) => c.fraccion > 0).map((c) => ({ caso: c.caso, fraccion: c.fraccion })) } } : {}),
  };

  // Sin pérdidas: resultante física = analítica, por caso
  const sinPerdidas = { fuerzas: 0, momentos: 0 };
  ctx.casos.forEach((c, k) => {
    const err = diferenciaResultantes(cargas.fisicas[k]!, resultanteAnalitica(plano, k, centro));
    sinPerdidas.fuerzas = Math.max(sinPerdidas.fuerzas, err.fuerzas);
    sinPerdidas.momentos = Math.max(sinPerdidas.momentos, err.momentos);
    if (err.fuerzas > TOL_SIN_PERDIDAS || err.momentos > TOL_SIN_PERDIDAS) {
      diag.error(
        "cargas/perdidas",
        `En el caso ${c.id}, las cargas analíticas no reproducen las físicas: error relativo ${err.fuerzas.toExponential(2)} en fuerzas y ${err.momentos.toExponential(2)} en momentos (tolerancia ${TOL_SIN_PERDIDAS}). Es un fallo del compilador.`,
        [c.id],
        err,
      );
    }
  });
  marca("sinPerdidas");
  if (diag.hayErrores) return fallo();

  // Fase LI: cada nudo, a su cota. Lo de arriba (la malla, las uniones, las cargas y su control) se ha
  // hecho con las losas en el plano de su planta; aquí el modelo se inclina sin cambiar la resultante
  // de las cargas (las de los pilares y los muros, que crecen con ellos, aparte; las de las barras
  // inclinadas se añaden después, con su propio control)
  let modelo = plano;
  let creceBarra: ModeloInclinado["barras"] | null = null;
  if (subidas?.some((v) => v !== 0)) {
    const dz = new Float64Array(nudos.length);
    subidas.forEach((v, n) => (dz[nuevo[n]!] = v));
    dzClones.forEach((v, i) => (dz[nudosSinClones + i] = v));
    const esPilar = piezas.barras.map((b) => b.tipo === "pilar");
    const inclinado = inclinarModelo(plano, dz, esPilar, losas.laminas.length);
    modelo = inclinado.modelo;
    creceBarra = inclinado.barras;
    // A4-2: un faldón que sube hasta la planta de encima (o una rampa escrita en la planta de abajo,
    // subiendo) deja al tramo de pilar de encima sin altura o invertido: no es una estructura
    (modelo.barras ?? []).forEach((b, i) => {
      if (!esPilar[i] || (dz[b.nudos[0]] === 0 && dz[b.nudos[1]] === 0)) return;
      const libre = modelo.nudos[b.nudos[1]]!.z + (b.offsets?.j?.[2] ?? 0) - (modelo.nudos[b.nudos[0]]!.z + (b.offsets?.i?.[2] ?? 0));
      if (libre >= TRAMO_MINIMO_PILAR) return;
      const pieza = piezas.barras[i]!.pieza;
      diag.error(
        "pilar/sin-altura-bajo-inclinada",
        `El pilar ${pieza} se queda con ${libre > 0 ? `${(100 * libre).toFixed(0)} cm de` : "un"} tramo libre${libre > 0 ? "" : " nulo o invertido"} (${b.id}): una losa inclinada sube su nudo hasta la planta de encima o la pasa. Un faldón no puede llegar a la planta de encima donde hay un pilar que sigue; si es una rampa, se escribe en la planta de arriba, con el punto bajo de su plano en la de debajo.`,
        [pieza],
      );
    });
    if (diag.hayErrores) return fallo();
    // Fuera, lo que `inclinarModelo` deja por metro real: los pilares
    const sinLoQueCrece = (m: ModeloAnalitico): ModeloAnalitico => ({
      ...m,
      casos: m.casos.map((c) => ({ ...c, barras: c.barras?.filter((cb) => !esPilar[cb.barra]), laminas: c.laminas?.filter((cl) => cl.lamina < losas.laminas.length) })),
    });
    const [a, b] = [sinLoQueCrece(plano), sinLoQueCrece(modelo)];
    // Las fuerzas y el momento de eje vertical no dependen de la cota; los otros dos momentos, sí
    const sinCota = (r: ReturnType<typeof resultanteAnalitica>) => ({ ...r, M: [0, 0, r.M[2]!] as typeof r.M });
    ctx.casos.forEach((c, k) => {
      if (esCasoImperfeccion(c)) return;
      const err = diferenciaResultantes(sinCota(resultanteAnalitica(a, k, centro)), sinCota(resultanteAnalitica(b, k, centro)));
      if (err.fuerzas > TOL_SIN_PERDIDAS || err.momentos > TOL_SIN_PERDIDAS)
        diag.error("cargas/perdidas", `En el caso ${c.id}, inclinar las losas ha cambiado la resultante de las cargas: error relativo ${err.fuerzas.toExponential(2)} en fuerzas y ${err.momentos.toExponential(2)} en el momento de eje vertical. Es un fallo del compilador.`, [c.id], err);
    });
    if (diag.hayErrores) return fallo();
    if (cargas.inclinadas) {
      // Las cargas de las barras inclinadas, sobre el modelo ya inclinado, y su control sin pérdidas, con
      // los tres momentos: las físicas también son de la barra en su sitio
      const suyas: CasoCarga[] = cargas.inclinadas.casos.map((c, k) => ({
        id: ctx.casos[k]!.id,
        ...(c.nodales.size ? { nodales: [...c.nodales].map(([n, f]) => ({ nudo: nuevo[n]!, f: f as unknown as CargaNodal["f"] })).sort((a, b) => a.nudo - b.nudo) } : {}),
        ...(c.barras.length ? { barras: c.barras } : {}),
      }));
      const solas: ModeloAnalitico = { ...modelo, casos: suyas };
      ctx.casos.forEach((c, k) => {
        const err = diferenciaResultantes(cargas.inclinadas!.fisicas[k]!, resultanteAnalitica(solas, k, centro));
        sinPerdidas.fuerzas = Math.max(sinPerdidas.fuerzas, err.fuerzas);
        sinPerdidas.momentos = Math.max(sinPerdidas.momentos, err.momentos);
        if (!(err.fuerzas <= TOL_SIN_PERDIDAS && err.momentos <= TOL_SIN_PERDIDAS))
          diag.error("cargas/perdidas", `En el caso ${c.id}, las cargas analíticas de las barras que llegan a una losa inclinada no reproducen las físicas: error relativo ${err.fuerzas.toExponential(2)} en fuerzas y ${err.momentos.toExponential(2)} en momentos (tolerancia ${TOL_SIN_PERDIDAS}). Es un fallo del compilador.`, [c.id], err);
      });
      if (diag.hayErrores) return fallo();
      modelo = { ...modelo, casos: modelo.casos.map((c, k) => sumarCaso(c, suyas[k]!)) };
    }
    // Los ejes de la sección de una barra girada, los de la barra en su sitio (los mismos que los de sus cargas)
    if (rectasInclinadas?.size)
      modelo = { ...modelo, barras: modelo.barras!.map((b, i) => (piezas.barras[i]!.tipo === "barra" && rectasInclinadas.has(piezas.barras[i]!.pieza) ? { ...b, vz: rectasInclinadas.get(piezas.barras[i]!.pieza)!.ez } : b)) };
    avisarEmpujeEnDiafragma(ctx, topo, piezas, subidas, diag);
    // LI2: los clones, ya sobre sus nudos de verdad, se deshacen
    if (clones.size) {
      const real = new Map([...clones].flatMap(([n, c]) => (n >= 0 ? [[c, n] as const] : [])));
      // LI7: los de las vigas de rampa, con lo que separa el plano de su nudo en el offset
      const alReal = (b: BarraAnalitica): BarraAnalitica => {
        if (!b.nudos.some((n) => realDeClon.has(n))) return b;
        const mover = (n: number, d: Vec3 | undefined): Vec3 | undefined => {
          const dz = saltoClon.get(n);
          if (dz === undefined || Math.abs(dz) < 1e-9) return d;
          return [d?.[0] ?? 0, d?.[1] ?? 0, (d?.[2] ?? 0) + dz];
        };
        const [oi, oj] = [mover(b.nudos[0], b.offsets?.i), mover(b.nudos[1], b.offsets?.j)];
        const { offsets: _, ...resto } = b;
        return { ...resto, nudos: [realDeClon.get(b.nudos[0]) ?? b.nudos[0], realDeClon.get(b.nudos[1]) ?? b.nudos[1]], ...(oi || oj ? { offsets: { ...(oi ? { i: oi } : {}), ...(oj ? { j: oj } : {}) } } : {}) };
      };
      modelo = {
        ...modelo,
        nudos: modelo.nudos.slice(0, nudosSinClones),
        ...(modelo.laminas ? { laminas: modelo.laminas.map((l) => (l.nudos.some((n) => real.has(n)) ? { ...l, nudos: l.nudos.map((n) => real.get(n) ?? n) as unknown as LaminaAnalitica["nudos"] } : l)) } : {}),
        ...(realDeClon.size && modelo.barras ? { barras: modelo.barras.map(alReal) } : {}),
      };
      mapNudos.length = nudosSinClones;
    }
  }

  // A4-1: una rampa tiene que quedar cosida a sus dos plantas. Un nudo de una costura está atado si lo
  // comparte con otra losa o un muro, con una barra, un apoyo, un muelle o un enlace rígido
  if (ctx.losas.some((l) => l.rampa)) {
    const atado = new Uint8Array(modelo.nudos.length);
    for (const b of modelo.barras ?? []) for (const n of b.nudos) atado[n] = 1;
    for (const a of modelo.apoyos ?? []) atado[a.nudo] = 1;
    for (const m of modelo.muelles ?? []) for (const n of m.nudos) atado[n] = 1;
    for (const x of modelo.restricciones ?? []) if (x.tipo === "enlace-rigido") for (const n of [x.maestro, ...x.esclavos]) atado[n] = 1;
    const deLosa = (i: number) => (i < losas.laminas.length ? losas.laminas[i]!.losa : -1);
    const laminasDe = new Map<number, Set<number>>();
    (modelo.laminas ?? []).forEach((l, i) => {
      for (const n of l.nudos) {
        let v = laminasDe.get(n);
        if (!v) laminasDe.set(n, (v = new Set()));
        v.add(deLosa(i));
      }
    });
    for (const li of ctx.losas.flatMap((l, i) => (l.rampa ? [i] : []))) {
      const lc = ctx.losas[li]!;
      const k = ctx.planta.get(lc.losa.planta)!;
      for (const p of [k, k + 1]) {
        const cs = losas.costurasRampa.filter((c) => c.li === li && c.p === p);
        const nombre = ctx.plantas[p]?.id ?? "de debajo";
        const cual = p === k ? "en su planta" : "en la planta de debajo";
        if (!cs.length) {
          diag.error("losa/rampa-sin-coser", `La rampa ${lc.losa.id} no tiene ningún lado entero en la cota de la planta ${nombre}: no se une a ella y quedaría en el aire por ese extremo. El lado ${p === k ? "alto" : "bajo"} de su contorno tiene que ser horizontal y estar justo en esa cota.`, [lc.losa.id]);
          continue;
        }
        let [libres, total] = [0, 0];
        for (const c of cs) {
          if (c.nudos === null) {
            libres = total = -1;
            break;
          }
          for (const n of c.nudos) {
            const nn = nuevo[n]!;
            total++;
            if (!atado[nn] && ![...(laminasDe.get(nn) ?? [])].some((x) => x !== li)) libres++;
          }
        }
        if (libres !== 0)
          diag.error(
            "losa/rampa-sin-coser",
            `La rampa ${lc.losa.id} no queda cosida ${cual} (${nombre}): ${libres < 0 ? "su lado no se ha podido trazar allí" : `${libres} de los ${total} nudos de su lado no encuentran una losa, una viga, un muro, un pilar ni un apoyo`}. Ese lado quedaría libre y la rampa, en voladizo desde el otro extremo. Lleve la losa de esa planta hasta el lado de la rampa (el hueco, justo con su contorno) o ponga en él una viga o un apoyo lineal.`,
            [lc.losa.id],
          );
      }
    }
    if (diag.hayErrores) return fallo();
  }

  // FA: lo que apoya en un muro de fábrica no puede depender de él para no moverse de lado
  const deFabrica = ctx.muros.filter((w) => w.fabrica).map((w) => w.muro.id);
  if (deFabrica.length) {
    const sueltos = sinArriostrar(modelo, (i) => {
      const lm = losas.muros[i - losas.laminas.length];
      return lm && ctx.muros[lm.w]!.fabrica ? ctx.muros[lm.w]!.muro.id : null;
    });
    if (sueltos.length) {
      const ids = [...new Set(sueltos.map((x) => x.muro))].sort();
      const plantas = ctx.plantas.map((p) => p.id).filter((p) => sueltos.some((x) => mapNudos[x.nudo]?.planta === p));
      diag.error(
        "muro/fabrica-sin-arriostrar",
        `Lo que apoya en ${ids.length === 1 ? "el muro de fábrica" : "los muros de fábrica"} ${ids.join(", ")}${plantas.length ? ` (${plantas.length === 1 ? "planta" : "plantas"} ${plantas.join(", ")})` : ""} no está sujeto de lado por nada más: sin la fábrica, el viento o el sismo lo moverían. El programa no cuenta con los muros de fábrica para arriostrar. Haga que suban pilares o muros de hormigón hasta ahí o, si es un casetón, quítelo del modelo y ponga su peso y su viento como cargas.`,
        ids,
        { plantas },
      );
      return fallo();
    }
  }

  // MD3: los giros que nadie sujeta en los nudos de las barras (una cumbre articulada, una hilera que rueda)
  const giros = girosLibres(modelo, piezas.barras.flatMap((b, i) => (b.tipo === "barra" ? [i] : [])));
  if (giros.length) modelo = { ...modelo, muelles: [...(modelo.muelles ?? []), ...giros.map((g) => g.muelle)] };

  const piezasMap: Record<string, number[]> = {};
  piezas.barras.forEach((b, i) => !b.auxiliar && (piezasMap[b.pieza] ??= []).push(i));
  const panoDeVigueta = new Map(panos.viguetas.map((v) => [v.id, ctx.panos[v.pano]!.pano.id] as const));
  const nudosPilar: Record<string, number> = {};
  for (const [clave, n] of topo.nudoPilar) {
    const at = clave.lastIndexOf("@");
    nudosPilar[`${clave.slice(0, at)}@${ctx.plantas[Number(clave.slice(at + 1))]!.id}`] = nuevo[n]!;
  }
  const apoyosMap: Record<string, number> = {};
  for (const [id, n] of topo.apoyoEn) apoyosMap[id] = nuevo[n]!;
  for (const [id, n] of losas.apoyosPuntuales) apoyosMap[id] = nuevo[n]!;
  // Fase LI: las estaciones de una pieza inclinada, por su longitud real (como las de las barras de BN)
  const estaciones = creceBarra ? estacionesReales(piezas.barras, piezasMap, creceBarra) : null;
  const mapeo: Mapeo = {
    nudos: mapNudos,
    barras: piezas.barras.map((b, i) => ({
      pieza: b.pieza,
      tipo: b.tipo,
      tramo: b.tramo,
      ...(b.trozo !== undefined ? { trozo: b.trozo } : {}),
      ...(b.tipo === "barra" && (piezas.barras.some((x) => x !== b && x.pieza === b.pieza) || topo.nudos[b.i]!.aire || topo.nudos[b.j]!.aire) ? { plantas: [ctx.barraDe.get(b.pieza)!.inicio.planta, ctx.barraDe.get(b.pieza)!.fin.planta] as const } : {}),
      s: estaciones?.get(i) ?? b.s,
      ...(b.auxiliar ? { auxiliar: true as const } : {}),
      ...(b.zapata ? { zapata: true as const } : {}),
      ...(b.tipo === "vigueta" ? { pano: panoDeVigueta.get(b.pieza)! } : {}),
      ...(equilibrio.has(b) ? { torsionEquilibrio: true as const } : {}),
    })),
    restricciones: mapRestr,
    piezas: piezasMap,
    nudosPilar,
    apoyos: apoyosMap,
  };
  const enVigas = [...losas.apoyosAViga].filter(([id, x]) => x.nudos.length && ctx.apoyosLineales.some((y) => y.id === id));
  if (enVigas.length) mapeo.apoyosEnVigas = Object.fromEntries(enVigas.map(([id, x]) => [id, x.nudos.map((n) => nuevo[n]!).sort((p, q) => p - q)]));
  if (losas.anchos.length) mapeo.anchos = losas.anchos.map((a) => ({ viga: a.viga, planta: ctx.plantas[a.k]!.id, b: a.b, poligono: a.poligono.map((q) => [q[0], q[1]]), ...(a.tira ? { tira: true as const } : {}) }));
  if (cimentacion.porLosa.length)
    mapeo.cimentacion = Object.fromEntries(
      cimentacion.porLosa.map((x) => {
        const lc = ctx.losas[x.losa]!;
        const ns = [...x.areas].map(([n, a]) => [nuevo[n]!, a] as const).sort((p, q) => p[0] - q[0]);
        const apoyos = [...x.apoyados].map((n) => nuevo[n]!).sort((p, q) => p - q);
        return [lc.losa.id, { balasto: lc.losa.cimentacion!.balasto, nudos: ns.map((v) => v[0]), areas: ns.map((v) => v[1]), ...(apoyos.length ? { apoyos } : {}) }];
      }),
    );
  if (cimentacion.porViga.length)
    mapeo.terrenoVigas = Object.fromEntries(
      cimentacion.porViga.map((x) => {
        const ns = [...x.longitudes].map(([n, l]) => [nuevo[n]!, l] as const).sort((p, q) => p[0] - q[0]);
        return [x.viga, { balasto: x.balasto, b: x.b, nudos: ns.map((v) => v[0]), longitudes: ns.map((v) => v[1]) }];
      }),
    );
  if (cimentacion.porMuro.length)
    mapeo.terrenoMuros = Object.fromEntries(
      cimentacion.porMuro.map((x) => [
        x.muro,
        {
          balasto: x.balasto,
          area: x.area,
          tramos: x.tramos.map((t) => ({ nudos: t.nudos.map((n) => nuevo[n]!), K: t.K })),
          apoyos: [...x.apoyados].map((n) => nuevo[n]!).sort((p, q) => p - q),
          ...(x.enlace ? { comun: { maestro: nuevo[x.enlace.maestro]!, K: x.enlace.K } } : {}),
        },
      ]),
    );
  if (panos.viguetas.length) {
    const porPano: Record<string, string[]> = {};
    ctx.panos.forEach((p, i) => panos.porPano[i]!.length && (porPano[p.pano.id] = panos.porPano[i]!.map((v) => panos.viguetas[v]!.id)));
    mapeo.panos = porPano;
  }
  if (laminas.length) {
    mapeo.laminas = [...losas.laminas.map((l) => ({ losa: ctx.losas[l.losa]!.losa.id, ...(l.abaco ? { abaco: true as const } : {}) })), ...losas.muros.map((lm) => ({ muro: ctx.muros[lm.w]!.muro.id }))];
    if (losas.laminas.length) {
      const porLosa: Record<string, number[]> = {};
      losas.laminas.forEach((l, i) => (porLosa[ctx.losas[l.losa]!.losa.id] ??= []).push(i));
      mapeo.losas = porLosa;
    }
    if (losas.muros.length) {
      const porMuro: Record<string, number[]> = {};
      losas.muros.forEach((lm, i) => (porMuro[ctx.muros[lm.w]!.muro.id] ??= []).push(losas.laminas.length + i));
      mapeo.muros = porMuro;
    }
  }
  marca("mapeo");
  // LI3 (LI-f): el viento del programa con una cubierta inclinada, que no tiene diafragma (LI-a)
  {
    const plantasViento = [...new Set(ctx.cargas.flatMap((c) => (cargas.enFaldones.includes(c.id) && "planta" in c ? [c.planta] : [])))];
    if (plantasViento.length)
      diag.info(
        "viento/cubierta-inclinada",
        `El empuje horizontal del viento del programa en ${plantasViento.length === 1 ? `la planta ${plantasViento[0]}` : `las plantas ${plantasViento.join(", ")}`}, de cubierta inclinada y sin diafragma rígido (LI-a), no va en un punto: se reparte entre los nudos de sus losas inclinadas, con la misma resultante y el mismo momento respecto a la vertical. La presión y la succión de la cubierta van aparte, por zonas.`,
        plantasViento,
      );
    const semirrigidas = [...new Set(ctx.cargas.flatMap((c) => (cargas.enPlanta.includes(c.id) && "planta" in c ? [c.planta] : [])))];
    if (semirrigidas.length)
      diag.info(
        "viento/planta-semirrigida",
        `El viento del programa en ${semirrigidas.length === 1 ? `la planta ${semirrigidas[0]}` : `las plantas ${semirrigidas.join(", ")}`}, sin diafragma rígido, se reparte entre los nudos de sus losas, con la misma resultante y el mismo momento respecto a la vertical: la losa lo lleva a los pilares y a los muros con la rigidez que tiene en su plano.`,
        semirrigidas,
      );
  }
  // VS6: con algún forjado sin diafragma rígido, la masa del sismo se queda en los nudos
  const enNudos = sismo ? masaEnNudos(ctx, modelo, mapeo, (i) => (i < orden.length ? topo.nudos[orden[i]!]! : undefined)) : null;
  if (enNudos) modelo = { ...modelo, modal: { ...modelo.modal, nudos: { ...enNudos.nudos, ...(espectro ? { periodoMinimo: espectro.emplazamiento.TA } : {}) } } };
  // A6-5: la masa de los rellanos que un murete baja al terreno, en las plantas que la sujetan
  if (sismo) {
    const fraccion = new Map(sismo.casos.map((c) => [c.caso, c.fraccion]));
    const nodales = masaRellanos(escaleras.calculadas, modelo, op.tamanoMalla, (id) => fraccion.get(id) ?? 0, GRAVEDAD);
    if (nodales.length) modelo = { ...modelo, modal: { ...modelo.modal, nodales } };
  }
  // ES4: si se piden las escaleras unidas a los forjados en el sismo, otros modos con ellas dentro
  const enSismo = espectro && escalerasPedidas(resuelto) ? escalerasEnSismo(resuelto, escaleras.calculadas, modelo, op.tamanoMalla, (id) => new Set((mapeo.muros?.[id] ?? []).flatMap((i) => [...modelo.laminas![i]!.nudos]))) : null;
  if (enSismo) {
    const { anadidos, ...de } = enSismo;
    mapeo.escalerasSismo = de;
    if (de.dentro.length) modelo = { ...modelo, modal: { ...modelo.modal, alternativa: anadidos } };
    for (const f of de.fuera) diag.aviso("escalera/sismo", `La escalera ${f.escalera} va unida a los forjados y el cálculo del sismo no cuenta con ella: ${f.motivo}. Una escalera puede llevarse buena parte de la fuerza (NCSE-02, 4.2.4): queda sin comprobar frente al sismo. Si en la obra lleva una junta que la deje deslizar en su llegada, dígalo y no participa.`, [f.escalera]);
  }
  return {
    valido: true,
    modelo,
    mapeo,
    diagnosticos: diag.lista,
    // VS1: las puntuales del viento van al diafragma como las de SP-5, pero se dicen en su hipótesis
    hipotesis: [
      ...(giros.length ? [`Giros sin coacción en ${new Set(giros.flatMap((g) => g.nudos)).size} nudos de las barras (${[...new Set(giros.map((g) => modelo.nudos[g.muelle.nudos[0]]!.id))].slice(0, 6).join("; ")}${giros.length > 6 ? "…" : ""}): todo lo que llega a ellos está articulado, así que nada les da momento. Su giro se fija para poder calcular, sin efecto en los resultados.`] : []),
      ...hipotesis(ctx, op, piezas, losas, panos, modificadoresDe, equilibrio, barras.some((b) => b.offsets), cargas.alDiafragma.filter((id) => !delViento.has(id)), planas),
      ...[hipotesisCimentacion(ctx, cimentacion.porLosa), hipotesisTerrenoVigas(cimentacion.porViga), hipotesisTerrenoMuros(ctx, cimentacion.porMuro)].filter((h): h is string => h !== null),
      ...[hipotesisInclinacion(ctx, [...new Set(topo.tramos.filter((tv) => tv.rampa !== undefined).map((tv) => tv.viga.id))], [...new Set([...piezas.cambiosPilar.keys()].map((c) => c.slice(0, c.lastIndexOf("@"))))], [...piezas.cabezasRampa.keys()])].filter((h): h is string => h !== null),
      ...(deFabrica.length ? [hipotesisFabrica(deFabrica)] : []),
      ...[hipotesisFaldones(fisico), hipotesisEscaleras(escaleras.calculadas), hipotesisEscalerasSismo(mapeo.escalerasSismo?.dentro ?? [], espectro && !escalerasPedidas(resuelto) ? unidas(escaleras.calculadas).map((x) => x.escalera.id) : [])].filter((h): h is string => h !== null),
      ...(viento.calculo?.viento ? [hipotesisViento(viento.calculo.viento, fisico)] : []),
      ...(sismo ? [hipotesisSismo(sismo, enNudos?.motivo)] : []),
      ...(espectro ? [hipotesisEspectro(espectro, enNudos !== null)] : []),
      ...[hipotesisNieve(resuelto)].filter((h): h is string => h !== null),
      ...(imperfeccion.calculo.imperfeccion ? [hipotesisImperfeccion(imperfeccion.calculo.imperfeccion)] : []),
      // SO: el segundo orden global, con las hipótesis horizontales (las del sismo del programa las añaden las consultas)
      ...[hipotesisSegundoOrden(resuelto.acciones?.segundoOrden, [...resuelto.casos.filter(esHipotesisHorizontal).map((c) => c.id), ...(espectro ? (enSismo?.dentro.length ? casosSismoDobles() : casosSismo()).map((c) => c.id) : [])])].filter((h): h is string => h !== null),
    ],
    huella,
    estadisticas: {
      nudos: nudos.length,
      barras: barras.length,
      laminas: laminas.length,
      diafragmas: piezas.diafragmas.length,
      huellas: losas.huellas.length,
      enlacesVigas: { enlaces: losas.enlacesVigas.length, nudos: losas.enlacesVigas.reduce((a, x) => a + x.esclavos.length, 0) },
      malla: { jacobianoMin: losas.malla.jacobianoMin, bajos: losas.malla.bajos, laminasRejilla: losas.malla.laminasRejilla, plantillas: losas.malla.plantillas, plantillasRefinadas: losas.malla.plantillasRefinadas },
      laminasMuros: losas.muros.length,
      muros: { aspectoMax: losas.aspectoMuros.max, altos: losas.aspectoMuros.altos, auxiliares: piezas.barras.filter((b) => b.auxiliar && !b.zapata).length },
      forjados: { panos: ctx.panos.length, viguetas: panos.viguetas.length, nudosViguetas: panos.nudosNuevos, voladizos: panos.voladizos, laminasAbaco: losas.laminas.filter((l) => l.abaco).length },
      sinPerdidas,
      tiempos,
    },
  };
}

/**
 * Fase LI: lo que sube cada nudo de la topología hasta el plano de su losa inclinada (0 en los demás).
 * Los nudos intermedios de un muro se reparten entre su base y su cabeza, las dos ya en su cota.
 */
function subidasNudos(ctx: Contexto, topo: Topologia, losas: Losas, diag: Diagnosticos): Float64Array {
  const inc = ctx.inclinacion!;
  const r = new Float64Array(topo.nudos.length);
  const conflictos = new Map<string, { ids: string[]; diferencia: number; k: number; x: number; y: number }>();
  const sube = (k: number, x: number, y: number): number => {
    const s = inc.subida(k, x, y);
    if (s?.conflicto) {
      const clave = `${k}|${[...s.conflicto.ids].sort().join("|")}`;
      const c = conflictos.get(clave);
      if (!c || s.conflicto.diferencia > c.diferencia) conflictos.set(clave, { ...s.conflicto, k, x, y });
    }
    return s?.dz ?? 0;
  };
  const aplastados = new Set<string>();
  topo.nudos.forEach((nd, n) => {
    // LI2: los nudos de la capa de una rampa bajan a su plano; el que parte un pilar ya está en su cota
    if (nd.rampa !== undefined) {
      if (nd.z === undefined) r[n] = cotaPlano(ctx.losas[nd.rampa]!.plano!, nd.x, nd.y) - ctx.cotas[nd.k]!;
      return;
    }
    if (nd.aire) return; // MD3: está donde se dibuja; con una losa inclinada en medio, `sinApoyarEnInclinadas`
    if (nd.z === undefined) {
      r[n] = sube(nd.k, nd.x, nd.y);
      return;
    }
    // Nudo intermedio de un muro, entre la planta de su cabeza (k) y la de debajo
    const [zh, zb] = [ctx.cotas[nd.k]!, ctx.cotas[nd.k + 1]!];
    const [dh, db] = [sube(nd.k, nd.x, nd.y), sube(nd.k + 1, nd.x, nd.y)];
    if (dh === 0 && db === 0) return;
    const f = (zh + dh - zb - db) / (zh - zb);
    if (f < FILA_MINIMA) for (const id of nd.fisicos) if (ctx.muroDe.has(id)) aplastados.add(id);
    r[n] = zb + db + (nd.z - zb) * f - nd.z;
  });
  // Cada lámina, en el plano de su losa: lo que el arreglo haya unido (dos contornos a menos de ε_snap)
  // puede dejar un nudo de una losa en el plano de otra, y la lámina saldría alabeada
  for (const l of losas.laminas) {
    const lc = ctx.losas[l.losa]!;
    const k = ctx.planta.get(lc.losa.planta)!;
    for (const n of l.nudos) {
      const nd = topo.nudos[n]!;
      // (un nudo de una rampa que es de la planta de debajo, por su cota)
      const d = nd.k === k ? Math.abs(r[n]! - (lc.plano ? cotaPlano(lc.plano, nd.x, nd.y) - ctx.cotas[k]! : 0)) : Math.abs(ctx.cotas[nd.k]! + r[n]! - (lc.plano ? cotaPlano(lc.plano, nd.x, nd.y) : ctx.cotas[k]!));
      if (d <= 2 * TOL_PLANOS) continue;
      if ([...conflictos.values()].some((x) => x.ids.includes(lc.losa.id))) break;
      const clave = `${k}|${lc.losa.id}|nudo`;
      const c = conflictos.get(clave);
      if (!c || d > c.diferencia) conflictos.set(clave, { ids: [lc.losa.id], diferencia: d, k, x: nd.x, y: nd.y });
    }
  }
  for (const c of [...conflictos.values()].sort((a, b) => (a.ids.join() < b.ids.join() ? -1 : 1))) {
    const donde = `(${c.x.toFixed(2)}; ${c.y.toFixed(2)}) de la planta ${ctx.plantas[c.k]!.id}`;
    diag.error(
      "losa/planos-no-casan",
      c.ids.length > 1
        ? `Las losas ${c.ids.join(" y ")} comparten el punto ${donde} y sus planos no dan allí la misma cota: difieren ${c.diferencia.toPrecision(3)} m. Dos losas inclinadas que se tocan tienen que cortarse en el lado que comparten (la cumbrera, una limatesa).`
        : `La losa ${c.ids[0]} comparte el punto ${donde} con otro forjado y no están allí a la misma cota: difieren ${c.diferencia.toPrecision(3)} m. Una losa inclinada tiene que cortarse con las que toca en el lado que comparten (con una horizontal, en la cota de la planta).`,
      c.ids,
      { diferencia: c.diferencia },
    );
  }
  for (const id of [...aplastados].sort())
    diag.error("muro/cabeza-inclinada", `El muro ${id} llega a una losa inclinada que le deja menos de un tercio de la altura de su última planta. Acabe el muro en una planta más baja.`, [id]);
  // Un empuje sobre un muro con la cabeza inclinada llevaría la ley de presiones de la cota de antes
  const conEmpuje = new Set(ctx.cargas.flatMap((c) => (c.tipo === "empuje" ? [c.muro] : [])));
  const movidos = new Set<string>();
  topo.nudos.forEach((nd, n) => {
    if (r[n] !== 0) for (const id of nd.fisicos) if (conEmpuje.has(id)) movidos.add(id);
  });
  for (const id of [...movidos].sort())
    diag.error("muro/empuje-bajo-inclinada", `El muro ${id} tiene un empuje y llega a una losa inclinada: todavía no se admite (fase LI).`, [id]);
  return r;
}

/**
 * MD3: una barra a la que otra sujeta o que otra parte, con un extremo o un apoyo en una losa inclinada, se
 * movería con ella y dejaría de tocar a las demás. Todavía no se admite.
 */
function sinApoyarEnInclinadas(topo: Topologia, piezas: Piezas, subidas: Float64Array, diag: Diagnosticos): void {
  const enlazadas = new Set<string>([...topo.barras.cadenas.keys()]);
  for (const b of piezas.barras) if (b.tipo === "barra" && (topo.nudos[b.i]!.aire || topo.nudos[b.j]!.aire)) enlazadas.add(b.pieza);
  const mal = new Set<string>();
  for (const b of piezas.barras) if (b.tipo === "barra" && enlazadas.has(b.pieza) && (subidas[b.i] !== 0 || subidas[b.j] !== 0)) mal.add(b.pieza);
  for (const x of topo.barras.articulaciones) if (subidas[x.maestro] !== 0) mal.add(x.barra);
  if (mal.size)
    diag.error("barra/apoyo-en-inclinada", `${mal.size === 1 ? `La barra ${[...mal][0]} llega` : `Las barras ${[...mal].sort().join(", ")} llegan`} a una losa inclinada y ${mal.size === 1 ? "está unida" : "están unidas"} además a otras barras o a media altura: todavía no se admite. Apóyela en una viga, un pilar o un muro.`, [...mal].sort());
}

/**
 * Fase LI: la recta de cada barra (fase BN) con algún extremo en un nudo que sube, ya inclinada. Una que
 * la losa inclinada deja sin longitud es un error.
 */
function inclinarBarras(ctx: Contexto, topo: Topologia, piezas: Piezas, subidas: Float64Array, diag: Diagnosticos): Map<string, Recta> {
  const r = new Map<string, Recta>();
  const X = (n: number): Vec3 => [topo.nudos[n]!.x, topo.nudos[n]!.y, cotaNudo(ctx, topo.nudos[n]!)];
  for (const b of piezas.barras) {
    if (b.tipo !== "barra" || (subidas[b.i] === 0 && subidas[b.j] === 0)) continue;
    const recta = inclinarRecta(piezas.rectasDe.get(b.pieza)![0]!, b, X(b.i), X(b.j), subidas, ctx.barraDe.get(b.pieza)!.giro ?? 0, ctx.op.epsGeom);
    if (recta) r.set(b.pieza, recta);
    else diag.error("barra/longitud-nula", `La barra ${b.pieza} se queda sin longitud: una losa inclinada lleva uno de sus extremos hasta el otro.`, [b.pieza]);
  }
  return r;
}

/** Un caso con las cargas de otro añadidas: las nodales, sumadas por nudo y en orden; las de barra, detrás. */
function sumarCaso(a: CasoCarga, b: CasoCarga): CasoCarga {
  if (!b.nodales && !b.barras) return a;
  const nodales = new Map((a.nodales ?? []).map((x) => [x.nudo, x]));
  for (const x of b.nodales ?? []) {
    const y = nodales.get(x.nudo);
    nodales.set(x.nudo, y ? { ...y, f: y.f.map((v, i) => v + x.f[i]!) as unknown as CargaNodal["f"] } : x);
  }
  return {
    ...a,
    ...(nodales.size ? { nodales: [...nodales.values()].sort((x, y) => x.nudo - y.nudo) } : {}),
    ...(a.barras || b.barras ? { barras: [...(a.barras ?? []), ...(b.barras ?? [])] } : {}),
  };
}

/** LI-a: una losa inclinada que comparte nudos con el diafragma rígido de su planta le pasa su empuje. */
function avisarEmpujeEnDiafragma(ctx: Contexto, topo: Topologia, piezas: Piezas, subidas: Float64Array, diag: Diagnosticos): void {
  const inc = ctx.inclinacion!;
  for (const d of piezas.diafragmas) {
    if (!inc.enPlanta(d.k)) continue;
    const ids = new Set<string>();
    for (const n of d.nudos) {
      const nd = topo.nudos[n]!;
      if (subidas[n] === 0 && inc.subida(d.k, nd.x, nd.y)) {
        for (const l of ctx.losas) if (l.plano && l.losa.planta === ctx.plantas[d.k]!.id) ids.add(l.losa.id);
        for (const p of ctx.panos) if (p.plano && p.k === d.k) ids.add(p.pano.id);
      }
    }
    if (ids.size)
      diag.aviso(
        "losa/empuje-en-diafragma",
        `En la planta ${ctx.plantas[d.k]!.id} hay forjados inclinados (${[...ids].sort().join(", ")}) unidas a un forjado horizontal con diafragma rígido: su empuje horizontal lo recoge el diafragma, y la tracción que le deja al forjado horizontal no se calcula: su comprobación queda pendiente. Con la planta sin diafragma, se calcula y se comprueba con ella.`,
        [ctx.plantas[d.k]!.id, ...[...ids].sort()],
      );
  }
}

/** Fase LI: las estaciones [i, i', j', j] de las barras de las piezas inclinadas, por su longitud real. */
function estacionesReales(barras: readonly BarraP[], piezas: Record<string, number[]>, crece: ModeloInclinado["barras"]): Map<number, [number, number, number, number]> {
  const r = new Map<number, [number, number, number, number]>();
  for (const lista of Object.values(piezas)) {
    if (!lista.some((i) => crece[i]!.crece !== 1)) continue;
    const orden = [...lista].sort((a, b) => barras[a]!.s[0] - barras[b]!.s[0]);
    let S = barras[orden[0]!]!.s[0];
    let fin = S;
    for (const i of orden) {
      const s = barras[i]!.s;
      const { crece: f, fijas } = crece[i]!;
      S += s[0] - fin;
      const L = (s[3] - s[0]) * f;
      const fz = fijas ? 1 : f;
      r.set(i, [S, S + (s[1] - s[0]) * fz, S + L - (s[3] - s[2]) * fz, S + L]);
      S += L;
      fin = s[3];
    }
  }
  return r;
}

/** Fase LI: la hipótesis de las losas inclinadas. */
function hipotesisInclinacion(ctx: Contexto, vigasRampa: readonly string[] = [], pilaresCambio: readonly string[] = [], pilaresCabeza: readonly string[] = []): string | null {
  const todas = ctx.losas.filter((l) => l.plano);
  // LI5 (LI-h): los paños de viguetas inclinados
  const panos = ctx.panos.filter((p) => p.plano);
  const textoPanos = panos.length
    ? `Paños inclinados (LI5): ${panos.map((p) => `${p.pano.id} (${coma(Number((100 * p.plano!.pendiente).toFixed(1)))} %)`).join(", ")}. Sus viguetas son barras inclinadas, con los nudos en la cota del plano y fuera del diafragma rígido de la planta (LI-a: sin capa de compresión en el modelo, la cubierta sólo tiene en su plano la rigidez de sus vigas y viguetas); el peso propio va por superficie real, y las cargas de superficie, por superficie real o en proyección horizontal como en las losas inclinadas (LI-c). La sección de la vigueta se calcula con su eje fuerte en el plano vertical que la contiene.`
    : null;
  if (!todas.length) return textoPanos;
  const rampas = todas.filter((l) => l.rampa);
  const textoRampas = rampas.length
    ? `Rampas (LI2): ${rampas.map((l) => `${l.losa.id} (${coma(Number((100 * l.plano!.pendiente).toFixed(1)))} %)`).join(", ")}. Cada una baja de su planta a la de debajo y se malla aparte: se une a las dos plantas por los lados de su contorno que están en sus cotas (con los mismos nudos que la losa de la planta, o al eje de la viga en cuyo ancho caen) y a los pilares cuya huella toca, que parte con un nudo a su altura; con lo demás que coincide con ella en planta (el borde del hueco, las vigas y los muros de sus lados) no se une. Sus nudos quedan fuera de los diafragmas, salvo los que comparte con las plantas. Las cargas de superficie le llegan si nombran su losa o son de toda la planta; el espesor, el peso y la medida de las cargas, como en las demás losas inclinadas.`
    : null;
  const textoVigas = vigasRampa.length
    ? ` Vigas que van con una rampa (LI7): ${vigasRampa.join(", ")}. Son de su planta, dibujadas dentro de la rampa o en un lateral suyo sin forjado al otro lado (o con nivel: "rampa"): siguen su plano, se unen a su losa por los nudos de su eje (no por sus caras) y llegan a cada pilar en el nudo en que la rampa lo parte, donde el pilar es rígido en el canto de la viga. Su peso, por su longitud real, sin descontar lo que solapan con la rampa.`
    : "";
  const textoPilares = pilaresCambio.length
    ? ` Pilares que cambian de sección en la rampa (LI8): ${pilaresCambio.join(", ")}. La rampa es el forjado de su planta en ellos: la sección de encima arranca en la rampa, no en la cota de la planta (cambioSeccion: "planta" en el pilar la deja en la cota).`
    : "";
  const textoCabezas = pilaresCabeza.length ? ` Pilares que acaban en la rampa y no en la cota de su planta (LI9): ${pilaresCabeza.join(", ")}.` : "";
  const ls = todas.filter((l) => !l.rampa);
  if (!ls.length) return [textoRampas ? textoRampas + textoVigas + textoPilares + textoCabezas : null, textoPanos].filter(Boolean).join(" ");
  const lista = ls.map((l) => `${l.losa.id} (${coma(Number((100 * l.plano!.pendiente).toFixed(1)))} %)`).join(", ");
  const texto = `Losas inclinadas (LI): ${lista}. La malla se hace en planta y cada nudo va a la cota del plano de su losa (LI-b); sus nudos quedan fuera del diafragma rígido de la planta, salvo los que comparten con un forjado horizontal (LI-a); los pilares, las vigas y la cabeza de los muros llegan hasta el plano; el espesor se mide perpendicular a la losa y el peso propio va por superficie real (LI-e); las cargas de superficie de los casos Q y S van en proyección horizontal y las demás por superficie real, salvo que la carga diga su medida (LI-c); las lineales, las de borde, las de viga y las de barra, por metro real de su línea (A4-11). Las estaciones de las piezas inclinadas se miden por su longitud real.`;
  return [texto, textoRampas ? textoRampas + textoVigas + textoPilares + textoCabezas : null, textoPanos].filter(Boolean).join(" ");
}

const coma = (x: number) => String(x).replace(".", ",");
const NOMBRE_MATERIAL = { hormigon: "de hormigón", acero: "de acero", madera: "de madera", general: "de material general" } as const;

/** Las hipótesis de modelado de una compilación, en texto (C1-a, C1-c, C1-d, D4, C2, C3 y C4). */
/** Luz mínima de un dintel para el aviso de C3-d, m: con 1,5 m, el diafragma ya rigidiza un 7 % (E6-3). */
export const LUZ_DINTEL_AVISO = 1.5;

/**
 * C3-d: los dinteles entran en el diafragma rígido de su planta. Con losa encima, ella ya los
 * coacciona (−6,1 % frente a la losa semirrígida, C3-4); sin losa (una planta de barras o de paños
 * unidireccionales, que no tienen membrana), el diafragma impide que su fibra superior se alargue y
 * rigidiza el muro acoplado mucho más: un 7 % con dinteles de 1,5 m y un 35 % con los de 6 m en
 * ETABS 15 (E6-3), un 15,5 % en el muro de C3-4. Aviso por dintel de luz ≥ LUZ_DINTEL_AVISO.
 */
function avisarDintelesEnDiafragma(ctx: Contexto, diag: Diagnosticos): void {
  const eps = ctx.op.epsGeom;
  for (const m of ctx.muros) {
    const base = ctx.cotas[m.kb]!;
    m.huecos.forEach((hh, nh) => {
      const luz = Math.abs(hh.hasta - hh.desde);
      if (luz < LUZ_DINTEL_AVISO - eps) return;
      const techo = base + hh.z1;
      // La planta de encima del hueco, dentro del muro: su dintel va de lo alto del hueco a esa cota
      let k = -1;
      for (let j = m.kh; j < m.kb; j++) if (ctx.cotas[j]! > techo + eps && (k < 0 || ctx.cotas[j]! < ctx.cotas[k]!)) k = j;
      if (k < 0 || diafragmaDe(ctx, k) !== "rigido") return;
      const planta = ctx.plantas[k]!.id;
      if (ctx.losas.some((l) => l.losa.planta === planta)) return;
      const canto = ctx.cotas[k]! - techo;
      diag.aviso(
        "muro/dintel-en-diafragma",
        `El dintel sobre el hueco ${nh + 1} del muro ${m.muro.id} (${luz.toFixed(2)} m de luz y ${canto.toFixed(2)} m de canto) entra en el diafragma rígido de la planta ${planta}, que no tiene losa que lo coaccione: el diafragma impide que su fibra superior se alargue y rigidiza el muro acoplado (un 7 % con dinteles de 1,5 m y un 35 % con los de 6 m en los modelos de contraste). Para el sismo, contraste con diafragma "ninguno" en esa planta.`,
        [m.muro.id, planta],
        { luz, canto },
      );
    });
  }
}

function hipotesis(ctx: Contexto, op: OpcionesResueltas, piezas: Piezas, losas: Losas, panos: PanosU, modificadoresDe: (b: BarraP) => ModificadoresBarra | undefined, equilibrio: ReadonlySet<BarraP>, conZonas: boolean, alDiafragma: readonly string[], planas: ReadonlySet<BarraP>): string[] {
  const h: string[] = [];
  // Sin ninguna barra con zona rígida (perfiles dados por sus propiedades, sin b ni h), el factor no actúa
  // ZR1: las vigas, por lo que recorren dentro del pilar; los pilares, por lo que ocupa el nudo físico
  const [fv, fp] = [op.factorZonaRigida, op.factorZonaRigidaPilares];
  const vigasZR = fv === 0 ? "las vigas, de eje a eje" : `las vigas son rígidas en ${fv === 1 ? "todo lo que" : `el ${coma(fv * 100)} % de lo que`} recorren dentro del pilar (hasta su cara)`;
  // RV-b: con el plano en la cara superior del forjado, el nudo ocupa todo el canto por debajo
  const pilaresZR =
    fp === 0
      ? "los pilares, de eje a eje"
      : op.planoForjado === "superior"
        ? `los pilares, ${fp === 1 ? "en todo el canto" : `en el ${coma(fp * 100)} % del canto`} de la losa o de la viga más alta que les llega, en la cabeza de cada tramo, con los nudos del forjado en su cara superior (RV-b): la base arranca en el nudo`
        : `los pilares, ${fp === 1 ? "hasta la cara" : `en el ${coma(fp * 100)} % del nudo hacia la cara`} de la viga o la losa que les llega (el medio canto con el eje de la viga en el plano del forjado, el canto entero si cuelga de él), en la cabeza de cada tramo${
            op.zonaRigidaBase ? " y, sobre un forjado, también en su base (LV-d)" : ""
          }`;
  h.push(
    !conZonas
      ? "Nudos de eje a eje: ninguna barra tiene zona rígida ni excentricidad (las secciones no dan dimensiones al nudo), así que el factor de zona rígida no actúa."
      : fv === 0 && fp === 0
        ? "Nudos de eje a eje: sin zonas rígidas (factor 0)."
        : `Nudos de dimensión finita: ${vigasZR}; ${pilaresZR}.`,
  );
  // Fase DN: los forjados con desnivel
  const conDesnivel = [...ctx.losas.map((l) => [l.losa.id, l.losa.desnivel ?? 0] as const), ...ctx.panos.map((p) => [p.pano.id, p.pano.desnivel ?? 0] as const)].filter(([, d]) => d !== 0);
  if (conDesnivel.length) {
    const vigas = [...ctx.desnivelViga].filter(([id, d]) => d !== 0 && ctx.vigaDe.get(id)?.posicion !== "peraltada" && !ctx.vigasBajo.has(id));
    h.push(
      `Forjados con desnivel (DN): ${conDesnivel.map(([id, d]) => `${id} ${d > 0 ? "+" : "−"}${coma(Math.abs(d))} m`).join(", ")}. Sus nudos van en el plano de su planta, como los demás (DN-a: la excentricidad no se modela); el desnivel cuenta en lo que ocupa el nudo de cada pilar (la cabeza del tramo de debajo, rígida hasta la cara inferior más baja de lo que le llega; la base del de encima, desde la cara superior más alta) y en el peso de las vigas bajo el forjado.${
        vigas.length ? ` Las vigas toman el desnivel del forjado más alto que tocan (DN-e): ${vigas.map(([id, d]) => `${id} ${d > 0 ? "+" : "−"}${coma(Math.abs(d))} m`).join(", ")}.` : ""
      }`,
    );
  }
  const peraltadas = ctx.vigas.filter((v) => v.posicion === "peraltada" && ctx.desnivelViga.has(v.id));
  if (peraltadas.length)
    h.push(
      `Vigas peraltadas (la cara inferior, en la del forjado, y el resto del canto por encima): ${peraltadas.map((v) => `${v.id}, ${coma(Number(ctx.desnivelViga.get(v.id)!.toFixed(3)))} m sobre la cota`).join("; ")}. Se calculan con toda su sección y el eje en el plano del forjado, como una descolgada; cambia lo que ocupan en el nudo de cada pilar: el tramo de debajo queda libre hasta el forjado y el de encima arranca sobre la viga. El forjado cuelga de ellas: los cercos que suben su carga hasta la cara superior, además de los del cortante (CE Anejo 19 §6.2.1(9)), se miran al comprobar la viga.`,
    );
  if (ctx.vigasBajo.size)
    h.push(
      `Vigas con el forjado apoyado encima (su cara superior, en la inferior del forjado): ${[...ctx.vigasBajo].map((id) => `${id}, ${coma(Number((-ctx.desnivelViga.get(id)!).toFixed(3)))} m bajo la cota`).join("; ")}. Se calculan con toda su sección y el eje en el plano del forjado, sin contar esa excentricidad; cambia lo que ocupan en el nudo de cada pilar, que queda libre hasta la viga. Las de madera van así por defecto donde les apoyan viguetas de madera; las paralelas a ellas, enrasadas.`,
    );
  // PF: los pilares cuyo eje cambia entre tramos
  const excentricos = ctx.pilares.filter((p) => {
    if (!conPuntoFijo(p)) return false;
    const [kb, kh] = [ctx.planta.get(p.desde)!, ctx.planta.get(p.hasta)!];
    const [x0, y0] = ejeTramo(ctx, p, kb - 1);
    for (let k = kb - 2; k >= kh; k--) {
      const [x, y] = ejeTramo(ctx, p, k);
      if (x !== x0 || y !== y0) return true;
    }
    return false;
  });
  if (excentricos.length)
    h.push(
      `Pilares con punto fijo y cambio de sección (PF): el eje de cada tramo es el centro de su sección; el nudo de cada planta va en el eje del tramo que llega a ella desde abajo, y la excentricidad, en un offset rígido en la base del tramo de encima (${excentricos.map((p) => p.id).join(", ")}).`,
    );
  // Fase BN: las barras entre dos niveles, sus ejes y sus zonas rígidas (CB-f)
  const deBarras = piezas.barras.filter((b) => b.tipo === "barra");
  if (deBarras.length) {
    const rigidas = deBarras.filter((b) => b.s[1] > b.s[0] || b.s[2] < b.s[3]).map((b) => b.pieza);
    const enElAire = deBarras.some((b) => b.tramo > 0) || ctx.barras.some((b) => b.inicio.dz || b.fin.dz);
    h.push(
      `Barras entre dos niveles (${[...new Set(deBarras.map((b) => b.pieza))].join(", ")}): rectas del punto dibujado de su inicio al de su fin, cada extremo unido a lo que encuentra en su planta como un apoyo puntual (un pilar, un nudo, una viga, una losa o un muro)${enElAire ? " o, a media altura, a un pilar o a otra barra, que se parte ahí" : ""}. Ejes locales: x del inicio al fin, z en el plano vertical que las contiene y hacia arriba. Zona rígida sólo hasta la cara de los pilares de hormigón a los que llegan (CB-f)${rigidas.length ? `: ${rigidas.join(", ")}` : "; ninguna la tiene"}.`,
    );
    const descansan = ctx.barras.filter((b) => b.descansa).map((b) => b.id);
    if (descansan.length) h.push(`Barras que descansan en lo que cruzan (${descansan.join(", ")}): siguen continuas y le pasan su carga por una articulación que gira en todo salvo alrededor de su propio eje, sin darle momento. No descansan en las sólo a tracción. Dos barras que sólo se cruzan no se tocan.`);
    const traccion = ctx.barras.filter((b) => b.soloTraccion).map((b) => b.id);
    if (traccion.length) h.push(`Barras declaradas sólo a tracción (${traccion.join(", ")}): se calculan lineales, con las dos diagonales de una cruz activas; si alguna queda comprimida en una combinación, se avisa.`);
  }
  const grupos = new Map<string, number>();
  for (const b of piezas.barras) {
    const m = modificadoresDe(b);
    if (!m) continue;
    const clave = `${b.tipo === "pilar" ? "tramos de pilar" : b.tipo === "vigueta" ? "viguetas" : b.tipo === "barra" ? "barras" : "tramos de viga"} ${NOMBRE_MATERIAL[b.material]}: ${Object.entries(m)
      .map(([k, x]) => `${k} ×${coma(x!)}`)
      .join(", ")}`;
    grupos.set(clave, (grupos.get(clave) ?? 0) + 1);
  }
  if (grupos.size) h.push(`Modificadores de rigidez (D4): ${[...grupos].map(([k, n]) => `${k} (${n})`).join("; ")}.`);
  else h.push("Sin modificadores de rigidez.");
  // TP: la torsión de los pilares de hormigón reducida, como la de las vigas
  const jPilares = new Set(piezas.barras.filter((b) => b.tipo === "pilar" && b.material === "hormigon").map((b) => modificadoresDe(b)?.J ?? 1));
  if ([...jPilares].some((J) => J < 1))
    h.push(
      `La rigidez a torsión de los pilares de hormigón va reducida (J ×${[...jPilares].filter((J) => J < 1).map(coma).join(", ×")}), como la de las vigas: la torsión de compatibilidad se pierde al fisurar (CE Anejo 19 §6.3.1(2)); la de equilibrio se sigue transmitiendo, con más giro, y se comprueba la que queda.`,
    );
  if (planas.size) {
    const vs = [...new Set([...planas].map((b) => b.pieza))].sort();
    h.push(
      `Vigas planas en un reticular (RV-a): la flexión (Iy) ×${coma(op.rigidezVigasPlanas)} en ${planas.size} tramos de ${vs.length} vigas (${vs.join(", ")}), incluida en los modificadores de arriba. Es un ajuste empírico para las vigas de hormigón con el canto del forjado embebidas en un reticular «uniforme»: con la sección bruta, en los modelos de contraste, estas vigas llevaban hasta 1,6 veces el momento de vano de referencia y la losa, hasta un 13 % menos.`,
    );
  }
  // CY2: empotramiento parcial de los extremos de pilar, agrupado por valor
  const emp = new Map<string, number>();
  for (const b of piezas.barras)
    for (const [e, que] of [
      ["j", "cabeza"],
      ["i", "base"],
    ] as const) {
      const a = b.empotramiento?.[e];
      if (a !== undefined) emp.set(`${que} ${coma(a)}`, (emp.get(`${que} ${coma(a)}`) ?? 0) + 1);
    }
  if (ctx.pilares.length)
    h.push(
      emp.size
        ? `Empotramiento parcial de los pilares (CY2: la rigidez es α·K_biempotrada + (1 − α)·K_articulada en ese extremo): ${[...emp].map(([k, n]) => `${k} (${n} tramos)`).join("; ")}. Por defecto, 0,3 en la cabeza del último tramo, salvo en los pilares sobre los que arranca otro.`
        : "Pilares empotrados en sus dos extremos (sin coeficiente de empotramiento parcial).",
    );
  const usadas = new Set<string>([...ctx.vigas.map((v) => v.planta), ...ctx.losas.map((l) => l.losa.planta), ...ctx.panos.map((p) => p.pano.planta)]);
  for (const p of ctx.pilares) for (let k = ctx.planta.get(p.hasta)!; k <= ctx.planta.get(p.desde)!; k++) usadas.add(ctx.plantas[k]!.id);
  const conLosa = new Set(ctx.losas.map((l) => l.losa.planta));
  const conPano = new Set(ctx.panos.map((p) => p.pano.planta));
  const conDiafragma = [...new Set(piezas.diafragmas.map((d) => ctx.plantas[d.k]!.id))];
  const sin = ctx.plantas.filter((p, k) => usadas.has(p.id) && diafragmaDe(ctx, k) !== "rigido").map((p) => (conLosa.has(p.id) ? `${p.id} (semirrígido: la membrana de sus losas)` : ctx.deMadera.has(p.id) && p.diafragma === undefined ? `${p.id} (de madera: un entablado no lo es sin más; si lleva un tablero calculado como diafragma, escríbalo rígido)` : p.id));
  h.push(`Diafragma rígido en ${conDiafragma.length ? conDiafragma.join(", ") : "ninguna planta"}${sin.length ? `; sin diafragma en ${sin.join(", ")}` : ""}.`);
  if (alDiafragma.length)
    h.push(
      `Las cargas puntuales sólo horizontales en una losa con diafragma rígido (${alDiafragma.join(", ")}) van al nudo del diafragma más cercano con su momento de transporte, sin nudo propio en la malla: con el diafragma rígido es la misma carga (SP-5).`,
    );
  if (conDiafragma.some((p) => conLosa.has(p) || conPano.has(p)))
    h.push(
      `En las plantas con ${conPano.size ? "losas o paños unidireccionales" : "losas"}, el diafragma rígido abarca los nudos sobre ${conPano.size ? "ellos" : "las losas"} (los de las huellas, por su pilar); los que quedan fuera, como los pilares de una doble altura, no entran (C2-f${conPano.size ? ", C4-g" : ""}).`,
    );
  const superiores = ctx.vigas.filter((v) => v.insercion === "superior").map((v) => v.id);
  const todasDescolgadas = ctx.vigas.every((v) => v.insercion !== "superior" || v.posicion !== "peraltada");
  h.push(superiores.length ? `Eje de las vigas en el plano del forjado, salvo ${superiores.join(", ")} (${todasDescolgadas ? "bajo él, con la cara superior en el forjado" : "en el centro de la viga"}).` : "Eje de las vigas en el plano del forjado.");
  if (ctx.losas.length) {
    const enRejilla = losas.malla.laminasRejilla;
    h.push(
      op.rejilla
        ? `Losas malladas con láminas DKMQ (h = ${coma(op.tamanoMalla)} m; ${losas.laminas.length} láminas; jacobiano escalado mínimo ${coma(Number(losas.malla.jacobianoMin.toFixed(3)))}): rejilla alineada con los ejes de la losa en las zonas regulares, con cuadriláteros de ≤ ${coma(op.tamanoMalla)} m y ${losas.malla.plantillas} plantillas de pilar (${enRejilla} láminas, el ${coma(Number(((100 * enRejilla) / Math.max(1, losas.laminas.length)).toFixed(0)))} %), y triangulación restringida de lado ${coma(2 * op.tamanoMalla)} m, refinada junto a los rasgos pequeños (con el objetivo de un jacobiano escalado ≥ 0,3) y dividida en 3 cuadriláteros, alrededor de lo que no cae en ella (H52, C2-a, G-4).`
        : `Losas malladas con láminas DKMQ: triangulación restringida de lado ${coma(2 * op.tamanoMalla)} m, refinada junto a los rasgos pequeños (G-4) y dividida en 3 cuadriláteros (h = ${coma(op.tamanoMalla)} m; ${losas.laminas.length} láminas; jacobiano escalado mínimo ${coma(Number(losas.malla.jacobianoMin.toFixed(3)))}).`,
    );
    const conAncho = losas.anchos.length > 0;
    const tiras = losas.anchos.filter((x) => x.tira);
    const tirasVigas = [...new Set(tiras.map((x) => x.viga))].sort();
    const otras = ctx.vigas.some((v) => ctx.losas.some((l) => l.losa.planta === v.planta) && anchoUnion(ctx, v) === null);
    h.push(
      `Unión pilar–losa por la huella del pilar, rígida: sólo los nudos dentro de la huella o en su borde (${losas.huellas.length} huellas, H09; fase HR). ${
        conAncho
          ? `Unión losa–viga por las caras de la viga (fase LV, CY-g): el ancho de las vigas de hormigón rectangulares no es losa; la losa llega a sus caras y sus nudos en ellas van unidos al eje de la viga por un enlace rígido (${losas.enlacesVigas.length} enlaces, ${losas.enlacesVigas.reduce((a, x) => a + x.esclavos.length, 0)} nudos; los que caen frente a un pilar, con su huella). Lo que cae en el ancho de la viga (el pp de la losa, sus cargas de superficie, lineales y puntuales) pasa a la viga con su momento de transporte.${tiras.length ? ` La franja de losa entre la cara de fuera de una viga y el borde dibujado del forjado, de hasta el ancho de la viga, va con la viga del mismo modo, sin mallarse: el borde dibujado no se mueve (fase TB; ${tiras.length} tiras, en ${tirasVigas.join(", ")}).` : ""}${op.refinoEsquinas ? ` La malla se refina en las esquinas de los paños entre vigas (fase LV2: plantillas de esquina graduadas hacia ella, con 3 niveles en los cruces con pilar y 2 en los demás), para que la viga en la cara del pilar y las franjas junto a las vigas salgan como con la malla fina.` : ""}${otras ? " Las demás vigas (metálicas o de otras secciones) se parten en los nudos de la malla sobre su eje, con la losa continua por encima." : ""}`
          : "Las vigas embebidas se parten en los nudos de la malla sobre su eje fuera de las huellas."
      } La zona rígida de la cabeza de los pilares cuenta el espesor de la losa.`,
    );
    const aViga = [...losas.apoyosAViga].filter(([, x]) => x.vigas.length).map(([id]) => id);
    const aPilar = [...losas.apoyosAViga].filter(([, x]) => x.pilares.length).map(([id]) => id);
    if (aViga.length)
      h.push(
        `Los apoyos que llegan a una viga por su ancho o su cara (${aViga.join(", ")}) apoyan el eje de la viga en su proyección, con sus mismas coacciones: como un apoyo puntual de la viga en el cruce. Con sólo uz, la viga gira libre sobre su eje en el apoyo.`,
      );
    if (aPilar.length) h.push(`Los apoyos que llegan a la huella de un pilar (${aPilar.join(", ")}) acaban en su cara: lo que cae en la huella, o en la zona rígida de una viga en el pilar, es del pilar.`);
    h.push(
      `Peso propio de las losas desde su pp (${ctx.losas.map((l) => (l.reticular && l.reticular.ppAbaco !== l.reticular.ppAligerada ? `${l.losa.id}: ${coma(Number(l.pp.toFixed(3)))} kN/m² en la zona aligerada y ${coma(Number(l.reticular.ppAbaco.toFixed(3)))} en los ábacos (C4-i, MA3)` : `${l.losa.id}: ${coma(Number(l.pp.toFixed(3)))} kN/m²`)).join("; ")}). Las vigas rectangulares de hormigón bajo losa pesan sólo lo que su ancho no pesa ya como forjado: en una maciza, su descuelgue (C2-g, H24); en un aligerado, también γ·t menos el pp en su ancho, que es macizo (AU-4).${ctx.pilares.length ? " Los pilares pesan de forjado a forjado, sin descontar su cruce con las losas (A-9): del lado de la seguridad, como es habitual." : ""}`,
    );
    // De dónde sale el peso propio de cada forjado aligerado (revisión del usuario, 2026-11-05)
    const origenes = [
      ...ctx.losas.flatMap((l) => {
        const r = l.losa.reticular;
        if (!r) return [];
        const d = pesoReticular({ h: l.losa.espesor, hf: r.capa, bw: r.nervio, s: r.intereje }, l.gamma, r.caseton, r.relleno);
        return [`${l.losa.id}: ${textoOrigenPp({ pp: l.losa.pp, ppProcedencia: l.losa.ppProcedencia, tipo: "reticular", caseton: r.caseton ?? "hormigon" }, d)}`];
      }),
      ...ctx.panos.map((p) => `${p.pano.id}: ${p.origenPp}`),
    ];
    if (origenes.length)
      h.push(
        `Peso propio de los forjados aligerados (${origenes.join("; ")}). Lo escrito manda; si no, el relleno dado y, sin él, el estimado del casetón o la bovedilla, que es un peso específico aparente equivalente de predimensionamiento (kN por m³ del hueco entre nervios), no un peso certificado ni de norma. Nunca se suman dos.`,
      );
    for (const l of ctx.losas) {
      const r = l.reticular;
      if (!r) continue;
      const m = r.multiplicadores;
      const f = (x: number | undefined) => coma(Number((x ?? 1).toFixed(4)));
      const nr = l.losa.reticular!;
      h.push(
        r.dados
          ? `Forjado reticular ${l.losa.id}: zona aligerada con los multiplicadores dados por el usuario sobre la losa maciza de ${coma(l.material.t)} m, con el ν del material (C4-h): f11 ${f(m.f11)}, f22 ${f(m.f22)}, f12 ${f(m.f12)}, m11 ${f(m.m11)}, m22 ${f(m.m22)}, m12 ${f(m.m12)}, v13 ${f(m.v13)}, v23 ${f(m.v23)}; ${r.abacos.length} ábacos macizos.`
          : r.abaco
            ? `Forjado reticular ${l.losa.id} (nervios de ${coma(nr.nervio)} m cada ${coma(nr.intereje)} m, capa de ${coma(nr.capa)} m y canto total ${coma(l.material.t)} m), con la rigidez «uniforme» (CY3): la zona aligerada y sus ${r.abacos.length} ábacos, con la mitad de la flexión de la maciza y la torsión de su emparrillado, sin efecto Poisson (ν = 0): m11 = m22 ${f(m.m11)}, m12 ${f(m.m12)}; la membrana y el cortante, por zonas (aligerada: f11 = f22 ${f(m.f11)}, f12 ${f(m.f12)}, v13 = v23 ${f(m.v13)}; ábacos, los de la maciza).`
            : `Forjado reticular ${l.losa.id} (nervios de ${coma(nr.nervio)} m cada ${coma(nr.intereje)} m, capa de ${coma(nr.capa)} m y canto total ${coma(l.material.t)} m): la zona aligerada es una lámina maciza con los multiplicadores del emparrillado de nervios, sin efecto Poisson (ν = 0) y con el G del hormigón (C4-h, rigidez «bruta»): f11 = f22 ${f(m.f11)}, f12 ${f(m.f12)}, m11 = m22 ${f(m.m11)}, m12 ${f(m.m12)}, v13 = v23 ${f(m.v13)}; ${r.abacos.length} ábacos macizos.`,
      );
    }
  }
  if (ctx.muros.length) {
    const aux = piezas.barras.filter((b) => b.auxiliar && !b.zapata).length;
    h.push(
      `Muros mallados con láminas DKMQ con membrana con drilling en rejilla por paño: columnas en las estaciones de su eje (las mismas en todas sus plantas) y en sus puntos medios, a ~${coma(op.tamanoMalla)} m y con al menos 8 elementos por tramo recto (H17), y filas a ≤ ${coma(op.tamanoMalla)} m (${losas.muros.length} láminas; relación de aspecto máxima ${coma(Number(losas.aspectoMuros.max.toFixed(2)))}).`,
    );
    h.push(
      "Encuentros de los muros: comparten los nudos de sus aristas con los otros muros y con las losas (a ejes); en la cota de una planta, los nudos del muro en la huella de un pilar van con su enlace rígido, y entre plantas el pilar y el muro no se unen. Los nudos del muro en la cota de una planta entran en el diafragma con la misma regla que el resto, también los de lo alto de los dinteles (C3-d).",
    );
    h.push(
      `Las vigas que corren por el eje de un muro se parten en sus nudos${aux ? `; las que acaban en el extremo de un muro en su plano se prolongan dentro con ${aux} barras auxiliares de su sección a lo largo de su canto (C3-e, H05)` : ""}. Las vigas perpendiculares que acaban en un muro se unen a él por su huella: los nudos del muro a lo largo de su canto y de su ancho van con su extremo en un enlace rígido (C3-i).`,
    );
    h.push(
      `Peso propio de los muros: γ·t por m² de alzado sin huecos, de forjado a forjado, menos el solape con las losas (C3-g).${ctx.vigas.length ? " Las vigas rectangulares de hormigón que corren por el eje de un muro que les llega desde abajo pesan sólo lo que sobresalen de él, w·(b − t)/b, porque cuelgan del forjado dentro del muro (A-9)." : ""}`,
    );
  }
  if (panos.viguetas.length) {
    const lista = ctx.panos
      .map((p, i) => `${p.pano.id}: ${panos.porPano[i]!.length} viguetas ${p.textoVigueta} cada ${coma(p.pano.intereje)} m a ${coma(Number((((Math.atan2(panos.marcos[i]!.d[1], panos.marcos[i]!.d[0]) * 180) / Math.PI + 180) % 180).toFixed(2)))}°, pp ${coma(p.pano.pp)} kN/m²`)
      .join("; ");
    h.push(
      `Forjados unidireccionales como viguetas-barra (D2; ${lista}). Las viguetas de los paños contiguos con la misma dirección e intereje siguen las mismas rectas, centradas en su ancho, y son continuas sobre sus apoyos comunes (C4-a). Cada vigueta va de apoyo a apoyo (vigas, muros, pilares y bordes de losa), sin nudos intermedios y con la torsión liberada en un extremo; las de un voladizo la conservan (C4-c, E2-3).${ctx.panos.some((p) => p.seccion.material === "madera") ? " Las de madera van articuladas en todos sus apoyos, vano a vano, sin momento negativo (MD-i), salvo en los paños que las llevan continuas y sobre el apoyo del que salen en voladizo." : ""}${ctx.panos.some((p) => p.seccion.material === "acero" && p.pano.continuas === false) ? ` Las metálicas de ${ctx.panos.filter((p) => p.seccion.material === "acero" && p.pano.continuas === false).map((p) => p.pano.id).join(", ")} van articuladas en todos sus apoyos, vano a vano.` : ""}${ctx.panos.some((p) => p.pano.chapa && p.pano.continuas === false) ? ` Las franjas de chapa colaborante de ${ctx.panos.filter((p) => p.pano.chapa && p.pano.continuas === false).map((p) => p.pano.id).join(", ")} van articuladas en sus apoyos, vano a vano (CE Anejo 30 §9.4.2(5)).` : ""}`,
    );
    h.push(
      ...(ctx.panos.some((p) => p.pano.chapa) ? [`Forjados de chapa colaborante (${ctx.panos.filter((p) => p.pano.chapa).map((p) => p.pano.id).join(", ")}). ${AVISO_FABRICANTE}.`] : []),
      "Cargas de los paños (su pp, de superficie, lineales y puntuales): a las viguetas por la regla de la palanca en la dirección transversal, y a las vigas y los muros paralelos a ellas en sus lados la franja entre la última vigueta y la viga o el muro; la franja junto a un borde sin viga ni muro va a la última vigueta con su momento de transporte (C4-e). Las vigas bajo un paño pesan sólo lo que su ancho no pesa ya como paño: γ·h por su área menos el pp del paño, con el canto de la vigueta como canto del forjado (C2-g, AU-4).",
    );
    if (panos.voladizos) {
      const vigas = [...new Set([...equilibrio].map((b) => b.pieza))].sort();
      h.push(
        `Viguetas en voladizo sin otro apoyo en su línea: ${panos.voladizos} (C4-k). Su momento no lo compensa ningún vano, así que lo resiste la pieza que las sujeta. ${
          !op.torsionEquilibrio
            ? "La opción de torsión de equilibrio está desactivada: las vigas que las sujetan conservan sus modificadores de torsión."
            : vigas.length
              ? `Es torsión de equilibrio en ${vigas.length > 1 ? "las vigas" : "la viga"} ${vigas.join(", ")} (${equilibrio.size} tramos, hasta los pilares, muros o vigas que coartan su giro): su torsión no se reduce (sin el J de D4) y hay que dimensionarlas a torsión.`
              : "Las sujetan pilares, muros o losas, por su flexión: ninguna viga trabaja a torsión de equilibrio."
        }`,
      );
    }
  }
  return h;
}

/**
 * RV-a: los tramos de viga de hormigón rectangular, con un canto no mayor que el del forjado, que
 * tienen a sus lados (mirados a b/4 del eje en su punto medio, como C2-g) un reticular «uniforme» de
 * su planta y ninguna otra losa ni paño. Un lado sin losa (la viga de borde) no cuenta.
 */
function vigasPlanasEnReticular(ctx: Contexto, losas: Losas, piezas: Piezas): Set<BarraP> {
  const res = new Set<BarraP>();
  const eps = ctx.op.epsGeom;
  for (const b of piezas.barras) {
    if (b.tipo !== "viga" || b.auxiliar) continue;
    const v = ctx.vigaDe.get(b.pieza);
    const sc = v && ctx.secciones.get(v.seccion);
    if (!v || !sc || sc.material !== "hormigon" || sc.forma !== "rectangular" || sc.huella?.tipo !== "rectangulo") continue;
    const dx = b.jp[0] - b.ip[0];
    const dy = b.jp[1] - b.ip[1];
    const L = Math.hypot(dx, dy);
    if (!(L > eps)) continue;
    const M: Vec2 = [(b.ip[0] + b.jp[0]) / 2, (b.ip[1] + b.jp[1]) / 2];
    const n: Vec2 = [-dy / L, dx / L];
    let reticular = false;
    let otra = false;
    for (const s of [1, -1]) {
      const q: Vec2 = [M[0] + (s * sc.huella.b * n[0]) / 4, M[1] + (s * sc.huella.b * n[1]) / 4];
      ctx.losas.forEach((l, i) => {
        if (l.losa.planta !== v.planta || !puntoEnRegion(q, losas.regiones[i]!)) return;
        // DN: con la cara inferior de la viga no más baja que la del reticular (sin desniveles, h ≤ t); una
        // peraltada la tiene siempre en ella, y es plana si no tiene más canto
        const baja = v.posicion === "peraltada" ? sc.canto : sc.canto - (ctx.desnivelViga.get(v.id) ?? 0);
        if (l.reticular?.abaco && !l.reticular.dados && baja <= l.material.t - (v.posicion === "peraltada" ? 0 : (l.losa.desnivel ?? 0)) + eps) reticular = true;
        else otra = true;
      });
      if (ctx.panos.some((p) => p.pano.planta === v.planta && puntoEnRegion(q, p.region))) otra = true;
    }
    if (reticular && !otra) res.add(b);
  }
  return res;
}
