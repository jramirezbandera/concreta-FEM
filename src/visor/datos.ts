/**
 * Datos de las pantallas del visor (V1, `docs/fem3d/visor.md` §3.2), calculados en la sesión.
 *
 * Regla (criterio 1 de V1): cada número sale de una consulta existente, nunca de un cálculo propio
 * del visor: `Consultas` (C5), las de A1 (`pieza`, `flechas`, `deriva`), el render de A4
 * (`vistaCampo`, `envolventePieza`, `valoresCampo`) y la revisión de A3. Lo único que se añade aquí
 * es elegir qué consulta y con qué combinaciones, y la interpolación de un punto del mapa, que es la
 * misma de las bandas de A4 (lineal en los dos triángulos de cada lámina).
 *
 * Puro: sin IO.
 */
import { murosDeFabrica } from "../compilador/fabrica.ts";
import type { ConjuntoCombinaciones } from "../agente/combinaciones.ts";
import type { BasePorMetroComb } from "../agente/muros.ts";
import { deriva, flechas, pieza, reacciones, type DerivaPlanta, type Extremo, type FlechasLosa, type TramoEnvolvente, type VanoEnvolvente } from "../agente/consultas.ts";
import { conjuntoCombinaciones } from "../agente/combinaciones.ts";
import type { Vec2 } from "../agente/render/escena.ts";
import { triangulosCuadrilatero, valorEnTriangulo, type EscalaMapa } from "../agente/render/isovalores.ts";
import { pesoZapataCalculo, terreno, type TerrenoLosa } from "../agente/terreno.ts";
import { cimentacionDe, esGenerado } from "../comprobaciones/enCalculo.ts";
import { casosSueltos, envolventePieza, propositoCampo, UNIDADES_CAMPO, valoresCampo, type Campo, type CasoSuelto, type Envolvente, type PuntoEnvolvente } from "../agente/render/resultados.ts";
import { componerRevision, prepararRevision, type RevisionPreparada } from "../agente/revision.ts";
import type { Bloque } from "../agente/informe.ts";
import { areaSeccion, UMBRALES, type Comprobacion, type PesoCalculado } from "../agente/sensatez.ts";
import { cotasPlantas } from "../compilador/cotas.ts";
import { proponerEjes } from "../compilador/ejes.ts";
import { sha256 } from "../compilador/huella.ts";
import { plantaAltaBarra } from "../compilador/barras.ts";
import { inclinacionFisico, puntosBarraInclinada } from "../compilador/inclinacion.ts";
import type { ApoyoPieza, Consultas } from "../compilador/consultas.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import type { Superposicion } from "../motor/espectral.ts";
import type { EleccionCombinaciones, Sesion } from "./sesion.ts";
import type { EscenaPreparada } from "./escena.ts";
import { comprobacionesInforme, conArmadoComprobable, faltanInforme, obraZapatasDeObra, type ObraZapatas } from "./comprobaciones.ts";
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { DatosArmado } from "../comprobaciones/armado.ts";

export type Resultado<T> = { valido: true; valor: T } | { valido: false; diagnosticos: Diagnostico[] };

const no = <T>(codigo: string, mensaje: string): Resultado<T> => ({ valido: false, diagnosticos: [{ codigo, severidad: "error", mensaje }] });

/** Componentes de [N, Vy, Vz, T, My, Mz]. */
export const COMPONENTE = { N: 0, Vy: 1, Vz: 2, T: 3, My: 4, Mz: 5 } as const;
export type Esfuerzo = keyof typeof COMPONENTE;

/** Lo que la interfaz enseña de un conjunto de combinaciones. */
export interface Combinaciones {
  descripcion: string;
  nombres: string[];
  etiquetas: string[];
  /**
   * VS-o: alguna lleva el sismo del programa. Entonces cada variable sale de combinar los modos por
   * separado: un mapa es la envolvente de cada variable, no un estado de la estructura.
   */
  sismo?: true;
}

export const resumenConjunto = (c: ConjuntoCombinaciones, sup?: Superposicion): Combinaciones => ({
  descripcion: c.descripcion,
  nombres: c.nombres,
  etiquetas: c.etiquetas,
  ...(sup?.conEspectrales && c.factores.some((f) => !sup.esLineal(f)) ? { sismo: true as const } : {}),
});

// ─── Un objeto (inspector) ──────────────────────────────────────────────────────────────────────

export interface DatosObjeto {
  id: string;
  tipo: string;
  /** El objeto tal como está en el proyecto. */
  datos: Record<string, unknown>;
  diagnosticos: Diagnostico[];
}

const LISTAS = [
  ["plantas", "planta"],
  ["pilares", "pilar"],
  ["vigas", "viga"],
  ["barras", "barra"],
  ["losas", "losa"],
  ["panos", "paño"],
  ["faldones", "faldón"],
  ["fachadas", "fachada"],
  ["escaleras", "escalera"],
  ["muros", "muro"],
  ["apoyos", "apoyo"],
  ["apoyosLineales", "apoyo lineal"],
  ["bandas", "banda"],
  ["cargas", "carga"],
  ["casos", "caso"],
  ["secciones", "sección"],
  ["materiales", "material"],
  ["ejes", "eje"],
] as const;

export function datosObjeto(s: Sesion, id: string): Resultado<DatosObjeto> {
  // ZT: también lo que la cimentación en el cálculo ha metido (una zapata como losa, una viga de cimentación), que no es del fichero
  for (const m of s.calculo === s.proyecto ? [s.proyecto.modelo] : [s.proyecto.modelo, s.calculo.modelo]) {
    const f = m as unknown as Record<string, { id: string }[] | undefined>;
    for (const [lista, tipo] of LISTAS) {
      const x = f[lista]?.find((o) => o.id === id);
      if (x) return { valido: true, valor: { id, tipo, datos: x as unknown as Record<string, unknown>, diagnosticos: s.diagnosticos.filter((d) => d.ids?.includes(id)) } };
    }
  }
  // Un eje propuesto (el modelo no tiene ejes): se enseña, pero no está en el proyecto
  if (!s.proyecto.modelo.ejes) {
    const e = proponerEjes(s.proyecto.modelo).ejes.find((x) => x.id === id);
    if (e) return { valido: true, valor: { id, tipo: "eje propuesto", datos: e as unknown as Record<string, unknown>, diagnosticos: [] } };
  }
  // Las viguetas de un paño son piezas del compilador (C4: «<paño>:v<n>»)
  const c = s.compilado;
  if (c?.mapeo.piezas[id]) return { valido: true, valor: { id, tipo: "vigueta", datos: { id, pano: id.split(":")[0] }, diagnosticos: s.diagnosticos.filter((d) => d.ids?.includes(id)) } };
  return no("visor/objeto", `No hay ningún objeto ${id}.`);
}

