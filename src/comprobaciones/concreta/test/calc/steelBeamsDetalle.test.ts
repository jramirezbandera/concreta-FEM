// Lo que el motor de vigas de acero expone para el lienzo (2026-09-27): el
// detalle de la clase y del vuelco, la curva χLT, la Lcr que agota y las
// leyes. Nada de esto cambia un número de la tabla; lo que se comprueba es que
// recompuesto da EXACTAMENTE lo que la tabla dice.

import { describe, it, expect } from 'vitest';
import {
  calcSteelBeam, chiVuelco, lcrLimiteVuelco, leyesVigaAcero,
} from '../../lib/calculations/steelBeams.ts';
import { STEEL_PROFILES } from '../../data/steelProfiles.ts';
import type { BeamType } from '../../data/defaults.ts';
import { vigaAcero } from '../steel-beams/viga.ts';

describe('detalle — la clase pieza a pieza es la clase de la sección', () => {
  it('en todo el catálogo en I, en S275 y en S355', () => {
    for (const p of STEEL_PROFILES) {
      for (const steel of ['S275', 'S355'] as const) {
        const { result: r } = vigaAcero({ tipo: p.tipo, size: p.size, steel });
        expect(r.detalle, `${p.label} ${steel}`).toBeDefined();
        const peor = Math.max(...r.detalle!.partes.map((q) => q.clase));
        expect(peor, `${p.label} ${steel}`).toBe(r.sectionClass);
        // A flexión simple el alma se clasifica con los límites de flexión.
        expect(r.detalle!.partes.find((q) => q.id === 'alma')?.reparto).toBe('flexion');
      }
    }
  });

  it('en tubos y cajón', () => {
    const casos = [
      { tipo: 'RHS' as const, rhs_h: 300, rhs_b: 100, rhs_t: 4 },
      { tipo: 'SHS' as const, rhs_h: 150, rhs_t: 5 },
      { tipo: 'CHS' as const, chs_D: 323.9, chs_t: 5 },
      { tipo: '2UPN' as const, size: 200 },
    ];
    for (const c of casos) {
      const { result: r } = vigaAcero(c);
      const peor = Math.max(...r.detalle!.partes.map((q) => q.clase));
      expect(peor, c.tipo).toBe(r.sectionClass);
    }
  });

  it('en clase 4 el detalle viaja con el resultado inválido', () => {
    const { result: r } = vigaAcero({ tipo: 'CHS', chs_D: 508, chs_t: 5, tube_process: 'hot-finished' });
    expect(r.valid).toBe(false);
    expect(r.detalle?.partes[0].clase).toBe(4);
  });
});

describe('detalle — el vuelco por términos', () => {
  it('C1 · euler · brazo es el Mcr del motor, y el χ necesario da la utilización', () => {
    for (const cambios of [{}, { gk: 3, qk: 3 }, { tipo: 'HEA' as const, size: 240, beamType: 'ff' as const, L: 7000 }, { tipo: 'HEB' as const, size: 200, beamType: 'cantilever' as const, L: 2500 }]) {
      const { inp, result: r } = vigaAcero(cambios);
      const m = r.detalle!.mcr!;
      expect(m.C1 * m.euler * m.brazo / 1000).toBeCloseTo(r.Mcr, 9);
      expect(m.zg).toBe(r.section!.h / 2);
      expect(r.detalle!.chiNecesario / r.chi_LT).toBeCloseTo(r.eta_LTB, 9);
      expect(inp.MEd / r.Mb_Rd).toBeCloseTo(r.eta_LTB, 12);
    }
  });

  it('las secciones cerradas no tienen términos de Mcr', () => {
    const { result: r } = vigaAcero({ tipo: 'RHS' });
    expect(r.detalle!.mcr).toBeNull();
    expect(r.detalle!.alphaLT).toBeNull();
  });

  it('chiVuelco es la curva del cálculo', () => {
    const { result: r } = vigaAcero();
    expect(chiVuelco(r.lambda_LT, r.detalle!.alphaLT!)).toBe(r.chi_LT);
    expect(chiVuelco(0.4, 0.34)).toBe(1);
    expect(chiVuelco(0.2, 0.49)).toBe(1);
    let previo = 1;
    for (let l = 0.45; l < 4; l += 0.05) {
      const c = chiVuelco(l, 0.34);
      expect(c).toBeLessThanOrEqual(previo);
      expect(c).toBeLessThanOrEqual(1 / (l * l) + 1e-12);
      previo = c;
    }
  });
});

