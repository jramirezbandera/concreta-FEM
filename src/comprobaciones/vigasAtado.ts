/**
 * CO5-j (`docs/fem3d/comprobaciones.md` §8.35): las vigas de cimentación entre zapatas, centradoras y
 * de atado (riostras). Están fuera del modelo, como las zapatas (CO-j): el cálculo no las ve.
 *
 * **Qué llevan:**
 *  - **Una centradora** (la que la zapata de un pilar de medianera o de esquina tiene en sus
 *    `centradoras`), el cortante y el momento con los que el módulo de zapatas equilibra la
 *    excentricidad de esa zapata (`calcIsolatedFooting`: ΔN = (R·e − M)/ℓ, constante entre zapatas, y
 *    M = ΔN·(ℓ − s) a la distancia s del pilar excéntrico, nulo en el eje del pilar interior), en todas
 *    las combinaciones de ELU y en la ELS cuasipermanente. En la zona del arranque, los mayores de los
 *    que tiene **dentro** de esa zapata (`dentroZapata.ts`): ahí está el flector máximo, donde se anula
 *    el cortante, y el mayor cortante, en la cara del pilar.
 *  - **Todas** (las centradoras también atan), el axil de la NCSE-02 §4.3.2: tracción y compresión
 *    iguales a la carga sísmica horizontal transmitida en cada apoyo; aquí, la mayor fuerza horizontal
 *    de la base de sus dos pilares en las combinaciones sísmicas de ELU. Sin situación sísmica no hay
 *    axil: una viga de atado sólo tiene sus mínimos.
 *
 * **Cómo se comprueban:** como un vano de viga, con el módulo de vigas de Concreta (`comprobarVano`: la
 * flexión, el cortante, la fisuración, las cuantías y las separaciones), en tres zonas entre las caras
 * de las dos zapatas; y además, aquí:
 *  - el axil de atado: la tracción con todo el acero longitudinal y la compresión con la sección (sin
 *    pandeo: la viga va hormigonada contra el terreno);
 *  - en una centradora, la flexión de las combinaciones sísmicas con esa tracción (el M–N del módulo);
 *  - la armadura mínima de las dos caras, aunque no traccionen.
 * La flecha no se comprueba (la viga va sobre el terreno). El armado es corrido de zapata a zapata.
 *
 * **Proponer:** la sección del proyecto o, sin ella, la primera de `SECCIONES_ATADO` que tiene armado;
 * y el armado, de las tablas de las vigas (`tablaBarras`, `tablaCercos`), subiendo lo que arregla la
 * fila que falla y bajando después cada cosa un puesto mientras cumpla.
 *
 * Lo que no se comprueba no sale nunca como «cumple»: va a `pendientes`.
 */
import { tablaDe } from "./armar/zapatas.ts";
import { fijaDe, motivoConFijas } from "./fijas.ts";
import { DATOS_ARMADO, armadoViga, type ArmadoVanoViga, type BarrasCara, type DatosArmado, type VigaCimentacion } from "./armado.ts";
import { tablaBarras, tablaCercos } from "./armar/vigas.ts";
import { comprobarVano, entradaModuloViga, type FilaViga, type GeometriaViga } from "./comprobar/vigas.ts";
import type { CentradoraZapata, EsfuerzoCentradora } from "./comprobar/zapatas.ts";
import type { DemandasVano, DemandasViga, DemandasZona, ExtremoViga, ZonaViga } from "./demandas/vigas.ts";
import { calcRCBeam } from "./concreta/lib/calculations/rcBeams.ts";
import { beamMNCapacity } from "./concreta/lib/calculations/rcBeamMN.ts";
import { toStatus, type CheckRow, type CheckStatus } from "./concreta/lib/calculations/types.ts";
import { getBarArea } from "./concreta/data/rebar.ts";
import { dec } from "./concreta/lib/units/format.ts";
import type { Material, Seccion } from "../compilador/fisico.ts";

/** Las secciones que se proponen (b × h, m), de menos a más: sin sección en el proyecto, la primera que tiene armado. */
import type { Portico } from "./porticos.ts";
export const SECCIONES_ATADO: readonly (readonly [number, number])[] = [
  [0.4, 0.4],
  [0.4, 0.5],
  [0.4, 0.6],
  [0.4, 0.7],
  [0.5, 0.7],
  [0.5, 0.8],
  [0.5, 0.9],
  [0.6, 0.9],
  [0.6, 1.0],
  [0.6, 1.2],
  [0.8, 1.2],
  [0.8, 1.5],
];

