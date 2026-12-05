/**
 * Fase MU (`docs/fem3d/muros.md` §6, criterios 2 y 3): las franjas de armado de los muros y el perfil
 * de su base.
 *
 * - El muro de sótano en flexión cilíndrica de C3 (`validacion/c3/oraculos.ts`): el mx de la franja
 *   vertical del centro frente a M(z) = p₀(H − z)³/(6H), ≤ 1 %, en la cara del terreno.
 * - La losa sobre dos muros de C3: el momento de la cabeza del muro frente al pórtico equivalente.
 * - La suma de las franjas de una estación de fuerzas nodales es el corte del tramo, a 1e-9.
 * - El perfil de la base suma el corte de la base y las reacciones del muro, a 1e-9, y no depende de h.
 * - Metamórficas: trasladar y girar la planta, y dar el muro al revés.
 * - En dos direcciones: el muro de un depósito cuadrado (apoyado abajo y arriba, empotrado en las
 *   esquinas por simetría) frente a la serie de Lévy (`validacion/mu/levy.ts`), ≤ 3 % del mayor |M|;
 *   y, con la malla por defecto, el momento de la esquina con el refinamiento de los muros (MU2-2).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { compararDeposito } from "../../validacion/mu/levy.ts";
import { LOSA_MUROS, losaMurosFisico, porticoEquivalente, SOTANO, sotanoExacto, sotanoFisico } from "../../validacion/c3/oraculos.ts";
import { calcular } from "../motor/calcular.ts";
import { Cortes } from "../motor/cortes.ts";
import { Diagnosticos } from "../motor/diagnosticos.ts";
import type { ResultadoCaso } from "../motor/modelo.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { casosValidos } from "../pruebas/comparar.ts";
import { planos, transformar } from "../pruebas/metamorficasFisicas.ts";
import { compilar, type ResultadoCompilacion } from "./compilar.ts";
import { resolverOpciones, type ModeloFisico, type OpcionesCompilacion } from "./fisico.ts";
import { EsfuerzosFranjasMuros } from "./franjasMuros.ts";
import { validar } from "./validar.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

function preparar(f: ModeloFisico, op: OpcionesCompilacion) {
  const c = compilar(f, op);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
  const casos = casosValidos(calcular(c.modelo));
  const ctx = validar(f, resolverOpciones(op), new Diagnosticos())!;
  return { r: c as Extract<ResultadoCompilacion, { valido: true }>, casos, fm: new EsfuerzosFranjasMuros(ctx, c, casos) };
}

const OP = { tamanoMalla: 0.75, modificadores: {} };

describe("franjas de los muros (MU2)", () => {
  it("las franjas de un muro: ⌈L/1 m⌉ verticales por tramo y ⌈H/1 m⌉ horizontales por planta", () => {
    const { fm } = preparar(sotanoFisico(), OP);
    const fr = fm.franjas("M");
    expect(fr.filter((f) => f.direccion === "vertical")).toHaveLength(Math.ceil(SOTANO.L));
    expect(fr.filter((f) => f.direccion === "horizontal")).toHaveLength(Math.ceil(SOTANO.H));
    expect(fm.franjas("no-existe")).toEqual([]);
    expect(fm.estaciones("M:T1:V99")).toBeNull();
  });

  it("muro de sótano en flexión cilíndrica: el mx de la franja del centro, a ≤ 1 % de M(z), en la cara del terreno", () => {
    const { fm, r } = preparar(sotanoFisico(), OP);
    const id = `M:T1:V${SOTANO.L / 2}`;
    const e = fm.estaciones(id)!;
    const M0 = sotanoExacto(0).M;
    const base = e.estaciones.find((x) => x.tipo === "base")!;
    expect(base.metodo).toBe("fuerzas-nodales");
    expect(Math.abs(base.medios[0]!) / M0 - 1).toBeLessThan(0.01);
    // Las de paso por campos, frente a la solución cerrada (relativas al momento de la base)
    let peor = 0;
    for (const x of e.estaciones.filter((y) => y.tipo === "paso")) peor = Math.max(peor, Math.abs(Math.abs(x.medios[0]!) - sotanoExacto(x.l).M) / M0);
    expect(peor).toBeLessThan(0.01);
    // El terreno, a la derecha (empuje «derecho»): tracciona la cara derecha en la base
    const w = fm.envolvente(id, [[1]])!;
    const i = e.estaciones.indexOf(base);
    expect(w[i]!.derecha / M0 - 1).toBeLessThan(0.02);
    expect(w[i]!.derecha).toBeGreaterThan(0.9 * M0);
    expect(w[i]!.izquierda).toBeLessThan(0.05 * M0);
    // El cortante de la base: la resultante del empuje, p₀H/2
    expect(Math.abs(Math.abs(base.cortantes[0]!) / ((SOTANO.p0 * SOTANO.H) / 2) - 1)).toBeLessThan(0.02);
    void r;
  });

  it("la suma de las franjas de una estación de fuerzas nodales es el corte del tramo (1e-9)", () => {
    const { fm, r, casos } = preparar(sotanoFisico(), OP);
    const vs = fm.franjas("M").filter((f) => f.direccion === "vertical");
    let N = 0;
    let My = 0;
    let V = 0;
    for (const f of vs) {
      const b = fm.estaciones(f.id)!.estaciones.find((x) => x.tipo === "base")!;
      My += b.medios[0]! * b.anchoEnMuro;
      N += b.membrana[0]! * b.anchoEnMuro;
      V += b.cortantes[0]! * b.anchoEnMuro;
    }
    // El corte de la base con x hacia arriba sobre el muro entero, lo de encima (normal hacia abajo, al convenio de x hacia arriba)
    // (z: la normal a la derecha del muro de (0, 0) a (L, 0), −y; y = z × x = +x)
    const c = new Cortes(r.modelo).cortar({ origen: [0, 0, 0], x: [0, 0, -1], vz: [0, -1, 0], y: [0, SOTANO.L], soloLaminas: true }, casos as ResultadoCaso[]);
    expect(c.valido).toBe(true);
    const escala = Math.abs(c.esfuerzos[4]!);
    expect(Math.abs(My - c.esfuerzos[4]!) / escala).toBeLessThan(1e-9);
    expect(Math.abs(V + c.esfuerzos[2]!) / Math.abs(c.esfuerzos[2]!)).toBeLessThan(1e-9);
    expect(Math.abs(N - c.esfuerzos[0]!)).toBeLessThan(1e-9 * escala);
  });

  it("losa sobre dos muros: el momento en la cabeza del muro, a ≤ 2 % del pórtico equivalente", () => {
    const { fm } = preparar(losaMurosFisico(), OP);
    const ref = porticoEquivalente();
    const f = fm.franjas("M1").find((x) => x.direccion === "vertical" && x.t0 <= LOSA_MUROS.W / 2 && x.t1 >= LOSA_MUROS.W / 2)!;
    const cabeza = fm.estaciones(f.id)!.estaciones.find((x) => x.tipo === "cabeza")!;
    expect(Math.abs(Math.abs(cabeza.medios[0]!) / Math.abs(ref.extremo) - 1)).toBeLessThan(0.02);
  });
});

describe("metamórficas de las franjas de los muros (MU2, criterio 2)", () => {
  /** mx, my, mxy y n de las estaciones de la franja, por caso. */
  const valores = (fm: EsfuerzosFranjasMuros, id: string) => fm.estaciones(id)!.estaciones.flatMap((e) => [...e.medios, ...e.membrana, ...e.cortantes]);
  const M0 = sotanoExacto(0).M;

  for (const { nombre, t } of planos()) {
    it(`${nombre} de la planta: las mismas franjas con los mismos esfuerzos`, () => {
      const a = preparar(sotanoFisico(), OP).fm;
      const b = preparar(transformar(sotanoFisico(), t), OP).fm;
      for (const id of ["M:T1:V1", "M:T1:V12", "M:T1:H2"]) {
        const [va, vb] = [valores(a, id), valores(b, id)];
        expect(vb.length).toBe(va.length);
        expect(Math.max(...va.map((x, i) => Math.abs(x - vb[i]!)))).toBeLessThan(1e-6 * M0);
      }
    });
  }

  it("el muro al revés (y el empuje del otro lado): las franjas en el orden contrario, mx con el signo cambiado y las caras cambiadas", () => {
    const f = sotanoFisico();
    const g: ModeloFisico = { ...f, muros: f.muros!.map((w) => ({ ...w, puntos: [...w.puntos].reverse() })), cargas: f.cargas!.map((c) => (c.tipo === "empuje" ? { ...c, lado: c.lado === "derecho" ? ("izquierdo" as const) : ("derecho" as const) } : c)) };
    const a = preparar(f, OP).fm;
    const b = preparar(g, OP).fm;
    const n = Math.ceil(SOTANO.L);
    for (const j of [1, 7, 12]) {
      const [ea, eb] = [a.estaciones(`M:T1:V${j}`)!.estaciones, b.estaciones(`M:T1:V${n + 1 - j}`)!.estaciones];
      expect(eb.length).toBe(ea.length);
      ea.forEach((x, i) => expect(Math.abs(x.medios[0]! + eb[i]!.medios[0]!)).toBeLessThan(1e-6 * M0));
      const [wa, wb] = [a.envolvente(`M:T1:V${j}`, [[1]])!, b.envolvente(`M:T1:V${n + 1 - j}`, [[1]])!];
      wa.forEach((x, i) => {
        expect(Math.abs(x.derecha - wb[i]!.izquierda)).toBeLessThan(1e-6 * M0);
        expect(Math.abs(x.izquierda - wb[i]!.derecha)).toBeLessThan(1e-6 * M0);
      });
    }
  });
});

