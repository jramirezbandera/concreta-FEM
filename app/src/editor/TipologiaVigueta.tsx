/**
 * De qué son las viguetas de un forjado unidireccional, en Propiedades (fase UN,
 * `docs/fem3d/unidireccionales.md`): de hormigón, por sus medidas (la sección en T sale de ellas);
 * metálicas o de madera, por su sección. Cambiarlo escribe en un paso de deshacer todo lo de la otra
 * clase; si el proyecto no tiene ningún perfil (o ninguna escuadría), se abre el gestor para crearlo.
 */
import { textoNumero, type Fila } from "../../../src/editor/celdas.ts";
import { comoUna, materialPropuesto } from "../../../src/editor/gestores.ts";
import { leerChapa, textoChapa } from "../../../src/editor/chapas.ts";
import { aChapa, CHAPA_TIPICA, DEF_TABLAS, tipologiaFila, VIGUETA_TIPICA, viguetaFila, type Contexto, type TipologiaVigueta } from "../../../src/editor/tablas.ts";
import { operacionFila } from "../../../src/editor/edicion.ts";
import { useVisor } from "../contexto.ts";
import { DatosChapa } from "./ChapaPanel.tsx";
import { TipologiasVigueta } from "./DibujosForjado.tsx";
import { abrirGestor } from "./referencia.tsx";

/** Al dejar de ser de chapa: sin ella ni su canto, y a un intereje de viguetas (el suyo era el de las franjas de cálculo). */
const sinChapa = (f: Fila): Record<string, string> => ((f.chapa ?? "").trim() ? { chapa: "", espesor: "", intereje: textoNumero(VIGUETA_TIPICA.intereje) } : {});

/** Lo que cambia en la fila al pasar a unas viguetas de hormigón: sus medidas, las de su T si la tiene. */
export function aHormigon(fila: Fila, ctx: Contexto, deObra?: string): Record<string, string> {
  const s = tipologiaFila(fila, ctx) === "chapa" ? undefined : viguetaFila(fila, ctx);
  const T = s?.forma === "T" ? s : undefined;
  const V = VIGUETA_TIPICA;
  const m9 = (v: number) => textoNumero(Math.round(v * 1e9) / 1e9);
  return {
    ...sinChapa(fila),
    seccion: "",
    continuas: "",
    nervio: m9(T?.bw ?? V.nervio),
    cantoBovedilla: m9(T ? T.h - T.hf : V.bovedilla),
    capa: m9(T?.hf ?? V.capa),
    material: T?.material ?? ((fila.chapa ?? "").trim() && (fila.material ?? "").trim() ? fila.material! : materialPropuesto(ctx.modelo, "hormigon", deObra)),
  };
}

/** Lo que cambia al pasar a unas viguetas con su sección: metálicas (con capa, vano a vano) o de madera. */
export function aSeccion(tipo: "metalica" | "madera", seccion: string): Record<string, string> {
  const comun = { seccion, nervio: "", cantoBovedilla: "", material: "", pp: "" };
  return tipo === "metalica" ? { ...comun, capa: textoNumero(VIGUETA_TIPICA.capa), continuas: "no" } : { ...comun, capa: "", continuas: "", bovedilla: "", relleno: "", procedencia: "" };
}

export function TipologiaViguetaPanel({ id, fila, ctx, escribirVarios }: { id: string; fila: Fila; ctx: Contexto; escribirVarios: (c: Readonly<Record<string, string>>) => void }) {
  const { proyecto } = useVisor();
  const ed = proyecto.edicion;
  const tp = tipologiaFila(fila, ctx);
  const m = ctx.modelo;
  const obra = ed?.proyecto.obra?.materiales?.forjados;
  const cambiar = (a: TipologiaVigueta) => {
    if (a === "hormigon") return escribirVarios({ ...aHormigon(fila, ctx, obra), ...(tp === "seccion" ? {} : { pp: "" }) });
    if (a === "chapa") return escribirVarios(aChapa(CHAPA_TIPICA.chapa, (fila.material ?? "").trim() || (viguetaFila(fila, ctx)?.forma === "T" ? viguetaFila(fila, ctx)!.material : materialPropuesto(m, "hormigon", obra))));
    const familia = a === "metalica" ? "acero" : "madera";
    const suya = m.secciones.find((s) => m.materiales.find((x) => x.id === s.material)?.tipo === familia);
    if (suya) return escribirVarios({ ...sinChapa(fila), ...aSeccion(a, suya.id) });
    abrirGestor({
      coleccion: "secciones",
      nueva: true,
      familia,
      para: `la vigueta de ${id}`,
      alElegir: (seccion, crear) => {
        if (!ed) return null;
        const t = operacionFila(m, "forjados", id, { ...fila, ...sinChapa(fila), ...aSeccion(a, seccion) });
        if (!t.ok) return t.errores.map((e) => `${DEF_TABLAS.forjados.columnas.find((c) => c.clave === e.columna)?.titulo ?? ""} ${e.mensaje}`.trim()).join(" · ");
        const r = ed.editar(comoUna([...crear, t.operacion]), `${id} · viguetas ${a === "metalica" ? "metálicas" : "de madera"}`);
        return r.ok ? null : r.errores.map((e) => e.mensaje).join(" ");
      },
    });
  };
  const T = tp === "seccion" ? viguetaFila(fila, ctx) : undefined;
  return (
    <div className="v5-vinculo">
      <TipologiasVigueta valor={tp === "seccion" ? "hormigon" : tp === "otra" ? null : tp} onCambio={cambiar} />
      {T?.forma === "T" && (
        <p className="nota">
          Lleva la sección «{T.id}».{" "}
          <button type="button" className="text-accent hover:underline" onClick={() => cambiar("hormigon")}>
            Darla por sus medidas
          </button>
        </p>
      )}
    </div>
  );
}

/** La chapa de la fila, con lo que da su ficha (UN4); nada si el forjado no es de chapa. */
export function ChapaDeFila({ fila, escribirVarios }: { fila: Fila; escribirVarios: (c: Readonly<Record<string, string>>) => void }) {
  const c = (fila.chapa ?? "").trim() ? leerChapa(fila.chapa!) : null;
  return c && typeof c === "object" ? <DatosChapa c={c} onCambio={(x) => escribirVarios({ chapa: textoChapa(x) })} /> : null;
}
