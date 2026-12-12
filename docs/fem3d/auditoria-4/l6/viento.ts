/**
 * L6: el viento del programa con cubierta inclinada.
 *  - la banda (lo que sube la cubierta) frente a una integración por fuerza bruta, independiente;
 *  - los ocho casos: resultante, recta de acción y altura de la resultante de la cubierta;
 *  - ce a la cota de la planta frente a la cumbrera y al centro de la banda;
 *  - dónde va la fuerza: losas, mixta, paños de viguetas.
 *   bun docs/fem3d/auditoria-4/l6/viento.ts
 */
import { calcularViento, resolverViento } from "../../../../src/compilador/viento.ts";
import { cotasPlantas } from "../../../../src/compilador/cotas.ts";
import { cotaPlano, planoDeLosa, type PlanoLosa } from "../../../../src/compilador/inclinacion.ts";
import type { ModeloFisico, Vec2 } from "../../../../src/compilador/fisico.ts";
import { coeficienteExposicion } from "../../../../src/normas/cteViento.ts";
import { cubiertaViguetas, piramide } from "../../../../src/pruebas/cubiertas.ts";
import { edificio, f2, L, e, nucleo, pct, reaccion, resolver } from "./comun.ts";

await nucleo();

const dentro = (q: Vec2, c: readonly Vec2[]): boolean => {
  let d = false;
  for (let i = 0, j = c.length - 1; i < c.length; j = i++) {
    const [a, b] = [c[i]!, c[j]!];
    if (a[1] > q[1] !== b[1] > q[1] && q[0] < ((b[0] - a[0]) * (q[1] - a[1])) / (b[1] - a[1]) + a[0]) d = !d;
  }
  return d;
};

/**
 * Fuerza bruta: ∫ (lo que sube la cubierta de la planta sobre su cota, visto desde el viento) dw, con
 * w la coordenada del ancho (eje t) y el máximo sobre los puntos de los faldones en esa recta. Sólo
 * positivo. Sin la regla de la pila (vale si la planta es la más alta en todo su ancho).
 */
function subidaBruta(m: ModeloFisico, planta: string, t: 0 | 1, n = 1500): number {
  const cotas = cotasPlantas(m.plantas);
  const idx = new Map(m.plantas.map((p, k) => [p.id, k]));
  const fs: { c: readonly Vec2[]; pl: PlanoLosa }[] = [];
  for (const l of [...(m.losas ?? []), ...(m.panos ?? [])]) {
    if (l.planta !== planta || !l.plano) continue;
    const pl = planoDeLosa(l as never, (id) => cotas[idx.get(id)!] ?? undefined) as PlanoLosa;
    fs.push({ c: l.contorno, pl });
  }
  const z0 = cotas[idx.get(planta)!]!;
  const todos = fs.flatMap((f) => f.c);
  const [w0, w1] = [Math.min(...todos.map((q) => q[t])), Math.max(...todos.map((q) => q[t]))];
  const [u0, u1] = [Math.min(...todos.map((q) => q[1 - t]!)), Math.max(...todos.map((q) => q[1 - t]!))];
  let A = 0;
  for (let i = 0; i < n; i++) {
    const w = w0 + ((i + 0.5) * (w1 - w0)) / n;
    let h = 0;
    for (let j = 0; j <= n; j++) {
      const u = u0 + (j * (u1 - u0)) / n;
      const q: Vec2 = t === 0 ? [w, u] : [u, w];
      for (const f of fs) if (dentro(q, f.c)) h = Math.max(h, cotaPlano(f.pl, q[0], q[1]) - z0);
    }
    A += (h * (w1 - w0)) / n;
  }
  return A;
}

const conViento = (f: ModeloFisico): ModeloFisico => ({ ...f, acciones: { emplazamiento: { ine: "04013", altitud: 20 }, viento: { aspereza: "IV" } } }) as ModeloFisico;
const sinPlano = (f: ModeloFisico): ModeloFisico => ({ ...f, losas: f.losas?.map(({ plano, ...l }) => l), panos: f.panos?.map(({ plano, ...l }) => l) }) as ModeloFisico;

