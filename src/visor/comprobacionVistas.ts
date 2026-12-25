/**
 * VC3 (`docs/fem3d/coherencia-vistas.md`): la comprobación en el alzado y en el 3D, con los colores de
 * la planta (CO6-d): cada parte del color de su aprovechamiento (`claseAprovechamiento`).
 *
 * - Alzado (`vistaAlzadoComprobacion`): sobre el alzado del modelo en gris, lo que el plano ve de cada
 *   parte del tipo: un tramo de pilar, de su base a su cabeza, con el ancho que se ve de su huella;
 *   un vano de viga, con su canto, entre las caras de sus apoyos (cortado, si la viga cruza el plano);
 *   una losa, su corte; una unión del punzonamiento, la losa cortada a 2·d de las caras del pilar.
 *   Cada una, rotulada con su aprovechamiento.
 * - 3D (`clasesSolido`): la clase de cada triángulo del sólido de la sesión: el de un tramo de pilar
 *   (el pilar y la planta de su cabeza), el de un vano de viga (el vano más cercano a su centroide a lo
 *   largo de la viga) o el de una losa; lo demás, 0. La app lo pinta con los colores de la planta.
 *
 * MU5: un muro, del color de su aprovechamiento entero (en el alzado, lo que el plano ve de él; en el
 * 3D, todo él); una zapata corrida, como las aisladas (lo que el plano corta de ella).
 *
 * Los aprovechamientos son los de las fichas (`alDia`, lo mismo que la tabla y la planta). Puro: sin IO.
 */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import { LARGO_DIBUJADO } from "../editor/encepados.ts";
import { cantoSeccion, intervalosRecta, PROFUNDIDAD_ALZADO, SENO_PARALELO, vistaAlzado, type OpcionesAlzado, type PlanoAlzado } from "../agente/render/alzado.ts";
import { cajaDe, numeroFijo, type EntradaLeyenda, type Escena, type ExtremoRotulado, type Primitiva } from "../agente/render/escena.ts";
import { anchoViga, ejeSeccion, porId, type DatosVista } from "../agente/render/modelo.ts";
import { cotasPlantas } from "../compilador/cotas.ts";
import { desnivelesVigasFisico } from "../compilador/desniveles.ts";
import { inclinacionFisico, puntosBarraInclinada } from "../compilador/inclinacion.ts";
import type { Vec2 } from "../compilador/fisico.ts";
import { alzadoEscalera } from "../agente/render/escalera.ts";
import { idZapata } from "../editor/zapatas.ts";
import { ANCHO_PROVISIONAL, CANTO_PROVISIONAL, cortePlano } from "../editor/vigasCimentacion.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import { huellaPunta } from "../comprobaciones/dibujoPunta.ts";
import type { PuntaDibujada } from "../comprobaciones/punzonamiento.ts";
import { anchoPilarEnPlano } from "./alzadoResultados.ts";
import { alzadoArmadoMuro, armadoMuroDibujado, armadoMuros3D, leyendaArmadoMuros, notasArmadoMuros, sinUsarMuros, type TramoVisto } from "./armadoMuros.ts";
import type { Diagramas3D } from "./diagramas3d.ts";
import { alDia, claseAprovechamiento, COLOR_APROVECHAMIENTO, TEXTO_CLASE, type ClaseAprovechamiento, type FichaComprobacion, type TipoComprobacion } from "./comprobaciones.ts";
import type { Sesion } from "./sesion.ts";
import type { Solido } from "./solido.ts";

type Resultado<T> = { valido: true; valor: T } | { valido: false; diagnosticos: Diagnostico[] };

/** Las clases, en el orden de `clasesSolido` (1 la primera; 0, lo que no es del tipo) y de las leyendas. */
export const CLASES: readonly ClaseAprovechamiento[] = ["no-cumple", "alto", "cumple", "sin-armado", "no-aplica"];

const rect = (u0: number, u1: number, z0: number, z1: number): Vec2[] => [
  [u0, z0],
  [u1, z0],
  [u1, z1],
  [u0, z1],
];

const valor = (p: FichaComprobacion) => (p.aprovechamiento === null ? "—" : numeroFijo(p.aprovechamiento, 2));

const NOMBRE: Record<TipoComprobacion, string> = { pilares: "los tramos de pilar", vigas: "los vanos de las vigas", losas: "las losas", punzonamiento: "el punzonamiento junto a cada pilar", muros: "los muros", escaleras: "las escaleras", zapatas: "las zapatas", encepados: "los encepados" };

/** Lo que una ficha dice de sí misma en un extremo rotulado. */
const extremo = (p: FichaComprobacion, punto: Vec2): ExtremoRotulado => ({
  que: `aprovechamiento de ${p.clave}${p.manda ? ` (${p.manda.descripcion})` : ""}`,
  valor: p.aprovechamiento!,
  unidad: "",
  objeto: p.pieza,
  punto,
  ...(p.manda?.comb ? { comb: p.manda.comb } : {}),
});

