/**
 * Fase EP4 (`docs/fem3d/encepados.md` §9): el encepado corrido de un muro, como dato, y dónde van sus
 * micropilotes.
 *
 * `armado.encepadosCorridos.<muro>`: una viga de hormigón bajo todo el muro (también bajo sus puertas) con
 * los micropilotes repartidos: en una fila, en dos enfrentadas o al tresbolillo. Fuera del modelo, como el
 * encepado de un pilar; el micropilote es el de la obra (`armado.micropilote`).
 *
 * **Dónde van** (`colocarMicropilotes`): uno en cada esquina, en cada encuentro con otro muro, bajo cada
 * pilar que nace en él, en cada extremo y junto a cada jamba de una puerta; entre ellos, a no más de la
 * separación. Con dos filas (o al tresbolillo), cada tramo lleva los suyos, retirados de la esquina para que
 * no se junten con los del otro. Cada micropilote (o pareja) lleva el trozo de muro hasta la mitad de la
 * distancia al siguiente: un `modulo`.
 *
 * Los lados son los de la zapata corrida: y = 0 en el eje del muro, positiva hacia su derecha.
 *
 * Puro: lo usan las comprobaciones y el dibujo. m; mm en barras.
 */
import type { Muro, Vec2 } from "../compilador/fisico.ts";
import { DIAMETROS } from "./armado.ts";
import type { BarrasEncepado } from "./armadoEncepados.ts";
import { CARAS_MURO, type CaraMuro } from "./armadoMuros.ts";
import { minEdgeDistance } from "./concreta/lib/calculations/pileCap.ts";
import { erroresFijas } from "./fijas.ts";
import { contactosMuros, cortesMuros, type ContactoMuros, type ExtremoMuro, type MuroCorrida } from "./juntasMuros.ts";
import { plantaCorrida, type CortesCorrida } from "./plantaCorrida.ts";

export const FILAS_CORRIDO = [1, "tresbolillo", 2] as const;
export type FilasCorrido = (typeof FILAS_CORRIDO)[number];
/** EP-e: la separación máxima bajo un muro, m (criterio de obra, del usuario). */
export const SEPARACION_MAXIMA = 2.5;

export interface EncepadoCorrido {
  /** Una fila bajo el eje, dos enfrentadas o al tresbolillo (uno a cada lado, alternos). */
  filas?: FilasCorrido;
  /** m, como mucho, a lo largo del muro: entre micropilotes seguidos o, con dos filas, entre parejas. */
  separacion?: number;
  /** m, entre las dos filas. */
  entreFilas?: number;
  /** Canto, m. */
  h?: number;
  /** El lado de la medianera: el encepado acaba en la cara del muro y los micropilotes se retiran de ella. */
  lindero?: CaraMuro;
  /** EP-i: la solera (o un forjado a la altura de la base) se lleva el empuje horizontal; si no, va a los micropilotes. */
  solera?: boolean;
  /** Su hormigón; sin él, el de `obra.materiales.zapatas`. */
  material?: string;
  /** Tierras sobre lo que sobresale del muro, m. */
  tierras?: number;
  /** Las barras a lo largo, abajo y arriba (las de todo el ancho). */
  inferior?: { diametro: number; n: number };
  superior?: { diametro: number; n: number };
  /** A través del muro, sobre cada micropilote que no va bajo el eje: las de abajo y, si tira, las de arriba. */
  transversal?: { diametro: number; n: number; superior?: number };
  cercos?: { diametro: number; separacion: number; ramas?: number };
  /** Las horizontales de las caras laterales. */
  caras?: BarrasEncepado;
  /** Las rutas de lo que ha puesto el usuario (`fijas.ts`). */
  fijas?: string[];
}

export type DisposicionCorrido = EncepadoCorrido & { filas: FilasCorrido; separacion: number };
export type EncepadoCorridoCompleto = DisposicionCorrido & Required<Pick<EncepadoCorrido, "h" | "inferior" | "superior" | "cercos" | "caras">>;

