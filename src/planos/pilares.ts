/**
 * Fase PL, PL4 (`docs/fem3d/planos.md` §13): el cuadro de pilares. Una columna por grupo de pilares
 * iguales y una fila por planta, de arriba abajo; en cada casilla, la sección armada a escala, las barras
 * con su largo y los cercos por zonas. Al pie, las esperas del arranque.
 *
 * Qué barras hay y cuánto miden lo dice `despiecePilares.ts`; aquí se juntan los iguales y se dibuja.
 */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ObraProyecto } from "../agente/obra.ts";
import { anillosPilar, ejeSeccion } from "../agente/render/modelo.ts";
import { DATOS_ARMADO, DIAMETROS, type Cercos } from "../comprobaciones/armado.ts";
import { getFyd } from "../comprobaciones/concreta/data/materials.ts";
import { computeAnchorage, fctmAdherencia } from "../comprobaciones/concreta/lib/calculations/rcSlabs.ts";
import { cuadroPilares, huellaArmado, tramosCuadro, type FilaCuadro as FilaPilares, type TramoCuadro } from "../comprobaciones/cuadroPilares.ts";
import { despiecePilar, type ArranquePilar, type BarrasTramo, type DespiecePilar, type TramoDespiece } from "../comprobaciones/despiecePilares.ts";
import { seccionPilarArmada, type SeccionArmada } from "../comprobaciones/dibujoArmado.ts";
import { reglasSismo, zonaSismoPilar } from "../comprobaciones/sismoArmado.ts";
import { solapesPilar } from "../comprobaciones/solapes.ts";
import { losaCimentacionPilar } from "../compilador/cimentacion.ts";
import type { Consultas } from "../compilador/consultas.ts";
import type { ModeloFisico, Pilar } from "../compilador/fisico.ts";
import { puntoEnRegion } from "../compilador/poligonos.ts";
import { anchoTexto, mPorMm, type Dibujo, type OrigenPlano, type Primitiva, type Vec2 } from "./dibujo.ts";
import { rectangulo, renglones } from "./formato.ts";
import { conSigno, textoSeccion } from "./replanteo.ts";

/** Las de las secciones del cuadro: la primera, si cabe en una hoja. */
export const ESCALAS_PILARES = [10, 20] as const;

export interface PilarDespiezado {
  id: string;
  tramos: TramoCuadro[];
  despiece: DespiecePilar;
  arranque: ArranquePilar | null;
  /** Alguno de sus tramos tiene armado. */
  armado: boolean;
  /** Los tramos que se despiezan, de abajo arriba, y a qué cotas: la de su base y la de la cara de su nudo de abajo, m (para el 3D). */
  datos: TramoDespiece[];
  cotas: { base: number; pie: number }[];
}

export interface GrupoPilares {
  pilares: string[];
  primero: PilarDespiezado;
}

const dist = (p: readonly number[], a: readonly number[], b: readonly number[]) => {
  const [dx, dy] = [b[0]! - a[0]!, b[1]! - a[1]!];
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.min(1, Math.max(0, ((p[0]! - a[0]!) * dx + (p[1]! - a[1]!) * dy) / l2)) : 0;
  return Math.hypot(p[0]! - a[0]! - t * dx, p[1]! - a[1]! - t * dy);
};
const cerca = (p: readonly number[], puntos: readonly (readonly number[])[]) => Math.min(Infinity, ...puntos.slice(1).map((b, i) => dist(p, puntos[i]!, b)));

