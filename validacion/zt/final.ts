/**
 * Fase ZT2 (docs/fem3d/comprobaciones.md §8.49): lo que cambia al meter toda la cimentación en el cálculo, con
 * lo construido (`medir.ts` y `comparar.ts` son las medidas del prototipo, de antes de decidir).
 *
 *   bun validacion/zt/final.ts nucleo|muestrario   axiles, presiones, ecuaciones y primer periodo, con la base
 *                                                  empotrada y con dos balastos (> out_final_<ejemplo>.txt)
 *   bun validacion/zt/final.ts losa                la corrida del núcleo como muelles y barra, y como una losa
 *                                                  mallada (> out_final_losa.txt)
 */
import { readFileSync } from "node:fs";
import { modeloCalculo, type ProyectoCimentacion } from "../../src/agente/cimentacionCalculo.ts";
import type { Consultas } from "../../src/compilador/consultas.ts";
import { conCimentacion } from "../../src/comprobaciones/enCalculo.ts";
import { plantaCorrida } from "../../src/comprobaciones/plantaCorrida.ts";
import { comprobarZapatas } from "../../src/comprobaciones/zapatas.ts";
import { iniciar, leer, resolver } from "./comun.ts";

await iniciar();
const que = process.argv[2] ?? "nucleo";
const armadoDe = (n: string) => JSON.parse(readFileSync(`${import.meta.dirname}/${n}.armado.json`, "utf8"));
const f = (x: number | null | undefined, d = 0) => (typeof x === "number" && Number.isFinite(x) ? x.toFixed(d) : "—").padStart(9);
/** Los casos G y Q (característicos, sin la imperfección). */
const gravitatorios = (q: Consultas) => q.fisico.casos.flatMap((x, i) => ((x.accion?.tipo === "G" || x.accion?.tipo === "Q") ? [i] : []));

if (que === "losa") {
  const { acciones: _, ...m } = leer("nucleo").modelo;
  const a = armadoDe("nucleo");
  const z = a.zapatasCorridas.NUCLEO;
  const w = m.muros[0];
  const vuelos = [1, 2, 3, 4].map((i) => [z.tramos[i].vueloIzquierda, z.tramos[i].vueloDerecha] as const);
  console.log("Núcleo, G + Q, k = 15 000: presión máxima y mínima (kPa); por tramo, el momento medio de la base (kN·m/m) y N (kN)");
  for (const huecos of [w.huecos, []])
    for (const modo of [0, 4, 8]) {
      const base = { ...m, muros: [{ ...w, huecos }] };
      const { base: __, ...sinBase } = base.muros[0];
      const pl = plantaCorrida(w.puntos, w.espesor, vuelos);
      const modelo = modo
        ? { ...base, muros: [sinBase], losas: [...(m.losas ?? []), { id: "ZK", planta: w.desde, contorno: pl.anillos[0], huecos: [pl.anillos[1]], espesor: z.h, material: w.material, pp: 0, cimentacion: { balasto: 15000 } }] }
        : modeloCalculo({ modelo: base, armado: { zapatasCorridas: a.zapatasCorridas } } as ProyectoCimentacion, 15000).modelo;
      const { q, c } = resolver(modelo, modo ? { mallaCimentacion: modo } : {});
      const g = gravitatorios(q);
      const t = modo ? q.terreno("ZK") : q.terrenoMuro("NUCLEO");
      const pb = q.perfilBaseMuro("NUCLEO");
      if (!t.valido || !pb.valido) throw new Error("sin terreno");
      const n = t.valor.uz.length / q.nb;
      const p = Array.from({ length: n }, (_, i) => -15000 * g.reduce((s, k) => s + t.valor.uz[k * n + i]!, 0));
      const suma = (j: number, fuerza: number) => pb.valor[j]!.porMetro.reduce((s, x, i) => s + g.reduce((y, k) => y + x[6 * k + fuerza]!, 0) * pb.valor[j]!.tributaria[i]!, 0);
      const L = (j: number) => pb.valor[j]!.tributaria.reduce((s, x) => s + x, 0);
      console.log((modo ? `losa, l/${modo}` : "muelles y barra").padEnd(16), huecos?.length ? "con puerta" : "sin puerta", String(c.modelo.nudos.length).padStart(6), "nudos  p", f(Math.max(...p), 1), f(Math.min(...p), 1), "  M", [0, 1, 2, 3].map((j) => f(suma(j, 4) / L(j), 1)).join(""), "  N", [0, 1, 2, 3].map((j) => f(-suma(j, 0))).join(""));
    }
} else {
  const p = leer(que);
  p.armado = { ...p.armado, ...armadoDe(que) };
  const filas = new Map<string, string[]>();
  const poner = (k: string, i: number, v: string) => filas.set(k, Object.assign(filas.get(k) ?? [], { [i]: v }));
  const ks = [null, 15000, 45000];
  const notas = new Set<string>();
  ks.forEach((k, i) => {
    const mc = modeloCalculo(p, k);
    const { r, q } = resolver(mc.modelo, p.opciones);
    conCimentacion(q, mc.cimentacion);
    for (const d of mc.diagnosticos) if (d.severidad !== "info") notas.add(`${d.codigo}: ${(d.ids ?? []).join(", ")}`);
    const g = gravitatorios(q);
    const suma = (v: ArrayLike<number>, paso: number, o: number) => g.reduce((s, c) => s + v[paso * c + o]!, 0);
    poner("ecuaciones", i, f(r.estadisticas.ecuaciones));
    const m = q.modos();
    if (m.valido) poner("primer periodo, s", i, f(m.valor.modos[0]!.periodo, 3));
    const z = comprobarZapatas(q, p.armado.zapatas, p.obra, { corridas: p.armado.zapatasCorridas, combinadas: p.armado.zapatasCombinadas, vigas: p.armado.vigasCimentacion, armadoMuros: p.armado.muros });
    if (!z.valido) throw new Error(z.diagnosticos.map((d) => d.mensaje).join("\n"));
    for (const x of z.valor.corridas ?? []) {
      const b = q.perfilBaseMuro(x.muro);
      const pil = q.pilaresEnBaseMuro(x.muro);
      if (!b.valido || !pil.valido) throw new Error(x.muro);
      const N = -b.valor.reduce((s, t) => s + t.porMetro.reduce((y, v, j) => y + suma(v, 6, 0) * t.tributaria[j]!, 0), 0) + pil.valor.reduce((s, y) => s + suma(y.porCaso, 3, 0), 0);
      poner(`${x.muro}: N de G + Q, kN`, i, f(N));
      poner(`${x.muro}: qb, kPa`, i, f(x.presion?.qb, 1));
      poner(`${x.muro}: aprovechamiento`, i, `${f(x.aprovechamiento, 2)} ${x.cumple ? "" : "NO"} ${x.manda?.id ?? ""}`);
    }
    for (const x of z.valor.zapatas) {
      const c = q.cargaPiePilar(x.pilar);
      poner(`${x.pilar}: N de G + Q, kN`, i, c.valido && c.valor ? f(suma(c.valor, 6, 2)) : "—");
      poner(`${x.pilar}: qb, kPa`, i, f(x.presion?.qb, 1));
    }
  });
  console.log(`${que}: con la base empotrada y con la cimentación en el cálculo, k = ${ks.slice(1).join(" y ")} kN/m³`);
  for (const [k, v] of filas) console.log(k.padEnd(28), v.map((x) => x.padEnd(36)).join(""));
  if (notas.size) console.log("Avisos:", [...notas].join(" · "));
}
