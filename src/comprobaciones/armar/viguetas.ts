/**
 * Fase UN2 (`docs/fem3d/unidireccionales.md` §5): proponer el armado de las viguetas de hormigón de un
 * forjado, el mismo en todas. Como en las demás piezas, es elegir de unas tablas y el juez es la
 * comprobación (`comprobarViguetasHormigon`). Determinista.
 *
 * Se parte del primer puesto de la inferior y de los negativos, sin montaje ni cercos, y se sube la armadura
 * de la primera fila que falla hasta que ninguna falla; al final se intenta bajar cada una un puesto. El
 * montaje corrido entra sólo si el centro de algún vano tracciona por arriba, y los cercos, sólo si el nervio
 * no resiste solo el cortante. Lo que ha puesto el usuario (`fijas`) no se toca.
 */
import type { ArmadoViguetas, BarrasCara, Cercos, DatosArmado } from "../armado.ts";
import { armadoViguetas, comprobarViguetasHormigon, type ComprobacionViguetasHormigon, type FilaViguetaHormigon } from "../comprobar/viguetas.ts";
import { dec } from "../concreta/lib/units/format.ts";
import type { DemandasViguetas } from "../demandas/viguetas.ts";
import { conMarcas, esFija, motivoConFijas } from "../fijas.ts";
import { DIAMETROS_BASE_LOSA, tablaCercosNervio, tablaNervios } from "./losas.ts";

const barras = (diametros?: readonly number[], minimo = 1): BarrasCara[] => tablaNervios(diametros).filter((b) => b.n! >= minimo).map((b) => ({ n: b.n!, diametro: b.diametro }));

const arriba = barras().filter((b) => b.n <= 2);
/** Las tablas: la inferior, de 2 a 4 barras desde Ø10; los negativos y el montaje, una o dos desde Ø8. */
export const TABLAS_VIGUETAS = { inferior: barras(DIAMETROS_BASE_LOSA, 2), negativos: arriba, montaje: arriba } as const;

export interface PropuestaViguetas {
  /** null si ninguna combinación de las tablas cumple. */
  armado: ArmadoViguetas | null;
  comprobacion: ComprobacionViguetasHormigon | null;
  /** Por qué no hay propuesta. */
  motivo?: string;
  /** Lo del usuario que se queda corto: el armado va con ello y no cumple. */
  aviso?: string;
  probados: number;
}

const GRUPOS = ["inferior", "negativos", "montaje", "cercos"] as const;
type Grupo = (typeof GRUPOS)[number];
const NOMBRE: Record<Grupo, string> = { inferior: "la armadura inferior", negativos: "los negativos", montaje: "el montaje", cercos: "los cercos" };

