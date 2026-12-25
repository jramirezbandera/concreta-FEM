/**
 * Fase PL, PL3 (`docs/fem3d/planos.md` §10): el armado de los forjados de una planta, sobre su fondo (el
 * replanteo sin sus cotas): los refuerzos de unas armaduras (una cara, en una dirección o en las dos) y
 * los cercos con el punzonamiento.
 *
 * Qué barras hay, de dónde a dónde van y sus patillas lo dice `despieceLosa`; aquí se colocan. En un
 * reticular, una barra en cada nervio que se arma; a una separación, una barra y la línea de lo que
 * cubre. La patilla se dibuja abatida: la de una superior, hacia abajo; la de una inferior, hacia arriba.
 */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import { ejeSeccion, type PlantaFisica } from "../agente/render/modelo.ts";
import type { ArmaduraForjado, DatosArmado } from "../comprobaciones/armado.ts";
import { PATILLA_MINIMA } from "../comprobaciones/despieceVigas.ts";
import { despieceLosa, type DespieceLosa, type EntornoLosa, type LineaRefuerzo, type RefuerzoDespiezado } from "../comprobaciones/despieceLosas.ts";
import { cercosDibujados, cotasRefuerzo, puntosCercos, puntosCercosMetro, referenciasRefuerzo, type CercosDibujados } from "../comprobaciones/dibujoArmado.ts";
import { contornoPunta, huellaPunta } from "../comprobaciones/dibujoPunta.ts";
import type { PunzonamientoComprobado } from "../comprobaciones/punzonamiento.ts";
import { nerviosLosa, reticulaLosa } from "../compilador/abacos.ts";
import type { Losa, ModeloFisico } from "../compilador/fisico.ts";
import { inclinacionFisico } from "../compilador/inclinacion.ts";
import { areaConSigno, puntoEnPoligono, puntoEnRegion, trozosSegmento, type Region } from "../compilador/poligonos.ts";
import { idElemento } from "../editor/armadoBarras.ts";
import { giroLegible, partesCota, type CotaPlano, type Dibujo, type OrigenPlano, type Vec2 } from "./dibujo.ts";
import { replanteo, type FondoPlanta } from "./replanteo.ts";
import { sePisan, type Sitio } from "./rotulos.ts";

/** Las alturas de los rótulos de una barra y de sus cifras, mm. */
const H = 1.8;
const RAD = Math.PI / 180;

export interface ArmadoDibujado {
  dibujo: Dibujo;
  avisos: string[];
  /** Los rótulos que no han encontrado sitio. */
  pisan: number;
}

// ─── El despiece de las losas de una planta ─────────────────────────────────────────────────

export interface LosaDespiezada {
  l: Losa;
  despiece: DespieceLosa;
}

const region = (l: Pick<Losa, "contorno" | "huecos">): Region => ({ contorno: l.contorno as Vec2[], huecos: (l.huecos ?? []) as Vec2[][] });

/** Lo que sujeta los bordes de los forjados de una planta: sus vigas y sus muros de hormigón y sus pilares. */
export function apoyosPlanta(f: ModeloFisico, planta: string): EntornoLosa["apoyos"][number][] {
  // Las huellas, las mismas que dibuja el replanteo
  let huellas: Pick<FondoPlanta, "vigas" | "muros" | "pilares"> | undefined;
  replanteo(f, undefined, planta, 50, [], (c) => void (huellas = c));
  const deHormigon = (id: string | undefined) => f.materiales.find((m) => m.id === id)?.tipo === "hormigon";
  const seccion = (id: string) => f.secciones.find((s) => s.id === id);
  const apoyos: EntornoLosa["apoyos"][number][] = [];
  for (const v of (f.vigas ?? []).filter((x) => x.planta === planta)) {
    const s = seccion(v.seccion);
    if (!s || !deHormigon(s.material) || !("h" in s) || typeof s.h !== "number") continue;
    for (const anillo of huellas?.vigas.get(v.id) ?? []) apoyos.push({ anillo, canto: s.h });
  }
  for (const m of f.muros ?? []) if (deHormigon(m.material)) for (const anillo of huellas?.muros.get(m.id) ?? []) apoyos.push({ anillo, canto: Infinity });
  for (const p of f.pilares ?? []) if (deHormigon(seccion(p.seccion)?.material)) for (const anillo of (huellas?.pilares.get(p.id) ?? []).slice(0, 1)) apoyos.push({ anillo, canto: Infinity });
  return apoyos;
}

