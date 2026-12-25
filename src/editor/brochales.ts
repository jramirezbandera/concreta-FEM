/**
 * Los brochales de un hueco en un forjado de viguetas o de chapa (`docs/fem3d/escaleras.md` §16): las vigas
 * que recogen lo que el hueco corta, del material del forjado.
 *
 * - Los lados del hueco junto a una viga o un muro van a su eje, sin brochal: una tira en la que no cabe otra
 *   viga no se deja.
 * - Los demás llevan un brochal por fuera del hueco, con su cara en él. El contorno del hueco va por su eje, para
 *   que las viguetas cortadas acaben en él.
 * - Los que van según las viguetas (los largueros) siguen hasta las vigas en que apoyan ellas; los que las cortan
 *   (los cabeceros) van de larguero a larguero.
 *
 * Puro: sin IO.
 */
import type { ModeloFisico, Muro, PanoUnidireccional, Seccion, Vec2, Viga } from "../compilador/fisico.ts";
import { areaConSigno, puntoEnPoligono, distanciaABorde } from "../compilador/poligonos.ts";
import { cantoDePano, materialDePano, seccionDePano } from "../compilador/vigueta.ts";
import { CATALOGO_ACERO, entradaDeSeccion, seccionDeEntrada } from "../secciones/catalogoAcero.ts";
import { anchoViga } from "../agente/render/modelo.ts";
import { crearSeccion, idSeccion, materialPropuesto, seccionIgual, type DatosSeccion } from "./gestores.ts";
import type { Operacion } from "./operaciones.ts";

/** Lo que puede separarse la llegada de una escalera de la cara de la viga en que apoya, m. */
export const HOLGURA_LLEGADA = 0.05;
/** Ancho de la tira de viguetas cortadas que no se deja entre un cabecero y la viga de al lado, m. */
const TIRA_MINIMA = 0.15;

const r9 = (x: number) => Math.round(x * 1e9) / 1e9 + 0;
const cm = (x: number) => `${(100 * x).toFixed(0)} cm`;

/** De qué es un forjado de viguetas: lo que decide sus brochales. */
export type FamiliaForjado = "hormigon" | "acero" | "madera" | "chapa";
export function familiaDePano(m: Pick<ModeloFisico, "secciones" | "materiales">, p: PanoUnidireccional): FamiliaForjado {
  if (p.chapa) return "chapa";
  const t = materialDePano(m, p)?.tipo;
  return t === "acero" || t === "madera" ? t : "hormigon";
}

/** El brochal es de hormigón, hecho con el forjado: continuo con lo que encuentra. */
const continuo = (f: FamiliaForjado) => f === "hormigon";

/**
 * La sección con que empiezan: en madera, dos viguetas juntas; en acero, el primer perfil de la serie de las
 * viguetas con el doble de módulo; con chapa, la menor viga de acero de la planta; en hormigón, un zuncho de 30
 * con el canto del forjado. Se comprueban como cualquier viga.
 */
