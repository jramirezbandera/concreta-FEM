// Micropilotes — Guía Fomento 2005
// Tests cover: FTUX defaults, integración geotécnica, tope estructural,
// catálogo PIRESA, edge cases.
// Run: bun test src/test/calc/micropiles.test.ts

import { describe, expect, it } from 'vitest';
import { calcMicropiles } from '../../lib/calculations/micropiles.ts';
import { overallStatus } from '../../lib/calculations/checkFormat.ts';
import { micropilesDefaults, micropilesSoilDefaults, type SoilLayer } from '../../data/defaults.ts';
import { MICROPILE_TUBES, getTube, getTubeAreaGross, getTubeAreaNet } from '../../data/micropileTubes.ts';
import {
  weldThroatMin, interpolateF, interpolateMe, classifyCircularHollow,
  RE_BY_CORROSION_MATRIX, getCorrosionRe,
} from '../../data/micropileLookups.ts';

// FTUX replica la hoja Excel de referencia, que usó CR=7,5 y recubrimiento
// r=45,55 mm (d_struct=180) introducidos a mano. Por eso el baseline fija
// AMBOS overrides en MANUAL: así los números Excel (Nc_rd=686,67 kN, Fc_h=394,19,
// d_struct=180, etc.) se mantienen al margen de los auto-cálculos (pandeo CR=8
// y recubrimiento (Dn−de)/2 ⇒ d_struct=Dn), que tienen sus propios tests.
const baseInp  = {
  ...micropilesDefaults,
  crManualOverride: true, CR: 7.5,
  coverManualOverride: true, structuralCover: 45.55,
};
const baseSoil = micropilesSoilDefaults.map((l) => ({ ...l }));

// ── FTUX defaults ─────────────────────────────────────────────────────────────
describe('FTUX defaults', () => {
  it('result is valid', () => {
    const r = calcMicropiles(baseInp, baseSoil);
    expect(r.valid).toBe(true);
  });

  it('length = 16 m (cabeza -1 → apoyo -17, replica Excel)', () => {
    const r = calcMicropiles(baseInp, baseSoil);
    expect(r.length).toBeCloseTo(16, 3);
    expect(r.segmentLength).toBeCloseTo(0.32, 3);
    // 50 tramos más los cortes de tres cambios de estrato, el NF y los 5 m de pi
    // (12,5 y 15 m caen además entre nudos).
    expect(r.nSegments).toBe(55);
    expect(r.segments).toHaveLength(55);
  });

  it('no failing checks at FTUX', () => {
    const r = calcMicropiles(baseInp, baseSoil);
    for (const c of r.checks) {
      expect(c.status, `check ${c.id}`).not.toBe('fail');
    }
  });

  it('every check.article references Guía / EC3 / CTE', () => {
    const r = calcMicropiles(baseInp, baseSoil);
    for (const c of r.checks) {
      const ok = c.article.includes('Guía') || c.article.includes('EC3') ||
                 c.article.includes('CTE')  || c.article.includes('Criterio');
      expect(ok, `check ${c.id} article="${c.article}"`).toBe(true);
    }
  });

  it('Rfc_theoretical FTUX ≈ 469.71 kN (pi sólo a z ≥ 5 m, Guía §3.6.2)', () => {
    // Historia del número:
    //   Excel original: 738.66 kN (contador discreto de u sobre-estimaba).
    //   Fix C2 (u por σ' efectiva continua): 739.30 kN.
    //   Fix D1-bis (c=0 en granulares por norma): 496.28 kN. El estrato 4
    //     del FTUX se declaraba "granular" con c=280 kPa (Excel-isn't), lo
    //     que metía ~243 kN ficticios en los últimos 2 m del pilote en E4.
    //   Fix auditoría #47 (σv' real desde rasante, Guía §3.4): 515.98 kN.
    //     Antes σv arrancaba en 0 EN LA CABEZA (réplica Excel, conservador);
    //     ahora incluye la sobrecarga γ1·topDepth = 19·1 = 19 kPa (~+4%).
    //   Auditoría de motores 2026-11-12 (Guía §3.6.2): pi sólo a z ≥ 5 m.
    //     Se pierde pi/3 = 100 kPa en el fuste de 1 a 5 m bajo rasante, con
    //     el troceo de 0,32 m del motor (el estrato del segmento lo da su
    //     fondo): E1 de 1,00 a 3,24 m y E2 de 3,24 a 5,00 m.
    //     E1 φ 20 → tan(13,33°) = 0,23700: 100·0,23700/1,5 = 15,800 kPa × 2,24 m
    //     E2 φ 22 → tan(14,67°) = 0,26172: 100·0,26172/1,5 = 17,448 kPa × 1,76 m
    //     × π·0,185 = 0,58119 m → 20,570 + 17,847 = 38,42 kN
    //     515,98 − 38,42 = 477,56 kN.
    //   Auditoría de la 261223.1: tramos cortados en los cambios de estrato y con
    //     las tensiones de su punto medio, no las de su fondo: 469,71 kN.
    const r = calcMicropiles(baseInp, baseSoil);
    // Integral exacta: rfc lineal en cada estrato (σ′v a trozos lineal en z).
    const t = (g: number) => Math.tan((g * Math.PI) / 180);
    const k0 = (f: number) => 1 - Math.sin((f * Math.PI) / 180);
    const tramo = (h: number, sa: number, sb: number, f: number, pi: number) =>
      h * ((sa + sb) / 2 * k0(f) + pi) * t((2 / 3) * f) / 1.5;
    const sE1 = 3.3 * 19, s5 = sE1 + 1.7 * 20, sNF = s5 + 2.5 * 20, sE2 = sNF + 5 * 10, sE3 = sE2 + 2.5 * 10;
    const integral = tramo(2.3, 19, sE1, 20, 0)
      + tramo(1.7, sE1, s5, 22, 0) + tramo(2.5, s5, sNF, 22, 100) + tramo(5, sNF, sE2, 22, 100)
      + tramo(2.5, sE2, sE3, 28, 100) + 2.5 * 184 / 1.5
      + tramo(2, sE3, sE3 + 20, 28, 100);
    expect(r.RfcTheoretical).toBeCloseTo(integral * Math.PI * 0.185, 6);
    expect(r.RfcTheoretical).toBeCloseTo(469.71, 1);
  });

  it('ih FTUX ≈ 0.75 (Nc,d=350 / RfcAdopted=469,7)', () => {
    const r = calcMicropiles(baseInp, baseSoil);
    expect(r.ih).toBeCloseTo(350 / 469.71, 3);
    expect(r.ih).toBeLessThan(1);   // sigue siendo CUMPLE
  });

  it('Rfc_empirical: Σ rf,lím·h/Fr·π·Dn con los espesores exactos', () => {
    // El Excel de referencia da 675,17 kN porque asigna cada tramo de 0,32 m al
    // estrato de su fondo; con los espesores reales son 655,52.
    const r = calcMicropiles(baseInp, baseSoil);
    expect(r.RfcEmpirical).toBeCloseTo((80 * 9.2 + 250 * 2.5 + 250 * 2) / 1.65 * Math.PI * 0.185, 6);
  });

  it('Nc_rd: los 686,67 kN del Excel con el Fe que toca al NF (±1%)', () => {
    // El Excel divide por Fe = 1,30 con el NF a 7,5 m, sobre la punta: la Tabla 3.5
    // pide 1,50.
    const r = calcMicropiles(baseInp, baseSoil);
    const ref = 686.67 * 1.3 / 1.5;
    expect(r.Nc_rd).toBeGreaterThan(0.99 * ref);
    expect(r.Nc_rd).toBeLessThan(1.01 * ref);
  });

  it('Tc_rd matches Excel reference 952.95 kN exactly', () => {
    const r = calcMicropiles({ ...baseInp, connection: 'sleeve' }, baseSoil);
    expect(r.Tc_rd).toBeCloseTo(952.95, 1);
  });

  it('Fc_h matches Excel reference 394.19 kN', () => {
    const r = calcMicropiles(baseInp, baseSoil);
    expect(r.Fc_h).toBeCloseTo(394.19, 1);
  });

  it('Fa_h matches Excel reference 837.07 kN', () => {
    const r = calcMicropiles(baseInp, baseSoil);
    expect(r.Fa_h).toBeCloseTo(837.07, 1);
  });

  it('Mc,Rd = Excel 26,56 kNm × Fu,f 0,5 = 13,28 kNm (Guía A-4.1)', () => {
    // El Excel de referencia no lleva Fu,f; la Guía lo exige sin ensayos de la unión.
    const r = calcMicropiles(baseInp, baseSoil);
    expect(r.Mpl_rd).toBeCloseTo(26.56 * 0.5, 1);
  });

  it('method=theoretical selects RfcTheoretical as RfcAdopted', () => {
    const r = calcMicropiles({ ...baseInp, method: 'theoretical' }, baseSoil);
    expect(r.RfcAdopted).toBeCloseTo(r.RfcTheoretical, 3);
  });

  it('method=empirical selects RfcEmpirical as RfcAdopted', () => {
    const r = calcMicropiles({ ...baseInp, method: 'empirical' }, baseSoil);
    expect(r.RfcAdopted).toBeCloseTo(r.RfcEmpirical, 3);
  });

  // Solo el método seleccionado es una comprobación con veredicto. El otro se
  // sigue calculando y listando, pero como fila informativa: si no, un Rfc
  // empírico bajo sacaba "INCUMPLE" en la UI y en el PDF de un cálculo
  // teórico (y al revés), tumbando el veredicto global de un documento válido.
  it('el método de hundimiento NO adoptado se emite como fila neutral', () => {
    const theo = calcMicropiles({ ...baseInp, method: 'theoretical' }, baseSoil);
    expect(theo.checks.find((c) => c.id === 'hund-theoretical')!.status).not.toBe('neutral');
    const empRow = theo.checks.find((c) => c.id === 'hund-empirical')!;
    expect(empRow.status).toBe('neutral');
    expect(empRow.neutral).toBe(true);
    expect(empRow.utilization).toBe(0);
    expect(empRow.description).toContain('no adoptado');

    const emp = calcMicropiles({ ...baseInp, method: 'empirical' }, baseSoil);
    expect(emp.checks.find((c) => c.id === 'hund-empirical')!.status).not.toBe('neutral');
    const theoRow = emp.checks.find((c) => c.id === 'hund-theoretical')!;
    expect(theoRow.status).toBe('neutral');
    expect(theoRow.description).toContain('no adoptado');
  });

  it('el método no adoptado no arrastra el veredicto global a fail', () => {
    // designLoad alto: ambos métodos quedarían por encima de su Rfc. Con
    // method=empirical, la fila teórica debe quedar fuera del veredicto.
    const r = calcMicropiles({ ...baseInp, method: 'empirical', designLoad: 2000 }, baseSoil);
    const theoRow = r.checks.find((c) => c.id === 'hund-theoretical')!;
    expect(theoRow.status).toBe('neutral');
    expect(overallStatus([theoRow])).toBe('ok');
  });

  it('ih and ic utilizations < 1 (CUMPLE)', () => {
    const r = calcMicropiles(baseInp, baseSoil);
    expect(r.ih).toBeGreaterThan(0);
    expect(r.ih).toBeLessThan(1);
    expect(r.ic).toBeGreaterThan(0);
    expect(r.ic).toBeLessThan(1);
  });
});

