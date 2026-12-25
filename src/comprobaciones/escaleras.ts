/**
 * Fase ES2 (`docs/fem3d/escaleras.md` §11): comprobar y armar las escaleras de hormigón, con sus esfuerzos de
 * viga quebrada (`src/compilador/escaleras.ts`). Un armado por escalera, el mismo en todas sus plantas.
 *
 * **La losa,** con la comprobación de las losas macizas (`comprobar/losas.ts`): flexión, cuantía mínima,
 * fisuración, cortante sin cercos y que quepan sus capas. Los tramos son su dirección X y, si el rellano apoya en
 * sus lados, el rellano a través es la Y. Además:
 *  - arriba, un cuarto del momento del vano donde apoya en los forjados, que se hormigonan con ella (CE Anejo 19
 *    §9.3.1.2(2)), y, donde el rellano la sujeta sin que la viga lo vea (en la L, en la C y entre lados), el momento de un
 *    tramo empotrado en él, q·R²/8 (en C, el de en medio, en sus dos rellanos), que cubre lo medido con la malla (`validacion/es/formas.ts`);
 *  - el reparto, al menos la quinta parte de la principal (§9.3.1.1(2));
 *  - la flecha, con la sección fisurada, como la de las vigas;
 *  - lo que tiraría si los forjados la sujetasen (ES-c): la escalera desliza en el cálculo, y en la obra puede no
 *    hacerlo. Entonces el momento baja y aparece un tiro, y los dos tienen que caber en las mismas barras.
 *
 * **El murete** de fábrica, con el DB SE-F y las fórmulas de los muros de carga (`cteFabricaCalculo.ts`): de rellano
 * a rellano, con la carga del rellano por un solo lado (a t/4 del eje) y lo de encima centrado.
 *
 * **La viga del rellano** entre dos pilares, biapoyada, con la comprobación de las vigas.
 *
 * **Con el sismo,** si va unida a los forjados, lo que se lleva de la fuerza del edificio (ES4, `escalerasSismo.ts`).
 *
 * **Lo que no se comprueba sale en `pendientes`** y la escalera no cumple: un murete de hormigón y, con el sismo,
 * una escalera que no desliza, que se ha pedido en su cálculo y no ha podido entrar. Si no se ha pedido, un aviso. El arranque en el terreno y el fuego, como avisos.
 */
import { conjuntoCombinaciones } from "../agente/combinaciones.ts";
import type { Consultas, Respuesta } from "../compilador/consultas.ts";
import { AVISO_SIN_SISMO, empotradoEnQuiebro, escalerasPedidas, haySismo, tiroSujeta, type EscaleraCalculada, type MureteEscalera } from "../compilador/escaleras.ts";
import type { Escalera, Material, Seccion, Vec2 } from "../compilador/fisico.ts";
import { esLigera } from "../compilador/plantaEscalera.ts";
import { materialElastico } from "../compilador/secciones.ts";
import { estacionesViga, cortante, flechasUnidad, momento, type VigaQuebrada } from "../compilador/vigaQuebrada.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import { fkFabrica } from "../normas/cteFabrica.ts";
import {
  compresionFabrica,
  ESBELTEZ_MAXIMA_FABRICA,
  ESPESOR_MINIMO_FABRICA,
  EXCENTRICIDAD_CAPACIDAD,
  excentricidadEjecucion,
  excentricidadFabrica,
  excentricidadMedia,
  factorFabrica,
  fdFabrica,
  fluenciaFabrica,
  gammaFabrica,
} from "../normas/cteFabricaCalculo.ts";
import { armadoViga, DATOS_ARMADO, textoArmadoEscalera, type ArmadoEscalera, type ArmadoVanoViga, type BarrasCada, type DatosArmado } from "./armado.ts";
import { proponerVano } from "./armar/vigas.ts";
import { estadoCapas } from "./capas.ts";
import { armadoLosa, comprobarLosa } from "./comprobar/losas.ts";
import { comprobarVano, FLECHA_TOTAL, flechaConFactor, type FilaViga } from "./comprobar/vigas.ts";
import { areaCada } from "./comprobar/chapas.ts";
import { crackedDeflectionFactor } from "./concreta/lib/calculations/crackedDeflection.ts";
import type { CheckRow, CheckStatus } from "./concreta/lib/calculations/types.ts";
import type { Quantity } from "./concreta/lib/units/types.ts";
import { rcElasticModulusMPa } from "./concreta/lib/frame-core/sections.ts";
import type { DemandasLosa, EstacionLosa } from "./demandas/losas.ts";
import { SITUACIONES_ELU } from "./demandas/pilares.ts";
import { FRACCIONES_ZONAS, ZONAS, type DemandasVano, type DemandasViga, type DemandasZona, type ExtremoViga, type FlechaVano } from "./demandas/vigas.ts";
import { FABRICA_DEFECTO, type FabricaObra } from "./fabrica/datos.ts";
import { GRUESOS_FABRICA, type OrigenFabrica } from "./fabrica/comprobar.ts";
import type { PiezaFabrica } from "../normas/cteFabrica.ts";
import { filasSismoEscalera, sismoDeEscalera, type SismoEscalera } from "./escalerasSismo.ts";
import { apuntar, origenDe } from "./origenFila.ts";
import { conMarcas, esFija, motivoConFijas } from "./fijas.ts";

/** La parte del momento del vano que se pide arriba en los apoyos en los forjados (CE Anejo 19 §9.3.1.2(2)). */
export const MOMENTO_APOYO_EXTREMO = 0.25;
/** El reparto, respecto a la principal (CE Anejo 19 §9.3.1.1(2)). */
export const CUANTIA_REPARTO = 0.2;
/** Lo que sube el momento de un tramo de forjado a rellano, sujeto en los dos, frente a q·R²/8 (medido: 1,11). */
export const MOMENTO_SUJETA = 1.15;

export type GrupoEscalera = "inferior" | "superior" | "reparto" | "rellano" | "viga" | "murete" | "seccion";

export interface FilaEscalera {
  /** `losa/…`, `murete/…` o `viga/…`. */
  id: string;
  descripcion: string;
  articulo: string;
  /** null si falla sin cociente. */
  aprovechamiento: number | null;
  estado: CheckStatus;
  valor?: string;
  limite?: string;
  /** La planta a la que sube y la franja («1», «2», «rellano») donde es mayor, y dónde, m desde su principio. */
  planta?: string;
  franja?: string;
  x?: number;
  comb?: string;
  grupo: GrupoEscalera;
}

/** JU5: con qué se ha sacado una fila (`justificar/escaleras.ts`); las del murete, con el de los muros de fábrica. mm. */
export type OrigenEscalera =
  | { que: "losa"; D: DemandasLosa; a: ReturnType<typeof armadoLosa>; n: number }
  | { que: "reparto"; inferior: BarrasCada; reparto: BarrasCada }
  | { que: "separacion"; s: number; h: number }
  | { que: "sujeta"; m: number; tiro: number; inferior: BarrasCada; superior: BarrasCada; h: number; recubrimiento: number; fyk: number }
  | { que: "flecha"; f: FlechaVano; r: ReturnType<typeof flechaConFactor>; activa: boolean; den: number; h: number; fck: number; barras: BarrasCada; d: number; phiEf: number }
  | { que: "viga"; d: DemandasViga; v: DemandasVano; a: ReturnType<typeof armadoViga>; f: FilaViga };

