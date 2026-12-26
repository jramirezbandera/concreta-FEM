// Isolated footing test suite — sigma_adm input + distribution classification
// Run: bun test src/test/calc/isolatedFooting.test.ts

import { describe, expect, it } from 'vitest';
import { calcIsolatedFooting, migrarCortante, momentosCortante } from '../../lib/calculations/isolatedFooting.ts';
import { isolatedFootingDefaults } from '../../data/defaults.ts';
import { getBarArea } from '../../data/rebar.ts';

const base = { ...isolatedFootingDefaults };
// base: B=L=1.8, h=0.6, bc=hc=0.4, Df=0.8, cover=60
//       sigma_adm=200 kPa, loadsAreFactored=false, loadFactor=1.35
//       N=300, Mx=My=Hx=Hy=0, fck=25, fyk=500, phi_x=phi_y=16, s_x=s_y=200
//       gamma_soil=18 kN/m3, mu_friction=0.5

// ── 1. FTUX defaults — trapezoidal, all OK ──────────────────────────────────

describe('FTUX defaults', () => {
  it('result is valid', () => {
    expect(calcIsolatedFooting(base).valid).toBe(true);
  });

  it('no check fails', () => {
    const r = calcIsolatedFooting(base);
    for (const c of r.checks) {
      expect(c.status, `check ${c.id} should not fail`).not.toBe('fail');
    }
  });

  it('defaults classify as trapezoidal (no eccentricity)', () => {
    const r = calcIsolatedFooting(base);
    expect(r.distributionType).toBe('trapezoidal');
    expect(r.ex_sls).toBeCloseTo(0, 3);
    expect(r.ey_sls).toBeCloseTo(0, 3);
  });
});

// ── 2. Loads derivation — sin_mayorar mode ──────────────────────────────────

describe('Loads — sin_mayorar mode', () => {
  it('SLS = input, ELU = input · γ', () => {
    const r = calcIsolatedFooting({
      ...base, loadsAreFactored: false, loadFactor: 1.35,
      N: 200, Mx: 30, My: 40, Hx: 6, Hy: 8,
    });
    expect(r.N_sls).toBeCloseTo(200, 3);
    expect(r.Mx_sls).toBeCloseTo(30, 3);
    expect(r.N_elu).toBeCloseTo(200 * 1.35, 3);
    expect(r.My_elu).toBeCloseTo(40 * 1.35, 3);
    expect(r.Hx_elu).toBeCloseTo(6 * 1.35, 3);
    expect(r.Hy_elu).toBeCloseTo(8 * 1.35, 3);
    expect(r.H_sls).toBeCloseTo(10, 6);
    expect(r.H_elu).toBeCloseTo(10 * 1.35, 3);
  });

  it('custom γ propagates correctly', () => {
    const r = calcIsolatedFooting({
      ...base, loadsAreFactored: false, loadFactor: 1.5, N: 100,
    });
    expect(r.N_elu).toBeCloseTo(150, 3);
  });
});

// ── 3. Loads derivation — mayoradas mode ─────────────────────────────────────

describe('Loads — mayoradas mode', () => {
  it('ELU = input, SLS = input / γ', () => {
    const r = calcIsolatedFooting({
      ...base, loadsAreFactored: true, loadFactor: 1.35,
      N: 270, Mx: 27, My: 13.5, Hx: 6.75,
    });
    expect(r.N_elu).toBeCloseTo(270, 3);
    expect(r.Mx_elu).toBeCloseTo(27, 3);
    expect(r.N_sls).toBeCloseTo(270 / 1.35, 3);
    expect(r.My_sls).toBeCloseTo(13.5 / 1.35, 3);
  });

  it('round-trip: factored=true with x → unfactored=false with x/γ produces same SLS', () => {
    const r1 = calcIsolatedFooting({ ...base, loadsAreFactored: true,  N: 405 });
    const r2 = calcIsolatedFooting({ ...base, loadsAreFactored: false, N: 300 });
    expect(r1.N_sls).toBeCloseTo(r2.N_sls, 3);
  });
});

// ── 4. Distribution classification ───────────────────────────────────────────

describe('Distribution classification', () => {
  it('small eccentricity → trapezoidal (ex < B/6)', () => {
    // B/6 = 0.3 m. ex = My/Ntot < 0.3 → trapezoidal
    const r = calcIsolatedFooting({ ...base, My: 50 });
    expect(r.distributionType).toBe('trapezoidal');
  });

  it('one eccentricity beyond core → bitriangular_uniaxial', () => {
    // ex must exceed B/6 only — push My way beyond core (~0.3 m → My ~ 110 kNm at N≈360)
    const r = calcIsolatedFooting({ ...base, My: 150 });
    expect(r.distributionType).toBe('bitriangular_uniaxial');
    expect(r.ex_over_B6).toBeGreaterThan(1);
  });

  it('both eccentricities beyond core → bitriangular_biaxial', () => {
    const r = calcIsolatedFooting({ ...base, My: 150, Mx: 150 });
    expect(r.distributionType).toBe('bitriangular_biaxial');
    expect(r.ex_over_B6).toBeGreaterThan(1);
    expect(r.ey_over_L6).toBeGreaterThan(1);
  });

  it('extreme eccentricity (ex ≥ B/2) → overturning_fail', () => {
    // Ntot ≈ 361 kN, B/2 = 0.9 m → My ≥ 325 kNm
    const r = calcIsolatedFooting({ ...base, My: 400 });
    expect(r.distributionType).toBe('overturning_fail');
    expect(r.sigma_max).toBe(Infinity);
  });

  it('núcleo rómbico: ex=B/8, ey=L/8 → contacto parcial biaxial (fix auditoría #10)', () => {
    // ex/B + ey/L = 0.25 > 1/6: σmin lineal = σc·(1−0.75−0.75) < 0 → hay
    // despegue real aunque ex ≤ B/6 y ey ≤ L/6 por separado. La condición
    // rectangular clasificaba trapezoidal y el clamp σmin=0 ocultaba el
    // despegue con σmax subestimada (lineal 277.7 < real 284.0 kPa aquí,
    // y la diferencia crece al alejarse del rombo).
    const r = calcIsolatedFooting({ ...base, Mx: 81, My: 81 });
    expect(r.distributionType).toBe('bitriangular_biaxial');
    expect(r.loaded_area_fraction).toBeLessThan(1);
    const Ntot = r.N_sls + r.W_footing + r.W_soil;
    const sigma_c = Ntot / (1.8 * 1.8);
    const lineal = sigma_c * (1 + 6 * r.ex_sls / 1.8 + 6 * r.ey_sls / 1.8);
    expect(r.sigma_max).toBeGreaterThan(lineal);
  });

  it('dentro del rombo (ex/B + ey/L ≤ 1/6) sigue trapezoidal con σmin ≥ 0 real', () => {
    const r = calcIsolatedFooting({ ...base, Mx: 25, My: 25 });
    expect(r.distributionType).toBe('trapezoidal');
    expect(r.ex_sls / 1.8 + r.ey_sls / 1.8).toBeLessThanOrEqual(1 / 6);
    expect(r.sigma_min).toBeGreaterThanOrEqual(0);
  });
});

