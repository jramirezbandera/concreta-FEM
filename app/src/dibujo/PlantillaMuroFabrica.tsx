/**
 * El panel de la herramienta «Fábrica» (`docs/fem3d/fabrica.md` §14): el muro de carga de ladrillo o de
 * bloque, con lo que se elige de él en obra (la pieza, el espesor por pies, la resistencia y el mortero) y la
 * fk que sale de la tabla 4.4 del DB SE-F a la vista. El material se crea solo al dibujar el primero.
 */
import { useMemo } from "react";
import type { ModeloFisico } from "../../../src/compilador/fisico.ts";
import { plantasPilar, type Alinear } from "../../../src/editor/dibujo/herramientas.ts";
import { espesoresFabrica, estaApeado, materialFabrica, parPara, type PlantillaMuroFabrica } from "../../../src/editor/dibujo/muroFabrica.ts";
import { cotasPlantas } from "../../../src/compilador/cotas.ts";
import { LONGITUD_MAXIMA } from "../../../src/editor/celdas.ts";
import { fkFabrica, fkTabla, morterosDe, NOMBRE_PIEZA_FABRICA, PIEZAS_FABRICA, type PiezaFabrica } from "../../../src/normas/cteFabrica.ts";
import { NombreCampo } from "../componentes/NombreCampo.tsx";
import { Seccion } from "../componentes/comunes.tsx";
import { cota } from "../fmt.ts";
import { NumeroCampo, Segmentado } from "./Plantilla.tsx";

const coma = (v: number) => String(v).replace(".", ",");

