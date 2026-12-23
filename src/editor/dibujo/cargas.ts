/**
 * Las herramientas de las cargas de V2c-2 (`docs/fem3d/dibujo.md` §2.4), en el caso activo de la
 * barra de Cargas, como las demás (`herramientas.ts`): dan, al terminar, la `Operacion` que crea la
 * carga, con lo mismo que su fila en la tabla.
 *
 * - **Puntual:** un clic (F y M de la plantilla, en ejes globales).
 * - **Lineal:** polilínea; un clic en el primer punto la cierra (repite el primero).
 * - **Superficie:** con «forjado» (por defecto), un clic dentro de una losa o un paño la pone en todo
 *   él; con «zona», un polígono, que lleva su forjado si cae entero en uno (la parte de ese forjado
 *   en la zona, como en la tabla).
 * - **Por elemento** (`barra`, la carga de una pieza: tipos `viga`, `pilar` y `barra`): un clic en una
 *   viga o un pilar (la pieza entera); con «tramo», dos clics en la misma viga dan sus estaciones
 *   (redondeadas a 1e-9 m, como las de un hueco de muro).
 * - **Empuje:** un clic en un muro, del lado del terreno (el del clic, mirando de su primer punto al
 *   último).
 *
 * En un alzado (con el índice de `alzado.ts`), Puntual y Lineal van en el plano de una planta, como
 * en el modelo: cada punto, el del modelo del enganche o el de la línea de nivel en que cae
 * (`puntoModeloAlzado`), y una lineal entera en la misma planta. Por elemento coge también las barras
 * (`piezaEnAlzado`), y con «tramo» un tramo de una viga paralela al plano, de un pilar (de cota a
 * cota) o de una barra. En el 3D, la vista da con el clic el punto del modelo (`modelo`) o la pieza
 * (`pieza`), entera.
 *
 * Puro: sin IO, sin React ni DOM.
 */
import type { CargaFisica, ModeloFisico, Vec2 } from "../../compilador/fisico.ts";
import type { Vec3 } from "../../motor/modelo.ts";
import type { Operacion } from "../operaciones.ts";
import type { Objeto } from "../referencias.ts";
import { idCarga } from "../tablas.ts";
import { ESTADO_INICIAL, igual, type Borrador, type ContextoHerramienta, type EstadoHerramienta, type Evento, type Paso, type Plantillas } from "./herramientas.ts";
import { borradorPolilinea, desplazar, distBorde, estacion, forjadoEn, muroEn, pasoPolilinea } from "./piezas.ts";
import { piezaEnAlzado, puntoModeloAlzado } from "./alzado.ts";
import type { PuntoModelo } from "./enganches.ts";
import { puntoEnPoligono } from "./recuadros.ts";

export const CARGAS = ["puntual", "lineal", "superficie", "barra", "empuje"] as const;
export type NombreCarga = (typeof CARGAS)[number];
export const esCarga = (h: string): h is NombreCarga => (CARGAS as readonly string[]).includes(h);

export interface PlantillaCargas {
  /** El caso activo de la barra. */
  caso?: string;
  puntual?: { F?: Vec3; M?: Vec3 };
  lineal?: { q?: Vec3 };
  superficie?: { q?: Vec3; modo?: "forjado" | "faldon" | "zona" };
  barra?: { q?: Vec3; qb?: Vec3; ejes?: "global" | "local"; modo?: "entera" | "tramo" };
  empuje?: { z0?: number; z1?: number; p0?: number; p1?: number };
}

const r9 = (v: number) => Math.round(v * 1e9) / 1e9 + 0;
const noNulo = (v: Vec3 | undefined): v is Vec3 => !!v && v.some((x) => x !== 0);

const SIN_CASO = "Elija el caso activo en la barra (o cree uno con Casos).";
const casoValido = (m: ModeloFisico, caso: string | undefined): caso is string => !!caso && m.casos.some((x) => x.id === caso);

/** Lo que le falta a la plantilla de una carga para dibujarla (el caso, su valor), o null. */
export function faltaCarga(h: NombreCarga, m: ModeloFisico, t: PlantillaCargas): string | null {
  return casoValido(m, t.caso) ? faltaValor(h, t) : SIN_CASO;
}

