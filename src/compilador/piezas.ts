/**
 * Paso 3 del compilador: de la topología a las barras, apoyos y diafragmas del modelo analítico.
 *
 * Nudos de dimensión finita (C1-a, C1-b): el nudo de un pilar es su eje. Una viga que llega o pasa
 * por él tiene su tramo flexible sobre su propia recta, desde la proyección del eje del pilar más
 * `factorZonaRigida` veces lo que su recta recorre dentro de la huella; el offset (del nudo al
 * extremo del tramo flexible) lleva a la vez la zona rígida y la excentricidad. El tramo de un
 * pilar es rígido en su cabeza en lo que el nudo físico ocupa por debajo del plano del forjado
 * (ZR1) y en su base en lo que ocupa por encima, las dos por `factorZonaRigidaPilares`. Con el plano
 * en la cara superior del forjado (RV-b, como CYPECAD), todo el canto de la losa o de la viga más
 * alta en la cabeza, y nada en la base. Con el plano medio, medio canto de la losa o de una viga con
 * el eje en el plano (el canto entero de una viga con la cara superior en él) en la cabeza y, con
 * `zonaRigidaBase` (LV-d), también en la base sobre un forjado.
 *
 * Con losas (C2): los apoyos lineales y los puntuales que caen en una losa van a sus nudos de la
 * malla, y el diafragma rígido de una planta con losas abarca los nudos sobre ellas (C2-f).
 *
 * Viguetas (C4): una barra entre cada dos apoyos seguidos, con su torsión liberada en el primero
 * si los dos son apoyos (C4-c, E2-3) y con la zona rígida de C1-a en las huellas de pilar. En una
 * planta con paños, el diafragma rígido abarca además los nudos sobre ellos (C4-g).
 *
 * Barras entre dos niveles (fase BN, `docs/fem3d/barras.md`): una barra del motor del punto dibujado
 * de su inicio al de su fin; el hueco hasta el nudo de cada extremo es un offset rígido. Si un extremo
 * va al nudo de un pilar de hormigón con huella, es rígido además lo que su eje recorre dentro del
 * prisma vertical de esa huella, hasta la cara (CB-f, entero); en acero o en un material general,
 * nada.
 *
 * Cada pieza se describe además como una o varias «rectas» (el eje analítico, P(σ) = O + σ·e)
 * partidas en trozos: tramos flexibles de barras y zonas rígidas o tramos fuera de la cadena, que
 * van a un nudo. Las cargas se reparten sobre esos trozos (`cargas.ts`).
 */
import type { SeccionBarra } from "../elementos/barra.ts";
import { Diagnosticos } from "../motor/diagnosticos.ts";
import type { Seis, Vec3 } from "../motor/modelo.ts";
import type { Liberacion, Pilar } from "./fisico.ts";
import type { Losas } from "./losas.ts";
import type { SeccionCompilada } from "./secciones.ts";
import { cuerdaHuella, huellaPilar, proyectar } from "./geometria2d.ts";
import { cotaPlano } from "./inclinacion.ts";
import { MARGEN_SNAP, cotaNudo, cuerdaEnTramo, distanciaARegion, ejeTramo, seccionTramo, type Topologia, type TramoViga } from "./topologia.ts";
import type { PanosU } from "./unidireccional.ts";
import { DESVIO_VERTICAL_BARRA, ejesBarra } from "./barras.ts";
import { articular } from "./nudosBarras.ts";
import { idExtremo, type Contexto } from "./validar.ts";

/** Trozo de una recta: [desde, hasta] en σ, que va a un nudo o al tramo flexible de una barra. */
export type Trozo = { desde: number; hasta: number; nudo: number } | { desde: number; hasta: number; barra: number; ip: number };

export interface Recta {
  pieza: string;
  tipo: "viga" | "pilar" | "vigueta" | "barra";
  /** Eje analítico: P(σ) = O + σ·e (globales). */
  O: Vec3;
  e: Vec3;
  /** Estación de σ = 0 en la pieza, y longitud cargable de la recta ([0, len] en σ). */
  s0: number;
  len: number;
  /** Ejes locales de la pieza (para las cargas "local"). */
  ex: Vec3;
  ey: Vec3;
  ez: Vec3;
  /** Trozos en orden; el primero empieza en −∞ y el último acaba en +∞. */
  trozos: Trozo[];
  /** El tramo de viga del que sale (sólo vigas). */
  tramo?: TramoViga;
  /** Fase LI: en la recta de una barra ya inclinada (`inclinarRecta`), lo que sube cada nudo de la topología. */
  sube?: Float64Array;
}

export interface BarraP {
  id: string;
  pieza: string;
  tipo: "viga" | "pilar" | "vigueta" | "barra";
  /** Tramo de la polilínea (vigas) o planta de la cabeza (pilares). */
  tramo: number;
  i: number;
  j: number;
  /** Extremos del tramo flexible, globales. */
  ip: Vec3;
  jp: Vec3;
  seccion: SeccionBarra;
  /** Tipo de material de la sección (para los modificadores por material). */
  material: SeccionCompilada["material"];
  vz: Vec3;
  liberaciones?: { i?: Seis<boolean>; j?: Seis<boolean> };
  /** Coeficientes de empotramiento de los extremos (CY2); ausentes, 1. */
  empotramiento?: { i?: number; j?: number };
  /** Estaciones de i, i', j' y j a lo largo de la pieza. */
  s: [number, number, number, number];
  /** Barra auxiliar de C3-e: prolonga la viga dentro de un muro; no es un tramo de la pieza. */
  auxiliar?: true;
  /** Fase ZT2: un trozo de la zapata corrida de un muro, a lo largo de su base (`pieza`, el muro); también es auxiliar. */
  zapata?: true;
  /** Fase LI7: la rampa con la que va la viga (su índice en `ctx.losas`): sus extremos bajan a su plano. */
  rampa?: number;
  /** Fase LI8: el trozo de un tramo de pilar sujeto a media altura (`BarraMapeada.trozo`). */
  trozo?: number;
}

export interface Piezas {
  barras: BarraP[];
  rectas: Recta[];
  /** Recta de cada pieza (un pilar: una; una viga: una por tramo). */
  rectasDe: Map<string, Recta[]>;
  /** Fase LI8: la cota en que un pilar cambia de sección en una rampa, por `${pilar}@${k}` (k, la planta en la que cambiaría). */
  cambiosPilar: Map<string, number>;
  /** Fase LI9: la cota de la cabeza de un pilar que acaba en la rampa de su planta. */
  cabezasRampa: Map<string, number>;
  /** Apoyos por nudo provisional. */
  apoyos: Map<number, boolean[]>;
  /** Diafragmas: planta y nudos provisionales. */
  diafragmas: { k: number; nudos: number[] }[];
}

const libera = (l?: Liberacion): Seis<boolean> | undefined => (l && l.some(Boolean) ? l : undefined);

