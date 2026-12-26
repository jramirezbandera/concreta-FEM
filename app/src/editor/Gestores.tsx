/**
 * Los gestores de secciones y materiales (GE, `docs/fem3d/gestores.md` §3.2 y §3.3), como «Define >
 * Section Properties» de SAP2000: la lista a la izquierda (con quién usa cada uno) y la ficha a la
 * derecha (el dibujo a escala, los datos y las propiedades que usa el compilador). «Nueva» pide
 * primero el tipo. Se abren desde la barra de Modelo y desde «Nueva…» / «Editar…» de cualquier
 * desplegable (`referencia.tsx`); la tabla queda para editar muchas a la vez.
 *
 * Todo lo que decide sale de `src/editor/gestores.ts` (ids, reutilizar, materiales típicos,
 * propiedades); aquí sólo se leen los campos y se pinta.
 */
import { useState } from "react";
import { Plus, Table2 } from "lucide-react";
import type { Material, Seccion } from "../../../src/compilador/fisico.ts";
import { admiteMaterial, piezaDeSeccion, TIPOS_MATERIAL, type PiezaConMaterial } from "../../../src/compilador/materialesPieza.ts";
import {
  cambiarSeccion,
  comoUna,
  crearMaterial,
  crearSeccion,
  describirMaterial,
  describirSeccion,
  FAMILIA_FORMA,
  formaPropuesta,
  idMaterialLibre,
  idSeccion,
  MATERIALES_TIPICOS,
  impideMaterial,
  materialesElegibles,
  materialPropuesto,
  propiedadesMaterial,
  propiedadesSeccion,
  seccionIgual,
  seccionPropuesta,
  textoUsos,
  usosDe,
  type DatosSeccion,
  type FormaSeccion,
  type UsoSeccion,
} from "../../../src/editor/gestores.ts";
import { leerNumero } from "../../../src/editor/celdas.ts";
import type { Operacion } from "../../../src/editor/operaciones.ts";
import type { Objeto } from "../../../src/editor/referencias.ts";
import { entradaAcero, entradaDeSeccion, entradasDeSerie, esSerieI, NOMBRE_SERIE, parecidoEnSerie, SERIES_ACERO, type SerieAcero, type SerieOtra } from "../../../src/secciones/catalogoAcero.ts";
import { formaSeccion } from "../../../src/visor/solido.ts";
import type { ModeloFisico } from "../../../src/compilador/fisico.ts";
import { useVisor } from "../contexto.ts";
import { fmt, plural } from "../fmt.ts";
import { Dialogo, DialogoBorrar } from "./Dialogos.tsx";
import { getConcrete } from "../../../src/comprobaciones/concreta/data/materials.ts";
import { getTimberGrade } from "../../../src/comprobaciones/concreta/data/timberGrades.ts";
import { CLASES_MADERA, esClaseMadera, type ClaseMadera } from "../../../src/secciones/madera.ts";
import { tipoObraDeSeccion } from "../../../src/editor/obra.ts";
import { DatosObra } from "./DatosObra.tsx";
import { esPiezaFabrica, fkFabrica, morterosDe, NOMBRE_PIEZA_FABRICA, PIEZAS_FABRICA, type PiezaFabrica } from "../../../src/normas/cteFabrica.ts";
import { FichaAcciones } from "./FichaAcciones.tsx";
import { CargasPlantas } from "./CargasPlantas.tsx";
import { GestorCasos } from "./GestorCasos.tsx";
import { GestorPlantas } from "./GestorPlantas.tsx";
import { cerrarGestor, useGestor, type PedidoGestor } from "./referencia.tsx";
import "./gestores.css";
import { Grupo } from "../componentes/Grupo.tsx";
import { Vacio } from "../componentes/Vacio.tsx";
import { AvisoUsos, BloqueCalculado, CabeceraFicha, Campo, ElegirRapido, Entrada, ListaGrupos, type FilaCalculada } from "../componentes/ficha.tsx";

/** El gestor abierto, si hay pedido (va una vez en `App`). */
export function GestorAbierto() {
  const { pedido, n } = useGestor();
  const { proyecto } = useVisor();
  if (!pedido || !proyecto.edicion) return null;
  // La clave reinicia el gestor con cada pedido
  switch (pedido.coleccion) {
    case "secciones":
      return <GestorSecciones key={n} pedido={pedido} />;
    case "materiales":
      return <GestorMateriales key={n} pedido={pedido} />;
    case "casos":
      return <GestorCasos key={n} pedido={pedido} />;
    case "plantas":
      return <GestorPlantas key={n} pedido={pedido} />;
    case "obra":
      return <DatosObra key={n} pedido={pedido} />;
    case "cargasPlantas":
      return <CargasPlantas key={n} />;
    case "acciones":
      return <FichaAcciones key={n} pestana={pedido.pestana ?? "viento"} activar={pedido.activar} onCerrar={() => cerrarGestor()} />;
  }
}

// ─── Números ────────────────────────────────────────────────────────────────────────────────────

/** Lo escrito en un campo: null si está vacío, NaN si no es un número. */
/** Un número escrito, como en la hoja (`leerNumero`: coma o punto, espacios entre cifras; C-35); vacío, null; mal, NaN. */
const leer = (t: string | undefined): number | null => {
  if (t === undefined || t.trim() === "") return null;
  const v = leerNumero(t);
  return typeof v === "number" ? v : NaN;
};
/** Un número para un campo, sin el ruido de la coma flotante. */
const escrito = (v: number | undefined, factor = 1): string => (v === undefined ? "" : String(Number((v * factor).toPrecision(12))).replace(".", ","));
/** Con n cifras significativas. */
function cifras(v: number, n = 4): string {
  if (v === 0 || !Number.isFinite(v)) return fmt(v, 0);
  const dec = Math.max(0, Math.min(6, n - 1 - Math.floor(Math.log10(Math.abs(v)))));
  return fmt(v, dec);
}

// ─── Secciones ──────────────────────────────────────────────────────────────────────────────────

interface FormSeccion {
  forma: FormaSeccion;
  campos: Record<string, string>;
  material: string;
  /** En una nueva, vacío: el propuesto. */
  id: string;
  /** El perfil de fuera del catálogo que se conserva (escrito en el JSON), y su serie si no es en I. */
  perfilBase?: Extract<Seccion, { forma: "I" }>["perfil"];
  serieBase?: SerieOtra;
}

const CM: Partial<Record<FormaSeccion, readonly [string, string][]>> = {
  rectangular: [
    ["b", "ancho, según y local"],
    ["h", "canto, según z local"],
  ],
  circular: [["D", "diámetro"]],
  T: [
    ["bf", "ancho del ala"],
    ["hf", "espesor del ala"],
    ["bw", "ancho del alma"],
    ["h", "canto total"],
  ],
};
const GENERAL: readonly [string, string, string][] = [
  ["A", "cm²", "área"],
  ["Iy", "cm⁴", "inercia de My (plano del canto)"],
  ["Iz", "cm⁴", "inercia de Mz"],
  ["J", "cm⁴", "torsión"],
  ["Avy", "cm²", "cortante según y; vacía: Euler–Bernoulli"],
  ["Avz", "cm²", "cortante según z; vacía: Euler–Bernoulli"],
  ["b", "cm", "huella del pilar y ancho; opcional"],
  ["h", "cm", "canto; opcional (sin él, no hay zonas rígidas)"],
];
const POR_CM2 = 1e4;
const POR_CM4 = 1e8;

function formDe(d: DatosSeccion, id: string): FormSeccion {
  const c: Record<string, string> = {};
  switch (d.forma) {
    case "rectangular":
      Object.assign(c, { b: escrito(d.b, 100), h: escrito(d.h, 100) });
      break;
    case "circular":
      c.D = escrito(d.D, 100);
      break;
    case "T":
      Object.assign(c, { bf: escrito(d.bf, 100), hf: escrito(d.hf, 100), bw: escrito(d.bw, 100), h: escrito(d.h, 100) });
      break;
    case "I":
    case "perfil": {
      // Los perfiles de todas las series van en la misma ficha («Perfil de catálogo»)
      const cat = entradaDeSeccion(d);
      Object.assign(c, { serie: cat?.serie ?? "", tamano: cat?.tamano ?? "" });
      return { forma: "I", campos: c, material: d.material, id, ...(cat ? {} : { perfilBase: d.perfil, ...(d.forma === "perfil" ? { serieBase: d.serie } : {}) }) };
    }
    case "general":
      Object.assign(c, { A: escrito(d.A, POR_CM2), Iy: escrito(d.Iy, POR_CM4), Iz: escrito(d.Iz, POR_CM4), J: escrito(d.J, POR_CM4), Avy: escrito(d.Avy, POR_CM2), Avz: escrito(d.Avz, POR_CM2), b: escrito(d.b, 100), h: escrito(d.h, 100) });
      break;
  }
  return { forma: d.forma, campos: c, material: d.material, id };
}

