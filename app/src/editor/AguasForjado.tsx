/**
 * Partir un forjado en sus faldones desde Propiedades, y cambiar después la pendiente de varios a la vez
 * (`docs/fem3d/losas-inclinadas.md` §21). El dibujo enseña cómo quedaría; no se escribe nada hasta «Partir».
 */
import { useMemo, useState } from "react";
import type { ModeloFisico, Vec2 } from "../../../src/compilador/fisico.ts";
import { cambiarPlanos, leerPlanos, partirEnAguas, propuestaAguas, type PedidoAguas, type PropuestaAguas } from "../../../src/editor/aguas.ts";
import { flechaSube } from "../../../src/editor/dibujo/inclinar.ts";
import { Grupo } from "../componentes/Grupo.tsx";
import { useVisor } from "../contexto.ts";
import { cota, fmt } from "../fmt.ts";
import { useLetra } from "./CroquisForjado.tsx";
import { Numero, porciento } from "./NumeroFicha.tsx";

export function AguasForjado({ id, pendiente: p0 }: { id: string; pendiente: number }) {
  const { proyecto, setElegidos } = useVisor();
  const ed = proyecto.edicion!;
  const m = ed.proyecto.modelo;
  const contorno = useMemo((): readonly Vec2[] => m.losas?.find((l) => l.id === id)?.contorno ?? m.panos?.find((l) => l.id === id)?.contorno ?? [], [m, id]);
  const todos = useMemo(() => contorno.map((_, i) => i), [contorno]);
  const [dos, setDos] = useState(true);
  // El alero de partida, el lado más largo de los de fuera: la cumbrera va a lo largo
  const [lado, setLado] = useState(() => masLargo(m, id, contorno));
  const [hastiales, setHastiales] = useState<number[]>([]);
  const [sube, setSube] = useState<PedidoAguas["sube"]>({ pendiente: p0 });
  const [cumbrera, setCumbrera] = useState<number | undefined>();
  const [vigas, setVigas] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const pedido = useMemo((): PedidoAguas => {
    const como: PedidoAguas["como"] = dos ? { tipo: "dos", lado, ...(cumbrera !== undefined ? { cumbrera } : {}) } : { tipo: "varias", ...(hastiales.length ? { aleros: todos.filter((i) => !hastiales.includes(i)) } : {}) };
    return { como, sube, ...(vigas ? {} : { vigas: false }) };
  }, [dos, lado, cumbrera, hastiales, todos, sube, vigas]);
  const r = useMemo(() => propuestaAguas(m, id, pedido), [m, id, pedido]);

  const elegirLado = (i: number) => {
    setError(null);
    if (dos) {
      setLado(i);
      setCumbrera(undefined);
    } else setHastiales(hastiales.includes(i) ? hastiales.filter((x) => x !== i) : [...hastiales, i]);
  };
  const partir = () => {
    const x = partirEnAguas(m, ed.proyecto.armado, id, pedido);
    if ("error" in x) return setError(x.error);
    const a = ed.editar(x.operacion, x.etiqueta);
    if (!a.ok) return setError(a.errores.map((e) => e.mensaje).join(" "));
    setElegidos(x.ids);
  };
  const p1 = r.ok ? r.faldones[0]!.pendiente : "pendiente" in sube ? sube.pendiente : null;

  return (
    <>
      <Grupo rol="radiogroup" etiqueta="Cuántas aguas" className="seg seg-ancho">
        {([[true, "Dos aguas"], [false, "Un faldón por lado"]] as const).map(([v, nombre]) => (
          <button key={nombre} type="button" role="radio" aria-checked={dos === v} data-on={dos === v} onClick={() => (setDos(v), setError(null))}>
            {nombre}
          </button>
        ))}
      </Grupo>
      <PlantaAguas contorno={contorno} r={r} aleros={dos ? [lado] : todos.filter((i) => !hastiales.includes(i))} onLado={elegirLado} dos={dos} />
      {(error || !r.ok) && (
        <p className="msj fail" role="alert">
          {error ?? (r.ok ? "" : r.mensaje)}
        </p>
      )}
      <div className="campos-tres">
        <Numero etiqueta="Pendiente" unidad="%" valor={p1 === null ? null : 100 * p1} decimales={2} onCambio={(v) => setSube({ pendiente: v / 100 })} ayuda={dos && r.ok && Math.abs(r.faldones[0]!.pendiente - r.faldones.at(-1)!.pendiente) > 1e-6 ? `La otra, ${porciento(r.faldones.at(-1)!.pendiente)} %` : dos ? "En las dos" : "En todas"} />
        <Numero etiqueta="Cumbrera" unidad="m" valor={r.ok ? r.alto : "altura" in sube ? sube.altura : null} decimales={4} onCambio={(altura) => setSube({ altura })} ayuda="Su altura" />
        {dos && <Numero etiqueta="Del alero" unidad="m" valor={cumbrera ?? (r.ok ? r.faldones[0]!.h : null)} decimales={4} onCambio={setCumbrera} ayuda="Hasta ella" />}
      </div>
      <label className="chk">
        <input type="checkbox" checked={vigas} onChange={(e) => setVigas(e.target.checked)} />
        <span>Con vigas en {dos ? "la cumbrera" : "la cumbrera y las limas"}</span>
      </label>
      <button type="button" className="btn btn-p" disabled={!r.ok} onClick={partir}>
        {r.ok ? `Partir en ${r.faldones.length} faldones` : "Partir"}
      </button>
    </>
  );
}

