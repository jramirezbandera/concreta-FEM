/**
 * D1 a D5 (`docs/fem3d/decisiones-por-confirmar.md`):
 *
 * - D1: las reglas de armado de la NCSE-02 (art. 4.5) con los números del BOE escritos a mano, en sus
 *   dos umbrales; que entran sólo con el sismo del programa y desde su ac (por debajo, la comprobación
 *   de siempre); que lo propuesto las cumple y que el cortante de los pilares va por 1,25.
 * - D2: el cortante con cercos de una losa con tracción de membrana, con cot θ = 1.
 * - D3: el recubrimiento de la cara de un muro contra el terreno.
 * - D4: ningún cerco del centro de menos acero cumple.
 * - D5: el aviso de Mediona.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { porticoVigas } from "../../validacion/co/modelosVigas.ts";
import { consultas as consultasLI, cubiertaCargada } from "../../validacion/li/comprobacion.ts";
import { muroSuelto } from "../../validacion/mu/modelosCorrida.ts";
import { edificioSO } from "../../validacion/so/modelos.ts";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { calcularSismo } from "../compilador/sismo.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { cubierta } from "../pruebas/cubiertas.ts";
import type { ArmadoTramoPilar, BarrasForjado } from "./armado.ts";
import { armadoPilar, armadoViga } from "./armado.ts";
import type { ArmadoMuro } from "./armadoMuros.ts";
import { proponerMuro } from "./armar/muros.ts";
import { proponerVano, tablaCercos } from "./armar/vigas.ts";
import { armadoLosa, comprobarLosa, entradasLosa, resistenteCercos } from "./comprobar/losas.ts";
import { armadoMuroObra, comprobarMuro } from "./comprobar/muros.ts";
import { comprobarTramo } from "./comprobar/pilares.ts";
import { comprobarVano } from "./comprobar/vigas.ts";
import { calcForjados } from "./concreta/lib/calculations/rcSlabs.ts";
import { demandasLosa } from "./demandas/losas.ts";
import { demandasMuro, type DemandasMuro } from "./demandas/muros.ts";
import { demandasPilar } from "./demandas/pilares.ts";
import { demandasViga } from "./demandas/vigas.ts";
import { comprobarMuros } from "./muros.ts";
import { comprobarPilares } from "./pilares.ts";
import { avisosSismo, exigenciasPilar, filasSismoCercosPilar, filasSismoMuro, filasSismoPilar, filasSismoViga, reglasSismo, zonaSismoPilar } from "./sismoArmado.ts";
import { comprobarVigas } from "./vigas.ts";

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "nucleo", "pkg", "nucleo_bg.wasm")));
});

function consultas(f: ModeloFisico): Consultas {
  const c = compilar(f);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return new Consultas(f, c, r.casos, {}, r.modal);
}
const dado = <T>(r: { valido: true; valor: T } | { valido: false; diagnosticos: { mensaje: string }[] }): T => {
  if (!r.valido) throw new Error(r.diagnosticos.map((x) => x.mensaje).join("\n"));
  return r.valor;
};
/** Con otra aceleración básica y otra ductilidad (terreno II, C = 1,3). */
const conSismo = (f: ModeloFisico, ab: number, mu = 2): ModeloFisico => ({ ...f, acciones: { ...f.acciones, sismo: { ab, K: 1, terreno: "II", mu } } });
const estados = (filas: { id: string; status: string }[]) => Object.fromEntries(filas.map((f) => [f.id, f.status]));

