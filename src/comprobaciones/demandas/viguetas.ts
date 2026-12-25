/**
 * Fase UN2 (`docs/fem3d/unidireccionales.md` §5): las demandas de las viguetas de hormigón de un forjado
 * unidireccional, todas las de un paño juntas, porque llevan el mismo armado.
 *
 * De cada vigueta y cada vano salen las de una viga (`demandasVigueta`). Lo que una fila de la comprobación
 * mira depende de un solo esfuerzo, de la luz (el ancho eficaz de la T) y de las barras que hay: así que se
 * agrupan por luz (al mm) y por lugar, y de cada grupo basta el mayor de cada esfuerzo, con la vigueta, el
 * vano y la combinación que lo dan. Los lugares:
 *  - **apoyos:** el cuarto de la luz junto a cada apoyo (y un voladizo entero), donde van los negativos;
 *  - **centro:** el resto, donde por arriba sólo está el montaje.
 *
 * **El cortante, a un canto de la cara del apoyo** (CE A19 §6.2.1(8): con cargas sobre todo repartidas no hace
 * falta comprobarlo más cerca). La distancia es `CANTOS_CORTANTE`·h, algo menos que el canto útil. Para que una
 * carga concentrada junto al apoyo no se pierda, lo que se descuenta no pasa de la carga media del vano por
 * esa distancia. Con el sismo del programa no se descuenta nada. El de la cara, entero, va a la biela.
 *
 * **Con tracción** (una planta sin diafragma rígido, un forjado inclinado), el momento de cada cara es el
 * equivalente, M más N por el brazo del centro de gravedad a la cara comprimida, del lado seguro (como en
 * los nervios de una losa inclinada, LI5), y el cortante lleva la tracción que le quita resistencia.
 *
 * Puro: sin IO.
 */
import { conjuntoCombinaciones } from "../../agente/combinaciones.ts";
import type { Consultas, Respuesta } from "../../compilador/consultas.ts";
import type { Material, Seccion } from "../../compilador/fisico.ts";
import type { Diagnostico } from "../../motor/diagnosticos.ts";
import { TRACCION_MINIMA } from "./interaccion.ts";
import { SITUACIONES_ELU } from "./pilares.ts";
import { demandasVigueta, type DemandasVano, type DemandasZona, type ExtremoViga, type FlechaVano } from "./vigas.ts";

/** Una franja de losa, una chapa sin decir cuál o una placa metidas como viguetas, con una sección que no es la de un nervio con su capa. */
export const sinT = (seccion: string) => `la sección ${seccion} no es la de una vigueta con su capa. Si es una chapa colaborante, elija la chapa en Propiedades; si son viguetas, dé sus medidas (nervio, bovedilla y capa); una placa alveolar o una losa en una dirección todavía no se comprueban`;

/** La distancia a la cara del apoyo a la que se comprueba el cortante, en cantos: algo menos que un canto útil. */
export const CANTOS_CORTANTE = 0.7;

/** La sección de una vigueta, mm y MPa: la T de su nervio y su capa. */
export interface GeometriaVigueta {
  /** El ala del modelo (el intereje). */
  bf: number;
  hf: number;
  bw: number;
  h: number;
  fck: number;
}

/** La T de unas viguetas en las unidades del módulo; o por qué no se comprueban. */
export function geometriaVigueta(seccion: Seccion, material: Material): GeometriaVigueta | { motivo: string } {
  if (material.tipo !== "hormigon") return { motivo: `el material ${material.id} no es hormigón` };
  if (seccion.forma !== "T") return { motivo: sinT(seccion.id) };
  return { bf: 1000 * seccion.bf, hf: 1000 * seccion.hf, bw: 1000 * seccion.bw, h: 1000 * seccion.h, fck: material.fck };
}

/** El área (mm²), la profundidad del centro de gravedad y la inercia de una T con un ala dada. */
export function inerciaT(g: Pick<GeometriaVigueta, "hf" | "bw" | "h">, b: number): { A: number; y: number; I: number } {
  const [ha, Aa, Am] = [g.h - g.hf, b * g.hf, g.bw * (g.h - g.hf)];
  const A = Aa + Am;
  const y = (Aa * (g.hf / 2) + Am * (g.hf + ha / 2)) / A;
  return { A, y, I: (b * g.hf ** 3) / 12 + Aa * (y - g.hf / 2) ** 2 + (g.bw * ha ** 3) / 12 + Am * (g.hf + ha / 2 - y) ** 2 };
}

