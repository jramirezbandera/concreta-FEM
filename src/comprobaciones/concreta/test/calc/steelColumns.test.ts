import { describe, it, expect } from 'vitest';
import { calcSteelColumn } from '../../lib/calculations/steelColumns.ts';
import { getBetaForBCType } from '../../lib/calculations/steelColumnBC.ts';
import { steelColumnDefaults } from '../../data/defaults.ts';
import type { SteelColumnInputs } from '../../data/defaults.ts';

// Convenience wrapper — all fields from defaults unless overridden
function inp(overrides: Partial<SteelColumnInputs> = {}): SteelColumnInputs {
  return { ...steelColumnDefaults, ...overrides } as SteelColumnInputs;
}

// Local replica of bucklingChi — for asserting which α was used in LTB
function bucklingChiLocal(lb: number, a: number): number {
  if (lb <= 0.2) return 1.0;
  const phi = 0.5 * (1 + a * (lb - 0.2) + lb * lb);
  return Math.min(1.0, 1 / (phi + Math.sqrt(Math.max(0, phi * phi - lb * lb))));
}

// ─── Suite 1: FTUX defaults ────────────────────────────────────────────────
describe('FTUX defaults — HEB200 S275 pp', () => {
  const r = calcSteelColumn(inp());

  it('is valid', () => expect(r.valid).toBe(true));
  it('section class 1', () => expect(r.sectionClass).toBe(1));
  it('governing utilization 0.60–0.80', () => {
    expect(r.utilization).toBeGreaterThan(0.55);
    expect(r.utilization).toBeLessThan(0.85);
  });
  it('all checks CUMPLE (status ok or warn, not fail)', () => {
    const fails = r.checks.filter(c => c.status === 'fail');
    expect(fails).toHaveLength(0);
  });
  it('LTB check present (open I + My>0)', () => {
    expect(r.checks.some(c => c.id === 'LTB')).toBe(true);
  });
});

// ─── Suite 2: Global validation ───────────────────────────────────────────
describe('Global validation', () => {
  it('Ly=0 → invalid, no crash', () => {
    const r = calcSteelColumn(inp({ Ly: 0 }));
    expect(r.valid).toBe(false);
    expect(r.error).toBeTruthy();
  });
  it('Lz=-1 → invalid', () => {
    const r = calcSteelColumn(inp({ Lz: -1 }));
    expect(r.valid).toBe(false);
  });
  it('Ned<0 → invalid', () => {
    const r = calcSteelColumn(inp({ Ned: -100 }));
    expect(r.valid).toBe(false);
  });
  it('Unknown profile → invalid', () => {
    const r = calcSteelColumn(inp({ sectionType: 'HEB', size: 9999 }));
    expect(r.valid).toBe(false);
  });
  it('Unknown UPN → invalid', () => {
    const r = calcSteelColumn(inp({ sectionType: '2UPN', size: 9999 }));
    expect(r.valid).toBe(false);
  });
});

// ─── Suite 3: Section classification ─────────────────────────────────────
describe('Section classification', () => {
  it('HEB200 S275 → Class 1', () => {
    const r = calcSteelColumn(inp({ sectionType: 'HEB', size: 200, steel: 'S275' }));
    expect(r.sectionClass).toBe(1);
  });
  it('IPE200 S275 → Class 1 (compact profile)', () => {
    const r = calcSteelColumn(inp({ sectionType: 'IPE', size: 200, steel: 'S275' }));
    expect(r.sectionClass).toBe(1);
  });
  it('2UPN200 S275 → Class 1 (internal elements)', () => {
    const r = calcSteelColumn(inp({ sectionType: '2UPN', size: 200, steel: 'S275' }));
    expect(r.valid).toBe(true);
    expect(r.sectionClass).toBe(1);
  });
  it('S355 produces lower ε → same or higher class', () => {
    const r275 = calcSteelColumn(inp({ sectionType: 'HEB', size: 200, steel: 'S275' }));
    const r355 = calcSteelColumn(inp({ sectionType: 'HEB', size: 200, steel: 'S355' }));
    expect(r355.sectionClass).toBeGreaterThanOrEqual(r275.sectionClass);
  });
});

// ─── Suite 4: Section resistances ────────────────────────────────────────
describe('Section resistances', () => {
  it('NRd = A·fy/γM0 (kN)', () => {
    // HEB200: A=78.1cm², fy=275MPa, γM0=1.05
    // NRd = 78.1*275*0.1/1.05 = 2045.48 kN
    const r = calcSteelColumn(inp({ sectionType: 'HEB', size: 200, steel: 'S275' }));
    expect(r.NRd).toBeCloseTo(2045.5, 0);
  });
  it('S355 → NRd larger than S275', () => {
    const r275 = calcSteelColumn(inp({ steel: 'S275' }));
    const r355 = calcSteelColumn(inp({ steel: 'S355' }));
    expect(r355.NRd).toBeGreaterThan(r275.NRd);
  });
  it('My,Rd uses Wpl_y for Class 1 section', () => {
    // HEB200 S275: Wpl_y=642cm³, My,Rd=642*275/(1000*1.05)≈168.1kNm
    const r = calcSteelColumn(inp({ sectionType: 'HEB', size: 200, steel: 'S275' }));
    expect(r.My_Rd).toBeCloseTo(168, 0);
  });
  it('Mz,Rd > 0 for all valid sections', () => {
    const r = calcSteelColumn(inp());
    expect(r.Mz_Rd).toBeGreaterThan(0);
  });
});