export function seccionBrochal(m: ModeloFisico, p: PanoUnidireccional): DatosSeccion {
  const fam = familiaDePano(m, p);
  const s = seccionDePano(m, p);
  const sinId = ({ id: _, ...d }: Seccion) => d as DatosSeccion;
  if (fam === "madera" && s?.forma === "rectangular") return { material: s.material, forma: "rectangular", b: r9(2 * s.b), h: s.h };
  if (fam === "acero" && s && (s.forma === "I" || s.forma === "perfil")) {
    const e = entradaDeSeccion(s);
    const W = (x: { Iy: number; h: number }) => x.Iy / x.h;
    const doble = e && CATALOGO_ACERO.filter((x) => x.serie === e.serie && W(x.perfil) >= 2 * W(s.perfil)).sort((a, b) => W(a.perfil) - W(b.perfil))[0];
    return doble ? sinId(seccionDeEntrada(doble, s.material) as Seccion) : sinId(s);
  }
  if (fam === "chapa") {
    const acero = new Set(m.materiales.filter((x) => x.tipo === "acero").map((x) => x.id));
    const suyas = m.secciones.filter((x) => acero.has(x.material) && (x.forma === "I" || x.forma === "perfil") && (m.vigas ?? []).some((v) => v.planta === p.planta && v.seccion === x.id));
    const menor = suyas.sort((a, b) => (a as { perfil: { A: number } }).perfil.A - (b as { perfil: { A: number } }).perfil.A)[0];
    if (menor) return sinId(menor);
    const ipe = CATALOGO_ACERO.find((x) => x.id === "IPE200")!;
    return sinId(seccionDeEntrada(ipe, materialPropuesto(m, "acero")) as Seccion);
  }
  if (fam === "acero" || fam === "madera") return sinId(s!);
  return { material: p.vigueta?.material ?? s!.material, forma: "rectangular", b: 0.3, h: r9(cantoDePano(m, p) ?? 0.3) };
}

/** Las uniones articuladas en los dos extremos (con la torsión sujeta en uno). */
const ARTICULADA: NonNullable<Viga["liberaciones"]> = { inicio: [false, false, false, false, true, true], fin: [false, false, false, true, true, true] };

export interface PropuestaBrochales {
  /** El contorno del hueco: por los ejes de los brochales y de las vigas y muros junto a los que va. */
  anillo: Vec2[];
  /** Las vigas, sin su id ni su sección. */
  vigas: Omit<Viga, "id" | "seccion">[];
  avisos: string[];
}

interface Recta {
  A: Vec2;
  B: Vec2;
  /** Medio ancho de la viga o del muro, m; 0 en el borde del forjado. */
  medio: number;
  id: string | null;
}

/** Los ejes en que puede apoyar algo en la planta del forjado: los de sus vigas y los de los muros que llegan a ella. */
function apoyosDePlanta(m: ModeloFisico, planta: string): Recta[] {
  const i = (id: string) => m.plantas.findIndex((x) => x.id === id);
  const k = i(planta);
  const llega = (w: Muro) => i(w.hasta) <= k && i(w.desde) >= k;
  const de = (puntos: readonly Vec2[], medio: number, id: string): Recta[] => puntos.slice(1).map((B, j) => ({ A: puntos[j]!, B, medio, id }));
  return [
    ...(m.vigas ?? []).filter((v) => v.planta === planta).flatMap((v) => de(v.puntos, anchoViga(m.secciones.find((s) => s.id === v.seccion)) / 2, v.id)),
    ...(m.muros ?? []).filter(llega).flatMap((w) => de(w.puntos, w.espesor / 2, w.id)),
  ];
}

const unitario = (a: Vec2, b: Vec2): { u: Vec2; L: number } => {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return { u: [(b[0] - a[0]) / L, (b[1] - a[1]) / L], L };
};
const cruz = (u: Vec2, v: Vec2) => u[0] * v[1] - u[1] * v[0];

/** ¿Tiene un forjado sus esquinas a escuadra? (Las de una escalera, siempre; un hueco dibujado, no siempre.) */
export const aEscuadra = (an: readonly Vec2[]): boolean => an.every((p, i) => {
  const [a, b] = [unitario(an[(i + an.length - 1) % an.length]!, p).u, unitario(p, an[(i + 1) % an.length]!).u];
  return Math.abs(a[0] * b[0] + a[1] * b[1]) < 0.02;
});

/**
 * Los brochales de un hueco que deja libre `libre` (a escuadra) en el forjado `p`, de `b` m de ancho. `llegadas`: los
 * bordes de una escalera que apoyan en el del hueco. Sólo la geometría: no mira si cabe en el forjado.
 */
