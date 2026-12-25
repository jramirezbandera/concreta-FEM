/**
 * El armado en barras, dibujado (CO6, `docs/fem3d/comprobaciones.md` §8.11): la sección a escala de un
 * tramo de pilar, el alzado de un vano de viga con sus tres zonas y la sección de cada una, y la
 * sección de una losa maciza o de los nervios de un reticular. Sigue a lo que se escribe en el
 * formulario del armado (el borrador, aunque esté a medias) y resalta el grupo del campo con el foco
 * o bajo el ratón.
 *
 * Dónde va cada barra lo dice `src/comprobaciones/dibujoArmado.ts`, con el recubrimiento de las
 * comprobaciones; aquí sólo se pinta.
 */
import { contornoPunta } from "../../../src/comprobaciones/dibujoPunta.ts";
import type { PuntaDibujada } from "../../../src/comprobaciones/punzonamiento.ts";
import type { CSSProperties, ReactNode } from "react";
import { areaDe, barrasDe, ramasDe, sumarBarras, textoBarras, textoBarrasForjado, textoCercosPilar, type ArmadoForjado, type ArmadoTramoPilar, type ArmadoVanoViga, type ArmaduraForjado, type ArmaduraPunzonamiento, type PlacaPunzonamiento, type BarrasForjado, type BarrasZapata, type CercosViga, type Zapata, type ZapataCombinada } from "../../../src/comprobaciones/armado.ts";
import { textoHorquillas, type ArmadoMuro } from "../../../src/comprobaciones/armadoMuros.ts";
import { CARAS_POR_DEFECTO } from "../../../src/comprobaciones/carasMuro.ts";
import { cercosDeBorde, posicionesHorquillas } from "../../../src/comprobaciones/despieceMuros.ts";
import type { ZapataCorrida } from "../../../src/comprobaciones/armadoCorridas.ts";
import { interioresPilar, textoInteriores } from "../../../src/comprobaciones/interiores.ts";
import { alzadoPilar, alzadoVano, seccionPilarArmada, seccionVigaArmada, ZONAS_VANO, type AlzadoPilar, type GrupoBarras, type SeccionArmada, type ZonaVano } from "../../../src/comprobaciones/dibujoArmado.ts";
import type { DatosEsfuerzosArmado, GeometriaParte, PuntoEsfuerzo } from "../../../src/visor/comprobaciones.ts";
import { fmt } from "../fmt.ts";
import { useLetra } from "./CroquisForjado.tsx";

/** mm → cm, con un decimal si lo tiene. */
const cm = (mm: number) => String(Math.round(mm) / 10).replace(".", ",");
const barras = textoBarras;
const cercos = (c: CercosViga) => `cØ${c.diametro}/${c.separacion}${ramasDe(c) !== 2 ? ` (${ramasDe(c)}R)` : ""}`;

/** El grupo del formulario (la ruta de su objeto en el armado) que resalta cada cosa dibujada. */
const RUTA_GRUPO: Record<GrupoBarras, readonly string[]> = {
  esquinas: ["esquinas"],
  caraB: ["caraB"],
  caraH: ["caraH"],
  anillo: ["anillo"],
  inferior: ["inferior", "refuerzoInferior"],
  superior: ["superior", "refuerzoInicio", "refuerzoFin", "superiorInicio", "superiorFin"],
  piel: ["piel"],
};
const RUTAS_CERCOS = ["cercos", "cercosInicio", "cercosFin", "cercosPie", "cercosCabeza"];
const es = (activo: string | null, rutas: readonly string[]) => (activo !== null && rutas.includes(activo)) || undefined;

/** Lo que resalta un trazo y la armadura que es (`data-ruta`): un clic en él lleva a su campo. */
export const ru = (activo: string | null, rutas: readonly string[]) => ({ "data-activo": es(activo, rutas), "data-ruta": rutas.join(" ") });
/** Lo mismo, para una entrada de la leyenda. */
export const en = (activo: string | null, rutas: readonly string[]) => ({ activo: es(activo, rutas), ruta: rutas.join(" ") });

/**
 * La armadura que hay bajo un punto de la pantalla, por sus rutas («superiorInicio»…): una línea tiene
 * uno o dos píxeles, así que se mira también a su alrededor.
 */
export function rutasEn(raiz: Element, x: number, y: number): string[] {
  for (const d of [0, 3, 6]) {
    for (const [a, b] of d ? [[0, -d], [0, d], [-d, 0], [d, 0]] : [[0, 0]]) {
      const el = document.elementFromPoint?.(x + a!, y + b!)?.closest("[data-ruta]");
      if (el && raiz.contains(el)) return el.getAttribute("data-ruta")!.split(" ");
    }
  }
  return [];
}

/** Una sección con su armado, a escala, en una caja de w × h px con sus cotas. */
export { Seccion as SeccionDibujada };
function Seccion({ s, w, h, x0 = 0, y0 = 0, activo, titulo, cotaY = true }: { s: SeccionArmada; w: number; h: number; x0?: number; y0?: number; activo: string | null; titulo?: string; cotaY?: boolean }) {
  const [mx, my] = [34, titulo ? 30 : 26];
  const k = Math.min((w - 2 * mx) / s.ancho, (h - 2 * my) / s.alto);
  const X = (x: number) => x0 + w / 2 + x * k;
  const Y = (y: number) => y0 + h / 2 - y * k + (titulo ? 5 : 0);
  const [a, b] = [s.ancho * k, s.alto * k];
  const c = s.cerco;
  return (
    <g data-seccion-armada>
      {titulo && (
        <text x={x0 + w / 2} y={y0 + 11} textAnchor="middle" className="ca-titulo">
          {titulo}
        </text>
      )}
      {s.forma === "circular" ? <circle cx={X(0)} cy={Y(0)} r={a / 2} className="cq-hormigon" /> : <rect x={X(-s.ancho / 2)} y={Y(s.alto / 2)} width={a} height={b} className="cq-hormigon" />}
      {c &&
        (s.forma === "circular" ? (
          <circle cx={X(0)} cy={Y(0)} r={(c.ancho * k) / 2} className="ca-cerco" {...ru(activo, RUTAS_CERCOS)} style={{ strokeWidth: Math.max(c.diametro * k, 1.1) }} />
        ) : c.gancho ? (
          <path d={`M${c.gancho.map(([u, v]) => `${X(u).toFixed(2)} ${Y(v).toFixed(2)}`).join("L")}`} fill="none" strokeLinejoin="round" className="ca-cerco" {...ru(activo, RUTAS_CERCOS)} style={{ strokeWidth: Math.max(c.diametro * k, 1.1) }} />
        ) : (
          <rect x={X(-c.ancho / 2)} y={Y(c.alto / 2)} width={c.ancho * k} height={c.alto * k} rx={Math.min(2 * c.diametro * k, 6)} className="ca-cerco" {...ru(activo, RUTAS_CERCOS)} style={{ strokeWidth: Math.max(c.diametro * k, 1.1) }} />
        ))}
      {c && s.ramas.map((x, i) => <line key={i} x1={X(x)} x2={X(x)} y1={Y(c.alto / 2)} y2={Y(-c.alto / 2)} className="ca-cerco" {...ru(activo, RUTAS_CERCOS)} style={{ strokeWidth: Math.max(c.diametro * k, 1.1) }} />)}
      {c && s.interiores?.map((x, i) => (
        <path key={`i${i}`} d={`M${x.puntos.map(([u, v]) => `${X(u).toFixed(2)} ${Y(v).toFixed(2)}`).join("L")}${x.cerrada ? "Z" : ""}`} className="ca-cerco" {...ru(activo, ["interiores", ...RUTAS_CERCOS])} style={{ strokeWidth: Math.max(c.diametro * k, 1.1) }} />
      ))}
      {s.barras.map((q, i) => (
        <circle key={i} cx={X(q.x)} cy={Y(q.y)} r={Math.max((q.diametro * k) / 2, 2.2)} className="ca-barra" data-grupo={q.grupo} {...ru(activo, q.ruta ? [q.ruta] : RUTA_GRUPO[q.grupo])} />
      ))}
      {/* Las cotas: su línea, sus topes y el valor (cm) */}
      <g className="cq-cota ca-cota-seccion">
        <path d={`M${X(-s.ancho / 2)} ${Y(-s.alto / 2) + 5}v8M${X(s.ancho / 2)} ${Y(-s.alto / 2) + 5}v8M${X(-s.ancho / 2)} ${Y(-s.alto / 2) + 9}H${X(s.ancho / 2)}`} />
        <text x={X(0)} y={Y(-s.alto / 2) + 22} textAnchor="middle">
          {s.cotas.x} = {cm(s.ancho)}
        </text>
        {cotaY && (
          <>
            <path d={`M${X(-s.ancho / 2) - 5} ${Y(s.alto / 2)}h-8M${X(-s.ancho / 2) - 5} ${Y(-s.alto / 2)}h-8M${X(-s.ancho / 2) - 9} ${Y(s.alto / 2)}V${Y(-s.alto / 2)}`} />
            <text x={X(-s.ancho / 2) - 14} y={Y(0)} textAnchor="middle" transform={`rotate(-90 ${X(-s.ancho / 2) - 14} ${Y(0)})`}>
              {s.cotas.y} = {cm(s.alto)}
            </text>
          </>
        )}
      </g>
    </g>
  );
}

/** Una entrada de la leyenda del croquis: el punto de su grupo y su texto. */
export function Entrada({ grupo, children, activo, ruta }: { ruta?: string;  grupo: GrupoBarras | "cercos" | "placa" | "borde" | "horquillas"; children: ReactNode; activo?: boolean | undefined }) {
  return (
    <span className="ca-entrada" data-activo={activo} data-ruta={ruta}>
      <i data-grupo={grupo} />
      {children}
    </span>
  );
}

function Avisos({ avisos }: { avisos: readonly string[] }) {
  return avisos.length ? <span className="ca-aviso">{avisos.join(" ")}</span> : null;
}

const SIN_SECCION = <div className="croquis croquis-vacio">La sección no es rectangular ni circular: su armado no se dibuja.</div>;

const ZONA_PILAR = { pie: { nombre: "Pie", ruta: "cercosPie" }, centro: { nombre: "Centro", ruta: "cercos" }, cabeza: { nombre: "Cabeza", ruta: "cercosCabeza" } } as const;

/**
 * El tramo de un pilar en alzado (CO1-f): entre las caras de sus dos nudos, con cada cerco en su sitio
 * y sus zonas (pie, centro y cabeza) acotadas y rotuladas con los cercos que llevan.
 */
