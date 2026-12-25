/**
 * Los paneles de Resultados y la ficha de Comprobación (interfaz v5): lo que no se ha podido comprobar no
 * se cuenta como que no cumple, y los dibujos dicen los valores que se les dan.
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ParteComprobada } from "../../../src/visor/comprobaciones.ts";
import type { DatosViga } from "../../../src/visor/datos.ts";
import type { DatosFranjaMuro } from "../../../src/visor/muros.ts";
import { AlzadoViga, BarraEstados, DibujoFranjaMuro, DibujoReaccion, PerfilPlantas } from "../pantallas/DibujosResultado.tsx";
import { cuentasEstado, estadoDe, textoCuentas } from "../pantallas/estadoParte.ts";

const parte = (x: Partial<ParteComprobada>): ParteComprobada => ({ clave: "P1/N1", pieza: "P1", parte: "N0 → N1", origen: "proyecto", cumple: false, aprovechamiento: null, fallan: 0, pendientes: [], ...x });

describe("los estados de lo comprobado", () => {
  it("«sin comprobar» va aparte de «no cumple»", () => {
    const partes = [parte({ cumple: true }), parte({ fallan: 2, pendientes: ["algo"] }), parte({ pendientes: ["la tracción"] }), parte({ origen: "sin-armado" }), parte({ origen: "no-aplica", pendientes: ["dentro de la viga"] })];
    expect(partes.map((p) => estadoDe(p).texto)).toEqual(["Cumple", "No cumple", "Sin comprobar", "Sin armado", "No se comprueba"]);
    const c = cuentasEstado(partes);
    expect(c).toEqual({ cumplen: 1, noCumplen: 1, sinComprobar: 1, sinProteger: 0, sinArmado: 1, noAplica: 1 });
    expect(textoCuentas(c)).toBe("1 no cumple · 1 sin comprobar");
    expect(textoCuentas(cuentasEstado([parte({ cumple: true })]))).toBe("");
  });

  it("la que cumple y no llega a su resistencia al fuego va aparte de las dos; si no cumple, eso va delante", () => {
    const incendio = { exigida: 60, origen: "obra", estado: "necesita-proteccion", texto: "" } as const;
    const partes = [parte({ cumple: true, incendio }), parte({ fallan: 1, incendio }), parte({ cumple: true, incendio: { ...incendio, estado: "protegida" } })];
    expect(partes.map((p) => estadoDe(p).texto)).toEqual(["Necesita protección", "No cumple", "Cumple"]);
    expect(textoCuentas(cuentasEstado(partes))).toBe("1 no cumple · 1 sin proteger");
  });

  it("la barra sólo enseña los estados que hay", () => {
    render(<BarraEstados partes={[{ nombre: "Cumplen", n: 3, tono: "ok" }, { nombre: "No cumplen", n: 0, tono: "fail" }]} />);
    expect(screen.getByText("Cumplen").nextSibling!.textContent).toBe("3");
    expect(screen.queryByText("No cumplen")).toBeNull();
  });
});

describe("los dibujos", () => {
  const textos = () => [...document.querySelectorAll("svg text")].map((t) => t.textContent);

  it("una viga: los extremos de sus vanos, que son los de la consulta, y sus apoyos", () => {
    const v = {
      id: "V1",
      tipo: "viga",
      esfuerzo: "My",
      combinaciones: { descripcion: "ELU", nombres: ["C1"], etiquetas: ["C1"] },
      longitud: 5,
      apoyos: [{ objeto: "P1", tipo: "pilar", s: 0, caras: [0, 0.15] }, { objeto: "P2", tipo: "pilar", s: 5, caras: [4.85, 5] }],
      axilSinValor: false,
      envolvente: [0.15, 2.5, 4.85].map((s, i) => ({ s, max: [-20, 41.3, -25][i]!, min: [-60.2, 10, -55][i]! })),
      vanos: [{ desde: 0.15, hasta: 4.85, apoyos: ["P1", "P2"], extremos: { "My+": { v: 41.3, s: 2.5, comb: "C1" }, "My-": { v: -60.2, s: 0.15, comb: "C1" } } }],
      flexibles: [[0.15, 4.85]],
    } as unknown as DatosViga;
    render(<AlzadoViga v={v} unidad="kN·m" abajo />);
    expect(textos()).toEqual(expect.arrayContaining(["P1", "P2", "41,3", "−60,2"]));
  });

  it("una reacción: sostiene hacia arriba y tira hacia abajo", () => {
    const { rerender } = render(<DibujoReaccion R={[0, 0, 120, 0, 0, 0]} />);
    expect(textos()).toEqual(expect.arrayContaining(["Fz 120,0 kN", "sostiene", "sin empuje en planta"]));
    rerender(<DibujoReaccion R={[3, -4, -12, 0, 0, 0]} />);
    expect(textos()).toEqual(expect.arrayContaining(["Fz −12,0 kN", "tira hacia abajo", "en planta"]));
  });

  it("una franja de muro: el mayor de cada cara", () => {
    const e = (l: number, i: number, d: number) => ({ l, tipo: "paso", max: [0, "C1"], min: [0, "C1"], izquierda: i ? [i, "C1", 0] : null, derecha: d ? [d, "C2", 0] : null, nMin: [0, "C1"], nMax: [0, "C1"], v: [0, "C1"] });
    render(<DibujoFranjaMuro f={{ franja: "M:T1:V1", muro: "M", tramo: 1, direccion: "vertical", ancho: 1, combinaciones: "ELU", estaciones: [e(0, 0, 7.5), e(1.5, 12, 0), e(3, 30.4, 0)] } as unknown as DatosFranjaMuro} />);
    expect(textos()).toEqual(expect.arrayContaining(["30,4", "7,5", "cara izquierda", "cara derecha"]));
  });

  it("el perfil de las plantas: lo que casi no se mueve no se lee 0,00", () => {
    render(<PerfilPlantas plantas={[{ planta: "N1", z: 3, ux: 0.0028, uy: 0.0005 }]} z0={0} nombres={["en X", "en Y"]} nombre="Perfil" />);
    expect(textos()).toEqual(expect.arrayContaining(["0,0028", "0,00050"]));
  });
});
