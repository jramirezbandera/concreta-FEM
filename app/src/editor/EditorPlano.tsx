/**
 * Lo que se abre al pinchar algo en una lámina de Documentos (fase PL, `docs/fem3d/planos.md` §11): se
 * cambia el armado de la obra, no el dibujo, y la lámina se vuelve a hacer con él. Se guarda solo y lo
 * escrito queda fijado, como en Comprobación.
 *
 * - Una barra o unos cercos de un pórtico: el editor de su despiece (`EditorBarra`), en el que se dibuja
 *   y, por defecto, en los que se dibujan con él por ser iguales.
 * - Un refuerzo, unos cercos de una losa o los de punzonamiento: sus campos.
 * - Un tramo de pilar, una zapata, un encepado, una viga de cimentación o un muro: la armadura que se elija
 *   de las suyas y, por defecto, en todos los que se dibujan juntos por ser iguales.
 * - Una pieza del modelo: qué es, y el camino a Modelo, donde se cambia.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { conRefuerzos, type ArmadoVanoViga } from "../../../src/comprobaciones/armado.ts";
import { carasMuro, CARAS_POR_DEFECTO, conNombresDeCaras } from "../../../src/comprobaciones/carasMuro.ts";
import { copiarGrupo, elementoDeId, estaFijo, fijar, gruposArmado, leerArmado, ponerArmado, ponerEnVanos, sinElemento, type DestinoVano, type ParteArmada } from "../../../src/editor/armadoBarras.ts";
import { resumenObjeto } from "../../../src/editor/resumenObjeto.ts";
import { idCombinada } from "../../../src/editor/combinadas.ts";
import { idZapata } from "../../../src/editor/zapatas.ts";
import { idZapataCorrida } from "../../../src/editor/zapatasCorridas.ts";
import { idEncepado } from "../../../src/editor/encepados.ts";
import { idEncepadoCorrido } from "../../../src/editor/encepadosCorridos.ts";
import { idVigaCimentacion } from "../../../src/editor/vigasCimentacion.ts";
import type { ArmadoProyecto } from "../../../src/agente/armaduraBase.ts";
import type { OrigenPlano, ParteOrigen, PorticoLamina } from "../../../src/planos/dibujo.ts";
import type { ArmadoParte, ParteComprobada, TipoComprobacion } from "../../../src/visor/comprobaciones.ts";
import type { Pedido } from "../../../src/visor/protocolo.ts";
import { useVisor } from "../contexto.ts";
import { fmt, textoApp } from "../fmt.ts";
import { mandaDe } from "../../../src/visor/incendioParte.ts";
import { estadoDe } from "../pantallas/estadoParte.ts";
import { usePedido } from "../sesion/usePedido.ts";
import { EditorBarra, type EstadoEditor } from "./EditorBarra.tsx";
import { CampoBarras, Candado, useBorrador } from "./FormArmado.tsx";

/** Con qué se comprueba lo que se cambia: el armado y los datos de la obra. */
export type ConQueComprobar = Omit<Extract<Pedido, { tipo: "comprobacion" }>, "tipo" | "de" | "clave">;

/** Dónde se abre, px de la vista. */
export interface SitioEditor {
  x: number;
  y: number;
  arriba: boolean;
  /** Hasta dónde llega la vista. */
  ancho: number;
  /** Dónde se ha pinchado a lo largo de su pórtico, m. */
  enPortico?: number | undefined;
}

const ANCHO = 292;

/** «cada (mm)» → «Cada, mm». */
const rotuloCampo = (t: string) => (t === "Ø" ? "Diámetro" : `${t[0]!.toUpperCase()}${t.slice(1)}`.replace(/ \((mm|m)\)$/, ", $1"));

type OrigenArmado = Extract<OrigenPlano, { tipo: "armado" }>;

/** La pestaña de Comprobación de cada uno: la de los forjados de viguetas es la de las vigas. */
const TIPO_DE: Record<OrigenArmado["de"], TipoComprobacion> = { pilares: "pilares", zapatas: "zapatas", muros: "muros", escaleras: "escaleras", encepados: "encepados", viguetas: "vigas", chapas: "vigas" };
const EN_COMPROBACION: ReadonlySet<OrigenArmado["de"]> = new Set(["pilares", "muros", "escaleras", "viguetas", "chapas"]);
/** Cómo se elige una parte en las vistas. */
const ID_COMPROBACION: Record<OrigenArmado["de"], (p: ParteArmada) => string> = {
  pilares: (p) => p.pieza,
  muros: (p) => p.pieza,
  escaleras: (p) => p.pieza,
  viguetas: (p) => p.pieza,
  chapas: (p) => p.pieza,
  zapatas: (p) => (p.clave.startsWith("ZK:") ? idZapataCorrida(p.pieza) : p.clave.startsWith("ZC:") ? idCombinada(p.pieza) : idZapata(p.pieza)),
  encepados: (p) => (p.clave.startsWith("EC:") ? idEncepadoCorrido(p.pieza) : idEncepado(p.pieza)),
};

