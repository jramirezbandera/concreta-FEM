/**
 * De la auditoría de la interfaz en el navegador (`docs/fem3d/auditoria-ui-navegador.md`): una obra
 * recién creada no se da por calculada, la altura de una planta es la de su tramo de debajo también en
 * Propiedades, y un aviso puede llevar su propia acción con los objetos que nombra.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { iniciarNucleo } from "../../../src/nucleo/index.ts";
import { sha256 } from "../../../src/compilador/huella.ts";
import { App } from "../App.tsx";
import { ListaDiagnosticos } from "../componentes/comunes.tsx";
import { ThemeProvider } from "../tema/ThemeProvider.tsx";

// El worker de sesión, en este proceso (como en `dibujo.test.tsx`)
vi.mock("../sesion/cliente.ts", async () => {
  const { Atendedor } = await import("../../../src/visor/atender.ts");
  class ErrorObsoleto extends Error {}
  class ClienteSesion {
    private readonly at = new Atendedor((globalThis as unknown as { __motor: string }).__motor);
    motor = (globalThis as unknown as { __motor: string }).__motor;
    huella: string | null = null;
    private cerrado = false;
    iniciado() {
      return Promise.resolve(this.motor);
    }
    async pedir(p: { tipo: string }) {
      if (this.cerrado) throw new ErrorObsoleto();
      await new Promise((r) => setTimeout(r, 5));
      const r = await this.at.atender(p as never);
      if (this.cerrado) throw new ErrorObsoleto();
      if (p.tipo === "abrir") this.huella = this.at.huella;
      return r.ok ? { ok: true, valor: r.valor, ms: 0 } : { ok: false, diagnosticos: r.diagnosticos, ms: 0 };
    }
    cerrar() {
      this.cerrado = true;
    }
  }
  return { ClienteSesion, ErrorObsoleto };
});

class SinTamano {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeAll(async () => {
  globalThis.ResizeObserver ??= SinTamano as unknown as typeof ResizeObserver;
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  const wasm = readFileSync(join(__dirname, "..", "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm"));
  await iniciarNucleo(wasm);
  (globalThis as unknown as { __motor: string }).__motor = sha256(new Uint8Array(wasm));
}, 120_000);

describe("una obra nueva", () => {
  it("«Modelo vacío», no «Calculado»; la primera planta mide lo que se escribió, y la cimentación es la más baja", async () => {
    render(
      <ThemeProvider>
        <App />
      </ThemeProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Proyecto nuevo/ }));
    fireEvent.change(screen.getByRole("textbox", { name: "Nombre del proyecto" }), { target: { value: "nueva" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear" }));
    await waitFor(() => expect(screen.getByRole("grid", { name: /Tabla de/ })).toBeTruthy(), { timeout: 30_000 });
    fireEvent.click(within(screen.getByRole("dialog", { name: "Datos de la obra" })).getByRole("button", { name: "Más tarde" }));
    const dlg = await screen.findByRole("dialog", { name: "Plantas" }, { timeout: 10_000 });
    // Dos plantas de distinta altura: con las dos iguales, el desfase no se vería
    fireEvent.change(within(dlg).getByRole("textbox", { name: "Altura de la primera planta, m" }), { target: { value: "3,25" } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Crear las plantas" }));
    fireEvent.click(within(dlg).getByRole("button", { name: "Hecho" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Plantas" })).toBeNull(), { timeout: 10_000 });

    await waitFor(() => expect(screen.getByText("Modelo vacío")).toBeTruthy(), { timeout: 20_000 });
    expect(screen.queryByRole("button", { name: /^Calculado/ })).toBeNull();
    const abrir = screen.queryByRole("button", { name: "Abrir propiedades" });
    if (abrir) fireEvent.click(abrir);
    await waitFor(() => expect(screen.getByText(/altura 3,25 m desde Cim/)).toBeTruthy(), { timeout: 20_000 });
    cleanup();
  }, 90_000);
});

describe("un aviso con su acción", () => {
  it("la función recibe los casos del aviso, y no salen además sus botones de elegir", () => {
    const visto: string[] = [];
    render(
      <ListaDiagnosticos
        ds={[{ codigo: "sensatez/caso-vacio", severidad: "aviso", mensaje: "El caso CM no tiene ninguna carga.", ids: ["CM"] }]}
        onObjeto={() => visto.push("elegir")}
        acciones={{ "sensatez/caso-vacio": (ids) => ids.map((id) => <button key={id} type="button" onClick={() => visto.push(id)}>{`Añadir cargas en ${id}`}</button>) }}
      />,
    );
    expect(screen.queryByRole("button", { name: "CM" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Añadir cargas en CM" }));
    expect(visto).toEqual(["CM"]);
  });
});
