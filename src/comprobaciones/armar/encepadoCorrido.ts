/**
 * Fase EP4 (`docs/fem3d/encepados.md` §9): proponer el encepado corrido de un muro con el micropilote de la
 * obra: el menor número de micropilotes con el que hay un encepado que cumple y, de ese número, el más
 * estrecho y de menos canto; y, para ellos, el armado.
 *
 * Con la base del muro articulada se prueba primero una fila; si no, o si una fila no vale, al tresbolillo
 * (EP-d). Lo propuesto cumple. Lo que ha puesto el usuario (`fijas`) se conserva.
 */
import { getBarArea } from "../concreta/data/rebar.ts";
import { SEPARACION_MAXIMA, masProximos, type DisposicionCorrido, type EncepadoCorrido, type EncepadoCorridoCompleto, type FilasCorrido, type PlantaEncepadoCorrido } from "../armadoEncepadoCorrido.ts";
import { comprobarCorrido, pesoCorrido, reaccionesCorrido, type ComprobacionCorrido, type EntornoCorrido } from "../comprobar/encepadoCorrido.ts";
import type { Contexto, DatosEncepado, GrupoEncepado } from "../comprobar/encepados.ts";
import type { DemandasCorrida } from "../corridas.ts";
import { conMarcas, esFija, motivoConFijas } from "../fijas.ts";
import { CANTOS, separacionMinima, type OpcionMicropilotes } from "./encepados.ts";

const porArea = <T>(l: T[], a: (x: T) => number): T[] => l.sort((x, y) => a(x) - a(y));
const rango = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
/** Barras a lo largo, de menos a más acero (a igual acero, menos barras). */
const LARGAS = porArea(([12, 16, 20, 25] as const).flatMap((diametro) => rango(3, 14).map((n) => ({ diametro: diametro as number, n }))), (x) => x.n * getBarArea(x.diametro) + 1e-3 * x.n);
const TRANSVERSALES = porArea(([12, 16, 20, 25] as const).flatMap((diametro) => rango(2, 8).map((n) => ({ diametro: diametro as number, n }))), (x) => x.n * getBarArea(x.diametro) + 1e-3 * x.n);
const CERCOS = porArea(([10, 12, 16] as const).flatMap((diametro) => [300, 250, 200, 150, 125, 100].flatMap((separacion) => [2, 3, 4, 6].map((ramas) => ({ diametro: diametro as number, separacion, ramas })))), (x) => (x.ramas * getBarArea(x.diametro)) / x.separacion);
const CARAS = porArea(([10, 12, 16] as const).flatMap((diametro) => [300, 250, 200, 150, 125, 100].map((separacion) => ({ diametro: diametro as number, separacion }))), (x) => getBarArea(x.diametro) / x.separacion);
/** Entre filas, m. */
const ENTRE = [0.4, 0.5, 0.6, 0.75, 0.9, 1.05, 1.2, 1.5] as const;
/** Los cantos con los que se mira lo que carga cada uno al elegir el tubo, m: el del encepado no se sabe todavía. */
export const H_ELEGIR = [0.55, 0.9] as const;
/** El canto con el que se busca cuántos van, m. */
const H_BUSCA = 0.6;

export interface PropuestaCorrido {
  encepado: EncepadoCorridoCompleto | null;
  planta: PlantaEncepadoCorrido | null;
  comprobacion: ComprobacionCorrido | null;
  probados: number;
  motivo?: string;
  /** Con la base articulada, por qué no va en una fila. */
  nota?: string;
}

/** Lo que decide el que llama: dónde van con una disposición, y lo que le llega de los otros muros. */
export interface EntornoPropuesta {
  colocar(e: DisposicionCorrido): PlantaEncepadoCorrido | null;
  entorno(p: PlantaEncepadoCorrido, h: number): EntornoCorrido;
}

interface Candidata {
  e: DisposicionCorrido;
  p: PlantaEncepadoCorrido;
}

/** Las filas que se prueban: las del usuario, o una si la base del muro va articulada y, después, al tresbolillo. */
export const filasPosibles = (previa: EncepadoCorrido | undefined, articulado: boolean): FilasCorrido[] => (esFija(previa, "filas") ? [previa!.filas!] : articulado ? [1, "tresbolillo"] : ["tresbolillo"]);

