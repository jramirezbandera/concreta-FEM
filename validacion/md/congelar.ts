/**
 * Fases MD e IN (`docs/fem3d/madera.md`): la referencia congelada de las comprobaciones de madera y de su
 * incendio en el edificio de `modelos.ts`: en clase de servicio 1 con R 30; con otra R en la planta 1, una
 * zona y una pieza, y protecciones; y con la clase de servicio 2 y arriostramientos escritos.
 *
 *   bun validacion/md/congelar.ts     escribe src/comprobaciones/__fixtures__/congelado-md.json
 *
 * De cada tramo de pilar, vano de viga, barra y forjado de viguetas (la peor), su sección, si cumple, cada fila con su aprovechamiento y su
 * estado, y su incendio. No la combinación que manda: entre dos casi iguales cambia con el último bit.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { comprobarBarras } from "../../src/comprobaciones/barras.ts";
import type { ContextoIncendio } from "../../src/comprobaciones/incendio/exigencia.ts";
import type { ResultadoIncendio } from "../../src/comprobaciones/incendio/resultado.ts";
import type { ContextoMadera } from "../../src/comprobaciones/madera/pieza.ts";
import { comprobarPilares } from "../../src/comprobaciones/pilares.ts";
import { comprobarVigas } from "../../src/comprobaciones/vigas.ts";
import { comprobarViguetas } from "../../src/comprobaciones/viguetas.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { consultasDe } from "../ae/congelar.ts";
import { edificioMadera } from "./modelos.ts";

const RAIZ = join(import.meta.dirname, "..", "..");

export interface CasoMD {
  madera?: ContextoMadera;
  incendio?: ContextoIncendio;
}

export const CASOS_CONGELADOS_MD: Record<string, CasoMD> = {
  "r30": { incendio: { obra: { resistencia: 30 } } },
  "r-distintas": {
    incendio: {
      obra: {
        resistencia: 30,
        plantas: { P1: 60 },
        zonas: [{ id: "Garaje", planta: "P1", contorno: [[-1, -1], [4, -1], [4, 6], [-1, 6]], resistencia: 90 }],
        proteccion: { vigas: { tipo: "yeso", espesor: 15 } },
      },
      piezas: { S6: { resistencia: 120, proteccion: { tipo: "ensayo", resistencia: 120 } }, "P1-X0": { caras: ["izquierda", "derecha", "inferior"], proteccion: { tipo: "tablero", espesor: 22 } }, T1: { resistencia: 0 } },
    },
  },
  "servicio-2": { madera: { obra: { claseServicio: 2 }, piezas: { S4: { betaY: 1.5, claseServicio: 3 }, "CUB-X0": { lcrSup: 4 }, D1: { betaZ: 0.7 }, F1: { cargaCompartida: true } } } },
};

interface Pieza {
  id: string;
  texto: string | null;
  cumple: boolean;
  pendientes: string[];
  filas: { id: string; aprovechamiento: number | null; estado: string }[];
  incendio?: { exigida: number; origen: string; estado: string; llega: number | null; manda: string | null; aprovechamiento: number | null; residual: { b: number; h: number } | null };
}

export type ReferenciaMD = Record<"tramos" | "vanos" | "barras" | "viguetas", Pieza[]>;

export function referenciaMD(c: CasoMD): ReferenciaMD {
  const q = consultasDe(edificioMadera());
  const op = { filas: true, ...c };
  const [p, v, b, g] = [comprobarPilares(q, undefined, undefined, op), comprobarVigas(q, undefined, undefined, op), comprobarBarras(q, op), comprobarViguetas(q, op)];
  if (!p.valido || !v.valido || !b.valido || !g.valido) throw new Error([p, v, b, g].flatMap((x) => x.diagnosticos).map((d) => d.mensaje).join("\n"));
  const pieza = (id: string, t: { texto?: string; cumple: boolean; pendientes: { motivo: string }[]; filas?: { id: string; aprovechamiento: number | null; estado: string }[]; incendio?: ResultadoIncendio }): Pieza => ({
    id,
    texto: t.texto ?? null,
    cumple: t.cumple,
    pendientes: t.pendientes.map((y) => y.motivo),
    filas: (t.filas ?? []).map((f) => ({ id: f.id, aprovechamiento: f.aprovechamiento, estado: f.estado })),
    ...(t.incendio
      ? { incendio: { exigida: t.incendio.exigida, origen: t.incendio.origen, estado: t.incendio.estado, llega: t.incendio.llega ?? null, manda: t.incendio.manda?.id ?? null, aprovechamiento: t.incendio.manda?.aprovechamiento ?? null, residual: t.incendio.residual ?? null } }
      : {}),
  });
  return {
    tramos: p.valor.pilares.flatMap((x) => x.tramos.map((t) => pieza(`${x.pilar}/${t.planta}`, t))),
    vanos: v.valor.vigas.flatMap((x) => x.vanos.map((t) => pieza(`${x.viga}/${t.vano}`, t))),
    barras: b.valor.barras.map((x) => pieza(x.barra, x)),
    viguetas: g.valor.panos.map((x) => pieza(x.pano, x)),
  };
}

if (import.meta.main) {
  await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));
  const salida: Record<string, ReferenciaMD> = {};
  for (const [nombre, c] of Object.entries(CASOS_CONGELADOS_MD)) {
    const r = referenciaMD(c);
    salida[nombre] = r;
    const todas = [...r.tramos, ...r.vanos, ...r.barras, ...r.viguetas];
    const cuenta = new Map<string, number>();
    for (const x of todas) if (x.incendio) cuenta.set(x.incendio.estado, (cuenta.get(x.incendio.estado) ?? 0) + 1);
    console.log(`${nombre}: ${todas.length} piezas; no cumplen ${todas.filter((x) => !x.cumple).map((x) => x.id).join(", ") || "ninguna"}; incendio: ${[...cuenta].map(([k, n]) => `${k} ${n}`).join(", ") || "sin pedir"}`);
    if (process.argv.includes("--ver")) for (const x of todas) if (x.incendio) console.log("  ", x.id, JSON.stringify(x.incendio));
  }
  writeFileSync(join(RAIZ, "src", "comprobaciones", "__fixtures__", "congelado-md.json"), `${JSON.stringify(salida, null, 1)}\n`);
}
