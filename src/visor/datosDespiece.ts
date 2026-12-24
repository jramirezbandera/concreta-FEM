/**
 * MU5 (`docs/fem3d/muros.md` §16): lo que el despiece de un muro y de su zapata corrida necesita además
 * de su armado (`despieceMuros.ts`): el alzado desarrollado, los quiebros, las juntas con otros muros
 * (`juntasMuros.ts`), la zapata de debajo y los anclajes de cada diámetro. Lo da la ficha de Comprobación,
 * y la app despieza con lo que se está escribiendo.
 */
import { ejeDeTramo } from "../agente/render/ejes.ts";
import { cotasPlantas } from "../compilador/cotas.ts";
import type { ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { DATOS_ARMADO, DIAMETROS, type DatosArmado } from "../comprobaciones/armado.ts";
import { vuelosDeTramo, type ZapataCorrida } from "../comprobaciones/armadoCorridas.ts";
import { getFyd } from "../comprobaciones/concreta/data/materials.ts";
import { carasTierras } from "../comprobaciones/demandas/muros.ts";
import { computeAnchorage, fctmAdherencia } from "../comprobaciones/concreta/lib/calculations/rcSlabs.ts";
import type { BaseDespieceCorrida, DatosDespieceCorrida, DatosDespieceMuro, GeometriaDespieceMuro } from "../comprobaciones/despieceMuros.ts";
import { carasMuro } from "../comprobaciones/carasMuro.ts";
import { contactosMuros, type ContactoMuros, type ExtremoMuro } from "../comprobaciones/juntasMuros.ts";
import { alzadoMuro } from "../editor/muros.ts";
import { muroCimentado, VUELO_PROVISIONAL } from "../editor/zapatasCorridas.ts";

interface Tramo {
  A: Vec2;
  u: Vec2;
  largo: number;
  s0: number;
}

function tramosEje(puntos: readonly Vec2[]): Tramo[] {
  const r: Tramo[] = [];
  let s = 0;
  for (let i = 0; i + 1 < puntos.length; i++) {
    const [A, B] = [puntos[i]!, puntos[i + 1]!];
    const largo = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (largo > 1e-9) r.push({ A, u: [(B[0] - A[0]) / largo, (B[1] - A[1]) / largo], largo, s0: s });
    s += largo;
  }
  return r;
}

const cerradoEje = (puntos: readonly Vec2[], ts: readonly Tramo[]) => ts.length > 2 && Math.hypot(puntos[0]![0] - puntos[puntos.length - 1]![0], puntos[0]![1] - puntos[puntos.length - 1]![1]) <= 1e-9;
const giro = (a: Vec2, c: Vec2) => Math.atan2(a[0] * c[1] - a[1] * c[0], a[0] * c[0] + a[1] * c[1]);

/** Los quiebros del eje: la estación y el giro (rad, + a la izquierda); en un muro cerrado, también el que lo cierra (en s = 0). */
function quiebros(puntos: readonly Vec2[]): { s: number; giro: number }[] {
  const ts = tramosEje(puntos);
  const r = ts.slice(1).map((c, i) => ({ s: c.s0, giro: giro(ts[i]!.u, c.u) }));
  if (cerradoEje(puntos, ts)) r.push({ s: 0, giro: giro(ts[ts.length - 1]!.u, ts[0]!.u) });
  return r.filter((q) => Math.abs(q.giro) > 1e-9);
}

/** Un extremo del eje: su punto y la dirección con la que sale por él. */
function extremo(puntos: readonly Vec2[], e: ExtremoMuro): { F: Vec2; fuera: Vec2 } | null {
  const ts = tramosEje(puntos);
  if (!ts.length) return null;
  const t = e === "inicio" ? ts[0]! : ts[ts.length - 1]!;
  return e === "inicio" ? { F: t.A, fuera: [-t.u[0], -t.u[1]] } : { F: [t.A[0] + t.u[0] * t.largo, t.A[1] + t.u[1] * t.largo], fuera: t.u };
}

const fckDe = (f: ModeloFisico, id: string | undefined): number => {
  const m = id !== undefined ? f.materiales.find((x) => x.id === id) : undefined;
  if (m && m.tipo === "hormigon") return m.fck;
  const n = id !== undefined ? /HA-?(\d+)/i.exec(id) : null;
  return n ? Number(n[1]) : 25;
};

/** Las juntas de un muro con los de su planta, y lo que cada una le pide en cada extremo. */
function juntasDe(f: ModeloFisico, muro: string): { c: ContactoMuros; otro: string; extremo: ExtremoMuro | null }[] {
  const w = f.muros?.find((x) => x.id === muro);
  if (!w) return [];
  const ws = (f.muros ?? []).filter((x) => x.desde === w.desde);
  type J = { c: ContactoMuros; otro: string; extremo: ExtremoMuro | null };
  return contactosMuros(ws.map((x) => ({ id: x.id, puntos: x.puntos, espesor: x.espesor }))).flatMap((c): J[] => {
    if (c.tipo === "esquina") {
      if (c.a.muro === muro) return [{ c, otro: c.b.muro, extremo: c.a.extremo }];
      if (c.b.muro === muro) return [{ c, otro: c.a.muro, extremo: c.b.extremo }];
    } else if (c.tipo === "te") {
      if (c.llega.muro === muro) return [{ c, otro: c.pasa.muro, extremo: c.llega.extremo }];
    }
    return [];
  });
}

/** Lo que va de la punta de un extremo al vértice de su junta, a lo largo de su eje (hacia fuera). */
const hastaV = (puntos: readonly Vec2[], e: ExtremoMuro, V: Vec2): number => {
  const x = extremo(puntos, e);
  return x ? (V[0] - x.F[0]) * x.fuera[0] + (V[1] - x.F[1]) * x.fuera[1] : 0;
};

/** El despiece de un muro: su geometría y sus datos (null si el muro no está o no tiene alto). */
export function datosDespieceMuro(f: ModeloFisico, muro: string, corridas: Readonly<Record<string, ZapataCorrida>> | undefined, d: DatosArmado | undefined): { geometria: GeometriaDespieceMuro; datos: DatosDespieceMuro; puntos: Vec2[]; ejes: (string | null)[] } | null {
  const w = f.muros?.find((x) => x.id === muro);
  const al = w ? alzadoMuro(f, muro) : null;
  if (!w || !al || al.alto === null) return null;
  const zBase = cotasPlantas(f.plantas)[f.plantas.findIndex((x) => x.id === w.desde)] ?? 0;
  const ts = tramosEje(w.puntos);
  const cerrado = cerradoEje(w.puntos, ts);
  const extremos: GeometriaDespieceMuro["extremos"] = { inicio: null, fin: null };
  const esquinas: NonNullable<GeometriaDespieceMuro["esquinas"]> = {};
  for (const j of juntasDe(f, muro)) {
    const o = f.muros!.find((x) => x.id === j.otro)!;
    if (!j.extremo) continue;
    extremos[j.extremo] = Math.max(extremos[j.extremo] ?? 0, hastaV(w.puntos, j.extremo, j.c.V) + o.espesor / 2);
    if (j.c.tipo !== "esquina" || esquinas[j.extremo]) continue;
    // El giro al pasar de uno a otro, en el sentido de este muro; la pieza de la esquina se cuenta en el primero de los dos
    const [yo, el] = [extremo(w.puntos, j.extremo), extremo(o.puntos, j.c.a.muro === muro ? j.c.b.extremo : j.c.a.extremo)];
    if (!yo || !el) continue;
    const menos = (u: Vec2): Vec2 => [-u[0], -u[1]];
    esquinas[j.extremo] = { giro: j.extremo === "fin" ? giro(yo.fuera, menos(el.fuera)) : giro(el.fuera, menos(yo.fuera)), pieza: j.c.a.muro === muro, otro: j.otro };
  }
  const z = corridas?.[muro];
  const zapata = z?.h !== undefined && muroCimentado(f, w) && !z.comun ? { h: z.h, recubrimiento: (d?.recubrimientoZapatas ?? DATOS_ARMADO.recubrimientoZapatas) / 1000 } : z?.comun && z.h !== undefined ? { h: z.h, recubrimiento: (d?.recubrimientoZapatas ?? DATOS_ARMADO.recubrimientoZapatas) / 1000 } : null;
  const recubrimiento = d?.recubrimiento ?? DATOS_ARMADO.recubrimiento;
  const tierras = carasTierras(f, muro).length;
  const caras = tierras * (d?.recubrimientoTierras ?? recubrimiento) + (2 - tierras) * recubrimiento;
  const fyd = getFyd(d?.fyk ?? DATOS_ARMADO.fyk);
  const fctm = fctmAdherencia(fckDe(f, w.material));
  const anclajes: Record<number, [number, number]> = {};
  for (const o of DIAMETROS) anclajes[o] = [computeAnchorage(o, fctm, fyd, "inf", 1000 * w.espesor).lb_rqd / 1000, computeAnchorage(o, fctm, fyd, "sup", 1000 * w.espesor).lb_rqd / 1000];
  return {
    // Su planta y el eje de replanteo de cada tramo, para decir cuál es cuál
    puntos: w.puntos.map((q): Vec2 => [q[0], q[1]]),
    ejes: ts.map((x) => ejeDeTramo(f, x.A, [x.A[0] + x.u[0] * x.largo, x.A[1] + x.u[1] * x.largo], w.espesor)?.nombre ?? null),
    geometria: {
      muro,
      espesor: w.espesor,
      largo: al.largo,
      alto: al.alto,
      ...(zBase ? { zBase } : {}),
      plantas: al.plantas,
      huecos: al.huecos.map((h) => ({ desde: h.desde, hasta: h.hasta, z0: h.z0, z1: h.z1 })),
      quiebros: quiebros(w.puntos),
      ...(cerrado ? { cerrado } : {}),
      extremos,
      ...(esquinas.inicio || esquinas.fin ? { esquinas } : {}),
      caras: { ...carasMuro(f, w) },
      zapata,
    },
    datos: { recubrimiento, ...(caras !== 2 * recubrimiento ? { recubrimientoCaras: caras } : {}), anclajes },
  };
}

/** El despiece de una zapata corrida: su base (sin los vuelos, que son del armado) y sus datos. */
export function datosDespieceCorrida(f: ModeloFisico, muro: string, corridas: Readonly<Record<string, ZapataCorrida>> | undefined, d: DatosArmado | undefined, hormigon: string | undefined, comun?: { Lu: number; Ln: number; vuelo: number }): { base: BaseDespieceCorrida; datos: DatosDespieceCorrida } | null {
  const w = f.muros?.find((x) => x.id === muro);
  if (!w) return null;
  const ts = tramosEje(w.puntos);
  const cerrado = cerradoEje(w.puntos, ts);
  const qs = ts.slice(1).map((c, i) => giro(ts[i]!.u, c.u));
  if (cerrado) qs.push(giro(ts[ts.length - 1]!.u, ts[0]!.u));
  const extremos: BaseDespieceCorrida["extremos"] = { inicio: null, fin: null };
  for (const j of juntasDe(f, muro)) {
    const o = f.muros!.find((x) => x.id === j.otro)!;
    const zo = corridas?.[j.otro];
    if (!j.extremo || !zo || zo.comun || !muroCimentado(f, o)) continue;
    const tso = tramosEje(o.puntos);
    // Hasta el borde de fuera de la zapata del otro: en una esquina, su vuelo del lado de fuera del
    // quiebro; en una te, el del lado contrario al que llega
    let lejos: number;
    if (j.c.tipo === "esquina") {
      const ext = j.c.a.muro === j.otro ? j.c.a.extremo : j.c.b.extremo;
      const v = vuelosDeTramo(zo, ext === "inicio" ? 0 : tso.length - 1);
      const [x, y] = [extremo(w.puntos, j.extremo)!.fuera, extremo(o.puntos, ext)!.fuera];
      // Siguiendo por el otro (hacia donde no mira su punta): a la izquierda, la de fuera es la derecha de la marcha
      const izquierda = x[0] * -y[1] - x[1] * -y[0] > 0;
      lejos = o.espesor / 2 + ((izquierda === (ext === "inicio") ? v.derecha : v.izquierda) ?? VUELO_PROVISIONAL);
    } else if (j.c.tipo === "te") {
      const k = tso.findIndex((_, i) => i === (j.c as Extract<ContactoMuros, { tipo: "te" }>).pasa.tramo);
      const t = tso[Math.max(0, k)]!;
      const v = vuelosDeTramo(zo, Math.max(0, k));
      const x = extremo(w.puntos, j.extremo)!;
      // El lado de la otra (+1, su derecha) por el que llega esta: el contrario al que sale
      const lado = Math.sign(-x.fuera[0] * t.u[1] + x.fuera[1] * t.u[0]);
      lejos = o.espesor / 2 + ((lado > 0 ? v.izquierda : v.derecha) ?? VUELO_PROVISIONAL);
    } else continue;
    extremos[j.extremo] = Math.max(extremos[j.extremo] ?? 0, hastaV(w.puntos, j.extremo, j.c.V) + lejos);
  }
  const fyd = getFyd(d?.fyk ?? DATOS_ARMADO.fyk);
  const fctm = fctmAdherencia(fckDe(f, hormigon));
  const anclajes: Record<number, number> = {};
  for (const o of DIAMETROS) anclajes[o] = computeAnchorage(o, fctm, fyd, "inf", 500).lb_rqd / 1000;
  return {
    base: { espesor: w.espesor, largos: ts.map((t) => t.largo), giros: qs, ...(cerrado ? { cerrado } : {}), extremos, ...(comun ? { comun: { du: comun.Lu - 2 * comun.vuelo, dn: comun.Ln - 2 * comun.vuelo } } : {}) },
    datos: { recubrimiento: d?.recubrimientoZapatas ?? DATOS_ARMADO.recubrimientoZapatas, anclajes },
  };
}
