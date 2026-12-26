/**
 * Vistas del modelo físico de una planta (A4): `modelo`, `cargas` y `diagnosticos`. Sólo necesitan
 * el modelo físico, así que se dibujan también si no compila: toda búsqueda (planta, sección,
 * losa…) es defensiva, y lo que no se puede situar va a las notas.
 *
 * Qué hay en una planta:
 * - sus losas, paños, vigas, apoyos, apoyos lineales y bandas (`planta` = la planta);
 * - los pilares y muros que llegan a ella desde abajo (un tramo con la cabeza en ella), rellenos, y
 *   los que sólo arrancan de ella hacia arriba (su base), en contorno.
 *
 * Puro: sin IO.
 */
import { esFabrica, murosDeFabrica, piezaFabrica } from "../../compilador/fabrica.ts";
import { juntasPlanta } from "./aparejo.ts";
import { inclinacionFisico, planoDeLosa } from "../../compilador/inclinacion.ts";
import { sinSembrar } from "../../compilador/vientoForjados.ts";
import { seccionDePano } from "../../compilador/vigueta.ts";
import { fichaDeChapa } from "../../secciones/chapas.ts";
import { idAbaco, nerviosLosa, resolverAbacos } from "../../compilador/abacos.ts";
import { idHueco } from "../../editor/muros.ts";
import { tramosBorde } from "../../compilador/bordes.ts";
import { escaleraEnPlanta } from "../../compilador/plantaEscalera.ts";
import { centroEscalera, escalerasEnPlanta, primitivasEscalera } from "./escalera.ts";
import { geometriaFaldon } from "../../compilador/faldones.ts";
import { puntosBarra } from "../../compilador/barras.ts";
import { cotasPlantas } from "../../compilador/cotas.ts";
import { ejePilar, ejeSeccion, medidasSeccion } from "../../compilador/puntoFijo.ts";
import { conMedidas, contornoDibujo, geometriaZapata, idZapata, type Zapata } from "../../editor/zapatas.ts";
import { conMedidasEncepado, dibujoEncepado, idEncepado, type Encepado, type EncepadosDibujo } from "../../editor/encepados.ts";
import { conMedidasCombinada, geometriaCombinada, idCombinada, type ZapataCombinada } from "../../editor/combinadas.ts";
import { objetoVigaCimentacion, vigasCimentacionDibujo, type VigaCimentacion } from "../../editor/vigasCimentacion.ts";
import type { ZonaIncendio } from "../../comprobaciones/incendio/datos.ts";
import { idZonaIncendio } from "../../editor/zonasIncendio.ts";
import { dibujosCorridos, idEncepadoCorrido } from "../../editor/encepadosCorridos.ts";
import { contornoCorrida, cortesCorridas, idZapataCorrida, muroCimentado, type ZapataCorrida } from "../../editor/zapatasCorridas.ts";
import { puntoEnPoligono, puntoEnRegion, recorteRegionConvexo, trozosSegmento, type Region } from "../../compilador/poligonos.ts";
import type { CargaFisica, Losa, ModeloFisico, Muro, PanoUnidireccional, Pilar, Seccion, Vec2 } from "../../compilador/fisico.ts";
import type { Diagnostico } from "../../motor/diagnosticos.ts";
import { espesorLosaEn, huellasInglete, huellasVigas, tramosDe } from "../../visor/solido.ts";
import { formaSeccion } from "../../secciones/forma.ts";
import { areaSeccion, gammaMaterial, ppDePano, ppLosa } from "../sensatez.ts";

export { espesorLosaEn };
import { cargasCoincidentes, sumaCargas } from "./coincidentes.ts";
import { cargasEscaleras, textoCargaEscalera } from "./cargasEscalera.ts";
import { capaEjes, conSigno } from "./ejes.ts";
import { bandaPolilinea, cajaDe, dentro, longitud, momento2D, puntoEnPolilinea, puntoInterior, puntosDe, rayado, rotulo, type EntradaLeyenda, type Escena, type Estilo, type Primitiva } from "./escena.ts";

export const VISTAS_MODELO = ["modelo", "cargas", "diagnosticos"] as const;

/** Por id: el orden de dibujo (y con él el SVG y qué rótulo gana un solape) no depende del de las listas. */
export const porId = <T extends { id: string }>(xs: readonly T[]): T[] => [...xs].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

/** Lo que una vista necesita de la planta: qué hay en ella y dónde, por id. */
export class PlantaFisica {
  readonly f: ModeloFisico;
  readonly id: string;
  readonly k: number;
  readonly cota: number | null;
  private readonly indice = new Map<string, number>();
  private readonly cotas: (number | null)[];
  /** AC: el objeto de cada ábaco resuelto, por losa: su id de selección (el primero de los dados que lo forman) o la losa (los de sus pilares). */
  readonly objetosAbacos = new Map<string, string[]>();

  /** `sinAbacos`: sin resolver los ábacos (lo que sólo mira pilares y muros, que no cambian con ellos). */
  constructor(f: ModeloFisico, planta: string, o: { sinAbacos?: boolean } = {}) {
    // MA2: los ábacos que usa el compilador (los de los pilares y los unidos)
    const r: Pick<ReturnType<typeof resolverAbacos>, "porLosa" | "modelo"> = o.sinAbacos ? { porLosa: new Map(), modelo: f } : resolverAbacos(f);
    for (const [id, a] of r.porLosa) {
      const dados = (f.losas ?? []).find((l) => l.id === id)?.reticular?.abacos ?? [];
      this.objetosAbacos.set(
        id,
        a.abacos.map((p) => {
          const u = a.unidos.find((x) => x.poligono === p);
          const i = u ? Math.min(...u.origen.filter((o) => o.startsWith("ábaco ")).map((o) => Number(o.slice(6)) - 1)) : dados.indexOf(p);
          return Number.isFinite(i) && i >= 0 ? idAbaco(id, i) : id;
        }),
      );
    }
    this.f = r.modelo;
    f = this.f;
    this.id = planta;
    (f.plantas ?? []).forEach((p, i) => this.indice.set(p.id, i));
    this.k = this.indice.get(planta) ?? -1;
    this.cotas = cotasPlantas(f.plantas ?? []);
    this.cota = this.cotas[this.k] ?? null;
  }

  /** ¿Llega a la planta desde abajo (cabeza de un tramo en ella)? ¿Arranca de ella hacia arriba? Las plantas van de arriba abajo. */
  vertical(x: { desde: string; hasta: string }): { llega: boolean; arranca: boolean } {
    const a = this.indice.get(x.desde);
    const b = this.indice.get(x.hasta);
    if (a === undefined || b === undefined) return { llega: false, arranca: false };
    return { llega: b <= this.k && this.k < a, arranca: this.k === a && b < a };
  }

  /** Cota de una planta por su id. */
  cotaDe(id: string): number | null {
    const i = this.indice.get(id);
    return i === undefined ? null : (this.cotas[i] ?? null);
  }

  /** Cota de la planta de debajo de esta (null si es la más baja). */
  get cotaDebajo(): number | null {
    return this.cotas[this.k + 1] ?? null;
  }

  pilares(): { p: Pilar; llega: boolean; seccion: Seccion | undefined }[] {
    const r: { p: Pilar; llega: boolean; seccion: Seccion | undefined }[] = [];
    for (const p of porId(this.f.pilares ?? [])) {
      const { llega, arranca } = this.vertical(p);
      if (!llega && !arranca) continue;
      // La sección del tramo con la cabeza aquí (si llega) o en la planta de encima (si arranca)
      const cabeza = llega ? this.id : this.f.plantas[this.k - 1]?.id;
      const sid = p.tramos?.find((t) => t.planta === cabeza)?.seccion ?? p.seccion;
      r.push({ p, llega, seccion: this.f.secciones?.find((s) => s.id === sid) });
    }
    return r;
  }

  muros(): { m: Muro; llega: boolean }[] {
    const r: { m: Muro; llega: boolean }[] = [];
    for (const m of porId(this.f.muros ?? [])) {
      const { llega, arranca } = this.vertical(m);
      if (llega || arranca) r.push({ m, llega });
    }
    return r;
  }

  enPlanta<T extends { planta: string; id: string }>(xs: readonly T[] | undefined): T[] {
    return porId((xs ?? []).filter((x) => x.planta === this.id));
  }
}

export { ejeSeccion, medidasSeccion };

/** Huella en planta de la sección de un pilar (null si no se conoce): anillo o círculo, en el eje del tramo (PF). */
export function huellaSeccion(p: Pilar, s: Seccion | undefined): { anillo: Vec2[] } | { centro: Vec2; radio: number } | null {
  if (!s) return null;
  const m = medidasSeccion(s);
  const [cx, cy] = ejePilar(p, m);
  if (s.forma === "circular") return { centro: [cx, cy], radio: s.D / 2 };
  if (!m) return null;
  const { b, h } = m;
  // Canto h según ez (giro desde +X), ancho b según ey = (s, −c) (cabecera de fisico.ts)
  const g = (((p.giro ?? 0) % 360) + 360) % 360;
  const q = g / 90;
  const [c, sn] = Number.isInteger(q) ? ([[1, 0], [0, 1], [-1, 0], [0, -1]][q] as [number, number]) : [Math.cos((g * Math.PI) / 180), Math.sin((g * Math.PI) / 180)];
  const ez: Vec2 = [c, sn];
  const ey: Vec2 = [sn, -c];
  const esquina = (u: number, v: number): Vec2 => [cx + (u * h * ez[0]) / 2 + (v * b * ey[0]) / 2, cy + (u * h * ez[1]) / 2 + (v * b * ey[1]) / 2];
  return { anillo: [esquina(-1, -1), esquina(1, -1), esquina(1, 1), esquina(-1, 1)] };
}

/** Un perfil de acero (I del catálogo o de otra serie): en planta se dibuja con su forma, no con su caja. */
export const esPerfil = (s: Seccion | undefined): boolean => s?.forma === "I" || s?.forma === "perfil";

/**
 * Lo que se dibuja en planta de un pilar: la forma de su sección (un perfil de acero con su forma de
 * I, U, L o tubo, con el hueco como segundo anillo; antes, todos como el rectángulo de su caja) o su
 * huella (rectángulo o círculo). null si no se conoce. `huellaSeccion` sigue siendo su huella para
 * los enganches, las cotas y la geometría.
 */
export function anillosPilar(p: Pilar, s: Seccion | undefined): Vec2[][] | null {
  if (s && esPerfil(s)) {
    const fs = formaSeccion(s);
    if (fs) {
      const g = (((p.giro ?? 0) % 360) + 360) % 360;
      const q = g / 90;
      const [c, sn] = Number.isInteger(q) ? ([[1, 0], [0, 1], [-1, 0], [0, -1]][q] as [number, number]) : [Math.cos((g * Math.PI) / 180), Math.sin((g * Math.PI) / 180)];
      const [x, y] = ejeSeccion(p, s);
      // (v, u) de la sección: v según el ancho b (ey = (s, −c)), u según el canto h (ez, el giro)
      const a = (P: readonly Vec2[]) => P.map(([v, u]) => [x + v * sn + u * c, y - v * c + u * sn] as Vec2);
      return [a(fs.poligono), ...(fs.hueco ? [a(fs.hueco)] : [])];
    }
  }
  const h = huellaSeccion(p, s);
  return !h ? null : "anillo" in h ? [h.anillo] : [circulo(h.centro, h.radio)];
}

/** Ancho en planta de la sección de una viga (0 si no se conoce). */
/**
 * Las huellas de las vigas de una planta por su id, un cuadrilátero por tramo, con los tramos de cada
 * una y las esquinas de dos vigas unidos a inglete (`huellasVigas`, las del 3D sólido): sin el cuarto
 * exterior en blanco de una esquina de zunchos. Las de ancho nulo no tienen.
 */
export function huellasVigasPlanta(pl: PlantaFisica): Map<string, Vec2[][]> {
  const vs = pl.enPlanta(pl.f.vigas).map((v) => ({ id: v.id, puntos: v.puntos as Vec2[], b: anchoViga(pl.f.secciones?.find((x) => x.id === v.seccion)) })).filter((v) => v.b > 0);
  const r = new Map<string, Vec2[][]>();
  huellasVigas(vs).forEach((h, i) => r.set(vs[i]!.id, h));
  return r;
}

/** La huella de un muro (o de un hueco suyo, por su eje), un cuadrilátero por tramo unidos a inglete; cerrado si acaba donde empieza. */
export function huellaMuro(puntos: readonly Vec2[], espesor: number): Vec2[][] {
  const [a, z] = [puntos[0], puntos[puntos.length - 1]];
  const cerrado = puntos.length > 2 && !!a && !!z && Math.hypot(z[0] - a[0], z[1] - a[1]) <= 1e-9;
  return huellasInglete(tramosDe(puntos), espesor, cerrado);
}

/** Las juntas de un muro de fábrica en planta, a través de él: así no se confunde con uno de hormigón. */
export function juntasMuro(m: Pick<Muro, "puntos" | "espesor">): [Vec2, Vec2][] {
  const t = tramosDe(m.puntos);
  return huellaMuro(m.puntos, m.espesor).flatMap((q, i) => juntasPlanta(q, t[i]!.A, [t[i]!.A[0] + t[i]!.L * t[i]!.d[0], t[i]!.A[1] + t[i]!.L * t[i]!.d[1]]));
}

