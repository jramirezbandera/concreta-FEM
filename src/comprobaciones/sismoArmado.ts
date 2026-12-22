/**
 * D1 (`docs/fem3d/decisiones-por-confirmar.md`): las reglas de armado de la NCSE-02 para las
 * estructuras de hormigón (art. 4.5, texto y figuras del BOE de 11-10-2002). Las piden la aceleración
 * de cálculo ac y la ductilidad μ con que se calculó el sismo del programa, no un esfuerzo: se
 * comprueban siempre, mande o no el sismo en la pieza.
 *
 *  - **Pilares** (4.5.3.1), con cualquier μ. Desde ac = 0,12 g: lado ≥ 25 cm; tres barras por cara (seis
 *    en un círculo) a ≤ 20 cm; un 25 % más de capacidad a cortante que la que pide el cálculo; y en dos
 *    cantos junto a cada nudo, cercos de Ø ≥ 6 a ≤ c/3 y ≤ 10 cm (barras de Ø12 o Ø14) o 15 cm (Ø16 o
 *    más). Desde 0,16 g: lado ≥ 30 cm; barras a ≤ 15 cm; del 1 al 6 % de acero; y esos cercos, de Ø ≥ 8
 *    a ≤ c/4 y ≤ 7 o 10 cm.
 *  - **Vigas principales** (4.5.2.1 y figura 4.6), con cualquier μ, desde 0,16 g: 2Ø16 corridos arriba y
 *    abajo, abajo además 0,004·b·h, y cercos a ≤ 10 cm en 2h desde la cara del soporte. Principal, la
 *    que llega a un pilar o a un muro en alguno de los apoyos del vano.
 *  - **Pantallas** (4.5.5 y figura 4.21), desde 0,16 g o con μ ≥ 3: espesor ≥ 15 cm y ≥ h/20 (h, su
 *    largo en planta); dos mallas con las barras a ≤ 15 cm; del 0,25 al 4 % en cada dirección; y en los
 *    dos bordes de su parte baja, cercos de Ø ≥ 8 a ≤ t/3 y ≤ 10Ø. El artículo es de las «pantallas de
 *    rigidización»: un muro que contiene tierras va sin ellas, con un aviso (con su largo, h/20 pediría
 *    90 cm a un muro de sótano de 18 m).
 *
 * Lo que no se comprueba se dice: las reglas propias de μ = 3 y 4 en las vigas dejan la viga pendiente;
 * la biela del nudo (figura 4.7), los anclajes en los nudos y los forjados (4.5.4), un aviso.
 *
 * Una igualdad cumple (`estadoCapas`). Unidades: mm.
 */
import type { Consultas } from "../compilador/consultas.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import type { CheckRow } from "./concreta/lib/calculations/types.ts";
import { areaDe, type ArmadoTramoPilar, type BarrasCara, type Cercos } from "./armado.ts";
import { areaBarrasMuro, CARAS_MURO, DIRECCIONES_MURO, type ArmadoMuro, type CaraMuro, type DireccionMuro } from "./armadoMuros.ts";
import { estadoCapas } from "./capas.ts";

export const AC_PILARES = 0.12;
export const AC_ALTA = 0.16;
export const MU_ALTA = 3;
/** La capacidad a cortante de un pilar, un 25 % por encima de la que pide el cálculo. */
export const MAYORACION_CORTANTE = 1.25;
/** El largo de las zonas extremas de un pilar y de una viga, en cantos. */
export const CANTOS_ZONA = 2;

/** La aceleración de cálculo (en g) y la mayor de las dos ductilidades con las que se calculó el sismo. */
export interface ReglasSismo {
  ac: number;
  mu: number;
}

const llega = (ac: number, umbral: number) => ac >= umbral - 1e-9;
export const enPilares = (r: ReglasSismo | undefined): r is ReglasSismo => !!r && llega(r.ac, AC_PILARES);
export const enVigas = (r: ReglasSismo | undefined): r is ReglasSismo => !!r && (llega(r.ac, AC_ALTA) || r.mu >= MU_ALTA);
export const enPantallas = enVigas;

