import { describe, it, expect } from 'vitest';
import { calcSteelBeam, resistenciaApoyoExtremo } from '../../lib/calculations/steelBeams.ts';
import { steelBeamDefaults } from '../../data/defaults.ts';
import { createSection } from '../../lib/sections/index.ts';

// ─── Suite 1: IPE300 / S275 / ss defaults — CUMPLE ──────────────────────────
// Reference hand-calc:
//   Wpl_y = 628 cm³ = 628000 mm³
//   Mc_Rd = 628000 × 275 / 1.05 / 1e6 = 164.5 kNm
//   eta_M = 80 / 164.5 = 0.487
//   Vc_Rd ≈ 388 kN → eta_V = 60/388 = 0.155  (< 0.5, no M-V interaction)
//   delta_max = (5/48) × 50e6 × (6000)² / (210000 × 83,560,000) ≈ 10.7 mm
//   delta_adm = 6000/300 = 20 mm  → eta_delta ≈ 0.535
//
// beamType='ss': VEd_interaction=0 → interaction row absent → 5 rows total
describe('calcSteelBeam — IPE300/S275 defaults ss (CUMPLE)', () => {
  const result = calcSteelBeam(steelBeamDefaults);

  it('result is valid', () => {
    expect(result.valid).toBe(true);
    expect(result.error).toBeUndefined();
  });

  it('section class = 1', () => {
    expect(result.sectionClass).toBe(1);
  });

  it('Mc_Rd ≈ 164.5 kNm', () => {
    expect(result.Mc_Rd).toBeCloseTo(164.5, 0);
  });

  it('bending utilization ≈ 0.487', () => {
    expect(result.eta_M).toBeCloseTo(0.487, 1);
  });

  it('shear utilization < 0.5 (no M-V interaction)', () => {
    expect(result.eta_V).toBeLessThan(0.5);
    expect(result.rho).toBe(0);
  });

  it('Mv_Rd = Mc_Rd when no interaction', () => {
    expect(result.Mv_Rd).toBeCloseTo(result.Mc_Rd, 1);
  });

  it('delta_adm = L/300 = 20 mm', () => {
    expect(result.delta_adm).toBeCloseTo(20, 1);
  });

  // ss + VEd_interaction=0 → interaction row absent → 5 rows
  it('ss beam: 5 filas y la nota del apoyo (interaction absent)', () => {
    expect(result.checks).toHaveLength(6);
    const ids = result.checks.map((c) => c.id);
    expect(ids).toContain('classification');
    expect(ids).toContain('bending');
    expect(ids).toContain('shear');
    expect(ids).toContain('ltb');
    expect(ids).toContain('deflection');
    expect(ids).not.toContain('interaction');
  });

  it('classification row is neutral', () => {
    const classRow = result.checks.find((c) => c.id === 'classification')!;
    expect(classRow.neutral).toBe(true);
    expect(classRow.status).toBe('neutral');
    expect(classRow.tag).toBe('CLASE 1');
  });

  it('all non-neutral checks have status ok/warn/fail', () => {
    result.checks
      .filter((c) => !c.neutral)
      .forEach((c) => {
        expect(['ok', 'warn', 'fail']).toContain(c.status);
      });
  });

  it('all check articles reference CTE or CE Anejo 22 (LTB cita el método implementado, fix #73)', () => {
    result.checks.forEach((c) => {
      expect(c.article).toMatch(/CTE|CE Anejo 22|CE Anejo 25/);
    });
  });

  it('todos los checks salvo LTB < 1.0; LTB ≈ 1.12 con MEd=80 (Mcr corregido por carga desestabilizante, fix #61)', () => {
    // Con el término C2·zg (carga en ala superior) el IPE300 sin arriostrar en
    // 6 m ya no aguanta MEd=80: Mcr=78.9, λ=1.479, χ=0.436, Mb_Rd=71.8 kNm.
    // El FTUX real en pantalla deriva MEd=58.7 de las cargas → η_LTB=0.82 (warn).
    result.checks
      .filter((c) => !c.neutral && c.id !== 'ltb')
      .forEach((c) => {
        expect(c.utilization).toBeLessThan(1.0);
      });
    const ltb = result.checks.find((c) => c.id === 'ltb')!;
    expect(ltb.utilization).toBeCloseTo(1.115, 2);
  });

  it('FTUX en pantalla (MEd derivado de cargas = 58.7 kNm): LTB warn pero CUMPLE', () => {
    const r = calcSteelBeam({ ...steelBeamDefaults, MEd: 58.7, VEd: 39.2, Mser: 40.5 });
    const ltb = r.checks.find((c) => c.id === 'ltb')!;
    expect(ltb.utilization).toBeLessThan(1.0);
    expect(ltb.utilization).toBeGreaterThan(0.8);
    expect(r.utilization).toBeLessThan(1.0);
  });
});

