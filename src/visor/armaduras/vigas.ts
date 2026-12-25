/**
 * El armado de las vigas en el espacio: las barras y los cercos del despiece de cada pórtico
 * (`despieceVigas.ts`), a lo largo del eje de sus vigas. Puro.
 *
 * - A lo ancho, cada barra va donde la pone la sección de su zona (`seccionVigaArmada`). Dos que se
 *   solapan en el mismo sitio van una junto a otra.
 * - A lo alto, a su recubrimiento, como en la comprobación: donde dos vigas se cruzan, las de las dos
 *   están a la misma cota. Cuál pasa por debajo no lo dice el proyecto.
 * - En una viga inclinada, el canto va en perpendicular a su pendiente. En un alero o una cumbrera, lo de
 *   arriba baja lo que baja el faldón en medio ancho de la viga.
 */
import type { ArmadoProyecto } from "../../agente/armaduraBase.ts";
import type { ObraProyecto } from "../../agente/obra.ts";
import type { Consultas } from "../../compilador/consultas.ts";
import { cotasPlantas } from "../../compilador/cotas.ts";
import { desnivelesVigasFisico } from "../../compilador/desniveles.ts";
import type { ModeloFisico, Vec2 } from "../../compilador/fisico.ts";
import { cotaPlano, inclinacionFisico } from "../../compilador/inclinacion.ts";
import { distanciaASegmento, puntoEnPoligono } from "../../compilador/poligonos.ts";
import { DATOS_ARMADO } from "../../comprobaciones/armado.ts";
import type { BarraDespiece, OrigenBarra } from "../../comprobaciones/despieceVigas.ts";
import { seccionVigaArmada, type SeccionArmada, type ZonaVano } from "../../comprobaciones/dibujoArmado.ts";
import type { Portico } from "../../comprobaciones/porticos.ts";
import { geometriaZapata } from "../../editor/zapatas.ts";
import { idVigaCimentacion } from "../../editor/vigasCimentacion.ts";
import { numerarPorticos, type PorticoNumerado } from "../../planos/porticos.ts";
import { vigasCimentacionPlano } from "../../planos/vigasCimentacion.ts";
import { alLado, repartidos, unitario, type Barra3D, type TipoArmado3D, type V3 } from "./espacio.ts";

/** Un trozo recto del eje del pórtico: de x0 a x1 (lo que mide de verdad), entre dos puntos de su cara de arriba. */
interface TrozoEje {
  x0: number;
  x1: number;
  a: V3;
  b: V3;
  viga: string;
}

const EPS = 1e-6;
const zonaDe = (ruta: string): ZonaVano => (/Inicio$/.test(ruta) ? "inicio" : /Fin$/.test(ruta) ? "fin" : "centro");

/** El eje de un pórtico, trozo a trozo, por la cara de arriba de sus vigas. */
function ejePortico(p: Portico, puntos: (viga: string) => readonly Vec2[] | undefined, cota: (viga: string, x: number, y: number) => number): TrozoEje[] {
  const r: TrozoEje[] = [];
  for (const v of p.vigas) {
    const ps = [...(puntos(v.id) ?? [])];
    if (ps.length < 2) continue;
    if (v.invertida) ps.reverse();
    // Partido también donde cambia de pendiente
    const cortes = (p.pendientes ?? []).flatMap((t) => t.x).filter((x) => x > v.x[0] + 1e-3 && x < v.x[1] - 1e-3);
    const pendiente = (x: number) => (p.pendientes ?? []).find((t) => x >= t.x[0] && x <= t.x[1])?.pendiente ?? 0;
    let x = v.x[0];
    for (let i = 1; i < ps.length; i++) {
      const [A, B] = [ps[i - 1]!, ps[i]!];
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (L < EPS) continue;
      const u = unitario(A, B);
      let plano = 0;
      while (plano < L - EPS) {
        const k = Math.hypot(1, pendiente(x + 1e-6));
        const c = cortes.find((y) => y > x + 1e-6);
        const hasta = c === undefined ? L : Math.min(L, plano + (c - x) / k);
        const [q0, q1]: Vec2[] = [[A[0] + u[0] * plano, A[1] + u[1] * plano], [A[0] + u[0] * hasta, A[1] + u[1] * hasta]];
        const x1 = x + (hasta - plano) * k;
        // (a un pelo de cada punta, para no coger el plano del forjado de al lado)
        const e = Math.min(1e-4, (hasta - plano) / 4);
        const [z0, z1] = [cota(v.id, q0[0] + u[0] * e, q0[1] + u[1] * e), cota(v.id, q1[0] - u[0] * e, q1[1] - u[1] * e)];
        r.push({ x0: x, x1, a: [q0[0], q0[1], z0], b: [q1[0], q1[1], z1], viga: v.id });
        x = x1;
        plano = hasta;
      }
    }
  }
  return r;
}

