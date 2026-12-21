/**
 * Referencia congelada de LI3 (`docs/fem3d/losas-inclinadas.md` §10): las franjas de armado de las
 * losas inclinadas de tres modelos de `congelar.ts` (la cubierta a dos aguas sin vigas y con ellas, y
 * la rampa con pilares partidos y vigas, girada), con las opciones por defecto: de cada franja, sus
 * estaciones con el ancho real, los momentos medios, el cortante y el axil de cada caso. El test
 * (src/compilador/congelado-li3.test.ts) las rehace.
 *
 * Solo se regenera a sabiendas (un cambio validado aparte):
 *   bun validacion/li/congelar-franjas.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import { EsfuerzosFranjas } from "../../src/compilador/esfuerzosFranjas.ts";
import { resolverOpciones } from "../../src/compilador/fisico.ts";
import { validar } from "../../src/compilador/validar.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { Diagnosticos } from "../../src/motor/diagnosticos.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { conD4Antes } from "../c1/congelar.ts";
import { MODELOS_CONGELADOS_LI } from "./congelar.ts";

export const MODELOS_FRANJAS_LI = ["dos-aguas-30", "dos-aguas-30-vigas", "rampa-pilares-vigas-girada"] as const;

export interface FranjaCongelada {
  id: string;
  escala: [number, number];
  diagnosticos: string[];
  estaciones: { s: number; tipo: string; lado: number; ancho: number; valido: boolean; piezas: string[]; medios: (number | null)[]; cortantes: (number | null)[]; axiles: (number | null)[] }[];
}

/** Las franjas de las losas inclinadas de un modelo de `MODELOS_CONGELADOS_LI`. */
export function franjasCongeladas(nombre: string): FranjaCongelada[] {
  const { fisico, opciones: o } = MODELOS_CONGELADOS_LI[nombre]!();
  const opciones = conD4Antes(o);
  const r = compilar(fisico, opciones ?? {});
  if (!r.valido) throw new Error(`${nombre} no compila`);
  const res = calcular(r.modelo);
  if (!res.valido) throw new Error(`${nombre} no se calcula`);
  const ctx = validar(fisico, resolverOpciones(opciones ?? {}), new Diagnosticos())!;
  const ef = new EsfuerzosFranjas(ctx, r, res.casos);
  const num = (v: Float64Array) => Array.from(v, (x) => (Number.isFinite(x) ? x : null));
  return ef
    .franjas()
    .filter((f) => f.escala)
    .map((f) => {
      const e = ef.estaciones(f.id)!;
      return {
        id: f.id,
        escala: [f.escala!.d, f.escala!.n],
        diagnosticos: e.diagnosticos.map((d) => d.codigo),
        estaciones: e.estaciones.map((x) => ({ s: x.s, tipo: x.tipo, lado: x.lado, ancho: x.anchoEnLosa, valido: x.valido, piezas: x.piezas, medios: num(x.medios), cortantes: num(x.cortantes), axiles: num(x.axiles!) })),
      };
    });
}

if (import.meta.main) {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
  const salida = Object.fromEntries(MODELOS_FRANJAS_LI.map((k) => [k, franjasCongeladas(k)]));
  const ruta = join(import.meta.dirname, "..", "..", "src", "compilador", "__fixtures__", "congelado-li3.json");
  writeFileSync(ruta, JSON.stringify(salida, (_k, v: unknown) => (typeof v === "number" && v !== 0 && Number.isFinite(v) ? Number(v.toPrecision(13)) : v)));
  for (const k of MODELOS_FRANJAS_LI) {
    const fs = salida[k]!;
    const es = fs.flatMap((f) => f.estaciones);
    console.log(`${k}: ${fs.length} franjas, ${es.length} estaciones (${es.filter((e) => e.tipo === "cara").length} de cara, ${es.filter((e) => e.tipo === "apoyo").length} de apoyo, ${es.filter((e) => !e.valido).length} no válidas); avisos: ${[...new Set(fs.flatMap((f) => f.diagnosticos))].join(", ") || "ninguno"}`);
  }
  console.log(`Escrito ${ruta}`);
}
