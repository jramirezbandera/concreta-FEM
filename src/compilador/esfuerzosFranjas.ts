/**
 * Esfuerzos de las franjas de armado (fase F, `docs/fem3d/franjas.md` §2.3–§2.4): en cada estación
 * de cada franja de una losa (`franjas.ts`), los momentos medios por metro de su ancho y Wood–Armer
 * por combinación.
 *
 * Ejes de la franja: x a lo largo (d), z vertical hacia arriba e y = z × x. mx es el momento que la
 * flecta, positivo con tracción abajo (de vano), como el My de un corte o de una viga; my y mxy, los
 * de los campos en esos ejes (cabecera de modelo.ts). Sólo cuenta la losa (F-g): ni las vigas ni lo
 * que transmiten los enlaces (cortes con `soloLaminas`), ni las láminas rígidas de una huella, salvo
 * en el metro de un pilar lo que pasa por su huella (F3, abajo).
 *
 * Estaciones de una franja, por s = p·d creciente:
 * - **Caras** de los pilares (las rectas de `carasFranjas`, sembradas de lado a lado de la losa): por
 *   fuerzas nodales, del lado del vano (el de menor s en la cara de menor s de un pilar). Todas las
 *   franjas que cruzan la recta tienen esa estación, también las que no tocan el pilar.
 * - **Apoyos:** ejes de vigas y muros y apoyos lineales perpendiculares a d (ya son rectas de la
 *   malla), por fuerzas nodales y a cada lado, en las franjas que cubren al menos en la mitad del
 *   ancho que tienen en losa. Si su corte no sigue la malla (una viga que acaba dentro), no hay. En
 *   la cara de una viga, sin las ventanas de los pilares cuya huella cruza la cara (los que la viga
 *   tapa): lo de ahí es del metro del pilar, medido por el escalón desde esa misma recta (LV2 §14).
 * - **Paso:** cada PASO_ESTACIONES desde el comienzo de la losa en d, por campos.
 * Entre las dos caras de un pilar que toca la franja no hay estaciones: es el apoyo.
 *
 * Una recta corta todas las franjas de la losa a la vez:
 * - por fuerzas nodales, con lo que aporta cada lámina del lado tomado (`porLamina`), repartido entre
 *   las franjas por la parte de su lado sobre la recta que cae en cada una: los bordes de las franjas
 *   no siguen la malla, y así la suma de las franjas es el corte de toda la losa (exacto) y cada
 *   franja recibe lo de su ancho;
 * - por campos, con los tramos partidos en los bordes de las franjas (`quiebres`): la integral del
 *   campo SPR en el ancho de cada franja, con Gauss de 2 puntos por tramo (exacta en las láminas
 *   paralelogramo de la rejilla, donde el campo es cuadrático a lo largo de la recta).
 *
 * Momentos medios por caso: mx = ∫Mx/b con b el ancho de la franja que cae en losa (sin huecos,
 * huellas ni lo que se sale); my y mxy, medias del campo en ese ancho, en la recta de la estación
 * (a DELTA_MUESTRAS del lado tomado en una cara o un apoyo), salvo donde detrás de la recta hay un
 * borde rígido de la losa: el ancho de una viga que se une por sus caras, la huella de un pilar (la
 * ventana de su metro) o una línea de apoyo con algún giro coartado. Ahí van por una recta del lado
 * tomado a un canto de la losa de la cara, o a la mitad de lo que hay libre hasta el siguiente apoyo
 * (LV2-h, `refinamiento-vigas.md` §11–§12): junto a un borde así el torsor tiene una capa límite del
 * orden de un canto que la malla gruesa no ve y la fina resuelve despacio (a δ de la cara de una viga,
 * el |mxy| de Wood–Armer valía 0 con h = 0,75 y 6 kN·m/m con 0,125 en la misma estación; a un canto
 * es el del interior, el mismo en todas las mallas). Donde la losa sigue al otro lado de la recta (la
 * cara de franja lejos del pilar, una viga por su eje, un muro, un apoyo lineal articulado) no hay
 * capa y el campo a δ es el de siempre, igual en todas las mallas. Si en la recta a un canto no hay
 * losa en la franja (o en la ventana), se toma a δ. Cada estación dice a qué distancia se tomaron
 * (`distanciaMuestras`).
 *
 * En la cara de un pilar que toca la franja, los medios no son los de la franja sino los de una
 * ventana del mismo ancho centrada en el pilar (F-h): el pico del momento está sobre el pilar, y con
 * el reparto fijo un pilar partido entre dos franjas daba en cada una hasta un 35 % menos que el
 * metro centrado (criterio 4). Así la demanda junto a un pilar no depende de dónde caen los bordes
 * de las franjas. En un reticular, cada franja va centrada en un nervio (`franjasLosa`): el momento
 * de ese nervio es mx por el ancho de la franja (el intereje, salvo en las dos de los extremos), y
 * `fraccionAbaco` dice qué parte del ancho es maciza.
 *
 * El metro de un pilar va en su cara propia (F3). Si es mayor que el menor de su línea, la cara común
 * de C5-g cae dentro de su huella, y allí sólo contarían las láminas de los lados (un 50 % menos). Se
 * mide por un contorno en escalón, que siempre sigue la malla: la recta común a los lados de la
 * huella, con lo que transmite su enlace rígido a través de ella, y el momento trasladado a la cara
 * propia. Sólo difiere del corte recto por la cara propia en las tiras de losa entre las dos rectas.
 * Del enlace cuentan sólo sus esclavos del lado del vano (`soloEsclavos` del corte): lo que la losa da
 * al pilar por delante de la recta. Con su maestro también del lado del vano (un pilar con un punto
 * fijo, cuyo eje queda más allá de la recta), la suma del enlace, equilibrado, sobre casi todos sus
 * nudos daba casi cero: el metro del pilar de esquina de 40 × 40 con la esquina fija del ejemplo 11
 * salía con h ≥ 0,6 un 80–90 % bajo, sin aviso (fase PB, PB-8).
 * Entra también lo que la tira entre las dos rectas da a la cara de una viga según la franja, en los
 * nudos con losa flexible al lado (no bajo lo que asoma del pilar): en un pilar de esquina de 30 × 50
 * con la cara en el ancho de una viga, el momento llega al pilar por ahí (la viga, junto a su zona
 * rígida), y sin ello el metro salía con h = 0,75 un 52 % bajo, sin aviso (PB-11).
 * Si no se puede (sin enlace), la estación queda en la cara común con el aviso
 * `franja/cara-comun-dentro`.
 *
 * En la cara de cualquier otro pilar, el corte es el de la recta sin el enlace: desde la fase HR
 * (`huella-rigida.md`) sólo la huella y su borde son rígidos, así que el enlace no cruza la recta de
 * la cara. (Hasta entonces, los nudos de fuera a ≤ ε_snap de la huella eran rígidos, F2-9, y el metro
 * contaba lo que entraba por ellos con el mismo corte sin traslado, F3-d.)
 *
 * Un pilar sin cara de franja en una dirección (uno de borde, o uno que atraviesa una viga o un muro
 * según la transversal: `carasFranjas`) tiene también su metro en cada cara (SP-3, SP-4), en las
 * franjas que lo tocan: por la recta de la cara, si sigue la malla en su ventana (el corte de la
 * recta, como en las caras de franja), o
 * por el escalón desde una recta de la malla que atraviese su huella (la línea de apoyo de la viga o el
 * muro, o la cara común de otros pilares de su línea). Entre sus caras no hay estaciones. Antes la
 * franja sólo tenía allí la estación de apoyo en el eje, sin lo que pasa por la huella, y estaciones de
 * paso por campos pegadas a la esquina del pilar, que no convergen: con h = 0,75, el máximo salía hasta
 * un 40 % bajo. Sin ninguna de las dos, el aviso `franja/pilar-sin-cara` con la causa (circular o
 * girado, o su cara no sigue la malla), en las franjas que tocan cualquier pilar que se queda sin
 * estación en sus caras: antes se callaba en los que una viga cercana hacía pasar por apoyados
 * (F3.3, `docs/fem3d/spr-abacos.md` §14).
 *
 * Por la recta de la cara, sus láminas tienen que cubrir la ventana en la losa (salvo la huella y sus
 * nudos rígidos): el corte no ve una lámina que cruza la recta con el centroide fuera de su rectángulo,
 * y el medio salía de medio ancho. Por eso se corta con un margen más allá de la ventana, el mayor con
 * el que la recta sigue la malla (`margenesCara`). El corte directo y el escalón no miden lo mismo: en
 * la misma malla difieren un ~5 % por cara, hasta un ±10–13 % en los momentos que dimensionan (SP-6,
 * `docs/fem3d/spr-abacos.md` §10). Es el torsor que entra en la tira por los bordes de la ventana, que
 * el escalón no cuenta: sumado por campos cierra la diferencia en las mallas finas, pero con h ≥ 0,5 no
 * es fiable y no se suma (PB-12, `docs/fem3d/pilares-borde.md` §14; `lateralEscalon`, para medirlo).
 *
 * Junto a una esquina entrante de la losa (las de sus huecos y las cóncavas de su contorno) el momento
 * es singular: las estaciones que pasan a menos de máx(h, b/2) de una (b, el ancho nominal) dependen
 * de la malla y, pegadas a ella, no convergen. La franja lleva el aviso `franja/esquina-entrante` con
 * esos tramos (§12). No cuentan las que caen en la huella de un pilar o en el ancho de una viga (no en
 * su tira de borde): la losa no llega a ellas (§16).
 *
 * Wood–Armer (H34, C5-c a): por combinación, con los momentos medios. Una franja de la dirección 1
 * da la armadura de esa dirección (m*x en sus ejes) y una de la 2, la de la suya.
 *
 * Todo es lineal en los casos salvo Wood–Armer: los medios de una combinación son la combinación de
 * los de sus casos.
 *
 * **Losas inclinadas (fase LI, LI3; `docs/fem3d/losas-inclinadas.md` §10).** Las franjas se trazan en
 * planta, como todas: con el eje 1 según la línea de máxima pendiente o según la horizontal (LI-d, lo
 * exige `validar`), son rectángulos también en el plano de la losa. s y t siguen siendo coordenadas en
 * planta (p·d y p·n); `Franja.escala` da los metros reales de cada metro en planta a lo largo y a lo
 * ancho. Lo que cambia es el corte: su plano es perpendicular a la losa (x, la dirección de la franja
 * en el plano de la losa; z, la normal de la losa), su origen está en el plano y su ancho es el real.
 * Las rectas de la malla lo son también en el plano, así que los cortes por fuerzas nodales siguen la
 * malla igual. Los momentos medios son por metro real de ancho, y cada estación da además el axil medio
 * de la franja (`axiles`, kN/m, tracción positiva): en una losa inclinada no es ruido (un faldón lleva
 * el empuje; una rampa, la componente del peso según la pendiente). Una rampa (LI2) va en su capa: sin
 * caras de franja ni las vigas de su planta, y con una estación en cada lado por el que se cose con
 * una planta, del lado de la rampa.
 */
import { woodArmer, woodArmerPesimo } from "../dimensionado/woodArmer.ts";
import { CamposLaminas } from "../motor/campos.ts";
import type { CasosEfimeros } from "../motor/casosEfimeros.ts";
import { Cortes, type Corte, type ResultadoCorte } from "../motor/cortes.ts";
import { Diagnosticos, type Diagnostico } from "../motor/diagnosticos.ts";
import type { ModeloAnalitico, Restriccion, ResultadoCaso, Vec3 } from "../motor/modelo.ts";
import { combinar, type Combinar, type CombinarEnDosPasos } from "./envolventes.ts";
import { ANCHO_FRANJA, type Vec2 } from "./fisico.ts";
import { pilaresEnLosa, semiextension } from "./bandas.ts";
import { alineada, anchoNominal, carasFranjas, COSENO_APOYO_PILAR, ejesArmado, esquinasEntrantes, franjasLosa, PASO_ESTACIONES, tramosRectaLosa, type Franja } from "./franjas.ts";
import type { Mapeo } from "./mapeo.ts";
import { distanciaAHuella } from "./geometria2d.ts";
import { cotaPlano, TOL_COSTURA } from "./inclinacion.ts";
import { nudoEnHuella, puntoEnPoligono, puntoEnRegion } from "./poligonos.ts";
import type { Contexto, LosaCompilada } from "./validar.ts";
import { diafragmaDe } from "./piezas.ts";

/** Distancia mínima a una cara o a un apoyo de la recta de campos de sus my y mxy, m (y la de antes de LV2-h). */
export const DELTA_MUESTRAS = 1e-3;
/** Distancia de esa recta a la cara, en cantos de la losa (LV2-h): la capa límite del torsor junto a un enlace rígido. */
export const CANTOS_MUESTRAS = 1;
/** Parte mínima del ancho en losa de una franja que tiene que cubrir una línea de apoyo para darle estación. */
export const COBERTURA_APOYO = 0.5;
/** Holgura de las comparaciones de coordenadas, m. */
const EPS = 1e-6;
/** PB-11: distancia de la sonda que dice si un nudo de la cara de una viga en la tira del escalón tiene la huella al lado. */
const SONDA_TIRA = 1e-3;

export type TipoEstacionFranja = "cara" | "apoyo" | "paso";

