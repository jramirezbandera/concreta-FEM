/**
 * CO2-n (`docs/fem3d/comprobaciones.md` §8.58): la propuesta de las vigas, con corridas y refuerzos de
 * diámetros distintos.
 *
 * `proponerVano` elige una armadura por cara y zona, de un diámetro: la inferior va entera de apoyo a
 * apoyo y la superior de un apoyo, si es de otro diámetro que la corrida, la sustituye. Aquí, sobre ese
 * armado (ya igualado a los dos lados de cada apoyo), se prueba lo que se hace en obra: dejar corridas las
 * justas y añadir un refuerzo donde hace falta, del diámetro que sea. Se elige por el **acero del
 * despiece** (barras con su anclaje, su decalaje y sus empalmes), que es lo que se paga, y el juez es la
 * misma comprobación: lo que se acepta no falla en nada que no fallara ya. Lo que ha puesto el usuario no
 * se toca. Determinista.
 *
 *  - En cada apoyo: el mismo refuerzo a los dos lados, sobre las corridas de cada vano. Si un lado no se
 *    propone y ya lleva un refuerzo, el del otro es ése, si le basta.
 *  - En cada vano: menos barras corridas abajo y un refuerzo en el centro. Llega a los apoyos al menos la
 *    cuarta parte (CE A19 §9.2.1.4(1); lo comprueba la fila `inf-apoyos`).
 *
 * Sólo se cambia si ahorra `AHORRO_MINIMO`, y un diámetro que no hay en el pórtico cuenta como otro tanto:
 * por unos gramos no compensa un armado con más diámetros. Y ninguno pasa de `SALTO_DIAMETROS` veces otro.
 */
import { getBarArea } from "../concreta/data/rebar.ts";
import { armadoViga, REFUERZO_DE, type ArmadoVanoViga, type BarrasCara, type DatosArmado } from "../armado.ts";
import { comprobarVano, geometriaViga, type ComprobacionVano } from "../comprobar/vigas.ts";
import type { DemandasVano, DemandasViga, ZonaViga } from "../demandas/vigas.ts";
import { despiecePortico, pesoBarra, type DatosDespiece } from "../despieceVigas.ts";
import { esFija } from "../fijas.ts";
import type { Portico, VanoPortico } from "../porticos.ts";
import { DIAMETROS_CERCO, DIAMETROS_VIGA, proponerVano, SEPARACION_LIBRE, tablaBarras } from "./vigas.ts";

/** Lo que tiene que ahorrar una mezcla para cambiar, kg; y lo que cuenta un diámetro más en el pórtico. */
export const AHORRO_MINIMO = 1;
/** Lo más que puede ser un diámetro respecto al otro en una cara: 2Ø12 con Ø20 sí; con Ø25, no se hace. */
export const SALTO_DIAMETROS = 2;
/** Cuántas mezclas se comprueban en cada sitio, de menos a más acero, antes de dejar lo que hay. */
export const INTENTOS_MEZCLA = 10;

/** Un vano que se está proponiendo ahora. */
export interface VanoPropuesto {
  d: DemandasViga;
  v: DemandasVano;
  armado: ArmadoVanoViga;
  comprobacion: ComprobacionVano;
  /** Lo del usuario que se queda corto (`PropuestaVano.aviso`). */
  aviso?: string;
}

const areaDe = (b: BarrasCara) => b.n * getBarArea(b.diametro);

/** ¿Van juntas en una fila: caben, con la separación de las tablas, y sus diámetros no se separan demasiado? */
function caben(b: number, recubrimiento: number, ...grupos: BarrasCara[]): boolean {
  const n = grupos.reduce((t, g) => t + g.n, 0);
  const diametros = grupos.map((g) => g.diametro);
  if (Math.max(...diametros) > SALTO_DIAMETROS * Math.min(...diametros)) return false;
  const mayor = Math.max(...diametros, SEPARACION_LIBRE);
  return grupos.reduce((t, g) => t + g.n * g.diametro, 0) + (n - 1) * mayor <= b - 2 * recubrimiento - 2 * DIAMETROS_CERCO[0] + 1e-9;
}

