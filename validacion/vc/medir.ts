/**
 * Lo medido antes de la fase VC (`docs/fem3d/viento-cubiertas.md` §3): qué hace el viento del anejo D del
 * DB SE-AE en la cubierta de par y nudillo de prueba (`cubiertaParYNudillo`, 6 × 9 m, faldones a 33,7°).
 * El reparto es el que se propone (cada franja del faldón, apoyada de correa en correa), escrito aquí aparte.
 *
 * Uso: `bun validacion/vc/medir.ts` (escribe out_medir.txt).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import { Consultas } from "../../src/compilador/consultas.ts";
import type { CargaFisica, CasoFisico, ModeloFisico } from "../../src/compilador/fisico.ts";
import { comprobarBarras } from "../../src/comprobaciones/barras.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { coeficienteExposicion } from "../../src/normas/cteViento.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { cubiertaParYNudillo } from "../../src/pruebas/barras.ts";
import { casosValidos } from "../../src/pruebas/comparar.ts";

await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
const [A, H, Y0, Y1] = [6, 2, -0.5, 9.5];
const alfa = Math.atan(H / (A / 2));
const h = 5;
const e = Math.min(Y1 - Y0, 2 * h);
const entre = (a: number, b: number, t: number) => a + (b - a) * t;
const t = ((alfa * 180) / Math.PI - 30) / 15;
/** Tabla D.6 interpolada entre 30° y 45°: [cpe,10 succión, presión], [cpe,1 succión, presión]. */
const D6a = { F: [[-0.5, 0], [0.7, 0.7], [-1.5, 0], [0.7, 0.7]], G: [[-0.5, 0], [0.7, 0.7], [-1.5, 0], [0.7, 0.7]], H: [[-0.2, 0], [0.4, 0.6], [-0.2, 0], [0.4, 0.6]], I: [[-0.4, -0.2], [0, 0], [-0.4, -0.2], [0, 0]], J: [[-0.5, -0.3], [0, 0], [-0.5, -0.3], [0, 0]] } as const;
const D6b = { F: [[-1.1, -1.1], [-1.5, -1.5]], G: [[-1.4, -1.4], [-2, -2]], H: [[-0.8, -0.9], [-1.2, -1.2]], I: [[-0.5, -0.5], [-0.5, -0.5]] } as const;
const c10a = (z: keyof typeof D6a, presion: boolean, local: boolean) => ((p) => entre(p[0], p[1], t))(D6a[z][(local ? 2 : 0) + (presion ? 1 : 0)] as readonly [number, number]);
const c10b = (z: keyof typeof D6b, local: boolean) => ((p) => entre(p[0], p[1], t))(D6b[z][local ? 1 : 0] as readonly [number, number]);

type Campo = (izq: boolean, x: number, y: number) => number;
/** Las correas de cada faldón (en x) y la hilera. */
const CORREAS = { izq: [[1, "CO10"], [2.4, "CO24"], [3, "HI"]], der: [[5, "CO50"], [3.6, "CO36"], [3, "HI"]] } as const;

/** La carga normal de un faldón (coeficiente por zonas) a sus correas: vanos simples y el vuelo del alero, por estática. */
function repartir(caso: string, q: number, cpe: Campo, xs: readonly number[], ys: readonly number[]): CargaFisica[] {
  const r: CargaFisica[] = [];
  for (const lado of ["izq", "der"] as const) {
    const izq = lado === "izq";
    const u = (x: number) => (izq ? x : A - x);
    const ap = CORREAS[lado].map(([x, id]) => ({ s: u(x), id }));
    const cortes = [...new Set([0, 3, ...ap.map((a) => a.s), ...xs])].filter((s) => s >= 0 && s <= 3).sort((a, b) => a - b);
    for (let j = 0; j + 1 < ys.length; j++) {
      const ym = (ys[j]! + ys[j + 1]!) / 2;
      const R = ap.map(() => 0);
      for (let i = 0; i + 1 < cortes.length; i++) {
        const [a, b] = [cortes[i]!, cortes[i + 1]!];
        const m = (a + b) / 2;
        const P = (cpe(izq, m, ym) * q * (b - a)) / Math.cos(alfa);
        const k = Math.min(Math.max(ap.findIndex((x) => x.s > m), 1), ap.length - 1);
        const w = (m - ap[k - 1]!.s) / (ap[k]!.s - ap[k - 1]!.s);
        R[k - 1]! += P * (1 - w);
        R[k]! += P * w;
      }
      const n: [number, number, number] = [izq ? Math.sin(alfa) : -Math.sin(alfa), 0, -Math.cos(alfa)];
      ap.forEach((x, k) => {
        if (Math.abs(R[k]!) < 1e-12) return;
        const [L0, L1] = x.id === "HI" ? [0, 9] : [Y0, Y1];
        const [d, f] = [Math.max(ys[j]!, L0), Math.min(ys[j + 1]!, L1)];
        if (f - d > 1e-9) r.push({ tipo: "barra", id: `${caso}-${x.id}-${lado}${j}`, caso, barra: x.id, ejes: "global", q: n.map((c) => c * R[k]!) as never, desde: d - L0, hasta: f - L0 });
      });
    }
  }
  return r;
}

