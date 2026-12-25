/** Fase PL, PL8 (`docs/fem3d/planos.md` §22): los cuadros de la lámina de una cubierta. Puro. */
import { nombresSeguidos, piezasPerfil, resumenPerfiles } from "../comprobaciones/medicionPerfiles.ts";
import type { Cubierta, PlantaCubierta } from "./cubierta.ts";
import type { Primitiva, Vec2 } from "./dibujo.ts";
import type { Cuadro, FilaCuadro } from "./formato.ts";
import type { ProyectoPlanos } from "./juego.ts";
import { SIMBOLO_PENDIENTE } from "./laminasForjados.ts";
import { textoPendiente, textoSeccion } from "./replanteo.ts";

const m = (x: number, d = 2) => x.toFixed(d).replace(".", ",");
const linea = (capa: Extract<Primitiva, { tipo: "linea" }>["capa"], puntos: Vec2[]): Primitiva => ({ tipo: "linea", capa, puntos });

/** «Cubierta: FA1 y FA2», por sus faldones: la planta en que se dibujan no dice nada (los de un porche pueden ir en la cimentación). */
export const tituloCubierta = (c: Cubierta): string => `Cubierta: ${c.faldones.length > 6 ? `${c.faldones.length} faldones` : nombresSeguidos(c.faldones.map((x) => x.nombre))}`;

export function cuadrosCubierta(p: ProyectoPlanos, c: Cubierta, r: PlantaCubierta, escala: number, material: (id: string) => string): Cuadro[] {
  const f = p.modelo;
  const suyas = new Set(c.piezas.map((x) => x.id));
  const medidas = piezasPerfil(f).piezas.filter((x) => (x.clase === "barras" || x.clase === "vigas") && suyas.has(x.id));
  const solas = c.piezas.some((x) => x.ancho * 1000 < 1.8 * escala);
  const faldon = (x: PlantaCubierta["separaciones"][number]) => `${x.que} cada ${m(x.de)}${x.a - x.de > 0.005 ? ` a ${m(x.a)}` : ""} m${x.que === "correas" ? " por el faldón" : ""}`;
  return [
    {
      titulo: "Faldones",
      filas: c.faldones.map((x): FilaCuadro => {
        const s = r.separaciones.find((y) => y.faldon === x);
        return { tipo: "dato", nombre: x.nombre, valor: `${textoPendiente(Math.hypot(x.g.plano[0], x.g.plano[1]))}; ${m(x.g.areaReal, 1)} m² reales${s ? `; ${faldon(s)}` : ""}` };
      }),
    },
    {
      titulo: "Piezas de la cubierta",
      filas: [
        ...resumenPerfiles(f, medidas, textoSeccion).flatMap((x) => [
          { tipo: "nota" as const, texto: `${material(x.material)}:` },
          ...x.secciones.flatMap((s) => s.grupos.map((g): FilaCuadro => ({ tipo: "dato", nombre: s.nombre, valor: `${g.ids.length} × ${m(g.largo)} m: ${nombresSeguidos(g.ids)}` }))),
        ]),
      ],
    },
    {
      titulo: "Símbolos",
      filas: [
        { tipo: "simbolo", dibujo: [linea("barras", [[0, 4], [10, 4]]), linea("barras", [[0, 1], [10, 1]])], texto: "Correa, par, hilera o durmiente: ancho × canto, en cm, o su perfil" },
        ...(solas ? [{ tipo: "simbolo" as const, dibujo: [linea("barras", [[0, 0.5], [10, 4.5]])], texto: "Pieza delgada (una diagonal), por su eje" }] : []),
        { tipo: "simbolo", dibujo: SIMBOLO_PENDIENTE, texto: "Hacia dónde sube el faldón, y su pendiente" },
        ...((f.pilares ?? []).some((x) => x.hasta === c.planta || x.desde === c.planta) ? [{ tipo: "simbolo" as const, dibujo: [{ ...linea("pilaresDebajo", [[2.5, 0], [7.5, 0], [7.5, 5], [2.5, 5]]), cerrada: true } as Primitiva], texto: "Pilar, debajo de la cubierta" }] : []),
      ],
    },
    {
      titulo: "Notas",
      filas: [
        `Cotas en metros. Escala 1:${escala}. Las cotas, en planta.`,
        "Las alturas, en el plano de los ejes de las piezas en que apoya el tablero.",
        "Los largos, a ejes: sin descontar encuentros ni cortes.",
        "Lo que queda por debajo de los faldones (tirantes, nudillos, enanos) está en el replanteo de la planta y en los alzados.",
        "Las uniones no están calculadas ni dibujadas.",
      ].map((texto) => ({ tipo: "nota", texto })),
    },
  ];
}