export type LugarVigueta = "apoyos" | "centro";
export type CaraVigueta = "inferior" | "superior";

export interface PuntoVigueta {
  /** kN·m o kN por vigueta, > 0. */
  valor: number;
  vigueta: string;
  vano: number;
  /** m a lo largo de la vigueta. */
  s?: number;
  comb: string;
  pesimos?: true;
  /** JU5: los seis de su sección, donde `valor` no es uno de ellos solo. */
  esfuerzos?: readonly number[];
  /** En el cortante: la mayor tracción de su zona, kN. */
  traccion?: number;
}

export interface GrupoViguetas {
  /** Luz entre caras de apoyos, mm. */
  luz: number;
  lugar: LugarVigueta;
  inferior: PuntoVigueta | null;
  superior: PuntoVigueta | null;
  cpInferior: PuntoVigueta | null;
  cpSuperior: PuntoVigueta | null;
  /** El cortante a un canto del apoyo, según la cara que tracciona en su zona (las dos, si las dos). */
  cortante: Record<CaraVigueta, PuntoVigueta | null>;
  /** El de la cara del apoyo, entero: el de la biela. */
  enCara: PuntoVigueta | null;
}

export interface DemandasViguetas {
  pano: string;
  seccion: GeometriaVigueta;
  viguetas: number;
  vanos: number;
  /** La mayor luz, m. */
  luz: number;
  grupos: GrupoViguetas[];
  /** El mayor momento positivo de un vano: la cuarta parte se arma arriba en sus apoyos. */
  positivo: PuntoVigueta | null;
  flechas: { vigueta: string; vano: number; flecha: FlechaVano }[];
  pendientes: string[];
  combinaciones: number;
}

const MINIMO = 1e-6;
/** Compresión (en fracción de fcd·Ac) y torsor (en fracción del de fisuración del nervio) desde los que queda pendiente. */
const COMPRESION_RELEVANTE = 0.1;
const TORSOR_RELEVANTE = 0.25;

const SIN_TRAMO = "consulta/sin-tramo-flexible";

