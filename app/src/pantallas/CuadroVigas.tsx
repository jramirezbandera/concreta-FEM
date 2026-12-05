/**
 * Resultados · Vigas: como Pilares, pero de las vigas. En planta, los diagramas de las vigas de la planta
 * (My, Vz o T, los de Diagramas) y, en el panel inferior, el cuadro de las vigas de la planta: cada vano
 * de cara a cara con sus extremos (My máx., My mín., Vz y T) y los demás esfuerzos de su combinación
 * (`fem consultar pieza`; con el sismo del programa, los de sus signos pésimos). En Propiedades, los
 * vanos de la viga elegida. Diagramas sigue para el alzado de una pieza con su envolvente y el cursor
 * por estaciones, y para viguetas, barras y pilares.
 *
 * Un 3D dibuja los diagramas de las vigas y las barras (los de todas las plantas o los de la de su
 * cabecera); un alzado, los de las barras de su plano. Se puede elegir una viga de cualquier planta.
 */
import { useEffect, useRef, useState } from "react";
import type { Esfuerzo } from "../../../src/visor/datos.ts";
import type { EleccionCombinaciones, VistaPlanta } from "../../../src/visor/sesion.ts";
import { Chip, Disposicion, Segmentado, Separador } from "../armazon/Disposicion.tsx";
import { Situacion } from "../armazon/Situacion.tsx";
import { usePaneles } from "../armazon/paneles.ts";
import { IcViga } from "../armazon/iconos.tsx";
import { Cabecera, ComboCombinaciones, Seccion, TablaCombinaciones, TITULO_COMBINACIONES } from "../componentes/comunes.tsx";
import { Vacio } from "../componentes/Vacio.tsx";
import { BarraModos } from "../espacios/BarraModos.tsx";
import { useVisor } from "../contexto.ts";
import { fmt, plural } from "../fmt.ts";
import { usePedido } from "../sesion/usePedido.ts";
import { BarraVistas } from "../vistas/BarraVistas.tsx";
import { useVistas, vistasDe } from "../vistas/estado.ts";
import { queCombinaciones } from "../vistas/sonda.ts";
import { conMalla, FuenteEscena, planoAlzado, ZonaVistas } from "../vistas/Zona.tsx";
import { COLUMNAS_VANO, FILAS_VANO, NOTA_EXTREMOS, TablaExtremos, TablaVigas } from "./Extremos.tsx";
import { ESFUERZOS, PlantaDiagramas, sondaBarra, TresDDiagramas } from "./Vigas.tsx";

/** Los esfuerzos que se dibujan en planta: los de las comprobaciones de las vigas. */
const DE_VIGAS: readonly Esfuerzo[] = ["My", "Vz", "T"];

/** Los proyectos abiertos (por su fuente) en los que ya se entró en Vigas. */
const YA_ABIERTOS = new WeakSet<object>();