/** Los pilares y los muros de un armado que van sobre micropilotes: no llevan zapata. */
export const idsEnEncepado = (a: { encepados?: Record<string, unknown>; encepadosCorridos?: Record<string, unknown> } | undefined): string[] => [...Object.keys(a?.encepados ?? {}), ...Object.keys(a?.encepadosCorridos ?? {})];

export const disposicionCorrido = (e: EncepadoCorrido | undefined): e is DisposicionCorrido => !!e && e.filas !== undefined && e.separacion !== undefined && (e.filas === 1 || e.entreFilas !== undefined);
export const encepadoCorridoCompleto = (e: EncepadoCorrido | undefined): e is EncepadoCorridoCompleto => disposicionCorrido(e) && e.h !== undefined && !!e.inferior && !!e.superior && !!e.cercos && !!e.caras;

const metros = (x: number) => x.toFixed(2).replace(".", ",");
const num = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;

/** «tresbolillo, cada 1,50 m como mucho · filas a 0,60 · canto 0,60 · inf. 4Ø16 · sup. 4Ø16 · cØ12/200». */
export function textoEncepadoCorrido(e: EncepadoCorrido, micropilotes?: number): string {
  const p: string[] = [];
  if (micropilotes !== undefined) p.push(`${micropilotes} micropilotes`);
  if (e.filas !== undefined) p.push(`${e.filas === 1 ? "una fila" : e.filas === 2 ? "dos filas" : "al tresbolillo"}${e.separacion !== undefined ? ` a ${metros(e.separacion)} m como mucho` : ""}${e.filas !== 1 && e.entreFilas !== undefined ? `, filas a ${metros(e.entreFilas)}` : ""}`);
  if (e.h !== undefined) p.push(`canto ${metros(e.h)}`);
  if (e.inferior) p.push(`inf. ${e.inferior.n}Ø${e.inferior.diametro}`);
  if (e.superior) p.push(`sup. ${e.superior.n}Ø${e.superior.diametro}`);
  if (e.transversal) p.push(`transv. ${e.transversal.n}Ø${e.transversal.diametro}${e.transversal.superior ? ` (arriba ${e.transversal.superior})` : ""} en cada uno`);
  if (e.cercos) p.push(`cØ${e.cercos.diametro}/${e.cercos.separacion}${e.cercos.ramas && e.cercos.ramas !== 2 ? ` de ${e.cercos.ramas} ramas` : ""}`);
  if (e.caras) p.push(`caras Ø${e.caras.diametro}/${e.caras.separacion}`);
  return p.join(" · ");
}