describe('lcrLimiteVuelco — la Lcr con la que el vuelco agota', () => {
  it('con esa Lcr la utilización del vuelco vale 1', () => {
    for (const cambios of [{}, { gk: 3, qk: 3 }, { tipo: 'HEA' as const, size: 240, beamType: 'ff' as const, L: 7000, gk: 4, qk: 3, bTrib: 4 }]) {
      const { inp } = vigaAcero(cambios);
      const lim = lcrLimiteVuelco(inp)!;
      expect(Number.isFinite(lim)).toBe(true);
      expect(calcSteelBeam({ ...inp, Lcr: lim }).eta_LTB).toBeLessThan(1);
      expect(calcSteelBeam({ ...inp, Lcr: lim + 2 }).eta_LTB).toBeGreaterThanOrEqual(1);
    }
  });

  // Con el peso propio del perfil en Gk (2026-09-27); sin él eran 7,52 y 3,25.
  it('el caso por defecto aguanta hasta 7,22 m y el cargado pide arriostrar a L/2', () => {
    expect(lcrLimiteVuelco(vigaAcero().inp)! / 1000).toBeCloseTo(7.22, 2);
    expect(lcrLimiteVuelco(vigaAcero({ gk: 3, qk: 3 }).inp)! / 1000).toBeCloseTo(3.14, 2);
  });

  it('null si no vuelca; Infinity si no agota ni con 40 m', () => {
    expect(lcrLimiteVuelco(vigaAcero({ tipo: 'RHS' }).inp)).toBeNull();
    expect(lcrLimiteVuelco(vigaAcero({ tipo: 'HEB', size: 600, gk: 0.2, qk: 0.2, bTrib: 1 }).inp)).toBe(Infinity);
  });
});

describe('leyesVigaAcero — las leyes del esquema', () => {
  const tipos: BeamType[] = ['ss', 'cantilever', 'fp', 'ff'];
  it('el flector máximo es MEd, el cortante máximo VEd y δG + δQ es δmax', () => {
    for (const beamType of tipos) {
      for (const elsCombo of ['characteristic', 'frequent', 'quasi-permanent'] as const) {
        const { inp, lg, result: r } = vigaAcero({ beamType, elsCombo, useCategory: 'C1', qk: 3 });
        const leyes = leyesVigaAcero(inp, lg, r)!;
        const xs = Array.from({ length: 8001 }, (_, i) => (i * leyes.L) / 8000);
        expect(Math.max(...xs.map((x) => Math.abs(leyes.M(x)))), beamType).toBeCloseTo(inp.MEd, 4);
        expect(Math.abs(leyes.M(leyes.xM)), beamType).toBeCloseTo(inp.MEd, 9);
        expect(Math.max(...xs.map((x) => Math.abs(leyes.V(x)))), beamType).toBeCloseTo(inp.VEd, 9);
        expect(leyes.delta_G + leyes.delta_Q, `${beamType} ${elsCombo}`).toBeCloseTo(r.delta_max, 9);
        expect(leyes.forma(leyes.xFlecha), beamType).toBeCloseTo(1, 9);
      }
    }
  });

  it('las reacciones equilibran la carga y su parte G + Q es la característica', () => {
    for (const beamType of tipos) {
      const { lg, inp, result: r } = vigaAcero({ beamType });
      const leyes = leyesVigaAcero(inp, lg, r)!;
      const suma = (k: 'R_d' | 'R_G' | 'R_Q') => leyes.reacciones.reduce((a, re) => a + re[k], 0);
      expect(suma('R_d'), beamType).toBeCloseTo(lg.wEd * leyes.L, 9);
      expect(suma('R_G'), beamType).toBeCloseTo(lg.Gk_line * leyes.L, 9);
      expect(suma('R_Q'), beamType).toBeCloseTo(lg.Qk_line * leyes.L, 9);
      const emp = leyes.reacciones.filter((re) => re.empotrada);
      expect(emp.length, beamType).toBe(beamType === 'ss' ? 0 : beamType === 'ff' ? 2 : 1);
      for (const re of emp) expect(re.M_d!, beamType).toBeCloseTo(Math.abs(leyes.M(re.id === 'left' ? 0 : leyes.L)), 9);
    }
  });

  it('null con el cálculo inválido', () => {
    const { inp, lg, result: r } = vigaAcero({ tipo: 'CHS', chs_D: 508, chs_t: 5, tube_process: 'hot-finished' });
    expect(leyesVigaAcero(inp, lg, r)).toBeNull();
  });
});
