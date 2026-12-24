/**
 * Fase FA, FA2: la sección de un muro de fábrica donde manda su compresión: el espesor, por dónde baja la
 * carga (su excentricidad) y la parte del espesor que trabaja, que es lo que mide el factor Φ del DB SE-F.
 */
import type { SeccionFabrica } from "../../../src/comprobaciones/fabrica/comprobar.ts";
import { fmt } from "../fmt.ts";

const DONDE = { cabeza: "en la cabeza", centro: "a media altura", pie: "en el pie" } as const;

export function CroquisFabrica({ s, fk }: { s: SeccionFabrica; fk: number }) {
  // El ancho del muro, siempre igual en el dibujo; la altura, recortada
  const [x0, w, y0, h] = [120, 100, 34, 130];
  const e = Math.min(s.e, s.t / 2) * (w / s.t);
  const eje = x0 + w / 2;
  const bloque = s.factor * w;
  const yc = y0 + h;
  const hiladas = Array.from({ length: 12 }, (_, i) => y0 + ((i + 1) * h) / 13);
  const sigma = s.factor > 0 ? s.N / (s.factor * s.t) : Infinity;
  return (
    <figure className="croquis" data-croquis-fabrica style={{ maxWidth: 330, marginInline: "auto" }}>
      <svg viewBox="20 0 330 224" role="img" aria-label={`Muro de ${fmt(s.t, 0)} mm con ${fmt(s.N, 0)} kN/m a ${fmt(s.e, 0)} mm de su eje: trabaja un ${fmt(100 * s.factor, 0)} % del espesor`}>
        <rect className="cq-hormigon" x={x0} y={y0} width={w} height={h} />
        <g className="cq-trama">
          {hiladas.map((y, i) => (
            <g key={y}>
              <line x1={x0} x2={x0 + w} y1={y} y2={y} />
              <line x1={x0 + (i % 2 ? 0.35 : 0.65) * w} x2={x0 + (i % 2 ? 0.35 : 0.65) * w} y1={y} y2={Math.min(yc, y + h / 13)} />
            </g>
          ))}
        </g>
        <line className="cq-eje" x1={eje} x2={eje} y1={y0 - 14} y2={yc + 14} />
        <g className="cq-flecha">
          <line x1={eje + e} x2={eje + e} y1={4} y2={y0 - 3} />
          <path d={`M${eje + e - 4} ${y0 - 10} L${eje + e} ${y0 - 3} L${eje + e + 4} ${y0 - 10}`} />
          <text x={eje + e + 8} y={14}>
            {fmt(s.N, 0)} kN/m
          </text>
        </g>
        {/* Lo que trabaja, centrado con la carga */}
        {bloque > 0 && <rect className="cq-zona" data-activo x={Math.min(eje + e - bloque / 2, x0 + w - bloque)} y={yc} width={bloque} height={16} />}
        <text x={x0 + w + 10} y={yc + 12}>
          {s.factor > 0 ? `${fmt(s.factor * s.t, 0)} mm a ${fmt(sigma, 2)} N/mm²` : "fuera del muro"}
        </text>
        <text x={x0 - 8} y={y0 + h / 2} textAnchor="end">
          hd = {fmt(s.hd / 1000, 2)} m
        </text>
        <text x={eje} y={yc + 34} textAnchor="middle">
          {fmt(s.t, 0)} mm
        </text>
      </svg>
      <figcaption>
        La sección que manda, {DONDE[s.donde]}: la carga baja a {fmt(s.e, 0)} mm del eje y trabaja un {fmt(100 * s.factor, 0)} % del espesor (Φ = {fmt(s.factor, 2)}). fk = {fmt(fk, 1)} N/mm².
      </figcaption>
    </figure>
  );
}
