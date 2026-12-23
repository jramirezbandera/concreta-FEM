/**
 * Fase IN2 (`docs/fem3d/incendio.md` §8): hasta qué R llega una sección de hormigón armado, por las tablas del
 * anejo C del DB SI (`anejoC.ts` de Concreta: C.1 a C.5) y las reglas de su texto que dependen del armado.
 *
 * Lo que pone este módulo, porque aquí se conoce la pieza entera:
 *  - la **distancia al eje** am, la media de las barras pesada con su área (ec. C.1), con el revestimiento de
 *    mortero de yeso contado 1,8 veces (C.2.4(2)); en una viga, las dos barras de esquina de la fila inferior
 *    pierden 10 mm si el ancho no llega al de la columna 3 de la tabla C.3 (llamada 1 de la tabla C.1);
 *  - el **μfi** de la pieza (`corregida`): por debajo de 0,5 no se toma la corrección favorable, y por encima
 *    de 0,6, donde la tabla C.1 acaba, sigue su misma pendiente (−5 mm por décima);
 *  - desde R 90, la **armadura superior** que tiene que seguir por el vano: si no llega, no pasa de R 60.
 *
 * Puro: sin IO.
 */
import { TABLA_C3, resistenciaHormigon, entradaHormigonInicial, type ClaseR, type TipoHormigon } from "../concreta/lib/incendio/anejoC.ts";
import { textoProteccion, type Proteccion } from "./datos.ts";
import type { Exigencia } from "./exigencia.ts";
import { deExigencia, porEnsayo, type ResultadoIncendio } from "./resultado.ts";

/** Un milímetro de mortero de yeso vale 1,8 de hormigón (C.2.4(2)); aplicado en un techo, hasta R 120. */
export const EQUIVALENCIA_YESO = 1.8;
export const R_MAXIMA_YESO_TECHO = 120;
/** C.1: por debajo de este μfi la corrección favorecería, y no se toma; por encima de `MUFI_TABLA` la tabla no llega. */
export const MUFI_MINIMO = 0.5;
export const MUFI_TABLA = 0.6;
const PENDIENTE_C1 = 50;
/** Desde esta clase, la armadura de negativos tiene que seguir por el vano (C.2.3.1, C.2.3.3 y C.2.3.4). */
export const R_NEGATIVOS = 90;
/** Los espesores de mortero de yeso que se proponen, mm. */
const MORTEROS = [10, 15, 20, 25, 30, 35, 40] as const;

export interface BarraFuego {
  /** Área de todas ellas, mm², y distancia de su eje a la cara expuesta más próxima, sin revestimiento, mm. */
  As: number;
  eje: number;
  /** La parte de su área que está en las dos esquinas de una fila única (sólo en vigas), 0–1. */
  esquina?: number;
}

export interface SeccionFuego {
  tipo: TipoHormigon;
  /** Lado menor, espesor, ancho o nervio, mm. */
  b: number;
  h?: number;
  barras: readonly BarraFuego[];
  /** El sobredimensionado en incendio; sin él, en pilares y muros (no les afecta). */
  mufi?: number;
  /** ly/lx de una losa que trabaja en dos direcciones. */
  relacionLuces?: number;
  aridoCalizo?: boolean;
  /** Se reviste por debajo: una losa o un reticular. */
  techo?: boolean;
  /** Reticular con casetones de hormigón o cerámica: con revestimiento inferior basta la distancia al eje de una losa hasta R 120 (C.2.3.4(1)). */
  casetonResistente?: boolean;
  /** La armadura superior que sigue por todo el vano no llega a la que pide el texto desde R 90: por qué. */
  sinNegativos?: string;
  avisos?: readonly string[];
}

interface Prueba {
  clase: ClaseR;
  cumple: boolean;
  motivo: string;
  tabla: string;
  /** La distancia al eje con todas sus correcciones, mm. */
  eje: number;
}