/** Las reglas que tocan por el sismo del programa; undefined sin él o por debajo de los umbrales. */
export function reglasSismo(q: Consultas): ReglasSismo | undefined {
  const s = q.sismoCalculado;
  if (!s || !s.logicos.length) return undefined;
  const r = { ac: s.espectro.emplazamiento.ac, mu: Math.max(...s.espectro.mu) };
  return enPilares(r) || enVigas(r) ? r : undefined;
}

const dos = (x: number) => x.toFixed(2).replace(".", ",");
const uno = (x: number) => x.toFixed(1).replace(".", ",");
const enG = (r: ReglasSismo) => `ac = ${x3(r.ac)} g`;
const x3 = (x: number) => x.toFixed(3).replace(".", ",");
const fila = (id: string, description: string, u: number, value: string, limit: string, article: string): CheckRow => ({ id, description, valueStr: value, limitStr: limit, utilization: u, status: estadoCapas(u), article: `NCSE-02, ${article}` });

// ─── Pilares ──────────────────────────────────────────────────────────────────────────────────────

/** Lo que se le pide a un pilar: el lado mínimo, el intervalo entre barras y los cercos de sus extremos. */
export function exigenciasPilar(r: ReglasSismo, lado: number, diametro: number): { lado: number; intervalo: number; cercos: Cercos; cuantia: [number, number] | null } {
  const alta = llega(r.ac, AC_ALTA);
  const fina = diametro < 16;
  return alta
    ? { lado: 300, intervalo: 150, cercos: { diametro: 8, separacion: Math.min(lado / 4, fina ? 70 : 100) }, cuantia: [0.01, 0.06] }
    : { lado: 250, intervalo: 200, cercos: { diametro: 6, separacion: Math.min(lado / 3, fina ? 100 : 150) }, cuantia: null };
}

/** El largo de cada zona extrema de un pilar, m: dos cantos. undefined si no lo pide el sismo. */
export function zonaSismoPilar(r: ReglasSismo | undefined, seccion: { b: number; h: number } | { D: number }): number | undefined {
  return enPilares(r) ? (CANTOS_ZONA * ("D" in seccion ? seccion.D : Math.max(seccion.b, seccion.h))) / 1000 : undefined;
}

/** El mayor intervalo entre los ejes de dos barras vecinas de una cara, mm. */
export function intervaloBarras(s: { b: number; h: number } | { D: number }, a: ArmadoTramoPilar, recubrimiento: number): number {
  if ("D" in s) {
    const n = a.anillo?.n ?? 0;
    const radio = s.D / 2 - recubrimiento - a.cercos.diametro - (a.anillo?.diametro ?? 0) / 2;
    return n > 1 ? 2 * radio * Math.sin(Math.PI / n) : Infinity;
  }
  const hueco = (x: number) => x - 2 * (recubrimiento + a.cercos.diametro) - (a.esquinas ?? 0);
  return Math.max(hueco(s.b) / ((a.caraB?.n ?? 0) + 1), hueco(s.h) / ((a.caraH?.n ?? 0) + 1));
}

