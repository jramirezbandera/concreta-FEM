/**
 * CO5-j en el editor (`docs/fem3d/comprobaciones.md` §8.36): las vigas de cimentación en Modelo.
 *
 * Como las zapatas, no están en el modelo: son `armado.vigasCimentacion.<id>` = `{ de, a, b?, h?,
 * material?, armado? }`, entre los pilares de dos zapatas. Es **centradora** la que la zapata de `de`
 * tiene en sus `centradoras` (se lleva su excentricidad); las demás, de **atado**. Aquí está lo que el
 * editor necesita para ponerlas, cambiarlas y dibujarlas sin las comprobaciones:
 *
 * - su id de selección, `<id>/VC` (no están en ninguna tabla);
 * - su geometría desde el modelo: de eje a eje de los pilares, y su banda de cara a cara de las
 *   zapatas (las del proyecto; sin medidas, su contorno provisional), con su ancho o, sin sección, uno
 *   provisional;
 * - la viga nueva entre dos pilares: si une una zapata de medianera o de esquina que aún no tiene
 *   todas sus centradoras con otro pilar, es su centradora (se apunta en la zapata, en el mismo paso);
 * - las operaciones: un `armado` con las vigas (y las zapatas) cambiadas, en un paso de deshacer.
 *
 * Puro: sin IO.
 */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { ANGULO_CENTRADORA } from "../comprobaciones/comprobar/zapatas.ts";
import { erroresVigaCimentacion, salida, textoVigaCimentacion, vigaEntre, type VigaCimentacion, type Zapata } from "../comprobaciones/armado.ts";
import type { Operacion } from "./operaciones.ts";
import { DATOS_MICROPILOTES } from "../comprobaciones/armadoEncepados.ts";
import { dibujoEncepado } from "./encepados.ts";
import { contornoDibujo, geometriaZapata, idZapata, motivoSinZapata, pilarCimentado } from "./zapatas.ts";
import { idZapataCorrida, muroCimentado, vuelosDibujo } from "./zapatasCorridas.ts";
import { salidaCentradora } from "../comprobaciones/corridasEnCalculo.ts";

export { textoVigaCimentacion, vigaEntre };
export type { VigaCimentacion };

const SUFIJO = "/VC";

/** El ancho con el que se dibuja una viga sin sección, m. */
export const ANCHO_PROVISIONAL = 0.4;

/** El canto con el que se dibuja una viga sin sección (el de una zapata sin medidas), m. */
export const CANTO_PROVISIONAL = 0.5;

/**
 * Lo que un plano de alzado ve de una viga que va de `e0` a `e1` (sus caras, en planta) con ancho `b`:
 * su largo si va por el plano (los dos extremos a menos de `prof` de él), su ancho si lo cruza, o
 * null. `u` y `w`, la coordenada a lo largo del plano y la distancia a él.
 */
export function cortePlano(e0: readonly number[], e1: readonly number[], b: number, u: (p: readonly number[]) => number, w: (p: readonly number[]) => number, prof: number): [number, number] | null {
  const [wa, wb] = [w(e0), w(e1)];
  const [ua, ub] = [u(e0), u(e1)];
  if (Math.abs(wa) <= prof + b / 2 && Math.abs(wb) <= prof + b / 2) return [Math.min(ua, ub), Math.max(ua, ub)];
  if (wa > 0 === wb > 0) return null;
  const uc = ua + ((ub - ua) * wa) / (wa - wb);
  return [uc - b / 2, uc + b / 2];
}

/** Los dos extremos de la banda de una viga, en su eje (las caras de las zapatas); null si no queda nada entre ellas. */
export function extremosBanda(g: Pick<GeometriaVigaCimentacion, "banda">): [Vec2, Vec2] | null {
  const c = g.banda;
  if (c.length !== 4) return null;
  return [
    [(c[0]![0] + c[3]![0]) / 2, (c[0]![1] + c[3]![1]) / 2],
    [(c[1]![0] + c[2]![0]) / 2, (c[1]![1] + c[2]![1]) / 2],
  ];
}

/** El id de selección de una viga de cimentación. */
export const idVigaCimentacion = (id: string): string => `${id}${SUFIJO}`;