function AlzadoTramo({ al, lado, x0, h, activo, corto }: { /** Sin lo que mide cada zona: en Propiedades no cabe (está en el banco). */ corto?: boolean; al: AlzadoPilar; lado: number; x0: number; h: number; activo: string | null }) {
  const [yt, yb] = corto ? [20, h - 20] : [34, h - 28];
  const k = (yb - yt) / Math.max(al.libre, 1e-9);
  const Y = (s: number) => yb - s * k;
  const ancho = Math.min(Math.max((lado / 1000) * k, 22), corto ? 28 : 60);
  const vuela = corto ? 8 : 18;
  const xc = x0 + (corto ? 26 : 54);
  const [xa, xb] = [xc - ancho / 2, xc + ancho / 2];
  return (
    <g data-alzado-pilar>
      {!corto && (
        <text x={xc} y={11} textAnchor="middle" className="ca-titulo">
          Tramo · {fmt(al.libre, 2)} m libres
        </text>
      )}
      {/* Los nudos de arriba y de abajo, y el tramo entre sus caras */}
      <rect x={xa - vuela} y={yt - 12} width={ancho + 2 * vuela} height={12} className="cq-hormigon" />
      <rect x={xa - vuela} y={yb} width={ancho + 2 * vuela} height={12} className="cq-hormigon" />
      <rect x={xa} y={yt} width={ancho} height={yb - yt} className="cq-hormigon" />
      {al.zonas.map((z) => {
        if (!z.cercos || !z.posiciones.length) return null;
        const px = (k * z.cercos.separacion) / 1000;
        const salto = Math.max(1, Math.ceil(2.5 / Math.max(px, 1e-9)));
        return (
          <g key={z.zona} className="ca-cerco" data-fino data-zona={z.zona} {...ru(activo, [z.propios ? ZONA_PILAR[z.zona].ruta : "cercos"])}>
            {z.posiciones.filter((_, i) => i % salto === 0).map((s, i) => (
              <line key={i} x1={xa + 2.5} x2={xb - 2.5} y1={Y(s)} y2={Y(s)} />
            ))}
          </g>
        );
      })}
      {/* Las barras, por dentro de los cercos, entrando en los nudos */}
      <line x1={xa + 4} x2={xa + 4} y1={yt - 9} y2={yb + 9} className="ca-linea" />
      <line x1={xb - 4} x2={xb - 4} y1={yt - 9} y2={yb + 9} className="ca-linea" />
      {/* Cada zona: su llave, lo que mide y sus cercos contados */}
      {al.zonas.map((z) => {
        const [y1, y2] = [Y(z.hasta), Y(z.desde)];
        const ym = (y1 + y2) / 2;
        const on = es(activo, [z.propios ? ZONA_PILAR[z.zona].ruta : "cercos"]);
        return (
          <g key={z.zona} data-zona-pilar={z.zona}>
            <path d={`M ${xb + 7} ${y1 + 1.5} h 5 V ${y2 - 1.5} h -5`} className="cq-guia" fill="none" />
            {/* La segunda línea, a un alto de letra de la primera: en unidades del dibujo se pisaban al encogerlo */}
            <text x={xb + 18} y={ym} dy="-0.2em">
              {ZONA_PILAR[z.zona].nombre}
              {!corto && ` · ${fmt(z.hasta - z.desde, 2)} m`}
            </text>
            <text x={xb + 18} y={ym} dy="1em" className="ca-rotulo" data-activo={on}>
              {z.cercos ? `${z.posiciones.length} cØ${z.cercos.diametro}/${z.cercos.separacion}` : "sin cercos"}
            </text>
          </g>
        );
      })}
    </g>
  );
}

const ESFUERZOS_PILAR = [
  { id: "N", titulo: "N", unidad: "kN" },
  { id: "My", titulo: "My", unidad: "kN·m" },
  { id: "Mz", titulo: "Mz", unidad: "kN·m" },
] as const;

/**
 * La envolvente de ELU de un esfuerzo a lo largo del tramo, junto a su alzado y a su misma altura: la
 * banda entre el mínimo y el máximo, con el cero en su sitio (la escala va de lo menor a lo mayor, con
 * el cero dentro) y sus valores en el pie y en la cabeza.
 */
function EsfuerzoTramo({ titulo, unidad, tramos, libre, x0, w, h }: { titulo: string; unidad: string; tramos: PuntoEsfuerzo[][]; libre: number; x0: number; w: number; h: number }) {
  const [yt, yb] = [34, h - 28];
  const k = (yb - yt) / Math.max(libre, 1e-9);
  const Y = (s: number) => yb - s * k;
  const todos = tramos.flat();
  const lo = Math.min(0, ...todos.map((p) => p.min));
  const hi = Math.max(0, ...todos.map((p) => p.max));
  const [xl, xr] = [x0 + 12, x0 + w - 12];
  const X = (v: number) => xl + ((v - lo) / Math.max(hi - lo, 1e-9)) * (xr - xl);
  const xc = (xl + xr) / 2;
  const valor = (v: number) => fmt(v, Math.abs(v) < 9.95 ? 1 : 0);
  const rango = (p: PuntoEsfuerzo) => (Math.abs(p.max - p.min) < 0.05 ? valor(p.max) : `${valor(p.min)} … ${valor(p.max)}`);
  const [pie, cabeza] = [todos[0], todos[todos.length - 1]];
  return (
    <g data-esfuerzo-pilar={titulo}>
      <text x={xc} y={11} textAnchor="middle" className="ca-titulo">
        {titulo} <tspan className="ca-unidad">{unidad}</tspan>
      </text>
      {/* Los niveles de la cabeza y del pie (las caras de los nudos), y el cero */}
      <path d={`M${x0 + 2} ${yt}H${x0 + w - 2}M${x0 + 2} ${yb}H${x0 + w - 2}`} className="ca-esf-nivel" />
      <line x1={X(0)} x2={X(0)} y1={yt - 3} y2={yb + 3} className="ca-esf-eje" />
      {tramos.map((t, i) => {
        if (!t.length) return null;
        const banda = `M ${X(t[0]!.min)} ${Y(t[0]!.x)} ${t.map((p) => `L ${X(p.min)} ${Y(p.x)}`).join(" ")} ${[...t].reverse().map((p) => `L ${X(p.max)} ${Y(p.x)}`).join(" ")} Z`;
        // Hasta el cero: lo que el esfuerzo llega a valer, relleno más suave
        const alCero = `M ${X(0)} ${Y(t[0]!.x)} ${t.map((p) => `L ${X(p.min > 0 ? p.min : p.max < 0 ? p.max : 0)} ${Y(p.x)}`).join(" ")} L ${X(0)} ${Y(t[t.length - 1]!.x)} Z`;
        return (
          <g key={i}>
            <path d={alCero} className="ca-esf-fondo" />
            <path d={banda} className="ca-esf-banda" />
            <path d={`M ${t.map((p) => `${X(p.max)} ${Y(p.x)}`).join(" L ")}`} className="ca-esf-linea" />
            <path d={`M ${t.map((p) => `${X(p.min)} ${Y(p.x)}`).join(" L ")}`} className="ca-esf-linea" />
          </g>
        );
      })}
      {[pie, cabeza].map((p, i) =>
        p ? (
          <g key={i}>
            <circle cx={X(p.min)} cy={Y(p.x)} r={2.2} className="ca-esf-punto" />
            <circle cx={X(p.max)} cy={Y(p.x)} r={2.2} className="ca-esf-punto" />
            <text x={xc} y={i === 0 ? yb + 14 : yt - 7} textAnchor="middle" className="ca-esf-valor">
              {rango(p)}
            </text>
          </g>
        ) : null,
      )}
    </g>
  );
}

/**
 * La sección de un tramo de pilar con su armado. Con `libre` (el tramo entre las caras de sus nudos),
 * además su alzado con las zonas de cercos (CO1-f) y, con `esfuerzos`, las envolventes de ELU de N, My
 * y Mz a su misma altura (§8.14).
 */
export function CroquisPilar({
  seccion,
  armado,
  recubrimiento,
  activo,
  grande,
  libre,
  solapes,
  zonaSismo,
  esfuerzos,
}: {
  seccion: { b: number; h: number } | { D: number } | undefined;
  armado: Partial<ArmadoTramoPilar> | undefined;
  recubrimiento: number;
  activo: string | null;
  grande?: boolean;
  libre?: number | undefined;
  solapes?: Readonly<Record<number, number>> | undefined;
  /** D1: el largo mínimo de las zonas extremas de cercos que pide el sismo, m. */
  zonaSismo?: number | undefined;
  esfuerzos?: DatosEsfuerzosArmado | null | undefined;
}) {
  // En Propiedades, al ancho del panel: la letra sale a su tamaño y no se encoge el dibujo
  const [WS, H] = grande ? [320, 280] : [140, libre !== undefined ? 156 : 150];
  const al = seccion && libre !== undefined && libre > 0 ? alzadoPilar(seccion, libre, armado, solapes, zonaSismo) : null;
  const curvas = al && esfuerzos ? ESFUERZOS_PILAR.flatMap((e) => (esfuerzos.esfuerzos[e.id]?.length ? [{ ...e, tramos: esfuerzos.esfuerzos[e.id]! }] : [])) : [];
  const [WA, WE] = [al ? (grande ? 236 : 146) : 0, 116];
  const W = WS + WA + curvas.length * WE;
  const [svg, letra] = useLetra(W);
  if (!seccion) return SIN_SECCION;
  const s = seccionPilarArmada(seccion, armado, recubrimiento);
  const completo = !!armado && s.barras.length > 0 && !!armado.cercos && (armado.anillo ? true : armado.esquinas !== undefined);
  const As = completo ? areaDe(armado as ArmadoTramoPilar) : 0;
  const Ac = "D" in seccion ? (Math.PI * seccion.D ** 2) / 4 : seccion.b * seccion.h;
  const a = armado ?? {};
  const dentro = textoInteriores(a.cercos?.diametro ? (interioresPilar(seccion, a, recubrimiento)?.piezas ?? []) : []);
  return (
    <figure className="croquis" data-croquis-armado="pilar">
      {/* `--ratio`: en el banco, el ancho sale del alto que queda, para que quepa entero (index.css) */}
      <svg ref={svg} style={{ ...letra, "--ratio": W / H } as CSSProperties} viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={`Sección del pilar con ${s.barras.length} barras${al ? ", su tramo en alzado con las zonas de cercos" : ""}${curvas.length ? " y sus esfuerzos" : ""}`}>
        <Seccion s={s} w={WS} h={H} activo={activo} />
        {!s.barras.length && (
          <text x={WS / 2} y={H / 2 + 4} textAnchor="middle" className="ca-falta">
            sin armado
          </text>
        )}
        {al && <AlzadoTramo al={al} lado={"D" in seccion ? seccion.D : seccion.h} x0={WS} h={H} activo={activo} corto={!grande} />}
        {al && curvas.map((e, i) => <EsfuerzoTramo key={e.id} titulo={e.titulo} unidad={e.unidad} tramos={e.tramos} libre={al.libre} x0={WS + WA + i * WE} w={WE} h={H} />)}
      </svg>
      <figcaption>
        {a.anillo?.n ? <Entrada grupo="anillo" {...en(activo, ["anillo"])}>{barras(a.anillo)} en el anillo</Entrada> : null}
        {a.esquinas ? <Entrada grupo="esquinas" {...en(activo, ["esquinas"])}>4Ø{a.esquinas} en las esquinas</Entrada> : null}
        {a.caraB?.n && a.caraB.diametro ? <Entrada grupo="caraB" {...en(activo, ["caraB"])}>{2 * a.caraB.n}Ø{a.caraB.diametro} en las caras b</Entrada> : null}
        {a.caraH?.n && a.caraH.diametro ? <Entrada grupo="caraH" {...en(activo, ["caraH"])}>{2 * a.caraH.n}Ø{a.caraH.diametro} en las caras h</Entrada> : null}
        {a.cercos?.diametro && a.cercos.separacion ? (
          <Entrada grupo="cercos" {...en(activo, RUTAS_CERCOS)}>
            {al && !grande ? `${al.cercos} cercos en ${fmt(al.libre, 2)} m libres` : `cercos ${textoCercosPilar(a as ArmadoTramoPilar)}${al ? ` · ${al.cercos} en el tramo` : ""}`}
          </Entrada>
        ) : null}
        {dentro && <Entrada grupo="cercos" {...en(activo, ["interiores"])}>{dentro} en cada nivel</Entrada>}
        {curvas.length > 0 && <span className="ca-dato">Esfuerzos: la banda entre el mínimo y el máximo de {esfuerzos!.combinaciones}, a la altura del tramo, con la línea del cero; arriba, los de la cabeza y abajo, los del pie.</span>}
        {completo && (
          <span className="ca-dato" data-as>
            {barrasDe(armado as ArmadoTramoPilar)} barras · As = {fmt(As / 100, 2)} cm² · ρ = {fmt((100 * As) / Ac, 2)} %
          </span>
        )}
        <Avisos avisos={s.avisos} />
      </figcaption>
    </figure>
  );
}

