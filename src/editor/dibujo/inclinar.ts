/**
 * La herramienta «Inclinar» (`docs/fem3d/losas-inclinadas.md` §20): un clic en un forjado que ya está,
 * junto al lado que queda abajo, lo inclina; sube desde él, en perpendicular, hasta el lado contrario.
 *
 * - **Pendiente:** al tanto por ciento de la plantilla.
 * - **Altura:** el lado alto, a esa altura sobre la cota de la planta (dos faldones de distinto fondo
 *   llegan así a la misma cumbrera).
 * - **Rampa:** el lado bajo, en la planta de debajo; el alto, en la suya.
 * - **Horizontal:** le quita la inclinación.
 *
 * Con «Pendiente» o «Altura» puede ir a una agua, a dos (la cumbrera, paralela al lado del clic) o con un
 * faldón por cada lado: entonces el forjado se parte en sus faldones, con sus cargas y sus vigas
 * (`../aguas.ts`).
 *
 * Con el cursor encima se marca el lado bajo y una flecha hacia donde sube. En planta y en el 3D (allí el
 * controlador da el forjado y el punto de la cara bajo el cursor). Lo que escribe es la fila del forjado,
 * lo mismo que su ficha en Propiedades (`../pendiente.ts`).
 *
 * Puro: sin IO.
 */
import type { ModeloFisico, Vec2 } from "../../compilador/fisico.ts";
import { distanciaABorde, puntoEnPoligono } from "../../compilador/poligonos.ts";
import { partirEnAguas, propuestaAguas, type Faldon, type PedidoAguas } from "../aguas.ts";
import { operacionFila } from "../edicion.ts";
import { inclinar, lado, ladoCercano, leerPlanoForjado, plantaDebajo, subeDesde, type AlturaPlano, type Inclinado } from "../pendiente.ts";
import type { Operacion } from "../operaciones.ts";
import { contexto, DEF_TABLAS, objetosTabla } from "../tablas.ts";
import { ESTADO_INICIAL, type Borrador, type ContextoHerramienta, type EstadoHerramienta, type Evento, type Paso } from "./herramientas.ts";

export type ModoInclinar = "pendiente" | "altura" | "rampa" | "horizontal";

export interface PlantillaInclinar {
  modo?: ModoInclinar;
  /** %, con «Pendiente» (por defecto, `PENDIENTE_INICIAL`). */
  pendiente?: number;
  /** m sobre la cota de la planta, con «Altura»: el lado alto. */
  altura?: number;
  /** m sobre la cota de la planta: el lado bajo (vacío, el que tiene el forjado). */
  bajo?: number;
  /** Con «Pendiente» o «Altura»: una sola agua (por defecto), dos, o una por cada lado del forjado. */
  aguas?: "dos" | "varias";
  /** A dos aguas: la cumbrera, a estos m del lado del clic (vacío, a medio fondo). */
  cumbrera?: number;
  /** false: sin vigas en las cumbreras y las limas. */
  vigas?: boolean;
}

/** La pendiente que se propone, %: la de un tejado de teja corriente. */
export const PENDIENTE_INICIAL = 30;

const num = (v: number) => String(Math.round(v * 100) / 100).replace(".", ",");

/** Un forjado del modelo que se puede inclinar (las losas de cimentación, no). */
export function forjadoInclinable(m: ModeloFisico, id: string) {
  const l = m.losas?.find((x) => x.id === id);
  if (l) return l.cimentacion ? null : { id, planta: l.planta, contorno: l.contorno, plano: l.plano, desnivel: l.desnivel ?? 0, direccion: l.eje1 ?? 0, viguetas: false };
  const p = m.panos?.find((x) => x.id === id);
  return p ? { id, planta: p.planta, contorno: p.contorno, plano: p.plano, desnivel: p.desnivel ?? 0, direccion: p.direccion, viguetas: true } : null;
}

/** El forjado de la planta con q dentro o a menos de `radio` de su borde. */
function forjadoBajo(m: ModeloFisico, planta: string, q: Vec2, radio: number): string | null {
  let mejor: { id: string; d: number } | null = null;
  for (const f of [...(m.losas ?? []).filter((l) => !l.cimentacion), ...(m.panos ?? [])]) {
    if (f.planta !== planta || !Array.isArray(f.contorno) || f.contorno.length < 3) continue;
    const d = puntoEnPoligono(q, f.contorno) ? 0 : distanciaABorde(q, f.contorno);
    if (d <= radio && (!mejor || d < mejor.d)) mejor = { id: f.id, d };
  }
  return mejor?.id ?? null;
}

/** ¿Se parte el forjado en faldones con esta plantilla? */
export const enAguas = (t: PlantillaInclinar) => t.aguas !== undefined && (t.modo ?? "pendiente") !== "rampa" && t.modo !== "horizontal";