/**
 * La leyenda de las clases usadas, como la de la planta.
 * @param prefijo — lo que va delante de cada texto («Perímetro crítico · …»); sin él, el texto de la clase.
 */
export function leyendaClases(usadas: ReadonlySet<ClaseAprovechamiento>, prefijo?: string): EntradaLeyenda[] {
  return CLASES.filter((x) => usadas.has(x)).map((x) => ({ relleno: COLOR_APROVECHAMIENTO[x], texto: prefijo ? `${prefijo} · ${TEXTO_CLASE[x].charAt(0).toLowerCase()}${TEXTO_CLASE[x].slice(1)}` : TEXTO_CLASE[x] }));
}

// ─── Alzado ─────────────────────────────────────────────────────────────────────────────────────

/** `barras`: también los cercos de borde y las horquillas de los muros. */
export function vistaAlzadoComprobacion(s: Sesion, plano: PlanoAlzado, tipo: TipoComprobacion, armado: ArmadoProyecto | undefined, d: DatosVista, o: Pick<OpcionesAlzado, "modo" | "analitico"> & { barras?: boolean } = {}): Resultado<Escena> {
  const { barras, ...resto } = o;
  const usadoMuros = sinUsarMuros();
  const r = alDia(s, tipo, armado);
  if (!r.valido) return r;
  const f = s.proyecto.modelo;
  const base = vistaAlzado(f, plano, d, { ...resto, atenuado: true });
  const prof = plano.profundidad ?? PROFUNDIDAD_ALZADO;
  const L = Math.hypot(plano.hasta[0] - plano.desde[0], plano.hasta[1] - plano.desde[1]);
  const dir: Vec2 = L > 0 ? [(plano.hasta[0] - plano.desde[0]) / L, (plano.hasta[1] - plano.desde[1]) / L] : [1, 0];
  const nor: Vec2 = [-dir[1], dir[0]];
  const uu = (q: readonly number[]) => (q[0]! - plano.desde[0]) * dir[0] + (q[1]! - plano.desde[1]) * dir[1];
  const ww = (q: readonly number[]) => (q[0]! - plano.desde[0]) * nor[0] + (q[1]! - plano.desde[1]) * nor[1];
  const plantas = f.plantas ?? [];
  const cotas = cotasPlantas(plantas);
  const indice = new Map(plantas.map((p, i) => [p.id, i]));
  const cotaDe = (id: string | undefined) => (id === undefined ? null : (cotas[indice.get(id) ?? -1] ?? null));
  const seccion = (id: string | undefined) => f.secciones?.find((x) => x.id === id);
  // Fase LI: cada pieza donde la dejan las losas inclinadas, como en el alzado del modelo
  const inc = inclinacionFisico(f);
  const pilares = new Map((f.pilares ?? []).map((p) => [p.id, p]));

  const P: Primitiva[] = [];
  const textos: Primitiva[] = [];
  const extremos: ExtremoRotulado[] = [];
  const nuevos: Vec2[] = [];
  const usadas = new Set<ClaseAprovechamiento>();
  const anotar = (p: FichaComprobacion, anillos: Vec2[][], donde: Vec2, rotulo: string) => {
    if (!anillos.length) return;
    const clase = claseAprovechamiento(p);
    usadas.add(clase);
    for (const a of anillos) {
      P.push({ tipo: "poligono", anillos: [a], estilo: "contorno", relleno: COLOR_APROVECHAMIENTO[clase], objeto: p.objeto ?? p.pieza });
      nuevos.push(...a);
    }
    textos.push({ tipo: "texto", p: donde, texto: rotulo, tamano: 11, ancla: "medio", dy: 4, fondo: true, prioridad: clase === "no-cumple" ? 60 : 50, objeto: p.pieza });
    if (p.aprovechamiento !== null) extremos.push(extremo(p, donde));
  };
  // El ancho que el plano ve de la huella de un pilar en un tramo (u), o null
  const anchoPilar = (id: string, cabeza: string) => anchoPilarEnPlano(f, plano, id, cabeza);
  // Las losas de una planta cortadas por el plano: [a, b] en u, cara superior y espesor
  // LI: una losa inclinada, con la cara de arriba en su plano en cada u (za, zb) y el canto en vertical e/cos θ
  const cortesLosas = (planta: string, id?: string) =>
    porId(f.losas ?? [])
      .filter((l) => l.planta === planta && (id === undefined || l.id === id))
      .flatMap((l) => {
        const z = cotaDe(l.planta);
        if (z === null) return [];
        const pl = inc.plano(l.id);
        const zen = (s: number) => inc.cotaLosa(l.id, plano.desde[0] + s * dir[0], plano.desde[1] + s * dir[1]) ?? z + (l.desnivel ?? 0);
        return intervalosRecta([l.contorno as Vec2[], ...((l.huecos ?? []) as Vec2[][])], plano.desde, dir).map(([a, b]) => ({ a, b, za: zen(a), zb: zen(b), e: pl ? l.espesor / pl.cos : l.espesor }));
      });
  /** El corte de una losa de u0 a u1 (dentro de [c.a, c.b]): un trapecio si está inclinada. */
  const trozoLosa = (c: { a: number; b: number; za: number; zb: number; e: number }, u0 = c.a, u1 = c.b): Vec2[] => {
    const zu = (s: number) => (c.b > c.a ? c.za + ((c.zb - c.za) * (s - c.a)) / (c.b - c.a) : c.za);
    const [z0, z1] = [zu(u0), zu(u1)];
    return [
      [u0, z0 - c.e],
      [u1, z1 - c.e],
      [u1, z1],
      [u0, z0],
    ];
  };

  const fichas = r.valor.fichas;
  if (tipo === "pilares") {
    for (const p of fichas) {
      const k = indice.get(p.planta ?? "");
      if (k === undefined) continue;
      const ancho = anchoPilar(p.pieza, p.planta!);
      const [z1p, z0p] = [cotas[k], cotas[k + 1]];
      if (!ancho || z1p === null || z0p === null || z0p === undefined || z1p === undefined) continue;
      // LI: la cabeza y la base, lo que sube el eje del tramo en su planta
      const pil = pilares.get(p.pieza);
      const eje = pil ? ejeSeccion(pil, seccion(pil.tramos?.find((t) => t.planta === p.planta)?.seccion ?? pil.seccion)) : null;
      const [z0, z1] = eje ? [z0p + inc.subida(k + 1, eje[0], eje[1]), z1p + inc.subida(k, eje[0], eje[1])] : [z0p, z1p];
      anotar(p, [rect(ancho[0], ancho[1], z0, z1)], [(ancho[0] + ancho[1]) / 2, (z0 + z1) / 2], `${p.pieza} ${valor(p)}`);
    }
  } else if (tipo === "vigas") {
    const desnivel = desnivelesVigasFisico(f);
    const vigas = new Map((f.vigas ?? []).map((v) => [v.id, v]));
    for (const p of fichas) {
      const v = vigas.get(p.pieza);
      const zp = cotaDe(v?.planta);
      if (!v || !p.tramo || zp === null) continue;
      const z = zp + (desnivel.get(v.id) ?? 0);
      const sc = seccion(v.seccion);
      const h = cantoSeccion(sc) || 0.3;
      const b = anchoViga(sc);
      const anillos: Vec2[][] = [];
      let s = 0;
      for (let i = 1; i < v.puntos.length; i++) {
        const [pa, pb] = [v.puntos[i - 1]!, v.puntos[i]!];
        const l = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
        if (l === 0) continue;
        const [s0, s1] = [Math.max(p.tramo[0], s), Math.min(p.tramo[1], s + l)];
        const en = (t: number): Vec2 => [pa[0] + ((pb[0] - pa[0]) * (t - s)) / l, pa[1] + ((pb[1] - pa[1]) * (t - s)) / l];
        const seno = Math.abs(((pb[0] - pa[0]) / l) * nor[0] + ((pb[1] - pa[1]) / l) * nor[1]);
        const [wa, wb] = [ww(pa), ww(pb)];
        if (seno < SENO_PARALELO) {
          if (s1 > s0 && Math.abs(wa) <= prof + b / 2 && Math.abs(wb) <= prof + b / 2) {
            // LI: la cara de arriba sigue a la losa inclinada, quebrada en la cumbrera
            const arriba = inc.partirViga(v, en(s0), en(s1)).map((x): Vec2 => [uu(x.p), z + x.dz]);
            if (arriba.some((q) => q[1] !== z)) {
              anillos.push([...arriba, ...[...arriba].reverse().map((q): Vec2 => [q[0], q[1] - h])]);
            } else {
              const [ua, ub] = [uu(en(s0)), uu(en(s1))];
              anillos.push(rect(Math.min(ua, ub), Math.max(ua, ub), z - h, z));
            }
          }
        } else if (wa > 0 !== wb > 0 || wa === 0 || wb === 0) {
          // Cruza el plano: su sección, si el cruce cae en el vano
          const t = wa / (wa - wb || 1);
          const sc0 = s + t * l;
          if (sc0 >= p.tramo[0] && sc0 <= p.tramo[1]) {
            const uc = uu(en(sc0));
            const e = (b || 0.05) / 2 / seno;
            const pc = en(sc0);
            const zt = z + inc.subidaViga(v, pc[0], pc[1]);
            anillos.push(rect(uc - e, uc + e, zt - h, zt));
          }
        }
        s += l;
      }
      // El rótulo, en el centro del trozo más largo (con LI, a su altura media)
      const largo = (a: Vec2[]) => Math.max(...a.map((q) => q[0])) - Math.min(...a.map((q) => q[0]));
      const mayor = anillos.reduce<Vec2[] | null>((m, a) => (!m || largo(a) > largo(m) ? a : m), null);
      if (mayor) {
        const us = mayor.map((q) => q[0]);
        const zs = mayor.map((q) => q[1]);
        anotar(p, anillos, [(Math.min(...us) + Math.max(...us)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2], valor(p));
      }
    }
    // Las barras que van por el plano, con su canto; las que lo cruzan, no (serían un punto)
    const barras = new Map((f.barras ?? []).map((b) => [b.id, b]));
    for (const p of fichas) {
      const b = barras.get(p.pieza);
      const AB = b && puntosBarraInclinada(plantas, b, inc);
      if (!b || !AB || Math.abs(ww(AB[0])) > prof || Math.abs(ww(AB[1])) > prof) continue;
      const [A, B]: [Vec2, Vec2] = [[uu(AB[0]), AB[0][2]], [uu(AB[1]), AB[1][2]]];
      const l = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (l < 1e-6) continue;
      const m = Math.max(cantoSeccion(seccion(b.seccion)) || 0, 0.05) / 2;
      const [nx, nz] = [(-(B[1] - A[1]) / l) * m, ((B[0] - A[0]) / l) * m];
      anotar(p, [[[A[0] + nx, A[1] + nz], [B[0] + nx, B[1] + nz], [B[0] - nx, B[1] - nz], [A[0] - nx, A[1] - nz]]], [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], `${p.pieza} ${valor(p)}`);
    }
  } else if (tipo === "losas") {
    for (const p of fichas) {
      const l = f.losas?.find((x) => x.id === p.pieza);
      if (!l) continue;
      const cs = cortesLosas(l.planta, l.id);
      const mayor = cs.reduce<(typeof cs)[number] | null>((m, c) => (!m || c.b - c.a > m.b - m.a ? c : m), null);
      if (mayor) anotar(p, cs.map((c) => trozoLosa(c)), [(mayor.a + mayor.b) / 2, (mayor.za + mayor.zb) / 2 - mayor.e / 2], `${p.pieza} ${valor(p)}`);
    }
  } else if (tipo === "escaleras") {
    for (const p of fichas) {
      const e = f.escaleras?.find((x) => x.id === p.pieza);
      const ps = e ? alzadoEscalera(f, e, uu, ww, prof).flatMap((x) => (x.tipo === "poligono" ? x.anillos : [])) : [];
      if (!ps.length) continue;
      const c = cajaDe(ps.flat());
      anotar(p, ps, [(c[0] + c[2]) / 2, (c[1] + c[3]) / 2], `${p.pieza} ${valor(p)}`);
    }
  } else if (tipo === "muros") {
    // MU5: cada muro del plano, de su base a su cabeza: paralelo, el paño con sus huecos; si lo cruza, su sección
    const muros = new Map((f.muros ?? []).map((m) => [m.id, m]));
    for (const p of fichas) {
      const m = muros.get(p.pieza);
      const [zb, zc] = [cotaDe(m?.desde), cotaDe(m?.hasta)];
      const kc = m ? indice.get(m.hasta) : undefined;
      if (!m || zb === null || zc === null || zc <= zb || kc === undefined) continue;
      const trozos: Vec2[][][] = [];
      const vistos: TramoVisto[] = [];
      let s0 = 0;
      for (let i = 1; i < m.puntos.length; i++) {
        const [a, b] = [m.puntos[i - 1]!, m.puntos[i]!];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (l === 0) continue;
        const seno = Math.abs(((b[0] - a[0]) / l) * nor[0] + ((b[1] - a[1]) / l) * nor[1]);
        const [ua, ub, wa, wb] = [uu(a), uu(b), ww(a), ww(b)];
        if (seno < SENO_PARALELO) {
          if (Math.abs(wa) <= prof + m.espesor / 2 && Math.abs(wb) <= prof + m.espesor / 2) {
            const huecos: Vec2[][] = [];
            for (const h of m.huecos ?? []) {
              const [d0, d1] = [Math.max(h.desde, s0), Math.min(h.hasta, s0 + l)];
              if (d1 <= d0) continue;
              const [h0, h1] = [ua + ((ub - ua) * (d0 - s0)) / l, ua + ((ub - ua) * (d1 - s0)) / l];
              huecos.push(rect(Math.min(h0, h1), Math.max(h0, h1), zb + h.z0, zb + h.z1));
            }
            // LI: la cabeza, lo que sube la losa en cada extremo del tramo
            const [za, zz] = [zc + inc.subida(kc, a[0], a[1]), zc + inc.subida(kc, b[0], b[1])];
            trozos.push([[[ua, zb], [ub, zb], [ub, zz], [ua, za]], ...huecos]);
            const desde = s0;
            vistos.push({ s0, s1: s0 + l, u: (s) => ua + ((ub - ua) * (s - desde)) / l });
          }
        } else if (wa > 0 !== wb > 0 || wa === 0 || wb === 0) {
          const t = wa / (wa - wb || 1);
          const uc = ua + t * (ub - ua);
          const e = m.espesor / 2 / seno;
          trozos.push([rect(uc - e, uc + e, zb, zc + inc.subida(kc, a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])))]);
          vistos.push({ s: s0 + t * l, u0: uc - e, u1: uc + e });
        }
        s0 += l;
      }
      if (!trozos.length) continue;
      const clase = claseAprovechamiento(p);
      usadas.add(clase);
      for (const anillos of trozos) {
        P.push({ tipo: "poligono", anillos, estilo: "contorno", relleno: COLOR_APROVECHAMIENTO[clase], objeto: p.pieza });
        nuevos.push(...anillos[0]!);
      }
      const arm = barras ? armadoMuroDibujado(f, p) : null;
      if (arm) for (const v of vistos) P.push(...alzadoArmadoMuro(arm, v, zb, usadoMuros));
      const ancho = (a: Vec2[][]) => Math.max(...a[0]!.map((q) => q[0])) - Math.min(...a[0]!.map((q) => q[0]));
      const mayor = trozos.reduce((x, y) => (ancho(y) > ancho(x) ? y : x));
      const us = mayor[0]!.map((q) => q[0]);
      const donde: Vec2 = [(Math.min(...us) + Math.max(...us)) / 2, (zb + zc) / 2];
      textos.push({ tipo: "texto", p: donde, texto: `${p.pieza} ${valor(p)}`, tamano: 11, ancla: "medio", dy: 4, fondo: true, prioridad: clase === "no-cumple" ? 60 : 50, objeto: p.pieza });
      if (p.aprovechamiento !== null) extremos.push(extremo(p, donde));
    }
  } else if (tipo === "zapatas" || tipo === "encepados") {
    // CO5: la zapata debajo de la base de su pilar (la cota de su planta es su cara superior), cortada por el plano
    for (const p of fichas) {
      const g = p.geometria.tipo === "zapatas" ? p.geometria : undefined;
      const h = p.armado.tipo === "zapatas" ? p.armado.armado?.h : undefined;
      const z = cotaDe(p.planta);
      if (!g?.contorno || h === undefined || z === null) continue;
      const ws = g.contorno.map(ww);
      if (Math.min(...ws) > prof || Math.max(...ws) < -prof) continue;
      const us = g.contorno.map(uu);
      const [a, b] = [Math.min(...us), Math.max(...us)];
      anotar(p, [rect(a, b, z - h, z)], [(a + b) / 2, z - h / 2], `${p.pieza} ${valor(p)}`);
    }
    // EP3: el encepado, con los primeros metros de sus micropilotes
    for (const p of fichas) {
      const g = p.geometria.tipo === "encepado" ? p.geometria : undefined;
      const h = p.armado.tipo === "encepado" ? p.armado.armado?.h : undefined;
      const z = cotaDe(p.planta);
      if (!g?.contorno || h === undefined || z === null) continue;
      const ws = g.contorno.map(ww);
      if (Math.min(...ws) > prof || Math.max(...ws) < -prof) continue;
      const us = g.contorno.map(uu);
      const [a, b] = [Math.min(...us), Math.max(...us)];
      const largo = Math.min(LARGO_DIBUJADO, g.micropilote?.longitud ?? LARGO_DIBUJADO);
      for (const m of g.micropilotes ?? []) P.push({ tipo: "poligono", anillos: [rect(uu(m.punto) - g.perforacion / 2000, uu(m.punto) + g.perforacion / 2000, z - h - largo, z - h)], estilo: "micropilote", objeto: p.objeto ?? p.pieza });
      anotar(p, [rect(a, b, z - h, z)], [(a + b) / 2, z - h / 2], `${p.pieza} ${valor(p)}`);
    }
    // EP4: los corridos: lo que el plano corta de cada uno, o su proyección si está cerca sin cortarlo
    for (const p of fichas) {
      const g = p.geometria.tipo === "encepadoCorrido" ? p.geometria : undefined;
      const h = p.armado.tipo === "encepadoCorrido" ? p.armado.armado?.h : undefined;
      const z = cotaDe(p.planta);
      if (!g?.anillos.length || h === undefined || z === null) continue;
      const todos = g.anillos.flat();
      const ws = todos.map(ww);
      if (Math.min(...ws) > prof || Math.max(...ws) < -prof) continue;
      const us = todos.map(uu);
      const cortes = Math.min(...ws) < 0 && Math.max(...ws) > 0 ? intervalosRecta(g.anillos, plano.desde, dir) : [];
      const trozos = cortes.length ? cortes : [[Math.min(...us), Math.max(...us)] as [number, number]];
      const largo = Math.min(LARGO_DIBUJADO, g.micropilote?.longitud ?? LARGO_DIBUJADO);
      const vistos = new Set<number>();
      for (const m of g.micropilotes ?? []) {
        const a = Math.round(uu(m.punto) * 1000) / 1000;
        if (vistos.has(a) || Math.abs(ww(m.punto)) > Math.max(prof, 1) || !trozos.some(([x, y]) => a >= x - 1e-6 && a <= y + 1e-6)) continue;
        vistos.add(a);
        P.push({ tipo: "poligono", anillos: [rect(a - g.perforacion / 2000, a + g.perforacion / 2000, z - h - largo, z - h)], estilo: "micropilote", objeto: p.objeto ?? p.pieza });
      }
      const mayor = trozos.reduce((m, x) => (x[1] - x[0] > m[1] - m[0] ? x : m));
      anotar(p, trozos.map(([a, b]) => rect(a, b, z - h, z)), [(mayor[0] + mayor[1]) / 2, z - h / 2], `${p.pieza} ${valor(p)}`);
    }
    // ZC: las combinadas, igual (con su canto)
    for (const p of fichas) {
      const g = p.geometria.tipo === "zapataCombinada" ? p.geometria : undefined;
      const h = p.armado.tipo === "zapataCombinada" ? p.armado.armado?.h : undefined;
      const z = cotaDe(p.planta);
      if (!g?.contorno || h === undefined || z === null) continue;
      const ws = g.contorno.map(ww);
      if (Math.min(...ws) > prof || Math.max(...ws) < -prof) continue;
      const us = g.contorno.map(uu);
      const [a, b] = [Math.min(...us), Math.max(...us)];
      anotar(p, [rect(a, b, z - h, z)], [(a + b) / 2, z - h / 2], `${p.pieza} ${valor(p)}`);
    }
    // MU5: las zapatas corridas, bajo la base de su muro: lo que el plano corta de la zapata, de una pieza
    // (`plantaCorrida`: unida en los quiebros del muro), o su proyección si está cerca del plano sin cortarlo
    for (const p of fichas) {
      const g = p.geometria.tipo === "zapataCorrida" ? p.geometria : undefined;
      const h = p.armado.tipo === "zapataCorrida" ? p.armado.armado?.h : undefined;
      const z = cotaDe(p.planta);
      if (!g || h === undefined || z === null || !g.planta.anillos.length) continue;
      const anillos: Vec2[][] = [];
      const todos = g.planta.anillos.flat();
      const ws = todos.map(ww);
      if (Math.min(...ws) > prof || Math.max(...ws) < -prof) continue;
      const us = todos.map(uu);
      const cortes = Math.min(...ws) < 0 && Math.max(...ws) > 0 ? intervalosRecta(g.planta.anillos, plano.desde, dir) : [];
      for (const [a, b] of cortes.length ? cortes : [[Math.min(...us), Math.max(...us)] as [number, number]]) anillos.push(rect(a, b, z - h, z));
      const mayor = anillos.reduce<Vec2[] | null>((m, x) => (!m || x[1]![0] - x[0]![0] > m[1]![0] - m[0]![0] ? x : m), null);
      if (mayor) anotar(p, anillos, [(mayor[0]![0] + mayor[1]![0]) / 2, z - h / 2], `${p.pieza} ${valor(p)}`);
    }
    // CO5-j: las vigas de cimentación, entre las caras de las zapatas: las del plano, a lo largo; las que lo cruzan, en sección
    for (const p of fichas) {
      const g = p.geometria.tipo === "vigasCimentacion" ? p.geometria : undefined;
      const z = cotaDe(p.planta);
      if (!g || z === null) continue;
      const [p0, p1] = g.eje;
      const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      const [s0, s1] = [g.caras[0], L - g.caras[1]];
      if (!(L > 1e-6) || !(s1 > s0)) continue;
      const en = (s: number): Vec2 => [p0[0] + ((p1[0] - p0[0]) * s) / L, p0[1] + ((p1[1] - p0[1]) * s) / L];
      const c = cortePlano(en(s0), en(s1), g.seccion ? g.seccion.b / 1000 : ANCHO_PROVISIONAL, uu, ww, prof);
      if (!c) continue;
      const h = g.seccion ? g.seccion.h / 1000 : CANTO_PROVISIONAL;
      anotar(p, [rect(c[0], c[1], z - h, z)], [(c[0] + c[1]) / 2, z - h / 2], `${p.pieza} ${valor(p)}`);
    }
  } else {
    // La unión: la losa de la planta cortada, de 2·d antes de la cara del pilar a 2·d después
    const anchoPunta = (pt: PuntaDibujada): [number, number] | null => {
      const q = huellaPunta(pt);
      const ws = q.map(ww);
      return Math.min(...ws) > prof || Math.max(...ws) < -prof ? null : [Math.min(...q.map(uu)), Math.max(...q.map(uu))];
    };
    for (const p of fichas) {
      const gm = p.geometria.tipo === "punzonamiento" ? p.geometria : undefined;
      const ancho = gm?.punta ? anchoPunta(gm.punta) : anchoPilar(p.pieza, p.planta ?? "");
      if (!ancho || !p.planta) continue;
      const dd = gm?.d ? (2 * gm.d) / 1000 : 0;
      const [a0, b0] = [ancho[0] - dd, ancho[1] + dd];
      const anillos = cortesLosas(p.planta)
        .filter((c) => Math.min(c.b, b0) > Math.max(c.a, a0))
        .map((c) => trozoLosa(c, Math.max(c.a, a0), Math.min(c.b, b0)));
      const z = anillos[0] ? Math.max(anillos[0][2]![1], anillos[0][3]![1]) : undefined;
      if (z !== undefined) anotar(p, anillos, [(ancho[0] + ancho[1]) / 2, z], `${p.pieza} ${valor(p)}`);
    }
  }

  const c = base.caja;
  return {
    valido: true,
    valor: {
      ...base,
      cabecera: [...base.cabecera, `Comprobación de ${NOMBRE[tipo]}, con su armado`],
      primitivas: [...base.primitivas, ...P, ...textos],
      leyenda: [...leyendaClases(usadas), ...leyendaArmadoMuros(usadoMuros), ...base.leyenda],
      tituloLeyenda: "Aprovechamiento (la comprobación que manda)",
      notas: [
        "Rótulo: el aprovechamiento de la comprobación que manda (la que no cumple, si la hay; si no, la de agotamiento más alta). Todas, en la ficha de cada pieza.",
        ...(tipo === "vigas" ? ["Cada vano, entre las caras de sus apoyos; las barras, enteras."] : tipo === "encepados" ? [`Cada encepado, bajo la base de su pilar o de su muro, con ${LARGO_DIBUJADO} m como mucho de sus micropilotes; las vigas de cimentación, entre ellos.`] : tipo === "zapatas" ? ["Cada zapata, bajo la base de su pilar o de su muro, con su canto; las vigas de cimentación, entre ellas."] : tipo === "muros" ? ["Cada muro del plano, de su base a su cabeza, con sus huecos; los que lo cruzan, cortados."] : tipo === "punzonamiento" ? ["De cada unión, la losa cortada a 2·d de las caras del pilar (el perímetro crítico, visto en el plano)."] : []),
        ...notasArmadoMuros(usadoMuros),
        ...(!usadas.size ? [`El plano no ve ninguna parte de ${NOMBRE[tipo]}.`] : []),
        ...base.notas,
      ],
      extremos: extremos.sort((a, b) => b.valor - a.valor),
      caja: nuevos.length ? cajaDe([...nuevos, [c[0], c[1]], [c[2], c[3]]]) : c,
    },
  };
}

