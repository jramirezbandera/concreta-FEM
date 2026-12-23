/**
 * Resultados · Muros (fase MU2, `docs/fem3d/muros.md` §4.2 y §9.3). Lo que se colorea: una magnitud de
 * las franjas de 1 m (la armadura vertical u horizontal de cada cara, la compresión o el cortante) o
 * un esfuerzo de los muros (M11…F12, los mapas de Losas). En planta, los muros que llegan a la planta;
 * en el alzado, por un eje (los muros de ese plano en su sitio) o el muro elegido desarrollado, con sus
 * esquinas y los ejes que lo cruzan, y un clic en una franja da sus estaciones; en el 3D, todos los
 * muros o los de una planta. En el panel inferior, sus franjas, machones, dinteles y la base por
 * ventanas de 1 m. Todo de las consultas de `fem consultar muro` y `fem render --vista muro-…`.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { Vec2 } from "../../../src/agente/render/escena.ts";
import { direccionMagnitud, MAGNITUDES_MURO, NOMBRES_MAGNITUD_MURO, UNIDAD_MAGNITUD_MURO, type MagnitudMuro } from "../../../src/agente/render/muro.ts";
import type { DemandaMuro, EsfuerzosCorteMuro, FranjaMuroConsulta, ValorComb } from "../../../src/agente/muros.ts";
import type { Eleccion } from "../../../src/visor/escena.ts";
import type { DatosMuro, FranjaDesarrollada } from "../../../src/visor/muros.ts";
import type { EleccionCombinaciones } from "../../../src/visor/sesion.ts";
import { DECIMALES_CAMPO, UNIDADES_CAMPO, type Envolvente } from "../../../src/agente/render/resultados.ts";
import type { MagnitudVistaMuro } from "../../../src/visor/muros.ts";
import { CAMPOS_MURO, CORTO_CAMPO_MURO, esCampoMuro, QUE_CAMPO_MURO } from "../../../src/visor/murosCampos.ts";
import type { MurosFranjas3D } from "../../../src/visor/murosFranjas.ts";
import { Campo, Chip, Desplegable, Disposicion, Segmentado, Separador } from "../armazon/Disposicion.tsx";
import { Situacion } from "../armazon/Situacion.tsx";
import { usePaneles } from "../armazon/paneles.ts";
import { IcMuro } from "../armazon/iconos.tsx";
import { Aviso, AvisoDesactualizado, Cabecera, ComboCombinaciones, filaElegible, Seccion, TablaCombinaciones, TITULO_COMBINACIONES } from "../componentes/comunes.tsx";
import { TablaEnColumnas } from "../componentes/TablaEnColumnas.tsx";
import { Barras, Cifras, ComoSeLee, DibujoFranjaMuro } from "./DibujosResultado.tsx";
import { Plegado } from "../componentes/Plegado.tsx";
import { Vacio } from "../componentes/Vacio.tsx";
import { BarraModos } from "../espacios/BarraModos.tsx";
import { useVisor } from "../contexto.ts";
import { fmt, plural } from "../fmt.ts";
import { sinObsoleto, usePedido } from "../sesion/usePedido.ts";
import { BarraVistas } from "../vistas/BarraVistas.tsx";
import { useVistas, vistasDe, type EstadoVista } from "../vistas/estado.ts";
import { useSonda } from "../vistas/sonda.ts";
import { Fuente2D, Fuente3DModelo, FuenteEscena, planoAlzado, ZonaVistas, type SondaObjetivo } from "../vistas/Zona.tsx";
import { ENVOLVENTES, TresDLosas, textoValor } from "./Losas.tsx";

const MAGNITUDES: { id: MagnitudVistaMuro; nombre: string; title: string; grupo: string }[] = [
  ...MAGNITUDES_MURO.map((id) => ({ id, nombre: NOMBRES_MAGNITUD_MURO[id], title: `${NOMBRES_MAGNITUD_MURO[id]} (${UNIDAD_MAGNITUD_MURO[id]}): el mayor de cada franja de 1 m en las combinaciones`, grupo: "Armado, por franjas de 1 m" })),
  ...CAMPOS_MURO.map((id) => ({ id, nombre: `${CORTO_CAMPO_MURO[id]} · ${QUE_CAMPO_MURO[id]}`, title: `${CORTO_CAMPO_MURO[id]} (${UNIDADES_CAMPO[id]}): ${QUE_CAMPO_MURO[id]}, el mapa de los muros en sus ejes (1 a lo largo, 2 hacia arriba, 3 a su derecha)`, grupo: "Esfuerzos" })),
];

/** El nombre y la unidad de lo que se colorea. */
const nombreMagnitud = (m: MagnitudVistaMuro) => (esCampoMuro(m) ? `${CORTO_CAMPO_MURO[m]} · ${QUE_CAMPO_MURO[m]}` : NOMBRES_MAGNITUD_MURO[m]);
const unidadMagnitud = (m: MagnitudVistaMuro) => (esCampoMuro(m) ? UNIDADES_CAMPO[m] : UNIDAD_MAGNITUD_MURO[m]);

