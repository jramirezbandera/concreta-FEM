/**
 * «Cota y pendiente» de un forjado en Propiedades (`docs/fem3d/losas-inclinadas.md` §20): horizontal,
 * inclinado (una cubierta), en rampa o partido en aguas (`AguasForjado.tsx`). Lo inclinado se da sobre su planta: un clic en el lado que queda
 * abajo y, después, la altura de cada lado o la pendiente, que van juntas. Nada de coordenadas; los puntos
 * del plano, que es lo que guarda el proyecto, quedan plegados para quien los quiera escribir.
 */
import { useMemo, useState } from "react";
import type { Vec2 } from "../../../src/compilador/fisico.ts";
import { leerNumero, leerPlano, type Fila } from "../../../src/editor/celdas.ts";
import { PENDIENTE_INICIAL } from "../../../src/editor/dibujo/inclinar.ts";
import { croquisForjado } from "../../../src/editor/ficha.ts";
import { cotasPorId, inclinar, lado, leerPlanoForjado, plantaDebajo, vecinosQueNoCasan, type AlturaPlano, type PlanoLeido } from "../../../src/editor/pendiente.ts";
import type { Contexto } from "../../../src/editor/tablas.ts";
import { Grupo } from "../componentes/Grupo.tsx";
import { Mas } from "../componentes/Mas.tsx";
import { cota, fmt } from "../fmt.ts";
import { AguasForjado } from "./AguasForjado.tsx";
import { useLetra } from "./CroquisForjado.tsx";
import { CotaEsquema } from "./DibujosForjado.tsx";
import { CotaForjado } from "./FichaForjado.tsx";
import { Numero, porciento } from "./NumeroFicha.tsx";

interface Props {
  id: string;
  fila: Fila;
  ctx: Contexto;
  escribir: (clave: string, valor: string) => void;
  escribirVarios: (cambios: Readonly<Record<string, string>>) => void;
  errores: Readonly<Record<string, string>>;
}

type Modo = "horizontal" | "inclinado" | "rampa" | "aguas";


/** El plano escrito en la fila, leído como lado bajo, alturas y pendiente (null: horizontal o aún no se lee). */
function leer(fila: Fila, ctx: Contexto): { contorno: Vec2[]; p: PlanoLeido | null; error?: string } {
  const contorno = croquisForjado(fila, ctx).contorno ?? [];
  const t = (fila.plano ?? "").trim();
  if (!t) return { contorno, p: null };
  const puntos = leerPlano(t);
  if (typeof puntos === "string") return { contorno, p: null, error: puntos };
  const p = leerPlanoForjado(ctx.modelo, { planta: (fila.planta ?? "").trim(), contorno, plano: puntos as never });
  return p && "error" in p ? { contorno, p: null, error: p.error } : { contorno, p };
}

/** Lo que vale el grupo plegado: «inclinado al 30 %» (null si es horizontal). */
export function resumenPendiente(fila: Fila, ctx: Contexto): string | null {
  if (!(fila.plano ?? "").trim()) return null;
  const { p } = leer(fila, ctx);
  return p ? `${p.entrePlantas ? "rampa" : "inclinado"} al ${porciento(p.pendiente)} %` : "inclinado";
}

