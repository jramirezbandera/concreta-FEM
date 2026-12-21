// Anchor-plate rebar reference tables.
// Barras corrugadas según Código Estructural (RD 470/2021) Anejo 19 §3.2.
// Grados B400S / B500S, diámetros ISO.

export type RebarGrade = 'B400S' | 'B500S';
export type RebarDiam  = 8 | 10 | 12 | 16 | 20 | 25 | 32;

/** Anclaje en el extremo empotrado de la barra (transferencia al hormigón).
 *  Ortogonal a cómo la barra se une a la placa (ver TopConnection).
 *  - prolongacion_recta : barra recta, anclada por adherencia CE Anejo 19 §8.4.4.
 *  - patilla            : doblado 90° (α1=0.7 si cd > 3·φ, si no 1.0).
 *  - gancho             : doblado ≥135° (mismo α1 condicional).
 *  - arandela_tuerca    : cabeza ensanchada (arandela + tuerca) al fondo,
 *                         transfiere por aplastamiento — pull-out EN 1992-4 §7.2.1.5. */
export type BottomAnchorage =
  | 'prolongacion_recta'
  | 'patilla'
  | 'gancho'
  | 'arandela_tuerca';

/** Conexión de la barra con la placa base (detalle constructivo superior).
 *  Ortogonal al anclaje inferior. La soldadura barra-placa no se comprueba
 *  (decisión de proyecto); la tuerca sí cuenta: la barra va roscada y la
 *  tracción y el cortante se toman con el área de la rosca (REBAR_THREAD).
 *  - soldada         : barra soldada directamente al lado superior de la placa.
 *  - tuerca_arandela : barra pasante por taladro con tuerca + arandela arriba. */
export type TopConnection = 'soldada' | 'tuerca_arandela';

/** Yield (fyk) and ultimate (fuk) tensile strength per grade [MPa].
 *  CE Anejo 19 §3.2 (barras corrugadas). fuk = ft característico. */
export const REBAR_GRADES: Record<RebarGrade, { fyk: number; fuk: number }> = {
  B400S: { fyk: 400, fuk: 440 },
  B500S: { fyk: 500, fuk: 550 },
};

/** Nominal area As [mm²] per nominal diameter. As = π·d²/4. */
export const REBAR_AREAS: Record<RebarDiam, { As: number }> = {
  8:  { As:  50.27 },
  10: { As:  78.54 },
  12: { As: 113.10 },
  16: { As: 201.06 },
  20: { As: 314.16 },
  25: { As: 490.87 },
  32: { As: 804.25 },
};

/** Rosca que admite cada barra y su área resistente a tracción As [mm²]
 *  (rosca métrica de paso grueso, UNE-EN ISO 898-1, tabla 4). La rosca se
 *  talla sobre la barra, así que no puede ser mayor que ella: la Ø25 lleva
 *  M24 y la Ø32, M30 (no hay M25 ni M32 en la serie de paso grueso).
 *  CE Anejo 26 tabla A26.3.3: la resistencia a tracción de un perno es
 *  k2·fub·As/γM2 con el área de la ROSCA, y en cortante también si el plano
 *  de corte la atraviesa. */
export const REBAR_THREAD: Record<RebarDiam, { metrica: string; As: number }> = {
  8:  { metrica: 'M8',  As:  36.6 },
  10: { metrica: 'M10', As:  58.0 },
  12: { metrica: 'M12', As:  84.3 },
  16: { metrica: 'M16', As: 157 },
  20: { metrica: 'M20', As: 245 },
  25: { metrica: 'M24', As: 353 },
  32: { metrica: 'M30', As: 561 },
};

export const AVAILABLE_REBAR_DIAMS:  RebarDiam[]  = [8, 10, 12, 16, 20, 25, 32];
export const AVAILABLE_REBAR_GRADES: RebarGrade[] = ['B400S', 'B500S'];

export const AVAILABLE_BOTTOM_ANCHORAGES: BottomAnchorage[] = [
  'prolongacion_recta',
  'patilla',
  'gancho',
  'arandela_tuerca',
];

export const AVAILABLE_TOP_CONNECTIONS: TopConnection[] = [
  'soldada',
  'tuerca_arandela',
];

