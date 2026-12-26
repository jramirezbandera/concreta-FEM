/**
 * Poner una escalera en el modelo (ES3, `docs/fem3d/escaleras.md` §12): la herramienta «Escalera» da su
 * arranque, hacia dónde sube y a qué lado queda, y de aquí sale la escalera entera, con sus peldaños
 * repartidos, y en el mismo paso el hueco en cada forjado que cruza, con sus zunchos.
 *
 * Puro: sin IO.
 */
import { alEjeDe, calcularEscalera, LIMITES_SUA, llegaMuro } from "../compilador/escaleras.ts";
import type { ApoyoRellano, BordeEscalera, Escalera, Losa, Material, ModeloFisico, PanoUnidireccional, Vec2 } from "../compilador/fisico.ts";
import { enEsquina, enTramos, escaleraDelPiso, lineasRellano, nivelesEscalera, pisosEscalera, plantaEscalera, quietoElArranque, sePuedeDibujar } from "../compilador/plantaEscalera.ts";
import { distanciaABorde, puntoEnPoligono } from "../compilador/poligonos.ts";
import type { ObraProyecto } from "../agente/obra.ts";
import { materialPorId, materialPropuesto, MATERIALES_TIPICOS } from "./gestores.ts";
import type { Operacion } from "./operaciones.ts";
import type { Objeto } from "./referencias.ts";
import { abrirConBrochales, aEscuadra, brochalesDe, familiaDePano } from "./brochales.ts";
import { idNuevo } from "./tablas.ts";
import { ALCANCE_ZUNCHO, operacionVigasBorde, proponerVigasBorde, zunchosHastaSuApoyo } from "./vigasBorde.ts";

