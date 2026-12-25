/**
 * Fase CO2 (`docs/fem3d/comprobaciones.md` §4.4): proponer el armado de un vano de viga.
 *
 * Como en los pilares, proponer es elegir de unas tablas y el juez es la comprobación
 * (`comprobarVano`: el módulo de vigas de Concreta, la flecha y la torsión); aquí no hay ninguna
 * fórmula de armado. Determinista.
 *
 * Un vano tiene varias armaduras (la inferior, la superior corrida y la de cada apoyo, los cercos del
 * centro y los de cada apoyo, y las barras de piel), cada una con su tabla, de menos a más acero. Se
 * empieza por la primera de cada tabla; cada fila que falla dice qué armadura hay que aumentar
 * (`FilaViga.grupo`), y ésa pasa a la siguiente de su tabla, hasta que no falla ninguna. Al final se
 * intenta bajar cada una un puesto, por si otra que subió después la hizo innecesaria: lo propuesto
 * cumple, y con cualquiera de sus armaduras un puesto más abajo, no.
 *
 * Las tablas:
 *  - barras de una cara: de 2 a 12 del mismo diámetro (12, 16, 20 o 25) que quepan en el ancho con
 *    25 mm libres entre ellas (el árido de 20 mm más 5, CE A19 §8.2(2)), de menos a más acero;
 *  - cercos: Ø6, Ø8 o Ø10 a 300, 250, 200, 150, 125, 100, 75 o 60 mm, de 2, 3, 4 o 6 ramas (las que
 *    caben a 60 mm o más entre ejes). Primero los de 2 ramas, de menos a más acero, y luego los de
 *    más: sólo llevan más de dos las vigas que lo necesitan (una plana, por la separación
 *    transversal de 0,75·d del §9.2.2(8));
 *  - una sola barra por cara (CO2-p), si en el ancho no caben dos (o si el usuario ha puesto una): del 12 al
 *    25, con ganchos de una rama en lugar de cercos. Sólo en vigas de hasta `ANCHO_UNA_BARRA`;
 *  - piel: de 0 a 5 barras Ø12 por cara lateral (sólo las pide la torsión de equilibrio).
 * La armadura superior de un apoyo no baja de la corrida, ni sus cercos de los del centro.
 *
 * Con `fijas`, la superior de la zona de un apoyo es la dada y no se mueve (la que se ha igualado con
 * el vano del otro lado, CO2-k): se propone lo demás con ella.
 *
 * Con `usuario`, las armaduras que ha puesto el usuario (`fijas.ts`) tampoco se mueven: entran en su
 * tabla, aunque no fueran de ella, y se propone lo demás. Si una se queda corta, lo demás se propone
 * igual y `aviso` dice cuál y por qué; lo que falla por ella no pasa a otra armadura.
 */
import { ANCHO_UNA_BARRA, armadoViga, ramasDe, REFUERZO_DE, textoBarras, type ArmadoVanoViga, type BarrasCara, type CercosViga, type DatosArmado } from "../armado.ts";
import { conMarcas, esFija, motivoConFijas } from "../fijas.ts";
import { comprobarVano, geometriaViga, type ComprobacionVano, type FilaViga, type GrupoArmado } from "../comprobar/vigas.ts";
import type { DemandasVano, DemandasViga } from "../demandas/vigas.ts";

export const DIAMETROS_VIGA = [12, 16, 20, 25] as const;
export const BARRAS_MAXIMO = 12;
export const DIAMETROS_CERCO = [6, 8, 10, 12] as const;
/** Los cercos de Ø12 (decisión del usuario, 2026-12-05), sólo si con hasta este diámetro no basta: a igual acero, un cØ12/300 junto a un apoyo no es lo que se hace en obra. */
export const CERCO_HABITUAL = 10;
export const SEPARACIONES_CERCO = [300, 250, 200, 150, 125, 100, 75, 60] as const;
export const PIEL_MAXIMO = 5;
export const DIAMETRO_PIEL = 12;

const iguales = (a: BarrasCara, b: BarrasCara) => a.n === b.n && a.diametro === b.diametro;
const mismosCercos = (a: CercosViga, b: CercosViga) => a.diametro === b.diametro && a.separacion === b.separacion && ramasDe(a) === ramasDe(b);

