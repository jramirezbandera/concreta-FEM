/**
 * El alzado de armado de un tramo de muro (`docs/fem3d/planos.md` §16), el que va en los planos: de la
 * parrilla de cada cara, una barra de pie y una tumbada con lo que son, y la flecha que las cruza dice que
 * van en todo el largo y en todo el alto. Aparte, cada refuerzo en su recuadro, con una barra suya, el
 * ancho en que se reparten y su rótulo. Las barras una a una, en el despiece (`muros.ts`), que es opcional.
 */
import { deCara, type BarraAlzado, type PosicionAlzado } from "../comprobaciones/alzadoDespiece.ts";
import type { CaraMuro } from "../comprobaciones/armadoMuros.ts";
import { caraCorta, CARAS_POR_DEFECTO } from "../comprobaciones/carasMuro.ts";
import { cercosDeBorde } from "../comprobaciones/despieceMuros.ts";
import { anchoTexto, type Capa, type OrigenPlano } from "./dibujo.ts";
import { cortaCaja } from "./lienzo.ts";
import { CARAS, cotasTrozo, fondoTrozo, H, metros, mmACm, origenMuro, posicionesTrozo, refuerzoDe, rutaDe, textoMuro, type TrozoMuro } from "./muros.ts";
import type { Detalle } from "./zapatas.ts";

type P = [number, number];
/** En el papel: [izquierda, derecha, arriba, abajo], mm. */
type Caja = [number, number, number, number];
interface Raya {
  a: P;
  b: P;
  /** Lo que molesta un texto encima. */
  peso: number;
}

/** Con más refuerzos que éstos, y en las dos caras, un alzado por cara. */
const MUCHOS = 4;
const FILA = 2.7;
const cent = (x: number) => String(Math.round(x * 100 + 1e-6));

const refuerzosEn = (q: TrozoMuro) => (q.m.armado.refuerzos ?? []).filter((r) => Math.min(r.s[1], q.hasta) - Math.max(r.s[0], q.desde) > 1e-6);
export function carasAlzado(q: TrozoMuro): (CaraMuro | null)[] {
  const rs = refuerzosEn(q);
  return rs.length > MUCHOS && CARAS.every((c) => rs.some((r) => r.cara === c)) ? ["derecha", "izquierda"] : [null];
}

