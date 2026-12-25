/** El panel de la herramienta «Fábrica» (`docs/fem3d/fabrica.md` §14). */
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { expect, it } from "vitest";
import { proyectoNuevo } from "../../../src/editor/plantilla.ts";
import { fabricaEfectiva, type PlantillaMuroFabrica } from "../../../src/editor/dibujo/muroFabrica.ts";
import { PlantillaMuroFabricaForm } from "../dibujo/PlantillaMuroFabrica.tsx";

it("se elige la pieza, el espesor y el mortero, con su fk a la vista, y a qué da", () => {
  const m = proyectoNuevo("x").modelo;
  let t: PlantillaMuroFabrica = {};
  function Panel() {
    const [dado, poner] = useState<PlantillaMuroFabrica>({});
    t = fabricaEfectiva(m, dado);
    return <PlantillaMuroFabricaForm modelo={m} planta={m.plantas[0]!.id} t={t} poner={(c) => poner({ ...dado, ...c })} />;
  }
  render(<Panel />);
  expect(t).toMatchObject({ pieza: "perforado", fb: 10, fm: 5, espesor: 0.24 });
  expect(screen.getByText("fk 4 N/mm²")).toBeTruthy();
  expect(screen.getByText(/no cuenta para el viento ni para el sismo/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "½ pie" }));
  expect(t.espesor).toBe(0.115);
  // Al cambiar de pieza, un espesor y un mortero que esa pieza tiene
  fireEvent.change(screen.getByLabelText("Pieza"), { target: { value: "bloque-aligerado" } });
  expect(t).toMatchObject({ pieza: "bloque-aligerado", espesor: 0.14 });
  fireEvent.click(screen.getByRole("radio", { name: "Interior" }));
  expect(t.interior).toBe(true);
  fireEvent.click(screen.getByRole("radio", { name: "Sobre otra pieza" }));
  expect(t.apeado).toBe(true);
});
