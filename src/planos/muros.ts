/**
 * Fase PL, PL4 (`docs/fem3d/planos.md` §13): los muros de hormigón. Cada tramo, en alzado y visto desde su
 * cara derecha, con sus plantas, sus huecos, sus parrillas y sus refuerzos; y una sección de cada muro con
 * sus dos caras. Las barras, una a una, en su cuadro de despiece (`despieceMuros.ts`).
 */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ObraProyecto } from "../agente/obra.ts";
import { DATOS_ARMADO } from "../comprobaciones/armado.ts";
import { textoHorquillas, type ArmadoMuro, type BarrasMuro, type CaraMuro } from "../comprobaciones/armadoMuros.ts";
import { cercosDeBorde, despieceMuro, type Despiece, type GeometriaDespieceMuro } from "../comprobaciones/despieceMuros.ts";
import { cotasPlantas } from "../compilador/cotas.ts";
import type { ModeloFisico, Muro } from "../compilador/fisico.ts";
import { datosDespieceMuro } from "../visor/datosDespiece.ts";
import { anchoTexto, type OrigenPlano, type Primitiva, type Vec2 } from "./dibujo.ts";
import type { Cuadro } from "./formato.ts";
import { cortaCaja, Lienzo } from "./lienzo.ts";
import { conSigno } from "./replanteo.ts";
import { bandaMuro, comoNumeros, type Detalle } from "./zapatas.ts";

export const ESCALA_MUROS = 50;
/** Lo que se dibuja a la izquierda de un alzado (los nombres de las plantas), mm. */
export const MARGEN_ALZADO = 27;

export interface MuroPlano {
  muro: Muro;
  g: GeometriaDespieceMuro;
  armado: ArmadoMuro;
  despiece: Despiece;
  /** De cada tramo, sus estaciones en el eje, m. */
  tramos: [number, number][];
  zBase: number;
  recubrimiento: number;
}

/** Un trozo de un tramo que cabe en la hoja. */
export interface TrozoMuro {
  m: MuroPlano;
  tramo: number;
  desde: number;
  hasta: number;
  parte: number;
  de: number;
}

const H = { titulo: 3.2, medidas: 2.2, texto: 1.8 } as const;
const cent = (x: number) => String(Math.round(x * 100 + 1e-6));
const mmACm = (x: number) => (x / 10).toFixed(1).replace(/\.0$/, "").replace(".", ",");
const metros = (x: number) => x.toFixed(2).replace(".", ",");
const textoMuro = (b: BarrasMuro) => `Ø${b.diametro}c/${mmACm(b.separacion)}`;
const CARAS = ["izquierda", "derecha"] as const;

export function murosPlano(f: ModeloFisico, armado: ArmadoProyecto | undefined, obra: ObraProyecto | undefined): { muros: MuroPlano[]; sin: string[] } {
  const muros: MuroPlano[] = [];
  const sin: string[] = [];
  const cotas = cotasPlantas(f.plantas);
  for (const w of [...(f.muros ?? [])].sort((a, b) => comoNumeros(a.id, b.id))) {
    if (f.materiales.find((x) => x.id === w.material)?.tipo !== "hormigon") continue;
    const a = armado?.muros?.[w.id];
    const d = datosDespieceMuro(f, w.id, armado?.zapatasCorridas, obra?.armado);
    if (!a || !d) {
      sin.push(w.id);
      continue;
    }
    const tramos: [number, number][] = [];
    let s = 0;
    for (let i = 0; i + 1 < w.puntos.length; i++) {
      const L = Math.hypot(w.puntos[i + 1]![0]! - w.puntos[i]![0]!, w.puntos[i + 1]![1]! - w.puntos[i]![1]!);
      if (L > 1e-9) tramos.push([s, s + L]);
      s += L;
    }
    muros.push({ muro: w, g: d.geometria, armado: a, despiece: despieceMuro(d.geometria, a, d.datos), tramos, zBase: cotas[f.plantas.findIndex((p) => p.id === w.desde)] ?? 0, recubrimiento: obra?.armado?.recubrimiento ?? DATOS_ARMADO.recubrimiento });
  }
  return { muros, sin };
}

