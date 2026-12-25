/**
 * Fase PL, PL4 (`docs/fem3d/planos.md` §13): los muros de hormigón. Cada tramo, en alzado y visto desde su
 * cara derecha, con sus plantas, sus huecos y una barra de cada posición, con su número encima; debajo, el
 * despiece de ese tramo, con las barras que son suyas (`docs/fem3d/muros.md` §17). Y una sección de cada
 * muro con sus dos caras.
 */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ObraProyecto } from "../agente/obra.ts";
import { DATOS_ARMADO } from "../comprobaciones/armado.ts";
import { textoHorquillas, type ArmadoMuro, type BarrasMuro, type CaraMuro } from "../comprobaciones/armadoMuros.ts";
import { colocarMarcas, deCara, deLasDos, dondeVa, posicionesTramo, separacionDe, type BarraAlzado, type PosicionAlzado } from "../comprobaciones/alzadoDespiece.ts";
import { caraCorta, CARAS_POR_DEFECTO, carasMuro } from "../comprobaciones/carasMuro.ts";
import { cercosDeBorde, despieceMuro, type Despiece, type GeometriaDespieceMuro } from "../comprobaciones/despieceMuros.ts";
import { cotasPlantas } from "../compilador/cotas.ts";
import type { ModeloFisico, Muro } from "../compilador/fisico.ts";
import { datosDespieceMuro } from "../visor/datosDespiece.ts";
import { anchoTexto, type OrigenPlano, type Primitiva, type Vec2 } from "./dibujo.ts";
import { celdasDespiece } from "./formas.ts";
import { COLUMNA, type Cuadro } from "./formato.ts";
import { cortaCaja, Lienzo } from "./lienzo.ts";
import { conSigno } from "./replanteo.ts";
import { bandaMuro, comoNumeros, type Detalle } from "./zapatas.ts";

/** Las escalas de los alzados: la primera a la que el muro cabe en la hoja a lo alto. */
export const ESCALAS_MUROS = [50, 75, 100] as const;
/** Lo que llevan un alzado y su rótulo además del muro, a lo alto, mm. */
const FUERA_ALZADO = 32;
export const escalaMuro = (m: MuroPlano, alto: number): number => ESCALAS_MUROS.find((e) => ((m.g.alto + (m.g.zapata?.h ?? 0)) * 1000) / e + FUERA_ALZADO <= alto) ?? ESCALAS_MUROS[ESCALAS_MUROS.length - 1]!;
/** Lo que se dibuja a la izquierda de un alzado (los nombres de las plantas), mm. */
export const MARGEN_ALZADO = 27;
/** El círculo del número de una barra, mm. */
const R_MARCA = 1.9;

export interface MuroPlano {
  muro: Muro;
  g: GeometriaDespieceMuro;
  armado: ArmadoMuro;
  despiece: Despiece;
  /** De cada tramo, sus estaciones en el eje, m. */
  tramos: [number, number][];
  zBase: number;
  recubrimiento: number;
  /** El eje de replanteo de cada tramo, si lo tiene. */
  ejes: (string | null)[];
}

/** Un trozo de un tramo que cabe en la hoja. */
export interface TrozoMuro {
  m: MuroPlano;
  tramo: number;
  desde: number;
  hasta: number;
  parte: number;
  de: number;
  escala: number;
}

export const H = { titulo: 3.2, medidas: 2.2, texto: 1.8 } as const;
export const mmACm = (x: number) => (x / 10).toFixed(1).replace(/\.0$/, "").replace(".", ",");
export const metros = (x: number) => x.toFixed(2).replace(".", ",");
export const textoMuro = (b: BarrasMuro) => `Ø${b.diametro}c/${mmACm(b.separacion)}`;
export const CARAS = ["izquierda", "derecha"] as const;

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
    muros.push({ muro: w, g: d.geometria, armado: a, despiece: despieceMuro(d.geometria, a, d.datos), tramos, zBase: cotas[f.plantas.findIndex((p) => p.id === w.desde)] ?? 0, recubrimiento: obra?.armado?.recubrimiento ?? DATOS_ARMADO.recubrimiento, ejes: d.ejes });
  }
  return { muros, sin };
}