export function detalleArmado(q: TrozoMuro, trozos: readonly TrozoMuro[], nombre: (planta: string) => string, cara: CaraMuro | null = null): Detalle {
  const { m } = q;
  const { g, armado: a } = m;
  const [S0, S1] = [q.desde, q.hasta];
  const fondo = fondoTrozo(q, nombre, cara);
  const { l, X, Y, huecos } = fondo;
  const caras = g.caras ?? CARAS_POR_DEFECTO;
  const nombreCara = (c: CaraMuro) => `cara ${caras[c]}`;
  const de = (origen: string): OrigenPlano => origenMuro(g.muro, rutaDe(origen));
  const ps = posicionesTrozo(q, trozos).filter((x) => !cara || deCara(x, cara));
  const seVen = CARAS.filter((c) => !cara || c === cara);
  const [U0, U1, V1, V0] = [X(S0), X(S1), Y(g.alto), Y(0)];
  /** Una barra en el papel, de su principio a su fin. */
  const enPapel = (b: BarraAlzado): [P, P] => (b.eje === "z" ? [[X(b.en + S0), Y(b.desde)], [X(b.en + S0), Y(b.hasta)]] : [[X(b.desde + S0), Y(b.en)], [X(b.hasta + S0), Y(b.en)]]);

  // ─── Lo que ya hay: dónde no va un texto ───
  const textos: Caja[] = [];
  const rayas: Raya[] = [];
  const raya = (x: P, y: P, peso: number) => void rayas.push({ a: x, b: y, peso });
  const cajaHueco = (h: (typeof huecos)[number]): Caja => [X(Math.max(h.desde, S0)), X(Math.min(h.hasta, S1)), Y(h.z1), Y(h.z0)];
  for (const h of huecos) {
    const [u0, u1, v0, v1] = cajaHueco(h);
    textos.push([u0, u1, v0, v1]);
    // Lo que mide, si va encima
    const medio = anchoTexto(`${metros(h.hasta - h.desde)} × ${metros(h.z1 - h.z0)}`, H.texto) / 2 + 0.5;
    if (!(u1 - u0 > 2 * medio + 2 && v1 - v0 > 10)) textos.push([(u0 + u1) / 2 - medio, (u0 + u1) / 2 + medio, v0 - 3.2, v0]);
  }
  for (const p of g.plantas) raya([U0, Y(p.z)], [U1, Y(p.z)], 6);
  const pisa = (k: Caja, y: Caja) => k[0] < y[1] && k[1] > y[0] && k[2] < y[3] && k[3] > y[2];
  /** Lo que cuesta un texto en una caja; Infinity, sobre otro o fuera del muro. */
  const coste = (k: Caja): number => {
    if (k[0] < U0 + 0.6 || k[1] > U1 - 0.6 || k[2] < V1 + 0.4 || k[3] > V0 - 0.4 || textos.some((y) => pisa(k, y))) return Infinity;
    return rayas.reduce((t, r) => t + (cortaCaja(r.a, r.b, k) ? r.peso : 0), 0);
  };

  // ─── Los refuerzos: dónde está cada uno ───
  const refuerzos = ps.flatMap((x) => {
    const r = refuerzoDe(x.p.origen, a);
    if (!r) return [];
    const [s0, s1] = [Math.max(r.s[0], S0), Math.min(r.s[1], S1)];
    const [z0, z1] = [Math.max(r.z[0] - m.zBase, 0), Math.min(r.z[1] - m.zBase, g.alto)];
    if (!(s1 - s0 > 1e-6 && z1 - z0 > 1e-6)) return [];
    // El de la cara de atrás (la izquierda), un poco metido: dos en el mismo sitio se ven los dos
    const e = r.cara === "izquierda" && !cara ? 0.9 : 0;
    const barras = x.barras.filter((b) => b.propia);
    return [{ x, r, s: [s0, s1] as const, z: [z0, z1] as const, k: [X(s0) + e, X(s1) - e, Y(z1) + e, Y(z0) - e] as Caja, barras: barras.length ? barras : x.barras }];
  });
  const bordes = a.cercosBorde && a.cercosBorde.separacion > 0 && cara !== "izquierda" ? cercosDeBorde(g, a.cercosBorde.separacion).bordes.filter((b) => b.hasta > S0 && b.desde < S1) : [];
  const dinteles = [...new Set(ps.filter((x) => x.p.origen.startsWith("dinteles.")).map((x) => x.p.origen.split(".")[1]!))].map((id) => ({ id, suyas: ps.filter((x) => x.p.origen.split(".")[1] === id && x.p.origen.startsWith("dinteles.")) }));
  const cajaDintel = (suyas: readonly PosicionAlzado[]): Caja => {
    const qs = suyas.flatMap((x) => x.barras.flatMap(enPapel));
    return [Math.min(...qs.map((p) => p[0])), Math.max(...qs.map((p) => p[0])), Math.min(...qs.map((p) => p[1])), Math.max(...qs.map((p) => p[1]))];
  };
  /** Lo que se intenta no cruzar con las parrillas: los refuerzos (con sus barras), los dinteles y los bordes. */
  const zonas: Caja[] = [
    ...refuerzos.map(({ k, barras }): Caja => {
      const qs = barras.flatMap(enPapel);
      return [Math.min(k[0], ...qs.map((p) => p[0])), Math.max(k[1], ...qs.map((p) => p[0])), Math.min(k[2], ...qs.map((p) => p[1])), Math.max(k[3], ...qs.map((p) => p[1]))];
    }),
    ...dinteles.map((d) => cajaDintel(d.suyas)),
    ...bordes.map((b): Caja => [X(Math.max(b.desde, S0)), X(Math.min(b.hasta, S1)), Y(b.alto), V0]),
  ];

  // ─── Las parrillas: una barra de cada cara y dirección, y las dos flechas de reparto ───
  /** El mejor sitio de una línea de lado a lado: cerca del que se quiere, sin otra pegada y sin cruzar huecos ni refuerzos. */
  const sitio = <T>(xs: readonly { v: number; x: T }[], pie: boolean, quiere: number, otras: readonly number[]): { v: number; x: T } | undefined => {
    const [c0, c1] = pie ? [U0, U1] : [V1, V0];
    const [o0, o1] = pie ? [V1, V0] : [U0, U1];
    const cruza = (v: number, y: Caja) => {
      const [i0, i1, j0, j1] = pie ? y : [y[2], y[3], y[0], y[1]];
      return v > i0 - 1.5 && v < i1 + 1.5 ? (Math.min(j1, o1) - Math.max(j0, o0)) / (o1 - o0) : 0;
    };
    let mejor: { v: number; x: T; c: number } | undefined;
    for (const { v, x } of xs) {
      const junto = Math.min(...otras.map((y) => Math.abs(y - v)), Infinity);
      const nivel = pie ? Infinity : Math.min(...g.plantas.map((p) => Math.abs(Y(p.z) - v)));
      const c =
        Math.abs((v - c0) / (c1 - c0) - quiere) * 4 +
        huecos.reduce((t, h) => t + 12 * cruza(v, cajaHueco(h)), 0) +
        zonas.reduce((t, z) => t + (cruza(v, z) > 0 ? 1.5 + 3 * cruza(v, z) : 0), 0) +
        (junto < 5 ? 6 * (5 - junto) : 0) +
        (nivel < 3.2 ? 8 : 0) +
        (Math.min(v - c0, c1 - v) < 2.5 ? 8 : 0);
      if (!mejor || c < mejor.c - 1e-9) mejor = { v, x, c };
    }
    return mejor;
  };
  const deParrilla = (c: CaraMuro, dir: "vertical" | "horizontal") => {
    const todas = ps.filter((x) => x.p.origen === `${dir}.${c}` && x.p.papel !== "esquina").flatMap((x) => x.barras.filter((b) => dir === "horizontal" || b.propia).map((b) => ({ b, espera: x.p.papel === "espera" })));
    const en = [...new Set(todas.map((x) => Math.round(x.b.en * 1e4) / 1e4))];
    return en.map((v) => ({ v: dir === "vertical" ? X(v + S0) : Y(v), x: todas.filter((y) => Math.abs(y.b.en - v) < 1e-3) }));
  };
  const cada = (c0: number, c1: number) => Array.from({ length: Math.max(1, Math.floor(c1 - c0)) }, (_, i) => ({ v: c0 + i + 0.5, x: null }));
  // De izquierda a derecha: la de una cara, la de la otra y la flecha de las tumbadas. Lo mismo de abajo arriba, en la planta de abajo
  const planta = (g.plantas[1]?.z ?? g.alto) / g.alto;
  const deBajo = (f: number) => 1 - f * planta;
  const [usadosU, usadosV]: [number[], number[]] = [[], []];
  const pies = seVen.flatMap((c, i) => {
    const x = sitio(deParrilla(c, "vertical"), true, 0.24 + 0.12 * i, usadosU);
    return x ? (usadosU.push(x.v), [{ ...x, c }]) : [];
  });
  const tumbadas = seVen.flatMap((c, i) => {
    const x = sitio(deParrilla(c, "horizontal"), false, deBajo(0.2 + 0.14 * i), usadosV);
    return x ? (usadosV.push(x.v), [{ ...x, c }]) : [];
  });
  const repartoPies = pies.length ? sitio(cada(V1, V0), false, deBajo(0.88), usadosV) : undefined;
  if (repartoPies) usadosV.push(repartoPies.v);
  const repartoTumbadas = tumbadas.length ? sitio(cada(U0, U1), true, 0.76, usadosU) : undefined;
  if (repartoTumbadas) usadosU.push(repartoTumbadas.v);

  const linea = (capa: Capa, x: P, y: P, peso: number) => (l.linea(capa, [x, y]), raya(x, y, peso));
  /** Una línea de reparto con sus dos puntas de flecha y un círculo en cada barra que cruza. */
  const reparto = (x: P, y: P, cruces: readonly P[]) => {
    linea("reparto", x, y, 5);
    const d = Math.hypot(y[0] - x[0], y[1] - x[1]);
    const n: P = [(y[0] - x[0]) / d, (y[1] - x[1]) / d];
    const f = Math.min(1.8, d / 4);
    for (const [p, s] of [[x, 1], [y, -1]] as const) l.linea("reparto", [[p[0] + s * f * n[0] - 0.3 * f * n[1], p[1] + s * f * n[1] + 0.3 * f * n[0]], p, [p[0] + s * f * n[0] + 0.3 * f * n[1], p[1] + s * f * n[1] - 0.3 * f * n[0]]]);
    for (const p of cruces) l.circulo("reparto", p[0], p[1], 0.6);
  };
  for (const { c, v: u, x } of pies)
    l.marcar(de(`vertical.${c}`), () => {
      const suben = x.filter((y) => !y.espera).sort((y, z) => y.b.desde - z.b.desde);
      for (const { b, espera } of x) {
        // La que solapa con otra, pegada a ella: se ve dónde acaba cada una
        const d = espera ? 0.8 : (suben.findIndex((y) => y.b === b) % 2) * 0.8;
        const [p0, p1] = [Y(b.desde), Y(b.hasta)];
        const [pat0, pat1] = (b.patillas ?? [0, 0]).map((t) => Math.min(l.mm(t), 3));
        l.linea("armadura", [...(pat0 ? [[u + d + pat0, p0] as P] : []), [u + d, p0], [u + d, p1], ...(pat1 ? [[u + d + pat1, p1] as P] : [])]);
        raya([u + d, p0], [u + d, p1], 20);
      }
    });
  for (const { c, v, x } of tumbadas) l.marcar(de(`horizontal.${c}`), () => x.forEach(({ b }) => linea("armadura", [X(b.desde + S0) + 0.8, v], [X(b.hasta + S0) - 0.8, v], 20)));
  if (repartoPies) reparto([U0, repartoPies.v], [U1, repartoPies.v], pies.map((p): P => [p.v, repartoPies.v]));
  if (repartoTumbadas) reparto([repartoTumbadas.v, V0], [repartoTumbadas.v, V1], tumbadas.filter((t) => t.x.some(({ b }) => X(b.desde + S0) < repartoTumbadas.v && X(b.hasta + S0) > repartoTumbadas.v)).map((t): P => [repartoTumbadas.v, t.v]));

  // ─── Los refuerzos, los dinteles y los cercos de borde ───
  const puestos = refuerzos.map((y) => {
    const { x, r, k, barras } = y;
    const pie = r.direccion === "vertical";
    // Su barra: la del medio, sin pisar las parrillas ni las de otro refuerzo
    const orden = [...barras].sort((b, c) => b.en - c.en);
    const otras = [...rayas];
    const b = orden.map((z, i) => {
      const [p0, p1] = enPapel(z);
      const v = pie ? p0[0] : p0[1];
      const cerca = otras.filter((o) => o.peso >= 20 && (pie ? Math.abs(o.a[0] - o.b[0]) < 1e-6 : Math.abs(o.a[1] - o.b[1]) < 1e-6)).map((o) => Math.abs((pie ? o.a[0] : o.a[1]) - v));
      const junto = Math.min(...cerca, Infinity);
      return { z, p0, p1, c: Math.abs(i / Math.max(1, orden.length - 1) - 0.5) + (junto < 2.5 ? 5 - junto : 0) };
    }).reduce((p, z) => (z.c < p.c - 1e-9 ? z : p));
    let ancho: P[] = [];
    l.marcar(de(x.p.origen), () => {
      l.rect("armaduraOtra", k[0], k[2], k[1] - k[0], k[3] - k[2]);
      for (const [p, z] of [[[k[0], k[2]], [k[1], k[2]]], [[k[0], k[3]], [k[1], k[3]]], [[k[0], k[2]], [k[0], k[3]]], [[k[1], k[2]], [k[1], k[3]]]] as [P, P][]) raya(p, z, 2);
      const [pat0, pat1] = (b.z.patillas ?? [0, 0]).map((t) => Math.min(l.mm(t), 3));
      const d: P = pie ? [1, 0] : [0, 1];
      l.linea("armadura", [...(pat0 ? [[b.p0[0] + pat0 * d[0], b.p0[1] + pat0 * d[1]] as P] : []), b.p0, b.p1, ...(pat1 ? [[b.p1[0] + pat1 * d[0], b.p1[1] + pat1 * d[1]] as P] : [])]);
      raya(b.p0, b.p1, 20);
      // El ancho en que se reparten: a un tercio del recuadro, lejos de otra flecha
      const [c0, c1] = pie ? [k[2], k[3]] : [k[0], k[1]];
      const en = [...(pie === (c0 - V1 < V0 - c1) ? [0.2, 0.3] : [0.8, 0.7]), 0.5, 0.35, 0.65, 0.2, 0.8].map((f) => c0 + f * (c1 - c0)).map((v) => ({ v, junto: Math.min(...otras.filter((o) => (pie ? Math.abs(o.a[1] - o.b[1]) < 1e-6 && Math.min(o.a[0], o.b[0]) < k[1] && Math.max(o.a[0], o.b[0]) > k[0] : Math.abs(o.a[0] - o.b[0]) < 1e-6 && Math.min(o.a[1], o.b[1]) < k[3] && Math.max(o.a[1], o.b[1]) > k[2])).map((o) => Math.abs((pie ? o.a[1] : o.a[0]) - v)), 3) })).reduce((p, z) => (z.junto > p.junto + 1e-9 ? z : p)).v;
      ancho = pie ? [[k[0], en], [k[1], en]] : [[en, k[3]], [en, k[2]]];
      reparto(ancho[0]!, ancho[1]!, [pie ? [b.p0[0], en] : [en, b.p0[1]]]);
    });
    return { ...y, b, ancho, en: (pie ? [b.p0[0], ancho[0]![1]] : [ancho[0]![0], b.p0[1]]) as P };
  });
  for (const { suyas } of dinteles)
    for (const x of suyas)
      l.marcar(de(x.p.origen), () => {
        const cercos = x.p.papel === "cercos";
        for (const b of x.barras) linea(cercos ? "cercos" : "armadura", ...enPapel(b), cercos ? 4 : 20);
      });
  if (bordes.length)
    l.marcar(de("cercosBorde"), () => {
      for (const b of bordes) for (const z of b.filas) linea("cercos", [X(Math.max(b.desde, S0)), Y(z)], [X(Math.min(b.hasta, S1)), Y(z)], 4);
    });

  // ─── Los rótulos de las parrillas, sobre su barra ───
  const rotular = (origen: string, filas: readonly string[], pie: boolean, v: number, tramos: readonly (readonly [number, number])[], quiere: number, tope = 15): boolean => {
    let mejor: { t: string; k: Caja; c: number } | undefined;
    filas.forEach((t, f) => {
      const w = anchoTexto(t, H.texto);
      for (const [c0, c1] of tramos)
        for (let c = c0 + w / 2 + 1; c <= c1 - w / 2 - 1; c += 0.5)
          for (const lado of [0, 1]) {
            const k: Caja = pie ? (lado ? [v + 0.4 + 0.8, v + 3.7, c - w / 2, c + w / 2] : [v - 2.9, v - 0.4, c - w / 2, c + w / 2]) : lado ? [c - w / 2, c + w / 2, v + 0.4, v + 2.9] : [c - w / 2, c + w / 2, v - 2.9, v - 0.4];
            const x = coste(pie ? [k[0], k[1], k[2] - 0.5, k[3] + 0.5] : [k[0] - 0.5, k[1] + 0.5, k[2], k[3]]) + 2 * f + 1.5 * lado + Math.abs(c - quiere) / 25;
            if (Number.isFinite(x) && (!mejor || x < mejor.c - 1e-9)) mejor = { t, k, c: x };
          }
    });
    const m = mejor;
    if (!m || m.c > tope) return false;
    textos.push(m.k);
    l.marcar(de(origen), () => (pie ? l.texto(m.t, m.k[1] - 0.4, (m.k[2] + m.k[3]) / 2, H.texto, { h: "centro", v: "base", giro: 90 }) : l.texto(m.t, (m.k[0] + m.k[1]) / 2, m.k[3] - 0.4, H.texto, { h: "centro", v: "base" })));
    return true;
  };

  // ─── Un rótulo con una línea hasta lo suyo, donde menos estorbe ───
  const fuera: [number, number][] = [];
  /** `estrecho`, lo mismo en más filas, si no cabe; `lejos`, de dónde sale la línea de uno que va fuera (no de su flecha: parecería que llega hasta allí). */
  const conGuia = (origen: string, ancho: readonly string[], ancla: P, junto: Caja, estrecho?: readonly string[], lejos: P = ancla) => {
    const mide = (filas: readonly string[]) => [Math.max(...filas.map((t) => anchoTexto(t, H.texto))), filas.length * FILA] as const;
    let mejor: { k: Caja; c: number; guia: [P, P] | null; filas: readonly string[] } | undefined;
    const prueba = (filas: readonly string[], w: number, h: number, de: number, u: number, v: number) => {
      const k: Caja = [u, u + w, v, v + h];
      const c = coste([u - 0.8, u + w + 0.8, v - 0.2, v + h + 0.2]);
      if (!Number.isFinite(c)) return;
      // Pegado a lo suyo no hace falta la línea
      const separa = Math.max(junto[0] - k[1], k[0] - junto[1], junto[2] - k[3], k[2] - junto[3]);
      const pega = separa < 1.6 && separa > -h - 1 && k[1] > junto[0] - 1.6 && k[0] < junto[1] + 1.6;
      const p: P = [k[1] < ancla[0] ? k[1] + 0.5 : k[0] > ancla[0] ? k[0] - 0.5 : ancla[0], Math.max(k[2], Math.min(k[3], ancla[1]))];
      if (p[0] === ancla[0]) p[1] = k[3] < ancla[1] ? k[3] + 0.4 : k[2] - 0.4;
      const guia: [P, P] | null = pega ? null : [p, ancla];
      // En línea con su flecha, parecería la flecha
      const enLinea = guia && lejos !== ancla && Math.abs(lejos[0] === ancla[0] ? p[1] - ancla[1] : p[0] - ancla[0]) < 0.2 * Math.hypot(p[0] - ancla[0], p[1] - ancla[1]);
      const x = de + c + (enLinea ? 8 : 0) + Math.max(0, separa) * 0.25 + (guia ? 3 + textos.filter((y) => cortaCaja(p, ancla, y)).length * 8 + Math.hypot(p[0] - ancla[0], p[1] - ancla[1]) * 0.08 : 0);
      if (!mejor || x < mejor.c - 1e-9) mejor = { k, c: x, guia, filas };
    };
    const LEJOS = 45;
    for (const [filas, de] of [[ancho, 0], ...(estrecho ? [[estrecho, 4] as const] : [])] as const) {
      const [w, h] = mide(filas);
      for (let v = Math.max(V1, junto[2] - LEJOS); v <= Math.min(V0, junto[3] + LEJOS); v += 1) for (let u = Math.max(U0, junto[0] - LEJOS - w); u <= Math.min(U1, junto[1] + LEJOS); u += 1.5) prueba(filas, w, h, de, u, v);
    }
    let r = mejor;
    const u = U1 + 11;
    if (!r || r.c > 12 + 0.12 * (u - ancla[0])) {
      // Sin sitio dentro: a la derecha, más allá de la cota del alto
      const [w, h] = mide(ancho);
      // a su altura o lo más cerca que quede sitio
      const libre = (y: number) => y >= V1 && y + h <= V0 && fuera.every(([a0, a1]) => y + h + 1.4 <= a0 || y >= a1 + 1.4);
      const suya = lejos[1] - h / 2;
      let v = V1;
      for (let d = 0; d <= V0 - V1; d += 0.5) {
        const y = [suya - d, suya + d].find(libre);
        if (y === undefined) continue;
        v = y;
        break;
      }
      fuera.push([v, v + h]);
      r = { k: [u, u + w, v, v + h], c: 0, guia: [[u - 0.5, v + h / 2], lejos], filas: ancho };
    }
    const { k, guia, filas } = r;
    textos.push([k[0] - 0.4, k[1] + 0.4, k[2] - 0.2, k[3] + 0.2]);
    l.marcar(de(origen), () => {
      if (guia) {
        l.linea("simbolos", guia);
        raya(...guia, 3);
      }
      filas.forEach((t, i) => l.texto(t, k[0], k[2] + (i + 1) * FILA - 0.6, H.texto, { v: "base" }));
    });
  };

  for (const { c, v, x } of tumbadas) {
    const t = textoMuro(a.horizontal[c]);
    const filas = [`${nombreCara(c)[0]!.toUpperCase()}${nombreCara(c).slice(1)}: ${t}`, `${caraCorta(caras[c])} ${t}`];
    const u = X(x[0]!.b.desde + S0) + 2;
    if (!rotular(`horizontal.${c}`, filas, false, v, x.map(({ b }) => [X(b.desde + S0), X(b.hasta + S0)] as const), U0 + 0.56 * (U1 - U0))) conGuia(`horizontal.${c}`, [filas[0]!], [u, v], [u, u, v, v]);
  }
  for (const { c, v, x } of pies) {
    const t = textoMuro(a.vertical[c]);
    const suyas = x.filter((y) => !y.espera);
    const filas = [`${nombreCara(c)[0]!.toUpperCase()}${nombreCara(c).slice(1)}: ${t}`, `${caraCorta(caras[c])} ${t}`];
    const w = Y(0.9 * g.alto);
    if (!rotular(`vertical.${c}`, filas, true, v, suyas.map(({ b }) => [Y(b.hasta), Y(b.desde)] as const), Y(0.62 * planta * g.alto))) conGuia(`vertical.${c}`, [filas[0]!], [v, w], [v, v, w, w]);
  }
  // ─── Los rótulos de lo demás ───
  /** Los bordes desde los que se mide a lo largo, y las cotas desde las que se mide a lo alto, m del muro. */
  const [refsS, refsZ] = [[S0, S1, ...huecos.flatMap((h) => [h.desde, h.hasta])], g.plantas.map((p) => p.z)];
  /** Lo que separa un recuadro de donde se mide: nada si ya toca algo; si no, su distancia al más cercano. */
  const separa = (c: readonly [number, number], refs: readonly number[], pegados: readonly number[] = [], junto = 0.05): { ref: number; c: number } | null => {
    if (c.some((x) => [...refs, ...pegados].some((r) => Math.abs(r - x) < junto))) return null;
    return c.flatMap((x) => refs.filter((r) => (x === c[0] ? r < x : r > x)).map((ref) => ({ ref, c: x }))).reduce<{ ref: number; c: number } | null>((p, x) => (!p || Math.abs(x.ref - x.c) < Math.abs(p.ref - p.c) - 1e-9 ? x : p), null);
  };
  for (const { x, r, s, k, b, en, ancho } of puestos) {
    const pie = r.direccion === "vertical";
    const mide = pie ? s[1] - s[0] : (k[3] - k[2]) * l.k;
    const barra = `${textoMuro(r.barras)} L=${cent(x.p.largo)}`;
    /** Lo que no cabe acotado va escrito. */
    const falta: string[] = [];
    // Dónde está: lo que hay hasta el extremo, el hueco o la planta más cercanos
    l.marcar(de(x.p.origen), () => {
      const situar = (p: P, z: P, t: string) => {
        const w = anchoTexto(t, H.texto) / 2 + 0.4;
        const c: P = [(p[0] + z[0]) / 2, (p[1] + z[1]) / 2];
        const caja: Caja = pieza(p, z) ? [c[0] - 3.2, c[0] + 0.4, c[1] - w, c[1] + w] : [c[0] - w, c[0] + w, c[1] - 3.2, c[1] + 0.4];
        if (Math.hypot(z[0] - p[0], z[1] - p[1]) < 2 * w || coste(caja) > 5) return false;
        l.cota(p, z, p, t, H.texto, true);
        textos.push(caja);
        raya(p, z, 4);
        return true;
      };
      const pieza = (p: P, z: P) => Math.abs(p[0] - z[0]) < 1e-6;
      // (pegado a otro refuerzo, su sitio ya se ve)
      const es = separa(s, refsS, puestos.filter((y) => y.x !== x).flatMap((y) => [...y.s]));
      if (es) {
        const d = Math.abs(es.ref - es.c);
        const v = pie ? ancho[0]![1] : (k[2] + k[3]) / 2;
        const [u0, u1] = [X(Math.min(es.ref, es.c)), X(Math.max(es.ref, es.c))];
        if (![v, k[2], k[3], k[2] + 3.4, k[3] - 3.4].some((y) => situar([u0, y], [u1, y], metros(d)))) falta.push(`a ${metros(d)} m ${es.ref <= S0 + 1e-6 ? "del principio" : es.ref >= S1 - 1e-6 ? "del final" : "del hueco"}`);
      }
      const suZ: readonly [number, number] = pie ? [b.z.desde, b.z.hasta] : [(Y(0) - k[3]) * l.k, (Y(0) - k[2]) * l.k];
      const ez = separa(suZ, refsZ, [], 0.1);
      if (ez) {
        const d = Math.abs(ez.ref - ez.c);
        const [v0, v1] = [Y(Math.max(ez.ref, ez.c)), Y(Math.min(ez.ref, ez.c))];
        const us = pie ? [b.p0[0], k[1], k[0]] : [k[0], k[1], (k[0] + k[1]) / 2];
        if (!us.some((u) => situar([u, v1], [u, v0], metros(d)))) falta.push(`${pie ? "las barras, " : ""}a ${metros(d)} m ${ez.ref < ez.c ? "por encima" : "por debajo"} de ${nombre(g.plantas.find((p) => p.z === ez.ref)!.id)}`);
      }
    });
    // El ancho, sobre su flecha, a un lado u otro de la barra
    const [c0, c1] = pie ? [ancho[0]![0], ancho[1]![0]] : [ancho[1]![1], ancho[0]![1]];
    const corta = caraCorta(caras[r.cara]).replace(/\.$/, "").toLowerCase();
    const [p0, p1] = pie ? [b.p1[1], b.p0[1]] : [b.p0[0], b.p1[0]];
    // Una barra corta deja asomar su rótulo por las puntas
    const asoma = Math.max(3, (30 - (p1 - p0)) / 2 + 3);
    const enBarra = rotular(x.p.origen, [`Refuerzo ${nombreCara(r.cara)}: ${barra}`, `Refuerzo ${corta}. ${barra}`, `Ref. ${corta}. ${barra}`], pie, pie ? b.p0[0] : b.p0[1], [[p0 - asoma, p1 + asoma]], (p0 + p1) / 2, 8);
    const enFlecha = rotular(x.p.origen, [metros(mide)], !pie, pie ? ancho[0]![1] : ancho[0]![0], [[c0, c1]], (c0 + c1) / 2, 6);
    if (!enFlecha) falta.unshift(`en ${metros(mide)} m`);
    if (!enBarra) {
      // La punta de la barra que queda más lejos de la flecha
      const punta: P = pie ? [b.p0[0], b.p0[1] - en[1] > en[1] - b.p1[1] ? b.p0[1] - 2 : b.p1[1] + 2] : [en[0] - b.p0[0] > b.p1[0] - en[0] ? b.p0[0] + 2 : b.p1[0] - 2, b.p0[1]];
      const resto = [...falta];
      conGuia(x.p.origen, [`Refuerzo, ${nombreCara(r.cara)}`, `${barra}${enFlecha ? "" : `, ${resto.shift()}`}`, ...resto], en, k, ["Refuerzo,", nombreCara(r.cara), textoMuro(r.barras), `L=${cent(x.p.largo)}`, ...falta], punta);
    }
    else if (falta.length) conGuia(x.p.origen, falta, en, k);
  }
  for (const { id, suyas } of dinteles) {
    const d = a.dinteles?.[id];
    if (!d) continue;
    const k = cajaDintel(suyas);
    conGuia(`dinteles.${id}.inferior`, [`Dintel: inf. ${d.inferior.n}Ø${d.inferior.diametro}, sup. ${d.superior.n}Ø${d.superior.diametro}`, `Cercos ${textoMuro(d.cercos)}`], [k[1] - 2, k[3]], k);
  }
  if (bordes.length) {
    const b = bordes[0]!;
    const k: Caja = [X(Math.max(b.desde, S0)), X(Math.min(b.hasta, S1)), Y(b.alto), V0];
    conGuia("cercosBorde", [`Cercos de borde Ø${a.cercosBorde!.diametro}c/${mmACm(a.cercosBorde!.separacion)}`], [(k[0] + k[1]) / 2, (k[2] + k[3]) / 2], k);
  }
  cotasTrozo(fondo, q);
  return l.dibujo(`muro-${g.muro}-${q.tramo}-${q.parte}${cara ? `-${cara}` : ""}`);
}
