/**
 * Fase CO5 (`docs/fem3d/comprobaciones.md` §8.9): proponer la zapata aislada de un pilar.
 *
 * Como en lo demás, proponer es elegir de unas tablas y el juez es la comprobación
 * (`comprobarZapata`: el módulo de zapatas de Concreta). Determinista. La posición (linderos, vigas
 * centradoras), el hormigón y las tierras son del ingeniero y no se tocan; se proponen el lado, el
 * canto y las parrillas:
 *
 *  1. Se empieza por lo más pequeño de cada tabla: el lado, el primero que deja 15 cm de vuelo a cada
 *     lado del pilar (`VUELO_MINIMO`); el canto, el primero (`CANTOS`); las parrillas inferiores, las
 *     de menos acero; sin parrilla superior.
 *  2. Mientras falle una fila, sube un puesto lo que la arregla (su `grupo`): el lado si es del terreno
 *     (presión, vuelco, deslizamiento), el canto si es el punzonamiento, el cortante o una sección
 *     sobrearmada, la parrilla de su dirección si es la flexión, la biela y tirante o una regla de
 *     armado; y pone la parrilla superior si la pide el despegue. Lo del terreno va primero, y el anclaje
 *     de las barras, al final: con otra parrilla o, si ninguna basta, con más vuelo.
 *  3. Al final, se intenta bajar cada cosa un puesto, mientras siga cumpliendo: lo propuesto cumple, y
 *     con cualquiera de sus puestos uno menos, no.
 *
 * **Rígidas por defecto** (2026-12-05, `obra.armado.zapatasRigidas`): lo propuesto es rígido según el
 * módulo (su mayor vuelo, sin los de las direcciones con viga centradora, no pasa de 2h). Una zapata que
 * cumple todo pero sale flexible sube el canto, como si fallara una fila del canto, y al final no se baja
 * un canto que la deje flexible. Si ningún canto de la tabla la deja rígida (una de esquina sin vigas
 * centradoras, con vuelos de metros), se propone la flexible que cumple, con `aviso`. Con
 * `zapatasRigidas: false`, el canto más pequeño que cumple.
 *
 * Una medianera o una de esquina puede ser rectangular (CO5-i, 2026-11-29). Se buscan dos: la cuadrada
 * de siempre y una rectangular, con B y L como puestos distintos de la tabla de lados (cuando falla el
 * terreno se prueban las dos, subir B o subir L, y se queda la que lo deja cumplir con menos área o la
 * que más baja su aprovechamiento; a igualdad, la que crece a lo largo del lindero, que no aumenta la
 * excentricidad; ninguna pasa de `RELACION_LADOS`, y al bajar va cada lado por separado). Se propone la
 * rectangular sólo si lleva al menos un `AHORRO_RECTANGULAR` menos de hormigón (B·L·h) que la cuadrada:
 * nunca más que ella, y no un rectángulo por centésimas. Una centrada sigue cuadrada, como antes.
 *
 * Las tablas (CO5-h): lados de 0,80 a 8,00 m cada 5 cm; cantos de 0,40 a 2,00 m cada
 * 5 cm; parrillas de Ø12 a Ø25 cada 300 a 100 mm (múltiplos de 25), de menos a más acero por metro (a
 * igual acero, la de menor diámetro, que ancla mejor).
 *
 * Los cantos de una obra son pocos (`cantosZapatas.ts`): quien propone varias zapatas da aquí los elegidos
 * (`DatosZapata.cantos`) en lugar de la tabla.
 *
 * Lo que ha puesto el usuario (`fijas.ts`: un lado, el canto, una parrilla) es una tabla de un solo
 * puesto: no se mueve, y se busca lo demás con ello.
 */
import { TENSION_BAJA } from "../../agente/obra.ts";
import { areaBarra, type BarrasZapata, type Zapata } from "../armado.ts";
import { conMarcas, fijaDe, motivoConFijas } from "../fijas.ts";
import { comprobarZapata, type ComprobacionZapata, type DatosZapata, type GrupoZapata, type OtroPilar, type ZapataCompleta } from "../comprobar/zapatas.ts";
import type { DemandasZapata } from "../demandas/zapatas.ts";

/** CO5-i: lo más alargada que se propone una medianera o una de esquina (el lado mayor frente al menor). */
export const RELACION_LADOS = 2;
/** CO5-i: lo que tiene que ahorrar de hormigón la rectangular frente a la cuadrada para proponerla. */
export const AHORRO_RECTANGULAR = 0.01;