/** Sólo el valor. */
function faltaValor(h: NombreCarga, t: PlantillaCargas): string | null {
  if (h === "puntual") return noNulo(t.puntual?.F) || noNulo(t.puntual?.M) ? null : "Escriba en Propiedades la fuerza o el momento de la carga.";
  if (h === "lineal") return noNulo(t.lineal?.q) ? null : "Escriba en Propiedades el valor de la carga lineal (kN/m).";
  if (h === "superficie") return noNulo(t.superficie?.q) ? null : "Escriba en Propiedades el valor de la carga de superficie (kN/m²).";
  if (h === "barra") return noNulo(t.barra?.q) ? null : "Escriba en Propiedades el valor de la carga (kN/m).";
  const e = t.empuje ?? {};
  if (e.z1 === undefined || e.p0 === undefined) return "Escriba en Propiedades la altura z1 y la presión p0 del empuje.";
  return e.z1 > (e.z0 ?? 0) ? null : "En Propiedades, z1 tiene que ser mayor que z0.";
}

/** La carga con el id y el caso, o por qué no. */
function carga(ctx: ContextoHerramienta, c: Record<string, unknown> & { tipo: CargaFisica["tipo"] }, que: string): Paso | string {
  const caso = ctx.plantillas.cargas?.caso;
  if (!casoValido(ctx.modelo, caso)) return SIN_CASO;
  const id = idCarga(ctx.modelo, caso);
  const objeto = { ...c, id, caso } as unknown as Objeto;
  const op: Operacion = { op: "crear", coleccion: "cargas", objeto };
  return { estado: ESTADO_INICIAL, hecho: { operacion: op, etiqueta: `Carga ${id} (${que}, ${caso})` } };
}

const comoPaso = (e: EstadoHerramienta, r: Paso | string): Paso => (typeof r === "string" ? { estado: e, error: r } : r);

/** La viga o el pilar bajo el clic: el del enganche o, si no, el que está a menos del radio (los pilares antes). */
function barraEn(ctx: ContextoHerramienta, ev: Extract<Evento, { tipo: "punto" }>): { tipo: "viga" | "pilar"; id: string } | null {
  const ix = ctx.indice;
  const o = ev.enganche?.objeto;
  const s = o ? ix.siluetas.find((x) => x.id === o && (x.tipo === "viga" || x.tipo === "pilar")) : undefined;
  if (s) return { tipo: s.tipo as "viga" | "pilar", id: s.id };
  const q = ev.cursor ?? ev.p;
  const radio = ev.radio ?? 0;
  let mejor: { tipo: "viga" | "pilar"; id: string; d: number } | null = null;
  for (const x of ix.siluetas) {
    if (x.tipo !== "viga" && x.tipo !== "pilar") continue;
    const d = x.distancia(q, radio);
    if (d > radio) continue;
    if (!mejor || (x.tipo === "pilar" && mejor.tipo === "viga") || (x.tipo === mejor.tipo && d < mejor.d)) mejor = { tipo: x.tipo, id: x.id, d };
  }
  return mejor && { tipo: mejor.tipo, id: mejor.id };
}

const SIN_NIVEL = "En un alzado, las cargas puntuales y lineales van en el plano de una planta: lleve el punto a su línea de nivel (o a un nudo, una viga o un eje en ella). A lo largo de un pilar, con «Por elemento» y «Tramo».";

/** El punto del modelo de un clic: el del 3D; en un alzado, el del enganche o la línea de nivel (null fuera de ellas); en planta, el de la planta de la vista. */
function puntoDe(ev: Extract<Evento, { tipo: "punto" }>, ctx: ContextoHerramienta): PuntoModelo | null {
  if (ev.modelo) return ev.modelo;
  const a = ctx.indice.alzado;
  return a ? puntoModeloAlzado(a, ev.p, ev.enganche) : { planta: ctx.planta, p: ev.p };
}

