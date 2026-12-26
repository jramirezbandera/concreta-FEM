/** La plantilla de la herramienta «Escalera» (ES3, `docs/fem3d/escaleras.md` §12): su forma, sus medidas, en qué apoya el rellano y sus cargas. */
import { useMemo } from "react";
import { avisosMedidas } from "../../../src/compilador/escaleras.ts";
import type { BordeEscalera, Escalera, ModeloFisico } from "../../../src/compilador/fisico.ts";
import { enEsquina, escaleraDelPiso, nivelesEscalera } from "../../../src/compilador/plantaEscalera.ts";
import type { Plantillas } from "../../../src/editor/dibujo/herramientas.ts";
import { apoyoDe, datosEscalera, ESCALERA_DEFECTO as D, fabricas, LIGERA_DEFECTO, plantasEscalera, proponeDeslizar, tipoPropuesto, type PlantillaEscalera, type TipoEscalera } from "../../../src/editor/escaleras.ts";
import type { Operacion } from "../../../src/editor/operaciones.ts";
import { Seccion } from "../componentes/comunes.tsx";
import { Mas } from "../componentes/Mas.tsx";
import { NombreCampo } from "../componentes/NombreCampo.tsx";
import { PeldanosPorPlanta, SeccionEscaleraCroquis } from "../editor/CroquisEscalera.tsx";
import { CampoMaterial, NumeroCampo, Segmentado } from "./Plantilla.tsx";

interface Props {
  modelo: ModeloFisico;
  planta: string | null;
  t: Plantillas;
  setPlantillas: (t: Plantillas) => void;
  editar: (op: Operacion, etiqueta: string) => string | null;
}