interface Comun {
  /** La planta de la lámina: en ella se abre el espacio al que se va. */
  planta: string | undefined;
  sitio: SitioEditor;
  conQue: ConQueComprobar;
  onCerrar: () => void;
}

/** Cómo está una parte con lo que hay escrito. */
function useEstado(de: TipoComprobacion, clave: string, conQue: ConQueComprobar): EstadoEditor | undefined {
  const { proyecto } = useVisor();
  const r = usePedido(proyecto.cliente, proyecto.estado?.calculado ? { tipo: "comprobacion", de, clave, ...conQue } : null);
  if (r.cargando) return { texto: "Comprobando…", tono: "neu", aprovechamiento: null };
  const p: ParteComprobada | null = r.datos && r.datos.clave === clave ? r.datos : null;
  return p ? { ...estadoDe(p), aprovechamiento: mandaDe(p).aprovechamiento } : undefined;
}

/** Escribe el armado de la obra en un paso de deshacer, y da lo que no vale. */
function useEscribir() {
  const { proyecto } = useVisor();
  const ed = proyecto.edicion ?? null;
  const escribir = (armado: ReturnType<typeof ponerArmado>, etiqueta: string): string | null => {
    if (!ed) return "El proyecto no se puede editar.";
    const r = ed.editar({ op: "armado", armado }, etiqueta);
    return r.ok ? null : r.errores.map((e) => textoApp(e.mensaje)).join(" ");
  };
  return { ed, escribir };
}

/** La caja de un editor: su título, lo de dentro y Esc para cerrarla. */
function Caja({ titulo, nota, estado, sitio, onCerrar, onIntro, children }: { titulo: string; nota?: string; estado?: EstadoEditor | undefined; sitio: SitioEditor; onCerrar: () => void; onIntro?: () => void; children: ReactNode }) {
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const campo = caja.current?.querySelector<HTMLElement>(".editor-barra-campos input, .editor-barra-campos select, footer button");
    campo?.focus({ preventScroll: true });
    if (campo instanceof HTMLInputElement) campo.select();
  }, []);
  return (
    <div
      ref={caja}
      className="editor-barra"
      role="dialog"
      aria-label={titulo}
      style={{ left: Math.min(Math.max(sitio.x - ANCHO / 2, 6), Math.max(sitio.ancho - ANCHO - 6, 6)), ...(sitio.arriba ? { bottom: `calc(100% - ${sitio.y}px)` } : { top: sitio.y }), width: ANCHO }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onCerrar();
        } else if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") onIntro?.();
      }}
    >
      <header>
        <strong>{titulo}</strong>
        {nota && <small>{nota}</small>}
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
      {children}
    </div>
  );
}

/** Un camino a donde se cambia lo que el plano no edita. */
function Camino({ id, planta, a, children }: { id: string; planta: string | undefined; a: "comprobacion" | "modelo"; children: ReactNode }) {
  const { setElegidos, setPlanta, irA } = useVisor();
  return (
    <button
      type="button"
      className="enlace"
      onClick={() => {
        if (planta) setPlanta(planta);
        setElegidos([id]);
        irA(a);
      }}
    >
      {children}
    </button>
  );
}

// ─── Un pórtico ─────────────────────────────────────────────────────────────────────────────

