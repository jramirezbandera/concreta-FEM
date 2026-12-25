/**
 * El dibujo de una escalera con sus medidas (ES3), en la plantilla de la herramienta y en Propiedades: su planta, con
 * los peldaños, por dónde sube y en qué apoya el rellano, y su sección. En una de ida y vuelta la sección va como se
 * ve, con el segundo tramo volviendo; en una en L o en C va desarrollada, y lo dice.
 */
import type { CSSProperties, RefObject } from "react";
import type { Escalera, ModeloFisico, Vec2 } from "../../../src/compilador/fisico.ts";
import { LIMITES_SUA } from "../../../src/compilador/escaleras.ts";
import { escaleraDelPiso, esLigera, lineasRellano, largoRellano, perfilLigero, pisosEscalera, plantaEscalera, sePuedeDibujar } from "../../../src/compilador/plantaEscalera.ts";
import { seccionEscalera } from "../../../src/compilador/seccionEscalera.ts";
import { conPeldanos } from "../../../src/editor/escaleras.ts";
import { fmt } from "../fmt.ts";
import { useLetra } from "./CroquisForjado.tsx";

const W = 262;
const MARGEN = { izq: 34, der: 14, arriba: 12, abajo: 42 };

type SinSitio = Omit<Escalera, "id" | "inicio" | "direccion" | "giro">;
const cm = (x: number) => fmt(100 * x, 1).replace(/,0$/, "");

export function SeccionEscaleraCroquis({ e, alto }: { e: Escalera | SinSitio; alto: number }) {
  const [ref, letra] = useLetra(W);
  return (
    <figure className="croquis" data-croquis-escalera={e.forma}>
      <Planta e={e} medir={ref} letra={letra} />
      {esLigera(e) ? <SeccionLigera e={e} alto={alto} letra={letra} /> : <Seccion e={e} alto={alto} letra={letra} />}
    </figure>
  );
}