/** Las losas armadas de una planta con las barras de sus refuerzos. */
export function losasDespiezadas(f: ModeloFisico, armado: ArmadoProyecto | undefined, planta: string, datos: DatosArmado | undefined): LosaDespiezada[] {
  const losas = (f.losas ?? []).filter((l) => l.planta === planta);
  if (!losas.some((l) => armado?.forjados?.[l.id])) return [];
  const apoyos = apoyosPlanta(f, planta);
  const inc = inclinacionFisico(f);
  return losas.flatMap((l): LosaDespiezada[] => {
    const a = armado?.forjados?.[l.id];
    const m = f.materiales.find((x) => x.id === l.material);
    if (!a || m?.tipo !== "hormigon") return [];
    const ret = l.reticular ? reticulaLosa(l) : null;
    const plano = inc.hay ? inc.plano(l.id) : undefined;
    const e1 = (l.eje1 ?? 0) * RAD;
    const metros = (x: number, y: number) => (plano ? Math.hypot(1, plano.gx * x + plano.gy * y) : 1);
    const entorno: EntornoLosa = {
      region: region(l),
      canto: l.espesor,
      fck: m.fck,
      ...(l.eje1 !== undefined ? { eje1: l.eje1 } : {}),
      ...(ret ? { nervios: { x: ret.x, y: ret.y } } : {}),
      vecinas: losas.filter((o) => o !== l && Math.abs((o.desnivel ?? 0) - (l.desnivel ?? 0)) < 0.02).map(region),
      apoyos,
      ...(plano ? { escala: { x: metros(Math.cos(e1), Math.sin(e1)), y: metros(-Math.sin(e1), Math.cos(e1)) } } : {}),
    };
    return [{ l, despiece: despieceLosa(a, entorno, datos) }];
  });
}

/** La patilla de obra de un diámetro, m: 10 Ø a 5 cm. */
export const patillaDeObra = (diametro: number) => Math.ceil((PATILLA_MINIMA * diametro) / 50 - 1e-9) * 0.05;

// ─── Piezas comunes ─────────────────────────────────────────────────────────────────────────

const cm = (x: number) => String(Math.round(x * 100 + 1e-6));
const mmACm = (x: number) => (x / 10).toFixed(1).replace(".", ",").replace(",0", "");
type Ejes = { d: Vec2; n: Vec2 };
const enPlanta = (x: Ejes, s: number, t: number): Vec2 => [s * x.d[0] + t * x.n[0], s * x.d[1] + t * x.n[1]];

/** Los sitios de un rótulo a lo largo de un trozo de recta (de s0 a s1, por t): encima, debajo y, más lejos, con una guía; `aire`, lo que se separa de más, mm. */
function sitiosBarra(c: FondoPlanta, x: Ejes, t: number, [s0, s1]: readonly [number, number], texto: string, base: number, aire = 0): Sitio[] {
  const giro = giroLegible(x.d);
  const arriba: Vec2 = [-Math.sin(giro * RAD), Math.cos(giro * RAD)];
  const r: Sitio[] = [];
  for (const [i, u] of [0.5, 0.35, 0.65, 0.2, 0.8].entries()) {
    const p = enPlanta(x, s0 + (s1 - s0) * u, t);
    const uno = (mm: number, coste: number, guia = false): Sitio => {
      const q: Vec2 = [p[0] + arriba[0] * mm * c.k, p[1] + arriba[1] * mm * c.k];
      const e = Math.sign(mm) * (Math.abs(mm) - H / 2 - 0.4);
      return {
        textos: [{ tipo: "texto", capa: "texto", p: q, texto, h: H, giro, anclaH: "centro", anclaV: "medio" }],
        coste: base + 0.15 * i + coste,
        ...(guia ? { guia: [p, [p[0] + arriba[0] * e * c.k, p[1] + arriba[1] * e * c.k]] } : {}),
      };
    };
    r.push(uno(aire + H / 2 + 0.6, 0), uno(-aire - H / 2 - 0.6, 0.4));
    for (const lejos of [4.5, 7, 10]) r.push(uno(lejos, 3 + lejos / 5, true), uno(-lejos, 3.2 + lejos / 5, true));
  }
  return r;
}

