/**
 * Resultados · Escaleras (`docs/fem3d/escaleras.md` §13): los momentos de cada tramo sobre su sección, lo que baja y lo
 * que deja en los forjados, en el rellano y en su murete. En las vistas, el modelo con sus escaleras: un clic elige una.
 * Cada número es de la consulta (`src/visor/escaleras.ts`).
 */
import { useState } from "react";
import { seccionEscalera } from "../../../src/compilador/seccionEscalera.ts";
import { esLigera } from "../../../src/compilador/plantaEscalera.ts";
import type { EscaleraResultado, PisoResultado, TramoEscalera } from "../../../src/visor/escaleras.ts";
import type { EleccionCombinaciones } from "../../../src/visor/sesion.ts";
import { Chip, Disposicion, Separador } from "../armazon/Disposicion.tsx";
import { IcEscalera } from "../armazon/iconos.tsx";
import { usePaneles } from "../armazon/paneles.ts";
import { Situacion } from "../armazon/Situacion.tsx";
import { Cabecera, ComboCombinaciones, filaElegible, Seccion, TablaCombinaciones, TITULO_COMBINACIONES } from "../componentes/comunes.tsx";
import { Plegado } from "../componentes/Plegado.tsx";
import { Vacio } from "../componentes/Vacio.tsx";
import { useVisor } from "../contexto.ts";
import { BarraModos } from "../espacios/BarraModos.tsx";
import { fmt, plural } from "../fmt.ts";
import { usePedido } from "../sesion/usePedido.ts";
import { BarraVistas } from "../vistas/BarraVistas.tsx";
import { ZonaVistas } from "../vistas/Zona.tsx";
import { Cifras, ComoSeLee, Dibujo, ruta, type Cifra, type P } from "./DibujosResultado.tsx";

const W = 330;

export function ModoEscaleras() {
  const { proyecto, seleccion, setSeleccion } = useVisor();
  const pan = usePaneles("resultados:escaleras", { nav: false, props: true, dock: true, pestana: "cuadro" });
  const e = proyecto.estado!;
  const [eleccion, setEleccion] = useState<EleccionCombinaciones>({ tipo: "defecto" });
  const d = usePedido(proyecto.cliente, { tipo: "escaleras", combinaciones: eleccion });
  const todas = d.datos?.escaleras ?? [];
  const una = todas.find((x) => x.id === seleccion) ?? (todas.length === 1 ? todas[0]! : null);

  const herramientas = (
    <>
      <BarraModos />
      <Separador />
      <ComboCombinaciones estado={e} valor={eleccion} onCambio={setEleccion} proposito="esfuerzos" />
      <Separador />
      <BarraVistas />
    </>
  );
  const chip = () => <Chip acento>Escaleras</Chip>;
  const zona = <ZonaVistas fuentes={{ cabeceraPlanta: chip, cabecera3D: chip, cabeceraAlzado: chip, elegibles: ["escalera"] }} />;

  const propiedades = (
    <>
      <Cabecera
        icono={IcEscalera}
        tipo={una ? "Escalera" : "Escaleras"}
        titulo={una ? (una.nombre ?? una.id) : plural(todas.length, "escalera")}
        mono={!!una && !una.nombre}
        detalle={una ? `De ${una.pisos[0]!.de} a ${una.pisos[una.pisos.length - 1]!.a}` : "Elija una en la vista o en la tabla."}
      />
      {una && <Resultado x={una} />}
      <ComoSeLee>
        <p>Por metro de ancho de losa. La escalera se calcula aparte del edificio, como una losa apoyada en los forjados y en su rellano; lo que deja en ellos ya está en el cálculo.</p>
        <p>La flecha es la elástica, con la sección entera. En Comprobación va con la losa fisurada y a largo plazo, que es la que se limita.</p>
      </ComoSeLee>
    </>
  );

  const cuadro = d.diagnosticos ? (
    <p className="msj fail">{d.diagnosticos.map((x) => x.mensaje).join(" ")}</p>
  ) : !d.datos ? (
    <p className="nota">Buscando los esfuerzos de las escaleras…</p>
  ) : !todas.length ? (
    <Vacio titulo="Ninguna escalera calculada">Se dibujan en Modelo, con la herramienta Escalera.</Vacio>
  ) : (
    <Cuadro todas={todas} elegida={una?.id ?? null} onElegir={setSeleccion} />
  );

  return (
    <Disposicion
      paneles={pan}
      etiquetaHerramientas="Herramientas de Resultados"
      herramientas={herramientas}
      vista={zona}
      nav={{ titulo: "Navegador", contenido: <Situacion /> }}
      props={{ titulo: "Propiedades", contenido: propiedades }}
      dock={[
        { id: "cuadro", titulo: "Cuadro de escaleras", insignia: todas.length, contenido: cuadro },
        { id: "combinaciones", titulo: TITULO_COMBINACIONES, insignia: d.datos?.combinaciones.nombres.length, contenido: d.datos ? <TablaCombinaciones c={d.datos.combinaciones} /> : <p className="nota">…</p> },
      ]}
    />
  );
}

