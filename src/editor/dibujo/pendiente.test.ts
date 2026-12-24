/**
 * La pendiente en la herramienta Forjado (fase LI, `docs/fem3d/losas-inclinadas.md` §11): con una
 * pendiente en la plantilla, un clic más en el lado bajo (el alero) inclina el forjado. Sale lo mismo
 * que escribir su «Plano inclinado» en la tabla, con los números del contorno cuando el alero va según
 * X o según Y, y compila con la cota que se pidió (también a dos aguas y con el alero oblicuo).
 */
import { describe, expect, it } from "vitest";
import type { Proyecto } from "../../agente/proyecto.ts";
import { compilar } from "../../compilador/compilar.ts";
import type { ModeloFisico, Vec2 } from "../../compilador/fisico.ts";
import { inclinacionFisico } from "../../compilador/inclinacion.ts";
import { escribirFila } from "../edicion.ts";
import { aplicar } from "../operaciones.ts";
import { proyectoNuevo } from "../plantilla.ts";
import { serializar } from "../serializar.ts";
import { apuntar, indiceEnganches, RADIO_ENGANCHE } from "./enganches.ts";
import { ESTADO_INICIAL, ayuda, borrador, paso, type ContextoHerramienta, type EstadoHerramienta, type Evento, type Plantillas } from "./herramientas.ts";
import { planoDesdeAlero } from "../pendiente.ts";

const SECCIONES = [
  { id: "P30", material: "HA-30", forma: "rectangular", b: 0.3, h: 0.3 },
  { id: "V30x50", material: "HA-30", forma: "rectangular", b: 0.3, h: 0.5 },
  { id: "T70", material: "HA-30", forma: "T", bf: 0.7, hf: 0.05, bw: 0.12, h: 0.3 },
] as const;

const conTabla = (p: Proyecto, tabla: Parameters<typeof escribirFila>[1], fila: Record<string, string>) => {
  const a = escribirFila(p, tabla, null, fila);
  if (!a.ok) throw new Error(a.errores.map((x) => x.mensaje).join(" "));
  return a.proyecto;
};

/** Con las vigas `vigas` en N1 (y pilares en los vértices de la primera). */
function con(vigas: string[], pilares: Vec2[] = []): Proyecto {
  const p0 = proyectoNuevo("pendiente");
  let p: Proyecto = { ...p0, modelo: { ...p0.modelo, secciones: SECCIONES as unknown as ModeloFisico["secciones"] } };
  for (const [x, y] of pilares) p = conTabla(p, "pilares", { x: String(x).replace(".", ","), y: String(y).replace(".", ","), desde: "Cim", hasta: "N1", seccion: "P30" });
  for (const ps of vigas) p = conTabla(p, "vigas", { planta: "N1", puntos: ps, seccion: "V30x50" });
  return p;
}

/** Una retícula de 2 × 1 vanos (10 × 6,3 m) con pilares en los cruces y vigas por sus ejes. */
const reticula = () => con(["0 0; 5 0; 10 0", "0 6,3; 5 6,3; 10 6,3", "0 0; 0 6,3", "5 0; 5 6,3", "10 0; 10 6,3"], [[0, 0], [5, 0], [10, 0], [0, 6.3], [5, 6.3], [10, 6.3]]);

/** Las plantillas de pilar y de viga, que estas pruebas no usan (las pide el tipo). */
const BASE = { pilar: { seccion: "P30" }, viga: { seccion: "V30x50" } };

const MACIZA: Plantillas = { ...BASE, forjado: { tipo: "maciza", espesor: 0.25, material: "HA-30", zunchos: false, pendiente: 35 } };

const clic = (p: Proyecto, q: Vec2): Evento => {
  const radio = RADIO_ENGANCHE / 50;
  const a = apuntar(indiceEnganches(p.modelo, "N1"), q, radio, {});
  return { tipo: "punto", p: a.p, enganche: a.enganche, cursor: q, radio };
};

