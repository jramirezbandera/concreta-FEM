import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const R = `${import.meta.dirname.replace(/\\/g, "/")}/../../../src/`;
const I = (p: string) => import(pathToFileURL(R + p).href);
const { iniciarNucleo } = await I("nucleo/index.ts");
const { compilar } = await I("compilador/compilar.ts");
const { calcular } = await I("motor/calcular.ts");
const { Consultas } = await I("compilador/consultas.ts");
const { comprobarPilares, armadoPropuesto } = await I("comprobaciones/pilares.ts");
const { comprobarVigas, armadoPropuestoVigas } = await I("comprobaciones/vigas.ts");
const { comprobarLosas, armadoPropuestoLosas } = await I("comprobaciones/losas.ts");
const { demandasPilar } = await I("comprobaciones/demandas/pilares.ts");
const { demandasViga } = await I("comprobaciones/demandas/vigas.ts");
const { demandasPunzonamiento } = await I("comprobaciones/demandas/punzonamiento.ts");
const { comprobarTramo } = await I("comprobaciones/comprobar/pilares.ts");
const { comprobarVano } = await I("comprobaciones/comprobar/vigas.ts");
const { comprobarPunzonamiento, armadoPunzonamiento } = await I("comprobaciones/comprobar/punzonamiento.ts");
const { proponerPunzonamiento } = await I("comprobaciones/armar/punzonamiento.ts");
const { torsionRC } = await I("comprobaciones/comprobar/torsion.ts");
const { armadoPilar, armadoViga } = await I("comprobaciones/armado.ts");
await iniciarNucleo(readFileSync(R + "nucleo/pkg/nucleo_bg.wasm"));
const ok = (r: any) => { if (!r.valido) throw Error(JSON.stringify(r.diagnosticos).slice(0, 600)); return r; };
const ruta = process.argv[2]!;
const p = JSON.parse(readFileSync(ruta, "utf8"));
const datos = p.obra?.armado;
const c = ok(compilar(p.modelo, p.opciones ?? {}));
const m = ok(calcular(c.modelo));
const q = new Consultas(p.modelo, c, m.casos, p.opciones ?? {}, m.modal);
const todasElu = ok(q.combinaciones({ situaciones: ["ELU-PT", "ELU-ACC", "ELU-SIS"] })).valor;
console.log("##", ruta.split("/").pop(), "combinaciones ELU", todasElu.length);
// ── Pilares
const pp = ok(comprobarPilares(q, undefined, datos, { proponer: true }));
const ap = armadoPropuesto(pp.valor, undefined);
let nT = 0, peorT = 0, quienT = "", tMayor = 0, centros = 0, malos: string[] = [], densif = 0;
for (const pil of p.modelo.pilares ?? []) {
  const d = ok(demandasPilar(q, pil.id)).valor;
  for (const t of d.tramos) for (const z of t.trozos ?? [t]) {
    const a = ap[pil.id]?.[t.planta]; if (!a || z.material.tipo !== "hormigon") continue;
    nT++;
    const arm = armadoPilar(a, datos);
    const s = z.seccion, [b, h] = s.forma === "rectangular" ? [1000 * s.b, 1000 * s.h] : [1000 * s.D, 1000 * s.D];
    const tr = torsionRC({ b, h, fck: z.material.fck, fyk: arm.fyk, cPrima: arm.recubrimiento + 12 });
    const T = Math.max(...[z.base, z.centro, z.cabeza].flatMap((e: any) => e.demandas.map((x: any) => Math.abs(x.esfuerzos[3]))));
    if (tr) { const u = T / tr.TRdC; if (u > peorT) { peorT = u; quienT = `${pil.id}/${t.planta} T=${T.toFixed(1)}`; } if (u > 0.1) tMayor++; }
    const junto = comprobarTramo(z, arm, d.betaUno);
    const vistos = new Set<string>();
    for (const dm of z.centro.demandas) {
      const k = dm.esfuerzos.map((x: number) => x.toFixed(2)).join(); if (vistos.has(k)) continue; vistos.add(k); centros++;
      const u = { ...z, base: { ...z.base, demandas: [] }, cabeza: { ...z.cabeza, demandas: [] }, centro: { ...z.centro, demandas: [dm] } };
      const r = comprobarTramo(u, arm, d.betaUno);
      for (const f of r.filas) if (f.estado === "fail" && junto.filas.find((y: any) => y.id === f.id)?.estado !== "fail") malos.push(`${pil.id}/${t.planta}:${f.id} ${f.aprovechamiento.toFixed(3)}`);
    }
  }
}
console.log("F18 pilares", nT, "T/TRd,c peor", peorT.toFixed(3), quienT, "| >0,1:", tMayor, "| F21 centros", centros, "fallan sin decirlo", new Set(malos).size, [...new Set(malos)].slice(0, 6));
// ── Vigas: cada combinación sola frente a todas
const pv = ok(comprobarVigas(q, undefined, datos, { proponer: true, filas: true }));
const av = armadoPropuestoVigas(pv.valor, undefined);
const vigas = (p.modelo.vigas ?? []).map((v: any) => v.id);
const acero = new Map<string, any>(); for (const v of pv.valor.vigas) for (const x of v.vanos) acero.set(`${v.viga}/${x.vano}`, x);
const juntos = new Map<string, any>(); let vanos = 0, ejeLibre = 0, peorCompat = 0, quienC = "", compat = 0;
for (const id of vigas) { const r = demandasViga(q, id); if (!r.valido) continue; const d = r.valor; if (!d.axilSinValor) ejeLibre++;
  for (const v of d.vanos) { const a = av[id]?.[v.indice]; vanos++; if (!a || d.material.tipo !== "hormigon") continue; const arm = armadoViga(a, datos); juntos.set(`${id}/${v.indice}`, comprobarVano(d, v, arm));
    const tr = torsionRC({ b: 1000 * d.seccion.b, h: 1000 * d.seccion.h, fck: d.material.fck, fyk: arm.fyk, cPrima: arm.recubrimiento + 16 }); if (tr && !v.torsionEquilibrio) for (const z of v.zonas) { const u = z.torsion.valor / tr.TRdC; if (u > 1) compat++; if (u > peorCompat) { peorCompat = u; quienC = `${id}/${v.indice}/${z.zona} T=${z.torsion.valor.toFixed(1)}`; } } } }
