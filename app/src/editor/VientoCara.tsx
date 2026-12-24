/**
 * El viento de una cara, faldón o fachada, en su ficha (fase VC, `docs/fem3d/viento-cubiertas.md` §8): un sentido cada
 * vez, con sus zonas dibujadas (letra y kN/m²), la cuenta que las da y el coeficiente a mano si se quiere otro. Lo que
 * llega a cada pieza se ve en Cargas, en el caso de viento. Encima (VC3, §9), si el faldón es un porche y los grandes
 * huecos de la fachada.
 */
import { useState } from "react";
import type { Vec2 } from "../../../src/compilador/fisico.ts";
import { cpeNeto, SENTIDOS, type CaraViento, type Sentido } from "../../../src/compilador/vientoCaras.ts";
import type { VientoCalculado } from "../../../src/compilador/viento.ts";
import { leerNumero } from "../../../src/editor/celdas.ts";
import { Grupo } from "../componentes/Grupo.tsx";
import { Plegado } from "../componentes/Plegado.tsx";
import { useVisor } from "../contexto.ts";
import { fmt } from "../fmt.ts";
import { usePedido } from "../sesion/usePedido.ts";
import { textoApp } from "../fmt.ts";
import { useLetra } from "./CroquisForjado.tsx";
import { Decisiones } from "./Decisiones.tsx";

const W = 262;
const M = 18;
const ALTO_MAX = 200;
const signo = (s: string) => s.replace("-", "−");
type Escribir = { fila: Readonly<Record<string, string>>; escribir: (clave: string, valor: string) => void };

/** Si el faldón cierra un edificio o es un porche y, en éste, cuánto hay cerrado debajo. */
export function PorcheFaldon({ fila, escribir }: Escribir) {
  const porche = /^s[ií]$/i.test((fila.abierta ?? "").trim());
  return (
    <>
      <div className="viento-cara">
        <Grupo rol="radiogroup" etiqueta="Qué cubre" className="seg">
          <button type="button" role="radio" aria-checked={!porche} data-on={!porche} title="Cubre un edificio cerrado: el viento le da por encima, y a las paredes, en sus fachadas" onClick={() => porche && escribir("abierta", "")}>
            Edificio cerrado
          </button>
          <button type="button" role="radio" aria-checked={porche} data-on={porche} title="Un porche o una marquesina, abierto por dos lados o más: el viento le da por encima y por debajo, y no lleva fachadas" onClick={() => !porche && escribir("abierta", "sí")}>
            Porche
          </button>
        </Grupo>
      </div>
      {porche && (
        <div className="viento-mano">
          <EntradaNumero etiqueta="Cerrado debajo, de 0 a 1" valor={fila.obstruccion ?? ""} vacio="lo más desfavorable" min={0} max={1} title="La parte del paso del viento por debajo del porche que está cerrada: 0, nada; 1, todo (la pared de la casa detrás, mercancía, coches). Sin escribirla, el programa toma lo más desfavorable" onCambio={(v) => escribir("obstruccion", v)} />
        </div>
      )}
    </>
  );
}

/** Los m² de portones y frentes que pueden estar abiertos en una fachada. */
export function HuecosFachada({ fila, escribir }: Escribir) {
  return (
    <div className="viento-mano">
      <EntradaNumero etiqueta="Grandes huecos, m²" valor={fila.huecos ?? ""} vacio="ninguno" max={1e4} min={0} title="Los portones y frentes que pueden estar abiertos con el viento. Con ellos entra presión en el edificio, y los casos van con ella y sin ella. Las ventanas y puertas corrientes no cuentan" onCambio={(v) => escribir("huecos", v)} />
    </div>
  );
}

/** El viento de un forjado inclinado, plegado: el programa lo pone y aquí se ve de dónde sale. */
export function VientoForjado({ id }: { id: string }) {
  const { proyecto } = useVisor();
  const d = usePedido(proyecto.cliente, { tipo: "viento" }).datos;
  const cara = d?.definido ? d.viento?.caras?.caras.find((c) => c.id === id) : undefined;
  const qs = cara ? cara.casos.flatMap((k) => k.zonas.map((z) => cpeNeto(z, k) * cara.qe)) : [];
  return (
    <Plegado titulo="Viento" valor={!d ? "…" : !d.definido ? "sin viento del programa" : cara ? `de ${fmt(Math.min(...qs), 2)} a ${fmt(Math.max(...qs), 2)} kN/m²` : "no recibe"}>
      <VientoCara id={id} fila={{}} />
    </Plegado>
  );
}