/** Las filas de un tramo que no dependen de sus cercos. */
export function filasSismoPilar(r: ReglasSismo, s: { b: number; h: number } | { D: number }, a: ArmadoTramoPilar, recubrimiento: number): CheckRow[] {
  const lado = "D" in s ? s.D : Math.min(s.b, s.h);
  const Ac = "D" in s ? (Math.PI * s.D * s.D) / 4 : s.b * s.h;
  const e = exigenciasPilar(r, lado, 16);
  const [n, minimo] = "D" in s ? [a.anillo?.n ?? 0, 6] : [2 + Math.min(a.caraB?.n ?? 0, a.caraH?.n ?? 0), 3];
  const i = intervaloBarras(s, a, recubrimiento);
  const As = areaDe(a);
  const art = "art. 4.5.3.1";
  return [
    fila("sismo-lado", `Dimensión mínima de un pilar con ${enG(r)}`, e.lado / lado, `${lado.toFixed(0)} mm`, `≥ ${e.lado} mm`, art),
    fila("sismo-barras", `Barras ${"D" in s ? "en el círculo" : "por cara"} con ${enG(r)}`, n > 0 ? minimo / n : Infinity, String(n), `≥ ${minimo}`, art),
    fila("sismo-intervalo", `Intervalo entre barras longitudinales con ${enG(r)}`, i / e.intervalo, `${i.toFixed(0)} mm`, `≤ ${e.intervalo} mm`, art),
    ...(e.cuantia
      ? [
          fila("sismo-cuantia-min", `Armadura longitudinal mínima con ${enG(r)}`, As > 0 ? (e.cuantia[0] * Ac) / As : Infinity, `As = ${As.toFixed(0)} mm² (${dos((100 * As) / Ac)} %)`, "≥ 1 %", art),
          fila("sismo-cuantia-max", `Armadura longitudinal máxima con ${enG(r)}`, As / (e.cuantia[1] * Ac), `As = ${As.toFixed(0)} mm² (${dos((100 * As) / Ac)} %)`, "≤ 6 %", art),
        ]
      : []),
  ];
}

/** Las filas de los cercos de una zona extrema de un tramo. */
export function filasSismoCercosPilar(r: ReglasSismo, s: { b: number; h: number } | { D: number }, a: ArmadoTramoPilar, cercos: Cercos): CheckRow[] {
  const lado = "D" in s ? s.D : Math.min(s.b, s.h);
  const diametros = a.anillo ? [a.anillo.diametro] : [a.esquinas ?? 0, ...(a.caraB?.n ? [a.caraB.diametro] : []), ...(a.caraH?.n ? [a.caraH.diametro] : [])];
  const e = exigenciasPilar(r, lado, Math.min(...diametros)).cercos;
  const zona = `en ${dos(zonaSismoPilar(r, s)!)} m junto a cada nudo, con ${enG(r)}`;
  return [
    fila("sismo-cercos-diametro", `Diámetro de los cercos ${zona}`, e.diametro / cercos.diametro, `Ø${cercos.diametro}`, `≥ Ø${e.diametro}`, "art. 4.5.3.1"),
    fila("sismo-cercos-separacion", `Separación de los cercos ${zona}`, cercos.separacion / e.separacion, `${cercos.separacion} mm`, `≤ ${e.separacion.toFixed(0)} mm`, "art. 4.5.3.1"),
  ];
}

// ─── Vigas ────────────────────────────────────────────────────────────────────────────────────────

/** Lo del sismo en un vano de viga principal: qué apoyos son un pilar o un muro. */
export interface ReglasSismoVano extends ReglasSismo {
  soportes: [boolean, boolean];
}

export type ZonaVigaSismo = "inicio" | "centro" | "fin";
export interface FilaSismoViga {
  fila: CheckRow;
  zona: ZonaVigaSismo;
  que: "inferior" | "superior" | "cercos";
}

/** El motivo por el que una viga queda pendiente con μ ≥ 3. */
export const motivoVigaDuctil = (r: ReglasSismo): string =>
  `el sismo va con ductilidad μ = ${uno(r.mu).replace(",0", "")} y las reglas de las vigas para μ ≥ 3 (NCSE-02, art. 4.5.2.1: descuelgue, armaduras corridas y ancladas en función de la del apoyo, un 25 % más de cortante y cercos a h/4) no se comprueban: compruébelas aparte o calcule con μ = 2`;

/**
 * Las filas de un vano: `zonas`, su armadura superior y sus cercos; `largos`, el de cada zona (m). Los
 * cercos del centro entran si los 2h de un soporte pasan de la zona del apoyo.
 */