/** Al proponer la sección, se prefiere la primera que se arma con barras de hasta este diámetro (mm): antes más canto que Ø25. */
export const DIAMETRO_PREFERIDO = 20;

/** El axil de atado de la NCSE-02 §4.3.2, kN: la mayor fuerza horizontal de la base de un pilar en las combinaciones sísmicas. */
export interface AxilAtado {
  valor: number;
  comb: string;
  pilar: string;
}

/** Lo que lleva una viga de cimentación. */
export interface DemandasVigaCimentacion {
  id: string;
  de: string;
  a: string;
  tipo: "centradora" | "atado";
  /** m, entre los ejes de los dos pilares (en una centradora, la proyectada del módulo de zapatas). */
  luz: number;
  /** m, del eje de cada pilar a la cara de su zapata hacia la viga (0 sin zapata con dimensiones). */
  caraDe: number;
  caraA: number;
  /** Los esfuerzos de la centradora, del módulo de zapatas (con la zapata de `de`). */
  centradora?: CentradoraZapata;
  /** Hay combinaciones de la ELS cuasipermanente (sin ellas, la fisuración no se comprueba). */
  conCp: boolean;
  /** null sin situación sísmica (o sin fuerza horizontal en ella). */
  axil: AxilAtado | null;
  /** Lo que impide comprobarla (la zapata de `de` no tiene dimensiones…). */
  pendientes: string[];
  /**
   * Fase ZT: la viga va en el cálculo (sobre el terreno): su vano entre las caras de las zapatas, con
   * sus esfuerzos del modelo en todas las combinaciones de ELU y en la ELS cuasipermanente
   * (`demandasTramoViga`). Con él, no se usa `centradora`.
   */
  modelo?: DemandasVano;
  /** Fase ZT: del modelo, el mayor momento de las combinaciones sísmicas que tracciona cada cara (va con el axil de atado). */
  flexionSismo?: { superior?: EsfuerzoCentradora; inferior?: EsfuerzoCentradora };
}

/** Los grupos de armado de una viga de cimentación: el suyo es corrido. */
export type GrupoAtado = "inferior" | "superior" | "cercos" | "seccion";

export interface FilaAtado extends Omit<FilaViga, "grupo"> {
  grupo: GrupoAtado;
}

export interface ComprobacionVigaCimentacion {
  cumple: boolean;
  filas: FilaAtado[];
  aprovechamiento: number;
  pendientes: { motivo: string }[];
  llamadas: number;
}

/** Una viga con sección y armado: la que se puede comprobar. */
/**
 * El pórtico de una viga de cimentación, para su despiece (`despieceVigas.ts`): un vano entre las caras
 * de las dos zapatas, que hacen de apoyos (de su cara de fuera a la que da a la viga). La x, desde el
 * eje del pilar `de`. Sin sección, no se arma (`geometria` no está).
 */
export function porticoVigaCimentacion(v: { clave: string; id: string; de: string; a: string; planta: string; luz: number; caras: readonly [number, number]; fuera: readonly [number, number]; seccion?: { b: number; h: number }; fck: number }): Portico {
  const [desde, hasta] = [v.caras[0], v.luz - v.caras[1]];
  // Una zapata sin dimensiones: el apoyo, 15 cm a cada lado del eje del pilar
  const fuera = (x: number) => (x > 1e-9 ? x : 0.15);
  return {
    id: v.id,
    planta: v.planta,
    nombre: `${v.de} – ${v.a}`,
    vigas: [{ id: v.id, invertida: false, x: [desde, hasta] }],
    apoyos: [
      { objeto: v.de, tipo: "pilar", eje: 0, caras: [-fuera(v.fuera[0]), Math.max(desde, 0.15)] },
      { objeto: v.a, tipo: "pilar", eje: v.luz, caras: [Math.min(hasta, v.luz - 0.15), v.luz + fuera(v.fuera[1])] },
    ],
    vanos: [{ clave: v.clave, viga: v.id, vano: 0, invertida: false, desde, hasta, apoyos: [0, 1], seccion: v.seccion ? `${v.seccion.b / 1000} × ${v.seccion.h / 1000}` : "sin sección", ...(v.seccion ? { geometria: { b: v.seccion.b, h: v.seccion.h, fck: v.fck } } : {}) }],
    x: [-fuera(v.fuera[0]), v.luz + fuera(v.fuera[1])],
    quiebros: [],
  };
}

