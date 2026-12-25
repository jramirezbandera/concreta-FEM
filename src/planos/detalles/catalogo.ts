/**
 * Fase PL, PL5 (`docs/fem3d/planos.md` §15): el banco de detalles constructivos. Cada uno, con su
 * familia y cuándo toca en una obra. Los que tocan salen solos en los planos, y el proyecto guarda sólo
 * los que el usuario quita o añade (`planos.detalles`). Puro: mira el modelo y el armado, sin calcular.
 */
import type { Losa, Muro, PanoUnidireccional, Pilar, Seccion, Viga } from "../../compilador/fisico.ts";
import { cantoDePano, materialDePano, seccionDePano } from "../../compilador/vigueta.ts";
import { pilaresEnLosa } from "../../compilador/abacos.ts";
import { esLigera } from "../../compilador/plantaEscalera.ts";
import { desnivelesVigasFisico } from "../../compilador/desniveles.ts";
import { distanciaASegmento, distanciaEntreSegmentos, puntoEnRegion, type Region } from "../../compilador/poligonos.ts";
import { ejeSeccion, medidasSeccion } from "../../compilador/puntoFijo.ts";
import type { Vec2 } from "../dibujo.ts";
import type { ProyectoPlanos } from "../juego.ts";
import { pilaresDePlanta } from "../replanteo.ts";
import * as acero from "./acero.ts";
import * as cim from "./cimentacion.ts";
import * as esc from "./escaleras.ts";
import * as forj from "./forjados.ts";
import type { DetalleDibujado } from "./lapiz.ts";
import * as mad from "./madera.ts";
import * as muros from "./muros.ts";
import * as pil from "./pilares.ts";
import * as pis from "./piscinas.ts";
import * as ref from "./reformas.ts";
import * as vig from "./vigas.ts";
import * as vgt from "./viguetas.ts";

export const FAMILIAS = ["Cimentación", "Muros", "Pilares", "Pilares de acero", "Forjado reticular", "Losa maciza", "Punzonamiento", "Forjado de viguetas", "Encuentros de forjados", "Vigas", "Escaleras", "Madera", "Piscinas", "Reformas"] as const;
export type FamiliaDetalle = (typeof FAMILIAS)[number];

export interface Detalle {
  id: string;
  familia: FamiliaDetalle;
  nombre: string;
  dibujar: (id: string, titulo: string) => DetalleDibujado;
}

const d = (familia: FamiliaDetalle, id: string, nombre: string, dibujar: Detalle["dibujar"]): Detalle => ({ id, familia, nombre, dibujar });

