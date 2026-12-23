/**
 * Resultados · Reacciones (I4, `docs/fem3d/interfaz.md` §15): las de `fem consultar
 * reacciones`, en las tres vistas:
 * - en el 3D, una flecha por objeto con reacciones (`reacciones3d`): la vertical con Fz y la
 *   horizontal con (Fx, Fy), en el sentido de la fuerza del apoyo sobre la estructura, en el centro
 *   de sus nudos coartados;
 * - en planta, la escena `reacciones` de A4 (la de `fem render`): Fz rotulada y (Fx, Fy) a escala en
 *   los objetos de la planta (los que arrancan de ella y sus apoyos);
 * - en alzado, los objetos del plano con Fz y la componente en el plano, a la escala del 3D.
 * Abajo, las reacciones de cada objeto por caso, un caso por columna (UI-11, como «Cargas en
 * cimentación» del informe), las de lo dibujado y sus totales; en Propiedades, el objeto elegido.
 *
 * Por defecto se dibuja la ELS característica (sin acciones en los casos, cada caso), y se dice. Con
 * varias combinaciones, cada objeto con la de su mayor |Fz| (dicha en su fila). Cada número es de la
 * consulta; bajo el cursor, los de la flecha.
 */
import { TablaEnColumnas } from "../componentes/TablaEnColumnas.tsx";
import { useMemo, useState, type ReactNode } from "react";
import type { Vec2 } from "../../../src/agente/render/escena.ts";
import type { Eleccion } from "../../../src/visor/escena.ts";
import type { Reacciones3D, ReaccionObjeto } from "../../../src/visor/reacciones3d.ts";
import type { ReaccionesCasos } from "../../../src/visor/datos.ts";
import type { EleccionCombinaciones, FuenteEscena } from "../../../src/visor/sesion.ts";
import { CampoLista, Chip, Disposicion, Segmentado, Separador } from "../armazon/Disposicion.tsx";
import { Situacion } from "../armazon/Situacion.tsx";
import { usePaneles } from "../armazon/paneles.ts";
import { IcReacciones } from "../armazon/iconos.tsx";
import { Aviso, Cabecera, ComboCombinaciones, Equilibrio, filaElegible, Seccion, AvisoDesactualizado } from "../componentes/comunes.tsx";
import { BarraModos } from "../espacios/BarraModos.tsx";
import { useVisor } from "../contexto.ts";
import { fmt, plural, textoApp } from "../fmt.ts";
import { sinObsoleto, usePedido } from "../sesion/usePedido.ts";
import { BarraVistas } from "../vistas/BarraVistas.tsx";
import { useVistas } from "../vistas/estado.ts";
import { usePlantaConDatos } from "../vistas/plantaConDatos.ts";
import { useSonda } from "../vistas/sonda.ts";
import { conMalla, Fuente2D, Fuente3DModelo, planoAlzado, useSondaObjetivo, ZonaVistas, type SondaObjetivo } from "../vistas/Zona.tsx";
import { Barras, Cifras, ComoSeLee, DibujoReaccion } from "./DibujosResultado.tsx";
import { useEleccion } from "./useEleccion.ts";

const ESCALAS = ["0.25", "0.5", "1", "2", "4"] as const;
type Escala = (typeof ESCALAS)[number];

/** Las componentes de una reacción, con su unidad. */
const COMPONENTES = [
  { id: "Fz", nombre: "Fz", unidad: "kN" },
  { id: "Fx", nombre: "Fx", unidad: "kN" },
  { id: "Fy", nombre: "Fy", unidad: "kN" },
  { id: "Mx", nombre: "Mx", unidad: "kN·m" },
  { id: "My", nombre: "My", unidad: "kN·m" },
  { id: "Mz", nombre: "Mz", unidad: "kN·m" },
] as const;
type Componente = (typeof COMPONENTES)[number]["id"];
const INDICE: Record<Componente, number> = { Fx: 0, Fy: 1, Fz: 2, Mx: 3, My: 4, Mz: 5 };

