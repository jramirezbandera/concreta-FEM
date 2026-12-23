/**
 * Fase IN2 (`docs/fem3d/incendio.md` §8): el hormigón en incendio.
 *
 *  - las tablas C.2 a C.5 del DB SI, copiadas aquí aparte del texto de la norma: en el mínimo justo cumple y
 *    con 0,1 mm menos no;
 *  - las reglas del texto, con sus cuentas a mano: la media de las barras (C.1), las esquinas de una viga
 *    estrecha, el μfi, el mortero de yeso, el casetón, los áridos y los negativos desde R 90;
 *  - las piezas de un edificio, con su armado: la distancia al eje y el μfi de una viga biapoyada, a mano.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { consultasDe } from "../../../validacion/ae/congelar.ts";
import { CARGA as G, edificioHormigon as edificio, SOBRECARGA as Q } from "../../../validacion/incendio/modelos.ts";
import { comprobarArmado } from "../../agente/armaduraBase.ts";
import type { Proyecto } from "../../agente/proyecto.ts";
import type { ModeloFisico, Vec2 } from "../../compilador/fisico.ts";
import { aplicar } from "../../editor/operaciones.ts";
import { iniciarNucleo } from "../../nucleo/index.ts";
import type { ArmadoVanoViga } from "../armado.ts";
import { comprobarLosas } from "../losas.ts";
import { comprobarMuros } from "../muros.ts";
import { comprobarPilares, type ArmadoPilares } from "../pilares.ts";
import { comprobarVigas, type ArmadoVigas } from "../vigas.ts";
import type { ContextoIncendio, Exigencia } from "./exigencia.ts";
import { exigenciaDe } from "./exigencia.ts";
import { clasesHormigon, distanciaEje, incendioHormigon, type SeccionFuego } from "./hormigon.ts";
import type { Resistencia } from "./datos.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

const R = [30, 60, 90, 120, 180, 240] as const;
const cumple = (s: SeccionFuego, r: number, mortero = 0) => clasesHormigon(s, mortero).find((x) => x.clase === r)!.cumple;
const con = (tipo: SeccionFuego["tipo"], b: number, eje: number, mas: Partial<SeccionFuego> = {}): SeccionFuego => ({ tipo, b, h: 2000, barras: [{ As: 1, eje }], ...mas });
const pide = (resistencia: Resistencia): Exigencia => ({ resistencia, origen: "obra" });

describe("las tablas del anejo C, releídas de la norma", () => {
  // b / am, por clase (R 30 a R 240)
  const TABLAS: [string, SeccionFuego["tipo"], ([number, number] | null)[][]][] = [
    ["C.2, soportes", "soporte", [[[150, 15]], [[200, 20]], [[250, 30]], [[250, 40]], [[350, 45]], [[400, 50]]]],
    ["C.2, muro por una cara", "muroUnaCara", [[[100, 15]], [[120, 15]], [[140, 20]], [[160, 25]], [[200, 40]], [[250, 50]]]],
    ["C.2, muro por las dos", "muroDosCaras", [[[120, 15]], [[140, 15]], [[160, 25]], [[180, 35]], [[250, 45]], [[300, 50]]]],
    ["C.3, vigas", "vigaTresCaras", [[[80, 20], [120, 15], [200, 10]], [[100, 30], [150, 25], [200, 20]], [[150, 40], [200, 35], [250, 30], [400, 25]], [[200, 50], [250, 45], [300, 40], [500, 35]], [[300, 75], [350, 65], [400, 60], [600, 50]], [[400, 75], [500, 70], [700, 60]]]],
    ["C.5, bidireccionales", "forjadoBidireccional", [[[80, 20], [120, 15], [200, 10]], [[100, 30], [150, 25], [200, 20]], [[120, 40], [200, 30], [250, 25]], [[160, 50], [250, 40], [300, 35]], [[200, 70], [300, 60], [400, 55]], [[250, 90], [350, 75], [500, 70]]]],
  ];
  for (const [nombre, tipo, filas] of TABLAS)
    it(nombre, () => {
      filas.forEach((opciones, i) => {
        for (const o of opciones) {
          const [b, a] = o!;
          expect(cumple(con(tipo, b, a), R[i]!), `${R[i]}: ${b}/${a}`).toBe(true);
          expect(cumple(con(tipo, b, a - 0.1), R[i]!), `${R[i]}: ${b}/${a} − 0,1 al eje`).toBe(false);
          // Con menos ancho hace falta la opción anterior, que pide más distancia
          expect(cumple(con(tipo, b - 0.1, a), R[i]!), `${R[i]}: ${b} − 0,1/${a}`).toBe(false);
        }
      });
    });

  it("C.4, losas: en una dirección y en dos, según la relación de luces", () => {
    const una = [10, 20, 25, 35, 50, 60];
    const hasta15 = [10, 10, 15, 20, 30, 50];
    const hasta2 = [10, 20, 25, 30, 40, 50];
    R.forEach((r, i) => {
      for (const [a, s] of [[una[i]!, {}], [hasta15[i]!, { relacionLuces: 1.4 }], [hasta2[i]!, { relacionLuces: 1.9 }]] as const) {
        const tipo = "relacionLuces" in s ? "losaDosDirecciones" : "losaUnaDireccion";
        expect(cumple(con(tipo, 200, a, s), r), `${r}: ${a}`).toBe(true);
        expect(cumple(con(tipo, 200, a - 0.1, s), r), `${r}: ${a} − 0,1`).toBe(false);
      }
    });
  });

  it("con todas las caras al fuego, el área no baja de 2·bmín² (C.2.3.2)", () => {
    // R 90 con 150/40: 2·150² = 45 000 mm² → 150 × 300
    expect(cumple(con("vigaTodasCaras", 150, 40, { h: 300 }), 90)).toBe(true);
    expect(cumple(con("vigaTodasCaras", 150, 40, { h: 299 }), 90)).toBe(false);
  });
});

describe("las reglas del texto, a mano", () => {
  it("la distancia al eje es la media de las barras pesada con su área (C.1)", () => {
    const s: SeccionFuego = { tipo: "soporte", b: 300, barras: [{ As: 1256.6, eje: 48 }, { As: 452.4, eje: 42 }] };
    expect(distanciaEje(s, 90)).toBeCloseTo((1256.6 * 48 + 452.4 * 42) / 1709, 9);
  });

  it("las dos barras de esquina de una viga estrecha pierden 10 mm: 3 barras iguales, 20/3 de media", () => {
    const s: SeccionFuego = { tipo: "vigaTresCaras", b: 199, h: 500, barras: [{ As: 603, eje: 44, esquina: 2 / 3 }] };
    // Columna 3 de la tabla C.3: 200 mm para R 90 y 150 para R 60
    expect(distanciaEje(s, 90)).toBeCloseTo(44 - 20 / 3, 9);
    expect(distanciaEje(s, 60)).toBe(44);
    expect(distanciaEje({ ...s, b: 200 }, 90)).toBe(44);
    expect(distanciaEje({ ...s, tipo: "losaUnaDireccion" }, 90)).toBe(44);
  });

  it("μfi: nada hasta 0,5; −5 mm por décima, también por encima de 0,6; a los soportes no les afecta", () => {
    const eje = (mufi: number) => clasesHormigon(con("vigaTresCaras", 300, 50, { mufi })).find((x) => x.clase === 90)!.eje;
    expect(eje(0.1)).toBeCloseTo(50, 9);
    expect(eje(0.5)).toBeCloseTo(50, 9);
    expect(eje(0.56)).toBeCloseTo(47, 9);
    expect(eje(0.6)).toBeCloseTo(45, 9);
    expect(eje(0.8)).toBeCloseTo(35, 9);
    expect(clasesHormigon(con("soporte", 300, 50))[0]!.eje).toBe(50);
  });

  it("el mortero de yeso vale 1,8 veces su espesor; en un techo, hasta R 120", () => {
    const s = con("losaUnaDireccion", 250, 25, { techo: true });
    expect(cumple(s, 120)).toBe(false);
    expect(cumple(s, 120, 5.5)).toBe(false); // 34,9
    expect(cumple(s, 120, 5.6)).toBe(true); // 35,08
    expect(cumple(s, 180, 30)).toBe(false);
    expect(cumple({ ...s, techo: false }, 180, 30)).toBe(true);
  });

  it("un reticular con casetón de hormigón y revestimiento va por la tabla C.4 hasta R 120", () => {
    // Nervio de 100: no entra en la C.5 para R 90, revestido o no
    const s = con("forjadoBidireccional", 100, 30, { techo: true });
    expect(cumple(s, 90, 10)).toBe(false);
    expect(cumple({ ...s, casetonResistente: true }, 90, 10)).toBe(true);
    expect(cumple({ ...s, casetonResistente: true }, 90)).toBe(false);
  });

  it("con áridos calizos, un 10 % menos en vigas y losas y nada en soportes (C.2.1(3))", () => {
    expect(cumple(con("losaUnaDireccion", 200, 31.5, { aridoCalizo: true }), 120)).toBe(true);
    expect(cumple(con("losaUnaDireccion", 200, 31.4, { aridoCalizo: true }), 120)).toBe(false);
    expect(cumple(con("soporte", 250, 36, { aridoCalizo: true }), 120)).toBe(false);
  });

  it("sin los negativos corridos no pasa de R 60, y lo dice aparte de lo que falta por la tabla", () => {
    const s = con("vigaTresCaras", 300, 45, { sinNegativos: "es el 10 %" });
    const r = incendioHormigon([s], pide(90), null);
    expect(r).toMatchObject({ estado: "necesita-proteccion", llega: 60 });
    expect(r.texto).toBe("llega a R 60: hace falta más armadura superior corrida: es el 10 %");
    const dos = incendioHormigon([{ ...s, barras: [{ As: 1, eje: 25 }] }], pide(90), null).texto;
    expect(dos).toContain("10 mm de mortero de yeso");
    expect(dos).toContain("además, hace falta más armadura superior corrida");
    expect(incendioHormigon([s], pide(60), null).estado).toBe("cumple");
  });

  it("los estados: sola, protegida, por ensayo; una placa de yeso no cuenta sin ensayo", () => {
    const s = [con("soporte", 300, 30)];
    expect(incendioHormigon(s, pide(90), null)).toMatchObject({ estado: "cumple", llega: 90 });
    expect(incendioHormigon(s, pide(120), null)).toMatchObject({ estado: "necesita-proteccion", llega: 90 });
    // 30 + 1,8·10 = 48 ≥ 40; R 180 pide 350 mm
    expect(incendioHormigon(s, pide(120), { tipo: "guarnecido", espesor: 10 })).toMatchObject({ estado: "protegida", llega: 120 });
    expect(incendioHormigon(s, pide(180), null).texto).toContain("más sección o recubrimiento");
    expect(incendioHormigon(s, pide(240), { tipo: "ensayo", resistencia: 240 }).estado).toBe("protegida");
    const placa = incendioHormigon(s, pide(120), { tipo: "yeso", espesor: 30 });
    expect(placa.estado).toBe("necesita-proteccion");
    expect(placa.avisos!.join()).toContain("sólo cuenta con su ensayo");
  });
});

// ─── Un edificio ────────────────────────────────────────────────────────────────────────────────

const VANO: ArmadoVanoViga = { inferior: { n: 3, diametro: 16 }, superior: { n: 2, diametro: 12 }, cercos: { diametro: 8, separacion: 200 } };
const VIGA: ArmadoVigas = { V1: [VANO] };
const PILAR = (n = 1): ArmadoPilares => Object.fromEntries(["P1", "P2"].map((id) => [id, { N1: { esquinas: 16, caraH: { n, diametro: 12 }, cercos: { diametro: 6, separacion: 150 } } }]));
const de = (o: ContextoIncendio["obra"], piezas?: ContextoIncendio["piezas"]): ContextoIncendio => ({ obra: o, ...(piezas ? { piezas } : {}) });
const val = <T,>(r: { valido: true; valor: T } | { valido: false; diagnosticos: unknown }): T => {
  if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos));
  return r.valor;
};

describe("las piezas de un edificio", () => {
  it("la viga biapoyada: las dos esquinas, el μfi y las cuatro caras, a mano", () => {
    const q = consultasDe(edificio());
    const v = val(comprobarVigas(q, VIGA, undefined, { filas: true, incendio: de({ resistencia: 90 }) })).vigas[0]!.vanos[0]!;
    const i = v.incendio!;
    // Sin forjado encima, las cuatro caras; 25 cm: opción 3 de R 90 (250/30). Eje: 30 + 8 + 8 = 46
    expect(i).toMatchObject({ estado: "cumple", exigida: 90 });
    expect(i.tabla!.b).toBe(250);
    // μfi: M = (g + 0,5·q)·l²/8 frente a 1,15·MRd, con la luz entre los nudos (la articulación está en la cara)
    const f = v.filas!.find((x) => /^centro\/inf-bending$/.test(x.id))!;
    const g = 25 * 0.25 * 0.5 + G;
    const razon = (g + 0.5 * Q) / (1.35 * g + 1.5 * Q);
    expect(i.tabla!.mufi!).toBeCloseTo((razon * f.aprovechamiento!) / 1.15, 2);
    expect(Math.abs(i.tabla!.eje - (46 - 50 * Math.max(0, i.tabla!.mufi! - 0.5)))).toBeLessThan(0.08); // redondeados a 0,1 y a 0,001
    expect(i.llega).toBe(i.tabla!.eje >= 45 ? 120 : 90);
  });

  it("la viga con el aprovechamiento agotado pierde distancia: μfi por encima de 0,5", () => {
    const q = consultasDe(edificio());
    const pobre: ArmadoVigas = { V1: [{ ...VANO, inferior: { n: 3, diametro: 12 } }] };
    const v = val(comprobarVigas(q, pobre, undefined, { filas: true, incendio: de({ resistencia: 60 }) })).vigas[0]!.vanos[0]!;
    const t = v.incendio!.tabla!;
    expect(t.mufi!).toBeGreaterThan(0.6);
    expect(Math.abs(t.eje - (30 + 8 + 6 - 50 * (t.mufi! - 0.5)))).toBeLessThan(0.08);
  });

  it("una carga concentrada no deja bajar el μfi de 0,6 (C.2.1(2))", () => {
    const m = edificio();
    m.cargas = [...m.cargas!, { tipo: "puntual", id: "f", caso: "Q", planta: "N1", x: 3, y: 0, F: [0, 0, -1] }];
    const v = val(comprobarVigas(consultasDe(m), { V1: [{ ...VANO, inferior: { n: 5, diametro: 20 } }] }, undefined, { incendio: de({ resistencia: 60 }) })).vigas[0]!.vanos[0]!;
    expect(v.incendio!.tabla!.mufi).toBe(0.6);
  });

  it("el pilar: la media de esquinas e intermedias; la R de su planta; lo que se ensaya manda", () => {
    const q = consultasDe(edificio());
    const uno = (inc: ContextoIncendio) => val(comprobarPilares(q, PILAR(), undefined, { incendio: inc })).pilares[0]!.tramos[0]!.incendio;
    const i = uno(de({ resistencia: 90 }))!;
    const [e, c] = [4 * 201.06, 2 * 113.1];
    // Recubrimiento 30 + cerco 6 + radio
    expect(i.tabla).toEqual({ b: 300, eje: Math.round((10 * (e * 44 + c * 42)) / (e + c)) / 10 });
    expect(i).toMatchObject({ estado: "cumple", llega: 120 });
    expect(uno(de({ resistencia: 60, plantas: { N1: 180 } }))).toMatchObject({ exigida: 180, origen: "planta", estado: "necesita-proteccion", llega: 120 });
    expect(uno(de({ resistencia: 180 }, { P1: { proteccion: { tipo: "ensayo", resistencia: 180 } } }))!.estado).toBe("protegida");
    expect(uno({})).toBeUndefined();
  });

  it("sin armado, sin comprobar; y el «cumple» y las filas no cambian por pedir una R", () => {
    const q = consultasDe(edificio());
    expect(val(comprobarPilares(q, undefined, undefined, { incendio: de({ resistencia: 30 }) })).pilares[0]!.tramos[0]!.incendio!.estado).toBe("sin-comprobar");
    const sin = val(comprobarPilares(q, PILAR(), undefined, { filas: true })).pilares;
    const con_ = val(comprobarPilares(q, PILAR(), undefined, { filas: true, incendio: de({ resistencia: 240 }) })).pilares;
    expect(con_.map((p) => ({ ...p, tramos: p.tramos.map(({ incendio: _, ...t }) => t) }))).toEqual(sin);
  });

  it("la losa: la barra de fuera, los negativos y su relación de luces", () => {
    const q = consultasDe(edificio());
    const losa = (sup: number, inc: ContextoIncendio) => {
      const b = { diametro: 12, separacion: 150 };
      const s = { diametro: 12, separacion: sup };
      return val(comprobarLosas(q, { L1: { base: { "x-inf": b, "y-inf": b, "x-sup": s, "y-sup": s } } }, undefined, { incendio: inc })).losas[0]!.incendio!;
    };
    const i = losa(200, de({ resistencia: 120 }));
    expect(i.tabla).toMatchObject({ b: 200, eje: 36 });
    expect(i).toMatchObject({ estado: "cumple", llega: 120 });
    // En dos direcciones, R 120 pide 20 mm y R 180, 30
    expect(losa(200, de({ resistencia: 120 }, { L1: { relacionLuces: 1.2 } })).llega).toBe(180);
  });

  it("el muro: las verticales por dentro de las horizontales; una cara si la otra da al terreno", () => {
    const m = edificio();
    const cara = (d: number, s: number) => ({ izquierda: { diametro: d, separacion: s }, derecha: { diametro: d, separacion: s } });
    const armado = { M1: { vertical: cara(12, 200), horizontal: cara(10, 200) } };
    const muro = (f: ModeloFisico, inc: ContextoIncendio) => val(comprobarMuros(consultasDe(f), armado, undefined, { ids: ["M1"], incendio: inc })).muros[0]!.incendio!;
    const dos = muro(m, de({ resistencia: 180 }));
    // 30 + 10 + 6 = 46: las dos caras, R 180 pide 250/45
    expect(dos).toMatchObject({ estado: "cumple", llega: 180, tabla: { b: 250, eje: 46 } });
    // Una cara: R 240 pide 250/50
    expect(muro(m, de({ resistencia: 240 }, { M1: { caras: ["derecha"], proteccion: { tipo: "guarnecido", espesor: 10 } } }))).toMatchObject({ estado: "protegida", llega: 240 });
  });

  it("no depende del giro", () => {
    const todo = (giro: boolean) => {
      const q = consultasDe(edificio(giro));
      const inc = de({ resistencia: 90 });
      return [val(comprobarVigas(q, VIGA, undefined, { incendio: inc })).vigas[0]!.vanos[0]!.incendio, val(comprobarPilares(q, PILAR(), undefined, { incendio: inc })).pilares.map((p) => p.tramos[0]!.incendio)];
    };
    expect(todo(true)).toEqual(todo(false));
  });

  it("una zona pequeña dentro de una losa le da su R, y la de un muro es la de la planta a la que llega", () => {
    const m = edificio();
    const zona = { id: "Garaje", planta: "N1", contorno: [[4.05, 13.05], [4.15, 13.05], [4.15, 13.15], [4.05, 13.15]] as Vec2[], resistencia: 120 as const };
    expect(exigenciaDe(m, de({ resistencia: 30, zonas: [zona] }), "L1")).toMatchObject({ resistencia: 120, origen: "zona", nombre: "Garaje" });
    expect(exigenciaDe(m, de({ resistencia: 30, zonas: [{ ...zona, planta: "N0" }] }), "L1")!.resistencia).toBe(30);
  });

  it("los datos de una losa y de un muro se admiten, siguen a su pieza y se comprueban", () => {
    const m = edificio();
    const errores = (incendio: object) => comprobarArmado({ incendio } as never, m).filter((d) => d.codigo === "armado/incendio").map((d) => d.mensaje);
    expect(errores({ L1: { resistencia: 60, relacionLuces: 1.3 }, M1: { caras: ["izquierda"] }, P1: { proteccion: { tipo: "guarnecido", espesor: 15 } } })).toEqual([]);
    expect(errores({ P1: { relacionLuces: 1.3 } }).join()).toContain("es de una losa");
    expect(errores({ L1: { relacionLuces: 3 } }).join()).toContain("entre 1 y 2");
    const p = { esquema: "concreta-fem/proyecto@1", nombre: "x", modelo: m, armado: { incendio: { L1: { resistencia: 60 }, M1: { resistencia: 90 } } } } as unknown as Proyecto;
    const r = aplicar(p, { op: "borrar", coleccion: "losas", ids: ["L1"], dependientes: "borrar" } as never);
    if (!r.ok) throw new Error(JSON.stringify(r));
    expect(r.proyecto.armado!.incendio).toEqual({ M1: { resistencia: 90 } });
  });
});
