/**
 * Lo que el inspector enseña de una fila además de sus celdas: qué campos son obligatorios, qué vale
 * uno vacío y, en Forjados, los datos de su croquis (la planta y la sección con sus cotas), leídos
 * tal como están escritos para que el dibujo siga a lo que se teclea, y la rigidez del aligerado de
 * un reticular (los ocho multiplicadores con su nombre y su valor).
 *
 * Lo obligatorio no se declara aparte: se prueba leyendo la fila con el campo vacío (si la tabla dice
 * «falta el dato», lo es), así que no puede separarse de lo que la tabla acepta. `DefTabla.obligatoria`
 * añade lo que la tabla deja pasar y el compilador no.
 *
 * Puro: sin IO.
 */
import { flexionUniforme, multiplicadoresReticular, volumenReticular } from "../compilador/reticular.ts";
import { materialElastico } from "../compilador/secciones.ts";
import type { FichaChapa, Seccion, Vec2, Viga } from "../compilador/fisico.ts";
import { fichaDeChapa } from "../secciones/chapas.ts";
import { leerChapa } from "./chapas.ts";
import { desnivelesVigasFisico, forjadosALosLados } from "../compilador/desniveles.ts";
import { seccionDePano } from "../compilador/vigueta.ts";
import { formaSeccion } from "../secciones/forma.ts";
import type { MultiplicadoresLamina } from "../elementos/lamina.ts";
import { Lector, leerNumero, textoClaves, type Fila } from "./celdas.ts";
import type { Objeto } from "./referencias.ts";
import { cotasPlantas } from "../compilador/cotas.ts";
import { abacosDe } from "../compilador/abacos.ts";
import { momentosInterseccion, momentosRegion } from "../compilador/poligonos.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { leerBalasto, leerTramos, tipologiaFila, TIPOS_FORJADO, viguetaFila, type Contexto, type DefTabla, type TipoForjado } from "./tablas.ts";

export interface EstadoCampo {
  obligatorio: boolean;
  /** Lo que vale vacío, si no es obligatorio y la columna lo dice (`Columna.defecto`). */
  defecto?: string;
}

/** Cada columna de la fila: si es obligatoria y lo que vale si se deja vacía. */
export function estadoCampos(def: DefTabla, f: Fila, ctx: Contexto, base?: Objeto): Record<string, EstadoCampo> {
  const r: Record<string, EstadoCampo> = {};
  for (const c of def.columnas) {
    if (c.calculada) {
      r[c.clave] = { obligatorio: false };
      continue;
    }
    const l = def.objeto({ ...f, [c.clave]: "" }, ctx, base);
    const obligatorio = (!l.ok && l.errores.some((e) => e.columna === c.clave && e.mensaje === "falta el dato")) || !!def.obligatoria?.(c.clave, f, ctx);
    const defecto = obligatorio ? undefined : c.defecto?.(f, ctx);
    r[c.clave] = defecto === undefined ? { obligatorio } : { obligatorio, defecto };
  }
  return r;
}

// ─── El croquis de un forjado ───────────────────────────────────────────────────────────────────

export interface CroquisForjado {
  tipo: TipoForjado;
  /** El contorno, si se lee (al menos 3 puntos). */
  contorno: Vec2[] | null;
  huecos: Vec2[][];
  abacos: Vec2[][];
  /** Área del contorno sin los huecos, m². */
  area: number | null;
  /** La caja del contorno: [xmin, ymin, xmax, ymax]. */
  caja: [number, number, number, number] | null;
  /** Grados desde +X: el eje 1, los nervios o las viguetas. */
  direccion: number;
  canto?: number;
  intereje?: number;
  nervio?: number;
  capa?: number;
  caseton: "perdido" | "recuperable";
  /** Unidireccional: la sección de su vigueta, si está en el modelo. */
  vigueta?: Seccion;
  /** La vigueta es de madera. */
  madera?: true;
  /** UN: la vigueta es de hormigón y se da por sus medidas (se acotan); o es metálica, con su `capa` encima. */
  porMedidas?: true;
  metalica?: true;
  /** UN4: de chapa colaborante, con lo que se dibuja de ella. */
  chapa?: { perfil: string; espesor: number; ficha: FichaChapa };
  /** Reticular: hormigón por m² de lo aligerado, m³/m² (`volumenReticular`). */
  volumen?: number;
  /** Losa de cimentación: el balasto vertical, kN/m³. */
  balasto?: number;
}

const positivo = (f: Fila, c: string): number | undefined => {
  const v = leerNumero(f[c] ?? "");
  return typeof v === "number" && v > 0 ? v : undefined;
};