// ── 5. Stress closed-forms ───────────────────────────────────────────────────

describe('Stress — closed-form values', () => {
  it('trapezoidal: σmax = N/A · (1 + 6e/B) at uniaxial small ecc', () => {
    // B = L = 1.8 → A = 3.24 m². N_sls is augmented by W_footing+W_soil.
    // W_footing = 25·1.8·1.8·0.6 = 48.6 kN; W_soil = 18·(0.8-0.6)·(3.24-0.16) = 11.088
    // Ntot = 300 + 48.6 + 11.088 = 359.688 kN; ex = 30/Ntot = 0.0834 m (< B/6=0.3)
    // σ_c = 110.95 kPa; σmax = σ_c·(1 + 6·0.0834/1.8) = 110.95·(1 + 0.278) = 141.8 kPa
    const r = calcIsolatedFooting({ ...base, My: 30 });
    expect(r.distributionType).toBe('trapezoidal');
    const Ntot = r.N_sls + r.W_footing + r.W_soil;
    const sigma_c = Ntot / (1.8 * 1.8);
    const expected = sigma_c * (1 + 6 * r.ex_sls / 1.8);
    expect(r.sigma_max).toBeCloseTo(expected, 1);
  });

  it('bitri uniaxial: σmax matches Meyerhof closed form 2N/(3·L·(B/2−ex))', () => {
    const r = calcIsolatedFooting({ ...base, My: 150 });
    expect(r.distributionType).toBe('bitriangular_uniaxial');
    const Ntot = r.N_sls + r.W_footing + r.W_soil;
    const expected = (2 * Ntot) / (3 * 1.8 * (1.8 / 2 - r.ex_sls));
    expect(r.sigma_max).toBeCloseTo(expected, 1);
    expect(r.sigma_min).toBe(0);
    expect(r.loaded_area_fraction).toBeLessThan(1);
  });
});

// ── 6. Stability ─────────────────────────────────────────────────────────────

describe('Stability', () => {
  it('no overturn check when M = 0 (no destabilizing moment)', () => {
    const r = calcIsolatedFooting(base);
    expect(r.checks.find((c) => c.id === 'overturn-x')).toBeUndefined();
    expect(r.checks.find((c) => c.id === 'overturn-y')).toBeUndefined();
  });

  it('vuelco EQU: M_stab incluye N, características y FS ≥ 2.0 (fix auditoría #29)', () => {
    // CTE DB-SE-C Tabla 2.1 (EQU): γ_dst=1.8 / γ_stb=0.9 sobre CARACTERÍSTICAS
    // → FS equivalente 2.0. El axil N es la principal acción estabilizadora.
    // Pre-fix: M_stab = (W_f+W_s)·B/2 = 53.7 kNm sin N, M_dest con γ_ELU=1.35
    // y además FS ≥ 1.5 (γ acumulado ≈ 2.0 con N a factor 0): My=30 kNm con
    // la resultante DENTRO del núcleo central marcaba fallo de vuelco.
    const r = calcIsolatedFooting({ ...base, My: 100 });
    // M_stab_x = (N_k + W_f + W_s)·B/2 = (300+48.6+11.088)·0.9 = 323.7 kNm
    expect(r.M_stab_x).toBeCloseTo((r.N_sls + r.W_footing + r.W_soil) * 0.9, 2);
    // M_dest_x = |My_k| = 100 kNm (características, no ELU)
    expect(r.M_dest_x).toBeCloseTo(100, 2);
    expect(r.FS_overturn_x).toBeCloseTo(323.7 / 100, 2);
    const ov = r.checks.find((c) => c.id === 'overturn-x')!;
    expect(ov.status).toBe('ok');   // FS = 3.24 ≥ 2.0
  });

  it('vuelco EQU: My moderado con N ya no marca falso fallo (fix auditoría #29)', () => {
    // Pre-fix My=40 → M_dest_elu=54 > M_stab=53.7·1/1.5: FAIL pese a
    // ex = 0.111 m ≪ B/6 = 0.3 (zapata físicamente estable).
    const r = calcIsolatedFooting({ ...base, My: 40 });
    const ov = r.checks.find((c) => c.id === 'overturn-x')!;
    expect(r.ex_sls).toBeLessThan(1.8 / 6);
    expect(ov.status).toBe('ok');
  });

  it('deslizamiento con acciones características: FS = μ·(N + W) / H (DB SE-C tabla 2.1)', () => {
    // γR = 1,5 con γF = 1: μ·(300 + 48,6 + 11,088)/20 = 0,5·359,688/20 = 8,992.
    // Antes se usaban N y H de cálculo con el peso sin mayorar (8,605).
    // H es la resultante de Hx = 12 y Hy = 16: √(144 + 256) = 20.
    const r = calcIsolatedFooting({ ...base, Hx: 12, Hy: 16 });
    expect(r.H_sls).toBeCloseTo(20, 9);
    expect(r.FS_sliding).toBeCloseTo((0.5 * 359.688) / 20, 3);
    const c = r.checks.find((ch) => ch.id === 'sliding')!;
    expect(c.article).toBe('CTE DB-SE-C 4.2.2.1.2 (tabla 2.1)');
    // Mayoradas o sin mayorar, el mismo FS: es un cociente de características.
    const rM = calcIsolatedFooting({ ...base, loadsAreFactored: true, N: 405, Hx: 12 * 1.35, Hy: 16 * 1.35 });
    expect(rM.FS_sliding).toBeCloseTo(r.FS_sliding, 6);
  });
});

// ── 7. Rigid / flexible classification (CE Anejo 19 §6.5) ─────────────────────────

