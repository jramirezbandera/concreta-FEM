/**
 * Las cargas de un caso que están en el mismo sitio (dos de superficie en el mismo paño, dos lineales
 * por la misma viga…): sus rótulos se pisaban y sólo se leía uno, así que el dibujo decía 3 kN/m²
 * donde había 5. Aquí se juntan las que ocupan exactamente lo mismo y se suman; las que se solapan en
 * parte siguen cada una con su rótulo (la suma no vale en toda su zona).
 */
import type { CargaFisica, ModeloFisico, Vec2 } from "../../compilador/fisico.ts";

type V3 = [number, number, number];

/** Lo que ocupa una carga, como texto: igual en las que están en el mismo sitio y se pueden sumar. */
function sitio(f: ModeloFisico, g: CargaFisica): string {
  switch (g.tipo) {
    case "superficie": {
      const sobre = g.losa ? f.losas?.find((l) => l.id === g.losa) : g.pano ? f.panos?.find((p) => p.id === g.pano) : g.faldon ? f.faldones?.find((p) => p.id === g.faldon) : undefined;
      const anillos = g.zona ? [g.zona] : sobre ? [sobre.contorno, ...((sobre.huecos ?? []) as Vec2[][])] : [];
      return JSON.stringify(["S", g.planta, anillos, g.zona ? (g.losa ?? g.pano ?? null) : null, g.medida ?? null, anillos.length ? null : g.id]);
    }
    case "lineal":
      return JSON.stringify(["L", g.planta, g.puntos]);
    case "borde":
      return JSON.stringify(["B", g.losa, !!g.huecos, g.excepto ?? []]);
    case "puntual":
      return JSON.stringify(["P", g.planta, g.x, g.y]);
    case "viga":
      return JSON.stringify(["V", g.viga, g.ejes, g.desde ?? 0, g.hasta ?? null]);
    case "pilar":
      return JSON.stringify(["C", g.pilar, g.ejes, g.desde ?? 0, g.hasta ?? null]);
    case "barra":
      return JSON.stringify(["D", g.barra, g.ejes, g.desde ?? 0, g.hasta ?? null]);
    case "empuje":
      return JSON.stringify(["E", g.muro, g.lado, g.z0, g.z1]);
  }
}

// Al 1e-9: la suma de 0,1 y 0,2 no enseña su redondeo
const r9 = (x: number) => Math.round(x * 1e9) / 1e9 + 0;
const mas = (a: readonly number[], b: readonly number[]): V3 => [r9(a[0]! + b[0]!), r9(a[1]! + b[1]!), r9(a[2]! + b[2]!)];

/** Una carga con la suma de las de `gs`, que están en el mismo sitio (los ids y lo demás, los de la primera). */
export function sumaCargas(gs: readonly CargaFisica[]): CargaFisica {
  return gs.slice(1).reduce((s, g): CargaFisica => {
    if (s.tipo === "puntual" && g.tipo === "puntual") {
      const [F, M] = [s.F || g.F ? mas(s.F ?? [0, 0, 0], g.F ?? [0, 0, 0]) : undefined, s.M || g.M ? mas(s.M ?? [0, 0, 0], g.M ?? [0, 0, 0]) : undefined];
      const { F: _f, M: _m, ...r } = s;
      return { ...r, ...(F ? { F } : {}), ...(M ? { M } : {}) } as CargaFisica;
    }
    if (s.tipo === "empuje" && g.tipo === "empuje") return { ...s, p0: r9(s.p0 + g.p0), p1: r9(s.p1 + g.p1) };
    if ((s.tipo === "viga" || s.tipo === "pilar" || s.tipo === "barra") && g.tipo === s.tipo) {
      const qb = s.qb || g.qb ? mas(s.qb ?? s.q, g.qb ?? g.q) : undefined;
      return { ...s, q: mas(s.q, g.q), ...(qb ? { qb } : {}) };
    }
    if ("q" in s && "q" in g) return { ...s, q: mas(s.q, g.q) } as CargaFisica;
    return s;
  }, gs[0]!);
}

/** Por el id de cada carga, las que están en su mismo sitio (con ella, en el orden de `cargas`), sólo si son varias. */
export function cargasCoincidentes(f: ModeloFisico, cargas: readonly CargaFisica[]): Map<string, readonly CargaFisica[]> {
  const grupos = new Map<string, CargaFisica[]>();
  for (const g of cargas) {
    const k = sitio(f, g);
    const l = grupos.get(k);
    if (l) l.push(g);
    else grupos.set(k, [g]);
  }
  const r = new Map<string, readonly CargaFisica[]>();
  for (const l of grupos.values()) if (l.length > 1) for (const g of l) r.set(g.id, l);
  return r;
}
