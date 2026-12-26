/**
 * Fase EP3 (`docs/fem3d/encepados.md` §8): «Micropilotes» en Datos de la obra. Lo que resiste cada uno, o
 * sale del terreno por capas del estudio geotécnico (dibujado al lado, a escala) o se da directamente; y
 * con qué se hacen. Nada del terreno tiene valor por defecto; lo demás, en gris, el suyo.
 */
import { Plus, Trash2 } from "lucide-react";
import { DATOS_MICROPILOTES } from "../../../src/comprobaciones/armadoEncepados.ts";
import { TUBOS } from "../../../src/comprobaciones/micropilotes.ts";
import { CAPA_NUEVA, capasDibujadas, claveTubo, NOMBRES_MICROPILOTES, OPCIONES_VIDA, type BorradorCapa, type BorradorMicropilotes } from "../../../src/editor/micropilotesDatos.ts";
import { fmt } from "../fmt.ts";
import { Grupo } from "../componentes/Grupo.tsx";
import { PerfilTerreno } from "./CroquisEncepado.tsx";
import { useLetra } from "./CroquisForjado.tsx";
import { Etiqueta } from "./Emplazamiento.tsx";
import { Parte } from "./Indice.tsx";

const numero = (t: string): number | undefined => {
  const v = t.trim() === "" ? NaN : Number(t.trim().replace(",", "."));
  return Number.isFinite(v) ? v : undefined;
};

function Terreno({ b }: { b: BorradorMicropilotes }) {
  const [W, H] = [250, 250];
  const [svg, letra] = useLetra(W);
  const capas = capasDibujadas(b);
  if (!capas.some((c) => c.espesor && c.espesor > 0)) return null;
  const nf = numero(b.nivelFreatico);
  return (
    <figure className="croquis terreno-dibujo">
      <svg ref={svg} style={letra} viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label="El terreno por capas, a escala">
        <PerfilTerreno capas={capas} cota={numero(b.cota) ?? 0} nivelFreatico={nf} ancho={W} alto={H} sinMicropilote />
      </svg>
    </figure>
  );
}