describe('Rigid / flexible classification', () => {
  it('defaults classify as rigid (v_max = 0.7, h = 0.6 → v/h = 1.17 ≤ 2)', () => {
    const r = calcIsolatedFooting(base);
    expect(r.isRigid).toBe(true);
    expect(r.v_max).toBeCloseTo(0.7, 3);
  });

  it('thin wide footing classifies as flexible (v/h > 2)', () => {
    const r = calcIsolatedFooting({ ...base, B: 3.0, L: 3.0, h: 0.4, bc: 0.3, hc: 0.3, cover: 50, Df: 0.6 });
    expect(r.isRigid).toBe(false);
    expect(r.v_max).toBeGreaterThan(2 * 0.4);
  });
});

// ── 7a. Punzonamiento y anclaje (fixes auditoría #30 y #31) ─────────────────

describe('Punzonamiento EC2 §6.4 (fix auditoría #30)', () => {
  const flex = { ...base, B: 3.0, L: 3.0, h: 0.4, bc: 0.3, hc: 0.3, cover: 50, Df: 0.6 };

  it('β > 1 con momentos: vEd crece (antes β=1.0 fijo)', () => {
    const r0 = calcIsolatedFooting(flex);
    const rM = calcIsolatedFooting({ ...flex, My: 60 });
    expect(rM.vEd_punch).toBeGreaterThan(r0.vEd_punch);
  });

  it('perímetro crítico DENTRO de 2d, con vRd·2d/a (CE Anejo 19 §6.4.4(2)) — oráculo manual', () => {
    // d = 334 mm, σEd = 405/9 = 45 kPa, vRd,c = 0,417 MPa (vmin).
    // A la distancia a: u = 1,2 + 2πa, A = 0,09 + 1,2a + πa²,
    //   vEd = (405 − 45·A)/(u·d),  vRd = 0,417·2d/a.
    // A 2d (a = 0,668): A = 2,294 → vEd = 0,167, vRd = 0,417 → 40,1 %.
    // El máximo de vEd/vRd cae en a = 0,492 m = 1,47·d:
    //   A = 1,442 → vEd = 340,1/(4,293·0,334) = 0,237, vRd = 0,566 → 41,9 %.
    const r = calcIsolatedFooting(flex);
    expect(r.a_punch / r.d_avg).toBeCloseTo(1.47, 1);
    expect(r.u_punch).toBeCloseTo(1200 + 2 * Math.PI * r.a_punch, 6);
    expect(r.vEd_punch).toBeCloseTo(0.237, 2);
    expect(r.vRd_punch).toBeCloseTo(r.vRdc_punch * (2 * r.d_avg) / r.a_punch, 9);
    expect(r.vRd_punch).toBeCloseTo(0.566, 2);
    const c = r.checks.find((ch) => ch.id === 'punzonamiento')!;
    expect(c.utilization).toBeCloseTo(0.419, 2);
    expect(c.utilization!).toBeGreaterThan(0.167 / r.vRdc_punch);
    expect(c.article).toBe('CE Anejo 19 §6.4.4(2)');
    expect(c.description).toContain('perímetro crítico a 1,4');
    // El de 2d se conserva como referencia.
    expect(r.u1).toBeCloseTo(1200 + 4 * Math.PI * r.d_avg, 6);
  });

  it('zapata más cargada: el crítico queda claramente por encima del de 2d', () => {
    // 2,4 × 1,8 × 0,45, pilar 40×30, N = 450 kN: 21,6 % a 2d frente a ≈ 41 % en a ≈ 0,95·d.
    const r = calcIsolatedFooting({ ...base, B: 2.4, L: 1.8, h: 0.45, bc: 0.4, hc: 0.3, Df: 1, N: 450 });
    const c = r.checks.find((ch) => ch.id === 'punzonamiento')!;
    expect(r.a_punch / r.d_avg).toBeGreaterThan(0.8);
    expect(r.a_punch / r.d_avg).toBeLessThan(1.1);
    expect(c.utilization).toBeCloseTo(0.41, 1);
  });

  it('el perímetro no se sale de la zapata: a ≤ el menor vuelo libre', () => {
    // Zapata estrecha en y: vuelo y = (1,2 − 0,3)/2 = 0,45 m < 2d.
    const r = calcIsolatedFooting({ ...flex, L: 1.2 });
    expect(r.a_punch).toBeLessThanOrEqual(450 + 1e-6);
  });

  it('con momento, (6.51): el término del momento no se reduce con el terreno, y β cruza ejes (6.43)', () => {
    // Pilar 30 × 60 con My: la excentricidad va según x y se divide por la
    // dimensión del perímetro según y, hc + 2a. Con contacto pleno la ley lineal
    // descuenta, en un contorno centrado, la presión media N/A.
    const inp = { ...flex, hc: 0.6, My: 60 };
    const r = calcIsolatedFooting(inp);
    const a = r.a_punch / 1000, d = r.d_avg / 1000;
    const beta = 1 + 1.8 * ((r.My_elu / r.N_elu) / (0.6 + 2 * a));
    const A = 0.3 * 0.6 + 2 * 0.9 * a + Math.PI * a * a;
    const vEd = (r.N_elu - (r.N_elu / 9) * A + (beta - 1) * r.N_elu) / ((1.8 + 2 * Math.PI * a) * d) / 1000;
    expect(r.vEd_punch).toBeCloseTo(vEd, 6);
  });

  it('ΔVEd integra la ley lineal dentro del contorno, también con despegue', () => {
    // My grande: la resultante sale del núcleo y la ley es un triángulo que
    // empieza en x = B/2 − 3·(B/2 − e), con el peso propio dentro y descontado.
    const r = calcIsolatedFooting({ ...flex, My: 290 });
    const W = r.W_footing + r.W_soil, V = r.R_elu + W, e = r.My_elu / V;
    expect(e).toBeGreaterThan(3 / 6);
    const lc = 3 * (1.5 - e), sMax = (2 * V) / (3 * lc);
    const sigma = (x: number) => Math.max(0, sMax * (1 - (1.5 - x) / lc)) - W / 9;
    const a = r.a_punch / 1000, d = r.d_avg / 1000;
    const n = 200_000, xb = 0.15 + a;
    let dentro = 0;
    for (let i = 0; i < n; i++) {
      const x = -xb + ((i + 0.5) * 2 * xb) / n;
      const f = Math.max(Math.abs(x) - 0.15, 0);
      dentro += sigma(x) * (0.3 + 2 * Math.sqrt(Math.max(a * a - f * f, 0)));
    }
    dentro *= (2 * xb) / n;
    const beta = 1 + 1.8 * ((r.My_elu / r.N_elu) / (0.3 + 2 * a));
    const vEd = (r.R_elu - dentro + (beta - 1) * r.R_elu) / ((1.2 + 2 * Math.PI * a) * d) / 1000;
    expect(r.vEd_punch).toBeCloseTo(vEd, 4);
  });

  it('también se comprueba en zapata rígida (el CE no la exime)', () => {
    const r = calcIsolatedFooting(base);
    expect(r.isRigid).toBe(true);
    const c = r.checks.find((ch) => ch.id === 'punzonamiento')!;
    expect(c.neutral).toBeFalsy();
    expect(c.status).toBe('ok');
    expect(r.checks.find((ch) => ch.id === 'punzonamiento-max')!.neutral).toBeFalsy();
  });

  it('vRd,max en u0 = 0,4·ν·fcd (CE Anejo 19 (6.53)) — oráculo manual', () => {
    // ν = 0,6·(1 − 25/250) = 0,54 → vRd,max = 0,4·0,54·16,7 = 3,61 N/mm²
    // (0,5 no es el valor del CE). vEd,u0 = 405000/(1200·334) = 1,01 N/mm².
    const r = calcIsolatedFooting(flex);
    const c = r.checks.find((ch) => ch.id === 'punzonamiento-max')!;
    expect(c.limitNum).toBeCloseTo(3.607, 2);
    expect(c.valueNum).toBeCloseTo(1.01, 2);
    expect(c.status).toBe('ok');
    expect(c.article).toBe('CE Anejo 19 §6.4.5(3)');
  });
});

