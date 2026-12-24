/**
 * Propiedades de la zapata corrida de un muro, elegida en Modelo (MU5). Como la aislada, es un dato de
 * `armado.zapatasCorridas`, fuera del modelo: cambiarla no recalcula.
 *
 * Su lindero (sin lindero, o la cara del muro en la medianera) y cómo se equilibra entonces, sus vuelos y
 * su canto (vacíos, los propone Comprobación), o el vuelo de la zapata común, su hormigón y las tierras
 * que lleva encima. Su parrilla se ve y se cambia en Comprobación · Zapatas. Cada cambio, un paso de deshacer.
 */
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { textoBarrasZapata } from "../../../src/comprobaciones/armado.ts";
import type { RepartoCorrida } from "../../../src/comprobaciones/armadoCorridas.ts";
import { balastoCalculo } from "../../../src/agente/cimentacionCalculo.ts";
import { esFabrica } from "../../../src/compilador/fabrica.ts";
import type { CaraMuro } from "../../../src/comprobaciones/armadoMuros.ts";
import { corridaCambiada, leerIdZapataCorrida, motivoSinCorrida, operacionCorridas, pilaresParaCentradora, textoZapataCorrida, type ZapataCorrida } from "../../../src/editor/zapatasCorridas.ts";
import { IcZapata } from "../armazon/iconos.tsx";
import { Cabecera, Seccion } from "../componentes/comunes.tsx";
import { useVisor } from "../contexto.ts";
import { NumeroCampo, Segmentado } from "../dibujo/Plantilla.tsx";
import { fmt, textoApp } from "../fmt.ts";