const enTrozo = (t: TrozoEje, x: number): V3 => {
  const k = (x - t.x0) / Math.max(t.x1 - t.x0, EPS);
  return [t.a[0] + k * (t.b[0] - t.a[0]), t.a[1] + k * (t.b[1] - t.a[1]), t.a[2] + k * (t.b[2] - t.a[2])];
};

/** Las barras y los cercos de un pórtico. */
function barrasPortico(x: PorticoNumerado, eje: readonly TrozoEje[], rec: number, tipo: TipoArmado3D, id: (viga: string) => string, caida: (viga: string, t: TrozoEje, b: number) => number = () => 0, indice?: number): Barra3D[] {
  const r: Barra3D[] = [];
  if (!eje.length) return r;
  const { portico: p, despiece: d, armados } = x;
  const trozo = (s: number) => eje.find((t) => s <= t.x1 + EPS) ?? eje[eje.length - 1]!;
  const vano = new Map(p.vanos.map((v) => [v.clave, v]));
  const secciones = new Map<string, SeccionArmada | null>();
  const seccion = (clave: string, zona: ZonaVano): SeccionArmada | null => {
    const k = `${clave}|${zona}`;
    let y = secciones.get(k);
    if (y === undefined) {
      const g = vano.get(clave)?.geometria;
      secciones.set(k, (y = g ? seccionVigaArmada(g, armados[clave] ?? undefined, zona, rec) : null));
    }
    return y;
  };
  /** Los sitios de una armadura en la sección, a lo ancho y desde la cara de arriba, mm: en la zona que más barras lleva. */
  const sitios = (b: BarraDespiece): { x: number; prof: number }[] => {
    let mejor: { x: number; prof: number }[] = [];
    let total = -1;
    for (const o of b.origen) {
      const zonas: ZonaVano[] = o.ruta === "superior" ? ["centro", "inicio", "fin"] : [zonaDe(o.ruta)];
      for (const z of zonas) {
        const s = seccion(o.clave, z);
        if (!s) continue;
        const cara = s.barras.filter((y) => y.grupo === b.cara);
        const suyas = cara.filter((y) => y.ruta === undefined || y.ruta === o.ruta);
        if (!suyas.length || cara.length <= total) continue;
        total = cara.length;
        mejor = suyas.map((y) => ({ x: y.x, prof: s.alto / 2 - y.y }));
      }
    }
    return mejor;
  };
  const caidas = new Map<string, number>();
  /** Lo que baja la cara de arriba en el borde de la viga, mm. */
  const caidaEn = (clave: string, s: number): number => {
    const k = eje.indexOf(trozo(s));
    let y = caidas.get(`${clave}|${k}`);
    if (y === undefined) caidas.set(`${clave}|${k}`, (y = 1000 * caida(vano.get(clave)?.viga ?? "", eje[k]!, (vano.get(clave)?.geometria?.b ?? 0) / 1000)));
    return y;
  };
  /** Una línea a `ancho` del eje y `prof` por debajo de la cara de arriba, mm, entre dos estaciones. */
  const linea = (s0: number, s1: number, ancho: number, prof: number): V3[] => {
    const ps: { q: V3; k: number }[] = [];
    const mete = (q: V3, t: TrozoEje) => {
      const u = ps[ps.length - 1];
      const plano = Math.hypot(t.b[0] - t.a[0], t.b[1] - t.a[1]);
      const k = plano > EPS ? Math.hypot(1, (t.b[2] - t.a[2]) / plano) : 1;
      if (u && Math.hypot(u.q[0] - q[0], u.q[1] - q[1]) < 1e-4) u.k = Math.max(u.k, k);
      else ps.push({ q, k });
    };
    const [i, j] = [eje.indexOf(trozo(s0)), eje.indexOf(trozo(s1))];
    for (let n = i; n <= j; n++) {
      const t = eje[n]!;
      mete(enTrozo(t, n === i ? s0 : t.x0), t);
      mete(enTrozo(t, n === j ? s1 : t.x1), t);
    }
    const lado = alLado(ps.map((y) => y.q), ancho / 1000);
    return ps.map((y, n): V3 => [lado[n]![0], lado[n]![1], y.q[2] - (prof / 1000) * y.k]);
  };
  const pone = (viga: string, d_: number, grupo: Barra3D["grupo"], ps: V3[], cerrada = false, noCabe = false, deViga?: Barra3D["viga"]) => r.push({ p: ps, ...(deViga ? { viga: deViga } : {}), ...(cerrada ? { cerrada: true as const } : {}), ...(noCabe ? { noCabe: true as const } : {}), d: d_, grupo, pieza: id(viga), tipo, planta: p.planta });
  const vigaDe = (o: readonly OrigenBarra[]) => vano.get(o[0]?.clave ?? "")?.viga ?? p.vigas[0]!.id;

  // ─── Las barras: primero las corridas y las del vano ───
  const usados: { cara: string; x: [number, number]; ancho: number; d: number }[] = [];
  const orden = (b: BarraDespiece) => (b.papel === "corrida" || b.papel === "vano" ? 0 : 1);
  for (const b of [...d.barras].sort((u, v) => orden(u) - orden(v) || u.x[0] - v.x[0])) {
    const cs = sitios(b);
    if (!cs.length) continue;
    const ocupa = (a: number) => usados.find((u) => u.cara === b.cara && u.x[0] < b.x[1] - EPS && u.x[1] > b.x[0] + EPS && Math.abs(u.ancho - a) < (u.d + b.diametro) / 2 - EPS);
    const libres = cs.filter((c) => !ocupa(c.x));
    const de = libres.length >= b.n ? repartidos(b.n, libres.length).map((k) => libres[k]!) : Array.from({ length: b.n }, (_, k) => cs[cs.length >= b.n ? repartidos(b.n, cs.length)[k]! : k % cs.length]!);
    for (const c of de) {
      // Si su sitio está ocupado (un solape), junto a la otra, hacia el centro de la viga
      let a = c.x;
      for (let k = 0; k < 4; k++) {
        const o = ocupa(a);
        if (!o) break;
        a = o.ancho + (c.x > 0 ? -1 : 1) * ((o.d + b.diametro) / 2 + 1);
      }
      usados.push({ cara: b.cara, x: b.x, ancho: a, d: b.diametro });
      const ps = linea(b.x[0], b.x[1], a, c.prof + (b.cara === "superior" ? caidaEn(b.origen[0]!.clave, (b.x[0] + b.x[1]) / 2) : 0));
      const hacia = b.cara === "superior" ? -1 : 1;
      if (b.patillas[0] > 0) ps.unshift([ps[0]![0], ps[0]![1], ps[0]![2] + hacia * b.patillas[0]]);
      // (el canto que queda desde la barra hasta el recubrimiento de la otra cara)
      const alto = vano.get(b.origen[0]!.clave)?.geometria?.h ?? Infinity;
      const g = vano.get(b.origen[0]!.clave)?.geometria;
      const oc = seccion(b.origen[0]!.clave, zonaDe(b.origen[0]!.ruta))?.cerco?.diametro ?? 8;
      const deViga = indice === undefined || b.cara === "piel" || !g ? undefined : { portico: indice, cara: b.cara, x: b.x, patillas: b.patillas, a, media: g.b / 2 - rec - oc };
      const noCabe = 1000 * Math.max(...b.patillas) > (b.cara === "superior" ? alto - c.prof : c.prof) - rec + 1;
      const u = ps[ps.length - 1]!;
      if (b.patillas[1] > 0) ps.push([u[0], u[1], u[2] + hacia * b.patillas[1]]);
      pone(vigaDe(b.origen), b.diametro, b.papel === "apoyo" || b.papel === "centro" ? "refuerzo" : b.cara === "superior" ? "superior" : "longitudinal", ps, false, noCabe, deViga);
    }
  }

  // ─── Los cercos ───
  for (const c of d.cercos) {
    const o = c.origen[0];
    const g = o ? vano.get(o.clave)?.geometria : undefined;
    if (!o || !g) continue;
    const s = seccion(o.clave, zonaDe(o.ruta));
    const od = c.cercos.diametro;
    const [w, arriba, abajo] = [g.b / 2 - rec - od / 2, rec + od / 2, g.h - rec - od / 2];
    for (let k = 0; k < c.n; k++) {
      const at = c.n > 1 ? c.x[0] + (k * (c.x[1] - c.x[0])) / (c.n - 1) : c.x[0];
      const t = trozo(at);
      const q = enTrozo(t, at);
      const alto = arriba + caidaEn(o.clave, at);
      const u = unitario(t.a, t.b);
      const plano = Math.hypot(t.b[0] - t.a[0], t.b[1] - t.a[1]);
      const inclina = plano > EPS ? (t.b[2] - t.a[2]) / plano : 0;
      const m = Math.hypot(1, inclina);
      // En perpendicular a la viga: al bajar por el canto, se va hacia donde sube
      const en = (a: number, prof: number): V3 => {
        const h = prof / 1000 / m;
        return [q[0] - (u[1] * a) / 1000 + u[0] * inclina * h, q[1] + (u[0] * a) / 1000 + u[1] * inclina * h, q[2] - h];
      };
      const viga = vano.get(o.clave)!.viga;
      // Un gancho (CO2-p), por su eje: de la sección, con la v desde el medio del canto
      if (s?.cerco?.gancho) pone(viga, od, "cercos", s.cerco.gancho.map(([a, v]) => en(a, alto + ((s.cerco!.alto / 2 - v) * (abajo - alto)) / s.cerco!.alto)));
      else pone(viga, od, "cercos", [en(-w, alto), en(w, alto), en(w, abajo), en(-w, abajo)], true);
      for (const a of s?.ramas ?? []) pone(viga, od, "cercos", [en(a, alto), en(a, abajo)]);
    }
  }
  return r;
}

