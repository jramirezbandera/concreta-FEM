/**
 * Los modelos del encargo de sombra con CYPECAD (`docs/fem3d/sombra-encargo.md`): los que el estudio
 * monta en CYPECAD a partir del documento «Modelos de contraste», y que aquí se montan igual con el
 * motor para compararlos cuando lleguen sus listados. El documento (`documento.py`) toma de estos
 * ficheros la geometría de sus figuras y los totales de carga de su tabla de control.
 *
 * El 01 (ejemplo 11) y el 07 (pilares con punto fijo) parten de `../ejemplo11/modelo.ts`; el 04 (la
 * vivienda) ya está en `../vivienda/`.
 *
 *   bun validacion/sombra/encargo/modelos.ts [<modelo> …]   escribe `.datos/<modelo>/proyecto.json`
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { CargaFisica, CasoFisico, Losa, ModeloFisico, PanoUnidireccional, Pilar, Planta, Seccion, Vec2, Viga } from "../../../src/compilador/fisico.ts";
import { PERFILES } from "../../../src/secciones/perfiles.ts";
import { modelo as ejemplo11 } from "../ejemplo11/modelo.ts";

const AQUI = import.meta.dirname;
const H = "HA-25";
const R = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const rect = (id: string, b: number, h: number): Seccion => ({ id, material: H, forma: "rectangular", b, h });
const VT: Seccion = { id: "VT-70", material: H, forma: "T", bf: 0.7, hf: 0.05, bw: 0.12, h: 0.3 };

const PP: CasoFisico = { id: "PP", nombre: "Peso propio", pesoPropio: true, accion: { tipo: "G" } };
const CM: CasoFisico = { id: "CM", nombre: "Cargas muertas", accion: { tipo: "G" } };
const QA: CasoFisico = { id: "Qa", nombre: "Sobrecarga de uso", accion: { tipo: "Q", psi: "uso-A" } };
const VIENTO = { zona: "A", aspereza: "IV" } as const;
const SISMO = { ab: 0.11, K: 1, terreno: "II", mu: 2, regla: "cqc", excentricidad: 0 } as const;

/** Pilares P1, P2… por filas de abajo arriba y de izquierda a derecha, como en los ejemplos anteriores. */
function rejilla(xs: number[], ys: number[], f: (x: number, y: number, i: number, j: number, id: string) => Partial<Pilar> | null): Pilar[] {
  const p: Pilar[] = [];
  let n = 0;
  ys.forEach((y, j) =>
    xs.forEach((x, i) => {
      const id = `P${n + 1}`;
      const d = f(x, y, i, j, id);
      if (!d) return;
      n++;
      p.push({ id, x, y, ...d } as Pilar);
    }),
  );
  return p;
}
/** Vigas vano a vano por las líneas dadas. */
function vigas(planta: string, lineas: [seccion: string, puntos: Vec2[]][]): Viga[] {
  let n = 0;
  return lineas.flatMap(([seccion, p]) => p.slice(1).map((b, k) => ({ id: `${planta}-V${++n}`, planta, puntos: [p[k]!, b] as Vec2[], seccion })));
}
const fila = (xs: number[], y: number): Vec2[] => xs.map((x) => [x, y]);
const columna = (x: number, ys: number[]): Vec2[] => ys.map((y) => [x, y]);
const sup = (caso: string, planta: string, en: { losa: string } | { pano: string }, q: number): CargaFisica => {
  const id = "losa" in en ? en.losa : en.pano;
  return { tipo: "superficie", id: `${caso}-${id}`, caso, planta, q: [0, 0, -q], ...en } as CargaFisica;
};
const lin = (v: Viga[], q: number): CargaFisica[] => v.map((x) => ({ tipo: "viga", id: `CM-${x.id}`, caso: "CM", viga: x.id, ejes: "global", q: [0, 0, -q] }));
const esBorde = (v: Viga, x0: number, y0: number, x1: number, y1: number): boolean => {
  const [a, b] = v.puntos as [Vec2, Vec2];
  return (a[0] === b[0] && (a[0] === x0 || a[0] === x1)) || (a[1] === b[1] && (a[1] === y0 || a[1] === y1));
};

