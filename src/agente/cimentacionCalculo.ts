/**
 * Fase ZT (`docs/fem3d/comprobaciones.md` §8.43): la cimentación en el cálculo. Con
 * `armado.cimentacionEnCalculo.balasto`, el modelo que se calcula no es el del fichero: lleva, además,
 *  - **cada zapata aislada con sus dimensiones** (B, L, h) como una losa de cimentación de la planta
 *    de su pilar (LC): su rectángulo con sus linderos y su giro (`contornoZapata`), del canto h, con el
 *    balasto del proyecto y lo horizontal coartado (lo de la losa de cimentación, LC-f). El pilar
 *    pierde su base y se apoya en ella por su huella (LC-c). Va sin peso propio (`pp: 0`): el peso de
 *    la zapata y las tierras los suma su comprobación, como siempre;
 *  - **cada viga de cimentación con sección** (b, h) entre dos de esas zapatas, como una viga de
 *    hormigón de la misma planta entre los ejes de sus pilares, que apoya en el terreno por su ancho
 *    con el mismo balasto (`Viga.cimentacion`), partida en trozos de como mucho
 *    min(0,5 m, ℓ/4) entre las caras de las zapatas (ℓ = ⁴√(4EI/(k·b)), su longitud elástica).
 *
 *  - **ZT2 (§8.49): la zapata corrida de cada muro** con sus vuelos, su canto y su parrilla: el muro lleva
 *    `cimentacion` (su planta en piezas, de una pieza en las esquinas y en las juntas con otros muros), y
 *    su base asienta y gira con el terreno; con la base articulada, asienta sin tomar momento; la zapata
 *    común de un núcleo, como un sólido rígido. Los pilares que arrancan en el muro nacen en él, y sus
 *    vigas centradoras con sección son vigas del modelo, del eje del muro al pilar interior;
 *  - **ZT2: cada zapata combinada** con sus medidas, como una losa de cimentación bajo sus pilares.
 *
 * El modelo del fichero no cambia, ni su huella: la del cálculo es la del modelo con la cimentación
 * (otra, por el balasto). Sin la opción, el modelo es el mismo objeto.
 *
 * Lo que no se mete, con su aviso: las zapatas sin dimensiones, las de pilares con base articulada o
 * sin base, las que se pisan, las de una planta con diafragma rígido, y las vigas sin sección o que no
 * van entre dos zapatas aisladas que estén en el modelo. Ésos siguen como siempre (pilar o muro
 * empotrado, viga fuera). Donde una corrida se pisa con otra zapata entran las dos, y el terreno común se
 * cuenta una vez.
 */
import { losaCimentacionMuro, losaCimentacionPilar } from "../compilador/cimentacion.ts";
import { esFabrica } from "../compilador/fabrica.ts";
import { MALLA_CIMENTACION, resolverOpciones, type Losa, type Material, type ModeloFisico, type Muro, type OpcionesCompilacion, type Pilar, type Seccion, type Vec2, type Viga } from "../compilador/fisico.ts";
import { plantasDeMadera } from "../compilador/diafragma.ts";
import { ejeSeccion } from "../compilador/puntoFijo.ts";
import { distanciaABorde, distanciaEntreSegmentos, momentosInterseccion, puntoEnPoligono } from "../compilador/poligonos.ts";
import { contornoZapata, salida, type Zapata } from "../comprobaciones/armado.ts";
import { vuelosDeTramo, type CorridaCompleta } from "../comprobaciones/armadoCorridas.ts";
import { centroCombinada, contornoCombinada, ejeCombinada } from "../comprobaciones/combinadas.ts";
import { corridaParaCalculo, cortesEnCalculo, plantaEnCalculo, salidaCentradora, type TerrenoTomado } from "../comprobaciones/corridasEnCalculo.ts";
import { convexo } from "../comprobaciones/esquinasCorrida.ts";
import { ladosPilarZapata } from "../comprobaciones/demandas/zapatas.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import { BALASTO_CALCULO, type ArmadoProyecto } from "./armaduraBase.ts";
import type { ObraProyecto } from "./obra.ts";
import { registrarEscrito } from "./modeloEscrito.ts";

/** Lo que se ha metido en el modelo. */
export interface CimentacionModelo {
  /** kN/m³. */
  balasto: number;
  /** Por pilar, la losa de su zapata. */
  zapatas: Map<string, string>;
  /** Por viga de cimentación (su id del armado), la viga del modelo. */
  vigas: Map<string, string>;
  /** ZT2: los muros sobre su zapata corrida, con las zapatas que se pisan con ella y toman el terreno común. */
  muros: Map<string, string[]>;
  /** ZT2: los pilares que nacen en uno de esos muros, con el primero de ellos. */
  pilaresEnMuro: Map<string, string>;
  /** ZT2: por zapata combinada, su losa; y por pilar suyo, la misma. */
  combinadas: Map<string, string>;
  pilaresCombinada: Map<string, string>;
  /** ZT2: por centradora de una corrida (`<muro>/<pilar>`), la viga del modelo. */
  centradoras: Map<string, string>;
  /** Los ids que no son del fichero (losas, vigas, secciones y materiales). */
  generados: Set<string>;
}

export interface ModeloCalculo {
  modelo: ModeloFisico;
  /** null: sin la opción (o sin nada que meter); el modelo es el del fichero. */
  cimentacion: CimentacionModelo | null;
  diagnosticos: Diagnostico[];
}

/** Lo del proyecto que hace falta. */
export interface ProyectoCimentacion {
  modelo: ModeloFisico;
  armado?: ArmadoProyecto;
  obra?: ObraProyecto;
  /** Sólo su ε_snap: lo que se toca (dos zapatas, una zapata y otra pieza). */
  opciones?: OpcionesCompilacion;
}