/** Las demandas de las viguetas de un paño (sus ids) con su sección y su material. */
export function demandasViguetas(q: Consultas, pano: string, ids: readonly string[], seccion: Seccion, material: Material): Respuesta<DemandasViguetas> | { motivo: string } {
  const g = geometriaVigueta(seccion, material);
  if ("motivo" in g) return g;
  const elu = conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: [...SITUACIONES_ELU] });
  if (!elu.valido) return elu;
  const T = inerciaT(g, g.bf);
  const [aInferior, aSuperior] = [T.y / 1000, (g.h - T.y) / 1000];
  const grupos = new Map<string, GrupoViguetas>();
  const pendientes = new Set<string>();
  let torsion: string | null = null;
  const flechas: DemandasViguetas["flechas"] = [];
  const diagnosticos: Diagnostico[] = [];
  let [vanos, luz] = [0, 0];
  let positivo: PuntoVigueta | null = null;
  const x = (CANTOS_CORTANTE * g.h) / 1000;
  const fcd = g.fck / 1.5;
  // El torsor que fisura el nervio, kN·m (tubo de pared t = A/u, §6.3.2)
  const [An, un] = [g.bw * g.h, 2 * (g.bw + g.h)];
  const t = An / un;
  const Tfis = (2 * (g.bw - t) * (g.h - t) * t * ((0.7 * 0.3 * g.fck ** (2 / 3)) / 1.5)) / 1e6;

  for (const id of ids) {
    const d = demandasVigueta(q, id, seccion, material);
    if (!d.valido) {
      pendientes.add(`los esfuerzos de alguna vigueta no se pueden leer (${d.diagnosticos.map((y) => y.mensaje).join(" ")})`);
      continue;
    }
    for (const v of d.valor.vanos) {
      vanos++;
      const L = v.hasta - v.desde;
      luz = Math.max(luz, L);
      const voladizo = v.apoyos[0] === null || v.apoyos[1] === null;
      const corte = cortantes(q, id, v, elu.valor, x);
      if (!corte) pendientes.add("el cortante de alguna vigueta no se puede leer");
      const punto = (valor: number, e: Pick<ExtremoViga, "s" | "comb" | "pesimos"> & { esfuerzos?: readonly number[] }): PuntoVigueta => ({ valor, vigueta: id, vano: v.indice, s: e.s, comb: e.comb, ...(e.esfuerzos?.length === 6 ? { esfuerzos: e.esfuerzos } : {}), ...(e.pesimos ? { pesimos: true as const } : {}) });
      v.zonas.forEach((z, k) => {
        const lugar: LugarVigueta = voladizo || z.zona !== "centro" ? "apoyos" : "centro";
        const mm = Math.round(1000 * L);
        const clave = `${mm}|${lugar}`;
        let gr = grupos.get(clave);
        if (!gr) grupos.set(clave, (gr = { luz: mm, lugar, inferior: null, superior: null, cpInferior: null, cpSuperior: null, cortante: { inferior: null, superior: null }, enCara: null }));
        const n = (e: ExtremoViga) => (d.valor.axilSinValor ? 0 : Math.max(0, e.esfuerzos[0] ?? 0));
        const M = { inferior: puntosCara(z, "inferior", n, aInferior), superior: puntosCara(z, "superior", n, aSuperior) };
        for (const cara of ["inferior", "superior"] as const) {
          for (const p of M[cara]) if (p.m > MINIMO && p.m > (gr[cara]?.valor ?? 0)) gr[cara] = punto(p.m, p.e);
          const cp = cara === "inferior" ? z.cpPositivo : z.cpNegativo;
          const kcp = cara === "inferior" ? "cpInferior" : "cpSuperior";
          if (cp) {
            const m = Math.max(0, cara === "inferior" ? cp.valor : -cp.valor) + n(cp) * (cara === "inferior" ? aInferior : aSuperior);
            if (m > MINIMO && m > (gr[kcp]?.valor ?? 0)) gr[kcp] = punto(m, cp);
          }
        }
        if (!voladizo && z.positivo.valor > (positivo?.valor ?? MINIMO)) positivo = punto(z.positivo.valor, z.positivo);
        const traccion = d.valor.axilSinValor ? 0 : Math.max(0, ...[z.positivo, z.negativo, z.cortante, ...(z.interaccion?.inferior ?? []), ...(z.interaccion?.superior ?? [])].map((e) => e.esfuerzos[0] ?? 0));
        if (corte) {
          const caras = (["inferior", "superior"] as const).filter((c) => M[c].some((p) => p.m > MINIMO));
          for (const c of caras.length ? caras : (["inferior", "superior"] as const)) {
            const p = corte[k]!;
            if (p.reducido.valor > (gr.cortante[c]?.valor ?? 0)) gr.cortante[c] = { ...punto(p.reducido.valor, p.reducido), ...(traccion > TRACCION_MINIMA ? { traccion } : {}) };
          }
          if (corte[k]!.cara.valor > (gr.enCara?.valor ?? 0)) gr.enCara = punto(corte[k]!.cara.valor, corte[k]!.cara);
        }
        if (!d.valor.axilSinValor && (z.interaccion?.compresion?.valor ?? 0) > (COMPRESION_RELEVANTE * fcd * T.A) / 1000) pendientes.add(`alguna vigueta lleva una compresión de más del ${Math.round(100 * COMPRESION_RELEVANTE)} % de fcd·Ac: trabaja como un pilar, y eso no se comprueba`);
        if (z.torsion.valor > Math.max(0.1, TORSOR_RELEVANTE * Tfis)) torsion ??= id;
      });
      if (v.flecha) flechas.push({ vigueta: id, vano: v.indice, flecha: v.flecha });
      else if (v.sinFlecha) pendientes.add(v.sinFlecha.replace("la viga no tiene apoyos", "alguna vigueta no tiene apoyos"));
    }
  }
  if (torsion) pendientes.add(`la vigueta ${torsion} lleva torsión, que no se comprueba: suele ser la franja de un borde sin zuncho, que carga sólo por un lado`);
  return { valido: true, valor: { pano, seccion: g, viguetas: ids.length, vanos, luz, grupos: [...grupos.values()].sort((a, b) => a.luz - b.luz || a.lugar.localeCompare(b.lugar)), positivo, flechas, pendientes: [...pendientes], combinaciones: elu.valor.factores.length }, diagnosticos };
}