/** Un paño de viguetas según Y por recuadro, como se introducen en CYPECAD. */
const recuadros = (planta: string, xs: number[], ys: number[]): PanoUnidireccional[] =>
  ys.slice(1).flatMap((y1, j) =>
    xs.slice(1).map((x1, i) => ({ id: `U-${planta}-${j * (xs.length - 1) + i + 1}`, planta, contorno: R(xs[i]!, ys[j]!, x1, y1), direccion: 90, intereje: 0.7, seccion: "VT-70" })),
  );

type Proyecto = { nombre: string; modelo: ModeloFisico; obra?: unknown; armado?: unknown };
const OBRA = {
  uso: "A",
  materiales: { forjados: H, pilares: H, muros: H, zapatas: H },
  armado: { fyk: 500, recubrimiento: 30, recubrimientoZapatas: 50 },
  terreno: { tensionAdmisible: 200, pesoEspecifico: 18, rozamiento: 0.5, tierras: 0 },
};

// ── 02 Edificio de pórticos: cinco forjados de viguetas, vanos distintos, pilares circulares ──
function porticos(): Proyecto {
  const xs = [0, 5, 11.5, 16];
  const ys = [0, 5.5, 10.5];
  const pl = ["F5", "F4", "F3", "F2", "F1"];
  const plantas: Planta[] = [...pl.map((id, k) => ({ id, nombre: `Forjado ${5 - k}`, altura: k === 0 ? null : 3 })), { id: "CIM", nombre: "Cimentación", altura: 4 }];
  const pilares = rejilla(xs, ys, (_x, _y, i, j) => {
    const interior = j === 1 && (i === 1 || i === 2);
    return interior
      ? { desde: "CIM", hasta: "F5", seccion: "D50", tramos: ["F3", "F4", "F5"].map((planta) => ({ planta, seccion: "D40" })) }
      : { desde: "CIM", hasta: "F5", seccion: "P40x40", tramos: ["F3", "F4", "F5"].map((planta) => ({ planta, seccion: "P30x30" })) };
  });
  const v: Viga[] = [];
  const panos: PanoUnidireccional[] = [];
  const cargas: CargaFisica[] = [];
  for (const p of pl) {
    const vp = vigas(p, [...ys.map((y): [string, Vec2[]] => ["V30x50", fila(xs, y)]), ...xs.map((x): [string, Vec2[]] => ["V30x40", columna(x, ys)])]);
    v.push(...vp);
    const rp = recuadros(p, xs, ys);
    panos.push(...rp);
    cargas.push(...rp.flatMap((u) => [sup("CM", p, { pano: u.id }, 2), sup("Qa", p, { pano: u.id }, p === "F5" ? 1 : 2)]));
    cargas.push(...lin(vp.filter((x) => esBorde(x, 0, 0, 16, 10.5)), p === "F5" ? 3 : 7));
  }
  return {
    nombre: "02 Edificio de pórticos con forjado de viguetas",
    modelo: {
      plantas, materiales: [{ id: H, tipo: "hormigon", fck: 25 }],
      secciones: [rect("P40x40", 0.4, 0.4), rect("P30x30", 0.3, 0.3), { id: "D50", material: H, forma: "circular", D: 0.5 }, { id: "D40", material: H, forma: "circular", D: 0.4 }, rect("V30x50", 0.3, 0.5), rect("V30x40", 0.3, 0.4), VT],
      pilares, vigas: v, panos, casos: [PP, CM, QA], cargas, acciones: { viento: VIENTO, sismo: SISMO },
    },
    obra: OBRA,
    armado: { zapatas: { P1: { linderos: ["-x"], centradoras: ["P2"] }, P5: { linderos: ["-x"], centradoras: ["P6"] }, P9: { linderos: ["-x"], centradoras: ["P10"] } } },
  };
}