export function construirPiezas(ctx: Contexto, topo: Topologia, losas: Losas, diag: Diagnosticos, panos: PanosU | null = null): Piezas {
  const { epsGeom, factorZonaRigida: f } = ctx.op;
  const barras: BarraP[] = [];
  const rectas: Recta[] = [];
  const rectasDe = new Map<string, Recta[]>();
  // Espesor de la losa en la huella de cada nudo de pilar (C2-e: cuenta en el nudo)
  const espesorHuella = new Map(losas.huellas.map((h) => [h.maestro, h.espesor] as const));
  const fp = ctx.op.factorZonaRigidaPilares;
  const cantoViga = (v: string) => ctx.secciones.get(ctx.vigaDe.get(v)!.seccion)!.canto;
  /**
   * ZR1: lo que el nudo físico de un pilar ocupa por debajo del plano del forjado (`bajo`, la cabeza
   * del tramo de debajo) o por encima (la base del de encima). RV-b, con el plano en la cara superior
   * del forjado: todo el espesor de la losa de su huella y todo el canto de las vigas por debajo, y
   * nada por encima. Con el plano medio: medio espesor de la losa y medio canto de las vigas con el eje
   * en el plano; una viga con la cara superior en el plano cuelga entera por debajo (su canto, y nada
   * por encima).
   */
  const superior = ctx.op.planoForjado === "superior";
  /**
   * Fase DN: con algún forjado con desnivel, cada pieza ocupa lo de su sitio real (`desniveles.ts`):
   * una losa, lo de su huella (`HuellaL.bajo`, `encima`); una viga, con su cara superior en el
   * desnivel del forjado más alto que la toca (DN-e), h − arriba por debajo y arriba por encima. El
   * nudo ocupa lo más bajo y lo más alto de todo ello (lo de encima puede ser negativo: todo está más
   * bajo que el plano, y la base del tramo de encima arranca por debajo del nudo). Sin desniveles, el
   * cálculo de antes, con los mismos bits.
   */
  const conDesnivel = ctx.losas.some((l) => (l.losa.desnivel ?? 0) !== 0) || ctx.panos.some((p) => (p.pano.desnivel ?? 0) !== 0) || ctx.vigas.some((v) => v.posicion === "peraltada") || ctx.vigasBajo.size > 0;
  const ocupaHuella = new Map(losas.huellas.map((h) => [h.maestro, [h.bajo, h.encima]] as const));
  /**
   * La cara superior de una viga peraltada sobre el plano de los nudos: su desnivel con el plano en la
   * cara superior del forjado; con el medio, medio canto del forjado más (h − dv, lo que tiene de él).
   */
  const arribaPeraltada = (v: string): number => {
    const dv = ctx.desnivelViga.get(v) ?? 0;
    return superior ? dv : (cantoViga(v) + dv) / 2;
  };
  const dvBajo = (v: string): number => (ctx.desnivelViga.get(v) ?? 0) * (superior ? 1 : 0.5);
  const ocupaViga = (v: string): [number, number] => {
    const h = cantoViga(v);
    if (ctx.vigaDe.get(v)!.posicion === "peraltada") return [h - arribaPeraltada(v), arribaPeraltada(v)];
    // Bajo el forjado: su cara superior, el canto del forjado por debajo del plano (la mitad, con el plano medio)
    if (ctx.vigasBajo.has(v)) return [h - dvBajo(v), dvBajo(v)];
    const arriba = (ctx.desnivelViga.get(v) ?? 0) + (!superior && ctx.vigaDe.get(v)!.insercion !== "superior" ? h / 2 : 0);
    return [h - arriba, arriba];
  };
  const junta = conDesnivel
    ? (n: number, vigas: ReadonlySet<string>, bajo: boolean) => {
        const g = bajo ? 0 : 1;
        let max = -Infinity;
        const o = ocupaHuella.get(n);
        if (o && o[g] > max) max = o[g];
        for (const v of vigas) max = Math.max(max, ocupaViga(v)[g]);
        return max === -Infinity ? 0 : max;
      }
    : superior
      ? (n: number, vigas: ReadonlySet<string>, bajo: boolean) => (bajo ? Math.max(espesorHuella.get(n) ?? 0, ...[...vigas].map(cantoViga)) : 0)
      : (n: number, vigas: ReadonlySet<string>, bajo: boolean) =>
          Math.max(
            (espesorHuella.get(n) ?? 0) / 2,
            ...[...vigas].map((v) => {
              const canto = cantoViga(v);
              return ctx.vigaDe.get(v)!.insercion === "superior" ? (bajo ? canto : 0) : canto / 2;
            }),
          );

  // LI7: lo que ocupan por debajo de la cota de cada nudo las vigas de rampa que le llegan (su cara
  // superior está en el plano de la rampa, que puede quedar por debajo del nudo de la planta)
  const bajoRampa = new Map<number, number>();
  for (const tv of topo.tramos) {
    if (tv.rampa === undefined) continue;
    const plano = ctx.losas[tv.rampa]!.plano!;
    for (const { nudo } of tv.cadena) {
      const nd = topo.nudos[nudo]!;
      if (nd.rampa !== undefined && nd.z === undefined) continue;
      const o = cotaNudo(ctx, nd) - cotaPlano(plano, nd.x, nd.y) + cantoViga(tv.viga.id);
      if (o > (bajoRampa.get(nudo) ?? -Infinity)) bajoRampa.set(nudo, o);
    }
  }
  const cambiosPilar = new Map<string, number>();
  const cabezasRampa = new Map<string, number>();
  // LI8: los nudos a los que llega algo más que su pilar (una viga, la huella de una losa, una barra, un apoyo)
  const atados = new Set<number>([...topo.vigasEn.keys(), ...bajoRampa.keys(), ...topo.extremoEn.values(), ...topo.apoyoEn.values(), ...losas.extremos.values(), ...losas.apoyosPuntuales.values()]);
  for (const [n, e] of espesorHuella) if (e > 0) atados.add(n);
  // Pilares: una recta por pilar, de su base a su cabeza; un tramo por planta
  for (const p of ctx.pilares) {
    const kb = ctx.planta.get(p.desde)!;
    const kh = ctx.planta.get(p.hasta)!;
    const zb = ctx.cotas[kb]!;
    const rad = ((p.giro ?? 0) * Math.PI) / 180;
    const g = (((p.giro ?? 0) % 360) + 360) % 360;
    const [c, s] = g % 90 === 0 ? ([[1, 0], [0, 1], [-1, 0], [0, -1]][g / 90]! as [number, number]) : [Math.cos(rad), Math.sin(rad)];
    const ez: Vec3 = [c, s, 0];
    // PF: una recta por cada serie de tramos seguidos con el mismo eje, desde la cota z0 (sin punto
    // fijo, una sola desde la base). Sus σ van desde z0; las estaciones de la pieza, desde la base
    const nuevaRecta = (x: number, y: number, z0: number): Recta => ({ pieza: p.id, tipo: "pilar", O: [x, y, z0], e: [0, 0, 1], s0: z0 - zb, len: ctx.cotas[kh]! - z0, ex: [0, 0, 1], ey: [s, -c, 0], ez, trozos: [] });
    const lista: Recta[] = [];
    let recta = nuevaRecta(...ejeTramo(ctx, p, kb - 1), zb);
    const nudoEn = (k: number) => topo.nudoPilar.get(`${p.id}@${k}`);
    if (nudoEn(kb) === undefined || nudoEn(kh) === undefined) continue; // pilar solapado: ya hay un error
    let sigmaAnt = -Infinity;
    // CY2: la cabeza del último tramo, salvo que otro pilar arranque en ella (sigue el pilar)
    const [xh, yh] = ejeTramo(ctx, p, kh);
    const continua = ctx.pilares.some((q) => {
      if (q === p || q.desde !== p.hasta) return false;
      const [xq, yq] = ejeTramo(ctx, q, kh - 1);
      return Math.hypot(xq - xh, yq - yh) <= ctx.op.epsSnap * MARGEN_SNAP;
    });
    const empCabeza = (p.empotramiento?.cabeza ?? 1) * (continua ? 1 : ctx.op.empotramientoCabeza);
    const empBase = p.empotramiento?.base ?? 1;
    // LI8: dónde arranca la sección del tramo de encima de la planta kc cuando una rampa de esa planta
    // cruza el pilar y la sección cambia en ella: en el nudo en que la rampa lo parte o, si la rampa le
    // llega en el nudo de la planta de debajo (`enPlanta`), en ese nudo, a la cota del plano
    const cambio = (kc: number): { n: number; z: number; t: number; enPlanta: boolean } | null => {
      if (!(kc > kh && kc < kb) || p.cambioSeccion === "planta") return null;
      if (seccionTramo(ctx, p, kc) === seccionTramo(ctx, p, kc - 1)) return null;
      const ps = topo.partidos.get(`${p.id}@${kc}`)?.filter((x) => !x.barra);
      if (ps?.length) {
        const x = ps[ps.length - 1]!;
        return { n: x.nudo, z: x.z, t: x.t, enPlanta: false };
      }
      const nd = nudoEn(kc + 1);
      if (nd === undefined) return null;
      let r: { n: number; z: number; t: number; enPlanta: boolean } | null = null;
      ctx.losas.forEach((lc, li) => {
        if (!lc.rampa || ctx.planta.get(lc.losa.planta) !== kc || topo.pilaresRampa.get(`${li}|${p.id}`) !== nd) return;
        const [xr, yr] = ejeTramo(ctx, p, kc);
        const z = cotaPlano(lc.plano!, xr, yr);
        if (!r || z > r.z) r = { n: nd, z, t: lc.material.t, enPlanta: true };
      });
      return r;
    };
    let cambios = 0;
    for (let k = kb; k > kh; k--) {
      const ni = nudoEn(k)!;
      const nj = nudoEn(k - 1)!;
      const zi = ctx.cotas[k]!;
      // LI9: la cabeza de un pilar que acaba en la rampa de su planta, a la cota del plano
      const ndj = topo.nudos[nj]!;
      const enRampa = k - 1 === kh && ndj.rampa !== undefined && ndj.z !== undefined ? ctx.losas[ndj.rampa]!.material.t : null;
      const zj = enRampa !== null ? ndj.z! : ctx.cotas[k - 1]!;
      if (enRampa !== null) {
        cabezasRampa.set(p.id, zj);
        recta.len = zj - recta.O[2];
      }
      // LI8: la sección cambia en la rampa que cruza este tramo (acaba en ella), o este tramo arranca en
      // la del de debajo. Si la rampa llega al pilar en el nudo de abajo, de este tramo no queda nada
      const fin = cambio(k - 1);
      if (fin) {
        cambios++;
        cambiosPilar.set(`${p.id}@${k - 1}`, fin.z);
      }
      if (fin?.enPlanta) continue;
      const ini = cambio(k);
      // La cabeza, rígida en lo que el nudo de arriba ocupa por debajo del forjado; y (LV-d) la base,
      // sobre un forjado, en lo que el nudo de abajo ocupa por encima, como la cabeza del de debajo
      const vigas = topo.vigasEn.get(nj) ?? new Set<string>();
      const cabezaRigida = (n: number) => {
        const vs = topo.vigasEn.get(n) ?? new Set<string>();
        const br = bajoRampa.get(n);
        return br === undefined ? fp * junta(n, vs, true) : fp * Math.max(junta(n, vs, true), br);
      };
      // (en la rampa, rígida en su espesor o en el canto de sus vigas, como bajo el nudo que parte un pilar)
      const rz = enRampa !== null ? Math.max(fp * (superior ? enRampa : enRampa / 2), fp * (bajoRampa.get(nj) ?? 0)) : cabezaRigida(nj);
      const vigasBase = topo.vigasEn.get(ni) ?? new Set<string>();
      // DN: con el plano en la cara superior, la base sólo se mueve por un desnivel (sin él, 0)
      const rzBase = ctx.op.zonaRigidaBase || (conDesnivel && superior) ? fp * junta(ni, vigasBase, false) : 0;
      // PF: el tramo, en su eje; si no es el de la planta de abajo, el offset de la base lo une a su nudo
      const [x, y] = ejeTramo(ctx, p, k - 1);
      if (x !== recta.O[0] || y !== recta.O[1]) {
        // (LI8: con el cambio de sección en la rampa, el eje cambia en su nudo)
        const zIni = ini ? (ini.enPlanta ? ctx.cotas[k + 1]! : ini.z) : zi;
        recta.trozos.push({ desde: sigmaAnt, hasta: Infinity, nudo: ini ? ini.n : ni });
        recta.len = zIni - recta.O[2];
        lista.push(recta);
        recta = nuevaRecta(x, y, zIni);
        sigmaAnt = -Infinity;
      }
      const ip: Vec3 = [x, y, zi + rzBase];
      const jp: Vec3 = [x, y, zj - rz];
      if (!ini && !(jp[2] - ip[2] > epsGeom)) {
        diag.error(
          "pilar/tramo-flexible-nulo",
          `El tramo del pilar ${p.id} bajo la planta ${ctx.plantas[k - 1]!.id} queda entero dentro de la zona rígida del nudo con las vigas o la losa que le llegan (${rz} m en la cabeza${rzBase > 0 ? ` y ${rzBase} m en la base` : ""}).`,
          [p.id, ...vigas, ...(rzBase > 0 ? vigasBase : [])],
        );
        continue;
      }
      const lib: { i?: Seis<boolean>; j?: Seis<boolean> } = {};
      if (k === kb && libera(p.liberaciones?.base)) lib.i = p.liberaciones!.base!;
      if (k - 1 === kh && libera(p.liberaciones?.cabeza)) lib.j = p.liberaciones!.cabeza!;
      const emp: { i?: number; j?: number } = {};
      if (k === kb && empBase !== 1) emp.i = empBase;
      if (k - 1 === kh && empCabeza !== 1) emp.j = empCabeza;
      const o = recta.s0;
      // LI2: una rampa que cruza el tramo lo parte en su nudo. Bajo él, el pilar es rígido en lo que
      // ocupa la rampa (su espesor con el plano en la cara superior; la mitad a cada lado con el medio)
      const partes = topo.partidos.get(`${p.id}@${k - 1}`) ?? [];
      if (partes.length || ini) {
        // LI8: tras un cambio de sección en la rampa, el nudo de la planta queda a media altura del
        // tramo: si algo de la planta le llega, lo sujeta (con sus zonas rígidas); si no, pasa de largo
        const sujeto = !ini || atados.has(ni);
        const cortes = [
          ...(ini
            ? [ini.enPlanta ? { n: ini.n, z: ctx.cotas[k + 1]!, bajo: 0, encima: Math.max(ini.z - ctx.cotas[k + 1]!, 0), sujeto: true } : { n: ini.n, z: ini.z, bajo: 0, encima: superior ? 0 : (fp * ini.t) / 2, sujeto: true }]
            : []),
          ini ? { n: ni, z: zi, bajo: sujeto ? cabezaRigida(ni) : 0, encima: sujeto ? rzBase : 0, sujeto } : { n: ni, z: zi, bajo: 0, encima: rzBase, sujeto: true },
          ...partes.map((x) => {
            // LI7: con vigas de la rampa en el nudo, rígido también en su canto
            const bv = bajoRampa.get(x.nudo);
            const bajo = fp * (superior ? x.t : x.t / 2);
            // MD3: el nudo de una barra a media altura, sin zona rígida y sin sujetar el pilar
            if (x.barra) return { n: x.nudo, z: x.z, bajo: 0, encima: 0, sujeto: false };
            return { n: x.nudo, z: x.z, bajo: bv === undefined ? bajo : Math.max(bajo, fp * bv), encima: superior ? 0 : (fp * x.t) / 2, sujeto: true };
          }),
          ...(fin ? [] : [{ n: nj, z: zj, bajo: rz, encima: 0, sujeto: true }]),
        ];
        const trozos = 1 + cortes.slice(1, -1).filter((c) => c.sujeto).length;
        let trozo = 0;
        let nulo = false;
        for (let c = 0; c + 1 < cortes.length; c++) {
          const [a, b] = [cortes[c]!, cortes[c + 1]!];
          if (c > 0 && a.sujeto) trozo++;
          const [za, zb2] = [a.z + a.encima, b.z - b.bajo];
          if (!(zb2 - za > epsGeom)) {
            nulo = true;
            continue;
          }
          const l: { i?: Seis<boolean>; j?: Seis<boolean> } = { ...(c === 0 && lib.i ? { i: lib.i } : {}), ...(c + 2 === cortes.length && lib.j ? { j: lib.j } : {}) };
          // A4-13: el coeficiente de empotramiento interpola la matriz de la barra (CY-b), y es el de un
          // muelle de giro k = α/(1 − α)·4EI/L en el extremo del tramo entero. En la barra corta de un pilar
          // partido, el mismo muelle es α' = α·l/(α·l + (1 − α)·L), con l su tramo flexible y L el del tramo
          const Lt = cortes[cortes.length - 1]!.z - cortes[cortes.length - 1]!.bajo - (cortes[0]!.z + cortes[0]!.encima);
          const alfa = (al: number) => (al <= 0 || al >= 1 || !(Lt > 0) ? al : (al * (zb2 - za)) / (al * (zb2 - za) + (1 - al) * Lt));
          const m: { i?: number; j?: number } = { ...(c === 0 && emp.i !== undefined ? { i: alfa(emp.i) } : {}), ...(c + 2 === cortes.length && emp.j !== undefined ? { j: alfa(emp.j) } : {}) };
          barras.push({
            id: `${p.id}:${ctx.plantas[k - 1]!.id}${c === 0 ? "" : `/${c + 1}`}`,
            pieza: p.id,
            tipo: "pilar",
            tramo: k - 1,
            i: a.n,
            j: b.n,
            ip: [x, y, za],
            jp: [x, y, zb2],
            seccion: ctx.secciones.get(seccionTramo(ctx, p, k - 1))!.barra,
            material: ctx.secciones.get(seccionTramo(ctx, p, k - 1))!.material,
            vz: ez,
            liberaciones: l.i || l.j ? l : undefined,
            empotramiento: m.i !== undefined || m.j !== undefined ? m : undefined,
            s: [a.z - zb, za - zb, zb2 - zb, b.z - zb],
            ...(trozos > 1 ? { trozo } : {}),
          });
          recta.trozos.push({ desde: sigmaAnt, hasta: za - zb - o, nudo: a.n });
          recta.trozos.push({ desde: za - zb - o, hasta: zb2 - zb - o, barra: barras.length - 1, ip: za - zb - o });
          sigmaAnt = zb2 - zb - o;
        }
        if (nulo)
          diag.error(
            "pilar/tramo-flexible-nulo",
            `El pilar ${p.id}, bajo la planta ${ctx.plantas[k - 1]!.id}, queda sin tramo flexible entre ${partes.some((x) => x.barra) ? "una barra que le llega a media altura" : "una rampa que lo cruza"} y el nudo de una de sus plantas.`,
            [p.id],
          );
        if (k - 1 === kh) recta.trozos.push({ desde: sigmaAnt, hasta: Infinity, nudo: nj });
        continue;
      }
      const sI = zi - zb;
      const sIp = ip[2] - zb;
      const sJp = jp[2] - zb;
      const sJ = zj - zb;
      barras.push({
        id: `${p.id}:${ctx.plantas[k - 1]!.id}`,
        pieza: p.id,
        tipo: "pilar",
        tramo: k - 1,
        i: ni,
        j: nj,
        ip,
        jp,
        seccion: ctx.secciones.get(seccionTramo(ctx, p, k - 1))!.barra,
        material: ctx.secciones.get(seccionTramo(ctx, p, k - 1))!.material,
        vz: ez,
        liberaciones: lib.i || lib.j ? lib : undefined,
        empotramiento: emp.i !== undefined || emp.j !== undefined ? emp : undefined,
        s: [sI, sIp, sJp, sJ],
      });
      recta.trozos.push({ desde: sigmaAnt, hasta: sIp - o, nudo: ni });
      recta.trozos.push({ desde: sIp - o, hasta: sJp - o, barra: barras.length - 1, ip: sIp - o });
      sigmaAnt = sJp - o;
      if (k - 1 === kh) recta.trozos.push({ desde: sJp - o, hasta: Infinity, nudo: nj });
    }
    if (p.nivelCabeza === "rampa" && !cabezasRampa.has(p.id) && !ctx.losas.some((lc, li) => lc.rampa && ctx.planta.get(lc.losa.planta) === kh && (topo.pilaresRampa.get(`${li}|${p.id}`) ?? -1) >= 0))
      diag.error("pilar/cabeza-sin-rampa", `El pilar ${p.id} tiene nivelCabeza: "rampa" y ninguna rampa de la planta ${p.hasta} lo toca.`, [p.id]);
    if (p.cambioSeccion === "rampa" && !cambios)
      diag.error("pilar/cambio-sin-rampa", `El pilar ${p.id} tiene cambioSeccion: "rampa" y ninguna rampa lo cruza en una planta en la que cambie de sección.`, [p.id]);
    lista.push(recta);
    rectas.push(...lista);
    rectasDe.set(p.id, lista);
  }

  // Vigas: una recta por tramo de la polilínea
  for (const v of ctx.vigas) {
    const tramos = topo.tramosDe.get(v.id) ?? [];
    const sc = ctx.secciones.get(v.seccion)!;
    const z = ctx.cotas[ctx.planta.get(v.planta)!]!;
    // Lo que el eje baja del plano: con "superior", al centro de la viga (el de una peraltada puede quedar por encima)
    const e = v.insercion === "superior" ? sc.canto / 2 - (v.posicion === "peraltada" ? arribaPeraltada(v.id) : ctx.vigasBajo.has(v.id) ? dvBajo(v.id) : 0) : 0;
    const lista: Recta[] = [];
    const idxBarras: number[] = [];
    for (const tv of tramos) {
      const { A, u } = tv.t;
      const recta: Recta = {
        pieza: v.id,
        tipo: "viga",
        O: [A[0], A[1], z - e],
        e: [u[0], u[1], 0],
        s0: tv.s0,
        len: tv.t.len,
        ex: [u[0], u[1], 0],
        ey: [-u[1], u[0], 0],
        ez: [0, 0, 1],
        trozos: [],
        tramo: tv,
      };
      const P = (sigma: number): Vec3 => [A[0] + sigma * u[0], A[1] + sigma * u[1], z - e];
      const cad = tv.cadena;
      if (cad.length === 0) continue;
      recta.trozos.push({ desde: -Infinity, hasta: cad[0]!.sigma, nudo: cad[0]!.nudo });
      for (let a = 0; a + 1 < cad.length; a++) {
        const na = cad[a]!;
        const nb = cad[a + 1]!;
        let si = na.sigma;
        let sj = nb.sigma;
        const ppA = topo.nudos[na.nudo]!.pilar;
        const ppB = topo.nudos[nb.nudo]!.pilar;
        if (ppA) {
          const cu = cuerdaEnTramo(tv, ppA, epsGeom);
          if (cu) si += f * Math.max(0, cu[1] - na.sigma);
        }
        if (ppB) {
          const cu = cuerdaEnTramo(tv, ppB, epsGeom);
          if (cu) sj -= f * Math.max(0, nb.sigma - cu[0]);
        }
        if (!(sj - si > epsGeom)) {
          diag.error(
            "viga/tramo-flexible-nulo",
            `La viga ${v.id} no tiene tramo flexible entre ${[...topo.nudos[na.nudo]!.fisicos].join(", ")} y ${[...topo.nudos[nb.nudo]!.fisicos].join(", ")}: las zonas rígidas se tocan o se solapan.`,
            [v.id],
          );
          recta.trozos.push({ desde: na.sigma, hasta: nb.sigma, nudo: na.nudo });
          continue;
        }
        barras.push({
          id: `${v.id}:${idxBarras.length + 1}`,
          pieza: v.id,
          tipo: "viga",
          tramo: tv.indice,
          i: na.nudo,
          j: nb.nudo,
          ip: P(si),
          jp: P(sj),
          seccion: sc.barra,
          material: sc.material,
          vz: [0, 0, 1],
          s: [tv.s0 + na.sigma, tv.s0 + si, tv.s0 + sj, tv.s0 + nb.sigma],
          ...(tv.rampa !== undefined ? { rampa: tv.rampa } : {}),
        });
        idxBarras.push(barras.length - 1);
        recta.trozos.push({ desde: na.sigma, hasta: si, nudo: na.nudo });
        recta.trozos.push({ desde: si, hasta: sj, barra: barras.length - 1, ip: si });
        recta.trozos.push({ desde: sj, hasta: nb.sigma, nudo: nb.nudo });
      }
      recta.trozos.push({ desde: cad[cad.length - 1]!.sigma, hasta: Infinity, nudo: cad[cad.length - 1]!.nudo });
      lista.push(recta);
      rectas.push(recta);
    }
    rectasDe.set(v.id, lista);
    if (idxBarras.length === 0) {
      diag.error("viga/sin-tramo-flexible", `La viga ${v.id} no tiene ningún tramo flexible: queda entera dentro de un pilar o de sus zonas rígidas.`, [v.id]);
      continue;
    }
    const ini = libera(v.liberaciones?.inicio);
    const fin = libera(v.liberaciones?.fin);
    if (ini) barras[idxBarras[0]!]!.liberaciones = { i: ini };
    if (fin) {
      const b = barras[idxBarras[idxBarras.length - 1]!]!;
      b.liberaciones = { ...b.liberaciones, j: fin };
    }
    if (v.insercion === "superior") {
      const k = ctx.planta.get(v.planta)!;
      if (diafragmaDe(ctx, k) === "rigido")
        diag.aviso(
          "viga/insercion-con-diafragma",
          `La viga ${v.id} tiene el eje ${Math.abs(e * 100).toFixed(1)} cm por ${e < 0 ? "encima" : "debajo"} del forjado y la planta ${v.planta} tiene diafragma rígido: trabaja como una T con un ala infinitamente rígida (su rigidez a flexión aumenta en EA·e²).`,
          [v.id],
        );
    }
  }

  // Viguetas (C4): una recta por vigueta, con σ desde su primer extremo (σ − a en el marco del paño)
  // MD-i: las viguetas de madera van articuladas en todos sus apoyos, vano a vano. Pasan sobre uno si el paño
  // lo dice (`continuas`; en dos paños seguidos, los dos) o si a uno de sus lados salen en voladizo: ese
  // momento sólo lo puede coger el vano de detrás o, sin él, la pieza que las sujeta
  type Lado = { v: number; q: number; vuela: boolean; continua: boolean };
  const enNudo = new Map<number, Lado[]>();
  (panos?.viguetas ?? []).forEach((v, iv) => {
    const pc = ctx.panos[v.pano]!;
    for (let q = 0; q + 1 < v.cadena.length; q++)
      for (const e of [0, 1] as const) {
        const [x, otro] = [v.cadena[q + e]!, v.cadena[q + 1 - e]!];
        const l: Lado = { v: iv, q, vuela: otro.apoyo === "libre", continua: pc.pano.continuas ?? pc.seccion.material !== "madera" };
        const ls = enNudo.get(x.nudo);
        if (ls) ls.push(l);
        else enNudo.set(x.nudo, [l]);
      }
  });
  const articulada = (iv: number, q: number, nudo: number): boolean => {
    const v = panos!.viguetas[iv]!;
    const yo = enNudo.get(nudo)!.find((l) => l.v === iv && l.q === q)!;
    if (yo.vuela) return false;
    return !enNudo.get(nudo)!.some((l) => {
      if (l === yo) return false;
      const o = panos!.viguetas[l.v]!;
      return o.d === v.d && Math.abs(o.eta - v.eta) <= 1e-9 && (l.vuela || (yo.continua && l.continua));
    });
  };
  for (const [iv, v] of (panos?.viguetas ?? []).entries()) {
    const pc = ctx.panos[v.pano]!;
    const z = ctx.cotas[v.k]!;
    const A: [number, number] = [v.a * v.d[0] + v.eta * v.n[0], v.a * v.d[1] + v.eta * v.n[1]];
    const P = (s: number): Vec3 => [A[0] + s * v.d[0], A[1] + s * v.d[1], z];
    const recta: Recta = { pieza: v.id, tipo: "vigueta", O: [A[0], A[1], z], e: [v.d[0], v.d[1], 0], s0: 0, len: v.b - v.a, ex: [v.d[0], v.d[1], 0], ey: [-v.d[1], v.d[0], 0], ez: [0, 0, 1], trozos: [] };
    const cad = v.cadena.map((x) => ({ ...x, s: x.sigma - v.a }));
    recta.trozos.push({ desde: -Infinity, hasta: cad[0]!.s, nudo: cad[0]!.nudo });
    let n = 0;
    for (let q = 0; q + 1 < cad.length; q++) {
      const [na, nb] = [cad[q]!, cad[q + 1]!];
      let si = na.s;
      let sj = nb.s;
      // Zona rígida en la huella de un pilar (C1-a): f veces lo que la vigueta recorre dentro
      if (na.pilar) {
        const cu = cuerdaHuella(A, v.d, na.pilar.huella, epsGeom);
        if (cu) si += f * Math.max(0, cu[1] - Math.max(na.s, cu[0]));
      }
      if (nb.pilar) {
        const cu = cuerdaHuella(A, v.d, nb.pilar.huella, epsGeom);
        if (cu) sj -= f * Math.max(0, Math.min(nb.s, cu[1]) - cu[0]);
      }
      if (!(sj - si > epsGeom)) {
        diag.error("vigueta/tramo-flexible-nulo", `La vigueta ${v.id} del paño ${pc.pano.id} no tiene tramo flexible entre ${[...topo.nudos[na.nudo]!.fisicos].join(", ")} y ${[...topo.nudos[nb.nudo]!.fisicos].join(", ")}: las zonas rígidas se tocan.`, [pc.pano.id]);
        recta.trozos.push({ desde: na.s, hasta: nb.s, nudo: na.nudo });
        continue;
      }
      n++;
      // UN: las metálicas y las chapas colaborantes, si se dice que no son continuas
      const vanoAVano = pc.seccion.material === "madera" || ((pc.seccion.material === "acero" || !!pc.pano.chapa) && pc.pano.continuas === false);
      const [ai, aj] = [vanoAVano && na.apoyo !== "libre" && articulada(iv, q, na.nudo), vanoAVano && nb.apoyo !== "libre" && articulada(iv, q, nb.nudo)];
      // C4-c (E2-3): sin torsión entre dos apoyos; un voladizo la conserva
      const sinT = na.apoyo !== "libre" && nb.apoyo !== "libre";
      const libI: Seis<boolean> | null = sinT || ai ? [false, false, false, sinT, ai, ai] : null;
      const libJ: Seis<boolean> | null = aj ? [false, false, false, false, true, true] : null;
      barras.push({
        id: `${v.id}:${n}`,
        pieza: v.id,
        tipo: "vigueta",
        tramo: 0,
        i: na.nudo,
        j: nb.nudo,
        ip: P(si),
        jp: P(sj),
        seccion: pc.seccion.barra,
        material: pc.seccion.material,
        vz: [0, 0, 1],
        ...(libI || libJ ? { liberaciones: { ...(libI ? { i: libI } : {}), ...(libJ ? { j: libJ } : {}) } } : {}),
        s: [na.s, si, sj, nb.s],
      });
      recta.trozos.push({ desde: na.s, hasta: si, nudo: na.nudo });
      recta.trozos.push({ desde: si, hasta: sj, barra: barras.length - 1, ip: si });
      recta.trozos.push({ desde: sj, hasta: nb.s, nudo: nb.nudo });
    }
    recta.trozos.push({ desde: cad[cad.length - 1]!.s, hasta: Infinity, nudo: cad[cad.length - 1]!.nudo });
    rectas.push(recta);
    rectasDe.set(v.id, [recta]);
  }

  // Barras auxiliares (C3-e, H05): la viga sigue dentro del muro por su fila de nudos, con su
  // sección, sin cargas y sin liberaciones
  for (const ax of losas.auxiliares) {
    const tv = ax.tramo;
    const sc = ctx.secciones.get(tv.viga.seccion)!;
    const z = ctx.cotas[tv.k]!;
    const X = (n: number): Vec3 => [topo.nudos[n]!.x, topo.nudos[n]!.y, z];
    const s = tv.s0 + proyectar([topo.nudos[ax.nudos[0]!]!.x, topo.nudos[ax.nudos[0]!]!.y], tv.t).sigma;
    for (let j = 0; j + 1 < ax.nudos.length; j++) {
      barras.push({
        id: `${tv.viga.id}:aux${tv.indice + 1}.${barras.filter((b) => b.auxiliar && b.pieza === tv.viga.id).length + 1}`,
        pieza: tv.viga.id,
        tipo: "viga",
        tramo: tv.indice,
        i: ax.nudos[j]!,
        j: ax.nudos[j + 1]!,
        ip: X(ax.nudos[j]!),
        jp: X(ax.nudos[j + 1]!),
        seccion: sc.barra,
        material: sc.material,
        vz: [0, 0, 1],
        s: [s, s, s, s],
        auxiliar: true,
      });
    }
  }

  // Barras entre dos niveles (fase BN)
  const extremoDe = new Map<string, { nudo: number }>();
  for (const b of ctx.barras) {
    const ni = topo.extremoEn.get(idExtremo(b.id, "inicio")) ?? losas.extremos.get(idExtremo(b.id, "inicio"));
    const nj = topo.extremoEn.get(idExtremo(b.id, "fin")) ?? losas.extremos.get(idExtremo(b.id, "fin"));
    if (ni === undefined || nj === undefined) continue; // ya hay un error
    if (ni === nj) {
      diag.error("barra/longitud-nula", `Los dos extremos de la barra ${b.id} van al mismo nudo (${[...topo.nudos[ni]!.fisicos].filter((f) => f !== b.id).join(", ") || "el mismo punto"}).`, [b.id]);
      continue;
    }
    extremoDe.set(idExtremo(b.id, "inicio"), { nudo: ni });
    extremoDe.set(idExtremo(b.id, "fin"), { nudo: nj });
    const sc = ctx.secciones.get(b.seccion)!;
    // LI9: un extremo en el nudo de un pilar en una rampa (a la cota de su plano), a esa cota
    const zExt = (n: number, planta: string) => {
      const nd = topo.nudos[n]!;
      if (nd.pilar && nd.rampa !== undefined && nd.z !== undefined) return nd.z;
      // (si la rampa llega al pilar en el nudo de la planta de debajo, a la cota del plano en él)
      const k = ctx.planta.get(planta)!;
      if (nd.pilar && nd.k === k + 1) {
        const li = ctx.losas.findIndex((lc, i) => lc.rampa && ctx.planta.get(lc.losa.planta) === k && nd.pilar!.pilares.some((id) => topo.pilaresRampa.get(`${i}|${id}`) === n));
        if (li >= 0) return Math.max(ctx.cotas[k + 1]!, cotaPlano(ctx.losas[li]!.plano!, nd.x, nd.y));
      }
      return ctx.cotas[k]!;
    };
    const eje = ctx.ejesBarras.get(b.id)!;
    const A: Vec3 = [b.inicio.x, b.inicio.y, b.inicio.dz ? eje.A[2] : zExt(ni, b.inicio.planta)];
    const B: Vec3 = [b.fin.x, b.fin.y, b.fin.dz ? eje.B[2] : zExt(nj, b.fin.planta)];
    const L = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
    if (!(L > epsGeom)) {
      diag.error("barra/longitud-nula", `Los dos extremos de la barra ${b.id} están en el mismo punto.`, [b.id]);
      continue;
    }
    const { ex, ey, ez } = ejesBarra(A, B, b.giro ?? 0);
    // CB-f: hasta la cara de un pilar de hormigón, por lo que el eje recorre dentro de su huella. La
    // del tramo de pilar del lado por el que sale la barra (A2-9): una que sube desde la cabeza de un
    // pilar que acaba ahí no tiene pilar encima, y en un nudo con un pilar de hormigón abajo y uno de
    // acero arriba cuenta el del lado de la barra, no el primero por id
    const horiz = Math.hypot(ex[0], ex[1]);
    const dentro = (n: number, dz: number): [number, number] | null => {
      const pp = topo.nudos[n]!.pilar;
      // A2-36: una barra vertical (a DESVIO_VERTICAL_BARRA) no tiene zona rígida, como en `ejesBarra`
      if (!pp?.huella.forma || !(horiz * L > DESVIO_VERTICAL_BARRA)) return null;
      const k = topo.nudos[n]!.k;
      // Los tramos de pilar del lado de la barra: el de encima (k − 1) si sube, el de debajo (k) si baja,
      // y los dos si es horizontal; con dos (un pilar sobre otro), el primero según las cotas
      // (MD3: a media altura, el pilar es el mismo por los dos lados)
      const lados = topo.nudos[n]!.aire ? [k] : dz > epsGeom ? [k - 1] : dz < -epsGeom ? [k] : [k, k - 1];
      let huella = null as typeof pp.huella | null;
      for (const kt of lados)
        for (const id of [...pp.pilares].sort()) {
          if (huella) break;
          const p = ctx.pilarDe.get(id)!;
          if (!(kt >= ctx.planta.get(p.hasta)! && kt < ctx.planta.get(p.desde)!)) continue;
          const s = ctx.secciones.get(seccionTramo(ctx, p, kt))!;
          if (s.material !== "hormigon") {
            if (lados.length === 1) return null;
            continue;
          }
          const [x, y] = ejeTramo(ctx, p, kt);
          huella = huellaPilar(x, y, p.giro ?? 0, s.huella);
        }
      if (!huella?.forma) return null;
      const u: [number, number] = [ex[0] / horiz, ex[1] / horiz];
      const cu = cuerdaHuella([A[0], A[1]], u, huella, epsGeom);
      return cu ? [cu[0] / horiz, cu[1] / horiz] : null;
    };
    const ci = dentro(ni, B[2] - A[2]);
    const cj = dentro(nj, A[2] - B[2]);
    const si = ci ? Math.max(0, ci[1]) : 0;
    const sj = cj ? Math.min(L, cj[0]) : L;
    if (!(sj - si > epsGeom)) {
      diag.error("barra/tramo-flexible-nulo", `La barra ${b.id} queda entera dentro de las zonas rígidas de los pilares a los que llega.`, [b.id, ...[ni, nj].flatMap((n) => topo.nudos[n]!.pilar?.pilares.slice(0, 1) ?? [])]);
      continue;
    }
    const P = (t: number): Vec3 => [A[0] + t * ex[0], A[1] + t * ex[1], A[2] + t * ex[2]];
    const lib: { i?: Seis<boolean>; j?: Seis<boolean> } = {};
    if (libera(b.liberaciones?.inicio)) lib.i = b.liberaciones!.inicio!;
    if (libera(b.liberaciones?.fin)) lib.j = b.liberaciones!.fin!;
    // MD3: donde descansa en una pieza de una planta (`descansa`), su nudo cuelga del de ella
    for (const x of ctx.extremos) {
      if (x.lado !== "paso" || x.barra !== b.id) continue;
      const maestro = topo.extremoEn.get(x.id) ?? losas.extremos.get(x.id);
      if (maestro === undefined) continue; // ya hay un error
      if (!articular(ctx, topo.nudos, topo.barras, b.id, x.sigma!, maestro))
        diag.error("barra/cruce-multiple", `La barra ${b.id} pasa por un punto de la planta ${x.planta} donde ya descansan otras dos piezas: separe los cruces.`, [b.id]);
    }
    // Los nudos que la parten, con sus extremos: un tramo flexible entre cada dos
    const dentroB = [...(topo.barras.cadenas.get(b.id) ?? [])].sort((p, q) => p.sigma - q.sigma);
    const cortes = [{ nudo: ni, s: 0, antes: 0, tras: si }, ...dentroB.map((x) => ({ nudo: x.nudo, s: x.sigma, antes: x.sigma, tras: x.sigma })), { nudo: nj, s: L, antes: sj, tras: L }];
    const mal = cortes.findIndex((c, i) => i > 0 && !(c.antes - cortes[i - 1]!.tras > epsGeom));
    if (mal >= 0) {
      diag.error("barra/tramo-flexible-nulo", `La barra ${b.id} no tiene tramo libre entre lo que le llega a ${cortes[mal]!.s.toFixed(3)} m de su inicio y el nudo de al lado: otra pieza descansa en ella dentro del pilar.`, [b.id]);
      continue;
    }
    const recta: Recta = { pieza: b.id, tipo: "barra", O: A, e: ex, s0: 0, len: L, ex, ey, ez, trozos: [] };
    let hasta = -Infinity;
    cortes.slice(1).forEach((c, i) => {
      const a = cortes[i]!;
      const [li, lj] = [i === 0 ? lib.i : undefined, i + 2 === cortes.length ? lib.j : undefined];
      barras.push({
        id: cortes.length === 2 ? b.id : `${b.id}:${i + 1}`,
        pieza: b.id,
        tipo: "barra",
        tramo: i,
        i: a.nudo,
        j: c.nudo,
        ip: P(a.tras),
        jp: P(c.antes),
        seccion: sc.barra,
        material: sc.material,
        vz: ez,
        liberaciones: li || lj ? { ...(li ? { i: li } : {}), ...(lj ? { j: lj } : {}) } : undefined,
        s: [a.s, a.tras, c.antes, c.s],
      });
      recta.trozos.push({ desde: hasta, hasta: a.tras, nudo: a.nudo });
      recta.trozos.push({ desde: a.tras, hasta: c.antes, barra: barras.length - 1, ip: a.tras });
      hasta = c.antes;
    });
    recta.trozos.push({ desde: hasta, hasta: Infinity, nudo: nj });
    rectas.push(recta);
    rectasDe.set(b.id, [recta]);
  }

  // Apoyos: vínculos de las bases de los pilares y de los muros, y apoyos físicos (se suman)
  const apoyos = new Map<number, boolean[]>();
  const origen = new Map<number, string>();
  const apoyar = (n: number, c: readonly boolean[], id: string) => {
    const antes = apoyos.get(n);
    if (antes) {
      diag.aviso("apoyo/repetido", `${id} y ${origen.get(n)} apoyan el mismo nudo: se suman sus coacciones.`, [id, origen.get(n)!]);
      apoyos.set(
        n,
        antes.map((x, i) => x || c[i]!),
      );
    } else {
      apoyos.set(n, [...c]);
      origen.set(n, id);
    }
  };
  // Nudos de pilar unidos a una losa o a un muro: por su huella (C2-d) o, sin dimensiones, en un punto de la malla
  const enLaminas = new Set<number>([...losas.huellas.map((h) => h.maestro), ...losas.laminas.flatMap((l) => l.nudos)]);
  for (const p of ctx.pilares) {
    const n = topo.nudoPilar.get(`${p.id}@${ctx.planta.get(p.desde)!}`);
    if (n === undefined) continue;
    const base = p.base ?? "empotrado";
    if (base === "empotrado") apoyar(n, [true, true, true, true, true, true], p.id);
    else if (base === "articulado") apoyar(n, [true, true, true, false, false, false], p.id);
    else if (!arranqueSobrePieza(topo, n, p, enLaminas)) {
      diag.error("pilar/arranque-sin-apoyo", `El pilar ${p.id} nace en la planta ${p.desde} sin vínculo («ninguno») y no le llega ninguna viga, losa, muro ni otro pilar.`, [p.id]);
    }
  }
  for (const a of ctx.apoyos) {
    const n = topo.apoyoEn.get(a.id) ?? losas.apoyosPuntuales.get(a.id);
    if (n !== undefined) apoyar(n, a.coartados, a.id);
  }
  // AU-1: un apoyo lineal sólo se reparte por las losas y los muros de su planta; sin ellos, no apoyaría nada
  const conLaminas = new Set(ctx.losas.map((l) => ctx.planta.get(l.losa.planta)!));
  for (const m of ctx.muros) for (let k = m.kh; k <= m.kb; k++) conLaminas.add(k);
  for (const a of ctx.apoyosLineales) {
    if (!conLaminas.has(ctx.planta.get(a.planta)!) && !losas.apoyosLineales.has(a.id))
      diag.error("apoyo/sin-destino", `El apoyo lineal ${a.id} está en la planta ${a.planta}, que no tiene losas ni muros: no apoya ningún nudo. Apoye los pilares o las vigas con apoyos puntuales.`, [a.id]);
    for (const n of losas.apoyosLineales.get(a.id) ?? []) apoyar(n, a.coartados, a.id);
  }
  for (const [id, ns] of losas.apoyosMuros) {
    const c = ctx.muroDe.get(id)!.muro.base === "articulado" ? [true, true, true, false, false, false] : [true, true, true, true, true, true];
    for (const n of ns) apoyar(n, c, id);
  }
  // Un apoyo en un esclavo de una huella: el motor no lo admite (como C1-f)
  const esclavos = new Map<number, string>();
  for (const h of losas.huellas) for (const n of h.esclavos) esclavos.set(n, h.pilar);
  // Y en un nudo de la losa unido a la cara de una viga (fase LV)
  const deCara = new Map<number, string>();
  for (const h of losas.enlacesVigas) for (const n of h.esclavos) deCara.set(n, h.viga);
  for (const n of apoyos.keys()) {
    if (!deCara.has(n)) continue;
    diag.error(
      "apoyo/en-cara-viga",
      `${origen.get(n)} apoya un nudo de la losa en la cara de la viga ${deCara.get(n)}, que se mueve con ella (la losa se une a la viga por sus caras): el motor no admite apoyos en los nudos de un enlace rígido. Apoye la viga o lleve el apoyo fuera de su cara.`,
      [origen.get(n)!, deCara.get(n)!],
    );
  }
  for (const n of apoyos.keys()) {
    if (!esclavos.has(n)) continue;
    diag.error(
      "apoyo/en-huella",
      `${origen.get(n)} apoya un nudo de la losa dentro de la huella del pilar ${esclavos.get(n)}, que se mueve con él: el motor no admite apoyos en los nudos de un enlace rígido. Apoye el pilar.`,
      [origen.get(n)!, esclavos.get(n)!],
    );
  }

  // Diafragmas: en una planta con losas, los nudos sobre ellas (C2-f); si no, todos (C1-e)
  const diafragmas: { k: number; nudos: number[] }[] = [];
  const porK = new Map<number, number[]>();
  topo.nudos.forEach((nd, n) => {
    if (nd.z !== undefined || nd.rampa !== undefined) return; // nudo intermedio de un muro (C3) o de una rampa (LI2): no está en la cota de la planta
    let l = porK.get(nd.k);
    if (!l) porK.set(nd.k, (l = []));
    l.push(n);
  });
  for (const [k, l] of losas.diafragma) porK.set(k, l);
  // C4-g: en una planta con paños, los nudos sobre ellos (y aquellos a los que llegan sus viguetas)
  // se suman a los de las losas; sin losas, sólo ellos
  if (panos && ctx.panos.length) {
    // Ni los de las huellas de los pilares ni los de las caras de las vigas (fase LV), que van con su
    // maestro: una viga de acero no tiene caras, y la losa que llega a su eje deja en el borde del paño
    // los nudos de las caras de las vigas de hormigón en que acaba
    const esclavosH = new Set([...losas.huellas, ...losas.enlacesVigas].flatMap((h) => h.esclavos));
    for (const k of [...new Set(ctx.panos.map((p) => p.k))].sort((a, b) => b - a)) {
      const regiones = ctx.panos.flatMap((p, i) => (p.k === k ? [panos.regiones[i]!] : []));
      const conLosa = ctx.losas.some((l) => ctx.planta.get(l.losa.planta) === k);
      const lista = new Set<number>(conLosa ? (losas.diafragma.get(k) ?? []) : []);
      topo.nudos.forEach((nd, n) => {
        if (nd.k !== k || nd.z !== undefined || nd.rampa !== undefined || esclavosH.has(n)) return;
        const Q: [number, number] = [nd.x, nd.y];
        if (regiones.some((reg) => distanciaARegion(Q, reg) <= ctx.op.epsSnap)) lista.add(n);
      });
      for (const v of panos.viguetas) if (v.k === k) for (const x of v.cadena) if (!esclavosH.has(x.nudo)) lista.add(x.nudo);
      porK.set(k, [...lista].sort((a, b) => a - b));
      if (diafragmaDe(ctx, k) !== "rigido")
        diag.aviso(
          "pano/sin-diafragma",
          `La planta ${ctx.plantas[k]!.id} tiene paños unidireccionales y no tiene diafragma rígido: sin la capa de compresión, el forjado sólo tiene en su plano la rigidez de vigas y viguetas (C4-g).`,
          [ctx.plantas[k]!.id, ...ctx.panos.filter((p) => p.k === k).map((p) => p.pano.id)],
        );
    }
  }
  for (const [k, todos] of [...porK].sort((a, b) => b[0] - a[0])) {
    // LI-a: los nudos de una losa inclinada, fuera del diafragma (los que comparte con una horizontal, dentro)
    const inc = ctx.inclinacion?.enPlanta(k) ? ctx.inclinacion : null;
    const lista = inc ? todos.filter((n) => !inc.subida(k, topo.nudos[n]!.x, topo.nudos[n]!.y)?.fuera) : todos;
    if (diafragmaDe(ctx, k) !== "rigido" || lista.length < 2) continue;
    const malos = lista.filter((n) => {
      const c = apoyos.get(n);
      return c && (c[0] || c[1] || c[5]);
    });
    if (malos.length) {
      const ids = [...new Set(malos.flatMap((n) => [...topo.nudos[n]!.fisicos]))];
      diag.error(
        "apoyo/en-diafragma",
        `La planta ${ctx.plantas[k]!.id} tiene diafragma rígido y hay apoyos que coartan ux, uy o rz en ella (${ids.join(", ")}): el motor no admite apoyos en los GDL del diafragma. Quite el diafragma de esa planta o esas coacciones.`,
        [ctx.plantas[k]!.id, ...ids],
      );
      continue;
    }
    diafragmas.push({ k, nudos: lista });
  }
  // Fase BN: una barra con los dos extremos en el mismo diafragma rígido no tiene axil por las
  // acciones horizontales
  for (const b of ctx.barras) {
    const [i, j] = [extremoDe.get(idExtremo(b.id, "inicio")), extremoDe.get(idExtremo(b.id, "fin"))];
    if (!i || !j) continue;
    const d = diafragmas.find((x) => x.nudos.includes(i.nudo) && x.nudos.includes(j.nudo));
    if (d)
      diag.aviso(
        "barra/en-diafragma",
        `Los dos extremos de la barra ${b.id} están en el diafragma rígido de la planta ${ctx.plantas[d.k]!.id}: no recibe nada de las acciones horizontales en ese plano. Si arriostra el forjado, quite el diafragma de esa planta.`,
        [b.id, ctx.plantas[d.k]!.id],
      );
  }
  return { barras, rectas, rectasDe, cambiosPilar, cabezasRampa, apoyos, diafragmas };
}

