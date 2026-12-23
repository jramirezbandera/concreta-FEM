/**
 * Fase EP3 (`docs/fem3d/encepados.md` §8): Propiedades de los encepados elegidos en Modelo. El encepado
 * es un dato de `armado.encepados`, fuera del modelo: cambiarlo no recalcula.
 *
 * - Cuántos micropilotes, su separación, el giro y el canto (vacíos, los propone Comprobación), con su
 *   planta y su sección a escala; el hormigón y las tierras de encima. Lo escrito es del usuario:
 *   «Proponer» lo respeta.
 * - Varios: lo común, con «varios» donde no lo es; lo que se escribe va a todos, en un paso de deshacer.
 *
 * El armado y el micropilote (uno para toda la obra) van en Comprobación.
 */
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { DATOS_MICROPILOTES, NUMEROS_MICROPILOTES, textoMicropilote, type Encepado, type NumeroMicropilotes } from "../../../src/comprobaciones/armadoEncepados.ts";
import { conMedidasEncepado, encepadosCambiados, leerIdEncepado, operacionEncepados, resumenEncepado } from "../../../src/editor/encepados.ts";
import { geometriaZapata } from "../../../src/editor/zapatas.ts";
import { IcEncepado } from "../armazon/iconos.tsx";
import { Cabecera, Seccion } from "../componentes/comunes.tsx";
import { useVisor } from "../contexto.ts";
import { NumeroCampo, Segmentado } from "../dibujo/Plantilla.tsx";
import { fmt, textoApp } from "../fmt.ts";
import { CroquisEncepado } from "./CroquisEncepado.tsx";

/** El valor común de un campo en varios encepados: `undefined` si ninguno lo tiene, `VARIOS` si no coincide. */
const VARIOS = Symbol("varios");
function comun<K extends keyof Encepado>(es: readonly Encepado[], k: K): Encepado[K] | typeof VARIOS {
  const v = es[0]![k];
  return es.every((e) => e[k] === v) ? v : VARIOS;
}