function DePortico({ de, portico, sitio, conQue, onCerrar }: Comun & { de: Extract<OrigenPlano, { tipo: "barra" }>; portico: PorticoLamina }) {
  const { ed, escribir } = useEscribir();
  const [solo, setSolo] = useState(false);
  const armado = ed?.proyecto.armado;
  // El vano en que se pinchó, de los que cruza la barra
  const x = sitio.enPortico;
  const lejos = (c: string) => {
    const v = portico.vanos.find((y) => y.clave === c)!;
    return x === undefined ? 0 : Math.max(v.desde - x, x - v.hasta, 0);
  };
  const { clave } = de.origen.reduce((m, o) => (lejos(o.clave) < lejos(m.clave) ? o : m));
  const estado = useEstado("vigas", clave, conQue);
  const armados = Object.fromEntries(
    portico.vanos.map((v) => {
      const a = armado?.vigas?.[v.viga]?.[v.vano] as ArmadoVanoViga | null | undefined;
      return [v.clave, a && conRefuerzos(a)];
    }),
  );
  /** Los mismos vanos en los pórticos iguales; en uno dibujado al revés, su inicio es el fin. */
  const conIguales = (ds: readonly DestinoVano[]): DestinoVano[] =>
    solo
      ? [...ds]
      : [
          ...ds,
          ...portico.iguales.flatMap((g) =>
            ds.map((d): DestinoVano => {
              const i = portico.vanos.findIndex((v) => v.clave === d.clave);
              const v = g.vanos[i]!;
              const ruta = v.invertida === portico.vanos[i]!.invertida ? d.ruta : d.ruta.replace(/Inicio$|Fin$/, (x) => (x === "Inicio" ? "Fin" : "Inicio"));
              return { clave: v.clave, viga: v.viga, ruta };
            }),
          ),
        ];
  const n = portico.iguales.length;
  return (
    <EditorBarra
      barra={{ origen: de.origen, clave, x: sitio.x, y: sitio.y, arriba: sitio.arriba }}
      vanos={portico.vanos}
      apoyos={portico.apoyos}
      armados={armados}
      estado={estado}
      ancho={sitio.ancho}
      onEscribir={(ds, valor, que) => escribir(ponerEnVanos(armado, conIguales(ds), valor), `Armado de ${ds.map((d) => d.clave).join(", ")}: ${que}`)}
      onFijar={(ds, si) => {
        let a = armado;
        for (const d of conIguales(ds)) a = ponerEnVanos(a, [d], (leerArmado(a, "vigas", { pieza: d.viga, clave: d.clave })?.[d.ruta] as object | undefined) ?? null, si);
        escribir(a ?? {}, `${si ? "Fijar" : "Soltar"} una armadura de ${ds.map((d) => d.clave).join(", ")}`);
      }}
      onCerrar={onCerrar}
      pie={
        n > 0 && (
          <label title={`Son iguales a él: ${portico.iguales.map((g) => g.nombre).join("; ")}. Si se cambia sólo éste, dejan de dibujarse juntos`}>
            <input type="checkbox" checked={solo} onChange={(e) => setSolo(e.target.checked)} />
            Sólo en este pórtico, no en {n === 1 ? "su igual" : `sus ${n} iguales`}
          </label>
        )
      }
    />
  );
}

// ─── Una losa o un punzonamiento ────────────────────────────────────────────────────────────

/** Los campos de una armadura de una parte. */
function DeParte({ tipo, parte, armadoParte, ruta, titulo, nota, sitio, planta, conQue, onCerrar, quitar, camino }: Comun & { tipo: TipoComprobacion; parte: ParteArmada; armadoParte: ArmadoParte; ruta: string; titulo: string; nota?: string; quitar: { texto: string; valor: object | null; etiqueta: string }; camino: { id: string; texto: string } }) {
  const { ed, escribir } = useEscribir();
  const suya = useEstado(tipo, parte.clave, conQue);
  // La comprobación es de la losa entera, no de este refuerzo
  const estado = suya && tipo === "losas" ? { ...suya, texto: `${parte.pieza}: ${suya.texto.toLowerCase()}` } : suya;
  const suyo = armadoParte.armado as Record<string, unknown> | undefined;
  const g = gruposArmado(armadoParte).find((x) => x.ruta === ruta)!;
  const guardar = (nuevo: object | null, etiqueta: string) => escribir(ponerArmado(ed?.proyecto.armado, tipo, parte, nuevo), etiqueta);
  const { borrador, cambiar, confirmar, error } = useBorrador({ de: `${parte.clave}:${ruta}`, armado: suyo, grupos: [g], guardar: (nuevo) => guardar(nuevo, `Armado de ${parte.clave}: ${titulo.toLowerCase()}`) });
  return (
    <Caja titulo={titulo} {...(nota ? { nota } : {})} estado={estado} sitio={sitio} onCerrar={onCerrar} onIntro={confirmar}>
      <fieldset disabled={!ed} className="editor-barra-campos" onBlur={confirmar}>
        {g.campos.map((c) => (
          <label key={c.ruta}>
            <span>{rotuloCampo(c.etiqueta)}</span>
            <CampoBarras c={c} nombre={`${titulo}: ${c.etiqueta}`} valor={borrador[c.ruta] ?? ""} onCambio={cambiar} />
          </label>
        ))}
        <Candado fijo={estaFijo(suyo, g)} que={titulo} onCambio={(si) => void (suyo && guardar(fijar(suyo, g, si), `${si ? "Fijar" : "Soltar"} ${titulo.toLowerCase()} de ${parte.clave}`))} />
      </fieldset>
      {error && <p className="editor-barra-error">{error}</p>}
      <footer>
        <Camino id={camino.id} planta={planta} a="comprobacion">
          {camino.texto}
        </Camino>
        <button
          type="button"
          className="enlace"
          disabled={!ed}
          onClick={() => {
            onCerrar();
            guardar(quitar.valor, quitar.etiqueta);
          }}
        >
          {quitar.texto}
        </button>
      </footer>
    </Caja>
  );
}

