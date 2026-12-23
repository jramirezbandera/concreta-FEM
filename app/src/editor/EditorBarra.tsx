/**
 * El editor que se abre al pinchar una barra o unos cercos en el despiece de un pórtico (§8.55): qué
 * armadura es, su número y su diámetro (o su Ø, su separación y sus ramas) y en qué vanos va. Se guarda
 * solo, como el formulario, y lo escrito queda fijado.
 *
 * El refuerzo de una zona se escribe como se dibuja: las barras que van además de las corridas, con el
 * diámetro que sea (CO2-m, §8.57), y debajo, el total. La superior de un apoyo que va entera, sin las
 * corridas (la que propone el programa con otro diámetro), se puede pasar a refuerzo.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { sumarBarras, textoBarras, type ArmadoVanoViga, type BarrasCara } from "../../../src/comprobaciones/armado.ts";
import type { OrigenBarra } from "../../../src/comprobaciones/despieceVigas.ts";
import { esFija } from "../../../src/comprobaciones/fijas.ts";
import type { VanoPortico } from "../../../src/comprobaciones/porticos.ts";
import { gruposArmado, type DestinoVano, type GrupoArmado } from "../../../src/editor/armadoBarras.ts";
import { fmt } from "../fmt.ts";
import { Candado, CampoBarras, useBorrador } from "./FormArmado.tsx";

/** Lo que se ha pinchado. */
export interface BarraElegida {
  /** De qué armaduras sale (los vanos que cruza, los dos lados de un apoyo). */
  origen: readonly OrigenBarra[];
  /** El vano en el que se ha pinchado. */
  clave: string;
  /** Dónde se abre, px del dibujo. */
  x: number;
  y: number;
  /** El editor va por encima del punto. */
  arriba: boolean;
}

export interface EstadoEditor {
  texto: string;
  tono: "ok" | "fail" | "neu" | "warn";
  aprovechamiento: number | null;
}

const ANCHO = 292;
const DE_ZONA = /Inicio$|Fin$/;
const enFrase = (t: string) => `${t[0]!.toLowerCase()}${t.slice(1)}`;

