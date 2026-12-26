/**
 * Vistas de la malla y de los resultados de una planta (A4): `malla`, isovalores (`uz`, `m11`,
 * `m22`, `m12`, `v13`, `v23`), diagramas de vigas (`vigas-my`, `vigas-mz`, `vigas-vz`, `vigas-vy`,
 * `vigas-n`, `vigas-t`) y axiles de pilares
 * (`pilares-n`). Necesitan el modelo compilado y, salvo la malla, calculado.
 *
 * De dónde sale cada número (criterio 1 de A4):
 * - uz, de los desplazamientos de los nudos de las láminas de la planta (los de `Consultas.flechas`);
 * - m11…v23 y f11…f12 (las fuerzas de membrana, I4), de los campos SPR (`CamposLaminas`, E5) en los
 *   nudos de cada lámina, en sus ejes (los de su losa: 1 = `eje1`, X por defecto; en un muro, 1 a lo
 *   largo de su eje, 2 hacia arriba). Son lineales en los casos: se evalúan por caso y se combinan;
 * - los diagramas, de `diagramaCombinado` (A1) en las estaciones de cada tramo flexible; sus extremos
 *   rotulados, de `Consultas.vano` en cada combinación (My y Vz) o, en los demás esfuerzos, de la
 *   envolvente de la pieza en cada vano (las estaciones de `fem consultar pieza` y del 3D);
 * - los axiles, de `Consultas.pilar`.
 *
 * Un mapa es de una combinación: con varias, la que da el mayor |valor| en la planta o, con
 * `envolvente` (UI-1), su envolvente en cada nudo de cada lámina (el máximo o el mínimo, cada nudo con
 * su combinación). Los diagramas y los axiles son envolventes sobre todas las combinaciones del
 * conjunto. En uz, los extremos se rotulan como se leen (UI-14): la flecha máxima hacia abajo y, si lo
 * hay, el levantamiento.
 *
 * Puro: sin IO.
 */
import { esGenerado } from "../../comprobaciones/enCalculo.ts";
import { plantaAltaBarra } from "../../compilador/barras.ts";
import type { ResultadoCompilacion } from "../../compilador/compilar.ts";
import type { Consultas } from "../../compilador/consultas.ts";
import { cotasPlantas } from "../../compilador/cotas.ts";
import { EsfuerzosPiezas, type TramoFlexible } from "../../compilador/resultados.ts";
import { CamposLaminas } from "../../motor/campos.ts";
import { CasosEfimeros } from "../../motor/casosEfimeros.ts";
import type { ConjuntoCombinaciones } from "../combinaciones.ts";
import { DiagramaCompuesto, esfuerzoProyectado, type EspectralBarra } from "../../motor/diagramaCompuesto.ts";
import type { DiagramaBarra } from "../../elementos/cargasBarra.ts";
import type { CasoEspectral, PartesCombinacion, Superposicion } from "../../motor/espectral.ts";
import { area, cajaDe, numeroFijo, rayado, rotulo, type EntradaLeyenda, type Escena, type ExtremoRotulado, type Primitiva, type Vec2 } from "./escena.ts";
import { AVISO_PICOS, bandas, CAMPO_NULO, COLOR_NULO, coloresBandas, FRACCION_PICOS, isolineas, LIMITES_NULO, limitesMapa, rangoSinPicos, triangulosCuadrilatero, type EscalaMapa, type LimitesMapa, type Triangulo } from "./isovalores.ts";
import { capaEjes } from "./ejes.ts";
import { murosDeFabrica } from "../../compilador/fabrica.ts";
import { anillosPilar, capaApoyos, ejeSeccion, esPerfil, fondoModelo, huellaMuro, huellaSeccion, huellasVigasPlanta, juntasMuro, PlantaFisica, type DatosVista } from "./modelo.ts";

export const CAMPOS = ["uz", "m11", "m22", "m12", "v13", "v23", "f11", "f22", "f12", "sigma"] as const;
export type Campo = (typeof CAMPOS)[number];
/** Los campos que salen de uz de los nudos (los demás, del SPR): uz y la tensión en el terreno (LC2). */
const DE_NUDOS = (c: Campo): c is "uz" | "sigma" => c === "uz" || c === "sigma";
/**
 * Qué combinaciones busca el mapa de un campo: uz, las de los desplazamientos; σ del terreno, las de
 * las reacciones (la ELS característica, como `fem consultar terreno` y la tensión admisible); los
 * demás, las de los esfuerzos.
 */
export const propositoCampo = (c: Campo): "desplazamientos" | "reacciones" | "esfuerzos" => (c === "uz" ? "desplazamientos" : c === "sigma" ? "reacciones" : "esfuerzos");
/** `reacciones` (I4) está en `reacciones.ts`. */
export const VISTAS_RESULTADOS = ["malla", ...CAMPOS, "vigas-my", "vigas-mz", "vigas-vz", "vigas-vy", "vigas-n", "vigas-t", "pilares-n", "reacciones", "bandas"] as const;

/** Los esfuerzos de los diagramas de vigas en planta: los seis de las barras. */
export const ESFUERZOS_PLANTA = ["My", "Mz", "Vz", "Vy", "N", "T"] as const;
export type EsfuerzoPlanta = (typeof ESFUERZOS_PLANTA)[number];
/** La vista `vigas-…` de cada esfuerzo, y al revés. */
export const vistaVigas = (e: EsfuerzoPlanta): string => `vigas-${e.toLowerCase()}`;
export const esfuerzoDeVista = (v: string): EsfuerzoPlanta | null => ESFUERZOS_PLANTA.find((e) => vistaVigas(e) === v) ?? null;
/**
 * Un diagrama de la planta con el mayor |valor| por debajo de esto (kN o kN·m) es nulo y no se dibuja:
 * Mz y Vy de las vigas en un diafragma rígido salen del orden del redondeo, y con la escala del mayor
 * |valor| se dibujarían como si fueran grandes.
 */
export const DIAGRAMA_NULO = 1e-6;

/** Componente de los campos SPR ([Nx, Ny, Nxy, Mx, My, Mxy, Qx, Qy]) de cada campo de láminas. */
const COMPONENTE: Record<Exclude<Campo, "uz" | "sigma">, number> = { f11: 0, f22: 1, f12: 2, m11: 3, m22: 4, m12: 5, v13: 6, v23: 7 };
const UNIDAD: Record<Campo, string> = { uz: "mm", m11: "kN·m/m", m22: "kN·m/m", m12: "kN·m/m", v13: "kN/m", v23: "kN/m", f11: "kN/m", f22: "kN/m", f12: "kN/m", sigma: "kN/m²" };
/** R-21: los decimales con que se rotula cada campo (el extremo del dibujo, y en la app el panel, la sonda y el clic). */
export const DECIMALES_CAMPO: Record<Campo, number> = { uz: 2, m11: 1, m22: 1, m12: 1, v13: 1, v23: 1, f11: 1, f22: 1, f12: 1, sigma: 1 };
const NOMBRE: Record<Campo, string> = {
  uz: "uz, desplazamiento vertical (mm; negativo hacia abajo)",
  m11: "M11 (kN·m/m), flexión según el eje 1 de la losa; positivo tracciona la cara inferior",
  m22: "M22 (kN·m/m), flexión según el eje 2 de la losa; positivo tracciona la cara inferior",
  m12: "M12 (kN·m/m), momento torsor de la losa",
  v13: "V13 (kN/m), cortante en las caras normales al eje 1 (por equilibrio, del SPR)",
  v23: "V23 (kN/m), cortante en las caras normales al eje 2 (por equilibrio, del SPR)",
  f11: "F11 (kN/m), fuerza de membrana según el eje 1; positiva de tracción",
  f22: "F22 (kN/m), fuerza de membrana según el eje 2; positiva de tracción",
  f12: "F12 (kN/m), fuerza de membrana tangencial",
  sigma: "σ (kN/m²), tensión en el terreno bajo las losas de cimentación, k·(−uz); positiva en compresión, negativa donde despega",
};

/** Las láminas de un mapa: las de las losas de una planta o las de los muros (las que van de la planta de debajo a ella). */
export type SuperficieMapa = "losas" | "muros";
/** Lo que hay que saber de las fuerzas de membrana de las losas. */
export const NOTA_MEMBRANA = "Fuerzas de membrana recuperadas por SPR (E5) en los ejes de cada losa. En una planta con diafragma rígido salen nulas en las losas: el atado lo lleva el diafragma (C1-d).";
/** Ordenada máxima de un diagrama, como fracción de la diagonal de la planta. */
const ORDENADA = 0.035;
/** Divisiones de cada tramo flexible que se añaden a sus estaciones para dibujar el diagrama. */
const DIVISIONES = 12;

type Compilado = Extract<ResultadoCompilacion, { valido: true }>;

/**
 * Lo que un mapa guarda de las láminas de una planta (o de sus muros): por caso base estático, los 8
 * campos SPR en los 4 nudos de cada lámina (32 por lámina) y, por caso del sismo, los de sus modos
 * combinados en cada nudo. Los campos de cada modo no se guardan (VS4): se combinan y se sueltan.
 */
interface CamposPlanta {
  laminas: number[];
  /** ¿Está la lámina en alguna región SPR (tiene mapa)? */
  region: boolean[];
  /** Por caso base; los de los modos, sin valor. */
  valores?: (Float64Array | undefined)[];
  /** Por caso del sismo (`Superposicion.espectrales`): sus modos combinados, componente a componente, sin su factor. */
  espectrales?: Map<CasoEspectral, Float64Array>;
  hechas?: Set<"flexion" | "membrana">;
}

/** Lo que comparten las vistas de resultados de un cálculo: lo que cuesta se calcula una vez. */
export class ResultadosRender {
  readonly q: Consultas;
  readonly c: Compilado;
  private camposC?: CamposLaminas;
  private efimerosC?: CasosEfimeros | null;
  private epC?: EsfuerzosPiezas;
  /** Por planta: láminas y, por caso, los 8 campos en sus 4 nudos (32 por lámina). */
  private readonly porPlanta = new Map<string, CamposPlanta>();

  constructor(q: Consultas, c: Compilado) {
    this.q = q;
    this.c = c;
  }

  private desnivelC?: Map<string, number>;
  /**
   * Fase DN: lo que hay que subir una lámina de losa para dibujarla en la cota real de su forjado (su
   * desnivel; los nudos del cálculo van en el plano de la planta, DN-a). 0 en los muros y sin desniveles.
   */
  desnivelLamina(l: number): number {
    this.desnivelC ??= new Map((this.q.fisico.losas ?? []).filter((x) => (x.desnivel ?? 0) !== 0).map((x) => [x.id, x.desnivel!] as const));
    if (!this.desnivelC.size) return 0;
    const losa = this.c.mapeo.laminas?.[l]?.losa;
    return (losa && this.desnivelC.get(losa)) || 0;
  }

