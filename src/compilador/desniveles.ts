/**
 * Fase DN (`docs/fem3d/desniveles.md`): los desniveles de los forjados.
 *
 * Los nudos de un forjado con desnivel siguen en el plano de su planta (DN-a); lo que cambia es lo
 * que cada pieza ocupa alrededor del nudo de un pilar (ZR1), que se calcula con la cara superior de
 * cada forjado y de cada viga respecto al plano. Aquí, lo que no depende de la malla y sirve igual al
 * compilador y al dibujo (que no espera a compilar, AL-4):
 *
 * - **`desnivelesVigas`** (DN-e): una viga no tiene desnivel propio, sino el del forjado más alto que
 *   la toca: el que pasa por su eje o llega a una de sus caras, mirado a b/4 del eje y un poco más allá
 *   de cada cara, a 1/4, 1/2 y 3/4 de cada tramo. Sin forjados, el de la planta (0). Una viga peraltada
 *   (`Viga.posicion`) lleva la cara inferior en la del forjado más bajo que la toca: su cara superior
 *   queda en h − (t − Δ), y en la de arriba si no tiene más canto que él. Una viga bajo el forjado
 *   (`"bajo-forjado"`; por defecto, la de madera sobre la que apoyan viguetas de madera) lleva la cara
 *   superior en la inferior del más bajo que la toca: Δ − t (t/cos θ en uno inclinado).
 * - **`escalones`** (DN-b): donde dos forjados de una planta con desniveles distintos comparten un
 *   trozo de borde, el solape en canto es lo común de sus dos franjas verticales,
 *   min(caras superiores) − max(caras inferiores). Lo que de ese trozo no va sobre el eje de una viga
 *   (a menos de b/2), de un muro que llega a la planta (a menos de t/2) o de un apoyo lineal, con un
 *   solape menor que la mitad del canto del más delgado, se devuelve: sin solape, es un error; con él,
 *   un aviso.
 *
 * Sólo aritmética y `Math.sqrt`/`Math.hypot` (COM-12).
 */
import type { Diagnosticos } from "../motor/diagnosticos.ts";
import { cotasPlantas } from "./cotas.ts";
import type { Losa, ModeloFisico, Seccion, Vec2, Viga } from "./fisico.ts";
import { cuerdaHuella, huellaPilar, type Huella } from "./geometria2d.ts";
import { planoDeLosa } from "./inclinacion.ts";
import { puntoEnRegion, type Region } from "./poligonos.ts";
import { formaSeccion } from "../secciones/forma.ts";
import type { SeccionCompilada } from "./secciones.ts";
import { ejeTramo, seccionTramo } from "./topologia.ts";
import { seccionDePano } from "./vigueta.ts";
import { direccionGrados, type Contexto, type LosaCompilada, type PanoCompilado } from "./validar.ts";

/** Un forjado de una planta (losa o paño), con su desnivel y su canto. */
export interface ForjadoDN {
  id: string;
  planta: string;
  region: Region;
  /** Desnivel de su cara superior respecto a la cota de la planta, m. */
  desnivel: number;
  /** Canto total, m (en un paño, el de su vigueta). */
  canto: number;
  /** Fase LI: lleva su propio plano (un faldón, una rampa). */
  inclinado?: boolean;
  /** El cos θ de su plano. */
  cos?: number;
  /** De viguetas de madera: su dirección (unitaria). */
  viguetas?: Vec2;
}

/** Una pieza lineal que sostiene un borde (viga, muro o apoyo lineal): su eje y medio ancho. */
export interface SoporteDN {
  id: string;
  planta: string;
  puntos: readonly Vec2[];
  semiancho: number;
  /** Una viga peraltada: su canto, m. */
  peraltada?: number;
  /** Bajo el forjado: true, escrito; "auto", una viga de madera sin posición escrita (sólo si le apoyan viguetas de madera). */
  bajo?: true | "auto";
}

/** El seno del ángulo entre una viga y unas viguetas por debajo del cual son paralelas (10°): no apoyan en ella. */
const SENO_PARALELAS = Math.sin((10 * Math.PI) / 180);