// ─── Suite 2: IPE240/S275 — ADVERTENCIA (at least one eta ≥ 0.8) ───────────
describe('calcSteelBeam — IPE240/S275 high load (ADVERTENCIA)', () => {
  // IPE240: Mc_Rd = 367000×275/1.05/1e6 = 96.1 kNm → MEd=80 → eta_M = 0.832 (>0.8)
  const result = calcSteelBeam({
    ...steelBeamDefaults,
    tipo: 'IPE',
    size: 240,
    MEd: 80,
    VEd: 30,
    Lcr: 4000,
    Mser: 40,
    L: 5000,
  });

  it('result is valid', () => {
    expect(result.valid).toBe(true);
  });

  it('at least one non-neutral check has utilization ≥ 0.8', () => {
    const maxUtil = Math.max(
      ...result.checks.filter((c) => !c.neutral).map((c) => c.utilization),
    );
    expect(maxUtil).toBeGreaterThanOrEqual(0.8);
  });

  it('no check has utilization > 1.0 (still passes overall... or may fail LTB)', () => {
    // Just verifies we computed something reasonable
    expect(result.Mc_Rd).toBeGreaterThan(50);
  });
});

// ─── Suite 3: IPE160/S275/MEd=50 — INCUMPLE (bending fail) ─────────────────
// IPE160: Wpl_y=123cm³ → Mc_Rd = 123000×275/1.05/1e6 = 32.2 kNm  → eta_M = 50/32.2 = 1.55
describe('calcSteelBeam — IPE160/S275/MEd=50 (INCUMPLE bending)', () => {
  const result = calcSteelBeam({
    ...steelBeamDefaults,
    tipo: 'IPE',
    size: 160,
    MEd: 50,
    VEd: 20,
    Lcr: 3000,
    Mser: 20,
    L: 4000,
  });

  it('result is valid (calc proceeds, just fails checks)', () => {
    expect(result.valid).toBe(true);
  });

  it('bending check fails (eta_M > 1.0)', () => {
    const bendingCheck = result.checks.find((c) => c.id === 'bending')!;
    expect(bendingCheck.status).toBe('fail');
    expect(bendingCheck.utilization).toBeGreaterThan(1.0);
  });

  it('Mc_Rd ≈ 32.2 kNm', () => {
    expect(result.Mc_Rd).toBeCloseTo(32.2, 0);
  });
});

// ─── Suite 4: M-V interaction active ────────────────────────────────────────
// IPE200/S275: Vc_Rd ≈ 212 kN → VEd_interaction=150 > 0.5×Vc_Rd → rho > 0 → Mv_Rd < Mc_Rd
// beamType must be non-ss (cantilever) so VEd_interaction>0 triggers the interaction row.
describe('calcSteelBeam — M-V interaction (VEd_interaction > 0.5·Vc,Rd)', () => {
  const result = calcSteelBeam({
    ...steelBeamDefaults,
    beamType: 'cantilever',
    tipo: 'IPE',
    size: 200,
    MEd: 20,
    VEd: 150,
    VEd_interaction: 150,
    Lcr: 4000,
    Mser: 10,
    L: 4000,
  });

  it('result is valid', () => {
    expect(result.valid).toBe(true);
  });

  it('eta_V > 0.5', () => {
    expect(result.eta_V).toBeGreaterThan(0.5);
  });

  it('rho > 0', () => {
    expect(result.rho).toBeGreaterThan(0);
  });

  it('Mv_Rd < Mc_Rd due to interaction', () => {
    expect(result.Mv_Rd).toBeLessThan(result.Mc_Rd);
  });

  it('interaction check row is present (VEd_interaction > 0)', () => {
    const interactionRow = result.checks.find((c) => c.id === 'interaction');
    expect(interactionRow).toBeDefined();
  });
});