export function PlantillaEscaleraForm({ modelo: m, planta, t, setPlantillas, editar }: Props) {
  const p: PlantillaEscalera = t.escalera ?? {};
  const poner = (c: Partial<PlantillaEscalera>) => setPlantillas({ ...t, escalera: { ...p, ...c } });
  const datos = useMemo(() => datosEscalera(m, planta ?? m.plantas[0]?.id ?? "", p), [m, planta, p]);
  const e = "e" in datos ? (datos.e as Escalera) : null;
  const niveles = e ? nivelesEscalera(m, e) : [];
  const pisos = e ? niveles.slice(1).map((x, i) => ({ arriba: x.id, alto: x.z - niveles[i]!.z, e: escaleraDelPiso(e, x.id) })) : [];
  const alta = pisos.length ? pisos.reduce((a, b) => (b.alto > a.alto ? b : a)) : null;
  const avisos = e && alta ? avisosMedidas(e, pisos.map((x) => ({ alto: x.alto, escalera: x.e }))) : [];
  const forma = p.forma ?? D.forma;
  const esquina = enEsquina(forma);
  const pl = plantasEscalera(m, planta ?? m.plantas[0]?.id ?? "", p);
  const hasta = "hasta" in pl ? pl.hasta : "";
  const tipo: TipoEscalera = p.tipo ?? tipoPropuesto(m, hasta);
  const ligera = tipo !== "hormigon";
  const apoyo = apoyoDe(p, forma, ligera);
  const tramos = e ? e.tabicas.length : forma === "recta" ? 1 : forma === "C" ? 3 : 2;
  const conRellano = tramos > 1;
  const fs = fabricas(m);
  const opciones = m.plantas.map((x) => <option key={x.id} value={x.id}>{x.id}</option>);
  return (
    <>
      {"error" in datos && <p className="msj warn">{datos.error}</p>}
      <Seccion titulo="Tipo">
        <div className="py-1">
          <Segmentado etiqueta="Es" valor={tipo} opciones={[["hormigon", "Hormigón"], ["madera", "Madera"], ["acero", "Metálica"]]} onCambio={(x) => poner({ tipo: x, material: undefined, canto: undefined, peso: undefined, solado: undefined, apoyo: undefined, deslizante: undefined })} />
          {ligera && <p className="nota">Carga el edificio y abre su hueco. No se comprueba: la calcula quien la fabrica.</p>}
        </div>
      </Seccion>
      <Seccion titulo="Forma">
        <div className="py-1">
          <Segmentado etiqueta="Tramos" valor={forma} opciones={[["U", "Ida y vuelta"], ["L", "En L"], ["C", "En C"], ["recta", "Recta"]]} onCambio={(x) => poner({ forma: x, tabicas: undefined, partida: undefined })} />
          <label className="campo">
            <NombreCampo texto="Desde" />
            <select className="sel" value={p.desde ?? ""} aria-label="Planta de la que arranca" onChange={(x) => poner({ desde: x.target.value || undefined })}>
              <option value="">{`${m.plantas.at(-1)?.id ?? "—"} · la más baja`}</option>
              {opciones}
            </select>
          </label>
          <label className="campo">
            <NombreCampo texto="Hasta" />
            <select className="sel" value={p.hasta ?? ""} aria-label="Planta a la que llega" onChange={(x) => poner({ hasta: x.target.value || undefined })}>
              <option value="">{`${e?.hasta ?? planta ?? "—"} · la de la vista`}</option>
              {opciones}
            </select>
            {niveles.length > 2 && <p>{e?.pisos ? `Sube ${niveles.length - 1} plantas de distinta altura.` : `Se repite igual en ${niveles.length - 1} plantas.`}</p>}
          </label>
        </div>
      </Seccion>
      <Seccion titulo="Medidas">
        {alta && <SeccionEscaleraCroquis e={alta.e} alto={alta.alto} />}
        <PeldanosPorPlanta pisos={pisos} />
        <div className="py-1">
          <NumeroCampo etiqueta="ancho" unidad="m" valor={p.ancho ?? D.ancho} onCambio={(ancho) => poner({ ancho })} max={6} />
          {forma === "U" && <NumeroCampo etiqueta="ojo" unidad="m" valor={p.ojo ?? D.ojo} cero onCambio={(ojo) => poner({ ojo })} max={6} ayuda="La separación entre los dos tramos." />}
          <NumeroCampo etiqueta="huella" unidad="m" valor={p.huella ?? D.huella} onCambio={(huella) => poner({ huella })} max={1} />
          <CampoTabicas valor={e?.tabicas ?? p.tabicas ?? []} escrito={!!p.tabicas} tramos={tramos} varias={!!e?.pisos} onCambio={(tabicas) => poner({ tabicas })} />
          {forma === "recta" && (
            <label className="chk">
              <input type="checkbox" checked={conRellano} onChange={(x) => poner({ partida: x.target.checked || undefined, tabicas: undefined })} />
              Con un rellano a mitad de tramo
            </label>
          )}
          <NumeroCampo etiqueta="canto" unidad="m" valor={p.canto ?? (ligera ? LIGERA_DEFECTO.canto : D.canto)} onCambio={(canto) => poner({ canto })} max={1} ayuda={ligera ? "El de las zancas, para dibujarla." : "El de la losa, sin los peldaños."} />
          <CampoMaterial modelo={m} familia={tipo} valor={e?.material ?? p.material} para="la plantilla de Escalera" pieza="escalera" editar={editar} onCambio={(material) => poner({ material })} />
          {avisos.map((a) => <p key={a} className="msj warn">{a}</p>)}
        </div>
      </Seccion>
      {conRellano && (
        <Seccion titulo={forma === "C" ? "Apoyo de los rellanos" : "Apoyo del rellano"}>
          <div className="py-1">
            <Segmentado etiqueta="Sobre" valor={apoyo} opciones={[...(ligera ? [["pies", "Pies"] as const] : []), ["murete", "Murete"], ["muro", "Muro"], ...(esquina ? [] : [["viga", "Viga"] as const])]} onCambio={(x) => poner({ apoyo: x })} />
            {esquina && <p className="nota">{forma === "C" ? "Cada rellano" : "El rellano"} apoya en sus dos bordes de fuera.</p>}
            {!esquina && (
              <Segmentado
                etiqueta="En"
                valor={p.en ?? "fondo"}
                opciones={apoyo === "viga" ? [["fondo", "El fondo"], ["arranque", "El quiebro"]] : [["fondo", "El fondo"], ["arranque", "El quiebro"], ["lados", "Los lados"]]}
                onCambio={(en) => poner({ en })}
              />
            )}
            {apoyo === "murete" && (
              <>
                <NumeroCampo etiqueta="espesor" unidad="m" valor={p.espesor ?? D.espesor} onCambio={(espesor) => poner({ espesor })} max={1} />
                <label className="campo">
                  <NombreCampo texto="Material" />
                  <select className="sel" value={e?.rellano?.apoyo === "murete" ? e.rellano.material : (p.materialMurete ?? "")} aria-label="Material del murete" onChange={(x) => poner({ materialMurete: x.target.value })}>
                    {fs.map(({ material }) => <option key={material.id} value={material.id}>{material.id}</option>)}
                    {m.materiales.filter((x) => x.tipo === "hormigon").map((x) => <option key={x.id} value={x.id}>{x.id}</option>)}
                  </select>
                </label>
                <p className="nota">El murete arranca donde arranca la escalera y sube de rellano en rellano. No sujeta nada más del edificio.</p>
              </>
            )}
            {apoyo === "pies" && <p className="nota">Pies derechos en las puntas de ese borde, desde donde arranca la escalera.</p>}
            {!p.apoyo && !!m.muros?.length && <p className="nota">Si el rellano queda junto a un muro del modelo, apoya en él.</p>}
            {apoyo === "muro" && (
              <>
                <Lista nombre="Muros" ids={(m.muros ?? []).map((x) => x.id)} valor={p.muros ?? []} vacio="El modelo no tiene muros." onCambio={(muros) => poner({ muros })} />
                {!!m.muros?.length && !p.muros?.length && <p className="nota">Sin marcar ninguno, los que toque el rellano.</p>}
              </>
            )}
            {apoyo === "viga" && (
              <>
                {[0, 1].map((i) => (
                  <label key={i} className="campo">
                    <NombreCampo texto={i ? "Al pilar" : "Del pilar"} />
                    <select className="sel" value={p.pilares?.[i] ?? ""} aria-label={i ? "Pilar del final de la viga" : "Pilar del principio de la viga"} onChange={(x) => poner({ pilares: i ? [p.pilares?.[0] ?? "", x.target.value] : [x.target.value, p.pilares?.[1] ?? ""] })}>
                      <option value="">(ninguno)</option>
                      {(m.pilares ?? []).map((x) => <option key={x.id} value={x.id}>{x.id}</option>)}
                    </select>
                  </label>
                ))}
                <NumeroCampo etiqueta="ancho" unidad="m" valor={p.b ?? D.b} onCambio={(b) => poner({ b })} max={2} />
                <NumeroCampo etiqueta="canto" unidad="m" valor={p.h ?? D.h} onCambio={(h) => poner({ h })} max={2} />
              </>
            )}
          </div>
        </Seccion>
      )}
      <Seccion titulo="Cargas">
        <div className="py-1">
          {tipo !== "hormigon" && <NumeroCampo etiqueta="peso propio" unidad="kN/m²" valor={p.peso ?? LIGERA_DEFECTO.peso[tipo]} onCambio={(peso) => poner({ peso })} max={20} ayuda="La estructura y los peldaños, en planta. El que sale es una estimación: ponga el de quien la fabrica." />}
          <NumeroCampo etiqueta="solado" unidad="kN/m²" valor={p.solado ?? (ligera ? LIGERA_DEFECTO.solado : D.solado)} cero onCambio={(solado) => poner({ solado })} max={20} ayuda={ligera ? "Lo que lleve además de sus peldaños." : "Con su mortero. Los peldaños y la losa ya se cuentan."} />
          <NumeroCampo etiqueta="uso" unidad="kN/m²" valor={p.uso ?? D.uso} onCambio={(uso) => poner({ uso })} max={20} ayuda="3 en viviendas: los 2 de la vivienda más 1 por ser zona de acceso y evacuación." />
          <Borde nombre="Borde izquierdo" valor={p.izquierdo} onCambio={(izquierdo) => poner({ izquierdo })} />
          <Borde nombre="Borde derecho" valor={p.derecho} onCambio={(derecho) => poner({ derecho })} />
        </div>
      </Seccion>
      <Seccion titulo="Hueco y uso">
        <div className="py-1">
          <label className="chk">
            <input type="checkbox" checked={p.hueco !== false} onChange={(x) => poner({ hueco: x.target.checked ? undefined : false })} />
            Abrir el hueco en los forjados que cruza
          </label>
          {p.hueco !== false && (
            <label className="chk">
              <input type="checkbox" checked={p.zunchos !== false} onChange={(x) => poner({ zunchos: x.target.checked ? undefined : false })} />
              Con vigas en los lados del hueco
            </label>
          )}
          <label className="chk">
            <input type="checkbox" checked={!!p.restringida} onChange={(x) => poner({ restringida: x.target.checked || undefined })} />
            De uso restringido (interior de una vivienda)
          </label>
          {!ligera && (
            <>
              <label className="chk">
                <input type="checkbox" checked={p.deslizante ?? proponeDeslizar(m, hasta)} onChange={(x) => poner({ deslizante: x.target.checked })} />
                Desliza en un apoyo
              </label>
              {p.deslizante === undefined && proponeDeslizar(m, hasta) && <p className="nota">Propuesto: una estructura de madera o de acero no sujeta una losa de hormigón.</p>}
              <Mas>
                <p className="nota">Si uno de sus apoyos desliza (con una junta y una lámina), la escalera no se lleva el sismo del edificio. Si no, en una obra con sismo se puede tener en cuenta (en Cargas, Sismo).</p>
              </Mas>
            </>
          )}
        </div>
      </Seccion>
    </>
  );
}