export interface EscaleraComprobada {
  escalera: string;
  desde: string;
  hasta: string;
  /** `no-aplica`: una ligera, de madera o metálica (`docs/fem3d/escaleras.md` §17). */
  origen: "proyecto" | "propuesto" | "sin-armado" | "no-aplica";
  armado?: ArmadoEscalera;
  texto?: string;
  cumple: boolean;
  aprovechamiento: number | null;
  manda?: FilaEscalera;
  pendientes: { motivo: string }[];
  /** Lo que ha puesto el usuario y se queda corto. */
  aviso?: string;
  filas?: FilaEscalera[];
}

export interface ComprobacionEscaleras {
  escaleras: EscaleraComprobada[];
  resumen: { escaleras: number; cumplen: number; noCumplen: number; sinArmado: number; pendientes: number; /** Las ligeras: ni cumplen ni no cumplen. */ noSeComprueban?: number };
}

export interface OpcionesEscaleras {
  ids?: readonly string[];
  proponer?: boolean;
  soloSinArmado?: boolean;
  filas?: boolean;
  /** El control y la ejecución de la fábrica de la obra (`obra.fabrica`). */
  fabrica?: FabricaObra;
  /** Se pide alguna resistencia al fuego a la estructura. */
  incendio?: boolean;
}

export interface Combinacion {
  nombre: string;
  /** Los factores del peso propio, de las cargas muertas y del uso. */
  f: [number, number, number];
  extraordinaria: boolean;
}

/** Lo que se le pide a la losa y al resto, sin su armado. */
export interface DemandasEscalera {
  escalera: EscaleraCalculada;
  material: Extract<Material, { tipo: "hormigon" }>;
  elu: Combinacion[];
  cp: Combinacion[];
  car: Combinacion[];
  losa: DemandasLosa;
  flechas: { planta: string; franja: string; flecha: FlechaVano }[];
  /** Si los forjados la sujetasen: el momento (kN·m/m) y el tiro en el plano de la losa (kN/m). */
  sujeta: { m: number; tiro: number; comb: string; planta: string } | null;
  /** ES4: lo del sismo, si va unida a los forjados y dentro del cálculo (`escalerasSismo.ts`). */
  sismo: SismoEscalera | null;
}

const suma = (f: readonly number[], v: readonly number[]) => v.reduce((s, y, i) => s + f[i]! * y, 0);
const CASOS = [0, 1, 2] as const;
const n1 = (x: number, d = 1) => x.toFixed(d).replace(".", ",");
const finito = (x: number) => (Number.isFinite(x) ? x : null);

function combinaciones(q: Consultas, e: EscaleraCalculada, situaciones: readonly string[]): Respuesta<Combinacion[]> {
  const c = conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: [...situaciones] as never });
  if (!c.valido) return c;
  const k = e.casos.map((id) => q.fisico.casos.findIndex((x) => x.id === id));
  const valor: Combinacion[] = [];
  const vistas = new Set<string>();
  c.valor.factores.forEach((f, i) => {
    const suyos = k.map((j) => f[j]!) as [number, number, number];
    const extraordinaria = c.valor.situaciones !== undefined && c.valor.situaciones[i] !== "ELU-PT";
    // Las que sólo se distinguen en el viento o el sismo le dan lo mismo
    const clave = `${suyos.join("|")}|${extraordinaria}`;
    if (vistas.has(clave)) return;
    vistas.add(clave);
    valor.push({ nombre: c.valor.nombres[i]!, f: suyos, extraordinaria });
  });
  return { valido: true, valor, diagnosticos: c.diagnosticos };
}

/** El mayor de unas combinaciones de un valor por caso. */
function mayorDe(cs: readonly Combinacion[], v: readonly number[], signo: 1 | -1 = 1): { v: number; comb: string } {
  let r = { v: 0, comb: "" };
  for (const c of cs) {
    const y = signo * suma(c.f, v);
    if (y > r.v) r = { v: y, comb: c.nombre };
  }
  return r;
}

export function demandasEscalera(q: Consultas, e: EscaleraCalculada): Respuesta<DemandasEscalera> {
  const [elu, cp, car] = [combinaciones(q, e, SITUACIONES_ELU), combinaciones(q, e, ["ELS-CP"]), combinaciones(q, e, ["ELS-C"])];
  if (!elu.valido) return elu;
  const E = e.escalera;
  const material = q.fisico.materiales.find((m) => m.id === E.material) as Extract<Material, { tipo: "hormigon" }>;
  const [cpl, carl] = [cp.valido ? cp.valor : [], car.valido ? car.valor : []];
  const estaciones: [EstacionLosa[], EstacionLosa[]] = [[], []];
  const flechas: DemandasEscalera["flechas"] = [];
  let sujeta: DemandasEscalera["sujeta"] = null;

  for (const p of e.pisos) {
    for (const f of p.franjas) {
      const v = f.viga;
      const nombre = `${p.arriba}:${f.id}`;
      const dir = f.id === "rellano" ? 1 : 0;
      const xs = estacionesViga(v, 0.05);
      const enCasos = (g: (caso: number) => number) => CASOS.map(g);
      const Ms = xs.map((x) => enCasos((k) => momento(v, k, x)));
      const maximo = Ms.reduce((m, M) => { const y = mayorDe(elu.valor, M); return y.v > m.v ? y : m; }, { v: 0, comb: "" });
      // Donde el tramo llega al rellano, sujeto por él
      const quiebro = empotradoEnQuiebro(E, f);
      const quiebros = quiebro?.xs ?? [];
      const empotrado = quiebro ? mayorDe(elu.valor, quiebro.m) : { v: 0, comb: "" };
      const enForjado = f.apoyos.filter((a) => a.tipo === "abajo" || a.tipo === "arriba" || a.tipo === "lado").map((a) => a.x);
      xs.forEach((x, i) => {
        const [inf, sup] = [mayorDe(elu.valor, Ms[i]!), mayorDe(elu.valor, Ms[i]!, -1)];
        const minimos = [
          ...(enForjado.some((a) => Math.abs(a - x) < 1e-6) ? [{ v: MOMENTO_APOYO_EXTREMO * maximo.v, comb: maximo.comb }] : []),
          ...(quiebros.some((y) => Math.abs(x - y) < 1e-6) ? [empotrado] : []),
        ];
        const arriba = minimos.reduce((a, b) => (b.v > a.v ? b : a), sup);
        const V = (["izquierda", "derecha"] as const).map((l) => enCasos((k) => cortante(v, k, x, l))).flatMap((y) => [mayorDe(elu.valor, y), mayorDe(elu.valor, y, -1)]).reduce((a, b) => (b.v > a.v ? b : a));
        estaciones[dir]!.push({
          franja: nombre, indice: i, s: x, tipo: "paso", a: x, b: x, t0: 0, t1: 1, enLosa: [0, v.largo], seccion: "maciza", ancho: 1,
          inferior: inf.v, combInferior: inf.comb, superior: arriba.v, combSuperior: arriba.comb,
          cortante: V.v, combCortante: V.comb, sinCortante: null,
          cpInferior: mayorDe(cpl, Ms[i]!).v, cpSuperior: mayorDe(cpl, Ms[i]!, -1).v, luz: v.largo,
        });
      });
      flechas.push(...flechasDe(v, elu.valor.length ? cpl : [], carl, material, E.canto).map((x) => ({ ...x, planta: p.arriba, franja: f.id })));
    }
    // Sujeta en los dos forjados: el tiro del tramo de arriba con el momento de un tramo de forjado a rellano
    const H = tiroSujeta(p);
    if (H.some((x) => x > 0)) {
      const t = p.franjas[0]!.viga.trozos[0]!;
      const R = Math.max(...p.escalera.tabicas.map((n) => (n - 1) * E.huella));
      for (const c of elu.valor) {
        const x = { m: (MOMENTO_SUJETA * suma(c.f, t.q) * R * R) / 8, tiro: (suma(c.f, H) * t.k) / E.ancho, comb: c.nombre, planta: p.arriba };
        if (!sujeta || x.m + x.tiro * E.canto > sujeta.m + sujeta.tiro * E.canto) sujeta = x;
      }
    }
  }
  const nada = { franjas: [], sinValor: 0 };
  const [X, Y]: [Vec2, Vec2] = [[1, 0], [0, 1]];
  return {
    valido: true,
    diagnosticos: elu.diagnosticos,
    valor: {
      escalera: e,
      material,
      elu: elu.valor,
      cp: cpl,
      car: carl,
      flechas,
      sujeta,
      sismo: sismoDeEscalera(q, e),
      losa: {
        losa: E.id, planta: E.hasta, espesor: E.canto, material, reticular: null, abacos: [], cimentacion: false,
        direcciones: [{ direccion: 1, d: X, n: Y, estaciones: estaciones[0], ...nada }, { direccion: 2, d: Y, n: [-1, 0], estaciones: estaciones[1], ...nada }],
        combinaciones: elu.valor.length, sinELS: !cpl.length,
      },
    },
  };
}

