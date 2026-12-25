/**
 * Fase IN3 (`docs/fem3d/incendio.md` §9): cuánto aislamiento necesita un perfil de acero para la R que se le
 * pide, por la tabla D.1 del anejo D del DB SI, y si el que lleva basta.
 *
 * La tabla (`concreta/lib/incendio/anejoD.ts`, copiada sin tocar) da el coeficiente d/λp (m²K/W) según la
 * masividad Am/V (m⁻¹), el tiempo y el μfi. Un 0,00 es el perfil sin revestir: sólo pasa a R 30 con 30 m⁻¹.
 *
 *  - **La masividad** (D.2.1): el perímetro expuesto entre el área. El del propio perfil si va desnudo o con
 *    un revestimiento que sigue su contorno; el de la caja, si va forrado en cajón (una placa). Cada cara que
 *    no da al fuego quita lo suyo. Se entra en la fila siguiente por arriba.
 *  - **El μfi** (SI 6, 6.1) lo da quien llama: el mayor aprovechamiento de la pieza en incendio, con los
 *    coeficientes parciales a 1. Desde 0,70 y desde 300 m⁻¹ la tabla no dice nada: sin comprobar.
 *  - **El aislamiento:** una placa de yeso F, con su λ a 20 °C (el DB lo deja en los yesos), o el d/λp que
 *    declara el producto. Las placas A y H se caen antes y no se cuentan, y una F con su tiempo escrito sólo
 *    cuenta hasta él.
 *  - **Lo que pide para una R** no baja de lo que pide para las menores: con 50 m⁻¹ y el μfi mayor, la tabla
 *    da 0,15 para R 90 y 0,10 para R 120.
 *
 * Es un dimensionado orientativo: vale el del marcado CE del producto (D.1(5)).
 *
 * Puro: sin IO.
 */
import type { Seccion } from "../../compilador/fisico.ts";
import { CLASES_R, type ClaseR } from "../concreta/lib/incendio/anejoC.ts";
import { bandaDeMufi, coeficienteD1, filaDeMasividad, MUFI_MAX_D1 } from "../concreta/lib/incendio/anejoD.ts";
import { dec } from "../concreta/lib/units/format.ts";
import { CARAS, textoProteccion, type CaraPieza, type Proteccion } from "./datos.ts";
import type { Exigencia } from "./exigencia.ts";
import { conFilas, type FilaFuego } from "./filas.ts";
import { apuntar } from "../origenFila.ts";
import { deExigencia, porEnsayo, sinComprobar, type ResultadoIncendio } from "./resultado.ts";

/** Conductividad de la placa de yeso, W/(m·K): la alta de la familia (0,21 a 0,32), como en el módulo de incendio de Concreta. */
export const LAMBDA_YESO = 0.25;
/** El grueso de una placa: a lo que se redondea el espesor que se propone, mm. */
const PLACA = 12.5;
/** La mayor masividad de la tabla, m⁻¹. */
const MASIVIDAD_MAXIMA = 300;

/** Cómo va el revestimiento: siguiendo el contorno del perfil o en una caja a su alrededor. */
export type FormaRevestimiento = "contorno" | "cajon";

/** El perímetro que da al fuego, mm. Los acuerdos y las esquinas redondeadas no se descuentan (del lado seguro). */
export function perimetroExpuesto(s: Seccion, forma: FormaRevestimiento, caras: readonly CaraPieza[] = CARAS): number | null {
  if (s.forma !== "I" && s.forma !== "perfil") return null;
  if (!caras.length) return 0;
  const { h, b, tw } = s.perfil;
  const lado = (c: CaraPieza) => (c === "superior" || c === "inferior" ? b : h);
  const serie = s.forma === "I" ? "I" : s.serie;
  if (forma === "cajon" || serie === "SHS" || serie === "RHS" || serie === "2UPN") return caras.reduce((a, c) => a + lado(c), 0);
  // Un tubo redondo toca lo que tenga al lado sólo en una línea; en un angular no se sabe qué ala va contra qué
  if (serie === "CHS") return Math.PI * h;
  if (serie === "L") return 2 * (h + b);
  let p = 4 * b + 2 * h - 2 * tw;
  for (const c of CARAS) {
    if (caras.includes(c)) continue;
    if (c === "superior" || c === "inferior") p -= b;
    // Todo un costado: el alma y las dos alas por ese lado
    else if (serie === "I") p -= b - tw + h;
  }
  return p;
}