/** Lo que separa un punto de un polígono (0 dentro). */
const aPoligono = (q: Vec2, p: readonly Vec2[]): number => (puntoEnPoligono(q, p) ? 0 : distanciaABorde(q, p));
/** Lo que separa una polilínea (abierta o, con `cerrada`, un polígono) de un polígono: 0 si se cortan o una está dentro de la otra. */
function aPolilinea(l: readonly Vec2[], p: readonly Vec2[], cerrada = false): number {
  if (l.some((q) => puntoEnPoligono(q, p)) || (cerrada && p.some((q) => puntoEnPoligono(q, l)))) return 0;
  let d = Infinity;
  const n = cerrada ? l.length : l.length - 1;
  for (let i = 0; i < n; i++) for (let j = 0; j < p.length; j++) d = Math.min(d, distanciaEntreSegmentos(l[i]!, l[(i + 1) % l.length]!, p[j]!, p[(j + 1) % p.length]!));
  return d;
}

/** El hormigón de las zapatas sin el suyo ni el de la obra (el de `comprobarZapatas`). */
const FCK_DEFECTO = 25;

/** La sección del tramo más bajo de un pilar (la de `demandasZapata`). */
function seccionBase(m: ModeloFisico, p: Pilar): Seccion | undefined {
  const k = m.plantas.findIndex((x) => x.id === p.desde);
  const cabeza = k > 0 ? m.plantas[k - 1]!.id : undefined;
  const id = p.tramos?.find((t) => t.planta === cabeza)?.seccion ?? p.seccion;
  return m.secciones.find((s) => s.id === id);
}

/** La huella en planta de un pilar (la caja de su sección; un círculo, su cuadrado), girada con él. */
function huellaDe(punto: Vec2, giro: number, l: { cx: number; cy: number } | null): Vec2[] {
  const [cx, cy] = [l?.cx ?? 0, l?.cy ?? 0];
  const g = (giro * Math.PI) / 180;
  const [c, s] = [Math.cos(g), Math.sin(g)];
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]): Vec2 => [punto[0] + (a * cx * c) / 2 - (b * cy * s) / 2, punto[1] + (a * cx * s) / 2 + (b * cy * c) / 2]);
}

