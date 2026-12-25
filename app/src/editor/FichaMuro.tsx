/**
 * Los muros en Propiedades (fase MU1, `docs/fem3d/muros.md` §4.1).
 *
 * - **Los tramos y sus huecos** (`AlzadoMuroPanel`, el croquis del grupo «Tramos y huecos»): la planta
 *   del muro, con sus tramos numerados (un clic elige uno), y debajo el alzado de ése, con las plantas
 *   que atraviesa y sus huecos con sus medidas. Tramo a tramo y no desarrollado entero: un sótano de
 *   52 × 3 m quedaba en una tira de 11 px. Un clic en un hueco lo elige; arrastrarlo lo mueve y sus
 *   esquinas lo estiran, a 5 cm (lo que suelta es un paso de deshacer). «Añadir hueco».
 * - **Los empujes, en sección** (`SeccionEmpuje`): el muro cortado, el terreno a su lado y la ley.
 * - **El empuje desde el terreno** (`EmpujesMuro`, MU-c): K₀ (por defecto, el muro de sótano) o Ka de
 *   Coulomb, con el peso de las tierras de la obra, la sobrecarga y el nivel freático. Escribe las
 *   cargas `empuje` del caso que se elija (o de uno nuevo «Empuje del terreno»), en un paso.
 * - **La ficha de un hueco** (`FichaHuecos`): ancho, alto, posición y alféizar; varios, «Borrar».
 */
import { Plus, Trash2 } from "lucide-react";
import { esFabrica } from "../../../src/compilador/fabrica.ts";
import { useRef, useState, type PointerEvent as EventoPuntero } from "react";
import type { HuecoMuro, ModeloFisico } from "../../../src/compilador/fisico.ts";
import { DATOS_TERRENO } from "../../../src/agente/obra.ts";
import { alzadoMuro, borrarHuecos, cambiarHueco, crearHueco, empujesDesdeTerreno, leerIdHueco, leyEmpuje, nombreHueco, problemaHueco, problemaTerreno, type AlzadoMuro, type ResultadoMuro, type TerrenoEmpuje } from "../../../src/editor/muros.ts";
import type { Operacion } from "../../../src/editor/operaciones.ts";
import { idNuevo } from "../../../src/editor/tablas.ts";
import { IcHueco } from "../armazon/iconos.tsx";
import { Cabecera, Seccion } from "../componentes/comunes.tsx";
import { useVisor } from "../contexto.ts";
import { NumeroCampo } from "../dibujo/Plantilla.tsx";
import { coma as comaTexto } from "../fmt.ts";
import { useLetra } from "./CroquisForjado.tsx";

const coma = (x: number, d = 2) => comaTexto(String(Number(x.toFixed(d)) + 0));
/** El paso al que se arrastran los huecos en el croquis, m. */
const PASO = 0.05;
const aPaso = (v: number) => Math.round(v / PASO) * PASO;

// ─── El alzado desarrollado ─────────────────────────────────────────────────────────────────────

const W = 262;
const M = 14;
/** Ancho a la derecha para los nombres de las plantas, px. */
const DER = 46;
const ALTO_MAX = 190;
/** El alto mínimo con el que se dibuja un muro, px: un tramo largo y bajo se estira en vertical (y se dice). */
const ALTO_MIN = 46;

/** Lo que se arrastra: el hueco i, entero o por una esquina. */
interface Arrastre {
  i: number;
  que: "mover" | "e0" | "e1" | "e2" | "e3";
  x0: number;
  y0: number;
  h: HuecoMuro;
  movido: boolean;
}

