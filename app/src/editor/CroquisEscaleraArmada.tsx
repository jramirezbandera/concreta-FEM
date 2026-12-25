/**
 * ES3: una escalera con su armado (`docs/fem3d/escaleras.md` §12): la sección de cada tramo con su rellano y las
 * barras por donde van, como en el plano, y debajo su despiece. Sigue a lo que se escribe.
 */
import { useMemo } from "react";
import type { ArmadoEscalera, BarrasCada } from "../../../src/comprobaciones/armado.ts";
import { apoyoEnCorte, bajoLosa, datosDespieceEscalera, despieceEscalera, type CorteEscalera } from "../../../src/comprobaciones/despieceEscaleras.ts";
import { esLigera } from "../../../src/compilador/plantaEscalera.ts";
import type { GeometriaParte } from "../../../src/visor/comprobaciones.ts";
import { fmt } from "../fmt.ts";
import { ru } from "./CroquisArmado.tsx";
import { SeccionEscaleraCroquis } from "./CroquisEscalera.tsx";
import { useLetra } from "./CroquisForjado.tsx";
import { CuadroDespiece, DespiecePlegado } from "./CuadroDespiece.tsx";

type G = Extract<GeometriaParte, { tipo: "escaleras" }>;
const vale = (b: Partial<BarrasCada> | undefined): b is BarrasCada => !!b && typeof b.diametro === "number" && b.diametro > 0 && typeof b.separacion === "number" && b.separacion >= 40;

type Props = { g: G; armado: Partial<ArmadoEscalera> | undefined; datos: { recubrimiento: number }; activo: string | null; sinDespiece?: boolean };

export function CroquisEscaleraArmada(p: Props) {
  // Una ligera no lleva armado: su planta y su sección
  if (!esLigera(p.g.escalera)) return <Armada {...p} />;
  const alta = p.g.pisos.reduce((a, b) => (b.alto > a.alto ? b : a));
  return (
    <div className="mx-auto max-w-xs">
      <SeccionEscaleraCroquis e={alta.escalera ?? p.g.escalera} alto={alta.alto} />
    </div>
  );
}

function Armada({ g, armado, datos, activo, sinDespiece }: Props) {
  const { inferior, superior, reparto, rellano } = armado ?? {};
  const completo = vale(inferior) && vale(superior) && vale(reparto);
  const d = useMemo(() => {
    // Sin armado, la sección sola: con unas barras cualesquiera, que no se dibujan
    const a: ArmadoEscalera = completo ? { inferior, superior, reparto, ...(vale(rellano) ? { rellano } : {}) } : { inferior: { diametro: 10, separacion: 200 }, superior: { diametro: 8, separacion: 200 }, reparto: { diametro: 8, separacion: 200 } };
    return despieceEscalera(g.escalera, g.pisos, a, datosDespieceEscalera(g.escalera, g.fck, { fyk: g.fyk, recubrimiento: datos.recubrimiento } as Parameters<typeof datosDespieceEscalera>[2]));
  }, [g, completo, inferior, superior, reparto, rellano, datos.recubrimiento]);
  // La planta más alta, que es la que más pide
  const piso = d.pisos.reduce((m, p) => (p.alto > m.alto ? p : m));
  return (
    <>
      <figure className="croquis" data-croquis-armado="escaleras">
        {piso.cortes.map((c) => (
          <Corte key={c.nombre} c={c} completo={completo} activo={activo} g={g} titulo={piso.cortes.length > 1} />
        ))}
      </figure>
      {d.pisos.length > 1 && <p className="nota">Se dibuja la de {piso.entre.join(", ")}. En las demás cambia la altura o el arranque: van en su plano.</p>}
      {!sinDespiece && completo && (
        <>
          {d.despiece.avisos.map((a) => <p key={a} className="msj warn">{a}</p>)}
          <DespiecePlegado>
            <CuadroDespiece d={d.despiece} activo={activo} vacio="Sin barras no hay despiece." />
          </DespiecePlegado>
        </>
      )}
    </>
  );
}

function Corte({ c, completo, activo, g, titulo }: { c: CorteEscalera; completo: boolean; activo: string | null; g: G; titulo: boolean }) {
  const W = 400;
  const [ref, letra] = useLetra(W);
  const barras = completo ? c.barras : [];
  const ps = [...c.hormigon, ...barras.flatMap((b) => b.puntos)];
  const [x0, x1] = [Math.min(...ps.map((p) => p[0])) - 0.12, Math.max(...ps.map((p) => p[0])) + 0.12];
  const [z0, z1] = [Math.min(...ps.map((p) => p[1])) - 0.08, Math.max(...ps.map((p) => p[1])) + 0.08];
  const arriba = titulo ? 18 : 6;
  const k = Math.min((W - 8) / (x1 - x0), 240 / (z1 - z0));
  const H = arriba + (z1 - z0) * k + 6;
  const X = (x: number) => 4 + (x - x0) * k;
  const Y = (z: number) => arriba + (z1 - z) * k;
  const linea = (q: readonly (readonly [number, number])[]) => `M${q.map((p) => `${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join("L")}`;
  const r = g.escalera.rellano;
  // El murete, en el borde de fuera de cada rellano o en su quiebro con el primer tramo
  const muretes = r?.apoyo !== "murete" ? [] : c.rellanos.flatMap((y) => {
    const xm = apoyoEnCorte(y, r.en, r.espesor);
    if (xm === null) return [];
    const [ma, mb] = [xm - r.espesor / 2, xm + r.espesor / 2];
    const pie = Math.min(Y(z0), Math.max(Y(bajoLosa(c, ma)), Y(bajoLosa(c, mb))) + 34);
    return [`M${X(ma)} ${Y(bajoLosa(c, ma))}V${pie}M${X(mb)} ${Y(bajoLosa(c, mb))}V${pie}`];
  });
  return (
    <svg ref={ref} style={letra} viewBox={`0 0 ${W} ${H.toFixed(0)}`} role="img" aria-label={`${c.nombre}, con sus barras`}>
      {titulo && <text x={4} y={12} className="ca-titulo">{c.nombre}</text>}
      {muretes.map((d, i) => <path key={i} className="cq-borde" d={d} />)}
      <path className="cq-hormigon" d={`${linea(c.hormigon)}Z`} />
      {c.borde !== null && <path className="cq-borde" d={`M${X(x0)} ${Y(0)}H${X(0)}V${Y(-c.borde)}H${X(x0)}`} />}
      {c.arranca !== null && c.borde === null && <path className="cq-corte" d={`M${X(x0)} ${Y(c.arranca)}H${X(Math.min(x1, 0.7))}`} />}
      {c.llega && <path className="cq-corte" d={`M${X(c.llega[0])} ${Y(c.llega[1])}H${X(x1)}`} />}
      {completo && c.puntos.map((q, i) => (
        <circle key={i} cx={X(q.p[0])} cy={Y(q.p[1])} r={Math.max((q.diametro * k) / 2000, 1.1)} className="ca-barra" {...ru(activo, ["reparto.diametro", "reparto.separacion", "reparto"])} />
      ))}
      {barras.map((b, i) => (
        <path key={i} d={linea(b.puntos)} fill="none" className="cq-barra-escalera" data-cara={b.origen} {...ru(activo, [`${b.origen}.diametro`, `${b.origen}.separacion`, b.origen])}>
          <title>{`${b.n}Ø${b.diametro} cada ${fmt(b.separacion / 10, 0)} cm: ${b.que}`}</title>
        </path>
      ))}
    </svg>
  );
}