/** Las losas y los paños como forjados con su desnivel y su canto. */
export function forjadosDN(losas: readonly LosaCompilada[], panos: readonly PanoCompilado[]): ForjadoDN[] {
  return [
    ...losas.map((l) => ({ id: l.losa.id, planta: l.losa.planta, region: l.region, desnivel: l.losa.desnivel ?? 0, canto: l.material.t, ...(l.losa.plano ? { inclinado: true } : {}), ...(l.plano ? { cos: l.plano.cos } : {}) })),
    ...panos.map((p) => ({ id: p.pano.id, planta: p.pano.planta, region: p.region, desnivel: p.pano.desnivel ?? 0, canto: p.seccion.canto, ...(p.pano.plano ? { inclinado: true } : {}), ...(p.plano ? { cos: p.plano.cos } : {}), ...(p.seccion.material === "madera" ? { viguetas: p.d } : {}) })),
  ];
}

/** Las vigas como soportes, con medio ancho de su alma. */
export const soportesVigas = (vigas: readonly Viga[], secciones: ReadonlyMap<string, SeccionCompilada>): SoporteDN[] =>
  vigas.map((v) => ({ id: v.id, planta: v.planta, puntos: v.puntos, semiancho: (secciones.get(v.seccion)?.alma ?? 0) / 2, ...(v.posicion === "peraltada" ? { peraltada: secciones.get(v.seccion)?.canto ?? 0 } : {}), ...bajoDe(v, secciones.get(v.seccion)?.material === "madera") }));

const bajoDe = (v: Viga, madera: boolean): Pick<SoporteDN, "bajo"> => (v.posicion === "bajo-forjado" ? { bajo: true } : v.posicion === undefined && madera ? { bajo: "auto" } : {});

/**
 * ¿Le apoyan encima los forjados que la tocan? Escrito, siempre que haya alguno. Una de madera sin
 * posición, si todos son de viguetas de madera y alguno las lleva hasta ella (no paralelas: la viga de un
 * piñón, paralela a los pares, va enrasada con ellos y las dos llevan el tablero).
 */
function vaBajo(v: SoporteDN, toca: ReadonlySet<ForjadoDN>): boolean {
  if (!v.bajo || !toca.size) return false;
  if (v.bajo === true) return true;
  const [a, b] = [v.puntos[0]!, v.puntos[v.puntos.length - 1]!];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (!(L > 0)) return false;
  let apoya = false;
  for (const f of toca) {
    if (!f.viguetas) return false;
    if (Math.abs((b[0] - a[0]) * f.viguetas[1] - (b[1] - a[1]) * f.viguetas[0]) / L > SENO_PARALELAS) apoya = true;
  }
  return apoya;
}

/** Los forjados de su planta que tocan una viga: los que pasan por su eje o llegan a una de sus caras. */
export function forjadosQueTocan(deLaPlanta: readonly ForjadoDN[], v: SoporteDN, eps: number): Set<ForjadoDN> {
  const res = new Set<ForjadoDN>();
  for (let i = 0; i + 1 < v.puntos.length; i++) {
    const [ax, ay] = v.puntos[i]!;
    const [bx, by] = v.puntos[i + 1]!;
    const L = Math.hypot(bx - ax, by - ay);
    if (!(L > eps)) continue;
    const n: Vec2 = [-(by - ay) / L, (bx - ax) / L];
    for (const t of [0.25, 0.5, 0.75]) {
      const M: Vec2 = [ax + t * (bx - ax), ay + t * (by - ay)];
      for (const d of [v.semiancho / 2, -v.semiancho / 2, v.semiancho + 2 * eps, -v.semiancho - 2 * eps]) {
        const q: Vec2 = [M[0] + d * n[0], M[1] + d * n[1]];
        for (const f of deLaPlanta) if (!res.has(f) && puntoEnRegion(q, f.region)) res.add(f);
      }
    }
  }
  return res;
}

/**
 * La cara superior de cada viga respecto a la cota de su planta: la de las que tocan un forjado con
 * desnivel (DN-e), la de las peraltadas y la de las que van bajo el forjado (que se apuntan en `bajoForjado`);
 * las demás, 0 (no están).
 */
