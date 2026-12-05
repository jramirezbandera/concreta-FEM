/**
 * Fase MU3 (`docs/fem3d/muros.md` §4.3 y §10): proponer el armado de un muro de hormigón.
 *
 *  1. **La parrilla base** (MU3-h): en cada cara, la primera de la tabla (`TABLA_BASE`, de menos a más
 *     acero) que cumple las reglas de armado (los mínimos, sus repartos y las separaciones,
 *     `comprobar/muros.ts`); la horizontal, después de la vertical (su mínimo depende de ella). Si un
 *     machón no cumple a cortante en el plano, la horizontal de las dos caras sube hasta que cumple.
 *  2. **Los refuerzos:** en cada estación de cada franja, la base sola se comprueba con lo de la
 *     estación (la flexión de cada cara, el pandeo, el cortante y la fisuración: las mismas filas que la
 *     comprobación del muro, con una franja de una estación). Donde no basta, la primera barra de
 *     `diametrosRefuerzo` a la separación de la base (y si no, a la mitad) que la hace cumplir.
 *  3. **El despiece** (como en las losas, CO6-g): las estaciones seguidas de una franja que piden refuerzo
 *     son un refuerzo de su ancho, con la mayor barra que piden, alargado por cada punta lo que su barra
 *     necesita para anclarse (`computeAnchorage` de Concreta) más el canto del muro (el decalaje), sin
 *     salir de la franja; los de franjas vecinas con la misma barra que se tocan y se pisan a lo largo,
 *     uno solo (su rectángulo envolvente).
 *  4. Se comprueba el muro entero con lo propuesto. Lo que no cumple, sin propuesta y con el motivo.
 */
import { computeAnchorage, fctmAdherencia } from "../concreta/lib/calculations/rcSlabs.ts";
import { getFyd } from "../concreta/data/materials.ts";
import type { DatosArmado } from "../armado.ts";
import { areaBarrasMuro, CARAS_MURO, type ArmadoMuro, type BarrasMuro, type CaraMuro, type DireccionMuro, type RefuerzoMuro } from "../armadoMuros.ts";
import { armadoMuroObra, comprobarMuro, type ComprobacionMuro } from "../comprobar/muros.ts";
import type { DemandasMuro, EstacionMuro, FranjaDemandasMuro } from "../demandas/muros.ts";

/** Las parrillas base, de menos a más acero por metro (desempate: la de más separación). */
export const TABLA_BASE: readonly BarrasMuro[] = (() => {
  const r: BarrasMuro[] = [];
  for (const diametro of [10, 12, 16, 20]) for (const separacion of [300, 250, 200, 150, 125, 100]) r.push({ diametro, separacion });
  return r.sort((a, b) => areaBarrasMuro(a) - areaBarrasMuro(b) || b.separacion - a.separacion);
})();
export const DIAMETROS_REFUERZO = [10, 12, 16, 20, 25];

export interface PropuestaMuro {
  armado: ArmadoMuro;
  comprobacion: ComprobacionMuro;
  /** Armados probados (parrillas y refuerzos). */
  probados: number;
  /** Lo que se queda sin propuesta: las estaciones donde ningún refuerzo de la tabla basta. */
  sinRefuerzo: { franja: string; l: number; cara: CaraMuro; motivo: string }[];
}

const FILA_ESTACION = /\/(flexion|pandeo|cortante|fisuracion)$/;
const REGLA = /\/(as-min|separacion)$/;

