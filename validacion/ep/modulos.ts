/**
 * Fase EP (`docs/fem3d/encepados.md` §3): hasta dónde llegan los módulos de Concreta, con datos de una obra corriente.
 *
 *   bun validacion/ep/modulos.ts <carpeta del clon de Concreta> > validacion/ep/out_modulos.txt
 */
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const clon = resolve(process.argv[2]!);
const de = (f: string) => import(pathToFileURL(join(clon, "src", f)).href);
const { calcPileCap } = await de("lib/calculations/pileCap.ts");
const { calcMicropiles } = await de("lib/calculations/micropiles.ts");
const { pileCapDefaults, micropilesDefaults, micropilesSoilDefaults } = await de("data/defaults.ts");
const { MICROPILE_TUBES } = await de("data/micropileTubes.ts");

const n0 = (x: number, d = 0) => x.toFixed(d).padStart(6);

console.log("La reacción que admite la biela (kN por micropilote, sin momento): Ø180, separados 0,75 m, pilar de 40 x 40, HA-30");
for (const n of [2, 3, 4, 6]) {
  for (const d_plate of [0, 200, 250, 300]) {
    const f = [700, 800, 950, 1100].map((h_enc) => {
      let [a, b] = [1, 5000];
      for (let i = 0; i < 40; i++) {
        const N = (a + b) / 2;
        const r = calcPileCap({ ...pileCapDefaults, n, d_p: 180, s: 750, s_x: 750, h_enc, plate_on: d_plate > 0, plate_shape: "cuad", d_plate, b_col: 400, h_col: 400, fck: 30, phi_tie: 20, N_Ed: N * n, R_adm: 1e6 });
        if (r.valid && r.sigma_strut <= r.sigma_Rd_max) a = N;
        else b = N;
      }
      return `h ${h_enc}: ${n0(a)}`;
    });
    console.log(`  ${n} micropilotes, ${d_plate ? `placa de ${d_plate}` : "sin placa    "}   ${f.join("   ")}`);
  }
}

console.log("\nUn micropilote de Ø180 en el terreno de ejemplo del módulo (cabeza a 1 m), en compresión: hundimiento por longitud, kN");
const base = { ...micropilesDefaults, drillDiameter: 180 };
console.log("  " + [8, 10, 12, 14, 16, 18, 20].map((L) => { const r = calcMicropiles({ ...base, toeDepth: 1 + L }, micropilesSoilDefaults); return `L ${L}: ${r.valid ? n0(r.RfcAdopted) : r.error}`; }).join("   "));
console.log("\nTope estructural y fuerza horizontal en la cabeza que admite (sin momento), por tubo");
for (const t of MICROPILE_TUBES) {
  const r = calcMicropiles({ ...base, tube: t.label }, micropilesSoilDefaults);
  if (!r.valid) { console.log(`  ${t.label}: ${r.error}`); continue; }
  let [a, b] = [0, 500];
  for (let i = 0; i < 40; i++) {
    const V = (a + b) / 2;
    const k = calcMicropiles({ ...base, tube: t.label, designLoad: 300, baseShear: V }, micropilesSoilDefaults);
    if (k.valid && k.im <= 1 && k.iv <= 1) a = V;
    else b = V;
  }
  console.log(`  ${t.label.padEnd(16)} compresión ${n0(r.Nc_rd)} kN   tracción (acero) ${n0(r.Tc_rd)} kN   H ${n0(a, 1)} kN   Lef ${r.Lef.toFixed(2)} m   Mc,Rd ${r.Mpl_rd.toFixed(1)} kN·m`);
}
