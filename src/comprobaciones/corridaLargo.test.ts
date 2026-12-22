/**
 * Fase ZT3 (`docs/fem3d/comprobaciones.md` §8.50): la zapata corrida a lo largo del muro, con la cimentación en
 * el cálculo.
 *
 * - Los esfuerzos de sus barras, frente a OpenSeesPy (`validacion/zt3/`).
 * - El tirante de la base: el equilibrio, y frente al axil de la zapata si la base se suelta.
 * - Las tres filas, frente a las mismas cuentas hechas aquí combinación a combinación; bajo una puerta; con la
 *   base articulada; la armadura de arriba, y lo que se propone.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { modeloCalculo } from "../agente/cimentacionCalculo.ts";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { resolver } from "../../validacion/zt/comun.ts";
import { calcularZT2, MODELOS_ZT2, type CasoZT2, type Zapatas } from "../../validacion/zt/modelos.ts";
import { OPCIONES_ORACULO } from "../../validacion/zt/oraculo.ts";
import { modeloLargo } from "../../validacion/zt3/oraculo.ts";
import { OBRA_CORRIDA } from "../../validacion/mu/modelosCorrida.ts";
import { corridaCompleta, erroresZapataCorrida, textoZapataCorrida } from "./armadoCorridas.ts";
import { demandasCorrida, tirantesBase, type CorridaComprobada, type DemandasCorrida } from "./corridas.ts";
import { comprobarZapatas } from "./zapatas.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const hechos = new Map<string, CasoZT2>();
const caso = (id: string): CasoZT2 => {
  if (!hechos.has(id)) hechos.set(id, calcularZT2(MODELOS_ZT2[id]!()));
  return hechos.get(id)!;
};
const corrida = (x: CasoZT2, muro: string) => x.comprobacion.corridas!.find((z) => z.muro === muro)!;
const largo = (z: CorridaComprobada) => new Map(z.filas!.filter((f) => f.id.includes(":largo-")).map((f) => [f.id, f]));
const demandas = (x: CasoZT2, muro: string): DemandasCorrida => {
  const D = demandasCorrida(x.q, muro);
  if (!D.valido) throw new Error(muro);
  return D.valor;
};
/** Comprueba un modelo con su cimentación en el cálculo y otra zapata escrita para el muro. */
const comprobar = (x: CasoZT2, armado: Zapatas, op: { proponer?: boolean } = {}) => {
  const z = comprobarZapatas(x.q, armado.zapatas, OBRA_CORRIDA, { corridas: armado.zapatasCorridas, combinadas: armado.zapatasCombinadas, filas: true, ...op });
  if (!z.valido) throw new Error("no se comprueba");
  return z.valor.corridas!;
};

describe("ZT3: los esfuerzos de la zapata a lo largo, frente a OpenSeesPy", () => {
  it("dos muros en esquina: V, T y My de cada barra, a ≤ 4,5 %, 1 % y 2,5 % del mayor", () => {
    const o = JSON.parse(readFileSync(join(import.meta.dirname, "__fixtures__", "opensees-zt3.json"), "utf8")) as Record<string, number[][]>;
    const { q } = resolver(modeloLargo(), OPCIONES_ORACULO);
    const barras = ["M1", "M2"].flatMap((m) => q.zapataMuro(m));
    q.fisico.casos.forEach((c, k) => {
      const f = o[c.id]!;
      expect(f.length).toBe(barras.length);
      for (const [i, tol] of [[2, 0.045], [3, 0.01], [4, 0.025]] as const) {
        const escala = Math.max(...f.map((x) => Math.abs(x[i]!)));
        barras.forEach((b, j) => {
          // `localForce` son las que los nudos hacen a la barra: en el inicio, V y T con el signo contrario al esfuerzo y My con el suyo; en el final, al revés
          const [a, z] = i === 4 ? [f[j]![i]!, -f[j]![6 + i]!] : [-f[j]![i]!, f[j]![6 + i]!];
          expect(Math.abs(b.extremos[0][6 * k + i]! - a), `${c.id}, barra ${j}, ${i}`).toBeLessThan(tol * escala);
          expect(Math.abs(b.extremos[1][6 * k + i]! - z), `${c.id}, barra ${j}, ${i}, final`).toBeLessThan(tol * escala);
        });
      }
    });
  });
});