// ── Discretización y tensiones efectivas ─────────────────────────────────────
describe('Discretización del fuste', () => {
  it('los tramos son contiguos, de 0,32 m como mucho, y ninguno cruza un cambio de estrato', () => {
    const r = calcMicropiles(baseInp, baseSoil);
    let techo = 1;
    for (const s of r.segments) {
      expect(s.zAbs - s.dz).toBeCloseTo(techo, 9);
      expect(s.dz).toBeLessThanOrEqual(0.32 + 1e-9);
      for (const z of [3.3, 12.5, 15, 7.5, 5]) {
        expect(techo < z - 1e-6 && s.zAbs > z + 1e-6).toBe(false);
      }
      techo = s.zAbs;
    }
  });

  it('first segment ends just below the pile head', () => {
    const r = calcMicropiles(baseInp, baseSoil);
    // cabeza = -1 → zHead abs = 1, fondo del primer segmento a 1 + 0.32 = 1.32
    expect(r.segments[0].zAbs).toBeCloseTo(1.32, 2);
    expect(r.segments[0].zFromTop).toBeCloseTo(0.32, 2);
  });

  it('last segment ends at the toe', () => {
    const r = calcMicropiles(baseInp, baseSoil);
    // apoyo abs = 17, fondo del último segmento = 17.0
    expect(r.segments.at(-1)!.zAbs).toBeCloseTo(17.0, 2);
    expect(r.segments.at(-1)!.zFromTop).toBeCloseTo(16.0, 2);
  });

  it('Rfc accumulator is monotonically increasing', () => {
    const r = calcMicropiles(baseInp, baseSoil);
    for (let i = 1; i < r.segments.length; i++) {
      expect(r.segments[i].RfcTheoreticalAcc)
        .toBeGreaterThanOrEqual(r.segments[i - 1].RfcTheoreticalAcc);
      expect(r.segments[i].RfcEmpiricalAcc)
        .toBeGreaterThanOrEqual(r.segments[i - 1].RfcEmpiricalAcc);
    }
  });

  it('water table reduces sigmaVeff below NF depth', () => {
    const r = calcMicropiles(baseInp, baseSoil);
    // NF at z=7.5; find segments just below and above
    const above = r.segments.find((s) => Math.abs(s.zAbs - 7.0) < 0.3);
    const below = r.segments.find((s) => Math.abs(s.zAbs - 8.0) < 0.3);
    expect(above).toBeDefined();
    expect(below).toBeDefined();
    // sigmaVeff should still grow with depth but slower below NF
    // (sanity check: not exhaustive)
    expect(below!.sigmaVeff).toBeGreaterThan(above!.sigmaVeff);
  });
});

// ── Tope estructural ─────────────────────────────────────────────────────────
describe('Tope estructural', () => {
  it('As_y matches catalog for Ø88,9 × 9 mm tube', () => {
    const r = calcMicropiles(baseInp, baseSoil);
    const tube = getTube('Ø88,9 × 9 mm');
    const expected = getTubeAreaGross(tube.de, tube.e);
    expect(r.As_y).toBeCloseTo(expected, 0);
    expect(r.As_y).toBeCloseTo(2259.12, 0);
  });

  it('As_d = As_y reduced by corrosion re (Tabla A-5.1)', () => {
    const r = calcMicropiles(baseInp, baseSoil);
    // re=0.6 mm (natural-undisturbed), de_net = 88.9 - 1.2 = 87.7
    // As_d = π/4·(87.7² − 70.9²) ≈ 2093 mm²
    expect(r.As_d).toBeGreaterThan(2050);
    expect(r.As_d).toBeLessThan(2150);
    expect(r.As_d).toBeLessThan(r.As_y);
  });

  it('Nc_rd positive and ic = Nc_d / Nc_rd', () => {
    const r = calcMicropiles(baseInp, baseSoil);
    expect(r.Nc_rd).toBeGreaterThan(0);
    expect(r.ic).toBeCloseTo(baseInp.designLoad / r.Nc_rd, 4);
    // Order of magnitude check vs Excel target (686.67 kN), tolerancia ±15%
    expect(r.Nc_rd).toBeGreaterThan(0.85 * 686.67);
    expect(r.Nc_rd).toBeLessThan(1.15 * 686.67);
  });

  it('R factor follows 1.07 − 0.027·CR ≤ 1', () => {
    const r = calcMicropiles({ ...baseInp, CR: 7.5 }, baseSoil);
    expect(r.R).toBeCloseTo(1.07 - 0.027 * 7.5, 4);
  });

  it('higher CR reduces Nc_rd (buckling penalty)', () => {
    const a = calcMicropiles({ ...baseInp, CR: 5 }, baseSoil);
    const b = calcMicropiles({ ...baseInp, CR: 15 }, baseSoil);
    expect(b.Nc_rd).toBeLessThan(a.Nc_rd);
  });

  it('Fe factor follows execution lookup (Guía Fomento Tabla 3.5)', () => {
    const a = calcMicropiles({ ...baseInp, execution: 'wt-below-no-casing-no-mud', waterTableDepth: 30 }, baseSoil);
    const b = calcMicropiles({ ...baseInp, execution: 'casing-lost', waterTableDepth: 30 }, baseSoil);
    expect(b.Fe).toBe(1.0);
    expect(a.Fe).toBe(1.30);
    // Lower Fe → higher Nc_rd
    expect(b.Nc_rd).toBeGreaterThan(a.Nc_rd);
  });

  it('Fe values match Guía Fomento Tabla 3.5 verbatim', () => {
    // Verificación 1:1 con la tabla oficial del PDF.
    expect(calcMicropiles({ ...baseInp, execution: 'wt-above-no-casing-no-mud' }, baseSoil).Fe).toBe(1.50);
    expect(calcMicropiles({ ...baseInp, execution: 'wt-below-no-casing-no-mud', waterTableDepth: 30 }, baseSoil).Fe).toBe(1.30);
    expect(calcMicropiles({ ...baseInp, execution: 'with-mud' },                  baseSoil).Fe).toBe(1.15);
    expect(calcMicropiles({ ...baseInp, execution: 'casing-recoverable' },        baseSoil).Fe).toBe(1.05);
    expect(calcMicropiles({ ...baseInp, execution: 'casing-lost' },               baseSoil).Fe).toBe(1.00);
  });
});

