/**
 * Resultados · Deformada (la pantalla 6 de V1, Desplomes): `fem consultar deriva` por planta (el mayor desplome relativo d/h con su
 * pilar y su combinación, y el desplazamiento del maestro de su diafragma), frente al límite de A3,
 * y la deformada 3D en la combinación pésima (o en la elegida, si es una sola).
 *
 * I4: la deformada lleva debajo la original (las barras y el alámbrico, en gris), se puede animar
 * (de 0 a la escala y vuelta) y rotula el nudo del mayor |u| y el del menor uz, de su consulta.
 */
import { useMemo, useState } from "react";
import type { EleccionCombinaciones } from "../../../src/visor/sesion.ts";
import { Campo, Chip, Disposicion, Separador } from "../armazon/Disposicion.tsx";
import { Situacion } from "../armazon/Situacion.tsx";
import { usePaneles } from "../armazon/paneles.ts";
import { IcDeformada } from "../armazon/iconos.tsx";
import { Cabecera, ComboCombinaciones, Seccion, TablaCombinaciones, TITULO_COMBINACIONES, AvisoDesactualizado } from "../componentes/comunes.tsx";
import { BarraModos } from "../espacios/BarraModos.tsx";
import { useVisor } from "../contexto.ts";
import { fmt, fraccion, mm, coma } from "../fmt.ts";
import { usePedido } from "../sesion/usePedido.ts";
import { BarraVistas } from "../vistas/BarraVistas.tsx";
import type { EstadoVista } from "../vistas/estado.ts";
import { conMalla, Fuente3DModelo, FuenteEscena, planoAlzado, ZonaVistas } from "../vistas/Zona.tsx";
import { Vacio } from "../componentes/Vacio.tsx";
import { Barras, Cifras, ComoSeLee, PerfilPlantas } from "./DibujosResultado.tsx";

