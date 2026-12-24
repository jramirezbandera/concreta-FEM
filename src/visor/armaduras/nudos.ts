/**
 * Los nudos de la obra (`docs/fem3d/nudos.md`): de las barras de los pilares y las vigas en el espacio, lo
 * que llega a cada pilar en cada planta, para que `revisarNudo` busque una colocación; y de vuelta, las
 * barras apartadas a ella. Puro.
 */
import type { ArmadoProyecto } from "../../agente/armaduraBase.ts";
import type { ObraProyecto } from "../../agente/obra.ts";
import type { Consultas } from "../../compilador/consultas.ts";
import type { ModeloFisico } from "../../compilador/fisico.ts";
import { ejeSeccion } from "../../compilador/puntoFijo.ts";
import { revisarNudo, type BarraNudo, type CapaNudo, type CaraNudo, type NudoRevisado, type P2, type PerdidaCanto } from "../../comprobaciones/nudos.ts";
import type { Portico } from "../../comprobaciones/porticos.ts";
import { numerarPorticos } from "../../planos/porticos.ts";
import type { Barra3D, V3 } from "./espacio.ts";

/** Dos vigas con menos de este giro entre sí van en la misma capa. */
const MISMA_DIRECCION = Math.sin((10 * Math.PI) / 180);
/** Dos barras de la misma dirección a alturas más distintas que esto son capas distintas, mm. */
const MISMA_CAPA = 12;
/** Una barra que entra en el nudo menos que esto no está en él, m. */
const ENTRA = 0.01;
/** Lo que tarda una barra en apartarse: 6 de largo por 1 de lado. */
const PENDIENTE = 6;

/** Un vano que llega al nudo, y por cuál de sus dos zonas de apoyo. */
export interface VanoNudo {
  clave: string;
  viga: string;
  zona: "inicio" | "fin";
}

export interface NudoObra extends NudoRevisado {
  /** «P3/N2». */
  clave: string;
  pilar: string;
  planta: string;
  /** El centro del pilar y la cota de la planta, m. */
  centro: V3;
  /** Las vigas que llegan. */
  vigas: string[];
  /** Las verticales del pilar a la altura de la armadura de arriba y de la de abajo, desde el centro, mm. */
  verticales: Record<CaraNudo, { p: P2; d: number }[]>;
}

/** Lo que baja la resistencia de un vano en una zona de apoyo si la armadura de una cara entra `baja` mm. */
export type Perdida = (v: VanoNudo, cara: CaraNudo, baja: number) => PerdidaCanto | null;

/** El tramo tumbado de una barra: sin sus patillas. */
function tumbado(b: Barra3D): V3[] {
  const [i, f] = [b.viga!.patillas[0] > 0 ? 1 : 0, b.viga!.patillas[1] > 0 ? 1 : 0];
  return b.p.slice(i, b.p.length - f);
}

/** El punto de una barra en una x de su pórtico, y su dirección en planta. */
function enX(b: Barra3D, x: number): { p: V3; u: P2; pendiente: number } {
  const ps = tumbado(b);
  const l = ps.slice(1).map((q, i) => Math.hypot(q[0] - ps[i]![0], q[1] - ps[i]![1], q[2] - ps[i]![2]));
  const total = l.reduce((t, y) => t + y, 0);
  const [x0, x1] = b.viga!.x;
  let s = (Math.min(Math.max(x, x0), x1) - x0) * (total / Math.max(x1 - x0, 1e-9));
  let i = 0;
  while (i < l.length - 1 && s > l[i]!) s -= l[i++]!;
  const [A, B] = [ps[i]!, ps[i + 1]!];
  const t = l[i]! > 0 ? s / l[i]! : 0;
  const h = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
  return { p: [A[0] + t * (B[0] - A[0]), A[1] + t * (B[1] - A[1]), A[2] + t * (B[2] - A[2])], u: [(B[0] - A[0]) / h, (B[1] - A[1]) / h], pendiente: Math.abs(B[2] - A[2]) / h };
}