/** Área con signo (positiva en sentido antihorario). */
export function areaPoligono(p: readonly Vec2[]): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const [x0, y0] = p[i]!;
    const [x1, y1] = p[(i + 1) % p.length]!;
    a += x0 * y1 - x1 * y0;
  }
  return a / 2;
}

/** Los datos del croquis de una fila de Forjados; lo que no se lee (a medio escribir) se queda fuera. */
export function croquisForjado(f: Fila, ctx: Contexto): CroquisForjado {
  const t = (f.tipo ?? "").trim().toLowerCase() || "maciza";
  const tipo: TipoForjado = (TIPOS_FORJADO as readonly string[]).includes(t) ? (t as TipoForjado) : "maciza";
  const L = new Lector(f);
  const contorno = L.puntos("contorno", { min: 3 }) ?? null;
  const huecos = L.poligonos("huecos") ?? [];
  const abacos = tipo === "reticular" ? (L.poligonos("abacos") ?? []) : [];
  const dir = leerNumero(f.direccion ?? "");
  const caseton = (f.caseton ?? "").trim().toLowerCase() === "recuperable" ? "recuperable" : "perdido";
  const r: CroquisForjado = {
    tipo,
    contorno,
    huecos,
    abacos,
    area: contorno ? Math.abs(areaPoligono(contorno)) - huecos.reduce((s, h) => s + Math.abs(areaPoligono(h)), 0) : null,
    caja: contorno
      ? [Math.min(...contorno.map((p) => p[0])), Math.min(...contorno.map((p) => p[1])), Math.max(...contorno.map((p) => p[0])), Math.max(...contorno.map((p) => p[1]))]
      : null,
    direccion: typeof dir === "number" ? dir : 0,
    caseton,
  };
  const [h, s, bw, hf] = [positivo(f, "espesor"), positivo(f, "intereje"), positivo(f, "nervio"), positivo(f, "capa")];
  if (tipo !== "unidireccional" && h) r.canto = h;
  if (tipo !== "maciza" && s) r.intereje = s;
  if (tipo === "reticular") {
    if (bw) r.nervio = bw;
    if (hf) r.capa = hf;
    if (h && s && bw && hf && bw < s && hf < h) r.volumen = volumenReticular({ h, hf, bw, s });
  }
  if (tipo === "cimentacion") {
    const k = leerBalasto((f.balasto ?? "").trim() || "x");
    if (typeof k === "number") r.balasto = k;
  }
  if (tipo === "unidireccional") {
    const v = viguetaFila(f, ctx);
    if (v) r.vigueta = v;
    const tp = tipologiaFila(f, ctx);
    if (tp === "chapa") {
      const c = leerChapa(f.chapa!);
      const ficha = typeof c === "object" ? fichaDeChapa(c) : undefined;
      if (typeof c === "object" && ficha) r.chapa = { perfil: c.perfil, espesor: c.espesor, ficha };
      if (h) r.canto = h;
    }
    if (tp === "madera") r.madera = true;
    if (tp === "metalica") r.metalica = true;
    if (tp === "hormigon") {
      r.porMedidas = true;
      if (bw) r.nervio = bw;
    }
    if (hf) r.capa = hf;
  }
  return r;
}

// ─── El croquis de una viga ─────────────────────────────────────────────────────────────────────

/** El forjado que llega a una cara de la viga. */
export interface LadoCroquisViga {
  id: string;
  tipo: TipoForjado;
  canto: number;
  /** Su cara superior respecto a la cota de la planta, m. */
  desnivel: number;
  /** La capa de arriba de un aligerado, m. */
  capa?: number;
  /** Lleva su plano (un faldón, una rampa): se dibuja en horizontal. */
  inclinado?: true;
  /** De viguetas: su ancho y su intereje, m; si son de madera y si van a lo largo de la viga (se ven en sección) o llegan a ella. */
  viguetas?: { b: number; intereje: number; madera: boolean; paralelas: boolean };
}

export interface CroquisViga {
  planta: string;
  seccion: Seccion | null;
  /** Puede ir peraltada: rectangular de hormigón y sin un forjado inclinado al lado, como exige el compilador. */
  admitePeraltada: boolean;
  peraltada: boolean;
  /** El forjado puede apoyar encima: una viga que no es de hormigón. */
  admiteBajo: boolean;
  /** El forjado apoya encima: escrito, o por defecto (una de madera con viguetas de madera encima). */
  bajo: boolean;
  /** Es de madera: su posición por defecto depende de lo que le llega. */
  madera: boolean;
  /** El eje de cálculo, en el centro de la viga y no en el plano del forjado. */
  ejeEnCentro: boolean;
  /** Su cara superior respecto a la cota de la planta, m: la que usa el cálculo (`desnivelesVigasFisico`). */
  cara: number;
  /** Lo que llega a su izquierda y a su derecha, mirándola desde su inicio. */
  lados: [LadoCroquisViga | null, LadoCroquisViga | null];
}

