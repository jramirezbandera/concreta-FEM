/**
 * Propiedades de las vigas de cimentación elegidas en Modelo (CO5-j). Como las zapatas, son un dato de
 * `armado.vigasCimentacion`, fuera del modelo: cambiarlas no recalcula.
 *
 * - Una: los pilares que une, si es la centradora de la zapata de uno de ellos (se lleva su
 *   excentricidad) o de atado, su sección (vacía, la propone Comprobación) y su hormigón. Su armado se
 *   ve y se cambia en Comprobación · Zapatas.
 * - Varias: cuántas y «Quitar».
 *
 * Cada cambio es un paso de deshacer.
 */
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { textoArmadoViga } from "../../../src/comprobaciones/armado.ts";
import { geometriaVigaCimentacion, sentidoCentradora, leerIdVigaCimentacion, operacionVigasCimentacion, ponerCentradora, quitarVigasCimentacion, vigaCimentacionCambiada, type VigaCimentacion } from "../../../src/editor/vigasCimentacion.ts";
import { IcVigaCimentacion } from "../armazon/iconos.tsx";
import { Cabecera, Seccion } from "../componentes/comunes.tsx";
import { useVisor } from "../contexto.ts";
import { NumeroCampo } from "../dibujo/Plantilla.tsx";
import { fmt, textoApp } from "../fmt.ts";

