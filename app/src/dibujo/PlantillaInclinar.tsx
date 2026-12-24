/**
 * La plantilla de «Inclinar» (`src/editor/dibujo/inclinar.ts`): cómo quedan los forjados en los que se haga
 * clic. El dibujo enseña de perfil lo que se está pidiendo.
 */
import type { ModeloFisico } from "../../../src/compilador/fisico.ts";
import { PENDIENTE_INICIAL, type ModoInclinar, type PlantillaInclinar } from "../../../src/editor/dibujo/inclinar.ts";
import { plantaDebajo } from "../../../src/editor/pendiente.ts";
import { Seccion } from "../componentes/comunes.tsx";
import { useLetra } from "../editor/CroquisForjado.tsx";
import { cota, fmt } from "../fmt.ts";
import { NumeroCampo, Segmentado } from "./Plantilla.tsx";

const QUE: Record<ModoInclinar, string> = {
  pendiente: "Sube desde el lado bajo, en perpendicular, con esta pendiente.",
  altura: "El lado alto, a esta altura: así dos faldones de distinto fondo llegan a la misma cumbrera.",
  rampa: "Baja a la planta de debajo. El hueco del forjado de arriba, con la herramienta Hueco.",
  horizontal: "Quita la inclinación del forjado.",
};

export function PlantillaInclinarPanel({ t, modelo, planta, poner }: { t: PlantillaInclinar; modelo: ModeloFisico; planta: string | null; poner: (c: PlantillaInclinar) => void }) {
  const modo = t.modo ?? "pendiente";
  const conAguas = modo === "pendiente" || modo === "altura";
  return (
    <Seccion titulo="Plantilla" valor="para los siguientes">
      <div className="py-1">
        <Segmentado
          etiqueta="cómo"
          valor={modo}
          opciones={[
            ["pendiente", "Pendiente"],
            ["altura", "Altura"],
            ["rampa", "Rampa"],
            ["horizontal", "Horizontal"],
          ]}
          onCambio={(m) => poner({ modo: m })}
          ayuda={conAguas && t.aguas ? undefined : QUE[modo]}
        />
        {conAguas && (
          <Segmentado
            etiqueta="aguas"
            valor={t.aguas ?? "una"}
            opciones={[
              ["una", "Una"],
              ["dos", "Dos"],
              ["varias", "Una por lado"],
            ]}
            onCambio={(a) => poner({ aguas: a === "una" ? undefined : a })}
            ayuda={t.aguas === "dos" ? "El clic, junto a uno de los dos aleros. El forjado se parte en sus dos faldones." : t.aguas === "varias" ? "A cuatro aguas, o las que pida la planta. El forjado se parte en sus faldones." : undefined}
          />
        )}
        {modo !== "horizontal" && !(conAguas && t.aguas) && <Perfil t={t} modo={modo} debajo={planta ? plantaDebajo(modelo, planta) : undefined} planta={planta} />}
        {modo === "pendiente" && <NumeroCampo etiqueta="pendiente" unidad="%" valor={t.pendiente} vacio={String(PENDIENTE_INICIAL)} max={100} onCambio={(pendiente) => poner({ pendiente })} />}
        {modo === "altura" && <NumeroCampo etiqueta={t.aguas ? "cumbrera" : "lado alto"} unidad="m" valor={t.altura} falta cero onCambio={(altura) => poner({ altura })} ayuda="Sobre la cota de la planta." />}
        {(modo === "pendiente" || modo === "altura") && <NumeroCampo etiqueta={t.aguas ? "aleros" : "lado bajo"} unidad="m" valor={t.bajo} vacio="el que tiene" cero onCambio={(bajo) => poner({ bajo })} ayuda="Sobre la cota de la planta. Vacío, la altura que ya tiene el forjado." />}
        {conAguas && t.aguas === "dos" && <NumeroCampo etiqueta="cumbrera, del alero" unidad="m" valor={t.cumbrera} vacio="a medio fondo" onCambio={(cumbrera) => poner({ cumbrera })} ayuda="Del lado del clic a la cumbrera, en planta." />}
        {conAguas && t.aguas && (
          <label className="chk">
            <input type="checkbox" checked={t.vigas !== false} onChange={(e) => poner({ vigas: e.target.checked ? undefined : false })} />
            <span>Con vigas en la cumbrera{t.aguas === "varias" ? " y las limas" : ""}</span>
          </label>
        )}
      </div>
    </Seccion>
  );
}

const W = 262;

/** De perfil: el lado bajo marcado, el que se elige con el clic. */
function Perfil({ t, modo, debajo, planta }: { t: PlantillaInclinar; modo: ModoInclinar; debajo: string | undefined; planta: string | null }) {
  const [svg, letra] = useLetra(W);
  const [xa, xb, ya, yb] = [70, 200, 66, 26];
  const alto = modo === "altura" ? (t.altura === undefined ? "?" : cota(t.altura)) : modo === "rampa" ? (planta ?? "") : "";
  const bajo = modo === "rampa" ? (debajo ?? "planta de debajo") : t.bajo !== undefined ? cota(t.bajo) : "";
  return (
    <figure className="croquis">
      <svg ref={svg} style={letra} viewBox={`0 0 ${W} 92`} width={W} height={92} role="img" aria-label="El forjado de perfil: el clic va junto al lado bajo">
        <line x1={xa - 14} y1={ya} x2={xb + 14} y2={ya} className="cq-eje" />
        <path d={`M${xa} ${ya}L${xb} ${yb}v8L${xa} ${ya + 8}Z`} className="cq-hormigon" />
        <circle cx={xa} cy={ya + 2} r={5} className="cq-marca-clic" />
        <text x={xa} y={ya + 22} textAnchor="middle">
          clic aquí
        </text>
        <text x={xa - 18} y={ya + 4} textAnchor="end" className="cq-dato">
          {bajo}
        </text>
        <text x={xb + 6} y={yb + 6} className="cq-dato">
          {alto}
        </text>
        {modo === "pendiente" && (
          <text x={(xa + xb) / 2 - 6} y={(ya + yb) / 2 - 6} textAnchor="end" className="cq-dato">
            {fmt(t.pendiente ?? PENDIENTE_INICIAL, Number.isInteger(t.pendiente ?? PENDIENTE_INICIAL) ? 0 : 1)} %
          </text>
        )}
      </svg>
    </figure>
  );
}