/** ¿Puede ir peraltada una viga con esta sección? (rectangular de hormigón, como exige el compilador) */
export const admitePeraltada = (m: ModeloFisico, s: Seccion | undefined | null): boolean => s?.forma === "rectangular" && m.materiales.find((x) => x.id === s.material)?.tipo === "hormigon";

export function croquisViga(f: Fila, ctx: Contexto): CroquisViga {
  const m = ctx.modelo;
  const seccion = m.secciones.find((x) => x.id === (f.seccion ?? "").trim()) ?? null;
  const admite = admitePeraltada(m, seccion);
  const peraltada = (f.posicion ?? "").trim().toLowerCase() === "peraltada";
  const planta = (f.planta ?? "").trim();
  const posicion = (f.posicion ?? "").trim().toLowerCase();
  const tipoMaterial = m.materiales.find((x) => x.id === seccion?.material)?.tipo;
  const admiteBajo = !!seccion && tipoMaterial !== undefined && tipoMaterial !== "hormigon";
  const r: CroquisViga = { planta, seccion, admitePeraltada: admite, peraltada, admiteBajo, bajo: false, madera: tipoMaterial === "madera", ejeEnCentro: (f.insercion ?? "").trim().toLowerCase() === "superior", cara: 0, lados: [null, null] };
  const puntos = new Lector(f).puntos("puntos", { min: 2 });
  if (!puntos || !seccion) return r;
  const v: Viga = { id: "·", planta, puntos, seccion: seccion.id, ...(peraltada && admite ? { posicion: "peraltada" } : posicion === "bajo-forjado" && admiteBajo ? { posicion } : posicion === "descolgada" ? { posicion } : {}) };
  const bajo = new Set<string>();
  r.cara = desnivelesVigasFisico({ ...m, vigas: [v] }, undefined, bajo).get(v.id) ?? 0;
  r.bajo = bajo.has(v.id);
  r.lados = forjadosALosLados(m, v).map((id): LadoCroquisViga | null => {
    const l = m.losas?.find((x) => x.id === id);
    if (l) return { id: l.id, tipo: l.cimentacion ? "cimentacion" : l.reticular ? "reticular" : "maciza", canto: l.espesor, desnivel: l.desnivel ?? 0, ...(l.reticular ? { capa: l.reticular.capa } : {}), ...(l.plano ? { inclinado: true as const } : {}) };
    const p = m.panos?.find((x) => x.id === id);
    const s = p && seccionDePano(m, p);
    const canto = p && s && (formaSeccion(s)?.h ?? 0) + (p.capa ?? 0);
    const forma = s && formaSeccion(s);
    const [q0, q1] = [puntos[0]!, puntos[puntos.length - 1]!];
    const largo = Math.hypot(q1[0] - q0[0], q1[1] - q0[1]);
    const rad = p ? (p.direccion * Math.PI) / 180 : 0;
    const paralelas = largo > 0 && Math.abs((q1[0] - q0[0]) * Math.sin(rad) - (q1[1] - q0[1]) * Math.cos(rad)) / largo < 0.17;
    // (una chapa colaborante es una losa: sin viguetas que dibujar)
    const viguetas = p && s && forma && !p.chapa ? { viguetas: { b: s.forma === "T" ? s.bw : forma.b, intereje: p.intereje, madera: m.materiales.find((x) => x.id === s.material)?.tipo === "madera", paralelas } } : {};
    return p && canto ? { ...viguetas, id: p.id, tipo: "unidireccional", canto, desnivel: p.desnivel ?? 0, ...(s.forma === "T" && !p.chapa ? { capa: s.hf } : p.capa ? { capa: p.capa } : {}), ...(p.plano ? { inclinado: true as const } : {}) } : null;
  }) as CroquisViga["lados"];
  if (r.lados.some((l) => l?.inclinado)) r.admitePeraltada = false;
  return r;
}