/** La viga de un id de selección (si está en el proyecto), o null. */
export function leerIdVigaCimentacion(armado: ArmadoProyecto | undefined, id: string): string | null {
  if (!id.endsWith(SUFIJO)) return null;
  const v = id.slice(0, -SUFIJO.length);
  return armado?.vigasCimentacion?.[v] ? v : null;
}

/** ¿Es la viga la centradora de la zapata de su `de`? */
/**
 * La zapata excéntrica de una viga centradora y el pilar al que va: la que la declara en sus
 * `centradoras`, en cualquiera de los dos sentidos (la comprobación las empareja así); null si es de atado.
 */
export function sentidoCentradora(armado: ArmadoProyecto | undefined, v: Pick<VigaCimentacion, "de" | "a">): [string, string] | null {
  if (armado?.zapatas?.[v.de]?.centradoras?.includes(v.a)) return [v.de, v.a];
  if (armado?.zapatas?.[v.a]?.centradoras?.includes(v.de)) return [v.a, v.de];
  return null;
}

export const esCentradora = (armado: ArmadoProyecto | undefined, v: Pick<VigaCimentacion, "de" | "a">): boolean => sentidoCentradora(armado, v) !== null;

/** «Viga centradora de P1 a P5», «viga de atado entre P4 y P5». */
export const nombreVigaCimentacion = (armado: ArmadoProyecto | undefined, v: Pick<VigaCimentacion, "de" | "a">): string => {
  const s = sentidoCentradora(armado, v);
  return s ? `viga centradora de ${s[0]} a ${s[1]}` : `viga de atado entre ${v.de} y ${v.a}`;
};

export interface GeometriaVigaCimentacion {
  /** El id del proyecto; sin él, una centradora que una zapata declara y no tiene viga. */
  id?: string;
  /** De un pilar o, si es la centradora de una zapata corrida (`corrida`), de su muro. */
  de: string;
  a: string;
  corrida?: true;
  centradora: boolean;
  /** La planta de la base de sus pilares (la cara superior de las zapatas). */
  planta: string;
  /** De eje a eje de los pilares, m. */
  eje: [Vec2, Vec2];
  /** Lo que queda entre las caras de las zapatas (0 si se tocan o se pisan), m. */
  libre: number;
  luz: number;
  /** Del eje de cada pilar a la cara de su zapata: hacia la viga y hacia fuera, m. */
  caras: [number, number];
  fuera: [number, number];
  /** Su rectángulo en planta, de cara a cara de las zapatas (vacío si no queda nada entre ellas). */
  banda: Vec2[];
  /** El ancho dibujado, m; `provisional`, si la viga no tiene sección. */
  b: number;
  /** Su canto, si lo tiene escrito, m. */
  h?: number;
  provisional: boolean;
}

/** Del eje de un pilar a la cara de su zapata, o de su encepado (con la perforación de la obra, si se da), en una dirección, m. */
function caraCimentacion(armado: ArmadoProyecto | undefined, g: NonNullable<ReturnType<typeof geometriaZapata>>, pilar: string, dir: [number, number], perforacion: number): number {
  const [z, e] = [armado?.zapatas?.[pilar], armado?.encepados?.[pilar]];
  if (e) return salida(dibujoEncepado(g, e, { perforacion, ...(armado!.micropilote ? { micropilote: armado!.micropilote } : {}) }).contorno, g.punto, dir);
  return z ? salida(contornoDibujo(g, z).contorno, g.punto, dir) : 0;
}

/**
 * MU4: las centradoras de la zapata corrida de un muro, perpendiculares a él, del eje del muro al del pilar
 * interior (van en `armado.zapatasCorridas.<muro>.centradoras`, con su sección y su armado; no son de
 * `vigasCimentacion`). Sin ellas dibujadas, el plano enseñaba una zapata excéntrica sin nada que la equilibre.
 */
