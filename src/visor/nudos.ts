/**
 * La revisión de los nudos para la app (`docs/fem3d/nudos.md`): lo que dice `nudosObra` de cada uno, en
 * palabras y con lo que hace falta para dibujarlo, y las barras del 3D en la colocación encontrada.
 */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ObraProyecto } from "../agente/obra.ts";
import type { Consultas } from "../compilador/consultas.ts";
import { conRefuerzos } from "../comprobaciones/armado.ts";
import { DESVIO_MINIMO, perdidaMRd, type CapaColocada, type CaraNudo, type EstadoNudo, type P2 } from "../comprobaciones/nudos.ts";
import { ejeSeccion } from "../compilador/puntoFijo.ts";
import { huellaSeccion } from "../agente/render/modelo.ts";
import { numerarPorticos } from "../planos/porticos.ts";
import { conNudos, nudosObra, type NudoObra, type Perdida } from "./armaduras/nudos.ts";
import { barrasPilares } from "./armaduras/pilares.ts";
import { barrasVigas } from "./armaduras/vigas.ts";
import type { Barra3D } from "./armaduras/espacio.ts";
import { alDia, type FichaComprobacion } from "./comprobaciones.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import type { Sesion } from "./sesion.ts";

export interface NudoVista {
  /** «P3/N2». */
  clave: string;
  pilar: string;
  planta: string;
  estado: EstadoNudo;
  vigas: string[];
  /** Lo que pasa, en pocas palabras. */
  resumen: string;
  /** Cómo se colocan, una frase por cosa que hay que hacer (o que no cabe). */
  notas: { texto: string; mal: boolean }[];
  /** El centro, m. */
  centro: [number, number, number];
  /** El contorno del pilar desde su centro, mm. */
  contorno: P2[];
  verticales: Record<CaraNudo, { p: P2; d: number }[]>;
  capas: CapaColocada[];
  /** Sus barras, para saber si han cambiado desde que se dio por resuelto. */
  barras: string;
  /** El ingeniero lo ha dado por resuelto; `cambiado`, si lo hizo con otras barras (y vuelve a avisar). */
  resuelto: "si" | "cambiado" | null;
}

export interface DatosNudos {
  nudos: NudoVista[];
  /** Pilares con vigas que no se miran: sin armado, o de acero o de madera. */
  sinArmado: boolean;
  /** Un aviso por nudo con algo que resolver: no impiden nada ni cambian lo que cumple. */
  avisos: Diagnostico[];
}

interface Revisado {
  clave: string;
  nudos: NudoObra[];
  barras: Barra3D[];
}
const CACHE = new WeakMap<Consultas, Revisado>();

/** La flexión de un vano en su apoyo, con la de su comprobación. */
function perdidaDe(s: Sesion, armado: ArmadoProyecto | undefined, obra: ObraProyecto | undefined): Perdida {
  const r = alDia(s, "vigas", armado);
  const fichas = new Map<string, FichaComprobacion>((r.valido ? r.valor.fichas : []).map((f) => [f.clave, f]));
  const secciones = new Map(numerarPorticos(s.q!, s.proyecto.modelo, armado, obra?.armado).flatMap((x) => x.portico.vanos.map((v) => [v.clave, v] as const)));
  const razones = new Map<string, number | null>();
  return (v, cara, baja) => {
    const fila = fichas.get(v.clave)?.filas.find((f) => f.id === `${v.zona}/${cara === "superior" ? "sup" : "inf"}-bending`);
    const vano = secciones.get(v.clave);
    const a = vano && armado?.vigas?.[vano.viga]?.[vano.vano];
    if (fila?.aprovechamiento === null || !fila || !vano?.geometria || !a) return null;
    const k = `${v.clave}|${v.zona}|${cara}|${baja.toFixed(1)}`;
    let razon = razones.get(k);
    if (razon === undefined) razones.set(k, (razon = perdidaMRd(vano.geometria, conRefuerzos(a), v.zona, cara, baja, obra?.armado)));
    return razon === null ? null : { clave: v.clave, antes: fila.aprovechamiento, despues: fila.aprovechamiento * razon };
  };
}