console.log("══ 1. La banda de la cubierta: lo que añade la pendiente, frente a la fuerza bruta (m²)");
console.log("modelo | dir | área horiz. | área incl. | añadido | fuerza bruta | dif.");
function banda(nombre: string, f: ModeloFisico, planta: string) {
  const [h, i] = [calcularViento(sinPlano(f)), calcularViento(f)];
  if (!h?.viento || !i?.viento) {
    console.log(nombre, "NO: ", [...(h?.errores ?? []), ...(i?.errores ?? [])].map((x) => x.codigo + " " + x.mensaje.slice(0, 120)));
    return;
  }
  for (const d of ["x", "y"] as const) {
    const [a0, a1] = [h.viento[d].plantas.find((p) => p.planta === planta)?.area ?? 0, i.viento[d].plantas.find((p) => p.planta === planta)?.area ?? 0];
    const bruta = subidaBruta(f, planta, d === "x" ? 1 : 0);
    console.log(`${nombre} | ${d} | ${f2(a0, 3)} | ${f2(a1, 3)} | ${f2(a1 - a0, 3)} | ${f2(bruta, 3)} | ${pct(a1 - a0, bruta)}`);
  }
  console.log(`   altura del edificio: horizontal ${f2(h.viento.altura, 3)}, inclinada ${f2(i.viento.altura, 3)}; esbeltez x ${f2(i.viento.x.esbeltez, 3)} y ${f2(i.viento.y.esbeltez, 3)}`);
}
banda("dos aguas 30 %, 2 plantas", edificio({ p: 0.3, plantas: 2, viento: true }), "C");
banda("dos aguas 30 %, girada 30°", edificio({ p: 0.3, plantas: 2, viento: true, giro: 30 }), "C");
banda("dos aguas 60 %, girada 17°", edificio({ p: 0.6, plantas: 1, viento: true, giro: 17 }), "C");
{
  // cuatro aguas con un forjado debajo
  const p = piramide(0.3);
  const f = conViento({
    ...p,
    plantas: [{ id: "N2", altura: null }, { id: "N1", altura: 3 }, { id: "N0", altura: 3 }],
    pilares: p.pilares!.map((q) => ({ ...q, hasta: "N2" })),
    losas: [...p.losas!.map((l) => ({ ...l, planta: "N2" })), { id: "F1", planta: "N1", material: "H", espesor: 0.25, contorno: [[-e, -e], [2 * L + e, -e], [2 * L + e, 2 * L + e], [-e, 2 * L + e]] }],
    casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }],
    cargas: [],
  } as unknown as ModeloFisico);
  banda("cuatro aguas 30 %", f, "N2");
}
{
  // Dos bloques en la misma planta con las cumbreras perpendiculares: el perfil visto desde X es
  // max(rectángulo de 0,9, triángulo de 1,8), con quiebros en y = 3 e y = 9, donde no hay vértices
  const R = (x0: number, x1: number, y0: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const f = conViento({
    plantas: [{ id: "N1", altura: null }, { id: "N0", altura: 3 }],
    materiales: [{ id: "H", tipo: "hormigon", fck: 25 }],
    secciones: [{ id: "p", material: "H", forma: "rectangular", b: 0.3, h: 0.3 }],
    pilares: [],
    losas: [
      { id: "A1", planta: "N1", material: "H", espesor: 0.2, contorno: R(0, 3, 0, 12), plano: [{ x: 0, y: 0 }, { x: 3, y: 0, dz: 0.9 }] },
      { id: "A2", planta: "N1", material: "H", espesor: 0.2, contorno: R(3, 6, 0, 12), plano: [{ x: 6, y: 0 }, { x: 3, y: 0, dz: 0.9 }] },
      { id: "B1", planta: "N1", material: "H", espesor: 0.2, contorno: R(10, 22, 0, 6), plano: [{ x: 10, y: 0 }, { x: 10, y: 6, dz: 1.8 }] },
      { id: "B2", planta: "N1", material: "H", espesor: 0.2, contorno: R(10, 22, 6, 12), plano: [{ x: 10, y: 12 }, { x: 10, y: 6, dz: 1.8 }] },
    ],
    casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }],
    cargas: [],
  } as unknown as ModeloFisico);
  banda("dos bloques, cumbreras perpendiculares", f, "N1");
}

