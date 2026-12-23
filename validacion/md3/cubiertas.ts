/**
 * Fase MD3: las cinco cubiertas de madera calculadas, escritas como modelo físico: cada pieza, una barra de
 * punta a punta con su `dz`, y las que acaban en otra, descansando en ella. El compilador las parte y tiene
 * que dar los desplazamientos, las reacciones y los esfuerzos del modelo analítico de
 * `../sombra/madera/modelo.ts`, que es el del listado (`out_madera.txt`). Los datos no están en el repositorio.
 *
 * Uso: `bun validacion/md3/cubiertas.ts` (escribe out_cubiertas.txt).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import type { Barra, CargaFisica, ModeloFisico } from "../../src/compilador/fisico.ts";
import { calcular } from "../../src/motor/calcular.ts";
import type { ModeloAnalitico, Seis, Vec3 } from "../../src/motor/modelo.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { casosValidos } from "../../src/pruebas/comparar.ts";
import { montar, type Datos } from "../sombra/madera/modelo.ts";

const RAIZ = join(import.meta.dirname, "..", "..");

/** La cubierta como modelo físico: una planta a la cota de los durmientes y todas sus piezas, barras. */
export function fisicoCubierta(d: Datos): { fisico: ModeloFisico; piezas: Map<string, string[]> } {
  const { bid, barras, modelo } = montar(d);
  const piezas = new Map<string, string[]>();
  for (const b of bid) piezas.set(d.barras[b]!.pieza, [...(piezas.get(d.barras[b]!.pieza) ?? []), b]);
  const cargas: CargaFisica[] = [];
  const perfiles = new Set<string>();
  const de = (id: string) => id.replace("/", "-");
  const lista = [...piezas].map(([id, bs]): Barra => {
    const [ini, fin] = id.split("/") as [string, string];
    const [A, B] = [d.nudos[ini]!.p, d.nudos[fin]!.p];
    const L = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
    const s = (n: string) => ((p: Vec3) => ((p[0] - A[0]) * (B[0] - A[0]) + (p[1] - A[1]) * (B[1] - A[1]) + (p[2] - A[2]) * (B[2] - A[2])) / L)(d.nudos[n]!.p);
    bs.sort((x, y) => s(x.split("/")[0]!) - s(y.split("/")[0]!));
    piezas.set(id, bs);
    const lib = (n: string): Seis<boolean> | undefined => {
      const b = bs.find((x) => x.split("/").includes(n))!;
      const l = barras[bid.indexOf(b)]!.liberaciones;
      return (b.split("/")[0] === n ? l?.i : l?.j) as Seis<boolean> | undefined;
    };
    bs.forEach((b) => {
      const [i, j] = b.split("/") as [string, string];
      if (s(i) > s(j)) throw new Error(`${b} va al revés que su pieza ${id}`);
      modelo.casos.forEach((c) =>
        c.barras!.forEach((q, k) => {
          if (q.barra !== bid.indexOf(b) || q.tipo !== "distribuida") return;
          const [a, z] = [s(i) + (q.a ?? 0), q.b === undefined ? s(j) : s(i) + q.b];
          cargas.push({ tipo: "barra", id: `${de(b)}#${c.id}#${k}`, caso: c.id, barra: de(id), ejes: q.ejes, q: q.qa as Vec3, ...(q.qb ? { qb: q.qb as Vec3 } : {}), desde: Math.max(a, 0), hasta: Math.min(z, L) } as CargaFisica);
        }),
      );
    });
    const perfil = d.barras[bs[0]!]!.perfil;
    perfiles.add(perfil);
    const [li, lj] = [lib(ini), lib(fin)];
    const x = (p: Vec3) => ({ planta: "D", x: p[0], y: p[1], ...(p[2] ? { dz: p[2] } : {}) });
    return { id: de(id), inicio: x(A), fin: x(B), seccion: perfil, ...(li || lj ? { liberaciones: { ...(li ? { inicio: li } : {}), ...(lj ? { fin: lj } : {}) } } : {}) };
  });
  const { E, G } = barras[0]!.seccion;
  const fisico: ModeloFisico = {
    plantas: [{ id: "D", altura: null, diafragma: "ninguno" }],
    materiales: [{ id: "M", tipo: "general", E, G, peso: 0 }],
    secciones: [...perfiles].sort().map((p) => ({ id: p, material: "M", forma: "rectangular" as const, b: 0.1, h: 0.1 })),
    barras: lista,
    // Sólo los del listado: los giros que coarta donde todo está articulado los pone `compararCubierta`
    apoyos: Object.entries(d.nudos).flatMap(([n, x]) => (x.fijo.some(Boolean) ? [{ id: `A${n}`, planta: "D", x: x.p[0], y: x.p[1], coartados: x.fijo.slice(0, 6) as unknown as Seis<boolean> }] : [])),
    casos: modelo.casos.map((c) => ({ id: c.id })),
    cargas,
  };
  return { fisico, piezas };
}

