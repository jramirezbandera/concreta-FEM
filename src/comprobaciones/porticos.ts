/**
 * Fase CO6 (`docs/fem3d/comprobaciones.md` §8.13): los pórticos, para el despiece de las vigas. Un
 * pórtico es una alineación de vigas de una planta: las que se siguen una a otra por un extremo, con
 * la misma dirección. Se da con sus apoyos y sus vanos en una sola coordenada x a lo largo de él (m),
 * de izquierda a derecha en planta (o de abajo arriba, si va según Y).
 *
 * Sólo ordena lo que ya dicen el modelo y `Consultas.viga` (los apoyos de cada viga con sus caras y
 * sus vanos entre ellas): no hay ningún número de cálculo. Lo usan el despiece
 * (`despieceVigas.ts`) y el dibujo del pórtico de Resultados · Comprobación.
 */
import type { ApoyoPieza, Consultas } from "../compilador/consultas.ts";
import type { ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { formaSeccion } from "../secciones/forma.ts";
import { DATOS_ARMADO, DIAMETROS, type DatosArmado } from "./armado.ts";
import { COT_THETA_CORTANTE } from "./concreta/data/factors.ts";
import { getFyd } from "./concreta/data/materials.ts";
import { computeAnchorage, fctmAdherencia } from "./concreta/lib/calculations/rcSlabs.ts";
import type { DatosDespiece } from "./despieceVigas.ts";

/** Dos extremos de viga son el mismo punto a menos de esto, m. */
export const EXTREMOS_JUNTOS = 0.05;
/** Dos vigas se siguen si su dirección cambia menos que esto en la unión, grados. */
export const GIRO_MAXIMO_PORTICO = 10;
/** Unidas por el mismo pilar sin acabar en el mismo punto (enrasadas a caras distintas): lo que pueden estar desplazadas de lado, m. */
export const DESPLAZAMIENTO_MAXIMO = 0.6;

export interface ApoyoPortico {
  /** El pilar, el muro, el apoyo o la viga en que se apoya. */
  objeto: string;
  tipo: ApoyoPieza["tipo"];
  /** Su eje y sus caras a lo largo del pórtico, m. */
  eje: number;
  caras: [number, number];
  /** En una viga inclinada, lo que mide de verdad, en planta: entre sus caras hay más, porque van a lo largo de la viga. */
  ancho?: number;
  /** De qué es un pilar o una viga que no es de hormigón. */
  material?: "acero" | "madera" | "general";
}

export interface VanoPortico {
  /** «V3/0»: la clave de su comprobación. */
  clave: string;
  viga: string;
  /** Su índice en los vanos de su viga. */
  vano: number;
  /** La viga se dibujó en sentido contrario al del pórtico: su inicio queda a la derecha. */
  invertida: boolean;
  /** Las caras de sus apoyos (o el extremo libre de un voladizo), m. */
  desde: number;
  hasta: number;
  /** El apoyo de cada lado (su índice en `apoyos`); null, un extremo libre. */
  apoyos: [number | null, number | null];
  seccion: string;
  /** Si es de hormigón y rectangular (lo que se arma): b y h, mm, y fck, MPa. */
  geometria?: { b: number; h: number; fck: number };
  /** El canto de su sección, mm (de cualquier material), y de qué es si no es de hormigón. */
  canto?: number;
  material?: "acero" | "madera" | "general";
  /** El grueso de las alas de un perfil en I o en U, mm: se ven de lado. */
  alas?: number;
}

export interface Portico {
  /** Los ids de sus vigas, en su orden, unidos con «+». */
  id: string;
  planta: string;
  /** «P1 – P2 – P3»: sus apoyos. */
  nombre: string;
  vigas: { id: string; invertida: boolean; x: [number, number] }[];
  apoyos: ApoyoPortico[];
  vanos: VanoPortico[];
  /** De la cara de fuera de su primer apoyo (o su extremo) a la del último, m. */
  x: [number, number];
  /** Donde una viga en polilínea cambia de dirección (se dibuja estirada), m. */
  quiebros: number[];
  /** Si algún trozo va inclinado (bajo un faldón, con una rampa): los de cada pendiente (+, sube hacia la derecha). Su x es el largo real. */
  pendientes?: { x: [number, number]; pendiente: number }[];
}

/** Menos pendiente que esto es una viga horizontal. */
const SIN_PENDIENTE = 1e-4;
/** Dos trozos seguidos con pendientes más parecidas que esto son el mismo. */
const MISMA_PENDIENTE = 1e-3;

/** Una viga con algún trozo inclinado: su largo real, sus trozos de cada pendiente y de su largo en planta al real. null, si es horizontal. */
function inclinada(q: Consultas, viga: string): { L: number; trozos: { x: [number, number]; pendiente: number }[]; real: (plano: number) => number } | null {
  const trozos: { x: [number, number]; pendiente: number }[] = [];
  const pasos: { p: [number, number]; s: [number, number] }[] = [];
  let p = 0;
  for (const b of q.mapeo.piezas[viga] ?? []) {
    const [s0, , , s3] = q.mapeo.barras[b]!.s;
    const [i, j] = q.modelo.barras![b]!.nudos;
    const dz = q.modelo.nudos[j]!.z - q.modelo.nudos[i]!.z;
    const plano = Math.sqrt(Math.max((s3 - s0) ** 2 - dz ** 2, 0));
    if (plano < 1e-9) continue;
    const u = trozos[trozos.length - 1];
    if (u && Math.abs(u.pendiente - dz / plano) < MISMA_PENDIENTE) u.x[1] = s3;
    else trozos.push({ x: [s0, s3], pendiente: dz / plano });
    pasos.push({ p: [p, p + plano], s: [s0, s3] });
    p += plano;
  }
  if (!trozos.some((t) => Math.abs(t.pendiente) > SIN_PENDIENTE)) return null;
  return {
    L: pasos[pasos.length - 1]!.s[1],
    trozos,
    real: (x) => {
      const t = pasos.find((y) => x <= y.p[1]) ?? pasos[pasos.length - 1]!;
      return t.s[0] + ((x - t.p[0]) * (t.s[1] - t.s[0])) / (t.p[1] - t.p[0]);
    },
  };
}

interface Extremo {
  viga: number;
  /** 0, el primer punto; 1, el último. */
  lado: 0 | 1;
  p: Vec2;
  /** La dirección con que la viga sale por ese extremo. */
  u: Vec2;
  apoyo: string | null;
}

const resta = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
const punto = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1];
const cruz = (a: Vec2, b: Vec2) => a[0] * b[1] - a[1] * b[0];
const unitario = (a: Vec2): Vec2 => {
  const n = Math.hypot(a[0], a[1]);
  return n > 0 ? [a[0] / n, a[1] / n] : [1, 0];
};