const NOMBRE_ZONA: Record<ZonaVano, string> = { inicio: "Apoyo de inicio", centro: "Centro", fin: "Apoyo del fin" };

/** El alzado de un vano de viga con sus tres zonas, y la sección de cada una. */
export function CroquisViga({ g, armado, recubrimiento, activo, grande }: { g: Extract<GeometriaParte, { tipo: "vigas" }>; armado: Partial<ArmadoVanoViga> | undefined; recubrimiento: number; activo: string | null; grande?: boolean }) {
  const W = grande ? 720 : 330;
  const al = alzadoVano(g.luz, armado);
  // En Propiedades los cercos de cada zona no caben en una línea: los del centro van en la de debajo
  const baja = !grande && al.zonas.some((z) => z.cercosPropios) ? 14 : 0;
  const [HA, HS] = grande ? [170, 250] : [140 + baja, 140];
  const [svg, letra] = useLetra(W);
  // El alzado: la viga entre sus apoyos, con el canto exagerado (la luz no cabe a su escala)
  const ap = 16;
  const [x0, x1] = [ap + 8, W - ap - 8];
  // De arriba abajo: la superior de cada zona, la viga, la inferior, los cercos de cada zona y la luz
  const [yt, yb] = [26, HA - baja - 74];
  const X = (s: number) => x0 + (g.luz > 0 ? s / g.luz : 0) * (x1 - x0);
  const variasSup = al.zonas.some((z) => z.superiorPropia);
  const variosCercos = al.zonas.some((z) => z.cercosPropios);
  const distintas = variasSup || variosCercos || !!al.refuerzoInferior;
  const zonasSeccion: ZonaVano[] = distintas ? [...ZONAS_VANO] : ["centro"];
  const ws = W / (grande ? Math.max(zonasSeccion.length, 2) : 3);
  const off = (W - ws * zonasSeccion.length) / 2;
  const secciones = g.seccion ? zonasSeccion.map((z) => seccionVigaArmada(g.seccion!, armado, z, recubrimiento)) : [];
  const avisos = [...new Set(secciones.flatMap((s) => s.avisos))];
  const rutaSup = (z: ZonaVano) => (z === "centro" ? "superior" : z === "inicio" ? (armado?.superiorInicio ? "superiorInicio" : "refuerzoInicio") : armado?.superiorFin ? "superiorFin" : "refuerzoFin");
  const rutaCer = (z: ZonaVano) => (z === "inicio" ? "cercosInicio" : z === "fin" ? "cercosFin" : "cercos");
  return (
    <figure className="croquis" data-croquis-armado="viga">
      <svg ref={svg} style={letra} viewBox={`0 0 ${W} ${HA + (g.seccion ? HS : 0)}`} width={W} height={HA + (g.seccion ? HS : 0)} role="img" aria-label="Alzado del vano con su armado y sus secciones">
        {/* Los apoyos: el pilar o la viga de cada extremo; un extremo libre, sin él */}
        {g.apoyos.map((a, i) => {
          const x = i === 0 ? x0 - ap : x1;
          return a ? (
            <g key={i}>
              <rect x={x} y={yt} width={ap} height={yb - yt + 10} className="cq-hormigon" />
              <text x={i === 0 ? 2 : W - 2} y={HA - 8} textAnchor={i === 0 ? "start" : "end"}>
                {a}
              </text>
            </g>
          ) : (
            <text key={i} x={i === 0 ? 2 : W - 2} y={HA - 8} textAnchor={i === 0 ? "start" : "end"}>
              libre
            </text>
          );
        })}
        <rect x={x0} y={yt} width={x1 - x0} height={yb - yt} className="cq-hormigon" />
        {/* Las zonas: los cuartos de la luz junto a los apoyos */}
        {distintas && [g.luz / 4, (3 * g.luz) / 4].map((s, i) => <line key={i} x1={X(s)} x2={X(s)} y1={yt - 6} y2={yb + 44 + baja} className="cq-eje" />)}
        {al.zonas.map((z) => {
          if (!z.cercos || !z.posiciones.length) return null;
          const px = ((x1 - x0) * z.cercos.separacion) / 1000 / Math.max(g.luz, 1e-9);
          const salto = Math.max(1, Math.ceil(3 / Math.max(px, 1e-9)));
          return (
            <g key={z.zona} className="ca-cerco" data-fino {...ru(activo, [z.cercosPropios ? rutaCer(z.zona) : "cercos"])}>
              {z.posiciones.filter((_, i) => i % salto === 0).map((s, i) => (
                <line key={i} x1={X(s)} x2={X(s)} y1={yt + 4} y2={yb - 4} />
              ))}
            </g>
          );
        })}
        {/* La superior corrida y, en las zonas de apoyo con la suya, otra línea debajo */}
        {al.zonas[1].superior && <line x1={x0 - (g.apoyos[0] ? ap - 4 : 0)} x2={x1 + (g.apoyos[1] ? ap - 4 : 0)} y1={yt + 5} y2={yt + 5} className="ca-linea" data-grupo="superior" {...ru(activo, ["superior"])} />}
        {al.zonas.map((z) =>
          z.superiorPropia ? (
            <line key={z.zona} x1={z.zona === "inicio" ? x0 - (g.apoyos[0] ? ap - 4 : 0) : X(z.desde) - 8} x2={z.zona === "fin" ? x1 + (g.apoyos[1] ? ap - 4 : 0) : X(z.hasta) + 8} y1={yt + 10} y2={yt + 10} className="ca-linea" data-grupo="superior" data-grueso {...ru(activo, [rutaSup(z.zona)])} />
          ) : null,
        )}
        {al.inferior && <line x1={x0 - (g.apoyos[0] ? ap - 4 : 0)} x2={x1 + (g.apoyos[1] ? ap - 4 : 0)} y1={yb - 5} y2={yb - 5} className="ca-linea" data-grupo="inferior" {...ru(activo, ["inferior"])} />}
        {al.refuerzoInferior && <line x1={X(g.luz / 4) - 8} x2={X((3 * g.luz) / 4) + 8} y1={yb - 10} y2={yb - 10} className="ca-linea" data-grupo="inferior" data-grueso {...ru(activo, ["refuerzoInferior"])} />}
        {al.piel && <line x1={x0} x2={x1} y1={(yt + yb) / 2} y2={(yt + yb) / 2} className="ca-linea" data-grupo="piel" {...ru(activo, ["piel"])} />}
        {/* Los rótulos: arriba, la superior de cada zona; abajo, la inferior y los cercos */}
        {al.zonas.map((z) => {
          const xm = (X(z.desde) + X(z.hasta)) / 2;
          const sup = z.zona === "centro" ? z.superior : z.superiorPropia ? z.superior : undefined;
          const cer = z.zona === "centro" ? z.cercos : z.cercosPropios ? z.cercos : undefined;
          return (
            <g key={z.zona}>
              {sup && (
                <text x={xm} y={yt - 8} textAnchor="middle" className="ca-rotulo" data-grupo="superior" {...ru(activo, [rutaSup(z.zona)])}>
                  {z.zona === "centro" ? "sup " : ""}
                  {barras(sup)}
                </text>
              )}
              {cer && (
                <text x={xm} y={yb + 38 + (z.zona === "centro" ? baja : 0)} textAnchor="middle" className="ca-rotulo" data-grupo="cercos" {...ru(activo, [rutaCer(z.zona)])}>
                  {cercos(cer)}
                </text>
              )}
            </g>
          );
        })}
        {al.inferior && (
          <text x={(x0 + x1) / 2} y={yb + 20} textAnchor="middle" className="ca-rotulo" data-grupo="inferior" {...ru(activo, ["inferior"])}>
            inf {barras(sumarBarras(al.inferior, al.refuerzoInferior))}
          </text>
        )}
        <text x={(x0 + x1) / 2} y={HA - 8} textAnchor="middle">
          luz {fmt(g.luz, 2)} m{distintas && grande ? " · apoyos: L/4" : ""}
        </text>
        {!al.inferior && !al.zonas[1].superior && (
          <text x={(x0 + x1) / 2} y={(yt + yb) / 2 + 4} textAnchor="middle" className="ca-falta">
            sin armado
          </text>
        )}
        {secciones.map((s, i) => (
          <Seccion key={zonasSeccion[i]} s={s} w={ws} h={HS} x0={off + i * ws} y0={HA} activo={activo} titulo={distintas ? NOMBRE_ZONA[zonasSeccion[i]!] : "Sección"} cotaY={i === 0} />
        ))}
      </svg>
      <figcaption>
        {al.inferior && <Entrada grupo="inferior" {...en(activo, RUTA_GRUPO.inferior)}>inferior {barras(al.inferior)}{al.refuerzoInferior ? ` (centro ${barras(sumarBarras(al.inferior, al.refuerzoInferior))})` : ""}</Entrada>}
        {al.zonas[1].superior && (
          <Entrada grupo="superior" {...en(activo, RUTA_GRUPO.superior)}>
            superior {barras(al.zonas[1].superior)}
            {variasSup ? ` (${al.zonas.filter((z) => z.superiorPropia).map((z) => `${z.zona} ${barras(z.superior!)}`).join(", ")})` : ""}
          </Entrada>
        )}
        {al.zonas[1].cercos && (
          <Entrada grupo="cercos" {...en(activo, RUTAS_CERCOS)}>
            {cercos(al.zonas[1].cercos)}
            {variosCercos ? ` (${al.zonas.filter((z) => z.cercosPropios).map((z) => `${z.zona} ${cercos(z.cercos!)}`).join(", ")})` : ""}
          </Entrada>
        )}
        {al.piel && <Entrada grupo="piel" {...en(activo, ["piel"])}>piel {barras(al.piel)} por cara</Entrada>}
        {!g.seccion && <span className="ca-dato">La sección no es rectangular: no se dibuja.</span>}
        <Avisos avisos={avisos} />
      </figcaption>
    </figure>
  );
}

const ARMADURAS: readonly ArmaduraForjado[] = ["x-inf", "x-sup", "y-inf", "y-sup"];
const NOMBRE_ARMADURA: Record<ArmaduraForjado, string> = { "x-inf": "X inferior", "x-sup": "X superior", "y-inf": "Y inferior", "y-sup": "Y superior" };
const vale = (b: Partial<BarrasForjado> | undefined): b is BarrasForjado => !!b && typeof b.diametro === "number" && b.diametro > 0 && ((typeof b.separacion === "number" && b.separacion > 0) || (typeof b.n === "number" && b.n > 0));

/**
 * La sección de una losa con su armadura base. Maciza (y los ábacos de un reticular): un metro de
 * losa cortado por un plano perpendicular a las barras X, que se ven de punta, con las Y por dentro
 * (como las toma la comprobación). Reticular: el nervio de cada dirección, con sus barras de punta.
 */
