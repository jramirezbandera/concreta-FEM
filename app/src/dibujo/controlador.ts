/**
 * La herramienta activa de un espacio de trabajo (V2c-1, `docs/fem3d/dibujo.md` §2.1 y §2.6), fuera
 * de React: mover el ratón no pasa por un render. Las vistas de planta le dan el cursor, los clics y
 * la ventana (`Dibujo2D`); el controlador engancha (`src/editor/dibujo/enganches.ts`), pasa los
 * eventos a la herramienta (`herramientas.ts`), pinta el marcador, el borrador y lo que hay debajo, y
 * aplica la `Operacion` de lo terminado con `aplicar` (el `editar` del proyecto: un paso de deshacer).
 *
 * React sólo se entera de lo que cambia la barra o Propiedades (la herramienta, lo que pide, el
 * último error, el ortogonal y el campo de teclado), por `suscribir` e `instantanea`.
 *
 * Con Pilar se pintan también sus cotas temporales (CT1, `docs/fem3d/cotas.md` §2.1): Tab elige una
 * y un número tecleado la fija.
 *
 * Con Elegir, en las vistas con la cadena de cotas entre ejes (la de `modelo`), un clic en el número
 * de una cota la elige para estirar el modelo (CT2, §2.2): se pintan una flecha en cada extremo, un
 * clic en una elige el lado que se mueve y abre el campo con el valor actual, ← y → cambian de lado,
 * Intro aplica (`src/editor/estirar.ts`) y Esc anula. Mientras, en todas las plantas se resalta lo que
 * se mueve (lleno) y lo que se alarga (de trazos), con la línea de corte.
 *
 * Con Elegir y un solo pilar elegido, se pintan sus cotas temporales (CT3, §2.3), sin él entre las
 * referencias, en las vistas de planta en las que está: un clic en un número (o Tab) la elige y abre
 * el campo con su valor, Intro mueve el pilar con las vigas que acaban en su punto fijo, en todas sus
 * plantas (`moverPilar`), Ctrl+Intro lo mueve solo y Esc la deja.
 *
 * V2c-3 (`docs/fem3d/dibujo.md` §9): Mover, Copiar, Girar y Simetría (`editar.ts`). Sin lo elegido
 * confirmado, los clics y las ventanas van a elegir; un clic sin Ctrl (o Intro, con lo sumado con
 * Ctrl) lo confirma. Con Elegir, lo elegido enseña sus vértices (pinzamientos, `transformar.ts`): un
 * clic en uno lo coge (o se arrastra) y el clic siguiente, enganchado o tecleado, lo deja; Ctrl, un
 * pilar sin sus vigas; Esc lo suelta.
 *
 * V2c-4 (`docs/fem3d/dibujo.md` §10): en las vistas con la plantilla DXF visible, sus rasgos entran
 * en el índice de enganches de la planta (`ponerPlantillasDxf`); la barra dice «(DXF …)».
 *
 * BN3 (`docs/fem3d/barras.md` §6): con Barra, los alzados también dibujan (`adaptadorAlzado`), con el
 * índice de enganches del plano en (u, z) (`src/editor/dibujo/alzado.ts`). El «lugar» del cursor es
 * entonces la clave del alzado en vez de una planta. El primer extremo de una barra es del modelo:
 * no se anula al pasar a otra vista, se ve en todas y el segundo clic puede ir en cualquiera. Mover y
 * Copiar también van en un alzado (a lo largo del plano y de planta en planta, `editar.ts`). Con las
 * demás herramientas, un alzado sigue como siempre (elegir).
 *
 * En Cargas, Puntual, Lineal y Por elemento también van en un alzado (`src/editor/dibujo/cargas.ts`):
 * las puntuales y las lineales, en el nivel de una planta; Por elemento, en una viga, un pilar o una
 * barra del plano, entera o un tramo. Y en el 3D (`adaptador3D`): un clic en un punto del modelo en el
 * nivel de una planta (un nudo de pilar, un vértice o el centro de una viga, el extremo de una barra)
 * o en una pieza, entera. En Modelo, Inclinar también va en el 3D: un clic en la cara de un forjado, junto
 * al lado que queda abajo. Y Zapata, Zapata corrida y Encepado: un clic en el pilar o en el muro (en una
 * medianera, en la cara del lindero), o una ventana para varios.
 */
import { nombreAbaco } from "../../../src/editor/abacos.ts";
import { geometriaZapata, pilarDeZapata } from "../../../src/editor/zapatas.ts";
import type { ArmadoProyecto } from "../../../src/agente/armaduraBase.ts";
import type { ObraProyecto } from "../../../src/agente/obra.ts";
import type { Losa, ModeloFisico, Vec2 } from "../../../src/compilador/fisico.ts";
import { apuntar, bajoCursor, FUENTES_ENGANCHE, indiceEnganches, RADIO_ENGANCHE, rotuloEnganche, TIPOS_ENGANCHE, type Apunte, type FuenteEnganche, type IndiceEnganches, type Silueta, type TipoEnganche } from "../../../src/editor/dibujo/enganches.ts";
import type { IndicePlantilla } from "../../../src/editor/dibujo/plantilla.ts";
import { colocar, cotasEn, LADOS, nombreCota, referenciasCotas, type CotaTemporal, type Lado, type ReferenciasCotas } from "../../../src/editor/dibujo/cotas.ts";
import { PlantaFisica } from "../../../src/agente/render/modelo.ts";
import { cadenasDe, cotasCadena, rotuloCota, type CotaCadena } from "../../../src/agente/render/ejes.ts";
import { ejesDe } from "../../../src/compilador/ejes.ts";
import { afectados, corte, estirar, moverPilar, type Estiramiento } from "../../../src/editor/estirar.ts";
import { ayuda, borrador, ESTADO_INICIAL, faltaPlantilla, paso, ultimoPunto, type EstadoHerramienta, type Evento, type Hecho, type NombreHerramienta, type Plantillas } from "../../../src/editor/dibujo/herramientas.ts";
import { indiceAlzado, puntoEnVista } from "../../../src/editor/dibujo/alzado.ts";
import { cursorBarra, textoPunto } from "../../../src/editor/dibujo/barra.ts";
import { piezaEnAlzado, puntoModeloAlzado } from "../../../src/editor/dibujo/alzado.ts";
import type { DatosAlzado, Enganche, PuntoModelo } from "../../../src/editor/dibujo/enganches.ts";
import { planoDeEje } from "../../../src/agente/render/alzado.ts";
import { flechaSube, forjadoInclinable, propuestaInclinar } from "../../../src/editor/dibujo/inclinar.ts";
import { cotasPorId, forjadoEn3D } from "../../../src/editor/pendiente.ts";
import { cotaPlano, inclinacionFisico, planoDeLosa, type InclinacionFisico } from "../../../src/compilador/inclinacion.ts";
import { esEditar, medidaEditar } from "../../../src/editor/dibujo/editar.ts";
import { asas, moverAsa, type Asa } from "../../../src/editor/transformar.ts";
import { asasZonaIncendio, moverAsaZona, nombreZonaElegida } from "../../../src/editor/zonasIncendio.ts";
import { leerEntrada, resolverEntrada } from "../../../src/editor/dibujo/teclado.ts";
import { fuente, textoConHalo, type Colores } from "../vistas/motor.ts";
import type { Dibujo2D } from "../vistas/vista2d.ts";
import type { Dibujo3D, Vista3D } from "../vistas/vista3d.ts";
import { cotasPlantas } from "../../../src/compilador/cotas.ts";
import { marcador } from "./marcador.ts";

/** En un alzado, dónde quedaría la carga del cursor: «→ N1 (5; 0)», o la pieza («→ P1, 1,20 m»). */
function textoCargaAlzado(h: NombreHerramienta, m: ModeloFisico, a: DatosAlzado, p: Vec2, enganche: Enganche | null | undefined, crudo: Vec2, radio: number, objeto: string | undefined): string | null {
  if (h === "barra") {
    const x = piezaEnAlzado(m, a, crudo, objeto ? Infinity : radio, objeto);
    return x ? `→ ${x.id}${x.s !== null ? `, ${rotuloCota(x.s)} m` : ""}` : null;
  }
  const q = puntoModeloAlzado(a, p, enganche);
  return q ? `→ ${textoPunto(q)}` : null;
}

/** Lo que React enseña de la herramienta. */
export interface Instantanea {
  herramienta: NombreHerramienta;
  ayuda: string;
  error: string | null;
  /** Lo que falta en la plantilla para que un clic coloque algo (la sección, el valor), o null. */
  falta: string | null;
  /** Cuántos puntos hay puestos del trazado en curso, y si ya se puede terminar con ellos. */
  puntos: number;
  terminable: boolean;
  /** Lo que faltaba ya está y no se ha hecho clic desde entonces: el siguiente coloca. */
  listo: boolean;
  /** Lo último colocado con un punto (un pilar): su id y dónde quedó. */
  creado: { id: string; p: Vec2 } | null;
  /** Lo último que se hizo (la etiqueta de deshacer). */
  hecho: string | null;
  orto: boolean;
  /** Los enganches encendidos (el imán de la barra de la vista); apagados, ninguno de `activos` cuenta. */
  enganchar: boolean;
  activos: ReadonlySet<TipoEnganche>;
  /** De dónde se engancha: el modelo y las plantillas DXF. */
  fuentes: ReadonlySet<FuenteEnganche>;
  /** El campo de teclado (abajo en el centro de la vista), abierto con su texto inicial; `cota`, la que fija lo que se escriba; `seleccionar`, con el texto elegido (se escribe encima). */
  campo: { n: number; texto: string; error: string | null; cota?: string; seleccionar?: boolean } | null;
  /** CT2: lo que dice la barra mientras se estira desde una cota. */
  estirado: string | null;
  /** CT2: los avisos del último estirado (un hueco de muro que cambia de ancho); CT3, los de mover un pilar. */
  aviso: string | null;
  /** CT3: lo que dice la barra con un solo pilar elegido. */
  pilar: string | null;
  /** V2c-3: lo que dice la barra con un vértice cogido (pinzamientos). */
  asa: string | null;
  /** V2c-3: lo elegido que transforma la herramienta de editar, ya confirmado. */
  transformando: readonly string[] | null;
  /** BN3: el cursor está en un alzado (lo que se teclea es «u; z»). */
  alzado: boolean;
}

/** Por fuera de cada extremo de la cota que se estira, el centro de su flecha, px. */
const FLECHA = 16;

/** Las herramientas que trazan punto a punto y se terminan, con los puntos que necesitan. */
const MIN_TRAZADO: Partial<Record<NombreHerramienta, number>> = { viga: 2, muro: 2, muroFabrica: 2, apoyoLineal: 2, lineal: 2, forjado: 3, losaCimentacion: 3, hueco: 3, superficie: 3 };

/** Los enganches apagados. */
const NINGUNO: ReadonlySet<TipoEnganche> = new Set();

/** Con más elegidos, no se enseñan sus vértices (pinzamientos). */
const MAX_ASAS = 60;