type ModoAlzadoMuros = "ejes" | "desarrollado";
const MODOS_ALZADO: { id: ModoAlzadoMuros; nombre: string; title: string }[] = [
  { id: "ejes", nombre: "Por ejes", title: "Los muros del plano del eje, cada uno en su sitio (el eje se elige en la cabecera de la vista)" },
  { id: "desarrollado", nombre: "Desarrollado", title: "El muro elegido con sus tramos uno detrás de otro: cada esquina, una línea continua; los ejes que lo cruzan, con su burbuja" },
];

const NOTA_CARAS = "La cara izquierda es la de la izquierda yendo del primer punto del muro al último; mx > 0 tracciona la cara izquierda. Wood–Armer por cara, en cada estación.";

/** La franja bajo un punto del muro desarrollado (s, z), de la dirección de la magnitud. */
function franjaEn(fs: readonly FranjaDesarrollada[], p: Vec2, direccion: "vertical" | "horizontal"): FranjaDesarrollada | null {
  return fs.find((f) => f.direccion === direccion && p[0] >= f.caja[0] && p[0] <= f.caja[2] && p[1] >= f.caja[1] && p[1] <= f.caja[3]) ?? null;
}

/** La franja elegida, resaltada en el desarrollado: su rectángulo. */
function resaltadoFranja(f: FranjaDesarrollada): Eleccion {
  const [s0, z0, s1, z1] = f.caja;
  const [w, h] = [s1 - s0, z1 - z0];
  return {
    objeto: f.id,
    objetos: [f.id],
    origen: [s0, z0],
    abanicos: new Float32Array([0, 0, w, 0, w, h, 0, 0, w, h, 0, h]),
    segmentos: new Float32Array([0, 0, w, 0, w, 0, w, h, w, h, 0, h, 0, h, 0, 0]),
    caja: [0, 0, w, h],
    puntos: [],
  };
}

/** El valor de una franja en la magnitud (lo de la tabla de franjas). */
function demandaMagnitud(f: FranjaMuroConsulta, m: MagnitudMuro): DemandaMuro | null {
  if (m.endsWith("izquierda")) return f.izquierda;
  if (m.endsWith("derecha")) return f.derecha;
  if (m === "compresion") return f.nMin && f.nMin.v < 0 ? { ...f.nMin, v: -f.nMin.v } : null;
  return f.v;
}

/** Los muros de una planta coloreados: un clic elige el muro. */
function PlantaMuros({ planta, magnitud, eleccion, envolvente, id }: { planta: string; magnitud: MagnitudVistaMuro; eleccion: EleccionCombinaciones; envolvente: Envolvente | undefined; id: string | null }) {
  const { proyecto, setSeleccion } = useVisor();
  const d = usePedido(proyecto.cliente, proyecto.desactualizado ? null : { tipo: "muros", planta, magnitud, combinaciones: eleccion, ...(envolvente ? { envolvente } : {}) });
  const filas = d.datos?.filas;
  const clic = async (p: Vec2, radio: number) => {
    if (!proyecto.cliente || !filas) return;
    // La escena de la planta no es una fuente del worker: se elige con la del modelo (los muros, por su id)
    const r = await sinObsoleto(proyecto.cliente.pedir({ tipo: "elegir", fuente: { tipo: "planta", planta, vista: { vista: "modelo" } }, punto: p, radio }));
    if (!r) return;
    const o = r.ok ? (r.valor as Eleccion | null)?.objeto : null;
    setSeleccion(o && filas.some((f) => f.id === o) ? o : null);
  };
  const resaltado = usePedido(proyecto.cliente, id && filas?.some((f) => f.id === id) ? { tipo: "elegir", fuente: { tipo: "planta", planta, vista: { vista: "modelo" } }, punto: null, radio: 0, objetos: [id] } : null);
  const aviso = proyecto.desactualizado ? <AvisoDesactualizado /> : d.diagnosticos ? <Aviso tono="fail">{d.diagnosticos.map((x) => x.mensaje).join(" ")}</Aviso> : filas && filas.length === 0 ? <Aviso>No llega ningún muro a {planta}.</Aviso> : !d.datos && d.cargando ? <Aviso>{esCampoMuro(magnitud) ? "Suavizando los campos de los muros…" : "Cortando las franjas de los muros…"}</Aviso> : null;
  return <Fuente2D escena={proyecto.desactualizado ? null : (d.datos?.escena ?? null)} resaltado={resaltado.datos?.objeto === id ? resaltado.datos : null} eventos={{ clic: (p, r) => void clic(p, r) }} aviso={aviso} cargando={d.cargando} />;
}

