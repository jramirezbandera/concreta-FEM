// Micropilotes — Guía Fomento 2005 (cap. 3) + CE Anejo 22 §6.2
// All shaft + structural checks. Single-pile design.
//
// Discretización: 50 segmentos uniformes a lo largo de la longitud L.
// Estratos: espesores secuenciales medidos DESDE LA RASANTE (z=0 en la
//   superficie del terreno, positivo hacia abajo). Esta es la convención
//   que usa el estudio geotécnico, así que el usuario teclea el perfil tal
//   y como se lo entregan. El motor descarta el tramo de suelo por encima
//   de la cabeza (no aporta rozamiento al fuste) y σv arranca en 0 EN LA
//   CABEZA — replica la hoja Excel de referencia, que ignora el aporte de
//   sobrecarga del suelo no movilizado por el pilote.
// Localizador de estrato: usa el FONDO del segmento (no el centroide) — así
//   se reproduce la discretización exacta de la hoja Excel: cuando un
//   segmento cruza una frontera de estrato, sus propiedades se asignan al
//   estrato en que cae el fondo.
//
// Referencias:
//   Guía Fomento cap. 3.4 — Carga teórica de hundimiento por fuste
//   Guía Fomento cap. 3.5 — Carga empírica de hundimiento por fuste
//   Guía Fomento cap. 3.6 — Tope estructural
//   Guía Fomento cap. 3.7 — Empujes horizontales y longitud ficticia
//   Guía Fomento cap. 3.8 — Conexión con encepado
//   Guía Fomento Tablas 3.5/3.6/3.7/A-5.1 — Factores Fe, Fc/Fφ, Fr, eg_min
//   CE Anejo 22 §6.2.5 / §6.2.6 — Flexión y cortante de la sección tubular

import { FH_BROMS, roturaHorizontalBroms, type Broms } from './micropilesBroms.ts';
import { type MicropilesInputs, type SoilLayer } from '../../data/defaults.ts';
import {
  FACTORS_BY_APPLICATION,
  esCamisaParcial,
  feEjecucion,
  FR_BY_DURATION,
  FU_FLEXION,
  unionTubo,
  MU_BY_EFFORT,
  classifyCircularHollow,
  getCorrosionRe,
  getMinStructuralCover,
  interpolateF,
  interpolateMe,
  presionInyeccionComputable,
  weldThroatMin,
  Z_MIN_PRESION_INYECCION,
  type SectionClass,
} from '../../data/micropileLookups.ts';
import { CUSTOM_TUBE_SENTINEL, resolveTubeGeometry } from '../../data/micropileTubes.ts';
import { computeBucklingCR, type BucklingNote } from './micropilesBuckling.ts';
import { makeCheckQty, toStatus, type CheckRow } from './types.ts';
import { dec } from '../units/format.ts';

export type { CheckRow } from './types.ts';

const GAMMA_W = 10;             // kN/m³ — peso específico del agua
const GAMMA_CONCRETE = 25;      // kN/m³ — peso específico del hormigón/lechada
const N_SEGMENTS = 50;          // discretización del fuste
const E_STEEL_MPA = 210_000;    // MPa — módulo elástico del acero (≈ 210 GPa)
const ALPHA_CC = 0.85;          // factor de larga duración del hormigón (EHE/EC2)
const FYD_CAP_GUIA = 400;       // MPa — tope fyd para Fa,h (Guía Fomento §3.6.2)

export interface SegmentResult {
  /** Profundidad absoluta del FONDO del tramo (m, positiva hacia abajo). */
  zAbs: number;
  /** Profundidad del fondo relativa al cabezal del micropilote (m). */
  zFromTop: number;
  /** Espesor del segmento (m). */
  dz: number;
  /** Estrato activo en este segmento (1..N). */
  layerIndex: number;
  /** Tensión vertical efectiva σv' (kPa) en el punto medio. */
  sigmaVeff: number;
  /** Tensión horizontal efectiva σh' (kPa) tras aporte de inyección. */
  sigmaHeff: number;
  /** rfc teórica unitaria en este segmento (kN/m²). */
  rfcTheoretical: number;
  /** rfc empírica unitaria en este segmento (kN/m²). */
  rfcEmpirical: number;
  /** Aporte acumulado de Rfc teórica hasta este segmento (kN). */
  RfcTheoreticalAcc: number;
  /** Aporte acumulado de Rfc empírica hasta este segmento (kN). */
  RfcEmpiricalAcc: number;
}

/**
 * Los pasos intermedios que el lienzo dibuja y la tabla no enseña: la vista
 * los lee de aquí en vez de repetir las fórmulas (y equivocarse aparte).
 */
export interface MicropilesDetalle {
  /** Factores de la Guía: Fc y Fφ, Fr, Fe (Tabla 3.5) y la unión del tubo en compresión, Fu,c (3.4), y en tracción, Fu,t (3.7). */
  Fc: number; Fphi: number; Fr: number; Fe: number; Fu: number; FuT: number;
  /** N/mm²: fcd = fck/1,5; fyd con el tope de 400 de la Guía; fyd sin tope (tracción). */
  fcd: number; fyd: number; fydRaw: number;
  /** mm: Ø exterior del tubo tras perder re por cada cara. */
  deNet: number;
  /** mm²: hormigón del bulbo (con el interior del tubo) y sólo el interior. */
  Ac: number; AcInterior: number;
  /** kN: Fc,h + Fa,h, y eso por R (antes de 1,2·Fe). */
  Npl: number; NplR: number;
  /** mm: recubrimiento mínimo de la Tabla 2.3. */
  rMin: number;
  /** Empujes: E0/EL, f (Tabla 3.8), me (Tabla 3.9), Md + Vd·(Lℓ + Lef), eso por me,
   *  si manda la sección de cabeza (Md + Vd·Lℓ), MEd (el mayor), Npl del tubo, n, ρ y MN,Rd. */
  E0EL: number; f: number; me: number; MEdRaw: number; MEdEmpotramiento: number; mandaCabeza: boolean; MEd: number; NplTubo: number; n: number; rho: number; MNRd: number;
  /** Lℓ: tramo libre sobre rasante (m), 0 con la cabeza enterrada; Fu,f de la unión (Guía A-4.1). */
  Llibre: number; FuF: number;
  /** Fondo de la camisa perdida bajo rasante (m): hasta ahí no hay fuste; null sin camisa. */
  zCamisa: number | null;
  /** Rotura horizontal del terreno (Guía §3.5, Broms); null sin cortante en cabeza. */
  broms: Broms | null;
  /** Arranque: μ, peso del bulbo (kN) y la curva μ·Rfc(z) + W(z)/1,2 por segmento (null en compresión). */
  mu: number; pesoBulbo: number; arranque: number[] | null;
}