// ── 03 Losa maciza: hueco junto a un pilar, punzonamiento ──
function maciza(): Proyecto {
  const xs = [0, 6, 11];
  const ys = [0, 5, 10.5];
  const pl = ["F2", "F1"];
  const v: Viga[] = [];
  const losas: Losa[] = [];
  const cargas: CargaFisica[] = [];
  for (const p of pl) {
    const vp = vigas(p, [["V40x25", fila(xs, 0)], ["V40x25", fila(xs, 10.5)], ["V40x25", columna(0, ys)], ["V40x25", columna(11, ys)]]);
    v.push(...vp);
    losas.push({ id: `L-${p}`, planta: p, contorno: R(-0.2, -0.2, 11.2, 10.7), huecos: [R(6.5, 5.5, 7.7, 7.9)], espesor: 0.25, material: H });
    cargas.push(sup("CM", p, { losa: `L-${p}` }, 2), sup("Qa", p, { losa: `L-${p}` }, 2), ...lin(vp, 7));
  }
  return {
    nombre: "03 Losa maciza con hueco junto a un pilar",
    modelo: {
      plantas: [{ id: "F2", nombre: "Forjado 2", altura: null }, { id: "F1", nombre: "Forjado 1", altura: 3 }, { id: "CIM", nombre: "Cimentación", altura: 3 }],
      materiales: [{ id: H, tipo: "hormigon", fck: 25 }],
      secciones: [rect("P40x40", 0.4, 0.4), rect("V40x25", 0.4, 0.25)],
      pilares: rejilla(xs, ys, () => ({ desde: "CIM", hasta: "F2", seccion: "P40x40" })),
      vigas: v, losas, casos: [PP, CM, QA], cargas,
    },
    obra: OBRA,
  };
}

// ── 05 Sótano y núcleo ──
function sotano(): Proyecto {
  const xs = [0, 5, 10, 15];
  const ys = [0, 5.5, 11];
  const pl = ["F2", "F1", "PB"];
  const nucleo = R(6.25, 7, 8.75, 9.5);
  const v: Viga[] = [];
  const losas: Losa[] = [];
  const cargas: CargaFisica[] = [];
  for (const p of pl) {
    if (p !== "PB") {
      const vp = vigas(p, [["V30x40", fila(xs, 0)], ["V30x40", fila(xs, 11)], ["V30x40", columna(0, ys)], ["V30x40", columna(15, ys)]]);
      v.push(...vp);
      cargas.push(...lin(vp, p === "F2" ? 3 : 7));
    } else cargas.push({ tipo: "lineal", id: "CM-PB-borde", caso: "CM", planta: "PB", puntos: [...R(0, 0, 15, 11), [0, 0]], q: [0, 0, -7] });
    losas.push({ id: `L-${p}`, planta: p, contorno: p === "PB" ? R(0, 0, 15, 11) : R(-0.15, -0.15, 15.15, 11.15), huecos: [nucleo], espesor: 0.25, material: H });
    cargas.push(sup("CM", p, { losa: `L-${p}` }, 2), sup("Qa", p, { losa: `L-${p}` }, p === "F2" ? 1 : 2));
  }
  const lados: [string, Vec2, Vec2][] = [["M1", [0, 0], [15, 0]], ["M2", [15, 0], [15, 11]], ["M3", [15, 11], [0, 11]], ["M4", [0, 11], [0, 0]]];
  // K0 = 1 − sen 30° = 0,5; p = K0·(5 + 18·z)
  for (const [id] of lados) cargas.push({ tipo: "empuje", id: `ET-${id}`, caso: "ET", muro: id, lado: "derecho", z0: 0, z1: 3, p0: 29.5, p1: 2.5 });
  return {
    nombre: "05 Sótano y núcleo",
    modelo: {
      plantas: [{ id: "F2", nombre: "Planta 2", altura: null }, { id: "F1", nombre: "Planta 1", altura: 3.2 }, { id: "PB", nombre: "Planta baja", altura: 3.2 }, { id: "CIM", nombre: "Cimentación", altura: 3 }],
      materiales: [{ id: H, tipo: "hormigon", fck: 25 }],
      secciones: [rect("P30x30", 0.3, 0.3), rect("P40x40", 0.4, 0.4), rect("V30x40", 0.3, 0.4)],
      pilares: rejilla(xs, ys, (_x, _y, i, j) => (j === 1 && (i === 1 || i === 2) ? { desde: "CIM", hasta: "F2", seccion: "P40x40" } : { desde: "PB", hasta: "F2", seccion: "P30x30", base: "ninguno" })),
      vigas: v, losas,
      muros: [
        ...lados.map(([id, a, b]) => ({ id, nombre: `Muro de sótano ${id}`, puntos: [a, b], desde: "CIM", hasta: "PB", espesor: 0.3, material: H })),
        // Puertas de 1,00 × 2,10 en el lado de abajo (y = 7), centradas, una por planta
        { id: "NUC", nombre: "Núcleo", puntos: [...nucleo, nucleo[0]!], desde: "CIM", hasta: "F2", espesor: 0.25, material: H, huecos: [0, 3, 6.2].map((z) => ({ desde: 0.75, hasta: 1.75, z0: z, z1: z + 2.1 })) },
      ],
      casos: [PP, CM, { id: "ET", nombre: "Empuje del terreno", accion: { tipo: "G" } }, QA],
      cargas, acciones: { viento: { ...VIENTO, rasante: 3 }, sismo: SISMO },
    },
    obra: OBRA,
    armado: { zapatasCorridas: { M4: { lindero: "derecha" } } },
  };
}

