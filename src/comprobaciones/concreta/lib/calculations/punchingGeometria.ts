// Punzonamiento — la geometría de los perímetros, que comparten el cálculo y el
// lienzo. Todo en mm.
//
// CE Anejo 19 §6.4.2(1): el perímetro crítico u1 está a 2d del área cargada.
// §6.4.2(7): «otros perímetros ui, dentro o fuera del área crítica, deben tener
// la misma forma que el perímetro crítico» — de ahí `perimetroADistancia(a)`,
// con la que se dibujan u1 y uout y se despeja la distancia de uout.
//
// Bordes libres (§6.4.2(4), figura A19.6.15; EHE-08 figura 46.2.b): el perímetro
// corre paralelo a las caras con losa delante y MUERE en el borde, perpendicular
// a él. El pilar está enrasado con el borde, y la convención del módulo es la
// del u0 del §6.4.5(3): cx es la dimensión PARALELA al borde libre y cy la
// perpendicular. En esquina, los dos bordes libres pasan por dos caras.
//
//   interior  u(a) = 2·(cx + cy) + 2π·a
//   circular  u(a) = π·(Ø + 2a)
//   borde     u(a) = cx + 2·cy + π·a         (dos cuartos de círculo)
//   esquina   u(a) = cx + cy + π·a/2         (un cuarto de círculo)
//
// Hasta el 2026-09-26 el motor usaba para u1 «2cx + cy + 2πd + 4d» en borde y
// «cx + cy + πd + 4d» en esquina: 4d de más (tramos que caerían fuera de la
// losa) y, en borde, cx contado dos veces. El u1 salía un 36-65 % largo y el vEd
// otro tanto corto: un pilar de borde al 110 % se leía al 92 %.

import type { CrucetaSteel, PunchingInputs, PunchingPosition } from '../../data/defaults.ts';
import { getConcrete } from '../../data/materials.ts';
import { getProfile } from '../../data/steelProfiles.ts';

const GAMMA_M0 = 1.05;
const FY_PLACA: Record<CrucetaSteel, number> = { S275: 275, S355: 355 };

/** El área que punzona: el pilar, la carga o, con cruceta, la parte eficaz de la placa. */
export interface AreaCargada {
  cx: number;
  cy: number;
  circular: boolean;
  position: PunchingPosition;
}

/**
 * Parte de la placa de testa que reparte la carga: el perfil más un vuelo
 * c = t·√(fy/(3·fcd·γM0)) a cada lado, sin salirse de la placa. Es el vuelo que
 * la placa resiste a flexión con el hormigón a fcd (CE Anejo 26 §6.2.5(4)).
 * Hasta el 2026-12-25 contaba la placa entera, con el espesor que fuera: una de
 * 700 × 700 mm daba lo mismo con 5 mm que con 20.
 */
export function placaEficaz(inp: PunchingInputs): { c: number; cx: number; cy: number } {
  const t = Math.max(0, inp.plateT);
  const fy = FY_PLACA[inp.steelGrade] - (t > 16 ? 10 : 0);
  const c = t * Math.sqrt(fy / (3 * getConcrete(inp.fck).fcd * GAMMA_M0));
  const perfil = getProfile(inp.colType, inp.colSize);
  return {
    c,
    cx: Math.min(inp.plateA, (perfil?.b ?? 0) + 2 * c),
    cy: Math.min(inp.plateB, (perfil?.h ?? 0) + 2 * c),
  };
}

export function areaCargada(inp: PunchingInputs): AreaCargada {
  if (inp.mode === 'pilar-cruceta') {
    const { cx, cy } = placaEficaz(inp);
    return { cx, cy, circular: false, position: inp.position };
  }
  // El circular sólo existe en posición interior (el formulario lo apaga fuera).
  const circular = inp.isCircular && inp.position === 'interior';
  return { cx: inp.cx, cy: circular ? inp.cx : inp.cy, circular, position: inp.position };
}

/** Longitud del perímetro de la misma forma que u1, a la distancia a de la cara. */
export function perimetroADistancia(area: AreaCargada, a: number): number {
  const { cx, cy, circular, position } = area;
  if (circular) return Math.PI * (cx + 2 * a);
  if (position === 'borde') return cx + 2 * cy + Math.PI * a;
  if (position === 'esquina') return cx + cy + (Math.PI / 2) * a;
  return 2 * (cx + cy) + 2 * Math.PI * a;
}

/** La inversa: a qué distancia de la cara mide L el perímetro (0 si no llega a salir de ella). */
export function distanciaDePerimetro(area: AreaCargada, L: number): number {
  const { cx, cy, circular, position } = area;
  let a: number;
  if (circular) a = (L / Math.PI - cx) / 2;
  else if (position === 'borde') a = (L - cx - 2 * cy) / Math.PI;
  else if (position === 'esquina') a = (2 * (L - cx - cy)) / Math.PI;
  else a = (L - 2 * (cx + cy)) / (2 * Math.PI);
  return Math.max(0, a);
}