type Extremo = { v: number; donde: string; comb: string };
/** El mayor de un valor en todos los tramos de una escalera, con dónde está. */
function mayor(x: EscaleraResultado, de: (t: TramoEscalera) => { v: number; comb: string } | null, abs = false): Extremo | null {
  let r: Extremo | null = null;
  for (const p of x.pisos)
    for (const t of p.tramos) {
      const y = de(t);
      if (y && (!r || (abs ? Math.abs(y.v) > Math.abs(r.v) : y.v > r.v))) r = { v: y.v, comb: y.comb, donde: x.pisos.length > 1 ? `hasta ${p.a}` : t.nombre.toLowerCase() };
    }
  return r;
}

/** Una ligera (de madera o metálica) sólo carga: sus momentos son cosa de quien la fabrica. */
const deLigera = (x: EscaleraResultado): boolean => x.pisos.some((p) => esLigera(p.escalera));

function Resultado({ x }: { x: EscaleraResultado }) {
  const ligera = deLigera(x);
  const [abajo, arriba, flecha] = [mayor(x, (t) => t.Mpos), mayor(x, (t) => t.Mneg, true), mayor(x, (t) => t.flecha && { v: t.flecha.mm, comb: t.flecha.comb })];
  const cifra = (nombre: string, y: Extremo | null, unidad: string, tono?: Cifra["tono"]): Cifra[] => (y ? [{ nombre, valor: fmt(Math.abs(y.v), 1), unidad, pie: `${y.donde} · ${y.comb}`, ...(tono ? { tono } : {}) }] : []);
  return (
    <>
      {ligera && <p className="nota">Es ligera: aquí va lo que deja en sus apoyos. No se comprueba.</p>}
      {!ligera && <Cifras cifras={[...cifra("Momento abajo", abajo, "kN·m/m", "max"), ...(arriba && arriba.v < -0.05 ? cifra("Momento arriba", arriba, "kN·m/m", "min") : []), ...cifra("Flecha", flecha, "mm")]} />}
      {x.pisos.map((p, i) => {
        const dentro = <Piso p={p} />;
        // La primera, abierta; las que son iguales que ella se ven en la tabla
        return x.pisos.length === 1 ? <div key={p.a}>{dentro}</div> : i === 0 ? <Seccion key={p.a} titulo={`De ${p.de} a ${p.a}`}>{dentro}</Seccion> : <Plegado key={p.a} titulo={`De ${p.de} a ${p.a}`} valor={`${p.escalera.tabicas.join(" + ")} tabicas de ${fmt(100 * p.tabica, 1)}`}>{dentro}</Plegado>;
      })}
      {(x.murete.length > 0 || x.arranque) && (
        <Seccion titulo={x.pisos[0]!.escalera.rellano?.apoyo === "pies" ? "Al terreno y a los pies derechos" : "Al terreno y al murete"} valor="kN por metro">
          <table className="tb">
            <tbody>
              {x.arranque && <FilaApoyo nombre="Arranque, al terreno" v={x.arranque.max.v} comb={x.arranque.max.comb} />}
              {x.murete.map((m, i) => <FilaApoyo key={i} nombre={`${x.pisos[0]!.escalera.rellano?.apoyo === "pies" ? "Pies derechos" : "Pie del murete"}${x.murete.length > 1 ? ` ${i + 1}` : ""}, en ${m.pie}`} v={m.max.v} comb={m.max.comb} />)}
            </tbody>
          </table>
        </Seccion>
      )}
    </>
  );
}

function FilaApoyo({ nombre, v, comb }: { nombre: string; v: number; comb: string }) {
  return (
    <tr>
      <td>
        {nombre}
        <small>{comb}</small>
      </td>
      <td>{fmt(v, 1)}</td>
    </tr>
  );
}

const DE_APOYO: Record<string, string> = { arranque: "Arranque", llegada: "Llegada", rellano: "Rellano", "lado del rellano": "Lado del rellano" };

function Piso({ p }: { p: PisoResultado }) {
  return (
    <>
      {!esLigera(p.escalera) && <Momentos p={p} />}
      <table className="tb">
        <thead>
          <tr>
            <th>Apoyo</th>
            <th>kN/m</th>
          </tr>
        </thead>
        <tbody>
          {p.tramos.flatMap((t) => t.apoyos.map((a, i) => <FilaApoyo key={`${t.id}${i}`} nombre={`${DE_APOYO[a.nombre] ?? a.nombre}${a.nombre === "rellano" && p.tramos.length > 1 ? `, ${t.nombre.toLowerCase()}` : ""}`} v={a.v} comb={a.comb} />))}
        </tbody>
      </table>
    </>
  );
}