/** Dónde corta un pilar a un plano horizontal: sus verticales. */
function verticalesEn(barras: readonly Barra3D[], c: V3, z: number): { p: P2; d: number }[] {
  const r: { p: P2; d: number }[] = [];
  for (const b of barras) {
    if (b.grupo === "cercos") continue;
    for (let i = 0; i + 1 < b.p.length; i++) {
      const [A, B] = [b.p[i]!, b.p[i + 1]!];
      if (Math.abs(A[2] - B[2]) < 1e-6 || Math.min(A[2], B[2]) > z || Math.max(A[2], B[2]) <= z) continue;
      const t = (z - A[2]) / (B[2] - A[2]);
      r.push({ p: [1000 * (A[0] + t * (B[0] - A[0]) - c[0]), 1000 * (A[1] + t * (B[1] - A[1]) - c[1])], d: b.d });
      break;
    }
  }
  return r;
}

/** Los nudos de pilar y viga de hormigón con las barras de `barras` (las de `barrasPilares` y `barrasVigas`), revisados. */
export function nudosObra(q: Consultas, f: ModeloFisico, armado: ArmadoProyecto | undefined, obra: ObraProyecto | undefined, barras: readonly Barra3D[], perdida?: Perdida): NudoObra[] {
  const porticos = numerarPorticos(q, f, armado, obra?.armado).map((x) => x.portico);
  const dePortico = new Map<number, { b: Barra3D; id: number }[]>();
  const dePilar = new Map<string, Barra3D[]>();
  barras.forEach((b, id) => {
    if (b.viga) dePortico.set(b.viga.portico, [...(dePortico.get(b.viga.portico) ?? []), { b, id }]);
    else if (b.tipo === "pilar") {
      const l = dePilar.get(b.pieza);
      if (l) l.push(b);
      else dePilar.set(b.pieza, [b]);
    }
  });
  // Los apoyos en cada pilar, por planta
  const sitios = new Map<string, { portico: number; apoyo: number }[]>();
  porticos.forEach((p, i) =>
    p.apoyos.forEach((a, k) => {
      if (a.tipo !== "pilar" || a.material || !dePortico.has(i)) return;
      const clave = `${a.objeto}/${p.planta}`;
      sitios.set(clave, [...(sitios.get(clave) ?? []), { portico: i, apoyo: k }]);
    }),
  );
  const orden = new Map(f.plantas.map((p, i) => [p.id, i]));
  const pilares = new Map((f.pilares ?? []).map((p, i) => [p.id, { p, i }]));
  const r: NudoObra[] = [];
  for (const [clave, ss] of sitios) {
    const planta = porticos[ss[0]!.portico]!.planta;
    const pilar = porticos[ss[0]!.portico]!.apoyos[ss[0]!.apoyo]!.objeto;
    const P = pilares.get(pilar)?.p;
    if (!P) continue;
    const seccion = P.tramos?.find((t) => t.planta === planta)?.seccion ?? P.seccion;
    const eje = ejeSeccion(P, f.secciones.find((s) => s.id === seccion));
    const c: V3 = [eje[0], eje[1], 0];
    const suyas = dePilar.get(pilar) ?? [];
    interface Capa extends CapaNudo {
      barras: BarraNudo[];
      vigas: string[];
      vanos: VanoNudo[];
      z: number;
      pendiente: number;
    }
    const capas: Record<CaraNudo, Capa[]> = { superior: [], inferior: [] };
    for (const { portico, apoyo } of ss) {
      const p = porticos[portico]!;
      const a = p.apoyos[apoyo]!;
      const vanos = p.vanos.flatMap((v): VanoNudo[] => {
        const lado = v.apoyos[0] === apoyo ? 0 : v.apoyos[1] === apoyo ? 1 : null;
        return lado === null || !v.geometria ? [] : [{ clave: v.clave, viga: v.viga, zona: (lado === 0) !== v.invertida ? "inicio" : "fin" }];
      });
      for (const { b, id } of dePortico.get(portico)!) {
        const w = b.viga!;
        const [c0, c1] = a.caras;
        if (w.x[0] >= c1 - ENTRA || w.x[1] <= c0 + ENTRA) continue;
        const { p: Q, u: u0, pendiente } = enX(b, a.eje);
        // La dirección, siempre hacia +X (o +Y): la de otra viga que siga a ésta puede ir al revés
        const gira = u0[0] < -1e-6 || (Math.abs(u0[0]) <= 1e-6 && u0[1] < 0) ? -1 : 1;
        const u: P2 = [u0[0] * gira, u0[1] * gira];
        const z = 1000 * Q[2];
        const lista = capas[w.cara];
        let k = lista.find((x) => Math.abs(x.u[0] * u[1] - x.u[1] * u[0]) < MISMA_DIRECCION && Math.abs(x.z - z) < MISMA_CAPA);
        if (!k) lista.push((k = { u, barras: [], vigas: [], vanos: [], z, pendiente: 0 }));
        k.pendiente = Math.max(k.pendiente, pendiente);
        const n: P2 = [-k.u[1], k.u[0]];
        const v = 1000 * ((Q[0] - c[0]) * n[0] + (Q[1] - c[1]) * n[1]);
        const centro = v - gira * w.a;
        const s = w.x.map((x) => 1000 * gira * (x - a.eje)).sort((x, y) => x - y) as [number, number];
        // Su patilla, si cae en el nudo
        const punta = w.patillas[0] > 0 && w.x[0] > c0 ? 0 : w.patillas[1] > 0 && w.x[1] < c1 ? 1 : null;
        const T = punta === null ? null : [b.p[punta ? b.p.length - 1 : 0]!, b.p[punta ? b.p.length - 2 : 1]!];
        k.barras.push({
          id,
          d: b.d,
          v,
          z,
          lo: Math.min(v, centro - w.media + b.d / 2),
          hi: Math.max(v, centro + w.media - b.d / 2),
          s,
          ...(T ? { pata: { p: [1000 * (T[0]![0] - c[0]), 1000 * (T[0]![1] - c[1])] as P2, z: [1000 * Math.min(T[0]![2], T[1]![2]), 1000 * Math.max(T[0]![2], T[1]![2])] as const } } : {}),
        });
        if (!k.vigas.includes(b.pieza)) k.vigas.push(b.pieza);
        for (const x of vanos) if (!k.vanos.some((y) => y.clave === x.clave && y.zona === x.zona)) k.vanos.push(x);
      }
    }
    if (!capas.superior.length && !capas.inferior.length) continue;
    const res = revisarNudo({
      ...capas,
      verticales: (z) => verticalesEn(suyas, c, z / 1000),
      ...(perdida
        ? {
            perdida: (k, cara, baja) =>
              (k as Capa).vanos.reduce<PerdidaCanto | null>((m, v) => {
                const x = perdida(v, cara, baja);
                return x && (!m || x.despues > m.despues) ? x : m;
              }, null),
          }
        : {}),
    });
    const zDe = (cara: CaraNudo) => res.capas.find((x) => x.cara === cara)?.barras[0]?.z;
    const zs = [zDe("superior"), zDe("inferior")] as const;
    r.push({
      clave,
      pilar,
      planta,
      centro: [c[0], c[1], (zs[0] ?? zs[1]!) / 1000],
      vigas: [...new Set(res.capas.flatMap((x) => x.vigas))],
      verticales: { superior: zs[0] === undefined ? [] : verticalesEn(suyas, c, zs[0] / 1000), inferior: zs[1] === undefined ? [] : verticalesEn(suyas, c, zs[1] / 1000) },
      ...res,
    });
  }
  // De arriba abajo, y en cada planta en el orden de los pilares
  return r.sort((a, b) => orden.get(a.planta)! - orden.get(b.planta)! || pilares.get(a.pilar)!.i - pilares.get(b.pilar)!.i);
}

