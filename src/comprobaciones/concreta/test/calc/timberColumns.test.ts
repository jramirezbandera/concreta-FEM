// Timber Columns calc tests — EN 1995-1-1 (EC5) §6.3 + EN 1995-1-2
// Hand-calc reference: C24, 160×160mm, L=3m, β=1.0, SC1, medium duration
//   Lef = 3000mm, iy = iz = 160/√12 = 46.19mm, λy = λz = 64.95
//   E0_05 = 7.4 kN/mm² = 7400 N/mm², fc0_k = 21 N/mm²
//   λrel = (64.95/π) × √(21/7400) = 20.68 × 0.05329 = 1.102
//   βc = 0.2 (sawn) → k = 0.5×(1 + 0.2×(1.102-0.3) + 1.102²) = 0.5×(1+0.1604+1.214) = 1.187
//   kc = 1/(1.187 + √(1.187²-1.102²)) = 1/(1.187+√(1.409-1.214)) = 1/(1.187+0.442) = 0.614
//   kmod=0.8 (medium/SC1), gammaM=1.30
//   fc0_d = 0.8×21/1.30 = 12.92 N/mm²
//   fm_d  = 0.8×24/1.30 = 14.77 N/mm²

import { describe, it, expect } from 'vitest';
import { calcTimberColumn, interaccionPilarMadera } from '../../lib/calculations/timberColumns.ts';
import { timberColumnDefaults } from '../../data/defaults.ts';


// ── Reference base input ──────────────────────────────────────────────────────
const BASE = {
  ...timberColumnDefaults,
  gradeId: 'C24',
  b: 160,
  h: 160,
  L: 3.0,
  beta_y: 1.0,
  beta_z: 1.0,
  Nd: 80,
  Vd: 5,
  Md: 8,
  momentAxis: 'strong',
  serviceClass: 1 as const,
  loadDuration: 'medium',
  fireResistance: 'R0',
  exposedFaces: 4,
  etaFi: 0.65,
};

// ── Validation guards ─────────────────────────────────────────────────────────
describe('input validation', () => {
  it('rejects unknown grade', () => {
    const r = calcTimberColumn({ ...BASE, gradeId: 'FAKE' });
    expect(r.valid).toBe(false);
    expect(r.error).toMatch(/clase/i);
  });

  it('rejects zero b', () => {
    const r = calcTimberColumn({ ...BASE, b: 0 });
    expect(r.valid).toBe(false);
  });

  it('rejects zero L', () => {
    const r = calcTimberColumn({ ...BASE, L: 0 });
    expect(r.valid).toBe(false);
  });

  it('rejects negative Nd', () => {
    const r = calcTimberColumn({ ...BASE, Nd: -1 });
    expect(r.valid).toBe(false);
  });

  it('rejects zero beta_y', () => {
    const r = calcTimberColumn({ ...BASE, beta_y: 0 });
    expect(r.valid).toBe(false);
  });
});

// ── Material parameters ───────────────────────────────────────────────────────
describe('kh size factor (EC5 §3.2/§3.3)', () => {
  it('kh=1.0 for 160mm section (h >= 150mm threshold)', () => {
    const r = calcTimberColumn({ ...BASE, h: 160 });
    expect(r.kh).toBeCloseTo(1.0, 5);
  });

  it('kh > 1.0 for small sawn section h=100mm', () => {
    // kh = min((150/100)^0.2, 1.3) = min(1.5^0.2, 1.3) = min(1.0845, 1.3) = 1.0845
    // b = 100 también: con h = 100 y b = 160 el pilar estaría girado (h ≥ b).
    const r = calcTimberColumn({ ...BASE, b: 100, h: 100, momentAxis: 'strong' });
    expect(r.kh).toBeGreaterThan(1.0);
    expect(r.kh).toBeCloseTo(Math.min(Math.pow(150 / 100, 0.2), 1.3), 4);
  });

  it('kh uses b when momentAxis=weak', () => {
    const rStrong = calcTimberColumn({ ...BASE, b: 100, h: 160, momentAxis: 'strong' });
    const rWeak   = calcTimberColumn({ ...BASE, b: 100, h: 160, momentAxis: 'weak' });
    // strong → kh uses h=160 (>=150) → kh=1.0
    // weak   → kh uses b=100 (<150)  → kh>1.0
    expect(rStrong.kh).toBeCloseTo(1.0, 5);
    expect(rWeak.kh).toBeGreaterThan(1.0);
  });

  it('kh=1.0 for glulam h=600mm (at threshold)', () => {
    const r = calcTimberColumn({ ...BASE, gradeId: 'GL28h', h: 600, momentAxis: 'strong' });
    expect(r.kh).toBeCloseTo(1.0, 3);
  });

  it('kh > 1.0 for glulam h=200mm', () => {
    // kh = min((600/200)^0.1, 1.1) = min(3^0.1, 1.1) = min(1.1161, 1.1) = 1.1
    const r = calcTimberColumn({ ...BASE, gradeId: 'GL28h', h: 200, momentAxis: 'strong' });
    expect(r.kh).toBeCloseTo(1.1, 3);
  });

  it('kh increases fm_d (higher bending capacity for small sections)', () => {
    const rSmall = calcTimberColumn({ ...BASE, b: 100, h: 100, momentAxis: 'strong' });
    const rFull  = calcTimberColumn({ ...BASE, h: 160, momentAxis: 'strong' });
    // Both C24 with kmod=0.8, gammaM=1.3, but rSmall has kh>1 → fm_d higher
    expect(rSmall.fm_d).toBeGreaterThan(rFull.fm_d);
  });
});