/** Lo que la viga sale del canto de los forjados que le llegan, m: por debajo del más bajo y por encima del más alto; null sin ninguno. */
export function vueloCanto(c: CroquisViga): { cuelga: number; sube: number } | null {
  const l = c.lados.filter((x) => x !== null);
  const h = c.seccion && formaSeccion(c.seccion)?.h;
  if (!l.length || !h) return null;
  const limpio = (v: number) => Math.max(0, Math.round(v * 1e6) / 1e6);
  return { cuelga: limpio(Math.min(...l.map((x) => x.desnivel - x.canto)) - (c.cara - h)), sube: limpio(c.cara - Math.max(...l.map((x) => x.desnivel))) };
}

// ─── La rigidez del aligerado de un reticular ───────────────────────────────────────────────────

/** Los multiplicadores de lámina, en su orden (H47), con lo que es cada uno en los ejes de la losa (1, el de los nervios de `dirección`). */
export const MULTIPLICADORES: readonly { clave: keyof MultiplicadoresLamina; nombre: string; que: string }[] = [
  { clave: "m11", nombre: "flexión según 1", que: "M11: la losa flectando con los nervios según la dirección (1)" },
  { clave: "m22", nombre: "flexión según 2", que: "M22: la losa flectando con los nervios perpendiculares (2)" },
  { clave: "m12", nombre: "torsión", que: "M12: el momento torsor de la placa" },
  { clave: "f11", nombre: "axil en su plano según 1", que: "F11: tracción o compresión en el plano de la losa, según 1" },
  { clave: "f22", nombre: "axil en su plano según 2", que: "F22: tracción o compresión en el plano de la losa, según 2" },
  { clave: "f12", nombre: "cortante en su plano", que: "F12: el rasante en el plano de la losa (la capa)" },
  { clave: "v13", nombre: "cortante vertical según 1", que: "V13: el cortante de los nervios según 1 (el alma)" },
  { clave: "v23", nombre: "cortante vertical según 2", que: "V23: el cortante de los nervios según 2 (el alma)" },
];

export interface RigidezAligerado {
  /** «calculada» si la fila no tiene multiplicadores; «dada» si tiene alguno. */
  modo: "calculada" | "dada";
  /** Los que se calcularían con los nervios (con la opción `rigidezReticular`). */
  calculados: Required<MultiplicadoresLamina>;
  /** Los que usa el cálculo: los calculados o, con «dada», los escritos (1 los que no). */
  usados: Required<MultiplicadoresLamina>;
  /** Los escritos, con «dada». */
  dados: MultiplicadoresLamina;
  /** El ν del hormigón. Los calculados van con ν = 0 en la lámina (un emparrillado no lo tiene); los dados, con éste. */
  nu: number;
  rigidez: "uniforme" | "bruta";
}

/**
 * La rigidez del aligerado de una fila de Forjados reticular, como la usa el compilador (`validar.ts`,
 * C4-h, CY3): null si no es un reticular o le falta algo para calcularla.
 */
export function rigidezAligerado(f: Fila, ctx: Contexto, rigidez: "uniforme" | "bruta" = "uniforme"): RigidezAligerado | null {
  const c = croquisForjado(f, ctx);
  if (c.tipo !== "reticular" || !c.canto || !c.intereje || !c.nervio || !c.capa || !(c.nervio < c.intereje) || !(c.capa < c.canto)) return null;
  const mat = ctx.modelo.materiales.find((x) => x.id === (f.material ?? "").trim());
  if (!mat || mat.tipo === "acero") return null;
  const { elastico } = materialElastico(mat);
  const nu = elastico.E / (2 * elastico.G) - 1;
  const g = { h: c.canto, hf: c.capa, bw: c.nervio, s: c.intereje };
  const nervios = multiplicadoresReticular(g, nu);
  const calculados = rigidez === "uniforme" ? { ...nervios, ...flexionUniforme(nu) } : nervios;
  const dados = new Lector(f).claves("multiplicadores", MULTIPLICADORES.map((m) => m.clave), { max: 100 });
  if (!dados || !Object.keys(dados).length) return { modo: "calculada", calculados, usados: calculados, dados: {}, nu, rigidez };
  const usados = Object.fromEntries(MULTIPLICADORES.map(({ clave }) => [clave, dados[clave] ?? 1])) as Required<MultiplicadoresLamina>;
  return { modo: "dada", calculados, usados, dados, nu, rigidez };
}

// ─── Los tramos de un pilar ─────────────────────────────────────────────────────────────────────

export interface TramoPilar {
  /** La planta de su cabeza (la que nombra el tramo en `tramos`). */
  cabeza: string;
  /** La de su base. */
  base: string;
  /** m, de la cota de la base a la de la cabeza (null si una de las dos no tiene cota). */
  altura: number | null;
  /** La sección que lleva: la suya o la del pilar. */
  seccion: string;
  /** ¿Tiene una suya en `tramos`? (Una igual a la del pilar no cuenta: se quita al escribir.) */
  propia: boolean;
}

