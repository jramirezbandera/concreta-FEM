/**
 * Fase PL (`docs/fem3d/planos.md` §19): lo que hay que colocar en obra de un forjado de viguetas de hormigón o
 * de chapa colaborante: los negativos sobre cada apoyo, uno a uno, y las filas de puntales de la chapa.
 *
 * Puro y sin números de cálculo: no cambia lo que se comprueba. Reglas de obra:
 *
 *  - **Un negativo** llega a cada lado de la cara de su apoyo donde la comprobación cuenta con él (el cuarto de
 *    la luz en una vigueta, 0,3 veces en una chapa) o, si es más, lo que necesita para anclarse desde esa cara;
 *    y además el canto del forjado, que es el decalaje. Al alza a 5 cm. Más allá del cuarto de la luz la
 *    comprobación sólo cuenta con el montaje o la malla, así que ahí ya no trabaja.
 *  - **En un voladizo,** hasta la punta.
 *  - **En un apoyo extremo,** hasta el borde del hormigón y con patilla, o recto si hay hormigón al otro lado: las
 *    reglas de los refuerzos de una losa (`despieceLosa`), que es quien lo corta.
 *  - **Entre dos forjados que se siguen,** una sola barra si los dos llevan la misma; si no, cada uno la suya,
 *    anclada en el otro.
 *  - **Dos de la misma vigueta que se pisan** (un vano corto) son una sola barra.
 *  - **Los de viguetas seguidas** sobre el mismo apoyo van juntos en un solo dato, con una línea por vigueta.
 */
import type { Consultas } from "../compilador/consultas.ts";
import type { PanoUnidireccional, Vec2 } from "../compilador/fisico.ts";
import { areaConSigno, puntoEnRegion, trozosSegmento, type Region } from "../compilador/poligonos.ts";
import type { ArmadoChapa, ArmadoViguetas, BarrasForjado, DatosArmado } from "./armado.ts";
import { FRACCIONES_ZONAS } from "./demandas/vigas.ts";
import { anclajeBasico, despieceLosa, type EntornoLosa, type RefuerzoDespiezado } from "./despieceLosas.ts";
import { MODULO_BARRA } from "./despieceVigas.ts";
import { ejesArmadura, refuerzosDibujados } from "./dibujoArmado.ts";
import { ejeVigueta, viguetasDe } from "./viguetas.ts";

/** Un forjado con su armado, como lo pide el despiece. */
export interface PanoArmado {
  pano: PanoUnidireccional;
  /** El canto, m, y su hormigón. */
  canto: number;
  fck: number;
  armado: { tipo: "viguetas"; a: ArmadoViguetas } | { tipo: "chapas"; a: ArmadoChapa };
  /** Metros reales por metro en planta a lo largo de las viguetas (un forjado inclinado). */
  escala?: number;
  /** Lo que lo rodea: los otros forjados a su cota y lo que sujeta sus bordes. */
  vecinas: readonly Region[];
  apoyos: EntornoLosa["apoyos"];
}

export interface NegativosApoyo {
  /** El forjado del que salen y, si siguen en el de al lado, él también. */
  panos: string[];
  tipo: "viguetas" | "chapas";
  /** Una línea por vigueta (en una chapa, por barra). */
  r: RefuerzoDespiezado;
}

export interface PanoDespiezado {
  id: string;
  tipo: "viguetas" | "chapas";
  /** Los ejes de sus viguetas (en una chapa, los de las franjas del cálculo). */
  ejes: Vec2[][];
  /** Las filas de puntales mientras fragua, de lado a lado. */
  puntales: Vec2[][];
}

export interface DespieceViguetas {
  negativos: NegativosApoyo[];
  panos: PanoDespiezado[];
  avisos: { pano: string; texto: string }[];
}

/** Hasta qué parte de la luz, desde cada apoyo, cuenta la comprobación con los negativos. */
export const PARTE_NEGATIVOS_LUZ = { viguetas: FRACCIONES_ZONAS[0], chapas: 0.3 } as const;

const alModulo = (x: number) => Math.ceil(x / MODULO_BARRA - 1e-6) * MODULO_BARRA;
/** Dos viguetas están en la misma recta a menos de esto, m. */
const MISMA_RECTA = 0.02;

/** La dirección de unas viguetas sin su sentido: la de +X o, si van según Y, la de +Y. Grados. */
const sinSentido = (g: number) => {
  const a = ((g % 180) + 180) % 180;
  return a > 180 - 1e-9 ? 0 : a;
};