// ─── Losas ──────────────────────────────────────────────────────────────────────────────────────

export interface DatosLosas {
  escena: EscenaPreparada;
  campo: Campo;
  /** Las combinaciones del mapa y, de ellas, la que se dibuja (la de mayor |valor| en la planta; ninguna en una envolvente). */
  combinaciones: Combinaciones;
  dibujada: { nombre: string; etiqueta: string } | null;
  /** UI-1: con varias combinaciones y la envolvente pedida, la que se dibuja (cada nudo con la suya). */
  envolvente?: Envolvente;
  /** Flechas de las losas y paños de la planta (`fem consultar flechas`), con sus combinaciones. */
  flechas: FlechasLosa[];
  combinacionesFlechas: Combinaciones;
  /** UI-24: las plantas con losas (con mapa: un paño no lo tiene), de arriba abajo, para ir a una desde una que no tiene. */
  plantasConLosas: string[];
  /**
   * LC2: con σ del terreno, lo de cada losa de cimentación de la planta en las combinaciones del mapa
   * (`fem consultar terreno`): σ máxima y mínima, asiento, despegue y distorsión angular.
   */
  terreno?: TerrenoLosa[];
}

/** El propósito de las flechas: el de la elección si el mapa es de uz, si no las de desplazamientos por defecto. */
export function datosLosas(s: Sesion, planta: string, campo: Campo, e: EleccionCombinaciones, escala?: EscalaMapa, malla?: boolean, envolvente?: Envolvente): Resultado<DatosLosas> {
  const esc = s.escena(planta, { vista: "campo", campo, combinaciones: e, ...(escala ? { escala } : {}), ...(malla ? { malla } : {}), ...(envolvente ? { envolvente } : {}) });
  if (!esc.valido) return esc;
  const conj = s.conjunto(e, propositoCampo(campo));
  if (!conj.valido) return conj;
  const cjF = campo === "uz" ? conj : s.conjunto({ tipo: "defecto" }, "desplazamientos");
  if (!cjF.valido) return cjF;
  const q = s.q!;
  // Las de las losas y paños de la planta, una a una (todas las del edificio cuestan ×70 en el objetivo)
  const fl: FlechasLosa[] = [];
  // (sin las zapatas de la cimentación en el cálculo, ZT: no son forjados)
  for (const l of [...(q.fisico.losas ?? []), ...(q.fisico.panos ?? [])].filter((x) => x.planta === planta && !esGenerado(q, x.id))) {
    const r = flechas(q, cjF.valor, { losa: l.id });
    if (!r.valido) return r;
    fl.push(...r.valor);
  }
  let terrenoPlanta: TerrenoLosa[] | undefined;
  if (campo === "sigma") {
    terrenoPlanta = [];
    // ZT: el pilar de cada zapata del cálculo, para su peso
    const armado = s.proyecto.armado;
    const pilarDe = new Map([...(cimentacionDe(q)?.zapatas ?? [])].map(([pilar, losa]) => [losa, { pilar, z: armado?.zapatas?.[pilar] as { h?: number; tierras?: number } | undefined }]));
    for (const [id, losa] of cimentacionDe(q)?.combinadas ?? []) pilarDe.set(losa, { pilar: (armado?.zapatasCombinadas?.[id]?.pilares ?? [id]).join(", "), z: armado?.zapatasCombinadas?.[id] });
    for (const l of (q.fisico.losas ?? []).filter((x) => x.planta === planta && x.cimentacion)) {
      const t = terreno(q, conj.valor, { losa: l.id });
      if (!t.valido) return t;
      const suya = pilarDe.get(l.id);
      const peso = suya === undefined ? null : pesoZapataCalculo(suya.z, s.proyecto.obra?.terreno);
      terrenoPlanta.push(...t.valor.map((x) => (suya !== undefined && peso !== null ? { ...x, zapata: { pilar: suya.pilar, peso } } : x)));
    }
  }
  const env = esc.valor.mapa?.envolvente;
  const comb = env ? undefined : (esc.valor.mapa?.combinacion ?? esc.valor.extremos[0]?.comb);
  const k = comb === undefined ? -1 : conj.valor.nombres.indexOf(comb);
  return {
    valido: true,
    valor: {
      escena: esc.valor,
      campo,
      combinaciones: resumenConjunto(conj.valor, q.sup),
      dibujada: k >= 0 ? { nombre: conj.valor.nombres[k]!, etiqueta: conj.valor.etiquetas[k]! } : null,
      ...(env ? { envolvente: env } : {}),
      flechas: fl,
      combinacionesFlechas: resumenConjunto(cjF.valor),
      plantasConLosas: q.fisico.plantas.map((p) => p.id).filter((id) => (q.fisico.losas ?? []).some((l) => l.planta === id && (campo !== "sigma" || l.cimentacion))),
      ...(terrenoPlanta ? { terreno: terrenoPlanta } : {}),
    },
  };
}

export interface ValorPunto {
  valor: number;
  unidad: string;
  losa: string;
  /** Lámina del modelo analítico que contiene el punto. */
  lamina: number;
  comb: string;
  /**
   * Los otros valores del punto si cae en el borde de láminas de regiones distintas (el pliegue
   * losa–muro, el borde de un ábaco, E5-7): ahí el campo salta y no se promedia.
   */
  otros?: number[];
  /**
   * UI-1: en un mapa de envolvente, el máximo y el mínimo de las combinaciones en el punto, cada uno
   * con la suya (`valor` y `comb` son los de la envolvente dibujada).
   */
  envolvente?: { max: { valor: number; comb: string }; min: { valor: number; comb: string } };
}

const UNIDAD = UNIDADES_CAMPO;

/**
 * Valor del mapa en un punto: el de la combinación dibujada, interpolado como las bandas de A4 (en
 * los triángulos de `triangulosCuadrilatero` de cada lámina, con los valores de `valoresCampo`).
 * null fuera de las losas o en una lámina sin mapa (las rígidas de las huellas).
 *
 * En un mapa de envolvente (UI-1), la de ese punto: el valor de cada combinación en él (lineal en los
 * casos, con la misma interpolación) y, de ellas, la mayor y la menor. En los nudos es lo que pinta
 * el mapa; entre ellos, el mapa interpola la de los nudos.
 */
