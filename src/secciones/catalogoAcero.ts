/**
 * El catálogo de perfiles de acero entero (fase AE, `docs/fem3d/acero.md`): los perfiles en I y H de
 * `perfiles.ts` (IPE, HEA, HEB, IPN) y los demás de `perfilesOtros.ts` (UPN, cajón de dos UPN, tubos
 * y angulares), con un id, una serie y un nombre cada uno.
 *
 * En el modelo físico, un perfil en I es una sección `forma: "I"` y los demás, `forma: "perfil"` con
 * su `serie`; las dos llevan los ocho valores del catálogo (`PerfilCatalogo`), y un perfil es «del
 * catálogo» si esos ocho son exactamente los de una entrada.
 *
 * Puro: sin IO.
 */
import { PERFILES, SERIES_PERFILES, type SeriePerfil } from "./perfiles.ts";
import { DATOS_OTROS, SERIES_OTRAS, type SerieOtra } from "./perfilesOtros.ts";
import type { PerfilCatalogo } from "./seccion3D.ts";

export { SERIES_OTRAS, type SerieOtra };

export const SERIES_ACERO = [...SERIES_PERFILES, ...SERIES_OTRAS] as const;
export type SerieAcero = SeriePerfil | SerieOtra;

export const esSerieI = (s: string): s is SeriePerfil => (SERIES_PERFILES as readonly string[]).includes(s);
export const esSerieOtra = (s: string): s is SerieOtra => (SERIES_OTRAS as readonly string[]).includes(s);

/** Lo que es cada serie, para un desplegable. */
export const NOMBRE_SERIE: Record<SerieAcero, string> = {
  IPE: "IPE",
  HEA: "HEA",
  HEB: "HEB",
  IPN: "IPN",
  UPN: "UPN",
  "2UPN": "2UPN (cajón)",
  SHS: "SHS (tubo cuadrado)",
  RHS: "RHS (tubo rectangular)",
  CHS: "CHS (tubo circular)",
  L: "L (angular)",
};

export interface EntradaAcero {
  /** «IPE300», «SHS100x5», «CHS139.7x5», «L80x8». */
  id: string;
  serie: SerieAcero;
  /** «300», «100x5», «200x100x6», «139.7x5». */
  tamano: string;
  /** «IPE 300», «SHS 100×5», «CHS Ø139,7×5», «L 80×8». */
  nombre: string;
  perfil: PerfilCatalogo;
}

const legible = (tamano: string): string => tamano.replace(/\./g, ",").replace(/x/g, "×");

export const CATALOGO_ACERO: readonly EntradaAcero[] = [
  ...PERFILES.map((p): EntradaAcero => ({ id: p.id, serie: p.serie, tamano: String(p.tamano), nombre: `${p.serie} ${p.tamano}`, perfil: p.perfil })),
  ...SERIES_OTRAS.flatMap((serie) =>
    DATOS_OTROS[serie].map(
      ([tamano, h, b, tf, tw, A, Iy, Iz, It]): EntradaAcero => ({ id: `${serie}${tamano}`, serie, tamano, nombre: `${serie} ${serie === "CHS" ? "Ø" : ""}${legible(tamano)}`, perfil: { A, Iy, Iz, It, h, b, tf, tw } }),
    ),
  ),
];

const POR_SERIE = new Map<SerieAcero, EntradaAcero[]>();
for (const e of CATALOGO_ACERO) {
  const l = POR_SERIE.get(e.serie);
  if (l) l.push(e);
  else POR_SERIE.set(e.serie, [e]);
}

/** Las entradas de una serie, en el orden del catálogo (de menor a mayor). */
export const entradasDeSerie = (serie: SerieAcero): readonly EntradaAcero[] => POR_SERIE.get(serie) ?? [];

/** La entrada de una serie y un tamaño («300», «100x5»), o undefined. */
export const entradaAcero = (serie: SerieAcero, tamano: string): EntradaAcero | undefined => entradasDeSerie(serie).find((e) => e.tamano === tamano);

const mismo = (a: PerfilCatalogo, b: PerfilCatalogo): boolean => a.A === b.A && a.Iy === b.Iy && a.Iz === b.Iz && a.It === b.It && a.h === b.h && a.b === b.b && a.tf === b.tf && a.tw === b.tw;

/** La entrada del catálogo que es exactamente este perfil (los ocho valores): en I si no se da la serie. */
export function entradaDePerfil(p: PerfilCatalogo, serie?: SerieOtra): EntradaAcero | undefined {
  if (serie) return entradasDeSerie(serie).find((e) => mismo(e.perfil, p));
  return CATALOGO_ACERO.find((e) => esSerieI(e.serie) && mismo(e.perfil, p));
}

/** La entrada del catálogo de una sección de acero (`forma: "I"` o `"perfil"`), o undefined. */
export function entradaDeSeccion(s: { forma: "I"; perfil: PerfilCatalogo } | { forma: "perfil"; serie: SerieOtra; perfil: PerfilCatalogo }): EntradaAcero | undefined {
  return s.forma === "I" ? entradaDePerfil(s.perfil) : entradaDePerfil(s.perfil, s.serie);
}

/** La sección del modelo de una entrada del catálogo, con el id de la entrada y un material. */
export function seccionDeEntrada(e: EntradaAcero, material: string): { id: string; material: string; forma: "I"; perfil: PerfilCatalogo } | { id: string; material: string; forma: "perfil"; serie: SerieOtra; perfil: PerfilCatalogo } {
  return esSerieOtra(e.serie) ? { id: e.id, material, forma: "perfil", serie: e.serie, perfil: e.perfil } : { id: e.id, material, forma: "I", perfil: e.perfil };
}

/** Un nombre de perfil como se escribe («HEB 200», «shs 100×5», «CHS Ø139,7x5»), llevado a la forma de los ids. */
const normal = (t: string): string => t.toUpperCase().replace(/[\s·Ø⌀]/g, "").replace(/[×*]/g, "X").replace(/,/g, ".");

/**
 * Los perfiles del catálogo que casan con lo escrito: el del id exacto («HEB200», «HEB 200») o, si no
 * hay ninguno, los de la serie escrita o los que empiezan así («SHS100»), en el orden del catálogo.
 */
export function buscarPerfiles(consulta: string): EntradaAcero[] {
  const q = normal(consulta);
  if (!q) return [];
  const exacto = CATALOGO_ACERO.filter((e) => normal(e.id) === q);
  if (exacto.length) return exacto;
  // «UPN» no trae también los «2UPN», ni «L80» otra serie: primero la serie más larga que casa
  const serie = [...SERIES_ACERO].sort((a, b) => b.length - a.length).find((s) => q.startsWith(s));
  return CATALOGO_ACERO.filter((e) => (serie ? e.serie === serie : true) && normal(e.id).startsWith(q));
}

/**
 * La entrada de la serie más parecida a un perfil (por su inercia Iy): para cambiar de serie
 * conservando «más o menos el mismo tamaño».
 */
export function parecidoEnSerie(serie: SerieAcero, Iy: number): EntradaAcero | undefined {
  let mejor: EntradaAcero | undefined;
  for (const e of entradasDeSerie(serie)) if (!mejor || Math.abs(Math.log(e.perfil.Iy / Iy)) < Math.abs(Math.log(mejor.perfil.Iy / Iy))) mejor = e;
  return mejor;
}
