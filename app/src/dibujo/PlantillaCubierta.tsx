/**
 * «Paños» (fase VC, `docs/fem3d/viento-cubiertas.md` §11): las dos herramientas de una cubierta de madera o de
 * acero sin forjado, Faldón y Fachada, en una sola plantilla y como dos pasos. Dice cuándo hacen falta y qué recoge cada
 * una, con su dibujo: sueltas en la barra, no se entendía que eran lo mismo ni que un edificio con forjados no las usa.
 */
import { Check } from "lucide-react";
import type { ModeloFisico } from "../../../src/compilador/fisico.ts";
import { crearFachadas, estadoCubierta, proponerFachadas } from "../../../src/editor/fachadas.ts";
import { crearFaldones, proponerFaldones } from "../../../src/editor/faldones.ts";
import type { Operacion } from "../../../src/editor/operaciones.ts";
import { Seccion } from "../componentes/comunes.tsx";
import { Grupo } from "../componentes/Grupo.tsx";
import { useLetra } from "../editor/CroquisForjado.tsx";
import { plural } from "../fmt.ts";

export type PasoCubierta = "faldon" | "fachada";

interface Props {
  paso: PasoCubierta;
  /** Cambia de paso sin salir de la herramienta. */
  ir: (p: PasoCubierta) => void;
  modelo: ModeloFisico;
  editar: (op: Operacion, etiqueta: string) => unknown;
}

const PASOS = [
  { id: "faldon", nombre: "1. Faldones", clave: "faldones" },
  { id: "fachada", nombre: "2. Fachadas", clave: "fachadas" },
] as const;

export function PlantillaCubierta({ paso, ir, modelo: m, editar }: Props) {
  const e = estadoCubierta(m) ?? { faldones: { hay: 0, faltan: 0 }, fachadas: { hay: 0, faltan: 0 } };
  return (
    <>
      <p className="nota">Las superficies que recogen la teja, la nieve y el viento y los pasan a las barras, en una cubierta de madera o de acero sin forjado: las de la cubierta (faldones) y las de las paredes (fachadas). No añaden piezas a la estructura. Donde hay un forjado, también inclinado, no hace falta: ya recoge él sus cargas y su viento.</p>
      <Esquema paso={paso} />
      <div className="px-3.5 pb-1 pt-1">
        <Grupo rol="radiogroup" etiqueta="Paso" className="seg">
          {PASOS.map((p) => (
            <button key={p.id} type="button" role="radio" aria-checked={paso === p.id} data-on={paso === p.id} onClick={() => ir(p.id)}>
              {p.nombre}
              {e[p.clave].hay > 0 && !e[p.clave].faltan && <Check size={13} aria-label="hechos" />}
            </button>
          ))}
        </Grupo>
      </div>
      {paso === "faldon" ? <Faldones modelo={m} editar={editar} seguir={e.fachadas.faltan ? () => ir("fachada") : null} /> : <Fachadas modelo={m} editar={editar} volver={() => ir("faldon")} />}
    </>
  );
}

function Faldones({ modelo: m, editar, seguir }: { modelo: ModeloFisico; editar: Props["editar"]; seguir: (() => void) | null }) {
  const ps = proponerFaldones(m);
  const bien = ps.filter((p) => !p.problema);
  return (
    <Seccion titulo="Faldones" valor={m.faldones?.length ? `${m.faldones.length} en la obra` : undefined}>
      <p className="nota">Cada vertiente de la cubierta. Recoge las cargas por m² (la teja, la nieve y el viento) y las pasa a sus correas o a sus pares. Un porche se marca después en su ficha.</p>
      <div className="px-3.5 pb-3">
        {bien.length > 0 ? (
          <button type="button" className="btn" title="Crea las vertientes que se ven en las barras del modelo" onClick={() => editar(crearFaldones(m, bien).operacion, plural(bien.length, "faldón", "faldones"))}>
            {bien.length === 1 ? "Crear el que se ve" : `Crear los ${bien.length} que se ven`}
          </button>
        ) : seguir ? (
          <button type="button" className="btn" onClick={seguir}>
            Seguir con las fachadas
          </button>
        ) : (
          !ps.length && <p className="text-[12px] text-text-secondary">{m.faldones?.length ? "Todas las vertientes tienen el suyo." : "Aún no se ve ninguna vertiente: hacen falta dos o más pares paralelos con la misma pendiente, dibujados con «Barra»."}</p>
        )}
      </div>
      {ps.filter((p) => p.problema).map((p) => (
        <p key={p.pares.join()} className="msj warn">
          El de {p.pares.slice(0, 3).join(", ")}: {p.problema}
        </p>
      ))}
    </Seccion>
  );
}