// ─── Una pieza del modelo ───────────────────────────────────────────────────────────────────

const PIEZAS = [
  ["pilares", "Pilar"],
  ["vigas", "Viga"],
  ["muros", "Muro"],
  ["losas", "Forjado"],
  ["panos", "Forjado"],
  ["barras", "Barra"],
  ["escaleras", "Escalera"],
] as const;

function DePieza({ id, sitio, planta, onCerrar }: Comun & { id: string }) {
  const { proyecto } = useVisor();
  const m = proyecto.edicion?.proyecto.modelo;
  const t = PIEZAS.find(([c]) => (m?.[c] as { id: string }[] | undefined)?.some((x) => x.id === id));
  if (!m || !t) return null;
  const objeto = (m[t[0]] as readonly { id: string }[]).find((x) => x.id === id)!;
  const que = resumenObjeto(m, t[0] === "losas" || t[0] === "panos" ? "forjados" : t[0], objeto);
  return (
    <Caja titulo={`${t[1]} ${id}`} sitio={sitio} onCerrar={onCerrar}>
      {que && <p className="editor-barra-que">{que}</p>}
      <footer>
        <Camino id={id} planta={planta} a="modelo">
          Cambiarlo en Modelo
        </Camino>
        <small>Pide recalcular</small>
      </footer>
    </Caja>
  );
}

// ─── Un pilar, una zapata, un encepado o un muro ────────────────────────────────────────────

/** La parte de Comprobación que es la de un dibujo, y su armado. */
function parteDe(armado: ArmadoProyecto | undefined, de: OrigenArmado, p: ParteOrigen): { parte: ParteArmada; armadoParte: ArmadoParte; nombre: string } | null {
  const base = { pieza: p.pieza, clave: p.clave, ...(p.planta !== undefined ? { planta: p.planta } : {}) };
  const con = (extra: { tipo: string; id?: string; de?: string; a?: string } | null, tipo: ArmadoParte["tipo"], nombre: string, mas: object = {}) => {
    const parte: ParteArmada = extra ? { ...base, armado: extra } : base;
    const a = leerArmado(armado, TIPO_DE[de.de], parte);
    return a ? { parte, armadoParte: { tipo, armado: a, ...mas } as ArmadoParte, nombre } : null;
  };
  if (de.de === "pilares") return con(null, "pilares", `Pilar ${p.pieza}`);
  if (de.de === "viguetas" || de.de === "chapas") return con({ tipo: de.de }, de.de, `Forjado ${p.pieza}`);
  if (de.de === "muros") return con(null, "muros", `Muro ${p.pieza}`);
  if (de.de === "escaleras") return con(null, "escaleras", `Escalera ${p.pieza}`, { ...(armado?.escaleras?.[p.pieza]?.rellano ? { lados: true } : {}), ...(armado?.escaleras?.[p.pieza]?.viga ? { viga: true } : {}) });
  if (de.de === "encepados") return p.clave.startsWith("EC:") ? con({ tipo: "encepadoCorrido" }, "encepadoCorrido", `Encepado del muro ${p.pieza}`, { muro: p.pieza }) : con({ tipo: "encepado" }, "encepado", `Encepado de ${p.pieza}`);
  if (p.clave.startsWith("ZK:")) return con({ tipo: "zapataCorrida" }, "zapataCorrida", `Zapata del muro ${p.pieza}`, { muro: p.pieza });
  if (p.clave.startsWith("ZC:")) return con({ tipo: "zapataCombinada", id: p.pieza }, "zapataCombinada", `Zapata combinada ${p.pieza}`, { id: p.pieza });
  if (p.clave.startsWith("VC:")) {
    const v = armado?.vigasCimentacion?.[p.pieza];
    return v ? con({ tipo: "vigasCimentacion", id: p.pieza, de: v.de, a: v.a }, "vigasCimentacion", `Viga ${p.pieza}`, { id: p.pieza, de: v.de, a: v.a }) : null;
  }
  return con(null, "zapatas", `Zapata de ${p.pieza}`);
}