/** Lo que va en paralelo a algo: una barra, su cota o una línea de reparto. */
interface Paralela {
  d: Vec2;
  t: number;
  s: readonly [number, number];
}
/** ¿Va algo de `ps` en paralelo a menos de `mm` de esta recta, a su altura? */
const juntoA = (ps: readonly Paralela[], x: Ejes, t: number, [a, b]: readonly [number, number], dist: number): boolean =>
  ps.some((y) => {
    const c = y.d[0] * x.d[0] + y.d[1] * x.d[1];
    if (Math.abs(c) < 1 - 1e-9) return false;
    // La misma dirección, quizá en el otro sentido: su t y su s, en los de ésta
    const [t1, s0, s1] = [c * y.t, Math.min(c * y.s[0], c * y.s[1]), Math.max(c * y.s[0], c * y.s[1])];
    return Math.abs(t1 - t) < dist && s0 < b && s1 > a;
  });

/**
 * La cota de una barra: una línea propia a su lado, con sus referencias en las puntas y en los ejes que
 * cruza; si no cruza ninguno, en su prolongación hasta los más cercanos. Si no cabe sin pisar otro
 * texto o sin acercarse a otra barra, no se pone: parecería de ella, y el largo ya está en el rótulo.
 */
function cotasBarra(c: FondoPlanta, x: Ejes, t: number, s: readonly [number, number], refs: readonly number[], conPatilla: readonly [boolean, boolean], paralelas: Paralela[]): void {
  let ct = cotasRefuerzo(s, refs);
  // Sin ningún apoyo cerca, a los ejes del plano
  if (!ct.dentro.length && ct.fuera[0] === null && ct.fuera[1] === null) ct = cotasRefuerzo(s, referenciasRefuerzo({ d: x.d, n: x.n, t: [t - 0.1, t + 0.1] }, [], c.ejes));
  const cruza = ct.dentro.length > 0;
  const tramos = (cruza ? [[s[0], ct.dentro[0]!], [ct.dentro[ct.dentro.length - 1]!, s[1]]] : [ct.fuera[0] === null ? null : [ct.fuera[0], s[0]], ct.fuera[1] === null ? null : [s[1], ct.fuera[1]]]).filter((z, i): z is [number, number] => z !== null && !conPatilla[i as 0 | 1]);
  if (!tramos.length) return;
  const pilares = [...c.pilares.values()].flatMap((q) => q?.slice(0, 1) ?? []);
  // El lado en que un texto queda encima de su línea
  const giro = giroLegible(x.d);
  const lado = -Math.sin(giro * RAD) * x.n[0] + Math.cos(giro * RAD) * x.n[1] > 0 ? 1 : -1;
  const largo: [number, number] = [Math.min(...tramos.flat()), Math.max(...tramos.flat())];
  const ajenas = paralelas.filter((y) => !juntoA([y], x, t, s, 1e-6));
  let mejor: { coste: number; cotas: CotaPlano[]; t: number } | null = null;
  for (const [i, mm] of (cruza ? [-3.6, 1.6, -6.4, 4.6, 7.4] : [0, -3.6, 1.6, 4.6]).entries()) {
    const tc = t + lado * mm * c.k;
    // Ni más allá de otra barra ni pegada a ella
    if (mm !== 0 && juntoA(ajenas, x, (t + tc) / 2, largo, Math.abs(tc - t) / 2 + 1.2 * c.k)) continue;
    const cotas = tramos.map(([a, b]): CotaPlano => ({ tipo: "cota", capa: "cotas", a: enPlanta(x, a, t), b: enPlanta(x, b, t), por: enPlanta(x, a, tc), texto: cm(b - a), h: H, ...(mm === 0 ? { sinReferencias: true } : {}) }));
    const partes = cotas.map((q) => partesCota(q, c.k));
    const cajas = partes.map((q) => c.col.caja(q.texto));
    if (cajas.some((q) => c.col.pisa(q)) || (cajas.length === 2 && sePisan(cajas[0]!, cajas[1]!))) continue;
    const coste = 0.6 * i + cajas.reduce((v, q) => v + c.col.cruces(q), 0) + 3 * partes.reduce((v, q) => v + q.lineas.reduce((w, [a, b]) => w + c.col.tacha(a!, b!), 0), 0) + (pilares.some((h) => cruzaHuella(h, x, tc, largo, 0)) ? 1.5 : 0);
    if (!mejor || coste < mejor.coste) mejor = { coste, cotas, t: tc };
  }
  if (!mejor) return;
  for (const q of mejor.cotas) {
    const { texto, lineas } = partesCota(q, c.k);
    c.col.ocupar(c.col.caja(texto));
    for (const l of lineas) c.col.linea(l);
    c.puestos.push(c.col.caja(texto));
    c.textos.push(q);
  }
  paralelas.push({ d: x.d, t: mejor.t, s: largo });
}