export function ModoDeformada() {
  const { proyecto, planta } = useVisor();
  const pan = usePaneles("resultados:deformada", { nav: false, props: true, dock: true, pestana: "desplomes" });
  // VC2: la deformada se ve también en planta y en alzado, así que ya no se fuerza un 3D al entrar
  const e = proyecto.estado!;
  const [eleccion, setEleccion] = useState<EleccionCombinaciones>({ tipo: "defecto" });
  const [escalaDada, setEscalaDada] = useState<number | null>(null);
  const [animada, setAnimada] = useState(false);
  const [original, setOriginal] = useState(true);
  const d = usePedido(proyecto.cliente, { tipo: "desplomes", combinaciones: eleccion });
  const x = d.datos;
  const unaSola = eleccion.tipo === "combinacion" || eleccion.tipo === "caso";
  const def: EleccionCombinaciones | null = unaSola ? eleccion : x?.pesima ? { tipo: "una", de: eleccion, nombre: x.pesima } : null;
  const deformada = usePedido(proyecto.cliente, def ? { tipo: "deformada", combinaciones: def } : null);
  const cotas = new Map(e.plantas.map((p) => [p.id, p.cota]));
  const zs = e.plantas.map((p) => p.cota ?? 0);
  const alto = Math.max(1, Math.max(...zs) - Math.min(...zs));
  let umax = 0;
  if (deformada.datos) for (const v of deformada.datos.u) umax = Math.max(umax, Math.abs(v));
  const escalaAuto = umax > 0 ? Math.round((0.05 * alto) / umax / 10) * 10 || 1 : 1;
  const escala = escalaDada ?? escalaAuto;
  const pasan = x?.plantas.filter((p) => p.desplome && p.desplome.v > x.limiteRelativo).length ?? 0;

  const herramientas = (
    <>
      {/* Los modos, siempre en el mismo sitio (UI-51); detrás, lo de cada modo */}
      <BarraModos />
      <Separador />
      <ComboCombinaciones estado={e} valor={eleccion} onCambio={setEleccion} proposito="desplazamientos" />
      <Separador />
      <Campo etiqueta="Escala de la deformada">
        <span className="flex items-center gap-1.5">
          <input type="number" min={1} step={10} className="sel w-[90px] text-right" aria-label="Escala de la deformada" value={escala} onChange={(v) => setEscalaDada(Number(v.target.value) || 1)} />
          {escalaDada !== null && (
            <button type="button" className="btn" style={{ height: 28 }} onClick={() => setEscalaDada(null)} title="Volver a la escala automática">
              auto ({fmt(escalaAuto, 0)})
            </button>
          )}
          <button type="button" className="btn" style={{ height: 28 }} aria-pressed={animada} data-on={animada} onClick={() => setAnimada((x) => !x)} title="La deformada de 0 a la escala y vuelta, en bucle">
            {animada ? "Parar" : "Animar"}
          </button>
          <button type="button" className="btn" style={{ height: 28 }} aria-pressed={original} data-on={original} onClick={() => setOriginal((x) => !x)} title="Original: la estructura sin deformar, en gris, bajo la deformada en el 3D">
            Original
          </button>
        </span>
      </Campo>
      <Separador />
      <BarraVistas />
    </>
  );

  const def3D = useMemo(() => (deformada.datos && !proyecto.desactualizado ? { u: deformada.datos.u, escala, extremos: deformada.datos.extremos, animada, original } : null), [deformada.datos, escala, proyecto.desactualizado, animada, original]);
  const vista = (
    <ZonaVistas
      fuentes={{
        dibuja: "La deformada",
        // VC2: en planta, lo horizontal y el d/h de cada pilar; en alzado, δ en el plano y d/h por tramo (del worker, `src/agente/render/deformada.ts`)
        planta: (v: EstadoVista) => (v.planta ? <FuenteEscena fuente={def ? { tipo: "planta", planta: v.planta, vista: conMalla({ vista: "deformada" as const, deformada: { combinaciones: def, escala } }, v) } : { tipo: "planta", planta: v.planta, vista: { vista: "modelo" } }} /> : null),
        malla: true,
        alzado: (v: EstadoVista) => <FuenteEscena fuente={v.eje ? { tipo: "alzado", plano: planoAlzado(v.eje, v), ...(def ? { deformada: { combinaciones: def, escala } } : {}) } : null} />,
        cabeceraPlanta: () => cabecera,
        cabeceraAlzado: () => cabecera,
        tresD: () =>
          proyecto.desactualizado ? (
            <div className="velo">
              <AvisoDesactualizado />
            </div>
          ) : (
            <Fuente3DModelo deformada={def3D} modo="analitico" />
          ),
        cabecera3D: () => cabecera,
      }}
    />
  );
  // La misma cabecera en las tres vistas
  const cabecera =
          proyecto.desactualizado ? null : deformada.diagnosticos?.some((x) => x.codigo === "visor/deformada-sismo") ? (
            // VS-o: con el sismo del programa no hay deformada de la combinación
            <Chip title={deformada.diagnosticos[0]!.mensaje}>
              <strong className="font-semibold">Sin deformada</strong> · <span className="mono">{def?.tipo === "una" ? def.nombre : def?.tipo === "combinacion" ? def.nombre : def?.tipo === "caso" ? def.caso : "—"}</span> lleva el sismo del programa: sus desplazamientos no son simultáneos. La forma de cada modo, en Modal.
            </Chip>
          ) : (
            <>
              <Chip>
                <strong className="font-semibold">Deformada</strong> ×{fmt(escala, 0)}
              </Chip>
              <Chip acento title={deformada.datos?.etiqueta && coma(deformada.datos.etiqueta)}>
                {/* R-21: el desplazamiento total del nudo que se rotula en el 3D, con su nombre (decía «máx.» con la mayor componente, otro número) */}
                <span className="mono">{deformada.datos?.comb ?? "—"}</span> · desplazamiento total máx. {fmt(deformada.datos?.extremos.find((y) => y.que === "mayor |u|")?.valor ?? null, 2)} mm{!unaSola && x?.pesima ? " · la del mayor desplome relativo" : ""}
              </Chip>
            </>
          );

  const tabla = x ? (
    <Seccion titulo="Desplome relativo" valor={`límite ${fraccion(x.limiteRelativo)}`}>
      <table className="tb">
        <thead>
          <tr>
            <th>Planta</th>
            <th>d mm</th>
            <th>d/h</th>
            <th>ux mm</th>
            <th>uy mm</th>
          </tr>
        </thead>
        <tbody>
          {x.plantas.map((p) => {
            const pasa = !!p.desplome && p.desplome.v > x.limiteRelativo;
            return (
              <tr key={p.planta} data-on={p.planta === planta}>
                <td>
                  {p.planta}
                  <small className="txt" title="La altura del tramo de debajo, la del desplome relativo">tramo de debajo, {fmt(p.altura, 2)} m</small>
                </td>
                <td>
                  {p.desplome ? mm(p.desplome.d) : "—"}
                  <small>{p.desplome?.pieza ?? ""}</small>
                </td>
                <td className={pasa ? "w" : undefined}>
                  {p.desplome ? fraccion(p.desplome.v) : "—"}
                  <small>{p.desplome?.comb ?? ""}</small>
                </td>
                <td>
                  {p.maestro ? mm(p.maestro.ux.v) : "—"}
                  <small>{p.maestro?.ux.comb ?? ""}</small>
                </td>
                <td>
                  {p.maestro ? mm(p.maestro.uy.v) : "—"}
                  <small>{p.maestro?.uy.comb ?? ""}</small>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="nota">d: el mayor desplome de un pilar respecto a la planta de abajo (su pilar debajo); ux, uy: los del maestro del diafragma, el mayor |·| de cada uno, cada uno con su combinación.</p>
    </Seccion>
  ) : (
    <p className="nota">…</p>
  );

  const conDesplome = x?.plantas.filter((p) => p.desplome) ?? [];
  const peor = conDesplome.reduce<(typeof conDesplome)[number] | null>((m, p) => (!m || p.desplome!.v > m.desplome!.v ? p : m), null);
  // El centro de cada diafragma, en mm (ux con su signo; uy, en valor absoluto como su columna de la tabla)
  const maestros = (x?.plantas ?? []).flatMap((p) => (p.maestro && cotas.get(p.planta) != null ? [{ planta: p.planta, z: cotas.get(p.planta)!, ux: p.maestro.ux.v * 1000, uy: Math.abs(p.maestro.uy.v * 1000) }] : []));
  const z0 = Math.min(0, ...zs);
  const propiedades = (
    <>
      <Cabecera icono={IcDeformada} tipo="Deformada" titulo="Desplomes" detalle={x ? `Lo que se desplaza cada planta respecto a la de abajo, en ${x.combinaciones.descripcion === "casos" ? "cada caso" : x.combinaciones.descripcion}.` : "…"} />
      {d.diagnosticos && <p className="msj fail">{d.diagnosticos.map((y) => y.mensaje).join(" ")}</p>}
      {x && (
        <>
          {peor && (
            <Cifras
              cifras={[
                { nombre: "Mayor desplome", valor: fraccion(peor.desplome!.v), pie: `${peor.desplome!.pieza ? `${peor.desplome!.pieza} · ` : ""}bajo ${peor.planta} · ${peor.desplome!.comb}`, ...(peor.desplome!.v > x.limiteRelativo ? { tono: "warn" as const } : {}) },
                { nombre: "Límite", valor: fraccion(x.limiteRelativo), pie: pasan ? `lo ${pasan === 1 ? "pasa 1 planta" : `pasan ${pasan} plantas`}` : "ninguna planta lo pasa" },
              ]}
            />
          )}
          {conDesplome.length > 0 && (
            <Seccion titulo="Desplome por planta" valor="la marca, el límite">
              <Barras
                etiqueta="Desplome relativo de cada planta"
                limite={x.limiteRelativo}
                filas={conDesplome.map((p) => ({ clave: p.planta, nombre: p.planta, v: p.desplome!.v, texto: fraccion(p.desplome!.v), tono: p.desplome!.v > x.limiteRelativo ? "warn" : "ok" }))}
              />
            </Seccion>
          )}
          <Seccion titulo="Desplazamiento de cada planta" valor="mm">
            {maestros.length ? (
              <PerfilPlantas plantas={maestros} z0={z0} nombres={["en X", "en Y (valor absoluto)"]} nombre="Desplazamiento del centro de cada planta" />
            ) : (
              <Vacio titulo="Sin diafragmas rígidos">Ninguna planta se mueve como un solo bloque: no hay un desplazamiento por planta.</Vacio>
            )}
          </Seccion>
          <ComoSeLee>
            <p>El desplome es el desplazamiento horizontal entre la cabeza y el pie de un pilar, dividido por su altura. Por defecto, en la ELS característica; para el viento solo, elija su caso arriba.</p>
          </ComoSeLee>
        </>
      )}
    </>
  );

  return (
    <Disposicion
      paneles={pan}
      etiquetaHerramientas="Herramientas de Resultados"
      herramientas={herramientas}
      vista={vista}
      nav={{ titulo: "Navegador", contenido: <Situacion /> }}
      props={{ titulo: "Propiedades", contenido: propiedades }}
      dock={[
        { id: "desplomes", titulo: "Desplomes por planta", contenido: tabla },
        { id: "combinaciones", titulo: TITULO_COMBINACIONES, insignia: x?.combinaciones.nombres.length, contenido: x ? <TablaCombinaciones c={x.combinaciones} resaltar={x.pesima} /> : <p className="nota">…</p> },
      ]}
    />
  );
}
