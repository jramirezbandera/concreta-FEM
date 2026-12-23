/**
 * Cómo se presenta la ficha de cada objeto en Propiedades (interfaz v5): qué va de dos en dos y la
 * línea de ayuda que se ve bajo un campo. Lo demás (qué campos hay, qué admiten y su ayuda larga, en el
 * globo del nombre) es de las tablas (`src/editor/tablas.ts`).
 */
import type { NombreTabla } from "../../../src/editor/tablas.ts";

/** Los campos cortos, a media anchura: x junto a y, desde junto a hasta. */
const MEDIOS: ReadonlySet<string> = new Set(
  "id nombre planta tipo caso x y giro desde hasta espesor material seccion insercion intereje nervio capa xInicio yInicio xFin yFin z0 z1 p0 p1 libInicio libFin libBase libCabeza direccion paso desnivel pp soloTraccion nivelInicio nivelFin cambioSeccion nivelCabeza sobre lado balasto tension horizontal altura cota diafragma".split(" "),
);
export const esMedio = (clave: string): boolean => MEDIOS.has(clave);

/** La ayuda visible de un campo, sólo donde el nombre no basta; corta, porque va a media anchura. */
const BREVES: Partial<Record<NombreTabla, Readonly<Record<string, string>>>> = {
  pilares: { giro: "Del canto h, desde +X." },
  vigas: { insercion: "«Superior»: cuelga entera bajo la cara del forjado." },
  barras: { giro: "Alrededor de su eje.", soloTraccion: "Avisa si queda comprimida." },
  forjados: { direccion: "Nervios, viguetas o eje 1.", paso: "Un cruce de nervios.", desnivel: "Negativo, más bajo." },
  cargas: { z0: "Sobre la base del muro." },
};
export const breve = (tabla: NombreTabla, clave: string): string | undefined => BREVES[tabla]?.[clave];