describe('Anclaje de la armadura (fix auditoría #31)', () => {
  it('zapata rígida: lbd escalado por As,req/As,prov vs vuelo disponible — oracle', () => {
    // φ16 C25 B500S: fbd = 2.25·0.7·2.56/1.5 = 2.69 → lb(fyd) = 647 mm
    // Manda el mínimo del CE (9.1) sobre 1000 × 600: 125 000·2,56/434,78
    // = 736 mm²/m; Ø16/200 = 1005 → σsd/fyd = 0,732 → lbd = 474 mm (con el
    // 0,26·fctm/fyk·b·d del Eurocódigo eran 708 mm²/m y 456 mm).
    // Disponible = 700 − 60 = 640.
    const r = calcIsolatedFooting(base);
    const c = r.checks.find((ch) => ch.id === 'anclaje-x')!;
    expect(r.As_min_x).toBeCloseTo(736.0, 0);
    expect(c.value).toContain('474');
    expect(c.limit).toContain('640');
    expect(c.status).toBe('ok');
  });

  it('vuelo corto: recta no cabe → warn "detallar con patilla"; ni patilla → fail', () => {
    // B=1.2 → vuelo = 400, disponible = 340 < lbd≈456·(escala): forzar carga
    // alta para σsd≈fyd. Con patilla (0.7·lbd) puede caber → warn.
    const r = calcIsolatedFooting({ ...base, B: 1.2, L: 1.2, N: 600 });
    const c = r.checks.find((ch) => ch.id === 'anclaje-x')!;
    expect(['warn', 'fail']).toContain(c.status);
  });
});

// ── 7b. Shear oracle (fix auditoría #2: VRd = vRdc·d, no vRdc·1000) ─────────

describe('Shear VRd oracle — CE Anejo 19 §6.2', () => {
  it('flexible B=L=3, h=0.4: VRd_x = vRdc·d_x ≈ 140.8 kN/m (oracle manual)', () => {
    // Hand-calc:
    //   N_elu = 300·1.35 = 405 kN; ex=ey=0 → σ_Ed = 405/(3·3) = 45 kPa
    //   d_x = 400 − 50 − 16/2 = 342 mm
    //   ell_x = (3000−300)/2 − 342 = 1008 mm → VEd_x = 45·1.008 = 45.36 kN/m
    //   As_prov = (201.06/200)·1000 = 1005.3 mm²/m → ρl = 0.00294
    //   k = 1 + √(200/342) = 1.765
    //   vRdc = max(0.12·1.765·(100·0.00294·25)^⅓, 0.035·1.765^1.5·√25)
    //        = max(0.412, 0.410) = 0.412 N/mm²
    //   VRd_x = 0.412·342 = 140.8 kN/m → util = 45.36/140.8 = 0.322
    // Pre-fix, VRd = vRdc·1000 = 412 kN/m (×2.9 sobreestimado, como si d=1000).
    const r = calcIsolatedFooting({ ...base, B: 3.0, L: 3.0, h: 0.4, bc: 0.3, hc: 0.3, cover: 50, Df: 0.6 });
    const cx = r.checks.find((c) => c.id === 'cortante-x')!;
    expect(cx.valueNum).toBeCloseTo(45.36, 2);
    expect(cx.limitNum).toBeCloseTo(140.8, 0);
    expect(cx.utilization).toBeCloseTo(0.322, 2);
  });
});

// ── 8. Validation — invalid inputs ──────────────────────────────────────────

describe('Validation', () => {
  it('h > Df → invalid', () => {
    const r = calcIsolatedFooting({ ...base, h: 1.0, Df: 0.5 });
    expect(r.valid).toBe(false);
    expect(r.error).toMatch(/canto/i);
  });

  it('sigma_adm ≤ 0 → invalid', () => {
    const r = calcIsolatedFooting({ ...base, sigma_adm: 0 });
    expect(r.valid).toBe(false);
    expect(r.error).toMatch(/σadm/i);
  });
});

