/**
 * Fase LI7 (`docs/fem3d/losas-inclinadas.md` §17): las vigas que van con una rampa (un graderío).
 *
 * Una viga de la planta de una rampa (LI2) dibujada dentro de ella sigue su plano: va en la capa de la
 * rampa, no en la de la planta. Aquí está la regla que decide qué tramo es de qué rampa y dónde va el
 * nudo de un pilar que la rampa cruza; la topología, las losas y las piezas la usan.
 */
import type { Diagnosticos } from "../motor/diagnosticos.ts";
import type { Pilar, Vec2, Viga } from "./fisico.ts";
import { huellaPilar, poligonoDeHuella, type Huella } from "./geometria2d.ts";
import { cotaPlano, TOL_PLANOS, TRAMO_MINIMO_PILAR, type PlanoLosa } from "./inclinacion.ts";
import { distanciaABorde, puntoEnPoligono, puntoEnRegion, type Region } from "./poligonos.ts";
import type { Contexto } from "./validar.ts";
import { ejeTramo, seccionTramo, type NudoT, type TramoViga } from "./topologia.ts";

const aRegion = (q: Vec2, r: Region): number => (puntoEnRegion(q, r) ? 0 : Math.min(distanciaABorde(q, r.contorno), ...r.huecos.map((h) => distanciaABorde(q, h))));
const alBorde = (q: Vec2, r: Region): number => Math.min(distanciaABorde(q, r.contorno), ...r.huecos.map((h) => distanciaABorde(q, h)));

/** Puntos de muestra de un tramo, de A a B. */
const MUESTRAS = 8;

/** Una rampa, para decidir qué vigas van con ella. */
export interface RampaGeo {
  /** Su índice en la lista de losas. */
  ref: number;
  region: Region;
  plano: PlanoLosa;
  /** Las cotas de su planta y de la de debajo. */
  zk: number;
  zd: number;
}

/**
 * La rampa con la que va el tramo A–B de una viga de la planta de las rampas dadas (`rampa`), o que
 * cruza por su borde sin un punto en él (`cruza`).
 * - Dentro de la rampa, va con ella.
 * - Sobre el lado alto o el bajo (los que están en la cota de una planta), es de la planta.
 * - Sobre un lado lateral: de la planta si al otro lado hay un forjado suyo (`enForjado`: el zuncho del
 *   hueco); si no, de la rampa (su viga de borde).
 * - `nivel` lleva la contraria: "planta" la deja a nivel; "rampa" la lleva con la rampa en la que está
 *   o que bordea.
 * La usan el compilador y el dibujo del modelo físico: lo dibujado va donde se calcula.
 */
export function rampaDeSegmento(nivel: Viga["nivel"], A: Vec2, B: Vec2, rampas: readonly RampaGeo[], enForjado: (q: Vec2) => boolean, epsGeom: number, epsSnap: number): { rampa?: number; cruza?: number } {
  if (nivel === "planta") return {};
  const pts: Vec2[] = [];
  for (let i = 0; i <= MUESTRAS; i++) pts.push(i === 0 ? A : i === MUESTRAS ? B : [A[0] + ((B[0] - A[0]) * i) / MUESTRAS, A[1] + ((B[1] - A[1]) * i) / MUESTRAS]);
  for (const r of rampas) {
    const d = pts.map((q) => aRegion(q, r.region));
    const interior = pts.some((q, i) => d[i] === 0 && alBorde(q, r.region) > epsSnap);
    const fuera = d.some((x) => x > epsSnap);
    if (interior && fuera) return { cruza: r.ref };
    if (fuera) continue;
    if (interior) return { rampa: r.ref };
    // Sobre el borde: en la cota de una de las dos plantas (una costura), de la planta
    const [za, zb] = [cotaPlano(r.plano, A[0], A[1]), cotaPlano(r.plano, B[0], B[1])];
    if ([r.zk, r.zd].some((z) => Math.abs(za - z) <= TOL_PLANOS && Math.abs(zb - z) <= TOL_PLANOS)) continue;
    if (nivel === "rampa") return { rampa: r.ref };
    // Un lado lateral: ¿hay un forjado de la planta al otro lado?
    const M: Vec2 = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (!(L > 0)) continue;
    const n: Vec2 = [-(B[1] - A[1]) / L, (B[0] - A[0]) / L];
    const delta = 2 * epsSnap;
    const alLado = ([1, -1] as const).map((s): Vec2 => [M[0] + s * delta * n[0], M[1] + s * delta * n[1]]).filter((q) => aRegion(q, r.region) > epsGeom);
    if (!alLado.some(enForjado)) return { rampa: r.ref };
  }
  return {};
}

/**
 * La rampa (su índice en `ctx.losas`) con la que va el tramo A–B de una viga de la planta k, o
 * `undefined` si es de la planta (`rampaDeSegmento`). Un tramo que cruza el borde de la rampa sin un
 * vértice en él, o una viga con nivel: "rampa" fuera de toda rampa, es un error.
 */
