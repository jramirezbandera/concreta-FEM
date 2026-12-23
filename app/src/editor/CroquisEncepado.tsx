/**
 * Fase EP3 (`docs/fem3d/encepados.md` §8): el encepado de un pilar, a escala (su planta con los
 * micropilotes y sus tirantes, y su sección con el canto y las armaduras), y el micropilote de la obra
 * dentro del terreno por capas, con la sección de su tubo. Siguen a lo que se escribe en el banco.
 *
 * Dónde van los micropilotes, el contorno y los tirantes lo dicen las funciones de la comprobación.
 */
import type { ReactNode } from "react";
import { posicionesMicropilotes, type CapaTerreno, type Encepado, type MicropiloteProyecto } from "../../../src/comprobaciones/armadoEncepados.ts";
import { plantaEncepado } from "../../../src/comprobaciones/comprobar/encepados.ts";
import { tirantesEncepado } from "../../../src/comprobaciones/dibujoEncepado.ts";
import type { GeometriaParte } from "../../../src/visor/comprobaciones.ts";
import { fmt } from "../fmt.ts";
import { Entrada, en, ru } from "./CroquisArmado.tsx";
import { useLetra } from "./CroquisForjado.tsx";

const pos = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x > 0;
const PLACA_POR_DEFECTO = 200;