/** Los tramos de un muro, partidos en los que caben en `ancho` mm. */
export function trozosMuro(m: MuroPlano, ancho: number): TrozoMuro[] {
  const util = ((ancho - MARGEN_ALZADO - 10) * ESCALA_MUROS) / 1000;
  return m.tramos.flatMap(([a, b], i) => {
    const n = Math.max(1, Math.ceil((b - a) / util - 1e-9));
    return Array.from({ length: n }, (_, k): TrozoMuro => ({ m, tramo: i + 1, desde: a + ((b - a) * k) / n, hasta: a + ((b - a) * (k + 1)) / n, parte: k + 1, de: n }));
  });
}

export function detalleTrozo(q: TrozoMuro, nombre: (planta: string) => string): Detalle {
  const { m } = q;
  const { g, armado: a } = m;
  const l = new Lienzo(ESCALA_MUROS);
  const [S0, S1] = [q.desde, q.hasta];
  const [t0, t1] = m.tramos[q.tramo - 1]!;
  const X = (s: number) => MARGEN_ALZADO + l.mm(s - S0);
  const W = l.mm(S1 - S0);
  const de = (ruta: string): OrigenPlano => ({ tipo: "armado", de: "muros", partes: [{ pieza: g.muro, clave: g.muro }], ruta });
  l.texto(`Muro ${g.muro}${m.tramos.length > 1 ? `, tramo ${q.tramo}` : ""}${q.de > 1 ? ` (parte ${q.parte} de ${q.de})` : ""}`, 0, 0, H.titulo, { negrita: true });
  l.texto(`Espesor ${metros(g.espesor)} m. Visto desde su cara derecha`, 0, H.titulo + 1.4, H.medidas);
  const V0 = H.titulo + H.medidas + 9 + l.mm(g.alto);
  const Y = (z: number) => V0 - l.mm(z);
  // ─── El muro, sus plantas y sus huecos ───
  l.rect("muros", X(S0), Y(g.alto), W, l.mm(g.alto));
  for (const p of g.plantas) {
    l.linea("ejes", [[MARGEN_ALZADO - 8, Y(p.z)], [X(S1) + 3, Y(p.z)]]);
    l.texto(nombre(p.id), 0, Y(p.z) - 0.6, H.texto, { v: "base", negrita: true });
    l.texto(conSigno(m.zBase + p.z), 0, Y(p.z) + 0.6, H.texto);
  }
  const hz = g.zapata?.h;
  if (hz) {
    l.linea("cimentacion", [[X(S0) - 3, Y(0)], [X(S0) - 3, Y(-hz)], [X(S1) + 3, Y(-hz)], [X(S1) + 3, Y(0)]]);
    l.linea("cimentacion", [[X(S0) - 3, Y(0)], [X(S0), Y(0)]]);
    l.linea("cimentacion", [[X(S1), Y(0)], [X(S1) + 3, Y(0)]]);
  }
  const huecos = g.huecos.filter((h) => h.hasta > S0 + 1e-6 && h.desde < S1 - 1e-6);
  for (const h of huecos) {
    const [u0, u1, v0, v1] = [X(Math.max(h.desde, S0)), X(Math.min(h.hasta, S1)), Y(h.z1), Y(h.z0)];
    l.rect("huecos", u0, v0, u1 - u0, v1 - v0);
    l.linea("huecos", [[u0, v0], [u1, v1]]);
    l.linea("huecos", [[u0, v1], [u1, v0]]);
    // Lo que mide, dentro y arriba, donde no llegan las diagonales; si no cabe, encima
    const t = `${metros(h.hasta - h.desde)} × ${metros(h.z1 - h.z0)}`;
    const cabe = u1 - u0 > anchoTexto(t, H.texto) + 7 && v1 - v0 > 10;
    l.texto(t, (u0 + u1) / 2, cabe ? v0 + 1 : v0 - 0.8, H.texto, { h: "centro", ...(cabe ? {} : { v: "base" as const }) });
  }
  // ─── Las parrillas: una barra de cada una ───
  const lejos = (s: number, xs: readonly { desde: number; hasta: number }[], m_: number) => xs.every((h) => s < h.desde - m_ || s > h.hasta + m_);
  const enRefuerzo = (a.refuerzos ?? []).map((r) => ({ desde: r.s[0], hasta: r.s[1] }));
  const libreS = (s: number) => lejos(s, huecos, 0.15);
  const L = S1 - S0;
  // Lo que ocupa el rótulo de cada dintel con armado propio
  const textoDintel = (h: (typeof huecos)[number]) => {
    const i = g.huecos.indexOf(h);
    const d = a.dinteles?.[`${g.muro}:H${i + 1}`];
    return d && `Dintel ${i + 1}: inf. ${d.inferior.n}Ø${d.inferior.diametro}, sup. ${d.superior.n}Ø${d.superior.diametro}, cØ${d.cercos.diametro}c/${mmACm(d.cercos.separacion)}`;
  };
  const enDintel = huecos.flatMap((h) => {
    const t = textoDintel(h);
    const w = t ? (anchoTexto(t, H.texto) / 2 + 2) * l.k : 0;
    return t ? [{ desde: (h.desde + h.hasta) / 2 - w, hasta: (h.desde + h.hasta) / 2 + w, z: h.z1 }] : [];
  });
  const elegir = (xs: readonly number[], usados: readonly number[], separa: number) => {
    const lejosDeOtras = (x: number) => usados.every((u) => Math.abs(u - x) > separa);
    const buenas = [(x: number) => lejos(x, enRefuerzo, 0.12) && lejos(x, enDintel, 0) && lejosDeOtras(x), (x: number) => lejos(x, enDintel, 0) && lejosDeOtras(x), lejosDeOtras, () => true];
    for (const vale of buenas) {
      const x = xs.find((y) => libreS(y) && vale(y));
      if (x !== undefined) return x;
    }
    return xs[0]!;
  };
  const fr = (a0: number, b0: number, ts: readonly number[]) => ts.map((t) => a0 + t * (b0 - a0));
  const usadosS: number[] = [];
  const [pz0, pz1] = [g.plantas[0]!.z, g.plantas[1]?.z ?? g.alto];
  CARAS.forEach((cara) => {
    const b = a.vertical[cara];
    const s = elegir(fr(S0, S1, Array.from({ length: 44 }, (_, i) => 0.07 + i * 0.02)), usadosS, 5 * l.k);
    usadosS.push(s);
    l.marcar(de(`vertical.${cara}`), () => {
      for (let k = 0; k + 1 < g.plantas.length; k++) {
        const [p0, p1] = [g.plantas[k]!, g.plantas[k + 1]!];
        const suyas = m.despiece.posiciones.filter((p) => p.origen === `vertical.${cara}` && p.papel === "vertical" && p.que.endsWith(`${p0.id} → ${p1.id}`));
        const x = suyas.reduce<(typeof suyas)[number] | undefined>((y, p) => (!y || p.n > y.n ? p : y), undefined);
        if (!x) continue;
        const ultima = k + 2 === g.plantas.length;
        const pat = ultima && x.forma.tramos.length > 1 ? Math.min(...x.forma.tramos) : 0;
        const recto = Math.max(...x.forma.tramos);
        const u = X(s) + (k % 2) * 0.8;
        l.linea("armadura", [[u, Y(p0.z)], [u, Y(p0.z + recto)], ...(pat ? [[u + l.mm(pat), Y(p0.z + recto)] as [number, number]] : [])]);
        const t = `${cara === "izquierda" ? "Izq." : "Dcha."} ${textoMuro(b)} L=${cent(x.largo)}`;
        const semi = anchoTexto(t, H.texto) / 2 + 0.8;
        // A la altura de su planta en que no pisa el rótulo de un dintel ni una horizontal
        const estorban = [...enDintel.filter((d) => u > X(d.desde) - 1 && u - 3 < X(d.hasta) + 1).map((d) => [Y(d.z) - 6.4, Y(d.z) - 1] as const), ...(k ? [] : [0.12, 0.26].map((q) => [Y(pz0 + q * (pz1 - pz0)) - 0.3, Y(pz0 + q * (pz1 - pz0)) + 0.3] as const))];
        const alturas = [k ? 0.5 : 0.66, 0.6, 0.7, 0.5, 0.75, 0.8, 0.4, 0.3, 0.2].map((q) => Y(p0.z + q * (p1.z - p0.z)));
        const v = alturas.find((y) => y - semi > Y(p1.z) && y + semi < Y(p0.z) && estorban.every(([a0, a1]) => y + semi < a0 || y - semi > a1)) ?? alturas[0]!;
        l.texto(t, u - 0.8, v, H.texto, { h: "centro", v: "base", giro: 90 });
      }
    });
  });
  const usadosZ: number[] = [];
  CARAS.forEach((cara) => {
    const b = a.horizontal[cara];
    const z = pz0 + (cara === "izquierda" ? 0.12 : 0.26) * (pz1 - pz0);
    usadosZ.push(z);
    // Se corta en los huecos que encuentra
    const cortan = huecos.filter((h) => z > h.z0 && z < h.z1).sort((x, y) => x.desde - y.desde);
    const puntos = [S0, ...cortan.flatMap((h) => [Math.max(h.desde, S0), Math.min(h.hasta, S1)]), S1];
    const medio = (anchoTexto(`Dcha. ${textoMuro(b)}`, H.texto) / 2 + 1) * l.k;
    const cabe = (s: number) => s - medio > S0 && s + medio < S1 && lejos(s, cortan, medio) && usadosS.every((u) => s + medio < u - 3.4 * l.k || s - medio > u + 1.4 * l.k);
    const candidatos = [0.62, ...Array.from({ length: 45 }, (_, i) => 0.06 + i * 0.02)].map((t) => S0 + L * t);
    const rotulo = candidatos.find((s) => cabe(s) && lejos(s, enRefuerzo, medio)) ?? candidatos.find(cabe);
    l.marcar(de(`horizontal.${cara}`), () => {
      for (let i = 0; i < puntos.length; i += 2) if (puntos[i + 1]! - puntos[i]! > 0.1) l.linea("armadura", [[X(puntos[i]!) + 1, Y(z)], [X(puntos[i + 1]!) - 1, Y(z)]]);
      // Si no cabe en ningún sitio, fuera, en su punta
      const t = `${cara === "izquierda" ? "Izq." : "Dcha."} ${textoMuro(b)}`;
      if (rotulo !== undefined) l.texto(t, X(rotulo), Y(z) - 0.8, H.texto, { h: "centro", v: "base" });
      else l.texto(t, X(S0) - 1.2, Y(z), H.texto, { h: "derecha", v: "medio" });
    });
  });
  const puestosR: [number, number][] = [];
  // ─── Los refuerzos, los dinteles y los cercos de borde ───
  (a.refuerzos ?? []).forEach((r, i) => {
    const [s0, s1] = [Math.max(r.s[0], S0), Math.min(r.s[1], S1)];
    const [z0, z1] = [Math.max(r.z[0] - m.zBase, 0), Math.min(r.z[1] - m.zBase, g.alto)];
    if (!(s1 - s0 > 1e-6 && z1 - z0 > 1e-6)) return;
    l.marcar(de(`refuerzos.${i}.barras`), () => {
      // El de la cara de atrás (la izquierda), un poco metido: dos en el mismo sitio se ven los dos
      const e = r.cara === "izquierda" ? 0.9 : 0;
      l.rect("armaduraOtra", X(s0) + e, Y(z1) + e, l.mm(s1 - s0) - 2 * e, l.mm(z1 - z0) - 2 * e);
      const t = anchoTexto(`R${i + 1}`, H.texto, true);
      const libre = (u: number, v: number) => usadosS.every((s) => u + t / 2 + 0.6 < X(s) - 3 || u - t / 2 - 0.6 > X(s) + 1.2) && usadosZ.every((z) => v + 1.6 < Y(z) - 3 || v - 1.6 > Y(z)) && g.plantas.every((p) => Math.abs(Y(p.z) - v) > 1.8) && huecos.every((h) => u + t / 2 < X(h.desde) || u - t / 2 > X(h.hasta) || v + 1.2 < Y(h.z1) - 7 || v - 1.2 > Y(h.z0)) && puestosR.every(([a0, b0]) => Math.abs(a0 - u) > t + 1 || Math.abs(b0 - v) > 3);
      const sitios = [0.5, 0.3, 0.7, 0.15, 0.85, 0.4, 0.6, 0.93, 0.07].flatMap((y) => [0.5, 0.3, 0.7, 0.2, 0.8, 0.12, 0.88].map((x): [number, number] => [X(s0 + x * (s1 - s0)), Y(z1 - y * (z1 - z0))]));
      const [u, v] = sitios.find(([x, y]) => libre(x, y)) ?? sitios[0]!;
      puestosR.push([u, v]);
      l.texto(`R${i + 1}`, u, v, H.texto, { h: "centro", v: "medio", negrita: true });
    });
  });
  huecos.forEach((h) => {
    const id = `${g.muro}:H${g.huecos.indexOf(h) + 1}`;
    const texto = textoDintel(h);
    if (!texto) return;
    l.marcar(de(`dinteles.${id}.inferior`), () => {
      const u = [X(h.desde) - 6, X(h.hasta) + 6] as const;
      l.linea("armadura", [[u[0], Y(h.z1) - 1.4], [u[1], Y(h.z1) - 1.4]]);
      l.texto(texto, (u[0] + u[1]) / 2, Y(h.z1) - 4.2, H.texto, { h: "centro", v: "base" });
    });
  });
  if (a.cercosBorde && a.cercosBorde.separacion > 0) {
    const { bordes } = cercosDeBorde(g, a.cercosBorde.separacion);
    l.marcar(de("cercosBorde"), () => {
      for (const b of bordes) for (const z of b.filas) if (b.hasta > S0 && b.desde < S1) l.linea("cercos", [[X(Math.max(b.desde, S0)), Y(z)], [X(Math.min(b.hasta, S1)), Y(z)]]);
    });
  }
  // ─── Sus cotas y con qué sigue ───
  const D = Y(-(hz ?? 0));
  const cadena = (xs: readonly number[], v: number) => {
    const c = [...new Set(xs.map((x) => Math.round(x * 1000) / 1000))].filter((x) => x >= S0 - 1e-6 && x <= S1 + 1e-6).sort((x, y) => x - y);
    for (let i = 1; i < c.length; i++) l.cota([X(c[i - 1]!), D], [X(c[i]!), D], [X(S0), v], metros(c[i]! - c[i - 1]!), H.texto, true);
  };
  let v = D + 4.6;
  if (huecos.length) {
    cadena([S0, S1, ...huecos.flatMap((h) => [h.desde, h.hasta])], v);
    v += 4.6;
  }
  cadena([S0, S1], v);
  for (let k = 0; k + 1 < g.plantas.length; k++) l.cota([X(S1), Y(g.plantas[k]!.z)], [X(S1), Y(g.plantas[k + 1]!.z)], [X(S1) + 6.5, Y(0)], metros(g.plantas[k + 1]!.z - g.plantas[k]!.z), H.texto, true);
  const n = m.tramos.length;
  const junto = (s: number, fin: boolean): string => {
    if (Math.abs(s - (fin ? t1 : t0)) > 1e-6) return `sigue: parte ${q.parte + (fin ? 1 : -1)}`;
    const otro = fin ? (q.tramo < n ? q.tramo + 1 : g.cerrado ? 1 : 0) : q.tramo > 1 ? q.tramo - 1 : g.cerrado ? n : 0;
    return otro ? `esquina con el tramo ${otro}` : "";
  };
  l.texto(junto(S0, false), X(S0), v + 1.6, H.texto);
  l.texto(junto(S1, true), X(S1), v + 1.6, H.texto, { h: "derecha" });
  for (let i = l.P.length - 1; i >= l.P.length - 2; i--) {
    const x = l.P[i]!;
    if (x.tipo === "texto" && !x.texto) l.P.splice(i, 1);
  }
  return l.dibujo(`muro-${g.muro}-${q.tramo}-${q.parte}`);
}