export function CroquisLosa({ g, armado, recubrimiento, activo }: { g: Extract<GeometriaParte, { tipo: "losas" }>; armado: Partial<ArmadoForjado> | undefined; recubrimiento: number; activo: string | null }) {
  const W = 330;
  const [svg, letra] = useLetra(W);
  const base = (armado?.base ?? {}) as Partial<Record<ArmaduraForjado, Partial<BarrasForjado>>>;
  const abacos = (armado?.abacos ?? {}) as Partial<Record<ArmaduraForjado, Partial<BarrasForjado>>>;
  const ret = g.reticular;
  const t = g.espesor;
  /** Un metro de losa maciza (o de ábaco) con su parrilla, en (x0, y0) con w px de ancho. */
  const parrilla = (r: typeof base, raiz: string, x0: number, y0: number, w: number, titulo: string | null) => {
    const k = w / 1000;
    const h = t * k;
    const Y = (desdeAbajo: number) => y0 + h - desdeAbajo * k;
    const [xi, xs, yi, ys] = [r["x-inf"], r["x-sup"], r["y-inf"], r["y-sup"]];
    const puntos = (b: Partial<BarrasForjado> | undefined, y: number, a: ArmaduraForjado) =>
      vale(b) && b.separacion
        ? Array.from({ length: Math.min(200, Math.max(1, Math.floor(1000 / b.separacion))) }, (_, i) => <circle key={`${a}${i}`} cx={x0 + (b.separacion! / 2 + i * b.separacion!) * k} cy={y} r={Math.max((b.diametro * k) / 2, 2)} className="ca-barra" data-grupo={a.endsWith("inf") ? "inferior" : "superior"} {...ru(activo, [`${raiz}.${a}`])} />)
        : null;
    const linea = (b: Partial<BarrasForjado> | undefined, y: number, a: ArmaduraForjado) => (vale(b) ? <line x1={x0 + 3} x2={x0 + w - 3} y1={y} y2={y} className="ca-linea" data-grupo={a.endsWith("inf") ? "inferior" : "superior"} {...ru(activo, [`${raiz}.${a}`])} /> : null);
    const [oxi, oxs] = [vale(xi) ? xi.diametro : 0, vale(xs) ? xs.diametro : 0];
    return (
      <g>
        {titulo && (
          <text x={x0 + w / 2} y={y0 - 6} textAnchor="middle" className="ca-titulo">
            {titulo}
          </text>
        )}
        <rect x={x0} y={y0} width={w} height={h} className="cq-hormigon" />
        {puntos(xi, Y(recubrimiento + oxi / 2), "x-inf")}
        {linea(yi, Y(recubrimiento + oxi + (vale(yi) ? yi.diametro : 0) / 2) - 1, "y-inf")}
        {puntos(xs, Y(t - recubrimiento - oxs / 2), "x-sup")}
        {linea(ys, Y(t - recubrimiento - oxs - (vale(ys) ? ys.diametro : 0) / 2) + 1, "y-sup")}
      </g>
    );
  };
  /** El nervio de una dirección (un intereje de ancho), con sus barras de punta. */
  const nervio = (dir: "x" | "y", x0: number, y0: number, w: number) => {
    const r = ret!;
    const k = w / r.intereje;
    const h = t * k;
    const [bw, hf] = [r.nervio * k, r.capa * k];
    const xm = x0 + w / 2;
    const fila = (a: ArmaduraForjado, y: number) => {
      const b = base[a];
      if (!vale(b) || !b.n) return null;
      const medio = Math.max(0, r.nervio / 2 - recubrimiento - b.diametro / 2) * k;
      const xs = b.n === 1 ? [0] : Array.from({ length: b.n }, (_, i) => -medio + (2 * medio * i) / (b.n! - 1));
      return xs.map((x, i) => <circle key={`${a}${i}`} cx={xm + x} cy={y} r={Math.max((b.diametro * k) / 2, 2)} className="ca-barra" data-grupo={a.endsWith("inf") ? "inferior" : "superior"} {...ru(activo, [`${"base"}.${a}`])} />);
    };
    const [inf, sup] = [`${dir}-inf` as ArmaduraForjado, `${dir}-sup` as ArmaduraForjado];
    const d = (a: ArmaduraForjado) => (vale(base[a]) ? base[a]!.diametro! : 0);
    return (
      <g>
        <text x={xm} y={y0 - 6} textAnchor="middle" className="ca-titulo">
          Nervio {dir.toUpperCase()}
        </text>
        <path d={`M${x0} ${y0}H${x0 + w}V${y0 + hf}H${xm + bw / 2}V${y0 + h}H${xm - bw / 2}V${y0 + hf}H${x0}Z`} className="cq-hormigon" />
        {fila(inf, y0 + h - (recubrimiento + d(inf) / 2) * k)}
        {fila(sup, y0 + (recubrimiento + d(sup) / 2) * k)}
        <text x={xm} y={y0 + h + 13} textAnchor="middle">
          {cm(r.nervio)} · cada {cm(r.intereje)}
        </text>
      </g>
    );
  };
  const hayAbacos = ARMADURAS.some((a) => vale(abacos[a]));
  const wn = 118;
  const hn = ret ? (t * wn) / ret.intereje : 0;
  const [xp, wp] = [12, 278];
  const hp = (t * wp) / 1000;
  const H = ret ? 20 + hn + 22 + (hayAbacos ? 22 + hp + 8 : 0) : 14 + hp;
  const texto = (r: typeof base, a: ArmaduraForjado) => (vale(r[a]) ? `${textoBarrasForjado(r[a] as BarrasForjado)}${r[a]!.n !== undefined ? " por nervio" : ""}` : "—");
  return (
    <figure className="croquis" data-croquis-armado="losa">
      <svg ref={svg} style={letra} viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label="Sección de la losa con su armadura base">
        {ret ? (
          <>
            {nervio("x", 30, 20, wn)}
            {nervio("y", W - 30 - wn, 20, wn)}
            {hayAbacos && parrilla(abacos, "abacos", (W - wp) / 2, 20 + hn + 22 + 22, wp, "Ábacos: un metro de losa")}
          </>
        ) : (
          <>
            {parrilla(base, "base", xp, 8, wp, null)}
            <text x={xp + wp + 6} y={8 + hp / 2 + 4}>
              {cm(t)}
            </text>
          </>
        )}
      </svg>
      <figcaption>
        {ARMADURAS.map((a) => (
          <Entrada key={a} grupo={a.endsWith("inf") ? "inferior" : "superior"} {...en(activo, [`${"base"}.${a}`])}>
            {NOMBRE_ARMADURA[a]} {texto(base, a)}
          </Entrada>
        ))}
        {!ret && <span className="ca-dato">Un metro de losa: las barras X, de punta; las Y, por dentro.</span>}
        {hayAbacos && <span className="ca-dato">Ábacos: {ARMADURAS.map((a) => `${NOMBRE_ARMADURA[a]} ${texto(abacos, a)}`).join(" · ")}</span>}
      </figcaption>
    </figure>
  );
}

/**
 * La armadura de punzonamiento de una unión: la planta del pilar con el perímetro crítico (a 2·d) y
 * los perímetros de cercos, sólo en un pilar interior (en uno de borde o de esquina, lo que hay
 * depende del borde de la losa: se ve en la planta).
 */
export function CroquisPunzonamiento({ g, armado, activo }: { g: Extract<GeometriaParte, { tipo: "punzonamiento" }>; armado: (Partial<ArmaduraPunzonamiento> & { placa?: Partial<PlacaPunzonamiento> }) | undefined; activo: string | null }) {
  const [W, H] = [300, 220];
  const [svg, letra] = useLetra(W);
  if (g.punta && g.d) return <CroquisPuntaMuro g={g} punta={g.punta} d={g.d} armado={armado} activo={activo} />;
  const sc = g.seccion;
  if (!sc || !g.d) return null;
  const d = g.d;
  // En planta, como el pilar con giro 0: el canto h según x
  const [a, b] = "D" in sc ? [sc.D, sc.D] : [sc.h, sc.b];
  const fuera = Math.max(2 * d, g.alcance ?? 0);
  const k = Math.min((W - 30) / (a + 2 * fuera), (H - 34) / (b + 2 * fuera));
  const [cx, cy] = [W / 2, H / 2 - 6];
  /** El contorno a una distancia r de la cara del pilar (esquinas redondeadas; de un circular, otro círculo). */
  const contorno = (r: number, props: { className: string; style?: CSSProperties; "data-activo"?: boolean | undefined }, key?: number) =>
    "D" in sc ? <circle key={key} cx={cx} cy={cy} r={(sc.D / 2 + r) * k} {...props} /> : <rect key={key} x={cx - (a / 2 + r) * k} y={cy - (b / 2 + r) * k} width={(a + 2 * r) * k} height={(b + 2 * r) * k} rx={r * k} {...props} />;
  const sr = armado?.separacion;
  const n = g.perimetros ?? 0;
  const radios = sr && n ? Array.from({ length: n }, (_, i) => (g.alcance ?? 0) - (n - 1 - i) * sr).filter((r) => r > 0) : [];
  const interior = g.posicion === "interior";
  return (
    <figure className="croquis" data-croquis-armado="punzonamiento">
      <svg ref={svg} style={letra} viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label="Planta del pilar con el perímetro crítico y los perímetros de cercos">
        {contorno(2 * d, { className: "ca-critico" })}
        {radios.map((r, i) => contorno(r, { className: "ca-cerco", ...ru(activo, ["diametro", "ramas", "separacion"]) }, i))}
        {contorno(0, { className: "cq-hormigon" })}
        <text x={cx} y={cy + (b / 2 + 2 * d) * k + 14} textAnchor="middle">
          perímetro crítico, a 2·d = {cm(2 * d)}
        </text>
      </svg>
      <figcaption>
        {radios.length > 0 && armado?.diametro ? (
          <Entrada grupo="cercos" {...en(activo, ["diametro", "ramas", "separacion"])}>
            {radios.length} perímetros de cercos Ø{armado.diametro}, cada {sr} mm, hasta {cm(g.alcance ?? 0)} cm de la cara
          </Entrada>
        ) : (
          <span className="ca-dato">Sin armadura de punzonamiento.</span>
        )}
        {armado?.placa?.t ? (
          <Entrada grupo="placa" activo={!!activo?.startsWith("placa.")}>
            Placa de {armado.placa.a} × {armado.placa.b} × {armado.placa.t} mm
          </Entrada>
        ) : null}
        {!interior && <span className="ca-dato">Pilar de {g.posicion}: los perímetros se cortan en el borde de la losa (aquí, enteros).</span>}
      </figcaption>
    </figure>
  );
}

/** CO4-9: la punta de un muro en planta, con el muro hacia la derecha: su área cargada, el perímetro crítico y los de cercos, abiertos hacia él. */
function CroquisPuntaMuro({ g, punta, d, armado, activo }: { g: Extract<GeometriaParte, { tipo: "punzonamiento" }>; punta: PuntaDibujada; d: number; armado: Partial<ArmaduraPunzonamiento> | undefined; activo: string | null }) {
  const [W, H] = [300, 220];
  const [svg, letra] = useLetra(W);
  // En sus ejes: la punta en el origen y el muro según +x (mm)
  const p: PuntaDibujada = { ...punta, punto: [0, 0], u: [1, 0] };
  const sr = armado?.separacion;
  const n = g.perimetros ?? 0;
  const radios = sr && n ? Array.from({ length: n }, (_, i) => (g.alcance ?? 0) - (n - 1 - i) * sr).filter((r) => r > 0) : [];
  const fuera = Math.max(2 * d, g.alcance ?? 0);
  const [b, lado] = [1000 * punta.espesor, 1000 * punta.lado];
  const muro = lado + 0.6 * fuera;
  const k = Math.min((W - 30) / (fuera + muro), (H - 34) / (b + 2 * fuera));
  const [x0, y0] = [15 + fuera * k, H / 2 - 6];
  const camino = (q: readonly (readonly [number, number])[]) => q.map(([x, y], i) => `${i ? "L" : "M"}${(x0 + 1000 * x * k).toFixed(1)} ${(y0 - 1000 * y * k).toFixed(1)}`).join("");
  return (
    <figure className="croquis" data-croquis-armado="punzonamiento">
      <svg ref={svg} style={letra} viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label="Planta de la punta del muro con el perímetro crítico y los perímetros de cercos">
        <path d={camino(contornoPunta(p, (2 * d) / 1000))} className="ca-critico" fill="none" />
        {radios.map((r, i) => (
          <path key={i} d={camino(contornoPunta(p, r / 1000))} fill="none" className="ca-cerco" {...ru(activo, ["diametro", "ramas", "separacion"])} />
        ))}
        <rect x={x0} y={y0 - (b / 2) * k} width={muro * k} height={b * k} className="cq-hormigon" />
        <text x={W / 2} y={y0 + (b / 2 + fuera) * k + 14} textAnchor="middle">
          perímetro crítico, a 2·d = {cm(2 * d)}
        </text>
      </svg>
      <figcaption>
        {radios.length > 0 && armado?.diametro ? (
          <Entrada grupo="cercos" {...en(activo, ["diametro", "ramas", "separacion"])}>
            {radios.length} perímetros de cercos Ø{armado.diametro}, cada {sr} mm, hasta {cm(g.alcance ?? 0)} cm de la cara
          </Entrada>
        ) : (
          <span className="ca-dato">Sin armadura de punzonamiento.</span>
        )}
        <span className="ca-dato">Punta de muro: cuentan el frente y {cm(lado)} cm de cada cara; los perímetros se cortan en los bordes y los huecos de la losa (aquí, enteros).</span>
      </figcaption>
    </figure>
  );
}