// ─── 3D ─────────────────────────────────────────────────────────────────────────────────────────

/** La clase de cada triángulo del sólido en la comprobación de un tipo (y la leyenda de lo que se ve). */
export interface ClasesSolido {
  /** Una por triángulo de `sol`: 1 + su índice en `CLASES`, o 0 si no es de una parte del tipo. */
  clase: Uint8Array;
  /** Los triángulos del sólido del que salen (la app no lo aplica a otro). */
  n: number;
  leyenda: EntradaLeyenda[];
  tituloLeyenda: string;
  notas: string[];
  /** D1: con `barras`, los cercos de borde y las horquillas de los muros. */
  armado?: Diagramas3D;
}

export function clasesSolido(s: Sesion, tipo: Exclude<TipoComprobacion, "punzonamiento">, armado: ArmadoProyecto | undefined, sol: Solido, op: { barras?: boolean } = {}): Resultado<ClasesSolido> {
  const r = alDia(s, tipo, armado);
  if (!r.valido) return r;
  const f = s.proyecto.modelo;
  const n = sol.objeto.length;
  const clase = new Uint8Array(n);
  const usadas = new Set<ClaseAprovechamiento>();
  const de = (p: FichaComprobacion) => {
    const c = claseAprovechamiento(p);
    usadas.add(c);
    return 1 + CLASES.indexOf(c);
  };
  const tipoSolido = tipo === "pilares" ? "pilar" : tipo === "vigas" ? "viga" : tipo === "zapatas" || tipo === "encepados" ? "zapata" : tipo === "muros" ? "muro" : tipo === "escaleras" ? "escalera" : "losa";
  if (tipo === "zapatas" || tipo === "encepados") {
    // CO5: el prisma de cada zapata (`<pilar>/Z`, el de `piezasZapatas`), por su pilar
    // CO5-j: y el de cada viga de cimentación, por su id de selección
    const por = new Map(r.valor.fichas.map((p) => [p.objeto ?? idZapata(p.pieza), de(p)]));
    for (let t = 0; t < n; t++) {
      const o = sol.objetos[sol.objeto[t]!]!;
      if (o.tipo === tipoSolido) clase[t] = por.get(o.id) ?? 0;
    }
  } else if (tipo === "pilares") {
    // Por el pilar y la planta de la cabeza de su tramo (la del triángulo)
    const por = new Map(r.valor.fichas.map((p) => [`${p.pieza}@${p.planta}`, de(p)]));
    for (let t = 0; t < n; t++) {
      const o = sol.objetos[sol.objeto[t]!]!;
      if (o.tipo === tipoSolido) clase[t] = por.get(`${o.id}@${sol.plantas[sol.planta[t]!]}`) ?? 0;
    }
  } else if (tipo === "losas" || tipo === "muros" || tipo === "escaleras") {
    // Por la losa o el muro entero
    const por = new Map(r.valor.fichas.map((p) => [p.pieza, de(p)]));
    for (let t = 0; t < n; t++) {
      const o = sol.objetos[sol.objeto[t]!]!;
      if (o.tipo === tipoSolido) clase[t] = por.get(o.id) ?? 0;
    }
  } else {
    // Por el vano más cercano al centroide del triángulo a lo largo de su viga (lo de sobre los apoyos, al de al lado)
    const vanos = new Map<string, { t0: number; t1: number; c: number }[]>();
    for (const p of r.valor.fichas) if (p.tramo) (vanos.get(p.pieza) ?? vanos.set(p.pieza, []).get(p.pieza)!).push({ t0: p.tramo[0], t1: p.tramo[1], c: de(p) });
    const vigas = new Map((f.vigas ?? []).map((v) => [v.id, v]));
    // MD2: un forjado de viguetas de madera, entero
    const sonPanos = new Set((f.panos ?? []).map((x) => x.id));
    const panos = new Map(r.valor.fichas.filter((p) => sonPanos.has(p.pieza)).map((p) => [p.pieza, de(p)]));
    // Una barra, entera
    const sonBarras = new Set((f.barras ?? []).map((x) => x.id));
    const barras = new Map(r.valor.fichas.filter((p) => sonBarras.has(p.pieza)).map((p) => [p.pieza, de(p)]));
    const T = sol.triangulos;
    const [ox, oy] = sol.origen;
    for (let t = 0; t < n; t++) {
      const o = sol.objetos[sol.objeto[t]!]!;
      if (o.tipo === "pano") {
        clase[t] = panos.get(o.id) ?? 0;
        continue;
      }
      if (o.tipo === "barra") {
        clase[t] = barras.get(o.id) ?? 0;
        continue;
      }
      const vs = o.tipo === tipoSolido ? vanos.get(o.id) : undefined;
      const v = vs && vigas.get(o.id);
      if (!vs || !v) continue;
      const x = (T[9 * t]! + T[9 * t + 3]! + T[9 * t + 6]!) / 3 + ox;
      const y = (T[9 * t + 1]! + T[9 * t + 4]! + T[9 * t + 7]!) / 3 + oy;
      const sv = estacion(v.puntos, [x, y]);
      let mejor = 0;
      let dm = Infinity;
      for (const z of vs) {
        const dz = sv < z.t0 ? z.t0 - sv : sv > z.t1 ? sv - z.t1 : 0;
        if (dz < dm) [dm, mejor] = [dz, z.c];
      }
      clase[t] = mejor;
    }
  }
  const usadoMuros = sinUsarMuros();
  const cotas = cotasPlantas(f.plantas ?? []);
  const muros =
    tipo === "muros" && op.barras
      ? r.valor.fichas.flatMap((p) => {
          const x = armadoMuroDibujado(f, p);
          const zBase = x && cotas[(f.plantas ?? []).findIndex((y) => y.id === x.muro.desde)];
          return x && typeof zBase === "number" ? [{ x, zBase }] : [];
        })
      : [];
  const dibujado = muros.length ? armadoMuros3D(muros, s.origen3D, usadoMuros, (f.plantas ?? []).map((y) => y.id)) : null;
  return {
    valido: true,
    valor: {
      clase,
      n,
      ...(dibujado ? { armado: dibujado } : {}),
      leyenda: [...leyendaClases(usadas), ...leyendaArmadoMuros(usadoMuros)],
      tituloLeyenda: "Aprovechamiento (la comprobación que manda)",
      notas: [
        `Cada ${tipo === "pilares" ? "tramo de pilar" : tipo === "vigas" ? "vano de viga" : tipo === "zapatas" ? "zapata" : tipo === "encepados" ? "encepado" : tipo === "muros" ? "muro" : tipo === "escaleras" ? "escalera" : "losa"}, del color del aprovechamiento de la comprobación que manda; lo demás, en gris. Los valores, en la planta y en la tabla.`,
        ...(tipo === "vigas" ? ["Lo de sobre un apoyo, con el vano más cercano."] : tipo === "zapatas" ? ["Una zapata sin medidas, con su contorno provisional y 0,5 m de canto."] : []),
        ...notasArmadoMuros(usadoMuros),
      ],
    },
  };
}

/** La estación (m a lo largo) del punto de una polilínea más cercano a q. */
function estacion(p: readonly (readonly number[])[], q: Vec2): number {
  let s = 0;
  let mejor = 0;
  let dm = Infinity;
  for (let i = 1; i < p.length; i++) {
    const [a, b] = [p[i - 1]!, p[i]!];
    const [ex, ey] = [b[0]! - a[0]!, b[1]! - a[1]!];
    const l2 = ex * ex + ey * ey;
    const l = Math.sqrt(l2);
    const t = l2 > 0 ? Math.min(1, Math.max(0, ((q[0] - a[0]!) * ex + (q[1] - a[1]!) * ey) / l2)) : 0;
    const d = Math.hypot(q[0] - a[0]! - t * ex, q[1] - a[1]! - t * ey);
    if (d < dm) [dm, mejor] = [d, s + t * l];
    s += l;
  }
  return mejor;
}
