/**
 * Operaciones del editor (V2a, `docs/fem3d/visor.md` §6.1): cada cambio que hace el ingeniero en
 * la interfaz (escribir en una celda, pegar una tabla, copiar a otras plantas, borrar…) es una
 * operación que toma un `Proyecto` y devuelve el proyecto nuevo, sin tocar el anterior (copia sólo
 * lo que cambia). Deshacer es volver al proyecto anterior (`historial.ts`), así que devuelve los
 * mismos bytes.
 *
 * Reglas (criterio 2 de V2a):
 * - el proyecto que sale pasa siempre `comprobarProyecto` (el esquema); si no, la operación no se
 *   aplica y se dice por qué;
 * - los ids son únicos en todo el modelo, y las referencias de lo que se crea o se cambia apuntan a
 *   un objeto que existe y de la colección que toca;
 * - renombrar un id cambia todas sus referencias;
 * - borrar algo que otro usa no se hace sin decir qué hacer con lo que lo usa: borrarlo también
 *   (`dependientes: "borrar"`) o pasarlo a otro id (`dependientes: { reasignar }`). Así no queda
 *   ninguna referencia rota.
 *
 * Lo que sólo ve el compilador (un pilar fuera de las losas, una viga suelta…) sí se aplica: es un
 * diagnóstico de `compilar`, no un error de edición.
 *
 * Puro: sin IO, sin React ni DOM.
 */
import { comprobarArmado, limpiarArmado, seguirAcero, seguirLosas, seguirMuros, seguirPilares, seguirVigas, seguirZapatas, type ArmadoProyecto } from "../agente/armaduraBase.ts";
import { comprobarPlanos, limpiarPlanos, type PlanosProyecto } from "../planos/datos.ts";
import { comprobarObra, limpiarObra, seguirIncendioObra, seguirMateriales, type ObraProyecto } from "../agente/obra.ts";
import { comprobarProyecto, type PlantillaDxf, type Proyecto, type VistaGuardada } from "../agente/proyecto.ts";
import { materialesQueNoValen } from "../compilador/materialesPieza.ts";
import { impideMaterial } from "./gestores.ts";
import type { AccionesEdificio, ModeloFisico, OpcionesCompilacion } from "../compilador/fisico.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import { conValor, indiceIds, lista, referenciasDe, usos, type Coleccion, type Objeto, type Uso } from "./referencias.ts";
import { renumerar, type Renumerable } from "./renumerar.ts";

export type Operacion =
  /** Crea un objeto al final de su colección, o antes del objeto `antesDe` (las plantas y los casos tienen orden). */
  | { op: "crear"; coleccion: Coleccion; objeto: Objeto; antesDe?: string | null }
  /** Sustituye el objeto `id` por `objeto`; si cambia el id, cambia también todas sus referencias. */
  | { op: "cambiar"; coleccion: Coleccion; id: string; objeto: Objeto }
  /**
   * Pasa el objeto `id` de la lista `de` a la `coleccion` como `objeto` (al final): un forjado que
   * cambia de tipo, de losa a paño unidireccional o al revés. Sus cargas de superficie lo siguen
   * (`losa` ↔ `pano`); si cambia el id, cambian todas sus referencias.
   */
  | { op: "convertir"; de: Coleccion; coleccion: Coleccion; id: string; objeto: Objeto }
  /** Borra unos objetos; si otros los usan, `dependientes` dice qué hacer con ellos. */
  | { op: "borrar"; ids: readonly string[]; dependientes?: "borrar" | { reasignar: Readonly<Record<string, string>> } }
  /** Lleva el objeto `id` antes de `antesDe` (al final con null). */
  | { op: "mover"; coleccion: Coleccion; id: string; antesDe: string | null }
  /** Ids cortos por su posición en planta, como en CYPECAD, y la lista de pilares en ese orden (`renumerar.ts`); por defecto, de pilares, vigas, losas, paños y muros. */
  | { op: "renumerar"; colecciones?: readonly Renumerable[]; /** M-15: también las plantas numeradas. */ plantas?: boolean }
  /** Nombre y descripción del proyecto (no entran en la huella). */
  | { op: "datos"; nombre?: string; descripcion?: string }
  /** I3: la lista de vistas guardadas, entera (no entra en la huella). Los nombres, no vacíos y sin repetir. */
  | { op: "vistas"; vistas: readonly VistaGuardada[] }
  /** AB: la armadura base de las losas, entera (no entra en la huella). Valores ≥ 0 y losas del modelo. */
  | { op: "armado"; armado: ArmadoProyecto | null }
  /** V2c-4: la lista de plantillas DXF, entera (no entra en la huella). Los nombres, no vacíos y sin repetir. */
  | { op: "plantillas"; plantillas: readonly PlantillaDxf[] }
  /** VS4: las acciones del programa (viento y sismo), enteras; null o vacías, ninguna. Entran en la huella: lo que no vale lo dice el compilador. */
  | { op: "acciones"; acciones: AccionesEdificio | null }
  /** DO: los datos de la obra (uso y materiales por defecto), enteros; null o vacíos, ninguno. No entran en la huella. Los materiales, del modelo. */
  | { op: "obra"; obra: ObraProyecto | null }
  /** PL: los datos de los planos (`planos`); null, ninguno. */
  | { op: "planos"; planos: PlanosProyecto | null }
  /** Varias operaciones como una sola: o entran todas o ninguna (y se deshacen de una vez). */
  | { op: "lote"; operaciones: readonly Operacion[] };

