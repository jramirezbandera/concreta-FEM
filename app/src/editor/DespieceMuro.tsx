/**
 * El despiece de un muro sobre su alzado (`docs/fem3d/muros.md` §17): un tramo y una cara cada vez, con cada
 * barra en su sitio y el número de su posición encima. La tabla de debajo es la de ese tramo: elegir una fila
 * resalta sus barras, y pinchar una barra o su número, la fila. Sigue a lo que se escribe en el armado.
 */
import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { colocarMarcas, deCara, dondeVa, posicionesTramo, separacionDe, type BarraAlzado, type PosicionAlzado } from "../../../src/comprobaciones/alzadoDespiece.ts";
import type { ArmadoMuro, CaraMuro } from "../../../src/comprobaciones/armadoMuros.ts";
import { CARAS_POR_DEFECTO, conNombresDeCaras, type NombresCaras } from "../../../src/comprobaciones/carasMuro.ts";
import { esquinasMuro, type Despiece } from "../../../src/comprobaciones/despieceMuros.ts";
import type { GrupoArmado } from "../../../src/editor/armadoBarras.ts";
import type { FichaComprobacion, GeometriaParte } from "../../../src/visor/comprobaciones.ts";
import { Grupo } from "../componentes/Grupo.tsx";
import { fmt } from "../fmt.ts";
import { CuadroDespiece, Forma } from "./CuadroDespiece.tsx";

type GeometriaMuro = Extract<GeometriaParte, { tipo: "muros" }>;
const CARAS = ["izquierda", "derecha"] as const;
const mayuscula = (s: string) => s[0]!.toUpperCase() + s.slice(1);

export const nombresCaras = (f: Pick<FichaComprobacion, "geometria">): NombresCaras => (f.geometria.tipo === "muros" ? (f.geometria.despiece?.geometria.caras ?? CARAS_POR_DEFECTO) : CARAS_POR_DEFECTO);

/** Las filas de las fichas de `fichaConCaras`, como las dio el worker: con ellas se le piden. */
const ORIGINALES = new WeakMap<object, object>();
export const filaDelWorker = <T extends object>(f: T): T => (ORIGINALES.get(f) as T | undefined) ?? f;

/** La ficha de un muro, con «cara interior», «cara de tierras»… en lugar de izquierda y derecha. Las demás, igual. */
export function fichaConCaras(f: FichaComprobacion): FichaComprobacion {
  const n = nombresCaras(f);
  if (n.izquierda === "izquierda") return f;
  const t = (x: string) => conNombresDeCaras(x, n);
  const fila = <T extends { descripcion: string; lugar?: string | undefined }>(x: T): T => {
    const y = { ...x, descripcion: t(x.descripcion), ...(x.lugar !== undefined ? { lugar: t(x.lugar) } : {}) };
    ORIGINALES.set(y, x);
    return y;
  };
  return { ...f, filas: f.filas.map(fila), ...(f.manda ? { manda: fila(f.manda) } : {}), pendientes: f.pendientes.map(t), ...(f.hipotesis ? { hipotesis: f.hipotesis.map(t) } : {}) };
}

/** Los grupos del formulario de un muro: con el nombre de cada cara, y dónde va cada refuerzo dicho como en el alzado. */
export function gruposConCaras(grupos: readonly GrupoArmado[], f: Pick<FichaComprobacion, "geometria">, armado: Partial<ArmadoMuro> | undefined): GrupoArmado[] {
  if (f.geometria.tipo !== "muros") return [...grupos];
  const g = f.geometria;
  const n = nombresCaras(f);
  return grupos.map((x) => {
    const r = /^refuerzos\.(\d+)\./.exec(x.ruta)?.[1];
    const y = r === undefined ? undefined : armado?.refuerzos?.[Number(r)];
    const titulo = conNombresDeCaras(x.titulo, n);
    if (!y) return { ...x, titulo };
    const medio = (y.s[0] + y.s[1]) / 2;
    const i = Math.max(0, g.tramos.findIndex(([a, b]) => medio >= a - 1e-6 && medio <= b + 1e-6));
    const s0 = g.tramos[i]?.[0] ?? 0;
    return { ...x, titulo, nota: `${g.tramos.length > 1 ? `Tramo ${i + 1}, de` : "De"} ${fmt(Math.max(0, y.s[0] - s0), 2)} a ${fmt(y.s[1] - s0, 2)} m; altura, de ${fmt(y.z[0] - g.zBase, 2)} a ${fmt(y.z[1] - g.zBase, 2)} m` };
  });
}