// ── 06 Losa de cimentación ──
function losaCimentacion(balasto: number): Proyecto {
  const xs = [0, 5.5, 11];
  const pl = ["F3", "F2", "F1"];
  const v: Viga[] = [];
  const losas: Losa[] = [];
  const cargas: CargaFisica[] = [];
  for (const p of pl) {
    const vp = vigas(p, [["V40x40", fila(xs, 0)], ["V40x40", columna(0, [0, 5.5, 11])], ["V40x40", columna(11, [0, 5.5, 11])]]);
    v.push(...vp);
    losas.push({ id: `L-${p}`, planta: p, contorno: R(-0.2, -0.2, 11.2, 11), espesor: 0.25, material: H });
    cargas.push(sup("CM", p, { losa: `L-${p}` }, 2), sup("Qa", p, { losa: `L-${p}` }, p === "F3" ? 1 : 2), ...lin(vp, p === "F3" ? 3 : 7));
  }
  losas.push({ id: "LC", nombre: "Losa de cimentación", planta: "CIM", contorno: R(-0.5, -0.5, 11.5, 11.5), espesor: 0.6, material: H, cimentacion: { balasto, tensionAdmisible: 150 } });
  cargas.push(sup("CM", "CIM", { losa: "LC" }, 2), sup("Qa", "CIM", { losa: "LC" }, 2));
  return {
    nombre: `06 Losa de cimentación, balasto ${balasto / 1000} MN/m³`,
    modelo: {
      plantas: [...pl.map((id, k) => ({ id, nombre: `Forjado ${3 - k}`, altura: k === 0 ? null : 3 })), { id: "CIM", nombre: "Cimentación", altura: 3 }],
      materiales: [{ id: H, tipo: "hormigon", fck: 25 }],
      secciones: [rect("P40x40", 0.4, 0.4), rect("V40x40", 0.4, 0.4)],
      pilares: rejilla(xs, [0, 5.5], () => ({ desde: "CIM", hasta: "F3", seccion: "P40x40" })),
      vigas: v, losas,
      muros: [{ id: "M1", nombre: "Muro", puntos: [[-0.2, 11], [11.2, 11]], desde: "CIM", hasta: "F3", espesor: 0.25, material: H }],
      casos: [PP, CM, QA], cargas, acciones: { viento: VIENTO },
    },
    obra: OBRA,
  };
}

// ── 07 Pilares girados con punto fijo (sobre el segundo ejemplo) ──
function girados(): Proyecto {
  const m = structuredClone(ejemplo11("pf").modelo) as { -readonly [K in keyof ModeloFisico]: ModeloFisico[K] };
  m.secciones = [...m.secciones, rect("P50x30", 0.3, 0.5), rect("P40x30", 0.3, 0.4)];
  const sec = { seccion: "P50x30", tramos: [{ planta: "F2", seccion: "P40x30" }, { planta: "F3", seccion: "P30x30" }] };
  m.pilares = m.pilares!.map((p) =>
    p.id === "P5" ? { ...p, ...sec, giro: 30, fijo: "esquina-inferior-izquierda" } : p.id === "P2" ? { ...p, ...sec, giro: 90, fijo: "mitad-izquierda" } : p,
  );
  m.acciones = { viento: VIENTO };
  return { nombre: "07 Pilares girados con punto fijo", modelo: m as ModeloFisico, obra: OBRA };
}

