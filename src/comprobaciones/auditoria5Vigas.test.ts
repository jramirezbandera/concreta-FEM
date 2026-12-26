/**
 * Auditoría 5, R1 (`docs/fem3d/auditoria-5.md` §8): las vigas con todas sus combinaciones (F07, F08, F28)
 * y la torsión de equilibrio (F20).
 */
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { seccionCatalogo } from "../../validacion/ae/modelos.ts";
import { esfuerzosPesimos } from "../agente/consultas.ts";
import { conjuntoCombinaciones } from "../agente/combinaciones.ts";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { armadoViga, type ArmadoVanoViga } from "./armado.ts";
import { proponerVano } from "./armar/vigas.ts";
import { comprobarVano, type ComprobacionVano } from "./comprobar/vigas.ts";
import { comprobarVanoAcero } from "./comprobar/vigasAcero.ts";
import { HOLGURA_CUBRE, RecogerInteraccion } from "./demandas/interaccion.ts";
import { demandasViga, FRACCIONES_ZONAS, type DemandasVano, type DemandasViga, type DemandasZona, type ExtremoViga } from "./demandas/vigas.ts";
import { comprobarVigas } from "./vigas.ts";

type V3 = [number, number, number];

beforeAll(async () => {
  await iniciarNucleo(readFileSync("src/nucleo/pkg/nucleo_bg.wasm"));
});

const HA = { id: "sec", material: "H", forma: "rectangular", b: 0.3, h: 0.5 } as const;
const ARMADO: ArmadoVanoViga = {
  inferior: { n: 3, diametro: 16 },
  superior: { n: 3, diametro: 16 },
  piel: { n: 1, diametro: 12 },
  cercos: { diametro: 8, separacion: 125, ramas: 2 },
};

/** Un voladizo de 3 m según X, empotrado en el origen, con cargas en la punta. */
function voladizo(casos: ModeloFisico["casos"], cargas: { caso: string; F: V3; M?: V3 }[], acero = false): ModeloFisico {
  const seccion = acero ? seccionCatalogo("IPE240") : HA;
  return {
    plantas: [{ id: "F", altura: null, diafragma: "ninguno" }],
    materiales: [acero ? { id: "S275", tipo: "acero" } : { id: "H", tipo: "hormigon", fck: 25 }],
    secciones: [seccion],
    vigas: [{ id: "V", planta: "F", puntos: [[0, 0], [3, 0]], seccion: seccion.id }],
    apoyos: [{ id: "E", planta: "F", x: 0, y: 0, coartados: [true, true, true, true, true, true] }],
    casos,
    cargas: cargas.map((c, i) => ({ tipo: "puntual", id: `c${i}`, planta: "F", x: 3, y: 0, ...c })),
  } as ModeloFisico;
}
const G = { id: "G", accion: { tipo: "G" } } as const;
const viento = (direccion: "X" | "Y") => ({ id: "W", accion: { tipo: "W", psi: "viento", direccion, signo: 1 } }) as const;

function consultas(f: ModeloFisico, J = 1): Consultas {
  const c = compilar(f);
  if (!c.valido) throw new Error(JSON.stringify(c.diagnosticos));
  const modelo = J === 1 ? c.modelo : { ...c.modelo, barras: c.modelo.barras!.map((b) => ({ ...b, modificadores: { ...b.modificadores, J: (b.modificadores?.J ?? 1) * J } })) };
  const m = calcular(modelo);
  if (!m.valido) throw new Error(JSON.stringify(m.diagnosticos));
  return new Consultas(f, { ...c, modelo }, m.casos, {}, m.modal);
}
function vanoDe(q: Consultas, id = "V", i = 0): [DemandasViga, DemandasVano] {
  const d = demandasViga(q, id);
  if (!d.valido) throw new Error(JSON.stringify(d.diagnosticos));
  return [d.valor, d.valor.vanos[i]!];
}
function comprobado(f: ModeloFisico, acero = false): ComprobacionVano {
  const r = comprobarVigas(consultas(f), acero ? undefined : { V: [ARMADO] }, undefined, { filas: true });
  if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos));
  return r.valor.vigas[0]!.vanos[0] as unknown as ComprobacionVano;
}
const fallan = (c: Pick<ComprobacionVano, "filas">) => c.filas!.filter((x) => x.estado === "fail").map((x) => x.id);

