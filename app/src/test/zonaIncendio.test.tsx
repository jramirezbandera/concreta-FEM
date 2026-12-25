/**
 * IN-h · DOM: una zona de incendio ya dibujada, en Propiedades (nombre, resistencia, Quitar) y con sus
 * vértices en la planta, con el controlador de dibujo.
 */
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { edificioMadera } from "../../../validacion/md/modelos.ts";
import { VERSION_ESQUEMA, type Proyecto } from "../../../src/agente/proyecto.ts";
import type { Vec2 } from "../../../src/compilador/fisico.ts";
import { aplicar, type Operacion } from "../../../src/editor/operaciones.ts";
import { ContextoVisor } from "../contexto.ts";
import { ControladorDibujo } from "../dibujo/controlador.ts";
import { FichaZonasIncendio } from "../editor/FichaZonaIncendio.tsx";

const A: Vec2[] = [[-1, -1], [2, -1], [2, 6], [-1, 6]];
const inicial = (): Proyecto => ({
  esquema: VERSION_ESQUEMA,
  modelo: edificioMadera(),
  obra: { incendio: { zonas: [{ id: "Zona 1", planta: "P1", contorno: A, resistencia: 120 }, { id: "Zona 2", planta: "P1", contorno: A.map(([x, y]): Vec2 => [x + 3, y]), resistencia: 60 }] } },
});

interface Registro {
  p: Proyecto;
  elegidos: string[];
  etiquetas: string[];
}

function Montada({ reg }: { reg: Registro }) {
  const [p, setP] = useState(reg.p);
  const [elegidos, setElegidos] = useState(reg.elegidos);
  reg.p = p;
  reg.elegidos = elegidos;
  const editar = (o: Operacion, etiqueta: string) => {
    const a = aplicar(p, o);
    if (a.ok) {
      setP(a.proyecto);
      reg.etiquetas.push(etiqueta);
    }
    return a;
  };
  const visor = { proyecto: { edicion: { proyecto: p, editar } }, elegidos, setElegidos } as never;
  return <ContextoVisor.Provider value={visor}>{elegidos.length > 0 && <FichaZonasIncendio ids={elegidos} />}</ContextoVisor.Provider>;
}
const zonas = (r: Registro) => r.p.obra?.incendio?.zonas?.map((z) => `${z.id} R ${z.resistencia}`);

describe("la ficha de una zona de incendio", () => {
  it("cambia su nombre y su resistencia, y la quita", () => {
    const reg: Registro = { p: inicial(), elegidos: ["Zona 1/ZI"], etiquetas: [] };
    render(<Montada reg={reg} />);
    fireEvent.change(screen.getByLabelText("Resistencia de la zona"), { target: { value: "90" } });
    expect(zonas(reg)).toEqual(["Zona 1 R 90", "Zona 2 R 60"]);
    const nombre = screen.getByLabelText<HTMLInputElement>("Nombre de la zona");
    fireEvent.change(nombre, { target: { value: "Zona 2" } });
    fireEvent.blur(nombre);
    expect(screen.getByText(/Ya hay otra zona que se llama «Zona 2»/)).toBeTruthy();
    fireEvent.change(nombre, { target: { value: " Garaje " } });
    fireEvent.blur(nombre);
    expect(zonas(reg)).toEqual(["Garaje R 90", "Zona 2 R 60"]);
    // Sigue elegida, con su nombre nuevo
    expect(reg.elegidos).toEqual(["Garaje/ZI"]);
    expect(screen.queryByText(/Ya hay otra zona/)).toBeNull();
    fireEvent.click(screen.getByText("Quitar la zona"));
    expect(zonas(reg)).toEqual(["Zona 2 R 60"]);
    expect(reg.elegidos).toEqual([]);
    expect(reg.etiquetas).toHaveLength(3);
  });

  it("con varias, la resistencia va a todas en un paso", () => {
    const reg: Registro = { p: inicial(), elegidos: ["Zona 1/ZI", "Zona 2/ZI"], etiquetas: [] };
    render(<Montada reg={reg} />);
    expect(screen.queryByLabelText("Nombre de la zona")).toBeNull();
    fireEvent.change(screen.getByLabelText("Resistencia de la zona"), { target: { value: "30" } });
    expect(zonas(reg)).toEqual(["Zona 1 R 30", "Zona 2 R 30"]);
    fireEvent.click(screen.getByText("Quitar las 2"));
    expect(reg.p.obra?.incendio).toBeUndefined();
    expect(reg.etiquetas).toHaveLength(2);
  });
});

it("con Elegir, un clic en un vértice de la zona elegida lo coge y el siguiente lo deja", () => {
  let p = inicial();
  const ctrl = new ControladorDibujo();
  const hechos: string[] = [];
  ctrl.aplicar = (h) => {
    const a = aplicar(p, h.operacion);
    if (!a.ok) return a.errores.map((x) => x.mensaje).join(" ");
    p = a.proyecto;
    hechos.push(h.etiqueta);
    ctrl.obra = p.obra;
    ctrl.ponerModelo(p.modelo);
    return null;
  };
  ctrl.ponerModelo(p.modelo);
  ctrl.obra = p.obra;
  ctrl.ponerElegidos(["Zona 1/ZI"]);
  const vista = ctrl.adaptador("P1", { cotas: true });
  const clic = (q: Vec2) => {
    vista.pasar(q, 0.2, false, [100, 100]);
    return vista.clic(q, 0.2, false, false);
  };
  expect(vista.agarrar!([-1, -1], 0.2)).toBe(true);
  expect(ctrl.instantanea().asa).toMatch(/^Un vértice de la zona «Zona 1»/);
  clic([-3, -2.5]);
  expect(p.obra!.incendio!.zonas![0]!.contorno).toEqual([[-3, -2.5], A[1], A[2], A[3]]);
  expect(hechos).toEqual(["Mover un vértice de la zona de incendio «Zona 1»"]);
  // Las asas van con la zona ya movida, aunque el modelo sea el mismo
  expect(vista.agarrar!([-3, -2.5], 0.2)).toBe(true);
  clic([-1, -1]);
  expect(p.obra!.incendio!.zonas![0]!.contorno).toEqual(A);
});