/** ¿Pasa una recta (de `a` a `b`, por `t`) por una huella, o a menos de `aire` de ella? */
function cruzaHuella(h: readonly Vec2[], x: Ejes, t: number, [a, b]: readonly [number, number], aire: number): boolean {
  const [ss, ts] = [h.map((q) => q[0] * x.d[0] + q[1] * x.d[1]), h.map((q) => q[0] * x.n[0] + q[1] * x.n[1])];
  return t > Math.min(...ts) - aire && t < Math.max(...ts) + aire && a < Math.max(...ss) && b > Math.min(...ss);
}

function referencias(f: ModeloFisico, pl: PlantaFisica): { pilares: Vec2[]; lineas: Vec2[][] } {
  return {
    pilares: pl.pilares().map((p) => [p.p.x, p.p.y] as Vec2),
    lineas: [...pl.enPlanta(f.vigas).map((v) => v.puntos as Vec2[]), ...pl.muros().map((m) => m.m.puntos as Vec2[])],
  };
}

// ─── Los refuerzos ──────────────────────────────────────────────────────────────────────────

/** Con más tipos de barra que éstos en un refuerzo (un borde oblicuo), un solo rótulo con el menor y el mayor largo. */
const TIPOS = 6;

/**
 * Las barras iguales de un refuerzo, juntas: las de líneas seguidas que empiezan y acaban en el mismo
 * sitio. Las que un hueco parte en dos son dos tipos, uno a cada lado.
 */
function grupos(r: RefuerzoDespiezado): LineaRefuerzo[][] {
  const firma = (l: LineaRefuerzo) => l.tramos.map((z) => [...z.s, ...z.patillas].map((v) => Math.round(v * 100)).join(" ")).join("|");
  const g: LineaRefuerzo[][] = [];
  for (const l of r.lineas) {
    const u = g[g.length - 1];
    if (u && firma(u[0]!) === firma(l)) u.push(l);
    else g.push([l]);
  }
  const tipos = g.flatMap((ls) => ls[0]!.tramos.map((_, i) => ls.map((l): LineaRefuerzo => ({ t: l.t, tramos: [l.tramos[i]!] }))));
  return tipos.length > TIPOS ? [r.lineas] : tipos;
}

/** «3 nervios: 1Ø12 L=330», «6Ø12c/20 L=330»: lo que dice el rótulo de un grupo de barras. */
export function textoRefuerzo(r: RefuerzoDespiezado, g: readonly LineaRefuerzo[]): string {
  const tramos = g.flatMap((l) => l.tramos);
  const [a, b] = [Math.min(...tramos.map((z) => z.largo)), Math.max(...tramos.map((z) => z.largo))];
  const L = cm(a) === cm(b) ? `L=${cm(a)}` : `L=${cm(a)} a ${cm(b)}`;
  const n = r.barras.n !== undefined ? `${g.length > 1 ? `${g.length} nervios: ` : ""}${r.porLinea}Ø${r.diametro}` : `${tramos.length}Ø${r.diametro}${tramos.length > 1 ? `c/${mmACm(r.barras.separacion ?? 0)}` : ""}`;
  const piezas = Math.max(...tramos.map((z) => z.piezas?.length ?? 1));
  const rara = tramos.flatMap((z) => z.patillas).find((p) => p > 0 && Math.abs(p - patillaDeObra(r.diametro)) > 1e-6);
  return `${n} ${L}${rara !== undefined ? ` pat. ${cm(rara)}` : ""}${piezas > 1 ? ` en ${piezas} piezas, solape ${cm(r.solape!)}` : ""}`;
}

/** Unas barras que se dibujan: su despiece y lo que se dice de ellas. */
export interface BarrasPlano {
  r: RefuerzoDespiezado;
  de: OrigenPlano;
  /** Una línea en cada nervio que las lleva; si no, una barra tipo con el ancho en que se reparten. */
  todas: boolean;
  texto: (g: readonly LineaRefuerzo[]) => string;
  /** Los de un apoyo: su línea de reparto, mejor fuera de las vigas y los muros (en un apoyo extremo se perdería en él), y sus cotas, a lo que cruza la barra dibujada. */
  negativos?: true;
  /** De qué son, para el aviso de un rótulo sin sitio. */
  que: string;
}

