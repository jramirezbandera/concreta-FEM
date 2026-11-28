/**
 * UI2-38 · DOM: los menús que cuelgan de un botón (`MenuFlotante`) se manejan con el teclado, como un
 * botón de menú de WAI-ARIA: al abrirse el foco va dentro (a la opción marcada o a la primera), ↓ y ↑
 * recorren las opciones en ciclo saltando las deshabilitadas, Inicio y Fin van a los extremos, una
 * letra lleva a la siguiente que empieza por ella, Esc cierra y devuelve el foco al botón, y ↓ en el
 * botón abre el menú.
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MenuFlotante } from "../armazon/Disposicion.tsx";

function montar(marcada?: string) {
  render(
    <MenuFlotante
      etiqueta="Pruebas"
      boton={({ abierto, alternar, ref }) => (
        <button ref={ref} type="button" aria-haspopup="menu" aria-expanded={abierto} onClick={alternar}>
          Abrir
        </button>
      )}
    >
      {["Uno", "Dos", "Tres", "Cuatro"].map((n) => (
        <button key={n} type="button" role="menuitemradio" aria-checked={n === marcada} disabled={n === "Tres"}>
          {n}
        </button>
      ))}
    </MenuFlotante>,
  );
  return screen.getByRole("button", { name: "Abrir" });
}

const activo = () => document.activeElement?.textContent;

describe("UI2-38: menús con teclado", () => {
  it("abre con el foco en la primera; ↓ ↑ en ciclo sin la deshabilitada; Inicio, Fin y una letra", () => {
    fireEvent.click(montar());
    const menu = screen.getByRole("menu", { name: "Pruebas" });
    expect(activo()).toBe("Uno");
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(activo()).toBe("Dos");
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(activo()).toBe("Cuatro");
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(activo()).toBe("Uno");
    fireEvent.keyDown(menu, { key: "ArrowUp" });
    expect(activo()).toBe("Cuatro");
    fireEvent.keyDown(menu, { key: "Home" });
    expect(activo()).toBe("Uno");
    fireEvent.keyDown(menu, { key: "End" });
    expect(activo()).toBe("Cuatro");
    fireEvent.keyDown(menu, { key: "d" });
    expect(activo()).toBe("Dos");
  });

  it("con una opción marcada, el foco va a ella; Esc cierra y vuelve al botón", () => {
    const boton = montar("Cuatro");
    fireEvent.click(boton);
    expect(activo()).toBe("Cuatro");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(boton);
  });

  it("↓ en el botón abre el menú; usar una opción lo cierra y el foco vuelve al botón", () => {
    const boton = montar();
    boton.focus();
    fireEvent.keyDown(boton, { key: "ArrowDown" });
    expect(screen.getByRole("menu", { name: "Pruebas" })).toBeTruthy();
    expect(activo()).toBe("Uno");
    fireEvent.click(document.activeElement!);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(boton);
  });

  it("las opciones sin papel lo reciben de menuitem", () => {
    render(
      <MenuFlotante etiqueta="Sin papel" boton={({ alternar, ref }) => <button ref={ref} type="button" onClick={alternar}>Otro</button>}>
        <button type="button">Mover</button>
      </MenuFlotante>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Otro" }));
    expect(screen.getByRole("menuitem", { name: "Mover" })).toBeTruthy();
  });
});
