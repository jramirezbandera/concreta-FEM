/**
 * Losas de cimentación sobre balasto (fase LC, `docs/fem3d/losa-cimentacion.md`). Cálculo lineal
 * (Winkler): un muelle vertical por nudo de la malla de la losa, con k por el área tributaria del nudo
 * (CB-b: la fila sumada de ∫ k·N dA, la misma integral que el vector de cargas de superficie de la
 * lámina, así que una carga uniforme da w = q/k exacto en todos los nudos). El motor no cambia: son
 * `Muelle` a tierra en ejes globales.
 *
 * - **Lo horizontal (CB-a):** "coartado" (por defecto) coarta ux y uy en todos los nudos de la losa;
 *   en un nudo de un enlace rígido (la huella de un pilar, la cara de una viga), en el maestro de su
 *   cadena, con rz (coartar ux y uy en los esclavos de un enlace en el plano es coartar ux, uy y rz de
 *   su maestro). `{ kh }`: muelles en ux y uy con kh por el área tributaria.
 * - **El ancho de las vigas** que se unen a la losa por sus caras (LV) no es losa: su área (las piezas
 *   del ancho y de las tiras de borde) apoya en los dos nudos del eje de la viga que rodean su
 *   centroide, en proporción lineal (LC-g; exacto en la fuerza y en su momento a lo largo del eje).
 * - **La malla (LC-e):** h = min(tamanoMalla, l/n) en la planta de la losa, con l = (D/k)^¼.
 * - **Los pilares y muros sin `base` escrita** que arrancan en la losa se apoyan en ella (LC-c,
 *   `resolverCimentacion`): base "ninguno", unidos por su huella (C2-d) o sus nudos (C3-f).
 * - **Fase ZT: las vigas sobre el terreno** (`Viga.cimentacion`): un muelle vertical en cada nudo de su
 *   eje, k·b por la parte de la longitud de sus barras que cae fuera de las losas de cimentación de su
 *   planta, repartida con las funciones de forma lineales de la barra (∫ k·b·N ds, exacto en la fuerza
 *   y en su momento). Dentro de una losa de cimentación ya la apoya la losa (LC-g). Lo horizontal no se
 *   coarta en ellas.
 * - **Fase ZT2: los muros sobre su zapata corrida** (`Muro.cimentacion`, `terrenoMuros.ts`): en cada nudo
 *   de la base, un muelle 6×6 con el asiento y el giro de su trozo de zapata; lo horizontal, coartado.
 */
import type { Diagnosticos } from "../motor/diagnosticos.ts";
import { MALLA_CIMENTACION, type Losa, type Material, type ModeloFisico, type Muro, type Seccion, type Vec2, type Viga } from "./fisico.ts";
import type { Losas } from "./losas.ts";
import type { Piezas } from "./piezas.ts";
import { distanciaABorde, puntoEnPoligono } from "./poligonos.ts";
import { ejeSeccion } from "./puntoFijo.ts";
import type { SeccionCompilada } from "./secciones.ts";
import { areaPieza, piezaNoValida, rigidezRigida, rigidezTramo } from "./terrenoMuros.ts";
import type { Topologia } from "./topologia.ts";
import type { Contexto } from "./validar.ts";

const coma = (x: number, d = 2) => Number(x.toFixed(d)).toString().replace(".", ",");

/** Longitud característica de una losa sobre balasto, l = (D/k)^¼, m (D = E·t³/(12·(1 − ν²))). */
export function longitudCaracteristica(m: { E: number; nu: number; t: number }, k: number): number {
  return Math.pow((m.E * m.t ** 3) / (12 * (1 - m.nu * m.nu)) / k, 0.25);
}

/** El error del campo `cimentacion` de una losa, o null. */
export function cimentacionNoValida(l: Losa): string | null {
  const c = l.cimentacion as unknown;
  if (c === undefined) return null;
  if (typeof c !== "object" || c === null || Array.isArray(c)) return "la cimentación tiene que ser { balasto, horizontal?, tensionAdmisible? }";
  const o = c as Record<string, unknown>;
  const pos = (x: unknown) => typeof x === "number" && Number.isFinite(x) && x > 0;
  if (!pos(o.balasto)) return "el balasto de la cimentación tiene que ser un número > 0 (kN/m³)";
  const h = o.horizontal;
  if (h !== undefined && h !== "coartado" && !(typeof h === "object" && h !== null && !Array.isArray(h) && Object.keys(h).every((k) => k === "kh") && pos((h as Record<string, unknown>).kh)))
    return 'lo horizontal de la cimentación tiene que ser "coartado" o { kh } con kh > 0 (kN/m³)';
  if (o.tensionAdmisible !== undefined && !pos(o.tensionAdmisible)) return "la tensión admisible de la cimentación tiene que ser un número > 0 (kN/m²)";
  if (l.reticular !== undefined) return "una losa de cimentación tiene que ser maciza (sin reticular)";
  return null;
}

