/**
 * Propiedades de varias zapatas elegidas en Modelo (2026-12-05): lo común, con «varios» donde no lo
 * es, y lo que se escribe va a todas en un paso. Las medidas de cada zapata van juntas: un canto
 * escrito a zapatas sin medidas espera a las otras dos.
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { edificioZapatas } from "../../../validacion/co/modelosZapatas.ts";
import { VERSION_ESQUEMA, type Proyecto } from "../../../src/agente/proyecto.ts";
import type { Zapata } from "../../../src/comprobaciones/armado.ts";
import type { Operacion } from "../../../src/editor/operaciones.ts";
import { idZapata } from "../../../src/editor/zapatas.ts";
import { ContextoVisor } from "../contexto.ts";
import { FichaZapatas } from "../editor/FichaZapata.tsx";

const modelo = edificioZapatas({ sinImperfeccion: true });
const [P1, P2, P3] = modelo.pilares!.map((p) => p.id);

function montar(zapatas: Record<string, Zapata>, pilares: string[]) {
  const proyecto: Proyecto = { esquema: VERSION_ESQUEMA, modelo, armado: { zapatas } };
  const editar = vi.fn((_o: Operacion, _e: string) => ({ ok: true as const }));
  const ids = pilares.map(idZapata);
  const visor = { proyecto: { edicion: { proyecto, editar } }, planta: modelo.plantas[modelo.plantas.length - 1]!.id, setPlanta() {}, seleccion: ids.at(-1), setSeleccion() {}, elegidos: ids, setElegidos: vi.fn(), espacio: "modelo", modo: null, irA() {}, tablaPedida: null, pedirTabla() {} };
  render(
    <ContextoVisor.Provider value={visor as never}>
      <FichaZapatas ids={ids} />
    </ContextoVisor.Provider>,
  );
  return editar;
}

const zapatasDe = (o: Operacion) => (o as { op: "armado"; armado: { zapatas: Record<string, Zapata> } }).armado.zapatas;

describe("varias zapatas en Propiedades", () => {
  it("lo común se escribe a todas; lo distinto sale «varios»", () => {
    const editar = montar({ [P1!]: { B: 2, L: 2, h: 0.5 }, [P2!]: { B: 1.6, L: 1.6, h: 0.5, linderos: ["-x"] } }, [P1!, P2!]);
    expect(screen.getByRole("region", { name: "Zapatas elegidas" })).toBeTruthy();
    const B = screen.getByLabelText("B") as HTMLInputElement;
    const h = screen.getByLabelText("h") as HTMLInputElement;
    expect(B.value).toBe("");
    expect(B.placeholder).toBe("varios");
    expect(h.value).toBe("0,5");
    // El canto, a las dos, en un paso
    fireEvent.change(h, { target: { value: "0,7" } });
    fireEvent.blur(h);
    expect(editar).toHaveBeenCalledTimes(1);
    expect(editar.mock.calls[0]![1]).toBe("Medidas de las zapatas (2 zapatas)");
    expect(zapatasDe(editar.mock.calls[0]![0])).toEqual({ [P1!]: { B: 2, L: 2, h: 0.7 }, [P2!]: { B: 1.6, L: 1.6, h: 0.7, linderos: ["-x"] } });
    // El tipo, a las dos: centradas
    fireEvent.click(screen.getByRole("radio", { name: "Centrada" }));
    expect(zapatasDe(editar.mock.calls[1]![0])[P2!]).toEqual({ B: 1.6, L: 1.6, h: 0.5 });
  });

  it("sin medidas, un canto solo espera a las otras dos; con las tres, va a todas", () => {
    const editar = montar({ [P1!]: {}, [P2!]: {}, [P3!]: {} }, [P1!, P2!, P3!]);
    const campo = (n: string) => screen.getByLabelText(n) as HTMLInputElement;
    const escribir = (n: string, v: string) => {
      fireEvent.change(campo(n), { target: { value: v } });
      fireEvent.blur(campo(n));
    };
    escribir("h", "0,6");
    expect(editar).not.toHaveBeenCalled();
    expect(screen.getByText(/Faltan medidas/)).toBeTruthy();
    escribir("B", "1,8");
    escribir("L", "1,8");
    expect(editar).toHaveBeenCalledTimes(1);
    const z = zapatasDe(editar.mock.calls[0]![0]);
    for (const p of [P1!, P2!, P3!]) expect(z[p]).toEqual({ B: 1.8, L: 1.8, h: 0.6 });
  });
});
