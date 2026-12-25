/**
 * Fase PL (`docs/fem3d/planos.md` §3.1): el replanteo de una planta. Sale del modelo dibujado y de las
 * medidas de la cimentación, sin calcular nada.
 *
 * - Los ejes con su burbuja en los dos lados, sus cotas parciales y la total, y los bordes de la obra.
 * - Los pilares que suben, rayados; los que acaban, a trazos. Un pilar que no está centrado en un eje
 *   lleva las distancias de sus caras a él, en cm.
 * - Vigas y muros con lo que tapan quitado, forjados con sus huecos, ábacos y casetones, y zapatas y
 *   vigas de cimentación en la planta en que arrancan.
 *
 * Una cota dice siempre lo que mide el dibujo. Puro: sin IO.
 */
import type { ObraProyecto } from "../agente/obra.ts";
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import { conSigno, ejesVistos, rotuloCota, DISPERSION_EJE } from "../agente/render/ejes.ts";
import { anchoViga, anillosPilar, ejeSeccion, etiquetaLosa, etiquetaPano, huellaMuro, huellaSeccion, huellasVigasPlanta, PlantaFisica, porId } from "../agente/render/modelo.ts";
import { puntoEnPolilinea, puntoInterior } from "../agente/render/escena.ts";
import { textoZapata, textoZapataCombinada } from "../comprobaciones/armado.ts";
import { seccionDePano } from "../compilador/vigueta.ts";
import { casetonesLosa } from "../compilador/abacos.ts";
import { ejesDe } from "../compilador/ejes.ts";
import { esFabrica, murosDeFabrica, piezaFabrica } from "../compilador/fabrica.ts";
import type { EjeReplanteo, ModeloFisico, Muro, Pilar, Seccion } from "../compilador/fisico.ts";
import { inclinacionFisico } from "../compilador/inclinacion.ts";
import { puntoEnPoligono, puntoEnRegion, trozosSegmento } from "../compilador/poligonos.ts";
import { geometriaCombinada } from "../editor/combinadas.ts";
import { dibujoEncepado, encepadosDibujo } from "../editor/encepados.ts";
import { dibujosCorridos } from "../editor/encepadosCorridos.ts";
import { vigasCimentacionDibujo } from "../editor/vigasCimentacion.ts";
import { conMedidas, contornoDibujo, geometriaZapata } from "../editor/zapatas.ts";
import { contornoCorrida, cortesCorridas } from "../editor/zapatasCorridas.ts";
import { anchoTexto, cajaDe, cajaPrimitivas, fueraDe, giroLegible, mPorMm, partesCota, type Capa, type Dibujo, type OrigenPlano, type Primitiva, type Vec2 } from "./dibujo.ts";
import { barrasPlanta, type BarraPlanta, type EjeOcupado } from "./barrasPlanta.ts";
import type { LineaAlzado } from "./datos.ts";
import { bloque, Colocador, type Sitio } from "./rotulos.ts";

/** Alturas de los textos, mm de papel. */
export const LETRA = { eje: 2.5, pilar: 2.5, forjado: 2.5, pieza: 2, seccion: 1.8, cota: 1.8 } as const;
/** Burbuja, mm: su radio; y lo que se separa lo de los ejes de la obra. */
const BURBUJA = 3.6;
const PRIMERA_COTA = 9;
const ENTRE_COTAS = 7;
/** Hasta dónde se acota un pilar desde un eje, m. */
const CERCA_EJE = 1;
/** Las barras apartadas de su sitio, mm: lo que se separan de la viga (con su nombre dentro de ella o fuera) y entre sí; lo que les falta para llegar a sus extremos; y su flecha. */
const APARTE = { dentro: 2.8, fuera: 5.6, entre: 3.8, extremo: 6.5 } as const;
const FLECHA = { largo: 2.4, medio: 0.7 } as const;
const MM1 = 1e-3;

export interface Replanteo {
  dibujo: Dibujo;
  /** Lo que el dibujo usa y hay que explicar. */
  simbolos: Set<Simbolo>;
  avisos: string[];
  /** Los pilares que arrancan en la planta, con su punto y su sección: su cuadro de coordenadas. */
  arrancan: { id: string; p: Vec2; seccion: string }[];
}
/**
 * Lo que dibuja otro plano sobre la planta (el armado de un forjado): con él, el replanteo es sólo su
 * fondo, sin cimentación, sin las cotas de sus piezas ni más rótulos que los de los ejes y los pilares.
 * Se llama con las líneas ya puestas, y lo que devuelve, tras los pilares: es donde se rotula.
 */
export type Encima = (c: FondoPlanta) => (() => void) | void;
export interface FondoPlanta {
  pl: PlantaFisica;
  /** m por mm de papel. */
  k: number;
  col: Colocador;
  linea: (capa: Capa, puntos: Vec2[], cerrada?: boolean, peso?: number) => void;
  poner: (sitios: Sitio[], que: string) => Sitio;
  /** Lo que se dibuje dentro sale de eso (para pincharlo en la app). */
  marcar: (de: OrigenPlano, dibujar: () => void) => void;
  /** Lo que va encima de todo (los rótulos y sus líneas). */
  textos: Primitiva[];
  /** Lo que tapa los casetones y los ejes. */
  puestos: Vec2[][];
  avisos: string[];
  /** Las huellas de las vigas, los muros y los pilares, por su id. */
  vigas: ReadonlyMap<string, Vec2[][]>;
  muros: ReadonlyMap<string, Vec2[][]>;
  pilares: ReadonlyMap<string, Vec2[][] | null>;
  /** Los ejes de replanteo, de burbuja a burbuja. */
  ejes: readonly Vec2[][];
}
export type Simbolo = "pilar" | "pilar-acaba" | "pilar-cambia" | "muro" | "muro-acaba" | "fabrica" | "fabrica-acaba" | "viga" | "portico" | "hueco" | "caseton" | "cm" | "aprox" | "zapata" | "zapata-acotada" | "encepado" | "barra" | "barra-sube" | "barra-baja" | "barra-debajo" | "barra-aparte" | "barra-vertical" | "borde" | "propuestos" | "viguetas" | "maciza" | "pendiente" | "alzado";

const coma = (x: number, d = 2) => {
  const t = x.toFixed(d);
  return (d ? t.replace(/\.?0+$/, "") : t).replace(".", ",");
};
const cm = (x: number) => coma(x * 100, 1);
export { conSigno };
/** Una pendiente: «30 % (16,7°)». */
export const textoPendiente = (p: number) => `${coma(100 * p, 1)} % (${coma((Math.atan(p) * 180) / Math.PI, 1)}°)`;

/** Una sección en un plano: b×h en cm, Ø en cm o el nombre del perfil. */
export function textoSeccion(s: Seccion | undefined): string {
  if (!s) return "sin sección";
  switch (s.forma) {
    case "rectangular":
      return `${cm(s.b)}×${cm(s.h)}`;
    case "circular":
      return `Ø${cm(s.D)}`;
    case "T":
      return `T ${cm(s.bw)}×${cm(s.h)}`;
    default:
      return s.id;
  }
}

/** Lo que hay de un pilar o un muro bajo una planta y sobre ella. */
function verticales<T extends { desde: string; hasta: string }>(f: ModeloFisico, planta: string, x: T): { debajo: boolean; encima: boolean } {
  const i = (id: string) => f.plantas.findIndex((p) => p.id === id);
  const [k, a, b] = [i(planta), i(x.desde), i(x.hasta)];
  if (k < 0 || a < 0 || b < 0) return { debajo: false, encima: false };
  // (las plantas van de arriba abajo)
  return { debajo: b <= k && k < a, encima: b < k && k <= a };
}

/** Los pilares de una planta, con su sección debajo y encima de ella. */
export function pilaresDePlanta(f: ModeloFisico, planta: string): { p: Pilar; debajo?: Seccion; encima?: Seccion }[] {
  const k = f.plantas.findIndex((p) => p.id === planta);
  const sec = (p: Pilar, cabeza: string | undefined) => f.secciones.find((s) => s.id === (p.tramos?.find((t) => t.planta === cabeza)?.seccion ?? p.seccion));
  return porId(f.pilares ?? []).flatMap((p) => {
    const v = verticales(f, planta, p);
    if (!v.debajo && !v.encima) return [];
    const [debajo, encima] = [v.debajo ? sec(p, planta) : undefined, v.encima ? sec(p, f.plantas[k - 1]?.id) : undefined];
    return [{ p, ...(debajo ? { debajo } : {}), ...(encima ? { encima } : {}) }];
  });
}

/** ¿Hay algo que replantear en la planta? */
export function plantaConObra(f: ModeloFisico, planta: string): boolean {
  const en = (xs: readonly { planta: string }[] | undefined) => (xs ?? []).some((x) => x.planta === planta);
  return en(f.losas) || en(f.panos) || en(f.vigas) || (f.pilares ?? []).some((p) => p.desde === planta) || (f.muros ?? []).some((m) => m.desde === planta) || (f.barras ?? []).some((b) => b.inicio.planta === planta || b.fin.planta === planta);
}

interface Familia {
  d: Vec2;
  n: Vec2;
  ejes: { e: EjeReplanteo; t: number; aprox: boolean }[];
}