/** Las barras de una dirección de una parrilla de zapata, si valen (Ø y separación). */
const barrasZapata = (b: Partial<BarrasZapata> | undefined): b is BarrasZapata => !!b && typeof b.diametro === "number" && b.diametro > 0 && typeof b.separacion === "number" && b.separacion > 0;

/** Dónde va cada barra de una dirección a lo largo de un ancho (mm): de recubrimiento a recubrimiento, cada separación como mucho. */
function posicionesBarras(ancho: number, rec: number, sep: number): number[] {
  const libre = ancho - 2 * rec;
  if (!(libre > 0)) return [];
  const n = Math.min(60, Math.floor(libre / sep + 1e-9) + 1);
  return n > 1 ? Array.from({ length: n }, (_, i) => rec + (i * libre) / (n - 1)) : [ancho / 2];
}

/**
 * CO5: la zapata de un pilar, a escala: su planta (B × L, con el pilar donde lo ponen sus linderos y
 * las barras de sus parrillas) y su sección según x (el canto, con las barras). Sigue a lo que se escribe.
 */
export function CroquisZapata({ g, armado, recubrimiento, activo }: { g: Extract<GeometriaParte, { tipo: "zapatas" }>; armado: Partial<Zapata> | undefined; recubrimiento: number; activo: string | null }) {
  const [W, H] = [520, 250];
  const [svg, letra] = useLetra(W);
  const B = (armado?.B ?? 0) * 1000;
  const L = (armado?.L ?? 0) * 1000;
  const hz = (armado?.h ?? 0) * 1000;
  const p = g.pilar;
  if (!(B > 0 && L > 0) || !p) return <div className="croquis croquis-vacio">{p ? "Sin dimensiones: escriba B, L y el canto, o «Proponer»." : "La sección del pilar no es rectangular ni circular: la zapata no se dibuja."}</div>;
  // El pilar respecto a la esquina de la zapata (lo de `contornoZapata`, al revés), mm
  let [px, py] = [B / 2, L / 2];
  for (const l of g.linderos) {
    const s = l[0] === "+" ? 1 : -1;
    if (l[1] === "x") px = B / 2 + s * (B / 2 - p.cx / 2);
    else py = L / 2 + s * (L / 2 - p.cy / 2);
  }
  const rec = recubrimiento;
  const inf = armado?.inferior;
  const sup = armado?.superior;
  /** Una medianera con el lindero según y: la comprobación lleva las barras de y por fuera. */
  const yFuera = g.linderos.length === 1 && g.linderos[0]![1] === "y";
  // La planta, a la izquierda; la sección según x, a la derecha
  const [wp, hp] = [250, 214];
  const k = Math.min((wp - 50) / B, (hp - 44) / L);
  const [ox, oy] = [30 + (wp - 50 - B * k) / 2, 18 + (hp - 44 - L * k) / 2];
  const X = (x: number) => ox + x * k;
  const Y = (y: number) => oy + (L - y) * k;
  const discontinua = (cara: "inferior" | "superior") => (cara === "superior" ? { strokeWidth: 1, strokeDasharray: "4 3" } : { strokeWidth: 1 });
  const lineasPlanta = (cara: "inferior" | "superior") => {
    const pz = cara === "inferior" ? inf : sup;
    const r: ReactNode[] = [];
    if (!pz) return r;
    if (barrasZapata(pz.x)) for (const y of posicionesBarras(L, rec, pz.x.separacion)) r.push(<line key={`${cara}x${y}`} x1={X(rec)} x2={X(B - rec)} y1={Y(y)} y2={Y(y)} className="ca-linea" data-grupo={cara} {...ru(activo, [`${cara}.x`])} style={discontinua(cara)} />);
    if (barrasZapata(pz.y)) for (const x of posicionesBarras(B, rec, pz.y.separacion)) r.push(<line key={`${cara}y${x}`} x1={X(x)} x2={X(x)} y1={Y(rec)} y2={Y(L - rec)} className="ca-linea" data-grupo={cara} {...ru(activo, [`${cara}.y`])} style={discontinua(cara)} />);
    return r;
  };
  // La sección según x: B de ancho y el canto, con el arranque del pilar encima
  const [x0s, ws, hs] = [wp + 20, W - wp - 30, 210];
  const alto = hz > 0 ? hz : Math.min(B, L) / 4;
  const ks = Math.min((ws - 50) / B, (hs - 70) / (alto * 1.4));
  const [sx, sy] = [x0s + (ws - 20 - B * ks) / 2, 30 + alto * 0.4 * ks];
  const SX = (x: number) => sx + x * ks;
  const SY = (z: number) => sy + (alto - z) * ks;
  const puntos = (cara: "inferior" | "superior") => {
    const pz = cara === "inferior" ? inf : sup;
    if (!pz || !barrasZapata(pz.x) || !barrasZapata(pz.y)) return null;
    const [dx, dy] = [pz.x.diametro, pz.y.diametro];
    // Las de x, más afuera (enteras en la sección); las de y, cortadas, por dentro. Con el lindero según
    // y, al revés, como las calcula la comprobación (Z1-H4: lleva el lindero al −x del módulo)
    const [fuera, dentro] = yFuera ? [dy, dx] : [dx, dy];
    const zx = cara === "inferior" ? rec + (yFuera ? fuera + dx / 2 : dx / 2) : alto - rec - (yFuera ? fuera + dx / 2 : dx / 2);
    const zy = cara === "inferior" ? rec + (yFuera ? dy / 2 : fuera + dentro / 2) : alto - rec - (yFuera ? dy / 2 : fuera + dentro / 2);
    return (
      <g key={cara}>
        <line x1={SX(rec)} x2={SX(B - rec)} y1={SY(zx)} y2={SY(zx)} className="ca-linea" data-grupo={cara} {...ru(activo, [`${cara}.x`])} />
        {posicionesBarras(B, rec, pz.y.separacion).map((x) => (
          <circle key={x} cx={SX(x)} cy={SY(zy)} r={Math.max((dy * ks) / 2, 1.6)} className="ca-barra" data-grupo={cara} {...ru(activo, [`${cara}.y`])} />
        ))}
      </g>
    );
  };
  const t = (b: Partial<BarrasZapata> | undefined) => (barrasZapata(b) ? `Ø${b.diametro}/${b.separacion}` : "—");
  return (
    <figure className="croquis" data-croquis-armado="zapatas">
      <svg ref={svg} style={letra} viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label="Planta y sección de la zapata con sus parrillas">
        <text x={wp / 2 + 5} y={11} textAnchor="middle" className="ca-titulo">
          Planta
        </text>
        <rect x={X(0)} y={Y(L)} width={B * k} height={L * k} className="cq-hormigon" {...ru(activo, ["B", "L"])} />
        {lineasPlanta("inferior")}
        {lineasPlanta("superior")}
        {p.circular ? <circle cx={X(px)} cy={Y(py)} r={(p.cx * k) / 2} className="cq-hormigon ca-pilar" /> : <rect x={X(px - p.cx / 2)} y={Y(py + p.cy / 2)} width={p.cx * k} height={p.cy * k} className="cq-hormigon ca-pilar" />}
        {/* Los linderos: el borde de la zapata enrasado con la cara del pilar */}
        {g.linderos.map((l) => {
          const s = l[0] === "+";
          const [a, b] = l[1] === "x" ? [[X(s ? B : 0), Y(0)], [X(s ? B : 0), Y(L)]] : [[X(0), Y(s ? L : 0)], [X(B), Y(s ? L : 0)]];
          return <line key={l} x1={a![0]} y1={a![1]} x2={b![0]} y2={b![1]} className="ca-lindero" />;
        })}
        <g className="cq-cota">
          <path d={`M${X(0)} ${Y(0) + 6}v8M${X(B)} ${Y(0) + 6}v8M${X(0)} ${Y(0) + 10}H${X(B)}`} />
          <text x={X(B / 2)} y={Y(0) + 23} textAnchor="middle">
            B = {cm(B)}
          </text>
          <path d={`M${X(0) - 6} ${Y(0)}h-8M${X(0) - 6} ${Y(L)}h-8M${X(0) - 10} ${Y(0)}V${Y(L)}`} />
          <text x={X(0) - 15} y={Y(L / 2)} textAnchor="middle" transform={`rotate(-90 ${X(0) - 15} ${Y(L / 2)})`}>
            L = {cm(L)}
          </text>
        </g>
        <text x={x0s + ws / 2} y={11} textAnchor="middle" className="ca-titulo">
          Sección según x
        </text>
        <rect x={SX(px - p.cx / 2)} y={SY(alto) - alto * 0.35 * ks} width={p.cx * ks} height={alto * 0.35 * ks} className="cq-hormigon ca-pilar" />
        <rect x={SX(0)} y={SY(alto)} width={B * ks} height={alto * ks} className="cq-hormigon" {...ru(activo, ["h"])} />
        {puntos("inferior")}
        {puntos("superior")}
        <g className="cq-cota">
          <path d={`M${SX(B) + 6} ${SY(0)}h8M${SX(B) + 6} ${SY(alto)}h8M${SX(B) + 10} ${SY(0)}V${SY(alto)}`} />
          <text x={SX(B) + 23} y={SY(alto / 2)} textAnchor="middle" transform={`rotate(-90 ${SX(B) + 23} ${SY(alto / 2)})`}>
            {hz > 0 ? `h = ${cm(hz)}` : "h = ?"}
          </text>
        </g>
      </svg>
      <figcaption>
        <Entrada grupo="inferior" {...en(activo, ["inferior.x", "inferior.y"])}>
          Inferior: x {t(inf?.x)}, y {t(inf?.y)}
        </Entrada>
        {sup && (
          <Entrada grupo="superior" {...en(activo, ["superior.x", "superior.y"])}>
            Superior: x {t(sup.x)}, y {t(sup.y)}
          </Entrada>
        )}
        <span className="ca-dato">Recubrimiento {rec} mm; {yFuera ? "las de y, paralelas a L, van debajo (con el lindero según y, así las calcula)." : "las de x, paralelas a B, van debajo."}</span>
        {g.linderos.length > 0 && <span className="ca-dato">En trazo grueso, {g.linderos.length === 1 ? "el lindero" : "los linderos"}: el borde enrasado con la cara del pilar.</span>}
      </figcaption>
    </figure>
  );
}

