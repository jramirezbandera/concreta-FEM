/**
 * Fase PL, PL4 (`docs/fem3d/planos.md` §13): las láminas de la cimentación. Los detalles de sus zapatas y
 * de sus corridas, a 1:25 o, si con ella hacen falta más de dos hojas, a 1:50; y las vigas que las unen,
 * como los pórticos.
 */
import { DATOS_ARMADO } from "../comprobaciones/armado.ts";
import { textoGrado } from "./materiales.ts";
import { colocarDetalles, colocarEnHojas, recolocar } from "./hojas.ts";
import type { Consultas } from "../compilador/consultas.ts";
import { vigasCimentacionPlano } from "./vigasCimentacion.ts";
import { DATOS_MICROPILOTES, textoMicropilote } from "../comprobaciones/armadoEncepados.ts";
import { detalleEncepado, detalleEncepadoMuro, encepadosPlano, type EncepadoMuroPlano, type EncepadoPlano } from "./encepados.ts";
import { cuadroEsquema } from "./muros.ts";
import { repartirPorticos } from "./laminasPorticos.ts";
import { agruparPorticos, ESCALA_PORTICOS, ESCALA_SECCIONES, type GrupoPorticos } from "./porticos.ts";
import { claveCorrida } from "./estado.ts";
import type { Cuadro, FilaCuadro, Papel } from "./formato.ts";
import { cuadroDespiece } from "./formas.ts";
import type { ProyectoPlanos } from "./juego.ts";
import { cuadroAcero, type LaminaSuelta } from "./laminasPilares.ts";
import { pilaresDespiezados } from "./pilares.ts";
import { agruparZapatas, corridasPlano, detalleCorrida, detalleZapata, zapatasPlano, type CorridaPlano, type Detalle, type SeccionCorrida, type ZapataPlano } from "./zapatas.ts";

type Pieza = { tipo: "zapata"; z: ZapataPlano } | { tipo: "corrida"; s: SeccionCorrida; c: CorridaPlano } | EncepadoPlano | EncepadoMuroPlano;

const dato = (nombre: string, valor: string): FilaCuadro => ({ tipo: "dato", nombre, valor });

export function laminasCimentacion(p: ProyectoPlanos, q: Consultas, formato: Papel, material: (id: string) => string, nombre: (planta: string) => string): { laminas: LaminaSuelta[]; avisos: string[] } {
  const f = p.modelo;
  const pilares = new Map(pilaresDespiezados(q, f, p.armado, p.obra).map((x) => [x.id, x]));
  const zs = zapatasPlano(f, p.armado, p.obra, pilares);
  const cs = corridasPlano(f, p.armado, p.obra);
  const es = encepadosPlano(f, p.armado, p.obra);
  const vs = vigasCimentacionPlano(f, p.armado, p.obra);
  const piezas: Pieza[] = [...agruparZapatas(zs.zapatas).map((z): Pieza => ({ tipo: "zapata", z })), ...cs.corridas.flatMap((c) => c.secciones.map((s): Pieza => ({ tipo: "corrida", s, c }))), ...es.encepados];
  const sin = [...zs.sin, ...cs.sin, ...es.sin, ...vs.sin];
  const avisos = sin.length ? [`Cimentación sin medidas o sin armar, sin dibujar: ${sin.join(", ")}.`] : [];
  const vigas = laminasVigas(p, vs, formato, material, nombre, avisos);
  if (!piezas.length) return { laminas: vigas, avisos };
  const detalle = (x: Pieza, e: number): Detalle => (x.tipo === "zapata" ? detalleZapata(x.z, e) : x.tipo === "corrida" ? detalleCorrida(x.s, e) : x.tipo === "encepado" ? detalleEncepado(x, e) : detalleEncepadoMuro(x, e));
  const comoSeLlama = (x: Pieza) => (x.tipo === "zapata" ? `La zapata ${x.z.ids.join(", ")}` : x.tipo === "corrida" ? `La zapata del muro ${x.s.muro}` : `El encepado de ${x.ids.join(", ")}`);
  const { escala, detalles, reparto } = colocarDetalles(piezas, [25, 50], detalle, formato, 2);
  for (const i of reparto.fuera) avisos.push(`${comoSeLlama(piezas[i]!)} no cabe en la hoja a 1:${escala}, y no se dibuja.`);
  const dibujadas = new Set<string>();
  const laminas = recolocar(reparto.hojas, detalles, "cimentacion", p.planos?.vistas, formato, avisos, (i) => comoSeLlama(piezas[i]!)).map(({ id, h }, i, hojas): LaminaSuelta => {
    const suyas = h.map((x) => piezas[x.i]!);
    const kg = new Map<number, number>();
    const suma = (d: { acero: { porDiametro: { diametro: number; kg: number }[] } }, n: number) => d.acero.porDiametro.forEach((a) => kg.set(a.diametro, (kg.get(a.diametro) ?? 0) + n * a.kg));
    const corridas: CorridaPlano[] = [];
    for (const x of suyas) {
      if (x.tipo === "zapata") suma(x.z.despiece, x.z.ids.length);
      else if (x.tipo === "corrida" && !dibujadas.has(x.c.muro)) {
        // Su despiece es el del muro entero: una vez, en la hoja de su primera sección
        dibujadas.add(x.c.muro);
        corridas.push(x.c);
        suma(x.c.despiece, 1);
      }
    }
    return {
      id,
      grupo: "cimentacion",
      tipo: "cimentacion",
      titulo: `Cimentación: detalles${hojas.length > 1 ? ` (${i + 1} de ${hojas.length})` : ""}`,
      escala: `1:${escala}`,
      ventanas: colocarEnHojas(h, detalles, formato),
      cuadros: cuadros(p, suyas, corridas, kg, material),
      avisos: suyas.flatMap((x) => (x.tipo === "zapata" ? x.z.avisos.map((a) => `Zapata ${x.z.ids.join(", ")}: ${a}`) : [])).concat(corridas.flatMap((c) => c.despiece.avisos.map((a) => `Zapata del muro ${c.muro}: ${a}`))),
      piezas: [...new Set(suyas.flatMap((x) => (x.tipo === "zapata" ? x.z.piezas : x.tipo === "corrida" ? [claveCorrida(x.s.muro)] : x.piezas)))],
    };
  });
  return { laminas: [...laminas, ...vigas], avisos };
}