/** Los tramos de un muro, partidos en los que caben en `ancho` mm. */
export function trozosMuro(m: MuroPlano, ancho: number, escala: number): TrozoMuro[] {
  const util = ((ancho - MARGEN_ALZADO - 10) * escala) / 1000;
  return m.tramos.flatMap(([a, b], i) => {
    const n = Math.max(1, Math.ceil((b - a) / util - 1e-9));
    return Array.from({ length: n }, (_, k): TrozoMuro => ({ m, tramo: i + 1, desde: a + ((b - a) * k) / n, hasta: a + ((b - a) * (k + 1)) / n, parte: k + 1, de: n, escala }));
  });
}

/** Con más posiciones que éstas en un trozo, un alzado por cara: juntas no se leen. */
const MUCHAS = 22;
export const porCaras = (q: TrozoMuro, trozos: readonly TrozoMuro[]): boolean => posicionesTrozo(q, trozos).length > MUCHAS;

/** Las que van en un alzado: todas o las de una cara. Lo que abraza las dos (dinteles, cercos), sólo en el de la derecha. */
export const deAlzado = (ps: readonly PosicionAlzado[], cara: CaraMuro | null) => ps.filter((x) => !cara || (deLasDos(x) ? cara === "derecha" : deCara(x, cara)));

/** Las posiciones de un trozo, con las barras que son suyas; las demás de la esquina de al lado, con las que se cuentan allí. */
export function posicionesTrozo(q: TrozoMuro, trozos: readonly TrozoMuro[]): PosicionAlzado[] {
  const { g, despiece } = q.m;
  return posicionesTramo(despiece, { largo: g.largo, ...(g.cerrado ? { cerrado: true } : {}), tramos: trozos.map((x) => [x.desde, x.hasta] as const) }, trozos.indexOf(q));
}

export const origenMuro = (muro: string, ruta: string): OrigenPlano => ({ tipo: "armado", de: "muros", partes: [{ pieza: muro, clave: muro }], ruta });
/** El refuerzo del que sale una posición, si sale de uno. */
export const refuerzoDe = (origen: string, a: ArmadoMuro) => a.refuerzos?.[Number(/^refuerzos\.(\d+)$/.exec(origen)?.[1] ?? -1)];
export const rutaDe = (origen: string) => (origen.startsWith("refuerzos.") ? `${origen}.barras` : origen);

/** El despiece de un trozo, en `columnas`: las barras que se cuentan en él. Da hasta dónde llega. */
function despieceTrozo(l: Lienzo, q: TrozoMuro, ps: readonly PosicionAlzado[], v: number, columnas: number): number {
  const L = q.hasta - q.desde;
  const suyas = ps.filter((x) => x.n > 0).map((x) => {
    const s = separacionDe(x.p, q.m.armado);
    const r = refuerzoDe(x.p.origen, q.m.armado);
    if (r) {
      // Un refuerzo no va en toda la pared: dónde está su recuadro, a lo largo y a lo alto
      const [s0, s1] = [Math.max(r.s[0] - q.desde, 0), Math.min(r.s[1] - q.desde, L)];
      const [z0, z1] = [Math.max(r.z[0] - q.m.zBase, 0), Math.min(r.z[1] - q.m.zBase, q.m.g.alto)];
      return { ...x.p, n: x.n, que: `refuerzo ${r.direccion}, cara ${(q.m.g.caras ?? CARAS_POR_DEFECTO)[r.cara]}, cada ${mmACm(r.barras.separacion)} cm. Sólo de ${metros(s0)} a ${metros(s1)} m del principio y de ${metros(z0)} a ${metros(z1)} m de altura` };
    }
    return { ...x.p, n: x.n, que: `${x.p.que}${s === null || /cada/.test(x.p.que) ? "" : `, cada ${mmACm(s)} cm`}. ${dondeVa(x, L)}` };
  });
  return celdasDespiece(l, suyas, 0, v, columnas, (p) => origenMuro(q.m.g.muro, rutaDe(p.origen)));
}

/** El despiece de un trozo en un dibujo suyo: cuando con su alzado no cabe en la hoja. */
export function detalleDespiece(q: TrozoMuro, trozos: readonly TrozoMuro[], cara: CaraMuro | null = null): Detalle {
  const l = new Lienzo(q.escala);
  l.texto(`Despiece del ${tituloTrozo(q, cara).replace(/^M/, "m")}`, 0, 0, H.titulo, { negrita: true });
  despieceTrozo(l, q, deAlzado(posicionesTrozo(q, trozos), cara), H.titulo + 3, 2);
  return l.dibujo(`muro-${q.m.g.muro}-${q.tramo}-${q.parte}${cara ? `-${cara}` : ""}-despiece`);
}

