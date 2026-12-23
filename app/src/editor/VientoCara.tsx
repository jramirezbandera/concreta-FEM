/**
 * El viento de una cara, faldón o fachada, en su ficha (fase VC, `docs/fem3d/viento-cubiertas.md` §8): un sentido cada
 * vez, con sus zonas dibujadas (letra y kN/m²), la cuenta que las da y el coeficiente a mano si se quiere otro. Lo que
 * llega a cada pieza se ve en Cargas, en el caso de viento.
 */
import { useState } from "react";
import type { Vec2 } from "../../../src/compilador/fisico.ts";
import { SENTIDOS, type CaraViento, type Sentido } from "../../../src/compilador/vientoCaras.ts";
import type { VientoCalculado } from "../../../src/compilador/viento.ts";
import { leerNumero } from "../../../src/editor/celdas.ts";
import { Grupo } from "../componentes/Grupo.tsx";
import { useVisor } from "../contexto.ts";
import { fmt } from "../fmt.ts";
import { usePedido } from "../sesion/usePedido.ts";
import { textoApp } from "../fmt.ts";
import { useLetra } from "./CroquisForjado.tsx";

const W = 262;
const M = 18;
const ALTO_MAX = 200;
const signo = (s: string) => s.replace("-", "−");

export function VientoCara({ id, fila, escribir }: { id: string; fila: Readonly<Record<string, string>>; escribir: (clave: string, valor: string) => void }) {
  const { proyecto } = useVisor();
  const [sentido, setSentido] = useState<Sentido>("+X");
  const [n, setN] = useState(0);
  const d = usePedido(proyecto.cliente, { tipo: "viento" }).datos;
  if (!d) return <p className="nota">…</p>;
  if (!d.definido) return <p className="nota">El modelo no tiene viento del programa. Se activa en Cargas, con «Viento».</p>;
  const caras = d.viento?.caras;
  const cara = caras?.caras.find((c) => c.id === id);
  const suyos = d.errores.filter((e) => e.ids?.includes(id));
  if (!cara || !caras)
    return (
      <>
        {(suyos.length ? suyos : d.errores).slice(0, 3).map((e) => (
          <p key={e.mensaje} className="msj fail">
            {textoApp(e.mensaje)}
          </p>
        ))}
        <CoeficienteAMano sentido={sentido} fila={fila} escribir={escribir} todos />
      </>
    );
  // Los casos que dan lo mismo en esta cara, juntos: en una fachada, todos los de un sentido
  const suyas: { v: (typeof caras.variantes)[number]; i: number; casos: string[]; clave: string }[] = [];
  caras.variantes.forEach((v, i) => {
    if (v.sentido !== sentido) return;
    const clave = JSON.stringify(cara.casos[i]!.zonas.map((z) => [z.zona, z.cpe10, z.cpe1]));
    const ya = suyas.find((x) => x.clave === clave);
    if (ya) ya.casos.push(...v.casos);
    else suyas.push({ v, i, clave, casos: [...v.casos] });
  });
  const elegida = suyas[Math.min(n, suyas.length - 1)]!;
  const caso = cara.casos[elegida.i]!;
  return (
    <>
      <div className="viento-cara">
        <Grupo rol="radiogroup" etiqueta="Sentido del viento" className="seg">
          {SENTIDOS.map((s) => (
            <button key={s.id} type="button" role="radio" aria-checked={s.id === sentido} data-on={s.id === sentido} title={`Viento que empuja hacia ${signo(s.id)}${fila[`cpe${s.id}`]?.trim() ? " (a mano)" : ""}`} onClick={() => (setSentido(s.id), setN(0))}>
              {signo(s.id)}
              {fila[`cpe${s.id}`]?.trim() ? "*" : ""}
            </button>
          ))}
        </Grupo>
        {suyas.length > 1 && (
          <Grupo rol="radiogroup" etiqueta="Caso" className="seg">
            {suyas.map(({ v, casos }, k) => (
              <button key={v.casos[0]} type="button" role="radio" aria-checked={k === suyas.indexOf(elegida)} data-on={k === suyas.indexOf(elegida)} title={casos.map(signo).join(", ")} onClick={() => setN(k)}>
                {k + 1}
              </button>
            ))}
          </Grupo>
        )}
      </div>
      <p className="nota viento-caso">
        {elegida.casos.length > 4 ? `${signo(elegida.casos[0]!)} a ${signo(elegida.casos.at(-1)!)}` : elegida.casos.map(signo).join(", ")}
        {suyas.length > 1 ? `: con ${caso.zonas.some((z) => z.cpe10 > 0) || !caso.zonas.some((z) => z.cpe10 < 0) ? "presión" : "succión"} en esta cara` : ""}
      </p>
      <Zonas cara={cara} zonas={caso.zonas} sentido={sentido} />
      <table className="tb viento-zonas">
        <thead>
          <tr>
            <th title="La letra de la zona en la figura del anejo D del DB SE-AE">Zona</th>
            <th title="Coeficiente de presión exterior de una pieza que recoge 10 m² o más">cpe 10</th>
            <th title="qe · cpe. Positiva, empuja contra la cara; negativa, tira de ella">kN/m²</th>
            <th title="El de una pieza que recoge 1 m² o menos. Entre los dos, cada pieza lleva el de su área">cpe 1</th>
            <th title="qe · cpe, con 1 m² o menos">kN/m²</th>
          </tr>
        </thead>
        <tbody>
          {caso.zonas.map((z) => (
            <tr key={z.zona}>
              <td style={{ textAlign: "left" }} title={`${fmt(z.area, 1)} m²`}>
                {z.zona}
              </td>
              <td>{fmt(z.cpe10, 2)}</td>
              <td>{fmt(z.cpe10 * cara.qe, 2)}</td>
              <td>{fmt(z.cpe1, 2)}</td>
              <td>{fmt(z.cpe1 * cara.qe, 2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="nota">
        qe = qb · ce = {fmt(d.viento!.qb, 2)} · {fmt(cara.ce, 2)} = {fmt(cara.qe, 2)} kN/m², a {fmt(cara.h, 2)} m de altura{caso.aMano ? "" : `. Tabla ${caso.tabla}`}. En total, {resultante(caso.F)}.
      </p>
      <CoeficienteAMano sentido={sentido} fila={fila} escribir={escribir} />
      <PorPieza cara={cara} />
    </>
  );
}

const resultante = (F: readonly number[]) => {
  const h = Math.hypot(F[0]!, F[1]!);
  const partes = [h > 0.005 && `${fmt(h, 1)} kN en horizontal`, Math.abs(F[2]!) > 0.005 && `${fmt(Math.abs(F[2]!), 1)} kN hacia ${F[2]! > 0 ? "arriba" : "abajo"}`].filter(Boolean);
  return partes.length ? partes.join(" y ") : "nada";
};

/** El coeficiente a mano del sentido que se mira (o de los cuatro, si no hay viento que enseñar). */
function CoeficienteAMano({ sentido, fila, escribir, todos }: { sentido: Sentido; fila: Readonly<Record<string, string>>; escribir: (clave: string, valor: string) => void; todos?: boolean }) {
  return (
    <div className="viento-mano" data-todos={todos || undefined}>
      {(todos ? SENTIDOS.map((s) => s.id) : [sentido]).map((s) => (
        <EntradaCpe key={s} sentido={s} valor={fila[`cpe${s}`] ?? ""} onCambio={(v) => escribir(`cpe${s}`, v)} />
      ))}
    </div>
  );
}

function EntradaCpe({ sentido, valor, onCambio }: { sentido: Sentido; valor: string; onCambio: (v: string) => void }) {
  const [t, setT] = useState<string | null>(null);
  const v = t ?? valor;
  const mal = v.trim() !== "" && (typeof leerNumero(v) === "string" || Math.abs(leerNumero(v) as number) > 5);
  const dejar = () => {
    if (t !== null && !mal && t.trim() !== valor.trim()) onCambio(t.trim());
    setT(null);
  };
  return (
    <label className="campo" title="El coeficiente de toda la cara con el viento en este sentido, en lugar del de la norma. Positivo empuja contra la cara; negativo tira de ella. Queda escrito en el informe">
      <span>Coeficiente a mano, {signo(sentido)}</span>
      <input className="sel" inputMode="decimal" value={v} placeholder="el de la norma" aria-invalid={mal || undefined} onChange={(e) => setT(e.target.value)} onBlur={dejar} onKeyDown={(e) => (e.key === "Enter" ? dejar() : e.key === "Escape" ? (e.stopPropagation(), setT(null)) : null)} />
    </label>
  );
}

function PorPieza({ cara }: { cara: CaraViento }) {
  const ps = Object.entries(cara.influencia);
  if (!ps.length) return null;
  return (
    <details>
      <summary>Área con que se toma el coeficiente</summary>
      <p className="nota">El ancho que recoge cada pieza por su menor vano (DB SE-AE, D.3-3): cuanto menor, más viento. Las cargas de cada una se ven en Cargas, en el caso de viento.</p>
      <table className="tb">
        <thead>
          <tr>
            <th style={{ textAlign: "left" }}>Pieza</th>
            <th>m²</th>
          </tr>
        </thead>
        <tbody>
          {ps.map(([p, a]) => (
            <tr key={p}>
              <td style={{ textAlign: "left" }}>{p}</td>
              <td>{fmt(a, 2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

/** Las zonas de la cara a escala: un faldón, en planta con la flecha del viento; una fachada, de frente. */
function Zonas({ cara, zonas, sentido }: { cara: CaraViento; zonas: CaraViento["casos"][number]["zonas"]; sentido: Sentido }) {
  const [svg, letra] = useLetra(W);
  const ps = zonas.flatMap((z) => z.contornos.flat());
  if (!ps.length) return null;
  const [x0, y0, x1, y1] = [Math.min(...ps.map((p) => p[0])), Math.min(...ps.map((p) => p[1])), Math.max(...ps.map((p) => p[0])), Math.max(...ps.map((p) => p[1]))];
  const k = Math.min((W - 2 * M) / Math.max(x1 - x0, 1e-9), (ALTO_MAX - 2 * M) / Math.max(y1 - y0, 1e-9));
  const H = Math.max(70, (y1 - y0) * k + 2 * M);
  const [ox, oy] = [(W - (x1 - x0) * k) / 2, (H - (y1 - y0) * k) / 2];
  const P = (q: Vec2): Vec2 => [ox + (q[0] - x0) * k, H - oy - (q[1] - y0) * k];
  const u: Vec2 = sentido[1] === "X" ? [sentido[0] === "+" ? 1 : -1, 0] : [0, sentido[0] === "+" ? -1 : 1];
  // La flecha, en el borde del dibujo por donde llega el viento
  const f0: Vec2 = [W / 2 - (u[0] * (x1 - x0) * k) / 2 - u[0] * 15, H / 2 - (u[1] * (y1 - y0) * k) / 2 - u[1] * 15];
  return (
    <figure className="croquis">
      <svg ref={svg} style={letra} viewBox={`0 0 ${W} ${H.toFixed(1)}`} width={W} height={H} role="img" aria-label={`Zonas del viento: ${zonas.map((z) => `${z.zona} ${fmt(z.cpe10 * cara.qe, 2)} kN/m²`).join(", ")}`}>
        {zonas.map((z) => z.contornos.map((c, i) => <path key={`${z.zona}${i}`} className={z.cpe10 >= 0 ? "cq-viento-p" : "cq-viento-s"} d={`M${c.map((q) => P(q).map((v) => v.toFixed(1)).join(" ")).join("L")}Z`} />))}
        {zonas.map((z) =>
          z.contornos.map((c, i) => {
            const [a, b] = [P([Math.min(...c.map((q) => q[0])), Math.min(...c.map((q) => q[1]))]), P([Math.max(...c.map((q) => q[0])), Math.max(...c.map((q) => q[1]))])];
            const [ancho, alto] = [b[0] - a[0], a[1] - b[1]];
            const texto = ancho > 62 && alto > 13 ? `${z.zona} ${fmt(z.cpe10 * cara.qe, 2)}` : ancho > 9 && alto > 9 ? z.zona : "";
            return texto ? (
              <text key={`${z.zona}${i}`} x={(a[0] + b[0]) / 2} y={(a[1] + b[1]) / 2 + 4} textAnchor="middle" className="cq-sin-eventos">
                {texto}
              </text>
            ) : null;
          }),
        )}
        {cara.tipo === "faldon" && (
          <g className="cq-flecha cq-sin-eventos">
            <path d={`M${f0[0]} ${f0[1]}l${u[0] * 13} ${u[1] * 13}m${-5 * u[0] + 4 * u[1]} ${-5 * u[1] + 4 * u[0]}l${5 * u[0] - 4 * u[1]} ${5 * u[1] - 4 * u[0]}l${-5 * u[0] - 4 * u[1]} ${-5 * u[1] - 4 * u[0]}`} />
          </g>
        )}
      </svg>
      <figcaption>{cara.tipo === "faldon" ? "En planta. " : "De frente. "}En rojo, presión; en azul, succión. En kN/m², con 10 m² o más.</figcaption>
    </figure>
  );
}

/** Las caras con su viento, para la ficha de las acciones. */
export function TablaCaras({ v }: { v: VientoCalculado }) {
  const c = v.caras;
  if (!c) return null;
  const rango = (x: CaraViento, s: Sentido) => {
    const qs = c.variantes.flatMap((va, i) => (va.sentido === s ? x.casos[i]!.zonas.map((z) => z.cpe10 * x.qe) : []));
    const [a, b] = [Math.min(...qs), Math.max(...qs)];
    const mano = c.variantes.some((va, i) => va.sentido === s && x.casos[i]!.aMano);
    return `${fmt(a, 2)}${b - a > 0.005 ? ` a ${fmt(b, 2)}` : ""}${mano ? "*" : ""}`;
  };
  return (
    <>
      <h4 className="acc-titulo">Faldones y fachadas, en kN/m²</h4>
      <table className="tb">
        <thead>
          <tr>
            <th style={{ textAlign: "left" }}>Cara</th>
            <th title="Altura de coronación sobre la rasante">h m</th>
            <th title="qb·ce a esa altura">qe</th>
            {SENTIDOS.map((s) => (
              <th key={s.id} title={`De la zona con menos a la zona con más, con el viento hacia ${signo(s.id)}`}>
                {signo(s.id)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {c.caras.map((x) => (
            <tr key={x.id}>
              <td style={{ textAlign: "left" }}>{x.id}</td>
              <td>{fmt(x.h, 2)}</td>
              <td>{fmt(x.qe, 2)}</td>
              {SENTIDOS.map((s) => (
                <td key={s.id}>{rango(x, s.id)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="nota acc-nota">
        {v.casos.length} casos{c.variantes.some((x) => x.nombre) ? ", con succión y con presión donde la norma da las dos" : ""}. Positivo empuja contra la cara y negativo tira de ella. Las zonas de cada una, en su ficha.{" "}
        {c.caras.some((x) => x.casos.some((k) => k.aMano)) ? "* Coeficiente a mano. " : ""}Edificio cerrado, sin presión interior.
      </p>
    </>
  );
}
