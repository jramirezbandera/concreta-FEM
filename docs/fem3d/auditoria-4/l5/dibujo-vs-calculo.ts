/**
 * L5: lo dibujado frente a lo calculado. La cota de cada pieza en el sólido, el alámbrico, el alzado
 * físico y las cargas dibujadas, frente a los nudos del modelo analítico compilado (sin pasar por
 * `inclinacionFisico`: el plano de cada losa se ajusta a los nudos de sus láminas).
 *
 * bun docs/fem3d/auditoria-4/l5/dibujo-vs-calculo.ts
 */
import { cotaRegion, geometriaCargas } from "../../../../src/agente/render/cargas.ts";
import { vistaAlzado } from "../../../../src/agente/render/alzado.ts";
import { compilar } from "../../../../src/compilador/compilar.ts";
import type { ModeloFisico, Vec2 } from "../../../../src/compilador/fisico.ts";
import { cubierta, cubiertaViguetas, piramide } from "../../../../src/pruebas/cubiertas.ts";
import { rampa } from "../../../../src/pruebas/rampas.ts";
import { alambrico } from "../../../../src/visor/alambrico.ts";
import { piezasSolido } from "../../../../src/visor/solido.ts";

type P3 = [number, number, number];
const f6 = (x: number) => (Math.abs(x) < 5e-7 ? "0" : x.toFixed(4));

/** Plano z = a + b·x + c·y por mínimos cuadrados, y su mayor residuo. */
function ajustar(ps: readonly P3[]): { z: (x: number, y: number) => number; residuo: number } {
  const n = ps.length;
  const [mx, my, mz] = [0, 1, 2].map((k) => ps.reduce((s, p) => s + p[k]!, 0) / n) as P3;
  let [sxx, sxy, syy, sxz, syz] = [0, 0, 0, 0, 0];
  for (const p of ps) {
    const [x, y, z] = [p[0] - mx, p[1] - my, p[2] - mz];
    sxx += x * x;
    sxy += x * y;
    syy += y * y;
    sxz += x * z;
    syz += y * z;
  }
  const det = sxx * syy - sxy * sxy;
  const b = (sxz * syy - syz * sxy) / det;
  const c = (syz * sxx - sxz * sxy) / det;
  const z = (x: number, y: number) => mz + b * (x - mx) + c * (y - my);
  return { z, residuo: Math.max(...ps.map((p) => Math.abs(z(p[0], p[1]) - p[2]))) };
}

