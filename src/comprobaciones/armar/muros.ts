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
 *     `diametrosRefuerzo` a la separación de la base (y si no, a la mitad) que la hace cumplir. Si ninguna
 *     lo arregla todo (el cortante no lo arregla ninguna barra), la primera que arregla lo demás, y se dice.
 *  3. **El despiece** (como en las losas, CO6-g): las estaciones seguidas de una franja que piden refuerzo
 *     son un refuerzo de su ancho, con la mayor barra que piden, alargado por cada punta lo que su barra
 *     necesita para anclarse (`computeAnchorage` de Concreta) más el canto del muro (el decalaje), sin
 *     salir de la franja; los de franjas vecinas con la misma barra que se tocan y se pisan a lo largo,
 *     uno solo (su rectángulo envolvente).
 *  4. **Los machones** (A3-14): si uno no cumple a flexión en su plano (o, corto, como pilar), un
 *     refuerzo vertical en las dos caras en todo su largo, alargado por arriba y por abajo como los de
 *     las franjas: la primera barra de `DIAMETROS_REFUERZO` a la separación de la base (y si no, a la
 *     mitad) que lo hace cumplir.
 *  5. **Los dinteles** (A3-15): si la parrilla no basta a un dintel (como viga o, de gran canto, por
 *     bielas y tirantes), su armado propio: lo más pequeño de las tablas y, mientras falle una fila, sube
 *     un puesto la armadura de esa fila (la inferior, la superior o los cercos). La malla mínima del alma
 *     de los de gran canto va con las reglas de la parrilla base (1).
 *
 *  Lo que ha puesto el usuario (`fijas.ts`: la parrilla de una cara, las horquillas, los cercos de borde;
 *  y los refuerzos y los dinteles con `fijo`) se conserva, y lo demás se busca con ello puesto.
 *  6. Se comprueba el muro entero con lo propuesto. Lo que no cumple, sin propuesta y con el motivo.
 */
import { computeAnchorage, fctmAdherencia } from "../concreta/lib/calculations/rcSlabs.ts";
import { getFyd } from "../concreta/data/materials.ts";
import type { DatosArmado } from "../armado.ts";
import type { BarrasCara, CercosViga } from "../armado.ts";
import { conMarcas, esFija, fijaDe } from "../fijas.ts";
import { areaBarrasMuro, CARAS_MURO, type ArmadoDintel, type ArmadoMuro, type BarrasMuro, type CaraMuro, type DireccionMuro, type HorquillasMuro, type RefuerzoMuro } from "../armadoMuros.ts";
import { armadoMuroObra, comprobarMuro, GRAN_CANTO, HORQUILLAS_M2, motivoHorquillas, type ComprobacionMuro } from "../comprobar/muros.ts";
import { cercosBordeMaximos } from "../sismoArmado.ts";
import { comoPantalla, type DemandasMuro, type EstacionMuro, type FranjaDemandasMuro } from "../demandas/muros.ts";

/** Las parrillas base, de menos a más acero por metro (desempate: la de más separación). */
export const TABLA_BASE: readonly BarrasMuro[] = (() => {
  const r: BarrasMuro[] = [];
  for (const diametro of [10, 12, 16, 20]) for (const separacion of [300, 250, 200, 150, 125, 100]) r.push({ diametro, separacion });
  return r.sort((a, b) => areaBarrasMuro(a) - areaBarrasMuro(b) || b.separacion - a.separacion);
})();
export const DIAMETROS_REFUERZO = [10, 12, 16, 20, 25];
/** A3-15: las barras de una cara de un dintel y sus cercos, de menos a más acero. */
export const TABLA_DINTEL_BARRAS: readonly BarrasCara[] = [2, 3, 4].flatMap((n) => [12, 16, 20, 25].map((diametro) => ({ n, diametro }))).sort((a, b) => a.n * a.diametro ** 2 - b.n * b.diametro ** 2 || a.n - b.n);
export const TABLA_DINTEL_CERCOS: readonly CercosViga[] = [8, 10, 12].flatMap((diametro) => [200, 150, 100, 75].map((separacion) => ({ diametro, separacion, ramas: 2 }))).sort((a, b) => a.diametro ** 2 / a.separacion - b.diametro ** 2 / b.separacion || b.separacion - a.separacion);

