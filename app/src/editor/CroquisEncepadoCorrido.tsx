/**
 * Fase EP4 (`docs/fem3d/encepados.md` §9): el encepado corrido de un muro, a escala: en planta, el muro con
 * sus puertas y cada micropilote con lo que carga; y la sección a través, con el canto y las armaduras.
 *
 * El contorno y dónde va cada micropilote son los de la comprobación; la sección sigue a lo que se escribe.
 */
import { disposicionCorrido, seccionCorrido, type EncepadoCorrido } from "../../../src/comprobaciones/armadoEncepadoCorrido.ts";
import type { GeometriaParte } from "../../../src/visor/comprobaciones.ts";
import { fmt } from "../fmt.ts";
import { Entrada, en, ru } from "./CroquisArmado.tsx";
import { useLetra } from "./CroquisForjado.tsx";

const pos = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x > 0;
type Geometria = Extract<GeometriaParte, { tipo: "encepadoCorrido" }>;

export function CroquisEncepadoCorrido({ g, armado, recubrimiento, activo, soloPlanta = false }: { /** En Propiedades, a su ancho: la planta sola. */ soloPlanta?: boolean; g: Geometria; armado: Partial<EncepadoCorrido> | undefined; recubrimiento: number; activo: string | null }) {
  const [W, H] = [540, 262];
  const wv = soloPlanta ? 290 : W;
  const [svg, letra] = useLetra(wv);
  const e = (armado ?? {}) as EncepadoCorrido;
  if (!g.anillos.length || !disposicionCorrido(e)) return <div className="croquis croquis-vacio">Sin medidas: escriba cómo van los micropilotes y a qué distancia, o «Proponer».</div>;
  // ─── La planta ────────────────────────────────────────────────────────────────────────────────
  const todos = g.anillos.flat();
  const [xs, ys] = [todos.map((q) => q[0]), todos.map((q) => q[1])];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const wp = soloPlanta ? wv : 310;
  const alto = soloPlanta ? Math.max(70, Math.min(190, ((y1 - y0) * (wp - 24)) / Math.max(0.1, x1 - x0) + 44)) : H;
  const k = Math.min((wp - 24) / (x1 - x0), (alto - 44) / (y1 - y0));
  const [ox, oy] = [12 + (wp - 24 - (x1 - x0) * k) / 2, 26 + (alto - 44 - (y1 - y0) * k) / 2];
  const X = (x: number) => ox + (x - x0) * k;
  const Y = (y: number) => oy + (y1 - y) * k;
  const camino = (l: readonly (readonly number[])[]) => `M${l.map((q) => `${X(q[0]!).toFixed(1)} ${Y(q[1]!).toFixed(1)}`).join("L")}Z`;
  const rp = Math.max(2.5, (g.perforacion / 2000) * k);
  const ms = g.micropilotes ?? [];
  const cargados = ms.some((m) => m.maxima || m.minima);
  const mayor = cargados ? ms.reduce((a, m, i) => (m.maxima > ms[a]!.maxima ? i : a), 0) : -1;
  // Los números, si caben entre ellos; si no, sólo el mayor
  let cerca = Infinity;
  ms.forEach((m, i) => ms.slice(i + 1).forEach((n) => (cerca = Math.min(cerca, Math.hypot(m.punto[0] - n.punto[0], m.punto[1] - n.punto[1]) * k))));
  const conNumeros = cerca >= 30;
  // El muro, en trozos entre sus puertas
  const trozosMuro: [number, number][][] = [];
  let s0 = 0;
  for (let i = 0; i + 1 < g.puntos.length; i++) {
    const [A, B] = [g.puntos[i]!, g.puntos[i + 1]!];
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (!(L > 0)) continue;
    const u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L] as const;
    const t = g.espesor / 2;
    // En los quiebros, hasta la cara de fuera del otro tramo: las esquinas quedan llenas
    const cerrado = Math.hypot(g.puntos[0]![0] - g.puntos.at(-1)![0], g.puntos[0]![1] - g.puntos.at(-1)![1]) < 1e-6;
    const [antes, despues] = [i > 0 || cerrado ? t : 0, i + 2 < g.puntos.length || cerrado ? t : 0];
    let desde = -antes;
    const tramos: [number, number][] = [];
    for (const [a, b] of g.puertas.map(([a, b]) => [Math.max(0, a - s0), Math.min(L, b - s0)] as const).filter(([a, b]) => b > a).sort((p, q) => p[0] - q[0])) {
      if (a > desde) tramos.push([desde, a]);
      desde = Math.max(desde, b);
    }
    if (desde < L) tramos.push([desde, L + despues]);
    for (const [a, b] of tramos) trozosMuro.push(([[a, -t], [b, -t], [b, t], [a, t]] as const).map(([p, y]): [number, number] => [A[0] + p * u[0] + y * u[1], A[1] + p * u[1] - y * u[0]]));
    s0 += L;
  }

  // ─── La sección ───────────────────────────────────────────────────────────────────────────────
  const sec = seccionCorrido(g.espesor, e, g.perforacion, g.micropilote?.placa);
  const h = e.h;
  const [sx0, sw] = [wp + 18, W - wp - 36];
  const ks = h ? Math.min((sw - 34) / sec.b, (H - 100) / h) : 0;
  const [sx, sy] = [sx0 + (sw - 30 - sec.b * ks) / 2, 52];
  const SX = (y: number) => sx + (y - sec.y0) * ks;
  const SY = (z: number) => sy + ((h ?? 0) - z) * ks;
  const rec = recubrimiento / 1000 + (e.cercos?.diametro ?? 0) / 1000;
  const abajo = Math.min(H - 26, SY(0) + 38);
  const barras = (x: { diametro: number; n: number } | undefined, z: number) => {
    if (!x || !pos(x.n) || !pos(x.diametro) || !h) return [];
    const r = x.diametro / 2000;
    return Array.from({ length: Math.min(60, x.n) }, (_, i) => ({ y: sec.y0 + rec + r + (x.n > 1 ? (i * (sec.b - 2 * rec - 2 * r)) / (x.n - 1) : 0), z: z > 0 ? h - rec - r : rec + r, r: Math.max(1.6, r * ks) }));
  };
  const [inf, sup] = [barras(e.inferior, 0), barras(e.superior, 1)];
  const caras: number[] = [];
  if (h && pos(e.caras?.separacion)) for (let z = rec + e.caras!.separacion / 1000; z < h - rec - 0.03 && caras.length < 30; z += e.caras!.separacion / 1000) caras.push(z);
  const ramas = e.cercos?.ramas ?? 2;
  const linea = (a: readonly [number, number], b: readonly [number, number]) => <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />;
  const tr = e.transversal;
  const [tz, tzs] = [rec + 0.02, (h ?? 0) - rec - 0.02];
  const conSeccion = !soloPlanta && h !== undefined && h > 0;
  const recto = g.puntos.length === 2 || x1 - x0 > 4 * (y1 - y0);
  return (
    <figure className="croquis" data-croquis-armado="encepadoCorrido">
      <svg ref={svg} style={letra} viewBox={`0 0 ${wv} ${soloPlanta ? alto : H}`} width={wv} height={soloPlanta ? alto : H} role="img" aria-label="Planta y sección del encepado corrido con sus micropilotes y sus armaduras">
        <text x={12} y={12} className="ca-titulo">
          Planta
        </text>
        <path d={g.anillos.map(camino).join("")} fillRule="evenodd" className="cq-hormigon" {...ru(activo, ["filas", "separacion", "entreFilas"])} />
        <path d={trozosMuro.map(camino).join("")} className="cq-hormigon ca-pilar" style={{ stroke: "none" }} />
        {ms.map((m, i) => (
          <g key={i} data-micropilote={i}>
            <circle cx={X(m.punto[0])} cy={Y(m.punto[1])} r={rp} className="cq-micropilote" {...ru(activo, ["separacion"])} />
            {cargados && (conNumeros || i === mayor) && (
              <text x={X(m.punto[0])} y={Y(m.punto[1]) + (recto && m.punto[1] < (y0 + y1) / 2 - 1e-6 ? rp + 11 : -rp - 4)} textAnchor="middle" className="ca-dato-micropilote">
                {fmt(m.maxima, 0)}
              </text>
            )}
          </g>
        ))}
        {conSeccion && (
          <g>
            <text x={sx0} y={12} className="ca-titulo">
              Sección
            </text>
            {sec.filas.map((y, i) => {
              const r = Math.max(2.5, (g.perforacion / 2000) * ks);
              // Al tresbolillo, el de la otra fila va detrás
              return (
                <g key={y} opacity={e.filas === "tresbolillo" && i ? 0.45 : 1}>
                  <rect x={SX(y) - r} y={SY(0) - 5} width={2 * r} height={abajo - SY(0) + 5} className="cq-micropilote" />
                  <path d={`M${SX(y) - r - 4} ${abajo + 3}l${r + 4} -6l0 6l${r + 4} -6`} className="cq-corte" />
                </g>
              );
            })}
            <rect x={SX(-g.espesor / 2)} y={sy - 26} width={g.espesor * ks} height={26} className="cq-hormigon ca-pilar" />
            <rect x={SX(sec.y0)} y={SY(h)} width={sec.b * ks} height={h * ks} className="cq-hormigon" {...ru(activo, ["h"])} />
            {e.cercos && (
              <g className="ca-cerco" {...ru(activo, ["cercos"])}>
                <rect x={SX(sec.y0 + rec)} y={SY(h - rec)} width={(sec.b - 2 * rec) * ks} height={(h - 2 * rec) * ks} rx={2} fill="none" />
                {Array.from({ length: Math.max(0, ramas - 2) }, (_, i) => {
                  const y = sec.y0 + rec + ((i + 1) * (sec.b - 2 * rec)) / (ramas - 1);
                  return <line key={i} x1={SX(y)} x2={SX(y)} y1={SY(rec)} y2={SY(h - rec)} />;
                })}
              </g>
            )}
            {tr && pos(tr.n) && pos(tr.diametro) && (
              <g {...ru(activo, ["transversal"])}>
                <path d={`M${SX(sec.y0 + rec)} ${SY(Math.min(tzs, tz + 0.3 * h))}V${SY(tz)}H${SX(sec.y1 - rec)}V${SY(Math.min(tzs, tz + 0.3 * h))}`} className="ca-linea" data-grupo="inferior" />
                {pos(tr.superior) && <path d={`M${SX(sec.y0 + rec)} ${SY(Math.max(tz, tzs - 0.3 * h))}V${SY(tzs)}H${SX(sec.y1 - rec)}V${SY(Math.max(tz, tzs - 0.3 * h))}`} className="ca-linea" data-grupo="superior" />}
              </g>
            )}
            {caras.flatMap((z) => [sec.y0 + rec, sec.y1 - rec].map((y) => <circle key={`${z}/${y}`} cx={SX(y)} cy={SY(z)} r={1.6} className="ca-barra" data-grupo="piel" {...ru(activo, ["caras"])} />))}
            {inf.map((b, i) => (
              <circle key={i} cx={SX(b.y)} cy={SY(b.z)} r={b.r} className="ca-barra" data-grupo="inferior" {...ru(activo, ["inferior"])} />
            ))}
            {sup.map((b, i) => (
              <circle key={i} cx={SX(b.y)} cy={SY(b.z)} r={b.r} className="ca-barra" data-grupo="superior" {...ru(activo, ["superior"])} />
            ))}
            <g className="cq-cota" {...ru(activo, ["h"])}>
              {linea([SX(sec.y1) + 12, SY(0)], [SX(sec.y1) + 12, SY(h)])}
              {linea([SX(sec.y1) + 8, SY(0)], [SX(sec.y1) + 16, SY(0)])}
              {linea([SX(sec.y1) + 8, SY(h)], [SX(sec.y1) + 16, SY(h)])}
              <text x={SX(sec.y1) + 26} y={SY(h / 2)} textAnchor="middle" transform={`rotate(-90 ${SX(sec.y1) + 26} ${SY(h / 2)})`}>
                {fmt(h, 2)} m
              </text>
            </g>
            <text x={SX((sec.y0 + sec.y1) / 2)} y={H - 6} textAnchor="middle" {...ru(activo, ["entreFilas"])}>
              ancho {fmt(sec.b, 2)} m{e.filas !== 1 && pos(e.entreFilas) ? ` · filas a ${fmt(e.entreFilas, 2)}` : ""}
            </text>
          </g>
        )}
      </svg>
      {!soloPlanta && (
        <figcaption>
          {pos(e.inferior?.n) && (
            <Entrada grupo="inferior" {...en(activo, ["inferior"])}>
              Abajo: {e.inferior!.n}Ø{e.inferior!.diametro}
            </Entrada>
          )}
          {pos(e.superior?.n) && (
            <Entrada grupo="superior" {...en(activo, ["superior"])}>
              Arriba: {e.superior!.n}Ø{e.superior!.diametro}
            </Entrada>
          )}
          {tr && pos(tr.n) && (
            <Entrada grupo="inferior" {...en(activo, ["transversal"])}>
              A través: {tr.n}Ø{tr.diametro}
              {pos(tr.superior) ? ` y ${tr.superior} arriba` : ""} sobre cada uno
            </Entrada>
          )}
          {pos(e.cercos?.separacion) && (
            <Entrada grupo="cercos" {...en(activo, ["cercos"])}>
              Cercos Ø{e.cercos!.diametro}/{e.cercos!.separacion}
              {ramas > 2 ? `, ${ramas} ramas` : ""}
            </Entrada>
          )}
          {pos(e.caras?.separacion) && (
            <Entrada grupo="piel" {...en(activo, ["caras"])}>
              Caras Ø{e.caras!.diametro}/{e.caras!.separacion}
            </Entrada>
          )}
          {cargados && (
            <span className="ca-dato">
              {conNumeros ? "En cada micropilote, su mayor compresión" : `El más cargado, de ${ms.length}`}, kN{g.resiste ? ` (resiste ${fmt(g.resiste.compresion, 0)})` : ""}.
            </span>
          )}
        </figcaption>
      )}
    </figure>
  );
}
