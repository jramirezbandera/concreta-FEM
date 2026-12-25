/** Fase PL, PL8 (`docs/fem3d/planos.md` §23): la tabla de los perfiles de acero y las escuadrías de madera de la obra. Puro. */
import type { Consultas } from "../compilador/consultas.ts";
import { LARGO_COMERCIAL, nombresSeguidos, piezasPerfil, resumenPerfiles, type ClasePieza, type MaterialPerfiles } from "../comprobaciones/medicionPerfiles.ts";
import { claveBarra, claveLosa, clavePilar, claveViga } from "./estado.ts";
import type { ProyectoPlanos } from "./juego.ts";
import { textoSeccion } from "./replanteo.ts";
import type { Tabla } from "./tablas.ts";

/** Un número con los decimales que se dan y los miles separados. */
const num = (x: number, d: number): string => {
  const [e, c] = x.toFixed(d).split(".");
  return `${e!.replace(/\B(?=(\d{3})+$)/g, " ")}${c ? `,${c}` : ""}`;
};
/** (una vigueta, «F1:v3», es de su forjado) */
const CLAVE: Record<ClasePieza, (id: string) => string> = { pilares: clavePilar, vigas: claveViga, barras: claveBarra, viguetas: (id) => claveLosa(id.replace(/:v\d+$/, "")) };
const NOMBRE: Record<ClasePieza, string> = { pilares: "Pilares", vigas: "Vigas", viguetas: "Viguetas", barras: "Barras" };

export function tablasPerfiles(p: ProyectoPlanos, q: Consultas | undefined, material: (id: string) => string): { tablas: Tabla[]; avisos: string[]; /** Lo que falta por no estar calculado. */ faltan: string[]; /** Las piezas de la tabla: si una no cumple, su perfil cambiará. */ claves: string[] } {
  const { piezas, sinMedir, sinPerfil } = piezasPerfil(p.modelo, q);
  const ms = resumenPerfiles(p.modelo, piezas, textoSeccion);
  const avisos: string[] = [];
  const faltan = sinMedir.length ? [`En la tabla de perfiles faltan las viguetas de ${sinMedir.length > 1 ? "los forjados" : "el forjado"} ${nombresSeguidos(sinMedir)}: salen con el modelo calculado.`] : [];
  if (!ms.length) return { tablas: [], avisos: [], faltan: [], claves: [] };
  if (sinPerfil.length) {
    const ss = [...new Set(sinPerfil.map((x) => x.seccion.id))];
    avisos.push(`La tabla de perfiles no cuenta ${sinPerfil.length === 1 ? "una pieza" : `${sinPerfil.length} piezas`} de ${nombresSeguidos(ss)}: ${ss.length > 1 ? "son secciones escritas" : "es una sección escrita"} por sus propiedades, no un perfil.`);
  }
  const tablas = ms.map((m) => resumen(m, material(m.material)));
  // También en la lámina: quien la lea no ve los avisos
  tablas[0]!.notas!.push(...[...faltan, ...avisos].map((a) => a.replace(/^La tabla de perfiles/, "Esta tabla").replace("la tabla de perfiles", "esta tabla")));
  return { tablas: [...tablas, ...ms.map((m) => lista(m, material(m.material)))], avisos, faltan, claves: [...new Set(piezas.map((x) => CLAVE[x.clase](x.id)))] };
}

const queEs = (m: MaterialPerfiles) => (m.tipo === "acero" ? "Perfiles de acero" : "Escuadrías de madera");

function resumen(m: MaterialPerfiles, material: string): Tabla {
  const acero = m.tipo === "acero";
  const suma = (de: (s: MaterialPerfiles["secciones"][number]) => number) => m.secciones.reduce((s, x) => s + de(x), 0);
  return {
    titulo: `${queEs(m)}: ${material}`,
    columnas: [
      { titulo: acero ? "Perfil" : "Escuadría, cm", ancho: 24 },
      { titulo: "En", ancho: 30 },
      { titulo: "Piezas", ancho: 14, centro: true },
      { titulo: "Largo, m", ancho: 18, centro: true },
      ...(acero ? [{ titulo: "kg/m", ancho: 14, centro: true as const }, { titulo: "Peso, kg", ancho: 18, centro: true as const }] : [{ titulo: "Volumen, m³", ancho: 20, centro: true as const }]),
    ],
    filas: [
      ...m.secciones.map((s) => [s.nombre, s.clases.map((c, i) => (i ? NOMBRE[c].toLowerCase() : NOMBRE[c])).join(", "), String(s.n), num(s.largo, 1), ...(acero ? [num(s.kg! / s.largo, 1), num(s.kg!, 0)] : [num(s.m3!, 2)])]),
      ["Total", "", String(suma((s) => s.n)), num(suma((s) => s.largo), 1), ...(acero ? ["", num(suma((s) => s.kg!), 0)] : [num(suma((s) => s.m3!), 2)])],
    ],
    notas: [
      `Largos a ejes, sin descontar encuentros ni cortes.${acero ? " Peso con 7 850 kg/m³, sin placas, cartelas, tornillos ni soldaduras." : " Sin herrajes ni mermas."}`,
    ],
  };
}

function lista(m: MaterialPerfiles, material: string): Tabla {
  const acero = m.tipo === "acero";
  const grupos = m.secciones.flatMap((s) => s.grupos.map((g) => ({ s, g })));
  const largas = grupos.filter(({ g }) => g.largo > LARGO_COMERCIAL + 1e-9).flatMap(({ g }) => g.ids);
  return {
    titulo: `Piezas de ${material}, por su largo`,
    columnas: [
      { titulo: acero ? "Perfil" : "Escuadría, cm", ancho: 24 },
      { titulo: "Piezas", ancho: 62 },
      { titulo: "Nº", ancho: 10, centro: true },
      { titulo: "Largo, m", ancho: 16, centro: true },
      { titulo: "Total, m", ancho: 16, centro: true },
    ],
    filas: grupos.map(({ s, g }) => [s.nombre, `${NOMBRE[g.clase]}: ${nombresSeguidos(g.ids)}`, String(g.ids.length), num(g.largo, 2), num(g.total, 1)]),
    ...(largas.length ? { notas: [`De más de ${LARGO_COMERCIAL} m: ${nombresSeguidos(largas)}. Llevan empalmes, que el programa no calcula.`] } : {}),
  };
}