// ── Pandeo: auto-cálculo del CR (Guía 3.6.1 / Tabla 3.6) ──────────────────────
describe('Pandeo — CR auto-calculado', () => {
  // Caso de aceptación: E1 granular N=5 (floja), E2 granular N=11 (media),
  // E3 cohesivo su=184 (firme). Ø180, NF a z=3,0 m, cabeza a 1 m.
  const accSoil: SoilLayer[] = [
    { id: 1, type: 'granular', thickness:  3.0, gamma: 19, c: 0, phi: 28, Nspt:  5, su:   0, rflim: 0.05 },
    { id: 2, type: 'granular', thickness:  6.0, gamma: 20, c: 0, phi: 30, Nspt: 11, su:   0, rflim: 0.10 },
    { id: 3, type: 'cohesive', thickness: 10.0, gamma: 20, c: 0, phi: 26, Nspt: 35, su: 184, rflim: 0.20 },
  ];
  const accInp = {
    ...micropilesDefaults,
    crManualOverride: false, drillDiameter: 180, waterTableDepth: 3.0,
    topDepth: 1.0, toeDepth: 15.0,
  };

  // Guía §3.6.1 literal (auditoría 2026-11): tres criterios INDEPENDIENTES de
  // terreno inestable → tramo libre, CR = ΣH/D_R. Antes la arena floja sobre
  // el NF iba a CR=8 y el cohesivo su<15 a CR=12, «fuera de tabla».
  it('E1 (arena floja, N=5) es terreno inestable entero aunque esté sobre el NF', () => {
    // Tramo 1–3 m de E1 (2 m) inestable por (b); E2 (N=11) bajo el NF desde 3 m
    // con Cu n/d (<2) inestable por (a) de 3 a 9 m (6 m): ΣH = 8 m.
    // D_R = de = 88,9 mm → CR = 8/0,0889 = 90,0 → R = 0.
    const r = calcMicropiles(accInp, accSoil);
    expect(r.crAdopted).toBeCloseTo(8 / 0.0889, 1);
    expect(r.R).toBe(0);
    expect(r.crGoverning.toLowerCase()).toContain('inestable');
    expect(r.crGoverning).toContain('E1');
    const inestable = r.crHypotheses.find((h) => /E1: arena floja.*INESTABLE/.test(h.text));
    expect(inestable?.level).toBe('warn');   // avisos van en severidad 'warn' (UI ámbar)
    expect(r.crHypotheses.some((h) => /fuera de tabla/i.test(h.text))).toBe(false);
  });

  it('arena floja sobre el NF: 3 m → CR = H/D_R = 33,7 y R = 0,16 (caso de la auditoría)', () => {
    const soil = [
      { id: 1, type: 'granular' as const, thickness: 4, gamma: 19, c: 0, phi: 28, Nspt: 5, su: 0, rflim: 0.05 },
      { id: 2, type: 'granular' as const, thickness: 20, gamma: 20, c: 0, phi: 34, Nspt: 35, su: 0, rflim: 0.2, Cu: 3 },
    ];
    const r = calcMicropiles({ ...accInp, waterTableDepth: 30, topDepth: 1, toeDepth: 12 }, soil);
    expect(r.crAdopted).toBeCloseTo(3 / 0.0889, 1);           // 33,75
    expect(r.R).toBeCloseTo(1.07 - 0.027 * (3 / 0.0889), 3);  // 0,159
  });

  it('N = 10 ya es floja (Tabla A-6.2: 5–10 floja, 11–30 media)', () => {
    const soil = [{ id: 1, type: 'granular' as const, thickness: 20, gamma: 19, c: 0, phi: 30, Nspt: 10, su: 0, rflim: 0.1 }];
    const r = calcMicropiles({ ...accInp, waterTableDepth: 30, topDepth: 0.5, toeDepth: 10 }, soil);
    expect(r.crGoverning.toLowerCase()).toContain('inestable');
  });

  it('E2 (granular media que CRUZA el NF, Cu<2): la porción saturada es inestable (a)', () => {
    // NF a 3,0 m, tramo 0,5–10 m: 7 m saturados con Cu n/d (<2) → inestable por
    // (a), CR = 7/0,0889 = 78,7 → R = 0. La porción seca (2,5 m) aportaría la
    // fila media (CR 7,95), pero gobierna el mayor.
    const only = [{ ...accSoil[1], id: 1, thickness: 20 }];
    const r = calcMicropiles({ ...accInp, topDepth: 0.5, toeDepth: 10 }, only);
    expect(r.crAdopted).toBeCloseTo(7 / 0.0889, 1);
    expect(r.R).toBe(0);
  });

  it('E2 con Cu ≥ 2: la media cruza el NF sin inestable y penaliza toda la capa por la fila media', () => {
    // N=11 → I_D = 0,365 → CR = 7,95 → R = 1,07 − 0,027·7,95 = 0,8554
    const only = [{ ...accSoil[1], id: 1, thickness: 20, Cu: 3 }];
    const r = calcMicropiles({ ...accInp, topDepth: 0.5, toeDepth: 10 }, only);
    expect(r.crAdopted).toBeCloseTo(7.95, 2);
    expect(r.R).toBeCloseTo(1.07 - 0.027 * 7.95, 4);
  });

  it('granular media íntegra bajo NF con Cu<2 es terreno inestable (a) — antes R=1', () => {
    // NF en superficie: los 9,5 m del tramo están saturados → CR = 9,5/0,0889 → R = 0.
    const only = [{ ...accSoil[1], id: 1, thickness: 20 }];
    const r = calcMicropiles({ ...accInp, waterTableDepth: 0, topDepth: 0.5, toeDepth: 10 }, only);
    expect(r.crGoverning.toLowerCase()).toContain('inestable');
    expect(r.R).toBe(0);
  });

  it('granular DENSA bajo NF con Cu<2 también es inestable (a no distingue compacidad)', () => {
    const soil = [{ id: 1, type: 'granular' as const, thickness: 20, gamma: 20, c: 0, phi: 34, Nspt: 40, su: 0, rflim: 0.2 }];
    const r = calcMicropiles({ ...accInp, waterTableDepth: 8, topDepth: 0.5, toeDepth: 10 }, soil);
    // 2 m saturados (8–10 m) → CR = 2/0,0889 = 22,5
    expect(r.crAdopted).toBeCloseTo(2 / 0.0889, 1);
    const conCu = calcMicropiles({ ...accInp, waterTableDepth: 8, topDepth: 0.5, toeDepth: 10 }, [{ ...soil[0], Cu: 3 }]);
    expect(conCu.crAdopted).toBe(0);
    expect(conCu.R).toBe(1);
  });

  it('oracle: arena media N=20 con Cu≥2, NF a mitad de capa → CR=7.50, R=0.8675', () => {
    // I_D = lerp(20; 10→30; 0.35→0.65) = 0.50 → CR = lerp(0.50) = 7.50
    // R = 1.07 − 0.027·7.50 = 0.8675 (Tabla 3.6 Guía Fomento)
    const soil = [{ id: 1, type: 'granular' as const, thickness: 20, gamma: 20, c: 0, phi: 30, Nspt: 20, su: 0, rflim: 0.1, Cu: 3 }];
    const r = calcMicropiles({ ...accInp, waterTableDepth: 5, topDepth: 0.5, toeDepth: 10 }, soil);
    expect(r.crAdopted).toBeCloseTo(7.50, 3);
    expect(r.R).toBeCloseTo(0.8675, 4);
  });

  it('E3 (cohesivo firme su>50) no penaliza (R=1)', () => {
    const only = [{ ...accSoil[2], id: 1, thickness: 20 }];
    const r = calcMicropiles({ ...accInp, topDepth: 0.5, toeDepth: 10 }, only);
    expect(r.crAdopted).toBe(0);
    expect(r.R).toBe(1);
  });

  it('granular media penaliza si está permanentemente sobre el NF', () => {
    const soil = [{ id: 1, type: 'granular' as const, thickness: 20, gamma: 19, c: 0, phi: 30, Nspt: 11, su: 0, rflim: 0.1 }];
    // NF profundo → todo el tramo sobre NF → activa la fila media (CR 8…7).
    const r = calcMicropiles({ ...accInp, waterTableDepth: 30, topDepth: 0.5, toeDepth: 10 }, soil);
    expect(r.crAdopted).toBeGreaterThan(7);
    expect(r.crAdopted).toBeLessThanOrEqual(8);
    expect(r.R).toBeLessThan(1);
  });

  it('granular media con Cu≥2 penaliza aunque esté bajo NF', () => {
    const soil = [{ id: 1, type: 'granular' as const, thickness: 20, gamma: 19, c: 0, phi: 30, Nspt: 11, su: 0, rflim: 0.1, Cu: 3 }];
    const r = calcMicropiles({ ...accInp, waterTableDepth: 0, topDepth: 0.5, toeDepth: 10 }, soil);
    expect(r.crAdopted).toBeGreaterThan(0);
    expect(r.R).toBeLessThan(1);
  });

  it('arena floja saturada (bajo NF, Cu<2) → terreno inestable CR=ΣH/D_R', () => {
    // Tramo floja íntegro bajo NF (NF en superficie) → inestable. H≈9.5 m,
    // D_R = de (Ø88,9 default) → CR = H/D_R muy alto → R acotado a 0.
    const soil = [{ id: 1, type: 'granular' as const, thickness: 20, gamma: 19, c: 0, phi: 28, Nspt: 5, su: 0, rflim: 0.05 }];
    const r = calcMicropiles({ ...accInp, drillDiameter: 200, waterTableDepth: 0, topDepth: 0.5, toeDepth: 10 }, soil);
    expect(r.crGoverning.toLowerCase()).toContain('inestable');
    expect(r.R).toBe(0);   // doble cota inferior
  });

  it('arena floja que CRUZA el NF → todo el tramo es inestable, no sólo la parte saturada', () => {
    // Capa floja, NF a 4 m, tramo 0,5–10 m: los 9,5 m cuentan (b), estén
    // sobre o bajo el NF → CR = 9,5/0,0889 = 106,9 → R = 0.
    const soil = [{ id: 1, type: 'granular' as const, thickness: 20, gamma: 19, c: 0, phi: 28, Nspt: 5, su: 0, rflim: 0.05 }];
    const r = calcMicropiles({ ...accInp, waterTableDepth: 4, topDepth: 0.5, toeDepth: 10 }, soil);
    expect(r.crGoverning.toLowerCase()).toContain('inestable');
    expect(r.crAdopted).toBeCloseTo(9.5 / 0.0889, 1);
  });

  it('R=0 (CR≥40) marca el check de pandeo como fail (tope nulo)', () => {
    const r = calcMicropiles({ ...baseInp, crManualOverride: true, CR: 45 }, baseSoil);
    expect(r.R).toBe(0);
    const buckling = r.checks.find((c) => c.id === 'buckling');
    expect(buckling?.status).toBe('fail');
  });

  it('cohesivo blando sin su usa correlación su≈6·N', () => {
    // N=5 → su≈30 kPa → consistencia media (25–50) → penaliza con CR 8…7.
    const soil = [{ id: 1, type: 'cohesive' as const, thickness: 20, gamma: 19, c: 0, phi: 24, Nspt: 5, su: 0, rflim: 0.1 }];
    const r = calcMicropiles({ ...accInp, topDepth: 0.5, toeDepth: 10 }, soil);
    expect(r.crAdopted).toBeGreaterThan(0);
    expect(r.crHypotheses.some((h) => /correlación|correlacion/i.test(h.text))).toBe(true);
  });

  it('cabeza sobre rasante (topDepth<0) → tramo libre CR=ΣH/D_R', () => {
    // Micropilote que sobresale 2 m del terreno; resto en granular denso
    // (competente) → solo el tramo libre gobierna. D_R = de (Ø88,9 default).
    const soil = [{ id: 1, type: 'granular' as const, thickness: 15, gamma: 20, c: 0, phi: 34, Nspt: 35, su: 0, rflim: 0.2 }];
    const r = calcMicropiles({ ...accInp, topDepth: -2, toeDepth: 8, waterTableDepth: 20 }, soil);
    expect(r.crGoverning.toLowerCase()).toContain('libre');
    expect(r.crAdopted).toBeCloseTo(2 / (88.9 / 1000), 1);   // ≈22.5
    expect(r.R).toBeGreaterThan(0);
    expect(r.R).toBeLessThan(1);
  });

  it('cabeza sobre rasante: el tramo al aire ni roza ni pesa como terreno', () => {
    // Antes se integraba la L entera con el primer estrato: con la cabeza a
    // −1,5 salía Rfc = 239,7 kN (92 % CUMPLE con 220) en vez de ~202,7.
    const libre = calcMicropiles({ ...micropilesDefaults, topDepth: -1.5, toeDepth: 12, designLoad: 220 }, micropilesSoilDefaults);
    const enRasante = calcMicropiles({ ...micropilesDefaults, topDepth: 0, toeDepth: 12, designLoad: 220 }, micropilesSoilDefaults);
    expect(libre.RfcTheoretical).toBeCloseTo(enRasante.RfcTheoretical, -1);
    expect(Math.abs(libre.RfcTheoretical / enRasante.RfcTheoretical - 1)).toBeLessThan(0.01);
    expect(libre.ih).toBeGreaterThan(1);
    for (const s of libre.segments.filter((x) => x.zAbs <= 0)) {
      expect(s.rfcTheoretical).toBe(0);
      expect(s.rfcEmpirical).toBe(0);
      expect(s.sigmaVeff).toBe(0);
    }
  });

  it('cohesivo blando (15≤su≤25) → CR 12…8 interpolado', () => {
    const soil = [{ id: 1, type: 'cohesive' as const, thickness: 15, gamma: 19, c: 0, phi: 24, Nspt: 0, su: 20, rflim: 0.1 }];
    const r = calcMicropiles({ ...accInp, topDepth: 0.5, toeDepth: 10 }, soil);
    expect(r.crAdopted).toBeCloseTo(10, 3);                  // lerp(20,15,25,12,8)=10
    expect(r.R).toBeCloseTo(1.07 - 0.027 * 10, 4);           // 0.80
  });

  it('cohesivo muy blando (su<15) → terreno inestable (c), CR = H/D_R', () => {
    // Tramo 0,5–10 m → CR = 9,5/0,0889 = 106,9 → R = 0. Antes: CR=12 «fuera de tabla».
    const soil = [{ id: 1, type: 'cohesive' as const, thickness: 15, gamma: 19, c: 0, phi: 22, Nspt: 0, su: 10, rflim: 0.1 }];
    const r = calcMicropiles({ ...accInp, topDepth: 0.5, toeDepth: 10 }, soil);
    expect(r.crGoverning.toLowerCase()).toContain('inestable');
    expect(r.crAdopted).toBeCloseTo(9.5 / 0.0889, 1);
    expect(r.R).toBe(0);
    expect(r.crHypotheses.some((h) => /fuera de tabla/i.test(h.text))).toBe(false);
  });

  it('override manual ignora el auto-cálculo', () => {
    const r = calcMicropiles({ ...accInp, crManualOverride: true, CR: 3 }, accSoil);
    expect(r.crAdopted).toBe(3);
    expect(r.R).toBeCloseTo(1.07 - 0.027 * 3, 4);
  });

  // Auditoría 2026-11: un cohesivo atravesado sin su ni NSPT no se puede
  // clasificar en la Tabla 3.6. Antes «no evaluado (no penaliza)» → R = 1.
  describe('cohesivo sin su ni NSPT', () => {
    const densa = { id: 1, type: 'granular' as const, thickness: 4, gamma: 20, c: 0, phi: 34, Nspt: 40, su: 0, rflim: 0.2, Cu: 3 };
    const sinDatos = { id: 2, type: 'cohesive' as const, thickness: 6, gamma: 19, c: 0, phi: 22, Nspt: 0, su: 0, rflim: 0.08 };
    const apoyo = { id: 3, type: 'granular' as const, thickness: 20, gamma: 20, c: 0, phi: 34, Nspt: 40, su: 0, rflim: 0.2, Cu: 3 };
    const inp = { ...accInp, waterTableDepth: 30, topDepth: 0.5, toeDepth: 12 };

    it('si el pilote lo atraviesa, el cálculo se invalida con CR automático', () => {
      const r = calcMicropiles(inp, [densa, sinDatos, apoyo]);
      expect(r.valid).toBe(false);
      expect(r.error).toMatch(/E2 \(cohesivo\): falta su o NSPT/);
      expect(r.checks).toHaveLength(0);
    });

    it('bajo el apoyo no influye en el pandeo: el cálculo sigue', () => {
      const r = calcMicropiles({ ...inp, toeDepth: 3.5 }, [densa, sinDatos, apoyo]);
      expect(r.valid).toBe(true);
      expect(r.R).toBe(1);
    });

    it('con CR manual no se invalida', () => {
      const r = calcMicropiles({ ...inp, crManualOverride: true, CR: 5 }, [densa, sinDatos, apoyo]);
      expect(r.valid).toBe(true);
      expect(r.crAdopted).toBe(5);
    });

    it('con NSPT y sin su se clasifica por la correlación su ≈ 6·N', () => {
      const r = calcMicropiles(inp, [densa, { ...sinDatos, Nspt: 2 }, apoyo]);
      // su ≈ 12 kPa < 15 → inestable (c): 6 m → CR = 6/0,0889
      expect(r.valid).toBe(true);
      expect(r.crAdopted).toBeCloseTo(6 / 0.0889, 1);
    });
  });
});