const tituloTrozo = (q: TrozoMuro, cara: CaraMuro | null) => `Muro ${q.m.g.muro}${q.m.tramos.length > 1 ? `, tramo ${q.tramo}` : ""}${q.m.ejes[q.tramo - 1] ? ` (eje ${q.m.ejes[q.tramo - 1]})` : ""}${q.de > 1 ? `, parte ${q.parte} de ${q.de}` : ""}${cara ? `: cara ${(q.m.g.caras ?? CARAS_POR_DEFECTO)[cara]}` : ""}`;

/** El fondo de un alzado: su título, el muro, sus plantas, su zapata y sus huecos. `X` y `Y` pasan del muro al papel. */
export interface FondoAlzado {
  l: Lienzo;
  X: (s: number) => number;
  Y: (z: number) => number;
  huecos: { desde: number; hasta: number; z0: number; z1: number }[];
}

export function fondoTrozo(q: TrozoMuro, nombre: (planta: string) => string, cara: CaraMuro | null): FondoAlzado {
  const { m } = q;
  const { g } = m;
  const l = new Lienzo(q.escala);
  const [S0, S1] = [q.desde, q.hasta];
  const X = (s: number) => MARGEN_ALZADO + l.mm(s - S0);
  const W = l.mm(S1 - S0);
  const caras = g.caras ?? CARAS_POR_DEFECTO;
  l.texto(tituloTrozo(q, cara), 0, 0, H.titulo, { negrita: true });
  l.texto(`Espesor ${metros(g.espesor)} m. Visto desde la cara ${caras.derecha}`, 0, H.titulo + 1.4, H.medidas);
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
    const cabe = u1 - u0 > anchoTexto(t, H.texto) + 3 && v1 - v0 > 10;
    l.texto(t, (u0 + u1) / 2, cabe ? v0 + 1 : v0 - 0.8, H.texto, { h: "centro", ...(cabe ? {} : { v: "base" as const }) });
  }
  return { l, X, Y, huecos };
}

/** Debajo y a la derecha del alzado, sus cotas y con qué sigue a cada lado. Da hasta dónde llega. */
export function cotasTrozo({ l, X, Y, huecos }: FondoAlzado, q: TrozoMuro): number {
  const { m } = q;
  const { g } = m;
  const [S0, S1] = [q.desde, q.hasta];
  const [t0, t1] = m.tramos[q.tramo - 1]!;
  const hz = g.zapata?.h;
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
  return v + H.texto + 1.6;
}