export function FichaCorrida({ id: idSel }: { id: string }) {
  const { proyecto, setElegidos } = useVisor();
  const ed = proyecto.edicion;
  const [error, setError] = useState<string | null>(null);
  if (!ed) return null;
  const m = ed.proyecto.modelo;
  const armado = ed.proyecto.armado;
  const obra = ed.proyecto.obra;
  const muro = leerIdZapataCorrida(m, armado, idSel);
  if (!muro) return null;
  const z = armado!.zapatasCorridas![muro]!;
  const w = (m.muros ?? []).find((x) => x.id === muro)!;
  const motivo = motivoSinCorrida(m, w);
  const editar = (c: Partial<ZapataCorrida>, etiqueta: string) => {
    const r = corridaCambiada(z, c);
    if (!r.ok) return setError(r.mensaje);
    const a = ed.editar(operacionCorridas(armado, { [muro]: r.zapata }), etiqueta);
    setError(a.ok ? null : a.errores.map((e) => textoApp(e.mensaje)).join(" "));
  };
  const lindero = z.lindero ?? "ninguno";
  const deFabrica = esFabrica(m.materiales.find((x) => x.id === w.material));
  const centradoras = Object.keys(z.centradoras ?? {}).sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
  const libres = pilaresParaCentradora(m, w, z).filter((p) => !centradoras.includes(p.id));
  const ponerCentradoras = (ids: readonly string[], etiqueta: string) => editar({ centradoras: ids.length ? Object.fromEntries(ids.map((p) => [p, z.centradoras?.[p] ?? {}])) : undefined }, etiqueta);
  const porTramos = Object.keys(z.tramos ?? {}).length;
  const hormigones = m.materiales.filter((x) => x.tipo === "hormigon");
  const dePorObra = obra?.materiales?.zapatas;
  const tierras = typeof z.tierras === "number" ? z.tierras : undefined;
  return (
    <div role="region" aria-label={`Zapata corrida de ${muro}`}>
      <Cabecera icono={IcZapata} tipo="Zapata corrida" titulo={muro} detalle={motivo ? `${motivo} No se comprueba.` : `En ${w.desde}, bajo el muro ${muro} (${fmt(w.espesor * 100, 0)} cm). ${balastoCalculo(armado) !== null ? `Con las zapatas en el cálculo (balasto ${fmt(balastoCalculo(armado)!, 0)} kN/m³), entra en él sobre el terreno si tiene sus vuelos, su canto y su parrilla: cambiar sus medidas pide recalcular. El reparto del par no actúa: lo equilibra el modelo.` : "No entra en el cálculo: el muro va empotrado en su base."}`} />
      <Seccion titulo="Posición" valor={lindero === "ninguno" ? "centrada" : `lindero a la ${lindero}`}>
        <div className="py-1">
          <Segmentado
            etiqueta="lindero"
            valor={lindero}
            opciones={[
              ["ninguno", "Sin lindero"],
              ["izquierda", "Cara izquierda"],
              ["derecha", "Cara derecha"],
            ]}
            onCambio={(v: "ninguno" | CaraMuro) => {
              // Las centradoras que se quedan al otro lado, fuera
              const valen = new Set(pilaresParaCentradora(m, w, v === "ninguno" ? {} : { lindero: v }).map((p) => p.id));
              const quedan = centradoras.filter((p) => valen.has(p));
              editar(
                { lindero: v === "ninguno" ? undefined : v, ...(v === "ninguno" ? { reparto: undefined } : {}), ...(quedan.length < centradoras.length ? { centradoras: quedan.length ? Object.fromEntries(quedan.map((p) => [p, z.centradoras![p]!])) : undefined } : {}) },
                `Lindero de la zapata corrida de ${muro}`,
              );
            }}
            ayuda="Con lindero (la medianera), esa cara del muro está en el borde de la zapata y no vuela. La izquierda y la derecha, según el sentido en que se dibujó el muro."
          />
          {lindero !== "ninguno" && !centradoras.length && deFabrica && (
            <p className="msj warn">El muro es de fábrica y no puede tomar en su base el par de una zapata excéntrica: póngale vigas centradoras.</p>
          )}
          {lindero !== "ninguno" && !centradoras.length && !deFabrica && (
            <Segmentado
              etiqueta="reparto"
              valor={z.reparto ?? "uniforme"}
              opciones={[
                ["uniforme", "Uniforme"],
                ["lineal", "Lineal"],
              ]}
              onCambio={(v: RepartoCorrida) => editar({ reparto: v === "uniforme" ? undefined : v }, `Reparto de la zapata corrida de ${muro}`)}
              ayuda="Uniforme: la excentricidad la toman el muro y el forjado de encima (un par en el arranque del muro y un tirante). Lineal: la zapata sola, con la presión en trapecio o triángulo."
            />
          )}
          {!z.comun && (lindero !== "ninguno" || centradoras.length > 0) && (
            <>
              {centradoras.map((p) => (
                <div key={p} className="campo">
                  <span>Viga centradora</span>
                  <span className="flex items-center justify-between">
                    A {p}
                    <button type="button" className="btn" aria-label={`Quitar la centradora a ${p}`} onClick={() => ponerCentradoras(centradoras.filter((x) => x !== p), `Quitar la centradora de ${muro} a ${p}`)}>
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </span>
                </div>
              ))}
              {libres.length > 0 ? (
                <label className="campo">
                  <span>{centradoras.length ? "Otra viga centradora" : "Viga centradora"}</span>
                  <select
                    className="sel w-full"
                    value=""
                    onChange={(x) => x.target.value && ponerCentradoras([...centradoras, x.target.value], `Centradora de ${muro} a ${x.target.value}`)}
                    title="Va de la zapata del muro a la de un pilar interior y toma el par de la excéntrica. Su armado lo propone Comprobación."
                  >
                    <option value="">Ninguna</option>
                    {libres.map((p) => (
                      <option key={p.id} value={p.id}>
                        A {p.id} · {fmt(p.luz, 2)} m
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                !centradoras.length && <p className="nota">No hay ningún pilar con cimentación frente al muro por el lado al que vuela la zapata.</p>
              )}
            </>
          )}
        </div>
      </Seccion>
      {z.comun ? (
        <Seccion titulo="Zapata común" valor={z.comun.vuelo !== undefined && z.h !== undefined ? `vuelo ${fmt(z.comun.vuelo, 2)} · h ${fmt(z.h, 2)} m` : "las propone Comprobación"}>
          <div className="py-1">
            <p className="nota">Una losa bajo todo el recinto que encierra el muro.</p>
            <NumeroCampo etiqueta="Vuelo" unidad="m" valor={z.comun.vuelo} vacio="el propuesto" onCambio={(v) => editar({ comun: { ...(v !== undefined ? { vuelo: v } : {}) } }, `Vuelo de la zapata común de ${muro}`)} ayuda="Lo que sale la losa de las caras de fuera del muro." />
            <NumeroCampo etiqueta="h" unidad="m" valor={z.h} vacio="el propuesto" onCambio={(v) => editar({ h: v }, `Canto de la zapata corrida de ${muro}`)} ayuda="El canto de la losa." />
          </div>
        </Seccion>
      ) : (
        <Seccion titulo="Medidas" valor={z.h !== undefined ? textoZapataCorrida(z).split(" · ")[0] : "las propone Comprobación"}>
          <div className="py-1">
            {lindero !== "izquierda" && <NumeroCampo etiqueta="Vuelo izquierdo" unidad="m" valor={z.vueloIzquierda} cero vacio="el propuesto" onCambio={(v) => editar({ vueloIzquierda: v }, `Vuelos de la zapata corrida de ${muro}`)} ayuda="Lo que sale la zapata de la cara izquierda del muro." />}
            {lindero !== "derecha" && <NumeroCampo etiqueta="Vuelo derecho" unidad="m" valor={z.vueloDerecha} cero vacio="el propuesto" onCambio={(v) => editar({ vueloDerecha: v }, `Vuelos de la zapata corrida de ${muro}`)} ayuda="Lo que sale la zapata de la cara derecha del muro." />}
            <NumeroCampo etiqueta="h" unidad="m" valor={z.h} vacio="el propuesto" onCambio={(v) => editar({ h: v }, `Canto de la zapata corrida de ${muro}`)} ayuda="El canto, el mismo en todo el muro." />
            {porTramos > 0 && <p className="nota">{porTramos === 1 ? "Un tramo tiene" : `${porTramos} tramos tienen`} sus propios vuelos: se cambian en Comprobación · Zapatas.</p>}
          </div>
        </Seccion>
      )}
      <Seccion titulo="Hormigón y tierras">
        <div className="py-1">
          <label className="campo">
            <span>Hormigón</span>
            <select className="sel w-full" value={z.material ?? ""} onChange={(x) => editar({ material: x.target.value || undefined }, `Hormigón de la zapata corrida de ${muro}`)}>
              <option value="">{dePorObra ? `El de la obra (${dePorObra})` : "El de la obra (HA-25 si no hay)"}</option>
              {hormigones.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.id}
                </option>
              ))}
            </select>
          </label>
          {typeof z.tierras === "object" ? (
            <p className="nota">
              Tierras: {fmt(z.tierras.izquierda, 2)} m a la izquierda y {fmt(z.tierras.derecha, 2)} m a la derecha.
            </p>
          ) : (
            <NumeroCampo etiqueta="Tierras encima" unidad="m" valor={tierras} cero vacio={obra?.terreno?.tierras !== undefined ? `las de la obra (${fmt(obra.terreno.tierras, 2)} m)` : "las de la obra"} onCambio={(v) => editar({ tierras: v }, `Tierras sobre la zapata corrida de ${muro}`)} ayuda="El espesor de tierras sobre los vuelos; vacío, el de Datos de la obra." />
          )}
        </div>
      </Seccion>
      <Seccion titulo="Armado" valor={z.inferior ? "en Comprobación" : "sin armar"}>
        <p className="nota">
          {z.inferior ? `Inferior: a través ${textoBarrasZapata(z.inferior.transversal)}, a lo largo ${textoBarrasZapata(z.inferior.longitudinal)}.` : "Sin armar."}
          {z.superior ? ` Superior${z.comun ? "" : ", a lo largo"}: ${textoBarrasZapata(z.superior)}.` : ""} Se propone y se cambia en Comprobación · Zapatas.
        </p>
      </Seccion>
      <div className="flex gap-2 px-3.5 py-2">
        <button
          type="button"
          className="btn"
          onClick={() => {
            const a = ed.editar(operacionCorridas(armado, { [muro]: null }), `Quitar la zapata corrida de ${muro}`);
            if (a.ok) setElegidos([]);
            else setError(a.errores.map((e) => textoApp(e.mensaje)).join(" "));
          }}
          title="Quita la zapata corrida: el muro sigue empotrado en el cálculo, pero sin zapata no se comprueba su cimentación"
        >
          <Trash2 size={14} aria-hidden="true" /> Quitar
        </button>
      </div>
      {error && <p className="msj fail">{error}</p>}
    </div>
  );
}