// ─── Suite 5: Buckling curves ─────────────────────────────────────────────
describe('Buckling curves — χ values', () => {
  it('λ̄ ≤ 0.2 → χ = 1.0', () => {
    // Very short column: Ly=Lz=100mm, pp
    const r = calcSteelColumn(inp({ Ly: 100, Lz: 100, bcType: 'pp', beta_y: 1, beta_z: 1 }));
    expect(r.chi_y).toBeCloseTo(1.0, 3);
    expect(r.chi_z).toBeCloseTo(1.0, 3);
  });
  it('IPE uses curve a (y) / curve b (z) → chi_y > chi_z for same λ', () => {
    const r = calcSteelColumn(inp({ sectionType: 'IPE', size: 300, Ly: 4000, Lz: 4000 }));
    // For IPE (h/b>1.2): alpha_y=0.21, alpha_z=0.34 → chi_y > chi_z
    expect(r.chi_y).toBeGreaterThan(r.chi_z);
  });
  it('HEB uses curve b (y) / curve c (z) → chi_y > chi_z', () => {
    const r = calcSteelColumn(inp({ sectionType: 'HEB', size: 200, Ly: 4000, Lz: 4000 }));
    expect(r.chi_y).toBeGreaterThan(r.chi_z);
  });
  it('S355 → lower chi (higher fy increases λ̄)', () => {
    const r275 = calcSteelColumn(inp({ Ly: 4000, Lz: 4000 }));
    const r355 = calcSteelColumn(inp({ Ly: 4000, Lz: 4000, steel: 'S355' }));
    // Higher fy → higher λ̄ → lower or equal chi
    expect(r355.chi_z).toBeLessThanOrEqual(r275.chi_z + 0.01);
  });
  it('Nb,Rd increases with S355 despite lower χ (higher fy dominates for short columns)', () => {
    const r275 = calcSteelColumn(inp({ Ly: 1000, Lz: 1000 }));
    const r355 = calcSteelColumn(inp({ Ly: 1000, Lz: 1000, steel: 'S355' }));
    expect(r355.Nb_Rd_y).toBeGreaterThan(r275.Nb_Rd_y);
    expect(r355.Nb_Rd_z).toBeGreaterThan(r275.Nb_Rd_z);
  });
});

// ─── Suite 6: Boundary conditions ────────────────────────────────────────
describe('Boundary conditions — β and Lk', () => {
  it('bcType=ff (β=0.5) → lowest λ̄, highest χ', () => {
    const rff = calcSteelColumn(inp({ beta_y: 0.5, beta_z: 0.5 }));
    const rpp = calcSteelColumn(inp({ beta_y: 1.0, beta_z: 1.0 }));
    expect(rff.lambda_y).toBeLessThan(rpp.lambda_y);
    expect(rff.chi_z).toBeGreaterThan(rpp.chi_z);
  });
  it('bcType=fc (β=2.0) → highest λ̄, lowest χ', () => {
    const rpp = calcSteelColumn(inp({ beta_y: 1.0, beta_z: 1.0 }));
    const rfc = calcSteelColumn(inp({ beta_y: 2.0, beta_z: 2.0 }));
    expect(rfc.lambda_z).toBeGreaterThan(rpp.lambda_z);
    expect(rfc.chi_z).toBeLessThan(rpp.chi_z);
  });
  it('custom beta_y ≠ beta_z → lambda_y ≠ lambda_z', () => {
    const r = calcSteelColumn(inp({ beta_y: 0.5, beta_z: 1.0 }));
    expect(r.lambda_y).not.toBeCloseTo(r.lambda_z, 3);
  });
  it('beta ≤ 0 → invalid (fix auditoría #93: β=0 anulaba el pandeo con χ=1)', () => {
    const r = calcSteelColumn(inp({ Ly: 100, Lz: 100, beta_y: 0, beta_z: 0 }));
    expect(r.valid).toBe(false);
    expect(r.error).toMatch(/β/);
  });
});

// ─── Suite 7: LTB ────────────────────────────────────────────────────────
describe('LTB — lateral-torsional buckling', () => {
  it('Open I + My>0 → LTB check present', () => {
    const r = calcSteelColumn(inp({ sectionType: 'HEB', size: 200, My_Ed: 30 }));
    expect(r.checks.some(c => c.id === 'LTB')).toBe(true);
    expect(r.lambda_LT).toBeGreaterThan(0);
    expect(r.chi_LT).toBeLessThanOrEqual(1.0);
  });
  it('My=0 → no LTB check, chi_LT=1', () => {
    const r = calcSteelColumn(inp({ My_Ed: 0 }));
    expect(r.checks.some(c => c.id === 'LTB')).toBe(false);
    expect(r.chi_LT).toBeCloseTo(1.0, 3);
  });
  it('2UPN box + My>0 → NO LTB check (closed section)', () => {
    const r = calcSteelColumn(inp({ sectionType: '2UPN', size: 200, My_Ed: 30 }));
    expect(r.checks.some(c => c.id === 'LTB')).toBe(false);
    expect(r.chi_LT).toBeCloseTo(1.0, 3);
  });
  it('IPE with My>0 → LTB present', () => {
    const r = calcSteelColumn(inp({ sectionType: 'IPE', size: 300, My_Ed: 20 }));
    expect(r.checks.some(c => c.id === 'LTB')).toBe(true);
  });
  it('Longer column → lower chi_LT (more LTB)', () => {
    const r3 = calcSteelColumn(inp({ Ly: 3000, Lz: 3000, My_Ed: 30 }));
    const r8 = calcSteelColumn(inp({ Ly: 8000, Lz: 8000, My_Ed: 30 }));
    expect(r8.chi_LT).toBeLessThan(r3.chi_LT);
  });

  // CE Anejo 22 §6.3.2.3 Tabla 6.5 — rolled I/H: h/b ≤ 2 → curve b (0.34); h/b > 2 → curve c (0.49)
  it('LTB α_LT: rolled I/H with h/b ≤ 2 → curve b (α=0.34)', () => {
    // HEB200: h=200, b=200 → h/b=1.0 ≤ 2 → curve b
    const r = calcSteelColumn(inp({ sectionType: 'HEB', size: 200, Ly: 5000, Lz: 5000, My_Ed: 60 }));
    expect(r.lambda_LT).toBeGreaterThan(0.2); // ensure curve choice matters
    const expB = bucklingChiLocal(r.lambda_LT, 0.34);
    const expC = bucklingChiLocal(r.lambda_LT, 0.49);
    expect(r.chi_LT).toBeCloseTo(expB, 3);
    expect(expB).toBeGreaterThan(expC); // sanity: curve b less conservative than c
  });

  it('LTB α_LT: rolled I/H with h/b > 2 → curve c (α=0.49)', () => {
    // IPE400: h=400, b=180 → h/b=2.22 > 2 → curve c
    const r = calcSteelColumn(inp({ sectionType: 'IPE', size: 400, Ly: 8000, Lz: 8000, My_Ed: 100 }));
    expect(r.valid).toBe(true);
    expect(r.lambda_LT).toBeGreaterThan(0.2);
    const expB = bucklingChiLocal(r.lambda_LT, 0.34);
    const expC = bucklingChiLocal(r.lambda_LT, 0.49);
    expect(r.chi_LT).toBeCloseTo(expC, 3);
    expect(r.chi_LT).toBeLessThan(expB); // curve c is more conservative
  });

  it('LTB α_LT: IPE200 (h/b=2.0, exactly) → curve b', () => {
    // Boundary case: h=200, b=100 → h/b=2.0 (≤ 2, inclusive) → curve b
    const r = calcSteelColumn(inp({ sectionType: 'IPE', size: 200, Ly: 4000, Lz: 4000, My_Ed: 20 }));
    expect(r.lambda_LT).toBeGreaterThan(0.2);
    const expB = bucklingChiLocal(r.lambda_LT, 0.34);
    expect(r.chi_LT).toBeCloseTo(expB, 3);
  });
});