/** Lo que no vale de un encepado corrido, en palabras. */
export function erroresEncepadoCorrido(e: EncepadoCorrido): string[] {
  if (!e || typeof e !== "object") return ["no es un encepado corrido"];
  const r = erroresFijas(e);
  if (e.filas !== undefined && !FILAS_CORRIDO.includes(e.filas)) r.push(`las filas «${String(e.filas)}» no valen (1, 2 o tresbolillo)`);
  for (const [k, v, min, max] of [["la separación", e.separacion, 0.3, 6], ["la distancia entre filas", e.entreFilas, 0.2, 4], ["el canto h", e.h, 0.3, 4], ["las tierras", e.tierras, 0, 15]] as const) if (v !== undefined && !num(v, min, max)) r.push(`${k} ${String(v)} no vale (m, entre ${min} y ${max})`);
  if (e.lindero !== undefined && !CARAS_MURO.includes(e.lindero)) r.push("el lindero tiene que ser izquierda o derecha");
  if (e.solera !== undefined && typeof e.solera !== "boolean") r.push("solera es sí o no");
  const diam = (d: unknown, que: string) => {
    if (!DIAMETROS.includes(d as number)) r.push(`${que}: Ø${String(d)} no es un diámetro de barra (${DIAMETROS.join(", ")})`);
  };
  const entero = (n: unknown, que: string, min: number) => {
    if (!(Number.isInteger(n) && (n as number) >= min && (n as number) <= 60)) r.push(`${que}: ${String(n)} barras no vale (un entero entre ${min} y 60)`);
  };
  for (const [b, que] of [[e.inferior, "las barras de abajo"], [e.superior, "las barras de arriba"], [e.transversal, "las transversales"]] as const)
    if (b) {
      diam(b.diametro, que);
      entero(b.n, que, que === "las transversales" ? 1 : 2);
    }
  if (e.transversal?.superior !== undefined) entero(e.transversal.superior, "las transversales de arriba", 0);
  for (const [b, que] of [[e.cercos, "los cercos"], [e.caras, "la armadura de las caras"]] as const)
    if (b) {
      diam(b.diametro, que);
      if (!num(b.separacion, 20, 1000)) r.push(`${que}: la separación ${String(b.separacion)} no vale (mm, entre 20 y 1000)`);
    }
  if (e.cercos?.ramas !== undefined && !(Number.isInteger(e.cercos.ramas) && e.cercos.ramas >= 2 && e.cercos.ramas <= 12)) r.push(`los cercos: ${String(e.cercos.ramas)} ramas no vale (un entero entre 2 y 12)`);
  return r;
}

// ─── Dónde van ──────────────────────────────────────────────────────────────────────────────────

/** Lo de un encuentro con otro muro, en las estaciones del suyo. */
export interface JuntaEncepado {
  otro: string;
  s: number;
  extremo?: ExtremoMuro;
  /** En ese extremo no pone micropilote: su carga va al que hay en el otro muro, en esa estación. */
  va?: number;
  /** En ese extremo, los micropilotes se retiran esto del encuentro, m. */
  retira?: number;
  /** En esa estación va un micropilote que lleva también lo del otro. */
  recibe?: true;
  /** En la esquina de dos muros con lindero: dónde va el micropilote común. */
  P?: Vec2;
}

/** Un muro, con lo que decide dónde van sus micropilotes. */
export interface MuroEncepado {
  id: string;
  puntos: readonly Vec2[];
  espesor: number;
  /** Las puertas: huecos que llegan a la base, [desde, hasta] en su eje. */
  puertas: readonly (readonly [number, number])[];
  /** Los pilares que nacen en su base, por su estación. */
  pilares: readonly number[];
  juntas?: readonly JuntaEncepado[];
}

export interface MicropiloteCorrido {
  P: Vec2;
  s: number;
  /** El tramo del muro, desde 0. */
  tramo: number;
  /** Lo que se separa del eje, m. */
  y: number;
}

/** Los micropilotes que llevan juntos un trozo de muro. */
export interface ModuloCorrido {
  tramo: number;
  /** Los trozos del eje que carga, [desde, hasta], m (dos en la esquina en que se cierra un muro). */
  trozos: [number, number][];
  /** Índices en `micropilotes`; ninguno si su carga va al de otro muro. */
  micropilotes: number[];
  s: number;
  va?: { muro: string; s: number };
}

export interface PlantaEncepadoCorrido {
  micropilotes: MicropiloteCorrido[];
  modulos: ModuloCorrido[];
  /** Las filas: su distancia al eje, m. */
  filas: number[];
  /** Los bordes del encepado respecto al eje, m, y su ancho. */
  y0: number;
  y1: number;
  b: number;
  /** Del eje de un micropilote al borde. */
  borde: number;
  /** Lo que sale por cada extremo libre del muro, m. */
  sale: [number, number];
  /** Los tramos del eje: dónde empieza cada uno y su largo. */
  tramos: { s0: number; largo: number; A: Vec2; u: Vec2 }[];
}

