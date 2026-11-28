/**
 * La dirección de una carga que puede variar (q y qb), como en Propiedades de una pieza en Cargas y en
 * la plantilla de Por elemento (2026-11-29, de la prueba de uso: «↓ Gravedad», X e Y no hacían nada).
 * Quien guarda q y qb los mezcla con el estado leído al pintar; al cambiar de dirección, dos llamadas
 * seguidas hacían que la de qb pisara el q nuevo con el de antes, y la dirección no cambiaba.
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import type { Vec3 } from "../../../src/motor/modelo.ts";
import { CampoCarga } from "../dibujo/Plantilla.tsx";

type Barra = { q?: Vec3; qb?: Vec3 };
let ultimo: Barra = {};

/** Como `Anadir` de CargasPieza: cada cambio mezcla con el estado de este pintado. */
function Prueba({ conAmbos }: { conAmbos: boolean }) {
  const [b, setB] = useState<Barra>({ q: [0, 5, 0] });
  ultimo = b;
  const poner = (x: Barra) => setB({ ...b, ...x });
  return (
    <CampoCarga
      etiqueta="q"
      unidad="kN/m"
      valor={b.q}
      onCambio={(q) => poner({ q })}
      final={{ etiqueta: "qb", valor: b.qb, onCambio: (qb) => poner({ qb }), ayuda: "", ...(conAmbos ? { ambos: (q: Vec3 | undefined, qb: Vec3 | undefined) => poner({ q, qb }) } : {}) }}
    />
  );
}

const marcada = (n: string) => screen.getByRole("radio", { name: n }).getAttribute("aria-checked");

describe("La dirección de una carga con q y qb", () => {
  it("de Y a la gravedad y a X: el valor pasa y la dirección cambia", () => {
    render(<Prueba conAmbos />);
    expect(marcada("Y")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: "↓ Gravedad" }));
    expect(marcada("↓ Gravedad")).toBe("true");
    expect(ultimo.q).toEqual([0, 0, -5]);
    fireEvent.click(screen.getByRole("radio", { name: "X" }));
    expect(marcada("X")).toBe("true");
    expect(ultimo.q).toEqual([5, 0, 0]);
  });

  it("sin `ambos`, el fallo de antes: la dirección no cambia", () => {
    render(<Prueba conAmbos={false} />);
    fireEvent.click(screen.getByRole("radio", { name: "↓ Gravedad" }));
    expect(ultimo.q).toEqual([0, 5, 0]);
    expect(marcada("Y")).toBe("true");
  });
});
