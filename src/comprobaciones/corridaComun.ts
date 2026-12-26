/**
 * Fase MU4 (`docs/fem3d/muros.md` §11.13): la zapata común de un muro. Un núcleo de ascensor o de
 * escalera trabaja entero: con viento o sismo, sus tramos uno a uno tiran de su zapata y sólo se
 * sostienen juntos. La zapata común es una sola losa bajo todo el muro: el rectángulo que lo envuelve,
 * según su primer tramo, más un vuelo por fuera de sus caras. Fuera del modelo, como la corrida.
 *
 * **Lo que recibe:** lo de cada tramo entero (`TramoCorrida.entero`), reducido al centro de la losa:
 * N, los momentos según sus dos ejes (N en el centro de cada tramo, más su momento a lo largo y su
 * momento a través) y la fuerza horizontal (el cortante a través y en el plano de cada tramo), por caso
 * base. A la cara inferior, los momentos más h por la fuerza horizontal. Con el sismo, los signos
 * pésimos de N y de los dos momentos.
 *
 * **El terreno** (GEO), como sólido rígido: el levantamiento (γ·T ≤ 0,9·W), el vuelco en cada eje
 * (4e/L), la presión sobre el área equivalente (Lu − 2eu)·(Ln − 2en) y el deslizamiento.
 *
 * **El hormigón** (ELU), con esa presión, uniforme y del lado seguro en toda la losa: el vuelo por
 * fuera de los muros (rígido, biela y tirante; flexible, flexión y cortante) y la losa entre los muros
 * como una franja biapoyada en la menor de sus dos luces libres (q·l²/8 con la armadura superior, o en
 * masa sin ella; cortante a un canto útil). Las dos direcciones de abajo, con la menor de sus dos
 * armaduras y el canto útil de la de dentro.
 *
 * Es un predimensionado: la losa de verdad se calcula como losa de cimentación en el modelo (LC).
 */
import { conMarcas, fijaDe, motivoConFijas } from "./fijas.ts";
import { cuantiaGeometrica, DATOS_ARMADO, type BarrasZapata } from "./armado.ts";
import { tierrasCorrida, type CorridaCompleta, type ZapataCorrida } from "./armadoCorridas.ts";
import { CANTOS, tablaBarrasZapata, tablaDe } from "./armar/zapatas.ts";
import { areaPorMetro, cortanteResistente, fydTirante, momentoResistente } from "./combinadas.ts";
import type { DatosZapata } from "./comprobar/zapatas.ts";
import { getConcrete, getFyd } from "./concreta/data/materials.ts";
import { asMinRectangular } from "./concreta/lib/calculations/cuantiaMinima.ts";
import type { ComprobacionCorrida, DemandasCorrida, FilaCorrida, PropuestaCorrida } from "./corridas.ts";
import { apuntar } from "./origenFila.ts";
import { coeficientesTerreno } from "./terrenoSituacion.ts";

const PESO_HORMIGON = 25;
const S_MAX = 300;
const PASO = 0.05;
const VUELO_MINIMO = 0.15;
const VUELO_MAXIMO = 4;

const m1 = (x: number) => x.toFixed(1).replace(".", ",");
const m2 = (x: number) => x.toFixed(2).replace(".", ",");
const redondo = (x: number) => Math.round(x * 100) / 100;

/** La losa común de un muro: sus ejes (los del primer tramo), su centro, sus lados y la menor luz libre entre muros enfrentados. */
export interface GeometriaComun {
  /** El eje u (a lo largo del primer tramo) y el n (a su derecha), en planta. */
  u: [number, number];
  n: [number, number];
  centro: [number, number];
  /** Los lados, m, según u y según n. */
  Lu: number;
  Ln: number;
  vuelo: number;
  /** La menor luz libre entre muros dentro de la losa, m (0 si no hay). */
  luz: number;
  /** Lo que ocupan los muros en planta, m². */
  areaMuros: number;
  contorno: [number, number][];
}