/** Dibuja unas barras sobre la planta; lo que devuelve pone sus rótulos y sus cotas, y dice cuántos no han cabido. */
export function dibujarBarras(c: FondoPlanta, f: ModeloFisico, barras: readonly BarrasPlano[]): () => number {
    const { k } = c;
    let pisan = 0;
    const refs = referencias(f, c.pl);
    /** Lo ya dibujado en paralelo: una barra suelta no va encima de otra. */
    const puestas: Paralela[] = [];
    /** Los repartos, cuando ya están todas las barras: así se apartan de ellas. */
    const repartos: (() => void)[] = [];
    const rotulos: (() => void)[] = [];
    const huellas = [...c.vigas.values(), ...c.muros.values()].flat();
    const pilares = [...c.pilares.values()].flatMap((q) => q?.slice(0, 1) ?? []);
    const enApoyo = (q: Vec2) => huellas.some((h) => puntoEnPoligono(q, h));
    // Las de los nervios no se pueden mover: van antes
    for (const { r, de, todas: porNervio, texto, que, negativos } of [...barras.filter((y) => y.todas), ...barras.filter((y) => !y.todas)]) {
      const { x } = r;
      const giro = giroLegible(x.d);
      const arriba: Vec2 = [-Math.sin(giro * RAD), Math.cos(giro * RAD)];
      const sentido = x.cara === "superior" ? -1 : 1;
      const suyo = (dibujar: () => void) => () => c.marcar(de, dibujar);
      for (const g of grupos(r)) {
        /** La que lleva el rótulo y las cotas: la de en medio o, a una separación, la más libre cerca de ella. */
        const ordenadas = [...g].sort((a, b) => Math.abs(a.t - (g[0]!.t + g[g.length - 1]!.t) / 2) - Math.abs(b.t - (g[0]!.t + g[g.length - 1]!.t) / 2) || a.t - b.t);
        const libre = (q: LineaRefuerzo) => !q.tramos.some((z) => juntoA(puestas, x, q.t, z.s, 3 * k));
        // Mejor si no va por dentro de una viga o un muro ni por su borde: ahí no se ve
        const visible = (q: LineaRefuerzo) => q.tramos.every((z) => [0.25, 0.5, 0.75].filter((u) => [-1.5, 0, 1.5].some((mm) => enApoyo(enPlanta(x, z.s[0] + u * (z.s[1] - z.s[0]), q.t + mm * k)))).length < 2);
        // Y fuera de los pilares: en uno se juntan las dos direcciones, sus cotas y sus repartos
        const despejada = (q: LineaRefuerzo) => q.tramos.every((z) => !pilares.some((h) => cruzaHuella(h, x, q.t, z.s, 2 * k)));
        const guia = porNervio ? ordenadas[0]! : (ordenadas.find((q) => libre(q) && visible(q) && despejada(q)) ?? ordenadas.find((q) => libre(q) && visible(q)) ?? ordenadas.find(libre) ?? ordenadas[0]!);
        for (const q of porNervio ? g : [guia])
          for (const z of q.tramos) {
            puestas.push({ d: x.d, t: q.t, s: z.s });
            const corrida = (s: number, t = q.t) => enPlanta(x, s, t);
            const gancho = (s: number, p: number): Vec2[] => (p > 0 ? [[corrida(s)[0] + sentido * arriba[0] * p, corrida(s)[1] + sentido * arriba[1] * p]] : []);
            suyo(() => {
              if (!z.piezas) c.linea("armadura", [...gancho(z.s[0], z.patillas[0]), corrida(z.s[0]), corrida(z.s[1]), ...gancho(z.s[1], z.patillas[1])]);
              else
                // Las piezas, una a cada lado del eje: se ve lo que solapan
                z.piezas.forEach(([a, b], i) => {
                  const t = q.t + (i % 2 ? 0.5 : -0.5) * k;
                  c.linea("armadura", [...(i === 0 ? gancho(z.s[0], z.patillas[0]) : []), corrida(a, t), corrida(b, t), ...(i === z.piezas!.length - 1 ? gancho(z.s[1], z.patillas[1]) : [])]);
                });
            })();
          }
        // Lo que cubren: una línea de la primera a la última
        const largo = [...guia.tramos].sort((a, b) => b.s[1] - b.s[0] - (a.s[1] - a.s[0]))[0]!;
        const [t0, t1] = porNervio ? [g[0]!.t, g[g.length - 1]!.t] : g.length === r.lineas.length ? x.t : [g[0]!.t, g[g.length - 1]!.t];
        if (t1 - t0 > 1e-6)
          repartos.push(suyo(() => {
            const cruzada: Ejes = { d: x.n, n: x.d };
            // En los nervios, por el medio; con una sola barra dibujada, por una punta, lejos del pilar y de sus cotas
            const us = porNervio ? [0.5, 0.35, 0.65, 0.2, 0.8] : [0.9, 0.1, 0.8, 0.2, 0.5];
            const coste = (u: number, i: number) => {
              const s = largo.s[0] + u * (largo.s[1] - largo.s[0]);
              return 0.1 * i + (juntoA(puestas, cruzada, s, [t0, t1], 5 * k) ? 2 : 0) + (pilares.some((h) => cruzaHuella(h, cruzada, s, [t0, t1], k)) ? 1 : 0) + (negativos && [0.3, 0.5, 0.7].some((v) => enApoyo(enPlanta(x, s, t0 + v * (t1 - t0)))) ? 1.5 : 0);
            };
            const u = us.reduce((m, v, i) => (coste(v, i) < coste(m, us.indexOf(m)) - 1e-9 ? v : m), us[0]!);
            const sm = largo.s[0] + u * (largo.s[1] - largo.s[0]);
            c.linea("reparto", [enPlanta(x, sm, t0), enPlanta(x, sm, t1)], false, 0.5);
            puestas.push({ d: x.n, t: sm, s: [t0, t1] });
            if (porNervio) for (const q of g) c.textos.push({ tipo: "circulo", capa: "reparto", c: enPlanta(x, sm, q.t), r: 0.5 * k });
            else {
              for (const t of [t0, t1]) c.linea("reparto", [enPlanta(x, sm - 0.8 * k, t), enPlanta(x, sm + 0.8 * k, t)], false, 0.2);
              c.textos.push({ tipo: "circulo", capa: "reparto", c: enPlanta(x, sm, guia.t), r: 0.5 * k });
            }
          }));
        rotulos.push(suyo(() => {
          // El rótulo cabe en cualquiera de sus barras dibujadas; mejor, en la de en medio
          const sitios = (porNervio ? ordenadas : [guia]).slice(0, 5).flatMap((q, i) => q.tramos.flatMap((z) => sitiosBarra(c, x, q.t, z.s, texto(g), 0.3 * i)));
          const antes = c.avisos.length;
          c.poner(sitios, que);
          pisan += c.avisos.length - antes;
        }));
        rotulos.push(suyo(() => cotasBarra(c, x, guia.t, largo.s, referenciasRefuerzo({ d: x.d, n: x.n, t: negativos ? [guia.t - 0.05, guia.t + 0.05] : x.t }, refs.pilares, refs.lineas), [largo.patillas[0] > 0, largo.patillas[1] > 0], puestas)));
      }
    }
    repartos.forEach((x) => x());
    // Primero todos los rótulos y después las cotas, que pueden faltar
    return () => {
      [...rotulos.filter((_, i) => i % 2 === 0), ...rotulos.filter((_, i) => i % 2 === 1)].forEach((x) => x());
      return pisan;
    };
}