export function rampaDeTramo(ctx: Contexto, k: number, v: Viga, A: Vec2, B: Vec2, diag: Diagnosticos): number | undefined {
  if (v.nivel === "planta") return undefined;
  const idPlanta = ctx.plantas[k]!.id;
  const { epsGeom, epsSnap } = ctx.op;
  const rampas: RampaGeo[] = ctx.losas.flatMap((lc, li) => (lc.rampa && lc.losa.planta === idPlanta ? [{ ref: li, region: lc.region, plano: lc.plano!, zk: ctx.cotas[k]!, zd: ctx.cotas[k + 1]! }] : []));
  const enForjado = (q: Vec2) =>
    ctx.losas.some((l) => !l.rampa && l.losa.planta === idPlanta && aRegion(q, l.region) <= epsGeom) || ctx.panos.some((p) => p.pano.planta === idPlanta && puntoEnPoligono(q, p.pano.contorno));
  const r = rampaDeSegmento(v.nivel, A, B, rampas, enForjado, epsGeom, epsSnap);
  const en = `entre (${A[0].toFixed(2)}; ${A[1].toFixed(2)}) y (${B[0].toFixed(2)}; ${B[1].toFixed(2)})`;
  if (r.cruza !== undefined)
    diag.error(
      "viga/cruza-borde-rampa",
      `La viga ${v.id} cruza el borde de la rampa ${ctx.losas[r.cruza]!.losa.id} ${en} sin un punto en él: no se sabe qué parte va con la rampa. Ponga un punto de la viga donde cruza el borde, o deje la viga a nivel de planta con nivel: "planta".`,
      [v.id, ctx.losas[r.cruza]!.losa.id],
    );
  else if (r.rampa === undefined && v.nivel === "rampa")
    diag.error("viga/nivel-sin-rampa", `La viga ${v.id} tiene nivel: "rampa" y su tramo ${en} no cae en ninguna rampa de la planta ${idPlanta} ni en su borde.`, [v.id]);
  return r.rampa;
}

/** Lo que hace falta de la topología para colocar el nudo de un pilar en una rampa. */
export interface TopoRampa {
  nudos: NudoT[];
  nudoPilar: Map<string, number>;
  tramos: TramoViga[];
  partidos: Map<string, { nudo: number; z: number; t: number }[]>;
  /** El nudo de cada pilar en cada rampa que cruza (`${li}|${pilar}`), ya decidido; -1 si no tiene. */
  pilaresRampa: Map<string, number>;
}

/**
 * Lo que ocupa por debajo de su cota el nudo n de la planta k con lo que es de la planta: el mayor canto
 * de sus vigas (las que no van con una rampa) y el espesor de sus losas horizontales en ese punto.
 */
function ocupaPlanta(ctx: Contexto, topo: TopoRampa, n: number, k: number): number {
  const nd = topo.nudos[n]!;
  const idPlanta = ctx.plantas[k]!.id;
  let o = 0;
  for (const tv of topo.tramos) {
    if (tv.k !== k || tv.rampa !== undefined) continue;
    if (tv.ini === n || tv.fin === n || tv.partes.includes(n)) o = Math.max(o, ctx.secciones.get(tv.viga.seccion)!.canto);
  }
  const pts: Vec2[] = [[nd.x, nd.y], ...((nd.pilar && poligonoDeHuella(nd.pilar.huella)) || [])];
  for (const l of ctx.losas) if (!l.rampa && !l.plano && l.losa.planta === idPlanta && pts.some((q) => aRegion(q, l.region) <= ctx.op.epsGeom)) o = Math.max(o, l.material.t);
  return o;
}

/**
 * LI9: al nudo n (la cabeza del pilar `pil` en la planta de la rampa li) no le llega nada más que el
 * pilar y las vigas de esa rampa: ni otro pilar, ni una viga a nivel o un forjado de la planta
 * (`ocupa`), ni una barra, ni un apoyo.
 */
function cabezaSola(topo: TopoRampa, n: number, pil: Pilar, li: number, ocupa: number): boolean {
  const nd = topo.nudos[n]!;
  if (ocupa > 0 || !nd.pilar || nd.pilar.pilares.length !== 1 || nd.rampa !== undefined || nd.z !== undefined) return false;
  for (const id of nd.fisicos) {
    if (id === pil.id) continue;
    const ts = topo.tramos.filter((tv) => tv.viga.id === id && (tv.ini === n || tv.fin === n || tv.partes.includes(n)));
    if (!ts.length || ts.some((tv) => tv.rampa !== li)) return false;
  }
  return true;
}