console.log("\n══ 2. Los ocho casos con la cubierta a dos aguas al 30 % sobre 2 plantas (h = 0,75)");
{
  const f = edificio({ p: 0.3, plantas: 2, viento: true, imperfeccion: false });
  const x = resolver(f, { tamanoMalla: 0.75 }, true);
  const v = calcularViento(f)!.viento!;
  console.log("caso | ΣF modelo | ΣF viento | Mz reacc. | Mz esperado | z de la resultante de la cubierta | centro de su banda");
  for (const c of v.casos) {
    const kc = x.r.modelo.casos.findIndex((q) => q.id === c);
    const eje = c[2] === "X" ? 0 : 1;
    const sg = c[1] === "+" ? 1 : -1;
    const exc = c.endsWith("+e") ? 1 : -1;
    const d = eje === 0 ? v.x : v.y;
    const R = reaccion(x, kc);
    let mzEsp = 0;
    for (const p of d.plantas) mzEsp += (eje === 0 ? -1 : 1) * (p.centro + exc * d.e) * sg * p.F;
    // la cubierta: los nudos sobre la cota de C − 0,2
    let [F, zF] = [0, 0];
    for (const n of x.r.modelo.casos[kc]!.nodales ?? []) {
      const nd = x.r.modelo.nudos[n.nudo]!;
      if (nd.z < 9 - 0.2) continue;
      F += n.f[eje]!;
      zF += n.f[eje]! * nd.z;
    }
    // centro de la banda de C: rectángulo de 1,5 bajo la cota y lo que sube
    const A = d.plantas.find((p) => p.planta === "C")!.area;
    const ancho = d.ancho;
    const Arect = 1.5 * ancho;
    const zBanda = eje === 0 ? (Arect * 8.25 + (A - Arect) * 9.9) / A : (Arect * 8.25 + (A - Arect) * (9 + 0.6)) / A;
    console.log(`${c} | ${f2(-R[eje]!, 3)} | ${f2(sg * d.F, 3)} | ${f2(-R[5]!, 3)} | ${f2(mzEsp, 3)} | ${f2(zF / F, 3)} | ${f2(zBanda, 3)}`);
  }
}

console.log("\n══ 3. ce a la cota de la planta de la cubierta, frente al de la cumbrera y al del centro de la banda");
console.log("aspereza | z planta | cumbrera | ce(planta) | ce(cumbrera) | dif. | ce(centro banda) | dif.");
for (const [asp, z, sube] of [["IV", 9, 1.8], ["II", 9, 1.8], ["II", 3, 1.8], ["I", 3, 3], ["III", 6, 3.6]] as const) {
  const [c0, c1] = [coeficienteExposicion(z, asp), coeficienteExposicion(z + sube, asp)];
  const zc = (1.5 * (z - 0.75) + sube * (z + sube / 2)) / (1.5 + sube);
  const cc = coeficienteExposicion(zc, asp);
  console.log(`${asp} | ${z} | ${z + sube} | ${f2(c0, 3)} | ${f2(c1, 3)} | ${pct(c0, c1)} | ${f2(cc, 3)} | ${pct(c0, cc)}`);
}