/** Separación libre mínima entre las barras de la tabla, mm: el árido de 20 mm más 5 (CE A19 §8.2(2)). */
export const SEPARACION_LIBRE = 25;

const area = (d: number) => (Math.PI * d * d) / 4;

/** Las barras de una cara de una viga de ancho b (mm), de menos a más acero (a igual área, menos barras). Sólo las que caben. */
export function tablaBarras(b: number, recubrimiento: number, ademas: readonly BarrasCara[] = []): BarrasCara[] {
  const tabla: BarrasCara[] = [];
  // El hueco entre los cercos (con el más fino) y la separación libre mínima entre barras: máx(Ø, 25 mm)
  const hueco = b - 2 * recubrimiento - 2 * DIAMETROS_CERCO[0];
  for (const diametro of DIAMETROS_VIGA) for (let n = 2; n <= BARRAS_MAXIMO; n++) if (n * diametro + (n - 1) * Math.max(diametro, SEPARACION_LIBRE) <= hueco + 1e-9) tabla.push({ n, diametro });
  for (const x of ademas) if (!tabla.some((y) => iguales(x, y))) tabla.push({ n: x.n, diametro: x.diametro });
  return tabla
    .map((t, i) => ({ t, i, a: t.n * area(t.diametro) }))
    .sort((p, q) => p.a - q.a || p.t.n - q.t.n || p.i - q.i)
    .map((x) => x.t);
}

/** CO2-p: una sola barra por cara, para una viga estrecha en la que no caben dos. */
export function tablaUnaBarra(b: number, recubrimiento: number, ademas: readonly BarrasCara[] = []): BarrasCara[] {
  const hueco = b - 2 * recubrimiento - 2 * DIAMETROS_CERCO[0];
  const tabla: BarrasCara[] = DIAMETROS_VIGA.filter((d) => d <= hueco + 1e-9).map((diametro) => ({ n: 1, diametro }));
  for (const x of ademas) if (!tabla.some((y) => iguales(x, y))) tabla.push({ n: x.n, diametro: x.diametro });
  return tabla.sort((p, q) => p.diametro - q.diametro);
}

export const RAMAS_CERCO = [2, 3, 4, 6] as const;
/** Separación mínima entre los ejes de dos ramas de un cerco, mm. */
export const SEPARACION_RAMAS = 60;

/** Los cercos de una viga de ancho b (mm): de menos a más ramas y, con las mismas, de menos a más acero por metro (a igual acero, más separados), con los de Ø12 detrás de los de hasta Ø10 (`CERCO_HABITUAL`). */
export function tablaCercos(b: number, recubrimiento: number, ademas: readonly CercosViga[] = [], ganchos = false): CercosViga[] {
  const ramas = ganchos ? [1] : RAMAS_CERCO.filter((r) => r === 2 || (b - 2 * recubrimiento - DIAMETROS_CERCO[0]) / (r - 1) >= SEPARACION_RAMAS);
  const tabla: CercosViga[] = [];
  for (const r of ramas) for (const diametro of DIAMETROS_CERCO) for (const separacion of SEPARACIONES_CERCO) tabla.push({ diametro, separacion, ...(r !== 2 ? { ramas: r } : {}) });
  for (const x of ademas) if (!tabla.some((y) => mismosCercos(x, y))) tabla.push({ ...x });
  return tabla
    .map((t, i) => ({ t, i, a: (ramasDe(t) * area(t.diametro)) / t.separacion }))
    .sort((p, q) => ramasDe(p.t) - ramasDe(q.t) || +(p.t.diametro > CERCO_HABITUAL) - +(q.t.diametro > CERCO_HABITUAL) || p.a - q.a || q.t.separacion - p.t.separacion || p.i - q.i)
    .map((x) => x.t);
}

/** Lo que se elige de cada tabla: la posición de cada armadura del vano. */
export interface PosicionesVano {
  inferior: number;
  superior: number;
  superiorInicio: number;
  superiorFin: number;
  cercos: number;
  cercosInicio: number;
  cercosFin: number;
  piel: number;
}