export function PendienteForjado(props: Props) {
  const { id, fila, ctx, escribir, escribirVarios, errores } = props;
  const planta = (fila.planta ?? "").trim();
  const tipo = (fila.tipo ?? "").trim().toLowerCase() || "maciza";
  const { contorno, p, error: ilegible } = useMemo(() => leer(fila, ctx), [fila, ctx]);
  /** «Inclinado» o «Rampa» pulsado, a falta de elegir el lado bajo. */
  const [quiere, setQuiere] = useState<{ id: string; modo: Modo } | null>(null);
  const [pendiente, setPendiente] = useState(PENDIENTE_INICIAL);
  const [error, setError] = useState<string | null>(null);
  const hayPlano = !!(fila.plano ?? "").trim();
  const guardado: Modo = !hayPlano ? "horizontal" : p?.entrePlantas ? "rampa" : "inclinado";
  const pedido = quiere?.id === id ? quiere.modo : null;
  const modo = pedido ?? guardado;
  const debajo = plantaDebajo(ctx.modelo, planta);

  const numero = (k: string) => {
    const v = leerNumero((fila[k] ?? "").trim() || "0");
    return typeof v === "number" ? v : 0;
  };
  /** Inclina con el lado i abajo y escribe su fila; dice por qué si no se puede. */
  const poner = (i: number, bajo: AlturaPlano, alto: AlturaPlano | { pendiente: number }) => {
    const [a, b] = lado(contorno, i);
    const r = inclinar(ctx.modelo, { planta, contorno, direccion: numero("direccion"), viguetas: tipo === "unidireccional" }, a, b, bajo, alto);
    if (!r.ok) return setError(r.mensaje);
    setError(null);
    setQuiere(null);
    escribirVarios(r.cambios);
  };
  const rampa = (i: number) => poner(i, { planta: debajo!, dz: 0 }, { dz: 0 });
  const elegirLado = (i: number) => {
    if (modo === "rampa") return p?.entrePlantas ? poner(i, p.bajo, p.alto) : rampa(i);
    // Otro lado bajo conserva la pendiente y la altura del bajo
    poner(i, p && !p.entrePlantas ? p.bajo : { dz: numero("desnivel") }, { pendiente: p && !p.entrePlantas ? p.pendiente : pendiente / 100 });
  };
  const elegirModo = (m: Modo) => {
    setError(null);
    if (m === modo) return;
    if (m === "horizontal") {
      setQuiere(null);
      if (hayPlano) escribir("plano", "");
    } else if (m === guardado) setQuiere(null);
    else if (m === "aguas") setQuiere({ id, modo: m });
    else if (p?.bajos.length) {
      // El lado bajo ya se sabe: pasa de una cosa a la otra con él
      if (m === "rampa") rampa(p.bajos[0]!);
      else poner(p.bajos[0]!, { dz: 0 }, { pendiente: pendiente / 100 });
    } else setQuiere({ id, modo: m });
  };

  if (tipo === "cimentacion") return <CotaHorizontal {...props} />;
  const noRampa = tipo === "unidireccional" ? "Un forjado de viguetas no puede ser una rampa: hágala con una losa" : !debajo ? `${planta} es la planta más baja: una rampa va en la planta a la que sube` : null;
  const casos: readonly (readonly [Modo, string, string])[] = [
    ["horizontal", "Horizontal", "En la cota de la planta, o más alto o más bajo"],
    ["inclinado", "Inclinado", "Una cubierta: un lado abajo y el contrario arriba"],
    ["rampa", "Rampa", noRampa ?? `De ${debajo} a ${planta}. El hueco del forjado de arriba, con la herramienta Hueco`],
    ["aguas", "Aguas", "A dos, a tres o a cuatro aguas: el forjado se parte en sus faldones"],
  ];
  const leido = p && !pedido ? p : null;
  const i0 = leido?.bajos[0];
  /** Cambia una altura (o la pendiente) con el mismo lado bajo; sin él (un plano por tres puntos), no se puede. */
  const alturas = (bajo: AlturaPlano, alto: AlturaPlano | { pendiente: number }) => i0 !== undefined && poner(i0, bajo, alto);

  return (
    <div className="pendiente-forjado" data-testid="pendiente-forjado">
      <Grupo rol="radiogroup" etiqueta="Cómo va el forjado" className="seg seg-ancho">
        {casos.map(([m, nombre, que]) => (
          <button key={m} type="button" role="radio" aria-checked={modo === m} data-on={modo === m} disabled={m === "rampa" && !!noRampa && modo !== "rampa"} title={que} onClick={() => elegirModo(m)}>
            {nombre}
          </button>
        ))}
      </Grupo>
      {modo === "horizontal" ? (
        <CotaHorizontal {...props} />
      ) : modo === "aguas" ? (
        <AguasForjado key={id} id={id} pendiente={p && !p.entrePlantas ? p.pendiente : pendiente / 100} />
      ) : (
        <>
          {!leido && !ilegible && (
            <p className="msj neu">
              Haga clic en el lado que queda {modo === "rampa" ? `abajo, en ${debajo}` : "abajo"}.
            </p>
          )}
          {contorno.length >= 3 && <PlantaPendiente contorno={contorno} p={leido} onLado={elegirLado} />}
          {error && <p className="msj fail" role="alert">{error}</p>}
          {!error && (errores.plano || ilegible) && <p className="msj fail">{errores.plano || ilegible}</p>}
          {!leido && modo === "inclinado" && !ilegible && (
            <div className="campos-tres">
              <Numero etiqueta="Pendiente" unidad="%" valor={pendiente} decimales={2} onCambio={(v) => setPendiente(v)} ayuda={`${fmt((Math.atan(pendiente / 100) * 180) / Math.PI, 1)}°`} />
            </div>
          )}
          {leido && (
            <>
              <PerfilPendiente p={leido} planta={planta} ctx={ctx} />
              <div className="campos-tres">
                <Numero etiqueta="Lado bajo" unidad="m" valor={leido.bajo.dz} decimales={4} fijo={i0 === undefined} onCambio={(dz) => alturas({ ...leido.bajo, dz }, leido.entrePlantas ? leido.alto : { pendiente: leido.pendiente })} ayuda={`Sobre ${leido.bajo.planta ?? planta}`} />
                <Numero etiqueta="Lado alto" unidad="m" valor={leido.alto.dz} decimales={4} fijo={i0 === undefined} onCambio={(dz) => alturas(leido.bajo, { ...leido.alto, dz })} ayuda={`Sobre ${leido.alto.planta ?? planta}`} />
                <Numero etiqueta="Pendiente" unidad="%" valor={100 * leido.pendiente} decimales={2} fijo={i0 === undefined || leido.entrePlantas} onCambio={(v) => alturas(leido.bajo, { pendiente: v / 100 })} ayuda={`${fmt((Math.atan(leido.pendiente) * 180) / Math.PI, 1)}°`} />
              </div>
              {i0 === undefined ? (
                <p className="v5-ayuda">Su plano va por tres puntos y ningún lado queda horizontal abajo. Con un clic en un lado, pasa a ser el lado bajo.</p>
              ) : (
                <Vecinos id={id} planta={planta} contorno={contorno} p={leido} ctx={ctx} alturas={alturas} />
              )}
            </>
          )}
          {hayPlano && (
            <Mas etiqueta="Escribir los puntos del plano">
              <PuntosPlano valor={fila.plano ?? ""} escribir={(v) => escribir("plano", v)} />
            </Mas>
          )}
        </>
      )}
    </div>
  );
}

