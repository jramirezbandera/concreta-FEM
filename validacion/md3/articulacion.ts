/**
 * Fase MD3: modelos con la restricción «articulacion» (una correa continua sobre pares) para el oráculo
 * de OpenSeesPy. Uso: `bun validacion/md3/articulacion.ts` escribe articulacion.json, y
 * `.venv312/Scripts/python.exe validacion/md3/oraculo_articulacion.py`, el fixture.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ModeloAnalitico } from "../../src/motor/modelo.ts";
import { ARTICULADO, carga, Constructor, seccionRectangular } from "../../src/pruebas/constructor.ts";

/** Tres pares inclinados biempotrados y una correa continua, con vuelos, que descansa en su centro. */
function correa(): ModeloAnalitico {
  const m = new Constructor();
  const par = seccionRectangular(0.12, 0.24, 11.6e6, 0.4);
  const cor = seccionRectangular(0.1, 0.2, 11.6e6, 0.4);
  const enCorrea: number[] = [m.nudo(1.5, -0.8, 4)];
  [0, 3, 7].forEach((y, k) => {
    const [a, b, c] = [m.nudo(0, y, 3), m.nudo(1.5, y, 4), m.nudo(3, y, 5)];
    m.barra(a, b, par, [0, 0, 1]);
    m.barra(b, c, par, [0, 0, 1]);
    m.apoyo(a, k === 1 ? ARTICULADO : [true, true, true, true, true, true]);
    m.apoyo(c, k === 2 ? ARTICULADO : [true, true, true, true, true, true]);
    const x = m.nudo(1.5, y, 4);
    enCorrea.push(x);
    m.articulacion(b, [x], [0, 1, 0]);
  });
  enCorrea.push(m.nudo(1.5, 8, 4));
  for (let i = 0; i + 1 < enCorrea.length; i++) m.barra(enCorrea[i]!, enCorrea[i + 1]!, cor, [0, 0, 1]);
  m.caso("V", [carga(enCorrea[0]!, { fz: -3 }), carga(enCorrea[4]!, { fz: -5, fx: 1 }), carga(enCorrea[2]!, { fz: -8, my: 2, mx: 1 })]);
  m.caso("H", [carga(enCorrea[3]!, { fx: 4, fy: 6, mz: 3 }), carga(1, { fy: -2, my: 1.5 })]);
  return m.modelo();
}

/** La correa descansa en el esclavo de un enlace rígido con brazo, y éste cuelga de un diafragma. */
function cadena(): ModeloAnalitico {
  const m = new Constructor();
  const s = seccionRectangular(0.3, 0.3);
  const cab = [
    [0, 0],
    [4, 0],
    [4, 5],
  ].map(([x, y]) => {
    const p = m.nudo(x!, y!, 0);
    const c = m.nudo(x!, y!, 3);
    m.barra(p, c, s, [1, 0, 0]);
    m.apoyo(p);
    return c;
  });
  const cm = m.nudo(2, 2, 3);
  m.diafragma(cm, cab);
  const brazo = m.nudo(0.4, 0.3, 3.5);
  m.enlace(cab[0]!, [brazo]);
  const a = m.nudo(0.4, 0.3, 3.5);
  m.articulacion(brazo, [a], [1, 0, 0]);
  const punta = m.nudo(-0.8, 0.3, 3.5);
  m.barra(punta, a, s, [0, 0, 1]);
  const b = m.nudo(4, 0.3, 3.5);
  const bm = m.nudo(4, 0.3, 3.5);
  m.enlace(cab[1]!, [bm]);
  m.articulacion(bm, [b]);
  m.barra(a, b, s, [0, 0, 1]);
  m.caso("C", [carga(punta, { fz: -10, fy: 2 }), carga(cab[2]!, { fx: 7 }), carga(a, { my: 3, mz: 1 })]);
  return m.modelo();
}

export const MODELOS_ARTICULACION: Record<string, () => ModeloAnalitico> = { correa, cadena };

if (import.meta.main) writeFileSync(join(import.meta.dirname, "articulacion.json"), JSON.stringify(Object.fromEntries(Object.entries(MODELOS_ARTICULACION).map(([k, f]) => [k, f()])), null, 1));
