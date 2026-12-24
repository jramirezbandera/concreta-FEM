/**
 * Los nudos de pilar y vigas (`docs/fem3d/nudos.md`): si sus barras caben, en una tabla, y las del elegido
 * colocadas, en planta. Los números, los del worker (`visor/nudos.ts`).
 */
import { useMemo, useState } from "react";
import type { CapaColocada, CaraNudo, EstadoNudo } from "../../../src/comprobaciones/nudos.ts";
import type { DatosNudos, NudoVista } from "../../../src/visor/nudos.ts";
import { filaElegible, Seccion } from "../componentes/comunes.tsx";
import { TablaEnColumnas } from "../componentes/TablaEnColumnas.tsx";
import { Vacio } from "../componentes/Vacio.tsx";
import { useLetra } from "../editor/CroquisForjado.tsx";
import { plural } from "../fmt.ts";

const ESTADO: Record<EstadoNudo, { texto: string; tono: string; orden: number }> = {
  "no-cabe": { texto: "No caben", tono: "warn", orden: 0 },
  justa: { texto: "Falla la viga", tono: "warn", orden: 1 },
  cabe: { texto: "Caben", tono: "ok", orden: 2 },
};
const REMEDIOS_NO_CABEN = [
  "menos barras y más gruesas, o repartir de otra forma las del pilar (se cambia en «Armado»);",
  "las que sobran en una segunda capa, con menos canto;",
  "barras agrupadas en contacto, con más anclaje y más solape;",
  "una viga o un pilar más anchos.",
];
const REMEDIOS_VIGA = ["una barra más en el apoyo de esa viga (se cambia en «Armado»);", "que pase por fuera ella, si a la otra le sobra;", "más canto."];
const [W, H] = [520, 262];

/** Las barras de una cara vistas desde arriba: las verticales del pilar y las de cada viga donde han quedado. */
function Cara({ n, cara, x0, w }: { n: NudoVista; cara: CaraNudo; x0: number; w: number }) {
  const capas = n.capas.filter((c) => c.cara === cara).sort((a, b) => a.orden - b.orden);
  const alcance = 1.45 * Math.max(...n.contorno.map((p) => Math.hypot(p[0], p[1])).map((r) => r * 0.72), ...capas.flatMap((c) => c.ancho.map(Math.abs)), 100);
  const k = Math.min(w, H - 26) / (2 * alcance);
  const [cx, cy] = [x0 + w / 2, 22 + (H - 26) / 2];
  const X = (x: number) => cx + x * k;
  const Y = (y: number) => cy - y * k;
  const tramo = (c: CapaColocada, v: number, s: readonly [number, number]) => {
    const [a, b] = [Math.max(s[0], -alcance), Math.min(s[1], alcance)];
    const en = (t: number) => [X(t * c.u[0] - v * c.u[1]), Y(t * c.u[1] + v * c.u[0])];
    return [en(a), en(b)] as const;
  };
  // Desde arriba, lo de más arriba tapa: arriba, la capa de fuera; abajo, la de dentro
  const pinta = cara === "superior" ? [...capas].reverse() : capas;
  return (
    <g data-cara={cara}>
      <text x={cx} y={12} textAnchor="middle" className="ca-titulo">
        {cara === "superior" ? "Armadura de arriba" : "Armadura de abajo"}
      </text>
      <polygon points={n.contorno.map((p) => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(" ")} className="cq-hormigon" />
      {pinta.map((c, i) => (
        <g key={i} className="nudo-capa" data-orden={Math.min(c.orden, 1)} data-mal={!c.cabe || undefined}>
          {c.barras.map((b) => {
            const [p, q] = tramo(c, b.v, b.s);
            return <line key={b.id} x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} style={{ strokeWidth: Math.max(b.d * k, 1.6) }} />;
          })}
        </g>
      ))}
      {/* (encima de todo: suben por el nudo, y así se ve a cuál se tocaría) */}
      {n.verticales[cara].map((b, i) => (
        <circle key={i} cx={X(b.p[0])} cy={Y(b.p[1])} r={Math.max((b.d * k) / 2, 2)} className="ca-barra" />
      ))}
      {!capas.length && (
        <text x={cx} y={cy} textAnchor="middle">
          sin barras
        </text>
      )}
    </g>
  );
}