/** Lo que hay debajo de un pilar, para sus esperas: su cimentación o la pieza en la que nace. */
export function arranqueDe(f: ModeloFisico, p: Pilar, armado: ArmadoProyecto | undefined, obra: ObraProyecto | undefined): ArranquePilar | null {
  const d = { ...DATOS_ARMADO, ...obra?.armado };
  const [rz, rec] = [d.recubrimientoZapatas / 1000, d.recubrimiento / 1000];
  const s = f.secciones.find((x) => x.id === (p.tramos?.find((t) => t.planta === f.plantas[f.plantas.findIndex((q) => q.id === p.desde) - 1]?.id)?.seccion ?? p.seccion));
  const e = ejeSeccion(p, s);
  const con = (en: string, canto: number | undefined, r: number): ArranquePilar | null => (canto !== undefined && canto > 0 ? { en, canto, recubrimiento: r } : null);
  if (p.base !== "ninguno") {
    const z = armado?.zapatas?.[p.id];
    if (z) return con("la zapata", z.h, rz);
    const c = Object.entries(armado?.zapatasCombinadas ?? {}).find(([, x]) => x.pilares.includes(p.id));
    if (c) return con(`la zapata ${c[0]}`, c[1].h, rz);
    if (armado?.encepados?.[p.id]) return con("el encepado", armado.encepados[p.id]!.h, rz);
    const l = p.base === undefined ? losaCimentacionPilar(f, p, 0.05) : undefined;
    if (l) return con("la losa de cimentación", l.espesor, rz);
    const w = (f.muros ?? []).find((x) => x.desde === p.desde && cerca(e, x.puntos) <= x.espesor / 2 + 0.05);
    if (w) return con("la cimentación del muro", armado?.zapatasCorridas?.[w.id]?.h ?? armado?.encepadosCorridos?.[w.id]?.h, rz);
    return null;
  }
  // Nace sobre otra pieza: un muro o un pilar que siguen hacia abajo, una viga o un forjado
  if ((f.muros ?? []).some((x) => x.hasta === p.desde && cerca(e, x.puntos) <= x.espesor / 2 + 0.05)) return con("el muro", Infinity, rec);
  if ((f.pilares ?? []).some((x) => x.id !== p.id && x.hasta === p.desde && Math.hypot(x.x - e[0], x.y - e[1]) <= 0.3)) return con("el pilar de debajo", Infinity, rec);
  const cantos = (f.vigas ?? []).filter((v) => v.planta === p.desde && cerca(e, v.puntos) <= 0.3).flatMap((v) => {
    const x = f.secciones.find((y) => y.id === v.seccion);
    return x && "h" in x && typeof x.h === "number" ? [x.h] : [];
  });
  if (cantos.length) return con("la viga", Math.max(...cantos), rec);
  const losa = (f.losas ?? []).find((l) => l.planta === p.desde && puntoEnRegion(e, { contorno: l.contorno, huecos: l.huecos ?? [] }));
  return losa ? con("el forjado", losa.espesor, rec) : null;
}

