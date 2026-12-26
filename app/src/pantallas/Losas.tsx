/**
 * Resultados · Losas (la pantalla 3 de V1): uz, M11, M22, M12, V13 y V23 por planta (la escena
 * `vistaCampo` de A4). Con varias combinaciones, su envolvente en cada nudo, la máxima o la mínima
 * (UI-1: antes, la combinación de mayor |valor| de la planta, que no es la envolvente); con una, esa.
 * Un clic da el valor del punto interpolado como el mapa (la consulta `valor-punto`, no el color) y,
 * en una envolvente, el máximo y el mínimo de las combinaciones en él, cada uno con la suya; en
 * Propiedades, ese valor, los extremos y las flechas de `fem consultar flechas`; abajo, las
 * combinaciones. En uz, la flecha se lee hacia abajo y en positivo (UI-14).
 *
 * Desde I2, cada vista de planta pide el mapa de su planta; Propiedades enseña los datos de la planta
 * de la vista activa. Desde I4, un 3D enseña los mismos mapas sobre las losas en su sitio
 * (`isovalores3d`): los de la planta elegida en su cabecera (con su combinación y su escala, como en
 * la planta) o los de todas, con una escala común; en su cabecera, las losas, los muros o los dos, y
 * bajo el cursor, el valor del punto (`valor-lamina`, la misma interpolación que las bandas). Las
 * fuerzas de membrana F11, F22 y F12, desde I4 (en los muros, F22 es su axil vertical por metro).
 *
 * La escala de cada magnitud (`EscalaMapa`), en Propiedades: completa, sin picos o manual (mínimo,
 * máximo y paso); lo de fuera, rayado.
 */
import { useEffect, useState } from "react";
import type { Vec2 } from "../../../src/agente/render/escena.ts";
import type { EscalaMapa } from "../../../src/agente/render/isovalores.ts";
import { DECIMALES_CAMPO, propositoCampo, UNIDADES_CAMPO, type Campo, type Envolvente } from "../../../src/agente/render/resultados.ts";
import type { TerrenoLosa } from "../../../src/agente/terreno.ts";
import type { EleccionCombinaciones } from "../../../src/visor/sesion.ts";
import type { ValorPunto } from "../../../src/visor/datos.ts";
import type { SuperficiesMapa } from "../../../src/visor/isovalores3d.ts";
import { Chip, Desplegable, Disposicion, Segmentado, Separador } from "../armazon/Disposicion.tsx";
import { Situacion } from "../armazon/Situacion.tsx";
import { usePaneles } from "../armazon/paneles.ts";
import { IcLosas } from "../armazon/iconos.tsx";
import { Aviso, Cabecera, ComboCombinaciones, Equilibrio, Seccion, TablaCombinaciones, TITULO_COMBINACIONES, AvisoDesactualizado } from "../componentes/comunes.tsx";
import { escalaDe, SeccionEscala, type EscalaElegida } from "../componentes/escala.tsx";
import { BarraModos, OtrosModos } from "../espacios/BarraModos.tsx";
import { Cifras, ComoSeLee } from "./DibujosResultado.tsx";
import { useVisor } from "../contexto.ts";
import { fmt, mm, textoApp, coma } from "../fmt.ts";
import { sinObsoleto, usePedido } from "../sesion/usePedido.ts";
import { BarraVistas } from "../vistas/BarraVistas.tsx";
import { useVistas, vistasDe, type EstadoVista } from "../vistas/estado.ts";
import type { Marca } from "../vistas/vista2d.ts";
import { queCombinaciones, useSonda } from "../vistas/sonda.ts";
import { Fuente2D, Fuente3DModelo, FuenteEscena, planoAlzado, ZonaVistas, type SondaObjetivo } from "../vistas/Zona.tsx";
import { usePlantaConDatos } from "../vistas/plantaConDatos.ts";

type Punto = { p: Vec2; v: ValorPunto | null; planta: string; clave: string };

/** Un valor del mapa en texto: en uz, la flecha hacia abajo en positivo y lo que sube, con su flecha (UI-14). */
export function textoValor(campo: Campo, v: number, dec: number, unidad: string): string {
  if (campo !== "uz" || v === 0) return `${fmt(v, dec)} ${unidad}`;
  return v < 0 ? `↓ ${fmt(-v, dec)} ${unidad}` : `↑ ${fmt(v, dec)} ${unidad}`;
}