/** En el orden en que van en los planos. Un id no cambia nunca: está escrito en los proyectos. */
export const DETALLES: readonly Detalle[] = [
  d("Cimentación", "zapata-centradora", "Zapata de medianera con viga centradora", cim.centradora),
  d("Cimentación", "zapata-atado", "Zapata con vigas de atado", cim.zapataAtado),
  d("Cimentación", "micropilote-encepado", "Unión del micropilote con el encepado", cim.micropilote),
  d("Cimentación", "zapatas-nivel", "Zapatas a distinto nivel", cim.zapatasNivel),
  d("Cimentación", "losa-arriostramiento", "Zapata con losa de arriostramiento", cim.losaArriostrante),
  d("Cimentación", "foso-ascensor", "Foso de ascensor", cim.foso),
  d("Muros", "muro-cimiento", "Arranque del muro en su cimiento", muros.alzadoCimiento),
  d("Muros", "muro-esquina", "Esquina de muros, en planta", muros.esquina),
  d("Muros", "muro-te", "Encuentro de muros en te, en planta", muros.encuentroTe),
  d("Pilares", "pilar-arranque", "Arranque de pilar en la cimentación", pil.arranque),
  d("Pilares", "pilar-muro", "Arranque de pilar en un muro", pil.sobreMuro),
  d("Pilares", "pilar-embebido", "Pilar dentro de un muro, en planta", pil.embebido),
  d("Pilares", "pilar-interior", "Tramo intermedio: pilar interior", pil.tramoInterior),
  d("Pilares", "pilar-fachada", "Tramo intermedio: pilar de fachada", pil.tramoFachada),
  d("Pilares", "pilar-cambio", "Cambio de sección del pilar", pil.cambioSeccion),
  d("Pilares", "coronacion-interior", "Coronación: pilar interior", pil.coronacionInterior),
  d("Pilares", "coronacion-fachada", "Coronación: pilar de fachada", pil.coronacionFachada),
  d("Pilares", "pilar-cercos", "Cercos y su doblado", pil.cercosPilar),
  d("Pilares de acero", "acero-placa", "Placa de anclaje de pilar de acero", acero.placaAnclaje),
  d("Pilares de acero", "acero-muro", "Pilar de acero sobre un muro", acero.aceroMuro),
  d("Forjado reticular", "reticular-seccion", "Sección del forjado reticular", forj.reticularTipo),
  d("Forjado reticular", "reticular-nervio", "Armaduras en un nervio", forj.nervio),
  d("Forjado reticular", "reticular-borde", "Borde del forjado reticular", forj.reticularBorde),
  d("Forjado reticular", "abaco-central", "Ábaco central", forj.abacoCentral),
  d("Forjado reticular", "abaco-borde", "Ábaco de borde", forj.abacoBorde),
  d("Forjado reticular", "abaco-esquina", "Ábaco de esquina", forj.abacoEsquina),
  d("Forjado reticular", "reticular-cercos", "Cercos de los nervios a la salida del ábaco", forj.cercosNervio),
  d("Forjado reticular", "reticular-hueco", "Hueco en el forjado reticular", forj.huecoReticular),
  d("Losa maciza", "maciza-seccion", "Sección de la losa maciza", forj.macizaTipo),
  d("Losa maciza", "maciza-borde", "Borde de la losa maciza", forj.macizaBorde),
  d("Losa maciza", "maciza-hueco", "Huecos en la losa maciza", forj.huecoMaciza),
  d("Punzonamiento", "punz-cercos", "Cercos de punzonamiento", vgt.punzCercos),
  d("Punzonamiento", "punz-cruceta", "Cruceta en un pilar de acero", vgt.punzCruceta),
  d("Forjado de viguetas", "viguetas-seccion", "Sección del forjado de viguetas", vgt.viguetasTipo),
  d("Forjado de viguetas", "viguetas-plana", "Viguetas en una viga plana", vgt.viguetasPlana),
  d("Forjado de viguetas", "viguetas-canto", "Viguetas en una viga de canto", vgt.viguetasCanto),
  d("Forjado de viguetas", "viguetas-extremo", "Viguetas en un apoyo extremo", vgt.viguetasExtremo),
  d("Forjado de viguetas", "viguetas-borde", "Borde paralelo a las viguetas", vgt.viguetasBorde),
  d("Forjado de viguetas", "viguetas-brochal", "Hueco con brochales, en planta", vgt.viguetasBrochal),
  d("Forjado de viguetas", "viguetas-metalicas", "Forjado de viguetas metálicas", vgt.viguetasMetalicas),
  d("Forjado de viguetas", "chapa-apoyo", "Chapa colaborante: apoyo y borde", vgt.chapaApoyo),
  d("Encuentros de forjados", "salto-menor", "Salto de cota menor que el canto", forj.saltoMenor),
  d("Encuentros de forjados", "salto-mayor", "Salto de cota mayor que el canto", forj.saltoMayor),
  d("Encuentros de forjados", "reticular-maciza", "Paso de reticular a losa maciza", forj.reticularMaciza),
  d("Vigas", "viga-escalon-arriba", "Viga con escalón por arriba", vig.desnivelArriba),
  d("Vigas", "viga-escalon-abajo", "Viga con escalón por abajo", vig.desnivelAbajo),
  d("Vigas", "viga-canto", "Vigas de distinto canto en un pilar", vig.cambioCanto),
  d("Vigas", "viga-hueco", "Hueco en una viga", vig.huecoViga),
  d("Escaleras", "escalera-arranque", "Arranque de escalera", esc.escaleraArranque),
  d("Escaleras", "escalera-entrega", "Entrega de escalera en el forjado", esc.escaleraEntrega),
  d("Escaleras", "escalera-rellano", "Quiebros en el rellano", esc.escaleraRellano),
  d("Escaleras", "escalera-seccion", "Sección de la losa de escalera", esc.escaleraSeccion),
  d("Madera", "madera-muro", "Vigueta de madera en un muro", mad.maderaMuro),
  d("Madera", "madera-estribo", "Vigueta colgada de una viga de madera", mad.maderaEstribo),
  d("Madera", "madera-pie", "Pie de pilar de madera", mad.maderaPie),
  d("Madera", "madera-cumbrera", "Cumbrera de una cubierta de madera", mad.maderaCumbrera),
  d("Madera", "madera-alero", "Apoyo del par en el muro", mad.maderaAlero),
  d("Piscinas", "piscina-base", "Encuentro del muro con la solera del vaso", pis.piscinaBase),
  d("Piscinas", "piscina-coronacion", "Coronación del vaso", pis.piscinaCoronacion),
  d("Piscinas", "piscina-paso", "Paso de un tubo por el muro del vaso", pis.piscinaPaso),
  d("Reformas", "reforma-cargadero", "Hueco nuevo en un muro de carga", ref.reformaCargadero),
  d("Reformas", "reforma-anclaje", "Barras ancladas en hormigón existente", ref.reformaAnclaje),
  d("Reformas", "reforma-encamisado", "Refuerzo de pilar con camisa de hormigón", ref.reformaEncamisado),
  d("Reformas", "reforma-capa", "Capa de hormigón sobre viguetas de madera", ref.reformaCapa),
  d("Reformas", "reforma-recalce", "Recalce de un cimiento por bataches", ref.reformaRecalce),
];