describe("ZT3: el tirante de la base", () => {
  it("se anula al final del tramo, y a trozos es la reacción acumulada menos su media", () => {
    const nb = 2;
    const porMetro = [[0, 3, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0], [0, -1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0], [0, -2, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0]].map((x) => Float64Array.from(x));
    const t = tirantesBase({ porMetro, tributaria: [1, 1, 1] }, nb);
    // El primer caso, sin fuerza neta: 3, 2, 0. El segundo, toda ella neta: la lleva el rozamiento
    expect(t.map((x) => x[0])).toEqual([3, 2, 0]);
    for (const x of t) expect(x[1]).toBeCloseTo(0, 12);
  });

  it("un pilar sobre el muro: tracciona, y cubre el axil que lleva la zapata si la base se suelta a lo largo", () => {
    const mc = modeloCalculo({ ...MODELOS_ZT2["pilar-en-muro"]!(), obra: OBRA_CORRIDA } as Parameters<typeof modeloCalculo>[0], 15000);
    const c = compilar(mc.modelo);
    if (!c.valido) throw new Error("no compila");
    const r = calcular(c.modelo);
    if (!r.valido) throw new Error("no calcula");
    const q = new Consultas(mc.modelo, c, r.casos, {}, r.modal);
    const pb = q.perfilBaseMuro("M");
    if (!pb.valido) throw new Error("sin perfil");
    const T = tirantesBase(pb.valor[0]!, q.nb);
    // La base, suelta a lo largo menos en el nudo del centro
    const barras = c.mapeo.barras.flatMap((b, i) => (b.zapata ? [i] : []));
    const nudos = [...new Set(barras.flatMap((i) => [...c.modelo.barras![i]!.nudos]))];
    const [A, B] = mc.modelo.muros![0]!.puntos as unknown as [readonly number[], readonly number[]];
    const eje = Math.abs(B[0]! - A[0]!) > Math.abs(B[1]! - A[1]!) ? 0 : 1;
    const X = (n: number) => (eje ? c.modelo.nudos[n]!.y : c.modelo.nudos[n]!.x);
    const medio = (A[eje]! + B[eje]!) / 2;
    const fijo = nudos.reduce((m, n) => (Math.abs(X(n) - medio) < Math.abs(X(m) - medio) ? n : m));
    const suelto = calcular({ ...c.modelo, apoyos: c.modelo.apoyos!.map((a) => (nudos.includes(a.nudo) && a.nudo !== fijo ? { ...a, coartados: a.coartados.map((y, i) => (i === eje ? false : y)) as unknown as typeof a.coartados } : a)) });
    if (!suelto.valido) throw new Error("suelta, no calcula");
    const N = Math.max(...barras.map((i) => suelto.casos[0]!.esfuerzosBarras[12 * i]!));
    const t = Math.max(...T.map((x) => x[0]!));
    // El resto, hasta el tirante entero, lo lleva el pie del muro
    expect(N).toBeGreaterThan(50);
    expect(N / t).toBeGreaterThan(0.7);
    expect(N / t).toBeLessThan(1);
  });
});

