/**
 * El armado de los muros en el espacio: las barras de su despiece (`despieceMuros.ts`), que ya dice dónde
 * va cada una en el alzado desarrollado, llevadas a la planta por el eje del muro y a su cara. Puro.
 *
 * - Las horizontales van por fuera y las verticales, por dentro de ellas.
 * - En una esquina doblan las piezas en L y los refuerzos de la cara de fuera. Las demás siguen rectas
 *   hasta la cara de fuera del otro tramo.
 * - Las horquillas se reparten en una cuadrícula: el dato es cuántas por m².
 */
import type { ArmadoProyecto } from "../../agente/armaduraBase.ts";
import type { ObraProyecto } from "../../agente/obra.ts";
import type { ModeloFisico, Vec2 } from "../../compilador/fisico.ts";
import { cruzaEspera, despieceMuro, GIRO_ESQUINA, posicionesHorquillas, type GeometriaDespieceMuro, type PosicionDespiece, type SitioBarra } from "../../comprobaciones/despieceMuros.ts";
import { vuelosDeTramo } from "../../comprobaciones/armadoCorridas.ts";
import { datosDespieceMuro } from "../datosDespiece.ts";
import { alLado, unitario, type Barra3D, type V3 } from "./espacio.ts";

/** Un vértice del eje: su estación, su sitio y lo que gira el eje en él. */
interface Vertice {
  s: number;
  p: Vec2;
  giro: number;
}

/** Hasta dónde sigue el eje por el otro muro en una esquina entre dos, m. */
const SIGUE = 6;

/** El eje del muro con la vuelta de antes y la de después si es cerrado, y con lo que sigue por el otro muro en una esquina entre dos. */
function ejeMuro(puntos: readonly Vec2[], g: GeometriaDespieceMuro): Vertice[] {
  const ps = puntos.filter((p, i) => i === 0 || Math.hypot(p[0] - puntos[i - 1]![0], p[1] - puntos[i - 1]![1]) > 1e-9);
  const s = [0];
  for (let i = 1; i < ps.length; i++) s.push(s[i - 1]! + Math.hypot(ps[i]![0] - ps[i - 1]![0], ps[i]![1] - ps[i - 1]![1]));
  const gira = (a: Vec2, b: Vec2, c: Vec2) => {
    const [u, v] = [unitario(a, b), unitario(b, c)];
    return Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]);
  };
  const n = ps.length;
  if (g.cerrado) {
    // Sin repetir el último, que es el primero
    const m = Math.hypot(ps[n - 1]![0] - ps[0]![0], ps[n - 1]![1] - ps[0]![1]) < 1e-6 ? n - 1 : n;
    const uno = Array.from({ length: m }, (_, i): Vertice => ({ s: s[i]!, p: ps[i]!, giro: gira(ps[(i + m - 1) % m]!, ps[i]!, ps[(i + 1) % m]!) }));
    return [-1, 0, 1, 2].flatMap((k) => uno.map((v) => ({ ...v, s: v.s + k * g.largo })));
  }
  const r: Vertice[] = ps.map((p, i) => ({ s: s[i]!, p, giro: i > 0 && i < n - 1 ? gira(ps[i - 1]!, p, ps[i + 1]!) : 0 }));
  const rota = (u: Vec2, a: number): Vec2 => [u[0] * Math.cos(a) - u[1] * Math.sin(a), u[0] * Math.sin(a) + u[1] * Math.cos(a)];
  const [i, f] = [g.esquinas?.inicio, g.esquinas?.fin];
  if (f) {
    const u = rota(unitario(ps[n - 2]!, ps[n - 1]!), f.giro);
    r[n - 1]!.giro = f.giro;
    r.push({ s: g.largo + SIGUE, p: [ps[n - 1]![0] + SIGUE * u[0], ps[n - 1]![1] + SIGUE * u[1]], giro: 0 });
  }
  if (i) {
    const u = rota(unitario(ps[0]!, ps[1]!), -i.giro);
    r[0]!.giro = i.giro;
    r.unshift({ s: -SIGUE, p: [ps[0]![0] - SIGUE * u[0], ps[0]![1] - SIGUE * u[1]], giro: 0 });
  }
  return r;
}