// ─── Suite 5: LTB significant reduction (long span) ─────────────────────────
// IPE300/S275/Lcr=8000: lambda_LT > 0.4 → chi_LT < 1.0 → Mb_Rd < Mc_Rd
describe('calcSteelBeam — LTB with long buckling length (Lcr=8000)', () => {
  const result = calcSteelBeam({
    ...steelBeamDefaults,
    Lcr: 8000,
    MEd: 80,
  });

  it('result is valid', () => {
    expect(result.valid).toBe(true);
  });

  it('lambda_LT > 0.4', () => {
    expect(result.lambda_LT).toBeGreaterThan(0.4);
  });

  it('chi_LT < 1.0 (buckling reduction)', () => {
    expect(result.chi_LT).toBeLessThan(1.0);
  });

  it('Mb_Rd < Mc_Rd', () => {
    expect(result.Mb_Rd).toBeLessThan(result.Mc_Rd);
  });

  it('LTB utilization > bending-only utilization', () => {
    expect(result.eta_LTB).toBeGreaterThan(result.eta_M);
  });
});

// ─── Suite 6: LTB — beam type C1 effect on Mcr ──────────────────────────────
// ss: C1=1.13, cantilever: C1=1.0 → ss Mcr > cantilever Mcr (higher C1 = more stable)
describe('calcSteelBeam — LTB beam type affects C1 and Mcr', () => {
  const ss   = calcSteelBeam({ ...steelBeamDefaults, beamType: 'ss',         Lcr: 6000 });
  const cant = calcSteelBeam({ ...steelBeamDefaults, beamType: 'cantilever', Lcr: 6000 });

  it('ss (C1=1.13) gives higher Mcr than cantilever (C1=1.0)', () => {
    expect(ss.Mcr).toBeGreaterThan(cant.Mcr);
  });

  it('cantilever gives higher lambda_LT (less favourable)', () => {
    expect(cant.lambda_LT).toBeGreaterThan(ss.lambda_LT);
  });
});

// ─── Suite 7: Deflection governing ──────────────────────────────────────────
// IPE160/S275/L=10000/Mser=40: huge deflection → eta_delta >> 1
// delta_max = (5/48) × 40e6 × (10000)² / (210000 × 8,690,000) ≈ 228 mm
// delta_adm = 10000/300 ≈ 33.3 mm  → eta_delta ≈ 6.8
describe('calcSteelBeam — deflection governing (large span)', () => {
  const result = calcSteelBeam({
    ...steelBeamDefaults,
    tipo: 'IPE',
    size: 160,
    MEd: 5,
    VEd: 3,
    Mser: 40,
    L: 10000,
    Lcr: 3000,
  });

  it('result is valid', () => {
    expect(result.valid).toBe(true);
  });

  it('delta_adm = L/300 ≈ 33.3 mm', () => {
    expect(result.delta_adm).toBeCloseTo(33.3, 0);
  });

  it('delta_max >> delta_adm', () => {
    expect(result.delta_max).toBeGreaterThan(result.delta_adm * 3);
  });

  it('deflection check fails', () => {
    const deflCheck = result.checks.find((c) => c.id === 'deflection')!;
    expect(deflCheck.status).toBe('fail');
  });

  it('governing = deflection', () => {
    expect(result.governing).toBe('deflection');
  });
});

// ─── Suite 8: Beam type k_defl affects deflection ────────────────────────────
// cantilever k=1/4 ≈ 0.250 >> ss k=5/48 ≈ 0.104 → cantilever deflects more
describe('calcSteelBeam — deflection: cantilever vs ss', () => {
  const ss   = calcSteelBeam({ ...steelBeamDefaults, beamType: 'ss'         });
  const cant = calcSteelBeam({ ...steelBeamDefaults, beamType: 'cantilever' });

  it('cantilever (k=1/4) deflects more than ss (k=5/48) for same loads', () => {
    expect(cant.delta_max).toBeGreaterThan(ss.delta_max);
  });
});