export type Aplicacion =
  | { ok: true; proyecto: Proyecto }
  /** `usos`: con `editor/en-uso`, quién usa lo que se quería borrar (para preguntar qué hacer). */
  | { ok: false; errores: Diagnostico[]; usos?: Uso[] };

const error = (codigo: string, mensaje: string, objetos: string[] = [], detalles?: Record<string, unknown>): Diagnostico => ({ codigo, severidad: "error", mensaje, ...(objetos.length ? { ids: objetos } : {}), ...(detalles ? { detalles } : {}) });

const NOMBRES: Record<Coleccion, string> = {
  plantas: "planta",
  materiales: "material",
  secciones: "sección",
  pilares: "pilar",
  vigas: "viga",
  barras: "barra",
  apoyos: "apoyo",
  casos: "caso",
  cargas: "carga",
  losas: "losa",
  apoyosLineales: "apoyo lineal",
  bandas: "banda",
  muros: "muro",
  panos: "forjado",
  faldones: "faldón",
  fachadas: "fachada",
  escaleras: "escalera",
  ejes: "eje",
};
export const nombreColeccion = (c: Coleccion): string => NOMBRES[c];

const conLista = (m: ModeloFisico, c: Coleccion, l: readonly Objeto[]): ModeloFisico => ({ ...m, [c]: l }) as ModeloFisico;

type DatosProyecto = Partial<Pick<Proyecto, "nombre" | "descripcion" | "vistas" | "armado" | "plantillas" | "obra" | "planos">>;
type Paso = { ok: true; modelo: ModeloFisico; proyecto?: DatosProyecto } | { ok: false; errores: Diagnostico[]; usos?: Uso[] };

/** Las referencias de `o` que no apuntan a un objeto de su colección. */
function referenciasMalas(m: ModeloFisico, c: Coleccion, o: Objeto, extra?: Map<string, Coleccion>): Diagnostico[] {
  const idx = indiceIds(m);
  const r: Diagnostico[] = [];
  for (const x of referenciasDe(c, o)) {
    const d = extra?.get(x.id) ?? idx.get(x.id)?.coleccion;
    if (d === x.destino || (d !== undefined && x.oEn?.includes(d))) continue;
    r.push(
      error(
        "editor/referencia",
        d === undefined
          ? `${nombreColeccion(c)} ${o.id}: no hay ningún objeto «${x.id}» (${x.ruta.join(".")} tiene que ser un id de ${nombreColeccion(x.destino)}).`
          : `${nombreColeccion(c)} ${o.id}: «${x.id}» es un id de ${nombreColeccion(d)}, y ${x.ruta.join(".")} tiene que serlo de ${nombreColeccion(x.destino)}.`,
        [o.id],
        { campo: x.ruta.join(".") },
      ),
    );
  }
  return r;
}

