/**
 * Lo que ha tomado el programa al poner el viento y por qué (VC4, `docs/fem3d/viento-cubiertas.md` §10): una línea por
 * decisión, con su artículo; el motivo, al abrirla. Lo que ha supuesto sin que nadie se lo diga va marcado. Los textos
 * son los del cálculo (`src/compilador/motivosViento.ts`).
 */
import { gruposDecisiones, type Decision } from "../../../src/compilador/motivosViento.ts";
import type { VientoCalculado } from "../../../src/compilador/viento.ts";

export function Decisiones({ ds }: { ds: readonly Decision[] }) {
  return (
    <div className="decisiones">
      {ds.map((d) => (
        <details key={d.que} data-supuesto={d.revisar}>
          <summary>
            <span>{d.que}</span>
            {d.revisar && <em title="Lo ha supuesto el programa, o no sale de la norma española: compruebe que vale en su obra">supuesto</em>}
          </summary>
          <p>
            {d.porque}
            {d.norma && <small> {/^UNE/.test(d.norma) ? d.norma : `DB SE-AE, ${d.norma}`}</small>}
          </p>
        </details>
      ))}
    </div>
  );
}

const supuestos = (n: number) => (n ? ` · ${n} ${n === 1 ? "supuesto" : "supuestos"}` : "");

/** Todo lo que ha tomado en el modelo, por cubiertas y fachadas, y por qué hay tantos casos. */
export function DecisionesViento({ v }: { v: VientoCalculado }) {
  if (!v.caras) return null;
  return (
    <>
      <h4 className="acc-titulo">Qué ha tomado el programa y por qué</h4>
      <div className="decisiones-grupos">
        {gruposDecisiones(v.caras.caras).map((g) => (
          <details key={g.ids.join()}>
            <summary>
              <b>{g.titulo}</b> {g.ids.join(", ")}
              <i>{supuestos(g.decisiones.filter((d) => d.revisar).length)}</i>
            </summary>
            <Decisiones ds={g.decisiones} />
          </details>
        ))}
        <details>
          <summary>
            <b>{v.casos.length} casos de viento</b>
          </summary>
          <Decisiones ds={v.caras.motivos} />
        </details>
      </div>
    </>
  );
}
