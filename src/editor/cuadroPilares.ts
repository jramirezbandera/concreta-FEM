/**
 * Editar desde el cuadro de pilares (`docs/fem3d/comprobaciones.md` §8.60): lo que se escribe va a todos
 * los tramos elegidos en un solo paso. Puro: da el armado del proyecto (o la operación, si cambia la
 * sección); quien llama lo escribe.
 *
 * Como en el formulario de un tramo (§8.55), lo que se escribe, se pega o se iguala queda del usuario
 * (`fijas`), y «Proponer» lo respeta.
 */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import type { ArmadoTramoPilar } from "../comprobaciones/armado.ts";
import { armadoDeBorrador, borradorArmado, completar, estaFijo, fijar, fijarCambios, gruposArmado, leerArmado, ponerArmado, soltarTodo, vaciarSinPrimero, type GrupoArmado } from "./armadoBarras.ts";
import { operacionFila } from "./edicion.ts";
import { textoTramos, tramosPilar } from "./ficha.ts";
import { comoUna } from "./gestores.ts";
import type { Operacion } from "./operaciones.ts";
import { contexto, DEF_TABLAS, filaConValor } from "./tablas.ts";

/** Un tramo elegido en el cuadro. Sólo los de hormigón rectangulares o circulares llevan armado. */
export interface TramoElegido {
  clave: string;
  pilar: string;
  /** La planta de su cabeza. */
  planta: string;
  forma: "rectangular" | "circular" | null;
}

/** El texto de un campo cuando no es el mismo en todos los tramos. */
export const VARIOS = "varios";

const RECTANGULAR = gruposArmado({ tipo: "pilares" });
const CIRCULAR = gruposArmado({ tipo: "pilares", circular: true });
const gruposDe = (t: TramoElegido) => (t.forma === "circular" ? CIRCULAR : RECTANGULAR);
const parte = (t: TramoElegido) => ({ pieza: t.pilar, planta: t.planta, clave: t.clave });
const armables = (ts: readonly TramoElegido[]) => ts.filter((t) => t.forma !== null);
const leer = (a: ArmadoProyecto | undefined, t: TramoElegido) => leerArmado(a, "pilares", parte(t));

/** Los campos de los tramos elegidos: los del rectangular, los del circular o los de los dos. */
export function gruposElegidos(ts: readonly TramoElegido[]): GrupoArmado[] {
  const formas = new Set(armables(ts).map((t) => t.forma));
  if (formas.size < 2) return formas.has("circular") ? CIRCULAR : formas.size ? RECTANGULAR : [];
  // Los cercos son los mismos en las dos: una vez
  return [...RECTANGULAR.filter((g) => !g.ruta.startsWith("cercos")), ...CIRCULAR];
}

/** Lo que valen los campos en todos los tramos elegidos: el texto común o, si no coinciden, `VARIOS`. */
export function valoresComunes(a: ArmadoProyecto | undefined, ts: readonly TramoElegido[]): Record<string, string> {
  const r: Record<string, string> = {};
  for (const g of gruposElegidos(ts)) {
    const suyos = armables(ts).filter((t) => gruposDe(t).some((x) => x.ruta === g.ruta && x.titulo === g.titulo));
    const borradores = suyos.map((t) => borradorArmado(leer(a, t), [g]));
    for (const c of g.campos) {
      const vs = new Set(borradores.map((b) => b[c.ruta] ?? ""));
      r[c.ruta] = vs.size > 1 ? VARIOS : ([...vs][0] ?? "");
    }
  }
  return r;
}

/** ¿Es del usuario un grupo en todos los elegidos (true), en ninguno (false) o sólo en algunos (null)? */
export function fijoEnTodos(a: ArmadoProyecto | undefined, ts: readonly TramoElegido[], g: GrupoArmado): boolean | null {
  const vs = new Set(armables(ts).flatMap((t) => (gruposDe(t).some((x) => x.ruta === g.ruta && x.titulo === g.titulo) && leer(a, t) ? [estaFijo(leer(a, t), g) === true] : [])));
  return vs.size === 1 ? [...vs][0]! : null;
}

export type Edicion = { ok: true; armado: ArmadoProyecto; /** Los tramos que han cambiado. */ cambiados: string[] } | { ok: false; error: string };

/** Lo que se empieza a escribir en un tramo sin armado: el mínimo de una sección, para que un solo campo ya sea un armado. */
const DE_PARTIDA: Readonly<Record<string, string>> = { esquinas: "12", "anillo.n": "6", "anillo.diametro": "12", "cercos.diametro": "6", "cercos.separacion": "150" };

/**
 * Un campo escrito en todos los tramos elegidos. Los que no lo tienen (las esquinas de un circular) se
 * quedan como estaban; los demás campos de cada tramo, también: sólo cambia lo que se escribe.
 */