/** Las disposiciones distintas de unas filas, de menos a más micropilotes y, a igual número, de menos a más ancho. */
function candidatas(filas: FilasCorrido, previa: EncepadoCorrido | undefined, perforacion: number, placa: number | undefined, colocar: EntornoPropuesta["colocar"]): Candidata[] {
  const smin = separacionMinima(perforacion, placa);
  const base: EncepadoCorrido = { ...(previa?.lindero ? { lindero: previa.lindero } : {}), ...(previa?.solera ? { solera: true } : {}), ...(previa?.material !== undefined ? { material: previa.material } : {}), ...(previa?.tierras !== undefined ? { tierras: previa.tierras } : {}) };
  const l: Candidata[] = [];
  const vistas = new Set<string>();
  for (const a of filas === 1 ? [undefined] : esFija(previa, "entreFilas") ? [previa!.entreFilas!] : ENTRE.filter((x) => filas === "tresbolillo" || x >= smin - 1e-9)) {
    const minima = filas === "tresbolillo" ? Math.max(smin / 2, Math.sqrt(Math.max(0, smin * smin - a! * a!))) : smin;
    const pasos = esFija(previa, "separacion") ? [previa!.separacion!] : Array.from({ length: 1 + Math.floor((SEPARACION_MAXIMA - minima) / 0.1 + 1e-9) }, (_, i) => Math.round((SEPARACION_MAXIMA - 0.1 * i) * 100) / 100);
    for (const separacion of pasos) {
      const e: DisposicionCorrido = { filas, separacion, ...(a !== undefined ? { entreFilas: a } : {}), ...base };
      const p = colocar(e);
      // Los que se juntan más de lo que deben (en una esquina, o en un machón corto), fuera
      if (!p || masProximos(p.micropilotes) < smin - 1e-3) continue;
      // La misma colocación con otra separación máxima: la mayor
      const k = `${a}|${p.micropilotes.map((q) => Math.round(q.s * 1000)).join(",")}`;
      if (vistas.has(k)) continue;
      vistas.add(k);
      l.push({ e, p });
    }
  }
  return l.sort((x, y) => x.p.micropilotes.length - y.p.micropilotes.length || x.p.b - y.p.b);
}

/** Lo que carga el peor micropilote con cada disposición, para elegir el tubo de la obra. */
export function opcionesCorrido(D: DemandasCorrida, previa: EncepadoCorrido | undefined, articulado: boolean, perforacion: number, placa: number | undefined, d: DatosEncepado, X: EntornoPropuesta): OpcionMicropilotes[] {
  const L = D.tramos.reduce((x, t) => x + t.largo, 0);
  // Con la base articulada y sin poder ir en una fila (nada sujeta el muro), directamente dos
  const filas = filasPosibles(previa, articulado).filter((f) => f !== 1 || esFija(previa, "filas") || D.tramos.every((t) => t.alturaSujeta !== null));
  return candidatas(filas[0]!, previa, perforacion, placa, X.colocar).map(({ e, p }) => {
    const Rs = H_ELEGIR.map((h) => reaccionesCorrido(D, p, h, pesoCorrido(p.b, h, D.espesor, d.tierras, d.pesoEspecifico), !!e.solera, perforacion, X.entorno(p, h).aportes));
    const H = Rs.flatMap((R) => R.horizontales.map(({ V, Nmax }) => ({ V, Nmax })));
    return { n: p.micropilotes.length, V: p.b * 0.7 * L, C: Math.max(...Rs.map((R) => R.maxima.valor)), T: Math.max(0, ...Rs.map((R) => -R.minima.valor)), H: frontera(H) };
  });
}

/** Los pares que otro no cubre (más fuerza y más axil a la vez). */
function frontera(l: { V: number; Nmax: number }[]): { V: number; Nmax: number }[] {
  const r: { V: number; Nmax: number }[] = [];
  for (const x of [...l].sort((a, b) => b.V - a.V || b.Nmax - a.Nmax)) if (!r.length || x.Nmax > r[r.length - 1]!.Nmax) r.push(x);
  return r;
}

const MOTIVO: Partial<Record<GrupoEncepado, string>> = {
  planta: "los micropilotes no caben a la separación que piden",
  canto: "ningún canto de la tabla (hasta 1,80 m) basta",
  placa: "la biela no cabe en la cabeza del micropilote: hace falta una placa mayor",
  muro: "el arranque del muro no aguanta el par de una fila",
  transversal: "las barras transversales no bastan",
  inferior: "las barras de abajo no bastan",
  superior: "las barras de arriba no bastan",
  cercos: "los cercos no bastan",
  caras: "la armadura de las caras no basta",
};

/** Lo que no aguanta el micropilote y con qué se arregla. */
function motivoMicropilote(id: string, solera: boolean): string {
  if (id === "horizontal") return `ni a la menor separación aguantan los micropilotes la fuerza horizontal de la base del muro${solera ? ", y eso sin el empuje, que es de la solera" : ""}: hace falta un tubo mayor${solera ? "" : " o que la solera se lleve el empuje"}`;
  return `ni a la menor separación llegan los micropilotes a ${id === "micropilote-traccion" ? "tracción" : "compresión"}: hace falta otro tubo o más longitud`;
}

