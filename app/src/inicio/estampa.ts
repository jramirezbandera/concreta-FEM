/**
 * La estampa de un proyecto en la pantalla de inicio: su estructura en 3D (el sólido de la app, sin
 * compilar) y lo que la identifica (plantas, piezas, municipio). Puro: lo hace el worker
 * (`estampa.worker.ts`), lo pide `estampas.ts` y lo dibuja `pintor.ts`.
 *
 * Es sólo un dibujo para reconocer el proyecto: no calcula ni comprueba nada.
 */
import { leerProyecto, type Proyecto } from "../../../src/agente/proyecto.ts";
import { cotasPlantas } from "../../../src/compilador/cotas.ts";
import { solido, TIPOS_SOLIDO, type TipoSolido } from "../../../src/visor/solido.ts";

export interface Resumen {
  /** Plantas sobre la de más abajo (la cimentación no cuenta). */
  plantas: number;
  /** De la planta más baja a la más alta, m. */
  alto: number;
  piezas: { pilares: number; vigas: number; barras: number; forjados: number; muros: number; escaleras: number };
  municipio: string | null;
  /** Los materiales de las piezas, por su id. */
  materiales: string[];
}

export interface Estampa {
  resumen: Resumen;
  /** Las cotas de las plantas, de arriba abajo, m. */
  niveles: { id: string; cota: number }[];
  /** Tres vértices por triángulo, y su tipo de pieza (índice en `TIPOS_SOLIDO`); vacío, sin estructura. */
  triangulos: Float32Array;
  tipo: Uint8Array;
  aristas: Float32Array;
  /** xmin, ymin, zmin, xmax, ymax, zmax, en las coordenadas de `triangulos`. */
  caja: [number, number, number, number, number, number];
}

export function resumir(p: Proyecto): Resumen {
  const m = p.modelo;
  const cotas = cotasPlantas(m.plantas ?? []).filter((c): c is number => c !== null);
  const seccion = new Map(m.secciones.map((s) => [s.id, s.material]));
  const usados = new Set<string>();
  const deSeccion = (id: string | undefined) => {
    const k = id === undefined ? undefined : seccion.get(id);
    if (k !== undefined) usados.add(k);
  };
  for (const x of m.pilares ?? []) deSeccion(x.seccion);
  for (const x of m.vigas ?? []) deSeccion(x.seccion);
  for (const x of m.barras ?? []) deSeccion(x.seccion);
  for (const x of [...(m.losas ?? []), ...(m.muros ?? [])]) usados.add(x.material);
  return {
    plantas: Math.max(0, (m.plantas?.length ?? 0) - 1),
    alto: cotas.length ? Math.max(...cotas) - Math.min(...cotas) : 0,
    piezas: {
      pilares: m.pilares?.length ?? 0,
      vigas: m.vigas?.length ?? 0,
      barras: m.barras?.length ?? 0,
      forjados: (m.losas?.length ?? 0) + (m.panos?.length ?? 0),
      muros: m.muros?.length ?? 0,
      escaleras: m.escaleras?.length ?? 0,
    },
    municipio: m.acciones?.emplazamiento?.municipio?.trim() || null,
    // En el orden en que están escritos en la obra
    materiales: m.materiales.map((x) => x.id).filter((id) => usados.has(id)),
  };
}

/** La estampa de un `proyecto.json`, o null si no es un proyecto válido. */
export function hacerEstampa(texto: string): Estampa | null {
  const l = leerProyecto(texto);
  if (!l.valido) return null;
  const m = l.proyecto.modelo;
  const cotas = cotasPlantas(m.plantas ?? []);
  const niveles = (m.plantas ?? []).flatMap((x, i) => (cotas[i] === null || cotas[i] === undefined ? [] : [{ id: x.id, cota: cotas[i]! }]));
  const resumen = resumir(l.proyecto);
  const c = m.pilares?.[0] ?? { x: 0, y: 0 };
  // El origen, en la obra: con coordenadas de plano (cientos de km) la GPU perdería los decímetros
  // Los casetones, no: desde arriba no se ven y son casi todos los triángulos (1,2 millones en un edificio real)
  const s = solido(m, [c.x, c.y, 0], null, { casetones: false });
  const caja = s.caja.map((v, i) => v - s.origen[i % 3]!) as Estampa["caja"];
  return {
    resumen,
    niveles,
    triangulos: s.triangulos,
    tipo: Uint8Array.from(s.objeto, (k) => TIPOS_SOLIDO.indexOf(s.objetos[k]!.tipo)),
    aristas: s.aristas,
    caja,
  };
}

