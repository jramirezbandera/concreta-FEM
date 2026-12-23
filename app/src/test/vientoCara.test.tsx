/** VC3 (`docs/fem3d/viento-cubiertas.md` §9): el porche y los grandes huecos en las fichas, y el viento de una cara. */
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { calcularViento } from "../../../src/compilador/viento.ts";
import { casaConPorche } from "../../../src/pruebas/cubiertasViento.ts";
import { ContextoVisor } from "../contexto.ts";
import { HuecosFachada, PorcheFaldon, VientoCara } from "../editor/VientoCara.tsx";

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
});