describe("F07 y F08: el axil y la flexión lateral de las demás combinaciones", () => {
  it("una tracción de viento que no manda en My ni en Vz se comprueba", () => {
    for (const dz of [0, -0.01]) {
      const casos = [G, viento("X")];
      const cargas: { caso: string; F: V3 }[] = [{ caso: "G", F: [0, 0, -2] }, { caso: "W", F: [900, 0, dz] }];
      const a = comprobado(voladizo(casos, cargas, true), true);
      expect(a.cumple).toBe(false);
      // N/Nt,Rd de 1350 kN en un IPE 240 de S275: 39,1 cm² · 275/1,05
      expect(a.filas!.find((x) => x.id === "axil/traccion")!.aprovechamiento).toBeCloseTo(1350 / ((3910 * 275) / 1.05 / 1000), 1);
      const h = comprobado(voladizo(casos, cargas));
      expect(h.cumple).toBe(false);
      // 6Ø16 · fyd = 1206 mm² · 434,8 MPa = 524,5 kN
      expect(h.filas!.find((x) => x.id === "inicio/traccion")!.aprovechamiento).toBeCloseTo(1350 / 524.5, 2);
    }
  });

  it("una fuerza lateral que no manda en My ni en Vz se comprueba, en acero y en hormigón (CO2-o)", () => {
    const casos = [G, viento("Y")];
    const cargas: { caso: string; F: V3 }[] = [{ caso: "G", F: [0, 0, -2] }, { caso: "W", F: [0, 8, 0] }];
    const a = comprobado(voladizo(casos, cargas, true), true);
    expect(fallan(a)).toContain("axil/MzRd");
    const h = comprobado(voladizo(casos, cargas));
    expect(h.pendientes.some((x) => /lateral/.test(x.motivo))).toBe(false);
    expect(h.filas!.some((x) => /-esviada$/.test(x.id) && x.aprovechamiento > 0.1)).toBe(true);
    // Con cinco veces más, no cumple, y lo dice esa fila
    const h5 = comprobado(voladizo(casos, [cargas[0]!, { caso: "W", F: [0, 40, 0] }]));
    expect(h5.cumple).toBe(false);
    expect(fallan(h5).some((x) => /-esviada$/.test(x))).toBe(true);
  });

  it("con My = 0 la tracción se comprueba igual, y el resultado es continuo con una flexión mínima", () => {
    const u = [0, 1e-4, 1e-2].map((dz) => {
      const c = comprobado(voladizo([G], [{ caso: "G", F: [300, 0, -dz] }]));
      return Math.max(...["traccion", "inf-flexotraccion", "sup-flexotraccion"].map((x) => c.filas!.find((y) => y.id === `inicio/${x}`)?.aprovechamiento ?? 0));
    });
    expect(u[0]).toBeCloseTo(405 / 524.5, 2);
    expect(u[1]! - u[0]!).toBeLessThan(1e-3);
    expect(u[2]! - u[0]!).toBeLessThan(5e-3);
    expect(comprobado(voladizo([G], [{ caso: "G", F: [1000, 0, 0] }])).cumple).toBe(false);
    expect(comprobado(voladizo([G], [{ caso: "G", F: [1000, 0, 0] }], true), true).cumple).toBe(false);
  });
});

describe("F28: la torsión con su flexión, en todas las combinaciones", () => {
  it("quitar una carga que alterna no hace fallar un armado que cumplía con ella", () => {
    for (const g of [45, -45]) {
      const q = (id: string) => ({ id, accion: { tipo: "Q", psi: "uso-A", familia: "alternativas" } }) as const;
      const cargas: { caso: string; F: V3; M: V3 }[] = [
        { caso: "G", F: [0, 0, -2], M: [0, 0, 0] },
        { caso: "A", F: [0, 0, -3], M: [14, 0, 0] },
        { caso: "B", F: [0, 0, 0], M: [12, g, 0] },
      ];
      const [d, v] = vanoDe(consultas(voladizo([G, q("A"), q("B")], cargas)));
      const [db, vb] = vanoDe(consultas(voladizo([G, q("B")], cargas.filter((x) => x.caso !== "A"))));
      const a = armadoViga(ARMADO);
      const con = comprobarVano(d, v, a);
      const sin = comprobarVano(db, vb, a);
      expect(con.cumple).toBe(false);
      expect(con.aprovechamiento).toBeGreaterThanOrEqual(sin.aprovechamiento - 1e-3);
      const p = proponerVano(d, v);
      expect(p.comprobacion?.cumple).toBe(true);
      expect(comprobarVano(db, vb, armadoViga(p.armado!)).cumple).toBe(true);
    }
  });
});