/** Sin `escribir`, en un forjado: sin coeficientes a mano. */
export function VientoCara({ id, fila, escribir }: { id: string; fila: Readonly<Record<string, string>>; escribir?: (clave: string, valor: string) => void }) {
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
        {escribir ? (
          <CoeficienteAMano sentido={sentido} fila={fila} escribir={escribir} todos />
        ) : (
          !d.errores.length && <p className="nota">No recibe viento como cubierta: baja hasta la planta de debajo, tiene otro forjado encima, menos de 5° de pendiente o queda bajo la rasante. Con menos de 5° la norma admite no contar la succión (DB SE-AE, 3.3.4); si el forjado es ligero, póngala a mano en un caso de viento.</p>
        )}
      </>
    );
  // Los casos que dan lo mismo en esta cara, juntos: en una fachada, todos los de un sentido
  const suyas: { v: (typeof caras.variantes)[number]; i: number; casos: string[]; clave: string }[] = [];
  caras.variantes.forEach((v, i) => {
    if (v.sentido !== sentido) return;
    const k = cara.casos[i]!;
    const clave = JSON.stringify([k.tabla, k.cpi ?? 0, k.zonas.map((z) => [z.zona, z.cpe10, z.cpe1])]);
    const ya = suyas.find((x) => x.clave === clave);
    if (ya) ya.casos.push(...v.casos);
    else suyas.push({ v, i, clave, casos: [...v.casos] });
  });
  const elegida = suyas[Math.min(n, suyas.length - 1)]!;
  const caso = cara.casos[elegida.i]!;
  const media = caso.zonas.reduce((s, z) => s + z.cpe10 * z.area, 0);
  const que = [
    cara.abierta ? (media === 0 ? "sin viento en este faldón" : media < 0 ? "hacia arriba" : "hacia abajo") : `con ${caso.zonas.some((z) => z.cpe10 > 0) || !caso.zonas.some((z) => z.cpe10 < 0) ? "presión" : "succión"} en esta cara`,
    caso.cpi && "con el viento dentro",
    cara.abierta && media !== 0 && (caso.tabla.includes("d/4") ? "con la resultante a un cuarto del borde de barlovento" : caso.tabla.includes("un solo") && "sólo en este faldón"),
  ].filter(Boolean);
  const conArea = caso.zonas.some((z) => z.cpe1 !== z.cpe10);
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
        {suyas.length > 1 ? `: ${que.join(", ")}` : ""}
      </p>
      <CasoDeCara cara={cara} caso={caso} sentido={sentido} qb={d.viento!.qb} />
      <Decisiones ds={cara.decisiones} />
      {escribir && <CoeficienteAMano sentido={sentido} fila={fila} escribir={escribir} />}
      {conArea && <PorPieza cara={cara} />}
    </>
  );
}

