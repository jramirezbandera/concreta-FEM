/**
 * Resultados · Vigas: como Pilares, pero de las vigas. En planta, los diagramas de las vigas de la planta
 * (My, Vz o T, los de Diagramas) y, en el panel inferior, el cuadro de las vigas de la planta: cada vano
 * de cara a cara con sus extremos (My máx., My mín., Vz y T) y los demás esfuerzos de su combinación
 * (`fem consultar pieza`; con el sismo del programa, los de sus signos pésimos). En Propiedades, los
 * vanos de la viga elegida. Diagramas sigue para el alzado de una pieza con su envolvente y el cursor
 * por estaciones, y para viguetas, barras y pilares.
 *
 * Un 3D dibuja los diagramas de las vigas (los de todas las plantas o los de la de su
 * cabecera); un alzado, los de las barras de su plano. Las barras entre dos niveles tienen su modo. Se puede elegir una viga de cualquier planta.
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
import { DespiecePortico } from "../editor/DespiecePortico.tsx";
import { BarraVistas } from "../vistas/BarraVistas.tsx";
import { useVistas, vistasDe } from "../vistas/estado.ts";
import { queCombinaciones } from "../vistas/sonda.ts";
import { conMalla, FuenteEscena, planoAlzado, ZonaVistas } from "../vistas/Zona.tsx";
import { COLUMNAS_VANO, FILAS_VANO, NOTA_EXTREMOS, TablaExtremos, TablaVigas } from "./Extremos.tsx";
import { Plegado } from "../componentes/Plegado.tsx";
import { AlzadoViga, Cifras, ComoSeLee, type Cifra } from "./DibujosResultado.tsx";
import { ESFUERZOS, nombreEsfuerzo } from "./esfuerzos.ts";
import { EnOtroModo, PlantaDiagramas, sondaBarra, TresDDiagramas } from "./Vigas.tsx";

/** Los esfuerzos que se dibujan en planta: los de las comprobaciones de las vigas. */
const DE_VIGAS: readonly Esfuerzo[] = ["My", "Vz", "T"];

/** Los proyectos abiertos (por su fuente) en los que ya se entró en Vigas. */
const YA_ABIERTOS = new WeakSet<object>();

