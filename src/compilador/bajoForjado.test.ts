/**
 * MD4 (`docs/fem3d/madera.md` §9): el forjado de viguetas de madera encima de su viga y las viguetas
 * articuladas en cada apoyo.
 */
import { describe, expect, it } from "vitest";
import { edificioMadera } from "../../validacion/md/modelos.ts";
import { compilar } from "./compilar.ts";
import { desnivelesVigasFisico, vigasBajoForjado } from "./desniveles.ts";
import type { ModeloFisico } from "./fisico.ts";

const compila = (f: ModeloFisico) => {
  const c = compilar(f);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
  return c;
};
const con = (posicion: "descolgada" | "bajo-forjado"): ModeloFisico => {
  const m = edificioMadera();
  return { ...m, vigas: m.vigas!.map((v) => (v.planta === "P1" ? { ...v, posicion } : v)) };
};
/** Lo rígido en la cabeza de un tramo de pilar, m. */
const cabeza = (f: ModeloFisico, pilar: string) => {
  const c = compila(f);
  // El tramo de abajo: el que llega a P1, a 3 m
  const b = c.mapeo.piezas[pilar]!.map((i) => c.modelo.barras![i]!).find((x) => Math.abs(c.modelo.nudos[x.nudos[1]]!.z - 3) < 1e-9)!;
  return -(b.offsets?.j?.[2] ?? 0);
};

describe("la posición de una viga de madera", () => {
  it("por defecto, bajo las viguetas que apoyan en ella; la paralela a ellas y la que no lleva forjado, no", () => {
    // Las viguetas del forjado van según Y: apoyan en las vigas según X
    expect([...vigasBajoForjado(edificioMadera())].sort()).toEqual(["P1-X0", "P1-X1"]);
    const m = con("descolgada");
    expect(vigasBajoForjado(m).size).toBe(0);
    expect(desnivelesVigasFisico(edificioMadera()).get("P1-X0")).toBeCloseTo(-0.2, 12);
    expect(desnivelesVigasFisico(edificioMadera()).get("P1-Y0") ?? 0).toBe(0);
  });

  it("el pilar es rígido hasta la cara inferior de la viga: su canto más el de las viguetas", () => {
    expect(cabeza(con("descolgada"), "S1")).toBeCloseTo(0.32, 12);
    expect(cabeza(edificioMadera(), "S1")).toBeCloseTo(0.52, 12);
  });

  it("bajo el forjado sólo vale en una viga que no sea de hormigón", () => {
    const m = edificioMadera();
    const h: ModeloFisico = { ...m, materiales: [...m.materiales, { id: "HA", tipo: "hormigon", fck: 25 }], secciones: [...m.secciones, { id: "H30", material: "HA", forma: "rectangular", b: 0.3, h: 0.3 }], vigas: m.vigas!.map((v) => (v.id === "P1-X0" ? { ...v, seccion: "H30", posicion: "bajo-forjado" as const } : v)) };
    expect(compilar(h).valido).toBe(false);
  });
});

describe("las viguetas de madera", () => {
  /** El forjado de P1, con una viga según X en medio: dos vanos de viguetas. */
  const dosVanos = (continuas?: boolean): ModeloFisico => {
    const m = edificioMadera();
    const v = m.vigas!.find((x) => x.id === "P1-X0")!;
    return {
      ...m,
      pilares: [...m.pilares!, ...[0, 4, 8].map((x, i) => ({ ...m.pilares![0]!, id: `M${i}`, x, y: 2.5, hasta: "P1" }))],
      vigas: [...m.vigas!, { ...v, id: "P1-XM", puntos: v.puntos.map((p) => [p[0], 2.5] as [number, number]) }],
      panos: m.panos!.map((p) => ({ ...p, ...(continuas ? { continuas } : {}) })),
    };
  };
  /** Los extremos con el giro de flexión libre de la vigueta de en medio. */
  const libres = (f: ModeloFisico): number => {
    const c = compila(f);
    const id = Object.keys(c.mapeo.piezas).find((k) => k.startsWith("F1:v4"))!;
    return c.mapeo.piezas[id]!.reduce((n, i) => {
      const l = c.modelo.barras![i]!.liberaciones;
      return n + (l?.i?.[4] ? 1 : 0) + (l?.j?.[4] ? 1 : 0);
    }, 0);
  };
  it("articuladas en cada apoyo, vano a vano; con «continuas», sólo en las puntas", () => {
    expect(libres(dosVanos())).toBe(4);
    expect(libres(dosVanos(true))).toBeLessThan(4);
  });
  it("«continuas» sólo se admite en viguetas de madera", () => {
    const m = edificioMadera();
    const h: ModeloFisico = { ...m, materiales: [...m.materiales, { id: "HA", tipo: "hormigon", fck: 25 }], secciones: [...m.secciones, { id: "VH", material: "HA", forma: "rectangular", b: 0.12, h: 0.25 }], panos: m.panos!.map((p) => ({ ...p, seccion: "VH", continuas: true })) };
    expect(compilar(h).valido).toBe(false);
  });
});
