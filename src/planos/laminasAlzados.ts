/** Fase PL, PL8: los alzados por ejes repartidos en láminas, con sus secciones (`docs/fem3d/planos.md` §18). */
import type { Consultas } from "../compilador/consultas.ts";
import { dibujoAlzado, listaAlzados, PROFUNDIDAD, type AlzadoDibujado, type AlzadoListado } from "./alzados.ts";
import type { Primitiva, Vec2 } from "./dibujo.ts";
import { claveBarra, claveMuro, clavePilar, claveViga } from "./estado.ts";
import { rectangulo, type Cuadro, type FilaCuadro, type Papel } from "./formato.ts";
import { colocarEnHojas, huecoDibujo, recolocar } from "./hojas.ts";
import { enEstantes, type Puesto } from "./estantes.ts";
import type { ProyectoPlanos } from "./juego.ts";
import type { LaminaSuelta } from "./laminasPilares.ts";
import { textoSeccion } from "./replanteo.ts";

/** Las escalas de los alzados, de mayor a menor: la primera a la que cabe entero el más grande. */
export const ESCALAS_ALZADOS = [50, 100, 200] as const;
const CALLE = 12;

export function laminasAlzados(p: ProyectoPlanos, q: Consultas | undefined, formato: Papel, material: (id: string) => string): { laminas: LaminaSuelta[]; avisos: string[]; alzados: AlzadoListado[] } {
  const f = p.modelo;
  const alzados = listaAlzados(f, p.planos?.alzados);
  const conocidos = new Set(alzados.filter((x) => !x.linea).map((x) => x.id));
  const raros = [...(p.planos?.alzados?.quitados ?? []), ...(p.planos?.alzados?.anadidos ?? [])].filter((x) => !conocidos.has(x));
  const avisos = raros.length ? [`No hay ningún eje con ese nombre para su alzado: ${raros.join(", ")}.`] : [];
  const puestos = alzados.filter((x) => x.puesto);
  if (!puestos.length) return { laminas: [], avisos, alzados };
  const { W, H } = huecoDibujo(formato);
  const con = { ...(p.armado ? { armado: p.armado } : {}), ...(p.obra ? { obra: p.obra } : {}), ...(q ? { calculo: { modelo: q.modelo, mapeo: q.mapeo } } : {}) };
  const escalas = p.planos?.escala ? ESCALAS_ALZADOS.filter((e) => e >= p.planos!.escala!) : ESCALAS_ALZADOS;
  let r: { escala: number; dibujos: AlzadoDibujado[]; reparto: { hojas: Puesto[][]; fuera: number[] } } | null = null;
  for (const escala of escalas) {
    const dibujos = puestos.flatMap((x) => dibujoAlzado(f, x, escala, con) ?? []);
    r = { escala, dibujos, reparto: enEstantes(dibujos, W, H, CALLE) };
    if (!r.reparto.fuera.length) break;
  }
  const { escala, dibujos, reparto } = r!;
  const vacios = puestos.filter((x) => !dibujos.some((d) => d.listado === x));
  if (vacios.length) avisos.push(`Alzados sin nada que dibujar en su plano: ${vacios.map((x) => x.nombre.toLowerCase()).join(", ")}.`);
  for (const i of reparto.fuera) avisos.push(`El alzado del ${dibujos[i]!.listado.nombre.toLowerCase()} no cabe en la hoja a 1:${escala}: usa un formato mayor.`);
  const laminas = recolocar(reparto.hojas, dibujos, "alzados", p.planos?.vistas, formato, avisos, (i) => `El alzado del ${dibujos[i]!.listado.nombre.toLowerCase()}`, CALLE).map(({ id, h }): LaminaSuelta => {
    const suyos = h.map((x) => dibujos[x.i]!);
    const de = (c: keyof AlzadoDibujado["piezas"]) => [...new Set(suyos.flatMap((x) => [...x.piezas[c]]))];
    return {
      id,
      grupo: "alzados",
      tipo: "alzados",
      titulo: `Alzados: ${titulo(suyos.map((x) => x.listado))}`,
      escala: `1:${escala}`,
      ventanas: colocarEnHojas(h, dibujos, formato),
      cuadros: cuadros(p, suyos, escala, material),
      avisos: suyos.flatMap((x) => x.avisos),
      piezas: [...de("pilares").map(clavePilar), ...de("vigas").map(claveViga), ...de("barras").map(claveBarra), ...de("muros").map(claveMuro)],
    };
  });
  return { laminas, avisos, alzados };
}