function idValido(id: unknown): string | null {
  if (typeof id !== "string" || id.trim() === "") return "el id no puede estar vacío";
  if (id !== id.trim()) return "el id no puede empezar ni acabar con espacios";
  return null;
}

function crear(m: ModeloFisico, o: Extract<Operacion, { op: "crear" }>): Paso {
  const mal = idValido(o.objeto.id);
  if (mal) return { ok: false, errores: [error("editor/id", `Nueva ${nombreColeccion(o.coleccion)}: ${mal}.`)] };
  const ya = indiceIds(m).get(o.objeto.id);
  if (ya) return { ok: false, errores: [error("editor/id-repetido", `El id «${o.objeto.id}» ya es de ${nombreColeccion(ya.coleccion)}: los ids son únicos en todo el modelo.`, [o.objeto.id])] };
  const malas = referenciasMalas(m, o.coleccion, o.objeto, new Map([[o.objeto.id, o.coleccion]]));
  if (malas.length) return { ok: false, errores: malas };
  const l = [...lista(m, o.coleccion)];
  if (o.antesDe === undefined || o.antesDe === null) l.push(o.objeto);
  else {
    const i = l.findIndex((x) => x.id === o.antesDe);
    if (i < 0) return { ok: false, errores: [error("editor/no-existe", `No hay ninguna ${nombreColeccion(o.coleccion)} «${o.antesDe}» delante de la que crear.`)] };
    l.splice(i, 0, o.objeto);
  }
  return { ok: true, modelo: conLista(m, o.coleccion, l) };
}

/** Cambia el id `viejo` por `nuevo` en todas las referencias del modelo. */
function renombrarReferencias(m: ModeloFisico, viejo: string, nuevo: string): ModeloFisico {
  let r = m;
  for (const c of Object.keys(NOMBRES) as Coleccion[]) {
    const l = lista(r, c);
    let cambio = false;
    const n = l.map((o) => {
      let x = o;
      for (const ref of referenciasDe(c, o))
        if (ref.id === viejo) {
          x = conValor(x, ref.ruta, nuevo);
          cambio = true;
        }
      return x;
    });
    if (cambio) r = conLista(r, c, n);
  }
  return r;
}

function cambiar(m: ModeloFisico, o: Extract<Operacion, { op: "cambiar" }>): Paso {
  const l = lista(m, o.coleccion);
  const i = l.findIndex((x) => x.id === o.id);
  if (i < 0) return { ok: false, errores: [error("editor/no-existe", `No hay ninguna ${nombreColeccion(o.coleccion)} «${o.id}».`, [o.id])] };
  const nuevo = o.objeto.id;
  const mal = idValido(nuevo);
  if (mal) return { ok: false, errores: [error("editor/id", `${nombreColeccion(o.coleccion)} ${o.id}: ${mal}.`, [o.id])] };
  if (nuevo !== o.id) {
    const ya = indiceIds(m).get(nuevo);
    if (ya) return { ok: false, errores: [error("editor/id-repetido", `El id «${nuevo}» ya es de ${nombreColeccion(ya.coleccion)}: los ids son únicos en todo el modelo.`, [o.id])] };
  }
  const n = [...l];
  n[i] = o.objeto;
  let r = conLista(m, o.coleccion, n);
  if (nuevo !== o.id) r = renombrarReferencias(r, o.id, nuevo);
  // Las referencias del objeto, ya con el id nuevo (una referencia a sí mismo, también)
  const malas = referenciasMalas(r, o.coleccion, lista(r, o.coleccion)[i]!);
  if (malas.length) return { ok: false, errores: malas };
  return { ok: true, modelo: r };
}

/** El campo con que una carga de superficie apunta a un objeto de cada colección que se puede convertir. */
const CAMPO_SUPERFICIE: Partial<Record<Coleccion, string>> = { losas: "losa", panos: "pano" };