/** Fase ZT: el error del campo `cimentacion` de una viga (con su sección y su material), o null. */
export function cimentacionVigaNoValida(v: Viga, s: Seccion | undefined, m: Material | undefined): string | null {
  const c = v.cimentacion as unknown;
  if (c === undefined) return null;
  if (typeof c !== "object" || c === null || Array.isArray(c) || Object.keys(c).some((k) => k !== "balasto")) return "el terreno de la viga (cimentacion) tiene que ser { balasto }";
  const k = (c as Record<string, unknown>).balasto;
  if (!(typeof k === "number" && Number.isFinite(k) && k > 0)) return "el balasto de la viga tiene que ser un número > 0 (kN/m³)";
  if (s && s.forma !== "rectangular") return "una viga sobre el terreno (cimentacion) tiene que tener una sección rectangular: apoya por su ancho b";
  if (m && m.tipo !== "hormigon") return "una viga sobre el terreno (cimentacion) tiene que ser de hormigón";
  if (v.nivel === "rampa") return "una viga sobre el terreno (cimentacion) no puede ir con una rampa";
  return null;
}

/** Fase ZT2: el error del campo `cimentacion` de un muro, o null. */
export function cimentacionMuroNoValida(m: Muro, material: (id: string) => Material | undefined): string | null {
  const c = m.cimentacion as unknown;
  if (c === undefined) return null;
  if (typeof c !== "object" || c === null || Array.isArray(c)) return "el terreno del muro (cimentacion) tiene que ser { balasto, piezas, rigida? }";
  const o = c as Record<string, unknown>;
  if (!(typeof o.balasto === "number" && Number.isFinite(o.balasto) && o.balasto > 0)) return "el balasto del muro tiene que ser un número > 0 (kN/m³)";
  if (o.rigida !== undefined && o.rigida !== true) return "rigida, en el terreno del muro, sólo puede ser true";
  if (m.base === "ninguno") return 'un muro sobre el terreno (cimentacion) no puede llevar la base "ninguno": su zapata gira con él (empotrado) o asienta con él sin darle momento (articulado)';
  if (o.rigida && m.base === "articulado") return "la zapata común (rigida) no puede ir con la base articulada";
  if (!Array.isArray(o.piezas) || !o.piezas.length) return "el terreno del muro tiene que llevar al menos una pieza";
  const tramos = Array.isArray(m.puntos) ? m.puntos.length - 1 : 0;
  if (o.seccion !== undefined) {
    const s = o.seccion as Record<string, unknown> | null;
    const pos = (x: unknown) => typeof x === "number" && Number.isFinite(x) && x > 0;
    if (typeof s !== "object" || s === null || !pos(s.canto) || !Array.isArray(s.anchos) || s.anchos.length !== tramos || !s.anchos.every(pos)) return `la sección de su zapata tiene que llevar su canto y un ancho por tramo (${tramos}), números > 0 (m)`;
    if (typeof s.material !== "string" || material(s.material)?.tipo !== "hormigon") return `el material de su zapata («${String(s.material)}») tiene que ser un hormigón del modelo`;
  }
  for (const [i, x] of (o.piezas as unknown[]).entries()) {
    const y = x as Record<string, unknown> | null;
    if (typeof y !== "object" || y === null || !(Number.isInteger(y.tramo) && (y.tramo as number) >= 1 && (y.tramo as number) <= tramos)) return `la pieza ${i + 1} de su zapata tiene que nombrar uno de sus tramos (de 1 a ${tramos})`;
    const e = piezaNoValida(y.poligono);
    if (e) return `la pieza ${i + 1} de su zapata ${e}`;
  }
  if (!o.rigida) for (let t = 1; t <= tramos; t++) if (!(o.piezas as { tramo: number }[]).some((x) => x.tramo === t)) return `el tramo ${t} no tiene ninguna pieza de zapata`;
  return null;
}

/** ¿Cae q en la losa (dentro de su contorno, o a ≤ eps de él, y fuera de sus huecos)? */
function enLosa(q: Vec2, l: Losa, eps: number): boolean {
  const c = l.contorno;
  if (!Array.isArray(c) || c.length < 3) return false;
  if (!puntoEnPoligono(q, c) && distanciaABorde(q, c) > eps) return false;
  for (const h of l.huecos ?? []) if (puntoEnPoligono(q, h) && distanciaABorde(q, h) > eps) return false;
  return true;
}

/** Las losas de cimentación de una planta. */
const deCimentacion = (f: ModeloFisico, planta: string) => (f.losas ?? []).filter((l) => l.cimentacion !== undefined && l.planta === planta);

