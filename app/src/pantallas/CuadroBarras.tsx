/**
 * Resultados · Barras: como Vigas y Pilares, pero de las barras entre dos niveles (diagonales, tornapuntas,
 * pares y correas de una cubierta). Abre con el axil, que es lo suyo: en el 3D, en el alzado y en la
 * planta, tracción y compresión con su signo; en el panel inferior, el cuadro de las barras que se ven
 * (en el 3D y en un alzado, las de toda la obra; en planta, las que llegan a ella) con su mayor tracción, su mayor compresión y sus flectores y cortantes, cada uno con su
 * combinación (`fem consultar pieza`); en Propiedades, la barra elegida.
 *
 * Una barra es de la planta de su extremo de arriba, como el tramo de un pilar. Se puede elegir una de
 * cualquier planta. El valor en cualquier punto, con su cursor, sigue en Diagramas.
 */
import { Fragment, useEffect, useRef, useState } from "react";
import type { Extremo } from "../../../src/agente/consultas.ts";
import { plantaAltaBarra } from "../../../src/compilador/barras.ts";
import type { Esfuerzo, FilaBarra } from "../../../src/visor/datos.ts";
import type { EleccionCombinaciones, VistaPlanta } from "../../../src/visor/sesion.ts";
import { Chip, Disposicion, Segmentado, Separador } from "../armazon/Disposicion.tsx";
import { IcBarra } from "../armazon/iconos.tsx";
import { usePaneles } from "../armazon/paneles.ts";
import { Situacion } from "../armazon/Situacion.tsx";
import { Cabecera, ComboCombinaciones, filaElegible, Seccion, TablaCombinaciones, TITULO_COMBINACIONES } from "../componentes/comunes.tsx";
import { Plegado } from "../componentes/Plegado.tsx";
import { TablaEnColumnas } from "../componentes/TablaEnColumnas.tsx";
import { Vacio } from "../componentes/Vacio.tsx";
import { useVisor } from "../contexto.ts";
import { BarraModos } from "../espacios/BarraModos.tsx";
import { fmt, plural } from "../fmt.ts";
import { usePedido } from "../sesion/usePedido.ts";
import { BarraVistas } from "../vistas/BarraVistas.tsx";
import { useVistas } from "../vistas/estado.ts";
import { queCombinaciones } from "../vistas/sonda.ts";
import { conMalla, FuenteEscena, planoAlzado, ZonaVistas } from "../vistas/Zona.tsx";
import { AlzadoViga, Cifras, ComoSeLee, type Cifra } from "./DibujosResultado.tsx";
import { ESFUERZOS, nombreEsfuerzo } from "./esfuerzos.ts";
import { COLUMNAS_BARRA, FILAS_BARRA, NOTA_EXTREMOS, TablaExtremos } from "./Extremos.tsx";
import { TITULO_PESIMOS } from "./Ternas.tsx";
import { EnOtroModo, PlantaDiagramas, sondaBarra, TresDDiagramas } from "./Vigas.tsx";

/** Los esfuerzos que se dibujan, con el axil el primero. */
const DE_BARRAS: readonly Esfuerzo[] = ["N", "My", "Mz", "Vz", "Vy"];

/** Las columnas del cuadro: el extremo de `fem consultar pieza` y, en el axil, el signo que tiene que tener para contar. */
export const COLUMNAS_CUADRO: readonly { k: string; nombre: string; title: string; signo?: 1 | -1 }[] = [
  { k: "N+", nombre: "Tracción kN", title: "El mayor N positivo: lo que más tira de la barra", signo: 1 },
  { k: "N-", nombre: "Compresión kN", title: "El N más negativo: lo que más la comprime", signo: -1 },
  { k: "My", nombre: "My kN·m", title: "El mayor |My|, con su signo" },
  { k: "Mz", nombre: "Mz kN·m", title: "El mayor |Mz|, con su signo" },
  { k: "Vz", nombre: "Vz kN", title: "El mayor |Vz|, con su signo" },
  { k: "Vy", nombre: "Vy kN", title: "El mayor |Vy|, con su signo" },
];

/** El extremo que se enseña: una barra siempre comprimida no tiene tracción (ni al revés), aunque su N máximo sea un número. */
const conSigno = (x: Extremo | undefined, signo?: 1 | -1): Extremo | null => (!x || (signo && !(signo * x.v > 1e-9)) ? null : x);