/** BN3: el principio de la clave de un alzado como «lugar» del cursor (una planta no lo lleva). */
const ALZADO = "\u0001alzado\u0000";
const esAlzado = (lugar: string | null) => !!lugar?.startsWith(ALZADO);
/** El «lugar» del cursor en el 3D (las cargas). */
const TRESD = "\u0000tresd";
/** Lo que se engancha en el 3D, px. */
const RADIO_3D = 10;
/** Lo que la cara de una pieza en el 3D puede quedar fuera de su huella en el arranque (una sección mayor arriba), m. */
const RADIO_CARA = 0.05;
/** Los tipos de enganche de una planta que valen en el 3D: los puntos de las piezas. */
const TIPOS_3D: ReadonlySet<TipoEnganche> = new Set(["centro", "extremo", "vertice", "medio", "cruce", "fijo", "esquina"]);
/** Un punto del modelo que engancha en el 3D, con su cota. */
interface Punto3D {
  modelo: PuntoModelo;
  z: number;
  tipo: TipoEnganche;
  objeto: string;
}
/** Las herramientas de las cargas que van también en un alzado y en el 3D. */
const CARGAS_ALZADO: ReadonlySet<NombreHerramienta> = new Set(["puntual", "lineal", "barra"]);
/** Las de la cimentación de un pilar o de un muro: en el 3D, un clic en la pieza. */
const CIMENTACION_3D: ReadonlySet<NombreHerramienta> = new Set(["zapata", "zapataCorrida", "encepado"]);
/** Las herramientas de Modelo que van también en el 3D: Inclinar (LI: un clic en la cara de un forjado) y las de cimentación. */
export const modeloEn3D = (h: NombreHerramienta) => h === "inclinar" || CIMENTACION_3D.has(h);
/** ¿Va la herramienta en el 3D? Esas y las cargas. */
export const vaEn3D = (h: NombreHerramienta) => CARGAS_ALZADO.has(h) || modeloEn3D(h);
/** ¿Va la herramienta en un alzado? Barra, Hueco (MU1: el de un muro paralelo), las de editar y esas cargas. */
const vaEnAlzado = (h: NombreHerramienta) => h === "barraNiveles" || h === "hueco" || esEditar(h) || CARGAS_ALZADO.has(h);

/** Una cota de la cadena elegida para estirar y el extremo que se mueve (0, el de t menor; 1, el otro; null, sin elegir). */
interface Estirado {
  cota: CotaCadena;
  mueve: 0 | 1 | null;
}

export class ControladorDibujo {
  private modelo: ModeloFisico | null = null;
  private plantillas: Plantillas = { pilar: {}, viga: {} };
  /** Lo que acaba de poner una herramienta y queda elegido: elegirlo no borra su aviso. */
  private recien: string | null = null;
  /** Aplica lo terminado; devuelve el error si no se pudo. */
  aplicar: (h: Hecho) => string | null = () => "No hay ningún proyecto que editar.";
  /** Vuelve a Elegir (Esc sin nada en curso). */
  alSalir: () => void = () => {};
  /** Repinta las vistas (una tecla cambia el dibujo sin un evento de la vista). */
  repintar: () => void = () => {};

  private herramienta: NombreHerramienta = "elegir";
  private estado: EstadoHerramienta = ESTADO_INICIAL;
  private planta: string | null = null;
  /** Los índices de enganches por planta (y, con la plantilla DXF, por planta y «dxf»). */
  private readonly indices = new Map<string, IndiceEnganches>();
  /** V2c-4: el índice de la plantilla DXF de cada planta, y si la vista del cursor la tiene visible. */
  private plantillasDxf: ((planta: string) => IndicePlantilla | null) | null = null;
  private conPlantilla = false;
  private readonly adaptadores = new Map<string, Dibujo2D>();
  /** El 3D: su adaptador, los puntos que enganchan (por modelo) y el punto o la pieza bajo el cursor. */
  private a3d: Dibujo3D | null = null;
  private puntos3D: { modelo: ModeloFisico; lista: Punto3D[] } | null = null;
  private bajo3D: { punto?: Punto3D; pieza?: string; /** El punto de la cara de la pieza bajo el cursor (en sólido). */ q?: Vec2; cara?: { id: string; q: Vec2 } } | null = null;
  /** LI: los forjados inclinados del modelo, para el 3D (se rehace con él). */
  private inclinados: { modelo: ModeloFisico; inc: InclinacionFisico } | null = null;
  private cursor3D: [number, number] | null = null;
  private cursorQ: Vec2 | null = null;
  private radio = 0;
  private mayus = false;
  private cliente: readonly [number, number] = [0, 0];
  /**
   * UI-40: la planta de la vista activa. Lo tecleado («x; y» e Intro) va a ella aunque el cursor no
   * haya pasado por ninguna planta (antes pedía «Lleve el cursor a una planta»).
   */
  plantaVista: string | null = null;
  /** AC: la distancia por debajo de la cual dos ábacos se unen (la mitad del tamaño de malla del proyecto). */
  toleranciaAbacos: number | undefined = undefined;
  /** CO5: el armado del proyecto (las zapatas, en `armado.zapatas`). */
  armado: ArmadoProyecto | undefined = undefined;
  /** IN: los datos de la obra (las zonas de incendio). */
  obra: ObraProyecto | undefined = undefined;
  private apunte: Apunte | null = null;
  private silueta: Silueta | null = null;
  private foto: Instantanea;
  /** Cuántas veces se ha abierto el campo de teclado (su clave en React). */
  private abiertos = 0;
  private readonly oyentes = new Set<() => void>();
  /** CT2: las cotas de la cadena del modelo (se rehacen con él), la elegida y lo que mueve. */
  private cadena: CotaCadena[] | null = null;
  private estirado: Estirado | null = null;
  private afectadosCache: { clave: string; mueven: Set<string>; alargan: Set<string> } | null = null;
  /** Si la vista del cursor tiene la cadena de cotas, y la cota bajo el cursor (con Elegir). */
  private conCotas = false;
  private cotaBajo: CotaCadena | null = null;
  /** CT3: lo elegido, las referencias de las cotas del pilar elegido por planta, la cota activa y la que está bajo el cursor. */
  private elegidos: readonly string[] = [];
  private readonly refsPilar = new Map<string, ReferenciasCotas | null>();
  private ladoPilar: Lado | null = null;
  private ladoBajo: Lado | null = null;
  /** V2c-3: el último clic de elegir con una herramienta de editar esperando elección llevaba Ctrl (suma; no confirma). */
  private ctrlEleccion = false;
  /** V2c-3: los vértices de lo elegido en una planta, el que está bajo el cursor y el cogido. */
  private asasCache: { planta: string; elegidos: readonly string[]; obra: ObraProyecto | undefined; lista: Asa[] } | null = null;
  private asaBajo: Asa | null = null;
  private asaActiva: Asa | null = null;
  /** BN3: el eje y la profundidad de cada alzado, por su clave. */
  private readonly alzados = new Map<string, { eje: string; profundidad?: number }>();

  constructor() {
    this.foto = { herramienta: "elegir", ayuda: "", error: null, falta: null, puntos: 0, terminable: false, listo: false, creado: null, hecho: null, orto: false, enganchar: true, activos: new Set(TIPOS_ENGANCHE), fuentes: new Set(FUENTES_ENGANCHE), campo: null, estirado: null, aviso: null, pilar: null, asa: null, transformando: null, alzado: false };
  }

  // ─── Para React ─────────────────────────────────────────────────────────────────────────────

  suscribir = (f: () => void): (() => void) => {
    this.oyentes.add(f);
    return () => this.oyentes.delete(f);
  };

  instantanea = (): Instantanea => this.foto;

  private cambiar(c: Partial<Instantanea>): void {
    const alzado = esAlzado(this.planta);
    const falta = this.invalido ?? (this.modelo ? faltaPlantilla(this.herramienta, this.modelo, this.plantillas) : null);
    const puntos = MIN_TRAZADO[this.herramienta] ? this.estado.puntos.length : 0;
    const terminable = !falta && puntos > 0 && puntos >= this.minimoTrazado();
    const listo = !falta && (!!this.foto.falta || this.foto.listo) && !c.herramienta;
    this.foto = { ...this.foto, ayuda: ayuda(this.herramienta, this.estado, this.plantillas, alzado || this.planta === TRESD), falta, puntos, terminable, listo, transformando: this.estado.elegidos ?? null, alzado, ...c };
    for (const f of this.oyentes) f();
  }

  ponerModelo(m: ModeloFisico | null): void {
    if (m === this.modelo) return;
    this.modelo = m;
    this.indices.clear();
    this.cadena = null;
    this.afectadosCache = null;
    this.cotaBajo = null;
    this.refsPilar.clear();
    // La cota elegida era del modelo de antes
    if (this.estirado) this.anularEstirado();
    this.soltarPilar();
    this.asasCache = null;
    this.asaBajo = null;
    if (this.asaActiva) this.soltarAsa();
    // Lo recién dibujado ya engancha, sin esperar a que se mueva el ratón
    this.recalcular();
  }

  /** V2c-4: las plantillas DXF (el índice de cada planta; cambia al leer una o al colocarla). */
  ponerPlantillasDxf(f: ((planta: string) => IndicePlantilla | null) | null): void {
    if (f === this.plantillasDxf) return;
    this.plantillasDxf = f;
    this.indices.clear();
    this.recalcular();
  }

  /**
   * La plantilla de las herramientas (desde un efecto: cambia la ayuda y el borrador). Si cambia el
   * modo de la herramienta activa (recuadro o polígono, rectángulo, zona, tramo), lo que estaba en
   * curso se anula.
   */
  ponerPlantillas(t: Plantillas): void {
    if (t === this.plantillas) return;
    const modo = (x: Plantillas) => JSON.stringify([x.forjado?.modo, x.losaCimentacion?.modo, x.hueco?.modo, x.cargas?.superficie?.modo, x.cargas?.barra?.modo]);
    if (modo(t) !== modo(this.plantillas)) this.estado = ESTADO_INICIAL;
    this.plantillas = t;
    // P-21: el error de la herramienta («Elija en Propiedades la sección del pilar») era de la plantilla
    // de antes: se quita al cambiarla (seguía en rojo tras crear la sección, hasta el clic siguiente)
    this.cambiar(this.foto.error ? { error: null } : {});
    this.repintar();
  }

  /** Cuántos puntos necesita lo que se traza: 3 si es un polígono. */
  private minimoTrazado(): number {
    const h = this.herramienta;
    return h === "forjado" || h === "losaCimentacion" || h === "hueco" || h === "superficie" ? 3 : (MIN_TRAZADO[h] ?? 2);
  }

  /** Un campo de la plantilla con algo que no vale: mientras siga, no se coloca nada con el valor de antes. */
  private invalido: string | null = null;
  ponerInvalido(mensaje: string | null): void {
    if (mensaje === this.invalido) return;
    this.invalido = mensaje;
    this.cambiar(this.foto.error ? { error: null } : {});
  }

  /** Lo hecho se ha deshecho o rehecho: la confirmación de la herramienta ya no vale. */
  alDeshacer(texto: string): void {
    if (this.herramienta === "elegir") return;
    this.cambiar({ hecho: texto, creado: null, aviso: null, error: null });
  }

  ponerHerramienta(h: NombreHerramienta): void {
    if (h === this.herramienta) return;
    this.invalido = null;
    this.herramienta = h;
    this.estado = ESTADO_INICIAL;
    // Sólo Barra, Mover y Copiar (y las demás de editar, que lo dicen) van en un alzado: las demás empiezan sin lugar hasta que el cursor entre en una planta
    if ((!vaEnAlzado(h) && esAlzado(this.planta)) || (this.planta === TRESD && !vaEn3D(h))) [this.planta, this.cursorQ] = [null, null];
    this.apunte = null;
    this.estirado = null;
    this.ladoPilar = null;
    this.asaActiva = null;
    this.asaBajo = null;
    this.ctrlEleccion = false;
    this.cambiar({ herramienta: h, error: null, hecho: null, creado: null, campo: null, estirado: null, aviso: null, pilar: this.textoPilar(), asa: null });
    // V2c-3: con algo elegido, Mover, Copiar, Girar y Simetría empiezan ya con ello
    if (esEditar(h) && this.elegidos.length) this.evento({ tipo: "elegidos", ids: this.elegidos });
    this.repintar();
  }