export function anchoViga(s: Seccion | undefined): number {
  if (!s) return 0;
  switch (s.forma) {
    case "rectangular":
      return s.b;
    case "T":
      return s.bw;
    case "circular":
      return s.D;
    case "I":
    case "perfil":
      return s.perfil.b * 1e-3;
    case "general":
      return s.b ?? 0;
  }
}

/**
 * Rótulo junto a una pieza de ancho `ancho` (m): a lo largo de ella, por encima de su borde (en los
 * ejes del texto) y, si no cabe, por debajo.
 */
function alLado(p: Vec2, d: Vec2, ancho: number): { p: Vec2; opciones: Partial<Extract<Primitiva, { tipo: "texto" }>> } {
  const g = giroTexto(d);
  const n: Vec2 = [-Math.sin((g * Math.PI) / 180), Math.cos((g * Math.PI) / 180)];
  const m = ancho / 2;
  return {
    p: [p[0] + n[0] * m, p[1] + n[1] * m],
    opciones: { giro: g, ancla: "medio", dy: -3, fondo: true, alternativas: [{ p: [p[0] - n[0] * m, p[1] - n[1] * m], dy: 12, ancla: "medio" }] },
  };
}

/** Ángulo de un texto a lo largo de una dirección, en (−90°, 90°]. */
export function giroTexto(d: Vec2): number {
  let a = (Math.atan2(d[1], d[0]) * 180) / Math.PI;
  if (a > 90) a -= 180;
  if (a <= -90) a += 180;
  return Math.round(a * 1000) / 1000;
}

/**
 * Sección y dirección del canto de un pilar rectangular no cuadrado, para su rótulo: a la escala de
 * un edificio entero la huella mide unos pocos px y no se ve hacia dónde va el canto h.
 */
function orientacion(p: Pilar, s: Seccion | undefined): string {
  const h = huellaSeccion(p, s);
  if (!h || !("anillo" in h) || !s) return "";
  const [a0, a1, a2] = h.anillo as [Vec2, Vec2, Vec2];
  if (Math.abs(Math.hypot(a1[0] - a0[0], a1[1] - a0[1]) - Math.hypot(a2[0] - a1[0], a2[1] - a1[1])) < 1e-9) return "";
  const g = ((((p.giro ?? 0) % 180) + 180) % 180);
  return ` ${SECCION(s)} ${g === 0 ? "hX" : g === 90 ? "hY" : `h${rotulo(g)}°`}`;
}

const SECCION = (s: Seccion | undefined): string => {
  if (!s) return "";
  switch (s.forma) {
    case "rectangular":
      return `${rotulo(s.b * 100)}×${rotulo(s.h * 100)}`;
    case "circular":
      return `Ø${rotulo(s.D * 100)}`;
    case "T":
      return `T ${rotulo(s.bf * 100)}×${rotulo(s.h * 100)}`;
    default:
      return s.id;
  }
};

// ─── Fondo: el modelo de la planta ──────────────────────────────────────────────────────────────

interface OpcionesFondo {
  /** Todo en gris, sin rótulos (el fondo de las cargas y los diagnósticos). Los ejes de replanteo no cambian. */
  atenuado: boolean;
  /** Las cadenas de cotas entre ejes (sólo en la vista `modelo`). */
  cotas?: boolean;
}