/** Caras del área cargada que tienen losa delante: las que cuentan los cercos tipo viga. */
export type Cara = 'arriba' | 'abajo' | 'izquierda' | 'derecha';
export function carasCargadas(position: PunchingPosition): Cara[] {
  // Mismo convenio que el dibujo: el borde libre abajo y, en esquina, el 2.º a la derecha.
  if (position === 'borde') return ['arriba', 'izquierda', 'derecha'];
  if (position === 'esquina') return ['arriba', 'izquierda'];
  return ['arriba', 'abajo', 'izquierda', 'derecha'];
}

/**
 * Filas de cercos que pide el perímetro uout (lo AÑADE el lienzo: el motor no
 * pide el número de filas y la comprobación de la disposición sale como nota).
 *
 * La 1.ª a 0,5·d de la cara (CE Anejo 19 §9.4.3(4): no más de d/2), las
 * siguientes cada sr, hasta que la última quede a no más de k·d = 1,5·d dentro
 * de uout (§6.4.5(4)); dos perímetros como mínimo (§9.4.3(1)).
 */
export function numeroDeFilas(d: number, sr: number, aOut: number): number {
  if (!(d > 0) || !(sr > 0)) return 0;
  const s0 = 0.5 * d;
  const hasta = aOut - 1.5 * d;
  return Math.max(2, hasta > s0 ? Math.ceil((hasta - s0) / sr - 1e-9) + 1 : 1);
}

/** Tope de filas que se DIBUJAN. El cálculo no lo usa: va por `filasQueMandan`. */
export const MAX_FILAS_DIBUJO = 60;

/** Distancias a la cara de las filas de cercos para el dibujo, mm (hasta `MAX_FILAS_DIBUJO`). */
export function filasDeCercos(d: number, sr: number, aOut: number): number[] {
  const n = Math.min(numeroDeFilas(d, sr, aOut), MAX_FILAS_DIBUJO);
  return Array.from({ length: n }, (_, i) => 0.5 * d + i * sr);
}

/**
 * Las filas que pueden mandar en la separación tangencial, mm: la última dentro
 * de 2·d y la última de todas. u(r) crece con r, así que en cada zona (límite
 * 1,5·d dentro y 2·d fuera, §9.4.3(1)) manda la de más afuera. No recorre las
 * filas ni les pone tope: con sr pequeño o uout grande pueden ser cientos.
 */
export function filasQueMandan(d: number, sr: number, aOut: number): number[] {
  const n = numeroDeFilas(d, sr, aOut);
  if (n === 0) return [];
  const s0 = 0.5 * d;
  const ultima = n - 1;
  const dentro = Math.min(ultima, Math.floor((2 * d - s0) / sr + 1e-9));
  return dentro === ultima ? [s0 + ultima * sr] : [s0 + dentro * sr, s0 + ultima * sr];
}

// ── Disposición de los cercos ────────────────────────────────────────────────
//
// CE Anejo 19 figura A19.6.22 y Guía de aplicación del CE a edificación,
// figura 6.3.2.e: dos maneras de colocar los cercos, con reglas distintas.
//
//   «en cruz» (tipo viga): una banda delante de cada cara con losa, del ancho
//     de la cara, con las ramas repartidas sobre ese ancho. Entre una banda y
//     la siguiente no hay cercos: esos tramos del perímetro exterior NO cuentan
//     (uout,ef), y por eso el perímetro eficaz deja de crecer por mucho que se
//     alarguen las bandas (Guía CE §6.3.8).
//   «radial»: las ramas de cada perímetro repartidas a lo largo de él, en
//     radios que salen del pilar; cuenta el perímetro uout entero.
//
// En las dos, cada perímetro de cercos lleva n = caras con losa × ramas por
// cara: es el Asw de la (6.52) y no cambia con la disposición.

export type DisposicionCercos = 'cruz' | 'radial';

/** Distancia de la rama extrema de una banda al canto de su cara, mm (cálculo y dibujo). */
export function margenBanda(anchoCara: number): number {
  return Math.min(40, anchoCara / 6);
}

/** Ancho de la cara del área cargada que tiene delante la banda. */
export function anchoDeCara(area: AreaCargada, cara: Cara): number {
  return cara === 'arriba' || cara === 'abajo' ? area.cx : area.cy;
}

/** Posición de cada rama de una banda, respecto del eje de su cara, mm. */
export function ramasDeBanda(anchoCara: number, ramas: number): number[] {
  if (ramas <= 1) return [0];
  const e = margenBanda(anchoCara);
  return Array.from({ length: ramas }, (_, i) => -anchoCara / 2 + e + (i * (anchoCara - 2 * e)) / (ramas - 1));
}