/** El muro elegido, desarrollado: un clic en una franja la elige. */
function Desarrollado({ d, cargando, diagnosticos, magnitud, franja, setFranja, id }: { d: DatosMuro | null; cargando: boolean; diagnosticos: { mensaje: string }[] | null; magnitud: MagnitudVistaMuro; franja: string | null; setFranja: (f: string | null) => void; id: string | null }) {
  const { proyecto } = useVisor();
  const campo = esCampoMuro(magnitud);
  const dir = campo ? "vertical" : direccionMagnitud(magnitud);
  const elegida = d?.franjas.find((f) => f.id === franja) ?? null;
  const resaltado = useMemo(() => (elegida ? resaltadoFranja(elegida) : null), [elegida]);
  const valores = useMemo(() => new Map((d?.consulta.franjas ?? []).map((f) => [f.id, f])), [d]);
  const u = unidadMagnitud(magnitud);
  const sonda = d && !campo
    ? ({ p }: { p: Vec2 }) => {
        const f = franjaEn(d.franjas, p, dir);
        if (!f) return null;
        const v = valores.get(f.id);
        const m = v ? demandaMagnitud(v, magnitud as MagnitudMuro) : null;
        return [f.id, m ? `${fmt(m.v, 1)} ${u} · ${m.comb} (en ${fmt(m.l, 2)} m)` : "sin demanda"];
      }
    : null;
  // Sin muro, la vista vacía con el aviso en el centro (suelto en la celda, quedaba bajo su cabecera y con el dibujo de antes)
  const aviso = !id ? <Aviso>Elija un muro en la planta o en Propiedades para verlo desarrollado con sus franjas.</Aviso> : proyecto.desactualizado ? <AvisoDesactualizado /> : diagnosticos ? <Aviso tono="fail">{diagnosticos.map((x) => x.mensaje).join(" ")}</Aviso> : !d && cargando ? <Aviso>{campo ? `Suavizando los campos de ${id}…` : `Cortando las franjas de ${id}…`}</Aviso> : null;
  return (
    <Fuente2D
      escena={proyecto.desactualizado ? null : (d?.escena ?? null)}
      resaltado={resaltado}
      eventos={{ clic: (p) => d && setFranja(franjaEn(d.franjas, p, dir)?.id ?? null) }}
      aviso={aviso}
      cargando={cargando}
      sinDibujo={!id}
      sonda={sonda}
      claveSonda={JSON.stringify([id, magnitud, !!d])}
      formatoCursor={(p) => `s ${fmt(p[0], 2)} m · z ${fmt(p[1], 2)} m`}
    />
  );
}

const vc = (x: ValorComb | undefined, dec = 1) => (x ? (
  <>
    {fmt(x[0], dec)}
    {x[1] && <small>{x[1]}</small>}
  </>
) : (
  "—"
));

function Dem({ v }: { v: DemandaMuro | null }) {
  if (!v) return <>0</>;
  return (
    <>
      {fmt(v.v, 1)}
      <small>
        en {fmt(v.l, 2)} m · {v.comb}
      </small>
    </>
  );
}

