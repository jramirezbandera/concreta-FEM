// Ley de momentos del vano y cobertura del refuerzo — lo que dibuja la vista
// «Vano» del lienzo de Forjados. CE Anejo 19 §9.2.1.3 (decalaje) y §8.4.4 (lb).
// Unidades: mm, kNm.
//
// El módulo no pregunta la carga: sólo los dos momentos de cálculo, Md+ en el
// vano y |M−| en el apoyo. Con ellos se SUPONE la ley de una carga uniforme,
// una parábola, que pasa por esos valores según el tipo de vano:
//
//   biapoyado           M(0) = M(L) = 0            máximo = Md+
//   continuo interior   M(0) = M(L) = −|M−|        máximo = Md+, en el centro
//   continuo extremo    M(0) = 0 (apoyo de fachada), M(L) = −|M−|, máximo = Md+
//   voladizo            M(0) = −|M−| (arranque), M(L) = 0 (punta), sin positivo
//
// Todas se escriben igual, M(ξ) = Mizq·(1−ξ) + Mder·ξ + 4·m0·ξ·(1−ξ), con
// ξ = x/L y m0 el momento isostático q·L²/8 que hace que el máximo sea Md+.
//
// La cobertura es la de siempre: donde la ley pasa del momento resistente de
// la armadura BASE sola hace falta el refuerzo, y la barra se prolonga el
// decalaje a_l y su longitud de anclaje a cada lado del corte. a_l = d sin
// armadura de cortante y z·cotθ/2 con ella (z = 0,9·d y cotθ = 2, los
// mismos del cortante del motor). lb es lb,rqd, la misma que el módulo da en
// sus filas de anclaje. Todo es TEÓRICO: el plano manda.
//
// Y el anclaje en los apoyos, que no depende de la ley supuesta sino de la
// armadura, de Md+ y de VEd (CE Anejo 19, comprobado en el BOE el 2026-09-26):
//
//   apoyo extremo     abajo: llega ≥ β2·As del vano (§9.2.1.4(1), β2 = 0,25; en
//                     losa biapoyada, además, la mitad de la calculada para
//                     Md+, §9.3.1.2(1)) y se ancla lbd desde
//                     la cara para FEd = |VEd|·a_l/z (9.3). Arriba: la sección
//                     resiste el empotramiento parcial, ≥ 0,15·Mmáx del vano
//                     (§9.2.1.2(1); en losa, §9.3.1.2(2), y llega 0,2·L).
//   apoyo intermedio  abajo: el mismo β2 y ≥ 10Ø pasada la cara (§9.2.1.5).
//   arranque de un    arriba: la armadura va hacia el vano de atrás al menos lb.
//   voladizo
//
// Los nervios del reticular se arman como vigas (§9.2) y la losa maciza como
// losa (§9.3, con a_l = d por §9.3.1.1(4)).

import { type ForjadosInputs, type ForjadosTipoVano } from '../../data/defaults.ts';
import { getConcrete, getFyd } from '../../data/materials.ts';
import { COT_THETA_CORTANTE } from '../../data/factors.ts';
import { computeAnchorage, fctmAdherencia, type ForjadosResult } from './rcSlabs.ts';
import { solveRectangular, solveTSection } from './rcTSection.ts';

export interface TramoRefuerzo {
  /** La ley pasa del MRd de la base sola: ahí hace falta refuerzo. */
  necesario: boolean;
  /** Hay refuerzo tecleado para esa zona. */
  tecleado: boolean;
  /** Ø del refuerzo tecleado, mm (0 si no hay). */
  phi: number;
  /** Tramo donde la ley pasa del MRd de la base, mm desde el apoyo izquierdo.
   *  En un apoyo, uno de los dos extremos es el eje del apoyo. */
  corte: [number, number];
  /** Extremos teóricos de la barra, mm desde el apoyo izquierdo: el corte más
   *  a_l + lb hacia el vano, recortado a [0, L]. En un apoyo la barra sigue
   *  en el vano contiguo, que el módulo no conoce. */
  desde: number;
  hasta: number;
  /** El corte más a_l + lb se sale del vano: la barra llega al apoyo y hay
   *  que anclarla allí. */
  llegaAlApoyo: boolean;
  /** Decalaje, mm. */
  al: number;
  /** lb,rqd del refuerzo, mm (0 si no hay refuerzo tecleado). */
  lb: number;
}