/** La distancia mínima entre micropilotes, m: 3 diámetros, 75 cm y las placas sin tocarse, a 5 cm (la de `armar/encepados.ts`). */
const minimaEntre = (perforacion: number, placa = 0): number => Math.ceil(Math.max(3 * perforacion, 750, placa + 50) / 50 - 1e-9) / 20;
const arriba5 = (x: number) => Math.ceil(x * 20 - 1e-6) / 20;

/** Las filas y los bordes de un encepado corrido, sin colocar nada. */
export function seccionCorrido(espesor: number, e: Pick<EncepadoCorrido, "filas" | "entreFilas" | "lindero">, perforacion: number, placa?: number): { filas: number[]; y0: number; y1: number; b: number; borde: number } {
  const borde = Math.max(minEdgeDistance(perforacion), (placa ?? 0) / 2 + 50) / 1000;
  const a = e.filas === 1 || e.filas === undefined ? 0 : (e.entreFilas ?? 0);
  const t = espesor / 2;
  if (e.lindero) {
    const y = -t + borde;
    // Una fila que cabe bajo el eje, bajo el eje
    const filas = a > 0 ? [y, y + a] : [Math.max(0, y)];
    const y1 = -t + arriba5(Math.max(filas[filas.length - 1]! + borde, t + 0.05) + t);
    const r = { filas, y0: -t, y1, b: y1 + t, borde };
    return e.lindero === "izquierda" ? r : { ...r, filas: filas.map((x) => -x).reverse(), y0: -y1, y1: t };
  }
  const b = arriba5(Math.max(a + 2 * borde, espesor + 0.1));
  return { filas: a > 0 ? [-a / 2, a / 2] : [0], y0: -b / 2, y1: b / 2, b, borde };
}

function tramosDe(puntos: readonly Vec2[]): { s0: number; largo: number; A: Vec2; u: Vec2 }[] {
  const r: { s0: number; largo: number; A: Vec2; u: Vec2 }[] = [];
  let s0 = 0;
  for (let i = 0; i + 1 < puntos.length; i++) {
    const [A, B] = [puntos[i]!, puntos[i + 1]!];
    const largo = Math.hypot(B[0] - A[0], B[1] - A[1]);
    r.push({ s0, largo, A: [A[0], A[1]], u: largo > 0 ? [(B[0] - A[0]) / largo, (B[1] - A[1]) / largo] : [1, 0] });
    s0 += largo;
  }
  return r;
}

/** Lo que se retiran de una esquina (de ángulo interior φ) las filas a ±a/2 para no quedar a menos de `minima`. */
const retiroEsquina = (minima: number, a: number, cosGiro: number): number => {
  // φ/2, con el giro del eje θ: φ = 180° − θ
  const medio = (Math.PI - Math.acos(Math.max(-1, Math.min(1, cosGiro)))) / 2;
  return (minima / 2 + (a / 2) * Math.cos(medio)) / Math.max(0.2, Math.sin(medio));
};

/** El corte de dos rectas p + t·u y q + r·v; null si van paralelas. */
function corte(p: Vec2, u: Vec2, q: Vec2, v: Vec2): Vec2 | null {
  const cr = u[0] * v[1] - u[1] * v[0];
  if (Math.abs(cr) < 1e-9) return null;
  const t = ((q[0] - p[0]) * v[1] - (q[1] - p[1]) * v[0]) / cr;
  return [p[0] + t * u[0], p[1] + t * u[1]];
}