function convertir(m: ModeloFisico, o: Extract<Operacion, { op: "convertir" }>): Paso {
  if (o.de === o.coleccion) return cambiar(m, { op: "cambiar", coleccion: o.coleccion, id: o.id, objeto: o.objeto });
  const l = lista(m, o.de);
  const i = l.findIndex((x) => x.id === o.id);
  if (i < 0) return { ok: false, errores: [error("editor/no-existe", `No hay ninguna ${nombreColeccion(o.de)} «${o.id}».`, [o.id])] };
  const nuevo = o.objeto.id;
  const mal = idValido(nuevo);
  if (mal) return { ok: false, errores: [error("editor/id", `${nombreColeccion(o.de)} ${o.id}: ${mal}.`, [o.id])] };
  if (nuevo !== o.id) {
    const ya = indiceIds(m).get(nuevo);
    if (ya) return { ok: false, errores: [error("editor/id-repetido", `El id «${nuevo}» ya es de ${nombreColeccion(ya.coleccion)}: los ids son únicos en todo el modelo.`, [o.id])] };
  }
  const antes = CAMPO_SUPERFICIE[o.de];
  const despues = CAMPO_SUPERFICIE[o.coleccion];
  let r = conLista(m, o.de, l.filter((_, k) => k !== i));
  // Lo que apuntaba al objeto en su lista vieja: las cargas de superficie cambian de campo; otra cosa no se puede
  const errores: Diagnostico[] = [];
  for (const c of Object.keys(NOMBRES) as Coleccion[]) {
    let cambio = false;
    const n = lista(r, c).map((x) => {
      const refs = referenciasDe(c, x).filter((y) => y.id === o.id && y.destino === o.de);
      if (!refs.length) return x;
      if (c === "cargas" && antes && despues && refs.every((y) => y.ruta.length === 1 && y.ruta[0] === antes)) {
        const { [antes]: _v, ...resto } = x;
        cambio = true;
        return { ...resto, [despues]: o.id } as Objeto;
      }
      errores.push(error("editor/convertir", `${nombreColeccion(c)} ${x.id} usa ${o.id} como ${nombreColeccion(o.de)}, y no puede usarlo como ${nombreColeccion(o.coleccion)}.`, [x.id]));
      return x;
    });
    if (cambio) r = conLista(r, c, n);
  }
  if (errores.length) return { ok: false, errores };
  r = conLista(r, o.coleccion, [...lista(r, o.coleccion), o.objeto]);
  if (nuevo !== o.id) r = renombrarReferencias(r, o.id, nuevo);
  const malas = referenciasMalas(r, o.coleccion, lista(r, o.coleccion).find((x) => x.id === nuevo)!);
  if (malas.length) return { ok: false, errores: malas };
  return { ok: true, modelo: r };
}

