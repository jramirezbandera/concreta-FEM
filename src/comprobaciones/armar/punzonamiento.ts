/**
 * Fase CO4 (`docs/fem3d/comprobaciones.md` §8.7): proponer la armadura de punzonamiento de una losa
 * junto a un pilar.
 *
 * Como en lo demás, proponer es elegir de una tabla y el juez es la comprobación
 * (`comprobarPunzonamiento`: el módulo de punzonamiento de Concreta). Determinista.
 *
 *  1. Sin armadura de punzonamiento: si no falla nada, no se propone ninguna.
 *  2. Si falla sólo lo que arreglan unos cercos (vEd > vRd,c), los primeros de la tabla con los que no
 *     falla ninguna fila.
 *  3. Si falla lo que los cercos no arreglan (vRd,max en la cara del pilar, la cuantía mínima de la
 *     losa, el ábaco) o ninguno de la tabla basta (vRd,cs no pasa de 1,5·vRd,c), no hay propuesta: hay
 *     que cambiar la sección (el canto, el pilar, el ábaco) o la armadura de flexión de la losa.
 *
 * La tabla: cercos verticales de Ø8, Ø10 o Ø12, con 2 a 8 ramas por cara del pilar, en perímetros
 * cada 200, 150, 125, 100 o 75 mm; de menos a más acero por metro radial (a igual acero, los más
 * separados y los de menos ramas). Las ramas de más hacen falta en los perímetros lejanos, donde la
 * separación tangencial (≤ 2·d) pide más ramas que la resistencia (F24).
 *
 * Un pilar de acero sin placa (fase PA): se propone también la placa. Hasta 150 mm de vuelo, la menor con la
 * que basta la losa sin cercos, con el menor espesor que aguanta su presión; si ninguna, la menor con la
 * que bastan unos cercos; y después, lo mismo con las mayores. La placa escrita se respeta.
 */
import { areaBarra, type ArmaduraPunzonamiento, type PlacaPunzonamiento } from "../armado.ts";
import { comprobarPunzonamiento, type ArmadoPunzonamiento, type ComprobacionPunzonamiento } from "../comprobar/punzonamiento.ts";
import type { DemandaPunzonamiento } from "../demandas/punzonamiento.ts";
import { ESPESORES_PLACA, ladosPlaca } from "../placas.ts";

export const DIAMETROS_PUNZONAMIENTO = [8, 10, 12] as const;
export const RAMAS_PUNZONAMIENTO = [2, 3, 4, 5, 6, 8] as const;
export const SEPARACIONES_PUNZONAMIENTO = [200, 150, 125, 100, 75] as const;

export function tablaPunzonamiento(): ArmaduraPunzonamiento[] {
  return DIAMETROS_PUNZONAMIENTO.flatMap((diametro) => RAMAS_PUNZONAMIENTO.flatMap((ramas) => SEPARACIONES_PUNZONAMIENTO.map((separacion) => ({ diametro, ramas, separacion }))))
    .map((c, i) => ({ c, i, a: (c.ramas * areaBarra(c.diametro)) / c.separacion }))
    .sort((p, q) => p.a - q.a || q.c.separacion - p.c.separacion || p.c.ramas - q.c.ramas || p.i - q.i)
    .map((x) => x.c);
}

export interface PropuestaPunzonamiento {
  /** null: no hace falta (si `comprobacion.cumple`) o no hay propuesta (`motivo`). */
  armadura: ArmaduraPunzonamiento | null;
  /** La placa propuesta para un pilar de acero que no la tenía. */
  placa?: PlacaPunzonamiento;
  /** La comprobación con lo propuesto (o sin armadura). */
  comprobacion: ComprobacionPunzonamiento;
  /** Armaduras probadas (0: basta sin ella). */
  probados: number;
  /** Por qué no hay propuesta. */
  motivo?: string;
}