const GRUPOS = ["inferior", "superior", "superiorInicio", "superiorFin", "cercos", "cercosInicio", "cercosFin", "piel"] as const;
type Grupo = (typeof GRUPOS)[number];

/** El armado de unas posiciones: lo de los apoyos, sólo si difiere de lo corrido. */
export function armadoDe(p: PosicionesVano, barras: readonly BarrasCara[], cercos: readonly CercosViga[]): ArmadoVanoViga {
  return {
    inferior: barras[p.inferior]!,
    superior: barras[p.superior]!,
    ...(p.superiorInicio !== p.superior ? { superiorInicio: barras[p.superiorInicio]! } : {}),
    ...(p.superiorFin !== p.superior ? { superiorFin: barras[p.superiorFin]! } : {}),
    cercos: cercos[p.cercos]!,
    ...(p.cercosInicio !== p.cercos ? { cercosInicio: cercos[p.cercosInicio]! } : {}),
    ...(p.cercosFin !== p.cercos ? { cercosFin: cercos[p.cercosFin]! } : {}),
    ...(p.piel ? { piel: { n: p.piel, diametro: DIAMETRO_PIEL } } : {}),
  };
}

export interface PropuestaVano {
  /** null si ninguna combinación de las tablas pasa. */
  armado: ArmadoVanoViga | null;
  /** La comprobación del propuesto (o la del último probado, si no hay propuesta). */
  comprobacion: ComprobacionVano | null;
  /** La posición de cada armadura en su tabla. */
  posiciones?: PosicionesVano;
  /** Armados probados. */
  probados: number;
  /** Por qué no hay propuesta. */
  motivo?: string;
  /** Hay propuesta, pero algo que ha puesto el usuario se queda corto: qué y por qué. */
  aviso?: string;
}

const falla = (c: ComprobacionVano, salvo?: ReadonlySet<GrupoArmado>): FilaViga | undefined => c.filas.find((f) => f.estado === "fail" && !salvo?.has(f.grupo));

/** El nombre de cada armadura de un vano, para un mensaje. */
export const NOMBRE_ARMADURA: Record<Grupo, string> = {
  inferior: "la inferior",
  superior: "la superior corrida",
  superiorInicio: "la superior del apoyo de inicio",
  superiorFin: "la superior del apoyo del fin",
  cercos: "los cercos del centro",
  cercosInicio: "los cercos del inicio",
  cercosFin: "los cercos del fin",
  piel: "la piel",
};
const rechazada = (c: ComprobacionVano) => c.pendientes.find((p) => p.motivo.startsWith("el módulo no admite"));

/** La superior de la zona de un apoyo, fijada (CO2-k). */
export type ZonasFijas = Partial<Record<"superiorInicio" | "superiorFin", BarrasCara>>;

