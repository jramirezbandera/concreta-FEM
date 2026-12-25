/** Fase PL, PL4: el cuadro de pilares repartido en láminas, con sus datos y su acero (`docs/fem3d/planos.md` §13). */
import { DATOS_ARMADO } from "../comprobaciones/armado.ts";
import { pesoBarra } from "../comprobaciones/despieceVigas.ts";
import type { Consultas } from "../compilador/consultas.ts";
import type { Lamina, Primitiva, Ventana } from "./dibujo.ts";
import { clavePilar } from "./estado.ts";
import { hoja, rectangulo, type Cuadro, type FilaCuadro, type Papel } from "./formato.ts";
import type { ProyectoPlanos } from "./juego.ts";
import { agruparPilares, ESCALAS_PILARES, hojasPilares, pilaresDespiezados, type GrupoPilares } from "./pilares.ts";

/** Una lámina que no es de una planta: su dibujo ya colocado y sus cuadros. */
export interface LaminaSuelta {
  id: string;
  tipo: Lamina["tipo"];
  titulo: string;
  escala: string;
  planta?: string;
  ventanas: Ventana[];
  cuadros: Cuadro[];
  avisos: string[];
  /** Las claves de lo que dibuja, para saber si es definitiva (`motivosPiezas`). */
  piezas: string[];
  /** Su columna tiene más que cuadros (las secciones de las vigas): no se le pasan los de la anterior. */
  llena?: true;
  /** Sus vistas se pueden pasar a las otras láminas con el mismo (`Lamina.grupo`). */
  grupo?: string;
}

const dato = (nombre: string, valor: string): FilaCuadro => ({ tipo: "dato", nombre, valor });
const n = (x: number) => x.toFixed(x < 100 ? 1 : 0).replace(".", ",");

/** El acero de lo que dibuja una lámina, por diámetros. */
export function cuadroAcero(titulo: string, kg: ReadonlyMap<number, number>): Cuadro {
  const os = [...kg.keys()].sort((a, b) => a - b);
  return {
    titulo,
    filas: os.length
      ? [
          { tipo: "tabla", cabecera: true, celdas: ["Ø", "Metros", "kg"] },
          ...os.map((o): FilaCuadro => ({ tipo: "tabla", celdas: [`Ø${o}`, n(kg.get(o)! / pesoBarra(o)), n(kg.get(o)!)] })),
          { tipo: "tabla", celdas: ["Total", "", n([...kg.values()].reduce((a, b) => a + b, 0))] },
        ]
      : [],
  };
}

export function laminasPilares(p: ProyectoPlanos, q: Consultas, formato: Papel, material: (id: string) => string, nombre: (planta: string) => string): { laminas: LaminaSuelta[]; avisos: string[] } {
  const f = p.modelo;
  const d = { ...DATOS_ARMADO, ...p.obra?.armado };
  const todos = pilaresDespiezados(q, f, p.armado, p.obra);
  const hormigon = todos.filter((x) => x.tramos.some((t) => t.medidas));
  if (!hormigon.some((x) => x.armado)) return { laminas: [], avisos: hormigon.length ? ["El cuadro de pilares no se dibuja: los pilares no tienen armado."] : [] };
  const h = hoja(formato, "columna");
  const AIRE = 5;
  const [X, Y, W, Hh] = [h.dibujo[0] + AIRE, h.dibujo[1] + AIRE, h.dibujo[2] - 2 * AIRE, h.dibujo[3] - 2 * AIRE];
  const grupos = agruparPilares(todos);
  const de = (e: number) => ({ escala: e, hojas: hojasPilares(f, grupos, W, Hh, d.recubrimiento, nombre, e) });
  const grande = de(ESCALAS_PILARES[0]);
  const { escala, hojas } = grande.hojas.length === 1 && grande.hojas[0]!.ancho <= W && grande.hojas[0]!.alto <= Hh ? grande : de(ESCALAS_PILARES[1]);
  // Las tiras seguidas que caben una debajo de otra van en la misma hoja
  const CALLE = 8;
  const pilas: { tiras: (typeof hojas)[number][]; alto: number }[] = [];
  for (const x of hojas) {
    const u = pilas[pilas.length - 1];
    if (u && u.alto + CALLE + x.alto <= Hh) {
      u.tiras.push(x);
      u.alto += CALLE + x.alto;
    } else pilas.push({ tiras: [x], alto: x.alto });
  }
  // (un pilar con más plantas de las que caben va en dos tiras: su acero, sólo en la primera)
  const contados = new Set<GrupoPilares>();
  const laminas = pilas.map(({ tiras }, i): LaminaSuelta => {
    const grupos = [...new Set(tiras.flatMap((x) => x.grupos))];
    const suyos = new Set(grupos.flatMap((g) => g.pilares));
    const kg = new Map<number, number>();
    for (const g of grupos) {
      if (contados.has(g)) continue;
      contados.add(g);
      for (const a of g.primero.despiece.acero) kg.set(a.diametro, (kg.get(a.diametro) ?? 0) + a.kg * g.pilares.length);
    }
    const quien = (g: GrupoPilares) => (g.pilares.length > 1 ? `${g.pilares[0]} y sus iguales` : g.pilares[0]!);
    let baja = 0;
    return {
      id: `pilares-${i + 1}`,
      tipo: "pilares",
      titulo: `Cuadro de pilares${pilas.length > 1 ? ` (${i + 1} de ${pilas.length})` : ""}`,
      escala: `1:${escala}`,
      // Un milímetro de aire alrededor: el grueso de las líneas del borde
      ventanas: tiras.map((x) => {
        const [x0, y0, x1, y1] = x.dibujo.caja;
        const y = Y + Hh - baja - x.alto;
        baja += x.alto + CALLE;
        return { dibujo: x.dibujo, rect: [X + (pilas.length > 1 || tiras.length > 1 ? 0 : Math.max(0, (W - x.ancho) / 2)) - 1, y - 1, x.ancho + 2, x.alto + 2], centro: [(x0 + x1) / 2, (y0 + y1) / 2] };
      }),
      cuadros: cuadros(p, grupos, d, material, kg),
      avisos: grupos.flatMap((g) => g.primero.despiece.avisos.map((a) => `${quien(g)}: ${a}`)),
      piezas: [...suyos].map(clavePilar),
    };
  });
  const sin = hormigon.filter((x) => !x.armado).map((x) => x.id);
  return { laminas, avisos: sin.length ? [`Pilares sin armado, sin despiezar: ${sin.join(", ")}.`] : [] };
}