export type VigaCompleta = VigaCimentacion & { b: number; h: number; armado: ArmadoVanoViga };
export const vigaCompleta = (v: VigaCimentacion | undefined): v is VigaCompleta => !!v && v.b !== undefined && v.h !== undefined && !!v.armado;

/** Los datos de armado de una viga de cimentación: los de la obra, con el recubrimiento de las zapatas (va contra el terreno). */
export function datosAtado(d: DatosArmado | undefined): DatosArmado {
  return { ...d, recubrimiento: d?.recubrimientoZapatas ?? DATOS_ARMADO.recubrimientoZapatas };
}

const FRACCIONES = [0, 0.25, 0.75, 1] as const;
const ZONAS: readonly ZonaViga[] = ["inicio", "centro", "fin"];

/** El vano de viga que se le da al módulo: tres zonas entre las caras de las zapatas, con el momento mayor de cada una. */
export function vanoDe(d: DemandasVigaCimentacion): DemandasVano | { motivo: string } {
  // Fase ZT: la del modelo
  if (d.modelo) return d.modelo;
  const [desde, hasta] = [d.caraDe, d.luz - d.caraA];
  if (!(hasta - desde > 0.05)) return { motivo: "entre las dos zapatas no queda viga (se tocan o se pisan)" };
  const c = d.centradora;
  // El momento a la distancia s del pilar excéntrico, con el de la cara de su zapata: M·(ℓ − s)/(ℓ − dCara)
  const brazo = d.luz - (c?.dCara ?? desde);
  const en = (e: EsfuerzoCentradora | undefined, s: number) => (e && brazo > 0 ? (e.Md * Math.max(0, d.luz - s)) / brazo : 0);
  const nulo = (s: number): ExtremoViga => ({ valor: 0, s, comb: "", esfuerzos: [0, 0, 0, 0, 0, 0] });
  const zonas: DemandasZona[] = ZONAS.map((zona, k) => {
    const [s0, s1] = [desde + FRACCIONES[k]! * (hasta - desde), desde + FRACCIONES[k + 1]! * (hasta - desde)];
    if (!c) return { zona, desde: s0, hasta: s1, positivo: nulo(s0), negativo: nulo(s0), cortante: nulo(s0), torsion: nulo(s0), cpPositivo: d.conCp ? nulo(s0) : null, cpNegativo: d.conCp ? nulo(s0) : null };
    const momento = (e: EsfuerzoCentradora | undefined, signo: 1 | -1, dentro?: EsfuerzoCentradora): ExtremoViga => {
      // En el arranque, el mayor de dentro de la zapata
      if (k === 0 && dentro && dentro.Md > en(e, s0)) return { valor: signo * dentro.Md, s: s0, comb: dentro.comb, esfuerzos: [0, 0, dentro.Vd, 0, signo * dentro.Md, 0] };
      const M = signo * en(e, s0);
      return e ? { valor: M, s: s0, comb: e.comb, esfuerzos: [0, 0, e.Vd, 0, M, 0] } : nulo(s0);
    };
    // El cortante es el mismo en toda la viga; su cara traccionada, la de su combinación
    const V = c.Vd ?? 0;
    const Vdentro = k === 0 && (c.dentro?.cortante?.Vd ?? 0) > V ? c.dentro!.cortante! : null;
    const arriba = (c.superior?.Vd ?? -1) >= (c.inferior?.Vd ?? -1);
    const cortante: ExtremoViga = Vdentro ? { valor: Vdentro.Vd, s: s0, comb: Vdentro.comb, esfuerzos: [0, 0, Vdentro.Vd, 0, -Vdentro.Md, 0] } : { valor: V, s: s0, comb: c.comb ?? "", esfuerzos: [0, 0, V, 0, arriba ? -en(c.superior, s0) : en(c.inferior, s0), 0] };
    return {
      zona,
      desde: s0,
      hasta: s1,
      positivo: momento(c.inferior, 1, c.dentro?.inferior),
      negativo: momento(c.superior, -1, c.dentro?.superior),
      cortante,
      torsion: nulo(s0),
      cpPositivo: d.conCp ? momento(c.cpInferior, 1, c.dentro?.cpInferior) : null,
      cpNegativo: d.conCp ? momento(c.cpSuperior, -1, c.dentro?.cpSuperior) : null,
    };
  });
  return { indice: 0, desde, hasta, apoyos: [d.de, d.a], torsionEquilibrio: false, zonas, empotramiento: [null, null], flecha: null };
}