export function proponerBrochales(m: ModeloFisico, p: PanoUnidireccional, libre: readonly Vec2[], b: number, llegadas: readonly (readonly [Vec2, Vec2])[] = []): PropuestaBrochales {
  const h = areaConSigno(libre) < 0 ? [...libre].reverse() : [...libre];
  const n = h.length;
  const a = (p.direccion * Math.PI) / 180;
  const d: Vec2 = [Math.cos(a), Math.sin(a)];
  const apoyos = apoyosDePlanta(m, p.planta);
  const borde: Recta[] = p.contorno.map((A, i) => ({ A, B: p.contorno[(i + 1) % p.contorno.length]!, medio: 0, id: null }));
  const avisos: string[] = [];
  const lados = h.map((A, i) => {
    const B = h[(i + 1) % n]!;
    const { u, L } = unitario(A, B);
    const fuera: Vec2 = [u[1], -u[0]];
    const largo = Math.abs(cruz(u, d)) < Math.SQRT1_2;
    const llega = llegadas.some((l) => l.every((q) => Math.abs((q[0] - A[0]) * fuera[0] + (q[1] - A[1]) * fuera[1]) < 2e-3 && (q[0] - A[0]) * u[0] + (q[1] - A[1]) * u[1] > -2e-3 && (q[0] - A[0]) * u[0] + (q[1] - A[1]) * u[1] < L + 2e-3));
    // Lo que hay junto a él: una viga, un muro o, si no, el borde del forjado
    const tope = b + (largo || llega ? 0 : TIRA_MINIMA);
    const junto = (rs: readonly Recta[]) => {
      let mejor: { d: number; hueco: number; id: string | null } | null = null;
      for (const r of rs) {
        const { u: v, L: l } = unitario(r.A, r.B);
        if (!(l > 0) || Math.abs(cruz(u, v)) > 0.02) continue;
        const s = [r.A, r.B].map((q) => (q[0] - A[0]) * u[0] + (q[1] - A[1]) * u[1]).sort((x, y) => x - y);
        if (s[0]! > 0.1 * L || s[1]! < 0.9 * L) continue;
        // Hasta su eje, en el medio del lado
        const M: Vec2 = [A[0] + (u[0] * L) / 2, A[1] + (u[1] * L) / 2];
        const dd = ((r.A[0] - M[0]) * v[1] - (r.A[1] - M[1]) * v[0]) / (fuera[0] * v[1] - fuera[1] * v[0]);
        const hueco = dd - r.medio;
        if (dd < -r.medio - 0.02 || hueco >= tope - 1e-9) continue;
        if (!mejor || dd < mejor.d) mejor = { d: dd, hueco, id: r.id };
      }
      return mejor;
    };
    const j = junto(apoyos) ?? junto(borde);
    if (j?.id && llega && j.hueco > HOLGURA_LLEGADA) avisos.push(`La escalera queda a ${cm(j.hueco)} de ${j.id}, donde no cabe un brochal: acérquela hasta tocarla para que apoye en ella.`);
    else if (j?.id && j.hueco > 0.1) avisos.push(`Entre el hueco y ${j.id} queda una tira de ${cm(j.hueco)} sin forjado.`);
    return { u, fuera, largo, d: j ? j.d : b / 2, brochal: !j };
  });
  // Cada vértice, corrido lo que se corren sus dos lados
  const anillo = h.map((q, i): Vec2 => {
    const [x, y] = [lados[(i + n - 1) % n]!, lados[i]!];
    return [r9(q[0] + x.d * x.fuera[0] + y.d * y.fuera[0]), r9(q[1] + x.d * x.fuera[1] + y.d * y.fuera[1])];
  });
  const fam = familiaDePano(m, p);
  const entrante = (i: number) => cruz(lados[(i + n - 1) % n]!.u, lados[i]!.u) < 0;
  if (!continuo(fam) && h.some((_, i) => entrante(i))) {
    // Una esquina de dentro sólo la sujetan los dos brochales que acaban en ella
    const suelto = lados.map((l) => (l.brochal ? 0 : l.d));
    return {
      anillo: h.map((q, i): Vec2 => { const [x, y] = [(i + n - 1) % n, i]; return [r9(q[0] + suelto[x]! * lados[x]!.fuera[0] + suelto[y]! * lados[y]!.fuera[0]), r9(q[1] + suelto[x]! * lados[x]!.fuera[1] + suelto[y]! * lados[y]!.fuera[1])]; }),
      vigas: [],
      avisos: [...avisos, `El hueco tiene una esquina hacia dentro, y ahí los brochales no se sujetan entre sí: hace falta un pilar o una viga que pase. Dibuje las vigas de ${p.id}.`],
    };
  }
  /** Desde un extremo de un larguero, hasta la primera viga o muro en que apoya. */
  const seguir = (V: Vec2, w: Vec2): Vec2 => {
    const hasta = (rs: readonly Recta[], margen: number) => {
      let t = Infinity;
      for (const r of rs) {
        const { u: v, L } = unitario(r.A, r.B);
        const den = cruz(w, v);
        if (!(L > 0) || Math.abs(den) < 0.1) continue;
        const D: Vec2 = [r.A[0] - V[0], r.A[1] - V[1]];
        const [s, q] = [cruz(D, v) / den, cruz(D, w) / den];
        if (s > 1e-6 && q > -margen && q < L + margen) t = Math.min(t, s);
      }
      return t;
    };
    const fin = hasta(borde, 1e-6);
    const t = hasta(apoyos, 1e-3);
    if (t <= fin + 0.3) return [r9(V[0] + t * w[0]), r9(V[1] + t * w[1])];
    avisos.push(`Un brochal de ${p.id} no llega a ninguna viga ni muro: póngale un apoyo.`);
    return Number.isFinite(fin) ? [r9(V[0] + fin * w[0]), r9(V[1] + fin * w[1])] : V;
  };
  const vigas = lados.flatMap((l, i) => {
    if (!l.brochal) return [];
    let [P, Q] = [anillo[i]!, anillo[(i + 1) % n]!];
    if (l.largo && lados[(i + n - 1) % n]!.brochal && !entrante(i)) P = seguir(P, [-l.u[0], -l.u[1]]);
    if (l.largo && lados[(i + 1) % n]!.brochal && !entrante((i + 1) % n)) Q = seguir(Q, l.u);
    return [{ planta: p.planta, puntos: [P, Q] as Vec2[], ...(continuo(fam) ? {} : { liberaciones: structuredClone(ARTICULADA) }), ...(fam === "madera" ? { posicion: "descolgada" as const } : {}) }];
  });
  return { anillo, vigas, avisos };
}