export function centradorasCorridas(m: ModeloFisico, armado: ArmadoProyecto | undefined, perforacion: number = DATOS_MICROPILOTES.perforacion): GeometriaVigaCimentacion[] {
  const r: GeometriaVigaCimentacion[] = [];
  for (const id of Object.keys(armado?.zapatasCorridas ?? {}).sort()) {
    const z = armado!.zapatasCorridas![id]!;
    const w = (m.muros ?? []).find((x) => x.id === id);
    if (!w || z.comun || !z.centradoras || !muroCimentado(m, w)) continue;
    const { vuelos } = vuelosDibujo(w, z);
    for (const a of Object.keys(z.centradoras).sort()) {
      const ga = geometriaZapata(m, a);
      const s = ga && ga.planta === w.desde ? salidaCentradora(w, ga.punto) : null;
      if (!ga || !s || !(s.luz > 1e-6)) continue;
      const v = z.centradoras[a]!;
      const d: [number, number] = [(ga.punto[0] - s.S[0]) / s.luz, (ga.punto[1] - s.S[1]) / s.luz];
      const [izquierda, derecha] = vuelos[s.tramo]!;
      const haciaViga = w.espesor / 2 + (s.lado > 0 ? derecha : izquierda);
      const haciaFuera = w.espesor / 2 + (s.lado > 0 ? izquierda : derecha);
      const s1 = s.luz - caraCimentacion(armado, ga, a, [-d[0], -d[1]], perforacion);
      const b = v.b ?? ANCHO_PROVISIONAL;
      const en = (x: number, k: 1 | -1): Vec2 => [s.S[0] + d[0] * x - (k * d[1] * b) / 2, s.S[1] + d[1] * x + (k * d[0] * b) / 2];
      r.push({
        de: id,
        a,
        corrida: true,
        centradora: true,
        planta: w.desde,
        eje: [s.S, ga.punto],
        luz: s.luz,
        libre: Math.max(0, s1 - haciaViga),
        caras: [haciaViga, s.luz - s1],
        fuera: [haciaFuera, caraCimentacion(armado, ga, a, d, perforacion)],
        banda: s1 > haciaViga + 1e-6 ? [en(haciaViga, -1), en(s1, -1), en(s1, 1), en(haciaViga, 1)] : [],
        b,
        ...(v.h !== undefined ? { h: v.h } : {}),
        provisional: v.b === undefined,
      });
    }
  }
  return r;
}

/** Lo que se elige al pinchar una viga de cimentación dibujada: ella o, si no está en el proyecto como tal, la zapata de la que es centradora. */
export const objetoVigaCimentacion = (v: Pick<GeometriaVigaCimentacion, "id" | "de" | "corrida">): string => (v.id !== undefined ? idVigaCimentacion(v.id) : v.corrida ? idZapataCorrida(v.de) : idZapata(v.de));

/** La geometría de una viga entre dos pilares, con las zapatas del proyecto (null si alguno no tiene base o no están en la misma planta). */
export function geometriaEntre(m: ModeloFisico, armado: ArmadoProyecto | undefined, v: Pick<VigaCimentacion, "de" | "a" | "b">, id?: string, perforacion: number = DATOS_MICROPILOTES.perforacion): GeometriaVigaCimentacion | null {
  const [gd, ga] = [geometriaZapata(m, v.de), geometriaZapata(m, v.a)];
  if (!gd || !ga || gd.planta !== ga.planta) return null;
  const [p, q] = [gd.punto, ga.punto];
  const luz = Math.hypot(q[0] - p[0], q[1] - p[1]);
  if (!(luz > 1e-6)) return null;
  const d: [number, number] = [(q[0] - p[0]) / luz, (q[1] - p[1]) / luz];
  const cara = (g: typeof gd, pilar: string, dir: [number, number]): number => caraCimentacion(armado, g, pilar, dir, perforacion);
  const [s0, s1] = [cara(gd, v.de, d), luz - cara(ga, v.a, [-d[0], -d[1]])];
  const b = v.b ?? ANCHO_PROVISIONAL;
  const n: Vec2 = [(-d[1] * b) / 2, (d[0] * b) / 2];
  const en = (s: number, k: 1 | -1): Vec2 => [p[0] + d[0] * s + k * n[0], p[1] + d[1] * s + k * n[1]];
  return {
    ...(id !== undefined ? { id } : {}),
    de: v.de,
    a: v.a,
    centradora: esCentradora(armado, v),
    planta: gd.planta,
    eje: [p, q],
    luz,
    libre: Math.max(0, s1 - s0),
    caras: [s0, luz - s1],
    fuera: [cara(gd, v.de, [-d[0], -d[1]]), cara(ga, v.a, d)],
    banda: s1 > s0 + 1e-6 ? [en(s0, -1), en(s1, -1), en(s1, 1), en(s0, 1)] : [],
    b,
    provisional: v.b === undefined,
  };
}

