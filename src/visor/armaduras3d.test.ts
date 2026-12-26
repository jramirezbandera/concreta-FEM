/**
 * El armado en 3D (`docs/fem3d/armado-3d.md`): cada barra mide lo que dice su despiece, están todas y
 * ninguna se sale del hormigón.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { Proyecto } from "../agente/proyecto.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { despieceMuro } from "../comprobaciones/despieceMuros.ts";
import { corridasPlano, zapatasPlano } from "../planos/zapatas.ts";
import { pilaresDespiezados } from "../planos/pilares.ts";
import { numerarPorticos } from "../planos/porticos.ts";
import { armadoEnteroDePrueba, consultasDePrueba } from "../pruebas/armadoDePrueba.ts";
import { largoBarra, type Barra3D, type V3 } from "./armaduras/espacio.ts";
import { barrasCimentacion } from "./armaduras/cimentacion.ts";
import { barrasMuros } from "./armaduras/muros.ts";
import { armaduras3D, barrasArmado, PIEZAS_ARMADAS } from "./armaduras3d.ts";
import { datosDespieceMuro } from "./datosDespiece.ts";
import { piezasSolido, piezasZapatas, type Cara } from "./solido.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
const leer = (n: string) => JSON.parse(readFileSync(join(RAIZ, "validacion", "ejemplos", "app", `${n}.json`), "utf8")) as Proyecto;

/** Los metros de cada Ø. */
const metros = (xs: Iterable<readonly [number, number]>) => {
  const r = new Map<number, number>();
  for (const [d, l] of xs) r.set(d, (r.get(d) ?? 0) + l);
  return r;
};
const deBarras = (bs: readonly Barra3D[]) => metros(bs.map((b) => [b.d, largoBarra(b)] as const));
/** Los mismos metros, con lo que cambia el dibujo: al meterse hacia dentro para solaparse o al doblar una esquina. */
const iguales = (a: Map<number, number>, b: Map<number, number>, tol: number, que: string) => {
  expect([...a.keys()].sort(), que).toEqual([...b.keys()].sort());
  for (const [d, l] of b) expect(Math.abs(a.get(d)! / l - 1), `${que}, Ø${d}: ${a.get(d)!.toFixed(1)} frente a ${l.toFixed(1)} m`).toBeLessThan(tol);
};

/** Si un punto está dentro de alguna de las piezas (los cortes de una recta con sus caras, en número impar) o a menos de `aire` m de una cara. */
function dentroDe(piezas: readonly { caras: readonly Cara[] }[]): (p: V3) => boolean {
  const u: V3 = [0.5773, 0.6111, 0.5414];
  const xs = piezas.map((x) => {
    const ps = x.caras.flatMap((c) => c.p);
    const min = [0, 1, 2].map((k) => Math.min(...ps.map((p) => p[k]!)));
    const max = [0, 1, 2].map((k) => Math.max(...ps.map((p) => p[k]!)));
    return { t: x.caras.flatMap((c) => c.p.slice(2).map((_, i) => [c.p[0]!, c.p[i + 1]!, c.p[i + 2]!] as const)), min, max };
  });
  const corta = (o: V3, [a, b, c]: readonly [V3, V3, V3]) => {
    const [e, f] = [[b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]] as [V3, V3];
    const h = [u[1] * f[2] - u[2] * f[1], u[2] * f[0] - u[0] * f[2], u[0] * f[1] - u[1] * f[0]];
    const D = e[0] * h[0]! + e[1] * h[1]! + e[2] * h[2]!;
    if (Math.abs(D) < 1e-14) return false;
    const s = [o[0] - a[0], o[1] - a[1], o[2] - a[2]];
    const v = (s[0]! * h[0]! + s[1]! * h[1]! + s[2]! * h[2]!) / D;
    if (v < 0 || v > 1) return false;
    const q = [s[1]! * e[2] - s[2]! * e[1], s[2]! * e[0] - s[0]! * e[2], s[0]! * e[1] - s[1]! * e[0]];
    const w = (u[0] * q[0]! + u[1] * q[1]! + u[2] * q[2]!) / D;
    return w >= 0 && v + w <= 1 && (f[0] * q[0]! + f[1] * q[1]! + f[2] * q[2]!) / D > 0;
  };
  const en = (p: V3) => xs.some((x) => [0, 1, 2].every((k) => p[k]! >= x.min[k]! && p[k]! <= x.max[k]!) && x.t.filter((t) => corta(p, t)).length % 2 === 1);
  // Justo en la junta de dos piezas la recta puede no cortar a ninguna: se mira también a 1 mm
  return (p) => en(p) || en([p[0] + 1e-3, p[1] + 3e-4, p[2] - 1e-4]) || en([p[0] - 1e-3, p[1] - 3e-4, p[2] + 1e-4]);
}