// ── Pandeo — ORACLE Tabla 3.6 (cálculo a mano) ────────────────────────────────
// Estos valores NO se re-derivan de la fórmula en el test: son el resultado de
// aplicar A MANO las bandas e interpolaciones de la Tabla 3.6 (Guía Fomento
// §3.6.1) a cada perfil, y se fijan como constantes oracle. Si la lógica de
// clasificación/interpolación/selección del motor deriva, estos literales
// rompen. (No es un ejemplo numérico publicado de la Guía — es la aritmética
// de la tabla resuelta a mano, eng review 2026-06-02.)
describe('Pandeo — oracle Tabla 3.6 (hand-calc)', () => {
  const inpBase = {
    ...micropilesDefaults,
    crManualOverride: false, drillDiameter: 180,
    topDepth: 0.5, toeDepth: 10,
  };

  it('A · cohesivo medio su=40 → CR=7.40, R=0.8702', () => {
    // medio (25–50): CR = 8 − (40−25)/25·(8−7) = 8 − 0.60 = 7.40
    // R = 1.07 − 0.027·7.40 = 0.8702
    const soil = [{ id: 1, type: 'cohesive' as const, thickness: 15, gamma: 19, c: 0, phi: 25, Nspt: 0, su: 40, rflim: 0.1 }];
    const r = calcMicropiles(inpBase, soil);
    expect(r.crAdopted).toBeCloseTo(7.40, 2);
    expect(r.R).toBeCloseTo(0.8702, 4);
  });

  it('B · granular media N=20 sobre NF → I_D=0.50, CR=7.50, R=0.8675', () => {
    // I_D = 0.35 + (20−10)/20·0.30 = 0.50
    // CR = 8 − (0.50−0.35)/0.30·(8−7) = 7.50 ; R = 1.07 − 0.027·7.50 = 0.8675
    const soil = [{ id: 1, type: 'granular' as const, thickness: 15, gamma: 19, c: 0, phi: 32, Nspt: 20, su: 0, rflim: 0.1 }];
    const r = calcMicropiles({ ...inpBase, waterTableDepth: 30 }, soil); // NF profundo → todo sobre NF
    expect(r.crAdopted).toBeCloseTo(7.50, 2);
    expect(r.R).toBeCloseTo(0.8675, 4);
  });

  it('C · E1 cohesivo su=18 vs E2 granular N=25: gobierna E1, CR=10.80, R=0.7784', () => {
    // E1 blando (15–25): CR = 12 − (18−15)/10·(12−8) = 10.80
    // E2 media sobre NF: I_D = 0.35+(25−10)/20·0.30 = 0.575 → CR = 8 − (0.575−0.35)/0.30 = 7.25
    // peor = E1 (10.80) ; R = 1.07 − 0.027·10.80 = 0.7784
    const soil = [
      { id: 1, type: 'cohesive' as const, thickness:  6, gamma: 19, c: 0, phi: 24, Nspt: 0,  su: 18, rflim: 0.1 },
      { id: 2, type: 'granular' as const, thickness: 15, gamma: 20, c: 0, phi: 32, Nspt: 25, su: 0,  rflim: 0.2 },
    ];
    const r = calcMicropiles({ ...inpBase, toeDepth: 18, waterTableDepth: 30 }, soil);
    expect(r.crGoverning).toContain('E1');
    expect(r.crAdopted).toBeCloseTo(10.80, 2);
    expect(r.R).toBeCloseTo(0.7784, 4);
  });
});

// ── Recubrimiento estructural: auto (d_struct=Dn) vs manual ───────────────────
describe('Recubrimiento estructural — auto vs override', () => {
  const tubeDe = 88.9;   // Ø88,9 default → de=88.9 mm

  it('auto: r = (Dn−de)/2 ⇒ d_struct = Dn exactamente', () => {
    const r = calcMicropiles(
      { ...micropilesDefaults, crManualOverride: true, CR: 7.5, coverManualOverride: false, drillDiameter: 185 },
      baseSoil,
    );
    expect(r.valid).toBe(true);
    expect(r.coverAdopted).toBeCloseTo((185 - tubeDe) / 2, 2);  // 48.05
    expect(r.dTotal).toBeCloseTo(185, 2);                        // bulbo = barreno
  });

  it('override manual usa el r tecleado (d_struct = de + 2r)', () => {
    const r = calcMicropiles(
      { ...micropilesDefaults, crManualOverride: true, CR: 7.5, coverManualOverride: true, structuralCover: 45.55, drillDiameter: 185 },
      baseSoil,
    );
    expect(r.coverAdopted).toBeCloseTo(45.55, 2);
    expect(r.dTotal).toBeCloseTo(180, 2);   // replica el Excel (d_struct=180<185)
  });

  it('auto con barreno demasiado pequeño (< r_min) → invalida', () => {
    // Dn=110, de=88.9 → (110−88.9)/2 = 10.55 mm < 20 (lechada+compresión).
    const r = calcMicropiles(
      { ...micropilesDefaults, coverManualOverride: false, drillDiameter: 110 },
      baseSoil,
    );
    expect(r.valid).toBe(false);
    expect(r.error).toMatch(/recubrimiento/i);
  });
});

// ── Catálogo PIRESA ──────────────────────────────────────────────────────────
describe('Catálogo PIRESA', () => {
  it('every tube has positive de and e', () => {
    for (const t of MICROPILE_TUBES) {
      expect(t.de).toBeGreaterThan(0);
      expect(t.e).toBeGreaterThan(0);
      expect(t.label.length).toBeGreaterThan(0);
    }
  });

  it('getTube returns default for unknown label', () => {
    const t = getTube('NONEXISTENT');
    expect(t.label).toBe('Ø88,9 × 9 mm');
  });

  it('getTubeAreaGross Ø88,9 × 9 = 2259.12 mm² ± 0.5', () => {
    expect(getTubeAreaGross(88.9, 9)).toBeCloseTo(2259.12, 1);
  });

  it('getTubeAreaNet reduces with re > 0', () => {
    const gross = getTubeAreaGross(88.9, 9);
    const net   = getTubeAreaNet(88.9, 9, 0.6);
    expect(net).toBeLessThan(gross);
  });
});

// ── Soldadura ────────────────────────────────────────────────────────────────
describe('Garganta de soldadura (Guía Fomento Tabla A-5.1)', () => {
  it('weldThroatMin matches official table verbatim', () => {
    // Tabla A-5.1 oficial: 3 < t < 10 → eg > 3;  10 ≤ t ≤ 20 → eg > 4,5
    expect(weldThroatMin(4)).toBe(3);     // 3 < 4 < 10
    expect(weldThroatMin(6)).toBe(3);     // 3 < 6 < 10
    expect(weldThroatMin(9)).toBe(3);     // 3 < 9 < 10
    expect(weldThroatMin(10)).toBe(4.5);  // 10 ≤ 10 ≤ 20
    expect(weldThroatMin(15)).toBe(4.5);  // 10 ≤ 15 ≤ 20
    expect(weldThroatMin(20)).toBe(4.5);  // 10 ≤ 20 ≤ 20
  });

  it('weldThroatMin returns null outside table range', () => {
    expect(weldThroatMin(3)).toBe(null);   // t ≤ 3 (mínimo absoluto Guía)
    expect(weldThroatMin(2)).toBe(null);
    expect(weldThroatMin(21)).toBe(null);  // t > 20 (fuera de tabla)
  });

  it('FTUX welding throat passes (eg=6 ≥ eg_min=3 for t=9mm)', () => {
    const r = calcMicropiles(baseInp, baseSoil);
    const c = r.checks.find((x) => x.id === 'welding-throat');
    expect(c).toBeDefined();
    expect(c!.status).toBe('ok');
  });

  it('tubo con espesor fuera de tabla A-5.1 invalida cálculo', () => {
    // No hay ningún tubo PIRESA con t=2 (mínimo es 5.5 mm), pero verificamos
    // la rama de error con un t simulado vía un tubo extremo del catálogo.
    // El catálogo actual es 5.5–9 mm, todos dentro del rango → este test
    // documenta la rama por si en el futuro se añade un tubo de pared fina.
    // Para forzar el path: weldThroatMin(2) ya devuelve null → cubierto arriba.
    expect(weldThroatMin(2)).toBe(null);
  });
});

// ── Empujes horizontales (Guía 3.7) ──────────────────────────────────────────
describe('Empujes horizontales', () => {
  it('without applied M/V utilization is zero', () => {
    const r = calcMicropiles(baseInp, baseSoil);
    expect(r.im).toBeCloseTo(0, 3);
    expect(r.iv).toBeCloseTo(0, 3);
  });

  it('Mpl,rd and Vpl,rd are positive', () => {
    const r = calcMicropiles(baseInp, baseSoil);
    expect(r.Mpl_rd).toBeGreaterThan(0);
    expect(r.Vpl_rd).toBeGreaterThan(0);
  });

  it('Le and Lef are positive', () => {
    const r = calcMicropiles(baseInp, baseSoil);
    expect(r.Le).toBeGreaterThan(0);
    expect(r.Lef).toBeGreaterThan(0);
    expect(r.Lef).toBeGreaterThan(r.Le);   // f_lef · 1.2 > 1
  });

  it('Le con I = π/64·(deNet⁴−di⁴) — oracle manual (fix auditoría #13)', () => {
    // Ø88.9×9, re=0.60 → deNet=87.7, di=70.9:
    //   Ia = π/64·(87.7⁴−70.9⁴) = 1.6635e6 mm⁴ = 1.6635e-6 m⁴
    //   Le = (3·Ea·Ia/EL)^0.25 = (3·210e6·1.6635e-6/500000)^0.25 = 0.214 m
    // Pre-fix con π/4 (inercia ×16): Le = 0.438 m — el doble exacto (16^0.25=2),
    // reportado al proyectista como longitud de empotramiento ficticio errónea.
    const r = calcMicropiles(baseInp, baseSoil);
    expect(r.Le).toBeCloseTo(0.214, 3);
  });

  it('interacción M-N: MN,Rd = Mpl,Rd·(1−n^1.7) — oracle manual (fix auditoría #15)', () => {
    // FTUX Ø88.9×9 S550: Npl,Rd = As_d·(fy/1.1) = 2092.7·500.9/1000 = 1048.2 kN
    // n = 350/1048.2 = 0.334 → 1−n^1.7 = 0.845
    // Mc,Rd (sin axil) = 26.56 × Fu,f 0,5 = 13.28 kNm → MN,Rd = 11.22 kNm (CE Anejo 22 §6.2.9, CHS clase 1/2)
    // Pre-fix el check de flexión usaba Mpl,Rd sin reducir por el axil concomitante.
    const rN = calcMicropiles({ ...baseInp, baseShear: 50, baseMoment: 100 }, baseSoil);
    const r0 = calcMicropiles({ ...baseInp, baseShear: 50, baseMoment: 100, designLoad: 0.001 }, baseSoil);
    const bN = rN.checks.find((c) => c.id === 'bending')!;
    const b0 = r0.checks.find((c) => c.id === 'bending')!;
    // El límite viaja como número en SI (`limitNum`), no como texto ya
    // formateado: la fila se pinta en el sistema del usuario.
    expect(b0.limitNum!).toBeCloseTo(26.56 / 2, 1);   // n ≈ 0 → sin reducción
    expect(bN.limitNum! / b0.limitNum!).toBeCloseTo(22.44 / 26.56, 2);   // n = 0.334 → ×0.845
  });

  // ── Fix C4 — MEd = (M₀ + V·Lef) · me en el empotramiento ficticio ────────
  it('cortante en cabeza sin momento aplicado produce flexión (MEd = V·Lef·me)', () => {
    // Antes el código solo chequeaba im = M/Mpl, ignorando V·Lef.
    // Si baseShear>0 y baseMoment=0, im debe ser positivo (V crea momento).
    // Tras añadir me (Tabla 3.9): MEd_final = V·Lef·me. me sale de Lℓ/Le,
    // con Lℓ el tramo LIBRE sobre rasante: cabeza enterrada → me = 0,45.
    const r = calcMicropiles(
      { ...baseInp, baseMoment: 0, baseShear: 50 },
      baseSoil,
    );
    expect(r.im).toBeGreaterThan(0);
    const bend = r.checks.find((c) => c.id === 'bending');
    expect(bend).toBeDefined();
    const expectedMEd = 50 * r.Lef * 0.45;        // V·Lef·me (FTUX Lℓ = 0 → me = 0,45)
    expect(bend!.valueNum!).toBeCloseTo(expectedMEd, 2);
  });

  it('cortante VEd no incluye conversión M→V ficticia', () => {
    // Antes Vd_tot = Vd + M/(Lef/2). Ahora VEd = Vd a secas.
    const r = calcMicropiles(
      { ...baseInp, baseMoment: 100, baseShear: 20 },
      baseSoil,
    );
    const shear = r.checks.find((c) => c.id === 'shear');
    expect(shear!.valueNum!).toBeCloseTo(20, 6);   // VEd = 20, no 20 + 100/(Lef/2)
  });
});

