/**
 * VS4 · DOM: la ficha «Viento y sismo» con el emplazamiento común (de la prueba de uso del
 * 2026-11-07): la provincia da la zona eólica del viento y el municipio, ab y K del sismo; un fichero
 * de antes (el municipio en el sismo, la altitud en el viento) pasa al emplazamiento al aplicar sin
 * cambiar lo que se calcula; cada campo lleva su ayuda, en su nombre.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { leerProyecto, type Proyecto } from "../../../src/agente/proyecto.ts";
import type { AccionesEdificio } from "../../../src/compilador/fisico.ts";
import type { Operacion } from "../../../src/editor/operaciones.ts";
import { ContextoVisor } from "../contexto.ts";
import { FichaAcciones } from "../editor/FichaAcciones.tsx";

const RAIZ = join(__dirname, "..", "..", "..");
const leido = leerProyecto(readFileSync(join(RAIZ, "ejemplos", "muestrario", "proyecto.json"), "utf8"));
if (!leido.valido) throw new Error("muestrario no válido");
const base = leido.proyecto;

function montar(acciones: AccionesEdificio | undefined, pestana: "viento" | "nieve" | "sismo" = "viento") {
  const proyecto: Proyecto = { ...base, modelo: { ...base.modelo, acciones } };
  const editar = vi.fn((_o: Operacion, _e: string) => ({ ok: true as const }));
  const onCerrar = vi.fn();
  const visor = { proyecto: { edicion: { proyecto, editar }, cliente: null }, planta: "PL1", setPlanta() {}, seleccion: undefined, setSeleccion() {}, elegidos: [], setElegidos() {}, espacio: "cargas", modo: null, irA() {}, tablaPedida: null, pedirTabla() {} };
  render(
    <ContextoVisor.Provider value={visor as never}>
      <FichaAcciones pestana={pestana} onCerrar={onCerrar} />
    </ContextoVisor.Provider>,
  );
  const escrito = () => (editar.mock.calls.at(-1)![0] as unknown as { acciones: AccionesEdificio | null }).acciones;
  return { editar, escrito, onCerrar };
}

const irA = (parte: string) => fireEvent.click(screen.getByRole("tab", { name: parte }));
const aplicar = () => fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));

describe("VS4: el emplazamiento común en la ficha «Viento y sismo»", () => {
  it("un fichero de antes: el municipio del sismo y la altitud del viento pasan al emplazamiento", () => {
    const { escrito } = montar({ viento: { zona: "A", aspereza: "IV", altitud: 50 }, sismo: { ine: "29008", municipio: "Alhaurín el Grande", terreno: "II", mu: 2 } });
    irA("Emplazamiento");
    expect(screen.getByText("Alhaurín el Grande", { selector: "b" })).toBeTruthy();
    expect((screen.getByLabelText("Provincia") as HTMLSelectElement).value).toBe("29");
    expect((screen.getByLabelText("Altitud") as HTMLInputElement).value).toBe("50");
    expect(screen.getByText(/ab = 0,08 g · K = 1,0/)).toBeTruthy();
    aplicar();
    // La zona A es la de Málaga: queda como «la de la provincia», sin escribirla
    expect(escrito()).toEqual({
      emplazamiento: { ine: "29008", municipio: "Alhaurín el Grande", altitud: 50 },
      viento: { aspereza: "IV" },
      sismo: { terreno: "II", mu: 2 },
    });
  });

  it("recién abierta, sin tocar, no tiene nada sin aplicar (la zona escrita que es la de la provincia y el orden de las claves no cuentan)", () => {
    montar({ emplazamiento: { ine: "29008", municipio: "Alhaurín el Grande", altitud: 240 }, viento: { zona: "A", aspereza: "III" }, sismo: { terreno: "II", mu: 2 } });
    expect(screen.queryByText(/pulse «Aplicar» para ver lo de estos datos/)).toBeNull();
  });

  it("la provincia da la zona eólica; forzada, se escribe", () => {
    const { escrito } = montar(undefined);
    irA("Emplazamiento");
    fireEvent.change(screen.getByLabelText("Provincia"), { target: { value: "11" } });
    expect(screen.getByText(/C · qb = 0,52 kN\/m²/)).toBeTruthy();
    irA("Viento");
    fireEvent.click(screen.getByRole("checkbox", { name: /Viento del programa/ }));
    expect((screen.getByLabelText(/Zona eólica/, { selector: "select" }) as HTMLSelectElement).selectedOptions[0]!.textContent).toMatch(/La de la provincia: C/);
    aplicar();
    expect(escrito()).toEqual({ emplazamiento: { provincia: "11" }, viento: { aspereza: "IV" } });
    fireEvent.change(screen.getByLabelText(/Zona eólica/, { selector: "select" }), { target: { value: "B" } });
    expect(screen.getByText("la de Cádiz es C")).toBeTruthy();
    aplicar();
    expect(escrito()).toEqual({ emplazamiento: { provincia: "11" }, viento: { aspereza: "IV", zona: "B" } });
  });

  it("sin provincia ni zona, el viento no se aplica y lo dice", () => {
    const { editar } = montar(undefined);
    fireEvent.click(screen.getByRole("checkbox", { name: /Viento del programa/ }));
    expect(screen.getByText(/El viento necesita la provincia del emplazamiento/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Aplicar" }) as HTMLButtonElement).disabled).toBe(true);
    expect(editar).not.toHaveBeenCalled();
  });

  it("el buscador: los de la provincia primero, los de otras detrás; elegir uno fija la provincia", () => {
    const { escrito } = montar(undefined, "sismo");
    irA("Emplazamiento");
    fireEvent.change(screen.getByLabelText("Provincia"), { target: { value: "18" } });
    fireEvent.change(screen.getByLabelText("Buscar municipio"), { target: { value: "alhaur" } });
    expect(screen.getByText("En otras provincias")).toBeTruthy();
    const lista = screen.getByRole("listbox", { name: "Municipios del Anejo 1" });
    fireEvent.click(within(lista).getByRole("option", { name: /Alhaurín el Grande/ }));
    expect((screen.getByLabelText("Provincia") as HTMLSelectElement).value).toBe("29");
    irA("Sismo");
    fireEvent.click(screen.getByRole("checkbox", { name: /Sismo \(NCSE-02\)/ }));
    aplicar();
    expect(escrito()).toEqual({ emplazamiento: { ine: "29008", municipio: "Alhaurín el Grande" }, sismo: { terreno: "II", mu: 2 } });
  });

  it("las escaleras, sólo si se marcan", () => {
    const { escrito } = montar({ emplazamiento: { ine: "29008", municipio: "Alhaurín el Grande" }, sismo: { terreno: "II", mu: 2 } }, "sismo");
    const casilla = screen.getByLabelText<HTMLInputElement>(/Tener en cuenta las escaleras/);
    expect(casilla.checked).toBe(false);
    fireEvent.click(casilla);
    fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));
    expect(escrito()!.sismo).toEqual({ terreno: "II", mu: 2, escaleras: true });
  });

  it("UI2-38: el buscador con el teclado: ↓ y ↑ recorren la lista e Intro elige", () => {
    montar(undefined, "sismo");
    irA("Emplazamiento");
    fireEvent.change(screen.getByLabelText("Provincia"), { target: { value: "29" } });
    const caja = screen.getByRole("combobox", { name: "Buscar municipio" });
    fireEvent.change(caja, { target: { value: "alhaur" } });
    const opciones = within(screen.getByRole("listbox", { name: "Municipios del Anejo 1" })).getAllByRole("option");
    expect(opciones.length).toBeGreaterThan(1);
    expect(opciones[0]!.getAttribute("aria-selected")).toBe("true");
    expect(caja.getAttribute("aria-activedescendant")).toBe(opciones[0]!.id);
    fireEvent.keyDown(caja, { key: "ArrowDown" });
    expect(opciones[1]!.getAttribute("aria-selected")).toBe("true");
    expect(opciones[0]!.getAttribute("aria-selected")).toBe("false");
    fireEvent.keyDown(caja, { key: "ArrowUp" });
    fireEvent.keyDown(caja, { key: "ArrowUp" });
    expect(opciones.at(-1)!.getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(caja, { key: "ArrowDown" });
    const nombre = opciones[0]!.textContent!.split(" (")[0]!;
    fireEvent.keyDown(caja, { key: "Enter" });
    expect(screen.queryByRole("listbox", { name: "Municipios del Anejo 1" })).toBeNull();
    expect(screen.getByText(nombre, { selector: "b" })).toBeTruthy();
  });

  it("un municipio que no figura, sólo con su nombre: el sismo pide ab y K", () => {
    const { escrito } = montar(undefined, "sismo");
    irA("Emplazamiento");
    fireEvent.change(screen.getByLabelText("Provincia"), { target: { value: "29" } });
    fireEvent.change(screen.getByLabelText("Buscar municipio"), { target: { value: "Pueblo inventado" } });
    fireEvent.click(screen.getByRole("button", { name: /Guardarlo sólo con su nombre/ }));
    expect(screen.getByText(/no figura en el Anejo 1$/)).toBeTruthy();
    irA("Sismo");
    fireEvent.click(screen.getByRole("checkbox", { name: /Sismo \(NCSE-02\)/ }));
    fireEvent.change(screen.getByLabelText(/ab escrita/), { target: { value: "0,05" } });
    expect(screen.getByText(/hace falta también K/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/K escrito/), { target: { value: "1" } });
    aplicar();
    expect(escrito()).toEqual({ emplazamiento: { provincia: "29", municipio: "Pueblo inventado" }, sismo: { ab: 0.05, K: 1, terreno: "II", mu: 2 } });
  });

  it("cada campo lleva su ayuda, en su nombre (UI2-12: sin un «?» aparte)", () => {
    montar({ emplazamiento: { provincia: "29" }, viento: { aspereza: "IV" }, sismo: { terreno: "II", mu: 2 } });
    const ayudas = () => document.querySelectorAll(".dialogo .campo-ayuda").length;
    expect(screen.queryAllByRole("button", { name: "Ayuda" })).toHaveLength(0);
    // Viento (4) y emplazamiento (3), cada uno en su parte del índice
    expect(ayudas()).toBe(4);
    irA("Emplazamiento");
    expect(ayudas()).toBe(3);
    fireEvent.click(screen.getByRole("tab", { name: "Sismo" }));
    // Sismo (11, con la nieve y las escaleras)
    expect(ayudas()).toBe(11);
    fireEvent.click(screen.getByRole("tab", { name: "Nieve" }));
    // Nieve (3) y el caso de nieve
    expect(ayudas()).toBe(4);
  });
});

describe("la pestaña «Nieve»: sk del emplazamiento y el caso de nieve", () => {
  it("en la capital, la tabla 3.8; a más de 1 000 m, el caso con su ψ; la exposición se escribe", () => {
    // Ávila no figura en el Anejo 1: va sólo con su nombre; es la capital (tabla 3.8: 1,0 a 1 130 m)
    const { editar, escrito } = montar({ emplazamiento: { provincia: "05", municipio: "Ávila", altitud: 1130 } }, "nieve");
    expect((screen.getByLabelText(/sk, de dónde sale/) as HTMLSelectElement).selectedOptions[0]!.textContent).toMatch(/Tabla 3\.8: la obra está en la capital/);
    // sk y qn = μ·sk con μ = 1
    expect(screen.getAllByText("1,00 kN/m²", { selector: "dd" })).toHaveLength(2);
    expect(screen.getByText("más de 1 000 m", { selector: "dd" })).toBeTruthy();
    expect(screen.getByText(/hielo pn = 3·μ²·sk/)).toBeTruthy();
    // El muestrario tiene S con el ψ de hasta 1 000 m
    expect(screen.getByText("S lleva el ψ de la otra altitud.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cambiarle el ψ" }));
    expect(editar.mock.calls[0]![0]).toMatchObject({ op: "cambiar", coleccion: "casos", id: "S", objeto: { id: "S", accion: { tipo: "S", psi: "nieve-mas-de-1000", duracion: "media" } } });
    fireEvent.change(screen.getByLabelText(/Exposición/), { target: { value: "expuesta" } });
    expect(screen.getByText("1,20 kN/m²", { selector: "dd" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/sk, de dónde sale/), { target: { value: "e2" } });
    // Ávila es zona 3: a 1 130 m, entre 1 000 (0,7) y 1 200 (1,1) → 0,96
    expect(screen.getByText("0,96 kN/m²", { selector: "dd" })).toBeTruthy();
    aplicar();
    expect(escrito()).toEqual({ emplazamiento: { provincia: "05", municipio: "Ávila", altitud: 1130 }, nieve: { capital: false, exposicion: "expuesta" } });
  });

  it("sin altitud, dice qué falta", () => {
    montar({ emplazamiento: { provincia: "29" } }, "nieve");
    expect(screen.getByText(/Falta la altitud del emplazamiento/)).toBeTruthy();
    expect(screen.getByText(/Con la altitud del emplazamiento se sabe qué ψ lleva/)).toBeTruthy();
  });
});