/** La planta del muro: sus tramos numerados en el orden en que se dibujaron; un clic elige uno. */
function PlantaMuro({ a, tramo, elegir }: { a: AlzadoMuro; tramo: number; elegir: (i: number) => void }) {
  const [svg, letra] = useLetra(W);
  const ps = a.muro.puntos;
  const caja = [Math.min(...ps.map((p) => p[0])), Math.min(...ps.map((p) => p[1])), Math.max(...ps.map((p) => p[0])), Math.max(...ps.map((p) => p[1]))] as const;
  const m = 20;
  const k = Math.min((W - 2 * m) / Math.max(caja[2] - caja[0], 1e-9), 84 / Math.max(caja[3] - caja[1], 1e-9));
  const H = (caja[3] - caja[1]) * k + 2 * m;
  const x0 = (W - (caja[2] - caja[0]) * k) / 2;
  const P = (p: readonly number[]): [number, number] => [x0 + (p[0]! - caja[0]) * k, m + (caja[3] - p[1]!) * k];
  // El lado de las tierras, si todos los empujes van por el mismo
  const lados = [...new Set(a.empujes.map((e) => e.lado))];
  return (
    <svg ref={svg} style={letra} viewBox={`0 0 ${W} ${H.toFixed(1)}`} width={W} height={H} role="group" aria-label={`Planta del muro: ${a.tramos.length} tramos`}>
      {a.tramos.map((t) => {
        const [A, B] = [P(t.a), P(t.b)];
        const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
        const u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L] as const;
        // La derecha del muro, mirando de su primer punto al último (en pantalla, con la y hacia abajo)
        const d = [-u[1], u[0]] as const;
        const s = lados.length === 1 && lados[0] === "izquierdo" ? -1 : 1;
        const n = Math.max(2, Math.round(L / 9));
        const c = [(A[0] + B[0]) / 2 - s * d[0] * 11, (A[1] + B[1]) / 2 - s * d[1] * 11] as const;
        const linea = `M${A.map((v) => v.toFixed(1)).join(" ")}L${B.map((v) => v.toFixed(1)).join(" ")}`;
        return (
          <g key={t.i} className="cq-tramo" data-tramo={t.i} data-activo={t.i === tramo || undefined} role="button" tabIndex={0} aria-pressed={t.i === tramo} aria-label={`Tramo ${t.i + 1}, ${coma(t.s1 - t.s0)} m`} onClick={() => elegir(t.i)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), elegir(t.i))}>
            <title>{`Tramo ${t.i + 1}: ${coma(t.s1 - t.s0)} m`}</title>
            {lados.length === 1 && (
              <path
                className="cq-tierras"
                d={Array.from({ length: n }, (_, i) => {
                  const q = ((i + 0.5) / n) * L;
                  const o = [A[0] + u[0] * q + s * d[0] * 3.5, A[1] + u[1] * q + s * d[1] * 3.5] as const;
                  return `M${o[0].toFixed(1)} ${o[1].toFixed(1)}l${(s * d[0] * 5 - u[0] * 3).toFixed(1)} ${(s * d[1] * 5 - u[1] * 3).toFixed(1)}`;
                }).join("")}
              />
            )}
            <path className="cq-tramo-eje" d={linea} />
            {/* Dónde tiene huecos */}
            {a.huecos
              .filter((h) => h.tramo === t.i)
              .map((h) => {
                const [q0, q1] = [((h.desde - t.s0) / (t.s1 - t.s0)) * L, ((h.hasta - t.s0) / (t.s1 - t.s0)) * L];
                return <path key={h.id} className="cq-tramo-hueco" d={`M${(A[0] + u[0] * q0).toFixed(1)} ${(A[1] + u[1] * q0).toFixed(1)}L${(A[0] + u[0] * q1).toFixed(1)} ${(A[1] + u[1] * q1).toFixed(1)}`} />;
              })}
            <path className="cq-tramo-clic" d={linea} />
            <text x={c[0]} y={c[1] + 4} textAnchor="middle">
              {t.i + 1}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function AlzadoMuroPanel({ id }: { id: string }) {
  const { proyecto, setElegidos } = useVisor();
  const ed = proyecto.edicion;
  const [svg, letra] = useLetra(W);
  const [arr, setArr] = useState<Arrastre | null>(null);
  const [vista, setVista] = useState<HuecoMuro | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [elegido, setElegido] = useState<{ muro: string; i: number } | null>(null);
  const ref = useRef<Arrastre | null>(null);
  if (!ed) return null;
  const m = ed.proyecto.modelo;
  const a = alzadoMuro(m, id);
  if (!a || !a.largo) return null;
  if (a.alto === null || a.alto <= 0) return <div className="croquis croquis-vacio">Sin el alzado: falta la cota de alguna de sus plantas.</div>;
  const alto = a.alto;
  // El tramo que se ve: el elegido en la planta o, si no, el primero con huecos
  const pedido = elegido?.muro === id ? a.tramos[elegido.i] : undefined;
  const tramo = pedido ?? a.tramos.find((t) => a.huecos.some((h) => h.tramo === t.i)) ?? a.tramos[0]!;
  const largo = tramo.s1 - tramo.s0;
  // A escala, salvo que el muro quede tan bajo que no se vea: entonces se estira en vertical
  const k = Math.min((W - 2 * M - DER) / largo, (ALTO_MAX - 2 * M) / alto);
  const kz = Math.max(k, ALTO_MIN / alto);
  const H = alto * kz + 2 * M + 16;
  const x0 = M + ((W - 2 * M - DER) - largo * k) / 2;
  const X = (s: number) => x0 + (s - tramo.s0) * k;
  const Y = (z: number) => M + (alto - z) * kz;
  const hacer = (r: ResultadoMuro) => {
    if (!r.ok) return setError(r.mensaje);
    const x = ed.editar(r.operacion, r.etiqueta);
    if (!x.ok) return setError(x.errores.map((e) => e.mensaje).join(" "));
    setError(null);
  };

  // El arrastre, en m: la escala del svg (encogido por el panel) sale de su caja
  const encoge = () => {
    const b = svg.current?.getBoundingClientRect();
    return b && b.width > 0 ? W / b.width : 1;
  };
  const empezar = (e: EventoPuntero, i: number, que: Arrastre["que"]) => {
    e.stopPropagation();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const h = a.huecos[i]!;
    const x: Arrastre = { i, que, x0: e.clientX, y0: e.clientY, h: { desde: h.desde, hasta: h.hasta, z0: h.z0, z1: h.z1 }, movido: false };
    ref.current = x;
    setArr(x);
  };
  const mover = (e: EventoPuntero) => {
    const x = ref.current;
    if (!x) return;
    const f = encoge();
    const [ds, dz] = [((e.clientX - x.x0) * f) / k, (-(e.clientY - x.y0) * f) / kz];
    if (!x.movido && Math.hypot(e.clientX - x.x0, e.clientY - x.y0) < 3) return;
    x.movido = true;
    const h = { ...x.h };
    if (x.que === "mover") {
      const [w, t] = [h.hasta - h.desde, h.z1 - h.z0];
      h.desde = aPaso(h.desde + ds);
      h.hasta = h.desde + w;
      h.z0 = Math.max(0, aPaso(h.z0 + dz));
      h.z1 = h.z0 + t;
    } else {
      // e0, abajo a la izquierda; e1, abajo a la derecha; e2, arriba a la derecha; e3, arriba a la izquierda
      if (x.que === "e0" || x.que === "e3") h.desde = Math.min(aPaso(h.desde + ds), h.hasta - PASO);
      else h.hasta = Math.max(aPaso(h.hasta + ds), h.desde + PASO);
      if (x.que === "e0" || x.que === "e1") h.z0 = Math.max(0, Math.min(aPaso(h.z0 + dz), h.z1 - PASO));
      else h.z1 = Math.max(aPaso(h.z1 + dz), h.z0 + PASO);
    }
    setVista(h);
  };
  const soltar = () => {
    const x = ref.current;
    ref.current = null;
    setArr(null);
    const h = vista;
    setVista(null);
    if (!x) return;
    if (!x.movido) return setElegidos([a.huecos[x.i]!.id]);
    if (h) hacer(cambiarHueco(m, a.huecos[x.i]!.id, h));
  };
  const anadir = () => {
    // Una ventana de 1 × 1,2 m en el primer sitio libre del tramo que se ve, a 1 m del suelo de la planta
    const zs = a.plantas.slice(0, -1).map((p) => p.z);
    for (const z of zs)
      for (let s = tramo.s0 + 0.5; s + 1 <= tramo.s1 - 0.5 + 1e-9; s += 0.5) {
        const h = { desde: s, hasta: s + 1, z0: z + 1, z1: z + 2.2 };
        if (!problemaHueco(a, h)) {
          const r = crearHueco(m, id, h);
          hacer(r);
          if (r.ok) setElegidos(r.elegidos);
          return;
        }
      }
    setError("No queda sitio en este tramo para un hueco de 1 × 1,2 m: elija otro o dibújelo con la herramienta Hueco.");
  };

  const varios = a.tramos.length > 1;
  const huecos = a.huecos.filter((h) => h.tramo === tramo.i || (h.tramo < 0 && h.hasta > tramo.s0 && h.desde < tramo.s1));
  const sueltos = a.huecos.length - huecos.length;
  const nombre = varios ? `Tramo ${tramo.i + 1}` : "Alzado";
  return (
    <>
      <figure className="croquis croquis-muro">
        {varios && <PlantaMuro a={a} tramo={tramo.i} elegir={(i) => setElegido({ muro: id, i })} />}
        <svg ref={svg} style={letra} viewBox={`0 0 ${W} ${H.toFixed(1)}`} width={W} height={H} role="img" aria-label={`${nombre} del muro ${id}: ${coma(largo)} m de largo y ${coma(alto)} m de alto`} onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar}>
          {/* El paño, sin los huecos */}
          <rect x={X(tramo.s0)} y={Y(alto)} width={largo * k} height={alto * kz} className="cq-hormigon" />
          {/* Las plantas: su línea, de lado a lado, y su nombre a la derecha */}
          {a.plantas.map((p) => (
            <g key={p.id} data-planta={p.id}>
              <line x1={X(tramo.s0) - 6} x2={X(tramo.s1) + 6} y1={Y(p.z)} y2={Y(p.z)} className="cq-eje" />
              <text x={X(tramo.s1) + 9} y={Y(p.z) + 4}>
                {p.id}
              </text>
            </g>
          ))}
          {/* El largo del tramo, acotado debajo */}
          <g className="cq-cota">
            <line x1={X(tramo.s0)} x2={X(tramo.s1)} y1={Y(0) + 12} y2={Y(0) + 12} />
            {[tramo.s0, tramo.s1].map((s) => (
              <line key={s} x1={X(s) - 2.5} x2={X(s) + 2.5} y1={Y(0) + 14.5} y2={Y(0) + 9.5} />
            ))}
            <text x={(X(tramo.s0) + X(tramo.s1)) / 2} y={Y(0) + 16} textAnchor="middle">
              {coma(largo)}
            </text>
          </g>
          {/* Los huecos: se eligen, se arrastran y se estiran por sus esquinas */}
          {huecos.map((h0) => {
            const h = arr && vista && arr.i === h0.i ? vista : h0;
            const [x1, x2, y1, y2] = [X(h.desde), X(h.hasta), Y(h.z1), Y(h.z0)];
            const esquinas: [Arrastre["que"], number, number][] = [
              ["e0", x1, y2],
              ["e1", x2, y2],
              ["e2", x2, y1],
              ["e3", x1, y1],
            ];
            return (
              <g key={h0.id} className="cq-hueco-muro" data-hueco={h0.id} data-arrastrando={arr?.i === h0.i || undefined} data-mal={h0.tramo < 0 || undefined}>
                <title>{`${nombreHueco(h0.id)}: ${coma(h.hasta - h.desde)} × ${coma(h.z1 - h.z0)} m, a ${coma(h.desde - tramo.s0)} m del inicio del tramo y ${coma(h.z0)} m sobre la base.`}</title>
                <rect x={x1} y={y1} width={Math.max(1, x2 - x1)} height={Math.max(1, y2 - y1)} onPointerDown={(e) => empezar(e, h0.i, "mover")} />
                {x2 - x1 > 34 && (
                  <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 + 4} textAnchor="middle" className="cq-sin-eventos">
                    {`${coma(h.hasta - h.desde)}×${coma(h.z1 - h.z0)}`}
                  </text>
                )}
                {esquinas.map(([q, x, y]) => (
                  <rect key={q} x={x - 3.5} y={y - 3.5} width={7} height={7} className="cq-asa" onPointerDown={(e) => empezar(e, h0.i, q)} />
                ))}
              </g>
            );
          })}
        </svg>
        <figcaption>
          <b>{nombre}</b>
          {`: ${coma(largo)} m de largo y ${coma(alto)} de alto`}
          {kz > k * 1.05 ? " (el alto, ampliado). " : ". "}
          {huecos.length ? "Un clic en un hueco lo elige; arrastrado, se mueve, y por sus esquinas se estira." : sueltos ? `Sin huecos; hay ${sueltos} en otros tramos.` : "Sin huecos."}
          {varios && ` El muro entero, ${coma(a.largo)} m en ${a.tramos.length} tramos.`}
        </figcaption>
      </figure>
      <div className="flex gap-2 px-3.5 pb-2">
        <button type="button" className="btn" onClick={anadir} title="Una ventana de 1 × 1,2 m en el primer sitio libre; luego se mueve o se cambia">
          <Plus size={14} aria-hidden="true" /> {varios ? `Añadir hueco en el tramo ${tramo.i + 1}` : "Añadir hueco"}
        </button>
      </div>
      {error && <p className="msj fail">{error}</p>}
      {/* Un muro de fábrica no admite empujes: sólo lleva cargas verticales */}
      {!esFabrica(m.materiales.find((x) => x.id === a.muro.material)) && <EmpujesMuro a={a} />}
    </>
  );
}

/**
 * El muro cortado con el empuje de un caso: las tierras a la izquierda, la ley a escala de su mayor
 * presión y las plantas a la derecha. El lado del modelo (izquierdo o derecho) lo dicen el pie y la
 * planta de arriba.
 */
function SeccionEmpuje({ a, empujes }: { a: AlzadoMuro; empujes: AlzadoMuro["empujes"] }) {
  const [svg, letra] = useLetra(W);
  const alto = a.alto!;
  const k = Math.min(96 / alto, 34);
  const m = 16;
  const H = alto * k + 2 * m;
  const xm = 158;
  const t = Math.max(7, Math.min(14, a.muro.espesor * k));
  const Y = (z: number) => m + (alto - z) * k;
  const pmax = Math.max(1e-9, ...empujes.flatMap((e) => [Math.abs(e.p0), Math.abs(e.p1)]));
  const kp = 84 / pmax;
  const rasante = Math.max(...empujes.map((e) => e.z1));
  const fondo = Math.min(...empujes.map((e) => e.z0));
  /** La presión del conjunto a la altura z. */
  const p = (z: number) => empujes.filter((e) => z >= e.z0 - 1e-9 && z <= e.z1 + 1e-9).reduce((s, e) => Math.max(s, Math.abs(e.p0 + ((e.p1 - e.p0) * (z - e.z0)) / (e.z1 - e.z0 || 1))), 0);
  const nf = Math.max(2, Math.round(((rasante - fondo) * k) / 13));
  return (
    <svg ref={svg} style={letra} viewBox={`0 0 ${W} ${H.toFixed(1)}`} width={W} height={H} role="img" aria-label={`Empuje de ${empujes[0]!.caso} sobre el muro, en sección`}>
      {/* La rasante de las tierras */}
      <path className="cq-tierras" d={`M${xm - 112} ${Y(rasante).toFixed(1)}H${xm}${Array.from({ length: 12 }, (_, i) => `M${xm - 6 - i * 9} ${Y(rasante).toFixed(1)}l-5 5`).join("")}`} />
      {empujes.map((e) => (
        <g key={e.id} className="cq-empuje" data-empuje={e.id}>
          <title>{`${e.id}: ${coma(e.p0, 1)} kN/m² a ${coma(e.z0)} m de la base y ${coma(e.p1, 1)} a ${coma(e.z1)} m`}</title>
          <path d={`M${xm} ${Y(e.z0).toFixed(1)}H${(xm - Math.abs(e.p0) * kp).toFixed(1)}L${(xm - Math.abs(e.p1) * kp).toFixed(1)} ${Y(e.z1).toFixed(1)}H${xm}Z`} />
          <text x={xm - Math.abs(e.p0) * kp - 5} y={Y(e.z0) + 1} textAnchor="end">
            {coma(e.p0, 1)}
          </text>
          {(e.z1 < rasante - 1e-9 || Math.abs(e.p1) > 1e-9) && (
            <text x={xm - Math.abs(e.p1) * kp - 5} y={Y(e.z1) + (e.z1 >= rasante - 1e-9 ? -4 : 4)} textAnchor="end">
              {coma(e.p1, 1)}
            </text>
          )}
        </g>
      ))}
      {/* Las flechas, hacia el muro */}
      <path
        className="cq-empuje-flechas"
        d={Array.from({ length: nf }, (_, i) => {
          const z = fondo + ((i + 0.5) / nf) * (rasante - fondo);
          const w = p(z) * kp;
          return w > 9 ? `M${(xm - w).toFixed(1)} ${Y(z).toFixed(1)}H${xm - 2}m-4 -2.5l4 2.5l-4 2.5` : "";
        }).join("")}
      />
      <rect x={xm} y={Y(alto)} width={t} height={alto * k} className="cq-hormigon" />
      {a.plantas.map((q) => (
        <g key={q.id}>
          <line x1={xm + t} x2={xm + t + 18} y1={Y(q.z)} y2={Y(q.z)} className="cq-eje" />
          <text x={xm + t + 22} y={Y(q.z) + 4}>
            {q.id}
          </text>
        </g>
      ))}
    </svg>
  );
}

// ─── Los empujes ────────────────────────────────────────────────────────────────────────────────

/** El caso de los empujes: el que ya tiene el muro, o el primero de empuje del terreno, o uno nuevo. */
function casoPropuesto(m: ModeloFisico, a: AlzadoMuro): string {
  return a.empujes[0]?.caso ?? m.casos.find((c) => c.accion?.permanente === "empuje")?.id ?? "";
}

/** Lo que se recuerda del terreno de una ficha a otra (no va al proyecto: lo que se guarda es la carga). */
let terrenoRecordado: Partial<TerrenoEmpuje> = {};

function EmpujesMuro({ a }: { a: AlzadoMuro }) {
  const { proyecto, setSeleccion } = useVisor();
  const ed = proyecto.edicion;
  const m = ed!.proyecto.modelo;
  const gamma0 = ed!.proyecto.obra?.terreno?.pesoEspecifico ?? DATOS_TERRENO.pesoEspecifico;
  const [abierto, setAbierto] = useState(false);
  const [t, setT] = useState<TerrenoEmpuje>(() => ({ gamma: gamma0, phi: 30, altura: a.plantas[1]?.z ?? a.alto ?? 3, coeficiente: "reposo", ...terrenoRecordado }));
  const [caso, setCaso] = useState(() => casoPropuesto(m, a));
  const [lado, setLado] = useState<"izquierdo" | "derecho">(a.empujes[0]?.lado ?? "derecho");
  const [sustituir, setSustituir] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);
  const poner = (c: Partial<TerrenoEmpuje>) => {
    const n = { ...t, ...c };
    for (const k of Object.keys(c) as (keyof TerrenoEmpuje)[]) if (c[k] === undefined) delete n[k];
    terrenoRecordado = { gamma: n.gamma, phi: n.phi, q: n.q, freatico: n.freatico, gammaSat: n.gammaSat, coeficiente: n.coeficiente, delta: n.delta };
    setT(n);
  };
  const malo = problemaTerreno(t);
  const ley = malo ? null : leyEmpuje(t);
  const escribir = () => {
    let ops: Operacion[] = [];
    let elCaso = caso;
    let modelo = m;
    if (!elCaso) {
      // Un caso nuevo de empuje del terreno (permanente, tabla 4.1 del CTE)
      elCaso = idNuevo(m, "ET");
      const nuevo = { id: elCaso, nombre: "Empuje del terreno", accion: { tipo: "G", permanente: "empuje" } };
      ops = [{ op: "crear", coleccion: "casos", objeto: nuevo as never }];
      modelo = { ...m, casos: [...m.casos, nuevo as never] };
    }
    const r = empujesDesdeTerreno(modelo, a.muro.id, lado, elCaso, t, sustituir);
    if (!r.ok) return setError(r.mensaje);
    const x = ed!.editar(ops.length ? { op: "lote", operaciones: [...ops, r.operacion] } : r.operacion, r.etiqueta);
    if (!x.ok) return setError(x.errores.map((e) => e.mensaje).join(" "));
    setError(null);
    setCaso(elCaso);
    setHecho(`Escrito en el caso ${elCaso}.`);
  };
  return (
    <>
      <h3 className="campo-grupo">Empujes</h3>
      {a.alto !== null &&
        [...new Set(a.empujes.map((e) => e.caso))].map((c) => {
          const es = a.empujes.filter((e) => e.caso === c);
          return (
            <figure className="croquis" key={c}>
              <SeccionEmpuje a={a} empujes={es} />
              <figcaption>
                <b>{c}</b>
                {`: el muro en sección, con la presión en kN/m². Las tierras, en su lado ${[...new Set(es.map((e) => e.lado))].join(" y ")}${a.tramos.length > 1 ? " (el rayado de la planta)" : ""}.`}
              </figcaption>
            </figure>
          );
        })}
      {a.empujes.length ? (
        <ul className="px-3.5 pb-1 text-[12px] leading-snug">
          {a.empujes.map((e) => (
            <li key={e.id}>
              <button type="button" className="text-accent hover:underline" onClick={() => setSeleccion(e.id)} title="Elegir la carga">
                {e.id}
              </button>{" "}
              <span className="text-text-secondary">
                ({e.caso}, lado {e.lado}): {coma(e.p0, 1)} → {coma(e.p1, 1)} kN/m² de {coma(e.z0)} a {coma(e.z1)} m
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="nota">Sin empujes. Si tiene tierras a un lado, calcúlelos aquí desde el terreno.</p>
      )}
      <details className="campo-plegado" open={abierto} onToggle={(e) => setAbierto(e.currentTarget.open)}>
        <summary className="campo-grupo">Empuje desde el terreno</summary>
        <div className="py-1">
          <label className="campo">
            <span>
              <span className="campo-nombre">Coeficiente</span>
            </span>
            <select className="sel" value={t.coeficiente} onChange={(e) => poner({ coeficiente: e.target.value as TerrenoEmpuje["coeficiente"] })}>
              <option value="reposo">En reposo, K₀ = 1 − sin φ (muro coaccionado: sótano)</option>
              <option value="activo">Activo, Ka de Coulomb (el muro puede girar)</option>
            </select>
          </label>
          <NumeroCampo etiqueta="Peso de las tierras" unidad="kN/m³" valor={t.gamma} onCambio={(v) => v !== undefined && poner({ gamma: v })} ayuda="Peso específico aparente de las tierras. Por defecto, el de los datos de la obra." />
          <NumeroCampo etiqueta="Rozamiento interno φ" unidad="°" valor={t.phi} onCambio={(v) => v !== undefined && poner({ phi: v })} ayuda="Ángulo de rozamiento interno de las tierras, del estudio geotécnico." />
          {t.coeficiente === "activo" && <NumeroCampo etiqueta="Rozamiento terreno–muro δ" unidad="°" valor={t.delta} cero onCambio={(v) => poner({ delta: v })} ayuda="Por defecto 0 (Rankine). Con δ, el Ka de Coulomb por cos δ (la componente horizontal)." />}
          <NumeroCampo etiqueta="Altura de las tierras" unidad="m" valor={t.altura} onCambio={(v) => v !== undefined && poner({ altura: v })} ayuda="De la base del muro a la rasante." />
          <NumeroCampo etiqueta="Sobrecarga" unidad="kN/m²" valor={t.q} cero onCambio={(v) => poner({ q: v })} ayuda="Sobre la rasante (tráfico, acopios). Va con el mismo K, en todo el alto." />
          <NumeroCampo etiqueta="Nivel freático" unidad="m" valor={t.freatico} cero vacio="sin agua" onCambio={(v) => poner({ freatico: v })} ayuda="Profundidad bajo la rasante. Por debajo, el terreno sumergido más el empuje del agua (γw = 10 kN/m³)." />
          {t.freatico !== undefined && <NumeroCampo etiqueta="Peso saturado" unidad="kN/m³" valor={t.gammaSat} vacio={coma(t.gamma + 2, 1)} onCambio={(v) => poner({ gammaSat: v })} />}
          <label className="campo">
            <span>
              <span className="campo-nombre">Lado del terreno</span>
            </span>
            <select className="sel" value={lado} onChange={(e) => setLado(e.target.value as "izquierdo" | "derecho")}>
              <option value="derecho">Derecho (mirando del primer punto al último)</option>
              <option value="izquierdo">Izquierdo</option>
            </select>
          </label>
          <label className="campo">
            <span>
              <span className="campo-nombre">Caso</span>
            </span>
            <select className="sel" value={caso} onChange={(e) => setCaso(e.target.value)}>
              {m.casos.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre ? `${c.id} · ${c.nombre}` : c.id}
                </option>
              ))}
              <option value="">Nuevo: «Empuje del terreno»</option>
            </select>
          </label>
          <label className="flex items-center gap-2 px-3.5 py-1 text-[12px]">
            <input type="checkbox" checked={sustituir} onChange={(e) => setSustituir(e.target.checked)} />
            <span className="text-text-secondary">En lugar de los empujes de ese caso en este muro</span>
          </label>
        </div>
        {malo && <p className="msj warn">{malo}</p>}
        {ley && (
          <p className="nota">
            K = {coma(ley.K, 3)} ·{" "}
            {ley.tramos.map((x) => `${coma(x.p0, 1)} kN/m² a ${coma(x.z0)} m → ${coma(x.p1, 1)} a ${coma(x.z1)} m`).join("; ")}
            {ley.tramos.length > 1 ? " (dos cargas: sobre y bajo el nivel freático)" : ""}
          </p>
        )}
        <div className="flex gap-2 px-3.5 py-2">
          <button type="button" className="btn btn-p" disabled={!!malo} onClick={escribir}>
            Escribir el empuje
          </button>
        </div>
        {error && <p className="msj fail">{error}</p>}
        {hecho && !error && <p className="msj ok">{hecho}</p>}
      </details>
    </>
  );
}