/**
 * ZC: la zapata combinada: en planta, el rectángulo L × B con sus pilares (en sus ejes: x a lo largo,
 * del primer pilar al último) y sus armaduras; y su sección a lo ancho bajo el pilar más cargado no se
 * sabe aquí: la de en medio.
 */
export function CroquisCombinada({ g, armado, recubrimiento, activo }: { g: Extract<GeometriaParte, { tipo: "zapataCombinada" }>; armado: Partial<ZapataCombinada> | undefined; recubrimiento: number; activo: string | null }) {
  const [W, H] = [520, 250];
  const [svg, letra] = useLetra(W);
  const L = (armado?.L ?? 0) * 1000;
  const B = (armado?.B ?? 0) * 1000;
  const hz = (armado?.h ?? 0) * 1000;
  if (!(L > 0 && B > 0) || !g.pilares.length) return <div className="croquis croquis-vacio">{g.pilares.length ? "Sin dimensiones: escriba L, B y el canto, o «Proponer»." : "Los pilares no están alineados: la combinada no se dibuja."}</div>;
  // El centro a lo largo: el de la comprobación o, sin él, el del borrador o a mitad de las caras extremas
  const caras = [Math.min(...g.pilares.map((p) => p.s - p.ax / 2)), Math.max(...g.pilares.map((p) => p.s + p.ax / 2))];
  const centro = (armado?.lindero === "inicio" ? caras[0]! + L / 2000 : armado?.lindero === "fin" ? caras[1]! - L / 2000 : (armado?.centro ?? g.centro ?? (caras[0]! + caras[1]!) / 2)) * 1000;
  const rec = recubrimiento;
  const inf = armado?.inferior;
  const sup = armado?.superior;
  const [wp, hp] = [W - 20, 150];
  const k = Math.min((wp - 60) / L, (hp - 40) / B);
  const [ox, oy] = [40 + (wp - 60 - L * k) / 2, 16 + (hp - 40 - B * k) / 2];
  // x desde el borde de inicio; y desde el borde de abajo (y = B/2 en el eje)
  const X = (x: number) => ox + x * k;
  const Y = (y: number) => oy + (B - y) * k;
  const x0 = centro - L / 2;
  const lineas: ReactNode[] = [];
  if (inf && barrasZapata(inf.x)) for (const y of posicionesBarras(B, rec, inf.x.separacion)) lineas.push(<line key={`ix${y}`} x1={X(rec)} x2={X(L - rec)} y1={Y(y)} y2={Y(y)} className="ca-linea" data-grupo="inferior" {...ru(activo, ["inferior.x"])} style={{ strokeWidth: 1 }} />);
  if (inf && barrasZapata(inf.y)) for (const x of posicionesBarras(L, rec, inf.y.separacion)) lineas.push(<line key={`iy${x}`} x1={X(x)} x2={X(x)} y1={Y(rec)} y2={Y(B - rec)} className="ca-linea" data-grupo="inferior" {...ru(activo, ["inferior.y"])} style={{ strokeWidth: 1 }} />);
  if (barrasZapata(sup)) for (const y of posicionesBarras(B, rec, sup.separacion)) lineas.push(<line key={`s${y}`} x1={X(rec)} x2={X(L - rec)} y1={Y(y)} y2={Y(y)} className="ca-linea" data-grupo="superior" {...ru(activo, ["superior"])} style={{ strokeWidth: 1, strokeDasharray: "4 3" }} />);
  // La sección a lo ancho: B y el canto, con las barras de x cortadas
  const [sx0, sw, sh] = [40, W - 80, H - hp - 18];
  const alto = hz > 0 ? hz : B / 4;
  const ks = Math.min((sw - 40) / B, (sh - 26) / (alto * 1.35));
  const [sx, sy] = [sx0 + (sw - B * ks) / 2, hp + 12 + alto * 0.35 * ks];
  const SX = (y: number) => sx + y * ks;
  const SY = (z: number) => sy + (alto - z) * ks;
  const t = (b: Partial<BarrasZapata> | undefined) => (barrasZapata(b) ? `Ø${b.diametro}/${b.separacion}` : "—");
  return (
    <figure className="croquis" data-croquis-armado="combinada">
      <svg ref={svg} style={letra} viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label="Planta y sección de la zapata combinada con sus armaduras">
        <text x={W / 2} y={11} textAnchor="middle" className="ca-titulo">
          Planta (x a lo largo, del primer pilar al último)
        </text>
        <rect x={X(0)} y={Y(B)} width={L * k} height={B * k} className="cq-hormigon" {...ru(activo, ["L", "B", "centro"])} />
        {lineas}
        {g.pilares.map((p) => (
          <g key={p.pilar}>
            <rect x={X(p.s * 1000 - x0 - (p.ax * 1000) / 2)} y={Y(B / 2 + p.t * 1000 + (p.ay * 1000) / 2)} width={p.ax * 1000 * k} height={p.ay * 1000 * k} className="cq-hormigon ca-pilar" />
            <text x={X(p.s * 1000 - x0)} y={Y(B / 2 + p.t * 1000) - (p.ay * 1000 * k) / 2 - 3} textAnchor="middle" className="ca-dato">
              {p.pilar}
            </text>
          </g>
        ))}
        {armado?.lindero && <line x1={X(armado.lindero === "inicio" ? 0 : L)} x2={X(armado.lindero === "inicio" ? 0 : L)} y1={Y(0)} y2={Y(B)} className="ca-lindero" />}
        <g className="cq-cota">
          <path d={`M${X(0)} ${Y(0) + 6}v8M${X(L)} ${Y(0) + 6}v8M${X(0)} ${Y(0) + 10}H${X(L)}`} />
          <text x={X(L / 2)} y={Y(0) + 22} textAnchor="middle">
            L = {cm(L)}
          </text>
          <path d={`M${X(0) - 6} ${Y(0)}h-8M${X(0) - 6} ${Y(B)}h-8M${X(0) - 10} ${Y(0)}V${Y(B)}`} />
          <text x={X(0) - 15} y={Y(B / 2)} textAnchor="middle" transform={`rotate(-90 ${X(0) - 15} ${Y(B / 2)})`}>
            B = {cm(B)}
          </text>
        </g>
        <rect x={SX(0)} y={SY(alto)} width={B * ks} height={alto * ks} className="cq-hormigon" {...ru(activo, ["h"])} />
        {inf && barrasZapata(inf.x) && posicionesBarras(B, rec, inf.x.separacion).map((y) => <circle key={`cx${y}`} cx={SX(y)} cy={SY(rec + inf.x.diametro / 2)} r={Math.max((inf.x.diametro * ks) / 2, 1.4)} className="ca-barra" data-grupo="inferior" {...ru(activo, ["inferior.x"])} />)}
        {inf && barrasZapata(inf.y) && <line x1={SX(rec)} x2={SX(B - rec)} y1={SY(rec + (inf.x?.diametro ?? 0) + inf.y.diametro / 2)} y2={SY(rec + (inf.x?.diametro ?? 0) + inf.y.diametro / 2)} className="ca-linea" data-grupo="inferior" {...ru(activo, ["inferior.y"])} />}
        {barrasZapata(sup) && posicionesBarras(B, rec, sup.separacion).map((y) => <circle key={`cs${y}`} cx={SX(y)} cy={SY(alto - rec - sup.diametro / 2)} r={Math.max((sup.diametro * ks) / 2, 1.4)} className="ca-barra" data-grupo="superior" {...ru(activo, ["superior"])} />)}
        <g className="cq-cota">
          <path d={`M${SX(B) + 6} ${SY(0)}h8M${SX(B) + 6} ${SY(alto)}h8M${SX(B) + 10} ${SY(0)}V${SY(alto)}`} />
          <text x={SX(B) + 23} y={SY(alto / 2)} textAnchor="middle" transform={`rotate(-90 ${SX(B) + 23} ${SY(alto / 2)})`}>
            {hz > 0 ? `h = ${cm(hz)}` : "h = ?"}
          </text>
        </g>
      </svg>
      <figcaption>
        <Entrada grupo="inferior" {...en(activo, ["inferior.x", "inferior.y"])}>
          Inferior: a lo largo {t(inf?.x)}, a lo ancho {t(inf?.y)}
        </Entrada>
        {sup && (
          <Entrada grupo="superior" {...en(activo, ["superior"])}>
            Superior a lo largo: {t(sup)}
          </Entrada>
        )}
        <span className="ca-dato">Recubrimiento {rec} mm; las de a lo largo van debajo.{armado?.lindero ? " En trazo grueso, el lindero." : ""}</span>
      </figcaption>
    </figure>
  );
}

/** MU5: una barra de muro o de zapata corrida escrita entera (Ø y separación). */
const conBarras = (b: Partial<BarrasZapata> | undefined): b is BarrasZapata => barrasZapata(b);
const textoParrilla = (b: Partial<BarrasZapata> | undefined) => (conBarras(b) ? `Ø${b.diametro}/${b.separacion}` : "—");

/**
 * MU5: un muro, a escala: su alzado desarrollado (de su base a su cabeza, con sus tramos, las plantas que
 * atraviesa, sus huecos y sus refuerzos) con las barras de una cara (la del grupo con el foco; si no, la
 * izquierda), y la sección horizontal de un metro con las dos parrillas (la horizontal por fuera, MU3-a)
 * y sus horquillas. Con cercos de borde (o si es pantalla y le faltan), sus bandas en el alzado y la
 * sección del extremo del muro. Las bandas y cada cerco son los del despiece (`cercosDeBorde`).
 */
