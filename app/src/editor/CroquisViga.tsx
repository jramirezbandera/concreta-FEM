/**
 * La sección de una viga en su ficha: a escala, con sus medidas y los forjados que le llegan a cada
 * lado, para ver de un vistazo cuánto cuelga o cuánto sube. Y los dos datos que se eligen sobre un
 * dibujo: hacia dónde sale su canto (descolgada o peraltada; en madera y acero, con el forjado encima o
 * enrasado) y dónde va su eje en el cálculo. Unas viguetas se dibujan como viguetas, no como una losa.
 *
 * Lo dibujado sale de `croquisViga`, con la misma función que el compilador para su cara superior.
 */
import type { Seccion } from "../../../src/compilador/fisico.ts";
import { vueloCanto, type CroquisViga, type LadoCroquisViga } from "../../../src/editor/ficha.ts";
import { formaSeccion } from "../../../src/secciones/forma.ts";
import { Grupo } from "../componentes/Grupo.tsx";
import { Rotura, useLetra } from "./CroquisForjado.tsx";

/** m → cm, con un decimal si lo tiene. */
const cm = (v: number) => String(Math.round(v * 1000) / 10).replace(".", ",");
/** Las medidas de un perfil, en mm, como en su catálogo. */
const mm = (v: number) => String(Math.round(v * 1000));

const W = 300;
/** Donde el dibujo corta los forjados, a cada lado del eje de la viga. */
const CORTE = 104;
const XC = W / 2;

const esPerfil = (s: Seccion) => s.forma === "I" || s.forma === "perfil";

/** Lo que dice el dibujo, en una frase. */
function textoPosicion(c: CroquisViga): string {
  const v = vueloCanto(c);
  if (!v) return "No le llega ningún forjado en su planta.";
  if (c.bajo) return `${c.lados.some((l) => l?.viguetas) ? "Las viguetas apoyan" : "El forjado apoya"} encima de la viga.`;
  if (c.lados.some((l) => l?.viguetas?.madera && !l.viguetas.paralelas)) return "Enrasada: las viguetas se cuelgan de sus costados, con estribos.";
  if (v.sube > 0 && v.cuelga > 0) return `Sube ${cm(v.sube)} cm sobre el forjado y cuelga ${cm(v.cuelga)} cm.`;
  if (v.sube > 0) return `Peraltada: sube ${cm(v.sube)} cm sobre el forjado.`;
  if (v.cuelga > 0) return `Descolgada: cuelga ${cm(v.cuelga)} cm bajo el forjado.`;
  return "Plana: queda dentro del canto del forjado.";
}

/** Lo que llega a un lado, en una frase: «C2, viguetas de 10 × 20 cm cada 60 (inclinado)». */
const textoLado = (l: LadoCroquisViga) => `${l.id}, ${l.viguetas ? `viguetas de ${cm(l.viguetas.b)} × ${cm(l.canto)} cm cada ${cm(l.viguetas.intereje)}` : `canto ${cm(l.canto)} cm`}${l.inclinado ? " (inclinado)" : ""}`;

/**
 * Las viguetas de madera que llegan a un lado: a lo largo del dibujo si apoyan en la viga (hasta su eje si van
 * encima; hasta su cara, con el estribo, si van enrasadas) y en sección si van paralelas a ella.
 */
function Viguetas({ l, lado, xCara, encima, Y, k }: { l: LadoCroquisViga; lado: 1 | -1; xCara: number; encima: boolean; Y: (z: number) => number; k: number }) {
  const { b, intereje, paralelas } = l.viguetas!;
  const [y0, y1] = [Y(l.desnivel), Y(l.desnivel - l.canto)];
  if (paralelas) {
    // La primera, a su intereje si cabe
    const d = Math.min(intereje * k, CORTE - (b * k) / 2 - 2);
    return <rect x={XC + lado * d - (b * k) / 2} y={y0} width={b * k} height={y1 - y0} className="cq-madera" />;
  }
  const [a, z] = lado < 0 ? [XC - CORTE, encima ? XC : xCara] : [encima ? XC : xCara, XC + CORTE];
  return (
    <g>
      <rect x={a} y={y0} width={z - a} height={y1 - y0} className="cq-madera" />
      <path d={[0.3, 0.55, 0.78].map((q) => `M${a + 3} ${y0 + q * (y1 - y0)}H${z - 3}`).join("")} className="cq-veta" />
      {!encima && <path d={`M${xCara + lado * 14} ${y0 + (y1 - y0) * 0.45}V${y1 + 2}H${xCara + lado}V${y0 + 2}`} className="cq-estribo" />}
      <Rotura x={XC + lado * CORTE} y0={y0} y1={y1} />
    </g>
  );
}