export function FichaVigasCimentacion({ ids }: { ids: string[] }) {
  const { proyecto, setElegidos } = useVisor();
  const ed = proyecto.edicion;
  const [error, setError] = useState<string | null>(null);
  const [dims, setDims] = useState<{ b?: number; h?: number }>({});
  if (!ed) return null;
  const m = ed.proyecto.modelo;
  const armado = ed.proyecto.armado;
  const vigas = ids.map((id) => leerIdVigaCimentacion(armado, id)).filter((v): v is string => v !== null);
  if (!vigas.length) return null;
  const hacer = (op: Parameters<typeof ed.editar>[0], etiqueta: string): boolean => {
    const a = ed.editar(op, etiqueta);
    setError(a.ok ? null : a.errores.map((e) => textoApp(e.mensaje)).join(" "));
    return a.ok;
  };
  const quitar = (
    <button
      type="button"
      className="btn"
      onClick={() => {
        if (hacer(quitarVigasCimentacion(armado, vigas), vigas.length > 1 ? `Quitar ${vigas.length} vigas de cimentación` : `Quitar la viga de cimentación ${vigas[0]}`)) setElegidos([]);
      }}
      title="Quita la viga del proyecto; si era la centradora de una zapata, deja de serlo"
    >
      <Trash2 size={14} aria-hidden="true" /> {vigas.length > 1 ? `Quitar las ${vigas.length}` : "Quitar la viga"}
    </button>
  );
  if (vigas.length > 1)
    return (
      <div role="region" aria-label="Vigas de cimentación elegidas">
        <Cabecera icono={IcVigaCimentacion} tipo="Vigas de cimentación" titulo={`${vigas.length} vigas`} detalle={vigas.join(", ")} />
        <div className="flex gap-2 px-3.5 py-2">{quitar}</div>
        {error && <p className="msj fail">{error}</p>}
      </div>
    );
  const id = vigas[0]!;
  const v = armado!.vigasCimentacion![id]!;
  const g = geometriaVigaCimentacion(m, armado, id, ed.proyecto.obra?.micropilotes?.perforacion);
  // EP3: con un encepado en un extremo, se comprueba en su pestaña y puede llevarse su momento de lado
  const conEncepado = [v.de, v.a].filter((p) => armado?.encepados?.[p]);
  const sentido = sentidoCentradora(armado, v);
  const centradora = sentido !== null;
  const cambiar = (c: Partial<VigaCimentacion>, etiqueta: string) => {
    const r = vigaCimentacionCambiada(v, c);
    if (!r.ok) return setError(r.mensaje);
    hacer(operacionVigasCimentacion(armado, { [id]: r.viga }), etiqueta);
  };
  const ponerTipo = (de: string | null) => {
    const r = ponerCentradora(armado, id, de);
    if (!r.ok) return setError(r.mensaje);
    hacer(r.operacion, de ? `${id}: centradora de la zapata de ${de}` : `${id}: de atado`);
  };
  const medidas = { b: dims.b ?? v.b, h: dims.h ?? v.h };
  const medida = (k: "b" | "h", x: number | undefined) => {
    const n = { ...medidas, [k]: x };
    if ((n.b === undefined) === (n.h === undefined)) {
      setDims({});
      cambiar({ b: n.b, h: n.h }, `Sección de la viga de cimentación ${id}`);
    } else setDims(n);
  };
  const excentrica = (p: string) => !!armado?.zapatas?.[p]?.linderos?.length;
  const hormigones = m.materiales.filter((x) => x.tipo === "hormigon");
  const deObra = ed.proyecto.obra?.materiales?.zapatas;
  return (
    <div role="region" aria-label={`Viga de cimentación ${id}`}>
      <Cabecera
        icono={IcVigaCimentacion}
        tipo={centradora ? "Viga centradora" : "Viga de atado"}
        titulo={id}
        mono
        detalle={g ? `En ${g.planta}, entre ${v.de} y ${v.a}: ${fmt(g.luz, 2)} m entre ejes${g.libre > 0 ? ` y ${fmt(g.libre, 2)} m entre caras` : ""}. No entra en el cálculo.` : `${v.de} y ${v.a} no arrancan en la misma planta: la viga no se comprueba.`}
      />
      <Seccion titulo="Tipo" valor={centradora ? `centradora de ${v.de}` : "de atado"}>
        <div className="py-1">
          <label className="campo">
            <span title="La centradora se lleva la excentricidad de una zapata de medianera o de esquina hasta el pilar interior; la de atado sólo une las dos zapatas.">Tipo</span>
            <select className="sel w-full" value={sentido?.[0] ?? ""} onChange={(x) => ponerTipo(x.target.value || null)}>
              <option value="">De atado</option>
              {[v.de, v.a].map((p) => (
                <option key={p} value={p} disabled={!excentrica(p)}>
                  Centradora de la zapata de {p}
                  {excentrica(p) ? "" : " (no es de medianera ni de esquina)"}
                </option>
              ))}
            </select>
          </label>
          <p className="nota">{sentido ? `Lleva al pilar ${sentido[1]} la excentricidad de la zapata de ${sentido[0]}; la zapata de ${sentido[1]} se comprueba también con lo que la viga le descarga.` : conEncepado.length ? `Une las dos cimentaciones. Si el encepado de ${conEncepado.join(" o de ")} es de dos micropilotes, se lleva su momento de lado. Con sismo, lleva también el axil de atado.` : "Une las dos zapatas. Con sismo, lleva el axil de atado: la mayor fuerza horizontal de la base de sus pilares."}</p>
        </div>
      </Seccion>
      <Seccion titulo="Sección" valor={v.b !== undefined && v.h !== undefined ? `${fmt(v.b, 2)} × ${fmt(v.h, 2)} m` : "la propone Comprobación"}>
        <div className="py-1">
          <NumeroCampo etiqueta="b" unidad="m" valor={medidas.b} vacio="la propuesta" onCambio={(x) => medida("b", x)} ayuda="El ancho." />
          <NumeroCampo etiqueta="h" unidad="m" valor={medidas.h} vacio="la propuesta" onCambio={(x) => medida("h", x)} ayuda="El canto. Las dos medidas van juntas; vacías, las propone Comprobación (y sin sección no hay armado)." />
          {(dims.b !== undefined || dims.h !== undefined) && <p className="msj warn">Falta una medida: las dos van juntas.</p>}
          <label className="campo">
            <span>Hormigón</span>
            <select className="sel w-full" value={v.material ?? ""} onChange={(x) => cambiar({ material: x.target.value || undefined }, `Hormigón de la viga de cimentación ${id}`)}>
              <option value="">{deObra ? `El de las zapatas de la obra (${deObra})` : "El de las zapatas de la obra (HA-25 si no hay)"}</option>
              {hormigones.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.id}
                </option>
              ))}
            </select>
          </label>
        </div>
      </Seccion>
      <Seccion titulo="Armado" valor={v.armado ? "en Comprobación" : "sin armar"}>
        <p className="nota">{v.armado ? `${textoArmadoViga(v.armado)}. ` : "Sin armado. "}Se propone y se cambia en Comprobación · {conEncepado.length ? "Encepados" : "Zapatas"}.</p>
      </Seccion>
      <div className="flex gap-2 px-3.5 py-2">{quitar}</div>
      {error && <p className="msj fail">{error}</p>}
    </div>
  );
}