/** La flecha elástica de cada vano (y vuelo) de una franja: 1 m de losa de `h` metros. */
function flechasDe(v: VigaQuebrada, cp: readonly Combinacion[], car: readonly Combinacion[], material: { fck: number }, h: number, EI = (rcElasticModulusMPa(material.fck) * 1000 * h ** 3) / 12): { flecha: FlechaVano }[] {
  if (!cp.length || !car.length) return [];
  const xs = [0, ...v.apoyos, v.largo].filter((x, i, l) => i === 0 || x - l[i - 1]! > 1e-6);
  const r: { flecha: FlechaVano }[] = [];
  for (let i = 1; i < xs.length; i++) {
    const [a, b] = [xs[i - 1]!, xs[i]!];
    const [enA, enB] = [a, b].map((x) => v.apoyos.some((y) => Math.abs(y - x) < 1e-6));
    const voladizo = !enA ? ("inicio" as const) : !enB ? ("fin" as const) : null;
    const s = Array.from({ length: 21 }, (_, j) => a + ((b - a) * j) / 20);
    const porCaso = CASOS.map((k) => flechasUnidad(v, k, s).map((y) => y / EI));
    const M = CASOS.map((k) => s.map((x) => momento(v, k, x)));
    const una = (c: Combinacion) => ({ comb: c.nombre, relativa: s.map((_, j) => suma(c.f, porCaso.map((y) => y[j]!))), momento: Math.max(...s.map((_, j) => Math.abs(suma(c.f, M.map((y) => y[j]!))))) });
    const peso: Combinacion = { nombre: "peso propio", f: [1, 0, 0], extraordinaria: false };
    r.push({ flecha: { luz: voladizo ? 2 * (b - a) : b - a, voladizo, s, cuasipermanente: cp.map(una), caracteristica: car.map(una), pesoPropio: una(peso) } });
  }
  return r;
}

// ─── La losa ────────────────────────────────────────────────────────────────────────────────────

const GRUPO_LOSA: Record<string, GrupoEscalera> = { "base:x-inf": "inferior", "base:x-sup": "superior", "base:y-inf": "reparto", "base:y-sup": "reparto" };

const UNIDAD: Partial<Record<Quantity, string>> = { moment: "kN·m", force: "kN" };
/** El valor y el límite de una fila de los módulos, escritos. */
function cifras(f: CheckRow): { valor?: string; limite?: string } {
  const una = (texto: string | undefined, num: number | undefined, qty: Quantity | undefined) => texto ?? (num === undefined ? undefined : `${n1(num)} ${(qty && UNIDAD[qty]) ?? ""}`.trim());
  const [valor, limite] = [una(f.valueStr ?? f.value, f.valueNum, f.valueQty), una(f.limitStr ?? f.limit, f.limitNum, f.limitQty)];
  return { ...(valor !== undefined ? { valor } : {}), ...(limite !== undefined ? { limite } : {}) };
}