/** El cuadro de las barras de una planta: una fila por barra. */
export function TablaBarras({ filas, activa, onFila }: { filas: readonly FilaBarra[]; activa?: (barra: string) => boolean; onFila?: (barra: string) => void }) {
  const izquierda = { textAlign: "left" } as const;
  // De dos en dos: lo virtual reparte grupos de un número par de filas, para que el cebreado no salte
  const pares = Array.from({ length: Math.ceil(filas.length / 2) }, (_, i) => filas.slice(2 * i, 2 * i + 2));
  return (
    <TablaEnColumnas filasMinimas={3} virtual>
      <table className="tb" aria-label="Cuadro de barras">
        <thead>
          <tr>
            <th style={izquierda}>Barra</th>
            {COLUMNAS_CUADRO.map((c) => (
              <th key={c.k} title={c.title}>
                {c.nombre}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {pares.map((par) => (
            <Fragment key={par[0]!.barra}>
              {par.map((f) => {
                const on = !!activa?.(f.barra);
                return (
                  <tr key={f.barra} data-barra={f.barra} className={onFila ? "clic" : undefined} data-on={on || undefined} {...(onFila ? filaElegible(() => onFila(f.barra), on) : {})}>
                    <td className="et">
                      {f.barra}
                      <small style={{ whiteSpace: "nowrap" }}>
                        {f.seccion} · {fmt(f.longitud, 2)} m · {f.plantas[0] === f.plantas[1] ? f.plantas[0] : `${f.plantas[0]} – ${f.plantas[1]}`}
                      </small>
                    </td>
                    {COLUMNAS_CUADRO.map((c) => {
                      const x = conSigno(f.extremos[c.k], c.signo);
                      return (
                        <td key={c.k} data-extremo={c.k}>
                          {x ? (c.signo ? <b>{fmt(x.v, 1)}</b> : fmt(x.v, 1)) : "—"}
                          <small style={{ whiteSpace: "nowrap" }}>
                            {/* Lo que se lee como cero no tiene combinación que valga */}
                            {x && Math.abs(x.v) >= 0.05 ? x.comb : " "}
                            {x?.pesimos && (
                              <span title={TITULO_PESIMOS} aria-label={`, ${TITULO_PESIMOS.toLowerCase()}`}>
                                {" "}±
                              </span>
                            )}
                          </small>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </Fragment>
          ))}
        </tbody>
      </table>
    </TablaEnColumnas>
  );
}

/** Los proyectos abiertos (por su fuente) en los que ya se entró en Barras. */
const YA_ABIERTOS = new WeakSet<object>();

export function ModoBarras() {
  const { proyecto, planta, setPlanta, seleccion, setSeleccion, irA } = useVisor();
  const pan = usePaneles("resultados:barras", { nav: false, props: true, dock: true, pestana: "cuadro" });
  const vistas = useVistas();
  // Lo que se ve: un 3D sin planta aislada o un alzado llevan las barras de todas las plantas, y el cuadro con ellos
  const activa = vistas.vistas[vistas.activa]!;
  const de = activa.tipo === "planta" || (activa.tipo === "3d" && activa.planta3d) ? planta : null;
  const titulo = de === null ? "Cuadro de barras" : `Cuadro de barras de ${de}`;
  const e = proyecto.estado!;
  const modelo = proyecto.edicion?.proyecto.modelo;
  // La primera vez con cada proyecto, si a la planta no llegan barras, la más baja a la que lleguen
  const abierta = useRef(false);
  useEffect(() => {
    if (abierta.current) return;
    abierta.current = true;
    const fuente = proyecto.fuente;
    if (fuente) {
      if (YA_ABIERTOS.has(fuente)) return;
      YA_ABIERTOS.add(fuente);
    }
    if (!modelo) return;
    const con = new Set((modelo.barras ?? []).map((b) => plantaAltaBarra(modelo.plantas, [b.inicio.planta, b.fin.planta])));
    if (planta && con.has(planta)) return;
    const baja = [...modelo.plantas].reverse().find((p) => con.has(p.id));
    if (baja) setPlanta(baja.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sólo al entrar
  }, []);
  const [eleccion, setEleccion] = useState<EleccionCombinaciones>({ tipo: "defecto" });
  const [esfuerzo, setEsfuerzo] = useState<Esfuerzo>("N");
  const def = ESFUERZOS.find((x) => x.id === esfuerzo)!;
  const d = usePedido(proyecto.cliente, { tipo: "barras", planta: de, combinaciones: eleccion });
  const filas = d.datos?.filas ?? [];
  // Cualquier barra elegida (en el 3D, en un alzado o de otra planta)
  const enPlanta = filas.find((f) => f.barra === seleccion) ?? null;
  const obj = usePedido(proyecto.cliente, seleccion && !enPlanta ? { tipo: "objeto", id: seleccion } : null);
  const otra = obj.datos?.id === seleccion ? obj.datos.tipo : null;
  const id = enPlanta || otra === "barra" ? seleccion : null;
  const env = usePedido(proyecto.cliente, id ? { tipo: "viga", id, esfuerzo, combinaciones: eleccion } : null);
  const barra = env.datos?.id === id ? env.datos : null;
  const extremos = enPlanta?.extremos ?? barra?.extremos ?? null;
  const vista = { vista: "vigas", esfuerzo, combinaciones: eleccion, de: "barras" } satisfies VistaPlanta;
  const combinaciones = d.datos ? { descripcion: d.datos.combinaciones.descripcion, n: d.datos.combinaciones.nombres.length } : undefined;

  const herramientas = (
    <>
      {/* Los modos, siempre en el mismo sitio (UI-51); detrás, lo de cada modo */}
      <BarraModos />
      <Separador />
      <ComboCombinaciones estado={e} valor={eleccion} onCambio={setEleccion} proposito="esfuerzos" />
      <Separador />
      <Segmentado etiqueta="Esfuerzo" opciones={DE_BARRAS.map((k) => ESFUERZOS.find((x) => x.id === k)!).map((x) => ({ id: x.id, nombre: x.boton, title: x.title }))} valor={esfuerzo} onCambio={setEsfuerzo} />
      <Separador />
      <BarraVistas />
    </>
  );

  const zona = (
    <ZonaVistas
      fuentes={{
        dibuja: "Los diagramas de las barras",
        planta: (x) => (x.planta ? <PlantaDiagramas planta={x.planta} vista={conMalla(vista, x)} id={id} cargando={x.planta === planta && d.cargando} solo="barras" /> : null),
        malla: true,
        cabeceraPlanta: (x) => (
          <Chip acento title={x.planta === planta ? d.datos?.combinaciones.descripcion : undefined}>
            {nombreEsfuerzo(esfuerzo)} de las barras
          </Chip>
        ),
        tresD: (x) => <TresDDiagramas planta={x.planta} esfuerzo={esfuerzo} eleccion={eleccion} piezas="barras" escala={1} />,
        cabecera3D: () => (
          <Chip acento>
            {nombreEsfuerzo(esfuerzo)} · {queCombinaciones(combinaciones, d.datos?.combinaciones.nombres[0])}
          </Chip>
        ),
        alzado: (x) => <FuenteEscena fuente={x.eje ? { tipo: "alzado", plano: planoAlzado(x.eje, x), diagramas: { esfuerzo: def.plano, combinaciones: eleccion, escala: 1, de: "barras" } } : null} elegibles={["barra"]} sonda={sondaBarra(proyecto.cliente, esfuerzo, eleccion)} />,
        cabeceraAlzado: () => <Chip acento>{def.plano === "M" || def.plano === "V" ? `${def.plano} en el plano` : def.nombre}</Chip>,
      }}
    />
  );

  const cuadro = (
    <Seccion titulo={titulo} valor={plural(filas.length, "barra")}>
      {filas.length ? (
        <>
          <TablaBarras filas={filas} activa={(b) => b === id} onFila={setSeleccion} />
          <p className="nota">El mayor valor de cada esfuerzo a lo largo de la barra, con su combinación. «—» en tracción: ninguna combinación tira de ella; en compresión, ninguna la comprime.</p>
        </>
      ) : d.cargando ? (
        <p className="nota">Buscando los extremos de cada barra…</p>
      ) : (
        <Vacio titulo={de === null ? "Ninguna barra" : `Ninguna barra llega a ${de}`}>Cada barra está en la planta de su extremo de arriba.</Vacio>
      )}
      {d.diagnosticos && <p className="msj fail">{d.diagnosticos.map((x) => x.mensaje).join(" ")}</p>}
    </Seccion>
  );

  /** La mayor tracción y la mayor compresión de unas barras, y el mayor del esfuerzo que se mira si no es el axil. */
  const cifras = (barras: readonly { barra: string; extremos: Record<string, Extremo> }[], conBarra: boolean): Cifra[] => {
    const mayor = (k: string, signo?: 1 | -1) =>
      barras.flatMap((b) => {
        const x = conSigno(b.extremos[k], signo);
        return x ? [{ b: b.barra, x }] : [];
      }).reduce<{ b: string; x: Extremo } | null>((a, y) => (!a || Math.abs(y.x.v) > Math.abs(a.x.v) ? y : a), null);
    const pie = (m: { b: string; x: Extremo } | null, nada: string) => (m ? `${conBarra ? `${m.b} · ` : ""}${m.x.comb}` : nada);
    if (!barras.length) return [];
    if (esfuerzo !== "N") {
      const m = mayor(esfuerzo);
      return [{ nombre: `${def.nombre} máx.`, valor: m ? fmt(m.x.v, 1) : "—", unidad: def.unidad, pie: pie(m, "") }];
    }
    const [t, c] = [mayor("N+", 1), mayor("N-", -1)];
    return [
      { nombre: "Tracción máx.", valor: t ? fmt(t.x.v, 1) : "—", ...(t ? { unidad: "kN", tono: "max" as const } : {}), pie: pie(t, "nada tira de ella"), pista: "El mayor N positivo" },
      { nombre: "Compresión máx.", valor: c ? fmt(c.x.v, 1) : "—", ...(c ? { unidad: "kN", tono: "min" as const } : {}), pie: pie(c, "nada la comprime"), pista: "El N más negativo" },
    ];
  };
  const suyas = id ? (extremos ? cifras([{ barra: id, extremos }], false) : []) : cifras(filas, true);
  const largo = enPlanta?.longitud ?? barra?.longitud;
  const [desde, hasta] = enPlanta?.plantas ?? [barra?.plantas?.[0]?.planta, barra?.plantas?.[1]?.planta];
  const seccion = modelo?.barras?.find((b) => b.id === id)?.seccion ?? enPlanta?.seccion;
  const propiedades = (
    <>
      <Cabecera
        icono={IcBarra}
        tipo={id ? "Barra" : de === null ? "Barras · toda la obra" : `Barras · ${de}`}
        titulo={id ?? plural(filas.length, "barra")}
        mono={!!id}
        detalle={id ? (largo !== undefined ? `${seccion ? `${seccion} · ` : ""}${fmt(largo, 2)} m · ${desde === hasta ? `en ${desde}` : `de ${desde} a ${hasta}`}` : "…") : "Elija una barra en la vista o en la tabla."}
      />
      {!id && otra === "viga" && <EnOtroModo id={seleccion!} que="una viga" modo="Vigas" ir={() => irA("resultados", "vigas")} />}
      {!id && otra === "pilar" && <EnOtroModo id={seleccion!} que="un pilar" modo="Pilares" ir={() => irA("resultados", "pilares")} />}
      {suyas.length > 0 && <Cifras cifras={suyas} />}
      {id && barra && <AlzadoViga v={barra} unidad={def.unidad} abajo={def.abajo} />}
      {id && extremos && (
        <Plegado titulo="Todos sus extremos" valor="con lo que los acompaña">
          <TablaExtremos grupos={[{ extremos }]} filas={FILAS_BARRA} columnas={COLUMNAS_BARRA} />
        </Plegado>
      )}
      <ComoSeLee>
        <p>N positivo es tracción y negativo, compresión. En una diagonal, el viento de un lado tira de ella y el del otro la comprime: por eso suele tener los dos.</p>
        <p>En Diagramas, el valor en cualquier punto de la barra. {NOTA_EXTREMOS}</p>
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
        { id: "cuadro", titulo, insignia: filas.length, contenido: cuadro },
        { id: "combinaciones", titulo: TITULO_COMBINACIONES, insignia: d.datos?.combinaciones.nombres.length, contenido: d.datos ? <TablaCombinaciones c={d.datos.combinaciones} /> : <p className="nota">…</p> },
      ]}
    />
  );
}