const dec = (x: number, n = 0) => x.toFixed(n).replace(/\.0+$/, "").replace(".", ",");
const ARTICULO: Record<string, string> = { "C.2": "C.2.2", "C.3": "C.2.3.1", "C.4": "C.2.3.3", "C.5": "C.2.3.4" };

/** am de una clase, mm, sin la corrección por μfi: la media de las barras (C.1), con el revestimiento. */
export function distanciaEje(s: SeccionFuego, clase: ClaseR, mortero = 0): number {
  const estrecha = (s.tipo === "vigaTresCaras" || s.tipo === "vigaTodasCaras") && s.b < TABLA_C3[clase].opciones[1]!.b;
  let [suma, area] = [0, 0];
  for (const x of s.barras) {
    suma += x.As * (x.eje + EQUIVALENCIA_YESO * mortero - (estrecha ? 10 * (x.esquina ?? 0) : 0));
    area += x.As;
  }
  return area > 0 ? suma / area : 0;
}

/** Las seis clases, con un revestimiento de mortero de yeso de `mortero` mm. */
export function clasesHormigon(s: SeccionFuego, mortero = 0): Prueba[] {
  const mufi = s.mufi === undefined ? null : Math.max(MUFI_MINIMO, s.mufi);
  const exceso = mufi === null ? 0 : PENDIENTE_C1 * Math.max(0, mufi - MUFI_TABLA);
  const probar = (tipo: TipoHormigon, clase: ClaseR, m: number): Prueba => {
    const eje = distanciaEje(s, clase, m) - exceso;
    const r = resistenciaHormigon({ ...entradaHormigonInicial(), tipo, b: s.b, h: s.h ?? null, ejeManual: eje, mufi: mufi === null ? null : Math.min(MUFI_TABLA, mufi), aridoCalizo: !!s.aridoCalizo, relacionLuces: s.relacionLuces ?? null });
    const p = r.pruebas.find((x) => x.clase === clase)!;
    const tabla = tipo === "forjadoBidireccional" ? "C.5" : tipo.startsWith("losa") ? "C.4" : tipo.startsWith("viga") ? "C.3" : "C.2";
    // Lo que hay, siempre a la vista: con la clase que pasa, la tabla sólo dice lo que pide
    return { clase, cumple: p.cumple, tabla, eje: p.am ?? eje, motivo: p.cumple ? `${p.motivo}; hay ${dec(s.b)} / ${dec(p.am ?? eje, 1)} mm` : p.motivo.includes(`tabla ${tabla}`) ? p.motivo : `tabla ${tabla}: ${p.motivo}` };
  };
  return ([30, 60, 90, 120, 180, 240] as const).map((clase) => {
    // En un techo, por encima de R 120 el mortero sólo cuenta con un ensayo (C.2.4(2))
    const m = s.techo && clase > R_MAXIMA_YESO_TECHO ? 0 : mortero;
    let p = probar(s.tipo, clase, m);
    if (!p.cumple && s.casetonResistente && m > 0 && clase <= 120) {
      const x = probar("losaUnaDireccion", clase, m);
      if (x.cumple) p = x;
    }
    if (p.cumple && clase >= R_NEGATIVOS && s.sinNegativos) p = { ...p, cumple: false, motivo: s.sinNegativos };
    return p;
  });
}

const llegaDe = (ps: readonly Prueba[]) => ps.reduce((m, p) => (p.cumple ? Math.max(m, p.clase) : m), 0);