export function proponerViguetas(d: DemandasViguetas, datos?: DatosArmado, usuario?: ArmadoViguetas | null): PropuestaViguetas {
  const cercos = tablaCercosNervio().map((c): Cercos => ({ diametro: c.diametro, separacion: c.separacion }));
  const tablas: Record<Grupo, readonly (BarrasCara | Cercos)[]> = { ...TABLAS_VIGUETAS, cercos };
  // −1: no lleva
  const puesto: Record<Grupo, number> = { inferior: 0, negativos: 0, montaje: -1, cercos: -1 };
  const fija = (g: Grupo) => esFija(usuario, g);
  const de = (p: Record<Grupo, number>): ArmadoViguetas => {
    const r: Record<string, unknown> = {};
    for (const g of GRUPOS) {
      const x = fija(g) ? usuario![g] : p[g] >= 0 ? tablas[g][p[g]] : undefined;
      if (x) r[g] = { ...x };
    }
    return r as unknown as ArmadoViguetas;
  };
  let probados = 0;
  const probar = (p: Record<Grupo, number>) => {
    probados++;
    return comprobarViguetasHormigon(d, armadoViguetas(de(p), datos));
  };
  /** Una fila que falla, con sus números. */
  const decir = (f: FilaViguetaHormigon) => `${f.descripcion}${f.fila.id.startsWith("flecha") ? `: ${f.fila.value}, y el límite es ${f.fila.limit}` : Number.isFinite(f.aprovechamiento) ? `: ${dec(f.aprovechamiento, 2)} de lo que resiste` : ""}`;
  /** Lo del usuario que se queda corto. */
  const cortas = new Map<string, string>();
  let c = probar(puesto);
  if (c.pendientes.length && !c.filas.length) return { armado: null, comprobacion: null, motivo: c.pendientes[0]!, probados };
  const agotado = new Set<Grupo>();
  const motivos = new Map<Grupo, string>();
  /** Las armaduras para las que alguna de su tabla basta, pero no cabe en el nervio. */
  const noCaben = new Set<Grupo>();
  for (;;) {
    const malas = c.filas.filter((f) => f.estado === "fail");
    const g = GRUPOS.find((x) => !agotado.has(x) && malas.some((f) => f.grupo === x));
    for (const f of malas) {
      // Lo que no cabe en el nervio no es el motivo: lo es lo que falla con las mayores barras que caben
      const caben = !malas.some((x) => x.grupo === f.grupo && x.id.includes("bar-spacing"));
      if (f.grupo !== "seccion" && !f.id.includes("bar-spacing") && (caben || !motivos.has(f.grupo))) motivos.set(f.grupo, decir(f));
    }
    for (const x of GRUPOS) {
      const suyas = malas.filter((f) => f.grupo === x);
      if (suyas.length && suyas.every((f) => f.id.includes("bar-spacing"))) noCaben.add(x);
    }
    if (!g) break;
    if (fija(g)) {
      cortas.set(g, `${NOMBRE[g]} que ha puesto usted se queda corta en: ${motivos.get(g) ?? decir(malas.find((f) => f.grupo === g)!)}`);
      agotado.add(g);
      continue;
    }
    if (puesto[g] + 1 >= tablas[g].length) {
      agotado.add(g);
      continue;
    }
    puesto[g]++;
    c = probar(puesto);
  }
  const fallan = c.filas.filter((f) => f.estado === "fail");
  const mias = fallan.filter((f) => f.grupo === "seccion" || !fija(f.grupo));
  if (mias.length) {
    const f = mias[0]!;
    if (f.grupo !== "seccion" && noCaben.has(f.grupo) && f.id.includes("bar-spacing")) {
      const a = de(puesto);
      return { armado: null, comprobacion: null, motivo: motivoConFijas(`${NOMBRE[f.grupo]} que hace${f.grupo === "negativos" ? "n" : ""} falta no cabe${f.grupo === "negativos" ? "n" : ""} en un nervio de ${dec(d.seccion.bw / 10, 1).replace(",0", "")} cm${a.cercos ? " con los cercos que pide el cortante" : ""}: hay que ensancharlo, o aumentar el canto`, usuario), probados };
    }
    const que = f.grupo === "seccion" ? decir(f) : (motivos.get(f.grupo) ?? decir(f));
    return { armado: null, comprobacion: null, motivo: motivoConFijas(`${que}. No basta con el armado: hay que aumentar el nervio o el canto, o reducir el intereje`, usuario), probados };
  }
  // Un puesto menos, si aún cumple
  if (!fallan.length)
    for (const g of GRUPOS)
      while (!fija(g) && puesto[g] > (g === "montaje" || g === "cercos" ? -1 : 0)) {
        const p = { ...puesto, [g]: puesto[g] - 1 };
        const x = probar(p);
        if (x.filas.some((f) => f.estado === "fail")) break;
        puesto[g]--;
        c = x;
      }
  return { armado: conMarcas(de(puesto), usuario), comprobacion: c, ...(fallan.length ? { aviso: [...cortas.values()].join("; ") } : {}), probados };
}