/** Propone el encepado corrido de un muro. */
export function proponerCorrido(D: DemandasCorrida, previa: EncepadoCorrido | undefined, articulado: boolean, cx: Contexto, d: DatosEncepado, X: EntornoPropuesta): PropuestaCorrido {
  const perforacion = cx.O.datos.perforacion;
  const fijo = <K extends keyof EncepadoCorrido>(k: K): EncepadoCorrido[K] | undefined => (esFija(previa, k) ? previa![k] : undefined);
  const T = {
    inferior: fijo("inferior") ? [fijo("inferior")!] : LARGAS,
    superior: fijo("superior") ? [fijo("superior")!] : LARGAS,
    transversal: fijo("transversal") ? [fijo("transversal")!] : TRANSVERSALES,
    cercos: fijo("cercos") ? [fijo("cercos")!] : CERCOS,
    caras: fijo("caras") ? [fijo("caras")!] : CARAS,
  };
  let probados = 0;
  let ultima: { c: ComprobacionCorrido; motivo: string } | null = null;
  /** Con una fila no ha valido: por qué. */
  let sinFila: string | undefined;
  const cantos = fijo("h") !== undefined ? [fijo("h")!] : CANTOS;
  for (const filas of filasPosibles(previa, articulado)) {
    for (const { e: e0, p } of candidatas(filas, previa, perforacion, cx.micropilote?.placa, X.colocar)) {
      const con = (h: number, i: Record<keyof typeof T, number>): EncepadoCorridoCompleto => {
        const t = T.transversal[i.transversal]!;
        const aTraves = p.filas.some((y) => Math.abs(y) > D.espesor / 4);
        // Las de arriba, sólo si algún micropilote tira
        return { ...e0, h, inferior: T.inferior[i.inferior]!, superior: T.superior[i.superior]!, ...(aTraves ? { transversal: fijo("transversal") ?? { diametro: t.diametro, n: t.n, ...(tira ? { superior: t.n } : {}) } } : {}), cercos: T.cercos[i.cercos]!, caras: T.caras[i.caras]! };
      };
      let tira = false;
      const cero = { inferior: 0, superior: 0, transversal: 0, cercos: 0, caras: 0 };
      const hb = fijo("h") ?? H_BUSCA;
      const previo = comprobarCorrido(D, con(hb, cero), p, cx, d, X.entorno(p, hb), { soloMicropilotes: true });
      probados++;
      const malo = previo.filas.find((f) => f.estado === "fail");
      if (malo || previo.pendientes.length) {
        ultima = { c: previo, motivo: previo.pendientes.length ? previo.pendientes.map((x) => x.motivo).join("; ") : (malo!.id === "equilibrio" || malo!.id === "base" ? malo!.descripcion : malo!.grupo === "micropilote" ? motivoMicropilote(malo!.id, !!e0.solera) : MOTIVO[malo!.grupo]!) };
        // No depende de la separación: con otras filas
        if (malo?.id === "equilibrio" || malo?.id === "base") break;
        continue;
      }
      tira = previo.micropilotes.some((x) => x.min < 0);
      const i = { ...cero };
      let otra = false;
      for (const h of cantos) {
        let c: ComprobacionCorrido;
        let e: EncepadoCorridoCompleto;
        Object.assign(i, cero);
        for (;;) {
          e = con(h, i);
          c = comprobarCorrido(D, e, p, cx, d, X.entorno(p, h));
          probados++;
          // De una vez, lo que falla de cada grupo
          const grupos = new Set(c.filas.filter((f) => f.estado === "fail").map((f) => f.grupo));
          if (grupos.has("canto") || grupos.has("placa") || grupos.has("micropilote") || grupos.has("planta") || grupos.has("muro")) break;
          let sube = false;
          for (const g of ["inferior", "superior", "transversal", "cercos", "caras"] as const)
            if (grupos.has(g) && i[g] < T[g].length - 1) {
              i[g]++;
              sube = true;
            }
          if (!sube) break;
        }
        const f = c.filas.find((x) => x.estado === "fail");
        if (!f && c.cumple) return { encepado: conMarcas(e, previa), planta: p, comprobacion: c, probados, ...(sinFila && filas !== 1 ? { nota: sinFila } : {}) };
        ultima = { c, motivo: c.pendientes.length ? c.pendientes.map((x) => x.motivo).join("; ") : f?.grupo === "micropilote" ? motivoMicropilote(f.id, !!e.solera) : MOTIVO[f?.grupo ?? "canto"]! };
        const g = f?.grupo;
        // Más canto no lo arregla
        if (!f || g === "micropilote" || g === "planta" || g === "muro") {
          otra = g === "muro" || !f;
          break;
        }
      }
      if (otra) break;
    }
    if (filas === 1) sinFila = ultima?.motivo;
  }
  return { encepado: null, planta: null, comprobacion: ultima?.c ?? null, probados, motivo: motivoConFijas(ultima?.motivo ?? MOTIVO.planta!, previa) };
}
