/**
 * Fase JU (`docs/fem3d/justificacion.md`): una comprobación, desplegada debajo de su fila. Lo que se solicita y
 * lo que aguanta; de qué hipótesis sale; y, si lo tiene, su desarrollo paso a paso con el artículo de cada uno.
 *
 * Todo viene del pedido `justificacion` de la sesión, que se hace al desplegar: aquí no se calcula nada.
 */
import { createContext, Fragment, useContext, useMemo, type ReactNode } from "react";
import type { ArmadoProyecto } from "../../../src/agente/armaduraBase.ts";
import type { DatosArmado } from "../../../src/comprobaciones/armado.ts";
import { conNombresDeCaras } from "../../../src/comprobaciones/carasMuro.ts";
import type { BloqueJustificacion, DibujoAgotamiento, DibujoSeccion, PasoJustificacion, Solicitacion, TablaJustificacion } from "../../../src/comprobaciones/justificar/index.ts";
import type { FichaComprobacion, FilaModulo, ObraZapatas, TipoComprobacion } from "../../../src/visor/comprobaciones.ts";
import { useVisor } from "../contexto.ts";
import { filaDelWorker, nombresCaras } from "../editor/DespieceMuro.tsx";
import { fmt, textoApp } from "../fmt.ts";
import { usePedido } from "../sesion/usePedido.ts";

/** Con qué se ha comprobado lo que se ve; null mientras se vuelve a comprobar o si es una sección a prueba. */
export type ConQueJustificar = { de: TipoComprobacion; armado?: ArmadoProyecto; datos?: DatosArmado; obraZapatas?: ObraZapatas } | null;
export const Justificar = createContext<ConQueJustificar>(null);

/** Una fórmula con sus subíndices (`_{…}`) y sus exponentes (`^{…}`). */
export function Formula({ children }: { children: string }) {
  const trozos = children.split(/([_^]\{[^{}]*\})/);
  return (
    <span className="ju-formula">
      {trozos.map((t, i) => (t.startsWith("_{") ? <sub key={i}>{t.slice(2, -1)}</sub> : t.startsWith("^{") ? <sup key={i}>{t.slice(2, -1)}</sup> : <Fragment key={i}>{t}</Fragment>))}
    </span>
  );
}