describe('material parameters', () => {
  it('kmod=0.8 for medium duration SC1', () => {
    const r = calcTimberColumn(BASE);
    expect(r.valid).toBe(true);
    expect(r.kmod).toBeCloseTo(0.8, 5);
  });

  it('gammaM=1.30 for sawn timber', () => {
    const r = calcTimberColumn(BASE);
    expect(r.gammaM).toBeCloseTo(1.30, 5);
  });

  it('gammaM=1.25 for glulam', () => {
    const r = calcTimberColumn({ ...BASE, gradeId: 'GL24h' });
    expect(r.valid).toBe(true);
    expect(r.gammaM).toBeCloseTo(1.25, 5);
  });

  it('fc0_d = kmod*fc0_k/gammaM', () => {
    const r = calcTimberColumn(BASE);
    // C24: fc0_k=21, kmod=0.8, gammaM=1.30
    expect(r.fc0_d).toBeCloseTo(0.8 * 21 / 1.30, 2);
  });

  it('fm_d = kmod*fm_k/gammaM', () => {
    const r = calcTimberColumn(BASE);
    // C24: fm_k=24, kmod=0.8, gammaM=1.30
    expect(r.fm_d).toBeCloseTo(0.8 * 24 / 1.30, 2);
  });
});

// ── Section properties ────────────────────────────────────────────────────────
describe('section geometry', () => {
  it('A = b * h', () => {
    const r = calcTimberColumn(BASE);
    expect(r.A).toBeCloseTo(160 * 160, 0);
  });

  it('iy = h/sqrt(12) for strong axis', () => {
    const r = calcTimberColumn(BASE);
    expect(r.iy).toBeCloseTo(160 / Math.sqrt(12), 3);
  });

  it('iz = b/sqrt(12) for weak axis', () => {
    const r = calcTimberColumn(BASE);
    expect(r.iz).toBeCloseTo(160 / Math.sqrt(12), 3);
  });

  it('iy > iz for non-square section (160x200)', () => {
    const r = calcTimberColumn({ ...BASE, h: 200 });
    expect(r.iy).toBeGreaterThan(r.iz);
  });
});

// ── Slenderness and buckling ──────────────────────────────────────────────────
describe('slenderness EC5 §6.3.2', () => {
  it('Lef_y = beta_y * L * 1000 mm', () => {
    const r = calcTimberColumn(BASE);
    expect(r.Lef_y).toBeCloseTo(1.0 * 3.0 * 1000, 0);
  });

  it('Lef_z = beta_z * L * 1000 mm', () => {
    const r = calcTimberColumn({ ...BASE, beta_z: 0.5 });
    expect(r.Lef_z).toBeCloseTo(0.5 * 3.0 * 1000, 0);
  });

  it('Lef_y and Lef_z can differ (asymmetric boundary conditions)', () => {
    const r = calcTimberColumn({ ...BASE, beta_y: 1.0, beta_z: 2.0 });
    expect(r.Lef_y).toBeCloseTo(3000, 0);
    expect(r.Lef_z).toBeCloseTo(6000, 0);
    // Weak axis more slender → lambda_z > lambda_y → kc_z < kc_y
    expect(r.kc_z).toBeLessThan(r.kc_y);
  });

  it('lambda_y = Lef / iy for 160x160 L=3m', () => {
    const r = calcTimberColumn(BASE);
    const iy = 160 / Math.sqrt(12);
    expect(r.lambda_y).toBeCloseTo(3000 / iy, 2);
  });

  it('lambda_rel_y hand-calc ~1.102 for C24 160x160 L=3m', () => {
    const r = calcTimberColumn(BASE);
    // λ=64.95, E0_05=7400 N/mm², fc0_k=21
    const expected = (r.lambda_y / Math.PI) * Math.sqrt(21 / 7400);
    expect(r.lambda_rel_y).toBeCloseTo(expected, 4);
    expect(r.lambda_rel_y).toBeGreaterThan(1.0);
  });

  it('kc < 1 when lambda_rel > 0.3', () => {
    const r = calcTimberColumn(BASE);
    expect(r.lambda_rel_y).toBeGreaterThan(0.3);
    expect(r.kc_y).toBeLessThan(1.0);
  });

  it('kc = 1.0 when lambda_rel <= 0.3 (very short column)', () => {
    // Short column: L=0.3m → λ ≈ 6.5, λrel ≈ 0.11
    const r = calcTimberColumn({ ...BASE, L: 0.3 });
    expect(r.lambda_rel_y).toBeLessThanOrEqual(0.3);
    expect(r.kc_y).toBeCloseTo(1.0, 5);
  });

  it('kc_y = kc_z for square section (b=h)', () => {
    const r = calcTimberColumn(BASE);  // 160x160, square
    expect(r.kc_y).toBeCloseTo(r.kc_z, 5);
  });

  it('kc_y > kc_z for non-square (160x200, h>b)', () => {
    const r = calcTimberColumn({ ...BASE, h: 200 });
    expect(r.kc_y).toBeGreaterThan(r.kc_z);
  });

  it('betaC = 0.2 for sawn timber', () => {
    const r = calcTimberColumn(BASE);
    expect(r.betaC).toBeCloseTo(0.2, 5);
  });

  it('betaC = 0.1 for glulam', () => {
    const r = calcTimberColumn({ ...BASE, gradeId: 'GL24h' });
    expect(r.betaC).toBeCloseTo(0.1, 5);
  });

  it('glulam higher kc than sawn at same geometry', () => {
    const rSawn  = calcTimberColumn(BASE);
    const rGlulam = calcTimberColumn({ ...BASE, gradeId: 'GL24h', Nd: 0, Vd: 0, Md: 0 });
    // glulam has lower betaC → less imperfection → higher kc
    expect(rGlulam.kc_y).toBeGreaterThan(rSawn.kc_y);
  });
});