export function EditorBarra({
  barra,
  vanos,
  apoyos,
  armados,
  estado,
  ancho,
  onEscribir,
  onFijar,
  onCerrar,
  pie,
}: {
  barra: BarraElegida;
  vanos: readonly VanoPortico[];
  /** El nombre de cada apoyo del pórtico. */
  apoyos: readonly { objeto: string }[];
  armados: Readonly<Record<string, Partial<ArmadoVanoViga> | null | undefined>>;
  estado?: EstadoEditor | undefined;
  /** Hasta dónde llega el dibujo, px. */
  ancho: number;
  /** Escribe la armadura en esos vanos (null, la quita) y da lo que no vale. */
  onEscribir: (destinos: readonly DestinoVano[], valor: object | null, que: string) => string | null;
  onFijar: (destinos: readonly DestinoVano[], si: boolean) => void;
  onCerrar: () => void;
  /** Algo más que elegir, debajo de todo (en un plano: también en los pórticos iguales). */
  pie?: ReactNode;
}) {
  const caja = useRef<HTMLDivElement>(null);
  const [solo, setSolo] = useState(false);
  const primero = barra.origen.find((o) => o.clave === barra.clave) ?? barra.origen[0]!;
  const { ruta } = primero;
  const vano = vanos.find((v) => v.clave === primero.clave);
  // A los dos lados de un apoyo, sólo si es lo mismo en los dos (un refuerzo, o la superior entera)
  const origen = useMemo(() => barra.origen.filter((o) => o.ruta.startsWith("refuerzo") === ruta.startsWith("refuerzo")), [barra.origen, ruta]);
  const varios = origen.length > 1;
  const destinos = useMemo<DestinoVano[]>(() => (solo ? [primero] : origen).map((o) => ({ clave: o.clave, ruta: o.ruta, viga: vanos.find((v) => v.clave === o.clave)!.viga })), [solo, origen, primero, vanos]);
  /** El apoyo de una zona («refuerzoInicio»): el de ese lado de su viga. */
  const apoyoDeZona = (r: string) => (!vano || !DE_ZONA.test(r) ? null : (vano.apoyos[(r.endsWith("Inicio") ? 0 : 1) ^ (vano.invertida ? 1 : 0)] ?? null));
  const apoyoDe = (r: string) => {
    const i = apoyoDeZona(r);
    return i === null ? null : apoyos[i]!.objeto;
  };
  const lado = apoyoDe(ruta);
  const enApoyo = lado ? ` sobre ${lado}` : "";
  const titulo =
    ruta === "inferior" ? "Inferior"
    : ruta === "refuerzoInferior" ? "Refuerzo inferior"
    : ruta === "superior" ? "Superior corrida"
    : ruta === "piel" ? "De piel"
    : ruta === "cercos" ? "Cercos"
    : ruta.startsWith("cercos") ? `Cercos ${lado ? `junto a ${lado}` : "en la punta"}`
    : `${ruta.startsWith("refuerzo") ? "Refuerzo superior" : "Superior"}${enApoyo || " en la punta"}`;
  const armado = armados[primero.clave] as ArmadoVanoViga | null | undefined;
  const grupos = useMemo<GrupoArmado[]>(() => gruposArmado({ tipo: "vigas" }).filter((g) => g.ruta === ruta), [ruta]);
  const g = grupos[0]!;
  const suyo = armado?.[ruta as keyof ArmadoVanoViga] as object | undefined;
  const zona = DE_ZONA.test(ruta);
  /** Un refuerzo, que se suma a las corridas de su cara. */
  const esRefuerzo = ruta.startsWith("refuerzo");
  /** La superior entera de un apoyo: las corridas no llegan a él. */
  const esEntera = zona && ruta.startsWith("superior");
  const aqui = suyo as BarrasCara | undefined;
  const corridas = esRefuerzo || esEntera ? (ruta === "refuerzoInferior" ? armado?.inferior : armado?.superior) : undefined;
  const { borrador, cambiar, confirmar, error } = useBorrador({
    de: `${primero.clave}:${ruta}`,
    armado: suyo ? { [ruta]: suyo } : undefined,
    grupos,
    guardar: (nuevo) => onEscribir(destinos, (nuevo[ruta] as object | undefined) ?? null, enFrase(titulo)),
  });
  // El primer campo, con el foco: se escribe el número sin más clics
  useEffect(() => {
    const campo = caja.current?.querySelector<HTMLElement>("input, select");
    campo?.focus({ preventScroll: true });
    if (campo instanceof HTMLInputElement) campo.select();
    // En una pantalla baja se abre por debajo de lo visible: el panel baja hasta él
    caja.current?.scrollIntoView?.({ block: "nearest" });
  }, [barra]);
  /** El refuerzo del otro lado del apoyo, si es del mismo diámetro: lo común pasa sobre él y lo de más se queda en su lado. */
  const alOtroLado = (() => {
    const i = esRefuerzo ? apoyoDeZona(ruta) : null;
    const w = i === null ? undefined : vanos.find((v) => v !== vano && v.apoyos.includes(i));
    const z = w && armados[w.clave]?.[(w.apoyos[0] === i) !== w.invertida ? "refuerzoInicio" : "refuerzoFin"];
    return z && z.diametro === aqui?.diametro ? z.n : 0;
  })();
  const pasan = (k: number) => `${k} ${k === 1 ? "pasa" : "pasan"}`;
  const nota = !corridas ? null : esEntera ? (
    <>Son todas las que hay{enApoyo}: las corridas ({textoBarras(corridas)}) se cortan antes de llegar.</>
  ) : !aqui ? (
    <>Sin refuerzo: sólo las corridas, {textoBarras(corridas)}.</>
  ) : (
    <>
      {/* La cuenta, a la vista: lo que se escribe, lo que ya hay y lo que se comprueba */}
      Con las corridas: <b>{textoBarras(sumarBarras(corridas, aqui))}</b>{enApoyo || (ruta === "refuerzoInferior" ? " en el centro del vano" : "")}.
      {alOtroLado > 0 && aqui.n > alOtroLado ? ` ${pasan(alOtroLado)} al otro lado del apoyo y ${aqui.n - alOtroLado} ${aqui.n - alOtroLado === 1 ? "es" : "son"} sólo de éste.` : ""}
    </>
  );
  const n = destinos.length;
  return (
    <div
      ref={caja}
      className="editor-barra"
      role="dialog"
      aria-label={titulo}
      data-editor-barra={ruta}
      style={{ left: Math.min(Math.max(barra.x - ANCHO / 2, 6), Math.max(ancho - ANCHO - 6, 6)), ...(barra.arriba ? { bottom: `calc(100% - ${barra.y}px)` } : { top: barra.y }), width: ANCHO }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onCerrar();
        } else if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") confirmar();
      }}
    >
      <header>
        <strong>{titulo}</strong>
        <small>{varios && !solo ? (zona ? "a los dos lados" : `${n} vanos`) : vano ? `${vano.viga} · vano ${vano.vano + 1}` : ""}</small>
        {estado && (
          <span className={`pill ${estado.tono}`} data-estado-barra>
            {estado.texto}
            {estado.aprovechamiento !== null ? ` · ${fmt(estado.aprovechamiento, 2)}` : ""}
          </span>
        )}
        <button type="button" className="editor-barra-cerrar" aria-label="Cerrar" title="Cerrar (Esc)" onClick={onCerrar}>
          <X size={14} aria-hidden />
        </button>
      </header>
      <div className="editor-barra-campos" onBlur={confirmar}>
        {g.campos.map((c) => (
          <label key={c.ruta}>
            <span>{c.etiqueta === "Ø" ? "Diámetro" : c.etiqueta === "barras" && esEntera ? "Barras en total" : c.etiqueta === "cada (mm)" ? "Cada, mm" : `${c.etiqueta[0]!.toUpperCase()}${c.etiqueta.slice(1)}`}</span>
            <CampoBarras c={c} nombre={`${titulo}: ${c.etiqueta}`} valor={borrador[c.ruta] ?? ""} onCambio={cambiar} />
          </label>
        ))}
        <Candado fijo={esFija(armado, ruta)} que={titulo} onCambio={(si) => onFijar(destinos, si)} />
      </div>
      {error && <p className="editor-barra-error">{error}</p>}
      {nota && <p>{nota}</p>}
      {(varios || ((zona || esRefuerzo) && suyo)) && (
        <footer>
          {varios && (
            <label>
              <input type="checkbox" checked={solo} onChange={(e) => setSolo(e.target.checked)} />
              {zona ? `Sólo en el lado de ${vano ? `${vano.viga}${vanos.filter((v) => v.viga === vano.viga).length > 1 ? `, vano ${vano.vano + 1}` : ""}` : "este vano"}` : `Sólo en el vano ${vano ? vano.vano + 1 : ""}${vanos.some((v) => v.viga !== vano?.viga) ? ` de ${vano?.viga}` : ""}`}
            </label>
          )}
          {esEntera && aqui && corridas && (
            <button
              type="button"
              className="enlace"
              title={`Las corridas siguen sobre el apoyo y éstas pasan a ser su refuerzo: ${textoBarras(sumarBarras(corridas, aqui))}. Después puede bajar el número`}
              onClick={() => {
                onEscribir(destinos.map((x) => ({ ...x, ruta: x.ruta.replace("superior", "refuerzo") })), aqui, `refuerzo superior${enApoyo}`);
                onCerrar();
              }}
            >
              Sumarlas a las corridas
            </button>
          )}
          {(zona || esRefuerzo) && suyo && (
            <button
              type="button"
              className="enlace"
              onClick={() => {
                onEscribir(destinos, null, enFrase(titulo));
                onCerrar();
              }}
              title={ruta.startsWith("cercos") ? "Quita los cercos propios de esta zona: lleva los del centro" : esRefuerzo ? "Quedan sólo las barras corridas" : "Quita la armadura propia del apoyo: lleva la corrida"}
            >
              {esRefuerzo ? "Quitar el refuerzo" : "Como en el centro"}
            </button>
          )}
        </footer>
      )}
      {pie && <footer>{pie}</footer>}
    </div>
  );
}