export function dibujoRefuerzos(f: ModeloFisico, planta: string, escala: number, losas: readonly LosaDespiezada[], armaduras: readonly ArmaduraForjado[]): ArmadoDibujado {
  let pisan = 0;
  const r = replanteo(f, undefined, planta, escala, [], (c) => {
    const rotular = dibujarBarras(
      c,
      f,
      losas.flatMap(({ l, despiece }) =>
        despiece.refuerzos
          .filter((x) => armaduras.includes(x.x.armadura) && x.lineas.length)
          .map((x): BarrasPlano => ({ r: x, de: { tipo: "elemento", id: idElemento(l.id, { lista: "refuerzos", indice: x.x.indice }) }, todas: x.barras.n !== undefined, texto: (g) => textoRefuerzo(x, g), que: `del refuerzo R${x.x.indice + 1} de ${l.id}` })),
      ),
    );
    return () => void (pisan = rotular());
  });
  const id = `armado-${planta}-${armaduras.join("-")}`;
  return { dibujo: { ...r.dibujo, id }, avisos: r.avisos, pisan };
}

// ─── Los cercos y el punzonamiento ──────────────────────────────────────────────────────────

/** «4 cØ6c/20 (2R) en 3 nervios» o «cØ8c/15, 4 ramas/m». */
function textoZona(z: CercosDibujados, diametro: number, nervios: number): string {
  const sep = mmACm(z.separacion * 1000);
  if (z.porMetro) return `cØ${diametro}c/${sep}, ${z.ramas} ramas/m`;
  const n = Math.max(1, Math.floor(z.largo / z.separacion + 0.5 + 1e-9));
  return `${n} cØ${diametro}c/${sep} (${z.ramas}R)${nervios > 1 ? ` en ${nervios} nervios` : ""}`;
}

