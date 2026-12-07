/**
 * Auditoría 3 (`docs/fem3d/auditoria-3.md`), lo de las comprobaciones. Cada prueba falla con el código
 * de antes.
 *
 * - A3-3: el pandeo de un muro, entre los forjados que lo sujetan de verdad (una planta vacía no parte
 *   el tramo) y como un voladizo (β = 2) con la cabeza libre.
 * - A3-16: una franja de muro sin estaciones o con estaciones sin valor deja el muro pendiente.
 * - A3-4: la banda transversal de la combinada, sólo donde hay zapata y sin pisar la del vecino.
 * - A3-6: un pilar girado respecto a la combinada, como el cuadrado de su mismo perímetro.
 * - A3-7: el punzonamiento de un pilar a centímetros del extremo de la combinada, con el perímetro
 *   abierto hacia él (frente a la cuenta a mano).
 * - A3-5 y A3-9: una centradora cuyo pilar tira en alguna combinación, o entre dos zapatas excéntricas
 *   a lo largo de ella, queda pendiente; dos centradoras mutuas son una sola viga.
 * - A3-8: la cuantía del punzonamiento de la zapata aislada es √(ρx·ρy).
 * - A3-10: una centradora oblicua da a la zapata el momento de lado de su fuerza (la estática a mano).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { consultasMU3 } from "../../validacion/mu/congelarMuros.ts";
import { edificioSO } from "../../validacion/so/modelos.ts";
import { leerProyecto } from "../agente/proyecto.ts";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { calcular } from "../motor/calcular.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import type { Zapata } from "./armado.ts";
import { areaPorMetro, cantosUtiles, comprobarCombinada, ejeCombinada, type CombinadaCompleta, type DemandasCombinada, type PilarCombinada } from "./combinadas.ts";
import { comprobarMuro } from "./comprobar/muros.ts";
import { comprobarZapata, datosZapata, type ZapataCompleta } from "./comprobar/zapatas.ts";
import type { CargaZapata } from "./demandas/zapatas.ts";
import { sintetica } from "../../validacion/co/modelosZapatas.ts";
import { isolatedFootingDefaults } from "./concreta/data/defaults.ts";
import { calcIsolatedFooting } from "./concreta/lib/calculations/isolatedFooting.ts";
import { demandasMuro } from "./demandas/muros.ts";
import { comprobarMuros } from "./muros.ts";
import { comprobarZapatas } from "./zapatas.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));
});

// ─── Muros ───────────────────────────────────────────────────────────────────────────────────────

describe("A3-3: la longitud de pandeo de un muro", () => {
  const nucleo = (cambiar: (texto: string) => unknown) => {
    const l = leerProyecto(JSON.stringify(cambiar(readFileSync(join(RAIZ, "ejemplos", "app", "nucleo.json"), "utf8"))));
    if (!l.valido) throw new Error(JSON.stringify(l));
    const m = { modelo: l.proyecto.modelo, ...(l.proyecto.opciones ? { opciones: l.proyecto.opciones } : {}), ...(l.proyecto.obra?.armado ? { datos: l.proyecto.obra.armado } : {}) };
    return { q: consultasMU3(m as never), datos: m.datos };
  };
  const pandeo = (q: Consultas, datos: unknown, muro: string) => {
    const p = comprobarMuros(q, undefined, datos as never, { proponer: true, filas: true, ids: [muro] });
    if (!p.valido) throw new Error(JSON.stringify(p.diagnosticos));
    return (p.valor.muros[0]!.filas ?? []).filter((f) => f.id.endsWith("/pandeo")).map((f) => f.descripcion);
  };

  it("una planta sin forjado no parte el tramo: la doble altura pandea con sus 6 m", () => {
    const { q, datos } = nucleo((texto) => {
      const j = JSON.parse(texto.replaceAll('"N1"', '"N2"'));
      j.modelo.plantas = [{ id: "N2", altura: null }, { id: "N1", altura: 3 }, { id: "C", altura: 3 }];
      j.modelo.muros[0].huecos = [];
      return j;
    });
    const d = demandasMuro(q, "NUCLEO");
    if (!d.valido) throw new Error("demandas");
    for (const f of d.valor.franjas.filter((x) => x.franja.direccion === "vertical")) expect(f.pandeo).toEqual([{ planta: "N2", z0: 0, z1: 6 }]);
    const filas = pandeo(q, datos, "NUCLEO");
    expect(filas.length).toBeGreaterThan(0);
    for (const t of filas) expect(t).toContain("Lk = 6.00 m");
  });

  it("con su forjado en cada planta, entre forjados; y con la cabeza libre, como un voladizo", () => {
    const { q, datos } = nucleo((texto) => {
      const j = JSON.parse(texto);
      j.modelo.muros.push({ id: "LIBRE", puntos: [[0, -4], [6, -4]], desde: "C", hasta: "N1", espesor: 0.25, material: j.modelo.muros[0].material, base: "empotrado" });
      j.modelo.cargas.push({ tipo: "empuje", id: "EMP", caso: (j.modelo.casos.find((c: { accion?: string; pesoPropio?: boolean }) => c.accion === "G" && !c.pesoPropio) ?? j.modelo.casos[0]).id, muro: "LIBRE", lado: "derecho", z0: 0, z1: 3, p0: 20, p1: 0 });
      return j;
    });
    for (const t of pandeo(q, datos, "NUCLEO")) expect(t).toContain("Lk = 3.00 m");
    const d = demandasMuro(q, "LIBRE");
    if (!d.valido) throw new Error("demandas");
    for (const f of d.valor.franjas.filter((x) => x.franja.direccion === "vertical")) expect(f.pandeo).toEqual([{ planta: "N1", z0: 0, z1: 3, libre: true }]);
    const libre = pandeo(q, datos, "LIBRE");
    expect(libre.length).toBeGreaterThan(0);
    for (const t of libre) expect(t).toContain("Lk = 6.00 m");
  });

  it("A3-16: una franja sin estaciones, o con estaciones sin valor, deja el muro pendiente", () => {
    const { q, datos } = nucleo((texto) => JSON.parse(texto));
    const p = comprobarMuros(q, undefined, datos as never, { proponer: true, ids: ["NUCLEO"] });
    const d0 = demandasMuro(q, "NUCLEO");
    if (!p.valido || !d0.valido) throw new Error("núcleo");
    // Sin el dintel, que es de gran canto (A3-15: pendiente aparte)
    const d = { ...d0, valor: { ...d0.valor, dinteles: [] } };
    const armado = p.valor.muros[0]!.armado!;
    expect(comprobarMuro(d.valor, { ...(datos as object), ...armado } as never).pendientes).toEqual([]);
    const vacia = { ...d.valor, franjas: d.valor.franjas.map((f, i) => (i === 0 ? { ...f, estaciones: [] } : f)) };
    const sinValor = { ...d.valor, franjas: d.valor.franjas.map((f, i) => (i === 1 ? { ...f, sinValor: 3 } : f)) };
    for (const x of [vacia, sinValor]) {
      const r = comprobarMuro(x, { ...(datos as object), ...armado } as never);
      expect(r.pendientes.length).toBe(1);
      expect(r.cumple).toBe(false);
    }
  });
});

// ─── Zapata combinada ────────────────────────────────────────────────────────────────────────────

interface P {
  pilar: string;
  x: number;
  y: number;
  cx?: number;
  cy?: number;
  giro?: number;
}
/** Demandas de una combinada con una combinación de ELU: cargas[pilar] = [Hx, Hy, N, Mx, My] en los ejes de la zapata. */
function sint(ps: P[], cargas: number[][]): DemandasCombinada {
  const pc: PilarCombinada[] = ps.map((p) => ({ pilar: p.pilar, punto: [p.x, p.y, 0], giro: p.giro ?? 0, cx: p.cx ?? 0.4, cy: p.cy ?? 0.4, circular: false }));
  const ej = ejeCombinada(pc);
  if (!ej.valido) throw new Error(ej.motivo);
  const combinar = (v: Float64Array, n: number, f: Float64Array) => {
    const r = new Float64Array(n);
    for (let k = 0; k < f.length; k++) for (let j = 0; j < n; j++) r[j]! += f[k]! * v[k * n + j]!;
    return r;
  };
  const q = { sup: { esLineal: () => true, partir: () => ({ estatica: new Float64Array(0), sismo: new Float64Array(0) }) }, combinar };
  return { id: "ZC", planta: "CIM", eje: ej.eje, nb: 1, cargas: new Float64Array(cargas.flat()), geo: [], elu: [{ id: "ELU-1", situacion: "ELU-PT" as never, factores: new Float64Array([1]) }], resultante: null, q: q as never };
}
const D0 = { fck: 25, fyk: 500, recubrimiento: 50, pesoEspecifico: 18, rozamiento: 0.5, tierras: 0, balasto: 30000, tensionAdmisible: 250 };
const INF = { x: { diametro: 20, separacion: 150 }, y: { diametro: 16, separacion: 200 } };
const SUP = { diametro: 20, separacion: 150 };
const FYD = 500 / 1.15;