const fallos = (c: ComprobacionVano) => new Set(c.filas.filter((f) => f.estado === "fail").map((f) => f.id));
/** ¿Se puede cambiar? No falla ni queda pendiente nada que no estuviera ya. */
function vale(antes: ComprobacionVano, c: ComprobacionVano): boolean {
  const [f, p] = [fallos(antes), new Set(antes.pendientes.map((x) => x.motivo))];
  return [...fallos(c)].every((id) => f.has(id)) && c.pendientes.every((x) => p.has(x.motivo));
}

interface Mezcla {
  corridas?: BarrasCara;
  refuerzo: BarrasCara;
  kg: number;
}

/** De menos a más acero (con lo que cuenta un diámetro más); a igual, menos barras y las más finas. */
function ordenar(ms: Mezcla[], hay: ReadonlySet<number>): Mezcla[] {
  const coste = (m: Mezcla) => m.kg + AHORRO_MINIMO * new Set([m.refuerzo.diametro, ...(m.corridas ? [m.corridas.diametro] : [])].filter((o) => !hay.has(o))).size;
  const barras = (m: Mezcla) => m.refuerzo.n + (m.corridas?.n ?? 0);
  return ms
    .map((m) => ({ m, c: coste(m) }))
    .sort((p, q) => (Math.abs(p.c - q.c) > 1e-6 ? p.c - q.c : barras(p.m) - barras(q.m) || p.m.refuerzo.diametro - q.m.refuerzo.diametro))
    .map((x) => x.m);
}

/** El acero que hace falta como poco en una cara para un momento, mm²: el brazo no pasa del canto útil. */
function minimo(M: number, g: { h: number }, a: { recubrimiento: number; fyk: number }): number {
  return M > 0 ? (M * 1e6) / ((g.h - a.recubrimiento) * (a.fyk / 1.15)) : 0;
}

/** Los diámetros de las barras largas del pórtico. */
const diametrosDe = (armados: Readonly<Record<string, ArmadoVanoViga | null | undefined>>) =>
  new Set(Object.values(armados).flatMap((a) => (a ? [a.inferior, a.superior, a.superiorInicio, a.superiorFin, a.refuerzoInicio, a.refuerzoFin, a.refuerzoInferior].flatMap((b) => (b ? [b.diametro] : [])) : [])));

/**
 * Mezcla los diámetros de los vanos que se proponen de un pórtico (`libres`, por su clave), y los cambia en
 * su sitio. `armados` es el de todos sus vanos. Da las llamadas al módulo.
 */
