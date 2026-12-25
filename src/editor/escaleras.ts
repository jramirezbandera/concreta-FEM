/**
 * Poner una escalera en el modelo (ES3, `docs/fem3d/escaleras.md` §12): la herramienta «Escalera» da su
 * arranque, hacia dónde sube y a qué lado queda, y de aquí sale la escalera entera, con sus peldaños
 * repartidos, y en el mismo paso el hueco en cada forjado que cruza, con sus zunchos.
 *
 * Puro: sin IO.
 */
import { calcularEscalera, LIMITES_SUA } from "../compilador/escaleras.ts";
import type { ApoyoRellano, BordeEscalera, Escalera, Losa, Material, ModeloFisico, PanoUnidireccional, Vec2 } from "../compilador/fisico.ts";
import { nivelesEscalera, plantaEscalera } from "../compilador/plantaEscalera.ts";
import { distanciaABorde, puntoEnPoligono } from "../compilador/poligonos.ts";
import type { ObraProyecto } from "../agente/obra.ts";
import { materialPorId, materialPropuesto, MATERIALES_TIPICOS } from "./gestores.ts";
import type { Operacion } from "./operaciones.ts";
import type { Objeto } from "./referencias.ts";
import { idNuevo } from "./tablas.ts";
import { operacionVigasBorde, proponerVigasBorde } from "./vigasBorde.ts";

/** Lo de Propiedades con la herramienta activa. Lo que falta, por defecto (`conDefecto`). */
export interface PlantillaEscalera {
  forma?: Escalera["forma"];
  desde?: string;
  hasta?: string;
  ancho?: number;
  ojo?: number;
  /** Largo del rellano, m; por defecto, el ancho. */
  meseta?: number;
  huella?: number;
  /** Las tabicas de cada tramo; sin ellas, se reparten según la altura. */
  tabicas?: readonly number[];
  canto?: number;
  material?: string;
  /** Una recta, con un rellano en medio aunque no haga falta. */
  partida?: boolean;
  en?: ApoyoRellano["en"];
  apoyo?: ApoyoRellano["apoyo"];
  /** El murete: su espesor y su material. */
  espesor?: number;
  materialMurete?: string;
  muros?: readonly string[];
  pilares?: readonly string[];
  b?: number;
  h?: number;
  solado?: number;
  uso?: number;
  izquierdo?: BordeEscalera;
  derecho?: BordeEscalera;
  deslizante?: boolean;
  restringida?: boolean;
  /** Abrir el hueco en los forjados que cruza (por defecto, sí) y ponerle zunchos (por defecto, sí). */
  hueco?: boolean;
  zunchos?: boolean;
}

/** El alto con que se reparten los peldaños: el mayor que vale sin ascensor (DB SUA 1, 4.2.1). */
export const TABICA_MAXIMA = LIMITES_SUA.general.tabicaPublico;
/** Los anchos y demás medidas con que empieza la herramienta. */
export const ESCALERA_DEFECTO = { forma: "U", ancho: 1, ojo: 0.1, huella: 0.28, canto: 0.16, solado: 1, uso: 3, espesor: 0.12, b: 0.25, h: 0.35 } as const;
/** El material del murete si el modelo no tiene ninguna fábrica: el típico de ladrillo. */
export const MURETE_DEFECTO = "LP-fk4";

export const fabricas = (m: ModeloFisico): { material: Material; nuevo: boolean }[] => {
  const suyas = m.materiales.filter((x) => x.tipo === "fabrica");
  return [...suyas.map((material) => ({ material, nuevo: false })), ...MATERIALES_TIPICOS.filter((x) => x.tipo === "fabrica" && !m.materiales.some((y) => y.id === x.id)).map((material) => ({ material, nuevo: true }))];
};

