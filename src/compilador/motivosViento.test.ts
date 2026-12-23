/** VC4 (`docs/fem3d/viento-cubiertas.md` §10): lo que se explica del viento es lo que se ha calculado. */
import { describe, expect, it } from "vitest";
import { abierto, casaConPorche, conCaras, cuatroAguas, dosAguas, porche, sobreForjado, unAgua } from "../pruebas/cubiertasViento.ts";
import { recibidasPieza } from "../editor/cargasPieza.ts";
import type { ModeloFisico } from "./fisico.ts";
import { gruposDecisiones, type Decision } from "./motivosViento.ts";
import { calcularViento, explicarCasoViento, resolverViento } from "./viento.ts";

const V = (m: ModeloFisico) => {
  const c = calcularViento(m)!;
  expect(c.errores).toEqual([]);
  return c.viento!;
};
const ques = (ds: readonly Decision[]) => ds.map((d) => d.que);
const conHuecos = (m: ModeloFisico, m2 = 9): ModeloFisico => ({ ...m, fachadas: m.fachadas!.map((f, i) => (i === 0 ? { ...f, huecos: m2 } : f)) });
/** La misma cubierta con la mitad de altura: un porche a dos aguas pasa de 30° con la de par y nudillo. */
const tendida = (m: ModeloFisico): ModeloFisico => ({ ...m, barras: m.barras!.map((b) => ({ ...b, inicio: { ...b.inicio, ...(b.inicio.dz ? { dz: b.inicio.dz / 2 } : {}) }, fin: { ...b.fin, ...(b.fin.dz ? { dz: b.fin.dz / 2 } : {}) } })) });
const MODELOS: [string, ModeloFisico][] = [
  ["a dos aguas", dosAguas()],
  ["a un agua", conCaras(unAgua())],
  ["plana", conCaras(unAgua(2))],
  ["a cuatro aguas", cuatroAguas()],
  ["porche", porche()],
  ["porche a dos aguas", tendida(abierto(dosAguas()))],
  ["casa con porche", casaConPorche()],
  ["con huecos", conHuecos(dosAguas())],
  ["sobre un forjado", sobreForjado()],
];

describe("por qué el viento es el que es", () => {
  it.each(MODELOS)("%s: la tabla que se nombra es la que se usa, y lo de dentro, lo de los casos", (_n, m) => {
    const c = V(m).caras!;
    for (const x of c.caras) {
      const usadas = new Set(x.casos.map((k) => /^D\.\d+/.exec(k.tabla)![0]));
      const nombradas = new Set(x.decisiones.flatMap((d) => /^(?:tabla|nota de la tabla) (D\.\d+)/.exec(d.norma ?? "")?.[1] ?? []));
      expect([...nombradas], x.id).toEqual([...usadas]);
      const conCpi = x.casos.some((k) => k.cpi);
      expect(ques(x.decisiones).includes("Con el viento dentro y sin él"), x.id).toBe(conCpi);
      expect(ques(x.decisiones).includes("Edificio cerrado"), x.id).toBe(!conCpi && !x.abierta);
      expect(new Set(ques(x.decisiones)).size).toBe(x.decisiones.length);
    }
  });

  it.each(MODELOS)("%s: cada caso dice lo que lleva, y dos de un sentido no dicen lo mismo", (_n, m) => {
    const v = V(m);
    const dicho = new Set<string>();
    for (const id of v.casos) {
      const ds = explicarCasoViento(v, id);
      expect(ds[0]!.que).toBe(`Empuja hacia ${id.slice(1, 3).replace("-", "−")}`);
      const i = v.caras!.variantes.findIndex((x) => x.casos.includes(id));
      expect(ques(ds).includes("Huecos abiertos")).toBe(v.caras!.caras.some((x) => x.casos[i]!.cpi));
      const clave = ques(ds).join("|");
      expect(dicho.has(clave), `${id}: ${clave}`).toBe(false);
      dicho.add(clave);
    }
    expect(explicarCasoViento(v, "G")).toEqual([]);
  });

  it("marca lo que ha supuesto, y deja de marcarlo al escribirlo", () => {
    const supuestos = (m: ModeloFisico) => V(m).caras!.caras.filter((x) => x.tipo === "faldon").flatMap((x) => ques(x.decisiones.filter((d) => d.revisar)));
    expect(supuestos(porche())).toEqual(["Debajo, lo más desfavorable", "Además, la resultante a un cuarto del borde", "Sin el viento en sus pilares y vigas"]);
    expect(supuestos(porche(10, 0, 0.5))).toEqual(["Además, la resultante a un cuarto del borde", "Sin el viento en sus pilares y vigas"]);
    expect(supuestos(dosAguas())).toContain("Edificio cerrado");
    expect(supuestos(conHuecos(dosAguas()))).not.toContain("Edificio cerrado");
  });

  it("lo escrito a mano: en un sentido se añade; en los cuatro, sólo queda eso", () => {
    const con = (cpe: NonNullable<ModeloFisico["faldones"]>[number]["cpe"]) => {
      const m = dosAguas();
      return V({ ...m, faldones: m.faldones!.map((f, i) => (i === 0 ? { ...f, cpe } : f)) } as ModeloFisico).caras!.caras;
    };
    const uno = con({ "+X": -0.5 });
    expect(ques(uno[0]!.decisiones)).toContain("Coeficiente a mano con +X");
    expect(ques(uno[1]!.decisiones)).not.toContain("Coeficiente a mano con +X");
    const todos = ques(con({ "+X": -0.5, "-X": -0.5, "+Y": -0.5, "-Y": -0.5 })[0]!.decisiones);
    expect(todos).toContain("Coeficiente a mano con +X, −X, +Y y −Y");
    expect(todos).not.toContain("Edificio cerrado");
    // En el grupo, con el nombre de su faldón
    expect(ques(gruposDecisiones(uno)[0]!.decisiones)).toContain(`${uno[0]!.id}: coeficiente a mano con +X`);
  });

  it("por grupos: una cubierta una vez y las fachadas a las que les pasa lo mismo, juntas", () => {
    const c = V(casaConPorche()).caras!;
    const gs = gruposDecisiones(c.caras);
    expect(gs.map((g) => g.titulo)).toEqual(["Cubierta a dos aguas", "Porche a un agua", "Fachadas"]);
    expect(gs.flatMap((g) => g.ids).sort()).toEqual(c.caras.map((x) => x.id).sort());
  });

  it("un edificio de forjados: el coeficiente de la tabla 3.5 y el lado", () => {
    const { faldones: _f, fachadas: _a, barras: _b, ...m } = sobreForjado();
    const v = V({ ...m, plantas: m.plantas.map((p, i) => (i < m.plantas.length - 1 ? { ...p, diafragma: "rigido" } : p)), cargas: [] } as ModeloFisico);
    expect(v.caras).toBeUndefined();
    const [a, b] = ["W+X+e", "W+X-e"].map((c) => ques(explicarCasoViento(v, c)));
    expect(a!.slice(0, 2)).toEqual(b!.slice(0, 2));
    expect(a![2]).toMatch(/^Desplazada \+/);
    expect(b![2]).toMatch(/^Desplazada −/);
  });
});