/** Un trozo del forjado que llega a la viga, hasta donde se corta. */
function Forjado({ l, x0, x1, Y }: { l: LadoCroquisViga; x0: number; x1: number; Y: (z: number) => number }) {
  const [a, b] = [Y(l.desnivel), Y(l.desnivel - l.canto)];
  const capa = l.capa !== undefined && l.capa < l.canto ? Y(l.desnivel - l.capa) : null;
  const corte = x0 < XC ? x0 : x1;
  return (
    <g>
      {capa !== null && <rect x={x0} y={capa} width={x1 - x0} height={b - capa} className="cq-caseton" data-perdido stroke="none" />}
      <g className="cq-hormigon">
        <rect x={x0} y={a} width={x1 - x0} height={(capa ?? b) - a} stroke="none" />
        <path d={`M${x0} ${a}H${x1}M${x0} ${b}H${x1}${capa !== null ? `M${x0} ${capa}H${x1}` : ""}`} fill="none" />
      </g>
      <Rotura x={corte} y0={a} y1={b} />
    </g>
  );
}

/** Una cota vertical con su texto en horizontal, hacia `lado`. */
function CotaV({ x, a, b, texto, lado }: { x: number; a: number; b: number; texto: string; lado: 1 | -1 }) {
  return (
    <g className="cq-cota">
      <path d={`M${x} ${a}V${b}M${x - 3} ${a}h6M${x - 3} ${b}h6`} />
      <text x={x + 7 * lado} y={(a + b) / 2 + 4} textAnchor={lado > 0 ? "start" : "end"}>
        {texto}
      </text>
    </g>
  );
}