/** El lado más largo de los que valen de alero a dos aguas. */
function masLargo(m: ModeloFisico, id: string, c: readonly Vec2[]): number {
  const largo = (i: number) => Math.hypot(c[(i + 1) % c.length]![0] - c[i]![0], c[(i + 1) % c.length]![1] - c[i]![1]);
  const orden = c.map((_, i) => i).sort((i, j) => largo(j) - largo(i) || i - j);
  return orden.find((lado) => propuestaAguas(m, id, { como: { tipo: "dos", lado }, sube: { pendiente: 0.1 } }).ok) ?? orden[0] ?? 0;
}

const W = 262;
const M = 16;

/** La planta con sus faldones, la flecha de cada uno hacia donde sube y los aleros marcados. */
function PlantaAguas({ contorno, r, aleros, onLado, dos }: { contorno: readonly Vec2[]; r: PropuestaAguas; aleros: readonly number[]; onLado: (i: number) => void; dos: boolean }) {
  const [svg, letra] = useLetra(W);
  const [xs, ys] = [contorno.map((q) => q[0]), contorno.map((q) => q[1])];
  const [x0, y0, x1, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const k = Math.min((W - 2 * M) / Math.max(x1 - x0, 1e-9), (190 - 2 * M) / Math.max(y1 - y0, 1e-9));
  const H = Math.max(76, (y1 - y0) * k + 2 * M);
  const [ox, oy] = [(W - (x1 - x0) * k) / 2, (H - (y1 - y0) * k) / 2];
  const t = (q: Vec2) => `${(ox + (q[0] - x0) * k).toFixed(1)} ${(H - oy - (q[1] - y0) * k).toFixed(1)}`;
  const camino = (ps: readonly Vec2[], cerrado = false) => `M${ps.map(t).join("L")}${cerrado ? "Z" : ""}`;
  return (
    <figure className="croquis">
      <svg ref={svg} style={letra} viewBox={`0 0 ${W} ${H.toFixed(1)}`} width={W} height={H} role="group" aria-label={r.ok ? `Planta con ${r.faldones.length} faldones` : "Planta del forjado"}>
        <path d={camino(contorno, true)} className="cq-losa" />
        <path d={camino(contorno, true)} className="cq-borde" />
        {r.ok && (
          <g className="cq-flecha cq-sin-eventos">
            {r.lineas.map((l, i) => (
              <path key={`l${i}`} d={camino(l)} className="cq-lima" />
            ))}
            {r.faldones.map((f, i) => (
              <path key={i} d={flechaSube(f.contorno, f.a, f.b).map((l) => camino(l)).join("")} />
            ))}
          </g>
        )}
        {contorno.map((a, i) => {
          const b = contorno[(i + 1) % contorno.length]!;
          const es = aleros.includes(i);
          const largo = Math.hypot(b[0] - a[0], b[1] - a[1]);
          return (
            <g key={i} className="cq-lado" data-bajo={es || undefined} role="button" tabIndex={0} aria-pressed={es} aria-label={`Lado de ${fmt(largo, 2)} m, ${es ? "alero" : dos ? "sin elegir" : "hastial"}`} onClick={() => onLado(i)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onLado(i))}>
              <path className="cq-lado-eje" d={camino([a, b])} />
              <path className="cq-tramo-clic" d={camino([a, b])} />
            </g>
          );
        })}
      </svg>
      <figcaption>{dos ? "Un clic en otro lado lo hace alero." : "Un clic en un lado lo deja de hastial, o de alero otra vez."}</figcaption>
    </figure>
  );
}

/** Con varios faldones elegidos: sus alturas y su pendiente, a la vez y sin que dejen de casar. */
export function PendienteVarios({ ids }: { ids: readonly string[] }) {
  const ed = useVisor().proyecto.edicion!;
  const m = ed.proyecto.modelo;
  const [error, setError] = useState<string | null>(null);
  const j = leerPlanos(m, ids);
  if (!j) return null;
  const poner = (c: Parameters<typeof cambiarPlanos>[2], que: string) => {
    const x = cambiarPlanos(m, ids, c);
    if ("error" in x) return setError(x.error);
    const a = ed.editar(x.operacion, `${ids.length} faldones · ${que}`);
    setError(a.ok ? null : a.errores.map((e) => e.mensaje).join(" "));
  };
  return (
    <div className="pendiente-forjado" data-testid="pendiente-varios">
      <div className="campos-tres">
        <Numero etiqueta="Pendiente" unidad="%" valor={j.pendiente === null ? null : 100 * j.pendiente} vacio="varias" fijo={j.pendiente === null} decimales={2} onCambio={(v) => poner({ pendiente: v / 100 }, `al ${porciento(v / 100)} %`)} ayuda="De todos" />
        <Numero etiqueta="Aleros" unidad="m" valor={j.bajo} vacio="varios" decimales={4} onCambio={(bajo) => poner({ bajo }, `aleros a ${cota(bajo)}`)} ayuda="Suben o bajan juntos" />
        <Numero etiqueta="Cumbrera" unidad="m" valor={j.alto} decimales={4} onCambio={(alto) => poner({ alto }, `cumbrera a ${cota(alto)}`)} ayuda="El punto más alto" />
      </div>
      {error && (
        <p className="msj fail" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