function medir(titulo: string, f: ModeloFisico, planoAlzado?: { desde: Vec2; hasta: Vec2; profundidad?: number }) {
  console.log(`\n## ${titulo}`);
  const c = compilar(f);
  if (!c.valido) {
    console.log(`  NO COMPILA: ${c.diagnosticos.filter((d) => d.severidad === "error").map((d) => `${d.codigo}: ${d.mensaje.slice(0, 160)}`).join(" | ")}`);
    return;
  }
  const N = c.modelo.nudos;
  const sol = piezasSolido(f, c).piezas;
  const al = alambrico(f);
  const segs = (id: string): [P3, P3][] => {
    const k = al.objetos.findIndex((o) => o.id === id);
    const r: [P3, P3][] = [];
    for (let i = 0; i < al.objeto.length; i++)
      if (al.objeto[i] === k) {
        const s = al.segmentos;
        r.push([
          [s[6 * i]! + al.origen[0], s[6 * i + 1]! + al.origen[1], s[6 * i + 2]! + al.origen[2]],
          [s[6 * i + 3]! + al.origen[0], s[6 * i + 4]! + al.origen[1], s[6 * i + 5]! + al.origen[2]],
        ]);
      }
    return r;
  };
  const vsol = (id: string): P3[] => sol.filter((x) => x.id === id).flatMap((x) => x.caras.flatMap((q) => q.p.map((v) => [v[0], v[1], v[2]] as P3)));
  const fila = (...x: (string | number)[]) => console.log(`  ${x.map((v) => (typeof v === "number" ? f6(v) : v)).join(" | ")}`);

  // Losas y paños: el plano de sus nudos
  const planos = new Map<string, (x: number, y: number) => number>();
  for (const [id, ls] of Object.entries(c.mapeo.losas ?? {})) {
    const ns = new Set<number>();
    for (const i of ls) for (const n of c.modelo.laminas![i]!.nudos) ns.add(typeof n === "number" ? n : N.findIndex((q) => q.id === n));
    const pts = [...ns].map((n) => [N[n]!.x, N[n]!.y, N[n]!.z] as P3);
    if (pts.length < 3) continue;
    const a = ajustar(pts);
    planos.set(id, a.z);
    // sólido: la cara de arriba (por (x, y), el vértice más alto)
    const arriba = new Map<string, P3>();
    for (const v of vsol(id)) {
      const k = `${v[0].toFixed(6)},${v[1].toFixed(6)}`;
      if (!arriba.has(k) || arriba.get(k)![2] < v[2]) arriba.set(k, v);
    }
    const dS = Math.max(...[...arriba.values()].map((v) => Math.abs(v[2] - a.z(v[0], v[1]))));
    const dA = Math.max(0, ...segs(id).flat().map((v) => Math.abs(v[2] - a.z(v[0], v[1]))));
    fila(`losa ${id}`, `nudos ${pts.length}, residuo del plano`, a.residuo, "sólido (cara de arriba) − plano de los nudos, máx", dS, "alámbrico − plano, máx", dA);
  }
  for (const [id, vs] of Object.entries(c.mapeo.panos ?? {})) {
    const pts: P3[] = [];
    for (const v of vs) for (const b of c.mapeo.piezas[v] ?? []) for (const n of [...c.modelo.barras![b]!.nudos]) {
      const q = typeof n === "number" ? N[n]! : N.find((x) => x.id === n)!;
      pts.push([q.x, q.y, q.z]);
    }
    if (pts.length < 3) continue;
    const a = ajustar(pts);
    planos.set(id, a.z);
    const arriba = new Map<string, P3>();
    for (const v of vsol(id)) {
      const k = `${v[0].toFixed(6)},${v[1].toFixed(6)}`;
      if (!arriba.has(k) || arriba.get(k)![2] < v[2]) arriba.set(k, v);
    }
    const dS = arriba.size ? Math.max(...[...arriba.values()].map((v) => Math.abs(v[2] - a.z(v[0], v[1])))) : NaN;
    const dA = Math.max(0, ...segs(id).flat().map((v) => Math.abs(v[2] - a.z(v[0], v[1]))));
    fila(`paño ${id}`, `nudos de viguetas ${pts.length}, residuo`, a.residuo, "sólido (arriba) − plano, máx", dS, "alámbrico − plano, máx", dA);
  }

  // Pilares: el nudo de cada planta frente al alámbrico y al sólido
  let [dPA, dPSmin, dPSmax, nP] = [0, Infinity, -Infinity, 0];
  const peor: string[] = [];
  for (const p of f.pilares ?? []) {
    const zn = c.mapeo.nudosPilar[`${p.id}@${p.hasta}`];
    if (zn === undefined) continue;
    const z = N[zn]!.z;
    const za = Math.max(...segs(p.id).flat().map((v) => v[2]));
    const zs = Math.max(...vsol(p.id).map((v) => v[2]));
    if (Math.abs(za - z) > dPA) dPA = Math.abs(za - z);
    if (Math.abs(za - z) > 1e-4) peor.push(`${p.id}: alámbrico ${f6(za)}, nudo ${f6(z)}`);
    dPSmin = Math.min(dPSmin, zs - z);
    dPSmax = Math.max(dPSmax, zs - z);
    nP++;
  }
  fila(`pilares (${nP})`, "cabeza del alámbrico − nudo, máx", dPA, "cabeza del sólido − nudo, de", dPSmin, "a", dPSmax);
  for (const x of peor.slice(0, 4)) console.log(`     ${x}`);
  // Los nudos intermedios de un pilar partido por una rampa: ¿están en el alámbrico?
  for (const p of f.pilares ?? []) {
    const bs = c.mapeo.piezas[p.id] ?? [];
    const zsN = [...new Set(bs.flatMap((b) => [...c.modelo.barras![b]!.nudos]).map((n) => (typeof n === "number" ? N[n]! : N.find((x) => x.id === n)!).z.toFixed(4)))].map(Number).sort((a, b) => a - b);
    const plantas = new Set(Object.entries(c.mapeo.nudosPilar).filter(([k]) => k.startsWith(`${p.id}@`)).map(([, n]) => N[n]!.z.toFixed(4)));
    const extra = zsN.filter((z) => !plantas.has(z.toFixed(4)));
    if (extra.length) fila(`pilar ${p.id}`, `nudos fuera de las plantas (partido) en z = ${extra.map(f6).join(", ")}`);
  }

  // Vigas: los nudos de sus barras frente a la polilínea del alámbrico y al sólido
  for (const v of f.vigas ?? []) {
    const bs = c.mapeo.piezas[v.id] ?? [];
    const ns = bs.flatMap((b) => [...c.modelo.barras![b]!.nudos]).map((n) => (typeof n === "number" ? N[n]! : N.find((x) => x.id === n)!));
    if (!ns.length) continue;
    const ss = segs(v.id);
    let d = 0;
    for (const n of ns) {
      let m = Infinity;
      for (const [A, B] of ss) {
        const L2 = (B[0] - A[0]) ** 2 + (B[1] - A[1]) ** 2;
        const t = L2 ? Math.max(0, Math.min(1, ((n.x - A[0]) * (B[0] - A[0]) + (n.y - A[1]) * (B[1] - A[1])) / L2)) : 0;
        const q = [A[0] + t * (B[0] - A[0]), A[1] + t * (B[1] - A[1]), A[2] + t * (B[2] - A[2])];
        const dd = Math.hypot(q[0]! - n.x, q[1]! - n.y) < 0.05 ? Math.abs(q[2]! - n.z) : Infinity;
        m = Math.min(m, dd);
      }
      if (m !== Infinity) d = Math.max(d, m);
    }
    const vs = vsol(v.id);
    const zmaxN = Math.max(...ns.map((n) => n.z));
    const zminN = Math.min(...ns.map((n) => n.z));
    fila(`viga ${v.id}`, `nudos z ${f6(zminN)}…${f6(zmaxN)}`, "alámbrico − nudos, máx", d, "sólido: zmax − zmax nudos", Math.max(...vs.map((q) => q[2])) - zmaxN, "zmin sólido − zmin nudos", Math.min(...vs.map((q) => q[2])) - zminN);
  }

  // Muros: la cabeza y los huecos
  for (const m of f.muros ?? []) {
    const ls = c.mapeo.muros?.[m.id] ?? [];
    const pts = new Map<string, number[]>();
    for (const i of ls) for (const n of c.modelo.laminas![i]!.nudos) {
      const q = typeof n === "number" ? N[n]! : N.find((x) => x.id === n)!;
      const k = `${q.x.toFixed(4)},${q.y.toFixed(4)}`;
      pts.set(k, [...(pts.get(k) ?? []), q.z]);
    }
    const vs = vsol(m.id);
    const ss = segs(m.id).flat();
    let [dS, dA] = [0, 0];
    for (const [k, zs] of pts) {
      const [x, y] = k.split(",").map(Number) as [number, number];
      const zc = Math.max(...zs);
      const cerca = (v: P3) => Math.hypot(v[0] - x, v[1] - y) < 0.13;
      // el sólido tiene el espesor a los lados del eje: sus vértices a ±t/2
      const zsol = vs.filter((v) => Math.abs(Math.hypot(v[0] - x, v[1] - y) - m.espesor / 2) < 1e-3);
      if (zsol.length) dS = Math.max(dS, Math.abs(Math.max(...zsol.map((v) => v[2])) - zc));
      const zal = ss.filter(cerca);
      if (zal.length) dA = Math.max(dA, Math.abs(Math.max(...zal.map((v) => v[2])) - zc));
    }
    fila(`muro ${m.id}`, "cabeza: |sólido − nudos| máx (en las estaciones con vértice del sólido)", dS, "|alámbrico − nudos| máx (donde tiene puntos)", dA);
    // aristas verticales del alámbrico: su z más alta frente a la cabeza de los nudos en esa estación
    for (const q of m.puntos) {
      const zs = [...pts].filter(([k]) => Math.hypot(Number(k.split(",")[0]) - q[0], Number(k.split(",")[1]) - q[1]) < 1e-3).flatMap(([, z]) => z);
      const za = ss.filter((v) => Math.hypot(v[0] - q[0], v[1] - q[1]) < 1e-3).map((v) => v[2]);
      if (zs.length && za.length) fila(`  muro ${m.id}, vértice (${f6(q[0])}; ${f6(q[1])})`, "cabeza de los nudos", Math.max(...zs), "alámbrico, cotas", [...new Set(za.map((z) => z.toFixed(3)))].join(" "));
    }
    for (const h of m.huecos ?? []) {
      // en la estación media del hueco: las láminas que la cubren y el vano sin láminas
      const [A, B] = [m.puntos[0]!, m.puntos[1]!];
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      const sm = (h.desde + h.hasta) / 2;
      const iv: [number, number][] = [];
      for (const i of ls) {
        const qs = c.modelo.laminas![i]!.nudos.map((n) => (typeof n === "number" ? N[n]! : N.find((x) => x.id === n)!));
        const s = qs.map((q) => ((q.x - A[0]) * (B[0] - A[0]) + (q.y - A[1]) * (B[1] - A[1])) / L);
        if (Math.min(...s) <= sm && Math.max(...s) >= sm) {
          // la lámina es un trapecio: su z en sm, abajo y arriba
          const zEn = (lado: "abajo" | "arriba") => {
            const o = [...qs].map((q, k) => ({ q, s: s[k]! })).sort((a, b) => a.q.z - b.q.z);
            const par = lado === "abajo" ? [o[0]!, o[1]!] : [o[2]!, o[3]!];
            const [a, b] = par[0]!.s < par[1]!.s ? par : [par[1]!, par[0]!];
            return b.s === a.s ? a.q.z : a.q.z + ((sm - a.s) / (b.s - a.s)) * (b.q.z - a.q.z);
          };
          iv.push([zEn("abajo"), zEn("arriba")]);
        }
      }
      iv.sort((a, b) => a[0] - b[0]);
      const vanos: string[] = [];
      for (let i = 1; i < iv.length; i++) if (iv[i]![0] - iv[i - 1]![1] > 1e-6) vanos.push(`${f6(iv[i - 1]![1])}…${f6(iv[i]![0])}`);
      // el sólido: las cotas de sus vértices en las jambas del hueco
      const jamba = (s: number) => [A[0] + ((B[0] - A[0]) * s) / L, A[1] + ((B[1] - A[1]) * s) / L];
      const zj = (s: number) => [...new Set(vs.filter((v) => Math.abs(Math.hypot(v[0] - jamba(s)[0]!, v[1] - jamba(s)[1]!) - m.espesor / 2) < 1e-3).map((v) => v[2].toFixed(3)))].join(" ");
      fila(`  hueco de ${m.id} (escrito: de ${h.z0} a ${h.z1} sobre la base)`, `calculado (sin láminas) en s = ${sm}: ${vanos.join(" y ") || "ninguno"}`, `sólido, cotas en la jamba s = ${h.desde}: ${zj(h.desde)}`, `en s = ${h.hasta}: ${zj(h.hasta)}`);
    }
  }

  // Apoyos: el nudo frente al sólido, al alámbrico y al alzado físico
  const esc = planoAlzado ? vistaAlzado(f, planoAlzado, { huella: "x" }) : null;
  const zAlzado = (id: string): number[] => (esc ? esc.primitivas.filter((x) => "objeto" in x && x.objeto === id && (x.tipo === "marca" || x.tipo === "linea")).flatMap((x) => (x.tipo === "marca" ? [(x as { p: Vec2 }).p[1]] : (x as unknown as { puntos: Vec2[] }).puntos.map((q) => q[1]))) : []);
  for (const a of f.apoyos ?? []) {
    const n = c.mapeo.apoyos[a.id];
    if (n === undefined) continue;
    const zl = planos.size ? [...planos.values()].map((z) => z(a.x, a.y)) : [];
    fila(`apoyo ${a.id}`, "nudo z", N[n]!.z, "sólido zmax", Math.max(...vsol(a.id).map((v) => v[2])), "alámbrico zmax", Math.max(...segs(a.id).flat().map((v) => v[2])), `alzado físico: ${zAlzado(a.id).map(f6).join(" ") || "—"}`, `(planos de las losas ahí: ${zl.map(f6).join(" ")})`);
  }
  for (const a of f.apoyosLineales ?? []) {
    // los nudos coartados en uz a lo largo del apoyo
    const zs: number[] = [];
    for (const apoyo of c.modelo.apoyos ?? []) {
      if (!apoyo.coartados[2]) continue;
      const q = N[apoyo.nudo]!;
      for (let i = 1; i < a.puntos.length; i++) {
        const [A, B] = [a.puntos[i - 1]!, a.puntos[i]!];
        const L2 = (B[0] - A[0]) ** 2 + (B[1] - A[1]) ** 2;
        const t = ((q.x - A[0]) * (B[0] - A[0]) + (q.y - A[1]) * (B[1] - A[1])) / L2;
        if (t >= -1e-9 && t <= 1 + 1e-9 && Math.hypot(A[0] + t * (B[0] - A[0]) - q.x, A[1] + t * (B[1] - A[1]) - q.y) < 1e-6) zs.push(q.z);
      }
    }
    const zv = vsol(a.id).map((v) => v[2]);
    const za = segs(a.id).flat().map((v) => v[2]);
    fila(`apoyo lineal ${a.id}`, `nudos coartados ${zs.length}: z ${f6(Math.min(...zs))}…${f6(Math.max(...zs))}`, `sólido zmax ${zv.length ? f6(Math.max(...zv)) : "—"}`, `alámbrico z ${za.length ? `${f6(Math.min(...za))}…${f6(Math.max(...za))}` : "—"}`, `alzado físico: ${[...new Set(zAlzado(a.id).map(f6))].join(" ") || "—"}`);
  }
  // Barras entre niveles
  for (const b of f.barras ?? []) {
    const bs = c.mapeo.piezas[b.id] ?? [];
    const ns = bs.flatMap((k) => [...c.modelo.barras![k]!.nudos]).map((n) => (typeof n === "number" ? N[n]! : N.find((x) => x.id === n)!));
    const za = segs(b.id).flat().map((v) => v[2]);
    const zv = vsol(b.id).map((v) => v[2]);
    fila(`barra ${b.id}`, `nudos z ${f6(Math.min(...ns.map((n) => n.z)))}…${f6(Math.max(...ns.map((n) => n.z)))}`, `alámbrico ${f6(Math.min(...za))}…${f6(Math.max(...za))}`, `sólido ${f6(Math.min(...zv))}…${f6(Math.max(...zv))}`);
  }
  // Cargas dibujadas: las regiones, en el plano de los nudos de su losa
  for (const caso of f.casos) {
    for (const g of geometriaCargas(f, caso.id).cargas) {
      const cg = g.carga as { id: string; losa?: string; pano?: string };
      for (const r of g.regiones) {
        const z = planos.get(cg.losa ?? cg.pano ?? "");
        if (!z) continue;
        const d = Math.max(...r.P.flat().map((q) => Math.abs(cotaRegion(r, q[0], q[1]) - z(q[0], q[1]))));
        if (d > 1e-6) fila(`carga ${cg.id}`, "región dibujada − plano de los nudos, máx", d);
      }
      for (const pt of g.puntos) {
        // el nudo más cercano en planta con carga: se compara con el plano de la losa que haya ahí
        const zl = [...planos.entries()].map(([id, z]) => `${id}: ${f6(z(pt.p[0], pt.p[1]))}`).join(", ");
        fila(`carga puntual ${cg.id}`, "dibujada en z", pt.p[2], `planos de los nudos ahí: ${zl}`);
      }
    }
  }
}

