/**
 * Los modelos 01, 02 y 03 del encargo, como se entregaron (`entregado.ts`), frente a los listados de
 * CYPECAD 2027 (`leer_entrega.py`), con el análisis: sumatorio por planta, sismo, segundo orden,
 * pilares por hipótesis, deformada de la losa (01A y 03) y envolventes de las vigas.
 *
 *   bun validacion/sombra/encargo/comparar.ts <01A|01B|01C|02A|02B|03> [h]      escribe out_<variante>[-h<h>].txt
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { triangulosCuadrilatero, valorEnTriangulo } from "../../../src/agente/render/isovalores.ts";
import { valoresCampo } from "../../../src/agente/render/resultados.ts";
import type { Vec2 } from "../../../src/compilador/fisico.ts";
import { sha256 } from "../../../src/compilador/huella.ts";
import { correlacionCqc } from "../../../src/motor/espectral.ts";
import { iniciarNucleo } from "../../../src/nucleo/index.ts";
import { Sesion } from "../../../src/visor/sesion.ts";

const AQUI = import.meta.dirname;
const WASM = readFileSync(join(AQUI, "..", "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm"));
await iniciarNucleo(WASM);
const V = process.argv[2]!;
const h = process.argv[3];
const cy = JSON.parse(readFileSync(join(AQUI, ".datos", `cype-${V}.json`), "utf8"));
const proyecto = JSON.parse(readFileSync(join(AQUI, ".datos", `e-${V}`, "proyecto.json"), "utf8"));
if (h) proyecto.opciones = { ...proyecto.opciones, tamanoMalla: Number(h) };
const a = Sesion.abrir(JSON.stringify(proyecto), sha256(new Uint8Array(WASM)));
if (!a.valido) throw new Error(JSON.stringify(a.diagnosticos));
const s = a.sesion;
const k = await s.calcular();
if (!k.ok) throw new Error(JSON.stringify(k.diagnosticos));
const q = s.q!;
const ids = q.fisico.casos.map((c) => c.id);
const out: string[] = [];
const log = (l = "") => void (out.push(l), console.log(l));
const f1 = (v: number) => v.toFixed(1);
const pc = (m: number, c: number) => (Math.abs(c) < 1e-9 ? "—" : `${((m / c - 1) * 100).toFixed(1)} %`);
const med = (xs: number[]) => (xs.length ? [...xs].sort((x, y) => x - y)[Math.floor(xs.length / 2)]! : NaN);
const plantas = V === "03" ? { "Planta 1": "F1", Cubierta: "F2" } : V.startsWith("01") ? { "Planta baja": "F1", "Planta 1": "F2", Cubierta: "F3" } : { "Planta 1": "F1", "Planta 2": "F2", "Planta 3": "F3", "Planta 4": "F4", Cubierta: "F5" };
const P = plantas as unknown as Record<string, string>;
const caso = (x: string): string | null => {
  if (x === "Peso propio") return "PP";
  if (x === "Cargas muertas") return "CM";
  if (x === "Sobrecarga de uso") return "Qa";
  const w = /^Viento ([+-][XY]) exc\.([+-])$/.exec(x);
  return w ? `W${w[1]}${w[2]}e` : null;
};
const uno = (id: string) => Float64Array.from(ids, (x) => (x === id ? 1 : 0));
log(`# ${proyecto.nombre} frente a CYPECAD 2027${h ? `, malla de ${h} m` : ""}\n`);

// ── Sismo ──
let periodos: number[] = [];
if (cy.sismo) {
  const mo = q.modos(), si = q.sismo();
  if (!mo.valido || !si.valido) throw new Error("sin modos");
  periodos = cy.sismo.modos.map((m: { T: number }) => m.T);
  log(`## Sismo\nModo | T CYPE | T motor | dif. | Mx CYPE / motor (%) | My CYPE / motor (%)`);
  mo.valor.modos.slice(0, periodos.length).forEach((m, i) => {
    const c = cy.sismo.modos[i];
    log(`${i + 1} | ${c.T.toFixed(3)} | ${m.periodo.toFixed(4)} | ${pc(m.periodo, c.T)} | ${f1(100 * c.Mx)} / ${f1(100 * m.masaEfectiva[0]!)} | ${f1(100 * c.My)} / ${f1(100 * m.masaEfectiva[1]!)}`);
  });
  log(`\nDirección | planta | cortante CYPE / motor | dif. | fuerza equivalente CYPE / motor`);
  for (const d of si.valor.direcciones)
    for (const [pc0, id] of Object.entries(P)) {
      const n = d.niveles.find((x) => x.plantas.includes(id));
      const c = cy.sismo.cortantes[d.eje]?.[pc0];
      if (n && c) log(`${d.eje} | ${id} | ${f1(c[`Q${d.eje.toLowerCase()}`])} / ${f1(n.cortante)} | ${pc(n.cortante, c[`Q${d.eje.toLowerCase()}`])} | ${f1(c[`F${d.eje.toLowerCase()}`])} / ${f1(n.fuerza)}`);
    }
  log();
}

// ── Segundo orden ──
if (cy.estabilidad) {
  const so = q.segundoOrden();
  log(`## Segundo orden`);
  if (so.valido && so.valor) {
    log(`Hipótesis | M vuelco CYPE / motor (kN·m) | M_Pδ por PP, CM, Qa: CYPE | motor (con el multiplicador)`);
    writeFileSync(join(AQUI, ".datos", `so-${V}.json`), JSON.stringify(so.valor, null, 1));
    log("  el detalle por hipótesis, en .datos/so-<variante>.json (M vuelco y M_Pδ de cada una)");
  } else log(JSON.stringify(so).slice(0, 300));
  log(`CYPE, relación máxima: ${JSON.stringify(cy.estabilidad.relacion)}`);
  const comb = q.combinaciones() as unknown as { valido: boolean; valor?: { amplificacion?: { caso: string; coeficiente: number }[] }[] } | { amplificacion?: { caso: string; coeficiente: number }[] }[];
  const lista = (Array.isArray(comb) ? comb : (comb.valor ?? [])) as { amplificacion?: { caso: string; coeficiente: number }[] }[];
  const mx: Record<string, number> = {};
  for (const c of lista) for (const a of c.amplificacion ?? []) mx[a.caso] = Math.max(mx[a.caso] ?? 0, a.coeficiente);
  log(`Motor, γz máximo: ${Object.entries(mx).map(([i, g]) => `${i} ${g.toFixed(3)}`).join(", ")}\n`);
}

// ── Pilares por hipótesis y sumatorio ──
const COMP = ["N", "Mx", "My", "Qx", "Qy", "T"] as const;
const UMBRAL = [5, 2, 2, 1, 1, 0.5];
const ejes = (v: ArrayLike<number>) => [-v[0]!, v[4]!, -v[5]!, v[2]!, -v[1]!, v[3]!];
if (cy.hipotesis) {
  const cqc = (xs: number[]) => {
    let t = 0;
    for (let i = 0; i < xs.length; i++) for (let j = 0; j < xs.length; j++) t += correlacionCqc(periodos[i]!, periodos[j]!, 0.05) * xs[i]! * xs[j]!;
    return Math.sqrt(Math.max(0, t));
  };
  const g: Record<string, { r: number[]; sg: number; c: number; d: number[]; peor: string; peorV: number }> = {};
  const anota = (cl: string, c: number, m: number, u: number, donde: string) => {
    if (Math.abs(c) < u) return;
    const o = (g[cl] ??= { r: [], sg: 0, c: 0, d: [], peor: "", peorV: 0 });
    o.r.push(m / c - 1);
    o.d.push(m - c);
    if (Math.sign(m) !== Math.sign(c)) o.sg++;
    if (Math.abs(m / c - 1) > o.peorV) (o.peorV = Math.abs(m / c - 1)), (o.peor = `${donde}: ${f1(c)} / ${f1(m)}`);
  };
  const suma: Record<string, number[]> = {};
  const nfilas: string[] = [];
  for (const [pid, porTramo] of Object.entries(cy.hipotesis as Record<string, Record<string, Record<string, { base: number[]; cabeza: number[] }>>>)) {
    const t = q.pilar(pid);
    if (!t.valido) throw new Error(JSON.stringify(t.diagnosticos));
    for (const [pl, hips] of Object.entries(porTramo)) {
      const tr = t.valor.find((x) => x.planta === P[pl])!;
      for (const pos of ["base", "cabeza"] as const) {
        const de = (id: string) => ejes(q.combinar(tr[pos].esfuerzos, 6, uno(id)));
        for (const [hi, v] of Object.entries(hips)) {
          const id = caso(hi);
          if (!id) continue;
          const m = de(id);
          const tipo = hi.startsWith("Viento") ? "viento" : "gravitatorias";
          COMP.forEach((c, i) => anota(`${tipo}, ${c}`, v[pos][i]!, m[i]!, UMBRAL[i]!, `${pid} ${P[pl]} ${pos} ${id}`));
          if (pos === "base") {
            const o = (suma[`${P[pl]}|${id}`] ??= [0, 0, 0, 0, 0, 0]);
            [0, 3, 4].forEach((i, j) => ((o[2 * j]! += v.base[i]!), (o[2 * j + 1]! += m[i]!)));
          }
        }
        if (periodos.length)
          for (const e of ["X", "Y"]) {
            const ms = Object.keys(hips).filter((x) => x.startsWith(`Sismo ${e} Modo`)).sort((x, y) => Number(x.split(" ").pop()) - Number(y.split(" ").pop()));
            const m = de(`E${e}+e`).map(Math.abs);
            COMP.forEach((c, i) => {
              const principal = e === "X" ? c === "Mx" || c === "Qx" : c === "My" || c === "Qy";
              anota(`sismo, ${c === "N" || c === "T" ? c : `${c[0]} ${principal ? "de su dirección" : "de la otra"}`}`, cqc(ms.map((x) => hips[x]![pos][i]!)), m[i]!, UMBRAL[i]!, `${pid} ${P[pl]} ${pos} E${e}`);
            });
          }
      }
      if (pl === Object.keys(P)[0]) {
        const de = (id: string) => ejes(q.combinar(tr.base.esfuerzos, 6, uno(id)))[0]!;
        const c = ["Peso propio", "Cargas muertas", "Sobrecarga de uso"].map((x) => hips[x]!.base[0]!);
        const m = ["PP", "CM", "Qa"].map(de);
        nfilas.push(`${pid} | ${c.map((x, i) => `${f1(x)} / ${f1(m[i]!)}`).join(" | ")} | ${pc(m[0]! + m[1]! + m[2]!, c[0]! + c[1]! + c[2]!)}`);
      }
    }
  }
  log(`## Suma de los pilares por planta (base de cada tramo), CYPE / motor\nPlanta | caso | N | Qx | Qy`);
  for (const [cl, o] of Object.entries(suma)) if (/PP|CM|Qa|W\+X\+|W\+Y\+/.test(cl)) log(`${cl.replace("|", " | ")} | ${f1(o[0]!)} / ${f1(o[1]!)} (${pc(o[1]!, o[0]!)}) | ${f1(o[2]!)} / ${f1(o[3]!)} | ${f1(o[4]!)} / ${f1(o[5]!)}`);
  log(`\n## Axil de los pilares en la base, CYPE / motor (kN)\nPilar | PP | CM | Qa | suma`);
  nfilas.forEach((x) => log(x));
  log(`\n## Pilares por hipótesis (base y cabeza)\nGrupo | valores | motor/CYPE − 1: mediana | |dif.| mediana | |dif.| p90 | dif. absoluta mediana y máxima | signo distinto | la peor`);
  for (const [cl, o] of Object.entries(g).sort()) {
    const ab = o.r.map(Math.abs).sort((x, y) => x - y), da = o.d.map(Math.abs).sort((x, y) => x - y);
    log(`${cl} | ${o.r.length} | ${(100 * med(o.r)).toFixed(1)} % | ${(100 * med(ab)).toFixed(1)} % | ${(100 * ab[Math.floor(0.9 * ab.length)]!).toFixed(1)} % | ${med(da).toFixed(2)}; ${da[da.length - 1]!.toFixed(1)} | ${o.sg} | ${o.peor}`);
  }
  log();
}

// ── Deformada de la losa (01A y 03) ──
if (cy.nudos) {
  log(`## Desplazamiento vertical en los nudos de la losa, por hipótesis (mm)\nPlanta | caso | nudos | mínimo CYPE / motor | mediana de motor/CYPE (nudos por encima del 40 % del mayor) | percentiles 5 y 95`);
  const c = s.compilado!;
  for (const [pl, ns] of Object.entries(cy.nudos as Record<string, { x: number; y: number; uz: Record<string, number> }[]>))
    for (const [n, id] of [["1", "PP"], ["2", "CM"], ["3", "Qa"]] as const) {
      const { laminas, v } = valoresCampo(s.rr!, P[pl]!, "uz", uno(id));
      const pts = laminas.map((l) => c.modelo.laminas![l]!.nudos.map((x): Vec2 => [c.modelo.nudos[x]!.x, c.modelo.nudos[x]!.y]));
      const cajas = pts.map((p) => [Math.min(...p.map((w) => w[0])), Math.min(...p.map((w) => w[1])), Math.max(...p.map((w) => w[0])), Math.max(...p.map((w) => w[1]))]);
      const en = (x: number, y: number): number | null => {
        for (let i = 0; i < pts.length; i++) {
          const b = cajas[i]!;
          if (x < b[0]! - 1e-6 || x > b[2]! + 1e-6 || y < b[1]! - 1e-6 || y > b[3]! + 1e-6) continue;
          const w = [v[4 * i]!, v[4 * i + 1]!, v[4 * i + 2]!, v[4 * i + 3]!] as [number, number, number, number];
          if (w.some(Number.isNaN)) continue;
          for (const t of triangulosCuadrilatero(pts[i]! as never, w)) {
            const r = valorEnTriangulo(t, [x, y]);
            if (r !== null) return r;
          }
        }
        return null;
      };
      const pares = ns.map((z) => [z.uz[n]!, en(z.x, z.y)] as const).filter((z): z is readonly [number, number] => z[1] !== null);
      const mn = Math.min(...pares.map((z) => z[0]));
      const r = pares.filter((z) => z[0] < 0.4 * mn).map((z) => z[1] / z[0]).sort((x, y) => x - y);
      log(`${P[pl]} | ${id} | ${pares.length} | ${mn.toFixed(3)} / ${Math.min(...pares.map((z) => z[1])).toFixed(3)} | ${med(r).toFixed(3)} (${r.length}) | ${r[Math.floor(0.05 * r.length)]!.toFixed(3)} y ${r[Math.floor(0.95 * r.length)]!.toFixed(3)}`);
    }
  log();
}

// ── Vigas: envolventes por tercios ──
if (cy.vigas) {
  log(`## Vigas: extremos de las envolventes de cada tramo (caras de los pilares), CYPE / motor`);
  const tot: Record<string, number[]> = {};
  log(`Planta | tramo | situación | M− inicio | M+ vano | M− fin | V inicio | V fin`);
  const xy: Record<string, Vec2> = Object.fromEntries((proyecto.modelo.pilares as { id: string; x: number; y: number }[]).map((p) => [p.id, [p.x, p.y]]));
  for (const [pl, trs] of Object.entries(cy.vigas as Record<string, Record<string, Record<string, Record<string, (number | null)[]>>>>)) {
    const planta = P[pl];
    if (!planta) continue;
    for (const [tr, d] of Object.entries(trs)) {
      const [i, j] = tr.split("-").map((x) => xy[x]!) as [Vec2, Vec2];
      const viga = (proyecto.modelo.vigas as { id: string; planta: string; puntos: Vec2[] }[]).find((v) => v.planta === planta && ((Math.hypot(v.puntos[0]![0] - i[0], v.puntos[0]![1] - i[1]) < 0.35 && Math.hypot(v.puntos[1]![0] - j[0], v.puntos[1]![1] - j[1]) < 0.35)));
      if (!viga) { log(`${planta} ${tr}: sin viga`); continue; }
      for (const [sit, clave] of [["ELU-PT", "persistentes"], ["ELU-SIS", "sismicas"]] as const) {
        const e = d[clave]!;
        if (!e["Mmín"]) continue;
        const conj = s.conjunto({ tipo: "situaciones", situaciones: [sit] }, "esfuerzos");
        if (!conj.valido) continue;
        const ext = [0, 1, 2].map(() => ({ minM: Infinity, maxM: -Infinity, V: 0 }));
        for (const fac of conj.valor.factores) {
          const z = q.vanoZonas(viga.id, 0, fac, [1 / 3, 2 / 3]);
          if (!z.valido) throw new Error(`${viga.id}: ${JSON.stringify(z.diagnosticos)}`);
          z.valor.forEach((e2, i) => {
            const o = ext[i]!;
            o.minM = Math.min(o.minM, e2.minMy.valor);
            o.maxM = Math.max(o.maxM, e2.maxMy.valor);
            o.V = Math.max(o.V, Math.abs(e2.maxVz.valor), Math.abs(e2.minVz.valor));
          });
        }
        const fila: [string, number | null, number][] = [
          ["M−", e["Mmín"]![0]!, ext[0]!.minM], ["M+", Math.max(...(e["Mmáx"] as number[]).map((v) => v ?? 0)), Math.max(...ext.map((x) => x.maxM))], ["M−", e["Mmín"]![2]!, ext[2]!.minM],
          ["V", e["Vmáx"]![0]!, ext[0]!.V], ["V", Math.abs(e["Vmín"]![2] ?? 0), ext[2]!.V],
        ];
        for (const [c, x, y] of fila) if (x !== null && Math.abs(x) > 5) (tot[`${sit} ${c}`] ??= []).push(y / x - 1);
        log(`${planta} | ${tr} | ${sit} | ${fila.map(([, x, y]) => `${x === null ? "—" : f1(x)} / ${f1(y)}`).join(" | ")}`);
      }
    }
  }
  log(`\nGrupo | valores | motor/CYPE − 1: mediana | |dif.| mediana | máximo`);
  for (const [c, xs] of Object.entries(tot)) log(`${c} | ${xs.length} | ${(100 * med(xs)).toFixed(1)} % | ${(100 * med(xs.map(Math.abs))).toFixed(1)} % | ${(100 * Math.max(...xs.map(Math.abs))).toFixed(1)} %`);
}
writeFileSync(join(AQUI, `out_${V}${h ? `-h${h}` : ""}.txt`), out.join("\n") + "\n");