/** Lo de Propiedades con la herramienta activa. Lo que falta, por defecto (`conDefecto`). */
export interface PlantillaEscalera {
  /** De qué es; por defecto, `tipoPropuesto`. De madera y metálica, ligeras: no se comprueban (`escaleras.md` §17). */
  tipo?: TipoEscalera;
  /** Una ligera: lo que pesan su estructura y sus peldaños, kN/m² en planta. */
  peso?: number;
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
  /** Por defecto, `proponeDeslizar`. */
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
export type TipoEscalera = "hormigon" | "madera" | "acero";
/**
 * Una ligera: el canto de sus zancas, m, y lo que pesa, kN/m² en planta. Son estimaciones para empezar, no de norma: dos zancas de 5 × 25 cm con
 * peldaños de tabla, y dos UPN 200 con peldaños de chapa. Manda lo que diga quien la fabrica.
 */
export const LIGERA_DEFECTO = { canto: 0.25, peso: { madera: 0.5, acero: 1 }, solado: 0 } as const;

/** De qué son los forjados de una planta: `hormigon` si hay una losa o un paño de hormigón. */
function forjadosDe(m: ModeloFisico, planta: string): Set<string> {
  return new Set([...(m.losas ?? []).filter((l) => l.planta === planta).map(() => "hormigon"), ...(m.panos ?? []).filter((p) => p.planta === planta).map((p) => familiaDePano(m, p) as string)]);
}

/** De qué se propone una escalera que llega a esa planta: de madera si lo son todos sus forjados; si no, de hormigón. */
export function tipoPropuesto(m: ModeloFisico, hasta: string): TipoEscalera {
  const f = forjadosDe(m, hasta);
  return f.size === 1 && f.has("madera") ? "madera" : "hormigon";
}

/** Si a una escalera de hormigón se le propone la junta en su llegada: la estructura o los forjados a los que llega son de madera o de acero, y no tienen con qué sujetarla. */
export function proponeDeslizar(m: ModeloFisico, hasta: string): boolean {
  const f = forjadosDe(m, hasta);
  if (f.size && !f.has("hormigon")) return true;
  const de = (m.pilares ?? []).map((p) => m.materiales.find((x) => x.id === m.secciones.find((s) => s.id === p.seccion)?.material)?.tipo);
  return de.length > 0 && de.every((x) => x === "acero" || x === "madera");
}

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
 * tramos iguales, y en C el primero y el último, para que la llegada quede en la línea del arranque.
 */
export function repartirTabicas(altura: number, forma: Escalera["forma"], o: { max?: number; partida?: boolean } = {}): number[] {
  const n = Math.max(2, Math.ceil(altura / (o.max ?? TABICA_MAXIMA) - 1e-9));
  if (forma === "recta" && !o.partida && altura <= LIMITES_SUA.general.tramoPublico + 1e-9) return [n];
  if (forma === "C") return enTramos(Math.max(6, n), 3);
  const par = forma === "U" && n % 2 ? n + 1 : n;
  const a = Math.max(2, Math.ceil(par / 2));
  return [a, Math.max(2, par - a)];
}

/**
 * Los peldaños de cada subida, con sus alturas (m) de abajo arriba: `tabicas`, los de la más alta (`dadas`, o repartidos), y
 * en `pisos`, los de las que necesitan otros para que la tabica quede igual que en ésa, como mucho.
 */
export function repartirPisos(e: Pick<Escalera, "forma" | "rellano">, altos: readonly { arriba: string; alto: number }[], o: { max?: number; partida?: boolean; dadas?: readonly number[] } = {}): Pick<Escalera, "tabicas" | "pisos"> {
  const mayor = Math.max(...altos.map((x) => x.alto));
  const max = o.max ?? TABICA_MAXIMA;
  let tabicas = o.dadas ?? repartirTabicas(mayor, e.forma, { max, ...(o.partida ? { partida: true } : {}) });
  const total = tabicas.reduce((a, b) => a + b, 0);
  const cuantas = (alto: number) => Math.max(2 * tabicas.length, Math.ceil(alto / (o.dadas ? mayor / total : max) - 1e-9));
  const menor = Math.min(...altos.map((x) => cuantas(x.alto)));
  const quieto = tabicas.length > 1 && quietoElArranque(e);
  // Con todos menos el último iguales en todas, el último tiene que quedarse con tres por lo menos en la más baja
  if (quieto && !o.dadas && menor < total) {
    const antes = tabicas.slice(0, -1);
    const fijas = Math.max(3 * antes.length, Math.min(antes.reduce((a, b) => a + b, 0), menor - 3));
    tabicas = [...enTramos(fijas, antes.length), total - fijas];
  }
  const primeras = tabicas.slice(0, -1);
  const sinUltimo = primeras.reduce((a, b) => a + b, 0);
  const pisos = altos.flatMap(({ arriba, alto }) => {
    const n = cuantas(alto);
    const suyas = tabicas.length < 2 ? [n] : quieto ? [...primeras, Math.max(2, n - sinUltimo)] : n >= total ? [...tabicas] : ((k) => [k, Math.max(2, (e.forma === "U" ? 2 * k : n) - k)])(Math.ceil(n / 2));
    return suyas.join() === tabicas.join() ? [] : [{ planta: arriba, tabicas: suyas }];
  });
  return { tabicas: [...tabicas], ...(pisos.length ? { pisos } : {}) };
}

/** Una escalera con sus peldaños repartidos según lo que sube de verdad en cada planta, de forjado a forjado. */
export function conPeldanos<T extends Omit<Escalera, "id">>(m: ModeloFisico, e: T, o: { max?: number; dadas?: readonly number[] } = {}): T {
  let r = e;
  // Los peldaños cambian dónde llega, y dónde llega puede cambiar lo que sube
  for (let i = 0; i < 3; i++) {
    const altos = pisosEscalera(m, { id: "", ...r } as Escalera).map((x) => ({ arriba: x.arriba, alto: x.z1 - x.z0 }));
    if (!altos.length || altos.some((x) => !(x.alto > 0.3))) return e;
    const { pisos: _, ...resto } = r;
    const n = { ...resto, ...repartirPisos(r, altos, { ...o, partida: r.tabicas.length > 1 }) } as T;
    if (JSON.stringify([n.tabicas, n.pisos]) === JSON.stringify([r.tabicas, r.pisos])) return n;
    r = n;
  }
  return r;
}

/** Lo que una planta mucho más baja les quita a los tramos que son iguales en todas, si es para mirarlo; null, si no. */
function plantaQueManda(m: ModeloFisico, e: Escalera, max: number | undefined): string | null {
  if (e.tabicas.length < 2 || !quietoElArranque(e)) return null;
  const pisos = pisosEscalera(m, e).map((x) => ({ ...x, alto: x.z1 - x.z0 }));
  const [menor, mayor] = [pisos.reduce((a, b) => (b.alto < a.alto ? b : a)), Math.max(...pisos.map((x) => x.alto))];
  const antes = e.tabicas.slice(0, -1);
  if (!(antes[0]! < repartirTabicas(mayor, e.forma, { ...(max ? { max } : {}), partida: true })[0]! - 1)) return null;
  const alto = menor.alto.toFixed(2).replace(".", ",");
  return `De ${menor.abajo} a ${menor.arriba} sólo sube ${alto} m, y ${antes.length > 1 ? "los dos primeros tramos son iguales" : "el primer tramo es igual"} en todas las plantas: ${antes.length > 1 ? "se quedan" : "se queda"} en ${antes.join(" + ")} tabicas.${menor === pisos[0] && pisos.length > 1 ? ` Si la escalera puede arrancar en ${menor.arriba}, elíjalo en «Desde».` : ""}`;
}

/** Lo que sale de la plantilla sin lo que dan los clics (dónde y hacia dónde); o qué le falta. */
export function datosEscalera(m: ModeloFisico, planta: string, t: PlantillaEscalera, obra?: ObraProyecto): { e: Omit<Escalera, "id" | "inicio" | "direccion" | "giro">; materiales: Material[] } | { error: string } {
  const pl = plantasEscalera(m, planta, t);
  if ("error" in pl) return pl;
  const ns = nivelesEscalera(m, pl);
  if (ns.length < 2) return { error: `Falta la altura de alguna planta entre ${pl.desde} y ${pl.hasta}.` };
  const D = ESCALERA_DEFECTO;
  const forma = t.forma ?? D.forma;
  const altos = ns.slice(1).map((x, i) => ({ arriba: x.id, alto: x.z - ns[i]!.z }));
  const en0 = enEsquina(forma) ? "fondo" : (t.en ?? "fondo");
  const { tabicas, pisos } = repartirPisos({ forma, rellano: { en: en0 } as ApoyoRellano }, altos, opcionesPeldanos(t));
  const tipo = t.tipo ?? tipoPropuesto(m, pl.hasta);
  const ligera = tipo !== "hormigon";
  // El elegido, si es de los suyos: al cambiar de tipo se propone otro
  const idMaterial = materialPorId(m, t.material ?? "")?.material.tipo === tipo || (!ligera && materialPorId(m, t.material ?? "")) ? t.material! : materialPropuesto(m, tipo, ligera ? undefined : obra?.materiales?.forjados);
  const nuevos: Material[] = [];
  const usar = (id: string) => {
    const x = materialPorId(m, id);
    if (x?.nuevo && !nuevos.some((y) => y.id === id)) nuevos.push(x.material);
    return x?.material;
  };
  if (usar(idMaterial)?.tipo !== tipo) return { error: `Elija en Propiedades ${ligera ? "el material" : "el hormigón"} de la escalera.` };
  let rellano: ApoyoRellano | undefined;
  if (tabicas.length > 1) {
    const en = en0;
    const apoyo = apoyoDe(t, forma, ligera);
    if (apoyo === "pies") rellano = { en, apoyo };
    else if (apoyo === "murete") {
      const id = t.materialMurete && materialPorId(m, t.materialMurete) ? t.materialMurete : (fabricas(m)[0]?.material.id ?? MURETE_DEFECTO);
      if (!usar(id)) return { error: "Elija en Propiedades el material del murete." };
      rellano = { en, apoyo, espesor: t.espesor ?? D.espesor, material: id };
    } else if (apoyo === "muro") {
      const muros = (t.muros ?? []).filter((x) => m.muros?.some((w) => w.id === x));
      // Sin elegirlos, los que toque el rellano (`murosDelRellano`, al ponerla)
      if (!muros.length && !m.muros?.length) return { error: "El modelo no tiene muros en que apoyar el rellano." };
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
      desde: pl.desde, hasta: pl.hasta, forma, ancho: t.ancho ?? D.ancho, huella: t.huella ?? D.huella, tabicas: [...tabicas], ...(pisos ? { pisos } : {}),
      ...(tabicas.length === 2 && !enEsquina(forma) && t.meseta ? { meseta: t.meseta } : {}),
      ...(forma === "U" && (t.ojo ?? D.ojo) > 0 ? { ojo: t.ojo ?? D.ojo } : {}),
      canto: t.canto ?? (ligera ? LIGERA_DEFECTO.canto : D.canto), material: idMaterial, ...(tipo !== "hormigon" ? { peso: t.peso ?? LIGERA_DEFECTO.peso[tipo] } : {}), ...(rellano ? { rellano } : {}), solado: t.solado ?? (ligera ? LIGERA_DEFECTO.solado : D.solado), uso: t.uso ?? D.uso,
      ...(Object.keys(bordes).length ? { bordes } : {}),
      ...(!ligera && (t.deslizante ?? proponeDeslizar(m, pl.hasta)) ? { deslizante: true } : {}), ...(t.restringida ? { restringida: true } : {}),
    },
  };
}

/** En qué apoya el rellano: lo elegido, si vale en esa escalera; si no, un murete o, en una ligera, pies derechos. */
export function apoyoDe(t: PlantillaEscalera, forma: Escalera["forma"], ligera: boolean): ApoyoRellano["apoyo"] {
  const porDefecto = ligera ? "pies" : "murete";
  // Una viga no puede ir por los dos bordes de fuera de una esquina
  if (t.apoyo === undefined || (t.apoyo === "viga" && enEsquina(forma)) || (t.apoyo === "pies" && !ligera)) return porDefecto;
  return t.apoyo;
}

/** Con qué se reparten los peldaños según la plantilla. */
export const opcionesPeldanos = (t: PlantillaEscalera): { max: number; partida?: boolean; dadas?: readonly number[] } => ({ max: t.restringida ? LIMITES_SUA.restringida.tabicaMax : TABICA_MAXIMA, ...(t.partida ? { partida: true } : {}), ...(t.tabicas ? { dadas: t.tabicas } : {}) });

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
    else if (o.op === "borrar") for (const k of ["vigas", "cargas"]) if (r[k]) r[k] = r[k].filter((x) => !o.ids.includes(x.id));
  };
  ops.forEach(poner);
  return r as unknown as ModeloFisico;
}