/** La sección desarrollada, con la envolvente de momentos debajo: los que traccionan la cara de abajo, hacia abajo. */
function Momentos({ p }: { p: PisoResultado }) {
  const s = seccionEscalera(p.escalera, p.alto);
  const tramos = p.tramos.filter((t) => t.x0 !== null);
  const cruza = p.tramos.find((t) => t.x0 === null);
  const [ml, mr] = [16, 16];
  const k = Math.min((W - ml - mr) / s.largo, 120 / (p.alto + 0.3));
  const ox = (W - s.largo * k) / 2;
  const X = (x: number) => ox + x * k;
  const Y = (z: number) => 8 + (p.alto - z) * k;
  const suelo = Y(0) + 10;
  const max = Math.max(1e-9, ...tramos.flatMap((t) => t.M.map((m) => m.max)));
  const min = Math.min(0, ...tramos.flatMap((t) => t.M.map((m) => m.min)));
  const alto = 74;
  const km = alto / (max - min);
  const y0 = suelo + 16 - min * km;
  const YM = (v: number) => y0 + v * km;
  const d = (ps: readonly P[]) => ruta(ps);
  const cierre = (ps: readonly P[]) => `${ruta(ps)}L${ps[ps.length - 1]![0].toFixed(1)} ${y0.toFixed(1)}L${ps[0]![0].toFixed(1)} ${y0.toFixed(1)}Z`;
  const apoyos = [...new Set(tramos.flatMap((t) => t.apoyos.flatMap((a) => (a.x === null ? [] : [Math.round(a.x * 1000) / 1000]))))];
  const H = y0 + max * km + 18;
  return (
    <Dibujo alto={Math.ceil(H)} nombre={`Momentos de la escalera de ${p.de} a ${p.a}`} pie={<>Momento por metro de ancho, kN·m/m: hacia abajo, el que tracciona la cara de abajo.{p.escalera.forma !== "recta" ? " La escalera, desarrollada." : ""}{cruza ? ` El rellano, de lado a lado: ${fmt(cruza.Mpos.v, 1)}.` : ""}</>}>
      <path className="cq-hormigon" d={`${d(s.hormigon.map((q): P => [X(q[0]), Y(q[1])]))}Z`} />
      {apoyos.map((x) => <line key={x} className="cq-eje" x1={X(x)} x2={X(x)} y1={8} y2={H - 14} />)}
      {tramos.map((t) => {
        const [M, m] = [t.M.map((q): P => [X(q.x), YM(q.max)]), t.M.map((q): P => [X(q.x), YM(q.min)])];
        const [a, b] = [t.M.reduce((u, q) => (q.max > u.max ? q : u)), t.M.reduce((u, q) => (q.min < u.min ? q : u))];
        return (
          <g key={t.id}>
            {b.min < -0.05 && <path d={cierre(m)} className="rs-area-min" />}
            <path d={cierre(M)} className="rs-area-max" />
            {b.min < -0.05 && <path d={d(m)} className="rs-linea-min" />}
            <path d={d(M)} className="rs-linea-max" />
            <text x={X(a.x)} y={YM(a.max) + 12} textAnchor="middle" className="rs-max">{fmt(t.Mpos.v, 1)}</text>
            {b.min < -0.05 * max && <text x={X(b.x)} y={YM(b.min) - 4} textAnchor="middle" className="rs-min">{fmt(t.Mneg.v, 1)}</text>}
          </g>
        );
      })}
      <line className="rs-cero" x1={X(0)} x2={X(s.largo)} y1={y0} y2={y0} />
    </Dibujo>
  );
}

function Cuadro({ todas, elegida, onElegir }: { todas: readonly EscaleraResultado[]; elegida: string | null; onElegir: (id: string) => void }) {
  return (
    <Seccion titulo="Escaleras" valor="por metro de ancho">
      <table className="tb" data-cuadro-escaleras="">
        <thead>
          <tr>
            <th>Escalera</th>
            <th className="txt">Tramo</th>
            <th>M abajo kN·m/m</th>
            <th>M arriba kN·m/m</th>
            <th>V kN/m</th>
            <th>Flecha mm</th>
            <th>Luz / flecha</th>
          </tr>
        </thead>
        <tbody>
          {todas.flatMap((x) =>
            x.pisos.flatMap((p) =>
              p.tramos.map((t) => (
                <tr key={`${x.id}${p.a}${t.id}`} className="clic" data-on={x.id === elegida} {...filaElegible(() => onElegir(x.id), x.id === elegida)}>
                  <td>
                    {x.id}
                    <small>
                      de {p.de} a {p.a} · {p.escalera.tabicas.join(" + ")} de {fmt(100 * p.tabica, 1)} cm
                    </small>
                  </td>
                  <td className="txt">{t.nombre}</td>
                  <td title={t.Mpos.comb}>{deLigera(x) ? "—" : fmt(t.Mpos.v, 1)}</td>
                  <td title={t.Mneg.comb}>{!deLigera(x) && t.Mneg.v < -0.05 ? fmt(t.Mneg.v, 1) : "—"}</td>
                  <td title={t.V.comb}>{fmt(t.V.v, 1)}</td>
                  <td title={t.flecha?.comb}>{t.flecha ? fmt(t.flecha.mm, 1) : "—"}</td>
                  <td>{t.flecha && t.flecha.mm > 0.01 ? fmt((1000 * t.flecha.luz) / t.flecha.mm, 0) : "—"}</td>
                </tr>
              )),
            ),
          )}
        </tbody>
      </table>
    </Seccion>
  );
}