export function mezclarPortico(p: Portico, armados: Record<string, ArmadoVanoViga | null | undefined>, libres: ReadonlyMap<string, VanoPropuesto>, despiece: DatosDespiece, datos?: DatosArmado): number {
  let llamadas = 0;
  const probar = (x: VanoPropuesto, armado: ArmadoVanoViga): ComprobacionVano => {
    const c = comprobarVano(x.d, x.v, armadoViga(armado, datos));
    llamadas += c.llamadas;
    return c;
  };
  const poner = (clave: string, x: VanoPropuesto, armado: ArmadoVanoViga, comprobacion: ComprobacionVano) => {
    x.armado = armado;
    x.comprobacion = comprobacion;
    armados[clave] = armado;
  };
  /**
   * Un armado con el refuerzo del vano de al lado en la zona `campo`: tal cual o, si así falla otra cosa
   * (con barras más gruesas baja el canto útil y el cortante puede pasar por poco), proponiendo lo demás
   * del vano con él, como al igualar una entera (`unificarApoyo`). null si no basta.
   */
  const tomar = (x: VanoPropuesto, armado: ArmadoVanoViga, campo: "superiorInicio" | "superiorFin"): { armado: ArmadoVanoViga; comprobacion: ComprobacionVano } | null => {
    const c = probar(x, armado);
    if (vale(x.comprobacion, c)) return { armado, comprobacion: c };
    const otra = campo === "superiorInicio" ? "superiorFin" : "superiorInicio";
    const marcas = (["refuerzoInicio", "refuerzoFin", "refuerzoInferior"] as const).filter((k) => armado[k]);
    const r = proponerVano(x.d, x.v, datos, { usuario: { ...armado, fijas: [...new Set([...(armado.fijas ?? []), ...marcas])] }, ...(armado[otra] && !esFija(armado, otra) ? { fijas: { [otra]: armado[otra] } } : {}) });
    if (!r.armado || !r.comprobacion || !vale(x.comprobacion, r.comprobacion)) return null;
    const { fijas: _f, ...resto } = r.armado;
    return { armado: { ...resto, ...(armado.fijas ? { fijas: armado.fijas } : {}) }, comprobacion: r.comprobacion };
  };
  const M = (x: VanoPropuesto, zona: ZonaViga, signo: 1 | -1) => {
    const z = x.v.zonas.find((y) => y.zona === zona);
    return Math.max(0, signo * ((signo > 0 ? z?.positivo.valor : z?.negativo.valor) ?? 0));
  };

  // ─── La superior de cada apoyo ───────────────────────────────────────────────────────────────
  /** Sólo lo de arriba: es lo que cambia y así el despiece es más corto. */
  const soloSuperior = (a: ArmadoVanoViga | null | undefined): Partial<ArmadoVanoViga> | null => {
    if (!a) return null;
    const { superior, superiorInicio, superiorFin, refuerzoInicio, refuerzoFin } = a;
    return { superior, ...(superiorInicio ? { superiorInicio } : {}), ...(superiorFin ? { superiorFin } : {}), ...(refuerzoInicio ? { refuerzoInicio } : {}), ...(refuerzoFin ? { refuerzoFin } : {}) };
  };
  const arriba: Record<string, Partial<ArmadoVanoViga> | null> = Object.fromEntries(p.vanos.map((v) => [v.clave, soloSuperior(armados[v.clave])]));
  const kgArriba = (cambios: Readonly<Record<string, Partial<ArmadoVanoViga> | null>> = {}) => despiecePortico(p, { ...arriba, ...cambios }, despiece).acero.total;
  p.apoyos.forEach((_, i) => {
    /** El refuerzo que ya hay al otro lado y no se mueve (del proyecto, o puesto por el usuario). */
    let vecino: BarrasCara | undefined;
    const suyos = ([1, 0] as const).flatMap((l) => {
      const v = p.vanos.find((y) => y.apoyos[l] === i);
      if (!v) return [];
      const campo = (v.invertida ? l === 0 : l === 1) ? ("superiorFin" as const) : ("superiorInicio" as const);
      const x = libres.get(v.clave);
      const g = x && geometriaViga(x.d);
      if (!x || !g || "motivo" in g || x.armado.superior.n < 2 || esFija(x.armado, campo) || esFija(x.armado, REFUERZO_DE[campo])) {
        vecino = armados[v.clave]?.[REFUERZO_DE[campo]];
        return [];
      }
      return [{ clave: v.clave, x, g, campo, entera: x.armado[campo] ?? x.armado.superior, a: armadoViga(x.armado, datos) }];
    });
    const con = (l: (typeof suyos)[number], refuerzo: BarrasCara): ArmadoVanoViga => {
      const { [l.campo]: _e, ...resto } = l.x.armado;
      return { ...resto, [REFUERZO_DE[l.campo]]: refuerzo };
    };
    // CO2-k con un refuerzo: el del otro lado, si con él basta, y así pasa entero sobre el apoyo
    if (vecino && suyos.length === 1 && caben(suyos[0]!.g.b, suyos[0]!.a.recubrimiento, suyos[0]!.x.armado.superior, vecino)) {
      const l = suyos[0]!;
      const r = tomar(l.x, con(l, { ...vecino }), l.campo);
      if (r) {
        poner(l.clave, l.x, r.armado, r.comprobacion);
        arriba[l.clave] = soloSuperior(l.x.armado);
        return;
      }
    }
    // Sólo donde el apoyo pide más que las corridas
    const lados = suyos.filter((l) => l.x.armado[l.campo]);
    if (!lados.length) return;
    const mezclas: Mezcla[] = [];
    // Hasta un puesto menos que la entera que hay no llegaba: se empieza por ahí
    const piso = Math.max(...lados.map((l) => Math.max(areaDe([...tablaBarras(l.g.b, l.a.recubrimiento)].reverse().find((b) => areaDe(b) < areaDe(l.entera) - 1e-9) ?? { n: 0, diametro: 12 }), minimo(M(l.x, l.campo === "superiorInicio" ? "inicio" : "fin", -1), l.g, l.a)) - areaDe(l.x.armado.superior)));
    for (const diametro of DIAMETROS_VIGA) {
      const desde = Math.max(1, Math.ceil(piso / getBarArea(diametro) - 1e-9));
      for (let n = desde; n < desde + 3; n++) {
        const refuerzo = { n, diametro };
        // Del mismo diámetro y con las mismas barras, es lo que ya hay
        if (lados.every((l) => l.entera.diametro === diametro && l.x.armado.superior.diametro === diametro && l.entera.n === l.x.armado.superior.n + n)) continue;
        if (!lados.every((l) => caben(l.g.b, l.a.recubrimiento, l.x.armado.superior, refuerzo))) continue;
        mezclas.push({ refuerzo, kg: kgArriba(Object.fromEntries(lados.map((l) => [l.clave, soloSuperior(con(l, refuerzo))]))) });
      }
    }
    const [hay, ahora] = [diametrosDe(armados), kgArriba()];
    for (const m of ordenar(mezclas.filter((y) => y.kg <= ahora - AHORRO_MINIMO), hay).slice(0, INTENTOS_MEZCLA)) {
      const hechos: ComprobacionVano[] = [];
      for (const l of lados) {
        const c = probar(l.x, con(l, m.refuerzo));
        if (!vale(l.x.comprobacion, c)) break;
        hechos.push(c);
      }
      if (hechos.length < lados.length) continue;
      lados.forEach((l, k) => {
        poner(l.clave, l.x, con(l, m.refuerzo), hechos[k]!);
        arriba[l.clave] = soloSuperior(l.x.armado);
      });
      break;
    }
  });

  // ─── La inferior de cada vano ────────────────────────────────────────────────────────────────
  /** El largo de una barra inferior corrida y de una de refuerzo, por diámetro, m (0 si no hay). */
  const largos = (v: VanoPortico, diametro: number) => {
    const b = { n: 1, diametro };
    const de = despiecePortico(p, { [v.clave]: { inferior: b, refuerzoInferior: b } }, despiece).barras;
    return { corrida: de.find((y) => y.papel === "vano")?.largo ?? 0, refuerzo: de.find((y) => y.papel === "centro")?.largo ?? 0 };
  };
  for (const v of p.vanos) {
    const x = libres.get(v.clave);
    const g = x && geometriaViga(x.d);
    if (!x || !g || "motivo" in g || x.armado.inferior.n < 2 || x.armado.refuerzoInferior || esFija(x.armado, "refuerzoInferior")) continue;
    const a = armadoViga(x.armado, datos);
    const L = new Map(DIAMETROS_VIGA.map((o) => [o as number, largos(v, o)]));
    const kg = (b: BarrasCara, que: "corrida" | "refuerzo") => b.n * pesoBarra(b.diametro) * (L.get(b.diametro)?.[que] ?? 0);
    const hay = diametrosDe(armados);
    const entera = x.armado.inferior;
    const enElCentro = minimo(M(x, "centro", 1), g, a);
    if (esFija(x.armado, "inferior")) {
      // Las corridas son del usuario: si en el centro se quedan cortas, se les pone el refuerzo que falta
      const cortas = (c: ComprobacionVano) => c.filas.filter((f) => f.estado === "fail" && f.grupo === "inferior" && f.zona !== "inicio" && f.zona !== "fin").length;
      if (!cortas(x.comprobacion)) continue;
      const mezclas: Mezcla[] = [];
      for (const diametro of DIAMETROS_VIGA) for (let n = 1; caben(g.b, a.recubrimiento, entera, { n, diametro }); n++) if (areaDe(entera) + n * getBarArea(diametro) >= enElCentro) mezclas.push({ refuerzo: { n, diametro }, kg: kg({ n, diametro }, "refuerzo") });
      for (const m of ordenar(mezclas, hay)) {
        const armado = { ...x.armado, refuerzoInferior: m.refuerzo };
        const c = probar(x, armado);
        if (!vale(x.comprobacion, c) || cortas(c)) continue;
        // Lo que siga corto de lo suyo, dicho con el refuerzo puesto
        const aviso = proponerVano(x.d, x.v, datos, { usuario: { ...armado, fijas: [...(armado.fijas ?? []), "refuerzoInferior"] } }).aviso;
        poner(v.clave, x, armado, c);
        if (aviso) x.aviso = aviso;
        else delete x.aviso;
        break;
      }
      continue;
    }
    const enLosApoyos = Math.max(minimo(M(x, "inicio", 1), g, a), minimo(M(x, "fin", 1), g, a));
    const tabla = tablaBarras(g.b, a.recubrimiento);
    const piso = Math.max(areaDe([...tabla].reverse().find((b) => areaDe(b) < areaDe(entera) - 1e-9) ?? { n: 0, diametro: 12 }), enElCentro);
    const ahora = kg(entera, "corrida");
    const mezclas: Mezcla[] = [];
    for (const corridas of tabla) {
      if (areaDe(corridas) >= areaDe(entera) || areaDe(corridas) < enLosApoyos) continue;
      for (const diametro of DIAMETROS_VIGA) {
        const desde = Math.max(1, Math.ceil((piso - areaDe(corridas)) / getBarArea(diametro) - 1e-9));
        for (const n of [desde, desde + 1]) {
          const refuerzo = { n, diametro };
          const m = { corridas, refuerzo, kg: kg(corridas, "corrida") + kg(refuerzo, "refuerzo") };
          if (m.kg <= ahora - AHORRO_MINIMO && caben(g.b, a.recubrimiento, corridas, refuerzo)) mezclas.push(m);
        }
      }
    }
    /** Las corridas que no bastan junto a los apoyos: tampoco otras con menos acero y no más finas. */
    const cortas: BarrasCara[] = [];
    let intentos = 0;
    for (const m of ordenar(mezclas, hay)) {
      if (cortas.some((b) => areaDe(m.corridas!) <= areaDe(b) + 1e-9 && m.corridas!.diametro >= b.diametro)) continue;
      if (intentos++ >= INTENTOS_MEZCLA) break;
      const armado = { ...x.armado, inferior: m.corridas!, refuerzoInferior: m.refuerzo };
      const c = probar(x, armado);
      if (vale(x.comprobacion, c)) {
        poner(v.clave, x, armado, c);
        break;
      }
      const antes = fallos(x.comprobacion);
      if (c.filas.some((f) => f.estado === "fail" && !antes.has(f.id) && f.zona !== "centro" && f.zona !== undefined)) cortas.push(m.corridas!);
    }
  }
  return llamadas;
}