const qe = 0.42 * coeficienteExposicion(h, "IV");
const zonaX = (barl: boolean, s: number, y: number) => (barl ? (s < e / 10 ? (y < Y0 + e / 4 || y > Y1 - e / 4 ? "F" : "G") : "H") : 3 - s < e / 10 ? "J" : "I") as keyof typeof D6a;
const zonaY = (dist: number, s: number) => (dist < e / 10 ? (s < e / 4 ? "F" : "G") : dist < e / 2 ? "H" : "I") as keyof typeof D6b;
/** `plano`: en todo el faldón, el pésimo de sus zonas (la lectura más dura del art. 3.3.5-2). */
interface Opcion { local: boolean; interior: number[]; plano?: boolean; cm?: number }
function conViento(o: Opcion): ModeloFisico {
  const f = base(o.cm);
  const casos: CasoFisico[] = [];
  const cargas: CargaFisica[] = [];
  const poner = (id: string, direccion: "X" | "Y", signo: 1 | -1, c: Campo, xs: number[], ys: number[]) => {
    for (const cpi of o.interior) {
      const caso = `${id}${o.interior.length > 1 ? (cpi > 0 ? "i+" : "i-") : ""}`;
      casos.push({ id: caso, accion: { tipo: "W", direccion, signo, familia: "viento", psi: "viento" } });
      cargas.push(...repartir(caso, qe, (i, x, y) => c(i, x, y) - cpi, xs, ys));
    }
  };
  for (const signo of [1, -1] as const) {
    for (const [pb, ps] of [[false, false], [true, false], [true, true], [false, true]] as const)
      poner(`W${signo > 0 ? "+" : "-"}X${pb ? "p" : "s"}${ps ? "0" : "s"}`, "X", signo, (izq, s, y) => ((barl) => c10a(o.plano ? (barl ? "F" : "J") : zonaX(barl, s, y), barl ? pb : ps, o.local))(izq === signo > 0), [e / 10, 3 - e / 10], [Y0, Y0 + e / 4, Y1 - e / 4, Y1]);
    const cortes = signo > 0 ? [Y0, Y0 + e / 10, Y0 + e / 2, Y1] : [Y0, Y1 - e / 2, Y1 - e / 10, Y1];
    poner(`W${signo > 0 ? "+" : "-"}Y`, "Y", signo, (_, s, y) => c10b(o.plano ? "G" : zonaY(signo > 0 ? y - Y0 : Y1 - y, s), o.local), [e / 4], [...new Set(cortes)].sort((a, b) => a - b));
  }
  return { ...f, casos: [...f.casos, ...casos], cargas: [...(f.cargas ?? []), ...cargas] };
}

/** La cubierta de prueba con `cm` veces su carga muerta (1: teja, 0,6 kN/m²; 0,35: panel, 0,2), sin segundo orden (§3.3 del plan). */
function base(cm = 1): ModeloFisico {
  const f = cubiertaParYNudillo();
  return { ...f, acciones: { segundoOrden: { amplificar: false } }, cargas: f.cargas!.map((c) => (c.caso === "CM" && c.tipo === "barra" ? { ...c, q: c.q.map((x) => x * cm) as never } : c)) };
}