/** Un negativo sobre un apoyo de una vigueta, a lo largo de su recta. */
interface Trozo {
  x: PanoArmado;
  grupo: string;
  t: number;
  /** Las caras del apoyo y hasta dónde llega. */
  caras: [number, number];
  s: [number, number];
  /** Por qué lado no sigue la vigueta. */
  acaba: [boolean, boolean];
  barras: BarrasForjado;
  otro?: PanoArmado;
}

const regionDe = (p: PanoUnidireccional): Region => ({ contorno: p.contorno as Vec2[], huecos: (p.huecos ?? []) as Vec2[][] });

export function despieceViguetas(q: Consultas, panos: readonly PanoArmado[], datos?: DatosArmado): DespieceViguetas {
  const avisos: DespieceViguetas["avisos"] = [];
  const hechos: PanoDespiezado[] = [];
  const trozos: Trozo[] = [];
  for (const x of panos) {
    const { pano } = x;
    const direccion = sinSentido(pano.direccion);
    const { d, n } = ejesArmadura(direccion, "x");
    const S = (p: Vec2) => p[0] * d[0] + p[1] * d[1];
    const T = (p: Vec2) => p[0] * n[0] + p[1] * n[1];
    const k = x.escala ?? 1;
    const chapa = x.armado.tipo === "chapas";
    const neg = x.armado.a.negativos;
    const barras: BarrasForjado | null = !neg ? null : x.armado.tipo === "chapas" ? { diametro: neg.diametro, separacion: x.armado.a.negativos!.separacion } : { diametro: neg.diametro, n: x.armado.a.negativos!.n };
    const parte = PARTE_NEGATIVOS_LUZ[x.armado.tipo];
    const lb = neg ? anclajeBasico(neg.diametro, x.fck, datos, "superior", x.canto) : 0;
    const ejes: Vec2[][] = [];
    /** Por vano y fila de puntales, sus puntos. */
    const filas = new Map<string, { t: number; p: Vec2 }[]>();
    for (const id of viguetasDe(q, pano.id)) {
      const eje = ejeVigueta(q, id);
      const v = q.viga(id);
      if (eje.length !== 2 || !v.valido) {
        avisos.push({ pano: pano.id, texto: `no se conocen los apoyos de ${id}, y sus negativos no se dibujan.` });
        continue;
      }
      ejes.push(eje);
      const [p0, p1] = eje as [Vec2, Vec2];
      const bs = q.mapeo.piezas[id]!;
      const largo = q.mapeo.barras[bs[bs.length - 1]!]!.s[3];
      const [a, b] = [S(p0), S(p1)];
      const t = (T(p0) + T(p1)) / 2;
      const en = (s: number) => a + ((b - a) * s) / largo;
      const alReves = b < a;
      const { vanos, apoyos } = v.valor;
      if (chapa) {
        const filasDe = (x.armado.a as ArmadoChapa).puntales;
        vanos.forEach((w, i) => {
          // (un voladizo se apuntala en su punta: no se dibuja aquí)
          if (!w.apoyoInicio || !w.apoyoFin) return;
          for (let j = 1; j <= filasDe; j++) {
            const s = en(w.desde + ((w.hasta - w.desde) * j) / (filasDe + 1));
            const clave = `${i} ${j}`;
            filas.set(clave, [...(filas.get(clave) ?? []), { t, p: [s * d[0] + t * n[0], s * d[1] + t * n[1]] }]);
          }
        });
      }
      if (!barras) continue;
      for (const [i, ap] of apoyos.entries()) {
        /** Lo que llega más allá de su cara por un lado, m reales; null, si la vigueta no sigue. */
        const llega = (w: (typeof vanos)[number] | undefined): { m: number; punta: boolean } | null => {
          if (!w) return null;
          const L = w.hasta - w.desde;
          return !w.apoyoInicio || !w.apoyoFin ? { m: L, punta: true } : { m: alModulo(Math.max(parte * L, lb) + x.canto), punta: false };
        };
        const [antes, despues] = [llega(vanos.find((w) => w.apoyoFin === ap || (w.apoyoFin && Math.abs(w.apoyoFin.s - ap.s) < 1e-9))), llega(vanos.find((w) => w.apoyoInicio && Math.abs(w.apoyoInicio.s - ap.s) < 1e-9))];
        if (!antes && !despues) continue;
        const lados = [
          { cara: en(ap.caras[0]), z: antes },
          { cara: en(ap.caras[1]), z: despues },
        ];
        if (alReves) lados.reverse();
        // Donde no sigue, más allá de su cara: lo corta el borde del hormigón
        const hasta = (l: (typeof lados)[number], sentido: 1 | -1) => l.cara + sentido * (l.z ? l.z.m / k + (l.z.punta ? 0.3 : 0) : 1);
        trozos.push({ x, grupo: `${pano.id} ${i}`, t, caras: [lados[0]!.cara, lados[1]!.cara], s: [hasta(lados[0]!, -1), hasta(lados[1]!, 1)], acaba: [!lados[0]!.z, !lados[1]!.z], barras });
      }
    }
    const R = regionDe(pano);
    const puntales = [...filas.values()].flatMap((ps) => {
      const orden = [...ps].sort((p, r) => p.t - r.t);
      const tiras: { t: number; p: Vec2 }[][] = [];
      for (const p of orden) {
        const u = tiras[tiras.length - 1];
        if (u && p.t - u[u.length - 1]!.t < 1.6 * pano.intereje) u.push(p);
        else tiras.push([p]);
      }
      return tiras.flatMap((u) => {
        const m = pano.intereje;
        const mas = ({ p }: { p: Vec2 }, dt: number): Vec2 => [p[0] + dt * n[0], p[1] + dt * n[1]];
        const linea = [mas(u[0]!, -m), ...u.map((y) => y.p), mas(u[u.length - 1]!, m)];
        return linea.slice(1).flatMap((p, i) => trozosSegmento(linea[i]!, p, [R.contorno, ...R.huecos], (y) => puntoEnRegion(y, R)));
      });
    });
    hechos.push({ id: pano.id, tipo: x.armado.tipo, ejes, puntales: unir(puntales) });
  }

  // ─── Los que siguen en el forjado de al lado ───
  const mismas = (a: BarrasForjado, b: BarrasForjado) => a.diametro === b.diametro && a.n === b.n && a.separacion === b.separacion;
  const paralelos = (a: PanoArmado, b: PanoArmado) => {
    const g = Math.abs(sinSentido(a.pano.direccion) - sinSentido(b.pano.direccion));
    return Math.min(g, 180 - g) < 0.05 && a.armado.tipo === b.armado.tipo && Math.abs((a.pano.desnivel ?? 0) - (b.pano.desnivel ?? 0)) < 0.02;
  };
  const usados = new Set<Trozo>();
  for (const a of trozos) {
    if (!a.acaba[1] || a.acaba[0] || usados.has(a)) continue;
    const b = trozos.find((y) => y.x !== a.x && !usados.has(y) && y.acaba[0] && !y.acaba[1] && Math.abs(y.t - a.t) < MISMA_RECTA && y.caras[0] < a.caras[1] + 0.05 && y.caras[1] > a.caras[0] - 0.05 && mismas(a.barras, y.barras) && paralelos(a.x, y.x));
    if (!b) continue;
    usados.add(b);
    a.otro = b.x;
    a.s = [a.s[0], b.s[1]];
    a.caras = [Math.min(a.caras[0], b.caras[0]), Math.max(a.caras[1], b.caras[1])];
    a.acaba = [false, false];
  }

  // ─── Los de una vigueta que se pisan ───
  const orden = trozos.filter((z) => !usados.has(z)).sort((a, b) => a.t - b.t || a.s[0] - b.s[0]);
  for (const [i, a] of orden.entries()) {
    if (usados.has(a)) continue;
    for (const b of orden.slice(i + 1)) {
      if (b.t - a.t > MISMA_RECTA) break;
      if (usados.has(b) || b.s[0] > a.s[1] || !mismas(a.barras, b.barras) || !paralelos(a.x, b.x)) continue;
      const otros = new Set([a.otro, b.x, b.otro].filter((y): y is PanoArmado => y !== undefined && y !== a.x));
      if (otros.size > 1 || (otros.size && b.x !== a.x && b.x !== a.otro)) continue;
      usados.add(b);
      for (const o of otros) a.otro = o;
      a.s = [a.s[0], Math.max(a.s[1], b.s[1])];
      a.caras = [a.caras[0], b.caras[1]];
      a.acaba = [a.acaba[0], b.acaba[1]];
    }
  }

  // ─── Cada uno, cortado donde acaba el hormigón ───
  type Cortado = { z: Trozo; r: RefuerzoDespiezado };
  const cortados: Cortado[] = [];
  for (const z of trozos) {
    if (usados.has(z)) continue;
    const { x } = z;
    const m = x.pano.intereje / 2;
    const dir = sinSentido(x.pano.direccion);
    const suya = z.otro ? regionDe(z.otro.pano) : null;
    const igual = (r: Region) => suya !== null && Math.abs(areaConSigno(r.contorno as Vec2[]) - areaConSigno(suya.contorno as Vec2[])) < 1e-9 && r.contorno[0]![0] === suya.contorno[0]![0] && r.contorno[0]![1] === suya.contorno[0]![1];
    const de = despieceLosa(
      { refuerzos: [{ armadura: "x-sup", s: z.s, t: [z.t - m, z.t + m], barras: z.barras }] },
      { region: regionDe(x.pano), ...(suya ? { sigue: [suya] } : {}), canto: x.canto, fck: x.fck, eje1: dir, nervios: { x: [], y: [z.t] }, vecinas: x.vecinas.filter((r) => !igual(r)), apoyos: x.apoyos, ...(x.escala ? { escala: { x: x.escala, y: 1 } } : {}) },
      datos,
    );
    for (const a of de.avisos) if (!avisos.some((y) => y.pano === x.pano.id && y.texto === a.texto)) avisos.push({ pano: x.pano.id, texto: a.texto });
    const r = de.refuerzos[0];
    if (r?.lineas.length) cortados.push({ z, r });
  }

  // ─── Los de viguetas seguidas, juntos ───
  const negativos: NegativosApoyo[] = [];
  const cadenas: Cortado[][] = [];
  for (const c of [...cortados].sort((a, b) => a.z.t - b.z.t)) {
    const medio = (y: Cortado) => (y.z.caras[0] + y.z.caras[1]) / 2;
    const cerca = cadenas
      .map((k) => ({ k, u: k[k.length - 1]! }))
      .filter(({ u }) => u.z.x === c.z.x && u.z.otro === c.z.otro && c.z.t - u.z.t > 1e-6 && c.z.t - u.z.t < 1.6 * c.z.x.pano.intereje && Math.abs(medio(c) - medio(u)) < 1.2 * (c.z.t - u.z.t) + 0.1)
      .sort((p, r) => Math.abs(medio(c) - medio(p.u)) - Math.abs(medio(c) - medio(r.u)))[0];
    if (cerca) cerca.k.push(c);
    else cadenas.push([c]);
  }
  for (const c of cadenas) {
    const [z, r] = [c[0]!.z, c[0]!.r];
    const dir = sinSentido(z.x.pano.direccion);
    const s: [number, number] = [Math.min(...c.map((y) => y.r.x.s[0])), Math.max(...c.map((y) => y.r.x.s[1]))];
    const t: [number, number] = [c[0]!.r.x.t[0], c[c.length - 1]!.r.x.t[1]];
    const lineas = c.flatMap((y) => y.r.lineas);
    const solape = c.map((y) => y.r.solape).find((y) => y !== undefined);
    negativos.push({
      panos: [z.x.pano.id, ...(z.otro ? [z.otro.pano.id] : [])],
      tipo: z.x.armado.tipo,
      r: {
        ...r,
        x: refuerzosDibujados(dir, { refuerzos: [{ armadura: "x-sup", s, t, barras: z.barras }] })[0]!,
        lineas,
        n: c.reduce((v, y) => v + y.r.n, 0),
        largos: [Math.min(...c.map((y) => y.r.largos[0])), Math.max(...c.map((y) => y.r.largos[1]))],
        ...(solape !== undefined ? { solape } : {}),
        kg: c.reduce((v, y) => v + y.r.kg, 0),
      },
    });
  }
  return { negativos, panos: hechos, avisos };
}

/** Los segmentos que se siguen, en una línea. */
function unir(ss: readonly (readonly [Vec2, Vec2] | Vec2[])[]): Vec2[][] {
  const r: Vec2[][] = [];
  for (const s of ss) {
    const u = r[r.length - 1];
    const f = u?.[u.length - 1];
    if (f && Math.hypot(f[0] - s[0]![0], f[1] - s[0]![1]) < 1e-6) u!.push(s[1]!);
    else r.push([s[0]!, s[1]!]);
  }
  // Recta de punta a punta, si lo es
  return r.map((l) => {
    const [a, b] = [l[0]!, l[l.length - 1]!];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return l.every((p) => Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) < 1e-3 * L) ? [a, b] : l;
  });
}
