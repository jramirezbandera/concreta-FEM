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
function cambiando(id: string, valor: string, BASE_: Proyecto = BASE): Proyecto["obra"] {
  let fin = BASE_;
  const editar = (op: Operacion) => {
    const r = aplicar(BASE_, op);
    if (r.ok) fin = r.proyecto;
    return r.ok ? { ok: true } : { ok: false, errores: r.errores };
  };
  const proyecto = { edicion: { proyecto: BASE_, editar } } as unknown as ProyectoAbierto;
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
  ["o-zap-cantos", "1", { armado: { cantosZapatas: 1 }, incendio: INC }],
  ["o-servicio", "2", { madera: { claseServicio: 2 }, incendio: INC }],
  ["o-mic-perf", "200", { micropilotes: { perforacion: 200 }, incendio: INC }],
  ["o-mic-tubo", "88.9x9", { micropilotes: { tubo: { de: 88.9, e: 9 } }, incendio: INC }],
  ["o-mic-iny", "IU", { micropilotes: { inyeccion: "IU" }, incendio: INC }],
  ["o-mic-nf", "3,5", { terreno: { nivelFreatico: 3.5 }, incendio: INC }],
  ["o-mic-vida", "100", { micropilotes: { vida: 100 }, incendio: INC }],
  ["o-hor-exp-muros", "xs1 + XC4", { hormigon: { exposicion: { muros: ["XC4", "XS1"] } }, incendio: INC }],
  ["o-hor-con-pilares", "blanda", { hormigon: { consistencia: { pilares: "blanda" } }, incendio: INC }],
  ["o-hor-arido", "12", { hormigon: { arido: 12 }, incendio: INC }],
  ["o-hor-cemento", "CEM I", { hormigon: { cemento: "CEM I" }, incendio: INC }],
  ["o-hor-control", "intenso", { hormigon: { control: "intenso" }, incendio: INC }],
  ["o-hor-vida", "100", { hormigon: { vidaUtil: 100 }, incendio: INC }],
  ["o-inc-r", "120", { incendio: { resistencia: 120 } }],
  [`o-inc-${P}`, "30", { incendio: { ...INC, plantas: { [P]: 30 } } }],
  ["o-inc-aridos", "calizos", { incendio: { ...INC, aridos: "calizos" } }],
  ["o-inc-sector", "si", { incendio: { ...INC, sectorPorPlanta: true } }],
  ["o-inc-sector", "no", { incendio: { ...INC, sectorPorPlanta: false } }],
])("%s = %s", (id, valor, obra) => {
  expect(cambiando(id, valor)).toEqual(obra);
});

it("el terreno que no está en el diálogo se queda (las capas de los micropilotes y el balasto)", () => {
  const terreno = { capas: [{ espesor: 12, tipo: "granular" as const, rflim: 0.1, nspt: 20 }], cota: 0, nivelFreatico: 3, balasto: 20000, rozamiento: 0.4 };
  const base: Proyecto = { ...BASE, obra: { terreno, micropilotes: { perforacion: 180 } } };
  expect(cambiando("o-ter-tensionAdmisible", "150", base)).toEqual({ terreno: { ...terreno, tensionAdmisible: 150 }, micropilotes: { perforacion: 180 } });
  cleanup();
  const { rozamiento: _r, ...resto } = terreno;
  expect(cambiando("o-ter-rozamiento", "", base)).toEqual({ terreno: resto, micropilotes: { perforacion: 180 } });
});

it.each<[string, string, object]>([
  ["o-control", "I", { control: "I" }],
  ["o-ejecucion", "A", { ejecucion: "A" }],
])("FA2: con un material de fábrica, cambiar sólo %s lo guarda", (id, valor, fabrica) => {
  const base = { ...BASE, modelo: { ...BASE.modelo, materiales: [...BASE.modelo.materiales, { id: "LP", tipo: "fabrica", pieza: "perforado", fk: 4 }] } } as Proyecto;
  expect(cambiando(id, valor, base)?.fabrica).toEqual(fabrica);
});