function pasoPuntual(e: EstadoHerramienta, ev: Evento, ctx: ContextoHerramienta): Paso {
  if (ev.tipo !== "punto") return { estado: e };
  const t = ctx.plantillas.cargas?.puntual ?? {};
  const falta = faltaValor("puntual", { puntual: t });
  if (falta) return { estado: e, error: falta };
  const q = puntoDe(ev, ctx);
  if (!q) return { estado: e, error: SIN_NIVEL };
  return comoPaso(e, carga(ctx, { tipo: "puntual", planta: q.planta, x: q.p[0], y: q.p[1], ...(noNulo(t.F) ? { F: t.F } : {}), ...(noNulo(t.M) ? { M: t.M } : {}) }, ctx.planta === q.planta ? "puntual" : `puntual en ${q.planta}`));
}

function pasoLineal(e: EstadoHerramienta, ev: Evento, ctx: ContextoHerramienta): Paso {
  if (ctx.indice.alzado || (ev.tipo === "punto" && ev.modelo) || e.puntos.some((x) => x.modelo)) return pasoLinealNiveles(e, ev, ctx);
  return pasoPolilinea(e, ev, {
    min: 2,
    cerrable: true,
    que: "Una carga lineal",
    terminar: (ps, cerrada) => {
      const q = ctx.plantillas.cargas?.lineal?.q;
      if (!noNulo(q)) return { estado: e, error: faltaValor("lineal", {})! };
      return comoPaso(e, carga(ctx, { tipo: "lineal", planta: ctx.planta, puntos: cerrada ? [...ps, ps[0]!] : ps, q }, "lineal"));
    },
  });
}

/** Lineal en un alzado o en el 3D: cada punto con el suyo del modelo, todos en la planta del primero. */
function pasoLinealNiveles(e: EstadoHerramienta, ev: Evento, ctx: ContextoHerramienta): Paso {
  const ps = e.puntos;
  switch (ev.tipo) {
    case "punto": {
      const q = puntoDe(ev, ctx);
      if (!q) return { estado: e, error: SIN_NIVEL };
      const a = ps[0]?.modelo;
      if (a && a.planta !== q.planta) return { estado: e, error: `Una carga lineal va en una sola planta: siga en el nivel de ${a.planta}.` };
      const u = ps[ps.length - 1]?.modelo;
      if (u && igual(u.p, q.p)) return { estado: e };
      return { estado: { ...e, puntos: [...ps, { p: ev.p, modelo: q }] } };
    }
    case "retroceso":
      return { estado: { ...e, puntos: ps.slice(0, -1) } };
    case "terminar": {
      if (ps.length < 2) return { estado: e, ...(ps.length ? { error: "Una carga lineal necesita al menos 2 puntos." } : {}) };
      const q = ctx.plantillas.cargas?.lineal?.q;
      if (!noNulo(q)) return { estado: e, error: faltaValor("lineal", {})! };
      const planta = ps[0]!.modelo!.planta;
      return comoPaso(e, carga(ctx, { tipo: "lineal", planta, puntos: ps.map((x) => x.modelo!.p), q }, `lineal en ${planta}`));
    }
    default:
      return { estado: e };
  }
}

/** El faldón de la planta en el que cae q. */
const faldonEn = (m: ModeloFisico, planta: string, q: Vec2) => (m.faldones ?? []).find((x) => x.planta === planta && puntoEnPoligono(q, x.contorno));