/** Lo rellenado como sección, o los errores por campo. */
function datosDe(f: FormSeccion): { ok: true; datos: DatosSeccion } | { ok: false; errores: Record<string, string> } {
  const errores: Record<string, string> = {};
  const pos = (k: string, factor: number, obligatorio = true): number | undefined => {
    const t = f.campos[k]?.trim() ?? "";
    // Las medidas van en cm, pero se admite la unidad escrita («0,3 m», «300 mm»: UI-4)
    const u = factor === 100 ? /^(.*?)\s*(mm|cm|m)$/i.exec(t) : null;
    const v = leer(u ? u[1] : t);
    if (v === null) {
      if (obligatorio) errores[k] = "falta";
      return undefined;
    }
    if (Number.isNaN(v)) {
      errores[k] = `«${t}» no es un número`;
      return undefined;
    }
    if (!(v > 0)) {
      errores[k] = "mayor que 0";
      return undefined;
    }
    if (u) return v * { mm: 0.001, cm: 0.01, m: 1 }[u[2]!.toLowerCase() as "mm" | "cm" | "m"];
    if (factor === 100 && v < 2) {
      errores[k] = `¿${t} cm? Si son m, escriba ${escrito(v, 100)} o «${t} m»`;
      return undefined;
    }
    return v / factor;
  };
  const material = f.material;
  let datos: DatosSeccion;
  switch (f.forma) {
    case "rectangular":
      datos = { material, forma: f.forma, b: pos("b", 100)!, h: pos("h", 100)! };
      break;
    case "circular":
      datos = { material, forma: f.forma, D: pos("D", 100)! };
      break;
    case "T": {
      const [bf, hf, bw, h] = [pos("bf", 100), pos("hf", 100), pos("bw", 100), pos("h", 100)];
      if (bf !== undefined && hf !== undefined && h !== undefined && hf >= h) errores.hf = "menor que el canto";
      if (bf !== undefined && bw !== undefined && bw > bf) errores.bw = "no mayor que el ala";
      datos = { material, forma: f.forma, bf: bf!, hf: hf!, bw: bw!, h: h! };
      break;
    }
    case "I":
    case "perfil": {
      const e = f.campos.serie ? entradaAcero(f.campos.serie as SerieAcero, f.campos.tamano ?? "") : undefined;
      const p = f.campos.serie ? e?.perfil : f.perfilBase;
      if (!p) errores.tamano = "elija un perfil";
      const serie = e ? e.serie : f.serieBase;
      datos = serie && !esSerieI(serie) ? { material, forma: "perfil", serie, perfil: p! } : { material, forma: "I", perfil: p! };
      break;
    }
    case "general": {
      const A = pos("A", POR_CM2);
      const Iy = pos("Iy", POR_CM4);
      const Iz = pos("Iz", POR_CM4);
      const J = pos("J", POR_CM4);
      const Avy = pos("Avy", POR_CM2, false);
      const Avz = pos("Avz", POR_CM2, false);
      const b = pos("b", 100, false);
      const h = pos("h", 100, false);
      if ((b === undefined) !== (h === undefined) && !errores.b && !errores.h) errores[b === undefined ? "b" : "h"] = "con el otro, o ninguno";
      datos = { material, forma: f.forma, A: A!, Iy: Iy!, Iz: Iz!, J: J!, ...(Avy !== undefined ? { Avy } : {}), ...(Avz !== undefined ? { Avz } : {}), ...(b !== undefined ? { b } : {}), ...(h !== undefined ? { h } : {}) };
      break;
    }
  }
  if (!material) errores.material = "falta";
  return Object.keys(errores).length ? { ok: false, errores } : { ok: true, datos };
}

const TIPOS: { forma: FormaSeccion; nombre: string; grupo: string }[] = [
  { forma: "rectangular", nombre: "Rectangular", grupo: "Hormigón" },
  { forma: "circular", nombre: "Circular", grupo: "Hormigón" },
  { forma: "T", nombre: "En T", grupo: "Hormigón" },
  { forma: "I", nombre: "Perfil de catálogo", grupo: "Acero" },
  { forma: "general", nombre: "General", grupo: "Propiedades dadas" },
];

/** Si dos fichas tienen lo mismo escrito (un campo vacío y uno que no está son lo mismo). */
function mismaFicha(a: { campos: Record<string, string> }, b: { campos: Record<string, string> }): boolean {
  const plana = (f: { campos: Record<string, string> }) => {
    const campos = Object.entries(f.campos)
      .filter(([, v]) => (v ?? "").trim() !== "")
      .map(([k, v]) => [k, v.trim()])
      .sort(([x], [y]) => (x! < y! ? -1 : 1));
    return JSON.stringify({ ...f, campos });
  };
  return plana(a) === plana(b);
}

const sinId = (s: Seccion): DatosSeccion => {
  const { id: _id, ...d } = s;
  return d as DatosSeccion;
};

/** Cuántos objetos en total, para el verbo («la usa 1 pilar», «la usan 22 pilares»). */
const usosTotal = (u: readonly { n: number }[]) => u.reduce((t, x) => t + x.n, 0);

/** Los grupos de la lista de secciones, por su forma. */
const GRUPOS_SECCION: readonly (readonly [string, readonly Seccion["forma"][]])[] = [
  ["Rectangulares", ["rectangular"]],
  ["Circulares", ["circular"]],
  ["En T", ["T"]],
  ["Perfiles de acero", ["I", "perfil"]],
  ["Con propiedades dadas", ["general"]],
];

/** Lo que usa el cálculo de una sección, con qué es cada valor. */
function filasSeccion(p: NonNullable<ReturnType<typeof propiedadesSeccion>>): FilaCalculada[] {
  const b = p.barra;
  const cortante = (v: number | undefined, eje: string): FilaCalculada => ({ simbolo: `Av${eje}`, que: v === undefined ? `cortante según ${eje}: no se cuenta` : `área a cortante según ${eje}`, valor: v === undefined ? "—" : `${cifras(v * POR_CM2)} cm²`, pista: QUE_ES[`Av${eje}`] });
  return [
    { simbolo: "A", que: "área", valor: `${cifras(b.A * POR_CM2)} cm²`, pista: QUE_ES.A },
    { simbolo: "Iy", que: "flexión del canto, My", valor: `${cifras(b.Iy * POR_CM4)} cm⁴`, pista: QUE_ES.Iy },
    { simbolo: "Iz", que: "flexión del ancho, Mz", valor: `${cifras(b.Iz * POR_CM4)} cm⁴`, pista: QUE_ES.Iz },
    { simbolo: "J", que: "torsión", valor: `${cifras(b.J * POR_CM4)} cm⁴`, pista: QUE_ES.J },
    cortante(b.Avy, "y"),
    cortante(b.Avz, "z"),
    { simbolo: "pp", que: "peso propio por metro", valor: `${cifras(p.peso, 3)} kN/m`, pista: QUE_ES.peso },
    { simbolo: "E", que: "del material", valor: `${fmt(b.E / 1000, 0)} MPa`, pista: QUE_ES.E },
  ];
}

