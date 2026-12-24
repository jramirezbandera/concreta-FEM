/** FA2: los dos edificios del cálculo aparte (`oraculo_fabrica.py`) y de sus pruebas. */
import type { ModeloFisico } from "../../src/compilador/fisico.ts";
import type { DatosFabricaMuro, FabricaObra } from "../../src/comprobaciones/fabrica/datos.ts";
import { edificio } from "./modelos.ts";

const ACCIONES: Record<string, unknown> = {
  G: { tipo: "G" },
  Q: { tipo: "Q", psi: "uso-A" },
  WX: { tipo: "W", psi: "viento", familia: "W", direccion: "X" },
  WY: { tipo: "W", psi: "viento", familia: "W", direccion: "Y" },
};

export interface VarianteFabrica {
  nombre: string;
  fisico: ModeloFisico;
  obra?: FabricaObra;
  datos?: DatosFabricaMuro;
}

/** El edificio de `modelos.ts` con sus casos en combinaciones y el muro de una fábrica del DB SE-F. */
export function conFabrica(donde: "interior" | "extremo", t: number, material: Record<string, unknown>, cambio: Partial<ModeloFisico> = {}, huecos?: unknown): ModeloFisico {
  const e = edificio(donde, t, 4);
  return {
    ...e,
    materiales: e.materiales.map((m) => (m.id === "FAB" ? { id: "FAB", tipo: "fabrica", ...material } : m)),
    casos: e.casos.map((c) => ({ ...c, accion: ACCIONES[c.id] })),
    muros: e.muros!.map((w) => ({ ...w, ...(huecos ? { huecos } : {}) })),
    ...cambio,
  } as ModeloFisico;
}

export const VARIANTES: VarianteFabrica[] = [
  // Un muro de extremo de ladrillo, con los valores por defecto
  { nombre: "extremo", fisico: conFabrica("extremo", 0.24, { pieza: "perforado", fb: 10, fm: 5 }) },
  // Uno interior de bloque hueco de 14 (fluencia, λ > 15), con una puerta, una ventana y un machón corto entre las dos,
  // ejecución C y la entrega escrita
  {
    nombre: "interior-huecos",
    fisico: conFabrica("interior", 0.14, { pieza: "bloque-hueco", fb: 25, fm: 15 }, {}, [
      { desde: 3, hasta: 4, z0: 0, z1: 2.1 },
      { desde: 4.6, hasta: 6, z0: 1, z1: 2.1 },
    ]),
    obra: { control: "I", ejecucion: "C" },
    datos: { entrega: 140 },
  },
  // De extremo, con la tabica remetida 80 mm
  { nombre: "extremo-remetido", fisico: conFabrica("extremo", 0.29, { pieza: "macizo", fk: 5 }), obra: { control: "I", ejecucion: "A" }, datos: { entrega: 210, interior: true } },
];