export interface AnclajeInferior {
  /** Armadura inferior que llega al apoyo: mm² en reticular, mm²/m en losa. */
  As: number;
  /** β·As, y β: 0,25 de la As dispuesta en el vano o, si pide más en losa
   *  biapoyada, 0,5 de la As calculada para Md+. */
  AsMin: number;
  beta: number;
  cumple: boolean;
  /** Llega también el refuerzo de vano (su barra alcanza el apoyo). */
  refuerzoLlega: boolean;
  /** Ø mayor de lo que llega, mm. */
  phi: number;
  /** Fuerza a anclar en un apoyo extremo (9.3), kN; 0 en uno intermedio. */
  FEd: number;
  /** Longitud de anclaje pasada la cara del apoyo, mm: lbd para FEd en el
   *  extremo; 10Ø en el intermedio. */
  lbd: number;
}

export interface AnclajeSuperior {
  /** MRd de la base superior sola y el mínimo que pide el empotramiento
   *  parcial (0,15·Mmáx del vano), kNm. Sólo en apoyos extremos. */
  MRd: number;
  MRdMin: number;
  cumple: boolean;
  /** Losa: hasta dónde se prolonga desde la cara, 0,2·L (mm); 0 si no aplica. */
  prolongacion: number;
  /** Arranque del voladizo: lb,rqd hacia el vano de atrás, mm (0 si no aplica). */
  lbAtras: number;
  phi: number;
}

export interface AnclajeApoyo {
  lado: 'izq' | 'der';
  tipo: 'extremo' | 'intermedio' | 'arranque';
  inferior: AnclajeInferior | null;
  superior: AnclajeSuperior | null;
}

export interface LeyVano {
  tipo: ForjadosTipoVano;
  /** Luz, mm. */
  L: number;
  /** Momentos en los apoyos (negativos: tracción arriba) y momento isostático, kNm. */
  Mizq: number;
  Mder: number;
  m0: number;
  /** Máximo positivo de la ley (0 en voladizo), kNm. */
  Mmax: number;
  /** Momento resistente de la armadura base sola, kNm. */
  MRdBaseVano: number;
  MRdBaseApoyo: number;
  /** Momento resistente con el refuerzo (el del motor), kNm. */
  MRdVano: number;
  MRdApoyo: number;
  /** Refuerzo inferior; null en voladizo, que no tiene momento positivo. */
  vano: TramoRefuerzo | null;
  /** Refuerzo superior en cada apoyo; null donde la ley no tiene momento negativo. */
  apoyoIzq: TramoRefuerzo | null;
  apoyoDer: TramoRefuerzo | null;
  /** Anclaje en cada apoyo (la punta de un voladizo no es apoyo). */
  anclajes: AnclajeApoyo[];
}

/** M(ξ), kNm. Positivo = tracción abajo. */
export function momentoEn(ley: LeyVano, xi: number): number {
  return ley.Mizq * (1 - xi) + ley.Mder * xi + 4 * ley.m0 * xi * (1 - xi);
}

/** Valores de ξ en [0, 1] donde M(ξ) = objetivo, ordenados. */
function raices(ley: LeyVano, objetivo: number): number[] {
  const a = ley.Mizq;
  const b = -ley.Mizq + ley.Mder + 4 * ley.m0;
  const c = -4 * ley.m0;
  const tol = 1e-9;
  let r: number[];
  if (Math.abs(c) < 1e-12) {
    r = Math.abs(b) < 1e-12 ? [] : [(objetivo - a) / b];
  } else {
    const disc = b * b - 4 * c * (a - objetivo);
    if (disc < 0) return [];
    const q = Math.sqrt(disc);
    r = [(-b - q) / (2 * c), (-b + q) / (2 * c)];
  }
  return r.filter((x) => x >= -tol && x <= 1 + tol).map((x) => Math.min(1, Math.max(0, x))).sort((p, q) => p - q);
}