/** Lo que se aparta una barra en un nudo: entre qué x de su pórtico y cuánto, m. */
interface Desvio {
  x: [number, number];
  m: V3;
}

/** Una barra apartada en sus nudos: recta dentro de cada uno, y con 6 de largo por 1 de lado para llegar. */
function apartar(b: Barra3D, ds: readonly Desvio[]): Barra3D {
  const [x0, x1] = b.viga!.x;
  // Los puntos en que cambia lo que se aparta
  const puntos: { x: number; m: V3 }[] = [];
  const orden = [...ds].sort((a, c) => a.x[0] - c.x[0]);
  orden.forEach((d, i) => {
    const L = Math.max(0.05, PENDIENTE * Math.hypot(...d.m));
    const [antes, despues] = [orden[i - 1], orden[i + 1]];
    puntos.push({ x: Math.max(d.x[0] - L, antes ? (antes.x[1] + d.x[0]) / 2 : -Infinity), m: [0, 0, 0] }, { x: d.x[0], m: d.m }, { x: d.x[1], m: d.m }, { x: Math.min(d.x[1] + L, despues ? (despues.x[0] + d.x[1]) / 2 : Infinity), m: [0, 0, 0] });
  });
  const cuanto = (x: number): V3 => {
    for (let i = 0; i + 1 < puntos.length; i++) {
      const [A, B] = [puntos[i]!, puntos[i + 1]!];
      if (x < A.x - 1e-9 || x > B.x + 1e-9) continue;
      const t = B.x - A.x > 1e-9 ? (x - A.x) / (B.x - A.x) : 0;
      return [0, 1, 2].map((j) => A.m[j]! + t * (B.m[j]! - A.m[j]!)) as V3;
    }
    return [0, 0, 0];
  };
  // Los vértices que ya tenía (un quiebro de la viga), por su x
  const ps = tumbado(b);
  const l = ps.slice(1).map((q, i) => Math.hypot(q[0] - ps[i]![0], q[1] - ps[i]![1], q[2] - ps[i]![2]));
  const total = l.reduce((t, y) => t + y, 0);
  let s = 0;
  const suyos = l.slice(0, -1).map((y) => x0 + ((s += y) / total) * (x1 - x0));
  const xs = [...new Set([x0, ...suyos, ...puntos.map((p) => p.x).filter((x) => x > x0 + 1e-6 && x < x1 - 1e-6), x1])].sort((a, c) => a - c);
  const p = xs.map((x): V3 => {
    const [q, m] = [enX(b, x).p, cuanto(x)];
    return [q[0] + m[0], q[1] + m[1], q[2] + m[2]];
  });
  const [i, f] = b.viga!.patillas;
  const [mi, mf] = [cuanto(x0), cuanto(x1)];
  if (i > 0) p.unshift([b.p[0]![0] + mi[0], b.p[0]![1] + mi[1], b.p[0]![2] + mi[2]]);
  const u = b.p[b.p.length - 1]!;
  if (f > 0) p.push([u[0] + mf[0], u[1] + mf[1], u[2] + mf[2]]);
  return { ...b, p };
}