/** La viga como la ve el módulo de vigas: su sección rectangular y su hormigón. */
export function comoViga(d: Pick<DemandasVigaCimentacion, "id">, b: number, h: number, fck: number): DemandasViga {
  const seccion = { id: `${dec(b, 2)} × ${dec(h, 2)}`, forma: "rectangular", b, h, material: "hormigon" } as unknown as Seccion;
  const material = { id: `HA-${fck}`, tipo: "hormigon", fck } as Material;
  return { viga: d.id, seccion, material, axilSinValor: true, situaciones: [], combinaciones: 0, vanos: [] };
}

/** El mayor momento de las combinaciones sísmicas que tracciona una cara: en una centradora, también dentro de su zapata. */
export function flexionConSismo(d: DemandasVigaCimentacion, cara: "superior" | "inferior"): EsfuerzoCentradora | undefined {
  const k = `${cara}Sismo` as const;
  const [fuera, dentro] = [d.centradora?.[k] ?? d.flexionSismo?.[cara], d.centradora?.dentro?.[k]];
  return dentro && dentro.Md > (fuera?.Md ?? 0) ? dentro : fuera;
}

const GRUPO: Record<FilaViga["grupo"], GrupoAtado> = { inferior: "inferior", superior: "superior", superiorInicio: "superior", superiorFin: "superior", cercos: "cercos", cercosInicio: "cercos", cercosFin: "cercos", piel: "seccion", seccion: "seccion" };
const gravedad = (e: CheckStatus) => (e === "fail" ? 2 : e === "warn" ? 1 : 0);
const A = (b: BarrasCara) => b.n * getBarArea(b.diametro);

