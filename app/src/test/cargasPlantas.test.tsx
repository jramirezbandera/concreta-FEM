/**
 * «Cargas por plantas» en la app (CP, `docs/fem3d/cargas-planta.md`): desde la barra de Cargas, lo escrito
 * en una planta, en varias elegidas y en todas va a todos sus forjados en un paso de deshacer; lo que no
 * vale no se aplica; y un forjado puede llevar lo suyo.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Proyecto } from "../../../src/agente/proyecto.ts";
import type { ModeloFisico } from "../../../src/compilador/fisico.ts";
import { filasPlantas } from "../../../src/editor/cargasPlanta.ts";
import { aplicar, type Operacion } from "../../../src/editor/operaciones.ts";
import { ContextoVisor } from "../contexto.ts";
import { CargasPlantas } from "../editor/CargasPlantas.tsx";

const ejemplo = (n: string): Proyecto => JSON.parse(readFileSync(join(__dirname, "..", "..", "..", "validacion", "ejemplos", "app", `${n}.json`), "utf8")) as Proyecto;
const sinCargas = (p: Proyecto): Proyecto => ({ ...p, modelo: { ...p.modelo, cargas: [], casos: p.modelo.casos.filter((c) => c.pesoPropio) } });

/** El diálogo sobre un proyecto, con el modelo que deja «Aplicar». */
function abrir(p: Proyecto) {
  const hecho: { modelo: ModeloFisico | null; pasos: number } = { modelo: null, pasos: 0 };
  const editar = vi.fn((o: Operacion) => {
    const r = aplicar(p, o);
    if (r.ok) hecho.modelo = r.proyecto.modelo;
    hecho.pasos++;
    return r;
  });
  const valor = { proyecto: { edicion: { proyecto: p, editar } }, pedirTabla: () => {}, planta: null } as unknown as React.ComponentProps<typeof ContextoVisor.Provider>["value"];
  render(
    <ContextoVisor.Provider value={valor}>
      <CargasPlantas />
    </ContextoVisor.Provider>,
  );
  return hecho;
}
const caja = (n: string) => screen.getByRole("textbox", { name: n }) as HTMLInputElement;
const uso = (n: string) => screen.getByRole("combobox", { name: n }) as HTMLSelectElement;
const escribir = (n: string, v: string) => fireEvent.change(caja(n), { target: { value: v } });
const leido = (m: ModeloFisico) => Object.fromEntries(filasPlantas(m).map((f) => [f.planta, f.forjados.map((x) => [x.cm, x.uso?.q ?? null])]));

describe("Cargas por plantas", () => {
  it("todas a la vez, y después la cubierta con lo suyo: un solo paso", () => {
    const h = abrir(sinCargas(ejemplo("edificio")));
    escribir("Cargas muertas de todas las plantas, kN/m²", "2");
    fireEvent.change(uso("Uso de todas las plantas"), { target: { value: "A1" } });
    expect(caja("Sobrecarga de uso de N3, kN/m²").value).toBe("2");
    escribir("Cargas muertas de N7, kN/m²", "2,5");
    fireEvent.change(uso("Uso de N7"), { target: { value: "G" } });
    // Sin foco, la casilla de todas ya no tiene un valor común
    fireEvent.blur(caja("Cargas muertas de todas las plantas, kN/m²"));
    expect(caja("Cargas muertas de todas las plantas, kN/m²").placeholder).toBe("varios");
    expect(screen.getByLabelText("Lo que se va a hacer").textContent).toBe("14 cargas nuevas · se crean los casos CM, QG1 y QA");
    fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));
    expect(h.pasos).toBe(1);
    const l = leido(h.modelo!);
    expect(l.N7).toEqual([[2.5, 1]]);
    for (const n of ["N1", "N2", "N3", "N4", "N5", "N6"]) expect(l[n]).toEqual([[2, 2]]);
  });

  it("varias plantas con Ctrl, y un forjado con lo suyo", () => {
    const h = abrir(sinCargas(ejemplo("madera")));
    fireEvent.click(screen.getByRole("button", { name: /^PL1/ }));
    escribir("Cargas muertas de F1, kN/m²", "3");
    expect(caja("Cargas muertas de PL1, kN/m²").placeholder).toBe("varios");
    fireEvent.click(screen.getByRole("button", { name: /^CUB/ }), { ctrlKey: true });
    escribir("Sobrecarga de uso de PL1, kN/m²", "2");
    // Las dos elegidas; la cubierta, sin uso escrito, con el de conservación
    fireEvent.click(screen.getByRole("button", { name: /Solado sobre mortero/ }));
    fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));
    const l = leido(h.modelo!);
    expect(l.PL1).toEqual([[4, 2], [1, 2]]);
    expect(l.CUB).toEqual([[1, 2], [1, 2]]);
    expect(new Set(h.modelo!.cargas!.map((c) => c.caso))).toEqual(new Set(["CM", "QA", "QG1"]));
  });

  it("un valor que no es un número no se aplica, y dejar todo como estaba no es un cambio", () => {
    abrir(ejemplo("edificio"));
    const aplicarBoton = () => screen.getByRole("button", { name: "Aplicar" }) as HTMLButtonElement;
    expect(aplicarBoton().disabled).toBe(true);
    escribir("Cargas muertas de N2, kN/m²", "dos");
    expect(aplicarBoton().disabled).toBe(true);
    expect(caja("Cargas muertas de N2, kN/m²").getAttribute("aria-invalid")).toBe("true");
    escribir("Cargas muertas de N2, kN/m²", "3");
    expect(aplicarBoton().disabled).toBe(false);
    escribir("Cargas muertas de N2, kN/m²", "2");
    expect(aplicarBoton().disabled).toBe(true);
  });

  it("lo típico rellena sólo lo vacío", () => {
    const p = ejemplo("edificio");
    const h = abrir({ ...p, modelo: { ...p.modelo, cargas: p.modelo.cargas!.filter((c) => !("planta" in c) || c.planta !== "N4") } });
    fireEvent.click(screen.getByRole("button", { name: "Rellenar lo típico" }));
    expect(screen.getByLabelText("Lo que se va a hacer").textContent).toBe("2 cargas nuevas");
    fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));
    expect(leido(h.modelo!).N4).toEqual([[2, 2]]);
  });

  it("un forjado con el uso por zonas no está vacío: lo típico no se le suma encima", () => {
    const p = ejemplo("edificio");
    const cargas = p.modelo.cargas!.filter((c) => c.id !== "Q-sup-N1").concat([{ id: "zona", tipo: "superficie", caso: "Q", planta: "N1", losa: "L-N1", zona: [[0, 0], [2, 0], [2, 2]], q: [0, 0, -3] }]);
    abrir({ ...p, modelo: { ...p.modelo, cargas } });
    expect(caja("Sobrecarga de uso de N1, kN/m²").placeholder).toBe("zonas");
    expect((screen.getByRole("button", { name: "Rellenar lo típico" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("sin forjados, lo dice", () => {
    const p = ejemplo("edificio");
    abrir({ ...p, modelo: { ...p.modelo, losas: [], cargas: [] } });
    expect(within(screen.getByRole("dialog")).getByText("Todavía no hay forjados")).toBeTruthy();
  });
});
