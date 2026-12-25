/**
 * Lo que se pierde si no se pide la escalera en el sismo: el edificio armado sin ella y comprobado con ella. Y qué dice el programa de la escalera sin pedirlo.
 * `bun … e_edificio.ts <recta|murete> <medio|esquina>`.
 */
import { conDato } from "../../../validacion/es/sismo.ts";
import { comprobarPilares } from "../../../src/comprobaciones/pilares.ts";
import { comprobarVigas } from "../../../src/comprobaciones/vigas.ts";
import { comprobarEscaleras } from "../../../src/comprobaciones/escaleras.ts";
import { n1, todo } from "./base.ts";
const f = { ...conDato(process.argv[2] as "recta", process.argv[3] as "medio"), cargas: [] } as ReturnType<typeof conDato>;
const { escaleras: _, ...sismo } = f.acciones!.sismo!;
const deSerie = { ...f, escaleras: f.escaleras!.map((e) => ({ ...e, canto: 0.2 })), acciones: { sismo } } as typeof f;
const [sin, con] = [todo(deSerie).q, todo({ ...deSerie, acciones: f.acciones } as typeof f).q];
const x = comprobarEscaleras(sin, undefined, undefined, { proponer: true });
if (x.valido) console.log(process.argv.slice(2).join(" "), "de serie, la escalera:", x.valor.escaleras.map((e) => `${e.texto} cumple=${(e as { cumple?: boolean }).cumple} pendientes=${e.pendientes.length}`), x.diagnosticos.map((d) => `${d.severidad} ${d.codigo}`));
const P = comprobarPilares(sin, undefined, undefined, { proponer: true });
if (P.valido) {
  const arm = Object.fromEntries(P.valor.pilares.map((p) => [p.pilar, Object.fromEntries(p.tramos.flatMap((t) => (t.armado ? [[t.planta, t.armado]] : [])))]));
  const C = comprobarPilares(con, arm as never, undefined, {});
  if (C.valido) { const us = C.valor.pilares.flatMap((p) => p.tramos.map((t) => ({ id: `${p.pilar}@${t.planta}`, u: t.aprovechamiento ?? Infinity }))).sort((a, b) => b.u - a.u); console.log(`  pilares: ${us.filter((z) => z.u > 1).length} de ${us.length} no cumplen con ella; los peores ${us.slice(0, 4).map((z) => `${z.id} ${n1(z.u, 2)}`).join(", ")}`); }
}
const V = comprobarVigas(sin, undefined, undefined, { proponer: true });
if (V.valido) {
  const arm = Object.fromEntries(V.valor.vigas.map((v) => [v.viga, v.vanos.map((w) => w.armado)]));
  const C = comprobarVigas(con, arm as never, undefined, {});
  if (C.valido) { const us = C.valor.vigas.flatMap((v) => v.vanos.map((t, i) => ({ id: `${v.viga}:${i + 1}`, u: t.aprovechamiento ?? Infinity }))).sort((a, b) => b.u - a.u); console.log(`  vigas: ${us.filter((z) => z.u > 1).length} de ${us.length} no cumplen con ella; las peores ${us.slice(0, 4).map((z) => `${z.id} ${n1(z.u, 2)}`).join(", ")}`); }
}