export function PlantillaMuroFabricaForm({ modelo: m, planta, t, poner }: { modelo: ModeloFisico; planta: string | null; t: PlantillaMuroFabrica; poner: (c: Partial<PlantillaMuroFabrica>) => void }) {
  const pieza = t.pieza ?? "perforado";
  const [fb, fm] = [t.fb, t.fm];
  const deTabla = fb !== undefined && fm !== undefined ? fkTabla(pieza, fb, fm) : null;
  const mat = useMemo(() => materialFabrica(m, t), [m, t]);
  const fk = mat ? fkFabrica(mat.material) : null;
  const pl = planta ? plantasPilar(m, planta, t, "del muro") : null;
  const cotas = cotasPlantas(m.plantas);
  const plantas = m.plantas.map((p, i) => (
    <option key={p.id} value={p.id}>
      {`${p.id} · ${cota(cotas[i])}`}
    </option>
  ));
  const apeado = pl?.ok ? estaApeado(m, t, pl.desde) : !!t.apeado;
  const pares = morterosDe(pieza);
  const par = fb !== undefined && fm !== undefined ? `${fb}/${fm}` : "";
  /** Los datos de la fábrica, sueltos: deja de ser el material tal cual que se tomó del proyecto. */
  const deFabrica = (c: Partial<PlantillaMuroFabrica>) => poner({ material: undefined, pieza, fb, fm, fk: t.fk, ...c });
  return (
    <>
      <p className="nota">Muro de carga de ladrillo o de bloque. Lleva las cargas verticales; no cuenta para el viento ni para el sismo, que van al resto de la estructura.</p>
      <Seccion titulo="La fábrica" valor={fk !== null ? `fk ${coma(fk)} N/mm²` : "falta"}>
        <div className="py-1">
          <label className="campo">
            <span>
              <NombreCampo texto="pieza" />
            </span>
            <select
              className="sel"
              aria-label="Pieza"
              value={pieza}
              onChange={(x) => {
                const p = x.target.value as PiezaFabrica;
                const [b, mo] = parPara(p, fb ?? 10, fm ?? 5);
                // El espesor de la pieza de antes no suele ser el de la nueva (medio pie, un bloque de 14)
                const es = espesoresFabrica(p);
                const e = t.espesor ?? 0.24;
                const cerca = es.some(([v]) => v === e) ? e : es.reduce((a, c) => (Math.abs(c[0] - e) < Math.abs(a[0] - e) ? c : a))[0];
                deFabrica({ pieza: p, fb: b, fm: mo, fk: undefined, espesor: cerca });
              }}
            >
              {PIEZAS_FABRICA.map((p) => (
                <option key={p} value={p}>
                  {NOMBRE_PIEZA_FABRICA[p].replace(/^./, (c) => c.toUpperCase())}
                </option>
              ))}
            </select>
          </label>
          <NumeroCampo etiqueta="espesor" unidad="m" valor={t.espesor} onCambio={(espesor) => poner({ espesor })} max={LONGITUD_MAXIMA.espesor} ayuda="El de la fábrica, sin revestir. Un muro de carga necesita al menos 0,115 m y, con sismo, más (14 cm en uno exterior y 12 en uno interior)." />
          <div className="fichas" role="group" aria-label="Espesores corrientes" style={{ paddingTop: 0, paddingBottom: 6 }}>
            {espesoresFabrica(pieza).map(([e, nombre]) => (
              <button key={e} type="button" aria-pressed={t.espesor === e} onClick={() => poner({ espesor: e })} title={`${coma(e)} m`}>
                {nombre}
              </button>
            ))}
          </div>
          <label className="campo">
            <span>
              <NombreCampo texto="resistencia y mortero" />
            </span>
            <select
              className="sel"
              aria-label="Resistencia y mortero"
              value={par}
              onChange={(x) => {
                const [b, mo] = x.target.value.split("/").map(Number) as [number, number];
                deFabrica({ fb: b, fm: mo, fk: undefined });
              }}
            >
              {!pares.some(([b, mo]) => `${b}/${mo}` === par) && <option value={par}>(fk escrita)</option>}
              {pares.map(([b, mo]) => (
                <option key={`${b}/${mo}`} value={`${b}/${mo}`}>
                  {`Pieza de ${b}, mortero de ${coma(mo)} N/mm² · fk ${coma(fkTabla(pieza, b, mo)!)}`}
                </option>
              ))}
            </select>
          </label>
          <NumeroCampo etiqueta="fk" unidad="N/mm²" valor={t.fk} vacio={deTabla !== null ? `${coma(deTabla)} (tabla)` : ""} onCambio={(v) => deFabrica({ fk: v })} ayuda="La resistencia característica a compresión de la fábrica. Vacía, la de la tabla 4.4 del DB SE-F con esa pieza y ese mortero; escrita (un ensayo, una ficha del fabricante), manda." />
        </div>
      </Seccion>
      <Seccion titulo="El muro" valor="para los siguientes">
        <div className="py-1">
          <label className="campo">
            <span>
              <NombreCampo texto="desde" />
            </span>
            <select className="sel" value={t.desde ?? ""} aria-label="Planta de la base" onChange={(x) => poner({ desde: x.target.value || undefined, apeado: undefined })}>
              <option value="">{`${m.plantas.at(-1)?.id ?? "—"} · la más baja`}</option>
              {plantas}
            </select>
          </label>
          <label className="campo">
            <span>
              <NombreCampo texto="hasta" />
            </span>
            <select className="sel" value={t.hasta ?? ""} aria-label="Planta de la cabeza" data-error={!!pl && !pl.ok} onChange={(x) => poner({ hasta: x.target.value || undefined })}>
              <option value="">{`${planta ?? "—"} · la de la vista`}</option>
              {plantas}
            </select>
            {pl && !pl.ok && <p className="error">{pl.mensaje}</p>}
          </label>
          <Segmentado
            etiqueta="arranca"
            valor={apeado ? "pieza" : "cimiento"}
            opciones={[
              ["cimiento", "En el cimiento"],
              ["pieza", "Sobre otra pieza"],
            ]}
            onCambio={(v) => poner({ apeado: v === "pieza" })}
            ayuda={apeado ? "Un forjado, una viga u otro muro, que recibe su peso y sus cargas." : "Su zapata corrida se pone después, con su herramienta."}
          />
          <Segmentado
            etiqueta="Lo dibujado"
            valor={t.alinear ?? "eje"}
            opciones={[
              ["eje", "Eje"],
              ["izquierda", "Cara izq."],
              ["derecha", "Cara der."],
            ]}
            onCambio={(v: Alinear) => poner({ alinear: v })}
            ayuda={(t.alinear ?? "eje") === "eje" ? "El eje del muro." : `Su cara ${t.alinear === "izquierda" ? "izquierda" : "derecha"} según el sentido del dibujo: el eje va medio espesor más allá.`}
          />
        </div>
      </Seccion>
      <Seccion titulo="Apoyo y situación" valor="para comprobarlo">
        <div className="py-1">
          <Segmentado
            etiqueta="situación"
            valor={t.interior ? "interior" : "fachada"}
            opciones={[
              ["fachada", "Fachada"],
              ["interior", "Interior"],
            ]}
            onCambio={(v) => poner({ interior: v === "interior" || undefined })}
            ayuda={t.interior ? "No le da el viento." : "Puede darle el viento. Si le llega forjado por los dos lados, cuenta como interior."}
          />
          <NumeroCampo etiqueta="entrega del forjado" unidad="mm" valor={t.entrega} vacio="todo el espesor" onCambio={(entrega) => poner({ entrega })} ayuda="Lo que entran en el muro los forjados y las vigas que apoyan en él. Sin escribirla se supone lo favorable: que el forjado lo cubre entero y que las vigas entran la mitad." />
        </div>
      </Seccion>
    </>
  );
}
