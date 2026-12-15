/**
 * «Situación» en el navegador (`armazon/Situacion.tsx`): en una vista de planta, el alzado esquemático;
 * en un alzado, la planta esquemática con los ejes. Dicen qué enseña la vista activa, y un clic en una
 * planta o en un eje lleva la vista a ella.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { iniciarNucleo } from "../../../src/nucleo/index.ts";
import { sha256 } from "../../../src/compilador/huella.ts";
import { huellaCompilacion } from "../../../src/compilador/compilar.ts";
import { cotasPlantas } from "../../../src/compilador/cotas.ts";
import { resolverOpciones, type ModeloFisico } from "../../../src/compilador/fisico.ts";
import type { Proyecto } from "../../../src/agente/proyecto.ts";
import { App } from "../App.tsx";
import { AlzadoEsquema, PlantaEsquema, idsElegidos } from "../armazon/Situacion.tsx";
import { ThemeProvider } from "../tema/ThemeProvider.tsx";

vi.mock("../sesion/cliente.ts", async () => {
  const { Atendedor } = await import("../../../src/visor/atender.ts");
  class ErrorObsoleto extends Error {}
  class ClienteSesion {
    private readonly at = new Atendedor((globalThis as unknown as { __motor: string }).__motor);
    motor = (globalThis as unknown as { __motor: string }).__motor;
    huella: string | null = null;
    iniciado() {
      return Promise.resolve(this.motor);
    }
    async pedir(p: { tipo: string }) {
      await new Promise((r) => setTimeout(r, 5));
      const r = await this.at.atender(p as never);
      if (p.tipo === "abrir") this.huella = this.at.huella;
      return r.ok ? { ok: true, valor: r.valor, ms: 0 } : { ok: false, diagnosticos: r.diagnosticos, ms: 0 };
    }
    cerrar() {}
  }
  return { ClienteSesion, ErrorObsoleto };
});

const RAIZ = join(__dirname, "..", "..", "..");

class SinTamano {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeAll(async () => {
  globalThis.ResizeObserver ??= SinTamano as unknown as typeof ResizeObserver;
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  const wasm = readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm"));
  await iniciarNucleo(wasm);
  (globalThis as unknown as { __motor: string }).__motor = sha256(new Uint8Array(wasm));
}, 120_000);

describe("Situación · planta esquemática", () => {
  it("remarca los pilares y las vigas elegidos, también por un id derivado («P2/Z»)", () => {
    const ejes = [{ id: "1", desde: [0, -1] as [number, number], hasta: [0, 6] as [number, number] }];
    const modelo = {
      pilares: [
        { id: "P1", x: 0, y: 0 },
        { id: "P2", x: 5, y: 0 },
        { id: "P3", x: 5, y: 5 },
      ],
      vigas: [{ id: "V1", puntos: [[0, 0], [5, 0]] as [number, number][] }],
    };
    const { container, rerender } = render(<PlantaEsquema ejes={ejes} modelo={modelo} activo="1" otros={new Set()} onEje={() => {}} />);
    expect(container.querySelectorAll(".sit-pil-elegido").length).toBe(0);
    rerender(<PlantaEsquema ejes={ejes} modelo={modelo} activo="1" otros={new Set()} elegidos={idsElegidos(["P2/Z", "V1"])} onEje={() => {}} />);
    expect([...container.querySelectorAll(".sit-pil-elegido")].map((g) => g.getAttribute("data-pilar"))).toEqual(["P2"]);
    expect(container.querySelectorAll(".sit-viga-elegida").length).toBe(1);
  });
});

describe("Situación · alzado esquemático", () => {
  it("cada fila mide la altura de la planta de abajo (hasta la de encima), no la de la de arriba", () => {
    // Cinco plantas de 3 m sobre la cimentación; la de arriba, con una altura que no se dibuja (nada encima)
    const plantas = [
      { id: "N5", cota: 15, altura: 0.5 },
      { id: "N4", cota: 12, altura: 3 },
      { id: "N3", cota: 9, altura: 3 },
      { id: "N2", cota: 6, altura: 3 },
      { id: "N1", cota: 3, altura: 3 },
      { id: "Cim", cota: 0, altura: 3 },
    ];
    const { container } = render(<AlzadoEsquema plantas={plantas} activa={null} otras={new Set()} onPlanta={() => {}} />);
    const ys = [...container.querySelectorAll(".sit-id")].map((t) => Number(t.getAttribute("y")));
    const filas = ys.slice(1).map((y, i) => y - ys[i]!);
    expect(filas).toHaveLength(5);
    for (const f of filas) expect(f).toBeCloseTo(filas[0]!, 9);
    expect(filas[0]).toBeGreaterThan(15);
    // El tramo de debajo de cada planta, en su rótulo
    expect(container.querySelector("title")!.textContent).toContain("tramo de debajo 3,00 m");
  });

  const numeros = (d: string) => (d.match(/-?[\d.]+/g) ?? []).map(Number);
  const ysDe = (d: string) => numeros(d).filter((_, i) => i % 2 === 1);

  it("con el modelo, la silueta: cada forjado con lo que ocupa, la cubierta a dos aguas por su pendiente y el terreno fuera del sótano", () => {
    const m = (JSON.parse(readFileSync(join(RAIZ, "ejemplos", "app", "viviendas.json"), "utf8")) as Proyecto).modelo;
    const cotas = cotasPlantas(m.plantas);
    const plantas = m.plantas.map((p, i) => ({ id: p.id, cota: cotas[i]!, altura: p.altura }));
    const { container } = render(<AlzadoEsquema plantas={plantas} modelo={m} activa="CUB" otras={new Set()} onPlanta={() => {}} />);
    const fila = (id: string) => screen.getAllByRole("button", { name: `Ver la planta ${id}` }).find((b) => container.contains(b))!;
    // Los dos faldones suben por encima de la cota de CUB, dentro del dibujo
    const y = Number(fila("CUB").querySelector(".sit-linea")!.getAttribute("y1"));
    const ys = ysDe(fila("CUB").querySelector(".sit-faldon")!.getAttribute("d")!);
    expect(Math.max(...ys)).toBeCloseTo(y, 0);
    expect(Math.min(...ys)).toBeLessThan(y - 10);
    expect(Math.min(...ys)).toBeGreaterThan(Number(container.querySelector("svg")!.getAttribute("viewBox")!.split(" ")[1]));
    expect(fila("CUB").querySelector(".sit-forjado")).toBeNull();
    expect(fila("N1").querySelectorAll(".sit-forjado")).toHaveLength(1);
    expect(fila("CUB").querySelector(".sit-cota")!.textContent).toBe("+5,90");
    // La rasante, en la ±0,00 y partida por el sótano
    expect(container.querySelector(".sit-rasante")!.getAttribute("d")!.match(/M/g)).toHaveLength(2);
  });

  it("una rampa llega a la planta de debajo, y sin modelo quedan los niveles con sus cotas", () => {
    const plantas = [
      { id: "N1", cota: 3, altura: null },
      { id: "PB", cota: 0, altura: 3 },
    ];
    const m = {
      plantas: plantas.map(({ id, altura }) => ({ id, altura })),
      materiales: [],
      secciones: [],
      casos: [],
      losas: [{ id: "R", planta: "N1", espesor: 0.2, material: "H", contorno: [[0, 0], [10, 0], [10, 4], [0, 4]], plano: [{ x: 0, y: 0, planta: "PB" }, { x: 10, y: 0 }] }],
    } as unknown as ModeloFisico;
    const { container, rerender } = render(<AlzadoEsquema plantas={plantas} modelo={m} activa={null} otras={new Set()} onPlanta={() => {}} />);
    const lineas = [...container.querySelectorAll(".sit-linea")].map((l) => Number(l.getAttribute("y1")));
    const ys = ysDe(container.querySelector(".sit-faldon")!.getAttribute("d")!);
    expect(Math.min(...ys)).toBeCloseTo(lineas[0]!, 0);
    expect(Math.max(...ys)).toBeCloseTo(lineas[1]!, 0);
    rerender(<AlzadoEsquema plantas={plantas} activa={null} otras={new Set()} onPlanta={() => {}} />);
    expect(container.querySelector(".sit-faldon")).toBeNull();
    expect([...container.querySelectorAll(".sit-cota")].map((t) => t.textContent)).toEqual(["+3,00", "0,00"]);
  });
});

describe("Situación", () => {
  it("marca la planta de la vista; un clic en otra planta la enseña y uno en un eje enseña su alzado", async () => {
    try {
      localStorage.clear();
    } catch {
      // sin almacenamiento
    }
    // El muestrario de la pantalla de inicio: la copia al día (`scripts/ejemplos-app.ts`)
    const p = JSON.parse(readFileSync(join(RAIZ, "ejemplos", "app", "muestrario.json"), "utf8")) as Proyecto;
    const { container } = render(
      <ThemeProvider>
        <App />
      </ThemeProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: /^Muestrario/ }));
    const h = huellaCompilacion(p.modelo, resolverOpciones(p.opciones));
    await waitFor(() => expect(container.querySelector("[data-huella]")?.getAttribute("data-huella")).toBe(h), { timeout: 30_000 });
    const sit = () => screen.getByText("Situación", { selector: "h2 span" }).closest("section")!;
    const [p0, p1] = p.modelo.plantas;
    const tipoVista = (t: "Planta" | "Alzado") => within(screen.getByRole("group", { name: "Tipo de la vista activa" })).getByRole("button", { name: t });
    // Por defecto, una vista de planta en la primera planta: sólo el alzado esquemático, con ella marcada
    expect(within(sit()).getByRole("button", { name: `Ver la planta ${p0!.id}` }).getAttribute("aria-pressed")).toBe("true");
    expect(sit().querySelector("h2")!.textContent).toContain(`Planta ${p0!.id}`);
    expect(sit().querySelector(".sit-alzado")).toBeTruthy();
    expect(sit().querySelector(".sit-planta")).toBeNull();
    expect(within(sit()).queryAllByRole("button", { name: /^Ver el alzado del eje / })).toHaveLength(0);

    fireEvent.click(within(sit()).getByRole("button", { name: `Ver la planta ${p1!.id}` }));
    expect(within(sit()).getByRole("button", { name: `Ver la planta ${p1!.id}` }).getAttribute("aria-pressed")).toBe("true");
    expect(within(sit()).getByRole("button", { name: `Ver la planta ${p0!.id}` }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("img", { name: `Planta ${p1!.id}` })).toBeTruthy();

    // En un alzado: sólo la planta esquemática, con su eje marcado y las flechas de corte
    fireEvent.click(tipoVista("Alzado"));
    await waitFor(() => expect(container.querySelector(".celda")?.getAttribute("data-tipo")).toBe("alzado"));
    expect(sit().querySelector(".sit-planta")).toBeTruthy();
    expect(sit().querySelector(".sit-alzado")).toBeNull();
    expect(within(sit()).queryAllByRole("button", { name: /^Ver la planta/ })).toHaveLength(0);
    expect(within(sit()).getAllByRole("button", { pressed: true, name: /^Ver el alzado del eje / })).toHaveLength(1);
    expect(sit().querySelectorAll(".sit-corte").length).toBe(2);

    // Un clic en otro eje enseña su alzado
    const ejes = within(sit()).getAllByRole("button", { name: /^Ver el alzado del eje / });
    expect(ejes.length).toBeGreaterThan(1);
    const otro = ejes.find((b) => b.getAttribute("aria-pressed") === "false")!;
    const nombre = otro.getAttribute("aria-label")!.replace("Ver el alzado del eje ", "");
    fireEvent.click(otro);
    await waitFor(() => expect(screen.getByRole("img", { name: `Alzado del eje ${nombre}` })).toBeTruthy());
    expect(within(sit()).getByRole("button", { name: `Ver el alzado del eje ${nombre}` }).getAttribute("aria-pressed")).toBe("true");
    expect(sit().querySelectorAll(".sit-corte").length).toBe(2);

    // De vuelta a la planta, otra vez el alzado esquemático
    fireEvent.click(tipoVista("Planta"));
    await waitFor(() => expect(container.querySelector(".celda")?.getAttribute("data-tipo")).toBe("planta"));
    expect(sit().querySelector(".sit-alzado")).toBeTruthy();
    expect(sit().querySelector(".sit-planta")).toBeNull();

    // En Resultados también: el navegador (plegado por defecto, UI2-c) lleva la Situación y navega igual
    // El ejemplo se calcula solo al abrirlo
    await waitFor(() => expect(screen.getByRole("button", { name: "Resultados" }).hasAttribute("disabled")).toBe(false), { timeout: 90_000 });
    fireEvent.click(screen.getByRole("button", { name: "Resultados" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Abrir navegador" })).toBeTruthy());
    expect(screen.queryByText("Situación", { selector: "h2 span" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Abrir navegador" }));
    await waitFor(() => expect(screen.getByText("Situación", { selector: "h2 span" })).toBeTruthy());
    fireEvent.click(within(sit()).getByRole("button", { name: `Ver la planta ${p1!.id}` }));
    expect(within(sit()).getByRole("button", { name: `Ver la planta ${p1!.id}` }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("img", { name: `Planta ${p1!.id}` })).toBeTruthy();
  }, 180_000);
});