/** Am/V, m⁻¹, redondeada por exceso; null si la sección no es un perfil. */
export function masividad(s: Seccion, forma: FormaRevestimiento, caras: readonly CaraPieza[] = CARAS): number | null {
  const p = perimetroExpuesto(s, forma, caras);
  if (p === null || (s.forma !== "I" && s.forma !== "perfil")) return null;
  return Math.ceil((10 * p) / s.perfil.A - 1e-9);
}

/** Lo que aísla un revestimiento, o por qué no cuenta en el acero. */
export function aislamientoDe(p: Proteccion | null): { dLambda: number; forma: FormaRevestimiento; aviso?: string; /** Minutos que aguanta sin caerse, si se sabe. */ hasta?: number } {
  const nada = { dLambda: 0, forma: "contorno" as const };
  if (!p || p.tipo === "ensayo") return nada;
  if (p.tipo === "aislamiento") return { dLambda: p.dLambda, forma: p.forma ?? "contorno" };
  if (p.tipo === "yeso" && p.clase === "F") return { dLambda: p.espesor / 1000 / LAMBDA_YESO, forma: "cajon", ...(p.fallo !== undefined ? { hasta: p.fallo } : {}) };
  const que = `${textoProteccion(p)[0]!.toUpperCase()}${textoProteccion(p).slice(1)}`;
  return { ...nada, aviso: p.tipo === "yeso" ? `${que}: no se ha contado, porque se cae antes de tiempo. En el acero tiene que ser una placa F.` : `${que}: en el acero no se ha contado (sólo una placa F, el d/λp del producto o un ensayo).` };
}

/** Lo cargada que está la pieza en incendio. */
export interface CargaAcero {
  mufi: number;
  /** La comprobación que da el μfi, su combinación y su estación. */
  descripcion?: string;
  comb?: string;
  s?: number;
}

/** El d/λp que pide la tabla para una R (el mayor de los de ella y las menores); null si no da valor. */
function pide(clase: ClaseR, amv: number, banda: 0 | 1 | 2): number | null {
  if (amv > MASIVIDAD_MAXIMA) return null;
  let r = 0;
  for (const c of CLASES_R) {
    if (c > clase) break;
    const x = coeficienteD1(c, amv, banda);
    if (x === null || x === undefined) return null;
    r = Math.max(r, x);
  }
  return r;
}

/** La mayor R a la que llega con un aislamiento que aguanta `hasta` minutos. */
function llegaCon(amv: number, banda: 0 | 1 | 2, dLambda: number, hasta = Infinity): number {
  let r = 0;
  for (const c of CLASES_R) {
    const x = pide(c, amv, banda);
    if (x === null || x > dLambda + 1e-9 || c > hasta) break;
    r = c;
  }
  return r;
}

const coef = (x: number) => `d/λp ≥ ${dec(x, 2)} m²K/W`;

/** De qué sale la fila de la tabla D.1 (`justificar/incendio.ts`). */
export interface OrigenTablaD {
  que: "fuego-acero";
  /** El perímetro que da al fuego, mm, y el área, cm². */
  perimetro: number;
  A: number;
  masividad: number;
  /** La fila de la tabla en la que se entra, m⁻¹. */
  entrada: number;
  forma: FormaRevestimiento;
  clase: ClaseR;
  carga: CargaAcero;
  banda: 0 | 1 | 2;
  pide: number;
  /** El revestimiento que cuenta, con su espesor si es una placa (mm), y los minutos que aguanta si no llega a la R. */
  aporta: number;
  revestimiento?: string;
  placa?: number;
  seCae?: number;
}