export function proponerVano(d: DemandasViga, v: DemandasVano, datos?: DatosArmado, op: { fijas?: ZonasFijas; usuario?: ArmadoVanoViga | null } = {}): PropuestaVano {
  const g = geometriaViga(d);
  if ("motivo" in g) return { armado: null, comprobacion: null, probados: 0, motivo: g.motivo };
  const rec = armadoViga({ inferior: { n: 2, diametro: 12 }, superior: { n: 2, diametro: 12 }, cercos: { diametro: 6, separacion: 300 } }, datos).recubrimiento;
  // Lo del usuario entra en su tabla: así tiene un puesto, y los de los apoyos se ordenan con él
  const u = op.usuario;
  const deUsuario = (["inferior", "superior", "superiorInicio", "superiorFin"] as const).flatMap((k) => (esFija(u, k) ? (u![k] ?? []) : []));
  const dos = tablaBarras(g.b, rec);
  // CO2-p: una sola barra por cara, si no caben dos o si el usuario ha puesto una
  const una = deUsuario.some((x) => x.n === 1) || (!dos.length && !deUsuario.length && g.b <= ANCHO_UNA_BARRA + 1e-6);
  if (una && (deUsuario.some((x) => x.n > 1) || (["refuerzoInicio", "refuerzoFin", "refuerzoInferior"] as const).some((k) => esFija(u, k) && u![k])))
    return { armado: null, comprobacion: null, probados: 0, motivo: "con una sola barra en una cara, la otra también lleva una y no hay refuerzos: suelte o cambie lo que ha fijado usted" };
  /** Los cercos del usuario, con las ramas que pide su número de barras. */
  const conRamas = ({ ramas, ...c }: CercosViga): CercosViga => (una ? { ...c, ramas: 1 } : ramas === undefined || ramas === 1 ? c : { ...c, ramas });
  const suya = (k: Grupo) => {
    const x = esFija(u, k) ? u![k] : undefined;
    return x && "separacion" in x ? conRamas(x) : x;
  };
  // Con dos del usuario donde la tabla no tiene ninguna, valen las suyas: lo dice la comprobación
  const deTabla = una ? tablaUnaBarra(g.b, rec) : dos.length ? dos : deUsuario;
  const barras = una ? tablaUnaBarra(g.b, rec, deUsuario) : tablaBarras(g.b, rec, deUsuario);
  const cercosTabla = tablaCercos(g.b, rec, [], una);
  const cercos = tablaCercos(g.b, rec, (["cercos", "cercosInicio", "cercosFin"] as const).flatMap((k) => suya(k) as CercosViga | undefined ?? []), una);
  if (!deTabla.length) return { armado: null, comprobacion: null, probados: 0, motivo: `en el ancho de ${Math.round(g.b)} mm no ${una || g.b <= ANCHO_UNA_BARRA ? "cabe ni una barra" : "caben dos barras"} con ese recubrimiento` };
  const limite: Record<Grupo, number> = { inferior: barras.length, superior: barras.length, superiorInicio: barras.length, superiorFin: barras.length, cercos: cercos.length, cercosInicio: cercos.length, cercosFin: cercos.length, piel: PIEL_MAXIMO + 1 };
  const p: PosicionesVano = { inferior: 0, superior: 0, superiorInicio: 0, superiorFin: 0, cercos: 0, cercosInicio: 0, cercosFin: 0, piel: 0 };
  // Las zonas fijas: su posición en la tabla, que no se mueve
  const fijas = new Set<Grupo>();
  /** Lo del usuario que se queda corto: lo que falla por ello no lo arregla otra armadura. */
  const cortas = new Map<GrupoArmado, string>();
  const salvo = new Set<GrupoArmado>();
  /** Los puestos que son sólo del usuario (no de la tabla): los de las demás armaduras se los saltan. */
  const ajena = (k: Grupo, i: number): boolean => {
    if (k === "piel") return false;
    if (k.startsWith("cercos")) return !cercosTabla.some((x) => mismosCercos(x, cercos[i]!)) && i !== p.cercos;
    return !deTabla.some((x) => iguales(x, barras[i]!)) && !(k !== "inferior" && i === p.superior);
  };
  /** Una zona de apoyo que el usuario ha dejado sin armadura propia: la misma que la corrida, siempre. */
  const sigue = (k: Grupo) => k !== "inferior" && k !== "superior" && k !== "cercos" && k !== "piel" && ((esFija(u, k) && !u![k]) || refuerzoFijo(k));
  /** CO2-m: el usuario ha dicho el refuerzo de ese apoyo (o que no lo lleva): la zona es la corrida más él. */
  const refuerzoFijo = (k: Grupo) => (k === "superiorInicio" || k === "superiorFin") && esFija(u, REFUERZO_DE[k]);
  /** Los refuerzos que ha puesto el usuario: se conservan, y lo demás se busca contando con ellos. */
  const refuerzos: Pick<ArmadoVanoViga, "refuerzoInicio" | "refuerzoFin" | "refuerzoInferior"> = {};
  for (const k of ["refuerzoInicio", "refuerzoFin", "refuerzoInferior"] as const) if (esFija(u, k) && u![k]) refuerzos[k] = u![k]!;
  for (const k of GRUPOS) {
    if (refuerzoFijo(k)) fijas.add(k);
    if (!esFija(u, k)) continue;
    fijas.add(k);
    const x = suya(k);
    if (k === "piel") p.piel = (x as BarrasCara | undefined)?.n ?? 0;
    else if (x) p[k] = k.startsWith("cercos") ? cercos.findIndex((y) => mismosCercos(y, x as CercosViga)) : barras.findIndex((y) => iguales(y, x as BarrasCara));
  }
  for (const campo of ["superiorInicio", "superiorFin"] as const) {
    const T = op.fijas?.[campo];
    if (!T) continue;
    const k = barras.findIndex((b) => b.n === T.n && b.diametro === T.diametro);
    if (k < 0) return { armado: null, comprobacion: null, probados: 0, motivo: `la superior fijada ${T.n}Ø${T.diametro} no cabe en el ancho` };
    p[campo] = k;
    fijas.add(campo);
  }
  // La primera de su tabla, para lo que no es del usuario
  for (const k of GRUPOS) if (!fijas.has(k) && k !== "piel") while (ajena(k, p[k])) p[k]++;
  /** La corrida no pasa de una zona fija (la zona sería menor que lo corrido). */
  const topeSuperior = Math.min(barras.length, ...(["superiorInicio", "superiorFin"] as const).filter((g) => fijas.has(g) && !sigue(g)).map((g) => p[g] + 1));
  let probados = 0;
  /** Con la piel del usuario, su diámetro (la de la tabla es de `DIAMETRO_PIEL`). */
  const armadoEn = (x: PosicionesVano): ArmadoVanoViga => {
    const a = { ...armadoDe(x, barras, cercos), ...refuerzos };
    const piel = suya("piel") as BarrasCara | undefined;
    return piel?.n ? { ...a, piel } : a;
  };
  const probar = (x: PosicionesVano): ComprobacionVano => {
    probados++;
    return comprobarVano(d, v, armadoViga(armadoEn(x), datos));
  };
  /** Lo de los apoyos no baja de lo corrido; una zona que el usuario ha dejado como la corrida, la sigue. */
  const ordenar = (x: PosicionesVano) => {
    for (const [zona, corrida] of [["superiorInicio", "superior"], ["superiorFin", "superior"], ["cercosInicio", "cercos"], ["cercosFin", "cercos"]] as const) {
      if (sigue(zona)) x[zona] = x[corrida];
      else if (!fijas.has(zona)) x[zona] = Math.max(x[zona], x[corrida]);
    }
  };
  if (u) ordenar(p);
  let c = probar(p);
  // Subir: la armadura de la primera fila que falla, un puesto
  for (;;) {
    const r = rechazada(c);
    if (r) return { armado: null, comprobacion: c, probados, motivo: r.motivo };
    const f = falla(c, salvo);
    if (!f) break;
    let grupo: GrupoArmado = f.grupo;
    // Una zona que sigue a la corrida sube con ella
    if (grupo !== "seccion" && sigue(grupo)) grupo = grupo.startsWith("cercos") ? "cercos" : "superior";
    if (grupo !== "seccion" && esFija(u, grupo)) {
      const x = u![grupo as Grupo];
      // Con el refuerzo de la zona que falla, si lo hay: es la suma lo que se queda corto
      const r = f.grupo === "inferior" ? (f.zona === "centro" ? refuerzos.refuerzoInferior : undefined) : f.grupo === "superiorInicio" || f.grupo === "superiorFin" ? refuerzos[REFUERZO_DE[f.grupo]] : undefined;
      const que = !x ? "" : "separacion" in x ? ` cØ${x.diametro}/${x.separacion}` : ` ${textoBarras(x)}${r ? ` con su refuerzo ${textoBarras(r)}` : ""}`;
      cortas.set(f.grupo, `${NOMBRE_ARMADURA[grupo]}${que}, que ha puesto usted, no cumple «${f.descripcion}»${f.comb ? ` (${f.comb})` : ""}`);
      salvo.add(f.grupo);
      continue;
    }
    const tope = grupo === "seccion" ? 0 : fijas.has(grupo) ? p[grupo] + 1 : grupo === "superior" ? topeSuperior : limite[grupo];
    if (grupo === "superior" && p.superior + 1 >= tope) {
      // Una zona de apoyo del usuario, menor que la corrida que hace falta
      const zona = (["superiorInicio", "superiorFin"] as const).find((k) => esFija(u, k) && !sigue(k) && p[k] + 1 === tope && tope < barras.length);
      if (zona) {
        cortas.set(f.grupo, `${NOMBRE_ARMADURA[zona]} ${u![zona]!.n}Ø${u![zona]!.diametro}, que ha puesto usted, es menor que la corrida que hace falta para «${f.descripcion}»${f.comb ? ` (${f.comb})` : ""}`);
        salvo.add(f.grupo);
        continue;
      }
    }
    if (grupo === "seccion" || p[grupo] + 1 >= tope)
      return { armado: null, comprobacion: c, probados, motivo: motivoConFijas(`ningún armado de las tablas cumple «${f.descripcion}»${f.comb ? ` (${f.comb})` : ""}: la sección no basta`, u) };
    do p[grupo]++;
    while (p[grupo] + 1 < tope && ajena(grupo, p[grupo]));
    ordenar(p);
    c = probar(p);
  }
  // Bajar: cada armadura, un puesto, mientras siga sin fallar nada
  for (let cambia = true; cambia; ) {
    cambia = false;
    for (const grupo of [...GRUPOS].reverse()) {
      if (p[grupo] === 0 || fijas.has(grupo)) continue;
      if ((grupo === "superiorInicio" || grupo === "superiorFin") && p[grupo] <= p.superior) continue;
      if ((grupo === "cercosInicio" || grupo === "cercosFin") && p[grupo] <= p.cercos) continue;
      const x = { ...p, [grupo]: p[grupo] - 1 };
      while (x[grupo] > 0 && ajena(grupo, x[grupo])) x[grupo]--;
      if (ajena(grupo, x[grupo])) continue;
      ordenar(x);
      const cx = probar(x);
      if (falla(cx, salvo) || rechazada(cx)) continue;
      Object.assign(p, x);
      c = cx;
      cambia = true;
    }
  }
  // D4 (CO2-i): los cercos del centro, los de menos acero con los que no falla nada, sin tocar los de los
  // apoyos: el paso a paso se para en el primer puesto que falla y puede haber otro antes que cumpla.
  // Si los de los apoyos son del mismo diámetro y el centro lleva otro, primero con el suyo (el mismo cerco, más abierto)
  const [ci, cf] = [cercos[p.cercosInicio]!, cercos[p.cercosFin]!];
  const extremo = ci.diametro === cf.diametro && ramasDe(ci) === ramasDe(cf) && p.cercosInicio !== p.cercos && p.cercosFin !== p.cercos ? ci : null;
  const mismo = (k: number) => cercos[k]!.diametro === extremo!.diametro && ramasDe(cercos[k]!) === ramasDe(extremo!);
  const orden = [...(extremo && !mismo(p.cercos) ? cercos.map((_, k) => k).filter((k) => k < Math.min(p.cercosInicio, p.cercosFin) && mismo(k)) : []), ...cercos.map((_, k) => k).slice(0, p.cercos)];
  for (const k of fijas.has("cercos") ? [] : orden) {
    if (u && ajena("cercosInicio", k)) continue;
    const x = { ...p, cercos: k };
    ordenar(x);
    const cx = probar(x);
    if (falla(cx, salvo) || rechazada(cx)) continue;
    Object.assign(p, x);
    c = cx;
    break;
  }
  return { armado: conMarcas(armadoEn(p), u), comprobacion: c, posiciones: { ...p }, probados, ...(cortas.size ? { aviso: [...new Set(cortas.values())].join("; ") } : {}) };
}