/** La escalera de cada una de sus subidas. */
const subidas = (m: ModeloFisico, e: Escalera): Escalera[] => (e.pisos ? nivelesEscalera(m, e).slice(1).map((x) => escaleraDelPiso(e, x.id)) : [e]);
/** Lo que ocupa la que llega a una planta: el hueco que necesita en su forjado. */
const huellaEn = (e: Escalera, planta: string): Vec2[] => plantaEscalera(escaleraDelPiso(e, planta)).huella;

/** Los muros junto a los que va el rellano por todos los bordes en que apoya; null si alguno se queda sin muro. */
export function murosDelRellano(m: ModeloFisico, e: Escalera): string[] | null {
  if (!e.rellano) return null;
  const r = subidas(m, e).flatMap((x) => lineasRellano(x)).map((l) => (m.muros ?? []).find((w) => llegaMuro(m, w, e.desde, e.hasta) && alEjeDe(w, l))?.id);
  return r.length && r.every((x) => x !== undefined) ? [...new Set(r as string[])] : null;
}

/**
 * El contorno de un hueco, con los lados que van junto a un muro de la planta llevados a su eje: el forjado se une al
 * muro por el eje, y un borde por su cara lo dejaría suelto (`losa/borde-en-muro`) o con un zuncho dentro del muro.
 */