export interface PropuestaMuro {
  armado: ArmadoMuro;
  comprobacion: ComprobacionMuro;
  /** Armados probados (parrillas y refuerzos). */
  probados: number;
  /** Lo que se queda sin propuesta: las estaciones donde ningún refuerzo de la tabla basta. */
  sinRefuerzo: { franja: string; l: number; cara: CaraMuro; motivo: string }[];
  /** R4 (F26): por qué el armado propuesto no puede cumplir (la base no cabe en el espesor). */
  motivo?: string;
}

/** R5 (F29): las horquillas que se proponen, con el Ø de un cerco de pilar para la mayor vertical. */
export function horquillasPara(a: Pick<ArmadoMuro, "vertical" | "refuerzos">): HorquillasMuro {
  const dv = Math.max(...CARAS_MURO.map((c) => a.vertical[c].diametro), ...(a.refuerzos ?? []).filter((r) => r.direccion === "vertical").map((r) => r.barras.diametro));
  const diametro = [6, 8, 10, 12].find((x) => x >= Math.max(6, dv / 4)) ?? 12;
  return { diametro, porM2: HORQUILLAS_M2 };
}

/** D1: los cercos de borde que se proponen: los de la figura 4.21, a un múltiplo de 1 cm. */
export function bordePara(a: Pick<ArmadoMuro, "vertical">, t: number): { diametro: number; separacion: number } {
  const e = cercosBordeMaximos(t, Math.min(...CARAS_MURO.map((c) => a.vertical[c].diametro)));
  return { diametro: e.diametro, separacion: Math.max(50, Math.floor(e.separacion / 10 + 1e-9) * 10) };
}

const QUE_FALLA: Record<string, string> = { flexion: "la flexocompresión", pandeo: "el pandeo", cortante: "el cortante", fisuracion: "la fisuración" };
/** Una estación a la que no le cabe ninguna barra de refuerzo. */
const SIN_BARRA: BarrasMuro = { diametro: 0, separacion: 0 };
const FILA_ESTACION = /\/(flexion|pandeo|cortante|fisuracion)$/;
/** R4 (F26): que quepan las capas; el refuerzo que no cabe se descarta como el que no basta. */
const FILA_CAPAS = /\/(capas|libre)$/;
const REGLA = /\/(as-min|separacion|capas|libre|malla-(vertical|horizontal)-(izquierda|derecha))$/;