function CampoTabicas({ valor, escrito, tramos, varias, onCambio }: { varias: boolean; valor: readonly number[]; escrito: boolean; tramos: number; onCambio: (v: number[] | undefined) => void }) {
  const poner = (i: number, s: string) => {
    const n = Math.round(Number(s));
    if (!(n >= 2 && n <= 60)) return;
    const r = Array.from({ length: tramos }, (_, k) => valor[k] ?? 2);
    r[i] = n;
    onCambio(r);
  };
  return (
    <div className="campo">
      <NombreCampo texto="Peldaños" />
      <span className="flex items-center gap-2">
        {Array.from({ length: tramos }, (_, i) => (
          <input key={i} type="number" min={2} max={60} className="sel min-w-0 flex-1" value={valor[i] ?? ""} aria-label={tramos > 1 ? `Tabicas del tramo ${i + 1}` : "Tabicas"} onChange={(x) => poner(i, x.target.value)} />
        ))}
        {escrito && <button type="button" className="btn" title="Repartir: según la altura de la planta" onClick={() => onCambio(undefined)}>Repartir</button>}
      </span>
      <p>{escrito ? `Las tabicas de cada tramo${varias ? ", en la planta más alta" : ""}.` : "Repartidos según la altura de cada planta: tabicas de 17,5 cm como mucho."}</p>
    </div>
  );
}