/** null si el muro no encierra nada (menos de tres tramos, o todos en una recta). */
export function geometriaComun(D: { tramos: readonly { A: readonly [number, number]; u: readonly [number, number]; largo: number }[]; espesor: number }, vuelo: number): GeometriaComun | null {
  const t0 = D.tramos[0];
  if (!t0 || D.tramos.length < 3) return null;
  const u: [number, number] = [t0.u[0], t0.u[1]];
  const n: [number, number] = [u[1], -u[0]];
  let [a0, a1, b0, b1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const t of D.tramos)
    for (const P of [t.A, [t.A[0] + t.u[0] * t.largo, t.A[1] + t.u[1] * t.largo]]) {
      const [dx, dy] = [P[0]! - t0.A[0], P[1]! - t0.A[1]];
      const [a, b] = [dx * u[0] + dy * u[1], dx * n[0] + dy * n[1]];
      [a0, a1, b0, b1] = [Math.min(a0, a), Math.max(a1, a), Math.min(b0, b), Math.max(b1, b)];
    }
  const t = D.espesor;
  if (!(a1 - a0 > t) || !(b1 - b0 > t)) return null;
  const [Lu, Ln] = [a1 - a0 + t + 2 * vuelo, b1 - b0 + t + 2 * vuelo];
  const [ca, cb] = [(a0 + a1) / 2, (b0 + b1) / 2];
  const P = (a: number, b: number): [number, number] => [t0.A[0] + a * u[0] + b * n[0], t0.A[1] + a * u[1] + b * n[1]];
  return {
    u,
    n,
    centro: P(ca, cb),
    Lu,
    Ln,
    vuelo,
    luz: Math.min(a1 - a0, b1 - b0) - t,
    areaMuros: D.tramos.reduce((s, x) => s + x.largo * t, 0),
    contorno: [P(ca - Lu / 2, cb - Ln / 2), P(ca + Lu / 2, cb - Ln / 2), P(ca + Lu / 2, cb + Ln / 2), P(ca - Lu / 2, cb + Ln / 2)],
  };
}

/** Lo que el muro entero da en el centro de la losa, por caso base: [N, Qu, Qn, Hu, Hn] (Q, los momentos de N: e = Q/N). */
export function resultanteComun(D: DemandasCorrida, g: GeometriaComun): Float64Array {
  const r = new Float64Array(5 * D.nb);
  for (const t of D.tramos) {
    const en = (v: readonly number[]): [number, number] => [v[0]! * g.u[0] + v[1]! * g.u[1], v[0]! * g.n[0] + v[1]! * g.n[1]];
    const P = en([t.A[0] + (t.u[0] * t.largo) / 2 - g.centro[0], t.A[1] + (t.u[1] * t.largo) / 2 - g.centro[1]]);
    const ut = en(t.u);
    const nt = en([t.u[1], -t.u[0]]);
    for (let k = 0; k < D.nb; k++) {
      const [N, M, H, ML, HL] = [t.entero[5 * k]!, t.entero[5 * k + 1]!, t.entero[5 * k + 2]!, t.entero[5 * k + 3]!, t.entero[5 * k + 4]!];
      r[5 * k]! += N;
      r[5 * k + 1]! += N * P[0] + ML * ut[0] + M * nt[0];
      r[5 * k + 2]! += N * P[1] + ML * ut[1] + M * nt[1];
      r[5 * k + 3]! += HL * ut[0] + H * nt[0];
      r[5 * k + 4]! += HL * ut[1] + H * nt[1];
    }
  }
  return r;
}

/** JU5: con qué se ha sacado una fila de la común (`justificar/corridas.ts`): su geometría, su peso y las cargas de la combinación en su centro. */
export type OrigenComun =
  | { que: "comun"; cual: "levantamiento" | "vuelco-u" | "vuelco-n" | "presion" | "deslizamiento" | "equilibrio"; g: GeometriaComun; W: number; c: { situacion: string; N: number; Qu: number; Qn: number; H: number }; adm?: number; gm?: number }
  | { que: "comunHormigon"; cual: "tirante" | "flexion" | "cortante" | "interior" | "interior-cortante"; q: number; g: GeometriaComun; W: number; c: { N: number; Qu: number; Qn: number; conPeso: boolean }; v: number; t: number };

