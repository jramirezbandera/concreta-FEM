/**
 * Inspector de un objeto físico: sus datos tal como están en el proyecto (nada se resume ni se
 * esconde), sus diagnósticos y, con el cálculo, el acceso a sus resultados. Desde V2a, los datos de
 * lo que se edita por tablas son un formulario (`FormularioObjeto`); desde V2b, todo el modelo
 * físico (sin tablas, sólo un proyecto de sólo lectura).
 */
import { Box, Crosshair, X } from "lucide-react";
import { IcEscalera, IcFachada, IcFaldon, IcApoyo, IcApoyoLineal, IcBanda, IcBarra, IcLosaCimentacion, IcCarga, IcCasos, IcEjes, IcForjado, IcMateriales, IcFabrica, IcMuro, IcPilar, IcPlanta, IcSecciones, IcViga } from "../armazon/iconos.tsx";
import { Cabecera, ListaDiagnosticos, Seccion } from "../componentes/comunes.tsx";
import { useVisor } from "../contexto.ts";
import { fmt } from "../fmt.ts";
import { usePedido } from "../sesion/usePedido.ts";
import { FormularioObjeto, tablaDe } from "../editor/Formulario.tsx";
import type { ModeloFisico } from "../../../src/compilador/fisico.ts";
import { resumenObjeto } from "../../../src/editor/resumenObjeto.ts";
import { objetosTabla, type NombreTabla } from "../../../src/editor/tablas.ts";

/** La longitud de una polilínea del proyecto, m, y su número de tramos; null si no lo es. */
function longitudPolilinea(ps: unknown): { L: number; n: number } | null {
  if (!Array.isArray(ps) || ps.length < 2 || !ps.every((p) => Array.isArray(p) && typeof p[0] === "number" && typeof p[1] === "number")) return null;
  let L = 0;
  for (let i = 1; i < ps.length; i++) L += Math.hypot(ps[i][0] - ps[i - 1][0], ps[i][1] - ps[i - 1][1]);
  return { L, n: ps.length - 1 };
}

/** El tipo de un objeto como lo llama la app: losas y paños son forjados, con su tipo (la tabla Forjados). */
export function etiquetaTipo(o: { tipo: string; datos: Record<string, unknown> }): string {
  if (o.tipo === "losa" && o.datos.cimentacion) return "losa de cimentación";
  if (o.tipo === "losa") return `forjado · ${o.datos.reticular ? "reticular" : "losa maciza"}`;
  if (o.tipo === "paño") return "forjado · unidireccional";
  return o.tipo;
}

/** El tipo de un objeto por su tabla, mientras el worker no ha contestado (recién elegido, o compilando). */
export const UNO_DE_TABLA: Partial<Record<NombreTabla, string>> = {
  forjados: "forjado", ejes: "eje", plantas: "planta", pilares: "pilar", vigas: "viga", barras: "barra", faldones: "faldón", fachadas: "fachada", escaleras: "escalera", muros: "muro", murosFabrica: "muro de fábrica", apoyos: "apoyo", apoyosLineales: "apoyo lineal", cargas: "carga", casos: "caso", secciones: "sección", materiales: "material",
};
const tipoLocal = (tabla: NombreTabla, datos: Record<string, unknown>): string => tabla === "forjados" ? ("espesor" in datos ? "losa" : "paño") : (UNO_DE_TABLA[tabla] ?? "objeto");

/** El icono de cada tipo de objeto, el de su herramienta en la barra. */
const ICONO_TIPO: Record<string, Parameters<typeof Cabecera>[0]["icono"]> = {
  planta: IcPlanta,
  pilar: IcPilar,
  viga: IcViga,
  barra: IcBarra,
  vigueta: IcViga,
  losa: IcForjado,
  paño: IcForjado,
  faldón: IcFaldon,
  fachada: IcFachada,
  escalera: IcEscalera,
  muro: IcMuro,
  "muro de fábrica": IcFabrica,
  apoyo: IcApoyo,
  "apoyo lineal": IcApoyoLineal,
  banda: IcBanda,
  carga: IcCarga,
  caso: IcCasos,
  sección: IcSecciones,
  material: IcMateriales,
  eje: IcEjes,
};

/** Un valor del proyecto en texto: números como están, puntos como (x; y), lo demás en JSON. */
export function valorCampo(v: unknown): string {
  if (typeof v === "number") return String(v).replace(".", ",");
  if (typeof v === "string" || typeof v === "boolean") return String(v);
  if (Array.isArray(v) && v.every((p) => Array.isArray(p) && p.every((x) => typeof x === "number"))) return v.map((p: number[]) => `(${p.map((x) => String(x).replace(".", ",")).join("; ")})`).join(" ");
  return JSON.stringify(v);
}

/**
 * La planta en la que mirar un objeto del proyecto: la suya o, en un pilar o un muro, la actual si la
 * atraviesa (si no, la de arriba). null si es ésta o no se sabe.
 */
export function plantaDeObjeto(m: ModeloFisico, id: string, actual: string | null): string | null {
  const tabla = tablaDe(m, id);
  const d = tabla ? (objetosTabla(m, tabla).find((x) => x.id === id) as { planta?: string; desde?: string; hasta?: string } | undefined) : undefined;
  const plantas = m.plantas.map((p) => p.id);
  let r: string | null = null;
  if (d?.planta) r = d.planta;
  else if (d?.desde && d.hasta) {
    const [a, b, k] = [plantas.indexOf(d.desde), plantas.indexOf(d.hasta), actual ? plantas.indexOf(actual) : -1];
    if (!(k >= b && k < a)) r = d.hasta;
  }
  return r !== null && r !== actual && plantas.includes(r) ? r : null;
}