/** Cada pilar de hormigón con su despiece. */
export function pilaresDespiezados(q: Consultas, f: ModeloFisico, armado: ArmadoProyecto | undefined, obra: ObraProyecto | undefined): PilarDespiezado[] {
  const d = { ...DATOS_ARMADO, ...obra?.armado };
  const fyd = getFyd(d.fyk);
  const reglas = reglasSismo(q);
  const porFck = new Map<number, [Record<number, number>, Record<number, number>]>();
  const largos = (fck: number) => {
    let r = porFck.get(fck);
    if (!r) porFck.set(fck, (r = [solapesPilar(fck, obra?.armado), Object.fromEntries(DIAMETROS.map((o) => [o, computeAnchorage(o, fctmAdherencia(fck), fyd, "inf", 300).lb_rqd / 1000]))]));
    return r;
  };
  const plantas = f.plantas.map((x) => x.id);
  const cotas = cuadroPilares(f, undefined).filas;
  return (f.pilares ?? []).map((p): PilarDespiezado => {
    const tramos = tramosCuadro(f, p, armado?.pilares?.[p.id], obra?.armado);
    const flexibles = q.esfuerzosPiezas.tramos(p.id);
    const deAbajo = [...tramos].reverse();
    const seccion = (t: TramoCuadro) => f.secciones.find((s) => s.id === t.seccion);
    /** Las esquinas de la sección en planta, para ver lo que se desplazan de un tramo a otro. */
    const esquinas = (t: TramoCuadro): Vec2[] => {
      const [c, m] = [ejeSeccion(p, seccion(t)), t.medidas];
      if (!m) return [];
      const [h, b] = "D" in m ? [m.D / 1000, m.D / 1000] : [m.h / 1000, m.b / 1000];
      const g = ((p.giro ?? 0) * Math.PI) / 180;
      const [cs, sn] = [Math.cos(g), Math.sin(g)];
      return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([u, v]) => ["D" in m ? c[0] + (u * h) / 2 : c[0] + (u * h * cs) / 2 - (v * b * sn) / 2, "D" in m ? c[1] : c[1] + (u * h * sn) / 2 + (v * b * cs) / 2]);
    };
    const suCota: { base: number; pie: number }[] = [];
    const datos = deAbajo.map((t, i): TramoDespiece => {
      const suyos = flexibles.filter((x) => plantas[x.tramo] === t.cabeza);
      const [a, b] = [suyos[0], suyos[suyos.length - 1]];
      const libre = a && b ? b.s1 - a.s0 : 0;
      const z = (n: number) => q.modelo.nudos[n]!.z;
      const fila = cotas.find((x) => x.cabeza === t.cabeza);
      // De nudo a nudo: en un tramo cuya cabeza está en una cubierta inclinada, la suya
      const altura = a && b ? z(q.modelo.barras![b.barra]!.nudos[1]) - z(q.modelo.barras![a.barra]!.nudos[0]) : (fila?.zCabeza ?? 0) - (fila?.zBase ?? 0);
      const base = a ? z(q.modelo.barras![a.barra]!.nudos[0]) : (fila?.zBase ?? 0);
      suCota.push({ base, pie: base + (a ? a.s0 - q.mapeo.barras[a.barra]!.s[0] : 0) });
      const mat = f.materiales.find((m) => m.id === seccion(t)?.material);
      const [solapes, anclajes] = largos(mat?.tipo === "hormigon" ? mat.fck : 25);
      const arriba = deAbajo[i + 1];
      const [e0, e1] = [esquinas(t), arriba ? esquinas(arriba) : []];
      const desplaza = e1.length && e0.length ? Math.max(...e0.map((x, k) => Math.hypot(x[0] - e1[k]![0], x[1] - e1[k]![1]))) : 0;
      const zonaSismo = t.medidas ? zonaSismoPilar(reglas, t.medidas) : undefined;
      return { clave: t.clave, ...(t.medidas ? { seccion: t.medidas } : {}), ...(t.armado ? { armado: t.armado } : {}), altura, libre, solapes, anclajes, ...(zonaSismo !== undefined ? { zonaSismo } : {}), ...(desplaza > 1e-4 ? { desplaza } : {}) };
    });
    const arranque = arranqueDe(f, p, armado, obra);
    return { id: p.id, tramos, despiece: despiecePilar(datos, arranque, d.recubrimiento), arranque, armado: tramos.some((t) => t.armado), datos, cotas: suCota };
  });
}

/** Los pilares iguales en todo (sección, armado y despiece), en el sitio del primero. */
export function agruparPilares(xs: readonly PilarDespiezado[]): GrupoPilares[] {
  const r = new Map<string, GrupoPilares>();
  for (const x of xs) {
    const clave = JSON.stringify([
      x.tramos.map((t) => [t.cabeza, t.seccion, huellaArmado(t.armado)]),
      x.despiece.tramos.map(({ clave: _c, ...t }) => t),
      x.despiece.esperas,
      x.arranque && [x.arranque.en.replace(/^la zapata .*/, "la zapata"), Number.isFinite(x.arranque.canto) ? x.arranque.canto : "∞"],
    ]);
    const ya = r.get(clave);
    if (ya) ya.pilares.push(x.id);
    else r.set(clave, { pilares: [x.id], primero: x });
  }
  return [...r.values()];
}

// ─── El dibujo ──────────────────────────────────────────────────────────────────────────────

const H = { nombre: 2.5, seccion: 2.2, texto: 1.8 } as const;
const PASO = 2.9;
/** El ancho de la columna de las plantas, mm, y el aire a cada lado de una casilla. */
const PLANTAS = 26;
const AIRE = 2.5;
const cent = (x: number) => String(Math.round(x * 100 + 1e-6));
const mmACm = (x: number) => (x / 10).toFixed(1).replace(/\.0$/, "").replace(".", ",");
const textoCercos = (c: Cercos) => `cØ${c.diametro}c/${mmACm(c.separacion)}`;

const QUE: Record<NonNullable<BarrasTramo["que"]>, string> = { acaba: "acaban aquí", espera: "esperas", doblada: "dobladas" };