/** Las de las vigas de hormigón del modelo. */
export function barrasVigas(q: Consultas, f: ModeloFisico, armado: ArmadoProyecto | undefined, obra: ObraProyecto | undefined): Barra3D[] {
  const datos = { ...DATOS_ARMADO, ...obra?.armado };
  const cotas = cotasPlantas(f.plantas);
  const vigas = new Map((f.vigas ?? []).map((v) => [v.id, v]));
  const dv = desnivelesVigasFisico(f);
  const inc = inclinacionFisico(f);
  const cota = (id: string, x: number, y: number) => {
    const v = vigas.get(id)!;
    return (cotas[f.plantas.findIndex((p) => p.id === v.planta)] ?? 0) + (dv.get(id) ?? 0) + (inc.hay ? inc.subidaViga(v, x, y) : 0);
  };
  // Los faldones de cada planta, con su plano
  const faldones = inc.hay ? (f.losas ?? []).filter((l) => inc.plano(l.id) && !inc.esRampa(l.id)).map((l) => ({ l, plano: inc.plano(l.id)! })) : [];
  const caida = (id: string, t: TrozoEje, b: number): number => {
    const planta = vigas.get(id)?.planta;
    const m: V3 = [(t.a[0] + t.b[0]) / 2, (t.a[1] + t.b[1]) / 2, (t.a[2] + t.b[2]) / 2];
    const u = unitario(t.a, t.b);
    let r = 0;
    for (const { l, plano } of faldones) {
      const q: Vec2 = [m[0], m[1]];
      if (l.planta !== planta || !(puntoEnPoligono(q, l.contorno as Vec2[]) || l.contorno.some((c, i) => distanciaASegmento(q, l.contorno[(i || l.contorno.length) - 1]!, c) < 0.05))) continue;
      for (const s of [-1, 1]) r = Math.max(r, m[2] - cotaPlano(plano, m[0] - (s * u[1] * b) / 2, m[1] + (s * u[0] * b) / 2));
    }
    return r > 1e-6 ? r : 0;
  };
  return numerarPorticos(q, f, armado, obra?.armado).flatMap((x, i) =>
    !x.armado ? [] : barrasPortico(x, ejePortico(x.portico, (id) => vigas.get(id)?.puntos as Vec2[] | undefined, cota), datos.recubrimiento, "viga", (id) => id, caida, i),
  );
}

/** Las de las vigas de cimentación: entre los ejes de sus dos pilares, con la cara de arriba en la de sus zapatas. */
export function barrasVigasCimentacion(f: ModeloFisico, armado: ArmadoProyecto | undefined, obra: ObraProyecto | undefined): Barra3D[] {
  const cotas = cotasPlantas(f.plantas);
  const rec = { ...DATOS_ARMADO, ...obra?.armado }.recubrimientoZapatas;
  return vigasCimentacionPlano(f, armado, obra).vigas.flatMap((x) => {
    const id = x.portico.vigas[0]!.id;
    const v = armado!.vigasCimentacion![id]!;
    const [a, b] = [geometriaZapata(f, v.de), geometriaZapata(f, v.a)];
    const z = cotas[f.plantas.findIndex((p) => p.id === x.planta)] ?? 0;
    if (!a || !b) return [];
    const L = Math.hypot(b.punto[0] - a.punto[0], b.punto[1] - a.punto[1]);
    return barrasPortico(x, [{ x0: 0, x1: L, a: [a.punto[0], a.punto[1], z], b: [b.punto[0], b.punto[1], z], viga: id }], rec, "zapata", (y) => idVigaCimentacion(y));
  });
}
