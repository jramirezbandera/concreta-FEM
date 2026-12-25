/**
 * Fase PL (`docs/fem3d/planos.md` §17): las barras entre dos niveles en el replanteo de una planta.
 *
 * Una diagonal va en el plano de una viga, así que en planta cae encima de ella, y la que sube y la que
 * llega de abajo caen una sobre otra. Dibujadas en su sitio no se sabe cuál es cuál. Aquí:
 *
 * - la que cae sobre una viga, un muro u otra barra se **aparta** a un lado, en una línea paralela;
 * - la que sube desde la planta va en línea continua; la que llega de la de debajo, a trazos y al otro
 *   lado. Una flecha en su extremo alto dice hacia dónde sube;
 * - su nombre va sobre su propia línea, que se corta para dejarle sitio;
 * - las dos de una cruz de San Andrés comparten línea, con una flecha en cada punta.
 *
 * Puro: sólo dice dónde va cada una; las dibuja `replanteo.ts`.
 */
import { DESVIO_VERTICAL_BARRA } from "../compilador/barras.ts";
import type { Barra, ModeloFisico } from "../compilador/fisico.ts";
import { inclinacionFisico, puntosBarraInclinada } from "../compilador/inclinacion.ts";
import type { Vec2 } from "./dibujo.ts";

/** Lo que ocupa ya un sitio en la planta: el eje de un tramo de viga o de muro, su ancho y la cota de su cara superior. */
export interface EjeOcupado {
  a: Vec2;
  b: Vec2;
  ancho: number;
  z: number;
}

export interface BarraPlanta {
  /** Una, o las dos de una cruz. */
  barras: Barra[];
  /** Su línea en planta, sin apartar. */
  a: Vec2;
  b: Vec2;
  /** Dónde llevan flecha: los extremos altos. Vacío, si va a nivel. */
  sube: ("a" | "b")[];
  /** Respecto a la planta: acaba en una de encima, viene de una de debajo o es suya. */
  va: "arriba" | "abajo" | "planta";
  /** Queda por debajo de la planta o de lo que tiene encima: a trazos. */
  debajo: boolean;
  /** Apartada de lo que tiene en su línea: hacia qué lado de a → b (+1, a su izquierda), en qué fila (0, la primera) y el medio ancho que tiene que librar. */
  aparte?: { lado: 1 | -1; fila: number; libra: number };
}

export interface BarrasPlanta {
  inclinadas: BarraPlanta[];
  /** Las verticales: su punto, su giro como el de un pilar, y si siguen por encima de la planta. */
  verticales: { barra: Barra; p: Vec2; giro: number; sigue: boolean }[];
}

/** Dos extremos que son el mismo punto en planta, m. */
const JUNTOS = 0.02;
/** Lo que se solapan dos líneas, m, para que una estorbe a la otra. */
const SOLAPE = 0.25;
/** Un desnivel menor no lleva flecha, m. */
const A_NIVEL = 0.02;

const dist = (p: Vec2, q: Vec2) => Math.hypot(p[0] - q[0], p[1] - q[1]);

/** El tramo de a–b sobre el que cae c–d, en m desde a, si van en la misma línea (a menos de `margen`). */
function encimaDe(a: Vec2, b: Vec2, c: Vec2, d: Vec2, margen: number): [number, number] | null {
  const L = dist(a, b);
  const M = dist(c, d);
  if (L < 1e-9 || M < 1e-9) return null;
  const u: Vec2 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  // Paralelas a 1°
  if (Math.abs(u[0] * (d[1] - c[1]) - u[1] * (d[0] - c[0])) > 0.0175 * M) return null;
  const s = [c, d].map((q) => (q[0] - a[0]) * u[0] + (q[1] - a[1]) * u[1]);
  const t = [c, d].map((q) => (q[1] - a[1]) * u[0] - (q[0] - a[0]) * u[1]);
  if (Math.abs(t[0]! + t[1]!) / 2 > margen) return null;
  const r: [number, number] = [Math.max(0, Math.min(s[0]!, s[1]!)), Math.min(L, Math.max(s[0]!, s[1]!))];
  return r[1] - r[0] > SOLAPE ? r : null;
}

