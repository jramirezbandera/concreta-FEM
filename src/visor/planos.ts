/**
 * Fase PL (`docs/fem3d/planos.md`): los planos en la app. El juego se monta en el worker, con el armado,
 * los datos de la obra y los del cajetín que lleva cada pedido (no entran en la huella), y se guarda el
 * último: la lista de láminas, el dibujo de una y los ficheros salen del mismo.
 */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ObraProyecto } from "../agente/obra.ts";
import { ejeSeccion } from "../agente/render/modelo.ts";
import { bloquesLamina, rotulosLamina, type BloqueLamina, type RotuloLamina } from "../planos/ajustes.ts";
import type { CajetinPropio } from "../planos/cajetin.ts";
import type { PlantaTrazable } from "../planos/alzados.ts";
import type { PlanosProyecto } from "../planos/datos.ts";
import { mPorMm, type Lamina, type PorticoLamina } from "../planos/dibujo.ts";
import { dxfLaminas } from "../planos/dxf.ts";
import type { MotivosBorrador } from "../planos/estado.ts";
import { juegoPlanos, type Juego } from "../planos/juego.ts";
import { pdfLaminas } from "../planos/pdf.ts";
import { svgLamina } from "../planos/svg.ts";
import { zonasLamina, type ZonaPlano } from "../planos/zonas.ts";
import type { Resultado } from "./datos.ts";
import type { Sesion } from "./sesion.ts";

export interface PedidoPlanos {
  nombre?: string;
  armado?: ArmadoProyecto;
  obra?: ObraProyecto;
  planos?: PlanosProyecto;
  /** El cajetín propio, que se guarda en el navegador. */
  cajetin?: CajetinPropio;
  /** Por qué no es definitiva cada lámina (`planos-estado`). */
  borrador?: MotivosBorrador;
}

export interface LaminaListada {
  id: string;
  tipo: Lamina["tipo"];
  /** Entre las que llevan el mismo se pueden pasar sus vistas. */
  grupo?: string;
  planta?: string;
  plantas?: string[];
  numero: string;
  titulo: string;
  formato: string;
  ancho: number;
  alto: number;
  escala: string;
  borrador: string[];
  avisos: string[];
}

export interface DatosPlanos {
  laminas: LaminaListada[];
  formato: string;
  escala: number;
  automatico: boolean;
  avisos: string[];
  /** Las quitadas a mano. */
  quitadas: { id: string; titulo: string }[];
  /** El banco de detalles constructivos: los que tocan en la obra y los que van. */
  detalles: Juego["detalles"];
  /** Los alzados: los ejes que tocan en la obra, los que van y las líneas del usuario. */
  alzados: Juego["alzados"];
  /** La que se mira, dibujada: la pedida o, si ya no está, la primera. Va con la lista para no esperar detrás del cálculo. */
  vista: { id: string; svg: string; /** Lo que se puede pinchar en ella. */ zonas: ZonaPlano[]; /** Sus pórticos. */ porticos: PorticoLamina[]; /** Los rótulos y las cotas que se pueden mover. */ rotulos: RotuloLamina[]; /** Y las vistas y los cuadros. */ bloques: BloqueLamina[]; /** Sus plantas, si se puede marcar en ella por dónde va un alzado. */ plantas: PlantaTrazable[] } | null;
}

export interface FicheroPlanos {
  bytes: Uint8Array;
}

const JUEGOS = new WeakMap<Sesion, { clave: string; q: Sesion["q"]; juego: Juego }>();

function juegoDe(s: Sesion, p: PedidoPlanos): Juego {
  const clave = JSON.stringify([p.nombre, p.armado, p.obra, p.planos, p.borrador, p.cajetin]);
  const ya = JUEGOS.get(s);
  // (con resultados nuevos, otro: los pórticos salen de sus consultas)
  if (ya?.clave === clave && ya.q === s.q) return ya.juego;
  const juego = juegoPlanos(
    { modelo: s.proyecto.modelo, ...(p.nombre ? { nombre: p.nombre } : {}), ...(p.armado ? { armado: p.armado } : {}), ...(p.obra ? { obra: p.obra } : {}), ...(p.planos ? { planos: p.planos } : {}) },
    { ...(p.borrador ? { borrador: p.borrador } : {}), ...(p.cajetin ? { cajetin: p.cajetin } : {}), ...(s.q ? { consultas: s.q } : {}) },
  );
  JUEGOS.set(s, { clave, q: s.q, juego });
  return juego;
}

export function datosPlanos(s: Sesion, p: PedidoPlanos & { ver?: string }): DatosPlanos {
  const j = juegoDe(s, p);
  const l = j.laminas.find((x) => x.id === p.ver) ?? j.laminas[0];
  return { laminas: j.laminas.map(({ ventanas: _v, papel: _p, porticos: _q, cuadros: _c, ...l }) => l), formato: j.formato, escala: j.escala, automatico: j.automatico, avisos: j.avisos, quitadas: j.quitadas, detalles: j.detalles, alzados: j.alzados, vista: l ? { id: l.id, svg: svgLamina(l), zonas: zonasLamina(l), porticos: l.porticos ?? [], rotulos: rotulosLamina(l), bloques: bloquesLamina(l), plantas: plantasTrazables(s, l) } : null };
}

/** Las plantas de una lámina de replanteo, con los ejes de sus pilares. */
function plantasTrazables(s: Sesion, l: Lamina): PlantaTrazable[] {
  if (l.tipo !== "replanteo") return [];
  const f = s.proyecto.modelo;
  const pilares = (f.pilares ?? []).map((p): [number, number] => {
    const e = ejeSeccion(p, f.secciones.find((x) => x.id === p.seccion));
    return [e[0], e[1]];
  });
  return l.ventanas.map((v) => ({ ventana: [v.rect[0], l.alto - v.rect[1] - v.rect[3], v.rect[0] + v.rect[2], l.alto - v.rect[1]], centro: [v.centro[0], v.centro[1]], k: mPorMm(v.dibujo.escala), pilares }));
}

const no = (mensaje: string): Resultado<never> => ({ valido: false, diagnosticos: [{ codigo: "visor/planos", severidad: "error", mensaje }] });

/** El DXF o el PDF de unas láminas (sin `ids`, de todas). */
export async function ficheroPlanos(s: Sesion, p: PedidoPlanos & { formato: "dxf" | "pdf"; ids?: readonly string[] }): Promise<Resultado<FicheroPlanos>> {
  const laminas = juegoDe(s, p).laminas.filter((l) => !p.ids || p.ids.includes(l.id));
  if (!laminas.length) return no("No hay ninguna lámina que descargar.");
  if (p.formato === "dxf") return { valido: true, valor: { bytes: new TextEncoder().encode(dxfLaminas(laminas, p.planos?.plumas ? { plumas: p.planos.plumas } : {})) } };
  const { regularTtf, negritaTtf } = await import("../planos/fuentes/arimoTtf.ts");
  return { valido: true, valor: { bytes: pdfLaminas(laminas, { regularTtf, negritaTtf }, p.nombre ?? "") } };
}
