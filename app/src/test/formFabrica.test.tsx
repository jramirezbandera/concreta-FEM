/** FA2: los datos de un muro de fábrica que se escriben en Comprobación (`armado.fabrica.<muro>`). */
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { conFabrica } from "../../../validacion/fa/variantes.ts";
import type { Proyecto } from "../../../src/agente/proyecto.ts";
import { aplicar, type Operacion } from "../../../src/editor/operaciones.ts";
import { ContextoVisor } from "../contexto.ts";
import { FormFabrica } from "../editor/FormFabrica.tsx";
import type { ProyectoAbierto } from "../sesion/useProyecto.ts";

it("la entrega y si da al interior se guardan, y vacía vuelve a la de por defecto", () => {
  let fin = { esquema: "concreta-fem/proyecto@1", modelo: conFabrica("extremo", 0.24, { pieza: "perforado", fk: 4 }) } as Proyecto;
  const ver = () => {
    const editar = (op: Operacion) => {
      const r = aplicar(fin, op);
      if (r.ok) fin = r.proyecto;
      return r.ok ? { ok: true } : { ok: false, errores: r.errores };
    };
    return (
      <ContextoVisor.Provider value={{ proyecto: { edicion: { proyecto: fin, editar } } as unknown as ProyectoAbierto } as never}>
        <FormFabrica muro="M" />
      </ContextoVisor.Provider>
    );
  };
  const { rerender } = render(ver());
  const campo = () => screen.getByLabelText("Entrega de forjados y vigas");
  const poner = (v: string) => {
    fireEvent.change(campo(), { target: { value: v } });
    fireEvent.blur(campo());
    rerender(ver());
  };
  poner("160");
  expect(fin.armado?.fabrica).toEqual({ M: { entrega: 160 } });
  fireEvent.click(screen.getByLabelText("Da al interior del edificio"));
  rerender(ver());
  expect(fin.armado?.fabrica).toEqual({ M: { entrega: 160, interior: true } });
  // Más que el muro: se dice y no se guarda
  poner("300");
  expect(document.querySelector(".msj.fail")?.textContent).toMatch(/no puede pasar del espesor/);
  expect(fin.armado?.fabrica?.M?.entrega).toBe(160);
  poner("");
  expect(fin.armado?.fabrica).toEqual({ M: { interior: true } });
  fireEvent.click(screen.getByLabelText("Da al interior del edificio"));
  expect(fin.armado?.fabrica).toBeUndefined();
});