  /** V2c-3: la herramienta de editar espera a que se elija (sus clics y ventanas eligen). */
  private eligiendo(): boolean {
    return esEditar(this.herramienta) && !this.estado.elegidos;
  }

  get activa(): NombreHerramienta {
    return this.herramienta;
  }

  alternarOrto(): void {
    this.cambiar({ orto: !this.foto.orto });
    this.recalcular();
  }

  /** Enciende o apaga los enganches sin perder cuáles están marcados. */
  alternarEnganches(): void {
    this.cambiar({ enganchar: !this.foto.enganchar });
    this.recalcular();
  }

  /** Los tipos marcados; marcar alguno enciende los enganches. */
  ponerActivos(a: ReadonlySet<TipoEnganche>): void {
    this.cambiar({ activos: a, ...(a.size ? { enganchar: true } : {}) });
    this.recalcular();
  }

  /** Los tipos que cuentan ahora. */
  private get enganches(): ReadonlySet<TipoEnganche> {
    return this.foto.enganchar ? this.foto.activos : NINGUNO;
  }

  ponerFuentes(f: ReadonlySet<FuenteEnganche>): void {
    this.cambiar({ fuentes: f });
    this.recalcular();
  }

  /** F3: enciende o apaga los enganches a la plantilla DXF. */
  alternarPlantilla(): void {
    const f = new Set(this.foto.fuentes);
    if (f.has("plantilla")) f.delete("plantilla");
    else f.add("plantilla");
    this.ponerFuentes(f);
  }

  // ─── Teclado ────────────────────────────────────────────────────────────────────────────────

  intro(): void {
    const a = this.apunte;
    this.evento({ tipo: "terminar", p: a?.p ?? null, enganche: a?.enganche ?? null });
  }

  /** El botón «Terminar»: con los puntos puestos, como el doble clic. */
  terminar(): void {
    this.evento({ tipo: "terminar" });
  }

  /** El clic derecho: Intro si la herramienta tiene puntos en curso (termina una viga, un muro, un polígono). */
  derecho(): boolean {
    if (this.herramienta === "elegir" || !this.estado.puntos.length) return false;
    this.intro();
    return true;
  }

  /** Tab (Mayús+Tab, `atras`): la cota temporal siguiente. Devuelve si la herramienta las tiene. */
  tab(atras = false): boolean {
    if (this.herramienta === "elegir") return this.tabPilar(atras);
    if (this.herramienta !== "pilar") return false;
    this.evento({ tipo: "tab", cursor: this.apunte?.p ?? this.cursorQ, atras });
    const c = this.foto.campo;
    if (c) this.cambiar({ campo: { ...c, ...this.cotaCampo() } });
    return true;
  }

  /** La cota activa, para el campo. */
  private cotaCampo(): { cota?: string } {
    const c = this.cotaActiva();
    return c ? { cota: `${c.texto} ${nombreCota(c)}` } : {};
  }

  private cotaActiva(): CotaTemporal | null {
    if (this.herramienta !== "pilar" || !this.estado.activa) return null;
    return this.cotas().find((c) => c.activa) ?? null;
  }

  /** Las cotas temporales del cursor de ahora. */
  private cotas(): CotaTemporal[] {
    const ix = this.indiceActual();
    if (!this.modelo || !this.planta || !ix || !this.cursorQ) return [];
    return borrador(this.herramienta, this.estado, this.apunte?.p ?? this.cursorQ, { modelo: this.modelo, planta: this.planta, indice: ix, plantillas: this.plantillas, toleranciaAbacos: this.toleranciaAbacos, armado: this.armado, obra: this.obra }, this.cursorQ).cotas;
  }

  anular(): void {
    this.evento({ tipo: "anular" });
  }

  /** V2c-3: hay un punto en curso de una herramienta de editar (Esc lo anula y lo elegido se queda). */
  get editando(): boolean {
    return esEditar(this.herramienta) && !!this.estado.elegidos && this.estado.puntos.length > 0;
  }

  retroceso(): void {
    this.evento({ tipo: "retroceso" });
  }

  abrirCampo(texto: string): void {
    // Sin haber pasado por una planta: la de la vista activa
    if (!this.planta && this.plantaVista) this.planta = this.plantaVista;
    if (this.herramienta === "elegir" && this.ladoPilar) return this.abrirCampoPilar(texto);
    if (this.herramienta === "elegir" && this.asaActiva) {
      this.cambiar({ campo: { n: ++this.abiertos, texto, error: null, cota: `vértice de ${this.asaActiva.id}` } });
      return;
    }
    if (this.eligiendo()) return;
    if (this.herramienta === "elegir" && this.estirado?.mueve == null) return;
    this.cambiar({ campo: { n: this.abiertos + 1, texto, error: null, ...this.cotaCampo() } });
    this.abiertos++;
  }

  cerrarCampo(): void {
    if (this.foto.campo) this.cambiar({ campo: null });
  }

  /** Esc en el campo: anula el estirado o, si no, sólo cierra el campo. */
  escCampo(): void {
    if (this.estirado) this.anularEstirado();
    else if (this.ladoPilar) this.soltarPilar();
    else if (this.asaActiva) this.soltarAsa();
    else this.cerrarCampo();
  }

  /** Lo escrito en el campo, como un punto; con `ctrl` (Ctrl+Intro), un pilar movido sin sus vigas (CT3). Devuelve si se aceptó. */
  teclear(texto: string, ctrl = false): boolean {
    if (this.estirado?.mueve != null) return this.teclearEstirado(texto);
    if (this.herramienta === "elegir" && this.ladoPilar) return this.teclearPilar(texto, ctrl);
    const ix = this.indiceActual();
    const l = leerEntrada(texto);
    // Girar: un número suelto son los grados
    if (l.ok && l.valor.tipo === "longitud" && this.herramienta === "girar" && this.estado.puntos.length === 1) {
      this.cambiar({ campo: null });
      this.evento({ tipo: "fijar", valor: l.valor.l, cursor: this.cursorQ });
      return true;
    }
    // Un vértice cogido: el punto escrito («@dx; dy», desde donde estaba)
    if (this.herramienta === "elegir" && this.asaActiva) {
      const r = l.ok && ix ? resolverEntrada(l.valor, { ultimo: this.asaActiva.p, cursor: this.cursorQ, direccion: ix.direccion, orto: this.foto.orto, mayus: this.mayus }) : null;
      if (!l.ok || !r || !r.ok) {
        this.cambiar({ campo: this.foto.campo && { ...this.foto.campo, texto, error: !l.ok ? l.mensaje : r && !r.ok ? r.mensaje : "Lleve el cursor a una planta." } });
        return false;
      }
      const error = this.dejarAsa(r.valor, ctrl);
      if (error) {
        this.cambiar({ campo: this.foto.campo && { ...this.foto.campo, texto, error } });
        return false;
      }
      this.cambiar({ campo: null });
      return true;
    }
    // Con Pilar, un número suelto es la distancia de la cota activa
    if (l.ok && l.valor.tipo === "longitud" && this.herramienta === "pilar") {
      const antes = this.estado;
      this.evento({ tipo: "fijar", valor: l.valor.l, cursor: this.apunte?.p ?? this.cursorQ });
      if (this.estado === antes) {
        this.cambiar({ campo: this.foto.campo && { ...this.foto.campo, texto, error: this.foto.error } });
        return false;
      }
      this.cambiar({ campo: null });
      return true;
    }
    const r = l.ok && ix ? resolverEntrada(l.valor, { ultimo: ultimoPunto(this.estado, ix), cursor: this.cursorQ, direccion: ix.direccion, orto: this.foto.orto, mayus: this.mayus }) : null;
    if (!l.ok || !r || !r.ok) {
      const mensaje = !l.ok ? l.mensaje : r && !r.ok ? r.mensaje : "Lleve el cursor a una planta.";
      this.cambiar({ campo: this.foto.campo && { ...this.foto.campo, texto, error: mensaje } });
      return false;
    }
    this.cambiar({ campo: null });
    this.evento({ tipo: "punto", p: r.valor });
    return true;
  }

  // ─── Las vistas ─────────────────────────────────────────────────────────────────────────────

  private indice(planta: string): IndiceEnganches | null {
    if (esAlzado(planta)) return this.indiceAlzado(planta);
    // En el 3D los clics dan el punto del modelo o la pieza: no hay nada que enganchar en un plano
    if (planta === TRESD) return { planta, puntos: [], rectas: [], caras: [], circulos: [], crucesEjes: [], direccion: 0, siluetas: [] };
    if (!this.modelo || !this.modelo.plantas.some((p) => p.id === planta)) return null;
    const pl = this.conPlantilla ? (this.plantillasDxf?.(planta) ?? null) : null;
    const clave = pl ? `${planta}\u0000dxf` : planta;
    let ix = this.indices.get(clave);
    if (!ix) {
      // Con la plantilla, el mismo índice del modelo y el suyo
      const base = this.indices.get(planta) ?? indiceEnganches(this.modelo, planta);
      this.indices.set(planta, base);
      ix = pl ? { ...base, plantilla: pl } : base;
      this.indices.set(clave, ix);
    }
    return ix;
  }

  private indiceActual(): IndiceEnganches | null {
    return this.planta ? this.indice(this.planta) : null;
  }

  /** BN3: el índice de enganches del alzado de la clave, en (u, z); null si su eje ya no existe. */
  private indiceAlzado(clave: string): IndiceEnganches | null {
    const a = this.alzados.get(clave);
    if (!this.modelo || !a) return null;
    let ix = this.indices.get(clave);
    if (!ix) {
      const plano = planoDeEje(this.modelo, a.eje, a.profundidad);
      if (!plano) return null;
      ix = indiceAlzado(this.modelo, plano, clave);
      this.indices.set(clave, ix);
    }
    return ix;
  }

  /**
   * BN3: lo que se da a una vista de alzado del eje `eje` (con su profundidad). Dibuja con Barra y
   * edita con Mover y Copiar (V2c-3 en el alzado: Girar y Simetría dicen que van en planta); con las
   * demás herramientas, sus clics y ventanas van a elegir, como siempre. Con `cargas` (el alzado de
   * Cargas), dibuja sólo con Puntual, Lineal y Por elemento.
   */
  adaptadorAlzado(eje: string, profundidad?: number, cargas = false): Dibujo2D {
    const clave = `${ALZADO}${eje}\u0000${profundidad ?? ""}${cargas ? "\u0000cargas" : ""}`;
    let a = this.adaptadores.get(clave);
    if (a) return a;
    this.alzados.set(clave, { eje, ...(profundidad !== undefined ? { profundidad } : {}) });
    // En Cargas, las cargas que van en un alzado; en Modelo, Barra y las de editar
    const barra = () => (cargas ? CARGAS_ALZADO.has(this.herramienta) : this.herramienta === "barraNiveles" || this.herramienta === "hueco");
    const activa = () => barra() || (!cargas && esEditar(this.herramienta));
    a = {
      pasar: (p, radio, mayus, cliente) => {
        if (!activa()) return this.salir(clave);
        this.conCotas = false;
        this.conPlantilla = false;
        this.pasar(clave, p, radio, mayus, cliente);
      },
      salir: () => this.salir(clave),
      // Mover y Copiar esperando elección: el clic y la ventana eligen (devuelven false)
      clic: (p, radio, ctrl, doble) => activa() && this.clic(clave, p, radio, doble, ctrl),
      ventana: (caja, ctrl) => barra() || (esEditar(this.herramienta) && this.ventana(clave, caja, !!ctrl)),
      derecho: () => activa() && this.derecho(),
      cursor: () => (activa() ? this.cursor(clave) : null),
      pintar: (ctx, aPx, c) => {
        if (activa()) this.pintar(clave, ctx, aPx, c, false);
      },
      enganche: (p, radio, ultimo, mayus) => {
        this.conPlantilla = false;
        return this.engancheMedir(clave, p, radio, ultimo, mayus);
      },
    };
    this.adaptadores.set(clave, a);
    return a;
  }

