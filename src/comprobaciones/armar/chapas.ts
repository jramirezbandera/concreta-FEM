/**
 * Fase UN4 (`docs/fem3d/unidireccionales.md` §6): proponer lo que se decide de un forjado de chapa colaborante
 * además de la chapa: los puntales del hormigonado, la malla y los negativos. Como en las demás piezas, es
 * elegir de unas tablas y el juez es la comprobación (`comprobarChapa`). Determinista.
 *
 * La chapa, su espesor y su canto son del modelo y no se tocan: si no bastan, no hay propuesta, y se dice con
 * qué espesor del catálogo cumpliría.
 */
import { espesoresChapa } from "../../secciones/chapas.ts";
import type { ArmadoChapa, BarrasCada, DatosArmado } from "../armado.ts";
import { areaCada, armadoChapa, comprobarChapa, conEspesor, luzSinPuntales, type ComprobacionChapa, type FilaChapa } from "../comprobar/chapas.ts";
import { dec } from "../concreta/lib/units/format.ts";
import type { DemandasChapa } from "../demandas/chapas.ts";
import { conMarcas, esFija, motivoConFijas } from "../fijas.ts";

const porArea = (l: BarrasCada[]) => l.sort((a, b) => areaCada(a) - areaCada(b) || a.diametro - b.diametro);
const combinar = (diametros: readonly number[], separaciones: readonly number[]) => porArea(diametros.flatMap((diametro) => separaciones.map((separacion) => ({ diametro, separacion }))));

/** Las tablas: hasta dos puntales por vano, las mallas corrientes y barras sueltas cada 20, 15 o 10 cm. */
export const TABLAS_CHAPA = {
  puntales: [0, 1, 2],
  malla: combinar([5, 6, 8, 10], [200, 150]),
  negativos: combinar([8, 10, 12, 16], [200, 150, 100]),
} as const;

export interface PropuestaChapa {
  armado: ArmadoChapa | null;
  comprobacion: ComprobacionChapa | null;
  motivo?: string;
  aviso?: string;
  probados: number;
}

const GRUPOS = ["puntales", "malla", "negativos"] as const;
type Grupo = (typeof GRUPOS)[number];
const NOMBRE: Record<Grupo, string> = { puntales: "los puntales que ha puesto usted se quedan cortos", malla: "la malla que ha puesto usted se queda corta", negativos: "los negativos que ha puesto usted se quedan cortos" };

const decir = (f: FilaChapa) => `${f.descripcion}: ${f.id.startsWith("flecha") ? `${f.fila.value}, y el límite es ${f.fila.limit}` : Number.isFinite(f.aprovechamiento) ? `${dec(Math.ceil(100 * f.aprovechamiento) / 100, 2)} de lo que resiste` : "no resiste"}`;

export function proponerChapa(d: DemandasChapa, datos?: DatosArmado, usuario?: ArmadoChapa | null): PropuestaChapa {
  const r = buscar(d, datos, usuario);
  if (r.armado || !r.porChapa) return r;
  // ¿Basta otra chapa más gruesa? Los esfuerzos son los mismos, y el peso cambia menos de un 2 %
  const otro = espesoresChapa(d.seccion.perfil).find((e) => e > d.seccion.espesor && buscar(conEspesor(d, e)!, datos, usuario).armado);
  const { porChapa: _p, ...resto } = r;
  return { ...resto, motivo: `${r.motivo}. ${otro !== undefined ? `Con la ${d.seccion.perfil} de ${String(otro).replace(".", ",")} mm cumpliría` : "No basta con una chapa más gruesa: hay que aumentar el canto o acortar la luz"}` };
}

function buscar(d: DemandasChapa, datos: DatosArmado | undefined, usuario: ArmadoChapa | null | undefined): PropuestaChapa & { porChapa?: true } {
  // −1: no lleva
  const puesto: Record<Grupo, number> = { puntales: 0, malla: 0, negativos: -1 };
  const fija = (g: Grupo) => esFija(usuario, g);
  const de = (p: Record<Grupo, number>): ArmadoChapa => {
    const negativos = fija("negativos") ? usuario!.negativos : p.negativos >= 0 ? TABLAS_CHAPA.negativos[p.negativos] : undefined;
    return { puntales: fija("puntales") ? usuario!.puntales : TABLAS_CHAPA.puntales[p.puntales]!, malla: { ...(fija("malla") ? usuario!.malla : TABLAS_CHAPA.malla[p.malla]!) }, ...(negativos ? { negativos: { ...negativos } } : {}) };
  };
  let probados = 0;
  const probar = () => {
    probados++;
    return comprobarChapa(d, armadoChapa(de(puesto), datos));
  };
  let c = probar();
  if (d.vanos === 0) return { armado: null, comprobacion: null, motivo: c.pendientes[0]!, probados };
  const cortas = new Set<Grupo>();
  for (;;) {
    const malas = c.filas.filter((f) => f.estado === "fail");
    const deChapa = malas.find((f) => f.grupo === "seccion");
    // (con puntales, la flecha puede cambiar: antes, los del hormigonado)
    const g = GRUPOS.find((x) => !cortas.has(x) && malas.some((f) => f.grupo === x));
    if (!g) {
      if (deChapa) return { armado: null, comprobacion: null, motivo: motivoConFijas(decir(deChapa), usuario), porChapa: true, probados };
      break;
    }
    if (fija(g)) {
      cortas.add(g);
      continue;
    }
    if (puesto[g] + 1 >= TABLAS_CHAPA[g].length) {
      const f = malas.find((x) => x.grupo === g)!;
      const motivo = g === "puntales" ? `la chapa sola no aguanta el hormigón fresco ni con ${TABLAS_CHAPA.puntales.length - 1} puntales por vano (entre apoyos, como mucho ${dec(luzSinPuntales(d.seccion), 2)} m)` : decir(f);
      return { armado: null, comprobacion: null, motivo: motivoConFijas(motivo, usuario), porChapa: true, probados };
    }
    puesto[g]++;
    c = probar();
  }
  // Los puntales que hicieron falta pueden dejar de más otra armadura, pero no al revés: las tablas suben de una en una
  return { armado: conMarcas(de(puesto), usuario), comprobacion: c, ...(cortas.size ? { aviso: [...cortas].map((g) => `${NOMBRE[g]} en: ${decir(c.filas.find((f) => f.estado === "fail" && f.grupo === g)!)}`).join("; ") } : {}), probados };
}
