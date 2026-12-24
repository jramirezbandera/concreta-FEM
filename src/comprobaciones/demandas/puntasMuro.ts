/**
 * CO4-9 (`docs/fem3d/comprobaciones.md` §8.63): las puntas libres de los muros que sostienen una losa, y
 * sus demandas de punzonamiento.
 *
 * En la punta de un muro la losa concentra su carga como en un pilar: casi toda la que deja en el
 * muro junto a ella entra por el nudo de la punta. La demanda es ésa, acumulada nudo a nudo desde la
 * punta (`Consultas.punzonamientoPunta`); hasta dónde cuenta y con qué perímetro depende del canto
 * útil, y lo decide la comprobación (`comprobar/puntaMuro.ts`).
 *
 * Fuera quedan las esquinas de los muros, los muros que nacen en la losa (que cargan sobre ella) y las
 * puntas en el mismo borde del forjado: la losa no las rodea, y lo que les llega es el cortante de las
 * franjas en la cara del muro (Losas). Estas últimas salen como «no se comprueba», con su motivo.
 */
import { conjuntoCombinaciones } from "../../agente/combinaciones.ts";
import { abacosDe } from "../../compilador/abacos.ts";
import type { Consultas, Respuesta } from "../../compilador/consultas.ts";
import type { Vec2 } from "../../compilador/fisico.ts";
import { ejesArmado } from "../../compilador/franjas.ts";
import { distanciaABorde, puntoEnPoligono } from "../../compilador/poligonos.ts";
import type { ExtremoMuro } from "../../compilador/punzonamiento.ts";
import type { Diagnostico } from "../../motor/diagnosticos.ts";
import { idPunta } from "../armado.ts";
import { SITUACIONES_ELU } from "./pilares.ts";
import { areaCargada, type AreaCargada, type DemandaPunzonamiento, type DemandasPunzonamiento, type SinUnionPunzonamiento } from "./punzonamiento.ts";

/** Una punta libre de un muro que sostiene la losa. */
export interface PuntaMuro {
  muro: string;
  extremo: ExtremoMuro;
  p: Vec2;
  /** La dirección del muro desde la punta hacia dentro, el largo de su primer tramo y su espesor, m. */
  u: Vec2;
  largo: number;
  espesor: number;
  /** En una maciza, siempre; en un reticular, si cae en un ábaco. */
  maciza: boolean;
}

/** «la punta del muro M2 en (13,40; 7,00)». */
export const nombrePunta = (muro: string, p: Vec2): string => `la punta del muro ${muro} en (${p[0].toFixed(2).replace(".", ",")}; ${p[1].toFixed(2).replace(".", ",")})`;

/** Los pilares que llegan a una planta: su punto y el radio que envuelve su sección (`demandas/losas.ts` usa el mismo). */
export function pilaresDePlanta(q: Consultas, planta: string): { id: string; p: Vec2; r: number }[] {
  const orden = new Map(q.fisico.plantas.map((x, i) => [x.id, i]));
  const k = orden.get(planta);
  if (k === undefined) return [];
  const r: { id: string; p: Vec2; r: number }[] = [];
  for (const p of q.fisico.pilares ?? []) {
    // Las plantas van de arriba abajo: el pilar va de `desde` (abajo) a `hasta` (arriba)
    const [a, b] = [orden.get(p.hasta), orden.get(p.desde)];
    if (a === undefined || b === undefined || k < a || k > b) continue;
    let diagonal = 0;
    for (const id of [p.seccion, ...(p.tramos ?? []).map((t) => t.seccion)]) {
      const sc = q.fisico.secciones.find((x) => x.id === id);
      if (sc?.forma === "rectangular") diagonal = Math.max(diagonal, Math.hypot(sc.b, sc.h));
      else if (sc?.forma === "circular") diagonal = Math.max(diagonal, sc.D);
    }
    r.push({ id: p.id, p: [p.x, p.y], r: p.fijo && p.fijo !== "centro" ? diagonal : diagonal / 2 });
  }
  return r;
}

/** Distancia de un punto a un segmento. */
const aSegmento = (p: Vec2, a: Vec2, b: Vec2): number => {
  const [ux, uy] = [b[0] - a[0], b[1] - a[1]];
  const l2 = ux * ux + uy * uy;
  const k = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * ux + (p[1] - a[1]) * uy) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - k * ux, p[1] - a[1] - k * uy);
};

/**
 * CO4-8: las puntas libres de los muros que llegan desde abajo a la planta de una losa y caen en ella (o en su
 * borde): los extremos de un muro abierto que no se juntan con otro muro ni acaban en un pilar.
 */
