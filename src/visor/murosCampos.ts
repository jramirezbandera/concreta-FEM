/**
 * Resultados · Muros, los esfuerzos (`docs/fem3d/muros.md` §9.3): los mapas de M11…F12 de los muros
 * (los del 3D de Losas con «muros» y del alzado de VC4, bit a bit) en las vistas de Muros:
 * - el muro desarrollado (`vistaMuroCampo`): sus láminas en (s, z) con la geometría de `desarrollo`
 *   (esquinas y ejes), la misma combinación o envolvente y la misma escala que el alzado;
 * - la planta (`vistaMurosPlantaCampo`): cada muro que llega a ella coloreado a lo largo, cada columna
 *   de láminas con su valor extremo en la altura de la planta (el mayor |valor|, o en una envolvente,
 *   el máximo o el mínimo);
 * - el extremo de cada muro, para la tabla (`extremoCampoMuro`).
 *
 * Los ejes de un muro: 1 a lo largo de su eje desde su primer punto, 2 hacia arriba y 3 a su derecha.
 * M11 arma en horizontal y M22 en vertical; F11 es el axil horizontal y F22 el vertical, por metro.
 *
 * Puro: sin IO.
 */
import type { ConjuntoCombinaciones } from "../agente/combinaciones.ts";
import { cajaDe, rotulo, type EntradaLeyenda, type Escena, type ExtremoRotulado, type Primitiva, type Vec2 } from "../agente/render/escena.ts";
import { coloresBandas, limitesMapa, type EscalaMapa, type LimitesMapa } from "../agente/render/isovalores.ts";
import { fondoModelo, PlantaFisica, type DatosVista } from "../agente/render/modelo.ts";
import { bandaDe, desarrollo, leyendaDe, NOTA_DESARROLLO } from "../agente/render/muro.ts";
import { cabecera, caja, UNIDADES_CAMPO, type Envolvente, type ResultadosRender } from "../agente/render/resultados.ts";
import { mapaMuros, valoresMuros, type LaminaValores } from "./alzadoResultados.ts";

/** Los campos de los muros que se ven en Muros (uz y σ no: son de las losas). */
export const CAMPOS_MURO = ["m11", "m22", "m12", "v13", "v23", "f11", "f22", "f12"] as const;
export type CampoMuro = (typeof CAMPOS_MURO)[number];
export const esCampoMuro = (x: string): x is CampoMuro => (CAMPOS_MURO as readonly string[]).includes(x);

/** El nombre corto de cada campo (los de `NOMBRES_CAMPO` hablan de losas). */
export const CORTO_CAMPO_MURO: Record<CampoMuro, string> = { m11: "M11", m22: "M22", m12: "M12", v13: "V13", v23: "V23", f11: "F11", f22: "F22", f12: "F12" };

/** Lo que es cada campo en un muro. */
export const QUE_CAMPO_MURO: Record<CampoMuro, string> = {
  m11: "momento que arma en horizontal",
  m22: "momento que arma en vertical",
  m12: "momento torsor",
  v13: "cortante fuera del plano, en las secciones verticales",
  v23: "cortante fuera del plano, en las horizontales",
  f11: "axil horizontal",
  f22: "axil vertical",
  f12: "cortante en el plano",
};

const NOTA_EJES = "Ejes del muro: 1 a lo largo de su eje desde su primer punto, 2 hacia arriba y 3 a su derecha; un momento positivo tracciona su cara izquierda (−3). Campos suavizados (SPR) en los nudos de cada lámina.";

export interface OpcionesCampoMuro {
  envolvente?: Envolvente;
  escala?: EscalaMapa;
}

const envDe = (conjunto: ConjuntoCombinaciones, op: OpcionesCampoMuro): Envolvente | null => (op.envolvente && conjunto.factores.length > 1 ? op.envolvente : null);

const textoComb = (conjunto: ConjuntoCombinaciones, env: Envolvente | null, k0: number, comb: string) => (env ? `envolvente ${env === "max" ? "máxima" : "mínima"} de ${conjunto.descripcion} (${conjunto.factores.length})` : `combinación ${conjunto.etiquetas[k0] ?? comb}`);