/** La geometría de una viga del proyecto. */
export function geometriaVigaCimentacion(m: ModeloFisico, armado: ArmadoProyecto | undefined, id: string, perforacion?: number): GeometriaVigaCimentacion | null {
  const v = armado?.vigasCimentacion?.[id];
  return v ? geometriaEntre(m, armado, v, id, perforacion) : null;
}

/**
 * Las vigas de cimentación que se dibujan: las del proyecto y, sin id, las centradoras que una zapata
 * declara y aún no tienen viga (se comprueban igual: su sección y su armado los propone Comprobación), y las
 * de las zapatas corridas de los muros.
 */
export function vigasCimentacionDibujo(m: ModeloFisico, armado: ArmadoProyecto | undefined, perforacion?: number): GeometriaVigaCimentacion[] {
  const r: GeometriaVigaCimentacion[] = [];
  const vigas = armado?.vigasCimentacion ?? {};
  for (const id of Object.keys(vigas).sort()) {
    const g = geometriaEntre(m, armado, vigas[id]!, id, perforacion);
    if (g) r.push(vigas[id]!.h !== undefined ? { ...g, h: vigas[id]!.h } : g);
  }
  for (const e of Object.keys(armado?.zapatas ?? {}).sort())
    for (const i of armado!.zapatas![e]?.centradoras ?? []) {
      if (vigaEntre(vigas, e, i)) continue;
      const g = geometriaEntre(m, armado, { de: e, a: i }, undefined, perforacion);
      if (g) r.push(g);
    }
  r.push(...centradorasCorridas(m, armado, perforacion));
  return r;
}

/** El primer id libre: «VC1», «VC2»… */
export function idNuevoVigaCimentacion(armado: ArmadoProyecto | undefined): string {
  for (let n = 1; ; n++) if (!armado?.vigasCimentacion?.[`VC${n}`]) return `VC${n}`;
}

/** El bloque `armado` con las vigas de cimentación (y, si se dan, las zapatas) cambiadas; null quita. */
export function operacionVigasCimentacion(armado: ArmadoProyecto | undefined, cambios: Readonly<Record<string, VigaCimentacion | null>>, zapatas: Readonly<Record<string, Zapata | null>> = {}): Operacion {
  const vs: Record<string, VigaCimentacion> = { ...(armado?.vigasCimentacion ?? {}) };
  for (const [id, v] of Object.entries(cambios)) {
    if (v) vs[id] = v;
    else delete vs[id];
  }
  const zs: Record<string, Zapata> = { ...(armado?.zapatas ?? {}) };
  for (const [p, z] of Object.entries(zapatas)) {
    if (z) zs[p] = z;
    else delete zs[p];
  }
  const { vigasCimentacion: _v, zapatas: _z, ...resto } = armado ?? {};
  const nuevo: ArmadoProyecto = { ...resto, ...(Object.keys(zs).length ? { zapatas: zs } : {}), ...(Object.keys(vs).length ? { vigasCimentacion: vs } : {}) };
  return { op: "armado", armado: Object.keys(nuevo).length ? nuevo : null };
}

/** Lo que se pone con la herramienta. */
export interface PlantillaVigaCimentacion {
  /** Con la sección dada (si no, la propone Comprobación). */
  seccion?: { b: number; h: number };
  /** Si une una zapata de medianera o de esquina con otro pilar, es su centradora (por defecto, sí). */
  centradora?: boolean;
}

/**
 * ¿Le falta a la zapata del pilar `de` alguna centradora (una por lindero), y la viga hacia el pilar `a`
 * va hacia el interior en perpendicular a alguno de sus linderos (a ≤ `ANGULO_CENTRADORA`, lo que la
 * comprobación le da al módulo)? Si no, la viga es de atado: antes se marcaba centradora sin mirar la
 * dirección, y la comprobación la dejaba pendiente.
 */