function DeArmado({ de, sitio, planta, conQue, onCerrar }: Comun & { de: OrigenArmado }) {
  const { proyecto } = useVisor();
  const { ed, escribir } = useEscribir();
  const armado = ed?.proyecto.armado;
  const [solo, setSolo] = useState(false);
  const partes = de.partes.flatMap((p) => parteDe(armado, de, p) ?? []);
  const primera = partes[0];
  // Las caras de un muro, por el nombre que llevan en el plano
  const muro = de.de === "muros" && primera ? ed?.proyecto.modelo.muros?.find((w) => w.id === primera.parte.pieza) : undefined;
  const caras = muro ? carasMuro(ed!.proyecto.modelo, muro) : CARAS_POR_DEFECTO;
  const grupos = useMemo(() => (primera ? gruposArmado(primera.armadoParte).map((x) => ({ ...x, titulo: conNombresDeCaras(x.titulo, caras) })) : []), [caras.izquierda, caras.derecha, JSON.stringify(primera?.armadoParte ?? null)]); // eslint-disable-line react-hooks/exhaustive-deps -- por su contenido
  const inicial = grupos.findIndex((g) => de.ruta !== undefined && g.ruta === de.ruta);
  const [elegido, setElegido] = useState<string | null>(null);
  const g = grupos.find((x) => x.titulo === elegido) ?? grupos[Math.max(0, inicial)];
  // En las zapatas, la comprobación de una viga con encepados está en la de los encepados
  const tipo: TipoComprobacion = de.de === "zapatas" && primera?.parte.clave.startsWith("VC:") && armado?.encepados?.[armado.vigasCimentacion![primera.parte.pieza]!.de] ? "encepados" : TIPO_DE[de.de];
  const estado = useEstado(tipo, primera?.parte.clave ?? "", conQue);
  const suyo = primera?.armadoParte.armado as Record<string, unknown> | undefined;
  const nombre = primera?.nombre ?? "";
  const en = solo ? partes.slice(0, 1) : partes;
  const aTodas = (cambia: (a: object) => object, etiqueta: string) => {
    let a = armado;
    for (const p of en) a = ponerArmado(a, TIPO_DE[de.de], p.parte, cambia(p.armadoParte.armado as object));
    return escribir(a ?? {}, etiqueta);
  };
  const lista = useMemo(() => (g ? [g] : []), [g]);
  const { borrador, cambiar, confirmar, error } = useBorrador({
    de: `${primera?.parte.clave}:${g?.titulo}`,
    armado: suyo,
    grupos: lista,
    guardar: (nuevo) => aTodas((a) => copiarGrupo(nuevo, a, g!), `Armado de ${en.map((p) => p.parte.pieza).join(", ")}: ${g!.titulo.toLowerCase()}`),
  });
  if (!primera || !g) return null;
  const deplanta = primera.parte.planta;
  const nombrePlanta = proyecto.edicion?.proyecto.modelo.plantas.find((x) => x.id === deplanta)?.nombre ?? deplanta;
  const otras = partes.length - 1;
  return (
    <Caja titulo={nombre} {...(deplanta ? { nota: `tramo que acaba en ${nombrePlanta}` } : {})} estado={estado} sitio={sitio} onCerrar={onCerrar} onIntro={confirmar}>
      {grupos.length > 1 && (
        <p className="editor-barra-que">
          <select
            className="sel denso w-full"
            aria-label="Qué se cambia"
            value={g.titulo}
            onChange={(e) => {
              confirmar();
              setElegido(e.target.value);
            }}
          >
            {grupos.map((x) => (
              <option key={x.titulo} value={x.titulo}>
                {x.titulo}
              </option>
            ))}
          </select>
        </p>
      )}
      <fieldset disabled={!ed} className="editor-barra-campos" onBlur={confirmar}>
        {g.campos.map((c) => (
          <label key={c.ruta}>
            <span>{rotuloCampo(c.etiqueta || g.titulo)}</span>
            <CampoBarras c={c} nombre={`${g.titulo}: ${c.etiqueta}`} valor={borrador[c.ruta] ?? ""} onCambio={cambiar} />
          </label>
        ))}
        <Candado fijo={estaFijo(suyo, g)} que={g.titulo} onCambio={(si) => void aTodas((a) => fijar(a, g, si), `${si ? "Fijar" : "Soltar"} ${g.titulo.toLowerCase()} de ${en.map((p) => p.parte.pieza).join(", ")}`)} />
      </fieldset>
      {error && <p className="editor-barra-error">{error}</p>}
      <footer>
        {otras > 0 && (
          <label title={`Se dibujan juntos por ser iguales: ${partes.map((p) => p.parte.pieza).join(", ")}. Si se cambia sólo uno, se dibuja aparte`}>
            <input type="checkbox" checked={solo} onChange={(e) => setSolo(e.target.checked)} />
            Sólo en {primera.parte.pieza}, no en {otras === 1 ? "su igual" : `sus ${otras} iguales`}
          </label>
        )}
        <Camino id={primera.parte.clave.startsWith("VC:") ? idVigaCimentacion(primera.parte.pieza) : ID_COMPROBACION[de.de](primera.parte)} planta={deplanta ?? planta} a={EN_COMPROBACION.has(de.de) ? "comprobacion" : "modelo"}>
          {EN_COMPROBACION.has(de.de) ? "Ver en Comprobación" : "Ver en Modelo"}
        </Camino>
      </footer>
    </Caja>
  );
}