const l: string[] = [];
const decir = (s: string) => (l.push(s), console.log(s));
decir(`qe = ${qe.toFixed(3)} kN/m² (zona A, aspereza IV, h = 5 m), pendiente ${((alfa * 180) / Math.PI).toFixed(1)}°, e = ${e} m`);
const variantes: [string, ModeloFisico][] = [
  ["teja, sin viento", base()],
  ["teja, zonas con cpe,10", conViento({ local: false, interior: [0] })],
  ["teja, zonas con cpe,1", conViento({ local: true, interior: [0] })],
  ["teja, el pésimo en todo el faldón", conViento({ local: false, interior: [0], plano: true })],
  ["teja, zonas e interior +0,7/−0,5", conViento({ local: false, interior: [0.7, -0.5] })],
  ["panel, sin viento", base(0.35)],
  ["panel, zonas con cpe,10", conViento({ local: false, interior: [0], cm: 0.35 })],
  ["panel, zonas e interior +0,7/−0,5", conViento({ local: false, interior: [0.7, -0.5], cm: 0.35 })],
];
for (const [nombre, f0] of variantes)
  for (const zona of nombre.endsWith("sin viento") ? [1] : [1, 0.52 / 0.42 * coeficienteExposicion(h, "II") / coeficienteExposicion(h, "IV")]) {
    const f: ModeloFisico = { ...f0, cargas: f0.cargas!.map((c) => (c.caso.startsWith("W") && c.tipo === "barra" ? { ...c, q: c.q.map((x) => x * zona) as never } : c)) };
    const c = compilar(f);
    if (!c.valido) throw new Error(nombre + JSON.stringify(c.diagnosticos.filter((d) => d.severidad === "error").slice(0, 3)));
    const r = calcular(c.modelo);
  
    const q = new Consultas(f, c, casosValidos(r));
    const cs = q.combinaciones({ propositos: ["ELU-PT"] } as never);
    if (!cs.valido) throw new Error(JSON.stringify(cs.diagnosticos));
    // Las comprobaciones, con el segundo orden de siempre: así se ve también lo que hace con estos casos
    const { acciones: _a, ...conSO } = f;
    void _a;
    const q2 = new Consultas(conSO, c, casosValidos(r));
    const cb = comprobarBarras(q2);
    const so = q2.segundoOrden();
    const g = so.valido ? Math.max(1, ...((so.valor as unknown as { hipotesis?: { gammaMax?: number; gamma?: number }[] }).hipotesis ?? []).map((x) => x.gammaMax ?? x.gamma ?? 1)) : NaN;
    const eta = (p: string) => (cb.valido ? Math.max(0, ...cb.valor.barras.filter((b) => b.barra.startsWith(p)).map((b) => b.aprovechamiento ?? NaN)).toFixed(2) : "—");
    if (!cb.valido) decir(`  (con el segundo orden: ${cb.diagnosticos[0]!.mensaje.slice(0, 110)}…)`);
    if (process.argv.includes("--ver")) console.log(g, JSON.stringify(so).slice(0, 900));
    // La menor carga vertical que un pilar recibe de la cubierta (su reacción menos su peso) y la de toda ella
    const peso = 0.25 * 0.25 * 3 * 25;
    const Rs = (f.pilares ?? []).map((p) => q.reacciones(p.id)).map((x) => (x.valido ? x.valor.resultante : new Float64Array(0)));
    let [menor, total] = [Infinity, Infinity];
    for (const k of cs.valor) {
      const g = k.factores[0]!;
      const N = Rs.map((R) => k.factores.reduce((a, x, i) => a + x * (R[6 * i + 2] ?? 0), 0) - g * peso);
      menor = Math.min(menor, ...N);
      total = Math.min(total, N.reduce((a, b) => a + b, 0));
    }
    decir(`${nombre}${zona === 1 ? "" : ` × ${zona.toFixed(2)} (zona C, aspereza II)`}: ${f.casos.length} casos, ${cs.valor.length} combinaciones de ELU; pares ${eta("P")}, nudillos ${eta("NU")}, correas ${eta("CO")}, hilera ${eta("HI")}, diagonales ${eta("AR")}; menor carga en un pilar ${menor.toFixed(1)} kN, en todos ${total.toFixed(1)} kN`);
  }
writeFileSync(join(import.meta.dirname, "out_medir.txt"), l.join("\n") + "\n");