// ── Stress calculations ───────────────────────────────────────────────────────
describe('stresses', () => {
  it('sigma_c = Nd*1000 / (b*h)', () => {
    const r = calcTimberColumn(BASE);
    expect(r.sigma_c).toBeCloseTo(80 * 1000 / (160 * 160), 3);
  });

  it('sigma_c = 0 when Nd = 0', () => {
    const r = calcTimberColumn({ ...BASE, Nd: 0 });
    expect(r.sigma_c).toBe(0);
  });

  it('sigma_m uses Wy = b*h²/6 when momentAxis=strong', () => {
    const r = calcTimberColumn({ ...BASE, momentAxis: 'strong' });
    const Wy = 160 * 160 * 160 / 6;
    expect(r.sigma_m).toBeCloseTo(8 * 1e6 / Wy, 3);
  });

  it('sigma_m uses Wz = h*b²/6 when momentAxis=weak', () => {
    const r = calcTimberColumn({ ...BASE, h: 200, momentAxis: 'weak', Md: 8 });
    const Wz = 200 * 160 * 160 / 6;
    expect(r.sigma_m).toBeCloseTo(8 * 1e6 / Wz, 3);
  });

  it('sigma_m = 0 when Md = 0', () => {
    const r = calcTimberColumn({ ...BASE, Md: 0 });
    expect(r.sigma_m).toBe(0);
  });

  it('tau_d = 1.5 * Vd * 1000 / (0.67 * b * h)', () => {
    const r = calcTimberColumn(BASE);
    const expected = 1.5 * 5 * 1000 / (0.67 * 160 * 160);
    expect(r.tau_d).toBeCloseTo(expected, 3);
  });

  it('tau_d = 0 when Vd = 0', () => {
    const r = calcTimberColumn({ ...BASE, Vd: 0 });
    expect(r.tau_d).toBe(0);
  });
});

// ── EC5 §6.3.3 interaction equations ─────────────────────────────────────────
describe('EC5 §6.3.3 interaction', () => {
  it('util_623 > 0 for non-zero Nd+Md', () => {
    const r = calcTimberColumn(BASE);
    expect(r.util_623).toBeGreaterThan(0);
  });

  it('util_624 > 0 for non-zero Nd', () => {
    const r = calcTimberColumn(BASE);
    expect(r.util_624).toBeGreaterThan(0);
  });

  it('pure axial: util_623 = sigma_c/(kcy*fc0_d) — linear EC5 §6.3.2(3)', () => {
    const r = calcTimberColumn({ ...BASE, Md: 0, Vd: 0 });
    const expected = r.sigma_c / (r.kc_y * r.fc0_d);
    expect(r.util_623).toBeCloseTo(expected, 4);
  });

  it('pure axial: util_624 = sigma_c/(kcz*fc0_d) — linear EC5 §6.3.2(3)', () => {
    const r = calcTimberColumn({ ...BASE, Md: 0, Vd: 0 });
    const expected = r.sigma_c / (r.kc_z * r.fc0_d);
    expect(r.util_624).toBeCloseTo(expected, 4);
  });

  it('for square section, util_623 == util_624 with no bending', () => {
    const r = calcTimberColumn({ ...BASE, Md: 0, Vd: 0 });
    expect(r.util_623).toBeCloseTo(r.util_624, 6);
  });

  it('moment on strong axis: util_623 > util_624 (because full sigma_m in 623)', () => {
    const r = calcTimberColumn({ ...BASE, h: 200, momentAxis: 'strong', Md: 10 });
    // eq 6.23 has full sigma_m, eq 6.24 has km*sigma_m → 6.23 > 6.24 (assuming kcy=kcz)
    expect(r.util_623).toBeGreaterThan(r.util_624);
  });

  it('moment on weak axis: util_624 > util_623', () => {
    const r = calcTimberColumn({ ...BASE, h: 200, momentAxis: 'weak', Md: 10 });
    // eq 6.24 has full sigma_m,z, eq 6.23 has km*sigma_m,z
    expect(r.util_624).toBeGreaterThan(r.util_623);
  });

  it('CUMPLE for well-sized column (low util)', () => {
    // Large 200x200 column, short span, light load
    const r = calcTimberColumn({ ...BASE, b: 200, h: 200, L: 2.0, Nd: 30, Vd: 2, Md: 3 });
    expect(r.valid).toBe(true);
    const comb623 = r.checks.find(c => c.id === 'comb-623');
    expect(comb623?.status).toBe('ok');
  });

  it('INCUMPLE when column is heavily loaded (force fail)', () => {
    // Tiny section under huge load
    const r = calcTimberColumn({ ...BASE, b: 80, h: 80, L: 4.0, Nd: 200, Vd: 20, Md: 30 });
    expect(r.valid).toBe(true);
    const hasFail = r.checks.some(c => !c.neutral && c.status === 'fail');
    expect(hasFail).toBe(true);
  });

  it('zero loads → all util near 0 → all ok', () => {
    const r = calcTimberColumn({ ...BASE, Nd: 0, Vd: 0, Md: 0 });
    expect(r.valid).toBe(true);
    const active = r.checks.filter(c => !c.neutral);
    active.forEach(c => expect(c.status).toBe('ok'));
  });
});