/** Las dos envolventes de un mapa, con su nombre: en uz, la flecha (la mínima) y lo que sube (la máxima). */
export const ENVOLVENTES = (campo: Campo): { id: Envolvente; nombre: string; title: string }[] =>
  campo === "uz"
    ? [
        { id: "min", nombre: "↓ Flecha", title: "En cada nudo, lo que más baja de todas las combinaciones (la envolvente mínima de uz)" },
        { id: "max", nombre: "↑ Hacia arriba", title: "En cada nudo, lo que más sube de todas las combinaciones (la envolvente máxima de uz)" },
      ]
    : campo === "sigma"
      ? [
          { id: "max", nombre: "Compresión", title: "En cada nudo, la mayor σ de todas las combinaciones (la envolvente máxima): la que se compara con la tensión admisible" },
          { id: "min", nombre: "Despegue", title: "En cada nudo, la menor σ de todas las combinaciones (la envolvente mínima): por debajo de 0, la losa despega" },
        ]
      : [
        { id: "max", nombre: "Máxima", title: "En cada nudo, el mayor valor de todas las combinaciones, con la suya" },
        { id: "min", nombre: "Mínima", title: "En cada nudo, el menor valor de todas las combinaciones, con la suya" },
      ];

/** El mapa de una planta en una vista: un clic da el valor del punto. */
function PlantaLosas({ planta, campo, eleccion, escala, envolvente, punto, onPunto, dec, unidad, malla }: { planta: string; campo: Campo; eleccion: EleccionCombinaciones; escala: EscalaMapa | undefined; envolvente: Envolvente; punto: Punto | null; onPunto: (p: Vec2, planta: string) => void; dec: number; unidad: string; malla?: boolean }) {
  const { proyecto } = useVisor();
  const d = usePedido(proyecto.cliente, { tipo: "losas", planta, campo, combinaciones: eleccion, envolvente, ...(escala ? { escala } : {}), ...(malla ? { malla } : {}) });
  const marcas: Marca[] = punto && punto.planta === planta ? [{ p: punto.p, texto: punto.v ? textoValor(campo, punto.v.valor, dec, unidad) : "sin mapa" }] : [];
  const aviso = proyecto.desactualizado ? <AvisoDesactualizado /> : d.diagnosticos ? <Aviso tono="fail">{d.diagnosticos.map((x) => x.mensaje).join(" ")}</Aviso> : !d.datos && d.cargando ? <Aviso>Suavizando los campos…</Aviso> : null;
  // VC5: al pasar, el valor del punto (el del clic, sin fijarlo), con las líneas de la sonda del 3D
  const sonda = async (o: { p: Vec2 }) => {
    const cliente = proyecto.cliente;
    if (!cliente) return null;
    const r = await sinObsoleto(cliente.pedir({ tipo: "valor-punto", planta, campo, combinaciones: eleccion, envolvente, x: o.p[0], y: o.p[1], ...(escala ? { escala } : {}) }));
    const v = r?.ok ? (r.valor as ValorPunto | null) : null;
    return v ? [textoValor(campo, v.valor, dec, v.unidad), `${v.losa} · ${planta} · ${v.comb}`] : r ? ["sin mapa"] : null;
  };
  return <Fuente2D escena={proyecto.desactualizado ? null : (d.datos?.escena ?? null)} marcas={marcas} eventos={{ clic: (p) => onPunto(p, planta) }} aviso={aviso} cargando={d.cargando} sonda={proyecto.desactualizado ? null : sonda} claveSonda={JSON.stringify([planta, campo, eleccion, escala, envolvente])} />;
}