/** El alzado del despiece: una barra de cada posición, con su número encima, y debajo las que se cuentan en él. */
export function detalleTrozo(q: TrozoMuro, trozos: readonly TrozoMuro[], nombre: (planta: string) => string, conDespiece = true, cara: CaraMuro | null = null): Detalle {
  const { m } = q;
  const { g, armado: a } = m;
  const [S0, S1] = [q.desde, q.hasta];
  const fondo = fondoTrozo(q, nombre, cara);
  const { l, X, Y, huecos } = fondo;
  const V0 = Y(0);
  const de = (origen: string): OrigenPlano => origenMuro(g.muro, rutaDe(origen));
  const caras = g.caras ?? CARAS_POR_DEFECTO;
  // ─── Una barra de cada posición, con su número encima ───
  type Caja = [number, number, number, number];
  const ps = deAlzado(posicionesTrozo(q, trozos), cara);
  /** El recuadro de cada refuerzo en el papel, por el número de su barra. */
  const zonas = new Map<number, Caja>();
  for (const x of ps) {
    const r = refuerzoDe(x.p.origen, a);
    if (!r) continue;
    const [s0, s1] = [Math.max(r.s[0], S0), Math.min(r.s[1], S1)];
    const [z0, z1] = [Math.max(r.z[0] - m.zBase, 0), Math.min(r.z[1] - m.zBase, g.alto)];
    // El de la cara de atrás (la izquierda), un poco metido: dos en el mismo sitio se ven los dos
    const e = r.cara === "izquierda" ? 0.9 : 0;
    if (s1 - s0 > 1e-6 && z1 - z0 > 1e-6) zonas.set(x.p.marca, [X(s0) + e, X(s1) - e, Y(z1) + e, Y(z0) - e]), l.marcar(de(x.p.origen), () => l.rect("armaduraOtra", X(s0) + e, Y(z1) + e, l.mm(s1 - s0) - 2 * e, l.mm(z1 - z0) - 2 * e));
  }
  if (a.cercosBorde && a.cercosBorde.separacion > 0 && cara !== "izquierda") {
    const { bordes } = cercosDeBorde(g, a.cercosBorde.separacion);
    l.marcar(de("cercosBorde"), () => {
      for (const b of bordes) for (const z of b.filas) if (b.hasta > S0 && b.desde < S1) l.linea("cercos", [[X(Math.max(b.desde, S0)), Y(z)], [X(Math.min(b.hasta, S1)), Y(z)]]);
    });
  }
  // Lo que ya está escrito dentro del alzado: lo que mide cada hueco cuando no cabe dentro de él
  const escrito = huecos.map((h): Caja => {
    const [u, medio] = [(X(Math.max(h.desde, S0)) + X(Math.min(h.hasta, S1))) / 2, anchoTexto(`${metros(h.hasta - h.desde)} × ${metros(h.z1 - h.z0)}`, H.texto) / 2 + 0.5];
    return [u - medio, u + medio, Y(h.z1) - 3.4, Y(h.z1) + 3.4];
  });
  const Uen = (s: number) => X(s + S0);
  const marcas = colocarMarcas(ps, {
    radio: (R_MARCA + 0.3) * l.k,
    huecos: huecos.map((h) => ({ ...h, desde: h.desde - S0, hasta: h.hasta - S0 })),
    ocupado: [
      ...escrito.map(([u0, u1, v0, v1]) => [(u0 - MARGEN_ALZADO) * l.k, (u1 - MARGEN_ALZADO) * l.k, (V0 - v1) * l.k, (V0 - v0) * l.k] as const),
      // Ni sobre la línea de una planta ni sobre el borde de un refuerzo
      ...g.plantas.map((p) => [0, S1 - S0, p.z, p.z] as const),
      ...(a.refuerzos ?? []).filter((r) => !cara || r.cara === cara).flatMap((r) => {
        const [s0, s1, z0, z1] = [r.s[0] - S0, r.s[1] - S0, r.z[0] - m.zBase, r.z[1] - m.zBase];
        return [[s0, s1, z0, z0], [s0, s1, z1, z1], [s0, s0, z0, z1], [s1, s1, z0, z1]] as const;
      }),
    ],
  });
  const segmento = (b: BarraAlzado): [[number, number], [number, number]] => (b.eje === "z" ? [[Uen(b.en), Y(b.desde)], [Uen(b.en), Y(b.hasta)]] : [[Uen(b.desde), Y(b.en)], [Uen(b.hasta), Y(b.en)]]);
  const cajas: Caja[] = [...escrito, ...marcas.map((x): Caja => [Uen(x.en[0]) - R_MARCA, Uen(x.en[0]) + R_MARCA, Y(x.en[1]) - R_MARCA, Y(x.en[1]) + R_MARCA])];
  // Una línea de planta se lee mal con un texto encima
  const niveles: [[number, number], [number, number]][] = g.plantas.map((p) => [[X(S0), Y(p.z)], [X(S1), Y(p.z)]]);
  // Ni sobre el borde de un refuerzo
  for (const [u0, u1, v0, v1] of zonas.values()) niveles.push([[u0, v0], [u1, v0]], [[u0, v1], [u1, v1]], [[u0, v0], [u0, v1]], [[u1, v0], [u1, v1]]);
  const libre = (k: Caja, suya: number) =>
    k[0] > X(S0) + 0.3 && k[1] < X(S1) - 0.3 && k[2] > Y(g.alto) + 0.3 && k[3] < Y(0) - 0.3 &&
    cajas.every((y) => k[1] < y[0] || k[0] > y[1] || k[3] < y[2] || k[2] > y[3]) &&
    [...marcas.filter((_, i) => i !== suya).map((x) => segmento(x.barra)), ...niveles].every(([p, z]) => !cortaCaja(p, z, k)) &&
    huecos.every((h) => k[1] < X(h.desde) || k[0] > X(h.hasta) || k[3] < Y(h.z1) || k[2] > Y(h.z0));
  // Qué es cada recuadro a trazos, dentro de él o pegado a él: es lo primero que se pregunta quien lo ve
  for (const x of marcas) {
    const [zona, y] = [zonas.get(x.marca), ps.find((k) => k.p.marca === x.marca)!];
    if (!zona) continue;
    const r = refuerzoDe(y.p.origen, a)!;
    const [z0, z1, w0, w1] = zona;
    const corto = `${x.marca}: refuerzo ${textoMuro(r.barras)}`;
    const sitios = (t: string, lejos: boolean) => {
      const w = anchoTexto(t, H.texto);
      const cada = (u0: number, u1: number) => (u1 < u0 ? [] : [...Array.from({ length: Math.floor((u1 - u0) / 2) + 1 }, (_, k) => u0 + 2 * k), u1]);
      const en = (filas: number[], us: number[]) => filas.flatMap((v) => us.map((u) => ({ t, k: [u, u + w, v, v + 2.5] as Caja })));
      const [dentro, fuera] = [[w0 + 0.5, w1 - 3], [w1 + 0.5, w0 - 3]];
      // Sin sitio a su lado, unas filas más allá: el número dice de cuál es
      if (lejos) return en(Array.from({ length: 12 }, (_, k) => [w0 - 3 - 2.6 * (k + 1), w1 + 0.5 + 2.6 * (k + 1)]).flat(), cada(z0 + 0.8, Math.max(z0 + 0.8, z1 - w / 2)));
      // Dentro; por debajo o por encima, sin pasarse de sus lados; al lado; y por debajo o por encima, asomando
      return [...en(dentro, cada(z0 + 0.8, z1 - w - 0.8)), ...en(fuera, cada(z0 + 0.8, Math.max(z0 + 0.8, z1 - w))), ...en(dentro, [z1 + 2, z0 - w - 2]), ...en(fuera, cada(z0 - w / 2, z1 - w / 2))];
    };
    const sitio = [...sitios(`${corto}, cara ${caras[r.cara]}`, false), ...sitios(corto, false), ...sitios(corto, true), ...sitios(`${x.marca}: refuerzo`, true)].find((s) => libre(s.k, -1));
    if (!sitio) continue;
    cajas.push(sitio.k);
    l.marcar(de(y.p.origen), () => l.texto(sitio.t, sitio.k[0], sitio.k[3] - 0.5, H.texto, { v: "base" }));
  }
  marcas.forEach((x, i) => {
    const { p } = ps.find((y) => y.p.marca === x.marca)!;
    const [u, v] = [Uen(x.en[0]), Y(x.en[1])];
    l.marcar(de(p.origen), () => {
      const [p0, p1] = segmento(x.barra);
      const pie = x.barra.eje === "z";
      const capa = p.papel === "cercos" ? "cercos" : "armadura";
      // La barra se corta en el círculo, para que se lea el número
      const trozo = (y0: [number, number], y1: [number, number]) => {
        if (Math.hypot(y1[0] - y0[0], y1[1] - y0[1]) > 0.2) l.linea(capa, [y0, y1]);
      };
      if (pie) (p0[1] > v + R_MARCA && trozo(p0, [u, v + R_MARCA])), (p1[1] < v - R_MARCA && trozo([u, v - R_MARCA], p1));
      else (p0[0] < u - R_MARCA && trozo(p0, [u - R_MARCA, v])), (p1[0] > u + R_MARCA && trozo([u + R_MARCA, v], p1));
      l.circulo("simbolos", u, v, R_MARCA);
      l.texto(String(p.marca), u, v, H.texto, { h: "centro", v: "medio", negrita: true });
      // La que se cuenta en otro tramo no está en este despiece: de cuál es
      const suyo = ps.find((y) => y.p.marca === x.marca)!.n ? null : trozos.find((y) => posicionesTrozo(y, trozos).some((k) => k.p.marca === x.marca && k.n > 0));
      if (suyo) {
        const t = `del tramo ${suyo.tramo}`;
        const w = anchoTexto(t, H.texto);
        const k = [v + R_MARCA + 0.4, v - R_MARCA - 2.9].flatMap((y) => [u - w / 2, X(S1) - w - 0.8, X(S0) + 0.8].map((q): Caja => [q, q + w, y, y + 2.5])).find((y) => Math.abs((y[0] + y[1]) / 2 - u) < w && libre(y, i));
        if (k) cajas.push(k), l.texto(t, k[0], k[3] - 0.5, H.texto, { v: "base" });
      }
      // Y lo que es, junto a ella, si cabe sin pisar nada: lo demás lo dice el despiece
      if (p.papel !== "vertical" && p.papel !== "horizontal") return;
      const s = separacionDe(p, a);
      const cara = x.barra.cara;
      const t = `${cara ? `${caraCorta(caras[cara])} ` : ""}Ø${p.diametro}${s ? `c/${mmACm(s)}` : ""}`;
      const w = anchoTexto(t, H.texto);
      for (const d of [1, -1]) {
        const c0 = R_MARCA + 0.8;
        const k: Caja = pie ? (d > 0 ? [u - 2.9, u - 0.4, v - c0 - w, v - c0] : [u - 2.9, u - 0.4, v + c0, v + c0 + w]) : d > 0 ? [u + c0, u + c0 + w, v - 2.9, v - 0.4] : [u - c0 - w, u - c0, v - 2.9, v - 0.4];
        const [largo0, largo1] = pie ? [p1[1], p0[1]] : [p0[0], p1[0]];
        const enBarra = pie ? k[2] > largo0 && k[3] < largo1 : k[0] > largo0 && k[1] < largo1;
        if (!enBarra || !libre(k, i)) continue;
        cajas.push(k);
        if (pie) l.texto(t, u - 0.8, (k[2] + k[3]) / 2, H.texto, { h: "centro", v: "base", giro: 90 });
        else l.texto(t, (k[0] + k[1]) / 2, v - 0.8, H.texto, { h: "centro", v: "base" });
        break;
      }
    });
  });
  const v = cotasTrozo(fondo, q);
  if (conDespiece) despieceTrozo(l, q, ps, v + 3.4, Math.max(2, Math.floor((X(S1) + 12) / COLUMNA)));
  return l.dibujo(`muro-${g.muro}-${q.tramo}-${q.parte}${cara ? `-${cara}` : ""}-numerado`);
}