export const tipoDe = (k: number): TipoSolido => TIPOS_SOLIDO[k] ?? "losa";

// ─── La cámara ──────────────────────────────────────────────────────────────────────────────────

export interface Margenes {
  arriba: number;
  derecha: number;
  abajo: number;
  izquierda: number;
}

/** Axonometría: el punto P va al píxel (cx + k·P·derecha, cy − k·P·arriba); `fondo`, lo cerca que está de quien mira. */
export interface Encuadre {
  derecha: [number, number, number];
  arriba: [number, number, number];
  fondo: [number, number, number];
  k: number;
  cx: number;
  cy: number;
  /** El menor y el mayor `P·fondo`. */
  cerca: [number, number];
}

const ALZADA = (24 * Math.PI) / 180;
const punto = (a: readonly number[], x: number, y: number, z: number) => a[0]! * x + a[1]! * y + a[2]! * z;

/**
 * La estructura entera dentro de w × h px menos los márgenes, centrada en lo que queda. Se mira desde
 * una esquina, con el lado largo del edificio más de frente que el corto.
 */
export function encuadrar(e: Pick<Estampa, "triangulos" | "caja">, w: number, h: number, m: Margenes): Encuadre {
  const [x0, y0, z0, x1, y1, z1] = e.caja;
  const az = ((y1 - y0 > x1 - x0 ? -28 : -62) * Math.PI) / 180;
  const [ca, sa, ce, se] = [Math.cos(az), Math.sin(az), Math.cos(ALZADA), Math.sin(ALZADA)];
  const derecha: Encuadre["derecha"] = [-sa, ca, 0];
  const arriba: Encuadre["arriba"] = [-se * ca, -se * sa, ce];
  const fondo: Encuadre["fondo"] = [ce * ca, ce * sa, se];
  let [a0, a1, b0, b1, c0, c1] = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
  const mirar = (x: number, y: number, z: number) => {
    const a = punto(derecha, x, y, z);
    const b = punto(arriba, x, y, z);
    const c = punto(fondo, x, y, z);
    a0 = Math.min(a0, a);
    a1 = Math.max(a1, a);
    b0 = Math.min(b0, b);
    b1 = Math.max(b1, b);
    c0 = Math.min(c0, c);
    c1 = Math.max(c1, c);
  };
  const t = e.triangulos;
  if (t.length) for (let i = 0; i < t.length; i += 3) mirar(t[i]!, t[i + 1]!, t[i + 2]!);
  else for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) mirar(x, y, z);
  const util = [Math.max(1, w - m.izquierda - m.derecha), Math.max(1, h - m.arriba - m.abajo)] as const;
  const k = Math.min(util[0] / Math.max(a1 - a0, 1e-6), util[1] / Math.max(b1 - b0, 1e-6));
  return { derecha, arriba, fondo, k, cx: m.izquierda + util[0] / 2 - (k * (a0 + a1)) / 2, cy: m.arriba + util[1] / 2 + (k * (b0 + b1)) / 2, cerca: [c0, c1] };
}

export const proyectar = (q: Encuadre, x: number, y: number, z: number): [number, number] => [q.cx + q.k * punto(q.derecha, x, y, z), q.cy - q.k * punto(q.arriba, x, y, z)];

export interface MarcaNivel {
  id: string;
  cota: number;
  x: number;
  y: number;
}

/**
 * Las cotas de las plantas junto a la esquina derecha del edificio. Si dos quedan a menos de `paso` px
 * (muchas plantas, un escalón), se salta la de abajo; la más alta y la más baja están siempre.
 */
export function marcasNiveles(e: Pick<Estampa, "niveles" | "caja">, q: Encuadre, paso = 18): MarcaNivel[] {
  const [x0, y0, , x1, y1] = e.caja;
  // La esquina de la caja más a la derecha en la pantalla
  const [ex, ey] = [q.derecha[0] >= 0 ? x1 : x0, q.derecha[1] >= 0 ? y1 : y0];
  const todas = e.niveles.map((n) => {
    const [x, y] = proyectar(q, ex, ey, n.cota);
    return { ...n, x, y };
  });
  todas.sort((a, b) => a.y - b.y);
  const r: MarcaNivel[] = [];
  const ultima = todas.at(-1);
  for (const n of todas) {
    const previa = r.at(-1);
    if (previa && n.y - previa.y < paso) continue;
    if (n !== ultima && ultima && r.length && ultima.y - n.y < paso) continue;
    r.push(n);
  }
  return r;
}