/** Los ids de los brochales nuevos: BR1, BR2… */
function idsBrochales(m: ModeloFisico, n: number): string[] {
  const usados = new Set(Object.values(m).filter(Array.isArray).flat().map((x: { id?: unknown } | null) => x?.id));
  const r: string[] = [];
  for (let i = 1; r.length < n; i++) if (!usados.has(`BR${i}`)) r.push(`BR${i}`);
  return r;
}

/** El forjado con un hueco nuevo y sus brochales; o por qué no cabe. `seccion`, la de unos que ya había. */
export function abrirConBrochales(m: ModeloFisico, p: PanoUnidireccional, libre: readonly Vec2[], llegadas: readonly (readonly [Vec2, Vec2])[] = [], seccion?: string): { ops: Operacion[]; avisos: string[]; brochales: string[] } | { error: string } {
  const suya = seccion === undefined ? undefined : m.secciones.find((s) => s.id === seccion);
  const datos = suya ? null : seccionBrochal(m, p);
  const b = anchoViga(suya ?? ({ id: "", ...datos } as Seccion));
  const x = proponerBrochales(m, p, libre, b, llegadas);
  const contorno = p.contorno as Vec2[];
  const huecos = (p.huecos ?? []) as Vec2[][];
  const dentro = (q: Vec2, an: readonly Vec2[]) => puntoEnPoligono(q, an) || distanciaABorde(q, an) <= 1e-6;
  if (!x.anillo.every((q) => dentro(q, contorno))) return { error: "no cabe en el forjado con las vigas de su borde" };
  if (huecos.some((h) => x.anillo.some((q) => dentro(q, h)) || h.some((q) => dentro(q, x.anillo)))) return { error: "tocaría otro hueco" };
  const ops: Operacion[] = [{ op: "cambiar", coleccion: "panos", id: p.id, objeto: { ...p, huecos: [...huecos, x.anillo] } as never }];
  if (!x.vigas.length) return { ops, avisos: x.avisos, brochales: [] };
  let id = suya?.id;
  if (!id) {
    // La de un pilar en una viga confunde: entonces, una nueva
    const igual = seccionIgual(m, datos!);
    const dePilar = !!igual && (m.pilares ?? []).some((q) => q.seccion === igual.id || (q.tramos ?? []).some((t) => t.seccion === igual.id));
    const c = crearSeccion(m, datos!, { uso: "viga", ...(dePilar ? { id: idSeccion(m, datos!, "viga") } : {}) });
    if (!c.ok) return { error: c.mensaje };
    ops.push(...c.operaciones);
    id = c.id;
  }
  const ids = idsBrochales(m, x.vigas.length);
  x.vigas.forEach((v, i) => ops.push({ op: "crear", coleccion: "vigas", objeto: { id: ids[i]!, planta: v.planta, puntos: v.puntos, seccion: id!, ...(v.liberaciones ? { liberaciones: v.liberaciones } : {}), ...(v.posicion ? { posicion: v.posicion } : {}) } as never }));
  return { ops, avisos: x.avisos, brochales: ids };
}