function admiteCentradora(m: ModeloFisico, z: Zapata | undefined, de: string, a: string): boolean {
  if (!z?.linderos?.length || (z.centradoras?.length ?? 0) >= z.linderos.length) return false;
  const [g, h] = [geometriaZapata(m, de), geometriaZapata(m, a)];
  if (!g || !h) return false;
  const t = (g.giro * Math.PI) / 180;
  const [gx, gy] = [h.punto[0] - g.punto[0], h.punto[1] - g.punto[1]];
  // En los ejes de la zapata
  const [dx, dy] = [Math.cos(t) * gx + Math.sin(t) * gy, -Math.sin(t) * gx + Math.cos(t) * gy];
  return z.linderos.some((l) => {
    // La normal hacia el interior de un lindero «−x» es +x
    const s = l[0] === "-" ? 1 : -1;
    const [n, o] = l[1] === "x" ? [s * dx, dy] : [s * dy, dx];
    return n > 0 && (Math.atan2(Math.abs(o), n) * 180) / Math.PI <= ANGULO_CENTRADORA;
  });
}

export type VigaNueva = { ok: true; operacion: Operacion; id: string; viga: VigaCimentacion; centradora: boolean } | { ok: false; mensaje: string };

/**
 * La viga de cimentación entre los pilares `p` y `q` (en ese orden de clic). Es centradora, de la
 * zapata que ya la declara o de la primera de las dos que es de medianera o de esquina y aún admite
 * una; si no, de atado.
 */
export function vigaCimentacionNueva(m: ModeloFisico, armado: ArmadoProyecto | undefined, p: string, q: string, t: PlantillaVigaCimentacion = {}): VigaNueva {
  if (p === q) return { ok: false, mensaje: "La viga une dos pilares distintos." };
  for (const id of [p, q]) {
    const x = (m.pilares ?? []).find((y) => y.id === id);
    if (!x) return { ok: false, mensaje: `No hay ningún pilar ${id}.` };
    const motivo = motivoSinZapata(m, x);
    if (motivo || !pilarCimentado(m, x)) return { ok: false, mensaje: motivo ?? `${id} no llega a la cimentación.` };
  }
  if (!geometriaEntre(m, armado, { de: p, a: q })) return { ok: false, mensaje: `${p} y ${q} no arrancan en la misma planta (o la sección de su base no es rectangular, circular ni un perfil de acero).` };
  const hay = vigaEntre(armado?.vigasCimentacion, p, q);
  if (hay) return { ok: false, mensaje: `Ya hay una viga de cimentación entre ${p} y ${q} (${hay[0]}): elíjala (con Elegir) para cambiarla.` };
  const zs = armado?.zapatas ?? {};
  // La que ya la declara; si no, la primera excéntrica que admite otra
  const declarada = zs[p]?.centradoras?.includes(q) ? p : zs[q]?.centradoras?.includes(p) ? q : null;
  const nueva = declarada || t.centradora === false ? null : admiteCentradora(m, zs[p], p, q) ? p : admiteCentradora(m, zs[q], q, p) ? q : null;
  const de = declarada ?? nueva ?? p;
  const a = de === p ? q : p;
  const viga: VigaCimentacion = { de, a, ...(t.seccion ? { b: t.seccion.b, h: t.seccion.h } : {}) };
  const e = erroresVigaCimentacion(viga);
  if (e.length) return { ok: false, mensaje: `${e[0]![0]!.toUpperCase()}${e[0]!.slice(1)}.` };
  const id = idNuevoVigaCimentacion(armado);
  const zapatas = nueva ? { [nueva]: { ...zs[nueva]!, centradoras: [...(zs[nueva]!.centradoras ?? []), a] } } : {};
  return { ok: true, operacion: operacionVigasCimentacion(armado, { [id]: viga }, zapatas), id, viga, centradora: !!(declarada ?? nueva) };
}