function aEjesDeMuros(m: ModeloFisico, planta: string, huella: readonly Vec2[]): Vec2[] {
  const n = huella.length;
  const lados = huella.map((a, i) => {
    const b = huella[(i + 1) % n]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const w = (m.muros ?? []).filter((x) => llegaMuro(m, x, planta, planta)).map((x) => alEjeDe(x, [a, b])).find((x) => x !== null);
    const nn: Vec2 = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
    return { a, b, nn, d: w ? (w[0][0] - a[0]) * nn[0] + (w[0][1] - a[1]) * nn[1] : 0 };
  });
  // Cada vértice, corrido lo que se corren sus dos lados (que se cortan a escuadra)
  return huella.map((p, i) => {
    const [u, v] = [lados[(i + n - 1) % n]!, lados[i]!];
    return [r9(p[0] + u.d * u.nn[0] + v.d * v.nn[0]), r9(p[1] + u.d * u.nn[1] + v.d * v.nn[1])];
  });
}

/** Los bordes de la escalera que apoyan en el del hueco de una planta: el de la que llega y el de la que sale. */
function bordesEn(m: ModeloFisico, e: Escalera, planta: string): [Vec2, Vec2][] {
  const ns = nivelesEscalera(m, e);
  const sigue = ns[ns.findIndex((x) => x.id === planta) + 1];
  return [plantaEscalera(escaleraDelPiso(e, planta)).llegada, ...(sigue ? [plantaEscalera(escaleraDelPiso(e, sigue.id)).arranque] : [])];
}

/**
 * El hueco de la escalera en los forjados de una planta: las operaciones, o por qué no se abre (null, si ya está abierto o no hay forjado).
 * En una losa, justo el suyo, con zunchos; en un forjado de viguetas, por los ejes de sus brochales (`brochales.ts`). `seccion`, la
 * de los brochales que ya tenía.
 */
function abrirHueco(m: ModeloFisico, planta: string, e: Escalera, zunchos: boolean, seccion?: string): { ops: Operacion[]; notas: string[]; vigas: number } | { aviso: string } | null {
  const T = 0.02;
  const huella = huellaEn(e, planta);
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
  if (coleccion === "panos" && zunchos && aEscuadra(huella)) {
    const r = abrirConBrochales(m, f as PanoUnidireccional, huella, bordesEn(m, e, planta), seccion);
    return "error" in r ? { aviso: `En ${planta} no se ha abierto el hueco: ${r.error}. Dibújelo con Hueco.` } : { ops: r.ops, notas: r.avisos, vigas: r.brochales.length };
  }
  if (huella.some((p) => distanciaABorde(p, f.contorno as Vec2[]) <= T) || huecos.some((h) => huella.some((p) => dentro(p, h)) || h.some((p) => dentro(p, huella)))) return { aviso: `En ${planta} no se ha abierto el hueco: tocaría el borde del forjado u otro hueco. Dibújelo con Hueco.` };
  const nuevo = { ...f, huecos: [...huecos, aEjesDeMuros(m, planta, huella)] };
  const ops: Operacion[] = [{ op: "cambiar", coleccion, id: f.id, objeto: nuevo as unknown as Objeto }];
  if (coleccion === "losas" && zunchos && !("cimentacion" in f && f.cimentacion)) {
    const m2 = con(m, ops);
    const p = proponerVigasBorde(m2, f.id, 0.3, (f as Losa).espesor, undefined, new Set([nuevo.huecos.length]));
    const z = "error" in p ? null : operacionVigasBorde(m2, zunchosHastaSuApoyo(m2, p));
    if (z) ops.push(...(z.op === "lote" ? z.operaciones : [z]));
  }
  return { ops, vigas: ops.filter((o) => o.op === "crear" && o.coleccion === "vigas").length, notas: coleccion === "panos" ? [`En ${planta} el hueco corta las viguetas de ${f.id}: dibuje las vigas que las recogen y la de la llegada de la escalera.`] : [] };
}