/**
 * Las que se salen porque el modelo es así: un pilar que cambia de armado en una planta que no lo toca (su
 * patilla no tiene forjado), y las esquinas de unas vigas que acaban en el eje de la punta de un muro.
 */
const SABIDAS: Record<string, Partial<Record<(typeof PIEZAS_ARMADAS)[number], RegExp>>> = { vivienda: { pilares: /^P\d+ pilar Ø12 en .*3\.370 / }, muestrario: { vigas: /^V(1|3|8) / } };

it("la patilla de una espera mira el vuelo de su tramo, también en un muro cerrado", () => {
  const b = { diametro: 20, separacion: 250 };
  const caras = { izquierda: b, derecha: b };
  const f = {
    plantas: [{ id: "N1", altura: 3 }, { id: "CIM", altura: 3 }],
    materiales: [{ id: "HA", tipo: "hormigon", fck: 30 }],
    secciones: [], pilares: [], vigas: [], casos: [], cargas: [],
    muros: [{ id: "M", puntos: [[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]], desde: "CIM", hasta: "N1", espesor: 0.2, material: "HA" }],
  } as unknown as ModeloFisico;
  // Dando la vuelta a la izquierda, la derecha es la de fuera. Sólo el tramo 2 (x = 4) no tiene vuelo por fuera
  const armado = { muros: { M: { vertical: caras, horizontal: caras } }, zapatasCorridas: { M: { h: 0.5, vueloIzquierda: 0.6, vueloDerecha: 0.6, tramos: { "2": { vueloDerecha: 0 } } } } } as unknown as ArmadoProyecto;
  const es = barrasMuros(f, armado, undefined).filter((x) => x.grupo === "esperas" && x.p[1]![1] > 0.5 && x.p[1]![1] < 3.5);
  const mira = (x: number) => new Set(es.filter((e) => Math.abs(e.p[1]![0] - x) < 1e-3 + 0.1 && Math.sign(e.p[1]![0] - x) !== 0).map((e) => `${e.p[1]![0] > x ? "der" : "izq"} ${Math.sign(e.p[0]![0] - e.p[1]![0])}`));
  // En x = 0, las dos cruzan; en x = 4, la de dentro no cabe hacia fuera y va hacia dentro, como la de fuera
  expect([...mira(0)].sort()).toEqual(["der -1", "izq 1"]);
  expect([...mira(4)].sort()).toEqual(["der -1", "izq -1"]);
});

