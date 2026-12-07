// (1) El muro de dos plantas con huecos y losa, dibujado al revés: las mismas demandas en las mismas caras físicas.
// (2) my/mx en la base empotrada (ν). (3) refinoMuros: conformidad muro–losa en una L con losas.
import { nucleo, preparar, material, plantas } from "./lib.ts";
await nucleo();
const L = 7.3, H = 3;
function modelo(reves: boolean): any {
  const hs = [{ desde: 1.4, hasta: 2.6, z0: 1.0, z1: 2.2 }, { desde: 4.3, hasta: 5.2, z0: 3.0, z1: 5.1 }];
  return {
    plantas: plantas(["P2", "P1", "P0"], [null, H, H]), materiales: [material], secciones: [],
    muros: [{ id: "M", puntos: reves ? [[L, 0], [0, 0]] : [[0, 0], [L, 0]], desde: "P0", hasta: "P2", espesor: 0.3, material: "H", huecos: reves ? hs.map((h) => ({ ...h, desde: L - h.hasta, hasta: L - h.desde })) : hs }],
    losas: [{ id: "LS", planta: "P1", contorno: [[0, 0], [L, 0], [L, 5], [0, 5]], espesor: 0.25, material: "H", pp: 0 }],
    apoyosLineales: [{ id: "AL", planta: "P1", puntos: [[0, 5], [L, 5]], coartados: [true, true, true, false, false, false] }],
    casos: [{ id: "Q" }, { id: "E" }],
    cargas: [{ tipo: "superficie", id: "q", caso: "Q", planta: "P1", losa: "LS", q: [0, 0, -10] }, { tipo: "empuje", id: "e", caso: "E", muro: "M", lado: reves ? "izquierdo" : "derecho", z0: 0, z1: 6, p0: 40, p1: 0 }],
  };
}
const op = { tamanoMalla: 0.75, modificadores: {}, planoForjado: "medio" };
const a = preparar(modelo(false), op).fm, b = preparar(modelo(true), op).fm;
const combos = [[1, 0], [0, 1], [1.35, 1.5], [1, -0.7]];
let peor = 0, n = 0, escala = 0;
const nv = a.franjas("M").filter((x: any) => x.direccion === "vertical").length;
for (const fa of a.franjas("M")) {
  const idb = fa.direccion === "vertical" ? `M:T1:V${nv + 1 - Number(fa.id.split(":V")[1])}` : fa.id;
  const [ea, eb] = [a.estaciones(fa.id)!.estaciones, b.estaciones(idb)!.estaciones];
  const [wa, wb] = [a.envolvente(fa.id, combos)!, b.envolvente(idb, combos)!];
  if (fa.direccion === "vertical") {
    if (ea.length !== eb.length) { console.log("distinto nº de estaciones", fa.id, ea.length, eb.length); continue; }
    ea.forEach((x: any, i: number) => {
      n++;
      escala = Math.max(escala, wa[i].izquierda, wa[i].derecha);
      peor = Math.max(peor, Math.abs(wa[i].izquierda - wb[i].derecha), Math.abs(wa[i].derecha - wb[i].izquierda), Math.abs(wa[i].nMin - wb[i].nMin), Math.abs(wa[i].v - wb[i].v));
    });
  } else {
    // las horizontales: l ↔ L − l, lado ↔ −lado (las de paso no coinciden salvo por simetría de la rejilla de 0,25)
    for (const [i, x] of ea.entries()) {
      if (x.lado === 0) continue;
      const j = eb.findIndex((y: any) => Math.abs(y.l - (L - x.l)) < 1e-6 && y.lado === -x.lado);
      if (j < 0) { console.log("sin pareja", fa.id, x.tipo, x.l, x.lado); continue; }
      n++;
      escala = Math.max(escala, wa[i].izquierda, wa[i].derecha);
      peor = Math.max(peor, Math.abs(wa[i].izquierda - wb[j].derecha), Math.abs(wa[i].derecha - wb[j].izquierda), Math.abs(wa[i].v - wb[j].v));
    }
  }
}
console.log(`(1) muro al revés: ${n} estaciones comparadas, mayor diferencia ${peor.toExponential(2)} (escala ${escala.toFixed(1)})`);
// (2)
{
  const f: any = { plantas: plantas(["P1", "P0"], [null, 3]), materiales: [material], secciones: [], muros: [{ id: "M", puntos: [[0, 0], [0, 12]], desde: "P0", hasta: "P1", espesor: 0.3, material: "H" }], casos: [{ id: "E" }], cargas: [{ tipo: "empuje", id: "e", caso: "E", muro: "M", lado: "izquierdo", z0: 0, z1: 3, p0: 30, p1: 0 }] };
  const { fm } = preparar(f);
  const e = fm.estaciones("M:T1:V6")!.estaciones;
  console.log("(2) base: mx", e[0].medios[0].toFixed(3), "my", e[0].medios[1].toFixed(3), "my/mx", (e[0].medios[1] / e[0].medios[0]).toFixed(3), "| paso 0.25: mx", e[1].medios[0].toFixed(3), "my/mx", (e[1].medios[1] / e[1].medios[0]).toFixed(3));
  const h = fm.estaciones("M:T1:H1")!.estaciones.find((x: any) => Math.abs(x.l - 6) < 1e-6)!;
  console.log("    horizontal H1 en el centro (z 0–1): mx", h.medios[0].toFixed(3), "my (vertical)", h.medios[1].toFixed(3), " (la vertical media entre z=0 y 1 ≈", ((30 * (3 - 0.5) ** 3) / 18).toFixed(2), ")");
}
// (3)
for (const refinoMuros of [true, false]) {
  const f: any = {
    plantas: plantas(["P2", "P1", "P0"], [null, 3, 3]), materiales: [material], secciones: [],
    muros: [{ id: "M", puntos: [[0, 6], [0, 0], [7, 0]], desde: "P0", hasta: "P2", espesor: 0.3, material: "H" }, { id: "N", puntos: [[3, 0], [3, 4]], desde: "P0", hasta: "P1", espesor: 0.2, material: "H" }],
    losas: [{ id: "L1", planta: "P1", contorno: [[0, 0], [7, 0], [7, 6], [0, 6]], espesor: 0.25, material: "H", pp: 0 }, { id: "L2", planta: "P2", contorno: [[0, 0], [7, 0], [7, 6], [0, 6]], espesor: 0.25, material: "H", pp: 0 }],
    pilares: [{ id: "P", x: 7, y: 6, desde: "P0", hasta: "P2", seccion: "S" }],
    casos: [{ id: "Q" }],
    cargas: [{ tipo: "superficie", id: "q", caso: "Q", planta: "P1", losa: "L1", q: [0, 0, -10] }, { tipo: "superficie", id: "q2", caso: "Q", planta: "P2", losa: "L2", q: [0, 0, -10] }],
  };
  f.secciones = [{ id: "S", forma: "rectangular", b: 0.3, h: 0.3, material: "H" }];
  try {
    const { c, casos, avisos, fm } = preparar(f, { tamanoMalla: 0.75, modificadores: {}, refinoMuros });
    const m = c.modelo;
    // nudos del muro en las cotas de las losas: ¿son todos también nudos de láminas de la losa?
    const deMuro = new Set<number>(), deLosa = new Set<number>();
    const lamMuro = new Set<number>([...c.mapeo.muros.M, ...c.mapeo.muros.N]);
    m.laminas.forEach((l: any, i: number) => { for (const v of l.nudos) (lamMuro.has(i) ? deMuro : deLosa).add(v); });
    let sueltos = 0, enCota = 0;
    for (const v of deMuro) { const z = m.nudos[v].z; if (Math.abs(z - 3) < 1e-9 || Math.abs(z - 6) < 1e-9) { enCota++; if (!deLosa.has(v)) sueltos++; } }
    // nudos de la losa sobre la línea del muro que no son del muro
    let colgados = 0;
    for (const v of deLosa) { const p = m.nudos[v]; const sobre = (Math.abs(p.x) < 1e-9 && p.y >= -1e-9 && p.y <= 6 + 1e-9) || (Math.abs(p.y) < 1e-9 && p.x >= -1e-9 && p.x <= 7 + 1e-9) || (Math.abs(p.z - 3) < 1e-9 && Math.abs(p.x - 3) < 1e-9 && p.y <= 4 + 1e-9); if (sobre && !deMuro.has(v)) colgados++; }
    const eq = casos.length;
    console.log(`(3) refinoMuros=${refinoMuros}: ${m.nudos.length} nudos; nudos del muro en cotas ${enCota}, sin losa ${sueltos}; nudos de losa sobre el muro que no son del muro ${colgados}; casos válidos ${eq}; avisos ${avisos.length ? avisos.join(" | ") : "ninguno"}`);
    const st = fm.estaciones("M:T2:V1")!.estaciones.filter((x: any) => x.lado !== 0);
    console.log("    M:T2:V1:", st.map((x: any) => `${x.tipo}${x.lado > 0 ? "+" : "-"}${x.metodo[0]}`).join(" "), "| M:T1:H1 extremos:", fm.estaciones("M:T1:H1")!.estaciones.filter((x: any) => x.lado !== 0).map((x: any) => `${x.tipo}@${x.l.toFixed(2)}${x.metodo[0]}`).join(" "), "| M:T2:H1:", fm.estaciones("M:T2:H1")!.estaciones.filter((x: any) => x.lado !== 0).map((x: any) => `${x.tipo}@${x.l.toFixed(2)}${x.metodo[0]}`).join(" "));
  } catch (e: any) { console.log("(3) refinoMuros=" + refinoMuros, "ERROR", String(e.message).slice(0, 400)); }
}