/** Extremos de la ley según el tipo de vano. */
function extremos(tipo: ForjadosTipoVano, Mv: number, Ma: number): { Mizq: number; Mder: number; m0: number } {
  switch (tipo) {
    case 'biapoyado':
      return { Mizq: 0, Mder: 0, m0: Mv };
    case 'continuo-interior':
      return { Mizq: -Ma, Mder: -Ma, m0: Mv + Ma };
    case 'continuo-extremo': {
      // Con M(0) = 0 y M(1) = −Ma el máximo vale (q − Ma)²/(4q), q = 4·m0.
      // Igualado a Mv: q = Ma + 2·Mv + 2·√(Mv·(Mv + Ma)), la raíz que deja
      // el máximo dentro del vano.
      const q = Ma + 2 * Mv + 2 * Math.sqrt(Mv * (Mv + Ma));
      return { Mizq: 0, Mder: -Ma, m0: q / 4 };
    }
    case 'voladizo':
      // M(ξ) = −Ma·(1 − ξ)²: arranque a la izquierda, punta a la derecha.
      return { Mizq: -Ma, Mder: 0, m0: Ma / 4 };
  }
}

/** a_l del Anejo 19 §9.2.1.3: d sin armadura de cortante, z·cotθ/2 con ella. */
function decalaje(d: number, conCercos: boolean): number {
  return conCercos ? (0.9 * d * COT_THETA_CORTANTE) / 2 : d;
}