/** El muro desarrollado con el mapa de un campo. */
export function vistaMuroCampo(r: ResultadosRender, muro: string, campo: CampoMuro, conjunto: ConjuntoCombinaciones, d: DatosVista, op: OpcionesCampoMuro = {}): Escena {
  const f = r.q.fisico;
  const c = r.c;
  const w = (f.muros ?? []).find((x) => x.id === muro);
  const u = UNIDADES_CAMPO[campo];
  if (!w) return { titulo: d.nombre ?? "Proyecto", cabecera: [`Muro ${muro}: no existe`], primitivas: [], leyenda: [], notas: [`El muro ${muro} no está en el modelo.`], extremos: [], caja: [0, 0, 1, 1] };
  const g = desarrollo(f, w);
  const env = envDe(conjunto, op);
  const { lams, k0, comb } = valoresMuros(r, (l) => c.mapeo.laminas?.[l]?.muro === muro, campo, conjunto, env);
  const proyectar = (l: number): [Vec2, Vec2, Vec2, Vec2] => {
    const ns = c.modelo.laminas![l]!.nudos.map((n) => c.modelo.nudos[n]!);
    const s = g.sDe(ns.map((n) => [n.x, n.y]));
    return ns.map((n, i): Vec2 => [s[i]!, n.z]) as [Vec2, Vec2, Vec2, Vec2];
  };
  const m = mapaMuros(r, lams, proyectar, campo, conjunto, env, comb, op.escala);
  const notas = [...m.notas];
  if (!lams.length) notas.push("El muro no tiene láminas con resultados.");
  else if (m.sinMapa) notas.push(`${m.sinMapa} láminas sin mapa (gris).`);
  notas.push(NOTA_DESARROLLO, `${CORTO_CAMPO_MURO[campo]}: ${QUE_CAMPO_MURO[campo]}.`, NOTA_EJES);
  if (env) notas.push(`Envolvente ${env === "max" ? "máxima" : "mínima"} de las ${conjunto.factores.length} combinaciones de ${conjunto.descripcion}: en cada nudo, la de ${env === "max" ? "mayor" : "menor"} valor.`);
  else if (conjunto.factores.length > 1) notas.push(`Combinación ${comb}: la del mayor |valor| en el muro de las ${conjunto.factores.length} de ${conjunto.descripcion}.`);
  return {
    titulo: d.nombre ?? "Proyecto",
    cabecera: [`Muro ${muro} desarrollado`, `Vista: ${CORTO_CAMPO_MURO[campo]} (${u}), ${QUE_CAMPO_MURO[campo]}; ${textoComb(conjunto, env, k0, comb)}`, `Huella ${d.huella.slice(0, 12)}`],
    primitivas: [...g.fondo, ...m.primitivas, ...g.encima],
    leyenda: m.leyenda,
    tituloLeyenda: `${CORTO_CAMPO_MURO[campo]} · ${u}`,
    notas,
    extremos: m.extremos,
    caja: cajaDe([...g.puntos, ...m.puntos]),
    ...(m.mapa ? { mapa: m.mapa } : {}),
  };
}

/** El valor que representa una lámina: el de mayor |valor| de sus nudos o, en una envolvente, su máximo o su mínimo. */
function representativo(x: LaminaValores, env: Envolvente | null): { v: number; a: number } {
  let a = 0;
  for (let i = 1; i < 4; i++) {
    const [vi, va] = [x.v[i]!, x.v[a]!];
    if (env === "max" ? vi > va : env === "min" ? vi < va : Math.abs(vi) > Math.abs(va)) a = i;
  }
  return { v: x.v[a]!, a };
}

/** El extremo de un campo en un muro (el de mayor |valor|, o el máximo o el mínimo en una envolvente), con su combinación. */
export function extremoCampoMuro(r: ResultadosRender, muro: string, campo: CampoMuro, conjunto: ConjuntoCombinaciones, op: OpcionesCampoMuro = {}): { v: number; comb: string } | null {
  const env = envDe(conjunto, op);
  const { lams, comb } = valoresMuros(r, (l) => r.c.mapeo.laminas?.[l]?.muro === muro, campo, conjunto, env);
  let mejor: { v: number; comb: string } | null = null;
  for (const x of lams) {
    if (x.v.some(Number.isNaN)) continue;
    const { v, a } = representativo(x, env);
    if (!mejor || (env === "max" ? v > mejor.v : env === "min" ? v < mejor.v : Math.abs(v) > Math.abs(mejor.v))) mejor = { v, comb: x.comb ? (conjunto.nombres[x.comb[a]!] ?? "") : comb };
  }
  return mejor;
}

