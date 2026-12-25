/** Qué comprobación falla en las vigas del edificio armado sin la escalera, y la masa de los rellanos que se va al terreno. */
import { conDato } from "../../../validacion/es/sismo.ts";
import { comprobarVigas } from "../../../src/comprobaciones/vigas.ts";
import { FORMAS } from "./b_escalera.ts";
import { n1, todo } from "./base.ts";
if (process.argv[2] === "masa") {
  for (const k of ["U", "L", "C"]) {
    const { q, r } = todo(FORMAS[k]!());
    const g = q.escaleras[0]!.murete.filter((w) => w.terreno).reduce((t, w) => t + w.largo * w.porRellano.reduce((s, x) => s + x[0]! + x[1]!, 0), 0);
    const u = q.escaleras[0]!.murete.filter((w) => w.terreno).reduce((t, w) => t + w.largo * w.porRellano.reduce((s, x) => s + 0.5 * x[2]!, 0), 0);
    const M = r.modal!.masas.diafragmas * 9.80665;
    console.log(`${k}: rellanos sobre el murete, G + 0,5·Q = ${n1(g + u)} kN, el ${n1((100 * (g + u)) / M)} % de los ${n1(M, 0)} kN que cuentan como masa`);
  }
} else {
  const f = { ...conDato(process.argv[2] as "recta", process.argv[3] as "medio"), cargas: [] } as ReturnType<typeof conDato>;
  const { escaleras: _, ...sismo } = f.acciones!.sismo!;
  const [sin, con] = [todo({ ...f, acciones: { sismo } } as typeof f).q, todo(f).q];
  const V = comprobarVigas(sin, undefined, undefined, { proponer: true });
  if (!V.valido) throw new Error("");
  const arm = Object.fromEntries(V.valor.vigas.map((v) => [v.viga, v.vanos.map((w) => w.armado)]));
  const de = (q: typeof sin) => { const c = comprobarVigas(q, arm as never, undefined, { filas: true }); if (!c.valido) throw new Error(""); return c.valor.vigas; };
  const [a, b] = [de(sin), de(con)];
  b.forEach((v, i) => v.vanos.forEach((w, j) => {
    for (const x of (w.filas ?? []).filter((y) => y.estado === "fail").slice(0, 3)) {
      const y = a[i]!.vanos[j]!.filas?.find((z) => z.id === x.id);
      console.log(`${v.viga}:${j + 1} ${x.id}: ${n1(y?.aprovechamiento ?? NaN, 2)} → ${n1(x.aprovechamiento ?? NaN, 2)} (${x.valor} | ${x.limite})`);
    }
  }));
}