/** Los ejes de una planta por direcciones: los del modelo, o los propuestos por los que pasa algo suyo (un pilar, un vértice de un muro o de una viga). */
function familias(f: ModeloFisico, puntos: readonly Vec2[]): { fs: Familia[]; propuestos: boolean } {
  const { ejes, propuestos, dispersion } = ejesDe(f);
  const fs = new Map<number, Familia>();
  ejes.forEach((e, i) => {
    let d: Vec2 = [e.hasta[0] - e.desde[0], e.hasta[1] - e.desde[1]];
    const l = Math.hypot(d[0], d[1]);
    if (!(l > 0)) return;
    d = [d[0] / l, d[1] / l];
    let a = (Math.atan2(d[1], d[0]) * 180) / Math.PI;
    if (a < -1e-9 || a >= 180 - 1e-9) {
      a = (a + 180) % 180;
      d = [-d[0], -d[1]];
    }
    // Un eje según X o Y, exacto: sus cotas son las diferencias de sus coordenadas
    if (Math.abs(d[0]) < 1e-12) d = [0, 1];
    if (Math.abs(d[1]) < 1e-12) d = [1, 0];
    const n: Vec2 = [-d[1], d[0]];
    const t = e.desde[0] * n[0] + e.desde[1] * n[1];
    const separa = dispersion?.[i] ?? 0;
    if (propuestos && !puntos.some((p) => Math.abs(p[0] * n[0] + p[1] * n[1] - t) <= separa + MM1)) return;
    const k = Math.round(a * 1e4) / 1e4 + 0;
    const g = fs.get(k) ?? { d, n, ejes: [] };
    g.ejes.push({ e, t, aprox: separa > DISPERSION_EJE });
    fs.set(k, g);
  });
  const r = [...fs.entries()].sort((a, b) => a[0] - b[0]).map(([, g]) => ({ ...g, ejes: g.ejes.sort((a, b) => a.t - b.t || (a.e.id < b.e.id ? -1 : 1)) }));
  return { fs: r, propuestos };
}