/** Un metro de muro cortado en horizontal, con las barras de sus dos caras. */
export function seccionMuro(m: MuroPlano): Detalle {
  const l = new Lienzo(20);
  const { g, armado: a } = m;
  const [L, t] = [l.mm(1), l.mm(g.espesor)];
  l.texto(`Muro ${g.muro}: sección en planta`, 0, 0, H.titulo, { negrita: true });
  const v0 = H.titulo + 6;
  const x0 = 11;
  l.linea("muros", [[x0, v0], [x0 + L, v0]]);
  l.linea("muros", [[x0, v0 + t], [x0 + L, v0 + t]]);
  for (const u of [x0, x0 + L]) l.linea("simbolos", [[u, v0 - 1], [u, v0 + t / 2 - 1.2], [u - 0.9, v0 + t / 2 - 0.6], [u + 0.9, v0 + t / 2 + 0.6], [u, v0 + t / 2 + 1.2], [u, v0 + t + 1]]);
  const de = (ruta: string): OrigenPlano => ({ tipo: "armado", de: "muros", partes: [{ pieza: g.muro, clave: g.muro }], ruta });
  const r = l.mm(m.recubrimiento / 1000);
  // Yendo por el muro hacia la derecha del dibujo, su izquierda queda arriba
  for (const cara of CARAS) {
    const s = cara === "izquierda" ? 1 : -1;
    const borde = cara === "izquierda" ? v0 : v0 + t;
    const [h, w] = [a.horizontal[cara], a.vertical[cara]];
    l.marcar(de(`horizontal.${cara}`), () => l.linea("armadura", [[x0 + 1, borde + s * r], [x0 + L - 1, borde + s * r]]));
    l.marcar(de(`vertical.${cara}`), () => {
      const n = Math.floor(0.94 / (w.separacion / 1000) + 1e-9);
      for (let i = 0; i <= n; i++) l.punto(x0 + l.mm(0.03 + (i * w.separacion) / 1000), borde + s * (r + l.mm((h.diametro + w.diametro) / 2000) + 0.3), w.diametro);
    });
  }
  if (a.horquillas)
    l.marcar(de("horquillas"), () => {
      for (const u of [0.28, 0.72]) l.linea("cercos", [[x0 + L * u + 1.4, v0 + r], [x0 + L * u, v0 + r], [x0 + L * u, v0 + t - r], [x0 + L * u + 1.4, v0 + t - r]]);
    });
  l.cota([x0, v0], [x0, v0 + t], [x0 - 4.4, v0], metros(g.espesor));
  const texto = (cara: CaraMuro) => `Cara ${cara}: horizontal ${textoMuro(a.horizontal[cara])}, vertical ${textoMuro(a.vertical[cara])}`;
  l.texto(texto("izquierda"), x0, v0 - 1.4, H.texto, { v: "base" });
  l.texto(texto("derecha"), x0, v0 + t + 1.6, H.texto);
  if (a.horquillas) l.texto(`Horquillas ${textoHorquillas(a.horquillas)}`, x0, v0 + t + 4.5, H.texto);
  return l.dibujo(`muro-${g.muro}-seccion`);
}

