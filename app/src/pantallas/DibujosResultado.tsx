/**
 * Los dibujos y las cifras de los paneles de Resultados (interfaz v5, `docs/fem3d/interfaz-v5.md`): lo
 * elegido se ve antes de leerse. Sólo pintan lo que dan las consultas: ninguna cuenta de cálculo aquí.
 */
import type { ReactNode } from "react";
import type { DatosFranjaMuro } from "../../../src/visor/muros.ts";
import type { DatosViga, FilaPilar } from "../../../src/visor/datos.ts";
import { Mas } from "../componentes/Mas.tsx";
import { useLetra } from "../editor/CroquisForjado.tsx";
import { cota, fmt } from "../fmt.ts";
import "./resultado.css";

export interface Cifra {
  nombre: string;
  valor: string;
  unidad?: string;
  /** De dónde sale: la combinación, el sitio. */
  pie?: ReactNode;
  tono?: "max" | "min" | "warn" | "fail";
  /** Lo que da su clic (marcar el punto en el mapa). */
  alPulsar?: () => void;
  pista?: string;
  /** El atributo con el que lo leen las pruebas y los bancos, en el valor. */
  dato?: Record<`data-${string}`, string | number>;
}

/** Una fila de cifras grandes: el resultado antes que la explicación. */
export function Cifras({ cifras }: { cifras: readonly Cifra[] }) {
  return (
    <div className="rs-cifras">
      {cifras.map((c) => {
        const dentro = (
          <>
            <span>{c.nombre}</span>
            <b {...c.dato}>
              {c.valor}
              {c.unidad && <small> {c.unidad}</small>}
            </b>
            {c.pie && <small>{c.pie}</small>}
          </>
        );
        return c.alPulsar ? (
          <button key={c.nombre} type="button" className="rs-cifra" data-tono={c.tono} title={c.pista} onClick={c.alPulsar}>
            {dentro}
          </button>
        ) : (
          <div key={c.nombre} className="rs-cifra" data-tono={c.tono} title={c.pista}>
            {dentro}
          </div>
        );
      })}
    </div>
  );
}

/** Lo que explica un panel, plegado tras una línea. */
export function ComoSeLee({ children, etiqueta = "Cómo se lee" }: { children: ReactNode; etiqueta?: string }) {
  return (
    <div className="rs-lee">
      <Mas etiqueta={etiqueta}>{children}</Mas>
    </div>
  );
}

export interface FilaBarra {
  clave: string;
  nombre: ReactNode;
  /** Lo que llena la barra y dónde va la marca del límite, sobre el fondo de escala. */
  v: number;
  texto: ReactNode;
  tono?: "ok" | "warn" | "fail" | "neu";
  on?: boolean;
  /** Elige lo de la fila: el nombre es un botón. */
  alPulsar?: () => void;
  pista?: string;
}

/** Filas con su barra; con `limite`, una marca en cada una. El fondo de escala, el mayor de los dos o `tope`. */
export function Barras({ filas, limite, tope, etiqueta }: { filas: readonly FilaBarra[]; limite?: number; tope?: number; etiqueta: string }) {
  const max = tope ?? Math.max(1e-12, limite ?? 0, ...filas.map((f) => f.v)) * 1.05;
  const p = (v: number) => `${Math.min(100, Math.max(0, (100 * v) / max)).toFixed(1)}%`;
  return (
    <div className="rs-barras" role="group" aria-label={etiqueta}>
      {filas.map((f) => (
        <div key={f.clave} data-on={f.on || undefined}>
          <span>
            {f.alPulsar ? (
              <button type="button" className="rs-elige" aria-pressed={!!f.on} title={f.pista} onClick={f.alPulsar}>
                {f.nombre}
              </button>
            ) : (
              f.nombre
            )}
          </span>
          <span className="rs-barra" data-tono={f.tono} aria-hidden="true">
            <i style={{ width: p(f.v) }} />
            {limite !== undefined && <em style={{ left: p(limite) }} />}
          </span>
          <span className="v">{f.texto}</span>
        </div>
      ))}
    </div>
  );
}

