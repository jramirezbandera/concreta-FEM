/**
 * Las cargas repartidas por planta del DB SE-AE (texto de abril de 2009): la sobrecarga de uso de la
 * tabla 3.1 y, de la tabla C.5 y el art. 2.1-3, lo permanente que suele ir encima de un forjado.
 *
 * Copiado de Concreta (`src/lib/acciones/tablasCargas.ts`, commit 5e5331f8; citado en `NOTICE`):
 * sólo los valores uniformes que pone el diálogo «Por plantas». No se copian las cargas
 * concentradas, las lineales (cerramientos, petos) ni los rellenos: ésas no van repartidas por planta.
 */
import type { CategoriaUso } from "../combinaciones/psi.ts";

/** Una fila de la tabla 3.1 (o varias de la misma categoría y el mismo valor). */
export interface UsoPlanta {
  clave: string;
  /** Las subcategorías de la tabla, como se rotulan. */
  codigo: string;
  /** Con qué ψ va (tabla 4.2); null, los del uso desde el que se accede (F, nota 2). */
  categoria: CategoriaUso | null;
  /** Carga uniforme, kN/m². En la G, la de menos de 20° (`sobrecargaCubierta`). */
  q: number;
  /** Cómo se pregunta. */
  nombre: string;
  descripcion: string;
}

export const USOS_PLANTA: readonly UsoPlanta[] = [
  { clave: "A1", codigo: "A1", categoria: "A", q: 2, nombre: "Viviendas", descripcion: "Viviendas y zonas de habitaciones en hospitales y hoteles" },
  { clave: "A2", codigo: "A2", categoria: "A", q: 3, nombre: "Trasteros", descripcion: "Trasteros" },
  { clave: "B", codigo: "B", categoria: "B", q: 2, nombre: "Oficinas", descripcion: "Zonas administrativas" },
  { clave: "C1", codigo: "C1", categoria: "C", q: 3, nombre: "Mesas y sillas", descripcion: "Zonas de acceso al público con mesas y sillas" },
  { clave: "C2", codigo: "C2", categoria: "C", q: 4, nombre: "Asientos fijos", descripcion: "Zonas de acceso al público con asientos fijos" },
  { clave: "C3", codigo: "C3, C4 y C5", categoria: "C", q: 5, nombre: "Vestíbulos, gimnasios", descripcion: "Zonas sin obstáculos (vestíbulos, salas de exposición), gimnasios y zonas de aglomeración" },
  { clave: "D", codigo: "D1 y D2", categoria: "D", q: 5, nombre: "Comercial", descripcion: "Locales comerciales, supermercados y grandes superficies" },
  { clave: "E", codigo: "E", categoria: "E", q: 2, nombre: "Garaje", descripcion: "Tráfico y aparcamiento de vehículos ligeros (menos de 30 kN)" },
  { clave: "F", codigo: "F", categoria: null, q: 1, nombre: "Terraza privada", descripcion: "Cubiertas transitables accesibles sólo privadamente, con los ψ del uso desde el que se accede" },
  { clave: "G", codigo: "G1 y G2", categoria: "G1", q: 1, nombre: "Cubierta, conservación", descripcion: "1 kN/m² hasta 20° de inclinación, nada desde 40° y, entre medias, interpolado (nota 3)" },
  { clave: "GL", codigo: "G1", categoria: "G1", q: 0.4, nombre: "Cubierta ligera", descripcion: "Cubierta ligera sobre correas, sin forjado, sólo para conservación" },
];

/** La sobrecarga de la categoría G (tabla 3.1, nota 3) con esa inclinación en grados, kN/m², a la centésima. */
export function sobrecargaCubierta(grados: number): number {
  return Math.round(100 * Math.min(1, Math.max(0, (40 - grados) / 20))) / 100;
}

/** Lo permanente que se suma encima de un forjado, kN/m². */
export interface PermanentePlanta {
  clave: string;
  nombre: string;
  q: number;
  descripcion: string;
  en: "planta" | "cubierta";
}

export const PERMANENTES_PLANTA: readonly PermanentePlanta[] = [
  { clave: "solado", nombre: "Solado sobre mortero", q: 1, en: "planta", descripcion: "Pavimento de madera, cerámico o hidráulico sobre capa de mortero; grueso total de menos de 8 cm (tabla C.5)" },
  { clave: "tabiqueria", nombre: "Tabiquería", q: 1, en: "planta", descripcion: "En viviendas, 1,0 kN por m² de superficie construida (art. 2.1-3)" },
  { clave: "lamina", nombre: "Lámina o moqueta", q: 0.5, en: "planta", descripcion: "Lámina pegada o moqueta; grueso total de menos de 3 cm (tabla C.5)" },
  { clave: "piedra", nombre: "Piedra o peldañeado", q: 1.5, en: "planta", descripcion: "Placas de piedra, o peldañeado; grueso total de menos de 15 cm (tabla C.5)" },
  { clave: "planaVista", nombre: "Lámina vista", q: 1.5, en: "cubierta", descripcion: "Cubierta plana, recrecido, con impermeabilización vista protegida (tabla C.5)" },
  { clave: "planaGrava", nombre: "Invertida, con grava", q: 2.5, en: "cubierta", descripcion: "Cubierta plana, a la catalana o invertida con acabado de grava (tabla C.5)" },
  { clave: "ligera", nombre: "Faldón ligero", q: 1, en: "cubierta", descripcion: "Faldones de chapa, tablero o paneles ligeros, en proyección horizontal (tabla C.5)" },
  { clave: "teja", nombre: "Faldón de teja", q: 2, en: "cubierta", descripcion: "Faldones de placas, teja o pizarra, en proyección horizontal (tabla C.5)" },
  { clave: "palomeros", nombre: "Teja sobre palomeros", q: 3, en: "cubierta", descripcion: "Faldones de teja sobre tableros y tabiques palomeros, en proyección horizontal (tabla C.5)" },
];