function borrar(m: ModeloFisico, o: Extract<Operacion, { op: "borrar" }>): Paso {
  const idx = indiceIds(m);
  const faltan = o.ids.filter((id) => !idx.has(id));
  if (faltan.length) return { ok: false, errores: [error("editor/no-existe", `No hay ningún objeto ${faltan.map((x) => `«${x}»`).join(", ")} que borrar.`, faltan)] };
  let borrados = new Set(o.ids);
  let quitar = new Map<string, Set<number>>();
  let r = m;
  const u = usos(m, borrados);
  if (u.length && o.dependientes === undefined)
    return {
      ok: false,
      errores: [error("editor/en-uso", `${[...new Set(u.map((x) => x.id))].join(", ")} usa${u.length > 1 ? "n" : ""} lo que se quiere borrar: hay que decir si se borra también o se pasa a otro.`, o.ids.slice())],
      usos: u,
    };
  if (o.dependientes === "borrar") {
    // Cierre: lo que usa algo borrado se borra también (o se le quita el elemento: un tramo de pilar)
    for (;;) {
      const v = usos(m, borrados);
      const nuevos = v.filter((x) => !x.elemento).map((x) => x.id);
      quitar = new Map<string, Set<number>>();
      for (const x of v) if (x.elemento) (quitar.get(x.id) ?? quitar.set(x.id, new Set()).get(x.id)!).add(x.elemento.indice);
      if (nuevos.every((x) => borrados.has(x))) break;
      borrados = new Set([...borrados, ...nuevos]);
    }
  } else if (o.dependientes) {
    const rea = o.dependientes.reasignar;
    for (const [viejo, nuevo] of Object.entries(rea)) {
      if (!borrados.has(viejo)) return { ok: false, errores: [error("editor/reasignar", `«${viejo}» no está entre lo que se borra.`, [viejo])] };
      const a = idx.get(viejo)!;
      const b = idx.get(nuevo);
      if (!b || borrados.has(nuevo)) return { ok: false, errores: [error("editor/reasignar", `No se puede pasar lo de «${viejo}» a «${nuevo}»: ${b ? "también se borra" : "no existe"}.`, [viejo])] };
      if (b.coleccion !== a.coleccion) return { ok: false, errores: [error("editor/reasignar", `«${nuevo}» es de ${nombreColeccion(b.coleccion)} y «${viejo}», de ${nombreColeccion(a.coleccion)}.`, [viejo])] };
    }
    const sinDestino = [...new Set(u.map((x) => x.usa))].filter((id) => rea[id] === undefined);
    if (sinDestino.length) return { ok: false, errores: [error("editor/reasignar", `Falta decir a qué se pasa lo que usa ${sinDestino.map((x) => `«${x}»`).join(", ")}.`, sinDestino)] };
    for (const [viejo, nuevo] of Object.entries(rea)) r = renombrarReferencias(r, viejo, nuevo);
  }
  for (const c of Object.keys(NOMBRES) as Coleccion[]) {
    const l = lista(r, c);
    if (!l.some((x) => borrados.has(x.id) || quitar.has(x.id))) continue;
    const n = l
      .filter((x) => !borrados.has(x.id))
      .map((x) => {
        const q = quitar.get(x.id);
        if (!q) return x;
        // Los elementos que se quitan: los `tramos` de un pilar, los `pisos` de una escalera o las piezas en que apoya un faldón. Uno que se
        // queda con menos de dos no se borra: el validador dice que le faltan
        if (c === "faldones" || c === "fachadas") return { ...x, apoya: (x.apoya as unknown[]).filter((_, i) => !q.has(i)) } as Objeto;
        const clave = c === "escaleras" ? "pisos" : "tramos";
        const suyos = (x[clave] as unknown[]).filter((_, i) => !q.has(i));
        const { [clave]: _t, ...resto } = x;
        return (suyos.length ? { ...resto, [clave]: suyos } : resto) as Objeto;
      });
    r = conLista(r, c, n);
  }
  return { ok: true, modelo: r };
}

function mover(m: ModeloFisico, o: Extract<Operacion, { op: "mover" }>): Paso {
  const l = [...lista(m, o.coleccion)];
  const i = l.findIndex((x) => x.id === o.id);
  if (i < 0) return { ok: false, errores: [error("editor/no-existe", `No hay ninguna ${nombreColeccion(o.coleccion)} «${o.id}».`, [o.id])] };
  const [x] = l.splice(i, 1);
  if (o.antesDe === null) l.push(x!);
  else {
    const j = l.findIndex((y) => y.id === o.antesDe);
    if (j < 0) return { ok: false, errores: [error("editor/no-existe", `No hay ninguna ${nombreColeccion(o.coleccion)} «${o.antesDe}».`, [o.antesDe])] };
    l.splice(j, 0, x!);
  }
  return { ok: true, modelo: conLista(m, o.coleccion, l) };
}

/**
 * AB: la armadura base sigue a sus losas cuando una operación las renombra o las borra; V2c-4: las
 * plantillas DXF, a sus plantas; DO: los materiales por defecto de la obra, a sus materiales.
 */