describe("D1: las reglas, con los números del BOE", () => {
  const [baja, alta] = [{ ac: 0.12, mu: 2 }, { ac: 0.16, mu: 2 }];
  const cerco = { diametro: 6, separacion: 100 };

  it("un pilar: lados, barras por cara, intervalos y cuantía en cada umbral", () => {
    const a: ArmadoTramoPilar = { esquinas: 16, caraB: { n: 1, diametro: 16 }, caraH: { n: 1, diametro: 16 }, cercos: cerco };
    // 300 × 300: intervalo (300 − 2·36 − 16)/2 = 106 mm; As = 8·201 = 1 608 mm² (1,79 %)
    expect(estados(filasSismoPilar(alta, { b: 300, h: 300 }, a, 30))).toEqual({ "sismo-lado": "ok", "sismo-barras": "ok", "sismo-intervalo": "ok", "sismo-cuantia-min": "ok", "sismo-cuantia-max": "ok" });
    // 250: vale a 0,12 g y no a 0,16
    expect(estados(filasSismoPilar(baja, { b: 250, h: 250 }, a, 30))).toEqual({ "sismo-lado": "ok", "sismo-barras": "ok", "sismo-intervalo": "ok" });
    expect(estados(filasSismoPilar(alta, { b: 250, h: 300 }, a, 30))["sismo-lado"]).toBe("fail");
    expect(estados(filasSismoPilar(baja, { b: 240, h: 300 }, a, 30))["sismo-lado"]).toBe("fail");
    // 450 × 450: (450 − 88)/2 = 181 mm: ≤ 200 y > 150; y 0,79 %
    const g = filasSismoPilar(alta, { b: 450, h: 450 }, a, 30);
    expect(estados(g)["sismo-intervalo"]).toBe("fail");
    expect(g.find((f) => f.id === "sismo-intervalo")!.utilization).toBeCloseTo(181 / 150, 12);
    expect(estados(g)["sismo-cuantia-min"]).toBe("fail");
    expect(estados(filasSismoPilar(baja, { b: 450, h: 450 }, a, 30))["sismo-intervalo"]).toBe("ok");
    // Sólo las esquinas: dos barras por cara
    const { caraB: _b, ...sinB } = a;
    expect(estados(filasSismoPilar(baja, { b: 300, h: 300 }, sinB, 30))["sismo-barras"]).toBe("fail");
    // Circular: seis barras, a la cuerda del anillo
    const c = (n: number): ArmadoTramoPilar => ({ anillo: { n, diametro: 16 }, cercos: cerco });
    expect(estados(filasSismoPilar(baja, { D: 300 }, c(6), 30))["sismo-barras"]).toBe("ok");
    expect(estados(filasSismoPilar(baja, { D: 300 }, c(5), 30))["sismo-barras"]).toBe("fail");
    expect(filasSismoPilar(baja, { D: 300 }, c(6), 30).find((f) => f.id === "sismo-intervalo")!.utilization).toBeCloseTo((150 - 36 - 8) / 200, 12);
  });

  it("los cercos de los extremos de un pilar", () => {
    expect(exigenciasPilar(baja, 300, 16).cercos).toEqual({ diametro: 6, separacion: 100 });
    expect(exigenciasPilar(baja, 600, 12).cercos).toEqual({ diametro: 6, separacion: 100 });
    expect(exigenciasPilar(baja, 600, 16).cercos).toEqual({ diametro: 6, separacion: 150 });
    expect(exigenciasPilar(alta, 300, 16).cercos).toEqual({ diametro: 8, separacion: 75 });
    expect(exigenciasPilar(alta, 600, 14).cercos).toEqual({ diametro: 8, separacion: 70 });
    expect(exigenciasPilar(alta, 600, 20).cercos).toEqual({ diametro: 8, separacion: 100 });
    const a: ArmadoTramoPilar = { esquinas: 16, caraB: { n: 1, diametro: 16 }, caraH: { n: 1, diametro: 16 }, cercos: cerco };
    expect(estados(filasSismoCercosPilar(alta, { b: 400, h: 400 }, a, { diametro: 8, separacion: 100 }))).toEqual({ "sismo-cercos-diametro": "ok", "sismo-cercos-separacion": "ok" });
    expect(estados(filasSismoCercosPilar(alta, { b: 400, h: 400 }, a, { diametro: 6, separacion: 101 }))).toEqual({ "sismo-cercos-diametro": "fail", "sismo-cercos-separacion": "fail" });
    // Dos cantos, el mayor lado
    expect(zonaSismoPilar(alta, { b: 300, h: 500 })).toBeCloseTo(1, 12);
    expect(zonaSismoPilar({ ac: 0.119, mu: 4 }, { b: 300, h: 500 })).toBeUndefined();
  });

  it("una viga principal: 2Ø16 arriba y abajo, 4 ‰ abajo y cercos a 10 cm en 2h desde el soporte", () => {
    const zona = (separacion: number, diametro = 16) => ({ superior: { n: 2, diametro }, cercos: { diametro: 8, separacion } });
    const zonas = { inicio: zona(100), centro: zona(200), fin: zona(150) };
    const largos = { inicio: 1.25, centro: 2.5, fin: 1.25 };
    const r = (o: Partial<Parameters<typeof filasSismoViga>[0]> = {}, h = 500, z = zonas) => filasSismoViga({ ...alta, soportes: [true, false], ...o }, { b: 300, h }, { n: 3, diametro: 16 }, z, largos).map((x) => `${x.zona}/${x.fila.id}:${x.fila.status}`);
    // 0,004·300·500 = 600 mm² ≤ 3Ø16 = 603; sin soporte en el fin, sus cercos no se miran
    expect(r()).toEqual(["centro/sismo-inf-barras:ok", "centro/sismo-inf-cuantia:ok", "inicio/sismo-sup-barras:ok", "centro/sismo-sup-barras:ok", "fin/sismo-sup-barras:ok", "inicio/sismo-cercos:ok"]);
    expect(r({ soportes: [true, true] })).toContain("fin/sismo-cercos:fail");
    // h = 700: 2h = 1,40 m pasa del cuarto de la luz: también el centro
    expect(r({}, 700)).toContain("centro/sismo-cercos:fail");
    expect(r({}, 700)).toContain("centro/sismo-inf-cuantia:fail");
    expect(r({}, 500, { ...zonas, centro: zona(200, 12) })).toContain("centro/sismo-sup-barras:fail");
    // Por debajo de 0,16 g, ninguna
    expect(r({ ac: 0.159 })).toEqual([]);
  });

  it("los cercos en 2h, por intervalos desde la cara de cada soporte (auditoría NCSE-02, 1)", () => {
    const z = (separacion: number) => ({ superior: { n: 4, diametro: 16 }, cercos: { diametro: 8, separacion } });
    // Los pasos de inicio, centro y fin; los largos de las zonas y los soportes. h = 500: 2h = 1,00 m
    const r = (s: [number, number, number], l: [number, number, number], soportes: [boolean, boolean]) =>
      filasSismoViga({ ...alta, soportes }, { b: 300, h: 500 }, { n: 4, diametro: 16 }, { inicio: z(s[0]), centro: z(s[1]), fin: z(s[2]) }, { inicio: l[0], centro: l[1], fin: l[2] })
        .filter((x) => x.fila.id === "sismo-cercos")
        .map((x) => `${x.zona}:${x.fila.status}`)
        .sort();
    const corta: [number, number, number] = [0.3, 0.6, 0.3];
    expect(r([100, 100, 200], corta, [true, false])).toEqual(["centro:ok", "fin:fail", "inicio:ok"]);
    expect(r([100, 100, 100], corta, [true, false])).toEqual(["centro:ok", "fin:ok", "inicio:ok"]);
    expect(r([200, 100, 100], corta, [false, true])).toEqual(["centro:ok", "fin:ok", "inicio:fail"]);
    // Los 2h acaban justo donde empieza la otra zona: no entra
    expect(r([100, 200, 200], [1, 2, 1], [true, false])).toEqual(["inicio:ok"]);
    expect(r([100, 100, 200], [0.4, 0.6, 0.4], [true, false])).toEqual(["centro:ok", "inicio:ok"]);
    // Los dos soportes: cada zona, una vez
    expect(r([100, 100, 100], corta, [true, true])).toEqual(["centro:ok", "fin:ok", "inicio:ok"]);
    expect(r([100, 200, 100], [1, 2, 1], [true, true])).toEqual(["fin:ok", "inicio:ok"]);
    // Una luz de 0,80 m, menor que 2h
    expect(r([100, 100, 200], [0.2, 0.4, 0.2], [true, false])).toEqual(["centro:ok", "fin:fail", "inicio:ok"]);
  });

  it("el espesor de una pantalla: ≥ 150 mm y > h/20, estricto (auditoría NCSE-02, 3)", () => {
    const par = { izquierda: { diametro: 12, separacion: 150 }, derecha: { diametro: 12, separacion: 150 } };
    const f = (t: number, L: number) => filasSismoMuro(alta, t, [L], 3, { vertical: par, horizontal: par }).find((x) => x.fila.id === "sismo/espesor")!.fila;
    expect([249, 250, 251].map((t) => f(t, 5).status)).toEqual(["fail", "fail", "ok"]);
    expect(f(150, 2).status).toBe("ok");
    expect(f(150, 3).status).toBe("fail");
    expect(f(149, 2).status).toBe("fail");
    expect(f(250, 5).limitStr).toContain("≥ 150 mm");
    expect(f(250, 5).limitStr).toContain("> h/20 = 250 mm");
  });

  it("una pantalla: espesor, dos mallas a 15 cm, del 0,25 al 4 % y los cercos de borde", () => {
    const par = (diametro: number, separacion: number) => ({ izquierda: { diametro, separacion }, derecha: { diametro, separacion } });
    const a: ArmadoMuro = { vertical: par(10, 150), horizontal: par(10, 150), cercosBorde: { diametro: 8, separacion: 80 } };
    // (4,90 m: h/20 = 245 mm, para aislar cada regla del espesor)
    const e = (t: number, L: number, x: ArmadoMuro = a) => filasSismoMuro(alta, t, [L, 1], 3, x).filter((f) => f.fila.status === "fail").map((f) => f.fila.id);
    // Ø10/150 en cada cara: 1 047 mm²/m ≥ 0,25 % de 1 000 × 250 = 625
    expect(e(250, 4.9)).toEqual([]);
    // Un muro de 5,20 m pide 26 cm
    expect(e(250, 5.2)).toEqual(["sismo/espesor"]);
    expect(e(140, 2)).toContain("sismo/espesor");
    expect(e(250, 4.9, { ...a, horizontal: par(10, 200) })).toEqual(["sismo/horizontal-izquierda/separacion", "sismo/horizontal-derecha/separacion"]);
    // 450 mm: 1 125 mm²/m
    expect(e(450, 5)).toEqual(["sismo/vertical/as-min", "sismo/horizontal-izquierda/as-min", "sismo/horizontal-derecha/as-min"]);
    // t/3 = 83 mm y 10·Ø10 = 100
    expect(e(250, 4.9, { ...a, cercosBorde: { diametro: 6, separacion: 90 } })).toEqual(["sismo/borde-diametro", "sismo/borde-separacion"]);
  });
});