function pasoSuperficie(e: EstadoHerramienta, ev: Evento, ctx: ContextoHerramienta): Paso {
  const t = ctx.plantillas.cargas?.superficie ?? {};
  const sinQ = faltaValor("superficie", {})!;
  if ((t.modo ?? "forjado") !== "zona") {
    if (ev.tipo !== "punto") return { estado: e };
    if (!noNulo(t.q)) return { estado: e, error: sinQ };
    // VC: donde no hay forjado, el faldón de la cubierta; donde hay los dos (el forjado de debajo), el que se elija
    const q = ev.cursor ?? ev.p;
    const f = t.modo === "faldon" ? null : forjadoEn(ctx.modelo, ctx.planta, q);
    const fa = f ? null : faldonEn(ctx.modelo, ctx.planta, q);
    if (fa) return comoPaso(e, carga(ctx, { tipo: "superficie", planta: ctx.planta, q: t.q, faldon: fa.id }, `superficie en ${fa.id}`));
    if (!f) return { estado: e, error: t.modo === "faldon" ? "Haga clic dentro de un faldón de la planta (se crean en Modelo, con «Cubierta ligera»)." : "Haga clic dentro de una losa, de un paño o de un faldón de la planta (o dibuje una zona, en Propiedades)." };
    return comoPaso(e, carga(ctx, { tipo: "superficie", planta: ctx.planta, q: t.q, ...(f.coleccion === "losas" ? { losa: f.id } : { pano: f.id }) }, `superficie en ${f.id}`));
  }
  return pasoPolilinea(e, ev, {
    min: 3,
    cerrable: true,
    que: "Una zona",
    terminar: (zona) => {
      if (!noNulo(t.q)) return { estado: e, error: sinQ };
      // Si cae entera en un forjado, la carga es de esa parte de él
      const m = ctx.modelo;
      const f = [...(m.losas ?? []).map((x) => ["losa", x] as const), ...(m.panos ?? []).map((x) => ["pano", x] as const)].find(
        ([, x]) => x.planta === ctx.planta && zona.every((q) => puntoEnPoligono(q, x.contorno) || distBorde(q, x.contorno) <= 1e-9),
      );
      return comoPaso(e, carga(ctx, { tipo: "superficie", planta: ctx.planta, q: t.q, ...(f ? { [f[0]]: f[1].id } : {}), zona }, `superficie en una zona${f ? ` de ${f[1].id}` : ""}`));
    },
  });
}

function pasoBarra(e: EstadoHerramienta, ev: Evento, ctx: ContextoHerramienta): Paso {
  const t = ctx.plantillas.cargas?.barra ?? {};
  const m = ctx.modelo;
  if (ev.tipo === "retroceso" || (ev.tipo === "terminar" && e.objeto)) return { estado: ESTADO_INICIAL };
  if (ev.tipo !== "punto") return { estado: e };
  const valores = () => faltaValor("barra", { barra: t });
  const base = (tipo: "viga" | "pilar" | "barra", id: string) => ({ tipo, [tipo]: id, ejes: t.ejes ?? "global", q: t.q!, ...(noNulo(t.qb) ? { qb: t.qb } : {}) });
  // En el 3D: la pieza entera
  if (ev.pieza) {
    const id = ev.pieza;
    const tipo = m.vigas?.some((x) => x.id === id) ? "viga" : m.pilares?.some((x) => x.id === id) ? "pilar" : m.barras?.some((x) => x.id === id) ? "barra" : null;
    if (!tipo) return { estado: e, error: "Haga clic en una viga, un pilar o una barra." };
    if ((t.modo ?? "entera") === "tramo") return { estado: e, error: "En el 3D, la carga va en la pieza entera: para un tramo, elija «Pieza entera» o dibújelo en planta o en un alzado." };
    const falta = valores();
    if (falta) return { estado: e, error: falta };
    return comoPaso(e, carga(ctx, base(tipo, id), `en ${id}`));
  }
  const a = ctx.indice.alzado;
  if (a) {
    const radio = ev.radio ?? 0;
    const q = ev.cursor ?? ev.p;
    // El segundo clic de un tramo: en la misma pieza
    if (e.objeto) {
      const x = piezaEnAlzado(m, a, q, Infinity, e.objeto);
      const s0 = e.puntos[0] ? piezaEnAlzado(m, a, e.puntos[0].p, Infinity, e.objeto)?.s : null;
      if (!x || x.s === null || s0 === null || s0 === undefined) return { estado: ESTADO_INICIAL };
      if (x.s === s0) return { estado: e };
      const falta = valores();
      if (falta) return { estado: e, error: falta };
      const [desde, hasta] = [s0, x.s].sort((u, v) => u - v) as [number, number];
      return comoPaso(e, carga(ctx, { ...base(x.tipo, x.id), desde, hasta }, `en un tramo de ${x.id}`));
    }
    const x = piezaEnAlzado(m, a, q, radio);
    if (!x) return { estado: e, error: "Haga clic en una viga, un pilar o una barra del alzado." };
    const falta = valores();
    if (falta) return { estado: e, error: falta };
    if ((t.modo ?? "entera") === "tramo") {
      if (x.s === null) return { estado: e, error: `${x.id} cruza el plano del alzado: para un tramo, haga clic en una pieza a lo largo de él (o en planta).` };
      return { estado: { puntos: [{ p: x.p }], objeto: x.id } };
    }
    return comoPaso(e, carga(ctx, base(x.tipo, x.id), `en ${x.id}`));
  }
  // El segundo clic de un tramo: en la misma viga
  if (e.objeto) {
    const v = m.vigas?.find((x) => x.id === e.objeto);
    if (!v) return { estado: ESTADO_INICIAL };
    const b = estacion(v.puntos, ev.p);
    const a = estacion(v.puntos, e.puntos[0]!.p);
    if (igual(b.p, a.p)) return { estado: e };
    const falta = valores();
    if (falta) return { estado: e, error: falta };
    const [desde, hasta] = [r9(a.s), r9(b.s)].sort((x, y) => x - y) as [number, number];
    return comoPaso(e, carga(ctx, { ...base("viga", v.id), desde, hasta }, `en un tramo de ${v.id}`));
  }
  const x = barraEn(ctx, ev);
  if (!x) return { estado: e, error: "Haga clic en una viga o en un pilar de la planta." };
  const falta = valores();
  if (falta) return { estado: e, error: falta };
  if (x.tipo === "viga" && (t.modo ?? "entera") === "tramo") {
    const v = m.vigas!.find((y) => y.id === x.id)!;
    return { estado: { puntos: [{ p: estacion(v.puntos, ev.p).p }], objeto: v.id } };
  }
  return comoPaso(e, carga(ctx, base(x.tipo, x.id), `en ${x.id}`));
}