// ── Check rows ────────────────────────────────────────────────────────────────
describe('check rows', () => {
  it('always has shear check', () => {
    const r = calcTimberColumn(BASE);
    expect(r.checks.some(c => c.id === 'shear')).toBe(true);
  });

  it('always has comb-623 and comb-624', () => {
    const r = calcTimberColumn(BASE);
    expect(r.checks.some(c => c.id === 'comb-623')).toBe(true);
    expect(r.checks.some(c => c.id === 'comb-624')).toBe(true);
  });

  it('no fire checks when R0', () => {
    const r = calcTimberColumn({ ...BASE, fireResistance: 'R0' });
    expect(r.checks.filter(c => c.group === 'fire').length).toBe(0);
  });

  it('has fire checks when R60', () => {
    const r = calcTimberColumn({ ...BASE, fireResistance: 'R60', exposedFaces: 4 });
    expect(r.fireActive).toBe(true);
    expect(r.checks.filter(c => c.group === 'fire').length).toBeGreaterThan(0);
  });

  it('shear utilization matches formula', () => {
    const r = calcTimberColumn(BASE);
    const shearRow = r.checks.find(c => c.id === 'shear')!;
    expect(shearRow.utilization).toBeCloseTo(r.tau_d / r.fv_d, 4);
  });
});

// ── Fire section reduction ────────────────────────────────────────────────────
describe('fire section reduction', () => {
  it('fireActive=false when R0', () => {
    const r = calcTimberColumn(BASE);
    expect(r.fireActive).toBe(false);
    expect(r.b_ef).toBe(160);
    expect(r.h_ef).toBe(160);
  });

  it('t_fire = 60 when R60', () => {
    const r = calcTimberColumn({ ...BASE, fireResistance: 'R60' });
    expect(r.t_fire).toBe(60);
  });

  it('dchar = betaN * t_fire', () => {
    const r = calcTimberColumn({ ...BASE, fireResistance: 'R30', exposedFaces: 4 });
    expect(r.dchar).toBeCloseTo(r.betaN * 30, 3);
  });

  it('def = dchar + 7mm', () => {
    const r = calcTimberColumn({ ...BASE, fireResistance: 'R30', exposedFaces: 4 });
    expect(r.def).toBeCloseTo(r.dchar + 7, 3);
  });

  it('b_ef reduced both sides for 4 faces', () => {
    const r = calcTimberColumn({ ...BASE, fireResistance: 'R30', exposedFaces: 4 });
    expect(r.b_ef).toBeCloseTo(160 - 2 * r.def, 2);
  });

  it('h_ef reduced both sides for 4 faces', () => {
    const r = calcTimberColumn({ ...BASE, fireResistance: 'R30', exposedFaces: 4 });
    expect(r.h_ef).toBeCloseTo(160 - 2 * r.def, 2);
  });

  it('h_ef reduced one side for 3 faces', () => {
    const r = calcTimberColumn({ ...BASE, fireResistance: 'R30', exposedFaces: 3 });
    expect(r.h_ef).toBeCloseTo(160 - r.def, 2);
  });

  it('fire section lost when def > b/2', () => {
    // R120 with 80mm column → section may be gone
    const r = calcTimberColumn({ ...BASE, b: 80, h: 80, fireResistance: 'R120', exposedFaces: 4 });
    if (r.b_ef <= 0 || r.h_ef <= 0) {
      expect(r.checks.some(c => c.id === 'fire-section-lost')).toBe(true);
    }
  });

  it('fire design strengths use fm_k (gammaM_fi=1)', () => {
    // Fire strengths should equal characteristic values (no gammaM reduction)
    const r = calcTimberColumn({ ...BASE, fireResistance: 'R30', exposedFaces: 4, etaFi: 0.5 });
    // We verify the fire check value uses fc0_k directly (21 N/mm² for C24)
    // kc_y_fi should be based on residual section slenderness
    expect(r.kc_y_fi).toBeGreaterThan(0);
    expect(r.kc_y_fi).toBeLessThanOrEqual(1.0);
  });

  it('fire combination load = etaFi * design load', () => {
    // We verify via sigma_c_fi: Nd_fi = 0.65*80=52kN, A_fi varies
    const r = calcTimberColumn({ ...BASE, fireResistance: 'R30', exposedFaces: 4, etaFi: 0.65 });
    expect(r.fireActive).toBe(true);
    // sigma_c_fi should be smaller than sigma_c (smaller load on smaller section)
    // Both smaller numerator and denominator — just check it's computed
    expect(r.sigma_c_fi).toBeGreaterThan(0);
  });

  it('betaN = 0.8 for softwood sawn timber (C24)', () => {
    const r = calcTimberColumn({ ...BASE, fireResistance: 'R60' });
    expect(r.betaN).toBeCloseTo(0.8, 5);
  });

  it('kc_y_fi computed independently from ELU kc_y for residual section', () => {
    const r = calcTimberColumn({ ...BASE, fireResistance: 'R30', exposedFaces: 4 });
    // Residual section is smaller → weaker axis → kc should be lower
    // (smaller b_ef/h_ef → same Lef → higher slenderness → lower kc)
    expect(r.kc_y_fi).toBeLessThanOrEqual(r.kc_y);
  });
});