/** El contorno a una distancia r de un polígono convexo, con las esquinas en arco. */
function separado(q: readonly Vec2[], r: number): Vec2[] {
  const a = areaConSigno(q as Vec2[]) < 0 ? [...q].reverse() : [...q];
  const n = a.length;
  const normal = (i: number) => {
    const [u, v] = [a[i % n]!, a[(i + 1) % n]!];
    return Math.atan2(-(v[0] - u[0]), v[1] - u[1]);
  };
  const P: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const [w0, w1] = [normal((i + n - 1) % n), normal(i)];
    const giro = (((w1 - w0) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const pasos = Math.max(1, Math.ceil(giro / (Math.PI / 12)));
    for (let j = 0; j <= pasos; j++) {
      const w = w0 + (giro * j) / pasos;
      P.push([a[i]![0] + r * Math.cos(w), a[i]![1] + r * Math.sin(w)]);
    }
  }
  return P;
}

export function dibujoCercos(f: ModeloFisico, armado: ArmadoProyecto | undefined, planta: string, escala: number, punzonamiento: readonly PunzonamientoComprobado[]): ArmadoDibujado {
  let pisan = 0;
  const r = replanteo(f, undefined, planta, escala, [], (c) => {
    const { k } = c;
    const refs = referencias(f, c.pl);
    const rotulos: (() => void)[] = [];
    const rotular = (sitios: Sitio[], que: string) => {
      const antes = c.avisos.length;
      c.poner(sitios, que);
      pisan += c.avisos.length - antes;
    };
    const losas = (f.losas ?? []).filter((l) => l.planta === planta);
    const cifras: (() => void)[] = [];
    const paralelas: Paralela[] = [];
    for (const l of losas) {
      const a = armado?.forjados?.[l.id];
      const zonas = cercosDibujados(l.eje1, a, !!l.reticular);
      if (!zonas.length) continue;
      const R = region(l);
      const nervios = nerviosLosa(l);
      const medio = (l.reticular?.nervio ?? 0.12) / 2;
      for (const z of zonas) {
        const diametro = a!.cercos![z.indice]!.cercos.diametro;
        const suyo = (dibujar: () => void) => () => c.marcar({ tipo: "elemento", id: idElemento(l.id, { lista: "cercos", indice: z.indice }) }, dibujar);
        const puntos = (z.porMetro ? puntosCercosMetro(z) : puntosCercos(z, nervios)).filter((q) => puntoEnRegion(q, R));
        if (!puntos.length) {
          c.avisos.push(`Los cercos C${z.indice + 1} de ${l.id} no caen en ningún nervio y no se dibujan.`);
          continue;
        }
        const ts = [...new Set(puntos.map((q) => Math.round((q[0] * z.n[0] + q[1] * z.n[1]) * 1e4) / 1e4))].sort((p, q) => p - q);
        suyo(() => {
          if (z.porMetro) {
            for (const q of puntos) c.textos.push({ tipo: "circulo", capa: "cercos", c: q, r: 0.35 * k });
            for (const s of [0, 1, 2, 3]) for (const [p, q] of trozosSegmento(z.zona[s]!, z.zona[(s + 1) % 4]!, [R.contorno, ...R.huecos], (v) => puntoEnRegion(v, R))) c.linea("simbolos", [p, q], false, 0.3);
          } else for (const q of puntos) c.linea("cercos", [[q[0] - medio * z.n[0], q[1] - medio * z.n[1]], [q[0] + medio * z.n[0], q[1] + medio * z.n[1]]], false, 0.3);
        })();
        const tm = (z.t[0] + z.t[1]) / 2;
        const orden = z.porMetro ? [tm] : [...ts].sort((p, q) => Math.abs(p - tm) - Math.abs(q - tm) || p - q);
        // Los nervios de la zona, unidos: se ve cuáles lleva
        if (!z.porMetro && ts.length > 1) suyo(() => c.linea("reparto", [enPlanta(z, (z.s[0] + z.s[1]) / 2, ts[0]!), enPlanta(z, (z.s[0] + z.s[1]) / 2, ts[ts.length - 1]!)], false, 0.3))();
        const lado = medio / k;
        rotulos.push(suyo(() =>
          rotular(
            orden.slice(0, 5).flatMap((t, i) => sitiosBarra(c, z, t, z.s, textoZona(z, diametro, ts.length), 0.3 * i, z.porMetro ? 0 : lado)),
            `de los cercos C${z.indice + 1} de ${l.id}`,
          ),
        ));
        if (!z.porMetro) cifras.push(suyo(() => cotasBarra(c, z, orden[0]!, z.s, referenciasRefuerzo({ d: z.d, n: z.n, t: z.t }, refs.pilares, refs.lineas), [false, false], paralelas)));
      }
    }
    // El punzonamiento: los perímetros de cercos de cada pilar, y cuáles son
    const regiones = losas.map(region);
    const anillos = regiones.flatMap((R) => [R.contorno, ...R.huecos]);
    const dentro = (q: Vec2) => regiones.some((R) => puntoEnRegion(q, R));
    for (const p of punzonamiento) {
      const huella = p.punta ? huellaPunta(p.punta) : c.pilares.get(p.pilar)?.[0];
      if (!p.armadura || !p.perimetros || !p.alcance || !huella) continue;
      const { diametro, ramas, separacion } = p.armadura;
      const suyo = (dibujar: () => void) => () => c.marcar({ tipo: "punzonamiento", pilar: p.pilar, planta }, dibujar);
      const primero = p.alcance - (p.perimetros - 1) * separacion;
      const caja = p.placa ? huellaPlaca(f, p.pilar, p.placa) : huella;
      suyo(() => {
        for (let i = 0; i < p.perimetros!; i++) {
          const r = (primero + i * separacion) / 1000;
          const q = p.punta ? contornoPunta(p.punta, r) : separado(caja, r);
          // (el de la punta de un muro, abierto hacia él)
          for (let j = 0; j < q.length - (p.punta ? 1 : 0); j++) for (const [a, b] of trozosSegmento(q[j]!, q[(j + 1) % q.length]!, anillos, dentro)) c.linea("cercos", [a, b], false, 0.3);
        }
      })();
      const texto = `${p.pilar}: ${p.perimetros} perímetros cØ${diametro}c/${mmACm(separacion)}, ${ramas} ramas por cara, el 1.º a ${mmACm(primero)}`;
      const [cx, cy] = [huella.reduce((s, q) => s + q[0], 0) / huella.length, huella.reduce((s, q) => s + q[1], 0) / huella.length];
      const R = p.alcance / 1000 + Math.max(...huella.map((q) => Math.hypot(q[0] - cx, q[1] - cy)));
      rotulos.push(suyo(() =>
        rotular(
          [2, 5, 9, 14].flatMap((mm, i) =>
            ([[0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const).map(([ix, iy], j): Sitio => {
              const e: Vec2 = [cx + ix * R * 0.7, cy + iy * R * (ix ? 0.7 : 1)];
              const q: Vec2 = [e[0] + ix * mm * k, e[1] + iy * mm * k];
              return { textos: [{ tipo: "texto", capa: "texto", p: q, texto, h: H, anclaH: ix === 0 ? "centro" : ix > 0 ? "izquierda" : "derecha", anclaV: iy > 0 ? "base" : "arriba" }], coste: 0.6 * i + 0.1 * j, ...(mm > 2 ? { guia: [e, q] } : {}) };
            }),
          ),
          `del punzonamiento de ${p.pilar}`,
        ),
      ));
    }
    return () => [...rotulos, ...cifras].forEach((x) => x());
  });
  return { dibujo: { ...r.dibujo, id: `cercos-${planta}` }, avisos: r.avisos, pisan };
}

/** El contorno de la placa de un pilar de acero (a, según su canto; mm), girada con él. */
function huellaPlaca(f: ModeloFisico, pilar: string, placa: { a: number; b: number }): Vec2[] {
  const p = (f.pilares ?? []).find((x) => x.id === pilar)!;
  const [x, y] = ejeSeccion(p, f.secciones.find((s) => s.id === p.seccion));
  const g = (p.giro ?? 0) * RAD;
  const [u, v] = [placa.a / 2000, placa.b / 2000];
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([i, j]): Vec2 => [x + i * u * Math.cos(g) - j * v * Math.sin(g), y + i * u * Math.sin(g) + j * v * Math.cos(g)]);
}