/** El lado del muro w en el que está q (mirando de su primer punto al último), o null en su eje. */
function ladoMuro(ps: readonly Vec2[], q: Vec2): "izquierdo" | "derecho" | null {
  const { tramo } = estacion(ps, q);
  const [a, b] = [ps[tramo]!, ps[tramo + 1]!];
  const x = (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]);
  if (Math.abs(x) <= 1e-12 * Math.hypot(b[0] - a[0], b[1] - a[1])) return null;
  return x > 0 ? "izquierdo" : "derecho";
}

function pasoEmpuje(e: EstadoHerramienta, ev: Evento, ctx: ContextoHerramienta): Paso {
  if (ev.tipo !== "punto") return { estado: e };
  const t = ctx.plantillas.cargas?.empuje ?? {};
  const q = ev.cursor ?? ev.p;
  const w = muroEn(ctx, q, ev.radio ?? 0);
  if (!w) return { estado: e, error: "Haga clic en un muro de la planta, del lado del terreno." };
  const lado = ladoMuro(w.puntos, q);
  if (!lado) return { estado: e, error: "Haga clic a un lado del eje del muro: el del terreno." };
  const falta = faltaValor("empuje", { empuje: t });
  if (falta) return { estado: e, error: falta };
  return comoPaso(e, carga(ctx, { tipo: "empuje", muro: w.id, lado, z0: t.z0 ?? 0, z1: t.z1!, p0: t.p0!, p1: t.p1 ?? 0 }, `empuje en ${w.id}, lado ${lado}`));
}

export function pasoCarga(h: NombreCarga, e: EstadoHerramienta, ev: Evento, ctx: ContextoHerramienta): Paso {
  switch (h) {
    case "puntual":
      return pasoPuntual(e, ev, ctx);
    case "lineal":
      return pasoLineal(e, ev, ctx);
    case "superficie":
      return pasoSuperficie(e, ev, ctx);
    case "barra":
      return pasoBarra(e, ev, ctx);
    case "empuje":
      return pasoEmpuje(e, ev, ctx);
  }
}

