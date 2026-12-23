/**
 * El alzado del gestor de plantas (GE3, rehecho en la interfaz v5): el edificio de verdad (la silueta
 * de «Situación», con las piezas del modelo) y, sobre él, lo que se escribe. La altura de cada tramo va
 * en su cota y la de cada forjado, en su nivel; un clic en un nivel lo elige, y un «+» en un hueco pone
 * plantas ahí. Lo que aún no está en el modelo, en azul y a trazos.
 *
 * Sin piezas (una obra que empieza), tres pilares de muestra. Lo dibujado va con una tabla oculta que
 * dice lo mismo para un lector de pantalla.
 */
import { useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { cotasPlantas } from "../../../src/compilador/cotas.ts";
import type { ModeloFisico, Planta } from "../../../src/compilador/fisico.ts";
import { caja, n1, silueta, type P2 } from "../armazon/Situacion.tsx";
import { cota, fmt, plural } from "../fmt.ts";

/** Ancho del dibujo y dónde va cada cosa: el nombre, el edificio, las alturas y las cotas. */
const W = 456;
const X_EDIF: P2 = [130, 316];
const X_COTA = 334;
const X_NIVEL = 396;
const MIN_FILA = 46;
const PX_M = 44;
const MAX_ALTO = 360;
const ARRIBA = 20;
const ABAJO = 26;
const MAX_ID = 10;
const MAX_NOMBRE = 15;

const TIPO: Readonly<Record<string, string>> = { sotano: "Sótano", cubierta: "Cubierta", escalon: "Escalón" };
const corto = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

/** Dónde se ponen las plantas nuevas. */
export interface Hueco {
  donde: "encima" | "debajo";
  de: string;
}

/** Una caja del dibujo o de la ficha: enseña `valor` y, mientras se escribe (o si no vale), lo escrito. */
export function useEscrito(valor: string, mal: boolean, onCambio: (t: string) => void) {
  const [txt, setTxt] = useState<string | null>(null);
  return {
    value: txt ?? valor,
    onChange: (e: { target: { value: string } }) => {
      setTxt(e.target.value);
      onCambio(e.target.value);
    },
    onBlur: () => {
      if (!mal) setTxt(null);
    },
  };
}

function Caja({ clase, y, valor, etiqueta, mal, pista, onCambio }: { clase: string; y: number; valor: string; etiqueta: string; mal: boolean; pista: string; onCambio: (t: string) => void }) {
  const x = useEscrito(valor, mal, onCambio);
  return <input className={`apl-caja ${clase}`} style={{ top: y - 12 }} inputMode="decimal" aria-label={etiqueta} aria-invalid={mal || undefined} title={pista} onFocus={(e) => e.target.select()} {...x} />;
}

export function AlzadoPlantas({
  modelo,
  nuevas,
  elegida,
  onElegir,
  onHueco,
  onEscribir,
  mal,
  pie,
}: {
  /** El modelo con lo que se está cambiando. */
  modelo: ModeloFisico;
  nuevas: ReadonlySet<string>;
  elegida: string | null;
  onElegir?: (id: string) => void;
  onHueco?: (h: Hueco) => void;
  /** Sin él, las alturas y las cotas sólo se leen (el primer paso de una obra nueva). */
  onEscribir?: (id: string, campo: "altura" | "cota", texto: string) => void;
  /** La caja que no vale: «<id>:altura» o «<id>:cota». */
  mal?: string | null;
  pie?: ReactNode;
}) {
  const plantas = modelo.plantas;
  const { cotas, total, ys, yFin, dibujo, yCero } = useMemo(() => {
    const cotas = cotasPlantas(plantas);
    const total = plantas.reduce((s, p, i) => s + (i > 0 ? (p.altura ?? 0) : 0), 0);
    const k = total > 0 ? Math.min(PX_M, MAX_ALTO / total) : PX_M;
    const ys: number[] = [];
    plantas.forEach((p, i) => ys.push(i === 0 ? ARRIBA : ys[i - 1]! + Math.max(MIN_FILA, (p.altura ?? 0) * k)));
    const yFin = ys[ys.length - 1] ?? ARRIBA;
    const conCotas = cotas.every((c) => c !== null);
    // De una cota a su sitio: lineal entre dos plantas (dos muy juntas se separan para que quepan sus cajas)
    const yDe = (z: number): number => {
      if (z >= cotas[0]!) return ys[0]! - Math.min((z - cotas[0]!) * k, ARRIBA - 4);
      for (let i = 1; i < plantas.length; i++) {
        const [za, zb] = [cotas[i - 1]!, cotas[i]!];
        if (z >= zb) return za > zb ? ys[i]! - ((z - zb) / (za - zb)) * (ys[i]! - ys[i - 1]!) : ys[i]!;
      }
      return yFin;
    };
    return { cotas, total, ys, yFin, dibujo: conCotas && plantas.length ? silueta(modelo, yDe, k, X_EDIF) : null, yCero: conCotas && plantas.length ? yDe(0) : null };
  }, [plantas, modelo]);

  const ultima = plantas.length - 1;
  const alto = yFin + ABAJO;
  const [e0, e1] = dibujo?.ancho ?? [X_EDIF[0] + 34, X_EDIF[1] - 34];
  const [t0, t1] = [X_EDIF[0] - 8, X_EDIF[1] + 8];
  const muestra = [e0 + 5, (e0 + e1) / 2, e1 - 5];
  const hueco = dibujo?.bajoRasante;
  const yTierra = yCero !== null && yCero <= yFin ? yCero : yFin;

  return (
    <div className="apl">
      <div className="apl-cabecera" aria-hidden="true">
        <span>Altura, m</span>
        <span>Cota, m</span>
      </div>
      <div className="apl-cuerpo">
        {onHueco && plantas[0] && (
          <button type="button" className="apl-anadir" onClick={() => onHueco({ donde: "encima", de: plantas.find((p) => !nuevas.has(p.id))?.id ?? plantas[0]!.id })}>
            <Plus size={14} aria-hidden="true" />
            Añadir plantas encima
          </button>
        )}
        <div className="apl-dibujo" style={{ width: W, height: alto }}>
          <svg viewBox={`0 0 ${W} ${n1(alto)}`} width={W} height={alto} role="group" aria-label="Alzado de las plantas">
            <g pointerEvents="none">
              <path className="sit-tierra" d={hueco && yFin > yTierra ? `M${t0} ${n1(yTierra)}H${n1(hueco[0])}V${n1(yFin)}H${n1(hueco[1])}V${n1(yTierra)}H${t1}V${n1(yFin + 12)}H${t0}Z` : caja(t0, t1, yTierra, yFin + 12)} />
              {dibujo && (
                <>
                  <path className="sit-cuerpo" d={dibujo.cuerpo.join("")} />
                  <path className="sit-muro" d={dibujo.muros.join("")} />
                  <path className="sit-pilar" d={dibujo.pilares.join("")} />
                  <path className="sit-barra" d={dibujo.barras.join("")} />
                </>
              )}
              <path className="sit-rasante" d={`M${t0} ${n1(yTierra)}H${t1}`} />
            </g>
            {plantas.map((p, i) => {
              const y = ys[i]!;
              const [ya, yb] = [i === 0 ? 0 : (ys[i - 1]! + y) / 2, i === ultima ? alto : (y + ys[i + 1]!) / 2];
              const nueva = nuevas.has(p.id);
              const sub = nueva ? "nueva" : p.nombre || TIPO[p.tipo ?? ""] || (i === ultima ? "Cimentación" : "");
              const s = dibujo?.niveles.get(p.id);
              const vacia = !s || (!s.losas.length && !s.vigas.length && !s.inclinados.length);
              const abajo = i < ultima ? ys[i + 1]! : null;
              return (
                <g
                  key={i}
                  className="apl-nivel"
                  data-nueva={nueva || undefined}
                  data-elegida={p.id === elegida || undefined}
                  {...(onElegir && {
                    role: "button",
                    tabIndex: 0,
                    "aria-label": `Elegir ${p.id}`,
                    "aria-pressed": p.id === elegida,
                    onClick: () => onElegir(p.id),
                    onKeyDown: (e: KeyboardEvent) => {
                      if (e.key !== "Enter" && e.key !== " ") return;
                      e.preventDefault();
                      onElegir(p.id);
                    },
                  })}
                >
                  <title>{`${p.id}${p.nombre ? ` · ${p.nombre}` : ""}`}</title>
                  <rect className="apl-toque" x={0} y={ya} width={X_COTA - 8} height={yb - ya} />
                  <rect className="apl-banda" x={0.5} y={y - 16} width={W - 1} height={32} rx={6} />
                  {/* Lo que no está dibujado todavía: los pilares de muestra o, de una planta nueva, su caja */}
                  {abajo !== null && !dibujo && muestra.map((x) => <rect key={x} className="apl-pilar" x={x - 2} y={y} width={4} height={abajo - y} />)}
                  {abajo !== null && dibujo && nueva && <rect className="apl-caja-nueva" x={e0} y={y} width={e1 - e0} height={abajo - y} />}
                  <line className="apl-linea" x1={e1 + 4} y1={y} x2={X_NIVEL - 4} y2={y} />
                  {s && s.inclinados.length > 0 && <path className="sit-inclinado" d={s.inclinados.join("")} />}
                  {s?.vigas.map(([a, b]) => <rect key={`v${a}`} className="apl-forjado" x={a} y={y - 1.5} width={Math.max(b - a, 2)} height={3} />)}
                  {s?.losas.map(([a, b]) => <rect key={`l${a}`} className="apl-forjado" x={a - 1} y={y - 2.5} width={b - a + 2} height={5} rx={1} />)}
                  {vacia && <rect className="apl-forjado" data-vacia={(!nueva && !!dibujo && i !== ultima) || undefined} x={e0 - 4} y={y - 2.5} width={e1 - e0 + 8} height={5} rx={1} />}
                  <text className="apl-id" x={34} y={sub ? y - 1 : y + 4}>
                    {corto(p.id, MAX_ID)}
                  </text>
                  {sub && (
                    <text className="apl-sub" x={34} y={y + 12}>
                      {corto(sub, MAX_NOMBRE)}
                    </text>
                  )}
                  {/* La marca de nivel de los planos: llena, la ±0,00 */}
                  <path className="apl-marca" data-cero={cotas[i] === 0 || undefined} d={`M${X_NIVEL - 12} ${n1(y - 7)}h8l-4 7z`} />
                </g>
              );
            })}
            {/* La cadena de alturas */}
            {plantas.map((p, i) =>
              i === 0 ? null : (
                <path key={i} className="apl-cadena" data-nueva={(nuevas.has(p.id) || nuevas.has(plantas[i - 1]!.id)) || undefined} d={`M${X_COTA} ${n1(ys[i - 1]!)}V${n1(ys[i]!)}M${X_COTA - 3} ${n1(ys[i - 1]! + 3)}l6 -6M${X_COTA - 3} ${n1(ys[i]! + 3)}l6 -6`} />
              ),
            )}
          </svg>
          {plantas.map((p, i) => {
            const y = ys[i]!;
            const c = cota(cotas[i] ?? null);
            const debajo = plantas[i + 1];
            // La altura de una planta es la de su tramo de debajo (UI-15), entre los dos forjados
            const yh = debajo ? (y + ys[i + 1]!) / 2 : 0;
            const h = debajo ? fmt(debajo.altura, 2) : "";
            return (
              <div key={i} data-nueva={nuevas.has(p.id) || undefined} data-elegida={p.id === elegida || undefined}>
                {onEscribir ? (
                  <>
                    <Caja clase="apl-cota" y={y} valor={c} etiqueta={`Cota de ${p.id} en el alzado, m`} mal={mal === `${p.id}:cota`} pista={`Cota de ${p.id}: al cambiarla se mueve sólo su forjado`} onCambio={(t) => onEscribir(p.id, "cota", t)} />
                    {debajo && <Caja clase="apl-altura" y={yh} valor={h} etiqueta={`Altura de ${p.id} en el alzado, m`} mal={mal === `${p.id}:altura`} pista={`De ${debajo.id} a ${p.id}: al cambiarla suben o bajan las de encima`} onCambio={(t) => onEscribir(p.id, "altura", t)} />}
                  </>
                ) : (
                  <>
                    <span className="apl-caja apl-cota" style={{ top: y - 12 }}>
                      {c}
                    </span>
                    {debajo && (
                      <span className="apl-caja apl-altura" style={{ top: yh - 12 }}>
                        {h}
                      </span>
                    )}
                  </>
                )}
                {onHueco && debajo && !nuevas.has(p.id) && !nuevas.has(debajo.id) && (
                  <button type="button" className="apl-mas" style={{ top: yh - 10 }} aria-label={`Añadir plantas entre ${debajo.id} y ${p.id}`} title={`Añadir plantas entre ${debajo.id} y ${p.id}`} onClick={() => onHueco({ donde: "encima", de: debajo.id })}>
                    <Plus size={12} aria-hidden="true" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
        {onHueco && plantas[ultima] && (
          <button type="button" className="apl-anadir" onClick={() => onHueco({ donde: "debajo", de: [...plantas].reverse().find((p) => !nuevas.has(p.id))?.id ?? plantas[ultima]!.id })}>
            <Plus size={14} aria-hidden="true" />
            Añadir un sótano debajo
          </button>
        )}
      </div>
      <div className="apl-pie">{pie ?? `${plural(plantas.length, "planta")} · ${fmt(total, 2)} m de altura`}</div>
      <table className="sr-only" aria-label="Cómo quedan las plantas">
        <thead>
          <tr>
            <th>Planta</th>
            <th>altura</th>
            <th>cota</th>
          </tr>
        </thead>
        <tbody>
          {plantas.map((p, i) => (
            <tr key={i}>
              <td>{nuevas.has(p.id) ? `${p.id} · nueva` : p.id}</td>
              <td>{plantas[i + 1]?.altura == null ? "—" : fmt(plantas[i + 1]!.altura, 2)}</td>
              <td>{cota(cotas[i] ?? null)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Un nivel en pequeño, para las tarjetas de tipo: tres forjados, el terreno y, en azul, el de ese tipo. */
export function MiniPlanta({ tipo }: { tipo: Planta["tipo"] | "" }) {
  const ys = tipo === "escalon" ? [6, 11, 21] : [5, 13, 21];
  const cual = tipo === "sotano" ? 2 : tipo === "cubierta" || tipo === "escalon" ? 0 : 1;
  const suelo = tipo === "sotano" ? 13 : 21;
  return (
    <svg viewBox="0 0 32 28" width={32} height={28} aria-hidden="true" className="apl-mini">
      <path className="sit-tierra" d={tipo === "sotano" ? "M1 13H7V21H25V13H31V26H1Z" : "M1 21H31V26H1Z"} />
      <path className="apl-mini-pilar" d={`M9 ${ys[0]}V${ys[2]}M23 ${ys[0]}V${ys[2]}`} />
      <path className="apl-mini-suelo" d={tipo === "sotano" ? "M1 13H7M25 13H31" : `M1 ${suelo}H31`} />
      {ys.map((y, i) => (
        <path key={y} className="apl-mini-forjado" data-on={i === cual || undefined} d={`M7 ${y}H25`} />
      ))}
    </svg>
  );
}