/** Las plantas entre las que va: por defecto, de la más baja a la de la vista (desde la más baja, hasta la más alta). */
export function plantasEscalera(m: ModeloFisico, planta: string, t: PlantillaEscalera): { desde: string; hasta: string } | { error: string } {
  const i = (id: string | undefined) => m.plantas.findIndex((p) => p.id === id);
  const n = m.plantas.length;
  if (n < 2) return { error: "Una escalera sube de una planta a otra, y el modelo sólo tiene una." };
  const desde = i(t.desde) >= 0 ? t.desde! : m.plantas[n - 1]!.id;
  const hasta = i(t.hasta) >= 0 ? t.hasta! : i(planta) < i(desde) && i(planta) >= 0 ? planta : m.plantas[0]!.id;
  if (i(hasta) >= i(desde)) return { error: `La escalera sube de ${desde} a ${hasta}: la de arriba tiene que estar por encima. Cámbielas en Propiedades.` };
  return { desde, hasta };
}

/**
 * Los peldaños de cada tramo para una altura de planta (la mayor de las que sube): los menos que dejan la
 * tabica en 17,5 cm. Una recta se parte si su tramo sube más de lo que admite el DB SUA; en U, los dos
 * tramos iguales, para que la llegada quede en la línea del arranque.
 */
export function repartirTabicas(altura: number, forma: Escalera["forma"], o: { max?: number; partida?: boolean } = {}): number[] {
  const n = Math.max(2, Math.ceil(altura / (o.max ?? TABICA_MAXIMA) - 1e-9));
  if (forma === "recta" && !o.partida && altura <= LIMITES_SUA.general.tramoPublico + 1e-9) return [n];
  const par = forma === "U" && n % 2 ? n + 1 : n;
  const a = Math.max(2, Math.ceil(par / 2));
  return [a, Math.max(2, par - a)];
}

/** Lo que sale de la plantilla sin lo que dan los clics (dónde y hacia dónde); o qué le falta. */
export function datosEscalera(m: ModeloFisico, planta: string, t: PlantillaEscalera, obra?: ObraProyecto): { e: Omit<Escalera, "id" | "inicio" | "direccion" | "giro">; materiales: Material[] } | { error: string } {
  const pl = plantasEscalera(m, planta, t);
  if ("error" in pl) return pl;
  const ns = nivelesEscalera(m, pl);
  if (ns.length < 2) return { error: `Falta la altura de alguna planta entre ${pl.desde} y ${pl.hasta}.` };
  const D = ESCALERA_DEFECTO;
  const forma = t.forma ?? D.forma;
  const altura = Math.max(...ns.slice(1).map((x, i) => x.z - ns[i]!.z));
  const tabicas = t.tabicas ?? repartirTabicas(altura, forma, { max: t.restringida ? LIMITES_SUA.restringida.tabicaMax : TABICA_MAXIMA, ...(t.partida ? { partida: true } : {}) });
  const idMaterial = materialPorId(m, t.material ?? "") ? t.material! : materialPropuesto(m, "hormigon", obra?.materiales?.forjados);
  const nuevos: Material[] = [];
  const usar = (id: string) => {
    const x = materialPorId(m, id);
    if (x?.nuevo && !nuevos.some((y) => y.id === id)) nuevos.push(x.material);
    return x?.material;
  };
  if (usar(idMaterial)?.tipo !== "hormigon") return { error: "Elija en Propiedades el hormigón de la escalera." };
  let rellano: ApoyoRellano | undefined;
  if (tabicas.length === 2) {
    const en = forma === "L" ? "fondo" : (t.en ?? "fondo");
    const apoyo = t.apoyo ?? "murete";
    if (apoyo === "murete") {
      const id = t.materialMurete && materialPorId(m, t.materialMurete) ? t.materialMurete : (fabricas(m)[0]?.material.id ?? MURETE_DEFECTO);
      if (!usar(id)) return { error: "Elija en Propiedades el material del murete." };
      rellano = { en, apoyo, espesor: t.espesor ?? D.espesor, material: id };
    } else if (apoyo === "muro") {
      const muros = (t.muros ?? []).filter((x) => m.muros?.some((w) => w.id === x));
      if (!muros.length) return { error: "Elija en Propiedades el muro en que apoya el rellano." };
      rellano = { en, apoyo, muros };
    } else {
      const ps = (t.pilares ?? []).filter((x) => m.pilares?.some((w) => w.id === x));
      if (ps.length !== 2 || ps[0] === ps[1]) return { error: "Elija en Propiedades los dos pilares entre los que va la viga del rellano." };
      rellano = { en: en === "lados" ? "fondo" : en, apoyo, pilares: [ps[0]!, ps[1]!], b: t.b ?? D.b, h: t.h ?? D.h };
    }
  }
  const bordes = { ...(t.izquierdo ? { izquierdo: t.izquierdo } : {}), ...(t.derecho ? { derecho: t.derecho } : {}) };
  return {
    materiales: nuevos,
    e: {
      desde: pl.desde, hasta: pl.hasta, forma, ancho: t.ancho ?? D.ancho, huella: t.huella ?? D.huella, tabicas: [...tabicas],
      ...(tabicas.length === 2 && forma !== "L" && t.meseta ? { meseta: t.meseta } : {}),
      ...(forma === "U" && (t.ojo ?? D.ojo) > 0 ? { ojo: t.ojo ?? D.ojo } : {}),
      canto: t.canto ?? D.canto, material: idMaterial, ...(rellano ? { rellano } : {}), solado: t.solado ?? D.solado, uso: t.uso ?? D.uso,
      ...(Object.keys(bordes).length ? { bordes } : {}),
      ...(t.deslizante ? { deslizante: true } : {}), ...(t.restringida ? { restringida: true } : {}),
    },
  };
}

