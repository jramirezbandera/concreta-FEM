/**
 * Fase PL, PL8 (`docs/fem3d/planos.md` §22): la planta de una cubierta de barras. En el replanteo de su planta las
 * correas, los pares y las diagonales caían sobre las vigas de debajo; aquí van solas, con su ancho y en su sitio.
 *
 * - **Los faldones** son los del modelo y, si alguno no está dibujado, el que se ve en las barras (`proponerFaldones`).
 * - **Una pieza es de la cubierta** si va en el plano de un faldón (a menos de `SEPARACION_PLANO`) y por dentro de él:
 *   correas, pares, hilera, durmientes, limas y diagonales. Lo que queda por debajo (tirantes, nudillos, enanos,
 *   tornapuntas) sigue en el replanteo y en los alzados.
 * - **La que va por encima tapa** a la de debajo. Los pilares, debajo de todo, a trazos.
 *
 * Puro: mide el modelo, sin calcular.
 */
import { anchoViga, porId } from "../agente/render/modelo.ts";
import type { ModeloFisico, Seccion } from "../compilador/fisico.ts";
import { cotasPlantas } from "../compilador/cotas.ts";
import { geometriaFaldon, SEPARACION_PLANO, type GeometriaFaldon } from "../compilador/faldones.ts";
import { inclinacionFisico, puntosBarraInclinada } from "../compilador/inclinacion.ts";
import { distanciaABorde, puntoEnPoligono, puntoEnRegion } from "../compilador/poligonos.ts";
import { medidasSeccion } from "../compilador/puntoFijo.ts";
import { rotuloCota } from "../agente/render/ejes.ts";
import { proponerFaldones } from "../editor/faldones.ts";
import type { Vec3 } from "../motor/modelo.ts";
import { cajaDe, cajaPrimitivas, fueraDe, giroLegible, mPorMm, type CotaPlano, type Vec2 } from "./dibujo.ts";
import { bloque, type Sitio } from "./rotulos.ts";
import { dibujarPendiente, LETRA, replanteo, textoSeccion, type Replanteo } from "./replanteo.ts";

/** Una pieza más estrecha que esto en el papel va con una sola línea, mm. */
const LINEA_SOLA = 1.8;
/** Hasta dónde sube una pieza a nivel, m por m. */
const A_NIVEL = 0.01;

export interface FaldonCubierta {
  /** El del modelo o «F1», «F2»… */
  nombre: string;
  /** Está dibujado en el modelo. */
  id?: string;
  g: GeometriaFaldon;
}
export interface PiezaCubierta {
  id: string;
  viga: boolean;
  seccion: Seccion | undefined;
  /** Sus tramos rectos. */
  tramos: [Vec3, Vec3][];
  /** Su ancho en planta, m. */
  ancho: number;
  descansa: boolean;
}
export interface Cubierta {
  planta: string;
  faldones: FaldonCubierta[];
  piezas: PiezaCubierta[];
  avisos: string[];
}

const plana = (p: Vec3): Vec2 => [p[0], p[1]];
const largoPlanta = ([a, b]: readonly [Vec3, Vec3]) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const aNivel = (t: readonly [Vec3, Vec3]) => Math.abs(t[1][2] - t[0][2]) <= A_NIVEL * largoPlanta(t);