function GestorSecciones({ pedido }: { pedido: PedidoGestor }) {
  const { proyecto, pedirTabla } = useVisor();
  const ed = proyecto.edicion!;
  const m = ed.proyecto.modelo;
  const uso: UsoSeccion | null = pedido.uso ?? null;
  // DO: el material de la obra para ese tipo de pieza, si lo tiene
  const deObra = (forma: FormaSeccion) => {
    const t = tipoObraDeSeccion(uso, FAMILIA_FORMA[forma]);
    return t ? ed.proyecto.obra?.materiales?.[t] : undefined;
  };
  // UN: con la familia dada (unas viguetas metálicas o de madera, una barra), un perfil o una escuadría de ella
  const familia = !uso ? pedido.familia : undefined;
  const nuevaPropuesta = (forma: FormaSeccion = familia === "acero" ? "I" : formaPropuesta(uso)): FormSeccion =>
    familia === "madera" && forma === "rectangular" ? formDe({ ...seccionPropuesta(forma, uso, materialPropuesto(m, "madera")), b: 0.1, h: 0.2 } as DatosSeccion, "") : formDe(seccionPropuesta(forma, uso, materialPropuesto(m, FAMILIA_FORMA[forma], deObra(forma))), "");
  const inicial = pedido.nueva ? null : (m.secciones.find((s) => s.id === pedido.id) ?? m.secciones[0] ?? null);
  const [elegida, setElegida] = useState<string | null>(inicial?.id ?? null);
  const [form, setForm] = useState<FormSeccion>(() => (inicial ? formDe(sinId(inicial), inicial.id) : nuevaPropuesta()));
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [borrar, setBorrar] = useState<string | null>(null);

  const ir = (id: string | null, f?: FormSeccion) => {
    setElegida(id);
    setError(null);
    const s = id === null ? undefined : m.secciones.find((x) => x.id === id);
    setForm(f ?? (s ? formDe(sinId(s), s.id) : nuevaPropuesta()));
  };
  const actual = elegida === null ? undefined : m.secciones.find((s) => s.id === elegida);
  const lectura = datosDe(form);
  const errores = lectura.ok ? {} : lectura.errores;
  const datos = lectura.ok ? lectura.datos : null;
  const props = datos ? propiedadesSeccion(m, datos) : null;
  // Sólo cuenta lo que el usuario ha tocado: la ficha recién abierta no es igual a lo guardado al releerla
  // (las cifras se enseñan redondeadas), y sin esto pedía confirmar al ir a otra sin haber cambiado nada
  const tocada = !!actual && !mismaFicha(form, formDe(sinId(actual), actual.id));
  const cambiada = tocada && (!datos || JSON.stringify(sinId(actual!)) !== JSON.stringify(datos) || form.id.trim() !== actual!.id);
  const usos = actual ? usosDe(m, actual.id) : [];
  const igual = !actual && datos && !form.id.trim() ? seccionIgual(m, datos) : undefined;
  const propuesto = !actual && datos ? (igual?.id ?? idSeccion(m, datos, uso)) : "";
  // UI-30: lo cambiado en la ficha no se tira sin preguntar (al cerrar, al ir a otra o a «Nueva»)
  const pendiente = actual && cambiada ? `${actual.id} tiene cambios sin aplicar.` : null;
  const [irA, setIrA] = useState<(() => void) | null>(null);
  const antes = (f: () => void) => (pendiente ? setIrA(() => f) : f());

  /** Aplica unas operaciones (si hay) y, desde un campo, elige `id`; devuelve si se hizo. */
  const terminar = (id: string, ops: readonly Operacion[], etiqueta: string): boolean => {
    if (pedido.alElegir) {
      const e = pedido.alElegir(id, ops);
      if (e) {
        setError(e);
        return false;
      }
      cerrarGestor();
      return true;
    }
    if (ops.length) {
      const r = ed.editar(comoUna(ops), etiqueta);
      if (!r.ok) {
        setError(r.errores.map((x) => x.mensaje).join(" "));
        return false;
      }
    }
    return true;
  };

  const crear = () => {
    if (!datos) return setError("Falta lo marcado.");
    const c = crearSeccion(m, datos, { id: form.id, uso });
    if (!c.ok) return setError(c.mensaje);
    if (!terminar(c.id, c.operaciones, `Nueva sección ${c.id}`)) return;
    setAviso(c.reutilizada ? `Ya había una igual: ${c.id}.` : `Creada ${c.id}.`);
    ir(c.id, formDe(datos, c.id));
  };
  const aplicar = () => {
    if (!actual || !datos) return setError("Falta lo marcado.");
    const c = cambiarSeccion(m, actual.id, datos, form.id);
    if (!c.ok) return setError(c.mensaje);
    const r = ed.editar(comoUna(c.operaciones), `Sección ${actual.id}`);
    if (!r.ok) return setError(r.errores.map((x) => x.mensaje).join(" "));
    setAviso(`${c.id}: cambiada en ${textoUsos(usos)}.`);
    ir(c.id, formDe(datos, c.id));
  };
  const duplicar = () => {
    if (!actual) return;
    const d = datos ?? sinId(actual);
    setAviso(null);
    ir(null, { ...formDe(d, ""), id: idSeccion(m, d, uso) });
  };

  const primaria = actual ? (
    pedido.alElegir && !cambiada ? (
      <button type="button" className="btn btn-p" onClick={() => terminar(actual.id, [], "")}>
        Usar {actual.id}
      </button>
    ) : (
      <button type="button" className="btn btn-p" disabled={!cambiada || !datos} onClick={aplicar}>
        {usos.length ? `Aplicar a ${textoUsos(usos)}` : "Aplicar"}
      </button>
    )
  ) : (
    <button type="button" className="btn btn-p" disabled={!datos} onClick={crear}>
      {pedido.alElegir ? (igual ? `Usar ${igual.id}` : "Crear y usar") : igual ? `Elegir ${igual.id}` : "Crear"}
    </button>
  );

  return (
    <>
      <Dialogo
        titulo="Secciones"
        clase="gestor"
        onCerrar={cerrarGestor}
        pendiente={pendiente}
        fondoCierra={false}
        pie={
          <>
            <button type="button" className="btn btn-q" onClick={() => (cerrarGestor(), pedirTabla("secciones"))} title="Para cambiar muchas a la vez o pegar de Excel">
              <Table2 size={14} />
              Abrir la tabla
            </button>
            {actual && (
              <>
                <button type="button" className="btn" onClick={() => setBorrar(actual.id)}>
                  Borrar
                </button>
                <button type="button" className="btn" onClick={duplicar} title="Una copia para cambiar sólo algunos objetos">
                  Duplicar
                </button>
              </>
            )}
            {/* UI2-19: el mismo pie en todos los diálogos: lo de la pieza a la izquierda y «Cancelar» junto al principal */}
            <span className="mr-auto" />
            <button type="button" className="btn" onClick={cerrarGestor}>
              Cancelar
            </button>
            {primaria}
          </>
        }
      >
        <ListaGrupos
          titulo="secciones"
          nueva={{ texto: "Nueva sección", activa: elegida === null, onClick: () => antes(() => (setAviso(null), ir(null))) }}
          grupos={GRUPOS_SECCION.map(([titulo, formas]) => ({
            titulo,
            elementos: m.secciones
              .filter((x) => formas.includes(x.forma))
              .map((x) => ({ id: x.id, texto: `${describirSeccion(sinId(x)).replace(` · ${x.material}`, "")} · ${x.material}`, n: usosDe(m, x.id).reduce((t, u) => t + u.n, 0), mini: <DibujoSeccion datos={sinId(x)} mini /> })),
          }))}
          elegida={elegida}
          onElegir={(id) => antes(() => (setAviso(null), ir(id)))}
        />
        <div
          className="v5-ges"
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.target instanceof HTMLInputElement) (actual ? (cambiada ? aplicar() : undefined) : crear());
          }}
        >
          {pedido.para && <p className="ges-para">Para {pedido.para}</p>}
          {irA && <PreguntaCambios texto={pendiente} onDescartar={() => (setIrA(null), irA())} onSeguir={() => setIrA(null)} />}
          {aviso && (
            <p className="msj ok ges-aviso" role="status">
              {aviso}
            </p>
          )}
          <CabeceraFicha
            simbolo={<DibujoSeccion datos={datos} mini />}
            tipo={actual ? "Sección" : "Sección nueva"}
            id={form.id.trim() || (actual ? actual.id : propuesto || "—")}
            linea={`${TIPOS.find((t) => t.forma === form.forma)?.nombre ?? form.forma}${form.material ? ` · ${form.material}` : ""} · ${actual ? (usos.length ? `la ${usosTotal(usos) === 1 ? "usa" : "usan"} ${textoUsos(usos)}` : "sin usar") : "se crea al pulsar «Crear»"}`}
          />
          {!actual && (
            <Grupo rol="radiogroup" etiqueta="Tipo de sección" className="ges-tipos">
              {TIPOS.map((t) => (
                <button key={t.forma} type="button" role="radio" aria-checked={form.forma === t.forma} className="ges-tipo" onClick={() => setForm({ ...nuevaPropuesta(t.forma), id: form.id })}>
                  <DibujoSeccion datos={seccionPropuesta(t.forma, uso, "")} mini />
                  <span>{t.nombre}</span>
                  <small>{t.grupo}</small>
                </button>
              ))}
            </Grupo>
          )}
          <div className="v5-ges-cuerpo">
            <div className="v5-ges-escrito">
              <DibujoSeccion datos={datos} />
              <CamposSeccion form={form} errores={errores} setForm={setForm} />
              <div className="v5-campos">
                <Campo nombre="Material" ancho="medio" obligatorio error={errores.material} ayuda={m.materiales.some((x) => x.id === form.material) || !form.material ? "Da E, G y el peso propio." : "Típico: se añade al proyecto con la sección."}>
                  <select className="sel" value={form.material} aria-label="Material de la sección" data-error={!!errores.material} onChange={(e) => setForm({ ...form, material: e.target.value })}>
                    {!form.material && <option value="">(ninguno)</option>}
                    <OpcionesMaterial m={m} pieza={piezaDeSeccion(form.forma)} />
                  </select>
                </Campo>
                <Campo nombre="Nombre" ancho="medio" ayuda={!actual && igual ? `Ya hay una igual: se usará ${igual.id}.` : "Vacío, el propuesto: su forma y sus medidas."}>
                  <Entrada etiqueta="id de la sección" valor={form.id} onCambio={(v) => setForm({ ...form, id: v })} placeholder={propuesto} />
                </Campo>
              </div>
              {actual && cambiada && usos.length > 0 && <AvisoUsos cuantos={textoUsos(usos)} consejo="Para cambiar sólo algunos, «Duplicar» y asigne la copia a los que quiera." />}
            </div>
            <div className="v5-ges-lado">
              <BloqueCalculado titulo="Lo que usa el cálculo" filas={props ? filasSeccion(props) : []} nota={props ? (form.forma === "general" ? "Las escritas, tal cual." : "Salen de las medidas y del material. Para escribirlas a mano, una sección «General».") : undefined} />
            </div>
          </div>
          {error && (
            <p className="msj fail ges-error" role="alert">
              {error}
            </p>
          )}
        </div>
      </Dialogo>
      {borrar && (
        <DialogoBorrar
          ids={[borrar]}
          onCerrar={(hecho) => {
            setBorrar(null);
            if (!hecho) return;
            setAviso(hecho);
            const otra = m.secciones.find((s) => s.id !== borrar);
            ir(otra?.id ?? null);
          }}
        />
      )}
    </>
  );
}