/** Coloca los micropilotes de un encepado corrido; null si el muro no tiene largo. */
export function colocarMicropilotes(w: MuroEncepado, e: DisposicionCorrido, perforacion: number, placa?: number): PlantaEncepadoCorrido | null {
  const tramos = tramosDe(w.puntos);
  const L = tramos.reduce((x, t) => x + t.largo, 0);
  if (!(L > 0)) return null;
  const sec = seccionCorrido(w.espesor, e, perforacion, placa);
  const minima = minimaEntre(perforacion, placa);
  const [p0, pz] = [w.puntos[0]!, w.puntos[w.puntos.length - 1]!];
  const cerrado = tramos.length > 2 && Math.hypot(pz[0] - p0[0], pz[1] - p0[1]) <= 1e-9;
  const juntas = w.juntas ?? [];
  const enExtremo = (x: ExtremoMuro) => juntas.find((j) => j.extremo === x);
  const t2 = w.espesor / 2;
  const sale: [number, number] = [cerrado || enExtremo("inicio") ? 0 : Math.max(0, sec.borde - t2), cerrado || enExtremo("fin") ? 0 : Math.max(0, sec.borde - t2)];
  const planta = (micropilotes: MicropiloteCorrido[], modulos: ModuloCorrido[]): PlantaEncepadoCorrido => ({ micropilotes, modulos, ...sec, sale, tramos });
  const en = (i: number, s: number, y: number): Vec2 => {
    const t = tramos[i]!;
    const a = s - t.s0;
    return [t.A[0] + a * t.u[0] + y * t.u[1], t.A[1] + a * t.u[1] - y * t.u[0]];
  };
  // Las jambas: en cada machón entre puertas, uno a cada lado, o uno en medio si no caben
  const jambas = (a: number, b: number): number[] => {
    const ps = w.puertas.filter(([x, y]) => y > a + 1e-6 && x < b - 1e-6).map(([x, y]) => [Math.max(a, x), Math.min(b, y)] as const).sort((x, y) => x[0] - y[0]);
    if (!ps.length) return [];
    const r: number[] = [];
    let desde = a;
    const machon = (x: number, y: number, izq: boolean, der: boolean) => {
      if (!(y - x > 1e-6)) return;
      if (y - x < minima + w.espesor && izq && der) r.push((x + y) / 2);
      else {
        if (izq) r.push(Math.min(x + t2, (x + y) / 2));
        if (der) r.push(Math.max(y - t2, (x + y) / 2));
      }
    };
    for (const [x, y] of ps) {
      machon(desde, x, desde > a + 1e-9, true);
      desde = Math.max(desde, y);
    }
    machon(desde, b, true, false);
    return r;
  };
  /** Los puntos obligados que no se pisan (los primeros mandan) y, entre ellos, a no más de la separación. */
  const repartir = (obligados: readonly number[], cerca: number, paso: number): number[] => {
    const r: number[] = [];
    for (const s of obligados) if (!r.some((x) => Math.abs(x - s) < cerca - 1e-6)) r.push(s);
    r.sort((x, y) => x - y);
    return r.flatMap((s, i) => {
      if (!i) return [s];
      const a = r[i - 1]!;
      const n = Math.max(1, Math.ceil((s - a) / paso - 1e-6));
      return Array.from({ length: n }, (_, k) => (k === n - 1 ? s : a + ((k + 1) * (s - a)) / n));
    });
  };
  const micropilotes: MicropiloteCorrido[] = [];
  const modulos: ModuloCorrido[] = [];

  if (e.filas === 1) {
    const y = sec.filas[0]!;
    const vertices = tramos.slice(1).map((t) => t.s0);
    const ini = enExtremo("inicio");
    const fin = enExtremo("fin");
    const obligados = [
      ...(cerrado ? [0, L] : []),
      ...vertices,
      ...juntas.filter((j) => j.recibe || j.va !== undefined).map((j) => j.s),
      ...(!cerrado ? [ini ? Math.min(L / 2, ini.va !== undefined || ini.recibe ? 0 : (ini.retira ?? 0)) : Math.min(t2, L / 2), fin ? Math.max(L / 2, L - (fin.va !== undefined || fin.recibe ? 0 : (fin.retira ?? 0))) : Math.max(L - t2, L / 2)] : []),
      ...w.pilares,
      ...jambas(0, L),
    ];
    const ss = repartir(obligados, minima, e.separacion);
    if (cerrado) ss.pop(); // el del cierre es el primero
    ss.forEach((s, i) => {
      const a = i ? (ss[i - 1]! + s) / 2 : cerrado ? (ss[ss.length - 1]! + L) / 2 : 0;
      const b = i < ss.length - 1 ? (s + ss[i + 1]!) / 2 : cerrado ? (s + L) / 2 : L;
      const trozos: [number, number][] = cerrado && i === 0 ? [[a, L], [0, b]] : [[a, b]];
      let k = tramos.findIndex((t) => s <= t.s0 + t.largo + 1e-9);
      if (k < 0) k = tramos.length - 1;
      const j = juntas.find((x) => Math.abs(x.s - s) < 1e-6 && (x.va !== undefined || x.recibe));
      if (j?.va !== undefined) {
        modulos.push({ tramo: k, trozos, micropilotes: [], s, va: { muro: j.otro, s: j.va } });
        return;
      }
      // En un quiebro, donde se cortan las dos rectas de la fila
      const q = cerrado && i === 0 ? { a: tramos.length - 1, c: 0 } : Math.abs(s - (tramos[k]!.s0 + tramos[k]!.largo)) < 1e-9 && k < tramos.length - 1 ? { a: k, c: k + 1 } : null;
      const P = j?.P ?? (q && y ? (corte(en(q.a, tramos[q.a]!.s0 + tramos[q.a]!.largo, y), tramos[q.a]!.u, en(q.c, tramos[q.c]!.s0, y), tramos[q.c]!.u) ?? en(k, s, y)) : en(k, s, y));
      modulos.push({ tramo: k, trozos, micropilotes: [micropilotes.length], s });
      micropilotes.push({ P, s, tramo: k, y });
    });
    return planta(micropilotes, modulos);
  }

  const a = e.entreFilas ?? 0;
  const alternos = e.filas === "tresbolillo";
  // Al tresbolillo, los seguidos van en diagonal y los de la misma fila, a dos pasos
  const paso = alternos ? Math.max(minima / 2, Math.sqrt(Math.max(0, minima * minima - a * a))) : minima;
  tramos.forEach((t, i) => {
    if (!(t.largo > 1e-9)) return;
    const [s0, s1] = [t.s0, t.s0 + t.largo];
    const retiro = (otro: { u: Vec2 } | undefined, x: ExtremoMuro): number => {
      if (otro) return retiroEsquina(minima, a, otro.u[0] * t.u[0] + otro.u[1] * t.u[1]);
      return enExtremo(x)?.retira ?? t2;
    };
    const r0 = retiro(i ? tramos[i - 1] : cerrado ? tramos[tramos.length - 1] : undefined, "inicio");
    const r1 = retiro(i < tramos.length - 1 ? tramos[i + 1] : cerrado ? tramos[0] : undefined, "fin");
    const [e0, e1] = [s0 + r0, s1 - r1];
    let ss: number[];
    if (e1 - e0 < paso - 1e-6) ss = [Math.max(s0, Math.min(s1, (e0 + e1) / 2))];
    else ss = repartir([e0, e1, ...[...w.pilares, ...juntas.filter((j) => j.recibe).map((j) => j.s), ...jambas(s0, s1)].filter((s) => s > e0 && s < e1)], paso, e.separacion);
    if (alternos && ss.length > 1) {
      // De dos en dos: uno de más en el hueco mayor si salen impares
      if (ss.length % 2) {
        let k = 1;
        for (let j = 2; j < ss.length; j++) if (ss[j]! - ss[j - 1]! > ss[k]! - ss[k - 1]! + 1e-9) k = j;
        if (ss[k]! - ss[k - 1]! >= 2 * paso - 1e-6) ss.splice(k, 0, (ss[k - 1]! + ss[k]!) / 2);
        else {
          // No cabe: todos a partes iguales, con uno más si entra o con uno menos
          const n = (e1 - e0) / ss.length >= paso - 1e-6 ? ss.length + 1 : ss.length - 1;
          ss = Array.from({ length: n }, (_, j) => e0 + (j * (e1 - e0)) / (n - 1));
        }
      }
      for (let j = 0; j < ss.length; j += 2) {
        const desde = j ? (ss[j - 1]! + ss[j]!) / 2 : s0;
        const hasta = j + 2 < ss.length ? (ss[j + 1]! + ss[j + 2]!) / 2 : s1;
        modulos.push({ tramo: i, trozos: [[desde, hasta]], micropilotes: [micropilotes.length, micropilotes.length + 1], s: (ss[j]! + ss[j + 1]!) / 2 });
        for (const [k, y] of sec.filas.entries()) micropilotes.push({ P: en(i, ss[j + k]!, y), s: ss[j + k]!, tramo: i, y });
      }
      return;
    }
    ss.forEach((s, j) => {
      modulos.push({ tramo: i, trozos: [[j ? (ss[j - 1]! + s) / 2 : s0, j < ss.length - 1 ? (s + ss[j + 1]!) / 2 : s1]], micropilotes: [micropilotes.length, micropilotes.length + 1], s });
      for (const y of sec.filas) micropilotes.push({ P: en(i, s, y), s, tramo: i, y });
    });
  });
  return planta(micropilotes, modulos);
}