// ── 08 Desniveles de paño ──
function desniveles(pergola: boolean): Proyecto {
  const t = [0, 5, 10];
  const losas: Losa[] = [
    { id: "L1", nombre: "Interior", planta: "F1", contorno: [[-0.15, -0.15], [5, -0.15], [5, 10.15], [-0.15, 10.15]], espesor: 0.3, material: H },
    { id: "L2", nombre: "Terraza", planta: "F1", contorno: [[5, -0.15], [10.15, -0.15], [10.15, 5], [5, 5]], espesor: 0.2, material: H, desnivel: -0.25 },
    { id: "L3", nombre: "Enrasada por abajo", planta: "F1", contorno: [[5, 5], [10.15, 5], [10.15, 10.15], [5, 10.15]], espesor: 0.2, material: H, desnivel: -0.1 },
    { id: "L4", nombre: "Cubierta", planta: "F2", contorno: R(-0.15, -0.15, 10.15, 10.15), espesor: 0.25, material: H },
  ];
  const v1 = vigas("F1", [["V30x50", fila(t, 0)], ["V30x50", fila(t, 10)], ["V30x50", columna(0, t)], ["V30x50", columna(10, t)], ["V30x60", columna(5, [0, 5])], ["V30x30", columna(5, [5, 10])], ["V30x50", [[5, 5], [10, 5]]]]);
  const v2 = vigas("F2", [["V30x50", fila(t, 0)], ["V30x50", fila(t, 10)], ["V30x50", columna(0, t)], ["V30x50", columna(10, t)]]);
  const v3 = pergola ? vigas("PER", [["V25x40", [[0, 0], [5, 0]]], ["V25x40", [[0, 5], [5, 5]]], ["V25x40", [[0, 0], [0, 5]]], ["V25x40", [[5, 0], [5, 5]]]]) : [];
  const arriba = pergola ? new Set(["P1", "P2", "P4", "P5"]) : new Set<string>();
  const plantas: Planta[] = [...(pergola ? [{ id: "PER", nombre: "Pérgola", altura: null }] : []), { id: "F2", nombre: "Forjado 2", altura: pergola ? 2.5 : null }, { id: "F1", nombre: "Forjado 1", altura: 3 }, { id: "CIM", nombre: "Cimentación", altura: 3 }];
  return {
    nombre: `08 Desniveles de paño${pergola ? ", con pérgola" : ""}`,
    modelo: {
      plantas, materiales: [{ id: H, tipo: "hormigon", fck: 25 }],
      secciones: [rect("P30x30", 0.3, 0.3), rect("V30x50", 0.3, 0.5), rect("V30x60", 0.3, 0.6), rect("V30x30", 0.3, 0.3), rect("V25x40", 0.25, 0.4)],
      pilares: rejilla(t, t, (_x, _y, _i, _j, id) => ({ desde: "CIM", hasta: arriba.has(id) ? "PER" : "F2", seccion: "P30x30" })),
      vigas: [...v1, ...v2, ...v3], losas, casos: [PP, CM, QA],
      cargas: losas.flatMap((l) => [sup("CM", l.planta, { losa: l.id }, 2), sup("Qa", l.planta, { losa: l.id }, l.id === "L4" ? 1 : 2)]),
      acciones: { viento: VIENTO },
    },
    obra: OBRA,
  };
}