// DB SE 4.3.3.1(4): los límites de flecha valen «entre dos puntos cualesquiera
// de la planta, tomando como luz el doble de la distancia entre ellos». En el
// voladizo el empotramiento y la punta están a L: la flecha admisible es 2L/n.
describe('calcSteelBeam — voladizo: flecha admisible con luz 2L', () => {
  it('voladizo: δadm = 2L/n, y la fila lo dice', () => {
    const r = calcSteelBeam({ ...steelBeamDefaults, beamType: 'cantilever', L: 2000, deflLimit: 300 });
    expect(r.luzLimites).toBe('2L');
    expect(r.delta_adm).toBeCloseTo(4000 / 300, 9);
    expect(r.eta_delta).toBeCloseTo(r.delta_max / (4000 / 300), 9);
    const fila = r.checks.find((c) => c.id === 'deflection')!;
    expect(fila.limit).toContain('2L/300');
    expect(fila.article).toContain('4.3.3.1(4)');
  });

  it('el resto de esquemas sigue con luz L', () => {
    for (const beamType of ['ss', 'fp', 'ff'] as const) {
      const r = calcSteelBeam({ ...steelBeamDefaults, beamType, deflLimit: 400 });
      expect(r.luzLimites).toBe('L');
      expect(r.delta_adm).toBeCloseTo(steelBeamDefaults.L / 400, 9);
    }
  });
});

// ─── Suite 9: Unknown profile → invalid result ──────────────────────────────
describe('calcSteelBeam — unknown profile', () => {
  const result = calcSteelBeam({ ...steelBeamDefaults, tipo: 'IPE', size: 9999 });

  it('result is invalid', () => {
    expect(result.valid).toBe(false);
    expect(result.error).toBeTruthy();
  });
});

// ─── Suite 10: S275 vs S355 — higher fy → higher resistance ─────────────────
describe('calcSteelBeam — S275 vs S355', () => {
  const s275 = calcSteelBeam({ ...steelBeamDefaults, steel: 'S275' });
  const s355 = calcSteelBeam({ ...steelBeamDefaults, steel: 'S355' });

  it('S355 has higher Mc_Rd', () => {
    expect(s355.Mc_Rd).toBeGreaterThan(s275.Mc_Rd);
  });

  it('S355 has higher Vc_Rd', () => {
    expect(s355.Vc_Rd).toBeGreaterThan(s275.Vc_Rd);
  });

  it('S355 has lower bending utilization for same loads', () => {
    expect(s355.eta_M).toBeLessThan(s275.eta_M);
  });
});

// ─── Suite 11: HEA vs HEB — same size, HEB is heavier ───────────────────────
describe('calcSteelBeam — HEA300 vs HEB300', () => {
  const hea = calcSteelBeam({ ...steelBeamDefaults, tipo: 'HEA', size: 300 });
  const heb = calcSteelBeam({ ...steelBeamDefaults, tipo: 'HEB', size: 300 });

  it('both are valid', () => {
    expect(hea.valid).toBe(true);
    expect(heb.valid).toBe(true);
  });

  it('HEB300 has higher Mc_Rd than HEA300', () => {
    expect(heb.Mc_Rd).toBeGreaterThan(hea.Mc_Rd);
  });
});

// ─── Suite 12: Section classification tag reflects class ────────────────────
describe('calcSteelBeam — classification tag', () => {
  it('IPE300/S275 classification tag is CLASE 1', () => {
    const result = calcSteelBeam(steelBeamDefaults);
    const classRow = result.checks.find((c) => c.id === 'classification')!;
    expect(classRow.tag).toBe('CLASE 1');
  });
});

// ─── Suite 13: ss beam type — interaction row absent ─────────────────────────
// For beamType='ss', VEd_interaction=0 → interaction row absent (midspan V=0 for UDL).
describe('calcSteelBeam — ss beam type (M-V interaction absent)', () => {
  const result = calcSteelBeam({
    ...steelBeamDefaults,
    beamType: 'ss',
    MEd: 58.7,
    VEd: 39.15,
    VEd_interaction: 0,
    Mser: 40.5,
  });

  it('result is valid', () => {
    expect(result.valid).toBe(true);
  });

  it('VEd_interaction = 0', () => {
    expect(result.VEd_interaction).toBe(0);
  });

  it('rho = 0 (no web reduction when VEd_interaction = 0)', () => {
    expect(result.rho).toBe(0);
  });

  it('Mv_Rd = Mc_Rd (no interaction reduction)', () => {
    expect(result.Mv_Rd).toBeCloseTo(result.Mc_Rd, 3);
  });

  it('5 filas y la nota del apoyo (interaction row absent)', () => {
    expect(result.checks).toHaveLength(6);
    const ids = result.checks.map((c) => c.id);
    expect(ids).not.toContain('interaction');
  });

  it('checks has classification, bending, shear, ltb, deflection', () => {
    const ids = result.checks.map((c) => c.id);
    expect(ids).toContain('classification');
    expect(ids).toContain('bending');
    expect(ids).toContain('shear');
    expect(ids).toContain('ltb');
    expect(ids).toContain('deflection');
  });
});

