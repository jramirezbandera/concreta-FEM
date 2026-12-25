/** La marca del foco sale al moverse con el teclado y se va al volver al ratón (`componentes/foco.ts`). */
import { fireEvent } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";
import { vigilarFoco } from "../componentes/foco.ts";

const conMarca = () => document.documentElement.dataset.teclado !== undefined;
let dejar = () => {};
beforeEach(() => {
  document.body.innerHTML = '<button id="b">Planta</button><div role="menu"><button id="m">Alzado</button></div>';
  dejar = vigilarFoco();
});
afterEach(() => dejar());

it("ni el ratón, ni un atajo, ni una flecha suelta la ponen; Tab sí, y un clic la quita", () => {
  const b = document.getElementById("b")!;
  b.focus();
  fireEvent.pointerDown(b);
  for (const o of [{ key: "Escape" }, { key: "z", ctrlKey: true }, { key: "f" }, { key: "ArrowDown" }, { key: "Tab", altKey: true }]) fireEvent.keyDown(b, o);
  expect(conMarca()).toBe(false);
  fireEvent.keyDown(b, { key: "Tab" });
  expect(conMarca()).toBe(true);
  fireEvent.pointerDown(b);
  expect(conMarca()).toBe(false);
});

it("dentro de un menú, las flechas también la ponen: hay que ver en qué opción se está", () => {
  const m = document.getElementById("m")!;
  m.focus();
  fireEvent.keyDown(m, { key: "ArrowDown" });
  expect(conMarca()).toBe(true);
});