/** El eje del tramo más bajo de un pilar (su base). */
function ejeBase(f: ModeloFisico, p: NonNullable<ModeloFisico["pilares"]>[number]): Vec2 {
  const k = f.plantas.findIndex((x) => x.id === p.desde);
  const encima = k > 0 ? f.plantas[k - 1]!.id : undefined;
  const sec = p.tramos?.find((t) => t.planta === encima)?.seccion ?? p.seccion;
  return ejeSeccion(p, f.secciones.find((s) => s.id === sec));
}

/** ¿Arranca el muro en la losa? (el punto medio de alguno de sus tramos cae en ella) */
function muroEn(puntos: readonly Vec2[], l: Losa, eps: number): boolean {
  for (let i = 0; i + 1 < puntos.length; i++) {
    const [a, b] = [puntos[i]!, puntos[i + 1]!];
    if (enLosa([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], l, eps)) return true;
  }
  return false;
}

/** La losa de cimentación (válida) en la que arranca el pilar, sea cual sea su `base` escrita, o undefined. */
export function losaCimentacionPilar(f: ModeloFisico, p: NonNullable<ModeloFisico["pilares"]>[number], eps: number): Losa | undefined {
  if (typeof p.desde !== "string") return undefined;
  const q = ejeBase(f, p);
  return deCimentacion(f, p.desde).find((l) => cimentacionNoValida(l) === null && enLosa(q, l, eps));
}

/** La losa de cimentación (válida) en la que arranca el muro, sea cual sea su `base` escrita, o undefined. */
export function losaCimentacionMuro(f: ModeloFisico, m: NonNullable<ModeloFisico["muros"]>[number], eps: number): Losa | undefined {
  if (!Array.isArray(m.puntos)) return undefined;
  return deCimentacion(f, m.desde).find((l) => cimentacionNoValida(l) === null && muroEn(m.puntos, l, eps));
}

/**
 * LC-c: los pilares y muros sin `base` escrita que arrancan en una losa de cimentación, con base
 * "ninguno". Sin losas de cimentación, el mismo objeto.
 */
export function resolverCimentacion(f: ModeloFisico, eps: number): ModeloFisico {
  if (!(f.losas ?? []).some((l) => l.cimentacion !== undefined)) return f;
  let cambia = false;
  const pilares = (f.pilares ?? []).map((p) => {
    if (p.base !== undefined || !losaCimentacionPilar(f, p, eps)) return p;
    cambia = true;
    return { ...p, base: "ninguno" as const };
  });
  const muros = (f.muros ?? []).map((m) => {
    if (m.base !== undefined || m.cimentacion !== undefined || !losaCimentacionMuro(f, m, eps)) return m;
    cambia = true;
    return { ...m, base: "ninguno" as const };
  });
  return cambia ? { ...f, ...(f.pilares ? { pilares } : {}), ...(f.muros ? { muros } : {}) } : f;
}

/**
 * Los errores de las losas de cimentación que sólo se ven con el modelo entero, sobre el modelo tal
 * como se escribió (`crudo`, antes de `resolverCimentacion`): una base escrita en la losa (LC-c), un
 * pilar o un muro que sigue por debajo de ella, un diafragma rígido escrito en su planta (sus nudos
 * van coartados en ux y uy) y lo horizontal por kh con el sismo (la masa de la losa no tiene adónde ir).
 */