/** El mapa en un 3D (I4): el de la planta de su cabecera, o los de todas; bajo el cursor, el valor del punto. */
export function TresDLosas({ planta, campo, eleccion, escala, envolvente, superficies, dec }: { planta: string | null; campo: Campo; eleccion: EleccionCombinaciones; escala: EscalaMapa | undefined; envolvente: Envolvente; superficies: SuperficiesMapa; dec: number }) {
  const { proyecto } = useVisor();
  const d = usePedido(proyecto.cliente, proyecto.desactualizado ? null : { tipo: "isovalores3d", campo, combinaciones: eleccion, planta, superficies, envolvente, ...(escala ? { escala } : {}) });
  const aviso = proyecto.desactualizado ? <AvisoDesactualizado /> : d.diagnosticos ? <Aviso tono="fail">{d.diagnosticos.map((x) => x.mensaje).join(" ")}</Aviso> : !d.datos && d.cargando ? <Aviso>{campo === "uz" || campo === "sigma" ? "Preparando el mapa…" : "Suavizando los campos…"}</Aviso> : null;
  const datos = proyecto.desactualizado ? null : d.datos;
  const cliente = proyecto.cliente;
  const comb = datos?.combinacion?.nombre;
  // En una envolvente (UI-1), la sonda da la de ese punto, con la combinación que manda en él
  const env = datos?.envolvente;
  const { alPasar, sonda } = useSonda(
    cliente && (comb || env)
      ? async (o) => {
          if (o.tipo !== "lamina") return null;
          const r = await cliente.pedir({ tipo: "valor-lamina", campo, combinaciones: eleccion, ...(env ? { envolvente: env } : { nombre: comb }), lamina: o.lamina, punto: o.p });
          const v = r.ok ? (r.valor as { valor: number; unidad: string; objeto: string; planta: string; comb: string } | null) : null;
          return v ? [textoValor(campo, v.valor, dec, v.unidad), `${v.objeto} · ${v.planta} · ${v.comb}`] : ["sin mapa"];
        }
      : null,
    JSON.stringify([planta, campo, eleccion, escala, superficies, comb, env]),
  );
  return <Fuente3DModelo resultados={{ isovalores: datos, leyenda: datos, aviso, cargando: d.cargando, alPasar, sonda }} />;
}

/** En un mapa de envolvente, el máximo y el mínimo de las combinaciones en el punto clicado, cada uno con la suya (UI-1). */
function EnvolventePunto({ env, campo, dec, unidad }: { env: NonNullable<ValorPunto["envolvente"]>; campo: Campo; dec: number; unidad: string }) {
  return (
    <div className="mt-1.5">
      {(["max", "min"] as const).map((k) => (
        <div key={k} className="fila" style={{ padding: 0 }}>
          <span>{campo === "uz" ? (k === "min" ? "Lo que más baja" : env.max.valor > 0 ? "Lo que más sube" : "Lo que menos baja") : k === "max" ? "Máximo" : "Mínimo"} en el punto</span>
          <span className="v" data-envolvente-punto={k}>
            {textoValor(campo, env[k].valor, dec, unidad)} <small>{env[k].comb}</small>
          </span>
        </div>
      ))}
    </div>
  );
}

const SUPERFICIES: { id: SuperficiesMapa; nombre: string; title: string }[] = [
  { id: "losas", nombre: "Losas", title: "Las losas: con una planta, su mapa en planta" },
  { id: "muros", nombre: "Muros", title: "Los muros, en sus ejes (1 a lo largo, 2 hacia arriba, 3 a su derecha)" },
  { id: "todas", nombre: "Losas y muros", title: "Las losas y los muros, con una escala común" },
];

/** R-21: los decimales, los del extremo rotulado en el mapa (`DECIMALES_CAMPO`), para que digan el mismo número. */
const CAMPOS: { id: Campo; nombre: string; dec: number }[] = (
  [
    ["uz", "uz"],
    ["m11", "M11"],
    ["m22", "M22"],
    ["m12", "M12"],
    ["v13", "V13"],
    ["v23", "V23"],
    ["f11", "F11"],
    ["f22", "F22"],
    ["f12", "F12"],
    ["sigma", "σ terreno"],
  ] as const
).map(([id, nombre]) => ({ id, nombre, dec: DECIMALES_CAMPO[id] }));

/** Qué es cada campo, en una línea (la cabecera de Propiedades). */
const QUE_CAMPO: Record<Campo, string> = {
  uz: "Flecha: lo que baja la losa",
  m11: "Momento en la dirección 1 de la losa",
  m22: "Momento en la dirección 2 de la losa",
  m12: "Momento torsor de la losa",
  v13: "Cortante en la dirección 1",
  v23: "Cortante en la dirección 2",
  f11: "Fuerza en el plano de la losa, en la dirección 1",
  f22: "Fuerza en el plano de la losa, en la dirección 2",
  f12: "Rasante en el plano de la losa",
  sigma: "Presión sobre el terreno",
};

/** LC2: una distorsión angular como se lee, «1/850». */
const textoDistorsion = (v: number): string => (v > 0 ? `1/${fmt(Math.round(1 / v), 0)}` : "0");