/** Las vigas de cimentación, como los pórticos. */
function laminasVigas(p: ProyectoPlanos, vs: ReturnType<typeof vigasCimentacionPlano>, formato: Papel, material: (id: string) => string, nombre: (planta: string) => string, avisos: string[]): LaminaSuelta[] {
  if (!vs.vigas.length) return [];
  const d = { ...DATOS_ARMADO, ...p.obra?.armado };
  const ids = (gs: readonly GrupoPorticos[]) => gs.flatMap((g) => [g.primero, ...g.iguales].map((x) => x.portico.id));
  const suHormigon = (gs: readonly GrupoPorticos[]) => [...new Set(ids(gs).map((id) => vs.datos.get(id)!.material))].map((m) => (p.modelo.materiales.some((x) => x.id === m) ? material(m) : m)).sort().join(", ");
  const r = repartirPorticos(
    agruparPorticos(vs.vigas),
    formato,
    (gs) => {
      const kg = new Map<number, number>();
      for (const g of gs) for (const a of g.primero.despiece.acero.porDiametro) kg.set(a.diametro, (kg.get(a.diametro) ?? 0) + a.kg * (1 + g.iguales.length));
      return [
        { titulo: "Datos de las vigas de cimentación", filas: [dato("Hormigón", suHormigon(gs)), dato("Acero de armar", textoGrado(d.fyk)), dato("Recubrimiento", `${d.recubrimientoZapatas} mm`), dato("Exposición", d.exposicion)] },
        ...(p.planos?.despiece ? [cuadroAcero("Acero de esta lámina", kg)] : []),
        { titulo: "Notas", filas: [`Alzados, a 1:${ESCALA_PORTICOS}; secciones, a 1:${ESCALA_SECCIONES}. Las luces entre ejes, en m; lo demás, en cm.`, "Los apoyos son las zapatas o los encepados de sus extremos, y las barras se anclan en ellos.", "En cada barra, L es su largo total, con sus patillas. Los cercos, con el desarrollo de cada uno (estimado).", "Las que son iguales se dibujan una vez."].map((texto) => ({ tipo: "nota", texto })) },
      ];
    },
    d.recubrimientoZapatas,
    nombre,
    { grupo: "vigas-cimentacion", id: (_, n) => `vigas-cimentacion-${n}`, vistas: p.planos?.vistas },
  );
  avisos.push(...r.avisos);
  for (const g of r.fuera) avisos.push(`La ${g.primero.titulo!.toLowerCase()} no cabe en la hoja a 1:${ESCALA_PORTICOS}, y no se dibuja.`);
  return r.hojas.map((h, i): LaminaSuelta => {
    // Al pincharlas se cambia su armado, no el de un vano de un pórtico
    for (const v of h.ventanas)
      for (const q of v.dibujo.primitivas) {
        if (q.de?.tipo !== "barra") continue;
        const partes = vs.partes.get(q.de.portico);
        if (partes) q.de = { tipo: "armado", de: "zapatas", partes };
        else delete q.de;
      }
    return {
      id: h.id,
      grupo: "vigas-cimentacion",
      tipo: "cimentacion",
      titulo: `Cimentación: vigas${r.hojas.length > 1 ? ` (${i + 1} de ${r.hojas.length})` : ""}`,
      escala: `1:${ESCALA_PORTICOS}, 1:${ESCALA_SECCIONES}`,
      ventanas: h.ventanas,
      cuadros: h.cuadros,
      avisos: h.grupos.flatMap((g) => g.primero.despiece.avisos.map((a) => `${g.primero.titulo}: ${a}`)),
      piezas: [...new Set(ids(h.grupos).map((id) => vs.datos.get(id)!.pieza))],
      llena: true,
    };
  });
}