export function desnivelesVigas(forjados: readonly ForjadoDN[], vigas: readonly SoporteDN[], eps: number, bajoForjado?: Set<string>): Map<string, number> {
  const res = new Map<string, number>();
  const conDesnivel = new Set(forjados.filter((f) => f.desnivel !== 0).map((f) => f.planta));
  for (const v of vigas) {
    if (v.peraltada === undefined && !v.bajo && !conDesnivel.has(v.planta)) continue;
    const toca = forjadosQueTocan(
      forjados.filter((f) => f.planta === v.planta),
      v,
      eps,
    );
    if (!toca.size) continue;
    let max = -Infinity;
    let bajo = Infinity;
    for (const f of toca) {
      if (f.desnivel > max) max = f.desnivel;
      if (f.desnivel - f.canto < bajo) bajo = f.desnivel - f.canto;
    }
    if (v.peraltada !== undefined) max = Math.max(max, bajo + v.peraltada);
    if (vaBajo(v, toca)) {
      max = Math.min(...[...toca].map((f) => f.desnivel - f.canto / (f.cos ?? 1)));
      bajoForjado?.add(v.id);
    }
    if (max !== 0) res.set(v.id, max);
  }
  return res;
}

/**
 * El forjado que llega a cada lado de una viga ([izquierda, derecha], según el sentido en que está
 * dibujada), para dibujar su sección: el primero que se encuentra en el centro de sus tramos.
 */
export function forjadosALosLados(f: ModeloFisico, v: Viga, eps = 0.05): [string | null, string | null] {
  const seccion = f.secciones.find((s) => s.id === v.seccion);
  // Más allá de la cara de la viga: una losa dibujada hasta la cara de fuera de su zuncho no llega a ese lado
  const d = ((seccion && formaSeccion(seccion)?.b) ?? 0) / 2 + 2 * eps;
  const candidatos = [...(f.losas ?? []), ...(f.panos ?? [])].filter((x) => x.planta === v.planta);
  const r: [string | null, string | null] = [null, null];
  for (const lado of [0, 1] as const)
    for (const t of [0.5, 0.25, 0.75])
      for (let i = 0; i + 1 < v.puntos.length && r[lado] === null; i++) {
        const [a, b] = [v.puntos[i]!, v.puntos[i + 1]!];
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (!(L > eps)) continue;
        const s = (lado === 0 ? d : -d) / L;
        const q: Vec2 = [a[0] + t * (b[0] - a[0]) - s * (b[1] - a[1]), a[1] + t * (b[1] - a[1]) + s * (b[0] - a[0])];
        r[lado] = candidatos.find((x) => puntoEnRegion(q, { contorno: x.contorno, huecos: x.huecos ?? [] }))?.id ?? null;
      }
  return r;
}

/**
 * Las vigas peraltadas que no se pueden calcular como tales (`viga/peraltada-inclinada`, error) o que
 * no tienen forjado del que sobresalir (`viga/peraltada-sin-forjado`, aviso).
 */
export function avisarPeraltadas(ctx: Contexto, diag: Diagnosticos): void {
  for (const v of ctx.vigas)
    if (v.posicion === "bajo-forjado" && !ctx.vigasBajo.has(v.id)) diag.aviso("viga/bajo-forjado-sin-forjado", `La viga ${v.id} va bajo el forjado y no toca ningún forjado de la planta ${v.planta} que apoye en ella: se toma con la cara superior en la cota de la planta.`, [v.id]);
  if (!ctx.vigas.some((v) => v.posicion === "peraltada")) return;
  const forjados = forjadosDN(ctx.losas, ctx.panos);
  for (const v of soportesVigas(ctx.vigas, ctx.secciones)) {
    if (v.peraltada === undefined) continue;
    const toca = [
      ...forjadosQueTocan(
        forjados.filter((f) => f.planta === v.planta),
        v,
        ctx.op.epsSnap,
      ),
    ];
    const inclinados = toca.filter((f) => f.inclinado).map((f) => f.id);
    if (inclinados.length)
      diag.error("viga/peraltada-inclinada", `La viga ${v.id} es peraltada y toca un forjado inclinado (${inclinados.join(", ")}): una viga peraltada sólo se admite junto a forjados horizontales. Déjela descolgada.`, [v.id, ...inclinados]);
    else if (!toca.length) diag.aviso("viga/peraltada-sin-forjado", `La viga ${v.id} es peraltada y no toca ningún forjado de la planta ${v.planta} del que sobresalir: se toma con la cara superior en la cota de la planta, como una descolgada.`, [v.id]);
  }
}