export function leyDelVano(inp: ForjadosInputs, result: ForjadosResult): LeyVano | null {
  if (!result.valid) return null;
  const tipo = inp.tipoVano as ForjadosTipoVano;
  const L = inp.spanLength as number;
  const h = inp.h as number;
  const cover = inp.cover as number;
  const Mv = Math.abs(inp.vano_Md as number);
  const Ma = Math.abs(inp.apoyo_Md as number);
  const mat = getConcrete(inp.fck as number);
  const fyd = getFyd(inp.fyk as number);
  const reticular = result.variant === 'reticular';
  const conCercos = inp.stirrupsEnabled as boolean;
  const cercoV = conCercos ? (inp.vano_stirrupDiam as number) : 0;
  const cercoA = conCercos ? (inp.apoyo_stirrupDiam as number) : 0;

  // MRd de la base sola: su capa es la exterior, así que su canto útil no
  // depende de que haya refuerzo o no.
  const phiBaseInf = (reticular ? inp.base_inf_barDiam : inp.base_inf_phi_mac) as number;
  const phiBaseSup = (reticular ? inp.base_sup_barDiam : inp.base_sup_phi_mac) as number;
  const dBaseV = h - cover - cercoV - phiBaseInf / 2;
  const dBaseA = h - cover - cercoA - phiBaseSup / 2;
  const MRdBaseVano = reticular
    ? solveTSection(result.bEff, inp.bWeb as number, inp.hFlange as number, dBaseV, result.vano.AsBase, mat.fcd, fyd).MRd
    : solveRectangular(1000, dBaseV, result.vano.AsBase, mat.fcd, fyd).MRd;
  const MRdBaseApoyo = solveRectangular(reticular ? (inp.bWeb as number) : 1000, dBaseA, result.apoyo.AsBase, mat.fcd, fyd).MRd;

  // Refuerzo tecleado de cada zona
  const refV = reticular
    ? { tecleado: (inp.refuerzo_vano_inf_nBars as number) > 0 && (inp.refuerzo_vano_inf_barDiam as number) > 0, phi: inp.refuerzo_vano_inf_barDiam as number }
    : { tecleado: (inp.refuerzo_vano_inf_phi_mac as number) > 0 && (inp.refuerzo_vano_inf_s_mac as number) > 0, phi: inp.refuerzo_vano_inf_phi_mac as number };
  const refA = reticular
    ? { tecleado: (inp.refuerzo_apoyo_sup_nBars as number) > 0 && (inp.refuerzo_apoyo_sup_barDiam as number) > 0, phi: inp.refuerzo_apoyo_sup_barDiam as number }
    : { tecleado: (inp.refuerzo_apoyo_sup_phi_mac as number) > 0 && (inp.refuerzo_apoyo_sup_s_mac as number) > 0, phi: inp.refuerzo_apoyo_sup_phi_mac as number };
  const fctmB = fctmAdherencia(inp.fck as number);
  const lbV = refV.tecleado ? computeAnchorage(refV.phi, fctmB, fyd, 'inf', h).lb_rqd : 0;
  const lbA = refA.tecleado ? computeAnchorage(refA.phi, fctmB, fyd, 'sup', h).lb_rqd : 0;
  // En la losa de menos de 200 mm los cercos no cuentan: el decalaje es d.
  const cercosCuentan = result.VRds > 0;
  const alV = decalaje(result.vano.d, cercosCuentan);
  const alA = decalaje(result.apoyo.d, cercosCuentan);

  const { Mizq, Mder, m0 } = extremos(tipo, Mv, Ma);
  const ley: LeyVano = {
    tipo, L, Mizq, Mder, m0, Mmax: 0,
    MRdBaseVano, MRdBaseApoyo, MRdVano: result.vano.MRd, MRdApoyo: result.apoyo.MRd,
    vano: null, apoyoIzq: null, apoyoDer: null, anclajes: [],
  };

  // Máximo positivo: el vértice de la parábola, si cae dentro del vano.
  const b = -Mizq + Mder + 4 * m0;
  const xiV = m0 > 0 ? Math.min(1, Math.max(0, b / (8 * m0))) : 0;
  ley.Mmax = Math.max(0, momentoEn(ley, xiV));

  if (tipo !== 'voladizo') {
    const necesario = ley.Mmax > MRdBaseVano + 1e-9;
    const tramo: TramoRefuerzo = {
      necesario, tecleado: refV.tecleado, phi: refV.tecleado ? refV.phi : 0,
      corte: [xiV * L, xiV * L], desde: xiV * L, hasta: xiV * L, llegaAlApoyo: false, al: alV, lb: lbV,
    };
    if (necesario) {
      const r = raices(ley, MRdBaseVano);
      const c0 = (r[0] ?? 0) * L;
      const c1 = (r[r.length - 1] ?? 1) * L;
      tramo.corte = [c0, c1];
      const ext = alV + lbV;
      tramo.desde = Math.max(0, c0 - ext);
      tramo.hasta = Math.min(L, c1 + ext);
      tramo.llegaAlApoyo = c0 - ext < 0 || c1 + ext > L;
    }
    ley.vano = tramo;
  }

  const tramoApoyo = (lado: 'izq' | 'der'): TramoRefuerzo | null => {
    const Mextremo = lado === 'izq' ? Mizq : Mder;
    if (Mextremo >= 0) return null;
    const eje = lado === 'izq' ? 0 : L;
    const necesario = -Mextremo > MRdBaseApoyo + 1e-9;
    const tramo: TramoRefuerzo = {
      necesario, tecleado: refA.tecleado, phi: refA.tecleado ? refA.phi : 0,
      corte: [eje, eje], desde: eje, hasta: eje, llegaAlApoyo: false, al: alA, lb: lbA,
    };
    if (necesario) {
      const r = raices(ley, -MRdBaseApoyo);
      const ext = alA + lbA;
      if (lado === 'izq') {
        const c = (r[0] ?? 1) * L;
        tramo.corte = [0, c];
        tramo.desde = 0;
        tramo.hasta = Math.min(L, c + ext);
        tramo.llegaAlApoyo = c + ext > L;
      } else {
        const c = (r[r.length - 1] ?? 0) * L;
        tramo.corte = [c, L];
        tramo.desde = Math.max(0, c - ext);
        tramo.hasta = L;
        tramo.llegaAlApoyo = c - ext < 0;
      }
    }
    return tramo;
  };
  ley.apoyoIzq = tramoApoyo('izq');
  ley.apoyoDer = tramoApoyo('der');

  // ── Anclaje en los apoyos ──────────────────────────────────────────────
  const tipos: Record<ForjadosTipoVano, [AnclajeApoyo['tipo'] | null, AnclajeApoyo['tipo'] | null]> = {
    biapoyado: ['extremo', 'extremo'],
    'continuo-extremo': ['extremo', 'intermedio'],
    'continuo-interior': ['intermedio', 'intermedio'],
    voladizo: ['arranque', null],
  };
  // §9.2.1.4(1) y §9.2.1.5(1) hablan de la armadura dispuesta en el vano;
  // §9.3.1.2(1), de la calculada: reforzar el centro no obliga a llevar más al
  // apoyo. Si Md+ no cabe con la fibra neutra límite, se queda en la dispuesta.
  const fcdV = mat.fcd * 1000 * result.vano.d;                          // N
  const mu = (Mv * 1e6) / (fcdV * result.vano.d);
  const AsCalc = 1 - 2 * mu > 0
    ? Math.min((fcdV * (1 - Math.sqrt(1 - 2 * mu))) / fyd, result.vano.As)
    : result.vano.As;
  const mitad = !reticular && tipo === 'biapoyado' && 0.5 * AsCalc > 0.25 * result.vano.As;
  const beta = mitad ? 0.5 : 0.25;
  const AsMin = mitad ? 0.5 * AsCalc : 0.25 * result.vano.As;
  const zV = 0.9 * result.vano.d;
  const VEd = Math.abs(inp.VEd as number);
  (['izq', 'der'] as const).forEach((lado, i) => {
    const t = tipos[tipo][i];
    if (!t) return;
    const anc: AnclajeApoyo = { lado, tipo: t, inferior: null, superior: null };
    if (t === 'extremo' || t === 'intermedio') {
      const v = ley.vano;
      const refuerzoLlega = !!(v && v.necesario && v.tecleado && (lado === 'izq' ? v.desde <= 1e-6 : v.hasta >= L - 1e-6));
      const As = result.vano.AsBase + (refuerzoLlega ? result.vano.AsRef : 0);
      const phi = Math.max(phiBaseInf, refuerzoLlega ? refV.phi : 0);
      let FEd = 0;
      let lbd = 10 * phi;
      if (t === 'extremo') {
        // (9.3) sin axil; la barra trabaja a FEd/As, nunca más que fyd.
        FEd = (VEd * alV) / zV;
        const sigma = Math.min(fyd, As > 0 ? (FEd * 1000) / As : fyd);
        const a = computeAnchorage(phi, fctmB, fyd, 'inf', h, sigma);
        lbd = Math.max(a.lb_rqd, a.lb_min);
      }
      anc.inferior = { As, AsMin, beta, cumple: As >= AsMin - 1e-9, refuerzoLlega, phi, FEd, lbd };
    }
    if (t === 'extremo') {
      const MRdMin = 0.15 * ley.Mmax;
      // En el biapoyado los apoyos son los dos extremos: el refuerzo superior
      // tecleado está ahí. En el continuo extremo va en el apoyo intermedio.
      const MRd = tipo === 'biapoyado' ? result.apoyo.MRd : MRdBaseApoyo;
      anc.superior = {
        MRd, MRdMin, cumple: MRd >= MRdMin - 1e-9,
        prolongacion: reticular ? 0 : 0.2 * L, lbAtras: 0, phi: phiBaseSup,
      };
    }
    if (t === 'arranque') {
      const phi = Math.max(phiBaseSup, refA.tecleado ? refA.phi : 0);
      anc.superior = {
        MRd: 0, MRdMin: 0, cumple: true, prolongacion: 0,
        lbAtras: computeAnchorage(phi, fctmB, fyd, 'sup', h).lb_rqd, phi,
      };
    }
    ley.anclajes.push(anc);
  });
  return ley;
}