/** El nombre de cada medida y lo que es, para los campos de la ficha. */
const MEDIDAS: Record<string, readonly [string, string]> = {
  b: ["Ancho", "En una viga, el horizontal. En un pilar con giro 0, según Y."],
  h: ["Canto", "En una viga, el vertical. En un pilar con giro 0, según X."],
  D: ["Diámetro", "El exterior de la sección."],
  bf: ["Ancho del ala", "El de arriba. En una vigueta, su intereje."],
  hf: ["Espesor del ala", "Menor que el canto."],
  bw: ["Ancho del alma", "No mayor que el ala."],
};

function CamposSeccion({ form, errores, setForm }: { form: FormSeccion; errores: Record<string, string>; setForm: (f: FormSeccion) => void }) {
  const poner = (k: string, v: string) => setForm({ ...form, campos: { ...form.campos, [k]: v } });
  const campo = (k: string, unidad: string, nombre: string, ayuda: string, ancho?: "medio") => (
    <Campo key={k} nombre={nombre} simbolo={k} unidad={unidad} ayuda={ayuda} error={errores[k]} ancho={ancho}>
      <Entrada etiqueta={`${k} de la sección, ${unidad}`} valor={form.campos[k] ?? ""} onCambio={(v) => poner(k, v)} error={!!errores[k]} />
    </Campo>
  );
  if (form.forma === "I") {
    const serie = form.campos.serie as SerieAcero | "";
    const tamanos = serie ? entradasDeSerie(serie) : [];
    const p = serie ? entradaAcero(serie, form.campos.tamano ?? "")?.perfil : form.perfilBase;
    // Al cambiar de serie, el perfil más parecido al que había (por su inercia)
    const alCambiar = (s: SerieAcero) => (p ? parecidoEnSerie(s, p.Iy) : entradasDeSerie(s)[0])?.tamano ?? "";
    return (
      <div className="v5-campos">
        <Campo nombre="Serie" ancho="medio" ayuda="Del catálogo de perfiles laminados y tubos.">
          <select className="sel" value={serie} aria-label="Serie del perfil" onChange={(e) => setForm({ ...form, campos: { serie: e.target.value, tamano: alCambiar(e.target.value as SerieAcero) } })}>
            {!serie && <option value="">{form.perfilBase ? "(fuera del catálogo)" : "(elija)"}</option>}
            {SERIES_ACERO.map((s) => (
              <option key={s} value={s}>
                {NOMBRE_SERIE[s]}
              </option>
            ))}
          </select>
        </Campo>
        {serie && (
          <Campo nombre="Tamaño" ancho="medio" error={errores.tamano} ayuda="Al cambiar de serie, el de inercia más parecida.">
            <select className="sel" value={form.campos.tamano ?? ""} aria-label="Tamaño del perfil" data-error={!!errores.tamano} onChange={(e) => poner("tamano", e.target.value)}>
              {tamanos.map((t) => (
                <option key={t.tamano} value={t.tamano}>
                  {t.nombre}
                </option>
              ))}
            </select>
          </Campo>
        )}
        {p && (
          <p className="v5-ges-nota v5-perfil">
            <span className="mono">
              h {fmt(p.h, 0)} · b {fmt(p.b, 0)} · tf {fmt(p.tf, 1)} · tw {fmt(p.tw, 1)} mm
            </span>{" "}
            {serie && !esSerieI(serie) ? (serie === "L" ? "Angular de lados iguales: Iy = Iz, los de los ejes paralelos a sus lados." : serie === "UPN" ? "Del catálogo de Concreta." : serie === "2UPN" ? "Dos UPN soldados por las alas, en cajón." : "EN 10219, conformado en frío.") : "ArcelorMittal, del catálogo de Concreta."}
          </p>
        )}
      </div>
    );
  }
  if (form.forma === "general") return <div className="v5-campos">{GENERAL.map(([k, u, a]) => campo(k, u, a.split(";")[0]!.replace(/^./, (c) => c.toUpperCase()), a.includes(";") ? a.slice(a.indexOf(";") + 1).trim().replace(/^./, (c) => c.toUpperCase()) + "." : "", "medio"))}</div>;
  const ks = (CM[form.forma] ?? []).map(([k]) => k);
  return <div className="v5-campos">{ks.map((k) => campo(k, "cm", MEDIDAS[k]![0], MEDIDAS[k]![1], ks.length > 1 ? "medio" : undefined))}</div>;
}

/** Sólo los materiales de los que puede ser esa pieza. */
function OpcionesMaterial({ m, pieza }: { m: ModeloFisico; pieza: PiezaConMaterial }) {
  const e = materialesElegibles(m).filter((x) => admiteMaterial(pieza, x.material.tipo));
  return (
    <>
      <optgroup label="En el proyecto">
        {e
          .filter((x) => !x.nuevo)
          .map(({ material: x }) => (
            <option key={x.id} value={x.id}>{`${x.id} · ${describirMaterial(x)}`}</option>
          ))}
      </optgroup>
      <optgroup label="Típicos (se añaden)">
        {e
          .filter((x) => x.nuevo)
          .map(({ material: x }) => (
            <option key={x.id} value={x.id}>{`${x.id} · ${describirMaterial(x)}`}</option>
          ))}
      </optgroup>
    </>
  );
}

/**
 * La sección dibujada a escala, con sus ejes locales: y horizontal, z (el canto h) vertical. Las
 * cotas, en cm (en mm en un perfil).
 */
export function DibujoSeccion({ datos, mini = false }: { datos: DatosSeccion | null; mini?: boolean }) {
  const forma = (() => {
    if (!datos) return null;
    switch (datos.forma) {
      case "rectangular":
        return { w: datos.b * 100, h: datos.h * 100, d: `M0 0h${datos.b * 100}v${datos.h * 100}h${-datos.b * 100}z`, cotas: [`b ${escrito(datos.b, 100)}`, `h ${escrito(datos.h, 100)}`] };
      case "circular": {
        const r = datos.D * 50;
        return { w: 2 * r, h: 2 * r, d: `M0 ${r}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`, cotas: [`Ø ${escrito(datos.D, 100)}`, ""] };
      }
      case "T": {
        const [bf, hf, bw, h] = [datos.bf * 100, datos.hf * 100, datos.bw * 100, datos.h * 100];
        const x = (bf - bw) / 2;
        return { w: bf, h, d: `M0 0h${bf}v${hf}h${-x}v${h - hf}h${-bw}v${-(h - hf)}h${-x}z`, cotas: [`bf ${escrito(datos.bf, 100)}`, `h ${escrito(datos.h, 100)}`] };
      }
      case "I": {
        const { h, b, tf, tw } = datos.perfil;
        const x = (b - tw) / 2;
        return { w: b, h, d: `M0 0h${b}v${tf}h${-x}v${h - 2 * tf}h${x}v${tf}h${-b}v${-tf}h${x}v${-(h - 2 * tf)}h${-x}z`, cotas: [`b ${fmt(b, 0)}`, `h ${fmt(h, 0)} mm`] };
      }
      case "perfil": {
        // El contorno del sólido (con su hueco, en un tubo), en mm y con la z hacia arriba
        const fs = formaSeccion({ ...datos, id: "" });
        if (!fs) return null;
        const [w, h] = [fs.b * 1000, fs.h * 1000];
        const ruta = (p: readonly (readonly [number, number])[]) => `M${p.map(([v, u]) => `${(v * 1000 + w / 2).toFixed(2)} ${(h / 2 - u * 1000).toFixed(2)}`).join("L")}z`;
        return { w, h, d: ruta(fs.poligono) + (fs.hueco ? ruta(fs.hueco) : ""), cotas: datos.serie === "CHS" ? [`Ø ${fmt(datos.perfil.h, 1)} mm`, ""] : [`b ${fmt(datos.perfil.b, 0)}`, `h ${fmt(datos.perfil.h, 0)} mm`] };
      }
      case "general":
        return datos.b && datos.h ? { w: datos.b * 100, h: datos.h * 100, d: `M0 0h${datos.b * 100}v${datos.h * 100}h${-datos.b * 100}z`, cotas: [`b ${escrito(datos.b, 100)}`, `h ${escrito(datos.h, 100)}`], hueca: true } : null;
    }
  })();
  if (!forma || !(forma.w > 0 && forma.h > 0) || !Number.isFinite(forma.w + forma.h)) {
    return <div className={mini ? "ges-mini" : "ges-dibujo"}>{mini && datos?.forma === "general" && <span className="v5-simbolo">A·I</span>}{!mini && <span className="text-text-tertiary">{datos?.forma === "general" ? "Propiedades dadas, sin forma" : "Sin forma que dibujar"}</span>}</div>;
  }
  const L = Math.max(forma.w, forma.h);
  const pad = L * (mini ? 0.08 : 0.32);
  const vb = `${-pad} ${-pad} ${forma.w + 2 * pad} ${forma.h + 2 * pad}`;
  const t = L * 0.075;
  return (
    <div className={mini ? "ges-mini" : "ges-dibujo"}>
      <svg viewBox={vb} role="img" aria-label={mini ? undefined : `Dibujo de la sección: ${forma.cotas.filter(Boolean).join(", ")}`} aria-hidden={mini || undefined}>
        <path d={forma.d} className="ges-forma" fillRule="evenodd" data-hueca={"hueca" in forma || undefined} />
        {!mini && (
          <>
            <line x1={-pad * 0.15} y1={forma.h / 2} x2={forma.w + pad * 0.6} y2={forma.h / 2} className="ges-eje" />
            <line x1={forma.w / 2} y1={-pad * 0.6} x2={forma.w / 2} y2={forma.h + pad * 0.6} className="ges-eje" />
            <text x={forma.w + pad * 0.66} y={forma.h / 2 + t * 0.35} fontSize={t}>
              y
            </text>
            <text x={forma.w / 2 + t * 0.3} y={-pad * 0.62} fontSize={t}>
              z
            </text>
            {/* Las cotas, con su línea y sus marcas, como en un plano */}
            <path d={`M0 ${forma.h + pad * 0.22}H${forma.w}M${-t * 0.25} ${forma.h + pad * 0.22 + t * 0.25}l${t * 0.5} ${-t * 0.5}M${forma.w - t * 0.25} ${forma.h + pad * 0.22 + t * 0.25}l${t * 0.5} ${-t * 0.5}`} className="ges-cota" />
            <text x={forma.w / 2} y={forma.h + pad * 0.62} fontSize={t} textAnchor="middle">
              {forma.cotas[0]}
            </text>
            {forma.cotas[1] && (
              <>
                <path d={`M${-pad * 0.22} 0V${forma.h}M${-pad * 0.22 - t * 0.25} ${t * 0.25}l${t * 0.5} ${-t * 0.5}M${-pad * 0.22 - t * 0.25} ${forma.h + t * 0.25}l${t * 0.5} ${-t * 0.5}`} className="ges-cota" />
                <text x={-pad * 0.5} y={forma.h / 2} fontSize={t} textAnchor="middle" transform={`rotate(-90 ${-pad * 0.5} ${forma.h / 2})`}>
                  {forma.cotas[1]}
                </text>
              </>
            )}
          </>
        )}
      </svg>
    </div>
  );
}