describe("perfil de la base (MU2, criterio 3)", () => {
  it("suma el corte de la base y las reacciones del muro (1e-9), y no depende de h", () => {
    const totales: number[] = [];
    for (const h of [0.75, 0.375]) {
      const { fm, r, casos } = preparar(sotanoFisico(), { ...OP, tamanoMalla: h });
      const [p] = fm.perfilBase("M")!;
      expect(p!.valido).toBe(true);
      const suma = [0, 2, 4].map((q) => p!.porMetro.reduce((a, v, j) => a + v[q]! * p!.tributaria[j]!, 0));
      expect(p!.tributaria.reduce((a, b) => a + b, 0)).toBeCloseTo(SOTANO.L, 9);
      // Las reacciones de los nudos de la base (lo que el terreno da al muro): el muro da lo contrario
      const c = casos[0]!;
      let Fy = 0;
      for (let n = 0; n < r.modelo.nudos.length; n++) if (Math.abs(r.modelo.nudos[n]!.z) < 1e-9) Fy += c.reacciones[6 * n + 1]!;
      // Vz con la normal del muro hacia −y (a la derecha de un muro de (0, 0) a (L, 0)): lo que el muro da a la base
      expect(Math.abs(suma[1]! - Fy) / Math.abs(Fy)).toBeLessThan(1e-9);
      totales.push(suma[2]!);
    }
    expect(Math.abs(totales[0]! / totales[1]! - 1)).toBeLessThan(1e-3);
  });
});

