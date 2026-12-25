/**
 * Resultados · Modal (VS4, `docs/fem3d/viento-sismo.md` §3.5): las masas y los modos de vibración del
 * cálculo (`fem consultar modos`) y, con el espectro, el sismo del programa (`fem consultar sismo`).
 *
 * - En el 3D, la forma del modo elegido como una deformada animada (la de I4), con la mayor
 *   traslación de los centros de masas igual a la escala.
 * - En Propiedades, el modo (periodo, frecuencia, masa efectiva), las masas por planta con su centro de
 *   masas y, con espectro, el cortante en la base de cada dirección y el aviso de segundo orden.
 * - Abajo, la tabla de los modos (un clic elige uno) y la de los cortantes de planta por dirección.
 *
 * Todo número sale de las consultas de la sesión (pedidos `modal`, `modo` y `sismo`).
 */
import { useMemo, useState } from "react";
import { Campo, Chip, Disposicion, Separador } from "../armazon/Disposicion.tsx";
import { Situacion } from "../armazon/Situacion.tsx";
import { usePaneles } from "../armazon/paneles.ts";
import { IcModal } from "../armazon/iconos.tsx";
import { Cabecera, Seccion, AvisoDesactualizado } from "../componentes/comunes.tsx";
import { Cifras, ComoSeLee, PerfilPlantas } from "./DibujosResultado.tsx";
import { Plegado } from "../componentes/Plegado.tsx";
import { Vacio } from "../componentes/Vacio.tsx";
import { abrirGestor } from "../editor/referencia.tsx";
import { BarraModos } from "../espacios/BarraModos.tsx";
import { useVisor } from "../contexto.ts";
import { cota, fmt, textoApp } from "../fmt.ts";
import { usePedido } from "../sesion/usePedido.ts";
import { BarraVistas } from "../vistas/BarraVistas.tsx";
import type { EstadoVista } from "../vistas/estado.ts";
import { conMalla, Fuente3DModelo, FuenteEscena, planoAlzado, ZonaVistas } from "../vistas/Zona.tsx";
import { Espectro } from "../editor/Espectro.tsx";

const pct = (x: number) => `${fmt(100 * x, 1)} %`;

/** Lo que hace sobre todo un modo, en palabras: hacia dónde lleva más masa. */
function queMueve(masa: readonly number[]): string {
  const i = masa.indexOf(Math.max(...masa));
  if (!(masa[i]! > 0)) return "Sin masa que mover";
  return ["Se mueve en X", "Se mueve en Y", "Gira en planta"][i]!;
}

/** El modo es sobre todo de giro: su forma se lee en el giro, no en el centro de masas. */
const giraMas = (masa: readonly number[]): boolean => masa[2]! > Math.max(masa[0]!, masa[1]!);

/** La masa efectiva de un modo en cada dirección y, con la marca, la acumulada hasta él. */
function MasaModo({ m }: { m: { masaEfectiva: readonly number[]; acumulada: readonly number[] } }) {
  return (
    <div className="rs-barras" role="group" aria-label="Masa efectiva del modo">
      {["En X", "En Y", "En giro"].map((nombre, i) => (
        <div key={nombre}>
          <span>{nombre}</span>
          <span className="rs-barra" aria-hidden="true">
            <i style={{ width: `${(100 * m.masaEfectiva[i]!).toFixed(1)}%` }} />
            {m.acumulada[i] !== undefined && <em style={{ left: `${(100 * Math.min(1, m.acumulada[i]!)).toFixed(1)}%` }} />}
          </span>
          <span className="v">
            {pct(m.masaEfectiva[i]!)}
            {m.acumulada[i] !== undefined && <small>suman {pct(m.acumulada[i]!)}</small>}
          </span>
        </div>
      ))}
    </div>
  );
}