export function valorEnPunto(s: Sesion, planta: string, campo: Campo, e: EleccionCombinaciones, x: number, y: number, escala?: EscalaMapa, envolvente?: Envolvente): Resultado<ValorPunto | null> {
  const d = datosLosas(s, planta, campo, e, escala, undefined, envolvente);
  if (!d.valido) return d;
  const conj = s.conjunto(e, propositoCampo(campo));
  if (!conj.valido) return conj;
  const env = d.valor.envolvente;
  if (env) {
    // El valor de cada caso lógico en el punto; cada combinación, su suma con sus factores (VS4: el de
    // un caso del sismo es el de sus modos combinados en los nudos, interpolado: lo que pinta el mapa)
    const porLogico = casosSueltos(s.q!.sup).map((c) => valorEnPuntoCon(s, planta, campo, c, x, y));
    const h = porLogico[0];
    if (!h) return { valido: true, valor: null };
    const valores = Float64Array.from(porLogico, (p) => p!.valor);
    let [max, min] = [{ valor: -Infinity, comb: "" }, { valor: Infinity, comb: "" }];
    conj.valor.factores.forEach((f, kc) => {
      const v = s.q!.sup.combinarLogico(valores, 1, f)[0]!;
      if (v > max.valor) max = { valor: v, comb: conj.valor.nombres[kc]! };
      if (v < min.valor) min = { valor: v, comb: conj.valor.nombres[kc]! };
    });
    const dib = env === "max" ? max : min;
    return { valido: true, valor: { valor: dib.valor, unidad: UNIDAD[campo], losa: h.losa, lamina: h.lamina, comb: dib.comb, envolvente: { max, min } } };
  }
  const dib = d.valor.dibujada;
  if (!dib) return { valido: true, valor: null };
  const k = conj.valor.nombres.indexOf(dib.nombre);
  const r = valorEnPuntoCon(s, planta, campo, conj.valor.factores[k]!, x, y);
  return { valido: true, valor: r ? { ...r, comb: dib.nombre } : null };
}

/** El valor de un campo en un punto de la planta con unos factores de los casos, o en un caso suelto (`valorEnPunto`). */
function valorEnPuntoCon(s: Sesion, planta: string, campo: Campo, f: ArrayLike<number> | CasoSuelto, x: number, y: number): Omit<ValorPunto, "comb"> | null {
  const rr = s.rr!;
  const c = s.compilado!;
  const { laminas, v } = valoresCampo(rr, planta, campo, f);
  let hallado: Omit<ValorPunto, "comb"> | null = null;
  const otros: number[] = [];
  const q: Vec2 = [x, y];
  for (let i = 0; i < laminas.length; i++) {
    const ns = c.modelo.laminas![laminas[i]!]!.nudos;
    const p = ns.map((n): Vec2 => [c.modelo.nudos[n]!.x, c.modelo.nudos[n]!.y]);
    // Fuera de la caja de la lámina, ni se subdivide
    if (q[0] < Math.min(...p.map((a) => a[0])) - 1e-9 || q[0] > Math.max(...p.map((a) => a[0])) + 1e-9 || q[1] < Math.min(...p.map((a) => a[1])) - 1e-9 || q[1] > Math.max(...p.map((a) => a[1])) + 1e-9) continue;
    const w = ns.map((_, a) => v[4 * i + a]!);
    for (const t of triangulosCuadrilatero(p, w)) {
      const valor = valorEnTriangulo(t, q);
      if (valor === null) continue;
      // Una lámina sin mapa (rígida): el punto puede estar también en una vecina que sí lo tiene
      if (Number.isNaN(valor)) break;
      if (!hallado) hallado = { valor, unidad: UNIDAD[campo], losa: c.mapeo.laminas![laminas[i]!]!.losa ?? "", lamina: laminas[i]! };
      else if (valor !== hallado.valor && !otros.includes(valor)) otros.push(valor);
      break;
    }
  }
  return hallado && otros.length ? { ...hallado, otros } : hallado;
}

// ─── Vigas ──────────────────────────────────────────────────────────────────────────────────────

export interface PiezaListada {
  id: string;
  /** Una barra entre dos niveles (fase BN) sale en las plantas de sus dos extremos. */
  tipo: "viga" | "vigueta" | "barra";
  /** Paño de una vigueta. */
  pano?: string;
  seccion?: string;
  longitud: number;
}

/** Vigas, viguetas y barras de una planta (las viguetas, de los paños, con su pieza del compilador). */
export function piezasPlanta(s: Sesion, planta: string): PiezaListada[] {
  // ZT: con las vigas de cimentación del cálculo
  const f = s.calculo.modelo;
  const r: PiezaListada[] = [];
  const largo = (p: readonly (readonly number[])[]) => p.slice(1).reduce((t, q, i) => t + Math.hypot(q[0]! - p[i]![0]!, q[1]! - p[i]![1]!), 0);
  for (const v of f.vigas ?? []) if (v.planta === planta) r.push({ id: v.id, tipo: "viga", seccion: v.seccion, longitud: largo(v.puntos) });
  const c = s.compilado;
  for (const p of f.panos ?? [])
    if (p.planta === planta)
      for (const id of c?.mapeo.panos?.[p.id] ?? []) {
        const bs = c!.mapeo.piezas[id] ?? [];
        const L = bs.length ? c!.mapeo.barras[bs[bs.length - 1]!]!.s[3] : 0;
        r.push({ id, tipo: "vigueta", pano: p.id, longitud: L });
      }
  const inc = inclinacionFisico(f);
  for (const b of f.barras ?? []) {
    if (b.inicio.planta !== planta && b.fin.planta !== planta) continue;
    const AB = puntosBarraInclinada(f.plantas, b, inc);
    r.push({ id: b.id, tipo: "barra", seccion: b.seccion, longitud: AB ? Math.hypot(AB[1][0] - AB[0][0], AB[1][1] - AB[0][1], AB[1][2] - AB[0][2]) : 0 });
  }
  return r;
}