export function proponerMuro(demandas: DemandasMuro, datos?: DatosArmado, previo?: Partial<ArmadoMuro>): PropuestaMuro {
  const d = comoPantalla(demandas, previo?.pantalla);
  let probados = 0;
  const obra = (a: ArmadoMuro) => armadoMuroObra(a, datos);
  const sinRefuerzo: PropuestaMuro["sinRefuerzo"] = [];
  const beta = { ...(previo?.beta !== undefined ? { beta: previo.beta } : {}), ...(previo?.pantalla !== undefined ? { pantalla: previo.pantalla } : {}) };

  // 1. La base: la primera de la tabla que cumple las reglas en cada cara (la vertical, luego la horizontal)
  // Con los dinteles de gran canto: su malla mínima del alma (§9.7(1)) es una regla de la base
  const sinFranjas: DemandasMuro = { ...d, franjas: [], machones: [], dinteles: (d.dinteles ?? []).filter((x) => x.luz < GRAN_CANTO * x.canto) };
  const reglas = (a: ArmadoMuro) => comprobarMuro(sinFranjas, obra(a)).filas.filter((f) => REGLA.test(f.id));
  const minima = TABLA_BASE[0]!;
  const suya = (dir: DireccionMuro, c: CaraMuro) => fijaDe<BarrasMuro>(previo, `${dir}.${c}`);
  const cara = (dir: DireccionMuro) => ({ izquierda: suya(dir, "izquierda") ?? minima, derecha: suya(dir, "derecha") ?? minima });
  let a: ArmadoMuro = { vertical: cara("vertical"), horizontal: cara("horizontal"), ...beta };
  for (const dir of ["vertical", "horizontal"] as const)
    for (const c of CARAS_MURO) {
      if (suya(dir, c)) continue;
      for (const b of TABLA_BASE) {
        probados++;
        const x: ArmadoMuro = { ...a, [dir]: { ...a[dir], [c]: b } };
        // La vertical de las dos caras va junta: el mínimo es de las dos (con la otra cara igual)
        if (dir === "vertical") x.vertical = c === "izquierda" ? { izquierda: b, derecha: suya("vertical", "derecha") ?? b } : { izquierda: a.vertical.izquierda, derecha: b };
        const fallan = reglas(x).filter((f) => f.estado === "fail" && f.direccion === dir && (f.cara === undefined || f.cara === c));
        if (!fallan.length) {
          a = x;
          break;
        }
      }
    }
  // R4 (F26): si ni la base cabe en el espesor, no hay propuesta que lo arregle (más acero no cabe): se
  // dice, y los refuerzos se buscan sin esa regla, para que se vea lo demás que pide
  const noCaben = reglas(a).find((f) => f.estado === "fail" && f.id.endsWith("/capas"));
  const motivo = noCaben ? `No caben las cuatro capas de la parrilla en el espesor (${noCaben.fila.valueStr}, ${noCaben.fila.limitStr}): hay que subir el espesor o bajar el recubrimiento` : undefined;
  // Los machones: la horizontal de las dos caras sube hasta que cumplen a cortante en el plano
  if (d.machones.length) {
    const soloMachones: DemandasMuro = { ...d, franjas: [], dinteles: [] };
    const i0 = TABLA_BASE.findIndex((b) => areaBarrasMuro(b) >= Math.max(areaBarrasMuro(a.horizontal.izquierda), areaBarrasMuro(a.horizontal.derecha)) - 1e-9);
    for (let i = Math.max(0, i0); i < TABLA_BASE.length; i++) {
      const b = TABLA_BASE[i]!;
      const x: ArmadoMuro = { ...a, horizontal: { izquierda: !suya("horizontal", "izquierda") && areaBarrasMuro(b) >= areaBarrasMuro(a.horizontal.izquierda) ? b : a.horizontal.izquierda, derecha: !suya("horizontal", "derecha") && areaBarrasMuro(b) >= areaBarrasMuro(a.horizontal.derecha) ? b : a.horizontal.derecha } };
      probados++;
      if (!comprobarMuro(soloMachones, obra(x)).filas.some((f) => f.id.startsWith("machon/") && f.id.endsWith("/cortante") && f.estado === "fail")) {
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
  const cumpleEstacion = (fr: FranjaDemandasMuro, e: EstacionMuro, c: CaraMuro, x: ArmadoMuro): boolean => !fallanEstacion(fr, e, c, x).length;
  /** Qué falla en ella: `flexion`, `pandeo`, `cortante`, `fisuracion`, `capas` o `libre`. */
  const fallanEstacion = (fr: FranjaDemandasMuro, e: EstacionMuro, c: CaraMuro, x: ArmadoMuro): string[] => {
    probados++;
    const solo: DemandasMuro = { ...d, franjas: [{ ...fr, estaciones: [e] }], machones: [], dinteles: [] };
    return comprobarMuro(solo, obra(x)).filas.filter((f) => f.estado === "fail" && f.cara === c && (FILA_ESTACION.test(f.id) || (!noCaben && FILA_CAPAS.test(f.id)))).map((f) => f.id.split("/").at(-1)!);
  };
  const refuerzos: RefuerzoMuro[] = [];
  /** Los del usuario: cuentan en todo lo que sigue y no se unen con los propuestos. */
  const suyos = (previo?.refuerzos ?? []).filter((r) => r.fijo);
  if (suyos.length) a = { ...a, refuerzos: suyos };
  for (const fr of d.franjas) {
    const dir = fr.franja.direccion;
    for (const c of CARAS_MURO) {
      const base = a[dir][c];
      const candidatos = [base.separacion, base.separacion / 2].flatMap((separacion) => DIAMETROS_REFUERZO.map((diametro) => ({ diametro, separacion })));
      // Lo que pide cada estación (null: basta la base); si ninguna barra basta, la que arregla lo que se puede
      const pide = fr.estaciones.map((e): BarrasMuro | null => {
        if (cumpleEstacion(fr, e, c, a)) return null;
        const probadas: { b: BarrasMuro; fallan: string[] }[] = [];
        for (const b of candidatos) {
          // A lo ancho, el de la franja (como el refuerzo que se pone); a lo largo, la estación
          const [tt0, tt1] = [fr.franja.t0, fr.franja.t1];
          const prueba: RefuerzoMuro = dir === "vertical" ? { direccion: dir, cara: c, s: [tt0, tt1], z: [e.z - 1e-3, e.z + 1e-3], barras: b } : { direccion: dir, cara: c, s: [e.s - 1e-3, e.s + 1e-3], z: [tt0, tt1], barras: b };
          const fallan = fallanEstacion(fr, e, c, { ...a, refuerzos: [...suyos, prueba] });
          if (!fallan.length) return b;
          probadas.push({ b, fallan });
        }
        // Lo que falla con todas no lo arregla el acero; entre las que caben, la primera que arregla lo demás o, si no, la mayor
        const caben = probadas.filter((x) => !x.fallan.some((f) => f === "capas" || f === "libre"));
        const siempre = probadas[0]!.fallan.filter((f) => probadas.every((x) => x.fallan.includes(f)));
        const mejor = caben.find((x) => x.fallan.every((f) => siempre.includes(f))) ?? caben.at(-1);
        const quedan = (mejor?.fallan ?? siempre).map((f) => QUE_FALLA[f] ?? f);
        sinRefuerzo.push({ franja: fr.franja.id, l: e.l, cara: c, motivo: `Ningún refuerzo de la tabla (hasta Ø${DIAMETROS_REFUERZO.at(-1)} a la mitad de la separación de la base) basta${quedan.length ? ` (${quedan.join(" y ")})` : ""}: hay que cambiar el espesor o el hormigón.` });
        return mejor?.b ?? SIN_BARRA;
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
        const barras = pide.slice(i, j + 1).filter((b): b is BarrasMuro => b !== null && b !== SIN_BARRA);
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

  // 4. Los machones que no cumplen a flexión en su plano (o como pilar): un refuerzo vertical en las dos caras
  const zMin = Math.min(...d.plantas.map((p) => p.z0));
  const zMax = Math.max(...d.plantas.map((p) => p.z1));
  for (const m of d.machones) {
    const solo: DemandasMuro = { ...d, franjas: [], dinteles: [], machones: [m] };
    const falla = (rs: RefuerzoMuro[]) => {
      probados++;
      return comprobarMuro(solo, obra({ ...a, refuerzos: [...suyos, ...refuerzos, ...rs] })).filas.some((f) => f.estado === "fail" && f.id.startsWith(`machon/${m.id}/`) && !f.id.endsWith("/cortante"));
    };
    if (!falla([])) continue;
    const base = a.vertical.izquierda.separacion <= a.vertical.derecha.separacion ? a.vertical.izquierda : a.vertical.derecha;
    for (const b of [base.separacion, base.separacion / 2].flatMap((separacion) => DIAMETROS_REFUERZO.map((diametro) => ({ diametro, separacion })))) {
      const largo = alarga(b.diametro, "vertical");
      const z: [number, number] = [Math.max(zMin, m.z0 - largo), Math.min(zMax, m.z1 + largo)];
      const rs = CARAS_MURO.map((c): RefuerzoMuro => ({ direccion: "vertical", cara: c, s: [m.desde, m.hasta], z, barras: b }));
      if (!falla(rs)) {
        refuerzos.push(...rs);
        break;
      }
    }
  }

  // 5. Los dinteles a los que no basta la parrilla: su armado propio
  const dinteles: Record<string, ArmadoDintel> = {};
  for (const x of d.dinteles ?? []) {
    if (!x.secciones.length) continue;
    const suyo = previo?.dinteles?.[x.id];
    if (suyo?.fijo) {
      dinteles[x.id] = suyo;
      continue;
    }
    const solo: DemandasMuro = { ...d, franjas: [], machones: [], dinteles: [x] };
    const fallan = (ad?: ArmadoDintel) => {
      probados++;
      // Sólo lo que arregla su armado (o nada: la sección); la malla del alma es de la base
      return comprobarMuro(solo, obra({ ...a, ...(ad ? { dinteles: { [x.id]: ad } } : {}) })).filas.filter((f) => f.estado === "fail" && (f.grupo.startsWith("dintel:") || f.grupo === "seccion"));
    };
    if (!fallan().length) continue;
    const i = { inferior: 0, superior: 0, cercos: 0 };
    const armado = (): ArmadoDintel => ({ inferior: TABLA_DINTEL_BARRAS[i.inferior]!, superior: TABLA_DINTEL_BARRAS[i.superior]!, cercos: TABLA_DINTEL_CERCOS[i.cercos]! });
    for (let vuelta = 0; vuelta < 200; vuelta++) {
      const fs = fallan(armado());
      if (!fs.length) {
        dinteles[x.id] = armado();
        break;
      }
      const que = fs[0]!.grupo.split(":").at(-1) as keyof typeof i | "seccion";
      if (!(que in i)) break;
      const k = que as keyof typeof i;
      if (i[k] + 1 >= (k === "cercos" ? TABLA_DINTEL_CERCOS.length : TABLA_DINTEL_BARRAS.length)) break;
      i[k]++;
    }
  }

  // 3. Unir los de franjas vecinas con la misma barra que se tocan y se pisan a lo largo
  const unidos = [...suyos, ...unir(refuerzos)];
  const sinAtar: ArmadoMuro = { ...a, ...(unidos.length ? { refuerzos: unidos } : {}), ...(Object.keys(dinteles).length ? { dinteles } : {}) };
  // 4. R5 (F29): las horquillas, si las parrillas las piden (§9.6.4(2)): 4 por m², con el Ø de un
  // cerco de pilar para la mayor vertical (§9.5.3(1): ≥ máx(6, Ø/4))
  const [hSuyas, bSuyos] = [fijaDe<HorquillasMuro>(previo, "horquillas"), fijaDe<NonNullable<ArmadoMuro["cercosBorde"]>>(previo, "cercosBorde")];
  const propuesto: ArmadoMuro = conMarcas(
    {
      ...sinAtar,
      ...(hSuyas ? { horquillas: hSuyas } : !esFija(previo, "horquillas") && motivoHorquillas(obra(sinAtar), d.tierras) ? { horquillas: horquillasPara(sinAtar) } : {}),
      ...(bSuyos ? { cercosBorde: bSuyos } : !esFija(previo, "cercosBorde") && d.sismo && d.machones.length ? { cercosBorde: bordePara(sinAtar, 1000 * t) } : {}),
    },
    previo,
  );
  return { armado: propuesto, comprobacion: comprobarMuro(d, obra(propuesto)), probados, sinRefuerzo, ...(motivo ? { motivo } : {}) };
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