export function CroquisMuro({ g, armado, recubrimiento, activo, pantalla = false, parte = "todo" }: { /** En Propiedades, el alzado a todo el ancho; en el banco con su despiece (que ya lleva el alzado), sólo las secciones. */ parte?: "todo" | "alzado" | "seccion"; /** Se comprueba como pantalla frente al sismo: pide cercos de borde. */ pantalla?: boolean; g: Extract<GeometriaParte, { tipo: "muros" }>; armado: Partial<ArmadoMuro> | undefined; recubrimiento: number; activo: string | null }) {
  const cb = conBarras(armado?.cercosBorde) ? armado.cercosBorde : null;
  const hq = armado?.horquillas && armado.horquillas.diametro > 0 && armado.horquillas.porM2 > 0 ? armado.horquillas : null;
  const { bordes, sinCubrir } = cb || pantalla ? cercosDeBorde({ largo: g.largo, alto: g.alto, huecos: g.huecos, quiebros: g.despiece?.geometria.quiebros ?? g.tramos.slice(1).map(([s]) => ({ s })) }, cb?.separacion ?? 0) : { bordes: [], sinCubrir: [] };
  // El borde que se detalla: el más ancho
  const borde = bordes.reduce<(typeof bordes)[number] | null>((m, x) => (!m || x.hasta - x.desde > m.hasta - m.desde + 1e-9 ? x : m), null);
  const [soloAlzado, soloSeccion] = [parte === "alzado", parte === "seccion"];
  const nombres = g.despiece?.geometria.caras ?? CARAS_POR_DEFECTO;
  const W = soloAlzado || soloSeccion ? 330 : 560;
  // Un muro largo y bajo sólo pide el alto que ocupa a escala, no un cuadro con el dibujo en medio
  const H = soloAlzado ? Math.round(Math.max(96, Math.min(200, 270 * (g.alto / Math.max(g.largo, 1e-9)) + 76))) : borde ? 304 : soloSeccion ? 150 : Math.round(Math.max(150, Math.min(250, 320 * (g.alto / Math.max(g.largo, 1e-9)) + 80)));
  const [svg, letra] = useLetra(W);
  const cara: "izquierda" | "derecha" = activo?.endsWith(".derecha") ? "derecha" : "izquierda";
  const [L, A] = [g.largo * 1000, g.alto * 1000];
  if (!(L > 0 && A > 0)) return <div className="croquis croquis-vacio">El muro no tiene largo o alto: no se dibuja.</div>;
  // El alzado, a la izquierda
  const [wa, ha] = soloAlzado ? [320, H - 8] : soloSeccion ? [-10, H - 36] : [370, H - 36];
  // Lo que piden la cota del alto, a un lado, y los nombres de las plantas, al otro
  const margen = soloAlzado ? 36 : 30;
  const k = Math.min((wa - 20 - margen - (margen - 30)) / L, (ha - 40) / A);
  const [ox, oy] = [margen + (wa - 20 - margen - (margen - 30) - L * k) / 2, 18 + (ha - 40 - A * k) / 2];
  const X = (s: number) => ox + s * k;
  const Y = (z: number) => oy + (A - z) * k;
  const rec = recubrimiento;
  const v = armado?.vertical?.[cara];
  const h = armado?.horizontal?.[cara];
  const lineas: ReactNode[] = [];
  if (conBarras(v)) for (const s of posicionesBarras(L, rec, v.separacion)) lineas.push(<line key={`v${s}`} x1={X(s)} x2={X(s)} y1={Y(rec)} y2={Y(A - rec)} className="ca-linea" data-grupo="inferior" {...ru(activo, [`vertical.${cara}`])} style={{ strokeWidth: 0.8 }} />);
  if (conBarras(h)) for (const z of posicionesBarras(A, rec, h.separacion)) lineas.push(<line key={`h${z}`} x1={X(rec)} x2={X(L - rec)} y1={Y(z)} y2={Y(z)} className="ca-linea" data-grupo="superior" {...ru(activo, [`horizontal.${cara}`])} style={{ strokeWidth: 0.8 }} />);
  // La sección de un metro, a la derecha: las dos caras con su parrilla
  const t = g.espesor * 1000;
  const y0s = borde ? 158 : 0;
  const [x0s, ws, hs] = [wa + 20, W - wa - 30, borde ? 132 : H - 50];
  const M = 1000;
  const ks = Math.min((ws - 30) / M, (hs - 60) / t);
  const [sx, sy] = [x0s + (ws - 10 - M * ks) / 2, y0s + 40 + (hs - 60 - t * ks) / 2];
  const SX = (x: number) => sx + x * ks;
  const SY = (y: number) => sy + y * ks;
  const seccion = (["izquierda", "derecha"] as const).map((c) => {
    const [bh, bv] = [armado?.horizontal?.[c], armado?.vertical?.[c]];
    const dh = conBarras(bh) ? bh.diametro : 0;
    const y = (d: number) => (c === "izquierda" ? d : t - d);
    return (
      <g key={c}>
        {conBarras(bh) && <line x1={SX(rec)} x2={SX(M - rec)} y1={SY(y(rec + dh / 2))} y2={SY(y(rec + dh / 2))} className="ca-linea" data-grupo="superior" {...ru(activo, [`horizontal.${c}`])} />}
        {conBarras(bv) && posicionesBarras(M, rec, bv.separacion).map((x) => <circle key={x} cx={SX(x)} cy={SY(y(rec + dh + bv.diametro / 2))} r={Math.max((bv.diametro * ks) / 2, 1.6)} className="ca-barra" data-grupo="inferior" {...ru(activo, [`vertical.${c}`])} />)}
      </g>
    );
  });
  // Las horquillas, a √(1/n) en cada dirección (indicativas: el dato es cuántas por m²)
  const pasoHq = hq ? 1000 / Math.sqrt(hq.porM2) : 0;
  const activaHq = es(activo, ["horquillas"]);
  const horquillas: number[] = [];
  if (hq) for (let x = pasoHq / 2; x < M; x += pasoHq) horquillas.push(x);
  // La sección del borde: el cerco cerrado de su ancho, las verticales que abraza y un trozo de muro detrás
  const bb = borde ? (borde.hasta - borde.desde) * 1000 : 0;
  // Un borde muy ancho va cortado por el medio (sus dos puntas, a escala), con la marca del corte
  const PUNTA = 700;
  const cortado = bb > 2 * PUNTA + 100;
  const quita = cortado ? bb - 2 * PUNTA - 80 : 0;
  const enBorde = (x: number) => (cortado && x > PUNTA ? x - quita : x);
  const Mb = bb - quita + Math.min(300, bb * 0.35);
  const kb = Math.min((ws - 34) / Mb, 62 / t);
  const [bx, by] = [x0s + (ws - 10 - Mb * kb) / 2, 42 + (62 - t * kb) / 2];
  const activoBorde = es(activo, ["cercosBorde"]);
  const seccionBorde = (["izquierda", "derecha"] as const).map((c) => {
    const [bh, bv] = [armado?.horizontal?.[c], armado?.vertical?.[c]];
    const dh = conBarras(bh) ? bh.diametro : 0;
    const y = (d: number) => by + (c === "izquierda" ? d : t - d) * kb;
    const xs: number[] = [];
    if (conBarras(bv)) for (let x = rec + dh + bv.diametro / 2; x < Mb + quita - 1; x += bv.separacion) if (!cortado || x < PUNTA || x > bb - PUNTA) xs.push(enBorde(x));
    return (
      <g key={c}>
        {conBarras(bh) && <line x1={bx + rec * kb} x2={bx + Mb * kb} y1={y(rec + dh / 2)} y2={y(rec + dh / 2)} className="ca-linea" data-grupo="superior" style={{ strokeWidth: 1 }} />}
        {conBarras(bv) && xs.map((x) => <circle key={x} cx={bx + x * kb} cy={y(rec + dh + bv.diametro / 2)} r={Math.max((bv.diametro * kb) / 2, 1.5)} className="ca-barra" data-grupo="inferior" />)}
      </g>
    );
  });
  const m2 = (x: number) => fmt(x, 2);
  const refuerzos = armado?.refuerzos ?? [];
  return (
    <figure className="croquis" data-croquis-armado="muros">
      <svg ref={svg} style={letra} viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label="Alzado desarrollado del muro y sección con sus parrillas">
        {!soloSeccion && (<g>
        <text x={wa / 2 + 5} y={11} textAnchor="middle" className="ca-titulo">
          {soloAlzado ? "Alzado" : "Alzado desarrollado"} · cara {nombres[cara]}
        </text>
        <rect x={X(0)} y={Y(A)} width={L * k} height={A * k} className="cq-hormigon" />
        {lineas}
        {bordes.map((x, i) => {
          const [xa, xb, yt] = [X(x.desde * 1000), X(x.hasta * 1000), Y(x.alto * 1000)];
          // Cada cerco, si caben sin hacer una mancha; si no, la banda sola
          const cabe = x.filas.length > 1 && (x.alto * 1000 * k) / (x.filas.length - 1) >= 2.5;
          return (
            <g key={`b${i}`} data-borde={cb ? "con-cercos" : "faltan"} data-activo={activoBorde} data-ruta="cercosBorde">
              <rect x={xa} y={yt} width={xb - xa} height={Y(0) - yt} className="ca-borde" data-falta={cb ? undefined : ""} data-activo={activoBorde} data-ruta="cercosBorde" />
              {cabe && x.filas.map((z) => <line key={z} x1={xa + 1} x2={xb - 1} y1={Y(z * 1000)} y2={Y(z * 1000)} className="ca-borde-cerco" />)}
            </g>
          );
        })}
        {hq && pasoHq * k >= 6 && (
          <g data-horquillas>
            {posicionesHorquillas(g, pasoHq / 1000).map(([s, z]) => (
              <circle key={`${s},${z}`} cx={X(s * 1000)} cy={Y(z * 1000)} r={activaHq ? 2.6 : 1.7} className="ca-horquilla" data-activo={activaHq} data-ruta="horquillas" />
            ))}
          </g>
        )}
        {g.huecos.map((x) => (
          <rect key={x.id} x={X(x.desde * 1000)} y={Y(x.z1 * 1000)} width={(x.hasta - x.desde) * 1000 * k} height={(x.z1 - x.z0) * 1000 * k} style={{ fill: "var(--color-bg-surface)", stroke: "var(--color-text-secondary)", strokeWidth: 1 }} />
        ))}
        {g.tramos.slice(1).map(([s0], i) => (
          <line key={`t${i}`} x1={X(s0 * 1000)} x2={X(s0 * 1000)} y1={Y(0)} y2={Y(A)} className="cq-cota" style={{ strokeDasharray: "4 3" }} />
        ))}
        {g.plantas.map((p) => (
          <g key={p.id} className="cq-cota">
            <line x1={X(0) - 4} x2={X(L) + 4} y1={Y(p.z * 1000)} y2={Y(p.z * 1000)} style={{ strokeDasharray: "2 3" }} />
            <text x={X(L) + 6} y={Y(p.z * 1000) + 3}>
              {p.id}
            </text>
          </g>
        ))}
        {refuerzos.map((r, i) => {
          const [s0, s1] = r.s;
          const [z0, z1] = [r.z[0] - g.zBase, r.z[1] - g.zBase];
          if (r.cara !== cara) return null;
          return <rect key={i} x={X(s0 * 1000)} y={Y(z1 * 1000)} width={(s1 - s0) * 1000 * k} height={(z1 - z0) * 1000 * k} className="ca-linea" data-grupo={r.direccion === "vertical" ? "inferior" : "superior"} {...ru(activo, [`refuerzos.${i}.barras`])} style={{ fill: "none", strokeWidth: 1.4, strokeDasharray: "5 3" }} />;
        })}
        <g className="cq-cota">
          <path d={`M${X(0)} ${Y(0) + 6}v8M${X(L)} ${Y(0) + 6}v8M${X(0)} ${Y(0) + 10}H${X(L)}`} />
          <text x={X(L / 2)} y={Y(0) + 23} textAnchor="middle">
            {fmt(g.largo, 2)} m
          </text>
          <path d={`M${X(0) - 6} ${Y(0)}h-8M${X(0) - 6} ${Y(A)}h-8M${X(0) - 10} ${Y(0)}V${Y(A)}`} />
          <text x={X(0) - 15} y={Y(A / 2)} textAnchor="middle" transform={`rotate(-90 ${X(0) - 15} ${Y(A / 2)})`}>
            {fmt(g.alto, 2)} m
          </text>
        </g>
        </g>)}
        {borde && !soloAlzado && (
          <g data-seccion-borde>
            <text x={x0s + ws / 2} y={11} textAnchor="middle" className="ca-titulo">
              Borde de la pantalla
            </text>
            <text x={x0s + (ws - 10) / 2} y={by - 7} textAnchor="middle" className={cb ? "ca-rotulo" : "ca-falta"} data-grupo="borde" data-activo={activoBorde} data-ruta="cercosBorde">
              {cb ? `cØ${cb.diametro}/${cb.separacion}` : "faltan los cercos"}
            </text>
            <path d={`M${bx + Mb * kb} ${by}H${bx}v${t * kb}H${bx + Mb * kb}`} className="cq-hormigon" />
            {cb && <rect x={bx + rec * kb} y={by + rec * kb} width={Math.max((bb - quita - 2 * rec) * kb, 1)} height={Math.max((t - 2 * rec) * kb, 1)} rx={2} className="ca-cerco ca-cerco-borde" style={{ strokeWidth: Math.max(cb.diametro * kb, 1.4) }} data-activo={activoBorde} data-ruta="cercosBorde" />}
            {seccionBorde}
            {cortado && (
              <g data-corte>
                <rect x={bx + PUNTA * kb} y={by - 3} width={80 * kb} height={t * kb + 6} className="ca-hueco-corte" />
                {[PUNTA, PUNTA + 80].map((x) => (
                  <path key={x} d={`M${bx + x * kb} ${by - 4}v${(t * kb) / 2 + 1}l2.5 2l-5 2l2.5 2V${by + t * kb + 4}`} className="ca-corte" />
                ))}
              </g>
            )}
            <g className="cq-cota">
              <path d={`M${bx} ${by + t * kb + 5}v8M${bx + (bb - quita) * kb} ${by + t * kb + 5}v8M${bx} ${by + t * kb + 9}H${bx + (bb - quita) * kb}`} />
              <text x={bx + ((bb - quita) * kb) / 2} y={by + t * kb + 23} textAnchor="middle">
                {m2(bb / 1000)} m
              </text>
            </g>
          </g>
        )}
        {!soloAlzado && (<g>
        <text x={x0s + ws / 2} y={y0s + 11} textAnchor="middle" className="ca-titulo">
          Sección de 1 m
        </text>
        <text x={sx} y={SY(0) - 6} className="ca-dato">
          {nombres.izquierda}
        </text>
        <rect x={SX(0)} y={SY(0)} width={M * ks} height={t * ks} className="cq-hormigon" />
        {seccion}
        {hq && horquillas.map((x) => <path key={`hq${x}`} d={`M${SX(x) + 4} ${SY(rec) + 3}L${SX(x)} ${SY(rec)}V${SY(t - rec)}l4 -3`} className="ca-horquilla-seccion" style={{ strokeWidth: activaHq ? 2.6 : 1.4 }} data-activo={activaHq} data-ruta="horquillas" />)}
        <text x={sx} y={SY(t) + 14} className="ca-dato">
          {nombres.derecha}
        </text>
        <g className="cq-cota">
          <path d={`M${SX(M) + 6} ${SY(0)}h8M${SX(M) + 6} ${SY(t)}h8M${SX(M) + 10} ${SY(0)}V${SY(t)}`} />
          <text x={SX(M) + 23} y={SY(t / 2)} textAnchor="middle" transform={`rotate(-90 ${SX(M) + 23} ${SY(t / 2)})`}>
            e = {cm(t)}
          </text>
        </g>
        </g>)}
      </svg>
      <figcaption>
        <Entrada grupo="inferior" {...en(activo, ["vertical.izquierda", "vertical.derecha"])}>
          Vertical: {nombres.izquierda} {textoParrilla(armado?.vertical?.izquierda)}, {nombres.derecha} {textoParrilla(armado?.vertical?.derecha)}
        </Entrada>
        <Entrada grupo="superior" {...en(activo, ["horizontal.izquierda", "horizontal.derecha"])}>
          Horizontal: {nombres.izquierda} {textoParrilla(armado?.horizontal?.izquierda)}, {nombres.derecha} {textoParrilla(armado?.horizontal?.derecha)}
        </Entrada>
        {cb && borde && (
          <Entrada grupo="borde" activo={activoBorde} ruta="cercosBorde">
            Cercos de borde cØ{cb.diametro}/{cb.separacion}
          </Entrada>
        )}
        {hq && (
          <Entrada grupo="horquillas" activo={activaHq} ruta="horquillas">
            Horquillas {textoHorquillas(hq)}
          </Entrada>
        )}
        {borde && (
          <span className={cb ? "ca-dato" : "ca-aviso"}>
            {cb ? "Cercos de borde: " : "Faltan los cercos de borde de la pantalla: "}
            {[...new Set(bordes.map((x) => `${m2(x.hasta - x.desde)} m de ancho hasta ${m2(x.alto)} m de altura`))].join("; ")}, en los extremos de cada tramo.
            {sinCubrir.length > 0 && ` Junto a ${sinCubrir.length > 1 ? "los huecos" : "el hueco"} ${sinCubrir.map((i) => g.huecos[i]!.id).join(", ")}, compruébelos aparte.`}
          </span>
        )}
        {refuerzos.length > 0 && !soloSeccion && <span className="ca-dato">{refuerzos.length === 1 ? "Un refuerzo" : `${refuerzos.length} refuerzos`} (los de la cara {nombres[cara]}, en discontinua).</span>}
        <span className="ca-dato">Recubrimiento {rec} mm; la horizontal, por fuera.</span>
      </figcaption>
    </figure>
  );
}