// ─── La misma armadura superior a los dos lados de un apoyo (CO2-k, §8.28) ─────────────────────────

/** Un vano visto desde un apoyo: su armado y el campo de la superior de la zona de ese apoyo. */
export interface LadoApoyo {
  armado: ArmadoVanoViga;
  campo: "superiorInicio" | "superiorFin";
  /**
   * Su armado se está proponiendo ahora (se puede cambiar): con qué se comprueba y la zona del otro
   * apoyo, si ya se igualó con su vecino (no se mueve). Sin él, es el del proyecto y no se toca.
   */
  libre?: { d: DemandasViga; v: DemandasVano; fijas?: ZonasFijas; usuario?: ArmadoVanoViga | null };
}

export interface LadoUnificado {
  armado: ArmadoVanoViga;
  comprobacion: ComprobacionVano;
}

/** Cuántas armaduras de la tabla se prueban, de menos a más acero, antes de dejar el apoyo como está. */
export const INTENTOS_UNIFICAR = 8;

const areaDe = (b: BarrasCara) => b.n * area(b.diametro);

/**
 * La armadura superior de un apoyo, la misma a sus dos lados: así pasa entera de un vano a otro en el
 * despiece, en vez de empalmarse sobre el apoyo. Cada vano se propone por su cuenta (`proponerVano`)
 * y a cada lado sale lo que pide el suyo; aquí los dos toman la mayor de las dos (la primera de la
 * tabla, de menos a más acero desde ella, con la que los dos siguen cumpliendo). Sólo sube acero.
 *
 * Si uno de los dos lados no se está proponiendo (lleva el armado del proyecto), no se toca: el otro
 * sube hasta la suya si es mayor y le cabe. Devuelve, por lado, su armado nuevo ya comprobado; null,
 * el que no cambia (también si no hay forma de igualarlos: secciones de anchos distintos en las que
 * no cabe la misma, o una regla que deja de cumplirse).
 */