export interface EstacionFranja {
  /** Coordenada a lo largo de la franja (s = p·d), m. */
  s: number;
  tipo: TipoEstacionFranja;
  /** Lado que se toma en una cara o un apoyo: −1 (s menores) o +1; 0 en una de paso. */
  lado: -1 | 0 | 1;
  /** Centro de la franja en la estación, en planta. */
  punto: Vec2;
  /** Ancho de la franja que cae en losa en la estación, m (el de los medios); en una losa inclinada, el real. */
  anchoEnLosa: number;
  /** [mx, my, mxy] medios por caso (3·nc), kN·m/m, en los ejes de la franja. */
  medios: Float64Array;
  /**
   * CO3: el cortante medio por caso (nc), kN/m: el Vz del corte de la estación entre su ancho en losa.
   * Su signo es el del corte (el del lado tomado): vale su valor absoluto tras combinar. En el metro de
   * un pilar es el de la losa que entra en su ventana (punzonamiento, CO4), no un cortante de viga.
   */
  cortantes: Float64Array;
  /**
   * SM-4b: el ancho del cortante (m), si no es `anchoEnLosa`: en la cara de una viga, sin el de los nudos
   * de un pilar enrasado con ella (lo que les llega entra en el pilar: es del punzonamiento). 0: todo.
   */
  anchoCortante?: number;
  /**
   * CO4-8: en una estación de paso cuya recta corta un muro que llega a la planta, m: `anchoEnLosa` sin
   * lo que cae en el espesor del muro. Ahí la losa descansa en él: lo que pasa por ese ancho entra en
   * el muro, no lo lleva la losa.
   */
  anchoSinMuros?: number;
  /**
   * Fase LI: sólo en una losa inclinada, el axil medio por caso (nc), kN/m, tracción positiva: el N del
   * corte de la estación (perpendicular a la losa) entre su ancho en losa.
   */
  axiles?: Float64Array;
  /**
   * Fase LI5: con `axiles`, el rasante de membrana medio por caso (nc), kN/m: el Nxy del mismo corte (la
   * fuerza en el plano de la losa a lo largo del corte) entre su ancho. Su signo es el del corte: vale
   * su valor absoluto tras combinar. La armadura de la dirección de la franja se dimensiona con
   * n + |nxy| (la regla de la malla ortogonal en tensión plana, CE A19 Anejo F / EC2 Anejo F).
   */
  rasantes?: Float64Array;
  metodo: "fuerzas-nodales" | "campos";
  /** Distancia a la cara o al apoyo de la recta de campos de my y mxy, m (LV2-h: un canto con un borde rígido detrás, si no δ); 0 en una de paso. */
  distanciaMuestras: number;
  /** Pilares de la cara que tocan la franja, o la pieza de la línea de apoyo. */
  piezas: string[];
  /**
   * En una cara de un pilar que toca la franja, la ventana transversal [t0, t1] de sus medios: el
   * ancho de la franja centrado en el pilar (F-h), no la franja.
   */
  ventana?: [number, number];
  /** En un reticular, la parte de `anchoEnLosa` en ábacos (macizos); null en una maciza. */
  fraccionAbaco: number | null;
  valido: boolean;
  diagnosticos: Diagnostico[];
}

export interface ResultadoFranja {
  franja: Franja;
  estaciones: EstacionFranja[];
  /** Los de la franja entera (un pilar que toca sin cara exacta). */
  diagnosticos: Diagnostico[];
}

/** Demanda de Wood–Armer en una estación: la mayor de las combinaciones, con la que la da (−1 si es 0 en todas). */
export interface EnvolventeEstacionFranja {
  /** Momento de dimensionado de la cara inferior (tracción abajo) y de la superior, ≥ 0, kN·m/m. */
  inferior: number;
  superior: number;
  combInferior: number;
  combSuperior: number;
  /** mx máximo y mínimo, con su combinación. */
  mxMax: number;
  mxMin: number;
  combMax: number;
  combMin: number;
}

/**
 * VS4: en el barrido por campos de un grupo de franjas, cada cuántas rectas se suelta lo guardado de
 * los casos efímeros (los modos). Las rectas van en orden a lo largo de la losa, así que lo que el
 * evaluador SPR de un modo recupera para una recta (las plazas y los parches de su fila de láminas
 * y de sus dos coronas) sólo lo reutilizan las rectas vecinas: con 48 rectas (12 m, unas 16 filas
 * con h = 0,75) se rehacen las dos coronas del borde y lo retenido de los modos en una planta es el
 * de unas 20 filas (del orden de 100 MiB en el edificio objetivo), no el de la planta entera (~600).
 * Medido con 24 y con 48: el tiempo del grupo es el mismo (lo que cuesta es rehacer el SPR de los
 * modos en cada dirección, ~1,7 s en el edificio objetivo, no las coronas), así que 48.
 */
const RECTAS_POR_SUELTA = 48;

/** Lo que una recta da a cada franja de un grupo: Σ peso·[Mx, My, Mxy] por caso, el peso (ancho) y el de los ábacos. */
interface PorFranja {
  m: Float64Array;
  /** CO3: Σ peso·Qx por caso (el Vz del corte en el ancho), kN. */
  v: Float64Array;
  /** Fase LI: Σ peso·Nx por caso (el N del corte en el ancho), kN. */
  n: Float64Array;
  /** Fase LI5: Σ peso·Nxy por caso (el rasante de membrana del corte en el ancho, su Vy), kN. */
  t: Float64Array;
  /** El ancho, en planta (en una losa inclinada, el real es w·kn). */
  w: number;
  /** SM-4b: lo de `v` y `w` que está en los nudos de la huella de un pilar: va a él, no a la viga (`pilares` de `porNodales`). */
  vPilar?: Float64Array;
  wPilar?: number;
  wAbaco: number;
  /** En las muestras de una cara o un apoyo, la distancia a la que se tomaron (LV2-h). */
  d?: number;
}

/** Fase LI5: lo de una estación de la franja de una losa inclinada, combinación a combinación (`porCombinacion`). */
export interface DemandasEstacionFranja {
  /** Wood–Armer de cada cara (≥ 0), kN·m/m. */
  inferior: Float64Array;
  superior: Float64Array;
  /** La tracción de dimensionado de la armadura de la franja, n + |nxy|, kN/m (negativa: compresión). */
  traccion: Float64Array;
  /** El axil solo, kN/m (tracción positiva): el de más tracción y el de más compresión (iguales sin el sismo). */
  n: Float64Array;
  nMin: Float64Array;
  valido: boolean;
}

/** Un segmento de una línea de apoyo perpendicular a d. */
interface LineaApoyo {
  id: string;
  s: number;
  ta: number;
  tb: number;
  /** Sólo de este lado (la cara del ancho de una viga, fase LV); sin él, de los dos. */
  lado?: -1 | 1;
  /** Es un borde rígido de la losa (LV2-h): la cara de un ancho, o un apoyo lineal con algún giro coartado. */
  borde?: boolean;
  /** Es la cara del ancho de una viga (LV2 §14): sus estaciones de apoyo van sin las ventanas de los pilares que la cruzan. */
  cara?: boolean;
  /** LI2: el lado por el que una rampa se cose con una planta: su estación va en el extremo de la franja. */
  extremo?: boolean;
  /** A4-6: el lado que la losa comparte con otra de su planta; sin las ventanas de los pilares que están en él (su metro es de sus caras). */
  compartido?: boolean;
}

export class EsfuerzosFranjas {
  readonly ctx: Contexto;
  readonly modelo: ModeloAnalitico;
  readonly mapeo: Mapeo;
  readonly casos: readonly ResultadoCaso[];
  readonly ancho: number;
  /** Sólo para medir la influencia de la posición de las franjas (`franjasLosa`). */
  readonly desfase: number;
  /** Sólo para medir SP-6: el metro de un pilar sin cara de franja por el escalón aunque su cara siga la malla (`false`). */
  readonly caraDirecta: boolean;
  /** Sólo para medir LV2-h: my y mxy de las caras y los apoyos a δ de la cara, como antes (`true`). */
  readonly muestrasEnCara: boolean;
  /** Sólo para medir LV2-h: la distancia de esa recta en cantos de la losa (por defecto, CANTOS_MUESTRAS). */
  readonly cantosMuestras: number;
  /**
   * Sólo para medir PB-12 (`pilares-borde.md` §14): lo que entra en la tira del escalón por los bordes
   * de la ventana, por campos en la tira (`"campos"`) o a un canto de la cara hacia el vano (`"canto"`).
   */
  readonly lateralEscalon: "campos" | "canto" | null;
  private readonly cortes: Cortes;
  private readonly campos: CamposLaminas;
  private readonly franjasDe = new Map<string, Franja[]>();
  /** Resultados por franja (se calculan por losa y dirección, la primera vez que se pide una). */
  private readonly hechas = new Map<string, ResultadoFranja>();

  /**
   * @param ctx el contexto del modelo físico que se compiló; `compilado`, su modelo analítico y su
   *   mapeo; `casos`, sus resultados (válidos).
   */
  /** VS3: cómo se combinan los valores por caso (`Consultas.combinar` con los casos del sismo; si no, la lineal). */
  private readonly combinar: Combinar;
  /** VS4: lo mismo en dos pasos, para las envolventes (los casos del sismo, combinados una vez por estación). */
  private readonly logicos: CombinarEnDosPasos | null;
  /** VS4: los casos de los modos, que `campos` y `cortes` sueltan al cambiar de planta. */
  private readonly efimeros: CasosEfimeros | null;

  constructor(
    ctx: Contexto,
    compilado: { modelo: ModeloAnalitico; mapeo: Mapeo },
    casos: readonly ResultadoCaso[],
    opciones: { campos?: CamposLaminas; cortes?: Cortes; ancho?: number; desfase?: number; caraDirecta?: boolean; muestrasEnCara?: boolean; cantosMuestras?: number; lateralEscalon?: "campos" | "canto"; combinar?: Combinar; logicos?: CombinarEnDosPasos; efimeros?: CasosEfimeros } = {},
  ) {
    this.combinar = opciones.combinar ?? combinar;
    this.logicos = opciones.logicos ?? null;
    this.efimeros = opciones.efimeros ?? null;
    this.ctx = ctx;
    this.modelo = compilado.modelo;
    this.mapeo = compilado.mapeo;
    this.casos = casos;
    this.ancho = opciones.ancho ?? ctx.op.anchoFranja ?? ANCHO_FRANJA;
    this.desfase = opciones.desfase ?? 0;
    this.caraDirecta = opciones.caraDirecta ?? true;
    this.muestrasEnCara = opciones.muestrasEnCara ?? false;
    this.cantosMuestras = opciones.cantosMuestras ?? CANTOS_MUESTRAS;
    this.lateralEscalon = opciones.lateralEscalon ?? null;
    this.cortes = opciones.cortes ?? new Cortes(this.modelo);
    this.campos = opciones.campos ?? new CamposLaminas(this.modelo);
  }

  /** Las franjas de una losa (las dos direcciones), o de todas; [] si la losa no existe. */
  franjas(losa?: string): Franja[] {
    if (losa === undefined) return this.ctx.losas.flatMap((l) => this.franjas(l.losa.id));
    let r = this.franjasDe.get(losa);
    if (!r) {
      const l = this.ctx.losaDe.get(losa);
      r = l ? franjasLosa(l.losa, this.ancho, this.desfase) : [];
      // Fase LI: en una losa inclinada, lo que mide de verdad cada metro en planta a lo largo y a lo ancho
      const pl = l?.plano;
      if (pl) r = r.map((f) => ({ ...f, escala: { d: Math.hypot(1, pl.gx * f.d[0] + pl.gy * f.d[1]), n: Math.hypot(1, pl.gx * f.n[0] + pl.gy * f.n[1]) } }));
      // A4-28 y F23: la horizontal sin diafragma rígido lleva su axil como una inclinada, con escala 1
      else if (this.empuje(losa)?.modo === "membrana") r = r.map((f) => ({ ...f, escala: { d: 1, n: 1 } }));
      this.franjasDe.set(losa, r);
    }
    return r;
  }

  /** La franja de un id, o null. */
  franja(id: string): Franja | null {
    const losa = id.slice(0, id.lastIndexOf(":"));
    return this.franjas(losa).find((f) => f.id === id) ?? null;
  }

  /** Estaciones de una franja con sus momentos medios por caso; null si no existe. */
  estaciones(id: string): ResultadoFranja | null {
    const f = this.franja(id);
    if (!f) return null;
    if (!this.hechas.has(id)) this.calcularGrupo(this.ctx.losaDe.get(f.losa)!, f.direccion);
    return this.hechas.get(id)!;
  }

  /**
   * Wood–Armer en cada estación de la franja para cada combinación (factores por caso) y su máximo:
   * la demanda inferior y superior de la armadura de su dirección (m*x en sus ejes), con la
   * combinación que la da. null si la franja no existe.
   */
  envolvente(id: string, combinaciones: readonly ArrayLike<number>[]): EnvolventeEstacionFranja[] | null {
    const r = this.estaciones(id);
    if (!r) return null;
    const conSismo = combinaciones.map((f) => !!this.logicos && !this.logicos.esLineal(f));
    return r.estaciones.map((e) => {
      const v: EnvolventeEstacionFranja = { inferior: 0, superior: 0, combInferior: -1, combSuperior: -1, mxMax: -Infinity, mxMin: Infinity, combMax: -1, combMin: -1 };
      if (!e.valido) return { ...v, inferior: NaN, superior: NaN, mxMax: NaN, mxMin: NaN };
      // Los momentos medios de cada caso con factor (los del sismo, ya combinados de sus modos), una vez por estación
      const porLogico = this.logicos?.porLogico(e.medios, 3);
      combinaciones.forEach((f, c) => {
        // mx, la variable sola (con el signo del modo dominante, como en los mapas); Wood–Armer junta mx, my
        // y mxy, y con el sismo del programa prueba los signos de su parte por separado (VS-o)
        const [mx, my, mxy] = porLogico ? this.logicos!.combinarLogico(porLogico, 3, f) : this.combinar(e.medios, 3, f);
        const p = porLogico && conSismo[c] ? this.logicos!.partirLogico(porLogico, 3, f) : null;
        const w = p ? woodArmerPesimo(p.estatica[0]!, p.estatica[1]!, p.estatica[2]!, p.sismo[0]!, p.sismo[1]!, p.sismo[2]!) : woodArmer(mx!, my!, mxy!);
        if (w.inferiorX > v.inferior) [v.inferior, v.combInferior] = [w.inferiorX, c];
        if (w.superiorX > v.superior) [v.superior, v.combSuperior] = [w.superiorX, c];
        if (mx! > v.mxMax) [v.mxMax, v.combMax] = [mx!, c];
        if (mx! < v.mxMin) [v.mxMin, v.combMin] = [mx!, c];
        // Un NaN no gana ninguna comparación: sin esto, la estación saldría con demanda 0 (A2-1)
        if (!Number.isFinite(w.inferiorX) || !Number.isFinite(w.superiorX) || !Number.isFinite(mx!)) v.inferior = NaN;
      });
      if (Number.isNaN(v.inferior)) return { ...v, inferior: NaN, superior: NaN, combInferior: -1, combSuperior: -1, mxMax: NaN, mxMin: NaN, combMax: -1, combMin: -1 };
      return v;
    });
  }

  /**
   * CO3: el mayor |v| (kN/m) de cada estación de la franja en unas combinaciones, con la que lo da
   * (−1 si es 0 en todas; NaN en una estación que no vale). Con el sismo del programa, el valor
   * absoluto de la parte estática más la amplitud del sismo (VS-o). null si la franja no existe.
   */
  envolventeCortante(id: string, combinaciones: readonly ArrayLike<number>[]): { v: number; comb: number }[] | null {
    const r = this.estaciones(id);
    if (!r) return null;
    const conSismo = combinaciones.map((f) => !!this.logicos && !this.logicos.esLineal(f));
    return r.estaciones.map((e) => {
      if (!e.valido) return { v: NaN, comb: -1 };
      const porLogico = this.logicos?.porLogico(e.cortantes, 1);
      const m = { v: 0, comb: -1 };
      combinaciones.forEach((f, c) => {
        let v: number;
        if (porLogico && conSismo[c]) {
          const p = this.logicos!.partirLogico(porLogico, 1, f);
          v = Math.abs(p.estatica[0]!) + Math.abs(p.sismo[0]!);
        } else v = Math.abs((porLogico ? this.logicos!.combinarLogico(porLogico, 1, f) : this.combinar(e.cortantes, 1, f))[0]!);
        if (!Number.isFinite(v)) m.v = NaN;
        else if (v > m.v) [m.v, m.comb] = [v, c];
      });
      return Number.isNaN(m.v) ? { v: NaN, comb: -1 } : m;
    });
  }

