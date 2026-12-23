/**
 * Probar otras secciones en una pieza de acero o de madera sin recalcular (`docs/fem3d/comprobaciones.md`
 * §8.59): cada candidata se comprueba con los esfuerzos del último cálculo.
 *
 * Los esfuerzos salen del modelo analítico calculado y la resistencia, de la sección del modelo físico:
 * unas consultas iguales con otro `fisico` dan la comprobación de la sección nueva con los esfuerzos de
 * siempre. Lo que no se sabe sin calcular es el reparto: en una estructura hiperestática cambia con la
 * rigidez, y el peso propio, con la sección. La flecha sí se corrige, por el cociente de E·Iy
 * (`comprobaciones/otraSeccion.ts`): es exacta en una viga isostática, sin lo que se deforma por cortante.
 */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { DatosArmado } from "../comprobaciones/armado.ts";
import type { Consultas } from "../compilador/consultas.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { probarSobre } from "../comprobaciones/otraSeccion.ts";
import type { Paso } from "../comprobaciones/pasos.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import { propiedadesSeccion, type DatosSeccion } from "../editor/gestores.ts";
import { modeloConSeccion, piezasConSuSeccion, seccionDePieza, seccionPilarEn, type PiezaSeccion } from "../editor/seccionPiezas.ts";
import { obraZapatasDe, pasosFichas, type FichaComprobacion, type FilaModulo } from "./comprobaciones.ts";
import type { Sesion } from "./sesion.ts";

type Resultado<T> = { valido: true; valor: T } | { valido: false; diagnosticos: Diagnostico[] };

export interface PedidoProbar {
  de: "pilares" | "vigas";
  /** La parte que se mira (su ficha vuelve con cada candidata). */
  clave: string;
  pieza: PiezaSeccion;
  /** También todas las demás piezas de su pestaña con la misma sección: cada candidata, con la peor de ellas. */
  todas?: boolean;
  secciones: DatosSeccion[];
  armado?: ArmadoProyecto;
  datos?: DatosArmado;
}

export interface SeccionProbada {
  /** El id con el que queda en el proyecto. */
  id: string;
  /** kg por metro de pieza. */
  peso: number;
  cumple: boolean;
  /** Queda algo sin comprobar (y nada de lo comprobado falla). */
  sinComprobar: boolean;
  aprovechamiento: number | null;
  /** La comprobación que manda y la parte en la que está. */
  manda?: FilaModulo;
  clave: string;
  /** Con resistencia al fuego pedida, si todas llegan (solas o protegidas). */
  incendio?: boolean;
  /** La ficha de la parte que se mira, con esta sección. */
  ficha: FichaComprobacion;
}

export interface DatosProbar {
  /** La sección con la que se calculó. */
  actual: string;
  /** Las piezas en las que se ha probado. */
  piezas: number;
  /** En el orden pedido; null, una que no se puede poner en estas piezas. */
  secciones: (SeccionProbada | null)[];
}

/** Las mismas consultas (los mismos esfuerzos) con otro modelo físico: el de las piezas con otra sección. */
export function consultasConModelo(q: Consultas, fisico: ModeloFisico): Consultas {
  const r = Object.create(q) as Consultas;
  Object.defineProperty(r, "fisico", { value: fisico });
  const pilares = new Map((fisico.pilares ?? []).map((p) => [p.id, p]));
  Object.defineProperty(r, "pilar", {
    value: (id: string) => {
      const x = q.pilar(id);
      const p = pilares.get(id);
      return x.valido && p ? { ...x, valor: x.valor.map((t) => ({ ...t, seccion: seccionPilarEn(p, t.planta) })) } : x;
    },
  });
  return r;
}

/** E·Iy (kN·m²) y el peso (kg/m) de una sección. */
export function rigidezYPeso(m: ModeloFisico, d: DatosSeccion): { EI: number; peso: number } | null {
  const s = m.materiales.some((x) => x.id === d.material) ? propiedadesSeccion(m, d) : null;
  return s && { EI: s.barra.E * s.barra.Iy, peso: (1000 * s.peso) / 9.80665 };
}

const falla = (codigo: string, mensaje: string): Resultado<never> => ({ valido: false, diagnosticos: [{ codigo, severidad: "error", mensaje }] });

export function* pasosProbar(s: Sesion, p: PedidoProbar): Generator<Paso, Resultado<DatosProbar>> {
  const q = s.q;
  if (!q) return falla("visor/sin-resultados", "No hay resultados de esta huella.");
  const m = q.fisico;
  const actual = seccionDePieza(m, p.pieza);
  const suya = m.secciones.find((x) => x.id === actual);
  const antes = suya && rigidezYPeso(m, suya);
  if (!actual || !antes) return falla("comprobacion/sin-seccion", `La pieza ${p.pieza.pieza} no tiene una sección que cambiar.`);
  const piezas = p.todas ? piezasConSuSeccion(m, p.pieza) : [p.pieza];
  const ids = [...new Set(piezas.map((x) => x.pieza))];
  // En un pilar cuentan sólo los tramos que cambian
  const suyas = p.de === "pilares" ? new Set(piezas.map((x) => `${x.pieza}/${x.planta}`)) : null;
  const secciones: DatosProbar["secciones"] = [];
  for (const d of p.secciones) {
    const con = modeloConSeccion(m, piezas, d);
    const nueva = con.ok ? rigidezYPeso(con.modelo, d) : null;
    if (!con.ok || !nueva) {
      secciones.push(null);
      continue;
    }
    const q2 = consultasConModelo(q, con.modelo);
    probarSobre(q2, { q, flecha: antes.EI / nueva.EI });
    const r = yield* pasosFichas(q2, p.de, ids, p.armado, p.datos, obraZapatasDe(s), secciones.length, p.secciones.length);
    if (!r.valido) return r;
    const partes = r.valor.filter((x) => x.origen !== "no-aplica" && (!suyas || suyas.has(x.clave)));
    const ficha = r.valor.find((x) => x.clave === p.clave);
    if (!ficha) return falla("visor/comprobacion", `No hay ninguna comprobación «${p.clave}».`);
    const peor = partes.reduce<FichaComprobacion>((a, b) => ((b.aprovechamiento ?? -1) > (a.aprovechamiento ?? -1) ? b : a), partes[0] ?? ficha);
    const conFuego = partes.filter((x) => x.incendio);
    secciones.push({
      id: con.id,
      peso: nueva.peso,
      cumple: partes.length > 0 && partes.every((x) => x.cumple),
      sinComprobar: partes.some((x) => x.pendientes.length > 0) && !partes.some((x) => x.fallan > 0),
      aprovechamiento: peor.aprovechamiento,
      ...(peor.manda ? { manda: peor.manda } : {}),
      clave: peor.clave,
      ...(conFuego.length ? { incendio: conFuego.every((x) => x.incendio!.estado === "cumple" || x.incendio!.estado === "protegida") } : {}),
      ficha,
    });
  }
  return { valido: true, valor: { actual, piezas: piezas.length, secciones } };
}