export interface MicropilesResult {
  valid: boolean;
  error?: string;

  // Geometría
  length: number;                   // m — L bajo cabezal
  nSegments: number;
  segmentLength: number;            // m — dz máximo (se corta en cada cambio de estrato)
  segments: SegmentResult[];

  // Hundimiento por fuste
  RfcTheoretical: number;           // kN
  RfcEmpirical: number;             // kN
  RfcAdopted: number;               // kN — método elegido por el usuario
  ih: number;                       // utilización Nc,d / Rfc,d
  pulloutCapacity?: number;         // kN — Nd,arranque cuando hay tracción

  // Tope estructural
  dTotal: number;                   // mm — diámetro de perforación equivalente
  de: number;                       // mm — diámetro exterior tubo
  di: number;                       // mm — diámetro interior tubo
  coverAdopted: number;             // mm — recubrimiento estructural r adoptado (auto o manual)
  re: number;                       // mm — pérdida por corrosión radial
  As_y: number;                     // mm² — sección bruta
  As_d: number;                     // mm² — sección efectiva minorada
  Fc_h: number;                     // kN — aporte hormigón
  Fa_h: number;                     // kN — aporte acero
  R: number;                        // factor de pandeo
  crAdopted: number;                // CR de pandeo adoptado (auto o manual)
  crGoverning: string;              // estrato/tramo que gobierna el CR
  crHypotheses: BucklingNote[];     // hipótesis/notas del cálculo de pandeo (con severidad)
  Fe: number;                       // factor de ejecución
  Nc_rd: number;                    // kN — capacidad a compresión
  Tc_rd: number;                    // kN — capacidad a tracción
  ic: number;                       // utilización compresión
  it?: number;                      // utilización tracción (si aplica)

  // Conexión con encepado
  he: number;                       // cm — altura encepado
  hp: number;                       // cm — penetración tubular
  bc: number;                       // cm — anchura chapa
  t_chapa: number;                  // mm — espesor chapa
  eg: number;                       // mm — garganta soldadura
  eg_min: number;                   // mm — garganta mínima

  // Empujes horizontales (Guía 3.7)
  Le: number;                       // m — longitud elástica
  Lef: number;                      // m — longitud ficticia empotramiento
  Mpl_rd: number;                   // kNm — Mc,Rd = W·fy·Fu,f/γa (Guía A-4.1), Fu,f = 0,5
  Vpl_rd: number;                   // kN — cortante plástico resistente
  im: number;                       // utilización flexión
  iv: number;                       // utilización cortante
  /** Clasificación de la sección tubular post-corrosión (CE Anejo 22 Tabla 5.2). */
  sectionClass: SectionClass;

  // Asientos estimados (mm)
  settlementGranular: number;
  /** null sin qc: la Guía no da otra vía. */
  settlementCohesive: number | null;

  // Disposición en planta (Guía Fomento Fig. 3.6 + §3.10 + Tabla 3.10).
  // Concreta calcula un solo pilote; estos números son orientativos para
  // que el proyectista sepa a qué separación colocar los demás.
  spacingMin: number;          // m — 2D, separación mínima recomendada
  spacingMaxRec: number;       // m — min(5D, 1 m), máximo recomendado en encepado
  spacingForNoGroup: number;   // m — 4D, por encima del cual Tabla 3.10 no rige

  // Comprobaciones (CheckRow[] con artículos normativos)
  checks: CheckRow[];

  /** Intermedios para el lienzo; sólo en un resultado válido. */
  detalle?: MicropilesDetalle;
}

function invalid(error: string): MicropilesResult {
  return {
    valid: false, error,
    length: 0, nSegments: 0, segmentLength: 0, segments: [],
    RfcTheoretical: 0, RfcEmpirical: 0, RfcAdopted: 0, ih: 0,
    dTotal: 0, de: 0, di: 0, coverAdopted: 0, re: 0, As_y: 0, As_d: 0,
    Fc_h: 0, Fa_h: 0, R: 0, crAdopted: 0, crGoverning: '', crHypotheses: [],
    Fe: 0, Nc_rd: 0, Tc_rd: 0, ic: 0,
    he: 0, hp: 0, bc: 0, t_chapa: 0, eg: 0, eg_min: 0,
    Le: 0, Lef: 0, Mpl_rd: 0, Vpl_rd: 0, im: 0, iv: 0,
    sectionClass: 4,            // sin cálculo: conservador (no plastificación)
    settlementGranular: 0, settlementCohesive: null,
    spacingMin: 0, spacingMaxRec: 0, spacingForNoGroup: 0,
    checks: [],
  };
}

/**
 * Encuentra el estrato activo a una profundidad ABSOLUTA medida desde la
 * rasante (z=0 = superficie del terreno). Convención v6: el perfil del
 * geotécnico se introduce sin recortar el tramo sobre la cabeza, así que
 * el localizador acumula espesores desde la superficie. Si la profundidad
 * excede la suma de espesores, devuelve el último estrato.
 */
function findLayerAt(layers: SoilLayer[], zAbs: number): { layer: SoilLayer; index: number } {
  let acc = 0;
  for (let i = 0; i < layers.length; i++) {
    acc += layers[i].thickness;
    if (zAbs < acc) return { layer: layers[i], index: i };
  }
  return { layer: layers[layers.length - 1], index: layers.length - 1 };
}

