/** Fase PL, PL5: las láminas de detalles constructivos (`docs/fem3d/planos.md` §15). Puro. */
import type { FilaCuadro, Papel } from "../formato.ts";
import { enEstantes } from "../estantes.ts";
import { colocarEnHojas, huecoDibujo, recolocar, type Vistas } from "../hojas.ts";
import type { LaminaSuelta } from "../laminasPilares.ts";
import { DETALLES, FAMILIAS, type DetalleListado } from "./catalogo.ts";
import type { DetalleDibujado } from "./lapiz.ts";

/** El id del dibujo de un detalle, dentro de su lámina. */
export const idDibujo = (detalle: string) => `detalle-${detalle}`;

const CALLE = 12;
const nota = (texto: string): FilaCuadro => ({ tipo: "nota", texto });

/**
 * En su orden, pero cada fila se acaba con el primero de los siguientes que quepa y que no la haga más de
 * `holgura` veces más alta.
 */
function ordenar<T extends { ancho: number; alto: number }>(xs: readonly T[], W: number, holgura: number): T[] {
  const quedan = [...xs];
  const r: T[] = [];
  while (quedan.length) {
    let [x, alto] = [0, 0];
    for (;;) {
      const i = quedan.findIndex((q) => x === 0 || (x + q.ancho <= W && q.alto <= alto * holgura));
      if (i < 0) break;
      const [q] = quedan.splice(i, 1);
      r.push(q!);
      x += q!.ancho + CALLE;
      alto = Math.max(alto, q!.alto);
    }
  }
  return r;
}

export function laminasDetalles(lista: readonly DetalleListado[], formato: Papel, vistas?: Vistas): { laminas: LaminaSuelta[]; avisos: string[] } {
  const van = new Set(lista.filter((x) => x.puesto).map((x) => x.id));
  const { W, H } = huecoDibujo(formato);
  const todos = DETALLES.filter((x) => van.has(x.id)).map((x) => ({ ...x.dibujar(idDibujo(x.id), x.nombre), familia: x.familia, nombre: x.nombre }));
  const cabe = (x: DetalleDibujado) => x.ancho <= W && x.alto <= H;
  // El reparto con menos hojas; a igualdad, el que menos se aparta del orden
  const { ds, hojas } = [Infinity, 1.6, 1.3, 1.1].map((x) => ordenar(todos.filter(cabe), W, x)).map((ds) => ({ ds, hojas: enEstantes(ds, W, H, CALLE).hojas })).reduce((a, b) => (b.hojas.length < a.hojas.length ? b : a));
  const fuera = todos.filter((x) => !cabe(x));
  const avisos = fuera.length ? [`No caben en la hoja estos detalles, y no se dibujan: ${fuera.map((x) => x.nombre).join(", ")}.`] : [];
  return {
    laminas: recolocar(hojas, ds, "detalles", vistas, formato, avisos, (i) => `El detalle «${ds[i]!.nombre}»`, CALLE).map(({ id, h }): LaminaSuelta => {
      const suyas = FAMILIAS.filter((x) => h.some((q) => ds[q.i]!.familia === x)).map((x) => x.toLowerCase());
      // Con muchas familias el título no cabe en el cajetín
      const deQue = suyas.length > 1 ? `${suyas.slice(0, -1).join(", ")} y ${suyas[suyas.length - 1]}` : suyas[0]!;
      return {
        id,
        grupo: "detalles",
        tipo: "detalles",
        titulo: `Detalles constructivos: ${deQue.length <= 45 ? deQue : `${suyas[0]}, ${suyas[1]} y otros`}`,
        escala: "sin escala",
        ventanas: colocarEnHojas(h, ds, formato),
        cuadros: [
          {
            titulo: "Detalles constructivos",
            filas: [
              nota("Son genéricos y van sin escala: dicen cómo se resuelve cada encuentro, no sus medidas."),
              nota("Las dimensiones, los diámetros y las separaciones, los de los planos y los cuadros de cada pieza. Si un detalle y un plano no coinciden, manda el plano."),
            ],
          },
          { titulo: "Símbolos", filas: [["lb", "longitud de anclaje"], ["ls", "longitud de solape"], ["d", "canto útil"], ["Ø", "diámetro de la barra"]].map(([nombre, valor]): FilaCuadro => ({ tipo: "dato", nombre: nombre!, valor: valor! })) },
        ],
        avisos: [],
        piezas: [],
      };
    }),
    avisos,
  };
}
