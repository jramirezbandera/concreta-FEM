/**
 * «Aguas» en Propiedades de un forjado (`docs/fem3d/losas-inclinadas.md` §21): se ve cómo quedaría sin
 * escribir nada, «Partir» lo hace en un paso y deja elegidos los faldones, y con ellos elegidos la
 * pendiente se cambia en todos a la vez.
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import type { Proyecto } from "../../../src/agente/proyecto.ts";
import { aplicar, type Operacion } from "../../../src/editor/operaciones.ts";
import { proyectoNuevo } from "../../../src/editor/plantilla.ts";
import { ContextoVisor } from "../contexto.ts";
import { FormularioObjeto, FormularioVarios } from "../editor/Formulario.tsx";

function montar() {
  const p0 = proyectoNuevo("aguas");
  const inicial: Proyecto = { ...p0, modelo: { ...p0.modelo, losas: [{ id: "L1", planta: "N1", espesor: 0.25, material: "HA-30", contorno: [[0, 0], [12, 0], [12, 8], [0, 8]] }] } };
  const actual = { p: inicial, pasos: 0, elegidos: ["L1"] };
  function Prueba() {
    const [p, setP] = useState(inicial);
    const [elegidos, setElegidos] = useState(["L1"]);
    actual.elegidos = elegidos;
    const editar = (o: Operacion) => {
      const r = aplicar(p, o);
      if (!r.ok) return { ok: false as const, errores: r.errores };
      actual.p = r.proyecto;
      actual.pasos++;
      setP(r.proyecto);
      return { ok: true as const };
    };
    const visor = { proyecto: { edicion: { proyecto: p, editar } }, planta: null, setPlanta() {}, seleccion: elegidos[0], setSeleccion() {}, elegidos, setElegidos, espacio: "modelo", modo: null, irA() {}, tablaPedida: null, pedirTabla() {} };
    return <ContextoVisor.Provider value={visor as never}>{elegidos.length > 1 ? <FormularioVarios ids={elegidos} tabla="forjados" /> : <FormularioObjeto id={elegidos[0]!} tabla="forjados" />}</ContextoVisor.Provider>;
  }
  render(<Prueba />);
  return actual;
}
const radio = (name: string) => screen.getByRole("radio", { name, hidden: true });
const boton = (name: RegExp) => screen.getByRole("button", { name, hidden: true });
const lados = () => screen.getAllByRole("button", { name: /^Lado de/, hidden: true });
const valor = (nombre: string) => (screen.getByLabelText(nombre) as HTMLInputElement).value;
const escribir = (nombre: string, v: string) => {
  const e = screen.getByLabelText(nombre);
  fireEvent.change(e, { target: { value: v } });
  fireEvent.keyDown(e, { key: "Enter" });
};

describe("Aguas", () => {
  it("a dos aguas, con la cumbrera a lo largo; y después, la pendiente de los dos a la vez", () => {
    const a = montar();
    fireEvent.click(radio("Aguas"));
    expect(a.pasos).toBe(0);
    expect([valor("Pendiente"), valor("Cumbrera"), valor("Del alero")]).toEqual(["30", "1,2", "4"]);
    escribir("Cumbrera", "2");
    expect(valor("Pendiente")).toBe("50");
    fireEvent.click(boton(/^Partir en 2 faldones/));
    expect(a.pasos).toBe(1);
    expect(a.elegidos).toEqual(["L1", "L2"]);
    // La viga de la cumbrera
    expect(a.p.modelo.vigas).toHaveLength(1);
    expect([valor("Pendiente"), valor("Aleros"), valor("Cumbrera")]).toEqual(["50", "0", "2"]);
    escribir("Pendiente", "25");
    expect(a.p.modelo.losas!.map((l) => Math.max(...l.plano!.map((q) => q.dz ?? 0)))).toEqual([1, 1]);
  });

  it("un faldón por lado, y un clic deja un lado de hastial", () => {
    const a = montar();
    fireEvent.click(radio("Aguas"));
    fireEvent.click(radio("Un faldón por lado"));
    expect(boton(/^Partir en 4 faldones/)).toBeTruthy();
    fireEvent.click(lados()[3]!);
    fireEvent.click(screen.getByLabelText(/^Con vigas/));
    fireEvent.click(boton(/^Partir en 3 faldones/));
    expect(a.elegidos).toEqual(["L1", "L2", "L3"]);
    expect(a.p.modelo.vigas ?? []).toHaveLength(0);
  });
});
