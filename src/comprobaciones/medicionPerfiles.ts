/**
 * Fase PL, PL8 (`docs/fem3d/planos.md` §23): las piezas de acero y de madera de la obra, una a una con su largo, y
 * sus sumas por sección. Es una medición del modelo, sin calcular nada.
 *
 * - **El largo va a ejes:** entre los puntos en que la pieza está dibujada, por su longitud real en una inclinada. No
 *   descuenta el canto de las piezas a las que llega ni añade cortes, empalmes ni piezas de unión.
 * - **Un pilar** es una pieza por cada sección que lleva, de planta a planta.
 * - **Una viga o una barra,** una pieza como esté dibujada, aunque pase por varios apoyos.
 * - **Las viguetas** de un forjado salen de la compilación (`q`): sin ella no se saben sus largos, y se dice.
 *
 * Una sección escrita por sus propiedades (`general`) no es ningún perfil: suele ser un brazo rígido del cálculo. No se
 * mide, y se dice.
 *
 * El peso del acero, con 7850 kg/m³; la madera, por su volumen. Puro.
 */
import { compilarSeccion } from "../compilador/secciones.ts";
import type { Consultas } from "../compilador/consultas.ts";
import { cotasPlantas } from "../compilador/cotas.ts";
import type { ModeloFisico, Seccion, Vec2 } from "../compilador/fisico.ts";
import { inclinacionFisico, puntosBarraInclinada } from "../compilador/inclinacion.ts";
import { ejeSeccion } from "../compilador/puntoFijo.ts";
import { materialDePano, seccionDePano } from "../compilador/vigueta.ts";
import { viguetasDe } from "./viguetas.ts";

/** La densidad con la que se pesa el acero, kg/m³ (UNE-EN 1991-1-1, tabla A.4). */
export const DENSIDAD_ACERO = 7850;
/** El largo comercial de un perfil o de una pieza de madera laminada, m: más allá hay que empalmar. */
export const LARGO_COMERCIAL = 12;

export type ClasePieza = "pilares" | "vigas" | "viguetas" | "barras";

export interface PiezaPerfil {
  id: string;
  clase: ClasePieza;
  seccion: Seccion;
  material: string;
  /** m, a ejes. */
  largo: number;
}

/** Las piezas de acero y de madera; los forjados cuyas viguetas no se pueden medir, y las piezas sin perfil. */
export function piezasPerfil(f: ModeloFisico, q?: Consultas): { piezas: PiezaPerfil[]; sinMedir: string[]; sinPerfil: PiezaPerfil[] } {
  const tipo = new Map(f.materiales.map((m) => [m.id, m.tipo]));
  const secciones = new Map(f.secciones.map((s) => [s.id, s]));
  const cotas = cotasPlantas(f.plantas);
  const indice = new Map(f.plantas.map((p, i) => [p.id, i]));
  const inc = inclinacionFisico(f);
  const piezas: PiezaPerfil[] = [];
  const sinPerfil: PiezaPerfil[] = [];
  const poner = (id: string, clase: ClasePieza, s: Seccion | undefined, largo: number) => {
    const t = s && tipo.get(s.material);
    if (s && (t === "acero" || t === "madera") && largo > 1e-6) (s.forma === "general" ? sinPerfil : piezas).push({ id, clase, seccion: s, material: s.material, largo });
  };
  for (const p of f.pilares ?? []) {
    const [k0, k1] = [indice.get(p.desde), indice.get(p.hasta)];
    if (k0 === undefined || k1 === undefined) continue;
    const tramos: { s: Seccion | undefined; largo: number }[] = [];
    // (las plantas van de arriba abajo)
    for (let k = k0 - 1; k >= k1; k--) {
      const s = secciones.get(p.tramos?.find((t) => t.planta === f.plantas[k]!.id)?.seccion ?? p.seccion);
      const e = ejeSeccion(p, s);
      const cabeza = (cotas[k] ?? NaN) + (k === k1 ? inc.subida(k, e[0], e[1]) : 0);
      const alto = cabeza - (cotas[k + 1] ?? NaN);
      if (!Number.isFinite(alto)) continue;
      const u = tramos[tramos.length - 1];
      if (u?.s === s && u) u.largo += alto;
      else tramos.push({ s, largo: alto });
    }
    for (const t of tramos) poner(p.id, "pilares", t.s, t.largo);
  }
  for (const v of f.vigas ?? []) {
    let largo = 0;
    for (let i = 0; i + 1 < v.puntos.length; i++) {
      const ps = inc.partirViga(v, v.puntos[i] as Vec2, v.puntos[i + 1] as Vec2);
      for (let j = 0; j + 1 < ps.length; j++) largo += Math.hypot(ps[j + 1]!.p[0] - ps[j]!.p[0], ps[j + 1]!.p[1] - ps[j]!.p[1], ps[j + 1]!.dz - ps[j]!.dz);
    }
    poner(v.id, "vigas", secciones.get(v.seccion), largo);
  }
  for (const b of f.barras ?? []) {
    const AB = puntosBarraInclinada(f.plantas, b, inc);
    if (AB) poner(b.id, "barras", secciones.get(b.seccion), Math.hypot(AB[1][0] - AB[0][0], AB[1][1] - AB[0][1], AB[1][2] - AB[0][2]));
  }
  const sinMedir: string[] = [];
  for (const p of f.panos ?? []) {
    const t = materialDePano(f, p)?.tipo;
    if (p.chapa || (t !== "acero" && t !== "madera")) continue;
    const ids = q ? viguetasDe(q, p.id) : [];
    if (!ids.length) sinMedir.push(p.id);
    for (const id of ids) {
      const bs = q!.mapeo.piezas[id];
      const ultima = bs?.[bs.length - 1];
      if (ultima !== undefined) poner(id, "viguetas", seccionDePano(f, p), q!.mapeo.barras[ultima]!.s[3]);
    }
  }
  return { piezas, sinMedir, sinPerfil };
}