export interface EscaleraNueva {
  id: string;
  operacion: Operacion;
  etiqueta: string;
  avisos: string[];
}

/** Los avisos de cada planta, y uno solo si varias dicen lo mismo. */
function porPlantas(xs: readonly { planta: string; aviso: string }[]): string[] {
  const que = (x: { planta: string; aviso: string }) => x.aviso.replace(`En ${x.planta} `, "");
  return [...new Set(xs.map(que))].map((q) => {
    const ps = xs.filter((x) => que(x) === q).map((x) => x.planta);
    return `En ${ps.length > 1 ? `${ps.slice(0, -1).join(", ")} y ${ps.at(-1)}` : ps[0]} ${q}`;
  });
}

/** La operación que pone la escalera, con su hueco en cada forjado al que llega y los materiales que le falten al modelo. */
export function crearEscalera(m: ModeloFisico, sin: Omit<Escalera, "id">, t: PlantillaEscalera, materiales: readonly Material[] = []): EscaleraNueva {
  const id = idNuevo(m, "ES");
  let e = { id, ...sin } as Escalera;
  const avisos: string[] = [];
  const manda = t.tabicas ? null : plantaQueManda(m, e, opcionesPeldanos(t).max);
  if (manda) avisos.push(manda);
  // Sin haber elegido en qué apoya el rellano, o con los muros sin decir: en los que toca
  const junto = !t.apoyo || (e.rellano?.apoyo === "muro" && !e.rellano.muros.length) ? murosDelRellano(m, e) : null;
  if (junto && e.rellano) {
    const de = e.rellano.apoyo === "murete" ? e.rellano.material : null;
    e = { ...e, rellano: { en: e.rellano.en, apoyo: "muro", muros: junto } };
    materiales = materiales.filter((x) => x.id !== de);
    if (!t.apoyo) avisos.push(`${e.forma === "C" ? "Los rellanos quedan junto a" : "El rellano queda junto a"} ${junto.join(" y ")} y ${e.forma === "C" ? "apoyan" : "apoya"} en él. Se cambia en Propiedades.`);
  }
  const ops: Operacion[] = materiales.map((x) => ({ op: "crear", coleccion: "materiales", objeto: x as unknown as Objeto }));
  let abiertos = 0;
  let brochales = 0;
  if (t.hueco !== false) {
    const cerrados: { planta: string; aviso: string }[] = [];
    for (const n of nivelesEscalera(m, e).slice(1)) {
      const r = abrirHueco(con(m, ops), n.id, e, t.zunchos !== false);
      if (r && "aviso" in r) cerrados.push({ planta: n.id, aviso: r.aviso });
      else if (r) {
        ops.push(...r.ops);
        avisos.push(...r.notas);
        abiertos++;
        if (r.ops.some((o) => o.op === "cambiar" && o.coleccion === "panos")) brochales += r.vigas;
      }
    }
    avisos.push(...porPlantas(cerrados));
  }
  ops.push({ op: "crear", coleccion: "escaleras", objeto: e as unknown as Objeto });
  const c = calcularEscalera(con(m, ops), e);
  // Lo que ya se ha dicho al abrir el hueco, una vez
  const lejos = avisos.some((x) => x.includes("acérquela hasta tocarla"));
  const dicho = (x: { codigo: string }) => (lejos && x.codigo === "escalera/sin-apoyo") || (x.codigo === "escalera/sin-hueco" && avisos.some((y) => y.includes("no se ha abierto el hueco")));
  avisos.push(...(c.ok ? c.valor.avisos : c.problemas).filter((x) => !dicho(x)).map((x) => x.mensaje));
  return { id, operacion: { op: "lote", operaciones: ops }, etiqueta: `Escalera ${id}${abiertos ? ` y su hueco en ${abiertos} ${abiertos === 1 ? "forjado" : "forjados"}${brochales ? `, con ${brochales} ${brochales === 1 ? "brochal" : "brochales"}` : ""}` : ""}`, avisos };
}

// ─── El hueco sigue a su escalera ───────────────────────────────────────────────────────────────

const mismoAnillo = (a: readonly Vec2[], b: readonly Vec2[]) => a.length === b.length && a.every((p) => b.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-6));
const mismaLinea = (a: readonly Vec2[], b: readonly Vec2[]) => a.length === b.length && (a.every((p, i) => Math.hypot(p[0] - b[i]![0], p[1] - b[i]![1]) < 1e-6) || a.every((p, i) => Math.hypot(p[0] - b[b.length - 1 - i]![0], p[1] - b[b.length - 1 - i]![1]) < 1e-6));

