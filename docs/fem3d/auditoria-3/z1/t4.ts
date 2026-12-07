// ¿Llegan el segundo orden y la imperfección a GEO / ELU? Edificio SO con viento
import { calculado } from "./comun.ts";
import { edificioZapatas } from "D:/PROGRAMACION/Concreta FEM/validacion/co/modelosZapatas.ts";
const q = calculado(edificioZapatas({}));
for (const s of ["GEO", "ELU-PT", "ELS-C"] as const) {
  const a = q.combinaciones({ situaciones: [s] }); const g = q.combinacionesGeneradas({ situaciones: [s] } as any);
  if (!a.valido || !g.valido) { console.log(s, "no válido"); continue; }
  const casos = q.fisico.casos.map((c: any) => c.id);
  let amp = 0, conImp = 0;
  a.valor.forEach((c: any, i: number) => { const f0 = g.valor[i].factores; if ([...c.factores].some((x: number, k: number) => Math.abs(x - f0[k]) > 1e-9)) amp++; if (casos.some((id: string, k: number) => id.startsWith("IMP") && c.factores[k] !== 0)) conImp++; });
  console.log(s, "combs", a.valor.length, "amplificadas", amp, "con imperfección", conImp);
  if (s === "GEO") console.log(casos.join(" "), "\n", a.valor.slice(0, 4).map((c: any) => [...c.factores].map((x: number) => x.toFixed(3)).join(" ")).join("\n "));
}