  /**
   * La tracción de membrana de una losa horizontal (A4-28 y R4, F23). Sin diafragma rígido en su planta,
   * la losa tiene sus esfuerzos de membrana y sus franjas llevan el axil, como una inclinada
   * (`{ modo: "membrana" }`): el empuje de un faldón o una rampa, una carga horizontal, la acción de T
   * de las vigas. Con diafragma rígido, lo que va en el plano lo recoge el diafragma y la losa no tiene
   * esfuerzos de membrana: si recibe algo que tiene que pasar por ella como tracción (el empuje de un
   * faldón o una rampa, o una carga horizontal suya de un caso G o Q: no la del viento ni la del sismo,
   * para las que está el diafragma), su tracción no se calcula (`{ modo: "diafragma", motivo }`). null
   * si la losa no existe, es inclinada o no lleva nada de eso.
   */
  empuje(losa: string): { modo: "membrana" } | { modo: "diafragma"; motivo: string } | null {
    let r = this.empujes.get(losa);
    if (r === undefined) this.empujes.set(losa, (r = this.calcularEmpuje(losa)));
    return r;
  }

  private readonly empujes = new Map<string, { modo: "membrana" } | { modo: "diafragma"; motivo: string } | null>();

  private calcularEmpuje(losa: string): { modo: "membrana" } | { modo: "diafragma"; motivo: string } | null {
    const l = this.ctx.losaDe.get(losa);
    if (!l || l.plano) return null;
    const k = this.ctx.planta.get(l.losa.planta)!;
    if (diafragmaDe(this.ctx, k) !== "rigido") return { modo: "membrana" };
    const recibe =
      !!this.ctx.inclinacion?.enPlanta(k) ||
      this.ctx.losas.some((o) => {
        if (!o.rampa) return false;
        const kr = this.ctx.planta.get(o.losa.planta)!;
        return k === kr || k === kr + 1;
      });
    if (recibe) return { modo: "diafragma", motivo: "recibe el empuje de un forjado inclinado" };
    const cargas = cargasHorizontalesEnLosa(this.ctx, l);
    return cargas.length ? { modo: "diafragma", motivo: `lleva cargas horizontales en su plano (${cargas.slice(0, 4).join(", ")}${cargas.length > 4 ? ` y ${cargas.length - 4} más` : ""})` } : null;
  }

  /**
   * Fase LI: el mayor y el menor axil medio (kN/m, tracción positiva) de cada estación de la franja de
   * una losa inclinada en unas combinaciones, con la que lo da (−1 si no hay combinaciones; NaN en una
   * estación que no vale). Con el sismo del programa, la parte estática más y menos la amplitud del
   * sismo (VS-o). null si la franja no existe o su losa no es inclinada.
   */
  envolventeAxil(id: string, combinaciones: readonly ArrayLike<number>[]): { max: number; combMax: number; min: number; combMin: number }[] | null {
    const r = this.estaciones(id);
    if (!r || !r.franja.escala) return null;
    const conSismo = combinaciones.map((f) => !!this.logicos && !this.logicos.esLineal(f));
    return r.estaciones.map((e) => {
      const nulo = { max: NaN, combMax: -1, min: NaN, combMin: -1 };
      if (!e.valido || !e.axiles) return nulo;
      const porLogico = this.logicos?.porLogico(e.axiles, 1);
      const m = { max: -Infinity, combMax: -1, min: Infinity, combMin: -1 };
      let mal = false;
      combinaciones.forEach((f, c) => {
        let [hi, lo] = [0, 0];
        if (porLogico && conSismo[c]) {
          const p = this.logicos!.partirLogico(porLogico, 1, f);
          [hi, lo] = [p.estatica[0]! + Math.abs(p.sismo[0]!), p.estatica[0]! - Math.abs(p.sismo[0]!)];
        } else hi = lo = (porLogico ? this.logicos!.combinarLogico(porLogico, 1, f) : this.combinar(e.axiles!, 1, f))[0]!;
        if (!Number.isFinite(hi) || !Number.isFinite(lo)) mal = true;
        if (hi > m.max) [m.max, m.combMax] = [hi, c];
        if (lo < m.min) [m.min, m.combMin] = [lo, c];
      });
      return mal || m.combMax < 0 ? nulo : m;
    });
  }

  /**
   * Fase LI5 (LI-i): lo de cada estación de la franja de una losa inclinada combinación a combinación
   * (la flexión con axil necesita los pares M–N, no las envolventes): Wood–Armer de cada cara, con las
   * mismas cuentas que `envolvente`, y la tracción de dimensionado de la armadura de la franja,
   * n + |nxy| (kN/m; negativa, compresión), además del n solo. Con el sismo del programa (VS-o),
   * Wood–Armer pésimo, n con la parte estática más y menos la amplitud del sismo (`n` lleva la de más
   * tracción y `nMin` la de más compresión) y |nxy| con las dos sumadas. Una estación que no vale, con
   * NaN. null si la franja no existe o su losa no es inclinada.
   */
  porCombinacion(id: string, combinaciones: readonly ArrayLike<number>[]): DemandasEstacionFranja[] | null {
    const r = this.estaciones(id);
    if (!r || !r.franja.escala) return null;
    const nf = combinaciones.length;
    const conSismo = combinaciones.map((f) => !!this.logicos && !this.logicos.esLineal(f));
    return r.estaciones.map((e) => {
      const d: DemandasEstacionFranja = { inferior: new Float64Array(nf), superior: new Float64Array(nf), traccion: new Float64Array(nf), n: new Float64Array(nf), nMin: new Float64Array(nf), valido: e.valido && !!e.axiles && !!e.rasantes };
      const todos = [d.inferior, d.superior, d.traccion, d.n, d.nMin];
      if (!d.valido) {
        for (const a of todos) a.fill(NaN);
        return d;
      }
      const pm = this.logicos?.porLogico(e.medios, 3);
      const pn = this.logicos?.porLogico(e.axiles!, 1);
      const pt = this.logicos?.porLogico(e.rasantes!, 1);
      combinaciones.forEach((f, c) => {
        if (pm && conSismo[c]) {
          const p = this.logicos!.partirLogico(pm, 3, f);
          const w = woodArmerPesimo(p.estatica[0]!, p.estatica[1]!, p.estatica[2]!, p.sismo[0]!, p.sismo[1]!, p.sismo[2]!);
          const a = this.logicos!.partirLogico(pn!, 1, f);
          const t = this.logicos!.partirLogico(pt!, 1, f);
          d.inferior[c] = w.inferiorX;
          d.superior[c] = w.superiorX;
          d.n[c] = a.estatica[0]! + Math.abs(a.sismo[0]!);
          d.nMin[c] = a.estatica[0]! - Math.abs(a.sismo[0]!);
          d.traccion[c] = d.n[c]! + Math.abs(t.estatica[0]!) + Math.abs(t.sismo[0]!);
        } else {
          const [mx, my, mxy] = pm ? this.logicos!.combinarLogico(pm, 3, f) : this.combinar(e.medios, 3, f);
          const w = woodArmer(mx!, my!, mxy!);
          d.inferior[c] = w.inferiorX;
          d.superior[c] = w.superiorX;
          d.n[c] = d.nMin[c] = (pn ? this.logicos!.combinarLogico(pn, 1, f) : this.combinar(e.axiles!, 1, f))[0]!;
          d.traccion[c] = d.n[c]! + Math.abs((pt ? this.logicos!.combinarLogico(pt, 1, f) : this.combinar(e.rasantes!, 1, f))[0]!);
        }
      });
      // Regla de oro 2: un NaN no se presenta como una demanda
      if (!todos.every((a) => a.every(Number.isFinite))) {
        d.valido = false;
        for (const a of todos) a.fill(NaN);
      }
      return d;
    });
  }