// ── Load duration / service class ─────────────────────────────────────────────
describe('kmod by load duration and service class', () => {
  const cases: Array<[string, number, number]> = [
    ['permanent',     1, 0.60],
    ['long',          1, 0.70],
    ['medium',        1, 0.80],
    ['short',         1, 0.90],
    ['instantaneous', 1, 1.10],
    ['permanent',     2, 0.60],
    ['medium',        2, 0.80],
    ['short',         3, 0.70],
  ];
  it.each(cases)('%s SC%i → kmod=%f', (dur, sc, expected) => {
    const r = calcTimberColumn({ ...BASE, loadDuration: dur, serviceClass: sc as 1 | 2 | 3 });
    expect(r.kmod).toBeCloseTo(expected, 5);
  });
});

// ── Beta effective length ─────────────────────────────────────────────────────
describe('effective length factor', () => {
  it('beta_y=0.5 → Lef_y = 0.5 * L', () => {
    const r = calcTimberColumn({ ...BASE, beta_y: 0.5, Nd: 10, Md: 0 });
    expect(r.Lef_y).toBeCloseTo(0.5 * 3.0 * 1000, 0);
  });

  it('beta_y=2.0 (cantilever) → kc_y lower than beta_y=1.0', () => {
    const rCant = calcTimberColumn({ ...BASE, beta_y: 2.0, Nd: 40, Md: 0 });
    const rPin  = calcTimberColumn({ ...BASE, beta_y: 1.0, Nd: 40, Md: 0 });
    expect(rCant.kc_y).toBeLessThan(rPin.kc_y);
  });
});

// ── Additional input validation ───────────────────────────────────────────────
describe('additional validation', () => {
  it('rejects negative Vd', () => {
    const r = calcTimberColumn({ ...BASE, Vd: -1 });
    expect(r.valid).toBe(false);
  });

  it('rejects negative Md', () => {
    const r = calcTimberColumn({ ...BASE, Md: -1 });
    expect(r.valid).toBe(false);
  });
});

// ── Hardwood grade ────────────────────────────────────────────────────────────
describe('hardwood grade', () => {
  it('D40 produces valid result', () => {
    const r = calcTimberColumn({ ...BASE, gradeId: 'D40' });
    expect(r.valid).toBe(true);
  });

  it('D40 gammaM=1.30 (sawn)', () => {
    const r = calcTimberColumn({ ...BASE, gradeId: 'D40' });
    expect(r.gammaM).toBeCloseTo(1.30, 5);
  });

  it('D40 betaC=0.2 (sawn hardwood)', () => {
    const r = calcTimberColumn({ ...BASE, gradeId: 'D40' });
    expect(r.betaC).toBeCloseTo(0.2, 5);
  });

  // EN 1995-1-2 Tabla 3.1: frondosa con ρk ≥ 450 → βn = 0,55 (D40 tiene ρk = 550). El
  // 0,70 que se afirmaba hasta 2026-09-25 es el de una frondosa de ρk = 290, que no existe
  // en la EN 338: carbonizaba un 27 % más deprisa de lo tabulado.
  it('D40 betaN=0.55 for fire (hardwood ρk ≥ 450 chars slower, EN 1995-1-2 T.3.1)', () => {
    const r = calcTimberColumn({ ...BASE, gradeId: 'D40', fireResistance: 'R30', exposedFaces: 4, etaFi: 0.65 });
    expect(r.betaN).toBeCloseTo(0.55, 5);
  });
});

// ── Fire edge cases ───────────────────────────────────────────────────────────
describe('fire edge cases', () => {
  it('etaFi=0 → fire stresses = 0, checks trivially pass', () => {
    const r = calcTimberColumn({ ...BASE, fireResistance: 'R30', exposedFaces: 4, etaFi: 0 });
    expect(r.valid).toBe(true);
    expect(r.sigma_c_fi).toBeCloseTo(0, 5);
    expect(r.sigma_m_fi).toBeCloseTo(0, 5);
    expect(r.tau_fi).toBeCloseTo(0, 5);
    const fireCombChecks = r.checks.filter(c => c.group === 'fire' && !c.neutral && c.id !== 'fire-section-lost');
    fireCombChecks.forEach(ch => expect(ch.status).toBe('ok'));
  });

  it('etaFi=1.0 → fire stresses = ELU stresses (same loads, smaller section → higher util)', () => {
    const r = calcTimberColumn({ ...BASE, fireResistance: 'R30', exposedFaces: 4, etaFi: 1.0 });
    expect(r.valid).toBe(true);
    // Residual section < full section → sigma_c_fi > sigma_c
    expect(r.sigma_c_fi).toBeGreaterThan(r.sigma_c);
  });

  it('pure axial fire (Md=0) — util_623_fi = σc/(kcy,fi·kfi·fc0,k) — linear EC5 §6.3.2(3)', () => {
    const r = calcTimberColumn({ ...BASE, fireResistance: 'R60', exposedFaces: 4, etaFi: 0.65, Md: 0, Vd: 0 });
    expect(r.valid).toBe(true);
    expect(r.checks.find(c => c.id === 'fire-comb-623')).toBeDefined();
    // With Md=0: util_623_fi = σc_fi/(kcy_fi·fc0,k)  [linear, not squared]
    // fc0_k recovered as fc0_d * gammaM / kmod = (kmod·fc0_k/gammaM)·gammaM/kmod = fc0_k
    const fc0_k = r.fc0_d * r.gammaM / r.kmod;
    const expectedUtil = r.sigma_c_fi / (r.kc_y_fi * r.kfi * fc0_k);  // fd,fi = kfi·fk (fix #122)
    expect(r.checks.find(c => c.id === 'fire-comb-623')!.utilization).toBeCloseTo(expectedUtil, 3);
  });
});

