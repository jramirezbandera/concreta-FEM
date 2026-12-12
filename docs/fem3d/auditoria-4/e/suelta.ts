/** A4-29: la lámina suelta de la cubierta girada al milímetro: su tamaño y su ángulo con las vecinas. */
import { cubierta } from "../../../../src/pruebas/cubiertas.ts";
import { compilar } from "../../../../src/compilador/compilar.ts";
import { CamposLaminas } from "../../../../src/motor/campos.ts";
import { nucleo } from "../l4/comun.ts";
await nucleo();
const f0 = cubierta({ p: 0.3, giro: 45, vigas: true });
const f = JSON.parse(JSON.stringify(f0, (k, v) => (typeof v === "number" && k !== "eje1" ? Math.round(v * 1000) / 1000 : v)));
const c = compilar(f);
if (!c.valido) throw new Error("no compila");
const m = c.modelo;
const cl = new CamposLaminas(m);
const de = new Map<number, number>();
cl.regiones.forEach((r, g) => r.laminas.forEach((k) => de.set(k, g)));
const normal = (k: number) => {
  const q = m.laminas![k]!.nudos.map((n) => m.nudos[n]!);
  const [a, b] = [[q[2]!.x - q[0]!.x, q[2]!.y - q[0]!.y, q[2]!.z - q[0]!.z], [q[3]!.x - q[1]!.x, q[3]!.y - q[1]!.y, q[3]!.z - q[1]!.z]];
  const n = [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
  const L = Math.hypot(...n);
  return n.map((x) => x / L);
};
cl.regiones.forEach((r, g) => {
  if (r.laminas.length > 4) return;
  for (const k of r.laminas) {
    const l = m.laminas![k]!;
    const q = l.nudos.map((n) => m.nudos[n]!);
    console.log(`región ${g}, lámina ${k}: nudos ${q.map((p) => `(${p.x.toFixed(4)}; ${p.y.toFixed(4)}; ${p.z.toFixed(5)})`).join(" ")}`);
    const nk = normal(k);
    m.laminas!.forEach((o, j) => {
      if (j === k || o.nudos.filter((n) => l.nudos.includes(n)).length < 2) return;
      const nj = normal(j);
      const cs = nk[0]! * nj[0]! + nk[1]! * nj[1]! + nk[2]! * nj[2]!;
      console.log(`  vecina ${j} (región ${de.get(j) ?? "rígida"}, ${de.has(j) ? cl.regiones[de.get(j)!]!.laminas.length : 0} láminas): seno ${Math.sqrt(Math.max(0, 1 - cs * cs)).toExponential(2)}`);
    });
  }
});

// ¿Da un pico en los mapas? El mayor |M| y |N| de la lámina suelta frente a los de las demás, por caso
import { calcular } from "../../../../src/motor/calcular.ts";
const r = calcular(m);
if (!r.valido) throw new Error("no calcula");
const sueltas = new Set(cl.regiones.filter((x) => x.laminas.length <= 4).flatMap((x) => x.laminas));
m.casos.forEach((caso, kc) => {
  const u = r.casos[kc]!.u;
  const mayor = (k: number, de: number, a: number) => {
    const v = cl.enNudos(k, u);
    let x = 0;
    for (let n = 0; n < 4; n++) for (let j = de; j < a; j++) x = Math.max(x, Math.abs(v[8 * n + j]!));
    return x;
  };
  const resto = [...de.keys()].filter((k) => !sueltas.has(k));
  const orden = (de0: number, a: number) => resto.map((k) => mayor(k, de0, a)).sort((x, y) => x - y);
  const [N, M] = [orden(0, 3), orden(3, 6)];
  for (const k of sueltas)
    console.log(`caso ${caso.id}: lámina ${k}: |N| ${mayor(k, 0, 3).toFixed(2)} kN/m (las demás: p50 ${N[N.length >> 1]!.toFixed(2)}, máx ${N[N.length - 1]!.toFixed(2)}) · |M| ${mayor(k, 3, 6).toFixed(3)} kN·m/m (p50 ${M[M.length >> 1]!.toFixed(3)}, máx ${M[M.length - 1]!.toFixed(3)})`);
});