// ── Edge cases ───────────────────────────────────────────────────────────────
describe('Edge cases', () => {
  it('Nc,d > Rfc,d → ih fails (utilization ≥ 1)', () => {
    const r = calcMicropiles({ ...baseInp, designLoad: 2000 }, baseSoil);
    expect(r.ih).toBeGreaterThanOrEqual(1);
    const c = r.checks.find((x) => x.id === 'hund-theoretical');
    expect(c!.status).toBe('fail');
  });

  it('effort=tension adds pullout check', () => {
    const r = calcMicropiles({ ...baseInp, effort: 'tension' }, baseSoil);
    const pull = r.checks.find((x) => x.id === 'pullout');
    expect(pull).toBeDefined();
    expect(r.it).toBeDefined();
  });

  it('effort=compression has no pullout check', () => {
    const r = calcMicropiles({ ...baseInp, effort: 'compression' }, baseSoil);
    expect(r.checks.find((x) => x.id === 'pullout')).toBeUndefined();
    expect(r.it).toBeUndefined();
  });

  it('water table above pile head computes (NF sobre cabeza, todo el fuste sumergido)', () => {
    // waterTableDepth = 0.5 m → menor que topDepth=1.0 m → NF queda 0.5 m
    // SOBRE la cabeza del pilote, todo el fuste tiene presencia de agua.
    const r = calcMicropiles({ ...baseInp, waterTableDepth: 0.5 }, baseSoil);
    expect(r.valid).toBe(true);
  });

  it('single-stratum soil computes', () => {
    const single = [{ id: 1, type: 'cohesive' as const, thickness: 30, gamma: 19, c: 100, phi: 25, Nspt: 25, su: 0, rflim: 0.15 }];
    const r = calcMicropiles(baseInp, single);
    expect(r.valid).toBe(true);
    expect(r.RfcTheoretical).toBeGreaterThan(0);
  });

  it('invalid input — toe above head → invalid', () => {
    // toeDepth=0.5 m < topDepth=1 m → apoyo POR ENCIMA de la cabeza.
    const r = calcMicropiles({ ...baseInp, toeDepth: 0.5 }, baseSoil);
    expect(r.valid).toBe(false);
  });

  it('soilModulusEmbed ≤ 0 → invalid (fix auditoría #50)', () => {
    // Antes Math.max(1, EL) clampaba en silencio y producía un Le enorme.
    expect(calcMicropiles({ ...baseInp, soilModulusEmbed: 0 }, baseSoil).valid).toBe(false);
    expect(calcMicropiles({ ...baseInp, soilModulusEmbed: -100 }, baseSoil).valid).toBe(false);
  });

  it('peso de lechada con empuje hidrostático bajo el NF (fix auditoría #48)', () => {
    // Con NF alto, el tramo sumergido del bulbo pesa γ'≈15 (no 25): la
    // capacidad de arranque baja respecto a un pilote seco equivalente.
    const seco = calcMicropiles(
      { ...baseInp, effort: 'tension', waterTableDepth: 50 }, baseSoil,
    );
    const sumergido = calcMicropiles(
      { ...baseInp, effort: 'tension', waterTableDepth: 1 }, baseSoil,
    );
    expect(seco.pulloutCapacity).toBeDefined();
    expect(sumergido.pulloutCapacity).toBeDefined();
    // El peso muerto sumergido es menor → pullout menor (μ·Rfc también cambia,
    // pero el término Wcrete pierde (25−15)/25 = 40% bajo el NF).
    expect(sumergido.pulloutCapacity!).toBeLessThan(seco.pulloutCapacity!);
  });

  it('invalid input — empty soil → invalid', () => {
    const r = calcMicropiles(baseInp, []);
    expect(r.valid).toBe(false);
  });

  it('invalid input — negative drillDiameter → invalid', () => {
    const r = calcMicropiles({ ...baseInp, drillDiameter: -100 }, baseSoil);   // mm
    expect(r.valid).toBe(false);
  });

  it('aggressive corrosion env reduces As_d more', () => {
    const a = calcMicropiles({ ...baseInp, corrosionEnv: 'natural-undisturbed' },       baseSoil);
    const b = calcMicropiles({ ...baseInp, corrosionEnv: 'fill-aggressive-loose' },     baseSoil);
    expect(b.As_d).toBeLessThan(a.As_d);
    expect(b.Nc_rd).toBeLessThan(a.Nc_rd);
  });

  it('connection=other halves the steel contribution', () => {
    const a = calcMicropiles({ ...baseInp, connection: 'sleeve' }, baseSoil);
    const b = calcMicropiles({ ...baseInp, connection: 'other' }, baseSoil);
    expect(b.Fa_h).toBeLessThan(a.Fa_h);
  });
});

// ── Fix C1 — bulbo estructural ≤ perforación ─────────────────────────────────
describe('Validación d_struct ≤ Dn (fix C1)', () => {
  it('rechaza configuración con d_struct > Dn perforación', () => {
    // Ø88,9 + 2·45,55 = 180 mm. Si Dn = 150 mm → debe invalidar.
    const r = calcMicropiles({ ...baseInp, drillDiameter: 150 }, baseSoil);
    expect(r.valid).toBe(false);
    expect(r.error).toMatch(/bulbo estructural/);
  });

  it('acepta Dn justo igual al bulbo estructural', () => {
    // Ø88,9 + 2·45,55 = 180 mm exacto.
    const r = calcMicropiles({ ...baseInp, drillDiameter: 180 }, baseSoil);
    expect(r.valid).toBe(true);
  });
});

// ── Fix C2 — semántica del nivel freático ────────────────────────────────────
describe('NF — semántica única u = γw·max(0, zBot−zWater) (fix C2)', () => {
  it('NF sobre la cabeza satura todo el fuste con u > 0 desde el primer segmento', () => {
    // waterTableDepth = 0.5 m (sobre topDepth = 1 m).
    // zWaterHead = 0.5 − 1 = −0.5 m → max(0, zBot − (−0.5)) = zBot + 0.5 > 0
    // para cualquier segmento. Resultado: Rfc menor que con NF dentro del pilote.
    const dryHigh = calcMicropiles(
      { ...baseInp, waterTableDepth: 200 },                     // NF imposiblemente bajo
      baseSoil,
    );
    const submerged = calcMicropiles(
      { ...baseInp, waterTableDepth: 0.5 },                     // NF sobre la cabeza
      baseSoil,
    );
    expect(submerged.valid).toBe(true);
    // Con NF sobre cabeza, σv,eff es menor → rfc menor → Rfc menor.
    expect(submerged.RfcTheoretical).toBeLessThan(dryHigh.RfcTheoretical);
  });

  it('NF bajo el apoyo deja u = 0 en todos los segmentos', () => {
    const r = calcMicropiles(
      { ...baseInp, waterTableDepth: 50 },                      // muy por debajo del apoyo
      baseSoil,
    );
    expect(r.valid).toBe(true);
    // σv,eff debe crecer monotónicamente con γ del estrato (sin descuento de u).
    for (let i = 1; i < r.segments.length; i++) {
      expect(r.segments[i].sigmaVeff).toBeGreaterThanOrEqual(r.segments[i - 1].sigmaVeff);
    }
  });
});

// ── Fix C3 — Fu en Tc_rd ─────────────────────────────────────────────────────
describe('Fu en tracción (fix C3)', () => {
  it('connection=other reduce Tc_rd igual que Fa_h', () => {
    const a = calcMicropiles({ ...baseInp, effort: 'tension', connection: 'sleeve' }, baseSoil);
    const b = calcMicropiles({ ...baseInp, effort: 'tension', connection: 'other'   }, baseSoil);
    // Fu(sleeve)=1.0, Fu(other)=0.5 → Tc_rd debe caer a ~la mitad.
    expect(b.Tc_rd).toBeCloseTo(a.Tc_rd * 0.5, 1);
  });

  it('connection=sleeve preserva Tc_rd = 952.95 kN (FTUX Excel)', () => {
    // Fu=1.0 en el default → el valor Excel se mantiene.
    const r = calcMicropiles({ ...baseInp, connection: 'sleeve' }, baseSoil);
    expect(r.Tc_rd).toBeCloseTo(952.95, 1);
  });
});

// ── Spacing guidance — Guía Fomento Fig. 3.6 + §3.10 ─────────────────────────
describe('Separación entre micropilotes (Fig. 3.6 + Tabla 3.10)', () => {
  // baseInp.drillDiameter está ahora en mm (v5); spacingMin/Max/NoGroup en m.
  // Por eso multiplicamos por Dn/1000 cuando comparamos contra el campo.
  it('spacingMin = 2·Dn — FTUX Dn=185 mm → 0.37 m', () => {
    const r = calcMicropiles(baseInp, baseSoil);
    expect(r.spacingMin).toBeCloseTo(2 * baseInp.drillDiameter / 1000, 6);
    expect(r.spacingMin).toBeCloseTo(0.37, 3);
  });

  it('spacingMaxRec = min(5·Dn, 1 m) — FTUX 5D=0.925 m < 1, gana 5D', () => {
    const r = calcMicropiles(baseInp, baseSoil);
    expect(r.spacingMaxRec).toBeCloseTo(5 * baseInp.drillDiameter / 1000, 6);
    expect(r.spacingMaxRec).toBeCloseTo(0.925, 3);
  });

  it('spacingMaxRec se acota a 1 m cuando Dn es grande', () => {
    // Dn = 300 mm → 5D = 1.5 m, debe acotarse a 1 m.
    const r = calcMicropiles({ ...baseInp, drillDiameter: 300 }, baseSoil);
    expect(r.spacingMaxRec).toBe(1);
  });

  it('spacingForNoGroup = 4·Dn (frontera superior del rango Tabla 3.10)', () => {
    const r = calcMicropiles(baseInp, baseSoil);
    expect(r.spacingForNoGroup).toBeCloseTo(4 * baseInp.drillDiameter / 1000, 6);
    expect(r.spacingForNoGroup).toBeCloseTo(0.74, 3);
  });

  it('los tres valores son monotónicamente crecientes (min < noGroup ≤ maxRec)', () => {
    const r = calcMicropiles(baseInp, baseSoil);
    expect(r.spacingMin).toBeLessThan(r.spacingForNoGroup);
    expect(r.spacingForNoGroup).toBeLessThanOrEqual(r.spacingMaxRec);
  });
});

