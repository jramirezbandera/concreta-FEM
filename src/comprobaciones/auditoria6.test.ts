/** Auditoría 6 (`docs/fem3d/auditoria-6.md`): el sismo con las escaleras. Cada prueba, un hallazgo corregido. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { conDato } from "../../validacion/es/sismo.ts";
import { desempaquetarResultados, empaquetarResultados } from "../agente/resultados.ts";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import type { Escalera, ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { calcular } from "../motor/calcular.ts";
import { GRAVEDAD, type ElementosAnadidos } from "../motor/modelo.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { comprobarEscaleras, holguraJunta } from "./escaleras.ts";
import { filasSismoEscalera, pandeoTramo, sismoDeEscalera } from "./escalerasSismo.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

function todo(f: ModeloFisico, cambia?: (a: ElementosAnadidos) => ElementosAnadidos) {
  const c = compilar(f);
  if (!c.valido) throw new Error(c.diagnosticos.filter((d) => d.severidad === "error").map((d) => d.mensaje).join("\n"));
  if (cambia) c.modelo = { ...c.modelo, modal: { ...c.modelo.modal, alternativa: cambia(c.modelo.modal!.alternativa!) } };
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return { c, r, q: new Consultas(f, c, r.casos, {}, r.modal) };
}
const propuesta = (q: Consultas) => {
  const p = comprobarEscaleras(q, undefined, undefined, { proponer: true, filas: true });
  if (!p.valido) throw new Error("no comprueba");
  return { ...p.valor.escaleras[0]!, avisos: p.diagnosticos };
};
const sinCargas = (que: "recta" | "murete"): ModeloFisico => ({ ...conDato(que, "medio"), cargas: [] });

/** Un edificio de dos plantas con una escalera en L de 9 + 9 sobre un murete. */
function enL(ab = 0.12, e: Partial<Escalera> = {}): ModeloFisico {
  const pl = ["P2", "P1"];
  return {
    plantas: [{ id: "P2", altura: null }, { id: "P1", altura: 3 }, { id: "P0", altura: 3, diafragma: "ninguno" }],
    materiales: [{ id: "HA", tipo: "hormigon", fck: 25 }, { id: "LP", tipo: "fabrica", pieza: "macizo", fk: 4 }],
    secciones: [{ id: "p", material: "HA", forma: "rectangular", b: 0.3, h: 0.3 }, { id: "v", material: "HA", forma: "rectangular", b: 0.3, h: 0.4 }],
    pilares: ([[0, 0], [8, 0], [0, 7], [8, 7]] as Vec2[]).map(([x, y], i) => ({ id: `C${i + 1}`, x, y, desde: "P0", hasta: "P2", seccion: "p" })),
    vigas: pl.flatMap((p) => ([[[0, 0], [8, 0]], [[0, 7], [8, 7]], [[0, 0], [0, 7]], [[8, 0], [8, 7]]] as Vec2[][]).map((puntos, i) => ({ id: `V${p}${i}`, planta: p, puntos, seccion: "v" }))),
    losas: pl.map((p) => ({ id: `L${p}`, planta: p, material: "HA", espesor: 0.2, contorno: [[0, 0], [8, 0], [8, 7], [0, 7]], huecos: [[[2, 2], [5.24, 2], [5.24, 5.24], [4.24, 5.24], [4.24, 3], [2, 3]]] })),
    casos: [{ id: "PP", pesoPropio: true, accion: { tipo: "G" } }, { id: "CM", accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }],
    acciones: { sismo: { ab, K: 1, terreno: "II", mu: 2, escaleras: true } },
    escaleras: [{ id: "ES1", desde: "P0", hasta: "P2", inicio: [2, 2.5], direccion: 0, giro: "izquierda", forma: "L", tabicas: [9, 9], ancho: 1, huella: 0.28, canto: 0.2, material: "HA", solado: 1, uso: 3, rellano: { en: "fondo", apoyo: "murete", espesor: 0.24, material: "LP" }, ...e }],
  } as unknown as ModeloFisico;
}