export interface DetalleListado {
  id: string;
  familia: FamiliaDetalle;
  nombre: string;
  /** Por qué toca en esta obra; null, si sólo sale añadido a mano. */
  motivo: string | null;
  /** Va en los planos. */
  puesto: boolean;
}

/** Los detalles, con los que tocan y los que van en los planos. */
export function listaDetalles(p: ProyectoPlanos): DetalleListado[] {
  const m = motivosDetalles(p);
  const [q, a] = [new Set(p.planos?.detalles?.quitados ?? []), new Set(p.planos?.detalles?.anadidos ?? [])];
  return DETALLES.map(({ id, familia, nombre }) => {
    const motivo = m.get(id) ?? null;
    return { id, familia, nombre, motivo, puesto: motivo ? !q.has(id) : a.has(id) };
  });
}

/** Pone o quita un detalle: lo que queda escrito es sólo lo que se aparta de lo que toca. */
export function cambiarDetalle(de: { quitados?: string[]; anadidos?: string[] } | undefined, x: Pick<DetalleListado, "id" | "motivo">, poner: boolean): { quitados?: string[]; anadidos?: string[] } {
  const sin = (ids: string[] | undefined) => (ids ?? []).filter((i) => i !== x.id);
  const quitados = [...sin(de?.quitados), ...(x.motivo && !poner ? [x.id] : [])];
  const anadidos = [...sin(de?.anadidos), ...(!x.motivo && poner ? [x.id] : [])];
  return { ...(quitados.length ? { quitados } : {}), ...(anadidos.length ? { anadidos } : {}) };
}

// ─── Cuándo toca cada uno ───────────────────────────────────────────────────────────────────

const EPS = 0.05;
/** «P1, P2, P3 y 20 más». */
const lista = (ids: Iterable<string>): string => {
  const x = [...new Set(ids)];
  return x.length > 4 ? `${x.slice(0, 3).join(", ")} y ${x.length - 3} más` : x.length > 1 ? `${x.slice(0, -1).join(", ")} y ${x[x.length - 1]}` : (x[0] ?? "");
};
const region = (x: { contorno: readonly Vec2[]; huecos?: readonly (readonly Vec2[])[] }): Region => ({ contorno: x.contorno, huecos: x.huecos ?? [] });
const lados = (ps: readonly Vec2[], cerrado: boolean): [Vec2, Vec2][] => ps.slice(cerrado ? 0 : 1).map((q, i) => (cerrado ? [q, ps[(i + 1) % ps.length]!] : [ps[i]!, q]));