describe("D1: en un edificio", () => {
  const f = edificioSO({ G: 200, Q: 80, sismo: true });

  it("sólo con el sismo del programa y desde 0,12 g; lo de debajo, sin ninguna fila nueva", () => {
    expect(reglasSismo(consultas(edificioSO({ G: 200, Q: 80 })))).toBeUndefined();
    const q = consultas(conSismo(f, 0.08));
    expect(reglasSismo(q)).toBeUndefined();
    // Los nudos se piden con cualquier ac: el aviso sale, y no dice que se compruebe nada (auditoría NCSE-02, 4)
    const [aviso, ...mas] = avisosSismo(q);
    expect(mas).toEqual([]);
    expect(aviso!.codigo).toBe("comprobacion/sismo-nudos");
    expect(aviso!.mensaje).toContain("no pide mínimos de armado");
    expect(aviso!.mensaje).not.toContain("se comprueban las");
    const r = dado(comprobarPilares(q, undefined, undefined, { proponer: true, filas: true, ids: ["P1"] }));
    expect(r.pilares.flatMap((p) => p.tramos.flatMap((t) => t.filas ?? [])).some((x) => x.id.startsWith("sismo-") || x.descripcion.includes("NCSE"))).toBe(false);
    // ac = 1,04·0,12 = 0,125 g: los pilares, sí; las vigas y las pantallas, no
    const m = reglasSismo(consultas(conSismo(f, 0.12)))!;
    expect(m.ac).toBeGreaterThan(0.12);
    expect(m.ac).toBeLessThan(0.16);
  });

  it("el aviso de los nudos dice qué se comprueba en cada umbral (auditoría NCSE-02, 4)", () => {
    // Sólo cuenta ac y μ: lo demás de las consultas no se mira
    const con = (ac: number, mu: number) => {
      const q = { sismoCalculado: { logicos: [{}], espectro: { emplazamiento: { ac }, mu: [mu, mu] } }, fisico: { casos: [] } } as unknown as Consultas;
      return { reglas: reglasSismo(q), mensaje: avisosSismo(q).map((d) => d.mensaje).join("\n") };
    };
    for (const [ac, mu] of [[0.11, 2], [0.12, 2], [0.16, 2], [0.05, 3]] as const) {
      const r = con(ac, mu).mensaje;
      expect(r, `${ac} ${mu}`).toMatch(/nudos/);
      expect(/de los pilares/.test(r)).toBe(ac >= 0.12);
      expect(/de las pantallas/.test(r)).toBe(ac >= 0.16 || mu >= 3);
      expect(/de las vigas principales/.test(r)).toBe(ac >= 0.16 && mu < 3);
      expect(/vigas quedan pendientes/.test(r)).toBe(mu >= 3);
      expect(/forjados/.test(r)).toBe(ac >= 0.16);
    }
    expect(con(0.11, 2).reglas).toBeUndefined();
    expect(con(0.05, 3).reglas).toEqual({ ac: 0.05, mu: 3 });
    expect(avisosSismo(consultas(edificioSO({ G: 200, Q: 80 })))).toEqual([]);
  });

  it("un sismo metido a mano avisa de que no se comprueban", () => {
    const g = edificioSO({ G: 200, Q: 80 });
    const q = consultas({ ...g, casos: [...g.casos, { id: "EM", accion: { tipo: "E", direccion: "X", familia: "e" } }] });
    expect(avisosSismo(q).map((d) => d.codigo)).toEqual(["comprobacion/sismo-a-mano"]);
  });

  it("los pilares: lo propuesto cumple las reglas y el cortante va por 1,25", () => {
    const q = consultas(f);
    const r = comprobarPilares(q, undefined, undefined, { proponer: true, filas: true });
    expect(r.diagnosticos.map((d) => d.codigo)).toContain("comprobacion/sismo-nudos");
    const tramos = dado(r).pilares.flatMap((p) => p.tramos);
    expect(tramos.length).toBeGreaterThan(0);
    for (const t of tramos) {
      expect(t.cumple, t.planta).toBe(true);
      const ids = t.filas!.filter((x) => x.id.startsWith("sismo-"));
      expect(ids.length).toBe(7);
      expect(ids.every((x) => x.estado !== "fail")).toBe(true);
    }
    const d = dado(demandasPilar(q, "P1"));
    const t = d.tramos[0]!;
    const { sismo: _s, ...sin } = t;
    const a = armadoPilar({ esquinas: 16, caraB: { n: 2, diametro: 16 }, caraH: { n: 2, diametro: 16 }, cercos: { diametro: 8, separacion: 100 } });
    // La misma demanda sola: con T despreciable, el aprovechamiento es 1,25 veces
    const una = <T extends typeof sin>(x: T): T => ({ ...x, base: { ...x.base, demandas: [{ ...x.base.demandas[0]!, esfuerzos: [-300, 20, 30, 0, 5, 5] }] }, cabeza: { ...x.cabeza, demandas: [] }, centro: undefined, interior: undefined }) as unknown as T;
    const cort = (x: typeof sin) => comprobarTramo(una(x), a).filas.find((y) => y.id === "cortante-esviado")!.aprovechamiento;
    expect(cort(t) / cort(sin)).toBeCloseTo(1.25, 12);
  });

  it("las vigas: lo propuesto cumple las reglas; con μ = 3, pendientes", () => {
    const p = porticoVigas({ sismo: true });
    const r = dado(comprobarVigas(consultas(p), undefined, undefined, { proponer: true, filas: true }));
    for (const v of r.vigas.flatMap((x) => x.vanos)) {
      expect(v.cumple).toBe(true);
      expect(v.filas!.filter((x) => x.id.includes("/sismo-")).length).toBeGreaterThanOrEqual(5);
    }
    const d3 = dado(comprobarVigas(consultas(conSismo(p, 0.16, 3)), undefined, undefined, { proponer: true }));
    expect(d3.resumen.cumplen).toBe(0);
    expect(d3.vigas[0]!.vanos[0]!.pendientes.some((x) => /μ = 3/.test(x.motivo))).toBe(true);
  });

  it("D4: ningún cerco del centro con menos acero cumple, salvo por llevar el diámetro de los apoyos", () => {
    const q = consultas(porticoVigas({ cm: 40, q: 25, sismo: true }));
    let abiertos = 0;
    for (const w of ["F1-X0", "F1-Y0", "F1-Y1"]) {
      const d = dado(demandasViga(q, w));
      for (const v of d.vanos) {
        const p = proponerVano(d, v);
        if (!p.armado || !p.posiciones) continue;
        const tabla = tablaCercos(300, 30);
        const ext = tabla[p.posiciones.cercosInicio]!;
        if (p.posiciones.cercosInicio !== p.posiciones.cercos) abiertos++;
        const x = { ...p.armado, cercosInicio: ext, cercosFin: tabla[p.posiciones.cercosFin]! };
        for (let k = 0; k < p.posiciones.cercos; k++) {
          if (tabla[k]!.diametro !== p.armado.cercos.diametro) continue;
          expect(comprobarVano(d, v, armadoViga({ ...x, cercos: tabla[k]! })).filas.some((f) => f.estado === "fail"), `${w} ${k}`).toBe(true);
        }
      }
    }
    expect(abiertos).toBeGreaterThan(0);
  });
});