describe("ZT3: las filas", () => {
  it("frente a las mismas cuentas, combinación a combinación", () => {
    for (const [id, muro] of [["esquina", "M"], ["te", "M"], ["te", "MT"], ["pilar-en-muro", "M"]] as const) {
      const x = caso(id);
      const D = demandas(x, muro);
      const z = MODELOS_ZT2[id]!().armado.zapatasCorridas![muro]!;
      if (!corridaCompleta(z, D.tramos.length)) throw new Error(id);
      const f = largo(corrida(x, muro));
      const lista = x.q.combinaciones({ situaciones: ["ELU-PT", "ELU-ACC", "ELU-SIS"] });
      if (!lista.valido) throw new Error("sin combinaciones");
      const barras = x.q.zapataMuro(muro);
      for (const t of D.tramos) {
        // Con los números de la EN 1992-1-1: HA-25, B 500, 50 mm de recubrimiento o los de la obra
        const T = `T${t.tramo + 1}`;
        const limite = (k: string, i = 0) => [...f.get(`${T}:largo-${k}`)!.limite!.matchAll(/= (\d+(?:,\d+)?)/g)].map((m) => Number(m[1]!.replace(",", ".")))[i]!;
        const B = D.espesor + (z.lindero === "izquierda" ? 0 : (z.vueloIzquierda ?? 0)) + (z.lindero === "derecha" ? 0 : (z.vueloDerecha ?? 0));
        const As = ((Math.PI * z.inferior.longitudinal.diametro ** 2) / 4 / z.inferior.longitudinal.separacion) * 1000 * B;
        expect(limite("inferior")).toBeCloseTo((As * (500 / 1.15)) / 1000, -0.5);
        const [Mcr, TRdc] = [limite("superior"), limite("cortante", 1)];
        let [ms, mi, tv] = [0, 0, 0];
        for (const b of barras.filter((y) => y.tramo === t.tramo))
          for (const e of b.extremos)
            for (const c of lista.valor) {
              const s = (i: number) => c.factores.reduce((a, g, k) => a + g * e[6 * k + i]!, 0);
              ms = Math.max(ms, -s(4));
              mi = Math.max(mi, s(4));
              tv = Math.max(tv, Math.abs(s(3)));
            }
        expect(f.get(`${T}:largo-superior`)!.aprovechamiento!).toBeCloseTo(ms / Mcr, 2);
        // El cortante y la torsión juntos no bajan de la torsión sola, ni la de abajo de su flexión sola
        expect(f.get(`${T}:largo-cortante`)!.aprovechamiento!).toBeGreaterThan(tv / TRdc - 1e-3);
        expect(f.get(`${T}:largo-inferior`)!.aprovechamiento!).toBeGreaterThan(mi / (0.9 * z.h * limite("inferior")) - 1e-3);
      }
    }
  });

  it("bajo un pilar, la zapata tracciona por abajo", () => {
    const x = caso("pilar-en-muro");
    const My = x.q.zapataMuro("M").flatMap((b) => b.extremos.map((e) => e[4]!));
    expect(Math.max(...My)).toBeGreaterThan(5 * -Math.min(...My));
    const P = x.q.fisico.pilares![0]!;
    const s = demandas(x, "M").enCalculo!.largo.reduce((m, y) => (y.partes()[0]!.estatica[2]! > m.partes()[0]!.estatica[2]! ? y : m)).s;
    const [A] = x.q.fisico.muros![0]!.puntos;
    expect(Math.abs(s - Math.hypot(P.x - A![0], P.y - A![1]))).toBeLessThan(0.5);
  });

  it("bajo una puerta, el terreno carga la zapata entre las jambas además de lo que le da el muro", () => {
    const con = (huecos: NonNullable<ModeloFisico["muros"]>[number]["huecos"]) => {
      const { modelo, armado } = MODELOS_ZT2["pilar-en-muro"]!();
      return calcularZT2({ modelo: { ...modelo, muros: modelo.muros!.map((w) => ({ ...w, huecos })) }, armado });
    };
    const x = con([{ desde: 1, hasta: 2.2, z0: 0, z1: 2.1 }]);
    const D = demandas(x, "M");
    expect(D.tramos[0]!.huecos).toHaveLength(1);
    const enPuerta = D.enCalculo!.largo.filter((y) => y.hueco);
    expect(enPuerta.length).toBeGreaterThan(0);
    for (const y of enPuerta) expect(y.hueco![1] - y.hueco![0]).toBeCloseTo(1.2, 6);
    const z = corrida(x, "M");
    // Sin las filas de antes (la viga suelta entre las jambas)
    expect(z.filas!.some((f) => f.id.includes(":hueco-"))).toBe(false);
    // Entre las jambas, empotrada en ellas, con el mayor axil por metro del tramo: q·L²/24 arriba y q·L²/12 abajo
    const q = Math.max(...D.tramos[0]!.ventanas.flatMap((v) => D.cargas(v.porCaso, 0.5, D.elu).map((c) => c.N)));
    const [arriba, abajo] = [-1, 1].map((sg) => Math.max(...D.enCalculo!.largo.flatMap((y) => y.partes().map((c) => sg * c.estatica[2]! + (y.hueco ? (q * 1.2 ** 2) / (sg < 0 ? 24 : 12) : 0)))));
    const valor = (k: string) => Number(largo(z).get(`T1:largo-${k}`)!.valor!.match(/= (-?\d+,\d)/)![1]!.replace(",", "."));
    expect(valor("superior")).toBeCloseTo(arriba!, 0);
    expect(largo(z).get("T1:largo-inferior")!.aprovechamiento!).toBeGreaterThan(0);
    expect(abajo!).toBeGreaterThan(q * 0.12);
  });

  it("con la base articulada no hay barra: sólo el tirante", () => {
    const f = largo(corrida(caso("medianera-articulada"), "M"));
    expect([...f.keys()]).toEqual(["T1:largo-inferior"]);
    expect(f.get("T1:largo-inferior")!.descripcion).toContain("articulada");
  });

  it("sin la cimentación en el cálculo no hay filas a lo largo", () => {
    const x = calcularZT2(MODELOS_ZT2.te!(), null);
    for (const z of x.comprobacion.corridas!) expect(largo(z).size).toBe(0);
  });
});