/** La planta con los muros que llegan a ella coloreados a lo largo por un campo. */
export function vistaMurosPlantaCampo(r: ResultadosRender, planta: string, campo: CampoMuro, conjunto: ConjuntoCombinaciones, d: DatosVista, op: OpcionesCampoMuro = {}): Escena {
  const c = r.c;
  const pl = new PlantaFisica(r.q.fisico, planta);
  const u = UNIDADES_CAMPO[campo];
  const P: Primitiva[] = [...fondoModelo(pl, { atenuado: true }).primitivas];
  const notas: string[] = [];
  const extremos: ExtremoRotulado[] = [];
  const env = envDe(conjunto, op);
  const espesor = new Map(pl.muros().map(({ m }) => [m.id, m.espesor]));
  const deLaPlanta = new Set(r.laminas(planta, "muros").laminas.filter((l) => espesor.has(c.mapeo.laminas?.[l]?.muro ?? "")));
  const { lams, k0, comb } = valoresMuros(r, (l) => deLaPlanta.has(l), campo, conjunto, env);
  // Cada columna de láminas (el mismo trozo de eje en planta), con su valor extremo
  const columnas = new Map<string, { muro: string; huella: Vec2[]; v: number; comb: string }>();
  for (const x of lams) {
    if (x.v.some(Number.isNaN)) continue;
    const lam = c.modelo.laminas![x.l]!;
    const muro = c.mapeo.laminas![x.l]!.muro!;
    const ns = lam.nudos.map((n) => c.modelo.nudos[n]!);
    const e1 = lam.eje1 ?? [1, 0, 0];
    const t = ns.map((n) => n.x * e1[0]! + n.y * e1[1]!);
    const [ia, ib] = [t.indexOf(Math.min(...t)), t.indexOf(Math.max(...t))];
    const [A, B]: Vec2[] = [
      [ns[ia]!.x, ns[ia]!.y],
      [ns[ib]!.x, ns[ib]!.y],
    ];
    const clave = `${muro}:${A.map((z) => z.toFixed(3)).join(",")}:${B.map((z) => z.toFixed(3)).join(",")}`;
    const { v, a } = representativo(x, env);
    const cb = x.comb ? (conjunto.nombres[x.comb[a]!] ?? "") : comb;
    const hay = columnas.get(clave);
    if (hay && !(env === "max" ? v > hay.v : env === "min" ? v < hay.v : Math.abs(v) > Math.abs(hay.v))) continue;
    const e = (espesor.get(muro) ?? 0.2) / 2;
    const [nx, ny] = [-e1[1]! * e, e1[0]! * e];
    columnas.set(clave, {
      muro,
      huella: [
        [A[0] + nx, A[1] + ny],
        [B[0] + nx, B[1] + ny],
        [B[0] - nx, B[1] - ny],
        [A[0] - nx, A[1] - ny],
      ],
      v,
      comb: cb,
    });
  }
  const cols = [...columnas.values()];
  let leyenda: EntradaLeyenda[] = [];
  let mapa: Escena["mapa"];
  if (cols.length) {
    const vmin = Math.min(...cols.map((x) => x.v));
    const vmax = Math.max(...cols.map((x) => x.v));
    let lm = limitesMapa(vmin, vmax, op.escala ?? {}, null);
    if ("error" in lm) {
      notas.push(`Escala no válida (${lm.error}): se dibuja la completa.`);
      lm = limitesMapa(vmin, vmax) as LimitesMapa;
    }
    const colores = coloresBandas(lm.L, { abajo: lm.fueraAbajo, arriba: lm.fueraArriba });
    for (const x of cols) P.push({ tipo: "poligono", anillos: [x.huella], estilo: "isobanda", relleno: colores[bandaDe(lm.L, x.v)]!, objeto: x.muro });
    for (const x of cols) P.push({ tipo: "linea", puntos: [...x.huella, x.huella[0]!], estilo: "atenuado-linea", objeto: x.muro });
    leyenda = leyendaDe(lm.L, colores, lm);
    const nb = lm.L.length - 1;
    mapa = { limites: lm.L.slice(lm.fueraAbajo ? 1 : 0, lm.fueraArriba ? nb : nb + 1), paso: lm.paso, fueraAbajo: lm.fueraAbajo, fueraArriba: lm.fueraArriba, picos: false, minimo: vmin, maximo: vmax, ...(env ? { envolvente: env } : { combinacion: comb }) };
    for (const cual of env === "min" ? ["min"] : env === "max" ? ["max"] : ["max", "min"]) {
      const x = cols.reduce((a, b) => ((cual === "max" ? b.v > a.v : b.v < a.v) ? b : a), cols[0]!);
      if (cual === "max" ? x.v <= 0 && env !== "max" : x.v >= 0 && env !== "min") continue;
      const p: Vec2 = [(x.huella[0]![0] + x.huella[2]![0]) / 2, (x.huella[0]![1] + x.huella[2]![1]) / 2];
      const dy = cual === "max" ? -10 : 20;
      P.push({ tipo: "marca", p, forma: "circulo", radio: 6, estilo: cual === "max" ? "extremo-maximo" : "extremo-minimo", objeto: x.muro });
      P.push({ tipo: "texto", p, texto: `${cual === "max" ? "máx." : "mín."} ${rotulo(x.v)} ${u} · ${x.muro}`, tamano: 13, negrita: true, dx: 9, dy, fondo: true, prioridad: 100, alternativas: [{ dx: -9, dy, ancla: "fin" }], objeto: x.muro });
      extremos.push({ que: `${cual === "max" ? "Máximo" : "Mínimo"} de ${CORTO_CAMPO_MURO[campo]}`, valor: x.v, unidad: u, objeto: x.muro, punto: p, comb: x.comb });
    }
  } else notas.push("Ningún muro llega a esta planta.");
  notas.push(`Cada muro, a lo largo: en cada columna de elementos, el valor extremo de ${CORTO_CAMPO_MURO[campo]} (${QUE_CAMPO_MURO[campo]}) en la altura de la planta. El mapa entero, en el alzado y en el 3D.`, NOTA_EJES);
  return {
    titulo: d.nombre ?? "Proyecto",
    cabecera: cabecera(pl, `Vista: muros, ${CORTO_CAMPO_MURO[campo]} (${u}); ${textoComb(conjunto, env, k0, comb)}`, d),
    primitivas: P,
    leyenda,
    tituloLeyenda: `${CORTO_CAMPO_MURO[campo]} · ${u}`,
    notas,
    extremos,
    caja: caja(pl),
    ...(mapa ? { mapa } : {}),
  };
}