// ── Reglas constructivas: cumplen o no (criterio del usuario, 2026-09-26) ────
// «c/300 sí debería cumplir, es el caso límite» y «es constructivo, no es por
// agotamiento de la sección»: ni INCUMPLE en el límite ni ADVERTENCIA al 95 %.
describe('reglas constructivas — cumple o no', () => {
  const fila = (over: Partial<typeof base>, id: string) =>
    calcIsolatedFooting({ ...base, ...over }).checks.find((ch) => ch.id === id)!;

  it('separación: c/300 cumple (el límite), c/290 no avisa, c/301 no cumple', () => {
    expect(fila({ s_x: 300 }, 'separacion-x').status).toBe('ok');
    expect(fila({ s_x: 290 }, 'separacion-x').status).toBe('ok');
    expect(fila({ s_x: 301 }, 'separacion-x').status).toBe('fail');
    expect(fila({ s_y: 300 }, 'separacion-y').status).toBe('ok');
  });

  it('cuantía mínima: As = As,min cumple, al 97 % de utilización no avisa, 1 % por debajo no cumple', () => {
    const AsMin = calcIsolatedFooting(base).As_min_x;
    const sLim = (getBarArea(16) * 1000) / AsMin;    // Ø16 → As = A/s·1000
    const lim = fila({ s_x: sLim }, 'cuantia-min-x');
    expect(lim.utilization).toBeCloseTo(1, 9);
    expect(lim.status).toBe('ok');
    expect(fila({ s_x: 0.97 * sLim }, 'cuantia-min-x').status).toBe('ok');
    expect(fila({ s_x: 1.01 * sLim }, 'cuantia-min-x').status).toBe('fail');
  });
});

// ── Auditoría 2026-11-05 ─────────────────────────────────────────────────────

describe('Presión sobre el área equivalente (CTE DB-SE-C 4.3.1.3)', () => {
  // W = 25·1,8·1,8·0,6 + 18·0,2·(3,24 − 0,16) = 48,6 + 11,088 → V = 359,688 kN.
  const V = 359.688;

  it('sin excentricidad, qb = V/(B·L) = σ uniforme', () => {
    const r = calcIsolatedFooting(base);
    expect(r.qb).toBeCloseTo(V / 3.24, 3);
    expect(r.B_eq).toBe(1.8);
    expect(r.L_eq).toBe(1.8);
  });

  it('biaxial: B* = B − 2·eB, L* = L − 2·eL, qb = V/(B*·L*)', () => {
    // eB = 90/V = 0,2502, eL = 60/V = 0,1668 → B* = 1,2996, L* = 1,4664 → 188,7 kPa.
    // La ley lineal da σmax ≈ 268 kPa, que ya no es el veredicto.
    const r = calcIsolatedFooting({ ...base, My: 90, Mx: 60 });
    expect(r.B_eq).toBeCloseTo(1.8 - 2 * 90 / V, 6);
    expect(r.L_eq).toBeCloseTo(1.8 - 2 * 60 / V, 6);
    expect(r.qb).toBeCloseTo(188.7, 0);
    expect(r.sigma_max).toBeGreaterThan(260);
    const c = r.checks.find((ch) => ch.id === 'bearing')!;
    expect(c.valueNum).toBeCloseTo(r.qb, 6);
    expect(c.status).not.toBe('fail');
    expect(c.article).toBe('CTE DB-SE-C 4.3.1.3 y 4.2.2.1.1');
  });

  it('con e < lado/20 vale la sección real (punto 5)', () => {
    // e = 30/V = 0,083 m < 1,8/20 = 0,09 m.
    const r = calcIsolatedFooting({ ...base, My: 30 });
    expect(r.B_eq).toBe(1.8);
    expect(r.qb).toBeCloseTo(V / 3.24, 3);
    // e = 36/V = 0,100 m ≥ 0,09 m: ya se reduce.
    expect(calcIsolatedFooting({ ...base, My: 36 }).B_eq).toBeCloseTo(1.8 - 72 / V, 6);
  });

  it('e > B/3: aviso de precauciones especiales (UNE-EN 1997-1 §6.5.4), no incumplimiento por sí mismo', () => {
    // e = 230/V = 0,639 m > 0,6 m.
    const r = calcIsolatedFooting({ ...base, My: 230 });
    const c = r.checks.find((ch) => ch.id === 'excentricidad-x')!;
    expect(c.status).toBe('warn');
    expect(c.article).toBe('UNE-EN 1997-1 §6.5.4');
    expect(r.checks.find((ch) => ch.id === 'excentricidad-y')).toBeUndefined();
    expect(calcIsolatedFooting({ ...base, My: 200 }).checks.find((ch) => ch.id === 'excentricidad-x')).toBeUndefined();
  });

  it('la resultante fuera de la zapata: qb infinito y no cumple', () => {
    const r = calcIsolatedFooting({ ...base, My: 2000 });
    expect(r.qb).toBe(Infinity);
    expect(r.checks.find((ch) => ch.id === 'bearing')!.status).toBe('fail');
  });
});