  get campos(): CamposLaminas {
    // Los de las consultas: los cortes de las bandas y los mapas comparten lo recuperado
    return (this.camposC ??= this.q.compilado === this.c.modelo ? this.q.campos : new CamposLaminas(this.c.modelo));
  }

  /** VS4: los casos cuyos campos se sueltan al cambiar de planta (los de las consultas, si los campos son los suyos). */
  private get efimeros(): CasosEfimeros {
    return (this.efimerosC ??= this.q.compilado === this.c.modelo ? this.q.efimeros : new CasosEfimeros(this.campos, () => null, this.q.casos, this.q.sup.basesEspectrales));
  }

  get ep(): EsfuerzosPiezas {
    // Los de las consultas, como los campos: los diagramas se preparan una vez para las vistas y las consultas
    // (con el sismo del programa, el modelo de las consultas lleva además los casos de los modos: siempre los suyos)
    return (this.epC ??= (this.q.compilado === this.c.modelo && this.q.mapeo === this.c.mapeo) || this.q.modelo.casos.length !== this.c.modelo.casos.length ? this.q.esfuerzosPiezas : new EsfuerzosPiezas(this.c.modelo, this.c.mapeo, this.q.casos));
  }

  /**
   * Láminas de las losas de la planta o, con «muros», las de los muros entre ella y la planta de
   * debajo (por la cota de su centro), en el orden del modelo.
   */
  laminas(planta: string, de: SuperficieMapa = "losas"): CamposPlanta {
    const clave = de === "losas" ? planta : `muros
${planta}`;
    let x = this.porPlanta.get(clave);
    if (!x) {
      const laminas: number[] = [];
      if (de === "losas") {
        const losas = new Set((this.q.fisico.losas ?? []).filter((l) => l.planta === planta).map((l) => l.id));
        (this.c.mapeo.laminas ?? []).forEach((m, i) => {
          if (m.losa && losas.has(m.losa)) laminas.push(i);
        });
      } else {
        const plantas = this.q.fisico.plantas;
        const k = plantas.findIndex((p) => p.id === planta);
        const cotas = cotasPlantas(plantas);
        const [z0, z1] = [cotas[k + 1], cotas[k]];
        if (k >= 0 && z0 !== null && z0 !== undefined && z1 !== null && z1 !== undefined)
          (this.c.mapeo.laminas ?? []).forEach((m, i) => {
            if (!m.muro) return;
            const zc = this.c.modelo.laminas![i]!.nudos.reduce((s, n) => s + this.c.modelo.nudos[n]!.z, 0) / 4;
            if (zc > z0 && zc <= z1) laminas.push(i);
          });
      }
      x = { laminas, region: [] };
      this.porPlanta.set(clave, x);
    }
    return x;
  }

  /**
   * Campos SPR en los nudos de las láminas de la planta (o de sus muros): por caso base estático y,
   * combinados, por caso del sismo. Con `parte`, sólo se asegura la de esa partición (N, o M y Q): lo
   * de la otra puede estar aún a 0. Los campos de los modos se evalúan para combinarlos y no se
   * guardan aquí (sí en sus evaluadores, mientras se trabaje en esta planta: `CasosEfimeros`).
   */
  valores(planta: string, de: SuperficieMapa = "losas", parte?: "flexion" | "membrana"): Required<CamposPlanta> {
    const x = this.laminas(planta, de);
    const sup = this.q.sup;
    if (!x.valores) {
      x.region = x.laminas.map((l) => this.campos.region(l) >= 0);
      x.valores = this.q.casos.map((_, k) => (sup.baseEspectral[k] ? undefined : new Float64Array(32 * x!.laminas.length)));
      x.espectrales = new Map();
      x.hechas = new Set();
    }
    for (const p of parte ? [parte] : (["flexion", "membrana"] as const)) {
      if (x.hechas!.has(p)) continue;
      this.efimeros?.trabajarEn(planta);
      const nl = x.laminas.length;
      // Los de los modos, sólo mientras se combinan
      const temporales = this.q.casos.map((_, k) => (sup.baseEspectral[k] ? new Float64Array(32 * nl) : undefined));
      const destino = (k: number) => (x!.valores![k] ?? temporales[k])!;
      this.evaluarParte(x, p, destino);
      // Los casos del sismo: sus modos combinados en cada nudo, componente a componente (las mismas
      // cuentas que combinarlos al pedir el mapa de cada componente)
      const N = 4 * nl;
      for (const caso of sup.espectrales) {
        let e = x.espectrales!.get(caso);
        if (!e) x.espectrales!.set(caso, (e = new Float64Array(32 * nl)));
        for (const comp of p === "flexion" ? [3, 4, 5, 6, 7] : [0, 1, 2]) {
          const v = sup.espectralVector(caso, destino, N, false, comp, 8);
          for (let j = 0; j < N; j++) e[8 * j + comp] = v[j]!;
        }
      }
      x.hechas!.add(p);
    }
    return x as Required<CamposPlanta>;
  }

  /**
   * Los 8 campos de la parte `p` en los 4 nudos de cada lámina de la planta, por caso base, en
   * `destino(k)` (32 por lámina), por lotes de láminas (`CamposLaminas.enNudosPorLotes`): no deja
   * nada guardado en los evaluadores de los casos (lo que guardaban de los 21 modos de una planta
   * entera eran cientos de MB, VS4; los cortes de las franjas hacen los suyos).
   */
  private evaluarParte(x: CamposPlanta, p: "flexion" | "membrana", destino: (k: number) => Float64Array, casos: readonly number[] = this.q.casos.map((_, k) => k)): void {
    // Por lotes de láminas con todos los casos seguidos (`CamposLaminas.enNudosPorLotes`): los mismos
    // valores que un evaluador por caso, sin sus arrays por lámina, parche y plaza
    this.campos.enNudosPorLotes(
      p,
      x.laminas,
      casos.map((k) => this.q.casos[k]!.u),
      casos.map((k) => destino(k)),
    );
  }

  /**
   * Los campos de un solo caso base en los nudos de las láminas de la planta (32 por lámina): el
   * guardado si es estático; el de un modo se evalúa (y no se guarda).
   */
  valoresCaso(planta: string, de: SuperficieMapa, parte: "flexion" | "membrana", k: number): Float64Array {
    const x = this.valores(planta, de, parte);
    const v = x.valores[k];
    if (v) return v;
    this.efimeros?.trabajarEn(planta);
    const w = new Float64Array(32 * x.laminas.length);
    this.evaluarParte(x, parte, () => w, [k]);
    return w;
  }
}

/** Huella de un pilar circular, como polígono (la de `fondoModelo`). */
export const circuloPilar = (c: Vec2, r: number, n = 32): Vec2[] => Array.from({ length: n }, (_, i) => [c[0] + r * Math.cos((2 * Math.PI * i) / n), c[1] + r * Math.sin((2 * Math.PI * i) / n)] as Vec2);

const punto = (c: Compilado, n: number): Vec2 => [c.modelo.nudos[n]!.x, c.modelo.nudos[n]!.y];

/** Contornos del modelo sobre un mapa: losas, paños, vigas y muros en línea; pilares rellenos. */
export function trazoModelo(pl: PlantaFisica): Primitiva[] {
  const P: Primitiva[] = [];
  const f = pl.f;
  for (const l of [...pl.enPlanta(f.losas), ...pl.enPlanta(f.panos)]) for (const a of [l.contorno, ...(l.huecos ?? [])]) P.push({ tipo: "linea", puntos: [...a, a[0]!] as Vec2[], estilo: "contorno", objeto: l.id });
  for (const [id, hs] of huellasVigasPlanta(pl)) for (const q of hs) P.push({ tipo: "linea", puntos: [...q, q[0]!], estilo: "contorno", objeto: id });
  const deFabrica = murosDeFabrica(f);
  for (const { m } of pl.muros()) {
    const x = deFabrica.has(m.id);
    for (const q of huellaMuro(m.puntos, m.espesor)) P.push({ tipo: "poligono", anillos: [q], estilo: x ? "fabrica-llega" : "muro-llega", objeto: m.id });
    if (x) for (const puntos of juntasMuro(m)) P.push({ tipo: "linea", puntos, estilo: "fabrica-junta", objeto: m.id });
  }
  for (const { p, llega, seccion } of pl.pilares()) {
    const h = huellaSeccion(p, seccion);
    const an = esPerfil(seccion) ? anillosPilar(p, seccion) : null;
    if (an) P.push({ tipo: "poligono", anillos: an, estilo: llega ? "pilar-llega" : "pilar-arranca", objeto: p.id });
    else if (h && "anillo" in h) P.push({ tipo: "poligono", anillos: [h.anillo], estilo: llega ? "pilar-llega" : "pilar-arranca", objeto: p.id });
    else P.push({ tipo: "marca", p: ejeSeccion(p, seccion), forma: h ? "circulo" : "cuadrado", radio: 4, estilo: llega ? "pilar-llega" : "pilar-arranca", objeto: p.id });
  }
  return P;
}

export const cabecera = (pl: PlantaFisica, vista: string, d: DatosVista): string[] => {
  const p = pl.f.plantas[pl.k];
  return [`Planta ${pl.id}${p?.nombre ? ` (${p.nombre})` : ""}${pl.cota !== null ? `, cota ${pl.cota >= 0 ? "+" : ""}${rotulo(pl.cota, 4)} m` : ""}`, vista, `Huella ${d.huella.slice(0, 12)}`];
};

export function caja(pl: PlantaFisica): [number, number, number, number] {
  return cajaDe(
    fondoModelo(pl, { atenuado: true })
      .primitivas.filter((p) => p.tipo === "poligono" || p.tipo === "linea")
      .flatMap((p) => (p.tipo === "poligono" ? p.anillos.flat() : p.tipo === "linea" ? p.puntos : [])),
  );
}

// ─── Malla ──────────────────────────────────────────────────────────────────────────────────────