interface HuecoPropio {
  coleccion: "losas" | "panos";
  f: Losa | PanoUnidireccional;
  /** Cuál de sus huecos es. */
  k: number;
  /** Los zunchos o los brochales que le puso la herramienta y siguen donde los puso. */
  zunchos: string[];
}

/** Lo más que puede correrse hacia fuera un lado del hueco de un forjado de viguetas: hasta el eje de lo que hay junto a él, m. */
const CORRIDO_MAXIMO = 0.8;

/** Si un hueco es el de una escalera con sus lados corridos hacia fuera, por los ejes de sus brochales. */
function esElCorrido(h: readonly Vec2[], huella: readonly Vec2[]): boolean {
  const n = huella.length;
  if (h.length !== n) return false;
  return [0, 1].some((s) => huella.some((_, g) => huella.every((a, i) => {
    const b = huella[(i + 1) % n]!;
    const k = (j: number) => h[s ? (g + n - (j % n)) % n : (g + j) % n]!;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const nn: Vec2 = [(b[1] - a[1]) / L, -(b[0] - a[0]) / L];
    const [x, y] = [k(i), k(i + 1)].map((q) => (q[0] - a[0]) * nn[0] + (q[1] - a[1]) * nn[1]) as [number, number];
    return Math.abs(x - y) < 1e-6 && x > -0.5 && x < CORRIDO_MAXIMO;
  })));
}

/** El hueco de una planta que es justo el de la escalera (el que abre la herramienta), con sus zunchos; null si no hay. */
function huecoPropio(m: ModeloFisico, e: Escalera, planta: string): HuecoPropio | null {
  const huella = huellaEn(e, planta);
  const anillos = [aEjesDeMuros(m, planta, huella), huella];
  for (const coleccion of ["losas", "panos"] as const)
    for (const f of (m[coleccion] ?? []) as (Losa | PanoUnidireccional)[]) {
      if (f.planta !== planta) continue;
      const k = (f.huecos ?? []).findIndex((h) => anillos.some((a) => mismoAnillo(h as Vec2[], a)) || (coleccion === "panos" && esElCorrido(h as Vec2[], huella)));
      if (k < 0) continue;
      const zunchos: string[] = coleccion === "panos" && aEscuadra(huella) ? brochalesDe(m, f as PanoUnidireccional, k, huella, bordesEn(m, e, planta)) : [];
      if (coleccion === "losas") {
        // Los que pondría la herramienta si no estuvieran: los que hay junto al hueco y casan con ellos
        const h = f.huecos![k] as Vec2[];
        // (junto a él, o por la recta de uno de sus lados hasta la viga de al lado)
        const porUnLado = (v: { puntos: readonly Vec2[] }) =>
          h.some((a, i) => {
            const c = h[(i + 1) % h.length]!;
            const L = Math.hypot(c[0] - a[0], c[1] - a[1]);
            return v.puntos.every((q) => {
              const [x, y] = [q[0] - a[0], q[1] - a[1]];
              const s = (x * (c[0] - a[0]) + y * (c[1] - a[1])) / L;
              return Math.abs(x * (c[1] - a[1]) - y * (c[0] - a[0])) / L <= 0.35 && s >= -ALCANCE_ZUNCHO - 0.35 && s <= L + ALCANCE_ZUNCHO + 0.35;
            });
          });
        const cerca = (m.vigas ?? []).filter((v) => v.planta === planta && (v.puntos.every((p) => distanciaABorde(p as Vec2, h) < 0.6) || porUnLado({ puntos: v.puntos as Vec2[] })));
        const sin = { ...m, vigas: (m.vigas ?? []).filter((v) => !cerca.includes(v)) };
        const p = proponerVigasBorde(sin, f.id, 0.3, (f as Losa).espesor, undefined, new Set([k + 1]));
        if (!("error" in p)) for (const x of zunchosHastaSuApoyo(sin, p).vigas) zunchos.push(...cerca.filter((v) => mismaLinea(v.puntos as Vec2[], x.puntos)).map((v) => v.id));
      }
      return { coleccion, f, k, zunchos };
    }
  return null;
}

/**
 * Lo que hay que añadir a un cambio para que los huecos de una escalera la sigan, con sus zunchos: `m`, antes del
 * cambio; `n`, con él puesto; `movidos`, lo que ya cambia en él. Sólo los que son justo los suyos: uno dibujado de
 * otra manera no se toca, y se avisa si la escalera se sale de él.
 */