const peores = new Map<string, { u: number; e: string; comb: string }>(); const pend = new Map<string, Set<string>>();
const N = Number(process.argv[3] ?? 1e9); const paso = Math.max(1, Math.ceil(todasElu.length / N)); let usadas = 0;
for (let k = 0; k < todasElu.length; k += paso) { usadas++;
  const uno = Object.create(q); uno.combinaciones = (o: any) => { const r = q.combinaciones(o); if (!r.valido) return r; const elu = o?.situaciones?.some((s: string) => s.startsWith("ELU")); return { ...r, valor: elu ? [todasElu[k]] : r.valor.slice(0, 1) }; };
  for (const id of vigas) { const r = demandasViga(uno, id); if (!r.valido) continue;
    for (const v of r.valor.vanos) { const key = `${id}/${v.indice}`; const a = av[id]?.[v.indice]; if (!a || r.valor.material.tipo !== "hormigon") continue;
      const x = comprobarVano(r.valor, v, armadoViga(a, datos));
      for (const f of x.filas) { const kk = `${key}:${f.id}`; const y = peores.get(kk); if (!y || f.aprovechamiento > y.u) peores.set(kk, { u: f.aprovechamiento, e: f.estado, comb: todasElu[k].id }); }
      for (const y of x.pendientes) (pend.get(key) ?? pend.set(key, new Set()).get(key)!).add(y.motivo); } } }