export function filasSismoViga(r: ReglasSismoVano, s: { b: number; h: number }, inferior: BarrasCara, zonas: Record<ZonaVigaSismo, { superior: BarrasCara; cercos: Cercos }>, largos: Record<ZonaVigaSismo, number>): FilaSismoViga[] {
  if (!llega(r.ac, AC_ALTA)) return [];
  const art = "art. 4.5.2.1";
  const As = (inferior.n * Math.PI * inferior.diametro ** 2) / 4;
  const min = 0.004 * s.b * s.h;
  const barras = (b: BarrasCara, cara: string) => fila(`sismo-${cara === "inferior" ? "inf" : "sup"}-barras`, `Armadura ${cara} de una viga principal con ${enG(r)}: al menos 2Ø16`, b.n >= 2 ? 16 / b.diametro : Infinity, `${b.n}Ø${b.diametro}`, "≥ 2Ø16", art);
  const filas: FilaSismoViga[] = [
    { fila: barras(inferior, "inferior"), zona: "centro", que: "inferior" },
    { fila: fila("sismo-inf-cuantia", `Armadura inferior corrida de una viga principal con ${enG(r)}`, As > 0 ? min / As : Infinity, `As = ${As.toFixed(0)} mm²`, `≥ 0,004·b·h = ${min.toFixed(0)} mm²`, art), zona: "centro", que: "inferior" },
  ];
  for (const zona of ["inicio", "centro", "fin"] as const) filas.push({ fila: barras(zonas[zona].superior, "superior"), zona, que: "superior" });
  const largo = (CANTOS_ZONA * s.h) / 1000;
  const cercos = (zona: ZonaVigaSismo) => filas.push({ fila: fila("sismo-cercos", `Separación de los cercos en 2h = ${dos(largo)} m desde el soporte, con ${enG(r)}`, zonas[zona].cercos.separacion / 100, `${zonas[zona].cercos.separacion} mm`, "≤ 100 mm", art), zona, que: "cercos" });
  if (r.soportes[0]) cercos("inicio");
  if (r.soportes[1]) cercos("fin");
  if ((r.soportes[0] && largo > largos.inicio + 1e-6) || (r.soportes[1] && largo > largos.fin + 1e-6)) cercos("centro");
  return filas;
}

// ─── Pantallas ────────────────────────────────────────────────────────────────────────────────────

/** Los cercos de los bordes de una pantalla que se piden y que se proponen (figura 4.21), mm. */
export function cercosBordeMaximos(t: number, diametroVertical: number): Cercos {
  return { diametro: 8, separacion: Math.min(t / 3, 10 * diametroVertical) };
}

export interface FilaSismoMuro {
  fila: CheckRow;
  que: "seccion" | "base";
  direccion?: DireccionMuro;
  cara?: CaraMuro;
}