/**
 * MU5: la zapata corrida de un muro, a escala: la planta de sus tramos (o la zapata común) y la sección
 * del primer tramo con el arranque del muro, el lindero y la parrilla inferior. Sigue a lo que se escribe.
 */
export function CroquisCorrida({ g, armado, recubrimiento, activo }: { g: Extract<GeometriaParte, { tipo: "zapataCorrida" }>; armado: Partial<ZapataCorrida> | undefined; recubrimiento: number; activo: string | null }) {
  const [W, H] = [560, 250];
  const [svg, letra] = useLetra(W);
  const t = g.espesor * 1000;
  const lin = armado?.lindero;
  const vuelo = (lado: "izquierda" | "derecha") => (lin === lado ? 0 : ((lado === "izquierda" ? (armado?.tramos?.["1"]?.vueloIzquierda ?? armado?.vueloIzquierda) : (armado?.tramos?.["1"]?.vueloDerecha ?? armado?.vueloDerecha)) ?? NaN) * 1000);
  const [vi, vd] = armado?.comun ? [(armado.comun.vuelo ?? NaN) * 1000, (armado.comun.vuelo ?? NaN) * 1000] : [vuelo("izquierda"), vuelo("derecha")];
  const hz = (armado?.h ?? NaN) * 1000;
  // La planta, a la izquierda: la de lo ya comprobado, de una pieza y unida en los quiebros del muro
  const anillos = g.planta.anillos;
  const todos = anillos.flat();
  const [wp, hp] = [250, 214];
  const sinPlanta = !todos.length;
  const [x0, x1, y0, y1] = sinPlanta ? [0, 1, 0, 1] : [Math.min(...todos.map((q) => q[0])), Math.max(...todos.map((q) => q[0])), Math.min(...todos.map((q) => q[1])), Math.max(...todos.map((q) => q[1]))];
  const kp = Math.min((wp - 30) / Math.max(x1 - x0, 1e-6), (hp - 30) / Math.max(y1 - y0, 1e-6));
  const PX = (x: number) => 15 + (wp - 30 - (x1 - x0) * kp) / 2 + (x - x0) * kp;
  const PY = (y: number) => 18 + (hp - 30 - (y1 - y0) * kp) / 2 + (y1 - y) * kp;
  // La sección, a la derecha: B = vi + t + vd, el canto y el arranque del muro
  const B = vi + t + vd;
  const bien = Number.isFinite(B) && Number.isFinite(hz) && hz > 0;
  const [x0s, ws, hs] = [wp + 20, W - wp - 30, 210];
  const ks = bien ? Math.min((ws - 50) / B, (hs - 70) / (hz * 1.6)) : 0;
  const [sx, sy] = [x0s + (ws - 20 - B * ks) / 2, 30 + hz * 0.6 * ks];
  const SX = (x: number) => sx + x * ks;
  const SY = (z: number) => sy + (hz - z) * ks;
  const rec = recubrimiento;
  const tr = armado?.inferior?.transversal;
  const lo = armado?.inferior?.longitudinal;
  const sup = armado?.superior;
  return (
    <figure className="croquis" data-croquis-armado="zapataCorrida">
      <svg ref={svg} style={letra} viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label="Planta y sección de la zapata corrida con su parrilla">
        <text x={wp / 2 + 5} y={11} textAnchor="middle" className="ca-titulo">
          {g.comun ? "Planta · zapata común" : "Planta"}
        </text>
        {!sinPlanta && <path d={anillos.map((a) => `M${a.map((q) => `${PX(q[0])},${PY(q[1])}`).join("L")}Z`).join(" ")} fillRule="evenodd" className="cq-hormigon" />}
        {/* El tramo con el foco, resaltado encima (sin sus juntas, que no se ven) */}
        {!g.comun &&
          g.planta.trozos.map((a, i) =>
            es(activo, [`tramos.${i + 1}`]) ? <polygon key={i} points={a.map((q) => `${PX(q[0])},${PY(q[1])}`).join(" ")} className="cq-hormigon" data-activo fill="none" /> : null,
          )}
        {sinPlanta && (
          <text x={wp / 2} y={hp / 2} textAnchor="middle" className="ca-dato">
            Sin comprobar aún
          </text>
        )}
        <text x={x0s + ws / 2} y={11} textAnchor="middle" className="ca-titulo">
          {g.comun ? "Sección" : "Sección del tramo 1"}
        </text>
        {bien ? (
          <>
            <rect x={SX(vi)} y={SY(hz) - hz * 0.5 * ks} width={t * ks} height={hz * 0.5 * ks} className="cq-hormigon ca-pilar" />
            <rect x={SX(0)} y={SY(hz)} width={B * ks} height={hz * ks} className="cq-hormigon" {...ru(activo, ["h"])} />
            {conBarras(tr) && <line x1={SX(rec)} x2={SX(B - rec)} y1={SY(rec + tr.diametro / 2)} y2={SY(rec + tr.diametro / 2)} className="ca-linea" data-grupo="inferior" {...ru(activo, ["inferior.transversal"])} />}
            {conBarras(lo) && posicionesBarras(B, rec, lo.separacion).map((x) => <circle key={x} cx={SX(x)} cy={SY(rec + (conBarras(tr) ? tr.diametro : 0) + lo.diametro / 2)} r={Math.max((lo.diametro * ks) / 2, 1.6)} className="ca-barra" data-grupo="inferior" {...ru(activo, ["inferior.longitudinal"])} />)}
            {conBarras(sup) && posicionesBarras(B, rec, sup.separacion).map((x) => <circle key={`s${x}`} cx={SX(x)} cy={SY(hz - rec - sup.diametro / 2)} r={Math.max((sup.diametro * ks) / 2, 1.6)} className="ca-barra" data-grupo="superior" {...ru(activo, ["superior"])} />)}
            {lin && <line x1={SX(lin === "izquierda" ? 0 : B)} x2={SX(lin === "izquierda" ? 0 : B)} y1={SY(0)} y2={SY(hz) - hz * 0.5 * ks} className="ca-lindero" />}
            <g className="cq-cota">
              <path d={`M${SX(0)} ${SY(0) + 6}v8M${SX(B)} ${SY(0) + 6}v8M${SX(0)} ${SY(0) + 10}H${SX(B)}`} />
              <text x={SX(B / 2)} y={SY(0) + 23} textAnchor="middle">
                B = {cm(B)}
              </text>
              <path d={`M${SX(B) + 6} ${SY(0)}h8M${SX(B) + 6} ${SY(hz)}h8M${SX(B) + 10} ${SY(0)}V${SY(hz)}`} />
              <text x={SX(B) + 23} y={SY(hz / 2)} textAnchor="middle" transform={`rotate(-90 ${SX(B) + 23} ${SY(hz / 2)})`}>
                h = {cm(hz)}
              </text>
            </g>
          </>
        ) : (
          <text x={x0s + ws / 2} y={hs / 2} textAnchor="middle" className="ca-dato">
            Sin vuelos o sin canto: escríbalos, o «Proponer».
          </text>
        )}
      </svg>
      <figcaption>
        <Entrada grupo="inferior" {...en(activo, ["inferior.transversal", "inferior.longitudinal"])}>
          Inferior: a través {textoParrilla(tr)}, a lo largo {textoParrilla(lo)}
        </Entrada>
        {sup && (
          <Entrada grupo="superior" {...en(activo, ["superior"])}>
            Superior{g.comun ? "" : ", a lo largo"}: {textoParrilla(sup)}
          </Entrada>
        )}
        <span className="ca-dato">
          Recubrimiento {rec} mm; la de a través va debajo.{lin ? ` Lindero a la ${lin}, en trazo grueso.` : ""}
        </span>
      </figcaption>
    </figure>
  );
}