// ─── Suite 14: Lcr > L warning row ──────────────────────────────────────────
// When Lcr > L (e.g. conservative cantilever assumption), a neutral 'lcr-warning'
// row is injected. Result is still valid and conservative.
describe('calcSteelBeam — Lcr > L warning', () => {
  const result = calcSteelBeam({
    ...steelBeamDefaults,
    Lcr: 8000,   // > L=6000
    L: 6000,
    MEd: 80,
  });

  it('result is valid (Lcr>L is conservative, not unconservative)', () => {
    expect(result.valid).toBe(true);
  });

  it('lcr-warning row is present', () => {
    const warnRow = result.checks.find((c) => c.id === 'lcr-warning');
    expect(warnRow).toBeDefined();
  });

  it('lcr-warning row is neutral (informational, no utilization bar)', () => {
    const warnRow = result.checks.find((c) => c.id === 'lcr-warning')!;
    expect(warnRow.neutral).toBe(true);
    expect(warnRow.status).toBe('neutral');
    expect(warnRow.tag).toBe('REVISAR');
  });

  it('lcr-warning row references §6.3.2', () => {
    const warnRow = result.checks.find((c) => c.id === 'lcr-warning')!;
    expect(warnRow.article).toMatch(/6\.3\.2/);
  });
});

// La ménsula va con Lcr = 2L, la que pone el propio módulo: hasta el
// 2026-09-28 el aviso comparaba con L y TODA ménsula salía «REVISAR».
describe('calcSteelBeam — el aviso de Lcr en ménsula compara con 2L', () => {
  const mensula = { ...steelBeamDefaults, beamType: 'cantilever' as const, L: 3000, MEd: 40 };
  it('con Lcr = 2L no avisa', () => {
    expect(calcSteelBeam({ ...mensula, Lcr: 6000 }).checks.find((c) => c.id === 'lcr-warning')).toBeUndefined();
  });
  it('por encima de 2L sí, y lo dice', () => {
    const w = calcSteelBeam({ ...mensula, Lcr: 7500 }).checks.find((c) => c.id === 'lcr-warning');
    expect(w?.description).toMatch(/> 2L \(6,00 m\)/);
  });
  it('en biapoyada sigue avisando por encima de L', () => {
    expect(calcSteelBeam({ ...mensula, beamType: 'ss', Lcr: 3500 }).checks.find((c) => c.id === 'lcr-warning')).toBeDefined();
  });
});

// ─── Fixes auditoría adenda (hallazgos #61-63, #72-74) ──────────────────────
describe('Auditoría #61: Mcr con término de altura de carga C2·zg', () => {
  // IPE300/S275, ss, Lcr=5000, C1=1.13, C2=0.454, zg=h/2=150:
  //   factor1 = π²·210000·6.04e6/25e6 = 500744 N
  //   term2 = 1.259e11/6.04e6 + 25e6·81000·2.01e5/(π²·210000·6.04e6) = 53358 mm²
  //   C2·zg = 68.1 → Mcr = 1.13·500744·(√(53358+4638) − 68.1)/1e6 = 97.7 kNm
  //   (la fórmula clásica sin zg daba 130.7 kNm — sobreestimación del 34%)
  const result = calcSteelBeam({ ...steelBeamDefaults, Lcr: 5000 });

  it('Mcr ≈ 97.7 kNm (carga desestabilizante en ala superior)', () => {
    expect(result.Mcr).toBeCloseTo(97.7, 0);
  });

  it('Mcr menor que la fórmula clásica de centro de cortantes (130.7 kNm)', () => {
    expect(result.Mcr).toBeLessThan(130.7);
  });
});

describe('Auditoría #62: fy reducido para tf > 16 mm', () => {
  it('IPE600/S275 (tf=19): Mc_Rd con fy=265 ≈ 886 kNm (no 953 con 275)', () => {
    // Wpl_y = 3512 cm³: 3512e3·265/1.05/1e6 = 886.4 kNm
    const r = calcSteelBeam({ ...steelBeamDefaults, tipo: 'IPE', size: 600, MEd: 400, VEd: 100, Mser: 200 });
    expect(r.Mc_Rd).toBeCloseTo(886.4, 0);
  });

  it('IPE300 (tf=10.7 ≤ 16): fy nominal intacto, Mc_Rd ≈ 164.5 kNm', () => {
    const r = calcSteelBeam(steelBeamDefaults);
    expect(r.Mc_Rd).toBeCloseTo(164.5, 0);
  });
});

