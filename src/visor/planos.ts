/**
 * Fase PL (`docs/fem3d/planos.md`): los planos en la app. El juego se monta en el worker, con el armado,
 * los datos de la obra y los del cajetín que lleva cada pedido (no entran en la huella), y se guarda el
 * último: la lista de láminas, el dibujo de una y los ficheros salen del mismo.
 */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ObraProyecto } from "../agente/obra.ts";
import type { PlanosProyecto } from "../planos/datos.ts";
import type { Lamina, PorticoLamina } from "../planos/dibujo.ts";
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
  /** Por qué no es definitiva cada lámina (`planos-estado`). */
  borrador?: MotivosBorrador;
}

export interface LaminaListada {
  id: string;
  tipo: Lamina["tipo"];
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
  /** La que se mira, dibujada: la pedida o, si ya no está, la primera. Va con la lista para no esperar detrás del cálculo. */
  vista: { id: string; svg: string; /** Lo que se puede pinchar en ella. */ zonas: ZonaPlano[]; /** Sus pórticos. */ porticos: PorticoLamina[] } | null;
}

export interface FicheroPlanos {
  bytes: Uint8Array;
}

const JUEGOS = new WeakMap<Sesion, { clave: string; q: Sesion["q"]; juego: Juego }>();

function juegoDe(s: Sesion, p: PedidoPlanos): Juego {
  const clave = JSON.stringify([p.nombre, p.armado, p.obra, p.planos, p.borrador]);
  const ya = JUEGOS.get(s);
  // (con resultados nuevos, otro: los pórticos salen de sus consultas)
  if (ya?.clave === clave && ya.q === s.q) return ya.juego;
  const juego = juegoPlanos(
    { modelo: s.proyecto.modelo, ...(p.nombre ? { nombre: p.nombre } : {}), ...(p.armado ? { armado: p.armado } : {}), ...(p.obra ? { obra: p.obra } : {}), ...(p.planos ? { planos: p.planos } : {}) },
    { ...(p.borrador ? { borrador: p.borrador } : {}), ...(s.q ? { consultas: s.q } : {}) },
  );
  JUEGOS.set(s, { clave, q: s.q, juego });
  return juego;
}

export function datosPlanos(s: Sesion, p: PedidoPlanos & { ver?: string }): DatosPlanos {
  const j = juegoDe(s, p);
  const l = j.laminas.find((x) => x.id === p.ver) ?? j.laminas[0];
  return { laminas: j.laminas.map(({ ventanas: _v, papel: _p, porticos: _q, ...l }) => l), formato: j.formato, escala: j.escala, automatico: j.automatico, avisos: j.avisos, vista: l ? { id: l.id, svg: svgLamina(l), zonas: zonasLamina(l), porticos: l.porticos ?? [] } : null };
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