export function proponerMuro(d: DemandasMuro, datos?: DatosArmado, previo?: Pick<ArmadoMuro, "beta">): PropuestaMuro {
  let probados = 0;
  const obra = (a: ArmadoMuro) => armadoMuroObra(a, datos);
  const sinRefuerzo: PropuestaMuro["sinRefuerzo"] = [];
  const beta = previo?.beta !== undefined ? { beta: previo.beta } : {};

  // 1. La base: la primera de la tabla que cumple las reglas en cada cara (la vertical, luego la horizontal)
  const sinFranjas: DemandasMuro = { ...d, franjas: [], machones: [] };
  const reglas = (a: ArmadoMuro) => comprobarMuro(sinFranjas, obra(a)).filas.filter((f) => REGLA.test(f.id));
  const minima = TABLA_BASE[0]!;
  let a: ArmadoMuro = { vertical: { izquierda: minima, derecha: minima }, horizontal: { izquierda: minima, derecha: minima }, ...beta };
  for (const dir of ["vertical", "horizontal"] as const)
    for (const c of CARAS_MURO) {
      for (const b of TABLA_BASE) {
        probados++;
        const x: ArmadoMuro = { ...a, [dir]: { ...a[dir], [c]: b } };
        // La vertical de las dos caras va junta: el mínimo es de las dos (con la otra cara igual)
        if (dir === "vertical") x.vertical = { izquierda: b, derecha: c === "izquierda" ? b : a.vertical.derecha };
        const fallan = reglas(x).filter((f) => f.estado === "fail" && f.direccion === dir && (f.cara === undefined || f.cara === c));
        if (!fallan.length) {
          a = x;
          break;
        }
      }
    }
  // Los machones: la horizontal de las dos caras sube hasta que cumplen a cortante en el plano
  if (d.machones.length) {
    const soloMachones: DemandasMuro = { ...d, franjas: [] };
    const i0 = TABLA_BASE.findIndex((b) => areaBarrasMuro(b) >= Math.max(areaBarrasMuro(a.horizontal.izquierda), areaBarrasMuro(a.horizontal.derecha)) - 1e-9);
    for (let i = Math.max(0, i0); i < TABLA_BASE.length; i++) {
      const b = TABLA_BASE[i]!;
      const x: ArmadoMuro = { ...a, horizontal: { izquierda: areaBarrasMuro(b) >= areaBarrasMuro(a.horizontal.izquierda) ? b : a.horizontal.izquierda, derecha: areaBarrasMuro(b) >= areaBarrasMuro(a.horizontal.derecha) ? b : a.horizontal.derecha } };
      probados++;
      if (!comprobarMuro(soloMachones, obra(x)).filas.some((f) => f.id.startsWith("machon/") && f.estado === "fail")) {
        a = x;
        break;
      }
    }
  }

  // 2. Los refuerzos, estación a estación
  const fyd = getFyd(obra(a).fyk);
  const fctm = d.material.tipo === "hormigon" ? fctmAdherencia(d.material.fck) : 0;
  const t = d.espesor;
  const alarga = (diametro: number, dir: DireccionMuro) => t + computeAnchorage(diametro, fctm, fyd, dir === "vertical" ? "inf" : "sup", 1000 * t).lb_rqd / 1000;
  /** ¿Cumple la estación en las filas de su dirección y esa cara con este armado? */
  const cumpleEstacion = (fr: FranjaDemandasMuro, e: EstacionMuro, c: CaraMuro, x: ArmadoMuro): boolean => {
    probados++;
    const solo: DemandasMuro = { ...d, franjas: [{ ...fr, estaciones: [e] }], machones: [] };
    return !comprobarMuro(solo, obra(x)).filas.some((f) => f.estado === "fail" && f.cara === c && FILA_ESTACION.test(f.id));
  };
  const refuerzos: RefuerzoMuro[] = [];
  for (const fr of d.franjas) {
    const dir = fr.franja.direccion;
    for (const c of CARAS_MURO) {
      const base = a[dir][c];
      const candidatos = [base.separacion, base.separacion / 2].flatMap((separacion) => DIAMETROS_REFUERZO.map((diametro) => ({ diametro, separacion })));
      // Lo que pide cada estación (null: basta la base; undefined: nada basta)
      const pide = fr.estaciones.map((e): BarrasMuro | null | undefined => {
        if (cumpleEstacion(fr, e, c, a)) return null;
        for (const b of candidatos) {
          const prueba: RefuerzoMuro = { direccion: dir, cara: c, s: [e.s - 1e-3, e.s + 1e-3], z: [e.z - 1e-3, e.z + 1e-3], barras: b };
          if (cumpleEstacion(fr, e, c, { ...a, refuerzos: [prueba] })) return b;
        }
        return undefined;
      });
      // Las estaciones seguidas que piden refuerzo, en un refuerzo del ancho de la franja
      let i = 0;
      while (i < pide.length) {
        if (pide[i] === null) {
          i++;
          continue;
        }
        let j = i;
        while (j + 1 < pide.length && pide[j + 1] !== null) j++;
        const barras = pide.slice(i, j + 1).filter((b): b is BarrasMuro => !!b);
        for (let k = i; k <= j; k++) if (pide[k] === undefined) sinRefuerzo.push({ franja: fr.franja.id, l: fr.estaciones[k]!.l, cara: c, motivo: `Ningún refuerzo de la tabla (hasta Ø${DIAMETROS_REFUERZO.at(-1)} a la mitad de la separación de la base) basta: hay que cambiar el espesor o el hormigón.` });
        if (barras.length) {
          const b = barras.reduce((x, y) => (areaBarrasMuro(y) > areaBarrasMuro(x) ? y : x));
          const largo = alarga(b.diametro, dir);
          const [la, lb] = [Math.max(fr.franja.l0, fr.estaciones[i]!.l - largo), Math.min(fr.franja.l1, fr.estaciones[j]!.l + largo)];
          const [tt0, tt1] = [fr.franja.t0, fr.franja.t1];
          refuerzos.push(dir === "vertical" ? { direccion: dir, cara: c, s: [tt0, tt1], z: [la, lb], barras: b } : { direccion: dir, cara: c, s: [la, lb], z: [tt0, tt1], barras: b });
        }
        i = j + 1;
      }
    }
  }

  // 3. Unir los de franjas vecinas con la misma barra que se tocan y se pisan a lo largo
  const unidos = unir(refuerzos);
  const propuesto: ArmadoMuro = { ...a, ...(unidos.length ? { refuerzos: unidos } : {}) };
  return { armado: propuesto, comprobacion: comprobarMuro(d, obra(propuesto)), probados, sinRefuerzo };
}

