/**
 * Fase UN2 (`docs/fem3d/unidireccionales.md` §5): la sección de una vigueta de hormigón con su armado, a
 * escala, sobre los apoyos y en el centro del vano. Sigue a lo que se escribe, y un clic en una barra lleva a
 * su campo, como los demás croquis de `CroquisArmado.tsx`.
 */
import type { ArmadoViguetas, BarrasCara } from "../../../src/comprobaciones/armado.ts";
import { barrasEnCapa, barrasEnNervio, type BarraNervio } from "../../../src/comprobaciones/dibujoViguetas.ts";
import type { GeometriaParte } from "../../../src/visor/comprobaciones.ts";
import { en, Entrada, ru } from "./CroquisArmado.tsx";
import { useLetra } from "./CroquisForjado.tsx";

type G = Extract<GeometriaParte, { tipo: "viguetas" }>;
const cm = (mm: number) => String(Math.round(mm) / 10).replace(".", ",");
const vale = (b: Partial<BarrasCara> | undefined): b is BarrasCara => !!b && typeof b.n === "number" && b.n > 0 && typeof b.diametro === "number" && b.diametro > 0;
const texto = (b: BarrasCara) => `${b.n}Ø${b.diametro}`;

export function CroquisViguetas({ g, armado, recubrimiento, activo, grande }: { g: G; armado: Partial<ArmadoViguetas> | undefined; recubrimiento: number; activo: string | null; grande?: boolean }) {
  const [W, H] = grande ? [560, 190] : [330, 150];
  const [svg, letra] = useLetra(W);
  const s = g.seccion;
  const c = armado?.cercos;
  const cerco = c && c.diametro > 0 && c.separacion > 0 ? c.diametro : 0;
  const w = W / 2;
  // El ala, sólo lo que cabe: la escala la da el canto, y la capa se corta a los lados
  const k = Math.min((H - 62) / s.h, (w * 0.42) / s.bw);
  const alto = s.h * k;
  const y0 = 26;
  const ala = Math.min(s.bf * k, w - 26);
  const superiores = [armado?.montaje, armado?.negativos].filter(vale);
  const enCapa = superiores.length > 0 && recubrimiento + Math.max(...superiores.map((b) => b.diametro)) <= s.hf;
  const dibujar = (apoyo: boolean) => {
    const xc = apoyo ? w / 2 : w + w / 2;
    const X = (x: number) => xc + x * k;
    const Y = (y: number) => y0 + y * k;
    const [b, nerv] = [ala / 2, (s.bw * k) / 2];
    const arriba = [...(vale(armado?.montaje) ? [{ b: armado!.montaje, ruta: "montaje" }] : []), ...(apoyo && vale(armado?.negativos) ? [{ b: armado!.negativos, ruta: "negativos" }] : [])];
    const pon = (l: { b: BarrasCara; ruta: string }[], cara: "inferior" | "superior"): BarraNervio[] => barrasEnNervio(l, s, recubrimiento + cerco, cara).barras;
    const barras = [...(vale(armado?.inferior) ? pon([{ b: armado!.inferior, ruta: "inferior" }], "inferior") : []), ...(enCapa ? barrasEnCapa(arriba, s.bw, recubrimiento + cerco) : pon(arriba, "superior"))];
    return (
      <g key={apoyo ? "apoyo" : "centro"} data-seccion-armada>
        <text x={xc} y={12} textAnchor="middle" className="ca-titulo">
          {apoyo ? "Sobre los apoyos" : "En el centro del vano"}
        </text>
        <path d={`M${xc - b} ${Y(0)}H${xc + b}V${Y(s.hf)}H${xc + nerv}V${Y(s.h)}H${xc - nerv}V${Y(s.hf)}H${xc - b}Z`} className="cq-hormigon" />
        {cerco > 0 && <rect x={X(-s.bw / 2 + recubrimiento + cerco / 2)} y={Y(recubrimiento + cerco / 2)} width={(s.bw - 2 * recubrimiento - cerco) * k} height={(s.h - 2 * recubrimiento - cerco) * k} rx={3} className="ca-cerco" {...ru(activo, ["cercos"])} style={{ strokeWidth: Math.max(cerco * k, 1.1) }} />}
        {barras.map((q, i) => (
          <circle key={i} cx={X(q.x)} cy={Y(q.y)} r={Math.max((q.diametro * k) / 2, 2.2)} className="ca-barra" data-grupo={q.ruta === "inferior" ? "inferior" : "superior"} {...ru(activo, [q.ruta])} />
        ))}
        <g className="cq-cota ca-cota-seccion">
          <path d={`M${xc - nerv} ${Y(s.h) + 5}v8M${xc + nerv} ${Y(s.h) + 5}v8M${xc - nerv} ${Y(s.h) + 9}H${xc + nerv}`} />
          <text x={xc} y={Y(s.h) + 23} textAnchor="middle">
            {cm(s.bw)}
          </text>
          {apoyo && (
            <>
              <path d={`M${xc - b - 3} ${Y(0)}h-8M${xc - b - 3} ${Y(s.h)}h-8M${xc - b - 7} ${Y(0)}V${Y(s.h)}`} />
              <text x={xc - b - 11} y={Y(s.h / 2)} textAnchor="middle" transform={`rotate(-90 ${xc - b - 11} ${Y(s.h / 2)})`}>
                {cm(s.h - s.hf)}+{cm(s.hf)}
              </text>
            </>
          )}
        </g>
      </g>
    );
  };
  const caben = [barrasEnNervio(vale(armado?.inferior) ? [{ b: armado!.inferior, ruta: "inferior" }] : [], s, recubrimiento + cerco, "inferior"), barrasEnNervio(enCapa ? [] : superiores.map((b) => ({ b, ruta: "negativos" })), s, recubrimiento + cerco, "superior")].every((x) => x.caben);
  return (
    <figure className="croquis" data-croquis-armado="viguetas">
      <svg ref={svg} style={letra} viewBox={`0 0 ${W} ${y0 + alto + 34}`} width={W} height={y0 + alto + 34} role="img" aria-label="La sección de la vigueta con su armado, sobre los apoyos y en el centro del vano">
        {dibujar(true)}
        {dibujar(false)}
      </svg>
      <figcaption>
        {vale(armado?.inferior) && (
          <Entrada grupo="inferior" {...en(activo, ["inferior"])}>
            {texto(armado!.inferior)} de apoyo a apoyo
          </Entrada>
        )}
        {vale(armado?.negativos) && (
          <Entrada grupo="superior" {...en(activo, ["negativos"])}>
            negativos {texto(armado!.negativos)}, en el cuarto de la luz junto a cada apoyo
          </Entrada>
        )}
        {vale(armado?.montaje) && (
          <Entrada grupo="superior" {...en(activo, ["montaje"])}>
            montaje {texto(armado!.montaje)}, corrido
          </Entrada>
        )}
        {cerco > 0 && (
          <Entrada grupo="cercos" {...en(activo, ["cercos"])}>
            cØ{c!.diametro}/{c!.separacion}, en toda la vigueta
          </Entrada>
        )}
        {!caben && <span className="ca-aviso">Las barras no caben en el nervio.</span>}
      </figcaption>
    </figure>
  );
}
