/**
 * El editor que se abre al pinchar una barra o unos cercos en el despiece de un pórtico (§8.55): qué
 * armadura es, su número y su diámetro (o su Ø, su separación y sus ramas) y en qué vanos va. Se guarda
 * solo, como el formulario, y lo escrito queda fijado.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import type { ArmadoVanoViga, BarrasCara } from "../../../src/comprobaciones/armado.ts";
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
/** La corrida de la que se separa la armadura de una zona de apoyo. */
const corridaDe = (ruta: string): "superior" | "cercos" => (ruta.startsWith("cercos") ? "cercos" : "superior");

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
}) {
  const caja = useRef<HTMLDivElement>(null);
  const [solo, setSolo] = useState(false);
  const primero = barra.origen.find((o) => o.clave === barra.clave) ?? barra.origen[0]!;
  const { ruta } = primero;
  const vano = vanos.find((v) => v.clave === primero.clave);
  const varios = barra.origen.length > 1;
  const destinos = useMemo<DestinoVano[]>(() => (solo ? [primero] : barra.origen).map((o) => ({ clave: o.clave, ruta: o.ruta, viga: vanos.find((v) => v.clave === o.clave)!.viga })), [solo, barra.origen, primero, vanos]);
  /** El apoyo de una zona («superiorInicio»): el de ese lado de su viga. */
  const apoyoDe = (r: string) => {
    if (!vano || !DE_ZONA.test(r)) return null;
    const i = vano.apoyos[(r.endsWith("Inicio") ? 0 : 1) ^ (vano.invertida ? 1 : 0)];
    return i === null || i === undefined ? null : apoyos[i]!.objeto;
  };
  const lado = apoyoDe(ruta);
  const titulo = ruta === "inferior" ? "Inferior" : ruta === "superior" ? "Superior corrida" : ruta === "piel" ? "De piel" : ruta === "cercos" ? "Cercos" : ruta.startsWith("cercos") ? `Cercos ${lado ? `junto a ${lado}` : "en la punta"}` : `Superior ${lado ? `sobre ${lado}` : "en la punta"}`;
  const armado = armados[primero.clave] as ArmadoVanoViga | null | undefined;
  const grupos = useMemo<GrupoArmado[]>(() => gruposArmado({ tipo: "vigas" }).filter((g) => g.ruta === ruta), [ruta]);
  const g = grupos[0]!;
  const suyo = armado?.[ruta as keyof ArmadoVanoViga] as object | undefined;
  const { borrador, cambiar, confirmar, error } = useBorrador({
    de: `${primero.clave}:${ruta}`,
    armado: suyo ? { [ruta]: suyo } : undefined,
    grupos,
    guardar: (nuevo) => onEscribir(destinos, (nuevo[ruta] as object | undefined) ?? null, titulo.toLowerCase()),
  });
  // El primer campo, con el foco: se escribe el número sin más clics
  useEffect(() => {
    const campo = caja.current?.querySelector<HTMLElement>("input, select");
    campo?.focus({ preventScroll: true });
    if (campo instanceof HTMLInputElement) campo.select();
    // En una pantalla baja se abre por debajo de lo visible: el panel baja hasta él
    caja.current?.scrollIntoView?.({ block: "nearest" });
  }, [barra]);
  const zona = DE_ZONA.test(ruta);
  const corrida = armado?.[corridaDe(ruta)] as BarrasCara | undefined;
  const aqui = suyo as BarrasCara | undefined;
  const nota =
    !zona || !corrida ? null : ruta.startsWith("superior") && aqui ? (
      corrida.diametro === aqui.diametro ? (
        <>
          En total sobre el apoyo: {Math.min(corrida.n, aqui.n)} corridas{aqui.n > corrida.n ? ` y ${aqui.n - corrida.n} de refuerzo` : ""}.
        </>
      ) : (
        <>De otro diámetro que la corrida ({corrida.n}Ø{corrida.diametro}): sobre el apoyo van sólo éstas.</>
      )
    ) : null;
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
            <span>{c.etiqueta === "Ø" ? "Diámetro" : c.etiqueta === "cada (mm)" ? "Cada, mm" : `${c.etiqueta[0]!.toUpperCase()}${c.etiqueta.slice(1)}`}</span>
            <CampoBarras c={c} nombre={`${titulo}: ${c.etiqueta}`} valor={borrador[c.ruta] ?? ""} onCambio={cambiar} />
          </label>
        ))}
        <Candado fijo={esFija(armado, ruta)} que={titulo} onCambio={(si) => onFijar(destinos, si)} />
      </div>
      {error && <p className="editor-barra-error">{error}</p>}
      {nota && <p>{nota}</p>}
      {(varios || (zona && suyo)) && (
        <footer>
          {varios && (
            <label>
              <input type="checkbox" checked={solo} onChange={(e) => setSolo(e.target.checked)} />
              {zona ? `Sólo en el lado de ${vano ? `${vano.viga}${vanos.filter((v) => v.viga === vano.viga).length > 1 ? `, vano ${vano.vano + 1}` : ""}` : "este vano"}` : `Sólo en el vano ${vano ? vano.vano + 1 : ""}${vanos.some((v) => v.viga !== vano?.viga) ? ` de ${vano?.viga}` : ""}`}
            </label>
          )}
          {zona && suyo && (
            <button
              type="button"
              className="enlace"
              onClick={() => {
                onEscribir(destinos, null, titulo.toLowerCase());
                onCerrar();
              }}
              title={ruta.startsWith("cercos") ? "Quita los cercos propios de esta zona: lleva los del centro" : "Quita la armadura propia del apoyo: lleva la corrida"}
            >
              Como en el centro
            </button>
          )}
        </footer>
      )}
    </div>
  );
}