/** El campo del formulario de una posición. */
const rutaDe = (origen: string) => (origen.startsWith("refuerzos.") ? `${origen}.barras` : origen);
const GRUPO: Record<string, string> = { vertical: "vertical", espera: "vertical", horizontal: "horizontal", esquina: "esquina", refuerzo: "refuerzo", dintel: "dintel", cercos: "cercos" };

/** La planta del muro con sus tramos numerados: un clic elige uno. */
function PlantaTramos({ puntos, tramo, onTramo }: { puntos: readonly (readonly [number, number])[]; tramo: number; onTramo: (i: number) => void }) {
  const [W, H, M] = [132, 92, 17];
  const [x0, x1] = [Math.min(...puntos.map((q) => q[0])), Math.max(...puntos.map((q) => q[0]))];
  const [y0, y1] = [Math.min(...puntos.map((q) => q[1])), Math.max(...puntos.map((q) => q[1]))];
  const k = Math.min((W - 2 * M) / Math.max(x1 - x0, 1e-6), (H - 2 * M) / Math.max(y1 - y0, 1e-6));
  const P = (q: readonly [number, number]): [number, number] => [W / 2 + (q[0] - (x0 + x1) / 2) * k, H / 2 - (q[1] - (y0 + y1) / 2) * k];
  const c: [number, number] = [puntos.reduce((t, q) => t + q[0], 0) / puntos.length, puntos.reduce((t, q) => t + q[1], 0) / puntos.length];
  const lados = puntos.slice(1).flatMap((q, i) => (Math.hypot(q[0] - puntos[i]![0], q[1] - puntos[i]![1]) > 1e-9 ? [[puntos[i]!, q] as const] : []));
  return (
    <svg className="dm-planta" viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label="Planta del muro, con sus tramos">
      {lados.map(([a, b], i) => {
        const [p, q, o] = [P(a), P(b), P(c)];
        const [mx, my] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
        const d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        // El número, por fuera del recinto
        const [nx, ny] = [-(q[1] - p[1]) / d, (q[0] - p[0]) / d];
        const s = (mx - o[0]) * nx + (my - o[1]) * ny >= 0 ? 1 : -1;
        return (
          <g key={i} data-on={i === tramo || undefined} onClick={() => onTramo(i)} data-tramo={i + 1}>
            <line x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} className="dm-toque" />
            <line x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} className="dm-tramo" />
            <text x={mx + 10 * nx * s} y={my + 10 * ny * s + 4} textAnchor="middle">
              {i + 1}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

const RADIO = 9;

function Alzado({ g, armado, tramo, ps, marca, onMarca }: { g: GeometriaMuro; armado: Partial<ArmadoMuro> | undefined; tramo: number; ps: readonly PosicionAlzado[]; marca: number | null; onMarca: (m: number | null) => void }) {
  const [t0, t1] = g.tramos[tramo]!;
  const [L, A] = [t1 - t0, g.alto];
  const zapata = g.despiece?.geometria.zapata?.h ?? 0;
  const [ARR, ABA] = [14, 48];
  // A escala; un tramo largo o un muro alto no se encoge hasta no leerse: se desplaza. Con más plantas, más alto
  const k = Math.max(Math.min(564 / L, Math.min(560, Math.max(300, 150 * (g.plantas.length - 1))) / (A + zapata), 120), 38);
  // En un tramo estrecho, con qué sigue a cada lado va a los lados de su mitad, y hace falta sitio
  const estrecho = L * k < 250;
  const [IZQ, DER] = [Math.max(46, estrecho ? 125 - (L * k) / 2 : 0), Math.max(30, estrecho ? 125 - (L * k) / 2 : 0)];
  const [W, H] = [IZQ + L * k + DER, ARR + (A + zapata) * k + ABA];
  const X = (s: number) => IZQ + s * k;
  const Y = (z: number) => ARR + (A - z) * k;
  const huecos = useMemo(() => g.huecos.map((h) => ({ ...h, desde: Math.max(h.desde - t0, 0), hasta: Math.min(h.hasta - t0, L) })).filter((h) => h.hasta - h.desde > 1e-6), [g, t0, L]);
  const marcas = useMemo(() => colocarMarcas(ps, { radio: RADIO / k, huecos }), [ps, k, huecos]);
  const linea = (b: BarraAlzado) => (b.eje === "z" ? { x1: X(b.en), x2: X(b.en), y1: Y(b.desde), y2: Y(b.hasta) } : { x1: X(b.desde), x2: X(b.hasta), y1: Y(b.en), y2: Y(b.en) });
  const rotulo = (x: PosicionAlzado) => `${x.p.marca}: ${x.p.que}, Ø${x.p.diametro}`;
  const esquinas = esquinasMuro(g.despiece?.geometria ?? { largo: g.largo, quiebros: [] });
  const n = g.tramos.length;
  const cerrado = !!g.despiece?.geometria.cerrado;
  const sigue = (fin: boolean): string => {
    const s = fin ? t1 : t0;
    const e = esquinas.find((q) => Math.abs(q.s - s) < 1e-6 || (cerrado && Math.abs(Math.abs(q.s - s) - g.largo) < 1e-6));
    if (e?.otro) return `esquina con ${e.otro}`;
    const otro = fin ? (tramo + 1 < n ? tramo + 2 : cerrado ? 1 : 0) : tramo > 0 ? tramo : cerrado ? n : 0;
    return otro ? `${e ? "esquina con" : "sigue en"} el tramo ${otro}` : "extremo libre";
  };
  return (
    <div className="dm-alzado">
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={`Alzado del tramo ${tramo + 1} con sus barras numeradas`}>
        <rect x={X(0)} y={Y(A)} width={L * k} height={A * k} className="dm-muro" />
        {zapata > 0 && <path d={`M${X(0) - 10} ${Y(0)}V${Y(-zapata)}H${X(L) + 10}V${Y(0)}`} className="dm-zapata" />}
        {huecos.map((h) => (
          <g key={h.id} className="dm-hueco">
            <rect x={X(h.desde)} y={Y(h.z1)} width={(h.hasta - h.desde) * k} height={(h.z1 - h.z0) * k} />
            <path d={`M${X(h.desde)} ${Y(h.z1)}L${X(h.hasta)} ${Y(h.z0)}M${X(h.hasta)} ${Y(h.z1)}L${X(h.desde)} ${Y(h.z0)}`} />
          </g>
        ))}
        {g.plantas.map((p) => (
          <g key={p.id} className="dm-nivel">
            <line x1={X(0) - 8} x2={X(L) + 8} y1={Y(p.z)} y2={Y(p.z)} />
            <text x={X(0) - 12} y={Y(p.z) + 4} textAnchor="end">
              {p.id}
            </text>
          </g>
        ))}
        {/* Las zonas de los refuerzos: donde hacen falta, sin sus anclajes */}
        {ps.map((x) => {
          const i = /^refuerzos\.(\d+)$/.exec(x.p.origen)?.[1];
          const r = i === undefined ? undefined : armado?.refuerzos?.[Number(i)];
          if (!r) return null;
          const [a, b] = [Math.max(r.s[0] - t0, 0), Math.min(r.s[1] - t0, L)];
          return b > a ? <rect key={`z${x.p.marca}`} x={X(a)} y={Y(r.z[1] - g.zBase)} width={(b - a) * k} height={(r.z[1] - r.z[0]) * k} className="dm-zona" data-on={marca === x.p.marca || undefined} data-ruta={rutaDe(x.p.origen)} /> : null;
        })}
        {[...ps].sort((a, b) => Number(a.p.marca === marca) - Number(b.p.marca === marca)).map((x) => (
          <g key={x.p.marca} className="dm-barras" data-grupo={GRUPO[x.p.papel]} data-on={marca === x.p.marca || undefined} data-otra={(marca !== null && marca !== x.p.marca) || undefined} data-ruta={rutaDe(x.p.origen)} onClick={() => onMarca(x.p.marca)}>
            <title>{rotulo(x)}</title>
            {x.barras.map((b, i) => (
              <Fragment key={i}>
                <line {...linea(b)} className="dm-toque" />
                <line {...linea(b)} />
              </Fragment>
            ))}
          </g>
        ))}
        {marcas.map((m) => {
          const x = ps.find((y) => y.p.marca === m.marca)!;
          return (
            <g key={m.marca} className="dm-marca" data-marca={m.marca} data-grupo={GRUPO[x.p.papel]} data-on={marca === m.marca || undefined} data-otra={(marca !== null && marca !== m.marca) || undefined} data-ruta={rutaDe(x.p.origen)} onClick={() => onMarca(m.marca)}>
              <title>{rotulo(x)}</title>
              <line {...linea(m.barra)} />
              <circle cx={X(m.en[0])} cy={Y(m.en[1])} r={RADIO} />
              <text x={X(m.en[0])} y={Y(m.en[1]) + 4} textAnchor="middle">
                {m.marca}
              </text>
            </g>
          );
        })}
        <g className="dm-cota">
          <path d={`M${X(0)} ${H - ABA + 8}v8M${X(L)} ${H - ABA + 8}v8M${X(0)} ${H - ABA + 12}H${X(L)}`} />
          <text x={X(L / 2)} y={H - ABA + 27} textAnchor="middle">
            {fmt(L, 2)} m
          </text>
          <text x={estrecho ? X(L / 2) - 8 : X(0)} y={H - 4} textAnchor={estrecho ? "end" : "start"}>
            {sigue(false)}
          </text>
          <text x={estrecho ? X(L / 2) + 8 : X(L)} y={H - 4} textAnchor={estrecho ? "start" : "end"}>
            {sigue(true)}
          </text>
        </g>
      </svg>
    </div>
  );
}

/** Qué tramo se mira, con el muro en planta para elegirlo. */
export function MandosTramo({ g, tramo: i, onTramo, children }: { g: GeometriaMuro; tramo: number; onTramo: (i: number) => void; children?: ReactNode }) {
  const eje = g.despiece?.ejes?.[i];
  return (
    <div className="dm-cabecera">
      <div className="dm-mandos">
        <h4>
          {g.tramos.length > 1 ? `Tramo ${i + 1}` : "Alzado"}
          {eje ? ` · eje ${eje}` : ""}
        </h4>
        {g.tramos.length > 1 && (
          <Grupo rol="radiogroup" etiqueta="Tramo del muro" className="seg dm-tramos">
            {g.tramos.map((_, k) => (
              <button key={k} type="button" role="radio" aria-checked={k === i} data-on={k === i} onClick={() => onTramo(k)} title={`Tramo ${k + 1}${g.despiece?.ejes?.[k] ? `: eje ${g.despiece.ejes[k]}` : ""}`}>
                {k + 1}
              </button>
            ))}
          </Grupo>
        )}
        {children}
      </div>
      {g.tramos.length > 1 && g.despiece?.puntos && <PlantaTramos puntos={g.despiece.puntos} tramo={i} onTramo={onTramo} />}
    </div>
  );
}

export function DespieceMuro({ g, d, armado, activo }: { g: GeometriaMuro; d: Despiece; armado: Partial<ArmadoMuro> | undefined; activo: string | null }) {
  const nombres = g.despiece?.geometria.caras ?? CARAS_POR_DEFECTO;
  const [tramo, setTramo] = useState(0);
  const [cara, setCara] = useState<CaraMuro>("derecha");
  const [elegida, setElegida] = useState<number | null>(null);
  const [encima, setEncima] = useState<number | null>(null);
  const i = Math.min(tramo, g.tramos.length - 1);
  const m = useMemo(() => ({ largo: g.largo, tramos: g.tramos, ...(g.despiece?.geometria.cerrado ? { cerrado: true } : {}) }), [g]);
  const todas = useMemo(() => posicionesTramo(d, m, i), [d, m, i]);
  const ps = useMemo(() => todas.filter((x) => deCara(x, cara)), [todas, cara]);
  // El campo con el foco lleva a su cara y, en un refuerzo, a su tramo
  useEffect(() => {
    if (!activo) return;
    const c = CARAS.find((x) => activo.endsWith(`.${x}`));
    if (c) setCara(c);
    const r = /^refuerzos\.(\d+)/.exec(activo)?.[1];
    const y = r === undefined ? undefined : armado?.refuerzos?.[Number(r)];
    if (y) {
      setCara(y.cara);
      const medio = (y.s[0] + y.s[1]) / 2;
      const k = g.tramos.findIndex(([a, b]) => medio >= a - 1e-6 && medio <= b + 1e-6);
      if (k >= 0) setTramo(k);
      setElegida(d.posiciones.find((p) => p.origen === `refuerzos.${r}`)?.marca ?? null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- al cambiar de campo, no con cada tecla
  }, [activo]);
  const marca = encima ?? (ps.some((x) => x.p.marca === elegida) ? elegida : null);
  const elegir = (k: number | null) => setElegida((y) => (y === k ? null : k));
  // Sin la cara, que ya está elegida, y con cada cuánto van
  const que = (x: PosicionAlzado) => {
    const t = x.p.que.replace(/, cara [^,]+/, "");
    const s = separacionDe(x.p, armado);
    return s === null || /cada/.test(t) ? t : `${t}, cada ${fmt(s, 0)} mm`;
  };
  const L = g.tramos[i]![1] - g.tramos[i]![0];
  const kg = ps.reduce((t, x) => t + (x.n * d.medicion[x.p.marca - 1]!.kg) / Math.max(1, x.p.n), 0);
  return (
    <div className="despiece-muro" data-despiece-muro>
      <MandosTramo g={g} tramo={i} onTramo={(k) => (setTramo(k), setElegida(null))}>
        <Grupo rol="radiogroup" etiqueta="Cara del muro" className="seg">
          {CARAS.map((c) => (
            <button key={c} type="button" role="radio" aria-checked={c === cara} data-on={c === cara} onClick={() => (setCara(c), setElegida(null))} title={`Las barras de la cara ${nombres[c]}`}>
              {mayuscula(nombres[c])}
            </button>
          ))}
        </Grupo>
      </MandosTramo>
      <Alzado g={g} armado={armado} tramo={i} ps={ps} marca={marca} onMarca={elegir} />
      <p className="nota">Visto desde la cara {nombres.derecha}. Cada número es una fila de la tabla: pínchela y se ven sus barras.{ps.some((x) => x.p.papel === "refuerzo") ? " El recuadro a trazos es un refuerzo: barras que se añaden sólo en esa zona, donde la parrilla sola no basta." : ""}</p>
      <div className="despiece-cuadro" data-cuadro-despiece>
        <table className="tb despiece-tabla">
          <thead>
            <tr>
              <th>Pos.</th>
              <th className="txt">Armadura</th>
              <th className="txt">Dónde</th>
              <th className="txt">Forma (cm)</th>
              <th>Ø</th>
              <th>Nº</th>
              <th>Largo (m)</th>
            </tr>
          </thead>
          <tbody>
            {ps.map((x) => (
              <tr key={x.p.marca} className="dm-fila" data-on={marca === x.p.marca || undefined} data-posicion={x.p.papel} onClick={() => elegir(x.p.marca)} onPointerEnter={() => setEncima(x.p.marca)} onPointerLeave={() => setEncima(null)}>
                <td>
                  <button type="button" className="dm-num" data-grupo={GRUPO[x.p.papel]} aria-pressed={marca === x.p.marca} title="Ver sus barras en el alzado">
                    {x.p.marca}
                  </button>
                </td>
                <td className="txt">{mayuscula(que(x))}</td>
                <td className="txt">{dondeVa(x, L)}</td>
                <td>
                  <Forma f={x.p.forma} papel={x.p.papel} />
                </td>
                <td>{x.p.diametro}</td>
                <td>{x.n || "—"}</td>
                <td>{fmt(x.p.largo, 2)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={6} className="txt">
                Acero de esta cara{g.tramos.length > 1 ? " en el tramo" : ""}, kg
              </td>
              <td>{fmt(kg, 1)}</td>
            </tr>
          </tfoot>
        </table>
        {d.avisos.map((a) => (
          <p key={a} className="msj warn" data-aviso-despiece>
            {a}
          </p>
        ))}
        {d.posiciones
          .filter((p) => !p.sitios?.length)
          .map((p) => (
            <p key={p.marca} className="msj neu">
              Además, en todo el muro: {p.n} Ø{p.diametro} de {fmt(p.largo, 2)} m, {p.que}.
            </p>
          ))}
        <details className="dm-todo">
          <summary>
            Todo el muro: {d.posiciones.length} posiciones, {fmt(d.acero.total, 0)} kg
          </summary>
          <CuadroDespiece d={{ ...d, avisos: [] }} activo={null} vacio="" />
        </details>
      </div>
    </div>
  );
}