// ── 09 Cubierta a dos aguas, de losa (a) o de viguetas (b) ──
function cubierta(viguetas: boolean): Proyecto {
  const t = [0, 5, 10];
  const NI: CasoFisico = { id: "N", nombre: "Nieve", accion: { tipo: "S", psi: "nieve-hasta-1000" } };
  const plano = (y: number) => [{ x: 0, y: 5 }, { x: 0, y, dz: -1.5 }] as unknown as Losa["plano"];
  const s = viguetas ? 0 : 0.15;
  const c1: Vec2[] = [[-s, viguetas ? 0 : -s], [10 + s, viguetas ? 0 : -s], [10 + s, 5], [-s, 5]];
  const c2: Vec2[] = [[-s, 5], [10 + s, 5], [10 + s, 10 + s], [-s, 10 + s]];
  const v = vigas("CUB", [...t.map((y): [string, Vec2[]] => ["V30x40", fila(t, y)]), ...t.filter((x) => viguetas || x !== 5).map((x): [string, Vec2[]] => ["V30x40", columna(x, t)])]);
  const ids = viguetas ? ["FA-S1", "FA-S2", "FA-N1", "FA-N2"] : ["FA-S", "FA-N"];
  return {
    nombre: `09 Cubierta a dos aguas de ${viguetas ? "viguetas" : "losa maciza"}`,
    modelo: {
      plantas: [{ id: "CUB", nombre: "Cubierta", tipo: "cubierta", altura: null, diafragma: "ninguno" }, { id: "CIM", nombre: "Cimentación", altura: 4.5 }],
      materiales: [{ id: H, tipo: "hormigon", fck: 25 }],
      secciones: [rect("P30x30", 0.3, 0.3), rect("V30x40", 0.3, 0.4), ...(viguetas ? [VT] : [])],
      pilares: rejilla(t, t, () => ({ desde: "CIM", hasta: "CUB", seccion: "P30x30" })),
      vigas: v,
      ...(viguetas
        ? { panos: recuadros("CUB", t, t).map((u, k) => ({ ...u, id: ids[k]!, plano: plano(k > 1 ? 10 : 0) })) }
        : { losas: [c1, c2].map((contorno, k) => ({ id: ids[k]!, planta: "CUB", contorno, espesor: 0.2, material: H, plano: plano(k ? 10 : 0) })) }),
      casos: [PP, CM, QA, NI],
      cargas: ids.flatMap((id) => {
        const en = viguetas ? { pano: id } : { losa: id };
        return [sup("CM", "CUB", en, 1.5), sup("Qa", "CUB", en, 1), sup("N", "CUB", en, 0.5)];
      }),
    } as ModeloFisico,
    obra: OBRA,
  };
}

// ── 10 Rampa entre dos niveles ──
function rampa(): Proyecto {
  const ys = [0, 4];
  const v1 = vigas("F1", [["V30x50", fila([0, 5], 0)], ["V30x50", fila([0, 5], 4)], ["V30x50", columna(0, ys)], ["V30x50", columna(5, ys)]]);
  const v2 = vigas("F2", [["V30x50", fila([12.5, 17.5], 0)], ["V30x50", fila([12.5, 17.5], 4)], ["V30x50", columna(12.5, ys)], ["V30x50", columna(17.5, ys)]]);
  const losas: Losa[] = [
    { id: "L1", nombre: "Nivel bajo", planta: "F1", contorno: R(0, 0, 5, 4), espesor: 0.25, material: H },
    { id: "L2", nombre: "Nivel alto", planta: "F2", contorno: R(12.5, 0, 17.5, 4), espesor: 0.25, material: H },
    { id: "RA", nombre: "Rampa", planta: "F2", contorno: R(5, 0, 12.5, 4), espesor: 0.25, material: H, plano: [{ x: 12.5, y: 0 }, { x: 5, y: 0, planta: "F1" }] },
  ];
  return {
    nombre: "10 Rampa entre dos niveles",
    modelo: {
      plantas: [{ id: "F2", nombre: "Nivel alto", altura: null, diafragma: "ninguno" }, { id: "F1", nombre: "Nivel bajo", altura: 1.5, diafragma: "ninguno" }, { id: "CIM", nombre: "Cimentación", altura: 3 }],
      materiales: [{ id: H, tipo: "hormigon", fck: 25 }], secciones: [rect("P30x30", 0.3, 0.3), rect("V30x50", 0.3, 0.5)],
      pilares: rejilla([0, 5, 12.5, 17.5], ys, (_x, _y, i) => ({ desde: "CIM", hasta: i < 2 ? "F1" : "F2", seccion: "P30x30" })),
      vigas: [...v1, ...v2], losas, casos: [PP, CM, QA], cargas: losas.flatMap((l) => [sup("CM", l.planta, { losa: l.id }, 2), sup("Qa", l.planta, { losa: l.id }, 2)]),
    },
    obra: OBRA,
  };
}