function motivosDetalles(p: ProyectoPlanos): Map<string, string> {
  const f = p.modelo;
  const r = new Map<string, string>();
  /** Lo que toca y por qué piezas. */
  const van = new Map<string, Set<string>>();
  const toca = (id: string, pieza: string) => van.set(id, (van.get(id) ?? new Set()).add(pieza));
  const nivel = new Map(f.plantas.map((x, i) => [x.id, i]));
  const k = (id: string) => nivel.get(id) ?? -1;
  const tipoDe = new Map(f.materiales.map((m) => [m.id, m.tipo]));
  const seccion = new Map(f.secciones.map((s) => [s.id, s]));
  const de = (s: Seccion | undefined) => (s ? tipoDe.get(s.material) : undefined);
  const deMuro = (f.muros ?? []).filter((m) => tipoDe.get(m.material) === "hormigon");
  /** El muro (de los `ms`) por cuyo ancho pasa un punto. */
  const enMuro = (q: Vec2, ms: readonly Muro[], mas = 0) => ms.find((m) => lados(m.puntos, false).some(([a, b]) => distanciaASegmento(q, a, b) < m.espesor / 2 + mas));

  // Los forjados que no son cimentación, por planta
  const forjados = new Map(f.plantas.map((x) => [x.id, [...(f.losas ?? []).filter((l) => l.planta === x.id && !l.cimentacion), ...(f.panos ?? []).filter((l) => l.planta === x.id)]] as const));
  /** Hacia cuántos lados seguidos le falta forjado a un pilar: 0, interior; 1, de borde; 2 o más, de esquina. */
  const abierto = (planta: string, q: Vec2, giro: number, s: Seccion | undefined): number => {
    const rs = (forjados.get(planta) ?? []).map(region);
    const m = medidasSeccion(s);
    const lejos = Math.max(m?.h ?? 0.3, m?.b ?? 0.3) / 2 + 0.4;
    const g = (giro * Math.PI) / 180;
    return [0, 1, 2, 3].filter((i) => {
      const a = g + (i * Math.PI) / 2;
      const [c, n] = [Math.cos(a), Math.sin(a)];
      // A un lado y a otro: el eje de un pilar de borde suele caer justo en el contorno
      return ![-0.1, 0.1].some((e) => rs.some((x) => puntoEnRegion([q[0] + lejos * c - e * n, q[1] + lejos * n + e * c], x)));
    }).length;
  };

  // ─── Pilares ───
  const porId = new Map((f.pilares ?? []).map((x) => [x.id, x]));
  for (const x of f.pilares ?? []) {
    const abajo = seccion.get(x.tramos?.find((t) => t.planta === f.plantas[k(x.desde) - 1]?.id)?.seccion ?? x.seccion);
    const clase = de(abajo);
    if (clase !== "hormigon" && clase !== "acero") continue;
    const eje = ejeSeccion(x, abajo);
    const bajo = enMuro(eje, deMuro.filter((m) => k(m.hasta) <= k(x.desde) && k(m.desde) > k(x.desde)));
    if (bajo) toca(clase === "acero" ? "acero-muro" : "pilar-muro", x.id);
    else if (x.base !== "ninguno") toca(clase === "acero" ? "acero-placa" : "pilar-arranque", x.id);
    if (clase !== "hormigon") continue;
    toca("pilar-cercos", x.id);
    const m = medidasSeccion(abajo);
    if (enMuro(eje, deMuro.filter((w) => k(w.hasta) < k(x.desde) && k(w.desde) > k(x.hasta)), Math.min(m?.h ?? 0.3, m?.b ?? 0.3) / 4)) toca("pilar-embebido", x.id);
  }
  for (const pl of f.plantas)
    for (const { p: x, debajo, encima } of pilaresDePlanta(f, pl.id)) {
      if (de(debajo) !== "hormigon" || !debajo) continue;
      const interior = (forjados.get(pl.id)?.length ?? 0) > 0 && abierto(pl.id, ejeSeccion(x, debajo), x.giro ?? 0, debajo) === 0;
      if (!encima) toca(interior ? "coronacion-interior" : "coronacion-fachada", x.id);
      else if (de(encima) === "hormigon") {
        toca(interior ? "pilar-interior" : "pilar-fachada", x.id);
        const [a, b] = [medidasSeccion(debajo), medidasSeccion(encima)];
        if (a && b && (Math.abs(a.h - b.h) > 1e-6 || Math.abs(a.b - b.b) > 1e-6)) toca("pilar-cambio", x.id);
      }
    }

  // ─── Muros ───
  for (const [i, m] of deMuro.entries()) {
    if (m.base !== "ninguno") toca("muro-cimiento", m.id);
    const ls = lados(m.puntos, false);
    const giroDe = ([a, b]: [Vec2, Vec2], [c, e]: [Vec2, Vec2]) => {
      const [u, v]: [Vec2, Vec2] = [[b[0] - a[0], b[1] - a[1]], [e[0] - c[0], e[1] - c[1]]];
      return Math.abs(u[0] * v[1] - u[1] * v[0]) / (Math.hypot(...u) * Math.hypot(...v) || 1);
    };
    const cierra = Math.hypot(m.puntos[0]![0] - m.puntos[m.puntos.length - 1]![0], m.puntos[0]![1] - m.puntos[m.puntos.length - 1]![1]) < EPS;
    // Desde 30° es una esquina, como en el despiece
    if (ls.some((l, j) => (j > 0 || cierra) && giroDe(ls[(j + ls.length - 1) % ls.length]!, l) > 0.5 - 1e-9)) toca("muro-esquina", m.id);
    for (const w of deMuro) {
      if (w === m || k(m.hasta) >= k(w.desde) || k(w.hasta) >= k(m.desde)) continue;
      for (const [q, suyo] of [[m.puntos[0]!, ls[0]!], [m.puntos[m.puntos.length - 1]!, ls[ls.length - 1]!]] as const) {
        const otro = lados(w.puntos, false).find(([a, b]) => distanciaASegmento(q, a, b) < w.espesor / 2 + EPS);
        if (!otro || giroDe(suyo, otro) < 0.5 - 1e-9) continue;
        const enPunta = [w.puntos[0]!, w.puntos[w.puntos.length - 1]!].some((y) => Math.hypot(y[0] - q[0], y[1] - q[1]) < Math.max(w.espesor, m.espesor) / 2 + EPS);
        if (!enPunta) toca("muro-te", m.id);
        else if (deMuro.indexOf(w) > i) toca("muro-esquina", m.id);
      }
    }
  }

  // ─── Cimentación ───
  const A = p.armado;
  for (const [id, z] of Object.entries(A?.zapatas ?? {})) if (z.linderos?.length && z.centradoras?.length) toca("zapata-centradora", id);
  for (const [id, v] of Object.entries(A?.vigasCimentacion ?? {})) if (A?.zapatas?.[v.de] || A?.zapatas?.[v.a]) toca("zapata-atado", id);
  for (const id of [...Object.keys(A?.encepados ?? {}), ...Object.keys(A?.encepadosCorridos ?? {})]) toca("micropilote-encepado", id);

  // ─── Forjados ───
  const esReticular = (l: { reticular?: Losa["reticular"] }) => !!l.reticular;
  for (const l of f.losas ?? []) {
    if (!l.reticular) {
      toca("maciza-seccion", l.id);
      if (l.cimentacion) continue;
      toca("maciza-borde", l.id);
      if (l.huecos?.length) toca("maciza-hueco", l.id);
      continue;
    }
    for (const id of ["reticular-seccion", "reticular-nervio", "reticular-borde"]) toca(id, l.id);
    if (l.huecos?.length) toca("reticular-hueco", l.id);
    if (A?.forjados?.[l.id]?.cercos?.some((c) => c.en !== "abacos")) toca("reticular-cercos", l.id);
    for (const { pilar, eje } of pilaresEnLosa(f, l)) {
      const x = porId.get(pilar) as Pilar;
      const n = abierto(l.planta, eje, x.giro ?? 0, seccion.get(x.seccion));
      toca(n === 0 ? "abaco-central" : n === 1 ? "abaco-borde" : "abaco-esquina", pilar);
    }
  }
  // Los forjados de una planta que se tocan: con distinta cota, o un reticular con una maciza
  const canto = (x: Losa | PanoUnidireccional) => ("espesor" in x ? x.espesor : (cantoDePano(f, x) ?? 0.3));
  for (const [, xs] of forjados)
    xs.forEach((a, i) =>
      xs.slice(i + 1).forEach((b) => {
        if (a.plano || b.plano) return;
        const salto = Math.abs((a.desnivel ?? 0) - (b.desnivel ?? 0));
        const paso = "espesor" in a && "espesor" in b && esReticular(a) !== esReticular(b);
        if (salto < 0.01 && !paso) return;
        // Con una viga por medio puede haber su ancho entre los dos
        if (!lados(a.contorno, true).some(([p0, p1]) => lados(b.contorno, true).some(([q0, q1]) => distanciaEntreSegmentos(p0, p1, q0, q1) < 0.4))) return;
        const par = `${a.id} con ${b.id}`;
        if (salto >= 0.01) toca(salto < Math.min(canto(a), canto(b)) - 0.05 ? "salto-menor" : "salto-mayor", par);
        else if (paso) toca("reticular-maciza", par);
      }),
    );

  // ─── Vigas que se siguen con otra cara de arriba o de abajo ───
  const alta = desnivelesVigasFisico(f);
  const vigas = (f.vigas ?? []).flatMap((v) => {
    const s = seccion.get(v.seccion);
    const h = medidasSeccion(s)?.h;
    return de(s) === "hormigon" && h ? [{ v, arriba: alta.get(v.id) ?? 0, abajo: (alta.get(v.id) ?? 0) - h }] : [];
  });
  const puntas = (v: Viga): [Vec2, Vec2][] => [[v.puntos[0]!, v.puntos[1]!], [v.puntos[v.puntos.length - 1]!, v.puntos[v.puntos.length - 2]!]];
  const porPunta = new Map<string, { x: (typeof vigas)[number]; q: Vec2; a: Vec2 }[]>();
  for (const x of vigas)
    for (const [q, a] of puntas(x.v)) {
      const c = `${x.v.planta} ${Math.round(q[0] / 0.1)} ${Math.round(q[1] / 0.1)}`;
      porPunta.set(c, [...(porPunta.get(c) ?? []), { x, q, a }]);
    }
  for (const xs of porPunta.values())
    xs.forEach((m, i) =>
      xs.slice(i + 1).forEach((n) => {
        const [u, w]: [Vec2, Vec2] = [[m.a[0] - m.q[0], m.a[1] - m.q[1]], [n.a[0] - n.q[0], n.a[1] - n.q[1]]];
        // Una enfrente de la otra, a menos de 10°
        if ((u[0] * w[0] + u[1] * w[1]) / (Math.hypot(...u) * Math.hypot(...w)) > -0.985) return;
        const par = `${m.x.v.id} con ${n.x.v.id}`;
        if (Math.abs(m.x.arriba - n.x.arriba) > 0.01) toca("viga-escalon-arriba", par);
        if (Math.abs(m.x.abajo - n.x.abajo) <= 0.01) return;
        const enPilar = pilaresDePlanta(f, m.x.v.planta).some(({ p: y, debajo }) => debajo && Math.hypot(ejeSeccion(y, debajo)[0] - m.q[0], ejeSeccion(y, debajo)[1] - m.q[1]) < 0.5);
        toca(enPilar && Math.abs(m.x.arriba - n.x.arriba) <= 0.01 ? "viga-canto" : "viga-escalon-abajo", par);
      }),
    );

  // ─── Forjados de viguetas ───
  const enPlanta = (planta: string, q: Vec2) => (forjados.get(planta) ?? []).some((x) => puntoEnRegion(q, region(x)));
  for (const x of f.panos ?? []) {
    const clase = materialDePano(f, x)?.tipo;
    const g = (x.direccion * Math.PI) / 180;
    const u: Vec2 = [Math.cos(g), Math.sin(g)];
    /** Las vigas en que apoyan sus viguetas, y si el forjado sigue al otro lado. */
    const apoyos = (f.vigas ?? []).filter((v) => v.planta === x.planta).flatMap((v) => {
      const l = lados(v.puntos, false).find(([a, b]) => {
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const m: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        return Math.abs(u[0] * (b[1] - a[1]) - u[1] * (b[0] - a[0])) / L > 0.5 && [-0.4, 0.4].some((s) => puntoEnRegion([m[0] + s * u[0], m[1] + s * u[1]], region(x)));
      });
      if (!l) return [];
      const m: Vec2 = [(l[0][0] + l[1][0]) / 2, (l[0][1] + l[1][1]) / 2];
      return [{ v, sigue: [-0.4, 0.4].every((s) => enPlanta(x.planta, [m[0] + s * u[0], m[1] + s * u[1]])) }];
    });
    if (x.chapa) toca("chapa-apoyo", x.id);
    else if (clase === "acero") toca("viguetas-metalicas", x.id);
    else if (clase === "hormigon") {
      // Una sección que no es una T es otra cosa (una placa)
      if (seccionDePano(f, x)?.forma !== "T") continue;
      for (const id of ["viguetas-seccion", "viguetas-extremo", "viguetas-borde"]) toca(id, x.id);
      if (x.huecos?.length) toca("viguetas-brochal", x.id);
      for (const { v, sigue } of apoyos) {
        const s = seccion.get(v.seccion);
        const h = medidasSeccion(s)?.h;
        if (sigue && h && de(s) === "hormigon") toca(h > (cantoDePano(f, x) ?? h) + 0.01 ? "viguetas-canto" : "viguetas-plana", v.id);
      }
    } else if (clase === "madera") {
      // Si apoyan encima de la viga, no cuelgan de ella
      const debajo = new Set<string>();
      desnivelesVigasFisico(f, 0.05, debajo);
      for (const { v } of apoyos) if (de(seccion.get(v.seccion)) === "madera" && !debajo.has(v.id)) toca("madera-estribo", x.id);
      const muro = (f.muros ?? []).find((m) => k(m.hasta) <= k(x.planta) && k(m.desde) > k(x.planta) && lados(m.puntos, false).some(([a, b]) => Math.abs(u[0] * (b[1] - a[1]) - u[1] * (b[0] - a[0])) > 0.5 * Math.hypot(b[0] - a[0], b[1] - a[1]) && lados(x.contorno, true).some(([c, e]) => distanciaEntreSegmentos(a, b, c, e) < m.espesor / 2 + EPS)));
      if (muro) toca("madera-muro", x.id);
    }
  }

  // ─── Punzonamiento ───
  for (const [id, por] of Object.entries(A?.punzonamiento ?? {})) if (Object.keys(por ?? {}).length) toca("punz-cercos", id);
  for (const [id, por] of Object.entries(A?.placas ?? {})) if (Object.values(por ?? {}).some((x) => x.cruceta !== undefined)) toca("punz-cruceta", id);

  // ─── Madera ───
  for (const x of f.pilares ?? []) if (x.base !== "ninguno" && de(seccion.get(x.tramos?.find((t) => t.planta === f.plantas[k(x.desde) - 1]?.id)?.seccion ?? x.seccion)) === "madera") toca("madera-pie", x.id);
  const cota = (e: { planta: string; dz?: number }) => f.plantas.slice(Math.max(0, k(e.planta)), -1).reduce((s, x) => s + (x.altura ?? 0), 0) + (e.dz ?? 0);
  // Los pares: las barras de madera inclinadas, de su punta de abajo a la de arriba
  const pares = (f.barras ?? []).flatMap((b) => {
    const [z0, z1] = [cota(b.inicio), cota(b.fin)];
    const L = Math.hypot(b.fin.x - b.inicio.x, b.fin.y - b.inicio.y);
    if (de(seccion.get(b.seccion)) !== "madera" || Math.abs(z1 - z0) < 0.05 || L < 0.5) return [];
    const [bajo, alto] = z0 < z1 ? [b.inicio, b.fin] : [b.fin, b.inicio];
    return [{ id: b.id, bajo, alto, z: Math.max(z0, z1), u: [(alto.x - bajo.x) / L, (alto.y - bajo.y) / L] as Vec2 }];
  });
  for (const [i, a] of pares.entries()) {
    if (pares.slice(i + 1).some((b) => Math.abs(a.z - b.z) < EPS && Math.hypot(a.alto.x - b.alto.x, a.alto.y - b.alto.y) < 0.3 && a.u[0] * b.u[0] + a.u[1] * b.u[1] < -0.9)) toca("madera-cumbrera", a.id);
    if (enMuro([a.bajo.x, a.bajo.y], (f.muros ?? []).filter((m) => m.hasta === a.bajo.planta), EPS)) toca("madera-alero", a.id);
  }

  // ─── Las escaleras ───
  for (const e of f.escaleras ?? []) {
    if (esLigera(e)) continue;
    for (const id of ["escalera-arranque", "escalera-seccion"]) toca(id, e.id);
    // Con la junta que la deja deslizar, la entrega no lleva barras que la crucen: es otro detalle
    if (!e.deslizante) toca("escalera-entrega", e.id);
    if (e.rellano) toca("escalera-rellano", e.id);
  }

  for (const [id, xs] of van) r.set(id, lista(xs));
  return r;
}