// ── D1-bis — c=0 forzado en granulares ───────────────────────────────────────
describe('Cohesión en granulares (D1-bis)', () => {
  it('un granular con c=280 da el MISMO Rfc_theoretical que el mismo granular con c=0', () => {
    // Pilote 1 m corto que cabe íntegro en el primer estrato (granular).
    const inp = { ...baseInp, topDepth: 0, toeDepth: 1, waterTableDepth: 10 };
    const soilWithC: SoilLayer[] = [
      { id: 1, type: 'granular', thickness: 5, gamma: 20, c: 280, phi: 28, Nspt: 30, su: 0, rflim: 0.20 },
    ];
    const soilNoC: SoilLayer[] = [
      { ...soilWithC[0], c: 0 },
    ];
    const a = calcMicropiles(inp, soilWithC);
    const b = calcMicropiles(inp, soilNoC);
    expect(a.RfcTheoretical).toBeCloseTo(b.RfcTheoretical, 6);
  });

  it('un cohesivo con c=280 SÍ contribuye (no degenera el caso cohesivo)', () => {
    const inp = { ...baseInp, topDepth: 0, toeDepth: 1, waterTableDepth: 10 };
    const soilHighC: SoilLayer[] = [
      { id: 1, type: 'cohesive', thickness: 5, gamma: 20, c: 280, phi: 28, Nspt: 30, su: 1000, rflim: 0.20 },
    ];
    const soilZeroC: SoilLayer[] = [
      { ...soilHighC[0], c: 0 },
    ];
    const a = calcMicropiles(inp, soilHighC);
    const b = calcMicropiles(inp, soilZeroC);
    // En cohesivos sí se respeta layer.c (acotado por su/Fcu si su>0).
    expect(a.RfcTheoretical).toBeGreaterThan(b.RfcTheoretical);
  });

  it('FTUX: el estrato 4 con c=280 NO añade los ~243 kN ficticios del Excel', () => {
    // Reproducción específica del bug que motivó D1-bis: si c contribuyera
    // en granulares, Rfc_theo subiría a ~740. Como ignoramos c, queda en
    // ~496. Margen [350, 700] solo se cumple si c=0 en granulares.
    const r = calcMicropiles(baseInp, baseSoil);
    expect(r.RfcTheoretical).toBeGreaterThan(350);
    expect(r.RfcTheoretical).toBeLessThan(700);
  });
});

// ── Fix E1 — tubo no reconocido ──────────────────────────────────────────────
describe('Validación del tubo (fix E1)', () => {
  it('rechaza tubo con label no presente en el catálogo PIRESA', () => {
    const r = calcMicropiles({ ...baseInp, tube: 'Ø999 × 99 mm' }, baseSoil);
    expect(r.valid).toBe(false);
    expect(r.error).toMatch(/no encontrado/);
  });
});

// ── Tubo personalizado (feature 2026-05-24) ──────────────────────────────────
describe('Tubo personalizado (custom)', () => {
  it('tube="custom" con de=88.9, e=9 coincide con el del catálogo "Ø88,9 × 9 mm"', () => {
    // Si el usuario teclea los mismos valores que el del catálogo, el resultado
    // debe ser idéntico (mismo de, mismo e, mismo As, mismo Nc_rd).
    const fromCatalog = calcMicropiles(baseInp, baseSoil);
    const fromCustom  = calcMicropiles(
      { ...baseInp, tube: 'custom', customTubeDe: 88.9, customTubeE: 9 },
      baseSoil,
    );
    expect(fromCustom.valid).toBe(true);
    expect(fromCustom.de).toBeCloseTo(fromCatalog.de, 6);
    expect(fromCustom.di).toBeCloseTo(fromCatalog.di, 6);
    expect(fromCustom.As_y).toBeCloseTo(fromCatalog.As_y, 6);
    expect(fromCustom.Nc_rd).toBeCloseTo(fromCatalog.Nc_rd, 6);
    expect(fromCustom.ih).toBeCloseTo(fromCatalog.ih, 6);
  });

  it('tube="custom" con de=120, e=10 produce un cálculo válido distinto del catálogo', () => {
    // Tubo NO presente en PIRESA — solo accesible vía custom. Subimos
    // drillDiameter para que el bulbo (de + 2·structuralCover) quepa.
    const r = calcMicropiles(
      { ...baseInp, drillDiameter: 220, tube: 'custom', customTubeDe: 120, customTubeE: 10 },
      baseSoil,
    );
    expect(r.valid).toBe(true);
    expect(r.de).toBe(120);
    expect(r.di).toBe(100);
    // As_y = π/4 · (120² − 100²) = π/4 · 4400 ≈ 3455.75 mm²
    expect(r.As_y).toBeCloseTo((Math.PI / 4) * (120 * 120 - 100 * 100), 2);
  });

  it('tube="custom" con de=0 → invalid', () => {
    const r = calcMicropiles(
      { ...baseInp, tube: 'custom', customTubeDe: 0, customTubeE: 9 },
      baseSoil,
    );
    expect(r.valid).toBe(false);
    expect(r.error).toMatch(/Ø exterior debe ser/);
  });

  it('tube="custom" con e=0 → invalid', () => {
    const r = calcMicropiles(
      { ...baseInp, tube: 'custom', customTubeDe: 100, customTubeE: 0 },
      baseSoil,
    );
    expect(r.valid).toBe(false);
    expect(r.error).toMatch(/espesor debe ser/);
  });

  it('tube="custom" con 2·e ≥ de → invalid (sin hueco interior)', () => {
    // de=50, e=25 → 2·e=50 = de, sin pared.
    const r = calcMicropiles(
      { ...baseInp, tube: 'custom', customTubeDe: 50, customTubeE: 25 },
      baseSoil,
    );
    expect(r.valid).toBe(false);
    expect(r.error).toMatch(/no tiene hueco interior/);
  });

  it('tube="custom" con NaN/Infinity → invalid', () => {
    const r1 = calcMicropiles(
      { ...baseInp, tube: 'custom', customTubeDe: NaN, customTubeE: 9 },
      baseSoil,
    );
    expect(r1.valid).toBe(false);

    const r2 = calcMicropiles(
      { ...baseInp, tube: 'custom', customTubeDe: 100, customTubeE: Infinity },
      baseSoil,
    );
    expect(r2.valid).toBe(false);
  });

  it('tube="custom" con e=4 mm pasa por la Tabla A-5.1 (rango 3 < t ≤ 20)', () => {
    // weldThroatMin solo acepta el rango 3 < t ≤ 20 (estricto en 3). Con e=4
    // comprobamos el caso justo encima del límite. Subimos Dn para que
    // structuralCover=20 (mín lechada+comp) y el bulbo (de + 2·20) quepa.
    const r = calcMicropiles(
      { ...baseInp, drillDiameter: 200, structuralCover: 20, tube: 'custom', customTubeDe: 100, customTubeE: 4 },
      baseSoil,
    );
    expect(r.valid).toBe(true);
  });

  it('tube="custom" con e=2.9 mm (fuera de Tabla A-5.1) → invalid weldThroat', () => {
    const r = calcMicropiles(
      { ...baseInp, drillDiameter: 200, structuralCover: 20, tube: 'custom', customTubeDe: 100, customTubeE: 2.9 },
      baseSoil,
    );
    expect(r.valid).toBe(false);
    expect(r.error).toMatch(/Tabla A-5\.1/);
  });

  it('tube="custom" con de muy cercano a Dn → invalid por recubrimiento <20 mm', () => {
    // Default (lechada + compresión) → r_min = 20 mm (Tabla 2.3).
    // Dn=185, de=170 → (185-170)/2 = 7,5 mm. Caso real del usuario.
    const r = calcMicropiles(
      { ...baseInp, tube: 'custom', customTubeDe: 170, customTubeE: 9 },
      baseSoil,
    );
    expect(r.valid).toBe(false);
    expect(r.error).toMatch(/Recubrimiento.*7,5 mm.*20 mm/);
    expect(r.error).toMatch(/lechada/);
    expect(r.error).toMatch(/compresión/);
  });

  it('catálogo: tubo grande con Dn pequeño también falla el recubrimiento mínimo', () => {
    // El check aplica a TUBOS DE CATÁLOGO también. Dn=100 mm + Ø139,7 mm
    // → recubrimiento negativo → invalida.
    const r = calcMicropiles(
      { ...baseInp, drillDiameter: 100, tube: 'Ø139,7 × 9 mm' },
      baseSoil,
    );
    expect(r.valid).toBe(false);
    expect(r.error).toMatch(/Recubrimiento|barreno/);
  });
});

// ── Tabla 2.3 Guía Fomento — Recubrimiento mínimo por inyectado × esfuerzo ───
// La Tabla 2.3 exige DOS condiciones simultáneas:
//   (1) Geometría: (Dn − de)/2 ≥ r_min   — hay sitio para el recubrimiento.
//   (2) Diseño:    r_usuario ≥ r_min      — el cover materializado es normativo.
// Los tests cubren ambas para cada celda de la tabla.
describe('Tabla 2.3 — recubrimiento mínimo dinámico', () => {
  it('lechada + compresión exige r ≥ 20 mm (geometría Y diseño)', () => {
    // OK: hueco geométrico 20 mm justo + structuralCover=20.
    const ok = calcMicropiles(
      { ...baseInp, drillDiameter: 125, tube: 'custom', customTubeDe: 85, customTubeE: 6, structuralCover: 20 },
      baseSoil,
    );
    expect(ok.valid).toBe(true);

    // FAIL geométrico: hueco 19,5 mm < 20.
    const failGeom = calcMicropiles(
      { ...baseInp, drillDiameter: 124, tube: 'custom', customTubeDe: 85, customTubeE: 6, structuralCover: 20 },
      baseSoil,
    );
    expect(failGeom.valid).toBe(false);
    expect(failGeom.error).toMatch(/barreno.*20 mm.*lechada.*compresión/);

    // FAIL diseño: hueco geom OK (48 mm) pero structuralCover=5 < 20.
    // Es el silent failure que el motor antes dejaba pasar.
    const failDesign = calcMicropiles(
      { ...baseInp, structuralCover: 5 },
      baseSoil,
    );
    expect(failDesign.valid).toBe(false);
    expect(failDesign.error).toMatch(/materializado.*5,0 mm.*20 mm.*lechada.*compresión/);
  });

  it('lechada + tracción exige r ≥ 25 mm (Tabla 2.3)', () => {
    // Compresión pasa con r=20, tracción NO (necesita 25). Mismo de/Dn.
    const okCompresion = calcMicropiles(
      { ...baseInp, drillDiameter: 134, tube: 'custom', customTubeDe: 85, customTubeE: 6, structuralCover: 20, effort: 'compression' },
      baseSoil,
    );
    expect(okCompresion.valid).toBe(true);

    const failTraccion = calcMicropiles(
      { ...baseInp, drillDiameter: 134, tube: 'custom', customTubeDe: 85, customTubeE: 6, structuralCover: 20, effort: 'tension' },
      baseSoil,
    );
    expect(failTraccion.valid).toBe(false);
    expect(failTraccion.error).toMatch(/lechada.*tracción/);
  });

  it('mortero + compresión exige r ≥ 30 mm (Tabla 2.3)', () => {
    // structuralCover=25 (válido para lechada cualquier esfuerzo, falla para mortero+comp).
    const okLechada = calcMicropiles(
      { ...baseInp, drillDiameter: 144, tube: 'custom', customTubeDe: 85, customTubeE: 6, structuralCover: 25, groutType: 'lechada' },
      baseSoil,
    );
    expect(okLechada.valid).toBe(true);

    const failMortero = calcMicropiles(
      { ...baseInp, drillDiameter: 144, tube: 'custom', customTubeDe: 85, customTubeE: 6, structuralCover: 25, groutType: 'mortero' },
      baseSoil,
    );
    expect(failMortero.valid).toBe(false);
    expect(failMortero.error).toMatch(/mortero.*compresión/);
  });

  it('mortero + tracción exige r ≥ 35 mm (el más restrictivo de la Tabla 2.3)', () => {
    // structuralCover=30 pasa mortero+compresión, falla mortero+tracción.
    const okComp = calcMicropiles(
      { ...baseInp, drillDiameter: 154, tube: 'custom', customTubeDe: 85, customTubeE: 6, structuralCover: 30, groutType: 'mortero', effort: 'compression' },
      baseSoil,
    );
    expect(okComp.valid).toBe(true);

    const failTrac = calcMicropiles(
      { ...baseInp, drillDiameter: 154, tube: 'custom', customTubeDe: 85, customTubeE: 6, structuralCover: 30, groutType: 'mortero', effort: 'tension' },
      baseSoil,
    );
    expect(failTrac.valid).toBe(false);
    expect(failTrac.error).toMatch(/mortero.*tracción/);
  });

  it('compression+tension usa el límite de TRACCIÓN (el más restrictivo)', () => {
    // structuralCover=20: pasa compresión (≥20), falla c+t (necesita 25).
    const okCompresion = calcMicropiles(
      { ...baseInp, drillDiameter: 129, tube: 'custom', customTubeDe: 85, customTubeE: 6, structuralCover: 20, effort: 'compression' },
      baseSoil,
    );
    expect(okCompresion.valid).toBe(true);

    const failCT = calcMicropiles(
      { ...baseInp, drillDiameter: 129, tube: 'custom', customTubeDe: 85, customTubeE: 6, structuralCover: 20, effort: 'compression+tension' },
      baseSoil,
    );
    expect(failCT.valid).toBe(false);
    expect(failCT.error).toMatch(/25 mm/);
  });

  it('REGRESIÓN: silent failure pre-fix — Dn=185, tube=Ø88,9×9, r=5 mm rechaza ahora', () => {
    // Caso bug original (eng review 2026-05-24): el motor solo comprobaba
    // hueco geométrico, no el cover materializado. (185-89)/2 = 48 mm ≥ 20
    // → pasaba check 1. dTotal = 89+10 = 99 ≤ 185 → pasaba check 2. CUMPLE
    // silencioso con cover de 5 mm. Ahora rechaza con mensaje específico.
    const r = calcMicropiles(
      { ...baseInp, structuralCover: 5 },
      baseSoil,
    );
    expect(r.valid).toBe(false);
    expect(r.error).toMatch(/materializado.*5,0 mm.*20 mm/);
  });

  it('tube="custom" delgado puede caer en clase 4 → invalid con mensaje específico', () => {
    // de=300, e=4 → tras corrosión re≈0,6 mm: deNet=298,8, eEff=3,4 mm,
    // d/t≈87,9. Para fy=355 el límite clase 3 es 90·ε²=90·(235/355)≈59,6
    // → clase 4 → invalid. Dn y structuralCover ajustados para que el
    // bulbo (de + 2r = 320) quepa en el barreno (400).
    const r = calcMicropiles(
      { ...baseInp, drillDiameter: 400, structuralCover: 20, tube: 'custom', customTubeDe: 300, customTubeE: 4, steelGrade: 355 },
      baseSoil,
    );
    expect(r.valid).toBe(false);
    expect(r.error).toMatch(/clase 4/);
  });
});