describe("A3-4: la banda transversal de la combinada", () => {
  const N = 1800;
  const D = sint([{ pilar: "A", x: 0, y: 0 }, { pilar: "B", x: 4, y: 0 }], [[0, 0, N, 0, 0], [0, 0, N, 0, 0]]);
  const transversal = (z: CombinadaCompleta, D1 = D) => comprobarCombinada(D1, z, D0).filas.find((f) => f.id === "transversal-A")!.aprovechamiento;
  const aMano = (z: CombinadaCompleta, banda: number) => {
    const Td = ((N / 2) * (z.B / 4 - 0.25 * 0.4)) / (0.85 * (cantosUtiles(z, 50).dy / 1000));
    return (Td * 1000) / (areaPorMetro(INF.y) * banda * FYD);
  };

  it("en un pilar de lindero, la media banda de fuera no cuenta", () => {
    const z: CombinadaCompleta = { pilares: ["A", "B"], B: 3, h: 0.8, inferior: INF, superior: SUP, lindero: "inicio", L: 6 };
    // c + h = 1,20 m; dentro de la zapata, c + h/2 = 0,80 m
    expect(transversal(z)).toBeCloseTo(aMano(z, 0.8), 9);
  });

  it("con vuelo de sobra, la banda entera; con poco, lo que cabe", () => {
    const base = { pilares: ["A", "B"], B: 3, h: 0.8, inferior: INF, superior: SUP, centro: 2 };
    expect(transversal({ ...base, L: 6 })).toBeCloseTo(aMano({ ...base, L: 6 }, 1.2), 9);
    // L = 4,7: el eje de A, a 0,35 m del extremo → 0,35 + 0,60
    expect(transversal({ ...base, L: 4.7 })).toBeCloseTo(aMano({ ...base, L: 4.7 }, 0.95), 9);
  });

  it("dos pilares cercanos no cuentan dos veces el acero de entre ellos", () => {
    const D2 = sint([{ pilar: "A", x: 0, y: 0 }, { pilar: "B", x: 0.9, y: 0 }], [[0, 0, N, 0, 0], [0, 0, N, 0, 0]]);
    const z: CombinadaCompleta = { pilares: ["A", "B"], L: 3.3, B: 3, h: 0.8, centro: 0.45, inferior: INF, superior: SUP };
    // Cada banda: 0,60 hacia fuera y 0,45 hasta la mitad de lo que hay hasta el otro eje
    expect(transversal(z, D2)).toBeCloseTo(aMano(z, 1.05), 9);
  });
});

