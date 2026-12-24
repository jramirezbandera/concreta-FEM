/**
 * Los dibujos con que se elige un forjado (Propiedades y la plantilla de la herramienta): el tipo como
 * tarjetas, y dónde queda respecto a la cota de su planta. La sección acotada es de `CroquisForjado.tsx`.
 */
import type { ReactNode } from "react";
import type { TipoForjado, TipologiaVigueta } from "../../../src/editor/tablas.ts";
import { Grupo } from "../componentes/Grupo.tsx";
import { fmt } from "../fmt.ts";
import { useLetra } from "./CroquisForjado.tsx";

type P = readonly [number, number];
/** La cara de arriba de una losa en perspectiva: el punto a (u, v) de sus dos lados. */
const cara = (u: number, v: number): P => [4 + 30 * u + 26 * v, 15 - 11 * u + 11 * v];
const linea = (a: P, b: P) => `M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}`;
const TERCIOS = [0.2, 0.4, 0.6, 0.8];

/** Una losa en perspectiva con lo que lleva dentro: nada, nervios en cruz o viguetas en una dirección. */
export function LosaMini({ tipo }: { tipo: TipoForjado }) {
  const [a, b, c, d] = [cara(0, 0), cara(1, 0), cara(1, 1), cara(0, 1)];
  const canto = 6;
  const pts = (...q: P[]) => q.map((x) => x.map((n) => n.toFixed(1)).join(",")).join(" ");
  const abajo = ([x, y]: P): P => [x, y + canto];
  return (
    <svg className="losa-mini" viewBox="0 0 64 34" width={64} height={34} aria-hidden="true">
      <polygon points={pts(a, d, abajo(d), abajo(a))} className="lm-lado" />
      <polygon points={pts(d, c, abajo(c), abajo(d))} className="lm-lado" />
      <polygon points={pts(a, b, c, d)} className="lm-cara" />
      {(tipo === "reticular" || tipo === "unidireccional") && <path d={TERCIOS.map((t) => linea(cara(0, t), cara(1, t))).join("")} className="lm-nervio" />}
      {tipo === "reticular" && <path d={TERCIOS.map((t) => linea(cara(t, 0), cara(t, 1))).join("")} className="lm-nervio" />}
    </svg>
  );
}

const TIPOS: readonly { tipo: TipoForjado; nombre: string; que: string }[] = [
  { tipo: "maciza", nombre: "Maciza", que: "Losa maciza: hormigón en todo el canto" },
  { tipo: "reticular", nombre: "Reticular", que: "Reticular: nervios en las dos direcciones con casetones, y ábacos en los pilares" },
  { tipo: "unidireccional", nombre: "Unidirecc.", que: "Unidireccional: viguetas en una dirección con bovedillas" },
];

/** El tipo de un forjado, en tarjetas. */
export function TiposForjado({ valor, onCambio }: { valor: TipoForjado; onCambio: (t: TipoForjado) => void }) {
  return (
    <Grupo rol="radiogroup" etiqueta="Tipo de forjado" className="v5-simbolos tipos-forjado">
      {TIPOS.map((t) => (
        <button key={t.tipo} type="button" role="radio" aria-checked={valor === t.tipo} title={t.que} onClick={() => valor !== t.tipo && onCambio(t.tipo)}>
          <LosaMini tipo={t.tipo} />
          {t.nombre}
        </button>
      ))}
    </Grupo>
  );
}

/** La sección de un forjado de viguetas en pequeño: dos viguetas con lo que llevan entre ellas y encima. */
function ViguetaMini({ tipo }: { tipo: TipologiaVigueta }) {
  const I = (x: number) => `M${x - 5} 12h10M${x - 5} 28h10M${x} 12v16`;
  return (
    <svg className="losa-mini" viewBox="0 0 64 34" width={64} height={34} aria-hidden="true">
      {tipo === "hormigon" && <path d="M2 6h60v6H52v16h-6V12H18v16h-6V12H2z" className="lm-lado" />}
      {tipo === "metalica" && (
        <>
          <path d="M2 6h60v5H2z" className="lm-lado" />
          <path d={I(15) + I(49)} className="lm-perfil" />
        </>
      )}
      {tipo === "chapa" && (
        <>
          <path d="M2 7h60v10h-8l-4 9H38l-4-9h-4l-4 9H14l-4-9H2z" className="lm-lado" />
          <path d="M2 17h8l4 9h12l4-9h4l4 9h12l4-9h8" className="lm-perfil" />
        </>
      )}
      {tipo === "madera" && (
        <>
          <path d="M2 6h60v4H2z" className="lm-cara" />
          <path d="M11 10h8v18h-8zM45 10h8v18h-8z" className="lm-madera" />
        </>
      )}
    </svg>
  );
}

const TIPOLOGIAS: readonly { tipo: TipologiaVigueta; nombre: string; que: string }[] = [
  { tipo: "hormigon", nombre: "Hormigón", que: "Viguetas de hormigón: por el nervio, la bovedilla y la capa; la sección en T la saca el programa" },
  { tipo: "metalica", nombre: "Metálicas", que: "Viguetas metálicas: por su perfil, con la capa de hormigón que lleven encima" },
  { tipo: "chapa", nombre: "Chapa", que: "Losa sobre chapa colaborante: por el perfil de la chapa y el canto del forjado" },
  { tipo: "madera", nombre: "Madera", que: "Viguetas de madera: por su escuadría, sin bovedillas" },
];