const p = 0.3;
const uz: [boolean, boolean, boolean, boolean, boolean, boolean] = [false, false, true, false, false, false];
medir("dos aguas", cubierta({ p }));
medir("dos aguas con vigas", cubierta({ p, vigas: true }));
medir("dos aguas con vigas, girada 30°", cubierta({ p, vigas: true, giro: 30 }));
medir("cuatro aguas con vigas", piramide(p, true));
medir("paños de viguetas", cubiertaViguetas({ p }));
{
  const m = cubierta({ p, muro: true });
  medir("dos aguas con muro (M, por y = 3, cruza la cumbrera) y un hueco de 0,5 a 2,6 m en s = 2…4", { ...m, muros: m.muros!.map((x) => ({ ...x, huecos: [{ desde: 2, hasta: 4, z0: 0.5, z1: 2.6 }] })) });
  // muro bajo un solo faldón, en la parte alta: por x = 4,5 (cabeza a 3 + 1,35 = 4,35)
  medir("dos aguas con un muro por x = 4,5 (cabeza a 4,35) con una ventana de 1,0 a 2,2 m", { ...m, muros: [{ id: "M", puntos: [[4.5, 1], [4.5, 5]], desde: "N0", hasta: "N1", espesor: 0.25, material: "H", huecos: [{ desde: 1, hasta: 3, z0: 1, z1: 2.2 }] }] });
}
{
  const m = cubierta({ p });
  medir(
    "dos aguas con un apoyo puntual (AP, bajo A en x = 3), uno lineal (AL, bajo B por x = 9) y una barra del pie de P1 a la cabeza de P2",
    {
      ...m,
      secciones: [...m.secciones, { id: "t", material: "H", forma: "rectangular", b: 0.2, h: 0.2 }],
      apoyos: [{ id: "AP", planta: "N1", x: 3, y: 9, coartados: uz }],
      apoyosLineales: [{ id: "AL", planta: "N1", puntos: [[9, 1], [9, 5]], coartados: uz }],
      barras: [{ id: "B1", inicio: { planta: "N0", x: 0, y: 0 }, fin: { planta: "N1", x: 6, y: 0 }, seccion: "t" }],
    } as ModeloFisico,
    { desde: [-1, 9], hasta: [14, 9], profundidad: 0.5 },
  );
  medir("lo mismo, alzado por x = 9 (el apoyo lineal a lo largo)", { ...m, apoyosLineales: [{ id: "AL", planta: "N1", puntos: [[9, 1], [9, 5]], coartados: uz }] } as ModeloFisico, { desde: [9, -1], hasta: [9, 13], profundidad: 0.5 });
}
medir("rampa con pilares a los lados y vigas", rampa({ pilaresLado: true, vigas: true }));
medir("rampa sin losa abajo (apoyo lineal en el arranque)", rampa({ sinLosaAbajo: true }), { desde: [0, 4], hasta: [12, 4], profundidad: 0.5 });