/** Los momentos de una cara en una zona, con el equivalente de su tracción: el mayor y los que juntan momento y tracción. */
function puntosCara(z: DemandasZona, cara: CaraVigueta, n: (e: ExtremoViga) => number, brazo: number): { m: number; e: ExtremoViga }[] {
  const signo = cara === "inferior" ? 1 : -1;
  const extremo = cara === "inferior" ? z.positivo : z.negativo;
  return [extremo, ...(z.interaccion?.[cara] ?? [])].map((e) => {
    const M = signo * (e.esfuerzos[4] ?? e.valor);
    const N = n(e);
    // Una cara que ni con la tracción llega a traccionar no cuenta
    return { m: N > TRACCION_MINIMA ? M + N * brazo : M, e };
  });
}

interface PuntoCortante {
  valor: number;
  s: number;
  comb: string;
  pesimos?: true;
}

/** De cada zona de un vano, el mayor |Vz| en la cara y el que se comprueba, a `x` m de cada apoyo. null si no se puede leer. */
function cortantes(q: Consultas, id: string, v: DemandasVano, elu: { nombres: readonly string[]; factores: readonly ArrayLike<number>[] }, x: number): { cara: PuntoCortante; reducido: PuntoCortante }[] | null {
  const L = v.hasta - v.desde;
  const nulo = (): PuntoCortante => ({ valor: 0, s: v.desde, comb: "" });
  const r = v.zonas.map(() => ({ cara: nulo(), reducido: nulo() }));
  const poner = (p: PuntoCortante, valor: number, s: number, comb: string, pesimos: boolean) => {
    if (!(valor > p.valor)) return;
    p.valor = valor;
    p.s = s;
    p.comb = comb;
    if (pesimos) p.pesimos = true;
    else delete p.pesimos;
  };
  const [a, b] = [v.apoyos[0] !== null, v.apoyos[1] !== null];
  // En un vano más corto que dos veces la distancia no se descuenta nada
  const conDescuento = L > 2 * x;
  for (let kc = 0; kc < elu.factores.length; kc++) {
    const f = elu.factores[kc]!;
    const comb = elu.nombres[kc]!;
    const lineal = q.sup.esLineal(f);
    const z = q.vanoZonas(id, v.indice, f, [0.25, 0.75], undefined, (k, s, e, partes) => {
      let V = Math.abs(e[2]!);
      if (!lineal) {
        const p = partes();
        V = Math.abs(p.estatica[2]!) + p.sismo[2]!;
      }
      poner(r[k]!.cara, V, s, comb, !lineal);
      const cerca = lineal && conDescuento && ((a && s < v.desde + x - 1e-9) || (b && s > v.hasta - x + 1e-9));
      if (!cerca) poner(r[k]!.reducido, V, s, comb, !lineal);
    });
    if (!z.valido) return z.diagnosticos.some((y) => y.codigo === SIN_TRAMO) ? r : null;
    if (!lineal || !conDescuento) continue;
    const [Va, Vb, Vax, Vbx] = q.esfuerzoEn(id, f, [v.desde, v.hasta, v.desde + x, v.hasta - x], 2) as [number, number, number, number];
    if (![Va, Vb, Vax, Vbx].every(Number.isFinite)) return null;
    // Lo que se descuenta, no más que la carga media del vano por la distancia
    const media = (Math.abs(Va - Vb) / L) * x;
    if (a) poner(r[0]!.reducido, Math.max(Math.abs(Va) - media, Math.abs(Vax)), v.desde + x, comb, false);
    if (b) poner(r[2]!.reducido, Math.max(Math.abs(Vb) - media, Math.abs(Vbx)), v.hasta - x, comb, false);
  }
  return r;
}
