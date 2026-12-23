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
/** Las tres medidas de un reticular, en una fila. */
export const esTercio = (clave: string, tipo: string | undefined): boolean => tipo === "reticular" && (clave === "intereje" || clave === "nervio" || clave === "capa");

/** La ayuda visible de un campo, sólo donde el nombre no basta; corta, porque va a media anchura. */
const BREVES: Partial<Record<NombreTabla, Readonly<Record<string, string>>>> = {
  pilares: { giro: "Del canto h, desde +X." },
  vigas: { insercion: "«Superior»: cuelga entera bajo la cara del forjado." },
  barras: { giro: "Alrededor de su eje.", soloTraccion: "Avisa si queda comprimida." },
  forjados: { direccion: "Nervios, viguetas o eje 1.", paso: "Un cruce de nervios.", desnivel: "Negativo, más bajo." },
  cargas: { z0: "Sobre la base del muro." },
};
/** Lo mismo en «Datos de la obra» y en la ficha de viento, nieve y sismo, por el id del control. */
const BREVES_OBRA: Readonly<Record<string, string>> = {
  "o-nombre": "Sale en la barra de título y en el informe.",
  "o-uso": "Propone la sobrecarga de uso y sus ψ.",
  "e-prov": "Da la zona eólica y la de invierno.",
  "e-mun": "Da ab y K del sismo.",
  "e-alt": "Decide la nieve y el ψ de su caso.",
  "o-ter-tensionAdmisible": "Presión total que admite el terreno.",
  "o-ter-tensionAdmisibleSismo": "En las combinaciones sísmicas.",
  "o-ter-pesoEspecifico": "Las que cargan sobre las zapatas.",
  "o-ter-rozamiento": "Frente al deslizamiento.",
  "o-ter-tierras": "Espesor sobre su cara de arriba.",
  "o-rec-zap": "De la cara de las zapatas a la barra.",
  "o-rec-tie": "En la cara que recibe el empuje.",
  "o-zap-balasto": "Rigidez del terreno, del estudio geotécnico.",
  "v-zona": "La velocidad del viento de la zona.",
  "v-qb": "La presión de partida, 0,5·δ·vb².",
  "v-asp": "A más obstáculos alrededor, menos viento.",
  "v-ras": "Desde ella se mide la altura.",
  "n-zona": "Con la altitud, da la nieve.",
  "n-sk": "La nieve sobre terreno horizontal.",
  "n-exp": "Si el viento barre o no la cubierta.",
  "s-ab": "Vacía, la del municipio.",
  "s-k": "Vacío, el del municipio.",
  "s-terr": "Los 30 m de debajo; más blando, más sismo.",
  "s-mu": "A más ductilidad, menos fuerza y más armado.",
  "s-imp": "Especial: hospitales, bomberos…",
  "s-sis": "Sólo para contrastar el resultado.",
  "s-om": "Vacío, un 5 %.",
  "s-reg": "Cómo se suman los modos.",
  "s-exc": "De las masas, a un lado y al otro.",
};
export const breveObra = (idControl: string): string | undefined => BREVES_OBRA[idControl];
export const breve = (tabla: NombreTabla, clave: string): string | undefined => BREVES[tabla]?.[clave];