/** La distancia entre los dos más próximos, m. */
export function masProximos(l: readonly { P: Vec2 }[]): number {
  let r = Infinity;
  for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) r = Math.min(r, Math.hypot(l[i]!.P[0] - l[j]!.P[0], l[i]!.P[1] - l[j]!.P[1]));
  return r;
}

// ─── Los encuentros entre muros ─────────────────────────────────────────────────────────────────

/** Los de cada muro con los otros que llevan encepado corrido, y los que no se unen así. */
export function juntasEncepados(muros: readonly { id: string; puntos: readonly Vec2[]; espesor: number }[], encepados: Readonly<Record<string, Pick<EncepadoCorrido, "filas" | "entreFilas" | "lindero">>>, perforacion: number, placa?: number): { juntas: Map<string, JuntaEncepado[]>; sueltas: Extract<ContactoMuros, { tipo: "otro" }>[] } {
  const juntas = new Map<string, JuntaEncepado[]>();
  const sueltas: Extract<ContactoMuros, { tipo: "otro" }>[] = [];
  const suyos = muros.filter((w) => encepados[w.id]);
  const porId = new Map(suyos.map((w) => [w.id, w]));
  const poner = (id: string, j: JuntaEncepado) => juntas.set(id, [...(juntas.get(id) ?? []), j]);
  const minima = minimaEntre(perforacion, placa);
  const largo = (id: string) => tramosDe(porId.get(id)!.puntos).reduce((x, t) => x + t.largo, 0);
  const sx = (id: string, x: ExtremoMuro) => (x === "inicio" ? 0 : largo(id));
  const una = (id: string) => (encepados[id]!.filas ?? 1) === 1;
  for (const c of contactosMuros(suyos)) {
    if (c.tipo === "otro") {
      sueltas.push(c);
      continue;
    }
    if (c.tipo === "esquina") {
      const [a, b] = c.a.muro < c.b.muro ? [c.a, c.b] : [c.b, c.a];
      const [A, B] = [porId.get(a.muro)!, porId.get(b.muro)!];
      const [ta, tb] = [tramosDe(A.puntos), tramosDe(B.puntos)];
      const [ua, ub] = [ta[a.extremo === "inicio" ? 0 : ta.length - 1]!, tb[b.extremo === "inicio" ? 0 : tb.length - 1]!];
      if (una(a.muro) && una(b.muro)) {
        // Uno común, en el primero; con lindero, donde se cortan sus filas
        const [ya, yb] = [seccionCorrido(A.espesor, encepados[a.muro]!, perforacion, placa).filas[0]!, seccionCorrido(B.espesor, encepados[b.muro]!, perforacion, placa).filas[0]!];
        const fila = (t: { A: Vec2; u: Vec2 }, y: number): Vec2 => [t.A[0] + y * t.u[1], t.A[1] - y * t.u[0]];
        const P = ya || yb ? corte(fila(ua, ya), ua.u, fila(ub, yb), ub.u) : null;
        poner(a.muro, { otro: b.muro, s: sx(a.muro, a.extremo), extremo: a.extremo, recibe: true, ...(P ? { P } : {}) });
        poner(b.muro, { otro: a.muro, s: sx(b.muro, b.extremo), extremo: b.extremo, va: sx(a.muro, a.extremo) });
        continue;
      }
      // El giro del eje, yendo de uno a otro
      const [fa, fb] = [a.extremo === "fin" ? 1 : -1, b.extremo === "inicio" ? 1 : -1];
      const cos = fa * fb * (ua.u[0] * ub.u[0] + ua.u[1] * ub.u[1]);
      const e = Math.max(encepados[a.muro]!.entreFilas ?? 0, encepados[b.muro]!.entreFilas ?? 0);
      const retira = retiroEsquina(minima, e, cos);
      poner(a.muro, { otro: b.muro, s: sx(a.muro, a.extremo), extremo: a.extremo, retira });
      poner(b.muro, { otro: a.muro, s: sx(b.muro, b.extremo), extremo: b.extremo, retira });
      continue;
    }
    const [p, q] = [c.pasa.muro, c.llega.muro];
    const tp = tramosDe(porId.get(p)!.puntos).filter((t) => t.largo > 1e-9)[c.pasa.tramo]!;
    const s = tp.s0 + c.pasa.s;
    if (una(p) && una(q)) {
      poner(p, { otro: q, s, recibe: true });
      poner(q, { otro: p, s: sx(q, c.llega.extremo), extremo: c.llega.extremo, va: s });
      continue;
    }
    // El que llega se retira de la fila más separada del que pasa
    const y = Math.max(...seccionCorrido(porId.get(p)!.espesor, encepados[p]!, perforacion, placa).filas.map(Math.abs));
    poner(q, { otro: p, s: sx(q, c.llega.extremo), extremo: c.llega.extremo, retira: y + minima });
  }
  return { juntas, sueltas };
}