export function erroresCimentacion(ctx: Contexto, crudo: ModeloFisico, diag: Diagnosticos): void {
  const losas = ctx.losas.filter((l) => l.losa.cimentacion !== undefined);
  // Fase ZT2: los nudos de la base de un muro sobre el terreno llevan su apoyo horizontal
  for (const m of ctx.muros) {
    if (!m.muro.cimentacion) continue;
    const pl = ctx.plantas[m.kb]!;
    if ((pl.diafragma ?? (m.kb === ctx.plantaBaja || ctx.deMadera.has(pl.id) || losas.some((l) => l.losa.planta === pl.id) ? "ninguno" : "rigido")) === "rigido")
      diag.error("muro/cimentacion-diafragma", `La planta ${pl.id}, donde arranca el muro ${m.muro.id} sobre el terreno, tiene un diafragma rígido: un nudo no puede ir en un diafragma y llevar el apoyo horizontal del terreno.`, [m.muro.id, pl.id]);
  }
  if (!losas.length) return;
  const eps = ctx.op.epsSnap;
  for (const lc of losas) {
    const l = lc.losa;
    const kS = ctx.planta.get(l.planta)!;
    if (ctx.plantas[kS]!.diafragma === "rigido")
      diag.error(
        "cimentacion/diafragma",
        `La planta ${l.planta} tiene escrito un diafragma rígido y en ella está la losa de cimentación ${l.id}, cuyos nudos van sujetos al terreno en horizontal: un nudo no puede ir en un diafragma y llevar apoyo. Quite el diafragma de la planta (por defecto, ninguno con una losa de cimentación).`,
        [l.planta, l.id],
      );
    if (typeof l.cimentacion!.horizontal === "object" && crudo.acciones?.sismo !== undefined)
      diag.error(
        "cimentacion/kh-con-sismo",
        `La losa de cimentación ${l.id} va con un balasto horizontal (kh) y el modelo tiene sismo: la masa de la losa, que no va en ningún diafragma, se repartiría por su cota con la de la planta de encima. Con el sismo, use lo horizontal coartado (por defecto).`,
        [l.id],
      );
    for (const p of crudo.pilares ?? []) {
      const [kb, kh] = [ctx.planta.get(p.desde), ctx.planta.get(p.hasta)];
      if (kb === undefined || kh === undefined) continue;
      const q = ejeBase(crudo, p);
      if (kb === kS && p.base !== undefined && p.base !== "ninguno" && enLosa(q, l, eps))
        diag.error(
          "pilar/apoyo-sobre-cimentacion",
          `El pilar ${p.id} arranca en la losa de cimentación ${l.id} con la base «${p.base}» escrita: quedaría apoyado dos veces (en el terreno y en la losa). Quite la base para que se apoye en la losa.`,
          [p.id, l.id],
        );
      // Un pilar que sigue por debajo de la losa (o llega a ella desde abajo), en el eje de su tramo en esa planta
      if (kb > kS && kh <= kS && enLosa(ejeSeccion(p, crudo.secciones.find((s) => s.id === (p.tramos?.find((t) => t.planta === ctx.plantas[kS - 1]?.id)?.seccion ?? p.seccion))), l, eps))
        diag.error("cimentacion/pilar-debajo", `El pilar ${p.id} sigue por debajo de la losa de cimentación ${l.id}: lo que está bajo una losa de cimentación es terreno.`, [p.id, l.id]);
    }
    for (const m of crudo.muros ?? []) {
      const [kb, kh] = [ctx.planta.get(m.desde), ctx.planta.get(m.hasta)];
      if (kb === undefined || kh === undefined || !Array.isArray(m.puntos)) continue;
      if (!muroEn(m.puntos, l, eps)) continue;
      if (kb === kS && m.cimentacion)
        diag.error("muro/apoyo-sobre-cimentacion", `El muro ${m.id} arranca en la losa de cimentación ${l.id} y lleva además su propio terreno (cimentacion): el terreno se contaría dos veces.`, [m.id, l.id]);
      else if (kb === kS && m.base !== undefined && m.base !== "ninguno")
        diag.error(
          "muro/apoyo-sobre-cimentacion",
          `El muro ${m.id} arranca en la losa de cimentación ${l.id} con la base «${m.base}» escrita: quedaría apoyado dos veces (en el terreno y en la losa). Quite la base para que se apoye en la losa.`,
          [m.id, l.id],
        );
      if (kb > kS && kh <= kS) diag.error("cimentacion/muro-debajo", `El muro ${m.id} sigue por debajo de la losa de cimentación ${l.id}: lo que está bajo una losa de cimentación es terreno.`, [m.id, l.id]);
    }
  }
}

/** n de la malla de las losas de cimentación (LC-e). */
export const nMalla = (ctx: Contexto) => ctx.op.mallaCimentacion ?? MALLA_CIMENTACION;

/** Tamaño de malla de la planta k: min(h, l/n) con las losas de cimentación de la planta; sin ellas, h. */
export function tamanoMallaPlanta(ctx: Contexto, k: number): number {
  const h = ctx.op.tamanoMalla;
  let r = h;
  for (const l of ctx.losas) {
    if (l.losa.cimentacion === undefined || ctx.planta.get(l.losa.planta) !== k) continue;
    r = Math.min(r, longitudCaracteristica(l.material, l.losa.cimentacion.balasto) / nMalla(ctx));
  }
  return r;
}

/** Fase ZT2: lo que un muro apoya en el terreno por su zapata corrida (nudos de la topología). */
export interface CimentacionM {
  muro: string;
  balasto: number;
  rigida: boolean;
  /** m². */
  area: number;
  /** Por tramo: los nudos de su base y la K de 3×3 de cada uno sobre (uz, rx, ry). Con `rigida`, sin nudos. */
  tramos: { nudos: number[]; K: number[][] }[];
  /** Con `rigida`: el enlace de toda la base y la K de 3×3 en su maestro. */
  enlace?: { maestro: number; esclavos: number[]; K: number[]; k: number };
  /** Los nudos que llevan su apoyo horizontal. */
  apoyados: Set<number>;
}