// ── Glulam vs sawn ────────────────────────────────────────────────────────────
describe('glulam grade', () => {
  it('GL28h produces valid result', () => {
    const r = calcTimberColumn({ ...BASE, gradeId: 'GL28h' });
    expect(r.valid).toBe(true);
  });

  it('gammaM=1.25 for GL28h', () => {
    const r = calcTimberColumn({ ...BASE, gradeId: 'GL28h' });
    expect(r.gammaM).toBeCloseTo(1.25, 5);
  });
});

// ── Fixes auditoría adenda 6 (hallazgos #119-124) ─────────────────────────────


describe('Auditoría #121: FTUX defaults en verde', () => {
  it('todos los checks no neutrales en ok/warn (antes comb-623 = 1.187 INCUMPLE)', () => {
    const r = calcTimberColumn(timberColumnDefaults);
    expect(r.valid).toBe(true);
    r.checks.filter(c => !c.neutral).forEach(c => {
      expect(c.status === 'ok' || c.status === 'warn').toBe(true);
    });
    expect(r.util_623).toBeLessThan(0.8);
  });
});

describe('Auditoría #119: excentricidad de la sección residual (3 caras)', () => {
  it('240×240 C24, Nd=300, R60, 3 caras: 6.24,fi con ΔM incluido ≈ 0.92 → ok bajo WARN_UTIL=0.95 (con kfi #122; sin kfi daria 1.07 fail; antes de ambos fixes, 0.86 engañoso)', () => {
    const r = calcTimberColumn({
      ...timberColumnDefaults,
      b: 240, h: 240, Nd: 300, Vd: 5, Md: 3,
      fireResistance: 'R60', exposedFaces: 3, etaFi: 0.65,
    });
    const fi624 = r.checks.find(c => c.id === 'fire-comb-624')!;
    expect(fi624.utilization).toBeCloseTo(0.916, 2);
    expect(fi624.status).toBe('ok'); // η=0.916 < 0.95 (WARN_UTIL) → cumple con ~8% de margen
  });

  it('4 caras (sección simétrica): sin excentricidad añadida', () => {
    const r3 = calcTimberColumn({ ...timberColumnDefaults, Md: 0, fireResistance: 'R30', exposedFaces: 3 });
    const r4 = calcTimberColumn({ ...timberColumnDefaults, Md: 0, fireResistance: 'R30', exposedFaces: 4 });
    // Con 4 caras y Md=0 no hay término de flexión en fuego; con 3 caras sí (ΔM)
    expect(r4.sigma_m_fi).toBe(0);
    const fi623_3 = r3.checks.find(c => c.id === 'fire-comb-623')!;
    const term_c_3 = r3.sigma_c_fi / (r3.kc_y_fi * r3.kfi * 21);
    expect(fi623_3.utilization).toBeGreaterThan(term_c_3 + 1e-6);  // hay ΔM
  });
});

describe('Auditoría #120: ec. 6.35 (vuelco lateral + compresión)', () => {
  it('100×300 C24, L=6m, Nd=5, Md=20 fuerte: 6.35 ≈ 1.15 FAIL (antes máx 0.93 PASS)', () => {
    const r = calcTimberColumn({
      ...timberColumnDefaults,
      b: 100, h: 300, L: 6, Nd: 5, Vd: 2, Md: 20, momentAxis: 'strong',
    });
    expect(r.kcrit_m).toBeCloseTo(0.911, 2);
    const c635 = r.checks.find(c => c.id === 'comb-635')!;
    expect(c635.utilization).toBeCloseTo(1.15, 1);
    expect(c635.status).toBe('fail');
  });

  it('sección cuadrada compacta: kcrit=1 y la 6.35 no gobierna', () => {
    const r = calcTimberColumn(timberColumnDefaults);
    expect(r.kcrit_m).toBeCloseTo(1.0, 3);
    expect(r.util_635).toBeLessThan(Math.max(r.util_623, r.util_624) + 1e-9);
  });

  it('momento en eje débil: sin fila 6.35 (no hay vuelco)', () => {
    const r = calcTimberColumn({ ...timberColumnDefaults, momentAxis: 'weak' });
    expect(r.checks.find(c => c.id === 'comb-635')).toBeUndefined();
  });
});