function dibujar(p: Proyecto, eventos: ((q: Proyecto) => Evento)[], plantillas: Plantillas) {
  let q = p;
  let e: EstadoHerramienta = ESTADO_INICIAL;
  const errores: string[] = [];
  const etiquetas: string[] = [];
  for (const f of eventos) {
    const ctx: ContextoHerramienta = { modelo: q.modelo, planta: "N1", indice: indiceEnganches(q.modelo, "N1"), plantillas };
    const r = paso("forjado", e, f(q), ctx);
    e = r.estado;
    if (r.error) errores.push(r.error);
    if (r.hecho) {
      const a = aplicar(q, r.hecho.operacion);
      if (!a.ok) throw new Error(a.errores.map((x) => x.mensaje).join(" "));
      q = a.proyecto;
      etiquetas.push(r.hecho.etiqueta);
    }
  }
  return { proyecto: q, estado: e, errores, etiquetas };
}

const en = (q: Vec2) => (p: Proyecto) => clic(p, q);
const errores = (p: Proyecto) => compilar(p.modelo, { tamanoMalla: 0.75 }).diagnosticos.filter((d) => d.severidad === "error");

describe("la pendiente en la herramienta Forjado", () => {
  it("un clic en el recuadro pide el alero; otro en un lado inclina la losa desde él, como su fila en la tabla", () => {
    const p = reticula();
    const a = dibujar(p, [en([6, 1])], MACIZA);
    expect(a.etiquetas).toEqual([]);
    expect(a.estado.alero).toBe(true);
    expect(ayuda("forjado", a.estado, MACIZA)).toMatch(/alero.*35 %/);
    // El alero, el lado de abajo (y = 0): sube 0,35 · 6,3 = 2,205 m hasta y = 6,3
    const r = dibujar(p, [en([6, 1]), en([7, 0.1])], MACIZA);
    expect(r.errores).toEqual([]);
    expect(r.etiquetas).toEqual(["Forjado L1 (maciza)"]);
    const l = r.proyecto.modelo.losas![0]!;
    const x = l.plano![0]!.x;
    expect(l.plano).toEqual([{ x, y: 0 }, { x, y: 6.3, dz: 2.205 }]);
    expect(l.desnivel).toBeUndefined();
    expect(l.eje1).toBeUndefined();
    // Lo mismo que escribir su plano en la tabla
    const t = conTabla(p, "forjados", { planta: "N1", tipo: "maciza", contorno: l.contorno.map((q) => q.join(" ").replace(/\./g, ",")).join("; "), espesor: "0,25", material: "HA-30", plano: `${x} 0; ${x} 6,3 2,205` });
    expect(serializar(r.proyecto)).toBe(serializar(t));
    // Y compila, con la cara superior donde se pidió
    expect(errores(r.proyecto)).toEqual([]);
    const inc = inclinacionFisico(r.proyecto.modelo);
    expect(inc.cotaLosa("L1", 7, 6.3)! - inc.cotaLosa("L1", 7, 0)!).toBeCloseTo(2.205, 12);
    // El alero arriba (y = 6,3): sube hacia y = 0
    const s = dibujar(p, [en([6, 1]), en([7, 6.2])], MACIZA).proyecto.modelo.losas![0]!;
    expect(s.plano!.map((q) => [q.y, q.dz ?? 0])).toEqual([[6.3, 0], [0, 2.205]]);
  });

  it("con desnivel, el alero va a esa cota; Retroceso y Esc vuelven a empezar", () => {
    const p = reticula();
    const t: Plantillas = { ...BASE, forjado: { ...MACIZA.forjado, desnivel: -0.1 } };
    const l = dibujar(p, [en([6, 1]), en([7, 0.1])], t).proyecto.modelo.losas![0]!;
    expect(l.plano!.map((q) => q.dz ?? 0)).toEqual([-0.1, 2.105]);
    expect(l.desnivel).toBeUndefined();
    expect(dibujar(p, [en([6, 1]), () => ({ tipo: "retroceso" })], t).estado).toEqual(ESTADO_INICIAL);
    const z = dibujar(p, [en([6, 1]), () => ({ tipo: "anular" })], t);
    expect(z.estado).toEqual(ESTADO_INICIAL);
    expect(z.etiquetas).toEqual([]);
  });

  it("a dos aguas: dos faldones con el alero en los lados de fuera llegan a la misma cumbrera y compilan", () => {
    const p = reticula();
    const r = dibujar(p, [en([1, 3]), en([0.1, 3]), en([9, 3]), en([9.9, 3])], MACIZA);
    expect(r.errores).toEqual([]);
    expect(r.etiquetas.length).toBe(2);
    expect(errores(r.proyecto)).toEqual([]);
    const inc = inclinacionFisico(r.proyecto.modelo);
    expect(inc.cotaLosa("L1", 5, 2)).toBeCloseTo(inc.cotaLosa("L2", 5, 2)!, 12);
    expect(inc.cotaLosa("L1", 5, 2)! - inc.cotaLosa("L1", 0, 2)!).toBeCloseTo(1.75, 12);
  });

  it("con el alero oblicuo, tres puntos; el eje 1 toma la dirección del alero y compila", () => {
    const p = con(["0 0; 6 0; 8 4; 2 4; 0 0"]);
    // Una losa inclinada no pide la dirección aunque el contorno no vaya según la de Propiedades
    const a = dibujar(p, [en([4, 2])], MACIZA);
    expect(a.estado.orientar).toBeUndefined();
    expect(a.estado.alero).toBe(true);
    const r = dibujar(p, [en([4, 2]), en([7, 2])], MACIZA);
    expect(r.errores).toEqual([]);
    const l = r.proyecto.modelo.losas![0]!;
    expect(l.plano!.length).toBe(3);
    expect(l.eje1).toBe(Math.round(((Math.atan2(4, 2) * 180) / Math.PI) * 1e6) / 1e6);
    expect(errores(r.proyecto)).toEqual([]);
    expect(inclinacionFisico(r.proyecto.modelo).plano("L1")!.pendiente).toBeCloseTo(0.35, 9);
    // En el lado de abajo (según X), con la dirección de Propiedades (0°): dos puntos y sin eje 1
    const b = dibujar(p, [en([4, 2]), en([3, 0.1])], MACIZA).proyecto.modelo.losas![0]!;
    expect(b.plano!.length).toBe(2);
    expect(b.eje1).toBeUndefined();
  });

  it("un unidireccional pide la dirección y después el alero; las viguetas, según la pendiente o según el alero", () => {
    const p = con(["0 0; 10 0; 10 5; 0 5; 0 0"]);
    const t: Plantillas = { ...BASE, forjado: { tipo: "unidireccional", direccion: 90, intereje: 0.7, seccion: "T70", pp: 3.5, pendiente: 30 } };
    const a = dibujar(p, [en([5, 2]), () => ({ tipo: "terminar" })], t);
    expect(a.estado.alero).toBe(true);
    const r = dibujar(p, [en([5, 2]), () => ({ tipo: "terminar" }), en([5, 0.1])], t);
    expect(r.errores).toEqual([]);
    const f = r.proyecto.modelo.panos![0]!;
    expect(f.direccion).toBe(90);
    expect(f.plano!.map((q) => q.dz ?? 0)).toEqual([0, 1.5]);
    expect(errores(r.proyecto)).toEqual([]);
  });

  it("el borrador marca el lado bajo el cursor y la flecha hacia donde sube; una losa de cimentación no se inclina", () => {
    const p = reticula();
    const a = dibujar(p, [en([6, 1])], MACIZA);
    const ctx: ContextoHerramienta = { modelo: p.modelo, planta: "N1", indice: indiceEnganches(p.modelo, "N1"), plantillas: MACIZA, radio: RADIO_ENGANCHE / 50 };
    const b = borrador("forjado", a.estado, [7, 0.1], ctx, [7, 0.1]);
    expect(b.anillos.length).toBe(1);
    const lado = b.lineas[0]!;
    expect(lado.every((q) => q[1] === 0)).toBe(true);
    const flecha = b.lineas[1]!;
    expect(flecha[1]![1]).toBeGreaterThan(flecha[0]![1]);
    // Cimentación: sin paso del alero
    const c = dibujar(p, [en([6, 1])], { ...BASE, forjado: { tipo: "cimentacion", espesor: 0.6, material: "HA-30", balasto: 50000, pendiente: 35 } });
    expect(c.etiquetas.length).toBe(1);
    expect(c.proyecto.modelo.losas![0]!.plano).toBeUndefined();
  });

  it("planoDesdeAlero: la distancia del vértice más alejado, también con el contorno no convexo", () => {
    const L: Vec2[] = [[0, 0], [6, 0], [6, 2], [2, 2], [2, 5], [0, 5]];
    const r = planoDesdeAlero(L, [0, 0], [6, 0], 0.5);
    expect(r.h).toBe(5);
    expect(r.plano).toEqual([{ x: 0, y: 0 }, { x: 0, y: 5, dz: 2.5 }]);
  });
});