function seguirHuecos(m: ModeloFisico, n: ModeloFisico, a: Escalera, b: Escalera, movidos: ReadonlySet<string>): { ops: Operacion[]; avisos: string[] } {
  const [na, nb] = [a, b].map((e) => nivelesEscalera(m, e).slice(1).map((x) => x.id)) as [string[], string[]];
  const ops: Operacion[] = [];
  const avisos: string[] = [];
  if (na.join() === nb.join() && na.every((p) => mismoAnillo(huellaEn(a, p), huellaEn(b, p)))) return { ops, avisos };
  const suyos = new Map(na.map((p) => [p, huecoPropio(m, a, p)]));
  const alguno = [...suyos.values()].filter((x) => x !== null);
  for (const p of new Set([...na, ...nb])) {
    const h = suyos.get(p) ?? null;
    if (h && movidos.has(h.f.id)) continue;
    if (!h) {
      // En una planta a la que antes no llegaba, como en las demás
      if (!na.includes(p) && alguno.length) {
        const r = abrirHueco(con(n, ops), p, b, alguno.some((x) => x.zunchos.length > 0 || x.coleccion === "panos"));
        if (r && "aviso" in r) avisos.push(r.aviso);
        else if (r) ops.push(...r.ops);
      }
      continue;
    }
    const zunchos = h.zunchos.filter((z) => !movidos.has(z));
    // Entre vigas o muros por todos sus lados, sin ningún brochal, pero corrido hasta ellos
    const corrido = h.coleccion === "panos" && !mismoAnillo(h.f.huecos![h.k] as Vec2[], huellaEn(a, p));
    const antes = con(n, ops);
    const f = ((antes[h.coleccion] ?? []) as (Losa | PanoUnidireccional)[]).find((x) => x.id === h.f.id)!;
    const cerrado = { ...f, huecos: (f.huecos ?? []).filter((_, i) => i !== h.k) } as Losa | PanoUnidireccional;
    const base = con(antes, [{ op: "cambiar", coleccion: h.coleccion, id: f.id, objeto: cerrado as unknown as Objeto }, { op: "borrar", ids: zunchos }]);
    const r = nb.includes(p) ? abrirHueco(base, p, b, zunchos.length > 0 || corrido, m.vigas?.find((v) => v.id === zunchos[0])?.seccion) : null;
    if (r && "notas" in r && h.coleccion === "panos") avisos.push(...r.notas);
    if (r && "aviso" in r) {
      avisos.push(`El hueco de ${f.id} no sigue a ${b.id} en ${p}: la escalera no cae entera dentro del forjado, o toca su borde u otro hueco.`);
      continue;
    }
    const nuevas = (r?.ops ?? []).filter((o): o is Extract<Operacion, { op: "crear" }> => o.op === "crear");
    const cambio = r?.ops.find((o) => o.op === "cambiar");
    const huecos = [...(cerrado.huecos ?? [])];
    // En su sitio de la lista, para que ir y volver deje lo mismo
    if (cambio?.op === "cambiar") huecos.splice(h.k, 0, (cambio.objeto.huecos as Vec2[][]).at(-1)!);
    const { huecos: _h, ...sinHuecos } = f;
    ops.push({ op: "cambiar", coleccion: h.coleccion, id: f.id, objeto: (huecos.length ? { ...f, huecos } : sinHuecos) as unknown as Objeto });
    const vigas = nuevas.filter((o) => o.coleccion === "vigas");
    ops.push(...nuevas.filter((o) => o.coleccion !== "vigas" && vigas.length > zunchos.length));
    // Los de antes, en su sitio nuevo, con su sección y su nombre
    vigas.forEach((o, i) => {
      const v = m.vigas?.find((x) => x.id === zunchos[i]);
      ops.push(v ? { op: "cambiar", coleccion: "vigas", id: v.id, objeto: { ...v, puntos: o.objeto.puntos } as unknown as Objeto } : o);
    });
    if (zunchos.length > vigas.length) ops.push({ op: "borrar", ids: zunchos.slice(vigas.length), dependientes: "borrar" });
  }
  if (!alguno.length && na.length) {
    const dentro = (p: Vec2, an: readonly Vec2[]) => puntoEnPoligono(p, an as Vec2[]) || distanciaABorde(p, an as Vec2[]) <= 0.02;
    const cabia = [...(m.losas ?? []), ...(m.panos ?? [])].filter((f) => na.includes(f.planta) && !movidos.has(f.id) && (f.huecos ?? []).some((h) => huellaEn(a, f.planta).every((p) => dentro(p, h as Vec2[])) && !huellaEn(b, f.planta).every((p) => dentro(p, h as Vec2[]))));
    if (cabia.length) avisos.push(`${b.id} se sale del hueco de ${cabia.map((f) => f.id).join(", ")}, que no se mueve porque no es justo el suyo.`);
  }
  return { ops, avisos };
}