/** El vuelo más pequeño que se propone a cada lado del pilar, m. */
export const VUELO_MINIMO = 0.15;
const redondo = (k: number, paso: number, desde: number) => Math.round((desde + k * paso) * 100) / 100;
export const LADOS: readonly number[] = Array.from({ length: Math.round((8 - 0.8) / 0.05) + 1 }, (_, k) => redondo(k, 0.05, 0.8));
export const CANTOS: readonly number[] = Array.from({ length: Math.round((2 - 0.4) / 0.05) + 1 }, (_, k) => redondo(k, 0.05, 0.4));
/** Los cantos los ha dicho el usuario y no llegan al final de la tabla: quedarse sin propuesta es por ellos. */
export const deObra = (d: { cantos?: readonly number[] }): boolean => !!d.cantos && d.cantos.at(-1)! < CANTOS.at(-1)! - 1e-9;
export const DIAMETROS_ZAPATA = [12, 16, 20, 25] as const;
export const SEPARACIONES_ZAPATA = [300, 275, 250, 225, 200, 175, 150, 125, 100] as const;

export function tablaBarrasZapata(): BarrasZapata[] {
  return DIAMETROS_ZAPATA.flatMap((diametro) => SEPARACIONES_ZAPATA.map((separacion) => ({ diametro, separacion })))
    .map((b, i) => ({ b, i, a: areaBarra(b.diametro) / b.separacion }))
    .sort((p, q) => p.a - q.a || p.b.diametro - q.b.diametro || p.i - q.i)
    .map((x) => x.b);
}

/** La tabla de una cosa: la dada o, si la ha puesto el usuario, sólo lo que ha puesto. */
export function tablaDe<T>(previa: { fijas?: readonly string[] } | null | undefined, ruta: string, tabla: readonly T[]): readonly T[] {
  const x = fijaDe<T>(previa, ruta);
  return x === undefined ? tabla : [x];
}

export interface PropuestaZapata {
  /** null: no hay propuesta (`motivo`). */
  zapata: ZapataCompleta | null;
  /** La comprobación con lo propuesto (o con lo último que se probó). */
  comprobacion: ComprobacionZapata;
  /** Zapatas probadas. */
  probados: number;
  motivo?: string;
  /** Se pedía rígida y ningún canto de la tabla lo consigue: lo propuesto es flexible. */
  aviso?: string;
}

interface Estado {
  /** Los puestos de B y L en `LADOS` (en una centrada, siempre el mismo). */
  bx: number;
  by: number;
  canto: number;
  ix: number;
  iy: number;
  /** -1: sin parrilla superior. */
  sx: number;
  sy: number;
}

const CLAVES: Record<Exclude<GrupoZapata, "planta">, keyof Estado> = { canto: "canto", "inferior-x": "ix", "inferior-y": "iy", "superior-x": "sx", "superior-y": "sy" };
/** El orden en que se arregla lo que falla: el terreno, el canto y las parrillas. */
const PRIORIDAD: readonly GrupoZapata[] = ["planta", "canto", "inferior-x", "inferior-y", "superior-x", "superior-y"];

/** Propone la zapata de un pilar: la posición de `previa` (linderos, centradoras, hormigón, tierras), y lado, canto y parrillas de las tablas. */
export function proponerZapata(D: DemandasZapata, previa: Zapata | undefined, d: DatosZapata, otros: readonly OtroPilar[] = []): PropuestaZapata {
  // Lo comprobado, compartido por las búsquedas (la rectangular rehace al principio el camino de la cuadrada)
  const vistas: Vistas = new Map();
  const cuadrada = buscarZapata(D, previa, d, otros, false, vistas);
  if (!(previa?.linderos?.length ?? 0)) return cuadrada;
  // CO5-i: con linderos, también una rectangular, si ahorra hormigón
  const rect = buscarZapata(D, previa, d, otros, true, vistas);
  const probados = cuadrada.probados + rect.probados;
  const z = (p: PropuestaZapata) => p.zapata;
  if (!z(rect)) return { ...cuadrada, probados };
  if (!z(cuadrada)) return { ...rect, probados };
  const [a, b] = [z(cuadrada)!, z(rect)!];
  return { ...(b.B * b.L * b.h <= (1 - AHORRO_RECTANGULAR) * a.B * a.L * a.h ? rect : cuadrada), probados };
}