export function vistaMalla(r: ResultadosRender, planta: string, d: DatosVista): Escena {
  const pl = new PlantaFisica(r.q.fisico, planta);
  const c = r.c;
  const P: Primitiva[] = [];
  // Láminas rígidas: sus 4 nudos en un mismo enlace rígido (las huellas de los pilares, C2-d)
  const enlace = new Map<number, number>();
  (c.modelo.restricciones ?? []).forEach((x, k) => {
    if (x.tipo === "enlace-rigido") for (const n of [x.maestro, ...x.esclavos]) enlace.set(n, k);
  });
  const { laminas } = r.laminas(planta);
  let [rigidas, abacos] = [0, 0];
  for (const l of laminas) {
    const ns = c.modelo.laminas![l]!.nudos;
    const e = enlace.get(ns[0]);
    const rigida = e !== undefined && ns.every((n) => enlace.get(n) === e);
    const abaco = c.mapeo.laminas![l]!.abaco;
    rigidas += rigida ? 1 : 0;
    abacos += abaco ? 1 : 0;
    P.push({ tipo: "poligono", anillos: [ns.map((n) => punto(c, n))], estilo: rigida ? "malla-rigida" : abaco ? "malla-abaco" : "malla", objeto: c.mapeo.laminas![l]!.losa });
  }
  // Barras de las vigas y viguetas de la planta
  const piezas = new Set([...pl.enPlanta(pl.f.vigas).map((v) => v.id), ...pl.enPlanta(pl.f.panos).flatMap((p) => c.mapeo.panos?.[p.id] ?? [])]);
  let barras = 0;
  c.mapeo.barras.forEach((m, b) => {
    if (m.tipo === "pilar" || !piezas.has(m.pieza)) return;
    const [i, j] = c.modelo.barras![b]!.nudos;
    P.push({ tipo: "linea", puntos: [punto(c, i), punto(c, j)], estilo: "malla-barra", objeto: m.pieza });
    barras++;
  });
  const nudos = new Set<number>();
  for (const l of laminas) for (const n of c.modelo.laminas![l]!.nudos) nudos.add(n);
  for (const { p } of pl.pilares()) {
    const n = c.mapeo.nudosPilar[`${p.id}@${planta}`];
    if (n !== undefined) P.push({ tipo: "marca", p: punto(c, n), forma: "cuadrado", radio: 3, estilo: "pilar-llega", objeto: p.id });
  }
  const leyenda: EntradaLeyenda[] = [
    { estilo: "malla", texto: "Lámina de losa" },
    ...(abacos ? [{ estilo: "malla-abaco" as const, texto: "Lámina de ábaco" }] : []),
    ...(rigidas ? [{ estilo: "malla-rigida" as const, texto: "Lámina rígida (huella de pilar)" }] : []),
    ...(barras ? [{ estilo: "malla-barra" as const, texto: "Barra de viga o vigueta" }] : []),
    { estilo: "pilar-llega", texto: "Nudo de pilar" },
  ];
  const ejes = capaEjes(pl.f, { cotas: false });
  P.push(...ejes.primitivas);
  const apoyos = capaApoyos(pl, { rotulos: false });
  P.push(...apoyos.primitivas);
  leyenda.push(...apoyos.leyenda, ...ejes.leyenda);
  return {
    titulo: d.nombre ?? "Proyecto",
    cabecera: cabecera(pl, "Vista: malla", d),
    primitivas: P,
    leyenda,
    notas: [`${laminas.length} láminas (${rigidas} rígidas, ${abacos} de ábaco), ${barras} barras de vigas y viguetas y ${nudos.size} nudos de láminas en la planta.`, ...ejes.notas],
    extremos: [],
    caja: caja(pl),
  };
}

/**
 * La malla de una planta para dibujarla encima de un resultado (los diagramas, un mapa, el armado):
 * las aristas de sus láminas, una vez cada una, y los nudos de las barras de sus vigas y viguetas,
 * que es donde la losa les pasa sus fuerzas. Sin objeto: no se elige.
 */
export function capaMalla(r: ResultadosRender, planta: string): { primitivas: Primitiva[]; leyenda: EntradaLeyenda[]; notas: string[] } {
  const pl = new PlantaFisica(r.q.fisico, planta);
  const c = r.c;
  const P: Primitiva[] = [];
  const { laminas } = r.laminas(planta);
  const aristas = new Set<string>();
  for (const l of laminas) {
    const ns = c.modelo.laminas![l]!.nudos;
    for (let k = 0; k < ns.length; k++) {
      const [a, b] = [ns[k]!, ns[(k + 1) % ns.length]!];
      const clave = a < b ? `${a},${b}` : `${b},${a}`;
      if (aristas.has(clave)) continue;
      aristas.add(clave);
      P.push({ tipo: "linea", puntos: [punto(c, a), punto(c, b)], estilo: "malla-encima" });
    }
  }
  const piezas = new Set([...pl.enPlanta(pl.f.vigas).map((v) => v.id), ...pl.enPlanta(pl.f.panos).flatMap((p) => c.mapeo.panos?.[p.id] ?? [])]);
  const nudos = new Set<number>();
  c.mapeo.barras.forEach((m, b) => {
    if (m.tipo !== "pilar" && piezas.has(m.pieza)) for (const n of c.modelo.barras![b]!.nudos) nudos.add(n);
  });
  for (const n of [...nudos].sort((a, b) => a - b)) P.push({ tipo: "marca", p: punto(c, n), forma: "circulo", radio: 1.5, estilo: "malla-nudo-barra" });
  return {
    primitivas: P,
    leyenda: [
      ...(aristas.size ? [{ estilo: "malla-encima" as const, texto: "Malla de las losas" }] : []),
      ...(nudos.size ? [{ estilo: "malla-nudo-barra" as const, texto: "Nudo de viga o vigueta" }] : []),
    ],
    notas: [`Malla: ${laminas.length} láminas y ${nudos.size} nudos de vigas y viguetas en la planta.`],
  };
}

// ─── Isovalores ─────────────────────────────────────────────────────────────────────────────────

/** Un caso base suelto, en lugar de los factores de una combinación (VS3: para lo que es lineal y se combina después). */
export interface CasoBase {
  readonly base: number;
}
/** Un caso del sismo suelto (VS4): el valor de sus modos combinados en cada nudo, sin su factor (uz, por μ). */
export interface CasoSismo {
  readonly espectral: CasoEspectral;
}
/** Un caso lógico suelto: un caso base (estático) o uno del sismo; lo que `valoresCampo` admite en vez de unos factores. */
export type CasoSuelto = CasoBase | CasoSismo;
/** Los casos lógicos de unas consultas, sueltos y en su orden: el valor de cada uno se combina con `Superposicion.combinarLogico`. */
export const casosSueltos = (sup: Superposicion): CasoSuelto[] => sup.logicos.map((c) => (c.espectral ? { espectral: c.espectral } : { base: c.base }));
const esCasoBase = (f: ArrayLike<number> | CasoSuelto): f is CasoBase => typeof (f as CasoBase).base === "number";
const esCasoSismo = (f: ArrayLike<number> | CasoSuelto): f is CasoSismo => typeof (f as CasoSismo).espectral === "object" && (f as CasoSismo).espectral !== null;

/**
 * Un campo en los nudos de las láminas de una planta (4 por lámina), para una o muchas combinaciones.
 *
 * El valor de una combinación es su parte estática (Σ factor·valor de sus casos estáticos) más, por
 * cada caso del sismo, su factor por el valor del caso, que es la combinación de los modos en cada
 * nudo (VS3). Ni la parte estática ni el valor de un caso del sismo dependen de los demás factores,
 * así que se guardan (VS4): las 64 combinaciones de la situación sísmica son 2 partes estáticas (con
 * las variables o sin ellas) y 4 casos del sismo con su ± y su 30 %, y antes cada una volvía a
 * combinar los modos en cada nudo. Las cuentas son las mismas y en el mismo orden: los mismos números.
 * Los valores de los casos del sismo los combina `ResultadosRender.valores` para toda la planta (y
 * suelta los campos de los modos); aquí sólo se lee la componente.
 */
class CampoPlanta {
  readonly laminas: number[];
  /** Valores por combinación: 4 por lámina. */
  readonly N: number;
  private readonly r: ResultadosRender;
  private readonly planta: string;
  private readonly superficie: SuperficieMapa;
  private readonly uz: boolean;
  /** σ del terreno (LC2): −k de la losa de cimentación en cada nudo, o NaN en las láminas de las demás losas. */
  private readonly sigma: Float64Array | null = null;
  private readonly comp: number;
  /** uz: el nudo de cada valor. Los demás: los campos de cada caso base estático (32 por lámina), los de cada caso del sismo y si la lámina tiene. */
  private readonly nudos: Int32Array | null = null;
  private readonly valores: readonly (Float64Array | undefined)[] | null = null;
  private readonly espectralesPlanta: ReadonlyMap<CasoEspectral, Float64Array> | null = null;
  private readonly region: ArrayLike<unknown> | null = null;
  private readonly estaticas = new Map<string, Float64Array>();
  private readonly espectrales = new Map<CasoEspectral, Float64Array>();
  private readonly uzBase = new Map<number, Float64Array>();
  /** Los campos de un modo pedido como caso base suelto (no se guardan en la planta). */
  private readonly deModo = new Map<number, Float64Array>();

  constructor(r: ResultadosRender, planta: string, campo: Campo, de: SuperficieMapa) {
    this.r = r;
    this.planta = planta;
    this.superficie = de;
    this.uz = campo === "uz";
    this.comp = DE_NUDOS(campo) ? 0 : COMPONENTE[campo];
    if (DE_NUDOS(campo)) {
      const { laminas } = r.laminas(planta, de);
      this.laminas = laminas;
      this.nudos = new Int32Array(4 * laminas.length);
      laminas.forEach((l, i) => r.c.modelo.laminas![l]!.nudos.forEach((n, a) => (this.nudos![4 * i + a] = n)));
      if (campo === "sigma") {
        // σ = k·(−uz) en los nudos de las láminas de una losa de cimentación; en las demás, sin mapa
        const k = new Map((r.q.fisico.losas ?? []).filter((x) => x.cimentacion).map((x) => [x.id, x.cimentacion!.balasto] as const));
        this.sigma = new Float64Array(4 * laminas.length);
        laminas.forEach((l, i) => {
          const losa = r.c.mapeo.laminas?.[l]?.losa;
          const kl = de === "losas" && losa !== undefined ? k.get(losa) : undefined;
          this.sigma!.fill(kl === undefined ? Number.NaN : -kl, 4 * i, 4 * i + 4);
        });
      }
    } else {
      const { laminas, region, valores, espectrales } = r.valores(planta, de, this.comp < 3 ? "membrana" : "flexion");
      this.laminas = laminas;
      this.region = region;
      this.valores = valores;
      this.espectralesPlanta = espectrales;
    }
    this.N = 4 * this.laminas.length;
  }

  /** Los campos del caso base k (32 por lámina): los guardados de la planta o, en un modo, evaluados para este mapa. */
  private deBase(k: number): Float64Array {
    const v = this.valores![k];
    if (v) return v;
    let w = this.deModo.get(k);
    if (!w) this.deModo.set(k, (w = this.r.valoresCaso(this.planta, this.superficie, this.comp < 3 ? "membrana" : "flexion", k)));
    return w;
  }

  /** La parte estática: Σ factor·valor de los casos base con factor (NaN donde la lámina no tiene campo). */
  private estatica(fl: Float64Array): Float64Array {
    const clave = fl.join(",");
    let v = this.estaticas.get(clave);
    if (v) return v;
    v = new Float64Array(this.N);
    if (this.nudos) {
      const casos = this.r.q.casos;
      for (let j = 0; j < this.N; j++) {
        const n = this.nudos[j]!;
        let s = 0;
        for (let k = 0; k < fl.length; k++) if (fl[k]) s += fl[k]! * casos[k]!.u[6 * n + 2]!;
        v[j] = s;
      }
    } else {
      const comp = this.comp;
      const con: [number, Float64Array][] = [];
      for (let k = 0; k < fl.length; k++) if (fl[k]) con.push([k, this.deBase(k)]);
      for (let j = 0; j < this.N; j++) {
        if (!this.region![j >> 2]) {
          v[j] = Number.NaN;
          continue;
        }
        let s = 0;
        for (const [k, w] of con) s += fl[k]! * w[8 * j + comp]!;
        v[j] = s;
      }
    }
    this.estaticas.set(clave, v);
    return v;
  }