export function EditorPlano({ de, porticos, ...comun }: Comun & { de: OrigenPlano; porticos: readonly PorticoLamina[] }) {
  const { proyecto } = useVisor();
  const p = proyecto.edicion?.proyecto;
  if (!p) return null;
  if (de.tipo === "barra") {
    const portico = porticos.find((x) => x.id === de.portico);
    return portico && de.origen.every((o) => portico.vanos.some((v) => v.clave === o.clave)) ? <DePortico {...comun} de={de} portico={portico} /> : null;
  }
  if (de.tipo === "armado") return <DeArmado {...comun} de={de} />;
  if (de.tipo === "elemento") {
    const e = elementoDeId(de.id);
    const losa = p.modelo.losas?.find((l) => l.id === e?.losa);
    const a = p.armado?.forjados?.[e?.losa ?? ""];
    if (!e || !losa || !a?.[e.lista]?.[e.indice]) return null;
    const armadoParte: ArmadoParte = { tipo: "losas", armado: a, ...(losa.reticular ? { reticular: true as const } : {}) };
    const g = gruposArmado(armadoParte).find((x) => x.elemento?.lista === e.lista && x.elemento.indice === e.indice)!;
    const de_ = e.lista === "refuerzos" ? "Refuerzo" : "Cercos";
    return (
      <DeParte
        {...comun}
        tipo="losas"
        parte={{ pieza: losa.id, clave: losa.id }}
        armadoParte={armadoParte}
        ruta={g.ruta}
        titulo={`${de_} ${g.titulo}`}
        nota={g.nota!}
        quitar={{ texto: e.lista === "refuerzos" ? "Quitar el refuerzo" : "Quitar los cercos", valor: sinElemento(a, { lista: e.lista, indice: e.indice }), etiqueta: `Quitar ${e.lista === "refuerzos" ? "el refuerzo" : "los cercos"} ${e.indice + 1} de ${losa.id}` }}
        camino={{ id: de.id, texto: "Cambiar su zona" }}
      />
    );
  }
  if (de.tipo === "punzonamiento") {
    const parte: ParteArmada = { pieza: de.pilar, planta: de.planta, clave: `${de.pilar}/${de.planta}` };
    const a = leerArmado(p.armado, "punzonamiento", parte);
    if (!a) return null;
    const { placa } = a;
    return (
      <DeParte
        {...comun}
        tipo="punzonamiento"
        parte={parte}
        armadoParte={{ tipo: "punzonamiento", armado: a as never, ...(placa ? { acero: true as const } : {}) }}
        ruta=""
        titulo={`Punzonamiento de ${de.pilar}`}
        nota="cercos por perímetros"
        quitar={{ texto: "Quitar los cercos", valor: placa ? { placa } : null, etiqueta: `Quitar los cercos de punzonamiento de ${de.pilar}` }}
        camino={{ id: `${de.pilar}/${de.planta}`, texto: "Ver en Comprobación" }}
      />
    );
  }
  return <DePieza {...comun} id={de.id} />;
}
