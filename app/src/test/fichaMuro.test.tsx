/**
 * La ficha de un muro (prueba de uso del 2026-12-23): la planta con sus tramos, el alzado del elegido
 * (no el muro desarrollado entero, que en un sótano quedaba en una tira) y el empuje en sección.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { leerProyecto } from "../../../src/agente/proyecto.ts";
import type { Operacion } from "../../../src/editor/operaciones.ts";
import { ContextoVisor } from "../contexto.ts";
import { AlzadoMuroPanel } from "../editor/FichaMuro.tsx";

const RAIZ = join(__dirname, "..", "..", "..");

function montar(ejemplo: string, id: string) {
  const leido = leerProyecto(readFileSync(join(RAIZ, "validacion", "ejemplos", "app", `${ejemplo}.json`), "utf8"));
  if (!leido.valido) throw new Error(`${ejemplo} no válido`);
  const editar = vi.fn((_o: Operacion, _e: string) => ({ ok: true as const }));
  const setElegidos = vi.fn();
  const visor = { proyecto: { edicion: { proyecto: leido.proyecto, editar } }, planta: null, setPlanta() {}, seleccion: id, setSeleccion() {}, elegidos: [id], setElegidos, espacio: "modelo", modo: null, irA() {}, tablaPedida: null, pedirTabla() {} };
  return Object.assign(render(
    <ContextoVisor.Provider value={visor as never}>
      <AlzadoMuroPanel id={id} />
    </ContextoVisor.Provider>,
  ), { editar, setElegidos });
}

beforeAll(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
});

describe("la ficha de un muro", () => {
  it("el sótano: cuatro tramos en planta y el alzado del elegido, con un alto que se ve", () => {
    const { container } = montar("viviendas", "M1");
    const tramos = [...container.querySelectorAll<SVGGElement>("[data-tramo]")];
    expect(tramos).toHaveLength(4);
    expect(tramos.map((t) => t.hasAttribute("data-activo"))).toEqual([true, false, false, false]);
    const paño = (n: RegExp) => screen.getByRole("img", { name: n }).querySelector("rect.cq-hormigon")!;
    expect(Number(paño(/^Tramo 1 del muro M1: 16 m de largo y 3 m de alto/).getAttribute("height"))).toBeGreaterThanOrEqual(45);
    fireEvent.click(tramos[1]!);
    expect(Number(paño(/^Tramo 2 del muro M1: 10 m de largo/).getAttribute("height"))).toBeGreaterThanOrEqual(45);
    expect(screen.getByRole("button", { name: "Añadir hueco en el tramo 2" })).toBeTruthy();
  });

  it("«Añadir hueco» lo pone en el tramo que se ve", () => {
    const { container, editar } = montar("viviendas", "M1");
    fireEvent.click(container.querySelector('[data-tramo="1"]')!);
    fireEvent.click(screen.getByRole("button", { name: "Añadir hueco en el tramo 2" }));
    const o = editar.mock.calls[0]![0] as unknown as { objeto: { huecos: { desde: number; hasta: number }[] } };
    expect(o.objeto.huecos).toEqual([expect.objectContaining({ desde: 16.5, hasta: 17.5 })]);
  });

  it("el empuje, en sección: una ley por carga, sobre el muro y no en el alzado", () => {
    const { container } = montar("viviendas", "M1");
    const s = screen.getByRole("img", { name: /^Empuje de ET sobre el muro, en sección/ });
    expect(s.querySelectorAll("[data-empuje]")).toHaveLength(1);
    expect(s.textContent).toContain("32");
    expect(container.querySelector(".croquis-muro [data-empuje]")).toBeNull();
    // Las tierras, rayadas en el lado del empuje de cada tramo
    expect(container.querySelectorAll(".croquis-muro .cq-tierras")).toHaveLength(4);
  });

  it("el núcleo: se abre en el primer tramo con huecos, y los de otro se ven al elegirlo", () => {
    const { container, setElegidos } = montar("muestrario", "M2");
    const ids = () => [...container.querySelectorAll("[data-hueco]")].map((h) => h.getAttribute("data-hueco"));
    expect(ids()).toEqual(["M2/H1"]);
    fireEvent.click(container.querySelector('[data-tramo="2"]')!);
    expect(ids()).toEqual(["M2/H2", "M2/H3"]);
    fireEvent.pointerDown(container.querySelector('[data-hueco="M2/H2"] rect')!);
    fireEvent.pointerUp(screen.getByRole("img", { name: /^Tramo 3/ }));
    expect(setElegidos).toHaveBeenCalledWith(["M2/H2"]);
  });
});