/** Lo que una losa de cimentación apoya en el terreno: por nudo (de la topología), su área tributaria. */
export interface CimentacionL {
  /** Índice de la losa en `ctx.losas`. */
  losa: number;
  areas: Map<number, number>;
  /** Con lo horizontal coartado: los nudos que llevan su apoyo (los de la losa o el maestro de su enlace). */
  apoyados: Set<number>;
}

/**
 * Los muelles de las losas de cimentación (por nudo de la topología: [kx, ky, kz]) y lo que apoya
 * cada losa. Con lo horizontal coartado, añade los apoyos a `piezas.apoyos`.
 */
export function construirCimentacion(ctx: Contexto, topo: Topologia, losas: Losas, piezas: Piezas): { muelles: Map<number, [number, number, number]>; porLosa: CimentacionL[]; porViga: CimentacionV[]; porMuro: CimentacionM[] } {
  const muelles = new Map<number, [number, number, number]>();
  const porLosa: CimentacionL[] = [];
  const porViga = terrenoVigas(ctx, topo, piezas);
  for (const x of porViga)
    for (const [n, l] of [...x.longitudes].sort((p, q) => p[0] - q[0])) {
      const m = muelles.get(n) ?? [0, 0, 0];
      m[2] += x.balasto * x.b * l;
      muelles.set(n, m);
    }
  const de = new Map<number, CimentacionL>();
  ctx.losas.forEach((l, i) => {
    if (l.losa.cimentacion === undefined) return;
    const x: CimentacionL = { losa: i, areas: new Map(), apoyados: new Set() };
    de.set(i, x);
    porLosa.push(x);
  });
  const maestroDe = new Map<number, number>();
  for (const h of [...losas.huellas, ...losas.enlacesVigas, ...losas.huellasVigas]) for (const n of h.esclavos) maestroDe.set(n, h.maestro);
  const raiz = (n: number) => {
    let r = n;
    for (let i = 0; i < 64 && maestroDe.has(r); i++) r = maestroDe.get(r)!;
    return r;
  };
  const apoyar = (n: number, c: readonly boolean[]) => {
    const antes = piezas.apoyos.get(n);
    piezas.apoyos.set(n, antes ? antes.map((v, i) => v || c[i]!) : [...c]);
  };
  const porMuro = terrenoDeMuros(ctx, topo, losas, piezas, raiz, apoyar);
  if (!porLosa.length) return { muelles, porLosa, porViga, porMuro };
  const sumar = (x: CimentacionL, n: number, a: number) => x.areas.set(n, (x.areas.get(n) ?? 0) + a);
  // 1. Las láminas: ∫ Nₐ dA = j0 + (j1·ξₐ + j2·ηₐ)/3 (la de la carga de superficie del motor)
  const XI = [-1, 1, 1, -1];
  const ETA = [-1, -1, 1, 1];
  for (const lm of losas.laminas) {
    const x = de.get(lm.losa);
    if (!x) continue;
    const P = lm.nudos.map((n) => topo.nudos[n]!);
    const a1 = (-P[0]!.x + P[1]!.x + P[2]!.x - P[3]!.x) / 4;
    const a2 = (-P[0]!.x - P[1]!.x + P[2]!.x + P[3]!.x) / 4;
    const a3 = (P[0]!.x - P[1]!.x + P[2]!.x - P[3]!.x) / 4;
    const b1 = (-P[0]!.y + P[1]!.y + P[2]!.y - P[3]!.y) / 4;
    const b2 = (-P[0]!.y - P[1]!.y + P[2]!.y + P[3]!.y) / 4;
    const b3 = (P[0]!.y - P[1]!.y + P[2]!.y - P[3]!.y) / 4;
    const j0 = a1 * b2 - a2 * b1;
    const j1 = a1 * b3 - a3 * b1;
    const j2 = a3 * b2 - a2 * b3;
    for (let a = 0; a < 4; a++) sumar(x, lm.nudos[a]!, j0 + (j1 * XI[a]! + j2 * ETA[a]!) / 3);
  }
  // 2. El ancho de las vigas (y sus tiras de borde) en la losa: a los dos nudos del eje que rodean el centroide de cada pieza
  for (const pz of losas.piezasAncho) {
    const x = de.get(pz.losa);
    if (!x || !(pz.area > 0)) continue;
    const t = losas.anchos[pz.ancho]!.tramo;
    const cad = t.cadena;
    const s = (pz.c[0] - t.t.A[0]) * t.t.u[0] + (pz.c[1] - t.t.A[1]) * t.t.u[1];
    if (cad.length === 1 || s <= cad[0]!.sigma) sumar(x, cad[0]!.nudo, pz.area);
    else if (s >= cad[cad.length - 1]!.sigma) sumar(x, cad[cad.length - 1]!.nudo, pz.area);
    else {
      let k = 0;
      while (cad[k + 1]!.sigma < s) k++;
      const r = (s - cad[k]!.sigma) / (cad[k + 1]!.sigma - cad[k]!.sigma);
      sumar(x, cad[k]!.nudo, pz.area * (1 - r));
      sumar(x, cad[k + 1]!.nudo, pz.area * r);
    }
  }
  // 3. Los muelles y lo horizontal
  for (const x of porLosa) {
    const c = ctx.losas[x.losa]!.losa.cimentacion!;
    const kh = typeof c.horizontal === "object" ? c.horizontal.kh : 0;
    for (const [n, a] of [...x.areas].sort((p, q) => p[0] - q[0])) {
      const m = muelles.get(n) ?? [0, 0, 0];
      m[0] += kh * a;
      m[1] += kh * a;
      m[2] += c.balasto * a;
      muelles.set(n, m);
      if (kh > 0) continue;
      const r = raiz(n);
      apoyar(r, r === n ? [true, true, false, false, false, false] : [true, true, false, false, false, true]);
      x.apoyados.add(r);
    }
  }
  return { muelles, porLosa, porViga, porMuro };
}