/** Las primitivas del modelo de la planta y las entradas de su leyenda. */
export function fondoModelo(pl: PlantaFisica, o: OpcionesFondo): { primitivas: Primitiva[]; leyenda: EntradaLeyenda[]; notas: string[] } {
  const f = pl.f;
  const P: Primitiva[] = [];
  const usados = new Set<Estilo>();
  const est = (e: Estilo): Estilo => {
    const r = o.atenuado ? (["pano-viguetas", "chapa-nervio", "vigueta", "barra", "apoyo-lineal", "banda", "hueco-aspa", "abaco-borde", "forjado-pendiente", "escalera-peldano", "escalera-subida", "fabrica-junta", "fabrica-junta-fina"].includes(e) ? "atenuado-linea" : "atenuado") : e;
    usados.add(r);
    return r;
  };
  const texto = (p: Vec2, t: string, prioridad: number, extra: Partial<Extract<Primitiva, { tipo: "texto" }>> = {}) => {
    if (!o.atenuado) P.push({ tipo: "texto", p, texto: t, tamano: 12, prioridad, clase: "id", ...extra });
  };
  const notas: string[] = [];

  // Losas y paños; su rótulo, lejos de las vigas de la planta (D-26)
  const ejesVigas = pl.enPlanta(f.vigas).map((v) => v.puntos as Vec2[]);
  // LI: hacia dónde sube cada forjado inclinado y las cotas de arriba y de abajo de su cara superior
  const inc = [...pl.enPlanta(f.losas), ...pl.enPlanta(f.panos)].some((x) => x.plano) ? inclinacionFisico(f) : null;
  const marcadas: { p: Vec2; z: number }[] = [];
  /** Dibuja la flecha y las cotas de un forjado inclinado con el rótulo en g; devuelve la flecha (vacía si es horizontal). */
  const pendiente = (x: Losa | PanoUnidireccional, anillos: Vec2[][], g: Vec2): Vec2[][] => {
    const plano = inc?.plano(x.id);
    if (!plano) return [];
    const flecha = flechaPendiente([plano.gx / plano.pendiente, plano.gy / plano.pendiente], anillos, ejesVigas, g);
    for (const t of flecha) P.push({ tipo: "linea", puntos: t, estilo: est("forjado-pendiente"), objeto: x.id });
    for (const c of cotasInclinado(anillos, ejesVigas, (q) => inc!.cotaLosa(x.id, q[0], q[1])!)) {
      // La de una cumbrera vale para sus dos faldones
      if (marcadas.some((m) => Math.abs(m.z - c.z) < IGUAL_COTA && Math.hypot(m.p[0] - c.borde[0], m.p[1] - c.borde[1]) < 1e-3)) continue;
      marcadas.push({ p: c.borde, z: c.z });
      const { p, ...resto } = c.sitios[0]!;
      texto(p, conSigno(c.z), 55, { ...resto, clase: "cota", ancla: "medio", fondo: true, giro: c.giro, alternativas: c.sitios.slice(1), objeto: x.id });
    }
    return flecha;
  };
  /** El símbolo de la dirección de un forjado con el rótulo en g, en su sitio más despejado: en cruz (una losa) o en una sola (un unidireccional). */
  const direccion = (x: Losa | PanoUnidireccional, anillos: Vec2[][], g: Vec2, grados: number, obstaculos: readonly Vec2[][], cruz: boolean): void => {
    if (o.atenuado) return;
    const r = 1.2; // medio rótulo, m, aproximado: sólo para no ponerse debajo
    const sitio = sitioDespejado(anillos, [...anillos.map((a) => [...a, a[0]!]), ...obstaculos, [[g[0] - r, g[1]], [g[0] + r, g[1]]] as Vec2[]]);
    if (sitio) for (const t of simboloDireccion(sitio.p, grados, x.contorno, sitio.d, cruz)) P.push({ tipo: "linea", puntos: t, estilo: est("forjado-direccion"), objeto: x.id });
  };
  for (const l of pl.enPlanta(f.losas)) {
    const anillos = [l.contorno as Vec2[], ...((l.huecos ?? []) as Vec2[][])];
    P.push({ tipo: "poligono", anillos, estilo: est(l.reticular ? "losa-reticular" : "losa"), objeto: l.id });
    // Los ejes de los nervios en la zona aligerada (sin los ábacos), por su punto de paso
    if (l.reticular && !o.atenuado) for (const t of nerviosLosa(l)) P.push({ tipo: "linea", puntos: t, estilo: est("nervio"), objeto: l.id });
    // Los ábacos, sólo en lo que cae en la losa, que es lo que cuenta el compilador (en una esquina,
    // un cuarto; en un borde, la mitad); uno no convexo, entero
    const region: Region = { contorno: l.contorno, huecos: l.huecos ?? [] };
    const objetos = pl.objetosAbacos.get(l.id);
    for (const [k, a] of ((l.reticular?.abacos ?? []) as Vec2[][]).entries()) {
      // AC: cada ábaco se elige solo (su id de selección; los de los pilares, con la losa)
      const objeto = objetos?.[k] ?? l.id;
      const dentro = recorteRegionConvexo(region, a);
      if (!dentro) {
        P.push({ tipo: "poligono", anillos: [a], estilo: est("abaco"), objeto });
        continue;
      }
      if (!dentro.length) continue;
      usados.add("abaco");
      P.push({ tipo: "poligono", anillos: dentro, estilo: est("abaco-relleno"), objeto });
      // El borde, sin los puentes del recorte: los lados del ábaco dentro de la losa y los de la losa
      // dentro del ábaco (el relleno tapa la mitad de su trazo)
      const lados = (p: readonly Vec2[], otros: readonly (readonly Vec2[])[], dentro: (q: Vec2) => boolean) => {
        for (let i = 0; i < p.length; i++)
          for (const s of trozosSegmento(p[i]!, p[(i + 1) % p.length]!, otros, dentro)) P.push({ tipo: "linea", puntos: s, estilo: est("abaco-borde"), objeto });
      };
      lados(a, anillos, (q) => puntoEnRegion(q, region));
      for (const p of anillos) lados(p, [a], (q) => puntoEnPoligono(q, a));
    }
    // Los huecos, con aspa (los de cuatro vértices: sus diagonales)
    for (const h of l.huecos ?? []) if (h.length === 4) for (const [a, b] of [[0, 2], [1, 3]] as const) P.push({ tipo: "linea", puntos: [h[a]!, h[b]!], estilo: est("hueco-aspa") });
    // El rótulo y el símbolo de su dirección (el eje 1; en un reticular, sus dos familias de nervios),
    // en el sitio más despejado: lejos de los bordes, las vigas, los ábacos y el rótulo
    const g = rotuloForjado(anillos, ejesVigas);
    const flecha = pendiente(l, anillos, g);
    direccion(l, anillos, g, l.eje1 ?? 0, [...ejesVigas, ...((l.reticular?.abacos ?? []) as Vec2[][]).map((a) => [...a, a[0]!]), ...flecha], true);
    texto(g, etiquetaLosa(l, inc?.plano(l.id)?.pendiente), 60, { negrita: true, ancla: "medio", fondo: true, tamano: 13 });
  }
  for (const p of pl.enPlanta(f.panos)) {
    const anillos = [p.contorno as Vec2[], ...((p.huecos ?? []) as Vec2[][])];
    P.push({ tipo: "poligono", anillos, estilo: est("pano"), objeto: p.id });
    const d: Vec2 = [Math.cos((p.direccion * Math.PI) / 180), Math.sin((p.direccion * Math.PI) / 180)];
    const ficha = p.chapa ? fichaDeChapa(p.chapa) : undefined;
    if (ficha && ficha.paso > 0) {
      // De chapa: una recta por nervio, en su sitio (el primero, a medio paso del borde, como en el 3D)
      const paso = ficha.paso / 1000;
      if (!o.atenuado) for (const [a, b] of rayado(anillos, d, paso, paso / 2)) P.push({ tipo: "linea", puntos: [a, b], estilo: est("chapa-nervio"), objeto: p.id });
    } else {
      // Unas rectas en la dirección de las viguetas, separadas lo bastante para verse (≥ 1/12 del paño)
      const [x0, y0, x1, y1] = cajaDe(p.contorno);
      const paso = Math.max(p.intereje, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 12 / p.intereje) * p.intereje);
      for (const [a, b] of rayado(anillos, d, paso)) P.push({ tipo: "linea", puntos: [a, b], estilo: est("pano-viguetas"), objeto: p.id });
    }
    const g = rotuloForjado(anillos, ejesVigas);
    const flecha = pendiente(p, anillos, g);
    // La flecha de su dirección: la de las viguetas o la de los nervios de la chapa
    direccion(p, anillos, g, p.direccion, [...ejesVigas, ...flecha], false);
    texto(g, etiquetaPano(p, seccionDePano(f, p), inc?.plano(p.id)?.pendiente), 60, { negrita: true, ancla: "medio", fondo: true, tamano: 13 });
  }

  // VC: los faldones de una cubierta de barras, sin relleno (debajo puede haber un forjado), con una flecha
  // hacia donde sube
  for (const x of pl.enPlanta(f.faldones)) {
    const anillos = [x.contorno as Vec2[], ...((x.huecos ?? []) as Vec2[][])];
    P.push({ tipo: "poligono", anillos, estilo: est("faldon"), objeto: x.id });
    for (const h of x.huecos ?? []) if (h.length === 4) for (const [a, b] of [[0, 2], [1, 3]] as const) P.push({ tipo: "linea", puntos: [h[a]!, h[b]!], estilo: est("hueco-aspa"), objeto: x.id });
    const g = geometriaFaldon(f, x);
    const p = rotuloForjado(anillos, ejesVigas);
    if (g.ok && !o.atenuado) {
      const [a, b] = g.valor.plano;
      const l = Math.hypot(a, b);
      const largo = Math.sqrt(g.valor.area) / 8;
      if (l > 1e-6) {
        const d: Vec2 = [a / l, b / l];
        const q: Vec2 = [p[0] + 1.5 * largo * d[0], p[1] + 1.5 * largo * d[1]];
        const fin: Vec2 = [q[0] + largo * d[0], q[1] + largo * d[1]];
        P.push({ tipo: "linea", puntos: [q, fin], estilo: est("faldon"), objeto: x.id }, { tipo: "flecha", p: fin, d, estilo: est("faldon"), objeto: x.id });
      }
    }
    texto(p, `${x.nombre ?? x.id}${x.abierta ? " · porche" : ""}${g.ok ? ` · ${rotulo(Math.round(g.valor.pendiente * 10) / 10)}°` : ""}`, 60, { negrita: true, ancla: "medio", fondo: true, tamano: 13 });
  }

  // ES3: las escaleras, dentro de su hueco
  for (const x of escalerasEnPlanta(f, pl.id)) P.push(...primitivasEscalera(f, x, pl.id, { estilo: est, rotulos: !o.atenuado }));

  // VC: las fachadas, como una línea por fuera de su recta con marcas hacia el lado del viento
  for (const x of pl.enPlanta(f.fachadas)) {
    if (!Array.isArray(x.puntos) || x.puntos.length !== 2) continue;
    const [a, b] = x.puntos;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!(L > 0)) continue;
    const t: Vec2 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const de = (s: number, d: number): Vec2 => [a[0] + s * t[0] + d * t[1], a[1] + s * t[1] - d * t[0]];
    const d = 0.28;
    P.push({ tipo: "linea", puntos: [de(0, 0), de(0, d), de(L, d), de(L, 0)], estilo: est("fachada"), objeto: x.id });
    if (!o.atenuado) {
      const n = Math.max(1, Math.round(L / 1.2));
      for (let i = 0; i < n; i++) P.push({ tipo: "linea", puntos: [de(((i + 0.5) * L) / n, d), de(((i + 0.5) * L) / n + 0.12, d + 0.16)], estilo: est("fachada"), objeto: x.id });
    }
    texto(de(L / 2, d + 0.3), x.nombre ?? x.id, 45, { ancla: "medio", giro: giroTexto(t), fondo: true, dy: Math.abs(t[0]) >= Math.abs(t[1]) ? (t[0] > 0 ? 8 : -4) : 0 });
  }

  // Vigas, con su ancho
  const huellas = huellasVigasPlanta(pl);
  for (const v of pl.enPlanta(f.vigas)) {
    const s = f.secciones?.find((x) => x.id === v.seccion);
    const b = anchoViga(s);
    if (b > 0) for (const q of huellas.get(v.id) ?? []) P.push({ tipo: "poligono", anillos: [q], estilo: est("viga"), objeto: v.id });
    else P.push({ tipo: "linea", puntos: v.puntos as Vec2[], estilo: est("vigueta"), objeto: v.id });
    // El rótulo, en el tramo más largo
    let mejor = 0;
    let sm = 0;
    let acum = 0;
    for (let i = 1; i < v.puntos.length; i++) {
      const l = Math.hypot(v.puntos[i]![0] - v.puntos[i - 1]![0], v.puntos[i]![1] - v.puntos[i - 1]![1]);
      if (l > mejor) [mejor, sm] = [l, acum + l / 2];
      acum += l;
    }
    const { p, d } = puntoEnPolilinea(v.puntos, sm);
    const al = alLado(p, d, b);
    texto(al.p, `${v.id} ${SECCION(s)}${v.posicion === "peraltada" ? " peraltada" : ""}`, 30, { ...al.opciones, tamano: 11 });
  }

  // Barras entre dos niveles (fase BN), en las plantas de sus dos extremos: su proyección en
  // discontinua, con una flecha hacia el extremo alto; una vertical, un círculo
  const nivel = new Map(f.plantas.map((p, i) => [p.id, i]));
  for (const b of f.barras ?? []) {
    if (b.inicio.planta !== pl.id && b.fin.planta !== pl.id) continue;
    const s = f.secciones?.find((x) => x.id === b.seccion);
    const [A, B]: [Vec2, Vec2] = [[b.inicio.x, b.inicio.y], [b.fin.x, b.fin.y]];
    const l = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (l === 0) {
      P.push({ tipo: "marca", p: A, forma: "circulo", radio: 4, estilo: est("barra"), objeto: b.id });
      texto(A, `${b.id} ${SECCION(s)}`, 30, { dx: 6, dy: -6, tamano: 11 });
      continue;
    }
    P.push({ tipo: "linea", puntos: [A, B], estilo: est("barra"), objeto: b.id });
    const d: Vec2 = [(B[0] - A[0]) / l, (B[1] - A[1]) / l];
    const M: Vec2 = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
    // El extremo alto, el de más cota (sin cotas, el de la planta de menor índice: van de arriba abajo)
    const AB = puntosBarra(f.plantas, b);
    const [ki, kf] = AB ? [-AB[0][2], -AB[1][2]] : [nivel.get(b.inicio.planta) ?? 0, nivel.get(b.fin.planta) ?? 0];
    if (Math.abs(ki - kf) > 1e-9 && !o.atenuado) P.push({ tipo: "flecha", p: M, d: ki < kf ? [-d[0], -d[1]] : d, estilo: "barra", objeto: b.id });
    const al = alLado(M, d, 0);
    texto(al.p, `${b.id} ${SECCION(s)}`, 30, { ...al.opciones, tamano: 11 });
  }

  // Muros: los que llegan, rellenos; los que arrancan, en contorno; los huecos del piso de debajo
  const deFabrica = murosDeFabrica(pl.f);
  for (const { m, llega } of pl.muros()) {
    for (const q of huellaMuro(m.puntos, m.espesor)) P.push({ tipo: "poligono", anillos: [q], estilo: est(`${deFabrica.has(m.id) ? "fabrica" : "muro"}-${llega ? "llega" : "arranca"}` as const), objeto: m.id });
    if (deFabrica.has(m.id) && !o.atenuado) for (const puntos of juntasMuro(m)) P.push({ tipo: "linea", puntos, estilo: est(llega ? "fabrica-junta" : "fabrica-junta-fina"), objeto: m.id });
    // MU1: cada hueco, su objeto (`<muro>/H<n>`), para elegirlo
    if (llega) for (const { i, eje } of huecosEnPiso(pl, m)) for (const q of huellaMuro(eje, m.espesor)) P.push({ tipo: "poligono", anillos: [q], estilo: est("muro-hueco"), objeto: idHueco(m.id, i) });
    // El rótulo, en el centro del tramo más largo (el centro de la polilínea de un núcleo cerrado cae en una esquina)
    let largo = 0;
    let sm = 0;
    let acum = 0;
    for (let i = 1; i < m.puntos.length; i++) {
      const l = Math.hypot(m.puntos[i]![0] - m.puntos[i - 1]![0], m.puntos[i]![1] - m.puntos[i - 1]![1]);
      if (l > largo) [largo, sm] = [l, acum + l / 2];
      acum += l;
    }
    const { p, d } = puntoEnPolilinea(m.puntos, m.puntos.length > 1 ? sm : longitud(m.puntos) / 2);
    const al = alLado(p, d, m.espesor);
    texto(al.p, `${m.id} · ${nombreMuro(pl.f, m)} ${rotulo(m.espesor * 100)}`, 40, al.opciones);
  }

  // Pilares
  for (const { p, llega, seccion } of pl.pilares()) {
    const h = huellaSeccion(p, seccion);
    const [cx, cy] = ejeSeccion(p, seccion);
    const e = est(llega ? "pilar-llega" : "pilar-arranca");
    const an = anillosPilar(p, seccion);
    if (!an) P.push({ tipo: "marca", p: [cx, cy], forma: "cuadrado", radio: 4, estilo: e, objeto: p.id });
    else P.push({ tipo: "poligono", anillos: an, estilo: e, objeto: p.id });
    // El rótulo, junto a una esquina de la huella; si no cabe, en otra
    const r = h ? ("anillo" in h ? Math.max(...h.anillo.map((q) => Math.max(Math.abs(q[0] - cx), Math.abs(q[1] - cy)))) : h.radio) : 0;
    texto([cx + r, cy + r], `${p.id}${orientacion(p, seccion)}`, 50, {
      dx: 3,
      dy: -3,
      negrita: true,
      alternativas: [
        { p: [cx - r, cy + r], dx: -3, dy: -3, ancla: "fin" },
        { p: [cx + r, cy - r], dx: 3, dy: 13 },
        { p: [cx - r, cy - r], dx: -3, dy: 13, ancla: "fin" },
      ],
    });
  }

  // Bandas (los apoyos, después de los ejes)
  for (const b of pl.enPlanta(f.bandas)) {
    const L = Math.hypot(b.hasta[0] - b.desde[0], b.hasta[1] - b.desde[1]);
    if (L === 0) continue;
    for (const q of bandaPolilinea([b.desde, b.hasta], b.ancho)) P.push({ tipo: "linea", puntos: [...q, q[0]!], estilo: est("banda"), objeto: b.id });
    texto(b.desde, b.id, 10, { dx: 4, dy: -4, color: "#6d28d9" });
  }

  // Los ejes de replanteo, encima del modelo
  const ejes = capaEjes(f, { cotas: !!o.cotas });
  P.push(...ejes.primitivas);
  notas.push(...ejes.notas);

  // Los apoyos, encima de los ejes y nunca atenuados: son condiciones de contorno, y uno sobre un eje
  // quedaba tapado por él
  const apoyos = capaApoyos(pl, { rotulos: !o.atenuado });
  P.push(...apoyos.primitivas);

  const leyenda: EntradaLeyenda[] = [];
  const entrada = (e: Estilo, t: string) => {
    if (usados.has(e)) leyenda.push({ estilo: e, texto: t });
  };
  entrada("losa", "Losa maciza (su nombre o el id y el canto, cm)");
  entrada("losa-reticular", "Forjado reticular, zona aligerada (su nombre o el id y canto+capa/intereje, cm)");
  const deLosa = "Direcciones de armado de la losa, en cruz: el eje 1 (X) y su perpendicular (Y); en un reticular, las de los nervios";
  const dePano = "Dirección de un unidireccional: la de sus viguetas o la de los nervios de su chapa";
  entrada("forjado-direccion", !pl.enPlanta(f.panos).length ? deLosa : pl.enPlanta(f.losas).length ? `${deLosa}. Con una sola flecha, la dirección de un unidireccional` : dePano);
  entrada("forjado-pendiente", "Hacia dónde sube un forjado inclinado; en sus bordes, la cota de su cara superior (m)");
  entrada("nervio", "Ejes de los nervios del reticular, por su punto de paso");
  entrada("abaco", "Ábaco macizo");
  entrada("hueco-aspa", "Hueco de losa (con aspa)");
  entrada("pano", usados.has("pano-viguetas") ? "Forjado unidireccional; las rayas, en la dirección de sus viguetas" : "Forjado unidireccional");
  entrada("chapa-nervio", "Nervios de la chapa, al paso de su ficha");
  entrada("faldon", "Faldón de una cubierta de barras y su pendiente; la flecha, hacia donde sube");
  entrada("escalera", "Escalera, con sus peldaños (tabicas × alto / huella, cm); la flecha, hacia donde sube");
  entrada("fachada", "Fachada que recoge el viento, con las marcas hacia fuera");
  entrada("viga", "Viga, con su ancho y su sección (cm)");
  entrada("vigueta", "Viga sin ancho conocido");
  entrada("barra", "Barra, en proyección; la flecha va hacia su extremo alto (un círculo: vertical)");
  entrada("pilar-llega", "Pilar que llega desde la planta de abajo, con su sección orientada. Si es rectangular, su rótulo da b×h (cm) y hacia dónde va el canto h: hX según X, hY según Y");
  entrada("pilar-arranca", "Pilar que arranca aquí hacia arriba");
  entrada("muro-llega", "Muro de hormigón que llega desde abajo");
  entrada("muro-arranca", "Muro de hormigón que arranca aquí hacia arriba");
  entrada("fabrica-llega", "Muro de ladrillo o de bloque, con sus juntas, que llega desde abajo");
  entrada("fabrica-arranca", "Muro de ladrillo o de bloque que arranca aquí hacia arriba");
  entrada("muro-hueco", "Hueco del muro en el piso de debajo");
  entrada("banda", "Banda de dimensionado");
  leyenda.push(...apoyos.leyenda, ...ejes.leyenda);
  return { primitivas: P, leyenda: o.atenuado ? [] : leyenda, notas };
}

// ─── Apoyos ─────────────────────────────────────────────────────────────────────────────────────

/** Triángulos de un apoyo lineal: su lado (m del dibujo) y su separación, como mucho. */
export const LADO_APOYO = 0.25;
export const PASO_APOYO = 1;

/** Lo que coacciona un apoyo, para su rótulo: «empotrado», «articulado» o sus GDL (ux uy uz rx ry rz). */
export function textoCoartados(c: readonly boolean[]): string {
  if (c.length === 6 && c.every(Boolean)) return "empotrado";
  if (c.length === 6 && c.slice(0, 3).every(Boolean) && !c.slice(3).some(Boolean)) return "articulado";
  return ["ux", "uy", "uz", "rx", "ry", "rz"].filter((_, i) => c[i]).join(" ");
}

/**
 * Los triángulos de un apoyo lineal en un dibujo plano: repartidos a lo largo de la polilínea a
 * `paso` como mucho, con el vértice en ella y la base a su derecha (en un alzado de izquierda a
 * derecha, debajo).
 */
export function triangulosApoyo(puntos: readonly Vec2[], lado = LADO_APOYO, paso = PASO_APOYO): Vec2[][] {
  const L = longitud(puntos);
  if (!(L > 0)) return [];
  const n = Math.max(1, Math.ceil(L / paso - 1e-9));
  const r: Vec2[][] = [];
  for (let i = 0; i < n; i++) {
    const { p, d } = puntoEnPolilinea(puntos, (L * (i + 0.5)) / n);
    const m: Vec2 = [d[1], -d[0]];
    const [h, w] = [lado, lado / 2];
    r.push([p, [p[0] + h * m[0] + w * d[0], p[1] + h * m[1] + w * d[1]], [p[0] + h * m[0] - w * d[0], p[1] + h * m[1] - w * d[1]]]);
  }
  return r;
}

