/**
 * Fase UN4 (`docs/fem3d/unidireccionales.md` §6): un forjado de chapa colaborante con su armado, a escala: la
 * sección con la chapa, la malla y los negativos, y debajo el vano mientras se hormigona, con sus puntales.
 * Sigue a lo que se escribe, y un clic en una barra lleva a su campo.
 */
import type { ArmadoChapa, BarrasCada } from "../../../src/comprobaciones/armado.ts";
import { AVISO_FABRICANTE, lineaChapa } from "../../../src/secciones/chapas.ts";
import type { GeometriaParte } from "../../../src/visor/comprobaciones.ts";
import { en, Entrada, ru } from "./CroquisArmado.tsx";
import { useLetra } from "./CroquisForjado.tsx";

type G = Extract<GeometriaParte, { tipo: "chapas" }>;
const num = (v: number, d = 1) => String(Number(v.toFixed(d))).replace(".", ",");
const vale = (b: Partial<BarrasCada> | undefined): b is BarrasCada => !!b && typeof b.diametro === "number" && b.diametro > 0 && typeof b.separacion === "number" && b.separacion >= 40;

export function CroquisChapa({ g, armado, recubrimiento, activo, grande }: { g: G; armado: Partial<ArmadoChapa> | undefined; recubrimiento: number; activo: string | null; grande?: boolean }) {
  const [W, H] = grande ? [560, 230] : [330, 190];
  const [svg, letra] = useLetra(W);
  const x0 = 34;
  const w = W - x0 - 10;
  // Tres nervios y medio, o lo que quepa a la escala del canto
  const k = Math.min(w / (3.5 * g.ficha.paso), (H - 104) / g.h);
  const ancho = w / k;
  const y0 = 18;
  const X = (x: number) => x0 + x * k;
  const Y = (y: number) => y0 + (g.h - y) * k;
  const chapa = lineaChapa(g.ficha, ancho).map(([x, y]) => `${X(x)} ${Y(y)}`);
  const [malla, neg] = [armado?.malla, armado?.negativos];
  const cada = (b: BarrasCada) => Array.from({ length: Math.max(0, Math.floor(ancho / b.separacion)) }, (_, i) => (i + 0.5) * b.separacion);
  const yMalla = vale(malla) ? g.h - recubrimiento - malla.diametro / 2 : 0;
  const yNeg = vale(neg) ? g.h - recubrimiento - (vale(malla) ? 1.5 * malla.diametro : 0) - neg.diametro / 2 : 0;
  // El vano, debajo
  const p = Number.isInteger(armado?.puntales) ? Math.min(armado!.puntales!, 6) : 0;
  const yv = Y(0) + 34;
  const [xa, xb] = [x0 + 6, W - 16];
  return (
    <figure className="croquis" data-croquis-armado="chapas">
      <svg ref={svg} style={letra} viewBox={`0 0 ${W} ${yv + 42}`} width={W} height={yv + 42} role="img" aria-label="La sección del forjado de chapa con su armado, y el vano con sus puntales mientras se hormigona">
        <path d={`M${chapa.join("L")}L${X(ancho)} ${Y(g.h)}L${X(0)} ${Y(g.h)}Z`} className="cq-hormigon" stroke="none" />
        <path d={`M${X(0)} ${Y(g.h)}H${X(ancho)}`} className="cq-hormigon" fill="none" />
        <path d={`M${chapa.join("L")}`} className="cq-chapa" />
        {vale(malla) && (
          <g {...ru(activo, ["malla.diametro", "malla.separacion", "malla"])}>
            <path d={`M${X(0)} ${Y(yMalla - malla.diametro)}H${X(ancho)}`} className="ca-cerco" style={{ strokeWidth: 1.1 }} />
            {cada(malla).map((x) => (
              <circle key={x} cx={X(x)} cy={Y(yMalla)} r={Math.max((malla.diametro * k) / 2, 1.6)} className="ca-barra" data-grupo="superior" />
            ))}
          </g>
        )}
        {vale(neg) && (
          <g {...ru(activo, ["negativos.diametro", "negativos.separacion", "negativos"])}>
            {cada(neg).map((x) => (
              <circle key={x} cx={X(x + 14)} cy={Y(yNeg)} r={Math.max((neg.diametro * k) / 2, 2.4)} className="ca-barra" data-grupo="superior" />
            ))}
          </g>
        )}
        <g className="cq-cota ca-cota-seccion">
          <path d={`M${x0 - 3} ${Y(g.h)}h-9M${x0 - 3} ${Y(0)}h-9M${x0 - 8} ${Y(g.h)}V${Y(0)}`} />
          <text x={x0 - 13} y={Y(g.h / 2)} textAnchor="middle" transform={`rotate(-90 ${x0 - 13} ${Y(g.h / 2)})`}>
            {num(g.h / 10)}
          </text>
          <text x={X(ancho / 2)} y={12} textAnchor="middle" className="ca-titulo">
            {g.perfil} de {num(g.espesor, 2)} mm
          </text>
        </g>
        <g {...ru(activo, ["puntales"])}>
          <path d={`M${xa} ${yv}H${xb}`} className="cq-chapa" style={{ strokeWidth: 3 }} />
          {[xa, xb].map((x) => (
            <path key={x} d={`M${x - 6} ${yv + 12}h12l-6 -10z`} className="cq-apoyo-vano" />
          ))}
          {Array.from({ length: p }, (_, i) => xa + ((xb - xa) * (i + 1)) / (p + 1)).map((x) => (
            <path key={x} d={`M${x} ${yv + 2}v18M${x - 5} ${yv + 20}h10`} className="cq-puntal" />
          ))}
          <text x={(xa + xb) / 2} y={yv + 36} textAnchor="middle" className="ca-titulo">
            {p ? `Al hormigonar: ${p} ${p === 1 ? "puntal" : "puntales"}, a ${num(g.luz / (p + 1), 2)} m` : `Al hormigonar: sin puntales, ${num(g.luz, 2)} m`}
          </text>
        </g>
      </svg>
      <figcaption>
        {vale(malla) && (
          <Entrada grupo="superior" {...en(activo, ["malla"])}>
            malla Ø{malla.diametro}/{malla.separacion}, en todo el forjado
          </Entrada>
        )}
        {vale(neg) && (
          <Entrada grupo="superior" {...en(activo, ["negativos"])}>
            negativos Ø{neg.diametro}/{neg.separacion}, 0,3 de la luz a cada lado de los apoyos
          </Entrada>
        )}
        {grande && <span className="msj warn">{AVISO_FABRICANTE}.</span>}
      </figcaption>
    </figure>
  );
}