describe("A3-6: un pilar girado respecto a la combinada", () => {
  it("entra como el cuadrado de su mismo perímetro, no por su caja envolvente", () => {
    const lados = (giro: number, cx: number, cy: number) => {
      const e = ejeCombinada([{ pilar: "A", punto: [0, 0, 0], giro, cx, cy, circular: false }, { pilar: "B", punto: [4, 0, 0], giro: 0, cx: 0.4, cy: 0.4, circular: false }]);
      if (!e.valido) throw new Error(e.motivo);
      return [e.eje.pilares[0]!.ax, e.eje.pilares[0]!.ay];
    };
    expect(lados(0, 0.3, 0.6)).toEqual([0.3, 0.6]);
    expect(lados(90, 0.3, 0.6).map((x) => +x.toFixed(12))).toEqual([0.6, 0.3]);
    for (const g of [30, 45, 60]) {
      const [ax, ay] = lados(g, 0.3, 0.6);
      expect(ax).toBeCloseTo(0.45, 12);
      expect(ay).toBeCloseTo(0.45, 12);
    }
    expect(lados(45, 0.4, 0.4)).toEqual([0.4, 0.4]);
  });
});

describe("A3-7: el punzonamiento de un pilar junto al extremo de la combinada", () => {
  it("con un vuelo de centímetros hay fila, y es la del perímetro abierto hacia el extremo", () => {
    const N = 2500;
    const util = (vuelo: number) => {
      const L = 0.2 + vuelo + 6;
      const D = sint([{ pilar: "A", x: 0, y: 0 }, { pilar: "B", x: 4, y: 0 }], [[0, 0, N, 0, 0], [0, 0, N, 0, 0]]);
      const z: CombinadaCompleta = { pilares: ["A", "B"], B: 3.2, h: 0.7, inferior: INF, superior: SUP, centro: L / 2 - 0.2 - vuelo, L };
      return comprobarCombinada(D, z, D0).filas.find((f) => f.id === "punzonamiento-A");
    };
    // Con el lado en el borde y a 2 cm de él, casi lo mismo (antes, a 2 cm no había fila)
    const [enBorde, a2cm, a15cm] = [util(0), util(0.02), util(0.15)];
    expect(a2cm).toBeDefined();
    expect(a2cm!.descripcion).toContain("abierto");
    expect(Math.abs(a2cm!.aprovechamiento / enBorde!.aprovechamiento - 1)).toBeLessThan(0.03);
    // Y baja despacio al alejarse (antes, a 15 cm caía a la cuarta parte)
    expect(a15cm!.aprovechamiento).toBeGreaterThan(0.8 * enBorde!.aprovechamiento);
    expect(a15cm!.aprovechamiento).toBeLessThan(enBorde!.aprovechamiento);
  });
});