describe("F20: la torsión de equilibrio", () => {
  it("el par de un voladizo se arma, y no baja con la rigidez a torsión", () => {
    for (const [par, cumple] of [[30, false], [100, false]] as const) {
      const f = voladizo([G], [{ caso: "G", F: [0, 0, -2], M: [par, 0, 0] }]);
      const [d, v] = vanoDe(consultas(f));
      expect(v.torsionAplicada).toBe("par");
      expect(comprobarVano(d, v, armadoViga(ARMADO)).cumple).toBe(cumple);
      const [, blando] = vanoDe(consultas(f, 0.1));
      expect(blando.zonas[0]!.torsion.valor).toBeCloseTo(v.zonas[0]!.torsion.valor, 6);
    }
    // Sin par no hay torsión que armar
    const [d, v] = vanoDe(consultas(voladizo([G], [{ caso: "G", F: [0, 0, -2] }])));
    expect(v.torsionAplicada).toBeUndefined();
    expect(comprobarVano(d, v, armadoViga(ARMADO)).cumple).toBe(true);
  });

  /** Una viga biempotrada según X y otra que le acomete en el centro, libre o empotrada en su otro extremo. */
  const conAtravesada = (empotrada: boolean): ModeloFisico =>
    ({
      plantas: [{ id: "F", altura: null, diafragma: "ninguno" }],
      materiales: [{ id: "H", tipo: "hormigon", fck: 25 }],
      secciones: [HA],
      vigas: [
        { id: "V", planta: "F", puntos: [[0, 0], [6, 0]], seccion: "sec" },
        { id: "C", planta: "F", puntos: [[3, 0], [3, 2]], seccion: "sec" },
      ],
      apoyos: [[0, 0], [6, 0], ...(empotrada ? [[3, 2]] : [])].map(([x, y], i) => ({ id: `E${i}`, planta: "F", x, y, coartados: [true, true, true, true, true, true] })),
      casos: [G],
      cargas: [{ tipo: "viga", id: "q", caso: "G", viga: "C", ejes: "global", q: [0, 0, -10] }],
    }) as unknown as ModeloFisico;

  it("un voladizo atravesado tuerce la viga por equilibrio; apoyado en su otro extremo, no", () => {
    const [, v] = vanoDe(consultas(conAtravesada(false)));
    expect(v.torsionAplicada).toBe("cuelga");
    // A cada lado, la mitad del momento del voladizo: 1,35·(10·2²/2)/2, menos lo que coge la sección de la viga
    expect(v.zonas[0]!.torsion.valor).toBeCloseTo((1.35 * 10 * 2 * 1) / 2, 0);
    const [, blando] = vanoDe(consultas(conAtravesada(false), 0.1));
    expect(blando.zonas[0]!.torsion.valor / v.zonas[0]!.torsion.valor).toBeCloseTo(1, 3);
    const [, w] = vanoDe(consultas(conAtravesada(true)));
    expect(w.torsionAplicada).toBeUndefined();
    const [, wb] = vanoDe(consultas(conAtravesada(true), 0.1));
    expect(wb.zonas[0]!.torsion.valor / w.zonas[0]!.torsion.valor).toBeLessThan(0.3);
  });

  it("por encima del torsor de fisuración se arma aunque no se sepa de qué es", () => {
    const [d, v] = vanoDe(consultas(voladizo([G], [{ caso: "G", F: [0, 0, -2], M: [30, 0, 0] }])));
    const { torsionAplicada: _, ...sinMotivo } = v;
    expect(comprobarVano(d, sinMotivo, armadoViga(ARMADO)).filas.some((x) => x.id === "inicio/torsion-longitudinal")).toBe(true);
  });
});

/** Números pseudoaleatorios fijos. */
function azar(semilla: number): () => number {
  let s = semilla;
  return () => ((s = (s * 48271) % 2147483647) / 2147483647);
}