// ── 11 Pórticos de acero ──
function acero(): Proyecto {
  const xs = [0, 6, 12];
  const ys = [0, 5, 10];
  const perfil = (id: string): Seccion => ({ id, material: "S275", forma: "I", perfil: PERFILES.find((x) => x.id === id)!.perfil });
  const pl = ["F2", "F1"];
  const v: Viga[] = [];
  const panos: PanoUnidireccional[] = [];
  const cargas: CargaFisica[] = [];
  for (const p of pl) {
    const vp = vigas(p, [...ys.map((y): [string, Vec2[]] => ["IPE400", fila(xs, y)]), ...xs.map((x): [string, Vec2[]] => ["IPE270", columna(x, ys)])]);
    v.push(...vp);
    const rp = recuadros(p, xs, ys);
    panos.push(...rp);
    cargas.push(...rp.flatMap((u) => [sup("CM", p, { pano: u.id }, 2), sup("Qa", p, { pano: u.id }, p === "F2" ? 1 : 2)]));
  }
  return {
    nombre: "11 Pórticos de acero",
    modelo: {
      plantas: [{ id: "F2", nombre: "Forjado 2", altura: null }, { id: "F1", nombre: "Forjado 1", altura: 3.5 }, { id: "CIM", nombre: "Cimentación", altura: 3.5 }],
      materiales: [{ id: "S275", tipo: "acero" }, { id: H, tipo: "hormigon", fck: 25 }],
      secciones: [perfil("HEB200"), perfil("IPE400"), perfil("IPE270"), VT],
      pilares: rejilla(xs, ys, () => ({ desde: "CIM", hasta: "F2", seccion: "HEB200" })),
      vigas: v, panos, casos: [PP, CM, QA], cargas, acciones: { viento: VIENTO },
    },
    obra: OBRA,
  };
}

// ── 01 Reticular de 2 × 2 vanos (sobre el primer ejemplo) ──
function reticular(segundoOrden: 1 | 2 | null): Proyecto {
  const m = structuredClone(ejemplo11("cype").modelo) as { acciones: { viento: { fachadas?: unknown } } } & ModeloFisico;
  delete m.acciones.viento.fachadas; // el ancho de banda, el del edificio (12,40 m)
  // Pilares de 40 y vigas planas de 40 × 30, con la losa hasta su cara: con los de 30 del ejemplo 11 el
  // punzonamiento no cumplía con ninguna armadura, y aquí se compara armado contra armado
  const t = JSON.parse(JSON.stringify(m).replaceAll("P30x30", "P40x40").replaceAll("V30x30", "V40x30")) as { -readonly [K in keyof ModeloFisico]: ModeloFisico[K] };
  t.secciones = [rect("P40x40", 0.4, 0.4), rect("V40x30", 0.4, 0.3)];
  t.losas = t.losas!.map((l) => ({ ...l, contorno: R(-0.2, -0.2, 12.2, 12.2) }));
  Object.assign(m, t);
  const acc = m.acciones as unknown as Record<string, unknown>;
  if (segundoOrden === null) delete acc.sismo;
  acc.segundoOrden = segundoOrden === null ? { amplificar: false } : { multiplicadorDesplazamientos: segundoOrden };
  return { nombre: "01 Reticular de 2 × 2 vanos", modelo: m, obra: OBRA };
}

export const MODELOS: Record<string, () => Proyecto> = {
  // La variante a no lleva sismo (armado contra armado); la b y la c, sismo y segundo orden (m = 1 y 2)
  "01a": () => reticular(null),
  "01b": () => reticular(1),
  "01c": () => reticular(2),
  "02": porticos,
  "03": maciza,
  "05": sotano,
  "06a": () => losaCimentacion(30000),
  "06b": () => losaCimentacion(100000),
  "07": girados,
  "08a": () => desniveles(false),
  "08b": () => desniveles(true),
  "09a": () => cubierta(false),
  "09b": () => cubierta(true),
  "10": rampa,
  "11": acero,
};

if (import.meta.main) {
  const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(MODELOS);
  for (const id of ids) {
    const dir = join(AQUI, ".datos", id);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "proyecto.json"), JSON.stringify({ esquema: "concreta-fem/proyecto@1", ...MODELOS[id]!() }, null, 2) + "\n");
    console.log(join(dir, "proyecto.json"));
  }
}
