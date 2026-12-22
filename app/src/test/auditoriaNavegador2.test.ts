/**
 * Segunda auditoría en el navegador (`docs/fem3d/auditoria-ui-navegador-2.md`), sin las vistas:
 * H4 (deshacer quita la confirmación de la herramienta), H6 (el último modelo que compilaba y los
 * puntos repetidos), H8 (un valor que no vale no coloca nada y lo puesto se conserva), H10 y H12.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import type { ModeloFisico, Vec2 } from "../../../src/compilador/fisico.ts";
import { Lector } from "../../../src/editor/celdas.ts";
import { ControladorDibujo } from "../dibujo/controlador.ts";
import { corto } from "../editor/Formulario.tsx";
import { cuentaCimentacion } from "../pantallas/Comprobacion.tsx";
import { plantaDeObjeto } from "../pantallas/Inspector.tsx";
import { crear, escribir, olvidarBD, textoVersion, versionarCompila, versiones, VERSIONES } from "../sesion/almacen.ts";

const m: ModeloFisico = {
  plantas: [{ id: "N2", altura: null }, { id: "N1", altura: 3 }, { id: "C", altura: 3 }],
  materiales: [{ id: "HA", tipo: "hormigon", fck: 25 }],
  secciones: [{ id: "p", material: "HA", forma: "rectangular", b: 0.3, h: 0.3 }],
  pilares: [{ id: "P1", x: 0, y: 0, desde: "C", hasta: "N1", seccion: "p" }],
  vigas: [{ id: "V1-N2", planta: "N2", puntos: [[0, 0], [6, 0]], seccion: "p" }],
  casos: [{ id: "CM" }],
};
function dibujar(h: "pilar" | "lineal", cargas = {}) {
  const c = new ControladorDibujo();
  const hechos: string[] = [];
  c.aplicar = (x) => (hechos.push(x.etiqueta), null);
  c.ponerModelo(m);
  c.ponerPlantillas({ pilar: { seccion: "p" }, viga: {}, cargas: { caso: "CM", ...cargas } });
  c.ponerHerramienta(h);
  const v = c.adaptador("N1", {});
  const clic = (q: Vec2) => (v.pasar(q, 0.01, false, [0, 0]), v.clic(q, 0.01, false, false));
  return { c, clic, hechos };
}

describe("herramientas", () => {
  it("H4: al deshacer, la confirmación dice lo deshecho y no ofrece corregir el pilar que ya no está", () => {
    const { c, clic } = dibujar("pilar");
    clic([3, 2]);
    expect(c.instantanea().hecho).toMatch(/^Pilar P2/);
    expect(c.instantanea().creado).not.toBeNull();
    c.alDeshacer("Deshecho: Pilar P2.");
    expect(c.instantanea()).toMatchObject({ hecho: "Deshecho: Pilar P2.", creado: null });
  });
  it("H8: con «abc» en q no se avanza ni se termina, y los puntos puestos se conservan; al corregirlo, termina", () => {
    const { c, clic, hechos } = dibujar("lineal", { lineal: { q: [0, 0, -2] } });
    clic([0, 0]);
    c.ponerInvalido("q: «abc» no vale.");
    expect(c.instantanea()).toMatchObject({ falta: "q: «abc» no vale.", puntos: 1, terminable: false });
    clic([6, 0]);
    expect(c.instantanea()).toMatchObject({ puntos: 1, error: "q: «abc» no vale." });
    c.ponerInvalido(null);
    clic([6, 0]);
    expect(c.instantanea()).toMatchObject({ falta: null, error: null, puntos: 2, terminable: true });
    c.terminar();
    expect(hechos).toHaveLength(1);
  });
});

describe("H6 · recuperar", () => {
  it("dos puntos seguidos iguales se rechazan en su celda", () => {
    const L = new Lector({ puntos: "0 0; 0 0" });
    expect(L.puntos("puntos", { min: 2 })).toBeUndefined();
    expect(L.errores[0]!.mensaje).toBe("el punto 2 es igual que el 1");
    expect(new Lector({ puntos: "0 0; 6 0; 0 0" }).puntos("puntos", { min: 2 })).toHaveLength(3);
  });
  it("la última que compilaba queda como versión, hay una sola y no se purga ni frena las de cada 10 min", async () => {
    globalThis.indexedDB = new IDBFactory();
    olvidarBD();
    const t = (n: number) => JSON.stringify({ nombre: "A", n });
    const f = await crear(t(0));
    await versionarCompila(f.id, t(1), 1000);
    await versionarCompila(f.id, t(2), 2000);
    let sello = f.sello;
    for (let i = 1; i <= VERSIONES.recientes + 5; i++) {
      const w = await escribir(f.id, t(10 + i), { sello, ahora: Date.now() + i * (VERSIONES.cadaMs + 1) + 400 * 86_400_000 });
      if (w.ok) sello = Number(w.sello);
    }
    const vs = await versiones(f.id);
    const c = vs.filter((v) => v.compila);
    expect(c).toHaveLength(1);
    expect(await textoVersion(c[0]!.n)).toBe(t(2));
    expect(vs.length).toBeGreaterThan(VERSIONES.recientes);
  });
});

describe("textos", () => {
  it("H7: la planta de un objeto, para ir a él desde un aviso", () => {
    expect(plantaDeObjeto(m, "V1-N2", "N1")).toBe("N2");
    expect(plantaDeObjeto(m, "V1-N2", "N2")).toBeNull();
    expect(plantaDeObjeto(m, "P1", "N1")).toBeNull();
    expect(plantaDeObjeto(m, "P1", "N2")).toBe("N1");
  });
  it("H10: zapatas y vigas, aparte", () => {
    const p = (clave: string) => ({ clave, origen: "sin-armado" });
    expect(cuentaCimentacion([p("P1/C"), p("P2/C"), p("ZK:M1"), p("VC:P3>P4")])).toBe("3 zapatas y 1 viga");
    expect(cuentaCimentacion([p("P1/C")])).toBe("1 zapata");
  });
  it("H12: más de cuatro decimales, cortos; lo demás, igual", () => {
    expect(corto("0 1,1224373576309794; 6 -1,1224373576309794")).toBe("0 1,1224; 6 -1,1224");
    expect(corto("3,25; 0,3048")).toBe("3,25; 0,3048");
    expect(corto("0,00004999999")).toBe("0");
  });
});