/**
 * Las barras con cada nudo en la colocación que se ha encontrado; donde no la hay, en su sitio y, encima,
 * el trozo que no cabe en el color de los choques.
 */
export function conNudos(barras: readonly Barra3D[], nudos: readonly NudoObra[], porticos: readonly Portico[]): Barra3D[] {
  const ds = new Map<number, Desvio[]>();
  const choques: Barra3D[] = [];
  for (const n of nudos)
    for (const c of n.capas)
      for (const k of c.barras) {
        const b = barras[k.id]!;
        const a = porticos[b.viga!.portico]!.apoyos.find((x) => x.objeto === n.pilar)!;
        const Q = enX(b, a.eje).p;
        const nn: P2 = [-c.u[1], c.u[0]];
        const dv = k.v / 1000 - ((Q[0] - n.centro[0]) * nn[0] + (Q[1] - n.centro[1]) * nn[1]);
        const m: V3 = [dv * nn[0], dv * nn[1], k.z / 1000 - Q[2]];
        if (Math.hypot(...m) > 5e-4) ds.set(k.id, [...(ds.get(k.id) ?? []), { x: a.caras, m }]);
        if (!c.cabe) {
          const [x0, x1] = [Math.max(a.caras[0], b.viga!.x[0]), Math.min(a.caras[1], b.viga!.x[1])];
          choques.push({ ...b, d: b.d + 2, grupo: "choque", p: [x0, x1].map((x): V3 => { const q = enX(b, x).p; return [q[0] + m[0], q[1] + m[1], q[2] + m[2]]; }) });
        }
      }
  return [...barras.map((b, i) => (ds.has(i) ? apartar(b, ds.get(i)!) : b)), ...choques];
}