/** «8Ø12 L=345»: las barras de un tramo, sumadas las que son iguales aunque sean de caras distintas. */
export function textosBarras(xs: readonly BarrasTramo[]): string[] {
  const r = new Map<string, { n: number; x: BarrasTramo }>();
  for (const x of xs) {
    const k = `${x.diametro} ${x.largo} ${x.que ?? ""} ${x.patilla ?? ""}`;
    const ya = r.get(k);
    if (ya) ya.n += x.n;
    else r.set(k, { n: x.n, x });
  }
  return [...r.values()].map(({ n, x }) => `${n}Ø${x.diametro} L=${cent(x.largo)}${x.patilla ? ` (pat. ${cent(x.patilla)})` : ""}${x.que && x.que !== "espera" ? `, ${QUE[x.que]}` : ""}`);
}

interface Casilla {
  t: TramoCuadro;
  sec: SeccionArmada | null;
  lineas: string[];
}

function casillaDe(g: GrupoPilares, cabeza: string, f: ModeloFisico, recubrimiento: number): Casilla | null {
  const t = g.primero.tramos.find((x) => x.cabeza === cabeza);
  if (!t) return null;
  const d = g.primero.despiece.tramos.find((x) => x.clave === t.clave);
  const sec = t.medidas ? seccionPilarArmada(t.medidas, t.armado, recubrimiento) : null;
  const s = f.secciones.find((x) => x.id === t.seccion);
  const lineas: string[] = [];
  if (!t.medidas) lineas.push(t.material === "acero" ? "perfil de acero" : t.material === "madera" ? "madera" : "sin despiece");
  else if (!t.armado) lineas.push("sin armar");
  if (d) {
    lineas.push(...textosBarras(d.barras));
    if (d.esperas.length) lineas.push(...textosBarras(d.esperas).map((x) => `Esperas ${x}`));
    if (d.solape) lineas.push(`Solape ${cent(d.solape)}`);
    const iguales = d.cercos.every((c) => textoCercos(c.cercos) === textoCercos(d.cercos[0]!.cercos));
    if (d.cercos.length && iguales) lineas.push(`${d.cercos.reduce((n, c) => n + c.n, 0)} ${textoCercos(d.cercos[0]!.cercos)}`);
    else lineas.push(...d.cercos.map((c) => `${c.zona === "pie" ? "Pie" : c.zona === "cabeza" ? "Cabeza" : "Centro"} ${cent(c.largo)}: ${c.n} ${textoCercos(c.cercos)}`));
    const ls = [...new Set(d.cercos.map((c) => cent(c.desarrollo)))];
    if (ls.length) lineas.push(`Cerco L=${ls.join(" y ")}`);
    // Lo que va con cada cerco: igual en todas las zonas salvo, si cambia su Ø, el largo
    const dentro = new Map<string, Set<string>>();
    for (const x of d.cercos.flatMap((c) => c.interiores ?? [])) {
      const k = `+ ${x.n} ${x.tipo === "cerco" ? `cerco${x.n > 1 ? "s" : ""} interior${x.n > 1 ? "es" : ""}` : `horquilla${x.n > 1 ? "s" : ""}`}`;
      dentro.set(k, (dentro.get(k) ?? new Set()).add(cent(x.desarrollo)));
    }
    for (const [k, l] of dentro) lineas.push(`${k} L=${[...l].join(" y ")}`);
  }
  return { t: { ...t, seccion: textoSeccion(s) }, sec, lineas };
}

export interface HojaPilares {
  dibujo: Dibujo;
  /** mm. */
  ancho: number;
  alto: number;
  grupos: GrupoPilares[];
}