/** Lo que se pide a `../aguas.ts` con un clic en el lado `i`. */
function pedidoAguas(t: PlantillaInclinar, i: number): PedidoAguas {
  return {
    como: t.aguas === "dos" ? { tipo: "dos", lado: i, ...(t.cumbrera !== undefined ? { cumbrera: t.cumbrera } : {}) } : { tipo: "varias" },
    ...(t.bajo !== undefined ? { bajo: t.bajo } : {}),
    sube: t.modo === "altura" ? { altura: t.altura ?? Number.NaN } : { pendiente: (t.pendiente ?? PENDIENTE_INICIAL) / 100 },
    ...(t.vigas === false ? { vigas: false } : {}),
  };
}

export interface PropuestaInclinar {
  id: string;
  contorno: readonly Vec2[];
  /** El lado bajo que se elige con el clic. */
  a: Vec2;
  b: Vec2;
  r: Inclinado | "horizontal";
  /** Partido en aguas: cada faldón, y `r` el del lado del clic (o el primero). */
  faldones?: Faldon[];
}

/** Lo que haría un clic en q sobre el forjado `id`: su lado bajo y cómo quedaría (o por qué no). */
export function propuestaInclinar(m: ModeloFisico, id: string, q: Vec2, t: PlantillaInclinar): PropuestaInclinar | null {
  const f = forjadoInclinable(m, id);
  if (!f) return null;
  const [a, b] = lado(f.contorno, ladoCercano(f.contorno, q));
  const base = { id, contorno: f.contorno, a, b };
  const modo = t.modo ?? "pendiente";
  if (modo === "horizontal") return { ...base, r: "horizontal" };
  if (modo === "rampa") {
    const debajo = plantaDebajo(m, f.planta);
    if (f.viguetas) return { ...base, r: { ok: false, mensaje: "Un forjado de viguetas no puede ser una rampa: hágala con una losa." } };
    if (!debajo) return { ...base, r: { ok: false, mensaje: `${f.planta} es la planta más baja: una rampa va en la planta a la que sube.` } };
    return { ...base, r: inclinar(m, f, a, b, { planta: debajo, dz: 0 }, { dz: 0 }) };
  }
  if (modo === "altura" && t.altura === undefined) return { ...base, r: { ok: false, mensaje: `Escriba en Propiedades la altura ${t.aguas ? "de la cumbrera" : "del lado alto"}.` } };
  if (enAguas(t)) {
    // Con los faldones recién hechos, otro clic partiría uno de ellos
    if (f.plano) return { ...base, r: { ok: false, mensaje: `${id} ya está inclinado. Para partirlo, déjelo antes horizontal o use «Aguas» en sus Propiedades.` } };
    const x = propuestaAguas(m, id, pedidoAguas(t, ladoCercano(f.contorno, q)));
    return x.ok ? { ...base, r: { ok: true, cambios: {}, plano: x.faldones[0]!.plano, pendiente: x.faldones[0]!.pendiente }, faldones: x.faldones } : { ...base, r: { ok: false, mensaje: x.mensaje } };
  }
  const p = leerPlanoForjado(m, f);
  const deAntes: AlturaPlano = p && !("error" in p) && !p.entrePlantas ? p.bajo : { dz: f.desnivel };
  const bajo: AlturaPlano = t.bajo !== undefined ? { dz: t.bajo } : deAntes;
  if (modo === "altura") return { ...base, r: inclinar(m, f, a, b, bajo, { dz: t.altura! }) };
  return { ...base, r: inclinar(m, f, a, b, bajo, { pendiente: (t.pendiente ?? PENDIENTE_INICIAL) / 100 }) };
}

/** Los cambios en la fila de un forjado, como la operación que daría escribirlos en su tabla. */
function operacionCambios(m: ModeloFisico, id: string, cambios: Readonly<Record<string, string>>): Operacion | string {
  const ctx = contexto(m);
  const o = objetosTabla(m, "forjados").find((x) => x.id === id);
  if (!o) return `No hay ningún forjado «${id}».`;
  const t = operacionFila(m, "forjados", id, { ...DEF_TABLAS.forjados.fila(o, ctx), ...cambios });
  return t.ok ? t.operacion : t.errores.map((e) => e.mensaje).join(" · ");
}