export function borradorCarga(h: NombreCarga, e: EstadoHerramienta, cursor: Vec2 | null, ctx: ContextoHerramienta, r: Borrador, crudo: Vec2 | null): void {
  const m = ctx.modelo;
  if (h === "lineal") borradorPolilinea(e, cursor, r, false);
  else if (h === "superficie" && (ctx.plantillas.cargas?.superficie?.modo ?? "forjado") === "zona") borradorPolilinea(e, cursor, r, true);
  else if (h === "superficie" && crudo) {
    const f = (ctx.plantillas.cargas?.superficie?.modo === "faldon" ? null : forjadoEn(m, ctx.planta, crudo)?.f) ?? faldonEn(m, ctx.planta, crudo);
    if (f) r.anillos.push(...[f.contorno, ...(f.huecos ?? [])].map((x) => [...x]));
  } else if (h === "barra" && e.objeto && cursor && ctx.indice.alzado) {
    const x = piezaEnAlzado(m, ctx.indice.alzado, crudo ?? cursor, Infinity, e.objeto);
    if (x) r.lineas.push([e.puntos[0]!.p, x.p]);
  } else if (h === "barra" && e.objeto && cursor) {
    const v = m.vigas?.find((x) => x.id === e.objeto);
    if (v) r.lineas.push([e.puntos[0]!.p, estacion(v.puntos, cursor).p]);
  } else if (h === "empuje" && crudo) {
    // La cara del muro del lado del cursor
    const w = muroEn(ctx, crudo, Infinity);
    const lado = w && w.puntos.length > 1 && estacion(w.puntos, crudo).d <= w.espesor ? ladoMuro(w.puntos, crudo) : null;
    if (w && lado) r.lineas.push(desplazar(w.puntos, lado === "izquierdo" ? w.espesor / 2 : -w.espesor / 2));
  }
}

export function ayudaCarga(h: NombreCarga, e: EstadoHerramienta, t: Plantillas, alzado = false): string {
  const caso = t.cargas?.caso ? ` (caso ${t.cargas.caso})` : "";
  const n = e.puntos.length;
  const mas = `${n} puesto${n > 1 ? "s" : ""}`;
  switch (h) {
    case "puntual":
      return alzado ? `Carga puntual${caso}: un clic en el nivel de una planta (un nudo, una viga o la línea de nivel). Esc vuelve a Elegir.` : `Carga puntual${caso}: un clic donde va. Esc vuelve a Elegir.`;
    case "lineal":
      if (alzado) return n ? `Carga lineal${caso}: el punto siguiente, en el nivel de ${e.puntos[0]?.modelo?.planta ?? "la misma planta"} (${mas}). Doble clic o Intro termina; Retroceso quita el último; Esc anula.` : `Carga lineal${caso}: el primer punto, en el nivel de una planta. Esc vuelve a Elegir.`;
      return n ? `Carga lineal${caso}: el punto siguiente (${mas}). Doble clic o Intro termina; Retroceso quita el último; Esc anula.` : `Carga lineal${caso}: el primer punto. Esc vuelve a Elegir.`;
    case "superficie":
      if (t.cargas?.superficie?.modo === "faldon") return `Carga de superficie${caso}: un clic dentro de un faldón de la cubierta. Esc vuelve a Elegir.`;
      if ((t.cargas?.superficie?.modo ?? "forjado") === "forjado") return `Carga de superficie${caso}: un clic dentro de un forjado o de un faldón (o una zona, en Propiedades). Esc vuelve a Elegir.`;
      return n ? `Carga de superficie${caso}: el vértice siguiente de la zona (${mas}); Intro o un clic en el primero la cierra. Esc anula.` : `Carga de superficie${caso}: el primer vértice de la zona. Esc vuelve a Elegir.`;
    case "barra":
      if (e.objeto) return `Carga en un tramo de ${e.objeto}${caso}: un clic en su otro extremo, en la misma pieza. Esc anula.`;
      if (alzado) return (t.cargas?.barra?.modo ?? "entera") === "tramo" ? `Carga por elemento${caso}: un clic en una viga, un pilar o una barra donde empieza el tramo. Esc vuelve a Elegir.` : `Carga por elemento${caso}: un clic en una viga, un pilar o una barra (toda la pieza). Esc vuelve a Elegir.`;
      return (t.cargas?.barra?.modo ?? "entera") === "tramo" ? `Carga por elemento${caso}: un clic en una viga donde empieza el tramo (en un pilar, todo él; un tramo de pilar, en un alzado). Esc vuelve a Elegir.` : `Carga por elemento${caso}: un clic en una viga o en un pilar (toda la pieza). Esc vuelve a Elegir.`;
    case "empuje":
      return `Empuje${caso}: un clic en un muro, del lado del terreno. Esc vuelve a Elegir.`;
  }
}