export interface DatosViga {
  id: string;
  /** Desde I4, también un pilar: su envolvente a lo largo de su altura, desde su base; y una barra (fase BN), desde su inicio. */
  tipo: "viga" | "vigueta" | "pilar" | "barra";
  esfuerzo: Esfuerzo;
  combinaciones: Combinaciones;
  /** Longitud de la pieza (estación final), m. */
  longitud: number;
  apoyos: ApoyoPieza[];
  axilSinValor: boolean;
  /** Envolvente de la componente a lo largo de la pieza (`envolventePieza`, A4). */
  envolvente: PuntoEnvolvente[];
  /** Vanos de cara a cara con sus extremos y combinaciones (`fem consultar pieza`, A1). */
  vanos: VanoEnvolvente[];
  /** Tramos flexibles: fuera de ellos (las zonas rígidas, dentro de los apoyos) no hay esfuerzos. */
  flexibles: [number, number][];
  /** En un pilar: la estación de cada planta que atraviesa (la de su base, 0); en una barra, las de sus dos extremos. */
  plantas?: { planta: string; s: number }[];
  /** En una barra: sus extremos a lo largo de ella con sus esfuerzos (`fem consultar pieza`; VS-o, con el sismo, los pésimos). */
  extremos?: Record<string, Extremo>;
}

export function datosViga(s: Sesion, id: string, esfuerzo: Esfuerzo, e: EleccionCombinaciones): Resultado<DatosViga> {
  const q = s.q;
  const rr = s.rr;
  if (!q || !rr) return no("visor/sin-resultados", "No hay resultados de esta huella.");
  const conj = s.conjunto(e, "esfuerzos");
  if (!conj.valido) return conj;
  if (q.fisico.pilares?.some((p) => p.id === id)) return datosPilarAlzado(s, id, esfuerzo, conj.valor);
  const barra = q.fisico.barras?.find((b) => b.id === id);
  if (barra) {
    // Fase BN: su envolvente desde el inicio, con las plantas de sus extremos
    const bs = s.compilado!.mapeo.piezas[id] ?? [];
    if (!bs.length) return no("visor/objeto", `${id} no tiene barras.`);
    // La del último trozo: otra barra que acaba en ella la parte
    const L = s.compilado!.mapeo.barras[bs[bs.length - 1]!]!.s[3];
    const p = pieza(q, conj.valor, id);
    if (!p.valido) return p;
    return {
      valido: true,
      valor: {
        id,
        tipo: "barra",
        esfuerzo,
        combinaciones: resumenConjunto(conj.valor),
        longitud: L,
        apoyos: [],
        axilSinValor: false,
        envolvente: envolventePieza(rr, id, conj.valor, COMPONENTE[esfuerzo]),
        vanos: [],
        flexibles: rr.ep.tramos(id).map((t) => [t.s0, t.s1]),
        plantas: [
          { planta: barra.inicio.planta, s: 0 },
          { planta: barra.fin.planta, s: L },
        ],
        extremos: (p.valor as { extremos: Record<string, Extremo> }).extremos,
      },
    };
  }
  const v = q.viga(id);
  if (!v.valido) return v;
  const p = pieza(q, conj.valor, id);
  if (!p.valido) return p;
  const c = s.compilado!;
  const bs = c.mapeo.piezas[id] ?? [];
  return {
    valido: true,
    valor: {
      id,
      tipo: v.valor.tipo,
      esfuerzo,
      combinaciones: resumenConjunto(conj.valor),
      longitud: bs.length ? c.mapeo.barras[bs[bs.length - 1]!]!.s[3] : 0,
      apoyos: v.valor.apoyos,
      axilSinValor: v.valor.axilSinValor,
      envolvente: envolventePieza(rr, id, conj.valor, COMPONENTE[esfuerzo]),
      vanos: (p.valor as { vanos: VanoEnvolvente[] }).vanos,
      flexibles: rr.ep.tramos(id).map((t) => [t.s0, t.s1]),
    },
  };
}

/** Un pilar como pieza: su envolvente a lo largo de la altura y las plantas que atraviesa. */
function datosPilarAlzado(s: Sesion, id: string, esfuerzo: Esfuerzo, conj: ConjuntoCombinaciones): Resultado<DatosViga> {
  const rr = s.rr!;
  const c = s.compilado!;
  const bs = c.mapeo.piezas[id] ?? [];
  if (!bs.length) return no("visor/objeto", `${id} no tiene barras.`);
  const f = s.proyecto.modelo;
  const cotas = cotasPlantas(f.plantas);
  const enCota = (z: number) => f.plantas.find((_, i) => cotas[i] !== null && Math.abs(cotas[i]! - z) < 1e-6)?.id;
  const plantas: { planta: string; s: number }[] = [];
  const b0 = c.modelo.barras![bs[0]!]!;
  const p0 = enCota(c.modelo.nudos[b0.nudos[0]]!.z);
  if (p0) plantas.push({ planta: p0, s: c.mapeo.barras[bs[0]!]!.s[0] });
  for (const b of bs) {
    const p = enCota(c.modelo.nudos[c.modelo.barras![b]!.nudos[1]]!.z);
    if (p && !plantas.some((x) => x.planta === p)) plantas.push({ planta: p, s: c.mapeo.barras[b]!.s[3] });
  }
  return {
    valido: true,
    valor: {
      id,
      tipo: "pilar",
      esfuerzo,
      combinaciones: resumenConjunto(conj),
      longitud: c.mapeo.barras[bs[bs.length - 1]!]!.s[3],
      apoyos: [],
      axilSinValor: false,
      envolvente: envolventePieza(rr, id, conj, COMPONENTE[esfuerzo]),
      vanos: [],
      flexibles: rr.ep.tramos(id).map((t) => [t.s0, t.s1]),
      plantas,
    },
  };
}

export interface ValorEstacion {
  v: number;
  comb: string;
  etiqueta: string;
}

export interface DatosEstacion {
  s: number;
  /** Dentro de una zona rígida (un apoyo): sin esfuerzos. */
  rigida: boolean;
  /** Por cada lado de la estación (en un salto difieren): máximo y mínimo con su combinación. */
  izquierda: { max: ValorEstacion; min: ValorEstacion } | null;
  derecha: { max: ValorEstacion; min: ValorEstacion } | null;
}