export function calcMicropiles(inp: MicropilesInputs, soil: SoilLayer[]): MicropilesResult {
  // ── 0. Validación de entrada ─────────────────────────────────────────────
  if (!Array.isArray(soil) || soil.length === 0) {
    return invalid('Se requiere al menos un estrato de terreno.');
  }
  if (inp.toeDepth <= inp.topDepth) {
    return invalid('La profundidad del apoyo debe ser mayor que la de la cabeza.');
  }
  if (inp.drillDiameter <= 0) return invalid('Diámetro de perforación debe ser > 0.');
  if (inp.designLoad < 0)     return invalid('Carga Nc,d no puede ser negativa.');
  // Momento y cortante en cabeza son magnitudes, como en el formulario: con
  // signo, MEd = Md + Vd·(Lℓ + Lef) podía restarlos o salir negativo y dar
  // «cumple» (auditoría 2026-12, hallazgo 07). Si algún día se admite el signo,
  // habrá que definir cómo se combinan y tomar la envolvente.
  if (inp.baseMoment < 0) return invalid('El momento en cabeza Md no puede ser negativo: introduce su valor absoluto.');
  if (inp.baseShear < 0)  return invalid('El cortante en cabeza Vd no puede ser negativo: introduce su valor absoluto.');
  for (const layer of soil) {
    if (layer.thickness <= 0) return invalid(`Estrato ${layer.id}: espesor debe ser > 0.`);
    if (layer.gamma <= 0)     return invalid(`Estrato ${layer.id}: γ debe ser > 0.`);
  }

  // ── 1. Geometría del fuste ───────────────────────────────────────────────
  // Convención v4: profundidad positiva = bajo rasante. L es la distancia
  // entre la cabeza y el apoyo, siempre positiva.
  // Convención v5: inp.drillDiameter llega en mm; el resto del motor
  // sigue trabajando en m, así que convertimos en la frontera.
  const L  = inp.toeDepth - inp.topDepth;             // m — longitud bajo cabezal
  const dz = L / N_SEGMENTS;                          // m — espesor segmento
  const Dn = inp.drillDiameter / 1000;                // m — Ø perforación
  const perimeter = Math.PI * Dn;                     // m

  // El perfil de suelo debe cubrir DESDE LA RASANTE HASTA EL APOYO del
  // pilote. Antes findLayerAt extendía el último estrato al infinito cuando
  // el suelo definido era más corto, produciendo un cálculo silenciosamente
  // sin definir. Aquí lo bloqueamos: la suma de espesores debe alcanzar al
  // menos toeDepth. Epsilon 1 mm absorbe ruido de coma flotante.
  const soilDepth = soil.reduce((s, l) => s + l.thickness, 0);
  if (soilDepth + 1e-3 < inp.toeDepth) {
    const missing = inp.toeDepth - soilDepth;
    return invalid(
      `El perfil de suelo (${dec(soilDepth, 2)} m) no llega hasta el apoyo ` +
      `del micropilote (${dec(inp.toeDepth, 2)} m). Faltan ${dec(missing, 2)} m: ` +
      `añade un estrato o aumenta el espesor del último.`,
    );
  }

  // Profundidad del nivel freático MEDIDA DESDE LA CABEZA (positiva hacia
  // abajo). Negativa ⇒ NF sobre la cabeza (todo el pilote bajo agua). Mayor
  // que L ⇒ NF bajo el apoyo (todo el pilote seco).
  const zHeadAbs   = inp.topDepth;                          // m, profundidad de la cabeza desde rasante
  const zWaterHead = inp.waterTableDepth - inp.topDepth;
  //                 = 7.5 - 1 = 6.5 m  para FTUX (NF a 6.5 m bajo la cabeza)

  // ── 2. Factores normativos ───────────────────────────────────────────────
  const { Fc, Fphi } = FACTORS_BY_APPLICATION[inp.application];
  const Fcu = 0.9 * Fc;
  const Fr  = FR_BY_DURATION[inp.duration];
  const Fe  = feEjecucion(inp.execution, inp.waterTableDepth, inp.toeDepth, esCamisaParcial(inp));
  const { fuC: Fu, fuT: FuT } = unionTubo(inp.connection);   // Tablas 3.4 y 3.7
  const re  = getCorrosionRe(inp.corrosionEnv, inp.designLifeYears);   // mm (Tabla 2.4)
  // pi sólo en IR/IRS con registro de presiones (Guía §3.6.2); con IU o sin
  // registro, 0. Antes se sumaba siempre, a cualquier profundidad.
  const pInj = presionInyeccionComputable(inp.injectionProcedure, inp.injectionPressure);

  // ── 3. Discretización + integración shaft friction ───────────────────────
  // σv' real según Guía §3.4: la tensión vertical total se integra desde la
  // RASANTE, incluyendo la sobrecarga del terreno entre rasante y cabeza
  // (antes σv arrancaba en 0 EN LA CABEZA, réplica del Excel — conservador
  // pero distorsionaba σh'/Rfc por estrato y mezclaba referencias con u, que
  // sí parte del NF real; fix auditoría #47).
  //
  // Los tramos de L/50 se cortan además en los cambios de estrato, en la
  // rasante, en el NF y a los 5 m de la presión de inyección: cada uno queda en
  // un solo terreno y toma las tensiones de su punto medio. Hasta el 2026-12-25
  // tomaba el estrato y las tensiones de su fondo, que daba hasta un 11 % de más
  // (auditoría de la 261223.1).
  const segments: SegmentResult[] = [];
  let RfcTheoreticalAcc = 0;
  let RfcEmpiricalAcc   = 0;
  // Sobrecarga total del terreno entre rasante (z=0) y cabeza (zHeadAbs).
  let sigmaV = 0;
  {
    let depthCursor = 0;
    for (const layer of soil) {
      const layerBase = depthCursor + layer.thickness;
      const overlap = Math.min(layerBase, zHeadAbs) - depthCursor;
      if (overlap > 0) sigmaV += layer.gamma * overlap;
      depthCursor = layerBase;
      if (depthCursor >= zHeadAbs) break;
    }
  }

  // Camisa perdida: la Guía da fuste nulo en el tramo encamisado (§3.3.2.1 y
  // §3.4.2.1). Sin longitud declarada se supone encamisado entero.
  const zCamisa = inp.execution !== 'casing-lost' ? null
    : (inp.casingLength ?? 0) > 0 ? Math.min(inp.toeDepth, zHeadAbs + inp.casingLength!)
      : inp.toeDepth;

  const cortes = [0, inp.waterTableDepth, Z_MIN_PRESION_INYECCION, zCamisa ?? 0];
  for (let k = 0, base = 0; k < soil.length; k++) cortes.push(base += soil[k].thickness);
  const nudos = [
    ...Array.from({ length: N_SEGMENTS + 1 }, (_, i) => zHeadAbs + i * dz),
    ...cortes.filter((z) => z > zHeadAbs && z < inp.toeDepth),
  ].sort((a, b) => a - b).filter((z, i, v) => i === 0 || z - v[i - 1] > 1e-6);

  for (let i = 1; i < nudos.length; i++) {
    const zBotAbs = nudos[i];                 // profundidad absoluta desde rasante
    const h       = zBotAbs - nudos[i - 1];   // espesor del tramo
    const zMed    = zBotAbs - h / 2;
    const { layer, index } = findLayerAt(soil, zMed);

    // Con la cabeza sobre el terreno (topDepth < 0) el tramo libre está al
    // aire: ni pesa como terreno en σv ni tiene fuste que rozar.
    const enTerreno = zMed > 0;
    const roza = enTerreno && (zCamisa === null || zMed > zCamisa);

    // σv total en el punto medio del tramo; al salir se completa hasta su fondo.
    const dSigma   = enTerreno ? layer.gamma * h : 0;
    const u        = GAMMA_W * Math.max(0, zMed - inp.waterTableDepth);
    const sigmaVe  = Math.max(0, sigmaV + dSigma / 2 - u);
    sigmaV += dSigma;

    // σ′H = k0·σ′v + pi/3 (Guía §3.6.2), con pi sólo en la parte del fuste a
    // z ≥ 5 m bajo rasante.
    const phi      = layer.phi;
    const phiRad   = (phi * Math.PI) / 180;
    const K0       = Math.max(0, 1 - Math.sin(phiRad));
    const sigmaHe  = sigmaVe * K0 + (zMed > Z_MIN_PRESION_INYECCION ? pInj / 3 : 0);

    // Fricción muro-terreno: δ = 2/3 · φ (Guía cap. 3.4)
    const delta    = (2 / 3) * phi;
    const tanDelta = Math.tan((delta * Math.PI) / 180);

    // rfc teórica (kN/m²) — Guía Fomento §3.4.
    // c' SOLO contribuye en cohesivos. En granulares la cohesión efectiva
    // es cero por definición (un suelo con c≠0 y phi≠0 no es granular puro,
    // es un suelo cementado o un cohesivo-friccional que debería declararse
    // como cohesivo con phi y c). Si el usuario mete c en un granular, lo
    // ignoramos: la UI ya oculta el campo c′ en granulares (decisión de
    // producto previa), pero defensivamente aquí también lo anulamos para
    // que un layer cargado desde localStorage corrupto no contamine el
    // cálculo. Decisión 2026-05-23: fidelidad a la norma > compat con el
    // Excel de referencia (donde un estrato "granular" tenía c=280 kPa).
    const cEffective = layer.type === 'granular' ? 0 : layer.c;
    let rfcTheo = cEffective / Fc + (sigmaHe * tanDelta) / Fphi;
    if (layer.type === 'cohesive' && layer.su > 0) {
      rfcTheo = Math.min(rfcTheo, layer.su / Fcu);
    }
    rfcTheo = roza ? Math.max(0, rfcTheo) : 0;

    // rfc empírica (kN/m²) — rflim en MPa → 1000 kN/m²
    const rfcEmp = roza ? Math.max(0, (layer.rflim * 1000) / Fr) : 0;

    // Aporte al fuste: ΔR = rfc · h · π · Dn
    const dRtheo = rfcTheo * h * perimeter;
    const dRemp  = rfcEmp  * h * perimeter;
    RfcTheoreticalAcc += dRtheo;
    RfcEmpiricalAcc   += dRemp;

    segments.push({
      zAbs:     zBotAbs,
      zFromTop: zBotAbs - zHeadAbs,
      dz: h,
      layerIndex: index,
      sigmaVeff: sigmaVe,
      sigmaHeff: sigmaHe,
      rfcTheoretical: rfcTheo,
      rfcEmpirical: rfcEmp,
      RfcTheoreticalAcc,
      RfcEmpiricalAcc,
    });
  }

  const RfcTheoretical = RfcTheoreticalAcc;
  const RfcEmpirical   = RfcEmpiricalAcc;
  const RfcAdopted     = inp.method === 'theoretical' ? RfcTheoretical : RfcEmpirical;
  const ih             = RfcAdopted > 0 ? inp.designLoad / RfcAdopted : Infinity;

  // ── 4. Tope estructural (Guía cap. 3.6) ──────────────────────────────────
  // Resolver tubo: catálogo PIRESA o custom. resolveTubeGeometry centraliza
  // la lógica para que MOTOR y SVG no diverjan. Si devuelve null:
  //   · custom con valores no finitos o negativos
  //   · custom con 2·e ≥ de (sin hueco)
  //   · label que no está en el catálogo (estado persistido obsoleto)
  // Distinguimos los mensajes según el sentinel para que el usuario sepa
  // qué pasa exactamente.
  const tubeGeom = resolveTubeGeometry(inp);
  if (!tubeGeom) {
    if (inp.tube === CUSTOM_TUBE_SENTINEL) {
      if (!isFinite(inp.customTubeDe) || inp.customTubeDe <= 0) {
        return invalid('Tubo personalizado: Ø exterior debe ser un número > 0.');
      }
      if (!isFinite(inp.customTubeE) || inp.customTubeE <= 0) {
        return invalid('Tubo personalizado: espesor debe ser un número > 0.');
      }
      // Único caso que queda: 2·e ≥ de
      return invalid(
        `Tubo personalizado: espesor 2·e=${dec((2 * inp.customTubeE), 1)} mm ` +
        `≥ Ø ext=${dec(inp.customTubeDe, 1)} mm. El tubo no tiene hueco interior.`,
      );
    }
    return invalid(`Tubo "${inp.tube}" no encontrado en el catálogo PIRESA.`);
  }
  const de = tubeGeom.de;
  const e  = tubeGeom.e;
  const di = tubeGeom.di;

  // Recubrimiento mínimo Tabla 2.3 (Guía Fomento §2.3.2). Dos checks
  // independientes que la Guía exige conjuntamente:
  //   (1) HAY SITIO geométrico: (Dn - de)/2 ≥ r_min
  //   (2) El cover que el usuario va a MATERIALIZAR es ≥ r_min:
  //       inp.structuralCover ≥ r_min
  // Antes solo se hacía (1) → un usuario podía tener Dn=185, tube=Ø88,9×9,
  // teclear structuralCover=5 y obtener CUMPLE silenciosamente con un
  // recubrimiento real de 5 mm (norma exige 20 mm para lechada+comp).
  // Tracción exige más recubrimiento porque la armadura está más expuesta
  // a tensiones que abren fisuras en la lechada.
  const minCoverRequired = getMinStructuralCover(inp.groutType, inp.effort);
  const groutLabel = `${inp.groutType} + ${inp.effort === 'compression' ? 'compresión' : 'tracción'}`;

  const geomCoverAvailable = (inp.drillDiameter - de) / 2;
  if (geomCoverAvailable < minCoverRequired - 1e-3) {
    return invalid(
      `Recubrimiento entre tubo y pared del barreno = ${dec(geomCoverAvailable, 1)} mm ` +
      `< ${minCoverRequired} mm mínimo (Guía Fomento Tabla 2.3, ${groutLabel}). ` +
      `Reduce Ø tubo o aumenta Dn (perforación).`,
    );
  }

  // Recubrimiento adoptado: AUTO ⇒ la lechada llena el barreno, r = (Dn−de)/2
  // ⇒ d_struct = Dn (Guía 3.6.2: el bulbo estructural es la perforación).
  // MANUAL ⇒ el valor tecleado (permite un bulbo estructural reducido).
  const coverAdopted = inp.coverManualOverride ? inp.structuralCover : geomCoverAvailable;

  if (coverAdopted < minCoverRequired - 1e-3) {
    return invalid(
      `Recubrimiento materializado r = ${dec(coverAdopted, 1)} mm ` +
      `< ${minCoverRequired} mm mínimo (Guía Fomento Tabla 2.3, ${groutLabel}). ` +
      `Aumenta el campo "r" en Ejecución y entorno al valor mínimo normativo.`,
    );
  }
  // Diámetro estructural del bulbo de hormigón (Guía 3.6.2):
  // d_struct = de + 2·r. En auto r=(Dn−de)/2 ⇒ d_struct = Dn exactamente.
  // Debe cumplirse d_struct ≤ Dn para que el bulbo quepa en el barreno.
  const dTotal   = de + 2 * coverAdopted;                    // mm
  const dPerfMm  = inp.drillDiameter;                        // mm (v5: ya en mm)
  if (dTotal > dPerfMm + 1e-3) {
    return invalid(
      `El bulbo estructural (${dec(dTotal, 1)} mm) excede el diámetro de perforación ` +
      `(${dec(dPerfMm, 1)} mm). Reduce el recubrimiento estructural o aumenta Dn.`,
    );
  }
  // Corrosión: si la pérdida radial re consume más de la mitad del espesor,
  // el área neta sería absurda. Invalidar antes de calcular capacidades.
  if (2 * re >= e) {
    return invalid(
      `Pérdida por corrosión re=${dec(re, 2)} mm consume todo el espesor de pared ` +
      `(e=${dec(e, 2)} mm). Elige un tubo más grueso o entorno menos agresivo.`,
    );
  }
  const As_y     = (Math.PI / 4) * (de * de - di * di);      // mm²
  const deNet    = Math.max(0, de - 2 * re);                 // mm
  const As_d     = (Math.PI / 4) * (deNet * deNet - di * di);// mm²

  const fck      = inp.concreteGrade;            // MPa
  const fy       = inp.steelGrade;               // N/mm² = MPa
  const fcd      = fck / 1.5;                    // MPa
  const fyd_raw  = fy / 1.1;                     // MPa (sin tope para Tc,rd)
  const fyd_cap  = Math.min(fyd_raw, FYD_CAP_GUIA);    // MPa (Guía 3.6.2 limita Fa,h a 400)

  // Aportes (kN). Nota: As tiene mm², fcd MPa = N/mm² → divide /1000 para kN.
  const A_concrete = (Math.PI / 4) * dTotal * dTotal - As_y;          // mm²
  const Fc_h       = (ALPHA_CC * A_concrete * fcd) / 1000;            // kN
  const Fa_h       = (As_d * fyd_cap * Fu) / 1000;               // kN

  // Pandeo (Guía Tabla 3.6 / cap. 3.6.1) — R = 1.07 − 0.027·CR, doble cota 0≤R≤1.
  // CR auto a partir de la estratigrafía+geometría (micropilesBuckling.ts), salvo
  // que el usuario active el override manual y teclee CR a mano.
  const buckling   = computeBucklingCR(inp, soil, de);
  // Un cohesivo atravesado sin su ni NSPT no se puede clasificar: con CR
  // automático no se calcula (auditoría 2026-11; antes «no penaliza», R=1).
  if (!inp.crManualOverride && buckling.missingData.length > 0) {
    const capas = buckling.missingData.join(', ');
    return invalid(
      `${capas} (cohesivo): falta su o NSPT para clasificar el pandeo ` +
      `(Guía de micropilotes, Tabla 3.6). Introdúcelo o fija el CR a mano.`,
    );
  }
  const crAdopted = inp.crManualOverride ? inp.CR : buckling.crAuto;
  const crGoverning = inp.crManualOverride
    ? 'override manual'
    : buckling.governing;
  const crHypotheses: BucklingNote[] = inp.crManualOverride
    ? [{ text: 'CR fijado manualmente (override): el auto-cálculo por estratos está desactivado.', level: 'info' }]
    : buckling.hypotheses;
  const R  = Math.max(0, Math.min(1, 1.07 - 0.027 * crAdopted));

  // Capacidades (kN)
  const Nc_rd = ((Fc_h + Fa_h) * R) / (1.2 * Fe);

  // Tracción — Guía Fomento §3.6.2 (pág. 40), fórmula oficial:
  //   Nt,Rd = (Aa · fyd) / 1,10    con   fyd = fy / γa,  γa = 1,10
  //   Aa = (π/4) · [(de − 2·re)² − di²] · Fu,t   →   en código: As_d · FuT
  //
  // El doble /1,10 (una al fy, otra al Nt,Rd) da el efectivo /1,21 (= 1,10·1,10).
  // Esto es la NORMATIVA oficial, no una quirk del Excel — verificado vs PDF
  // en líneas 1789-1815 de la Guía. Para Ø88,9×9 + S550 + re=0,60 + Fu,t=1:
  //   Tc_rd = 2092,68 · 1,00 · 551 / 1,21 / 1000 ≈ 952,95 kN  ✓
  //
  // Fu,t (Tabla 3.7) no es Fu,c (Tabla 3.4): la rosca machihembrada a tope sin
  // ensanchar transmite toda la compresión pero sólo media tracción.
  const Tc_rd = ((As_d * fyd_raw * FuT) / 1.1) / 1000;

  const ic = Nc_rd > 0 ? inp.designLoad / Nc_rd : Infinity;
  const includeTension = inp.effort !== 'compression';
  const it = includeTension && Tc_rd > 0 ? inp.designLoad / Tc_rd : undefined;

  // Arranque por tracción (cuando aplica) — Guía 3.5.2
  let pulloutCapacity: number | undefined;
  const mu = MU_BY_EFFORT[inp.effort];
  const AbulboM2 = Math.PI * (dTotal / 2000) ** 2;
  // Peso del bulbo hasta x m bajo la cabeza, con γ' bajo el NF (ver abajo).
  const pesoHasta = (x: number) => AbulboM2 * (
    Math.min(x, Math.max(0, zWaterHead)) * GAMMA_CONCRETE
    + Math.max(0, x - Math.max(0, zWaterHead)) * (GAMMA_CONCRETE - GAMMA_W));
  if (includeTension) {
    // Peso de la lechada: usa el bulbo ESTRUCTURAL (dTotal), no el barreno (Dn).
    // Lo que cuelga del fuste y aporta peso muerto al arranque es el cilindro de
    // hormigón confinado dentro del tubo + recubrimiento, no el aire entre el
    // bulbo y la pared del barreno. Antes con Dn sobreestimaba ~5,6% en FTUX.
    const dTotalM = dTotal / 1000;                                    // mm → m
    const Acrete  = Math.PI * (dTotalM / 2) * (dTotalM / 2);          // m²
    // Peso muerto estabilizador con empuje hidrostático bajo el NF (fix
    // auditoría #48): γ=25 kN/m³ sobre el NF, γ'=γ−γw≈15 bajo el NF (EC7 UPL
    // / CTE DB-SE-C). zWaterHead = profundidad del NF medida desde la cabeza.
    const L_sub = Math.max(0, L - Math.max(0, zWaterHead));           // m bajo NF
    const L_dry = L - L_sub;
    const Wcrete  = Acrete * (L_dry * GAMMA_CONCRETE + L_sub * (GAMMA_CONCRETE - GAMMA_W));
    pulloutCapacity = mu * RfcAdopted + Wcrete / 1.2;
  }

  // ── 5. Conexión con encepado (Guía 3.8) ──────────────────────────────────
  const he      = Math.round(((3 * dTotal + 150) / 10) * 10) / 10;  // cm
  const hp      = Math.round((3 * dTotal / 10) * 10) / 10;          // cm
  const bc      = Math.round((0.75 * dTotal / 10) * 10) / 10;       // cm
  const t_chapa = e;                                                // mm — espesor tubo ≈ chapa unión
  const eg_min  = weldThroatMin(t_chapa);
  if (eg_min === null) {
    return invalid(
      `Espesor de chapa t=${dec(t_chapa, 2)} mm fuera del rango de la Tabla A-5.1 ` +
      `(3 < t ≤ 20 mm). Selecciona un tubo con espesor en ese rango.`,
    );
  }
  // eg = max(garganta mínima Guía A-5.1, 0,7·t) — el segundo término es una
  // recomendación práctica conservadora (no normativa) para garantizar resistencia
  // plena del cordón. Se mantiene del cálculo anterior por seguridad.
  const eg      = Math.max(eg_min, Math.round(0.7 * t_chapa));

  // ── 6. Empujes horizontales (Guía 3.7) ───────────────────────────────────
  // Ia: momento de inercia del tubo (m⁴) — sección anular I = π/64·(de⁴−di⁴),
  // con el Ø exterior POST-CORROSIÓN (deNet), consistente con Wel/Wpl.
  // Ea: módulo del acero (kN/m²).
  const Ia = (Math.PI / 64) * (Math.pow(deNet, 4) - Math.pow(di, 4)) / 1e12; // m⁴
  const Ea = E_STEEL_MPA * 1000;                                            // kN/m² (210e6)
  // El módulo del terreno a la profundidad L debe ser > 0: un valor 0/negativo
  // produciría un Le enorme en silencio. Se invalida en vez de clampar a 1
  // (fix auditoría #50).
  if ((inp.soilModulusEmbed as number) <= 0) {
    return invalid('El módulo de elasticidad del terreno a la profundidad L (EL) debe ser > 0.');
  }
  const EL = inp.soilModulusEmbed as number;
  const E0 = Math.max(0, inp.soilModulusTop);
  const Le = Math.pow((3 * Ea * Ia) / EL, 0.25);                            // m
  // f = coef. del empotramiento ficticio, Guía Tabla 3.8 (pág. 38),
  // interpolado desde E₀/EL. Antes era un input manual `f_lef`; ahora se
  // deriva de los módulos del terreno como manda la Guía.
  const f_coef = interpolateF(E0 / EL);
  const Lef = 1.2 * f_coef * Le;                                            // m

  // Mpl,rd y Vpl,rd — sección tubular sin reducción por axil (simplificado).
  // Clasificación EC3-1-1 Tabla 5.2 sobre la sección POST-CORROSIÓN: el Ø
  // exterior pasa de de a deNet = de − 2·re y la pared efectiva de e a
  // (deNet − di)/2 = e − re. Es la geometría que resiste al final de la
  // vida útil de proyecto.
  //   Clase 1/2 → W = Wpl (plastificación completa permitida).
  //   Clase 3   → W = Wel (límite elástico).
  //   Clase 4   → invalid: la sección abolla localmente antes de fy y
  //               Concreta no implementa Aeff/Weff (CE Anejo 22 §6.2.9.3).
  const eEff = (deNet - di) / 2;
  const sectionClass = classifyCircularHollow(deNet, eEff, fy);
  if (sectionClass === 4) {
    const ratio = eEff > 0 ? deNet / eEff : Infinity;
    const limit3 = 90 * (235 / fy);
    return invalid(
      `Sección clase 4 (EC3-1-1 Tabla 5.2): d/t = ${dec(ratio, 1)} > ` +
      `90·ε² = ${dec(limit3, 1)} con fy = ${fy} N/mm². Selecciona un tubo ` +
      `con mayor espesor de pared o un acero de menor fy.`,
    );
  }
  // Wel/Wpl son válidos porque `2*re >= e` ya invalida antes (no llegamos
  // aquí con deNet ≤ 0). Sin guardas redundantes.
  const Wpl = (Math.pow(deNet, 3) - Math.pow(di, 3)) / 6;                   // mm³ aprox.
  const Wel = (Math.PI * (Math.pow(deNet, 4) - Math.pow(di, 4))) / (32 * deNet);
  const W = sectionClass <= 2 ? Wpl : Wel;
  // γa = 1.10 de la Guía Fomento §3.7 para el tubo (más conservador que el
  // γM0=1.05 de CE Anejo 22 §6.2.5/6.2.6; se adopta la Guía por trazabilidad — el
  // article de los checks cita ambas fuentes).
  const GAMMA_A = 1.1;
  // Mc,Rd = W·fy·Fu,f/γa (Guía A-4.1): sin ensayos específicos de la unión de
  // las armaduras, Fu,f = 0,5. El tubo de catálogo va por tramos roscados, así
  // que la unión existe. Hasta el 2026-11-14 faltaba (Mc,Rd el doble).
  const Mpl_rd = (W * (fy / GAMMA_A) * FU_FLEXION) / 1e6;                    // kNm

  // Av tubular ≈ 2·A/π (CE Anejo 22 §6.2.6 sección hueca circular), γa = 1.10 (Guía)
  const Vpl_rd = ((2 * As_d / Math.PI) * (fy / Math.sqrt(3))) / GAMMA_A / 1000; // kN

  // Empujes horizontales — modelo de ménsula equivalente (Guía §3.7, pág. 40).
  // El pilote se idealiza como una ménsula vertical de longitud Lef empotrada
  // en el punto de empotramiento ficticio. Las acciones en cabeza producen:
  //   VEd = Vd  (cortante constante en el fuste de la ménsula)
  //   MEd_raw = Md + Vd · (Lℓ + Lef)
  //   MEd = MEd_raw · me   (Tabla 3.9 — reducción del momento máximo)
  //
  // Lℓ es la longitud libre que sobresale del terreno (cabeza sobre rasante,
  // topDepth < 0); el empotramiento ficticio está a Lef bajo el terreno, así
  // que la ménsula mide Lℓ + Lef. me sale de Lℓ/Le (Tabla 3.9: «la relación
  // entre las longitudes libre … y elástica»): 0,45 con la cabeza enterrada.
  // Hasta el 2026-11-14 el brazo era sólo Lef y me salía de L/Le, la longitud
  // TOTAL, que daba casi siempre 0,85.
  //
  // me sólo reduce el momento «en la zona del empotramiento ficticio»: el que
  // hay en cabeza (o a ras de terreno, si el pilote sobresale) va entero. Manda
  // la peor de las dos secciones. Hasta el 2026-12-25 me reducía también Md: con
  // Md = 20 kNm y Vd = 0 se comprobaban 9 (auditoría de la 261223.1, MP-1).
  const VEd = inp.baseShear;
  const Llibre = Math.max(0, -inp.topDepth);
  const MEd_raw = inp.baseMoment + VEd * (Llibre + Lef);
  const me_coef = interpolateMe(Le > 0 ? Llibre / Le : 0);
  const MEdCabeza = inp.baseMoment + VEd * Llibre;
  const MEdEmpotramiento = MEd_raw * me_coef;
  const MEd = Math.max(MEdCabeza, MEdEmpotramiento);
  const mandaCabeza = MEdCabeza > MEdEmpotramiento;

  // Interacción M-V: si VEd > 0.5·Vpl,rd, el momento plástico se reduce por ρ.
  // Se usa Vpl_rd real (>0 garantizado por las validaciones de geometría) en
  // lugar de Math.max(1, Vpl_rd): el clamp anterior anulaba la reducción para
  // tubos diminutos, incoherente con la condición de activación (fix #50).
  const rho = VEd > 0.5 * Vpl_rd
    ? Math.pow(2 * VEd / Vpl_rd - 1, 2)
    : 0;

  // Interacción M-N (CE Anejo 22 §6.2.9): el axil concomitante NEd = designLoad reduce
  // el momento resistente del tubo. n = NEd/Npl,Rd (sección post-corrosión).
  //   CHS clase 1/2 → MN,Rd = Mpl,Rd·(1 − n^1.7) (aprox. aceptada para tubos)
  //   Clase 3       → criterio elástico lineal: MN,Rd = Mel,Rd·(1 − n)
  const Npl_rd = (As_d * fyd_raw) / 1000;                                   // kN
  const nAx = Npl_rd > 0 ? Math.min(1, Math.max(0, inp.designLoad) / Npl_rd) : 0;
  const kMN = sectionClass <= 2 ? 1 - Math.pow(nAx, 1.7) : 1 - nAx;
  const Mpl_rdm = Mpl_rd * (1 - rho) * Math.max(0, kMN);

  const im = Mpl_rdm > 0 ? MEd / Mpl_rdm : (MEd > 0 ? Infinity : 0);
  const iv = Vpl_rd > 0 ? VEd / Vpl_rd : 0;

  // Rotura horizontal del terreno (Guía §3.5, Broms). MB es Mc,Rd sin la reducción
  // por el axil, como la define la Guía.
  const broms = roturaHorizontalBroms({
    soil, topDepth: inp.topDepth, toeDepth: inp.toeDepth, waterTableDepth: inp.waterTableDepth, Lef,
    D: Dn, MB: Mpl_rd, Md: inp.baseMoment, Vd: VEd,
  });

  // ── 7. Asientos estimados ────────────────────────────────────────────────
  // Granular: ((9·Nd/Rfc) − 2) · Dn · 1000 / 90  [mm]; 0 si Nd << Rfc
  const granRatio = RfcAdopted > 0 ? (9 * inp.designLoad) / RfcAdopted - 2 : 0;
  const settlementGranular = Math.max(0, granRatio) * Dn * 1000 / 90;
  // Cohesivo (Guía §3.7.4): sN = 0,6·Nc,Ek/(L·qc). Sin la resistencia de punta qc
  // no hay de dónde sacarlo; hasta el 2026-12-25 se dividía por Fc, que no es una
  // tensión. Se entra con la carga de cálculo, que queda del lado seguro.
  // kN/(m·MPa) = mm.
  const settlementCohesive = (inp.qc ?? 0) > 0 ? (0.6 * inp.designLoad) / (L * inp.qc!) : null;

  // ── 7.bis Disposición en planta — Guía Fomento Fig. 3.6 + §3.10 ─────────
  // El módulo calcula un pilote individual; estas tres distancias orientan
  // al proyectista sobre cómo colocar el resto sin entrar en efecto grupo:
  //   · 2D  — mínimo absoluto entre ejes en encepado/viga de atado.
  //   · min(5D, 1 m) — máximo recomendado en la misma figura 3.6.
  //   · 4D  — frontera superior del rango 3D-4D donde aplica el coef. g
  //           de Tabla 3.10. Por encima de 4D la práctica habitual es no
  //           aplicar reducción (Concreta no computa el grupo).
  const spacingMin        = 2 * Dn;
  const spacingMaxRec     = Math.min(5 * Dn, 1);
  const spacingForNoGroup = 4 * Dn;

  // ── 8. Construcción de CheckRow[] con artículos normativos ──────────────
  const checks: CheckRow[] = [];

  // Hundimiento por fuste — se calculan SIEMPRE los dos métodos (teórico y
  // empírico) porque el proyectista quiere ver ambos números, pero solo el
  // seleccionado en `inp.method` es una COMPROBACIÓN con veredicto: es el que
  // fija Rfc,d adoptado y, con él, ih. El método descartado se emite como fila
  // informativa (neutral) para que no ensucie el veredicto global ni salga como
  // "INCUMPLE" en el PDF entregable — un Rfc empírico bajo (rflim conservador o
  // sin dato de ensayo) tumbaba el documento aunque el cálculo fuese el teórico.
  const shaftCheck = (
    id: string,
    label: string,
    Rfc: number,
    article: string,
    adopted: boolean,
  ): CheckRow => {
    const row = makeCheckQty(id, `${label}${adopted ? '' : ' — no adoptado'}`,
      inp.designLoad, Rfc, 'force', article);
    if (adopted) return row;
    // Neutral: sin utilización ni estado. El Rfc que NO se adopta pasa a ser el
    // VALOR de la fila —y no un `tag` con la unidad escrita a mano—, porque la
    // fila neutra pinta `tag ?? valor` y por la ruta numérica sale en el
    // sistema del usuario. Sin límite: no hay nada contra lo que compararlo.
    return {
      ...row,
      valueNum: Rfc, valueQty: 'force',
      limitNum: undefined, limitQty: undefined, limitStr: '',
      utilization: 0,
      status: 'neutral',
      neutral: true,
    };
  };

  const theoreticalAdopted = inp.method === 'theoretical';
  checks.push(shaftCheck(
    'hund-theoretical',
    'Hundimiento por fuste (teórico)',
    RfcTheoretical,
    'Guía Fomento cap. 3.4',
    theoreticalAdopted,
  ));
  checks.push(shaftCheck(
    'hund-empirical',
    'Hundimiento por fuste (empírico)',
    RfcEmpirical,
    'Guía Fomento cap. 3.5',
    !theoreticalAdopted,
  ));

  // Tope estructural compresión
  checks.push(makeCheckQty(
    'tope-compression',
    'Tope estructural compresión',
    inp.designLoad, Nc_rd, 'force',
    'Guía Fomento eq. 3.5',
  ));

  // Pandeo — veredicto explícito. R=0 (CR≥40) es BLOQUEANTE: el tope estructural
  // se anula. 0<R<1 es informativo (la reducción ya está incorporada en Nc_rd).
  checks.push({
    id: 'buckling',
    description: R <= 0
      ? 'Tope estructural nulo por pandeo (CR ≥ 40)'
      : R < 1
        ? `Pandeo: tope estructural reducido por R = ${dec(R, 3)}`
        : 'Pandeo: sin penalización (R = 1)',
    value: `R = ${dec(R, 3)}`,
    limit: `CR = ${dec(crAdopted, 2)} (${crGoverning})`,
    utilization: R <= 0 ? Infinity : 0,
    status: R <= 0 ? 'fail' : 'neutral',
    neutral: R > 0,
    tag: `CR=${dec(crAdopted, 2)}`,
    article: 'Guía Fomento §3.6.1 / Tabla 3.6',
  });

  // Tracción (cuando aplica)
  if (includeTension) {
    checks.push(makeCheckQty(
      'tope-tension',
      'Tope estructural tracción',
      inp.designLoad, Tc_rd, 'force',
      'Guía Fomento cap. 3.6.2',
    ));
    if (pulloutCapacity !== undefined) {
      checks.push(makeCheckQty(
        'pullout',
        'Arranque por tracción',
        inp.designLoad, pulloutCapacity, 'force',
        'Guía Fomento cap. 3.5.2',
      ));
    }
  }

  // Flexión y cortante (siempre presentes, aunque sean 0/0).
  const bendingUtil = im;
  checks.push({
    id: 'bending',
    description: mandaCabeza
      ? `Flexión en cabeza (MEd = Md${Llibre > 0 ? ' + Vd·Lℓ' : ''})`
      : 'Flexión (MEd = (Md + Vd·(Lℓ + Lef))·me)',
    valueNum: MEd, valueQty: 'moment',
    limitNum: Mpl_rdm, limitQty: 'moment',
    utilization: bendingUtil,
    status: toStatus(bendingUtil),
    article: 'CE Anejo 22 §6.2.9 / Guía §3.7 (Tablas 3.8/3.9) y A-4.1 (Fu,f = 0,5)',
  });
  checks.push({
    id: 'shear',
    description: 'Cortante',
    valueNum: VEd, valueQty: 'force',
    limitNum: Vpl_rd, limitQty: 'force',
    utilization: iv,
    status: toStatus(iv),
    article: 'CE Anejo 22 §6.2.6 / Guía §3.7 (γa=1.10)',
  });

  if (broms) {
    const Rhd = broms.HB / FH_BROMS;
    const u = Rhd > 0 ? VEd / Rhd : Infinity;
    checks.push({
      id: 'broms',
      description: `Rotura horizontal del terreno (E${soil[broms.layerIndex].id}, cabeza libre; magnitud de referencia)`,
      valueNum: VEd, valueQty: 'force',
      limitNum: Rhd, limitQty: 'force',
      utilization: u,
      status: toStatus(u),
      article: 'Guía §3.5, ábacos de Broms (FH = 2)',
    });
  }

  // Garganta de soldadura — neutral (no es utilización lineal)
  checks.push({
    id: 'welding-throat',
    description: 'Garganta de soldadura',
    value: `${eg} mm`,
    limit: `≥ ${eg_min} mm`,
    utilization: eg >= eg_min ? 0.5 : 1.2,    // visual: ok cuando cumple, fail si no
    status: eg >= eg_min ? 'ok' : 'fail',
    article: 'Guía Fomento Tabla A-5.1',
  });

  // Asiento (granular) — referencia CTE DB-SE-C (criterio servicio típico 25 mm)
  const settlementLimit = 25;
  const settlementUtil = settlementGranular / settlementLimit;
  // Sin fuste no hay relación carga-resistencia de la que sacar un asiento.
  if (RfcAdopted > 0) checks.push({
    id: 'settlement-granular',
    description: 'Asiento estimado (granular)',
    value: `${dec(settlementGranular, 1)} mm`,
    limit: `≤ ${settlementLimit} mm`,
    utilization: settlementUtil,
    status: toStatus(settlementUtil),
    article: 'Criterio CTE DB-SE-C',
  });

  const accAdoptado = (s: SegmentResult) => (inp.method === 'theoretical' ? s.RfcTheoreticalAcc : s.RfcEmpiricalAcc);
  const detalle: MicropilesDetalle = {
    Fc, Fphi, Fr, Fe, Fu, FuT,
    fcd, fyd: fyd_cap, fydRaw: fyd_raw, deNet,
    Ac: A_concrete, AcInterior: (Math.PI / 4) * di * di,
    Npl: Fc_h + Fa_h, NplR: (Fc_h + Fa_h) * R,
    rMin: minCoverRequired,
    E0EL: E0 / EL, f: f_coef, me: me_coef, MEdRaw: MEd_raw, MEdEmpotramiento, mandaCabeza, MEd, NplTubo: Npl_rd, n: nAx, rho, MNRd: Mpl_rdm,
    Llibre, FuF: FU_FLEXION, zCamisa, broms,
    mu, pesoBulbo: pesoHasta(L),
    arranque: includeTension ? segments.map((s) => mu * accAdoptado(s) + pesoHasta(s.zFromTop) / 1.2) : null,
  };

  return {
    valid: true,
    length: L, nSegments: segments.length, segmentLength: dz, segments,
    RfcTheoretical, RfcEmpirical, RfcAdopted, ih, pulloutCapacity,
    dTotal, de, di, coverAdopted, re, As_y, As_d,
    Fc_h, Fa_h, R, crAdopted, crGoverning, crHypotheses, Fe, Nc_rd, Tc_rd, ic, it,
    he, hp, bc, t_chapa, eg, eg_min,
    Le, Lef, Mpl_rd, Vpl_rd, im, iv,
    sectionClass,
    settlementGranular, settlementCohesive,
    spacingMin, spacingMaxRec, spacingForNoGroup,
    checks,
    detalle,
  };
}