export function replanteo(modelo: ModeloFisico, armado: ArmadoProyecto | undefined, planta: string, escala: number, porticos: readonly { numero: number; vigas: readonly string[] }[] = [], encima?: Encima, obra?: Pick<ObraProyecto, "micropilotes">, alzados: readonly LineaAlzado[] = [], mas: { /** Lo que ocupa lo que dibuja `encima`: las cotas van hasta su borde y las burbujas, por fuera. */ contornos?: readonly Vec2[][]; /** Las que van en otra lámina (la de su cubierta). */ sinBarras?: ReadonlySet<string> } = {}): Replanteo {
  const pl = new PlantaFisica(modelo, planta);
  const f = pl.f;
  const k = mPorMm(escala);
  const P: Primitiva[] = [];
  const simbolos = new Set<Simbolo>();
  const avisos: string[] = [];
  const col = new Colocador(k);
  /** Los rótulos: van encima de todo. */
  const textos: Primitiva[] = [];
  const marcar = (de: OrigenPlano, dibujar: () => void) => {
    const desde = [P, textos].map((x) => x.length);
    dibujar();
    [P, textos].forEach((x, i) => {
      for (let j = desde[i]!; j < x.length; j++) x[j]!.de ??= de;
    });
  };
  const linea = (capa: Capa, puntos: Vec2[], cerrada = false, peso = 1) => {
    P.push({ tipo: "linea", capa, puntos, ...(cerrada ? { cerrada } : {}) });
    if (peso) col.linea(puntos, cerrada, peso);
  };
  const puestos: Vec2[][] = [];
  const poner = (sitios: Sitio[], que: string) => {
    const { sitio, sinSitio } = col.poner(sitios);
    if (sinSitio) avisos.push(`El rótulo ${que} pisa otro: muévalo en el DXF.`);
    textos.push(...sitio.textos, ...(sitio.guia ? [{ tipo: "linea", capa: "simbolos", puntos: sitio.guia } as const] : []));
    puestos.push(...sitio.textos.map((t) => col.caja(t)));
    return sitio;
  };

  // ─── Qué hay en la planta ───
  const pilares = pilaresDePlanta(modelo, planta);
  const muros = porId(f.muros ?? []).map((m) => ({ m, ...verticales(f, planta, m) })).filter((x) => x.debajo || x.encima);
  const vigas = pl.enPlanta(f.vigas);
  const huellasV = huellasVigasPlanta(pl);
  const losas = pl.enPlanta(f.losas);
  const panos = pl.enPlanta(f.panos);
  const inclinacion = inclinacionFisico(modelo);
  const huellasM = new Map(muros.map(({ m }) => [m.id, huellaMuro(m.puntos, m.espesor)]));
  const anillosP = new Map(pilares.map(({ p, debajo, encima }) => [p.id, anillosPilar(p, encima ?? debajo)]));

  /** Dentro de un polígono, sin contar su borde (a 1 mm). */
  const dentroDe = (q: Vec2, a: readonly Vec2[]) => {
    if (!puntoEnPoligono(q, a)) return false;
    for (let i = 0, j = a.length - 1; i < a.length; j = i++) {
      const [u, v] = [a[j]!, a[i]!];
      const l2 = (v[0] - u[0]) ** 2 + (v[1] - u[1]) ** 2;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((q[0] - u[0]) * (v[0] - u[0]) + (q[1] - u[1]) * (v[1] - u[1])) / l2)) : 0;
      if (Math.hypot(q[0] - u[0] - t * (v[0] - u[0]), q[1] - u[1] - t * (v[1] - u[1])) < MM1) return false;
    }
    return true;
  };
  type Tapa = { a: Vec2[]; c: [number, number, number, number] };
  const tapa = (a: Vec2[]): Tapa => ({ a, c: cajaDe(a) });
  const tapasV = new Map([...huellasV].map(([id, qs]) => [id, qs.map(tapa)]));
  const tapasFijas = [...[...anillosP.values()].flatMap((a) => (a?.[0] ? [a[0]] : [])), ...[...huellasM.values()].flat()].map(tapa);
  /** Una línea sin lo que tapan esas piezas. */
  const vista = (capa: Capa, puntos: readonly Vec2[], cerrada: boolean, tapas: readonly Tapa[], peso = 1) => {
    const c = cajaDe(puntos);
    const cerca = tapas.filter((t) => t.c[0] < c[2] + MM1 && t.c[2] > c[0] - MM1 && t.c[1] < c[3] + MM1 && t.c[3] > c[1] - MM1);
    if (!cerca.length) return linea(capa, [...puntos], cerrada, peso);
    for (const t of fueraDe(puntos, cerrada, cerca.map((x) => x.a), (q) => cerca.some((x) => dentroDe(q, x.a)))) if (Math.hypot(t[0]![0] - t[t.length - 1]![0], t[0]![1] - t[t.length - 1]![1]) > MM1 || t.length > 2) linea(capa, t, false, peso);
  };

  // ─── Forjados ───
  const todasV = [...tapasV.values()].flat();
  const tapasForjado = [...todasV, ...tapasFijas];
  const casetones: Vec2[][] = [];
  const bordes: Vec2[][] = [...(mas.contornos ?? [])];
  for (const l of losas) {
    marcar({ tipo: "pieza", id: l.id }, () => {
      const anillos = [l.contorno as Vec2[], ...((l.huecos ?? []) as Vec2[][])];
      bordes.push(l.contorno as Vec2[]);
      for (const a of anillos) vista("forjados", a, true, tapasForjado);
      // (un ábaco no lleva línea: es donde faltan los casetones)
      if (l.reticular) casetones.push(...casetonesLosa(l, tapasForjado.map((t) => t.a)).flat());
    });
  }
  for (const p of panos) {
    marcar({ tipo: "pieza", id: p.id }, () => {
      bordes.push(p.contorno as Vec2[]);
      for (const a of [p.contorno, ...(p.huecos ?? [])] as Vec2[][]) vista("forjados", a, true, tapasForjado);
    });
  }
  const huecos = [...losas, ...panos].flatMap((l) => ((l.huecos ?? []) as Vec2[][]));
  for (const h of huecos) {
    simbolos.add("hueco");
    if (h.length === 4) for (const [a, b] of [[0, 2], [1, 3]] as const) linea("huecos", [h[a]!, h[b]!]);
  }

  // Los lados que dos vigas en esquina, o dos tramos de un muro, comparten a inglete: no son un borde
  const lados = [...huellasV].flatMap(([id, x]) => x.flatMap((q, i) => q.map((a, j) => ({ id, i, a, b: q[(j + 1) % q.length]! }))));
  const esInglete = (a: Vec2, b: Vec2, i: number, id: string) => lados.some((x) => (x.id !== id || x.i !== i) && mismoLado(a, b, x.a, x.b));

  // ─── Vigas: sus lados, sin lo que tapan los pilares, los muros y las otras vigas ───
  for (const v of vigas) {
    marcar({ tipo: "pieza", id: v.id }, () => {
      simbolos.add("viga");
      const qs = tapasV.get(v.id);
      if (!qs) {
        linea("vigas", v.puntos as Vec2[]);
        return;
      }
      const otras = [...tapasFijas, ...[...tapasV].flatMap(([id, x]) => (id === v.id ? [] : x))];
      qs.forEach((q, i) => {
        // (los lados pares de una huella van a lo largo de la viga; los impares son sus testas)
        for (let j = 0; j < q.a.length; j++) {
          const [a, b] = [q.a[j]!, q.a[(j + 1) % q.a.length]!];
          const m: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
          // La junta entre dos tramos de la misma viga no es un borde
          if (qs.some((o, x) => x !== i && enBorde(m, o.a)) || (j % 2 === 1 && esInglete(a, b, i, v.id))) continue;
          vista("vigas", [a, b], false, otras);
        }
      });
    });
  }

  // ─── Barras: en su sitio o, si caen sobre otra pieza, apartadas a un lado con su nombre sobre su línea ───
  const ocupados: EjeOcupado[] = [
    ...vigas.flatMap((v) => v.puntos.slice(1).map((q, i): EjeOcupado => {
      const a = v.puntos[i]!;
      return { a: a as Vec2, b: q as Vec2, ancho: anchoViga(f.secciones.find((s) => s.id === v.seccion)), z: (pl.cota ?? 0) + inclinacion.subidaViga(v, (a[0] + q[0]) / 2, (a[1] + q[1]) / 2) };
    })),
    ...muros.flatMap(({ m }) => m.puntos.slice(1).map((q, i): EjeOcupado => ({ a: m.puntos[i] as Vec2, b: q as Vec2, ancho: m.espesor, z: pl.cota ?? 0 }))),
  ];
  const barras = barrasPlanta(mas.sinBarras?.size ? { ...modelo, barras: (modelo.barras ?? []).filter((b) => !mas.sinBarras!.has(b.id)) } : modelo, planta, ocupados);
  const nombreBarras = (x: BarraPlanta) => `${x.barras.map((b) => b.id).join(" y ")} ${textoSeccion(f.secciones.find((s) => s.id === x.barras[0]!.seccion))}`;
  /** Lo que ocupan las apartadas: las cotas de la obra van por fuera. */
  const apartadas: Vec2[] = [];
  for (const x of barras.inclinadas) {
    if (x.aparte && encima) continue;
    marcar({ tipo: "pieza", id: x.barras[0]!.id }, () => {
      const L = Math.hypot(x.b[0] - x.a[0], x.b[1] - x.a[1]);
      const u: Vec2 = [(x.b[0] - x.a[0]) / L, (x.b[1] - x.a[1]) / L];
      const extremo = Math.min(0.1 * L, APARTE.extremo * k);
      const capa: Capa = x.debajo ? "barrasDebajo" : "barras";
      simbolos.add(x.va === "abajo" ? "barra-baja" : x.va === "arriba" ? "barra-sube" : x.debajo ? "barra-debajo" : x.aparte && x.sube.length ? "barra-sube" : "barra");
      // d: lo que se aparta a la izquierda de a → b
      const flechas = (d: number) => {
        for (const e of x.va === "planta" && !x.aparte ? [] : x.sube) {
          const s = e === "b" ? 1 : -1;
          const en = (w: number, v: number): Vec2 => [(e === "b" ? x.b : x.a)[0] - s * w * u[0] - (d + v) * u[1], (e === "b" ? x.b : x.a)[1] - s * w * u[1] + (d + v) * u[0]];
          P.push({ tipo: "relleno", capa: "barras", anillos: [[en(extremo, 0), en(extremo + FLECHA.largo * k, FLECHA.medio * k), en(extremo + FLECHA.largo * k, -FLECHA.medio * k)]] });
        }
      };
      if (!x.aparte) {
        linea(capa, [x.a, x.b]);
        flechas(0);
        return;
      }
      simbolos.add("barra-aparte");
      const { lado, fila, libra } = x.aparte;
      const d = lado * (libra + ((2 * libra) / k > LETRA.pieza + 0.6 ? APARTE.dentro : APARTE.fuera) * k + fila * APARTE.entre * k);
      const en = (s: number, v = 0): Vec2 => [x.a[0] + s * u[0] - (d + v) * u[1], x.a[1] + s * u[1] + (d + v) * u[0]];
      const [h, texto] = [LETRA.pieza, nombreBarras(x)];
      // Sobre su línea, si quedan a la vista sus dos puntas; si no cabe, por fuera de ella
      const cabe = (L - 2 * extremo) / k > anchoTexto(texto, h) + 2 * (FLECHA.largo + 2.5);
      const medio = (anchoTexto(texto, h) / 2 + FLECHA.largo + 2.5) * k + extremo;
      const giro = giroLegible(u);
      const sitios = (cabe ? [0.5, 0.4, 0.6, 0.3, 0.7] : [0.5]).filter((w) => !cabe || (w * L >= medio - 1e-9 && (1 - w) * L >= medio - 1e-9)).map((w): Sitio => ({ textos: [{ tipo: "texto", capa: "texto", p: en(w * L, cabe ? 0 : lado * (h / 2 + 0.9) * k), texto, h, giro, anclaH: "centro", anclaV: "medio" }], coste: Math.abs(w - 0.5) }));
      const caja = col.caja(poner(sitios, `de la barra ${x.barras[0]!.id}`).textos[0]!);
      const recta = [en(extremo), en(L - extremo)];
      for (const t of cabe ? fueraDe(recta, false, [caja], (q) => puntoEnPoligono(q, caja)) : [recta]) linea(capa, t, false, 3);
      flechas(d);
      apartadas.push(...recta, ...caja);
    });
  }

  // ─── Muros ───
  const deFabrica = murosDeFabrica(modelo);
  /** «ladrillo » o «bloque », delante de su espesor; nada en uno de hormigón. */
  const pieza = (m: Muro): string => {
    const x = modelo.materiales.find((y) => y.id === m.material);
    return esFabrica(x) ? `${piezaFabrica(x)} ` : "";
  };
  for (const { m, encima } of muros) {
    marcar({ tipo: "pieza", id: m.id }, () => {
      simbolos.add(deFabrica.has(m.id) ? (encima ? "fabrica" : "fabrica-acaba") : encima ? "muro" : "muro-acaba");
      const qs = huellasM.get(m.id)!;
      // La dirección de cada trozo de su huella, en grados
      const direcciones = m.puntos.slice(1).flatMap((b, i) => {
        const a = m.puntos[i]!;
        return Math.hypot(b[0] - a[0], b[1] - a[1]) > 0 ? [(Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI] : [];
      });
      // Las puertas y ventanas del piso que arranca aquí (o, si el muro acaba, del de debajo)
      const vanos = huecosDeMuro(modelo, m, planta, encima).map(([s0, s1]) => {
        const lado = (s: number, atras: boolean): [Vec2, Vec2] => {
          // (la dirección del tramo del hueco, también si empieza o acaba en un quiebro)
          const { p } = puntoEnPolilinea(m.puntos as Vec2[], s);
          const { d } = puntoEnPolilinea(m.puntos as Vec2[], atras ? s - 1e-6 : s + 1e-6);
          const e = m.espesor / 2;
          return [[p[0] - d[1] * e, p[1] + d[0] * e], [p[0] + d[1] * e, p[1] - d[0] * e]];
        };
        const [[a, b], [d, c]] = [lado(s0, false), lado(s1, true)];
        return [a, b, c, d] as Vec2[];
      });
      const otros = [...[...huellasM].flatMap(([id, x]) => (id === m.id ? [] : x)), ...[...anillosP.values()].flatMap((a) => (a?.[0] ? [a[0]] : []))].map(tapa);
      const fabrica = deFabrica.has(m.id);
      const capa: Capa = fabrica ? (encima ? "fabrica" : "fabricaFin") : encima ? "muros" : "murosFin";
      qs.forEach((q, i) => {
        for (let j = 0; j < q.length; j++) {
          const [a, b] = [q[j]!, q[(j + 1) % q.length]!];
          if (qs.some((o, x) => x !== i && o.some((c, y) => mismoLado(a, b, c, o[(y + 1) % o.length]!)))) continue;
          vista(capa, [a, b], false, otros);
        }
        // El rayado, sin los huecos (par-impar)
        const suyos = vanos.filter((v) => puntoEnPoligono([(v[0]![0] + v[2]![0]) / 2, (v[0]![1] + v[2]![1]) / 2], q));
        // La fábrica, a través del muro, como las juntas de sus piezas
        const juntas = { angulo: direcciones[i]! + 90, paso: encima ? PASO_FABRICA : 2 * PASO_FABRICA };
        P.push({ tipo: "rayado", capa: fabrica ? "juntas" : "rayado", anillos: [q, ...suyos], ...(fabrica ? juntas : encima ? { angulo: 45, paso: 1.5 } : RAYADO_ACABA) });
      });
      for (const v of vanos) {
        linea(capa, [v[0]!, v[1]!]);
        linea(capa, [v[2]!, v[3]!]);
        linea("huecos", [v[0]!, v[2]!]);
        linea("huecos", [v[1]!, v[3]!]);
      }
    });
  }

  // ─── Pilares ───
  for (const { p, debajo, encima } of pilares) {
    marcar({ tipo: "pieza", id: p.id }, () => {
      const an = anillosP.get(p.id);
      if (!an) {
        avisos.push(`El pilar ${p.id} no se dibuja: su sección no tiene medidas en planta.`);
        return;
      }
      if (encima) {
        simbolos.add("pilar");
        for (const a of an) linea("pilares", a, true, 3);
        P.push({ tipo: "rayado", capa: "rayado", anillos: an, angulo: 45, paso: 1 });
        if (debajo && debajo.id !== encima.id) {
          simbolos.add("pilar-cambia");
          for (const a of anillosPilar(p, debajo) ?? []) linea("pilaresDebajo", a, true);
        }
      } else {
        simbolos.add("pilar-acaba");
        for (const a of an) linea("pilaresFin", a, true, 3);
        P.push({ tipo: "rayado", capa: "rayado", anillos: an, ...RAYADO_ACABA });
      }
    });
  }

  // ─── Las barras verticales: su sección, como la de un pilar ───
  const anillosB = new Map(barras.verticales.map((x) => [x.barra.id, anillosPilar({ id: x.barra.id, desde: x.barra.inicio.planta, hasta: x.barra.fin.planta, x: x.p[0], y: x.p[1], seccion: x.barra.seccion, giro: x.giro }, f.secciones.find((s) => s.id === x.barra.seccion))]));
  for (const { barra, sigue } of barras.verticales) {
    marcar({ tipo: "pieza", id: barra.id }, () => {
      const an = anillosB.get(barra.id);
      if (!an) {
        avisos.push(`La barra vertical ${barra.id} no se dibuja: su sección no tiene medidas en planta.`);
        return;
      }
      simbolos.add("barra-vertical");
      for (const a of an) linea("barras", a, true, 3);
      P.push({ tipo: "rayado", capa: "rayado", anillos: an, ...(sigue ? { angulo: 45, paso: 1 } : RAYADO_ACABA) });
    });
  }

  // ─── Cimentación (no va en el fondo de otro plano) ───
  const cim = encima ? undefined : armado;
  const rotulosZ: { c: Vec2[]; texto: string; pilar?: Vec2 }[] = [];
  const zapata = (c: Vec2[], texto: string, pilar?: readonly number[], simbolo: "zapata" | "encepado" = "zapata") => {
    simbolos.add(simbolo);
    linea("cimentacion", c, true);
    rotulosZ.push({ c, texto, ...(pilar ? { pilar: [pilar[0]!, pilar[1]!] } : {}) });
    bordes.push(c);
  };
  for (const id of Object.keys(cim?.zapatas ?? {}).sort()) {
    const z = armado!.zapatas![id]!;
    const g = geometriaZapata(modelo, id);
    if (!g || g.planta !== planta) continue;
    if (!conMedidas(z)) avisos.push(`La zapata de ${id} no tiene medidas y no se dibuja.`);
    else zapata(contornoDibujo(g, z).contorno, textoZapata(z).split(" · ")[0]!, g.punto);
  }
  for (const id of Object.keys(cim?.zapatasCombinadas ?? {}).sort()) {
    const z = armado!.zapatasCombinadas![id]!;
    const g = geometriaCombinada(modelo, id, z);
    if (!g || g.planta !== planta) continue;
    if (g.provisional) avisos.push(`La zapata combinada ${id} no tiene medidas y no se dibuja.`);
    else zapata(g.contorno, `${id} ${textoZapataCombinada(z).split(" · ")[0]!}`);
  }
  const corridas: { m: Muro; anillos: Vec2[][] }[] = [];
  const enc = encepadosDibujo(cim, obra);
  const micropilotes = (ps: readonly Vec2[], radio: number) => {
    for (const c of ps) {
      P.push({ tipo: "circulo", capa: "cimentacion", c, r: radio });
      // (para que los rótulos lo eviten)
      col.linea(Array.from({ length: 8 }, (_, i): Vec2 => [c[0] + radio * Math.cos((i * Math.PI) / 4), c[1] + radio * Math.sin((i * Math.PI) / 4)]), true, 3);
    }
  };
  for (const id of Object.keys(enc?.encepados ?? {}).sort()) {
    const e = enc!.encepados[id]!;
    const g = geometriaZapata(modelo, id);
    if (!g || g.planta !== planta) continue;
    const d = dibujoEncepado(g, e, enc!);
    if (d.provisional) avisos.push(`El encepado de ${id} no tiene medidas y no se dibuja.`);
    else {
      zapata(d.contorno, `Encepado, canto ${d.h.toFixed(2).replace(".", ",")}`, g.punto, "encepado");
      micropilotes(d.micropilotes, d.radio);
    }
  }
  if (Object.keys(enc?.corridos ?? {}).length) {
    const dibujos = dibujosCorridos(modelo, enc);
    for (const id of Object.keys(enc!.corridos!).sort()) {
      const w = (modelo.muros ?? []).find((x) => x.id === id);
      if (!w || w.desde !== planta) continue;
      const d = dibujos.get(id);
      if (!d || d.provisional) {
        avisos.push(`El encepado del muro ${id} no tiene medidas y no se dibuja.`);
        continue;
      }
      simbolos.add("encepado");
      for (const a of d.planta.anillos as Vec2[][]) {
        linea("cimentacion", a, true);
        bordes.push(a);
      }
      if (d.planta.anillos[0]) rotulosZ.push({ c: d.planta.anillos[0] as Vec2[], texto: `Encepado de ${id}, canto ${d.h.toFixed(2).replace(".", ",")}` });
      micropilotes(d.micropilotes, d.radio);
    }
  }
  const juntas = cortesCorridas(modelo, armado?.zapatasCorridas);
  for (const id of Object.keys(cim?.zapatasCorridas ?? {}).sort()) {
    const z = armado!.zapatasCorridas![id]!;
    const m = (modelo.muros ?? []).find((x) => x.id === id);
    if (!m || m.desde !== planta) continue;
    const c = contornoCorrida(m, z, juntas.get(id));
    if (c.provisional) {
      avisos.push(`La zapata corrida del muro ${id} no tiene medidas y no se dibuja.`);
      continue;
    }
    simbolos.add("zapata");
    for (const a of c.anillos as Vec2[][]) {
      linea("cimentacion", a, true);
      bordes.push(a);
    }
    if (c.anillos[0]) rotulosZ.push({ c: c.anillos[0] as Vec2[], texto: `Zapata de ${id}, canto ${z.h!.toFixed(2).replace(".", ",")}` });
    if (!z.comun) corridas.push({ m, anillos: c.anillos as Vec2[][] });
  }
  const vigasC = vigasCimentacionDibujo(modelo, cim, obra?.micropilotes?.perforacion).filter((v) => v.planta === planta && v.banda.length && !v.provisional);
  for (const v of vigasC) linea("cimentacion", v.banda, true);

  // ─── Los ejes y sus cotas ───
  const rectasEjes: Vec2[][] = [];
  const puntosP = [...pilares.map(({ p }) => [p.x, p.y] as Vec2), ...[...muros.map(({ m }) => m), ...vigas].flatMap((x) => x.puntos as Vec2[])];
  const { fs, propuestos } = familias(modelo, puntosP);
  if (propuestos && fs.length) simbolos.add("propuestos");
  const solido: Vec2[] = [...bordes.flat(), ...[...anillosP.values()].flatMap((a) => a?.[0] ?? []), ...[...huellasM.values()].flat(2), ...[...huellasV.values()].flat(2), ...vigas.flatMap((v) => v.puntos as Vec2[])];
  if (!solido.length) solido.push(...puntosP, [0, 0]);
  // Por dónde van los alzados por una línea: cortan la obra entera, así que su marca va en los dos bordes
  for (const l of alzados) {
    simbolos.add("alzado");
    const L = Math.hypot(l.hasta[0] - l.desde[0], l.hasta[1] - l.desde[1]);
    const d: Vec2 = [(l.hasta[0] - l.desde[0]) / L, (l.hasta[1] - l.desde[1]) / L];
    const S = [...solido, ...apartadas].map((q) => (q[0] - l.desde[0]) * d[0] + (q[1] - l.desde[1]) * d[1]);
    for (const [s0, s] of [[Math.min(...S), -1], [Math.max(...S), 1]] as const) {
      const en = (lejos: number, lado = 0): Vec2 => [l.desde[0] + (s0 + s * lejos * k) * d[0] - lado * k * d[1], l.desde[1] + (s0 + s * lejos * k) * d[1] + lado * k * d[0]];
      const t = [en(1.5), en(6)];
      textos.push({ tipo: "linea", capa: "pendiente", puntos: t });
      col.linea(t);
      poner([[4, 3], [4, -3], [2, 3.5], [2, -3.5], [4, 5], [4, -5]].map(([a, b], i): Sitio => ({ textos: [{ tipo: "texto", capa: "texto", p: en(a!, b!), texto: l.id, h: LETRA.eje, negrita: true, anclaH: "centro", anclaV: "medio" }], coste: 0.3 * i })), `de la línea ${l.id}`);
    }
  }
  const cotas: Primitiva[] = [];
  const cota = (c: Parameters<Colocador["cota"]>[0], otras: Vec2[] = []) => {
    const r = col.cota(c, otras);
    cotas.push(r.cota);
    if (r.sinSitio) avisos.push(`Una cota de ${c.texto} se pisa con otra: muévala en el DXF.`);
  };
  const enEje: Primitiva[] = [];
  const vistos = new Map(ejesVistos(modelo, ejesDe(modelo).ejes, propuestos).map((e) => [e.id, e]));
  for (const g of fs) {
    // (a lo largo, también las barras apartadas: las cotas y las burbujas van por fuera de ellas)
    const S = [...solido, ...apartadas].map((q) => q[0] * g.d[0] + q[1] * g.d[1]);
    const T = solido.map((q) => q[0] * g.n[0] + q[1] * g.n[1]);
    const [s0, s1, t0, t1] = [Math.min(...S), Math.max(...S), Math.min(...T), Math.max(...T)];
    const en = (s: number, t: number): Vec2 => [s * g.d[0] + t * g.n[0], s * g.d[1] + t * g.n[1]];
    const conCotas = g.ejes.length > 1;
    // Un eje suelto en su dirección no se alinea con nadie: donde llegue la obra que atraviesa
    const limites = (e: EjeReplanteo): [number, number] => {
      if (conCotas) return [s0, s1];
      const v = vistos.get(e.id) ?? e;
      const a = [v.desde, v.hasta].map((q) => q[0] * g.d[0] + q[1] * g.d[1]);
      return [Math.max(s0, Math.min(...a)), Math.min(s1, Math.max(...a))];
    };
    // Los bordes de la obra, si sobresalen de los ejes de fuera
    const ts = [...new Set(g.ejes.map((x) => x.t))];
    const extremos: number[] = [];
    if (conCotas) for (const [borde, eje] of [[t0, ts[0]!], [t1, ts[ts.length - 1]!]] as const) if (Math.abs(borde - eje) > 0.02 && (borde - eje) * (borde === t0 ? -1 : 1) > 0) extremos.push(borde);
    if (extremos.length) simbolos.add("borde");
    const cadena = [...ts, ...extremos].sort((a, b) => a - b).filter((t, i, a) => i === 0 || t - a[i - 1]! > 5e-4);
    const filas = !conCotas ? 0 : cadena.length > 2 ? 2 : 1;
    const inicio = PRIMERA_COTA + ENTRE_COTAS * filas - (filas ? 1 : 0);
    // Burbujas que se tocarían, en otra fila
    const fila: number[] = [];
    const ultimo: number[] = [];
    for (const x of g.ejes) {
      let i = 0;
      while (ultimo[i] !== undefined && (x.t - ultimo[i]!) / k < 2 * BURBUJA + 1) i++;
      ultimo[i] = x.t;
      fila.push(i);
    }
    g.ejes.forEach((x, i) => {
      const [a0, a1] = limites(x.e);
      const [a, b] = [en(a0 - (inicio + fila[i]! * (2 * BURBUJA + 1)) * k, x.t), en(a1 + (PRIMERA_COTA + fila[i]! * (2 * BURBUJA + 1)) * k, x.t)];
      linea("ejes", [a, b], false, 0.2);
      rectasEjes.push([a, b]);
      for (const [q, s] of [[a, -1], [b, 1]] as const) {
        const c: Vec2 = [q[0] + s * BURBUJA * k * g.d[0], q[1] + s * BURBUJA * k * g.d[1]];
        const nombre = x.e.nombre ?? x.e.id;
        const h = Math.min(LETRA.eje, (LETRA.eje * 1.55 * BURBUJA) / Math.max(1, nombre.length * 1.7));
        enEje.push({ tipo: "circulo", capa: "burbujas", c, r: BURBUJA * k }, { tipo: "texto", capa: "burbujas", p: c, texto: nombre, h: Math.max(1.4, h), anclaH: "centro", anclaV: "medio", negrita: true });
        const R = (BURBUJA + 0.3) * k;
        col.ocupar([[c[0] - R, c[1] - R], [c[0] + R, c[1] - R], [c[0] + R, c[1] + R], [c[0] - R, c[1] + R]]);
      }
      if (x.aprox) simbolos.add("aprox");
    });
    if (!conCotas) continue;
    const aprox = new Set(g.ejes.filter((x) => x.aprox).map((x) => x.t));
    const texto = (a: number, b: number) => (aprox.has(a) || aprox.has(b) ? "≈ " : "") + rotuloCota(b - a);
    const s = s0 - PRIMERA_COTA * k;
    for (let i = 1; i < cadena.length; i++) cota({ tipo: "cota", capa: "cotas", a: en(s0, cadena[i - 1]!), b: en(s0, cadena[i]!), por: en(s, cadena[i - 1]!), texto: texto(cadena[i - 1]!, cadena[i]!), h: LETRA.cota, sinReferencias: true });
    for (const t of extremos) cotas.push({ tipo: "linea", capa: "cotas", puntos: [en(s0 - 2 * k, t), en(s0 - (PRIMERA_COTA + ENTRE_COTAS * (filas - 1) + 1) * k, t)] });
    if (filas > 1) {
      const [a, b] = [cadena[0]!, cadena[cadena.length - 1]!];
      cota({ tipo: "cota", capa: "cotas", a: en(s0, a), b: en(s0, b), por: en(s - ENTRE_COTAS * k, a), texto: texto(a, b), h: LETRA.cota, sinReferencias: true });
    }
  }

  // ─── Lo que un pilar se separa de sus ejes ───
  for (const { p, debajo, encima: sube } of encima ? [] : pilares) {
    const s = sube ?? debajo;
    const h = huellaSeccion(p, s);
    if (!h) continue;
    const pts: Vec2[] = "anillo" in h ? h.anillo : [];
    for (const g of fs) {
      const T = "anillo" in h ? pts.map((q) => q[0] * g.n[0] + q[1] * g.n[1]) : [0, 1].map((i) => h.centro[0] * g.n[0] + h.centro[1] * g.n[1] + (i ? 1 : -1) * h.radio);
      const S = "anillo" in h ? pts.map((q) => q[0] * g.d[0] + q[1] * g.d[1]) : [0, 1].map((i) => h.centro[0] * g.d[0] + h.centro[1] * g.d[1] + (i ? 1 : -1) * h.radio);
      // Un pilar girado respecto al eje no tiene caras que acotar a él: va por su punto, en el cuadro de coordenadas
      if ("anillo" in h && !esRecto(pts, g.n)) continue;
      const [a, b, s0, s1] = [Math.min(...T), Math.max(...T), Math.min(...S), Math.max(...S)];
      const cerca = g.ejes.reduce<number | null>((m, x) => (m === null || Math.abs(x.t - (a + b) / 2) < Math.abs(m - (a + b) / 2) ? x.t : m), null);
      if (cerca === null || Math.abs(cerca - (a + b) / 2) < MM1 || cerca < a - CERCA_EJE || cerca > b + CERCA_EJE) continue;
      simbolos.add("cm");
      const en = (u: number, t: number): Vec2 => [u * g.d[0] + t * g.n[0], u * g.d[1] + t * g.n[1]];
      const cortes = [a, b, cerca].sort((x, y) => x - y).filter((t, i, v) => i === 0 || t - v[i - 1]! > MM1);
      const [x0, x1] = [s0 - 3 * k, s1 + 3 * k];
      // Los trozos de un mismo pilar, en la misma línea: la del lado con menos cosas
      const lado = [x0, x1].map((u) => col.cruces([en(u, a), en(u, b), en(u + (u === x0 ? -3 : 3) * k, b), en(u + (u === x0 ? -3 : 3) * k, a)].sort(antihorario(en((s0 + s1) / 2 + (u - (s0 + s1) / 2) * 1.2, (a + b) / 2)))));
      const u = lado[1]! < lado[0]! ? x1 : x0;
      for (let i = 1; i < cortes.length; i++) cota({ tipo: "cota", capa: "cotas", a: en(u === x0 ? s0 : s1, cortes[i - 1]!), b: en(u === x0 ? s0 : s1, cortes[i]!), por: en(u, cortes[i - 1]!), texto: cm(cortes[i]! - cortes[i - 1]!), h: LETRA.cota }, [en(u === x0 ? x1 : x0, cortes[i - 1]!)]);
    }
  }

  // ─── Los muros y las vigas que no van centrados en un eje: la distancia a su cara, una vez por línea ───
  const acotadas = new Set<string>();
  const piezas = [...muros.map(({ m }) => ({ puntos: m.puntos as Vec2[], b: m.espesor })), ...vigas.map((v) => ({ puntos: v.puntos as Vec2[], b: anchoViga(f.secciones.find((s) => s.id === v.seccion)) }))];
  for (const { puntos, b } of encima ? [] : piezas) {
    for (let i = 0; i + 1 < puntos.length; i++) {
      const [A, B] = [puntos[i]!, puntos[i + 1]!];
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      const g = fs.find((x) => Math.abs((B[0] - A[0]) * x.n[0] + (B[1] - A[1]) * x.n[1]) < 1e-3 * L);
      if (!g || L < 0.3) continue;
      const t = ((A[0] + B[0]) * g.n[0] + (A[1] + B[1]) * g.n[1]) / 2;
      const eje = g.ejes.map((x) => x.t).sort((x, y) => Math.abs(x - t) - Math.abs(y - t))[0]!;
      if (Math.abs(eje - t) < MM1) continue;
      const clave = `${fs.indexOf(g)} ${Math.round(t * 1000)} ${Math.round(b * 1000)}`;
      if (acotadas.has(clave)) continue;
      acotadas.add(clave);
      const [t0, t1] = [t - b / 2, t + b / 2];
      const dentro = eje > t0 - MM1 && eje < t1 + MM1;
      if (dentro) simbolos.add("cm");
      const cortes = (dentro ? [t0, eje, t1] : eje < t0 ? [eje, t0] : [t1, eje]).filter((x, j, v) => j === 0 || x - v[j - 1]! > MM1);
      const [sa, sb] = [A[0] * g.d[0] + A[1] * g.d[1], B[0] * g.d[0] + B[1] * g.d[1]];
      const en = (u: number, x: number): Vec2 => [u * g.d[0] + x * g.n[0], u * g.d[1] + x * g.n[1]];
      const sEn = (x: number) => sa + (sb - sa) * x;
      for (let j = 1; j < cortes.length; j++) {
        const [x, y] = [cortes[j - 1]!, cortes[j]!];
        cota({ tipo: "cota", capa: "cotas", a: en(sEn(0.4), x), b: en(sEn(0.4), y), por: en(sEn(0.4), x), texto: dentro ? cm(y - x) : rotuloCota(y - x), h: LETRA.cota, sinReferencias: true });
      }
    }
  }

  // ─── Las zapatas que no van centradas, y el ancho de las corridas en cada tramo de su muro ───
  for (const { c, pilar } of rotulosZ) {
    const [mx, my] = [c.reduce((s, q) => s + q[0], 0) / c.length, c.reduce((s, q) => s + q[1], 0) / c.length];
    if (pilar && Math.hypot(mx - pilar[0], my - pilar[1]) < MM1) continue;
    if (c.length !== 4 || corridas.some((x) => x.anillos.includes(c))) continue;
    for (const g of fs) {
      if (!esRecto(c, g.n)) continue;
      const [T, S] = [c.map((q) => q[0] * g.n[0] + q[1] * g.n[1]), c.map((q) => q[0] * g.d[0] + q[1] * g.d[1])];
      const [a, b, s0, s1] = [Math.min(...T), Math.max(...T), Math.min(...S), Math.max(...S)];
      const cerca = g.ejes.map((x) => x.t).sort((x, y) => Math.abs(x - (a + b) / 2) - Math.abs(y - (a + b) / 2))[0];
      if (cerca === undefined || Math.abs(cerca - (a + b) / 2) < MM1) continue;
      simbolos.add("zapata-acotada");
      const en = (u: number, t: number): Vec2 => [u * g.d[0] + t * g.n[0], u * g.d[1] + t * g.n[1]];
      const cortes = [a, b, cerca].sort((x, y) => x - y).filter((t, i, v) => i === 0 || t - v[i - 1]! > MM1);
      for (let i = 1; i < cortes.length; i++) cota({ tipo: "cota", capa: "cotas", a: en(s0, cortes[i - 1]!), b: en(s0, cortes[i]!), por: en(s0 - 4 * k, cortes[i - 1]!), texto: rotuloCota(cortes[i]! - cortes[i - 1]!), h: LETRA.cota }, [en(s1 + 4 * k, cortes[i - 1]!)]);
    }
  }
  for (const { m, anillos } of corridas) {
    const region = { contorno: anillos[0]!, huecos: anillos.slice(1) };
    for (let i = 0; i + 1 < m.puntos.length; i++) {
      const [A, B] = [m.puntos[i]!, m.puntos[i + 1]!];
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (L < 1) continue;
      const n: Vec2 = [-(B[1] - A[1]) / L, (B[0] - A[0]) / L];
      // Un corte de lado a lado del tramo: los vuelos y el muro
      const q: Vec2 = [A[0] + (B[0] - A[0]) * 0.28, A[1] + (B[1] - A[1]) * 0.28];
      const en = (t: number): Vec2 => [q[0] + t * n[0], q[1] + t * n[1]];
      const t = trozosSegmento(en(-10), en(10), anillos, (z) => puntoEnRegion(z, region)).map((s) => s.map((z) => (z[0] - q[0]) * n[0] + (z[1] - q[1]) * n[1]) as [number, number]).find(([u, v]) => u < 0 && v > 0);
      if (!t) continue;
      const ts = [t[0], -m.espesor / 2, m.espesor / 2, t[1]].filter((v, j, w) => j === 0 || v - w[j - 1]! > MM1);
      for (let j = 1; j < ts.length; j++) cota({ tipo: "cota", capa: "cotas", a: en(ts[j - 1]!), b: en(ts[j]!), por: en(ts[j - 1]!), texto: rotuloCota(ts[j]! - ts[j - 1]!), h: LETRA.cota, sinReferencias: true });
    }
  }

  // ─── Los huecos: sus lados y lo que se separan del eje más cercano ───
  for (const h of encima ? [] : huecos) {
    if (h.length !== 4) continue;
    for (const g of fs) {
      if (!esRecto(h, g.n)) continue;
      const T = h.map((q) => q[0] * g.n[0] + q[1] * g.n[1]);
      const S = h.map((q) => q[0] * g.d[0] + q[1] * g.d[1]);
      const [a, b, s0, s1] = [Math.min(...T), Math.max(...T), Math.min(...S), Math.max(...S)];
      const cerca = g.ejes.map((x) => x.t).sort((x, y) => Math.min(Math.abs(x - a), Math.abs(x - b)) - Math.min(Math.abs(y - a), Math.abs(y - b)))[0];
      const cortes = [a, b, ...(cerca !== undefined && Math.min(Math.abs(cerca - a), Math.abs(cerca - b)) <= 3 && (cerca < a - MM1 || cerca > b + MM1) ? [cerca] : [])].sort((x, y) => x - y);
      const en = (u: number, t: number): Vec2 => [u * g.d[0] + t * g.n[0], u * g.d[1] + t * g.n[1]];
      const u = s0 + Math.min(5 * k, (s1 - s0) / 3);
      for (let i = 1; i < cortes.length; i++) cota({ tipo: "cota", capa: "cotas", a: en(u, cortes[i - 1]!), b: en(u, cortes[i]!), por: en(u, cortes[i - 1]!), texto: rotuloCota(cortes[i]! - cortes[i - 1]!), h: LETRA.cota, sinReferencias: true }, [en(s1 - (u - s0), a)]);
    }
  }

  // ─── Los rótulos: los pilares, los forjados, las vigas y los muros, y la cimentación ───
  const rotular = encima?.({ pl, k, col, linea, poner, marcar, textos, puestos, avisos, vigas: huellasV, muros: huellasM, pilares: anillosP, ejes: rectasEjes });
  /** Un rótulo junto a una esquina de lo que ocupa una sección o, más lejos, con una guía. */
  const enEsquina = (c: readonly [number, number, number, number], lineas: Parameters<typeof bloque>[1]): Sitio[] => {
    const sitios: Sitio[] = [];
    for (const lejos of [0.8, 3, 7, 12, 18])
      for (const [ix, iy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
        const e: Vec2 = [ix > 0 ? c[2] : c[0], iy > 0 ? c[3] : c[1]];
        const q: Vec2 = [e[0] + ix * lejos * k, e[1] + iy * lejos * k];
        sitios.push({ textos: bloque(q, lineas, k, { h: ix > 0 ? "izquierda" : "derecha", v: iy > 0 ? "abajo" : "arriba" }), coste: (lejos - 0.8) / 4, ...(lejos > 4 ? { guia: [e, q] } : {}) });
      }
    return sitios;
  };
  for (const { p, debajo, encima: sube } of pilares) {
    marcar({ tipo: "pieza", id: p.id }, () => {
      const s = sube ?? debajo;
      const an = anillosP.get(p.id)?.[0];
      if (!an) return;
      const c = cajaDe(an);
      const lineas = [{ texto: p.id, h: LETRA.pilar, negrita: true }, ...(encima ? [] : [{ texto: debajo && sube && debajo.id !== sube.id ? `${textoSeccion(debajo)} → ${textoSeccion(sube)}` : textoSeccion(s), h: LETRA.seccion }])];
      poner(enEsquina(c, lineas), `del pilar ${p.id}`);
    });
  }
  for (const { barra } of encima ? [] : barras.verticales) {
    const an = anillosB.get(barra.id)?.[0];
    if (an) marcar({ tipo: "pieza", id: barra.id }, () => poner(enEsquina(cajaDe(an), [{ texto: barra.id, h: LETRA.pieza, negrita: true }, { texto: textoSeccion(f.secciones.find((s) => s.id === barra.seccion)), h: LETRA.seccion }]), `de la barra ${barra.id}`));
  }
  rotular?.();
  for (const l of encima ? [] : [...losas, ...panos]) {
    marcar({ tipo: "pieza", id: l.id }, () => {
      const anillos = [l.contorno as Vec2[], ...((l.huecos ?? []) as Vec2[][])];
      // Su nombre y, siempre, lo que es (el canto, o el canto y el intereje)
      const { nombre, ...sin } = l;
      const [id, ...resto] = ("espesor" in sin ? etiquetaLosa(sin) : etiquetaPano(sin, seccionDePano(f, sin))).split(" · ");
      const lineas = [{ texto: nombre ?? id!, h: LETRA.forjado, negrita: true }, ...(resto.length ? [{ texto: resto.join(" · "), h: LETRA.pieza }] : [])];
      const c = cajaDe(l.contorno);
      const g = puntoInterior(anillos);
      const region = { contorno: anillos[0]!, huecos: anillos.slice(1) };
      const sitios: Sitio[] = [];
      const N = 17;
      for (let i = 1; i < N; i++)
        for (let j = 1; j < N; j++) {
          const q: Vec2 = [c[0] + ((c[2] - c[0]) * i) / N, c[1] + ((c[3] - c[1]) * j) / N];
          const ts = bloque(q, lineas, k, { h: "centro" });
          if (ts.some((x) => col.caja(x).some((v) => !puntoEnRegion(v, region)))) continue;
          sitios.push({ textos: ts, coste: (0.5 * Math.hypot(q[0] - g[0], q[1] - g[1])) / Math.hypot(c[2] - c[0], c[3] - c[1]) });
        }
      sitios.sort((a, b) => a.coste! - b.coste!);
      poner(sitios.length ? sitios : [{ textos: bloque(g, lineas, k, { h: "centro" }) }], `del forjado ${l.id}`);
      if ("espesor" in l) {
        if (l.reticular) return;
        // Las dos aspas de una losa maciza, según sus dos direcciones de armado, junto al rótulo
        for (const R of [9, 6.5]) {
          const a = ((l.eje1 ?? 0) * Math.PI) / 180;
          const r = (R + 1) * k;
          const cruz = (q: Vec2): Vec2[] => ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([x, y]) => [q[0] + r * (x * Math.cos(a) - y * Math.sin(a)), q[1] + r * (x * Math.sin(a) + y * Math.cos(a))]);
          const donde = sitios.map((x) => x.textos[0]!.p).filter((q) => cruz(q).every((v) => puntoEnRegion(v, region)) && !col.pisa(cruz(q))).map((q) => ({ q, c: col.cruces(cruz(q)) })).sort((x, y) => x.c - y.c)[0];
          if (!donde) continue;
          simbolos.add("maciza");
          for (const x of aspas(donde.q, l.eje1 ?? 0, R * k, 2 * k)) linea("simbolos", x);
          col.ocupar(cruz(donde.q));
          return;
        }
        return;
      }
      // La dirección de las viguetas: una flecha doble junto al rótulo, donde quepa
      simbolos.add("viguetas");
      const a = (l.direccion * Math.PI) / 180;
      const d: Vec2 = [Math.cos(a), Math.sin(a)];
      const R = 9 * k;
      const caja = (q: Vec2): Vec2[] => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => [q[0] + x! * (R + 1.5 * k) * d[0] - y! * 2 * k * d[1], q[1] + x! * (R + 1.5 * k) * d[1] + y! * 2 * k * d[0]]);
      const libre = sitios.map((x) => x.textos[0]!.p).filter((q) => caja(q).every((v) => puntoEnRegion(v, region)) && !col.pisa(caja(q))).map((q) => ({ q, c: col.cruces(caja(q)) })).sort((x, y) => x.c - y.c)[0];
      if (!libre) return;
      const { q } = libre;
      const punta = (s: number): Vec2[] => [-1, 0, 1].map((t) => [q[0] + s * (R - Math.abs(t) * 2 * k) * d[0] - t * k * d[1], q[1] + s * (R - Math.abs(t) * 2 * k) * d[1] + t * k * d[0]]);
      for (const x of [[[q[0] - R * d[0], q[1] - R * d[1]], [q[0] + R * d[0], q[1] + R * d[1]]] as Vec2[], punta(1), punta(-1)]) linea("simbolos", x);
      col.ocupar(caja(q));
    });
  }
  // ─── Los forjados inclinados: hacia dónde suben, cuánto, y las cotas de arriba y de abajo ───
  const marcadas: { p: Vec2; z: number }[] = [];
  for (const l of [...losas, ...panos]) {
    const plano = inclinacion.plano(l.id);
    if (!plano) continue;
    simbolos.add("pendiente");
    dibujarPendiente({ k, col, poner, textos, puestos, avisos }, { id: l.id, contorno: l.contorno as Vec2[], huecos: (l.huecos ?? []) as Vec2[][], sube: [plano.gx / plano.pendiente, plano.gy / plano.pendiente], pendiente: plano.pendiente, z: (q) => inclinacion.cotaLosa(l.id, q[0], q[1])! }, marcadas);
  }
  /** Un rótulo a lo largo de una pieza de ancho b: dentro, si cabe (y `dentro`), o a un lado. */
  const aLoLargo = (puntos: readonly Vec2[], b: number, texto: string, que: string, numero?: number, dentro = true) => {
    const tramos = puntos.slice(1).map((q, i) => ({ a: puntos[i]!, b: q, l: Math.hypot(q[0] - puntos[i]![0], q[1] - puntos[i]![1]) })).filter((t) => t.l > 0).sort((x, y) => y.l - x.l);
    const sitios: Sitio[] = [];
    const h = LETRA.pieza;
    // El número de su pórtico va delante del rótulo, en un recuadro: los dos se mueven juntos
    const N = numero === undefined ? "" : String(numero);
    const [wn, hn] = N ? [Math.max(h + 1.8, anchoTexto(N, h, true) + 1.8), h + 1.8] : [0, h];
    const delante = N ? (wn + 1) * k : 0;
    tramos.slice(0, 4).forEach((t, i) => {
      const giro = giroLegible([t.b[0] - t.a[0], t.b[1] - t.a[1]]);
      const a = (giro * Math.PI) / 180;
      for (const x of [0.5, 0.35, 0.65, 0.22, 0.78]) {
        const q: Vec2 = [t.a[0] + (t.b[0] - t.a[0]) * x, t.a[1] + (t.b[1] - t.a[1]) * x];
        const base = 0.5 * i + Math.abs(x - 0.5);
        const en = (d: number): Vec2 => [q[0] - Math.sin(a) * d, q[1] + Math.cos(a) * d];
        const u: Vec2 = [Math.cos(a), Math.sin(a)];
        const corrido = (p: Vec2, s: number): Vec2 => [p[0] + s * u[0], p[1] + s * u[1]];
        const largo = anchoTexto(texto, h) * k;
        const uno = (d: number, coste: number): Sitio => ({
          textos: [
            { tipo: "texto", capa: "texto", p: corrido(en(d), delante / 2), texto, h, giro, anclaH: "centro", anclaV: "medio" },
            ...(N ? [{ tipo: "texto", capa: "texto", p: corrido(en(d), -(largo + delante) / 2 + (wn * k) / 2), texto: N, h, giro, anclaH: "centro", anclaV: "medio", negrita: true } as const] : []),
          ],
          coste,
        });
        if (dentro && b / k > hn + 0.6) sitios.push(uno(0, base));
        const fuera = b / 2 + (hn / 2 + 0.9) * k;
        sitios.push(uno(fuera, base + 0.3), uno(-fuera, base + 0.4));
        // Más lejos, con una guía hasta la pieza
        for (const lejos of [6, 10, 15]) for (const s of [1, -1]) sitios.push({ ...uno(s * (fuera + lejos * k), base + 2 + lejos / 8), guia: [en((s * b) / 2), en(s * (fuera + (lejos - h / 2 - 0.6) * k))] });
      }
    });
    if (!sitios.length) return;
    const n = poner(sitios, que).textos[1];
    if (!N || !n) return;
    simbolos.add("portico");
    const a = ((n.giro ?? 0) * Math.PI) / 180;
    const c = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([x, y]): Vec2 => [n.p[0] + ((x * wn * Math.cos(a) - y * hn * Math.sin(a)) / 2) * k, n.p[1] + ((x * wn * Math.sin(a) + y * hn * Math.cos(a)) / 2) * k]);
    textos.push({ tipo: "linea", capa: "simbolos", puntos: c, cerrada: true });
    col.ocupar(c);
    puestos.push(c);
  };
  const porticoDe = new Map(porticos.flatMap((x) => x.vigas.map((v) => [v, x.numero] as const)));
  for (const v of encima ? [] : vigas) {
    const s = f.secciones.find((x) => x.id === v.seccion);
    marcar({ tipo: "pieza", id: v.id }, () => aLoLargo(v.puntos as Vec2[], anchoViga(s), `${v.id} ${textoSeccion(s)}${v.posicion === "peraltada" ? " peraltada" : ""}`, `de la viga ${v.id}`, porticoDe.get(v.id)));
  }
  // El de uno de fábrica, a su lado: encima de las juntas no se lee
  for (const { m } of encima ? [] : muros) marcar({ tipo: "pieza", id: m.id }, () => aLoLargo(m.puntos as Vec2[], m.espesor, `${m.id} ${pieza(m)}e=${cm(m.espesor)}`, `del muro ${m.id}`, undefined, !deFabrica.has(m.id)));
  for (const x of encima ? [] : barras.inclinadas) if (!x.aparte) marcar({ tipo: "pieza", id: x.barras[0]!.id }, () => aLoLargo([x.a, x.b], 0, nombreBarras(x), `de la barra ${x.barras[0]!.id}`));
  for (const { c, texto } of rotulosZ) {
    const [x0, y0, x1, y1] = cajaDe(c);
    const sitios: Sitio[] = [];
    const h = LETRA.seccion;
    for (const [q, ah, av, coste] of [
      [[x0 + 1 * k, y0 + 1 * k], "izquierda", "base", 0],
      [[x1 - 1 * k, y0 + 1 * k], "derecha", "base", 0.1],
      [[x0 + 1 * k, y1 - 1 * k], "izquierda", "arriba", 0.2],
      [[x1 - 1 * k, y1 - 1 * k], "derecha", "arriba", 0.3],
      [[x0, y0 - 1 * k], "izquierda", "arriba", 0.6],
      [[x0, y1 + 1 * k], "izquierda", "base", 0.7],
      [[x1, y0 - 1 * k], "derecha", "arriba", 0.8],
      [[x1, y1 + 1 * k], "derecha", "base", 0.9],
      [[x0, y0 - 4 * k], "izquierda", "arriba", 1.5],
      [[x0, y1 + 4 * k], "izquierda", "base", 1.6],
    ] as [Vec2, "izquierda" | "derecha", "base" | "arriba", number][])
      sitios.push({ textos: [{ tipo: "texto", capa: "texto", p: q, texto, h, anclaH: ah, anclaV: av }], coste });
    // Más lejos, con una guía
    for (const [i, lejos] of [7, 11, 16].entries())
      for (const [ix, iy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
        const e: Vec2 = [ix > 0 ? x1 : x0, iy > 0 ? y1 : y0];
        const q: Vec2 = [e[0] + ix * lejos * 0.7 * k, e[1] + iy * lejos * 0.7 * k];
        sitios.push({ textos: [{ tipo: "texto", capa: "texto", p: q, texto, h, anclaH: ix > 0 ? "izquierda" : "derecha", anclaV: iy > 0 ? "base" : "arriba" }], coste: 2.5 + i, guia: [e, q] });
      }
    poner(sitios, `de la zapata «${texto}»`);
  }
  for (const v of vigasC) aLoLargo(v.eje, v.b, `${v.id ?? `${v.de}–${v.a}`} ${cm(v.b)}×${v.h === undefined ? "?" : cm(v.h)}`, `de la viga de cimentación ${v.id ?? `${v.de}–${v.a}`}`);

  // ─── Los casetones, los últimos: se quitan los que tocan un texto ───
  if (casetones.length) {
    simbolos.add("caseton");
    const cajas = puestos.map((q) => ({ q, c: cajaDe(q) }));
    for (const c of casetones) {
      const b = cajaDe(c);
      const tapan = cajas.filter((x) => x.c[0] < b[2] && x.c[2] > b[0] && x.c[1] < b[3] && x.c[3] > b[1]);
      if (!tapan.length) P.push({ tipo: "linea", capa: "casetones", puntos: c, cerrada: true });
      else for (const t of fueraDe(c, true, tapan.map((x) => x.q), (q) => tapan.some((x) => puntoEnPoligono(q, x.q)))) P.push({ tipo: "linea", capa: "casetones", puntos: t });
    }
  }
  // Los ejes, con el hueco de los textos que caen encima
  const cifras = cotas.flatMap((c) => (c.tipo === "cota" ? [col.caja(partesCota(c, k).texto)] : []));
  const cajas = [...puestos, ...cifras].map((q) => ({ q, c: cajaDe(q) }));
  const conHuecos = P.flatMap((x): Primitiva[] => {
    if (x.tipo !== "linea" || x.capa !== "ejes") return [x];
    const b = cajaDe(x.puntos);
    const tapan = cajas.filter((t) => t.c[0] <= b[2] && t.c[2] >= b[0] && t.c[1] <= b[3] && t.c[3] >= b[1]);
    return tapan.length ? fueraDe(x.puntos, false, tapan.map((t) => t.q), (q) => tapan.some((t) => puntoEnPoligono(q, t.q))).map((puntos) => ({ ...x, puntos })) : [x];
  });

  const primitivas = [...conHuecos, ...enEje, ...cotas, ...textos];
  const arrancan = pilares.filter((x) => !x.debajo).sort((a, b) => a.p.id.localeCompare(b.p.id, "es", { numeric: true })).map(({ p, encima }) => ({ id: p.id, p: ejeSeccion(p, encima), seccion: textoSeccion(encima) }));
  return { dibujo: { id: `replanteo-${planta}`, primitivas, escala, caja: cajaPrimitivas(primitivas, k) }, simbolos, avisos, arrancan };
}