  /** El valor de un caso del sismo en cada nudo, sin su factor (uz, por μ). */
  private espectral(caso: CasoEspectral): Float64Array {
    let v = this.espectrales.get(caso);
    if (v) return v;
    const sup = this.r.q.sup;
    if (this.nudos) {
      // uz de cada modo en los nudos de las láminas, seguidos
      const nudos = this.nudos;
      const base = (k: number) => {
        let g = this.uzBase.get(k);
        if (!g) {
          const u = this.r.q.casos[k]!.u;
          g = new Float64Array(this.N);
          for (let j = 0; j < this.N; j++) g[j] = u[6 * nudos[j]! + 2]!;
          this.uzBase.set(k, g);
        }
        return g;
      };
      // uz por μ (es un desplazamiento); σ del terreno sin él (la fuerza del muelle, LC2-1)
      v = sup.espectralVector(caso, base, this.N, !this.sigma);
    } else {
      // Combinado ya para la planta (todas las componentes): su componente
      const e = this.espectralesPlanta!.get(caso);
      if (!e) throw new Error("CampoPlanta: el caso del sismo no es de estas consultas");
      v = new Float64Array(this.N);
      for (let j = 0; j < this.N; j++) v[j] = e[8 * j + this.comp]!;
    }
    this.espectrales.set(caso, v);
    return v;
  }

  /** Los valores de una combinación partida (`Superposicion.partes`), en `v` (N valores; uz, en mm). */
  de(partes: PartesCombinacion, v: Float64Array): void {
    const N = this.N;
    v.set(this.estatica(partes.lineal));
    if (partes.espectrales.length) {
      // Lo de los casos del sismo, sumado aparte y después a la parte estática (como siempre)
      const sismo = new Float64Array(N);
      for (const { factor, caso } of partes.espectrales) {
        const e = this.espectral(caso);
        for (let j = 0; j < N; j++) sismo[j]! += factor * e[j]!;
      }
      for (let j = 0; j < N; j++) v[j]! += sismo[j]!;
    }
    if (this.uz) for (let j = 0; j < N; j++) v[j] = v[j]! * 1000;
    else if (this.sigma) for (let j = 0; j < N; j++) v[j] = v[j]! * this.sigma[j]!;
  }
}

/**
 * Valores del campo en los nudos de cada lámina (4 por lámina; NaN si no tiene) en una combinación
 * (los factores de los casos lógicos) o en un caso base. El visor interpola con ellos el valor de un punto.
 */
export function valoresCampo(r: ResultadosRender, planta: string, campo: Campo, f: ArrayLike<number> | CasoSuelto, de: SuperficieMapa = "losas"): { laminas: number[]; v: Float64Array } {
  // VS3: los factores son los de los casos lógicos; la parte lineal, como siempre, y la de los casos del sismo, combinada en cada nudo
  let partes: PartesCombinacion;
  if (esCasoBase(f)) {
    partes = { lineal: new Float64Array(r.q.nb), espectrales: [] };
    partes.lineal[f.base] = 1;
  } else if (esCasoSismo(f)) partes = { lineal: new Float64Array(r.q.nb), espectrales: [{ factor: 1, caso: f.espectral }] };
  else partes = r.q.sup.partes(f);
  const c = new CampoPlanta(r, planta, campo, de);
  const v = new Float64Array(c.N);
  c.de(partes, v);
  return { laminas: c.laminas, v };
}

/** UI-1: con varias combinaciones, el mapa de su envolvente: en cada nudo de cada lámina, el mayor o el menor valor. */
export type Envolvente = "max" | "min";

/**
 * La envolvente de un campo en los nudos de las láminas de una planta (4 por lámina; NaN si no
 * tiene): en cada nudo, el máximo o el mínimo de las combinaciones del conjunto y la que lo da (la
 * primera, si empatan). Entre los nudos, el mapa la interpola: en una lámina queda por encima del
 * máximo de cada combinación (por debajo del mínimo), del lado de la seguridad.
 *
 * VS4: las combinaciones se recorren, pero sin rehacer en cada una lo que comparten (`CampoPlanta`):
 * cada una son unas sumas por nudo.
 */
export function envolventeCampo(r: ResultadosRender, planta: string, campo: Campo, conjunto: ConjuntoCombinaciones, cual: Envolvente, de: SuperficieMapa = "losas"): { laminas: number[]; v: Float64Array; comb: Int32Array } {
  const c = new CampoPlanta(r, planta, campo, de);
  const v = new Float64Array(c.N);
  const comb = new Int32Array(c.N);
  const x = new Float64Array(c.N);
  conjunto.factores.forEach((f, k) => {
    if (k === 0) return c.de(r.q.sup.partes(f), v);
    c.de(r.q.sup.partes(f), x);
    for (let j = 0; j < v.length; j++)
      if (cual === "max" ? x[j]! > v[j]! : x[j]! < v[j]!) {
        v[j] = x[j]!;
        comb[j] = k;
      }
  });
  return { laminas: c.laminas, v, comb };
}

/**
 * Qué extremos de un mapa se rotulan y cómo (UI-14): en uz, la flecha máxima (el mínimo, si baja) y
 * el levantamiento (el máximo, si sube), en positivo y con su flecha; en los demás, el máximo y el
 * mínimo. Con una envolvente, sólo el suyo.
 */
export function extremosMapa(campo: Campo, vmin: number, vmax: number, envolvente: Envolvente | null, o: { asiento?: boolean } = {}): { cual: "max" | "min"; que: string; texto: string }[] {
  const u = UNIDAD[campo];
  // R-21: decimales fijos, los de la app (con cifras significativas, «0,0985» en el dibujo y «0,10» en el panel)
  const d = DECIMALES_CAMPO[campo];
  const r: { cual: "max" | "min"; que: string; texto: string }[] = [];
  if (campo === "uz") {
    // LC2: en una losa de cimentación, lo que baja es su asiento
    const baja = o.asiento ? "asiento máximo" : "flecha máxima";
    if (vmin < 0 && envolvente !== "max") r.push({ cual: "min", que: baja, texto: `${baja} ${numeroFijo(-vmin, d)} mm ↓` });
    if (vmax > 0 && envolvente !== "min") r.push({ cual: "max", que: "levantamiento máximo", texto: `levantamiento máximo ${numeroFijo(vmax, d)} mm ↑` });
    return r;
  }
  if (campo === "sigma") {
    // LC2: la compresión máxima y, si la hay, la tracción (donde despega)
    if (envolvente !== "min") r.push({ cual: "max", que: "σ máxima", texto: `σ máxima ${numeroFijo(vmax, d)} ${u}` });
    if (envolvente !== "max") r.push(vmin < 0 ? { cual: "min", que: "σ mínima (despega)", texto: `despega: σ ${numeroFijo(vmin, d)} ${u}` } : { cual: "min", que: "σ mínima", texto: `σ mínima ${numeroFijo(vmin, d)} ${u}` });
    return r;
  }
  if (envolvente !== "min") r.push({ cual: "max", que: `${campo} máximo`, texto: `máximo ${numeroFijo(vmax, d)} ${u}` });
  if (envolvente !== "max") r.push({ cual: "min", que: `${campo} mínimo`, texto: `mínimo ${numeroFijo(vmin, d)} ${u}` });
  return r;
}

/**
 * Mapa de isovalores de un campo en una planta. `escala` (`EscalaMapa`): la completa por defecto;
 * una no válida se cambia por la completa y se dice en las notas. Con varias combinaciones, la que da
 * el mayor |valor| en la planta o, con `envolvente`, la envolvente en cada nudo (UI-1).
 */
