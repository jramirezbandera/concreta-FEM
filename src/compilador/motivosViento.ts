/**
 * Por qué el viento del programa es el que es (VC4, `docs/fem3d/viento-cubiertas.md` §10): cada decisión que toma al
 * calcularlo, con su motivo y su artículo, para que quien firma la vea y la pueda revisar. Las escribe
 * `vientoCaras.ts` en el sitio donde las toma, con los mismos datos: no se deducen después de los números.
 *
 * `revisar` marca lo que el programa ha supuesto sin que nadie se lo diga, o lo que no sale de la norma española.
 *
 * Puro: sin IO.
 */
import type { Sentido } from "./vientoCaras.ts";

export interface Decision {
  /** Lo que ha tomado, en pocas palabras. */
  que: string;
  porque: string;
  norma?: string;
  revisar?: true;
}

const coma = (x: number, d = 2) => String(Number(x.toFixed(d))).replace(".", ",").replace("-", "−");
const menos = (s: string) => s.replace("-", "−");
const lista = (xs: readonly string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}` : (xs[0] ?? ""));

export type FormaCubierta = "plana" | "un-agua" | "dos-aguas" | "limahoya" | "cuatro-aguas" | "otra";

const FORMA: Record<Exclude<FormaCubierta, "otra">, { que: string; porque: string; tabla: string; porche?: string }> = {
  plana: { que: "Cubierta plana", porque: "Tiene menos de 5° de pendiente. Con los bordes en arista: un antepecho bajaría la succión y no se cuenta.", tabla: "D.4" },
  "un-agua": { que: "Cubierta a un agua", porque: "Toda baja hacia el mismo lado.", tabla: "D.5", porche: "D.10" },
  "dos-aguas": { que: "Cubierta a dos aguas", porque: "Dos aguas que se tocan en la cumbrera y bajan hacia fuera.", tabla: "D.6", porche: "D.11" },
  limahoya: { que: "Cubierta a dos aguas hacia dentro", porque: "Dos aguas que se tocan en una limahoya: en la tabla, con la pendiente negativa.", tabla: "D.6", porche: "D.11" },
  "cuatro-aguas": { que: "Cubierta a cuatro aguas", porque: "Cuatro aguas que bajan hacia fuera, dos a dos.", tabla: "D.7" },
};

interface DeCara {
  /** Los demás faldones de su cubierta. */
  con: readonly string[];
  /** Los sentidos con el coeficiente escrito. */
  aMano: readonly Sentido[];
  h: number;
  qb: number;
  ce: number;
  qe: number;
}

const A_MANO = "Coeficiente a mano";
/** `con` va siempre al final de la primera decisión: `gruposDecisiones` lo quita. */
const aMano = (c: DeCara): Decision[] =>
  c.aMano.length ? [{ que: `${A_MANO} con ${lista(c.aMano.map(menos))}`, porque: "Está escrito en su ficha: en ese sentido no se usan los de la norma ni la presión de dentro." }] : [];

const presion = (c: DeCara, donde: string): Decision => ({ que: `Presión a ${coma(c.h)} m de altura`, porque: `${donde}. qe = qb · ce = ${coma(c.qb)} · ${coma(c.ce)} = ${coma(c.qe)} kN/m².`, norma: "3.3.2 y D.2" });

const interior = (huecos: readonly { id: string; area: number }[]): Decision =>
  huecos.length
    ? { que: "Con el viento dentro y sin él", porque: `${lista(huecos.map((x) => `${x.id} tiene ${coma(x.area, 1)} m² de grandes huecos`))}. Van los casos con los huecos abiertos y con los huecos cerrados: no se sabe cuál es peor.`, norma: "3.3.5-3 y 4" }
    : { que: "Edificio cerrado", porque: "Ninguna fachada tiene escritos grandes huecos, así que dentro no hay presión. Si hay un portón o un frente que pueda quedar abierto, escríbalo en su fachada.", norma: "3.3.5-3", revisar: true };

const CERRADO_FORJADO: Decision = { que: "Edificio cerrado", porque: "Dentro no se cuenta presión. Si hay un portón o un frente que pueda quedar abierto, el viento que entra empuja la cubierta hacia arriba: añádalo a mano en un caso de viento. Un porche, sin paredes, lleva otros coeficientes que en un forjado no se ponen.", norma: "3.3.5-3", revisar: true };

export function decisionesCubierta(c: DeCara & { forma: FormaCubierta; pendiente: number; girada: number; alero: boolean; dosSignos: boolean; huecos: readonly { id: string; area: number }[]; forjado?: { tipo: "losa" | "pano"; area: number; sola: boolean } }): Decision[] {
  const f = c.forma === "otra" ? null : FORMA[c.forma];
  const todo = c.aMano.length === 4;
  return [
    c.forjado?.sola
      ? { que: `Cada agua, como si estuviera sola${c.con.length ? `, con ${lista(c.con)}` : ""}`, porque: `La cubierta no es de una, de dos ni de cuatro aguas, y la norma no da otra. Una cubierta a un agua es la que más tira. ${coma(c.pendiente, 1)}° de pendiente.`, norma: "tabla D.5", revisar: true as const }
      : f
      ? { que: `${f.que}${c.con.length ? `, con ${lista(c.con)}` : ""}`, porque: `${f.porque}${c.forma === "plana" ? "" : ` ${coma(Math.abs(c.pendiente), 1)}° de pendiente.`}`, norma: `tabla ${f.tabla}` }
      : { que: "Cubierta sin tabla en la norma", porque: "No es plana, ni a una, dos o cuatro aguas: sólo vale lo escrito a mano." },
    ...(todo || c.girada <= 2 ? [] : [{ que: `Cubierta girada ${coma(c.girada, 0)}°`, porque: "Con cada sentido del viento, el caso de la tabla que le cae más cerca; las zonas van con la cubierta.", norma: "D.3-2" }]),
    presion(c, "La coronación de la cubierta sobre la rasante"),
    ...(todo ? [] : [c.forjado && !c.huecos.length ? CERRADO_FORJADO : interior(c.huecos)]),
    ...(c.dosSignos && !todo ? [{ que: "Con succión y con presión", porque: "A esta pendiente la tabla da las dos. Va cada una en su caso, sin mezclarlas en un faldón.", norma: "D.3-2" }] : []),
    ...(c.alero && !todo ? [{ que: "El alero, también por debajo", porque: "Lleva la presión de la fachada que tiene al lado. La norma española no lo dice; se usa la europea.", norma: "UNE-EN 1991-1-4, 7.2.1(3)", revisar: true as const }] : []),
    ...(c.forjado
      ? [
          c.forjado.tipo === "pano"
            ? { que: `Viguetas de ${coma(c.forjado.area, 1)} m²`, porque: "Cuanto menos forjado recoge una vigueta, más viento por m². El área es el intereje por su menor vano; las vigas que las recogen llevan lo mismo, del lado de la seguridad.", norma: "D.3-3 y 4" }
            : { que: "Losa, con los coeficientes de 10 m²", porque: "Reparte la carga en más de 10 m², y con esa área la tabla da ya su menor valor.", norma: "D.3-3 y 4" },
          { que: "El empuje de lado, sin repetirlo", porque: "Sale de esta misma presión, que va perpendicular al faldón. En la fuerza de su planta cuentan sólo las paredes: las fachadas y lo que sube el hastial." },
        ]
      : []),
    ...(todo || c.forjado ? [] : [{ que: "Cada pieza, con su coeficiente", porque: "Cuanto menos tablero recoge una pieza, más viento por m². El área es el ancho que recoge por su menor vano.", norma: "D.3-3 y 4" }]),
    ...aMano(c),
  ];
}

export function decisionesPorche(c: DeCara & { forma: FormaCubierta; pendiente: number; obstruccion: number | undefined }): Decision[] {
  const f = c.forma === "otra" ? null : FORMA[c.forma];
  const dos = c.forma === "dos-aguas" || c.forma === "limahoya";
  const todo = c.aMano.length === 4;
  return [
    { que: `Porche ${c.forma === "plana" ? "plano" : dos ? `a dos aguas${c.forma === "limahoya" ? " hacia dentro" : ""}` : c.forma === "un-agua" ? "a un agua" : "sin tabla en la norma"}${c.con.length ? `, con ${lista(c.con)}` : ""}`, porque: "Está marcado como porche: el viento le da por encima y por debajo, y los coeficientes suman las dos caras.", ...(todo ? {} : { norma: `tabla ${f?.porche ?? "D.10"}` }) },
    presion(c, "La coronación del porche sobre la rasante"),
    ...(todo
      ? []
      : [
          c.obstruccion === undefined
            ? { que: "Debajo, lo más desfavorable", porque: "No está escrito cuánto hay cerrado debajo (una pared, coches, mercancía). Escribirlo puede bajar la succión.", norma: "nota de la tabla", revisar: true as const }
            : { que: `Debajo, ${c.obstruccion === 0 ? "nada cerrado" : `cerrado ${coma(c.obstruccion)} de 1`}`, porque: c.obstruccion === 0 ? "Es lo escrito en su ficha." : "Es lo escrito en su ficha. Hacia arriba se toma lo peor entre eso y nada, porque detrás del obstáculo vale lo segundo.", norma: "nota de la tabla" },
          dos
            ? { que: "Además, el viento en un solo faldón", porque: "Descompensa el porche y manda en sus pilares.", norma: "nota de la tabla D.11" }
            : { que: "Además, la resultante a un cuarto del borde", porque: "Es la que manda en los pilares de una marquesina. La norma española dice dónde actúa, no cuánto vale: el valor es el de la europea.", norma: "UNE-EN 1991-1-4, tabla 7.6", revisar: true as const },
        ]),
    { que: "Sin el viento en sus pilares y vigas", porque: "El programa no lo pone. En un porche alto o con vigas de mucho canto, añádalo a mano.", revisar: true },
    ...aMano(c),
  ];
}

export function decisionesFachada(c: DeCara & { huecos: readonly { id: string; area: number }[]; pie: "suelo" | "directo" | null; porDelante?: readonly string[] }): Decision[] {
  const todo = c.aMano.length === 4;
  return [
    ...(todo ? [] : [{ que: "Presión o succión según el sentido", porque: "De frente al viento, presión; detrás y de lado, succión. De lado, por bandas: la primera es la que más tira.", norma: "tabla D.3" }]),
    presion(c, "La coronación del edificio, en toda la pared y no la de cada altura: del lado de la seguridad"),
    ...(todo ? [] : [interior(c.huecos)]),
    c.pie
      ? { que: "Lo de abajo, al pie", porque: `La pared va de abajo arriba: ${c.pie === "suelo" ? "lo que recoge su pie pasa al suelo y no carga la estructura" : "lo que recoge su pie va al forjado en que se apoya"}.` }
      : { que: "De pilar a pilar", porque: "La pared trabaja en horizontal: todo su viento va a los pilares." },
    ...(c.porDelante?.length ? [{ que: `Pasa por delante de ${lista(c.porDelante)}`, porque: "Ese forjado sólo llega a parte de la pared y no la sujeta. La fuerza de su planta descuenta este viento donde la pared de enfrente también pasa por delante; donde no, lo lleva las dos veces, del lado de la seguridad.", revisar: true as const }] : []),
    ...aMano(c),
  ];
}

/** Lo que lleva un caso, en el orden de su nombre. */
export function partesCaso(c: { sentido: Sentido; barlovento?: "succion" | "presion" | undefined; sotavento?: "succion" | "presion" | undefined; interior?: { huecos: readonly string[]; cpi: number } | undefined; cerrado?: readonly string[] | undefined; porche?: { signo: "succion" | "presion"; forma: 0 | 1 | 2 } | undefined }): Decision[] {
  const S = { succion: "succión", presion: "presión" } as const;
  return [
    { que: `Empuja hacia ${menos(c.sentido)}`, porque: `Es el viento que viene de ${menos(c.sentido[0] === "+" ? `-${c.sentido[1]}` : `+${c.sentido[1]}`)}.` },
    ...(c.barlovento ? [{ que: `${c.sotavento ? "Barlovento" : "Cubierta"} con ${S[c.barlovento]}`, porque: `La tabla da succión y presión: con ${S[c.barlovento === "succion" ? "presion" : "succion"]} va en otro caso.` }] : []),
    ...(c.sotavento ? [{ que: `Sotavento con ${S[c.sotavento]}`, porque: `La tabla da las dos: con ${S[c.sotavento === "succion" ? "presion" : "succion"]} va en otro caso.` }] : []),
    ...(c.interior ? [{ que: "Huecos abiertos", porque: `Con ${lista(c.interior.huecos)} abierto${c.interior.huecos.length > 1 ? "s" : ""}, dentro hay ${c.interior.cpi > 0 ? "presión, que empuja hacia fuera en todas las caras" : "succión, que tira hacia dentro de todas las caras"}: cpi = ${coma(c.interior.cpi)}.` }] : c.cerrado?.length ? [{ que: "Huecos cerrados", porque: `Con ${lista(c.cerrado)} abierto${c.cerrado.length > 1 ? "s" : ""} va en otro caso.` }] : []),
    ...(c.porche
      ? [{ que: `Porches hacia ${c.porche.signo === "succion" ? "arriba" : "abajo"}${c.porche.forma ? `, descentrado${c.porche.forma === 2 ? " al otro lado" : ""}` : ""}`, porque: c.porche.forma ? "A un agua, con la resultante a un cuarto del borde de barlovento; a dos, con el viento en un solo faldón. La casa, como en el caso sin descentrar." : "La norma da las dos: la contraria va en otro caso." }]
      : []),
  ];
}

/** Por qué hay tantos casos. */
export function motivosCasos(c: { signos: boolean; interior: readonly string[]; porches: boolean; forjados: boolean }): Decision[] {
  return [
    { que: "Cuatro sentidos", porque: "+X, −X, +Y y −Y: el viento puede venir de cualquier lado.", norma: "3.3.2-2" },
    ...(c.signos ? [{ que: "Con succión y con presión", porque: "En los faldones en que la tabla da las dos.", norma: "D.3-2" }] : []),
    ...(c.interior.length ? [{ que: "Con los huecos abiertos y cerrados", porque: `Los de ${lista(c.interior)}.`, norma: "3.3.5" }] : []),
    ...(c.porches ? [{ que: "Porches hacia arriba, hacia abajo y descentrados", porque: "La norma pide los tres para sus pilares y su tablero.", norma: "tablas D.10 y D.11" }] : []),
    ...(c.forjados ? [{ que: "Forjados a un lado y a otro", porque: "La fuerza de cada planta con diafragma, desplazada el 5 % del ancho.", norma: "3.3.2-2" }] : []),
  ];
}

/** La fuerza de los forjados con diafragma en un caso: su coeficiente y a qué lado va. */
export function partesForjados(d: { eje: "X" | "Y"; esbeltez: number; cp: number; cs: number; e: number }, exc: 1 | -1): Decision[] {
  return [
    { que: `Forjados, con ${coma(d.cp - d.cs)}`, porque: `Una fuerza por planta, con la presión de delante (${coma(d.cp)}) y la succión de detrás (${coma(d.cs)}) de una esbeltez de ${coma(d.esbeltez)}.`, norma: "tabla 3.5" },
    { que: `Desplazada ${exc > 0 ? "+" : "−"}${coma(d.e)} m en ${d.eje === "X" ? "Y" : "X"}`, porque: "El 5 % del ancho del edificio: al otro lado va en otro caso.", norma: "3.3.2-2" },
  ];
}

export interface GrupoDecisiones {
  ids: string[];
  /** Lo primero que ha tomado: qué cubierta, qué porche o qué fachada es. */
  titulo: string;
  decisiones: Decision[];
}

/** Las decisiones por cubierta y, las fachadas a las que les pasa lo mismo, juntas: sin repetirlas en cada cara. */
export function gruposDecisiones(caras: readonly { id: string; tipo: "faldon" | "fachada"; conjunto: readonly string[]; decisiones: readonly Decision[] }[]): GrupoDecisiones[] {
  const r = new Map<string, GrupoDecisiones>();
  for (const c of caras) {
    const ds = c.decisiones.map((d, i) =>
      c.tipo === "faldon" && i === 0 ? { ...d, que: d.que.split(", con ")[0]! } : d.que.startsWith(A_MANO) ? { ...d, que: `${c.id}: ${A_MANO.toLowerCase()}${d.que.slice(A_MANO.length)}` } : d,
    );
    const clave = c.tipo === "faldon" ? `f ${c.conjunto.join(" ")}` : `p ${JSON.stringify(ds)}`;
    const g = r.get(clave);
    if (!g) r.set(clave, { ids: [c.id], titulo: c.tipo === "faldon" ? ds[0]!.que : "Fachada", decisiones: ds });
    else {
      g.ids.push(c.id);
      for (const d of ds) if (!g.decisiones.some((x) => x.que === d.que)) g.decisiones.push(d);
    }
  }
  return [...r.values()].map((g) => ({ ...g, titulo: g.titulo === "Fachada" && g.ids.length > 1 ? "Fachadas" : g.titulo }));
}