/** `t`, el espesor (mm); `largos`, los de sus machones (m); `alto`, el del muro (m). */
export function filasSismoMuro(r: ReglasSismo, t: number, largos: readonly number[], alto: number, a: Pick<ArmadoMuro, "vertical" | "horizontal" | "cercosBorde">): FilaSismoMuro[] {
  const art = "art. 4.5.5";
  const filas: FilaSismoMuro[] = [];
  const h = 1000 * Math.max(0, ...largos);
  const minimo = Math.max(150, h / 20);
  filas.push({ que: "seccion", fila: fila("sismo/espesor", `Espesor de una pantalla con ${enG(r)}`, minimo / t, `t = ${t.toFixed(0)} mm`, `≥ 150 mm y h/20 = ${(h / 20).toFixed(0)} mm (h = ${dos(h / 1000)} m, su largo en planta)`, art) });
  const Ac = 1000 * t;
  for (const dir of DIRECCIONES_MURO) {
    const As = CARAS_MURO.map((c) => areaBarrasMuro(a[dir][c]));
    const total = As[0]! + As[1]!;
    // La vertical, entre las dos caras; la horizontal, la mitad en cada una (como su mínimo del CE)
    if (dir === "vertical") filas.push({ que: "base", direccion: dir, fila: fila("sismo/vertical/as-min", `Armadura vertical mínima de una pantalla con ${enG(r)}`, (0.0025 * Ac) / total, `As = ${total.toFixed(0)} mm²/m`, `0,25 % · Ac = ${(0.0025 * Ac).toFixed(0)} mm²/m`, art) });
    else CARAS_MURO.forEach((c, i) => filas.push({ que: "base", direccion: dir, cara: c, fila: fila(`sismo/horizontal-${c}/as-min`, `Armadura horizontal mínima de una pantalla, cara ${c}, con ${enG(r)}`, (0.00125 * Ac) / As[i]!, `As = ${As[i]!.toFixed(0)} mm²/m`, `la mitad de 0,25 % · Ac = ${(0.00125 * Ac).toFixed(0)} mm²/m`, art) }));
    filas.push({ que: "seccion", direccion: dir, fila: fila(`sismo/${dir}/as-max`, `Armadura ${dir} máxima de una pantalla con ${enG(r)}`, total / (0.04 * Ac), `As = ${total.toFixed(0)} mm²/m`, `4 % · Ac = ${(0.04 * Ac).toFixed(0)} mm²/m`, art) });
    for (const c of CARAS_MURO) filas.push({ que: "base", direccion: dir, cara: c, fila: fila(`sismo/${dir}-${c}/separacion`, `Separación de la ${dir} de una pantalla, cara ${c}, con ${enG(r)}`, a[dir][c].separacion / 150, `s = ${a[dir][c].separacion} mm`, "≤ 150 mm", art) });
  }
  if (a.cercosBorde) {
    const e = cercosBordeMaximos(t, Math.min(a.vertical.izquierda.diametro, a.vertical.derecha.diametro));
    const donde = `en h/5 de cada borde y hasta ${dos(Math.max(h / 1000, alto / 6))} m sobre el arranque`;
    filas.push({ que: "seccion", fila: fila("sismo/borde-diametro", `Diámetro de los cercos de borde de una pantalla, ${donde}`, e.diametro / a.cercosBorde.diametro, `Ø${a.cercosBorde.diametro}`, `≥ Ø${e.diametro}`, `${art}, fig. 4.21`) });
    filas.push({ que: "seccion", fila: fila("sismo/borde-separacion", `Separación de los cercos de borde de una pantalla, ${donde}`, a.cercosBorde.separacion / e.separacion, `${a.cercosBorde.separacion} mm`, `≤ ${e.separacion.toFixed(0)} mm (t/3 y 10Ø)`, `${art}, fig. 4.21`) });
  }
  return filas;
}

/** El motivo por el que una pantalla sin cercos de borde queda pendiente. */
export const motivoCercosBorde = (muro: string): string => `La pantalla ${muro} pide cercos en los dos bordes de su parte baja (NCSE-02, art. 4.5.5, figura 4.21). Escríbalos en el armado del muro (cercosBorde).`;

// ─── Avisos ───────────────────────────────────────────────────────────────────────────────────────

/** Lo que no se comprueba del art. 4.5, o que no se sabe si toca (un sismo metido a mano). */
export function avisosSismo(q: Consultas): Diagnostico[] {
  const r = reglasSismo(q);
  if (r)
    return [
      {
        codigo: "comprobacion/sismo-nudos",
        severidad: "aviso",
        mensaje: `Con ${enG(r)} y μ = ${uno(r.mu).replace(",0", "")} se comprueban las reglas de armado de la NCSE-02 (art. 4.5) de pilares, vigas y pantallas. No se comprueban los nudos (la biela en su diagonal y el anclaje de las barras en ellos, art. 4.5.2 y 4.5.3), los dinteles que acoplan dos pantallas (figura 4.21) ni las de los forjados (art. 4.5.4).`,
      },
    ];
  if (!q.sismoCalculado && q.fisico.casos.some((c) => c.accion?.tipo === "E"))
    return [
      {
        codigo: "comprobacion/sismo-a-mano",
        severidad: "aviso",
        mensaje: "El sismo está metido a mano, sin la aceleración de cálculo ac: las reglas de armado de la NCSE-02 (art. 4.5), que dependen de ella, no se comprueban. Con el sismo del programa (acciones.sismo), sí.",
      },
    ];
  return [];
}
