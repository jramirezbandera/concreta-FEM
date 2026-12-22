/**
 * Los muros en Propiedades (fase MU1, `docs/fem3d/muros.md` §4.1).
 *
 * - **El alzado desarrollado** (`AlzadoMuroPanel`, el croquis del grupo «Alzado» del formulario): los
 *   tramos uno detrás de otro, a escala, con las plantas que atraviesa y su cota sobre la base, los
 *   huecos con sus medidas y la ley de cada empuje. Un clic en un hueco lo elige; arrastrarlo lo
 *   mueve y sus esquinas lo estiran, a 5 cm (lo que suelta es un paso de deshacer). «Añadir hueco».
 * - **El empuje desde el terreno** (`EmpujesMuro`, MU-c): K₀ (por defecto, el muro de sótano) o Ka de
 *   Coulomb, con el peso de las tierras de la obra, la sobrecarga y el nivel freático. Escribe las
 *   cargas `empuje` del caso que se elija (o de uno nuevo «Empuje del terreno»), en un paso.
 * - **La ficha de un hueco** (`FichaHuecos`): ancho, alto, posición y alféizar; varios, «Borrar».
 */
import { Plus, Trash2 } from "lucide-react";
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
const M = 16;
/** Ancho a la izquierda para la ley del empuje y a la derecha para los nombres de las plantas, px. */
const IZQ = 34;
const DER = 44;
const ALTO_MAX = 190;

/** Lo que se arrastra: el hueco i, entero o por una esquina. */
interface Arrastre {
  i: number;
  que: "mover" | "e0" | "e1" | "e2" | "e3";
  x0: number;
  y0: number;
  h: HuecoMuro;
  movido: boolean;
}