/** Lo que es cada propiedad que enseñan los gestores (el `title` de su fila y «Qué es cada una»). */
const QUE_ES: Record<string, string> = {
  A: "Área de la sección. Da la rigidez axil, E·A.",
  Iy: "Inercia alrededor del eje y local: la flexión del canto h (My). Da la rigidez E·Iy.",
  Iz: "Inercia alrededor del eje z local: la flexión en el sentido del ancho b (Mz).",
  J: "Constante de torsión de Saint-Venant: la rigidez a torsión G·J. En los pilares y las vigas de hormigón va ×0,1 (lo de por defecto).",
  Avy: "Área de cortante según y: la deformación por cortante de Timoshenko (Vy). Sin ella, no se cuenta.",
  Avz: "Área de cortante según z (Vz), como Avy.",
  peso: "Peso por metro lineal, γ·A: el que lleva el caso de peso propio.",
  E: "Módulo de elasticidad. En hormigón, el Ecm del Código Estructural para su fck.",
  G: "Módulo de cortante, E / (2·(1 + ν)): da la rigidez a torsión y a cortante.",
  γ: "Peso específico: con el volumen de cada pieza da su peso propio.",
};

export function Propiedades({ filas, nota }: { filas: [string, string][]; nota: string }) {
  const glosario = filas.filter(([k]) => QUE_ES[k]);
  return (
    <div className="ges-props">
      {filas.length > 0 && (
        <dl>
          {filas.map(([k, v]) => (
            <div key={k} title={QUE_ES[k]}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      )}
      <p>{nota}</p>
      {glosario.length > 0 && (
        <details className="ges-glosario">
          <summary>Qué es cada una</summary>
          <dl>
            {glosario.map(([k]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{QUE_ES[k]}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </div>
  );
}

/** La lista de la izquierda de un gestor; `nuevaTexto`, la línea de arriba («Nueva sección»). */
/** UI-30: ir a otra fila o a «Nueva» con la ficha cambiada pregunta antes de tirar lo escrito. */
export function PreguntaCambios({ texto, onDescartar, onSeguir }: { texto: string | null; onDescartar: () => void; onSeguir: () => void }) {
  return (
    <div className="ges-pregunta" role="alert">
      <span className="mr-auto">{texto} Si sigue, se pierden.</span>
      <button type="button" className="btn" autoFocus onClick={onSeguir}>
        Seguir editando
      </button>
      <button type="button" className="btn btn-peligro" onClick={onDescartar}>
        Descartarlos
      </button>
    </div>
  );
}

export function Lista({ titulo, nuevaTexto, elementos, elegida, nueva, onElegir, onNueva }: { titulo: string; nuevaTexto?: string; elementos: { id: string; texto: string; detalle: string; n: number; marca?: string }[]; elegida: string | null; nueva: boolean; onElegir: (id: string) => void; onNueva: () => void }) {
  return (
    <nav className="ges-lista" aria-label={`Lista de ${titulo}`}>
      <button type="button" className="ges-nueva" aria-current={nueva || undefined} onClick={onNueva}>
        <Plus size={14} />
        {nuevaTexto ?? (titulo === "secciones" ? "Nueva sección" : "Nuevo material")}
      </button>
      {elementos.length === 0 && <Vacio titulo="Ninguna en el proyecto" />}
      {elementos.map((x) => (
        <button key={x.id} type="button" aria-current={x.id === elegida || undefined} onClick={() => onElegir(x.id)}>
          {/* `marca`: el id como la letra de su acción, con su color (casos) */}
          {x.marca === undefined ? <span className="ges-id">{x.id}</span> : <span className="ges-id acc-letra" data-acc={x.marca || undefined}>{x.id}</span>}
          {x.texto ? (
            <>
              <span className="ges-texto">{x.texto}</span>
              <span className="ges-n" title={x.n ? `${plural(x.n, "objeto")} la ${x.n === 1 ? "usa" : "usan"}` : "Sin usar"}>
                {x.detalle}
                {x.n ? ` · ${x.n}` : " · sin usar"}
              </span>
            </>
          ) : (
            // D-19: sin texto (un caso sin nombre), el detalle va en la línea del id, no debajo de ella
            <span className="ges-texto" title={x.n ? `${plural(x.n, "objeto")} lo ${x.n === 1 ? "usa" : "usan"}` : "Sin usar"}>
              {x.detalle}
              {x.n ? ` · ${x.n}` : " · sin usar"}
            </span>
          )}
        </button>
      ))}
    </nav>
  );
}

// ─── Materiales ─────────────────────────────────────────────────────────────────────────────────

/** FA: la resistencia de las piezas y la del mortero, como se eligen juntas: «10 / 5». */
const textoPar = ([fb, fm]: readonly [number, number]): string => `${escrito(fb)} / ${escrito(fm)}`;

interface FormMaterial {
  tipo: Material["tipo"];
  campos: Record<string, string>;
  id: string;
}

function formMaterial(x: Material): FormMaterial {
  if (x.tipo === "hormigon") return { tipo: x.tipo, id: x.id, campos: { fck: escrito(x.fck), nu: escrito(x.nu), peso: escrito(x.peso) } };
  if (x.tipo === "acero") return { tipo: x.tipo, id: x.id, campos: { E: escrito(x.E), peso: escrito(x.peso) } };
  if (x.tipo === "madera") return { tipo: x.tipo, id: x.id, campos: { clase: x.clase, peso: escrito(x.peso) } };
  if (x.tipo === "fabrica") return { tipo: x.tipo, id: x.id, campos: { pieza: x.pieza, par: x.fb !== undefined && x.fm !== undefined ? textoPar([x.fb, x.fm]) : "", fk: escrito(x.fk), peso: escrito(x.peso) } };
  // E y G de un material general van en kN/m² en el fichero y en MPa aquí, como en los otros dos (C-32)
  return { tipo: x.tipo, id: x.id, campos: { E: escrito(x.E, 1 / 1000), G: escrito(x.G, 1 / 1000), peso: escrito(x.peso) } };
}

/** Lo rellenado como material, o los errores por campo. */
function materialDe(f: FormMaterial, id: string): { ok: true; material: Material } | { ok: false; errores: Record<string, string> } {
  const errores: Record<string, string> = {};
  const num = (k: string, o: { obligatorio?: boolean; min?: number; max?: number; mayorQue?: number }): number | undefined => {
    const v = leer(f.campos[k]);
    if (v === null) {
      if (o.obligatorio) errores[k] = "falta";
      return undefined;
    }
    if (Number.isNaN(v)) {
      errores[k] = `«${f.campos[k]!.trim()}» no es un número`;
      return undefined;
    }
    if (!Number.isFinite(v) || (o.mayorQue !== undefined && !(v > o.mayorQue)) || (o.min !== undefined && v < o.min) || (o.max !== undefined && v > o.max)) {
      errores[k] = o.max !== undefined ? `entre ${o.min} y ${String(o.max).replace(".", ",")}` : o.mayorQue !== undefined ? `mayor que ${o.mayorQue}` : `al menos ${o.min}`;
      return undefined;
    }
    return v;
  };
  const opc = <T,>(k: string, v: T | undefined) => (v === undefined ? {} : { [k]: v });
  let material: Material;
  if (f.tipo === "hormigon") material = { id, tipo: "hormigon", fck: num("fck", { obligatorio: true, mayorQue: 0 })!, ...opc("nu", num("nu", { min: 0, max: 0.5 })), ...opc("peso", num("peso", { min: 0 })) };
  else if (f.tipo === "acero") material = { id, tipo: "acero", ...opc("E", num("E", { mayorQue: 0 })), ...opc("peso", num("peso", { min: 0 })) };
  else if (f.tipo === "madera") {
    const clase = f.campos.clase ?? "";
    if (!esClaseMadera(clase)) errores.clase = "elija una";
    material = { id, tipo: "madera", clase: clase as ClaseMadera, ...opc("peso", num("peso", { mayorQue: 0 })) };
  } else if (f.tipo === "fabrica") {
    const pieza = f.campos.pieza ?? "";
    const fk = num("fk", { mayorQue: 0 });
    if (!esPiezaFabrica(pieza)) errores.pieza = "elija una";
    const par = esPiezaFabrica(pieza) && f.campos.par ? morterosDe(pieza).find((x) => textoPar(x) === f.campos.par) : undefined;
    if (f.campos.par && !par) errores.par = "la tabla no lo da para esta pieza";
    else if (!par && fk === undefined && !errores.fk) errores.par = "elija una, o escriba fk";
    material = { id, tipo: "fabrica", pieza: pieza as PiezaFabrica, ...(par ? { fb: par[0], fm: par[1] } : {}), ...opc("fk", fk), ...opc("peso", num("peso", { min: 0 })) };
  } else {
    const kN = (v: number | undefined) => (v === undefined ? v : Number((v * 1000).toPrecision(15)));
    material = { id, tipo: "general", E: kN(num("E", { obligatorio: true, mayorQue: 0 }))!, G: kN(num("G", { obligatorio: true, mayorQue: 0 }))!, peso: num("peso", { obligatorio: true, min: 0 })! };
  }
  if (!id) errores.id = "falta";
  return Object.keys(errores).length ? { ok: false, errores } : { ok: true, material };
}

const CAMPOS_MATERIAL: Record<Material["tipo"], readonly [string, string, string][]> = {
  hormigon: [
    ["fck", "MPa", "resistencia característica; E es el Ecm del Código Estructural"],
    ["nu", "", "coeficiente de Poisson; vacío, 0,2"],
    ["peso", "kN/m³", "peso específico; vacío, 25"],
  ],
  acero: [
    ["E", "MPa", "módulo de elasticidad; vacío, 210 000"],
    ["peso", "kN/m³", "peso específico; vacío, 78,5"],
  ],
  madera: [
    ["clase", "", "clase resistente"],
    ["peso", "kN/m³", "peso específico; vacío, el de la clase"],
  ],
  fabrica: [
    ["pieza", "", "el ladrillo o el bloque"],
    ["par", "N/mm²", "resistencia de las piezas y del mortero"],
    ["fk", "N/mm²", "resistencia característica; vacía, la de la tabla 4.4 del DB SE-F"],
    ["peso", "kN/m³", "peso específico; vacío, uno corriente de su pieza"],
  ],
  general: [
    ["E", "MPa", "módulo de elasticidad"],
    ["G", "MPa", "módulo de cortante"],
    ["peso", "kN/m³", "peso específico"],
  ],
};
const NOMBRE_TIPO: Record<Material["tipo"], string> = { hormigon: "Hormigón", acero: "Acero", madera: "Madera", fabrica: "Fábrica", general: "General" };

/** El id que se propone para un material nuevo: «HA-<fck>», «S275» o «M<n>». */
function idMaterialPropuesto(m: ModeloFisico, f: FormMaterial): string {
  if (f.tipo === "hormigon") {
    const fck = leer(f.campos.fck);
    return idMaterialLibre(m, fck !== null && fck > 0 ? `HA-${String(fck).replace(".", ",")}` : "HA");
  }
  if (f.tipo === "acero") return idMaterialLibre(m, "S275");
  if (f.tipo === "madera") return idMaterialLibre(m, f.campos.clase || "C24");
  if (f.tipo === "fabrica") {
    const r = materialDe(f, "x");
    const fk = r.ok && r.material.tipo === "fabrica" ? fkFabrica(r.material) : null;
    return idMaterialLibre(m, `${SIGLAS_FABRICA[f.campos.pieza as PiezaFabrica] ?? "FAB"}${fk === null ? "" : `-fk${String(fk).replace(".", ",")}`}`);
  }
  for (let i = 1; ; i++) if (!m.materiales.some((x) => x.id === `M${i}`) && !m.secciones.some((x) => x.id === `M${i}`)) return idMaterialLibre(m, `M${i}`);
}

const SIGLAS_FABRICA: Record<PiezaFabrica, string> = { "macizo-junta-delgada": "LMJ", macizo: "LM", perforado: "LP", "bloque-aligerado": "BA", "bloque-hueco": "BH" };
const MINI_MATERIAL: Record<Material["tipo"], string> = { hormigon: "HA", acero: "S", madera: "Md", fabrica: "Fb", general: "M" };
const AYUDA_TIPO: Record<Material["tipo"], string> = {
  hormigon: "Hormigón: E sale de fck (el Ecm del Código Estructural)",
  acero: "Acero: E = 210 000 MPa; el grado (el del nombre) sólo cuenta en las comprobaciones",
  madera: "Madera: maciza o laminada; E, G y γ salen de su clase",
  fabrica: "Fábrica: ladrillo o bloque, sólo para muros de carga",
  general: "General: E, G y γ escritos a mano",
};

/** Lo que calcula el programa de un material, con qué es cada valor. */
function filasMaterial(mat: Material, p: { E: number; G: number; peso: number }): FilaCalculada[] {
  const filas: FilaCalculada[] = [
    { simbolo: "E", que: mat.tipo === "hormigon" ? "módulo, Ecm" : "módulo de elasticidad", valor: `${fmt(p.E / 1000, 0)} MPa`, pista: QUE_ES.E },
    { simbolo: "G", que: mat.tipo === "madera" ? "módulo de cortante" : mat.tipo === "fabrica" ? "0,4·E" : "E / 2(1 + ν)", valor: `${fmt(p.G / 1000, 0)} MPa`, pista: QUE_ES.G },
    { simbolo: "γ", que: "peso específico", valor: `${cifras(p.peso, 3)} kN/m³`, pista: QUE_ES.γ },
  ];
  if (mat.tipo === "hormigon") {
    const { fctm } = getConcrete(mat.fck);
    filas.push({ simbolo: "fcd", que: "de cálculo, fck / 1,5", valor: `${fmt(mat.fck / 1.5, 1)} MPa`, pista: "Resistencia de cálculo a compresión, con γc = 1,5. Con sismo, los pilares se comprueban con 1,3." }, { simbolo: "fctm", que: "a tracción, media", valor: `${fmt(fctm, 2)} MPa`, pista: "Resistencia media a tracción del Código Estructural." });
  }
  if (mat.tipo === "fabrica") {
    const fk = fkFabrica(mat);
    if (fk !== null) filas.unshift({ simbolo: "fk", que: mat.fk === undefined ? "de la tabla 4.4 del DB SE-F" : "la escrita", valor: `${fmt(fk, 1)} N/mm²`, pista: "Resistencia característica a compresión de la fábrica. La de cálculo es fk/γM: depende del control de las piezas y de la ejecución." });
  }
  if (mat.tipo === "madera") {
    const g = getTimberGrade(mat.clase);
    if (g)
      for (const [simbolo, que, v] of [["fm,k", "flexión", g.fm_k], ["ft,0,k", "tracción", g.ft0_k], ["fc,0,k", "compresión", g.fc0_k], ["fv,k", "cortante", g.fv_k]] as const)
        filas.push({ simbolo, que, valor: `${fmt(v, 1)} MPa`, pista: "Resistencia característica. La de cálculo es kmod·fk/γM: depende de la clase de servicio y de cuánto dura la carga." });
  }
  return filas;
}

/**
 * El diagrama de cálculo del hormigón, a escala: la parábola σ = fcd·(1 − (1 − ε/εc2)ⁿ) hasta εc2 y la
 * recta hasta εcu2, con los valores de las comprobaciones (cambian por encima de fck 50). El acero y un
 * material general se calculan elásticos: no tienen diagrama que enseñar.
 */
function DiagramaMaterial({ material }: { material: Material }) {
  if (material.tipo !== "hormigon") return null;
  const { fcd, eps_c2, eps_cu, n } = getConcrete(material.fck);
  const X = (eps: number) => 24 + (220 * eps) / eps_cu;
  const Y = (f: number) => 84 - 62 * f;
  const curva = Array.from({ length: 21 }, (_, i) => i / 20).map((t) => `${X(t * eps_c2).toFixed(1)} ${Y(1 - (1 - t) ** n).toFixed(1)}`);
  // En tanto por uno: a este tamaño, «‰» se lee «%»
  const deformacion = (e: number) => String(Number(e.toFixed(4))).replace(".", ",");
  return (
    <svg role="img" aria-label="Diagrama parábola-rectángulo del hormigón" viewBox="0 0 268 104">
      <line x1="24" y1="84" x2="262" y2="84" className="v5-eje" />
      <line x1="24" y1="84" x2="24" y2="6" className="v5-eje" />
      <path d={`M${curva.join(" L")} L${X(eps_cu)} ${Y(1)}`} className="v5-curva" />
      {[eps_c2, eps_cu].map((e) => (
        <g key={e}>
          <line x1={X(e)} y1={Y(1)} x2={X(e)} y2={Y(0)} className="v5-guia" />
          <text x={X(e)} y="98" textAnchor="middle" className="v5-rot">
            {deformacion(e)}
          </text>
        </g>
      ))}
      <text x="30" y="16" className="v5-rot">
        fcd {fmt(fcd, 1)} MPa
      </text>
    </svg>
  );
}

function GestorMateriales({ pedido }: { pedido: PedidoGestor }) {
  const { proyecto, pedirTabla } = useVisor();
  const ed = proyecto.edicion!;
  const m = ed.proyecto.modelo;
  const vacio = (tipo: Material["tipo"] = pedido.familia ?? "hormigon"): FormMaterial => ({ tipo, id: "", campos: tipo === "hormigon" ? { fck: "30" } : tipo === "madera" ? { clase: "C24" } : tipo === "fabrica" ? { pieza: "perforado", par: textoPar([10, 5]) } : {} });
  /** Desde el campo de una pieza, sólo los tipos de los que puede ser. */
  const vale = (t: Material["tipo"]) => !pedido.pieza || admiteMaterial(pedido.pieza, t);
  const inicial = pedido.nueva ? null : (m.materiales.find((x) => x.id === pedido.id) ?? m.materiales[0] ?? null);
  const [elegido, setElegido] = useState<string | null>(inicial?.id ?? null);
  const [form, setForm] = useState<FormMaterial>(() => (inicial ? formMaterial(inicial) : vacio()));
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [borrar, setBorrar] = useState<string | null>(null);

  const ir = (id: string | null, f?: FormMaterial) => {
    setElegido(id);
    setError(null);
    const x = id === null ? undefined : m.materiales.find((y) => y.id === id);
    setForm(f ?? (x ? formMaterial(x) : vacio()));
  };
  const actual = elegido === null ? undefined : m.materiales.find((x) => x.id === elegido);
  const propuesto = actual ? actual.id : idMaterialPropuesto(m, form);
  const lectura = materialDe(form, form.id.trim() || propuesto);
  const errores = lectura.ok ? {} : lectura.errores;
  const material = lectura.ok ? lectura.material : null;
  const tocado = !!actual && !mismaFicha(form, formMaterial(actual));
  const cambiado = tocado && (!material || JSON.stringify(actual) !== JSON.stringify(material));
  const usos = actual ? usosDe(m, actual.id) : [];
  const props = material ? propiedadesMaterial(material) : null;
  // Uno en uso no pasa a un tipo que sus piezas no admiten: se dice cuáles y no se aplica
  const impide = actual && form.tipo !== actual.tipo ? impideMaterial(m, actual.id, form.tipo) : null;
  const pendiente = actual && cambiado ? `${actual.id} tiene cambios sin aplicar.` : null;
  const [irA, setIrA] = useState<(() => void) | null>(null);
  const antes = (f: () => void) => (pendiente ? setIrA(() => f) : f());
  // Un id de material típico que ya no dice lo que es (HA-30 con un fck de 25): proponer el suyo
  const idTipico = /^HA-(\d+)$/.exec(form.id.trim() || (actual?.id ?? ""));
  const fckEscrito = form.tipo === "hormigon" ? Number((form.campos.fck ?? "").replace(",", ".")) : NaN;
  const renombrar = idTipico && Number.isFinite(fckEscrito) && fckEscrito > 0 && Number(idTipico[1]) !== fckEscrito ? `HA-${escrito(fckEscrito)}` : null;

  const terminar = (id: string, ops: readonly Operacion[], etiqueta: string): boolean => {
    if (pedido.alElegir) {
      const e = pedido.alElegir(id, ops);
      if (e) {
        setError(e);
        return false;
      }
      cerrarGestor();
      return true;
    }
    if (ops.length) {
      const r = ed.editar(comoUna(ops), etiqueta);
      if (!r.ok) {
        setError(r.errores.map((x) => x.mensaje).join(" "));
        return false;
      }
    }
    return true;
  };
  const crearCon = (x: Material) => {
    const c = crearMaterial(m, x);
    if (!c.ok) return setError(c.mensaje);
    if (!terminar(c.id, c.operaciones, `Nuevo material ${c.id}`)) return;
    setAviso(`Creado ${c.id}.`);
    ir(c.id, formMaterial(x));
  };
  const crear = () => (material ? crearCon(material) : setError("Falta lo marcado."));
  const aplicar = () => {
    if (!actual || !material) return setError("Falta lo marcado.");
    if (impide) return;
    const r = ed.editar({ op: "cambiar", coleccion: "materiales", id: actual.id, objeto: material as unknown as Objeto }, `Material ${actual.id}`);
    if (!r.ok) return setError(r.errores.map((x) => x.mensaje).join(" "));
    setAviso(`${material.id}: cambiado en ${textoUsos(usos)}.`);
    ir(material.id, formMaterial(material));
  };

  const hay = new Set(m.materiales.map((x) => x.id));
  const primaria = actual ? (
    pedido.alElegir && !cambiado ? (
      <button type="button" className="btn btn-p" onClick={() => terminar(actual.id, [], "")}>
        Usar {actual.id}
      </button>
    ) : (
      <button type="button" className="btn btn-p" disabled={!cambiado || !material || !!impide} onClick={aplicar}>
        {usos.length ? `Aplicar a ${textoUsos(usos)}` : "Aplicar"}
      </button>
    )
  ) : (
    <button type="button" className="btn btn-p" disabled={!material} onClick={crear}>
      {pedido.alElegir ? "Crear y usar" : "Crear"}
    </button>
  );

  const grupos = TIPOS_MATERIAL.filter(vale).map((t) => ({
    titulo: NOMBRE_TIPO[t],
    elementos: m.materiales
      .filter((x) => x.tipo === t)
      .map((x) => ({ id: x.id, texto: describirMaterial(x).replace(/^[^,]*,\s*/, ""), n: usosDe(m, x.id).reduce((t2, u) => t2 + u.n, 0), mini: MINI_MATERIAL[x.tipo] })),
  }));
  const campo = (k: string) => (v: string) => setForm({ ...form, campos: { ...form.campos, [k]: v } });
  const defecto = (k: string) => /vacío, ([\d ,]+)/.exec(CAMPOS_MATERIAL[form.tipo].find(([c]) => c === k)?.[2] ?? "")?.[1]?.trim();

  return (
    <>
      <Dialogo
        titulo="Materiales"
        clase="gestor"
        onCerrar={cerrarGestor}
        pendiente={pendiente}
        fondoCierra={false}
        pie={
          <>
            <button type="button" className="btn btn-q" onClick={() => (cerrarGestor(), pedirTabla("materiales"))}>
              <Table2 size={14} />
              Abrir la tabla
            </button>
            {actual && (
              <button type="button" className="btn" onClick={() => setBorrar(actual.id)}>
                Borrar
              </button>
            )}
            {/* UI2-19: el mismo pie en todos los diálogos: lo de la pieza a la izquierda y «Cancelar» junto al principal */}
            <span className="mr-auto" />
            <button type="button" className="btn" onClick={cerrarGestor}>
              Cancelar
            </button>
            {primaria}
          </>
        }
      >
        <ListaGrupos
          titulo="materiales"
          nueva={{ texto: "Nuevo material", activa: elegido === null, onClick: () => antes(() => (setAviso(null), ir(null))) }}
          grupos={grupos}
          elegida={elegido}
          onElegir={(id) => antes(() => (setAviso(null), ir(id)))}
          pie={
            <>
              <span>Añadir de los típicos</span>
              <div className="v5-tipicos" role="group" aria-label="Materiales típicos">
                {MATERIALES_TIPICOS.filter((x) => vale(x.tipo)).map((x) => (
                  <button key={x.id} type="button" disabled={hay.has(x.id)} title={hay.has(x.id) ? "Ya está en el proyecto" : `${describirMaterial(x)}${x.tipo === "acero" ? " (el grado cuenta en las comprobaciones)" : ""}`} onClick={() => crearCon(x)}>
                    {x.id}
                  </button>
                ))}
              </div>
            </>
          }
        />
        <div
          className="v5-ges"
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.target instanceof HTMLInputElement) (actual ? (cambiado ? aplicar() : undefined) : crear());
          }}
        >
          {pedido.para && <p className="ges-para">Para {pedido.para}</p>}
          {irA && <PreguntaCambios texto={pendiente} onDescartar={() => (setIrA(null), irA())} onSeguir={() => setIrA(null)} />}
          {aviso && (
            <p className="msj ok ges-aviso" role="status">
              {aviso}
            </p>
          )}
          <CabeceraFicha
            simbolo={<span className="v5-lista-mini">{MINI_MATERIAL[form.tipo]}</span>}
            tipo={actual ? "Material" : "Material nuevo"}
            id={form.id.trim() || propuesto}
            linea={actual ? (usos.length ? `Lo ${usosTotal(usos) === 1 ? "usa" : "usan"} ${textoUsos(usos)}.` : "No lo usa ningún objeto.") : `${NOMBRE_TIPO[form.tipo]}: se crea al pulsar «Crear».`}
          >
            <Grupo rol="radiogroup" etiqueta="Tipo de material" className="seg">
              {TIPOS_MATERIAL.filter((t) => vale(t) || t === form.tipo).map((t) => (
                <button key={t} type="button" role="radio" aria-checked={form.tipo === t} data-on={form.tipo === t} title={AYUDA_TIPO[t]} onClick={() => setForm(t === form.tipo ? form : { ...vacio(t), id: form.id })}>
                  {NOMBRE_TIPO[t]}
                </button>
              ))}
            </Grupo>
          </CabeceraFicha>
          <div className="v5-ges-cuerpo">
            <div className="v5-ges-escrito">
              {impide && (
                <p className="msj warn" role="alert" data-impide>
                  {impide}
                </p>
              )}
              <h4>Lo que se escribe</h4>
              {form.tipo === "hormigon" && (
                <Campo nombre="Resistencia característica" simbolo="fck" unidad="MPa" obligatorio error={errores.fck} ayuda="La del proyecto, a 28 días. De ella salen E, fcd y fctm.">
                  <ElegirRapido etiqueta="fck típicos" opciones={["25", "30", "35", "40", "45", "50"]} valor={form.campos.fck ?? ""} onElegir={campo("fck")}>
                    <Entrada etiqueta="fck del material, MPa" valor={form.campos.fck ?? ""} onCambio={campo("fck")} error={!!errores.fck} placeholder="otro" />
                  </ElegirRapido>
                </Campo>
              )}
              <div className="v5-campos">
                {form.tipo === "madera" && (
                  <Campo nombre="Clase resistente" ancho="medio" obligatorio error={errores.clase} ayuda="C, maciza de conífera; D, de frondosa; GL, laminada.">
                    <select className="sel" aria-label="Clase resistente" value={form.campos.clase ?? ""} onChange={(e) => campo("clase")(e.target.value)}>
                      {(["C", "D", "GL"] as const).map((g) => (
                        <optgroup key={g} label={{ C: "Maciza, conífera", D: "Maciza, frondosa", GL: "Laminada encolada" }[g]}>
                          {Object.keys(CLASES_MADERA)
                            .filter((c) => c.replace(/\d.*$/, "") === g)
                            .map((c) => (
                              <option key={c}>{c}</option>
                            ))}
                        </optgroup>
                      ))}
                    </select>
                  </Campo>
                )}
                {form.tipo === "fabrica" && (
                  <>
                    <Campo nombre="Pieza" ancho="medio" obligatorio error={errores.pieza} ayuda="El ladrillo o el bloque del muro.">
                      <select className="sel" aria-label="Pieza" value={form.campos.pieza ?? ""} onChange={(e) => campo("pieza")(e.target.value)}>
                        {PIEZAS_FABRICA.map((p) => (
                          <option key={p} value={p}>
                            {NOMBRE_PIEZA_FABRICA[p].replace(/^./, (x) => x.toUpperCase())}
                          </option>
                        ))}
                      </select>
                    </Campo>
                    <Campo nombre="Pieza y mortero" simbolo="fb / fm" unidad="N/mm²" ancho="medio" error={errores.par} ayuda="La resistencia de cada uno. De ellas sale fk.">
                      <select className="sel" aria-label="Resistencia de la pieza y del mortero" value={form.campos.par ?? ""} onChange={(e) => campo("par")(e.target.value)}>
                        <option value="">Otra: escribir fk</option>
                        {(esPiezaFabrica(form.campos.pieza) ? morterosDe(form.campos.pieza) : []).map((x) => (
                          <option key={textoPar(x)}>{textoPar(x)}</option>
                        ))}
                      </select>
                    </Campo>
                    <Campo nombre="Resistencia de la fábrica" simbolo="fk" unidad="N/mm²" ancho="medio" error={errores.fk} ayuda="Vacía, la de la tabla del DB SE-F.">
                      <Entrada etiqueta="fk del material, N/mm²" valor={form.campos.fk ?? ""} onCambio={campo("fk")} error={!!errores.fk} placeholder={material?.tipo === "fabrica" ? escrito(fkFabrica({ ...material, fk: undefined }) ?? undefined) : undefined} />
                    </Campo>
                  </>
                )}
                {form.tipo !== "hormigon" && form.tipo !== "madera" && form.tipo !== "fabrica" && (
                  <Campo nombre="Módulo de elasticidad" simbolo="E" unidad="MPa" ancho="medio" obligatorio={form.tipo === "general"} error={errores.E} ayuda={form.tipo === "acero" ? "Vacío, 210 000." : "El del material."}>
                    <Entrada etiqueta="E del material, MPa" valor={form.campos.E ?? ""} onCambio={campo("E")} error={!!errores.E} placeholder={defecto("E")} />
                  </Campo>
                )}
                {form.tipo === "general" && (
                  <Campo nombre="Módulo de cortante" simbolo="G" unidad="MPa" ancho="medio" obligatorio error={errores.G} ayuda="Da la rigidez a torsión y a cortante.">
                    <Entrada etiqueta="G del material, MPa" valor={form.campos.G ?? ""} onCambio={campo("G")} error={!!errores.G} />
                  </Campo>
                )}
                <Campo nombre="Peso específico" simbolo="γ" unidad="kN/m³" ancho="medio" obligatorio={form.tipo === "general"} error={errores.peso} ayuda={form.tipo === "general" ? "Da el peso propio de las piezas." : form.tipo === "madera" ? "Da el peso propio. Vacío, el de su clase." : form.tipo === "fabrica" ? "Da el peso propio. Vacío, uno corriente." : `Da el peso propio. Vacío, ${defecto("peso")}.`}>
                  <Entrada etiqueta="peso del material, kN/m³" valor={form.campos.peso ?? ""} onCambio={campo("peso")} error={!!errores.peso} placeholder={defecto("peso")} />
                </Campo>
                {form.tipo === "hormigon" && (
                  <Campo nombre="Coeficiente de Poisson" simbolo="ν" ancho="medio" error={errores.nu} ayuda="El del hormigón sin fisurar. Vacío, 0,2.">
                    <Entrada etiqueta="nu del material" valor={form.campos.nu ?? ""} onCambio={campo("nu")} error={!!errores.nu} placeholder="0,2" />
                  </Campo>
                )}
                <Campo nombre="Nombre" ancho={form.tipo === "hormigon" ? undefined : "medio"} error={errores.id} ayuda={renombrar && !hay.has(renombrar) ? undefined : "Con él lo eligen las secciones, los forjados y los muros. Vacío, el propuesto."}>
                  <Entrada etiqueta="id del material" valor={form.id} onCambio={(v) => setForm({ ...form, id: v })} placeholder={propuesto} error={!!errores.id} />
                </Campo>
              </div>
              {renombrar && !hay.has(renombrar) && (
                <p className="v5-ges-nota">
                  El nombre dice otro fck.{" "}
                  <button type="button" className="enlace" onClick={() => setForm({ ...form, id: renombrar })}>
                    Llamarlo {renombrar}
                  </button>
                </p>
              )}
              {actual && cambiado && usos.length > 0 && <AvisoUsos cuantos={textoUsos(usos)} consejo="Para cambiar sólo algunos, cree otro material y asígneselo." />}
            </div>
            <div className="v5-ges-lado">
              <BloqueCalculado dibujo={material ? <DiagramaMaterial material={material} /> : undefined} filas={props && material ? filasMaterial(material, props) : []} nota={material?.tipo === "hormigon" ? "E es el Ecm del Código Estructural: 22·(fcm/10)^0,3 GPa, con fcm = fck + 8. Más fck es más rigidez: menos flecha y desplome, y otro reparto si hay varios hormigones." : material?.tipo === "madera" ? "E y G son los medios de la clase. La clase de servicio y la resistencia al fuego van en «Obra»." : material?.tipo === "acero" ? "El cálculo sólo usa E, G y γ. El grado (S275 o S355) se lee del nombre y manda en las comprobaciones." : undefined} />
            </div>
          </div>
          {error && (
            <p className="msj fail ges-error" role="alert">
              {error}
            </p>
          )}
        </div>
      </Dialogo>
      {borrar && (
        <DialogoBorrar
          ids={[borrar]}
          onCerrar={(hecho) => {
            setBorrar(null);
            if (!hecho) return;
            setAviso(hecho);
            ir(m.materiales.find((x) => x.id !== borrar)?.id ?? null);
          }}
        />
      )}
    </>
  );
}