const r9 = (x: number) => Math.round(x * 1e9) / 1e9 + 0;

/**
 * La escalera con los tres puntos de la herramienta: `esquina`, la de fuera de su primer peldaño; `hacia`, un
 * punto hacia donde sube; `lado`, uno del lado en que queda (y hacia el que gira en una L o una U).
 */
export function situarEscalera(datos: Omit<Escalera, "id" | "inicio" | "direccion" | "giro">, esquina: Vec2, hacia: Vec2, lado: Vec2, ejes = 0): Omit<Escalera, "id"> | null {
  const [dx, dy] = [hacia[0] - esquina[0], hacia[1] - esquina[1]];
  if (!(Math.hypot(dx, dy) > 1e-6)) return null;
  let g = (Math.atan2(dy, dx) * 180) / Math.PI;
  // Casi según los ejes de la planta, según ellos
  const recto = ejes + 90 * Math.round((g - ejes) / 90);
  g = Math.abs(g - recto) < 1 ? recto : g;
  const direccion = r9((((Math.round(g * 1e6) / 1e6) % 360) + 360) % 360);
  const a = (direccion * Math.PI) / 180;
  const n: Vec2 = [-Math.sin(a), Math.cos(a)];
  const izquierda = (lado[0] - esquina[0]) * n[0] + (lado[1] - esquina[1]) * n[1] >= 0;
  const s = ((izquierda ? 1 : -1) * datos.ancho) / 2;
  return { ...datos, inicio: [r9(esquina[0] + s * n[0]), r9(esquina[1] + s * n[1])], direccion, ...(datos.forma !== "recta" ? { giro: izquierda ? "izquierda" : "derecha" } : {}) } as Omit<Escalera, "id">;
}

/** El modelo con unas operaciones de crear y cambiar puestas, sin comprobarlas (para calcular las siguientes). */
function con(m: ModeloFisico, ops: readonly Operacion[]): ModeloFisico {
  const r = { ...m } as unknown as Record<string, Objeto[]>;
  const poner = (o: Operacion) => {
    if (o.op === "lote") o.operaciones.forEach(poner);
    else if (o.op === "crear") r[o.coleccion] = [...(r[o.coleccion] ?? []), o.objeto];
    else if (o.op === "cambiar") r[o.coleccion] = (r[o.coleccion] ?? []).map((x) => (x.id === o.id ? o.objeto : x));
  };
  ops.forEach(poner);
  return r as unknown as ModeloFisico;
}