describe("auditoría 6", () => {
  it("A6-5: el peso de los rellanos sobre un murete es masa de las plantas que une la escalera", () => {
    const f = sinCargas("murete");
    const { c, r, q } = todo(f);
    // En una de ida y vuelta, dos trozos iguales de murete, uno detrás de cada tramo
    const w = q.escaleras[0]!.murete[0]!;
    const n = q.escaleras[0]!.murete.length;
    // A mano: G entero y 0,5·Q de los tres rellanos; del primero, la mitad va al cimiento
    const porRellano = w.porRellano.map((x) => n * w.largo * (x[0]! + x[1]! + 0.5 * x[2]!));
    const muro = (w.porMetro[0]! - w.porRellano.reduce((s, x) => s + x[0]!, 0)) * n * w.largo;
    const [a, b] = [(w.cotas[0]! - w.zPie) / (w.cotas[2]! - w.zPie), (w.cotas[1]! - w.cotas[0]!) / (w.cotas[2]! - w.zPie)];
    const en = [porRellano[0]! + (muro * (a + b)) / 2, porRellano[1]! + muro * b, porRellano[2]! + (muro * b) / 2];
    const aMano = en[0]! / 2 + en[1]! + en[2]!;
    const masas = c.modelo.modal!.nodales!;
    expect(masas.reduce((s, x) => s + x.m, 0) * GRAVEDAD).toBeCloseTo(aMano, 6);
    for (const x of masas) expect(Math.min(...[3, 6, 9].map((z) => Math.abs(c.modelo.nudos[x.nudo]!.z - z)))).toBeLessThan(0.3);
    const { nodales: _, alternativa: _a, ...modal } = c.modelo.modal!;
    const antes = calcular({ ...c.modelo, modal });
    if (!antes.valido) throw new Error("no calcula");
    expect((r.modal!.masas.diafragmas - antes.modal!.masas.diafragmas) * GRAVEDAD).toBeCloseTo(aMano, 6);
    // Si desliza en su llegada, la sujeta entera el forjado del que sale
    const d = compilar({ ...f, escaleras: f.escaleras!.map((e) => ({ ...e, deslizante: true })) });
    if (!d.valido) throw new Error("no compila");
    expect(d.modelo.modal!.nodales!.reduce((s, x) => s + x.m, 0) * GRAVEDAD).toBeCloseTo(en[1]! + en[2]!, 6);
    // Sin murete, nada
    const recta = compilar(sinCargas("recta"));
    expect(recta.valido && recta.modelo.modal!.nodales).toBeUndefined();
  }, 60000);

  it("A6-4: la que se levantaría de su murete aguanta también sin él, y los resultados guardados lo llevan", () => {
    const f = enL();
    const { c, r, q } = todo(f);
    const x = propuesta(q);
    const s = sismoDeEscalera(q, q.escaleras[0]!)!;
    expect([s.levanta, s.faltaSinMurete]).toEqual([true, false]);
    // Aparte: el edificio con la escalera y sin sus puntales
    const libre = todo(f, ({ soloComprimen: _, ...a }) => ({ ...a, barras: [] }));
    libre.c.mapeo.escalerasSismo!.puntales.length = 0;
    const sin = sismoDeEscalera(libre.q, libre.q.escaleras[0]!)!;
    const u = (k: typeof s) => Math.max(...filasSismoEscalera(k, 0.2, f.materiales[0] as never, x.armado!).filas.map((y) => y.aprovechamiento!));
    expect(u(sin)).toBeLessThan(1.02);
    expect(u(s)).toBeGreaterThan(u(sin) - 0.02);
    // Sólo con él, el momento salía más corto; y si falta el otro cálculo, no se da por comprobada
    const atado = todo(f, ({ soloComprimen: _, ...a }) => a);
    const con = sismoDeEscalera(atado.q, atado.q.escaleras[0]!)!;
    const m = (k: typeof s) => Math.max(...k.cortes.map((y) => y.m));
    expect(m(sin)).toBeGreaterThan(1.1 * m(con));
    expect(con.faltaSinMurete).toBe(true);
    expect(filasSismoEscalera(con, 0.2, f.materiales[0] as never, x.armado!).pendientes.length).toBe(1);
    const tercero = r.modal!.alternativa!.alternativa!;
    expect(tercero.modos[0]!.u.length).toBe(0);
    const { cabecera, bytes } = empaquetarResultados("h", c.modelo, r.casos, r.estadisticas, [], r.modal);
    const v = desempaquetarResultados(JSON.parse(JSON.stringify(cabecera)), bytes, c.modelo);
    if (!("casos" in v)) throw new Error(JSON.stringify(v));
    expect(v.modal!.alternativa!.alternativa!.modos.map((m) => m.anejo)).toEqual(tercero.modos.map((m) => m.anejo));
    expect(v.modal!.alternativa!.modos.map((m) => m.u)).toEqual(r.modal!.alternativa!.modos.map((m) => m.u));
  }, 60000);

  it("A6-6: el aprovechamiento es proporcional a lo que se le pide", () => {
    const { q } = todo(sinCargas("recta"));
    const s = sismoDeEscalera(q, q.escaleras[0]!)!;
    const armado = { inferior: { diametro: 16, separacion: 100 }, superior: { diametro: 16, separacion: 150 }, reparto: { diametro: 8, separacion: 150 } } as never;
    const u = (z: number) => Object.fromEntries(filasSismoEscalera({ ...s, cortes: s.cortes.map((c) => ({ ...c, inferior: z * c.inferior, superior: z * c.superior, V: z * c.V, m: z * c.m, v: z * c.v, n: z * c.n, mz: z * c.mz, n12: z * c.n12 })) }, 0.2, { id: "H", tipo: "hormigon", fck: 25 }, armado).filas.map((f) => [f.id, f.aprovechamiento!]));
    const [a, b] = [u(1), u(1.3)];
    for (const id of ["losa/sismo-inferior", "losa/sismo-superior"]) expect(b[id]! / a[id]!).toBeCloseTo(1.3, 4);
  }, 60000);

  it("A6-8: arriba, en el quiebro de la L, el q·R²/8 de las demás cargas", () => {
    const { q } = todo(enL());
    const e = q.escaleras[0]!;
    const s = sismoDeEscalera(q, e)!;
    const t = e.pisos[0]!.franjas[0]!.viga.trozos[0]!;
    const pide = Math.max(...s.combinaciones.map((k) => t.q.reduce((z, y, i) => z + k.f[i]! * y, 0))) * ((t.x1 - t.x0) ** 2 / 8);
    expect(t.x1 - t.x0).toBeCloseTo(2.24, 9);
    expect(Math.max(...s.cortes.map((c) => c.superior))).toBeCloseTo(pide, 6);
  }, 60000);

  it("A6-10: el segundo orden de un tramo apretado, a mano", () => {
    // 5,16 m y 20 cm con 260 kN/m: n = 260/(16,67·200) = 0,078; λ = 5,16·√12/0,20 = 89,4; límite 10,78/√0,078 = 38,6
    const p = pandeoTramo(260, 5.16, 200, 25, 25 / 1.5)!;
    expect(p.esbeltez).toBeCloseTo(89.37, 1);
    expect(p.limite).toBeCloseTo(38.6, 1);
    expect(p.veces).toBeCloseTo(1 / (1 - 260 / ((Math.PI ** 2 * p.EI) / 5.16 ** 2)), 9);
    expect(p.veces).toBeGreaterThan(1.1);
    expect(pandeoTramo(10, 2.7, 180, 25, 25 / 1.5)).toBeNull();
    expect(pandeoTramo(0, 5, 180, 25, 25 / 1.5)).toBeNull();
    expect(pandeoTramo(1e5, 5.16, 200, 25, 25 / 1.5)!.veces).toBe(Infinity);
  });

  it("A6-1, A6-7 y A6-9: el arranque, la entrega y la junta, con sus cifras", () => {
    const f = sinCargas("recta");
    const { q } = todo(f);
    const s = sismoDeEscalera(q, q.escaleras[0]!)!;
    const x = propuesta(q);
    const texto = (codigo: string) => x.avisos.find((d) => d.codigo === codigo)?.mensaje ?? "";
    // En el arranque, el tiro de la losa: su proyección en vertical es la de la pendiente, 3 m en 4,2
    const a = s.agarre.arranque!;
    expect(a.z / a.x).toBeCloseTo(3 / 4.2, 1);
    expect(a.z).toBeGreaterThan(100);
    expect(texto("comprobacion/escalera-cimiento")).toContain(`${Math.round(a.z)} kN`);
    expect(texto("comprobacion/escalera-entrega")).toContain(`${Math.round(s.agarre.entrega)} kN por metro`);
    expect(texto("comprobacion/escalera-junta")).toBe("");
    const d = todo({ ...f, escaleras: f.escaleras!.map((e) => ({ ...e, deslizante: true })) }).q;
    const h = holguraJunta(d, d.escaleras[0]!)!;
    expect(h).toBeGreaterThan(0.005);
    expect(h).toBeLessThan(0.01);
    const y = propuesta(d).avisos.find((z) => z.codigo === "comprobacion/escalera-junta")!;
    expect(y.mensaje).toContain("al menos 1,0 cm hacia cada lado");
  }, 60000);
});