export function ModoModal() {
  const { proyecto } = useVisor();
  const pan = usePaneles("resultados:modal", { nav: false, props: true, dock: true, pestana: "modos" });
  // VC2: la forma del modo se ve también en planta y en alzado, así que ya no se fuerza un 3D al entrar
  const e = proyecto.estado!;
  const [modo, setModo] = useState(1);
  const [escalaDada, setEscalaDada] = useState<number | null>(null);
  const [animada, setAnimada] = useState(true);
  const [original, setOriginal] = useState(true);
  const modal = usePedido(proyecto.cliente, { tipo: "modal" });
  const sismo = usePedido(proyecto.cliente, { tipo: "sismo" });
  // SO: el segundo orden global de las hipótesis horizontales
  const segundoOrden = usePedido(proyecto.cliente, { tipo: "segundo-orden" });
  const so = segundoOrden.datos?.resultado ?? null;
  const md = modal.datos?.modal ?? null;
  // El motivo de la consulta es para el agente (la clave del fichero que falta); aquí, el botón que lo pone
  const sinSismo = !!modal.datos && !md && proyecto.edicion?.proyecto.modelo.acciones?.sismo === undefined;
  const sinSismoAviso = (
    <Vacio titulo="Los modos salen con el sismo" accion={proyecto.edicion ? { texto: "Configurar el sismo", alPulsar: () => abrirGestor({ coleccion: "acciones", pestana: "sismo", activar: true }) } : undefined}>
      Esta obra no lleva sismo. Se pone con su municipio, en Cargas · Sismo; después hay que volver a calcular y aquí salen las masas y los modos de vibración.
    </Vacio>
  );
  const n = md?.numeroDeModos ?? 0;
  const forma = usePedido(proyecto.cliente, md && modo <= n ? { tipo: "modo", modo } : null);
  const zs = e.plantas.map((p) => p.cota ?? 0);
  const alto = Math.max(1, Math.max(...zs) - Math.min(...zs));
  // La forma viene con la mayor traslación de los centros de masas igual a 1 m: la escala son los metros que se dibujan
  const escalaAuto = Math.max(0.05, Math.round(0.03 * alto * 20) / 20);
  const escala = escalaDada ?? escalaAuto;
  const m = md?.modos[modo - 1];
  const s = sismo.datos?.resultado ?? null;

  const herramientas = (
    <>
      <BarraModos />
      <Separador />
      <Campo etiqueta="Modo">
        <span className="flex items-center gap-1.5">
          <button type="button" className="btn" style={{ height: 28 }} disabled={modo <= 1} onClick={() => setModo((k) => Math.max(1, k - 1))} aria-label="Modo anterior">
            ‹
          </button>
          <select className="sel" value={modo} onChange={(x) => setModo(Number(x.target.value))} aria-label="Modo de vibración" disabled={!md}>
            {(md?.modos ?? []).map((x) => (
              <option key={x.modo} value={x.modo}>
                {x.modo} · T = {fmt(x.T, 3)} s · {pct(x.masaEfectiva[0])} X, {pct(x.masaEfectiva[1])} Y
              </option>
            ))}
          </select>
          <button type="button" className="btn" style={{ height: 28 }} disabled={modo >= n} onClick={() => setModo((k) => Math.min(n, k + 1))} aria-label="Modo siguiente">
            ›
          </button>
        </span>
      </Campo>
      <Separador />
      <Campo etiqueta="Amplitud (m)">
        <span className="flex items-center gap-1.5">
          <input type="number" min={0.01} step={0.05} className="sel w-[90px] text-right" aria-label="Amplitud de la forma, m" value={escala} onChange={(v) => setEscalaDada(Number(v.target.value) || escalaAuto)} />
          {escalaDada !== null && (
            <button type="button" className="btn" style={{ height: 28 }} onClick={() => setEscalaDada(null)} title="Volver a la amplitud automática">
              auto
            </button>
          )}
          <button type="button" className="btn" style={{ height: 28 }} aria-pressed={animada} data-on={animada} onClick={() => setAnimada((x) => !x)} title="La forma del modo, de 0 a la amplitud y vuelta, en bucle">
            {animada ? "Parar" : "Animar"}
          </button>
          <button type="button" className="btn" style={{ height: 28 }} aria-pressed={original} data-on={original} onClick={() => setOriginal((x) => !x)} title="Original: la estructura sin deformar, en gris, bajo la forma del modo en el 3D">
            Original
          </button>
        </span>
      </Campo>
      <Separador />
      <BarraVistas />
    </>
  );

  const def3D = useMemo(() => (forma.datos && !proyecto.desactualizado ? { u: forma.datos.u, escala, extremos: forma.datos.extremos, animada, original } : null), [forma.datos, escala, proyecto.desactualizado, animada, original]);
  const vista = (
    <ZonaVistas
      fuentes={{
        dibuja: "La forma del modo",
        // VC2: la forma del modo también en planta (el diafragma girado y desplazado) y en alzado (del worker, `src/agente/render/deformada.ts`)
        planta: (v: EstadoVista) => (v.planta ? <FuenteEscena fuente={md && modo <= n ? { tipo: "planta", planta: v.planta, vista: conMalla({ vista: "deformada" as const, deformada: { modo, escala } }, v) } : { tipo: "planta", planta: v.planta, vista: { vista: "modelo" } }} /> : null),
        malla: true,
        alzado: (v: EstadoVista) => <FuenteEscena fuente={v.eje ? { tipo: "alzado", plano: planoAlzado(v.eje, v), ...(md && modo <= n ? { deformada: { modo, escala } } : {}) } : null} />,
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
          proyecto.desactualizado || !m ? null : (
            <>
              <Chip>
                <strong className="font-semibold">Modo {m.modo}</strong> · T = {fmt(m.T, 3)} s · f = {fmt(m.f, 2)} Hz
              </Chip>
              <Chip acento>masa efectiva {pct(m.masaEfectiva[0])} X · {pct(m.masaEfectiva[1])} Y · {pct(m.masaEfectiva[2])} giro</Chip>
            </>
          );

  const tablaModos = md ? (
    <Seccion titulo="Modos de vibración" valor={`${md.numeroDeModos}, ${md.masaEn === "nudos" ? "los que mueven masa" : "tres por planta con masa"}`}>
      <table className="tb">
        <thead>
          <tr>
            <th>Modo</th>
            <th>T s</th>
            <th>f Hz</th>
            <th>Masa X</th>
            <th>Masa Y</th>
            <th>Giro</th>
            <th>Σ X</th>
            <th>Σ Y</th>
            {s && <th>V base X kN</th>}
            {s && <th>V base Y kN</th>}
          </tr>
        </thead>
        <tbody>
          {md.modos.map((x) => {
            const vx = s?.direcciones[0]?.modos.find((y) => y.modo === x.modo);
            const vy = s?.direcciones[1]?.modos.find((y) => y.modo === x.modo);
            return (
              <tr key={x.modo} className="clic" data-on={x.modo === modo} onClick={() => setModo(x.modo)}>
                <td>
                  {x.modo}
                  {s?.direcciones.some((d) => d.dominante.modo === x.modo) && <small className="txt">dominante según {s.direcciones.filter((d) => d.dominante.modo === x.modo).map((d) => d.eje).join(" e ")}</small>}
                </td>
                <td>{fmt(x.T, 3)}</td>
                <td>{fmt(x.f, 2)}</td>
                <td>{pct(x.masaEfectiva[0])}</td>
                <td>{pct(x.masaEfectiva[1])}</td>
                <td>{pct(x.masaEfectiva[2])}</td>
                <td>{pct(x.acumulada[0])}</td>
                <td>{pct(x.acumulada[1])}</td>
                {s && <td>{vx ? fmt(vx.cortanteBasal, 1) : "—"}</td>}
                {s && <td>{vy ? fmt(vy.cortanteBasal, 1) : "—"}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="nota">Masa efectiva de cada modo, entre la que vibra{md.masaEn === "plantas" ? " (la de las plantas con diafragma rígido)" : ""}, en X, en Y y en el giro alrededor del centro de masas; Σ, la acumulada. Un clic en un modo lo enseña en el 3D.{s ? " V base: el cortante en la base del modo con el espectro, con su signo; el combinado, en Propiedades." : ""}</p>
      {md.masaResidual && <p className="nota">Hay forjados sin diafragma rígido, así que la masa está en los nudos y sólo se calculan los modos que la mueven. La que les falta ({pct(md.masaResidual[0])} según X y {pct(md.masaResidual[1])} según Y) entra en el sismo como una respuesta más, con la mayor aceleración del espectro.</p>}
    </Seccion>
  ) : sinSismo ? (
    sinSismoAviso
  ) : (
    <p className="nota">{modal.datos ? textoApp(modal.datos.motivo ?? "") : "…"}</p>
  );

  const tablaCortantes = s ? (
    <Seccion titulo="Cortantes de planta" valor={`regla ${s.regla === "cqc" ? "cuadrática completa" : "del art. 3.6.2.4"}`}>
      <table className="tb">
        <thead>
          <tr>
            <th>Planta</th>
            <th>Cota m</th>
            <th>Masa t</th>
            <th>V según X kN</th>
            <th>F equiv. X kN</th>
            <th>Par X kN·m</th>
            <th>u·μ X mm</th>
            <th>θ X</th>
            <th>V según Y kN</th>
            <th>F equiv. Y kN</th>
            <th>Par Y kN·m</th>
            <th>u·μ Y mm</th>
            <th>θ Y</th>
          </tr>
        </thead>
        <tbody>
          {s.direcciones[0]!.plantas.map((px, i) => {
            const py = s.direcciones[1]!.plantas[i];
            return (
              <tr key={px.plantas.join("/")}>
                <td>{px.plantas.join(" / ")}</td>
                <td>{cota(px.cota)}</td>
                <td>{fmt(px.masa, 1)}</td>
                <td>{fmt(px.cortante, 1)}</td>
                <td>{fmt(px.fuerza, 1)}</td>
                <td>{fmt(px.par, 1)}</td>
                <td>{fmt(1000 * px.desplazamiento, 1)}</td>
                <td className={px.theta >= 0.1 ? "w" : undefined}>{fmt(px.theta, 3)}</td>
                <td>{py ? fmt(py.cortante, 1) : "—"}</td>
                <td>{py ? fmt(py.fuerza, 1) : "—"}</td>
                <td>{py ? fmt(py.par, 1) : "—"}</td>
                <td>{py ? fmt(1000 * py.desplazamiento, 1) : "—"}</td>
                <td className={py && py.theta >= 0.1 ? "w" : undefined}>{py ? fmt(py.theta, 3) : "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="nota">V: el cortante combinado bajo la planta; F equiv.: la combinación de las fuerzas de la planta en cada modo (juntas suman más que el cortante en la base); par: el de la excentricidad accidental (F·e); u·μ: el desplazamiento combinado del centro de masas, por la ductilidad; θ = P·d/(V·h), art. 3.8 (por encima de 0,10 hay que considerar el segundo orden).</p>
    </Seccion>
  ) : (
    <p className="nota">{sismo.datos ? (sismo.datos.definido ? textoApp(sismo.datos.motivo ?? "…") : "Sin emplazamiento (municipio o ab) no hay espectro: sólo masas y modos. Se da en Cargas · Sismo.") : "…"}</p>
  );

  const propiedades = (
    <>
      <Cabecera icono={IcModal} tipo={m ? `Modo ${m.modo} de ${n}` : "Modal"} titulo={m ? queMueve(m.masaEfectiva) : "Masas y modos"} detalle={m ? "Cómo vibra el edificio en este modo y cuánta masa se mueve con él." : "Los modos de vibración, de las masas de las cargas."} />
      {sinSismo ? sinSismoAviso : modal.diagnosticos && <p className="msj fail">{modal.diagnosticos.map((y) => textoApp(y.mensaje)).join(" ")}</p>}
      {m && md && (
        <>
          <Cifras
            cifras={[
              { nombre: "Periodo", valor: fmt(m.T, 3), unidad: "s" },
              { nombre: "Frecuencia", valor: fmt(m.f, 2), unidad: "Hz" },
            ]}
          />
          {giraMas(m.masaEfectiva) ? (
            <PerfilPlantas plantas={md.plantas.map((p, k) => ({ planta: p.planta, z: p.cota, ux: m.forma[k]![2]! }))} z0={Math.min(0, ...zs)} nombres={["giro de cada planta"]} unidad="rad/m" nombre={`Giro de las plantas en el modo ${m.modo}`} />
          ) : (
            <PerfilPlantas plantas={md.plantas.map((p, k) => ({ planta: p.planta, z: p.cota, ux: m.forma[k]![0]!, uy: m.forma[k]![1]! }))} z0={Math.min(0, ...zs)} nombres={["en X", "en Y"]} unidad="la mayor, 1" nombre={`Forma del modo ${m.modo} por plantas`} />
          )}
          <Seccion titulo="Masa que mueve" valor="la marca, con los anteriores">
            <MasaModo m={m} />
          </Seccion>
          <Plegado titulo="La forma, planta a planta" valor="ux, uy y giro">
            <table className="tb">
              <thead>
                <tr>
                  <th>Planta</th>
                  <th>ux</th>
                  <th>uy</th>
                  <th>rz</th>
                </tr>
              </thead>
              <tbody>
                {md.plantas.map((p, k) => (
                  <tr key={p.planta}>
                    <td>{p.planta}</td>
                    <td>{fmt(m.forma[k]![0], 3)}</td>
                    <td>{fmt(m.forma[k]![1], 3)}</td>
                    <td>{fmt(m.forma[k]![2], 4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="nota">En el centro de masas de cada planta, con la mayor traslación igual a 1 (rz en rad/m).</p>
          </Plegado>
        </>
      )}
      {md && (
        <Plegado titulo="Masas" valor={`${fmt(md.masas.plantas, 1)} t · ${fmt(md.peso, 0)} kN`}>
          <table className="tb">
            <thead>
              <tr>
                <th>Planta</th>
                <th>Masa t</th>
                <th>Centro x · y m</th>
                <th>Radio de giro m</th>
              </tr>
            </thead>
            <tbody>
              {md.plantas.map((p) => (
                <tr key={p.planta}>
                  <td>
                    {p.planta}
                    <small>{cota(p.cota)}</small>
                  </td>
                  <td>{fmt(p.masa, 1)}</td>
                  <td>
                    {fmt(p.cm[0], 2)} · {fmt(p.cm[1], 2)}
                  </td>
                  <td>{fmt(p.radioDeGiro, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="nota">
            Las masas salen de las cargas: las permanentes enteras y las de uso con la fracción del art. 3.2 de la NCSE-02. {fmt(md.masas.terreno, 1)} t van directas al terreno y {fmt(md.masas.repartida, 1)} t, de nudos entre plantas, {md.masaEn === "nudos" ? "vibran en su sitio y aquí se cuentan en la planta más cercana" : "se reparten por su cota"}.
          </p>
        </Plegado>
      )}
      {s && (
        <Seccion titulo="Sismo del programa" valor="espectros de respuesta">
          {s.direcciones.map((d) => (
            <div className="fila" key={d.eje}>
              <span>
                Según {d.eje} · modo dominante {d.dominante.modo} (T = {fmt(d.dominante.T, 3)} s)
              </span>
              <span className="v">
                {fmt(d.cortanteBasal, 1)} kN · {pct(d.coeficienteSismico)}
              </span>
            </div>
          ))}
          {s.conEscaleras?.direcciones.map((d) => (
            <div className="fila" key={`esc-${d.eje}`}>
              <span>
                Según {d.eje}, con {s.conEscaleras!.escaleras.length === 1 ? "la escalera" : "las escaleras"} (T = {fmt(d.T, 3)} s)
              </span>
              <span className="v">{fmt(d.cortanteBasal, 1)} kN</span>
            </div>
          ))}
          {s.conEscaleras && (
            <p className="nota">
              {s.conEscaleras.escaleras.length === 1 ? `La escalera ${s.conEscaleras.escaleras[0]} va unida` : `Las escaleras ${s.conEscaleras.escaleras.join(", ")} van unidas`} a los forjados: el sismo se calcula con {s.conEscaleras.escaleras.length === 1 ? "ella" : "ellas"} y sin {s.conEscaleras.escaleras.length === 1 ? "ella" : "ellas"}, y cada pieza se comprueba con lo peor de los dos. Los modos de esta pantalla son sin {s.conEscaleras.escaleras.length === 1 ? "ella" : "ellas"}.
            </p>
          )}
          <div className="fila">
            <span>Peso sísmico</span>
            <span className="v">{fmt(s.peso, 0)} kN</span>
          </div>
          {s.direcciones.some((d) => d.thetaMaxima >= 0.1) && <p className="msj warn">θ llega a {fmt(Math.max(...s.direcciones.map((d) => d.thetaMaxima)), 2)}: hay que considerar los efectos de segundo orden (art. 3.8){so?.amplificar ? ": el cálculo los considera con el γz de cada hipótesis horizontal (Segundo orden global, abajo), que no es el método de la norma sismorresistente." : ", y el segundo orden global del cálculo está desactivado: las combinaciones son de primer orden."}</p>}
          {sismo.datos?.curva && sismo.datos.espectro && <Espectro curva={sismo.datos.curva} periodos={sismo.datos.periodos} TA={sismo.datos.espectro.emplazamiento.TA} TB={sismo.datos.espectro.emplazamiento.TB} ac={sismo.datos.espectro.emplazamiento.ac} />}
          <ComoSeLee>
            <p>El cortante en la base de cada dirección, con todos los modos combinados, y su parte del peso. El emplazamiento se cambia en Cargas · Sismo. Los casos EX±e y EY±e entran en las combinaciones de la situación sísmica de todas las pantallas.</p>
          </ComoSeLee>
        </Seccion>
      )}
      {so && so.hipotesis.length > 0 && (
        <Seccion titulo="Segundo orden global (P-Δ)" valor={so.amplificar ? "amplificado" : "desactivado"}>
          {so.maximos.map((m) => (
            <div className="fila" key={m.caso}>
              <span>
                {m.caso} · Q máx. {fmt(m.Q, 3)} en {m.combinacion}
              </span>
              <span className="v">γz = {m.coeficiente === null ? "∞" : fmt(m.coeficiente, 3)}</span>
            </div>
          ))}
          {segundoOrden.datos?.problemas.map((d) => (
            <p key={d.codigo} className={d.severidad === "error" ? "msj fail" : d.severidad === "aviso" ? "msj warn" : "nota"}>
              {textoApp(d.mensaje)}
            </p>
          ))}
          <ComoSeLee>
            <p>
            Coeficiente de estabilidad global de cada hipótesis horizontal, γz = 1 / (1 − Q), con los desplazamientos del cálculo multiplicados por {fmt(so.multiplicador, 1)}.{" "}
            {so.amplificar ? "En cada combinación, el factor de la hipótesis va multiplicado por su γz (esfuerzos y desplazamientos de todas las pantallas), y los pilares se comprueban con β = 1." : "Desactivado: las combinaciones son de primer orden; una estructura traslacional pide β > 1 en los pilares."}{" "}
            Se cambia en Cargas · Viento y sismo · Segundo orden.
            </p>
          </ComoSeLee>
        </Seccion>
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
        { id: "modos", titulo: "Modos", insignia: md?.numeroDeModos, contenido: tablaModos },
        { id: "cortantes", titulo: "Cortantes de planta", contenido: tablaCortantes },
      ]}
    />
  );
}