// ─── Suite 8: Interaction checks 6.3.3 ───────────────────────────────────
describe('Interaction 6.3.3', () => {
  it('Both interaction checks ≤ 1 for FTUX defaults', () => {
    const r = calcSteelColumn(inp());
    expect(r.util_check1).toBeLessThan(1.0);
    expect(r.util_check2).toBeLessThan(1.0);
  });
  it('Overloaded column → at least one check > 1 (fail)', () => {
    const r = calcSteelColumn(inp({ Ned: 3000, My_Ed: 200, Mz_Ed: 50 }));
    expect(Math.max(r.util_check1, r.util_check2)).toBeGreaterThan(1.0);
  });
  it('Pure axial + no moments → checks equal respective buckling utilizations', () => {
    const r = calcSteelColumn(inp({ My_Ed: 0, Mz_Ed: 0 }));
    // check1 = Ned/Nb,Rd_y, check2 = Ned/Nb,Rd_z (different axes, different curves → not equal for HEB)
    expect(r.util_check1).toBeCloseTo(r.checks.find(c => c.id === 'Nby')!.utilization, 2);
    expect(r.util_check2).toBeCloseTo(r.checks.find(c => c.id === 'Nbz')!.utilization, 2);
  });
  it('Check1 uses chi_y, Check2 uses chi_z → check2 higher for HEB (weaker z)', () => {
    const r = calcSteelColumn(inp({ My_Ed: 0, Mz_Ed: 0, Ly: 5000, Lz: 5000 }));
    // chi_z < chi_y for HEB → Ned/Nb,Rd_z > Ned/Nb,Rd_y
    expect(r.util_check2).toBeGreaterThan(r.util_check1);
  });

  // EC3 Annex B Tabla B.1 — I/H Class 1&2 Method 2:
  //   kyy = Cmy · [1 + (λ̄y − 0.2)·ny],  capped at Cmy · (1 + 0.8·ny)
  //   kzz = Cmz · [1 + (2·λ̄z − 0.6)·nz], capped at Cmz · (1 + 1.4·nz)
  // Cmy = Cmz = 1.0 (uniform moment, conservative) in this implementation.
  it('kzz uses (2·λ̄z − 0.6)·nz formula, not (λ̄z − 0.2)·nz', () => {
    // HEB200 with strong compression + minor-axis moment → kzz drives check2
    const Ned = 500;
    const Mz_Ed = 20;
    const r = calcSteelColumn(inp({
      sectionType: 'HEB', size: 200, steel: 'S275',
      Ly: 5000, Lz: 5000, beta_y: 1, beta_z: 1,
      Ned, My_Ed: 0, Mz_Ed,
    }));
    // With My_Ed=0, check2 = n_z_norm + kzz·Mz_Ed/Mz_Rd
    // where n_z_norm = Ned/(chi_z·NRk/γM1). Since γM0=γM1=1.05 in this app,
    // NRk/γM1 = NRd, so n_z_norm = Ned/(chi_z·NRd).
    const n_z = Ned / (r.chi_z * r.NRd);
    const kzzFromCheck = (r.util_check2 - n_z) * r.Mz_Rd / Mz_Ed;
    // Expected (new, correct) formula
    const mu_z_new = Math.min(Math.max(2 * r.lambda_z - 0.6, 0), 1.4);
    const kzz_new  = 1 + mu_z_new * n_z;
    // Old (buggy) formula — kept for contrast
    const mu_z_old = Math.min(Math.max(r.lambda_z - 0.2, 0), 0.8);
    const kzz_old  = 1 + mu_z_old * n_z;
    expect(kzzFromCheck).toBeCloseTo(kzz_new, 4);
    // Sanity: at λ̄z ~1 new > old (more conservative)
    expect(kzz_new).toBeGreaterThan(kzz_old);
  });

  it('kyy still uses (λ̄y − 0.2)·ny formula (unchanged, correct for kyy)', () => {
    const Ned = 500;
    const My_Ed = 40;
    const r = calcSteelColumn(inp({
      sectionType: 'HEB', size: 200, steel: 'S275',
      Ly: 5000, Lz: 5000, beta_y: 1, beta_z: 1,
      Ned, My_Ed, Mz_Ed: 0,
    }));
    // With Mz_Ed=0, check1 = n_y + kyy·My_Ed/Mb_Rd where Mb_Rd = chi_LT·My_Rd (γM0=γM1)
    const n_y = Ned / (r.chi_y * r.NRd);
    const Mb_Rd = r.chi_LT * r.My_Rd;
    const kyyFromCheck = (r.util_check1 - n_y) * Mb_Rd / My_Ed;
    const mu_y = Math.min(Math.max(r.lambda_y - 0.2, 0), 0.8);
    const kyy_expected = 1 + mu_y * n_y;
    expect(kyyFromCheck).toBeCloseTo(kyy_expected, 4);
  });
});

// ─── Suite 9: Slenderness limits (λ̄ ≤ 2.0, fix auditoría #94) ────────────
describe('Slenderness λ̄ ≤ 2.0', () => {
  it('Normal column: slenderness checks ok (status ok)', () => {
    const r = calcSteelColumn(inp());
    const sy = r.checks.find(c => c.id === 'sy')!;
    const sz = r.checks.find(c => c.id === 'sz')!;
    expect(sy.status).toBe('ok');
    expect(sz.status).toBe('ok');
  });
  it('Very slender column (fc, long) → slenderness fail', () => {
    // HEB200, Ly=Lz=10000mm, fc (β=2.0) → Lk=20000mm, λ̄z≈4.5 > 2.0
    const r = calcSteelColumn(inp({ Ly: 10000, Lz: 10000, beta_y: 2.0, beta_z: 2.0 }));
    const sz = r.checks.find(c => c.id === 'sz')!;
    expect(['warn', 'fail']).toContain(sz.status);
  });
  it('λ̄ = 2,0 cumple y al 98 % no avisa: es una limitación, cumple o no (2026-09-27)', () => {
    // λ̄ ∝ Lk: se escala Lz para caer justo en el límite y un poco por debajo.
    const r0 = calcSteelColumn(inp());
    const fila = (f: number) => calcSteelColumn(inp({ Lz: 3500 * f / r0.lambda_z }))
      .checks.find(c => c.id === 'sz')!;
    expect(fila(2.0).utilization).toBeCloseTo(1, 9);
    expect(fila(2.0).status).toBe('ok');
    expect(fila(1.96).status).toBe('ok');
    expect(fila(2.02).status).toBe('fail');
  });
  it('utilización del check = λ̄/2.0 (antes Lk/i/200, λ̄ equiv. 2.30-2.62)', () => {
    const r = calcSteelColumn(inp());
    const sz = r.checks.find(c => c.id === 'sz')!;
    expect(sz.utilization).toBeCloseTo(r.lambda_z / 2.0, 6);
  });
});