export interface ComparacionCubierta {
  nudos: [number, number];
  barras: [number, number];
  /** Máximas diferencias: desplazamientos (mm) y esfuerzos de extremo (kN, kN·m), con el mayor valor de cada uno. */
  u: [number, number];
  N: [number, number];
  M: [number, number];
  avisos: string[];
}

export function compararCubierta(d: Datos): ComparacionCubierta {
  const { modelo, bid } = montar(d);
  const { fisico, piezas } = fisicoCubierta(d);
  const r = compilar(fisico);
  if (!r.valido) throw new Error([...new Set(r.diagnosticos.filter((x) => x.severidad === "error").map((x) => `${x.codigo}: ${x.mensaje}`))].slice(0, 8).join("\n"));
  // Las secciones del listado (sus áreas de cortante y su inercia a torsión): aquí se comparan los nudos y las uniones
  const deBarra = new Map<number, string>();
  for (const [id, bs] of piezas) r.mapeo.piezas[id.replace("/", "-")]!.forEach((k, i) => deBarra.set(k, bs[i]!));
  const mio: ModeloAnalitico & { apoyos?: ModeloAnalitico["apoyos"] } = { ...r.modelo, barras: r.modelo.barras!.map((b, k) => ({ ...b, seccion: modelo.barras![bid.indexOf(deBarra.get(k)!)]!.seccion })) };
  // El listado no tiene giros en un nudo en el que todas las barras están articuladas (`montar` los coarta)
  const cerca = (p: { x: number; y: number; z: number }) => mio.nudos.reduce((m, n, i) => ((dd) => (dd < m[1]! ? [i, dd] : m))(Math.hypot(n.x - p.x, n.y - p.y, n.z - p.z)), [-1, Infinity])[0]!;
  mio.apoyos = modelo.apoyos!.map((x) => ({ ...x, nudo: cerca(modelo.nudos[x.nudo]!) }));
  const [a, b] = [casosValidos(calcular(mio)), casosValidos(calcular(modelo))];
  const t: ComparacionCubierta = { nudos: [mio.nudos.length, modelo.nudos.length], barras: [mio.barras!.length, bid.length], u: [0, 0], N: [0, 0], M: [0, 0], avisos: [...new Set(r.diagnosticos.map((x) => x.codigo))] };
  const poner = (x: [number, number], v: number, w: number) => {
    x[0] = Math.max(x[0], Math.abs(v - w));
    x[1] = Math.max(x[1], Math.abs(w));
  };
  a.forEach((c, k) => {
    mio.barras!.forEach((x, i) => {
      const j = bid.indexOf(deBarra.get(i)!);
      const y = modelo.barras![j]!;
      for (const e of [0, 1]) {
        for (let g = 0; g < 3; g++) poner(t.u, c.u[6 * x.nudos[e]! + g]! * 1e3, b[k]!.u[6 * y.nudos[e]! + g]! * 1e3);
        for (let g = 0; g < 6; g++) poner(g < 3 ? t.N : t.M, c.esfuerzosBarras![12 * i + 6 * e + g]!, b[k]!.esfuerzosBarras![12 * j + 6 * e + g]!);
      }
    });
  });
  return t;
}

export const datosCubierta = (c: string): Datos | null => {
  const f = join(RAIZ, "validacion", "sombra", "madera", ".datos", `${c}.json`);
  return existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as Datos) : null;
};

if (import.meta.main) {
  await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));
  const l = ["Las cubiertas de madera como modelo físico, frente a su modelo analítico (diferencia máxima / mayor valor)", ""];
  for (const c of ["01", "02", "03", "04", "05"]) {
    const d = datosCubierta(c);
    if (!d) continue;
    try {
      const t = compararCubierta(d);
      const f = (x: [number, number]) => `${x[0].toExponential(1)} / ${x[1].toFixed(2)}`;
      l.push(`${c}: nudos ${t.nudos.join(" y ")}, barras ${t.barras.join(" y ")}; u ${f(t.u)} mm; N y V ${f(t.N)} kN; M y T ${f(t.M)} kN·m; avisos: ${t.avisos.join(", ") || "ninguno"}`);
    } catch (e) {
      l.push(`${c}: ${(e as Error).message}`);
    }
  }
  writeFileSync(join(import.meta.dirname, "out_cubiertas.txt"), `${l.join("\n")}\n`);
  console.log(l.join("\n"));
}