export function vistaCampo(r: ResultadosRender, planta: string, campo: Campo, conjunto: ConjuntoCombinaciones, d: DatosVista, escala: EscalaMapa = {}, envolvente?: Envolvente): Escena {
  const pl = new PlantaFisica(r.q.fisico, planta);
  const c = r.c;
  const env = envolvente && conjunto.factores.length > 1 ? envolvente : null;
  let laminas: number[];
  let v: Float64Array;
  // La combinación de cada nudo: la de la envolvente o, sin ella, la que gobierna en la planta
  let combNudo: Int32Array | null = null;
  let k0 = 0;
  if (env) ({ laminas, v, comb: combNudo } = envolventeCampo(r, planta, campo, conjunto, env));
  else {
    // La que gobierna en la planta: la del mayor |valor|
    let mejor: { k: number; m: number; laminas: number[]; v: Float64Array } = { k: 0, m: -1, laminas: [], v: new Float64Array() };
    conjunto.factores.forEach((f, k) => {
      const x = valoresCampo(r, planta, campo, f);
      let m = 0;
      for (const y of x.v) if (Math.abs(y) > m) m = Math.abs(y);
      if (m > mejor.m) mejor = { k, m, ...x };
    });
    ({ laminas, v, k: k0 } = mejor);
  }
  const comb = env ? "" : (conjunto.nombres[k0] ?? "");
  const combDe = (j: number) => (combNudo ? (conjunto.nombres[combNudo[j]!] ?? "") : comb);
  // LC2: ¿son todas las láminas de la planta de losas de cimentación? (su uz es el asiento)
  const deCimentacion = new Set((r.q.fisico.losas ?? []).filter((x) => x.cimentacion && x.planta === planta).map((x) => x.id));
  const asiento = laminas.length > 0 && laminas.every((l) => deCimentacion.has(c.mapeo.laminas![l]!.losa ?? ""));
  const P: Primitiva[] = [];
  const notas: string[] = [];
  // Triángulos y extremos
  const tris: Triangulo[] = [];
  let [vmin, vmax] = [Infinity, -Infinity];
  let [pmin, pmax]: [Vec2 | null, Vec2 | null] = [null, null];
  let [omin, omax] = ["", ""];
  let [jmin, jmax] = [0, 0];
  let sinMapa = 0;
  // Valores y pesos (un cuarto del área de la lámina por nudo), para la escala sin picos
  const valoresNudos: number[] = [];
  const pesos: number[] = [];
  laminas.forEach((l, i) => {
    const ns = c.modelo.laminas![l]!.nudos;
    const pts = ns.map((n) => punto(c, n)) as [Vec2, Vec2, Vec2, Vec2];
    const w = [0, 1, 2, 3].map((a) => v[4 * i + a]!);
    if (w.some(Number.isNaN)) {
      P.push({ tipo: "poligono", anillos: [pts], estilo: "sin-mapa" });
      sinMapa++;
      return;
    }
    const losa = c.mapeo.laminas![l]!.losa ?? "";
    w.forEach((x, a) => {
      if (x < vmin) [vmin, pmin, omin, jmin] = [x, pts[a]!, losa, 4 * i + a];
      if (x > vmax) [vmax, pmax, omax, jmax] = [x, pts[a]!, losa, 4 * i + a];
    });
    tris.push(...triangulosCuadrilatero(pts, w));
    const a4 = Math.abs(area(pts)) / 4;
    for (const x of w) {
      valoresNudos.push(x);
      pesos.push(a4);
    }
  });
  const leyenda: EntradaLeyenda[] = [];
  let mapa: Escena["mapa"];
  const u = UNIDAD[campo];
  const nulo = tris.length > 0 && Math.max(Math.abs(vmin), Math.abs(vmax)) < CAMPO_NULO;
  if (nulo) {
    for (const b of bandas(tris, LIMITES_NULO)) P.push({ tipo: "region", anillos: b.anillos, estilo: "isobanda", relleno: COLOR_NULO, banda: 0 });
    leyenda.push({ relleno: COLOR_NULO, texto: `0: campo nulo (|valor| < ${CAMPO_NULO})` });
    notas.push(`El campo es nulo en la planta: su mayor |valor| es ${Math.max(Math.abs(vmin), Math.abs(vmax)).toExponential(1)} ${u}, ruido de redondeo. No se rotulan extremos.`);
    mapa = { limites: [...LIMITES_NULO], paso: 2 * CAMPO_NULO, fueraAbajo: false, fueraArriba: false, picos: false, minimo: vmin, maximo: vmax, nulo: true, ...(env ? { envolvente: env } : { combinacion: comb }) };
    [pmax, pmin] = [null, null];
  } else if (tris.length) {
    const robusto = rangoSinPicos(valoresNudos, pesos);
    let lm = limitesMapa(vmin, vmax, escala, robusto);
    if ("error" in lm) {
      notas.push(`Escala no válida (${lm.error}): se dibuja la completa.`);
      lm = limitesMapa(vmin, vmax) as LimitesMapa;
    }
    const { L, fueraAbajo, fueraArriba } = lm;
    const colores = coloresBandas(L, { abajo: fueraAbajo, arriba: fueraArriba });
    const nb = L.length - 1;
    const [x0, y0, x1, y1] = cajaDe(tris.flatMap((t) => t.p));
    const pasoRayado = Math.max(x1 - x0, y1 - y0) / 120;
    for (const b of bandas(tris, L)) {
      P.push({ tipo: "region", anillos: b.anillos, estilo: "isobanda", relleno: colores[b.banda]!, banda: b.banda });
      // Las de fuera de la escala, rayadas
      if ((fueraAbajo && b.banda === 0) || (fueraArriba && b.banda === nb - 1)) for (const [p, q] of rayado(b.anillos, [Math.SQRT1_2, Math.SQRT1_2], pasoRayado)) P.push({ tipo: "linea", puntos: [p, q], estilo: "fuera-escala" });
    }
    // Las isolíneas de los límites, rotuladas con su valor; la del 0, más gruesa
    let cero = false;
    for (const iso of isolineas(tris, L)) {
      const estilo = iso.valor === 0 ? "isolinea-cero" : "isolinea";
      cero ||= iso.valor === 0;
      for (const puntos of iso.lineas) P.push({ tipo: "linea", puntos, estilo, rotulo: rotulo(iso.valor, 4) });
    }
    for (let b = nb - 1; b >= 0; b--) {
      const texto = fueraArriba && b === nb - 1 ? `más de ${rotulo(L[b]!, 4)} (fuera de la escala, rayado)` : fueraAbajo && b === 0 ? `menos de ${rotulo(L[1]!, 4)} (fuera de la escala, rayado)` : `${rotulo(L[b]!, 4)} a ${rotulo(L[b + 1]!, 4)}`;
      leyenda.push({ relleno: colores[b]!, texto });
    }
    leyenda.push({ estilo: "isolinea", texto: "Isolínea en cada límite, con su valor" });
    if (cero) leyenda.push({ estilo: "isolinea-cero", texto: "Isolínea de valor 0" });
    // LC2: lo que despega (σ < 0), con su borde y rayado al otro lado que lo de fuera de la escala
    if (campo === "sigma" && vmin < 0) {
      const dsp = bandas(tris, [vmin, 0, vmax > 0 ? vmax : 1]).find((b) => b.banda === 0);
      if (dsp) {
        for (const a of dsp.anillos) P.push({ tipo: "linea", puntos: [...a, a[0]!], estilo: "despegue" });
        for (const [p, q] of rayado(dsp.anillos, [Math.SQRT1_2, -Math.SQRT1_2], pasoRayado)) P.push({ tipo: "linea", puntos: [p, q], estilo: "despegue-rayado" });
        leyenda.push({ estilo: "despegue", texto: "σ < 0: despega del terreno (rayado)" });
        notas.push(`Despega donde σ < 0 (rayado), hasta ${rotulo(vmin, 4)} ${u}: el cálculo es lineal (Winkler) y sus muelles trabajan a tracción, que el terreno no da; ahí los resultados no valen. El área y su fracción de la losa, con «fem consultar terreno».`);
      }
    }
    const dentro = L.slice(fueraAbajo ? 1 : 0, fueraArriba ? nb : nb + 1);
    if (fueraAbajo || fueraArriba) notas.push(`Escala de ${rotulo(dentro[0]!, 4)} a ${rotulo(dentro[dentro.length - 1]!, 4)} ${u}${escala.modo === "sin-picos" ? `, sin picos (sin el ${rotulo(FRACCION_PICOS * 100)} % del área por cada lado)` : ""}: lo de fuera, rayado. Los extremos rotulados son los reales.`);
    // Picos: con la escala completa, si unos pocos puntos marcan la escala, se dice
    const picos = !!robusto && !(fueraAbajo || fueraArriba) && Math.max(Math.abs(vmin), Math.abs(vmax)) > AVISO_PICOS * Math.max(Math.abs(robusto[0]), Math.abs(robusto[1]));
    if (picos) notas.push(`La escala la marcan picos en menos del ${rotulo(2 * FRACCION_PICOS * 100)} % del área (hasta ${rotulo(Math.abs(vmin) > Math.abs(vmax) ? vmin : vmax)} ${u}); sin ellos, el campo va de ${rotulo(robusto![0])} a ${rotulo(robusto![1])} ${u} (escala «sin picos»).`);
    mapa = { limites: dentro, paso: lm.paso, fueraAbajo, fueraArriba, picos, minimo: vmin, maximo: vmax, ...(robusto ? { sinPicos: robusto } : {}), ...(env ? { envolvente: env } : { combinacion: comb }) };
  }
  P.push(...trazoModelo(pl));
  const ejes = capaEjes(pl.f, { cotas: false });
  P.push(...ejes.primitivas);
  notas.push(...ejes.notas);
  const apoyos = capaApoyos(pl, { rotulos: false });
  P.push(...apoyos.primitivas);
  leyenda.push(...apoyos.leyenda);
  const extremos: ExtremoRotulado[] = [];
  if (pmax && pmin) {
    // UI2-9: el rótulo, hacia el interior del mapa (el extremo suele estar en un borde: la punta de un
    // voladizo), para no caer sobre el borde de la losa; el otro lado, de alternativa
    const [cx0, cy0, cx1, cy1] = tris.length ? cajaDe(tris.flatMap((t) => t.p)) : [0, 0, 0, 0];
    const centro: Vec2 = [(cx0 + cx1) / 2, (cy0 + cy1) / 2];
    for (const ex of extremosMapa(campo, vmin, vmax, env, { asiento })) {
      const [x, p, o, j] = ex.cual === "max" ? [vmax, pmax, omax, jmax] : [vmin, pmin, omin, jmin];
      const estilo = ex.cual === "max" ? "extremo-maximo" : "extremo-minimo";
      // y del dibujo hacia abajo: un punto en la mitad de arriba, el rótulo debajo
      const dy = p[1] > centro[1] ? 20 : -10;
      const derecha = p[0] <= centro[0];
      const [lado, otro] = [
        { dx: derecha ? 9 : -9, ancla: derecha ? ("inicio" as const) : ("fin" as const) },
        { dx: derecha ? -9 : 9, ancla: derecha ? ("fin" as const) : ("inicio" as const) },
      ];
      P.push({ tipo: "marca", p, forma: "circulo", radio: 6, estilo, objeto: o });
      P.push({ tipo: "texto", p, texto: env ? `${ex.texto} (${combDe(j)})` : ex.texto, tamano: 13, negrita: true, dx: lado.dx, dy, ancla: lado.ancla, fondo: true, prioridad: 100, alternativas: [{ dx: otro.dx, dy, ancla: otro.ancla }, { dx: lado.dx, dy: dy > 0 ? -10 : 20, ancla: lado.ancla }], objeto: o });
      extremos.push({ que: ex.que, valor: x, unidad: u, objeto: o, punto: p, comb: combDe(j) });
    }
  }
  const paños = pl.enPlanta(pl.f.panos);
  if (paños.length) notas.push(`Los forjados unidireccionales (${paños.map((p) => p.id).join(", ")}) no tienen láminas: sus viguetas, con «fem consultar pieza».`);
  if (campo === "sigma") {
    if (laminas.length && !deCimentacion.size) notas.push("La planta no tiene losas de cimentación: la tensión en el terreno sólo la tienen ellas.");
    else if (sinMapa) notas.push(`${sinMapa} láminas sin mapa (gris): las de las losas que no son de cimentación.`);
  } else if (sinMapa) notas.push(`${sinMapa} láminas sin mapa (gris): las rígidas de las huellas de los pilares, que no se deforman.`);
  if (!laminas.length) notas.push("La planta no tiene losas.");
  // ZT: las zapatas del cálculo van sin peso
  if (campo === "sigma" && [...deCimentacion].some((id) => esGenerado(r.q, id))) notas.push("Las zapatas de la cimentación en el cálculo (Z-… y ZC-…) van sin peso en el modelo: su σ es lo que les llega del edificio, sin su peso ni el de sus tierras (25·h + γ·tierras, kN/m²), que hay que sumar para compararla con la admisible; la comprobación de cada zapata ya lo lleva.");
  if (campo === "sigma") {
    const deMuros = Object.keys(r.q.mapeo.terrenoMuros ?? {}).filter((id) => r.q.fisico.muros?.find((w) => w.id === id)?.desde === planta);
    if (deMuros.length) notas.push(`${deMuros.length > 1 ? "Las zapatas corridas" : "La zapata corrida"} de ${deMuros.join(", ")} ${deMuros.length > 1 ? "van" : "va"} en el cálculo como muelles bajo la base del muro, no como una losa: su presión no está en el mapa; la da su comprobación («fem comprobar --tipo zapatas»).`);
  }
  if (campo === "sigma") notas.push("σ = k·(−uz) en los nudos de las láminas de las losas de cimentación (k, su balasto), interpolada en cada una como en un cuadrilátero bilineal; positiva en compresión. Es la de los muelles del cálculo (Winkler): la tensión admisible se compara con la ELS característica. Las cifras de cada losa (σ máxima y mínima, asiento, despegue y distorsión angular), con «fem consultar terreno».");
  else if (campo === "uz" && asiento) notas.push("Valores en los nudos de las láminas, interpolados en cada una como en un cuadrilátero bilineal; negativos hacia abajo (el asiento de la losa de cimentación).");
  else if (campo === "uz") notas.push("Valores en los nudos de las láminas, interpolados en cada una como en un cuadrilátero bilineal; negativos hacia abajo (la flecha). La flecha relativa de cada recuadro, con «fem consultar flechas».");
  else if (campo.startsWith("f")) notas.push(NOTA_MEMBRANA);
  else notas.push("Campos suavizados (SPR) en los nudos de cada lámina, en los ejes de su losa (eje 1 = su eje1, X por defecto), interpolados en cada una como en un cuadrilátero bilineal. Para dimensionar, las franjas de armado (modo Armado).");
  if (env && laminas.length) notas.push(`Envolvente ${env === "max" ? "máxima" : "mínima"} de las ${conjunto.factores.length} combinaciones de ${conjunto.descripcion}: en cada nudo de cada lámina, la de ${env === "max" ? "mayor" : "menor"} valor, interpolada en la lámina (entre los nudos queda del lado de la seguridad). El extremo rotulado, con la suya.`);
  else if (conjunto.factores.length > 1) notas.push(`Combinación ${comb}: la del mayor |valor| en la planta de las ${conjunto.factores.length} de ${conjunto.descripcion}.`);
  return {
    titulo: d.nombre ?? "Proyecto",
    cabecera: cabecera(pl, `Vista: ${NOMBRE[campo]}`, d).map((x, i) => (i === 1 ? `${x}; ${env ? `envolvente ${env === "max" ? "máxima" : "mínima"} de ${conjunto.descripcion} (${conjunto.factores.length})` : `combinación ${conjunto.etiquetas[k0] ?? comb}`}` : x)),
    primitivas: P,
    leyenda,
    notas,
    extremos,
    caja: caja(pl),
    ...(mapa ? { mapa } : {}),
  };
}