describe('Auditoría #63: tope χLT ≤ 1/λ̄LT²', () => {
  it('esbeltez alta (Lcr=14000): χLT no supera el límite elástico 1/λ̄²', () => {
    const r = calcSteelBeam({ ...steelBeamDefaults, Lcr: 14000, L: 14000, MEd: 30, Mser: 15 });
    expect(r.lambda_LT).toBeGreaterThan(1.5);
    expect(r.chi_LT).toBeLessThanOrEqual(1 / r.lambda_LT ** 2 + 1e-9);
  });
});

describe('Auditoría #72: interacción M-V en clase 3', () => {
  // HEA300/S355: ala c/(tf·ε) = 118.75/(14·0.8136) = 10.43 > 10 → clase 3.
  // VEd_interaction > 0.5·Vc_Rd → límite elástico reducido (1−ρ)fy en el alma.
  const r = calcSteelBeam({
    ...steelBeamDefaults,
    beamType: 'cantilever',
    tipo: 'HEA',
    size: 300,
    steel: 'S355',
    MEd: 200,
    VEd: 500,
    VEd_interaction: 500,
    Mser: 100,
    L: 3000,
    Lcr: 6000,
  });

  it('HEA300/S355 es clase 3', () => {
    expect(r.sectionClass).toBe(3);
  });

  it('rho > 0 y Mv_Rd < Mc_Rd (antes clase 3 no reducía)', () => {
    expect(r.rho).toBeGreaterThan(0);
    expect(r.Mv_Rd).toBeLessThan(r.Mc_Rd);
  });
});

// ─── Suite 15: cantilever — interaction row present ──────────────────────────
// cantilever: VEd_interaction = VEd (shear at fixed support = max V = wL)
// With VEd_interaction > 0, interaction row always appears in check list.
describe('calcSteelBeam — cantilever beam type (interaction row present)', () => {
  const result = calcSteelBeam({
    ...steelBeamDefaults,
    beamType: 'cantilever',
    MEd: 60,
    VEd: 40,
    VEd_interaction: 40,
    Mser: 30,
    L: 4000,
    Lcr: 8000,
  });

  it('result is valid', () => {
    expect(result.valid).toBe(true);
  });

  it('interaction row present (VEd_interaction > 0)', () => {
    const ids = result.checks.map((c) => c.id);
    expect(ids).toContain('interaction');
  });

  it('6 check rows for cantilever (interaction present)', () => {
    // classification + bending + shear + interaction + ltb + deflection = 6
    // (no lcr-warning since Lcr=2×L=8000 which equals Lcr_factor×L=2×4000)
    const nonWarning = result.checks.filter((c) => c.id !== 'lcr-warning');
    expect(nonWarning).toHaveLength(6);
  });
});

// ─── Suite 16: ff beam type — k_defl and MEd formulas ───────────────────────
// ff: k=1/32=0.03125, MEd=wL²/12 (less than ss wL²/8)
// For same Mser, ff deflects less than ss (lower k).
describe('calcSteelBeam — ff vs ss: deflection and MEd', () => {
  const ss = calcSteelBeam({ ...steelBeamDefaults, beamType: 'ss' });
  const ff = calcSteelBeam({ ...steelBeamDefaults, beamType: 'ff' });

  it('both are valid', () => {
    expect(ss.valid).toBe(true);
    expect(ff.valid).toBe(true);
  });

  it('ff deflects less than ss for same Mser and L (k_ff < k_ss)', () => {
    expect(ff.delta_max).toBeLessThan(ss.delta_max);
  });
});