/** «Hormigón de f_{ck} = 25»: un texto con símbolos dentro. */
const conSimbolos = (s: string): ReactNode => (/[_^]\{/.test(s) ? <Formula>{s}</Formula> : s);

/** El segundo orden se escribe si se nota en la tercera cifra. */
const amplifica = (h: { segundoOrden?: number }) => h.segundoOrden !== undefined && Math.abs(h.segundoOrden - 1) >= 5e-4;

/** De qué hipótesis sale lo que se solicita. */
function Desglose({ s }: { s: Solicitacion }) {
  const muchas = s.columnas.length > 2;
  const n = (x: number) => fmt(x, 2);
  // Las que no llegan a la centésima en nada de lo que se mira, juntas en una línea
  const cuentan = s.hipotesis.filter((h) => h.productos.some((p) => Math.abs(p) >= 0.005));
  const resto = s.hipotesis.filter((h) => !cuentan.includes(h));
  return (
    <section className="ju-bloque" data-desglose>
      <h5>
        De dónde sale <small>{[s.comb, s.donde].join(" · ")}</small>
      </h5>
      <div className="ju-ancho">
        <table className="ju-tabla" data-muchas={muchas || undefined}>
          <thead>
            <tr>
              <th>Hipótesis</th>
              <th>Factor</th>
              {s.columnas.map((c) => (
                <Fragment key={c.nombre}>
                  {!muchas && <th>{c.nombre}</th>}
                  <th>{muchas ? `${c.nombre} ${c.unidad}` : `× factor, ${c.unidad}`}</th>
                </Fragment>
              ))}
            </tr>
          </thead>
          <tbody>
            {cuentan.map((h) => (
              <tr key={h.caso} data-sismo={h.sismo}>
                <td title={h.nombre}>
                  <b className="mono">{h.caso}</b>
                  {h.nombre && h.nombre !== h.caso && <span className="ju-nombre"> {h.nombre}</span>}
                </td>
                <td title={amplifica(h) ? "El factor de la combinación por el del segundo orden (P-Δ)" : undefined}>
                  {n(h.factor)}
                  {amplifica(h) ? ` × ${fmt(h.segundoOrden!, 3)}` : ""}
                </td>
                {h.productos.map((p, i) => (
                  <Fragment key={i}>
                    {!muchas && <td>{n(h.valores[i]!)}</td>}
                    <td>
                      {h.sismo ? "± " : ""}
                      {n(h.sismo ? Math.abs(p) : p)}
                    </td>
                  </Fragment>
                ))}
              </tr>
            ))}
            {resto.length > 0 && (
              <tr className="ju-resto">
                <td colSpan={2 + s.columnas.length * (muchas ? 1 : 2)}>
                  {resto.map((h) => h.caso).join(", ")}: no {resto.length > 1 ? "llegan" : "llega"} a la centésima
                </td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={2}>Total</td>
              {s.suma.map((x, i) => (
                <td key={i} colSpan={muchas ? 1 : 2}>
                  {n(x)}
                  {s.amplitud ? ` ± ${n(s.amplitud[i]!)}` : ""}
                  {muchas ? "" : ` ${s.columnas[i]!.unidad}`}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
      {s.nota && <p className="ju-nota">{s.nota}</p>}
    </section>
  );
}

/** Los pasos seguidos que sólo dan un dato van juntos, en rejilla; los que se calculan, uno por línea. */
function enGrupos(pasos: readonly PasoJustificacion[]): PasoJustificacion[][] {
  const r: PasoJustificacion[][] = [];
  for (const p of pasos) {
    const ultimo = r[r.length - 1];
    if (!p.formula && ultimo && !ultimo[0]!.formula) ultimo.push(p);
    else r.push([p]);
  }
  return r;
}

function Bloque({ b }: { b: BloqueJustificacion }) {
  return (
    <section className="ju-bloque" data-bloque={b.titulo}>
      <h5>{b.titulo}</h5>
      {b.nota && <p className="ju-nota">{conSimbolos(textoApp(b.nota))}</p>}
      <dl className="ju-pasos">
        {enGrupos(b.pasos).map((g, k) =>
          !g[0]!.formula ? (
            <div key={k} className="ju-datos">
              {g.map((p) => (
                <div key={p.simbolo} data-paso={p.simbolo}>
                  <dt>
                    <Formula>{p.simbolo}</Formula>
                  </dt>
                  <dd>
                    <strong>
                      = <Formula>{p.valor}</Formula>
                      {p.unidad ? ` ${p.unidad}` : ""}
                    </strong>
                    {(p.que || p.nota || p.articulo) && (
                      <small>
                        {p.que && conSimbolos(p.que)}
                        {p.nota && <>{p.que ? ". " : ""}{conSimbolos(p.nota)}</>}
                        {p.articulo && <span className="ju-articulo">{p.articulo}</span>}
                      </small>
                    )}
                  </dd>
                </div>
              ))}
            </div>
          ) : (
          g.map((p) => (
          <div key={p.simbolo} className="ju-paso" data-paso={p.simbolo}>
            <dt>
              <Formula>{p.simbolo}</Formula>
              {p.que && <small>{conSimbolos(p.que)}</small>}
              {p.nota && <small>{conSimbolos(p.nota)}</small>}
            </dt>
            <dd>
              {p.formula && (
                <span>
                  = <Formula>{p.formula}</Formula>
                </span>
              )}
              {p.sustitucion && (
                <span className="ju-numeros">
                  = <Formula>{p.sustitucion}</Formula>
                </span>
              )}
              <strong>
                = <Formula>{p.valor}</Formula>
                {p.unidad ? ` ${p.unidad}` : ""}
              </strong>
            </dd>
            <dd className="ju-articulo">{p.articulo}</dd>
          </div>
          ))
          ),
        )}
      </dl>
      {b.dibujo?.tipo === "agotamiento" && <Agotamiento g={b.dibujo} />}
      {b.dibujo?.tipo === "seccion" ? (
        <div className="ju-seccion">
          <Seccion g={b.dibujo} />
          {b.tabla && <Tabla t={b.tabla} />}
        </div>
      ) : (
        b.tabla && <Tabla t={b.tabla} />
      )}
    </section>
  );
}

/** Lo que va en filas y no en fórmulas: las barras de una sección. */
function Tabla({ t }: { t: TablaJustificacion }) {
  return (
    <div className="ju-ancho">
      <table className="ju-tabla" data-muchas>
        <thead>
          <tr>
            {t.cabecera.map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {t.filas.map((f, i) => (
            <tr key={i}>
              {f.map((c, k) => (
                <td key={k}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
        {t.pie && (
          <tfoot>
            <tr>
              {t.pie.map((c, k) => (
                <td key={k}>{c}</td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

/** Una sección de pilar agotada, con lo que comprime, su fibra neutra y qué barras traccionan. El canto h va en horizontal, como en el croquis del armado. */
function Seccion({ g }: { g: DibujoSeccion }) {
  const [b, h] = "D" in g.forma ? [g.forma.D, g.forma.D] : [g.forma.b, g.forma.h];
  const [W, H] = [190, 178];
  const e = Math.min((W - 44) / h, (H - 38) / b);
  // [x, y] del dibujo: x según el ancho b (en vertical) e y según el canto h (en horizontal)
  const X = (y: number) => W / 2 + 6 + y * e;
  const Y = (x: number) => 14 + (b * e) / 2 - x * e;
  const puntos = (l: readonly [number, number][]) => l.map(([x, y]) => `${X(y).toFixed(1)},${Y(x).toFixed(1)}`).join(" ");
  const traccionan = g.barras.filter((x) => x.tracciona).length;
  const abajo = Y(-b / 2);
  return (
    <figure className="croquis ju-dibujo-seccion">
      <svg viewBox={`0 0 ${W} ${Math.ceil(abajo) + 22}`} role="img" aria-label={`Sección agotada: ${g.neutra ? "parte comprimida y parte traccionada" : "toda comprimida"}; ${traccionan} de ${g.barras.length} barras traccionan`}>
        {"D" in g.forma ? <circle className="ju-hormigon" cx={X(0)} cy={Y(0)} r={(g.forma.D / 2) * e} /> : <rect className="ju-hormigon" x={X(-h / 2)} y={Y(b / 2)} width={h * e} height={b * e} />}
        {g.comprimido.length > 2 && <polygon className="ju-comprimido" points={puntos(g.comprimido)} />}
        {g.neutra && <line className="ju-neutra" x1={X(g.neutra[0][1])} y1={Y(g.neutra[0][0])} x2={X(g.neutra[1][1])} y2={Y(g.neutra[1][0])} />}
        <g className="ju-barras">
          {g.barras.map((x, i) => (
            <circle key={i} data-tracciona={x.tracciona || undefined} cx={X(x.y)} cy={Y(x.x)} r={Math.max(2.5, (x.diametro * e) / 2)} />
          ))}
        </g>
        <text x={X(0)} y={abajo + 16} textAnchor="middle">
          {"D" in g.forma ? `D = ${fmt(g.forma.D, 0)}` : `h = ${fmt(h, 0)}`}
        </text>
        {!("D" in g.forma) && (
          <text x={X(-h / 2) - 6} y={Y(0)} textAnchor="middle" transform={`rotate(-90 ${X(-h / 2) - 6} ${Y(0)})`}>
            b = {fmt(b, 0)}
          </text>
        )}
      </svg>
      <figcaption>{g.neutra ? `En color, lo que comprime. ${traccionan ? "En rojo, las barras que traccionan." : "Ninguna barra tracciona."}` : g.comprimido.length > 2 ? "Toda la sección comprime." : "Toda la sección tracciona."}</figcaption>
    </figure>
  );
}

/** La sección agotada: el hormigón comprimido, las deformaciones y las fuerzas que se equilibran. */
function Agotamiento({ g }: { g: DibujoAgotamiento }) {
  const [W, H] = [460, 214];
  const alto = 150;
  const e = Math.min(alto / g.h, 130 / g.b);
  const [b, h] = [g.b * e, g.h * e];
  const y0 = 30 + (alto - h) / 2;
  const x0 = 20 + (130 - b) / 2;
  const abajo = g.traccion === "inferior";
  /** De la profundidad desde la cara comprimida a la altura en el dibujo. */
  const y = (p: number) => (abajo ? y0 + p * e : y0 + h - p * e);
  const x = Math.min(g.x, g.h);
  const [xD, xF] = [232, 312];
  const escala = 38 / Math.max(g.epsC, g.epsS);
  const barras = (l: { n: number; diametro: number }[], p: number) => {
    const n = l.reduce((t, k) => t + k.n, 0);
    const margen = g.dComp * e;
    const paso = n > 1 ? (b - 2 * margen) / (n - 1) : 0;
    return l.flatMap((k) => Array.from({ length: k.n }, () => k.diametro)).map((d, i) => <circle key={i} cx={n > 1 ? x0 + margen + i * paso : x0 + b / 2} cy={y(p)} r={Math.max(2, (d * e) / 2)} />);
  };
  const flecha = (yy: number, texto: string, que: string, haciaDentro: boolean) => (
    <g data-fuerza={que} key={que}>
      <path d={haciaDentro ? `M${xF + 40} ${yy}H${xF + 4}m6 -4l-6 4l6 4` : `M${xF} ${yy}H${xF + 36}m-6 -4l6 4l-6 4`} />
      <text x={xF + 46} y={yy + 4}>
        {texto}
      </text>
    </g>
  );
  const ficha = `x = ${fmt(g.x, 1)} mm`;
  return (
    <figure className="croquis ju-agotamiento">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Sección agotada: ${ficha}, hormigón al ${fmt(g.epsC, 2)} ‰ y acero al ${fmt(g.epsS, 2)} ‰`}>
        <text x={x0 + b / 2} y={16} textAnchor="middle">
          Sección
        </text>
        <text x={xD} y={16} textAnchor="middle">
          Deformación, ‰
        </text>
        <text x={xF + 40} y={16} textAnchor="middle">
          Fuerzas, kN
        </text>
        <rect className="ju-hormigon" x={x0} y={y0} width={b} height={h} />
        <rect className="ju-comprimido" x={x0} y={Math.min(y(0), y(x))} width={b} height={x * e} />
        <g className="ju-barras">
          {barras(g.barras.compresion, g.dComp)}
          {barras(g.barras.traccion, g.d)}
        </g>
        <line className="ju-neutra" x1={x0 - 6} x2={xD + 44} y1={y(x)} y2={y(x)} />
        <text x={x0 + b + 8} y={y(x) + (abajo ? 14 : -6)}>
          {ficha}
        </text>
        <line className="ju-eje" x1={xD} x2={xD} y1={y0} y2={y0 + h} />
        <path className="ju-deformacion" d={`M${xD} ${y(0)}H${xD - g.epsC * escala}L${xD + g.epsS * escala} ${y(g.d)}H${xD}`} />
        <text x={xD - 4} y={y(0) + (abajo ? -4 : 14)} textAnchor="end">
          {fmt(g.epsC, 2)}
        </text>
        <text x={xD + 4} y={y(g.d) + (abajo ? 16 : -8)}>
          {fmt(g.epsS, 2)}
        </text>
        <g className="ju-fuerzas">
          {flecha(y(g.zc), `${g.Fsc > 0.05 ? "Fc+Fs′" : "Fc"} ${fmt(g.Fc + Math.max(0, g.Fsc), 1)}`, "Fc", true)}
          {flecha(y(g.d), `Fs ${fmt(g.Fs, 1)}`, "Fs", false)}
        </g>
      </svg>
      <figcaption>
        Tracciona la cara {g.traccion}.{g.Fsc > 0.05 ? ` La compresión suma los ${fmt(g.Fsc, 1)} kN del acero de la otra cara.` : ""}
      </figcaption>
    </figure>
  );
}

/** Lo mismo con todos sus textos cambiados. */
function cadaTexto<T>(x: T, f: (s: string) => string): T {
  if (typeof x === "string") return f(x) as T;
  if (Array.isArray(x)) return x.map((y: unknown) => cadaTexto(y, f)) as T;
  if (x && Object.getPrototypeOf(x) === Object.prototype) return Object.fromEntries(Object.entries(x).map(([k, y]) => [k, cadaTexto(y as unknown, f)])) as T;
  return x;
}

/** Lo que se despliega debajo de una fila. */
export function JustificacionFila({ ficha, fila }: { ficha: FichaComprobacion; fila: FilaModulo }) {
  const { proyecto } = useVisor();
  const con = useContext(Justificar);
  const { id, lugar, s, comb, trozo, aprovechamiento } = filaDelWorker(fila);
  const r = usePedido(proyecto.cliente, con ? { tipo: "justificacion", ...con, clave: ficha.clave, fila: { id, ...(lugar !== undefined ? { lugar } : {}), ...(s !== undefined ? { s } : {}), ...(comb !== undefined ? { comb } : {}), ...(trozo !== undefined ? { trozo } : {}), aprovechamiento } } : null);
  const caras = nombresCaras(ficha);
  // En un muro, las caras con el nombre que llevan en su ficha
  const j = useMemo(() => r.datos && cadaTexto(r.datos, (x) => conNombresDeCaras(x, caras)), [r.datos, caras.izquierda, caras.derecha]); // eslint-disable-line react-hooks/exhaustive-deps -- por su contenido
  const u = fila.aprovechamiento;
  return (
    <div className="ju" data-justificacion={id} aria-busy={r.cargando || undefined}>
      {(fila.valor || fila.limite) && (
        <p className="ju-resumen">
          {fila.valor && (
            <span>
              Valor <b>{fila.valor}</b>
            </span>
          )}
          {fila.limite && (
            <span>
              Límite <b>{fila.limite}</b>
            </span>
          )}
          {u !== null && !fila.informativa && (
            <span data-estado={fila.estado}>
              Aprovechado <b>{fmt(100 * u, 1)} %</b>
            </span>
          )}
          {j?.limita && <span>Limita {j.limita}</span>}
        </p>
      )}
      {r.diagnosticos?.map((d, i) => (
        <p key={i} className="msj warn">
          {textoApp(d.mensaje)}
        </p>
      ))}
      {con && !j && !r.diagnosticos && <p className="ju-nota">Desarrollando…</p>}
      {j?.solicitacion && <Desglose s={j.solicitacion} />}
      {j?.bloques.map((b, i) => <Bloque key={i} b={b} />)}
      {!con && <p className="ju-nota">El desarrollo sale con el armado y la sección que tiene la pieza en la obra, cuando acaba de comprobarse.</p>}
      {j?.sinDesarrollo && <p className="ju-nota">El desarrollo paso a paso de esta comprobación todavía no está hecho.</p>}
    </div>
  );
}