export function escribirCampo(a: ArmadoProyecto | undefined, ts: readonly TramoElegido[], ruta: string, valor: string): Edicion {
  let r: ArmadoProyecto = a ?? {};
  const cambiados: string[] = [];
  for (const t of armables(ts)) {
    const grupos = gruposDe(t);
    if (!grupos.some((g) => g.campos.some((c) => c.ruta === ruta))) continue;
    const previo = leer(r, t);
    let b = borradorArmado(previo, grupos);
    if (!previo) for (const g of grupos) for (const c of g.campos) if (!g.opcional && DE_PARTIDA[c.ruta]) b[c.ruta] = DE_PARTIDA[c.ruta]!;
    b = vaciarSinPrimero(grupos, completar(grupos, { ...b, [ruta]: valor.trim() }, ruta));
    const x = armadoDeBorrador(previo, grupos, b);
    if (!x.ok) return { ok: false, error: `${t.clave}: ${x.error}` };
    const nuevo = fijarCambios(previo, x.armado, grupos);
    if (JSON.stringify(nuevo) === JSON.stringify(previo ?? {})) continue;
    r = ponerArmado(r, "pilares", parte(t), nuevo);
    cambiados.push(t.clave);
  }
  return { ok: true, armado: r, cambiados };
}

/**
 * El armado de un tramo, entero, en otros (pegar, igualar): el longitudinal y los cercos, como del
 * usuario. Un armado de anillo sólo va a un circular, y al revés: los demás se saltan y se dicen.
 */
export function pegarArmado(a: ArmadoProyecto | undefined, ts: readonly TramoElegido[], origen: ArmadoTramoPilar): { armado: ArmadoProyecto; cambiados: string[]; saltados: string[] } {
  let r: ArmadoProyecto = a ?? {};
  const [cambiados, saltados]: [string[], string[]] = [[], []];
  const { fijas: _f, ...limpio } = origen;
  for (const t of ts) {
    if (t.forma === null || (t.forma === "circular") !== !!origen.anillo) {
      saltados.push(t.clave);
      continue;
    }
    const grupos = gruposDe(t);
    const previo = leer(r, t);
    const nuevo = grupos.reduce<Record<string, unknown>>((x, g) => (g.campos.some((c) => borradorArmado(limpio, [g])[c.ruta]) ? fijar(x, g, true) : x), JSON.parse(JSON.stringify({ ...limpio, ...(previo?.fijas ? { fijas: previo.fijas } : {}) })) as Record<string, unknown>);
    // Los grupos que quita también son decisión suya: sin intermedias porque el otro no las tenía
    const con = fijarCambios(previo, nuevo, grupos);
    if (JSON.stringify(con) === JSON.stringify(previo ?? {})) continue;
    r = ponerArmado(r, "pilares", parte(t), con);
    cambiados.push(t.clave);
  }
  return { armado: r, cambiados, saltados };
}

/** Un grupo, o todo lo de los elegidos (sin `g`), fijado o suelto. */
export function fijarEnElegidos(a: ArmadoProyecto | undefined, ts: readonly TramoElegido[], si: boolean, g?: GrupoArmado): ArmadoProyecto {
  let r: ArmadoProyecto = a ?? {};
  for (const t of armables(ts)) {
    const previo = leer(r, t);
    if (!previo) continue;
    const suyos = gruposDe(t).filter((x) => !g || (x.ruta === g.ruta && x.titulo === g.titulo));
    if (!suyos.length) continue;
    r = ponerArmado(r, "pilares", parte(t), !si && !g ? soltarTodo(previo, suyos) : suyos.reduce((x, y) => fijar(x, y, si), previo));
  }
  return r;
}

/** Los elegidos, sin armado. */
export function quitarDeElegidos(a: ArmadoProyecto | undefined, ts: readonly TramoElegido[]): ArmadoProyecto {
  return armables(ts).reduce<ArmadoProyecto>((r, t) => (leer(r, t) ? ponerArmado(r, "pilares", parte(t), null) : r), a ?? {});
}

/**
 * La operación que pone una sección en los tramos elegidos (la celda `tramos` de cada pilar), en un paso.
 * null si ya la tienen todos. Cambia el modelo: hay que volver a calcular.
 */
export function seccionEnElegidos(m: ModeloFisico, ts: readonly TramoElegido[], seccion: string): { ok: true; operacion: Operacion | null } | { ok: false; error: string } {
  const ctx = contexto(m);
  const def = DEF_TABLAS.pilares;
  const porPilar = new Map<string, string[]>();
  for (const t of ts) porPilar.set(t.pilar, [...(porPilar.get(t.pilar) ?? []), t.planta]);
  const ops: Operacion[] = [];
  for (const [id, plantas] of porPilar) {
    const p = m.pilares?.find((x) => x.id === id);
    if (!p) continue;
    const fila = def.fila(p as never, ctx);
    const tr = tramosPilar(fila, ctx);
    if (!tr) return { ok: false, error: `Los tramos de ${id} no se leen: revíselos en Modelo.` };
    // Todo el pilar con la misma: es la del pilar, sin excepciones por tramo
    const cambios = Object.fromEntries(plantas.map((x) => [x, seccion]));
    const todo = tr.tramos.every((x) => (cambios[x.cabeza] ?? x.seccion) === seccion);
    const nueva = todo ? filaConValor(def, filaConValor(def, fila, "seccion", seccion), "tramos", textoTramos(tr, seccion, Object.fromEntries(tr.tramos.map((x) => [x.cabeza, seccion])))) : filaConValor(def, fila, "tramos", textoTramos(tr, (fila.seccion ?? "").trim(), cambios));
    if (nueva.seccion === fila.seccion && nueva.tramos === fila.tramos) continue;
    const op = operacionFila(m, "pilares", id, nueva);
    if (!op.ok) return { ok: false, error: op.errores.map((e) => e.mensaje).join(" · ") };
    ops.push(op.operacion);
  }
  return { ok: true, operacion: ops.length ? comoUna(ops) : null };
}
