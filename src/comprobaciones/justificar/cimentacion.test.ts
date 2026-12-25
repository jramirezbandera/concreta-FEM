/** JU5 (`docs/fem3d/justificacion.md` §10): cada comprobación de las zapatas combinadas y de las vigas de cimentación llega a su número. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, expect, it } from "vitest";
import { consultasDe } from "../../../validacion/ae/congelar.ts";
import { OBRA, ZAPATAS_BORDE } from "../../../validacion/co/medirCentradoras.ts";
import { edificioZapatas } from "../../../validacion/co/modelosZapatas.ts";
import type { Consultas } from "../../compilador/consultas.ts";
import { iniciarNucleo } from "../../nucleo/index.ts";
import type { VigaCimentacion, Zapata, ZapataCombinada } from "../armado.ts";
import { armadoPropuestoZapatas, comprobarZapatas, type OpcionesZapatas } from "../zapatas.ts";
import { justificarCombinada, justificarVigaCimentacion } from "./index.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

/** Desarrolla todas las filas de las combinadas y de las vigas. Devuelve las que ha visto. */
function todas(q: Consultas, zapatas: Record<string, Zapata> | undefined, op: OpcionesZapatas, obra = OBRA): Set<string> {
  const r = comprobarZapatas(q, zapatas, obra, { ...op, filas: true });
  if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos));
  const vistas = new Set<string>();
  const malas: string[] = [];
  const ver = (id: string, uso: number | null, j: ReturnType<typeof justificarCombinada>) => {
    vistas.add(id.replace(/-P\d$/, ""));
    if (!j.valido) malas.push(`${id} (${uso}): ${j.diagnosticos[0]!.mensaje}`);
    else if (j.valor.sinDesarrollo) malas.push(`${id}: sin desarrollo`);
  };
  for (const c of r.valor.combinadas ?? []) for (const f of c.filas ?? []) ver(f.id, f.aprovechamiento, justificarCombinada(q, c.id, { id: f.id, aprovechamiento: f.aprovechamiento }, zapatas, obra, op));
  for (const v of r.valor.vigas ?? []) for (const f of v.filas ?? []) ver(f.id, f.aprovechamiento, justificarVigaCimentacion(q, v.de, v.a, { id: f.id, aprovechamiento: f.aprovechamiento }, zapatas, obra, op));
  expect(malas).toEqual([]);
  return vistas;
}
const barras = (diametro: number, separacion: number) => ({ diametro, separacion });
const zc = (x: Partial<ZapataCombinada>): ZapataCombinada => ({ pilares: ["P1", "P2"], L: 7.2, B: 2.4, h: 0.9, inferior: { x: barras(16, 150), y: barras(16, 150) }, superior: barras(20, 150), ...x });

it("las combinadas: rígidas, flexibles, en el lindero, sin barras arriba, cortas y con sismo", () => {
  const q = consultasDe(edificioZapatas());
  const vistas = new Set<string>();
  for (const x of [zc({}), zc({ h: 0.4, B: 3.2 }), zc({ lindero: "inicio", L: 7.5 } as Partial<ZapataCombinada>), zc({ superior: undefined }), zc({ L: 6.6, B: 1.2, inferior: { x: barras(25, 100), y: barras(12, 300) } }), zc({ h: 0.3, B: 1.6, inferior: { x: barras(32, 50), y: barras(32, 50) } })])
    for (const y of todas(q, undefined, { ids: ["P1", "P2", "ZC1"], combinadas: { ZC1: x } })) vistas.add(y);
  const s = consultasDe(edificioZapatas({ sismo: true }));
  for (const y of todas(s, undefined, { ids: ["P1", "P2", "ZC1"], combinadas: { ZC1: zc({}) } }, { ...OBRA, terreno: { ...OBRA.terreno, balasto: 20_000 } } as typeof OBRA)) vistas.add(y);
  for (const id of ["bearing", "sliding", "overturn-x", "rigidez-terreno", "despegue-elu", "flexion-x-inf", "flexion-x-sup", "cortante-x", "transversal", "cortante-y", "punzonamiento", "punzonamiento-max", "cuantia-min-sup", "separacion-y", "anclaje-x"]) expect(vistas.has(id), `${id} · ${[...vistas].join(" ")}`).toBe(true);
}, 240_000);

it("las vigas centradoras y de atado, con sismo y sin él", () => {
  const q = consultasDe(edificioZapatas());
  const p = comprobarZapatas(q, ZAPATAS_BORDE, OBRA, { proponer: true });
  if (!p.valido) throw new Error("zapatas");
  const zapatas = armadoPropuestoZapatas(p.valor, ZAPATAS_BORDE);
  const vigas: Record<string, VigaCimentacion> = Object.fromEntries(p.valor.vigas!.map((v, i) => [`R${i}`, v.viga!]));
  const a = todas(q, zapatas, { vigas });
  // Con sismo, de atado y sin apurar: un armado cualquiera
  const s = consultasDe(edificioZapatas({ sismo: true }));
  const floja: VigaCimentacion = { de: "P1", a: "P2", b: 0.4, h: 0.5, armado: { inferior: { n: 3, diametro: 16 }, superior: { n: 4, diametro: 20 }, cercos: { diametro: 8, ramas: 2, separacion: 200 } } };
  const b = todas(s, zapatas, { vigas: { R0: floja, R1: { ...floja, de: "P2", a: "P5" } } });
  for (const id of ["atado-axil", "inicio/sup-bending"]) expect(a.has(id), `${id} · ${[...a].join(" ")}`).toBe(true);
  for (const id of ["atado-traccion", "atado-compresion", "inicio/sup-flexotraccion-sismo"]) expect(b.has(id), `${id} · ${[...b].join(" ")}`).toBe(true);
}, 240_000);
