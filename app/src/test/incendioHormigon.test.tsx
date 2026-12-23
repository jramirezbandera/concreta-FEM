/** Fase IN2 · DOM: los datos de incendio de una losa, un muro y un pilar de hormigón, desde su formulario. */
import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { edificioHormigon } from "../../../validacion/incendio/modelos.ts";
import { VERSION_ESQUEMA, type Proyecto } from "../../../src/agente/proyecto.ts";
import { aplicar, type Operacion } from "../../../src/editor/operaciones.ts";
import { ContextoVisor } from "../contexto.ts";
import { FormIncendio } from "../editor/FormMadera.tsx";
import type { ProyectoAbierto } from "../sesion/useProyecto.ts";

let ultimo: Proyecto;
function Montar({ pieza }: { pieza: string }) {
  const [p, setP] = useState<Proyecto>({ esquema: VERSION_ESQUEMA, modelo: edificioHormigon() });
  ultimo = p;
  const proyecto = {
    edicion: {
      proyecto: p,
      editar: (op: Operacion) => {
        const r = aplicar(p, op);
        if (r.ok) setP(r.proyecto);
        return r.ok ? { ok: true } : { ok: false, errores: r.errores };
      },
    },
  } as unknown as ProyectoAbierto;
  return (
    <ContextoVisor.Provider value={{ proyecto } as never}>
      <FormIncendio pieza={pieza} />
    </ContextoVisor.Provider>
  );
}
const aplicarBoton = () => fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));

it("una losa: su relación de luces y su mortero, sin caras", () => {
  render(<Montar pieza="L1" />);
  expect(screen.queryByLabelText("Caras expuestas al fuego")).toBeNull();
  fireEvent.change(screen.getByLabelText("Relación de luces de la losa"), { target: { value: "1,4" } });
  fireEvent.change(screen.getByLabelText("Revestimiento de la pieza"), { target: { value: "guarnecido" } });
  fireEvent.change(screen.getByLabelText("Espesor, Revestimiento de la pieza"), { target: { value: "15" } });
  aplicarBoton();
  expect(ultimo.armado!.incendio).toEqual({ L1: { relacionLuces: 1.4, proteccion: { tipo: "guarnecido", espesor: 15 } } });
  fireEvent.change(screen.getByLabelText("Relación de luces de la losa"), { target: { value: "3" } });
  aplicarBoton();
  expect(screen.getByText(/entre 1 y 2/)).toBeTruthy();
});

it("un muro: las dos caras o una", () => {
  render(<Montar pieza="M1" />);
  const caras = screen.getByLabelText("Caras expuestas al fuego");
  expect(within(caras).getAllByRole("option").map((o) => o.textContent)).toEqual(["Automáticas", "Las dos", "Sólo la izquierda", "Sólo la derecha"]);
  fireEvent.change(caras, { target: { value: "derecha" } });
  aplicarBoton();
  expect(ultimo.armado!.incendio).toEqual({ M1: { caras: ["derecha"] } });
});

it("un producto para el acero: su d/λp, en cajón y con su nombre", () => {
  render(<Montar pieza="V1" />);
  fireEvent.change(screen.getByLabelText("Revestimiento de la pieza"), { target: { value: "aislamiento" } });
  aplicarBoton();
  expect(screen.getByText(/Falta el coeficiente de aislamiento/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Coeficiente d/λp, Revestimiento de la pieza"), { target: { value: "0,15" } });
  fireEvent.change(screen.getByLabelText("Cómo va, Revestimiento de la pieza"), { target: { value: "cajon" } });
  fireEvent.change(screen.getByLabelText("Producto, Revestimiento de la pieza"), { target: { value: "Silicato" } });
  aplicarBoton();
  expect(ultimo.armado!.incendio).toEqual({ V1: { proteccion: { tipo: "aislamiento", dLambda: 0.15, forma: "cajon", producto: "Silicato" } } });
});
