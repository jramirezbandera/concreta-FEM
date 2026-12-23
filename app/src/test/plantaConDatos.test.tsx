/** B-14: al entrar en un modo de resultados, una planta sin datos pasa a la primera que los tiene. */
import { act, renderHook } from "@testing-library/react";
import { expect, it } from "vitest";
import type { ReactNode } from "react";
import { ContextoVisor, type Visor } from "../contexto.ts";
import { ContextoVistas, useEstadoVistas, useVistas } from "../vistas/estado.ts";
import { usePlantaConDatos } from "../vistas/plantaConDatos.ts";

const visor = { proyecto: { estado: { plantas: [{ id: "CUB" }, { id: "N1" }, { id: "PB" }] } } } as unknown as Visor;

let k = 0;
/** Una vista recién abierta (sin planta elegida) que espera los datos. */
function entrar(conDatos: string[]) {
  const clave = `plantaConDatos-${k++}`;
  const Marco = ({ children }: { children: ReactNode }) => (
    <ContextoVisor.Provider value={visor}>
      <ContextoVistas.Provider value={useEstadoVistas(clave)}>{children}</ContextoVistas.Provider>
    </ContextoVisor.Provider>
  );
  const h = renderHook(
    ({ p }: { p: string[] | null }) => {
      usePlantaConDatos(p);
      return useVistas();
    },
    { wrapper: Marco, initialProps: { p: null as string[] | null } },
  );
  return { ...h, llegan: () => h.rerender({ p: conDatos }), planta: () => h.result.current.vistas[0]!.planta };
}

it("una vista recién abierta, que dibuja la primera planta, pasa a la que tiene datos", () => {
  const h = entrar(["PB"]);
  expect(h.planta()).toBeNull();
  h.llegan();
  expect(h.planta()).toBe("PB");
});

it("si la que se ve tiene datos, no se mueve; y después manda quien mira", () => {
  const h = entrar(["N1", "PB"]);
  act(() => h.result.current.poner(0, { planta: "PB" }));
  h.llegan();
  expect(h.planta()).toBe("PB");
  act(() => h.result.current.poner(0, { planta: "CUB" }));
  h.rerender({ p: ["PB"] });
  expect(h.planta()).toBe("CUB");
});