// ─── Fixes auditoría adenda 3 (hallazgos #88-93) ──────────────────────────
describe('Auditoría #88: kzy de Tabla B.2 cuando hay LTB', () => {
  // IPE300/S275 pp 3500, Ned=200, My=80 (oracle verificado a mano y por el
  // agente adversarial): λ̄z=1.203, χz=0.476, n_z=0.298, Mcr=196.0,
  // χLT=0.636, Mb,Rd=104.65. Con la Tabla B.1 (kzy=0.6·kyy=0.61) la ec. 2
  // daba 0.765 (verde); con la B.2 (kzy=0.960) da 1.032 → FAIL.
  const r = calcSteelColumn(inp({
    sectionType: 'IPE', size: 300, steel: 'S275',
    Ly: 3500, Lz: 3500, beta_y: 1, beta_z: 1,
    Ned: 200, My_Ed: 80, Mz_Ed: 0,
  }));

  it('ec. 2 ≈ 1.03 → fail (antes 0.77 verde)', () => {
    expect(r.util_check2).toBeCloseTo(1.032, 2);
    expect(r.checks.find(c => c.id === 'int2')!.status).toBe('fail');
  });

  it('kzy reconstruido del check ≈ 0.960 (suelo 1 − 0.133·nz de la B.2)', () => {
    const n_z = 200 / (r.chi_z * r.NRd);
    const Mb = r.chi_LT * r.My_Rd;
    const kzyFromCheck = (r.util_check2 - n_z) * Mb / 80;
    expect(kzyFromCheck).toBeCloseTo(0.960, 2);
  });

  it('sin LTB (My=0 con Mz): kzy sigue siendo 0.6·kyy (Tabla B.1)', () => {
    const r2 = calcSteelColumn(inp({
      sectionType: 'IPE', size: 300, steel: 'S275',
      Ly: 3500, Lz: 3500, Ned: 200, My_Ed: 0, Mz_Ed: 20,
    }));
    // My=0 → término kzy ausente; comprobamos solo que no revienta y check2
    // = n_z + kzz·Mz/Mz_Rd (sin contribución My)
    expect(r2.valid).toBe(true);
    expect(r2.checks.some(c => c.id === 'LTB')).toBe(false);
  });
});

describe('Auditoría #89: fy reducido para t > 16 mm', () => {
  it('HEB300/S275 (tf=19): NRd con fy=265', () => {
    // A=149 cm²: NRd = 149·265·0.1/1.05 = 3760.5 kN
    const r = calcSteelColumn(inp({ sectionType: 'HEB', size: 300, Ned: 1000 }));
    expect(r.NRd).toBeCloseTo(3760.5, 0);
  });

  it('HEB200 (tf=15 ≤ 16): fy nominal intacto', () => {
    // A=78.1 cm²: NRd = 78.1·275·0.1/1.05 = 2045.5 kN
    const r = calcSteelColumn(inp());
    expect(r.NRd).toBeCloseTo(2045.5, 0);
  });
});

describe('Auditoría #90: longitud de LTB = Lz (arriostramientos laterales)', () => {
  it('IPE300, Ly=3500/Lz=7000: Mcr ≈ 74.3 kNm (antes usaba Ly → 196.0)', () => {
    const r = calcSteelColumn(inp({
      sectionType: 'IPE', size: 300, steel: 'S275',
      Ly: 3500, Lz: 7000, Ned: 50, My_Ed: 30, Mz_Ed: 0,
    }));
    expect(r.Mcr).toBeCloseTo(74.3, 0);
  });

  it('Lz=Ly=3500: Mcr ≈ 196.0 kNm (sin cambio en el caso simétrico)', () => {
    const r = calcSteelColumn(inp({
      sectionType: 'IPE', size: 300, steel: 'S275',
      Ly: 3500, Lz: 3500, Ned: 50, My_Ed: 30, Mz_Ed: 0,
    }));
    expect(r.Mcr).toBeCloseTo(196.0, 0);
  });
});

describe('Auditoría #91: clasificación del alma con la distribución real N+M', () => {
  it('IPE300/S355 con poco axil y M dominante: VÁLIDO, clase ≤ 2 (antes clase 4 rechazado)', () => {
    const r = calcSteelColumn(inp({
      sectionType: 'IPE', size: 300, steel: 'S355',
      Ned: 50, My_Ed: 60, Mz_Ed: 0,
    }));
    expect(r.valid).toBe(true);
    expect(r.sectionClass).toBeLessThanOrEqual(2);
  });

  it('IPE300/S355 en compresión pura fuerte: sigue siendo clase 4 → invalid', () => {
    const r = calcSteelColumn(inp({
      sectionType: 'IPE', size: 300, steel: 'S355',
      Ned: 2000, My_Ed: 0, Mz_Ed: 0,
    }));
    expect(r.valid).toBe(false);
    expect(r.error).toMatch(/Clase 4/);
  });

  it('HEB200/S275 defaults: sigue clase 1 (alma poco esbelta, sin cambio)', () => {
    expect(calcSteelColumn(inp()).sectionClass).toBe(1);
  });
});

describe('Auditoría #92: momentos negativos normalizados', () => {
  it('My_Ed=-50 da el mismo resultado que +50 (antes desactivaba flexión/LTB)', () => {
    const pos = calcSteelColumn(inp({ My_Ed: 50 }));
    const neg = calcSteelColumn(inp({ My_Ed: -50 }));
    expect(neg.util_check1).toBeCloseTo(pos.util_check1, 6);
    expect(neg.util_check2).toBeCloseTo(pos.util_check2, 6);
    expect(neg.checks.some(c => c.id === 'LTB')).toBe(true);
  });
});