/** El trozo del eje entre dos estaciones: dobla en los vértices que diga `dobla` y en los demás sigue recto. Con si cada punta se pasa de un vértice sin doblar. */
function recorrido(eje: readonly Vertice[], s0: number, s1: number, dobla: (v: Vertice) => boolean): { p: Vec2[]; pasa: [number, number] } {
  const medio = (s0 + s1) / 2;
  let i = eje.findIndex((_, k) => k + 1 < eje.length && medio <= eje[k + 1]!.s);
  if (i < 0) i = eje.length - 2;
  const en = (k: number, s: number): Vec2 => {
    const [a, b] = [eje[k]!, eje[k + 1]!];
    const t = (s - a.s) / (b.s - a.s);
    return [a.p[0] + t * (b.p[0] - a.p[0]), a.p[1] + t * (b.p[1] - a.p[1])];
  };
  const pasa: [number, number] = [0, 0];
  const antes: Vec2[] = [];
  let k = i;
  while (k > 0 && eje[k]!.s > s0 + 1e-6 && dobla(eje[k]!)) antes.unshift(eje[k--]!.p);
  if (eje[k]!.s > s0 + 1e-6) pasa[0] = eje[k]!.giro;
  antes.unshift(en(k, s0));
  const despues: Vec2[] = [];
  k = i;
  while (k + 2 < eje.length && eje[k + 1]!.s < s1 - 1e-6 && dobla(eje[k + 1]!)) despues.push(eje[++k]!.p);
  if (eje[k + 1]!.s < s1 - 1e-6) pasa[1] = eje[k + 1]!.giro;
  despues.push(en(k, s1));
  return { p: [...antes, ...despues], pasa };
}