/** El hueco de la escalera en los forjados de una planta: las operaciones, o por qué no se abre (null, si ya está abierto o no hay forjado). */
function abrirHueco(m: ModeloFisico, planta: string, huella: readonly Vec2[], zunchos: boolean): { ops: Operacion[]; nota?: string } | { aviso: string } | null {
  const T = 0.02;
  const tocan = [...(m.losas ?? []).map((f) => ({ f: f as Losa | PanoUnidireccional, coleccion: "losas" as const })), ...(m.panos ?? []).map((f) => ({ f: f as Losa | PanoUnidireccional, coleccion: "panos" as const }))].filter(({ f }) => f.planta === planta);
  const centro: Vec2 = [huella.reduce((s, p) => s + p[0], 0) / huella.length, huella.reduce((s, p) => s + p[1], 0) / huella.length];
  const dentro = (p: Vec2, an: readonly Vec2[]) => puntoEnPoligono(p, an as Vec2[]) || distanciaABorde(p, an as Vec2[]) <= T;
  const suyo = tocan.find(({ f }) => huella.every((p) => dentro(p, f.contorno as Vec2[])));
  if (!suyo) {
    const alguno = tocan.some(({ f }) => puntoEnPoligono(centro, f.contorno as Vec2[]) || huella.some((p) => puntoEnPoligono(p, f.contorno as Vec2[])));
    return alguno ? { aviso: `En ${planta} no se ha abierto el hueco: la escalera no cae entera en un solo forjado. Ábralo con Hueco o corrigiendo su contorno.` } : null;
  }
  const { f, coleccion } = suyo;
  const huecos = (f.huecos ?? []) as Vec2[][];
  if (huecos.some((h) => huella.every((p) => dentro(p, h)))) return null;
  if (huella.some((p) => distanciaABorde(p, f.contorno as Vec2[]) <= T) || huecos.some((h) => huella.some((p) => dentro(p, h)) || h.some((p) => dentro(p, huella)))) return { aviso: `En ${planta} no se ha abierto el hueco: tocaría el borde u otro hueco de ${f.id}. Dibújelo con Hueco.` };
  const nuevo = { ...f, huecos: [...huecos, huella.map((p): Vec2 => [r9(p[0]), r9(p[1])])] };
  const ops: Operacion[] = [{ op: "cambiar", coleccion, id: f.id, objeto: nuevo as unknown as Objeto }];
  if (coleccion === "losas" && zunchos && !("cimentacion" in f && f.cimentacion)) {
    const m2 = con(m, ops);
    const p = proponerVigasBorde(m2, f.id, 0.3, (f as Losa).espesor, undefined, new Set([nuevo.huecos.length]));
    const z = "error" in p ? null : operacionVigasBorde(m2, p);
    if (z) ops.push(...(z.op === "lote" ? z.operaciones : [z]));
  }
  return { ops, ...(coleccion === "panos" ? { nota: `En ${planta} el hueco corta las viguetas de ${f.id}: dibuje las vigas que las recogen y la de la llegada de la escalera.` } : {}) };
}

export interface EscaleraNueva {
  id: string;
  operacion: Operacion;
  etiqueta: string;
  avisos: string[];
}

/** La operación que pone la escalera, con su hueco en cada forjado al que llega y los materiales que le falten al modelo. */
export function crearEscalera(m: ModeloFisico, sin: Omit<Escalera, "id">, t: PlantillaEscalera, materiales: readonly Material[] = []): EscaleraNueva {
  const id = idNuevo(m, "ES");
  const e = { id, ...sin } as Escalera;
  const ops: Operacion[] = materiales.map((x) => ({ op: "crear", coleccion: "materiales", objeto: x as unknown as Objeto }));
  const avisos: string[] = [];
  let abiertos = 0;
  if (t.hueco !== false) {
    const { huella } = plantaEscalera(e);
    for (const n of nivelesEscalera(m, e).slice(1)) {
      const r = abrirHueco(con(m, ops), n.id, huella, t.zunchos !== false);
      if (r && "aviso" in r) avisos.push(r.aviso);
      else if (r) {
        ops.push(...r.ops);
        if (r.nota) avisos.push(r.nota);
        abiertos++;
      }
    }
  }
  ops.push({ op: "crear", coleccion: "escaleras", objeto: e as unknown as Objeto });
  const c = calcularEscalera(con(m, ops), e);
  avisos.push(...(c.ok ? c.valor.avisos : c.problemas).map((x) => x.mensaje));
  return { id, operacion: { op: "lote", operaciones: ops }, etiqueta: `Escalera ${id}${abiertos ? ` y su hueco en ${abiertos} ${abiertos === 1 ? "forjado" : "forjados"}` : ""}`, avisos };
}