/** Las filas de la losa con un armado. */
export function comprobarLosaEscalera(d: DemandasEscalera, a: ArmadoEscalera, datos?: DatosArmado): { filas: FilaEscalera[]; pendientes: string[] } {
  const filas: FilaEscalera[] = [];
  /** JU5: con qué se ha sacado la última fila. */
  const apunta = (o: OrigenEscalera) => apuntar(filas[filas.length - 1]!, o);
  const base = (rellano: BarrasCada) => ({ "x-inf": a.inferior, "x-sup": a.superior, "y-inf": rellano, "y-sup": a.reparto });
  const conRellano = d.losa.direcciones[1].estaciones.length > 0;
  const obra = armadoLosa({ base: base(conRellano ? (a.rellano ?? a.reparto) : a.reparto) }, datos);
  const c = comprobarLosa(d.losa, obra);
  for (const [n, f] of c.filas.entries()) {
    const grupo = GRUPO_LOSA[f.grupo] ?? "seccion";
    const [planta, franja] = f.franja?.split(":") ?? [];
    const y = f.id.startsWith("y-inf") || f.id.startsWith("y/");
    filas.push({
      id: `losa/${f.id}`,
      descripcion: f.descripcion.replace(/ \(sin cercos; ρl de la cara (inferior|superior)\)/, ", sin cercos").replace("de la capa x-inf", "de abajo, a lo largo").replace("de la capa x-sup", "de arriba, a lo largo").replace(/de la capa y-(inf|sup)/, "del reparto"),
      articulo: f.articulo,
      aprovechamiento: finito(f.aprovechamiento),
      estado: f.estado,
      ...cifras(f.fila),
      ...(planta ? { planta } : {}),
      ...(franja ? { franja } : {}),
      ...(f.s !== undefined ? { x: f.s } : {}),
      ...(f.comb ? { comb: f.comb } : {}),
      grupo: conRellano && y && grupo === "reparto" ? "rellano" : grupo,
    } as FilaEscalera);
    apunta({ que: "losa", D: d.losa, a: obra, n });
  }
  const h = 1000 * d.losa.espesor;
  const pide = CUANTIA_REPARTO * areaCada(a.inferior);
  const regla = (id: string, grupo: GrupoEscalera, descripcion: string, u: number, valor: string, limite: string, articulo: string) => filas.push({ id, descripcion, articulo, aprovechamiento: u, estado: estadoCapas(u), valor, limite, grupo });
  regla("losa/reparto", "reparto", "Reparto: la quinta parte de la armadura principal", pide / areaCada(a.reparto), `${Math.round(areaCada(a.reparto))} mm²/m`, `≥ ${Math.round(pide)} mm²/m`, "CE Anejo 19 §9.3.1.1(2)");
  apunta({ que: "reparto", inferior: a.inferior, reparto: a.reparto });
  const sr = Math.min(3.5 * h, 450);
  regla("losa/reparto-separacion", "reparto", "Reparto: separación entre barras", a.reparto.separacion / sr, `${a.reparto.separacion} mm`, `≤ ${Math.round(sr)} mm`, "CE Anejo 19 §9.3.1.1(3)");
  apunta({ que: "separacion", s: a.reparto.separacion, h });

  const rec = obra.recubrimiento;
  const util = (b: BarrasCada) => h - rec - b.diametro / 2;
  // Sujeta en los forjados: el tiro, en el plano medio, con su momento, contra lo que resiste la de abajo
  if (d.sujeta) {
    const { m, tiro } = d.sujeta;
    const [As, z] = [areaCada(a.inferior), 0.9 * util(a.inferior)];
    const fyd = obra.fyk / 1.15;
    const [M, N, dInf, dSup] = [1e6 * m, 1000 * tiro, util(a.inferior), h - util(a.superior)];
    // Con el tiro cerca del plano medio tiran las dos caras; si no, arriba hay hormigón comprimido
    const F = M <= N * (dInf - h / 2) ? (M + N * (h / 2 - dSup)) / (dInf - dSup) : (M + N * (h / 2 - dInf + z)) / z;
    const u = Math.max(F / (As * fyd), (1000 * tiro) / ((As + areaCada(a.superior)) * fyd));
    filas.push({ id: "losa/sujeta", descripcion: "Si los forjados la sujetan: el tiro del tramo con su momento, en las barras de abajo", articulo: "CE Anejo 19 §6.1", aprovechamiento: u, estado: estadoCapas(u), valor: `N = ${n1(tiro)} kN/m, M = ${n1(m)} kN·m/m`, limite: `${n1((As * fyd) / 1000, 0)} kN/m`, planta: d.sujeta.planta, comb: d.sujeta.comb, grupo: "inferior" });
    apunta({ que: "sujeta", m, tiro, inferior: a.inferior, superior: a.superior, h, recubrimiento: rec, fyk: obra.fyk });
  }

  // La flecha
  const k = { ...DATOS_ARMADO, ...datos };
  const peor = new Map<string, FilaEscalera>();
  for (const x of d.flechas) {
    const deRellano = x.franja === "rellano";
    const abajo = deRellano ? (a.rellano ?? a.reparto) : a.inferior;
    const barras = x.flecha.voladizo ? a.superior : abajo;
    const canto = util(barras) - (deRellano ? a.inferior.diametro : 0);
    const f = flechaConFactor(x.flecha, k.phiEf, (M, phiEf) => crackedDeflectionFactor({ b: 1000, h, fck: d.material.fck, As: areaCada(barras), d: canto, Mcp: M, phiEf }));
    for (const [id, descripcion, y, den, articulo] of [
      ["losa/flecha-total", "Flecha total a plazo infinito", f.total, FLECHA_TOTAL, "CTE DB-SE 4.3.3.1(3)"],
      ["losa/flecha-activa", "Flecha activa, tras el peso propio", f.activa, k.flechaActiva, "CTE DB-SE 4.3.3.1(1)"],
    ] as const) {
      const adm = x.flecha.luz / den;
      const u = y.valor / adm;
      if (u > (peor.get(id)?.aprovechamiento ?? -1)) {
        const fila: FilaEscalera = { id, descripcion, articulo, aprovechamiento: u, estado: estadoCapas(u), valor: `${n1(1000 * y.valor)} mm`, limite: `${x.flecha.voladizo ? "2L" : "L"}/${den} = ${n1(1000 * adm)} mm`, planta: x.planta, franja: x.franja, x: y.s, comb: y.comb, grupo: x.flecha.voladizo ? "superior" : deRellano ? "rellano" : "inferior" };
        apuntar(fila, { que: "flecha", f: x.flecha, r: f, activa: id === "losa/flecha-activa", den, h, fck: d.material.fck, barras, d: canto, phiEf: k.phiEf } satisfies OrigenEscalera);
        peor.set(id, fila);
      }
    }
  }
  filas.push(...peor.values());
  const s = d.sismo ? filasSismoEscalera(d.sismo, d.losa.espesor, d.material, a, datos) : { filas: [], pendientes: [] };
  filas.push(...s.filas);
  return { filas, pendientes: [...c.pendientes.map((x) => x.motivo), ...s.pendientes] };
}

// ─── El murete ──────────────────────────────────────────────────────────────────────────────────

interface PeorMurete {
  u: number;
  N: number;
  NRd: number;
  e: number;
  factor: number;
  hd: number;
  planta: string;
  comb: string;
}

/** Las tres secciones de un trozo de murete con un grueso (mm) y una fk, y su mayor esbeltez. */
export function seccionesMurete(w: MureteEscalera, elu: readonly Combinacion[], plantas: readonly string[], o: { t: number; canto: number; fk: number; peso: number; fluencia: number; control: "I" | "II"; ejecucion: "A" | "B" | "C"; /** Sólo para explicarlo. */ pieza?: PiezaFabrica }): { peor: Record<"cabeza" | "centro" | "pie", PeorMurete>; esbeltez: { v: number; planta: string } } {
  const { t, fk } = o;
  const vacio = (): PeorMurete => ({ u: -1, N: 0, NRd: 0, e: 0, factor: 1, hd: 0, planta: "", comb: "" });
  const peor = { cabeza: vacio(), centro: vacio(), pie: vacio() };
  let esbeltez = { v: 0, planta: "" };
  const fd = (extraordinaria: boolean) => fdFabrica(fk, gammaFabrica(o.control, o.ejecucion, extraordinaria), (w.largo * t) / 1000);
  // De arriba abajo: lo que baja de encima, kN/m por caso
  let encima = [0, 0, 0];
  for (let i = w.cotas.length - 1; i >= 0; i--) {
    const [arriba, abajo] = [w.cotas[i]! - o.canto, i ? w.cotas[i - 1]! : w.zPie];
    const hd = 1000 * (arriba - abajo);
    const suPeso = (t / 1000) * (arriba - (i ? w.cotas[i - 1]! - o.canto : w.zPie)) * o.peso;
    const rellano = w.mayorPorRellano[i]!;
    const cabeza = encima.map((x, k) => x + rellano[k]!);
    const pie = [cabeza[0]! + suPeso, cabeza[1]!, cabeza[2]!];
    if (hd / t > esbeltez.v) esbeltez = { v: hd / t, planta: plantas[i]! };
    for (const c of elu) {
      const sin: [number, number, number] = [c.f[0], c.f[1], 0];
      const D = suma(c.f, rellano);
      const Ne = Math.max(0, suma(sin, encima)) + D;
      const NeMedio = Ne + (c.f[0] * suPeso) / 2;
      const M = Math.min((D * t) / 4, EXCENTRICIDAD_CAPACIDAD * t * Ne);
      const rel = (m: number, N: number) => (m <= 1e-9 ? 0 : N > 1e-9 ? m / N : Infinity);
      const ea = excentricidadEjecucion(o.ejecucion, hd);
      const probar = (donde: "cabeza" | "centro" | "pie", N: number, e: number) => {
        const factor = factorFabrica(e, t);
        const NRd = compresionFabrica(factor, t, fd(c.extraordinaria));
        const u = N <= 1e-9 ? 0 : NRd > 0 ? N / NRd : Infinity;
        if (u > peor[donde].u) {
          peor[donde] = { u, N, NRd, e, factor, hd, planta: plantas[i]!, comb: c.nombre };
          const gamma = gammaFabrica(o.control, o.ejecucion, c.extraordinaria);
          apuntar(peor[donde], { que: "compresion", donde, t, h: hd, libre: false, hd, fk, gamma, extraordinaria: c.extraordinaria, ejecucion: o.ejecucion, pieza: o.pieza ?? "macizo", area: (w.largo * t) / 1000, N, Ne: donde === "centro" ? NeMedio : Ne, Nc: Ne, D, a: 0, conBase: false, e, factor, NRd, porCaso: Float64Array.from(cabeza, (x, i) => (donde === "cabeza" ? x : donde === "pie" ? pie[i]! : (x + pie[i]!) / 2)) } satisfies OrigenFabrica);
        }
      };
      const [Nc, Np] = [suma(c.f, cabeza), suma(c.f, pie)];
      probar("cabeza", Nc, Math.min(excentricidadFabrica(rel(M, Ne), ea, t), EXCENTRICIDAD_CAPACIDAD * t));
      probar("centro", (Nc + Np) / 2, excentricidadMedia(excentricidadFabrica(rel(M / 2, NeMedio), ea, t), t, hd, o.fluencia));
      probar("pie", Np, excentricidadFabrica(0, ea, t));
    }
    encima = pie;
  }
  return { peor, esbeltez };
}

