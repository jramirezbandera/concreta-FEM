/**
 * Lo que colgaba la pestaña al aplanar un DXF (auditoría de Concreta Urbanismo, 12-12-2026): el
 * bucle `while (a1 <= a0) a1 += 360` con un ángulo desmesurado y los bloques que se insertan muchas
 * veces unos a otros. La misma prueba está en Urbanismo; Mediciones lleva la copia del lector.
 */
import { describe, expect, it } from 'vitest';
import { TOPE_ENTIDADES, dibujoDxf } from "./aplanar.ts";

const dxf = (entidades: string[], bloques: string[] = []) =>
  dibujoDxf(
    new TextEncoder().encode(
      [...(bloques.length ? ['0', 'SECTION', '2', 'BLOCKS', ...bloques, '0', 'ENDSEC'] : []), '0', 'SECTION', '2', 'ENTITIES', ...entidades, '0', 'ENDSEC', '0', 'EOF'].join('\n'),
    ),
  );
const arco = (a0: string, a1: string) => ['0', 'ARC', '8', 'A', '10', '0', '20', '0', '40', '10', '50', a0, '51', a1];

describe('aplanar: lo que colgaba la pestaña', () => {
  it('un arco con un ángulo desmesurado termina', () => {
    const d = dxf([...arco('1e300', '0'), ...arco('0', '1e300')]);
    expect(d.curvas.length).toBeGreaterThan(0);
    // Ninguna curva con millones de cuerdas: como mucho una vuelta de 5°.
    expect(d.curvas.length / 4).toBeLessThanOrEqual(2 * 72);
  });

  it('los arcos de siempre no cambian: de 350° a 10° son 20°, y de 10,1° a 370,1° la vuelta entera', () => {
    const corto = dxf(arco('350', '10'));
    expect(corto.curvas.length / 4).toBe(4); // 20° en cuerdas de 5°
    const vuelta = dxf(arco('10.1', '370.1'));
    expect(vuelta.curvas.length / 4).toBe(72);
  });

  it('bloques que se insertan unos a otros muchas veces se cortan con aviso', () => {
    // Cada bloque inserta 40 veces al siguiente: 40^5 ≈ 100 millones de líneas sin tope.
    const niveles = 5;
    const bloques: string[] = [];
    for (let i = 0; i < niveles; i++) {
      const dentro = i === niveles - 1 ? ['0', 'LINE', '8', 'A', '10', '0', '20', '0', '11', '1', '21', '1'] : Array.from({ length: 40 }, () => ['0', 'INSERT', '8', 'A', '2', `B${i + 1}`, '10', '0', '20', '0']).flat();
      bloques.push('0', 'BLOCK', '2', `B${i}`, '10', '0', '20', '0', ...dentro, '0', 'ENDBLK');
    }
    const d = dxf(Array.from({ length: 40 }, () => ['0', 'INSERT', '8', 'A', '2', 'B0', '10', '0', '20', '0']).flat(), bloques);
    expect(d.lineas.length / 4).toBeLessThanOrEqual(TOPE_ENTIDADES);
    expect(d.avisos.join(' ')).toMatch(/más de .* entidades contando las de los bloques/);
  }, 30_000);
});
