/**
 * El armado de la cimentación en el espacio: las parrillas de las zapatas aisladas, combinadas y comunes
 * (`zapatasPlano`), y las de las corridas de los muros. Puro.
 *
 * Abajo, primero las de x (en una corrida, las transversales) y encima las otras; arriba, al revés. Los
 * encepados y la armadura de punzonamiento, sin dibujar.
 */
import type { ArmadoProyecto } from "../../agente/armaduraBase.ts";
import type { ObraProyecto } from "../../agente/obra.ts";
import { cotasPlantas } from "../../compilador/cotas.ts";
import type { ModeloFisico, Vec2 } from "../../compilador/fisico.ts";
import { DATOS_ARMADO } from "../../comprobaciones/armado.ts";
import { despieceCorrida, geometriaCorrida, repartir, sigueCorrida } from "../../comprobaciones/despieceMuros.ts";
import { idCombinada } from "../../editor/combinadas.ts";
import { idZapata } from "../../editor/zapatas.ts";
import { idZapataCorrida } from "../../editor/zapatasCorridas.ts";
import { zapatasPlano } from "../../planos/zapatas.ts";
import { datosDespieceCorrida } from "../datosDespiece.ts";
import { unitario, type Barra3D, type V3 } from "./espacio.ts";

export function barrasCimentacion(f: ModeloFisico, armado: ArmadoProyecto | undefined, obra: ObraProyecto | undefined): Barra3D[] {
  const r: Barra3D[] = [];
  const cotas = cotasPlantas(f.plantas);
  const cotaDe = (planta: string | undefined) => cotas[f.plantas.findIndex((p) => p.id === planta)] ?? 0;
  const rec = { ...DATOS_ARMADO, ...obra?.armado }.recubrimientoZapatas / 1000;
  const arranque = (pilar: string | undefined) => f.pilares?.find((p) => p.id === pilar)?.desde;

  // ─── Aisladas, combinadas y comunes de un muro ───
  for (const z of zapatasPlano(f, armado, obra, new Map()).zapatas) {
    const id = z.ids[0]!;
    const [pieza, planta] = z.que === "Zapata" ? [idZapata(id), arranque(id)] : z.que === "Zapata combinada" ? [idCombinada(id), arranque(armado!.zapatasCombinadas![id]!.pilares[0])] : [idZapataCorrida(id), f.muros!.find((w) => w.id === id)!.desde];
    const z1 = cotaDe(planta);
    const [c, s] = [Math.cos((z.giro * Math.PI) / 180), Math.sin((z.giro * Math.PI) / 180)];
    const en = (u: number, v: number, h: number): V3 => [z.origen[0] + u * c - v * s, z.origen[1] + u * s + v * c, h];
    const puntos = z.encima.flatMap((e) => e.anillos.flat());
    const vuelos = (i: 0 | 1, largo: number): [number, number] => [Math.min(...puntos.map((q) => q[i])), largo - Math.max(...puntos.map((q) => q[i]))];
    // En la capa de fuera, las de x; en una medianera con el lindero según y, las de y, como se comprueba (y el croquis)
    const suya = z.que === "Zapata" ? armado?.zapatas?.[id]?.linderos : undefined;
    const fuera = suya?.length === 1 && suya[0]![1] === "y" ? "y" : "x";
    for (const cara of ["inferior", "superior"] as const)
      for (const dir of ["x", "y"] as const) {
        const suyas = z.barras.filter((b) => b.cara === cara && b.dir === dir);
        if (!suyas.length) continue;
        const o = suyas[0]!.p.diametro;
        const otra = z.barras.find((b) => b.cara === cara && b.dir !== dir)?.p.diametro ?? 0;
        const [largo, ancho] = dir === "x" ? [z.x, z.y] : [z.y, z.x];
        const capa = rec + o / 2000 + (dir !== fuera ? otra / 1000 : 0);
        const h = cara === "inferior" ? z1 - z.h + capa : z1 - capa;
        const filas = repartir(rec, ancho - rec, suyas[0]!.separacion / 1000);
        // Las piezas de una barra larga, una detrás de otra con su solape
        const n = Math.max(1, Math.round(suyas.reduce((t, b) => t + b.p.n, 0) / filas.length));
        const rectos = suyas.flatMap((b) => Array.from({ length: Math.max(1, Math.round(b.p.n / filas.length)) }, () => Math.max(...b.p.forma.tramos)));
        const solape = n > 1 ? (rectos.reduce((t, x) => t + x, 0) - (largo - 2 * rec)) / (n - 1) : 0;
        const patas = suyas.flatMap((b) => (b.p.forma.tramos.length > 1 ? b.p.forma.tramos.filter((x) => x < Math.max(...b.p.forma.tramos) - 1e-9) : []));
        const [v0, v1] = vuelos(dir === "x" ? 0 : 1, largo);
        const [mayor, menor] = [Math.max(0, ...patas), patas.length > 1 ? Math.min(...patas) : 0];
        const [p0, p1] = v0 <= v1 ? [mayor, menor] : [menor, mayor];
        const sube = cara === "inferior" ? 1 : -1;
        for (const w of filas) {
          let x = rec;
          rectos.forEach((l, i) => {
            const [a, b] = [x, i === rectos.length - 1 ? largo - rec : x + l];
            const lado = w + (i % 2 ? o / 1000 + 0.002 : 0);
            const q = (u: number, dz = 0) => (dir === "x" ? en(u, lado, h + dz) : en(lado, u, h + dz));
            const ps: V3[] = [q(a), q(b)];
            if (i === 0 && p0 > 0) ps.unshift(q(a, sube * p0));
            if (i === rectos.length - 1 && p1 > 0) ps.push(q(b, sube * p1));
            r.push({ p: ps, d: o, grupo: cara === "superior" ? "superior" : "longitudinal", pieza, tipo: "zapata", planta: planta! });
            x += l - solape;
          });
        }
      }
  }

  // ─── Las corridas de los muros, tramo a tramo ───
  for (const w of f.muros ?? []) {
    const z = armado?.zapatasCorridas?.[w.id];
    if (!z || z.comun || z.h === undefined || !z.inferior) continue;
    const des = datosDespieceCorrida(f, w.id, armado!.zapatasCorridas, obra?.armado, z.material ?? obra?.materiales?.zapatas);
    if (!des) continue;
    const g = geometriaCorrida(des.base, z);
    const d = despieceCorrida(g, z, des.datos);
    const m = g.tramos.length;
    const z1 = cotaDe(w.desde);
    const base = z1 - z.h;
    const [tr, lg, sup] = [z.inferior.transversal, z.inferior.longitudinal, z.superior];
    const pone = (o: number, grupo: Barra3D["grupo"], ps: V3[]) => r.push({ p: ps, d: o, grupo, pieza: idZapataCorrida(w.id), tipo: "zapata", planta: w.desde });
    const ps = w.puntos.filter((p, i) => i === 0 || Math.hypot(p[0] - w.puntos[i - 1]![0], p[1] - w.puntos[i - 1]![1]) > 1e-9) as Vec2[];
    g.tramos.forEach((x, i) => {
      const [A, B] = [ps[i], ps[i + 1] ?? ps[0]];
      if (!A || !B) return;
      const u = unitario(A, B);
      /** La estación, a `e` del eje (+ a la izquierda) y a su altura. */
      const en = (s: number, e: number, h: number): V3 => [A[0] + u[0] * s - u[1] * e, A[1] + u[1] * s + u[0] * e, h];
      const [antes, despues] = sigueCorrida(g, i);
      const [libre0, libre1] = [antes === null, despues === null];
      const [a0, a1] = [libre0 ? rec : rec - antes!, libre1 ? x.largo - rec : x.largo + despues! - rec];
      const [izq, der] = [w.espesor / 2 + x.vi, -(w.espesor / 2 + x.vd)];
      if (tr && tr.diametro > 0 && tr.separacion > 0) {
        const p = d.posiciones.filter((y) => y.papel === "transversal").find((y) => m === 1 || y.que.includes(`tramo ${i + 1} `));
        const recto = Math.max(...(p?.forma.tramos ?? [0]));
        const patas = (p?.forma.tramos ?? []).filter((y) => y < recto - 1e-9);
        const [mayor, menor] = [Math.max(0, ...patas), patas.length > 1 ? Math.min(...patas) : 0];
        const [pi, pd] = x.vi <= x.vd ? [mayor, menor] : [menor, mayor];
        const h = base + rec + tr.diametro / 2000;
        for (const s of repartir(libre0 ? rec : 0, x.largo - (libre1 ? rec : 0), tr.separacion / 1000)) {
          const l: V3[] = [en(s, izq - rec, h), en(s, der + rec, h)];
          if (pi > 0) l.unshift(en(s, izq - rec, h + pi));
          if (pd > 0) l.push(en(s, der + rec, h + pd));
          pone(tr.diametro, "longitudinal", l);
        }
      }
      for (const [b, grupo, h] of [
        [lg, "longitudinal", base + rec + (tr?.diametro ?? 0) / 1000 + (lg?.diametro ?? 0) / 2000],
        [sup, "superior", z1 - rec - (sup?.diametro ?? 0) / 2000],
      ] as const)
        if (b && b.diametro > 0 && b.separacion > 0) for (const e of repartir(der + rec, izq - rec, b.separacion / 1000)) pone(b.diametro, grupo, [en(a0, e, h), en(a1, e, h)]);
    });
  }
  return r;
}