// ─── Vigas centradoras ───────────────────────────────────────────────────────────────────────────

function consultas(f: ModeloFisico): Consultas {
  const c = compilar(f);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  return new Consultas(f, c, r.casos, {}, r.modal);
}
const OBRA = { terreno: { tensionAdmisible: 200, pesoEspecifico: 18, rozamiento: 0.5, tierras: 0.5 }, armado: { recubrimientoZapatas: 50 }, materiales: { zapatas: "H" } };

describe("A3-5 y A3-9: las centradoras que no se pueden dar por comprobadas", () => {
  it("si el pilar excéntrico tira en alguna combinación, la viga queda pendiente", () => {
    const q = consultas({ ...edificioSO({ G: 20, Q: 10, W: 100 }), acciones: { imperfeccion: { aplicar: false }, segundoOrden: { amplificar: false } } } as ModeloFisico);
    const Z: Record<string, Zapata> = { P1: { linderos: ["-x"], centradoras: ["P4"] } };
    const p = comprobarZapatas(q, Z, OBRA as never, { proponer: true });
    if (!p.valido) throw new Error(p.diagnosticos.map((d) => d.mensaje).join("\n"));
    const v = (p.valor.vigas ?? []).find((x) => x.de === "P1")!;
    expect(v.cumple).toBe(false);
    expect(v.pendientes.some((x) => x.motivo.includes("tira de la zapata"))).toBe(true);
  });

  it("dos medianeras enfrentadas, centradora la una de la otra: una sola viga, pendiente", () => {
    const q = consultas({ ...edificioSO({ G: 20, Q: 10, W: 20 }), acciones: { imperfeccion: { aplicar: false }, segundoOrden: { amplificar: false } } } as ModeloFisico);
    const mutuas: Record<string, Zapata> = { P1: { linderos: ["-x"], centradoras: ["P4"] }, P4: { linderos: ["+x"], centradoras: ["P1"] } };
    const p = comprobarZapatas(q, mutuas, OBRA as never, { proponer: true, ids: ["P1", "P4"] });
    if (!p.valido) throw new Error(p.diagnosticos.map((d) => d.mensaje).join("\n"));
    const vs = (p.valor.vigas ?? []).filter((x) => (x.de === "P1" && x.a === "P4") || (x.de === "P4" && x.a === "P1"));
    expect(vs.length).toBe(1);
    expect(vs[0]!.cumple).toBe(false);
    expect(vs[0]!.pendientes.some((x) => x.motivo.includes("la una de la otra"))).toBe(true);
    // Y con una sola declaración, si la otra zapata es excéntrica a lo largo de la viga
    const una: Record<string, Zapata> = { P1: { linderos: ["-x"], centradoras: ["P4"] }, P4: { linderos: ["+x"] } };
    const p1 = comprobarZapatas(q, una, OBRA as never, { proponer: true, ids: ["P1", "P4"] });
    if (!p1.valido) throw new Error(p1.diagnosticos.map((d) => d.mensaje).join("\n"));
    const v = (p1.valor.vigas ?? []).find((x) => x.de === "P1")!;
    expect(v.cumple).toBe(false);
    expect(v.pendientes.some((x) => x.motivo.includes("lindero en la dirección de la viga"))).toBe(true);
  });
});

// ─── Zapata aislada ──────────────────────────────────────────────────────────────────────────────