/** Separación entre las ramas de una banda (la tangencial de la cruz). Con una sola rama, el ancho de la cara. */
export function separacionEnBanda(anchoCara: number, ramas: number): number {
  return ramas > 1 ? (anchoCara - 2 * margenBanda(anchoCara)) / (ramas - 1) : anchoCara;
}

/** Lados de la banda de `cara` que dan a un borde libre (allí el perímetro muere en el borde). */
function ladosHaciaBordeLibre(position: PunchingPosition, cara: Cara): number {
  if (position === 'borde') return cara === 'izquierda' || cara === 'derecha' ? 1 : 0;
  if (position === 'esquina') return 1;
  return 0;
}

/**
 * Perímetro eficaz uout,ef de los cercos en cruz, mm.
 *
 * Guía CE figura 6.3.2.e: de cada banda cuenta el perímetro a k·d = 1,5·d de
 * su fila extrema comprendido entre dos rectas a 45° que salen de sus ramas
 * extremas: el ancho entre ramas extremas más, a cada lado, un arco de radio
 * 1,5·d y 45°. Por el lado de un borde libre no hay arco (el tramo de hasta
 * 40 mm que queda hasta el borde no se cuenta: del lado seguro).
 *
 * No depende de la longitud de las bandas: con bandas cortas, los arcos de dos
 * bandas vecinas se solaparían, y entonces manda el perímetro completo a esa
 * distancia (`aFilaExterior` + 1,5·d).
 */
export function uoutEfCruz(area: AreaCargada, d: number, ramas: number, aFilaExterior?: number): number {
  const arco = (1.5 * d * Math.PI) / 4;
  let L = 0;
  for (const cara of carasCargadas(area.position)) {
    const w = anchoDeCara(area, cara);
    const b = ramas > 1 ? w - 2 * margenBanda(w) : 0;
    L += b + (2 - ladosHaciaBordeLibre(area.position, cara)) * arco;
  }
  return aFilaExterior === undefined ? L : Math.min(L, perimetroADistancia(area, aFilaExterior + 1.5 * d));
}

/**
 * Punto del perímetro a la distancia `a` de la cara, a la longitud `s` de su
 * comienzo (mm; x a la derecha, y hacia abajo, origen en el centro del área
 * cargada). El recorrido es el de `perimetroADistancia`: cerrado en interior
 * y circular (empieza en la esquina superior izquierda del tramo de arriba);
 * en borde y esquina empieza en el borde libre de abajo, sube por la izquierda
 * y acaba en el otro borde libre. Sirve para repartir las ramas de la
 * disposición radial.
 */
export function puntoEnPerimetro(area: AreaCargada, a: number, s: number): { x: number; y: number } {
  const hx = area.cx / 2;
  const hy = area.cy / 2;
  if (area.circular) {
    const R = hx + a;
    const t = -Math.PI / 2 + s / R;
    return { x: R * Math.cos(t), y: R * Math.sin(t) };
  }
  type Tramo = { L: number; en: (u: number) => { x: number; y: number } };
  const recta = (x0: number, y0: number, x1: number, y1: number): Tramo => {
    const L = Math.hypot(x1 - x0, y1 - y0);
    return { L, en: (u) => ({ x: x0 + ((x1 - x0) * u) / (L || 1), y: y0 + ((y1 - y0) * u) / (L || 1) }) };
  };
  const arco = (cx: number, cy: number, t0: number): Tramo => ({
    L: (Math.PI / 2) * a,
    en: (u) => {
      const t = t0 + (a > 0 ? u / a : 0);
      return { x: cx + a * Math.cos(t), y: cy + a * Math.sin(t) };
    },
  });
  const izquierda = recta(-hx - a, hy, -hx - a, -hy);
  const esqSupIzq = arco(-hx, -hy, Math.PI);
  const arriba = recta(-hx, -hy - a, hx, -hy - a);
  const esqSupDer = arco(hx, -hy, -Math.PI / 2);
  const derecha = recta(hx + a, -hy, hx + a, hy);
  let tramos: Tramo[];
  if (area.position === 'borde') tramos = [izquierda, esqSupIzq, arriba, esqSupDer, derecha];
  else if (area.position === 'esquina') tramos = [izquierda, esqSupIzq, arriba];
  else {
    tramos = [
      arriba, esqSupDer, derecha, arco(hx, hy, 0),
      recta(hx, hy + a, -hx, hy + a), arco(-hx, hy, Math.PI / 2),
      izquierda, esqSupIzq,
    ];
  }
  let resto = s;
  for (const t of tramos) {
    if (resto <= t.L) return t.en(Math.max(0, resto));
    resto -= t.L;
  }
  const ultimo = tramos[tramos.length - 1];
  return ultimo.en(ultimo.L);
}