describe("ZT3: la armadura de arriba", () => {
  const te = () => MODELOS_ZT2.te!().armado;
  const conSuperior = (superior: { diametro: number; separacion: number }) => {
    const a = te();
    return comprobar(caso("te"), { ...a, zapatasCorridas: { ...a.zapatasCorridas, MT: { ...a.zapatasCorridas!.MT!, superior } } }).find((z) => z.muro === "MT")!;
  };

  it("el muro que llega a una medianera hace de centradora: en masa no basta y con barras arriba, sí", () => {
    const sin = corrida(caso("te"), "MT");
    expect(sin.cumple).toBe(false);
    expect(largo(sin).get("T1:largo-superior")!.estado).toBe("fail");
    const con = conSuperior({ diametro: 16, separacion: 200 });
    expect(con.cumple).toBe(true);
    expect(largo(con).get("T1:largo-superior")!.descripcion).toContain("armadura longitudinal superior");
    // Poca: ni la mínima
    expect(conSuperior({ diametro: 8, separacion: 300 }).filas!.find((f) => f.id === "cuantia-min-superior")!.estado).toBe("fail");
  });

  it("armar y recalcular acaba en una zapata estable que cumple, con barras arriba sólo donde hacen falta", () => {
    // Los esfuerzos dependen de la rigidez de la zapata: lo propuesto se vuelve a calcular
    for (const [id, vueltas] of [["te", 6], ["pilar-en-muro", 4]] as const) {
      const { modelo, armado } = MODELOS_ZT2[id]!();
      let [a, estable] = [armado, false];
      let x = caso(id);
      for (let i = 0; i < vueltas && !estable; i++) {
        const p = comprobar(x, a, { proponer: true });
        expect(p.every((z) => z.cumple)).toBe(true);
        const corridas = Object.fromEntries(p.map((z) => [z.muro, z.zapata!]));
        estable = JSON.stringify(corridas) === JSON.stringify(a.zapatasCorridas);
        a = { ...a, zapatasCorridas: corridas };
        x = calcularZT2({ modelo, armado: a });
      }
      expect(estable, id).toBe(true);
      for (const z of x.comprobacion.corridas!) expect(z.cumple, z.muro).toBe(true);
      expect(!!a.zapatasCorridas!.MT?.superior).toBe(id === "te");
      expect(a.zapatasCorridas!.M!.superior).toBeUndefined();
    }
  });

  it("el dato: se admite en cualquier corrida, y se lee", () => {
    const z = te().zapatasCorridas!.MT!;
    expect(erroresZapataCorrida({ ...z, superior: { diametro: 16, separacion: 200 } })).toEqual([]);
    expect(erroresZapataCorrida({ ...z, superior: { diametro: 13, separacion: 200 } })).toHaveLength(1);
    expect(textoZapataCorrida({ ...z, superior: { diametro: 16, separacion: 200 } })).toContain("sup. long. Ø16/200");
  });
});
