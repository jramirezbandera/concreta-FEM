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
import type { DatosDesplomes } from "../../../src/visor/datos.ts";
import { Campo, Chip, Disposicion, Separador } from "../armazon/Disposicion.tsx";
import { Situacion } from "../armazon/Situacion.tsx";
import { usePaneles } from "../armazon/paneles.ts";
import { IcDeformada } from "../armazon/iconos.tsx";
import { Cabecera, ComboCombinaciones, Seccion, TablaCombinaciones, TITULO_COMBINACIONES, AvisoDesactualizado } from "../componentes/comunes.tsx";
import { BarraModos } from "../espacios/BarraModos.tsx";
import { useVisor } from "../contexto.ts";
import { cota, fmt, fraccion, mm, coma } from "../fmt.ts";
import { usePedido } from "../sesion/usePedido.ts";
import { BarraVistas } from "../vistas/BarraVistas.tsx";
import type { EstadoVista } from "../vistas/estado.ts";
import { conMalla, Fuente3DModelo, FuenteEscena, planoAlzado, ZonaVistas } from "../vistas/Zona.tsx";
import { Vacio } from "../componentes/Vacio.tsx";

function Perfil({ d, cotas }: { d: DatosDesplomes; cotas: Map<string, number | null> }) {
  const pts = d.plantas.filter((p) => p.maestro && cotas.get(p.planta) !== null).map((p) => ({ z: cotas.get(p.planta)!, ux: p.maestro!.ux.v * 1000, uy: Math.abs(p.maestro!.uy.v * 1000) }));
  if (pts.length < 1) return <Vacio titulo="Sin diafragmas rígidos">No hay maestro por planta.</Vacio>;
  // UI2-2: márgenes para los rótulos (las cotas a la izquierda, los valores a los dos lados y arriba)
  // y el perfil desde el arranque, que no se mueve: antes eran dos puntos sueltos arriba del todo.
  const [W, H, ml, mr, mt, mb] = [300, 200, 46, 12, 18, 24];
  const hueco = 38;
  const zs = pts.map((p) => p.z);
  const todas = [...cotas.values()].filter((z): z is number => z !== null);
  const [z0, z1] = [Math.min(0, ...zs, ...todas), Math.max(...zs)];
  const umax = Math.max(1e-9, ...pts.flatMap((p) => [Math.abs(p.ux), p.uy]));
  const X = (u: number) => ml + hueco + ((u + umax) / (2 * umax)) * (W - ml - mr - 2 * hueco);
  const Y = (z: number) => H - mb - ((z - z0) / Math.max(1e-9, z1 - z0)) * (H - mb - mt);
  const orden = [...pts].sort((a, b) => a.z - b.z);
  const linea = (k: "ux" | "uy") => `M${X(0).toFixed(1)} ${Y(z0).toFixed(1)}` + orden.map((p) => `L${X(p[k]).toFixed(1)} ${Y(p.z).toFixed(1)}`).join("");
  return (
    <svg width="100%" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Perfil del desplazamiento del maestro por planta">
      <line x1={X(0)} x2={X(0)} y1={mt - 8} y2={H - mb} stroke="var(--color-border-main)" />
      <path d={linea("ux")} fill="none" stroke="var(--color-accent)" strokeWidth={1.6} />
      <path d={linea("uy")} fill="none" stroke="var(--color-uy)" strokeWidth={1.6} strokeDasharray="5 3" />
      {pts.map((p, i) => (
        <g key={i}>
          <circle cx={X(p.ux)} cy={Y(p.z)} r={2.5} fill="var(--color-accent)" />
          <circle cx={X(p.uy)} cy={Y(p.z)} r={2.5} fill="var(--color-uy)" />
          <text x={4} y={Y(p.z) + 3} fontSize={11} fontFamily="var(--font-mono)" fill="var(--color-text-muted)">
            {cota(p.z)}
          </text>
        </g>
      ))}
      {/* UI-20: el desplazamiento de la planta de arriba, rotulado en cada curva, y el 0 */}
      {(() => {
        const a = pts.reduce((x, p) => (p.z > x.z ? p : x), pts[0]!);
        const r = (u: number, color: string, dy: number) => (
          <text x={X(u) + (u >= 0 ? 5 : -5)} y={Y(a.z) + dy} fontSize={11} textAnchor={u >= 0 ? "start" : "end"} fontFamily="var(--font-mono)" fill={color} className="halo">
            {fmt(u, 2)}
          </text>
        );
        return (
          <>
            {r(a.ux, "var(--color-accent)", -5)}
            {r(a.uy, "var(--color-uy)", 12)}
          </>
        );
      })()}
      <text x={X(0)} y={H - 6} fontSize={11} textAnchor="middle" fontFamily="var(--font-mono)" fill="var(--color-text-muted)">
        0
      </text>
      <text x={W - 2} y={H - 6} fontSize={11} textAnchor="end" fontFamily="var(--font-mono)" fill="var(--color-text-muted)">
        {fmt(umax, 2)} mm
      </text>
      <text x={X(-umax)} y={H - 6} fontSize={11} textAnchor="middle" fontFamily="var(--font-mono)" fill="var(--color-text-muted)">
        {fmt(-umax, 2)}
      </text>
    </svg>
  );
}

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

  const propiedades = (
    <>
      <Cabecera
        icono={IcDeformada}
        tipo="Deformada"
        titulo="Desplomes"
        detalle={
          <>
            Por defecto, la ELS característica (si los casos llevan su acción; si no, cada caso). Para el viento solo, elija su caso.
          </>
        }
      />
      {d.diagnosticos && <p className="msj fail">{d.diagnosticos.map((y) => y.mensaje).join(" ")}</p>}
      {x && (
        <>
          <Seccion titulo="Desplome relativo" valor={`límite ${fraccion(x.limiteRelativo)}`}>
            <div className="fila">
              <span>Plantas que lo pasan</span>
              <span className={`v ${pasan ? "text-state-warn" : ""}`}>{pasan}</span>
            </div>
            <p className="nota">La tabla por planta, abajo.</p>
          </Seccion>
          <Seccion titulo="Perfil del maestro">
            <Perfil d={x} cotas={cotas} />
            <div className="flex gap-4 px-3.5 pb-2 text-[12px] text-text-secondary">
              <span className="flex items-center gap-1">
                <i className="inline-block h-[2px] w-4 bg-accent" /> ux
              </span>
              <span className="flex items-center gap-1">
                <i className="inline-block h-[2px] w-4" style={{ background: "var(--color-uy)" }} /> |uy|
              </span>
            </div>
          </Seccion>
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
