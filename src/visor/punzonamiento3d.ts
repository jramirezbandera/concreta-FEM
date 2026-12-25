/**
 * El punzonamiento en el 3D (`docs/fem3d/comprobaciones.md` §8.21 y `docs/fem3d/armado-3d.md` §1): de cada
 * unión de una losa con un pilar o con la punta de un muro, en todas las plantas, lo que dibuja la planta.
 *
 * - **La superficie crítica,** a 2·d de la cara del pilar: el perímetro en la cara de arriba y en la de
 *   abajo de la losa y, entre los dos, su pared, del color de su aprovechamiento. La de una unión que no se
 *   comprueba, sólo el perímetro de arriba.
 * - **Los cercos,** rama a rama: los perímetros y las ramas de cada uno, repartidas a lo largo de él como
 *   en la comprobación (`disposicionCercos`).
 *
 * Cada punto va en la cara de su losa: con su desnivel o, en una inclinada, en su plano. Todo, recortado con
 * las losas de la planta. Cada línea lleva su unión (`<pilar>/<planta>`, la clave de la comprobación) y su
 * pilar (`piezaObjeto`): un clic la elige y, elegido el pilar, se resaltan sus uniones. Puro: sin IO.
 */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import { regionesLosas } from "../agente/render/armado.ts";
import type { EntradaLeyenda } from "../agente/render/escena.ts";
import { huellaSeccion, PlantaFisica } from "../agente/render/modelo.ts";
import type { Vec2 } from "../compilador/fisico.ts";
import { inclinacionFisico } from "../compilador/inclinacion.ts";
import { puntoEnRegion } from "../compilador/poligonos.ts";
import { DATOS_ARMADO } from "../comprobaciones/armado.ts";
import { sidesForPosition } from "../comprobaciones/concreta/lib/calculations/punching.ts";
import { centroPunta, contornoPunta } from "../comprobaciones/dibujoPunta.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import { contornoA, dentroDe } from "./armadoPlanta.ts";
import type { Barra3D, V3 } from "./armaduras/espacio.ts";
import { COLORES_BARRAS_3D, enBuferes } from "./armaduras3d.ts";
import { alDia, claseAprovechamiento, COLOR_APROVECHAMIENTO, TEXTO_CLASE, type ClaseAprovechamiento } from "./comprobaciones.ts";
import { CLASE_CERCOS, type Diagramas3D } from "./diagramas3d.ts";
import type { Sesion } from "./sesion.ts";

type Resultado<T> = { valido: true; valor: T } | { valido: false; diagnosticos: Diagnostico[] };

const rgb = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
const medio = (p: readonly Vec2[]): Vec2 => [p.reduce((a, q) => a + q[0], 0) / p.length, p.reduce((a, q) => a + q[1], 0) / p.length];

/** `n` puntos repartidos a lo largo de unos trozos, con media separación en cada punta. */
export function repartidosEn(trozos: readonly (readonly Vec2[])[], n: number): Vec2[] {
  const lados = trozos.flatMap((t) => t.slice(1).map((b, i) => ({ a: t[i]!, b, l: Math.hypot(b[0] - t[i]![0], b[1] - t[i]![1]) })));
  const total = lados.reduce((s, x) => s + x.l, 0);
  if (!(total > 0) || !(n > 0)) return [];
  const r: Vec2[] = [];
  let [i, antes] = [0, 0];
  for (let k = 0; k < n; k++) {
    const s = ((k + 0.5) * total) / n;
    while (i < lados.length - 1 && antes + lados[i]!.l < s) antes += lados[i++]!.l;
    const { a, b, l } = lados[i]!;
    const t = l > 0 ? Math.min(1, (s - antes) / l) : 0;
    r.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
  }
  return r;
}