function cuadros(p: ProyectoPlanos, suyas: readonly Pieza[], corridas: readonly CorridaPlano[], kg: ReadonlyMap<number, number>, material: (id: string) => string): Cuadro[] {
  const f = p.modelo;
  const d = { ...DATOS_ARMADO, ...p.obra?.armado };
  const propios = suyas.flatMap((x) => (x.tipo === "corrida" ? [p.armado?.zapatasCorridas?.[x.s.muro]?.material] : x.tipo !== "zapata" ? [x.e.material] : x.z.ids.map((id) => (p.armado?.zapatas?.[id] ?? p.armado?.zapatasCombinadas?.[id] ?? p.armado?.zapatasCorridas?.[id])?.material)));
  const hormigon = [...new Set(propios.map((m) => m ?? p.obra?.materiales?.zapatas ?? "HA-25"))].map((id) => (f.materiales.some((m) => m.id === id) ? material(id) : id)).sort().join(", ");
  const encepados = suyas.some((x) => x.tipo === "encepado" || x.tipo === "corrido");
  const corridos = [...new Set(suyas.flatMap((x) => (x.tipo === "corrida" ? [x.s.muro] : [])))];
  const mp = p.obra?.micropilotes;
  const zapatas = suyas.some((x) => x.tipo === "zapata");
  const t = p.obra?.terreno;
  const notas = [
    `Medidas en m; las barras, en cm.${suyas.some((x) => x.tipo === "zapata" || x.tipo === "corrida") ? " L es el largo de cada barra con sus patillas (pat.)." : ""}`,
    ...(zapatas ? ["En la planta, una barra de cada dirección y, en perpendicular, el ancho en que se reparten; sus patillas, abatidas. Las de x van debajo.", "Las que tienen las mismas medidas y el mismo armado se dibujan una vez."] : []),
    ...(encepados ? ["Los tirantes de un encepado van sobre los micropilotes, hasta sus caras, y suben por ellas para anclarse.", ...(p.planos?.despiece ? ["El acero de los encepados no está en el cuadro."] : [])] : []),
    ...(encepados ? [] : ["Las esperas van desde la parrilla hasta su solape con las barras de arriba."]),
    ...(suyas.some((x) => x.tipo === "corrida") ? ["Las zapatas de los muros, en sección y vistas en el sentido del muro: sus caras y sus tramos, en el esquema de los muros."] : []),
    `${encepados && !zapatas ? "Los encepados" : "Las zapatas"} apoyan sobre una capa de hormigón de limpieza, que no se dibuja.`,
  ];
  return [
    { titulo: "Datos de la cimentación", filas: [dato("Hormigón", hormigon), dato("Acero de armar", textoGrado(d.fyk)), dato("Recubrimiento", `${d.recubrimientoZapatas} mm`), dato("Exposición", d.exposicion), ...(encepados ? [dato("Micropilotes", textoMicropilote(p.armado?.micropilote, mp?.perforacion ?? DATOS_MICROPILOTES.perforacion).replace(/^p/, "P"))] : []), ...(t?.tensionAdmisible && !(encepados && !zapatas) ? [dato("Tensión admisible", `${t.tensionAdmisible} kPa`)] : [])] },
    ...(p.planos?.despiece ? [cuadroAcero("Acero de esta lámina, sin las esperas", kg)] : []),
    ...(corridos.length ? [cuadroEsquema(f, corridos)] : []),
    { titulo: "Notas", filas: notas.map((texto) => ({ tipo: "nota", texto })) },
    ...(p.planos?.despiece ? corridas : []).map((c) => cuadroDespiece(`Despiece de la zapata de ${c.muro}`, c.despiece.posiciones)),
  ];
}
