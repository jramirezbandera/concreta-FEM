/** «Paños», la herramienta de las cubiertas sin forjado (`viento-cubiertas.md` §11): cuándo hay una, y sus dos pasos hasta que no falta nada. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ModeloFisico } from "../../../src/compilador/fisico.ts";
import { estadoCubierta } from "../../../src/editor/fachadas.ts";
import { dosAguas } from "../../../src/pruebas/cubiertasViento.ts";
import { aplicar } from "../../../src/editor/operaciones.ts";
import { PlantillaCubierta, type PasoCubierta } from "../dibujo/PlantillaCubierta.tsx";

afterEach(cleanup);

const APP = join(import.meta.dirname, "../../../validacion/ejemplos/app");
const proyecto = (n: string) => JSON.parse(readFileSync(join(APP, `${n}.json`), "utf8"));
const sinCubierta = (m: ModeloFisico): ModeloFisico => {
  const { faldones: _f, fachadas: _g, ...r } = m;
  return { ...r, cargas: (r.cargas ?? []).filter((c) => !(c.tipo === "superficie" && c.faldon)) };
};

describe("estadoCubierta", () => {
  it.each(["viviendas", "vivienda", "edificio", "nucleo", "muestrario", "1022", "madera"])("%s: con forjados, también inclinados o de viguetas, no hay cubierta ligera", (n) => {
    expect(estadoCubierta(proyecto(n).modelo)).toBeNull();
  });
  it("una cubierta de pares sí, y sin sus faldones se ven los que faltan", () => {
    const m = dosAguas();
    expect(estadoCubierta(m)!.faldones).toEqual({ hay: m.faldones!.length, faltan: 0 });
    expect(estadoCubierta(sinCubierta(m))).toEqual({ faldones: { hay: 0, faltan: m.faldones!.length }, fachadas: { hay: 0, faltan: 0 } });
  });
});

describe("la plantilla", () => {
  it("de los faldones a las fachadas, hasta que no falta ninguna", () => {
    let p = { ...proyecto("madera"), modelo: sinCubierta(dosAguas()) };
    let paso: PasoCubierta = "faldon";
    const { rerender } = render(<i />);
    const pintar = () =>
      rerender(
        <PlantillaCubierta
          paso={paso}
          ir={(x) => void (paso = x)}
          modelo={p.modelo}
          editar={(op) => {
            const r = aplicar(p, op);
            if (!r.ok) throw new Error(JSON.stringify(r));
            p = r.proyecto;
          }}
        />,
      );
    pintar();
    expect(screen.getByText(/sin forjado: las de la cubierta/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Crear/ }));
    pintar();
    expect(p.modelo.faldones.length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Seguir con las fachadas" }));
    expect(paso).toBe("fachada");
    pintar();
    fireEvent.click(screen.getByRole("button", { name: /^Crear/ }));
    pintar();
    expect(screen.getByText("No falta ninguna.")).toBeTruthy();
    expect(estadoCubierta(p.modelo)!.fachadas.faltan).toBe(0);
  });
});