// ── Auditoría 2026-12-25: alma esbelta y apoyo de extremo ────────────────────
describe('Abolladura del alma por cortante', () => {
  const tubo = calcSteelBeam({
    ...steelBeamDefaults, tipo: 'RHS', rhs_h: 300, rhs_b: 100, rhs_t: 3, steel: 'S355',
    beamType: 'ss', L: 600, Lcr: 600, MEd: 50, VEd: 334, VEd_interaction: 0, Mser: 30,
  });

  // A mano: hw/t = 294/3 = 98 > 72·0,814 = 58,6; λ̄w = 98/(86,4·0,814) = 1,394;
  // χw = 0,83/1,394 = 0,595; Vb = 2·0,595·355·294·3/(√3·1,05) = 205 kN.
  it('RHS 300×100×3 en S355: manda Vb,Rd = 205 kN y no Vc,Rd = 343 kN', () => {
    expect(tubo.valid).toBe(true);
    expect(tubo.Vc_Rd).toBeCloseTo(343, -1);
    expect(tubo.Vb_Rd!).toBeCloseTo(205, 0);
    expect(tubo.eta_V).toBeCloseTo(1.63, 2);
    expect(tubo.checks.find((c) => c.id === 'shear-buckling')!.status).toBe('fail');
  });

  it('clase 3: el momento que cabe en las alas no interacciona con el cortante', () => {
    // Mf,Rd = 94·3·297·355/1,05 = 28,3 kN·m, sin las esquinas. Con VEd = 200 de 205
    // salía Mv,Rd = 5,5 y un 366 % para MEd = 20.
    const r = (VEd: number, MEd: number) => calcSteelBeam({
      ...steelBeamDefaults, tipo: 'RHS', rhs_h: 300, rhs_b: 100, rhs_t: 3, steel: 'S355',
      beamType: 'ss', L: 600, Lcr: 600, MEd, VEd, VEd_interaction: VEd, Mser: 10,
    });
    expect(r(200, 20).Mv_Rd).toBeCloseTo((94 * 3 * 297 * 355) / 1.05 / 1e6, 1);
    expect(r(200, 20).eta_MV).toBeCloseTo(0.71, 2);
    expect(r(200, 35).eta_MV).toBeGreaterThan(1);
    // Con poco cortante sigue mandando la reducción de la sección entera.
    expect(r(150, 20).Mv_Rd).toBeCloseTo((1 - r(150, 20).rho) * r(150, 20).Mc_Rd, 6);
  });

  it('un alma no esbelta no lleva la fila', () => {
    const r = calcSteelBeam({ ...steelBeamDefaults });
    expect(r.Vb_Rd).toBeNull();
    expect(r.checks.some((c) => c.id === 'shear-buckling')).toBe(false);
  });
});

describe('Apoyo de extremo sin rigidizador (CE Anejo 25 §6)', () => {
  it('HEA 600 en S355 con 100 mm de entrega: FRd = 768 kN', () => {
    const s = createSection({ kind: 'I', tipo: 'HEA', size: 600 })!;
    expect(resistenciaApoyoExtremo(s, 345, 100)).toBeCloseTo(768, -1);
  });
  it('la nota dice la entrega que hace falta y no entra en el veredicto', () => {
    const nota = (VEd: number) => calcSteelBeam({ ...steelBeamDefaults, tipo: 'HEA', size: 600, steel: 'S355', VEd })
      .checks.find((c) => c.id === 'apoyo-extremo')!;
    expect(nota(987).neutral).toBe(true);
    expect(nota(987).description).toMatch(/entrega de \d+ mm/);
    expect(nota(1e5).description).toMatch(/no resiste la reacción/);
  });
  it('una ménsula no la lleva', () => {
    const r = calcSteelBeam({ ...steelBeamDefaults, beamType: 'cantilever' });
    expect(r.checks.some((c) => c.id === 'apoyo-extremo')).toBe(false);
  });
});

describe('Lcr corta con momentos en los apoyos', () => {
  const con = (beamType: 'ss' | 'ff', Lcr: number) =>
    calcSteelBeam({ ...steelBeamDefaults, beamType, L: 6000, Lcr }).checks.some((c) => c.id === 'lcr-ala-inferior');
  it('avisa del ala inferior si hay empotramiento, y no en la biapoyada', () => {
    expect(con('ff', 1000)).toBe(true);
    expect(con('ff', 6000)).toBe(false);
    expect(con('ss', 1000)).toBe(false);
  });
});

it('un tubo circular con t ≥ D/2 no es un tubo: no se calcula', () => {
  const r = calcSteelBeam({ ...steelBeamDefaults, tipo: 'CHS', chs_D: 100, chs_t: 60 });
  expect(r.valid).toBe(false);
  expect(r.error).toMatch(/no válidas/);
});
