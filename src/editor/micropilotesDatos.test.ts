/** EP3: los micropilotes de la obra, como se escriben en Datos de la obra y de vuelta (`micropilotesDatos.ts`). */
import { expect, it } from "vitest";
import type { ObraProyecto } from "../agente/obra.ts";
import { borradorMicropilotes, CAPA_NUEVA, capasDibujadas, leerMicropilotes } from "./micropilotesDatos.ts";

const OBRA: ObraProyecto = {
  terreno: { tensionAdmisible: 200, balasto: 20000, cota: -0.5, nivelFreatico: 0, capas: [{ espesor: 2.5, tipo: "granular", rflim: 0, nspt: 12, cu: 3, E: 10000, nombre: "Relleno" }, { espesor: 20, tipo: "cohesivo", rflim: 0.125, su: 120, E: 25500 }] },
  micropilotes: { perforacion: 200, tubo: { de: 88.9, e: 9 }, acero: 562, inyeccion: "IU", ejecucion: "lodos", corrosion: "relleno", vida: 100, union: "otra" },
};
const leido = (o: ObraProyecto | undefined, c = {}) => leerMicropilotes({ ...borradorMicropilotes(o), ...c }, o?.terreno);

it("ida y vuelta sin perder nada", () => {
  expect(leido(OBRA)).toEqual({ ok: true, terreno: OBRA.terreno, micropilotes: OBRA.micropilotes });
  const tope = { micropilotes: { tope: { compresion: 450, traccion: 0 } } };
  expect(leido(tope)).toEqual({ ok: true, terreno: undefined, micropilotes: tope.micropilotes });
  expect(leido(undefined)).toEqual({ ok: true, terreno: undefined, micropilotes: undefined });
});

it("lo dado manda sobre las capas, que se quedan", () => {
  const r = leido(OBRA, { modo: "tope", tope: { compresion: "400", traccion: "", horizontal: "" } });
  expect(r).toMatchObject({ ok: true, terreno: OBRA.terreno, micropilotes: { tope: { compresion: 400 } } });
  // Y al volver a las capas, se quita
  expect(leido({ micropilotes: { tope: { compresion: 400 } } }, { modo: "capas" })).toEqual({ ok: true, terreno: undefined, micropilotes: undefined });
});

it("lo que no vale se dice, sin los nombres del fichero", () => {
  const capa = (c: object) => leido(undefined, { capas: [{ ...CAPA_NUEVA, espesor: "3", rflim: "0,1", nspt: "20", ...c }] });
  expect(capa({})).toEqual({ ok: true, terreno: { capas: [{ espesor: 3, tipo: "granular", rflim: 0.1, nspt: 20 }] }, micropilotes: undefined });
  for (const [c, m] of [[{ espesor: "" }, /falta su espesor/], [{ rflim: "" }, /falta su fuste/], [{ rflim: "120" }, /entre 0 y 1,5 MPa/], [{ nspt: "" }, /no tiene NSPT/], [{ E: "x" }, /no es un número/]] as const) {
    const r = capa(c);
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(m) });
    expect((r as { error: string }).error).not.toMatch(/rflim|\(su\)/);
  }
  expect(leido(undefined, { modo: "tope", tope: { compresion: "", traccion: "20", horizontal: "" } })).toMatchObject({ ok: false, error: expect.stringMatching(/compresión/) });
  expect(leido(undefined, { perforacion: "500" })).toMatchObject({ ok: false });
  // La resistencia sin drenaje de una capa que pasa a granular no se guarda
  expect(capa({ su: "80" })).toMatchObject({ ok: true, terreno: { capas: [{ espesor: 3, tipo: "granular", rflim: 0.1, nspt: 20 }] } });
});

it("una capa recién añadida no cuenta, y se dibuja lo que ya vale", () => {
  const b = { ...borradorMicropilotes(OBRA), capas: [...borradorMicropilotes(OBRA).capas, { ...CAPA_NUEVA }] };
  expect(leerMicropilotes(b, OBRA.terreno)).toMatchObject({ ok: true, terreno: OBRA.terreno });
  expect(capasDibujadas(b)).toHaveLength(2);
  expect(capasDibujadas({ ...b, capas: [{ ...CAPA_NUEVA, espesor: "2,5", rflim: "x" }] })).toEqual([{ tipo: "granular", espesor: 2.5 }]);
});