/** Máximo y mínimo de la componente en una estación, con la combinación de cada uno (los diagramas de `envolventePieza`). */
export function estacionViga(s: Sesion, id: string, esfuerzo: Esfuerzo, e: EleccionCombinaciones, st: number): Resultado<DatosEstacion> {
  const rr = s.rr;
  if (!rr) return no("visor/sin-resultados", "No hay resultados de esta huella.");
  const conj = s.conjunto(e, "esfuerzos");
  if (!conj.valido) return conj;
  const comp = COMPONENTE[esfuerzo];
  const ts = rr.ep.tramos(id).filter((t) => st >= t.s0 - 1e-9 && st <= t.s1 + 1e-9);
  if (!ts.length) return { valido: true, valor: { s: st, rigida: true, izquierda: null, derecha: null } };
  const lado = (lad: -1 | 1) => {
    const t = lad < 0 ? ts[0]! : ts[ts.length - 1]!;
    const x = Math.min(t.s1 - t.s0, Math.max(0, st - t.s0));
    let max: ValorEstacion | null = null;
    let min: ValorEstacion | null = null;
    conj.valor.factores.forEach((f, kc) => {
      const v = rr.q.diagramaBarra(t.barra, f).esfuerzosEn(x, lad)[comp]!;
      if (!max || v > max.v) max = { v, comb: conj.valor.nombres[kc]!, etiqueta: conj.valor.etiquetas[kc]! };
      if (!min || v < min.v) min = { v, comb: conj.valor.nombres[kc]!, etiqueta: conj.valor.etiquetas[kc]! };
    });
    return max && min ? { max: max as ValorEstacion, min: min as ValorEstacion } : null;
  };
  return { valido: true, valor: { s: st, rigida: false, izquierda: lado(-1), derecha: lado(1) } };
}

/** Una viga de la planta en el cuadro de vigas (Resultados · Vigas): sus vanos de cara a cara con sus extremos (`fem consultar pieza`). */
export interface FilaViga {
  viga: string;
  seccion: string;
  /** Longitud de la pieza, m. */
  longitud: number;
  vanos: VanoEnvolvente[];
}

export interface DatosVigas {
  combinaciones: Combinaciones;
  /** Las vigas de la planta, por su id (las viguetas, no: son de Diagramas). */
  filas: FilaViga[];
}

/** El cuadro de las vigas de una planta: como el de pilares, con los extremos de cada vano y sus concomitantes. */
export function datosVigas(s: Sesion, planta: string, e: EleccionCombinaciones): Resultado<DatosVigas> {
  const q = s.q;
  if (!q) return no("visor/sin-resultados", "No hay resultados de esta huella.");
  const conj = s.conjunto(e, "esfuerzos");
  if (!conj.valido) return conj;
  const c = s.compilado!;
  const filas: FilaViga[] = [];
  // ZT: con las vigas de cimentación del cálculo (C-…)
  for (const v of s.calculo.modelo.vigas ?? []) {
    if (v.planta !== planta) continue;
    const p = pieza(q, conj.valor, v.id);
    if (!p.valido) continue;
    const bs = c.mapeo.piezas[v.id] ?? [];
    filas.push({ viga: v.id, seccion: v.seccion, longitud: bs.length ? c.mapeo.barras[bs[bs.length - 1]!]!.s[3] : 0, vanos: (p.valor as { vanos: VanoEnvolvente[] }).vanos });
  }
  filas.sort((a, b) => a.viga.localeCompare(b.viga, "es", { numeric: true }));
  return { valido: true, valor: { combinaciones: resumenConjunto(conj.valor), filas } };
}

/** Una barra entre dos niveles en el cuadro de barras (Resultados · Barras), con sus extremos (`fem consultar pieza`). */
export interface FilaBarra {
  barra: string;
  seccion: string;
  longitud: number;
  /** Las plantas de su inicio y de su fin. */
  plantas: [string, string];
  extremos: Record<string, Extremo>;
}

export interface DatosBarras {
  combinaciones: Combinaciones;
  /** Las barras que llegan a la planta desde abajo y las que van en ella (o las de toda la obra), por su id. */
  filas: FilaBarra[];
}

/** El cuadro de las barras de una planta, o de todas (null): cada una, en la de su extremo de arriba, como los tramos de los pilares. */
export function datosBarras(s: Sesion, planta: string | null, e: EleccionCombinaciones): Resultado<DatosBarras> {
  const q = s.q;
  if (!q) return no("visor/sin-resultados", "No hay resultados de esta huella.");
  const conj = s.conjunto(e, "esfuerzos");
  if (!conj.valido) return conj;
  const filas: FilaBarra[] = [];
  for (const b of q.fisico.barras ?? []) {
    if (planta !== null && plantaAltaBarra(q.fisico.plantas, [b.inicio.planta, b.fin.planta]) !== planta) continue;
    const p = pieza(q, conj.valor, b.id);
    if (!p.valido) continue;
    const { longitud, extremos } = p.valor as { longitud: number; extremos: Record<string, Extremo> };
    filas.push({ barra: b.id, seccion: b.seccion, longitud, plantas: [b.inicio.planta, b.fin.planta], extremos });
  }
  filas.sort((a, b) => a.barra.localeCompare(b.barra, "es", { numeric: true }));
  return { valido: true, valor: { combinaciones: resumenConjunto(conj.valor), filas } };
}

// ─── Pilares ────────────────────────────────────────────────────────────────────────────────────

export interface AxilReducido {
  /** ν = Nd/(Ac·fcd), fcd = fck/1,5 (como A3: un aviso de orden de magnitud, no una comprobación de norma). */
  nu: number;
  Nd: number;
  comb: string;
}

export interface FilaPilar {
  pilar: string;
  /** Planta de la cabeza del tramo y de su base. */
  planta: string;
  tramo: TramoEnvolvente;
  /** Sólo en los tramos de hormigón. */
  nu: AxilReducido | null;
  giro: number;
}

export const LIMITE_AXIL_REDUCIDO = UMBRALES.axilReducido;

/** Los tramos de un pilar con sus extremos (`pieza`) y su ν: las filas del cuadro de pilares y los colores de su 3D. */
export function filasPilarQ(q: Consultas, conj: ConjuntoCombinaciones, id: string): Resultado<FilaPilar[]> {
  const p = pieza(q, conj, id);
  if (!p.valido) return p;
  const r = q.pilar(id);
  if (!r.valido) return r;
  const f = q.fisico;
  const tramos = (p.valor as { tramos: TramoEnvolvente[] }).tramos;
  return {
    valido: true,
    valor: r.valor.map((t, i) => {
      const sec = f.secciones.find((x) => x.id === t.seccion);
      const mat = sec && f.materiales.find((m) => m.id === sec.material);
      let nu: AxilReducido | null = null;
      if (sec && mat && mat.tipo === "hormigon") {
        const fcd = (mat.fck / 1.5) * 1000;
        conj.factores.forEach((fa, kc) => {
          for (const e of [t.base.esfuerzos, t.cabeza.esfuerzos]) {
            const N = q.combinar(e, 6, fa)[0]!;
            const x = -N / (areaSeccion(sec) * fcd);
            if (!nu || x > nu.nu) nu = { nu: x, Nd: -N, comb: conj.nombres[kc]! };
          }
        });
      }
      return { pilar: id, planta: t.planta, tramo: tramos[i]!, nu, giro: t.giro };
    }),
  };
}