export function FichaEncepados({ ids }: { ids: string[] }) {
  const { proyecto, setElegidos } = useVisor();
  const ed = proyecto.edicion;
  const [error, setError] = useState<string | null>(null);
  if (!ed) return null;
  const m = ed.proyecto.modelo;
  const armado = ed.proyecto.armado;
  const obra = ed.proyecto.obra;
  const pilares = ids.map((id) => leerIdEncepado(m, armado, id)).filter((p): p is string => p !== null);
  if (!pilares.length) return null;
  const es = Object.fromEntries(pilares.map((p) => [p, armado!.encepados![p]!]));
  const lista = Object.values(es);
  const varios = pilares.length > 1;
  const de = varios ? `${pilares.length} encepados` : `el encepado de ${pilares[0]}`;
  const editar = (cambios: Record<string, Encepado | null>, etiqueta: string): boolean => {
    const a = ed.editar(operacionEncepados(armado, cambios), etiqueta);
    setError(a.ok ? null : a.errores.map((e) => textoApp(e.mensaje)).join(" "));
    return a.ok;
  };
  const cambiar = (c: Partial<Encepado>, que: string) => {
    const r = encepadosCambiados(es, c);
    if (!r.ok) return setError(r.mensaje);
    editar(r.encepados, `${que} de ${de}`);
  };
  const n = comun(lista, "n");
  const giro = lista.every((e) => (e.giro ?? 0) === (lista[0]!.giro ?? 0)) ? (lista[0]!.giro ?? 0) : VARIOS;
  const numero = (k: "separacion" | "separacionX" | "h" | "tierras") => {
    const v = comun(lista, k);
    return v === VARIOS ? { valor: undefined, vacio: "varios" } : { valor: v as number | undefined, vacio: undefined };
  };
  const sep = numero("separacion");
  const sepX = numero("separacionX");
  const h = numero("h");
  const tierras = numero("tierras");
  const material = comun(lista, "material");
  const hormigones = m.materiales.filter((x) => x.tipo === "hormigon");
  const dePorObra = obra?.materiales?.zapatas;
  const g = varios ? null : geometriaZapata(m, pilares[0]!);
  const e = lista[0]!;
  const perforacion = obra?.micropilotes?.perforacion ?? DATOS_MICROPILOTES.perforacion;
  const micro = armado?.micropilote;
  const armados = lista.filter((x) => x.inferior).length;
  return (
    <div role="region" aria-label={varios ? "Encepados elegidos" : `Encepado de ${pilares[0]}`} data-ficha-encepado>
      <Cabecera
        icono={IcEncepado}
        tipo={varios ? "Encepados" : "Encepado"}
        titulo={varios ? `${pilares.length} encepados` : `Encepado de ${pilares[0]}`}
        detalle={varios ? pilares.join(", ") : `${g ? `En ${g.planta}, bajo ${pilares[0]}. ` : ""}No entra en el cálculo: el pilar va empotrado en su base.`}
      />
      {g && conMedidasEncepado(e) && (
        <CroquisEncepado g={{ tipo: "encepado", pilar: { cx: g.cx, cy: g.cy, circular: g.circular }, giro: g.giro, perforacion, ...(micro ? { micropilote: micro } : {}) }} armado={e} recubrimiento={obra?.armado?.recubrimientoZapatas ?? 50} activo={null} soloPlanta />
      )}
      <Seccion titulo="Micropilotes" valor={varios ? (n === VARIOS ? "varios" : n === undefined ? "los propone Comprobación" : `${n} en cada uno`) : e.n === undefined ? "los propone Comprobación" : resumenEncepado(e).split(" · ")[0]}>
        <div className="py-1">
          <Segmentado
            etiqueta="cuántos"
            valor={n === VARIOS ? "varios" : n === undefined ? "" : String(n)}
            opciones={[["", "Auto"], ...NUMEROS_MICROPILOTES.map((x) => [String(x), String(x)] as const)]}
            onCambio={(v) => cambiar({ n: v === "" ? undefined : (Number(v) as NumeroMicropilotes) } as Partial<Encepado>, "Micropilotes")}
            ayuda={n === 2 ? "Con dos hace falta una viga de cimentación de lado, que se lleve su momento." : n === undefined ? "Auto: los que proponga Comprobación." : undefined}
          />
          <NumeroCampo etiqueta="Separación" unidad="m" valor={sep.valor} vacio={sep.vacio ?? "la propuesta"} onCambio={(v) => cambiar({ separacion: v } as Partial<Encepado>, "Separación")} ayuda="Entre ejes de micropilotes: como poco, tres diámetros y 0,75 m." />
          {n === 6 && <NumeroCampo etiqueta="Entre columnas" unidad="m" valor={sepX.valor} vacio={sepX.vacio ?? "la misma"} onCambio={(v) => cambiar({ separacionX: v } as Partial<Encepado>, "Separación entre columnas")} ayuda="La distancia entre las dos filas de tres." />}
          <Segmentado
            etiqueta="giro"
            valor={giro === VARIOS ? "varios" : String(giro)}
            opciones={[
              ["0", "0°"],
              ["90", "90°"],
            ]}
            onCambio={(v) => cambiar({ giro: v === "90" ? 90 : undefined } as Partial<Encepado>, "Giro")}
          />
          <NumeroCampo etiqueta="Canto" unidad="m" valor={h.valor} vacio={h.vacio ?? "el propuesto"} onCambio={(v) => cambiar({ h: v } as Partial<Encepado>, "Canto")} ayuda="Vacío, lo propone Comprobación." />
        </div>
      </Seccion>
      <Seccion titulo="Hormigón y tierras">
        <div className="py-1">
          <label className="campo">
            <span>Hormigón</span>
            <select className="sel w-full" value={material === VARIOS ? "varios" : (material ?? "")} onChange={(x) => cambiar({ material: x.target.value || undefined } as Partial<Encepado>, "Hormigón")}>
              {material === VARIOS && (
                <option value="varios" disabled>
                  Varios
                </option>
              )}
              <option value="">{dePorObra ? `El de la obra (${dePorObra})` : "El de la obra (HA-25 si no hay)"}</option>
              {hormigones.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.id}
                </option>
              ))}
            </select>
          </label>
          <NumeroCampo etiqueta="Tierras encima" unidad="m" valor={tierras.valor} cero vacio={tierras.vacio ?? (obra?.terreno?.tierras !== undefined ? `las de la obra (${fmt(obra.terreno.tierras, 2)} m)` : "las de la obra")} onCambio={(v) => cambiar({ tierras: v } as Partial<Encepado>, "Tierras")} ayuda="Sobre su cara superior; vacío, las de Datos de la obra." />
        </div>
      </Seccion>
      <Seccion titulo="Armado" valor={armados === lista.length ? "en Comprobación" : armados ? `${armados} de ${lista.length}` : "sin armar"}>
        <p className="nota">
          {micro ? `Micropilote de la obra: ${textoMicropilote(micro, perforacion)}. ` : "El micropilote es el mismo en toda la obra. "}
          Se {armados === lista.length ? "cambian" : "proponen y se cambian"} en Comprobación · Encepados.
        </p>
      </Seccion>
      <div className="flex gap-2 px-3.5 py-2">
        <button
          type="button"
          className="btn"
          onClick={() => {
            if (editar(Object.fromEntries(pilares.map((p) => [p, null])), `Quitar ${de}`)) setElegidos([]);
          }}
          title="Quita el encepado del proyecto: el pilar sigue empotrado en el cálculo, pero ya no se comprueba su cimentación"
        >
          <Trash2 size={14} aria-hidden="true" /> {varios ? `Quitar los ${pilares.length}` : "Quitar el encepado"}
        </button>
      </div>
      {error && <p className="msj fail">{error}</p>}
    </div>
  );
}
