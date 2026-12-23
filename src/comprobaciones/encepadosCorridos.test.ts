/**
 * Fase EP4 (`docs/fem3d/encepados.md` §9): los encepados corridos de los muros.
 *
 *  - frente a un oráculo aparte (`validacion/ep/oraculo_corrido.py`): las reacciones de cada micropilote, el
 *    encepado como viga, el tirante transversal, la biela, la torsión y el par de una fila;
 *  - la colocación: en las esquinas, los encuentros, los extremos, las jambas y los pilares, sin juntarse más
 *    de lo debido; la suma de los micropilotes es la carga del muro; girar el edificio no cambia nada;
 *  - lo propuesto cumple y un puesto menos no; lo del usuario se conserva; el proyecto: validar, renombrar,
 *    borrar y no llevar también zapata corrida.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { comprobarArmado, seguirMuros, seguirZapatas, type ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ObraProyecto } from "../agente/obra.ts";
import type { ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { consultasCorrida, medianera, medianeraDosMuros, medianeraEnT, medianeraL, muroConPilar, muroSuelto, nucleoU } from "../../validacion/mu/modelosCorrida.ts";
import { CORRIDOS, DATOS, PERFORACION, PLACA, articulados } from "../../validacion/ep/modelosCorridos.ts";
import { colocarMicropilotes, contornosEncepados, encepadoCorridoCompleto, erroresEncepadoCorrido, idsEnEncepado, juntasEncepados, masProximos, type DisposicionCorrido, type EncepadoCorrido, type EncepadoCorridoCompleto } from "./armadoEncepadoCorrido.ts";
import { separacionMinima } from "./armar/encepados.ts";
import { comprobarCorrido } from "./comprobar/encepadoCorrido.ts";
import { demandasCorrida, type DemandasCorrida } from "./corridas.ts";
import { armadoPropuestoEncepados, comprobarEncepados } from "./encepados.ts";
import { obraMicropilotes } from "./micropilotes.ts";
import { armadoPropuestoMuros, comprobarMuros } from "./muros.ts";
import { comprobarZapatas } from "./zapatas.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const cerca = (a: number, b: number, tol: number, que: string) => expect(Math.abs(a - b), `${que}: ${a} frente a ${b}`).toBeLessThanOrEqual(tol * Math.max(1, Math.abs(b)));
const OBRA: ObraProyecto = { terreno: { tierras: 0.5, pesoEspecifico: 18, capas: [{ espesor: 2, tipo: "granular", rflim: 0, nspt: 12, E: 10000 }, { espesor: 20, tipo: "cohesivo", rflim: 0.12, nspt: 20, su: 120, E: 25000 }] } };
const valor = <T>(r: { valido: true; valor: T } | { valido: false; diagnosticos: { mensaje: string }[] }): T => {
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return r.valor;
};
const demandas = (f: ModeloFisico, muro: string): DemandasCorrida => valor(demandasCorrida(consultasCorrida(f), muro));

interface Resultado {
  b: number;
  maximas: number[];
  minimas: number[];
  maxima_: number;
  [k: string]: number | number[];
}
const O = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "validacion", "ep", "oraculo-corrido.json"), "utf8")) as { nombre: string; resultado: Resultado }[];

describe("EP4: frente al oráculo", () => {
  for (const [i, k] of CORRIDOS.entries())
    it(k.nombre, () => {
      const f = k.modelo();
      const D = demandas(f, k.muro);
      const w = f.muros!.find((x) => x.id === k.muro)!;
      const p = colocarMicropilotes({ id: k.muro, puntos: w.puntos, espesor: w.espesor, puertas: [], pilares: [] }, k.e, PERFORACION, PLACA)!;
      // El arranque del muro: la capacidad no se mira aquí, el momento sí
      const c = comprobarCorrido(D, k.e, p, { O: obraMicropilotes({ micropilotes: { tope: { compresion: 800, traccion: 300, horizontal: 60 } } }), micropilote: { placa: PLACA } }, DATOS, { articulado: k.e.filas === 1, arranque: () => ({ fck: 25, fyk: 500, izquierda: { As: 1000, c: 50 }, derecha: { As: 1000, c: 50 } }) });
      const r = O[i]!.resultado as unknown as Record<string, number>;
      const [maximas, minimas] = [O[i]!.resultado["maximas"], O[i]!.resultado["minimas"]] as unknown as [number[], number[]];
      const fila = (id: string) => c.filas.find((x) => x.id === id)?.aprovechamiento ?? 0;
      expect(c.pendientes).toEqual([]);
      cerca(p.b, r["b"]!, 1e-9, "ancho");
      c.micropilotes.forEach((m, j) => {
        cerca(m.max, maximas[j]!, 3e-3, `la mayor de ${j}`);
        cerca(m.min, minimas[j]!, 3e-3, `la menor de ${j}`);
      });
      cerca(60 * fila("horizontal"), r["horizontal"]!, 3e-3, "horizontal");
      cerca(c.tirante?.valor ?? 0, r["tirante"]!, 3e-3, "tirante del forjado");
      for (const [id, clave] of [["largo-inferior", "inferior"], ["largo-superior", "superior"], ["largo-cercos", "cercos"], ["largo-biela", "biela"], ["tie-steel", "tirante_abajo"], ["traccion-superior", "tirante_arriba"], ["strut-capacity", "nudo"]] as const) cerca(fila(id), r[clave]!, 1e-2, id);
      if (k.e.filas === 1) {
        const [momento] = c.filas.find((x) => x.id === "arranque-muro")!.valor!.replace(",", ".").split(" ");
        expect(Math.abs(Number(momento) - r["arranque"]!)).toBeLessThan(0.1);
      }
    });
});

describe("EP4: dónde van los micropilotes", () => {
  const recto = { id: "M", puntos: [[0, 0], [10, 0]] as Vec2[], espesor: 0.3, puertas: [] as [number, number][], pilares: [] as number[] };
  const tres = (e: Partial<EncepadoCorrido>): DisposicionCorrido => ({ filas: "tresbolillo", separacion: 2.5, entreFilas: 0.6, ...e }) as DisposicionCorrido;
  const cubre = (p: NonNullable<ReturnType<typeof colocarMicropilotes>>, L: number) => {
    // Los trozos cubren el muro entero, sin huecos ni solapes
    const l = p.modulos.flatMap((m) => m.trozos).sort((a, b) => a[0] - b[0]);
    expect(l[0]![0]).toBeCloseTo(0, 9);
    l.forEach((x, i) => expect(x[1]).toBeCloseTo(l[i + 1]?.[0] ?? L, 9));
  };

  it("en un muro recto: en los extremos, y entre ellos a no más de la separación", () => {
    const p = colocarMicropilotes(recto, { filas: 1, separacion: 2.5 }, 180)!;
    expect(p.micropilotes.map((m) => m.s)).toEqual([0.15, 2.575, 5, 7.425, 9.85].map((x) => expect.closeTo(x, 9)));
    expect(p.sale[0]).toBeCloseTo(0.34 - 0.15, 9);
    cubre(p, 10);
    const q = colocarMicropilotes(recto, tres({}), 180)!;
    expect(q.micropilotes.length % 2).toBe(0);
    q.micropilotes.forEach((m, i) => expect(Math.sign(m.y)).toBe(i % 2 ? 1 : -1));
    cubre(q, 10);
  });

  it("junto a las jambas y bajo los pilares; en un machón corto, uno en medio", () => {
    const p = colocarMicropilotes({ ...recto, puertas: [[4, 5]], pilares: [8] }, { filas: 1, separacion: 2.5 }, 180)!;
    const s = p.micropilotes.map((m) => m.s);
    for (const x of [3.85, 5.15, 8]) expect(s).toContainEqual(expect.closeTo(x, 9));
    expect(s.some((x) => x > 4 && x < 5)).toBe(false);
    const corto = colocarMicropilotes({ ...recto, puertas: [[3, 4], [4.8, 6]] }, { filas: 1, separacion: 2.5 }, 180)!;
    expect(corto.micropilotes.map((m) => m.s)).toContainEqual(expect.closeTo(4.4, 9));
  });

  it("al tresbolillo no se junta ninguno más de lo debido, desde el doble de la mínima y en cualquier ángulo", () => {
    for (const angulo of [60, 90, 120, 150]) for (const a of [0.4, 0.6, 0.9, 1.2]) for (let sep = 1.5; sep <= 2.5; sep += 0.1) for (const filas of ["tresbolillo", 2] as const) {
      if (filas === 2 && a < 0.75) continue;
      const g = (angulo * Math.PI) / 180;
      const puntos: Vec2[] = [[7, 0], [0, 0], [6 * Math.cos(g), 6 * Math.sin(g)]];
      const p = colocarMicropilotes({ ...recto, puntos }, tres({ filas, separacion: sep, entreFilas: a }), 180)!;
      cubre(p, 13);
      expect(masProximos(p.micropilotes), `${angulo}° ${filas} a ${sep}, filas a ${a}`).toBeGreaterThanOrEqual(separacionMinima(180) - 1e-6);
    }
  });

  it("una esquina de dos muros y un encuentro en T: un micropilote común, del que pasa o del primero", () => {
    const una = { filas: 1 as const, separacion: 2.5 };
    const M = [{ id: "A", puntos: [[0, 5], [0, 0]] as Vec2[], espesor: 0.3 }, { id: "B", puntos: [[0, 0], [6, 0]] as Vec2[], espesor: 0.3 }, { id: "C", puntos: [[3, 4], [3, 0]] as Vec2[], espesor: 0.3 }];
    const { juntas, sueltas } = juntasEncepados(M, { A: una, B: una, C: una }, 180);
    expect(sueltas).toEqual([]);
    const p = M.map((w) => colocarMicropilotes({ ...w, puertas: [], pilares: [], juntas: juntas.get(w.id)! }, una, 180)!);
    const todos = p.flatMap((x) => x.micropilotes);
    expect(masProximos(todos)).toBeGreaterThan(1);
    expect(todos.filter((m) => Math.hypot(m.P[0], m.P[1]) < 1e-9).length).toBe(1);
    expect(todos.filter((m) => Math.hypot(m.P[0] - 3, m.P[1]) < 1e-9).length).toBe(1);
    expect(p[1]!.modulos.filter((m) => m.va).map((m) => m.va)).toEqual([{ muro: "A", s: 5 }]);
    expect(p[2]!.modulos.filter((m) => m.va).map((m) => m.va!.muro)).toEqual(["B"]);
    // El contorno, de una pieza: ninguno se pisa con otro
    const c = contornosEncepados(M.map((w, i) => ({ ...w, planta: p[i]! })));
    expect([...c.values()].every((x) => x.anillos.length > 0)).toBe(true);
    // Con dos filas, retirados: ni en la esquina ni en la T se juntan
    const dos = tres({ filas: 2, entreFilas: 0.8 });
    const j2 = juntasEncepados(M, { A: dos, B: dos, C: dos }, 180).juntas;
    expect(masProximos(M.flatMap((w) => colocarMicropilotes({ ...w, puertas: [], pilares: [], juntas: j2.get(w.id)! }, dos, 180)!.micropilotes))).toBeGreaterThanOrEqual(separacionMinima(180) - 1e-6);
  });

  it("en una medianera no sale de la cara del muro", () => {
    for (const lindero of ["izquierda", "derecha"] as const) for (const filas of [1, "tresbolillo"] as const) {
      const p = colocarMicropilotes(recto, { filas, separacion: 2.5, ...(filas !== 1 ? { entreFilas: 0.6 } : {}), lindero }, 180)!;
      if (lindero === "izquierda") expect(p.y0).toBeCloseTo(-0.15, 9);
      else expect(p.y1).toBeCloseTo(0.15, 9);
      for (const y of p.filas) expect(Math.min(y - p.y0, p.y1 - y)).toBeGreaterThanOrEqual(p.borde - 1e-9);
    }
  });
});

const MODELOS: [string, () => ModeloFisico, EncepadoCorrido][] = [
  ["suelto", muroSuelto, {}],
  ["con un pilar", muroConPilar, {}],
  ["núcleo en U", nucleoU, {}],
  ["medianera", medianera, { lindero: "izquierda" }],
  ["medianera articulada", () => articulados(medianera()), {}],
  ["medianera en L", medianeraL, {}],
  ["dos muros en L, articulados", () => articulados(medianeraDosMuros()), {}],
  ["en T", medianeraEnT, {}],
];

const muros = (f: ModeloFisico) => armadoPropuestoMuros(valor(comprobarMuros(consultasCorrida(f), undefined, undefined, { proponer: true })), undefined);

describe("EP4: proponer", () => {
  for (const [nombre, modelo, e] of MODELOS)
    it(nombre, () => {
      const f = modelo();
      const q = consultasCorrida(f);
      const ids = f.muros!.map((w) => w.id);
      const am = muros(f);
      const escritos = Object.fromEntries(ids.map((id) => [id, e]));
      const r = valor(comprobarEncepados(q, { muros: am, encepadosCorridos: escritos }, OBRA, { proponer: true, filas: true, ids }));
      expect(r.corridos!.map((c) => [c.muro, c.cumple, c.pendientes])).toEqual(ids.map((id) => [id, true, []]));
      // Lo escrito se comprueba igual que se propuso
      const a = { muros: am, ...armadoPropuestoEncepados(r, { encepadosCorridos: escritos }) };
      const otra = valor(comprobarEncepados(q, a, OBRA, { filas: true, ids }));
      expect(otra.corridos!.map((c) => c.filas)).toEqual(r.corridos!.map((c) => c.filas));
      // La suma de los micropilotes es la carga de los muros con su encepado: con el mismo factor en todo, en cada combinación
      const D = ids.map((id) => demandas(f, id));
      const G = D.map((d) => {
        const v = new Float64Array(d.nb);
        for (const t of d.tramos) for (let k = 0; k < d.nb; k++) v[k]! += t.entero[5 * k]!;
        return Math.max(...d.escalar(v, d.elu).flatMap((c) => c.valores));
      });
      const suma = r.corridos!.reduce((s, c) => s + c.micropilotes!.reduce((x, m) => x + m.maxima, 0), 0);
      expect(suma).toBeGreaterThanOrEqual(G.reduce((x, y) => x + y, 0) * 0.999);
      // Un puesto menos en cada armado no cumple (o no pasa de la tabla)
      for (const c of r.corridos!) {
        const x = a.encepadosCorridos![c.muro]! as EncepadoCorridoCompleto;
        const menos: EncepadoCorrido[] = [{ ...x, inferior: { ...x.inferior, n: x.inferior.n - 1 } }, { ...x, superior: { ...x.superior, n: x.superior.n - 1 } }, { ...x, cercos: { ...x.cercos, separacion: x.cercos.separacion + 50 } }];
        for (const y of menos) expect(valor(comprobarEncepados(q, { ...a, encepadosCorridos: { ...a.encepadosCorridos, [c.muro]: y } }, OBRA, { ids: [c.muro] })).corridos![0]!.cumple, `${c.muro}: ${JSON.stringify(y)}`).toBe(false);
      }
    });

  it("con la base articulada va en una fila; empotrada, al tresbolillo; y una fila bajo un muro empotrado no cumple", () => {
    const de = (f: ModeloFisico, e: EncepadoCorrido = {}) => valor(comprobarEncepados(consultasCorrida(f), { muros: muros(f), encepadosCorridos: { M: e } }, OBRA, { proponer: true, filas: true, ids: ["M"] })).corridos![0]!;
    expect(de(articulados(medianera())).encepado!.filas).toBe(1);
    expect(de(medianera()).encepado!.filas).toBe("tresbolillo");
    const c = de(medianera(), { filas: 1, fijas: ["filas"] });
    expect([c.origen, c.cumple]).toEqual(["sin-encepado", false]);
    expect(c.pendientes[0]!.motivo).toContain("empotrado en su base");
    // Sin armado del muro no se sabe si su arranque aguanta el par: va a dos filas, y lo dice
    const sin = valor(comprobarEncepados(consultasCorrida(articulados(medianera())), { encepadosCorridos: { M: {} } }, OBRA, { proponer: true, ids: ["M"] })).corridos![0]!;
    expect([sin.encepado!.filas, sin.cumple]).toEqual(["tresbolillo", true]);
    expect(sin.nota).toContain("no tiene armado");
  });

  it("la solera quita el empuje a los micropilotes; lo fijado se conserva", () => {
    const f = nucleoU();
    const q = consultasCorrida(f);
    const con = (e: EncepadoCorrido) => valor(comprobarEncepados(q, { encepadosCorridos: { U: e } }, OBRA, { proponer: true, filas: true, ids: ["U"] })).corridos![0]!;
    const e: EncepadoCorrido = { filas: 2, separacion: 1.5, entreFilas: 1.05, h: 0.8, fijas: ["filas", "separacion", "entreFilas", "h"] };
    const [a, b] = [con(e), con({ ...e, solera: true })];
    for (const c of [a, b]) expect(c.encepado).toMatchObject({ filas: 2, separacion: 1.5, entreFilas: 1.05, h: 0.8, fijas: e.fijas });
    expect(b.solera!.valor).toBeGreaterThan(0);
    const H = (c: typeof a) => c.filas!.find((x) => x.id === "horizontal")?.aprovechamiento ?? 0;
    expect(H(b)).toBeLessThan(H(a));
  });

  it("girar el edificio 90° no cambia nada", () => {
    const gira = (f: ModeloFisico): ModeloFisico => {
      const p = ([x, y]: Vec2): Vec2 => [0 - y, x];
      return {
        ...f,
        muros: f.muros!.map((w) => ({ ...w, puntos: w.puntos.map(p) })),
        ...(f.pilares ? { pilares: f.pilares.map((c) => ({ ...c, x: 0 - c.y, y: c.x, giro: ((c.giro ?? 0) + 90) % 360 })) } : {}),
        ...(f.losas ? { losas: f.losas.map((l) => ({ ...l, contorno: l.contorno.map(p), eje1: 90 })) } : {}),
        cargas: f.cargas!.map((c) => (c.tipo === "lineal" && Array.isArray(c.q) ? { ...c, puntos: c.puntos.map(p), q: [0 - (c.q as number[])[1]!, (c.q as number[])[0]!, (c.q as number[])[2]!] } : c)) as ModeloFisico["cargas"],
      } as ModeloFisico;
    };
    const de = (f: ModeloFisico, muro: string) => valor(comprobarEncepados(consultasCorrida(f), { encepadosCorridos: { [muro]: {} } }, OBRA, { proponer: true, ids: [muro] }));
    const [a, b] = [de(nucleoU(), "U"), de(gira(nucleoU()), "U")];
    expect(b.corridos![0]!.encepado).toEqual(a.corridos![0]!.encepado);
    expect(b.micropilote!.texto).toBe(a.micropilote!.texto);
    a.corridos![0]!.micropilotes!.forEach((m, i) => {
      const n = b.corridos![0]!.micropilotes![i]!;
      cerca(n.maxima, m.maxima, 1e-3, `micropilote ${i}`);
      cerca(n.punto[0], -m.punto[1], 1e-9, "x");
    });
  });
});

describe("EP4: el proyecto", () => {
  const f = medianera();
  const completo: EncepadoCorrido = { filas: "tresbolillo", separacion: 1.5, entreFilas: 0.6, h: 0.6, inferior: { diametro: 16, n: 6 }, superior: { diametro: 16, n: 6 }, transversal: { diametro: 12, n: 4 }, cercos: { diametro: 10, separacion: 200 }, caras: { diametro: 10, separacion: 150 } };
  const errores = (a: ArmadoProyecto, g = f) => comprobarArmado(a, g).map((d) => d.mensaje).join("\n");

  it("lo que no vale se dice", () => {
    expect(errores({ encepadosCorridos: { M: completo } })).toBe("");
    expect(encepadoCorridoCompleto(completo)).toBe(true);
    expect(erroresEncepadoCorrido({ filas: 3 as never })[0]).toContain("filas");
    expect(errores({ encepadosCorridos: { X: {} } })).toContain("no es un muro");
    expect(errores({ encepadosCorridos: { M: { separacion: 20 } } })).toContain("separación");
    expect(errores({ encepadosCorridos: { M: { material: "madera" } } })).toContain("no es un hormigón");
    expect(errores({ encepadosCorridos: { M: {} }, zapatasCorridas: { M: {} } })).toContain("uno de los dos sobra");
  });

  it("sigue a su muro al renombrarlo y se va con él", () => {
    const g = { ...f, muros: f.muros!.map((w) => ({ ...w, id: "M9" })) };
    expect(seguirMuros({ encepadosCorridos: { M: completo } }, new Map([["M", "M9"]]), f, g)).toEqual({ encepadosCorridos: { M9: completo } });
    expect(seguirMuros({ encepadosCorridos: { M: completo } }, new Map(), f, { ...f, muros: [] })?.encepadosCorridos).toBeUndefined();
    // Tocar los pilares no se lleva los de los muros
    expect(seguirZapatas({ zapatas: { P1: {} }, encepadosCorridos: { M: completo } }, new Map([["P1", "PX"]]), f, { ...f, pilares: f.pilares!.map((p) => (p.id === "P1" ? { ...p, id: "PX" } : p)) })?.encepadosCorridos).toEqual({ M: completo });
  });

  it("un muro con encepado corrido no lleva zapata corrida, y sus pilares van en él", () => {
    const q = consultasCorrida(muroConPilar());
    const a = { encepadosCorridos: { M: {} } };
    const z = valor(comprobarZapatas(q, undefined, OBRA, { enEncepado: idsEnEncepado(a), proponer: true }));
    expect([z.corridas ?? [], z.zapatas]).toEqual([[], []]);
    const r = valor(comprobarEncepados(q, undefined, OBRA, { proponer: true, todos: true }));
    expect([r.corridos!.map((c) => c.pilares), r.encepados]).toEqual([[["PM"]], []]);
  });
});