/** El aislamiento que pide la tabla frente al que hay. */
function filaTablaD(s: Seccion, caras: readonly CaraPieza[], R: number, o: Omit<OrigenTablaD, "que" | "perimetro" | "A" | "entrada">): FilaFuego {
  const llega = o.pide <= o.aporta + 1e-9 && o.seCae === undefined;
  const f: FilaFuego = { id: "incendio/aislamiento", descripcion: `Incendio, R ${R}: aislamiento del perfil`, articulo: "CTE DB SI anejo D, tabla D.1", aprovechamiento: o.pide === 0 ? 0 : o.aporta > 0 && o.seCae === undefined ? o.pide / o.aporta : null, estado: llega ? "ok" : "fail", valor: o.aporta > 0 ? `d/λp = ${dec(o.aporta, 2)} m²K/W` : "sin revestir", limite: o.pide > 0 ? `≥ ${dec(o.pide, 2)} m²K/W` : "no le hace falta", ...(o.carga.comb ? { comb: o.carga.comb } : {}), ...(o.carga.s !== undefined ? { s: o.carga.s } : {}), regla: true };
  apuntar(f, { que: "fuego-acero", perimetro: perimetroExpuesto(s, o.forma, caras)!, A: s.forma === "I" || s.forma === "perfil" ? s.perfil.A : 0, entrada: filaDeMasividad(o.masividad) ?? MASIVIDAD_MAXIMA, ...o } satisfies OrigenTablaD);
  return f;
}

