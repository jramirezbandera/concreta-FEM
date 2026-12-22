/**
 * SM-4a: el punzonamiento del 01A y del 03, CYPECAD frente al motor. De CYPECAD, la fuerza que hay
 * detrás de su tensión (v·u·d del perímetro crítico) frente al salto de axil del pilar en la planta; del
 * motor, lo que comprueba (todo lo que llega al pilar, la losa y las vigas planas, en el perímetro u1
 * entero) y la otra cuenta coherente, con el mismo β y vRd,c:
 *
 *   B  el salto menos el cortante de las vigas a 2·d de la cara, en u1 sin el ancho de las vigas.
 *
 * `out_punzonamiento-antes.txt` es lo de antes de SM-4a (la losa sola, en u1 entero) con las dos cuentas.
 *
 * Lee `.datos/armar-<variante>.json` (`fem armar` sobre `.datos/e-<variante>/proyecto.json`).
 *
 *   bun validacion/sombra/encargo/punzonamiento.ts     escribe out_punzonamiento.txt
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sha256 } from "../../../src/compilador/huella.ts";
import { iniciarNucleo } from "../../../src/nucleo/index.ts";
import { Sesion } from "../../../src/visor/sesion.ts";

const AQUI = import.meta.dirname, RAIZ = join(AQUI, "..", "..", "..");
const WASM = readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm"));
await iniciarNucleo(WASM);
const json = (...r: string[]) => JSON.parse(readFileSync(join(AQUI, ".datos", ...r), "utf8"));
const out: string[] = [];
const log = (l = "") => void (out.push(l), console.log(l));
const PILARES = Array.from({ length: 9 }, (_, i) => `P${i + 1}`);

for (const [v, plantas, dC] of [["01A", { "Planta baja": "F1", "Planta 1": "F2", Cubierta: "F3" }, 0.265], ["03", { "Planta 1": "F1", Cubierta: "F2" }, 0.215]] as const) {
  const c = json(`cype-${v}.json`), arm = json(`armar-${v}.json`), p = json(`e-${v}`, "proyecto.json");
  // Los perímetros, del listado
  const u: Record<string, Record<string, number>> = {};
  let pl = "", pi = "";
  for (const l of readFileSync(join(RAIZ, "ejemplos", "sombra cypecad", "entregas", v, "Punzonamiento.txt"), "utf16le").replace(/\r/g, "").split("\n")) {
    if (l.includes(".....")) continue;
    pl = /^\s?1\.\d\. (.+?) *$/.exec(l)?.[1] ?? pl;
    pi = /^\s?1\.\d\.\d\. (P\d)/.exec(l)?.[1] ?? pi;
    const m = /Perímetro crítico: (\d+)/.exec(l);
    if (m) (u[pl] ??= {})[pi] = Number(m[1]) / 1000;
  }
  p.modelo.acciones = { segundoOrden: { amplificar: false }, imperfeccion: { aplicar: false } };
  const a = Sesion.abrir(JSON.stringify(p), sha256(new Uint8Array(WASM)));
  if (!a.valido) throw new Error(JSON.stringify(a.diagnosticos));
  const k = await a.sesion.calcular();
  if (!k.ok) throw new Error(JSON.stringify(k.diagnosticos));
  const q = a.sesion.q!;
  const fac = Float64Array.from(q.fisico.casos, (x) => (x.id === "PP" || x.id === "CM" ? 1.35 : x.id === "Qa" ? 1.5 : 0));
  log(`# ${v}, 1,35·(PP + CM) + 1,5·Qa (kN)`);
  log("Unión | CYPECAD: salto, v·u·d, cociente, v/vRd,c | motor: salto, losa en la huella, vigas en la cara, vigas a 2d, β | vEd/vRd,c: motor | B");
  const claves = Object.keys(plantas) as (keyof typeof plantas & string)[];
  claves.forEach((cp, i) => {
    const id = (plantas as Record<string, string>)[cp]!, sig = claves[i + 1];
    for (const pil of PILARES) {
      const N = (h: Record<string, Record<string, number[]>>, z: string) => 1.35 * (h["Peso propio"]![z]![0]! + h["Cargas muertas"]![z]![0]!) + 1.5 * h["Sobrecarga de uso"]![z]![0]!;
      const h = c.hipotesis[pil], sC = N(h[cp], "cabeza") - (sig ? N(h[sig], "base") : 0);
      const z = c.punzonamiento[cp][pil][1], F = z.v * u[cp]![pil]! * dC * 1000;
      const cype = `${sC.toFixed(0)}, ${F.toFixed(0)}, ${(F / sC).toFixed(2)}, ${(z.v / z.lim).toFixed(2)}`;
      const t = q.punzonamiento(pil, id, [fac]);
      const m = arm.punzonamiento.find((x: { pilar: string; planta: string }) => x.pilar === pil && x.planta === id);
      if (!t.valido || !t.valor || !m) { log(`${id} ${pil} | ${cype} | sin losa en la huella`); continue; }
      const e = t.valor[0]!.estatica, salto = -e[0]!, vig = -e[3]!, losa = salto - vig, d = m.d / 1000, u1 = m.u1 / 1000;
      let V2 = 0, ancho = 0;
      const P = p.modelo.pilares.find((x: { id: string }) => x.id === pil);
      for (const w of p.modelo.vigas) {
        if (w.planta !== id) continue;
        const [q0, q1] = w.puntos as [[number, number], [number, number]], L = Math.hypot(q1[0] - q0[0], q1[1] - q0[1]);
        for (const [q2, s, sg] of [[q0, 0.2 + 2 * d, -1], [q1, L - 0.2 - 2 * d, 1]] as const)
          if (Math.hypot(q2[0] - P.x, q2[1] - P.y) < 1e-6) (V2 += sg * q.esfuerzoEn(w.id, fac, [s], 2)[0]!), (ancho += 0.4);
      }
      // El mismo β y vRd,c de la comprobación, con la proporción de esta combinación
      const r = (VEd: number, per: number) => m.sinArmadura * (VEd / m.VEd) * (u1 / per);
      log(`${id} ${pil} | ${cype} | ${salto.toFixed(0)}, ${losa.toFixed(0)}, ${vig.toFixed(0)}, ${V2.toFixed(0)}, ${m.beta.toFixed(2)} | ${r(salto, u1).toFixed(2)} | ${r(salto - V2, u1 - ancho).toFixed(2)}`);
    }
  });
  log();
}
writeFileSync(join(AQUI, "out_punzonamiento.txt"), out.join("\n"));