/** Un forjado inclinado o el faldón de una cubierta. */
export interface Inclinado {
  id: string;
  contorno: Vec2[];
  huecos: Vec2[][];
  /** Hacia dónde sube, unitario. */
  sube: Vec2;
  /** En tanto por uno. */
  pendiente: number;
  z: (q: Vec2) => number;
}

/** La flecha hacia donde sube, con la pendiente encima, y las cotas de arriba y de abajo. `marcadas`: las ya puestas (la de una cumbrera vale para sus dos faldones). */
export function dibujarPendiente({ k, col, poner, textos, puestos, avisos }: Pick<FondoPlanta, "k" | "col" | "poner" | "textos" | "puestos" | "avisos">, l: Inclinado, marcadas: { p: Vec2; z: number }[]): void {
  const region = { contorno: l.contorno, huecos: l.huecos };
  const c = cajaDe(l.contorno);
  // La flecha, hacia donde sube, con la pendiente encima
  const { sube } = l;
  const giro = giroLegible(sube);
  const arriba: Vec2 = [-Math.sin((giro * Math.PI) / 180), Math.cos((giro * Math.PI) / 180)];
  const texto = textoPendiente(l.pendiente);
  const h = LETRA.pieza;
  const g = puntoInterior([region.contorno, ...region.huecos]);
  let mejor: { q: Vec2; R: number; coste: number } | null = null;
  for (const R of [13, 9]) {
    const caja = (q: Vec2): Vec2[] => ([[-1, -1.5], [1, -1.5], [1, h + 1.8], [-1, h + 1.8]] as const).map(([x, y]) => [q[0] + (x * (R + 1) * sube[0] + y * arriba[0]) * k, q[1] + (x * (R + 1) * sube[1] + y * arriba[1]) * k]);
    const N = 23;
    for (let i = 1; i < N; i++)
      for (let j = 1; j < N; j++) {
        const q: Vec2 = [c[0] + ((c[2] - c[0]) * i) / N, c[1] + ((c[3] - c[1]) * j) / N];
        const z = caja(q);
        if (!z.every((v) => puntoEnRegion(v, region)) || col.pisa(z)) continue;
        const coste = col.cruces(z) + (0.8 * Math.hypot(q[0] - g[0], q[1] - g[1])) / Math.hypot(c[2] - c[0], c[3] - c[1]);
        if (!mejor || coste < mejor.coste - 1e-9) mejor = { q, R, coste };
      }
    if (mejor) {
      const { q } = mejor;
      const en = (x: number, y: number): Vec2 => [q[0] + (x * sube[0] + y * arriba[0]) * k, q[1] + (x * sube[1] + y * arriba[1]) * k];
      textos.push(
        { tipo: "linea", capa: "pendiente", puntos: [en(-R, 0), en(R, 0)] },
        { tipo: "linea", capa: "pendiente", puntos: [en(R - 3, 1.1), en(R, 0), en(R - 3, -1.1)] },
        { tipo: "texto", capa: "texto", p: en(0, h / 2 + 0.8), texto, h, giro, anclaH: "centro", anclaV: "medio" },
      );
      const z = caja(q);
      col.ocupar(z);
      puestos.push(z);
      break;
    }
  }
  if (!mejor) avisos.push(`La pendiente de ${l.id} (${texto}) no cabe en el dibujo.`);
  // Las cotas de arriba y de abajo: en medio del lado que va a nivel o, si no hay, en su vértice
  const ps = l.contorno;
  const zs = ps.map(l.z);
  for (const z of [Math.max(...zs), Math.min(...zs)]) {
    const en = (i: number) => Math.abs(zs[i]! - z) < 5e-3;
    const lados = ps.flatMap((a, i) => (en(i) && en((i + 1) % ps.length) ? [[a, ps[(i + 1) % ps.length]!] as const] : []));
    const puntos: Vec2[] = lados.length ? lados.flatMap(([a, b]) => [0.5, 0.35, 0.65, 0.2, 0.8].map((u): Vec2 => [a[0] + u * (b[0] - a[0]), a[1] + u * (b[1] - a[1])])) : ps.filter((_, i) => en(i));
    // La de una cumbrera vale para sus dos faldones
    if (marcadas.some((m) => Math.abs(m.z - z) < 5e-3 && puntos.some((q) => Math.hypot(q[0] - m.p[0], q[1] - m.p[1]) < 1e-3))) continue;
    const sitios = puntos.flatMap((p, i) =>
      [4.5, 7, 10, 14].flatMap((mm, j) =>
        [0, 45, 90, 135, 180, 225, 270, 315].flatMap((w): (Sitio & { punto: Vec2 })[] => {
          const q: Vec2 = [p[0] + mm * k * Math.cos((w * Math.PI) / 180), p[1] + mm * k * Math.sin((w * Math.PI) / 180)];
          const t = { tipo: "texto" as const, capa: "texto" as const, p: q, texto: conSigno(z), h: LETRA.cota, negrita: true, anclaH: "centro" as const, anclaV: "medio" as const };
          return col.caja(t).every((v) => puntoEnRegion(v, region)) ? [{ textos: [t], guia: [p, [p[0] + 0.62 * (q[0] - p[0]), p[1] + 0.62 * (q[1] - p[1])]], coste: 0.2 * (i % 5) + 0.5 * j + (w % 90 ? 0.1 : 0), punto: p }] : [];
        }),
      ),
    );
    if (!sitios.length) continue;
    const { punto } = poner(sitios, `de la cota ${conSigno(z)} de ${l.id}`) as Sitio & { punto: Vec2 };
    marcadas.push({ p: punto, z });
    textos.push({ tipo: "circulo", capa: "simbolos", c: punto, r: 0.7 * k });
  }
}