/** Comprueba la zapata común de un muro. */
export function comprobarComun(D: DemandasCorrida, z: CorridaCompleta, d: DatosZapata, op: { soloTerreno?: boolean } = {}): ComprobacionCorrida {
  const filas = new Map<string, FilaCorrida>();
  const pendientes: ComprobacionCorrida["pendientes"] = [];
  const fila = (f: Omit<FilaCorrida, "estado"> & { estado?: FilaCorrida["estado"] }, origen: () => OrigenComun | { que: "cuantia"; barras: BarrasZapata; geometrica: true } | { que: "separacion"; s: number } | { que: "dato" }) => {
    const x: FilaCorrida = { ...f, estado: f.estado ?? (f.aprovechamiento <= 1 + 1e-9 ? "ok" : "fail") };
    const prev = filas.get(x.id);
    const peso = (y: FilaCorrida) => (y.estado === "fail" ? 1 : 0);
    if (!prev || peso(x) > peso(prev) || (peso(x) === peso(prev) && x.aprovechamiento > prev.aprovechamiento)) {
      apuntar(x, origen());
      filas.set(x.id, x);
    }
  };
  const vacia = (motivo: string): ComprobacionCorrida => ({ muro: D.muro, cumple: false, filas: [], pendientes: [{ motivo }], rigida: true, modos: [], secciones: [], centradoras: [], juntas: [], llamadas: 0 });
  const h = z.h;
  const v = z.comun?.vuelo ?? 0;
  const g = geometriaComun(D, v);
  if (!g) return vacia("la zapata común es para un muro que encierra un recinto (tres tramos o más, no en una recta)");
  if (D.tramos.some((t) => !t.valido)) return vacia("algún tramo del muro no tiene perfil de la base");
  const conc = getConcrete(d.fck);
  const fyd = getFyd(d.fyk);
  const fydT = fydTirante(d.fyk);
  const [bt, bl] = [z.inferior.transversal, z.inferior.longitudinal];
  // Las dos direcciones de abajo: la menor armadura, con el canto útil de la capa de dentro
  const dInf = h * 1000 - d.recubrimiento - Math.max(bt.diametro, bl.diametro) - Math.min(bt.diametro, bl.diametro) / 2;
  const AsInf = Math.min(areaPorMetro(bt), areaPorMetro(bl));
  const sup: BarrasZapata | undefined = z.superior;
  const dSup = sup ? h * 1000 - d.recubrimiento - sup.diametro - sup.diametro / 2 : 0;
  if (dInf <= 0 || (sup && dSup <= 0)) return vacia("el canto no da para el recubrimiento y las barras");
  const A = g.Lu * g.Ln;
  const tierras = tierrasCorrida(z, d.tierras);
  const W = PESO_HORMIGON * A * h + d.pesoEspecifico * Math.max(tierras.izquierda, tierras.derecha) * Math.max(0, A - g.areaMuros);
  const x = resultanteComun(D, g);
  for (let k = 0; k < D.nb; k++) {
    x[5 * k + 1]! += h * x[5 * k + 3]!;
    x[5 * k + 2]! += h * x[5 * k + 4]!;
  }
  let llamadas = 0;
  /** Las cargas de una lista: N y los dos momentos con sus signos pésimos; la fuerza horizontal, la mayor. */
  const cargas = (lista: DemandasCorrida["geo"]) =>
    D.partes(x, 5, lista).flatMap((c) => {
      const S = c.estatica;
      const Am = c.sismo ?? [0, 0, 0, 0, 0];
      const sg = (i: number) => (Am[i] ? [S[i]! + Am[i]!, S[i]! - Am[i]!] : [S[i]!]);
      const H = Math.hypot(Math.abs(S[3]!) + Am[3]!, Math.abs(S[4]!) + Am[4]!);
      return sg(0).flatMap((N) => sg(1).flatMap((Qu) => sg(2).map((Qn) => ({ comb: c.comb, situacion: c.situacion, N, Qu, Qn, H }))));
    });
  const donde = `${m2(g.Lu)} × ${m2(g.Ln)} m`;
  // ── El terreno ──
  if (d.tensionAdmisible === undefined) pendientes.push({ motivo: "sin la tensión admisible del terreno (obra.terreno.tensionAdmisible), la zapata no se comprueba frente a él" });
  else
    for (const c of cargas(D.geo)) {
      llamadas++;
      const Nt = c.N + W;
      if (!(c.N > 0)) {
        const gm = c.situacion === "GEO-SIS" ? 1.2 : 1.8;
        fila({ id: "comun:levantamiento", descripcion: "El muro entero tira de su zapata: la tracción, con el peso de la zapata y de sus tierras", articulo: "CTE DB SE-C 2.4.2.2", aprovechamiento: (gm * -c.N) / (0.9 * W), comb: c.comb, grupo: "vuelos", valor: `${m1(gm)}·T = ${m1(gm * -c.N)} kN`, limite: `0,9·W = ${m1(0.9 * W)} kN` }, () => ({ que: "comun", cual: "levantamiento", g, W, c, gm }));
        if (!(Nt > 0)) continue;
      }
      const adm = c.situacion === "GEO-SIS" ? (d.tensionAdmisibleSismo ?? d.tensionAdmisible) : d.tensionAdmisible;
      const [eu, en] = [Math.abs(c.Qu) / Nt, Math.abs(c.Qn) / Nt];
      fila({ id: "comun:vuelco-u", descripcion: `Vuelco según el primer tramo del muro (${donde})`, articulo: "CTE DB SE-C 4.4.1", aprovechamiento: (4 * eu) / g.Lu, comb: c.comb, grupo: "vuelos", valor: `e = ${m2(eu)} m`, limite: `L/4 = ${m2(g.Lu / 4)} m` }, () => ({ que: "comun", cual: "vuelco-u", g, W, c }));
      fila({ id: "comun:vuelco-n", descripcion: `Vuelco a través del primer tramo del muro (${donde})`, articulo: "CTE DB SE-C 4.4.1", aprovechamiento: (4 * en) / g.Ln, comb: c.comb, grupo: "vuelos", valor: `e = ${m2(en)} m`, limite: `L/4 = ${m2(g.Ln / 4)} m` }, () => ({ que: "comun", cual: "vuelco-n", g, W, c }));
      const [Le, Be] = [g.Lu - 2 * eu, g.Ln - 2 * en];
      const qb = Le > 0 && Be > 0 ? Nt / (Le * Be) : Infinity;
      fila({ id: "comun:presion", descripcion: `Presión sobre el terreno (${donde}, sobre el área equivalente)`, articulo: "CTE DB SE-C 4.3.1.3", aprovechamiento: qb / adm, comb: c.comb, grupo: "vuelos", valor: `${m1(qb)} kPa`, limite: `${m1(adm)} kPa` }, () => ({ que: "comun", cual: "presion", g, W, c, adm }));
      // R5 (F14): γR de la situación (CTE DB SE-C, tabla 2.1: 1,5; con sismo, 1,1)
      const gR = coeficientesTerreno(c.situacion);
      fila({ id: "comun:deslizamiento", descripcion: "Deslizamiento", articulo: "CTE DB SE-C 4.4.1 (tabla 2.1)", aprovechamiento: (gR.deslizamiento * c.H) / (d.rozamiento * Nt), comb: c.comb, grupo: "vuelos", valor: `H = ${m1(c.H)} kN`, limite: `μ·N/${gR.textoDeslizamiento} = ${m1((d.rozamiento * Nt) / gR.deslizamiento)} kN` }, () => ({ que: "comun", cual: "deslizamiento", g, W, c }));
    }
  const rigida = v <= 2 * h + 1e-9;
  if (!op.soloTerreno) {
    // ── El hormigón ──
    let q = 0;
    let comb = "";
    let manda: { N: number; Qu: number; Qn: number; conPeso: boolean } | undefined;
    const suyo = (cual: "tirante" | "flexion" | "cortante" | "interior" | "interior-cortante") => (): OrigenComun => ({ que: "comunHormigon", cual, q, g, W, c: manda!, v, t: D.espesor });
    for (const c of cargas(D.elu)) {
      llamadas++;
      if (!(c.N > 0)) continue;
      // La presión neta, uniforme sobre el área equivalente; si la resultante de lo del muro sale de
      // la losa y con su peso no, la total (sin descontar el peso), del lado seguro
      const area = (N: number) => {
        const [Le, Be] = [g.Lu - (2 * Math.abs(c.Qu)) / N, g.Ln - (2 * Math.abs(c.Qn)) / N];
        return Le > 0 && Be > 0 ? Le * Be : 0;
      };
      let p = area(c.N) > 0 ? c.N / area(c.N) : 0;
      const conPeso = !p;
      if (!p && area(c.N + W) > 0) p = (c.N + W) / area(c.N + W);
      if (!p) {
        fila({ id: "comun:equilibrio", descripcion: "La resultante de cálculo cae fuera de la zapata", articulo: "CTE DB SE-C 4.4.1", aprovechamiento: Infinity, comb: c.comb, grupo: "vuelos" }, () => ({ que: "comun", cual: "equilibrio", g, W, c }));
        continue;
      }
      if (p > q) [q, comb, manda] = [p, c.comb, { N: c.N, Qu: c.Qu, Qn: c.Qn, conPeso }];
    }
    const t = D.espesor;
    if (q > 0 && v > 1e-9) {
      if (rigida) {
        const Td = (q * v * (v / 2 + 0.25 * t)) / (0.85 * (dInf / 1000));
        fila({ id: "comun:tirante-vuelo", descripcion: `Armadura inferior en el vuelo (biela y tirante; ${m2(v)} m)`, articulo: "CE Anejo 19 §6.5 (EHE-08 58.4.1.1)", aprovechamiento: (Td * 1000) / (AsInf * fydT), comb, grupo: "transversal", valor: `Td = ${m1(Td)} kN/m`, limite: `As·fyd = ${m1((AsInf * fydT) / 1000)} kN/m` }, suyo("tirante"));
      } else {
        const Md = (q * (v + 0.15 * t) ** 2) / 2;
        const r = momentoResistente(AsInf, 1000, dInf, conc.fcd, fyd);
        fila({ id: "comun:flexion-vuelo", descripcion: `Flexión del vuelo (a 0,15·t dentro de la cara; ${m2(v)} m)`, articulo: "CE Anejo 19 §6.1", aprovechamiento: r.sobrearmada ? Infinity : Md / Math.max(r.MRd, 1e-9), comb, grupo: r.sobrearmada ? "canto" : "transversal", valor: `MEd = ${m1(Md)} kN·m/m`, limite: `MRd = ${m1(r.MRd)} kN·m/m` }, suyo("flexion"));
        if (v > dInf / 1000) {
          const Vd = q * (v - dInf / 1000);
          const VRd = cortanteResistente(1000, dInf, AsInf / (1000 * dInf), d.fck);
          fila({ id: "comun:cortante-vuelo", descripcion: "Cortante del vuelo, a un canto útil de la cara", articulo: "CE Anejo 19 §6.2.2", aprovechamiento: Vd / VRd, comb, grupo: "canto", valor: `VEd = ${m1(Vd)} kN/m`, limite: `VRd,c = ${m1(VRd)} kN/m` }, suyo("cortante"));
        }
      }
    }
    if (q > 0 && g.luz > 1e-9) {
      // Entre los muros: una franja biapoyada en la menor luz libre, cargada por el terreno hacia arriba
      const Md = (q * g.luz * g.luz) / 8;
      if (sup) {
        const r = momentoResistente(areaPorMetro(sup), 1000, dSup, conc.fcd, fyd);
        fila({ id: "comun:interior-superior", descripcion: `Entre los muros (luz libre de ${m2(g.luz)} m): la armadura superior`, articulo: "CE Anejo 19 §6.1", aprovechamiento: r.sobrearmada ? Infinity : Md / Math.max(r.MRd, 1e-9), comb, grupo: r.sobrearmada ? "canto" : "superior", valor: `MEd = ${m1(Md)} kN·m/m`, limite: `MRd = ${m1(r.MRd)} kN·m/m` }, suyo("interior"));
      } else {
        const Mcr = (((0.7 * conc.fctm) / 1.5) * 1000 * h * h) / 6;
        fila({ id: "comun:interior-superior", descripcion: `Entre los muros (luz libre de ${m2(g.luz)} m): la cara superior, sin armadura`, articulo: "CE Anejo 19 §12.6.1", aprovechamiento: Md / Mcr, comb, grupo: "superior", valor: `MEd = ${m1(Md)} kN·m/m`, limite: `fctd·h²/6 = ${m1(Mcr)} kN·m/m` }, suyo("interior"));
      }
      const dc = sup ? dSup : dInf;
      if (g.luz / 2 > dc / 1000) {
        const Vd = q * (g.luz / 2 - dc / 1000);
        const VRd = cortanteResistente(1000, dc, sup ? areaPorMetro(sup) / (1000 * dc) : 0, d.fck);
        fila({ id: "comun:interior-cortante", descripcion: "Entre los muros: el cortante a un canto útil de su cara", articulo: "CE Anejo 19 §6.2.2", aprovechamiento: Vd / VRd, comb, grupo: "canto", valor: `VEd = ${m1(Vd)} kN/m`, limite: `VRd,c = ${m1(VRd)} kN/m` }, suyo("interior-cortante"));
      }
    }
    // Cuantías y separaciones
    const asMin = Math.max(asMinRectangular(1000, h * 1000, conc.fctm, fyd), cuantiaGeometrica(d.fyk) * 1000 * h * 1000);
    for (const [k, b] of [["transversal", bt], ["longitudinal", bl]] as const) {
      fila({ id: `cuantia-min-${k}`, descripcion: `Cuantía mínima de la armadura inferior (${k})`, articulo: "CE Anejo 19 §9.2.1.1 y §9.3.1.1", aprovechamiento: asMin / areaPorMetro(b), grupo: k, valor: `${areaPorMetro(b).toFixed(0)} mm²/m`, limite: `${asMin.toFixed(0)} mm²/m` }, () => ({ que: "cuantia", barras: b, geometrica: true }));
      fila({ id: `separacion-${k}`, descripcion: `Separación de la armadura inferior (${k})`, articulo: "CE Anejo 19 §9.3.1.1", aprovechamiento: b.separacion / S_MAX, grupo: k, valor: `${b.separacion} mm`, limite: `${S_MAX} mm` }, () => ({ que: "separacion", s: b.separacion }));
    }
    if (sup) fila({ id: "separacion-superior", descripcion: "Separación de la armadura superior", articulo: "CE Anejo 19 §9.3.1.1", aprovechamiento: sup.separacion / S_MAX, grupo: "superior", valor: `${sup.separacion} mm`, limite: `${S_MAX} mm` }, () => ({ que: "separacion", s: sup.separacion }));
    fila({ id: "comun:predimensionado", descripcion: "La zapata común se comprueba como sólido rígido, con la presión uniforme sobre el área equivalente: es un predimensionado (la losa, en el modelo como losa de cimentación)", articulo: "—", aprovechamiento: 0, estado: "neutral", informativa: true, grupo: "canto" }, () => ({ que: "dato" }));
  }
  const lista = [...filas.values()];
  return { muro: D.muro, cumple: !pendientes.length && lista.length > 0 && !lista.some((f) => f.estado === "fail"), filas: lista, pendientes, rigida, modos: [], secciones: [], centradoras: [], juntas: [], llamadas };
}