/**
 * Los apoyos y apoyos lineales de una planta, en su color en todas las vistas (también sobre un
 * mapa o de fondo de las cargas): el puntual, un triángulo; el lineal, una línea con triángulos a un
 * lado. `rotulos`: su id y lo que coacciona.
 */
export function capaApoyos(pl: PlantaFisica, o: { rotulos: boolean }): { primitivas: Primitiva[]; leyenda: EntradaLeyenda[] } {
  const P: Primitiva[] = [];
  const leyenda: EntradaLeyenda[] = [];
  const lineales = pl.enPlanta(pl.f.apoyosLineales);
  for (const a of lineales) {
    const puntos = a.puntos as Vec2[];
    P.push({ tipo: "linea", puntos, estilo: "apoyo-lineal", objeto: a.id });
    for (const t of triangulosApoyo(puntos)) P.push({ tipo: "poligono", anillos: [t], estilo: "apoyo", objeto: a.id });
    if (!o.rotulos) continue;
    // El rótulo, del lado sin triángulos
    const { p, d } = puntoEnPolilinea(puntos, longitud(puntos) / 2);
    const g = giroTexto(d);
    const arriba = -Math.sin((g * Math.PI) / 180) * d[1] + Math.cos((g * Math.PI) / 180) * -d[0] > 0;
    P.push({ tipo: "texto", p, texto: `${a.id} · ${textoCoartados(a.coartados)}`, tamano: 12, giro: g, ancla: "medio", dy: arriba ? 16 : -6, fondo: true, prioridad: 45, clase: "dato", objeto: a.id });
  }
  const puntuales = pl.enPlanta(pl.f.apoyos);
  for (const a of puntuales) {
    P.push({ tipo: "marca", p: [a.x, a.y], forma: "triangulo", radio: 7, estilo: "apoyo", objeto: a.id });
    if (o.rotulos) P.push({ tipo: "texto", p: [a.x, a.y], texto: `${a.id} · ${textoCoartados(a.coartados)}`, tamano: 12, dx: 9, dy: 14, prioridad: 45, clase: "dato", objeto: a.id });
  }
  if (puntuales.length) leyenda.push({ estilo: "apoyo", texto: "Apoyo puntual, con lo que coacciona (ux uy uz rx ry rz; articulado, las tres u; empotrado, todo)" });
  if (lineales.length) leyenda.push({ estilo: "apoyo-lineal", texto: "Apoyo lineal, con triángulos a un lado y lo que coacciona" });
  return { primitivas: P, leyenda };
}

const circulo = (c: Vec2, r: number, n = 32): Vec2[] => Array.from({ length: n }, (_, i) => [c[0] + r * Math.cos((2 * Math.PI * i) / n), c[1] + r * Math.sin((2 * Math.PI * i) / n)] as Vec2);

/**
 * Dónde va el rótulo de un forjado (D-26: en el muestrario caía sobre el eje de una viga y su fondo la
 * tapaba). Su punto interior, si ninguna viga de la planta pasa cerca; si no, de los puntos de una
 * rejilla de 15 × 15 en su caja que caen en él (no en un hueco) lejos de su borde y de las vigas, el
 * más cercano al punto interior (si no hay ninguno, el más alejado de las vigas). La distancia en x
 * cuenta un cuarto, porque el rótulo es ancho y bajo: lo que tapa es una viga que va a lo largo de él.
 * No depende del orden de las listas.
 */
export function rotuloForjado(anillos: readonly (readonly Vec2[])[], vigas: readonly (readonly Vec2[])[]): Vec2 {
  const g = puntoInterior(anillos);
  const [x0, y0, x1, y1] = cajaDe(anillos[0]!);
  const [w, h] = [x1 - x0, y1 - y0];
  // La distancia de q al segmento ab, con x a un cuarto
  const dist = (q: Vec2, a: Vec2, b: Vec2): number => {
    const [ax, ay, bx, by, qx, qy] = [a[0] / 4, a[1], b[0] / 4, b[1], q[0] / 4, q[1]];
    const [dx, dy] = [bx - ax, by - ay];
    const l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((qx - ax) * dx + (qy - ay) * dy) / l2)) : 0;
    return Math.hypot(qx - ax - t * dx, qy - ay - t * dy);
  };
  const lejos = (q: Vec2, lineas: readonly (readonly Vec2[])[], cerrada: boolean): number => {
    let d = Infinity;
    for (const v of lineas) for (let i = cerrada ? 0 : 1; i < v.length; i++) d = Math.min(d, dist(q, v[i === 0 ? v.length - 1 : i - 1]!, v[i]!));
    return d;
  };
  const umbral = 0.1 * Math.min(w / 4, h);
  const dg = lejos(g, vigas, false);
  if (!(umbral > 0) || dg >= umbral) return g;
  let cerca: { q: Vec2; a: number } | null = null;
  let mejor: { q: Vec2; d: number; a: number } | null = null;
  const N = 15;
  for (let i = 1; i < N; i++)
    for (let j = 1; j < N; j++) {
      const q: Vec2 = [x0 + (w * i) / N, y0 + (h * j) / N];
      if (!dentro(q, anillos[0]!) || anillos.slice(1).some((x) => dentro(q, x)) || lejos(q, anillos, true) < umbral) continue;
      const d = lejos(q, vigas, false);
      const a = Math.hypot(q[0] - g[0], q[1] - g[1]);
      // Los empates, por la posición en la rejilla (el primero), que no depende del orden de las listas
      if (d >= umbral && (!cerca || a < cerca.a - 1e-9)) cerca = { q, a };
      if (!mejor || d > mejor.d + 1e-9 || (Math.abs(d - mejor.d) <= 1e-9 && a < mejor.a - 1e-9)) mejor = { q, d, a };
    }
  return cerca ? cerca.q : mejor && mejor.d > dg ? mejor.q : g;
}

/**
 * El rótulo de un forjado en planta: su `nombre`, si lo tiene (lo que el usuario quiera: «Reticular
 * 25+5/72»), o uno corto con el id y su tipo como se dice en obra: «L1 · 25+5/80» (reticular: canto
 * sin la capa + capa / intereje, en cm), «L2 · maciza 25», «F1 · 25+5/70» (unidireccional con vigueta
 * en T; con otra sección, «F1 · viguetas/70»). La dirección se ve en su símbolo, y el pp, en Propiedades.
 */
export function etiquetaLosa(l: Losa, pendiente?: number): string {
  const cm = (x: number) => rotulo(x * 100);
  const base = l.nombre ? l.nombre : l.reticular ? `${l.id} · ${cm(l.espesor - l.reticular.capa)}+${cm(l.reticular.capa)}/${cm(l.reticular.intereje)}` : `${l.id} · maciza ${cm(l.espesor)}`;
  return base + textoDesnivel(l.desnivel) + (pendiente === undefined ? textoPendiente(l) : porCiento(pendiente));
}

/**
 * Fase LI: la pendiente de una losa inclinada en su rótulo (« · 30 %»). Con un punto de su plano en
 * otra planta (una rampa), « · inclinada»: la pendiente depende de las cotas de las plantas (la planta
 * las sabe y la da).
 */
export function textoPendiente(l: Losa): string {
  if (!l.plano) return "";
  if (l.plano.some((q) => q.planta !== undefined && q.planta !== l.planta)) return " · inclinada";
  const pl = planoDeLosa(l, () => 0);
  if (!pl || "error" in pl) return "";
  return porCiento(pl.pendiente);
}

const porCiento = (p: number): string => ` · ${rotulo(100 * p, 3).replace(".", ",")} %`;

export function etiquetaPano(p: PanoUnidireccional, s: Seccion | undefined, pendiente?: number): string {
  const cm = (x: number) => rotulo(x * 100);
  const base = p.nombre ? p.nombre : p.chapa ? `${p.id} · ${p.chapa.perfil}/${cm(p.chapa.canto)}` : s?.forma === "T" ? `${p.id} · ${cm(s.h - s.hf)}+${cm(s.hf)}/${cm(p.intereje)}` : s && p.capa ? `${p.id} · ${s.id}+${cm(p.capa)}/${cm(p.intereje)}` : `${p.id} · viguetas/${cm(p.intereje)}`;
  return base + textoDesnivel(p.desnivel) + (pendiente === undefined ? "" : porCiento(pendiente));
}

/** Fase DN: el desnivel en el rótulo de un forjado, en m con su signo (« · −0,10»); nada sin él. */
export function textoDesnivel(d: number | undefined): string {
  if (!d) return "";
  // dos decimales, o tres si hacen falta (−0,125)
  const t = Math.abs(d).toFixed(3).replace(/0$/, "");
  return ` · ${d > 0 ? "+" : "−"}${t.replace(".", ",")}`;
}

/**
 * El símbolo de la dirección de una losa en su rótulo: una flecha doble según el eje 1 (maciza) y, en
 * un reticular, también según su perpendicular (las dos familias de nervios). Largo: un cuarto del
 * lado menor de la caja del forjado, entre 0,6 y 2,5 m.
 */
/**
 * El punto de una rejilla de 21 × 21 en la caja del forjado, dentro de él (no en un hueco), más alejado
 * de las polilíneas `obstaculos`, con esa distancia; los empates, el primero de la rejilla (no depende
 * del orden de las listas). null si ninguno cae dentro.
 */
function sitioDespejado(anillos: readonly (readonly Vec2[])[], obstaculos: readonly (readonly Vec2[])[]): { p: Vec2; d: number } | null {
  const [x0, y0, x1, y1] = cajaDe(anillos[0]!);
  const seg = (q: Vec2, a: Vec2, b: Vec2) => {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2)) : 0;
    return Math.hypot(q[0] - a[0] - t * dx, q[1] - a[1] - t * dy);
  };
  let mejor: { p: Vec2; d: number } | null = null;
  const N = 21;
  for (let i = 1; i < N; i++)
    for (let j = 1; j < N; j++) {
      const q: Vec2 = [x0 + ((x1 - x0) * i) / N, y0 + ((y1 - y0) * j) / N];
      if (!dentro(q, anillos[0]!) || anillos.slice(1).some((h) => dentro(q, h))) continue;
      let d = Infinity;
      for (const o of obstaculos) for (let k = 1; k < o.length; k++) d = Math.min(d, seg(q, o[k - 1]!, o[k]!));
      if (!mejor || d > mejor.d + 1e-9) mejor = { p: q, d };
    }
  return mejor;
}

/**
 * La dirección de un forjado: una flecha doble según `grados`. Con `cruz`, otra en su perpendicular: toda
 * losa se arma en las dos, maciza o reticular; un unidireccional trabaja sólo en la suya.
 */
function simboloDireccion(c: Vec2, grados: number, contorno: readonly Vec2[], holgura: number, cruz: boolean): Vec2[][] {
  const [x0, y0, x1, y1] = cajaDe(contorno);
  const l = Math.min(Math.max(0.6, Math.min(2.5, Math.min(x1 - x0, y1 - y0) / 4)) / 2, Math.max(0.3, 0.85 * holgura));
  const flecha = (g: number): Vec2[][] => {
    const d: Vec2 = [Math.cos((g * Math.PI) / 180), Math.sin((g * Math.PI) / 180)];
    const n: Vec2 = [-d[1], d[0]];
    const a: Vec2 = [c[0] - l * d[0], c[1] - l * d[1]];
    const b: Vec2 = [c[0] + l * d[0], c[1] + l * d[1]];
    const p = l * 0.25;
    const punta = (q: Vec2, s: number): Vec2[] => [
      [q[0] - s * p * d[0] + p * 0.5 * n[0], q[1] - s * p * d[1] + p * 0.5 * n[1]],
      q,
      [q[0] - s * p * d[0] - p * 0.5 * n[0], q[1] - s * p * d[1] - p * 0.5 * n[1]],
    ];
    return [[a, b], punta(b, 1), punta(a, -1)];
  };
  return cruz ? [...flecha(grados), ...flecha(grados + 90)] : flecha(grados);
}

/**
 * LI: la flecha de un forjado inclinado, según `sube` (la línea de máxima pendiente, hacia arriba; de
 * largo 1): el trazo y su punta. Entera dentro del forjado y, de una rejilla de 21 × 21 en su caja, en
 * el sitio más cercano al rótulo (en g) que deja 1,2 m libres con los bordes, las vigas y el rótulo; si
 * ninguno los deja, el más despejado. Mide casi la mitad de lo que mide el forjado en esa dirección (6 m, como mucho) y,
 * si no cabe, menos.
 */
