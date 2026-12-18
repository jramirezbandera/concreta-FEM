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
 * El modelo del fichero no cambia, ni su huella: la del cálculo es la del modelo con la cimentación
 * (otra, por el balasto). Sin la opción, el modelo es el mismo objeto.
 *
 * Lo que no se mete, con su aviso: las zapatas sin dimensiones, las de pilares con base articulada o
 * sin base, las de pilares de una combinada, las que se pisan, y las vigas sin sección o que no van
 * entre dos zapatas que estén en el modelo. Ésos siguen como siempre (pilar empotrado, viga fuera).
 */
import { MALLA_CIMENTACION, resolverOpciones, type Losa, type Material, type ModeloFisico, type OpcionesCompilacion, type Pilar, type Seccion, type Vec2, type Viga } from "../compilador/fisico.ts";
import { ejeSeccion } from "../compilador/puntoFijo.ts";
import { distanciaABorde, distanciaEntreSegmentos, puntoEnPoligono } from "../compilador/poligonos.ts";
import { contornoZapata, salida, type Zapata } from "../comprobaciones/armado.ts";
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

  // ─── Las zapatas ─────────────────────────────────────────────────────────────────────────────
  const enCombinada = new Set(Object.values(p.armado?.zapatasCombinadas ?? {}).flatMap((z) => z?.pilares ?? []));
  const fuera = { sinDimensiones: [] as string[], articulado: [] as string[], sinBase: [] as string[], combinada: [] as string[], escalonadas: [] as string[], solapadas: [] as string[], tocan: [] as string[] };
  const pilarDe = new Map((m.pilares ?? []).map((x) => [x.id, x]));
  const candidatas: { pilar: Pilar; contorno: Vec2[]; zapata: Zapata & { B: number; L: number; h: number }; punto: Vec2 }[] = [];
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
    if (pilar.base === "articulado") {
      fuera.articulado.push(id);
      continue;
    }
    if (pilar.base === "ninguno") {
      fuera.sinBase.push(id);
      continue;
    }
    const s = seccionBase(m, pilar);
    const lados = s ? ladosPilarZapata(s) : null;
    const punto = ejeSeccion(pilar, s);
    const contorno = contornoZapata({ punto, giro: pilar.giro ?? 0, cx: lados?.cx ?? 0, cy: lados?.cy ?? 0, circular: lados?.circular ?? false }, z);
    candidatas.push({ pilar, contorno, zapata: z, punto });
  }
  // Lo que se toca, a menos de ε_snap (el arreglo lo uniría): dos zapatas no son aisladas, y se quedan
  // fuera las dos; una zapata que toca otra pieza que se apoya en su planta (una losa o un forjado, un
  // muro, otro pilar, un apoyo) le quitaría su apoyo o se lo daría a la zapata, y se queda fuera
  const eps = resolverOpciones(p.opciones).epsSnap;
  const pisan = new Set<string>();
  for (let i = 0; i < candidatas.length; i++)
    for (let j = i + 1; j < candidatas.length; j++) {
      const [a, b] = [candidatas[i]!, candidatas[j]!];
      if (a.pilar.desde !== b.pilar.desde) continue;
      if (aPolilinea(a.contorno, b.contorno, true) < eps) {
        pisan.add(a.pilar.id);
        pisan.add(b.pilar.id);
      }
    }
  fuera.solapadas.push(...[...pisan].sort());
  const indicePlanta = new Map(m.plantas.map((x, i) => [x.id, i]));
  const conCimentacion = new Set((m.losas ?? []).filter((l) => l.cimentacion).map((l) => l.planta));
  const tocan = new Map<string, string>();
  for (const c of candidatas) {
    if (pisan.has(c.pilar.id)) continue;
    const pl = c.pilar.desde;
    // Una zapata escalonada, en una planta de forjados: su losa de cimentación le quitaría el diafragma rígido
    const k = indicePlanta.get(pl) ?? -1;
    if (k !== m.plantas.length - 1 && (m.plantas[k]?.diafragma ?? "rigido") === "rigido" && !conCimentacion.has(pl)) {
      fuera.escalonadas.push(c.pilar.id);
      continue;
    }
    const otra =
      (m.losas ?? []).find((l) => l.planta === pl && aPolilinea(l.contorno, c.contorno, true) < eps) ??
      (m.panos ?? []).find((x) => x.planta === pl && aPolilinea(x.contorno, c.contorno, true) < eps) ??
      (m.muros ?? []).find((x) => x.desde === pl && x.base !== "ninguno" && aPolilinea(x.puntos, c.contorno) < eps + x.espesor / 2) ??
      (m.pilares ?? []).find((x) => x.id !== c.pilar.id && x.desde === pl && aPoligono([x.x, x.y], c.contorno) < eps) ??
      (m.apoyos ?? []).find((x) => x.planta === pl && aPoligono([x.x, x.y], c.contorno) < eps) ??
      (m.apoyosLineales ?? []).find((x) => x.planta === pl && aPolilinea(x.puntos, c.contorno) < eps);
    if (otra) {
      fuera.tocan.push(c.pilar.id);
      tocan.set(c.pilar.id, otra.id);
    }
  }
  const losas: Losa[] = [];
  const pilares = new Map<string, Pilar>();
  const zapataDe = new Map<string, string>();
  const puntoDe = new Map<string, Vec2>();
  const contornoDe = new Map<string, Vec2[]>();
  const quitadas = new Set([...pisan, ...fuera.escalonadas, ...fuera.tocan]);
  const sinEmpotramiento: string[] = [];
  for (const c of candidatas) {
    if (quitadas.has(c.pilar.id)) continue;
    const id = nuevoId(`Z-${c.pilar.id}`);
    losas.push({ id, nombre: `Zapata de ${c.pilar.id}`, planta: c.pilar.desde, contorno: c.contorno, espesor: c.zapata.h, material: hormigon(c.zapata.material).id, pp: 0, cimentacion: { balasto: k } });
    // Sin base escrita: se apoya en su zapata (LC-c)
    // Sin base escrita: se apoya en su zapata (LC-c); y sin el empotramiento parcial de su base (CY2), que
    // es la flexibilidad del terreno que ahora da la zapata: no se cuenta dos veces
    const { base: _, ...resto } = c.pilar;
    if (resto.empotramiento?.base !== undefined) {
      const { base: __, ...cabeza } = resto.empotramiento;
      if (Object.keys(cabeza).length) resto.empotramiento = cabeza;
      else delete resto.empotramiento;
      sinEmpotramiento.push(c.pilar.id);
    }
    pilares.set(c.pilar.id, resto);
    zapataDe.set(c.pilar.id, id);
    puntoDe.set(c.pilar.id, c.punto);
    contornoDe.set(c.pilar.id, c.contorno);
  }

  // ─── Las vigas de cimentación ────────────────────────────────────────────────────────────────
  const vigas: Viga[] = [];
  const vigaDe = new Map<string, string>();
  const vigasFuera = { sinSeccion: [] as string[], sinZapata: [] as string[], cruzan: [] as string[] };
  const seccionDe = new Map<string, string>();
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
    const cruza = [...contornoDe].find(([x, c]) => x !== v.de && x !== v.a && pilarDe.get(x)!.desde === pa.desde && aPolilinea([A, B], c) < eps);
    if (cruza) {
      vigasFuera.cruzan.push(`${id} (por la de ${cruza[0]})`);
      continue;
    }
    const mat = hormigon(v.material);
    const clave = `${v.b}×${v.h}|${mat.id}`;
    let sid = seccionDe.get(clave);
    if (!sid) {
      sid = nuevoId(`VC${Math.round(100 * v.b)}x${Math.round(100 * v.h)}`);
      secciones.push({ id: sid, material: mat.id, forma: "rectangular", b: v.b, h: v.h });
      seccionDe.set(clave, sid);
    }
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (!(L > 1e-6)) {
      vigasFuera.sinZapata.push(id);
      continue;
    }
    // Los puntos intermedios, en la parte libre entre las caras de las dos zapatas
    const u: Vec2 = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
    const s0 = salida(contornoDe.get(v.de)!, A, u);
    const s1 = L - salida(contornoDe.get(v.a)!, B, [-u[0], -u[1]]);
    const E = 8500 * Math.cbrt((mat.tipo === "hormigon" ? mat.fck : FCK_DEFECTO) + 8) * 1000;
    const le = Math.pow((4 * E * ((v.b * v.h ** 3) / 12)) / (k * v.b), 0.25);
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
    const vid = nuevoId(`C-${id}`);
    vigas.push({ id: vid, nombre: `Viga de cimentación ${id} (${v.de}–${v.a})`, planta: pa.desde, puntos, seccion: sid, cimentacion: { balasto: k } });
    vigaDe.set(id, vid);
  }

  // ─── Los avisos ──────────────────────────────────────────────────────────────────────────────
  const lista = (xs: string[]) => xs.join(", ");
  const motivos = [
    ...(fuera.sinDimensiones.length ? [`sin dimensiones (B, L, h): ${lista(fuera.sinDimensiones)}`] : []),
    ...(fuera.combinada.length ? [`de pilares de una zapata combinada: ${lista(fuera.combinada)}`] : []),
    ...(fuera.articulado.length ? [`de pilares con la base articulada: ${lista(fuera.articulado)}`] : []),
    ...(fuera.sinBase.length ? [`de pilares sin base (nacen sobre otra pieza): ${lista(fuera.sinBase)}`] : []),
    ...(fuera.escalonadas.length ? [`en una planta de forjados con diafragma rígido (una zapata escalonada: su losa de cimentación se lo quitaría): ${lista(fuera.escalonadas)}`] : []),
    ...(fuera.solapadas.length ? [`que se pisan o se tocan con otra, a menos de ${Math.round(eps * 100)} cm (no son aisladas): ${lista(fuera.solapadas)}`] : []),
    ...(fuera.tocan.length ? [`que tocan otra pieza que se apoya en su planta (una losa o un forjado, un muro, otro pilar o un apoyo): ${fuera.tocan.map((x) => `${x} (${tocan.get(x)})`).join(", ")}`] : []),
  ];
  const quedan = [...fuera.sinDimensiones, ...fuera.combinada, ...fuera.articulado, ...fuera.sinBase, ...fuera.escalonadas, ...fuera.solapadas, ...fuera.tocan];
  if (motivos.length)
    diagnosticos.push({ codigo: "cimentacion-calculo/zapatas-fuera", severidad: "aviso", mensaje: `La cimentación en el cálculo no mete estas zapatas, que siguen fuera del modelo (con su pilar como estaba): ${motivos.join("; ")}.`, ids: quedan });
  const vmotivos = [
    ...(vigasFuera.sinSeccion.length ? [`sin sección (b, h): ${lista(vigasFuera.sinSeccion)}`] : []),
    ...(vigasFuera.sinZapata.length ? [`que no van entre dos zapatas que estén en el modelo, en la misma planta: ${lista(vigasFuera.sinZapata)}`] : []),
    ...(vigasFuera.cruzan.length ? [`que pasan por otra zapata (pártalas, de pilar a pilar): ${lista(vigasFuera.cruzan)}`] : []),
  ];
  if (vmotivos.length)
    diagnosticos.push({ codigo: "cimentacion-calculo/vigas-fuera", severidad: "aviso", mensaje: `La cimentación en el cálculo no mete estas vigas de cimentación, que siguen fuera del modelo: ${vmotivos.join("; ")}.`, ids: [...vigasFuera.sinSeccion, ...vigasFuera.sinZapata, ...vigasFuera.cruzan.map((x) => x.split(" ")[0]!)] });
  if (!losas.length) {
    diagnosticos.push({ codigo: "cimentacion-calculo/nada", severidad: "aviso", mensaje: "La cimentación en el cálculo no tiene ninguna zapata que meter en el modelo (hacen falta zapatas aisladas con sus dimensiones, armado.zapatas): el modelo es el del fichero." });
    return { modelo: m, cimentacion: null, diagnosticos };
  }
  // Lo que sigue apoyado sin asentar: junto a zapatas que asientan, se lleva carga (un apoyo rígido entre muelles)
  const conLosa = new Set((m.losas ?? []).filter((l) => l.cimentacion).map((l) => l.planta));
  const rigidos = [
    ...(m.pilares ?? []).filter((x) => !pilares.has(x.id) && x.base !== "ninguno" && !conLosa.has(x.desde)).map((x) => x.id),
    ...(m.muros ?? []).filter((x) => x.base !== "ninguno" && !conLosa.has(x.desde)).map((x) => x.id),
    ...(m.apoyos ?? []).map((x) => x.id),
  ];
  if (rigidos.length)
    diagnosticos.push({
      codigo: "cimentacion-calculo/apoyos-rigidos",
      severidad: "aviso",
      mensaje: `Con la cimentación en el cálculo, esto sigue apoyado sin asentar: ${lista(rigidos.slice(0, 20))}${rigidos.length > 20 ? ` y ${rigidos.length - 20} más` : ""}. Junto a zapatas que asientan, un apoyo rígido se lleva más carga de la que le toca: mira sus reacciones frente a las de antes, o mete también su cimentación en el cálculo (una losa de cimentación).`,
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
    mensaje: `La cimentación va en el cálculo, sobre el terreno con un balasto de ${k} kN/m³ (Winkler, lineal): ${losas.length} zapata${losas.length > 1 ? "s" : ""} como losas de cimentación con lo horizontal coartado${vigas.length ? ` y ${vigas.length} viga${vigas.length > 1 ? "s" : ""} de cimentación apoyada${vigas.length > 1 ? "s" : ""} en el terreno por su ancho` : ""}. Sus pilares se apoyan en ellas (sin base). El terreno no se quita donde tracciona: una zapata que despega lo dice su comprobación.`,
  });
  const modelo: ModeloFisico = {
    ...m,
    materiales,
    secciones,
    pilares: (m.pilares ?? []).map((x) => pilares.get(x.id) ?? x),
    losas: [...(m.losas ?? []), ...losas],
    ...(vigas.length || m.vigas ? { vigas: [...(m.vigas ?? []), ...vigas] } : {}),
  };
  // La sensatez de los datos se mira en el modelo escrito (`modeloEscrito`)
  return { modelo: registrarEscrito(modelo, m), cimentacion: { balasto: k, zapatas: zapataDe, vigas: vigaDe, generados }, diagnosticos };
}

/** Los avisos del compilador y de la sensatez que son de lo que la cimentación ha metido y no dicen nada al ingeniero (el pp = 0 de las zapatas). */
export function diagnosticoAjeno(d: Diagnostico, c: CimentacionModelo | null): boolean {
  return !!c && (d.codigo === "forjado/pp-nulo" || d.codigo === "sensatez/pp") && !!d.ids?.length && d.ids.every((id) => c.generados.has(id));
}

/**
 * Lo del armado que cambia el modelo del cálculo (la opción, y con ella las medidas, la posición y el
 * hormigón de las zapatas, las combinadas y la sección de las vigas de cimentación), como texto: dos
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
  const combinadas = Object.values(a.zapatasCombinadas ?? {}).map((z) => z?.pilares ?? []);
  const vigas = Object.entries(a.vigasCimentacion ?? {})
    .sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0))
    .map(([id, v]) => [id, v?.de, v?.a, v?.b, v?.h, v?.material ?? null]);
  return JSON.stringify({ o, zapatas, combinadas, vigas });
}