const mismaLinea = (a: readonly Vec2[], b: readonly Vec2[]) => a.length === b.length && [0, 1].some((s) => a.every((q, i) => { const w = b[s ? b.length - 1 - i : i]!; return Math.hypot(q[0] - w[0], q[1] - w[1]) < 1e-6; }));

/** Los brochales que puso el programa en un hueco y siguen donde los puso, y su sección. */
export function brochalesDe(m: ModeloFisico, p: PanoUnidireccional, k: number, libre: readonly Vec2[], llegadas: readonly (readonly [Vec2, Vec2])[] = []): string[] {
  const an = p.huecos![k] as Vec2[];
  // Las vigas que van por un lado del hueco y no acaban en un pilar
  const cerca = (m.vigas ?? []).filter((v) => {
    if (v.planta !== p.planta || v.puntos.length !== 2) return false;
    const [A, B] = v.puntos as [Vec2, Vec2];
    const { u, L } = unitario(A, B);
    if (!(L > 0)) return false;
    return an.some((q, i) => { const s = an[(i + 1) % an.length]!; return [q, s].every((w) => { const t = (w[0] - A[0]) * u[0] + (w[1] - A[1]) * u[1]; return Math.abs(cruz(u, [w[0] - A[0], w[1] - A[1]])) < 1e-6 && t > -1e-6 && t < L + 1e-6; }); });
  });
  const pilares = (q: Vec2) => (m.pilares ?? []).some((y) => Math.hypot(y.x - q[0], y.y - q[1]) < 0.3);
  const suyas = cerca.filter((v) => !v.puntos.some((q) => pilares(q as Vec2)));
  for (const seccion of new Set(suyas.map((v) => v.seccion))) {
    const sin = { ...m, vigas: (m.vigas ?? []).filter((v) => !suyas.includes(v)) };
    const x = proponerBrochales(sin, p, libre, anchoViga(m.secciones.find((s) => s.id === seccion)), llegadas);
    const r = x.vigas.flatMap((v) => suyas.find((y) => mismaLinea(y.puntos as Vec2[], v.puntos))?.id ?? []);
    if (r.length) return r;
  }
  return [];
}
