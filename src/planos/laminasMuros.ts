/** Fase PL, PL4 (`docs/fem3d/planos.md` §13): los muros de hormigón repartidos en láminas, con su despiece. */
import { DATOS_ARMADO } from "../comprobaciones/armado.ts";
import type { PosicionDespiece } from "../comprobaciones/despieceMuros.ts";
import { claveMuro } from "./estado.ts";
import { enEstantes } from "./estantes.ts";
import { cuadroDespiece } from "./formas.ts";
import type { Cuadro, FilaCuadro, Formato } from "./formato.ts";
import { colocarEnHojas, huecoDibujo } from "./hojas.ts";
import type { ProyectoPlanos } from "./juego.ts";
import { cuadroAcero, type LaminaSuelta } from "./laminasPilares.ts";
import { textoGrado } from "./materiales.ts";
import { cuadroEsquema, detalleTrozo, ESCALA_MUROS, murosPlano, seccionMuro, trozosMuro, type MuroPlano } from "./muros.ts";

const dato = (nombre: string, valor: string): FilaCuadro => ({ tipo: "dato", nombre, valor });
const metros = (x: number) => x.toFixed(2).replace("-", "−").replace(".", ",");

/** Las posiciones de un muro, con el sitio de cada refuerzo: en el alzado sólo va su número. */
function posiciones(m: MuroPlano): PosicionDespiece[] {
  return m.despiece.posiciones.map((p) => {
    const i = /^refuerzos\.(\d+)/.exec(p.origen)?.[1];
    const r = i === undefined ? undefined : m.armado.refuerzos?.[Number(i)];
    if (!r) return p;
    const t = m.tramos.findIndex(([a, b]) => (r.s[0] + r.s[1]) / 2 >= a - 1e-6 && (r.s[0] + r.s[1]) / 2 <= b + 1e-6);
    const s0 = m.tramos[Math.max(0, t)]![0];
    return { ...p, que: `R${Number(i) + 1}, ${r.direccion}, cara ${r.cara}. De ${metros(Math.max(0, r.s[0] - s0))} a ${metros(r.s[1] - s0)} m${m.tramos.length > 1 ? ` del tramo ${t + 1}` : ""}; cota de ${metros(r.z[0])} a ${metros(r.z[1])}` };
  });
}

export function laminasMuros(p: ProyectoPlanos, formato: Formato, material: (id: string) => string, nombre: (planta: string) => string): { laminas: LaminaSuelta[]; avisos: string[] } {
  const f = p.modelo;
  const { muros, sin } = murosPlano(f, p.armado, p.obra);
  const avisos = sin.length ? [`Muros sin armado, sin dibujar: ${sin.join(", ")}.`] : [];
  if (!muros.length) return { laminas: [], avisos };
  const { W, H } = huecoDibujo(formato);
  const piezas = muros.flatMap((m) => [...trozosMuro(m, W).map((q) => ({ m, d: detalleTrozo(q, nombre) })), { m, d: seccionMuro(m) }]);
  const reparto = enEstantes(piezas.map((x) => x.d), W, H, 11);
  for (const m of new Set(reparto.fuera.map((i) => piezas[i]!.m))) avisos.push(`El muro ${m.g.muro} no cabe en la hoja a 1:${ESCALA_MUROS}: usa un formato mayor.`);
  const puestos = new Set<string>();
  const laminas = reparto.hojas.map((h, i): LaminaSuelta => {
    const suyos = [...new Set(h.map((x) => piezas[x.i]!.m))];
    const nuevos = suyos.filter((m) => !puestos.has(m.g.muro));
    nuevos.forEach((m) => puestos.add(m.g.muro));
    const kg = new Map<number, number>();
    for (const m of nuevos) for (const a of m.despiece.acero.porDiametro) kg.set(a.diametro, (kg.get(a.diametro) ?? 0) + a.kg);
    return {
      id: `muros-${i + 1}`,
      tipo: "muros",
      titulo: `Muros: ${suyos.map((m) => m.g.muro).join(", ")}${reparto.hojas.length > 1 ? ` (${i + 1} de ${reparto.hojas.length})` : ""}`,
      escala: `1:${ESCALA_MUROS}, 1:20`,
      ventanas: colocarEnHojas(h, piezas.map((x) => x.d), formato),
      cuadros: cuadros(p, suyos, nuevos, kg, material),
      avisos: nuevos.flatMap((m) => m.despiece.avisos.map((a) => `Muro ${m.g.muro}: ${a}`)),
      piezas: suyos.map((m) => claveMuro(m.g.muro)),
    };
  });
  return { laminas, avisos };
}

function cuadros(p: ProyectoPlanos, suyos: readonly MuroPlano[], nuevos: readonly MuroPlano[], kg: ReadonlyMap<number, number>, material: (id: string) => string): Cuadro[] {
  const d = { ...DATOS_ARMADO, ...p.obra?.armado };
  const refuerzos = suyos.some((m) => m.armado.refuerzos?.length);
  const notas = [
    `Alzados, a 1:${ESCALA_MUROS}; secciones, a 1:20. Medidas en m; las barras, en cm.`,
    "Los alzados se ven desde la cara derecha de cada tramo, con su principio a la izquierda.",
    "En el alzado, una barra de cada parrilla: en las verticales, su solape con la de encima. Las horizontales van por fuera de las verticales y doblan en las esquinas, como dice su forma en el despiece.",
    ...(refuerzos ? ["R1, R2…: refuerzos que se suman a la parrilla en el recuadro a trazos. Sus barras salen de él lo que piden para anclarse."] : []),
  ];
  return [
    { titulo: "Datos de los muros", filas: [dato("Hormigón", [...new Set(suyos.map((m) => material(m.muro.material)))].sort().join(", ")), dato("Acero de armar", textoGrado(d.fyk)), dato("Recubrimiento", `${d.recubrimiento} mm${d.recubrimientoTierras !== undefined ? `; contra el terreno, ${d.recubrimientoTierras} mm` : ""}`), dato("Exposición", d.exposicion)] },
    cuadroEsquema(p.modelo, suyos.map((m) => m.g.muro)),
    { titulo: "Notas", filas: notas.map((texto) => ({ tipo: "nota", texto })) },
    ...(nuevos.length ? [cuadroAcero(`Acero de ${nuevos.map((m) => m.g.muro).join(", ")}`, kg)] : []),
    ...nuevos.map((m) => cuadroDespiece(`Despiece de ${m.g.muro}`, posiciones(m))),
  ];
}