function flechaPendiente(sube: Vec2, anillos: readonly (readonly Vec2[])[], vigas: readonly (readonly Vec2[])[], g: Vec2): Vec2[][] {
  const [x0, y0, x1, y1] = cajaDe(anillos[0]!);
  const ts = anillos[0]!.map((q) => q[0] * sube[0] + q[1] * sube[1]);
  const largo = Math.max(...ts) - Math.min(...ts);
  const libre = 1.2;
  const r = 1.6; // medio rótulo, m, aproximado
  const S: [Vec2, Vec2][] = [[[g[0] - r, g[1]], [g[0] + r, g[1]]]];
  for (const a of anillos) a.forEach((q, i) => S.push([a[(i || a.length) - 1]!, q]));
  for (const v of vigas) {
    for (let i = 1; i < v.length; i++) {
      const c = cajaDe([v[i - 1]!, v[i]!]);
      if (c[0] <= x1 && c[2] >= x0 && c[1] <= y1 && c[3] >= y0) S.push([v[i - 1]!, v[i]!]);
    }
  }
  const N = 21;
  const M = 6;
  let mejor: { q: Vec2; l: number; libre: number; d: number } | null = null;
  for (const parte of [0.45, 0.3, 0.18]) {
    const l = Math.min(6, parte * largo) / 2;
    mejor = null;
    for (let i = 1; i < N; i++)
      for (let j = 1; j < N; j++) {
        const q: Vec2 = [x0 + ((x1 - x0) * i) / N, y0 + ((y1 - y0) * j) / N];
        let hueco = libre;
        for (let k = 0; k <= M && hueco > 0; k++) {
          const s = l * ((2 * k) / M - 1);
          const x: Vec2 = [q[0] + s * sube[0], q[1] + s * sube[1]];
          if (!dentro(x, anillos[0]!) || anillos.slice(1).some((h) => dentro(x, h))) hueco = 0;
          else for (const [a, b] of S) hueco = Math.min(hueco, aSegmento(x, a, b));
        }
        if (hueco <= 0) continue;
        const d = Math.hypot(q[0] - g[0], q[1] - g[1]);
        // Los empates, el primero de la rejilla: no depende del orden de las listas
        if (!mejor || hueco > mejor.libre + 1e-9 || (hueco > mejor.libre - 1e-9 && d < mejor.d - 1e-9)) mejor = { q, l, libre: hueco, d };
      }
    // Entre dos de los puntos mirados no puede cruzar nada si a cada uno le queda libre medio paso
    if (mejor && mejor.libre >= Math.max(0.3, l / M)) break;
  }
  if (!mejor) return [];
  const { q, l } = mejor;
  const en = (s: number, t: number): Vec2 => [q[0] + s * sube[0] - t * sube[1], q[1] + s * sube[1] + t * sube[0]];
  const p = Math.min(0.45, 0.4 * l);
  return [
    [en(-l, 0), en(l, 0)],
    [en(l - p, 0.5 * p), en(l, 0), en(l - p, -0.5 * p)],
  ];
}

/** Distancia de q al segmento ab. */
function aSegmento(q: Vec2, a: Vec2, b: Vec2): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(q[0] - a[0] - t * dx, q[1] - a[1] - t * dy);
}

/** Dos cotas de un forjado inclinado son la misma, m (se rotulan al mm). */
const IGUAL_COTA = 5e-4;

/**
 * LI: las cotas de arriba y de abajo de un forjado inclinado: cada una, a lo largo del lado más largo
 * que está a nivel en ella y por dentro (a más de media viga del borde), en su medio o, si ahí llega
 * una viga (y casi siempre su pilar) o se solapa, en otros puntos suyos; sin un lado a nivel, junto al vértice. `borde` es el punto del
 * contorno que acota (el medio del lado o el vértice).
 */
function cotasInclinado(anillos: readonly (readonly Vec2[])[], vigas: readonly (readonly Vec2[])[], cota: (q: Vec2) => number): { z: number; borde: Vec2; giro: number; sitios: { p: Vec2; dx: number; dy: number }[] }[] {
  const c = anillos[0]!;
  const zs = c.map(cota);
  const DENTRO = 0.35;
  return [Math.max(...zs), Math.min(...zs)].map((z) => {
    const en = (i: number) => Math.abs(zs[i]! - z) < IGUAL_COTA;
    let lado: { a: Vec2; b: Vec2; l: number } | null = null;
    c.forEach((a, i) => {
      const b = c[(i + 1) % c.length]!;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (en(i) && en((i + 1) % c.length) && l > (lado?.l ?? 0) + 1e-9) lado = { a, b, l };
    });
    if (!lado) {
      const v = c[zs.findIndex((_, i) => en(i))]!;
      const g = puntoInterior(anillos);
      const d = Math.hypot(g[0] - v[0], g[1] - v[1]) || 1;
      return { z, borde: v, giro: 0, sitios: [0.8, 1.3, 1.8].map((s) => ({ p: [v[0] + (s * (g[0] - v[0])) / d, v[1] + (s * (g[1] - v[1])) / d] as Vec2, dx: 0, dy: 4 })) };
    }
    const { a, b, l } = lado as { a: Vec2; b: Vec2; l: number };
    const t: Vec2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const m = (s: number, d: number): Vec2 => [a[0] + s * l * t[0] - d * t[1], a[1] + s * l * t[1] + d * t[0]];
    const signo = dentro(m(0.5, 1e-3), c) ? 1 : -1;
    const giro = giroTexto(t);
    // ¿El interior queda por encima del texto? (en sus ejes, la y va hacia abajo)
    const arriba = signo * (Math.cos((giro * Math.PI) / 180) * t[0] + Math.sin((giro * Math.PI) / 180) * t[1]) > 0;
    // Una viga que llega al lado (no la que va por él) a menos de medio rótulo del punto
    const conViga = (q: Vec2) =>
      vigas.some((v) => v.some((y, i) => i > 0 && Math.abs((y[0] - v[i - 1]![0]) * t[1] - (y[1] - v[i - 1]![1]) * t[0]) > 0.1 * Math.hypot(y[0] - v[i - 1]![0], y[1] - v[i - 1]![1]) && aSegmento(q, v[i - 1]!, y) < 0.7));
    const ps = [0.5, 0.35, 0.65, 0.2, 0.8].map((s) => m(s, signo * DENTRO));
    return { z, borde: m(0.5, 0), giro, sitios: [...ps.filter((q) => !conViga(q)), ...ps.filter(conViga)].map((p) => ({ p, dx: 0, dy: arriba ? -4 : 13 })) };
  });
}

/** Tramos del eje de un muro (en planta) que ocupan sus huecos en el piso de debajo de la planta, con el índice de cada hueco. */
/** El nombre de lo que es un muro en su rótulo: «hormigón», «ladrillo» o «bloque». */
function nombreMuro(f: ModeloFisico, m: Muro): string {
  const x = f.materiales.find((y) => y.id === m.material);
  return esFabrica(x) ? piezaFabrica(x) : x?.tipo === "hormigon" ? "hormigón" : "muro";
}

function huecosEnPiso(pl: PlantaFisica, m: Muro): { i: number; eje: Vec2[] }[] {
  const zb = pl.cotaDe(m.desde);
  const [z0, z1] = [pl.cotaDebajo, pl.cota];
  if (zb === null || z0 === null || z1 === null) return [];
  const r: { i: number; eje: Vec2[] }[] = [];
  (m.huecos ?? []).forEach((h, k) => {
    if (!(zb + h.z1 > z0 + 1e-9 && zb + h.z0 < z1 - 1e-9)) return;
    // De una pieza, con los quiebros del muro que coge: en trozos, su contorno parecía una hilada
    const eje = [puntoEnPolilinea(m.puntos, h.desde).p];
    let s = 0;
    for (let i = 1; i < m.puntos.length; i++) {
      s += Math.hypot(m.puntos[i]![0] - m.puntos[i - 1]![0], m.puntos[i]![1] - m.puntos[i - 1]![1]);
      if (s > h.desde + 1e-6 && s < h.hasta - 1e-6) eje.push(m.puntos[i]!);
    }
    r.push({ i: k, eje: [...eje, puntoEnPolilinea(m.puntos, h.hasta).p] });
  });
  return r;
}

const titulo = (nombre: string | undefined) => nombre ?? "Proyecto";

export function cabeceraPlanta(pl: PlantaFisica): string {
  const p = pl.f.plantas[pl.k];
  return `Planta ${pl.id}${p?.nombre ? ` (${p.nombre})` : ""}${pl.cota !== null ? `, cota ${pl.cota >= 0 ? "+" : ""}${rotulo(pl.cota, 4)} m` : ""}`;
}

/** Caja de la planta: la de todo lo dibujado del modelo, para que todas sus vistas encuadren igual. */
export function cajaPlanta(prims: readonly Primitiva[]): [number, number, number, number] {
  return cajaDe(prims.filter((p) => p.tipo !== "texto").flatMap(puntosDe));
}

export interface DatosVista {
  nombre?: string;
  huella: string;
}

/** VC: una zona del viento en un faldón, para la planta de Cargas: su letra y su presión, kN/m² (negativa, succión). */
export interface ZonaVientoPlanta {
  zona: string;
  q: number;
  contornos: readonly (readonly Vec2[])[];
}

// ─── Vista «modelo» ─────────────────────────────────────────────────────────────────────────────

/** CO5: lo que se dibuja además en la vista «modelo»: las zapatas de los pilares (`armado.zapatas`, fuera del modelo). */
export interface ExtraModelo {
  zapatas?: Readonly<Record<string, Zapata>>;
  /** CO5-j: y las vigas de cimentación (`armado.vigasCimentacion`). */
  vigasCimentacion?: Readonly<Record<string, VigaCimentacion>>;
  /** ZC: y las zapatas combinadas (`armado.zapatasCombinadas`). */
  zapatasCombinadas?: Readonly<Record<string, ZapataCombinada>>;
  /** MU5: y las zapatas corridas de los muros (`armado.zapatasCorridas`). */
  zapatasCorridas?: Readonly<Record<string, ZapataCorrida>>;
  /** EP3: y los encepados de micropilotes (`armado.encepados`). */
  encepados?: EncepadosDibujo;
  /** IN: y las zonas de incendio de la obra (`obra.incendio.zonas`). */
  zonasIncendio?: readonly ZonaIncendio[];
}

/** IN: las zonas de incendio de la planta: su contorno y su rótulo («Garaje · R 120»). */
function capaIncendio(planta: string, zonas: readonly ZonaIncendio[] | undefined): Primitiva[] {
  const r: Primitiva[] = [];
  for (const z of zonas ?? []) {
    if (z.planta !== planta) continue;
    const objeto = idZonaIncendio(z.id);
    r.push({ tipo: "poligono", anillos: [z.contorno.map((p): Vec2 => [p[0], p[1]])], estilo: "zona-incendio", objeto });
    r.push({ tipo: "texto", p: puntoInterior([z.contorno]), texto: `${z.id} · R ${z.resistencia}`, tamano: 12, ancla: "medio", color: COLOR_INCENDIO, fondo: true, prioridad: 70, objeto });
  }
  return r;
}
const COLOR_INCENDIO = "#c2410c";

export function vistaModelo(f: ModeloFisico, planta: string, d: DatosVista, o: ExtraModelo = {}): Escena {
  const pl = new PlantaFisica(f, planta);
  const fondo = fondoModelo(pl, { atenuado: false, cotas: true });
  const z = o.zapatas || o.vigasCimentacion || o.zapatasCombinadas || o.zapatasCorridas || o.encepados ? capaZapatas(f, planta, o.zapatas ?? {}, o.vigasCimentacion, o.zapatasCombinadas, o.zapatasCorridas, o.encepados) : null;
  // Debajo de todo lo demás: el pilar y los ejes se ven encima de su zapata
  const inc = capaIncendio(planta, o.zonasIncendio);
  const primitivas = z || inc.length ? [...(z?.primitivas ?? []), ...fondo.primitivas, ...inc] : fondo.primitivas;
  return {
    titulo: titulo(d.nombre),
    cabecera: [cabeceraPlanta(pl), "Vista: modelo", `Huella ${d.huella.slice(0, 12)}`],
    primitivas,
    leyenda: [...(z?.leyenda ?? []), ...fondo.leyenda, ...(inc.length ? [{ estilo: "zona-incendio" as const, texto: "Zona con su resistencia al fuego (sólo cuenta en la comprobación de incendio)" }] : [])],
    notas: ["Ejes globales; m. Las vigas, muros y pilares, con su ancho y su sección; las vigas, por su eje.", ...(z?.notas ?? []), ...fondo.notas],
    extremos: [],
    caja: cajaPlanta(primitivas),
  };
}

/**
 * CO5: las zapatas de los pilares que arrancan en la planta, con su id de selección (`<pilar>/Z`):
 * su contorno (con sus linderos, girado con el pilar; sin medidas, uno provisional de trazo fino), un
 * rótulo con sus medidas y, si las lleva, sus vigas centradoras hasta el eje del pilar interior.
 */
