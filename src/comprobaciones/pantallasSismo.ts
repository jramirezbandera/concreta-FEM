/**
 * D1: qué muros se comprueban con las reglas de armado de la NCSE-02 para las «pantallas de
 * rigidización» (art. 4.5.5, `sismoArmado.ts`). La norma no fija el límite con un muro de sótano:
 *
 *  - **En automático** es pantalla el muro que no contiene tierras y el que sigue por encima del terreno:
 *    tiene alguna planta más arriba de la última con empuje, o lo continúa otro muro en al menos la
 *    mitad de su largo. No lo es el que recibe tierras hasta su cabeza y acaba ahí.
 *  - **El ingeniero manda:** `armado.muros.<id>.pantalla`, sí o no.
 *
 * Sólo decide el armado mínimo: el muro está en el cálculo, y se comprueba con sus esfuerzos del sismo,
 * igual en los dos casos. Puro: sin IO.
 */
import { cotasPlantas } from "../compilador/cotas.ts";
import type { ModeloFisico, Muro } from "../compilador/fisico.ts";

export interface PantallaAutomatica {
  /** Lo que le toca sin que el ingeniero diga nada. */
  automatica: boolean;
  /** Por qué, en una frase. */
  motivo: string;
  /** Recibe un empuje de tierras o de agua. */
  tierras: boolean;
}

/** El muro que lo continúa hacia arriba tiene que cubrir al menos esta parte de su largo. */
const PARTE_CONTINUA = 0.5;

/** El largo del eje de `a` que va por encima del eje de `b` (paralelos y a menos de medio espesor de cada uno), m. */
function largoComun(a: Muro, b: Muro): number {
  const holgura = (a.espesor + b.espesor) / 2;
  let suma = 0;
  for (let i = 0; i + 1 < a.puntos.length; i++) {
    const [p, q] = [a.puntos[i]!, a.puntos[i + 1]!];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (!(l > 1e-9)) continue;
    const u = [(q[0] - p[0]) / l, (q[1] - p[1]) / l] as const;
    const trozos: [number, number][] = [];
    for (let j = 0; j + 1 < b.puntos.length; j++) {
      const local = [b.puntos[j]!, b.puntos[j + 1]!].map((x) => [(x[0] - p[0]) * u[0] + (x[1] - p[1]) * u[1], (x[1] - p[1]) * u[0] - (x[0] - p[0]) * u[1]] as const);
      const [r, s] = [local[0]!, local[1]!];
      const lb = Math.hypot(s[0] - r[0], s[1] - r[1]);
      if (!(lb > 1e-9) || Math.abs(s[1] - r[1]) > 0.09 * lb || Math.max(Math.abs(r[1]), Math.abs(s[1])) > holgura) continue;
      const t: [number, number] = [Math.max(0, Math.min(r[0], s[0])), Math.min(l, Math.max(r[0], s[0]))];
      if (t[1] > t[0]) trozos.push(t);
    }
    trozos.sort((x, y) => x[0] - y[0]);
    let hasta = 0;
    for (const [t0, t1] of trozos) {
      suma += Math.max(0, t1 - Math.max(t0, hasta));
      hasta = Math.max(hasta, t1);
    }
  }
  return suma;
}

/** Lo que le toca en automático al muro `id`, y por qué. */
export function pantallaAutomatica(f: Pick<ModeloFisico, "plantas"> & { readonly muros?: ModeloFisico["muros"] | undefined; readonly cargas?: ModeloFisico["cargas"] | undefined }, id: string): PantallaAutomatica {
  const muro = (f.muros ?? []).find((w) => w.id === id);
  const empujes = (f.cargas ?? []).flatMap((c) => (c.tipo === "empuje" && c.muro === id && (c.p0 !== 0 || c.p1 !== 0) ? [c] : []));
  if (!muro || !empujes.length) return { automatica: true, tierras: false, motivo: "No contiene tierras: rigidiza el edificio." };
  const ids = f.plantas.map((p) => p.id);
  const cotas = cotasPlantas(f.plantas);
  const [ka, kb] = [ids.indexOf(muro.hasta), ids.indexOf(muro.desde)];
  // Las plantas del muro cuyo tramo de debajo empieza donde ya no llega el terreno
  const terreno = Math.max(...empujes.map((c) => Math.max(c.z0, c.z1)));
  let encima = 0;
  for (let k = ka; k < kb; k++) if ((cotas[k + 1] ?? NaN) - (cotas[kb] ?? NaN) >= terreno - 0.05) encima++;
  if (encima) return { automatica: true, tierras: true, motivo: `Contiene tierras, pero sigue ${encima} planta${encima > 1 ? "s" : ""} por encima del terreno.` };
  const largo = muro.puntos.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - muro.puntos[i]![0], p[1] - muro.puntos[i]![1]), 0);
  const arriba = (f.muros ?? []).filter((w) => w.id !== id && ids.indexOf(w.hasta) < ka && ids.indexOf(w.desde) >= ka).map((w) => ({ id: w.id, l: largoComun(muro, w) })).filter((x) => x.l > 1e-6);
  if (arriba.reduce((s, x) => s + x.l, 0) >= PARTE_CONTINUA * largo) return { automatica: true, tierras: true, motivo: `Contiene tierras, pero lo continúa${arriba.length > 1 ? "n" : ""} por encima ${arriba.map((x) => x.id).join(", ")}.` };
  const resto = arriba.length ? ` Encima sólo ${arriba.length > 1 ? "siguen" : "sigue"} ${arriba.map((x) => x.id).join(", ")}, en menos de la mitad de su largo.` : "";
  return { automatica: false, tierras: true, motivo: `Sólo es muro de sótano: contiene tierras y acaba donde acaba el terreno.${resto}` };
}