/** Las piezas de la zapata de cada tramo de un muro, desde el tramo 0. */
export const piezasPorTramo = (m: Muro): Vec2[][][] => m.puntos.slice(1).map((_, i) => m.cimentacion!.piezas.filter((x) => x.tramo === i + 1).map((x) => x.poligono.map((q): Vec2 => [q[0], q[1]])));

/**
 * Fase ZT2: el terreno bajo los muros con `cimentacion`, y lo horizontal coartado en los nudos de su base
 * (en el maestro de su enlace, con rz, si van en la huella de un pilar que arranca en el muro).
 */
function terrenoDeMuros(ctx: Contexto, topo: Topologia, losas: Losas, piezas: Piezas, raiz: (n: number) => number, apoyar: (n: number, c: readonly boolean[]) => void): CimentacionM[] {
  const r: CimentacionM[] = [];
  for (const [id, bases] of losas.basesMuros) {
    const mc = ctx.muroDe.get(id)!;
    const c = mc.muro.cimentacion!;
    const XY = (n: number): Vec2 => [topo.nudos[n]!.x, topo.nudos[n]!.y];
    const x: CimentacionM = { muro: id, balasto: c.balasto, rigida: !!c.rigida, area: c.piezas.reduce((a, p) => a + areaPieza(p.poligono), 0), tramos: [], apoyados: new Set() };
    r.push(x);
    const raices = [...new Set(bases.flat().map(raiz))].sort((a, b) => a - b);
    if (c.rigida) {
      // El maestro, un nudo del muro que no sea esclavo de nadie (o el de la huella de un pilar)
      const delMuro = new Set(bases.flat());
      const maestro = raices.find((n) => delMuro.has(n)) ?? raices[0]!;
      x.enlace = { maestro, esclavos: raices.filter((n) => n !== maestro), K: rigidezRigida(c.piezas.map((p) => p.poligono), XY(maestro), c.balasto), k: mc.kb };
      apoyar(maestro, [true, true, false, false, false, true]);
      x.apoyados.add(maestro);
      continue;
    }
    piezasPorTramo(mc.muro).forEach((suyas, i) => {
      const nudos = bases[i]!;
      x.tramos.push({ nudos, K: nudos.length ? rigidezTramo({ A: mc.muro.puntos[i]!, B: mc.muro.puntos[i + 1]!, nudos: nudos.map(XY), piezas: suyas }, c.balasto, mc.muro.base === "articulado") : [] });
    });
    if (mc.zapata && mc.muro.base !== "articulado") barrasZapata(ctx, topo, piezas, id, bases, mc.zapata!);
    const directos = new Set(bases.flat().filter((n) => raiz(n) === n));
    for (const n of raices) {
      apoyar(n, directos.has(n) && !losas.huellas.some((h) => h.maestro === n) ? [true, true, false, false, false, false] : [true, true, false, false, false, true]);
      x.apoyados.add(n);
    }
  }
  return r;
}

/**
 * La zapata de un muro como barra a lo largo de su base, de nudo a nudo (también por debajo de un hueco que
 * llega a ella): lleva su torsión y su flexión vertical; en horizontal la base está coartada. Sin peso ni
 * modificadores: la sección bruta, como las demás zapatas del cálculo.
 */
