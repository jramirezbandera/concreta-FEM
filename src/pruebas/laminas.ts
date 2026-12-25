/** Lo que se le pide a toda lámina de los planos, para sus pruebas. */
import { expect } from "vitest";
import { enPapel, esquinasTexto, type Lamina } from "../planos/dibujo.ts";
import { sePisan } from "../planos/rotulos.ts";

/** Ningún texto pisa a otro ni se sale de la hoja. */
export function seLee(l: Lamina): void {
  const ts = enPapel(l).flatMap((g) => g.primitivas.flatMap((q) => (q.tipo === "texto" && q.capa !== "borrador" ? [{ q, e: esquinasTexto(q, 1) }] : [])));
  for (const { q, e } of ts) for (const [x, y] of e) if (!(x > 0 && x < l.ancho && y > 0 && y < l.alto)) expect.fail(`${l.numero} «${q.texto}» se sale`);
  const caja = ts.map((t) => [Math.min(...t.e.map((v) => v[0])), Math.max(...t.e.map((v) => v[0]))] as const);
  const orden = ts.map((_, i) => i).sort((x, y) => caja[x]![0] - caja[y]![0]);
  const mal: string[] = [];
  orden.forEach((i, k) => {
    for (let j = k + 1; j < orden.length && caja[orden[j]!]![0] < caja[i]![1]; j++) if (sePisan(ts[i]!.e, ts[orden[j]!]!.e)) mal.push(`«${ts[i]!.q.texto}» y «${ts[orden[j]!]!.q.texto}»`);
  });
  expect(mal, `${l.numero} ${l.titulo}`).toEqual([]);
}