/** El incendio de una pieza de hormigón: el peor de sus secciones (las zonas de un vano, las dos caras de un muro). */
export function incendioHormigon(secciones: readonly SeccionFuego[], e: Exigencia, prot: Proteccion | null): ResultadoIncendio {
  if (prot?.tipo === "ensayo") return porEnsayo(e, prot);
  const mortero = prot?.tipo === "guarnecido" ? prot.espesor : 0;
  const de = (m: number) => {
    let peor: { s: SeccionFuego; ps: Prueba[]; llega: number } | null = null;
    for (const s of secciones) {
      const ps = clasesHormigon(s, m);
      const llega = llegaDe(ps);
      if (!peor || llega < peor.llega) peor = { s, ps, llega };
    }
    return peor!;
  };
  const x = de(mortero);
  const sola = mortero ? de(0).llega : x.llega;
  const cumple = x.llega >= e.resistencia;
  const p = x.ps.find((y) => y.clase >= e.resistencia)!;
  const avisos = [...new Set(secciones.flatMap((s) => s.avisos ?? []))];
  // C.2.1(4): con más de 50 mm de recubrimiento en la zona traccionada, armadura de piel
  const hondo = Math.min(...secciones.map((s) => distanciaEje(s, 240)));
  if (hondo > 60 && secciones[0]!.tipo !== "soporte") avisos.push("Con más de 50 mm de recubrimiento en la zona traccionada hace falta una malla de piel a menos de 150 mm (C.2.1(4)).");
  if (prot && prot.tipo !== "guarnecido") avisos.push(`En el hormigón, ${textoProteccion(prot)} sólo cuenta con su ensayo (C.2.4(1)): no se ha contado.`);
  let texto: string;
  if (cumple) texto = sola >= e.resistencia ? `llega sola a R ${mortero ? sola : x.llega}` : `con ${textoProteccion(prot!)} llega a R ${x.llega}`;
  else {
    const con = mortero ? `con ${textoProteccion(prot!)} ` : "";
    const hasta = x.llega ? `${con}llega a R ${x.llega}` : `${con}no llega ni a R 30`;
    // Lo que falta por la tabla y lo que falta por los negativos son cosas distintas: se dicen las dos
    const porTabla = secciones.map((s) => ({ ...s, sinNegativos: undefined }));
    const tabla = (y: number) => Math.min(...porTabla.map((s) => llegaDe(clasesHormigon(s, y)))) >= e.resistencia;
    const negativos = e.resistencia >= R_NEGATIVOS ? secciones.find((s) => s.sinNegativos)?.sinNegativos : undefined;
    // C.2.3.4(1): el mortero sólo basta porque los casetones son de hormigón o cerámica
    const porCaseton = (y: number) => porTabla.some((s) => s.casetonResistente && llegaDe(clasesHormigon({ ...s, casetonResistente: false }, y)) < e.resistencia);
    const falta: string[] = [];
    if (!tabla(mortero)) {
      const m = MORTEROS.find((y) => y > mortero && tabla(y));
      falta.push(`necesita ${m !== undefined ? `protección (orientativo, ${m} mm de mortero de yeso${porCaseton(m) ? " por debajo; con casetones de hormigón o cerámica, basta entonces con lo de una losa maciza" : ""}) o más ${porCaseton(m) ? "sección" : "recubrimiento"}` : "más sección o recubrimiento, o un sistema de protección ensayado"}`);
    }
    if (negativos) falta.push(`${falta.length ? "además, " : ""}hace falta más armadura superior corrida: ${negativos}`);
    texto = `${hasta}: ${falta.join("; ")}`;
  }
  return {
    ...deExigencia(e),
    estado: cumple ? (sola >= e.resistencia ? "cumple" : "protegida") : "necesita-proteccion",
    llega: x.llega,
    texto,
    ...(prot ? { proteccion: textoProteccion(prot) } : {}),
    manda: { id: "tabla", descripcion: `Para R ${e.resistencia}, ${p.motivo}`, articulo: `CTE DB SI anejo C, ${ARTICULO[p.tabla]}`, aprovechamiento: null, comb: "" },
    tabla: { b: x.s.b, eje: Math.round(10 * p.eje) / 10, ...(x.s.mufi !== undefined ? { mufi: Math.round(1000 * x.s.mufi) / 1000 } : {}) },
    ...(avisos.length ? { avisos } : {}),
  };
}