export function capaZapatas(f: ModeloFisico, planta: string, zapatas: Readonly<Record<string, Zapata>>, vigas?: Readonly<Record<string, VigaCimentacion>>, combinadas?: Readonly<Record<string, ZapataCombinada>>, corridas?: Readonly<Record<string, ZapataCorrida>>, enc?: EncepadosDibujo): { primitivas: Primitiva[]; leyenda: EntradaLeyenda[]; notas: string[] } {
  const P: Primitiva[] = [];
  const usados = new Set<Estilo>();
  let provisionales = 0;
  for (const id of Object.keys(zapatas).sort()) {
    const z = zapatas[id]!;
    const g = geometriaZapata(f, id);
    if (!g || g.planta !== planta) continue;
    const c = contornoDibujo(g, z);
    const objeto = idZapata(id);
    const e: Estilo = c.provisional ? "zapata-provisional" : "zapata";
    usados.add(e);
    if (c.provisional) provisionales++;
    P.push({ tipo: "poligono", anillos: [c.contorno], estilo: e, objeto });
    // El rótulo, bajo el borde inferior del contorno
    const ys = c.contorno.map((q) => q[1]);
    const xs = c.contorno.map((q) => q[0]);
    const abajo: Vec2 = [(Math.min(...xs) + Math.max(...xs)) / 2, Math.min(...ys)];
    const t = conMedidas(z) ? `${rotulo(z.B)} × ${rotulo(z.L)} × ${rotulo(z.h)}` : "sin medidas";
    P.push({ tipo: "texto", p: abajo, texto: t, tamano: 11, prioridad: 30, dy: 12, ancla: "medio", clase: "id", objeto });
  }
  // EP3: los encepados, con sus micropilotes a escala, su id de selección (`<pilar>/E`) y su rótulo
  let sinMedidas = 0;
  for (const id of Object.keys(enc?.encepados ?? {}).sort()) {
    const e = enc!.encepados[id]!;
    const g = geometriaZapata(f, id);
    if (!g || g.planta !== planta) continue;
    const d = dibujoEncepado(g, e, enc!);
    const objeto = idEncepado(id);
    const estilo: Estilo = d.provisional ? "zapata-provisional" : "zapata";
    usados.add(estilo);
    if (d.provisional) sinMedidas++;
    else usados.add("micropilote");
    P.push({ tipo: "poligono", anillos: [d.contorno], estilo, objeto });
    for (const c of d.micropilotes) P.push({ tipo: "poligono", anillos: [Array.from({ length: 24 }, (_, i): Vec2 => [c[0] + d.radio * Math.cos((i * Math.PI) / 12), c[1] + d.radio * Math.sin((i * Math.PI) / 12)])], estilo: "micropilote", objeto });
    const [xs, ys] = [d.contorno.map((q) => q[0]), d.contorno.map((q) => q[1])];
    const t = conMedidasEncepado(e) ? `${e.n} micropilotes · h ${rotulo(e.h)}` : e.n !== undefined ? `${e.n} micropilotes · sin medidas` : "encepado sin medidas";
    P.push({ tipo: "texto", p: [(Math.min(...xs) + Math.max(...xs)) / 2, Math.min(...ys)], texto: t, tamano: 11, prioridad: 30, dy: 12, ancla: "medio", clase: "id", objeto });
  }
  // EP4: los encepados corridos de los muros (`<muro>/EC`), unidos en sus encuentros, con sus micropilotes
  let encepadosDeMuro = 0;
  for (const [id, d] of dibujosCorridos(f, enc)) {
    if (d.muro.desde !== planta || !d.planta.anillos.length) continue;
    const e = enc!.corridos![id]!;
    const objeto = idEncepadoCorrido(id);
    const estilo: Estilo = d.provisional ? "zapata-provisional" : "zapata";
    usados.add(estilo);
    if (d.provisional) sinMedidas++;
    else usados.add("micropilote");
    encepadosDeMuro++;
    P.push({ tipo: "poligono", anillos: d.planta.anillos, estilo, objeto });
    for (const c of d.micropilotes) P.push({ tipo: "poligono", anillos: [Array.from({ length: 24 }, (_, i): Vec2 => [c[0] + d.radio * Math.cos((i * Math.PI) / 12), c[1] + d.radio * Math.sin((i * Math.PI) / 12)])], estilo: "micropilote", objeto });
    const a0 = d.planta.trozos[0];
    if (!a0) continue;
    const [p0, p1] = [a0[0]!, a0[1]!];
    const t = d.micropilotes.length ? `${id} · ${d.micropilotes.length} micropilotes${e.h !== undefined ? ` · h ${rotulo(e.h)}` : ""}` : `${id} · encepado sin medidas`;
    P.push({ tipo: "texto", p: [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2], texto: t, tamano: 11, prioridad: 30, ancla: "medio", dy: -10, clase: "id", fondo: true, giro: giroTexto([p1[0] - p0[0], p1[1] - p0[1]]), objeto });
  }
  // ZC: las combinadas, con su id de selección (`<id>/ZC`) y su rótulo
  for (const id of Object.keys(combinadas ?? {}).sort()) {
    const z = combinadas![id]!;
    const g = geometriaCombinada(f, id, z);
    if (!g || g.planta !== planta) continue;
    const objeto = idCombinada(id);
    const e: Estilo = g.provisional ? "zapata-provisional" : "zapata";
    usados.add(e);
    if (g.provisional) provisionales++;
    P.push({ tipo: "poligono", anillos: [g.contorno], estilo: e, objeto });
    const ys = g.contorno.map((q) => q[1]);
    const xs = g.contorno.map((q) => q[0]);
    const abajo: Vec2 = [(Math.min(...xs) + Math.max(...xs)) / 2, Math.min(...ys)];
    const t = conMedidasCombinada(z) ? `${id} · ${rotulo(z.L)} × ${rotulo(z.B)} × ${rotulo(z.h)}` : `${id} · sin medidas`;
    P.push({ tipo: "texto", p: abajo, texto: t, tamano: 11, prioridad: 30, dy: 12, ancla: "medio", clase: "id", objeto });
  }
  // MU5: las zapatas corridas de los muros que arrancan en la planta, con su id de selección (`<muro>/ZK`):
  // de una pieza, unida en los quiebros del muro (o la común); sin medidas, con los vuelos provisionales
  let corridasConMedidas = 0;
  const juntas = cortesCorridas(f, corridas);
  for (const id of Object.keys(corridas ?? {}).sort()) {
    const z = corridas![id]!;
    const w = (f.muros ?? []).find((m) => m.id === id);
    if (!w || w.desde !== planta || !muroCimentado(f, w)) continue;
    const c = contornoCorrida(w, z, juntas.get(id));
    const objeto = idZapataCorrida(id);
    const e: Estilo = c.provisional ? "zapata-provisional" : "zapata";
    usados.add(e);
    if (c.provisional) provisionales++;
    else corridasConMedidas++;
    if (!c.anillos.length) continue;
    P.push({ tipo: "poligono", anillos: c.anillos, estilo: e, objeto });
    // El rótulo, a lo largo del primer tramo, en su lado izquierdo (apartado del rótulo del muro)
    const a0 = c.trozos[0];
    if (!a0) continue;
    const [p0, p1] = [a0[0]!, a0[1]!];
    const medio: Vec2 = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2];
    const ancho = (lado: "vueloIzquierda" | "vueloDerecha") => z.tramos?.["1"]?.[lado] ?? z[lado];
    const B = z.comun ? undefined : (ancho("vueloIzquierda") ?? 0) + w.espesor + (ancho("vueloDerecha") ?? 0);
    const t = c.provisional ? `${id} · sin medidas` : z.comun ? `${id} · común · h ${rotulo(z.h!)}` : `${id} · ${rotulo(B!)} × ${rotulo(z.h!)}`;
    P.push({ tipo: "texto", p: medio, texto: t, tamano: 11, prioridad: 30, ancla: "medio", dy: -10, clase: "id", fondo: true, giro: giroTexto([p1[0] - p0[0], p1[1] - p0[1]]), objeto });
  }
  // CO5-j: las vigas de cimentación, de cara a cara de las zapatas y con su eje hasta los pilares (la
  // centradora, con el trazo de siempre; la de atado, fino). Una centradora sin viga en el proyecto elige su zapata
  const vigasP: Primitiva[] = [];
  let sinSeccion = 0;
  for (const v of vigasCimentacionDibujo(f, { zapatas: zapatas as Record<string, Zapata>, ...(corridas ? { zapatasCorridas: corridas as Record<string, ZapataCorrida> } : {}), ...(vigas ? { vigasCimentacion: vigas as Record<string, VigaCimentacion> } : {}), ...(enc ? { encepados: enc.encepados as Record<string, Encepado>, ...(enc.micropilote ? { micropilote: enc.micropilote } : {}) } : {}) }, enc?.perforacion)) {
    if (v.planta !== planta) continue;
    const objeto = objetoVigaCimentacion(v);
    const eje: Estilo = v.centradora ? "centradora" : "viga-cimentacion-provisional";
    const e: Estilo = v.provisional ? "viga-cimentacion-provisional" : "viga-cimentacion";
    usados.add(eje);
    vigasP.push({ tipo: "linea", puntos: v.eje, estilo: eje, objeto });
    if (v.banda.length) {
      usados.add(e);
      if (v.provisional) sinSeccion++;
      vigasP.push({ tipo: "poligono", anillos: [v.banda], estilo: e, objeto });
    }
    if (v.id !== undefined || v.corrida) {
      const medio: Vec2 = [(v.eje[0][0] + v.eje[1][0]) / 2, (v.eje[0][1] + v.eje[1][1]) / 2];
      const nombre = v.id ?? `${v.de}–${v.a}`;
      vigasP.push({ tipo: "texto", p: medio, texto: !v.provisional && v.h !== undefined ? `${nombre} · ${rotulo(v.b)} × ${rotulo(v.h)}` : nombre, tamano: 11, prioridad: 28, ancla: "medio", clase: "id", fondo: true, objeto });
    }
  }
  // Debajo de las zapatas: la viga llega a su cara
  P.unshift(...vigasP);
  const leyenda: EntradaLeyenda[] = [];
  if (usados.has("micropilote")) leyenda.push({ estilo: "micropilote", texto: encepadosDeMuro ? "Encepado con sus micropilotes (Ø de perforación, a escala; h, el canto, m); no entra en el cálculo: el pilar o el muro van apoyados en su base" : "Encepado del pilar con sus micropilotes (Ø de perforación, a escala; h, el canto, m); no entra en el cálculo: el pilar va empotrado en su base" });
  const hayZapata = P.some((p) => p.tipo === "poligono" && p.estilo === "zapata" && !p.objeto?.endsWith("/E") && !p.objeto?.endsWith("/EC"));
  if (hayZapata) leyenda.push({ estilo: "zapata", texto: combinadas && Object.keys(combinadas).length ? "Zapata del pilar (B × L × h, m) o combinada (L × B × h); no entra en el cálculo: el pilar va empotrado en su base" : "Zapata del pilar (B × L × h, m); no entra en el cálculo: el pilar va empotrado en su base" });
  if (corridasConMedidas) leyenda.push({ estilo: "zapata", texto: "Zapata corrida del muro (ancho × canto del primer tramo, m); no entra en el cálculo: el muro va empotrado en su base" });
  if (usados.has("zapata-provisional")) leyenda.push({ estilo: "zapata-provisional", texto: sinMedidas ? "Zapata o encepado sin medidas (las propone Comprobación); el contorno es provisional" : "Zapata sin medidas (las propone Comprobación); el contorno es provisional" });
  if (usados.has("centradora")) leyenda.push({ estilo: "centradora", texto: "Viga centradora de la zapata, al pilar interior" });
  if (usados.has("viga-cimentacion")) leyenda.push({ estilo: "viga-cimentacion", texto: "Viga de cimentación (centradora o de atado), con su ancho; no entra en el cálculo" });
  if (usados.has("viga-cimentacion-provisional")) leyenda.push({ estilo: "viga-cimentacion-provisional", texto: "Viga de atado, por su eje; sin sección (la propone Comprobación), con un ancho provisional" });
  return {
    primitivas: P,
    leyenda,
    notas: [...(sinMedidas ? [`${sinMedidas === 1 ? "Un encepado" : `${sinMedidas} encepados`} sin medidas: su contorno es provisional.`] : []), ...(provisionales ? [`${provisionales} zapata${provisionales > 1 ? "s" : ""} sin medidas: su contorno es provisional.`] : []), ...(sinSeccion ? [`${sinSeccion} viga${sinSeccion > 1 ? "s" : ""} de cimentación sin sección: su ancho es provisional.`] : [])],
  };
}

// ─── Vista «cargas» ─────────────────────────────────────────────────────────────────────────────

/** Un vector de carga rotulado: sólo su Z si es vertical; si no, sus tres componentes. */
export const vector = (q: readonly number[]) => (q[0] === 0 && q[1] === 0 ? rotulo(q[2]!) : `(${q.map((x) => rotulo(x)).join("; ")})`);

/** Cómo se escribe un número en un rótulo de carga (`rotulo` en A4; la app pasa el suyo). */
type Numero = (x: number) => string;

/** Unas componentes con su nombre y su signo, sin las nulas («X = 1,5; Z = -2 kN/m²»). */
export function componentes(v: readonly number[], nombres: readonly string[], unidad: string, num: Numero = (x) => rotulo(x)): string {
  const partes = v.flatMap((x, i) => (x !== 0 ? [`${nombres[i]} = ${num(x)}`] : []));
  return `${partes.length ? partes.join("; ") : `${nombres[nombres.length - 1]} = 0`} ${unidad}`;
}

/**
 * El valor de una carga como se escribe (UI-2): una vertical, sin signo y con su flecha («↓ 2 kN/m²»
 * son 2 kN/m² hacia abajo, como se teclean); si no, sus componentes con su nombre y su signo, X, Y, Z
 * en ejes globales (Z hacia arriba) o, con `local`, x, y, z en los de la pieza.
 */
export function valorCarga(v: readonly number[], unidad: string, o: { local?: boolean; num?: Numero } = {}): string {
  const num = o.num ?? ((x: number) => rotulo(x));
  if (o.local) return `${componentes(v, ["x", "y", "z"], unidad, num)} locales`;
  if (v[0] === 0 && v[1] === 0 && v[2] !== 0) return `${v[2]! < 0 ? "↓" : "↑"} ${num(Math.abs(v[2]!))} ${unidad}`;
  return componentes(v, ["X", "Y", "Z"], unidad, num);
}