function Croquis({ n }: { n: NudoVista }) {
  const [svg, letra] = useLetra(W);
  const cruce = n.capas.some((c) => c.orden > 0);
  const mal = n.capas.some((c) => !c.cabe);
  return (
    <figure className="croquis nudo-croquis" style={letra} data-croquis-nudo={n.clave}>
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Las barras de ${n.pilar} en ${n.planta}, desde arriba`}>
        <clipPath id="nudo-arriba"><rect x={0} y={0} width={W / 2 - 4} height={H} /></clipPath>
        <clipPath id="nudo-abajo"><rect x={W / 2 + 4} y={0} width={W / 2 - 4} height={H} /></clipPath>
        <g clipPath="url(#nudo-arriba)"><Cara n={n} cara="superior" x0={0} w={W / 2 - 4} /></g>
        <g clipPath="url(#nudo-abajo)"><Cara n={n} cara="inferior" x0={W / 2 + 4} w={W / 2 - 4} /></g>
      </svg>
      <figcaption className="nudo-leyenda">
        <span><i data-que="pilar" />Barras del pilar</span>
        <span><i data-que="fuera" />{cruce ? "Viga, por fuera" : "Viga"}</span>
        {cruce && <span><i data-que="dentro" />Viga, por dentro</span>}
        {mal && <span><i data-que="mal" />No caben</span>}
      </figcaption>
    </figure>
  );
}

/** Lo que dice de un nudo su fila, contando que se haya dado por resuelto. */
const estadoVisto = (n: NudoVista) => (n.resuelto === "si" ? { texto: "Resuelto", tono: "neu", orden: 1.5 } : ESTADO[n.estado]);

export function PanelNudos({ datos, cargando, clave, elegir, ver3D, resolver }: { /** Dar un nudo por resuelto, o volver a avisar de él; sin ella no se puede editar. */ resolver?: ((n: NudoVista, si: boolean) => void) | undefined; datos: DatosNudos | null; cargando: boolean; clave: string | null; elegir: (n: NudoVista) => void; ver3D: (n: NudoVista) => void }) {
  const [soloMal, setSoloMal] = useState(false);
  const nudos = datos?.nudos;
  const filas = useMemo(() => [...(nudos ?? [])].filter((n) => !soloMal || (n.estado !== "cabe" && n.resuelto !== "si")).sort((a, b) => estadoVisto(a).orden - estadoVisto(b).orden), [nudos, soloMal]);
  if (!datos) return <p className="nota">{cargando ? "Revisando los nudos…" : "Sin nudos que revisar."}</p>;
  if (!datos.nudos.length) return <Vacio titulo="Sin nudos que revisar">{datos.sinArmado ? "Hace falta el armado de los pilares y de las vigas de hormigón." : "Ninguna viga de hormigón se apoya en un pilar de hormigón."}</Vacio>;
  const cuantos = (e: EstadoNudo) => datos.nudos.filter((n) => n.estado === e && n.resuelto !== "si").length;
  const [mal, justa] = [cuantos("no-cabe"), cuantos("justa")];
  const resueltos = datos.nudos.filter((n) => n.resuelto === "si").length;
  const n = datos.nudos.find((x) => x.clave === clave) ?? null;
  return (
    <div className="nudos" data-nudos>
      <Seccion
        titulo="Nudos de pilares y vigas"
        valor={
          <span data-resumen-nudos>
            {mal || justa ? [mal ? `en ${mal} no caben` : "", justa ? `en ${justa} falla la viga` : ""].filter(Boolean).join(" · ") : resueltos ? "nada que resolver" : "caben en todos"} · {resueltos ? `${plural(resueltos, "resuelto")} · ` : ""}{plural(datos.nudos.length, "nudo")}
            {cargando ? " · revisando…" : ""}
          </span>
        }
      >
        <p className="nota">
          <label className="inline-flex items-center gap-1.5">
            <input type="checkbox" checked={soloMal} onChange={(x) => setSoloMal(x.target.checked)} /> Sólo los que tienen algo que resolver
          </label>
        </p>
        {filas.length ? (
          <TablaEnColumnas maxColumnas={2}>
            <table className="tb" data-tabla-nudos>
              <thead>
                <tr>
                  <th>Pilar</th>
                  <th>Planta</th>
                  <th>Vigas</th>
                  <th>Barras</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((x) => (
                  <tr key={x.clave} className="clic" data-on={x.clave === clave} {...filaElegible(() => elegir(x), x.clave === clave)} onDoubleClick={() => ver3D(x)} title="Doble clic: verlo en 3D">
                    <td className="txt">{x.pilar}</td>
                    <td className="txt">{x.planta}</td>
                    <td className="txt">{x.vigas.join(", ")}</td>
                    <td className="txt">{x.resumen || "en su sitio"}</td>
                    <td>
                      <span className={`pill ${estadoVisto(x).tono}`}>{estadoVisto(x).texto}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TablaEnColumnas>
        ) : (
          <Vacio titulo="Nada que resolver" />
        )}
      </Seccion>
      <div className="nudo-detalle">
        {n ? (
          <Seccion titulo={`${n.pilar} en ${n.planta}`} valor={<button type="button" className="btn" onClick={() => ver3D(n)} data-nudo-3d>Ver en 3D</button>}>
            <div className="nudo-dibujo">
              <Croquis n={n} />
              <div>
                {n.notas.length ? (
                  <ul className="nudo-notas" data-notas-nudo>
                    {n.notas.map((x) => (
                      <li key={x.texto} data-mal={x.mal || undefined}>{x.texto}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="nota">Las barras van donde las pone el despiece.</p>
                )}
                {n.resuelto === "cambiado" && <p className="msj warn">Estaba dado por resuelto, pero sus barras han cambiado desde entonces.</p>}
                {n.estado !== "cabe" && resolver && (
                  <p className="nota nudo-resuelto">
                    {n.resuelto === "si" ? "Dado por resuelto: no avisa mientras no cambien sus barras." : null}
                    <button type="button" className="btn" data-resolver-nudo onClick={() => resolver(n, n.resuelto !== "si")} title={n.resuelto === "si" ? "El nudo vuelve a los avisos" : "Lo arregla usted a su manera: deja de avisar mientras no cambien sus barras. La comprobación de la viga no cambia"}>
                      {n.resuelto === "si" ? "Volver a avisar" : "Ya resuelto"}
                    </button>
                  </p>
                )}
                {n.estado !== "cabe" && n.resuelto !== "si" && (
                  <div className="nota nudo-remedio" data-remedios>
                    Es un aviso: no impide nada. Se puede arreglar con:
                    <ul>
                      {(n.estado === "no-cabe" ? REMEDIOS_NO_CABEN : REMEDIOS_VIGA).map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          </Seccion>
        ) : (
          <Vacio titulo="Ningún nudo elegido">Se elige en la tabla, o su pilar en la planta.</Vacio>
        )}
        <p className="nota" data-nudos-alcance>Sin mirar: los cercos dentro del nudo, las vigas sobre muros o sobre otras vigas, y las losas.</p>
      </div>
    </div>
  );
}