describe("la propiedad: el conjunto nunca da menos que una combinación suelta", () => {
  it("todo punto está cubierto por uno de los que se guardan", () => {
    const r = azar(7);
    for (const sismo of [false, true])
      for (const acero of [false, true]) {
        const rec = new RecogerInteraccion(acero, false);
        const sinEscalera = new RecogerInteraccion(acero, false, false);
        const vistos: number[][] = [];
        for (let i = 0; i < 1500; i++) {
          const S = Array.from({ length: 6 }, () => 100 * (r() - 0.5));
          const A = sismo ? Array.from({ length: 6 }, () => 40 * r()) : null;
          rec.punto(i, "c", S, A);
          sinEscalera.punto(i, "c", S, A);
          // Con el sismo, cualquier juego de signos
          vistos.push(A ? S.map((x, c) => x + (r() < 0.5 ? -1 : 1) * A[c]!) : S);
        }
        const z = rec.valor();
        const reducida = sinEscalera.valor();
        const cubre = (p: ExtremoViga[], k: (e: number[]) => number[], e: number[]) => {
          const q = k(e);
          return p.some((x) => k(x.esfuerzos).every((y, i) => y >= q[i]! - 2 * HOLGURA_CUBRE * (1 + Math.abs(q[i]!))));
        };
        for (const e of vistos) {
          if (acero) {
            const k = (x: number[]) => [0, 1, 2, 4, 5].map((c) => Math.abs(x[c]!));
            expect(cubre(z.acero.filter((x) => x.esfuerzos[0]! > 0 === e[0]! > 0), k, e)).toBe(true);
            continue;
          }
          const signo = e[4]! >= 0 ? 1 : -1;
          const k = (x: number[]) => [x[0]! > 1 ? x[0]! : 0, Math.abs(x[2]!), Math.abs(x[3]!), signo * x[4]!];
          for (const y of [z, reducida]) expect(cubre(signo > 0 ? y.inferior : y.superior, k, e)).toBe(true);
          for (const y of [z, reducida]) {
            expect(y.mz!.valor).toBeGreaterThanOrEqual(Math.abs(e[5]!));
            expect(y.vy!.valor).toBeGreaterThanOrEqual(Math.abs(e[1]!));
            expect(y.compresion!.valor).toBeGreaterThanOrEqual(-e[0]!);
          }
        }
      }
  });

  /** Cada punto de cada combinación, solo, frente al conjunto, fila a fila. */
  function sueltas(q: Consultas, ids: string[], cada: number, acero: boolean): number {
    const r = azar(11);
    const elu = conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: ["ELU-PT", "ELU-ACC", "ELU-SIS"] });
    if (!elu.valido) throw new Error(JSON.stringify(elu.diagnosticos));
    let mirados = 0;
    for (const id of ids) {
      const d = demandasViga(q, id);
      if (!d.valido) throw new Error(JSON.stringify(d.diagnosticos));
      for (const v of d.valor.vanos) {
        const a = armadoViga(ARMADO);
        const comprobar = (x: DemandasVano) => (acero ? comprobarVanoAcero(d.valor, x, null) : comprobarVano(d.valor, x, a));
        const todo = new Map(comprobar(v).filas.map((x) => [x.id, x.aprovechamiento]));
        const motivos = comprobar(v).pendientes.map((x) => x.motivo);
        elu.valor.factores.forEach((f, kc) => {
          let n = Math.floor(r() * cada);
          q.vanoZonas(id, v.indice, f, FRACCIONES_ZONAS, undefined, (k, s, e, partes) => {
            if (n++ % cada) return;
            const p = partes();
            const signos = Object.fromEntries([0, 1, 2, 3, 4, 5].map((c) => [c, r() < 0.5 ? 1 : -1])) as Record<number, 1 | -1>;
            const x = esfuerzosPesimos(p, signos);
            const de = (valor: number): ExtremoViga => ({ valor, s, comb: elu.valor.nombres[kc]!, esfuerzos: x });
            const { interaccion: _, ...z } = v.zonas[k]!;
            const zona: DemandasZona = { ...z, positivo: de(Math.max(0, x[4]!)), negativo: de(Math.min(0, x[4]!)), cortante: de(Math.abs(x[2]!)), torsion: de(Math.abs(x[3]!)) };
            const solo = comprobar({ ...v, zonas: [zona] });
            for (const y of solo.filas) if (!y.informativa && !(y.aprovechamiento <= (todo.get(y.id) ?? 0) * 1.001 + 1e-3)) expect.fail(`${id}/${v.indice} ${y.id} en ${elu.valor.nombres[kc]}: ${y.aprovechamiento} > ${todo.get(y.id)}`);
            for (const y of solo.pendientes) if (/lateral|compresión|cortante pasa/.test(y.motivo)) expect(motivos).toContain(y.motivo);
            mirados++;
            void e;
          });
        });
      }
    }
    return mirados;
  }
  const ejemplo = (nombre: string): [Consultas, string[]] => {
    const p = JSON.parse(readFileSync(`validacion/ejemplos/app/${nombre}.json`, "utf8"));
    const c = compilar(p.modelo, p.opciones ?? {});
    if (!c.valido) throw new Error(JSON.stringify(c.diagnosticos));
    const m = calcular(c.modelo);
    if (!m.valido) throw new Error(JSON.stringify(m.diagnosticos));
    return [new Consultas(p.modelo, c, m.casos, p.opciones ?? {}, m.modal), p.modelo.vigas.map((v: { id: string }) => v.id)];
  };

  it("en las vigas de hormigón con tracción y sismo de las viviendas", () => {
    const [q, ids] = ejemplo("viviendas");
    expect(sueltas(q, ids.filter((x) => /^VC-(X1|Y1|Y2)$/.test(x)), 37, false)).toBeGreaterThan(300);
  }, 300_000);

  it("con torsión por encima de la de fisuración, en el pórtico", () => {
    const [q, ids] = ejemplo("ejemplo");
    expect(sueltas(q, ids.slice(0, 3), 11, false)).toBeGreaterThan(300);
  }, 300_000);

  it("en las de acero del 1-022", () => {
    const [q, ids] = ejemplo("1022");
    expect(sueltas(q, ids.slice(0, 8), 7, true)).toBeGreaterThan(300);
  }, 300_000);
});