/** Quita las vigas `ids` del proyecto; las centradoras dejan de serlo en su zapata. */
export function quitarVigasCimentacion(armado: ArmadoProyecto | undefined, ids: readonly string[]): Operacion {
  const zapatas: Record<string, Zapata> = {};
  for (const id of ids) {
    const v = armado?.vigasCimentacion?.[id];
    if (!v) continue;
    const z = zapatas[v.de] ?? armado?.zapatas?.[v.de];
    if (!z?.centradoras?.includes(v.a)) continue;
    const { centradoras, ...resto } = z;
    const quedan = centradoras.filter((x) => x !== v.a);
    zapatas[v.de] = { ...resto, ...(quedan.length ? { centradoras: quedan } : {}) };
  }
  return operacionVigasCimentacion(armado, Object.fromEntries(ids.map((id) => [id, null])), zapatas);
}

/** Cambia una viga con lo de un formulario (lo que no vale, en palabras). */
export function vigaCimentacionCambiada(v: VigaCimentacion, cambio: Partial<VigaCimentacion>): { ok: true; viga: VigaCimentacion } | { ok: false; mensaje: string } {
  const n: VigaCimentacion = { ...v, ...cambio };
  for (const k of Object.keys(n) as (keyof VigaCimentacion)[]) if (n[k] === undefined) delete n[k];
  // Sin sección no hay armado (es de esa sección)
  if (n.b === undefined) delete n.armado;
  const e = erroresVigaCimentacion(n);
  return e.length ? { ok: false, mensaje: `${e[0]![0]!.toUpperCase()}${e[0]!.slice(1)}.` } : { ok: true, viga: n };
}

/**
 * Hace de una viga la centradora de la zapata de uno de sus pilares (`de`: pasa a ser su `de`), o de
 * atado (`de` null): se apunta o se borra en `centradoras` de la zapata, en el mismo paso.
 */
export function ponerCentradora(armado: ArmadoProyecto | undefined, id: string, de: string | null): { ok: true; operacion: Operacion } | { ok: false; mensaje: string } {
  const v = armado?.vigasCimentacion?.[id];
  if (!v) return { ok: false, mensaje: `No hay ninguna viga de cimentación ${id}.` };
  const zs = armado?.zapatas ?? {};
  const zapatas: Record<string, Zapata> = {};
  const sin = (p: string, otro: string) => {
    const z = zapatas[p] ?? zs[p];
    if (!z?.centradoras?.includes(otro)) return;
    const { centradoras, ...resto } = z;
    const quedan = centradoras.filter((x) => x !== otro);
    zapatas[p] = { ...resto, ...(quedan.length ? { centradoras: quedan } : {}) };
  };
  sin(v.de, v.a);
  sin(v.a, v.de);
  if (de === null) return { ok: true, operacion: operacionVigasCimentacion(armado, {}, zapatas) };
  if (de !== v.de && de !== v.a) return { ok: false, mensaje: `${de} no es un extremo de ${id}.` };
  const a = de === v.de ? v.a : v.de;
  const z = zapatas[de] ?? zs[de];
  if (!z?.linderos?.length) return { ok: false, mensaje: `La zapata de ${de} no es de medianera ni de esquina: no necesita viga centradora.` };
  if ((z.centradoras?.length ?? 0) >= z.linderos.length) return { ok: false, mensaje: `La zapata de ${de} ya tiene ${z.linderos.length === 1 ? "su viga centradora" : "sus dos vigas centradoras"} (a ${z.centradoras!.join(" y ")}).` };
  zapatas[de] = { ...z, centradoras: [...(z.centradoras ?? []), a] };
  return { ok: true, operacion: operacionVigasCimentacion(armado, { [id]: { ...v, de, a } }, zapatas) };
}

/** «centradora · 0,40 × 0,60» o «de atado · sin sección (la propone Comprobación)». */
export function resumenVigaCimentacion(armado: ArmadoProyecto | undefined, v: VigaCimentacion): string {
  return `${esCentradora(armado, v) ? "centradora" : "de atado"}${v.b !== undefined ? ` · ${textoVigaCimentacion({ de: v.de, a: v.a, b: v.b, h: v.h })}` : " · sin sección (la propone Comprobación)"}`;
}