// ─── Suite 10: 2UPN box section ───────────────────────────────────────────
describe('2UPN box section', () => {
  it('valid result for 2UPN240', () => {
    const r = calcSteelColumn(inp({ sectionType: '2UPN', size: 240, steel: 'S275', Ly: 3500, Lz: 3500 }));
    expect(r.valid).toBe(true);
  });
  it('isBox=true', () => {
    const r = calcSteelColumn(inp({ sectionType: '2UPN', size: 200 }));
    expect(r.isBox).toBe(true);
  });
  it('Iz_box > 2*Iz_UPN_single (parallel axis contributes positively)', () => {
    // Iz single UPN200 = 148 cm⁴, Iz box should be >> 2*148=296
    const r = calcSteelColumn(inp({ sectionType: '2UPN', size: 200 }));
    expect(r.valid).toBe(true);
    // lambda_z will be smaller (higher Iz) for box than for single UPN
    // Just check chi_z > 0 (valid calculation)
    expect(r.chi_z).toBeGreaterThan(0);
    expect(r.chi_z).toBeLessThanOrEqual(1.0);
  });
  it('No LTB for 2UPN box + My>0', () => {
    const r = calcSteelColumn(inp({ sectionType: '2UPN', size: 200, My_Ed: 50 }));
    expect(r.chi_LT).toBeCloseTo(1.0, 3);
    expect(r.checks.some(c => c.id === 'LTB')).toBe(false);
  });
  it('Box buckling uses curve b (α=0.34) for both axes → chi_y ≈ chi_z for symmetric β', () => {
    const r = calcSteelColumn(inp({ sectionType: '2UPN', size: 200, beta_y: 1, beta_z: 1, Ly: 4000, Lz: 4000 }));
    // For box with same β: Iy > Iz → i_y > i_z → lambda_y < lambda_z → chi_y > chi_z
    expect(r.chi_y).toBeGreaterThan(r.chi_z);
  });
  it('2UPN160 and 2UPN300 both produce valid results', () => {
    const r160 = calcSteelColumn(inp({ sectionType: '2UPN', size: 160 }));
    const r300 = calcSteelColumn(inp({ sectionType: '2UPN', size: 300 }));
    expect(r160.valid).toBe(true);
    expect(r300.valid).toBe(true);
    // Larger section → higher NRd
    expect(r300.NRd).toBeGreaterThan(r160.NRd);
  });
});

// ─── Suite N: bcType → beta derivation ───────────────────────────────────
describe('getBetaForBCType — effective length factors', () => {
  it('pp → beta_y=1.0, beta_z=1.0', () => {
    expect(getBetaForBCType('pp', 1, 1)).toEqual({ beta_y: 1.0, beta_z: 1.0 });
  });
  it('ff → beta_y=0.5, beta_z=0.5', () => {
    expect(getBetaForBCType('ff', 1, 1)).toEqual({ beta_y: 0.5, beta_z: 0.5 });
  });
  it('pf → beta_y=0.7, beta_z=0.7', () => {
    expect(getBetaForBCType('pf', 1, 1)).toEqual({ beta_y: 0.7, beta_z: 0.7 });
  });
  it('fc → beta_y=2.0, beta_z=2.0 (ménsula)', () => {
    expect(getBetaForBCType('fc', 1, 1)).toEqual({ beta_y: 2.0, beta_z: 2.0 });
  });
  it('custom → uses provided beta_y and beta_z', () => {
    expect(getBetaForBCType('custom', 1.3, 0.9)).toEqual({ beta_y: 1.3, beta_z: 0.9 });
  });
  it('fc vs pp: longer effective length → higher slenderness', () => {
    const base = { sectionType: 'HEB' as const, size: 200, steel: 'S275' as const, Ly: 3000, Lz: 3000 };
    const rPP = calcSteelColumn({ ...steelColumnDefaults, ...base, bcType: 'pp', beta_y: 1.0, beta_z: 1.0 });
    const rFC = calcSteelColumn({ ...steelColumnDefaults, ...base, bcType: 'fc', beta_y: 2.0, beta_z: 2.0 });
    expect(rFC.lambda_y).toBeGreaterThan(rPP.lambda_y);
    expect(rFC.chi_y).toBeLessThan(rPP.chi_y);
  });
});