export function CroquisEncepado({ g, armado, recubrimiento, activo, soloPlanta = false }: { /** En Propiedades, a su ancho: la planta sola. */ soloPlanta?: boolean; g: Extract<GeometriaParte, { tipo: "encepado" }>; armado: Partial<Encepado> | undefined; recubrimiento: number; activo: string | null }) {
  const [W, H] = [520, 262];
  const wv = soloPlanta ? 270 : W;
  const [svg, letra] = useLetra(wv);
  const e = armado;
  const p = g.pilar;
  if (!p) return <div className="croquis croquis-vacio">La sección del pilar no es rectangular ni circular: el encepado no se dibuja.</div>;
  if (!e || !pos(e.n) || !pos(e.separacion) || !pos(e.h)) return <div className="croquis croquis-vacio">Sin medidas: escriba cuántos micropilotes, su separación y el canto, o «Proponer».</div>;
  const completo = { ...e, giro: e.giro ?? 0 } as Encepado & { n: 2 | 3 | 4 | 6; separacion: number; h: number; giro: 0 | 90 };
  const c = plantaEncepado(p, completo, g.micropilote?.placa ?? PLACA_POR_DEFECTO, g.perforacion);
  const ms = c ? (posicionesMicropilotes(completo) as [number, number][]) : [];
  if (!c || !ms.length) return <div className="croquis croquis-vacio">Con estas medidas no sale un encepado: un encepado lleva 2, 3, 4 o 6 micropilotes.</div>;
  const contorno = c as [number, number][];
  const [xs, ys] = [contorno.map((q) => q[0]), contorno.map((q) => q[1])];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  // La planta, a la izquierda, con sitio para las cotas a la izquierda y abajo
  const [wp, hp] = [262, H - 14];
  const k = Math.min((wp - 56) / (x1 - x0), (hp - 48) / (y1 - y0));
  const [ox, oy] = [42 + (wp - 56 - (x1 - x0) * k) / 2, 18 + (hp - 48 - (y1 - y0) * k) / 2];
  const X = (x: number) => ox + (x - x0) * k;
  const Y = (y: number) => oy + (y1 - y) * k;
  const puntos = (l: readonly (readonly [number, number])[]) => l.map((q) => `${X(q[0]).toFixed(1)},${Y(q[1]).toFixed(1)}`).join(" ");
  const conTirantes = pos(e.inferior?.diametro) && pos(e.inferior?.nx);
  const barras = conTirantes ? tirantesEncepado(completo, ms, contorno, g.perforacion, recubrimiento) : [];
  const rp = Math.max(3, (g.perforacion / 2000) * k);
  // Las reacciones, sólo si son de estos micropilotes (al cambiar cuántos, se vuelven a comprobar)
  const cargas = g.micropilotes?.length === ms.length ? g.micropilotes : null;
  // La sección, por la fila de los dos primeros (girado 90°, según y): el canto con sus armaduras y el arranque de los micropilotes
  const [sx0, sw] = [wp + 14, W - wp - 34];
  const girado = completo.giro === 90;
  const [u0, u1] = girado ? [y0, y1] : [x0, x1];
  const lado = girado ? p.cy : p.cx;
  const ancho = u1 - u0;
  const h = e.h;
  const ks = Math.min((sw - 30) / ancho, (H - 100) / h);
  const [sx, sy] = [sx0 + (sw - 26 - ancho * ks) / 2, 26 + 26];
  const SX = (x: number) => sx + (x - u0) * ks;
  const SY = (z: number) => sy + (h - z) * ks;
  const rec = recubrimiento / 1000;
  const abajo = Math.min(H - 26, SY(0) + 38);
  // En el de tres, la sección pasa por la fila de dos (su y es la de los dos primeros)
  const enSeccion = [...new Map(ms.map((q) => (girado ? q[1] : q[0])).map((u) => [Math.round(u * 1000), u])).values()].sort((a, b) => a - b);
  const zInf = rec + (e.inferior?.diametro ?? 0) / 2000;
  const zSup = h - rec - (e.superior?.diametro ?? 0) / 2000;
  const caras: number[] = [];
  if (pos(e.caras?.separacion)) for (let z = rec + 0.05 + e.caras!.separacion! / 1000; z < h - rec - 0.05 && caras.length < 30; z += e.caras!.separacion! / 1000) caras.push(z);
  const cercos: number[] = [];
  if (pos(e.cercos?.separacion)) for (let x = u0 + rec; x <= u1 - rec + 1e-9 && cercos.length < 60; x += e.cercos!.separacion! / 1000) cercos.push(x);
  const cota = (a: [number, number], b: [number, number]) => <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />;
  // La cota de la separación (en el de tres, la de su fila de dos)
  const [a, b] = e.n === 3 ? [ms[1]!, ms[2]!] : [ms[0]!, ms[1]!];
  const horizontal = Math.abs(a[1] - b[1]) < 1e-6;
  const yc = Y(y0) + 14;
  const xc = X(x0) - 12;
  const inf = e.inferior;
  const banda = e.n === 2 ? "" : " por banda";
  return (
    <figure className="croquis" data-croquis-armado="encepado">
      <svg ref={svg} style={letra} viewBox={`0 0 ${wv} ${H}`} width={wv} height={H} role="img" aria-label="Planta y sección del encepado con sus micropilotes y sus armaduras">
        <text x={(X(x0) + X(x1)) / 2} y={11} textAnchor="middle" className="ca-titulo">
          Planta
        </text>
        <polygon points={puntos(contorno)} className="cq-hormigon" {...ru(activo, ["n", "separacion", "separacionX"])} />
        {barras.map((l, i) => (
          <line key={i} x1={X(l[0]![0])} y1={Y(l[0]![1])} x2={X(l[1]![0])} y2={Y(l[1]![1])} className="ca-linea" data-grupo="inferior" {...ru(activo, ["inferior"])} style={{ strokeWidth: 1 }} />
        ))}
        {ms.map((q, i) => (
          <g key={i} data-micropilote={i}>
            <circle cx={X(q[0])} cy={Y(q[1])} r={rp} className="cq-micropilote" {...ru(activo, ["n"])} />
            {cargas && (
              <text x={X(q[0])} y={Y(q[1]) + (q[1] >= (y0 + y1) / 2 ? -rp - 4 : rp + 11)} textAnchor="middle" className="ca-dato-micropilote">
                {fmt(cargas[i]!.maxima, 0)}
              </text>
            )}
          </g>
        ))}
        {p.circular ? <circle cx={X(0)} cy={Y(0)} r={(p.cx / 2) * k} className="cq-hormigon ca-pilar" /> : <rect x={X(-p.cx / 2)} y={Y(p.cy / 2)} width={p.cx * k} height={p.cy * k} className="cq-hormigon ca-pilar" />}
        <g className="cq-cota" {...ru(activo, ["separacion"])}>
          {horizontal ? (
            <>
              {cota([X(a[0]), yc], [X(b[0]), yc])}
              {cota([X(a[0]), yc - 4], [X(a[0]), yc + 4])}
              {cota([X(b[0]), yc - 4], [X(b[0]), yc + 4])}
              <text x={(X(a[0]) + X(b[0])) / 2} y={yc + 13} textAnchor="middle">
                {fmt(Math.abs(b[0] - a[0]), 2)} m
              </text>
            </>
          ) : (
            <>
              {cota([xc, Y(a[1])], [xc, Y(b[1])])}
              {cota([xc - 4, Y(a[1])], [xc + 4, Y(a[1])])}
              {cota([xc - 4, Y(b[1])], [xc + 4, Y(b[1])])}
              <text x={xc - 6} y={(Y(a[1]) + Y(b[1])) / 2} textAnchor="middle" transform={`rotate(-90 ${xc - 6} ${(Y(a[1]) + Y(b[1])) / 2})`}>
                {fmt(Math.abs(b[1] - a[1]), 2)} m
              </text>
            </>
          )}
        </g>
        {!soloPlanta && (
        <g>
        <text x={SX((u0 + u1) / 2)} y={11} textAnchor="middle" className="ca-titulo">
          Sección
        </text>
        {/* Los micropilotes, por debajo del encepado, cortados */}
        {enSeccion.map((x) => {
          const r = Math.max(2.5, (g.perforacion / 2000) * ks);
          return (
            <g key={x}>
              <rect x={SX(x) - r} y={SY(0) - Math.min(6, h * ks * 0.12)} width={2 * r} height={abajo - SY(0) + Math.min(6, h * ks * 0.12)} className="cq-micropilote" />
              <path d={`M${SX(x) - r - 4} ${abajo + 3}l${r + 4} -6l0 6l${r + 4} -6`} className="cq-corte" />
            </g>
          );
        })}
        <rect x={SX(-(lado / 2))} y={sy - 24} width={lado * ks} height={24} className="cq-hormigon ca-pilar" />
        <rect x={SX(u0)} y={SY(h)} width={ancho * ks} height={h * ks} className="cq-hormigon" {...ru(activo, ["h"])} />
        <g className="ca-cerco" data-fino {...ru(activo, ["cercos"])}>
          {cercos.map((x) => (
            <line key={x} x1={SX(x)} x2={SX(x)} y1={SY(rec)} y2={SY(h - rec)} />
          ))}
        </g>
        {caras.map((z) => (
          <line key={z} x1={SX(u0 + rec)} x2={SX(u1 - rec)} y1={SY(z)} y2={SY(z)} className="ca-linea" data-grupo="piel" {...ru(activo, ["caras"])} />
        ))}
        {conTirantes && <path d={`M${SX(u0 + rec)} ${SY(Math.min(h - rec, zInf + 0.35 * h))}V${SY(zInf)}H${SX(u1 - rec)}V${SY(Math.min(h - rec, zInf + 0.35 * h))}`} className="ca-linea" data-grupo="inferior" {...ru(activo, ["inferior"])} />}
        {pos(e.superior?.n) && pos(e.superior?.diametro) && <line x1={SX(u0 + rec)} x2={SX(u1 - rec)} y1={SY(zSup)} y2={SY(zSup)} className="ca-linea" data-grupo="superior" {...ru(activo, ["superior"])} />}
        <g className="cq-cota" {...ru(activo, ["h"])}>
          {cota([SX(u1) + 12, SY(0)], [SX(u1) + 12, SY(h)])}
          {cota([SX(u1) + 8, SY(0)], [SX(u1) + 16, SY(0)])}
          {cota([SX(u1) + 8, SY(h)], [SX(u1) + 16, SY(h)])}
          <text x={SX(u1) + 26} y={SY(h / 2)} textAnchor="middle" transform={`rotate(-90 ${SX(u1) + 26} ${SY(h / 2)})`}>
            {fmt(h, 2)} m
          </text>
        </g>
        <text x={SX((u0 + u1) / 2)} y={H - 6} textAnchor="middle">
          {fmt(x1 - x0, 2)} × {fmt(y1 - y0, 2)} m en planta
        </text>
        </g>
        )}
      </svg>
      <figcaption>
        {conTirantes && (
          <Entrada grupo="inferior" {...en(activo, ["inferior"])}>
            Tirantes: {inf!.nx}Ø{inf!.diametro}
            {(e.n === 4 || e.n === 6) && pos(inf!.ny) && inf!.ny !== inf!.nx ? ` y ${inf!.ny}Ø${inf!.diametro}` : ""}
            {banda}
          </Entrada>
        )}
        {pos(e.superior?.n) && (
          <Entrada grupo="superior" {...en(activo, ["superior"])}>
            Superior: {e.superior!.n}Ø{e.superior!.diametro}
            {banda}
          </Entrada>
        )}
        {pos(e.cercos?.separacion) && (
          <Entrada grupo="cercos" {...en(activo, ["cercos"])}>
            Cercos Ø{e.cercos!.diametro}/{e.cercos!.separacion}
          </Entrada>
        )}
        {pos(e.caras?.separacion) && (
          <Entrada grupo="piel" {...en(activo, ["caras"])}>
            Caras Ø{e.caras!.diametro}/{e.caras!.separacion}
          </Entrada>
        )}
        {pos(e.malla?.separacion) && <span className="ca-entrada">Malla Ø{e.malla!.diametro}/{e.malla!.separacion} arriba y abajo</span>}
        {cargas && <span className="ca-dato">En cada micropilote, su mayor compresión, kN{g.resiste ? ` (resiste ${fmt(g.resiste.compresion, 0)})` : ""}.</span>}
      </figcaption>
    </figure>
  );
}