export function punzonamiento3D(s: Sesion, armado: ArmadoProyecto | undefined): Resultado<Diagramas3D> {
  const r = alDia(s, "punzonamiento", armado);
  if (!r.valido) return r;
  const f = s.proyecto.modelo;
  const origen = s.origen3D;
  const inc = inclinacionFisico(f);
  const rec = { ...DATOS_ARMADO, ...s.datosArmado }.recubrimiento / 1000;
  const lineas: number[] = [];
  const objeto: number[] = [];
  const clase: number[] = [];
  const color: number[] = [];
  const paredes: number[] = [];
  const colorPared: number[] = [];
  const objetos: string[] = [];
  const piezaObjeto: string[] = [];
  const ramas: Barra3D[] = [];
  const usadas = new Set<ClaseAprovechamiento>();
  const rel = (q: V3): V3 => [q[0] - origen[0], q[1] - origen[1], q[2] - origen[2]];
  for (const planta of f.plantas ?? []) {
    const fichas = r.valor.fichas.filter((p) => p.planta === planta.id);
    if (!fichas.length) continue;
    const pl = new PlantaFisica(f, planta.id);
    const pilares = new Map(pl.pilares().map((x) => [x.p.id, x]));
    const losas = pl.enPlanta(pl.f.losas);
    const regiones = regionesLosas(losas);
    for (const p of fichas) {
      const x = pilares.get(p.pieza);
      const h = x && huellaSeccion(x.p, x.seccion);
      const gm = p.geometria.tipo === "punzonamiento" ? p.geometria : undefined;
      const sc = gm?.seccion;
      const pt = gm?.punta;
      if (!gm?.d || (pt ? p.origen === "no-aplica" : !h || !sc)) continue;
      const c = pt ? centroPunta(pt) : "anillo" in h! ? medio(h.anillo) : h!.centro;
      const g = ((x?.p.giro ?? 0) * Math.PI) / 180;
      const ez: Vec2 = [Math.cos(g), Math.sin(g)];
      const ey: Vec2 = [Math.sin(g), -Math.cos(g)];
      const [a, b] = !sc || "D" in sc ? [0, 0] : [sc.h / 2000, sc.b / 2000];
      const r0 = sc && "D" in sc ? sc.D / 2000 : 0;
      // La losa de cada tramo del perímetro: la de la unión o, si la pasa, la de al lado. Un tramo va
      // entero en el plano de la suya, así que en una cumbrera se quiebra donde cambia
      const suya = losas.find((l) => l.id === p.parte.split(" · ")[1]);
      const orden = suya ? [suya, ...losas.filter((l) => l !== suya)] : losas;
      const losaEn = (q: Vec2) => orden.find((l) => regiones.has(l.id) && puntoEnRegion(q, regiones.get(l.id)!)) ?? suya;
      const trozos = (dist: number) => dentroDe(pt ? contornoPunta(pt, dist) : contornoA(c, ez, ey, a, b, r0 + dist), [...regiones.values()], !!pt);
      /** Un punto a `prof` m bajo la cara de arriba de una losa, medidos en perpendicular a ella. */
      const en = (l: (typeof losas)[number], q: Vec2, prof: number): V3 => {
        const plano = inc.plano(l.id);
        return [q[0], q[1], inc.cotaLosa(l.id, q[0], q[1])! - prof * (plano ? Math.hypot(1, plano.gx, plano.gy) : 1)];
      };
      const io = objetos.length;
      const n0 = lineas.length;
      const linea = (u: V3, v: V3, col: readonly number[], cl: number) => {
        lineas.push(...rel(u), ...rel(v));
        objeto.push(io);
        clase.push(cl);
        color.push(...col);
      };
      const tramos = (ts: readonly Vec2[][], pon: (l: (typeof losas)[number], u: Vec2, v: Vec2) => void) => {
        for (const t of ts)
          for (let i = 0; i + 1 < t.length; i++) {
            const l = losaEn([(t[i]![0] + t[i + 1]![0]) / 2, (t[i]![1] + t[i + 1]![1]) / 2]);
            if (l) pon(l, t[i]!, t[i + 1]!);
          }
      };
      const cl = claseAprovechamiento(p);
      const col = rgb(COLOR_APROVECHAMIENTO[cl]);
      tramos(trozos((2 * gm.d) / 1000), (l, u, v) => {
        linea(en(l, u, 0), en(l, v, 0), col, 0);
        if (p.origen === "no-aplica") return;
        const [A, B, C, D] = [en(l, u, 0), en(l, v, 0), en(l, v, l.espesor), en(l, u, l.espesor)];
        linea(D, C, col, 0);
        for (const q of [A, B, C, A, C, D]) paredes.push(...rel(q));
        colorPared.push(...col, ...col);
      });
      const arm = p.armado.tipo === "punzonamiento" ? p.armado.armado : undefined;
      const n = gm.perimetros ?? 0;
      if (arm?.separacion && arm.ramas && arm.diametro && n && gm.alcance) {
        const { separacion, ramas: porCara, diametro } = arm;
        for (let i = 0; i < n; i++) {
          const ri = (gm.alcance - (n - 1 - i) * separacion) / 1000;
          if (!(ri > 0)) continue;
          const ts = trozos(ri);
          tramos(ts, (l, u, v) => linea(en(l, u, rec), en(l, v, rec), [0, 0, 0], CLASE_CERCOS));
          for (const q of repartidosEn(ts, sidesForPosition((gm.posicion ?? "interior") as Parameters<typeof sidesForPosition>[0]) * porCara)) {
            const l = losaEn(q);
            if (l) ramas.push({ p: [en(l, q, rec), en(l, q, l.espesor - rec)], d: diametro, grupo: "cercos", pieza: pt ? pt.muro : p.pieza, elige: p.clave, tipo: pt ? "muro" : "pilar", planta: planta.id });
          }
        }
      }
      if (lineas.length === n0) continue;
      usadas.add(cl);
      objetos.push(p.clave);
      piezaObjeto.push(p.pieza);
    }
  }
  const n = objeto.length;
  const leyenda: EntradaLeyenda[] = (["no-cumple", "alto", "cumple", "sin-armado", "no-aplica"] as const).filter((x) => usadas.has(x)).map((x) => ({ relleno: COLOR_APROVECHAMIENTO[x], texto: `Perímetro crítico · ${TEXTO_CLASE[x].charAt(0).toLowerCase()}${TEXTO_CLASE[x].slice(1)}` }));
  if (ramas.length) leyenda.push({ relleno: COLORES_BARRAS_3D[3]!, texto: "Cercos: sus ramas, en cada perímetro" });
  return {
    valido: true,
    valor: {
      esfuerzo: "My",
      unidad: "",
      origen,
      escala: { m: 1, valor: 1 },
      positivo: new Float32Array(0),
      negativo: new Float32Array(0),
      lineas: Float32Array.from(lineas),
      signoLinea: new Uint8Array(n),
      objetos,
      objetoLinea: Uint32Array.from(objeto),
      claseLinea: Uint8Array.from(clase),
      piezaObjeto,
      colorLinea: Uint8Array.from(color),
      paredes: { triangulos: Float32Array.from(paredes), color: Uint8Array.from(colorPared) },
      armaduras: enBuferes(ramas, f, origen),
      extremos: [],
      piezas: [],
      ejes: new Float32Array(0),
      ejePieza: new Uint32Array(0),
      ejeS: new Float64Array(0),
      conjunto: { descripcion: "El armado del proyecto", n: 0 },
      leyenda,
      notas: objetos.length
        ? ["De cada unión de un pilar (o de la punta de un muro) con una losa: la superficie crítica, a 2·d de su cara y en todo el canto de la losa, del color de su aprovechamiento, y las ramas de sus cercos, repartidas a lo largo de cada perímetro (en radial, no en cruz). Todo, cortado en el borde de las losas. Un clic elige la unión."]
        : ["Ninguna losa pasa carga a un pilar por su huella."],
    },
  };
}