function conArmado(s: Paso, antes: ModeloFisico, datos: DatosProyecto, renombres: ReadonlyMap<string, string> = new Map()): Paso {
  if (!s.ok) return s;
  let d = s.proyecto ?? datos;
  if (d.armado?.losas || d.armado?.pilares || d.armado?.vigas || d.armado?.forjados || d.armado?.punzonamiento || d.armado?.placas || d.armado?.nudosResueltos || d.armado?.zapatas || d.armado?.vigasCimentacion || d.armado?.acero || d.armado?.madera || d.armado?.fabrica || d.armado?.incendio || d.armado?.viguetas || d.armado?.chapas || d.armado?.escaleras) {
    const armado = seguirMuros(seguirAcero(seguirZapatas(seguirVigas(seguirPilares(seguirLosas(d.armado, renombres, antes, s.modelo), renombres, antes, s.modelo), renombres, antes, s.modelo), renombres, antes, s.modelo), renombres, antes, s.modelo), renombres, antes, s.modelo);
    if (armado !== d.armado) {
      const { armado: _a, ...resto } = d;
      d = armado ? { ...resto, armado } : resto;
    }
  }
  if (d.plantillas?.length) {
    const hay = new Set(s.modelo.plantas.map((p) => p.id));
    let cambia = false;
    const plantillas = d.plantillas.map((t) => {
      const plantas = t.plantas.map((p) => renombres.get(p) ?? p).filter((p) => hay.has(p));
      if (plantas.length === t.plantas.length && plantas.every((p, i) => p === t.plantas[i])) return t;
      cambia = true;
      return { ...t, plantas };
    });
    if (cambia) d = { ...d, plantillas };
  }
  if (d.obra?.materiales || d.obra?.incendio) {
    const obra = seguirIncendioObra(seguirMateriales(d.obra, renombres, antes, s.modelo), renombres, antes, s.modelo);
    if (obra !== d.obra) {
      const { obra: _o, ...resto } = d;
      d = obra ? { ...resto, obra } : resto;
    }
  }
  return d === datos ? s : { ...s, proyecto: d };
}

function paso(m: ModeloFisico, o: Operacion, datos: DatosProyecto, opciones: OpcionesCompilacion): Paso {
  switch (o.op) {
    case "crear":
      return crear(m, o);
    case "cambiar":
      return conArmado(cambiar(m, o), m, datos, new Map([[o.id, o.objeto.id]]));
    case "convertir":
      return conArmado(convertir(m, o), m, datos, new Map([[o.id, o.objeto.id]]));
    case "borrar":
      return conArmado(borrar(m, o), m, datos, o.dependientes && o.dependientes !== "borrar" ? new Map(Object.entries(o.dependientes.reasignar)) : new Map());
    case "mover":
      return mover(m, o);
    case "renumerar": {
      const { modelo, mapa } = renumerar(m, o.colecciones, {}, !!o.plantas);
      return conArmado({ ok: true, modelo }, m, datos, mapa);
    }
    case "armado": {
      const errores = comprobarArmado(o.armado ?? undefined, m);
      if (errores.length) return { ok: false, errores };
      const { armado: _a, ...resto } = datos;
      const armado = limpiarArmado(o.armado ?? undefined);
      return { ok: true, modelo: m, proyecto: armado ? { ...resto, armado } : resto };
    }
    case "obra": {
      const obra = limpiarObra(o.obra);
      const errores = comprobarObra(obra, m);
      if (errores.length) return { ok: false, errores };
      const { obra: _o, ...resto } = datos;
      return { ok: true, modelo: m, proyecto: obra ? { ...resto, obra } : resto };
    }
    case "planos": {
      const planos = limpiarPlanos(o.planos);
      const errores = comprobarPlanos(planos);
      if (errores.length) return { ok: false, errores };
      const { planos: _p, ...resto } = datos;
      return { ok: true, modelo: m, proyecto: planos ? { ...resto, planos } : resto };
    }
    case "datos":
      return { ok: true, modelo: m, proyecto: { ...datos, ...("nombre" in o ? { nombre: o.nombre } : {}), ...("descripcion" in o ? { descripcion: o.descripcion } : {}) } };
    case "vistas": {
      const vistos = new Set<string>();
      for (const v of o.vistas) {
        const n = v.nombre.trim();
        if (!n) return { ok: false, errores: [error("editor/vista-sin-nombre", "Una vista guardada necesita un nombre.")] };
        if (vistos.has(n)) return { ok: false, errores: [error("editor/vista-repetida", `Ya hay una vista guardada que se llama «${n}».`, [], { nombre: n })] };
        vistos.add(n);
      }
      return { ok: true, modelo: m, proyecto: { ...datos, vistas: o.vistas.map((v) => ({ ...v, nombre: v.nombre.trim() })) } };
    }
    case "acciones": {
      const { acciones: _a, ...resto } = m;
      const a = o.acciones;
      const vacias = !a || Object.values(a).every((x) => x === undefined);
      return { ok: true, modelo: vacias ? resto : { ...resto, acciones: a } };
    }
    case "plantillas": {
      const vistos = new Set<string>();
      for (const t of o.plantillas) {
        const n = t.nombre.trim();
        if (!n) return { ok: false, errores: [error("editor/plantilla-sin-nombre", "Una plantilla DXF necesita un nombre.")] };
        if (vistos.has(n)) return { ok: false, errores: [error("editor/plantilla-repetida", `Ya hay una plantilla que se llama «${n}».`, [], { nombre: n })] };
        vistos.add(n);
      }
      return { ok: true, modelo: m, proyecto: { ...datos, plantillas: o.plantillas.map((t) => ({ ...t, nombre: t.nombre.trim() })) } };
    }
    case "lote": {
      let r = m;
      let d = datos;
      for (const [k, x] of o.operaciones.entries()) {
        const s = paso(r, x, d, opciones);
        if (!s.ok) return { ...s, errores: s.errores.map((e) => ({ ...e, detalles: { ...e.detalles, operacion: k } })) };
        r = s.modelo;
        d = s.proyecto ?? d;
      }
      return { ok: true, modelo: r, proyecto: d };
    }
    default:
      // Una operación que no existe (la de «Proponer bandas», retirada en la fase F, de un cliente viejo)
      return { ok: false, errores: [error("editor/operacion", `La operación «${String((o as { op?: unknown }).op)}» no existe.`)] };
  }
}