  /**
   * Lo que se da a la vista 3D de Cargas: con Puntual y Lineal, un clic en un punto del modelo en el
   * nivel de una planta (el más cercano en pantalla a menos de `RADIO_3D`: un nudo de pilar, un
   * vértice, el centro o un extremo de una viga, el extremo de una barra, un cruce con un eje); con Por
   * elemento, en la viga, el pilar o la barra bajo el cursor (la pieza entera).
   */
  adaptador3D(): Dibujo3D {
    if (this.a3d) return this.a3d;
    const activa = () => vaEn3D(this.herramienta);
    const entrar = () => {
      if (this.planta === TRESD) return;
      if (this.estado.puntos.length) this.estado = ESTADO_INICIAL;
      [this.planta, this.cursorQ, this.apunte, this.silueta] = [TRESD, null, null, null];
      this.cambiar({});
    };
    this.a3d = {
      activa,
      pasar: (x, y, v) => {
        entrar();
        this.cursor3D = [x, y];
        const antes = this.bajo3D;
        this.bajo3D = this.buscar3D(x, y, v);
        const cambia = antes?.punto !== this.bajo3D?.punto || antes?.pieza !== this.bajo3D?.pieza;
        return cambia || !!this.estado.puntos.length || this.herramienta === "barra" || this.herramienta === "inclinar" || (CIMENTACION_3D.has(this.herramienta) && !!this.bajo3D);
      },
      salir: () => {
        [this.bajo3D, this.cursor3D] = [null, null];
      },
      clic: (x, y, doble, v) => {
        entrar();
        if (doble) {
          if (this.estado.puntos.length) this.intro();
          return true;
        }
        this.bajo3D = this.buscar3D(x, y, v);
        const b = this.bajo3D;
        if (this.herramienta === "inclinar") {
          if (!b?.cara) this.cambiar({ error: "Haga clic en un forjado, junto al lado que queda abajo (con el 3D en sólido)." });
          else this.evento({ tipo: "punto", p: b.cara.q, cursor: b.cara.q, pieza: b.cara.id });
          return true;
        }
        if (CIMENTACION_3D.has(this.herramienta)) {
          const p = this.plantillas;
          const lado = this.herramienta === "zapata" ? (p.zapata?.tipo ?? "centrada") !== "centrada" : this.herramienta === "zapataCorrida" ? p.zapataCorrida?.tipo === "medianera" : !!p.encepado?.medianera && !!this.modelo?.muros?.some((w) => w.id === b?.pieza);
          if (b?.pieza && lado && !b.q) this.cambiar({ error: "El lado del lindero es la cara en la que se hace clic: ponga el 3D en sólido o hágalo en planta." });
          else this.evento({ tipo: "punto", p: b?.q ?? [0, 0], cursor: b?.q ?? [0, 0], pieza: b?.pieza ?? "" });
          return true;
        }
        if (this.herramienta === "barra") {
          if (!b?.pieza) {
            this.cambiar({ error: "Haga clic en una viga, un pilar o una barra." });
            return true;
          }
          this.evento({ tipo: "punto", p: [0, 0], pieza: b.pieza });
        } else {
          if (!b?.punto) {
            this.cambiar({ error: "En el 3D, las cargas puntuales y lineales van en el nivel de una planta: haga clic en un nudo de un pilar, un punto de una viga o el extremo de una barra." });
            return true;
          }
          this.evento({ tipo: "punto", p: b.punto.modelo.p, modelo: b.punto.modelo });
        }
        return true;
      },
      ventana: (ids) => {
        if (!CIMENTACION_3D.has(this.herramienta)) return false;
        entrar();
        this.evento({ tipo: "ventana", caja: [0, 0, 0, 0], piezas: ids });
        return true;
      },
      derecho: () => this.derecho(),
      pintar: (ctx, v, c) => this.pintar3D(ctx, v, c),
    };
    return this.a3d;
  }

  /** Los puntos de cada planta que enganchan en el 3D, en su cota. */
  private lista3D(): Punto3D[] {
    const m = this.modelo;
    if (!m) return [];
    if (this.puntos3D?.modelo === m) return this.puntos3D.lista;
    const cotas = cotasPlantas(m.plantas);
    const lista: Punto3D[] = [];
    const conPlantilla = this.conPlantilla;
    this.conPlantilla = false;
    m.plantas.forEach((pl, i) => {
      const z = cotas[i];
      const ix = z === null || z === undefined ? null : this.indice(pl.id);
      if (!ix) return;
      const vistos = new Set<string>();
      for (const x of ix.puntos) {
        if (!TIPOS_3D.has(x.tipo)) continue;
        const k = `${x.p[0]};${x.p[1]}`;
        if (vistos.has(k)) continue;
        vistos.add(k);
        lista.push({ modelo: x.modelo ?? { planta: pl.id, p: x.p }, z: z!, tipo: x.tipo, objeto: x.objeto });
      }
    });
    this.conPlantilla = conPlantilla;
    this.puntos3D = { modelo: m, lista };
    return lista;
  }

  /** Lo que hay bajo (x, y) en el 3D: con Por elemento, la pieza; si no, el punto más cercano en pantalla (los de la planta del primer punto de una lineal). */
  private buscar3D(x: number, y: number, v: Vista3D): { punto?: Punto3D; pieza?: string; q?: Vec2; cara?: { id: string; q: Vec2 } } | null {
    const m = this.modelo;
    if (!m) return null;
    if (this.herramienta === "inclinar") {
      const p = v.puntoCaraEn(x, y);
      if (this.inclinados?.modelo !== m) this.inclinados = { modelo: m, inc: inclinacionFisico(m) };
      const id = p && forjadoEn3D(m, p, this.inclinados.inc);
      return id ? { cara: { id, q: [p[0], p[1]] } } : null;
    }
    if (CIMENTACION_3D.has(this.herramienta)) {
      const o = v.objetoEn(x, y);
      // Una zapata ya puesta vale por su pilar (dirá que ya la tiene)
      const id = o && (pilarDeZapata(o) ?? o);
      const es = !!id && ((this.herramienta !== "zapataCorrida" && m.pilares?.some((p) => p.id === id)) || (this.herramienta !== "zapata" && m.muros?.some((w) => w.id === id)));
      if (!es) return null;
      const q = v.puntoCaraEn(x, y);
      return { pieza: id!, ...(q ? { q: [q[0], q[1]] as Vec2 } : {}) };
    }
    if (this.herramienta === "barra") {
      const id = v.objetoEn(x, y);
      const es = !!id && (m.vigas?.some((p) => p.id === id) || m.pilares?.some((p) => p.id === id) || m.barras?.some((p) => p.id === id));
      return es ? { pieza: id! } : null;
    }
    const planta = this.estado.puntos[0]?.modelo?.planta;
    let mejor: Punto3D | undefined;
    let dm = RADIO_3D;
    for (const q of this.lista3D()) {
      if (planta && q.modelo.planta !== planta) continue;
      const s = v.aPantalla(q.modelo.p[0], q.modelo.p[1], q.z);
      if (!s) continue;
      const d = Math.hypot(s[0] - x, s[1] - y);
      if (d < dm) [mejor, dm] = [q, d];
    }
    return mejor ? { punto: mejor } : null;
  }