/** Las cubiertas de barras del modelo, por la planta en que se dibujan sus faldones, de abajo arriba. */
export function cubiertas(f: ModeloFisico): Cubierta[] {
  if (!(f.barras ?? []).length) return [];
  const de = new Map<string, Cubierta>();
  const cub = (planta: string) => {
    let c = de.get(planta);
    if (!c) de.set(planta, (c = { planta, faldones: [], piezas: [], avisos: [] }));
    return c;
  };
  for (const x of f.faldones ?? []) {
    const g = geometriaFaldon(f, x);
    if (g.ok) cub(x.planta).faldones.push({ nombre: x.nombre ?? x.id, id: x.id, g: g.valor });
    else cub(x.planta).avisos.push(`${g.problema.mensaje} No se dibuja.`);
  }
  const usados = new Set((f.faldones ?? []).map((x) => x.nombre ?? x.id));
  let n = 1;
  for (const x of proponerFaldones(f)) {
    const g = geometriaFaldon(f, { id: "propuesto", ...x.faldon });
    if (!g.ok) continue;
    while (usados.has(`F${n}`)) n++;
    cub(x.faldon.planta).faldones.push({ nombre: `F${n++}`, g: g.valor });
  }
  const cotas = cotasPlantas(f.plantas);
  const inc = inclinacionFisico(f);
  const secciones = new Map(f.secciones.map((s) => [s.id, s]));
  const todas: PiezaCubierta[] = [];
  for (const b of porId(f.barras ?? [])) {
    const AB = puntosBarraInclinada(f.plantas, b, inc);
    if (!AB || largoPlanta(AB) < 0.2) continue;
    const s = secciones.get(b.seccion);
    // Tumbada, enseña su canto
    const tumbada = Math.abs(Math.sin(((b.giro ?? 0) * Math.PI) / 180)) > 0.7;
    todas.push({ id: b.id, viga: false, seccion: s, tramos: [AB], ancho: tumbada ? (medidasSeccion(s)?.h ?? 0) : anchoViga(s), descansa: !!b.descansa });
  }
  for (const v of porId(f.vigas ?? [])) {
    const z = cotas[f.plantas.findIndex((p) => p.id === v.planta)];
    if (z === null || z === undefined) continue;
    const tramos = v.puntos.slice(1).map((q, i): [Vec3, Vec3] => [[v.puntos[i]![0], v.puntos[i]![1], z], [q[0], q[1], z]]).filter((t) => largoPlanta(t) > 0);
    todas.push({ id: v.id, viga: true, seccion: secciones.get(v.seccion), tramos, ancho: anchoViga(secciones.get(v.seccion)), descansa: false });
  }
  for (const c of de.values()) c.piezas = todas.filter((p) => c.faldones.some((x) => vaEn(p, x.g)));
  return [...de.values()].filter((c) => c.faldones.length && c.piezas.length).sort((a, b) => f.plantas.findIndex((p) => p.id === b.planta) - f.plantas.findIndex((p) => p.id === a.planta));
}

/** ¿Va la pieza por el plano de un faldón, y al menos 20 cm por dentro o por su borde? */
function vaEn(p: PiezaCubierta, g: GeometriaFaldon): boolean {
  if (g.faldon.apoya.includes(p.id)) return true;
  const [a, b, c] = g.plano;
  const lejos = (q: Vec3) => Math.abs(q[2] - (a * q[0] + b * q[1] + c)) / g.crece > SEPARACION_PLANO;
  return p.tramos.some(([A, B]) => {
    if (lejos(A) || lejos(B)) return false;
    const L = largoPlanta([A, B]);
    let dentro = 0;
    const N = 40;
    for (let i = 0; i < N; i++) {
      const w = (i + 0.5) / N;
      const q: Vec2 = [A[0] + w * (B[0] - A[0]), A[1] + w * (B[1] - A[1])];
      if (puntoEnPoligono(q, g.region.contorno) || distanciaABorde(q, g.region.contorno) < 0.1) dentro += L / N;
    }
    return dentro >= Math.min(0.2, 0.5 * L);
  });
}

export interface PlantaCubierta extends Replanteo {
  /** Por faldón, lo que se separan sus correas o, sin ellas, sus pares, por el plano del tablero, m. */
  separaciones: { faldon: FaldonCubierta; que: "correas" | "pares"; de: number; a: number }[];
}