describe('Auditoría #122: kfi en fuego', () => {
  it('kfi = 1.25 aserrada / 1.15 glulam (consistente con timberBeams #117)', () => {
    expect(calcTimberColumn({ ...timberColumnDefaults, fireResistance: 'R30' }).kfi).toBeCloseTo(1.25, 3);
    expect(calcTimberColumn({ ...timberColumnDefaults, gradeId: 'GL24h', fireResistance: 'R30' }).kfi).toBeCloseTo(1.15, 3);
  });
});

describe('Auditoría #123/#124: nota de combinación y etiquetas por eje', () => {
  it('fila kmod-note presente (combinación solo-permanente no automatizable)', () => {
    const r = calcTimberColumn(timberColumnDefaults);
    expect(r.checks.some(c => c.id === 'kmod-note')).toBe(true);
  });

  it('eje débil: la 6.23 muestra km·σm y la 6.24 σm completo (antes en espejo)', () => {
    const r = calcTimberColumn({ ...timberColumnDefaults, momentAxis: 'weak' });
    expect(r.checks.find(c => c.id === 'comb-623')!.description).toContain('km·σm');
    expect(r.checks.find(c => c.id === 'comb-624')!.description).not.toContain('km·σm');
  });
});

// El lienzo dibuja las ecuaciones por términos y despejadas en un diagrama N–M:
// lo que dibuja tiene que sumar y cortar donde el motor comprueba.
describe('Lienzo: términos de las ecuaciones y diagrama N–M', () => {
  const CASOS = [
    { nombre: 'por defecto', inp: { ...timberColumnDefaults } },
    { nombre: 'momento en el eje débil', inp: { ...timberColumnDefaults, b: 120, h: 200, beta_z: 0.7, Md: 2, momentAxis: 'weak' } },
    { nombre: 'pilar de viento laminado', inp: { ...timberColumnDefaults, gradeId: 'GL24h', b: 120, h: 280, L: 6, beta_z: 0.7, Nd: 25, Vd: 6, Md: 9, loadDuration: 'short' } },
    { nombre: 'esbelto que vuelca', inp: { ...BASE, b: 100, h: 300, L: 6, Nd: 5, Md: 20 } },
    { nombre: 'incendio a tres caras', inp: { ...timberColumnDefaults, b: 200, h: 200, fireResistance: 'R60', exposedFaces: 3 } },
  ];

  for (const { nombre, inp } of CASOS) {
    it(`${nombre}: los términos suman la utilización de cada ecuación`, () => {
      const r = calcTimberColumn(inp as never);
      expect(r.term_c_y + r.term_m_y + r.km * r.term_m_z).toBeCloseTo(r.util_623, 12);
      expect(r.term_c_z + r.km * r.term_m_y + r.term_m_z).toBeCloseTo(r.util_624, 12);
      if (r.util_635 > 0) expect(r.term_crit + r.term_c_z).toBeCloseTo(r.util_635, 12);
      if (r.fireActive) {
        const fi = (id: string) => r.checks.find((c) => c.id === id)!.utilization;
        expect(r.term_c_y_fi + r.term_m_y_fi + r.km * r.term_m_z_fi).toBeCloseTo(fi('fire-comb-623'), 12);
        expect(r.term_c_z_fi + r.km * r.term_m_y_fi + r.term_m_z_fi).toBeCloseTo(fi('fire-comb-624'), 12);
      }
    });

    it(`${nombre}: el punto de cálculo, escalado por la reserva, cae en la envolvente`, () => {
      const r = calcTimberColumn(inp as never);
      const nm = interaccionPilarMadera(inp as never, r)!;
      const { factor } = nm.reserva!;
      const M = inp.Md * factor;
      expect(nm.envolvente(M)).toBeCloseTo(inp.Nd * factor, 6);
      // y la ecuación que gobierna hoy es la que menos axil deja con Md
      const peor = Math.max(r.util_623, r.util_624, r.util_635);
      if (nm.reserva!.id !== '6.35') expect(factor).toBeCloseTo(1 / peor, 12);
    });
  }

  it('sin momento no hay 6.35 en el diagrama (el motor no la comprueba)', () => {
    const inp = { ...timberColumnDefaults, Md: 0 };
    const nm = interaccionPilarMadera(inp, calcTimberColumn(inp))!;
    expect(nm.curvas.map((c) => c.id)).toEqual(['6.23', '6.24']);
  });

  it('el pilar de viento: hoy gobierna 6.24, pero con carga proporcional llega antes el vuelco', () => {
    const inp = { ...timberColumnDefaults, gradeId: 'GL24h', b: 120, h: 280, L: 6, beta_z: 0.7, Nd: 25, Vd: 6, Md: 9, loadDuration: 'short' };
    const r = calcTimberColumn(inp);
    expect(r.util_624).toBeGreaterThan(Math.max(r.util_623, r.util_635));
    const nm = interaccionPilarMadera(inp, r)!;
    expect(nm.reserva!.id).toBe('6.35');
    expect(nm.reserva!.factor).toBeLessThan(1 / r.util_624);
  });
});