/** El incendio de una pieza de acero que puede ir por la tabla D.1. */
export function incendioAcero(s: Seccion, e: Exigencia, caras: readonly CaraPieza[], prot: Proteccion | null, carga: CargaAcero): ResultadoIncendio {
  if (prot?.tipo === "ensayo") return porEnsayo(e, prot);
  const contorno = masividad(s, "contorno", caras);
  const cajon = masividad(s, "cajon", caras);
  if (contorno === null || cajon === null) return sinComprobar(e, `la sección ${s.id} no es un perfil de acero`);
  if (!caras.length) return { ...deExigencia(e), estado: "cumple", texto: "no tiene ninguna cara al fuego" };
  const { indice } = bandaDeMufi(Math.max(carga.mufi, 1e-3));
  const cuanto = `${dec(100 * carga.mufi, 0)} %`;
  if (indice === null) return sinComprobar(e, `en incendio trabaja al ${cuanto} de su resistencia en frío y la tabla D.1 acaba en el ${100 * MUFI_MAX_D1} %: hace falta más perfil, un sistema ensayado o el método general (D.2.2.1(3))`);

  const clase = CLASES_R.find((c) => c >= e.resistencia)!;
  const a = aislamientoDe(prot);
  const amv = a.forma === "cajon" ? cajon : contorno;
  const desnudo = llegaCon(contorno, indice, 0);
  const llega = a.dLambda > 0 ? Math.max(desnudo, llegaCon(amv, indice, a.dLambda, a.hasta)) : desnudo;
  const necesario = pide(clase, amv, indice);
  const seCae = a.hasta !== undefined && a.hasta < e.resistencia;
  const avisos = a.aviso ? [a.aviso] : seCae ? [`La placa se cae a los ${dec(a.hasta!, 0)} min, según lo escrito, y se piden ${e.resistencia}: desde ahí no cuenta.`] : [];
  const comun = {
    ...deExigencia(e),
    ...(prot ? { proteccion: textoProteccion(prot) } : {}),
    ...(avisos.length ? { avisos } : {}),
    acero: { masividad: amv, forma: a.forma, mufi: Math.round(1000 * carga.mufi) / 1000, dLambda: necesario, aporta: Math.round(1000 * a.dLambda) / 1000 },
  };
  const deRevestimiento = a.dLambda > 0 ? { revestimiento: textoProteccion(prot!), ...(prot!.tipo === "yeso" ? { placa: prot!.espesor } : {}) } : {};
  const deLaCarga = carga.descripcion ? `, por ${carga.descripcion}` : "";
  const manda = (x: number, m: number, f: FormaRevestimiento) => ({
    id: "tabla",
    descripcion: `Para R ${e.resistencia}, la tabla D.1 pide ${x > 0 ? coef(x) : "nada: el perfil sin revestir"} (Am/V = ${m} m⁻¹ ${f === "cajon" ? "en cajón" : "por el contorno"}, μfi = ${dec(carga.mufi, 2)}${deLaCarga})`,
    articulo: "CTE DB SI anejo D, tabla D.1",
    aprovechamiento: null,
    comb: carga.comb ?? "",
    ...(carga.s !== undefined ? { s: carga.s } : {}),
  });

  if (llega >= e.resistencia) {
    const sola = desnudo >= e.resistencia;
    const fila = sola ? { masividad: contorno, forma: "contorno" as const, pide: 0, aporta: 0 } : { masividad: amv, forma: a.forma, pide: necesario!, aporta: a.dLambda, ...deRevestimiento };
    return conFilas({ ...comun, estado: sola ? "cumple" : "protegida", llega, texto: sola ? `llega sola a R ${desnudo}` : `con ${textoProteccion(prot!)} llega a R ${llega}`, manda: sola ? manda(0, contorno, "contorno") : manda(necesario!, amv, a.forma) }, [filaTablaD(s, caras, e.resistencia, { clase, carga, banda: indice, ...fila })]);
  }
  // Lo que hace falta: con placas en cajón y siguiendo el contorno, que cambia la masividad
  const [enCajon, porContorno] = [pide(clase, cajon, indice), pide(clase, contorno, indice)];
  const placa = enCajon ? `orientativo, ${dec(PLACA * Math.ceil((1000 * enCajon * LAMBDA_YESO) / PLACA - 1e-9), 1).replace(",0", "")} mm de placa de yeso F` : "";
  const pedido = !enCajon ? (porContorno ? `${coef(porContorno)} siguiendo el contorno` : "") : enCajon === porContorno ? `${coef(enCajon)} (${placa} en cajón)` : `${coef(enCajon)} en cajón (${placa})${porContorno ? ` o ≥ ${dec(porContorno, 2)} siguiendo el contorno (pintura o mortero)` : ""}`;
  if (!pedido) {
    const fuera = Math.min(cajon, contorno) > MASIVIDAD_MAXIMA;
    return { ...sinComprobar(e, fuera ? `el perfil es demasiado fino (Am/V = ${Math.min(cajon, contorno)} m⁻¹) y la tabla D.1 acaba en ${MASIVIDAD_MAXIMA}: hace falta más perfil o un sistema ensayado` : `la tabla D.1 no da valor para R ${e.resistencia} con Am/V = ${Math.min(cajon, contorno)} m⁻¹ y μfi = ${dec(carga.mufi, 2)}: hace falta más perfil o un sistema ensayado`), ...comun };
  }
  const hasta = `${a.dLambda > 0 ? `con ${textoProteccion(prot!)} ` : ""}${llega ? `llega a R ${llega}` : "no llega ni a R 30"}`;
  const [x, m, f] = enCajon ? ([enCajon, cajon, "cajon"] as const) : ([porContorno!, contorno, "contorno"] as const);
  const fila = a.dLambda > 0 && necesario ? { masividad: amv, forma: a.forma, pide: necesario, aporta: a.dLambda, ...deRevestimiento, ...(seCae ? { seCae: a.hasta! } : {}) } : { masividad: m, forma: f, pide: x, aporta: 0 };
  return conFilas({
    ...comun,
    estado: "necesita-proteccion",
    llega,
    texto: `${hasta}: necesita ${a.dLambda > 0 ? (seCae ? "otro" : "más") : "un"} revestimiento, con ${pedido}`,
    manda: a.dLambda > 0 && necesario ? manda(necesario, amv, a.forma) : manda(x, m, f),
  }, [filaTablaD(s, caras, e.resistencia, { clase, carga, banda: indice, ...fila })]);
}