describe("D1 y D3: los muros", () => {
  const demandas = (f: ModeloFisico): DemandasMuro => dado(demandasMuro(consultas(f), "M"));
  const f = muroSuelto();

  it("con las reglas del sismo, lo propuesto las cumple y sin cercos de borde queda pendiente", () => {
    const d: DemandasMuro = { ...demandas(f), sismo: { ac: 0.2, mu: 2 } };
    // Un machón de 8 m pide más de 40 cm
    const p = proponerMuro({ ...d, espesor: 0.41 });
    expect(p.armado.cercosBorde).toEqual({ diametro: 8, separacion: Math.min(130, 10 * Math.min(p.armado.vertical.izquierda.diametro, p.armado.vertical.derecha.diametro)) });
    expect(p.comprobacion.filas.filter((x) => x.id.startsWith("sismo/")).every((x) => x.estado !== "fail")).toBe(true);
    const { cercosBorde: _c, ...sin } = p.armado;
    expect(comprobarMuro({ ...d, espesor: 0.41 }, armadoMuroObra(sin)).pendientes.some((x) => /cercos en los dos bordes/.test(x.motivo))).toBe(true);
  });

  it("los bordes de la pantalla son los del despiece, y un hueco que la figura no cubre la deja pendiente (auditoría NCSE-02, 2)", () => {
    const con = (z0: number, z1: number) => {
      const g = muroSuelto();
      g.muros![0]!.huecos = [{ desde: 3, hasta: 4, z0, z1 }];
      const q = consultas({ ...g, plantas: g.plantas });
      // (el modelo no lleva el sismo del programa: se le dan sus reglas)
      Object.defineProperty(q, "sismoCalculado", { value: { logicos: [{}], espectro: { emplazamiento: { ac: 0.2 }, mu: [2, 2] } } });
      return dado(demandasMuro(q, "M"));
    };
    const [puerta, ventana] = [con(0, 2), con(1, 2)];
    expect(puerta.bordes!.sinCubrir).toEqual([]);
    expect(puerta.bordes!.bordes.map((b) => [b.desde, b.hasta].map((x) => +x.toFixed(9)))).toEqual([[0, 0.6], [2.4, 3], [4, 4.8], [7.2, 8]]);
    expect(ventana.bordes!.sinCubrir).toEqual([0]);
    expect(ventana.bordes!.bordes.map((b) => [b.desde, b.hasta].map((x) => +x.toFixed(9)))).toEqual([[0, 1.6], [6.4, 8]]);
    const pendiente = (d: DemandasMuro) => comprobarMuro(d, armadoMuroObra(proponerMuro(d).armado)).pendientes.some((p) => /figura 4\.21 de la NCSE-02 no dice/.test(p.motivo));
    expect(pendiente(ventana)).toBe(true);
    expect(pendiente(puerta)).toBe(false);
  });

  it("la propuesta corrige los cercos del otro extremo de un vano corto (auditoría NCSE-02, 1)", () => {
    const q = consultas(porticoVigas({ sismo: true }));
    const d = dado(demandasViga(q, "F1-X0"));
    const v = d.vanos[0]!;
    // El mismo vano, con las zonas de uno de 1,20 m y soporte sólo al inicio
    const s0 = v.zonas[0]!.desde;
    const l = [0, 0.3, 0.9, 1.2];
    const corto = { ...v, sismo: { ac: 0.16, mu: 2, soportes: [true, false] as [boolean, boolean] }, zonas: v.zonas.map((z, i) => ({ ...z, desde: s0 + l[i]!, hasta: s0 + l[i + 1]! })) };
    const p = proponerVano(d, corto);
    expect(p.armado).not.toBeNull();
    expect((p.armado!.cercosFin ?? p.armado!.cercos).separacion).toBeLessThanOrEqual(100);
    const c = comprobarVano(d, corto, armadoViga({ ...p.armado!, cercosFin: { diametro: 10, separacion: 200 } }));
    expect(c.filas.find((x) => x.id === "fin/sismo-cercos")!.estado).toBe("fail");
    expect(c.filas.find((x) => x.id === "fin/sismo-cercos")!.grupo).toBe("cercosFin");
  });

  it("D3: la cara con empuje lleva su recubrimiento, y sin darlo se avisa", () => {
    const g: ModeloFisico = { ...f, cargas: [...f.cargas!, { tipo: "empuje", id: "T", caso: f.casos[0]!.id, muro: "M", lado: "izquierdo", z0: 0, z1: 2, p0: 10, p1: 0 }] };
    const d = demandas(g);
    expect(d.tierras).toEqual(["izquierda"]);
    expect(demandas(f).tierras).toBeUndefined();
    const b = { diametro: 12, separacion: 200 };
    const a: ArmadoMuro = { vertical: { izquierda: b, derecha: b }, horizontal: { izquierda: b, derecha: b } };
    const con = (r?: number) => comprobarMuro(d, armadoMuroObra(a, { recubrimiento: 30, ...(r !== undefined ? { recubrimientoTierras: r } : {}) }));
    // Sin escribirlo o con el mismo, lo de siempre
    expect(con(30).filas).toEqual(con().filas);
    // 60 mm en una cara: el canto de la parrilla suma 30 mm más
    const mm = (c: ReturnType<typeof con>) => c.filas.find((x) => x.id === "vertical-izquierda/capas")!.aprovechamiento * d.espesor * 1000;
    expect(mm(con(60)) - mm(con(30))).toBeCloseTo(30, 9);
    // La flexión que tracciona esa cara tiene 30 mm menos de canto: resiste menos
    const flexion = (c: ReturnType<typeof con>) => c.filas.find((x) => x.id === "vertical-izquierda/flexion");
    if (flexion(con(30))) expect(flexion(con(60))!.aprovechamiento).toBeGreaterThan(flexion(con(30))!.aprovechamiento);
    const aviso = (datos: Parameters<typeof comprobarMuros>[2]) => comprobarMuros(consultas(g), { M: a }, datos).diagnosticos.some((x) => x.codigo === "comprobacion/recubrimiento-tierras");
    expect(aviso(undefined)).toBe(true);
    expect(aviso({ recubrimientoTierras: 60 })).toBe(false);
  });
});