/** La planta, con el primer tramo hacia arriba y cada lado que se mide. */
function Planta({ e, medir, letra }: { e: Escalera | SinSitio; medir: RefObject<SVGSVGElement | null>; letra: CSSProperties }) {
  const x: Escalera = { giro: "izquierda", ...e, id: "", inicio: [0, 0], direccion: 90 } as Escalera;
  const p = plantaEscalera(x);
  const xs = p.huella.map((q) => q[0]);
  const ys = p.huella.map((q) => q[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const M = { izq: 40, der: 40, arriba: 12, abajo: 22 };
  const k = Math.min((W - M.izq - M.der) / (x1 - x0), 130 / (y1 - y0));
  const H = (y1 - y0) * k + M.arriba + M.abajo;
  const ox = (W - (x1 - x0) * k) / 2;
  const X = (u: number) => ox + (u - x0) * k;
  const Y = (v: number) => M.arriba + (y1 - v) * k;
  const d = (ps: readonly Vec2[]) => `M${ps.map((q) => `${X(q[0]).toFixed(1)} ${Y(q[1]).toFixed(1)}`).join("L")}`;
  // El camino de la subida: por el eje de cada tramo y por el medio del rellano
  const camino: Vec2[] = [];
  const peldanos: Vec2[][] = [];
  p.subidas.forEach((s, j) => {
    const n: Vec2 = [-s.d[1], s.d[0]];
    const en = (a: number, b: number): Vec2 => [s.origen[0] + a * s.d[0] + b * n[0], s.origen[1] + a * s.d[1] + b * n[1]];
    for (let i = 0; i < s.tabicas; i++) peldanos.push([en(i * x.huella, -x.ancho / 2), en(i * x.huella, x.ancho / 2)]);
    const sigue = p.subidas[j + 1];
    camino.push(en(0, 0), en(s.largo + (sigue && x.forma !== "recta" ? p.meseta / 2 : 0), 0));
    if (sigue && x.forma === "U") camino.push([sigue.origen[0] - (sigue.d[0] * p.meseta) / 2, sigue.origen[1] - (sigue.d[1] * p.meseta) / 2]);
  });
  const fin = camino[camino.length - 1]!;
  const dir = p.subidas[p.subidas.length - 1]!.d;
  const ala = (s: number) => `${X(fin[0]) - 6 * dir[0] + 4 * s * dir[1]} ${Y(fin[1]) + 6 * dir[1] + 4 * s * dir[0]}`;
  const nombre = x.forma === "U" ? "de ida y vuelta" : x.forma === "L" ? "en L" : x.forma === "C" ? "en C" : p.rellanos.length ? "recta con rellano" : "recta";
  // El ancho del primer tramo se mide abajo; el rellano, al lado
  const anchoY = Y(y0) + 6;
  const xc = X(x1) + 7;
  // (en una C, el ojo se mide a su lado: es el largo del tramo de en medio)
  const zr = p.rellanos[0]?.map((q) => q[1]) ?? [];
  const xs2 = p.rellanos.flat().map((q) => q[0]);
  const ojo = x.forma === "C" ? [Math.min(...xs2) + x.ancho, Math.max(...xs2) - x.ancho] : null;
  const [r0, r1] = [Math.min(...zr), Math.max(...zr)];
  return (
    <svg ref={medir} style={letra} viewBox={`0 0 ${W} ${H.toFixed(0)}`} role="img" aria-label={`Planta de la escalera, ${nombre}`}>
      {[...p.tramos, ...p.rellanos].map((q, i) => <path key={i} className="cq-hormigon" d={`${d(q)}Z`} />)}
      {peldanos.map((q, i) => <path key={i} className="cq-corte" d={d(q)} />)}
      {lineasRellano(x, p).map((q, i) => <path key={i} className="cq-apoyo-escalera" d={d(q)} />)}
      <circle className="cq-subida-pie" cx={X(camino[0]![0])} cy={Y(camino[0]![1])} r={2.5} />
      <path className="cq-subida" d={`${d(camino)}M${ala(1)}L${X(fin[0])} ${Y(fin[1])}L${ala(-1)}`} />
      <path className="cq-cota" d={`M${X(-x.ancho / 2)} ${anchoY}H${X(x.ancho / 2)}M${X(-x.ancho / 2)} ${anchoY - 3}v6M${X(x.ancho / 2)} ${anchoY - 3}v6`} />
      <text x={X(0)} y={anchoY + 13} textAnchor="middle">{fmt(x.ancho, 2)}</text>
      {ojo && (
        <>
          <path className="cq-cota" d={`M${X(ojo[0]!)} ${Y(r0) + 9}H${X(ojo[1]!)}M${X(ojo[0]!)} ${Y(r0) + 6}v6M${X(ojo[1]!)} ${Y(r0) + 6}v6`} />
          <text x={(X(ojo[0]!) + X(ojo[1]!)) / 2} y={Y(r0) + 22} textAnchor="middle">{fmt(ojo[1]! - ojo[0]!, 2)}</text>
        </>
      )}
      {p.rellanos.length > 0 && (
        <>
          <path className="cq-cota" d={`M${xc} ${Y(r0)}V${Y(r1)}M${xc - 3} ${Y(r0)}h6M${xc - 3} ${Y(r1)}h6`} />
          <text x={xc + 5} y={(Y(r0) + Y(r1)) / 2} dy="0.35em">{fmt(r1 - r0, 2)}</text>
        </>
      )}
    </svg>
  );
}

function Seccion({ e, alto, letra }: { e: Escalera | SinSitio; alto: number; letra: CSSProperties }) {
  const s = seccionEscalera(e, alto);
  const vuelve = e.forma === "U" && s.rellanos.length > 0;
  const [n1, n2] = [e.tabicas[0]!, e.tabicas[1] ?? 0];
  const [x1, x2] = s.rellanos.length ? [s.rellanos[0]![0][0], s.rellanos[0]![1][0]] : [s.largo, s.largo];
  /** El segundo tramo, donde se ve: en una de ida y vuelta, volviendo desde el rellano. */
  const pon = (q: readonly [number, number]): [number, number] => (vuelve ? [x1 - (q[0] - x2), q[1]] : [q[0], q[1]]);
  const zr = s.rellanos[0]?.[0][1] ?? 0;
  // Los peldaños van al final del contorno, de arriba abajo: los n1 primeros son del primer tramo
  const arriba = [...s.hormigon].reverse();
  const deUno = arriba.slice(0, 2 * n1);
  const primero = vuelve ? [s.pie, s.quiebros[0]![0], [x2, zr - s.canto], [x2, zr], ...[...deUno].reverse()] : s.hormigon;
  const segundo = vuelve ? [[x2, zr - s.canto], s.quiebros[0]![1], s.fin, ...arriba.slice(2 * n1, 2 * n1 + 2 * n2).reverse()].map((q) => pon(q as [number, number])) : null;
  const fin = pon([s.largo, alto]);
  const [a, b] = [Math.min(0, fin[0]) - 0.45, Math.max(vuelve ? x2 : s.largo, fin[0]) + (vuelve ? 0.1 : 0.45)];
  const k = Math.min((W - MARGEN.izq - MARGEN.der) / (b - a), 150 / (alto + 0.35));
  const H = (alto + 0.35) * k + MARGEN.arriba + MARGEN.abajo;
  const ox = MARGEN.izq + (W - MARGEN.izq - MARGEN.der - (b - a) * k) / 2;
  const X = (x: number) => ox + (x - a) * k;
  const Y = (z: number) => MARGEN.arriba + (alto - z) * k;
  const d = (ps: readonly (readonly number[])[]) => `M${ps.map((p) => `${X(p[0]!).toFixed(1)} ${Y(p[1]!).toFixed(1)}`).join("L")}`;
  const r = e.rellano;
  // El murete o la viga, bajo el borde del rellano en que apoya (en C, uno en cada rellano)
  const bajo = s.rellanos.map(([p, q]) => [r?.en === "arranque" ? p[0] : q[0], p[1]] as const);
  const xm = bajo[0]?.[0] ?? 0;
  const xc = X(a) - 6;
  return (
    <svg style={letra} viewBox={`0 0 ${W} ${H.toFixed(0)}`} role="img" aria-label={`Sección de la escalera: ${e.tabicas.join(" + ")} peldaños de ${cm(s.tabica)} × ${cm(e.huella)} cm, losa de ${cm(s.canto)} cm`}>
      {segundo && <path className="cq-hormigon" opacity={0.55} d={`${d(segundo)}Z`} />}
      {r?.apoyo === "murete" && r.en !== "lados" && <path className="cq-borde" d={bajo.map(([u, z]) => `M${X(u - r.espesor / 2)} ${Y(z - s.canto)}V${Y(0)}M${X(u + r.espesor / 2)} ${Y(z - s.canto)}V${Y(0)}`).join("")} />}
      {r?.apoyo === "viga" && <rect className="cq-hormigon" x={X(xm - r.b / 2)} y={Y(zr)} width={r.b * k} height={r.h * k} />}
      <path className="cq-hormigon" d={`${d(primero)}Z`} />
      <path className="cq-corte" d={`M${X(a)} ${Y(0)}H${X(s.pie[0] + 0.25)}M${X(fin[0])} ${Y(alto)}H${X(vuelve ? a : b)}`} />
      <path className="cq-cota" d={`M${xc} ${Y(0)}V${Y(alto)}M${xc - 3} ${Y(0)}h6M${xc - 3} ${Y(alto)}h6`} />
      <text x={xc - 3} y={(Y(0) + Y(alto)) / 2} textAnchor="middle" transform={`rotate(-90 ${xc - 3} ${(Y(0) + Y(alto)) / 2})`} dy={-3}>
        {fmt(alto, 2)} m
      </text>
      <text x={W / 2} y={H - 18} textAnchor="middle">
        {e.tabicas.join(" + ")} tabicas de {cm(s.tabica)} × {cm(e.huella)}
      </text>
      <text x={W / 2} y={H - 5} textAnchor="middle">
        losa {cm(s.canto)} cm{e.forma === "L" || e.forma === "C" ? " · desarrollada" : ""}
      </text>
    </svg>
  );
}

/** La sección de una ligera: sus zancas y sus peldaños; en una de ida y vuelta, el segundo tramo volviendo. */
function SeccionLigera({ e, alto, letra }: { e: Escalera | SinSitio; alto: number; letra: CSSProperties }) {
  const t = alto / e.tabicas.reduce((a, b) => a + b, 0);
  const g = e.canto * Math.hypot(1, t / e.huella);
  const meseta = largoRellano(e);
  const vuelve = e.forma === "U";
  let [x, z] = [0, 0];
  const tramos: { zanca: Vec2[]; peldanos: Vec2[][] }[] = [];
  const rellanos: [number, number, number][] = [];
  e.tabicas.forEach((n, i) => {
    const largo = (n - 1) * e.huella;
    const x0 = x;
    const s = vuelve && i === 1 ? -1 : 1;
    const p = perfilLigero(e.huella, largo, n, z, t, g);
    const pon = (q: Vec2): Vec2 => [x0 + s * q[0], q[1]];
    tramos.push({ zanca: p.zanca.map(pon), peldanos: p.peldanos.map((q) => q.map(pon)) });
    z += n * t;
    x += s * largo;
    if (i < e.tabicas.length - 1) {
      rellanos.push([x, x + meseta, z]);
      if (!vuelve) x += meseta;
    }
  });
  const xs = [...tramos.flatMap((y) => y.zanca.map((q) => q[0])), ...rellanos.flatMap((y) => [y[0], y[1]])];
  const [a, b] = [Math.min(...xs) - 0.45, Math.max(...xs) + (vuelve ? 0.1 : 0.45)];
  const k = Math.min((W - MARGEN.izq - MARGEN.der) / (b - a), 150 / (alto + 0.35));
  const H = (alto + 0.35) * k + MARGEN.arriba + MARGEN.abajo;
  const ox = MARGEN.izq + (W - MARGEN.izq - MARGEN.der - (b - a) * k) / 2;
  const X = (u: number) => ox + (u - a) * k;
  const Y = (v: number) => MARGEN.arriba + (alto - v) * k;
  const d = (ps: readonly Vec2[]) => `M${ps.map((q) => `${X(q[0]).toFixed(1)} ${Y(q[1]).toFixed(1)}`).join("L")}Z`;
  const r = e.rellano;
  const xc = X(a) - 6;
  const caja = (x0: number, x1: number, z0: number, z1: number): Vec2[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  return (
    <svg style={letra} viewBox={`0 0 ${W} ${H.toFixed(0)}`} role="img" aria-label={`Sección de la escalera: ${e.tabicas.join(" + ")} peldaños de ${cm(t)} × ${cm(e.huella)} cm, zancas de ${cm(e.canto)} cm`}>
      {r && r.en !== "lados" && (r.apoyo === "murete" || r.apoyo === "pies") && rellanos.map(([x0, x1, zr], i) => {
        const w = r.apoyo === "murete" ? r.espesor : 0.1;
        const c = r.en === "arranque" ? x0 + w / 2 : x1 - w / 2;
        return <path key={i} className="cq-borde" d={d(caja(c - w / 2, c + w / 2, 0, zr - e.canto))} />;
      })}
      {tramos.map((y, i) => (
        <g key={i} opacity={vuelve && i ? 0.55 : 1}>
          <path className="cq-madera" d={d(y.zanca)} />
          {y.peldanos.map((q, j) => <path key={j} className="cq-corte" d={d(q)} />)}
        </g>
      ))}
      {rellanos.map(([x0, x1, zr], i) => <path key={i} className="cq-hormigon" d={d(caja(x0, x1, zr - e.canto, zr))} />)}
      {r?.apoyo === "viga" && rellanos[0] && <path className="cq-hormigon" d={d(caja((r.en === "arranque" ? rellanos[0][0] : rellanos[0][1]) - r.b / 2, (r.en === "arranque" ? rellanos[0][0] : rellanos[0][1]) + r.b / 2, rellanos[0][2] - r.h, rellanos[0][2]))} />}
      <path className="cq-corte" d={`M${X(a)} ${Y(0)}H${X(0.25)}M${X(x)} ${Y(alto)}H${X(vuelve ? a : b)}`} />
      <path className="cq-cota" d={`M${xc} ${Y(0)}V${Y(alto)}M${xc - 3} ${Y(0)}h6M${xc - 3} ${Y(alto)}h6`} />
      <text x={xc - 3} y={(Y(0) + Y(alto)) / 2} textAnchor="middle" transform={`rotate(-90 ${xc - 3} ${(Y(0) + Y(alto)) / 2})`} dy={-3}>
        {fmt(alto, 2)} m
      </text>
      <text x={W / 2} y={H - 18} textAnchor="middle">
        {e.tabicas.join(" + ")} tabicas de {cm(t)} × {cm(e.huella)}
      </text>
      <text x={W / 2} y={H - 5} textAnchor="middle">
        zancas {cm(e.canto)} cm{e.forma === "L" || e.forma === "C" ? " · desarrollada" : ""}
      </text>
    </svg>
  );
}

/** Lo que sube en cada planta, si no es igual en todas: su altura y sus peldaños. */
export function PeldanosPorPlanta({ pisos }: { pisos: readonly { arriba: string; alto: number; e: Pick<Escalera, "tabicas"> }[] }) {
  if (new Set(pisos.map((p) => `${p.alto.toFixed(3)} ${p.e.tabicas.join()}`)).size < 2) return null;
  return (
    <table className="tb" data-peldanos-por-planta="">
      <thead>
        <tr>
          <th>Hasta</th>
          <th>Sube m</th>
          <th>Tabicas</th>
          <th>Alto cm</th>
        </tr>
      </thead>
      <tbody>
        {[...pisos].reverse().map((p) => (
          <tr key={p.arriba}>
            <td>{p.arriba}</td>
            <td>{fmt(p.alto, 2)}</td>
            <td>{p.e.tabicas.join(" + ")}</td>
            <td>{cm(p.alto / p.e.tabicas.reduce((a, b) => a + b, 0))}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** En Propiedades: la de la subida más alta, y los peldaños de cada planta si no son iguales. */
export function SeccionEscaleraPanel({ id, modelo, escribirVarios }: { id: string; modelo: ModeloFisico; escribirVarios: (c: Readonly<Record<string, string>>) => void }) {
  const e = modelo.escaleras?.find((x) => x.id === id);
  if (!e || !sePuedeDibujar(e)) return null;
  const pisos = pisosEscalera(modelo, e).map((x) => ({ arriba: x.arriba, alto: x.z1 - x.z0, e: x.e })).filter((x) => x.alto > 0);
  if (!pisos.length) return null;
  const alta = pisos.reduce((a, b) => (b.alto > a.alto ? b : a));
  const tabicas = pisos.map((p) => p.alto / p.e.tabicas.reduce((a, b) => a + b, 0));
  const max = e.restringida ? LIMITES_SUA.restringida.tabicaMax : LIMITES_SUA.general.tabicaMax;
  // Con una tabica demasiado alta o demasiado distinta de una planta a otra, ofrece repartirlos de nuevo
  const mal = Math.max(...tabicas) > max + 1e-6 || Math.max(...tabicas) - Math.min(...tabicas) > 0.01 + 1e-6;
  const n = mal ? conPeldanos(modelo, e, { max: e.restringida ? max : LIMITES_SUA.general.tabicaPublico }) : null;
  const cambia = n && JSON.stringify([n.tabicas, n.pisos]) !== JSON.stringify([e.tabicas, e.pisos]);
  return (
    <>
      <SeccionEscaleraCroquis e={escaleraDelPiso(e, alta.arriba)} alto={alta.alto} />
      <PeldanosPorPlanta pisos={pisos} />
      {cambia && (
        <div className="msj warn">
          <p>Con estas alturas, los peldaños salen de {cm(Math.min(...tabicas))} a {cm(Math.max(...tabicas))} cm.</p>
          <button type="button" className="btn" onClick={() => escribirVarios({ tabicas: n.tabicas.join(" + "), pisos: (n.pisos ?? []).map((x) => `${x.planta}: ${x.tabicas.join(" + ")}`).join("; ") })}>
            Repartir los peldaños
          </button>
        </div>
      )}
    </>
  );
}