export function AlzadoMuroPanel({ id }: { id: string }) {
  const { proyecto, setElegidos } = useVisor();
  const ed = proyecto.edicion;
  const [svg, letra] = useLetra(W);
  const [arr, setArr] = useState<Arrastre | null>(null);
  const [vista, setVista] = useState<HuecoMuro | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<Arrastre | null>(null);
  if (!ed) return null;
  const m = ed.proyecto.modelo;
  const a = alzadoMuro(m, id);
  if (!a || !a.largo) return null;
  if (a.alto === null || a.alto <= 0) return <div className="croquis croquis-vacio">Sin el alzado: falta la cota de alguna de sus plantas.</div>;
  const alto = a.alto;
  const conEmpuje = a.empujes.length > 0;
  const k = Math.min((W - 2 * M - DER - (conEmpuje ? IZQ : 0)) / a.largo, (ALTO_MAX - 2 * M) / alto);
  const H = alto * k + 2 * M + 14;
  const x0 = M + (conEmpuje ? IZQ : 0);
  const X = (s: number) => x0 + s * k;
  const Y = (z: number) => M + (alto - z) * k;
  const hacer = (r: ResultadoMuro) => {
    if (!r.ok) return setError(r.mensaje);
    const x = ed.editar(r.operacion, r.etiqueta);
    if (!x.ok) return setError(x.errores.map((e) => e.mensaje).join(" "));
    setError(null);
  };

  // El arrastre, en m: la escala del svg (encogido por el panel) sale de su caja
  const escala = () => {
    const b = svg.current?.getBoundingClientRect();
    return b && b.width > 0 ? W / b.width / k : 1 / k;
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
    const f = escala();
    const [ds, dz] = [(e.clientX - x.x0) * f, -(e.clientY - x.y0) * f];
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
    // Una ventana de 1 × 1,2 m en el primer sitio libre de los tramos, a 1 m del suelo de la planta
    const zs = a.plantas.slice(0, -1).map((p) => p.z);
    for (const t of a.tramos)
      for (const z of zs)
        for (let s = t.s0 + 0.5; s + 1 <= t.s1 - 0.5 + 1e-9; s += 0.5) {
          const h = { desde: s, hasta: s + 1, z0: z + 1, z1: z + 2.2 };
          if (!problemaHueco(a, h)) {
            const r = crearHueco(m, id, h);
            hacer(r);
            if (r.ok) setElegidos(r.elegidos);
            return;
          }
        }
    setError("No queda sitio para un hueco de 1 × 1,2 m: dibújelo con la herramienta Hueco.");
  };

  // La ley de cada empuje, a la izquierda, a escala de la mayor presión
  const pmax = Math.max(1e-9, ...a.empujes.flatMap((e) => [Math.abs(e.p0), Math.abs(e.p1)]));
  const kp = (IZQ - 6) / pmax;
  return (
    <>
      <figure className="croquis">
        <svg ref={svg} style={letra} viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={`Alzado del muro ${id}: ${coma(a.largo)} m de largo y ${coma(alto)} m de alto`} onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar}>
          {/* El paño, sin los huecos */}
          <rect x={X(0)} y={Y(alto)} width={a.largo * k} height={alto * k} className="cq-hormigon" />
          {/* Las plantas: su línea y su nombre con la cota sobre la base */}
          {a.plantas.map((p, i) => (
            <g key={p.id} data-planta={p.id}>
              {i > 0 && i < a.plantas.length - 1 && <line x1={X(0)} x2={X(a.largo)} y1={Y(p.z)} y2={Y(p.z)} className="cq-eje" />}
              <text x={X(a.largo) + 4} y={Y(p.z) + 4}>
                {p.id}
              </text>
              {/* En un muro largo la planta mide pocos píxeles: la cota se montaría en el nombre de la de abajo */}
              {(i === 0 || (p.z - a.plantas[i - 1]!.z) * k >= 28) && (
                <text x={X(a.largo) + 4} y={Y(p.z) + 15} className="cq-guia-texto">
                  {i === 0 ? "base" : `+${coma(p.z)}`}
                </text>
              )}
            </g>
          ))}
          {/* Los tramos: la esquina, discontinua, y el largo de cada uno abajo */}
          {a.tramos.map((t) => (
            <g key={t.i}>
              {t.i > 0 && <line x1={X(t.s0)} x2={X(t.s0)} y1={Y(alto)} y2={Y(0)} className="cq-eje" />}
              <text x={(X(t.s0) + X(t.s1)) / 2} y={Y(0) + 13} textAnchor="middle">
                {coma(t.s1 - t.s0)}
              </text>
            </g>
          ))}
          {/* Los empujes: su ley a la izquierda, con la presión en sus extremos */}
          {a.empujes.map((e) => {
            const pts = [
              [X(0), Y(e.z0)],
              [X(0) - Math.abs(e.p0) * kp, Y(e.z0)],
              [X(0) - Math.abs(e.p1) * kp, Y(e.z1)],
              [X(0), Y(e.z1)],
            ];
            return (
              <g key={e.id} className="cq-empuje" data-empuje={e.id}>
                <title>{`${e.id} (${e.caso}): ${coma(e.p0, 1)} kN/m² a ${coma(e.z0)} m y ${coma(e.p1, 1)} a ${coma(e.z1)} m, del lado ${e.lado}`}</title>
                <path d={`M${pts.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L")}Z`} />
                <text x={X(0) - Math.abs(e.p0) * kp} y={Y(e.z0) - 3} textAnchor="start">
                  {coma(e.p0, 1)}
                </text>
              </g>
            );
          })}
          {/* Los huecos: se eligen, se arrastran y se estiran por sus esquinas */}
          {a.huecos.map((h0) => {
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
                <title>{`${nombreHueco(h0.id)}: ${coma(h.hasta - h.desde)} × ${coma(h.z1 - h.z0)} m, a ${coma(h.desde)} m del inicio del muro y ${coma(h.z0)} m sobre su base. Arrástrelo para moverlo; sus esquinas, para cambiarlo.`}</title>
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
          {`${coma(a.largo)} m en ${a.tramos.length} tramo${a.tramos.length > 1 ? "s" : ""}, desarrollado desde su primer punto · ${coma(alto)} m de alto`}
          {a.huecos.length ? ` · ${a.huecos.length} hueco${a.huecos.length > 1 ? "s" : ""} (un clic lo elige; arrastrado, se mueve; sus esquinas, a 5 cm)` : ""}
        </figcaption>
      </figure>
      <div className="flex gap-2 px-3.5 pb-2">
        <button type="button" className="btn" onClick={anadir} title="Una ventana de 1 × 1,2 m en el primer sitio libre; luego se mueve o se cambia">
          <Plus size={14} aria-hidden="true" /> Añadir hueco
        </button>
      </div>
      {error && <p className="msj fail">{error}</p>}
      <EmpujesMuro a={a} />
    </>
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
          <NumeroCampo key={`d${h.desde}`} etiqueta="Desde el inicio" unidad="m" valor={h.desde} cero onCambio={(v) => v !== undefined && cambiar({ desde: v })} ayuda="La distancia de su borde izquierdo al primer punto del muro, a lo largo de su eje (en el croquis del muro, desarrollado)." />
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