// ── Cobertura adicional — bug crítico señalado por Codex ─────────────────────
describe('Cobertura post-auditoría', () => {
  it('drillDiameter SÍ afecta al fuste (perímetro)', () => {
    // Aunque dTotal está acotado por structuralCover, perimeter = π·Dn sí
    // depende de Dn → cambiar Dn debe cambiar Rfc.
    const a = calcMicropiles({ ...baseInp, drillDiameter: 185 }, baseSoil);
    const b = calcMicropiles({ ...baseInp, drillDiameter: 220 }, baseSoil);
    expect(b.RfcTheoretical).toBeGreaterThan(a.RfcTheoretical);
  });

  it('corrosión que consume todo el espesor invalida', () => {
    // Ø60,3 × 5,5 con relleno agresivo (re=3.25 mm > e/2=2.75 mm) → invalidar.
    const r = calcMicropiles(
      { ...baseInp, tube: 'Ø60,3 × 5,5 mm', corrosionEnv: 'fill-aggressive-loose' },
      baseSoil,
    );
    expect(r.valid).toBe(false);
    expect(r.error).toMatch(/corrosi/i);
  });

  it('re values match Guía Fomento Tabla 2.4 verbatim (50 años)', () => {
    // Verificación 1:1 con la columna 50 años de la tabla oficial.
    // re no se expone directamente, lo derivamos por la diferencia As_y − As_d.
    // FTUX usa Ø88,9 × 9 → as comparamos solo el re directo vía MicropilesResult.re.
    expect(calcMicropiles({ ...baseInp, corrosionEnv: 'natural-undisturbed' },             baseSoil).re).toBe(0.60);
    expect(calcMicropiles({ ...baseInp, corrosionEnv: 'natural-contaminated-industrial' }, baseSoil).re).toBe(1.50);
    expect(calcMicropiles({ ...baseInp, corrosionEnv: 'natural-aggressive-peat' },         baseSoil).re).toBe(1.75);
    expect(calcMicropiles({ ...baseInp, corrosionEnv: 'fill-non-aggressive-loose' },       baseSoil).re).toBe(1.20);
    expect(calcMicropiles({ ...baseInp, corrosionEnv: 'fill-aggressive-loose' },           baseSoil).re).toBe(3.25);
  });
});

// ── Tabla 3.8 — interpolación f para Lef ────────────────────────────────────
describe('interpolateF (Guía Fomento Tabla 3.8)', () => {
  it('matches table verbatim at anchor points', () => {
    expect(interpolateF(0)).toBe(1.70);
    expect(interpolateF(0.5)).toBe(1.25);
    expect(interpolateF(1)).toBe(1.00);
  });

  it('interpolates linearly between anchors', () => {
    // Medio camino entre (0, 1.70) y (0.5, 1.25) → (0.25, 1.475)
    expect(interpolateF(0.25)).toBeCloseTo(1.475, 4);
    // Medio camino entre (0.5, 1.25) y (1, 1.00) → (0.75, 1.125)
    expect(interpolateF(0.75)).toBeCloseTo(1.125, 4);
  });

  it('clamps outside the table range', () => {
    expect(interpolateF(-1)).toBe(1.70);   // < 0 → extremo bajo
    expect(interpolateF(5)).toBe(1.00);    // > 1 → extremo alto
  });

  it('FTUX (E0=9000, EL=500000) gives f ≈ 1.684', () => {
    // E0/EL = 0.018 → muy cerca de 0 → f ≈ 1.70 - 0.45·(0.018/0.5)
    const r = calcMicropiles(baseInp, baseSoil);
    // Lef = 1.2 · f · Le → f = Lef / (1.2 · Le)
    const f_derived = r.Lef / (1.2 * r.Le);
    expect(f_derived).toBeGreaterThan(1.65);
    expect(f_derived).toBeLessThan(1.70);
  });
});

// ── Tabla 3.9 — interpolación me para reducción del momento ──────────────────
describe('interpolateMe (Guía Fomento Tabla 3.9)', () => {
  it('matches table verbatim at anchor points', () => {
    expect(interpolateMe(0)).toBe(0.45);
    expect(interpolateMe(1)).toBe(0.60);
    expect(interpolateMe(2)).toBe(0.70);
    expect(interpolateMe(7)).toBe(0.85);
  });

  it('interpolates linearly between anchors', () => {
    expect(interpolateMe(0.5)).toBeCloseTo(0.525, 4);   // entre (0,0.45)-(1,0.60)
    expect(interpolateMe(1.5)).toBeCloseTo(0.65, 4);    // entre (1,0.60)-(2,0.70)
    expect(interpolateMe(4.5)).toBeCloseTo(0.775, 4);   // entre (2,0.70)-(7,0.85)
  });

  it('clamps at extremes', () => {
    expect(interpolateMe(-1)).toBe(0.45);
    expect(interpolateMe(100)).toBe(0.85);  // L/Le ≫ 7 (micropilote largo típico)
  });

  it('reduces the bending utilization compared to non-reduced raw moment', () => {
    // Con baseShear=50, MEd debería ser (50·Lef)·me, no solo 50·Lef.
    const r = calcMicropiles({ ...baseInp, baseShear: 50 }, baseSoil);
    const bend = r.checks.find((c) => c.id === 'bending');
    expect(bend).toBeDefined();
    // FTUX con la cabeza a 1 m bajo rasante: Lℓ = 0 → me = 0,45 (Tabla 3.9).
    const expectedMEd = 50 * r.Lef * 0.45;
    expect(bend!.valueNum!).toBeCloseTo(expectedMEd, 2);
  });
});

// ── Tabla 2.4 — matriz completa terreno × vida útil ──────────────────────────
describe('Matriz corrosión completa (Guía Fomento Tabla 2.4)', () => {
  it('all 25 cells match official table verbatim', () => {
    // Suelos naturales sin alterar
    expect(getCorrosionRe('natural-undisturbed', 5)).toBe(0.00);
    expect(getCorrosionRe('natural-undisturbed', 25)).toBe(0.30);
    expect(getCorrosionRe('natural-undisturbed', 50)).toBe(0.60);
    expect(getCorrosionRe('natural-undisturbed', 75)).toBe(0.90);
    expect(getCorrosionRe('natural-undisturbed', 100)).toBe(1.20);

    // Suelos naturales contaminados / industriales
    expect(getCorrosionRe('natural-contaminated-industrial', 5)).toBe(0.15);
    expect(getCorrosionRe('natural-contaminated-industrial', 25)).toBe(0.75);
    expect(getCorrosionRe('natural-contaminated-industrial', 50)).toBe(1.50);
    expect(getCorrosionRe('natural-contaminated-industrial', 75)).toBe(2.25);
    expect(getCorrosionRe('natural-contaminated-industrial', 100)).toBe(3.00);

    // Suelos naturales agresivos (turbas, ciénagas)
    expect(getCorrosionRe('natural-aggressive-peat', 5)).toBe(0.20);
    expect(getCorrosionRe('natural-aggressive-peat', 25)).toBe(1.00);
    expect(getCorrosionRe('natural-aggressive-peat', 50)).toBe(1.75);
    expect(getCorrosionRe('natural-aggressive-peat', 75)).toBe(2.50);
    expect(getCorrosionRe('natural-aggressive-peat', 100)).toBe(3.25);

    // Rellenos no agresivos sin compactar
    expect(getCorrosionRe('fill-non-aggressive-loose', 5)).toBe(0.18);
    expect(getCorrosionRe('fill-non-aggressive-loose', 25)).toBe(0.70);
    expect(getCorrosionRe('fill-non-aggressive-loose', 50)).toBe(1.20);
    expect(getCorrosionRe('fill-non-aggressive-loose', 75)).toBe(1.70);
    expect(getCorrosionRe('fill-non-aggressive-loose', 100)).toBe(2.20);

    // Rellenos agresivos sin compactar
    expect(getCorrosionRe('fill-aggressive-loose', 5)).toBe(0.50);
    expect(getCorrosionRe('fill-aggressive-loose', 25)).toBe(2.00);
    expect(getCorrosionRe('fill-aggressive-loose', 50)).toBe(3.25);
    expect(getCorrosionRe('fill-aggressive-loose', 75)).toBe(4.50);
    expect(getCorrosionRe('fill-aggressive-loose', 100)).toBe(5.75);
  });

  it('designLifeYears in MicropilesInputs propagates to result.re', () => {
    const r5   = calcMicropiles({ ...baseInp, designLifeYears: 5 },   baseSoil);
    const r50  = calcMicropiles({ ...baseInp, designLifeYears: 50 },  baseSoil);
    const r100 = calcMicropiles({ ...baseInp, designLifeYears: 100 }, baseSoil);
    // Para 'natural-undisturbed': 0 → 0.60 → 1.20 → re monotónicamente creciente.
    expect(r5.re).toBe(0.00);
    expect(r50.re).toBe(0.60);
    expect(r100.re).toBe(1.20);
    // Mayor vida útil → más corrosión → menos sección efectiva → menos Nc_rd.
    expect(r100.Nc_rd).toBeLessThan(r50.Nc_rd);
    expect(r50.Nc_rd).toBeLessThan(r5.Nc_rd);
  });

  it('matrix has all 5 envs × 5 lives = 25 entries', () => {
    const envs = Object.keys(RE_BY_CORROSION_MATRIX);
    expect(envs).toHaveLength(5);
    for (const env of envs) {
      const lives = Object.keys(RE_BY_CORROSION_MATRIX[env as keyof typeof RE_BY_CORROSION_MATRIX]);
      expect(lives).toHaveLength(5);
    }
  });
});