console.log("\n══ 4. Dónde va la fuerza de la planta de la cubierta (W+X+e y W+Y+e)");
function donde(nombre: string, f: ModeloFisico, planta: string, zmin: number) {
  let x;
  try {
    x = resolver(f, { tamanoMalla: 0.75 });
  } catch (err) {
    console.log(`${nombre}: ${String(err).slice(0, 400)}`);
    return;
  }
  const avisos = x.r.diagnosticos.filter((d) => /viento|carga/.test(d.codigo)).map((d) => `${d.severidad}:${d.codigo}`);
  const rv = resolverViento(f).modelo;
  for (const c of ["W+X+e", "W+Y+e"]) {
    const kc = x.r.modelo.casos.findIndex((q) => q.id === c);
    const eje = c[2] === "X" ? 0 : 1;
    const carga = rv.cargas!.find((q) => q.id === `${c}@${planta}`) as { x: number; y: number; F: number[]; M?: number[] };
    const ns = (x.r.modelo.casos[kc]!.nodales ?? []).filter((n) => x.r.modelo.nudos[n.nudo]!.z >= zmin);
    const F = ns.reduce((s, n) => s + n.f[eje]!, 0);
    const mayor = ns.reduce((m, n) => (Math.abs(n.f[eje]!) > Math.abs(m.f[eje]!) ? n : m), ns[0]!);
    const mz = ns.reduce((s, n) => s + Math.abs(n.f[5]!), 0);
    const nd = x.r.modelo.nudos[mayor.nudo]!;
    const esDiafragma = (x.r.modelo.restricciones ?? []).some((r) => r.tipo === "diafragma" && (r.maestro === mayor.nudo || r.esclavos.includes(mayor.nudo)));
    console.log(
      `${nombre} | ${c} | puntual en (${f2(carga.x)}, ${f2(carga.y)}) F ${f2(carga.F[eje]!)} Mz ${f2(carga.M?.[2] ?? 0)} | nudos cargados ${ns.length} | ΣF ${f2(F)} | el mayor: ${f2((100 * mayor.f[eje]!) / F, 1)} % en (${f2(nd.x)}, ${f2(nd.y)}, ${f2(nd.z)})${esDiafragma ? " [diafragma]" : ""} | Σ|Mz nodal| ${f2(mz)} | ${avisos.join(" ")}`,
    );
    // desplazamiento máximo del caso
    const u = x.res.casos[kc]!.u;
    let um = 0;
    for (let n = 0; n < x.r.modelo.nudos.length; n++) um = Math.max(um, Math.hypot(u[6 * n]!, u[6 * n + 1]!));
    // torsor y cortante del pilar que más se lleva
    let peor = { id: "", V: 0, T: 0 };
    x.r.modelo.barras!.forEach((b, i) => {
      if (x.r.mapeo.barras[i]!.tipo !== "pilar") return;
      const eb = x.res.casos[kc]!.esfuerzosBarras;
      const V = Math.hypot(eb[12 * i + 1]!, eb[12 * i + 2]!);
      if (V > peor.V) peor = { id: b.id, V, T: eb[12 * i + 3]! };
    });
    console.log(`      desplazamiento horizontal máximo ${f2(1000 * um, 2)} mm; el pilar con más cortante: ${peor.id} V = ${f2(peor.V)} kN (T = ${f2(peor.T)} kN·m)`);
  }
}
donde("losas a dos aguas 30 %", edificio({ p: 0.3, plantas: 1, viento: true, vigas: true, imperfeccion: false }), "C", 5.8);
donde("losas horizontales", edificio({ p: 0, plantas: 1, viento: true, vigas: true, imperfeccion: false }), "C", 5.8);
{
  // media cubierta inclinada (A, a un agua, sube de x = 6 a x = 0) y media horizontal (B)
  const f = edificio({ p: 0.3, plantas: 1, viento: true, vigas: true, imperfeccion: false });
  const g = { ...f, losas: f.losas!.map((l) => (l.id === "B" ? (({ plano, ...r }) => r)(l) : l.id === "A" ? { ...l, plano: [{ x: 6, y: 0 }, { x: 0, y: 0, dz: 1.8 }] } : l)) } as ModeloFisico;
  donde("media inclinada, media horizontal", g, "C", 5.8);
}
{
  // cubierta de viguetas inclinadas sobre un forjado
  const v = cubiertaViguetas({ p: 0.3 });
  const f = edificio({ p: 0.3, plantas: 1, viento: true, vigas: true, imperfeccion: false });
  const g = {
    ...f,
    secciones: v.secciones,
    losas: f.losas!.filter((l) => l.planta !== "C"),
    panos: v.panos!.map((x) => ({ ...x, planta: "C" })),
    cargas: f.cargas!.map((c) => ("losa" in c && (c.losa === "A" || c.losa === "B") ? (({ losa, ...x }) => ({ ...x, pano: losa }))(c as never) : c)),
  } as ModeloFisico;
  donde("viguetas a dos aguas 30 %", g, "C", 5.8);
  const h = { ...g, panos: cubiertaViguetas({}).panos!.map((x) => ({ ...x, planta: "C" })) } as ModeloFisico;
  donde("viguetas horizontales", h, "C", 5.8);
}
