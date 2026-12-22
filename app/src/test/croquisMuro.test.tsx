/** D1 · DOM: los cercos de borde y las horquillas en el croquis de un muro, con las bandas y los cercos del despiece. */
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { ArmadoMuro } from "../../../src/comprobaciones/armadoMuros.ts";
import { cercosDeBorde } from "../../../src/comprobaciones/despieceMuros.ts";
import { CroquisMuro } from "../editor/CroquisArmado.tsx";

const g = { tipo: "muros" as const, espesor: 0.3, largo: 5, zBase: 0, alto: 6, plantas: [{ id: "C", z: 0 }, { id: "P1", z: 3 }, { id: "P2", z: 6 }], tramos: [[0, 5]] as [number, number][], huecos: [] as { id: string; desde: number; hasta: number; z0: number; z1: number }[] };
const malla = { izquierda: { diametro: 12, separacion: 150 }, derecha: { diametro: 12, separacion: 150 } };
const armado: ArmadoMuro = { vertical: malla, horizontal: malla };
const ver = (a: ArmadoMuro, op: { pantalla?: boolean; activo?: string | null; g?: typeof g } = {}) => render(<CroquisMuro g={op.g ?? g} armado={a} recubrimiento={30} activo={op.activo ?? null} pantalla={op.pantalla ?? false} />).container;

beforeAll(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
});
afterEach(cleanup);

describe("el croquis de un muro", () => {
  it("sin cercos de borde ni horquillas, como antes", () => {
    const c = ver(armado);
    expect(c.querySelectorAll("[data-borde], [data-seccion-borde], [data-horquillas], .ca-horquilla-seccion")).toHaveLength(0);
  });

  it("con cercos: dos bandas de h/5, un trazo por cerco del despiece y la sección con su rótulo", () => {
    const c = ver({ ...armado, cercosBorde: { diametro: 8, separacion: 80 } }, { pantalla: true, activo: "cercosBorde" });
    const bandas = [...c.querySelectorAll('[data-borde="con-cercos"]')];
    expect(bandas).toHaveLength(2);
    const { bordes } = cercosDeBorde({ ...g, quiebros: [] }, 80);
    expect(bandas.map((b) => b.querySelectorAll(".ca-borde-cerco").length)).toEqual(bordes.map((b) => b.filas.length));
    const [r, muro] = [bandas[0]!.querySelector("rect")!, c.querySelector("rect.cq-hormigon")!];
    const n = (e: Element, k: string) => Number(e.getAttribute(k));
    expect(n(r, "width") / n(muro, "width")).toBeCloseTo(1 / 5, 6);
    expect(n(r, "height") / n(muro, "height")).toBeCloseTo(5 / 6, 6);
    expect(c.querySelector("[data-seccion-borde]")!.textContent).toContain("cØ8/80");
    expect(c.querySelector("[data-seccion-borde]")!.textContent).toContain("1,00 m");
    expect(c.querySelector("figcaption")!.textContent).toContain("1,00 m de ancho hasta 5,00 m de altura");
    expect(bandas[0]!.hasAttribute("data-activo")).toBe(true);
  });

  it("una pantalla sin ellos: las bandas en discontinua y el aviso", () => {
    const c = ver(armado, { pantalla: true });
    expect(c.querySelectorAll('[data-borde="faltan"]')).toHaveLength(2);
    expect(c.querySelectorAll(".ca-borde-cerco")).toHaveLength(0);
    expect(c.querySelector("figcaption .ca-aviso")!.textContent).toContain("Faltan los cercos de borde");
  });

  it("un hueco en la altura confinada se nombra, y el borde de un muro largo va cortado por el medio", () => {
    const c = ver({ ...armado, cercosBorde: { diametro: 8, separacion: 80 } }, { pantalla: true, g: { ...g, huecos: [{ id: "M/H1", desde: 2, hasta: 3, z0: 1, z1: 2 }] } });
    expect(c.querySelector("figcaption")!.textContent).toContain("M/H1");
    expect(c.querySelector("[data-corte]")).toBeNull();
    cleanup();
    const l = ver({ ...armado, cercosBorde: { diametro: 8, separacion: 80 } }, { pantalla: true, g: { ...g, largo: 18, tramos: [[0, 18]] } });
    expect(l.querySelector("[data-corte]")).toBeTruthy();
    expect(l.querySelector("[data-seccion-borde]")!.textContent).toContain("3,60 m");
  });

  it("las horquillas: en la sección de 1 m y en el alzado, fuera de los huecos", () => {
    const c = ver({ ...armado, horquillas: { diametro: 6, porM2: 4 } });
    expect(c.querySelectorAll(".ca-horquilla-seccion")).toHaveLength(2);
    expect(c.querySelectorAll("[data-horquillas] circle")).toHaveLength(5 * 6 * 4);
    expect(c.querySelector("figcaption")!.textContent).toContain("hØ6 4/m²");
  });
});