/** Las puertas de un muro: los huecos que llegan a su base. */
export const puertasDe = (w: Pick<Muro, "huecos">): [number, number][] => (w.huecos ?? []).filter((h) => h.z0 <= 0.05).map((h) => [h.desde, h.hasta]);

/** El contorno en planta de unos encepados corridos, unidos en sus esquinas y encuentros: los anillos y los trozos de cada tramo. */
export function contornosEncepados(muros: readonly { id: string; puntos: readonly Vec2[]; espesor: number; planta: PlantaEncepadoCorrido }[]): Map<string, ReturnType<typeof plantaCorrida>> {
  const con: MuroCorrida[] = muros.map(({ id, puntos, espesor, planta: p }) => {
    // Los extremos libres, alargados lo que sale el encepado
    const ps = puntos.map((x): Vec2 => [x[0], x[1]]);
    const [a, z] = [p.tramos[0]!, p.tramos[p.tramos.length - 1]!];
    ps[0] = [ps[0]![0] - p.sale[0] * a.u[0], ps[0]![1] - p.sale[0] * a.u[1]];
    ps[ps.length - 1] = [ps[ps.length - 1]![0] + p.sale[1] * z.u[0], ps[ps.length - 1]![1] + p.sale[1] * z.u[1]];
    const v = [-p.y0 - espesor / 2, p.y1 - espesor / 2] as const;
    return { id, puntos: ps, espesor, vuelos: p.tramos.filter((t) => t.largo > 1e-9).map(() => v) };
  });
  const cortes: Map<string, CortesCorrida> = cortesMuros(con);
  return new Map(con.map((w) => [w.id, plantaCorrida(w.puntos, w.espesor, w.vuelos, cortes.get(w.id) ?? {})]));
}
