/**
 * Segunda auditoría en el navegador, H1: Ctrl+S con un campo a medio escribir guarda lo escrito. Decía
 * «Guardado» y al recargar estaba el valor de antes. Aquí, en una celda de la hoja.
 */
import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, expect, it, vi } from "vitest";
import { iniciarNucleo } from "../../../src/nucleo/index.ts";
import { DEF_TABLAS } from "../../../src/editor/tablas.ts";
import { sha256 } from "../../../src/compilador/huella.ts";
import { App } from "../App.tsx";
import { leer, listar } from "../sesion/almacen.ts";
import { ThemeProvider } from "../tema/ThemeProvider.tsx";

vi.mock("../sesion/cliente.ts", async () => {
  const { Atendedor } = await import("../../../src/visor/atender.ts");
  class ErrorObsoleto extends Error {}
  class ClienteSesion {
    private readonly at = new Atendedor((globalThis as unknown as { __motor: string }).__motor);
    huella: string | null = null;
    private cerrado = false;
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

const RAIZ = join(__dirname, "..", "..", "..");
beforeAll(async () => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  const wasm = readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm"));
  await iniciarNucleo(wasm);
  (globalThis as unknown as { __motor: string }).__motor = sha256(new Uint8Array(wasm));
}, 120_000);

const guardada = async () => (JSON.parse((await leer((await listar())[0]!.id))!.texto) as { modelo: { plantas: { id: string; nombre?: string; altura: number | null }[] } }).modelo.plantas;

it("Ctrl+S guarda lo que se está escribiendo, en una celda de la hoja", async () => {
  render(
    <ThemeProvider>
      <App />
    </ThemeProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: /Proyecto nuevo/ }));
  fireEvent.change(screen.getByRole("textbox", { name: "Nombre del proyecto" }), { target: { value: "h1" } });
  fireEvent.click(screen.getByRole("button", { name: "Crear" }));
  await waitFor(() => expect(screen.getByRole("grid", { name: /Tabla de/ })).toBeTruthy(), { timeout: 30_000 });
  fireEvent.click(within(screen.getByRole("dialog", { name: "Datos de la obra" })).getByRole("button", { name: "Más tarde" }));
  fireEvent.click(within(await screen.findByRole("dialog", { name: "Plantas" }, { timeout: 10_000 })).getAllByRole("button", { name: /^(Cerrar|Más tarde|Hecho)$/ })[0]!);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  fireEvent.click(screen.getByRole("tab", { name: /^Plantas\s*\d/ }));

  // La columna «nombre» de la primera planta
  const col = DEF_TABLAS.plantas.columnas.findIndex((c) => c.clave === "nombre");
  const celda = () => screen.getByRole("grid", { name: "Tabla de plantas" }).querySelectorAll("tbody tr")[0]!.querySelectorAll("td")[col + 1]!;
  fireEvent.mouseDown(celda());
  fireEvent.doubleClick(celda());
  const campo = await waitFor(() => {
    const x = celda().querySelector("input");
    expect(x).toBeTruthy();
    return x!;
  });
  campo.focus();
  fireEvent.input(campo, { target: { value: "Cubierta" } });
  await waitFor(() => expect(screen.getByRole("status", { name: "Estado del guardado" }).textContent).toBe("Editando…"));
  fireEvent.keyDown(campo, { key: "s", ctrlKey: true });
  await waitFor(async () => expect((await guardada())[0]!.nombre).toBe("Cubierta"), { timeout: 10_000 });
  expect(screen.getByRole("button", { name: "Deshacer" }).getAttribute("title")).toMatch(/nombre/i);

  // Lo mismo en Propiedades, con el foco en el campo
  if (screen.queryByRole("button", { name: "Abrir propiedades" })) fireEvent.click(screen.getByRole("button", { name: "Abrir propiedades" }));
  const enFicha = await waitFor(() => {
    const x = [...document.querySelectorAll<HTMLInputElement>(".form-datos input")].find((y) => y.value === "Cubierta");
    expect(x).toBeTruthy();
    return x!;
  });
  enFicha.focus();
  fireEvent.input(enFicha, { target: { value: "Cubierta alta" } });
  fireEvent.keyDown(enFicha, { key: "s", ctrlKey: true });
  await waitFor(async () => expect((await guardada())[0]!.nombre).toBe("Cubierta alta"), { timeout: 10_000 });
  cleanup();
}, 90_000);