export function pasoInclinar(e: EstadoHerramienta, ev: Evento, ctx: ContextoHerramienta): Paso {
  if (ev.tipo !== "punto") return { estado: e };
  const t = ctx.plantillas.inclinar ?? {};
  const q = ev.cursor ?? ev.p;
  const id = ev.pieza ?? forjadoBajo(ctx.modelo, ctx.planta, q, ev.radio ?? 0);
  const x = id ? propuestaInclinar(ctx.modelo, id, q, t) : null;
  if (!x) return { estado: e, error: "Haga clic dentro de un forjado, junto al lado que queda abajo." };
  if (x.r === "horizontal") {
    if (!forjadoInclinable(ctx.modelo, x.id)!.plano) return { estado: e, error: `${x.id} ya es horizontal.` };
    const o = operacionCambios(ctx.modelo, x.id, { plano: "" });
    return typeof o === "string" ? { estado: e, error: o } : { estado: ESTADO_INICIAL, hecho: { operacion: o, etiqueta: `${x.id}, horizontal` } };
  }
  if (!x.r.ok) return { estado: e, error: x.r.mensaje };
  if (x.faldones) {
    const r = partirEnAguas(ctx.modelo, ctx.armado, x.id, pedidoAguas(t, ladoCercano(x.contorno, q)));
    if ("error" in r) return { estado: e, error: r.error };
    return { estado: ESTADO_INICIAL, hecho: { operacion: r.operacion, etiqueta: r.etiqueta, avisos: r.avisos, elegir: r.ids } };
  }
  const o = operacionCambios(ctx.modelo, x.id, x.r.cambios);
  if (typeof o === "string") return { estado: e, error: o };
  return { estado: ESTADO_INICIAL, hecho: { operacion: o, etiqueta: `${x.id} ${t.modo === "rampa" ? "en rampa," : "inclinado"} al ${num(100 * x.r.pendiente)} %` } };
}

/** La flecha desde el medio del lado bajo hacia donde sube, con su punta. */
export function flechaSube(contorno: readonly Vec2[], a: Vec2, b: Vec2): Vec2[][] {
  const { n: u, h } = subeDesde(contorno, a, b);
  const m0: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const k = h * 0.8;
  const punta: Vec2 = [m0[0] + u[0] * k, m0[1] + u[1] * k];
  const ala = Math.min(k * 0.15, 0.6);
  return [
    [m0, punta],
    [
      [punta[0] - u[0] * ala - u[1] * ala * 0.6, punta[1] - u[1] * ala + u[0] * ala * 0.6],
      punta,
      [punta[0] - u[0] * ala + u[1] * ala * 0.6, punta[1] - u[1] * ala - u[0] * ala * 0.6],
    ],
  ];
}

export function borradorInclinar(ctx: ContextoHerramienta, r: Borrador, crudo: Vec2 | null): void {
  if (!crudo) return;
  const id = forjadoBajo(ctx.modelo, ctx.planta, crudo, ctx.radio ?? 0);
  const x = id ? propuestaInclinar(ctx.modelo, id, crudo, ctx.plantillas.inclinar ?? {}) : null;
  if (!x) return;
  r.anillos.push(x.contorno.map((q): Vec2 => [q[0], q[1]]));
  if (x.r === "horizontal") return;
  if (x.faldones) {
    for (const f of x.faldones) r.lineas.push([...f.contorno, f.contorno[0]!], ...flechaSube(f.contorno, f.a, f.b));
    return;
  }
  // El lado bajo, con una banda por dentro: el contorno entero va también en el borrador
  const { n, h } = subeDesde(x.contorno, x.a, x.b);
  const g = Math.min(0.06 * h, 0.35);
  r.anillos.push([x.a, x.b, [x.b[0] + g * n[0], x.b[1] + g * n[1]], [x.a[0] + g * n[0], x.a[1] + g * n[1]]]);
  r.lineas.push([x.a, x.b], ...flechaSube(x.contorno, x.a, x.b));
}

export function ayudaInclinar(t: PlantillaInclinar = {}): string {
  const que = { pendiente: `sube desde él al ${num(t.pendiente ?? PENDIENTE_INICIAL)} %`, altura: `el contrario queda a ${t.altura === undefined ? "la altura de Propiedades" : `${num(t.altura)} m`}`, rampa: "baja a la planta de debajo", horizontal: "" }[t.modo ?? "pendiente"];
  if (t.modo === "horizontal") return "Inclinar: un clic en un forjado inclinado lo deja horizontal. Esc vuelve a Elegir.";
  if (enAguas(t)) {
    const sube = t.modo === "altura" ? `la cumbrera, a ${t.altura === undefined ? "la altura de Propiedades" : `${num(t.altura)} m`}` : `al ${num(t.pendiente ?? PENDIENTE_INICIAL)} %`;
    return `Inclinar: un clic en un forjado${t.aguas === "dos" ? ", junto a uno de sus dos aleros, lo parte a dos aguas" : " lo parte en un faldón por cada lado"}; ${sube}. En planta o en el 3D. Esc vuelve a Elegir.`;
  }
  return `Inclinar: un clic en un forjado, junto al lado que queda abajo; ${que}. En planta o en el 3D. Esc vuelve a Elegir.`;
}