/** Cómo se rayan un muro o un pilar que acaban en la planta: al revés que los que siguen y más abierto. */
export const RAYADO_ACABA = { angulo: 135, paso: 3 } as const;
/** FA3: lo que separa las juntas con las que se raya un muro de fábrica, mm de papel (el doble en uno que acaba). */
export const PASO_FABRICA = 2.2;

/** Las dos aspas de una losa maciza: dos flechas dobles en cruz, de medio largo R y con la punta de `punta`. */
export function aspas(q: Vec2, grados: number, R: number, punta: number): Vec2[][] {
  return [grados, grados + 90].flatMap((g): Vec2[][] => {
    const d: Vec2 = [Math.cos((g * Math.PI) / 180), Math.sin((g * Math.PI) / 180)];
    const en = (u: number, v: number): Vec2 => [q[0] + u * d[0] - v * d[1], q[1] + u * d[1] + v * d[0]];
    return [[en(-R, 0), en(R, 0)], ...[1, -1].map((s) => [en(s * (R - punta), punta / 2), en(s * R, 0), en(s * (R - punta), -punta / 2)])];
  });
}

/** ¿Son el mismo segmento, en cualquier sentido (a 1 mm)? */
function mismoLado(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const j = (p: Vec2, q: Vec2) => Math.hypot(p[0] - q[0], p[1] - q[1]) < MM1;
  return (j(a, c) && j(b, d)) || (j(a, d) && j(b, c));
}