function Borde({ nombre, valor, onCambio }: { nombre: string; valor: BordeEscalera | undefined; onCambio: (v: BordeEscalera | undefined) => void }) {
  const tipo = valor?.tipo ?? "nada";
  return (
    <>
      <Segmentado
        etiqueta={nombre}
        valor={tipo}
        opciones={[["nada", "Nada"], ["barandilla", "Barandilla"], ["cerramiento", "Cerramiento"]]}
        onCambio={(x) => onCambio(x === "nada" ? undefined : x === "barandilla" ? { tipo: "barandilla", peso: 0.5 } : { tipo: "cerramiento", peso: 2 })}
      />
      {valor?.tipo === "barandilla" && <NumeroCampo etiqueta="peso" unidad="kN/m" valor={valor.peso} onCambio={(peso) => peso !== undefined && onCambio({ ...valor, peso })} max={20} />}
      {valor?.tipo === "cerramiento" && (
        <>
          <NumeroCampo etiqueta="peso" unidad="kN/m²" valor={valor.peso} onCambio={(x) => x !== undefined && onCambio({ ...valor, peso: x })} max={20} />
          <NumeroCampo etiqueta="alto" unidad="m" valor={valor.altura} vacio="el de la planta" onCambio={(altura) => onCambio({ tipo: "cerramiento", peso: valor.peso, ...(altura ? { altura } : {}) })} max={10} />
        </>
      )}
    </>
  );
}

function Lista({ nombre, ids, valor, vacio, onCambio }: { nombre: string; ids: readonly string[]; valor: readonly string[]; vacio: string; onCambio: (v: string[]) => void }) {
  return (
    <div className="campo">
      <NombreCampo texto={nombre} />
      {!ids.length && <p>{vacio}</p>}
      {ids.map((id) => (
        <label key={id} className="chk">
          <input type="checkbox" checked={valor.includes(id)} onChange={(x) => onCambio(x.target.checked ? [...valor, id] : valor.filter((y) => y !== id))} />
          {id}
        </label>
      ))}
    </div>
  );
}