// ─── Diagramas de vigas ─────────────────────────────────────────────────────────────────────────

/**
 * Punto y dirección en planta de la estación s de una pieza, por sus barras (vigas y viguetas): sobre
 * la recta del tramo flexible de cada barra (i', j'), también en sus zonas rígidas. Los nudos de la
 * barra pueden no estar en el eje (un pilar o un muro unidos por un offset).
 */
function geometriaPieza(r: ResultadosRender, pieza: string): (s: number) => { p: Vec2; d: Vec2 } {
  const c = r.c;
  const tramos = (c.mapeo.piezas[pieza] ?? []).map((b) => {
    const s = c.mapeo.barras[b]!.s;
    const { ip, jp } = r.ep.diagramas.barra(b);
    return { s3: s[3], s1: s[1], s2: s[2], a: [ip[0]!, ip[1]!] as Vec2, b: [jp[0]!, jp[1]!] as Vec2 };
  });
  return (s) => {
    const t = tramos.find((x) => s <= x.s3 + 1e-9) ?? tramos[tramos.length - 1]!;
    const l = Math.hypot(t.b[0] - t.a[0], t.b[1] - t.a[1]) || 1;
    const d: Vec2 = [(t.b[0] - t.a[0]) / l, (t.b[1] - t.a[1]) / l];
    const u = t.s2 > t.s1 ? (s - t.s1) / (t.s2 - t.s1) : 0;
    return { p: [t.a[0] + u * (t.b[0] - t.a[0]), t.a[1] + u * (t.b[1] - t.a[1])], d };
  };
}

/** Un punto de la envolvente de un esfuerzo a lo largo de una pieza (en un salto, uno por cada lado). */
export interface PuntoEnvolvente {
  s: number;
  max: number;
  min: number;
}

/**
 * Envolvente de la componente `comp` de [N, Vy, Vz, T, My, Mz] a lo largo de una pieza, por tramos
 * flexibles: en las estaciones de su diagrama en cada combinación (las de `Consultas.diagrama`) y en
 * DIVISIONES partes iguales, por los dos lados de cada estación.
 */
export function envolventePieza(r: ResultadosRender, id: string, conjunto: ConjuntoCombinaciones, comp: number): PuntoEnvolvente[] {
  const curva: PuntoEnvolvente[] = [];
  for (const t of r.ep.tramos(id))
    for (const e of envolventeGuardada(r, t, conjunto, comp)) {
      const prev = curva[curva.length - 1];
      if (prev && prev.s === e.s && prev.max === e.max && prev.min === e.min) continue;
      curva.push(e);
    }
  return curva;
}

/**
 * La envolvente de un tramo flexible (la parte de `envolventePieza` de ese tramo, con las mismas
 * estaciones). `comp`: una componente de [N, Vy, Vz, T, My, Mz] o una combinación lineal de ellas,
 * [componente, coeficiente]… (el momento en el plano de un alzado, que combina My, Mz y T).
 */
export function envolventeTramo(r: ResultadosRender, t: TramoFlexible, conjunto: ConjuntoCombinaciones, comp: number | readonly (readonly [number, number])[]): PuntoEnvolvente[] {
  const curva: PuntoEnvolvente[] = [];
  const D = conjunto.factores.map((f) => r.q.diagramaBarra(t.barra, f));
  const L = t.s1 - t.s0;
  const puntos = new Set<number>();
  for (const dg of D) for (const x of dg.estaciones()) puntos.add(x);
  for (let i = 0; i <= DIVISIONES; i++) puntos.add((L * i) / DIVISIONES);
  const xs = [...puntos].filter((x) => x >= 0 && x <= L).sort((a, b) => a - b);
  // El mayor y el menor en cada punto por sus dos lados (2·i: por la izquierda; 2·i + 1: por la derecha),
  // como `Math.max(...)` y `Math.min(...)` de los valores de las combinaciones (un NaN los hace NaN)
  const n = xs.length;
  const max = new Float64Array(2 * n).fill(-Infinity);
  const min = new Float64Array(2 * n).fill(Infinity);
  if (typeof comp === "number") {
    // Por tablas: las combinaciones de la situación sísmica comparten su parte estática y sus casos
    // espectrales, y cada una es est + Σ factor·espectral en cada punto (`DiagramaCompuesto.esfuerzoEn`,
    // con las mismas cuentas). Lo de cada parte se lee una vez por punto y no una por combinación:
    // buscarlo por su x en cada lectura era casi todo lo que costaba recorrerlas
    const tablas = new Map<DiagramaBarra | EspectralBarra, Float64Array>();
    const deLineal = (d: DiagramaBarra): Float64Array => {
      let v = tablas.get(d);
      if (!v) {
        v = new Float64Array(2 * n);
        for (let i = 0; i < n; i++) {
          v[2 * i] = d.esfuerzoEn(comp, xs[i]!, -1);
          v[2 * i + 1] = d.esfuerzoEn(comp, xs[i]!, 1);
        }
        tablas.set(d, v);
      }
      return v;
    };
    const deEspectral = (e: EspectralBarra): Float64Array => {
      let v = tablas.get(e);
      if (!v) {
        v = new Float64Array(2 * n);
        for (let i = 0; i < n; i++) {
          v[2 * i] = e.esfuerzosEn(xs[i]!, -1)[comp]!;
          v[2 * i + 1] = e.esfuerzosEn(xs[i]!, 1)[comp]!;
        }
        tablas.set(e, v);
      }
      return v;
    };
    for (const dg of D) {
      if (dg instanceof DiagramaCompuesto) {
        const est = deLineal(dg.lineal);
        const fs = dg.partes.map((p) => p.factor);
        const es = dg.partes.map((p) => deEspectral(p.espectral));
        for (let i = 0; i < 2 * n; i++) {
          let v = est[i]!;
          for (let p = 0; p < es.length; p++) v += fs[p]! * es[p]![i]!;
          max[i] = Math.max(max[i]!, v);
          min[i] = Math.min(min[i]!, v);
        }
      } else {
        for (let i = 0; i < n; i++) {
          const x = xs[i]!;
          const [a, b] = [dg.esfuerzoEn(comp, x, -1), dg.esfuerzoEn(comp, x, 1)];
          max[2 * i] = Math.max(max[2 * i]!, a);
          min[2 * i] = Math.min(min[2 * i]!, a);
          max[2 * i + 1] = Math.max(max[2 * i + 1]!, b);
          min[2 * i + 1] = Math.min(min[2 * i + 1]!, b);
        }
      }
    }
  } else {
    // Con varias componentes ([c, k]…), su combinación lineal: en una combinación con casos del sismo, la de cada modo, combinada
    for (const dg of D)
      for (let i = 0; i < 2 * n; i++) {
        const x = xs[i >> 1]!;
        if ((x === 0 && !(i & 1)) || (x === L && i & 1)) continue;
        const v = esfuerzoProyectado(dg, x, i & 1 ? 1 : -1, comp);
        max[i] = Math.max(max[i]!, v);
        min[i] = Math.min(min[i]!, v);
      }
  }
  for (let i = 0; i < 2 * n; i++) {
    const x = xs[i >> 1]!;
    if ((x === 0 && !(i & 1)) || (x === L && i & 1)) continue;
    const e = { s: t.s0 + x, max: max[i]!, min: min[i]! };
    const prev = curva[curva.length - 1];
    if (prev && prev.s === e.s && prev.max === e.max && prev.min === e.min) continue;
    curva.push(e);
  }
  return curva;
}

/** Envolventes de tramo que se guardan: las de un esfuerzo en todas las barras del edificio objetivo, dos veces. */
const ENVOLVENTES_GUARDADAS = 50_000;
const ENVOLVENTES = new WeakMap<ResultadosRender, { conjuntos: Map<string, number>; deConjunto: WeakMap<ConjuntoCombinaciones, number>; tramos: Map<string, PuntoEnvolvente[]> }>();

/**
 * `envolventeTramo` guardada (quien la lee no la cambia): la planta, el alzado, el 3D y el detalle de una
 * pieza piden las mismas, y hacerlas es casi todo lo que cuestan los diagramas. La clave distingue el
 * tramo, el conjunto (su descripción y sus nombres) y la componente (o los coeficientes de una
 * combinación de componentes).
 */