/** Un trozo de borde común entre dos forjados con desniveles distintos y sin apoyo bastante. */
export interface EscalonDN {
  a: string;
  b: string;
  planta: string;
  desde: Vec2;
  hasta: Vec2;
  /** Solape en canto de los dos forjados, m (≤ 0: no se tocan). */
  solape: number;
  /** El canto del más delgado, m. */
  cantoMinimo: number;
}

const anillos = (r: Region) => [r.contorno, ...r.huecos];

/** La huella de un pilar en una planta. */
export interface PilarDN {
  planta: string;
  huella: Huella;
}

const cm = (d: number) => `${(d * 100).toFixed(1)} cm`;
const coma2 = (v: number) => (Math.round(v * 100) / 100 + 0).toFixed(2).replace(".", ",");

/**
 * DN-b en el compilador: `losa/escalon-sin-apoyo` (error) donde dos forjados con desniveles distintos no
 * se solapan en canto y su borde común no va sobre una viga, un muro, un apoyo lineal o la huella de un
 * pilar; `losa/escalon-solape-corto` (aviso) donde se solapan menos de medio canto del más delgado.
 */
export function avisarEscalones(ctx: Contexto, diag: Diagnosticos): void {
  const forjados = forjadosDN(ctx.losas, ctx.panos);
  if (!forjados.some((f) => f.desnivel !== 0)) return;
  const soportes: SoporteDN[] = [
    ...soportesVigas(ctx.vigas, ctx.secciones),
    ...ctx.muros.flatMap((w) => ctx.plantas.slice(w.kh, w.kb + 1).map((pl) => ({ id: w.muro.id, planta: pl.id, puntos: w.muro.puntos, semiancho: w.material.t / 2 }))),
    ...ctx.apoyosLineales.map((a) => ({ id: a.id, planta: a.planta, puntos: a.puntos, semiancho: 0 })),
  ];
  const pilares: PilarDN[] = [];
  for (const p of ctx.pilares) {
    const [kb, kh] = [ctx.planta.get(p.desde)!, ctx.planta.get(p.hasta)!];
    // en cada planta que atraviesa o en la que acaba, la huella del tramo que llega desde abajo
    for (let k = kh; k < kb; k++) {
      const [x, y] = ejeTramo(ctx, p, k);
      pilares.push({ planta: ctx.plantas[k]!.id, huella: huellaPilar(x, y, p.giro ?? 0, ctx.secciones.get(seccionTramo(ctx, p, k))?.huella ?? null) });
    }
  }
  const eps = ctx.op.epsSnap;
  for (const e of escalones(forjados, soportes, eps, pilares, ctx.op.epsGeom)) {
    const tramo = `de (${e.desde.map(coma2).join("; ")}) a (${e.hasta.map(coma2).join("; ")})`;
    if (e.solape <= ctx.op.epsGeom)
      diag.error(
        "losa/escalon-sin-apoyo",
        `Los forjados ${e.a} y ${e.b} de la planta ${e.planta} tienen desniveles distintos y no se solapan en canto (${cm(-e.solape)} de hueco), así que no se transmiten nada por su borde común ${tramo}. Ponga una viga, un muro o un apoyo lineal en ese borde, o acerque sus desniveles.`,
        [e.a, e.b],
        { solape: e.solape },
      );
    else
      diag.aviso(
        "losa/escalon-solape-corto",
        `Los forjados ${e.a} y ${e.b} de la planta ${e.planta} sólo se solapan ${cm(e.solape)} en canto por su borde común ${tramo}, menos de la mitad del más delgado (${cm(e.cantoMinimo)}): el cálculo los une, pero las barras de uno tienen que doblarse o anclarse en ese solape. Con una viga en el escalón no hace falta.`,
        [e.a, e.b],
        { solape: e.solape },
      );
  }
}

