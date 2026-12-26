/**
 * La vivienda de Alhaurín el Grande: el proyecto real con el que se hizo la primera prueba de uso (una planta,
 * dos cubiertas reticulares a dos alturas y una pérgola). Sale de `ejemplos/vivienda/proyecto.json`, que no se
 * toca (lo comparan otras pruebas), con lo que le faltaba para ser una obra entera: el emplazamiento, los ejes,
 * las zapatas con sus vigas de atado y los datos del hormigón y de los planos.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { proponerEjes } from "../../src/compilador/ejes.ts";
import { ARMADO_OBRA, TERRENO, vigasCimentacion, zunchos, type J } from "./comun.ts";

export function vivienda(): J {
  let p: J = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "ejemplos", "vivienda", "proyecto.json"), "utf8"));
  delete p.$schema;
  const m = p.modelo;
  p.nombre = "Vivienda aislada de una planta";
  p.descripcion =
    "Proyecto real: vivienda de una planta en Alhaurín el Grande, con dos cubiertas reticulares a distinta altura y una pérgola. Para ver el reticular con sus ábacos y sus nervios, los petos por el borde, los pilares de dos secciones y las zapatas aisladas con vigas de atado. El terreno es de ejemplo, no de un estudio.";
  // El reticular con casetón de hormigón y el peso propio calculado (era «perdido», con 4,5 escrito)
  for (const l of m.losas) {
    if (!l.reticular) continue;
    l.reticular.caseton = "hormigon";
    delete l.pp;
  }
  m.acciones = {
    emplazamiento: { ine: "29008", municipio: "Alhaurín el Grande", altitud: 240 },
    viento: { zona: "A", aspereza: "III" },
    sismo: { terreno: "I", mu: 2 },
  };
  p.obra = {
    uso: "G1",
    materiales: { forjados: "HA-30", pilares: "HA-30", muros: "HA-30", zapatas: "HA-30" },
    armado: ARMADO_OBRA,
    hormigon: { consistencia: { cimentacion: "blanda", pilares: "fluida", forjados: "fluida" }, exposicion: { cimentacion: ["XC2"], pilares: ["XC3"], forjados: ["XC3"] }, arido: 20, cemento: "CEM II/A-S", control: "normal", vidaUtil: 50 },
    terreno: TERRENO,
  };
  m.ejes = proponerEjes(m).ejes;
  p.armado = { zapatas: Object.fromEntries(m.pilares.map((x: J) => [x.id, {}])) };
  p.planos = { promotor: "Obra de ejemplo", situacion: "Alhaurín el Grande (Málaga)", documento: "Proyecto de ejecución" };
  p = zunchos(p);
  return vigasCimentacion(p, ATADOS);
}

/** Las vigas de atado: el perímetro de la vivienda y las dos filas de dentro. */
const ATADOS = (
  "1-2 2-3 3-4 4-5 5-6 1-7 2-10 3-11 4-12 5-8 6-9 9-17 10-11 11-12 12-13 11-14 12-15 13-16 14-15 15-16 16-17 " +
  "14-18 15-19 16-20 17-21 18-19 19-20 20-21 18-22 19-23 22-23"
)
  .split(" ")
  .map((x) => x.split("-").map((n) => `P${n}`) as [string, string]);