/** Un forjado horizontal: dónde queda respecto a la cota de su planta y «Enrasar con…». El desnivel es el campo de debajo. */
function CotaHorizontal(p: Props) {
  const d = leerNumero(p.fila.desnivel ?? "");
  return (
    <>
      <CotaEsquema planta={p.fila.planta} desnivel={typeof d === "number" ? d : 0} />
      <CotaForjado {...p} />
    </>
  );
}

/** Otro forjado que llega al lado bajo o al alto a otra altura: tienen que coincidir, y se iguala con un clic. */
function Vecinos({ id, planta, contorno, p, ctx, alturas }: { id: string; planta: string; contorno: readonly Vec2[]; p: PlanoLeido; ctx: Contexto; alturas: (bajo: AlturaPlano, alto: AlturaPlano | { pendiente: number }) => void }) {
  const lista = useMemo(() => {
    const cotas = cotasPorId(ctx.modelo);
    // En una rampa, el lado bajo toca lo de la planta de debajo
    return (["bajo", "alto"] as const).flatMap((cual) => {
      const z = cual === "bajo" ? p.zBajo : p.zAlto;
      const en = p[cual].planta ?? planta;
      const puntos = contorno.filter((_, i) => Math.abs(p.z[i]! - z) <= 1e-3);
      return vecinosQueNoCasan(ctx.modelo, id, en, puntos, z).map((v) => ({ ...v, cual, dz: Math.round((v.z - cotas.get(en)!) * 1e9) / 1e9 }));
    });
  }, [id, planta, contorno, p, ctx.modelo]);
  return lista.map((v) => (
    <p key={`${v.id}-${v.cual}`} className="msj warn">
      {v.id} llega al lado {v.cual} a {cota(v.dz)} m: tienen que coincidir.{" "}
      <button
        type="button"
        className="enlace"
        onClick={() => (v.cual === "alto" ? alturas(p.bajo, { ...p.alto, dz: v.dz }) : alturas({ ...p.bajo, dz: v.dz }, p.alto))}
      >
        Llevar éste a {cota(v.dz)}
      </button>
    </p>
  ));
}