export function envolventeGuardada(r: ResultadosRender, t: TramoFlexible, conjunto: ConjuntoCombinaciones, comp: number | readonly (readonly [number, number])[]): PuntoEnvolvente[] {
  let g = ENVOLVENTES.get(r);
  if (!g) ENVOLVENTES.set(r, (g = { conjuntos: new Map(), deConjunto: new WeakMap(), tramos: new Map() }));
  // El conjunto, por un número: su clave (con el nombre de cada combinación) se hace una vez, no por tramo
  let nc = g.deConjunto.get(conjunto);
  if (nc === undefined) {
    const k = JSON.stringify([conjunto.descripcion, conjunto.nombres]);
    nc = g.conjuntos.get(k);
    if (nc === undefined) g.conjuntos.set(k, (nc = g.conjuntos.size));
    g.deConjunto.set(conjunto, nc);
  }
  const f = typeof comp === "number" ? comp : comp.length === 1 && comp[0]![1] === 1 ? comp[0]![0] : comp;
  const clave = `${t.barra}|${nc}|${typeof f === "number" ? f : JSON.stringify(f)}`;
  let x = g.tramos.get(clave);
  if (!x) {
    g.tramos.set(clave, (x = envolventeTramo(r, t, conjunto, f)));
    // Acotada: sale la más antigua (se rehace con las mismas cuentas si se vuelve a pedir)
    if (g.tramos.size > ENVOLVENTES_GUARDADAS) g.tramos.delete(g.tramos.keys().next().value!);
  }
  return x;
}

/**
 * La combinación que da `objetivo` en la componente `comp` de la estación s de una pieza: la de valor
 * más cercano por uno de los dos lados de la estación (la primera en el orden del conjunto si empatan).
 * No se exige el mismo double: s − s0 no devuelve siempre la x de la envolvente, con un redondeo.
 */
function combinacionDe(r: ResultadosRender, pieza: string, conjunto: ConjuntoCombinaciones, comp: number, s: number, objetivo: number): string {
  let mejor = { d: Infinity, comb: "" };
  for (const t of r.ep.tramos(pieza)) {
    if (s < t.s0 - 1e-9 || s > t.s1 + 1e-9) continue;
    const x = Math.min(t.s1 - t.s0, Math.max(0, s - t.s0));
    for (let k = 0; k < conjunto.factores.length; k++) {
      const dg = r.q.diagramaBarra(t.barra, conjunto.factores[k]!);
      for (const lado of [-1, 1] as const) {
        const dif = Math.abs(dg.esfuerzosEn(x, lado)[comp]! - objetivo);
        if (dif < mejor.d) mejor = { d: dif, comb: conjunto.nombres[k]! };
      }
    }
  }
  return mejor.comb;
}

/** Componente de [N, Vy, Vz, T, My, Mz] de cada esfuerzo. */
const COMPONENTE_ESFUERZO: Record<EsfuerzoPlanta, number> = { N: 0, Vy: 1, Vz: 2, T: 3, My: 4, Mz: 5 };

/**
 * Dónde va lo positivo en planta, con la pieza leída en X creciente (o en Y creciente si va más en Y).
 * - My y Vz (el plano vertical) se abaten, como en el alzado: My > 0 a la derecha (abajo en las
 *   piezas en X), del lado de las tracciones, y Vz > 0 a la izquierda (arriba).
 * - Mz y Vy están en el plano de la planta y se dibujan donde están: Mz del lado de las tracciones
 *   (Mz > 0 tracciona la cara −y, a la derecha del eje x local) y Vy > 0 hacia +y (y = z × x, a la
 *   izquierda), como en el 3D.
 * - N y T no tienen plano: lo positivo a la izquierda, como Vz (en el 3D, hacia +z).
 */
const LEYENDA_PLANTA: Record<EsfuerzoPlanta, [string, string]> = {
  My: ["abajo en las piezas en X y a la derecha en las piezas en Y", "al otro lado (como en el alzado)"],
  Vz: ["arriba en las piezas en X y a la izquierda en las piezas en Y", "al otro lado (como en el alzado)"],
  Mz: ["del lado de las tracciones (Mz > 0 tracciona la cara −y, a la derecha del eje x de la barra), en su plano", "del lado de las tracciones"],
  Vy: ["hacia +y (a la izquierda de la pieza leída en X o en Y crecientes), en su plano", "hacia −y"],
  N: ["arriba en las piezas en X y a la izquierda en las piezas en Y", "al otro lado"],
  T: ["arriba en las piezas en X y a la izquierda en las piezas en Y", "al otro lado"],
};
const NOTA_PLANTA: Record<EsfuerzoPlanta, string> = {
  My: "My > 0 tracciona la cara inferior (momento de vano).",
  Vz: "Vz: cortante vertical de la pieza, con el convenio de las barras.",
  Mz: "Mz: flexión en el plano de la planta (en el plano x-y de la barra), dibujada en su plano. En el plano de un diafragma rígido es nula o casi.",
  Vy: "Vy: cortante horizontal de la pieza (según su y), dibujado en su plano. En el plano de un diafragma rígido es nulo o casi.",
  N: "N > 0, tracción.",
  T: "T: torsor de la pieza, con el convenio de las barras; abatido, como Vz.",
};

/** `barras`: los de las barras entre dos niveles que llegan a la planta desde abajo (o van en ella), en proyección, en lugar de los de sus vigas y viguetas. */
export function vistaDiagramas(r: ResultadosRender, planta: string, esfuerzo: EsfuerzoPlanta, conjunto: ConjuntoCombinaciones, d: DatosVista, barras = false): Escena {
  const pl = new PlantaFisica(r.q.fisico, planta);
  const c = r.c;
  const q = r.q;
  const comp = COMPONENTE_ESFUERZO[esfuerzo];
  const fondo = fondoModelo(pl, { atenuado: true });
  const P: Primitiva[] = [...fondo.primitivas];
  const suyas = barras ? (r.q.fisico.barras ?? []).filter((b) => plantaAltaBarra(r.q.fisico.plantas, [b.inicio.planta, b.fin.planta]) === planta) : [];
  // Una vertical es un punto en planta: no tiene dónde dibujar su diagrama
  const verticales = suyas.filter((b) => Math.hypot(b.fin.x - b.inicio.x, b.fin.y - b.inicio.y) < 1e-3);
  const todas = barras ? suyas.filter((b) => !verticales.includes(b)).map((b) => b.id) : [...pl.enPlanta(pl.f.vigas).map((v) => v.id), ...pl.enPlanta(pl.f.panos).flatMap((p) => c.mapeo.panos?.[p.id] ?? [])];
  // N de una viga en el plano de un diafragma rígido: sin valor (C1-d), no se dibuja
  const sinAxil = esfuerzo === "N" ? todas.filter((id) => {
    const v = q.viga(id);
    return v.valido && v.valor.axilSinValor;
  }) : [];
  const piezas = sinAxil.length ? todas.filter((id) => !sinAxil.includes(id)) : todas;
  const deVano = !barras && (esfuerzo === "My" || esfuerzo === "Vz");
  type ExtremoVano = { v: number; s: number; comb: string };
  // Los extremos de cada vano en cada combinación (My y Vz), pieza a pieza detrás de su envolvente: los
  // diagramas combinados de sus barras están recién hechos (`Consultas.diagramaBarra` guarda los de las
  // últimas), y no se rehacen
  const extremosVanos = (id: string): [ExtremoVano | null, ExtremoVano | null][] => {
    const v = q.viga(id);
    if (!v.valido) return [];
    return v.valor.vanos.map((_, i) => {
      let mx: ExtremoVano | null = null;
      let mn: ExtremoVano | null = null;
      conjunto.factores.forEach((f, kc) => {
        // (los `maxMy`, `minMy`, `maxVz` y `minVz` de `q.vano`, sin lo demás del vano)
        const e = q.extremosVano(id, i, f, comp);
        if (!e) return;
        const [a, b] = [e.max, e.min];
        if (!mx || a.valor > mx.v) mx = { v: a.valor, s: a.s, comb: conjunto.nombres[kc]! };
        if (!mn || b.valor < mn.v) mn = { v: b.valor, s: b.s, comb: conjunto.nombres[kc]! };
      });
      return [mx, mn];
    });
  };
  const curvas = piezas.map((id) => ({ pieza: id, curva: envolventePieza(r, id, conjunto, comp), vanos: deVano ? extremosVanos(id) : [] }));
  // Sin `Math.max(...)`: con los puntos de todas las piezas de una planta como argumentos, la pila del
  // worker del navegador se desborda («Maximum call stack size exceeded»)
  let maxReal = 0;
  for (const x of curvas) for (const e of x.curva) maxReal = Math.max(maxReal, Math.abs(e.max), Math.abs(e.min));
  const nulo = !deVano && maxReal < DIAGRAMA_NULO;
  const maxAbs = nulo ? 0 : maxReal;
  const [x0, y0, x1, y1] = caja(pl);
  const k = maxAbs > 0 ? (ORDENADA * Math.hypot(x1 - x0, y1 - y0)) / maxAbs : 0;
  const geo = new Map<string, ReturnType<typeof geometriaPieza>>();
  const g = (id: string) => geo.get(id) ?? geo.set(id, geometriaPieza(r, id)).get(id)!;
  // Lado de los positivos, como en el alzado: con la pieza leída en X creciente (o en Y creciente si
  // va más en Y), My > 0 a su derecha (abajo en las vigas en X) y Vz > 0 a su izquierda (arriba).
  const lados = new Map<string, number>();
  const lado = (id: string): number => {
    let l = lados.get(id);
    if (l === undefined) {
      const ts = r.ep.tramos(id);
      let [dx, dy] = [0, 0];
      if (ts.length) {
        const [a, b] = [g(id)(ts[0]!.s0).p, g(id)(ts[ts.length - 1]!.s1).p];
        [dx, dy] = [b[0] - a[0], b[1] - a[1]];
        if (Math.hypot(dx, dy) < 1e-9) [dx, dy] = g(id)(ts[0]!.s0).d;
      }
      const directa = Math.abs(dx) >= Math.abs(dy) ? dx > 0 : dy > 0;
      // Mz, del lado de las tracciones: siempre a la derecha del eje x de la barra (−y)
      l = esfuerzo === "Mz" ? -1 : (directa ? 1 : -1) * (esfuerzo === "My" ? -1 : 1);
      lados.set(id, l);
    }
    return l;
  };
  /** La ordenada v en planta: a la izquierda de la barra si `lado` y v tienen el mismo signo. */
  const ordenada = (id: string, s: number, v: number): Vec2 => {
    const { p, d: dir } = g(id)(s);
    const f = lado(id) * v * k;
    return [p[0] - dir[1] * f, p[1] + dir[0] * f];
  };
  // Lo que dimensiona: el máximo donde es positivo y el mínimo donde es negativo (si no, las dos
  // áreas se pisan donde tienen el mismo signo). Con el punto donde cruzan el cero, para no quebrar el borde.
  const recortada = (curva: PuntoEnvolvente[], cual: "max" | "min"): { s: number; v: number }[] => {
    const lado = (v: number) => (cual === "max" ? Math.max(v, 0) : Math.min(v, 0));
    const r: { s: number; v: number }[] = [];
    curva.forEach((e, k) => {
      const a = curva[k - 1];
      if (a && a[cual] !== 0 && e[cual] !== 0 && Math.sign(a[cual]) !== Math.sign(e[cual]) && e.s > a.s) r.push({ s: a.s + ((e.s - a.s) * a[cual]) / (a[cual] - e[cual]), v: 0 });
      r.push({ s: e.s, v: lado(e[cual]) });
    });
    return r;
  };
  for (const { pieza, curva } of nulo ? [] : curvas) {
    if (curva.length < 2) continue;
    const eje = [g(pieza)(curva[0]!.s).p, g(pieza)(curva[curva.length - 1]!.s).p];
    for (const [cual, estilo] of [
      ["max", "diagrama-positivo"],
      ["min", "diagrama-negativo"],
    ] as const) {
      const r = recortada(curva, cual);
      if (r.every((e) => e.v === 0)) continue;
      const pts = r.map((e) => ordenada(pieza, e.s, e.v));
      P.push({ tipo: "poligono", anillos: [[eje[0]!, ...pts, eje[1]!]], estilo, objeto: pieza });
    }
    P.push({ tipo: "linea", puntos: eje as Vec2[], estilo: "diagrama-eje", objeto: pieza });
  }
  // Extremos de cada vano: de Consultas.vano en cada combinación (My y Vz) o de la envolvente de la pieza
  const extremos: ExtremoRotulado[] = [];
  const unidad = esfuerzo === "My" || esfuerzo === "Mz" || esfuerzo === "T" ? "kN·m" : "kN";
  for (const { pieza: id, curva, vanos: deVanos } of nulo ? [] : curvas) {
    const v = barras ? null : q.viga(id);
    if (v && !v.valido) continue;
    // Una barra entre dos niveles no tiene vanos: de punta a punta
    (v ? v.valor.vanos : [{ desde: -Infinity, hasta: Infinity }]).forEach((vano, i) => {
      let mx: { v: number; s: number; comb: string } | null = null;
      let mn: { v: number; s: number; comb: string } | null = null;
      if (deVano) [mx, mn] = deVanos[i] ?? [null, null];
      else {
        // Las estaciones de la envolvente dentro del vano (de cara a cara), y la combinación que da cada extremo
        for (const e of curva) {
          if (e.s < vano.desde - 1e-9 || e.s > vano.hasta + 1e-9) continue;
          if (!mx || e.max > mx.v) mx = { v: e.max, s: e.s, comb: "" };
          if (!mn || e.min < mn.v) mn = { v: e.min, s: e.s, comb: "" };
        }
        for (const x of [mx, mn] as ({ v: number; s: number; comb: string } | null)[]) if (x) x.comb = combinacionDe(r, id, conjunto, comp, x.s, x.v);
      }
      for (const [que, e, color] of [
        ["máximo", mx, "#b91c1c"],
        ["mínimo", mn, "#1d4ed8"],
      ] as const) {
        const x = e as { v: number; s: number; comb: string } | null;
        if (!x || x.v === 0 || (que === "máximo" && x.v < 0) || (que === "mínimo" && x.v > 0)) continue;
        const p = ordenada(id, x.s, x.v);
        const arriba = p[1] >= g(id)(x.s).p[1];
        P.push({ tipo: "texto", p, texto: rotulo(x.v), tamano: 11, color, fondo: true, ancla: "medio", dy: arriba ? -3 : 12, prioridad: Math.abs(x.v) / (maxAbs || 1) * 50 + 10, objeto: id });
        extremos.push({ que: barras ? `${esfuerzo} ${que} de la barra` : `${esfuerzo} ${que} del vano ${i + 1}`, valor: x.v, unidad, objeto: id, punto: g(id)(x.s).p, ...(x.comb || deVano ? { comb: x.comb } : {}) });
      }
    });
  }
  const ordenados = [...extremos].sort((a, b) => Math.abs(b.valor) - Math.abs(a.valor));
  return {
    titulo: d.nombre ?? "Proyecto",
    cabecera: cabecera(pl, `Vista: ${esfuerzo} de ${barras ? "las barras" : "vigas y viguetas"} (${unidad}), envolvente de ${conjunto.descripcion}`, d),
    primitivas: P,
    leyenda: [
      { estilo: "diagrama-positivo", texto: esfuerzo === "N" ? `N > 0 es tracción: la envolvente máxima, ${LEYENDA_PLANTA.N[0]}` : `Envolvente máxima de ${esfuerzo} donde es positiva: ${LEYENDA_PLANTA[esfuerzo][0]}` },
      { estilo: "diagrama-negativo", texto: esfuerzo === "N" ? `N < 0 es compresión: la envolvente mínima, ${LEYENDA_PLANTA.N[1]}` : deVano ? `Envolvente mínima de ${esfuerzo} donde es negativa, al otro lado (como en el alzado); las dos curvas enteras, en el alzado y en la tabla de la pieza` : `Envolvente mínima de ${esfuerzo} donde es negativa: ${LEYENDA_PLANTA[esfuerzo][1]}; las dos curvas enteras, en el alzado y en la tabla de la pieza` },
    ],
    notas: [
      NOTA_PLANTA[esfuerzo],
      ...(barras ? ["Las barras que llegan a esta planta desde abajo y las que van en ella, en proyección."] : []),
      ...(verticales.length ? [`${verticales.length === 1 ? "Una barra vertical no se dibuja" : `${verticales.length} barras verticales no se dibujan`} en planta: sus valores, en el cuadro, en el alzado y en el 3D.`] : []),
      ...(sinAxil.length ? [`${sinAxil.length} vigas y viguetas en el plano de un diafragma rígido, sin N: su axil no tiene valor (C1-d).`] : []),
      ...(nulo && piezas.length
        ? [`${esfuerzo} nulo en toda la planta (|${esfuerzo}| < ${DIAGRAMA_NULO.toExponential(0)} ${unidad}; el mayor, ${maxReal.toExponential(1)}): no se dibuja.`]
        : [
            `Escala: ${rotulo(maxAbs)} ${unidad} = ${rotulo(k * maxAbs)} m. Rotulados, el máximo y el mínimo de cada ${barras ? "barra" : "vano"} (de «fem consultar pieza»).`,
            ...(ordenados.length
              ? [`Mayor |${esfuerzo}| de la planta: ${rotulo(ordenados[0]!.valor)} ${unidad} en ${ordenados[0]!.objeto}.`]
              : barras && !piezas.length
              ? ["Ninguna barra llega a esta planta desde abajo."]
              : [deVano || (!piezas.length && !sinAxil.length) ? "La planta no tiene vigas ni viguetas." : piezas.length ? `${esfuerzo} nulo en toda la planta.` : "Ninguna viga ni vigueta de la planta tiene axil."]),
          ]),
    ],
    extremos: ordenados,
    caja: caja(pl),
  };
}