function comprobarMurete(q: Consultas, d: DemandasEscalera, obra: FabricaObra | undefined): { filas: FilaEscalera[]; pendientes: string[]; diagnosticos: Diagnostico[] } {
  const e = d.escalera;
  const r = e.escalera.rellano;
  if (r?.apoyo !== "murete" || !e.murete.length) return { filas: [], pendientes: [], diagnosticos: [] };
  const m = q.fisico.materiales.find((x) => x.id === r.material)!;
  if (m.tipo !== "fabrica") return { filas: [], pendientes: ["el murete del rellano es de hormigón, y su armado no se comprueba: páselo a un muro del modelo si quiere comprobarlo"], diagnosticos: [] };
  const filas: FilaEscalera[] = [];
  const fila = (id: string, descripcion: string, articulo: string, u: number, valor: string, limite: string, de: { planta?: string; comb?: string }, origen: OrigenFabrica | undefined) => {
    filas.push({ id: `murete/${id}`, descripcion, articulo, aprovechamiento: finito(u), estado: estadoCapas(u), valor, limite, ...(de.planta ? { planta: de.planta } : {}), ...(de.comb ? { comb: de.comb } : {}), grupo: "murete" });
    if (origen) apuntar(filas[filas.length - 1]!, origen);
  };
  const [t, fk] = [1000 * r.espesor, fkFabrica(m)!];
  const plantas = e.pisos.map((p) => p.arriba);
  const peso = materialElastico(m).peso;
  const o = { canto: e.escalera.canto, peso, pieza: m.pieza, fluencia: fluenciaFabrica(m.pieza), control: obra?.control ?? FABRICA_DEFECTO.control, ejecucion: obra?.ejecucion ?? FABRICA_DEFECTO.ejecucion };
  // ES4: y con lo que el sismo le echa encima
  const con = (grueso: number, resistencia: number) => ([[e.murete, d.elu], [d.sismo?.murete ?? [], d.sismo?.combinaciones ?? []]] as const).flatMap(([ws, cs]) => ws.map((w) => seccionesMurete(w, cs, plantas, { ...o, t: grueso, fk: resistencia })));
  const secciones = con(t, fk);
  for (const [donde, nombre] of [["cabeza", "Murete: compresión bajo el rellano"], ["centro", "Murete: compresión a media altura"], ["pie", "Murete: compresión en su pie"]] as const) {
    const p = secciones.map((s) => s.peor[donde]).reduce((a, b) => (b.u > a.u ? b : a));
    fila(`compresion/${donde}`, nombre, "DB SE-F 5.2.2 y 5.2.3", p.u, `${n1(p.N)} kN/m, con e = ${Math.round(p.e)} mm`, `${n1(p.NRd)} kN/m (Φ = ${n1(p.factor, 2)})`, p, origenDe<OrigenFabrica>(p));
  }
  const es = secciones.map((s) => s.esbeltez).reduce((a, b) => (b.v > a.v ? b : a));
  fila("esbeltez", "Murete: esbeltez", "DB SE-F 5.2.6", es.v / ESBELTEZ_MAXIMA_FABRICA, n1(es.v), String(ESBELTEZ_MAXIMA_FABRICA), es, { que: "esbeltez", t, h: es.v * t, libre: false, hd: es.v * t });
  fila("espesor", "Murete: espesor mínimo de un muro de carga", "DB SE-F 5.2.1(10)", ESPESOR_MINIMO_FABRICA / t, `${Math.round(t)} mm`, `${ESPESOR_MINIMO_FABRICA} mm`, {}, { que: "espesor", t, minimo: ESPESOR_MINIMO_FABRICA, motivo: "De un muro de carga", articulo: "DB SE-F 5.2.1(10)" });
  const sismo = q.sismoCalculado;
  if (sismo?.logicos.length) {
    const { ac } = sismo.espectro.emplazamiento;
    const minimo = ac >= 0.12 - 1e-9 ? 140 : 120;
    fila("sismo/espesor", "Murete: espesor mínimo con sismo de un muro interior", "NCSE-02 4.4.1", minimo / t, `${Math.round(t)} mm`, `${minimo} mm`, {}, { que: "espesor", t, minimo, motivo: "De un muro interior, con sismo", articulo: "NCSE-02 4.4.1" });
    if (ac >= 0.08 - 1e-9) fila("sismo/altura", "Murete: altura libre con sismo", "NCSE-02 4.4.1", es.v / 20, `${n1((es.v * t) / 1000, 2)} m`, `${n1((20 * t) / 1000, 2)} m (20 veces el espesor)`, es, { que: "limite", valor: (es.v * t) / 1000, limite: (20 * t) / 1000, unidad: "m", queValor: "Altura libre; no más de veinte veces el espesor", articulo: "NCSE-02 4.4.1" });
  }
  const diagnosticos: Diagnostico[] = [];
  if (filas.some((f) => f.id.startsWith("murete/compresion") && f.estado === "fail")) {
    const vale = (grueso: number, resistencia: number) => con(grueso, resistencia).every((s) => Object.values(s.peor).every((p) => p.u <= 1) && s.esbeltez.v <= ESBELTEZ_MAXIMA_FABRICA);
    const grueso = GRUESOS_FABRICA.find((g) => g > t && vale(g, fk));
    const resistencia = Array.from({ length: 40 }, (_, i) => (i + 1) / 2).find((x) => x > fk && vale(t, x));
    const salidas = [...(grueso ? [`con ${n1(grueso / 10, grueso % 10 ? 1 : 0)} cm de espesor`] : []), ...(resistencia ? [`con fk = ${n1(resistencia)} N/mm²`] : [])];
    diagnosticos.push({ codigo: "comprobacion/escalera-murete", severidad: "aviso", mensaje: `El murete del rellano de ${e.escalera.id} no aguanta lo que baja por él. ${salidas.length ? `Aguantaría ${salidas.join(", o ")}.` : "No basta con hacerlo más grueso: ponga un muro o una viga en el rellano."}`, ids: [e.escalera.id] });
  }
  return { filas, pendientes: [], diagnosticos };
}

// ─── La viga del rellano ────────────────────────────────────────────────────────────────────────

type VigaRellano = { d: DemandasViga; vanos: { planta: string; v: DemandasVano }[] };