export function SeccionViga({ c }: { c: CroquisViga }) {
  const [svg, letra] = useLetra(W);
  const forma = c.seccion && formaSeccion(c.seccion);
  if (!c.seccion || !forma || forma.sinForma) return c.seccion ? <p className="v5-ayuda">La sección {c.seccion.id} sólo tiene propiedades, sin una forma que dibujar.</p> : null;
  const { b, h } = forma;
  const lados = c.lados.filter((l) => l !== null);
  const zs = [c.cara, c.cara - h, 0, ...lados.flatMap((l) => [l.desnivel, l.desnivel - l.canto])];
  const [z0, z1] = [Math.min(...zs), Math.max(...zs)];
  const k = Math.min(104 / Math.max(z1 - z0, 0.05), 110 / b);
  const arriba = 20;
  const Y = (z: number) => arriba + (z1 - z) * k;
  const [xi, xd] = [XC - (b * k) / 2, XC + (b * k) / 2];
  const H = Y(z0) + 26;
  const ruta = (p: readonly (readonly [number, number])[]) => `M${p.map(([v, u]) => `${(XC + v * k).toFixed(1)} ${Y(c.cara - h / 2 + u).toFixed(1)}`).join("L")}Z`;
  const medida = esPerfil(c.seccion) ? mm : cm;
  const redonda = c.seccion.forma === "circular" || (c.seccion.forma === "perfil" && c.seccion.serie === "CHS");
  const v = vueloCanto(c);
  // Lo que cuelga o sube, junto a la viga, en el lado del forjado del que se mide; el canto, al otro
  const lado = c.lados[0] ? -1 : 1;
  const delLado = c.lados[0] ?? c.lados[1];
  const xCota = lado < 0 ? xi - 9 : xd + 9;
  return (
    <figure className="croquis croquis-viga">
      <svg ref={svg} style={letra} viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={`Sección de la viga: ${medida(b)} × ${medida(h)}. ${textoPosicion(c)}`}>
        <line x1={6} y1={Y(0)} x2={W - 6} y2={Y(0)} className="cq-eje" />
        <text x={6} y={Y(0) - 5} className="cq-guia-texto">
          {c.planta}
        </text>
        {([0, 1] as const).map((i) => {
          const l = c.lados[i];
          if (!l) return null;
          if (l.viguetas?.madera) return <Viguetas key={i} l={l} lado={i ? 1 : -1} xCara={i ? xd : xi} encima={c.bajo} Y={Y} k={k} />;
          return <Forjado key={i} l={l} x0={i ? (c.bajo ? XC : xd) : XC - CORTE} x1={i ? XC + CORTE : c.bajo ? XC : xi} Y={Y} />;
        })}
        <path d={ruta(forma.poligono) + (forma.hueco ? ruta(forma.hueco) : "")} fillRule="evenodd" className="cq-viga" />
        {delLado && v && !c.bajo && v.cuelga > 0 && <CotaV x={xCota} a={Y(delLado.desnivel - delLado.canto)} b={Y(c.cara - h)} texto={`cuelga ${cm(v.cuelga)}`} lado={lado} />}
        {delLado && v && v.sube > 0 && <CotaV x={xCota} a={Y(c.cara)} b={Y(delLado.desnivel)} texto={`sube ${cm(v.sube)}`} lado={lado} />}
        {!redonda && (
          <g className="cq-cota">
            <path d={`M${XC - lado * 122} ${Y(c.cara)}V${Y(c.cara - h)}m-3 0h6M${XC - lado * 122 - 3} ${Y(c.cara)}h6`} />
            <text x={XC - lado * 122 - lado * 7} y={(Y(c.cara) + Y(c.cara - h)) / 2} textAnchor="middle" transform={`rotate(-90 ${XC - lado * 122 - lado * 7} ${(Y(c.cara) + Y(c.cara - h)) / 2})`} dy={lado < 0 ? 8 : 0}>
              h {medida(h)}
            </text>
          </g>
        )}
        <g className="cq-cota">
          <path d={`M${xi} ${Y(c.cara - h) + 8}H${xd}M${xi} ${Y(c.cara - h) + 5}v6M${xd} ${Y(c.cara - h) + 5}v6`} />
          <text x={XC} y={Y(c.cara - h) + 21} textAnchor="middle">
            {redonda ? "Ø" : "b"} {medida(b)}
          </text>
        </g>
      </svg>
      <figcaption>
        {textoPosicion(c)}
        {lados.length > 0 && ` ${[...new Map(lados.map((l) => [l.id, textoLado(l)])).values()].join("; ")}.`}
      </figcaption>
    </figure>
  );
}

/** Una viga con un forjado a los dos lados: hacia dónde sale lo que le sobra de canto. */
export function VigaMini({ peraltada, eje, encima }: { peraltada: boolean; eje?: "forjado" | "centro"; /** El forjado, apoyado sobre ella. */ encima?: boolean }) {
  // El forjado, de 8 de canto y la viga, de 30: con la cara de arriba común o con la de abajo
  const y = peraltada ? 24 : 3;
  const viga = encima ? 11 : peraltada ? 2 : 3;
  const alto = encima ? 22 : 30;
  const yEje = eje === "centro" ? viga + alto / 2 : y;
  return (
    <svg className="viga-mini" viewBox="0 0 64 35" width={64} height={35} aria-hidden="true">
      <rect x={2} y={y} width={60} height={8} className="vm-forjado" />
      <path d={`M2 ${y}h60M2 ${y + 8}h60`} className="vm-linea" />
      <rect x={24} y={viga} width={16} height={alto} className="vm-viga" />
      {eje && (
        <g className="vm-eje">
          <path d={`M12 ${yEje}h40`} />
          <circle cx={32} cy={yEje} r={2.75} />
        </g>
      )}
    </svg>
  );
}

/** Descolgada o peraltada, como tarjetas. */
export function OpcionesPosicion({ peraltada, onCambio }: { peraltada: boolean; onCambio: (peraltada: boolean) => void }) {
  return (
    <>
      <Grupo rol="radiogroup" etiqueta="Posición" className="v5-simbolos">
        {([false, true] as const).map((p) => (
          <button key={String(p)} type="button" role="radio" aria-checked={peraltada === p} data-clave={peraltada === p ? "posicion" : undefined} onClick={() => p !== peraltada && onCambio(p)}>
            <VigaMini peraltada={p} />
            {p ? "Peraltada" : "Descolgada"}
          </button>
        ))}
      </Grupo>
      <p className="v5-ayuda">{peraltada ? "Su cara de abajo va enrasada con la del forjado; lo que le sobra de canto sube por encima." : "Su cara de arriba va enrasada con la del forjado; lo que le sobra de canto cuelga por debajo."}</p>
    </>
  );
}

