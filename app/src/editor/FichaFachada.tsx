/**
 * Una fachada en Propiedades (fase VC, `docs/fem3d/viento-cubiertas.md` §8): su alzado con las piezas de su plano. Un
 * clic en una la pone o la quita de las que la sujetan. Encima, cómo pasa el viento: de abajo arriba o de pilar a pilar.
 */
import { useMemo } from "react";
import type { Fachada, Vec2 } from "../../../src/compilador/fisico.ts";
import { piezasFachada } from "../../../src/compilador/fachadas.ts";
import { fichaFachada, type PiezaFachada } from "../../../src/editor/fachadas.ts";
import { DEF_TABLAS, type Contexto } from "../../../src/editor/tablas.ts";
import { BloqueCalculado, type FilaCalculada } from "../componentes/ficha.tsx";
import { Grupo } from "../componentes/Grupo.tsx";
import { fmt } from "../fmt.ts";
import { useLetra } from "./CroquisForjado.tsx";

const W = 262;
const M = 16;
const ALTO_MAX = 190;

interface Props {
  id: string;
  fila: Readonly<Record<string, string>>;
  ctx: Contexto;
  escribir: (clave: string, valor: string) => void;
  escribirVarios: (cambios: Readonly<Record<string, string>>) => void;
}

export function FachadaPanel({ id, fila, ctx, escribir, escribirVarios }: Props) {
  // Lo escrito, si se lee; si no, la del modelo
  const f = useMemo(() => {
    const r = DEF_TABLAS.fachadas.objeto(fila, ctx);
    return (r.ok ? (r.objeto as unknown as Fachada) : ctx.modelo.fachadas?.find((x) => x.id === id)) ?? null;
  }, [fila, ctx, id]);
  const d = useMemo(() => (f ? fichaFachada(ctx.modelo, f) : null), [f, ctx.modelo]);
  if (!f || !d) return null;
  const horizontal = f.trabaja === "horizontal";
  const alternar = (p: PiezaFachada) => escribir("apoya", (p.apoya ? f.apoya.filter((x) => x !== p.id) : [...f.apoya, p.id]).join(", "));
  const poner = (trabaja: "vertical" | "horizontal") => {
    if ((trabaja === "horizontal") === horizontal) return;
    const suyas = piezasFachada(ctx.modelo, { ...f, trabaja });
    escribirVarios({ trabaja: trabaja === "vertical" ? "" : trabaja, apoya: suyas.join(", ") });
  };
  const g = d.geometria;
  const recogen = [...new Map(d.piezas.filter((p) => p.Q !== undefined).map((p) => [p.id, p])).values()];
  const filas: FilaCalculada[] = [];
  if (g) {
    filas.push({ simbolo: "L", que: "largo", valor: `${fmt(g.L, 2)} m` });
    filas.push({ simbolo: "A", que: "superficie", valor: `${fmt(g.pared.area, 1)} m²`, pista: "Hasta el faldón que tiene encima y desde su pie o la rasante." });
    if (d.pie > 0) filas.push({ simbolo: "pie", que: g.pie.a === "suelo" ? "baja al suelo" : "va al forjado del pie", valor: `${fmt(d.pie, 1)} m²`, pista: "La parte de la fachada que se sujeta en su pie: no carga las piezas de arriba." });
  }
  return (
    <>
      <p className="nota">Sólo para el viento: las piezas a las que empuja el que da en esta pared. No pesa ni se comprueba.</p>
      <div className="viento-cara">
        <Grupo rol="radiogroup" etiqueta="Cómo pasa el viento" className="seg">
          <button type="button" role="radio" aria-checked={!horizontal} data-on={!horizontal} title="La pared va del pie a la viga o al durmiente de arriba: lo habitual en una pared que apoya en la solera" onClick={() => poner("vertical")}>
            De abajo arriba
          </button>
          <button type="button" role="radio" aria-checked={horizontal} data-on={horizontal} title="La pared va de pilar a pilar: un panel o unas correas de fachada en horizontal" onClick={() => poner("horizontal")}>
            De pilar a pilar
          </button>
        </Grupo>
      </div>
      <Alzado d={d} alternar={alternar} />
      {d.problema && <p className="msj fail">{d.problema.charAt(0).toUpperCase() + d.problema.slice(1)}</p>}
      {filas.length > 0 && <BloqueCalculado filas={filas} />}
      {recogen.length > 0 && (
        <details>
          <summary>Lo que recoge cada pieza</summary>
          <table className="tb">
            <thead>
              <tr>
                <th style={{ textAlign: "left" }}>Pieza</th>
                <th>m² de fachada</th>
              </tr>
            </thead>
            <tbody>
              {recogen.map((p) => (
                <tr key={p.id}>
                  <td style={{ textAlign: "left" }}>{p.id}</td>
                  <td>{fmt(p.Q!, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </>
  );
}

function Alzado({ d, alternar }: { d: ReturnType<typeof fichaFachada>; alternar: (p: PiezaFachada) => void }) {
  const [svg, letra] = useLetra(W);
  const c = d.geometria?.pared.faldon.contorno;
  if (!c) return null;
  const [x0, x1] = [Math.min(...c.map((p) => p[0])), Math.max(...c.map((p) => p[0]))];
  const [z0, z1] = [Math.min(...c.map((p) => p[1])), Math.max(...c.map((p) => p[1]))];
  const k = Math.min((W - 2 * M) / (x1 - x0), (ALTO_MAX - 2 * M) / (z1 - z0));
  const H = Math.max(64, (z1 - z0) * k + 2 * M);
  const [ox, oy] = [(W - (x1 - x0) * k) / 2, (H - (z1 - z0) * k) / 2];
  // Lo que se sale de la pared (un pilar que sigue, un par con su alero), hasta el marco
  const lim = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
  const t = (q: Vec2) => `${lim(ox + (q[0] - x0) * k, 2, W - 2).toFixed(1)} ${lim(H - oy - (q[1] - z0) * k, 2, H - 2).toFixed(1)}`;
  return (
    <figure className="croquis">
      <svg ref={svg} style={letra} viewBox={`0 0 ${W} ${H.toFixed(1)}`} width={W} height={H} role="group" aria-label="Alzado de la fachada, con las piezas que la sujetan">
        <path d={`M${c.map(t).join("L")}Z`} className="cq-losa" />
        <path d={`M${c.map(t).join("L")}Z`} className="cq-borde" />
        {d.geometria!.pie.a && d.pie > 0 && <path className="cq-pie-fachada" d={`M${t([x0, z0])}L${t([x1, z0])}`} />}
        {[...d.piezas].sort((a, b) => Number(a.apoya) - Number(b.apoya)).map((p, i) => {
          const linea = `M${t(p.a)}L${t(p.b)}`;
          return (
            <g key={`${p.id}-${i}`} className="cq-pieza" data-apoya={p.apoya || undefined} role="button" tabIndex={0} aria-pressed={p.apoya} aria-label={`${p.id}, ${p.apoya ? "la sujeta" : "no la sujeta"}`} onClick={() => alternar(p)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), alternar(p))}>
              <title>{p.apoya ? `${p.id}: sujeta la fachada${p.Q !== undefined ? `, ${fmt(p.Q, 1)} m²` : ""}. Un clic la quita` : `${p.id}: un clic para que la sujete`}</title>
              <path className="cq-pieza-eje" d={linea} />
              <path className="cq-tramo-clic" d={linea} />
            </g>
          );
        })}
      </svg>
      <figcaption>Vista desde fuera. En azul, las piezas que la sujetan. Un clic en una la pone o la quita.</figcaption>
    </figure>
  );
}