/** Sin ceros de más: «0,12», «0,125». */
const corto = (x: number) => fmt(x, Math.abs(x * 100 - Math.round(x * 100)) < 1e-9 ? 2 : 3);
const NOMBRE_CAPA: Record<CapaTerreno["tipo"], string> = { granular: "Granular", cohesivo: "Cohesivo" };

/** El terreno por capas con un micropilote dentro, a escala en vertical. `cabeza`, m del modelo; sin ella no hay micropilote. */
export function PerfilTerreno({ capas, cota, nivelFreatico, cabeza, base, longitud, activo = null, alto = 300, ancho = 330, sinMicropilote = false }: { /** Sólo el terreno (Datos de la obra). */ sinMicropilote?: boolean; capas: readonly Partial<CapaTerreno>[]; cota: number; nivelFreatico?: number | undefined; cabeza?: number | undefined; /** La cara superior del encepado. */ base?: number | undefined; longitud?: number | undefined; activo?: string | null; alto?: number; ancho?: number }): ReactNode {
  const W = ancho;
  const H = alto;
  const buenas = capas.filter((c) => pos(c.espesor));
  if (!buenas.length) return null;
  const fondoCapas = cota - buenas.reduce((s, c) => s + c.espesor!, 0);
  const punta = cabeza !== undefined && pos(longitud) ? cabeza - longitud : undefined;
  const zTecho = Math.max(cota, base ?? -Infinity, cabeza ?? -Infinity);
  // Con una última capa muy gruesa, el dibujo acaba un poco por debajo de la punta
  const zFondo = punta === undefined ? Math.max(fondoCapas, cota - 25) : Math.min(punta - 1, Math.max(fondoCapas, punta - Math.max(2, 0.25 * (zTecho - punta))));
  const k = (H - 34) / Math.max(1, zTecho - zFondo);
  const Z = (z: number) => 16 + (zTecho - z) * k;
  const [xi, xd] = [46, W - 8];
  const xm = xi + 46;
  const xt = sinMicropilote ? xi + 8 : xm + 22;
  let z = cota;
  const filas = buenas.flatMap((c, i) => {
    const [arriba, abajo] = [z, z - c.espesor!];
    z = abajo;
    if (arriba <= zFondo) return [];
    return [{ c, i, arriba, abajo: Math.max(abajo, zFondo), corta: abajo < zFondo - 1e-9 }];
  });
  return (
    <g data-perfil-terreno>
      {filas.map(({ c, i, arriba, abajo, corta }) => (
        <g key={i} data-capa={i}>
          <rect x={xi} y={Z(arriba)} width={xd - xi} height={Math.max(0.5, Z(abajo) - Z(arriba))} className="cq-capa" data-tipo={c.tipo ?? "granular"} />
          <text x={xi - 5} y={Z(arriba) + 4} textAnchor="end">
            {fmt(arriba, 2)}
          </text>
          {Z(abajo) - Z(arriba) >= 13 && (
            <text x={xt} y={(Z(arriba) + Z(abajo)) / 2 + (Z(abajo) - Z(arriba) >= 36 ? -2 : 4)} className="ca-titulo">
              {c.nombre || NOMBRE_CAPA[c.tipo ?? "granular"]}
            </text>
          )}
          {Z(abajo) - Z(arriba) >= 36 && (
            <text x={xt} y={(Z(arriba) + Z(abajo)) / 2 + 14}>
              {pos(c.rflim) ? `${corto(c.rflim)} MPa` : "sin fuste"}
              {pos(c.nspt) ? ` · N ${fmt(c.nspt, 0)}` : pos(c.su) ? ` · su ${fmt(c.su, 0)} kPa` : ""}
            </text>
          )}
          {corta && <path d={`M${xi} ${Z(abajo)}l12 -5l6 10l12 -5H${xd}`} className="cq-corte" />}
        </g>
      ))}
      {nivelFreatico !== undefined && cota - nivelFreatico > zFondo && (
        <g data-nivel-freatico>
          <line x1={xi} x2={xd} y1={Z(cota - nivelFreatico)} y2={Z(cota - nivelFreatico)} className="cq-agua" />
          <path d={`M${xd - 16} ${Z(cota - nivelFreatico) - 9}h10l-5 8z`} className="cq-agua-marca" />
        </g>
      )}
      {cabeza !== undefined && (
        <g>
          {base !== undefined && base > cabeza && <rect x={xm - 24} y={Z(base)} width={48} height={Math.max(3, Z(cabeza) - Z(base))} className="cq-hormigon" />}
          {punta !== undefined && (
            <>
              <rect x={xm - 4} y={Z(cabeza)} width={8} height={Z(punta) - Z(cabeza)} className="cq-micropilote" data-activo={activo === "longitud" || undefined} data-ruta="longitud" />
              <g className="cq-cota" data-activo={activo === "longitud" || undefined} data-ruta="longitud">
                <line x1={xm - 18} x2={xm - 18} y1={Z(cabeza)} y2={Z(punta)} />
                <line x1={xm - 22} x2={xm - 14} y1={Z(cabeza)} y2={Z(cabeza)} />
                <line x1={xm - 22} x2={xm - 14} y1={Z(punta)} y2={Z(punta)} />
                <text x={xm - 23} y={(Z(cabeza) + Z(punta)) / 2} textAnchor="middle" transform={`rotate(-90 ${xm - 23} ${(Z(cabeza) + Z(punta)) / 2})`}>
                  {fmt(longitud!, 2)} m
                </text>
              </g>
              <text x={xi - 5} y={Z(punta) + 4} textAnchor="end" className="ca-titulo">
                {fmt(punta, 2)}
              </text>
            </>
          )}
        </g>
      )}
    </g>
  );
}