/** Comprueba una viga de cimentación con su sección (m), su hormigón y su armado. */
export function comprobarVigaCimentacion(d: DemandasVigaCimentacion, b: number, h: number, fck: number, armado: ArmadoVanoViga, datos?: DatosArmado): ComprobacionVigaCimentacion {
  const pendientes: { motivo: string }[] = d.pendientes.map((motivo) => ({ motivo }));
  const vacia = (): ComprobacionVigaCimentacion => ({ cumple: false, filas: [], aprovechamiento: 0, pendientes, llamadas: 0 });
  const v = vanoDe(d);
  if ("motivo" in v) {
    pendientes.push({ motivo: v.motivo });
    return vacia();
  }
  // Corrido: sin refuerzos de apoyo
  const a = armadoViga({ inferior: armado.inferior, superior: armado.superior, cercos: armado.cercos, ...(armado.piel ? { piel: armado.piel } : {}) }, datosAtado(datos));
  const c = comprobarVano(comoViga(d, b, h, fck), v, a);
  for (const p of c.pendientes) if (!pendientes.some((x) => x.motivo === p.motivo)) pendientes.push({ motivo: p.motivo });
  const filas = new Map<string, FilaAtado>(c.filas.map((f) => [f.id, { ...f, grupo: GRUPO[f.grupo] }]));
  let llamadas = c.llamadas;
  const anotar = (fila: CheckRow, grupo: GrupoAtado, comb?: string, informativa = false) => {
    const u = fila.status === "neutral" ? 0 : Number.isFinite(fila.utilization) ? fila.utilization : fila.status === "fail" ? Infinity : 0;
    const previa = filas.get(fila.id);
    if (previa && !(gravedad(fila.status) > gravedad(previa.estado) || (gravedad(fila.status) === gravedad(previa.estado) && u > previa.aprovechamiento))) return;
    filas.set(fila.id, { id: fila.id, descripcion: fila.description, articulo: fila.article, aprovechamiento: u, estado: fila.status, ...(informativa ? { informativa: true as const } : {}), ...(comb ? { comb } : {}), grupo, fila });
  };
  const g: GeometriaViga = { b: 1000 * b, h: 1000 * h, fck };
  const mn = (traccion: BarrasCara, compresion: BarrasCara, N: number) =>
    beamMNCapacity({ b: g.b, h: g.h, fck, fyk: a.fyk, cover: a.recubrimiento, stirrupDiam: a.cercos.diametro, tensNBars: traccion.n, tensBarDiam: traccion.diametro, compNBars: compresion.n, compBarDiam: compresion.diametro }, N);

  // ─── La armadura mínima de las dos caras, aunque no traccionen (una riostra no tiene momento) ────
  const r = calcRCBeam(entradaModuloViga(g, a, "centro", { positivo: 0, negativo: 0, cortante: 0, cpPositivo: 0, cpNegativo: 0 }));
  llamadas++;
  if (r.valid && r.vano.valid && r.apoyo.valid) {
    for (const [cara, texto, sec, grupo] of [["inf", "cara inferior", r.vano, "inferior"], ["sup", "cara superior", r.apoyo, "superior"]] as const) {
      const minima = sec.checks.find((f) => f.id === "as-min");
      if (minima && ![...filas.keys()].some((id) => id.endsWith(`/${cara}-as-min`))) anotar({ ...minima, id: `minimos/${cara}-as-min`, description: `Armadura mínima, ${texto}: ${minima.description}` }, grupo);
    }
  }

  // ─── El axil de atado (NCSE-02 §4.3.2) ─────────────────────────────────────────────────────────
  if (d.axil && d.axil.valor > 0) {
    const N = d.axil.valor;
    const puro = mn(a.inferior, a.superior, 0);
    const dato = `N = ${dec(N, 1)} kN (base de ${d.axil.pilar})`;
    const ut = puro.NtRd > 0 ? N / puro.NtRd : Infinity;
    anotar({ id: "atado-traccion", description: "Axil de atado, tracción: NEd ≤ As·fyd (todo el acero longitudinal)", value: dato, limit: `${dec(puro.NtRd, 1)} kN`, utilization: ut, status: toStatus(ut), article: "NCSE-02 §4.3.2 · CE Anejo 19 §6.1" }, A(a.inferior) <= A(a.superior) ? "inferior" : "superior", d.axil.comb);
    const uc = puro.NRdMax > 0 ? N / puro.NRdMax : Infinity;
    anotar({ id: "atado-compresion", description: "Axil de atado, compresión: NEd ≤ fcd·Ac + As·fyd (sin pandeo: contra el terreno)", value: dato, limit: `${dec(puro.NRdMax, 1)} kN`, utilization: uc, status: toStatus(uc), article: "NCSE-02 §4.3.2 · CE Anejo 19 §6.1" }, "seccion", d.axil.comb);
    // En una centradora, su flexión de las combinaciones sísmicas con esa tracción
    for (const [cara, texto, e, traccion, compresion, grupo] of [
      ["sup", "cara superior", flexionConSismo(d, "superior"), a.superior, a.inferior, "superior"],
      ["inf", "cara inferior", flexionConSismo(d, "inferior"), a.inferior, a.superior, "inferior"],
    ] as const) {
      if (!e || !(e.Md > 0)) continue;
      const x = mn(traccion, compresion, -N);
      const u = x.mode === "ok" && x.MRd > 0 ? e.Md / x.MRd : Infinity;
      anotar({ id: `inicio/${cara}-flexotraccion-sismo`, description: `${d.modelo ? "Del cálculo" : `En la zapata de ${d.de}`}, ${texto}: flexión sísmica con la tracción de atado, MEd ≤ MRd(N)`, value: `${dec(e.Md, 1)} kN·m (N = ${dec(N, 1)} kN)`, limit: `${dec(Math.max(0, x.MRd), 1)} kN·m`, utilization: u, status: toStatus(u), article: "NCSE-02 §4.3.2 · CE Anejo 19 §6.1" }, grupo, e.comb);
    }
  } else
    anotar({ id: "atado-axil", description: "Axil de atado: no hay situación sísmica (sólo sus mínimos y, si es centradora, su flexión)", value: "—", limit: "—", utilization: 0, status: "neutral", neutral: true, article: "NCSE-02 §4.3.2" }, "seccion", undefined, true);

  const lista = [...filas.values()];
  return { cumple: pendientes.length === 0 && lista.length > 0 && lista.every((f) => f.estado !== "fail"), filas: lista, aprovechamiento: lista.reduce((m, f) => Math.max(m, f.aprovechamiento), 0), pendientes, llamadas };
}

export interface PropuestaVigaCimentacion {
  /** null: no hay propuesta (`motivo`). */
  viga: VigaCompleta | null;
  comprobacion: ComprobacionVigaCimentacion | null;
  probados: number;
  motivo?: string;
}

/**
 * Propone una viga de cimentación: su sección (la de `previa` si la tiene; si no, la primera de
 * `SECCIONES_ATADO` con armado) y su armado corrido de las tablas de las vigas.
 */
