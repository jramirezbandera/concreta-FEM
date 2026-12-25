/** ES3 (`docs/fem3d/escaleras.md` §12): las escaleras repartidas en láminas, con sus datos y su acero. */
import { DATOS_ARMADO, textoArmadoViga } from "../comprobaciones/armado.ts";
import { pesoBarra } from "../comprobaciones/despieceVigas.ts";
import { textoGrado } from "./materiales.ts";
import { detalleEscalera, ESCALAS_ESCALERA, escalerasPlano, type EscaleraPlano } from "./escaleras.ts";
import { claveEscalera } from "./estado.ts";
import type { Cuadro, FilaCuadro, Papel } from "./formato.ts";
import { colocarDetalles, colocarEnHojas, recolocar } from "./hojas.ts";
import type { ProyectoPlanos } from "./juego.ts";
import { cuadroAcero, type LaminaSuelta } from "./laminasPilares.ts";

const dato = (nombre: string, valor: string): FilaCuadro => ({ tipo: "dato", nombre, valor });

export function laminasEscaleras(p: ProyectoPlanos, formato: Papel, material: (id: string) => string, nombre: (planta: string) => string): { laminas: LaminaSuelta[]; avisos: string[] } {
  const { escaleras, sin } = escalerasPlano(p.modelo, p.armado, p.obra);
  const avisos = sin.length ? [`Escaleras sin armado, sin dibujar: ${sin.join(", ")}.`] : [];
  if (!escaleras.length) return { laminas: [], avisos };
  const { escala, detalles, reparto } = colocarDetalles(escaleras, ESCALAS_ESCALERA, (x, k) => detalleEscalera(x, k, nombre, !!p.planos?.despiece), formato, Math.max(1, escaleras.length));
  for (const i of reparto.fuera) avisos.push(`La escalera ${escaleras[i]!.nombre} no cabe en la hoja: usa un formato mayor.`);
  const laminas = recolocar(reparto.hojas, detalles, "escaleras", p.planos?.vistas, formato, avisos, (i) => `La escalera ${escaleras[i]!.nombre}`).map(({ id, h }): LaminaSuelta => {
    const suyas = [...new Set(h.map((x) => escaleras[x.i]!))];
    const ids = suyas.map((x) => x.nombre);
    const kg = new Map<number, number>();
    for (const x of suyas) for (const b of x.piso.posiciones) kg.set(b.diametro, (kg.get(b.diametro) ?? 0) + b.n * b.largo * pesoBarra(b.diametro));
    return {
      id,
      grupo: "escaleras",
      tipo: "escaleras",
      titulo: `Escaleras: ${ids.join(", ")}`,
      escala: `1:${escala}`,
      ventanas: colocarEnHojas(h, detalles, formato),
      cuadros: cuadros(p, suyas, kg, material),
      avisos: suyas.flatMap((x) => x.avisos.map((a) => `Escalera ${x.e.id}: ${a}`)),
      piezas: [...new Set(suyas.map((x) => claveEscalera(x.e.id)))],
    };
  });
  return { laminas, avisos };
}

function cuadros(p: ProyectoPlanos, suyas: readonly EscaleraPlano[], kg: ReadonlyMap<number, number>, material: (id: string) => string): Cuadro[] {
  const d = { ...DATOS_ARMADO, ...p.obra?.armado };
  const muretes = suyas.flatMap((x) => (x.e.rellano?.apoyo === "murete" ? [x.e.rellano] : []));
  const desliza = [...new Set(suyas.filter((x) => x.e.deslizante).map((x) => x.e.id))];
  const notas = [
    "La barra que tira en un rincón no lo sigue: cruza recta y se ancla en la cara de enfrente. Por fuera de un quiebro sí se dobla.",
    "Los peldaños se hormigonan a la vez que la losa. El reparto dobla en los cantos de la losa.",
    "Las esperas entran en el forjado o en el cimiento del arranque; en un forjado, hasta su cara de abajo. El cimiento del arranque y del murete no está en este plano.",
    ...(suyas.some((x) => x.e.rellano?.apoyo === "muro") ? ["El rellano se une al muro con esperas que hay que dejar en él: no están en este plano."] : []),
    ...(desliza.length ? [`${desliza.join(", ")}: desliza en su llegada. Ninguna barra cruza esa junta, que tiene que abrir lo que se muevan entre sí los dos forjados con el sismo.`] : []),
  ];
  return [
    {
      titulo: "Datos de las escaleras",
      filas: [
        dato("Hormigón", [...new Set(suyas.map((x) => material(x.e.material)))].join(", ")),
        dato("Acero de armar", textoGrado(d.fyk)),
        dato("Recubrimiento", `${d.recubrimiento} mm`),
        ...(muretes.length ? [dato("Murete", [...new Set(muretes.map((m) => `${(100 * m.espesor).toFixed(1).replace(/\.0$/, "").replace(".", ",")} cm, ${material(m.material)}`))].join("; "))] : []),
      ],
    },
    ...suyas.flatMap((x, i): Cuadro[] => (suyas.findIndex((y) => y.e === x.e) === i && x.e.rellano?.apoyo === "viga" && x.armado.viga ? [{ titulo: `Viga del rellano de ${x.e.id}`, filas: [dato("Sección", `${100 * x.e.rellano.b} × ${100 * x.e.rellano.h} cm`), dato("Entre", x.e.rellano.pilares.join(" y ")), { tipo: "nota", texto: textoArmadoViga(x.armado.viga) }] }] : [])),
    { titulo: "Notas", filas: notas.map((texto) => ({ tipo: "nota", texto })) },
    ...(p.planos?.despiece ? [cuadroAcero(`Acero de ${suyas.map((x) => x.nombre).join(", ")}`, kg)] : []),
  ];
}