export function diafragmaDe(ctx: Contexto, k: number): "rigido" | "ninguno" {
  // Fase LC: en la planta de una losa de cimentación, por defecto ninguno (sus nudos van al terreno); MD-k: en una de madera, tampoco
  return ctx.plantas[k]!.diafragma ?? (k === ctx.plantaBaja || ctx.deMadera.has(ctx.plantas[k]!.id) || ctx.losas.some((l) => l.losa.cimentacion !== undefined && ctx.planta.get(l.losa.planta) === k) ? "ninguno" : "rigido");
}

/** ¿Al nudo de arranque de un pilar «ninguno» le llega otra pieza (una viga, otro pilar, o una losa o un muro por su huella)? */
function arranqueSobrePieza(topo: Topologia, n: number, p: Pilar, enLaminas: ReadonlySet<number>): boolean {
  if (topo.vigasEn.has(n) || enLaminas.has(n)) return true;
  const nd = topo.nudos[n]!;
  return (nd.pilar?.pilares.length ?? 0) > 1 || [...nd.fisicos].some((f) => f !== p.id);
}

/**
 * Tramos de viga con torsión de equilibrio (C4-k): los que sujetan una línea de viguetas en voladizo
 * sin otro apoyo (`PanosU.equilibrio`). Desde cada uno de esos nudos que va sobre una viga (no en un
 * pilar ni en un muro, que coartan el giro por su flexión), las barras de la viga en los dos sentidos
 * hasta el primer nudo que coarta su giro a torsión: un pilar, un muro, otra viga que le llega o el
 * final del tramo de su polilínea. Devuelve los índices de esas barras.
 */