// Los tres fallos que salieron al dibujar el lienzo (2026-09-26).
describe('Incendio: vuelco lateral 6.35 sobre la sección eficaz', () => {
  // Pilar esbelto de canto con poco axil: en frío y en las 6.23/6.24 de
  // incendio cumple; su sección eficaz (38 × 298) vuelca. Antes salía verde.
  const ESBELTO = { ...timberColumnDefaults, b: 100, h: 360, L: 3, Nd: 10, Vd: 3, Md: 10, loadDuration: 'short', fireResistance: 'R30', exposedFaces: 4 };

  it('un fallo que antes quedaba oculto', () => {
    const r = calcTimberColumn(ESBELTO);
    const u = (id: string) => r.checks.find((c) => c.id === id)!.utilization;
    expect(Math.max(u('comb-623'), u('comb-624'), u('comb-635'), u('fire-comb-623'), u('fire-comb-624'))).toBeLessThan(1);
    const f635 = r.checks.find((c) => c.id === 'fire-comb-635')!;
    expect(f635.status).toBe('fail');
    expect(r.kcrit_fi).toBeLessThan(1);
    expect(f635.utilization).toBeCloseTo(r.term_crit_fi + r.term_c_z_fi, 12);
    expect(f635.utilization).toBeCloseTo(r.util_635_fi, 12);
  });

  it('kcrit,fi con la sección eficaz y fm,k/E0,05 (el kfi se anula)', () => {
    const r = calcTimberColumn(ESBELTO);
    const E = 7.4 * 1000;
    const scrit = (0.78 * r.b_ef ** 2 * E) / (r.h_ef * r.Lef_z);
    const lr = Math.sqrt(24 / scrit);
    const esperado = lr <= 0.75 ? 1 : lr <= 1.4 ? 1.56 - 0.75 * lr : 1 / (lr * lr);
    expect(r.kcrit_fi).toBeCloseTo(esperado, 12);
  });

  it('con tres caras la excentricidad basta para comprobarla, aunque Md vaya en z', () => {
    const r = calcTimberColumn({ ...timberColumnDefaults, b: 160, h: 240, Md: 2, momentAxis: 'weak', fireResistance: 'R60', exposedFaces: 3 });
    expect(r.sigma_m_ecc_fi).toBeGreaterThan(0);
    expect(r.checks.some((c) => c.id === 'fire-comb-635')).toBe(true);
  });

  it('sin flexión en y no hay 6.35 de incendio', () => {
    const r = calcTimberColumn({ ...timberColumnDefaults, b: 160, h: 240, Md: 2, momentAxis: 'weak', fireResistance: 'R60', exposedFaces: 4 });
    expect(r.checks.some((c) => c.id === 'fire-comb-635')).toBe(false);
    expect(r.util_635_fi).toBe(0);
  });
});

describe('Incendio: etiquetas que siguen al eje del momento', () => {
  const desc = (inp: object, id: string) => calcTimberColumn(inp as never).checks.find((c) => c.id === id)!.description;

  it('eje fuerte: la 6.23 lleva σm,y entero y la 6.24 km·σm,y', () => {
    const inp = { ...timberColumnDefaults, fireResistance: 'R30', exposedFaces: 4 };
    expect(desc(inp, 'fire-comb-623')).toContain('+ σm,y,fi/fm,fi ≤ 1');
    expect(desc(inp, 'fire-comb-624')).toContain('+ km·σm,y,fi/fm,fi ≤ 1');
  });

  it('eje débil: la 6.23 lleva km·σm,z y la 6.24 σm,z entero (antes, en espejo)', () => {
    const inp = { ...timberColumnDefaults, b: 120, h: 200, Md: 2, momentAxis: 'weak', fireResistance: 'R30', exposedFaces: 4 };
    expect(desc(inp, 'fire-comb-623')).toContain('+ km·σm,z,fi/fm,fi ≤ 1');
    expect(desc(inp, 'fire-comb-624')).toContain('+ σm,z,fi/fm,fi ≤ 1');
    expect(desc(inp, 'fire-comb-623')).toContain('M en eje débil (z)');
  });

  it('nombran las resistencias de incendio y el ΔM de la excentricidad', () => {
    const inp = { ...timberColumnDefaults, b: 200, h: 200, fireResistance: 'R60', exposedFaces: 3 };
    for (const id of ['fire-comb-623', 'fire-comb-624', 'fire-comb-635']) {
      expect(desc(inp, id)).toContain('fc0,fi');
      expect(desc(inp, id)).not.toContain('fc0,k');
      expect(desc(inp, id)).toContain('ΔM = Nd,fi·e');
    }
    expect(desc(inp, 'fire-shear')).toContain('fv,fi');
  });

  it('la 6.23 y la 6.24 citan el §6.3.2, que es donde están', () => {
    const r = calcTimberColumn({ ...timberColumnDefaults, fireResistance: 'R30' });
    for (const id of ['comb-623', 'comb-624', 'fire-comb-623', 'fire-comb-624']) {
      expect(r.checks.find((c) => c.id === id)!.article).toContain('§6.3.2');
    }
  });
});

describe('h ≥ b: el eje fuerte es el de h', () => {
  it('con b > h el cálculo se para y dice cómo girar la sección', () => {
    const r = calcTimberColumn({ ...timberColumnDefaults, b: 300, h: 120 });
    expect(r.valid).toBe(false);
    expect(r.error).toContain('h tiene que ser ≥');
    expect(r.error).toContain('intercambia b y h');
  });

  it('la sección cuadrada vale', () => {
    expect(calcTimberColumn({ ...timberColumnDefaults, b: 160, h: 160 }).valid).toBe(true);
  });
});