/** La viga del rellano de cada planta, como un vano biapoyado entre los ejes de sus pilares. */
function vigaRellano(d: DemandasEscalera): VigaRellano | null {
  const suyas = d.escalera.pisos.flatMap((p) => (p.vigaRellano ? [{ planta: p.arriba, ...p.vigaRellano }] : []));
  if (!suyas.length) return null;
  const { b, h } = suyas[0]!;
  const seccion = { id: "viga del rellano", forma: "rectangular", b, h, material: d.material.id } as unknown as Seccion;
  const EI = (rcElasticModulusMPa(d.material.fck) * 1000 * b * h ** 3) / 12;
  const vanos = suyas.map(({ planta, pilares, viga }) => {
    const L = viga.largo;
    const xs = estacionesViga(viga, L / 40);
    const M = (cs: readonly Combinacion[], x: number) => mayorDe(cs, CASOS.map((k) => momento(viga, k, x)));
    const max = xs.map((x) => M(d.elu, x)).reduce((a, y) => (y.v > a.v ? y : a));
    const zonas: DemandasZona[] = ZONAS.map((zona, i) => {
      const [desde, hasta] = [[0, ...FRACCIONES_ZONAS][i]! * L, [...FRACCIONES_ZONAS, 1][i]! * L];
      const dentro = [...xs.filter((x) => x >= desde && x <= hasta), desde, hasta];
      const peor = (g: (x: number) => { v: number; comb: string }) => dentro.map((x) => ({ x, ...g(x) })).reduce((a, y) => (y.v > a.v ? y : a));
      const punto = (p: { x: number; v: number; comb: string }, esfuerzos: number[], valor = p.v): ExtremoViga => ({ valor, s: p.x, comb: p.comb, esfuerzos });
      const nulo = punto({ x: desde, v: 0, comb: "" }, [0, 0, 0, 0, 0, 0]);
      const [m, cp] = [peor((x) => M(d.elu, x)), peor((x) => M(d.cp, x))];
      const V = peor((x) => (["izquierda", "derecha"] as const).flatMap((l) => ([1, -1] as const).map((s) => mayorDe(d.elu, CASOS.map((k) => cortante(viga, k, x, l)), s))).reduce((a, y) => (y.v > a.v ? y : a)));
      // Biapoyada en el cálculo y hormigonada con los pilares: arriba, un cuarto del momento del vano
      const arriba = zona === "centro" ? nulo : { valor: -MOMENTO_APOYO_EXTREMO * max.v, s: zona === "inicio" ? 0 : L, comb: max.comb, esfuerzos: [0, 0, 0, 0, -MOMENTO_APOYO_EXTREMO * max.v, 0] };
      return { zona, desde, hasta, positivo: punto(m, [0, 0, 0, 0, m.v, 0]), negativo: arriba, cortante: punto(V, [0, 0, V.v, 0, M(d.elu, V.x).v, 0]), torsion: nulo, cpPositivo: d.cp.length ? punto(cp, [0, 0, 0, 0, cp.v, 0]) : null, cpNegativo: d.cp.length ? nulo : null };
    });
    const flecha = flechasDe(viga, d.cp, d.car, d.material, h, EI)[0]?.flecha ?? null;
    return { planta, v: { indice: 0, desde: 0, hasta: L, apoyos: pilares, torsionEquilibrio: false, zonas, empotramiento: [null, null], flecha } as DemandasVano };
  });
  return { d: { viga: `${d.escalera.escalera.id}: viga del rellano`, seccion, material: d.material, axilSinValor: true, situaciones: [], combinaciones: d.elu.length, vanos: vanos.map((x) => x.v) }, vanos };
}

function filasViga(x: VigaRellano, a: ArmadoVanoViga, datos?: DatosArmado): { filas: FilaEscalera[]; pendientes: string[] } {
  const peor = new Map<string, FilaEscalera>();
  const pendientes = new Set<string>();
  for (const { planta, v } of x.vanos) {
    const av = armadoViga(a, datos);
    const c = comprobarVano(x.d, v, av);
    for (const p of c.pendientes) pendientes.add(`la viga del rellano: ${p.motivo}`);
    for (const f of c.filas) {
      if (f.informativa) continue;
      const u = finito(f.aprovechamiento);
      const previa = peor.get(f.id);
      if (previa && (u ?? Infinity) <= (previa.aprovechamiento ?? Infinity)) continue;
      const fila: FilaEscalera = { id: `viga/${f.id}`, descripcion: `Viga del rellano: ${f.descripcion}`, articulo: f.articulo, aprovechamiento: u, estado: f.estado, planta, ...(f.s !== undefined ? { x: f.s } : {}), ...(f.comb ? { comb: f.comb } : {}), grupo: "viga" };
      apuntar(fila, { que: "viga", d: x.d, v, a: av, f } satisfies OrigenEscalera);
      peor.set(f.id, fila);
    }
  }
  return { filas: [...peor.values()], pendientes: [...pendientes] };
}

// ─── Proponer ───────────────────────────────────────────────────────────────────────────────────

const porArea = (l: BarrasCada[]) => l.sort((a, b) => areaCada(a) - areaCada(b) || a.diametro - b.diametro);
const combinar = (diametros: readonly number[], separaciones: readonly number[]) => porArea(diametros.flatMap((diametro) => separaciones.map((separacion) => ({ diametro, separacion }))));
/** Las tablas: barras cada 20, 15 o 10 cm. Las longitudinales, desde Ø10, como la base de las losas; el reparto, desde Ø8. */
export const TABLAS_ESCALERA = {
  inferior: combinar([10, 12, 16, 20], [200, 150, 100]),
  superior: combinar([10, 12, 16], [200, 150, 100]),
  reparto: combinar([8, 10, 12], [200, 150, 100]),
  rellano: combinar([10, 12, 16, 20], [200, 150, 100]),
} as const;
type Grupo = keyof typeof TABLAS_ESCALERA;
const NOMBRE: Record<Grupo, string> = { inferior: "las barras de abajo", superior: "las de arriba", reparto: "el reparto", rellano: "las del rellano a través" };
/** Lo que falla por ir unida a los forjados se quita también con una junta. */
const oJunta = (f: FilaEscalera) => (f.id.startsWith("losa/sismo") ? ", o ponerle una junta que la deje deslizar en su llegada" : "");
const decir = (f: FilaEscalera) => `${f.descripcion}: ${f.valor ?? ""}${f.limite ? ` frente a ${f.limite}` : ""}`;

export interface PropuestaEscalera {
  armado: ArmadoEscalera | null;
  motivo?: string;
  aviso?: string;
}

export function proponerEscalera(d: DemandasEscalera, datos?: DatosArmado, usuario?: ArmadoEscalera | null): PropuestaEscalera {
  const grupos: Grupo[] = d.losa.direcciones[1].estaciones.length ? ["inferior", "superior", "reparto", "rellano"] : ["inferior", "superior", "reparto"];
  const puesto: Record<Grupo, number> = { inferior: 0, superior: 0, reparto: 0, rellano: 0 };
  const de = (): ArmadoEscalera => {
    const uno = (g: Grupo): BarrasCada => ({ ...(esFija(usuario, g) && usuario![g] ? usuario![g]! : TABLAS_ESCALERA[g][puesto[g]]!) });
    return { inferior: uno("inferior"), superior: uno("superior"), reparto: uno("reparto"), ...(grupos.includes("rellano") ? { rellano: uno("rellano") } : {}) };
  };
  const cortas = new Map<Grupo, string>();
  for (;;) {
    const malas = comprobarLosaEscalera(d, de(), datos).filas.filter((f) => f.estado === "fail");
    const seccion = malas.find((f) => f.grupo === "seccion");
    if (seccion) return { armado: null, motivo: motivoConFijas(`${decir(seccion)}. Hay que aumentar el canto de la losa${oJunta(seccion)}`, usuario) };
    const g = grupos.find((x) => !cortas.has(x) && malas.some((f) => f.grupo === x));
    if (!g) break;
    const f = malas.find((x) => x.grupo === g)!;
    // Que no quepan las capas no lo arregla más acero
    const noCabe = malas.find((x) => /\/(capas|libre)$/.test(x.id) && x.grupo === g);
    if (esFija(usuario, g)) cortas.set(g, decir(f));
    else if (noCabe || puesto[g] + 1 >= TABLAS_ESCALERA[g].length) return { armado: null, motivo: motivoConFijas(`${decir(noCabe ?? f)}. Hay que aumentar el canto de la losa${oJunta(noCabe ?? f)}`, usuario) };
    else puesto[g]++;
  }
  const armado = de();
  const x = vigaRellano(d);
  if (x) {
    const suya = usuario?.viga?.fijas?.length ? usuario.viga : null;
    // La misma en todas las plantas: la primera propuesta que vale para todas
    let motivo = "";
    for (const { v } of x.vanos) {
      const p = proponerVano(x.d, v, datos, { usuario: suya });
      if (!p.armado) motivo ||= p.motivo ?? "ninguna armadura de la tabla basta";
      else if (filasViga(x, p.armado, datos).filas.every((f) => f.estado !== "fail")) {
        armado.viga = p.armado;
        break;
      }
    }
    if (!armado.viga) return { armado: null, motivo: `la viga del rellano: ${motivo || "ninguna armadura vale para todas las plantas"}` };
  }
  return { armado: conMarcas(armado, usuario), ...(cortas.size ? { aviso: [...cortas].map(([g, f]) => `${NOMBRE[g]} que ha puesto usted se quedan cortas en ${f}`).join("; ") } : {}) };
}

