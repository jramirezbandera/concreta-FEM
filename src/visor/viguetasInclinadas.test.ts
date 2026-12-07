/**
 * Fase LI5 (LI-h): los paños de viguetas inclinados fuera del compilador. El dibujo (sólido, alámbrico,
 * alzado y cargas) va donde se calcula, y el editor (la columna «plano» de un unidireccional, Mover y
 * Girar, las referencias) y el resumen los llevan.
 */
import { describe, expect, it } from "vitest";
import { resumen } from "../agente/consultas.ts";
import { vistaAlzado } from "../agente/render/alzado.ts";
import { cotaRegion, geometriaCargas } from "../agente/render/cargas.ts";
import { compilar } from "../compilador/compilar.ts";
import { cotasPlantas } from "../compilador/cotas.ts";
import type { PanoUnidireccional, Vec2 } from "../compilador/fisico.ts";
import { cotaPlano, inclinacionFisico } from "../compilador/inclinacion.ts";
import { referenciasDe } from "../editor/referencias.ts";
import { contexto, DEF_TABLAS } from "../editor/tablas.ts";
import { transformar } from "../editor/transformar.ts";
import { cubiertaViguetas, L } from "../pruebas/cubiertas.ts";
import { alambrico } from "./alambrico.ts";
import { piezasSolido } from "./solido.ts";

const p = 0.3;
const f = cubiertaViguetas({ p });
const cota = cotasPlantas(f.plantas)[0]!;
const zPlano = (x: number) => cota + p * (L - Math.abs(x - L));

describe("los paños de viguetas inclinados en el dibujo y el editor (LI5)", () => {
  const inc = inclinacionFisico(f);

  it("los planos del modelo físico son los del compilador", () => {
    expect(inc.hay).toBe(true);
    expect(inc.plano("A")!.pendiente).toBeCloseTo(p, 12);
    expect(inc.esRampa("A")).toBe(false);
    const c = compilar(f);
    if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
    for (const n of c.modelo.nudos) if (n.z > cota - 1e-9) expect(n.z - cota).toBeCloseTo(inc.subida(0, n.x, n.y), 8);
    expect(inc.cotaLosa("B", 9, 3)).toBeCloseTo(zPlano(9), 12);
    // sin plano, nada
    expect(inclinacionFisico(cubiertaViguetas({})).hay).toBe(false);
  });

  it("el sólido: las viguetas, con su cara de arriba en el plano", () => {
    const c = compilar(f);
    if (!c.valido) throw new Error("no compila");
    const A = piezasSolido(f, c).piezas.find((x) => x.id === "A")!;
    const pl = inc.plano("A")!;
    let arriba = -Infinity;
    for (const cara of A.caras) for (const q of cara.p) arriba = Math.max(arriba, q[2] - cotaPlano(pl, q[0], q[1]));
    expect(arriba).toBeCloseTo(0, 8);
    const zs = A.caras.flatMap((cara) => cara.p.map((q) => q[2]));
    expect(Math.max(...zs)).toBeCloseTo(cota + p * L, 6);
  });

  it("el alámbrico y el alzado: el paño, en su plano", () => {
    const a = alambrico(f);
    const k = a.objetos.findIndex((o) => o.id === "A");
    const r: number[] = [];
    for (let i = 0; i < a.objeto.length; i++) if (a.objeto[i] === k) for (const j of [2, 5]) r.push(a.segmentos[6 * i + j]! + a.origen[2]);
    expect(Math.min(...r)).toBeCloseTo(cota, 4);
    expect(Math.max(...r)).toBeCloseTo(cota + p * L, 4);
    const esc = vistaAlzado(f, { desde: [-1, 3], hasta: [14, 3] }, { huella: "x" });
    const pol = esc.primitivas.filter((x) => x.tipo === "poligono" && "objeto" in x && x.objeto === "A").flatMap((x) => (x as { anillos: Vec2[][] }).anillos.flat());
    expect(Math.max(...pol.map((q) => q[1]))).toBeCloseTo(cota + p * L, 9);
    expect(esc.primitivas.some((x) => x.tipo === "texto" && (x as { texto: string }).texto === "A 30 %")).toBe(true);
  });

  it("las cargas de superficie dibujadas, sobre el plano", () => {
    const g = new Map(geometriaCargas(f, "CM").cargas.map((c) => [c.carga.id, c]));
    const r = [...g.values()].find((c) => (c.carga as { pano?: string }).pano === "A")!.regiones[0]!;
    expect(cotaRegion(r, L, 3)).toBeCloseTo(cota + p * L, 12);
    expect(cotaRegion(r, 0, 3)).toBeCloseTo(cota, 12);
  });

  it("la columna «plano» de un unidireccional, Mover y las referencias", () => {
    const tabla = DEF_TABLAS.forjados;
    const ctx = contexto(f);
    const fila = tabla.fila(f.panos![0] as never, ctx);
    expect(fila.tipo).toBe("unidireccional");
    expect(fila.plano).toMatch(/^0 0; 6 0 1,(8|79999)/);
    expect(tabla.aplica!("plano", fila)).toBe(true);
    const leido = tabla.objeto(fila, ctx);
    expect(leido.ok && (leido.objeto as unknown as PanoUnidireccional).plano).toEqual(f.panos![0]!.plano);
    const vacio = tabla.objeto({ ...fila, plano: "" }, ctx);
    expect(vacio.ok && "plano" in vacio.objeto).toBe(false);
    // la «medida» de las cargas se enseña con un paño inclinado
    expect(DEF_TABLAS.cargas.sobra!("medida", ctx)).toBe(false);
    expect(DEF_TABLAS.cargas.sobra!("medida", contexto(cubiertaViguetas({})))).toBe(true);
    // Mover lleva el plano
    const m = transformar(f, [...f.pilares!.map((x) => x.id), ...f.vigas!.map((x) => x.id), ...f.panos!.map((x) => x.id), ...f.cargas!.map((x) => x.id)], { tipo: "mover", de: [0, 0], a: [10, -4] } as never, {});
    if (!m.ok) throw new Error(m.mensaje);
    const ops = m.operacion.op === "lote" ? m.operacion.operaciones : [m.operacion];
    const A = ops.flatMap((op) => (op.op === "cambiar" && op.coleccion === "panos" && op.id === "A" ? [op.objeto as unknown as PanoUnidireccional] : []))[0]!;
    expect(A.plano!.map((q) => [q.x, q.y])).toEqual(f.panos![0]!.plano!.map((q) => [q.x + 10, q.y - 4]));
    // la planta de un punto del plano es una referencia
    const conPlanta = { ...f.panos![0]!, plano: [{ x: 0, y: 0, planta: "N1" }, { x: 6, y: 0, dz: 1.8 }] };
    expect(referenciasDe("panos", conPlanta as never).some((r) => r.destino === "plantas" && r.ruta[0] === "plano")).toBe(true);
  });

  it("el resumen da la pendiente y la superficie real de cada paño", () => {
    const c = compilar(f);
    if (!c.valido) throw new Error("no compila");
    const rr = resumen({ modelo: f } as never, c);
    if (!rr.valido) throw new Error("sin resumen");
    const r = rr.valor;
    const A = r.plantas[0]!.panos!.find((x) => x.id === "A")!;
    expect(A.pendiente).toBeCloseTo(p, 12);
    expect(A.m2Reales).toBeCloseTo(A.m2 * Math.hypot(1, p), 9);
  });
});
