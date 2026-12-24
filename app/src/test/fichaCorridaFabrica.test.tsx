/** FA3: la zapata corrida de un muro de fábrica en Propiedades: sin reparto uniforme y con sus vigas centradoras. */
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { conFabrica } from "../../../validacion/fa/variantes.ts";
import type { Proyecto } from "../../../src/agente/proyecto.ts";
import { aplicar, type Operacion } from "../../../src/editor/operaciones.ts";
import { ContextoVisor } from "../contexto.ts";
import { FichaCorrida } from "../editor/FichaCorrida.tsx";
import type { ProyectoAbierto } from "../sesion/useProyecto.ts";

it("en una medianera pide centradoras, deja ponerlas y las quita si el lindero cambia de lado", () => {
  let fin = {
    esquema: "concreta-fem/proyecto@1",
    modelo: conFabrica("extremo", 0.24, { pieza: "perforado", fk: 4 }),
    armado: { zapatasCorridas: { M: {} } },
  } as Proyecto;
  const ver = () => {
    const editar = (op: Operacion) => {
      const r = aplicar(fin, op);
      if (r.ok) fin = r.proyecto;
      return r.ok ? { ok: true } : { ok: false, errores: r.errores };
    };
    return (
      <ContextoVisor.Provider value={{ proyecto: { edicion: { proyecto: fin, editar } } as unknown as ProyectoAbierto, setElegidos: () => {} } as never}>
        <FichaCorrida id="M/ZK" />
      </ContextoVisor.Provider>
    );
  };
  const { rerender } = render(ver());
  const hacer = (f: () => void) => {
    f();
    rerender(ver());
  };
  expect(screen.queryByLabelText("Viga centradora")).toBeNull();
  // El muro sube según Y: el edificio queda a su derecha
  hacer(() => fireEvent.click(screen.getByText("Cara izquierda")));
  expect(document.querySelector(".msj.warn")?.textContent).toMatch(/es de fábrica/);
  expect(screen.queryByText("Uniforme")).toBeNull();
  const opciones = [...(screen.getByLabelText("Viga centradora") as HTMLSelectElement).options].map((o) => o.value);
  expect(opciones.slice(0, 4)).toEqual(["", "P5-0", "P5-10", "P5-5"].sort((a, b) => a.localeCompare(b, "es", { numeric: true })));
  hacer(() => fireEvent.change(screen.getByLabelText("Viga centradora"), { target: { value: "P5-5" } }));
  hacer(() => fireEvent.change(screen.getByLabelText("Otra viga centradora"), { target: { value: "P5-0" } }));
  expect(fin.armado!.zapatasCorridas!.M).toEqual({ lindero: "izquierda", centradoras: { "P5-0": {}, "P5-5": {} } });
  expect(document.querySelector(".msj.warn")).toBeNull();
  hacer(() => fireEvent.click(screen.getByLabelText("Quitar la centradora a P5-0")));
  expect(Object.keys(fin.armado!.zapatasCorridas!.M!.centradoras!)).toEqual(["P5-5"]);
  hacer(() => fireEvent.click(screen.getByText("Cara derecha")));
  expect(fin.armado!.zapatasCorridas!.M).toEqual({ lindero: "derecha" });
});