// ── EC3-1-1 Tabla 5.2 — clasificación de sección hueca circular ──────────────
describe('classifyCircularHollow (EC3-1-1 Tabla 5.2)', () => {
  // Límites en función de fy: d/t ≤ 50·ε² / 70·ε² / 90·ε² con ε² = 235/fy.
  // Para S235 (fy=235) → ε²=1 → 50/70/90 directos. Es la rejilla más simple.
  describe('fy = 235 N/mm² (ε² = 1)', () => {
    it('d/t = 49 → clase 1', () => {
      expect(classifyCircularHollow(490, 10, 235)).toBe(1);
    });
    it('d/t = 50 (frontera 1/2) → clase 1 (inclusiva)', () => {
      expect(classifyCircularHollow(500, 10, 235)).toBe(1);
    });
    it('d/t = 60 → clase 2', () => {
      expect(classifyCircularHollow(600, 10, 235)).toBe(2);
    });
    it('d/t = 80 → clase 3', () => {
      expect(classifyCircularHollow(800, 10, 235)).toBe(3);
    });
    it('d/t = 91 → clase 4', () => {
      expect(classifyCircularHollow(910, 10, 235)).toBe(4);
    });
  });

  describe('fy = 551 N/mm² (S550 — acero PIRESA por defecto, ε² ≈ 0.4265)', () => {
    // Límites: 21.3 / 29.9 / 38.4
    it('Ø88,9 × 9 → d/t ≈ 9.88 → clase 1', () => {
      expect(classifyCircularHollow(88.9, 9, 551)).toBe(1);
    });
    it('Ø114,3 × 7 (peor caso PIRESA) → d/t ≈ 16.3 → clase 1', () => {
      expect(classifyCircularHollow(114.3, 7, 551)).toBe(1);
    });
    it('cubre todo el catálogo PIRESA: todos los tubos son clase 1 con S550', () => {
      for (const tube of MICROPILE_TUBES) {
        expect(classifyCircularHollow(tube.de, tube.e, 551), tube.label).toBe(1);
      }
    });
    it('d/t = 25 → clase 2 (entre 21.3 y 29.9)', () => {
      expect(classifyCircularHollow(250, 10, 551)).toBe(2);
    });
    it('d/t = 35 → clase 3 (entre 29.9 y 38.4)', () => {
      expect(classifyCircularHollow(350, 10, 551)).toBe(3);
    });
    it('d/t = 50 → clase 4', () => {
      expect(classifyCircularHollow(500, 10, 551)).toBe(4);
    });
  });

  it('entradas degeneradas devuelven clase 4 (conservador → motor invalida)', () => {
    expect(classifyCircularHollow(0,  10, 235)).toBe(4);
    expect(classifyCircularHollow(10, 0,  235)).toBe(4);
    expect(classifyCircularHollow(10, 10, 0)).toBe(4);
    expect(classifyCircularHollow(-1, 10, 235)).toBe(4);
  });
});

// ── EC3 Tabla 5.2 — comportamiento del motor según clase ─────────────────────
describe('Motor: selección de W según sectionClass', () => {
  it('FTUX → sectionClass = 1 (Ø88,9×9 / S550)', () => {
    const r = calcMicropiles(baseInp, baseSoil);
    expect(r.sectionClass).toBe(1);
  });

  it('clase 1/2: motor usa Wpl (Mc,Rd FTUX ≈ 26.56 × 0,5 kNm)', () => {
    const r = calcMicropiles(baseInp, baseSoil);
    // El test de regresión existente (línea 85) ya cubre el número exacto;
    // aquí confirmamos que viene del path Wpl: Wpl > Wel para tubular
    // hueca, así que un cálculo con Wel daría un Mpl_rd menor.
    expect(r.sectionClass).toBeLessThanOrEqual(2);
    expect(r.Mpl_rd).toBeCloseTo(26.56 * 0.5, 1);
  });

  it('clase 3: motor degrada a Wel (Mpl_rd < el calculado con Wpl)', () => {
    // Forzamos clase 3 subiendo fy: con Ø88,9×9 d/t ≈ 9.88, necesitamos
    // fy alto para que el límite 50·ε² caiga por debajo de 9.88. Con
    // fy = 2000: ε² = 0.1175 → límites 5.88/8.23/10.58 → 9.88 ⇒ clase 3.
    const r3 = calcMicropiles({ ...baseInp, steelGrade: 2000 }, baseSoil);
    expect(r3.valid).toBe(true);
    expect(r3.sectionClass).toBe(3);
    // Reconstruimos Wpl y Wel desde la geometría post-corrosión que reporta
    // el motor (re=0.60 mm con env=natural-undisturbed / vida=50 años),
    // confirmando que Mpl_rd usa Wel y no Wpl.
    const deNet = 88.9 - 2 * r3.re;
    const di = r3.di;
    const Wpl = (Math.pow(deNet, 3) - Math.pow(di, 3)) / 6;
    const Wel = (Math.PI * (Math.pow(deNet, 4) - Math.pow(di, 4))) / (32 * deNet);
    const Mpl_with_Wpl = (Wpl * (2000 / 1.1) * 0.5) / 1e6;   // × Fu,f
    const Mpl_with_Wel = (Wel * (2000 / 1.1) * 0.5) / 1e6;
    expect(r3.Mpl_rd).toBeCloseTo(Mpl_with_Wel, 2);
    expect(r3.Mpl_rd).toBeLessThan(Mpl_with_Wpl);
  });

  it('clase 4: motor invalida con mensaje EC3 Tabla 5.2', () => {
    // fy = 3000 fuerza d/t > 90·ε²: ε² = 0.0783 → límite clase 3 = 7.05;
    // Ø88,9×9 d/t ≈ 9.88 > 7.05 ⇒ clase 4.
    const r4 = calcMicropiles({ ...baseInp, steelGrade: 3000 }, baseSoil);
    expect(r4.valid).toBe(false);
    expect(r4.error).toMatch(/[Cc]lase 4/);
    expect(r4.error).toMatch(/Tabla 5\.2/);
    expect(r4.error).toMatch(/d\/t/);
  });

  it('clase 4 invalid expone sectionClass = 4 en el result', () => {
    const r4 = calcMicropiles({ ...baseInp, steelGrade: 3000 }, baseSoil);
    expect(r4.sectionClass).toBe(4);
  });
});

// ── Guard: perfil de suelo no llega al apoyo ─────────────────────────────────
describe('Perfil de suelo no llega al apoyo', () => {
  it('invalida cuando la suma de espesores < toeDepth', () => {
    // toeDepth = 17 m para FTUX. Truncamos el perfil a 10 m total.
    const truncated = [
      { ...baseSoil[0], thickness: 3.30 },         // E1: 3.30 m (rasante → 3.30)
      { ...baseSoil[1], thickness: 6.70 },         // E2: hasta 10.00 m
    ];
    const r = calcMicropiles(baseInp, truncated);
    expect(r.valid).toBe(false);
    expect(r.error).toMatch(/perfil de suelo/i);
    expect(r.error).toMatch(/no llega/);
    expect(r.error).toMatch(/Faltan/);
  });

  it('mensaje de error reporta los metros que faltan', () => {
    const truncated = [{ ...baseSoil[0], thickness: 5.00 }];
    const r = calcMicropiles(baseInp, truncated);   // toeDepth = 17, suelo = 5, faltan 12
    expect(r.error).toMatch(/12,00 m/);
  });

  it('admite suelo exactamente igual a toeDepth (frontera, sin epsilon)', () => {
    // toeDepth = 17; cubrimos con una sola capa de 17 m. findLayerAt sigue
    // funcionando para el último segmento (cae en la rama de fallback,
    // que devuelve el último estrato — correcto cuando el suelo cubre toeDepth).
    const exact = [{ ...baseSoil[0], thickness: 17.00 }];
    const r = calcMicropiles(baseInp, exact);
    expect(r.valid).toBe(true);
  });

  it('admite suelo mayor que toeDepth (caso normal — FTUX suma ≈80 m, toeDepth=17)', () => {
    const r = calcMicropiles(baseInp, baseSoil);
    expect(r.valid).toBe(true);
  });

  it('epsilon 1mm absorbe error de coma flotante', () => {
    // Suelo = toeDepth − 0.0005 m (medio mm corto): aceptado.
    const almost = [{ ...baseSoil[0], thickness: 17.0 - 0.0005 }];
    const r = calcMicropiles(baseInp, almost);
    expect(r.valid).toBe(true);
  });
});

// ── Auditoría de motores 2026-11-12: inyección y flexión, Guía literal ───────
describe('Presión de inyección (Guía §3.6.2): sólo IR/IRS con registro y a z ≥ 5 m', () => {
  const sinPresion = calcMicropiles({ ...baseInp, injectionPressure: 0 }, baseSoil).RfcTheoretical;

  it.each(['IU', 'IR_IRS'] as const)('%s: pi no cuenta, el fuste es el de pi = 0', (procedure) => {
    const r = calcMicropiles({ ...baseInp, injectionProcedure: procedure }, baseSoil);
    expect(r.RfcTheoretical).toBeCloseTo(sinPresion, 9);
  });

  it('IR/IRS con registro: pi sólo en los segmentos bajo 5 m', () => {
    const r = calcMicropiles({ ...baseInp, injectionProcedure: 'IR_IRS_registro' }, baseSoil);
    expect(r.RfcTheoretical).toBeGreaterThan(sinPresion);
    for (const s of r.segments) {
      const k = s.zAbs <= 5 ? 0 : Math.min(1, (s.zAbs - 5) / s.dz);
      const sinPi = calcMicropiles({ ...baseInp, injectionPressure: 0 }, baseSoil).segments.find((q) => q.zAbs === s.zAbs)!;
      expect(s.sigmaHeff - sinPi.sigmaHeff).toBeCloseTo((300 / 3) * k, 9);
    }
  });

  it('sin el dato (estados guardados antes del campo): con registro', () => {
    const { injectionProcedure: _omit, ...viejo } = baseInp;
    const a = calcMicropiles(viejo, baseSoil);
    const b = calcMicropiles({ ...baseInp, injectionProcedure: 'IR_IRS_registro' }, baseSoil);
    expect(a.RfcTheoretical).toBe(b.RfcTheoretical);
  });
});

describe('Flexión (Guía §3.7 y A-4.1): brazo Lℓ + Lef, me con Lℓ/Le y Fu,f = 0,5', () => {
  it('cabeza 1,5 m sobre rasante: MEd = (Md + Vd·(1,5 + Lef))·me(1,5/Le)', () => {
    const r = calcMicropiles({ ...baseInp, topDepth: -1.5, toeDepth: 12, baseMoment: 5, baseShear: 20 }, baseSoil);
    const b = r.checks.find((c) => c.id === 'bending')!;
    const me = interpolateMe(1.5 / r.Le);
    expect(me).toBe(0.85); // 1,5/0,214 = 7,0 → extremo de la tabla 3.9
    expect(b.valueNum!).toBeCloseTo((5 + 20 * (1.5 + r.Lef)) * me, 9);
  });

  it('cabeza enterrada: Lℓ = 0 → me = 0,45 y brazo Lef', () => {
    const r = calcMicropiles({ ...baseInp, baseMoment: 5, baseShear: 20 }, baseSoil);
    expect(r.detalle!.Llibre).toBe(0);
    expect(r.detalle!.me).toBe(0.45);
    expect(r.checks.find((c) => c.id === 'bending')!.valueNum!).toBeCloseTo((5 + 20 * r.Lef) * 0.45, 9);
  });

  it('Mc,Rd lleva Fu,f = 0,5 sea cual sea el tipo de unión', () => {
    const a = calcMicropiles({ ...baseInp, connection: 'sleeve' }, baseSoil);
    const b = calcMicropiles({ ...baseInp, connection: 'other' }, baseSoil);
    expect(a.detalle!.FuF).toBe(0.5);
    expect(a.Mpl_rd).toBe(b.Mpl_rd);
  });
});