describe('Hx·h y Hy·h en la base de la zapata', () => {
  const V = 359.688;

  it('Hx añade Hx·h a My, y no toca Mx', () => {
    // 60·0,6 = 36 kNm → e = 0,1001 m ≥ B/20 → B* = 1,6 m → qb = V/(1,6·1,8) = 124,9 kPa.
    const r = calcIsolatedFooting({ ...base, Hx: 60 });
    expect(r.ex_sls).toBeCloseTo(36 / V, 6);
    expect(r.eyR_sls).toBe(0);
    expect(r.qb).toBeCloseTo(V / ((1.8 - 72 / V) * 1.8), 3);
    expect(r.sigma_max).toBeGreaterThan(calcIsolatedFooting(base).sigma_max);
  });

  it('Hx y Hy a la vez: los dos momentos, biaxial', () => {
    const r = calcIsolatedFooting({ ...base, Hx: 60, Hy: 60 });
    expect(r.ex_sls).toBeCloseTo(36 / V, 6);
    expect(r.ey_sls).toBeCloseTo(36 / V, 6);
    const e = 36 / V;
    expect(r.qb).toBeCloseTo(V / ((1.8 - 2 * e) * (1.8 - 2 * e)), 3);
    // Más que con un solo cortante de la misma resultante en una dirección
    // (lo que hacía el H único de antes): 60·√2 = 84,85 kN en x.
    expect(r.qb).toBeGreaterThan(calcIsolatedFooting({ ...base, Hx: 60 * Math.SQRT2 }).qb);
  });

  it('se suma a cada momento con su mismo signo; el signo del cortante no cuenta', () => {
    const r = calcIsolatedFooting({ ...base, My: -50, Hx: 20 });
    expect(r.exR_sls).toBeCloseTo(-(50 + 12) / V, 6);
    const r2 = calcIsolatedFooting({ ...base, My: 20, Mx: -80, Hx: -20, Hy: 20 });
    expect(r2.eyR_sls).toBeCloseTo(-(80 + 12) / V, 6);
    expect(r2.exR_sls).toBeCloseTo((20 + 12) / V, 6);
    expect(r2.Hx_sls).toBe(20);
  });

  it('en la dirección de una viga centradora el momento del cortante es de la viga', () => {
    const r = calcIsolatedFooting({ ...base, tipo: 'medianera', vigaX: true, luzX: 5, Hx: 30, Hy: 30 });
    expect(r.exR_sls).toBe(0);
    expect(r.eyR_sls).toBeCloseTo(30 * 0.6 / (r.R_sls + r.W_footing + r.W_soil), 9);
    expect(momentosCortante(r)).toBe('el momento Hy·h');
    expect(momentosCortante(calcIsolatedFooting(base))).toBe('');
  });

  it('con viga centradora, Hx·h entra en el equilibrio de la viga en el sentido que más la carga', () => {
    const med = { ...base, tipo: 'medianera' as const, vigaX: true, luzX: 5 };
    // Sin momento de pilar: Hx·h resta de My, que sube R y la descarga ΔN.
    // Es lo mismo que un My = −Hx·h sin cortante (ELU: los dos por γ).
    const r = calcIsolatedFooting({ ...med, Hx: 30 });
    const eq = calcIsolatedFooting({ ...med, My: -30 * 0.6 });
    expect(r.R_sls).toBeCloseTo(eq.R_sls, 9);
    expect(r.vigaX!.Md).toBeCloseTo(eq.vigaX!.Md, 9);
    expect(r.vigaX!.Md).toBeGreaterThan(calcIsolatedFooting(med).vigaX!.Md);
    // El terreno no ve el momento: va a la viga.
    expect(r.exR_sls).toBe(0);
    // Con un momento de pilar mayor que R·e la viga empuja (ΔN < 0) y lo que
    // la carga es el sentido contrario: +Hx·h.
    const rInv = calcIsolatedFooting({ ...med, My: 400, Hx: 30 });
    const eqInv = calcIsolatedFooting({ ...med, My: 400 + 30 * 0.6 });
    expect(rInv.vigaX!.traccion).toBe('inferior');
    expect(rInv.vigaX!.Vd).toBeCloseTo(eqInv.vigaX!.Vd, 9);
    expect(rInv.vigaX!.Vd).toBeGreaterThan(calcIsolatedFooting({ ...med, My: 400 }).vigaX!.Vd);
  });

  it('con viga centradora, deslizamiento y vuelco toman la R del sentido de Hx que la baja', () => {
    // El sentido del cortante no se pide. Con viga en x, Hx·h entra en su
    // equilibrio: −Hx·h sube R (es el que manda en la presión y en la viga) y
    // +Hx·h la baja. La resistencia al deslizamiento μ·(R + W) y el momento
    // estabilizador del vuelco en y, R·L/2 + W·L/2, tienen que tomar la menor:
    // la de un My = +Hx·h sin cortante.
    const med = { ...base, tipo: 'medianera' as const, vigaX: true, luzX: 5 };
    const r = calcIsolatedFooting({ ...med, Hx: 30, Hy: 10 });
    const Rmin = calcIsolatedFooting({ ...med, My: 30 * 0.6 }).R_sls;
    const Rmax = calcIsolatedFooting({ ...med, My: -30 * 0.6 }).R_sls;
    expect(Rmin).toBeLessThan(Rmax);
    // La presión sigue con la mayor.
    expect(r.R_sls).toBeCloseTo(Rmax, 9);
    const W = r.W_footing + r.W_soil;
    expect(r.FS_sliding).toBeCloseTo((0.5 * (Rmin + W)) / Math.hypot(30, 10), 9);
    expect(r.M_stab_y).toBeCloseTo((Rmin + W) * 0.9, 9);
    expect(r.M_dest_y).toBeCloseTo(10 * 0.6, 9);
  });

  it('con viga centradora, si un sentido del cortante levanta la zapata no hay equilibrio', () => {
    // N = 10 kN y Hx·h = 0,6·200 = 120 kNm: con +Hx·h la R saldría negativa.
    const r = calcIsolatedFooting({ ...base, tipo: 'medianera', vigaX: true, luzX: 5, N: 10, Hx: 200 });
    expect(r.error).toMatch(/no equilibran/);
    // En el sentido contrario sí hay R > 0: antes se calculaba con ella.
    expect(calcIsolatedFooting({ ...base, tipo: 'medianera', vigaX: true, luzX: 5, N: 10, My: -120 }).error).toBeUndefined();
  });

  it('vuelco: cada dirección con su cortante', () => {
    // Sin momentos, el desestabilizador es sólo H·h de esa dirección.
    const r = calcIsolatedFooting({ ...base, Hx: 50, Hy: 10 });
    expect(r.M_dest_x).toBeCloseTo(50 * 0.6, 9);
    expect(r.M_dest_y).toBeCloseTo(10 * 0.6, 9);
    expect(r.FS_overturn_y).toBeGreaterThan(r.FS_overturn_x);
  });
});

describe('Cortante de las obras de antes (H único)', () => {
  it('H se lee como Hx, y Hy = 0', () => {
    const viejo = { ...base, H: 30 } as typeof base & { H: number };
    expect(migrarCortante(viejo)).toEqual({ ...base, Hx: 30, Hy: 0 });
    const r = calcIsolatedFooting(viejo);
    expect(r.Hx_sls).toBe(30);
    expect(r.Hy_sls).toBe(0);
    expect(r.FS_sliding).toBeCloseTo(calcIsolatedFooting({ ...base, Hx: 30 }).FS_sliding, 9);
  });

  it('si ya hay Hx o Hy, H no cuenta; sin Hx ni Hy en el objeto, valen 0', () => {
    expect(migrarCortante({ ...base, Hy: 5, H: 30 } as typeof base & { H: number })).toEqual({ ...base, Hy: 5 });
    const { Hx: _x, Hy: _y, ...sinH } = base;
    void _x; void _y;
    expect(migrarCortante(sinH as Partial<typeof base>)).toMatchObject({ Hx: 0, Hy: 0 });
    expect(calcIsolatedFooting(sinH as typeof base).valid).toBe(true);
  });
});