/** Los trozos de borde común sin apoyo de los forjados con desniveles distintos (DN-b). */
export function escalones(entrada: readonly ForjadoDN[], soportes: readonly SoporteDN[], eps: number, pilares: readonly PilarDN[] = [], epsZ = eps): EscalonDN[] {
  const res: EscalonDN[] = [];
  // Por ids, para que el diagnóstico no dependa del orden de las listas
  const forjados = [...entrada].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  for (let i = 0; i < forjados.length; i++)
    for (let j = i + 1; j < forjados.length; j++) {
      const A = forjados[i]!;
      const B = forjados[j]!;
      if (A.planta !== B.planta || Math.abs(A.desnivel - B.desnivel) <= epsZ) continue;
      const solape = Math.min(A.desnivel, B.desnivel) - Math.max(A.desnivel - A.canto, B.desnivel - B.canto);
      const cantoMinimo = Math.min(A.canto, B.canto);
      if (solape >= cantoMinimo / 2 - epsZ) continue;
      const deLaPlanta = soportes.filter((s) => s.planta === A.planta);
      for (const ra of anillos(A.region))
        for (let p = 0; p < ra.length; p++) {
          const P = ra[p]!;
          const Q = ra[(p + 1) % ra.length]!;
          const L = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
          if (!(L > eps)) continue;
          const u: Vec2 = [(Q[0] - P[0]) / L, (Q[1] - P[1]) / L];
          // lo común con los lados de B, como intervalos de [0, L] sobre PQ
          const comunes: [number, number][] = [];
          for (const rb of anillos(B.region))
            for (let q = 0; q < rb.length; q++) {
              const I = enRecta(P, u, L, rb[q]!, rb[(q + 1) % rb.length]!, eps);
              if (I) comunes.push(I);
            }
          if (!comunes.length) continue;
          const cubiertos: [number, number][] = [];
          for (const s of deLaPlanta)
            for (let q = 0; q + 1 < s.puntos.length; q++) {
              const I = enRecta(P, u, L, s.puntos[q]!, s.puntos[q + 1]!, s.semiancho + eps);
              if (I) cubiertos.push(I);
            }
          // lo que va por la huella de un pilar (por dentro o por su cara)
          for (const h of pilares) {
            if (h.planta !== A.planta) continue;
            const c = cuerdaHuella(P, u, h.huella, eps, true);
            if (c && Math.min(L, c[1]) > Math.max(0, c[0])) cubiertos.push([Math.max(0, c[0]), Math.min(L, c[1])]);
          }
          for (const [s0, s1] of restar(unir(comunes), unir(cubiertos))) {
            if (s1 - s0 <= eps) continue;
            const X: Vec2 = [P[0] + s0 * u[0], P[1] + s0 * u[1]];
            const Y: Vec2 = [P[0] + s1 * u[0], P[1] + s1 * u[1]];
            const alReves = X[0] > Y[0] || (X[0] === Y[0] && X[1] > Y[1]);
            res.push({ a: A.id, b: B.id, planta: A.planta, desde: alReves ? Y : X, hasta: alReves ? X : Y, solape, cantoMinimo });
          }
        }
    }
  return res;
}

/**
 * El trozo de [0, L] de la recta P + s·u que recorre el segmento CD, si es paralelo a ella (a menos
 * de eps en sus extremos) y la distancia de sus dos extremos a la recta es ≤ tol.
 */
function enRecta(P: Vec2, u: Vec2, L: number, C: Vec2, D: Vec2, tol: number): [number, number] | null {
  const dist = (X: Vec2) => Math.abs((X[0] - P[0]) * u[1] - (X[1] - P[1]) * u[0]);
  if (dist(C) > tol || dist(D) > tol) return null;
  const sC = (C[0] - P[0]) * u[0] + (C[1] - P[1]) * u[1];
  const sD = (D[0] - P[0]) * u[0] + (D[1] - P[1]) * u[1];
  const s0 = Math.max(0, Math.min(sC, sD));
  const s1 = Math.min(L, Math.max(sC, sD));
  return s1 > s0 ? [s0, s1] : null;
}

function unir(I: [number, number][]): [number, number][] {
  const o = [...I].sort((x, y) => x[0] - y[0]);
  const r: [number, number][] = [];
  for (const [a, b] of o) {
    const u = r[r.length - 1];
    if (u && a <= u[1]) u[1] = Math.max(u[1], b);
    else r.push([a, b]);
  }
  return r;
}