/**
 * LI2: dónde va la huella de un pilar en una rampa que lo toca, y las vigas de la rampa que llegan a él.
 * - Si el plano, en su eje, queda dentro de lo que ocupa el nudo de una de las dos plantas (el espesor
 *   de la rampa; arriba, también el canto de las vigas y el espesor de la losa de la planta más el
 *   tramo libre mínimo de un pilar), va a ese nudo.
 * - Si no, el tramo se parte en un nudo intermedio a la cota del plano (`topo.partidos`).
 * `toca`: la huella del pilar toca la rampa. `nudo`: -1 si el pilar no tiene dónde unirse a ella.
 * `forzar`: aunque no la toque (le llega una viga de la rampa, unida por tolerancia).
 */
export function pilarEnRampa(ctx: Contexto, topo: TopoRampa, li: number, pil: Pilar, forzar = false): { toca: boolean; nudo: number; poli: Vec2[] | null; huella: Huella } | null {
  const lc = ctx.losas[li]!;
  const k = ctx.planta.get(lc.losa.planta)!;
  const [kb, kh] = [ctx.planta.get(pil.desde)!, ctx.planta.get(pil.hasta)!];
  // El tramo que cruza la rampa (cabeza en k); si no lo tiene, el que acaba en la planta de abajo o arranca en la de arriba
  const cruza = kh <= k && kb >= k + 1;
  const kt = cruza ? k : kh === k + 1 ? k + 1 : kb === k ? k - 1 : -1;
  if (kt < 0) return null;
  const [x, y] = ejeTramo(ctx, pil, kt);
  const forma = ctx.secciones.get(seccionTramo(ctx, pil, kt))!.huella;
  const huella = huellaPilar(x, y, pil.giro ?? 0, forma);
  const poli = poligonoDeHuella(huella);
  const toca = !!poli && [[x, y] as Vec2, ...poli].some((q) => aRegion(q, lc.region) <= ctx.op.epsGeom);
  const clave = `${li}|${pil.id}`;
  const ya = topo.pilaresRampa.get(clave);
  if (ya !== undefined) return { toca, nudo: ya, poli, huella };
  // Sin tocarla, sólo si una viga de la rampa llega al pilar (`forzar`)
  if (!toca && !forzar) return { toca, nudo: -1, poli, huella };
  const t = lc.material.t;
  const zr = cotaPlano(lc.plano!, x, y);
  const [zk, zd] = [ctx.cotas[k]!, ctx.cotas[k + 1]!];
  const en = (kk: number) => topo.nudoPilar.get(`${pil.id}@${kk}`);
  let nudo: number | undefined;
  const nk = en(k);
  // Lo de la planta en el nudo de arriba: si tiene más canto que la rampa, el trozo de pilar entre los dos no existe
  const ocupa = nk === undefined ? 0 : ocupaPlanta(ctx, topo, nk, k);
  // LI8: las vigas de la rampa que llegan al pilar (todavía en su nudo de la planta): bajo el plano, el
  // pilar es rígido en su canto, y el trozo de debajo tampoco puede quedar sin tramo libre
  const cantoRampa = nk === undefined ? 0 : Math.max(0, ...topo.tramos.filter((tv) => tv.rampa === li && (tv.ini === nk || tv.fin === nk || tv.partes.includes(nk))).map((tv) => ctx.secciones.get(tv.viga.seccion)!.canto));
  if (zr >= zk - (ocupa > 0 ? Math.max(t, ocupa + TRAMO_MINIMO_PILAR) : t)) nudo = nk;
  else if (zr <= zd + Math.max(t, cantoRampa) + TRAMO_MINIMO_PILAR) nudo = en(k + 1);
  else if (cruza && kh === k && nk !== undefined && en(k + 1) !== undefined && pil.nivelCabeza !== "planta" && (pil.nivelCabeza === "rampa" || cabezaSola(topo, nk, pil, li, ocupa))) {
    // LI9: el pilar acaba en esta planta y nada más le llega a su cota: acaba en la rampa. Su nudo de
    // cabeza es el de la rampa, a la cota del plano (como el nudo en que la rampa parte un pilar)
    const nd = topo.nudos[nk]!;
    nd.z = zr;
    nd.rampa = li;
    nudo = nk;
  } else if (cruza && nk !== undefined && en(k + 1) !== undefined) {
    topo.nudos.push({ k, x, y, z: zr, fisicos: new Set([pil.id]), pilar: { nudo: topo.nudos.length, huella, pilares: [pil.id] }, rampa: li });
    nudo = topo.nudos.length - 1;
    const cl = `${pil.id}@${k}`;
    const v = topo.partidos.get(cl) ?? [];
    v.push({ nudo, z: zr, t });
    v.sort((a, b) => a.z - b.z);
    topo.partidos.set(cl, v);
  }
  topo.pilaresRampa.set(clave, nudo ?? -1);
  return { toca, nudo: nudo ?? -1, poli, huella };
}