/** La mayor compresión de un tramo (el N más negativo de la base y la cabeza), con su combinación: la columna N del cuadro. */
export function compresionTramo(f: FilaPilar): { v: number; comb: string; donde: "base" | "cabeza" } | null {
  const a = f.tramo.base["N-"];
  const b = f.tramo.cabeza["N-"];
  const x = (e: { comb: string; esfuerzos: number[] }, donde: "base" | "cabeza") => ({ v: e.esfuerzos[0]!, comb: e.comb, donde });
  if (!a && !b) return null;
  return !b || (a && a.esfuerzos[0]! <= b.esfuerzos[0]!) ? x(a!, "base") : x(b, "cabeza");
}

export interface DatosPilares {
  escena: EscenaPreparada;
  combinaciones: Combinaciones;
  /** Un tramo por pilar: el que tiene la cabeza en la planta. */
  filas: FilaPilar[];
}

export function datosPilares(s: Sesion, planta: string, e: EleccionCombinaciones, malla?: boolean): Resultado<DatosPilares> {
  const esc = s.escena(planta, { vista: "pilares-n", combinaciones: e, ...(malla ? { malla } : {}) });
  if (!esc.valido) return esc;
  const conj = s.conjunto(e, "esfuerzos");
  if (!conj.valido) return conj;
  const filas: FilaPilar[] = [];
  for (const p of s.proyecto.modelo.pilares ?? []) {
    const r = filasPilarQ(s.q!, conj.valor, p.id);
    if (!r.valido) continue;
    const fila = r.valor.find((x) => x.planta === planta);
    if (fila) filas.push(fila);
  }
  filas.sort((a, b) => (a.pilar < b.pilar ? -1 : a.pilar > b.pilar ? 1 : 0));
  return { valido: true, valor: { escena: esc.valor, combinaciones: resumenConjunto(conj.valor), filas } };
}

export function datosPilar(s: Sesion, id: string, e: EleccionCombinaciones): Resultado<{ combinaciones: Combinaciones; filas: FilaPilar[] }> {
  if (!s.q) return no("visor/sin-resultados", "No hay resultados de esta huella.");
  const conj = s.conjunto(e, "esfuerzos");
  if (!conj.valido) return conj;
  const r = filasPilarQ(s.q!, conj.valor, id);
  return r.valido ? { valido: true, valor: { combinaciones: resumenConjunto(conj.valor), filas: r.valor } } : r;
}

// ─── Reacciones por caso ────────────────────────────────────────────────────────────────────────

export interface ReaccionesCasos {
  casos: { id: string; nombre?: string }[];
  /** Los objetos con reacciones (los de `fem consultar reacciones`), en su orden; `R[k]`, [Fx, Fy, Fz, Mx, My, Mz] del caso k. */
  objetos: { id: string; tipo: "pilar" | "muro" | "apoyo" | "apoyo lineal"; planta: string; R: number[][]; /** MU2: en un muro, la reacción vertical por metro de la base de cada tramo, por caso (la media y la ventana de 1 m de más compresión). */ porMetro?: { tramo: number; largo: number; R: BasePorMetroComb[] }[] }[];
  /** Por caso, la suma de todas las reacciones (`totales` de la consulta): [Fx, Fy, Fz]. */
  totales: number[][];
}

/**
 * Las reacciones de cada objeto por caso (UI-11): la tabla con un caso por columna, como «Cargas en
 * cimentación» del informe; son las de `fem consultar reacciones --casos`.
 */
export function reaccionesPorCaso(s: Sesion): Resultado<ReaccionesCasos> {
  const q = s.q;
  if (!q) return no("visor/sin-resultados", "No hay resultados de esta huella.");
  const conj = conjuntoCombinaciones(q, { tipo: "casos" });
  if (!conj.valido) return conj;
  const r = reacciones(q, conj.valor, { todos: true, porMetro: true });
  if (!r.valido) return r;
  const f = q.fisico;
  const datos = new Map<string, { tipo: ReaccionesCasos["objetos"][number]["tipo"]; planta: string }>();
  for (const x of f.pilares ?? []) datos.set(x.id, { tipo: "pilar", planta: x.desde });
  for (const x of f.muros ?? []) datos.set(x.id, { tipo: "muro", planta: x.desde });
  for (const x of f.apoyos ?? []) datos.set(x.id, { tipo: "apoyo", planta: x.planta });
  for (const x of f.apoyosLineales ?? []) datos.set(x.id, { tipo: "apoyo lineal", planta: x.planta });
  return {
    valido: true,
    valor: {
      casos: f.casos.map((c) => ({ id: c.id, ...(c.nombre ? { nombre: c.nombre } : {}) })),
      objetos: r.valor.objetos.map((o) => ({ id: o.id, ...(datos.get(o.id) ?? { tipo: "apoyo" as const, planta: "" }), R: o.R.map((x) => [...x]), ...(o.porMetro ? { porMetro: o.porMetro } : {}) })),
      totales: r.valor.totales.map((t) => [...t.F]),
    },
  };
}

// ─── Desplomes ──────────────────────────────────────────────────────────────────────────────────

export interface DatosDesplomes {
  combinaciones: Combinaciones;
  /** Por planta, de arriba abajo (`fem consultar deriva`, A1). */
  plantas: DerivaPlanta[];
  /** Límite del desplome relativo de A3 (d/h). */
  limiteRelativo: number;
  /** La combinación del mayor desplome relativo de todas las plantas (la que se dibuja deformada). */
  pesima: string | null;
}

export function datosDesplomes(s: Sesion, e: EleccionCombinaciones): Resultado<DatosDesplomes> {
  const q = s.q;
  if (!q) return no("visor/sin-resultados", "No hay resultados de esta huella.");
  const conj = s.conjunto(e, "desplazamientos");
  if (!conj.valido) return conj;
  const d = deriva(q, conj.valor);
  if (!d.valido) return d;
  let pesima: { x: number; comb: string } | null = null;
  for (const p of d.valor) if (p.desplome && (!pesima || p.desplome.v > pesima.x)) pesima = { x: p.desplome.v, comb: p.desplome.comb };
  return { valido: true, valor: { combinaciones: resumenConjunto(conj.valor), plantas: d.valor, limiteRelativo: UMBRALES.desplome, pesima: pesima?.comb ?? null } };
}