/** Una carga que varía de q a qb: «↓ 5 a 7 kN/m» si las dos son verticales en el mismo sentido; si no, las dos enteras. */
export function valorCargaVariable(q: readonly number[], qb: readonly number[] | undefined, unidad: string, o: { local?: boolean; num?: Numero } = {}): string {
  if (!qb) return valorCarga(q, unidad, o);
  const num = o.num ?? ((x: number) => rotulo(x));
  const vertical = (v: readonly number[]) => v[0] === 0 && v[1] === 0 && v[2] !== 0;
  if (!o.local && vertical(q) && vertical(qb) && Math.sign(q[2]!) === Math.sign(qb[2]!)) return `${q[2]! < 0 ? "↓" : "↑"} ${num(Math.abs(q[2]!))} a ${num(Math.abs(qb[2]!))} ${unidad}`;
  return `${valorCarga(q, unidad, o)} a ${valorCarga(qb, unidad, o)}`;
}

/** El rótulo del valor de una carga puntual: su fuerza y su momento (Mx, My, Mz globales). */
export const valorPuntual = (F: readonly number[] | undefined, M: readonly number[] | undefined, num?: Numero): string => [F && F.some((x) => x !== 0) ? valorCarga(F, "kN", num ? { num } : {}) : "", M && M.some((x) => x !== 0) ? componentes(M, ["Mx", "My", "Mz"], "kN·m", num) : ""].filter(Boolean).join(", ") || "0 kN";

/** Lo que se lee en un rótulo de carga (UI-2). */
export const NOTA_VALOR_CARGA = "↓ y ↑: una carga vertical, con el valor que se escribe (↓ 2 kN/m² son 2 kN/m² hacia abajo). Las demás, por sus componentes con su signo: X, Y, Z en ejes globales (Z hacia arriba) o x, y, z en los ejes de la pieza.";

/** Cargas de un caso en la planta, dibujadas sobre el modelo atenuado. */
export function vistaCargas(f: ModeloFisico, planta: string, caso: string, d: DatosVista, zonas: readonly ZonaVientoPlanta[] = []): Escena {
  const pl = new PlantaFisica(f, planta);
  const fondo = fondoModelo(pl, { atenuado: true });
  const P: Primitiva[] = [...fondo.primitivas];
  const notas: string[] = [];
  const usados = new Set<Estilo>();
  // VC: las zonas del viento de cada faldón, debajo de las cargas que dan en sus piezas
  for (const z of zonas) {
    const estilo: Estilo = z.q >= 0 ? "zona-viento-presion" : "zona-viento-succion";
    usados.add(estilo);
    for (const c of z.contornos) {
      P.push({ tipo: "poligono", anillos: [c as Vec2[]], estilo });
      P.push({ tipo: "texto", p: puntoInterior([c as Vec2[]]), texto: `${z.zona} · ${rotulo(Math.round(z.q * 100) / 100)} kN/m²`, tamano: 12, prioridad: 72, fondo: true, ancla: "medio", clase: "dato" });
    }
  }
  const c = f.casos.find((x) => x.id === caso);
  const poner = (p: Primitiva) => {
    if (p.tipo !== "texto") usados.add(p.estilo);
    P.push(p);
  };
  /**
   * R-27: el valor («↓ 2 kN/m²»), y el id de la carga aparte, como los de las piezas (clase `id`: en la
   * app, con zoom o con la carga elegida; antes cada rótulo repetía el id largo delante del valor y se
   * pisaban). Del lado del valor que se aleja de la pieza: encima si va encima, debajo si no.
   */
  const rot = (p: Vec2, id: string, valor: (g: CargaFisica) => string, g: CargaFisica, extra: Partial<Extract<Primitiva, { tipo: "texto" }>> = {}) => {
    const dy = extra.dy ?? 0;
    const lado = dy < 0 ? -1 : 1;
    // Varias en el mismo sitio: un rótulo con la suma y cuántas son; el id de cada una, con su valor
    const grupo = juntas.get(id);
    // VC: las que reparte el programa no llevan id (no se editan una a una): sólo el valor, y la suma si coinciden
    if (id.startsWith(`${caso}@`)) {
      if (!grupo || grupo.indexOf(g) === 0) poner({ tipo: "texto", p, texto: valor(grupo ? sumaCargas(grupo) : g), tamano: 12, prioridad: 70, fondo: true, clase: "dato", objeto: id, ...extra });
      return;
    }
    if (grupo) {
      const k = grupo.indexOf(g);
      if (k === 0) poner({ tipo: "texto", p, texto: `${valor(sumaCargas(grupo))} · ${grupo.length} cargas`, tamano: 12, prioridad: 70, fondo: true, clase: "dato", objeto: id, ...extra });
      poner({ tipo: "texto", p, texto: `${id} ${valor(g)}`, tamano: 11, prioridad: 40, clase: "id", objeto: id, ...extra, dy: dy + lado * 14 * (k + 1) });
      return;
    }
    // Otra distinta con el rótulo en el mismo punto (una zona dentro de un paño): una debajo de otra
    const sitio = `${Math.round(p[0] * 10)} ${Math.round(p[1] * 10)} ${dy}`;
    const n = enSitio.get(sitio) ?? 0;
    enSitio.set(sitio, n + 1);
    const y = dy + lado * 30 * n;
    poner({ tipo: "texto", p, texto: valor(g), tamano: 12, prioridad: 70, fondo: true, clase: "dato", objeto: id, ...extra, ...(n ? { dy: y } : {}) });
    poner({ tipo: "texto", p, texto: id, tamano: 11, prioridad: 40, clase: "id", objeto: id, ...extra, dy: y + lado * 14 });
  };
  const enSitio = new Map<string, number>();
  const vigas = new Map((f.vigas ?? []).map((v) => [v.id, v]));
  const losas = new Map((f.losas ?? []).map((l) => [l.id, l]));
  const panos = new Map((f.panos ?? []).map((p) => [p.id, p]));
  const faldones = new Map((f.faldones ?? []).map((p) => [p.id, p]));
  const pilares = new Map(pl.pilares().map((x) => [x.p.id, x]));
  const muros = new Map(pl.muros().map((x) => [x.m.id, x]));
  // El peso propio, que calcula el programa: debajo de las cargas del usuario y sin objeto (no se elige ni se edita)
  if (c?.pesoPropio) for (const x of pesoPropioPlanta(pl)) poner(x);
  let n = 0;
  // ES: lo que llevan las escaleras que llegan a la planta (en la de arranque, la que sale), que se elige con ellas
  for (const x of cargasEscaleras(f, caso)) {
    if (x.planta !== planta && x.desde !== planta) continue;
    n++;
    for (const t of x.trozos) poner({ tipo: "poligono", anillos: [t.contorno], estilo: c?.pesoPropio ? "peso-propio" : "carga-superficie", objeto: x.escalera });
    const p = puntoInterior([(x.trozos.find((t) => t.rellano) ?? x.trozos[0]!).contorno]);
    poner({ tipo: "texto", p, texto: `${c?.pesoPropio ? "pp " : ""}${textoCargaEscalera(x.trozos)}`, tamano: c?.pesoPropio ? 11 : 12, prioridad: c?.pesoPropio ? 30 : 70, fondo: true, ancla: "medio", clase: "dato", objeto: x.escalera });
    poner({ tipo: "texto", p, texto: x.escalera, tamano: 11, prioridad: 40, ancla: "medio", clase: "id", objeto: x.escalera, dy: 14 });
  }
  const delCaso = porId((f.cargas ?? []).filter((x) => x.caso === caso));
  const juntas = cargasCoincidentes(f, delCaso);
  for (const g of delCaso) {
    const antes = P.length;
    dibujarCarga(g);
    if (P.length > antes) n++;
  }
  function dibujarCarga(g: CargaFisica): void {
    switch (g.tipo) {
      case "superficie": {
        // Las del viento en un forjado inclinado, por sus zonas (`zonas`), que son las recortadas con él
        if (g.planta !== planta || (sinSembrar(g) && zonas.length)) return;
        const sobre = g.losa ? losas.get(g.losa) : g.pano ? panos.get(g.pano) : g.faldon ? faldones.get(g.faldon) : undefined;
        const anillos: Vec2[][] | null = g.zona ? [g.zona as Vec2[]] : sobre ? [sobre.contorno as Vec2[], ...((sobre.huecos ?? []) as Vec2[][])] : null;
        if (!anillos) {
          notas.push(`${g.id}: carga de superficie sin zona ni forjado que se pueda dibujar.`);
          return;
        }
        poner({ tipo: "poligono", anillos, estilo: "carga-superficie", objeto: g.id });
        const sufijo = g.zona && (g.losa || g.pano) ? ` (sólo en ${g.losa ?? g.pano})` : "";
        rot(puntoInterior(anillos), g.id, (x) => `${valorCarga((x as typeof g).q, "kN/m²")}${sufijo}`, g, { ancla: "medio" });
        return;
      }
      case "lineal": {
        if (g.planta !== planta) return;
        poner({ tipo: "linea", puntos: g.puntos as Vec2[], estilo: "carga-lineal", objeto: g.id });
        const { p, d: dir } = puntoEnPolilinea(g.puntos, longitud(g.puntos) / 2);
        rot(p, g.id, (x) => valorCarga((x as typeof g).q, "kN/m"), g, { giro: giroTexto(dir), ancla: "medio", dy: -8 });
        return;
      }
      case "borde": {
        // MA4: por los tramos del borde que la llevan, rotulada en el más largo
        if (f.losas?.find((l) => l.id === g.losa)?.planta !== planta) return;
        const tramos = tramosBorde(f, g) ?? [];
        for (const t of tramos) poner({ tipo: "linea", puntos: t, estilo: "carga-lineal", objeto: g.id });
        const largo = tramos.reduce<Vec2[] | null>((m, t) => (!m || longitud(t) > longitud(m) ? t : m), null);
        if (largo) {
          const { p, d: dir } = puntoEnPolilinea(largo, longitud(largo) / 2);
          rot(p, g.id, (x) => `${valorCarga((x as typeof g).q, "kN/m")} (borde)`, g, { giro: giroTexto(dir), ancla: "medio", dy: -8 });
        }
        return;
      }
      case "puntual": {
        if (g.planta !== planta) return;
        const F = g.F ?? [0, 0, 0];
        const h = Math.hypot(F[0], F[1]);
        poner({ tipo: "flecha", p: [g.x, g.y], d: h > 0 ? [F[0], F[1]] : null, abajo: F[2] <= 0, estilo: "carga-puntual", objeto: g.id });
        // Su momento: Mz en un arco (antihorario visto desde arriba) y (Mx, My), de doble punta
        if (g.M) for (const x of momento2D([g.x, g.y], g.M[2], [g.M[0], g.M[1]], "carga-puntual", g.id)) poner(x);
        rot([g.x, g.y], g.id, (x) => valorPuntual((x as typeof g).F, (x as typeof g).M), g, { dx: 10, dy: 18 });
        return;
      }
      case "viga": {
        const v = vigas.get(g.viga);
        if (!v || v.planta !== planta) return;
        const L = longitud(v.puntos);
        const [s0, s1] = [g.desde ?? 0, g.hasta ?? L];
        const tramo = Array.from({ length: 17 }, (_, i) => puntoEnPolilinea(v.puntos, s0 + ((s1 - s0) * i) / 16).p);
        poner({ tipo: "linea", puntos: tramo, estilo: "carga-pieza", objeto: g.id });
        const { p, d: dir } = puntoEnPolilinea(v.puntos, (s0 + s1) / 2);
        rot(p, g.id, (x) => valorCargaVariable((x as typeof g).q, (x as typeof g).qb, "kN/m", { local: g.ejes === "local" }), g, { giro: giroTexto(dir), ancla: "medio", dy: -9 });
        return;
      }
      case "pilar": {
        const x = pilares.get(g.pilar);
        if (!x || !x.llega) return;
        const p = x.p;
        const [px, py] = ejeSeccion(p, x.seccion);
        const horizontal = g.ejes === "global" ? Math.hypot(g.q[0], g.q[1]) > 0 : true;
        poner({ tipo: "flecha", p: [px, py], d: g.ejes === "global" && horizontal ? [g.q[0], g.q[1]] : null, abajo: true, estilo: "carga-pieza", objeto: g.id });
        rot([px, py], g.id, (y) => valorCargaVariable((y as typeof g).q, (y as typeof g).qb, "kN/m", { local: g.ejes === "local" }), g, { dx: 10, dy: 20 });
        return;
      }
      case "empuje": {
        const x = muros.get(g.muro);
        if (!x || !x.llega) return;
        poner({ tipo: "linea", puntos: x.m.puntos as Vec2[], estilo: "carga-pieza", objeto: g.id });
        const { p, d: dir } = puntoEnPolilinea(x.m.puntos, longitud(x.m.puntos) / 2);
        rot(p, g.id, (y) => `empuje por el lado ${g.lado}, ${rotulo((y as typeof g).p0)} a ${rotulo((y as typeof g).p1)} kN/m²`, g, { giro: giroTexto(dir), ancla: "medio", dy: 18 });
        return;
      }
    }
  }
  const leyenda: EntradaLeyenda[] = [];
  const entrada = (e: Estilo, t: string) => {
    if (usados.has(e)) leyenda.push({ estilo: e, texto: t });
  };
  entrada("zona-viento-presion", "Zona del faldón con presión del viento: su letra en el anejo D del DB SE-AE y la presión con el coeficiente de 10 m²; cada pieza lleva la de su área");
  entrada("zona-viento-succion", "Zona del faldón con succión (negativa: tira hacia fuera)");
  entrada("carga-superficie", "Carga de superficie (kN/m²), sobre su zona, su forjado o su faldón; la de una escalera, la de sus datos. Las que ocupan lo mismo se rotulan con su suma; las que se solapan en parte se suman donde se pisan");
  entrada("carga-lineal", "Carga lineal (kN/m)");
  entrada("carga-puntual", "Carga puntual (kN): círculo con punto si va hacia abajo, con aspa si va hacia arriba, flecha si es horizontal. Su momento (kN·m): Mz, un arco en su sentido (antihorario, positivo); (Mx, My), una flecha de doble punta (regla de la mano derecha)");
  entrada("carga-pieza", "Carga en una viga, un pilar que llega a la planta o un muro (kN/m o kN/m²)");
  entrada("peso-propio", "Peso propio de los forjados (kN/m²) y de las vigas (kN/m), calculado por el programa: se cambia en Modelo (el pp del forjado, su sección o su material)");
  if (!c) notas.push(`El caso «${caso}» no existe.`);
  else if (c.pesoPropio) notas.push("Este caso lleva el peso propio de la estructura, que calcula el programa: en gris, el de los forjados, las vigas y las escaleras (el de pilares y muros también cuenta, sin dibujar). Las cargas del usuario van mejor en un caso de cargas muertas.");
  notas.push(NOTA_VALOR_CARGA);
  const enBarras = delCaso.filter((g) => g.tipo === "barra" && (f.barras ?? []).some((b) => b.id === g.barra && (b.inicio.planta === planta || b.fin.planta === planta))).length;
  if (enBarras) notas.push(`Las cargas de las barras (${enBarras}) se ven en el 3D y en el alzado.`);
  if (!n && !enBarras) notas.push(c?.pesoPropio ? "Sin cargas del usuario en esta planta: sólo el peso propio." : "El caso no tiene cargas en esta planta.");
  return {
    titulo: titulo(d.nombre),
    cabecera: [cabeceraPlanta(pl), `Vista: cargas del caso ${caso}${c?.nombre ? ` (${c.nombre})` : ""}${c?.accion ? `, acción ${c.accion.tipo}` : ""}`, `Huella ${d.huella.slice(0, 12)}`],
    primitivas: P,
    leyenda,
    notas: [...notas, ...fondo.notas],
    extremos: [],
    caja: cajaPlanta(fondo.primitivas.length ? fondo.primitivas : P),
  };
}