it("una zapata lleva debajo las barras de x; con el lindero sólo según y, las de y, como se comprueba (JU4-1)", () => {
  const f = {
    plantas: [{ id: "N1", altura: 3 }, { id: "CIM", altura: 3 }],
    materiales: [{ id: "HA", tipo: "hormigon", fck: 30 }],
    secciones: [{ id: "P", forma: "rectangular", b: 0.3, h: 0.3, material: "HA" }],
    pilares: [{ id: "P1", x: 0, y: 0, desde: "CIM", hasta: "N1", seccion: "P" }], vigas: [], muros: [], casos: [], cargas: [],
  } as unknown as ModeloFisico;
  /** La cota de las barras de abajo de cada dirección, m. */
  const cotas = (linderos?: string[]) => {
    const b = { diametro: 16, separacion: 200 };
    const armado = { zapatas: { P1: { B: 1.8, L: 1.8, h: 0.5, inferior: { x: b, y: b }, ...(linderos ? { linderos } : {}) } } } as unknown as ArmadoProyecto;
    const bs = barrasCimentacion(f, armado, undefined);
    const de = (i: 0 | 1) => {
      // (el tramo más largo de la barra, sin sus patillas)
      const x = bs.map((y) => y.p.slice(1).map((q, k) => [y.p[k]!, q] as const).reduce((p, q) => (Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) > Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]) ? q : p)));
      return x.find(([p, q]) => Math.abs(q[i] - p[i]) > 1)![0][2];
    };
    return { x: de(0), y: de(1) };
  };
  const [centrada, segunX, segunY, esquina] = [cotas(), cotas(["-x"]), cotas(["+y"]), cotas(["-x", "+y"])];
  for (const c of [centrada, segunX, esquina]) expect(c.y - c.x).toBeCloseTo(0.016, 9);
  expect(segunY.x - segunY.y).toBeCloseTo(0.016, 9);
});