/** Un metro de muro cortado en horizontal, con las barras de sus dos caras. */
export function seccionMuro(m: MuroPlano, despiece = false): Detalle {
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
  const texto = (cara: CaraMuro) => `Cara ${(g.caras ?? CARAS_POR_DEFECTO)[cara]}: horizontal ${textoMuro(a.horizontal[cara])}, vertical ${textoMuro(a.vertical[cara])}`;
  l.texto(texto("izquierda"), x0, v0 - 1.4, H.texto, { v: "base" });
  l.texto(texto("derecha"), x0, v0 + t + 1.6, H.texto);
  if (a.horquillas) l.texto(`Horquillas ${textoHorquillas(a.horquillas)}`, x0, v0 + t + 4.5, H.texto);
  // Lo que va repartido por todo el muro, sin un sitio en los alzados: las horquillas
  const sueltas = m.despiece.posiciones.filter((p) => !p.sitios?.length).map((p) => ({ ...p, que: `${p.que}. En todo el muro` }));
  if (despiece && sueltas.length) celdasDespiece(l, sueltas, 0, v0 + t + 9, 1, (p) => origenMuro(g.muro, rutaDe(p.origen)));
  return l.dibujo(`muro-${g.muro}-seccion${despiece ? "-despiece" : ""}`);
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
        const caras = carasMuro(f, w);
        for (const [cara, lado] of [["izquierda", 1], ["derecha", -1]] as const) {
          const letra = caraCorta(caras[cara]);
          const aparta = grueso + 1.2 + (Math.abs(u[1]) * anchoTexto(letra, 1.8)) / 2 + Math.abs(u[0]) * 0.8;
          colocar(letra, [0.16, 0.25, 0.8].map((s) => en(d * s, lado * aparta)));
        }
      }
    }
  }
  return { titulo: "Esquema de los muros", filas: [{ tipo: "dibujo", dibujo: P, alto: (y1 - y0) * e + 2 * MY }, { tipo: "nota", texto: "La flecha es el sentido de cada tramo: su alzado empieza por la izquierda en el origen de la flecha." }] };
}