function Fachadas({ modelo: m, editar, volver }: { modelo: ModeloFisico; editar: Props["editar"]; volver: () => void }) {
  const ps = proponerFachadas(m);
  return (
    <Seccion titulo="Fachadas" valor={m.fachadas?.length ? `${m.fachadas.length} en la obra` : undefined}>
      <p className="nota">Las paredes de debajo de esta cubierta, sólo para el viento: a qué vigas, pares o pilares empuja. No pesan ni se comprueban. Las de las plantas con forjado no se dibujan.</p>
      {!m.acciones?.viento && <p className="nota">Esta obra no tiene todavía el viento: se pone en Cargas, con «Viento».</p>}
      <div className="px-3.5 pb-3">
        {ps.length > 0 ? (
          <button type="button" className="btn" title="Crea las de todos los lados que no la tienen" onClick={() => editar(crearFachadas(m, ps).operacion, plural(ps.length, "fachada", "fachadas"))}>
            {ps.length === 1 ? "Crear la que falta" : `Crear las ${ps.length} que faltan`}
          </button>
        ) : m.faldones?.length ? (
          <p className="text-[12px] text-text-secondary">No falta ninguna.</p>
        ) : (
          <button type="button" className="btn" onClick={volver}>
            Primero, los faldones
          </button>
        )}
      </div>
      {ps.filter((p) => p.problema).map((p) => (
        <p key={JSON.stringify(p.fachada.puntos)} className="msj warn">
          Una de ellas no se sostiene: {p.problema}
        </p>
      ))}
    </Seccion>
  );
}

const W = 262;
const H = 132;

/** Una casa en sección: arriba la cubierta de barras, con lo que recoge cada paso; debajo, una planta con su forjado. */
function Esquema({ paso }: { paso: PasoCubierta }) {
  const [ref, letra] = useLetra(W);
  const [x0, x1, xc] = [84, 200, 142];
  const [zc, zp, zf, zs] = [30, 66, 98, 124];
  const flecha = (x: number, y: number, dx: number, dy: number) => {
    const L = Math.hypot(dx, dy);
    const [ux, uy] = [dx / L, dy / L];
    const [px, py] = [x + dx, y + dy];
    return `M${x} ${y}L${px} ${py}M${px - 5 * ux - 3 * uy} ${py - 5 * uy + 3 * ux}L${px} ${py}L${px - 5 * ux + 3 * uy} ${py - 5 * uy - 3 * ux}`;
  };
  return (
    <figure className="croquis">
      <svg ref={ref} style={letra} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={paso === "faldon" ? "Los faldones: las vertientes de la cubierta, con la teja, la nieve y el viento" : "Las fachadas: las paredes de debajo de la cubierta, con el viento"}>
        {/* La estructura */}
        <path className="cq-corte" d={`M20 ${zs}H242`} />
        <path className="cq-borde" d={`M${x0} ${zs}V${zp}M${x1} ${zs}V${zp}M${x0} ${zp}H${x1}`} />
        <rect className="cq-hormigon" x={x0 - 4} y={zf - 3} width={x1 - x0 + 8} height={6} />
        <text x={xc} y={zf + 16} textAnchor="middle">
          forjado
        </text>
        <path className="cq-borde" d={`M${x0 - 10} ${zp + 6}L${xc} ${zc}L${x1 + 10} ${zp + 6}`} />
        {/* Paso 1: el tablero y lo que cae en él */}
        <g className="cq-cubierta" data-activo={paso === "faldon" || undefined}>
          <path className="cara" d={`M${x0 - 12} ${zp + 1}L${xc} ${zc - 6}L${x1 + 12} ${zp + 1}`} />
          {paso === "faldon" && <path d={[96, 119, 165, 188].map((x) => flecha(x, zc + (Math.abs(x - xc) * 0.62) - 34, 0, 21)).join("")} />}
        </g>
        {/* Paso 2: las paredes de debajo, y el viento */}
        <g className="cq-cubierta" data-activo={paso === "fachada" || undefined}>
          <path className="cara" d={`M${x0 - 6} ${zp + 4}V${zf - 5}M${x1 + 6} ${zp + 4}V${zf - 5}`} />
          {paso === "fachada" && <path d={[zp + 9, zp + 21].map((z) => flecha(53, z, 20, 0) + flecha(x1 + 12, z, 20, 0)).join("")} />}
        </g>
        {paso === "faldon" ? (
          <>
            <text x={8} y={26}>teja</text>
            <text x={8} y={39}>nieve</text>
            <text x={8} y={52}>viento</text>
          </>
        ) : (
          <text x={8} y={zp + 19}>viento</text>
        )}
      </svg>
    </figure>
  );
}