  /** Las estaciones de todas las franjas de una losa en una dirección. */
  private calcularGrupo(l: LosaCompilada, k: 1 | 2): void {
    this.efimeros?.trabajarEn(l.losa.planta);
    const fr = this.franjas(l.losa.id).filter((f) => f.direccion === k);
    const { d, n } = ejesArmado(l.losa)[k];
    const nc = this.casos.length;
    const z = this.ctx.cotas[this.ctx.planta.get(l.losa.planta)!]!;
    // Fase LI: el plano de una losa inclinada. kd y kn, los metros reales de un metro en planta según d
    // y según n (uno de los dos es 1: LI-d); la normal de la losa, hacia arriba
    const pl = l.plano;
    // A4-28 y F23: también la horizontal sin diafragma rígido
    const conAxil = !!pl || this.empuje(l.losa.id)?.modo === "membrana";
    const [gd, gn] = pl ? [pl.gx * d[0] + pl.gy * d[1], pl.gx * n[0] + pl.gy * n[1]] : [0, 0];
    const [kd, kn] = pl ? [Math.hypot(1, gd), Math.hypot(1, gn)] : [1, 1];
    const normal: Vec3 = pl ? [-pl.gx * pl.cos, -pl.gy * pl.cos, pl.cos] : [0, 0, 1];
    const T0 = fr[0]!.t0;
    const T1 = fr[fr.length - 1]!.t1;
    // Fase LV: el ancho de las vigas que se unen a la losa por sus caras no es losa
    // (LI2: una rampa va en su capa, sin las vigas de su planta)
    const anchosL = l.rampa ? [] : (this.mapeo.anchos ?? []).filter((a) => a.planta === l.losa.planta);
    const polisAncho = anchosL.map((a) => a.poligono as readonly Vec2[]);
    /** Trozos de la recta s en la losa, sin el ancho de las vigas. */
    const tramosLosa = (sr: number) => tramosRectaLosa(l.region, polisAncho, d, n, sr);
    const bordes = [T0, ...fr.map((f) => f.t1)];
    const est: EstacionFranja[][] = fr.map(() => []);
    const reticular = l.losa.reticular !== undefined;
    const lam = this.mapeo.laminas ?? [];
    const enLosa = (i: number) => lam[i]?.losa === l.losa.id && this.campos.region(i) >= 0;
    /** Franja de una coordenada t (−1 fuera). */
    const franjaDe = (t: number) => {
      if (t < T0 - EPS || t > T1 + EPS) return -1;
      let a = 0;
      let b = fr.length - 1;
      while (a < b) {
        const m = (a + b + 1) >> 1;
        if (bordes[m]! <= t) a = m;
        else b = m - 1;
      }
      return a;
    };
    const punto = (s: number, t: number): Vec2 => [s * d[0] + t * n[0], s * d[1] + t * n[1]];
    /** Corte por la recta s, con x = sx·d (el lado tomado es el de s menores con sx = +1), de t = ta a tb. */
    const corte = (s: number, sx: 1 | -1, ta: number, tb: number, extra: Partial<Corte>): { corte: Corte; sigma: number } => {
      // y = z × x; σ = n·y: la y del corte de un punto de coordenada t es σ·(t − ta)
      const y: Vec2 = [-sx * d[1], sx * d[0]];
      const sigma = Math.sign(n[0] * y[0] + n[1] * y[1]);
      const O = punto(s, ta);
      if (pl) {
        // El plano del corte, perpendicular a la losa: x, la franja en el plano de la losa; y = z × x,
        // la transversal en el plano (± n subido al plano). El ancho, el real
        const X: Vec3 = [(sx * d[0]) / kd, (sx * d[1]) / kd, (sx * gd) / kd];
        const Y: Vec3 = [normal[1] * X[2] - normal[2] * X[1], normal[2] * X[0] - normal[0] * X[2], normal[0] * X[1] - normal[1] * X[0]];
        const sg = Math.sign(n[0] * Y[0] + n[1] * Y[1] + gn * Y[2]);
        const yr = sg * (tb - ta) * kn;
        return { corte: { id: `${l.losa.id}:${k}@${s.toFixed(3)}`, origen: [O[0], O[1], cotaPlano(pl, O[0], O[1])], x: X, vz: normal, y: [Math.min(0, yr), Math.max(0, yr)], z: [0, 0], soloLaminas: true, ...extra }, sigma: sg };
      }
      const yb = sigma * (tb - ta);
      return { corte: { id: `${l.losa.id}:${k}@${s.toFixed(3)}`, origen: [O[0], O[1], z], x: [sx * d[0], sx * d[1], 0], vz: [0, 0, 1], y: [Math.min(0, yb), Math.max(0, yb)], z: [0, 0], soloLaminas: true, ...extra }, sigma };
    };

    const vacio = (): PorFranja => ({ m: new Float64Array(3 * nc), v: new Float64Array(nc), n: new Float64Array(nc), t: new Float64Array(nc), w: 0, wAbaco: 0 });

    /**
     * Campos por la recta s, repartidos entre las franjas (`r`) y, si se dan, entre otras ventanas
     * transversales (`rv`: las de los pilares de una cara), con x = +d. Con `rango`, sólo ese tramo de
     * la recta (lo de las franjas, entonces, no vale).
     */
    const porCampos = (s: number, ventanas: readonly (readonly [number, number])[] = [], rango: readonly [number, number] = [T0, T1]): { r: PorFranja[]; rv: PorFranja[]; diag: Diagnostico[]; valido: boolean } => {
      const [ta, tb] = rango;
      const { corte: c, sigma } = corte(s, 1, ta, tb, { metodo: "campos", cuadratura: 2 });
      c.quiebres = [...bordes.slice(1, -1), ...ventanas.flat()].filter((t) => t > ta && t < tb).map((t) => sigma * (t - ta) * kn);
      const res = this.cortes.cortar(c, this.casos, this.campos);
      const r = fr.map(vacio);
      const rv = ventanas.map(vacio);
      const sumar = (q: PorFranja, j: number, w: number) => {
        // El peso es el largo real del tramo; el ancho se lleva en planta
        q.w += w / kn;
        if (lam[ms!.laminas[j]!]!.abaco) q.wAbaco += w / kn;
        for (let kc = 0; kc < nc; kc++) {
          const v = ms!.valores[kc]!;
          for (let a = 0; a < 3; a++) q.m[3 * kc + a]! += w * v[8 * j + 3 + a]!;
          q.v[kc]! += w * v[8 * j + 6]!;
          q.n[kc]! += w * v[8 * j]!;
          q.t[kc]! += w * v[8 * j + 2]!;
        }
      };
      const ms = res.muestras;
      if (res.valido && ms)
        for (let j = 0; j < ms.pesos.length; j++) {
          if (!enLosa(ms.laminas[j]!)) continue;
          const t = ta + (sigma * ms.yz[2 * j]!) / kn;
          const i = franjaDe(t);
          if (i >= 0) sumar(r[i]!, j, ms.pesos[j]!);
          ventanas.forEach(([a, b], v) => {
            if (t > a && t < b) sumar(rv[v]!, j, ms.pesos[j]!);
          });
        }
      return { r, rv, diag: res.diagnosticos, valido: res.valido };
    };

    /** El intervalo [lo, hi] sin los tramos de `excluir`. */
    const menos = (lo: number, hi: number, excluir: readonly (readonly [number, number])[]): [number, number][] => {
      let r: [number, number][] = [[lo, hi]];
      for (const [a, b] of excluir) r = r.flatMap(([p, q]): [number, number][] => (b <= p + EPS || a >= q - EPS ? [[p, q]] : [...(a > p + EPS ? [[p, a] as [number, number]] : []), ...(b < q - EPS ? [[b, q] as [number, number]] : [])]));
      return r;
    };
    /**
     * Fuerzas nodales por la recta s del lado `lado` (−1: s menores), de ta a tb, repartidas entre las
     * franjas por la parte del lado de cada lámina sobre la recta que cae en cada una. null si el corte
     * no sigue la malla. Con `escalon` (F3), entra también lo que transmite la huella de un pilar a
     * través de la recta (`resto`, sin repartir: lo de sus esclavos del lado tomado, PB-8) y lo que la
     * tira entre las dos rectas da a los enlaces de la cara de una viga (`esclavos`, PB-11), y los
     * momentos se trasladan a la recta s + dx·x.
     */
    const porNodales = (s: number, lado: -1 | 1, ta: number, tb: number, ventanas: readonly (readonly [number, number])[] = [], escalon?: { restricciones: string[]; esclavos?: number[]; dx: number }, excluir: readonly (readonly [number, number])[] = [], pilares: readonly (readonly [number, number])[] = []): { r: PorFranja[]; rv: PorFranja[]; resto: Float64Array; restoV: Float64Array; restoN: Float64Array; restoT: Float64Array; diag: Diagnostico[] } | null => {
      const sx = lado === -1 ? 1 : -1;
      const { corte: c, sigma } = corte(s, sx, ta, tb, { metodo: "fuerzas-nodales", porLamina: true, ...(escalon ? { restricciones: escalon.restricciones, soloEsclavos: true, ...(escalon.esclavos ? { esclavos: escalon.esclavos } : {}) } : {}) });
      const res: ResultadoCorte = this.cortes.cortar(c, this.casos);
      if (!res.valido || !res.porLamina || (escalon && res.restricciones.length > escalon.restricciones.length)) return null;
      // My en la recta trasladada, My − dx·Vz; lo de la huella, entero: el total menos las láminas.
      // Un enlace sin nudos detrás de la recta (el metro de un pilar tapado por su viga desde la cara
      // de la viga, con la huella entera en el plano o al otro lado) no transmite nada: resto 0
      const dx = escalon?.dx ?? 0;
      const resto = new Float64Array(nc);
      /** CO3: lo mismo con el cortante. */
      const restoV = new Float64Array(nc);
      /** Fase LI: y con el axil. */
      const restoN = new Float64Array(nc);
      /** Fase LI5: y con el rasante de membrana. */
      const restoT = new Float64Array(nc);
      if (escalon && res.restricciones.length) {
        for (let kc = 0; kc < nc; kc++) restoN[kc] = res.esfuerzos[6 * kc]!;
        for (const p of res.porLamina) for (let kc = 0; kc < nc; kc++) restoN[kc]! -= p.esfuerzos[6 * kc]!;
        for (let kc = 0; kc < nc; kc++) restoT[kc] = res.esfuerzos[6 * kc + 1]!;
        for (const p of res.porLamina) for (let kc = 0; kc < nc; kc++) restoT[kc]! -= p.esfuerzos[6 * kc + 1]!;
        for (let kc = 0; kc < nc; kc++) resto[kc] = res.esfuerzos[6 * kc + 4]! - dx * res.esfuerzos[6 * kc + 2]!;
        for (const p of res.porLamina) for (let kc = 0; kc < nc; kc++) resto[kc]! -= p.esfuerzos[6 * kc + 4]! - dx * p.esfuerzos[6 * kc + 2]!;
        for (let kc = 0; kc < nc; kc++) restoV[kc] = res.esfuerzos[6 * kc + 2]!;
        for (const p of res.porLamina) for (let kc = 0; kc < nc; kc++) restoV[kc]! -= p.esfuerzos[6 * kc + 2]!;
      }
      const r = fr.map(vacio);
      const rv = ventanas.map(vacio);
      for (const p of res.porLamina) {
        if (!enLosa(p.lamina)) continue;
        const [ya, yb] = [ta + (sigma * p.y[0]) / kn, ta + (sigma * p.y[1]) / kn];
        const [a, b] = [Math.min(ya, yb), Math.max(ya, yb)];
        const largo = b - a;
        const abaco = lam[p.lamina]!.abaco === true;
        const m = (a + b) / 2;
        // Lo de cada nudo, en su mitad del lado sobre la recta (el de un lado de largo nulo, un nudo
        // suelto, entero a la que lo tiene): el total es exacto y el pico junto a un pilar se queda
        // cerca de su nudo (F-6)
        const trozos = p.nudos.map((x) => {
          const t = ta + (sigma * x.y) / kn;
          return { t, lo: largo > EPS ? (t < m ? a : m) : t, hi: largo > EPS ? (t < m ? m : b) : t, e: x.esfuerzos };
        });
        const sumar = (q: PorFranja, lo: number, hi: number, suyo: boolean) => {
          const ov = largo > EPS ? Math.max(0, Math.min(b, hi) - Math.max(a, lo)) : suyo ? 1 : 0;
          if (!(ov > 0)) return;
          q.w += largo > EPS ? ov : 0;
          if (abaco) q.wAbaco += largo > EPS ? ov : 0;
          for (const z of trozos) {
            const f = largo > EPS ? Math.max(0, Math.min(z.hi, hi) - Math.max(z.lo, lo)) / (z.hi - z.lo) : 1;
            if (!(f > 0)) continue;
            if (escalon) for (let kc = 0; kc < nc; kc++) q.m[3 * kc]! += f * (z.e[6 * kc + 4]! - dx * z.e[6 * kc + 2]!);
            else for (let kc = 0; kc < nc; kc++) q.m[3 * kc]! += f * z.e[6 * kc + 4]!;
            for (let kc = 0; kc < nc; kc++) q.v[kc]! += f * z.e[6 * kc + 2]!;
            for (let kc = 0; kc < nc; kc++) q.n[kc]! += f * z.e[6 * kc]!;
            for (let kc = 0; kc < nc; kc++) q.t[kc]! += f * z.e[6 * kc + 1]!;
            // SM-4b: el trozo de un nudo de la huella de un pilar enrasado con la viga
            if (largo > EPS && pilares.some(([t0, t1]) => z.t >= t0 - EPS && z.t <= t1 + EPS)) {
              const v = (q.vPilar ??= new Float64Array(nc));
              q.wPilar = (q.wPilar ?? 0) + Math.max(0, Math.min(z.hi, hi) - Math.max(z.lo, lo));
              for (let kc = 0; kc < nc; kc++) v[kc]! += f * z.e[6 * kc + 2]!;
            }
          }
        };
        if (!(largo > EPS)) {
          // A2-63: un nudo suelto (una lámina que toca la recta en un solo nudo) en el borde de dos
          // franjas, a medias entre ellas; antes iba entero a la que daba el último bit de su t, y al
          // trasladar la planta la estación de apoyo cambiaba (0,497 ↔ 0,554 kN·m/m)
          if (!excluir.some(([lo, hi]) => m > lo + EPS && m < hi - EPS)) {
            const suelto = pilares.some(([t0, t1]) => m >= t0 - EPS && m <= t1 + EPS);
            const j = bordes.findIndex((x, q) => q > 0 && q < fr.length && Math.abs(x - m) <= EPS);
            const pesos: [number, number][] = j > 0 ? [[j - 1, 0.5], [j, 0.5]] : franjaDe(m) >= 0 ? [[franjaDe(m), 1]] : [];
            for (const [i, w] of pesos)
              for (const z of trozos)
                for (let kc = 0; kc < nc; kc++) {
                  r[i]!.m[3 * kc]! += w * (escalon ? z.e[6 * kc + 4]! - dx * z.e[6 * kc + 2]! : z.e[6 * kc + 4]!);
                  r[i]!.v[kc]! += w * z.e[6 * kc + 2]!;
                  r[i]!.n[kc]! += w * z.e[6 * kc]!;
                  r[i]!.t[kc]! += w * z.e[6 * kc + 1]!;
                  // SM-4b: también el nudo suelto de la huella de un pilar enrasado
                  if (suelto) (r[i]!.vPilar ??= new Float64Array(nc))[kc]! += w * z.e[6 * kc + 2]!;
                }
          }
          ventanas.forEach(([lo, hi], v) => sumar(rv[v]!, lo, hi, m > lo && m < hi));
          continue;
        }
        // Lo de las franjas, sin los tramos de `excluir` (las ventanas de los pilares en una estación de apoyo)
        for (let i = Math.max(0, franjaDe(a)); i < fr.length && bordes[i]! < b + EPS; i++) for (const [lo, hi] of menos(bordes[i]!, bordes[i + 1]!, excluir)) sumar(r[i]!, lo, hi, false);
        ventanas.forEach(([lo, hi], v) => sumar(rv[v]!, lo, hi, m > lo && m < hi));
      }
      return { r, rv, resto, restoV, restoN, restoT, diag: res.diagnosticos.filter((x) => x.codigo !== "corte/borde-no-sigue-malla" && x.codigo !== "corte/vacio") };
    };

    /** Estación a partir de lo que dan las rectas: mx de `principal` (nodales o campos), my y mxy de `muestras` (campos). */
    const estacion = (i: number, s: number, tipo: TipoEstacionFranja, lado: -1 | 0 | 1, principal: PorFranja, muestras: PorFranja, metodo: EstacionFranja["metodo"], piezas: string[], diag: Diagnostico[], ventana?: [number, number]): EstacionFranja => {
      const f = fr[i]!;
      // El ancho, real (en una losa inclinada, el de planta por kn)
      const b = principal.w * kn;
      const bm = muestras.w * kn;
      const medios = new Float64Array(3 * nc);
      const cortantes = new Float64Array(nc);
      const axiles = conAxil ? new Float64Array(nc) : undefined;
      const rasantes = conAxil ? new Float64Array(nc) : undefined;
      let valido = b > EPS && muestras.w > EPS;
      // SM-4b: el cortante, sin lo que entra en un pilar enrasado con la cara de la viga, en su ancho
      const bv = principal.vPilar ? Math.max(0, b - (principal.wPilar ?? 0) * kn) : b;
      for (let kc = 0; kc < nc; kc++) {
        cortantes[kc] = !valido ? NaN : bv > EPS ? (principal.v[kc]! - (principal.vPilar?.[kc] ?? 0)) / bv : 0;
        medios[3 * kc] = valido ? principal.m[3 * kc]! / b : NaN;
        medios[3 * kc + 1] = valido ? muestras.m[3 * kc + 1]! / bm : NaN;
        medios[3 * kc + 2] = valido ? muestras.m[3 * kc + 2]! / bm : NaN;
        if (axiles) axiles[kc] = valido ? principal.n[kc]! / b : NaN;
        if (rasantes) rasantes[kc] = valido ? principal.t[kc]! / b : NaN;
      }
      // Regla de oro 2: una estación con un momento que no es un número no se presenta como válida (A2-1)
      if (valido && !(medios.every(Number.isFinite) && cortantes.every(Number.isFinite) && (!axiles || axiles.every(Number.isFinite)) && (!rasantes || rasantes.every(Number.isFinite)))) {
        valido = false;
        medios.fill(NaN);
        cortantes.fill(NaN);
        axiles?.fill(NaN);
        rasantes?.fill(NaN);
        diag = [...diag, { codigo: "franja/no-finito", severidad: "error", mensaje: `La estación s = ${s.toFixed(3)} m de la franja ${f.id} da un momento que no es un número: no es válida. Es un fallo del programa.`, ids: [f.id] }];
      }
      return { s, tipo, lado, punto: punto(s, (f.t0 + f.t1) / 2), anchoEnLosa: b, medios, cortantes, ...(principal.vPilar ? { anchoCortante: bv } : {}), ...(axiles ? { axiles } : {}), ...(rasantes ? { rasantes } : {}), metodo, distanciaMuestras: muestras.d ?? 0, piezas, ...(ventana ? { ventana } : {}), fraccionAbaco: reticular ? (b > EPS ? Math.min(1, principal.wAbaco / principal.w) : NaN) : null, valido, diagnosticos: diag };
    };

    // Caras: una recta por cara, del lado de su vano; my y mxy a δ de ese lado
    const zonas: [number, number][][] = fr.map(() => []);
    // (LI2: en la capa de una rampa no se siembran caras de franja)
    const caras = l.rampa ? [] : carasFranjas(this.ctx, l).filter((c) => c.direccion === k);
    // La cara propia de cada pilar en la recta de una cara (F3): la de su huella. Si la común cae
    // dentro de ella (un pilar mayor que el menor de su línea, C5-g), su metro se mide en la propia
    const huellas = new Map(pilaresEnLosa(this.ctx, l).map((p) => [p.id, p]));
    const propia = (id: string, c: { s: number; lado: -1 | 1 }): number => {
      const p = huellas.get(id)!;
      const sp = p.p[0] * d[0] + p.p[1] * d[1] + c.lado * semiextension(p.huella, d);
      return Math.abs(sp - c.s) > EPS ? sp : c.s;
    };
    // El enlace rígido de la huella de cada pilar en la losa
    const enlace = new Map<string, Restriccion>();
    (this.mapeo.restricciones ?? []).forEach((r, i) => {
      const rs = this.modelo.restricciones?.[i];
      // LI2: la huella de un pilar en una rampa que lo parte es otro enlace (`<pilar>@<rampa>:huella`)
      const deRampa = /@(.+):huella$/.exec(rs?.id ?? "")?.[1];
      const suya = deRampa !== undefined && this.ctx.losaDe.get(deRampa)?.rampa ? deRampa === l.losa.id : !l.rampa;
      if (r.pilar !== undefined && r.planta === l.losa.planta && rs?.tipo === "enlace-rigido" && suya) enlace.set(r.pilar, rs);
    });
    // Los enlaces de las caras de las vigas con la losa (LV): para el escalón de PB-11
    const nudosM = this.modelo.nudos;
    const enlacesViga: Restriccion[] = [];
    (this.mapeo.restricciones ?? []).forEach((r, i) => {
      const rs = this.modelo.restricciones?.[i];
      if (r.viga !== undefined && r.pilar === undefined && r.planta === l.losa.planta && rs?.tipo === "enlace-rigido") enlacesViga.push(rs);
    });
    const porPilar = new Map<string, { sa: number; sb: number; t0: number; t1: number }>();
    for (const c of caras)
      for (const p of c.pilares) {
        const z0 = porPilar.get(p.id) ?? { sa: NaN, sb: NaN, t0: p.t0, t1: p.t1 };
        if (c.lado === -1) z0.sa = propia(p.id, c);
        else z0.sb = propia(p.id, c);
        porPilar.set(p.id, z0);
      }
    const toca = (i: number, t0: number, t1: number) => fr[i]!.t0 < t1 - EPS && fr[i]!.t1 > t0 + EPS;
    for (const z0 of porPilar.values()) for (let i = 0; i < fr.length; i++) if (toca(i, z0.t0, z0.t1)) zonas[i]!.push([z0.sa, z0.sb]);
    // Líneas de apoyo perpendiculares a d: vigas de la planta, muros que llegan a ella y apoyos lineales
    const lineas: LineaApoyo[] = [];
    const kp = this.ctx.planta.get(l.losa.planta)!;
    const tramosDe = (id: string, pts: readonly Vec2[], borde = false) => {
      for (let j = 0; j + 1 < pts.length; j++) {
        const [A, B] = [pts[j]!, pts[j + 1]!];
        const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
        if (!(L > EPS) || Math.abs((B[0] - A[0]) * d[0] + (B[1] - A[1]) * d[1]) > 1e-9 * L) continue;
        const [ta, tb] = [A[0] * n[0] + A[1] * n[1], B[0] * n[0] + B[1] * n[1]];
        lineas.push({ id, s: (A[0] * d[0] + A[1] * d[1] + B[0] * d[0] + B[1] * d[1]) / 2, ta: Math.min(ta, tb), tb: Math.max(ta, tb), ...(borde ? { borde } : {}) });
      }
    };
    const conAncho = new Set(anchosL.map((a) => a.viga));
    if (!l.rampa) {
      for (const v of this.ctx.vigas) if (v.planta === l.losa.planta && !conAncho.has(v.id)) tramosDe(v.id, v.puntos);
      for (const m of this.ctx.muros) if (kp >= m.kh && kp <= m.kb) tramosDe(m.muro.id, m.muro.puntos);
      for (const a of this.ctx.apoyosLineales) if (a.planta === l.losa.planta) tramosDe(a.id, a.puntos, a.coartados.slice(3).some(Boolean));
      // A4-6: el lado que la losa comparte con otra de su planta (la cumbrera de una cubierta, siempre),
      // perpendicular a d: una estación en él, del lado de la losa. La franja acaba ahí y, sin ella, el
      // momento sobre lo que haya debajo (un muro, un apoyo, pilares) se leía a un paso del lado
      {
        const c = l.losa.contorno;
        const sm = c.reduce((a, q) => a + q[0] * d[0] + q[1] * d[1], 0) / c.length;
        const tol = this.ctx.op.epsGeom;
        for (let j = 0; j < c.length; j++) {
          const [A, B] = [c[j]!, c[(j + 1) % c.length]!];
          const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
          if (!(L > EPS) || Math.abs((B[0] - A[0]) * d[0] + (B[1] - A[1]) * d[1]) > 1e-9 * L) continue;
          const sl = (A[0] * d[0] + A[1] * d[1] + B[0] * d[0] + B[1] * d[1]) / 2;
          const [ta, tb] = [Math.min(A[0] * n[0] + A[1] * n[1], B[0] * n[0] + B[1] * n[1]), Math.max(A[0] * n[0] + A[1] * n[1], B[0] * n[0] + B[1] * n[1])];
          for (const o of this.ctx.losas) {
            if (o === l || o.rampa || o.losa.planta !== l.losa.planta) continue;
            for (const anillo of [o.losa.contorno, ...(o.losa.huecos ?? [])])
              for (let i = 0; i < anillo.length; i++) {
                const [C, D] = [anillo[i]!, anillo[(i + 1) % anillo.length]!];
                if (Math.abs(C[0] * d[0] + C[1] * d[1] - sl) > tol || Math.abs(D[0] * d[0] + D[1] * d[1] - sl) > tol) continue;
                const [tc, td] = [C[0] * n[0] + C[1] * n[1], D[0] * n[0] + D[1] * n[1]];
                const [u0, u1] = [Math.max(ta, Math.min(tc, td)), Math.min(tb, Math.max(tc, td))];
                if (u1 - u0 > 10 * tol) lineas.push({ id: o.losa.id, s: sl, ta: u0, tb: u1, lado: sl < sm ? 1 : -1, extremo: true, compartido: true });
              }
          }
        }
      }
    } else if (pl) {
      // LI2: los lados por los que la rampa se cose con una planta (en su cota), perpendiculares a d:
      // una estación en cada uno, del lado de la rampa. Es donde la rampa se empotra en la losa de la
      // planta o apoya en su viga; sin ella, la franja sólo tendría allí estaciones de paso
      const c = l.losa.contorno;
      const sm = c.reduce((a, q) => a + q[0] * d[0] + q[1] * d[1], 0) / c.length;
      for (let j = 0; j < c.length; j++) {
        const [A, B] = [c[j]!, c[(j + 1) % c.length]!];
        const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
        if (!(L > EPS) || Math.abs((B[0] - A[0]) * d[0] + (B[1] - A[1]) * d[1]) > 1e-9 * L) continue;
        const [za, zb] = [cotaPlano(pl, A[0], A[1]), cotaPlano(pl, B[0], B[1])];
        const kc = [kp, kp + 1].find((q) => q < this.ctx.cotas.length && Math.abs(za - this.ctx.cotas[q]!) <= TOL_COSTURA && Math.abs(zb - this.ctx.cotas[q]!) <= TOL_COSTURA);
        if (kc === undefined) continue;
        const sl = (A[0] * d[0] + A[1] * d[1] + B[0] * d[0] + B[1] * d[1]) / 2;
        const [ta, tb] = [A[0] * n[0] + A[1] * n[1], B[0] * n[0] + B[1] * n[1]];
        lineas.push({ id: this.ctx.plantas[kc]!.id, s: sl, ta: Math.min(ta, tb), tb: Math.max(ta, tb), lado: sl < sm ? 1 : -1, borde: true, extremo: true });
      }
    }
    // Fase LV: de una viga que se une por sus caras, cada cara con la losa de su lado (la de menor s,
    // la de s menores); entre las caras no hay estaciones
    for (const a of anchosL) {
      // Una tira de borde (TB) no es losa, pero no tiene caras: va con la viga
      if (a.tira) continue;
      const [d0, d1, i1, i0] = a.poligono;
      const sc = (d0[0] + d1[0] + i1[0] + i0[0]) / 4 * d[0] + (d0[1] + d1[1] + i1[1] + i0[1]) / 4 * d[1];
      const caras: [number, number][] = [];
      for (const [A, B] of [
        [d0, d1],
        [i1, i0],
      ] as const) {
        const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
        if (!(L > EPS) || Math.abs((B[0] - A[0]) * d[0] + (B[1] - A[1]) * d[1]) > 1e-9 * L) continue;
        const sf = (A[0] * d[0] + A[1] * d[1] + B[0] * d[0] + B[1] * d[1]) / 2;
        const [ta, tb] = [A[0] * n[0] + A[1] * n[1], B[0] * n[0] + B[1] * n[1]];
        lineas.push({ id: a.viga, s: sf, ta: Math.min(ta, tb), tb: Math.max(ta, tb), lado: sf < sc ? -1 : 1, borde: true, cara: true });
        caras.push([sf, Math.min(ta, tb)], [sf, Math.max(ta, tb)]);
      }
      if (caras.length === 2) {
        const [s0, s1] = [Math.min(caras[0]![0], caras[2]![0]), Math.max(caras[0]![0], caras[2]![0])];
        const [t0, t1] = [Math.min(...caras.map((x) => x[1])), Math.max(...caras.map((x) => x[1]))];
        for (let i = 0; i < fr.length; i++) if (toca(i, t0, t1)) zonas[i]!.push([s0, s1]);
      }
    }
    lineas.sort((a, b) => a.s - b.s || a.ta - b.ta || (a.id < b.id ? -1 : 1));

    // Obstáculos de la recta de campos de una cara o un apoyo (LV2-h): las huellas de los pilares de
    // la losa, el ancho de las vigas, las líneas de apoyo y las caras de franja, con su rango en t.
    // `borde`: la losa acaba ahí en un borde rígido (una huella, un ancho, un apoyo lineal con giros)
    const obstaculos: { s0: number; s1: number; t0: number; t1: number; borde: boolean }[] = [];
    for (const p of huellas.values()) {
      const ed = semiextension(p.huella, d);
      const en = semiextension(p.huella, n);
      if (!(ed > 0) || !(en > 0)) continue;
      const sc = p.p[0] * d[0] + p.p[1] * d[1];
      const tc = p.p[0] * n[0] + p.p[1] * n[1];
      obstaculos.push({ s0: sc - ed, s1: sc + ed, t0: tc - en, t1: tc + en, borde: true });
    }
    for (const a of anchosL) {
      const ss = a.poligono.map((q) => q[0] * d[0] + q[1] * d[1]);
      const ts = a.poligono.map((q) => q[0] * n[0] + q[1] * n[1]);
      obstaculos.push({ s0: Math.min(...ss), s1: Math.max(...ss), t0: Math.min(...ts), t1: Math.max(...ts), borde: true });
    }
    for (const ln of lineas) obstaculos.push({ s0: ln.s, s1: ln.s, t0: ln.ta, t1: ln.tb, borde: ln.borde === true });
    for (const c of caras) for (const [a, b] of c.tramos) obstaculos.push({ s0: c.s, s1: c.s, t0: a, t1: b, borde: false });
    /** ¿Detrás de la recta s (hacia −lado), en [t0, t1], hay un borde rígido de la losa? */
    const bordeDetras = (s: number, lado: -1 | 1, t0: number, t1: number): boolean =>
      obstaculos.some((o) => o.borde && !(o.t1 <= t0 + EPS || o.t0 >= t1 - EPS) && Math.abs((lado === -1 ? o.s0 : o.s1) - s) <= EPS);
    /** Lo que hay libre desde s hacia `lado` hasta el borde más cercano de un obstáculo que solape [t0, t1] (Infinity si ninguno). */
    const libre = (s: number, lado: -1 | 1, t0: number, t1: number): number => {
      let r = Infinity;
      for (const o of obstaculos) {
        // A2-57: uno que tapa menos de la mitad del rango (lo que asoma de un pilar más ancho que su viga,
        // unos cm de la franja) no acerca la recta: sus muestras ya no cuentan (fuera de la losa) y las
        // demás quedan a un canto. Antes la llevaba a 2,5–5 cm de la cara, dentro de la capa límite
        if (Math.min(o.t1, t1) - Math.max(o.t0, t0) < 0.5 * (t1 - t0)) continue;
        for (const b of [o.s0, o.s1]) {
          const x = lado * (b - s);
          if (x > EPS && x < r) r = x;
        }
      }
      return r;
    };
    // (en una losa inclinada, el canto medido en la losa: en planta, entre kd)
    const canto = (this.cantosMuestras * l.losa.espesor) / kd;
    /** Distancia a la cara de la recta de campos de my y mxy de una estación en s hacia `lado`, en el rango [t0, t1]: δ, salvo con un borde rígido detrás. */
    const distanciaMuestras = (s: number, lado: -1 | 1, t0: number, t1: number): number => (this.muestrasEnCara || !bordeDetras(s, lado, t0, t1) ? DELTA_MUESTRAS : Math.max(DELTA_MUESTRAS, Math.min(canto, libre(s, lado, t0, t1) / 2)));
    /**
     * my y mxy de una cara o un apoyo en s, del lado `lado`, para las franjas y las ventanas: cada una
     * por la recta de campos a su distancia (LV2-h) y, si allí no hay losa en ella, a δ. Las rectas
     * distintas se cortan una vez cada una.
     */
    const muestrasCara = (s: number, lado: -1 | 1, ventanas: readonly (readonly [number, number])[] = [], rango?: readonly [number, number]): { r: PorFranja[]; rv: PorFranja[]; valido: boolean; diag: Diagnostico[] } => {
      const rectas = new Map<number, ReturnType<typeof porCampos>>();
      const recta = (dd: number) => {
        const k = Math.round(dd * 1e6);
        let c = rectas.get(k);
        if (!c) rectas.set(k, (c = porCampos(s + lado * dd, ventanas, rango)));
        return c;
      };
      let valido = true;
      const diag: Diagnostico[] = [];
      const tomar = (dd: number, de: (c: ReturnType<typeof porCampos>) => PorFranja): PorFranja => {
        let c = recta(dd);
        let x = de(c);
        if (!(x.w > EPS) && dd > DELTA_MUESTRAS) {
          dd = DELTA_MUESTRAS;
          c = recta(dd);
          x = de(c);
        }
        valido &&= c.valido;
        for (const dg of c.diag) if (!diag.some((y) => y.codigo === dg.codigo && y.mensaje === dg.mensaje)) diag.push(dg);
        return { ...x, d: dd };
      };
      const r = fr.map((f, i) => tomar(distanciaMuestras(s, lado, f.t0, f.t1), (c) => c.r[i]!));
      const rv = ventanas.map(([a, b], v) => tomar(distanciaMuestras(s, lado, a, b), (c) => c.rv[v]!));
      return { r, rv, valido, diag };
    };
    const exactas: number[][] = fr.map(() => []);
    // Ventana de cada pilar de la cara: el ancho nominal centrado en él (F-h)
    const bNominal = anchoNominal(l.losa, this.ancho);
    // A4-12: el metro de un pilar (F-h) es un metro real: en una losa maciza inclinada, 1/kn en planta
    // (en un reticular, el intereje, que se mide en planta)
    const bVentana = l.losa.reticular ? bNominal : bNominal / kn;
    /** Margen de los cortes de un pilar más allá de su ventana: mayor que el lado de una lámina (≤ 2h), con ε_snap. */
    const margenRecta = 2.5 * this.ctx.op.tamanoMalla + this.ctx.op.epsSnap;
    /**
     * Por la recta de la cara, márgenes de más a menos: el mayor si la recta sigue la malla en él; si
     * no, el que alcanza las láminas de los extremos de la ventana sin salir de ella (el corte sólo ve
     * una lámina con el centroide dentro de su rectángulo).
     */
    const margenesCara = [margenRecta, this.ctx.op.tamanoMalla, this.ctx.op.tamanoMalla / 2, EPS];
    /** Ancho en la losa de la recta s entre t0 y t1. */
    const anchoVentana = (s: number, [t0, t1]: readonly [number, number]) => (t1 > t0 ? tramosLosa(s).reduce((a, [p, q]) => a + Math.max(0, Math.min(q, t1) - Math.max(p, t0)), 0) : 0);
    /**
     * El metro de un pilar en su cara propia sp cuando la común (c.s) cae dentro de su huella (F3): el
     * corte en escalón, por la recta de la cara común a los lados de la huella y por su cara delante
     * de ella. Es el de la recta c.s con lo que transmite el enlace de la huella, con los momentos
     * trasladados a sp: los dos contornos sólo difieren en las tiras de losa entre las dos rectas. El
     * ancho es el de la ventana en la losa, con la huella (lo que pasa por ella es de la cara); my y
     * mxy, por campos a δ de la cara propia. null si no se puede (sin enlace, o el corte no vale).
     *
     * Con sp = c.s es el corte por la recta con el enlace, sin traslado; my y mxy, los de la recta
     * (`muestras`). (Lo usaba F3-d, hasta la fase HR.)
     */
    const escalon = (c: { s: number; lado: -1 | 1 }, p: { id: string; t0: number; t1: number }, sp: number, ventana: readonly [number, number], muestras?: PorFranja, soloVentana = false): { principal: PorFranja; muestras: PorFranja; diag: Diagnostico[] } | null => {
      const restriccion = enlace.get(p.id)?.id;
      if (restriccion === undefined) return null;
      const sx = c.lado === -1 ? 1 : -1;
      // El ancho de la ventana en la losa por la cara propia
      const ancho = anchoVentana(sp, ventana);
      // Sólo el tramo de la recta que puede tocar la ventana o la huella: las láminas que tienen un
      // nudo en ella, con un margen mayor que su lado (≤ 2h), y los nudos de la huella con ε_snap. Por
      // la recta de la cara (`soloVentana`), con `margenesCara`
      let rango: [number, number] = [T0, T1];
      let nod: ReturnType<typeof porNodales> = null;
      for (const margen of soloVentana ? margenesCara : [margenRecta]) {
        rango = [Math.max(T0, Math.min(ventana[0], p.t0) - margen), Math.min(T1, Math.max(ventana[1], p.t1) + margen)];
        // Los nudos de la cara de una viga según d en la tira entre las dos rectas y en la ventana
        // (PB-11): lo que la tira da ahí a la viga es del metro del pilar, como lo que da a su huella.
        // Sólo de una viga según d (el enlace va de la cara al eje según n): los nudos de la cara de la
        // viga de la recta base no son de la tira aunque una cara inclinada (LV1) los deje a unos mm de
        // ella, y con ellos entraba todo el apoyo de esa viga. Y sólo los que tienen losa flexible al
        // lado en la tira: junto a ellos, hacia la losa y hacia la base, no está la huella. Bajo lo que
        // asoma de un pilar mayor que su viga, lo que recibe la cara de la viga es lo que la huella le
        // da, no lo que la losa de la franja da al apoyo (en las esquinas de 25 × 25 con la esquina
        // fija del ejemplo 11, el metro bajaba hasta un 22 % con h = 0,75)
        const enTira: number[] = [];
        const conTira: string[] = [];
        const hp = huellas.get(p.id)!.huella;
        const dentroHuella = (q: { x: number; y: number }) => {
          const f = hp.forma;
          const [dx, dy] = [q.x - hp.c[0], q.y - hp.c[1]];
          if (!f) return false;
          if (f.tipo === "circulo") return Math.sqrt(dx * dx + dy * dy) < f.D / 2 - EPS;
          return Math.abs(dx * hp.ez[0] + dy * hp.ez[1]) < f.h / 2 - EPS && Math.abs(dx * hp.ey[0] + dy * hp.ey[1]) < f.b / 2 - EPS;
        };
        if (sp !== c.s)
          for (const rs of enlacesViga) {
            const antes = enTira.length;
            const m = nudosM[rs.maestro]!;
            for (const v of rs.esclavos) {
              const q = nudosM[v]!;
              const sv = q.x * d[0] + q.y * d[1];
              const tv = q.x * n[0] + q.y * n[1];
              const [an, ad] = [(q.x - m.x) * n[0] + (q.y - m.y) * n[1], (q.x - m.x) * d[0] + (q.y - m.y) * d[1]];
              if (!(Math.abs(an) > Math.abs(ad))) continue;
              // A 1 mm hacia la losa (de la viga hacia fuera) y hacia la base
              const [hl, hb] = [Math.sign(an) * SONDA_TIRA, Math.sign(c.s - sp) * SONDA_TIRA];
              if (dentroHuella({ x: q.x + hl * n[0] + hb * d[0], y: q.y + hl * n[1] + hb * d[1] })) continue;
              if ((sv - c.s) * c.lado > EPS && (sv - sp) * c.lado <= EPS && tv >= ventana[0] - EPS && tv <= ventana[1] + EPS) enTira.push(v);
            }
            if (enTira.length > antes) conTira.push(rs.id);
          }
        const esclavos = conTira.length ? [...enlace.get(p.id)!.esclavos, ...enTira] : undefined;
        nod = porNodales(c.s, c.lado, rango[0], rango[1], [ventana], { restricciones: [restriccion, ...conTira], ...(esclavos ? { esclavos } : {}), dx: sp === c.s ? 0 : (sp - c.s) * sx * kd });
        // Por la recta de la cara, las láminas tienen que cubrir la ventana salvo la huella y sus nudos
        // rígidos (a ≤ ε_snap): el corte no ve una lámina que cruza la recta con el centroide fuera de
        // su rectángulo, y el medio salía de medio ancho
        if (nod && soloVentana && nod.rv[0]!.w + anchoVentana(sp, [Math.max(ventana[0], p.t0 - this.ctx.op.epsSnap), Math.min(ventana[1], p.t1 + this.ctx.op.epsSnap)]) < ancho - EPS) nod = null;
        if (nod) break;
      }
      if (!nod) return null;
      const principal = nod.rv[0]!;
      for (let kc = 0; kc < nc; kc++) principal.m[3 * kc]! += nod.resto[kc]!;
      for (let kc = 0; kc < nc; kc++) principal.v[kc]! += nod.restoV[kc]!;
      for (let kc = 0; kc < nc; kc++) principal.n[kc]! += nod.restoN[kc]!;
      for (let kc = 0; kc < nc; kc++) principal.t[kc]! += nod.restoT[kc]!;
      // A4-6: el ancho en ábaco, con la huella (lo que la recta base mide es la losa fuera de ella: junto
      // a un pilar de borde quedaba menos de la mitad del ancho y la estación salía como de nervio)
      if (principal.w > EPS) principal.wAbaco = Math.min(ancho, (principal.wAbaco * ancho) / principal.w);
      principal.w = ancho;
      if (this.lateralEscalon && sp !== c.s) {
        // PB-12: los bordes de la ventana en la tira, con la losa a los dos lados. x_l va de fuera hacia
        // la ventana, así que el corte da lo de dentro sobre lo de fuera. T es el vector (sobre x_l) y My
        // va con el convenio de las barras (por eso el traslado es My − dx·Vz), así que
        // My(cara) = My(base) + Σ T_l·(x_l·y_f). Con `"canto"`, el mismo largo, a un canto de la cara
        // hacia el vano (fuera de la capa límite de la cara de la viga, como las muestras de LV2-h)
        const yf: Vec2 = [-sx * d[1], sx * d[0]];
        const sm = (c.s + sp) / 2;
        const s0 = this.lateralEscalon === "canto" ? sp + c.lado * l.losa.espesor : sp;
        for (const [tw, o] of [
          [ventana[0], -1],
          [ventana[1], 1],
        ] as const) {
          if (!(anchoVentana(sm, [tw - 1e-4, tw]) > 0.5e-4 && anchoVentana(sm, [tw, tw + 1e-4]) > 0.5e-4)) continue;
          const xl: Vec2 = [-o * n[0], -o * n[1]];
          const ya = (c.s - sp) * (d[0] * -xl[1] + d[1] * xl[0]);
          const O = punto(s0, tw);
          const cl: Corte = { id: `${l.losa.id}:${k}@${sp.toFixed(3)}/${tw.toFixed(3)}`, origen: [O[0], O[1], z], x: [xl[0], xl[1], 0], vz: [0, 0, 1], y: [Math.min(0, ya), Math.max(0, ya)], z: [0, 0], soloLaminas: true, metodo: "campos", cuadratura: 2 };
          const rl = this.cortes.cortar(cl, this.casos, this.campos);
          if (!rl.valido) return null;
          const f = xl[0] * yf[0] + xl[1] * yf[1];
          for (let kc = 0; kc < nc; kc++) principal.m[3 * kc]! += f * rl.esfuerzos[6 * kc + 3]!;
        }
      }
      if (muestras) return { principal, muestras, diag: nod.diag };
      const cam = muestrasCara(sp, c.lado, [ventana], rango);
      return { principal, muestras: cam.rv[0]!, diag: [...nod.diag, ...(cam.valido ? [] : cam.diag)] };
    };
    /**
     * El metro de un pilar por la recta sp de una cara sin nudos de su huella delante: el corte por
     * fuerzas nodales de la recta en su ventana, sin el enlace (no la cruza); my y mxy, por campos a δ.
     * null si no sigue la malla: también si sus láminas no cubren la ventana en la losa (una que cruza
     * la recta con el centroide fuera de la ventana no la ve el corte).
     */
    const directa = (sp: number, lado: -1 | 1, p: { t0: number; t1: number }, ventana: readonly [number, number]): { principal: PorFranja; muestras: PorFranja; diag: Diagnostico[] } | null => {
      for (const margen of margenesCara) {
        const rango: [number, number] = [Math.max(T0, Math.min(ventana[0], p.t0) - margen), Math.min(T1, Math.max(ventana[1], p.t1) + margen)];
        const nod = porNodales(sp, lado, rango[0], rango[1], [ventana]);
        if (!nod || nod.rv[0]!.w < anchoVentana(sp, ventana) - EPS) continue;
        const cam = muestrasCara(sp, lado, [ventana], rango);
        return { principal: nod.rv[0]!, muestras: cam.rv[0]!, diag: [...nod.diag, ...(cam.valido ? [] : cam.diag)] };
      }
      return null;
    };
    /**
     * Fuerzas nodales por la recta de una cara. La recta sólo está sembrada en sus `tramos` (se corta
     * junto a los pilares ajenos y las vigas casi paralelas, `carasFranjas`): si la recta entera no
     * sigue la malla, un corte por tramo, y una franja o una ventana que toca un tramo que no sigue la
     * malla queda sin corte (`falla`). Antes, la cara entera se quedaba sin estación en todas sus
     * franjas. Con la recta entera, el corte de siempre (los mismos bits).
     */
    const porNodalesCara = (c: (typeof caras)[number], ventanas: readonly (readonly [number, number])[]) => {
      const entera = porNodales(c.s, c.lado, T0, T1, ventanas);
      if (entera) return { ...entera, falla: fr.map(() => false), fallaV: ventanas.map(() => false) };
      const partes = c.tramos.map(([a, b]) => ({ a, b, nod: porNodales(c.s, c.lado, Math.max(T0, a), Math.min(T1, b), ventanas) }));
      if (!partes.some((x) => x.nod)) return null;
      const r = fr.map(vacio);
      const rv = ventanas.map(vacio);
      const sumar = (q: PorFranja, o: PorFranja) => {
        q.w += o.w;
        q.wAbaco += o.wAbaco;
        for (let j = 0; j < q.m.length; j++) q.m[j]! += o.m[j]!;
        for (let j = 0; j < q.v.length; j++) q.v[j]! += o.v[j]!;
        for (let j = 0; j < q.n.length; j++) q.n[j]! += o.n[j]!;
        for (let j = 0; j < q.t.length; j++) q.t[j]! += o.t[j]!;
      };
      for (const x of partes) {
        if (!x.nod) continue;
        x.nod.r.forEach((o, i) => sumar(r[i]!, o));
        x.nod.rv.forEach((o, v) => sumar(rv[v]!, o));
      }
      const falla = (t0: number, t1: number) => partes.some((x) => !x.nod && x.a < t1 - EPS && x.b > t0 + EPS);
      return { r, rv, diag: partes.flatMap((x) => x.nod?.diag ?? []), falla: fr.map((f) => falla(f.t0, f.t1)), fallaV: ventanas.map(([a, b]) => falla(a, b)) };
    };
    for (const c of caras) {
      const ventanas = c.pilares.map((p): [number, number] => [(p.t0 + p.t1) / 2 - bVentana / 2, (p.t0 + p.t1) / 2 + bVentana / 2]);
      const nod = porNodalesCara(c, ventanas);
      const cam = muestrasCara(c.s, c.lado, ventanas);
      // El escalón de cada pilar de la cara, una vez aunque lo toquen varias franjas
      const escalones = new Map<number, ReturnType<typeof escalon>>();
      const escalonDe = (v: number, sp: number) => {
        if (!escalones.has(v)) escalones.set(v, escalon(c, c.pilares[v]!, sp, ventanas[v]!, sp === c.s ? cam.rv[v] : undefined));
        return escalones.get(v)!;
      };
      for (let i = 0; i < fr.length; i++) {
        if (!c.tramos.some(([a, b]) => toca(i, a, b))) continue;
        const tocan = c.pilares.map((p, v) => ({ p, v })).filter(({ p }) => toca(i, p.t0, p.t1));
        const piezas = tocan.map(({ p }) => p.id);
        // La franja que toca un pilar toma la ventana centrada en él (la del que más la ocupa)
        const v = tocan.sort((x, y) => Math.min(fr[i]!.t1, y.p.t1) - Math.max(fr[i]!.t0, y.p.t0) - (Math.min(fr[i]!.t1, x.p.t1) - Math.max(fr[i]!.t0, x.p.t0)))[0]?.v;
        const dg = new Diagnosticos();
        // El pilar de la ventana con la cara común dentro de su huella: su metro, en su cara propia.
        // (Hasta la fase HR, en la cara común por la del pilar entraba también lo que transmitía su
        // enlace por los nudos rígidos de fuera de la huella delante de la cara, F3-d; ya no los hay.)
        const pv = v !== undefined ? c.pilares[v]! : null;
        const sp = pv ? propia(pv.id, c) : c.s;
        if (pv && sp !== c.s) {
          const e = escalonDe(v!, sp);
          if (e) {
            est[i]!.push(estacion(i, sp, "cara", c.lado, e.principal, e.muestras, "fuerzas-nodales", piezas, e.diag, [...ventanas[v!]!]));
            exactas[i]!.push(sp);
            continue;
          }
          dg.aviso(
            "franja/cara-comun-dentro",
            `En la franja ${fr[i]!.id}, el metro de ${pv.id} no se ha podido medir en su cara (s = ${sp.toFixed(3)} m): va en la cara común de su línea (s = ${c.s.toFixed(3)} m), dentro de su huella, donde el momento puede salir hasta un 50 % bajo. Revise ahí el armado. El fallo es del compilador: avise para corregirlo.`,
            [fr[i]!.id, pv.id],
          );
        }
        const diag = [...(nod?.diag ?? []), ...(cam.valido ? [] : cam.diag)];
        const sinCorte = !nod || (v !== undefined ? nod.fallaV[v]! : nod.falla[i]!);
        const principal = !sinCorte ? (v !== undefined ? nod.rv[v]! : nod.r[i]!) : vacio();
        const muestras = v !== undefined ? cam.rv[v]! : cam.r[i]!;
        if (sinCorte) dg.aviso("franja/cara-sin-corte", `La cara s = ${c.s.toFixed(3)} m de la franja ${fr[i]!.id} no sigue la malla: no tiene estación.`, [fr[i]!.id]);
        est[i]!.push(estacion(i, c.s, "cara", c.lado, principal, muestras, "fuerzas-nodales", piezas, [...diag, ...dg.lista], v !== undefined ? [...ventanas[v]!] : undefined));
        exactas[i]!.push(c.s);
      }
    }
    // Pilares sin cara de franja en esta dirección (de borde, o atravesados por una viga o un muro
    // según n: SP-3, SP-4): su metro en cada cara, por la recta de la cara si sigue la malla en su
    // ventana o, si no, por el escalón desde una recta de la malla que atraviese su huella, con lo que
    // transmite su enlace en los dos casos. Sin ello, la franja sólo tenía allí estaciones por campos
    // pegadas a la esquina del pilar, hasta un 40 % bajas, y la de apoyo en el eje sin la huella
    // Los pilares que se quedan sin estación en sus caras, con la causa, para el aviso
    const sinEstacion: { id: string; t0: number; t1: number; girado: boolean }[] = [];
    // Fase LV: un pilar dentro del ancho de una viga que va según n (la que se une a la losa por sus
    // caras) se apoya en ella: el apoyo de la franja son las caras de la viga, con sus estaciones. Pero
    // sólo si su huella no sale del ancho (LV2, `refinamiento-vigas.md` §14): si la cruza (un 40 bajo
    // una viga de 30, tapado), los nudos de la cara delante de ella son rígidos con él y la losa está
    // empotrada en el pilar, no apoyada en la viga; su metro va entonces como el de cualquier pilar
    // sin cara de franja, por el escalón desde la cara de la viga (una recta de la malla por su
    // huella), y la estación de apoyo deja fuera lo suyo. Antes la de apoyo cargaba con esa parte sólo
    // cuando la malla no dejaba láminas rígidas enteras delante de la huella: en la misma estación,
    // −14 kN·m/m con h = 0,25 y −53 con 0,125. El centro del pilar, en el ancho cerrado y con
    // holgura: el de un pilar en el extremo de la viga cae en el borde del polígono, y
    // `puntoEnPoligono` lo daba dentro en un extremo y fuera en el otro
    const enVigaSegunN = (q: Vec2, ed: number) =>
      anchosL.some(({ poligono, b, tira }) => {
        if (tira) return false;
        const [d0, d1, i1, i0] = [poligono[0]!, poligono[1]!, poligono[2]!, poligono[3]!];
        const A: Vec2 = [(d0[0] + i0[0]) / 2, (d0[1] + i0[1]) / 2];
        const B: Vec2 = [(d1[0] + i1[0]) / 2, (d1[1] + i1[1]) / 2];
        const L = Math.sqrt((B[0] - A[0]) * (B[0] - A[0]) + (B[1] - A[1]) * (B[1] - A[1]));
        if (!(L > EPS)) return false;
        const u: Vec2 = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
        if (Math.abs(u[0] * n[0] + u[1] * n[1]) < COSENO_APOYO_PILAR) return false;
        const s = (q[0] - A[0]) * u[0] + (q[1] - A[1]) * u[1];
        const t = -(q[0] - A[0]) * u[1] + (q[1] - A[1]) * u[0];
        return s >= -EPS && s <= L + EPS && Math.abs(t) + ed <= b / 2 + EPS;
      });
    // A2-56: los pilares que se dan por apoyados en una viga según n, para comprobar después que la
    // franja que los toca tiene estación de apoyo junto a ellos
    const apoyados: { id: string; sc: number; ed: number; t0: number; t1: number }[] = [];
    for (const p of huellas.values()) {
      if (porPilar.has(p.id) || !enlace.has(p.id) || !p.huella.forma) continue;
      const ed = semiextension(p.huella, d);
      const en = semiextension(p.huella, n);
      if (anchosL.length && enVigaSegunN(p.p, ed)) {
        const tc = p.p[0] * n[0] + p.p[1] * n[1];
        apoyados.push({ id: p.id, sc: p.p[0] * d[0] + p.p[1] * d[1], ed, t0: tc - en, t1: tc + en });
        continue;
      }
      const sc = p.p[0] * d[0] + p.p[1] * d[1];
      const tc = p.p[0] * n[0] + p.p[1] * n[1];
      const pz = { id: p.id, t0: tc - en, t1: tc + en };
      // Un pilar girado o circular no tiene una cara recta que medir, salvo si su huella cruza las
      // caras del ancho de una viga según n: entonces su metro va por el escalón desde la cara de la
      // viga, como el de uno alineado (la recta es la de la viga, no la suya)
      const recto = alineada(p.huella, d);
      const cruzaViga = anchosL.length > 0 && enVigaSegunN(p.p, 0);
      if (!recto && !cruzaViga) {
        sinEstacion.push({ ...pz, girado: true });
        continue;
      }
      const ventana: [number, number] = [tc - bVentana / 2, tc + bVentana / 2];
      // Rectas de la malla que atraviesan su huella: líneas de apoyo y caras comunes de otros pilares
      const bases = [...new Set([...lineas.filter((ln) => ln.ta <= tc + EPS && ln.tb >= tc - EPS).map((ln) => ln.s), ...caras.map((c) => c.s)])].filter((x) => Math.abs(x - sc) < ed - EPS);
      const hechas: { sp: number; lado: -1 | 1; e: NonNullable<ReturnType<typeof escalon>> }[] = [];
      let conVano = false;
      for (const lado of [-1, 1] as const) {
        const sp = sc + lado * ed;
        // Sin losa al otro lado de la cara (la de fuera de un pilar de borde): sin estación
        const fuera = tramosLosa(sp + lado * this.ctx.op.tamanoMalla).reduce((a, [x, y]) => a + Math.max(0, Math.min(y, ventana[1]) - Math.max(x, ventana[0])), 0);
        if (!(fuera > EPS)) continue;
        conVano = true;
        // Por la recta de la cara, si sigue la malla en la ventana: el corte de la recta, como en las
        // caras de franja (el enlace no la cruza: sólo la huella es rígida, fase HR)
        let e = !this.caraDirecta || !recto ? null : directa(sp, lado, pz, ventana);
        // Desde la más cercana a la cara: en la tira entre las dos, lo que se lleva una viga a lo largo no lo cuenta el corte
        for (const b of [...bases].sort((x, y) => Math.abs(x - sp) - Math.abs(y - sp) || x - y)) e ??= escalon({ s: b, lado }, pz, sp, ventana);
        if (e) hechas.push({ sp, lado, e });
      }
      if (!hechas.length) {
        if (conVano) sinEstacion.push({ ...pz, girado: false });
        continue;
      }
      for (let i = 0; i < fr.length; i++) {
        if (!toca(i, pz.t0, pz.t1)) continue;
        zonas[i]!.push([sc - ed, sc + ed]);
        for (const { sp, lado, e } of hechas) {
          est[i]!.push(estacion(i, sp, "cara", lado, e.principal, e.muestras, "fuerzas-nodales", [p.id], e.diag, [...ventana]));
          exactas[i]!.push(sp);
        }
      }
    }
    const enApoyo = (i: number, s: number) => zonas[i]!.some(([a, b]) => s > a + EPS && s < b - EPS);
    const cercaDeExacta = (i: number, s: number) => exactas[i]!.some((x) => Math.abs(x - s) <= EPS);

    /**
     * En la cara de una viga (LV2 §14): las ventanas de los pilares cuya huella cruza la recta de la
     * cara (los que la viga tapa, un 40 bajo una de 30). Lo que cae en ellas es del metro del pilar, que
     * se mide por el escalón desde esta misma recta: la estación de apoyo de la franja queda sin ello.
     * Antes cargaba con la parte empotrada en el pilar sólo cuando la malla no dejaba láminas rígidas
     * enteras delante de la huella (−14 o −53 kN·m/m en la misma estación, según h).
     */
    const ventanasEnCara = (ln: { s: number; ta: number; tb: number }): [number, number][] => {
      const r: [number, number][] = [];
      for (const p of huellas.values()) {
        if (!enlace.has(p.id) || !p.huella.forma) continue;
        const ed = semiextension(p.huella, d);
        const sc = p.p[0] * d[0] + p.p[1] * d[1];
        const tc = p.p[0] * n[0] + p.p[1] * n[1];
        if (!(Math.abs(sc - ln.s) < ed - EPS) || tc < ln.ta - EPS || tc > ln.tb + EPS) continue;
        r.push([tc - bVentana / 2, tc + bVentana / 2]);
      }
      return r;
    };
    /**
     * SM-4b (decisión del usuario, 2026-12-22): los pilares **enrasados** con la cara de la viga (un 40
     * bajo una viga de 40), con losa delante: la huella no cruza la recta, pero tiene un lado en ella, y
     * lo que la losa da a sus nudos entra en el pilar y no en la viga. Es del punzonamiento: contado
     * también en el cortante de la losa en la cara, salía hasta 3,4 veces su resistencia. Se quita sólo
     * del cortante (con el ancho de esos nudos): el momento es el de la losa y no cambia.
     */
    const pilaresEnrasados = (ln: { s: number; ta: number; tb: number }): [number, number][] => {
      const r: [number, number][] = [];
      for (const p of huellas.values()) {
        if (!enlace.has(p.id) || !p.huella.forma || !alineada(p.huella, d)) continue;
        const sc = p.p[0] * d[0] + p.p[1] * d[1];
        if (Math.abs(Math.abs(sc - ln.s) - semiextension(p.huella, d)) > EPS) continue;
        const tc = p.p[0] * n[0] + p.p[1] * n[1];
        const en = semiextension(p.huella, n);
        if (Math.min(tc + en, ln.tb) - Math.max(tc - en, ln.ta) > EPS) r.push([tc - en, tc + en]);
      }
      return r;
    };
    // A2-3: las líneas de la misma recta y lado (una viga dibujada por vanos da una por vano) van juntas
    // en una estación por franja; antes, la primera tapaba a las demás (`cercaDeExacta`) y la franja que
    // pasa por el pilar donde se unen dos vigas salía con una astilla de su ancho
    const grupos: LineaApoyo[][] = [];
    for (const ln of lineas) {
      const g = grupos.find((x) => Math.abs(x[0]!.s - ln.s) <= EPS && x[0]!.lado === ln.lado && !!x[0]!.cara === !!ln.cara && !!x[0]!.extremo === !!ln.extremo);
      if (g) g.push(ln);
      else grupos.push([ln]);
    }
    for (const g of grupos) {
      const s = g[0]!.s;
      for (const lado of g[0]!.lado ? [g[0]!.lado] : ([-1, 1] as const)) {
        const nods = g.flatMap((ln) => {
          const nod = porNodales(ln.s, lado, ln.ta, ln.tb, [], undefined, ln.cara || ln.compartido ? ventanasEnCara(ln) : [], ln.cara || ln.compartido ? pilaresEnrasados(ln) : []);
          return nod ? [{ ln, nod }] : [];
        });
        if (!nods.length) continue;
        // El ancho en losa de la franja, un poco dentro del lado tomado: en la recta misma de la cara de
        // una viga, su ancho se restaba entero en una de las dos caras y la cobertura no se aplicaba (A2-3)
        const tramos = tramosLosa(s + lado * 10 * EPS);
        const cam = muestrasCara(s, lado);
        for (let i = 0; i < fr.length; i++) {
          const f = fr[i]!;
          if (!(g[0]!.extremo ? s > f.s0 - EPS && s < f.s1 + EPS : s > f.s0 + EPS && s < f.s1 - EPS) || enApoyo(i, s) || cercaDeExacta(i, s)) continue;
          // Lo de todas las líneas del grupo en la franja (con una sola, la suya tal cual)
          const usadas = nods.filter((x) => x.nod.r[i]!.w > EPS);
          if (!usadas.length) continue;
          let suma: PorFranja = usadas[0]!.nod.r[i]!;
          if (usadas.length > 1) {
            suma = vacio();
            for (const { nod } of usadas) {
              const q = nod.r[i]!;
              suma.w += q.w;
              suma.wAbaco += q.wAbaco;
              for (let a = 0; a < suma.m.length; a++) suma.m[a]! += q.m[a]!;
              for (let a = 0; a < suma.v.length; a++) suma.v[a]! += q.v[a]!;
              for (let a = 0; a < suma.n.length; a++) suma.n[a]! += q.n[a]!;
              for (let a = 0; a < suma.t.length; a++) suma.t[a]! += q.t[a]!;
              if (q.vPilar) {
                const v = (suma.vPilar ??= new Float64Array(nc));
                suma.wPilar = (suma.wPilar ?? 0) + q.wPilar!;
                for (let a = 0; a < nc; a++) v[a]! += q.vPilar[a]!;
              }
            }
          }
          const enLosaF = tramos.reduce((a, [p, q]) => a + Math.max(0, Math.min(q, f.t1) - Math.max(p, f.t0)), 0);
          if (!(suma.w >= COBERTURA_APOYO * enLosaF - EPS)) continue;
          const piezas = [...new Set(usadas.map((x) => x.ln.id))];
          est[i]!.push(estacion(i, s, "apoyo", lado, suma, cam.r[i]!, "fuerzas-nodales", piezas, [...usadas.flatMap((x) => x.nod.diag), ...(cam.valido ? [] : cam.diag)]));
        }
      }
      for (let i = 0; i < fr.length; i++) if (est[i]!.some((e) => e.tipo === "apoyo" && e.s === s)) exactas[i]!.push(s);
    }
    // A2-56: un pilar que se da por apoyado en una viga según n, con losa a un lado, y una franja que lo
    // toca sin estación de apoyo (ni de cara) de ese lado junto a él: se avisa. Pasa en el pilar del
    // extremo de una viga que acaba en su centro con la losa siguiendo más allá (un vuelo): la cara de la
    // viga sólo cubre parte de la franja y la estación de apoyo no pasa la cobertura. Antes, sin aviso
    const bMax = Math.max(0, ...anchosL.filter((a) => !a.tira).map((a) => a.b));
    const sinEstacionFranja = new Map<number, { id: string; girado: boolean }[]>();
    for (const p of apoyados)
      for (let i = 0; i < fr.length; i++) {
        const f = fr[i]!;
        if (!toca(i, p.t0, p.t1)) continue;
        const [a, b] = [Math.max(f.t0, p.t0), Math.min(f.t1, p.t1)];
        const falta = ([-1, 1] as const).some((lado) => {
          const conLosa = tramosLosa(p.sc + lado * (p.ed + this.ctx.op.tamanoMalla)).some(([x, y]) => Math.min(y, b) - Math.max(x, a) > EPS);
          return conLosa && !est[i]!.some((e) => (e.tipo === "apoyo" || e.tipo === "cara") && e.valido && e.lado === lado && Math.abs(e.s - p.sc) <= p.ed + bMax + EPS);
        });
        if (falta) sinEstacionFranja.set(i, [...(sinEstacionFranja.get(i) ?? []), { id: p.id, girado: false }]);
      }

    // Paso: una recta por campos cada PASO_ESTACIONES. Lo de los modos (VS4), soltado al empezar (lo
    // de las caras y los apoyos está repartido por toda la losa) y cada RECTAS_POR_SUELTA rectas
    const S0 = Math.min(...fr.map((f) => f.s0));
    const S1 = Math.max(...fr.map((f) => f.s1));
    const nPasos = Math.floor((S1 - S0) / PASO_ESTACIONES - 1e-9);
    let rectas = 0;
    // A2-2 (decisión del usuario): por campos, las estaciones de paso de una recta suman menos momento
    // que el equilibrio (−7…−8 % en el centro de vano con h = 0,75; −2 % con 0,375). Su mx se escala,
    // por caso, con el cociente entre el corte exacto (fuerzas nodales) y el de campos en la recta de la
    // malla más cercana (a menos de h): la que pasa por más nudos de la losa. Sin una recta así, o con
    // un cociente fuera de [1/2, 2] (un momento casi nulo, cerca de un punto de inflexión), como antes
    const lineasMalla = (() => {
      const cuenta = new Map<number, number>();
      for (let li = 0; li < lam.length; li++) {
        if (!enLosa(li)) continue;
        for (const v of this.modelo.laminas![li]!.nudos) {
          const nd = this.modelo.nudos[v]!;
          const sv = Math.round((nd.x * d[0] + nd.y * d[1]) * 1e6) / 1e6;
          cuenta.set(sv, (cuenta.get(sv) ?? 0) + 1);
        }
      }
      return new Map([...cuenta].filter(([, c]) => c >= 4));
    })();
    const cocientes = new Map<number, Float64Array | null>();
    const cocienteEn = (sm: number): Float64Array | null => {
      if (cocientes.has(sm)) return cocientes.get(sm)!;
      let q: Float64Array | null = null;
      const nod = porNodales(sm, -1, T0, T1);
      if (nod) {
        const cam = porCampos(sm);
        if (cam.valido) {
          q = new Float64Array(nc);
          for (let kc = 0; kc < nc; kc++) {
            let [ex, cp] = [0, 0];
            for (let i = 0; i < fr.length; i++) {
              ex += nod.r[i]!.m[3 * kc]!;
              cp += cam.r[i]!.m[3 * kc]!;
            }
            const c = ex / cp;
            q[kc] = Number.isFinite(c) && c >= 0.5 && c <= 2 ? c : 1;
          }
        }
      }
      cocientes.set(sm, q);
      return q;
    };
    const hMalla = this.ctx.op.tamanoMalla;
    const cocientePaso = (s: number): Float64Array | null => {
      // Las rectas de la malla a menos de h, de la más cercana a la más lejana: la primera con corte exacto
      // A2-63: a igual distancia (a EPS; una estación de paso a mitad de dos rectas), el mayor de los
      // cocientes de las dos, caso a caso (del lado de la seguridad). Antes decidía el último bit de la
      // distancia, y al trasladar la planta la estación tomaba el cociente de la otra recta (hasta un
      // 7 % de su mx; junto a un punto de inflexión, la mitad)
      const cerca = [...lineasMalla.keys()].filter((x) => Math.abs(x - s) <= hMalla + EPS).sort((a, b) => Math.abs(a - s) - Math.abs(b - s) || a - b);
      for (let j = 0; j < cerca.length; j++) {
        const dj = Math.abs(cerca[j]! - s);
        // Las de la misma distancia que la primera con corte exacto
        const iguales = cerca.slice(j).filter((x) => Math.abs(Math.abs(x - s) - dj) <= EPS);
        const qs = iguales.map(cocienteEn).filter((q): q is Float64Array => q !== null);
        if (!qs.length) {
          j += iguales.length - 1;
          continue;
        }
        if (qs.length === 1) return qs[0]!;
        return Float64Array.from(qs[0]!, (_, kc) => Math.max(...qs.map((q) => q[kc]!)));
      }
      return null;
    };
    // CO4-8: la planta de los muros que llegan a la de la losa, un rectángulo por tramo (en su eje ± e/2)
    const espesores: Vec2[][] = l.rampa
      ? []
      : this.ctx.muros
          .filter((m) => kp >= m.kh && kp <= m.kb)
          .flatMap((m) =>
            m.muro.puntos.slice(1).flatMap((B, j): Vec2[][] => {
              const A = m.muro.puntos[j]!;
              const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
              if (!(L > EPS)) return [];
              const [x, y] = [(-(B[1] - A[1]) / L) * (m.muro.espesor / 2), ((B[0] - A[0]) / L) * (m.muro.espesor / 2)];
              // Con su punta incluida: una recta por ella lo corta, se mire del lado que se mire
              const [u, v] = [((B[0] - A[0]) / L) * 20 * EPS, ((B[1] - A[1]) / L) * 20 * EPS];
              const [a, b]: [Vec2, Vec2] = [[A[0] - u, A[1] - v], [B[0] + u, B[1] + v]];
              return [[[a[0] + x, a[1] + y], [b[0] + x, b[1] + y], [b[0] - x, b[1] - y], [a[0] - x, a[1] - y]]];
            }),
          );
    /** Ancho de losa de la recta s entre t0 y t1 que cae en el espesor de un muro (en su borde, el mayor de los dos lados). */
    const enMuro = (s: number, t0: number, t1: number): number => {
      if (!espesores.length) return 0;
      const ancho = (r: readonly (readonly [number, number])[]) => r.reduce((a, [p, q]) => a + Math.max(0, Math.min(q, t1) - Math.max(p, t0)), 0);
      return Math.max(...[-1, 1].map((o) => ancho(tramosLosa(s + o * 10 * EPS)) - ancho(tramosRectaLosa(l.region, [...polisAncho, ...espesores], d, n, s + o * 10 * EPS))));
    };
    for (let j = 1; j <= nPasos; j++) {
      const s = S0 + j * PASO_ESTACIONES;
      const quien = fr.map((f, i) => s > f.s0 + EPS && s < f.s1 - EPS && !enApoyo(i, s) && !cercaDeExacta(i, s));
      if (!quien.some(Boolean)) continue;
      if (rectas++ % RECTAS_POR_SUELTA === 0) this.efimeros?.soltar();
      const cam = porCampos(s);
      const q = cam.valido ? cocientePaso(s) : null;
      fr.forEach((_, i) => {
        if (!quien[i] || !(cam.r[i]!.w > EPS)) return;
        let p = cam.r[i]!;
        if (q) {
          p = { ...p, m: Float64Array.from(p.m) };
          for (let kc = 0; kc < nc; kc++) p.m[3 * kc]! *= q[kc]!;
        }
        const e = estacion(i, s, "paso", 0, p, cam.r[i]!, "campos", [], cam.valido ? [] : cam.diag);
        const m = enMuro(s, fr[i]!.t0, fr[i]!.t1);
        if (m > EPS) e.anchoSinMuros = Math.max(0, e.anchoEnLosa - m * kn);
        est[i]!.push(e);
      });
    }

    // Esquinas entrantes de la losa, en (s, t), y el radio en el que sus estaciones no valen. Sin las
    // que caen en la huella de un pilar o en el ancho de una viga, o en su borde: la losa no llega a
    // ellas, acaba en la cara, y junto al hueco queda una esquina de 90° entre un borde libre y una cara
    // apoyada, que no es singular (`validacion/esquinas/apoyadas.ts`: junto a un pilar las estaciones
    // convergen igual con el hueco que sin él). Una tira de borde (TB) sí cuenta: no apoya la losa, que
    // sigue a su lado, y en su extremo el borde pasa de libre a pegado a la tira (§12: no converge)
    const eps = this.ctx.op.epsGeom;
    const tapada = (p: Vec2) => [...huellas.values()].some((h) => distanciaAHuella(p, h.huella) <= 10 * eps) || anchosL.some((a) => !a.tira && nudoEnHuella(p, a.poligono, eps));
    const esquinas = esquinasEntrantes(l.region)
      .filter((q) => !tapada(q.p))
      .map((q) => ({ ...q, s: q.p[0] * d[0] + q.p[1] * d[1], t: q.p[0] * n[0] + q.p[1] * n[1] }));
    const radio = Math.max(this.ctx.op.tamanoMalla, bNominal / 2);
    fr.forEach((f, i) => {
      const e = est[i]!.sort((a, b) => a.s - b.s || a.lado - b.lado);
      const diag = new Diagnosticos();
      // Estaciones cuya recta (en la franja, o en su ventana) pasa a ≤ radio de una esquina entrante
      const junto = (x: EstacionFranja, q: (typeof esquinas)[number]) => {
        const [t0, t1] = x.ventana ?? [f.t0, f.t1];
        return Math.hypot(x.s - q.s, Math.max(0, t0 - q.t, q.t - t1)) <= radio + EPS;
      };
      // Por esquina, el tramo de estaciones que pasa junto a ella
      const tramos = esquinas.flatMap((q) => {
        const xs = e.filter((x) => junto(x, q));
        return xs.length ? [{ q, s0: xs[0]!.s, s1: xs[xs.length - 1]!.s }] : [];
      });
      if (tramos.length) {
        const deHueco = tramos.some((x) => x.q.hueco);
        const lista = tramos.map(({ q, s0, s1 }) => `${s0 === s1 ? `en s = ${s0.toFixed(3)} m` : `de s = ${s0.toFixed(3)} a ${s1.toFixed(3)} m`}, junto a (${q.p[0].toFixed(2)}; ${q.p[1].toFixed(2)})`).join("; ");
        diag.aviso(
          "franja/esquina-entrante",
          `La franja ${f.id} pasa a menos de ${radio.toFixed(2)} m de ${tramos.length > 1 ? "esquinas entrantes" : "una esquina entrante"} de la losa ${l.losa.id}${deHueco ? " (de un hueco)" : ""}: ${lista}. Junto a una esquina entrante el momento es singular: ahí los valores de la franja dependen de la malla (con h = 0,75, del −40 % al +100 % de los de una malla fina) y, pegados a la esquina, no convergen. No los lea como la demanda de la franja: arme la esquina con su refuerzo (barras de borde y en diagonal) y compruebe el resto.`,
          [f.id, l.losa.id],
        );
      }
      const sin = [...sinEstacion.filter((p) => toca(i, p.t0, p.t1)), ...(sinEstacionFranja.get(i) ?? []).filter((p) => !sinEstacion.some((q) => q.id === p.id && toca(i, q.t0, q.t1)))];
      if (sin.length) {
        const causa = (g: boolean) => (g ? "circular o girado respecto a los ejes de la losa" : "su cara no sigue la malla ni hay una recta de la malla por su huella desde la que medirla");
        const causas = [...new Set(sin.map((p) => p.girado))];
        const lista = causas.length > 1 ? sin.map((p) => `${p.id} (${causa(p.girado)})`).join(", ") : `${sin.map((p) => p.id).join(", ")} (${causa(causas[0]!)})`;
        diag.aviso(
          "franja/pilar-sin-cara",
          `La franja ${f.id} pasa por ${sin.length > 1 ? "los pilares" : "el pilar"} ${lista} sin estación en sus caras: junto a ${sin.length > 1 ? "ellos" : "él"} sus momentos son por campos o los de la línea de apoyo, que en la cara de un pilar se quedan cortos (C5-2; hasta un 50 % con h = 0,75). Revise ahí el armado o afine la malla.`,
          [f.id, ...sin.map((p) => p.id)],
        );
      }
      this.hechas.set(f.id, { franja: f, estaciones: e, diagnosticos: diag.lista });
    });
  }
}