// ─── 3D ─────────────────────────────────────────────────────────────────────────────────────────

/** Tipos de barra en la geometría 3D. */
export const TIPOS_BARRA = ["pilar", "viga", "vigueta", "otra"] as const;

export interface Geometria3D {
  /** x, y, z de cada nudo del modelo analítico (m). */
  nudos: Float32Array;
  /** Nudos de cada barra (pares) y su tipo (índice de TIPOS_BARRA) y planta (índice; la de su cabeza en los pilares). */
  barras: Uint32Array;
  tipoBarra: Uint8Array;
  plantaBarra: Uint16Array;
  /** Nudos de cada lámina (cuatro) y su planta (las de muro, la de su nudo más alto). */
  laminas: Uint32Array;
  plantaLamina: Uint16Array;
  /** 0, no; 1, de hormigón; 2, de fábrica. */
  esMuro: Uint8Array;
  plantas: string[];
  /**
   * I3: el objeto físico de cada barra y de cada lámina (índices en `objetos`), para los filtros: la
   * pieza de una barra (el paño, en una vigueta), la losa o el muro de una lámina; −1 (0xffffffff) si
   * no tiene (una barra auxiliar).
   */
  objetos: string[];
  objetoBarra: Uint32Array;
  objetoLamina: Uint32Array;
}

export function geometria3D(s: Sesion): Resultado<Geometria3D> {
  const c = s.compilado;
  if (!c) return no("visor/no-compila", "El modelo no compila.");
  const m = c.modelo;
  const plantas = s.proyecto.modelo.plantas.map((p) => p.id);
  const idx = new Map(plantas.map((p, i) => [p, i]));
  const nudos = new Float32Array(3 * m.nudos.length);
  m.nudos.forEach((n, i) => nudos.set([n.x, n.y, n.z], 3 * i));
  const plantaNudo = (n: number) => idx.get(c.mapeo.nudos[n]?.planta ?? "") ?? 0;
  const objetos: string[] = [];
  const indiceObj = new Map<string, number>();
  const objeto = (id: string | undefined) => {
    if (!id) return 0xffffffff;
    let k = indiceObj.get(id);
    if (k === undefined) {
      k = objetos.length;
      objetos.push(id);
      indiceObj.set(id, k);
    }
    return k;
  };
  const nb = m.barras?.length ?? 0;
  const objetoBarra = new Uint32Array(nb);
  const barras = new Uint32Array(2 * nb);
  const tipoBarra = new Uint8Array(nb);
  const plantaBarra = new Uint16Array(nb);
  (m.barras ?? []).forEach((b, i) => {
    barras.set(b.nudos, 2 * i);
    const mb = c.mapeo.barras[i]!;
    const t = TIPOS_BARRA.indexOf(mb.tipo as (typeof TIPOS_BARRA)[number]);
    tipoBarra[i] = t < 0 ? 3 : t;
    plantaBarra[i] = mb.tipo === "pilar" ? mb.tramo : Math.min(plantaNudo(b.nudos[0]), plantaNudo(b.nudos[1]));
    objetoBarra[i] = objeto(mb.pano ?? mb.pieza);
  });
  const nl = m.laminas?.length ?? 0;
  const laminas = new Uint32Array(4 * nl);
  const plantaLamina = new Uint16Array(nl);
  const esMuro = new Uint8Array(nl);
  const deFabrica = murosDeFabrica(s.proyecto.modelo);
  const objetoLamina = new Uint32Array(nl);
  (m.laminas ?? []).forEach((l, i) => {
    laminas.set(l.nudos, 4 * i);
    plantaLamina[i] = Math.min(...l.nudos.map(plantaNudo));
    const muro = c.mapeo.laminas?.[i]?.muro;
    esMuro[i] = !muro ? 0 : deFabrica.has(muro) ? 2 : 1;
    objetoLamina[i] = objeto(c.mapeo.laminas?.[i]?.muro ?? c.mapeo.laminas?.[i]?.losa);
  });
  return { valido: true, valor: { nudos, barras, tipoBarra, plantaBarra, laminas, plantaLamina, esMuro, plantas, objetos, objetoBarra, objetoLamina } };
}

export interface ExtremoDeformada {
  que: "mayor |u|" | "menor uz";
  /** mm: |u| o uz. */
  valor: number;
  nudo: number;
  /** El nudo sin deformar (m) y sus objetos físicos. */
  punto: [number, number, number];
  objeto: string;
}

export interface DatosDeformada {
  comb: string;
  etiqueta: string;
  /** ux, uy, uz de cada nudo (m). */
  u: Float32Array;
  /** El nudo con el mayor |u| y el del menor uz, con sus valores en doble precisión. */
  extremos: ExtremoDeformada[];
}