  /** Inclinar en el 3D: el forjado como quedaría, su lado bajo y la flecha hacia donde sube. */
  private pintarInclinar3D(ctx: CanvasRenderingContext2D, v: Vista3D, c: Colores): void {
    const m = this.modelo;
    const b = this.bajo3D?.cara;
    const x = m && b ? propuestaInclinar(m, b.id, b.q, this.plantillas.inclinar ?? {}) : null;
    if (!m || !b || !x) return;
    const f = forjadoInclinable(m, x.id)!;
    const cotas = cotasPorId(m);
    const z0 = (cotas.get(f.planta) ?? 0) + f.desnivel;
    const cota = (plano: Losa["plano"] | null): ((q: Vec2) => number) => {
      const pl = plano ? planoDeLosa({ planta: f.planta, plano }, (id) => cotas.get(id)) : null;
      return (q) => (pl && !("error" in pl) ? cotaPlano(pl, q[0], q[1]) : z0);
    };
    let z = cota(typeof x.r === "object" && x.r.ok ? x.r.plano : null);
    const linea = (ps: readonly Vec2[], ancho: number, cerrada = false) => {
      ctx.lineWidth = ancho;
      ctx.beginPath();
      ps.forEach((q, i) => {
        const s = v.aPantalla(q[0], q[1], z(q));
        if (s) (i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1]));
      });
      if (cerrada) ctx.closePath();
      ctx.stroke();
    };
    ctx.save();
    ctx.strokeStyle = c.acento;
    ctx.lineJoin = "round";
    if (x.faldones)
      for (const q of x.faldones) {
        z = cota(q.plano);
        linea(q.contorno, 2, true);
        for (const l of flechaSube(q.contorno, q.a, q.b)) linea(l, 2);
      }
    else linea(x.contorno, 2, true);
    if (x.r !== "horizontal" && !x.faldones) {
      linea([x.a, x.b], 5);
      for (const l of flechaSube(x.contorno, x.a, x.b)) linea(l, 2);
    }
    if (this.cursor3D) {
      ctx.font = fuente(12, false);
      const t = x.r === "horizontal" ? `${x.id} · horizontal` : x.r.ok ? `${x.id} · ${String(Math.round(1000 * x.r.pendiente) / 10).replace(".", ",")} %` : x.id;
      textoConHalo(ctx, t, this.cursor3D[0] + 14, this.cursor3D[1] - 12, c.texto, c.fondo);
    }
    ctx.restore();
  }

  /** Zapata, Zapata corrida y Encepado en el 3D: lo que se pondría, en la planta donde arranca la pieza, y su nombre. */
  private pintarCimentacion3D(ctx: CanvasRenderingContext2D, v: Vista3D, c: Colores): void {
    const m = this.modelo;
    const b = this.bajo3D;
    if (!m || !b?.pieza) return;
    const pilar = m.pilares?.find((p) => p.id === b.pieza);
    const planta = (pilar ?? m.muros?.find((w) => w.id === b.pieza))?.desde;
    const ix = typeof planta === "string" ? this.indice(planta) : null;
    const z = cotasPlantas(m.plantas)[m.plantas.findIndex((p) => p.id === planta)];
    const q = b.q ?? (pilar && geometriaZapata(m, pilar.id)?.punto);
    ctx.save();
    if (ix && q && z !== null && z !== undefined) {
      ctx.strokeStyle = c.acento;
      ctx.lineWidth = 2;
      ctx.lineJoin = "round";
      const r = borrador(this.herramienta, ESTADO_INICIAL, q, { modelo: m, planta: planta as string, indice: ix, plantillas: this.plantillas, armado: this.armado, obra: this.obra, radio: RADIO_CARA }, q);
      for (const a of r.anillos) {
        const s = a.map((k) => v.aPantalla(k[0], k[1], z));
        if (s.some((k) => !k)) continue;
        ctx.beginPath();
        s.forEach((k, i) => (i ? ctx.lineTo(k![0], k![1]) : ctx.moveTo(k![0], k![1])));
        ctx.closePath();
        ctx.stroke();
      }
    }
    if (this.cursor3D) {
      ctx.font = fuente(12, false);
      textoConHalo(ctx, b.pieza, this.cursor3D[0] + 14, this.cursor3D[1] - 12, c.texto, c.fondo);
    }
    ctx.restore();
  }

  /** El marcador del punto bajo el cursor (con dónde caería), la lineal en curso y la pieza de Por elemento. */
  private pintar3D(ctx: CanvasRenderingContext2D, v: Vista3D, c: Colores): void {
    if (this.herramienta === "inclinar") return this.pintarInclinar3D(ctx, v, c);
    if (CIMENTACION_3D.has(this.herramienta)) return this.pintarCimentacion3D(ctx, v, c);
    const m = this.modelo;
    if (!m) return;
    const cotas = cotasPlantas(m.plantas);
    const zDe = (planta: string) => cotas[m.plantas.findIndex((p) => p.id === planta)] ?? null;
    const enPantalla = (q: PuntoModelo) => {
      const z = zDe(q.planta);
      return z === null ? null : v.aPantalla(q.p[0], q.p[1], z);
    };
    ctx.save();
    ctx.strokeStyle = c.acento;
    ctx.fillStyle = c.acento;
    ctx.lineWidth = 2;
    const b = this.bajo3D;
    // La lineal en curso, hasta el punto bajo el cursor
    const ps = this.estado.puntos.map((x) => (x.modelo ? enPantalla(x.modelo) : null)).filter((x): x is [number, number] => !!x);
    if (b?.punto && ps.length) {
      const s = enPantalla(b.punto.modelo);
      if (s) ps.push(s);
    }
    if (ps.length > 1) {
      ctx.beginPath();
      ps.forEach((s, i) => (i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1])));
      ctx.stroke();
    }
    for (const s of ps) ctx.fillRect(s[0] - 3, s[1] - 3, 6, 6);
    const texto = (s: [number, number], t: string) => {
      ctx.font = fuente(12, false);
      textoConHalo(ctx, t, s[0] + 10, s[1] - 10, c.texto, c.fondo);
    };
    if (b?.punto) {
      const s = enPantalla(b.punto.modelo);
      if (s) {
        ctx.lineWidth = 1.5;
        marcador(ctx, b.punto.tipo, s, c);
        texto(s, textoPunto(b.punto.modelo));
      }
    } else if (b?.pieza && this.cursor3D) texto(this.cursor3D, b.pieza);
    ctx.restore();
  }

  /**
   * Lo que se da a una vista de la planta `planta`; `cotas`, si dibuja la cadena de cotas entre ejes
   * (CT2); `plantilla`, si tiene visible la plantilla DXF (V2c-4: engancha a ella).
   */
  adaptador(planta: string, o: { cotas?: boolean; plantilla?: boolean } = {}): Dibujo2D {
    const cotas = !!o.cotas;
    const plantilla = !!o.plantilla;
    const clave = `${planta}\u0000${cotas}\u0000${plantilla}`;
    let a = this.adaptadores.get(clave);
    if (a) return a;
    const vista = () => {
      this.conCotas = cotas;
      this.conPlantilla = plantilla;
    };
    a = {
      pasar: (p, radio, mayus, cliente) => {
        vista();
        this.pasar(planta, p, radio, mayus, cliente);
      },
      salir: () => this.salir(planta),
      clic: (p, radio, ctrl, doble) => {
        vista();
        return this.herramienta === "elegir" ? this.clicElegir(planta, p, radio, ctrl, doble, cotas) : this.clic(planta, p, radio, doble, ctrl);
      },
      ventana: (caja, ctrl) => this.ventana(planta, caja, !!ctrl),
      agarrar: (p, radio) => this.agarrar(planta, p, radio),
      derecho: () => this.derecho(),
      cursor: () => this.cursor(planta),
      pintar: (ctx, aPx, c) => this.pintar(planta, ctx, aPx, c, cotas),
      enganche: (p, radio, ultimo, mayus) => {
        vista();
        return this.engancheMedir(planta, p, radio, ultimo, mayus);
      },
    };
    this.adaptadores.set(clave, a);
    return a;
  }

  /**
   * La herramienta Medir de la barra de la vista (`vista2d.ts`): el punto de q con los enganches,
   * el ortogonal y las fuentes de dibujar (el imán de la barra), sin tocar la herramienta de dibujo.
   */
  private engancheMedir(lugar: string, q: Vec2, radio: number, ultimo: Vec2 | null, mayus: boolean): { p: Vec2; tipo: TipoEnganche | null; texto: string | null } | null {
    const ix = this.indice(lugar);
    if (!ix) return null;
    const a = apuntar(ix, q, radio, { ultimo, orto: this.foto.orto, mayus, activos: this.enganches, fuentes: this.foto.fuentes, barras: this.herramienta === "barraNiveles" });
    return { p: a.p, tipo: a.enganche?.tipo ?? null, texto: a.enganche ? rotuloEnganche(a.enganche) : a.orto ? "ortogonal" : null };
  }

  private pasar(planta: string, q: Vec2, radio: number, mayus: boolean, cliente: readonly [number, number]): void {
    // Lo que se dibuja es de una planta: al pasar a la de otra vista, empieza de nuevo (salvo una barra: su primer extremo es del modelo)
    if (planta !== this.planta && this.estado.puntos.length && this.herramienta !== "barraNiveles") this.estado = ESTADO_INICIAL;
    if (planta !== this.planta) {
      this.planta = planta;
      this.cambiar({});
    }
    this.cursorQ = q;
    this.radio = radio;
    this.mayus = mayus;
    this.cliente = cliente;
    const [antes, ladoAntes, asaAntes] = [this.cotaBajo, this.ladoBajo, this.asaBajo];
    this.asaBajo = this.herramienta === "elegir" && !this.asaActiva && !this.estirado ? this.asaEn(planta, q, radio) : null;
    this.ladoBajo = this.herramienta === "elegir" && this.conCotas && !this.estirado && !this.asaBajo && !this.asaActiva ? this.cotaPilarEn(planta, q, radio / RADIO_ENGANCHE) : null;
    this.cotaBajo = this.herramienta === "elegir" && this.conCotas && !this.ladoBajo && !this.asaBajo && !this.asaActiva ? this.cotaEn(q, radio / RADIO_ENGANCHE) : null;
    this.recalcular(this.cotaBajo !== antes || this.ladoBajo !== ladoAntes || this.asaBajo !== asaAntes || !!this.asaActiva);
  }

  /** El enganche y lo de debajo con el cursor de ahora. */
  private recalcular(pintar = true): void {
    const ix = this.indiceActual();
    const q = this.cursorQ;
    if (!ix || !q) {
      this.apunte = null;
      this.silueta = null;
    } else {
      const asa = this.herramienta === "elegir" ? this.asaActiva : null;
      this.apunte = asa ? apuntar(ix, q, this.radio, { ultimo: asa.p, orto: this.foto.orto, mayus: this.mayus, activos: this.enganches, fuentes: this.foto.fuentes, barras: this.herramienta === "barraNiveles" }) : this.herramienta === "elegir" || this.eligiendo() ? null : apuntar(ix, q, this.radio, { ultimo: ultimoPunto(this.estado, ix), orto: this.foto.orto, mayus: this.mayus, activos: this.enganches, fuentes: this.foto.fuentes, barras: this.herramienta === "barraNiveles" });
      this.silueta = bajoCursor(ix, this.apunte?.p ?? q, this.radio);
    }
    if (pintar) this.repintar();
  }

  private salir(planta: string): void {
    if (planta !== this.planta) return;
    this.cursorQ = null;
    this.apunte = null;
    this.silueta = null;
    this.cotaBajo = null;
    this.ladoBajo = null;
    this.asaBajo = null;
  }

  // ─── Pinzamientos (V2c-3) ───────────────────────────────────────────────────────────────────

  /** Los vértices de lo elegido en la planta (con Elegir y a lo sumo `MAX_ASAS` objetos). */
  private asasDe(planta: string): Asa[] {
    if (this.herramienta !== "elegir" || !this.modelo || !this.elegidos.length || this.elegidos.length > MAX_ASAS) return [];
    const c = this.asasCache;
    if (c && c.planta === planta && c.elegidos === this.elegidos && c.obra === this.obra) return c.lista;
    // IN: y los de las zonas de incendio, que van en la obra
    const lista = [...asas(this.modelo, this.elegidos, planta), ...asasZonaIncendio(this.obra, this.elegidos, planta)];
    this.asasCache = { planta, elegidos: this.elegidos, obra: this.obra, lista };
    return lista;
  }

  /** El vértice más cercano a q a menos del radio (los pilares primero: arrastran sus vigas). */
  private asaEn(planta: string, q: Vec2, radio: number): Asa | null {
    let mejor: Asa | null = null;
    let dm = radio;
    for (const a of this.asasDe(planta)) {
      const d = Math.hypot(a.p[0] - q[0], a.p[1] - q[1]) - (a.coleccion === "pilares" ? radio / 2 : 0);
      if (d <= dm) [mejor, dm] = [a, d];
    }
    return mejor;
  }

  /** Coge el vértice bajo p (un clic o el principio de un arrastre). */
  private agarrar(planta: string, p: Vec2, radio: number): boolean {
    if (this.herramienta !== "elegir" || this.asaActiva || this.estirado || this.ladoPilar) return false;
    const a = this.asaEn(planta, p, radio);
    if (!a) return false;
    this.planta = planta;
    this.asaActiva = a;
    this.asaBajo = null;
    this.cursorQ = p;
    this.radio = radio;
    this.cambiar({ asa: this.textoAsa(), aviso: null, error: null });
    this.recalcular();
    return true;
  }

  private textoAsa(): string | null {
    const a = this.asaActiva;
    if (!a) return null;
    // M-22: con mayúscula inicial, como los demás avisos de la herramienta
    // AC: en un ábaco rectangular, el vértice va con el opuesto fijo y el lado, en paralelo
    const zona = nombreZonaElegida(this.obra, a.id);
    const que = zona !== null ? `Un vértice de la zona «${zona}»` : a.ruta[0] === "abaco" ? (a.ruta[1] === "lado" ? `Un lado del ábaco ${nombreAbaco(a.id)}` : `Una esquina del ábaco ${nombreAbaco(a.id)}`) : a.ruta[0] === "reticular" ? `El punto de paso de los nervios de ${a.id}` : a.ruta[0] === "escalera" ? (a.ruta[1] === "esquina" ? `${a.id}, entera` : a.ruta[1] === "fondo" ? `El fondo del rellano de ${a.id}` : `El costado de ${a.id}`) : a.coleccion === "pilares" ? `${a.id} (su punto fijo)` : a.ruta[0] === "x" ? a.id : `Un vértice de ${a.id}`;
    return `${que}: el punto nuevo (clic, o «x; y», «@dx; dy» e Intro)${a.coleccion === "pilares" ? "; con Ctrl, sin sus vigas" : ""}. Esc lo suelta.`;
  }

  /** Esc: suelta el vértice cogido sin moverlo. */
  soltarAsa(): void {
    if (!this.asaActiva) return;
    this.asaActiva = null;
    this.apunte = null;
    this.cambiar({ asa: null, campo: null, error: null });
    this.repintar();
  }

  /** Lleva el vértice cogido a q; con `solo`, un pilar sin sus vigas. Devuelve el error, si lo hay. */
  private dejarAsa(q: Vec2, solo: boolean): string | null {
    const a = this.asaActiva;
    if (!a || !this.modelo) return "No hay ningún vértice cogido.";
    const zona = nombreZonaElegida(this.obra, a.id);
    const r = zona !== null ? moverAsaZona(this.obra, a, q) : moverAsa(this.modelo, a, q, !solo, this.toleranciaAbacos);
    if (!r.ok) {
      this.cambiar({ error: r.mensaje });
      return r.mensaje;
    }
    const etiqueta = zona !== null ? `Mover un vértice de la zona de incendio «${zona}»` : a.ruta[0] === "abaco" ? `Cambiar el ábaco ${nombreAbaco(a.id)}` : a.ruta[0] === "reticular" ? `Mover los nervios de ${a.id}` : a.ruta[0] === "escalera" ? (a.ruta[1] === "esquina" ? `Mover ${a.id}` : a.ruta[1] === "fondo" ? `Cambiar el rellano de ${a.id}` : `Cambiar el ancho de ${a.id}`) : `Mover ${a.coleccion === "pilares" || a.ruta[0] === "x" ? a.id : `un vértice de ${a.id}`}${solo && a.coleccion === "pilares" ? ", sin sus vigas" : ""}`;
    const error = this.aplicar({ operacion: r.operacion, etiqueta, ...(r.elegidos ? { elegir: r.elegidos } : {}) });
    if (error) {
      this.cambiar({ error });
      return error;
    }
    this.asaActiva = null;
    this.cambiar({ asa: null, error: null, hecho: etiqueta, aviso: r.avisos.length ? r.avisos.join(" ") : null });
    this.repintar();
    return null;
  }

  /** Con Elegir: un vértice cogido se deja; si no, las cotas (CT2, CT3) o elegir. */
  private clicElegir(planta: string, q: Vec2, radio: number, ctrl: boolean, doble: boolean, cotas: boolean): boolean {
    if (this.asaActiva) {
      // El doble clic sobre el asa que se acaba de coger no la deja en su sitio
      if (doble) return true;
      this.pasar(planta, q, radio, this.mayus, this.cliente);
      this.dejarAsa(this.apunte?.p ?? q, ctrl);
      return true;
    }
    return this.clicCotas(planta, q, radio, cotas);
  }

  // ─── Estirar desde una cota (CT2) ───────────────────────────────────────────────────────────

  private cotasDeCadena(): CotaCadena[] {
    if (!this.modelo) return [];
    this.cadena ??= cadenasDe(this.modelo).flatMap(cotasCadena);
    return this.cadena;
  }

  /** La cota cuyo número está bajo q (px: los m de un px). */
  private cotaEn(q: Vec2, px: number): CotaCadena | null {
    let mejor: CotaCadena | null = null;
    let dm = Infinity;
    for (const k of this.cotasDeCadena()) {
      const { d, n } = k.cadena;
      const v: Vec2 = [q[0] - k.p[0], q[1] - k.p[1]];
      const [a, b] = [Math.abs(v[0] * n[0] + v[1] * n[1]), Math.abs(v[0] * d[0] + v[1] * d[1])];
      // El rótulo, a lo largo de la cota: ~6,5 px por carácter de 11 px
      if (a > Math.min(k.valor / 2, ((k.texto.length * 6.5) / 2 + 6) * px) || b > 12 * px) continue;
      if (a + b < dm) [mejor, dm] = [k, a + b];
    }
    return mejor;
  }

  /** El centro de la flecha del extremo `lado` de la cota. */
  private flecha(k: CotaCadena, lado: 0 | 1, px: number): Vec2 {
    const { n } = k.cadena;
    const [e, s] = lado ? [k.b, 1] : [k.a, -1];
    return [e[0] + s * n[0] * FLECHA * px, e[1] + s * n[1] * FLECHA * px];
  }

  /** El estiramiento de la cota elegida, con el extremo que se mueve. */
  private estiramiento(): Estiramiento | null {
    const x = this.estirado;
    if (!x || x.mueve === null) return null;
    const c = x.cota.cadena;
    const [ta, tb] = [c.ts[x.cota.i - 1]!, c.ts[x.cota.i]!];
    return x.mueve ? { n: c.n, fijo: ta, movil: tb } : { n: c.n, fijo: tb, movil: ta };
  }

  /** Los nombres de los ejes de los dos extremos de la cota, el de t menor primero. */
  private nombres(k: CotaCadena): [string, string] {
    const ejes = this.modelo ? ejesDe(this.modelo).ejes : [];
    const nombre = (id: string | undefined) => ejes.find((x) => x.id === id)?.nombre ?? id ?? "?";
    return [nombre(k.cadena.ejes[k.i - 1]?.[0]), nombre(k.cadena.ejes[k.i]?.[0])];
  }

  /** «1–2»: los nombres en el orden de lectura (de izquierda a derecha o de abajo arriba). */
  private titulo(k: CotaCadena): string {
    const [a, b] = this.nombres(k);
    const [dx, dy] = [k.b[0] - k.a[0], k.b[1] - k.a[1]];
    return dx < -1e-9 || (Math.abs(dx) <= 1e-9 && dy < 0) ? `${b}–${a}` : `${a}–${b}`;
  }

  private textoEstirado(): string | null {
    const x = this.estirado;
    if (!x) return null;
    const [a, b] = this.nombres(x.cota);
    const cota = `Cota ${this.titulo(x.cota)} (${x.cota.texto} m)`;
    if (x.mueve === null) return `${cota}: elija la flecha del lado que se mueve. Esc anula.`;
    return `${cota}: se mueve el eje ${x.mueve ? b : a} y lo que hay más allá. Escriba la distancia e Intro; ← y → cambian de lado; Esc anula.`;
  }

  private textoCampo(): string {
    const x = this.estirado!;
    const [a, b] = this.nombres(x.cota);
    return `${this.titulo(x.cota)}, se mueve el ${x.mueve ? b : a}`;
  }

  private clicCotas(planta: string, q: Vec2, radio: number, cotas: boolean): boolean {
    const px = radio / RADIO_ENGANCHE;
    // CT3: el número de una cota del pilar elegido
    const lado = cotas && !this.estirado ? this.cotaPilarEn(planta, q, px) : null;
    if (lado) {
      this.planta = planta;
      this.ladoPilar = lado;
      this.abrirCampoPilar(null);
      this.repintar();
      return true;
    }
    if (this.ladoPilar) this.soltarPilar();
    const x = this.estirado;
    if (x && cotas)
      for (const lado of [0, 1] as const) {
        const f = this.flecha(x.cota, lado, px);
        if (Math.hypot(q[0] - f[0], q[1] - f[1]) <= 12 * px) {
          this.elegirLado(lado);
          return true;
        }
      }
    const k = cotas ? this.cotaEn(q, px) : null;
    if (k) {
      this.planta = planta;
      this.estirado = { cota: k, mueve: null };
      this.cambiar({ estirado: this.textoEstirado(), campo: null, aviso: null });
      this.repintar();
      return true;
    }
    if (x) this.anularEstirado();
    return false;
  }

  private elegirLado(lado: 0 | 1): void {
    const x = this.estirado;
    if (!x) return;
    x.mueve = lado;
    this.cambiar({ estirado: this.textoEstirado(), campo: { n: ++this.abiertos, texto: rotuloCota(x.cota.valor), error: null, cota: this.textoCampo(), seleccionar: true } });
    this.repintar();
  }

  /** ← o →: el otro extremo de la cota. Devuelve si había un lado elegido. */
  cambiarLado(): boolean {
    const x = this.estirado;
    if (!x || x.mueve === null) return false;
    x.mueve = x.mueve ? 0 : 1;
    const c = this.foto.campo;
    this.cambiar({ estirado: this.textoEstirado(), ...(c ? { campo: { ...c, cota: this.textoCampo(), error: null } } : {}) });
    this.repintar();
    return true;
  }

  /** Esc: deja la cota. */
  anularEstirado(): void {
    if (!this.estirado) return;
    this.estirado = null;
    this.cambiar({ estirado: null, campo: null });
    this.repintar();
  }

  private teclearEstirado(texto: string): boolean {
    const e = this.estiramiento();
    const l = leerEntrada(texto);
    const campo = (error: string) => {
      this.cambiar({ campo: this.foto.campo && { ...this.foto.campo, texto, error } });
      return false;
    };
    if (!e || !this.modelo) return campo("No hay ninguna cota elegida.");
    if (!l.ok || l.valor.tipo !== "longitud") return campo("Escriba la distancia entre los dos ejes, m (p. ej. «5,40»).");
    const r = estirar(this.modelo, e, l.valor.l);
    if (!r.ok) return campo(r.mensaje);
    const etiqueta = `Estirar ${this.titulo(this.estirado!.cota)} a ${rotuloCota(l.valor.l)} m`;
    const error = this.aplicar({ operacion: r.operacion, etiqueta });
    if (error) return campo(error);
    this.estirado = null;
    this.cambiar({ estirado: null, campo: null, hecho: etiqueta, aviso: r.avisos.length ? r.avisos.join(" ") : null });
    this.repintar();
    return true;
  }

  /** Lo que mueve y lo que alarga la cota elegida (se rehace al cambiar de lado o de modelo). */
  private afectadosAhora(): { mueven: Set<string>; alargan: Set<string> } | null {
    const e = this.estiramiento();
    if (!e || !this.modelo) return null;
    const clave = `${e.n[0]} ${e.n[1]} ${e.fijo} ${e.movil}`;
    if (this.afectadosCache?.clave !== clave) {
      const a = afectados(this.modelo, e);
      this.afectadosCache = { clave, mueven: new Set(a.mueven), alargan: new Set(a.alargan) };
    }
    return this.afectadosCache;
  }

  /** Lo de estirar en una vista: lo que se mueve y se alarga, la línea de corte y la cota con sus flechas. */
  private pintarEstirado(planta: string, ctx: CanvasRenderingContext2D, aPx: (q: Vec2) => [number, number], c: Colores, cotas: boolean): void {
    const x = this.estirado!;
    const camino = (ps: readonly Vec2[], cerrado: boolean) => {
      ctx.beginPath();
      ps.forEach((q, i) => {
        const [u, v] = aPx(q);
        if (i) ctx.lineTo(u, v);
        else ctx.moveTo(u, v);
      });
      if (cerrado) ctx.closePath();
    };
    ctx.save();
    ctx.strokeStyle = c.acento;
    ctx.fillStyle = c.acento;
    const af = this.afectadosAhora();
    const ix = af ? this.indice(planta) : null;
    if (af && ix) {
      for (const s of ix.siluetas) {
        const mueve = af.mueven.has(s.id);
        if (!mueve && !af.alargan.has(s.id)) continue;
        ctx.setLineDash(mueve ? [] : [5, 3]);
        ctx.lineWidth = mueve ? 2 : 1.5;
        for (const r of s.cerrados) {
          camino(r, true);
          if (mueve) {
            ctx.globalAlpha = s.tipo === "losa" || s.tipo === "pano" ? 0.08 : 0.3;
            ctx.fill("evenodd");
          }
          ctx.globalAlpha = 0.9;
          ctx.stroke();
        }
        if (!s.cerrados.length)
          for (const r of s.abiertos) {
            camino(r, false);
            ctx.globalAlpha = 0.9;
            ctx.stroke();
          }
      }
      // La línea de corte, de lado a lado
      const e = this.estiramiento()!;
      const { d } = x.cota.cadena;
      const t = corte(e);
      const lejos = 1e4;
      ctx.globalAlpha = 0.8;
      ctx.lineWidth = 1;
      ctx.setLineDash([10, 4, 2, 4]);
      camino(
        [
          [t * e.n[0] - lejos * d[0], t * e.n[1] - lejos * d[1]],
          [t * e.n[0] + lejos * d[0], t * e.n[1] + lejos * d[1]],
        ],
        false,
      );
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);
    if (cotas) {
      // La cota, gruesa, y una flecha por fuera de cada extremo (llena, la del lado que se mueve)
      const k = x.cota;
      ctx.lineWidth = 2.5;
      camino([k.a, k.b], false);
      ctx.stroke();
      const [ax, ay] = aPx(k.a);
      const [bx, by] = aPx(k.b);
      const l = Math.hypot(bx - ax, by - ay) || 1;
      const [ux, uy] = [(bx - ax) / l, (by - ay) / l];
      for (const lado of [0, 1] as const) {
        const [ex, ey] = lado ? [bx, by] : [ax, ay];
        const s = lado ? 1 : -1;
        // La punta, hacia fuera de la cota
        const [px, py] = [ex + s * ux * (FLECHA + 8), ey + s * uy * (FLECHA + 8)];
        const [qx, qy] = [ex + s * ux * (FLECHA - 8), ey + s * uy * (FLECHA - 8)];
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(qx - uy * 7, qy + ux * 7);
        ctx.lineTo(qx + uy * 7, qy - ux * 7);
        ctx.closePath();
        ctx.lineWidth = 1.5;
        ctx.fillStyle = x.mueve === lado ? c.acento : c.fondo;
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // ─── Las cotas del pilar elegido (CT3) ──────────────────────────────────────────────────────

  /** Lo elegido en las vistas, el navegador o la tabla. */
  ponerElegidos(ids: readonly string[]): void {
    if (ids === this.elegidos) return;
    this.elegidos = ids;
    this.ladoBajo = null;
    this.asaBajo = null;
    if (this.ladoPilar) this.soltarPilar();
    if (this.asaActiva) this.soltarAsa();
    // V2c-3: lo elegido para Mover, Copiar, Girar o Simetría (con Ctrl se suma, y lo confirma Intro)
    if (esEditar(this.herramienta) && (this.estado.elegidos || (ids.length && !this.ctrlEleccion))) this.evento({ tipo: "elegidos", ids });
    else if (!esEditar(this.herramienta) && ids.join() !== this.recien) this.cambiar({ aviso: null });
    this.recien = null;
    this.cambiar({ pilar: this.textoPilar() });
    this.repintar();
  }

  /** El pilar elegido solo, con Elegir. */
  private pilarElegido() {
    if (this.herramienta !== "elegir" || this.elegidos.length !== 1 || !this.modelo) return null;
    return this.modelo.pilares?.find((p) => p.id === this.elegidos[0]) ?? null;
  }

  /** Las cotas del pilar elegido en la planta (null si no hay o no está en ella). */
  private cotasPilar(planta: string): { id: string; p: Vec2; R: ReferenciasCotas; cotas: CotaTemporal[] } | null {
    const pil = this.pilarElegido();
    const ix = pil ? this.indice(planta) : null;
    if (!pil || !ix || !this.modelo) return null;
    const clave = `${planta}\u0000${pil.id}`;
    let R = this.refsPilar.get(clave);
    if (R === undefined) {
      R = new PlantaFisica(this.modelo, planta).pilares().some((x) => x.p.id === pil.id) ? referenciasCotas(this.modelo, planta, ix.direccion, pil.id) : null;
      this.refsPilar.set(clave, R);
    }
    if (!R) return null;
    const p: Vec2 = [pil.x, pil.y];
    return { id: pil.id, p, R, cotas: cotasEn(R, p) };
  }

  /**
   * La cota del pilar elegido cuyo número está bajo q (px: los m de un px), con el rótulo donde lo
   * pone `cotaTemporal`: centrado en la cota o, si no cabe, más allá de su referencia.
   */
  private cotaPilarEn(planta: string, q: Vec2, px: number): Lado | null {
    const x = this.cotasPilar(planta);
    if (!x) return null;
    for (const k of x.cotas) {
      const l = Math.hypot(k.b[0] - k.a[0], k.b[1] - k.a[1]);
      if (!(l > 0)) continue;
      const u: Vec2 = [(k.b[0] - k.a[0]) / l, (k.b[1] - k.a[1]) / l];
      // ~6,5 px por carácter de 11 px, como en `cotaEn`
      const [w, h] = [k.texto.length * 6.5 + 8, 16];
      const largo = Math.abs(u[0]) * w + Math.abs(u[1]) * h;
      const ancho = Math.abs(u[1]) * w + Math.abs(u[0]) * h;
      const c: Vec2 = l / px >= largo + 12 ? [(k.a[0] + k.b[0]) / 2, (k.a[1] + k.b[1]) / 2] : [k.a[0] - u[0] * (largo / 2 + 6) * px, k.a[1] - u[1] * (largo / 2 + 6) * px];
      const v: Vec2 = [q[0] - c[0], q[1] - c[1]];
      if (Math.abs(v[0] * u[0] + v[1] * u[1]) <= (largo / 2 + 2) * px && Math.abs(v[0] * u[1] - v[1] * u[0]) <= (ancho / 2 + 2) * px) return k.lado;
    }
    return null;
  }

  /** La cota activa del pilar elegido. */
  private cotaPilarActiva(): CotaTemporal | null {
    if (!this.ladoPilar || !this.planta) return null;
    return this.cotasPilar(this.planta)?.cotas.find((x) => x.lado === this.ladoPilar) ?? null;
  }

  private textoPilar(): string | null {
    const pil = this.pilarElegido();
    if (!pil) return null;
    const k = this.cotaPilarActiva();
    if (k) return `${pil.id}, cota ${nombreCota(k)} (${k.texto} m): escriba la distancia; Intro mueve ${pil.id} con sus vigas y Ctrl+Intro, solo; Tab, otra cota; Esc la deja.`;
    return `${pil.id}: un clic en el número de una cota (o Tab) para moverlo.`;
  }

  /** Tab con Elegir: la cota siguiente del pilar elegido (Mayús+Tab, la anterior). */
  private tabPilar(atras: boolean): boolean {
    const x = this.planta ? this.cotasPilar(this.planta) : null;
    if (!x || !x.cotas.length) return false;
    const lados = LADOS.filter((l) => x.cotas.some((k) => k.lado === l));
    const i = this.ladoPilar ? lados.indexOf(this.ladoPilar) : atras ? 0 : -1;
    this.ladoPilar = lados[(i + (atras ? -1 : 1) + lados.length) % lados.length]!;
    const c = this.foto.campo;
    this.cambiar({ pilar: this.textoPilar(), ...(c ? { campo: { ...c, cota: this.textoCampoPilar(), error: null } } : {}) });
    this.repintar();
    return true;
  }

  private textoCampoPilar(): string | undefined {
    const pil = this.pilarElegido();
    const k = this.cotaPilarActiva();
    return pil && k ? `${nombreCota(k)} · ${pil.id}` : undefined;
  }

  /** El campo de la cota activa: con `texto`, lo tecleado; si no, su valor, elegido para escribir encima. */
  private abrirCampoPilar(texto: string | null): void {
    const k = this.cotaPilarActiva();
    if (!k) return;
    this.cambiar({ pilar: this.textoPilar(), aviso: null, campo: { n: ++this.abiertos, texto: texto ?? k.texto, error: null, cota: this.textoCampoPilar(), ...(texto === null ? { seleccionar: true } : {}) } });
  }

  /** Esc: deja la cota activa del pilar. */
  soltarPilar(): void {
    if (!this.ladoPilar) return;
    this.ladoPilar = null;
    this.cambiar({ pilar: this.textoPilar(), campo: null });
    this.repintar();
  }

  private teclearPilar(texto: string, solo: boolean): boolean {
    const campo = (error: string) => {
      this.cambiar({ campo: this.foto.campo && { ...this.foto.campo, texto, error } });
      return false;
    };
    const x = this.planta ? this.cotasPilar(this.planta) : null;
    const k = this.cotaPilarActiva();
    if (!x || !k || !this.modelo) return campo("No hay ninguna cota elegida.");
    const l = leerEntrada(texto);
    if (!l.ok || l.valor.tipo !== "longitud" || l.valor.l < 0) return campo(`Escriba la distancia a ${k.ref.nombre}, m (p. ej. «5,40»).`);
    const q = colocar(x.R, x.p, [{ lado: k.lado, ref: k.ref, valor: l.valor.l }]);
    const r = moverPilar(this.modelo, x.id, q, !solo);
    if (!r.ok) return campo(r.mensaje);
    const etiqueta = `Mover ${x.id} a ${rotuloCota(l.valor.l)} m de ${k.ref.nombre}${solo ? ", sin sus vigas" : ""}`;
    const error = this.aplicar({ operacion: r.operacion, etiqueta });
    if (error) return campo(error);
    this.ladoPilar = null;
    this.cambiar({ campo: null, hecho: etiqueta, aviso: r.avisos.length ? r.avisos.join(" ") : null, pilar: this.textoPilar() });
    this.repintar();
    return true;
  }

  private clic(planta: string, q: Vec2, radio: number, doble: boolean, ctrl = false): boolean {
    if (this.herramienta === "elegir") return false;
    // Esperando elección: el clic elige (con Ctrl, suma)
    if (this.eligiendo()) {
      this.ctrlEleccion = ctrl;
      return false;
    }
    if (doble) {
      this.evento({ tipo: "terminar" });
      return true;
    }
    this.pasar(planta, q, radio, this.mayus, this.cliente);
    const a = this.apunte;
    // Con el punto del ratón sin enganchar y el radio: lo que se elige con un clic dentro, a un lado o encima de algo
    if (a) this.evento({ tipo: "punto", p: a.p, enganche: a.enganche, cursor: q, radio, ...(ctrl ? { ctrl } : {}) });
    return true;
  }

  private ventana(planta: string, caja: [number, number, number, number], ctrl: boolean): boolean {
    if (this.herramienta === "elegir") return !!this.asaActiva;
    if (this.eligiendo()) {
      this.ctrlEleccion = ctrl;
      return false;
    }
    if (esEditar(this.herramienta)) return true;
    if (planta !== this.planta) this.pasar(planta, [(caja[0] + caja[2]) / 2, (caja[1] + caja[3]) / 2], this.radio, false, this.cliente);
    this.evento({ tipo: "ventana", caja });
    return true;
  }

  private evento(ev: Evento): void {
    if (this.herramienta === "elegir") return;
    // Esc no necesita planta: sin el cursor en ninguna aún, también vuelve a Elegir
    const e = this.estado;
    if (ev.tipo === "anular" && !e.puntos.length && !e.fijos?.length && !e.activa) {
      this.cambiar({ error: null });
      this.alSalir();
      return;
    }
    if (this.invalido && (ev.tipo === "punto" || ev.tipo === "ventana" || ev.tipo === "terminar")) return this.cambiar({ error: this.invalido });
    // Lo elegido no necesita el cursor en una planta (se activa la herramienta con algo elegido)
    const planta = this.planta ?? (esEditar(this.herramienta) ? this.modelo?.plantas[0]?.id : null);
    if (!this.modelo || !planta) return;
    const ix = this.indice(planta);
    if (!ix) return;
    const r = paso(this.herramienta, this.estado, ev, { modelo: this.modelo, planta, indice: ix, plantillas: this.plantillas, elegidos: this.elegidos, toleranciaAbacos: this.toleranciaAbacos, armado: this.armado, obra: this.obra });
    this.estado = r.estado;
    let error = r.error ?? null;
    let hecho: string | null = this.foto.hecho;
    let creado = this.foto.creado;
    let aviso: string | null = esEditar(this.herramienta) ? this.foto.aviso : null;
    if (r.hecho) {
      this.recien = r.hecho.elegir?.join() ?? null;
      error = this.aplicar(r.hecho);
      if (!error) [hecho, aviso, creado] = [r.hecho.etiqueta, r.hecho.avisos?.join("\n") || null, r.hecho.creado ?? null];
    }
    if (ev.tipo === "elegidos") this.ctrlEleccion = false;
    this.cambiar({ error, hecho, aviso, creado, listo: false });
    if (r.salir) this.alSalir();
    this.recalcular();
  }

  private cursor(planta: string): { p: Vec2; texto: string } | null {
    if (planta !== this.planta || !this.cursorQ) return null;
    const a = this.apunte;
    const partes: string[] = [];
    if (a?.enganche) partes.push(rotuloEnganche(a.enganche));
    else if (a?.orto) partes.push("Ortogonal");
    const c = this.cotaActiva();
    if (c) partes.push(`Cota ${nombreCota(c)}: ${c.texto}`);
    const medida = esEditar(this.herramienta) ? medidaEditar(this.herramienta, this.estado, a?.p ?? this.cursorQ, this.indice(planta)?.alzado) : null;
    if (medida) partes.push(medida);
    // BN3: dónde quedaría el extremo de la barra (su planta y su x, y)
    const ix = this.herramienta === "barraNiveles" && this.modelo ? this.indice(planta) : null;
    const donde = ix ? cursorBarra(a?.p ?? this.cursorQ, a?.enganche, { modelo: this.modelo!, planta, indice: ix, plantillas: this.plantillas }, !this.estado.extremo) : null;
    if (donde) partes.push(donde);
    // En un alzado, dónde quedaría la carga: su planta y su (x, y), o la pieza y su estación
    const ixc = CARGAS_ALZADO.has(this.herramienta) && this.modelo ? this.indice(planta) : null;
    const dondeCarga = ixc?.alzado ? textoCargaAlzado(this.herramienta, this.modelo!, ixc.alzado, a?.p ?? this.cursorQ, a?.enganche, this.cursorQ, this.radio, this.estado.objeto) : null;
    if (dondeCarga) partes.push(dondeCarga);
    if (this.herramienta === "elegir" && this.asaActiva) {
      const q = a?.p ?? this.cursorQ;
      partes.push(`Δ ${rotuloCota(q[0] - this.asaActiva.p[0])}; ${rotuloCota(q[1] - this.asaActiva.p[1])} m`);
    } else if (this.herramienta === "elegir" && this.asaBajo) partes.push(`Vértice de ${nombreZonaElegida(this.obra, this.asaBajo.id) ?? this.asaBajo.id} · clic para moverlo`);
    const k = this.herramienta === "elegir" && this.ladoBajo ? this.cotasPilar(planta)?.cotas.find((x) => x.lado === this.ladoBajo) : null;
    if (k) partes.push(`Cota ${nombreCota(k)}: ${k.texto} m · clic para cambiarla`);
    else if (this.herramienta === "elegir" && this.cotaBajo) {
      partes.push(`Cota ${this.titulo(this.cotaBajo)}: ${this.cotaBajo.texto} m · clic para cambiarla`);
    } else if (this.herramienta === "elegir" && this.silueta && !this.asaBajo && !this.asaActiva) partes.push(this.silueta.id);
    return { p: a?.p ?? this.cursorQ, texto: partes.join(" · ") };
  }

  // ─── Pintar ─────────────────────────────────────────────────────────────────────────────────

  /** Un cuadrado por vértice de lo elegido: lleno el que está bajo el cursor y el cogido. */
  private pintarAsas(planta: string, ctx: CanvasRenderingContext2D, aPx: (q: Vec2) => [number, number], c: Colores): void {
    const lista = this.asasDe(planta);
    if (!lista.length) return;
    ctx.save();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = c.acento;
    const r = 4;
    for (const a of lista) {
      const [x, y] = aPx(a.p);
      const on = a === this.asaBajo || (this.asaActiva && a.id === this.asaActiva.id && a.ruta.join() === this.asaActiva.ruta.join());
      ctx.fillStyle = on ? c.acento : c.fondo;
      if (a.ruta[0] === "reticular") {
        // El punto de paso de los nervios: un círculo con su cruz, para no confundirlo con un vértice
        ctx.beginPath();
        ctx.arc(x, y, r + 2, 0, 2 * Math.PI);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x - r - 5, y);
        ctx.lineTo(x + r + 5, y);
        ctx.moveTo(x, y - r - 5);
        ctx.lineTo(x, y + r + 5);
        ctx.stroke();
        continue;
      }
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
      ctx.strokeRect(x - r, y - r, 2 * r, 2 * r);
    }
    ctx.restore();
  }

  private pintar(planta: string, ctx: CanvasRenderingContext2D, aPx: (q: Vec2) => [number, number], c: Colores, cotas: boolean): void {
    if (!this.modelo) return;
    // Lo de estirar, en todas las plantas (CT-c); la cota bajo el cursor, gruesa
    if (this.estirado) this.pintarEstirado(planta, ctx, aPx, c, cotas);
    else if (cotas && this.cotaBajo && planta === this.planta) {
      ctx.save();
      ctx.strokeStyle = c.acento;
      ctx.lineWidth = 2.5;
      const [a, b] = [aPx(this.cotaBajo.a), aPx(this.cotaBajo.b)];
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
      ctx.restore();
    }
    // CT3: las cotas del pilar elegido, en todas las plantas en las que está
    if (cotas && !this.estirado) {
      const x = this.cotasPilar(planta);
      if (x) for (const k of x.cotas) cotaTemporal(ctx, { ...k, activa: k.lado === this.ladoPilar || (planta === this.planta && k.lado === this.ladoBajo) }, aPx, c);
    }
    // V2c-3: los vértices de lo elegido (pinzamientos), en todas las plantas en las que está
    if (this.herramienta === "elegir" && !this.estirado) this.pintarAsas(planta, ctx, aPx, c);
    // BN3: el primer extremo de una barra, también en las demás vistas
    if (planta !== this.planta && this.estado.extremo) {
      const ix = this.indice(planta);
      const q = ix && puntoEnVista(this.estado.extremo, ix);
      if (q) {
        const [x, y] = aPx(q);
        ctx.fillStyle = c.acento;
        ctx.fillRect(x - 3.5, y - 3.5, 7, 7);
      }
    }
    if (planta !== this.planta) return;
    const ix = this.indiceActual();
    const camino = (ps: readonly Vec2[], cerrado: boolean) => {
      ctx.beginPath();
      ps.forEach((q, i) => {
        const [x, y] = aPx(q);
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      });
      if (cerrado) ctx.closePath();
    };
    // Lo que hay debajo
    const s = this.silueta;
    if (s && this.cursorQ) {
      ctx.strokeStyle = c.acento;
      ctx.globalAlpha = 0.75;
      ctx.lineWidth = 2;
      for (const r of s.cerrados) {
        camino(r, true);
        ctx.stroke();
      }
      if (!s.cerrados.length)
        for (const r of s.abiertos) {
          camino(r, false);
          ctx.stroke();
        }
      ctx.globalAlpha = 1;
    }
    if (this.herramienta === "elegir" && this.asaActiva && this.cursorQ) {
      // El vértice cogido, con una línea hasta donde iría
      const [a, b] = [aPx(this.asaActiva.p), aPx(this.apunte?.p ?? this.cursorQ)];
      ctx.save();
      ctx.strokeStyle = c.acento;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
      ctx.restore();
      const e = this.apunte?.enganche;
      if (e) marcador(ctx, e.tipo, aPx(e.p), c);
    }
    if (this.herramienta === "elegir" || !ix) return;
    // El borrador
    const b = borrador(this.herramienta, this.estado, this.cursorQ ? (this.apunte?.p ?? this.cursorQ) : null, { modelo: this.modelo, planta, indice: ix, plantillas: this.plantillas, toleranciaAbacos: this.toleranciaAbacos, armado: this.armado, obra: this.obra, radio: this.radio }, this.cursorQ);
    ctx.strokeStyle = c.acento;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    for (const l of b.lineas) {
      camino(l, false);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // Los anillos de un mismo borrador, juntos y par-impar: el forjado con sus huecos
    if (b.anillos.length) {
      ctx.beginPath();
      for (const r of b.anillos)
        r.forEach((q, i) => {
          const [x, y] = aPx(q);
          if (i) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        });
      ctx.closePath();
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = c.acento;
      ctx.fill("evenodd");
      ctx.globalAlpha = 1;
      for (const r of b.anillos) {
        camino(r, true);
        ctx.stroke();
      }
    }
    for (const q of b.puntos) {
      const [x, y] = aPx(q);
      ctx.fillStyle = c.acento;
      ctx.fillRect(x - 2.5, y - 2.5, 5, 5);
    }
    for (const k of b.cotas) cotaTemporal(ctx, k, aPx, c);
    // El marcador del enganche
    const e = this.apunte?.enganche;
    if (e) marcador(ctx, e.tipo, aPx(e.p), c);
  }
}

/**
 * Una cota temporal: la línea de referencia (de trazos, del eje o pilar hasta la cota), la línea de
 * cota con sus marcas a 45° y el número en una etiqueta. La fijada, llena; la activa, con el borde
 * grueso; las demás, sólo el número.
 */
function cotaTemporal(ctx: CanvasRenderingContext2D, k: CotaTemporal, aPx: (q: Vec2) => [number, number], c: Colores): void {
  const [ax, ay] = aPx(k.a);
  const [bx, by] = aPx(k.b);
  const l = Math.hypot(bx - ax, by - ay);
  // Una cota nula (el punto en su referencia) sólo se ve fijada o activa: su número junto al punto
  if (l < 1 && !k.fija && !k.activa) return;
  const [ux, uy] = l < 1 ? [1, 0] : [(bx - ax) / l, (by - ay) / l];
  ctx.save();
  ctx.strokeStyle = c.acento;
  ctx.lineWidth = 1;
  if (k.extension) {
    const [ex, ey] = aPx(k.extension[0]);
    ctx.setLineDash([2, 3]);
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(ax, ay);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  // Marcas a 45° en los dos extremos
  const m = 4;
  for (const [x, y] of [
    [ax, ay],
    [bx, by],
  ] as const) {
    ctx.moveTo(x - m * (ux - uy), y - m * (uy + ux));
    ctx.lineTo(x + m * (ux - uy), y + m * (uy + ux));
  }
  ctx.stroke();
  // El número, centrado en la cota
  const texto = k.texto;
  ctx.font = `${k.activa || k.fija ? 600 : 400} 11px "Geist Sans", "Segoe UI", system-ui, sans-serif`;
  const w = ctx.measureText(texto).width + 8;
  const h = 16;
  // Centrada en la cota; si no cabe en ella, por fuera, más allá de la referencia
  const largo = Math.abs(ux) * w + Math.abs(uy) * h;
  const [mx, my] = l < 1 ? [bx + 18, by - 14] : l >= largo + 12 ? [(ax + bx) / 2, (ay + by) / 2] : [ax - ux * (largo / 2 + 6), ay - uy * (largo / 2 + 6)];
  ctx.fillStyle = k.fija ? c.acento : c.fondo;
  ctx.fillRect(mx - w / 2, my - h / 2, w, h);
  ctx.lineWidth = k.activa ? 2 : 1;
  ctx.strokeStyle = c.acento;
  ctx.strokeRect(mx - w / 2, my - h / 2, w, h);
  ctx.fillStyle = k.fija ? c.fondo : c.acento;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(texto, mx, my + 0.5);
  ctx.restore();
}