function TablaFranjas({ d, franja, setFranja }: { d: DatosMuro; franja: string | null; setFranja: (f: string) => void }) {
  return (
    <TablaEnColumnas>
      <table className="tb" aria-label="Franjas del muro">
        <thead>
          <tr>
            <th>Franja</th>
            <th>Izquierda kN·m/m</th>
            <th>Derecha kN·m/m</th>
            <th>n mín kN/m</th>
            <th>|v| kN/m</th>
          </tr>
        </thead>
        <tbody>
          {d.consulta.franjas.map((f) => (
            <tr key={f.id} className="clic" data-on={f.id === franja} {...filaElegible(() => setFranja(f.id), f.id === franja)}>
              <td>
                {f.id}
                <small>
                  {f.direccion === "vertical" ? `s de ${fmt(f.t[0], 2)} a ${fmt(f.t[1], 2)}` : `z de ${fmt(f.t[0], 2)} a ${fmt(f.t[1], 2)}`}
                  {f.planta ? ` · ${f.planta}` : ""}
                </small>
              </td>
              <td>
                <Dem v={f.izquierda} />
              </td>
              <td>
                <Dem v={f.derecha} />
              </td>
              <td>
                <Dem v={f.nMin} />
              </td>
              <td>
                <Dem v={f.v} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TablaEnColumnas>
  );
}

function FilasCorte({ que, e }: { que: string; e: EsfuerzosCorteMuro }) {
  return (
    <>
      <td>{que}</td>
      <td>{vc(e.N.min)}</td>
      <td>{vc(e.N.max)}</td>
      <td>{vc(e.Vy)}</td>
      <td>{vc(e.Mz)}</td>
      <td>{vc(e.My)}</td>
      <td>{vc(e.Vz)}</td>
    </>
  );
}

function TablaMachones({ d }: { d: DatosMuro }) {
  if (!d.consulta.machones.length) return <Vacio titulo="Sin machones">Este muro no tiene huecos que lo partan en machones.</Vacio>;
  return (
    <table className="tb" aria-label="Machones del muro">
      <thead>
        <tr>
          <th>Machón</th>
          <th>Sección</th>
          <th>N mín kN</th>
          <th>N máx kN</th>
          <th>|Vy| kN</th>
          <th>|Mz| kN·m</th>
          <th>|My| kN·m</th>
          <th>|Vz| kN</th>
        </tr>
      </thead>
      <tbody>
        {d.consulta.machones.flatMap((m) => [
          <tr key={`${m.id}-b`}>
            <td rowSpan={2}>
              {m.id}
              <small>
                {m.planta} · s de {fmt(m.desde, 2)} a {fmt(m.hasta, 2)} · z de {fmt(m.z0, 2)} a {fmt(m.z1, 2)}
              </small>
            </td>
            <FilasCorte que="Base" e={m.base} />
          </tr>,
          <tr key={`${m.id}-c`}>
            <FilasCorte que="Cabeza" e={m.cabeza} />
          </tr>,
        ])}
      </tbody>
    </table>
  );
}

function TablaDinteles({ d }: { d: DatosMuro }) {
  if (!d.consulta.dinteles.length) return <Vacio titulo="Sin dinteles">Este muro no tiene huecos con muro encima.</Vacio>;
  return (
    <table className="tb" aria-label="Dinteles del muro">
      <thead>
        <tr>
          <th>Dintel</th>
          <th>Sección</th>
          <th>|Vz| kN</th>
          <th>My máx kN·m</th>
          <th>My mín kN·m</th>
        </tr>
      </thead>
      <tbody>
        {d.consulta.dinteles.flatMap((x) =>
          (["inicio", "centro", "fin"] as const).map((k, i) => (
            <tr key={`${x.id}-${k}`}>
              {i === 0 && (
                <td rowSpan={3}>
                  {x.id}
                  <small>
                    {x.planta} · s de {fmt(x.desde, 2)} a {fmt(x.hasta, 2)} · canto {fmt(x.z1 - x.z0, 2)} m
                  </small>
                </td>
              )}
              <td>{k === "inicio" ? "Inicio" : k === "centro" ? "Centro" : "Fin"}</td>
              <td>{vc(x[k].Vz)}</td>
              <td>{vc(x[k].My.max)}</td>
              <td>{vc(x[k].My.min)}</td>
            </tr>
          )),
        )}
      </tbody>
    </table>
  );
}

/** La base de cada tramo: la ventana de 1 m con más compresión frente a la media, y el perfil en esa combinación. */
function TablaBase({ d }: { d: DatosMuro }) {
  return (
    <>
      <table className="tb" aria-label="Base del muro">
        <thead>
          <tr>
            <th>Tramo</th>
            <th>Peor ventana de 1 m</th>
            <th>N kN/m</th>
            <th>Media kN/m</th>
            <th>Peor / media</th>
            <th>My kN·m/m</th>
            <th>Vz kN/m</th>
            <th>Tracción kN/m</th>
          </tr>
        </thead>
        <tbody>
          {d.consulta.base.map((b) => (
            <tr key={b.tramo}>
              <td>
                T{b.tramo}
                <small>
                  {fmt(b.largo, 2)} m · z {fmt(b.z, 2)}
                </small>
              </td>
              {b.peor ? (
                <>
                  <td>
                    s de {fmt(b.peor.desde, 2)} a {fmt(b.peor.hasta, 2)}
                    <small>{b.peor.comb}</small>
                  </td>
                  <td>{fmt(b.peor.n, 1)}</td>
                  <td>{fmt(b.media, 1)}</td>
                  <td>{b.media < 0 ? fmt(b.peor.n / b.media, 2) : "—"}</td>
                  <td>{fmt(b.peor.m, 1)}</td>
                  <td>{fmt(b.peor.v, 1)}</td>
                </>
              ) : (
                <td colSpan={6}>Sin base (el tramo arranca en un hueco o no apoya)</td>
              )}
              <td>
                {b.traccion ? (
                  <>
                    {fmt(b.traccion.n, 1)}
                    <small>
                      s de {fmt(b.traccion.desde, 2)} a {fmt(b.traccion.hasta, 2)} · {b.traccion.comb}
                    </small>
                  </>
                ) : (
                  "—"
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {d.consulta.base.map((b) => (b.ventanas?.length ? <PerfilBase key={b.tramo} tramo={b.tramo} ventanas={b.ventanas} media={b.media} /> : null))}
      <p className="nota">N &lt; 0 es compresión. La ventana de 1 m es con la que se comprueba la zapata corrida: el reparto de la base no es uniforme junto a las esquinas y los huecos.</p>
    </>
  );
}

/** El perfil de N por metro a lo largo de la base de un tramo (la combinación de la peor ventana). */
function PerfilBase({ tramo, ventanas, media }: { tramo: number; ventanas: NonNullable<DatosMuro["consulta"]["base"][number]["ventanas"]>; media: number }) {
  const W = 520;
  const H = 120;
  const s0 = ventanas[0]!.desde;
  const s1 = ventanas[ventanas.length - 1]!.hasta;
  const ns = ventanas.map((v) => -v.n);
  const max = Math.max(1e-9, ...ns, -media);
  const x = (s: number) => 40 + ((s - s0) / Math.max(1e-9, s1 - s0)) * (W - 50);
  const y = (n: number) => H - 18 - (Math.max(0, n) / max) * (H - 30);
  const pts = ventanas.map((v, i) => `${x((v.desde + v.hasta) / 2)},${y(ns[i]!)}`).join(" ");
  return (
    <figure className="mx-3.5 my-2">
      <figcaption className="nota">
        T{tramo}: compresión por metro a lo largo de la base (ventanas de 1 m), en {ventanas[0]!.comb}
      </figcaption>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Perfil de la base del tramo ${tramo}`}>
        <line x1={40} x2={W - 10} y1={H - 18} y2={H - 18} stroke="var(--color-border-main)" />
        <line x1={40} x2={W - 10} y1={y(-media)} y2={y(-media)} stroke="var(--color-text-secondary)" strokeDasharray="4 3" />
        <text x={W - 10} y={y(-media) - 4} fontSize={11} textAnchor="end" fill="var(--color-text-secondary)">
          media {fmt(-media, 1)}
        </text>
        <polyline points={pts} fill="none" stroke="var(--color-accent)" strokeWidth={2} />
        <text x={36} y={y(max) + 4} fontSize={11} textAnchor="end" fill="var(--color-text-secondary)">
          {fmt(max, 0)}
        </text>
        <text x={40} y={H - 4} fontSize={11} fill="var(--color-text-secondary)">
          s {fmt(s0, 2)}
        </text>
        <text x={W - 10} y={H - 4} fontSize={11} textAnchor="end" fill="var(--color-text-secondary)">
          {fmt(s1, 2)} m
        </text>
      </svg>
    </figure>
  );
}

function DetalleFranja({ id, eleccion }: { id: string; eleccion: EleccionCombinaciones }) {
  const { proyecto } = useVisor();
  const r = usePedido(proyecto.cliente, { tipo: "franja-muro", id, combinaciones: eleccion });
  const f = r.datos;
  if (r.diagnosticos) return <Aviso tono="fail">{r.diagnosticos.map((x) => x.mensaje).join(" ")}</Aviso>;
  if (!f) return <p className="nota">…</p>;
  const ejeL = f.direccion === "vertical" ? "z m" : "s m";
  return (
    <Seccion titulo={`Franja ${f.franja}`} valor={`${f.direccion === "vertical" ? "vertical" : "horizontal"} · ${fmt(f.ancho, 2)} m`}>
      <DibujoFranjaMuro f={f} />
      <Plegado titulo="Estación a estación" valor={plural(f.estaciones.length, "estación", "estaciones")}>
      <table className="tb" aria-label={`Estaciones de ${f.franja}`}>
        <thead>
          <tr>
            <th>{ejeL}</th>
            <th>Izq. kN·m/m</th>
            <th>Der. kN·m/m</th>
            <th>n mín</th>
            <th>|v|</th>
          </tr>
        </thead>
        <tbody>
          {f.estaciones.map((e, i) => (
            <tr key={i} title={e.valido === false ? "Estación no válida" : undefined}>
              <td>
                {fmt(e.l, 2)}
                <small>{e.tipo === "paso" ? "" : e.tipo}</small>
              </td>
              <td>{e.izquierda ? fmt(e.izquierda[0], 1) : "0"}</td>
              <td>{e.derecha ? fmt(e.derecha[0], 1) : "0"}</td>
              <td>{fmt(e.nMin[0], 1)}</td>
              <td>{fmt(e.v[0], 1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </Plegado>
    </Seccion>
  );
}

/** Las franjas de los muros en un 3D (§9.3): las de los muros de la planta de su cabecera, o todas; bajo el cursor, la franja y su valor. */
function TresDMuros({ planta, magnitud, eleccion }: { planta: string | null; magnitud: MagnitudMuro; eleccion: EleccionCombinaciones }) {
  const { proyecto } = useVisor();
  const d = usePedido(proyecto.cliente, proyecto.desactualizado ? null : { tipo: "muros3d", magnitud, combinaciones: eleccion, planta });
  const datos: MurosFranjas3D | null = proyecto.desactualizado ? null : (d.datos ?? null);
  const aviso = proyecto.desactualizado ? <AvisoDesactualizado /> : d.diagnosticos ? <Aviso tono="fail">{d.diagnosticos.map((x) => x.mensaje).join(" ")}</Aviso> : !datos && d.cargando ? <Aviso>Cortando las franjas de los muros…</Aviso> : null;
  const u = UNIDAD_MAGNITUD_MURO[magnitud];
  const { alPasar, sonda } = useSonda(
    datos
      ? async (o) => {
          if (o.tipo !== "lamina") return null;
          const c = datos.celdas[o.lamina];
          return c ? [`${fmt(c.v, 1)} ${u}`, `${c.franja} · ${c.comb || "sin demanda"} (estación en ${fmt(c.l, 2)} m)`] : null;
        }
      : null,
    JSON.stringify([planta, magnitud, eleccion, datos?.celdas.length ?? 0]),
  );
  return <Fuente3DModelo resultados={{ isovalores: datos, leyenda: datos, aviso, cargando: d.cargando, alPasar, sonda }} />;
}

export function ModoMuros() {
  const { proyecto, planta, setPlanta, seleccion, setSeleccion } = useVisor();
  const pan = usePaneles("resultados:muros", { nav: false, props: true, dock: true, pestana: "franjas" });
  const vistas = useVistas();
  const e = proyecto.estado!;
  const [eleccion, setEleccion] = useState<EleccionCombinaciones>({ tipo: "defecto" });
  const [magnitud, setMagnitud] = useState<MagnitudVistaMuro>("vertical-derecha");
  const [envolvente, setEnvolvente] = useState<Envolvente>("max");
  const [modoAlzado, setModoAlzado] = useState<ModoAlzadoMuros>("ejes");
  const [franja, setFranja] = useState<string | null>(null);
  const campo = esCampoMuro(magnitud) ? magnitud : null;
  const muros = proyecto.edicion?.proyecto.modelo.muros ?? [];
  const id = seleccion && muros.some((w) => w.id === seleccion) ? seleccion : null;
  const env = campo ? envolvente : undefined;
  const plantaMuros = usePedido(proyecto.cliente, planta && !proyecto.desactualizado ? { tipo: "muros", planta, magnitud, combinaciones: eleccion, ...(env ? { envolvente: env } : {}) } : null);
  const d = usePedido(proyecto.cliente, id && !proyecto.desactualizado ? { tipo: "muro", id, magnitud, combinaciones: eleccion, ...(env ? { envolvente: env } : {}) } : null);
  const datos = d.datos?.consulta.muro === id ? d.datos : null;
  useEffect(() => setFranja((f) => (f && id && f.startsWith(`${id}:`) ? f : null)), [id]);
  // La envolvente sólo cuenta con varias combinaciones
  const varias = plantaMuros.datos ? plantaMuros.datos.combinaciones.nombres.length > 1 : eleccion.tipo === "defecto" || eleccion.tipo === "situaciones";

  // Al entrar, una planta a la vista; si no llega ningún muro a la activa, la primera a la que llegan
  useEffect(() => {
    const n = vistasDe(vistas.disposicion);
    if (!vistas.vistas.slice(0, n).some((v) => v.tipo === "planta")) vistas.irATipo("planta");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sólo al entrar
  }, []);
  // B-15: con un solo muro no hay nada que elegir
  useEffect(() => {
    if (muros.length === 1 && !seleccion) setSeleccion(muros[0]!.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sólo al entrar
  }, []);
  const plantas = plantaMuros.datos?.plantas;
  useEffect(() => {
    if (plantas?.length && planta && !plantas.includes(planta)) setPlanta(plantas[plantas.length - 1]!);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sólo cuando llegan las plantas
  }, [plantas?.join("|")]);

  /** Un alzado a la vista: en la vista de alzado que haya o en una segunda vista. */
  const verAlzado = () => {
    const n = vistasDe(vistas.disposicion);
    const i = vistas.vistas.slice(0, n).findIndex((v) => v.tipo === "alzado");
    if (i >= 0) return;
    if (n === 1) {
      vistas.setDisposicion("1|1");
      vistas.poner(1, { tipo: "alzado" });
    } else vistas.poner(n - 1, { tipo: "alzado" });
  };
  // Elegir un muro lo enseña en el alzado (el dibujo manda): por ejes, el del eje de su tramo más largo
  useEffect(() => {
    if (id) verAlzado();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- al cambiar de muro
  }, [id]);
  const ejeAbierto = useRef<string | null>(null);
  useEffect(() => {
    if (!datos || modoAlzado !== "ejes" || ejeAbierto.current === datos.consulta.muro) return;
    ejeAbierto.current = datos.consulta.muro;
    // En el alzado que ya hay (activo o no; `abrirAlzado` haría de la planta otro alzado)
    const eje = datos.ejePrincipal;
    if (!eje) return;
    const n = vistasDe(vistas.disposicion);
    const i = vistas.vistas.slice(0, n).findIndex((v) => v.tipo === "alzado");
    if (i >= 0) vistas.poner(i, { eje });
    else vistas.abrirAlzado(eje);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cuando llega el muro elegido
  }, [datos?.consulta.muro, modoAlzado]);

  const nombre = nombreMagnitud(magnitud);
  const u = unidadMagnitud(magnitud);
  const textoEnv = envolvente === "max" ? "envolvente máxima" : "envolvente mínima";
  const herramientas = (
    <>
      <BarraModos />
      <Separador />
      <ComboCombinaciones estado={e} valor={eleccion} onCambio={setEleccion} proposito="esfuerzos" />
      {campo && varias && <Segmentado etiqueta="Envolvente" opciones={ENVOLVENTES(campo)} valor={envolvente} onCambio={setEnvolvente} />}
      <Campo etiqueta="Magnitud">
        <Desplegable etiqueta="Magnitud de los muros" valor={magnitud} onCambio={setMagnitud} opciones={MAGNITUDES} />
      </Campo>
      <Separador />
      <BarraVistas />
    </>
  );

  // En el alzado por ejes con un esfuerzo, el valor de la lámina bajo el cursor (como en Losas)
  const sondaCampo: SondaObjetivo = async (o, esc) => {
    const cliente = proyecto.cliente;
    const m = esc?.mapa;
    if (!cliente || !campo || o.tipo !== "lamina" || !m) return null;
    const r = await sinObsoleto(cliente.pedir({ tipo: "valor-lamina", campo, combinaciones: eleccion, ...(m.envolvente ? { envolvente: m.envolvente } : { nombre: m.combinacion ?? "" }), lamina: o.lamina, punto: o.p }));
    const v = r?.ok ? (r.valor as { valor: number; unidad: string; objeto: string; planta: string; comb: string } | null) : null;
    return v ? [textoValor(campo, v.valor, DECIMALES_CAMPO[campo], v.unidad), `${v.objeto} · ${v.planta} · ${v.comb}`] : r ? ["sin mapa"] : null;
  };
  const chip = (
    <Chip acento>
      {nombre} · {u}
      {campo && varias && ` · ${textoEnv}`}
    </Chip>
  );
  const vista = (
    <ZonaVistas
      fuentes={{
        dibuja: "Los muros",
        planta: (v) => (v.planta ? <PlantaMuros planta={v.planta} magnitud={magnitud} eleccion={eleccion} envolvente={env} id={id} /> : null),
        cabeceraPlanta: () => chip,
        alzado: (v: EstadoVista) =>
          modoAlzado === "desarrollado" ? (
            <Desarrollado d={datos} cargando={d.cargando} diagnosticos={d.diagnosticos ?? null} magnitud={magnitud} franja={franja} setFranja={setFranja} id={id} />
          ) : (
            <FuenteEscena fuente={v.eje ? { tipo: "alzado", plano: planoAlzado(v.eje, v), muros: campo ? { campo, combinaciones: eleccion, ...(env ? { envolvente: env } : {}) } : { magnitud: magnitud as MagnitudMuro, combinaciones: eleccion } } : null} elegibles={["muro"]} {...(campo ? { sonda: sondaCampo } : {})} />
          ),
        cabeceraAlzado: () => (
          <>
            <Desplegable etiqueta="Alzado de los muros" opciones={MODOS_ALZADO} valor={modoAlzado} onCambio={setModoAlzado} />
            <Chip acento>
              {modoAlzado === "desarrollado" ? (id ? `${id} desarrollado · ` : "Muro desarrollado · ") : ""}
              {nombre} · {u}
              {campo && varias && ` · ${textoEnv}`}
            </Chip>
          </>
        ),
        alzadoPropio: modoAlzado === "desarrollado",
        tresD: (v) => (campo ? <TresDLosas planta={v.planta} campo={campo} eleccion={eleccion} escala={undefined} envolvente={envolvente} superficies="muros" dec={DECIMALES_CAMPO[campo]} /> : <TresDMuros planta={v.planta} magnitud={magnitud as MagnitudMuro} eleccion={eleccion} />),
        cabecera3D: () => chip,
        elegibles: ["muro"],
      }}
    />
  );

  const filas = plantaMuros.datos?.filas ?? [];
  const suMuro = filas.find((f) => f.id === id) ?? null;
  const suNombre = campo ? CORTO_CAMPO_MURO[campo] : NOMBRES_MAGNITUD_MURO[magnitud as MagnitudMuro];
  const propiedades = (
    <>
      <Cabecera icono={IcMuro} tipo={id ? "Muro" : `Muros · ${planta ?? "—"}`} titulo={id ?? plural(filas.length, "muro")} mono={!!id} detalle={suMuro ? `${fmt(suMuro.espesor * 100, 0)} cm · ${fmt(suMuro.largo, 2)} m de largo · de ${suMuro.desde} a ${suMuro.hasta}` : id ? undefined : "Elija uno en la planta para verlo de frente."} />
      {suMuro?.maximo && <Cifras cifras={[{ nombre: suNombre, valor: fmt(suMuro.maximo.v, 1), unidad: u, pie: suMuro.maximo.comb }]} />}
      {franja && <DetalleFranja id={franja} eleccion={eleccion} />}
      {filas.length > 0 && (
        <Seccion titulo={`Muros en ${planta ?? "—"}`} valor={u}>
          <Barras etiqueta={suNombre} filas={filas.map((f) => ({ clave: f.id, nombre: f.id, alPulsar: () => setSeleccion(f.id), pista: `${fmt(f.espesor * 100, 0)} cm · ${fmt(f.largo, 2)} m · de ${f.desde} a ${f.hasta}`, v: Math.abs(f.maximo?.v ?? 0), texto: f.maximo ? fmt(f.maximo.v, 1) : "—", on: f.id === id }))} />
        </Seccion>
      )}
      <ComoSeLee>
        <p>{campo ? `${QUE_CAMPO_MURO[campo]}. Ejes del muro: 1 a lo largo desde su primer punto, 2 hacia arriba y 3 a su derecha; un momento positivo tracciona la cara izquierda.` : NOTA_CARAS}</p>
        <p>Las franjas, los machones y la base del muro, en las pestañas de abajo.</p>
      </ComoSeLee>
    </>
  );

  const sinMuro = <Vacio titulo="Elija un muro">En la planta o en Propiedades.</Vacio>;
  return (
    <Disposicion
      paneles={pan}
      etiquetaHerramientas="Herramientas de Resultados"
      herramientas={herramientas}
      vista={vista}
      nav={{ titulo: "Navegador", contenido: <Situacion /> }}
      props={{ titulo: "Propiedades", contenido: propiedades }}
      dock={[
        { id: "franjas", titulo: id ? `Franjas de ${id}` : "Franjas", insignia: datos?.consulta.franjas.length, contenido: datos ? <TablaFranjas d={datos} franja={franja} setFranja={setFranja} /> : sinMuro },
        { id: "machones", titulo: "Machones", insignia: datos?.consulta.machones.length, contenido: datos ? <TablaMachones d={datos} /> : sinMuro },
        { id: "dinteles", titulo: "Dinteles", insignia: datos?.consulta.dinteles.length, contenido: datos ? <TablaDinteles d={datos} /> : sinMuro },
        { id: "base", titulo: "Base", contenido: datos ? <TablaBase d={datos} /> : sinMuro },
        { id: "combinaciones", titulo: TITULO_COMBINACIONES, insignia: plantaMuros.datos?.combinaciones.nombres.length, contenido: plantaMuros.datos ? <TablaCombinaciones c={plantaMuros.datos.combinaciones} /> : <p className="nota">…</p> },
      ]}
    />
  );
}