/** Las barras que se ven en una planta y dónde va cada una. */
export function barrasPlanta(f: ModeloFisico, planta: string, ocupados: readonly EjeOcupado[]): BarrasPlanta {
  const k = (id: string) => f.plantas.findIndex((p) => p.id === id);
  const inc = inclinacionFisico(f);
  const verticales: BarrasPlanta["verticales"] = [];
  const todas: (BarraPlanta & { za: number; zb: number })[] = [];
  for (const b of f.barras ?? []) {
    if (b.inicio.planta !== planta && b.fin.planta !== planta) continue;
    const AB = puntosBarraInclinada(f.plantas, b, inc);
    if (!AB) continue;
    const [A, B] = AB;
    if (Math.hypot(B[0] - A[0], B[1] - A[1]) <= DESVIO_VERTICAL_BARRA) {
      if (A[2] === B[2]) continue;
      const alto = A[2] > B[2] ? b.inicio : b.fin;
      verticales.push({ barra: b, p: [A[0], A[1]], giro: (B[2] > A[2] ? 1 : -1) * (b.giro ?? 0), sigue: alto.planta !== planta || (alto.dz ?? 0) > 0 });
      continue;
    }
    const otra = b.inicio.planta === planta ? b.fin.planta : b.inicio.planta;
    // (las plantas van de arriba abajo)
    const va = otra === planta ? "planta" : k(otra) < k(planta) ? "arriba" : "abajo";
    todas.push({ barras: [b], a: [A[0], A[1]], b: [B[0], B[1]], sube: Math.abs(B[2] - A[2]) < A_NIVEL ? [] : [B[2] > A[2] ? "b" : "a"], va, debajo: va === "abajo", za: A[2], zb: B[2] });
  }
  const alta = (x: (typeof todas)[number]) => Math.max(x.za, x.zb);
  // El orden: primero las de la planta, de arriba abajo; luego las que suben y las que llegan. Entre iguales, por su id
  const rango = { planta: 0, arriba: 1, abajo: 2 } as const;
  todas.sort((x, y) => rango[x.va] - rango[y.va] || alta(y) - alta(x) || (x.barras[0]!.id < y.barras[0]!.id ? -1 : 1));

  // Las dos de una cruz, juntas: los mismos extremos en planta y subiendo al revés
  const sueltas: typeof todas = [];
  for (const x of todas) {
    const par = x.sube.length === 1 ? sueltas.find((y) => {
      if (y.barras.length !== 1 || y.sube.length !== 1 || y.va !== x.va || y.barras[0]!.seccion !== x.barras[0]!.seccion || Math.abs(y.za + y.zb - x.za - x.zb) > 2 * JUNTOS) return false;
      const igual = dist(x.a, y.a) < JUNTOS && dist(x.b, y.b) < JUNTOS;
      const cambiada = dist(x.a, y.b) < JUNTOS && dist(x.b, y.a) < JUNTOS;
      return (igual && x.sube[0] !== y.sube[0]) || (cambiada && x.sube[0] === y.sube[0]);
    }) : undefined;
    if (par) {
      par.barras.push(x.barras[0]!);
      par.sube = ["a", "b"];
    } else sueltas.push(x);
  }

  const puestas: typeof todas = [];
  /** Las filas ocupadas a cada lado de una línea: con el lado en la dirección legible, para que las de una alineación vayan todas al mismo. */
  const filas: { a: Vec2; b: Vec2; lado: 1 | -1; fila: number }[] = [];
  const legible = (a: Vec2, b: Vec2): 1 | -1 => (b[0] - a[0] > 1e-9 || (Math.abs(b[0] - a[0]) <= 1e-9 && b[1] > a[1]) ? 1 : -1);
  for (const x of sueltas) {
    const piezas = ocupados.filter((o) => encimaDe(x.a, x.b, o.a, o.b, o.ancho / 2 + JUNTOS));
    const barras = puestas.filter((y) => encimaDe(x.a, x.b, y.a, y.b, 2 * JUNTOS));
    if (x.va === "planta") {
      // En medio de lo que se solapan: un nudillo queda por debajo de sus pares, aunque ellos arranquen más abajo
      const L = dist(x.a, x.b);
      const enMedio = (a: Vec2, b: Vec2, margen: number) => {
        const [s0, s1] = encimaDe(x.a, x.b, a, b, margen)!;
        const w = (s0 + s1) / 2 / L;
        return { q: [x.a[0] + w * (x.b[0] - x.a[0]), x.a[1] + w * (x.b[1] - x.a[1])] as Vec2, z: x.za + w * (x.zb - x.za) };
      };
      x.debajo = piezas.length
        ? piezas.some((o) => enMedio(o.a, o.b, o.ancho / 2 + JUNTOS).z < o.z - JUNTOS)
        : barras.some((y) => {
            const m = enMedio(y.a, y.b, 2 * JUNTOS);
            return y.va === "planta" && m.z < y.za + (dist(y.a, m.q) / dist(y.a, y.b)) * (y.zb - y.za) - JUNTOS;
          });
    }
    if (!piezas.length && !barras.length) {
      puestas.push(x);
      continue;
    }
    const s = legible(x.a, x.b);
    const lado: 1 | -1 = x.debajo ? -1 : 1;
    let fila = 0;
    while (filas.some((y) => y.lado === lado && y.fila === fila && encimaDe(x.a, x.b, y.a, y.b, 2 * JUNTOS))) fila++;
    filas.push({ a: x.a, b: x.b, lado, fila });
    x.aparte = { lado: (lado * s) as 1 | -1, fila, libra: Math.max(0, ...piezas.map((o) => o.ancho / 2)) };
    puestas.push(x);
  }
  return { inclinadas: puestas.map(({ za: _, zb: __, ...x }) => x), verticales };
}