/** De qué son las viguetas de un unidireccional, en tarjetas. */
export function TipologiasVigueta({ valor, onCambio }: { valor: TipologiaVigueta | null; onCambio: (t: TipologiaVigueta) => void }) {
  return (
    <Grupo rol="radiogroup" etiqueta="De qué es" className="v5-simbolos tipos-forjado de-dos">
      {TIPOLOGIAS.map((t) => (
        <button key={t.tipo} type="button" role="radio" aria-checked={valor === t.tipo} title={t.que} onClick={() => valor !== t.tipo && onCambio(t.tipo)}>
          <ViguetaMini tipo={t.tipo} />
          {t.nombre}
        </button>
      ))}
    </Grupo>
  );
}

const W = 300;

/**
 * El forjado de lado respecto a la cota de la planta: el desnivel y la pendiente. El desnivel no va a
 * escala (10 cm no se verían): se dibuja lo justo para que se vea hacia dónde; la pendiente, con su ángulo.
 */
export function CotaEsquema({ planta, desnivel = 0, pendiente = 0 }: { planta?: string | null; desnivel?: number; pendiente?: number }) {
  const [svg, letra] = useLetra(W);
  const [x0, x1] = [92, 236];
  const base = pendiente ? 58 : 34;
  const y = base - Math.sign(desnivel) * Math.min(20, 8 + 20 * Math.abs(desnivel));
  const sube = Math.min(48, ((x1 - x0) * Math.min(pendiente, 100)) / 100 / (pendiente > 30 ? 2.2 : 1.2));
  const H = pendiente ? 84 : 64;
  const signo = desnivel > 0 ? "+" : "−";
  return (
    <figure className="croquis cota-esquema">
      <svg ref={svg} style={letra} viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={`Forjado ${desnivel ? `${signo}${fmt(Math.abs(desnivel), 2)} m respecto a la cota` : "en la cota de la planta"}${pendiente ? `, con el ${fmt(pendiente, 0)} % de pendiente` : ""}`}>
        <line x1={10} y1={base} x2={W - 10} y2={base} className="cq-eje" />
        <text x={10} y={base - 5}>
          cota{planta ? ` ${planta}` : ""}
        </text>
        <path d={`M${x0} ${y}L${x1} ${y - sube}v11L${x0} ${y + 11}Z`} className="cq-hormigon" />
        {desnivel !== 0 && (
          <g className="cq-cota" data-activo>
            <line x1={x0 - 10} y1={base} x2={x0 - 10} y2={y} />
            <text x={x0 - 15} y={(base + y) / 2 + (desnivel > 0 ? -6 : 14)} textAnchor="end">
              {signo}
              {fmt(Math.abs(desnivel), 2)}
            </text>
          </g>
        )}
        {pendiente > 0 && (
          <text x={(x0 + x1) / 2} y={y - sube / 2 - 8} textAnchor="end" className="cq-dato">
            {fmt(pendiente, Number.isInteger(pendiente) ? 0 : 1)} %
          </text>
        )}
      </svg>
    </figure>
  );
}

/** Lo que el programa pone junto con el forjado: un dibujo, la casilla (`children`) y qué hace. */
export function Anadido({ dibujo, on, que, children }: { dibujo: ReactNode; on: boolean; que: string; children: ReactNode }) {
  return (
    <div className="anadido" data-on={on || undefined}>
      <span className="anadido-dibujo" aria-hidden="true">
        {dibujo}
      </span>
      {children}
      <small>{que}</small>
    </div>
  );
}

/** Una losa en planta con sus vigas de borde. */
export const ZunchoMini = () => (
  <svg viewBox="0 0 40 32" width={40} height={32}>
    <rect x={3} y={3} width={34} height={26} className="lm-cara" />
    <path d="M3 3h34v26H3zM8 8v16h24V8z" fillRule="evenodd" className="am-marca" />
  </svg>
);

/** Un forjado con su carga encima. */
export const CargaMini = () => (
  <svg viewBox="0 0 40 32" width={40} height={32}>
    <rect x={3} y={21} width={34} height={5} className="lm-cara" />
    <path d="M3 8H37M8 8V19M16 8V19M24 8V19M32 8V19M6 16.5 8 19l2-2.5M14 16.5 16 19l2-2.5M22 16.5 24 19l2-2.5M30 16.5 32 19l2-2.5" fill="none" stroke="var(--color-accent)" strokeWidth={1.25} />
  </svg>
);

/** Un pilar con su macizo, entre nervios. */
export const AbacoMini = () => (
  <svg viewBox="0 0 40 32" width={40} height={32}>
    <path d="M3 5h34M3 12h34M3 20h34M3 27h34M6 2v28M13 2v28M20 2v28M27 2v28M34 2v28" className="lm-nervio" />
    <rect x={10} y={8} width={20} height={16} className="am-marca" />
    <rect x={17} y={13} width={6} height={6} className="am-pilar" />
  </svg>
);

/** De qué sale el peso propio: lo que pone el hormigón y lo que pone el relleno, en una barra. */
export function BarraPeso({ hormigon, relleno, pieza, perfiles = 0 }: { hormigon: number; relleno: number; pieza: string; perfiles?: number }) {
  const total = hormigon + relleno + perfiles;
  if (!(total > 0)) return null;
  return (
    <div className="barra-peso">
      <span className="barra-peso-barra" aria-hidden="true">
        <i style={{ width: `${(100 * (hormigon + perfiles)) / total}%` }} />
      </span>
      <span>
        Sale solo: {perfiles > 0 && `perfiles ${fmt(perfiles, 2)} + `}hormigón {fmt(hormigon, 2)}
        {relleno > 0 && ` + ${pieza} ${fmt(relleno, 2)}`}
      </span>
    </div>
  );
}