/** Los puntos del plano, como van en la tabla y en el fichero. */
function PuntosPlano({ valor, escribir }: { valor: string; escribir: (v: string) => void }) {
  const [t, setT] = useState<string | null>(null);
  const poner = () => {
    if (t !== null && t !== valor) escribir(t);
    setT(null);
  };
  return (
    <label className="campo">
      <input className="sel" value={t ?? valor} aria-label="Puntos del plano" data-clave="plano" onChange={(e) => setT(e.target.value)} onBlur={poner} onKeyDown={(e) => (e.key === "Enter" ? poner() : e.key === "Escape" && setT(null))} />
      <p className="v5-ayuda">«x y altura», separados por «;»: dos en la línea de máxima pendiente, o tres cualesquiera. «@PB» detrás de un punto lo mide desde esa planta.</p>
    </label>
  );
}

// ─── Los dibujos ────────────────────────────────────────────────────────────────────────────────

const W = 262;
const M = 22;
const ALTO_MAX = 190;

/** La planta del forjado: cada lado se puede elegir como el bajo; con el plano, la flecha hacia donde sube y las dos alturas. */
function PlantaPendiente({ contorno, p, onLado }: { contorno: readonly Vec2[]; p: PlanoLeido | null; onLado: (i: number) => void }) {
  const [svg, letra] = useLetra(W);
  const [x0, y0, x1, y1] = [Math.min(...contorno.map((q) => q[0])), Math.min(...contorno.map((q) => q[1])), Math.max(...contorno.map((q) => q[0])), Math.max(...contorno.map((q) => q[1]))];
  const k = Math.min((W - 2 * M) / Math.max(x1 - x0, 1e-9), (ALTO_MAX - 2 * M) / Math.max(y1 - y0, 1e-9));
  const H = Math.max(76, (y1 - y0) * k + 2 * M);
  const [ox, oy] = [(W - (x1 - x0) * k) / 2, (H - (y1 - y0) * k) / 2];
  const P = (q: Vec2): [number, number] => [ox + (q[0] - x0) * k, H - oy - (q[1] - y0) * k];
  const t = (q: Vec2) => P(q).map((v) => v.toFixed(1)).join(" ");
  const bajos = new Set(p?.bajos);
  // Hacia dónde sube, en pantalla; la flecha, por el centro de la caja
  const [ux, uy] = p ? [p.sube[0], -p.sube[1]] : [0, 0];
  const [cx, cy] = [W / 2, H / 2];
  const medio = Math.min(38, 0.3 * (Math.abs(ux) * (x1 - x0) + Math.abs(uy) * (y1 - y0)) * k);
  const [fx, fy] = [cx + medio * ux, cy + medio * uy];
  const ala = (s: number) => `M${fx.toFixed(1)} ${fy.toFixed(1)}l${(-7 * (ux * 0.92 - s * uy * 0.39)).toFixed(1)} ${(-7 * (uy * 0.92 + s * ux * 0.39)).toFixed(1)}`;
  return (
    <figure className="croquis">
      <svg ref={svg} style={letra} viewBox={`0 0 ${W} ${H.toFixed(1)}`} width={W} height={H} role="group" aria-label="Planta del forjado: elija su lado bajo">
        <path d={`M${contorno.map(t).join("L")}Z`} className="cq-losa" />
        <path d={`M${contorno.map(t).join("L")}Z`} className="cq-borde" />
        {contorno.map((a, i) => {
          const b = contorno[(i + 1) % contorno.length]!;
          const [pa, pb] = [P(a), P(b)];
          const d = `M${t(a)}L${t(b)}`;
          const largo = Math.hypot(b[0] - a[0], b[1] - a[1]);
          // El rótulo del lado elegido, por fuera del dibujo
          const [mx, my] = [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2];
          return (
            <g key={i} className="cq-lado" data-bajo={bajos.has(i) || undefined} role="button" tabIndex={0} aria-pressed={bajos.has(i)} aria-label={`Lado de ${fmt(largo, 2)} m${bajos.has(i) ? ", el bajo" : ""}`} onClick={() => onLado(i)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onLado(i))}>
              <path className="cq-lado-eje" d={d} />
              <path className="cq-tramo-clic" d={d} />
              {bajos.has(i) && i === p?.bajos[0] && (
                <text x={mx - 11 * ux} y={my - 11 * uy + 4} textAnchor={Math.abs(ux) > 0.7 ? (ux > 0 ? "end" : "start") : "middle"} transform={Math.abs(ux) > 0.7 ? `rotate(-90 ${mx - 8 * ux} ${my})` : undefined} style={Math.abs(ux) > 0.7 ? { textAnchor: "middle" } : undefined}>
                  bajo
                </text>
              )}
            </g>
          );
        })}
        {/* Para reconocer los lados mirando el 3D, que lleva los mismos ejes */}
        <g className="cq-ejes cq-sin-eventos" transform={`translate(6 ${(H - 6).toFixed(1)})`}>
          <path d="M0 0h12M0 0v-12" />
          <text x={14} y={3}>
            X
          </text>
          <text x={-2.5} y={-15}>
            Y
          </text>
        </g>
        {p && (
          <g className="cq-flecha cq-sin-eventos">
            <line x1={cx - medio * ux} y1={cy - medio * uy} x2={fx} y2={fy} />
            <path d={ala(1) + ala(-1)} />
            <text x={cx + (Math.abs(ux) > 0.7 ? 0 : 8)} y={cy + (Math.abs(ux) > 0.7 ? -8 : 4)} textAnchor={Math.abs(ux) > 0.7 ? "middle" : "start"}>
              {porciento(p.pendiente)} %
            </text>
          </g>
        )}
      </svg>
      {p && <figcaption>La flecha sube. Un clic en otro lado lo pone abajo.</figcaption>}
    </figure>
  );
}

