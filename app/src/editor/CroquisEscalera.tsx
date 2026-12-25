/**
 * La sección de una escalera a escala, con sus medidas (ES3): en la plantilla de la herramienta y en Propiedades.
 * Va desarrollada: el segundo tramo, detrás del primero aunque gire.
 */
import type { Escalera, ModeloFisico } from "../../../src/compilador/fisico.ts";
import { nivelesEscalera, sePuedeDibujar } from "../../../src/compilador/plantaEscalera.ts";
import { seccionEscalera } from "../../../src/compilador/seccionEscalera.ts";
import { fmt } from "../fmt.ts";
import { useLetra } from "./CroquisForjado.tsx";

const W = 262;
const MARGEN = { izq: 34, der: 14, arriba: 12, abajo: 30 };

export function SeccionEscaleraCroquis({ e, alto }: { e: Escalera | Omit<Escalera, "id" | "inicio" | "direccion" | "giro">; alto: number }) {
  const [ref, letra] = useLetra(W);
  const s = seccionEscalera(e, alto);
  const [x0, x1] = [-0.45, s.largo + 0.45];
  const k = Math.min((W - MARGEN.izq - MARGEN.der) / (x1 - x0), 150 / (alto + 0.35));
  const H = (alto + 0.35) * k + MARGEN.arriba + MARGEN.abajo;
  const X = (x: number) => MARGEN.izq + (x - x0) * k;
  const Y = (z: number) => MARGEN.arriba + (alto - z) * k;
  const d = (ps: readonly (readonly [number, number])[]) => `M${ps.map((p) => `${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join("L")}`;
  const r = e.rellano;
  const cm = (x: number) => fmt(100 * x, 1).replace(/,0$/, "");
  const zr = s.rellano?.[0]![1] ?? 0;
  // El murete, bajo el borde del rellano en que apoya
  const xm = s.rellano ? (r?.en === "arranque" ? s.rellano[0]![0] : s.rellano[1]![0]) : 0;
  return (
    <figure className="croquis">
      <svg ref={ref} style={letra} viewBox={`0 0 ${W} ${H.toFixed(0)}`} role="img" aria-label={`Sección de la escalera: ${e.tabicas.join(" + ")} peldaños de ${cm(s.tabica)} × ${cm(e.huella)} cm, losa de ${cm(s.canto)} cm`}>
        {r?.apoyo === "murete" && r.en !== "lados" && <path className="cq-borde" d={`M${X(xm - r.espesor / 2)} ${Y(zr - s.canto)}V${Y(0)}M${X(xm + r.espesor / 2)} ${Y(zr - s.canto)}V${Y(0)}`} />}
        {r?.apoyo === "viga" && <rect className="cq-hormigon" x={X(xm - r.b / 2)} y={Y(zr)} width={r.b * k} height={r.h * k} />}
        <path className="cq-hormigon" d={`${d(s.hormigon)}Z`} />
        <path className="cq-corte" d={`M${X(x0)} ${Y(0)}H${X(s.pie[0] + 0.25)}M${X(s.largo)} ${Y(alto)}H${X(x1)}`} />
        <path className="cq-cota" d={`M${X(x0) - 6} ${Y(0)}V${Y(alto)}M${X(x0) - 9} ${Y(0)}h6M${X(x0) - 9} ${Y(alto)}h6`} />
        <text x={X(x0) - 9} y={(Y(0) + Y(alto)) / 2} textAnchor="middle" transform={`rotate(-90 ${X(x0) - 9} ${(Y(0) + Y(alto)) / 2})`} dy={-3}>
          {fmt(alto, 2)} m
        </text>
        {/* Arriba a la izquierda, donde la escalera deja sitio */}
        <text x={X(x0) + 4} y={MARGEN.arriba + 8}>
          peldaño {cm(s.tabica)} × {cm(e.huella)}
        </text>
        {s.rellano && (
          <text x={(X(s.rellano[0]![0]) + X(s.rellano[1]![0])) / 2} y={Y(zr - s.canto) + 14} textAnchor="middle">
            {fmt(s.meseta, 2)}
          </text>
        )}
        <text x={(X(0) + X(s.largo)) / 2} y={H - 6} textAnchor="middle">
          {e.tabicas.join(" + ")} tabicas · losa {cm(s.canto)} cm
        </text>
      </svg>
    </figure>
  );
}

/** En Propiedades: la de la planta más alta que sube. */
export function SeccionEscaleraPanel({ id, modelo }: { id: string; modelo: ModeloFisico }) {
  const e = modelo.escaleras?.find((x) => x.id === id);
  if (!e || !sePuedeDibujar(e)) return null;
  const ns = nivelesEscalera(modelo, e);
  return ns.length < 2 ? null : <SeccionEscaleraCroquis e={e} alto={Math.max(...ns.slice(1).map((x, i) => x.z - ns[i]!.z))} />;
}