function restar(A: [number, number][], B: [number, number][]): [number, number][] {
  const r: [number, number][] = [];
  for (const [a0, a1] of A) {
    let s = a0;
    for (const [b0, b1] of B) {
      if (b1 <= s || b0 >= a1) continue;
      if (b0 > s) r.push([s, b0]);
      s = Math.max(s, b1);
    }
    if (s < a1) r.push([s, a1]);
  }
  return r;
}

/** Canto de una sección física (h; D en una circular), m; null si no se sabe. */
function cantoFisico(s: Seccion | undefined): number | null {
  if (!s) return null;
  switch (s.forma) {
    case "rectangular":
    case "T":
      return s.h;
    case "circular":
      return s.D;
    case "I":
    case "perfil":
      return s.perfil.h / 1000;
    case "general":
      return s.h ?? null;
  }
}

/**
 * `desnivelesVigas` sobre el modelo físico, sin compilar (para el dibujo y la sensatez): las losas y los
 * paños con su canto, y las vigas con medio ancho de su sección (b de una rectangular, bw de una T).
 */
export function desnivelesVigasFisico(f: ModeloFisico, eps = 0.05, bajoForjado?: Set<string>): Map<string, number> {
  const deMadera = new Set(f.materiales.filter((m) => m.tipo === "madera").map((m) => m.id));
  const madera = new Set(deMadera.size ? f.secciones.filter((s) => deMadera.has(s.material)).map((s) => s.id) : []);
  if (![...(f.losas ?? []), ...(f.panos ?? [])].some((x) => (x.desnivel ?? 0) !== 0) && !f.vigas?.some((v) => (v.posicion !== undefined && v.posicion !== "descolgada") || madera.has(v.seccion))) return new Map();
  // El plano de un forjado inclinado, sólo si hay alguno (como lo lee el compilador)
  const cotas = new Map([...(f.losas ?? []), ...(f.panos ?? [])].some((x) => x.plano) ? cotasPlantas(f.plantas).map((c, i) => [f.plantas[i]!.id, c ?? Number.NaN] as const) : []);
  const cosDe = (x: Pick<Losa, "plano" | "planta">): { inclinado?: boolean; cos?: number } => {
    const pl = x.plano ? planoDeLosa(x, (p) => cotas.get(p)) : null;
    return { ...(x.plano ? { inclinado: true } : {}), ...(pl && "cos" in pl ? { cos: pl.cos } : {}) };
  };
  const seccion = new Map(f.secciones.map((s) => [s.id, s]));
  const region = (x: { contorno: readonly Vec2[]; huecos?: readonly (readonly Vec2[])[] }): Region => ({ contorno: x.contorno, huecos: x.huecos ?? [] });
  const ancho = (s: Seccion | undefined) => (s?.forma === "rectangular" ? s.b : s?.forma === "T" ? s.bw : s?.forma === "circular" ? s.D : 0);
  return desnivelesVigas(
    [
      ...(f.losas ?? []).map((l) => ({ id: l.id, planta: l.planta, region: region(l), desnivel: l.desnivel ?? 0, canto: l.espesor, ...cosDe(l) })),
      ...(f.panos ?? []).map((p) => ({ id: p.id, planta: p.planta, region: region(p), desnivel: p.desnivel ?? 0, canto: (cantoFisico(seccionDePano(f, p)) ?? 0) + (p.capa ?? 0), ...cosDe(p), ...(p.seccion !== undefined && madera.has(p.seccion) ? { viguetas: direccionGrados(p.direccion) } : {}) })),
    ],
    (f.vigas ?? []).map((v) => ({ id: v.id, planta: v.planta, puntos: v.puntos, semiancho: ancho(seccion.get(v.seccion)) / 2, ...(v.posicion === "peraltada" ? { peraltada: cantoFisico(seccion.get(v.seccion)) ?? 0 } : {}), ...bajoDe(v, madera.has(v.seccion)) })),
    eps,
    bajoForjado,
  );
}

const BAJO = new WeakMap<ModeloFisico, ReadonlySet<string>>();

/** Las vigas sobre las que apoya su forjado (escrito, o las de madera con viguetas de madera encima), sin compilar. */
export function vigasBajoForjado(f: ModeloFisico): ReadonlySet<string> {
  let r = BAJO.get(f);
  if (!r) {
    const s = new Set<string>();
    desnivelesVigasFisico(f, undefined, s);
    BAJO.set(f, (r = s));
  }
  return r;
}