describe("A3-8: la cuantía del punzonamiento de la zapata aislada", () => {
  it("es √(ρx·ρy): con parrillas distintas, vRd,c a mano; con las dos iguales, lo de siempre", () => {
    const base = { ...isolatedFootingDefaults, title: "", tipo: "centrada", B: 3, L: 3, h: 0.5, bc: 0.4, hc: 0.4, sigma_adm: 200, fck: 25, fyk: 500, vigaX: false, vigaY: false, supLleva: false, N: 1800, Mx: 0, My: 0, loadsAreFactored: true, H: 0 } as never as Parameters<typeof calcIsolatedFooting>[0];
    const As = (phi: number, s: number) => ((Math.PI * phi * phi) / 4 / s) * 1000;
    for (const [px, sx, py, sy] of [[16, 200, 16, 200], [20, 125, 12, 200], [25, 100, 12, 300]] as const) {
      const r = calcIsolatedFooting({ ...base, phi_x: px, s_x: sx, phi_y: py, s_y: sy });
      const k = Math.min(1 + Math.sqrt(200 / r.d_avg), 2);
      const rho = Math.min(Math.sqrt(As(px, sx) * As(py, sy)) / (1000 * r.d_avg), 0.02);
      const v = Math.max(0.12 * k * (100 * rho * 25) ** (1 / 3), 0.035 * k ** 1.5 * Math.sqrt(25));
      expect(r.vRdc_punch).toBeCloseTo(v, 3);
    }
  });
});

describe("A3-10: la centradora oblicua", () => {
  const carga = (comb: string, situacion: CargaZapata["situacion"], N: number): CargaZapata => ({ comb, situacion, N, Hx: 0, Hy: 0, Mx: 0, My: 0 });
  const DATOS = datosZapata(25, { recubrimientoZapatas: 50 }, { tensionAdmisible: 200, pesoEspecifico: 18, rozamiento: 0.5, tierras: 0 });
  const D = sintetica([carga("G1", "GEO", 600)], [carga("E1", "ELU-PT", 850)], { cx: 0.4, cy: 0.4 });

  it("medianera: la presión es la de la estática con el momento ΔN·dv (Z2-3 a 14,9°: qb 221,9 kPa)", () => {
    const Z: ZapataCompleta = { B: 1.6, L: 2.4, h: 0.7, linderos: ["-x"], centradoras: ["P2"], inferior: { x: { diametro: 16, separacion: 150 }, y: { diametro: 16, separacion: 150 } } };
    for (const ang of [0, 10, 14.9]) {
      const dv = 5 * Math.tan((ang * Math.PI) / 180);
      const c = comprobarZapata(D, Z, DATOS, [{ id: "P2", punto: [5, dv] }]);
      // A mano: R arriba en el centro, ΔN abajo en (5, dv) desde el pilar
      const e = Z.B / 2 - 0.2;
      const R = 600 / (1 - e / 5);
      const dN = (R * e) / 5;
      const W = 25 * Z.B * Z.L * Z.h;
      const ey = (dN * dv) / (R + W);
      const qb = (R + W) / (Z.B * (ey < Z.L / 20 ? Z.L : Z.L - 2 * ey));
      const smax = ((R + W) / (Z.B * Z.L)) * (1 + (6 * ey) / Z.L);
      expect(c.centradoras[0]!.descarga!.geo.G1![0]).toBeCloseTo(dN, 9);
      expect(c.presion!.qb).toBeCloseTo(qb, 6);
      expect(c.presion!.sigmaMax).toBeCloseTo(smax, 6);
    }
  });

  it("esquina: las dos descargas salen del equilibrio con los dos brazos de lado", () => {
    const Z: ZapataCompleta = { B: 2, L: 2, h: 0.7, linderos: ["-x", "-y"], centradoras: ["P2", "P3"], inferior: { x: { diametro: 16, separacion: 150 }, y: { diametro: 16, separacion: 150 } } };
    const descargas = (dv: number) => {
      const c = comprobarZapata(D, Z, DATOS, [{ id: "P2", punto: [5, dv] }, { id: "P3", punto: [0, 4] }]);
      return Object.fromEntries(c.centradoras.map((x) => [x.pilar, x.descarga!.geo.G1![0]]));
    };
    // A mano (e0 = 0,8 en las dos direcciones; R = N + a + b):
    //   (5 − 0,8)·a + (0 − 0,8)·b = 0,8·600,  (dv − 0,8)·a + (4 − 0,8)·b = 0,8·600
    const mano = (dv: number) => {
      const [a11, a12, a21, a22, r] = [4.2, -0.8, dv - 0.8, 3.2, 480];
      const det = a11 * a22 - a12 * a21;
      return { P2: (r * a22 - a12 * r) / det, P3: (a11 * r - r * a21) / det };
    };
    for (const dv of [0, 0.5]) {
      const d = descargas(dv);
      const m = mano(dv);
      expect(d.P2!).toBeCloseTo(m.P2, 9);
      expect(d.P3!).toBeCloseTo(m.P3, 9);
    }
    // Con 0,5 de desvío no es lo de la viga en perpendicular
    expect(Math.abs(descargas(0.5).P3! - descargas(0).P3!)).toBeGreaterThan(10);
  });
});