/** Une los refuerzos de la misma dirección, cara y barra cuyos rectángulos se tocan o se pisan (su envolvente), hasta que no queda ninguno por unir. */
export function unir(rs: readonly RefuerzoMuro[]): RefuerzoMuro[] {
  const r = rs.map((x) => ({ ...x, s: [...x.s] as [number, number], z: [...x.z] as [number, number] }));
  const toca = (a: [number, number], b: [number, number]) => a[0] <= b[1] + 1e-6 && b[0] <= a[1] + 1e-6;
  for (let cambio = true; cambio; ) {
    cambio = false;
    for (let i = 0; i < r.length && !cambio; i++)
      for (let j = i + 1; j < r.length; j++) {
        const [p, q] = [r[i]!, r[j]!];
        if (p.direccion !== q.direccion || p.cara !== q.cara || p.barras.diametro !== q.barras.diametro || p.barras.separacion !== q.barras.separacion) continue;
        if (!toca(p.s, q.s) || !toca(p.z, q.z)) continue;
        p.s = [Math.min(p.s[0], q.s[0]), Math.max(p.s[1], q.s[1])];
        p.z = [Math.min(p.z[0], q.z[0]), Math.max(p.z[1], q.z[1])];
        r.splice(j, 1);
        cambio = true;
        break;
      }
  }
  // Las puntas, a 5 cm (como en las losas) sin salir de lo calculado: redondeadas hacia fuera
  const cinco = (x: number, arriba: boolean) => (arriba ? Math.ceil(x * 20 - 1e-9) : Math.floor(x * 20 + 1e-9)) / 20 + 0;
  return r.map((x) => ({ ...x, s: [cinco(x.s[0], false), cinco(x.s[1], true)] as [number, number], z: [cinco(x.z[0], false), cinco(x.z[1], true)] as [number, number] }));
}