describe("lo que recibe cada pieza", () => {
  it.each(MODELOS)("%s: entre todas, lo que el programa pone en las piezas", (_n, m) => {
    const v = V(m);
    const piezas = [...(m.vigas ?? []), ...(m.pilares ?? []), ...(m.barras ?? [])].map((x) => x.id);
    const cargas = resolverViento(m).modelo.cargas!;
    for (const caso of v.casos.slice(0, 4)) {
      const T = [0, 0, 0];
      for (const c of cargas) if (c.caso === caso && (c.tipo === "viga" || c.tipo === "pilar" || c.tipo === "barra")) for (let i = 0; i < 3; i++) T[i]! += ((c.q[i]! + (c.qb ?? c.q)[i]!) / 2) * (c.hasta! - c.desde!);
      const R = piezas.flatMap((p) => recibidasPieza(m, p, caso)).reduce((s, x) => [s[0]! + x.F[0], s[1]! + x.F[1], s[2]! + x.F[2]], [0, 0, 0]);
      for (let i = 0; i < 3; i++) expect(R[i]!).toBeCloseTo(T[i]!, 9);
    }
  });

  it("y de una carga por m² del usuario, con su nombre", () => {
    const m = dosAguas();
    const fa = m.faldones![0]!;
    const con: ModeloFisico = { ...m, cargas: [...(m.cargas ?? []), { tipo: "superficie", id: "TEJA", caso: "G", planta: fa.planta, faldon: fa.id, q: [0, 0, -1] }] };
    const rs = m.barras!.flatMap((b) => recibidasPieza(con, b.id, "G")).concat(m.vigas!.flatMap((b) => recibidasPieza(con, b.id, "G")));
    expect(new Set(rs.map((r) => r.carga))).toEqual(new Set(["TEJA"]));
    expect(new Set(rs.map((r) => r.cara))).toEqual(new Set([fa.id]));
    const cara = V(m).caras!.caras.find((x) => x.id === fa.id)!;
    expect(rs.reduce((s, r) => s + r.F[2], 0)).toBeCloseTo(-cara.area, 6);
    // Un modelo sin faldones ni fachadas no recibe nada
    const { faldones: _f, fachadas: _a, ...sin } = m;
    expect(recibidasPieza(sin as ModeloFisico, m.barras![0]!.id, "G")).toEqual([]);
  });
});