export const BOTTOM_ANCHORAGE_LABEL: Record<BottomAnchorage, string> = {
  prolongacion_recta: 'Prolongación recta',
  patilla:            'Patilla 90°',
  gancho:             'Gancho ≥135°',
  arandela_tuerca:    'Arandela + tuerca (cabeza)',
};

export const TOP_CONNECTION_LABEL: Record<TopConnection, string> = {
  soldada:         'Soldada a placa',
  tuerca_arandela: 'Tuerca + arandela',
};

export function getRebarStrengths(grade: RebarGrade) {
  return REBAR_GRADES[grade];
}

export function getRebarAreas(diam: RebarDiam) {
  return REBAR_AREAS[diam];
}

/** Bearing area Ah [mm²] of a washer+nut head on the rebar.
 *  Ah = (OD² − d²)·π/4  (annular bearing area around the bar). */
export function washerBearingArea(diam: number, washerOd: number): number {
  const d = Math.max(0, diam);
  const D = Math.max(d, washerOd);
  return (D * D - d * d) * Math.PI / 4;
}

/** Anchorage length factor α1 per CE Anejo 19 §8.4.4 Tab 8.2 for straight / hook.
 *  Rectas → α1=1.0. Patilla/gancho en tracción → α1=0.7 sólo si cd > 3·φ,
 *  en otro caso α1=1.0.
 *
 *  cd [mm] es la menor de: recubrimiento lateral y semi-separación entre
 *  barras (ver EC2 Fig. 8.3). φ es el diámetro nominal de la barra [mm]. */
export function anchorageAlpha1(kind: BottomAnchorage, cd: number, diam: number): number {
  switch (kind) {
    case 'patilla':
    case 'gancho':
      return cd > 3 * diam ? 0.7 : 1.0;
    default:
      return 1.0;
  }
}

/** Anchorage length factor α2 per CE Anejo 19 §8.4.4 tabla A19.8.2.
 *  Reducción continua por recubrimiento, con 0.7 ≤ α2 ≤ 1.0:
 *    prolongación recta:  α2 = 1 − 0.15·(cd − φ)/φ
 *    patilla / gancho:    α2 = 1 − 0.15·(cd − 3φ)/φ
 *  La barra doblada ya aprovecha el recubrimiento en α1 (0,7 si cd > 3φ):
 *  α2 sólo descuenta lo que pasa de 3φ. Hasta el 2026-11 se usaba la fórmula
 *  de barra recta también en patilla y gancho: con cd = 3φ daba α2 = 0,70 en
 *  vez de 1,00 y la longitud salía un 30 % corta.
 *  Más recubrimiento = mejor confinamiento = menos longitud de anclaje. */
export function anchorageAlpha2(kind: BottomAnchorage, cd: number, diam: number): number {
  const base = kind === 'patilla' || kind === 'gancho' ? 3 * diam : diam;
  const ratio = (cd - base) / Math.max(diam, 1e-6);
  return Math.max(0.7, Math.min(1.0, 1 - 0.15 * ratio));
}

/** ¿Lleva la barra rosca? Arriba, con tuerca + arandela sobre la placa
 *  (la rosca atraviesa la placa y el plano de corte); abajo, con arandela +
 *  tuerca como cabeza de anclaje. Soldada arriba y anclada por adherencia
 *  abajo, la barra no tiene rosca. */
export function barraRoscada(top: TopConnection, bottom: BottomAnchorage): { alguna: boolean; enCorte: boolean } {
  const arriba = top === 'tuerca_arandela';
  return { alguna: arriba || bottom === 'arandela_tuerca', enCorte: arriba };
}

/** Does this bottom anchorage transfer load by bond (needs lbd per CE Anejo 19 §8.4.4)? */
export function needsBondAnchorage(kind: BottomAnchorage): boolean {
  return kind === 'prolongacion_recta' || kind === 'patilla' || kind === 'gancho';
}

/** Does this bottom anchorage transfer load by bearing (pull-out EN 1992-4 §7.2.1.5)? */
export function needsPullout(kind: BottomAnchorage): boolean {
  return kind === 'arandela_tuerca';
}