export function ParteMicropilotes({ b, onCambio }: { b: BorradorMicropilotes; onCambio: (b: BorradorMicropilotes) => void }) {
  const poner = (c: Partial<BorradorMicropilotes>) => onCambio({ ...b, ...c });
  const capa = (i: number, c: Partial<BorradorCapa>) => poner({ capas: b.capas.map((x, j) => (j === i ? { ...x, ...c } : x)) });
  const celda = (i: number, k: "espesor" | "rflim" | "nspt" | "su" | "fi" | "cu" | "E", nombre: string, vacio = "") => (
    <input className="sel w-full text-right tabular-nums" inputMode="decimal" aria-label={`${nombre} de la capa ${i + 1}`} value={b.capas[i]![k]} placeholder={vacio} onChange={(x) => capa(i, { [k]: x.target.value })} />
  );
  const campo = (id: string, valor: string, vacio: string, unidad: string, alCambiar: (v: string) => void) => (
    <span className="flex items-center gap-2">
      <input id={id} className="sel w-28 text-right tabular-nums" inputMode="decimal" value={valor} placeholder={vacio} onChange={(x) => alCambiar(x.target.value)} />
      <span className="text-text-secondary">{unidad}</span>
    </span>
  );
  const lista = (id: string, k: "inyeccion" | "ejecucion" | "corrosion" | "union", defecto: string, opciones: Record<string, string>) => (
    <select id={id} className="sel w-full" value={b[k]} onChange={(x) => poner({ [k]: x.target.value })}>
      <option value="">{defecto}</option>
      {Object.entries(opciones).map(([v, n]) => (
        <option key={v} value={v}>
          {n}
        </option>
      ))}
    </select>
  );
  // El tubo escrito a mano en el fichero, aunque no esté en el catálogo
  const tubos = [...new Set([...(b.tubo ? [b.tubo] : []), ...TUBOS.map(claveTubo)])];
  const nombreTubo = (t: string) => {
    const [de, e] = t.split("x").map(Number);
    return `Ø${fmt(de!, 1)} × ${fmt(e!, 1)} mm`;
  };
  const conTope = b.modo === "tope";
  return (
    <Parte id="micropilotes" titulo="Micropilotes" texto="Para los encepados. Uno de los dos: el terreno por capas del estudio geotécnico, o lo que resiste cada micropilote si se lo dan ya calculado.">
      <Grupo rol="radiogroup" etiqueta="De dónde sale lo que resiste cada micropilote" className="seg mb-3">
        {(
          [
            ["capas", "Del terreno por capas"],
            ["tope", "Lo doy yo"],
          ] as const
        ).map(([v, n]) => (
          <button key={v} type="button" role="radio" aria-checked={b.modo === v} data-on={b.modo === v} onClick={() => poner({ modo: v })}>
            {n}
          </button>
        ))}
      </Grupo>
      {conTope ? (
        <div className="acc-form">
          <Etiqueta htmlFor="o-mic-comp" ayuda="De cálculo: ya con sus coeficientes. Se compara con las cargas mayoradas.">
            Resiste a compresión
          </Etiqueta>
          {campo("o-mic-comp", b.tope.compresion, "sin dar", "kN", (v) => poner({ tope: { ...b.tope, compresion: v } }))}
          <Etiqueta htmlFor="o-mic-trac">A tracción</Etiqueta>
          {campo("o-mic-trac", b.tope.traccion, "no se cuenta", "kN", (v) => poner({ tope: { ...b.tope, traccion: v } }))}
          <Etiqueta htmlFor="o-mic-hor" ayuda="La fuerza horizontal que admite en su cabeza. Sin ella, la horizontal queda sin comprobar.">
            Fuerza horizontal
          </Etiqueta>
          {campo("o-mic-hor", b.tope.horizontal, "sin dar", "kN", (v) => poner({ tope: { ...b.tope, horizontal: v } }))}
        </div>
      ) : (
        <>
          <div className="terreno-capas">
            <table className="tb terreno-tabla" data-tabla-capas>
              <thead>
                <tr>
                  <th className="txt">Capa</th>
                  <th className="txt">Tipo</th>
                  <th>
                    Espesor<small>m</small>
                  </th>
                  <th title="La resistencia unitaria límite por fuste, para la inyección de la obra (0,1 MPa son 1 kp/cm²). Sin reducir: aquí se divide por 1,65. Con 0, no se cuenta con la capa">
                    Fuste límite<small>MPa</small>
                  </th>
                  <th title="El número de golpes del SPT. Con él se mira el pandeo del micropilote">NSPT</th>
                  <th title="En una cohesiva, la resistencia al corte sin drenaje; en una granular, el coeficiente de uniformidad. Opcionales">
                    su · Cu<small>kPa · —</small>
                  </th>
                  <th title="El ángulo de rozamiento de una granular: con él se comprueba que el terreno no rompe por la fuerza horizontal. Opcional">
                    φ<small>°</small>
                  </th>
                  <th title="El módulo de deformación: con él se comprueba la fuerza horizontal">
                    E<small>MPa</small>
                  </th>
                  <th aria-label="Quitar" />
                </tr>
              </thead>
              <tbody>
                {b.capas.map((c, i) => (
                  <tr key={i}>
                    <td>
                      <input className="sel texto w-full" aria-label={`Nombre de la capa ${i + 1}`} value={c.nombre} placeholder={`Capa ${i + 1}`} onChange={(x) => capa(i, { nombre: x.target.value })} />
                    </td>
                    <td>
                      <select className="sel w-full" aria-label={`Tipo de la capa ${i + 1}`} value={c.tipo} onChange={(x) => capa(i, { tipo: x.target.value as BorradorCapa["tipo"] })}>
                        <option value="granular">Granular</option>
                        <option value="cohesivo">Cohesiva</option>
                      </select>
                    </td>
                    <td>{celda(i, "espesor", "Espesor")}</td>
                    <td>{celda(i, "rflim", "Fuste límite")}</td>
                    <td>{celda(i, "nspt", "NSPT")}</td>
                    <td>{c.tipo === "cohesivo" ? celda(i, "su", "Resistencia sin drenaje", "su") : celda(i, "cu", "Coeficiente de uniformidad", "Cu")}</td>
                    <td>{c.tipo === "granular" ? celda(i, "fi", "Ángulo de rozamiento") : null}</td>
                    <td>{celda(i, "E", "Módulo de deformación")}</td>
                    <td>
                      <button type="button" className="btn btn-q btn-sm" aria-label={`Quitar la capa ${i + 1}`} title="Quitar la capa" onClick={() => poner({ capas: b.capas.filter((_, j) => j !== i) })}>
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
                {!b.capas.length && (
                  <tr>
                    <td colSpan={9} className="txt text-text-tertiary">
                      Sin capas: añádalas de arriba abajo, con los datos del estudio geotécnico.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            <button type="button" className="btn mt-2" onClick={() => poner({ capas: [...b.capas, { ...CAPA_NUEVA }] })}>
              <Plus size={14} aria-hidden="true" /> Añadir capa
            </button>
          </div>
          <div className="terreno-datos">
            <div className="acc-form">
              <Etiqueta htmlFor="o-mic-cota" ayuda="La de la cara de arriba de la primera capa, en las cotas de la obra (las de las plantas).">
                Cota de la primera capa
              </Etiqueta>
              {campo("o-mic-cota", b.cota, "0", "m", (v) => poner({ cota: v }))}
              <Etiqueta htmlFor="o-mic-nf" ayuda="Su profundidad desde la primera capa. Vacío, se calcula en seco, con un aviso.">
                Nivel freático, a
              </Etiqueta>
              {campo("o-mic-nf", b.nivelFreatico, "sin dar", "m", (v) => poner({ nivelFreatico: v }))}
              <Etiqueta htmlFor="o-mic-iny" ayuda="La inyección a la que corresponden los fustes límite de las capas: cambian mucho de una a otra.">
                Inyección
              </Etiqueta>
              {lista("o-mic-iny", "inyeccion", "Sin decir", NOMBRES_MICROPILOTES.inyeccion)}
            </div>
            <Terreno b={b} />
          </div>
        </>
      )}
      <h4 className="mt-4 mb-2 text-[12px] font-semibold text-text-primary">Cómo se hacen</h4>
      <div className="acc-form">
        <Etiqueta htmlFor="o-mic-perf">Diámetro de perforación</Etiqueta>
        {campo("o-mic-perf", b.perforacion, String(DATOS_MICROPILOTES.perforacion), "mm", (v) => poner({ perforacion: v }))}
        {!conTope && (
          <>
            <Etiqueta htmlFor="o-mic-tubo" ayuda="Si ya está decidido. Si no, Comprobación propone el más económico de la tabla.">
              Tubo
            </Etiqueta>
            <select id="o-mic-tubo" className="sel w-full" value={b.tubo} onChange={(x) => poner({ tubo: x.target.value })}>
              <option value="">El que proponga Comprobación</option>
              {tubos.map((t) => (
                <option key={t} value={t}>
                  {nombreTubo(t)}
                </option>
              ))}
            </select>
            <Etiqueta htmlFor="o-mic-acero">Límite elástico del tubo</Etiqueta>
            {campo("o-mic-acero", b.acero, String(DATOS_MICROPILOTES.acero), "MPa", (v) => poner({ acero: v }))}
            <Etiqueta htmlFor="o-mic-lech">Lechada</Etiqueta>
            {campo("o-mic-lech", b.lechada, String(DATOS_MICROPILOTES.lechada), "MPa", (v) => poner({ lechada: v }))}
            <Etiqueta htmlFor="o-mic-ejec">Perforación</Etiqueta>
            {lista("o-mic-ejec", "ejecucion", `${NOMBRES_MICROPILOTES.ejecucion[DATOS_MICROPILOTES.ejecucion]} (por defecto)`, NOMBRES_MICROPILOTES.ejecucion)}
            {b.ejecucion === "camisa-perdida" && (
              <>
                <Etiqueta htmlFor="o-mic-camisa" ayuda="Los metros con camisa desde la cabeza. En ellos el micropilote no roza con el terreno.">
                  Longitud de la camisa
                </Etiqueta>
                {campo("o-mic-camisa", b.camisa, "sin dar", "m", (v) => poner({ camisa: v }))}
              </>
            )}
            <Etiqueta htmlFor="o-mic-corr" ayuda="Con la vida útil, el espesor de tubo que se pierde por corrosión.">
              Terreno frente al acero
            </Etiqueta>
            {lista("o-mic-corr", "corrosion", `${NOMBRES_MICROPILOTES.corrosion[DATOS_MICROPILOTES.corrosion]} (por defecto)`, NOMBRES_MICROPILOTES.corrosion)}
            <Etiqueta htmlFor="o-mic-vida">Vida útil</Etiqueta>
            <select id="o-mic-vida" className="sel w-full" value={b.vida} onChange={(x) => poner({ vida: x.target.value })}>
              <option value="">{DATOS_MICROPILOTES.vida} años (por defecto)</option>
              {OPCIONES_VIDA.map((v) => (
                <option key={v} value={v}>
                  {v} años
                </option>
              ))}
            </select>
            <Etiqueta htmlFor="o-mic-union" ayuda="Entre los tramos del tubo. A tope, sin ensanchar los extremos, pasan toda la compresión pero sólo la mitad de la tracción.">Uniones del tubo</Etiqueta>
            {lista("o-mic-union", "union", `${NOMBRES_MICROPILOTES.union[DATOS_MICROPILOTES.union]} (por defecto)`, NOMBRES_MICROPILOTES.union)}
          </>
        )}
      </div>
    </Parte>
  );
}
