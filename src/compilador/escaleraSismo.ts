/**
 * Las escaleras unidas a los forjados, frente al sismo (fase ES4, `docs/fem3d/escaleras.md` §15).
 *
 * Sólo si se pide (`acciones.sismo.escaleras`). Una escalera que no desliza rigidiza el edificio y se lleva parte de su fuerza (NCSE-02, 4.2.4). El edificio
 * se calcula sin ella, como siempre, y los modos de vibración, además, con ella dentro
 * (`DefinicionModal.alternativa`): lo que sale de aquí. Cada pieza se comprueba con los dos, y manda el peor.
 *
 * **Qué se añade:** la losa de cada tramo y de cada rellano, en láminas de su grueso en una retícula propia, y el
 * murete que sostiene los rellanos, como puntales verticales articulados. Sin peso: el suyo ya llega al edificio
 * en sus reacciones, y con él su masa.
 *
 * **Cómo se une:** cada nudo de la escalera que toca un forjado o un muro va rígido con el nudo del edificio más
 * cercano. La malla del edificio no cambia ni en un nudo, y por eso lo suyo se lee igual en los dos análisis.
 * - Arranca y llega en el borde de su forjado (o en la viga o el muro en que apoya); en la cimentación, sin forjado,
 *   en un apoyo articulado.
 * - El rellano, en sus muros; o en el murete, que sólo lo sujeta en vertical. En ese análisis también tira de él, y la
 *   fábrica no puede: por eso el motor hace otro sin los puntales (`soloComprimen`), y la escalera que se levantaría de su
 *   murete se comprueba con los dos (auditoría 6, A6-4).
 *
 * **La masa de los rellanos sobre un murete** que baja al terreno no llega a ninguna planta con sus cargas, y en el sismo la
 * sujetan los tramos: `masaRellanos` la lleva a las dos plantas que unen (A6-5).
 *
 * Puro: sale del modelo físico y del analítico ya hecho.
 */
import type { Apoyo, BarraAnalitica, ElementosAnadidos, LaminaAnalitica, ModeloAnalitico, NudoAnalitico, Restriccion } from "../motor/modelo.ts";
import { alEjeDe, type EscaleraCalculada } from "./escaleras.ts";
import type { ModeloFisico, Vec2 } from "./fisico.ts";
import { esLigera, lineasPorRellano, plantaEscalera } from "./plantaEscalera.ts";
import { materialElastico } from "./secciones.ts";

/** Láminas en el ancho de un tramo. */
export const LAMINAS_ANCHO = 4;

/** De qué parte de una escalera es una lámina: su tramo o su rellano, y su sitio en la retícula de esa parte. */
export interface LaminaEscalera {
  escalera: string;
  /** La planta a la que sube. */
  planta: string;
  parte: "tramo" | "rellano";
  /** Cuál de los tramos o de los rellanos de la subida, desde 0. */
  k: number;
  /** Fila, a lo largo (en un tramo, desde donde arranca), y columna, a lo ancho. */
  fila: number;
  columna: number;
  filas: number;
  columnas: number;
  /** Lo que mide a lo largo, por la losa, y a lo ancho, m. */
  largo: number;
  ancho: number;
}

/** Un puntal del murete de una escalera, bajo un rellano. */
export interface PuntalEscalera {
  escalera: string;
  /** El trozo del murete (`EscaleraCalculada.murete`) y cuál de sus rellanos, de abajo arriba. */
  murete: number;
  rellano: number;
  /** Lo que le toca del largo del murete, m. */
  largo: number;
}

export interface EscalerasSismo {
  anadidos: ElementosAnadidos;
  /** Los nudos en que arranca cada una en la cimentación, contados desde el primer nudo añadido. */
  arranques: { escalera: string; nudos: number[] }[];
  /** De cada lámina y de cada barra de `anadidos`. */
  laminas: LaminaEscalera[];
  puntales: PuntalEscalera[];
  /** Las que van dentro, y las que no, con el motivo. */
  dentro: string[];
  fuera: { escalera: string; motivo: string }[];
}

type P3 = [number, number, number];
/** Dos nudos de una escalera a menos de esto son el mismo, m. */
const TOL = 1e-5;

/** Las escaleras que cuentan en el sismo: las de hormigón que no deslizan. Una ligera no lo rigidiza. */
export const unidas = (calculadas: readonly EscaleraCalculada[]): EscaleraCalculada[] => calculadas.filter((x) => !x.escalera.deslizante && !esLigera(x.escalera));