// ─── Axiles de pilares ──────────────────────────────────────────────────────────────────────────

export function vistaAxiles(r: ResultadosRender, planta: string, conjunto: ConjuntoCombinaciones, d: DatosVista): Escena {
  const pl = new PlantaFisica(r.q.fisico, planta);
  const q = r.q;
  const fondo = fondoModelo(pl, { atenuado: true });
  const P: Primitiva[] = [...fondo.primitivas];
  const datos: { id: string; p: Vec2; huella: ReturnType<typeof huellaSeccion>; perfil: Vec2[][] | null; min: { v: number; comb: string }; max: { v: number; comb: string } }[] = [];
  for (const { p, llega, seccion } of pl.pilares()) {
    if (!llega) continue;
    const t = q.pilar(p.id);
    if (!t.valido) continue;
    const tramo = t.valor.find((x) => x.planta === planta);
    if (!tramo) continue;
    let min = { v: Infinity, comb: "" };
    let max = { v: -Infinity, comb: "" };
    conjunto.factores.forEach((f, kc) => {
      for (const e of [tramo.base.esfuerzos, tramo.cabeza.esfuerzos]) {
        const n = q.combinar(e, 6, f)[0]!;
        if (n < min.v) min = { v: n, comb: conjunto.nombres[kc]! };
        if (n > max.v) max = { v: n, comb: conjunto.nombres[kc]! };
      }
    });
    datos.push({ id: p.id, p: ejeSeccion(p, seccion), huella: huellaSeccion(p, seccion), perfil: esPerfil(seccion) ? anillosPilar(p, seccion) : null, min, max });
  }
  const extremos: ExtremoRotulado[] = [];
  for (const x of datos) {
    // La huella del pilar a escala, del color del signo del mayor |N|; el rótulo, junto a una esquina
    const n = Math.abs(x.min.v) >= Math.abs(x.max.v) ? x.min.v : x.max.v;
    const estilo = n < 0 ? "diagrama-negativo" : "diagrama-positivo";
    const h = x.huella;
    if (x.perfil) P.push({ tipo: "poligono", anillos: x.perfil, estilo, objeto: x.id });
    else if (!h) P.push({ tipo: "marca", p: x.p, forma: "cuadrado", radio: 4, estilo, objeto: x.id });
    else P.push({ tipo: "poligono", anillos: ["anillo" in h ? h.anillo : circuloPilar(h.centro, h.radio)], estilo, objeto: x.id });
    const [px, py] = x.p;
    const r = h ? ("anillo" in h ? Math.max(...h.anillo.map((q) => Math.max(Math.abs(q[0] - px), Math.abs(q[1] - py)))) : h.radio) : 0;
    P.push({
      tipo: "texto",
      p: [px + r, py + r],
      // R-21: N en kN con un decimal, como el cuadro de pilares de la app
      texto: `${x.id} ${numeroFijo(n, 1)}`,
      tamano: 11,
      dx: 3,
      dy: -3,
      fondo: true,
      prioridad: 50,
      alternativas: [
        { p: [px - r, py + r], dx: -3, dy: -3, ancla: "fin" },
        { p: [px + r, py - r], dx: 3, dy: 13 },
        { p: [px - r, py - r], dx: -3, dy: 13, ancla: "fin" },
      ],
      objeto: x.id,
    });
    extremos.push({ que: "N mínimo del tramo", valor: x.min.v, unidad: "kN", objeto: x.id, punto: x.p, comb: x.min.comb });
    extremos.push({ que: "N máximo del tramo", valor: x.max.v, unidad: "kN", objeto: x.id, punto: x.p, comb: x.max.comb });
  }
  return {
    titulo: d.nombre ?? "Proyecto",
    cabecera: cabecera(pl, `Vista: axil de los tramos de pilar que llegan a la planta (kN), envolvente de ${conjunto.descripcion}`, d),
    primitivas: P,
    leyenda: [
      { estilo: "diagrama-negativo", texto: "Compresión (N < 0)" },
      { estilo: "diagrama-positivo", texto: "Tracción (N > 0)" },
    ],
    notas: [`Rótulo: pilar y su mayor |N| del tramo (en su base y su cabeza, sobre todas las combinaciones). N > 0 es tracción. El mínimo y el máximo de cada tramo, en el cuadro de la planta.`, ...(datos.length ? [] : ["Ningún pilar llega a esta planta."])],
    extremos: extremos.sort((a, b) => Math.abs(b.valor) - Math.abs(a.valor)),
    caja: caja(pl),
  };
}

export { NOMBRE as NOMBRES_CAMPO, UNIDAD as UNIDADES_CAMPO };