export function Inspector({ id }: { id: string }) {
  const { proyecto, setSeleccion, setPlanta, planta, irA } = useVisor();
  const e = proyecto.estado!;
  const r = usePedido(proyecto.cliente, { tipo: "objeto", id });
  const o = r.datos;
  const plantasIds = e.plantas.map((p) => p.id);
  const ed = proyecto.edicion;
  const tabla = ed ? tablaDe(ed.proyecto.modelo, id) : null;
  // M-32: la longitud de una viga, un muro o un apoyo lineal y sus tramos, en la cabecera («puntos» es un texto)
  const local = ed && tabla ? objetosTabla(ed.proyecto.modelo, tabla).find((x) => x.id === id) : undefined;
  const largo = longitudPolilinea(((local ?? o?.datos) as { puntos?: unknown } | undefined)?.puntos);
  // V5: lo que define a la pieza, en una línea («P40x40 · HA-30 · de PB a CUB (6,20 m)»)
  const resumen = ed && tabla && local ? resumenObjeto(ed.proyecto.modelo, tabla, local) : null;

  // Lo editado manda, como en `localizar`: con el worker por la versión anterior, el tipo ya es el de ahora
  const que = local && tabla ? { tipo: tipoLocal(tabla, local as unknown as Record<string, unknown>), datos: local as unknown as Record<string, unknown> } : o;

  /** Planta donde mirar el objeto: la suya o, en un pilar o un muro, la actual si la atraviesa (si no, la de arriba). */
  const localizar = () => {
    // Lo editado manda: el worker puede ir aún por la versión anterior
    const local = ed && tabla ? objetosTabla(ed.proyecto.modelo, tabla).find((x) => x.id === id) : undefined;
    const d = (local ?? o?.datos) as { planta?: string; desde?: string; hasta?: string } | undefined;
    if (!d) return;
    if (d.planta) setPlanta(d.planta);
    else if (d.desde && d.hasta) {
      const [a, b] = [plantasIds.indexOf(d.desde), plantasIds.indexOf(d.hasta)];
      const k = planta ? plantasIds.indexOf(planta) : -1;
      if (!(k >= b && k < a)) setPlanta(d.hasta);
    }
  };

  return (
    <>
      <Cabecera icono={(que && (que.tipo === "losa" && que.datos.cimentacion ? IcLosaCimentacion : ICONO_TIPO[que.tipo])) ?? Box} tipo={que ? etiquetaTipo(que) : "objeto"} titulo={id} mono detalle={resumen ?? (largo ? `${fmt(largo.L, 2)} m${largo.n > 1 ? ` en ${largo.n} tramos` : ""}` : undefined)}>
        <button type="button" className="ib" style={{ width: 28, height: 28 }} aria-label="Localizar" onClick={localizar} disabled={!o && !tabla} title="Localizar: ir a su planta">
          <Crosshair size={16} />
        </button>
        <button type="button" className="ib" style={{ width: 28, height: 28 }} aria-label="Cerrar" title="Soltar (Esc)" onClick={() => setSeleccion(null)}>
          <X size={16} />
        </button>
      </Cabecera>
      {ed && tabla && <FormularioObjeto id={id} tabla={tabla} />}
      {r.diagnosticos && !tabla && <p className="msj warn">{r.diagnosticos.map((d) => d.mensaje).join(" ")} (puede que ya no exista en esta versión del proyecto).</p>}
      {r.diagnosticos && tabla && <p className="nota">Compilando la versión nueva…</p>}
      {o && (
        <>
          {!tabla && (
          <Seccion titulo="Datos del proyecto">
            <table className="tb">
              <tbody>
                {Object.entries(o.datos).map(([k, v]) => (
                  <tr key={k}>
                    <td className="txt" style={{ color: "var(--color-text-secondary)", width: 110 }}>
                      {k}
                    </td>
                    <td className="txt mono" style={{ textAlign: "left", wordBreak: "break-word" }}>
                      {valorCampo(v)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Seccion>
          )}
          {e.calculado && (o.tipo === "pilar" || o.tipo === "viga" || o.tipo === "vigueta" || o.tipo === "losa" || o.tipo === "muro") && (
            <Seccion titulo="Resultados">
              <div className="flex flex-wrap gap-2 px-3.5 py-2">
                {o.tipo === "pilar" && (
                  <button type="button" className="btn" onClick={() => irA("resultados", "pilares")}>
                    Ver en Resultados
                  </button>
                )}
                {(o.tipo === "viga" || o.tipo === "vigueta") && (
                  <button type="button" className="btn" onClick={() => irA("resultados", "diagramas")}>
                    Ver en Resultados
                  </button>
                )}
                {(o.tipo === "losa" || o.tipo === "muro") && (
                  <button type="button" className="btn" onClick={() => irA("resultados", o.tipo === "losa" ? "losas" : "muros")}>
                    Ver en Resultados
                  </button>
                )}
              </div>
            </Seccion>
          )}
          <Seccion titulo="Diagnósticos" valor={fmt(o.diagnosticos.length, 0)}>
            <ListaDiagnosticos ds={o.diagnosticos} />
          </Seccion>
        </>
      )}
    </>
  );
}
