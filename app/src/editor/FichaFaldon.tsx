/**
 * Un faldón de cubierta en Propiedades (fase VC, `docs/fem3d/viento-cubiertas.md` §4): su planta con las barras que
 * hay en su plano. Un clic en una la pone o la quita de las que reciben el tablero. Debajo, lo que sale de él: la
 * pendiente, los m² y cuánto recoge cada pieza.
 */
import { useMemo } from "react";
import { fichaFaldon, type PiezaFicha } from "../../../src/editor/faldones.ts";
import { DEF_TABLAS, type Contexto } from "../../../src/editor/tablas.ts";
import type { Faldon, Vec2 } from "../../../src/compilador/fisico.ts";
import { nieveObra } from "../../../src/compilador/nieve.ts";
import { coeficienteForma } from "../../../src/normas/cteNieve.ts";
import { BloqueCalculado, type FilaCalculada } from "../componentes/ficha.tsx";
import { fmt, plural } from "../fmt.ts";
import { useLetra } from "./CroquisForjado.tsx";

const W = 262;
const M = 16;
const ALTO_MAX = 210;

interface Props {
  id: string;
  fila: Readonly<Record<string, string>>;
  ctx: Contexto;
  escribir: (clave: string, valor: string) => void;
}

export function FaldonPanel({ id, fila, ctx, escribir }: Props) {
  // Lo escrito, si se lee; si no, el del modelo
  const f = useMemo(() => {
    const r = DEF_TABLAS.faldones.objeto(fila, ctx);
    return (r.ok ? (r.objeto as unknown as Faldon) : ctx.modelo.faldones?.find((x) => x.id === id)) ?? null;
  }, [fila, ctx, id]);
  const d = useMemo(() => (f ? fichaFaldon(ctx.modelo, f) : null), [f, ctx.modelo]);
  const nieve = useMemo(() => nieveObra(ctx.modelo).nieve, [ctx.modelo]);
  if (!f || !d) return null;
  const alternar = (p: PiezaFicha) => escribir("apoya", (p.apoya ? f.apoya.filter((x) => x !== p.id) : [...f.apoya, p.id]).join(", "));
  const g = d.geometria;
  const unicas = [...new Map(d.piezas.filter((p) => p.apoya && p.ancho !== undefined).map((p) => [p.id, p])).values()];
  const anchos = unicas.map((p) => p.ancho!);
  const filas: FilaCalculada[] = [];
  if (g) {
    filas.push({ simbolo: "α", que: "pendiente", valor: `${fmt(g.pendiente, 1)}° (${fmt(100 * Math.tan((g.pendiente * Math.PI) / 180), 0)} %)` });
    filas.push({ simbolo: "A", que: "superficie real", valor: `${fmt(g.areaReal, 1)} m²`, pista: `En planta, ${fmt(g.area, 1)} m². La teja y el tablero van por la superficie real; la nieve y el uso, en planta.` });
    if (anchos.length) {
      const [a, b] = [Math.min(...anchos), Math.max(...anchos)];
      filas.push({ simbolo: "s", que: "tablero por pieza", valor: b - a < 0.005 ? `${fmt(a, 2)} m` : `${fmt(a, 2)}–${fmt(b, 2)} m`, pista: "El ancho de tablero que recoge cada pieza, de media: 1 kN/m² son esos kN/m en ella." });
    }
    if (nieve?.skEfectiva != null) {
      const mu = coeficienteForma(g.pendiente);
      filas.push({ simbolo: "qn", que: `nieve, μ = ${fmt(mu, 2)}`, valor: `${fmt(mu * nieve.skEfectiva, 2)} kN/m²`, pista: "En planta (DB SE-AE 3.5.3). Con un antepecho o un paranieves que la retenga, μ = 1; las acumulaciones de una limahoya van aparte." });
    }
  }
  return (
    <>
      <Planta d={d} baja={g ? [-g.plano[0], -g.plano[1]] : null} alternar={alternar} />
      {d.problema && <p className="msj fail">{d.problema.charAt(0).toUpperCase() + d.problema.slice(1)}</p>}
      {d.avisos.map((a) => (
        <p key={a} className="msj warn">
          {a.charAt(0).toUpperCase() + a.slice(1)}
        </p>
      ))}
      {filas.length > 0 && <BloqueCalculado filas={filas} />}
      {unicas.length > 0 && (
        <details>
          <summary>Lo que recoge cada pieza</summary>
          <table className="tb">
            <thead>
              <tr>
                <th style={{ textAlign: "left" }}>Pieza</th>
                <th>Tablero m</th>
                <th>m² reales</th>
              </tr>
            </thead>
            <tbody>
              {unicas.map((p) => (
                <tr key={p.id}>
                  <td style={{ textAlign: "left" }}>{p.id}</td>
                  <td>{fmt(p.ancho!, 2)}</td>
                  <td>{fmt(d.piezas.filter((x) => x.id === p.id).at(0)!.Q!, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </>
  );
}

function Planta({ d, baja, alternar }: { d: ReturnType<typeof fichaFaldon>; baja: Vec2 | null; alternar: (p: PiezaFicha) => void }) {
  const [svg, letra] = useLetra(W);
  const ps = d.contorno;
  if (ps.length < 3) return null;
  const [x0, y0, x1, y1] = [Math.min(...ps.map((p) => p[0])), Math.min(...ps.map((p) => p[1])), Math.max(...ps.map((p) => p[0])), Math.max(...ps.map((p) => p[1]))];
  const k = Math.min((W - 2 * M) / Math.max(x1 - x0, 1e-9), (ALTO_MAX - 2 * M) / Math.max(y1 - y0, 1e-9));
  const H = Math.max(80, (y1 - y0) * k + 2 * M);
  const [ox, oy] = [(W - (x1 - x0) * k) / 2, (H - (y1 - y0) * k) / 2];
  const P = (q: Vec2): [number, number] => [ox + (q[0] - x0) * k, H - oy - (q[1] - y0) * k];
  const t = (q: Vec2) => P(q).map((v) => v.toFixed(1)).join(" ");
  const anillo = (p: readonly Vec2[]) => `M${p.map(t).join("L")}Z`;
  const n = d.piezas.filter((p) => p.apoya).length;
  // La flecha hacia donde baja, en el centro
  const l = baja ? Math.hypot(baja[0], baja[1]) : 0;
  const flecha = () => {
    const [ux, uy] = [baja![0] / l, -baja![1] / l];
    const [cx, cy] = [W / 2 - 16 * ux, H / 2 - 16 * uy];
    const [fx, fy] = [cx + 32 * ux, cy + 32 * uy];
    const ala = (s: number) => `M${fx.toFixed(1)} ${fy.toFixed(1)}l${(-7 * (ux * 0.92 - s * uy * 0.39)).toFixed(1)} ${(-7 * (uy * 0.92 + s * ux * 0.39)).toFixed(1)}`;
    return (
      <g className="cq-flecha cq-sin-eventos">
        <line x1={cx} y1={cy} x2={fx} y2={fy} />
        <path d={ala(1) + ala(-1)} />
      </g>
    );
  };
  return (
    <figure className="croquis">
      <svg ref={svg} style={letra} viewBox={`0 0 ${W} ${H.toFixed(1)}`} width={W} height={H} role="group" aria-label={`Planta del faldón: apoya en ${plural(n, "pieza", "piezas")}`}>
        <path d={[d.contorno, ...d.huecos].map(anillo).join("")} fillRule="evenodd" className="cq-losa" />
        <path d={[d.contorno, ...d.huecos].map(anillo).join("")} className="cq-borde" />
        {[...d.piezas].sort((a, b) => Number(a.apoya) - Number(b.apoya)).map((p, i) => {
          const linea = `M${t(p.a)}L${t(p.b)}`;
          return (
            <g key={`${p.id}-${i}`} className="cq-pieza" data-apoya={p.apoya || undefined} role="button" tabIndex={0} aria-pressed={p.apoya} aria-label={`${p.id}, ${p.apoya ? "recibe el tablero" : "no recibe el tablero"}`} onClick={() => alternar(p)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), alternar(p))}>
              <title>{p.apoya ? `${p.id}: recibe el tablero${p.ancho !== undefined ? `, ${fmt(p.ancho, 2)} m` : ""}. Un clic la quita` : `${p.id}: un clic para que reciba el tablero`}</title>
              <path className="cq-pieza-eje" d={linea} />
              <path className="cq-tramo-clic" d={linea} />
            </g>
          );
        })}
        {baja && l > 1e-9 && flecha()}
      </svg>
      <figcaption>En azul, las piezas que reciben el tablero. Un clic en una la pone o la quita.</figcaption>
    </figure>
  );
}