function barrasZapata(ctx: Contexto, topo: Topologia, piezas: Piezas, muro: string, bases: readonly (readonly number[])[], secciones: readonly SeccionCompilada[]): void {
  const w = ctx.muroDe.get(muro)!.muro;
  const z = ctx.cotas[ctx.muroDe.get(muro)!.kb]!;
  let n = 0;
  bases.forEach((ns, i) => {
    const [A, B] = [w.puntos[i]!, w.puntos[i + 1]!];
    const seccion = secciones[i]!;
    const orden = [...ns].sort((p, q) => (topo.nudos[p]!.x - topo.nudos[q]!.x) * (B[0] - A[0]) + (topo.nudos[p]!.y - topo.nudos[q]!.y) * (B[1] - A[1]));
    for (let j = 0; j + 1 < orden.length; j++) {
      const X = (k: number): [number, number, number] => [topo.nudos[orden[k]!]!.x, topo.nudos[orden[k]!]!.y, z];
      piezas.barras.push({ id: `${muro}:zapata${++n}`, pieza: muro, tipo: "viga", tramo: i, i: orden[j]!, j: orden[j + 1]!, ip: X(j), jp: X(j + 1), seccion: seccion.barra, material: seccion.material, vz: [0, 0, 1], s: [0, 0, 0, 0], auxiliar: true, zapata: true });
    }
  });
}

/** Fase ZT2: la hipótesis de los muros sobre el terreno, o null sin ellos. */
export function hipotesisTerrenoMuros(ctx: Contexto, porMuro: readonly CimentacionM[]): string | null {
  if (!porMuro.length) return null;
  const partes = porMuro.map((x) => `${x.muro} (balasto ${coma(x.balasto, 0)} kN/m³, ${coma(x.area)} m² sobre el terreno${x.rigida ? ", zapata común: toda la base, un sólido rígido" : ctx.muroDe.get(x.muro)!.muro.base === "articulado" ? ", base articulada: la zapata asienta con el muro y no le da momento a través" : ""})`);
  return `Muros sobre su zapata corrida (ZT2, Winkler): ${partes.join("; ")}. La zapata es rígida a través del muro y sigue a su base: en cada nudo de la base, un muelle con el asiento y el giro de su trozo de zapata, con su excentricidad${porMuro.some((x) => ctx.muroDe.get(x.muro)!.muro.cimentacion!.seccion && !x.rigida && ctx.muroDe.get(x.muro)!.muro.base !== "articulado") ? "; a lo largo, la zapata es una barra de su sección bruta (su torsión lleva la excentricidad hacia las esquinas, y puentea las puertas)" : ""}. Los desplazamientos horizontales de la base, coartados. El cálculo es lineal: el terreno en tracción no se quita.`;
}

/** Fase ZT: lo que una viga apoya en el terreno: por nudo (de la topología), la longitud tributaria (∫ N ds). */
export interface CimentacionV {
  viga: string;
  balasto: number;
  /** El ancho de la viga, m. */
  b: number;
  longitudes: Map<number, number>;
}

/**
 * Fase ZT: la longitud tributaria del terreno de cada nudo de las vigas con `cimentacion`: por cada barra
 * de la viga (de nudo a nudo), los trozos fuera de las losas de cimentación de su planta, con ∫ (1 − t)
 * y ∫ t de su longitud a sus dos nudos.
 */
function terrenoVigas(ctx: Contexto, topo: Topologia, piezas: Piezas): CimentacionV[] {
  const r: CimentacionV[] = [];
  const conTerreno = ctx.vigas.filter((v) => v.cimentacion !== undefined);
  if (!conTerreno.length) return r;
  const barrasDe = new Map<string, Piezas["barras"]>();
  for (const b of piezas.barras) if (b.tipo === "viga" && !b.auxiliar) barrasDe.set(b.pieza, [...(barrasDe.get(b.pieza) ?? []), b]);
  for (const v of conTerreno) {
    const k = ctx.planta.get(v.planta)!;
    const losasPlanta = ctx.losas.filter((l) => l.losa.cimentacion !== undefined && ctx.planta.get(l.losa.planta) === k).map((l) => l.losa);
    // ZT2: y las zapatas corridas de los muros que arrancan en ella
    const corridas = ctx.muros.flatMap((m) => (m.kb === k && m.muro.cimentacion ? m.muro.cimentacion.piezas.map((p) => p.poligono) : []));
    const x: CimentacionV = { viga: v.id, balasto: v.cimentacion!.balasto, b: ctx.secciones.get(v.seccion)!.alma, longitudes: new Map() };
    const sumar = (n: number, l: number) => l > 0 && x.longitudes.set(n, (x.longitudes.get(n) ?? 0) + l);
    for (const b of barrasDe.get(v.id) ?? []) {
      const [P, Q] = [topo.nudos[b.i]!, topo.nudos[b.j]!];
      const L = Math.hypot(Q.x - P.x, Q.y - P.y);
      if (!(L > 0)) continue;
      // Los cortes del segmento con los bordes de las losas (contornos y huecos), en t ∈ (0, 1)
      const ts = [0, 1];
      for (const l of [...losasPlanta, ...corridas.map((contorno) => ({ contorno, huecos: [] as Vec2[][] }))])
        for (const c of [l.contorno, ...(l.huecos ?? [])])
          for (let i = 0; i < c.length; i++) {
            const [A, B] = [c[i]!, c[(i + 1) % c.length]!];
            const t = corte([P.x, P.y], [Q.x, Q.y], A, B);
            if (t !== null && t > 1e-12 && t < 1 - 1e-12) ts.push(t);
          }
      ts.sort((a, b) => a - b);
      let [ai, aj] = [0, 0];
      for (let i = 0; i + 1 < ts.length; i++) {
        const [t0, t1] = [ts[i]!, ts[i + 1]!];
        if (!(t1 - t0 > 1e-12)) continue;
        const tm = (t0 + t1) / 2;
        const m: Vec2 = [P.x + tm * (Q.x - P.x), P.y + tm * (Q.y - P.y)];
        if (losasPlanta.some((l) => enLosa(m, l, 0)) || corridas.some((p) => puntoEnPoligono(m, p))) continue;
        // ∫ (1 − t) L dt y ∫ t L dt en [t0, t1]
        aj += (L * (t1 * t1 - t0 * t0)) / 2;
        ai += L * (t1 - t0) - (L * (t1 * t1 - t0 * t0)) / 2;
      }
      sumar(b.i, ai);
      sumar(b.j, aj);
    }
    r.push(x);
  }
  return r;
}

