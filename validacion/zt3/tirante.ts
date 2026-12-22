/**
 * Fase ZT3: el tirante de la base de un muro recto. En el cálculo la base va coartada en horizontal y las
 * barras de la zapata no llevan axil: lo que la reacción horizontal acumula a lo largo (menos su media) es
 * el tirante. Aquí, frente al axil de verdad de la zapata y de la base del muro si la base se suelta a lo
 * largo (menos en un nudo), sección a sección, con la carga permanente.
 *   bun validacion/zt3/tirante.ts   (> out_tirante.txt)
 */
import { modeloCalculo, type ProyectoCimentacion } from "../../src/agente/cimentacionCalculo.ts";
import { compilar } from "../../src/compilador/compilar.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { Consultas } from "../../src/compilador/consultas.ts";
import { iniciar } from "../zt/comun.ts";
import { MODELOS_ZT2 } from "../zt/modelos.ts";
await iniciar();
const f = (x: number) => x.toFixed(1).padStart(8);
for (const n of ["pilar-en-muro", "medianera", "medianera-centradoras"])
  for (const h of [0.75, 0.25]) {
    const mc = modeloCalculo(MODELOS_ZT2[n]!() as ProyectoCimentacion, 15000);
    const op = { tamanoMalla: h };
    const c = compilar(mc.modelo, op);
    if (!c.valido) throw new Error("no compila");
    const r = calcular(c.modelo);
    if (!r.valido) throw new Error("no calcula");
    const q = new Consultas(mc.modelo, c, r.casos, op);
    const w = [...mc.cimentacion!.muros.keys()][0]!;
    const pb = q.perfilBaseMuro(w);
    if (!pb.valido) throw new Error("sin perfil");
    const x = pb.valor[0]!;
    const muro = mc.modelo.muros!.find((y) => y.id === w)!;
    const u = [muro.puntos[1]![0] - muro.puntos[0]![0], muro.puntos[1]![1] - muro.puntos[0]![1]];
    const eje = Math.abs(u[0]!) > Math.abs(u[1]!) ? 0 : 1;
    const barras = c.mapeo.barras.flatMap((b, i) => (b.zapata && b.pieza === w ? [i] : []));
    const M = c.modelo as any;
    const nudos = new Set<number>(barras.flatMap((i) => [...M.barras[i].nudos]));
    const centro = [...nudos].sort((a, b) => Math.abs(M.nudos[a][eje ? "y" : "x"] - (muro.puntos[0]![eje]! + u[eje]! / 2)) - Math.abs(M.nudos[b][eje ? "y" : "x"] - (muro.puntos[0]![eje]! + u[eje]! / 2)))[0]!;
    const suelto = { ...M, apoyos: M.apoyos.map((a: any) => (nudos.has(a.nudo) && a.nudo !== centro ? { ...a, coartados: a.coartados.map((y: boolean, i: number) => (i === eje ? false : y)) } : a)) };
    const r2 = calcular(suelto);
    if (!r2.valido) throw new Error(r2.diagnosticos.map((d) => d.mensaje).join());
    const L = x.tributaria.reduce((a, b) => a + b, 0);
    const k = 0;
    const tot = x.porMetro.reduce((a, y, j) => a + y[6 * k + 1]! * x.tributaria[j]!, 0);
    let ac = 0;
    const acum = x.porMetro.map((y, j) => (ac += (y[6 * k + 1]! - tot / L) * x.tributaria[j]!));
    const Nz = barras.map((i) => r2.casos[k]!.esfuerzosBarras[12 * i]!);
    const N0 = barras.map((i) => r.casos[k]!.esfuerzosBarras[12 * i]!);
    console.log(`${n} h ${h}: H neta ${f(tot)}; tirante acumulado máx ${f(Math.max(...acum))} mín ${f(Math.min(...acum))}; axil de la zapata suelta máx ${f(Math.max(...Nz))} mín ${f(Math.min(...Nz))} (coartada ${f(Math.max(...N0))})`);
  }
