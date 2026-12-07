// E1: el edificio de 3x3 con viento. Estática a mano de cada centradora (cadena esquina→medianera→centro)
// frente a lo que da comprobarZapatas; equilibrio global; giro 90° del edificio.
import { consultas, nucleo, n } from "./comun.ts";
import { edificioZapatas } from "D:/PROGRAMACION/Concreta FEM/validacion/co/modelosZapatas.ts";
import { OBRA, ZAPATAS_BORDE } from "D:/PROGRAMACION/Concreta FEM/validacion/co/medirCentradoras.ts";
import { armadoPropuestoVigasCimentacion, armadoPropuestoZapatas, comprobarZapatas } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/zapatas.ts";
import { demandasZapata } from "D:/PROGRAMACION/Concreta FEM/src/comprobaciones/demandas/zapatas.ts";

await nucleo();
for (const giro of [0, 90, 30]) {
  const q = consultas(edificioZapatas(giro ? { giro } : {}));
  const p = comprobarZapatas(q, ZAPATAS_BORDE, OBRA, { proponer: true });
  if (!p.valido) throw new Error("x");
  console.log(`\n## giro ${giro}: ${JSON.stringify(p.valor.resumen)} ${JSON.stringify(p.valor.resumenVigas)}`);
  for (const z of p.valor.zapatas) console.log(z.pilar, z.tipo, z.texto, n(z.aprovechamiento, 4), z.cumple, z.pendientes.map((x) => x.motivo).join(";"));
  for (const v of p.valor.vigas ?? []) console.log(v.id, `${v.de}→${v.a}`, n(v.luz, 3), n(v.libre, 3), n(v.cortante, 3), n(v.momento, 3), v.texto, n(v.aprovechamiento, 4), v.cumple, v.pendientes.map((x) => x.motivo).join(";"));
  if (giro) continue;
  // ── A mano: por combinación (lineales: viento), en los ejes de cada zapata ─────────────────────
  const Z = Object.fromEntries(p.valor.zapatas.map((z) => [z.pilar, z.zapata!]));
  const D = Object.fromEntries(p.valor.zapatas.map((z) => { const d = demandasZapata(q, z.pilar); if (!d.valido) throw new Error("d"); return [z.pilar, d.valor]; }));
  const pos = (id: string) => D[id]!.punto;
  // descarga a mano de la zapata e, con el axil de su pilar modificado por dNin (por combinación)
  type Carga = { comb: string; N: number; Mx: number; My: number };
  const descargaMano = (e: string, c: Carga): Record<string, number> => {
    const z = Z[e]!;
    const ls = z.linderos ?? [];
    // excentricidad del cdg respecto al pilar, en ejes globales (giro 0 ⇒ ejes zapata = globales)
    let [ex, ey] = [0, 0];
    for (const l of ls) { const s = l[0] === "+" ? 1 : -1; if (l[1] === "x") ex = s * (0.4 / 2 - z.B! / 2); else ey = s * (0.4 / 2 - z.L! / 2); }
    // vigas: por dirección global
    const vx = (z.centradoras ?? []).find((i) => Math.abs(pos(i)[1]! - pos(e)[1]!) < 1e-6);
    const vy = (z.centradoras ?? []).find((i) => Math.abs(pos(i)[0]! - pos(e)[0]!) < 1e-6);
    // posición con signo de los pilares interiores respecto al pilar e
    const lx = vx ? pos(vx)[0]! - pos(e)[0]! : 0;
    const ly = vy ? pos(vy)[1]! - pos(e)[1]! : 0;
    // Equilibrio 3D: N abajo en (0,0) con momentos vector (Mx, My) sobre la zapata; R arriba en (ex, ey);
    // Fx abajo en (lx, 0) (el pilar interior empuja la viga hacia abajo = lo levanta), Fy abajo en (0, ly)
    // ΣFz: R = N + Fx + Fy. Momento según y (vector): fuerza hacia abajo F en x da My = +F·x ... (r×F)_y = -x·Fz = x·F
    //   My_total = My + Fx·lx − R·ex = 0 (si hay viga x)
    // Momento según x: (r×F)_x = y·Fz = −y·F:  Mx − Fy·ly + R·ey = 0 (si hay viga y)
    // Sistema lineal en R, Fx, Fy
    let R: number, Fx = 0, Fy = 0;
    if (vx && vy) {
      // Fx = (R ex − My)/lx ; Fy = (R ey + Mx)/ly ; R = N + Fx + Fy
      R = (c.N - c.My / lx + c.Mx / ly) / (1 - ex / lx - ey / ly);
      Fx = (R * ex - c.My) / lx; Fy = (R * ey + c.Mx) / ly;
    } else if (vx) { R = (c.N - c.My / lx) / (1 - ex / lx); Fx = (R * ex - c.My) / lx; }
    else if (vy) { R = (c.N + c.Mx / ly) / (1 - ey / ly); Fy = (R * ey + c.Mx) / ly; }
    else R = c.N;
    return { ...(vx ? { [vx]: Fx } : {}), ...(vy ? { [vy]: Fy } : {}), R };
  };
  const cargasDe = (id: string, grupo: "geo" | "elu") => D[id]!.cargas(Z[id]!.h!)[grupo];
  const orden = ["P1", "P3", "P7", "P9", "P2", "P4", "P6", "P8", "P5"];
  for (const grupo of ["geo", "elu"] as const) {
    const combs = cargasDe("P5", grupo).map((c) => c.comb);
    const maxV = new Map<string, number>();
    let peorEq = 0;
    const minmax = new Map<string, [number, number]>();
    for (const comb of combs) {
      const dNin = new Map<string, number>();
      let sumR = 0, sumN = 0;
      for (const e of orden) {
        const c0 = cargasDe(e, grupo).find((x) => x.comb === comb)!;
        sumN += c0.N;
        const con = { ...c0, N: c0.N - (dNin.get(e) ?? 0) };
        const r = descargaMano(e, con);
        const rSin = descargaMano(e, c0);
        sumR += r.R!;
        for (const [k, v] of Object.entries(r)) if (k !== "R") {
          dNin.set(k, (dNin.get(k) ?? 0) + v);
          const key = `${e}→${k}`;
          maxV.set(key, Math.max(maxV.get(key) ?? 0, Math.abs(v), Math.abs(rSin[k]!)));
          const mm = minmax.get(key) ?? [Infinity, -Infinity];
          minmax.set(key, [Math.min(mm[0], v, rSin[k]!), Math.max(mm[1], v, rSin[k]!)]);
        }
      }
      peorEq = Math.max(peorEq, Math.abs(sumR - sumN));
    }
    console.log(`\n[${grupo}] equilibrio global a mano ΣR − ΣN (máx abs): ${peorEq.toExponential(2)}`);
    if (grupo === "elu") for (const v of p.valor.vigas!) console.log(`  ${v.de}→${v.a}: V código ${n(v.cortante, 4)}  a mano ${n(maxV.get(`${v.de}→${v.a}`), 4)}  dif ${(v.cortante! - maxV.get(`${v.de}→${v.a}`)!).toExponential(2)}`);
    else for (const z of p.valor.zapatas) for (const d of z.descargas ?? []) { const mm = minmax.get(`${d.de}→${z.pilar}`)!; console.log(`  ${d.de}→${z.pilar}: código ${n(d.minima, 4)}…${n(d.maxima, 4)}  a mano ${n(mm[0], 4)}…${n(mm[1], 4)}`); }
  }
  // lo propuesto, como del proyecto, con las vigas dadas al revés (de↔a)
  const zapatas = armadoPropuestoZapatas(p.valor, ZAPATAS_BORDE);
  const vigas = armadoPropuestoVigasCimentacion(p.valor, undefined);
  const alreves = Object.fromEntries(Object.entries(vigas).map(([k, v]) => [k, { ...v, de: v.a, a: v.de }]));
  const k1 = comprobarZapatas(q, zapatas, OBRA, { vigas });
  const k2 = comprobarZapatas(q, zapatas, OBRA, { vigas: alreves });
  if (!k1.valido || !k2.valido) throw new Error("k");
  console.log("\nde↔a:", JSON.stringify(k1.valor.vigas!.map((v) => [v.id, v.cumple, v.aprovechamiento])) === JSON.stringify(k2.valor.vigas!.map((v) => [v.id, v.cumple, v.aprovechamiento])) ? "igual" : "DISTINTO");
}