/** Los nudos revisados con un armado; necesita al día la comprobación de las vigas. */
export function nudosRevisados(s: Sesion, armado: ArmadoProyecto | undefined, obra: ObraProyecto | undefined): Revisado {
  const q = s.q!;
  const clave = JSON.stringify([armado?.pilares, armado?.vigas, armado?.zapatas, armado?.zapatasCorridas, obra]);
  const ya = CACHE.get(q);
  if (ya?.clave === clave) return ya;
  const f = s.proyecto.modelo;
  const barras = [...barrasPilares(q, f, armado, obra), ...barrasVigas(q, f, armado, obra)];
  const r: Revisado = { clave, barras, nudos: nudosObra(q, f, armado, obra, barras, perdidaDe(s, armado, obra)) };
  CACHE.set(q, r);
  return r;
}

/** Las barras de los pilares y las vigas, apartadas a la colocación de cada nudo. */
export function barrasEnNudos(s: Sesion, armado: ArmadoProyecto | undefined, obra: ObraProyecto | undefined): Barra3D[] {
  const r = nudosRevisados(s, armado, obra);
  return conNudos(r.barras, r.nudos, numerarPorticos(s.q!, s.proyecto.modelo, armado, obra?.armado).map((x) => x.portico));
}

const lista = (xs: readonly string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}` : (xs[0] ?? ""));
const dec = (x: number) => x.toFixed(2).replace(".", ",");

function notasDe(n: NudoObra): NudoVista["notas"] {
  return n.capas.flatMap((c) => {
    const r: NudoVista["notas"] = [];
    const vigas = lista(c.vigas);
    const [cara, dentro] = c.cara === "superior" ? ["Arriba", "por debajo"] : ["Abajo", "por encima"];
    if (!c.cabe) r.push({ mal: true, texto: `${cara}, ${vigas}: sólo ${c.caben === 1 ? "cabe 1" : `caben ${c.caben}`} de sus ${c.n} barras entre las del pilar.` });
    const s2 = c.segundaCapa;
    if (s2) r.push({ mal: false, texto: `Con ${c.n - c.caben === 1 ? "la que sobra" : `las ${c.n - c.caben} que sobran`} en una segunda capa, la flexión de ${s2.clave.split("/")[0]} en el apoyo pasa de ${dec(s2.antes)} a ${dec(s2.despues)}${s2.antes <= 1 && s2.despues > 1 ? ": no cumple" : ""}.` });
    const aparta = c.cabe && c.desvio >= DESVIO_MINIMO ? `sus barras se apartan hasta ${Math.round(c.desvio)} mm` : "";
    if (c.bajo.length || c.encima) {
      const p = c.perdida;
      const no = !!p && p.antes <= 1 && p.despues > 1;
      const que = [
        ...(c.bajo.length ? [`${c.vigas.length > 1 ? "pasan" : "pasa"} ${dentro} de ${lista(c.bajo)}: su armadura entra ${Math.round(c.baja)} mm`] : []),
        ...(c.encima ? ["las barras que se empalman van una encima de otra"] : []),
        ...(aparta ? [aparta] : []),
      ].join("; ");
      r.push({ mal: no, texto: `${cara}, ${vigas}: ${que}${p ? `. La flexión de ${p.clave.split("/")[0]} en el apoyo pasa de ${dec(p.antes)} a ${dec(p.despues)}${no ? ": no cumple" : ""}` : ""}.` });
    }
    else if (aparta) r.push({ mal: false, texto: `${cara}, ${vigas}: ${aparta}.` });
    return r;
  });
}

/** Las barras de un nudo en una línea: «arriba 5Ø16 (caben 4) · abajo 6Ø16 · pilar 8Ø12». Sin nombres, para que renombrar no cuente. */
function barrasDe(n: NudoObra): string {
  const cuenta = (ds: readonly number[]) => [...new Set(ds)].sort((a, b) => b - a).map((d) => `${ds.filter((x) => x === d).length}Ø${d}`).join("+");
  const capas = n.capas.map((c) => {
    const p = c.perdida;
    return `${c.cara === "superior" ? "arriba" : "abajo"} ${cuenta(c.barras.map((b) => b.d))}${c.cabe ? "" : ` (caben ${c.caben})`}${c.cabe && p && p.antes <= 1 && p.despues > 1 ? ` (flexión ${dec(p.despues)})` : ""}`;
  });
  const verticales = [n.verticales.superior, n.verticales.inferior].reduce((a, b) => (b.length > a.length ? b : a));
  return [...capas.sort(), `pilar ${cuenta(verticales.map((v) => v.d))}`].join(" · ");
}

/** Lo peor de un nudo, para su fila. */
function resumenDe(n: NudoObra): string {
  const no = n.capas.find((c) => !c.cabe);
  if (no) return `${no.vigas.join(", ")}, ${no.cara === "superior" ? "arriba" : "abajo"}: caben ${no.caben} de ${no.n}`;
  const p = n.capas.map((c) => c.perdida).find((x) => x && x.antes <= 1 && x.despues > 1);
  if (p) return `${p.clave.split("/")[0]}: flexión ${dec(p.antes)} → ${dec(p.despues)}`;
  const d = Math.max(0, ...n.capas.map((c) => c.desvio));
  return d >= DESVIO_MINIMO ? `apartando hasta ${Math.round(d)} mm` : "";
}

export function datosNudos(s: Sesion, armado: ArmadoProyecto | undefined, obra: ObraProyecto | undefined): DatosNudos {
  const f = s.proyecto.modelo;
  const pilares = new Map((f.pilares ?? []).map((p) => [p.id, p]));
  const secciones = new Map(f.secciones.map((x) => [x.id, x]));
  const nudos = nudosRevisados(s, armado, obra).nudos.map((n): NudoVista => {
    const p = pilares.get(n.pilar)!;
    const sec = secciones.get(p.tramos?.find((t) => t.planta === n.planta)?.seccion ?? p.seccion);
    const h = huellaSeccion(p, sec);
    const c = ejeSeccion(p, sec);
    const barras = barrasDe(n);
    const dado = armado?.nudosResueltos?.[n.pilar]?.[n.planta];
    const anillo = !h ? [] : "anillo" in h ? h.anillo : Array.from({ length: 32 }, (_, i) => [h.centro[0] + h.radio * Math.cos((Math.PI * i) / 16), h.centro[1] + h.radio * Math.sin((Math.PI * i) / 16)] as const);
    return {
      clave: n.clave,
      pilar: n.pilar,
      planta: n.planta,
      estado: n.estado,
      vigas: n.vigas,
      resumen: resumenDe(n),
      notas: notasDe(n),
      centro: n.centro,
      contorno: anillo.map((x): P2 => [1000 * (x[0] - c[0]), 1000 * (x[1] - c[1])]),
      verticales: n.verticales,
      capas: n.capas,
      barras,
      resuelto: n.estado === "cabe" || !dado ? null : dado.barras === barras ? "si" : "cambiado",
    };
  });
  const avisos = nudos.flatMap((n): Diagnostico[] =>
    n.estado === "cabe" || n.resuelto === "si"
      ? []
      : [{ codigo: n.estado === "no-cabe" ? "nudo/no-caben" : "nudo/viga-por-dentro", severidad: "aviso", ids: [n.pilar], mensaje: `Nudo de ${n.pilar} en ${n.planta}: ${n.notas.find((x) => x.mal)!.texto}${n.resuelto ? " (Estaba dado por resuelto, pero sus barras han cambiado.)" : ""}` }],
  );
  return { nudos, avisos, sinArmado: !Object.keys(armado?.vigas ?? {}).length || !Object.keys(armado?.pilares ?? {}).length };
}