describe("en dos direcciones frente a Lévy (MU2, criterio 2)", () => {
  it("el muro de un depósito cuadrado: todas las estaciones a ≤ 3 % del mayor |M| de su dirección, y mejor al afinar", () => {
    const peor = (h: number) => {
      const { filas, escala } = compararDeposito(h);
      const e = (d: string) => Math.max(...filas.filter((x) => x.franja.includes(d)).map((x) => Math.abs(x.fem - x.levy) / (d === ":V" ? escala.vertical : escala.horizontal)));
      return { v: e(":V"), h: e(":H"), n: filas.length };
    };
    const grueso = peor(0.25);
    const fino = peor(0.125);
    expect(fino.n).toBeGreaterThan(100);
    expect(fino.v).toBeLessThan(0.025);
    expect(fino.h).toBeLessThan(0.025);
    expect(grueso.v).toBeLessThan(0.035);
    expect(grueso.h).toBeLessThan(0.035);
    expect(fino.h).toBeLessThan(grueso.h);
  });

  it("MU2-2: con la malla por defecto y el refinamiento de las esquinas, el momento horizontal de la esquina a menos de la mitad del error de antes (≤ 6 % de su valor)", () => {
    const esquina = (refinoMuros: boolean) => compararDeposito(0.75, { refinoMuros }).filas.filter((x) => x.tipo === "extremo" && x.l === 0).map((x) => Math.abs(x.fem / x.levy - 1));
    const [con, sin] = [esquina(true), esquina(false)];
    expect(con).toHaveLength(3);
    con.forEach((e, i) => {
      expect(e).toBeLessThan(0.06);
      expect(e).toBeLessThan(0.6 * sin[i]!);
    });
  });
});