/** El parámetro t del corte del segmento PQ con el segmento AB, o null si no se cortan (o son paralelos). */
function corte(P: Vec2, Q: Vec2, A: Vec2, B: Vec2): number | null {
  const [dx, dy] = [Q[0] - P[0], Q[1] - P[1]];
  const [ex, ey] = [B[0] - A[0], B[1] - A[1]];
  const den = dx * ey - dy * ex;
  if (Math.abs(den) < 1e-14) return null;
  const [wx, wy] = [A[0] - P[0], A[1] - P[1]];
  const t = (wx * ey - wy * ex) / den;
  const u = (wx * dy - wy * dx) / den;
  return u >= -1e-12 && u <= 1 + 1e-12 ? t : null;
}

/** Fase ZT: la hipótesis de las vigas sobre el terreno, o null sin ellas. */
export function hipotesisTerrenoVigas(porViga: readonly CimentacionV[]): string | null {
  if (!porViga.length) return null;
  const partes = porViga.map((x) => {
    const L = [...x.longitudes.values()].reduce((s, a) => s + a, 0);
    return `${x.viga} (balasto ${coma(x.balasto, 0)} kN/m³, ancho ${coma(x.b)} m, ${coma(L)} m sobre el terreno)`;
  });
  return `Vigas sobre el terreno (ZT, Winkler): ${partes.join("; ")}. Cada nudo de su eje lleva un muelle vertical k·b por su longitud tributaria fuera de las losas de cimentación (dentro, las apoya la losa); lo horizontal no se coarta en ellas. El cálculo es lineal: un muelle en tracción no se quita.`;
}

/** La hipótesis de las losas de cimentación, o null sin ellas. */
export function hipotesisCimentacion(ctx: Contexto, porLosa: readonly CimentacionL[]): string | null {
  if (!porLosa.length) return null;
  const n = nMalla(ctx);
  const partes = porLosa.map((x) => {
    const lc = ctx.losas[x.losa]!;
    const c = lc.losa.cimentacion!;
    const l = longitudCaracteristica(lc.material, c.balasto);
    const h = Math.min(ctx.op.tamanoMalla, l / n);
    const area = [...x.areas.values()].reduce((s, a) => s + a, 0);
    const hz = typeof c.horizontal === "object" ? `muelles horizontales con kh = ${coma(c.horizontal.kh, 0)} kN/m³` : "desplazamientos horizontales coartados en sus nudos";
    return `${lc.losa.id} (balasto ${coma(c.balasto, 0)} kN/m³, l = ${coma(l)} m, malla de ${coma(h, 3)} m, ${coma(area)} m² sobre el terreno; ${hz})`;
  });
  return `Losas de cimentación sobre balasto (LC, modelo de Winkler): ${partes.join("; ")}. Cada nudo de su malla lleva un muelle vertical de rigidez k por su área tributaria (∫ k·N dA), y lo que cae en el ancho de una viga apoya en los nudos de su eje; la malla es min(h, l/${coma(n, 0)}) con l = (D/k)^¼. El cálculo es lineal: un muelle en tracción (la losa que despega) no se quita, se avisa. Los pilares y muros que arrancan en ellas se apoyan en ellas.`;
}