/** El cuadro a 1:`escala`, en trozos de `ancho` × `alto` mm: por columnas y, si no caben sus plantas, también por filas. */
export function hojasPilares(f: ModeloFisico, grupos: readonly GrupoPilares[], ancho: number, alto: number, recubrimiento: number, nombre: (planta: string) => string, escala: number): HojaPilares[] {
  if (!grupos.length) return [];
  const k = mPorMm(escala);
  const filas = cuadroPilares({ ...f, pilares: (f.pilares ?? []).filter((p) => grupos.some((g) => g.pilares.includes(p.id))) }, undefined).filas;
  const celdas = grupos.map((g) => filas.map((x) => casillaDe(g, x.cabeza, f, recubrimiento)));
  const pie = grupos.map((g) => {
    const a = g.primero.arranque;
    const es = textosBarras(g.primero.despiece.esperas);
    return [...(a ? [`En ${a.en}${Number.isFinite(a.canto) ? `, h=${cent(a.canto)}` : ""}`] : []), ...(es.length ? es : g.primero.armado ? ["sin despiezar"] : [])];
  });
  const mm = (t: TramoCuadro) => ({ w: (t.caja?.h ?? 0) / escala, h: (t.caja?.b ?? 0) / escala });
  const W = Math.max(30, ...celdas.flat().flatMap((c) => (c ? [mm(c.t).w, anchoTexto(c.t.seccion, H.seccion, true), ...c.lineas.map((t) => anchoTexto(t, H.texto))] : [])), ...pie.flat().map((t) => anchoTexto(t, H.texto))) + 2 * AIRE;
  const altoFila = filas.map((_, i) => Math.max(...celdas.map((c) => (c[i] ? 2 + H.seccion + 2 + mm(c[i]!.t).h + 2.4 + c[i]!.lineas.length * PASO + 1.5 : 0))));
  const altoPie = Math.max(2 + Math.max(...pie.map((x) => x.length)) * PASO + 1.5, 1.4 + (renglones(nombre(filas[filas.length - 1]!.base), H.texto, PLANTAS - AIRE - 1, true).length + 2) * PASO + 1);
  const porHoja = Math.max(1, Math.floor((ancho - PLANTAS) / W + 1e-9));
  // Las filas, en tandas que caben con su cabecera
  const cabecera = (gs: readonly GrupoPilares[]) => 2 + Math.max(...gs.map((g) => renglones(g.pilares.join(" = "), H.nombre, W - 2 * AIRE, true).length)) * (H.nombre + 1.1) + 1.5;
  const CAB = cabecera(grupos);
  const tandas: number[][] = [[]];
  let y = CAB;
  filas.forEach((_, i) => {
    const h = altoFila[i]! + (i === filas.length - 1 ? altoPie : 0);
    if (y + h > alto && tandas[tandas.length - 1]!.length) {
      tandas.push([]);
      y = CAB;
    }
    tandas[tandas.length - 1]!.push(i);
    y += h;
  });
  const r: HojaPilares[] = [];
  for (let c0 = 0; c0 < grupos.length; c0 += porHoja)
    for (const tanda of tandas) {
      const gs = grupos.slice(c0, c0 + porHoja);
      // (un trozo sin ninguno de sus pilares no lleva hoja)
      if (!gs.some((_, j) => tanda.some((i) => celdas[c0 + j]![i]))) continue;
      const P: Primitiva[] = [];
      const en = (u: number, v: number): Vec2 => [u * k, -v * k];
      const linea = (capa: "marco" | "marcoFino" | "cotas", ...ps: [number, number][]) => P.push({ tipo: "linea", capa, puntos: ps.map(([u, v]) => en(u, v)) });
      const texto = (t: string, u: number, v: number, h: number, o: { negrita?: boolean; centro?: boolean } = {}) => P.push({ tipo: "texto", capa: "texto", p: en(u, v), texto: t, h, anclaV: "arriba", ...(o.negrita ? { negrita: true } : {}), ...(o.centro ? { anclaH: "centro" } : {}) });
      const total = PLANTAS + gs.length * W;
      const cab = cabecera(gs);
      texto("Pilares", AIRE, 2, H.nombre, { negrita: true });
      gs.forEach((g, j) => renglones(g.pilares.join(" = "), H.nombre, W - 2 * AIRE, true).forEach((t, i) => texto(t, PLANTAS + (j + 0.5) * W, 2 + i * (H.nombre + 1.1), H.nombre, { negrita: true, centro: true })));
      linea("marco", [0, 0], [total, 0]);
      let v = cab;
      const rotulo = (z: number | null, id: string, y0: number) => {
        renglones(nombre(id), H.texto, PLANTAS - AIRE - 1, true).forEach((t, i) => texto(t, AIRE, y0 + 1.4 + i * PASO, H.texto, { negrita: true }));
        if (z !== null) texto(conSigno(z), AIRE, y0 + 1.4 + renglones(nombre(id), H.texto, PLANTAS - AIRE - 1, true).length * PASO, H.texto);
      };
      for (const i of tanda) {
        const fila: FilaPilares = filas[i]!;
        linea("marco", [0, v], [total, v]);
        rotulo(fila.zCabeza, fila.cabeza, v);
        gs.forEach((g, j) => {
          const c = celdas[c0 + j]![i];
          if (!c) return;
          const desde = P.length;
          const x = PLANTAS + (j + 0.5) * W;
          texto(c.t.seccion, x, v + 2, H.seccion, { negrita: true, centro: true });
          const { h } = mm(c.t);
          const [cx, cy] = en(x, v + 2 + H.seccion + 2 + h / 2);
          dibujaSeccion(P, c, f, g.pilares[0]!, cx, cy);
          c.lineas.forEach((t, l) => texto(t, x, v + 2 + H.seccion + 2 + h + 2.4 + l * PASO, H.texto, { centro: true }));
          if (c.t.medidas) {
            const de: OrigenPlano = { tipo: "armado", de: "pilares", partes: g.pilares.map((pieza) => ({ pieza, planta: fila.cabeza, clave: `${pieza}/${fila.cabeza}` })) };
            for (let q = desde; q < P.length; q++) P[q]!.de = de;
          }
        });
        v += altoFila[i]!;
      }
      const ultima = tanda[tanda.length - 1] === filas.length - 1;
      if (ultima) {
        linea("marco", [0, v], [total, v]);
        rotulo(filas[filas.length - 1]!.zBase, filas[filas.length - 1]!.base, v);
        texto("Arranque", AIRE, v + altoPie - PASO - 0.6, H.texto);
        gs.forEach((_, j) => pie[c0 + j]!.forEach((t, l) => texto(t, PLANTAS + (j + 0.5) * W, v + 2 + l * PASO, H.texto, { centro: true })));
        v += altoPie;
      }
      linea("marco", [0, v], [total, v]);
      linea("marco", [0, 0], [0, v]);
      for (let j = 0; j <= gs.length; j++) linea(j === gs.length ? "marco" : "marcoFino", [PLANTAS + j * W, 0], [PLANTAS + j * W, v]);
      r.push({ dibujo: { id: `pilares-${r.length + 1}`, primitivas: P, escala, caja: [0, -v * k, total * k, 0] }, ancho: total, alto: v, grupos: [...gs] });
    }
  return r;
}