describe.each(["vivienda", "viviendas", "muestrario", "nucleo", "edificio"])("«%s»", (nombre) => {
  const { armado: _, ...p } = leer(nombre);
  const f = p.modelo;
  const q = consultasDePrueba(f, p.opciones);
  const armado = armadoEnteroDePrueba(f, q);
  const de = (que: (typeof PIEZAS_ARMADAS)[number]) => barrasArmado(q, f, armado, p.obra, [que]);

  it("pilares: los metros de su despiece", () => {
    const debe = pilaresDespiezados(q, f, armado, p.obra).flatMap((x) => [...x.despiece.esperas, ...x.despiece.tramos.flatMap((t) => [...t.barras, ...t.esperas])].map((b) => [b.diametro, b.n * b.largo] as const));
    iguales(deBarras(de("pilares").filter((b) => b.grupo !== "cercos")), metros(debe), 0.005, "barras");
    const cercos = pilaresDespiezados(q, f, armado, p.obra).reduce((t, x) => t + x.despiece.tramos.reduce((s, y) => s + y.cercos.reduce((v, c) => v + c.n * (1 + (c.interiores ?? []).reduce((w, i) => w + i.n, 0)), 0), 0), 0);
    expect(de("pilares").filter((b) => b.grupo === "cercos")).toHaveLength(cercos);
  });

  it("vigas: los metros de su despiece, y sus cercos", () => {
    const ds = numerarPorticos(q, f, armado, p.obra?.armado).map((x) => x.despiece);
    const bs = de("vigas");
    if (!ds.some((d) => d.barras.length)) return expect(bs).toEqual([]);
    iguales(deBarras(bs.filter((b) => b.grupo !== "cercos")), metros(ds.flatMap((d) => d.barras.map((b) => [b.diametro, b.n * b.largo] as const))), 0.005, "barras");
    expect(bs.filter((b) => b.cerrada)).toHaveLength(ds.reduce((t, d) => t + d.cercos.reduce((s, c) => s + c.n, 0), 0));
  });

  it("muros: las barras de su despiece, una a una", () => {
    const debe = (f.muros ?? []).flatMap((w) => {
      const d = datosDespieceMuro(f, w.id, armado.zapatasCorridas, p.obra?.armado)!;
      return despieceMuro(d.geometria, armado.muros![w.id]!, d.datos).posiciones.filter((x) => x.papel !== "cercos" && x.papel !== "horquillas").map((x) => [x.diametro, x.n * x.largo] as const);
    });
    const bs = de("muros").filter((b) => b.grupo !== "cercos");
    if (debe.length) iguales(deBarras(bs), metros(debe), 0.005, "barras");
  });

  it("esperas de los muros: la patilla cruza hacia la otra cara, y las de las dos caras no se tocan", () => {
    const es = de("muros").filter((b) => b.grupo === "esperas");
    for (const w of (f.muros ?? []).filter((m) => m.puntos.length === 2)) {
      const [a, c] = [w.puntos[0]!, w.puntos[1]!];
      const L = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const lado = (q: V3) => (-(q[0] - a[0]) * (c[1] - a[1]) + (q[1] - a[1]) * (c[0] - a[0])) / L;
      const suyas = es.filter((b) => b.pieza === w.id);
      for (const b of suyas) expect(Math.sign(lado(b.p[0]!) - lado(b.p[1]!)), w.id).toBe(-Math.sign(lado(b.p[1]!)));
      const alturas = new Set(suyas.map((b) => `${Math.sign(lado(b.p[1]!))} ${b.p[0]![2].toFixed(4)}`));
      if (suyas.length) expect(new Set([...alturas].map((x) => x.split(" ")[1])).size, w.id).toBe(alturas.size);
    }
  });

  it("cimentación: los metros de sus parrillas", () => {
    const sinArmado = { ...armado, vigasCimentacion: undefined };
    const bs = barrasArmado(q, f, sinArmado, p.obra, ["cimentacion"]);
    const debe = [...zapatasPlano(f, armado, p.obra, new Map()).zapatas, ...corridasPlano(f, armado, p.obra).corridas].flatMap((z) => z.despiece.posiciones.map((x) => [x.diametro, x.n * x.largo] as const));
    iguales(deBarras(bs), metros(debe), 0.03, "parrillas");
  });

  it("todas, dentro del hormigón", () => {
    const { piezas } = piezasSolido(f, null, { casetones: false });
    const dentro = dentroDe([...piezas, ...piezasZapatas(f, armado.zapatas!, undefined, undefined, armado.zapatasCorridas)]);
    for (const que of PIEZAS_ARMADAS) {
      const bs = de(que);
      const paso = Math.max(1, Math.floor(bs.length / 1500));
      const fuera: string[] = [];
      let miradas = 0;
      for (let i = 0; i < bs.length; i += paso) {
        const b = bs[i]!;
        miradas++;
        // La patilla de una viga puede no caber en su canto: es lo que dice el despiece, y se avisa
        const enVertical = (u: V3, v: V3) => que === "vigas" && !b.cerrada && b.p.length > 2 && Math.hypot(u[0] - v[0], u[1] - v[1]) < 1e-9;
        for (let k = 0; k + (b.cerrada ? 0 : 1) < b.p.length; k++) {
          const [u, v] = [b.p[k]!, b.p[(k + 1) % b.p.length]!];
          const mal = (enVertical(u, v) ? [0.5] : [0.02, 0.5, 0.98]).map((t): V3 => [u[0] + t * (v[0] - u[0]), u[1] + t * (v[1] - u[1]), u[2] + t * (v[2] - u[2])]).find((x) => !dentro(x));
          if (mal) {
            fuera.push(`${b.pieza} ${b.grupo} Ø${b.d} en ${mal.map((x) => x.toFixed(3)).join("; ")} de ${b.p.map((x) => x.map((y) => y.toFixed(2)).join(",")).join(" → ")}`);
            break;
          }
        }
      }
      const sabidas = SABIDAS[nombre]?.[que];
      if (sabidas) {
        expect(fuera.length / miradas).toBeLessThan(0.02);
        expect.soft(fuera.filter((x) => !sabidas.test(x))).toEqual([]);
      } else expect.soft(fuera.slice(0, 6), `${que}: ${fuera.length} de ${miradas} fuera`).toEqual([]);
    }
  });

  it("para la vista: un segmento por tramo recto, cada uno con su pieza", () => {
    const a = armaduras3D(q, f, armado, p.obra, [1, 2, 3]);
    const bs = barrasArmado(q, f, armado, p.obra);
    expect(a.barras).toBe(bs.length);
    expect(a.diametro).toHaveLength(bs.reduce((t, b) => t + b.p.length - (b.cerrada ? 0 : 1), 0));
    expect([...a.segmentos.subarray(0, 3)]).toEqual([0, 1, 2].map((k) => Math.fround(bs[0]!.p[0]![k]! - [1, 2, 3][k]!)));
    expect(a.segmentos.every(Number.isFinite)).toBe(true);
    expect(new Set(a.piezas.map((x) => x.id))).toEqual(new Set(bs.map((b) => b.pieza)));
  });
});
