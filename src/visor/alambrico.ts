/**
 * El 3D alámbrico del modelo físico (I2, `docs/fem3d/interfaz.md` §5.2 y §14): el eje de cada
 * pilar, de cada viga y de cada barra entre dos niveles (fase BN, en la planta de su extremo alto), el contorno de cada losa y de cada paño en su planta, y el de cada muro
 * (sus bordes en cada planta que atraviesa y sus aristas verticales), y los apoyos bajo la losa
 * (las aristas de la pirámide de un puntual; la cuña de un lineal, con un triángulo cada metro
 * como mucho). Cada segmento lleva el objeto
 * físico del que sale, para elegir y resaltar, y su planta, para la planta activa.
 *
 * Sólo necesita el modelo físico, así que se dibuja también si no compila: lo que no se puede
 * situar (una planta que no existe) se salta.
 *
 * Las coordenadas, en Float32 respecto a `origen` (el centro de la caja), Z hacia arriba.
 *
 * Puro: sin IO.
 */
import { murosDeFabrica } from "../compilador/fabrica.ts";
import { cotasPlantas } from "../compilador/cotas.ts";
import { desnivelesVigasFisico } from "../compilador/desniveles.ts";
import { dibujoRampa, type CompiladoDibujo } from "../compilador/dibujoRampa.ts";
import { inclinacionFisico } from "../compilador/inclinacion.ts";
import type { ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { pisosEscalera, plantaEscalera, sePuedeDibujar } from "../compilador/plantaEscalera.ts";
import { ejeSeccion } from "../compilador/puntoFijo.ts";
import { espesorLosaEn, LADO_APOYO_3D } from "./solido.ts";

export const TIPOS_ALAMBRICO = ["pilar", "viga", "barra", "losa", "pano", "muro", "escalera", "apoyo"] as const;
export type TipoAlambrico = (typeof TIPOS_ALAMBRICO)[number];

export interface Alambrico {
  origen: [number, number, number];
  /** x, y, z de los dos extremos de cada segmento, respecto al origen. */
  segmentos: Float32Array;
  /** Índice en `objetos` de cada segmento. */
  objeto: Uint32Array;
  /** Índice de la planta de cada segmento (la de la cabeza en un tramo de pilar o de muro). */
  planta: Uint16Array;
  /** `fabrica`: un muro de ladrillo o de bloque, que va de otro color que los de hormigón. */
  objetos: { id: string; tipo: TipoAlambrico; fabrica?: true }[];
  plantas: string[];
  /** Caja del modelo, en coordenadas del modelo: [xmin, ymin, zmin, xmax, ymax, zmax]. */
  caja: [number, number, number, number, number, number];
}

const porId = <T extends { id: string }>(xs: readonly T[] | undefined): T[] => [...(xs ?? [])].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

/**
 * `compilado`: con rampas (LI8 y LI9), los pilares que cruzan y las barras que nacen en ellas se dibujan
 * donde los deja el cálculo. La caja y el origen son los de las cotas de las plantas, con él o sin él.
 */
export function alambrico(f: ModeloFisico, compilado?: CompiladoDibujo | null): Alambrico {
  const plantas = (f.plantas ?? []).map((p) => p.id);
  const indice = new Map(plantas.map((p, i) => [p, i]));
  const cotas = cotasPlantas(f.plantas ?? []);
  const seg: number[] = [];
  const obj: number[] = [];
  const pl: number[] = [];
  const objetos: Alambrico["objetos"] = [];
  const caja: [number, number, number, number, number, number] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  let k = -1;
  const nuevo = (id: string, tipo: TipoAlambrico) => {
    objetos.push({ id, tipo });
    k = objetos.length - 1;
  };
  /** La caja crece con el punto (sin dibujarlo). */
  const caber = (q: readonly [number, number, number]) => {
    for (let i = 0; i < 3; i++) {
      if (q[i]! < caja[i]!) caja[i] = q[i]!;
      if (q[i]! > caja[i + 3]!) caja[i + 3] = q[i]!;
    }
  };
  const poner = (a: readonly [number, number, number], b: readonly [number, number, number], planta: number) => {
    for (const q of [a, b]) {
      for (let i = 0; i < 3; i++) {
        if (q[i]! < caja[i]!) caja[i] = q[i]!;
        if (q[i]! > caja[i + 3]!) caja[i + 3] = q[i]!;
      }
      seg.push(q[0], q[1], q[2]);
    }
    obj.push(k);
    pl.push(planta);
  };
  // Fase LI: cada pieza, donde la dejan las losas inclinadas (como el sólido y el cálculo)
  const inc = inclinacionFisico(f);
  const rampa = dibujoRampa(f, compilado, inc);
  const anillo = (r: readonly Vec2[], z: number | ((q: Vec2) => number), planta: number) => {
    const zz = typeof z === "number" ? () => z : z;
    for (let i = 0; i < r.length; i++) {
      const [a, b] = [r[i]!, r[(i + 1) % r.length]!];
      poner([a[0], a[1], zz(a)], [b[0], b[1], zz(b)], planta);
    }
  };
  /** Un tramo de la planta i en la cota z, quebrado donde cruza el borde de un faldón. */
  const tramo = (a: Vec2, b: Vec2, z: number, i: number) => {
    const ps = inc.partir(i, a, b);
    for (let j = 1; j < ps.length; j++) poner([ps[j - 1]!.p[0], ps[j - 1]!.p[1], z + ps[j - 1]!.dz], [ps[j]!.p[0], ps[j]!.p[1], z + ps[j]!.dz], i);
  };
  /** Tramos de un vertical (de la planta `desde` a la `hasta`): [z0, z1, planta de la cabeza]. */
  const tramos = (desde: string, hasta: string): [number, number, number][] => {
    const a = indice.get(desde);
    const b = indice.get(hasta);
    if (a === undefined || b === undefined || b >= a) return [];
    const r: [number, number, number][] = [];
    for (let i = a - 1; i >= b; i--) {
      const [z0, z1] = [cotas[i + 1], cotas[i]];
      if (z0 !== null && z0 !== undefined && z1 !== null && z1 !== undefined) r.push([z0, z1, i]);
    }
    return r;
  };

  for (const p of porId(f.pilares)) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    nuevo(p.id, "pilar");
    // LI8 y LI9: el que una rampa parte o acaba, con cada sección de donde a donde va en el cálculo
    const tr = rampa.pilar(p);
    if (tr) {
      for (const [z0, z1, i] of tramos(p.desde, p.hasta)) {
        const [x, y] = ejeSeccion(p, f.secciones?.find((s) => s.id === (p.tramos?.find((t) => t.planta === plantas[i])?.seccion ?? p.seccion)));
        caber([x, y, z0 + inc.subida(i + 1, x, y)]);
        caber([x, y, z1 + inc.subida(i, x, y)]);
      }
      for (const t of tr) {
        const [x, y] = ejeSeccion(p, f.secciones?.find((s) => s.id === t.seccion));
        poner([x, y, t.z0], [x, y, t.z1], t.k);
      }
      continue;
    }
    // Cada tramo en su eje (PF: con un punto fijo, el centro de su sección)
    for (const [z0, z1, i] of tramos(p.desde, p.hasta)) {
      const sid = p.tramos?.find((t) => t.planta === plantas[i])?.seccion ?? p.seccion;
      const [x, y] = ejeSeccion(p, f.secciones?.find((s) => s.id === sid));
      poner([x, y, z0 + inc.subida(i + 1, x, y)], [x, y, z1 + inc.subida(i, x, y)], i);
    }
  }
  // Fase DN: las vigas y los forjados en la cota de su cara superior
  const desnivelViga = desnivelesVigasFisico(f);
  for (const v of porId(f.vigas)) {
    const i = indice.get(v.planta);
    const zp = i === undefined ? null : cotas[i];
    if (i === undefined || zp === null || zp === undefined) continue;
    const z = zp + (desnivelViga.get(v.id) ?? 0);
    nuevo(v.id, "viga");
    // LI7: el tramo que va con una rampa, en su plano
    for (let j = 1; j < v.puntos.length; j++) {
      const ps = inc.partirViga(v, v.puntos[j - 1]!, v.puntos[j]!);
      for (let m = 1; m < ps.length; m++) poner([ps[m - 1]!.p[0], ps[m - 1]!.p[1], z + ps[m - 1]!.dz], [ps[m]!.p[0], ps[m]!.p[1], z + ps[m]!.dz], i);
    }
  }
  for (const b of porId(f.barras)) {
    const [ki, kf] = [indice.get(b.inicio.planta), indice.get(b.fin.planta)];
    const [zi0, zf0] = [ki === undefined ? null : cotas[ki], kf === undefined ? null : cotas[kf]];
    if (ki === undefined || kf === undefined || zi0 === null || zi0 === undefined || zf0 === null || zf0 === undefined) continue;
    const [zi, zf] = [zi0 + (b.inicio.dz ?? 0), zf0 + (b.fin.dz ?? 0)];
    nuevo(b.id, "barra");
    const zr = rampa.barra(b);
    if (zr) {
      caber([b.inicio.x, b.inicio.y, zi + inc.subida(ki, b.inicio.x, b.inicio.y)]);
      caber([b.fin.x, b.fin.y, zf + inc.subida(kf, b.fin.x, b.fin.y)]);
      poner([b.inicio.x, b.inicio.y, zr[0]], [b.fin.x, b.fin.y, zr[1]], Math.min(ki, kf));
      continue;
    }
    poner([b.inicio.x, b.inicio.y, zi + inc.subida(ki, b.inicio.x, b.inicio.y)], [b.fin.x, b.fin.y, zf + inc.subida(kf, b.fin.x, b.fin.y)], Math.min(ki, kf));
  }
  for (const [lista, tipo] of [
    [f.losas, "losa"],
    [f.panos, "pano"],
  ] as const) {
    for (const l of porId<{ id: string; planta: string; contorno: readonly Vec2[]; huecos?: readonly (readonly Vec2[])[]; desnivel?: number }>(lista)) {
      const i = indice.get(l.planta);
      const zp = i === undefined ? null : cotas[i];
      if (i === undefined || zp === null || zp === undefined) continue;
      const z0 = zp + (l.desnivel ?? 0);
      const pl = inc.plano(l.id);
      const z = pl ? (q: Vec2) => inc.cotaLosa(l.id, q[0], q[1]) ?? z0 : z0;
      nuevo(l.id, tipo);
      anillo(l.contorno, z, i);
      for (const h of l.huecos ?? []) anillo(h, z, i);
    }
  }
  const deFabrica = murosDeFabrica({ materiales: f.materiales ?? [], muros: f.muros });
  for (const m of porId(f.muros)) {
    const t = tramos(m.desde, m.hasta);
    if (!t.length) continue;
    nuevo(m.id, "muro");
    if (deFabrica.has(m.id)) objetos[k]!.fabrica = true;
    const zb = t[0]![0];
    // Sus bordes en la base y en cada planta, y sus aristas verticales tramo a tramo
    for (let j = 1; j < m.puntos.length; j++) {
      const [a, b] = [m.puntos[j - 1]!, m.puntos[j]!];
      poner([a[0], a[1], zb], [b[0], b[1], zb], t[0]![2]);
      for (const [, z1, i] of t) tramo(a, b, z1, i);
    }
    for (const q of m.puntos) for (const [z0, z1, i] of t) poner([q[0], q[1], z0], [q[0], q[1], z1], i);
  }
  // ES3: las escaleras, por la cara de arriba de sus losas: los tramos, inclinados, y los rellanos
  for (const e of porId(f.escaleras)) {
    if (!sePuedeDibujar(e)) continue;
    const pisos = pisosEscalera(f, e);
    if (pisos.length) nuevo(e.id, "escalera");
    for (const s of pisos) {
      const p = plantaEscalera(s.e);
      const i = indice.get(s.arriba)!;
      const t = (s.z1 - s.z0) / s.e.tabicas.reduce((a, b) => a + b, 0);
      let z = s.z0;
      const cotasRellano: number[] = [];
      p.subidas.forEach((x) => {
        const fin = z + x.tabicas * t;
        const q = (s: number, v: number, c: number): [number, number, number] => [x.origen[0] + s * x.d[0] - v * x.d[1], x.origen[1] + s * x.d[1] + v * x.d[0], c];
        const m = e.ancho / 2;
        for (const v of [-m, m]) poner(q(0, v, z), q(x.largo, v, fin), i);
        for (const [s, c] of [[0, z], [x.largo, fin]] as const) poner(q(s, -m, c), q(s, m, c), i);
        z = fin;
        cotasRellano.push(fin);
      });
      p.rellanos.forEach((q, k) => anillo(q, cotasRellano[k]!, i));
    }
  }
  // Apoyos, como en el sólido
  const [w, h] = [LADO_APOYO_3D / 2, LADO_APOYO_3D];
  for (const a of porId(f.apoyos)) {
    const i = indice.get(a.planta);
    const z0 = i === undefined ? null : cotas[i];
    if (i === undefined || z0 === null || z0 === undefined || !Number.isFinite(a.x) || !Number.isFinite(a.y)) continue;
    nuevo(a.id, "apoyo");
    // LI: bajo una losa inclinada, lo que sube su punto
    const z = z0 + inc.subida(i, a.x, a.y) - espesorLosaEn(f, a.planta, [a.x, a.y]);
    const B: [number, number, number][] = [[-w, -w], [w, -w], [w, w], [-w, w]].map(([dx, dy]) => [a.x + dx!, a.y + dy!, z - h]);
    for (let j = 0; j < 4; j++) {
      poner(B[j]!, B[(j + 1) % 4]!, i);
      poner(B[j]!, [a.x, a.y, z], i);
    }
  }
  for (const a of porId(f.apoyosLineales)) {
    const i = indice.get(a.planta);
    const z0 = i === undefined ? null : cotas[i];
    if (i === undefined || z0 === null || z0 === undefined) continue;
    nuevo(a.id, "apoyo");
    for (let j = 1; j < a.puntos.length; j++) {
      const [A, B] = [a.puntos[j - 1]!, a.puntos[j]!];
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (!(L > 0)) continue;
      const z = z0 - espesorLosaEn(f, a.planta, [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]);
      const [nx, ny] = [(-(B[1] - A[1]) / L) * w, ((B[0] - A[0]) / L) * w];
      // LI: bajo una losa inclinada, cada punto lo que sube (las líneas, quebradas en la cumbrera)
      const ps = inc.partir(i, A, B);
      for (let j2 = 1; j2 < ps.length; j2++) {
        const [p0, p1] = [ps[j2 - 1]!, ps[j2]!];
        const [za, zb] = [z + p0.dz, z + p1.dz];
        poner([p0.p[0], p0.p[1], za], [p1.p[0], p1.p[1], zb], i);
        poner([p0.p[0] + nx, p0.p[1] + ny, za - h], [p1.p[0] + nx, p1.p[1] + ny, zb - h], i);
        poner([p0.p[0] - nx, p0.p[1] - ny, za - h], [p1.p[0] - nx, p1.p[1] - ny, zb - h], i);
      }
      const n = Math.max(1, Math.ceil(L - 1e-9));
      for (let k = 0; k <= n; k++) {
        const [x, y] = [A[0] + ((B[0] - A[0]) * k) / n, A[1] + ((B[1] - A[1]) * k) / n];
        const zk = z + inc.subida(i, x, y);
        poner([x, y, zk], [x + nx, y + ny, zk - h], i);
        poner([x + nx, y + ny, zk - h], [x - nx, y - ny, zk - h], i);
        poner([x - nx, y - ny, zk - h], [x, y, zk], i);
      }
    }
  }

  const vacio = !Number.isFinite(caja[0]);
  const c: Alambrico["caja"] = vacio ? [0, 0, 0, 1, 1, 1] : caja;
  const origen: [number, number, number] = [(c[0] + c[3]) / 2, (c[1] + c[4]) / 2, (c[2] + c[5]) / 2];
  const segmentos = new Float32Array(seg.length);
  for (let i = 0; i < seg.length; i++) segmentos[i] = seg[i]! - origen[i % 3]!;
  return { origen, segmentos, objeto: Uint32Array.from(obj), planta: Uint16Array.from(pl), objetos, plantas, caja: c };
}