export function proponerVigaCimentacion(d: DemandasVigaCimentacion, previa: Pick<VigaCimentacion, "de" | "a" | "b" | "h" | "material" | "armado" | "fijas">, fck: number, datos?: DatosArmado): PropuestaVigaCimentacion {
  if (d.pendientes.length) return { viga: null, comprobacion: null, probados: 0, motivo: d.pendientes.join("; ") };
  const secciones: (readonly [number, number])[] = previa.b !== undefined && previa.h !== undefined ? [[previa.b, previa.h]] : [...SECCIONES_ATADO];
  const rec = datosAtado(datos).recubrimiento!;
  let probados = 0;
  let ultima: ComprobacionVigaCimentacion | null = null;
  let motivo = "ninguna sección de la tabla basta";
  let primera: PropuestaVigaCimentacion | undefined;
  for (const [b, h] of secciones) {
    // Lo que ha puesto el usuario: una tabla de un solo puesto
    const deTabla = tablaBarras(1000 * b, rec);
    const tablas = { inferior: tablaDe(previa, "armado.inferior", deTabla), superior: tablaDe(previa, "armado.superior", deTabla), cercos: tablaDe(previa, "armado.cercos", tablaCercos(1000 * b, rec)) };
    const piel = fijaDe<BarrasCara>(previa, "armado.piel");
    if (!deTabla.length) {
      motivo = `en el ancho de ${Math.round(1000 * b)} mm no caben dos barras con ese recubrimiento`;
      continue;
    }
    const p = { inferior: 0, superior: 0, cercos: 0 };
    const limite = { inferior: tablas.inferior.length, superior: tablas.superior.length, cercos: tablas.cercos.length };
    const armado = (x: typeof p): ArmadoVanoViga => ({ inferior: tablas.inferior[x.inferior]!, superior: tablas.superior[x.superior]!, cercos: tablas.cercos[x.cercos]!, ...(piel ? { piel } : {}) });
    const probar = (x: typeof p) => {
      probados++;
      return comprobarVigaCimentacion(d, b, h, fck, armado(x), datos);
    };
    const falla = (c: ComprobacionVigaCimentacion) => c.filas.find((f) => f.estado === "fail");
    let c = probar(p);
    let vale = true;
    for (;;) {
      if (c.pendientes.length) {
        motivo = c.pendientes.map((x) => x.motivo).join("; ");
        vale = false;
        break;
      }
      const f = falla(c);
      if (!f) break;
      if (f.grupo === "seccion" || p[f.grupo] + 1 >= limite[f.grupo]) {
        motivo = motivoConFijas(`ningún armado de las tablas cumple «${f.descripcion}»${f.comb ? ` (${f.comb})` : ""}: la sección no basta`, previa);
        vale = false;
        break;
      }
      p[f.grupo]++;
      c = probar(p);
    }
    ultima = c;
    if (!vale) {
      // Lo que no es de la sección (la zapata sin dimensiones, las zapatas que se tocan) no lo arregla otra mayor
      if (c.pendientes.length && !c.filas.length) break;
      continue;
    }
    // Bajar: cada armadura, un puesto, mientras siga sin fallar nada
    for (let cambia = true; cambia; ) {
      cambia = false;
      for (const grupo of ["cercos", "superior", "inferior"] as const) {
        if (p[grupo] === 0) continue;
        const x = { ...p, [grupo]: p[grupo] - 1 };
        const cx = probar(x);
        if (falla(cx) || cx.pendientes.length) continue;
        Object.assign(p, x);
        c = cx;
        cambia = true;
      }
    }
    const propuesta: PropuestaVigaCimentacion = { viga: { de: previa.de, a: previa.a, b, h, ...(previa.material !== undefined ? { material: previa.material } : {}), armado: armado(p), ...(previa.fijas?.length ? { fijas: [...previa.fijas] } : {}) }, comprobacion: c, probados };
    // Con barras de hasta `DIAMETRO_PREFERIDO`, ésta; si no, se guarda y se prueba una sección mayor
    if (Math.max(tablas.inferior[p.inferior]!.diametro, tablas.superior[p.superior]!.diametro) <= DIAMETRO_PREFERIDO) return propuesta;
    primera ??= propuesta;
  }
  if (primera) return { ...primera, probados };
  return { viga: null, comprobacion: ultima, probados, motivo };
}