export function puntasMuros(q: Consultas, id: string): PuntaMuro[] {
  const losa = q.fisico.losas?.find((l) => l.id === id);
  if (!losa) return [];
  const orden = new Map(q.fisico.plantas.map((x, i) => [x.id, i]));
  const k = orden.get(losa.planta)!;
  // Las plantas van de arriba abajo: el muro sostiene la losa si arranca por debajo de ella y llega a ella
  const muros = (q.fisico.muros ?? []).filter((m) => orden.get(m.hasta)! <= k && orden.get(m.desde)! > k);
  if (!muros.length) return [];
  const pilares = pilaresDePlanta(q, losa.planta);
  const abacos = losa.reticular ? abacosDe(q.fisico, losa) : [];
  const r: PuntaMuro[] = [];
  for (const m of muros) {
    const n = m.puntos.length;
    for (const [extremo, i, propio, otro] of [
      ["inicio", 0, 0, 1],
      ["fin", n - 1, n - 2, n - 2],
    ] as const) {
      const p = m.puntos[i]!;
      const cerca = m.espesor / 2 + 1e-6;
      const junta = muros.some((o) => o.puntos.slice(1).some((b, j) => !(o === m && j === propio) && aSegmento(p, o.puntos[j]!, b) <= (o === m ? cerca : o.espesor / 2 + cerca)));
      if (junta || pilares.some((x) => Math.hypot(p[0] - x.p[0], p[1] - x.p[1]) <= x.r)) continue;
      const en = (g: readonly Vec2[]) => puntoEnPoligono(p, g as Vec2[]) || distanciaABorde(p, g as Vec2[]) <= cerca;
      const enHueco = (losa.huecos ?? []).some((h) => puntoEnPoligono(p, h as Vec2[]) && distanciaABorde(p, h as Vec2[]) > cerca);
      if (!en(losa.contorno) || enHueco) continue;
      const v = m.puntos[otro]!;
      const largo = Math.hypot(v[0] - p[0], v[1] - p[1]);
      r.push({ muro: m.id, extremo, p: [p[0], p[1]], u: [(v[0] - p[0]) / largo, (v[1] - p[1]) / largo], largo, espesor: m.espesor, maciza: !losa.reticular || abacos.some((g) => puntoEnPoligono(p, g as Vec2[]) || distanciaABorde(p, g as Vec2[]) <= 1e-6) });
    }
  }
  return r;
}

/** Las puntas de muro del proyecto que comprueba el punzonamiento: por muro, extremo y planta, con su losa. */
export function puntasDelProyecto(q: Consultas): { id: string; losa: string; planta: string; punta: PuntaMuro }[] {
  const r = new Map<string, { id: string; losa: string; planta: string; punta: PuntaMuro; delante: boolean }>();
  for (const l of q.fisico.losas ?? [])
    for (const punta of puntasMuros(q, l.id)) {
      const id = idPunta(punta.muro, punta.extremo);
      const clave = `${id}/${l.planta}`;
      // Dos losas en la misma punta (una junta sobre el muro): la que tiene delante
      const p: Vec2 = [punta.p[0] - 0.05 * punta.u[0], punta.p[1] - 0.05 * punta.u[1]];
      const delante = puntoEnPoligono(p, l.contorno);
      const ya = r.get(clave);
      if (!ya || (delante && !ya.delante)) r.set(clave, { id, losa: l.id, planta: l.planta, punta, delante });
    }
  const orden = new Map((q.fisico.muros ?? []).map((m, i) => [m.id, i]));
  return [...r.values()].map(({ delante: _d, ...x }) => x).sort((a, b) => orden.get(a.punta.muro)! - orden.get(b.punta.muro)! || (a.punta.extremo === b.punta.extremo ? 0 : a.punta.extremo === "inicio" ? -1 : 1));
}

/** Los ids de las puntas de muro con alguna losa (`<muro>:inicio`, `<muro>:fin`), en el orden de los muros. */
export const idsPuntas = (q: Consultas): string[] => [...new Set(puntasDelProyecto(q).map((x) => x.id))];

/** El área cargada de una punta: el espesor del muro y un largo `lado` desde ella; `ez`, hacia fuera del muro. */
export function areaPunta(p: Pick<PuntaMuro, "p" | "u" | "espesor" | "muro">, lado: number, contornos: readonly (readonly Vec2[])[], abacos: readonly (readonly Vec2[])[] | null): AreaCargada {
  const c: Vec2 = [p.p[0] + (p.u[0] * lado) / 2, p.p[1] + (p.u[1] * lado) / 2];
  const giro = (Math.atan2(-p.u[1], -p.u[0]) * 180) / Math.PI;
  return areaCargada(c, giro, { tipo: "rectangulo", h: lado, b: p.espesor }, `muro ${p.muro}`, "inferior", contornos, abacos);
}