/** Propone la zapata común de un muro: el menor canto de la tabla con el que, con el menor vuelo que pide el terreno, es rígida (si se piden) y cumple con alguna armadura. */
export function proponerComun(D: DemandasCorrida, previa: ZapataCorrida | undefined, d: DatosZapata): PropuestaCorrida {
  if (d.tensionAdmisible === undefined) return { zapata: null, comprobacion: null, probados: 0, motivo: "sin la tensión admisible del terreno no se propone" };
  if (!geometriaComun(D, 0)) return { zapata: null, comprobacion: null, probados: 0, motivo: "la zapata común es para un muro que encierra un recinto (tres tramos o más)" };
  const base: ZapataCorrida = { ...(previa?.material !== undefined ? { material: previa.material } : {}), ...(previa?.tierras !== undefined ? { tierras: previa.tierras } : {}) };
  // Lo que ha puesto el usuario: una tabla de un solo puesto
  const todas = tablaBarrasZapata();
  const T = { transversal: tablaDe(previa, "inferior.transversal", todas), longitudinal: tablaDe(previa, "inferior.longitudinal", todas), superior: tablaDe(previa, "superior", todas) };
  const suyo = fijaDe<number>(previa, "comun.vuelo");
  let probados = 0;
  let ultimo: ComprobacionCorrida | null = null;
  let motivo = "ningún canto de la tabla cumple";
  const con = (h: number, k: number, it: number, is: number): CorridaCompleta => ({ ...base, comun: { vuelo: suyo ?? redondo(k * PASO) }, h, inferior: { transversal: T.transversal[Math.min(it, T.transversal.length - 1)]!, longitudinal: T.longitudinal[Math.min(it, T.longitudinal.length - 1)]! }, ...(is >= 0 ? { superior: T.superior[is]! } : {}) });
  const [k0, kMax] = [Math.round(VUELO_MINIMO / PASO), Math.round(VUELO_MAXIMO / PASO)];
  const nBarras = Math.max(T.transversal.length, T.longitudinal.length);
  for (const h of tablaDe(previa, "h", CANTOS)) {
    const vale = (k: number) => {
      probados++;
      return !comprobarComun(D, con(h, k, 0, -1), d, { soloTerreno: true }).filas.some((f) => f.estado === "fail");
    };
    let hi = k0;
    if (suyo === undefined && !vale(k0)) {
      if (!vale(kMax)) {
        motivo = `con h = ${m2(h)} m el terreno no cumple ni con ${m2(VUELO_MAXIMO)} m de vuelo`;
        continue;
      }
      let lo = k0;
      hi = kMax;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (vale(mid)) hi = mid;
        else lo = mid;
      }
    }
    if ((d.rigidas ?? DATOS_ARMADO.zapatasRigidas) && (suyo ?? hi * PASO) > 2 * h + 1e-9) {
      motivo = `con h = ${m2(h)} m no es rígida`;
      continue;
    }
    let [it, is] = [0, T.superior.length === 1 ? 0 : -1];
    let c: ComprobacionCorrida;
    for (;;) {
      probados++;
      c = comprobarComun(D, con(h, hi, it, is), d);
      const falla = (g: FilaCorrida["grupo"]) => c.filas.some((f) => f.estado === "fail" && f.grupo === g);
      if (falla("vuelos") || falla("canto")) break;
      if ((falla("transversal") || falla("longitudinal")) && it < nBarras - 1) it++;
      else if (falla("superior") && is < T.superior.length - 1) is++;
      else break;
    }
    ultimo = c;
    const f = c.filas.find((x) => x.estado === "fail");
    if (f) {
      motivo = `con h = ${m2(h)} m no cumple «${f.descripcion}»`;
      continue;
    }
    return { zapata: conMarcas(con(h, hi, it, is), previa), comprobacion: c, probados };
  }
  return { zapata: null, comprobacion: ultimo, probados, motivo: motivoConFijas(motivo, previa) };
}