// ─── Todo junto ─────────────────────────────────────────────────────────────────────────────────

const peso = (f: FilaEscalera) => (f.estado === "fail" ? 1e6 : 0) + (f.aprovechamiento ?? 1e5);

/** A6-7: lo que se mueven entre sí con el sismo los dos forjados de cada subida, m: lo más que puede abrir o cerrar su junta. null si no se sabe (sin pilares entre ellos). */
export function holguraJunta(q: Consultas, e: EscaleraCalculada): number | null {
  const cc = conjuntoCombinaciones(q, { tipo: "situaciones", situaciones: ["ELU-SIS"] });
  if (!cc.valido) return null;
  const plantas = q.fisico.plantas.map((p) => p.id);
  let mayor: number | null = null;
  for (const p of e.pisos) {
    const [arriba, abajo] = [plantas.indexOf(p.arriba), plantas.indexOf(p.abajo)];
    for (const f of cc.valor.factores) {
      let d = 0;
      // Entre las dos puede haber una planta a media altura
      for (let i = arriba; i < abajo; i++) {
        const x = q.desplomes(plantas[i]!, f);
        if (!x.valido || !x.valor.maximo) return null;
        d += Math.max(...x.valor.pilares.map((y) => y.d));
      }
      mayor = Math.max(mayor ?? 0, d);
    }
  }
  return mayor;
}

/** A6-7: el aviso de una escalera que desliza, con sismo. */
function avisoJunta(q: Consultas, e: EscaleraCalculada): Diagnostico {
  const id = e.escalera.id;
  const d = holguraJunta(q, e);
  // Al medio centímetro de encima
  const cm = d === null ? null : Math.max(1, Math.ceil(200 * d - 1e-9) / 2);
  const cuanto = cm === null ? "lo que se muevan entre sí con el sismo los dos forjados que une (el programa no ha podido calcularlo)" : `al menos ${n1(cm)} cm hacia cada lado: con el sismo, los dos forjados que une se mueven entre sí hasta ${n1(1000 * d!)} mm`;
  return { codigo: "comprobacion/escalera-junta", severidad: "aviso", mensaje: `La junta de ${id} tiene que dejarla moverse ${cuanto}. Si abre menos, la escalera se acuña y trabaja como si estuviera unida. Y al abrirse tiene que quedarle apoyo de sobra.`, ids: [id] };
}

/** Qué hacer si no aguanta lo que el sismo le echa por ir unida a los forjados. */
function avisosSismo(d: DemandasEscalera, filas: readonly FilaEscalera[]): Diagnostico[] {
  if (!d.sismo) return [];
  const id = d.escalera.escalera.id;
  const junta = "La salida habitual es una junta que la deje deslizar en su llegada: así no participa en el sismo (dígalo en su ficha)";
  const { entrega } = d.sismo.agarre;
  return [
    { codigo: "comprobacion/escalera-entrega", severidad: "aviso", mensaje: `Con el sismo, ${id} tira de los bordes en que se agarra, y los empuja, con hasta ${Number.isFinite(entrega) ? `${Math.round(entrega)} kN por metro de ancho` : "más de lo que resiste el hormigón de su losa"}. El programa no comprueba cómo lo recogen el forjado o el cimiento, ni que quepa el anclaje de sus barras en ellos.`, ids: [id] },
    ...(filas.some((f) => f.id.startsWith("losa/sismo") && f.estado === "fail") ? [{ codigo: "comprobacion/escalera-sismo", severidad: "aviso" as const, mensaje: `La escalera ${id} no aguanta la parte del sismo que se lleva por ir unida a los forjados. ${junta}; si no, aumente su canto.`, ids: [id] }] : []),
    ...(d.sismo.levanta ? [{ codigo: "comprobacion/escalera-murete-levanta", severidad: "aviso" as const, mensaje: `Con el sismo, el rellano de ${id} se levantaría de su murete, y la fábrica no tira de él. Se ha comprobado también sin él, y su armado sirve para los dos casos; pero al volver a caer lo golpea. ${junta}.`, ids: [id] }] : []),
  ];
}

/** Por qué no se comprueba una ligera. */
function motivoLigera(q: Consultas, e: Escalera): string {
  const tipo = q.fisico.materiales.find((x) => x.id === e.material)?.tipo;
  return `No se comprueba: es ${tipo === "acero" ? "metálica" : "de madera"}, y sus zancas, sus peldaños y sus uniones los calcula quien la fabrica. Aquí carga el edificio con su peso y su uso`;
}

/** Por qué una escalera unida a los forjados no está comprobada frente al sismo. */
function motivoSinSismo(q: Consultas, id: string): string {
  const motivo = q.mapeo.escalerasSismo?.fuera.find((x) => x.escalera === id)?.motivo;
  const porque = motivo ?? "faltan los datos del sismo de la obra";
  return `va unida a los forjados, y el cálculo del sismo no cuenta con ella (NCSE-02, 4.2.4): ${porque}. Con una junta que la deje deslizar en su llegada, no participa: dígalo en su ficha`;
}

function comprobarUna(q: Consultas, d: DemandasEscalera, a: ArmadoEscalera | null, op: OpcionesEscaleras, datos?: DatosArmado): { filas: FilaEscalera[]; pendientes: string[]; diagnosticos: Diagnostico[] } {
  const E = d.escalera.escalera;
  const w = comprobarMurete(q, d, op.fabrica);
  const filas: FilaEscalera[] = [];
  const pendientes: string[] = [];
  if (a) {
    const l = comprobarLosaEscalera(d, a, datos);
    filas.push(...l.filas);
    pendientes.push(...l.pendientes);
    const x = vigaRellano(d);
    if (x && !a.viga) pendientes.push("la viga del rellano no tiene armado");
    else if (x) {
      const v = filasViga(x, a.viga!, datos);
      filas.push(...v.filas);
      pendientes.push(...v.pendientes);
    }
  }
  filas.push(...w.filas);
  pendientes.push(...w.pendientes);
  const diagnosticos = [...w.diagnosticos, ...avisosSismo(d, filas)];
  if (haySismo(q.fisico) && E.deslizante) diagnosticos.push(avisoJunta(q, d.escalera));
  if (haySismo(q.fisico) && !E.deslizante && !d.sismo) {
    if (escalerasPedidas(q.fisico)) pendientes.push(motivoSinSismo(q, E.id));
    else diagnosticos.push({ codigo: "comprobacion/escalera-sin-sismo", severidad: "aviso", mensaje: `La escalera ${E.id} ${AVISO_SIN_SISMO}.`, ids: [E.id] });
  }
  return { filas, pendientes, diagnosticos };
}

