/**
 * CO2-n (`docs/fem3d/comprobaciones.md` §8.58): la propuesta con corridas y refuerzos de diámetros distintos.
 *
 * - Todo lo que cumplía, cumple; y ningún pórtico lleva más acero que con una armadura por zona.
 * - Lo que se da es lo que se comprueba: guardado y comprobado, las mismas filas.
 * - A los dos lados de cada apoyo, el mismo refuerzo; un diámetro no pasa del doble del otro; al menos la
 *   cuarta parte de la inferior llega a los apoyos.
 * - Lo del usuario no se toca, y si sus corridas de abajo se quedan cortas en el centro, se les pone refuerzo.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { porticoVigas, type VariantePortico } from "../../../validacion/co/modelosVigas.ts";
import { compilar } from "../../compilador/compilar.ts";
import { Consultas } from "../../compilador/consultas.ts";
import { calcular } from "../../motor/calcular.ts";
import { iniciarNucleo } from "../../nucleo/index.ts";
import { armadoViga, erroresArmadoViga, type ArmadoVanoViga, type BarrasCara } from "../armado.ts";
import { comprobarVano } from "../comprobar/vigas.ts";
import { demandasViga } from "../demandas/vigas.ts";
import { despiecePortico } from "../despieceVigas.ts";
import { datosDespiece, porticosDe } from "../porticos.ts";
import { armadoPropuestoVigas, comprobarVigas, type OpcionesVigas } from "../vigas.ts";
import { AHORRO_MINIMO, SALTO_DIAMETROS } from "./mezclaVigas.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

function consultas(v: VariantePortico = {}): Consultas {
  const f = porticoVigas(v);
  const c = compilar(f);
  if (!c.valido) throw new Error("no compila");
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error("no calcula");
  return new Consultas(f, c, r.casos, {}, r.modal);
}
type Vigas = Record<string, (ArmadoVanoViga | null)[]>;
function proponer(q: Consultas, previo?: Vigas, op: OpcionesVigas = {}) {
  const r = comprobarVigas(q, previo, undefined, { proponer: true, filas: true, ...op });
  if (!r.valido) throw new Error("no válido");
  return { valor: r.valor, armado: armadoPropuestoVigas(r.valor, previo) };
}
const area = (b: BarrasCara) => (b.n * Math.PI * b.diametro ** 2) / 4;
const vanosDe = (r: ReturnType<typeof proponer>) => r.valor.vigas.flatMap((g) => g.vanos.map((v) => ({ clave: `${g.viga}/${v.vano}`, v, a: v.armado! })));

describe("CO2-n: proponer con corridas y refuerzos de diámetros distintos", () => {
  it("cumple lo mismo con menos acero en el despiece, y lo propuesto es lo que se comprueba", () => {
    for (const variante of [{}, { cm: 40, q: 25, sismo: true }] as VariantePortico[]) {
      const q = consultas(variante);
      const [antes, r] = [proponer(q, undefined, { mezclar: false }), proponer(q)];
      expect(r.valor.resumen).toMatchObject({ vanos: 18, cumplen: 18, sinArmado: 0 });
      let [mezclados, cambian] = [0, 0];
      for (const p of porticosDe(q)) {
        const kg = (x: Vigas) => despiecePortico(p, Object.fromEntries(p.vanos.map((v) => [v.clave, x[v.viga]?.[v.vano]])), datosDespiece(p)).acero.total;
        const [a, b] = [kg(antes.armado), kg(r.armado)];
        // Donde cambia algo, ahorra; donde no, es lo de antes
        const igual = p.vanos.every((v) => JSON.stringify(antes.armado[v.viga]![v.vano]) === JSON.stringify(r.armado[v.viga]![v.vano]));
        if (igual) continue;
        cambian++;
        expect(b, p.id).toBeLessThanOrEqual(a - AHORRO_MINIMO + 1e-6);
        // El mismo refuerzo a los dos lados de cada apoyo
        p.apoyos.forEach((_, i) => {
          const lado = (l: 0 | 1) => {
            const v = p.vanos.find((y) => y.apoyos[l] === i);
            return v && r.armado[v.viga]![v.vano]![(v.invertida ? l === 0 : l === 1) ? "refuerzoFin" : "refuerzoInicio"];
          };
          if (p.vanos.some((v) => v.apoyos[0] === i) && p.vanos.some((v) => v.apoyos[1] === i)) expect(lado(1)).toEqual(lado(0));
        });
      }
      for (const { clave, v, a } of vanosDe(r)) {
        expect(erroresArmadoViga(a), clave).toEqual([]);
        for (const [c, f] of [[a.superior, a.refuerzoInicio], [a.superior, a.refuerzoFin], [a.inferior, a.refuerzoInferior]] as const) {
          if (!f) continue;
          if (f.diametro !== c.diametro) mezclados++;
          expect(Math.max(f.diametro, c.diametro) / Math.min(f.diametro, c.diametro), clave).toBeLessThanOrEqual(SALTO_DIAMETROS);
        }
        if (a.refuerzoInferior) expect(4 * area(a.inferior), clave).toBeGreaterThanOrEqual(area(a.inferior) + area(a.refuerzoInferior));
        // Las filas que se dan son las de ese armado
        const d = demandasViga(q, clave.split("/")[0]!);
        if (!d.valido) throw new Error(clave);
        const c = comprobarVano(d.valor, d.valor.vanos[v.vano]!, armadoViga(a));
        expect(c.cumple).toBe(true);
        expect(v.filas!.map((f) => [f.id, f.aprovechamiento])).toEqual(c.filas.map((f) => [f.id, Number.isFinite(f.aprovechamiento) ? f.aprovechamiento : null]));
      }
      expect(cambian).toBeGreaterThan(0);
      expect(mezclados).toBeGreaterThan(0);
      expect(proponer(q).armado).toEqual(r.armado);
    }
  });

  it("proponer sólo el vano que falta da el de toda la viga: toma el refuerzo de sus vecinos", () => {
    const q = consultas({ cm: 40, q: 25, sismo: true });
    const { armado } = proponer(q);
    for (const id of ["F2-X0", "F1-X0"]) {
      const con = armado[id]!;
      const r = proponer(q, { [id]: [con[0]!, null, con[2]!] }, { ids: [id], soloSinArmado: true });
      expect(r.armado[id]).toEqual(con);
    }
  });

  it("las corridas de abajo que pone el usuario no se tocan: si en el centro no bastan, se les suma un refuerzo y deja de avisar", () => {
    const q = consultas({ cm: 40, q: 25, sismo: true });
    const { armado } = proponer(q);
    const suyo: ArmadoVanoViga = { ...armado["F2-X0"]![0]!, inferior: { n: 3, diametro: 16 }, fijas: ["inferior"] };
    delete suyo.refuerzoInferior;
    const previo = { "F2-X0": [suyo, armado["F2-X0"]![1]!, armado["F2-X0"]![2]!] };
    const sin = proponer(q, previo, { ids: ["F2-X0"], mezclar: false }).valor.vigas[0]!.vanos[0]!;
    expect(sin.cumple).toBe(false);
    expect(sin.aviso).toContain("la inferior 3Ø16");
    const con = proponer(q, previo, { ids: ["F2-X0"] }).valor.vigas[0]!.vanos[0]!;
    expect(con.armado!.inferior).toEqual({ n: 3, diametro: 16 });
    expect(con.armado!.fijas).toEqual(["inferior"]);
    expect(con.armado!.refuerzoInferior).toBeDefined();
    expect(con.aprovechamiento!).toBeLessThan(sin.aprovechamiento!);
    expect(con.filas!.filter((f) => f.estado === "fail").every((f) => f.zona === "inicio" || f.zona === "fin")).toBe(true);
    if (con.cumple) expect(con.aviso).toBeUndefined();
  });

  it("un refuerzo superior o inferior del usuario se queda como está", () => {
    const q = consultas({ cm: 40, q: 25, sismo: true });
    const { armado } = proponer(q);
    const v0 = armado["F2-X0"]![0]!;
    const suyo: ArmadoVanoViga = { ...v0, superiorFin: undefined, refuerzoFin: { n: 4, diametro: 25 }, refuerzoInferior: { n: 2, diametro: 20 }, fijas: ["refuerzoFin", "refuerzoInferior"] };
    delete suyo.superiorFin;
    const r = proponer(q, { "F2-X0": [suyo] }, { ids: ["F2-X0"] }).armado["F2-X0"]![0]!;
    expect(r).toMatchObject({ refuerzoFin: { n: 4, diametro: 25 }, refuerzoInferior: { n: 2, diametro: 20 }, fijas: ["refuerzoFin", "refuerzoInferior"] });
  });

  it("menos de la cuarta parte de la inferior en los apoyos no cumple", () => {
    const q = consultas();
    const d = demandasViga(q, "F1-X0");
    if (!d.valido) throw new Error("sin demandas");
    const de = (inferior: BarrasCara, refuerzoInferior: BarrasCara) => comprobarVano(d.valor, d.valor.vanos[0]!, armadoViga({ inferior, refuerzoInferior, superior: { n: 2, diametro: 16 }, cercos: { diametro: 8, separacion: 100 } })).filas.find((f) => f.id === "inf-apoyos")!;
    expect(de({ n: 2, diametro: 12 }, { n: 3, diametro: 25 })).toMatchObject({ estado: "fail", grupo: "inferior" });
    expect(de({ n: 2, diametro: 16 }, { n: 2, diametro: 20 }).estado).toBe("ok");
  });
});