/**
 * El peso propio de la planta como lo calcula el programa, para la vista de cargas del caso que lo
 * lleva: cada forjado con su pp (en un reticular, el de la zona aligerada y el de los ábacos) y cada
 * viga con γ·A, sin lo que el compilador descuenta por los solapes (C2-g). Sin objeto: no se elige.
 */
function pesoPropioPlanta(pl: PlantaFisica): Primitiva[] {
  // Con los ábacos de `abacosPilares` ya puestos (MA2)
  const f = pl.f;
  const P: Primitiva[] = [];
  const material = (id: string) => f.materiales.find((m) => m.id === id);
  const rot = (p: Vec2, t: string, extra: Partial<Extract<Primitiva, { tipo: "texto" }>> = {}) =>
    P.push({ tipo: "texto", p, texto: t, tamano: 11, prioridad: 30, fondo: true, clase: "dato", ...extra });
  const forjado = (x: Losa | PanoUnidireccional, texto: string | null) => {
    const anillos = [x.contorno as Vec2[], ...((x.huecos ?? []) as Vec2[][])];
    P.push({ tipo: "poligono", anillos, estilo: "peso-propio" });
    // Debajo del rótulo de una carga que esté en el mismo sitio
    if (texto) rot(puntoInterior(anillos), texto, { ancla: "medio", dy: 18 });
  };
  for (const l of porId(pl.enPlanta(f.losas))) {
    const m = material(l.material);
    if (!m) continue;
    const { pp, ppAbaco } = ppLosa(l, m);
    const abacos = l.reticular?.abacos ?? [];
    forjado(l, `pp ${valorCarga([0, 0, -pp], "kN/m²")}${abacos.length && ppAbaco !== pp ? ` (ábacos ${rotulo(ppAbaco)})` : ""}`);
  }
  for (const x of porId(pl.enPlanta(f.panos))) {
    const pp = ppDePano(f, x);
    forjado(x, pp === undefined ? null : `pp ${valorCarga([0, 0, -pp], "kN/m²")}`);
  }
  for (const v of porId(pl.enPlanta(f.vigas))) {
    const s = f.secciones.find((y) => y.id === v.seccion);
    const m = s && material(s.material);
    if (!s || !m) continue;
    const q = areaSeccion(s) * gammaMaterial(m);
    if (!(q > 0)) continue;
    P.push({ tipo: "linea", puntos: v.puntos as Vec2[], estilo: "peso-propio-linea" });
    const { p, d: dir } = puntoEnPolilinea(v.puntos, longitud(v.puntos) / 2);
    rot(p, `pp ${valorCarga([0, 0, -q], "kN/m")}`, { giro: giroTexto(dir), ancla: "medio", dy: 12 });
  }
  return P;
}

// ─── Vista «diagnosticos» ───────────────────────────────────────────────────────────────────────

/** Dónde se sitúa un objeto en la planta (null si no está en ella o no tiene sitio en planta). */
export function situar(pl: PlantaFisica, id: string): Vec2 | null {
  const f = pl.f;
  const p = pl.pilares().find((x) => x.p.id === id);
  if (p) return ejeSeccion(p.p, p.seccion);
  const m = pl.muros().find((x) => x.m.id === id);
  if (m) return puntoEnPolilinea(m.m.puntos, longitud(m.m.puntos) / 2).p;
  const v = pl.enPlanta(f.vigas).find((x) => x.id === id);
  if (v) return puntoEnPolilinea(v.puntos, longitud(v.puntos) / 2).p;
  const l = [...pl.enPlanta(f.losas), ...pl.enPlanta(f.panos), ...pl.enPlanta(f.faldones)].find((x) => x.id === id);
  if (l) return puntoInterior([l.contorno as Vec2[], ...((l.huecos ?? []) as Vec2[][])]);
  const fc = pl.enPlanta(f.fachadas).find((x) => x.id === id);
  if (fc) return [(fc.puntos[0][0] + fc.puntos[1][0]) / 2, (fc.puntos[0][1] + fc.puntos[1][1]) / 2];
  const es = escalerasEnPlanta(f, pl.id).find((x) => x.id === id);
  if (es) return centroEscalera(escaleraEnPlanta(f, es, pl.id));
  const a = pl.enPlanta(f.apoyos).find((x) => x.id === id);
  if (a) return [a.x, a.y];
  const al = pl.enPlanta(f.apoyosLineales).find((x) => x.id === id);
  if (al) return puntoEnPolilinea(al.puntos, longitud(al.puntos) / 2).p;
  const b = pl.enPlanta(f.bandas).find((x) => x.id === id);
  if (b) return [(b.desde[0] + b.hasta[0]) / 2, (b.desde[1] + b.hasta[1]) / 2];
  const g = (f.cargas ?? []).find((x) => x.id === id);
  if (g) {
    switch (g.tipo) {
      case "superficie":
        if (g.planta !== pl.id) return null;
        if (g.zona) return puntoInterior([g.zona as Vec2[]]);
        return situar(pl, g.losa ?? g.pano ?? g.faldon ?? "");
      case "lineal":
        return g.planta === pl.id ? puntoEnPolilinea(g.puntos, longitud(g.puntos) / 2).p : null;
      case "borde": {
        const t = f.losas?.find((l) => l.id === g.losa)?.planta === pl.id ? tramosBorde(f, g)?.[0] : undefined;
        return t ? puntoEnPolilinea(t, longitud(t) / 2).p : null;
      }
      case "puntual":
        return g.planta === pl.id ? [g.x, g.y] : null;
      case "viga":
        return situar(pl, g.viga);
      case "pilar":
        return situar(pl, g.pilar);
      case "empuje":
        return situar(pl, g.muro);
    }
  }
  return null;
}

/** Objetos físicos que nombra un diagnóstico: sus `ids` y los ids del modelo que cita su mensaje. */
function objetosDe(dg: Diagnostico, ids: ReadonlySet<string>): string[] {
  const r = new Set<string>((dg.ids ?? []).filter((x) => ids.has(x)));
  for (const m of dg.mensaje.matchAll(/«([^»]+)»/g)) if (ids.has(m[1]!)) r.add(m[1]!);
  return [...r];
}

/** Ids de todos los objetos del modelo. */
function idsModelo(f: ModeloFisico): Set<string> {
  const r = new Set<string>();
  for (const k of ["plantas", "pilares", "vigas", "apoyos", "losas", "apoyosLineales", "bandas", "muros", "panos", "faldones", "fachadas", "escaleras", "cargas", "casos", "secciones", "materiales"] as const) for (const x of (f[k] ?? []) as readonly { id: string }[]) r.add(x.id);
  return r;
}

/** Máximo de diagnósticos que se numeran en una planta. */
export const MAX_DIAGNOSTICOS_VISTA = 40;

/**
 * Diagnósticos sobre el modelo atenuado: una marca numerada en cada objeto de la planta que nombra
 * un error o un aviso; la lista, en la leyenda. Los que no nombran nada de la planta, sólo en la
 * lista si no se sitúan en ninguna planta (los del modelo entero).
 */
export function vistaDiagnosticos(f: ModeloFisico, planta: string, diagnosticos: readonly Diagnostico[], d: DatosVista): Escena {
  const pl = new PlantaFisica(f, planta);
  const fondo = fondoModelo(pl, { atenuado: true });
  const P: Primitiva[] = [...fondo.primitivas];
  const ids = idsModelo(f);
  const otras = (f.plantas ?? []).filter((p) => p.id !== planta).map((p) => new PlantaFisica(f, p.id));
  const plantaIds = new Set((f.plantas ?? []).map((p) => p.id));
  const lista: { n: number; dg: Diagnostico; aqui: boolean }[] = [];
  const marcas = new Map<string, { p: Vec2; ns: number[]; error: boolean }>();
  // En un orden que no depende del de las listas del modelo
  const clave = (x: Diagnostico) => `${x.codigo}|${x.mensaje}|${(x.ids ?? []).join(",")}`;
  const ordenados = [...diagnosticos].sort((a, b) => (clave(a) < clave(b) ? -1 : clave(a) > clave(b) ? 1 : 0));
  const errores = ordenados.filter((x) => x.severidad === "error");
  const avisos = ordenados.filter((x) => x.severidad === "aviso");
  for (const dg of [...errores, ...avisos]) {
    const objs = objetosDe(dg, ids);
    const aqui = objs.map((o) => [o, situar(pl, o)] as const).filter((x): x is readonly [string, Vec2] => x[1] !== null);
    if (!aqui.length) {
      // De otra planta (la nombra, o nombra algo que está en otra), no se lista aquí
      const plantas = objs.filter((o) => plantaIds.has(o));
      if (plantas.length && !plantas.includes(planta)) continue;
      if (!plantas.includes(planta) && objs.some((o) => otras.some((q) => situar(q, o) !== null))) continue;
    }
    if (lista.length >= MAX_DIAGNOSTICOS_VISTA) {
      lista.push({ n: 0, dg, aqui: false });
      continue;
    }
    const n = lista.filter((x) => x.n > 0).length + 1;
    lista.push({ n, dg, aqui: aqui.length > 0 });
    for (const [o, p] of aqui) {
      const m = marcas.get(o) ?? { p, ns: [], error: false };
      m.ns.push(n);
      m.error ||= dg.severidad === "error";
      marcas.set(o, m);
    }
  }
  for (const [o, m] of marcas) {
    P.push({ tipo: "marca", p: m.p, forma: "circulo", radio: 9, estilo: m.error ? "diagnostico-error" : "diagnostico-aviso", objeto: o });
    P.push({ tipo: "texto", p: m.p, texto: m.ns.join(","), tamano: 12, negrita: true, ancla: "medio", dy: 4, color: "#ffffff", prioridad: 100, objeto: o });
    P.push({ tipo: "texto", p: m.p, texto: o, tamano: 12, dx: 12, dy: -8, prioridad: 90, fondo: true, objeto: o });
  }
  const numerados = lista.filter((x) => x.n > 0);
  const leyenda: EntradaLeyenda[] = numerados.map((x) => ({
    estilo: x.dg.severidad === "error" ? "diagnostico-error" : "diagnostico-aviso",
    texto: `${x.n}. ${x.dg.codigo}${x.aqui ? "" : " (sin sitio en planta)"}: ${recortar(x.dg.mensaje, 150)}`,
  }));
  const resto = lista.length - numerados.length;
  const notas = [
    `${errores.length} errores y ${avisos.length} avisos en el modelo; aquí, los que nombran objetos de esta planta o de ninguna.`,
    ...(resto ? [`Otros ${resto} no se numeran: «fem validar» los da todos.`] : []),
    ...(numerados.length ? [] : ["Ningún error ni aviso en esta planta."]),
  ];
  return {
    titulo: titulo(d.nombre),
    cabecera: [cabeceraPlanta(pl), "Vista: diagnósticos (compilación y sensatez previa)", `Huella ${d.huella.slice(0, 12)}`],
    primitivas: P,
    leyenda,
    notas,
    extremos: [],
    caja: cajaPlanta(fondo.primitivas.length ? fondo.primitivas : P),
  };
}

const recortar = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