/** La sección de un tramo, con su cerco y sus barras, centrada en (cx, cy) y sin girar. */
function dibujaSeccion(P: Primitiva[], c: Casilla, f: ModeloFisico, pilar: string, cx: number, cy: number): void {
  const m = (x: number, y: number): Vec2 => [cx + x / 1000, cy + y / 1000];
  const { sec, t } = c;
  if (!sec) {
    // Un perfil o una pieza de madera: su contorno
    const p = f.pilares!.find((x) => x.id === pilar)!;
    const s = f.secciones.find((x) => x.id === (p.tramos?.find((y) => y.planta === t.cabeza)?.seccion ?? p.seccion));
    const an = s ? anillosPilar({ ...p, x: 0, y: 0, giro: 0, fijo: "centro" }, s) : null;
    for (const a of an ?? []) P.push({ tipo: "linea", capa: "pilares", puntos: a.map((q) => [cx + q[0]!, cy + q[1]!] as Vec2), cerrada: true });
    return;
  }
  if (sec.forma === "circular") P.push({ tipo: "circulo", capa: "pilares", c: [cx, cy], r: sec.ancho / 2000 });
  else P.push({ tipo: "linea", capa: "pilares", puntos: rectangulo([...m(-sec.ancho / 2, -sec.alto / 2), sec.ancho / 1000, sec.alto / 1000]), cerrada: true });
  if (sec.cerco) {
    if (sec.forma === "circular") P.push({ tipo: "circulo", capa: "cercos", c: [cx, cy], r: sec.cerco.ancho / 2000 });
    else P.push({ tipo: "linea", capa: "cercos", puntos: rectangulo([...m(-sec.cerco.ancho / 2, -sec.cerco.alto / 2), sec.cerco.ancho / 1000, sec.cerco.alto / 1000]), cerrada: true });
  }
  for (const x of sec.interiores ?? []) P.push({ tipo: "linea", capa: "cercos", puntos: x.puntos.map(([u, v]) => m(u, v)), ...(x.cerrada ? { cerrada: true } : {}) });
  for (const z of sec.barras) P.push({ tipo: "relleno", capa: "armadura", anillos: [Array.from({ length: 16 }, (_, j) => m(z.x + (z.diametro / 2) * Math.cos((j * Math.PI) / 8), z.y + (z.diametro / 2) * Math.sin((j * Math.PI) / 8)))] });
}