let sube = 0; const callan: string[] = [], subenL: [number, string][] = [];
for (const [kk, y] of peores) { const i = kk.indexOf(":"); const j = juntos.get(kk.slice(0, i)); const f = j?.filas.find((z: any) => z.id === kk.slice(i + 1)); const u0 = f?.aprovechamiento ?? 0; if (/separacion|barras|spacing|legs|as-m|rho/.test(kk)) continue; if (y.u > u0 * 1.001 + 1e-6) { sube++; subenL.push([y.u / Math.max(u0, 1e-9), `${kk} ${u0.toFixed(3)}→${y.u.toFixed(3)} (${y.comb})`]); if (y.e === "fail" && f?.estado !== "fail") callan.push(`${kk} ${u0.toFixed(3)}→${y.u.toFixed(3)} (${y.comb})`); } }
const pendNuevos = [...pend].flatMap(([k, s]) => [...s].filter((x) => !juntos.get(k)?.pendientes.some((y: any) => y.motivo === x)).map((x) => `${k}: ${x.slice(0, 70)}`));
console.log("F07/08/28 vanos", vanos, "con armado", juntos.size, "vigas con axil", ejeLibre, "combinaciones", usadas, "| filas que una sola combinación sube:", sube, "| fallos callados:", callan.length, callan.slice(0, 6), subenL.sort((a, b) => b[0] - a[0]).slice(0, 4).map((x) => x[1]), "| pendientes callados", pendNuevos.length, pendNuevos.slice(0, 3));
console.log("F20 torsión de compatibilidad: zonas por encima de TRd,c", compat, "peor", peorCompat.toFixed(2), quienC);
// ── Losas y punzonamiento
if (p.modelo.losas?.length) {
  const pl = ok(comprobarLosas(q, undefined, datos, { proponer: true })); const al = armadoPropuestoLosas(pl.valor, undefined);
  for (const l of p.modelo.losas) { const a: any = al[l.id]; if (!a || l.reticular) continue; const dm = (k: string) => a.base[k].diametro; const rec = datos?.recubrimiento ?? 30; const libre = 1000 * l.espesor - 2 * rec - dm("x-inf") - dm("x-sup") - dm("y-inf") - dm("y-sup"); console.log("F26 losa", l.id, "libre entre parrillas", libre, "mm"); }
  const dz = ok(demandasPunzonamiento(q)).valor.demandas; let inv = 0, callaP: string[] = [], cer = 0, tang: string[] = [];
  for (const D of dz) { const L = al[D.losa]; if (!L) continue; const pr = proponerPunzonamiento(D, armadoPunzonamiento(L, undefined, datos)); const ar = armadoPunzonamiento(L, pr.armadura ?? undefined, datos);
    const vol = D.combos.filter((x: any) => x.aFz - Math.abs(x.Fz) >= 1 && x.Fz !== 0 || (x.Fz === 0 && x.aFz >= 1)); if (vol.length) { inv++; const giro = vol.map((x: any) => ({ ...x, Fz: (x.Fz > 0 ? -1 : 1) * (x.aFz - Math.abs(x.Fz)), aFz: 0 })); const r = comprobarPunzonamiento({ ...D, combos: giro }, ar); const V = Math.max(...giro.map((x: any) => Math.abs(x.Fz))); callaP.push(`${D.pilar}/${D.planta} V=${V.toFixed(0)} u=${r.aprovechamiento.toFixed(2)} ${r.cumple ? "cumple" : "NO"}`); }
    if (pr.armadura) { cer++; const k = pr.comprobacion.casos[0]; const n = (k.posicion === "interior" ? 4 : k.posicion === "borde" ? 3 : 2) * pr.armadura.ramas; const fr = k.posicion === "interior" ? 1 : k.posicion === "borde" ? 0.5 : 0.25; const u = (k.posicion === "interior" ? 2 * (k.cx + k.cy) : k.posicion === "borde" ? k.cx + 2 * k.cy : k.cx + k.cy) + fr * 2 * Math.PI * k.alcance; const lim = (k.alcance <= 2 * k.d ? 1.5 : 2) * k.d; if (u / n > lim) tang.push(`${D.pilar}/${D.planta} ${(u / n).toFixed(0)}>${lim.toFixed(0)}`); } }
  console.log("F09 uniones", dz.length, "con inversión", inv, callaP.slice(0, 8), "| F24 con cercos", cer, "tangencial mal", tang.length, tang.slice(0, 5));
}
// ── F19: momento vertical en las bases
let mz = 0, qz = ""; for (const pil of p.modelo.pilares ?? []) { const r = q.reacciones(pil.id); if (!r.valido) continue; const v = r.valor.resultante; for (const cb of todasElu) { const M = q.sup.esLineal(cb.factores) ? Math.abs(q.combinar(v, 6, cb.factores)[5]) : (() => { const x = q.sup.partir(v, 6, cb.factores); return Math.abs(x.estatica[5]) + x.sismo[5]; })(); if (M > mz) { mz = M; qz = `${pil.id} ${cb.id}`; } } }
console.log("F19 mayor Mz en una base", mz.toFixed(1), "kN·m", qz);
