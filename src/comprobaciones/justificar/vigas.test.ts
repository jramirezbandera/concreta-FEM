/**
 * JU5 (`docs/fem3d/justificacion.md` §10): el desarrollo de las vigas de hormigón con entradas al azar, sin calcular
 * ningún modelo. Lo que en los ejemplos casi no sale (torsión armada, empuje de lado, tracción, lo que cuelga de una
 * peraltada, sismo, una sola barra por cara, barras de dos diámetros) llega también al número de cada fila, y ninguna
 * fila se queda sin desarrollo.
 */
import { expect, it } from "vitest";
import type { ArmadoViga } from "../armado.ts";
import { comprobarVano } from "../comprobar/vigas.ts";
import type { DemandasVano, DemandasViga, DemandasZona, ExtremoViga } from "../demandas/vigas.ts";
import { desarrolloViga } from "./vigas.ts";

/** Al azar, siempre lo mismo. */
function azar(semilla: number) {
  let s = semilla >>> 0;
  const uno = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { uno, entre: (a: number, b: number) => a + (b - a) * uno(), de: <T>(l: readonly T[]): T => l[Math.floor(uno() * l.length)]! };
}
type Azar = ReturnType<typeof azar>;

function caso(r: Azar): { dv: DemandasViga; v: DemandasVano; a: ArmadoViga } {
  const una = r.uno() < 0.1;
  const [b, h] = [una ? r.de([0.12, 0.15, 0.2]) : r.de([0.25, 0.3, 0.4, 0.6]), r.de([0.3, 0.45, 0.6, 0.8])];
  const [conN, conMz, conT, peraltada] = [r.uno() < 0.3, r.uno() < 0.4, r.uno() < 0.5, r.uno() < 0.3];
  const escala = r.de([0.2, 1, 2.5]) * b * h * h * 1000;
  const punto = (valor: (e: number[]) => number): ExtremoViga => {
    const e = [conN ? r.entre(-200, 300) : 0, conMz ? r.entre(-60, 60) : 0, r.entre(-1, 1) * escala, conT ? r.entre(-40, 40) * b : 0, r.entre(-1, 1) * escala, conMz ? r.entre(-40, 40) : 0];
    return { valor: valor(e), s: r.entre(0, 5), comb: r.de(["A", "B"]), esfuerzos: e };
  };
  const zona = (z: "inicio" | "centro" | "fin"): DemandasZona => {
    const ps = Array.from({ length: 4 }, () => punto((e) => e[4]!));
    const mayor = (f: (e: number[]) => number) => ps.reduce((m, p) => (f(p.esfuerzos) > f(m.esfuerzos) ? p : m));
    const [positivo, negativo] = [mayor((e) => e[4]!), mayor((e) => -e[4]!)];
    const [cortante, torsion] = [mayor((e) => Math.abs(e[2]!)), mayor((e) => Math.abs(e[3]!))];
    return {
      zona: z,
      desde: z === "inicio" ? 0 : z === "centro" ? 1 : 4,
      hasta: z === "inicio" ? 1 : z === "centro" ? 4 : 5,
      positivo,
      negativo,
      cortante: { ...cortante, valor: Math.abs(cortante.esfuerzos[2]!) },
      torsion: { ...torsion, valor: Math.abs(torsion.esfuerzos[3]!) },
      cpPositivo: { ...positivo, valor: 0.6 * positivo.valor },
      cpNegativo: { ...negativo, valor: 0.6 * negativo.valor },
      ...(peraltada ? { suspension: [{ fuerza: r.entre(5, 120), V: Math.abs(cortante.esfuerzos[2]!), T: Math.abs(torsion.esfuerzos[3]!), s: 1, comb: "A" }] } : {}),
    };
  };
  const barra = () => ({ n: una ? 1 : r.de([2, 3, 4]), diametro: r.de([12, 16, 20]) });
  const mezcla = !una && r.uno() < 0.3;
  const ramas = una ? 1 : r.de([2, 2, 4]);
  const a = {
    inferior: barra(),
    superior: barra(),
    ...(mezcla ? { refuerzoInicio: { n: 2, diametro: r.de([12, 20]) }, refuerzoFin: { n: 1, diametro: 25 }, refuerzoInferior: { n: 1, diametro: 16 } } : {}),
    cercos: { diametro: r.de([6, 8, 10]), separacion: r.de([80, 150, 250]), ramas },
    ...(r.uno() < 0.5 && !una ? { piel: { n: r.de([1, 2]), diametro: 12 } } : {}),
    recubrimiento: r.de([25, 30, 40]),
    fyk: r.de([400, 500]),
    phiEf: 2,
    exposicion: r.de(["XC1", "XC2", "XC4"] as const),
    flechaActiva: 400,
  } as ArmadoViga;
  const v = {
    indice: 0,
    desde: 0,
    hasta: 5,
    apoyos: ["P1", "P2"],
    torsionEquilibrio: conT && r.uno() < 0.5,
    zonas: [zona("inicio"), zona("centro"), zona("fin")],
    empotramiento: [punto(() => -0.3 * escala), null],
    flecha: null,
    sobreCimentacion: "L1",
    ...(r.uno() < 0.5 ? { sismo: { ac: 0.2, mu: 2, soportes: [true, r.uno() < 0.5] } } : {}),
  } as unknown as DemandasVano;
  const dv = { viga: "V", seccion: { id: "S", forma: "rectangular", b, h, material: "H" }, material: { id: "H", tipo: "hormigon", fck: r.de([25, 30, 50]) }, axilSinValor: false, ...(peraltada ? { peraltada: true } : {}), situaciones: [], combinaciones: 2, vanos: [v] } as unknown as DemandasViga;
  return { dv, v, a };
}

const vistas = new Map<string, number>();
it.each([1, 2, 3, 4])("las vigas, al azar (%i): todas las filas llegan a su número", (tanda) => {
  const r = azar(1000 * tanda);
  const malas: string[] = [];
  for (let i = 0; i < 90; i++) {
    const { dv, v, a } = caso(r);
    for (const f of comprobarVano(dv, v, a).filas) {
      const id = f.id.slice(f.id.indexOf("/") + 1);
      vistas.set(id, (vistas.get(id) ?? 0) + 1);
      try {
        const x = desarrolloViga(dv, v, a, f);
        if (!x) malas.push(`${i} ${f.id}: sin desarrollo`);
        else if (x.u !== null && !(x.u === f.aprovechamiento || Math.abs(x.u - f.aprovechamiento) <= 1e-6 * Math.max(1, f.aprovechamiento))) malas.push(`${i} ${f.id}: ${x.u} y ${f.aprovechamiento}`);
      } catch (e) {
        malas.push(`${i} ${f.id}: ${(e as Error).message}`);
      }
    }
  }
  expect(malas.slice(0, 15)).toEqual([]);
}, 120_000);

it("han salido todas las clases de filas", () => {
  for (const id of ["traccion", "inf-flexotraccion", "sup-flexotraccion", "inf-esviada", "sup-esviada", "cortante-esviado", "cortante-lateral-biela", "torsion-biela", "torsion-cercos", "torsion-longitudinal", "torsion-separacion", "torsion-barras", "torsion-compatibilidad", "suspension", "una-barra", "flecha-no-aplica", "sismo-inf-barras", "sismo-sup-barras", "sismo-inf-cuantia", "sismo-cercos", "inf-bending", "sup-empotramiento", "inf-apoyos"]) expect(vistas.get(id) ?? 0, id).toBeGreaterThan(0);
});
