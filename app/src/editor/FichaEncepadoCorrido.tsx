/**
 * Propiedades del encepado corrido de un muro, elegido en Modelo (fase EP4). Como el de un pilar, es un dato
 * de `armado`, fuera del modelo: cambiarlo no recalcula.
 *
 * Cómo van los micropilotes (vacío, lo propone Comprobación), su lindero, quién se lleva el empuje, su
 * hormigón y las tierras. Su armado se ve y se cambia en Comprobación · Encepados.
 */
import { Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { puertasDe } from "../../../src/comprobaciones/armadoEncepadoCorrido.ts";
import { DATOS_MICROPILOTES, textoMicropilote } from "../../../src/comprobaciones/armadoEncepados.ts";
import type { CaraMuro } from "../../../src/comprobaciones/armadoMuros.ts";
import { encepadosDibujo } from "../../../src/editor/encepados.ts";
import { dibujosCorridos, encepadoCorridoCambiado, leerIdEncepadoCorrido, operacionEncepadosCorridos, resumenEncepadoCorrido, type EncepadoCorrido } from "../../../src/editor/encepadosCorridos.ts";
import { motivoSinCorrida } from "../../../src/editor/zapatasCorridas.ts";
import { IcEncepado } from "../armazon/iconos.tsx";
import { Cabecera, Seccion } from "../componentes/comunes.tsx";
import { useVisor } from "../contexto.ts";
import { NumeroCampo, Segmentado } from "../dibujo/Plantilla.tsx";
import { fmt, textoApp } from "../fmt.ts";
import { CroquisEncepadoCorrido } from "./CroquisEncepadoCorrido.tsx";

type Cambio = { [K in keyof EncepadoCorrido]?: EncepadoCorrido[K] | undefined };

export function FichaEncepadoCorrido({ id }: { id: string }) {
  const { proyecto, setElegidos } = useVisor();
  const ed = proyecto.edicion;
  const [error, setError] = useState<string | null>(null);
  const m = ed?.proyecto.modelo;
  const armado = ed?.proyecto.armado;
  const obra = ed?.proyecto.obra;
  const muro = m ? leerIdEncepadoCorrido(m, armado, id) : null;
  const dibujo = useMemo(() => (m && muro ? dibujosCorridos(m, encepadosDibujo(armado, obra)).get(muro) : undefined), [m, armado, obra, muro]);
  if (!ed || !m || !muro) return null;
  const e = armado!.encepadosCorridos![muro]!;
  const w = (m.muros ?? []).find((x) => x.id === muro)!;
  const motivo = motivoSinCorrida(m, w);
  const cambiar = (c: Cambio, que: string) => {
    const r = encepadoCorridoCambiado(e, c);
    if (!r.ok) return setError(r.mensaje);
    const a = ed.editar(operacionEncepadosCorridos(armado, { [muro]: r.encepado }), `${que} del encepado corrido de ${muro}`);
    setError(a.ok ? null : a.errores.map((x) => textoApp(x.mensaje)).join(" "));
  };
  const articulado = w.base === "articulado";
  const perforacion = obra?.micropilotes?.perforacion ?? DATOS_MICROPILOTES.perforacion;
  const micro = armado?.micropilote;
  const hormigones = m.materiales.filter((x) => x.tipo === "hormigon");
  const dePorObra = obra?.materiales?.zapatas;
  const n = dibujo?.micropilotes.length;
  return (
    <div role="region" aria-label={`Encepado corrido de ${muro}`} data-ficha-encepado-corrido>
      <Cabecera icono={IcEncepado} tipo="Encepado corrido" titulo={`Encepado de ${muro}`} detalle={motivo ? `${motivo} No se comprueba.` : `En ${w.desde}, bajo todo el muro (${fmt(w.espesor * 100, 0)} cm). No entra en el cálculo: el muro va ${articulado ? "articulado" : "empotrado"} en su base.`} />
      {dibujo && n ? <CroquisEncepadoCorrido g={{ tipo: "encepadoCorrido", puntos: w.puntos.map((p) => [p[0], p[1]]), espesor: w.espesor, puertas: puertasDe(w), anillos: dibujo.planta.anillos, micropilotes: dibujo.micropilotes.map((punto) => ({ punto, s: 0, maxima: 0, minima: 0 })), perforacion, ...(micro ? { micropilote: micro } : {}) }} armado={e} recubrimiento={obra?.armado?.recubrimientoZapatas ?? 50} activo={null} soloPlanta /> : null}
      <Seccion titulo="Micropilotes" valor={n ? `${n} en total` : resumenEncepadoCorrido(e) === "sin medidas (las propone Comprobación)" ? "los propone Comprobación" : ""}>
        <div className="py-1">
          <Segmentado
            etiqueta="cómo van"
            valor={e.filas === undefined ? "" : String(e.filas)}
            opciones={[
              ["", "Auto"],
              ["1", "Una fila"],
              ["tresbolillo", "Tresbolillo"],
              ["2", "Dos filas"],
            ]}
            onCambio={(v) => cambiar({ filas: v === "" ? undefined : v === "tresbolillo" ? v : (Number(v) as 1 | 2) }, "Filas")}
            ayuda={
              e.filas === 1 && !articulado
                ? "Una fila no aguanta el momento de un muro empotrado: ponga dos o articule su base."
                : e.filas === undefined
                  ? articulado
                    ? "Una fila: la base del muro va articulada."
                    : "Al tresbolillo: la base del muro va empotrada. Articulada, iría en una fila."
                  : undefined
            }
          />
          <NumeroCampo etiqueta="Separación" unidad="m" valor={e.separacion} vacio="la propuesta" onCambio={(v) => cambiar({ separacion: v }, "Separación")} ayuda="La mayor, a lo largo del muro. Va además uno en cada esquina, extremo y jamba, y bajo cada pilar." />
          {e.filas !== 1 && <NumeroCampo etiqueta="Entre filas" unidad="m" valor={e.entreFilas} vacio="la propuesta" onCambio={(v) => cambiar({ entreFilas: v }, "Distancia entre filas")} ayuda="De eje a eje, a través del muro." />}
          <NumeroCampo etiqueta="Canto" unidad="m" valor={e.h} vacio="el propuesto" onCambio={(v) => cambiar({ h: v }, "Canto")} ayuda="Vacío, lo propone Comprobación." />
        </div>
      </Seccion>
      <Seccion titulo="Posición" valor={e.lindero ? `medianera a la ${e.lindero}` : "centrado"}>
        <div className="py-1">
          <Segmentado
            etiqueta="medianera"
            valor={e.lindero ?? "ninguno"}
            opciones={[
              ["ninguno", "No"],
              ["izquierda", "Izquierda"],
              ["derecha", "Derecha"],
            ]}
            onCambio={(v: "ninguno" | CaraMuro) => cambiar({ lindero: v === "ninguno" ? undefined : v }, "Lindero")}
            ayuda={e.lindero ? "El encepado no pasa de esa cara y los micropilotes se retiran hacia dentro." : undefined}
          />
        </div>
      </Seccion>
      <Seccion titulo="Empuje en la base" valor={e.solera ? "a la solera" : "a los micropilotes"}>
        <div className="py-1">
          <Segmentado
            etiqueta="lo lleva"
            valor={e.solera ? "solera" : "micropilotes"}
            opciones={[
              ["micropilotes", "Micropilotes"],
              ["solera", "Solera"],
            ]}
            onCambio={(v) => cambiar({ solera: v === "solera" ? true : undefined }, "Empuje")}
            ayuda={e.solera ? "Tiene que estar hecha antes de rellenar y apoyarse en el muro de enfrente. No se comprueba." : "La fuerza horizontal dobla los tubos: suele pedir más."}
          />
        </div>
      </Seccion>
      <Seccion titulo="Hormigón y tierras">
        <div className="py-1">
          <label className="campo">
            <span>Hormigón</span>
            <select className="sel w-full" value={e.material ?? ""} onChange={(x) => cambiar({ material: x.target.value || undefined }, "Hormigón")}>
              <option value="">{dePorObra ? `El de la obra (${dePorObra})` : "El de la obra (HA-25 si no hay)"}</option>
              {hormigones.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.id}
                </option>
              ))}
            </select>
          </label>
          <NumeroCampo etiqueta="Tierras encima" unidad="m" valor={e.tierras} cero vacio={obra?.terreno?.tierras !== undefined ? `las de la obra (${fmt(obra.terreno.tierras, 2)} m)` : "las de la obra"} onCambio={(v) => cambiar({ tierras: v }, "Tierras")} ayuda="Sobre lo que sobresale del muro; su peso va a los micropilotes." />
        </div>
      </Seccion>
      <Seccion titulo="Armado" valor={e.inferior ? "en Comprobación" : "sin armar"}>
        <p className="nota">
          {micro ? `Micropilote de la obra: ${textoMicropilote(micro, perforacion)}. ` : "El micropilote es el mismo en toda la obra. "}
          Se {e.inferior ? "cambia" : "propone y se cambia"} en Comprobación · Encepados.
        </p>
      </Seccion>
      <div className="flex gap-2 px-3.5 py-2">
        <button
          type="button"
          className="btn"
          onClick={() => {
            const a = ed.editar(operacionEncepadosCorridos(armado, { [muro]: null }), `Quitar el encepado corrido de ${muro}`);
            if (a.ok) setElegidos([]);
            else setError(a.errores.map((x) => textoApp(x.mensaje)).join(" "));
          }}
          title="Quita el encepado corrido del proyecto: el cálculo no cambia, pero ya no se comprueba la cimentación del muro"
        >
          <Trash2 size={14} aria-hidden="true" /> Quitar el encepado
        </button>
      </div>
      {error && <p className="msj fail">{error}</p>}
    </div>
  );
}