/** Un cambio con lo que arrastra en los huecos de las escaleras que cambia. Sin ninguna, el mismo. */
export function conHuecos(m: ModeloFisico, op: Operacion): { operacion: Operacion; avisos: string[] } {
  const sueltas = (o: Operacion): Operacion[] => (o.op === "lote" ? o.operaciones.flatMap(sueltas) : [o]);
  const todas = sueltas(op);
  const cambios = todas.filter((o): o is Extract<Operacion, { op: "cambiar" }> => o.op === "cambiar" && o.coleccion === "escaleras");
  if (!cambios.length) return { operacion: op, avisos: [] };
  const movidos = new Set(todas.flatMap((o) => (o.op === "cambiar" ? [o.id] : [])));
  const [mas, avisos]: [Operacion[], string[]] = [[], []];
  for (const c of cambios) {
    const [a, b] = [m.escaleras?.find((x) => x.id === c.id), c.objeto as unknown as Escalera];
    if (!a || !sePuedeDibujar(a) || !sePuedeDibujar(b)) continue;
    const r = seguirHuecos(m, con(m, [...todas, ...mas]), a, b, movidos);
    mas.push(...r.ops);
    avisos.push(...r.avisos);
  }
  return { operacion: mas.length ? { op: "lote", operaciones: [...todas, ...mas] } : op, avisos };
}

/** Los huecos de unas escaleras copiadas (cada una, con la original), si la original tenía los suyos: lo que hay que añadir a `ops`. */
export function huecosDeCopias(m: ModeloFisico, ops: readonly Operacion[], copias: readonly (readonly [Escalera, Escalera])[]): { ops: Operacion[]; avisos: string[] } {
  const [mas, avisos]: [Operacion[], string[]] = [[], []];
  for (const [a, b] of copias) {
    if (!sePuedeDibujar(a) || !sePuedeDibujar(b)) continue;
    const suyos = nivelesEscalera(m, a).slice(1).flatMap((x) => huecoPropio(m, a, x.id) ?? []);
    if (!suyos.length) continue;
    for (const x of nivelesEscalera(m, b).slice(1)) {
      const r = abrirHueco(con(m, [...ops, ...mas]), x.id, b, suyos.some((y) => y.zunchos.length > 0 || y.coleccion === "panos"));
      if (r && "aviso" in r) avisos.push(r.aviso);
      else if (r) mas.push(...r.ops);
    }
  }
  return { ops: mas, avisos };
}

// ─── Los puntos para cambiarla en la planta ─────────────────────────────────────────────────────

export type AsaEscalera = { tipo: "esquina"; k: number; p: Vec2 } | { tipo: "fondo" | "costado"; p: Vec2 };

/** Si acaba subiendo al revés de como empieza, al lado de su primer tramo. */
const vuelve = (e: Escalera) => e.forma === "U" || e.forma === "C";

/** Las esquinas de una escalera, que la llevan entera, y los medios del fondo del rellano (en una de ida y vuelta) y del costado del lado del giro, que cambian su rellano y su ancho. */
export function asasEscalera(e: Escalera): AsaEscalera[] {
  if (!sePuedeDibujar(e)) return [];
  const { huella, G, R, meseta, ojo } = plantaEscalera(e);
  const b = e.ancho;
  const r: AsaEscalera[] = huella.map((p, k) => ({ tipo: "esquina", k, p }));
  if (e.forma === "U") r.push({ tipo: "fondo", p: G(R[0]! + meseta, (b + ojo) / 2) });
  r.push({ tipo: "costado", p: G(R[0]! / 2, vuelve(e) ? 1.5 * b + ojo : b / 2) });
  return r;
}

/** La escalera con uno de sus puntos llevado a q. */
export function moverAsaEscalera(e: Escalera, tipo: AsaEscalera["tipo"], p: Vec2, q: Vec2): Escalera | { error: string } {
  if (tipo === "esquina") return { ...e, inicio: [r9(e.inicio[0] + q[0] - p[0]), r9(e.inicio[1] + q[1] - p[1])] };
  const { G, meseta, ojo } = plantaEscalera(e);
  const [O, U, V] = [G(0, 0), G(1, 0), G(0, 1)];
  const en = (A: Vec2) => (q[0] - p[0]) * (A[0] - O[0]) + (q[1] - p[1]) * (A[1] - O[1]);
  if (tipo === "fondo") {
    const n = r9(meseta + en(U));
    return n >= 0.3 ? { ...e, meseta: n } : { error: "El rellano se quedaría en menos de 30 cm." };
  }
  // El borde de fuera del primer tramo no se mueve; en una de ida y vuelta o en C, los dos tramos se reparten el cambio
  const n = r9(e.ancho + en(V) / (vuelve(e) ? 2 : 1));
  if (!(n >= 0.4)) return { error: `La escalera se quedaría en menos de 40 cm de ancho${ojo ? " por tramo" : ""}.` };
  const s = (n - e.ancho) / 2;
  return { ...e, ancho: n, inicio: [r9(e.inicio[0] + s * (V[0] - O[0])), r9(e.inicio[1] + s * (V[1] - O[1]))] };
}