/** ¿Está q en el borde de un polígono (a 1 mm)? */
function enBorde(q: Vec2, a: readonly Vec2[]): boolean {
  for (let i = 0, j = a.length - 1; i < a.length; j = i++) {
    const [u, v] = [a[j]!, a[i]!];
    const l2 = (v[0] - u[0]) ** 2 + (v[1] - u[1]) ** 2;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((q[0] - u[0]) * (v[0] - u[0]) + (q[1] - u[1]) * (v[1] - u[1])) / l2)) : 0;
    if (Math.hypot(q[0] - u[0] - t * (v[0] - u[0]), q[1] - u[1] - t * (v[1] - u[1])) < MM1) return true;
  }
  return false;
}

/** ¿Tiene el polígono sus lados paralelos o perpendiculares a n (a 0,05°)? */
function esRecto(a: readonly Vec2[], n: Vec2): boolean {
  return a.every((p, i) => {
    const q = a[(i + 1) % a.length]!;
    const [x, y] = [q[0] - p[0], q[1] - p[1]];
    const l = Math.hypot(x, y);
    if (l < 1e-9) return true;
    const [c, s] = [Math.abs(x * n[0] + y * n[1]) / l, Math.abs(x * n[1] - y * n[0]) / l];
    return Math.min(c, s) < 1e-3;
  });
}

/** El orden antihorario alrededor de un punto. */
const antihorario = (c: Vec2) => (a: Vec2, b: Vec2) => Math.atan2(a[1] - c[1], a[0] - c[0]) - Math.atan2(b[1] - c[1], b[0] - c[0]);

/** Las estaciones de los huecos de un muro en el piso que arranca en la planta o, si acaba en ella, en el de debajo. */
function huecosDeMuro(f: ModeloFisico, m: Muro, planta: string, encima: boolean): [number, number][] {
  const pl = new PlantaFisica(f, planta, { sinAbacos: true });
  const zb = pl.cotaDe(m.desde);
  const k = f.plantas.findIndex((p) => p.id === planta);
  const [z0, z1] = encima ? [pl.cota, pl.cotaDe(f.plantas[k - 1]?.id ?? "")] : [pl.cotaDebajo, pl.cota];
  if (zb === null || z0 === null || z1 === null) return [];
  return (m.huecos ?? []).filter((h) => zb + h.z1 > z0 + 1e-9 && zb + h.z0 < z1 - 1e-9).map((h) => [h.desde, h.hasta]);
}