export function comprobarEscaleras(q: Consultas, armado: Record<string, ArmadoEscalera> | undefined, datos: DatosArmado | undefined, op: OpcionesEscaleras = {}): Respuesta<ComprobacionEscaleras> {
  const todas = q.escaleras;
  const ajena = op.ids?.find((id) => !todas.some((x) => x.escalera.id === id));
  if (ajena !== undefined) return { valido: false, diagnosticos: [{ codigo: "consulta/no-existe", severidad: "error", mensaje: `«${ajena}» no es una escalera del modelo.`, ids: [ajena] }] };
  const escaleras: EscaleraComprobada[] = [];
  const resumen: ComprobacionEscaleras["resumen"] = { escaleras: 0, cumplen: 0, noCumplen: 0, sinArmado: 0, pendientes: 0 };
  const diagnosticos: Diagnostico[] = [];
  const alTerreno: string[] = [];
  for (const e of op.ids?.length ? todas.filter((x) => op.ids!.includes(x.escalera.id)) : todas) {
    const E = e.escalera;
    if (esLigera(E)) {
      const c = combinaciones(q, e, SITUACIONES_ELU);
      const deELU = c.valido ? c.valor : [];
      escaleras.push({ escalera: E.id, desde: E.desde, hasta: E.hasta, origen: "no-aplica", cumple: false, aprovechamiento: null, pendientes: [{ motivo: motivoLigera(q, E) }], ...(op.filas ? { filas: [] } : {}) });
      resumen.escaleras++;
      resumen.noSeComprueban = (resumen.noSeComprueban ?? 0) + 1;
      const pie = [
        ...(e.arranque ? [`el arranque, ${n1(mayorDe(deELU, e.arranque.porMetro).v)} kN/m mayorados`] : []),
        // De unos pies derechos, lo que baja por todos los del rellano
        ...(e.murete.some((w) => w.terreno) ? [E.rellano?.apoyo === "pies" ? `los pies derechos, ${n1(e.murete.reduce((t, w) => t + w.largo * mayorDe(deELU, w.porMetro).v, 0))} kN mayorados entre todos` : `el murete, ${n1(Math.max(...e.murete.map((w) => mayorDe(deELU, w.porMetro).v)))} kN/m mayorados`] : []),
      ];
      if (deELU.length && pie.length) alTerreno.push(`${E.id} (${pie.join("; ")})`);
      continue;
    }
    const dr = demandasEscalera(q, e);
    if (!dr.valido) return dr;
    const d = dr.valor;
    const suyo = armado?.[E.id];
    const p: PropuestaEscalera | null = op.proponer && !(op.soloSinArmado && suyo) ? proponerEscalera(d, datos, suyo) : null;
    const a = p ? p.armado : (suyo ?? null);
    const c = comprobarUna(q, d, a, op, datos);
    diagnosticos.push(...c.diagnosticos);
    const pendientes = [...(a ? [] : [p?.motivo ?? "la escalera no tiene armado en el proyecto"]), ...c.pendientes];
    const manda = c.filas.reduce<FilaEscalera | undefined>((m, f) => (!m || peso(f) > peso(m) ? f : m), undefined);
    const cumple = !pendientes.length && c.filas.every((f) => f.estado !== "fail");
    escaleras.push({
      escalera: E.id, desde: E.desde, hasta: E.hasta,
      origen: !a ? "sin-armado" : p ? "propuesto" : "proyecto",
      ...(a ? { armado: a, texto: textoArmadoEscalera(a) } : {}),
      cumple,
      aprovechamiento: manda?.aprovechamiento ?? null,
      ...(manda ? { manda } : {}),
      pendientes: pendientes.map((motivo) => ({ motivo })),
      ...(p?.aviso ? { aviso: p.aviso } : {}),
      ...(op.filas ? { filas: c.filas } : {}),
    });
    resumen.escaleras++;
    if (!a) resumen.sinArmado++;
    else if (cumple) resumen.cumplen++;
    else if (c.filas.some((f) => f.estado === "fail")) resumen.noCumplen++;
    else resumen.pendientes++;
    const s = d.sismo?.agarre.arranque;
    const conSismo = s ? `. Con el sismo, además, su arranque tira hacia arriba o aprieta con ${Math.round(s.z)} kN, y empuja con ${Math.round(s.x)} kN según X y ${Math.round(s.y)} según Y: su zapata tiene que sujetarlo` : "";
    const enSismo = d.sismo ? Math.max(0, ...d.sismo.murete.filter((w) => w.terreno).map((w) => mayorDe(d.sismo!.combinaciones, [0, 1, 2].map((k) => w.porRellano.reduce((t, r) => t + r[k]!, 0) + (k ? 0 : w.porMetro[0]! - e.murete.find((y) => y.linea === w.linea)!.porRellano.reduce((t, r) => t + r[0]!, 0)))).v)) : 0;
    const pie = [...(e.arranque ? [{ que: "el arranque", v: mayorDe(d.elu, e.arranque.porMetro).v }] : []), ...e.murete.filter((w) => w.terreno).slice(0, 1).map(() => ({ que: "el murete", v: Math.max(enSismo, ...e.murete.map((y) => mayorDe(d.elu, y.porMetro).v)) }))];
    if (pie.length) alTerreno.push(`${E.id} (${pie.map((x) => `${x.que}, ${n1(x.v)} kN/m mayorados`).join("; ")}${conSismo})`);
  }
  if (alTerreno.length) diagnosticos.push({ codigo: "comprobacion/escalera-cimiento", severidad: "aviso", mensaje: `Lo que llega al terreno de las escaleras necesita su zapata, y el programa no la comprueba: ${alTerreno.join("; ")}.`, ids: escaleras.map((x) => x.escalera) });
  const ligeras = escaleras.filter((x) => x.origen === "no-aplica").map((x) => x.escalera);
  if (ligeras.length) diagnosticos.push({ codigo: "comprobacion/escalera-ligera", severidad: "aviso", mensaje: `${ligeras.length === 1 ? `La escalera ${ligeras[0]}, de madera o metálica, no se comprueba: sus zancas, sus peldaños y sus uniones los tiene` : `Las escaleras ${ligeras.join(", ")}, de madera o metálicas, no se comprueban: sus zancas, sus peldaños y sus uniones los tiene`} que calcular quien ${ligeras.length === 1 ? "la fabrica" : "las fabrica"}.`, ids: ligeras });
  if (op.incendio && escaleras.length > ligeras.length) diagnosticos.push({ codigo: "comprobacion/escalera-incendio", severidad: "aviso", mensaje: "La resistencia al fuego de las escaleras no se comprueba.", ids: escaleras.map((x) => x.escalera).filter((id) => !ligeras.includes(id)) });
  return { valido: true, valor: { escaleras, resumen }, diagnosticos };
}

/** El bloque `armado.escaleras` con lo propuesto (y lo que ya había, donde no se propone). */
export function armadoPropuestoEscaleras(r: ComprobacionEscaleras, previo: Record<string, ArmadoEscalera> | undefined): Record<string, ArmadoEscalera> {
  const a = { ...previo };
  for (const x of r.escaleras) if (x.origen === "propuesto" && x.armado) a[x.escalera] = x.armado;
  return a;
}