describe("D2: el cortante con cercos de una losa con tracción de membrana", () => {
  it("va con cot θ = 1: la mitad de los cercos y manda la estación con tracción de mayor cortante", () => {
    const d = dado(demandasLosa(consultasLI(cubiertaCargada(cubierta({ p: 0.3 }))), "A"));
    const b: BarrasForjado = { diametro: 12, separacion: 150 };
    const cercos = { s: [-100, 100] as [number, number], t: [-100, 100] as [number, number], cercos: { diametro: 8, separacion: 100, ramas: 5 } };
    const zonas = (["x", "y"] as const).map((direccion) => ({ direccion, ...cercos }));
    const a = armadoLosa({ base: { "x-inf": b, "x-sup": b, "y-inf": b, "y-sup": b }, cercos: zonas });
    const c = comprobarLosa(d, a);
    const filas = c.filas.filter((f) => f.id.endsWith("/shear"));
    expect(filas.length).toBeGreaterThan(0);
    for (const f of filas) {
      const g = entradasLosa(d, a).find((x) => x.direccion === f.direccion)!;
      const res = calcForjados(g.entrada!);
      const con = g.estaciones.filter((e) => e.cortante !== null && (e.axil?.traccion ?? 0) > 1e-6);
      expect(con.length).toBeGreaterThan(0);
      const VRd = Math.min(res.VRds / 2, 1.25 * res.VRdmax);
      expect(resistenteCercos(res, con[0]!)).toBe(VRd);
      expect(f.aprovechamiento).toBeCloseTo(Math.max(res.shearChecks.find((x) => x.id === "shear")!.utilization, ...con.map((e) => (e.cortante! * e.ancho) / VRd)), 9);
      expect(f.descripcion).toContain("cot θ = 1");
    }
  });
});

describe("D5: Mediona", () => {
  const con = (sismo: object) => calcularSismo({ plantas: [], materiales: [], secciones: [], pilares: [], casos: [], acciones: { sismo } } as unknown as ModeloFisico)!.avisos.map((a) => a.codigo);
  it("avisa de sus dos valores si no se escribe ab, y sólo ella", () => {
    expect(con({ ine: "08122", terreno: "II", mu: 2 })).toContain("sismo/municipio-dos-valores");
    expect(con({ ine: "08122", ab: 0.05, terreno: "II", mu: 2 })).not.toContain("sismo/municipio-dos-valores");
    expect(con({ ine: "18087", terreno: "II", mu: 2 })).not.toContain("sismo/municipio-dos-valores");
  });
});