/** De qué es el pilar (en el tramo que llega desde abajo) o la viga en que se apoya, si no es de hormigón. */
function materialApoyo(f: Consultas["fisico"], a: ApoyoPieza, planta: string): ApoyoPortico["material"] {
  const p = a.tipo === "pilar" ? f.pilares?.find((x) => x.id === a.objeto) : undefined;
  const id = p ? (p.tramos?.find((t) => t.planta === planta)?.seccion ?? p.seccion) : a.tipo === "viga" ? f.vigas?.find((x) => x.id === a.objeto)?.seccion : undefined;
  const s = f.secciones.find((x) => x.id === id);
  const t = f.materiales.find((x) => x.id === s?.material)?.tipo;
  return t === "hormigon" || t === "fabrica" ? undefined : t;
}

const CACHE = new WeakMap<Consultas, Portico[]>();

/** Todos los pórticos del modelo: cada viga está en uno y sólo en uno. En el orden de la primera viga de cada uno. */
export function porticosDe(q: Consultas): Portico[] {
  const ya = CACHE.get(q);
  if (ya) return ya;
  const f = q.fisico;
  const datos = (f.vigas ?? []).flatMap((v) => {
    const r = q.viga(v.id);
    if (!r.valido) return [];
    // Sin los puntos repetidos: no tienen dirección
    const pts = v.puntos.filter((p, i) => i === 0 || Math.hypot(p[0] - v.puntos[i - 1]![0], p[1] - v.puntos[i - 1]![1]) > 1e-9);
    if (pts.length < 2) return [];
    const acumulado = [0];
    for (let i = 1; i < pts.length; i++) acumulado.push(acumulado[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
    const s = f.secciones.find((x) => x.id === v.seccion);
    const m = s && f.materiales.find((x) => x.id === s.material);
    const geometria = s && m && m.tipo === "hormigon" && s.forma === "rectangular" ? { b: 1000 * s.b, h: 1000 * s.h, fck: m.fck } : undefined;
    const h = s ? formaSeccion(s)?.h : undefined;
    const tipoM = m && m.tipo !== "hormigon" && m.tipo !== "fabrica" ? m.tipo : undefined;
    const material = { ...(h ? { canto: 1000 * h } : {}), ...(tipoM ? { material: tipoM } : {}), ...(s && (s.forma === "I" || (s.forma === "perfil" && (s.serie === "UPN" || s.serie === "2UPN"))) ? { alas: s.perfil.tf } : {}) };
    // Las estaciones de una viga inclinada van en su largo real, y las de sus puntos salen en planta
    const cuesta = inclinada(q, v.id);
    if (cuesta) acumulado.forEach((x, i) => (acumulado[i] = cuesta.real(x)));
    return [{ v, pts, acumulado, material, cuesta, L: cuesta?.L ?? acumulado[acumulado.length - 1]!, apoyos: r.valor.apoyos, vanos: r.valor.vanos, geometria }];
  });

  // ─── Qué extremo sigue a cuál ────────────────────────────────────────────────────────────────
  const extremos: Extremo[] = datos.flatMap((d, viga): Extremo[] => {
    const n = d.pts.length;
    const en = (s: number) => d.apoyos.find((a) => Math.abs(a.s - s) <= EXTREMOS_JUNTOS && a.tipo !== "viga")?.objeto ?? null;
    return [
      { viga, lado: 0, p: d.pts[0]!, u: unitario(resta(d.pts[0]!, d.pts[1]!)), apoyo: en(0) },
      { viga, lado: 1, p: d.pts[n - 1]!, u: unitario(resta(d.pts[n - 1]!, d.pts[n - 2]!)), apoyo: en(d.L) },
    ];
  });
  const coseno = Math.cos((GIRO_MAXIMO_PORTICO * Math.PI) / 180);
  const candidatos: { a: number; b: number; giro: number; d: number }[] = [];
  for (let a = 0; a < extremos.length; a++)
    for (let b = a + 1; b < extremos.length; b++) {
      const [ea, eb] = [extremos[a]!, extremos[b]!];
      if (ea.viga === eb.viga || datos[ea.viga]!.v.planta !== datos[eb.viga]!.v.planta) continue;
      // La otra sigue en la dirección con que ésta sale: sus salientes, opuestos
      const c = -punto(ea.u, eb.u);
      if (c < coseno) continue;
      const sep = resta(eb.p, ea.p);
      const d = Math.hypot(sep[0], sep[1]);
      const juntos = d <= EXTREMOS_JUNTOS;
      const mismoApoyo = ea.apoyo !== null && ea.apoyo === eb.apoyo && Math.abs(cruz(sep, ea.u)) <= DESPLAZAMIENTO_MAXIMO && Math.abs(punto(sep, ea.u)) <= DESPLAZAMIENTO_MAXIMO;
      if (juntos || mismoApoyo) candidatos.push({ a, b, giro: 1 - c, d });
    }
  // Los más alineados, primero; a igual giro, los más juntos (y, si no, por su orden: no depende de nada más)
  candidatos.sort((x, y) => x.giro - y.giro || x.d - y.d || x.a - y.a || x.b - y.b);
  const sigue = new Map<number, number>();
  for (const c of candidatos) {
    if (sigue.has(c.a) || sigue.has(c.b)) continue;
    sigue.set(c.a, c.b);
    sigue.set(c.b, c.a);
  }

  // ─── Las cadenas ─────────────────────────────────────────────────────────────────────────────
  const usada = new Set<number>();
  /** Recorre desde la viga `i` entrando por su lado `entrada`: [viga, invertida][]. */
  const recorrer = (i: number, entrada: 0 | 1): [number, boolean][] => {
    const r: [number, boolean][] = [];
    let [viga, lado] = [i, entrada];
    while (!usada.has(viga)) {
      usada.add(viga);
      r.push([viga, lado === 1]);
      const otro = sigue.get(2 * viga + (1 - lado));
      if (otro === undefined) break;
      [viga, lado] = [extremos[otro]!.viga, extremos[otro]!.lado];
    }
    return r;
  };
  const cadenas: [number, boolean][][] = [];
  // Primero, las que empiezan en un extremo suelto; lo que quede son anillos
  for (let i = 0; i < datos.length; i++) {
    if (usada.has(i)) continue;
    const sueltos = ([0, 1] as const).filter((l) => !sigue.has(2 * i + l));
    if (sueltos.length) cadenas.push(recorrer(i, sueltos[0]!));
  }
  for (let i = 0; i < datos.length; i++) if (!usada.has(i)) cadenas.push(recorrer(i, 0));

  const porticos = cadenas.map((cadena): Portico => {
    // De izquierda a derecha (o de abajo arriba): si el recorrido va al revés, se le da la vuelta
    const ini = (c: [number, boolean]) => datos[c[0]]!.pts[c[1] ? datos[c[0]]!.pts.length - 1 : 0]!;
    const fin = (c: [number, boolean]) => datos[c[0]]!.pts[c[1] ? 0 : datos[c[0]]!.pts.length - 1]!;
    const total = resta(fin(cadena[cadena.length - 1]!), ini(cadena[0]!));
    if (Math.abs(total[0]) >= Math.abs(total[1]) ? total[0] < -1e-9 : total[1] < -1e-9) cadena = cadena.map(([v, inv]): [number, boolean] => [v, !inv]).reverse();

    const apoyos: ApoyoPortico[] = [];
    const vanos: VanoPortico[] = [];
    const vigas: Portico["vigas"] = [];
    const quiebros: number[] = [];
    const pendientes: NonNullable<Portico["pendientes"]> = [];
    let x0 = 0;
    cadena.forEach((c, k) => {
      const d = datos[c[0]]!;
      const inv = c[1];
      if (k > 0) {
        // Si no acaban en el mismo punto (el mismo pilar, por caras distintas), lo que hay entre los dos a lo largo
        const previa = cadena[k - 1]!;
        const u = unitario(resta(fin(previa), datos[previa[0]]!.pts[previa[1] ? 1 : datos[previa[0]]!.pts.length - 2]!));
        x0 += punto(resta(ini(c), fin(previa)), u);
      }
      const X = (s: number) => x0 + (inv ? d.L - s : s);
      vigas.push({ id: d.v.id, invertida: inv, x: [x0, x0 + d.L] });
      for (let i = 1; i < d.pts.length - 1; i++) {
        const [a, b] = [unitario(resta(d.pts[i]!, d.pts[i - 1]!)), unitario(resta(d.pts[i + 1]!, d.pts[i]!))];
        if (punto(a, b) < coseno) quiebros.push(X(d.acumulado[i]!));
      }
      const suyas = (d.cuesta?.trozos ?? [{ x: [0, d.L] as [number, number], pendiente: 0 }]).map((t): (typeof pendientes)[number] => (inv ? { x: [X(t.x[1]), X(t.x[0])], pendiente: t.pendiente ? -t.pendiente : 0 } : { x: [X(t.x[0]), X(t.x[1])], pendiente: t.pendiente }));
      for (const t of inv ? suyas.reverse() : suyas) {
        const u = pendientes[pendientes.length - 1];
        if (u && Math.abs(u.pendiente - t.pendiente) < MISMA_PENDIENTE) u.x[1] = t.x[1];
        else pendientes.push(t);
      }
      // Los apoyos: el del extremo compartido con la viga anterior es el mismo
      const indice = new Map<ApoyoPieza, number>();
      const suyosApoyos = inv ? [...d.apoyos].reverse() : d.apoyos;
      for (const a of suyosApoyos) {
        const caras = [X(a.caras[0]), X(a.caras[1])].sort((p, q2) => p - q2) as [number, number];
        const eje = X(a.s);
        const ultimo = apoyos[apoyos.length - 1];
        if (k > 0 && a === suyosApoyos[0] && ultimo && ultimo.objeto === a.objeto && Math.abs(ultimo.eje - eje) <= DESPLAZAMIENTO_MAXIMO) {
          ultimo.caras = [Math.min(ultimo.caras[0], caras[0]), Math.max(ultimo.caras[1], caras[1])];
          indice.set(a, apoyos.length - 1);
        } else {
          const mat = materialApoyo(f, a, d.v.planta);
          apoyos.push({ objeto: a.objeto, tipo: a.tipo, eje, caras, ...(mat ? { material: mat } : {}) });
          indice.set(a, apoyos.length - 1);
        }
      }
      const de = (a: ApoyoPieza | null) => (a ? (indice.get(a) ?? indice.get(d.apoyos.find((y) => y.objeto === a.objeto && y.s === a.s)!) ?? null) : null);
      const suyos = d.vanos.map((va, vano): VanoPortico => {
        const [a, b] = inv ? [X(va.hasta), X(va.desde)] : [X(va.desde), X(va.hasta)];
        const [ai, af] = inv ? [va.apoyoFin, va.apoyoInicio] : [va.apoyoInicio, va.apoyoFin];
        return { clave: `${d.v.id}/${vano}`, viga: d.v.id, vano, invertida: inv, desde: a, hasta: b, apoyos: [de(ai), de(af)], seccion: d.v.seccion, ...(d.geometria ? { geometria: d.geometria } : {}), ...d.material };
      });
      vanos.push(...(inv ? suyos.reverse() : suyos));
      x0 += d.L;
    });
    const xs = [...apoyos.flatMap((a) => a.caras), ...vigas.flatMap((v) => v.x)];
    const cuestas = pendientes.some((t) => Math.abs(t.pendiente) > SIN_PENDIENTE);
    if (cuestas)
      for (const a of apoyos) {
        const t = pendientes.find((y) => a.eje <= y.x[1] + 1e-6) ?? pendientes[pendientes.length - 1]!;
        a.ancho = (a.caras[1] - a.caras[0]) / Math.hypot(1, t.pendiente);
      }
    const nombres = apoyos.map((a) => a.objeto).filter((o, i, t) => i === 0 || o !== t[i - 1]);
    return {
      id: vigas.map((v) => v.id).join("+"),
      planta: datos[cadena[0]![0]]!.v.planta,
      nombre: nombres.length ? nombres.join(" – ") : vigas.map((v) => v.id).join(" + "),
      vigas,
      apoyos,
      vanos,
      x: [Math.min(...xs), Math.max(...xs)],
      quiebros,
      ...(cuestas ? { pendientes } : {}),
    };
  });
  CACHE.set(q, porticos);
  return porticos;
}

/**
 * Lo que el despiece de un pórtico necesita además del armado: el recubrimiento, cot θ y el anclaje
 * básico de cada diámetro en cada vano (`lb,rqd` a fyd, CE A19 §8.4.3, con `computeAnchorage` del
 * módulo de forjados: en buena adherencia y en la cara superior, que con más de 25 cm de canto es
 * de adherencia deficiente).
 */
export function datosDespiece(p: Portico, d?: DatosArmado): DatosDespiece {
  const fyd = getFyd(d?.fyk ?? DATOS_ARMADO.fyk);
  const anclajes: Record<string, Record<number, [number, number]>> = {};
  for (const v of p.vanos) {
    if (!v.geometria) continue;
    const fctm = fctmAdherencia(v.geometria.fck);
    const t: Record<number, [number, number]> = {};
    for (const o of DIAMETROS) t[o] = [computeAnchorage(o, fctm, fyd, "inf", v.geometria.h).lb_rqd / 1000, computeAnchorage(o, fctm, fyd, "sup", v.geometria.h).lb_rqd / 1000];
    anclajes[v.clave] = t;
  }
  return { recubrimiento: d?.recubrimiento ?? DATOS_ARMADO.recubrimiento, cotTheta: COT_THETA_CORTANTE, fyk: d?.fyk ?? DATOS_ARMADO.fyk, anclajes };
}

/** El pórtico de una viga; null si la viga no existe. */
export function porticoDe(q: Consultas, viga: string): Portico | null {
  return porticosDe(q).find((p) => p.vigas.some((v) => v.id === viga)) ?? null;
}

/** Dos pórticos a menos de esto van en la misma fila al numerarlos, m. */
const MISMA_FILA = 0.25;

/**
 * Los pórticos de hormigón con su número en su planta: es el de los planos y el del banco de armado.
 * De la planta de abajo a la de arriba y, en cada una, los que van según X por filas (de arriba abajo)
 * y después los otros por columnas (de izquierda a derecha). `f`, el modelo dibujado: las vigas de
 * cimentación que entran en el cálculo no están en él y tienen su propio plano.
 */
export function porticosNumerados(q: Consultas, f: ModeloFisico): { planta: string; numero: number; portico: Portico }[] {
  const puntos = new Map((f.vigas ?? []).map((v) => [v.id, v.puntos as Vec2[]]));
  const suyos = porticosDe(q)
    .filter((p) => p.vigas.every((v) => puntos.has(v.id)) && p.vanos.some((v) => v.geometria))
    .map((p) => {
      const extremo = (i: number, fin: boolean): Vec2 => {
        const v = p.vigas[i]!;
        const ps = puntos.get(v.id)!;
        return fin === v.invertida ? ps[0]! : ps[ps.length - 1]!;
      };
      const [a, b] = [extremo(0, false), extremo(p.vigas.length - 1, true)];
      return { p, m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as Vec2, ancho: Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]) };
    });
  type Suyo = (typeof suyos)[number];
  /** Por filas (o columnas): las de coordenadas seguidas a menos de `MISMA_FILA` son la misma. */
  const porFilas = (xs: Suyo[], t: (x: Suyo) => number, s: (x: Suyo) => number): Suyo[] => {
    const o = [...xs].sort((x, y) => t(x) - t(y) || s(x) - s(y) || (x.p.id < y.p.id ? -1 : 1));
    const filas: Suyo[][] = [];
    for (const x of o) {
      const u = filas[filas.length - 1];
      if (u && t(x) - t(u[u.length - 1]!) <= MISMA_FILA) u.push(x);
      else filas.push([x]);
    }
    return filas.flatMap((x) => x.sort((u, v) => s(u) - s(v) || t(u) - t(v) || (u.p.id < v.p.id ? -1 : 1)));
  };
  return [...f.plantas].reverse().flatMap((planta) => {
    const de = suyos.filter((x) => x.p.planta === planta.id);
    const orden = [...porFilas(de.filter((x) => x.ancho), (x) => -x.m[1], (x) => x.m[0]), ...porFilas(de.filter((x) => !x.ancho), (x) => x.m[0], (x) => -x.m[1])];
    return orden.map(({ p }, i) => ({ planta: planta.id, numero: i + 1, portico: p }));
  });
}