/** El dibujo de una cubierta. */
export function dibujoCubierta(f: ModeloFisico, c: Cubierta, escala: number): PlantaCubierta {
  const separaciones: PlantaCubierta["separaciones"] = [];
  const k = mPorMm(escala);
  // De la planta quedan los ejes, los pilares y los muros: lo demás es de su replanteo
  const { losas: _l, panos: _p, ...resto } = f;
  const base: ModeloFisico = { ...resto, vigas: [], barras: [] };
  /** Más arriba tapa; a la misma altura, la que descansa en las otras y, luego, la que va a nivel. */
  const encimaDe = (p: PiezaCubierta, q: PiezaCubierta): boolean => {
    if (p.viga !== q.viga) return q.viga;
    if (p.descansa !== q.descansa) return p.descansa;
    const [np, nq] = [p, q].map((x) => aNivel(x.tramos[0]!));
    return np !== nq ? np! : p.id < q.id;
  };
  const r = replanteo(
    base,
    undefined,
    c.planta,
    escala,
    [],
    (fondo) => {
      const { col, linea, poner, marcar, textos } = fondo;
      for (const { g } of c.faldones) {
        for (const a of [g.region.contorno, ...g.region.huecos]) linea("forjados", a as Vec2[], true);
        for (const h of g.region.huecos) if (h.length === 4) for (const [i, j] of [[0, 2], [1, 3]] as const) linea("huecos", [h[i]! as Vec2, h[j]! as Vec2]);
      }
      const doble = (p: PiezaCubierta) => p.ancho / k >= LINEA_SOLA;
      const huella = ([A, B]: readonly [Vec3, Vec3], b: number): Vec2[] => {
        const L = largoPlanta([A, B]);
        const n: Vec2 = [(-(B[1] - A[1]) / L) * (b / 2), ((B[0] - A[0]) / L) * (b / 2)];
        return [[A[0] - n[0], A[1] - n[1]], [B[0] - n[0], B[1] - n[1]], [B[0] + n[0], B[1] + n[1]], [A[0] + n[0], A[1] + n[1]]];
      };
      const huellas = new Map(c.piezas.filter(doble).map((p) => [p, p.tramos.map((t) => huella(t, p.ancho))]));
      for (const p of c.piezas) {
        const tapan = [...huellas].filter(([q]) => q !== p && (!doble(p) || encimaDe(q, p))).flatMap(([, x]) => x);
        const suyos = huellas.get(p);
        const vista = (puntos: Vec2[], capa: "vigas" | "barras") => {
          const b = cajaDe(puntos);
          const cerca = tapan.filter((q) => ((x) => x[0] <= b[2] && x[2] >= b[0] && x[1] <= b[3] && x[3] >= b[1])(cajaDe(q)));
          for (const t of cerca.length ? fueraDe(puntos, false, cerca, (q) => cerca.some((x) => puntoEnPoligono(q, x))) : [puntos]) if (Math.hypot(t[t.length - 1]![0] - t[0]![0], t[t.length - 1]![1] - t[0]![1]) > 1e-3) linea(capa, t);
        };
        marcar({ tipo: "pieza", id: p.id }, () => {
          if (!suyos) for (const [A, B] of p.tramos) vista([plana(A), plana(B)], "barras");
          else for (const q of suyos) for (let i = 0; i < 4; i++) vista([q[i]!, q[(i + 1) % 4]!], p.viga ? "vigas" : "barras");
        });
      }

      // ─── Las separaciones: las correas a lo largo de la pendiente y, sin ellas, los pares a lo largo del alero ───
      const cotas: Omit<CotaPlano, "cifra">[] = [];
      for (const x of c.faldones) {
        const { g } = x;
        const p = Math.hypot(g.plano[0], g.plano[1]);
        const s: Vec2 = p > 1e-6 ? [g.plano[0] / p, g.plano[1] / p] : g.v;
        const h: Vec2 = [-s[1], s[0]];
        const suyas = c.piezas.filter((q) => vaEn(q, g));
        const en = (q: Vec2, e: Vec2) => q[0] * e[0] + q[1] * e[1];
        const paralelas = (e: Vec2) => suyas.filter((q) => doble(q) && q.tramos.every(([A, B]) => Math.abs(en([B[0] - A[0], B[1] - A[1]], e)) > 0.996 * largoPlanta([A, B])));
        const cadena = (qs: PiezaCubierta[], e: Vec2) => qs.map((q) => en(plana(q.tramos[0]![0]), e)).sort((a, b) => a - b).filter((t, i, a) => i === 0 || t - a[i - 1]! > 0.02);
        const deCorreas = cadena(paralelas(h), s);
        const que = deCorreas.length > 2 ? "correas" : "pares";
        const [ts, e, o] = que === "correas" ? [deCorreas, s, h] : [cadena(paralelas(s), h), h, s];
        if (ts.length < 2) continue;
        // (la del durmiente a la primera correa no cuenta: va por otra cosa)
        const suyos = que === "correas" ? cadena(paralelas(h).filter((q) => !q.viga), s) : ts;
        const saltos = suyos.slice(1).map((t, i) => (t - suyos[i]!) * (que === "correas" ? g.crece : 1));
        if (saltos.length) separaciones.push({ faldon: x, que, de: Math.min(...saltos), a: Math.max(...saltos) });
        const C = g.region.contorno as Vec2[];
        const [T, O] = [C.map((q) => en(q, e)), C.map((q) => en(q, o))];
        const [o0, o1] = [Math.min(...O), Math.max(...O)];
        // Con los bordes del faldón, si sobresalen
        const todos = [Math.min(...T), ...ts, Math.max(...T)].filter((t, i, a) => i === 0 || t - a[i - 1]! > 0.02);
        const punto = (t: number, w: number): Vec2 => [t * e[0] + w * o[0], t * e[1] + w * o[1]];
        const donde = [0.06, 0.12, 0.2, 0.9, 0.82].map((w) => o0 + w * (o1 - o0));
        // La línea que menos cosas cruza y que cae dentro del faldón
        const dentro = donde.filter((w) => todos.slice(1).every((t, i) => puntoEnRegion(punto((t + todos[i]!) / 2, w), g.region)));
        const w = dentro[0] ?? (o0 + o1) / 2;
        for (let i = 1; i < todos.length; i++) cotas.push({ tipo: "cota", capa: "cotas", a: punto(todos[i - 1]!, w), b: punto(todos[i]!, w), por: punto(todos[i - 1]!, w), texto: rotuloCota(todos[i]! - todos[i - 1]!), h: LETRA.cota, sinReferencias: true });
      }
      for (const x of cotas) {
        const { cota, sinSitio } = col.cota(x);
        textos.push(cota);
        if (sinSitio) fondo.avisos.push(`Una cota de ${x.texto} se pisa con otra: muévala en el DXF.`);
      }

      return () => {
        // ─── Los faldones: su nombre, hacia dónde suben y las alturas de arriba y de abajo ───
        const marcadas: { p: Vec2; z: number }[] = [];
        for (const { nombre, g } of c.faldones) {
          const [a, b, d] = g.plano;
          const p = Math.hypot(a, b);
          if (p > 1e-6) dibujarPendiente(fondo, { id: nombre, contorno: g.region.contorno as Vec2[], huecos: g.region.huecos as Vec2[][], sube: [a / p, b / p], pendiente: p, z: (q) => a * q[0] + b * q[1] + d }, marcadas);
          const caja = cajaDe(g.region.contorno as Vec2[]);
          const sitios: Sitio[] = [];
          const N = 15;
          for (let i = 1; i < N; i++)
            for (let j = 1; j < N; j++) {
              const q: Vec2 = [caja[0] + ((caja[2] - caja[0]) * i) / N, caja[1] + ((caja[3] - caja[1]) * j) / N];
              const ts = bloque(q, [{ texto: nombre, h: LETRA.forjado, negrita: true }], k, { h: "centro" });
              if (ts.every((t) => col.caja(t).every((v) => puntoEnRegion(v, g.region)))) sitios.push({ textos: ts, coste: 0.05 * (Math.abs(i - N / 2) + Math.abs(j - N / 2)) });
            }
          sitios.sort((x, y) => x.coste! - y.coste!);
          if (sitios.length) poner(sitios, `del faldón ${nombre}`);
        }
        // ─── El nombre de cada pieza, dentro de ella si cabe ───
        for (const p of c.piezas) {
          const t = [...p.tramos].sort((x, y) => largoPlanta(y) - largoPlanta(x))[0]!;
          const [A, B] = [plana(t[0]), plana(t[1])];
          const L = largoPlanta(t);
          const u: Vec2 = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
          const giro = giroLegible(u);
          const w = (giro * Math.PI) / 180;
          const h = LETRA.pieza;
          const ancho = doble(p) ? p.ancho : 0;
          const texto = `${p.id} ${textoSeccion(p.seccion)}`;
          const sitios = [0.5, 0.42, 0.58, 0.34, 0.66, 0.25, 0.75, 0.16, 0.84].flatMap((x, i) => {
            const q: Vec2 = [A[0] + x * (B[0] - A[0]), A[1] + x * (B[1] - A[1])];
            const uno = (d: number, coste: number): Sitio => ({ textos: [{ tipo: "texto", capa: "texto", p: [q[0] - Math.sin(w) * d, q[1] + Math.cos(w) * d], texto, h, giro, anclaH: "centro", anclaV: "medio" }], coste: coste + 0.12 * i });
            const fuera = ancho / 2 + (h / 2 + 0.9) * k;
            return [...(ancho / k > h + 0.5 ? [uno(0, 0)] : []), uno(fuera, 0.4), uno(-fuera, 0.5)];
          });
          marcar({ tipo: "pieza", id: p.id }, () => poner(sitios, `de ${p.id}`));
        }
      };
    },
    undefined,
    [],
    { contornos: c.faldones.map((x) => x.g.region.contorno as Vec2[]) },
  );
  // Los pilares y los muros quedan debajo: a trazos y sin su rayado
  const pilares = new Set((f.pilares ?? []).map((p) => p.id));
  const primitivas = r.dibujo.primitivas.flatMap((x) => (x.de?.tipo === "pieza" && pilares.has(x.de.id) ? (x.tipo === "rayado" ? [] : x.tipo === "linea" ? [{ ...x, capa: "pilaresDebajo" as const }] : [x]) : [x]));
  return { ...r, dibujo: { ...r.dibujo, id: `cubierta-${c.planta}`, primitivas, caja: cajaPrimitivas(primitivas, k) }, separaciones };
}