/** El esquema de los muros en planta: cada uno con su sentido, sus tramos y la letra de sus dos caras. */
export function cuadroEsquema(f: ModeloFisico, ids: readonly string[]): Cuadro {
  const ws = (f.muros ?? []).filter((w) => ids.includes(w.id));
  const bandas = ws.map((w) => bandaMuro(w));
  const ps = bandas.flat(2);
  const uno = ws.length === 1;
  if (!ws.length) return { titulo: "", filas: [] };
  const [x0, x1, y0, y1] = [Math.min(...ps.map((q) => q[0])), Math.max(...ps.map((q) => q[0])), Math.min(...ps.map((q) => q[1])), Math.max(...ps.map((q) => q[1]))];
  const [MX, MY] = [uno ? 8 : 14, 6];
  const e = Math.min((84 - 2 * MX) / Math.max(x1 - x0, 1e-6), 60 / Math.max(y1 - y0, 1e-6));
  const m = (q: readonly number[]): Vec2 => [(84 - (x1 - x0) * e) / 2 + (q[0]! - x0) * e, MY + (q[1]! - y0) * e];
  const P: Primitiva[] = [];
  // Cada rótulo, en el primer sitio donde no pisa un muro ni otro rótulo
  const lineas = bandas.flat().map((a) => a.map(m));
  const cajas: [number, number, number, number][] = [];
  const libre = (t: string, p: Vec2, negrita: boolean) => {
    const [a, b] = [anchoTexto(t, 1.8, negrita) / 2 + 0.3, 1.2];
    const k = [p[0] - a, p[0] + a, p[1] - b, p[1] + b] as const;
    return cajas.every((c) => k[1] < c[0] || k[0] > c[1] || k[3] < c[2] || k[2] > c[3]) && lineas.every((c) => c.every((q, i) => !cortaCaja(q, c[(i + 1) % c.length]!, k)));
  };
  const colocar = (t: string, sitios: readonly Vec2[], negrita = false, obligado = false) => {
    const p = sitios.find((q) => libre(t, q, negrita)) ?? (obligado ? sitios[0] : undefined);
    if (!p) return;
    const a = anchoTexto(t, 1.8, negrita) / 2 + 0.3;
    cajas.push([p[0] - a, p[0] + a, p[1] - 1.2, p[1] + 1.2]);
    texto(t, p, negrita);
  };
  const texto = (t: string, p: Vec2, negrita = false) => P.push({ tipo: "texto", capa: "texto", p, texto: t, h: 1.8, anclaH: "centro", anclaV: "medio", ...(negrita ? { negrita: true } : {}) });
  for (const b of bandas) for (const a of b) P.push({ tipo: "linea", capa: "muros", puntos: a.map(m), cerrada: true });
  for (const w of ws) {
    const n = w.puntos.length - 1;
    const c: Vec2 = [w.puntos.reduce((s, q) => s + q[0]!, 0) / (n + 1), w.puntos.reduce((s, q) => s + q[1]!, 0) / (n + 1)];
    for (let i = 0; i < n; i++) {
      const [a, b] = [m(w.puntos[i]!), m(w.puntos[i + 1]!)];
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (d < 1e-6) continue;
      const u: Vec2 = [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
      const izq: Vec2 = [-u[1], u[0]];
      const en = (s: number, t: number): Vec2 => [a[0] + u[0] * s + izq[0] * t, a[1] + u[1] * s + izq[1] * t];
      // El nombre, por fuera; el sentido, una flecha por dentro con la I y la D de sus caras
      const cm = m(c);
      const medio = en(d / 2, 0);
      const fuera = (medio[0] - cm[0]) * izq[0] + (medio[1] - cm[1]) * izq[1] >= -1e-9 ? 1 : -1;
      const nombre = n > 1 ? `${uno ? "" : `${w.id} `}T${i + 1}` : w.id;
      const grueso = (w.espesor * e) / 2;
      const aparta = 1 + (Math.abs(u[1]) * anchoTexto(nombre, 1.8, true)) / 2 + Math.abs(u[0]) * 1.2 + grueso;
      colocar(nombre, [[0.5, 1.4], [0.5, 0], [0.2, 1.4], [0.8, 1.4], [0.5, 6], [0.5, 10]].flatMap(([s, x]): Vec2[] => [en(d * s!, fuera * (aparta + x!)), en(d * s!, -fuera * (aparta + x! + 1.6))]), true, true);
      if (d < 9) continue;
      const t = -fuera * (grueso + 1.4);
      const s0 = d / 2 - Math.min(3.5, d / 4);
      const s1 = d / 2 + Math.min(3.5, d / 4);
      P.push({ tipo: "linea", capa: "simbolos", puntos: [en(s0, t), en(s1, t)] }, { tipo: "linea", capa: "simbolos", puntos: [en(s1 - 1.2, t + 0.5), en(s1, t), en(s1 - 1.2, t - 0.5)] });
      if (d >= 20) {
        for (const [letra, lado] of [["I", 1], ["D", -1]] as const) colocar(letra, [0.16, 0.25, 0.8].map((s) => en(d * s, lado * (grueso + 1.7))));
      }
    }
  }
  return { titulo: "Esquema de los muros", filas: [{ tipo: "dibujo", dibujo: P, alto: (y1 - y0) * e + 2 * MY }, { tipo: "nota", texto: "La flecha es el sentido de cada tramo (T1, T2…): a su izquierda queda la cara izquierda (I) y a su derecha, la derecha (D)." }] };
}