interface PropsDato {
  c: CroquisViga;
  escribir: (clave: string, valor: string) => void;
  error?: string;
}

/** En madera y en acero: el forjado apoya encima de la viga o va enrasado con ella. */
function PosicionBajo({ c, escribir, error }: PropsDato) {
  const viguetas = c.lados.some((l) => l?.viguetas);
  return (
    <div className="v5-vinculo">
      <Grupo rol="radiogroup" etiqueta="Posición" className="v5-simbolos">
        {([true, false] as const).map((b) => (
          <button key={String(b)} type="button" role="radio" aria-checked={c.bajo === b} data-clave={c.bajo === b ? "posicion" : undefined} onClick={() => b !== c.bajo && escribir("posicion", b ? "bajo-forjado" : c.madera ? "descolgada" : "")}>
            <VigaMini peraltada={false} encima={b} />
            {b ? "Forjado encima" : "Enrasada"}
          </button>
        ))}
      </Grupo>
      {error && <p className="error">{error}</p>}
      <p className="v5-ayuda">
        {!c.lados.some((l) => l) ? "No le llega ningún forjado: da lo mismo una que otra." : c.bajo ? `${viguetas ? "Las viguetas apoyan" : "El forjado apoya"} sobre la viga, que baja su canto.` : `La cara de arriba de la viga, a la altura de la del forjado${viguetas ? "; las viguetas que llegan a ella se cuelgan de sus costados con estribos" : ""}.`}
      </p>
    </div>
  );
}

/** La posición de la viga (la celda `posicion`; la descolgada, vacía). */
export function PosicionViga(p: PropsDato) {
  return p.c.admiteBajo ? <PosicionBajo {...p} /> : <PosicionHormigon {...p} />;
}

function PosicionHormigon({ c, escribir, error }: PropsDato) {
  const v = vueloCanto(c);
  return (
    <div className="v5-vinculo">
      {c.admitePeraltada || c.peraltada ? (
        <OpcionesPosicion peraltada={c.peraltada} onCambio={(p) => escribir("posicion", p ? "peraltada" : "")} />
      ) : (
        <p className="v5-ayuda">Con su cara de arriba enrasada con la del forjado. Peraltada sólo puede ir una viga rectangular de hormigón junto a forjados horizontales.</p>
      )}
      {error && <p className="error">{error}</p>}
      {c.admitePeraltada && v && v.sube === 0 && v.cuelga === 0 && <p className="v5-ayuda">Esta no tiene más canto que el forjado: da lo mismo una que otra.</p>}
      {c.peraltada && v && v.sube > 0 && <p className="v5-ayuda">El forjado cuelga de ella: en Comprobación, los cercos que suben su carga se suman a los del cortante.</p>}
    </div>
  );
}

/** Dónde va el eje de cálculo (la celda `insercion`; en el forjado, vacía). */
export function EjeViga({ c, escribir, error }: PropsDato) {
  return (
    <div className="v5-vinculo">
      <p className="v5-ayuda">No mueve la viga: es una hipótesis del cálculo.</p>
      <Grupo rol="radiogroup" etiqueta="Eje de cálculo" className="v5-simbolos">
        {([false, true] as const).map((centro) => (
          <button key={String(centro)} type="button" role="radio" aria-checked={c.ejeEnCentro === centro} data-clave={c.ejeEnCentro === centro ? "insercion" : undefined} onClick={() => centro !== c.ejeEnCentro && escribir("insercion", centro ? "superior" : "")}>
            <VigaMini peraltada={c.peraltada} eje={centro ? "centro" : "forjado"} />
            {centro ? "En su centro" : "En el forjado"}
          </button>
        ))}
      </Grupo>
      {error && <p className="error">{error}</p>}
      <p className="v5-ayuda">
        {c.ejeEnCentro
          ? "La viga y el forjado trabajan juntos, como una T. Con diafragma rígido en la planta sale más rígida de lo que es, y el cálculo avisa."
          : "Lo normal: la viga se calcula con su propio canto, sin contar la ayuda del forjado."}
      </p>
    </div>
  );
}