describe('Reglas de armado del CE', () => {
  it('diámetro mínimo Ø12 en la armadura principal (CE Anejo 19 §9.8.2.1(1))', () => {
    const ok = calcIsolatedFooting(base).checks.find((c) => c.id === 'diametro-min')!;
    expect(ok.status).toBe('ok');
    const c12 = calcIsolatedFooting({ ...base, phi_y: 12, s_y: 100 }).checks.find((c) => c.id === 'diametro-min')!;
    expect(c12.status).toBe('ok');
    const r10 = calcIsolatedFooting({ ...base, phi_y: 10, s_y: 75 });
    const c10 = r10.checks.find((c) => c.id === 'diametro-min')!;
    expect(c10.status).toBe('fail');
    expect(c10.value).toBe('Ø10 mm');
    expect(r10.valid).toBe(false);
    // La parrilla superior también cuenta, si la lleva.
    const sup = calcIsolatedFooting({ ...base, supLleva: true, phi_sup_x: 10 });
    expect(sup.checks.find((c) => c.id === 'diametro-min')!.status).toBe('fail');
  });

  it('las citas son artículos que existen', () => {
    const r = calcIsolatedFooting({ ...base, My: 100, Hx: 20, supLleva: true });
    const art = (id: string) => r.checks.find((c) => c.id === id)!.article;
    expect(art('overturn-x')).toBe('CTE DB-SE-C 4.2.2.1.3 (tabla 2.1)');
    expect(art('separacion-x')).toBe('CE Anejo 19 §9.3.1.1(3)');
    expect(art('separacion-sup-x')).toBe('CE Anejo 19 §9.3.1.1(3)');
    expect(art('anclaje-x')).toBe('CE Anejo 19 §8.4 y §9.8.2.1');
    expect(art('armado-sup-x')).toBe('CE Anejo 19 §9.8.2.1(3)');
    expect(r.checks.every((c) => !/4\.4\.[123]|EHE 58\.4 /.test(c.article ?? ''))).toBe(true);
  });
});

describe('Despegue biaxial: integración exacta', () => {
  it('triángulo de esquina: σmax = 6·V/(a·b) con a = 4·(B/2 − ex), b = 4·(L/2 − ey)', () => {
    const V = 359.688;
    for (const [ex, ey] of [[0.584, 0.584], [0.5, 0.6], [0.7, 0.5]] as const) {
      const r = calcIsolatedFooting({ ...base, My: ex * V, Mx: ey * V });
      const a = 4 * (0.9 - ex), b = 4 * (0.9 - ey);
      expect(r.distributionType).toBe('bitriangular_biaxial');
      expect(r.sigma_max / ((6 * V) / (a * b))).toBeCloseTo(1, 5);
      expect(r.loaded_area_fraction * 3.24).toBeCloseTo((a * b) / 2, 5);
    }
  });
});

// ── ρl del punzonamiento: media geométrica (auditoría 2026-12-20) ────────────
describe('Punzonamiento: ρl = √(ρlx·ρly) ≤ 0,02 (CE Anejo 19 §6.4.4, 6.47)', () => {
  const z = { ...base, B: 3.5, L: 3.5, h: 0.4, bc: 0.3, hc: 0.3, cover: 60, N: 950 };
  const v = (r: ReturnType<typeof calcIsolatedFooting>, rho: number) => {
    const k = Math.min(1 + Math.sqrt(200 / r.d_avg), 2);
    return Math.max(0.12 * k * Math.cbrt(100 * rho * 25), 0.035 * k ** 1.5 * 5);
  };

  it('parrillas distintas, Ø25 c/75 mm y Ø16 c/125 mm: no cumple (con la aritmética, 0,947)', () => {
    const r = calcIsolatedFooting({ ...z, phi_x: 25, s_x: 75, phi_y: 16, s_y: 125 });
    // dx = 400 − 60 − 12,5 = 327,5 y dy = 327,5 − 12,5 − 8 = 307 mm
    // ρx = 6545/(1000·327,5) = 0,01998 · ρy = 1608,5/(1000·307) = 0,00524 → ρl = 0,01023
    expect(r.vRdc_punch).toBeCloseTo(v(r, 0.010232), 4);
    const c = r.checks.find((ch) => ch.id === 'punzonamiento')!;
    expect(c.utilization).toBeCloseTo(1.022, 2);
    expect(c.status).toBe('fail');
  });

  it('el tope de 0,02 va sobre la media, no sobre cada dirección', () => {
    // ρx = 0,0300 (pasa de 0,02), ρy ≈ 0,0052: la media no llega al tope.
    const r = calcIsolatedFooting({ ...z, phi_x: 25, s_x: 50, phi_y: 16, s_y: 125 });
    const rho = Math.sqrt((r.As_prov_x / 327.5e3) * (r.As_prov_y / 307e3));
    expect(r.As_prov_x / 327.5e3).toBeGreaterThan(0.02);
    expect(rho).toBeLessThan(0.02);
    expect(r.vRdc_punch).toBeCloseTo(v(r, rho), 6);
  });

  it('con mucha armadura en las dos direcciones se queda en 0,02', () => {
    const r = calcIsolatedFooting({ ...z, phi_x: 25, s_x: 50, phi_y: 25, s_y: 50 });
    expect(r.vRdc_punch).toBeCloseTo(v(r, 0.02), 6);
  });
});