/** Lo que se dibuja, dicho (UI-11): la combinación o, con varias, de dónde sale la de cada objeto. */
function queSeDibuja(c: { descripcion: string; n: number } | undefined): string {
  if (!c) return "…";
  if (c.n === 1) return c.descripcion;
  return c.descripcion === "casos" ? `cada objeto, en el caso de su mayor |Fz| (de ${c.n})` : `${c.descripcion}: cada objeto, en la de su mayor |Fz| (de ${c.n})`;
}

/** Las reacciones de cada objeto por caso, un caso por columna, y su suma (UI-11). */
function TablaPorCaso({ d, seleccion, onObjeto }: { d: ReaccionesCasos; seleccion: string | null; onObjeto: (id: string) => void }) {
  const [comp, setComp] = useState<Componente>("Fz");
  const i = INDICE[comp];
  const u = COMPONENTES.find((c) => c.id === comp)!.unidad;
  return (
    <Seccion titulo="Reacciones por caso" valor={`${comp} en ${u} · ${plural(d.objetos.length, "objeto")} · ${plural(d.casos.length, "caso")}`}>
      <div className="flex px-3.5 py-1.5">
        <Segmentado etiqueta="Componente" opciones={COMPONENTES} valor={comp} onCambio={setComp} />
      </div>
      <table className="tb">
        <thead>
          <tr>
            <th>Objeto</th>
            {d.casos.map((c) => (
              <th key={c.id} title={c.nombre}>
                {c.id}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {d.objetos.map((o) => (
            <tr key={o.id} className="clic" data-on={o.id === seleccion} {...filaElegible(() => onObjeto(o.id), o.id === seleccion)}>
              <td>
                {o.id}
                <small className="id txt">
                  {o.tipo} · {o.planta}
                </small>
              </td>
              {o.R.map((r, k) => (
                <td key={k} data-reaccion-caso={i === 2 ? r[i] : undefined}>
                  {fmt(r[i], 1)}
                </td>
              ))}
            </tr>
          ))}
          {i < 3 && (
            <tr>
              <td className="et">Suma</td>
              {d.totales.map((t, k) => (
                <td key={k}>{fmt(t[i], 1)}</td>
              ))}
            </tr>
          )}
        </tbody>
      </table>
      <p className="nota">La resultante de cada objeto respecto al centro de sus nudos coartados, en ejes globales, en cada caso sin mayorar; Fz &gt; 0, hacia arriba (el apoyo empuja la estructura). La carga sobre la cimentación es la reacción cambiada de signo.</p>
    </Seccion>
  );
}

/** MU2: la base de los muros por metro, por caso: la media de cada tramo y la ventana de 1 m de más compresión. */
function TablaMurosPorMetro({ d, seleccion, onObjeto }: { d: ReaccionesCasos; seleccion: string | null; onObjeto: (id: string) => void }) {
  const filas = d.objetos.flatMap((o) => (o.porMetro ?? []).map((t) => ({ id: o.id, planta: o.planta, ...t })));
  if (!filas.length) return null;
  return (
    <Seccion titulo="Muros: reacción vertical por metro de la base" valor={`kN/m · ${plural(filas.length, "tramo")}`}>
      <table className="tb" aria-label="Reacción por metro de la base de los muros">
        <thead>
          <tr>
            <th>Muro · tramo</th>
            {d.casos.map((c) => (
              <th key={c.id} title={c.nombre}>
                {c.id}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((t) => (
            <tr key={`${t.id}-${t.tramo}`} className="clic" data-on={t.id === seleccion} {...filaElegible(() => onObjeto(t.id), t.id === seleccion)}>
              <td>
                {t.id} · T{t.tramo}
                <small>
                  {fmt(t.largo, 2)} m · {t.planta}
                </small>
              </td>
              {t.R.map((r, k) => (
                <td key={k} title={`Media ${fmt(r.media, 1)} kN/m; la ventana de 1 m de más compresión, de s = ${fmt(r.desde, 2)} a ${fmt(r.hasta, 2)} m`}>
                  {fmt(r.maximo, 1)}
                  <small>media {fmt(r.media, 1)}</small>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="nota">En cada caso, la ventana de 1 m de la base con más compresión y, debajo, la media del tramo (Fz entre su largo); &gt; 0, el muro comprime su cimentación. Junto a las esquinas y los huecos la base no reparte uniforme: la zapata corrida va con la ventana.</p>
    </Seccion>
  );
}

/** Las seis componentes de una reacción, a la vista. */
function SeisComponentes({ R }: { R: readonly number[] }) {
  return (
    <dl className="rs-seis" aria-label="Componentes de la reacción">
      {(["Fx", "Fy", "Fz", "Mx", "My", "Mz"] as const).map((k, i) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{fmt(R[i], 1)}</dd>
        </div>
      ))}
      <p>Fuerzas en kN y momentos en kN·m, en ejes globales.</p>
    </dl>
  );
}

/** La reacción de un objeto en cada caso, sin mayorar: las fuerzas o los momentos (las seis no caben a lo ancho). */
function PorCaso({ d, R }: { d: ReaccionesCasos; R: readonly (readonly number[])[] }) {
  const [que, setQue] = useState<"F" | "M">("F");
  const i0 = que === "F" ? 0 : 3;
  return (
    <Seccion titulo="Por caso" valor="sin mayorar">
      <div className="rs-selector">
        <div className="seg seg-ancho" role="group" aria-label="Componentes">
          {([["F", "Fuerzas, kN"], ["M", "Momentos, kN·m"]] as const).map(([id, nombre]) => (
            <button key={id} type="button" data-on={que === id} aria-pressed={que === id} onClick={() => setQue(id)}>
              {nombre}
            </button>
          ))}
        </div>
      </div>
      <table className="tb">
        <thead>
          <tr>
            <th>Caso</th>
            {(que === "F" ? ["Fx", "Fy", "Fz"] : ["Mx", "My", "Mz"]).map((k) => (
              <th key={k}>{k}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {d.casos.map((c, k) => (
            <tr key={c.id}>
              <td title={c.nombre}>{c.id}</td>
              {[0, 1, 2].map((j) => (
                <td key={j}>{fmt(R[k]![i0 + j], 1)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Seccion>
  );
}

/** Las líneas de la sonda de una flecha: sus valores, de la consulta. */
export function lineasReaccion(o: ReaccionObjeto): string[] {
  return [`${o.id} · ${o.tipo} · ${o.comb}`, `Fz ${fmt(o.R[2], 1)} kN · Fx ${fmt(o.R[0], 1)} · Fy ${fmt(o.R[1], 1)}`, `Mx ${fmt(o.R[3], 1)} · My ${fmt(o.R[4], 1)} · Mz ${fmt(o.R[5], 1)} kN·m`];
}

/** Las flechas en un 3D. */
function TresDReacciones({ d, aviso, cargando }: { d: Reacciones3D | null; aviso: ReactNode; cargando: boolean }) {
  const { alPasar, sonda } = useSonda(d ? (o) => (o.tipo === "reaccion" && d.objetos[o.k] ? lineasReaccion(d.objetos[o.k]!) : null) : null, String(!!d && d.objetos.length) + (d?.conjunto.descripcion ?? ""));
  return <Fuente3DModelo resultados={{ reacciones: d, leyenda: d, aviso, cargando, alPasar, sonda }} />;
}

/**
 * Las reacciones en una escena 2D (la planta o el alzado de una vista): un clic elige el objeto (si
 * tiene reacción), y lo elegido se resalta.
 */
function EscenaReacciones({ fuente, objetos, datos }: { fuente: FuenteEscena | null; objetos: ReadonlySet<string> | null; /** VC5: las del 3D, para la sonda. */ datos: Reacciones3D | null }) {
  const { proyecto, seleccion, setSeleccion } = useVisor();
  const pedido = !fuente || proyecto.desactualizado ? null : fuente.tipo === "planta" ? { tipo: "escena" as const, planta: fuente.planta, vista: fuente.vista } : { tipo: "alzado" as const, plano: fuente.plano, ...(fuente.reacciones ? { reacciones: fuente.reacciones } : {}) };
  const d = usePedido(proyecto.cliente, pedido);
  const resaltado = useEleccion(fuente, seleccion && objetos?.has(seleccion) ? seleccion : null);
  const clic = async (p: Vec2, radio: number) => {
    if (!proyecto.cliente || !fuente) return;
    // C-12: con el cliente cerrado por una edición, el clic no hace nada (sin rechazo en la consola)
    const r = await sinObsoleto(proyecto.cliente.pedir({ tipo: "elegir", fuente, punto: p, radio }));
    if (!r) return;
    const o = r.ok ? (r.valor as Eleccion | null)?.objeto : null;
    setSeleccion(o && objetos?.has(o) ? o : null);
  };
  const aviso = proyecto.desactualizado ? <AvisoDesactualizado /> : d.diagnosticos ? <Aviso tono="fail">{d.diagnosticos.map((x) => x.mensaje).join(" ")}</Aviso> : !d.datos && d.cargando ? <Aviso>Sumando las reacciones…</Aviso> : null;
  // VC5: la flecha bajo el cursor, con las líneas de la sonda del 3D
  const sonda: SondaObjetivo | undefined = datos ? (o) => {
    if (o.tipo !== "reaccion") return null;
    const x = datos.objetos.find((y) => y.id === o.objeto && (fuente?.tipo !== "planta" || y.planta === fuente.planta)) ?? datos.objetos.find((y) => y.id === o.objeto);
    return x ? lineasReaccion(x) : null;
  } : undefined;
  const texto = useSondaObjetivo(fuente, sonda, d.datos);
  return <Fuente2D escena={proyecto.desactualizado ? null : d.datos} resaltado={resaltado} eventos={{ clic: (p, r) => void clic(p, r) }} aviso={aviso} cargando={d.cargando} sonda={texto} claveSonda={JSON.stringify(fuente)} />;
}

/** En la cabecera de una planta sin apoyos: a cuáles ir (las plantas con reacciones). */
function PlantasConReacciones({ d, planta, onPlanta }: { d: Reacciones3D | null; planta: string | null; onPlanta: (p: string) => void }) {
  if (!d || !planta || d.objetos.some((o) => o.planta === planta)) return null;
  const n = new Map<string, number>();
  for (const o of d.objetos) n.set(o.planta, (n.get(o.planta) ?? 0) + 1);
  if (!n.size) return <Chip>Sin reacciones</Chip>;
  return (
    <>
      <Chip>Sin apoyos aquí</Chip>
      {[...n].map(([p, k]) => (
        <button key={p} type="button" className="chip" data-acento title={`${plural(k, "objeto")} con reacción`} onClick={() => onPlanta(p)}>
          Ir a {p}
        </button>
      ))}
    </>
  );
}

export function ModoReacciones() {
  const { proyecto, seleccion, setSeleccion } = useVisor();
  const pan = usePaneles("resultados:reacciones", { nav: false, props: true, dock: true, pestana: "reacciones" });
  const { poner } = useVistas();
  const e = proyecto.estado!;
  const [eleccion, setEleccion] = useState<EleccionCombinaciones>({ tipo: "defecto" });
  const [escala, setEscala] = useState<Escala>("1");
  const r = usePedido(proyecto.cliente, proyecto.desactualizado ? null : { tipo: "reacciones3d", combinaciones: eleccion, escala: Number(escala) });
  const d = proyecto.desactualizado ? null : r.datos;
  const pc = usePedido(proyecto.cliente, proyecto.desactualizado ? null : { tipo: "reacciones-casos" });
  const porCaso = proyecto.desactualizado ? null : pc.datos;
  // Al entrar, una planta con apoyos: la que más tiene
  usePlantaConDatos(
    useMemo(() => {
      const n = new Map<string, number>();
      for (const o of d?.objetos ?? []) n.set(o.planta, (n.get(o.planta) ?? 0) + 1);
      return [...n].sort((a, b) => b[1] - a[1]).map(([x]) => x);
    }, [d]),
  );
  const elegido = d?.objetos.find((o) => o.id === seleccion) ?? null;
  const elegidoCasos = porCaso?.objetos.find((o) => o.id === seleccion) ?? null;
  const ids = d ? new Set(d.objetos.map((o) => o.id)) : null;
  const aviso = proyecto.desactualizado ? <AvisoDesactualizado /> : r.diagnosticos ? <Aviso tono="fail">{r.diagnosticos.map((x) => x.mensaje).join(" ")}</Aviso> : !r.datos && r.cargando ? <Aviso>Sumando las reacciones…</Aviso> : null;

  const herramientas = (
    <>
      {/* Los modos, siempre en el mismo sitio (UI-51); detrás, lo de cada modo */}
      <BarraModos />
      <Separador />
      <ComboCombinaciones estado={e} valor={eleccion} onCambio={setEleccion} proposito="reacciones" />
      <CampoLista etiqueta="Escala" nombre="Escala de las flechas" ancho={90} valor={escala} onCambio={setEscala} opciones={ESCALAS.map((x) => ({ id: x, nombre: `×${x.replace(".", ",")}` }))} />
      <Separador />
      <BarraVistas />
    </>
  );

  const cabecera = (
    <Chip acento title={d?.notas[0] && textoApp(d.notas[0])}>
      Reacciones · {queSeDibuja(d?.conjunto)}
    </Chip>
  );

  const vista = (
    <ZonaVistas
      fuentes={{
        dibuja: "Las reacciones",
        tresD: () => <TresDReacciones d={d} aviso={aviso} cargando={r.cargando} />,
        planta: (v) => <EscenaReacciones fuente={v.planta ? { tipo: "planta", planta: v.planta, vista: conMalla({ vista: "reacciones" as const, combinaciones: eleccion, escala: Number(escala) }, v) } : null} objetos={ids} datos={d} />,
        malla: true,
        alzado: (v) => <EscenaReacciones fuente={v.eje ? { tipo: "alzado", plano: planoAlzado(v.eje, v), reacciones: { combinaciones: eleccion, escala: Number(escala) } } : null} objetos={ids} datos={d} />,
        cabecera3D: () => cabecera,
        cabeceraPlanta: (v, i) => (
          <>
            {cabecera}
            <PlantasConReacciones d={d} planta={v.planta} onPlanta={(p) => poner(i, { planta: p })} />
          </>
        ),
        cabeceraAlzado: () => cabecera,
      }}
    />
  );

  const tablaCasos = porCaso ? (
    <>
      <TablaPorCaso d={porCaso} seleccion={seleccion} onObjeto={setSeleccion} />
      <TablaMurosPorMetro d={porCaso} seleccion={seleccion} onObjeto={setSeleccion} />
    </>
  ) : (
    <p className="nota">…</p>
  );

  const tabla = d ? (
    <Seccion titulo="Reacciones de lo dibujado" valor={`${d.objetos.length} · ${queSeDibuja(d.conjunto)}`}>
      <TablaEnColumnas>
        <table className="tb">
          <thead>
            <tr>
              <th>Objeto</th>
              <th>Fx kN</th>
              <th>Fy kN</th>
              <th>Fz kN</th>
              <th>Mx kN·m</th>
              <th>My kN·m</th>
              <th>Mz kN·m</th>
            </tr>
          </thead>
          <tbody>
            {d.objetos.map((o) => (
              <tr key={o.id} className="clic" data-on={o.id === seleccion} {...filaElegible(() => setSeleccion(o.id), o.id === seleccion)}>
                <td>
                  {o.id}
                  <small>
                    {o.tipo} · {o.planta}
                    {d.conjunto.n > 1 ? ` · ${o.comb}` : ""}
                  </small>
                </td>
                {o.R.map((v, i) => (
                  <td key={i} data-reaccion={i === 2 ? v : undefined}>
                    {fmt(v, 1)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </TablaEnColumnas>
      <p className="nota">La resultante de cada objeto respecto al centro de sus nudos coartados, en ejes globales; Fz &gt; 0, hacia arriba (el apoyo empuja la estructura).</p>
    </Seccion>
  ) : (
    <p className="nota">…</p>
  );

  const porCasos = d?.conjunto.descripcion === "casos";
  const totales = d ? (
    <Seccion titulo={porCasos ? "Totales por caso" : "Totales por combinación"} valor={`${d.totales.length} · ${d.conjunto.descripcion}`}>
      <TablaEnColumnas>
        <table className="tb">
          <thead>
            <tr>
              <th>{porCasos ? "Caso" : "Combinación"}</th>
              <th>ΣFx kN</th>
              <th>ΣFy kN</th>
              <th>ΣFz kN</th>
            </tr>
          </thead>
          <tbody>
            {d.totales.map((t) => (
              <tr key={t.comb}>
                <td>{t.comb}</td>
                <td>{fmt(t.F[0], 1)}</td>
                <td>{fmt(t.F[1], 1)}</td>
                <td>{fmt(t.F[2], 1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TablaEnColumnas>
      <p className="nota">La suma de todas las reacciones de {porCasos ? "cada caso" : "cada combinación"}: equilibra sus cargas (ΣF y ΣM se comprueban a 1e-9 en cada cálculo).</p>
    </Seccion>
  ) : (
    <p className="nota">…</p>
  );

  // Sin nada elegido, los apoyos que más llevan, de mayor a menor
  const mayores = [...(d?.objetos ?? [])].sort((a, b) => Math.abs(b.R[2]!) - Math.abs(a.R[2]!)).slice(0, 8);
  const propiedades = (
    <>
      {elegido ? (
        <>
          <Cabecera icono={IcReacciones} tipo={`Reacción · ${elegido.tipo}`} titulo={elegido.id} mono detalle={`En ${elegido.planta} · ${elegido.comb}`} />
          <DibujoReaccion R={elegido.R} />
          <SeisComponentes R={elegido.R} />
          {elegidoCasos && porCaso && <PorCaso d={porCaso} R={elegidoCasos.R} />}
        </>
      ) : (
        <>
          <Cabecera icono={IcReacciones} tipo="Reacciones" titulo={d ? plural(d.objetos.length, "apoyo") : "…"} detalle="Elija uno en la vista o en la tabla." />
          {d && d.extremos.length > 0 && <Cifras cifras={d.extremos.map((x) => ({ nombre: x.que === "mayor hacia arriba" ? "El que más lleva" : "El que más tira", valor: fmt(x.valor, 1), unidad: "kN", pie: `${x.id} · ${x.comb}`, alPulsar: () => setSeleccion(x.id), pista: `Elegir ${x.id}`, ...(x.que === "mayor hacia arriba" ? {} : { tono: "warn" as const }) }))} />}
          {mayores.length > 1 && (
            <Seccion titulo="Los que más llevan" valor="Fz, kN">
              <Barras etiqueta="Fz de los apoyos que más llevan" filas={mayores.map((o) => ({ clave: o.id, nombre: o.id, alPulsar: () => setSeleccion(o.id), pista: `${o.tipo} · ${o.planta}`, v: Math.abs(o.R[2]!), texto: fmt(o.R[2], 1), tono: o.R[2]! < 0 ? "warn" : undefined }))} />
            </Seccion>
          )}
        </>
      )}
      <ComoSeLee>
        <p>Es la fuerza del apoyo sobre la estructura: Fz positiva la sostiene. La carga que llega a la cimentación es la misma cambiada de signo.</p>
        {elegido && (
          <p>
            Resultante en el centro de sus nudos, en ({fmt(elegido.punto[0], 2)}; {fmt(elegido.punto[1], 2)}; {fmt(elegido.punto[2], 2)}) m.
          </p>
        )}
      </ComoSeLee>
      <Equilibrio estado={e} />
    </>
  );

  return (
    <Disposicion
      paneles={pan}
      etiquetaHerramientas="Herramientas de Resultados"
      herramientas={herramientas}
      vista={vista}
      nav={{ titulo: "Navegador", contenido: <Situacion /> }}
      props={{ titulo: "Propiedades", contenido: propiedades }}
      dock={[
        { id: "reacciones", titulo: "Por caso", insignia: porCaso?.objetos.length, contenido: tablaCasos },
        { id: "dibujado", titulo: "Lo dibujado", insignia: d?.objetos.length, contenido: tabla },
        { id: "totales", titulo: "Totales", insignia: d?.totales.length, contenido: totales },
      ]}
    />
  );
}
