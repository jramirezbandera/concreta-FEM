/** VC3 (`docs/fem3d/viento-cubiertas.md` §9): el porche y los grandes huecos en las fichas, y el viento de una cara. */
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { calcularViento } from "../../../src/compilador/viento.ts";
import { casaConPorche } from "../../../src/pruebas/cubiertasViento.ts";
import { recibidasPieza } from "../../../src/editor/cargasPieza.ts";
import { ContextoVisor } from "../contexto.ts";
import { HuecosFachada, PorcheFaldon, VientoCara, VientoForjado } from "../editor/VientoCara.tsx";
import { PropiedadesCargas, ResumenCaso } from "../pantallas/CargasPieza.tsx";

beforeAll(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
});

describe("el viento de una cara", () => {
  it("un faldón pasa a porche con un clic, y entonces pide cuánto hay cerrado debajo", () => {
    const escribir = vi.fn();
    const { rerender } = render(<PorcheFaldon fila={{ abierta: "" }} escribir={escribir} />);
    expect(screen.queryByLabelText(/Cerrado debajo/)).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Porche" }));
    expect(escribir).toHaveBeenLastCalledWith("abierta", "sí");
    rerender(<PorcheFaldon fila={{ abierta: "sí" }} escribir={escribir} />);
    const e = screen.getByLabelText<HTMLInputElement>(/Cerrado debajo/);
    fireEvent.change(e, { target: { value: "1,5" } });
    expect(e.getAttribute("aria-invalid")).toBe("true");
    fireEvent.change(e, { target: { value: "0,5" } });
    fireEvent.blur(e);
    expect(escribir).toHaveBeenLastCalledWith("obstruccion", "0,5");
  });

  it("los huecos de una fachada se escriben en m²", () => {
    const escribir = vi.fn();
    render(<HuecosFachada fila={{ huecos: "" }} escribir={escribir} />);
    const e = screen.getByLabelText(/Grandes huecos/);
    fireEvent.change(e, { target: { value: "9" } });
    fireEvent.keyDown(e, { key: "Enter" });
    expect(escribir).toHaveBeenLastCalledWith("huecos", "9");
  });

  it("los casos de un porche se dicen por lo que hacen, y con un portón, la presión de dentro", async () => {
    const m0 = casaConPorche({ zona: "A", aspereza: "IV" });
    const oeste = m0.fachadas!.find((f) => f.puntos.every((p) => p[0] === 0))!;
    const m = { ...m0, fachadas: m0.fachadas!.map((f) => (f === oeste ? { ...f, huecos: 9 } : f)) };
    const v = calcularViento(m)!;
    const datos = { definido: true, viento: v.viento, errores: v.errores, avisos: v.avisos };
    const visor = { proyecto: { cliente: { pedir: () => Promise.resolve({ ok: true, valor: datos, ms: 1 }) }, estado: { huella: "h" } } };
    const montar = (id: string) =>
      render(
        <ContextoVisor.Provider value={visor as never}>
          <VientoCara id={id} fila={{}} escribir={() => {}} />
        </ContextoVisor.Provider>,
      );
    const a = montar(m.faldones!.find((f) => f.abierta)!.id);
    expect((await screen.findByText(/^W\+X1/)).textContent).toMatch(/: hacia arriba$/);
    // Lo de un porche no depende del área de la pieza: una columna de coeficientes
    expect(screen.queryByText("cpe 1")).toBeNull();
    fireEvent.click(screen.getByRole("radiogroup", { name: "Caso" }).querySelectorAll("button")[2]!);
    expect(a.container.textContent).toContain("con la resultante a un cuarto del borde de barlovento");
    a.unmount();
    const b = montar(oeste.id);
    await screen.findByText(/^W\+X1/);
    fireEvent.click(screen.getByRole("radiogroup", { name: "Caso" }).querySelectorAll("button")[1]!);
    expect(b.container.textContent).toContain("con el viento dentro");
    expect(b.container.textContent).toContain("Con los huecos abiertos, dentro hay presión: cpi = 0,7");
  });

  it("un forjado inclinado enseña sus zonas y sus motivos, sin coeficientes a mano; uno horizontal dice por qué no", async () => {
    const m = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "..", "validacion", "ejemplos", "app", "madera.json"), "utf8")).modelo;
    const v = calcularViento(m)!;
    const datos = { definido: true, viento: v.viento, errores: v.errores, avisos: v.avisos };
    const visor = { proyecto: { cliente: { pedir: () => Promise.resolve({ ok: true, valor: datos, ms: 1 }) }, estado: { huella: "h" } } };
    const montar = (id: string) =>
      render(
        <ContextoVisor.Provider value={visor as never}>
          <VientoForjado id={id} />
        </ContextoVisor.Provider>,
      );
    const a = montar("C1");
    await screen.findByText(/Cubierta a dos aguas/);
    expect(a.container.querySelector("summary")!.dataset.valor).toMatch(/^de −1,68 a 0,33 kN\/m²$/);
    expect(a.container.textContent).toContain("Viguetas de 2,2 m²");
    expect(screen.queryByLabelText(/Coeficiente a mano/)).toBeNull();
    a.unmount();
    const b = montar("F1");
    await screen.findByText(/No recibe viento como cubierta/);
    expect(b.container.querySelector("summary")!.dataset.valor).toBe("no recibe");
  });

  it("VC4: la ficha dice qué ha tomado y por qué, con lo supuesto marcado", async () => {
    const m = casaConPorche({ zona: "A", aspereza: "IV" });
    const v = calcularViento(m)!;
    const datos = { definido: true, viento: v.viento, errores: v.errores, avisos: v.avisos };
    const visor = { proyecto: { cliente: { pedir: () => Promise.resolve({ ok: true, valor: datos, ms: 1 }) }, estado: { huella: "h" } } };
    const { container } = render(
      <ContextoVisor.Provider value={visor as never}>
        <VientoCara id={m.faldones!.find((f) => f.abierta)!.id} fila={{}} escribir={() => {}} />
      </ContextoVisor.Provider>,
    );
    const d = (await screen.findByText("Debajo, lo más desfavorable")).closest("details")!;
    expect(d.textContent).toContain("supuesto");
    expect(d.textContent).toContain("No está escrito cuánto hay cerrado debajo");
    expect(container.querySelectorAll(".decisiones details").length).toBeGreaterThanOrEqual(5);
  });

  it("VC4: en Cargas, el caso dice lo que lleva y cada par, lo que recibe", async () => {
    const m = casaConPorche({ zona: "A", aspereza: "IV" });
    const v = calcularViento(m)!;
    const datos = { definido: true, viento: v.viento, errores: v.errores, avisos: v.avisos };
    const setSeleccion = vi.fn();
    const casos = [...m.casos, ...v.viento!.casos.map((id) => ({ id, accion: "W", programa: "viento" }))];
    const visor = { planta: "N1", setSeleccion, irA() {}, proyecto: { cliente: { pedir: () => Promise.resolve({ ok: true, valor: datos, ms: 1 }) }, estado: { huella: "h", casos, resumen: null }, edicion: { proyecto: { modelo: m } } } };
    const a = render(
      <ContextoVisor.Provider value={visor as never}>
        <ResumenCaso caso="W+X1" />
      </ContextoVisor.Provider>,
    );
    expect(await screen.findByText("Empuja hacia +X")).toBeTruthy();
    expect(screen.getByText(`Por qué hay ${v.viento!.casos.length} casos de viento`)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: m.faldones![0]!.id }));
    expect(setSeleccion).toHaveBeenLastCalledWith(m.faldones![0]!.id);
    a.unmount();
    const par = m.barras!.find((b) => recibidasPieza(m, b.id, "W+X1").length)!.id;
    const F = recibidasPieza(m, par, "W+X1");
    const b = render(
      <ContextoVisor.Provider value={visor as never}>
        <PropiedadesCargas id={par} caso="W+X1" plantillas={{ pilar: {}, viga: {} } as never} setPlantillas={() => {}} editar={() => null} />
      </ContextoVisor.Provider>,
    );
    expect(b.container.querySelectorAll("[data-recibe]")).toHaveLength(F.length);
    expect(b.container.querySelectorAll("[data-recibe] tbody tr")).toHaveLength(F.reduce((s, x) => s + x.tramos.length, 0));
    // A un caso del programa no se le añaden cargas
    expect(screen.queryByText(/^Añadir en/)).toBeNull();
  });
});