export function barrasMuros(f: ModeloFisico, armado: ArmadoProyecto | undefined, obra: ObraProyecto | undefined): Barra3D[] {
  const r: Barra3D[] = [];
  for (const w of f.muros ?? []) {
    const a = armado?.muros?.[w.id];
    const d = a ? datosDespieceMuro(f, w.id, armado?.zapatasCorridas, obra?.armado) : null;
    if (!a || !d) continue;
    const g = d.geometria;
    const zb = g.zBase ?? 0;
    const eje = ejeMuro(d.puntos, g);
    const rec = d.datos.recubrimiento / 1000;
    const t = g.espesor;
    /** La planta de la pieza a esa altura: la de la cabeza de su tramo. */
    const planta = (z: number) => (g.plantas.find((p, i) => i > 0 && z <= p.z + 1e-6) ?? g.plantas[g.plantas.length - 1])!.id;
    const oh = (cara: "izquierda" | "derecha") => a.horizontal?.[cara]?.diametro ?? 0;
    const pone = (o: number, grupo: Barra3D["grupo"], ps: V3[], z: number, cerrada = false) => r.push({ p: ps, ...(cerrada ? { cerrada: true as const } : {}), d: o, grupo, pieza: w.id, tipo: "muro", planta: planta(z) });
    /** Un punto del muro: la estación, a `e` de su eje (+ a la izquierda) y la altura sobre su base. */
    const punto = (s: number, e: number, z: number, mueve: Vec2 = [0, 0]): V3 => {
      const q = recorrido(eje, s - 1e-4, s + 1e-4, () => false).p;
      const u = unitario(q[0]!, q[1]!);
      return [(q[0]![0] + q[1]![0]) / 2 - u[1] * (e + mueve[1]) + u[0] * mueve[0], (q[0]![1] + q[1]![1]) / 2 + u[0] * (e + mueve[1]) + u[1] * mueve[0], zb + z];
    };
    /** La estación de una barra de pie, con su recubrimiento a la jamba de un hueco y a la punta del muro. */
    const aRecubrimiento = (s: number, z0: number, z1: number, o: number): number => {
      const m = rec + o / 2;
      for (const h of g.huecos) {
        if (h.z1 <= z0 + 1e-6 || h.z0 >= z1 - 1e-6) continue;
        const [a, b] = [h.desde - m, h.hasta + m];
        if (s > a && s < b) return s < (h.desde + h.hasta) / 2 ? a : b;
      }
      return g.cerrado ? s : Math.min(g.largo - m, Math.max(m, s));
    };
    /** Dónde acaba cada tramo del eje. */
    const finales: number[] = [];
    for (let i = 1, s = 0; i < d.puntos.length; i++) {
      const largo = Math.hypot(d.puntos[i]![0] - d.puntos[i - 1]![0], d.puntos[i]![1] - d.puntos[i - 1]![1]);
      if (largo > 1e-9) finales.push((s += largo));
    }
    /** El vuelo de la zapata corrida al lado de esa cara, en la estación s. */
    const vuelo = (cara: "izquierda" | "derecha", s: number): number => {
      const z = armado?.zapatasCorridas?.[w.id];
      return (z?.comun ? z.comun.vuelo : z && vuelosDeTramo(z, Math.min(finales.length - 1, finales.filter((x) => x < s - 1e-9).length))[cara]) ?? 0;
    };
    const grupo = (p: PosicionDespiece): Barra3D["grupo"] => (p.papel === "espera" ? "esperas" : p.papel === "esquina" ? "esquina" : p.papel === "refuerzo" || p.papel === "dintel" ? "refuerzo" : p.papel === "horizontal" ? "superior" : p.papel === "vertical" ? "longitudinal" : "cercos");

    for (const p of despieceMuro(g, a, d.datos).posiciones) {
      const o = p.diametro / 1000;
      (p.sitios ?? []).forEach((x, k) => {
        const medio = x.eje === "z" ? (Math.max(x.desde, 0) + x.hasta) / 2 : x.en;
        const signo = x.cara === "izquierda" ? 1 : -1;
        if (p.papel === "cercos") return cerco(p, x, medio);
        if (x.eje === "z") {
          // De pie: por dentro de las horizontales; las esperas y los refuerzos, al lado de las verticales
          const e = signo * (t / 2 - rec - oh(x.cara!) / 1000 - o / 2);
          const s = aRecubrimiento(x.en + (p.papel === "espera" ? o + 0.002 : p.papel === "refuerzo" ? o + 0.02 : 0), x.desde, x.hasta, o);
          const [p0, p1] = x.patillas ?? [0, 0];
          // Las del pie de las esperas de las dos caras se cruzan: una por encima de la otra
          const z0 = x.desde + (p.papel === "espera" && signo < 0 ? o + 0.002 : 0);
          const ps: V3[] = [punto(s, e, z0), punto(s, e, x.hasta)];
          // Hacia su otra cara; la del pie de una espera, si cabe en la zapata
          const fuera = p.papel === "espera" && !cruzaEspera(p0, t, vuelo(signo > 0 ? "derecha" : "izquierda", s), { muro: rec, zapata: g.zapata?.recubrimiento ?? rec });
          if (p0 > 0) ps.unshift(punto(s, e, z0, [0, (fuera ? 1 : -1) * signo * p0]));
          if (p1 > 0) ps.push(punto(s, e, x.hasta, [0, -signo * p1]));
          return pone(p.diametro, grupo(p), ps, medio);
        }
        // Tumbada. Las de un dintel, repartidas entre las dos caras
        const dintel = x.cara === undefined;
        const dentro = t / 2 - rec - Math.max(oh("izquierda"), oh("derecha")) / 1000 - o / 2;
        const e = dintel ? (p.n > 1 ? dentro - (2 * dentro * k) / (p.n - 1) : 0) : signo * (t / 2 - rec - o / 2);
        const z = x.en + (p.papel === "esquina" ? o + 0.002 : p.papel === "refuerzo" ? o + 0.02 : 0);
        const { p: q, pasa } = recorrido(eje, x.desde, x.hasta, (v) => Math.abs(v.giro) < GIRO_ESQUINA - 1e-6 || ((p.papel === "esquina" || p.papel === "refuerzo") && e * v.giro < 0));
        const lado = alLado(q, e);
        const ps = lado.map((y): V3 => [y[0], y[1], zb + z]);
        const [p0, p1] = x.patillas ?? [0, 0];
        const patilla = (i: number, j: number, largo: number, cruza: number): V3 => {
          const u = unitario(lado[Math.min(i, j)]!, lado[Math.max(i, j)]!);
          const y = lado[i]!;
          if (dintel) return [y[0], y[1], zb + z + (/inferior$/.test(p.que) ? largo : -largo)];
          // Hacia la otra cara; la que cruza una esquina por dentro, por el otro tramo
          const m = (cruza * signo > 0 ? 1 : -1) * signo * largo;
          return [y[0] - u[1] * m, y[1] + u[0] * m, zb + z];
        };
        if (p0 > 0) ps.unshift(patilla(0, 1, p0, pasa[0]));
        if (p1 > 0) ps.push(patilla(lado.length - 1, lado.length - 2, p1, pasa[1]));
        pone(p.diametro, grupo(p), ps, medio);
      });
      if (p.papel === "horquillas" && a.horquillas) {
        const e = t / 2 - rec - o / 2;
        for (const [s, z] of posicionesHorquillas(g, 1 / Math.sqrt(a.horquillas.porM2))) pone(p.diametro, "cercos", [punto(s, e, z, [0.08, 0]), punto(s, e, z), punto(s, -e, z), punto(s, -e, z, [0.08, 0])], z);
      }
    }

    function cerco(p: PosicionDespiece, x: SitioBarra, medio: number): void {
      const e = t / 2 - rec - p.diametro / 2000;
      if (x.eje === "z") pone(p.diametro, "cercos", [punto(x.en, e, x.desde), punto(x.en, -e, x.desde), punto(x.en, -e, x.hasta), punto(x.en, e, x.hasta)], medio, true);
      else {
        const m = rec + p.diametro / 2000;
        const [s0, s1] = [x.desde + (x.desde < 1e-6 ? m : 0), x.hasta - (x.hasta > g.largo - 1e-6 ? m : 0)];
        const { p: q } = recorrido(eje, s0, s1, () => true);
        const [i, j] = [alLado(q, e), alLado(q, -e)];
        pone(p.diametro, "cercos", [...i, ...j.reverse()].map((y): V3 => [y[0], y[1], zb + x.en]), medio, true);
      }
    }
  }
  return r;
}
