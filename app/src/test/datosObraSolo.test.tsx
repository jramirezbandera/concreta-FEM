/**
 * «Datos de la obra»: cada campo, cambiado él solo, se escribe al aplicar. Lo de los sectores de incendio (IN3)
 * y el recubrimiento contra el terreno (D3) se perdían si eran lo último que se cambiaba.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { edificioAcero } from "../../../validacion/ae/modelos.ts";
import { VERSION_ESQUEMA, type Proyecto } from "../../../src/agente/proyecto.ts";
import { aplicar, type Operacion } from "../../../src/editor/operaciones.ts";
import { ContextoVisor } from "../contexto.ts";
import { DatosObra } from "../editor/DatosObra.tsx";
import type { ProyectoAbierto } from "../sesion/useProyecto.ts";

afterEach(cleanup);

const A = edificioAcero();
const M = { ...A, materiales: [...A.materiales, { id: "C24", tipo: "madera" as const, clase: "C24" as const }] };
const BASE: Proyecto = { esquema: VERSION_ESQUEMA, modelo: M, obra: { incendio: { resistencia: 60 } } };

/** Abre el diálogo, cambia un campo y aplica: la obra que queda. */
function cambiando(id: string, valor: string): Proyecto["obra"] {
  let fin = BASE;
  const editar = (op: Operacion) => {
    const r = aplicar(BASE, op);
    if (r.ok) fin = r.proyecto;
    return r.ok ? { ok: true } : { ok: false, errores: r.errores };
  };
  const proyecto = { edicion: { proyecto: BASE, editar } } as unknown as ProyectoAbierto;
  render(
    <ContextoVisor.Provider value={{ proyecto } as never}>
      <DatosObra pedido={{ coleccion: "obra" } as never} />
    </ContextoVisor.Provider>,
  );
  const campo = document.getElementById(id);
  if (!campo) throw new Error(`no está el campo ${id}`);
  fireEvent.change(campo, { target: { value: valor } });
  fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));
  return fin.obra;
}

const P = M.plantas[0]!.id;
const INC = { resistencia: 60 as const };
it.each<[string, string, object]>([
  ["o-uso", "B", { uso: "B", incendio: INC }],
  ["o-ter-tensionAdmisible", "150", { terreno: { tensionAdmisible: 150 }, incendio: INC }],
  ["o-rec-zap", "60", { armado: { recubrimientoZapatas: 60 }, incendio: INC }],
  ["o-rec-tie", "45", { armado: { recubrimientoTierras: 45 }, incendio: INC }],
  ["o-servicio", "2", { madera: { claseServicio: 2 }, incendio: INC }],
  ["o-inc-r", "120", { incendio: { resistencia: 120 } }],
  [`o-inc-${P}`, "30", { incendio: { ...INC, plantas: { [P]: 30 } } }],
  ["o-inc-aridos", "calizos", { incendio: { ...INC, aridos: "calizos" } }],
  ["o-inc-sector", "si", { incendio: { ...INC, sectorPorPlanta: true } }],
  ["o-inc-sector", "no", { incendio: { ...INC, sectorPorPlanta: false } }],
])("%s = %s", (id, valor, obra) => {
  expect(cambiando(id, valor)).toEqual(obra);
});