export interface TramosPilar {
  /** De la cabeza a la base, como las plantas del modelo. */
  tramos: TramoPilar[];
  /** Lo escrito en `tramos` que no es de ningún tramo del pilar (otra planta, o la de su base). */
  fuera: { planta: string; seccion: string }[];
}

/**
 * Los tramos de una fila de Pilares, uno por planta entre su arranque y su cabeza, con la sección de
 * cada uno: la de `tramos` por la planta de su cabeza o, si no, la del pilar (`topologia.ts`). Null
 * si el arranque o la cabeza no se leen, o si la celda de los tramos está mal escrita.
 */
export function tramosPilar(f: Fila, ctx: Contexto): TramosPilar | null {
  const plantas = ctx.modelo.plantas;
  const ids = plantas.map((p) => p.id);
  const [a, b] = [ids.indexOf((f.hasta ?? "").trim()), ids.indexOf((f.desde ?? "").trim())];
  if (a < 0 || b < 0 || !(a < b)) return null;
  const leidos = leerTramos(f.tramos ?? "");
  if (leidos.error) return null;
  const general = (f.seccion ?? "").trim();
  const cotas = cotasPlantas(plantas);
  const tramos: TramoPilar[] = [];
  for (let k = a; k < b; k++) {
    const propia = leidos.tramos.find((t) => t.planta === ids[k]);
    const [zc, zb] = [cotas[k], cotas[k + 1]];
    tramos.push({
      cabeza: ids[k]!,
      base: ids[k + 1]!,
      altura: zc === null || zc === undefined || zb === null || zb === undefined ? null : Number((zc - zb).toPrecision(12)),
      seccion: propia?.seccion ?? general,
      propia: !!propia && propia.seccion !== general,
    });
  }
  const dentro = new Set(tramos.map((t) => t.cabeza));
  return { tramos, fuera: leidos.tramos.filter((t) => !dentro.has(t.planta)) };
}

/**
 * La celda `tramos` con las secciones de algunos tramos cambiadas (`cambios`, por la planta de su
 * cabeza): sólo los que no llevan la del pilar, de la cabeza a la base. Lo de `fuera` se conserva
 * salvo con `sinFuera`: quitarlo es una decisión del ingeniero, no un efecto de cambiar otro tramo.
 */
export function textoTramos(t: TramosPilar, general: string, cambios: Readonly<Record<string, string>>, sinFuera = false): string {
  const g = general.trim();
  const dentro = t.tramos.map((x) => ({ planta: x.cabeza, seccion: (cambios[x.cabeza] ?? x.seccion).trim() })).filter((x) => x.seccion && x.seccion !== g);
  return [...dentro, ...(sinFuera ? [] : t.fuera)].map((x) => `${x.planta}: ${x.seccion}`).join("; ");
}

/** Los ocho con 3 cifras significativas, para empezar «la mía» desde los calculados. */
export function textoMultiplicadores(m: MultiplicadoresLamina): string {
  return textoClaves(
    Object.fromEntries(MULTIPLICADORES.flatMap(({ clave }) => (m[clave] === undefined ? [] : [[clave, Number(m[clave]!.toPrecision(3))]]))),
    MULTIPLICADORES.map((x) => x.clave),
  );
}

// ─── La fracción maciza de un reticular ─────────────────────────────────────────────────────────

/**
 * La fracción del área de un reticular que son ábacos (los dibujados y los de los pilares, MA2,
 * resueltos como en el compilador), para el peso medio informativo de la ficha (`pesoMedioConMacizo`):
 * null si no es un reticular del modelo o no tiene ábacos.
 */
export function fraccionAbacos(m: ModeloFisico, id: string): number | null {
  // Sólo los de esta losa (antes, `resolverAbacos` de todo el edificio: 10 ms en cada render de la ficha
  // en el reticular de 7 plantas)
  const l = m.losas?.find((x) => x.id === id);
  let ab: readonly (readonly Vec2[])[] = [];
  try {
    ab = l?.reticular ? abacosDe(m, l) : [];
  } catch {
    // Un modelo mal formado (lo dice el validador), como en `resolverAbacos`
    return null;
  }
  if (!l || !ab.length) return null;
  const region = { contorno: l.contorno, huecos: l.huecos ?? [] };
  const A = Math.abs(momentosRegion(region).A);
  if (!(A > 0)) return null;
  return Math.min(1, ab.reduce((t, x) => t + Math.abs(momentosInterseccion(region, x).A), 0) / A);
}