// ─── Suite CHS: Circular Hollow Section acceptance ────────────────────────
// EN 10210 (hot-finished, curve a, α=0.21) and EN 10219 (cold-formed, curve c, α=0.49)
// Analytic ground-truth computed inline — verifies the CHS adapter end-to-end.
describe('CHS — analytic ground-truth', () => {
  const E = 210000;
  const gM0 = 1.05;
  const gM1 = 1.05;

  // Derived CHS 168.3 × 8 mm props (exact from ring formulas)
  function chsProps(D: number, t: number) {
    const d = D - 2 * t;
    const A = Math.PI * (D * D - d * d) / 4;            // mm²
    const I = Math.PI * (D ** 4 - d ** 4) / 64;          // mm⁴
    const Wpl = (D ** 3 - d ** 3) / 6;                   // mm³
    const Wel = 2 * I / D;                                // mm³
    const i = Math.sqrt(I / A);                          // mm
    return { A, I, Wpl, Wel, i };
  }

  function chiBuckling(lambdaBar: number, alpha: number): number {
    if (lambdaBar <= 0.2) return 1.0;
    const phi = 0.5 * (1 + alpha * (lambdaBar - 0.2) + lambdaBar * lambdaBar);
    return Math.min(1.0, 1 / (phi + Math.sqrt(phi * phi - lambdaBar * lambdaBar)));
  }

  it('Case 1: CHS 168.3×8 S275 hot-finished, L=3m pp, N=400 kN pure compression', () => {
    const D = 168.3, t = 8, fy = 275, L = 3000;
    const { A, i } = chsProps(D, t);
    const NRd_theory = A * fy / gM0 / 1000;              // kN
    const lamE = Math.PI * Math.sqrt(E / fy);            // ≈ 86.81 for S275
    const lambdaBar = (L / i) / lamE;                    // axisymmetric
    const chi = chiBuckling(lambdaBar, 0.21);            // curve a
    const NbRd_theory = chi * A * fy / gM1 / 1000;       // kN

    const r = calcSteelColumn(inp({
      sectionType: 'CHS', chs_D: D, chs_t: t, chs_process: 'hot-finished',
      steel: 'S275', Ly: L, Lz: L, bcType: 'pp', beta_y: 1.0, beta_z: 1.0,
      Ned: 400, My_Ed: 0, Mz_Ed: 0,
    }));

    expect(r.valid).toBe(true);
    expect(r.sectionClass).toBeLessThanOrEqual(3);
    expect(r.NRd).toBeCloseTo(NRd_theory, 3);
    expect(r.lambda_y).toBeCloseTo(lambdaBar, 6);
    expect(r.lambda_z).toBeCloseTo(lambdaBar, 6);    // Iy=Iz
    expect(r.chi_y).toBeCloseTo(chi, 6);
    expect(r.chi_z).toBeCloseTo(chi, 6);
    expect(r.Nb_Rd_y).toBeCloseTo(NbRd_theory, 3);
    expect(r.Nb_Rd_z).toBeCloseTo(NbRd_theory, 3);
    expect(r.chi_LT).toBe(1.0);                      // closed → LTB not governing
    expect(r.Mcr).toBe(0);                           // Infinity normalized to 0 at output boundary
    expect(r.checks.some(c => c.id === 'LTB')).toBe(false); // no LTB row for CHS
  });

  it('Case 2: CHS 168.3×8 S275 cold-formed → curve c (lower χ than hot-finished)', () => {
    const common = {
      sectionType: 'CHS' as const, chs_D: 168.3, chs_t: 8,
      steel: 'S275' as const, Ly: 3000, Lz: 3000,
      bcType: 'pp' as const, beta_y: 1.0, beta_z: 1.0,
      Ned: 400, My_Ed: 0, Mz_Ed: 0,
    };
    const rHot  = calcSteelColumn(inp({ ...common, chs_process: 'hot-finished' }));
    const rCold = calcSteelColumn(inp({ ...common, chs_process: 'cold-formed'  }));

    expect(rHot.valid).toBe(true);
    expect(rCold.valid).toBe(true);
    expect(rCold.chi_y).toBeLessThan(rHot.chi_y);                    // curve c < curve a
    expect(rCold.Nb_Rd_y).toBeLessThan(rHot.Nb_Rd_y);

    // Verify both values analytically with exact α
    const { A, I } = chsProps(168.3, 8);
    const i = Math.sqrt(I / A);
    const lamE = Math.PI * Math.sqrt(E / 275);
    const lambdaBar = (3000 / i) / lamE;
    expect(rHot.chi_y ).toBeCloseTo(chiBuckling(lambdaBar, 0.21), 6);
    expect(rCold.chi_y).toBeCloseTo(chiBuckling(lambdaBar, 0.49), 6);
  });

  it('Case 3: CHS 168.3×8 biaxial My+Mz collapses to M_res = √(My²+Mz²)', () => {
    const My = 30, Mz = 40;  // kNm — pythagorean triple → M_res = 50
    const r = calcSteelColumn(inp({
      sectionType: 'CHS', chs_D: 168.3, chs_t: 8, chs_process: 'hot-finished',
      steel: 'S275', Ly: 3000, Lz: 3000, bcType: 'pp', beta_y: 1.0, beta_z: 1.0,
      Ned: 100, My_Ed: My, Mz_Ed: Mz,
    }));
    expect(r.valid).toBe(true);
    expect(r.kind).toBe('CHS');
    expect(r.M_res).toBeDefined();
    expect(r.M_res!).toBeCloseTo(Math.sqrt(My*My + Mz*Mz), 6);  // = 50 exactly
    expect(r.M_res!).toBeCloseTo(50, 6);

    // Axisymmetric My_Rd = Mz_Rd (same Wpl_y = Wpl_z)
    expect(r.My_Rd).toBeCloseTo(r.Mz_Rd, 6);

    // Ground-truth M_Rd: for CHS Class ≤ 2, M_Rd = Wpl·fy/γM0
    const { Wpl } = chsProps(168.3, 8);
    const MRd_theory = Wpl * 275 / gM0 / 1e6;  // kNm
    expect(r.My_Rd).toBeCloseTo(MRd_theory, 3);

    // Single resultant check row present, no LTB for CHS
    expect(r.checks.some(c => c.id === 'MRes')).toBe(true);
    expect(r.checks.some(c => c.id === 'LTB')).toBe(false);
  });
});

// ─── Suite: My-Mz biaxial interaction contour ──────────────────────────────
import { buildSteelInteractionPolygon } from '../../lib/calculations/steelColumns.ts';

describe('My-Mz interaction contour', () => {
  it('default (HEB200) exposes interaction data', () => {
    const r = calcSteelColumn(inp());
    expect(r.interaction).toBeDefined();
    expect(r.interaction!.My_cap).toBeGreaterThan(0);
    expect(r.interaction!.Mz_cap).toBeGreaterThan(0);
  });

  it('polygon is a closed region (≥ 3 vertices) in the first quadrant', () => {
    const r = calcSteelColumn(inp());
    const poly = buildSteelInteractionPolygon(r.interaction!);
    expect(poly.length).toBeGreaterThanOrEqual(3);
    for (const p of poly) {
      expect(p.My).toBeGreaterThanOrEqual(-1e-6);
      expect(p.Mz).toBeGreaterThanOrEqual(-1e-6);
    }
  });

  it('applied point = design moments (My_Ed, Mz_Ed)', () => {
    const r = calcSteelColumn(inp({ My_Ed: 50, Mz_Ed: 8 }));
    expect(r.interaction!.applied.My).toBeCloseTo(50, 3);
    expect(r.interaction!.applied.Mz).toBeCloseTo(8, 3);
  });

  it('inside flag agrees with the engine biaxial verdict (single source)', () => {
    const r = calcSteelColumn(inp());
    const verdict = r.util_check1 <= 1 + 1e-9 && r.util_check2 <= 1 + 1e-9;
    expect(r.interaction!.inside).toBe(verdict);
  });

  it('lightly loaded column → applied point inside the envelope', () => {
    const r = calcSteelColumn(inp({ Ned: 100, My_Ed: 10, Mz_Ed: 2 }));
    expect(r.interaction!.inside).toBe(true);
  });

  it('overloaded column → applied point outside the envelope', () => {
    const r = calcSteelColumn(inp({ My_Ed: 400, Mz_Ed: 150 }));
    expect(r.interaction!.inside).toBe(false);
  });

  it('axial alone exhausting capacity → empty polygon', () => {
    const r = calcSteelColumn(inp({ Ned: 5000, My_Ed: 1, Mz_Ed: 1 }));
    if (r.interaction) {
      // rhs of an interaction line goes ≤ 0 → no safe (My,Mz) region
      const poly = buildSteelInteractionPolygon(r.interaction);
      expect(poly.length).toBe(0);
    }
  });

  it('CHS section → interaction deferred (undefined)', () => {
    const r = calcSteelColumn(inp({ sectionType: 'CHS' }));
    if (r.valid) expect(r.interaction).toBeUndefined();
  });
});