/**
 * Los elementos de las escaleras unidas a los forjados de `m`, detrás de los de `modelo`. `h`, el tamaño de su malla (hasta
 * dónde se busca un nudo del edificio); `deMuro`, los nudos de un muro. null si no hay ninguna.
 */
export function escalerasEnSismo(m: ModeloFisico, calculadas: readonly EscaleraCalculada[], modelo: ModeloAnalitico, h: number, deMuro: (id: string) => ReadonlySet<number>): EscalerasSismo | null {
  const suyas = unidas(calculadas);
  if (!suyas.length) return null;
  const nn = modelo.nudos.length;
  const nudos: NudoAnalitico[] = [];
  const laminas: LaminaAnalitica[] = [];
  const barras: BarraAnalitica[] = [];
  const apoyos: Apoyo[] = [];
  const atados = new Map<number, number[]>();
  const de: LaminaEscalera[] = [];
  const puntales: PuntalEscalera[] = [];
  const [dentro, fuera]: [string[], EscalerasSismo["fuera"]] = [[], []];
  const arranques: EscalerasSismo["arranques"] = [];
  // Los nudos del edificio que tienen rigidez: los de sus láminas y los de sus barras
  const vivos = new Set<number>();
  for (const l of modelo.laminas ?? []) for (const n of l.nudos) vivos.add(n);
  for (const b of modelo.barras ?? []) for (const n of b.nudos) vivos.add(n);
  const alcance = 0.5 + h / 2;

  const cercano = (p: P3, entre: Iterable<number>): number | null => {
    let [mejor, d2] = [-1, alcance ** 2];
    for (const n of entre) {
      const q = modelo.nudos[n]!;
      const d = (q.x - p[0]) ** 2 + (q.y - p[1]) ** 2 + (q.z - p[2]) ** 2;
      if (d < d2 - 1e-12) [mejor, d2] = [n, d];
    }
    return mejor < 0 ? null : mejor;
  };

  for (const c of suyas) {
    const e = c.escalera;
    const marca = [nudos.length, laminas.length, barras.length, apoyos.length] as const;
    const suyos: [number, number][] = [];
    const enTierra: number[] = [];
    let motivo = "";
    const material = m.materiales.find((x) => x.id === e.material)!;
    const { E, G } = materialElastico(material).elastico;
    const lamina = { E, nu: E / (2 * G) - 1, t: e.canto };
    const nudo = (p: P3): number => {
      for (let i = nudos.length - 1; i >= marca[0]; i--) {
        const q = nudos[i]!;
        if (Math.abs(q.x - p[0]) < TOL && Math.abs(q.y - p[1]) < TOL && Math.abs(q.z - p[2]) < TOL) return nn + i;
      }
      nudos.push({ id: `${e.id}#${nudos.length}`, x: p[0], y: p[1], z: p[2] });
      return nn + nudos.length - 1;
    };
    const punto = (n: number): P3 => { const q = nudos[n - nn]!; return [q.x, q.y, q.z]; };
    const ya = new Set<number>();
    const atar = (n: number, entre: Iterable<number>, donde: string) => {
      if (ya.has(n)) return;
      const b = cercano(punto(n), entre);
      if (b === null) return void (motivo ||= `no hay ningún nudo del edificio a menos de ${alcance.toFixed(2).replace(".", ",")} m ${donde}`);
      ya.add(n);
      suyos.push([b, n]);
    };
    /** Una retícula de láminas entre dos bordes: `p(s, r)`, con s a lo largo y r a lo ancho, de 0 a 1. */
    const reticula = (parte: LaminaEscalera["parte"], planta: string, k: number, s: readonly number[], r: readonly number[], p: (s: number, r: number) => P3): number[][] => {
      const malla = s.map((x) => r.map((y) => nudo(p(x, y))));
      const dist = (a: P3, b: P3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      for (let i = 1; i < s.length; i++)
        for (let j = 1; j < r.length; j++) {
          const [a, b, d, f] = [malla[i - 1]![j - 1]!, malla[i]![j - 1]!, malla[i]![j]!, malla[i - 1]![j]!];
          const [A, B, F] = [punto(a), punto(b), punto(f)];
          // Antihoraria vista desde arriba
          const gira = (B[0] - A[0]) * (F[1] - A[1]) - (B[1] - A[1]) * (F[0] - A[0]) > 0;
          laminas.push({ id: `${e.id}:${planta}:${parte}${k + 1}:${i}.${j}`, nudos: gira ? [a, b, d, f] : [a, f, d, b], material: lamina, eje1: [B[0] - A[0], B[1] - A[1], B[2] - A[2]] });
          de.push({ escalera: e.id, planta, parte, k, fila: i - 1, columna: j - 1, filas: s.length - 1, columnas: r.length - 1, largo: dist(A, B), ancho: dist(A, F) });
        }
      return malla;
    };
    const partes = (n: number) => Array.from({ length: n + 1 }, (_, i) => i / n);
    const [b, paso] = [e.ancho, e.ancho / LAMINAS_ANCHO];
    const enMurete: { piso: number; linea: readonly [Vec2, Vec2]; nudos: number[] }[] = [];

    c.pisos.forEach((p, ip) => {
      const x = p.escalera;
      const g = plantaEscalera(x);
      const cotas = [p.z0, ...p.zRellanos, p.z1];
      const enAncho = partes(LAMINAS_ANCHO);
      g.subidas.forEach((t, k) => {
        const n: Vec2 = [-t.d[1], t.d[0]];
        const [z0, z1] = [cotas[k]!, cotas[k + 1]!];
        const filas = Math.max(3, Math.round(Math.hypot(t.largo, z1 - z0) / paso));
        const malla = reticula("tramo", p.arriba, k, partes(filas), enAncho, (s, r) => [t.origen[0] + s * t.largo * t.d[0] + (r - 0.5) * b * n[0], t.origen[1] + s * t.largo * t.d[1] + (r - 0.5) * b * n[1], z0 + s * (z1 - z0)]);
        if (k === 0)
          for (const y of malla[0]!) {
            if (ip === 0 && c.arranque) {
              apoyos.push({ nudo: y, coartados: [true, true, true, false, false, false] });
              enTierra.push(y - nn);
              ya.add(y);
            } else atar(y, vivos, `de su arranque en ${p.abajo}`);
          }
        if (k === g.subidas.length - 1) for (const y of malla[malla.length - 1]!) atar(y, vivos, `de su llegada a ${p.arriba}`);
      });
      g.rellanos.forEach((anillo, k) => {
        const [A, B, , D] = anillo as [Vec2, Vec2, Vec2, Vec2];
        const medida = (P: Vec2, Q: Vec2) => Math.hypot(Q[0] - P[0], Q[1] - P[1]);
        // A lo ancho, las divisiones de los dos tramos y el ojo de una de ida y vuelta
        const [lu, lv] = [medida(A, B), medida(A, D)];
        const enV = x.forma === "U" ? [...enAncho.map((r) => (r * b) / lv), ...(g.ojo > 1e-9 ? partes(Math.max(1, Math.round(g.ojo / paso))).slice(1, -1).map((r) => (b + r * g.ojo) / lv) : []), ...enAncho.slice(g.ojo > 1e-9 ? 0 : 1).map((r) => (b + g.ojo + r * b) / lv)] : enAncho;
        const enU = x.forma === "L" || x.forma === "C" ? enAncho : partes(Math.max(2, Math.round(lu / paso)));
        const z = p.zRellanos[k]!;
        const malla = reticula("rellano", p.arriba, k, enU, enV, (s, r) => [A[0] + s * (B[0] - A[0]) + r * (D[0] - A[0]), A[1] + s * (B[1] - A[1]) + r * (D[1] - A[1]), z]).flat();
        if (!x.rellano) return;
        const enLinea = ([P, Q]: readonly [Vec2, Vec2]) => {
          const l = medida(P, Q);
          const s = (y: number) => { const w = punto(y); return ((w[0] - P[0]) * (Q[0] - P[0]) + (w[1] - P[1]) * (Q[1] - P[1])) / l; };
          return [...new Set(malla)].filter((y) => { const w = punto(y); return Math.abs((w[0] - P[0]) * (Q[1] - P[1]) - (w[1] - P[1]) * (Q[0] - P[0])) / l < 1e-4 && s(y) > -1e-4 && s(y) < l + 1e-4; }).sort((y, w) => s(y) - s(w));
        };
        for (const linea of lineasPorRellano(x, g)[k] ?? []) {
          const ns = enLinea(linea);
          if (x.rellano.apoyo === "muro") {
            const w = x.rellano.muros.map((id) => (m.muros ?? []).find((y) => y.id === id)!).find((y) => y && alEjeDe(y, linea));
            if (w) for (const y of ns) atar(y, deMuro(w.id), `del rellano en ${w.id}`);
          } else if (x.rellano.apoyo === "murete") enMurete.push({ piso: ip, linea, nudos: ns });
        }
      });
    });

    if (e.rellano?.apoyo === "viga") motivo ||= "su rellano apoya en una viga entre dos pilares, que a media altura los sujeta y los acorta: ese efecto no está en el cálculo";
    // El murete, de rellano a rellano hasta su pie
    if (e.rellano?.apoyo === "murete" && !motivo) {
      const rel = e.rellano;
      const { E: Em, G: Gm } = materialElastico(m.materiales.find((y) => y.id === rel.material)!).elastico;
      // Lo que falta para que un punto esté en un trozo del murete, m
      const fuera = (w: (typeof c.murete)[number], q: P3) => {
        const [P, Q] = w.linea;
        const l2 = (Q[0] - P[0]) ** 2 + (Q[1] - P[1]) ** 2;
        const s = Math.min(1, Math.max(0, ((q[0] - P[0]) * (Q[0] - P[0]) + (q[1] - P[1]) * (Q[1] - P[1])) / l2));
        return Math.hypot(q[0] - P[0] - s * (Q[0] - P[0]), q[1] - P[1] - s * (Q[1] - P[1]));
      };
      for (const { piso, nudos: ns } of enMurete)
        ns.forEach((arriba, i) => {
          const q = punto(arriba);
          const iw = c.murete.reduce((m, w, y) => (fuera(w, q) < fuera(c.murete[m]!, q) - 1e-6 ? y : m), 0);
          const w = c.murete[iw];
          if (!w || fuera(w, q) > 1e-3) return void (motivo ||= "su rellano no da con el murete que lo sostiene");
          const [a, z] = [punto(ns[Math.max(0, i - 1)]!), punto(ns[Math.min(ns.length - 1, i + 1)]!)];
          const largo = Math.hypot(z[0] - a[0], z[1] - a[1]) / 2;
          // Hasta el rellano de debajo, si cae en la misma vertical, o hasta su pie
          let pie = enMurete.filter((x) => x.piso === piso - 1).flatMap((x) => x.nudos).find((y) => { const s = punto(y); return Math.hypot(s[0] - q[0], s[1] - q[1]) < 1e-3; });
          if (pie === undefined) {
            pie = nn + nudos.length;
            nudos.push({ id: `${e.id}#${nudos.length}`, x: q[0], y: q[1], z: w.zPie });
            if (w.terreno) apoyos.push({ nudo: pie, coartados: [true, true, true, true, true, true] });
            else atar(pie, vivos, `del pie de su murete, en ${w.pie}`);
          }
          const A = rel.espesor * largo;
          const I = (largo * rel.espesor ** 3) / 12;
          barras.push({ id: `${e.id}:murete${iw + 1}:${piso + 1}.${i}`, nudos: [pie, arriba], seccion: { E: Em, G: Gm, A, Iy: I, Iz: I, J: I }, vz: [1, 0, 0], liberaciones: { i: [false, false, false, true, true, true], j: [false, false, false, false, true, true] } });
          puntales.push({ escalera: e.id, murete: iw, rellano: piso, largo });
        });
      if (barras.length === marca[2]) motivo ||= "su rellano no da con el murete que lo sostiene";
    }

    if (motivo) {
      nudos.length = marca[0];
      laminas.length = de.length = marca[1];
      barras.length = puntales.length = marca[2];
      apoyos.length = marca[3];
      fuera.push({ escalera: e.id, motivo });
      continue;
    }
    dentro.push(e.id);
    if (enTierra.length) arranques.push({ escalera: e.id, nudos: enTierra });
    for (const [maestro, y] of suyos) atados.set(maestro, [...(atados.get(maestro) ?? []), y]);
  }
  const restricciones: Restriccion[] = [...atados].sort((a, b) => a[0] - b[0]).map(([maestro, esclavos], i) => ({ tipo: "enlace-rigido", id: `escaleras#${i}`, maestro, esclavos }));
  return { anadidos: { nudos, barras, laminas, apoyos, restricciones, ...(barras.length ? { soloComprimen: true } : {}) }, arranques, laminas: de, puntales, dentro, fuera };
}

/**
 * A6-5: las masas (t, en nudos del edificio) de los rellanos que un murete baja al terreno, con el peso del propio murete: lo de
 * cada rellano, a medias al borde del forjado del que sale la subida y al del que llega; si desliza en su llegada, todo al
 * primero, que es el que la sujeta. Lo que le toca a la cimentación va al terreno. `fraccion`, la de masa de cada caso.
 */
export function masaRellanos(calculadas: readonly EscaleraCalculada[], modelo: ModeloAnalitico, h: number, fraccion: (caso: string) => number, g: number): { nudo: number; m: number }[] {
  const suma = new Map<number, number>();
  const vivos = new Set<number>();
  if (!calculadas.some((c) => c.murete.some((w) => w.terreno))) return [];
  for (const l of modelo.laminas ?? []) for (const n of l.nudos) vivos.add(n);
  for (const b of modelo.barras ?? []) for (const n of b.nudos) vivos.add(n);
  const alcance = 0.5 + h / 2;
  const poner = (puntos: readonly P3[], masa: number) => {
    for (const p of puntos) {
      let [mejor, d2] = [-1, alcance ** 2];
      for (const n of vivos) {
        const q = modelo.nudos[n]!;
        const d = (q.x - p[0]) ** 2 + (q.y - p[1]) ** 2 + (q.z - p[2]) ** 2;
        if (d < d2 - 1e-12) [mejor, d2] = [n, d];
      }
      if (mejor >= 0) suma.set(mejor, (suma.get(mejor) ?? 0) + masa / puntos.length);
    }
  };
  for (const c of calculadas) {
    const enMasa = c.casos.map(fraccion);
    const porPiso = c.pisos.map(() => 0);
    for (const w of c.murete) {
      if (!w.terreno) continue;
      const propio = Math.max(0, w.porMetro[0]! - w.porRellano.reduce((s, r) => s + r[0]!, 0));
      w.porRellano.forEach((r, i) => {
        porPiso[i]! += w.largo * r.reduce((s, x, k) => s + enMasa[k]! * x, 0);
        // El murete, de rellano a rellano: la mitad de cada trozo, al de arriba, y la otra, al de abajo o al terreno
        const trozo = (enMasa[0]! * propio * w.largo * (w.cotas[i]! - (i ? w.cotas[i - 1]! : w.zPie))) / (w.cotas.at(-1)! - w.zPie);
        porPiso[i]! += trozo / 2;
        if (i) porPiso[i - 1]! += trozo / 2;
      });
    }
    c.pisos.forEach((p, i) => {
      const masa = porPiso[i]! / g;
      if (!(masa > 0)) return;
      const s = plantaEscalera(p.escalera).subidas;
      const borde = (t: (typeof s)[number], x: number, z: number) => [-0.5, 0, 0.5].map((r): P3 => [t.origen[0] + x * t.d[0] - r * p.escalera.ancho * t.d[1], t.origen[1] + x * t.d[1] + r * p.escalera.ancho * t.d[0], z]);
      const [t0, t1] = [s[0]!, s[s.length - 1]!];
      const arriba = c.escalera.deslizante ? 0 : 0.5;
      poner(borde(t0, 0, p.z0), (1 - arriba) * masa);
      if (arriba) poner(borde(t1, t1.largo, p.z1), arriba * masa);
    });
  }
  return [...suma].sort((a, b) => a[0] - b[0]).map(([nudo, m]) => ({ nudo, m }));
}

/** Lo que el cálculo supone de las que van dentro, o de las que no se han pedido, para las hipótesis; null si no hay. */
export function hipotesisEscalerasSismo(dentro: readonly string[], sinContar: readonly string[]): string | null {
  if (sinContar.length) {
    const sola = sinContar.length === 1;
    return `Sismo y escaleras: ${sola ? "la escalera" : "las escaleras"} ${sinContar.join(", ")} ${sola ? "va unida" : "van unidas"} a los forjados y el sismo se calcula sin ${sola ? "ella" : "ellas"} (así está puesto en los datos del sismo). No se cuenta la fuerza que se ${sola ? "llevaría" : "llevarían"} ni lo que ${sola ? "tuerce" : "tuercen"} el edificio (NCSE-02, 4.2.4).`;
  }
  if (!dentro.length) return null;
  const una = dentro.length === 1;
  return `Sismo y escaleras: ${una ? "la escalera" : "las escaleras"} ${dentro.join(", ")} ${una ? "va unida" : "van unidas"} a los forjados y ${una ? "se lleva" : "se llevan"} parte de la fuerza (NCSE-02, 4.2.4). El sismo se calcula dos veces, sin ${una ? "ella" : "ellas"} (casos EX±e y EY±e) y con ${una ? "ella" : "ellas"} dentro, como losas unidas a los forjados y a los apoyos de su rellano (los mismos casos acabados en -esc), y cada pieza se comprueba con los dos: manda el peor. Si un rellano se levantaría de su murete, su escalera se comprueba también sin él. Lo demás, las cargas y el viento, se calcula sin ${una ? "ella" : "ellas"}.`;
}