export function barrasTorsionEquilibrio(ctx: Contexto, topo: Topologia, piezas: Piezas, panos: PanosU | null): Set<number> {
  const r = new Set<number>();
  if (!panos?.equilibrio.length) return r;
  const muros = new Set(ctx.muros.map((m) => m.muro.id));
  const vigas = new Set(ctx.vigas.map((v) => v.id));
  const enPilar = (n: number) => topo.nudos[n]!.pilar?.nudo === n;
  const enMuro = (n: number) => [...topo.nudos[n]!.fisicos].some((id) => muros.has(id));
  // Barras de viga por nudo
  const porNudo = new Map<number, number[]>();
  piezas.barras.forEach((b, i) => {
    if (b.tipo !== "viga" || b.auxiliar) return;
    for (const n of [b.i, b.j]) porNudo.set(n, [...(porNudo.get(n) ?? []), i]);
  });
  const coarta = (n: number, pieza: string) => enPilar(n) || enMuro(n) || (porNudo.get(n) ?? []).some((i) => piezas.barras[i]!.pieza !== pieza) || [...topo.nudos[n]!.fisicos].some((id) => vigas.has(id) && id !== pieza);
  for (const { nudo } of panos.equilibrio) {
    if (enPilar(nudo) || enMuro(nudo)) continue;
    for (const i0 of porNudo.get(nudo) ?? []) {
      const { pieza, tramo } = piezas.barras[i0]!;
      // Por la viga, barra a barra, hasta un nudo que coarta su torsión
      let [i, n] = [i0, nudo];
      while (!r.has(i)) {
        r.add(i);
        const b = piezas.barras[i]!;
        n = b.i === n ? b.j : b.i;
        if (coarta(n, pieza)) break;
        const sig = (porNudo.get(n) ?? []).find((x) => x !== i && piezas.barras[x]!.pieza === pieza && piezas.barras[x]!.tramo === tramo);
        if (sig === undefined) break;
        i = sig;
      }
    }
  }
  return r;
}