/** Propone la armadura de punzonamiento con el armado de la losa dado (`a.cercos` no cuenta). */
export function proponerPunzonamiento(D: DemandaPunzonamiento, a: ArmadoPunzonamiento): PropuestaPunzonamiento {
  const { cercos: _c, ...sin } = a;
  const c0 = comprobarPunzonamiento(D, sin);
  if (!c0.faltaPlaca) return proponerCercos(D, sin, c0);
  // La placa: de cada tamaño, el menor espesor que la aguanta
  const perfiles = [D.areas.inferior?.perfil, D.areas.superior?.perfil].flatMap((p) => (p && !p.asimetrico && p.grado ? [p] : []));
  let mayor: PlacaPunzonamiento | null = null;
  let probados = 0;
  let ultima: PropuestaPunzonamiento | null = null;
  // Las de vuelo habitual, sin cercos y con ellos; después, las grandes
  for (const grande of [false, true]) {
    const valen: { placa: PlacaPunzonamiento; c: ComprobacionPunzonamiento }[] = [];
    for (const { a: la, b: lb, grande: g } of ladosPlaca(perfiles)) {
      if (g !== grande) continue;
      for (const t of ESPESORES_PLACA) {
        const placa = { a: la, b: lb, t };
        const c = comprobarPunzonamiento(D, { ...sin, placa });
        probados++;
        if (c.cumple) return { armadura: null, placa, comprobacion: c, probados };
        if (c.filas.some((f) => f.estado === "fail" && f.grupo === "placa")) continue;
        valen.push({ placa, c });
        break;
      }
    }
    for (const { placa, c } of valen) {
      const p = proponerCercos(D, { ...sin, placa }, c);
      probados += p.probados;
      if (p.comprobacion.cumple) return { ...p, placa, probados };
      ultima = p;
      mayor = placa;
    }
  }
  if (!mayor) return { armadura: null, comprobacion: c0, probados, motivo: `ninguna placa de hasta ${ESPESORES_PLACA[ESPESORES_PLACA.length - 1]} mm aguanta la presión de la losa sobre el pilar de acero` };
  return { armadura: null, comprobacion: ultima!.comprobacion, probados, motivo: `ni con una placa de ${mayor.a} × ${mayor.b} × ${mayor.t} mm: ${ultima!.motivo ?? "no cumple"}` };
}

/** La armadura de punzonamiento con el área cargada dada (`sin`, sin cercos; `c0`, lo que sale sin ella). */
function proponerCercos(D: DemandaPunzonamiento, sin: ArmadoPunzonamiento, c0: ComprobacionPunzonamiento): PropuestaPunzonamiento {
  if (c0.cumple) return { armadura: null, comprobacion: c0, probados: 0 };
  const fallan = c0.filas.filter((f) => f.estado === "fail");
  if (c0.pendientes.length) return { armadura: null, comprobacion: c0, probados: 0, motivo: c0.pendientes.map((p) => p.motivo).join("; ") };
  const ajenas = fallan.filter((f) => f.grupo !== "cercos");
  const soporte = D.punta ? "espesor del muro" : "pilar";
  const junto = D.punta ? "a la punta del muro" : "al pilar";
  const texto = (g: string) => (g === "placa" ? "no basta la placa del pilar de acero: hay que cambiar sus lados, su espesor o su cruceta" : g === "losa" ? `falta armadura de flexión en la losa junto ${junto} (cuantía mínima)` : `no basta la sección: hay que aumentar el canto de la losa, el ${soporte} o el ábaco`);
  // (el ábaco puede fallar sólo por uout: con cercos sigue fallando, y se dice abajo)
  const fijas = ajenas.filter((f) => !f.id.endsWith("/abaco-uout"));
  if (fijas.length) return { armadura: null, comprobacion: c0, probados: 0, motivo: [...new Set(fijas.map((f) => texto(f.grupo)))].join("; ") };
  let probados = 0;
  let ultima = c0;
  for (const cercos of tablaPunzonamiento()) {
    probados++;
    const c = comprobarPunzonamiento(D, { ...sin, cercos });
    ultima = c;
    if (c.cumple) return { armadura: cercos, comprobacion: c, probados };
    // Lo que los cercos no arreglan ya no va a cambiar con más cercos
    if (c.filas.some((f) => f.estado === "fail" && f.grupo !== "cercos" && !f.id.endsWith("/punz-sr-max"))) break;
  }
  const quedan = ultima.filas.filter((f) => f.estado === "fail");
  const motivo = quedan.some((f) => f.id.endsWith("/abaco-uout"))
    ? "con armadura de punzonamiento, el perímetro a partir del que ya no hace falta se sale del ábaco: hay que agrandar el ábaco"
    : `ninguna armadura de la tabla basta (con cercos, la resistencia no pasa de 1,5 veces la de la losa sin ellos): hay que aumentar el canto de la losa, el ${soporte}, el ábaco o la armadura de flexión`;
  return { armadura: null, comprobacion: c0, probados, motivo };
}