/** Tolerancia de una componente horizontal de una carga para contarla (kN, kN/m, kN/m²). */
const HORIZONTAL_MINIMA = 1e-9;

/**
 * R4 (F23): las cargas de casos G o Q con componente horizontal que caen en una losa (las del viento y
 * el sismo, no: las recoge el diafragma, que está para eso). Sus ids.
 */
export function cargasHorizontalesEnLosa(ctx: Contexto, l: LosaCompilada): string[] {
  const accion = new Map(ctx.casos.map((c) => [c.id, c.accion?.tipo]));
  const r = l.region;
  const enLosa = (p: Vec2) => puntoEnRegion(p, r);
  const horizontal = (v: readonly number[] | undefined) => !!v && (Math.abs(v[0]!) > HORIZONTAL_MINIMA || Math.abs(v[1]!) > HORIZONTAL_MINIMA);
  const ids: string[] = [];
  for (const c of ctx.cargas) {
    const t = accion.get(c.caso);
    if (t !== "G" && t !== "Q") continue;
    let cae = false;
    if (c.tipo === "puntual") cae = c.planta === l.losa.planta && horizontal(c.F) && enLosa([c.x, c.y]);
    else if (c.tipo === "lineal") {
      if (c.planta === l.losa.planta && horizontal(c.q))
        for (let i = 0; i < c.puntos.length && !cae; i++) {
          const a = c.puntos[i]!;
          const b = c.puntos[i + 1];
          cae = enLosa(a) || (!!b && enLosa([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]));
        }
    } else if (c.tipo === "superficie") {
      if (c.planta === l.losa.planta && horizontal(c.q) && (c.pano === undefined || c.losa !== undefined))
        cae = c.losa !== undefined ? c.losa === l.losa.id : !c.zona || c.zona.some(enLosa) || r.contorno.some((p) => puntoEnPoligono(p, c.zona!));
    } else if (c.tipo === "borde") cae = c.losa === l.losa.id && horizontal(c.q);
    if (cae) ids.push(c.id);
  }
  return ids;
}