/** ¿Cambia algún material que ya estaba? */
const tocaMateriales = (o: Operacion): boolean => (o.op === "lote" ? o.operaciones.some(tocaMateriales) : o.op === "cambiar" && o.coleccion === "materiales");

/** Aplica una operación. El proyecto que sale pasa el esquema; si no, no se aplica. */
export function aplicar(p: Proyecto, o: Operacion): Aplicacion {
  const s = paso(p.modelo, o, { nombre: p.nombre, descripcion: p.descripcion, vistas: p.vistas, armado: p.armado, plantillas: p.plantillas, obra: p.obra, planos: p.planos }, p.opciones ?? {});
  if (!s.ok) return s.usos ? { ok: false, errores: s.errores, usos: s.usos } : { ok: false, errores: s.errores };
  const q: Proyecto = { ...p, modelo: s.modelo };
  if (s.proyecto) {
    for (const k of ["nombre", "descripcion"] as const) {
      const v = s.proyecto[k];
      if (v === undefined || v === "") delete q[k];
      else q[k] = v;
    }
    // Sólo si cambian: lo que no cambia sigue siendo el mismo objeto (la app compara referencias)
    const vs = s.proyecto.vistas;
    if (vs !== p.vistas) {
      if (!vs?.length) delete q.vistas;
      else q.vistas = [...vs];
    }
    if (s.proyecto.armado) q.armado = s.proyecto.armado;
    else delete q.armado;
    if (s.proyecto.obra) q.obra = s.proyecto.obra;
    else delete q.obra;
    if (s.proyecto.planos) q.planos = s.proyecto.planos;
    else delete q.planos;
    const ts = s.proyecto.plantillas;
    if (ts !== p.plantillas) {
      if (!ts?.length) delete q.plantillas;
      else q.plantillas = [...ts];
    }
  }
  // Un material en uso no pasa a otro tipo que sus piezas no admiten: se dice cuáles lo impiden
  if (tocaMateriales(o)) {
    const antes = new Set(materialesQueNoValen(p.modelo).map((u) => `${u.id} ${u.pieza}`));
    const nuevas = materialesQueNoValen(q.modelo).filter((u) => !antes.has(`${u.id} ${u.pieza}`));
    const cambiados = [...new Set(nuevas.map((u) => u.material))].filter((id) => p.modelo.materiales.find((x) => x.id === id)?.tipo !== q.modelo.materiales.find((x) => x.id === id)!.tipo);
    if (cambiados.length) return { ok: false, errores: cambiados.map((id) => error("editor/material-en-uso", impideMaterial(q.modelo, id)!, [id])) };
  }
  const c = comprobarProyecto(q);
  if (!c.valido) return { ok: false, errores: c.diagnosticos.map((d) => ({ ...d, severidad: "error" as const })) };
  return { ok: true, proyecto: q };
}