export interface GrupoPerfil {
  /** Las que tienen la misma sección y el mismo largo (al cm). */
  ids: string[];
  clase: ClasePieza;
  largo: number;
  total: number;
}
export interface ResumenPerfil {
  /** Cómo se llama la sección en el plano. */
  nombre: string;
  seccion: Seccion;
  /** m². */
  area: number;
  clases: ClasePieza[];
  n: number;
  /** m. */
  largo: number;
  /** kg, sólo en acero; m³, sólo en madera. */
  kg?: number;
  m3?: number;
  grupos: GrupoPerfil[];
}
export interface MaterialPerfiles {
  material: string;
  tipo: "acero" | "madera";
  secciones: ResumenPerfil[];
}

const CLASES: readonly ClasePieza[] = ["pilares", "vigas", "viguetas", "barras"];
const natural = (a: string, b: string) => a.localeCompare(b, "es", { numeric: true });

/** Las piezas, por material y sección, con sus sumas. `nombre`: el de cada sección (dos con el mismo son una). */
export function resumenPerfiles(f: ModeloFisico, piezas: readonly PiezaPerfil[], nombre: (s: Seccion) => string): MaterialPerfiles[] {
  const r: MaterialPerfiles[] = [];
  for (const m of f.materiales) {
    if (m.tipo !== "acero" && m.tipo !== "madera") continue;
    const suyas = piezas.filter((p) => p.material === m.id);
    if (!suyas.length) continue;
    const de = new Map<string, PiezaPerfil[]>();
    for (const p of suyas) de.set(nombre(p.seccion), [...(de.get(nombre(p.seccion)) ?? []), p]);
    r.push({
      material: m.id,
      tipo: m.tipo,
      secciones: [...de].sort((a, b) => natural(a[0], b[0])).map(([n, ps]): ResumenPerfil => {
        const area = compilarSeccion(ps[0]!.seccion, m, false).barra.A;
        const largo = ps.reduce((s, p) => s + p.largo, 0);
        const grupos = new Map<string, GrupoPerfil>();
        for (const p of ps) {
          const clave = `${CLASES.indexOf(p.clase)} ${Math.round(100 * p.largo)}`;
          const g = grupos.get(clave) ?? { ids: [], clase: p.clase, largo: Math.round(100 * p.largo) / 100, total: 0 };
          g.ids.push(p.id);
          g.total += p.largo;
          grupos.set(clave, g);
        }
        return {
          nombre: n,
          seccion: ps[0]!.seccion,
          area,
          clases: CLASES.filter((c) => ps.some((p) => p.clase === c)),
          n: ps.length,
          largo,
          ...(m.tipo === "acero" ? { kg: area * largo * DENSIDAD_ACERO } : { m3: area * largo }),
          grupos: [...grupos.values()].map((g) => ({ ...g, ids: g.ids.sort(natural) })).sort((a, b) => CLASES.indexOf(a.clase) - CLASES.indexOf(b.clase) || b.largo - a.largo),
        };
      }),
    });
  }
  return r;
}

/** Unos nombres en su orden, con los seguidos resumidos: «CO1 a CO10, DU1-1 y P3». */
export function nombresSeguidos(ids: readonly string[]): string {
  const partes: { pre: string; a: number; b: number }[] = [];
  const trozos: ({ pre: string; a: number; b: number } | string)[] = [];
  for (const id of [...new Set(ids)].sort(natural)) {
    const m = /^(.*?)(\d+)$/.exec(id);
    const u = partes[partes.length - 1];
    // (un número con ceros delante no se resume: «V01» no es «V1»)
    if (!m || String(Number(m[2])) !== m[2]) trozos.push(id);
    else if (u && u === trozos[trozos.length - 1] && u.pre === m[1] && u.b + 1 === Number(m[2])) u.b++;
    else {
      const x = { pre: m[1]!, a: Number(m[2]), b: Number(m[2]) };
      partes.push(x);
      trozos.push(x);
    }
  }
  const t = trozos.flatMap((x) => (typeof x === "string" ? [x] : x.b - x.a >= 2 ? [`${x.pre}${x.a} a ${x.pre}${x.b}`] : Array.from({ length: x.b - x.a + 1 }, (_, i) => `${x.pre}${x.a + i}`)));
  return t.length > 1 ? `${t.slice(0, -1).join(", ")} y ${t[t.length - 1]}` : (t[0] ?? "");
}