/** «ejes A, B y 1 y línea S1». */
function titulo(xs: readonly AlzadoListado[]): string {
  const y = (t: string[]) => (t.length > 1 ? `${t.slice(0, -1).join(", ")} y ${t[t.length - 1]}` : t[0]!);
  const [ejes, lineas] = [xs.filter((x) => !x.linea).map((x) => x.nombre.replace(/^Eje /, "")), xs.filter((x) => x.linea).map((x) => x.id)];
  return [...(ejes.length ? [`${ejes.length > 1 ? "ejes" : "eje"} ${y(ejes)}`] : []), ...(lineas.length ? [`${lineas.length > 1 ? "líneas" : "línea"} ${y(lineas)}`] : [])].join("; ");
}

function cuadros(p: ProyectoPlanos, suyos: readonly AlzadoDibujado[], escala: number, material: (id: string) => string): Cuadro[] {
  const f = p.modelo;
  const n = new Map<string, number>();
  for (const x of suyos) for (const [s, c] of x.secciones) n.set(s, (n.get(s) ?? 0) + c);
  const usa = (s: AlzadoDibujado["simbolos"] extends Set<infer T> ? T : never) => suyos.some((x) => x.simbolos.has(s));
  const linea = (capa: Extract<Primitiva, { tipo: "linea" }>["capa"], puntos: Vec2[], cerrada = false): Primitiva => ({ tipo: "linea", capa, puntos, ...(cerrada ? { cerrada } : {}) });
  const simbolos: FilaCuadro[] = [
    ...(usa("cortada") ? [{ tipo: "simbolo" as const, dibujo: [linea("vigas", rectangulo([3.5, 0.5, 3, 4]), true), { tipo: "rayado", capa: "rayado", anillos: [rectangulo([3.5, 0.5, 3, 4])], angulo: 45, paso: 1 } as Primitiva], texto: "Pieza que cruza el plano, cortada" }] : []),
    ...(usa("fabrica") ? [{ tipo: "simbolo" as const, dibujo: [linea("fabrica", rectangulo([0, 0.5, 10, 4]), true), ...[1.83, 3.17].map((y) => linea("juntas", [[0, y], [10, y]])), ...[[0.5, 5], [1.83, 2.5], [1.83, 7.5], [3.17, 5]].map(([y, x]) => linea("juntas", [[x!, y!], [x!, y! + 1.33]]))], texto: "Muro de ladrillo o de bloque (las juntas son un símbolo, no su despiece)" }] : []),
    ...(usa("fabrica-cortada") ? [{ tipo: "simbolo" as const, dibujo: [linea("fabrica", rectangulo([3.5, 0.5, 3, 4]), true), { tipo: "rayado", capa: "juntas", anillos: [rectangulo([3.5, 0.5, 3, 4])], angulo: 0, paso: 1 } as Primitiva], texto: "Muro de ladrillo o de bloque que cruza el plano, cortado" }] : []),
    ...(usa("arranque") ? [{ tipo: "simbolo" as const, dibujo: [linea("simbolos", [[1, 3], [9, 3]]), ...[1, 3, 5, 7, 9].map((x) => linea("simbolos", [[x, 3], [x - 1, 2]]))], texto: "Arranque empotrado; con un triángulo, articulado" }] : []),
  ];
  const notas = [
    `Escala 1:${escala}. Cotas en metros; las secciones, en cm (ancho × canto) o por su perfil.`,
    `Lo que está a menos de ${PROFUNDIDAD.toFixed(2).replace(".", ",")} m del plano de cada alzado. Las cotas de altura, a la cara superior de cada planta.`,
    ...(usa("barra") ? ["Las diagonales, por el eje de su sección hasta el nudo que calcula el programa."] : []),
    "Lo que llega a un pilar o a un muro desde fuera del plano no se dibuja: está en el replanteo.",
    "Las uniones no están calculadas ni dibujadas.",
  ];
  return [
    {
      titulo: "Secciones de estos alzados",
      filas: [
        { tipo: "tabla", cabecera: true, celdas: ["Sección", "Material", "Piezas"] },
        ...[...n.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([id, c]): FilaCuadro => {
          const s = f.secciones.find((x) => x.id === id);
          return { tipo: "tabla", celdas: [textoSeccion(s), s ? material(s.material) : "", String(c)] };
        }),
        { tipo: "nota", texto: "Los pilares, por tramos de planta. Una pieza que sale en dos alzados cuenta en los dos." },
      ],
    },
    { titulo: "Símbolos", filas: simbolos },
    { titulo: "Notas", filas: notas.map((texto) => ({ tipo: "nota", texto })) },
  ];
}