// ─── Los huecos elegidos ────────────────────────────────────────────────────────────────────────

export function FichaHuecos({ ids }: { ids: string[] }) {
  const { proyecto, setElegidos } = useVisor();
  const ed = proyecto.edicion;
  const [error, setError] = useState<string | null>(null);
  if (!ed) return null;
  const m = ed.proyecto.modelo;
  const xs = ids.map((id) => ({ id, x: leerIdHueco(m, id) })).filter((h) => h.x) as { id: string; x: NonNullable<ReturnType<typeof leerIdHueco>> }[];
  if (!xs.length) return null;
  const hacer = (r: ResultadoMuro) => {
    if (!r.ok) return setError(r.mensaje);
    const a = ed.editar(r.operacion, r.etiqueta);
    if (!a.ok) return setError(a.errores.map((e) => e.mensaje).join(" "));
    setError(null);
    setElegidos(r.elegidos);
  };
  const borrar = (
    <button type="button" className="btn" onClick={() => hacer(borrarHuecos(m, ids))}>
      <Trash2 size={14} aria-hidden="true" /> Borrar
    </button>
  );
  if (xs.length > 1) {
    return (
      <div role="region" aria-label="Huecos elegidos">
        <Cabecera icono={IcHueco} tipo="Huecos de muro" titulo={`${xs.length} huecos`} detalle={[...new Set(xs.map((h) => h.x.muro.id))].join(", ")}>
          {borrar}
        </Cabecera>
        {error && <p className="msj fail">{error}</p>}
      </div>
    );
  }
  const { id, x } = xs[0]!;
  const a = alzadoMuro(m, x.muro.id)!;
  const h = a.huecos[x.i]!;
  const tramo = a.tramos[h.tramo];
  const cambiar = (c: Partial<{ ancho: number; alto: number; desde: number; z0: number }>) => {
    const desde = c.desde ?? h.desde;
    const z0 = c.z0 ?? h.z0;
    const n = { desde, hasta: desde + (c.ancho ?? h.hasta - h.desde), z0, z1: z0 + (c.alto ?? h.z1 - h.z0) };
    hacer(cambiarHueco(m, id, n));
  };
  // La planta del suelo del hueco: la más alta de las de debajo de su alféizar
  const suelo = [...a.plantas].reverse().find((p) => p.z <= h.z0 + 1e-9);
  return (
    <div role="region" aria-label={`Hueco ${nombreHueco(id)}`}>
      <Cabecera icono={IcHueco} tipo="Hueco de muro" titulo={nombreHueco(id)} detalle={tramo ? `En el tramo ${tramo.i + 1} de ${x.muro.id} (de ${coma(tramo.s0)} a ${coma(tramo.s1)} m del inicio del muro).` : `De ${x.muro.id}: no cae entero en un tramo (el cálculo lo rechaza).`}>
        {borrar}
      </Cabecera>
      <Seccion titulo="Medidas" valor={`${coma(h.hasta - h.desde)} × ${coma(h.z1 - h.z0)} m`}>
        <div className="py-1">
          <NumeroCampo key={`a${h.hasta - h.desde}`} etiqueta="Ancho" unidad="m" valor={Number((h.hasta - h.desde).toFixed(9))} onCambio={(v) => v !== undefined && cambiar({ ancho: v })} />
          <NumeroCampo key={`h${h.z1 - h.z0}`} etiqueta="Alto" unidad="m" valor={Number((h.z1 - h.z0).toFixed(9))} onCambio={(v) => v !== undefined && cambiar({ alto: v })} />
          <NumeroCampo key={`d${h.desde}`} etiqueta="Desde el inicio" unidad="m" valor={h.desde} cero onCambio={(v) => v !== undefined && cambiar({ desde: v })} ayuda="La distancia de su borde izquierdo al primer punto del muro, a lo largo de su eje ." />
          <NumeroCampo key={`z${h.z0}`} etiqueta="Sobre la base" unidad="m" valor={h.z0} cero onCambio={(v) => v !== undefined && cambiar({ z0: v })} ayuda="La altura de su borde inferior sobre la base del muro: 0, una puerta en la planta más baja." />
        </div>
        {suelo && (
          <p className="nota">
            {h.z0 - suelo.z < 1e-9 ? `Una puerta en ${suelo.id}.` : `Alféizar a ${coma(h.z0 - suelo.z)} m del suelo de ${suelo.id}.`}
          </p>
        )}
      </Seccion>
      <div className="flex gap-2 px-3.5 py-2">
        <button type="button" className="btn" onClick={() => setElegidos([x.muro.id])}>
          Ver el muro {x.muro.id}
        </button>
      </div>
      {error && <p className="msj fail">{error}</p>}
    </div>
  );
}