/** El micropilote de la obra: el terreno por capas con él dentro, y su sección (la perforación, el tubo y la placa de la cabeza). */
export function CroquisMicropilote({ g, armado, activo, soloPerfil = false }: { /** En Propiedades, a su ancho: el terreno con él dentro, sin su sección. */ soloPerfil?: boolean; g: Extract<GeometriaParte, { tipo: "micropilote" }>; armado: Partial<MicropiloteProyecto> | undefined; activo: string | null }) {
  const conCapas = !g.tope && g.capas.length > 0;
  const sinSeccion = soloPerfil && conCapas;
  const [W, H] = [sinSeccion ? 330 : 520, 320];
  const [svg, letra] = useLetra(W);
  const [de, e] = [armado?.tubo?.de, armado?.tubo?.e];
  const placa = armado?.placa;
  const xs = conCapas ? 432 : W / 2;
  const mayor = Math.max(g.perforacion, (pos(placa) ? placa : 0) * 1.0);
  const k = 116 / mayor;
  return (
    <figure className="croquis" data-croquis-armado="micropilote">
      <svg ref={svg} style={letra} viewBox={`0 0 ${W} ${conCapas ? H : 204}`} width={W} height={conCapas ? H : 204} role="img" aria-label="El micropilote en el terreno y su sección">
        {conCapas && <PerfilTerreno capas={g.capas} cota={g.cota} nivelFreatico={g.nivelFreatico} cabeza={g.cabeza} base={g.base} longitud={armado?.longitud} activo={activo} alto={H} />}
        {!sinSeccion && (
        <g>
          <text x={xs} y={11} textAnchor="middle" className="ca-titulo">
            Sección y placa
          </text>
          {pos(placa) && <rect x={xs - (placa * k) / 2} y={84 - (placa * k) / 2} width={placa * k} height={placa * k} className="cq-placa" {...ru(activo, ["placa", ""])} />}
          <circle cx={xs} cy={84} r={(g.perforacion * k) / 2} className="cq-micropilote" />
          {pos(de) && pos(e) && 2 * e < de && <circle cx={xs} cy={84} r={((de - e) * k) / 2} className="cq-tubo" style={{ strokeWidth: Math.max(1.5, e * k) }} {...ru(activo, ["tubo"])} />}
          <text x={xs} y={160} textAnchor="middle">
            Perforación Ø{fmt(g.perforacion, 0)}
          </text>
          {pos(de) && pos(e) && (
            <text x={xs} y={178} textAnchor="middle" className="ca-titulo">
              Tubo Ø{fmt(de, 1)} × {fmt(e, 1)}
            </text>
          )}
          {pos(placa) && (
            <text x={xs} y={pos(de) && pos(e) ? 196 : 178} textAnchor="middle">
              Placa {fmt(placa, 0)} × {fmt(placa, 0)}
            </text>
          )}
        </g>
        )}
      </svg>
      <figcaption>
        <span className="ca-dato">
          {g.tope
            ? `Lo que resiste cada micropilote lo ha dado usted: ${fmt(g.tope.compresion, 0)} kN a compresión${g.tope.traccion !== undefined ? ` y ${fmt(g.tope.traccion, 0)} a tracción` : ""}, de cálculo.`
            : conCapas
              ? `El terreno de los Datos de la obra, con la cota de cada capa${g.nivelFreatico !== undefined ? " y el nivel freático" : ""}.`
              : "Falta el terreno por capas (o el tope de un micropilote), en Datos de la obra."}
        </span>
      </figcaption>
    </figure>
  );
}