/** «a, b y c». */
const enumerar = (xs: string[]): string => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}` : (xs[0] ?? ""));

const completa = (z: Zapata | undefined): z is Zapata & { B: number; L: number; h: number } => !!z && [z.B, z.L, z.h].every((v) => typeof v === "number" && Number.isFinite(v) && v > 0);

/** El balasto de la opción, o null (sin la opción, o sin un balasto que valga). */
export function balastoCalculo(a: ArmadoProyecto | undefined): number | null {
  const k = a?.cimentacionEnCalculo?.balasto;
  return typeof k === "number" && Number.isFinite(k) && k >= BALASTO_CALCULO[0] && k <= BALASTO_CALCULO[1] ? k : null;
}

/**
 * El modelo que se calcula: el del fichero o, con la cimentación en el cálculo, el que la lleva.
 * `balasto`: sin darlo, el de la opción del proyecto; null, sin la cimentación aunque el proyecto la
 * pida; un número, con ella y ese balasto aunque no la pida (`fem balastos`).
 */
export function modeloCalculo(p: ProyectoCimentacion, balasto?: number | null): ModeloCalculo {
  const m = p.modelo;
  const sin = (diagnosticos: Diagnostico[] = []): ModeloCalculo => ({ modelo: m, cimentacion: null, diagnosticos });
  if (balasto === null) return sin();
  const opcion = p.armado?.cimentacionEnCalculo;
  if (balasto === undefined) {
    if (!opcion) return sin();
    if (opcion.balasto === undefined)
      return sin([{ codigo: "cimentacion-calculo/sin-balasto", severidad: "aviso", mensaje: "La cimentación en el cálculo (armado.cimentacionEnCalculo) no tiene balasto: no se aplica, y los pilares siguen empotrados con las zapatas fuera del modelo. El módulo de balasto (kN/m³) lo da el ingeniero (del estudio geotécnico o, sin él, probando varios con «fem balastos»): no hay valor por defecto." }]);
    const k = balastoCalculo(p.armado);
    // Un balasto que no vale es un error del armado (`comprobarArmado`); aquí, su aviso (para las órdenes que
    // no comprueban el armado: calcular, consultar, render)
    if (k === null)
      return sin([{ codigo: "cimentacion-calculo/balasto-no-vale", severidad: "aviso", mensaje: `El balasto de la cimentación en el cálculo (armado.cimentacionEnCalculo.balasto: ${JSON.stringify(opcion.balasto)}) no vale (kN/m³, entre ${BALASTO_CALCULO[0]} y ${BALASTO_CALCULO[1]}): no se aplica, y los pilares siguen empotrados con las zapatas fuera del modelo.` }]);
    balasto = k;
  }
  const k = balasto;
  const zapatas = p.armado?.zapatas ?? {};
  const diagnosticos: Diagnostico[] = [];
  const ids = new Set<string>([...m.plantas, ...m.materiales, ...m.secciones, ...(m.pilares ?? []), ...(m.vigas ?? []), ...(m.losas ?? []), ...(m.muros ?? []), ...(m.apoyos ?? []), ...(m.apoyosLineales ?? []), ...(m.barras ?? []), ...(m.cargas ?? []), ...m.casos].map((x) => x.id));
  const generados = new Set<string>();
  const nuevoId = (base: string): string => {
    let id = base;
    for (let n = 2; ids.has(id); n++) id = `${base}-${n}`;
    ids.add(id);
    generados.add(id);
    return id;
  };
  const materiales = [...m.materiales];
  const secciones = [...m.secciones];
  const materialDe = new Map(m.materiales.map((x) => [x.id, x]));
  let porDefecto: string | undefined;
  const lista = (xs: string[]) => xs.join(", ");
  /** El hormigón de una zapata o una viga: el suyo, el de la obra o HA-25 (que se añade si no está). */
  const hormigon = (id: string | undefined): Material => {
    const x = id ?? p.obra?.materiales?.zapatas;
    const mat = x !== undefined ? materialDe.get(x) : undefined;
    if (mat && mat.tipo === "hormigon") return mat;
    if (!porDefecto) {
      const nuevo: Material = { id: nuevoId(`HA-${FCK_DEFECTO}`), tipo: "hormigon", fck: FCK_DEFECTO };
      materiales.push(nuevo);
      materialDe.set(nuevo.id, nuevo);
      porDefecto = nuevo.id;
    }
    return materialDe.get(porDefecto)!;
  };

  // ─── Los muros con zapata corrida (ZT2) ──────────────────────────────────────────────────────
  const eps = resolverOpciones(p.opciones).epsSnap;
  const indicePlanta = new Map(m.plantas.map((x, i) => [x.id, i]));
  const deMadera = plantasDeMadera(m);
  const conCimentacion = new Set((m.losas ?? []).filter((l) => l.cimentacion).map((l) => l.planta));
  /** Una planta con diafragma rígido (una cimentación escalonada, en una planta de forjados): lo que apoya en el terreno se lo quitaría. */
  const rigida = (planta: string): boolean => {
    const i = indicePlanta.get(planta) ?? -1;
    return i !== m.plantas.length - 1 && (m.plantas[i]?.diafragma ?? (deMadera.has(planta) ? "ninguno" : "rigido")) === "rigido" && !conCimentacion.has(planta);
  };
  const corridas = p.armado?.zapatasCorridas ?? {};
  const murosFuera = { sinDimensiones: [] as string[], escalonadas: [] as string[], comunArticulada: [] as string[], comunAbierta: [] as string[], solapadas: [] as string[] };
  const conCorrida: { w: Muro; z: CorridaCompleta }[] = [];
  for (const w of [...(m.muros ?? [])].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    if (!(w.id in corridas) || w.base === "ninguno" || w.cimentacion || losaCimentacionMuro(m, w, eps)) continue;
    const c = corridaParaCalculo(w, corridas[w.id]);
    if ("motivo" in c) (c.motivo === "sin-dimensiones" ? murosFuera.sinDimensiones : c.motivo === "comun-articulada" ? murosFuera.comunArticulada : murosFuera.comunAbierta).push(w.id);
    else if (rigida(w.desde) || m.plantas[indicePlanta.get(w.desde) ?? -1]?.diafragma === "rigido") murosFuera.escalonadas.push(w.id);
    else conCorrida.push({ w, z: c.z });
  }
  const pilarDe = new Map((m.pilares ?? []).map((x) => [x.id, x]));
  const geometria = new Map<string, { punto: Vec2; giro: number; cx: number; cy: number; circular: boolean }>();
  for (const x of m.pilares ?? []) {
    const s = seccionBase(m, x);
    const l = s ? ladosPilarZapata(s) : null;
    geometria.set(x.id, { punto: ejeSeccion(x, s), giro: x.giro ?? 0, cx: l?.cx ?? 0, cy: l?.cy ?? 0, circular: l?.circular ?? false });
  }
  /** El muro con corrida en el que arranca un pilar: el que pasa por su huella (los une un enlace rígido, C2-d). */
  const muroDePilar = (x: Pilar): string | undefined => {
    const g = geometria.get(x.id)!;
    return conCorrida.find(({ w }) => w.desde === x.desde && aPolilinea(w.puntos, huellaDe(g.punto, g.giro, g)) < 1e-6)?.w.id;
  };

  // ─── Las zapatas aisladas y las combinadas ───────────────────────────────────────────────────
  const enCombinada = new Set(Object.values(p.armado?.zapatasCombinadas ?? {}).flatMap((z) => z?.pilares ?? []));
  const fuera = { sinDimensiones: [] as string[], articulado: [] as string[], sinBase: [] as string[], combinada: [] as string[], enMuro: [] as string[], escalonadas: [] as string[], solapadas: [] as string[], tocan: [] as string[] };
  /** Una zapata que se mete como losa de cimentación: la aislada de un pilar (`clave`, su pilar) o una combinada (`clave`, su id). */
  interface Candidata {
    clave: string;
    combinada: boolean;
    pilares: Pilar[];
    planta: string;
    contorno: Vec2[];
    h: number;
    material: string | undefined;
  }
  const candidatas: Candidata[] = [];
  for (const id of Object.keys(zapatas).sort()) {
    const pilar = pilarDe.get(id);
    const z = zapatas[id];
    if (!pilar) continue;
    if (!completa(z)) {
      fuera.sinDimensiones.push(id);
      continue;
    }
    if (enCombinada.has(id)) {
      fuera.combinada.push(id);
      continue;
    }
    if (pilar.base !== "ninguno" && muroDePilar(pilar)) {
      fuera.enMuro.push(id);
      continue;
    }
    if (pilar.base === "articulado") {
      fuera.articulado.push(id);
      continue;
    }
    if (pilar.base === "ninguno") {
      fuera.sinBase.push(id);
      continue;
    }
    candidatas.push({ clave: id, combinada: false, pilares: [pilar], planta: pilar.desde, contorno: contornoZapata(geometria.get(id)!, z), h: z.h, material: z.material });
  }
  const combinadasFuera: string[] = [];
  for (const [id, z] of Object.entries(p.armado?.zapatasCombinadas ?? {}).sort(([x], [y]) => (x < y ? -1 : 1))) {
    const no = (motivo: string) => combinadasFuera.push(`${id} (${motivo})`);
    const ps = (z?.pilares ?? []).map((x) => pilarDe.get(x));
    if (!(typeof z?.L === "number" && z.L > 0 && typeof z.B === "number" && z.B > 0 && typeof z.h === "number" && z.h > 0)) no("sin dimensiones: L, B, h");
    else if (ps.some((x) => !x) || new Set(ps.map((x) => x!.desde)).size !== 1) no("sus pilares no están en el modelo o no arrancan en la misma planta");
    else if (ps.some((x) => x!.base === "articulado")) no("algún pilar tiene la base articulada");
    else if (ps.some((x) => x!.base === "ninguno")) no("algún pilar nace sobre otra pieza");
    else if (ps.some((x) => muroDePilar(x!))) no("algún pilar arranca en un muro con su zapata corrida");
    else {
      const ej = ejeCombinada(ps.map((x) => ({ pilar: x!.id, ...geometria.get(x!.id)! })));
      if (!ej.valido) no(ej.motivo);
      else candidatas.push({ clave: id, combinada: true, pilares: ps as Pilar[], planta: ps[0]!.desde, contorno: contornoCombinada(ej.eje, centroCombinada(ej.eje, z, z.L), z.L, z.B), h: z.h, material: z.material });
    }
  }
  // Lo que se toca, a menos de ε_snap (el arreglo lo uniría): dos zapatas no son aisladas, y se quedan
  // fuera las dos; una zapata que toca otra pieza que se apoya en su planta (una losa o un forjado, un
  // muro, otro pilar, un apoyo) le quitaría su apoyo o se lo daría a la zapata, y se queda fuera
  const pisan = new Set<Candidata>();
  for (let i = 0; i < candidatas.length; i++)
    for (let j = i + 1; j < candidatas.length; j++) {
      const [a, b] = [candidatas[i]!, candidatas[j]!];
      if (a.planta !== b.planta) continue;
      if (aPolilinea(a.contorno, b.contorno, true) < eps) {
        pisan.add(a);
        pisan.add(b);
      }
    }
  for (const c of candidatas) {
    if (!pisan.has(c)) continue;
    if (c.combinada) combinadasFuera.push(`${c.clave} (se pisa o se toca con otra zapata, a menos de ${Math.round(eps * 100)} cm)`);
    else fuera.solapadas.push(c.clave);
  }
  const tocan = new Map<string, string>();
  const dentro: Candidata[] = [];
  for (const c of candidatas) {
    if (pisan.has(c)) continue;
    const pl = c.planta;
    // Una zapata escalonada, en una planta de forjados: su losa de cimentación le quitaría el diafragma rígido
    if (rigida(pl)) {
      if (c.combinada) combinadasFuera.push(`${c.clave} (en una planta de forjados con diafragma rígido)`);
      else fuera.escalonadas.push(c.clave);
      continue;
    }
    const suyos = new Set(c.pilares.map((x) => x.id));
    const otra =
      (m.losas ?? []).find((l) => l.planta === pl && aPolilinea(l.contorno, c.contorno, true) < eps) ??
      (m.panos ?? []).find((x) => x.planta === pl && aPolilinea(x.contorno, c.contorno, true) < eps) ??
      (m.muros ?? []).find((x) => x.desde === pl && x.base !== "ninguno" && aPolilinea(x.puntos, c.contorno) < eps + x.espesor / 2) ??
      (m.pilares ?? []).find((x) => !suyos.has(x.id) && x.desde === pl && aPoligono([x.x, x.y], c.contorno) < eps) ??
      (m.apoyos ?? []).find((x) => x.planta === pl && aPoligono([x.x, x.y], c.contorno) < eps) ??
      (m.apoyosLineales ?? []).find((x) => x.planta === pl && aPolilinea(x.puntos, c.contorno) < eps);
    if (otra) {
      if (c.combinada) combinadasFuera.push(`${c.clave} (toca ${otra.id}, que se apoya en su planta)`);
      else {
        fuera.tocan.push(c.clave);
        tocan.set(c.clave, otra.id);
      }
      continue;
    }
    dentro.push(c);
  }
  const losas: Losa[] = [];
  const pilares = new Map<string, Pilar>();
  const zapataDe = new Map<string, string>();
  const combinadaDe = new Map<string, string>();
  const pilaresCombinada = new Map<string, string>();
  const puntoDe = new Map<string, Vec2>();
  const contornoDe = new Map<string, Vec2[]>();
  /** Lo que cada zapata toma del terreno, por planta. */
  const tomado = new Map<string, TerrenoTomado[]>();
  const tomar = (planta: string, t: TerrenoTomado) => tomado.set(planta, [...(tomado.get(planta) ?? []), t]);
  const sinEmpotramiento: string[] = [];
  /** Sin el empotramiento parcial de su base (CY2), que es la flexibilidad del terreno que ahora da la zapata: no se cuenta dos veces. */
  const sinEmpotrar = (x: Pilar): Pilar => {
    if (x.empotramiento?.base === undefined) return x;
    const { base: _, ...cabeza } = x.empotramiento;
    const { empotramiento: __, ...resto } = x;
    sinEmpotramiento.push(x.id);
    return Object.keys(cabeza).length ? { ...resto, empotramiento: cabeza } : resto;
  };
  for (const c of dentro) {
    const id = nuevoId(c.combinada ? `ZC-${c.clave}` : `Z-${c.clave}`);
    losas.push({ id, nombre: c.combinada ? `Zapata combinada ${c.clave} (${c.pilares.map((x) => x.id).join(", ")})` : `Zapata de ${c.clave}`, planta: c.planta, contorno: c.contorno, espesor: c.h, material: hormigon(c.material).id, pp: 0, cimentacion: { balasto: k } });
    // Sin base escrita: se apoyan en su zapata (LC-c)
    for (const x of c.pilares) {
      const { base: _, ...resto } = x;
      pilares.set(x.id, sinEmpotrar(resto));
      if (c.combinada) pilaresCombinada.set(x.id, id);
    }
    if (c.combinada) combinadaDe.set(c.clave, id);
    else {
      zapataDe.set(c.clave, id);
      puntoDe.set(c.clave, geometria.get(c.clave)!.punto);
    }
    contornoDe.set(c.clave, c.contorno);
    tomar(c.planta, { id: c.combinada ? `la combinada ${c.clave}` : `la zapata de ${c.clave}`, poligono: c.contorno });
  }

  // ─── La planta de las corridas: lo que otra zapata no toma ───────────────────────────────────
  const muros = new Map<string, Muro>();
  const enModelo = new Map<string, string[]>();
  const piezasMuro: { muro: string; planta: string; poligono: readonly Vec2[] }[] = [];
  const cortes = new Map([...new Set(conCorrida.map((x) => x.w.desde))].flatMap((pl) => [...cortesEnCalculo(conCorrida.filter((x) => x.w.desde === pl))]));
  const seccionDeCorrida = (w: Muro, z: CorridaCompleta) => ({
    canto: z.h,
    anchos: w.puntos.slice(1).map((_, i) => {
      const v = vuelosDeTramo(z, i);
      return w.espesor + v.izquierda! + v.derecha!;
    }),
    material: hormigon(z.material).id,
  });
  const comunes = (x: { z: CorridaCompleta }) => (x.z.comun ? 0 : 1);
  for (const { w, z } of [...conCorrida].sort((a, b) => comunes(a) - comunes(b))) {
    // Una losa de cimentación del proyecto junto a él: suyo es su terreno
    const dePlanta = (m.losas ?? []).filter((l) => l.cimentacion && l.planta === w.desde);
    const entera = (l: Losa) => !l.huecos?.length && convexo(l.contorno);
    const x = plantaEnCalculo(w, z, cortes.get(w.id), [...dePlanta.filter(entera).map((l) => ({ id: `la losa ${l.id}`, poligono: l.contorno })), ...(tomado.get(w.desde) ?? [])]);
    // Una losa con huecos o cóncava no se le resta por piezas: si se pisan, el muro se queda fuera
    const otra = dePlanta.find((l) => !entera(l) && x.piezas.some((y) => momentosInterseccion({ contorno: l.contorno, huecos: l.huecos ?? [] }, y.poligono).A > 1e-4));
    if (otra) {
      murosFuera.solapadas.push(`${w.id} (la losa ${otra.id})`);
      continue;
    }
    if (!x.piezas.length || (!x.rigida && w.puntos.slice(1).some((_, i) => !x.piezas.some((y) => y.tramo === i + 1)))) {
      murosFuera.solapadas.push(`${w.id} (${lista(x.solapa)})`);
      continue;
    }
    // Un muro de fábrica no reparte a lo largo aunque su base sea articulada: lo hace su zapata, con su barra
    const deFabrica = esFabrica(m.materiales.find((y) => y.id === w.material));
    muros.set(w.id, { ...w, ...(deFabrica && w.base === "articulado" ? { base: "empotrado" as const } : {}), cimentacion: { balasto: k, piezas: x.piezas, ...(x.rigida ? { rigida: true as const } : w.base === "articulado" && !deFabrica ? {} : { seccion: seccionDeCorrida(w, z) }) } });
    enModelo.set(w.id, x.solapa);
    for (const y of x.piezas) {
      piezasMuro.push({ muro: w.id, planta: w.desde, poligono: y.poligono });
      tomar(w.desde, { id: `la de ${w.id}`, poligono: y.poligono });
    }
  }
  // Los pilares que arrancan en uno de esos muros nacen en él, unidos por su huella
  const pilaresEnMuro = new Map<string, string>();
  for (const x of m.pilares ?? []) {
    if (pilares.has(x.id) || x.base === "ninguno") continue;
    const w = muroDePilar(x);
    if (!w || !muros.has(w)) continue;
    pilaresEnMuro.set(x.id, w);
    // Articulado en su base: con la base "ninguno", la articulación va en el extremo de su barra
    const libre = x.base === "articulado" ? { liberaciones: { ...x.liberaciones, base: (x.liberaciones?.base ?? [false, false, false, false, false, false]).map((v, i) => v || i >= 4) as unknown as NonNullable<NonNullable<Pilar["liberaciones"]>["base"]> } } : {};
    pilares.set(x.id, sinEmpotrar({ ...x, ...libre, base: "ninguno" }));
  }

  // ─── Las vigas de cimentación ────────────────────────────────────────────────────────────────
  const vigas: Viga[] = [];
  const vigaDe = new Map<string, string>();
  const centradoras = new Map<string, string>();
  const vigasFuera = { sinSeccion: [] as string[], sinZapata: [] as string[], cruzan: [] as string[] };
  const seccionDe = new Map<string, string>();
  /** La zapata del modelo por la que pasa una viga, sin las de sus extremos. */
  const cruzada = (eje: [Vec2, Vec2], planta: string, zapatasSuyas: string[], murosSuyos: string[]): string | undefined =>
    dentro.find((c) => c.planta === planta && !zapatasSuyas.includes(c.clave) && aPolilinea(eje, c.contorno) < eps)?.clave ?? piezasMuro.find((x) => x.planta === planta && !murosSuyos.includes(x.muro) && aPolilinea(eje, x.poligono) < eps)?.muro;
  /** Una viga de hormigón sobre el terreno de A a B, partida entre las caras de sus dos zapatas (a s0 y s1 de A). */
  const meterViga = (idBase: string, nombre: string, planta: string, A: Vec2, B: Vec2, b: number, h: number, material: string | undefined, s0: number, s1: number): string => {
    const mat = hormigon(material);
    const clave = `${b}×${h}|${mat.id}`;
    let sid = seccionDe.get(clave);
    if (!sid) {
      sid = nuevoId(`VC${Math.round(100 * b)}x${Math.round(100 * h)}`);
      secciones.push({ id: sid, material: mat.id, forma: "rectangular", b, h });
      seccionDe.set(clave, sid);
    }
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    const u: Vec2 = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
    const E = 8500 * Math.cbrt((mat.tipo === "hormigon" ? mat.fck : FCK_DEFECTO) + 8) * 1000;
    const le = Math.pow((4 * E * ((b * h ** 3) / 12)) / (k * b), 0.25);
    const paso = Math.min(0.5, le / MALLA_CIMENTACION);
    const puntos: Vec2[] = [A];
    if (s1 - s0 > 1e-3) {
      const n = Math.max(1, Math.ceil((s1 - s0) / paso));
      for (let j = 0; j <= n; j++) {
        const s = s0 + ((s1 - s0) * j) / n;
        if (s > 1e-3 && s < L - 1e-3) puntos.push([A[0] + u[0] * s, A[1] + u[1] * s]);
      }
    }
    puntos.push(B);
    const vid = nuevoId(idBase);
    vigas.push({ id: vid, nombre, planta, puntos, seccion: sid, cimentacion: { balasto: k } });
    return vid;
  };
  for (const id of Object.keys(p.armado?.vigasCimentacion ?? {}).sort()) {
    const v = p.armado!.vigasCimentacion![id]!;
    if (!(typeof v.b === "number" && v.b > 0 && typeof v.h === "number" && v.h > 0)) {
      vigasFuera.sinSeccion.push(id);
      continue;
    }
    const [A, B] = [puntoDe.get(v.de), puntoDe.get(v.a)];
    const [pa, pb] = [pilarDe.get(v.de), pilarDe.get(v.a)];
    if (!A || !B || !pa || !pb || pa.desde !== pb.desde) {
      vigasFuera.sinZapata.push(id);
      continue;
    }
    // Una viga que pasa por otra zapata (tres pilares en fila): se comprobaría de punta a punta, también dentro
    // de la de en medio; van dos, de pilar a pilar
    const cruza = cruzada([A, B], pa.desde, [v.de, v.a], []);
    if (cruza) {
      vigasFuera.cruzan.push(`${id} (por la de ${cruza})`);
      continue;
    }
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (!(L > 1e-6)) {
      vigasFuera.sinZapata.push(id);
      continue;
    }
    // Los puntos intermedios, en la parte libre entre las caras de las dos zapatas
    const u: Vec2 = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
    const vid = meterViga(`C-${id}`, `Viga de cimentación ${id} (${v.de}–${v.a})`, pa.desde, A, B, v.b, v.h, v.material, salida(contornoDe.get(v.de)!, A, u), L - salida(contornoDe.get(v.a)!, B, [-u[0], -u[1]]));
    vigaDe.set(id, vid);
  }
  // ZT2: las centradoras de las corridas, del eje del muro al del pilar interior
  const centradorasFuera: string[] = [];
  for (const { w, z } of conCorrida) {
    if (!muros.has(w.id) || z.comun) continue;
    for (const [pilar, c] of Object.entries(z.centradoras ?? {}).sort(([x], [y]) => (x < y ? -1 : 1))) {
      const no = (motivo: string) => centradorasFuera.push(`${w.id}–${pilar} (${motivo})`);
      const P = puntoDe.get(pilar);
      if (!(typeof c?.b === "number" && c.b > 0 && typeof c.h === "number" && c.h > 0)) no("sin sección: b, h");
      else if (!P || pilarDe.get(pilar)!.desde !== w.desde) no(`la zapata aislada de ${pilar} no está en el modelo`);
      else {
        const x = salidaCentradora(w, P);
        if (!x || !(x.luz > 1e-6)) {
          no("no cae frente a ningún tramo del muro");
          continue;
        }
        const u: Vec2 = [(P[0] - x.S[0]) / x.luz, (P[1] - x.S[1]) / x.luz];
        const v = vuelosDeTramo(z, x.tramo);
        const s0 = w.espesor / 2 + (x.lado > 0 ? v.derecha! : v.izquierda!);
        const s1 = x.luz - salida(contornoDe.get(pilar)!, P, [-u[0], -u[1]]);
        const cruza = cruzada([x.S, P], w.desde, [pilar], [w.id]);
        if (cruza) no(`pasa por la zapata de ${cruza}`);
        else if (!(s1 - s0 > 0.05)) no("entre las dos zapatas no queda viga");
        else centradoras.set(`${w.id}/${pilar}`, meterViga(`C-${w.id}-${pilar}`, `Viga centradora de ${w.id} a ${pilar}`, w.desde, x.S, P, c.b, c.h, z.material, s0, s1));
      }
    }
  }

  // ─── Los avisos ──────────────────────────────────────────────────────────────────────────────
  const motivos = [
    ...(fuera.sinDimensiones.length ? [`sin dimensiones (B, L, h): ${lista(fuera.sinDimensiones)}`] : []),
    ...(fuera.combinada.length ? [`de pilares de una zapata combinada: ${lista(fuera.combinada)}`] : []),
    ...(fuera.enMuro.length ? [`de pilares que arrancan en un muro con su zapata corrida (su carga va a ella): ${lista(fuera.enMuro)}`] : []),
    ...(fuera.articulado.length ? [`de pilares con la base articulada: ${lista(fuera.articulado)}`] : []),
    ...(fuera.sinBase.length ? [`de pilares sin base (nacen sobre otra pieza): ${lista(fuera.sinBase)}`] : []),
    ...(fuera.escalonadas.length ? [`en una planta de forjados con diafragma rígido (una zapata escalonada: su losa de cimentación se lo quitaría): ${lista(fuera.escalonadas)}`] : []),
    ...(fuera.solapadas.length ? [`que se pisan o se tocan con otra, a menos de ${Math.round(eps * 100)} cm (no son aisladas): ${lista(fuera.solapadas)}`] : []),
    ...(fuera.tocan.length ? [`que tocan otra pieza que se apoya en su planta (una losa o un forjado, un muro, otro pilar o un apoyo): ${fuera.tocan.map((x) => `${x} (${tocan.get(x)})`).join(", ")}`] : []),
  ];
  const quedan = [...fuera.sinDimensiones, ...fuera.combinada, ...fuera.enMuro, ...fuera.articulado, ...fuera.sinBase, ...fuera.escalonadas, ...fuera.solapadas, ...fuera.tocan];
  if (motivos.length)
    diagnosticos.push({ codigo: "cimentacion-calculo/zapatas-fuera", severidad: "aviso", mensaje: `La cimentación en el cálculo no mete estas zapatas, que siguen fuera del modelo (con su pilar como estaba): ${motivos.join("; ")}.`, ids: quedan });
  if (combinadasFuera.length)
    diagnosticos.push({ codigo: "cimentacion-calculo/combinadas-fuera", severidad: "aviso", mensaje: `La cimentación en el cálculo no mete estas zapatas combinadas, que siguen fuera del modelo (con sus pilares como estaban): ${combinadasFuera.join("; ")}.`, ids: combinadasFuera.map((x) => x.split(" ")[0]!) });
  const mmotivos = [
    ...(murosFuera.sinDimensiones.length ? [`sin sus vuelos, su canto o su parrilla: ${lista(murosFuera.sinDimensiones)}`] : []),
    ...(murosFuera.escalonadas.length ? [`en una planta con diafragma rígido (el terreno sujeta la base en horizontal, y un nudo no puede ir en las dos cosas): ${lista(murosFuera.escalonadas)}`] : []),
    ...(murosFuera.comunArticulada.length ? [`una zapata común bajo un muro con la base articulada: ${lista(murosFuera.comunArticulada)}`] : []),
    ...(murosFuera.comunAbierta.length ? [`una zapata común bajo un muro que no encierra un recinto: ${lista(murosFuera.comunAbierta)}`] : []),
    ...(murosFuera.solapadas.length ? [`con algún tramo entero sobre otra zapata, o que se pisa con una losa de cimentación con huecos o cóncava: ${lista(murosFuera.solapadas)}`] : []),
  ];
  const mquedan = [...murosFuera.sinDimensiones, ...murosFuera.escalonadas, ...murosFuera.comunArticulada, ...murosFuera.comunAbierta, ...murosFuera.solapadas.map((x) => x.split(" ")[0]!)];
  if (mmotivos.length)
    diagnosticos.push({ codigo: "cimentacion-calculo/corridas-fuera", severidad: "aviso", mensaje: `La cimentación en el cálculo no mete las zapatas corridas de estos muros, que siguen con su base como estaba: ${mmotivos.join("; ")}.`, ids: mquedan });
  if (centradorasFuera.length)
    diagnosticos.push({ codigo: "cimentacion-calculo/centradoras-fuera", severidad: "aviso", mensaje: `La cimentación en el cálculo no mete estas vigas centradoras de zapatas corridas: ${centradorasFuera.join("; ")}. La zapata del muro va sin ellas: lo que da es la base del muro sobre su terreno excéntrico.`, ids: [...new Set(centradorasFuera.map((x) => x.split("–")[0]!))] });
  const pisadas = [...enModelo].filter(([, x]) => x.length);
  if (pisadas.length)
    diagnosticos.push({ codigo: "cimentacion-calculo/corridas-solapadas", severidad: "aviso", mensaje: `Hay zapatas que se pisan en el cálculo: ${pisadas.map(([w, x]) => `la corrida de ${w} con ${lista(x)}`).join("; ")}. Entran las dos y el terreno común se cuenta una vez (se lo queda la segunda), pero dos zapatas no caben en el mismo sitio: únelas en una sola cimentación.`, ids: pisadas.map(([w]) => w) });
  const vmotivos = [
    ...(vigasFuera.sinSeccion.length ? [`sin sección (b, h): ${lista(vigasFuera.sinSeccion)}`] : []),
    ...(vigasFuera.sinZapata.length ? [`que no van entre dos zapatas aisladas que estén en el modelo, en la misma planta: ${lista(vigasFuera.sinZapata)}`] : []),
    ...(vigasFuera.cruzan.length ? [`que pasan por otra zapata (pártalas, de pilar a pilar): ${lista(vigasFuera.cruzan)}`] : []),
  ];
  if (vmotivos.length)
    diagnosticos.push({ codigo: "cimentacion-calculo/vigas-fuera", severidad: "aviso", mensaje: `La cimentación en el cálculo no mete estas vigas de cimentación, que siguen fuera del modelo: ${vmotivos.join("; ")}.`, ids: [...vigasFuera.sinSeccion, ...vigasFuera.sinZapata, ...vigasFuera.cruzan.map((x) => x.split(" ")[0]!)] });
  if (!losas.length && !muros.size) {
    diagnosticos.push({ codigo: "cimentacion-calculo/nada", severidad: "aviso", mensaje: "La cimentación en el cálculo no tiene ninguna zapata que meter en el modelo (hacen falta zapatas con sus dimensiones: armado.zapatas, armado.zapatasCombinadas o armado.zapatasCorridas): el modelo es el del fichero." });
    return { modelo: m, cimentacion: null, diagnosticos };
  }
  // Lo que sigue apoyado sin asentar: junto a zapatas que asientan, se lleva carga (un apoyo rígido entre muelles)
  const rigidos = [
    ...(m.pilares ?? []).filter((x) => !pilares.has(x.id) && x.base !== "ninguno" && !losaCimentacionPilar(m, x, eps)).map((x) => x.id),
    ...(m.muros ?? []).filter((x) => !muros.has(x.id) && x.base !== "ninguno" && !losaCimentacionMuro(m, x, eps)).map((x) => x.id),
    ...(m.apoyos ?? []).map((x) => x.id),
    ...(m.apoyosLineales ?? []).map((x) => x.id),
  ];
  if (rigidos.length)
    diagnosticos.push({
      codigo: "cimentacion-calculo/apoyos-rigidos",
      severidad: "aviso",
      mensaje: `Con la cimentación en el cálculo, esto sigue apoyado sin asentar: ${lista(rigidos.slice(0, 20))}${rigidos.length > 20 ? ` y ${rigidos.length - 20} más` : ""}. Junto a zapatas que asientan, un apoyo rígido se lleva más carga de la que le toca: mira sus reacciones frente a las de antes, o mete también su cimentación en el cálculo (sus zapatas con sus dimensiones, o una losa de cimentación).`,
      ids: rigidos,
    });
  if (sinEmpotramiento.length)
    diagnosticos.push({
      codigo: "cimentacion-calculo/empotramiento-base",
      severidad: "aviso",
      mensaje: `Con su zapata en el cálculo, la base de ${lista(sinEmpotramiento)} gira con el terreno: su empotramiento parcial de la base (empotramiento.base) no se aplica, para no contar dos veces la flexibilidad de la cimentación.`,
      ids: sinEmpotramiento,
    });
  diagnosticos.push({
    codigo: "cimentacion-calculo/hipotesis",
    severidad: "info",
    mensaje: `La cimentación va en el cálculo, sobre el terreno con un balasto de ${k} kN/m³ (Winkler, lineal): ${enumerar([
      ...(zapataDe.size ? [`${zapataDe.size} zapata${zapataDe.size > 1 ? "s aisladas" : " aislada"}${combinadaDe.size ? ` y ${combinadaDe.size} combinada${combinadaDe.size > 1 ? "s" : ""}` : ""} como losas de cimentación con lo horizontal coartado`] : combinadaDe.size ? [`${combinadaDe.size} zapata${combinadaDe.size > 1 ? "s combinadas" : " combinada"} como losa${combinadaDe.size > 1 ? "s" : ""} de cimentación con lo horizontal coartado`] : []),
      ...(muros.size ? [`${muros.size === 1 ? "la zapata corrida de" : "las zapatas corridas de"} ${lista([...muros.keys()])}, que asienta${muros.size > 1 ? "n" : ""} y gira${muros.size > 1 ? "n" : ""} con la base de su muro (la excéntrica de una medianera la equilibran el muro y los forjados del modelo, no el reparto uniforme)`] : []),
      ...(vigas.length ? [`${vigas.length} viga${vigas.length > 1 ? "s" : ""} de cimentación apoyada${vigas.length > 1 ? "s" : ""} en el terreno por su ancho`] : []),
    ])}. Sus pilares se apoyan en ellas (sin base)${pilaresEnMuro.size ? `, y ${lista([...pilaresEnMuro.keys()])} ${pilaresEnMuro.size > 1 ? "nacen" : "nace"} en su muro` : ""}. El terreno no se quita donde tracciona: una zapata que despega lo dice su comprobación.`,
  });
  const modelo: ModeloFisico = {
    ...m,
    materiales,
    secciones,
    pilares: (m.pilares ?? []).map((x) => pilares.get(x.id) ?? x),
    losas: [...(m.losas ?? []), ...losas],
    ...(muros.size ? { muros: m.muros!.map((x) => muros.get(x.id) ?? x) } : {}),
    ...(vigas.length || m.vigas ? { vigas: [...(m.vigas ?? []), ...vigas] } : {}),
  };
  // La sensatez de los datos se mira en el modelo escrito (`modeloEscrito`)
  return { modelo: registrarEscrito(modelo, m), cimentacion: { balasto: k, zapatas: zapataDe, vigas: vigaDe, muros: enModelo, pilaresEnMuro, combinadas: combinadaDe, pilaresCombinada, centradoras, generados }, diagnosticos };
}

/** Los avisos del compilador y de la sensatez que son de lo que la cimentación ha metido y no dicen nada al ingeniero (el pp = 0 de las zapatas). */
export function diagnosticoAjeno(d: Diagnostico, c: CimentacionModelo | null): boolean {
  return !!c && (d.codigo === "forjado/pp-nulo" || d.codigo === "sensatez/pp") && !!d.ids?.length && d.ids.every((id) => c.generados.has(id));
}

/**
 * Lo del armado que cambia el modelo del cálculo (la opción, y con ella las medidas, la posición y el
 * hormigón de las zapatas, las combinadas y las corridas, y la sección de las vigas de cimentación), como texto: dos
 * armados con la misma clave dan el mismo modelo. Sin la opción, "". La app reabre su sesión cuando
 * cambia (el resto del armado no entra en el cálculo).
 */
export function claveCimentacionCalculo(a: ArmadoProyecto | undefined): string {
  const o = a?.cimentacionEnCalculo;
  if (!o) return "";
  // Sin un balasto que valga no se aplica (sólo su aviso): las medidas no cambian el modelo
  if (balastoCalculo(a) === null) return JSON.stringify({ o });
  const zapatas = Object.entries(a.zapatas ?? {})
    .sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0))
    .map(([id, z]) => [id, z?.B, z?.L, z?.h, z?.linderos ?? null, z?.material ?? null]);
  const combinadas = Object.entries(a.zapatasCombinadas ?? {})
    .sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0))
    .map(([id, z]) => [id, z?.pilares ?? [], z?.L, z?.B, z?.h, z?.centro ?? null, z?.lindero ?? null, z?.material ?? null]);
  // De una corrida, su planta y su canto; que tenga parrilla (sin ella no está entera), no cuál
  const corridas = Object.entries(a.zapatasCorridas ?? {})
    .sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0))
    .map(([id, z]) => [id, z?.vueloIzquierda, z?.vueloDerecha, z?.lindero ?? null, z?.tramos ?? null, z?.comun ?? null, z?.h, !!z?.inferior, z?.material ?? null, Object.entries(z?.centradoras ?? {}).map(([p, c]) => [p, c?.b, c?.h])]);
  const vigas = Object.entries(a.vigasCimentacion ?? {})
    .sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0))
    .map(([id, v]) => [id, v?.de, v?.a, v?.b, v?.h, v?.material ?? null]);
  return JSON.stringify({ o, zapatas, combinadas, corridas, vigas });
}