/** LC2: lo de cada losa de cimentación de la planta en las combinaciones del mapa (`fem consultar terreno`). */
function TerrenoPlanta({ t, combinaciones }: { t: readonly TerrenoLosa[]; combinaciones: string }) {
  return (
    <Seccion titulo="Terreno" valor={combinaciones}>
      {t.map((x) => (
        <div key={x.losa} className="px-3.5 py-2" data-terreno={x.losa}>
          <div className="mono text-[11px] text-text-muted">
            {x.losa} · k = {fmt(x.balasto, 0)} kN/m³ · {fmt(x.area, 1)} m²
          </div>
          <table className="tb">
            <tbody>
              <tr>
                <td>σ máxima</td>
                <td data-sigma-max={x.sigmaMax.v}>
                  {fmt(x.sigmaMax.v, 1)} kN/m²<small>{x.sigmaMax.comb}</small>
                </td>
              </tr>
              {x.tensionAdmisible !== undefined && (
                <tr>
                  <td>admisible</td>
                  <td className={x.sigmaMax.v > x.tensionAdmisible ? "text-state-fail" : undefined}>
                    {fmt(x.tensionAdmisible, 1)} kN/m²<small>{x.sigmaMax.v > x.tensionAdmisible ? "la pasa" : `${fmt((100 * x.sigmaMax.v) / x.tensionAdmisible, 0)} %`}</small>
                  </td>
                </tr>
              )}
              {x.zapata && (
                <tr data-peso-zapata={x.zapata.peso}>
                  <td>+ peso de la zapata y sus tierras</td>
                  <td>
                    {fmt(x.zapata.peso, 1)} kN/m²<small>no está en σ</small>
                  </td>
                </tr>
              )}
              <tr>
                <td>σ mínima</td>
                <td className={x.sigmaMin.v < 0 ? "text-state-warn" : undefined}>
                  {fmt(x.sigmaMin.v, 1)} kN/m²<small>{x.sigmaMin.comb}</small>
                </td>
              </tr>
              <tr>
                <td>asiento máximo</td>
                <td>
                  {mm(x.asientoMax.v)} mm<small>{x.asientoMax.comb}</small>
                </td>
              </tr>
              {x.distorsion && (
                <tr>
                  <td>distorsión angular</td>
                  <td>
                    {textoDistorsion(x.distorsion.v)}
                    <small>
                      {x.distorsion.entre.join("–")} · {x.distorsion.comb}
                    </small>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {x.zapata && (
            <p className="nota" data-zapata-sin-peso={x.losa}>
              Es la zapata de {x.zapata.pilar}, que en el cálculo va sin peso: σ es lo que le llega del edificio. Para compararla con la admisible, súmele {fmt(x.zapata.peso, 1)} kN/m² (su peso y el de sus tierras). La ficha de {x.zapata.pilar} en Comprobación ya lo lleva.
            </p>
          )}
          {x.despegue ? (
            <p className="msj warn" data-despegue={x.losa}>
              Despega {fmt(x.despegue.area, 1)} m² (el {fmt(100 * x.despegue.fraccion, 1)} % de la losa) en {x.despegue.comb}. El cálculo es lineal y sus muelles trabajan a tracción, que el terreno no da: ahí los resultados no valen. Revise el canto, las cargas o el balasto.
            </p>
          ) : (
            <p className="nota">No despega en ninguna combinación.</p>
          )}
        </div>
      ))}
      <p className="nota">σ = k·asiento, positiva en compresión. Distorsión angular: la mayor diferencia de asiento entre dos pilares que arrancan en la losa, entre su distancia.</p>
    </Seccion>
  );
}

export function ModoLosas() {
  const { proyecto, planta } = useVisor();
  const pan = usePaneles("resultados:losas", { nav: false, props: true, pestana: "combinaciones" });
  const vistas = useVistas();
  // El mapa se ve en planta y en 3D: si no hay ninguna, la vista activa pasa a ser una planta
  const sinPlanta = !vistas.vistas.slice(0, vistasDe(vistas.disposicion)).some((v) => v.tipo === "planta" || v.tipo === "3d");
  useEffect(() => {
    if (sinPlanta) vistas.irATipo("planta");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sólo al entrar
  }, []);
  const e = proyecto.estado!;
  const [elegido, setCampo] = useState<Campo>("uz");
  // LC2: σ del terreno, sólo con losas de cimentación
  const conTerreno = (e.cimentacion ?? []).length > 0;
  const campos = conTerreno ? CAMPOS : CAMPOS.filter((c) => c.id !== "sigma");
  const campo: Campo = elegido === "sigma" && !conTerreno ? "uz" : elegido;
  const [elDesp, setElDesp] = useState<EleccionCombinaciones>({ tipo: "defecto" });
  const [elEsf, setElEsf] = useState<EleccionCombinaciones>({ tipo: "defecto" });
  const [elTer, setElTer] = useState<EleccionCombinaciones>({ tipo: "defecto" });
  const [punto, setPunto] = useState<Punto | null>(null);
  const [escalas, setEscalas] = useState<Partial<Record<Campo, EscalaElegida>>>({});
  const [envolventes, setEnvolventes] = useState<Partial<Record<Campo, Envolvente>>>({});
  const [superficies, setSuperficies] = useState<SuperficiesMapa>("losas");
  const elegida = escalas[campo] ?? { modo: "completa" };
  const escala = escalaDe(elegida);
  // Por defecto, la flecha en uz y la máxima en lo demás (UI-1)
  const envolvente: Envolvente = envolventes[campo] ?? (campo === "uz" ? "min" : "max");
  const eleccion = campo === "uz" ? elDesp : campo === "sigma" ? elTer : elEsf;
  const setEleccion = campo === "uz" ? setElDesp : campo === "sigma" ? setElTer : setElEsf;
  const dec = CAMPOS.find((c) => c.id === campo)!.dec;
  const d = usePedido(proyecto.cliente, planta ? { tipo: "losas", planta, campo, combinaciones: eleccion, envolvente, ...(escala ? { escala } : {}) } : null);
  const x = d.datos;
  // La envolvente sólo cuenta con varias combinaciones (la de por defecto o la de una situación)
  const varias = x ? x.combinaciones.nombres.length > 1 : eleccion.tipo === "defecto" || eleccion.tipo === "situaciones";
  const clave = JSON.stringify([planta, campo, eleccion, envolvente, proyecto.version]);
  // Con uz en pantalla, el worker adelanta el SPR de la planta: M11, M22… salen luego sin esperarlo
  const listo = !!x && !d.cargando;
  useEffect(() => {
    if (listo && planta && proyecto.cliente) void proyecto.cliente.pedir({ tipo: "precalentar", planta }).catch(() => {});
  }, [listo, planta, proyecto.cliente]);
  // El punto es de la planta activa (un clic en una vista la activa)
  const puntoValido = punto && punto.clave === clave && punto.planta === planta ? punto : null;
  /** La planta no tiene losas: ni mapa ni punto que leer (las flechas de los paños, sí). */
  usePlantaConDatos(x?.plantasConLosas);
  const sinLosas = !!x && !!planta && !x.plantasConLosas.includes(planta);
  const claveDe = (pl: string) => JSON.stringify([pl, campo, eleccion, envolvente, proyecto.version]);

  const clic = async (p: Vec2, pl: string) => {
    if (!proyecto.cliente) return;
    // C-12: con el cliente cerrado por una edición, el clic no hace nada (sin rechazo en la consola)
    const r = await sinObsoleto(proyecto.cliente.pedir({ tipo: "valor-punto", planta: pl, campo, combinaciones: eleccion, envolvente, x: p[0], y: p[1], ...(escala ? { escala } : {}) }));
    if (!r) return;
    setPunto({ p, v: r.ok ? (r.valor as ValorPunto | null) : null, planta: pl, clave: claveDe(pl) });
  };

  const unidad = UNIDADES_CAMPO[campo];
  // VC5: en el alzado, el valor de la lámina de muro bajo el cursor (la consulta de la sonda del 3D), en la combinación o la envolvente del mapa
  const sondaMuro: SondaObjetivo = async (o, esc) => {
    const cliente = proyecto.cliente;
    const m = esc?.mapa;
    if (!cliente || o.tipo !== "lamina" || !m) return null;
    const r = await sinObsoleto(cliente.pedir({ tipo: "valor-lamina", campo, combinaciones: eleccion, ...(m.envolvente ? { envolvente: m.envolvente } : { nombre: m.combinacion ?? "" }), lamina: o.lamina, punto: o.p }));
    const v = r?.ok ? (r.valor as { valor: number; unidad: string; objeto: string; planta: string; comb: string } | null) : null;
    return v ? [textoValor(campo, v.valor, dec, v.unidad), `${v.objeto} · ${v.planta} · ${v.comb}`] : r ? ["sin mapa"] : null;
  };
  const resumenComb = queCombinaciones(x ? { descripcion: x.combinaciones.descripcion, n: x.combinaciones.nombres.length } : undefined, x?.dibujada?.nombre);
  /** La envolvente, dicha: en uz, la de la flecha o la de lo que sube. */
  const textoEnv = campo === "uz" ? (envolvente === "min" ? "envolvente de la flecha" : "envolvente hacia arriba") : envolvente === "max" ? "envolvente máxima" : "envolvente mínima";
  /** Lo que se dibuja, en corto: la envolvente o la combinación. */
  const dibujado = x?.envolvente ? textoEnv : (x?.dibujada?.nombre ?? "—");

  const nombreCampo = CAMPOS.find((c) => c.id === campo)!.nombre;
  const herramientas = (
    <>
      {/* Los modos, siempre en el mismo sitio (UI-51); detrás, lo de cada modo */}
      <BarraModos />
      <Separador />
      <ComboCombinaciones estado={e} valor={eleccion} onCambio={setEleccion} proposito={propositoCampo(campo)} />
      {varias && <Segmentado plegable etiqueta="Envolvente" opciones={ENVOLVENTES(campo)} valor={envolvente} onCambio={(v) => setEnvolventes((m) => ({ ...m, [campo]: v }))} />}
      <Separador />
      <Segmentado plegable etiqueta="Magnitud" opciones={campos.map((c) => ({ id: c.id, nombre: c.nombre, ...(c.id === "sigma" ? { title: "La tensión en el terreno bajo las losas de cimentación, σ = k·asiento (positiva en compresión); lo que despega, rayado" } : {}) }))} valor={campo} onCambio={setCampo} />
      <Separador />
      <BarraVistas />
    </>
  );
  const vista = (
    <ZonaVistas
      fuentes={{
        dibuja: "El mapa",
        planta: (v) => (v.planta ? <PlantaLosas planta={v.planta} campo={campo} eleccion={eleccion} escala={escala} envolvente={envolvente} punto={punto && punto.clave === claveDe(v.planta) ? punto : null} onPunto={(p, pl) => void clic(p, pl)} dec={dec} unidad={unidad} malla={!!v.malla} /> : null),
        malla: true,
        cabeceraPlanta: (v, i) => (
          <>
          <Chip acento title={v.planta === planta ? `${x?.envolvente ? resumenComb : coma(x?.dibujada?.etiqueta ?? "")}${d.ms !== null ? ` · ${fmt(d.ms, 0)} ms` : ""}` : undefined}>
            {nombreCampo} · {unidad}
            {elegida.modo !== "completa" && ` · ${elegida.modo === "sin-picos" ? "sin picos" : "escala manual"}`}
            {v.planta === planta && x?.combinaciones.sismo && <span title="Con el sismo del programa, cada valor por separado: no es un estado simultáneo"> · ± sismo</span>}
            {v.planta === planta && (
              <>
                {" · "}
                <span className={x?.envolvente ? undefined : "mono"}>{dibujado}</span>
              </>
            )}
          </Chip>
          {/* UI-24: en una planta sin losas, a cuáles ir (como en Armado) */}
          {v.planta && x && !x.plantasConLosas.length && <OtrosModos falta="La obra no tiene losas" />}
          {v.planta && x && x.plantasConLosas.length > 0 && !x.plantasConLosas.includes(v.planta) && (
            <>
              <Chip>Sin losas aquí</Chip>
              {x.plantasConLosas.slice(0, 4).map((p) => (
                <button key={p} type="button" className="chip" data-acento onClick={() => vistas.poner(i, { planta: p })}>
                  Ir a {p}
                </button>
              ))}
            </>
          )}
          </>
        ),
        tresD: (v) => <TresDLosas planta={v.planta} campo={campo} eleccion={eleccion} escala={escala} envolvente={envolvente} superficies={superficies} dec={dec} />,
        // VC4: en el alzado, el mapa de los muros del plano (el de las losas, en la planta y el 3D)
        alzado: (v: EstadoVista) => <FuenteEscena fuente={v.eje ? { tipo: "alzado", plano: planoAlzado(v.eje, v), muros: { campo, combinaciones: eleccion, envolvente, ...(escala ? { escala } : {}) } } : null} elegibles={["muro"]} sonda={sondaMuro} />,
        cabeceraAlzado: () => (
          <Chip acento title={resumenComb}>
            {nombreCampo} · {unidad} · muros del plano
            {varias && ` · ${textoEnv}`}
            {!varias && eleccion.tipo === "combinacion" && ` · ${eleccion.nombre}`}
          </Chip>
        ),
        cabecera3D: () => (
          <>
            <Desplegable etiqueta="Superficies del mapa" valor={superficies} onCambio={setSuperficies} opciones={SUPERFICIES} />
            <Chip acento title={resumenComb}>
              {nombreCampo} · {unidad}
              {varias && ` · ${textoEnv}`}
              {/* UI-23: la combinación también en el 3D */}
              {!varias && eleccion.tipo === "combinacion" && ` · ${eleccion.nombre}`}
              {superficies !== "losas" && ` · ${SUPERFICIES.find((x) => x.id === superficies)!.nombre.toLowerCase()}`}
              {elegida.modo !== "completa" && ` · ${elegida.modo === "sin-picos" ? "sin picos" : "escala manual"}`}
            </Chip>
          </>
        ),
      }}
    />
  );

  const propiedades = (
    <>
      <Cabecera
        icono={IcLosas}
        tipo={`Losas · ${planta ?? "—"}`}
        titulo={`${CAMPOS.find((c) => c.id === campo)!.nombre} · ${unidad}`}
        detalle={
          x && !sinLosas ? (
            x.envolvente ? (
              <>
                {QUE_CAMPO[campo]}. La <b className="font-medium">{textoEnv}</b> de {x.combinaciones.nombres.length} combinaciones de {x.combinaciones.descripcion}.
              </>
            ) : (
              <>
                {QUE_CAMPO[campo]}. En <b className="mono font-medium">{x.dibujada?.nombre ?? "—"}</b>.
              </>
            )
          ) : (
            QUE_CAMPO[campo]
          )
        }
      />
      {/* UI-23: lo de este panel es de la planta; el 3D puede estar enseñando los muros o todas las plantas */}
      {superficies !== "losas" && vistas.vistas[vistas.activa]?.tipo === "3d" && (
        <p className="nota">El 3D dibuja {SUPERFICIES.find((y) => y.id === superficies)!.nombre.toLowerCase()}; lo de aquí abajo es de las losas de {planta ?? "la planta"}.</p>
      )}
      {sinLosas && <p className="nota">{x!.plantasConLosas.length ? `${planta} no tiene losas: elija arriba otra planta.` : "La obra no tiene losas. Elija otra consulta en la barra."}</p>}
      {/* Los extremos del mapa, primero: un clic marca su punto (los de la planta; el 3D de todas rotula los de todo el edificio) */}
      {x && !sinLosas && (x.escena.extremos.length ? (
        <Cifras
          cifras={x.escena.extremos.map((ex) => ({
            nombre: ex.que,
            valor: textoValor(campo, ex.valor, dec, "").trimEnd(),
            unidad: ex.unidad,
            dato: { "data-extremo": ex.valor },
            pie: [ex.objeto, ex.comb].filter(Boolean).join(" · "),
            pista: ex.punto ? `Marcar el punto: (${fmt(ex.punto[0], 2)}; ${fmt(ex.punto[1], 2)}) m` : undefined,
            ...(ex.punto ? { alPulsar: () => setPunto({ p: ex.punto!, v: { valor: ex.valor, unidad: ex.unidad, losa: ex.objeto ?? "", lamina: -1, comb: ex.comb ?? "" }, planta: planta!, clave }) } : {}),
          }))}
        />
      ) : (
        <p className="nota">{textoApp(x.escena.notas.join(" "))}</p>
      ))}
        {/* Sin losas en la planta no hay mapa en el que hacer clic */}
        {!sinLosas && <Seccion titulo="Valor en el punto">
          {puntoValido ? (
            puntoValido.v ? (
              <div className="px-3.5 py-2">
                <div className="mono text-[11px] text-text-muted">
                  {puntoValido.v.losa} · ({fmt(puntoValido.p[0], 2)}; {fmt(puntoValido.p[1], 2)}) m
                </div>
                <div className="mono text-[18px] font-medium" data-valor-punto={puntoValido.v.valor}>
                  {textoValor(campo, puntoValido.v.valor, dec, unidad)}
                </div>
                {puntoValido.v.otros && (
                  <div className="mono text-[12px] text-state-warn">
                    salto: también {puntoValido.v.otros.map((o) => fmt(o, dec)).join(" · ")} {unidad}
                  </div>
                )}
                <div className="text-[11px] text-text-secondary">
                  {puntoValido.v.comb} · {puntoValido.v.lamina >= 0 ? (puntoValido.v.envolvente ? "la que manda en el punto" : "interpolado entre los nudos del elemento") : "el extremo rotulado"}
                  {puntoValido.v.otros ? ". En el borde de dos regiones (pliegue, ábaco) el campo salta y no se promedia." : ""}
                </div>
                {puntoValido.v.envolvente && <EnvolventePunto env={puntoValido.v.envolvente} campo={campo} dec={dec} unidad={unidad} />}
              </div>
            ) : (
              <p className="nota">Fuera de las losas, o en una lámina sin mapa (las rígidas de las huellas de los pilares).</p>
            )
          ) : (
            <p className="nota">Clic en el mapa para leer el valor de un punto.</p>
          )}
        </Seccion>}
        {x && (
          <>
            {campo === "sigma" && x.terreno && x.terreno.length > 0 && <TerrenoPlanta t={x.terreno} combinaciones={x.combinaciones.descripcion} />}
            {/* R-34: las flechas, sólo con uz (con M11 o V13 empujaban lo que se lee) */}
            {campo === "uz" && (!sinLosas || x.flechas.length > 0) && (
            <Seccion titulo="Flechas" valor={x.combinacionesFlechas.descripcion}>
              {x.flechas.length ? (
                <table className="tb">
                  <thead>
                    <tr>
                      <th>Losa</th>
                      <th>Máxima mm</th>
                      <th>Relativa mm</th>
                    </tr>
                  </thead>
                  <tbody>
                    {x.flechas.map((f) => (
                      <tr key={f.id}>
                        <td>
                          {f.id}
                          <small className="txt">{f.tipo === "pano" ? "Unidireccional" : "Losa"}</small>
                        </td>
                        <td>
                          {mm(f.maxima.v)}
                          <small>{f.maxima.comb}</small>
                        </td>
                        <td>
                          {f.relativa ? mm(f.relativa.v) : "—"}
                          <small>{f.relativa ? `${f.relativa.comb}${f.relativa.pilares ? ` · ${f.relativa.pilares.join(", ")}` : ""}` : ""}</small>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="nota">La planta no tiene forjados.</p>
              )}
              <p className="nota">Hacia abajo, positivas. Relativa: a las esquinas de su recuadro de pilares (losas) o a los extremos del vano (unidireccionales).</p>
            </Seccion>
            )}
          </>
        )}
        {!sinLosas && <SeccionEscala
          key={campo}
          mapa={x?.escena.mapa}
          unidad={unidad}
          elegida={elegida}
          onCambio={(e) => setEscalas((m) => ({ ...m, [campo]: e }))}
        />}
        {!sinLosas && (
          <ComoSeLee>
            <p>{campo === "sigma" ? "σ = k·asiento, con el balasto k de cada losa: positiva comprime el terreno y, donde es negativa, la losa despega (rayado). Por defecto, en la ELS característica, que es la de la tensión admisible." : campo === "uz" ? "Lo que baja o sube cada punto. Hacia abajo, positivo." : "En los ejes de cada losa, suavizado entre elementos."} El mapa no degrada los colores: cada banda va de un número a otro.</p>
            {x?.combinaciones.sismo && (
              <p data-aviso="sismo-no-simultaneo">
                Con el sismo del programa, cada valor sale de combinar los modos en esa variable y en ese punto, con el signo del modo dominante: el mapa es la envolvente de {CAMPOS.find((c) => c.id === campo)!.nombre}, no un estado de la losa, y los valores de dos puntos o de dos magnitudes no son simultáneos. El armado (Wood–Armer) prueba los signos del sismo de mx, my y mxy por separado y se queda con el peor.
              </p>
            )}
          </ComoSeLee>
        )}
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
      dock={[{ id: "combinaciones", titulo: TITULO_COMBINACIONES, insignia: x?.combinaciones.nombres.length, contenido: x ? <TablaCombinaciones c={x.combinaciones} resaltar={x.dibujada?.nombre} /> : <p className="nota">…</p> }]}
    />
  );
}