/** El forjado de perfil, según la pendiente: sus dos alturas sobre la cota de las plantas y lo que mide en planta. */
function PerfilPendiente({ p, planta, ctx }: { p: PlanoLeido; planta: string; ctx: Contexto }) {
  const [svg, letra] = useLetra(W);
  const cotas = cotasPorId(ctx.modelo);
  const niveles = [...new Set([p.bajo.planta ?? planta, p.alto.planta ?? planta])].flatMap((id) => (cotas.has(id) ? [{ id, z: cotas.get(id)! }] : []));
  const zs = [p.zBajo, p.zAlto, ...niveles.map((n) => n.z)];
  const [z0, z1] = [Math.min(...zs), Math.max(...zs)];
  const [xa, xb] = [74, W - 52];
  // A escala, salvo que no quepa en alto (una planta entera) o no se vea (una azotea al 2 %)
  const k = (xb - xa) / p.largo;
  const alto = Math.min(78, Math.max(14, (z1 - z0) * k));
  const [arriba, H] = [20, alto + 20 + 30];
  const Y = (z: number) => arriba + (z1 - z0 > 1e-9 ? ((z1 - z) / (z1 - z0)) * alto : 0);
  const [ya, yb] = [Y(p.zBajo), Y(p.zAlto)];
  const h = (a: AlturaPlano) => cota(a.dz);
  return (
    <figure className="croquis cota-esquema">
      <svg ref={svg} style={letra} viewBox={`0 0 ${W} ${H.toFixed(1)}`} width={W} height={H} role="img" aria-label={`De perfil: ${fmt(p.largo, 2)} m en planta, de ${h(p.bajo)} a ${h(p.alto)} m`}>
        {niveles.map((n) => (
          <g key={n.id}>
            <line x1={8} y1={Y(n.z)} x2={W - 8} y2={Y(n.z)} className="cq-eje" />
            <text x={8} y={Y(n.z) - 4}>
              {n.id}
            </text>
          </g>
        ))}
        <path d={`M${xa} ${ya}L${xb} ${yb}v7L${xa} ${ya + 7}Z`} className="cq-hormigon" />
        <text x={xa - 5} y={ya + 4} textAnchor="end" className="cq-dato">
          {niveles.some((n) => Math.abs(Y(n.z) - ya) < 12) && Math.abs(p.bajo.dz) < 5e-3 ? "" : h(p.bajo)}
        </text>
        <text x={xb + 5} y={yb + 4} className="cq-dato">
          {h(p.alto)}
        </text>
        <g className="cq-cota">
          <line x1={xa} y1={H - 16} x2={xb} y2={H - 16} />
          <line x1={xa} y1={H - 19} x2={xa} y2={H - 13} />
          <line x1={xb} y1={H - 19} x2={xb} y2={H - 13} />
          <text x={(xa + xb) / 2} y={H - 4} textAnchor="middle">
            {fmt(p.largo, 2)} m
          </text>
        </g>
      </svg>
    </figure>
  );
}