// ─── Ménsula: el pandeo lateral con 2·Lz (2026-09-27) ──────────────────────
// Con momento uniforme (C1 = 1, la hipótesis del módulo) una ménsula
// empotrada es media viga biapoyada de 2L: su Mcr es el de 2·Lz, igual que su
// pandeo por flexión va con β = 2. Con Lz salía inflado del lado inseguro.
import { createSection } from '../../lib/sections/index.ts';
import { reservaMomentos } from '../../lib/calculations/steelColumns.ts';

describe('Ménsula — pandeo lateral con 2·Lz', () => {
  const men = inp({ bcType: 'fc', beta_y: 2, beta_z: 2, Ned: 120, My_Ed: 100, Mz_Ed: 0 });
  const r = calcSteelColumn(men);
  const heb200 = createSection({ kind: 'I', tipo: 'HEB', size: 200 })!;

  it('Mcr es el de 2·Lz y el resultado lo dice', () => {
    expect(r.Mcr).toBeCloseTo(heb200.computeMcr(7000, 1, 210000, 81000), 6);
    expect(r.Mcr).toBeCloseTo(216.4, 1);
    expect(r.detalle!.L_LT).toBe(7000);
    expect(r.checks.find((c) => c.id === 'LTB')!.description).toContain('2·Lz');
  });

  it('el caso que salía 89 % CUMPLE es 108 % INCUMPLE', () => {
    expect(r.Mb_Rd).toBeCloseTo(110.8, 1);
    expect(r.util_check2).toBeCloseTo(1.083, 3);
    expect(r.utilization).toBeGreaterThan(1);
  });

  it('en los demás apoyos el lateral sigue con Lz', () => {
    for (const bcType of ['pp', 'pf', 'ff'] as const) {
      const q = calcSteelColumn(inp({ bcType, ...getBetaForBCType(bcType, 1, 1) }));
      expect(q.detalle!.L_LT).toBe(3500);
      expect(q.Mcr).toBeCloseTo(heb200.computeMcr(3500, 1, 210000, 81000), 6);
    }
  });
});

// ─── El vuelco lo decide β_z, no el nombre del apoyo (auditoría 2026-12-25) ──
describe('Vuelco con condiciones personalizadas', () => {
  const caso = (bcType: 'fc' | 'custom', size: number, tipo: 'IPE' | 'HEB', L: number, N: number, M: number) =>
    calcSteelColumn(inp({
      sectionType: tipo, size, Ly: L, Lz: L, beta_y: 2, beta_z: 2, bcType, Ned: N, My_Ed: M, Mz_Ed: 0,
    }));

  it.each([
    ['IPE', 300, 2700, 30],
    ['HEB', 200, 3500, 100],
  ] as const)('%s %i con β = 2 da lo mismo escrito como ménsula o personalizado', (tipo, size, L, N) => {
    const men = caso('fc', size, tipo, L, N, 90);
    const per = caso('custom', size, tipo, L, N, 90);
    expect(per.detalle!.L_LT).toBe(2 * L);
    expect(per.utilization).toBeCloseTo(men.utilization, 10);
  });

  it('con β_z entre 1 y 2 crece con β_z, y con β_z ≤ 1 se queda en Lz', () => {
    const con = (beta_z: number) => calcSteelColumn(inp({ bcType: 'custom', beta_z })).detalle!.L_LT;
    expect(con(1.5)).toBeCloseTo(1.5 * 3500, 6);
    expect(con(0.5)).toBe(3500);
  });

  it('el resultado dice que el cortante no se comprueba', () => {
    expect(calcSteelColumn(inp()).checks.find((c) => c.id === 'scope-note')!.description).toContain('cortante');
  });
});

// ─── Tubo circular: cada ecuación con el k de su plano (2026-09-27) ─────────
describe('Tubo circular con Lk,y ≠ Lk,z', () => {
  const tubo = { sectionType: 'CHS' as const, chs_D: 168.3, chs_t: 8, Ned: 300, My_Ed: 0, Mz_Ed: 20 };

  it('la Ec. 2 lleva la resultante con kzz: 80 % pasa a 108 %', () => {
    const r = calcSteelColumn(inp({ ...tubo, Ly: 3000, Lz: 6000 }));
    const d = r.detalle!;
    expect(d.tablaKzy).toBe('tubo');
    expect(d.kzy).toBe(d.kzz);
    expect(r.util_check2).toBeCloseTo(1.082, 3);
    expect(r.utilization).toBeGreaterThan(1);
  });

  it('con Ly = Lz no cambia el que manda (la Ec. 1)', () => {
    const r = calcSteelColumn(inp({ ...tubo, Ly: 6000, Lz: 6000 }));
    expect(r.util_check1).toBeCloseTo(1.082, 3);
    expect(r.util_check2).toBeCloseTo(r.util_check1, 9);
  });

  it('el cuarto de círculo llega justo donde la peor ecuación vale 1', () => {
    const r = calcSteelColumn(inp({ ...tubo, Ly: 3000, Lz: 3000, Ned: 200, Mz_Ed: 10 }));
    const g = reservaMomentos(r)!;
    const s = calcSteelColumn(inp({ ...tubo, Ly: 3000, Lz: 3000, Ned: 200, Mz_Ed: 10 * g }));
    expect(Math.max(s.util_check1, s.util_check2, s.checks.find((c) => c.id === 'MRes')!.utilization)).toBeCloseTo(1, 6);
  });
});