function cuadros(p: ProyectoPlanos, gs: readonly GrupoPilares[], d: typeof DATOS_ARMADO, material: (id: string) => string, kg: ReadonlyMap<number, number>): Cuadro[] {
  const f = p.modelo;
  const materiales = [...new Set(gs.flatMap((g) => g.primero.tramos.map((t) => f.secciones.find((s) => s.id === t.seccion)?.material)).filter((x): x is string => !!x))].map(material).sort();
  const ds = gs.flatMap((g) => [...g.primero.despiece.tramos.flatMap((t) => [...t.barras, ...t.esperas]), ...g.primero.despiece.esperas]);
  const linea = (puntos: [number, number][], capa: Extract<Primitiva, { tipo: "linea" }>["capa"] = "armadura"): Primitiva => ({ tipo: "linea", capa, puntos });
  const simbolos: FilaCuadro[] = [
    { tipo: "simbolo", dibujo: [{ tipo: "linea", capa: "pilares", puntos: rectangulo([1.5, 0.5, 7, 4]), cerrada: true }, linea([[4, 2.5], [6, 2.5]], "simbolos")], texto: "Sección: el canto h, en horizontal, y el ancho b, en vertical. En la planta, h va según el giro del pilar." },
  ];
  const notas = [
    "En cada barra, L es su largo total en cm, con su solape o su patilla (pat.).",
    "Las barras de un tramo empalman con las del de encima por la cara superior del forjado, en el largo de «Solape».",
    ...(ds.some((b) => b.que === "acaba") ? ["Las barras que «acaban aquí» no siguen en el tramo de encima: terminan en el forjado con su patilla."] : []),
    ...(ds.some((b) => b.que === "doblada") ? ["Las barras «dobladas» se desvían dentro del forjado hasta la sección de encima, con una pendiente de 1/6 como mucho."] : []),
    "Cercos: el largo de cada zona en cm, cuántos y a qué separación, entre la cara superior del forjado de abajo y la inferior de la viga o del forjado de arriba. L, el desarrollo de cada uno con sus ganchos (estimado).",
    ...(gs.some((g) => g.primero.despiece.tramos.some((t) => t.cercos.some((c) => c.interiores))) ? ["Los cercos interiores y las horquillas con «+» van en cada cerco del tramo, con su mismo diámetro."] : []),
    "Los cercos dentro de los nudos y los de montaje de las esperas no están contados.",
  ];
  return [
    { titulo: "Datos de los pilares", filas: [...(materiales.length ? [dato("Material", materiales.join(", "))] : []), dato("Acero de armar", `B ${d.fyk} S`), dato("Recubrimiento", `${d.recubrimiento} mm`), dato("Exposición", d.exposicion)] },
    { titulo: "Símbolos", filas: simbolos },
    ...(p.planos?.despiece ? [cuadroAcero("Acero de estos pilares", kg)] : []),
    { titulo: "Notas", filas: notas.map((texto) => ({ tipo: "nota", texto })) },
  ];
}