/**
 * Lo ya comprobado en una propuesta, por la zapata (sus puestos en las tablas), `parar` y la terna por la que
 * empieza: la comprobación es una función de eso (no depende de `rigidas`), así que repetirla da lo mismo.
 */
type Vistas = Map<string, ComprobacionZapata>;

/** La búsqueda de `proponerZapata`: cuadrada (`rect` false) o con B y L por separado (exportada para las pruebas). */
export function buscarZapata(D: DemandasZapata, previa: Zapata | undefined, d: DatosZapata, otros: readonly OtroPilar[], rect: boolean, vistas: Vistas = new Map()): PropuestaZapata {
  const todas = tablaBarrasZapata();
  const una = <T,>(ruta: string, tabla: readonly T[]) => tablaDe(previa, ruta, tabla);
  const [ladosX, ladosY, cantos] = [una("B", LADOS), una("L", LADOS), una("h", d.cantos ?? CANTOS)];
  const T = { ix: una("inferior.x", todas), iy: una("inferior.y", todas), sx: una("superior.x", todas), sy: una("superior.y", todas) };
  const [fijoX, fijoY] = [ladosX.length === 1, ladosY.length === 1];
  const sin = (motivo: string) => motivoConFijas(motivo, previa);
  const fijo: Zapata = {};
  for (const k of ["linderos", "centradoras", "material", "tierras"] as const) if (previa?.[k] !== undefined) (fijo as Record<string, unknown>)[k] = previa[k];
  const primeroDe = (c: number) => LADOS.findIndex((l) => l >= Math.max(c, 0) + 2 * VUELO_MINIMO - 1e-9);
  // Una centrada es cuadrada si los dos lados están por buscar; con uno del usuario, el otro va solo
  const suelta = rect || fijoX || fijoY;
  const ladoMayor = D.circular ? D.cx : Math.max(D.cx, D.cy);
  let [bx0, by0] = suelta ? [primeroDe(D.cx), primeroDe(D.circular ? D.cx : D.cy)] : [primeroDe(ladoMayor), primeroDe(ladoMayor)];
  if (bx0 < 0 || by0 < 0) return { zapata: null, comprobacion: vacia(D), probados: 0, motivo: "el pilar es demasiado grande para la tabla de zapatas" };
  if (fijoX) bx0 = 0;
  if (fijoY) by0 = 0;
  const minimo: Estado = { bx: bx0, by: by0, canto: 0, ix: 0, iy: 0, sx: T.sx.length === 1 ? 0 : -1, sy: T.sy.length === 1 ? 0 : -1 };
  const largo: Record<keyof Estado, number> = { bx: ladosX.length, by: ladosY.length, canto: cantos.length, ix: T.ix.length, iy: T.iy.length, sx: T.sx.length, sy: T.sy.length };
  const zapata = (e: Estado): ZapataCompleta => {
    return { ...fijo, B: ladosX[e.bx]!, L: ladosY[e.by]!, h: cantos[e.canto]!, inferior: { x: T.ix[e.ix]!, y: T.iy[e.iy]! }, ...(e.sx >= 0 || e.sy >= 0 ? { superior: { x: T.sx[Math.max(e.sx, 0)]!, y: T.sy[Math.max(e.sy, 0)]! } } : {}) };
  };
  /** Una planta admisible: en la tabla y, si es rectangular, no más alargada que `RELACION_LADOS` (salvo si lo es el pilar). */
  const admisible = (e: Estado) => {
    if (e.bx < minimo.bx || e.by < minimo.by || e.bx >= ladosX.length || e.by >= ladosY.length) return false;
    const [b, l] = [ladosX[e.bx]!, ladosY[e.by]!];
    return fijoX || fijoY || Math.max(b, l) <= RELACION_LADOS * Math.min(b, l) + 1e-9 || (e.bx === minimo.bx && e.by === minimo.by);
  };
  /** El lado que crece a lo largo del lindero (no mueve la excentricidad): L con un lindero según x, B según y. */
  const aLoLargo: "bx" | "by" = fijo.linderos?.length === 1 && fijo.linderos[0]![1] === "y" ? "bx" : "by";
  let probados = 0;
  let primero: ComprobacionZapata["primera"];
  const probar = (e: Estado, parar: boolean) => {
    probados++;
    const k = `${e.bx},${e.by},${e.canto},${e.ix},${e.iy},${e.sx},${e.sy}|${parar}|${primero ? `${primero.grupo}${primero.i}` : ""}`;
    let c = vistas.get(k);
    if (!c) vistas.set(k, (c = comprobarZapata(D, zapata(e), d, otros, { parar, ...(primero ? { primero } : {}) })));
    if (c.primera) primero = c.primera;
    return c;
  };
  const e: Estado = { ...minimo };
  let c = probar(e, true);
  /** Lo que impide proponer: no el arranque (la zapata se propone con las demás combinaciones, y el arranque queda pendiente). */
  const impide = (x: ComprobacionZapata) => x.pendientes.filter((p) => !p.arranque);
  /** Rígida, si se piden rígidas (lo da el módulo con la combinación de ELU que manda). */
  const rigidas = d.rigidas ?? true;
  const flexible = (x: ComprobacionZapata) => rigidas && x.rigida === false;
  for (let vuelta = 0; ; vuelta++) {
    if (impide(c).length) return { zapata: null, comprobacion: c, probados, motivo: sin(impide(c).map((p) => p.motivo).join("; ")) };
    // Si no falla nada, la comprobación que corta en la primera fila que falla ya es la entera: no
    // ha cortado (con `parar` sólo cambia lo que pasa a partir de una fila que falla)
    if (!c.filas.some((f) => f.estado === "fail")) {
      if (!c.filas.length) return { zapata: null, comprobacion: c, probados, motivo: "no hay combinaciones con las que comprobarla" };
      if (!flexible(c)) break;
      // Cumple pero es flexible: el canto, como si fallara
      if (vuelta > 2000 || e.canto + 1 >= largo.canto) {
        // Ningún canto la deja rígida: la flexible que cumple (buscada desde el principio), con su aviso
        const f = buscarZapata(D, previa, { ...d, rigidas: false }, otros, rect, vistas);
        const aviso = largo.canto === 1 ? `con el canto que ha puesto usted no queda rígida (vuelo ≤ 2h)` : `${deObra(d) ? "ninguno de los cantos de la obra" : "ningún canto de la tabla"} (hasta ${cantos.at(-1)!.toFixed(2).replace(".", ",")} m) la deja rígida (vuelo ≤ 2h): se propone flexible; con vigas centradoras o una zapata combinada vuela menos`;
        return { ...f, probados: probados + f.probados, ...(f.zapata ? { aviso } : {}) };
      }
      e.canto++;
      c = probar(e, true);
      continue;
    }
    const g = PRIORIDAD.find((x) => c.filas.some((f) => f.estado === "fail" && f.grupo === x && !f.id.startsWith("anclaje-")));
    if (!g) {
      // Sólo falla el anclaje de las barras en el vuelo: la primera parrilla con la que quepan (menos tensión
      // o una barra más fina) y, si no hay, más vuelo en su dirección
      const dir = c.filas.find((f) => f.estado === "fail")!.id === "anclaje-y" ? "y" : "x";
      const k = dir === "x" ? "ix" : "iy";
      const cabe = (j: number) => {
        const x = probar({ ...e, [k]: j }, true);
        return impide(x).length || x.filas.some((f) => f.estado === "fail" && f.id !== `anclaje-${dir === "x" ? "y" : "x"}`) ? null : x;
      };
      let otra: ComprobacionZapata | null = null;
      for (let j = e[k] + 1; j < T[k].length && !otra; j++) if ((otra = cabe(j))) e[k] = j;
      if (otra) {
        c = otra;
        continue;
      }
      const l = dir === "x" ? "bx" : "by";
      const o = (suelta ? [{ ...e, [l]: e[l] + 1 }, { ...e, bx: e.bx + 1, by: e.by + 1 }] : [{ ...e, bx: e.bx + 1, by: e.by + 1 }]).find(admisible);
      if (!o || vuelta > 2000) return { zapata: null, comprobacion: c, probados, motivo: sin("las barras no se pueden anclar en el vuelo de ninguna zapata de la tabla") };
      Object.assign(e, o);
      c = probar(e, true);
      continue;
    }
    if (vuelta > 2000) return { zapata: null, comprobacion: c, probados, motivo: sin(sinPropuesta(g, d)) };
    if (g === "planta") {
      // Centrada: los dos lados a la vez. Rectangular: el mejor de subir B o subir L
      const opciones: Estado[] = (suelta ? [{ ...e, [aLoLargo]: e[aLoLargo] + 1 }, { ...e, [aLoLargo === "bx" ? "by" : "bx"]: e[aLoLargo === "bx" ? "by" : "bx"] + 1 }] : [{ ...e, bx: e.bx + 1, by: e.by + 1 }]).filter(admisible);
      if (!opciones.length) return { zapata: null, comprobacion: c, probados, motivo: sin(sinPropuesta(g, d)) };
      let mejor: { e: Estado; c: ComprobacionZapata; puntos: [number, number] } | null = null;
      for (const o of opciones) {
        const x = probar(o, true);
        const planta = x.filas.filter((f) => f.grupo === "planta");
        const falla = planta.some((f) => f.estado === "fail");
        // Sin fallo en el terreno, la de menos área; si no, la que más baja su peor aprovechamiento
        const puntos: [number, number] = falla ? [1, Math.max(...planta.map((f) => (Number.isFinite(f.aprovechamiento) ? f.aprovechamiento : 1e9)))] : [0, ladosX[o.bx]! * ladosY[o.by]!];
        if (!mejor || puntos[0] < mejor.puntos[0] || (puntos[0] === mejor.puntos[0] && puntos[1] < mejor.puntos[1] - 1e-12)) mejor = { e: o, c: x, puntos };
      }
      Object.assign(e, mejor!.e);
      c = mejor!.c;
      continue;
    }
    const k = CLAVES[g];
    if (e[k] + 1 >= largo[k]) {
      // A3-19: agotada una parrilla, antes de rendirse, más canto (con él baja el acero que hace falta)
      // y la parrilla, otra vez desde la menor: una esquina grande sin centradoras quedaba «sin propuesta»
      // con una rígida que cumplía
      if (k === "canto" || e.canto + 1 >= largo.canto) return { zapata: null, comprobacion: c, probados, motivo: sin(sinPropuesta(g, d)) };
      e.canto++;
      e[k] = minimo[k];
      c = probar(e, true);
      continue;
    }
    e[k]++;
    c = probar(e, true);
  }
  // Bajar lo que sobre, mientras siga cumpliendo
  for (let cambia = true; cambia; ) {
    cambia = false;
    const bajadas: [Partial<Record<keyof Estado, number>>, boolean][] = [
      ...(suelta ? ([[{ bx: e.bx - 1 }, e.bx > minimo.bx], [{ by: e.by - 1 }, e.by > minimo.by]] as [Partial<Record<keyof Estado, number>>, boolean][]) : [[{ bx: e.bx - 1, by: e.by - 1 }, e.bx > minimo.bx && e.by > minimo.by] as [Partial<Record<keyof Estado, number>>, boolean]]),
      ...(["canto", "ix", "iy", "sx", "sy"] as const).map((k) => [{ [k]: e[k] - 1 }, e[k] > minimo[k]] as [Partial<Record<keyof Estado, number>>, boolean]),
    ];
    for (const [cambio, puede] of bajadas) {
      if (!puede) continue;
      const f: Estado = { ...e, ...cambio };
      if (!admisible(f)) continue;
      // Sin ninguna fila que falle, la que corta es la entera (arriba)
      const x = probar(f, true);
      if (!impide(x).length && !x.filas.some((r) => r.estado === "fail") && !flexible(x)) {
        Object.assign(e, f);
        c = x;
        cambia = true;
      }
    }
  }
  return { zapata: conMarcas(zapata(e), previa), comprobacion: c, probados };
}

function sinPropuesta(g: GrupoZapata, d: DatosZapata): string {
  if (g === "planta") return `ninguna zapata de la tabla basta para el terreno${d.tensionAdmisible !== undefined ? `, a ${String(d.tensionAdmisible).replace(".", ",")} kPa` : ""} (presión, vuelco o deslizamiento): ${d.tensionAdmisible !== undefined && d.tensionAdmisible < TENSION_BAJA ? "compruebe la tensión admisible, que es muy baja, o " : ""}hace falta una combinada, una viga centradora o una losa`;
  if (g === "canto") return `${deObra(d) ? `ninguno de los cantos de la obra (hasta ${d.cantos!.at(-1)!.toFixed(2).replace(".", ",")} m) basta` : "ningún canto de la tabla basta"} (punzonamiento, cortante o flexión)`;
  return "ninguna parrilla de la tabla basta";
}

const vacia = (D: DemandasZapata): ComprobacionZapata => ({ pilar: D.pilar, tipo: "centrada", cumple: false, filas: [], pendientes: [], centradoras: [], llamadas: 0 });