/** Un caso en una cara: sus zonas dibujadas, la tabla de coeficientes y la cuenta. */
export function CasoDeCara({ cara, caso, sentido, qb }: { cara: CaraViento; caso: CaraViento["casos"][number]; sentido: Sentido; qb: number }) {
  // Un porche y lo escrito a mano no dependen del área de la pieza
  const conArea = caso.zonas.some((z) => z.cpe1 !== z.cpe10);
  return (
    <>
      <Zonas cara={cara} caso={caso} sentido={sentido} />
      <table className="tb viento-zonas">
        <thead>
          <tr>
            <th title="La letra de la zona en la figura del anejo D del DB SE-AE">Zona</th>
            <th title={cara.abierta ? "Lo que suman las dos caras del tablero: positivo, hacia abajo" : cara.forjado ? "Coeficiente de presión exterior, con el área que recoge este forjado" : "Coeficiente de presión exterior de una pieza que recoge 10 m² o más"}>{conArea ? "cpe 10" : cara.abierta ? "cp" : "cpe"}</th>
            <th title={caso.cpi ? "qe · (cpe − cpi)" : "qe · cpe. Positiva, empuja contra la cara; negativa, tira de ella"}>kN/m²</th>
            {conArea && <th title="El de una pieza que recoge 1 m² o menos. Entre los dos, cada pieza lleva el de su área">cpe 1</th>}
            {conArea && <th title="Con 1 m² o menos">kN/m²</th>}
          </tr>
        </thead>
        <tbody>
          {caso.zonas.map((z) => (
            <tr key={z.zona}>
              <td style={{ textAlign: "left" }} title={`${fmt(z.area, 1)} m²`}>
                {z.zona}
              </td>
              <td>{fmt(z.cpe10, 2)}</td>
              <td>{fmt(cpeNeto(z, caso) * cara.qe, 2)}</td>
              {conArea && <td>{fmt(z.cpe1, 2)}</td>}
              {conArea && <td>{fmt(cpeNeto(z, caso, "cpe1") * cara.qe, 2)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="nota">
        qe = qb · ce = {fmt(qb, 2)} · {fmt(cara.ce, 2)} = {fmt(cara.qe, 2)} kN/m², a {fmt(cara.h, 2)} m de altura{caso.aMano ? "" : `. Tabla ${caso.tabla}`}.{caso.cpi ? ` Con los huecos abiertos, dentro hay ${caso.cpi > 0 ? "presión" : "succión"}: cpi = ${fmt(caso.cpi, 2)}, que se resta.` : ""} En total, {resultante(caso.F)}.
      </p>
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
  return <EntradaNumero etiqueta={`Coeficiente a mano, ${signo(sentido)}`} valor={valor} vacio="el de la norma" min={-5} max={5} title="El coeficiente de toda la cara con el viento en este sentido, en lugar del de la norma. Positivo empuja contra la cara; negativo tira de ella. Queda escrito en el informe" onCambio={onCambio} />;
}

function EntradaNumero({ etiqueta, valor, vacio, min, max, title, onCambio }: { etiqueta: string; valor: string; vacio: string; min: number; max: number; title: string; onCambio: (v: string) => void }) {
  const [t, setT] = useState<string | null>(null);
  const v = t ?? valor;
  const x = v.trim() === "" ? null : leerNumero(v);
  const mal = typeof x === "string" || (x !== null && (x < min || x > max));
  const dejar = () => {
    if (t !== null && !mal && t.trim() !== valor.trim()) onCambio(t.trim());
    setT(null);
  };
  return (
    <label className="campo" title={title}>
      <span>{etiqueta}</span>
      <input className="sel" inputMode="decimal" value={v} placeholder={vacio} aria-invalid={mal || undefined} onChange={(e) => setT(e.target.value)} onBlur={dejar} onKeyDown={(e) => (e.key === "Enter" ? dejar() : e.key === "Escape" ? (e.stopPropagation(), setT(null)) : null)} />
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
function Zonas({ cara, caso, sentido }: { cara: CaraViento; caso: CaraViento["casos"][number]; sentido: Sentido }) {
  const [svg, letra] = useLetra(W);
  const zonas = caso.zonas.map((z) => ({ ...z, q: cpeNeto(z, caso) * cara.qe }));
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
      <svg ref={svg} style={letra} viewBox={`0 0 ${W} ${H.toFixed(1)}`} width={W} height={H} role="img" aria-label={`Zonas del viento: ${zonas.map((z) => `${z.zona} ${fmt(z.q, 2)} kN/m²`).join(", ")}`}>
        {zonas.map((z) => z.contornos.map((c, i) => <path key={`${z.zona}${i}`} className={Math.abs(z.q) < 1e-9 ? "cq-losa" : z.q > 0 ? "cq-viento-p" : "cq-viento-s"} d={`M${c.map((q) => P(q).map((v) => v.toFixed(1)).join(" ")).join("L")}Z`} />))}
        {zonas.map((z) =>
          z.contornos.map((c, i) => {
            const [a, b] = [P([Math.min(...c.map((q) => q[0])), Math.min(...c.map((q) => q[1]))]), P([Math.max(...c.map((q) => q[0])), Math.max(...c.map((q) => q[1]))])];
            const [ancho, alto] = [b[0] - a[0], a[1] - b[1]];
            const largo = `${z.zona} ${fmt(z.q, 2)}`;
            const texto = ancho > 7 * largo.length + 6 && alto > 13 ? largo : ancho > 7 * z.zona.length + 2 && alto > 9 ? z.zona : "";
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
      <figcaption>{cara.tipo === "faldon" ? "En planta. " : "De frente. "}{cara.abierta ? "En rojo, hacia abajo; en azul, hacia arriba. En kN/m²." : `En rojo, presión; en azul, succión. En kN/m²${cara.forjado ? "" : ", con 10 m² o más"}.`}</figcaption>
    </figure>
  );
}

/** Las caras con su viento, para la ficha de las acciones. */
export function TablaCaras({ v }: { v: VientoCalculado }) {
  const c = v.caras;
  if (!c) return null;
  const rango = (x: CaraViento, s: Sentido) => {
    const qs = c.variantes.flatMap((va, i) => (va.sentido === s ? x.casos[i]!.zonas.map((z) => cpeNeto(z, x.casos[i]!) * x.qe) : []));
    const [a, b] = [Math.min(...qs), Math.max(...qs)];
    const mano = c.variantes.some((va, i) => va.sentido === s && x.casos[i]!.aMano);
    return `${fmt(a, 2)}${b - a > 0.005 ? ` a ${fmt(b, 2)}` : ""}${mano ? "*" : ""}`;
  };
  return (
    <>
      <h4 className="acc-titulo">{[c.caras.some((x) => x.tipo === "faldon") && "Cubierta", c.caras.some((x) => x.tipo === "fachada") && "fachadas"].filter(Boolean).join(" y ").replace(/^f/, "F")}, en kN/m²</h4>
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
        {c.caras.some((x) => x.casos.some((k) => k.aMano)) ? "* Coeficiente a mano. " : ""}
        {c.caras.some((x) => x.casos.some((k) => k.cpi)) ? "Con los grandes huecos abiertos y cerrados." : c.caras.some((x) => !x.abierta) ? "Edificio cerrado" + (c.caras.some((x) => x.tipo === "fachada") ? ": si tiene grandes huecos, escríbalos en sus fachadas." : ", sin presión dentro.") : ""}
        {c.caras.some((x) => x.abierta) ? " En los porches, lo que suman las dos caras: positivo, hacia abajo." : ""}
      </p>
    </>
  );
}