describe('Armado con la ley lineal de presiones (auditoría 261223.1)', () => {
  const fila = (r: ReturnType<typeof calcIsolatedFooting>, id: string) => r.checks.find((c) => c.id === id)!;

  it('flexible con momento: MEd y VEd de la ley lineal, no del bloque de Meyerhof — oráculo manual', () => {
    // R = 810 kN, My = 202,5 kNm, B = L = 2,20: σ(x) = 167,4·(1 ± 6e/B), e = 0,25 m.
    // En la cara (x = 0,20) 188,1 kPa y en el borde 281,4 kPa; vuelo 0,90 m.
    const inp = { ...base, B: 2.2, L: 2.2, h: 0.4, Df: 0.8, N: 600, My: 150, phi_x: 12, s_x: 175, phi_y: 12, s_y: 175 };
    const r = calcIsolatedFooting(inp);
    const s0 = 810 / 4.84, s = (x: number) => s0 * (1 + (12 * 0.25 * x) / 2.2 ** 2);
    expect(r.isRigid).toBe(false);
    expect(r.MEd_x).toBeCloseTo((s(0.2) * 0.9 ** 2) / 2 + ((s(1.1) - s(0.2)) * 0.9 ** 2) / 3, 6);
    const xd = 0.2 + r.d_x / 1000;
    expect(r.VEd_x).toBeCloseTo(((s(xd) + s(1.1)) / 2) * (1.1 - xd), 6);
    expect(r.sigma_Ed_max).toBeCloseTo(s(1.1), 0);
    // El bloque uniforme la daba al 96 %.
    expect(fila(r, 'flexion-x').status).toBe('fail');
    expect(fila(r, 'flexion-x').utilization).toBeCloseTo(1.11, 2);
  });

  it('rígida con momento: Td con la resultante de media zapata de la ley lineal', () => {
    const r = calcIsolatedFooting({ ...base, B: 1.8, L: 1.8, h: 0.4, Df: 0.8, N: 400, My: 120, phi_x: 12, s_x: 175 });
    const R = 540, e = 0.3, q = R / 1.8, p0 = q, p1 = q * (1 + (6 * e) / 1.8);
    const R1 = ((p0 + p1) / 2) * 0.9;
    const M1 = (p0 * 0.9 ** 2) / 2 + ((p1 - p0) * 0.9 ** 2) / 3;
    expect(r.isRigid).toBe(true);
    expect(r.Td_x).toBeCloseTo((M1 - 0.25 * 0.4 * R1) / (0.85 * (r.d_x / 1000)), 6);
    expect(fila(r, 'biela-tirante-x').status).toBe('fail');
  });

  it('rígida con momento en las dos direcciones: Td es el de la mitad más cargada', () => {
    // Integrado a mano en el cuarto más cargado, con esa mitad en los dos lados.
    const [B, a, N, M] = [2.7, 0.3, 1550 * 1.35, 325 * 1.35];
    const r = calcIsolatedFooting({
      ...base, B, L: B, h: 0.86, Df: 1.26, bc: a, hc: a, cover: 50, s_x: 175, s_y: 175, N: 1550, Mx: 325, My: 325, sigma_adm: 400,
    });
    const n = 200, paso = B / 2 / n;
    let [F, Mx] = [0, 0];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const [x, y] = [(i + 0.5) * paso, (j + 0.5) * paso];
      const f = (N / B ** 2 + (12 * M * (x + y)) / B ** 4) * paso ** 2;
      F += f; Mx += f * x;
    }
    expect(r.isRigid).toBe(true);
    expect(r.Td_x / ((2 * (Mx - 0.25 * a * F)) / (0.85 * (r.d_x / 1000)))).toBeCloseTo(1, 3);
    expect(fila(r, 'biela-tirante-x').status).toBe('fail');   // 1324 > 1149 mm²/m
  });

  it('con momento en las dos direcciones, el flector es el de la mitad más cargada', () => {
    const uni = calcIsolatedFooting({ ...base, B: 2.4, L: 2.4, h: 0.4, N: 600, My: 60 });
    const bi = calcIsolatedFooting({ ...base, B: 2.4, L: 2.4, h: 0.4, N: 600, My: 60, Mx: 60 });
    expect(bi.MEd_x).toBeGreaterThan(uni.MEd_x);
    expect(bi.MEd_x).toBeCloseTo(bi.MEd_y, 6);
  });

  it('si la resultante sale de la zapata no hay ley que dibujar y la zapata no cumple', () => {
    const r = calcIsolatedFooting({ ...base, N: 50, My: 400 });
    expect(r.leyEd_x).toEqual([]);
    expect(fila(r, 'overturn-x').status).toBe('fail');
    expect(Number.isFinite(r.MEd_x)).toBe(true);
  });
});

describe('Anclaje cerca del borde, CE Anejo 19 §9.8.2.2 (9.13) (auditoría 261223.1)', () => {
  const z = { ...base, B: 1.6, L: 1.6, h: 0.4, Df: 0.7, bc: 0.3, hc: 0.3, N: 819, sigma_adm: 400 };

  it('la recta cabe en el vuelo pero no a h/2 del borde — oráculo manual', () => {
    // σ = 819·1,35/2,56 = 431,9 kPa; x = 0,20: R = 86,4 kN/m; ze = 0,65 + 0,045 − 0,10
    // = 0,595; zi = 0,9·0,332; Fs = 172 kN/m → σs = 171; α2 = 0,7 → lbd = 178 mm.
    const c = calcIsolatedFooting(z).checks.find((q) => q.id === 'anclaje-x')!;
    expect(c.value).toBe('lbd = 178 mm');
    expect(c.limit).toBe('disp. = 140 mm');
    expect(c.description).toContain('a 200 mm del borde');
    expect(c.description).toContain('recta no cabe');
    expect(c.status).toBe('warn');
    expect(c.article).toContain('(9.13)');
  });

  it('α2 de la barra recta va con el menor entre el recubrimiento y medio hueco', () => {
    // Ø16 c/100: cd = 42 < 60 → α2 = 1 − 0,15·26/16 = 0,756; con σs a la mitad.
    const c = calcIsolatedFooting({ ...z, s_x: 100 }).checks.find((q) => q.id === 'anclaje-x')!;
    expect(parseFloat(c.value!.replace('lbd = ', ''))).toBeCloseTo((178.4 / 2) * (0.75625 / 0.7), 0);
  });

  it('con barras juntas (cd ≤ 3φ) la patilla no reduce: no se da por buena', () => {
    // Ø20 c/125: cd = 52,5 < 60 → α1 = 1. Se aplicaba 0,7 sobre un lbd que ya
    // llevaba el α2 de la barra recta, y salía «detallar con patilla».
    const c = calcIsolatedFooting({
      ...base, B: 2, L: 2, h: 0.43, Df: 0.73, bc: 0.58, hc: 0.58, cover: 70,
      phi_x: 20, phi_y: 20, s_x: 125, s_y: 125, N: 1682, Mx: 92.2, sigma_adm: 500,
    }).checks.find((q) => q.id === 'anclaje-x')!;
    expect(c.utilization).toBeGreaterThan(1);
    expect(c.description).not.toContain('detallar con patilla');
    expect(c.status).toBe('fail');
  });

  it('en una zapata poco cargada sigue mandando la cara del pilar', () => {
    const c = calcIsolatedFooting(base).checks.find((q) => q.id === 'anclaje-x')!;
    expect(c.article).not.toContain('(9.13)');
    expect(c.status).toBe('ok');
  });
});

describe('Tirante de zapata rígida con fyd ≤ 400 N/mm² (EHE-08 58.4.1.1 y 40.2)', () => {
  it.each([[500, 400], [400, 400 / 1.15]])('B%iS: As = Td/%f', (fyk, fyd) => {
    const r = calcIsolatedFooting({ ...base, fyk });
    expect(r.isRigid).toBe(true);
    expect(r.As_req_x).toBeCloseTo((r.Td_x * 1000) / fyd / 1.8, 6);
  });
});