export function unificarApoyo(izq: LadoApoyo, der: LadoApoyo, datos?: DatosArmado): [LadoUnificado | null, LadoUnificado | null] {
  const zona = (x: LadoApoyo) => x.armado[x.campo] ?? x.armado.superior;
  const [zi, zd] = [zona(izq), zona(der)];
  if (iguales(zi, zd) || (!izq.libre && !der.libre)) return [null, null];
  const tabla = (x: LadoApoyo): BarrasCara[] => {
    const g = x.libre && geometriaViga(x.libre.d);
    return g && !("motivo" in g) ? (x.armado.superior.n === 1 ? tablaUnaBarra : tablaBarras)(g.b, armadoViga(x.armado, datos).recubrimiento) : [];
  };
  /**
   * El armado de un lado con T en su zona y su comprobación; null si no se puede. Primero, sólo esa
   * barra (sin el campo si es la corrida); si así falla alguna fila (con más diámetro baja el canto
   * útil y el cortante puede pasar por poco), se vuelve a proponer el vano con T fija en esa zona.
   */
  const con = (x: LadoApoyo, T: BarrasCara): LadoUnificado | null => {
    if (!x.libre) return null;
    const { [x.campo]: _zona, ...resto } = x.armado;
    const armado: ArmadoVanoViga = iguales(T, x.armado.superior) ? resto : { ...resto, [x.campo]: T };
    const comprobacion = comprobarVano(x.libre.d, x.libre.v, armadoViga(armado, datos));
    if (!falla(comprobacion) && !rechazada(comprobacion)) return { armado, comprobacion };
    const p = proponerVano(x.libre.d, x.libre.v, datos, { fijas: { ...x.libre.fijas, [x.campo]: T }, ...(x.libre.usuario ? { usuario: x.libre.usuario } : {}) });
    return p.armado && p.comprobacion && !falla(p.comprobacion) ? { armado: p.armado, comprobacion: p.comprobacion } : null;
  };
  const mayor = Math.max(areaDe(zi), areaDe(zd));
  if (izq.libre && der.libre) {
    const enDer = tabla(der);
    const candidatas = tabla(izq).filter((T) => areaDe(T) >= mayor - 1e-9 && enDer.some((y) => iguales(y, T)));
    for (const T of candidatas.slice(0, INTENTOS_UNIFICAR)) {
      // Un lado que ya tiene T no cambia (null); otro que no puede tomarla deja el apoyo como está
      const a = iguales(T, zi) ? null : con(izq, T);
      if (!iguales(T, zi) && !a) continue;
      const b = iguales(T, zd) ? null : con(der, T);
      if (!iguales(T, zd) && !b) continue;
      return [a, b];
    }
    return [null, null];
  }
  // Uno es del proyecto: el que se propone sube hasta la suya, si es mayor y le cabe
  const [libre, T] = izq.libre ? [izq, zd] : [der, zi];
  if (areaDe(T) <= areaDe(zona(libre)) + 1e-9 || !tabla(libre).some((y) => iguales(y, T))) return [null, null];
  const r = con(libre, T);
  return izq.libre ? [r, null] : [null, r];
}