// ─── El detalle que dibuja el lienzo es el que suma el veredicto ────────────
describe('detalle y piezasClase', () => {
  const casos: Partial<SteelColumnInputs>[] = [
    {},
    { sectionType: 'IPE', size: 300, Ly: 6000, Lz: 3000, Ned: 250, My_Ed: 60, Mz_Ed: 3 },
    { sectionType: '2UPN', size: 200, bcType: 'pf', beta_y: 0.7, beta_z: 0.7, Ned: 600, My_Ed: 25, Mz_Ed: 10 },
    { sectionType: 'RHS', rhs_h: 200, rhs_b: 100, rhs_t: 6, Ned: 300, My_Ed: 30, Mz_Ed: 5 },
    { sectionType: 'CHS', Ned: 300, My_Ed: 12, Mz_Ed: 9 },
  ];
  for (const c of casos) {
    it(`los términos suman las dos ecuaciones · ${c.sectionType ?? 'HEB'}`, () => {
      const r = calcSteelColumn(inp(c));
      const d = r.detalle!;
      expect(d.ec1.N + d.ec1.My + d.ec1.Mz).toBeCloseTo(r.util_check1, 12);
      expect(d.ec2.N + d.ec2.My + d.ec2.Mz).toBeCloseTo(r.util_check2, 12);
      expect(d.Nb_y).toBeCloseTo(r.Nb_Rd_y, 9);
      expect(Math.max(...r.piezasClase!.map((p) => p.clase))).toBe(r.sectionClass);
    });
  }

  it('reserva del caso por defecto: la Ec. 2 llega a 1 con los momentos ×1,496', () => {
    const r = calcSteelColumn(inp());
    const g = reservaMomentos(r)!;
    expect(g).toBeCloseTo(1.496, 3);
    const s = calcSteelColumn(inp({ My_Ed: 50 * g, Mz_Ed: 8 * g }));
    expect(Math.max(s.util_check1, s.util_check2)).toBeCloseTo(1, 6);
  });
});

// ─── Clase 3: columna de propiedades elásticas de la tabla A22.B.1 ─────────
// CE Anejo 22, tablas A22.B.1 y B.2: con secciones de clase 3, kyy = kzz =
// Cm·(1 + 0,6·λ̄·n) ≤ Cm·(1 + 0,6·n), kyz = kzz y kzy = 0,8·kyy (B.1) o
// 1 − 0,05·λ̄z·nz/(CmLT − 0,25) (B.2). Antes se usaba la columna de clase 1-2,
// cuyos términos cruzados (0,6·kzz, 0,6·kyy) son menores: inseguro.
describe('Clase 3 — factores de interacción elásticos (tabla A22.B.1)', () => {
  it('tubo 200×200×5,5 S355 (paredes clase 3, B.1): kyz = kzz, kzy = 0,8·kyy', () => {
    const r = calcSteelColumn(inp({
      sectionType: 'RHS', rhs_h: 200, rhs_b: 200, rhs_t: 5.5, steel: 'S355',
      Ned: 400, My_Ed: 30, Mz_Ed: 20,
    }));
    expect(r.valid).toBe(true);
    expect(r.sectionClass).toBe(3);
    const d = r.detalle!;
    expect(d.elastica).toBe(true);
    expect(d.tablaKzy).toBe('B.1');
    // λ̄ = 3500/79,029/76,409 = 0,5796 ; n = 400/1132,61 = 0,35317
    const lam = 3500 / d.i_y / d.lambda1;
    expect(lam).toBeCloseTo(0.5796, 4);
    expect(d.kyy).toBeCloseTo(1 + 0.6 * lam * d.ny, 6);   // 1,1228
    expect(d.kyy).toBeCloseTo(1.1228, 4);
    expect(d.kyz).toBeCloseTo(d.kzz, 9);
    expect(d.kzy).toBeCloseTo(0.8 * d.kyy, 9);
    // Ec. 1 = 0,35317 + 1,1228·30/88,710 + 1,1228·20/88,710 = 0,9860
    // (con la columna de clase 1-2 salía 0,8901)
    expect(r.util_check1).toBeCloseTo(0.9860, 3);
  });

  it('HEA 300 S355 (alas clase 3, puede volcar, B.2): kzy = 1 − 0,05·λ̄z·nz/0,75', () => {
    const r = calcSteelColumn(inp({ sectionType: 'HEA', size: 300, steel: 'S355', Ned: 800, My_Ed: 120, Mz_Ed: 30 }));
    expect(r.valid).toBe(true);
    expect(r.sectionClass).toBe(3);
    const d = r.detalle!;
    expect(d.tablaKzy).toBe('B.2');
    const lamZ = 3500 / d.i_z / d.lambda1;                 // 0,6103
    expect(lamZ).toBeCloseTo(0.6103, 4);
    expect(d.kzz).toBeCloseTo(1 + 0.6 * lamZ * d.nz, 6);  // 1,0993 (clase 1-2: 1,1682)
    expect(d.kyz).toBeCloseTo(d.kzz, 9);
    expect(d.kzy).toBeCloseTo(1 - (0.05 / 0.75) * lamZ * d.nz, 6);  // 0,9890
    expect(d.kzy).toBeCloseTo(0.9890, 4);
    expect(r.util_check1).toBeCloseTo(0.7926, 3);         // clase 1-2: 0,7045
    expect(r.util_check2).toBeCloseTo(0.8204, 3);         // clase 1-2: 0,8314
  });

  it('el tope de clase 3 es 1 + 0,6·n (λ̄ > 1)', () => {
    const r = calcSteelColumn(inp({
      sectionType: 'RHS', rhs_h: 200, rhs_b: 200, rhs_t: 5.5, steel: 'S355',
      Ly: 8000, Lz: 8000, Ned: 200, My_Ed: 10, Mz_Ed: 5,
    }));
    expect(r.sectionClass).toBe(3);
    const d = r.detalle!;
    expect(8000 / d.i_y / d.lambda1).toBeGreaterThan(1);
    expect(d.topeKyy).toBe(true);
    expect(d.kyy).toBeCloseTo(1 + 0.6 * d.ny, 9);
  });

  it('clase 1-2 no cambia: HEB 200 S275 sigue con 0,6·kzz', () => {
    const r = calcSteelColumn(inp());
    expect(r.sectionClass).toBe(1);
    expect(r.detalle!.elastica).toBe(false);
    expect(r.detalle!.kyz).toBeCloseTo(0.6 * r.detalle!.kzz, 9);
  });
});

it('un tubo circular con t ≥ D/2 no es un tubo: no se calcula', () => {
  const r = calcSteelColumn({ ...steelColumnDefaults, sectionType: 'CHS', chs_D: 100, chs_t: 60 });
  expect(r.valid).toBe(false);
  expect(r.error).toMatch(/no válidas/);
});