/** La losa rodea la punta: hay forjado a más de medio espesor por delante de ella (si no, la punta está en el borde o en un hueco). */
function rodea(p: PuntaMuro, contornos: readonly (readonly Vec2[])[], huecos: readonly (readonly Vec2[])[]): boolean {
  const s = p.espesor / 2 + 1e-3;
  return [-0.45, 0, 0.45].some((f) => {
    const x: Vec2 = [p.p[0] - s * p.u[0] - f * p.espesor * p.u[1], p.p[1] - s * p.u[1] + f * p.espesor * p.u[0]];
    return contornos.some((c) => puntoEnPoligono(x, c)) && !huecos.some((h) => puntoEnPoligono(x, h));
  });
}

/** Las demandas de punzonamiento de las puntas de muro dadas (por su id o el de su muro; por defecto, todas). */
export function demandasPuntas(q: Consultas, ids?: readonly string[]): Respuesta<DemandasPunzonamiento> {
  const elegidas = puntasDelProyecto(q).filter((x) => !ids?.length || ids.includes(x.id) || ids.includes(x.punta.muro));
  const demandas: DemandaPunzonamiento[] = [];
  const sinUnion: SinUnionPunzonamiento[] = [];
  if (!elegidas.length) return { valido: true, valor: { demandas, sinUnion, combinaciones: 0 }, diagnosticos: [] };
  const elu = conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: [...SITUACIONES_ELU] });
  if (!elu.valido) return elu;
  const diagnosticos: Diagnostico[] = [...elu.diagnosticos];
  for (const { id, losa: idLosa, planta, punta } of elegidas) {
    const losa = q.fisico.losas!.find((l) => l.id === idLosa)!;
    const material = q.fisico.materiales.find((m) => m.id === losa.material);
    if (!material) continue;
    const dePlanta = q.fisico.losas!.filter((l) => l.planta === planta);
    const anchos = (q.mapeo.anchos ?? []).filter((x) => x.planta === planta);
    const contornos: (readonly Vec2[])[] = [...dePlanta.map((l) => l.contorno), ...anchos.map((x) => x.poligono)];
    const huecos = dePlanta.flatMap((l) => l.huecos ?? []);
    const abacos = losa.reticular ? [...abacosDe(q.fisico, losa)] : null;
    const lado = Math.min(punta.espesor, punta.largo);
    const area = areaPunta(punta, lado, contornos, abacos);
    const comun = { pilar: id, planta, losa: losa.id, espesor: losa.espesor, reticular: losa.reticular !== undefined, ejes: ejesArmado(losa) };
    const nombre = nombrePunta(punta.muro, punta.p);
    const no = (motivo: string, vigas: string[]) => void sinUnion.push({ ...comun, area, vigas, motivo, punta });
    if (!rodea(punta, contornos, huecos)) {
      no(`${nombre} está en el borde del forjado: la losa no la rodea y no hay punzonamiento que comprobar. Lo que le llega es el cortante de la losa en las caras del muro, que se comprueba con sus franjas (Losas)`, []);
      continue;
    }
    const r = q.punzonamientoPunta(punta.muro, punta.extremo, losa.id, lado, elu.valor.factores);
    if (!r.valido) return r;
    if (!r.valor?.acumulado.length) {
      no(`la losa ${losa.id} no le pasa nada a ${nombre}, así que no hay punzonamiento que comprobar`, r.valor?.vigas ?? []);
      continue;
    }
    const acumulado = r.valor.acumulado.map((x) => ({
      s: x.s,
      combos: x.combos.map((c, i) => ({ nombre: elu.valor.nombres[i]!, Fz: c.estatica[0]!, Mx: 0, My: 0, aFz: c.sismo[0]!, aMx: 0, aMy: 0, FzVigasPlanas: c.estatica[1]! })),
    }));
    demandas.push({
      ...comun,
      material,
      cimentacion: losa.cimentacion !== undefined,
      punto: area.c,
      areas: { inferior: area },
      contornos,
      huecos,
      abacos,
      vigasPlanas: r.valor.vigasPlanas,
      vigas: r.valor.vigas,
      // (los de la punta hasta el último nudo; los que cuentan los elige la comprobación, con su canto útil)
      combos: acumulado[acumulado.length - 1]!.combos,
      punta: { ...punta, acumulado },
    });
  }
  return { valido: true, valor: { demandas, sinUnion, combinaciones: elu.valor.factores.length }, diagnosticos };
}