/** Desplazamientos ux, uy, uz de cada nudo en una combinación (m), y sus extremos. */
export function desplazamientos(s: Sesion, e: EleccionCombinaciones): Resultado<DatosDeformada> {
  const q = s.q;
  if (!s.casos || !q) return no("visor/sin-resultados", "No hay resultados de esta huella.");
  // Los casos base de las consultas (VS3: con el sismo del programa, también los modos)
  const casos = q.casos;
  const conj = s.conjunto(e, "desplazamientos");
  if (!conj.valido) return conj;
  if (conj.valor.factores.length !== 1) return no("visor/una-combinacion", "La deformada es de una sola combinación.");
  const partes = q.sup.partes(conj.valor.factores[0]!);
  const fl = partes.lineal;
  // VS-o: con el sismo del programa, cada desplazamiento sale de combinar los modos por separado y sin
  // signo propio: juntos no son una forma de la estructura, así que no se dibujan (la de cada modo, en Modal)
  if (partes.espectrales.length) return no("visor/deformada-sismo", `${conj.valor.nombres[0]} lleva el sismo del programa: cada desplazamiento sale de combinar los modos por separado, sin signo propio, y juntos no son una deformada de la estructura. La forma de cada modo está en Resultados · Modal; los desplazamientos y los desplomes de la combinación, en la tabla.`);
  const n = casos[0]!.u.length / 6;
  const u = new Float32Array(3 * n);
  let [nmax, umax, nmin, zmin] = [-1, -1, -1, Infinity];
  for (let i = 0; i < n; i++) {
    const w = [0, 0, 0];
    for (let a = 0; a < 3; a++) {
      let v = 0;
      for (let k = 0; k < fl.length; k++) if (fl[k]) v += fl[k]! * casos[k]!.u[6 * i + a]!;
      u[3 * i + a] = v;
      w[a] = v;
    }
    const m = Math.hypot(w[0]!, w[1]!, w[2]!);
    if (m > umax) [nmax, umax] = [i, m];
    if (w[2]! < zmin) [nmin, zmin] = [i, w[2]!];
  }
  const c = s.compilado!;
  const ext = (que: ExtremoDeformada["que"], nudo: number, v: number): ExtremoDeformada => {
    const nd = c.modelo.nudos[nudo]!;
    const m = c.mapeo.nudos[nudo];
    return { que, valor: v * 1000, nudo, punto: [nd.x, nd.y, nd.z], objeto: m?.maestro ? (m.planta ?? "") : (m?.fisicos ?? []).join(", ") };
  };
  const extremos = [...(nmax >= 0 ? [ext("mayor |u|", nmax, umax)] : []), ...(nmin >= 0 && zmin < 0 ? [ext("menor uz", nmin, zmin)] : [])];
  return { valido: true, valor: { comb: conj.valor.nombres[0]!, etiqueta: conj.valor.etiquetas[0]!, u, extremos } };
}

// ─── Revisión ───────────────────────────────────────────────────────────────────────────────────

export interface DatosRevision {
  documento: Bloque[];
  comprobaciones: Pick<Comprobacion, "codigo" | "titulo" | "estado" | "peor">[];
  avisos: number;
  /** sha256 del informe en Markdown: el mismo de `fem revisar` (salvo con `pendiente`). */
  sha256: string;
  /** Sin el peso propio calculado o sin las comprobaciones del armado todavía (`provisional`): falta pedir la revisión final. */
  pendiente?: true;
  /** CO6: las comprobaciones del armado están sin hacer (la final las espera: antes, el pedido `revision-armado`, que las lleva por turnos). */
  armadoPendiente?: true;
}

/** CO6: el armado con el que se revisa (el del editor, como en Comprobación); sin él, el del proyecto abierto. */
export interface ArmadoRevision {
  armado?: ArmadoProyecto;
  datos?: DatosArmado;
  obraZapatas?: ObraZapatas;
}

/**
 * La revisión de A3, como `fem revisar`, hecha una vez por resultados: sólo depende de ellos (las
 * consultas son de un cálculo de una compilación de un proyecto), y en el edificio objetivo cuesta
 * varios segundos.
 *
 * `provisional`: sin el peso propio calculado, que es una compilación más (~2 s en el edificio
 * objetivo): la pantalla enseña el informe antes y pide después la final, que reutiliza lo
 * preparado de los resultados. Si la final ya está, se da ésa.
 *
 * `pesoCalculado`: el peso propio calculado ya hecho fuera (`pesoPropioCalculado` en el worker
 * anidado de la app, con el mismo modelo y las mismas opciones: los mismos bits), para la final.
 */
const REVISIONES = new WeakMap<object, { clave: string; valor: DatosRevision }>();
const PREPARADAS = new WeakMap<object, RevisionPreparada>();

/** Lo que identifica el armado de una revisión (cambia sin recalcular). */
export function armadoRevisionDe(s: Sesion, a: ArmadoRevision): Required<Pick<ArmadoRevision, "obraZapatas">> & ArmadoRevision {
  return { armado: a.armado ?? s.proyecto.armado, datos: a.datos ?? s.proyecto.obra?.armado, obraZapatas: a.obraZapatas ?? obraZapatasDeObra(s.proyecto.obra) };
}

export function datosRevision(s: Sesion, o: { provisional?: boolean; pesoCalculado?: Exclude<PesoCalculado, "pendiente"> } & ArmadoRevision = {}): Resultado<DatosRevision> {
  const q = s.q;
  const c = s.compilado;
  const cab = s.cabeceraResultados;
  if (!q || !c || !cab) return no("visor/sin-resultados", "No hay resultados de esta huella.");
  const ar = armadoRevisionDe(s, o);
  const clave = JSON.stringify([ar.armado ?? null, ar.datos ?? null, ar.obraZapatas]);
  const hecha = REVISIONES.get(q);
  if (hecha && hecha.clave === clave) return { valido: true, valor: hecha.valor };
  let prep = PREPARADAS.get(q);
  if (!prep) {
    prep = prepararRevision(s.calculo, c, q, {
      motor: s.motor,
      diagnosticos: [...c.diagnosticos, ...cab.diagnosticos],
      equilibrio: cab.casos.map((x) => ({ id: x.id, ...x.equilibrio })),
      ...(s.resumen ? { resumen: s.resumen } : {}),
    });
    PREPARADAS.set(q, prep);
  }
  // CO6: las comprobaciones del armado, de la caché de Comprobación; en la provisional, sólo si ya están
  const conArmado = conArmadoComprobable(ar.armado, q.fisico, ar.obraZapatas);
  const sinHacer = conArmado && faltanInforme(q, ar.armado, ar.datos, ar.obraZapatas) > 0;
  const armado = !conArmado ? undefined : o.provisional && sinHacer ? ("pendiente" as const) : (comprobacionesInforme(q, ar.armado, ar.datos, ar.obraZapatas) ?? undefined);
  const rev = componerRevision(s.calculo, c, prep, o.provisional ? "pendiente" : o.pesoCalculado, armado);
  const valor: DatosRevision = {
    documento: rev.documento,
    comprobaciones: rev.comprobaciones.map((x) => ({ codigo: x.codigo, titulo: x.titulo, estado: x.estado, ...(x.peor ? { peor: x.peor } : {}) })),
    avisos: rev.avisos.length,
    sha256: sha256(rev.markdown),
    ...((o.provisional && rev.pesoPropio) || armado === "pendiente" ? { pendiente: true as const } : {}),
    ...(armado === "pendiente" ? { armadoPendiente: true as const } : {}),
  };
  if (valor.pendiente) return { valido: true, valor };
  // (lo preparado se queda: con otro armado se compone otra vez, sin rehacer lo de los resultados)
  REVISIONES.set(q, { clave, valor });
  return { valido: true, valor };
}