/** Cuántas partes hay en cada estado: una barra partida y, debajo, su número. Sólo las que hay. */
export function BarraEstados({ partes }: { partes: readonly { nombre: string; n: number; tono: "ok" | "warn" | "fail" | "neu" }[] }) {
  const hay = partes.filter((p) => p.n > 0);
  if (!hay.length) return null;
  return (
    <div className="rs-estados">
      <div className="rs-estados-barra" aria-hidden="true">
        {hay.map((p) => (
          <i key={p.nombre} data-tono={p.tono} style={{ flexGrow: p.n }} />
        ))}
      </div>
      <dl>
        {hay.map((p) => (
          <div key={p.nombre} data-tono={p.tono}>
            <dt>{p.nombre}</dt>
            <dd>{p.n}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

const W = 330;

export function Dibujo({ alto, nombre, children, pie }: { alto: number; nombre: string; children: ReactNode; pie?: ReactNode }) {
  const [svg, letra] = useLetra(W);
  return (
    <figure className="croquis" data-dibujo-resultado="">
      <svg ref={svg} style={letra} viewBox={`0 0 ${W} ${alto}`} width={W} height={alto} role="img" aria-label={nombre}>
        {children}
      </svg>
      {pie && <figcaption>{pie}</figcaption>}
    </figure>
  );
}

export type P = readonly [number, number];
export const ruta = (ps: readonly P[]) => ps.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");

/** Los tramos seguidos de una envolvente (se corta donde hay una zona rígida). */
function trozos(d: Pick<DatosViga, "envolvente" | "flexibles">): DatosViga["envolvente"][] {
  const r: DatosViga["envolvente"][] = [];
  for (const p of d.envolvente) {
    const u = r[r.length - 1];
    const a = u?.[u.length - 1];
    // Un hueco entre dos puntos sin tramo flexible en medio es una zona rígida
    if (a && (Math.abs(p.s - a.s) < 1e-6 || d.flexibles.some(([x, y]) => (a.s + p.s) / 2 > x && (a.s + p.s) / 2 < y))) u!.push(p);
    else r.push([p]);
  }
  return r;
}

const uno = (v: number) => fmt(v, Math.abs(v) < 0.95 ? 2 : 1);

/**
 * Un pilar de abajo arriba con las envolventes de N, My y Mz a lo largo de su altura (las de Diagramas):
 * cada una en su columna, con su máximo y su mínimo debajo. `tramo`, el de la planta que se mira.
 */
export function AlzadoEnvolventes({ d, filas, tramo }: { d: Record<"N" | "My" | "Mz", DatosViga | null>; filas: readonly FilaPilar[]; tramo: string | null }) {
  const base = d.N ?? d.My ?? d.Mz;
  if (!base?.plantas?.length) return null;
  const n = Math.max(1, base.plantas.length - 1);
  const [mt, mb] = [22, 40];
  const alto = Math.min(420, Math.max(120, n * 62));
  const H = alto + mt + mb;
  const L = base.longitud;
  const Y = (s: number) => mt + (1 - s / L) * alto;
  const x0 = 62;
  const hueco = 10;
  const w = (W - x0 - 8 - 2 * hueco) / 3;
  const orden = [...base.plantas].sort((a, b) => a.s - b.s);
  const etiquetas: number[] = [];
  return (
    <Dibujo
      alto={H}
      nombre={`Envolventes de N, My y Mz a lo largo de ${base.id}`}
      pie={
        <>
          <b className="font-medium text-env-max">Máximo</b> y <b className="font-medium text-env-min">mínimo</b> de {base.combinaciones.nombres.length === 1 ? base.combinaciones.nombres[0] : `las ${base.combinaciones.nombres.length} combinaciones`}. N negativo comprime.
        </>
      }
    >
      {orden.map((p, i) => {
        const y = Y(p.s);
        const cabe = etiquetas.every((e) => Math.abs(e - y) > 12);
        if (cabe) etiquetas.push(y);
        const sig = orden[i + 1];
        return (
          <g key={p.planta}>
            <line x1={44} x2={W - 6} y1={y} y2={y} className="rs-planta" />
            {sig && <rect x={48} y={Y(sig.s)} width={8} height={Math.max(1, y - Y(sig.s))} className="rs-pieza" data-on={sig.planta === tramo || undefined} />}
            {cabe && (
              <text x={40} y={y + 4} textAnchor="end" className={p.planta === tramo ? "rs-fuerte" : "rs-suave"}>
                {p.planta.length > 6 ? `${p.planta.slice(0, 5)}…` : p.planta}
              </text>
            )}
          </g>
        );
      })}
      {(["N", "My", "Mz"] as const).map((k, i) => {
        const e = d[k];
        const xi = x0 + i * (w + hueco);
        const unidad = k === "N" ? "kN" : "kN·m";
        if (!e?.envolvente.length)
          return (
            <text key={k} x={xi} y={12} className="rs-suave">
              {k} …
            </text>
          );
        const max = Math.max(...e.envolvente.map((p) => p.max));
        const min = Math.min(...e.envolvente.map((p) => p.min));
        const [a, b] = [Math.min(0, min), Math.max(0, max)];
        const X = (v: number) => xi + ((v - a) / Math.max(1e-9, b - a)) * w;
        return (
          <g key={k}>
            <text x={xi} y={12}>
              <tspan className="rs-fuerte">{k}</tspan> <tspan className="rs-suave">{unidad}</tspan>
            </text>
            {trozos(e).map((t, j) => {
              const [M, m] = [t.map((p): P => [X(p.max), Y(p.s)]), t.map((p): P => [X(p.min), Y(p.s)])];
              const cierre = (ps: readonly P[]) => `${ruta(ps)}L${X(0).toFixed(1)} ${ps[ps.length - 1]![1].toFixed(1)}L${X(0).toFixed(1)} ${ps[0]![1].toFixed(1)}Z`;
              return (
                <g key={j}>
                  <path d={cierre(m)} className="rs-area-min" />
                  <path d={cierre(M)} className="rs-area-max" />
                  <path d={ruta(m)} className="rs-linea-min" />
                  <path d={ruta(M)} className="rs-linea-max" />
                </g>
              );
            })}
            <line x1={X(0)} x2={X(0)} y1={mt} y2={mt + alto} className="rs-cero" />
            <text x={xi} y={H - 22} className="rs-max">
              {uno(max)}
            </text>
            <text x={xi} y={H - 5} className="rs-min">
              {uno(min)}
            </text>
          </g>
        );
      })}
      <text x={4} y={H - 22} className="rs-suave">
        máx.
      </text>
      <text x={4} y={H - 5} className="rs-suave">
        mín.
      </text>
      {filas.length > 0 && <title>{filas.map((f) => `${f.planta}: ${f.tramo.seccion}`).join(" · ")}</title>}
    </Dibujo>
  );
}

/** Los extremos que se rotulan de cada esfuerzo en un vano (los de `fem consultar pieza`). */
const EXTREMOS_DE: Partial<Record<string, readonly string[]>> = { My: ["My+", "My-"], Vz: ["Vz"], T: ["T"] };
/** Los de una barra entre dos niveles, que no tiene vanos. */
const EXTREMOS_DE_BARRA: Partial<Record<string, readonly string[]>> = { N: ["N+", "N-"], My: ["My"], Mz: ["Mz"], Vy: ["Vy"], Vz: ["Vz"] };

/**
 * Una viga de lado con sus apoyos y la envolvente del esfuerzo que se mira (la del panel de Diagramas), y
 * en cada vano sus extremos rotulados; una barra entre dos niveles, de su inicio a su fin, con la planta de
 * cada uno. Los momentos positivos, hacia abajo.
 */
export function AlzadoViga({ v, unidad, abajo }: { v: DatosViga; unidad: string; abajo: boolean }) {
  const [ml, mr, mt, h] = [14, 14, 18, 92];
  const H = mt + h + 34;
  const L = Math.max(1e-9, v.longitud);
  const X = (s: number) => ml + (s / L) * (W - ml - mr);
  const max = Math.max(0, ...v.envolvente.map((p) => p.max));
  const min = Math.min(0, ...v.envolvente.map((p) => p.min));
  const k = h / Math.max(1e-9, max - min);
  // El cero, donde deja sitio a los dos lados
  const y0 = abajo ? mt - min * k : mt + max * k;
  const Y = (x: number) => (abajo ? y0 + x * k : y0 - x * k);
  const puestas: { x0: number; x1: number; y: number }[] = [];
  const tramos = v.tipo === "barra" && v.extremos ? [v.extremos] : v.vanos.map((va) => va.extremos);
  const de = v.tipo === "barra" ? EXTREMOS_DE_BARRA : EXTREMOS_DE;
  const sitios = v.tipo === "barra" ? (v.plantas ?? []).map((p) => ({ s: p.s, objeto: p.planta })) : v.apoyos;
  const rotulos = tramos
    .flatMap((ex, i) => (de[v.esfuerzo] ?? []).map((c) => ({ i, c, x: ex[c] })))
    .filter((r) => r.x && r.x.s !== undefined && Math.abs(r.x.v) > 0.02 * Math.max(max, -min))
    .sort((a, b) => Math.abs(b.x!.v) - Math.abs(a.x!.v))
    .flatMap((r) => {
      const t = uno(r.x!.v);
      const ancho = t.length * 6.8;
      const x = Math.min(W - 6 - ancho / 2, Math.max(6 + ancho / 2, X(r.x!.s!)));
      const haciaAbajo = r.x!.v > 0 === abajo;
      const y = Math.min(mt + h + 12, Math.max(10, Y(r.x!.v) + (haciaAbajo ? 12 : -4)));
      if (puestas.some((q) => x - ancho / 2 < q.x1 + 4 && x + ancho / 2 > q.x0 - 4 && Math.abs(y - q.y) < 12)) return [];
      puestas.push({ x0: x - ancho / 2, x1: x + ancho / 2, y });
      return [{ clave: `${r.i}${r.c}`, x, y, t, clase: r.c.endsWith("-") || r.x!.v < 0 ? "rs-min" : "rs-max" }];
    });
  let ultimo = -Infinity;
  return (
    <Dibujo alto={H} nombre={`Envolvente de ${v.esfuerzo} de ${v.id}`} pie={<>Envolvente de {v.esfuerzo} en {unidad}{abajo ? ", los positivos hacia abajo (traccionan la cara inferior)" : v.esfuerzo === "N" ? ": tracción hacia arriba, compresión hacia abajo" : ""}.</>}>
      {trozos(v).map((t, j) => {
        const [M, m] = [t.map((p): P => [X(p.s), Y(p.max)]), t.map((p): P => [X(p.s), Y(p.min)])];
        const cierre = (ps: readonly P[]) => `${ruta(ps)}L${ps[ps.length - 1]![0].toFixed(1)} ${y0.toFixed(1)}L${ps[0]![0].toFixed(1)} ${y0.toFixed(1)}Z`;
        return (
          <g key={j}>
            <path d={cierre(m)} className="rs-area-min" />
            <path d={cierre(M)} className="rs-area-max" />
            <path d={ruta(m)} className="rs-linea-min" />
            <path d={ruta(M)} className="rs-linea-max" />
          </g>
        );
      })}
      <rect x={X(0)} y={y0 - 1.5} width={X(L) - X(0)} height={3} className="rs-pieza" />
      {sitios.map((a, i) => {
        const x = X(a.s);
        const cabe = x - ultimo > a.objeto.length * 7 + 6;
        if (cabe) ultimo = x;
        return (
          <g key={i}>
            <line x1={x} x2={x} y1={mt - 4} y2={mt + h + 14} className="cq-eje" />
            {cabe && (
              <text x={x} y={H - 5} textAnchor={x < 24 ? "start" : x > W - 24 ? "end" : "middle"} className="rs-fuerte">
                {a.objeto}
              </text>
            )}
          </g>
        );
      })}
      {rotulos.map((r) => (
        <text key={r.clave} x={r.x} y={r.y} textAnchor="middle" className={r.clase}>
          {r.t}
        </text>
      ))}
    </Dibujo>
  );
}

const punta = (x: number, y: number, ux: number, uy: number, l = 8) => `M${x.toFixed(1)} ${y.toFixed(1)}L${(x - l * ux + 0.5 * l * uy).toFixed(1)} ${(y - l * uy - 0.5 * l * ux).toFixed(1)}L${(x - l * ux - 0.5 * l * uy).toFixed(1)} ${(y - l * uy + 0.5 * l * ux).toFixed(1)}Z`;

/**
 * Lo que un apoyo hace a la estructura: de lado, su Fz (hacia arriba si la sostiene) y, en planta, hacia
 * dónde empuja. Las flechas dicen el sentido, no el tamaño.
 */
export function DibujoReaccion({ R }: { R: readonly number[] }) {
  const H = 116;
  const [Fx, Fy, Fz] = [R[0]!, R[1]!, R[2]!];
  const plano = Math.hypot(Fx, Fy);
  const hay = plano > 1e-3 * Math.max(1, Math.abs(Fz));
  const [cx, cy, r] = [250, 56, 34];
  const [ux, uy] = hay ? [Fx / plano, -Fy / plano] : [0, 0];
  const arriba = Fz >= 0;
  const nulo = Math.abs(Fz) < 5e-3;
  return (
    <Dibujo alto={H} nombre={`Reacción: Fz ${fmt(Fz, 1)} kN, Fx ${fmt(Fx, 1)}, Fy ${fmt(Fy, 1)}`}>
      <rect x={48} y={8} width={20} height={54} className="rs-pieza" />
      <line x1={26} x2={90} y1={62} y2={62} className="rs-cero" />
      {[32, 42, 52, 62, 72, 82].map((x) => (
        <line key={x} x1={x} x2={x - 6} y1={62} y2={70} className="rs-terreno" />
      ))}
      {!nulo && (
        <>
          <line x1={58} x2={58} y1={arriba ? 104 : 72} y2={arriba ? 74 : 98} className="rs-fuerza" />
          <path d={arriba ? punta(58, 66, 0, -1) : punta(58, 106, 0, 1)} className="rs-punta" />
        </>
      )}
      <text x={72} y={88} className="rs-fuerte">
        Fz {fmt(Fz, 1)} kN
      </text>
      <text x={72} y={106} className="rs-suave">
        {nulo ? "sin carga vertical" : arriba ? "sostiene" : "tira hacia abajo"}
      </text>
      <line x1={cx - r - 8} x2={cx + r + 8} y1={cy} y2={cy} className="cq-eje" />
      <line x1={cx} x2={cx} y1={cy - r - 8} y2={cy + r + 8} className="cq-eje" />
      <text x={cx + r + 12} y={cy + 4} className="rs-suave">
        X
      </text>
      <text x={cx + 5} y={cy - r - 2} className="rs-suave">
        Y
      </text>
      <rect x={cx - 7} y={cy - 7} width={14} height={14} className="rs-pieza" />
      {hay && (
        <>
          <line x1={cx} y1={cy} x2={cx + (r - 6) * ux} y2={cy + (r - 6) * uy} className="rs-fuerza" />
          <path d={punta(cx + (r + 2) * ux, cy + (r + 2) * uy, ux, uy)} className="rs-punta" />
        </>
      )}
      <text x={cx} y={H - 4} textAnchor="middle" className="rs-suave">
        {hay ? "en planta" : "sin empuje en planta"}
      </text>
    </Dibujo>
  );
}

/**
 * Una franja de un muro con lo que pide cada cara a lo largo de ella (Wood–Armer): el muro, de canto, y a
 * cada lado la demanda de esa cara. La vertical se dibuja de pie; la horizontal, tumbada.
 */
export function DibujoFranjaMuro({ f }: { f: DatosFranjaMuro }) {
  const es = f.estaciones.filter((e) => e.valido !== false);
  if (es.length < 2) return null;
  const vertical = f.direccion === "vertical";
  const [l0, l1] = [Math.min(...es.map((e) => e.l)), Math.max(...es.map((e) => e.l))];
  const max = Math.max(1e-9, ...es.flatMap((e) => [e.izquierda?.[0] ?? 0, e.derecha?.[0] ?? 0]));
  const largo = vertical ? 190 : W - 60;
  const lado = vertical ? 80 : 56;
  const e = 5;
  const [cx, mt] = [vertical ? 176 : 40, 26];
  const H = vertical ? largo + 48 : 2 * lado + 2 * e + 48;
  // Un punto a lo largo de la franja (l) y a un lado de su plano medio (izquierda, negativo)
  const Q = (l: number, d: number): P => {
    const t = (l - l0) / Math.max(1e-9, l1 - l0);
    return vertical ? [cx + d, mt + (1 - t) * largo] : [cx + t * largo, mt + lado + e + d];
  };
  const curva = (cara: "izquierda" | "derecha") => {
    const s = cara === "izquierda" ? -1 : 1;
    const ps = es.map((x) => Q(x.l, s * (e + ((x[cara]?.[0] ?? 0) / max) * lado)));
    const m = es.reduce((a, x) => ((x[cara]?.[0] ?? 0) > (a[cara]?.[0] ?? 0) ? x : a), es[0]!);
    return { ps, area: `${ruta([Q(es[0]!.l, s * e), ...ps, Q(es[es.length - 1]!.l, s * e)])}Z`, m, v: m[cara]?.[0] ?? 0, comb: m[cara]?.[1] };
  };
  const [iz, de] = [curva("izquierda"), curva("derecha")];
  const [a, b] = [Q(l0, -e), Q(l1, e)];
  const rot = (c: typeof iz, s: number) => {
    const [x, y] = Q(c.m.l, s * (e + (c.v / max) * lado));
    if (!(c.v > 0)) return null;
    return vertical ? (
      <text x={x + s * 5} y={Math.max(mt + 4, Math.min(mt + largo, y + 4))} textAnchor={s < 0 ? "end" : "start"} className={s < 0 ? "rs-min" : "rs-max"}>
        {uno(c.v)}
      </text>
    ) : (
      <text x={Math.max(24, Math.min(W - 24, x))} y={y + (s < 0 ? -4 : 12)} textAnchor="middle" className={s < 0 ? "rs-min" : "rs-max"}>
        {uno(c.v)}
      </text>
    );
  };
  const marcas = es.filter((x) => x.tipo !== "paso");
  return (
    <Dibujo
      alto={H}
      nombre={`Demanda de la franja ${f.franja} en cada cara del muro`}
      pie={
        <>
          Momento de dimensionado en cada cara, kN·m/m. Mayor en la izquierda: {fmt(iz.v, 1)}
          {iz.v > 0 && iz.comb ? ` (${iz.comb})` : ""}; en la derecha: {fmt(de.v, 1)}
          {de.v > 0 && de.comb ? ` (${de.comb})` : ""}.
        </>
      }
    >
      <path d={iz.area} className="rs-area-min" />
      <path d={de.area} className="rs-area-max" />
      <path d={ruta(iz.ps)} className="rs-linea-min" />
      <path d={ruta(de.ps)} className="rs-linea-max" />
      <rect x={Math.min(a[0], b[0])} y={Math.min(a[1], b[1])} width={Math.abs(b[0] - a[0])} height={Math.abs(b[1] - a[1])} className="rs-pieza" />
      {marcas.map((x, i) => {
        const [p, q] = [Q(x.l, -e - 4), Q(x.l, e + 4)];
        return <line key={i} x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} className="rs-cero" />;
      })}
      {vertical ? (
        <>
          <text x={cx - e - 6} y={14} textAnchor="end" className="rs-suave">
            cara izquierda
          </text>
          <text x={cx + e + 6} y={14} className="rs-suave">
            cara derecha
          </text>
          <text x={6} y={mt + 4} className="rs-suave">
            {cota(l1)}
          </text>
          <text x={6} y={mt + largo + 4} className="rs-suave">
            {cota(l0)}
          </text>
        </>
      ) : (
        <>
          <text x={6} y={12} className="rs-suave">
            cara izquierda
          </text>
          <text x={6} y={H - 4} className="rs-suave">
            cara derecha · s de {fmt(l0, 2)} a {fmt(l1, 2)} m
          </text>
        </>
      )}
      {rot(iz, -1)}
      {rot(de, 1)}
    </Dibujo>
  );
}

/**
 * Lo que se mueve cada planta en X y en Y, de abajo arriba (la deformada del centro de los diafragmas o la
 * forma de un modo): las plantas a su cota, con su nombre, y los valores de la que más se mueve.
 */
export function PerfilPlantas({ plantas, z0, unidad, nombres, dec, nombre }: { plantas: readonly { planta: string; z: number; ux: number; uy?: number }[]; /** La cota de lo que no se mueve. */ z0: number; unidad?: string; /** El de la línea llena y, si la hay, el de la de trazos. */ nombres: [string, string?]; dec?: number; nombre: string }) {
  if (!plantas.length) return null;
  const conUy = plantas.some((p) => p.uy !== undefined);
  const orden = plantas.map((p) => ({ ...p, uy: p.uy ?? 0 })).sort((a, b) => a.z - b.z);
  const z1 = orden[orden.length - 1]!.z;
  const [ml, mr, mt, mb] = [96, 52, 16, 20];
  const alto = Math.min(300, Math.max(110, orden.length * 36));
  const H = alto + mt + mb;
  // Con lo que casi no se mueve, los decimales que hagan falta para que no se lea 0,00
  const cifras = (v: number) => fmt(v, dec ?? (Math.abs(v) < 1e-6 || Math.abs(v) >= 0.095 ? 2 : Math.min(5, 1 - Math.floor(Math.log10(Math.abs(v))))));
  const umax = Math.max(1e-9, ...orden.flatMap((p) => [Math.abs(p.ux), Math.abs(p.uy)]));
  // Si nada va hacia la izquierda, el cero a la izquierda: el perfil aprovecha todo el ancho
  const negativo = orden.some((p) => p.ux < -0.02 * umax || p.uy < -0.02 * umax);
  const u0 = negativo ? -umax : 0;
  // Hacia la izquierda, sitio para su rótulo antes de las cotas
  const mi = negativo ? ml + 44 : ml;
  const X = (u: number) => mi + ((u - u0) / (umax - u0)) * (W - mi - mr);
  const Y = (z: number) => mt + (1 - (z - z0) / Math.max(1e-9, z1 - z0)) * alto;
  const linea = (k: "ux" | "uy") => ruta([[X(0), Y(z0)], ...orden.map((p): P => [X(p[k]), Y(p.z)])]);
  const etiquetas: number[] = [];
  const mayor = (k: "ux" | "uy") => orden.reduce((a, p) => (Math.abs(p[k]) > Math.abs(a[k]) ? p : a), orden[0]!);
  const [mx, my] = [mayor("ux"), mayor("uy")];
  const [px, py] = [
    [X(mx.ux), Y(mx.z)],
    [X(my.uy), Y(my.z)],
  ] as const;
  // Los dos rótulos en la misma planta y a menos de su alto: uno encima y otro debajo de su punto
  const juntos = conUy && Math.abs(px[1] - py[1]) < 12 && Math.abs(px[0] - py[0]) < 60;
  return (
    <Dibujo
      alto={H}
      nombre={nombre}
      pie={
        <span className="flex gap-4">
          <span className="flex items-center gap-1">
            <i className="inline-block h-[2px] w-4 bg-accent" /> {nombres[0]}
          </span>
          {conUy && <span className="flex items-center gap-1">
            <i className="inline-block h-[2px] w-4" style={{ background: "var(--color-uy)" }} /> {nombres[1]}
          </span>}
          {unidad && <span className="ml-auto">{unidad}</span>}
        </span>
      }
    >
      <line x1={ml - 4} x2={W - 6} y1={Y(z0)} y2={Y(z0)} className="rs-cero" />
      {[...orden].reverse().map((p) => {
        const y = Y(p.z);
        const cabe = etiquetas.every((q) => Math.abs(q - y) > 12);
        if (cabe) etiquetas.push(y);
        return (
          <g key={p.planta}>
            <line x1={ml - 4} x2={W - 6} y1={y} y2={y} className="rs-planta" />
            {cabe && (
              <>
                <text x={6} y={y + 4} className="rs-fuerte">
                  {p.planta.length > 6 ? `${p.planta.slice(0, 5)}…` : p.planta}
                </text>
                <text x={ml - 8} y={y + 4} textAnchor="end" className="rs-suave">
                  {cota(p.z)}
                </text>
              </>
            )}
          </g>
        );
      })}
      <line x1={X(0)} x2={X(0)} y1={mt - 6} y2={Y(z0)} className="cq-eje" />
      {conUy && <path d={linea("uy")} className="rs-uy" />}
      <path d={linea("ux")} className="rs-ux" />
      {orden.map((p) => (
        <g key={p.planta}>
          {conUy && <circle cx={X(p.uy)} cy={Y(p.z)} r={2.6} fill="var(--color-uy)" />}
          <circle cx={X(p.ux)} cy={Y(p.z)} r={2.6} fill="var(--color-accent)" />
        </g>
      ))}
      <text x={px[0] + (mx.ux >= 0 ? 6 : -6)} y={px[1] + (juntos ? -4 : 4)} textAnchor={mx.ux >= 0 ? "start" : "end"} className="rs-t-ux">
        {cifras(mx.ux)}
      </text>
      {conUy && <text x={py[0] + (my.uy >= 0 ? 6 : -6)} y={py[1] + (juntos ? 13 : 4)} textAnchor={my.uy >= 0 ? "start" : "end"} className="rs-t-uy">
        {cifras(my.uy)}
      </text>}
      <text x={X(0)} y={H - 5} textAnchor="middle" className="rs-suave">
        0
      </text>
    </Dibujo>
  );
}