export function ModoVigas() {
  const { proyecto, planta, setPlanta, seleccion, setSeleccion, irA } = useVisor();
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
  // Elegida una diagonal en el 3D: no es de aquí, pero se dice dónde se lee
  const otroModo = !id && obj.datos?.id === seleccion && obj.datos.tipo === "barra" ? seleccion : null;
  // Su envolvente, para el dibujo de Propiedades (la de Diagramas), y con ella sus vanos si es de otra planta
  const env = usePedido(proyecto.cliente, id ? { tipo: "viga", id, esfuerzo, combinaciones: eleccion } : null);
  const viga = env.datos?.id === id ? env.datos : null;
  const vanos = enPlanta?.vanos ?? viga?.vanos ?? null;
  // El pórtico de la viga elegida, con sus esfuerzos: sólo con su pestaña abierta
  const enPortico = pan.dock && pan.pestana === "portico";
  const pp = usePedido(proyecto.cliente, id && enPortico ? { tipo: "portico", viga: id } : null);
  const pe = usePedido(proyecto.cliente, id && enPortico ? { tipo: "esfuerzos-portico", viga: id, combinaciones: eleccion } : null);
  const portico = pp.datos?.portico.vigas.some((v) => v.id === id) ? pp.datos : null;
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
      <Segmentado etiqueta="Esfuerzo" opciones={ESFUERZOS.filter((x) => DE_VIGAS.includes(x.id)).map((x) => ({ id: x.id, nombre: x.boton, title: x.title }))} valor={esfuerzo} onCambio={setEsfuerzo} />
      <Separador />
      <BarraVistas />
    </>
  );

  const zona = (
    <ZonaVistas
      fuentes={{
        dibuja: "Los diagramas de las vigas",
        planta: (x) => (x.planta ? <PlantaDiagramas planta={x.planta} vista={conMalla(vista, x)} id={id} cargando={x.planta === planta && d.cargando} solo="vigas" /> : null),
        malla: true,
        cabeceraPlanta: (x) => (
          <Chip acento title={x.planta === planta ? d.datos?.combinaciones.descripcion : undefined}>
            {nombreEsfuerzo(esfuerzo)} de las vigas
          </Chip>
        ),
        tresD: (x) => <TresDDiagramas planta={x.planta} esfuerzo={esfuerzo} eleccion={eleccion} piezas="vigas" escala={1} />,
        cabecera3D: () => <Chip acento>{nombreEsfuerzo(esfuerzo)} · {queCombinaciones(combinaciones, d.datos?.combinaciones.nombres[0])}</Chip>,
        alzado: (x) => <FuenteEscena fuente={x.eje ? { tipo: "alzado", plano: planoAlzado(x.eje, x), diagramas: { esfuerzo: ESFUERZOS.find((y) => y.id === esfuerzo)!.plano, combinaciones: eleccion, escala: 1 } } : null} elegibles={["viga"]} sonda={sondaBarra(proyecto.cliente, esfuerzo, eleccion)} />,
        cabeceraAlzado: () => <Chip acento>{esfuerzo === "My" ? "M en el plano" : esfuerzo === "Vz" ? "V en el plano" : "Torsor T"}</Chip>,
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
        <Vacio titulo={`Ninguna viga en ${planta ?? ""}`}>Las viguetas de los forjados, en Diagramas; las diagonales y demás barras, en Barras.</Vacio>
      )}
      {d.diagnosticos && <p className="msj fail">{d.diagnosticos.map((x) => x.mensaje).join(" ")}</p>}
    </Seccion>
  );

  const panelPortico = !id ? (
    <Vacio titulo="Elija una viga">En la planta, en el 3D o en el cuadro: aquí se dibuja el pórtico entero del que forma parte, con sus esfuerzos.</Vacio>
  ) : pp.diagnosticos || pe.diagnosticos ? (
    <p className="msj fail">{(pp.diagnosticos ?? pe.diagnosticos)!.map((x) => x.mensaje).join(" ")}</p>
  ) : !portico ? (
    <p className="nota">Preparando el pórtico…</p>
  ) : (
    <DespiecePortico key={portico.portico.id} soloEsfuerzos datos={portico} esfuerzos={pe.datos ?? null} armados={{}} elegida={portico.portico.vanos.find((v) => v.viga === id)?.clave ?? null} activo={null} onVano={(c) => setSeleccion(portico.portico.vanos.find((v) => v.clave === c)?.viga ?? id)} />
  );

  const def = ESFUERZOS.find((x) => x.id === esfuerzo)!;
  /** Los extremos del esfuerzo que se mira en unos vanos: el mayor de cada uno, con dónde y con qué combinación. */
  const cifras = (de: readonly { viga: string; vanos: NonNullable<typeof vanos> }[], conViga: boolean): Cifra[] =>
    FILAS_VANO.filter((f) => f.k.replace(/[+-]$/, "") === esfuerzo).flatMap((f) => {
      const xs = de.flatMap((v) => v.vanos.flatMap((va, i) => (va.extremos[f.k] ? [{ x: va.extremos[f.k]!, viga: v.viga, i, n: v.vanos.length }] : [])));
      if (!xs.length) return [];
      const m = xs.reduce((a, y) => ((f.k.endsWith("-") ? y.x.v < a.x.v : f.k.endsWith("+") ? y.x.v > a.x.v : Math.abs(y.x.v) > Math.abs(a.x.v)) ? y : a));
      const sitio = conViga ? `${m.viga}${m.n > 1 ? `, vano ${m.i + 1}` : ""}` : m.n > 1 ? `vano ${m.i + 1}` : `a ${fmt(m.x.s ?? 0, 2)} m`;
      return [{ nombre: f.nombre, valor: fmt(m.x.v, 1), unidad: def.unidad, pie: `${sitio} · ${m.x.comb}`, pista: f.title, ...(f.k === "My+" ? { tono: "max" as const } : f.k === "My-" ? { tono: "min" as const } : {}) }];
    });
  const suyas = id && vanos ? cifras([{ viga: id, vanos }], false) : cifras(filas, true);
  const luz = vanos?.reduce((t, va) => t + va.hasta - va.desde, 0) ?? 0;
  const propiedades = (
    <>
      <Cabecera
        icono={IcViga}
        tipo={id ? "Viga" : `Vigas · ${planta ?? "—"}`}
        titulo={id ?? plural(filas.length, "viga")}
        mono={!!id}
        detalle={id ? (vanos ? `${enPlanta ? `${enPlanta.seccion} · ` : ""}${vanos.length === 1 ? `1 vano de ${fmt(luz, 2)} m · ${vanos[0]!.apoyos.map((a) => a ?? "libre").join(" – ")}` : `${vanos.length} vanos`}${enPlanta ? "" : ` · no es de ${planta}`}` : "…") : "Elija una viga en la vista o en la tabla."}
      />
      {otroModo && <EnOtroModo id={otroModo} que="una barra" modo="Barras" ir={() => irA("resultados", "barras")} />}
      {suyas.length > 0 && <Cifras cifras={suyas} />}
      {id && viga && <AlzadoViga v={viga} unidad={def.unidad} abajo={def.abajo} />}
      {id && vanos && (
        <Plegado titulo="Esfuerzos de cada vano" valor="My, Vz y T a la vez">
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
        </Plegado>
      )}
      <ComoSeLee>
        <p>Los extremos son los exactos de cada vano, medidos de cara a cara de sus apoyos. En Diagramas, el valor en cualquier punto.</p>
        <p>{NOTA_EXTREMOS}</p>
      </ComoSeLee>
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
        { id: "portico", titulo: "Pórtico", contenido: panelPortico },
        { id: "combinaciones", titulo: TITULO_COMBINACIONES, insignia: d.datos?.combinaciones.nombres.length, contenido: d.datos ? <TablaCombinaciones c={d.datos.combinaciones} /> : <p className="nota">…</p> },
      ]}
    />
  );
}
