/**
 * «Cota y pendiente» de un forjado en Propiedades (`docs/fem3d/losas-inclinadas.md` §20): se inclina con un
 * clic en su lado bajo, sin escribir coordenadas; después, las alturas y la pendiente van juntas; una
 * rampa baja a la planta de debajo; y con otro faldón a otra altura se ofrece igualarla. Lo escrito llega al
 * proyecto por el camino de siempre: aquí se aplica de verdad y se vuelve a pintar.
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import type { Proyecto } from "../../../src/agente/proyecto.ts";
import type { Losa, ModeloFisico } from "../../../src/compilador/fisico.ts";
import { aplicar, type Operacion } from "../../../src/editor/operaciones.ts";
import { proyectoNuevo } from "../../../src/editor/plantilla.ts";
import { ContextoVisor } from "../contexto.ts";
import { FormularioObjeto } from "../editor/Formulario.tsx";

const LOSAS: Losa[] = [
  { id: "A", planta: "N1", espesor: 0.25, material: "HA-30", contorno: [[0, 0], [6, 0], [6, 8], [0, 8]] },
  { id: "B", planta: "N1", espesor: 0.25, material: "HA-30", contorno: [[6, 0], [11, 0], [11, 8], [6, 8]] },
];

function montar(id: string, losas: Losa[] = LOSAS, panos?: ModeloFisico["panos"]) {
  const p0 = proyectoNuevo("pendiente");
  const inicial: Proyecto = { ...p0, modelo: { ...p0.modelo, losas, ...(panos ? { panos, secciones: [{ id: "T70", material: "HA-30", forma: "T", bf: 0.7, hf: 0.05, bw: 0.12, h: 0.3 }] } : {}) } };
  const actual = { p: inicial, pasos: 0 };
  function Prueba() {
    const [p, setP] = useState(inicial);
    const editar = (o: Operacion) => {
      const r = aplicar(p, o);
      if (!r.ok) return { ok: false as const, errores: r.errores };
      actual.p = r.proyecto;
      actual.pasos++;
      setP(r.proyecto);
      return { ok: true as const };
    };
    const visor = { proyecto: { edicion: { proyecto: p, editar } }, planta: null, setPlanta() {}, seleccion: id, setSeleccion() {}, elegidos: [id], setElegidos() {}, espacio: "modelo", modo: null, irA() {}, tablaPedida: null, pedirTabla() {} };
    return (
      <ContextoVisor.Provider value={visor as never}>
        <FormularioObjeto id={id} tabla="forjados" />
      </ContextoVisor.Provider>
    );
  }
  render(<Prueba />);
  return { actual, losa: () => actual.p.modelo.losas!.find((l) => l.id === id)! };
}
const modo = (name: string) => screen.getByRole("radio", { name, hidden: true });
const lados = () => screen.getAllByRole("button", { name: /^Lado de/, hidden: true });
const escribir = (nombre: string, v: string) => {
  const e = screen.getByLabelText(nombre);
  fireEvent.change(e, { target: { value: v } });
  fireEvent.keyDown(e, { key: "Enter" });
};
const valor = (nombre: string) => (screen.getByLabelText(nombre) as HTMLInputElement).value;

describe("Cota y pendiente", () => {
  it("«Inclinado» pide el lado bajo; un clic lo inclina, y las alturas y la pendiente van juntas", () => {
    const { losa, actual } = montar("A");
    expect(screen.queryByLabelText("Puntos del plano")).toBeNull();
    fireEvent.click(modo("Inclinado"));
    // Aún no se ha escrito nada: falta el lado
    expect(actual.pasos).toBe(0);
    expect(screen.getByTestId("pendiente-forjado").textContent).toContain("Haga clic en el lado que queda abajo.");
    fireEvent.click(lados()[3]!);
    expect(losa().plano).toEqual([{ x: 0, y: 8 }, { x: 6, y: 8, dz: 1.8 }]);
    expect([valor("Lado bajo"), valor("Lado alto"), valor("Pendiente")]).toEqual(["0", "1,8", "30"]);
    expect(screen.getByText("Cota y pendiente").getAttribute("data-valor")).toBe("inclinado al 30 %");
    escribir("Lado alto", "1,5");
    expect(valor("Pendiente")).toBe("25");
    escribir("Pendiente", "20");
    expect(valor("Lado alto")).toBe("1,2");
    // Subir el lado bajo sube el forjado entero, con su pendiente
    escribir("Lado bajo", "0,3");
    expect([valor("Lado alto"), valor("Pendiente")]).toEqual(["1,5", "20"]);
    // Otro lado bajo, con la misma pendiente
    fireEvent.click(lados()[0]!);
    expect(losa().plano).toEqual([{ x: 0, y: 0, dz: 0.3 }, { x: 0, y: 8, dz: 1.9 }]);
    expect(lados().map((l) => l.getAttribute("aria-pressed"))).toEqual(["true", "false", "false", "false"]);
    escribir("Lado alto", "0");
    expect(screen.getByRole("alert", { hidden: true }).textContent).toMatch(/por debajo del bajo/);
    fireEvent.click(modo("Horizontal"));
    expect(losa()).toEqual(LOSAS[0]);
  });

  it("«Rampa»: del lado elegido, en la planta de debajo, a la suya; no con viguetas", () => {
    const { losa } = montar("A");
    fireEvent.click(modo("Rampa"));
    fireEvent.click(lados()[0]!);
    expect(losa().plano).toEqual([{ x: 0, y: 0, planta: "Cim" }, { x: 0, y: 8 }]);
    // La pendiente sale de las dos plantas: no se escribe
    expect((screen.getByLabelText("Pendiente") as HTMLInputElement).readOnly).toBe(true);
    expect(valor("Pendiente")).toBe("37,5");
    fireEvent.click(modo("Inclinado"));
    expect(losa().plano).toEqual([{ x: 0, y: 0 }, { x: 0, y: 8, dz: 2.4 }]);
  });

  it("otro faldón a otra altura en la cumbrera: se dice y se iguala con un clic", () => {
    const { losa } = montar("B", [{ ...LOSAS[0]!, plano: [{ x: 0, y: 0 }, { x: 6, y: 0, dz: 1.8 }] }, { ...LOSAS[1]!, plano: [{ x: 11, y: 0 }, { x: 6, y: 0, dz: 1.5 }] }]);
    fireEvent.click(screen.getByRole("button", { name: "Llevar éste a +1,80", hidden: true }));
    expect(losa().plano).toEqual([{ x: 11, y: 0 }, { x: 6, y: 0, dz: 1.8 }]);
    expect(valor("Pendiente")).toBe("36");
    expect(screen.queryByRole("button", { name: /Llevar éste/, hidden: true })).toBeNull();
  });

  it("unas viguetas: sin rampa, y sólo hacia un lado según ellas o a 90°", () => {
    const { actual } = montar("F", [], [{ id: "F", planta: "N1", contorno: [[0, 0], [6, 0], [8, 8], [0, 8]], direccion: 90, intereje: 0.7, seccion: "T70" }]);
    expect((modo("Rampa") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(modo("Inclinado"));
    fireEvent.click(lados()[1]!);
    expect(screen.getByRole("alert", { hidden: true }).textContent).toMatch(/viguetas/);
    fireEvent.click(lados()[0]!);
    expect(actual.p.modelo.panos![0]!.plano).toEqual([{ x: 0, y: 0 }, { x: 0, y: 8, dz: 2.4 }]);
  });
});