export function ModoVigas() {
  const { proyecto, planta, setPlanta, seleccion, setSeleccion } = useVisor();
  const pan = usePaneles("resultados:vigas", { nav: false, props: true, dock: true, pestana: "cuadro" });
  const vistas = useVistas();
  const sinPlanta = !vistas.vistas.slice(0, vistasDe(vistas.disposicion)).some((v) => v.tipo === "planta" || v.tipo === "3d");
  useEffect(() => {
    if (sinPlanta) vistas.irATipo("planta");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sólo al entrar
  }, []);
  const e = proyecto.estado!;
  // La primera vez con cada proyecto, si la planta no tiene vigas, la primera que tenga
  const abierta = useRef(false);
  useEffect(() => {
    if (abierta.current) return;
    abierta.current = true;
    const fuente = proyecto.fuente;
    if (fuente) {
      if (YA_ABIERTOS.has(fuente)) return;
      YA_ABIERTOS.add(fuente);
    }
    const f = proyecto.edicion?.proyecto.modelo;
    if (!f || (f.vigas ?? []).some((v) => v.planta === planta)) return;
    const con = f.plantas.find((p) => (f.vigas ?? []).some((v) => v.planta === p.id));
    if (con) setPlanta(con.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sólo al entrar
  }, []);
  const [eleccion, setEleccion] = useState<EleccionCombinaciones>({ tipo: "defecto" });
  const [esfuerzo, setEsfuerzo] = useState<Esfuerzo>("My");
  const d = usePedido(proyecto.cliente, planta ? { tipo: "vigas", planta, combinaciones: eleccion } : null);
  const filas = d.datos?.filas ?? [];
  // Cualquier viga elegida (en el 3D, en un alzado o de otra planta)
  const enPlanta = filas.find((f) => f.viga === seleccion) ?? null;
  const obj = usePedido(proyecto.cliente, seleccion && !enPlanta ? { tipo: "objeto", id: seleccion } : null);
  const id = enPlanta ? seleccion : obj.datos?.id === seleccion && obj.datos.tipo === "viga" ? seleccion : null;
  const otra = usePedido(proyecto.cliente, id && !enPlanta ? { tipo: "viga", id, esfuerzo: "My", combinaciones: eleccion } : null);
  const vanos = enPlanta?.vanos ?? (otra.datos?.id === id ? otra.datos.vanos : null);
  const vista = { vista: "vigas", esfuerzo, combinaciones: eleccion } satisfies VistaPlanta;
  const combinaciones = d.datos ? { descripcion: d.datos.combinaciones.descripcion, n: d.datos.combinaciones.nombres.length } : undefined;
  const nVanos = filas.reduce((t, f) => t + f.vanos.length, 0);

  const herramientas = (
    <>
      {/* Los modos, siempre en el mismo sitio (UI-51); detrás, lo de cada modo */}
      <BarraModos />
      <Separador />
      <ComboCombinaciones estado={e} valor={eleccion} onCambio={setEleccion} proposito="esfuerzos" />
      <Separador />
      <Segmentado etiqueta="Esfuerzo" opciones={ESFUERZOS.filter((x) => DE_VIGAS.includes(x.id)).map((x) => ({ id: x.id, nombre: x.id, title: x.title }))} valor={esfuerzo} onCambio={setEsfuerzo} />
      <Separador />
      <BarraVistas />
    </>
  );

  const zona = (
    <ZonaVistas
      fuentes={{
        dibuja: "Los diagramas de las vigas",
        planta: (x) => (x.planta ? <PlantaDiagramas planta={x.planta} vista={conMalla(vista, x)} id={id} cargando={x.planta === planta && d.cargando} soloVigas /> : null),
        malla: true,
        cabeceraPlanta: (x) => (
          <Chip acento title={x.planta === planta ? d.datos?.combinaciones.descripcion : undefined}>
            Diagramas de {esfuerzo} de las vigas
          </Chip>
        ),
        tresD: (x) => <TresDDiagramas planta={x.planta} esfuerzo={esfuerzo} eleccion={eleccion} piezas="vigas" escala={1} />,
        cabecera3D: () => <Chip acento>{esfuerzo} · {queCombinaciones(combinaciones, d.datos?.combinaciones.nombres[0])}</Chip>,
        alzado: (x) => <FuenteEscena fuente={x.eje ? { tipo: "alzado", plano: planoAlzado(x.eje, x), diagramas: { esfuerzo: ESFUERZOS.find((y) => y.id === esfuerzo)!.plano, combinaciones: eleccion, escala: 1 } } : null} elegibles={["viga"]} sonda={sondaBarra(proyecto.cliente, esfuerzo, eleccion)} />,
        cabeceraAlzado: () => <Chip acento>{esfuerzo === "My" ? "M en el plano" : esfuerzo === "Vz" ? "V en el plano" : esfuerzo}</Chip>,
      }}
    />
  );

  const cuadro = (
    <Seccion titulo={`Cuadro de vigas de ${planta ?? ""}`} valor={`${plural(filas.length, "viga")} · ${plural(nVanos, "vano")}`}>
      {filas.length ? (
        <>
          <TablaVigas filas={filas} activa={(v) => v === id} onFila={setSeleccion} />
          <p className="nota">Máximos exactos del diagrama combinado dentro de cada vano, de cara a cara de sus apoyos. {NOTA_EXTREMOS}</p>
        </>
      ) : d.cargando ? (
        <p className="nota">Buscando los extremos de cada vano…</p>
      ) : (
        <Vacio titulo={`Ninguna viga en ${planta ?? ""}`}>Las viguetas de los paños y las barras, en Diagramas.</Vacio>
      )}
      {d.diagnosticos && <p className="msj fail">{d.diagnosticos.map((x) => x.mensaje).join(" ")}</p>}
    </Seccion>
  );

  const propiedades = (
    <>
      <Cabecera icono={IcViga} tipo={`Vigas · ${planta ?? "—"}`} titulo={id ?? plural(filas.length, "viga")} mono={!!id} detalle={id ? "Sus vanos, abajo." : "Elija una viga para ver sus vanos."} />
      {id && vanos && (
        <Seccion titulo={`Viga ${id}`} valor={plural(vanos.length, "vano")}>
          {!enPlanta && <p className="nota">No es de {planta}: sus vanos, aquí.</p>}
          <TablaExtremos
            grupos={vanos.map((va, i) => ({
              titulo: (
                <>
                  Vano {i + 1}
                  <small>
                    {fmt(va.hasta - va.desde, 2)} m · {va.apoyos.map((a) => a ?? "libre").join(" – ")}
                    {va.torsionEquilibrio ? " · torsión de equilibrio" : ""}
                  </small>
                </>
              ),
              extremos: va.extremos,
            }))}
            filas={FILAS_VANO}
            columnas={COLUMNAS_VANO}
          />
          <p className="nota">El alzado de la viga con su envolvente y el cursor por estaciones, en Diagramas.</p>
        </Seccion>
      )}
    </>
  );

  return (
    <Disposicion
      paneles={pan}
      etiquetaHerramientas="Herramientas de Resultados"
      herramientas={herramientas}
      vista={zona}
      nav={{ titulo: "Navegador", contenido: <Situacion /> }}
      props={{ titulo: "Propiedades", contenido: propiedades }}
      dock={[
        { id: "cuadro", titulo: `Cuadro de vigas de ${planta ?? ""}`, insignia: filas.length, contenido: cuadro },
        { id: "combinaciones", titulo: TITULO_COMBINACIONES, insignia: d.datos?.combinaciones.nombres.length, contenido: d.datos ? <TablaCombinaciones c={d.datos.combinaciones} /> : <p className="nota">…</p> },
      ]}
    />
  );
}
