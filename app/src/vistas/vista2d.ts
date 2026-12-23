/**
 * Vista 2D (planta o alzado, I2): una escena preparada de A4 con cámara ortográfica. La geometría va
 * en WebGL (`capas.ts`); los glifos, los rótulos y lo elegido que tiene tamaño en píxeles, en el
 * lienzo 2D de encima, recolocados en cada fotograma.
 *
 * El encuadre es el centro (m) y la escala (px/m). Al cambiar de escena se conserva si lo que se veía
 * sigue cayendo en la nueva (cambiar de planta no mueve el dibujo, como en CYPECAD); si no, se
 * encuadra lo dibujado (sin los ejes, las cotas ni los niveles, que pasan de largo; con
 * `ENCUADRE_MINIMO` de lado, para que un pilar solo no llene la vista). Una escena vacía encuadra `CAJA_VACIA` (el origen abajo a la izquierda),
 * y lo primero que se dibuje en ella no mueve la vista si se ve.
 *
 * Detrás, la rejilla y los ejes del origen (`fondo.ts`). En las plantas de Modelo y Cargas, la
 * plantilla DXF (V2c-4): sus líneas en gris en WebGL (con el material de la rejilla), encima del
 * relleno de las losas, los ábacos y los paños y debajo de lo demás (V2c4-6, `Capas2D.ordenPlantilla`),
 * y sus textos en el lienzo 2D, si miden al menos `TEXTO_MINIMO` px.
 *
 * Con la herramienta «medir» de la barra de la vista (`ponerMedir`), los clics ponen los puntos de
 * una distancia (polilínea) o de un área (polígono) y se pintan sus tramos, el total, el área y el
 * perímetro (`src/visor/medir.ts`). El punto se engancha con el índice del modelo si la fuente da
 * uno (`Dibujo2D.enganche`, con el editor) y, si no, a lo dibujado. Doble clic, clic derecho o Intro
 * la terminan (en un área, también un clic en su primer punto); el clic siguiente empieza otra;
 * Retroceso quita el último punto y Esc la borra. Arrastrar desplaza la vista, como siempre.
 */
import { BufferAttribute, BufferGeometry, Color, Group, LineSegments, OrthographicCamera, Scene, type WebGLRenderer } from "three";
import type { Texto, Vec2 } from "../../../src/agente/render/escena.ts";
import { rotulosLineas } from "../../../src/agente/render/isovalores.ts";
import { RADIO_CLIC, type Eleccion, type EscenaPreparada, type Glifo } from "../../../src/visor/escena.ts";

/** VC5: lo que el cursor tiene que estar quieto para buscar lo que hay debajo (ms), como en el 3D. */
/** Lo que se deja a cada lado del dibujo para las burbujas de los ejes, px. */
const SITIO_BURBUJAS = 14;

const PAUSA_SONDA = 90;
import { engancharEscena, medir, type ModoMedir } from "../../../src/visor/medir.ts";
import type { TipoEnganche } from "../../../src/editor/dibujo/enganches.ts";
import { marcador } from "../dibujo/marcador.ts";
import { fmt } from "../fmt.ts";
import { pintura } from "../lienzo/pintura.ts";
import { Capas2D, MATERIALES, relleno, sinEsfera, trazo } from "./capas.ts";
import { CAJA_VACIA, ENCUADRE_MINIMO, iconoEjes, MATERIAL_LINEAS, Rejilla2D } from "./fondo.ts";
import type { GeometriaPlantilla } from "../plantilla/plantillas.ts";
import { fuente, textoConHalo, Vista, type Colores, type Entorno, type Rect } from "./motor.ts";
import { colocarRotulos, pegarBurbujas, ralearBurbujas } from "./rotulos.ts";
import { pintarUnion, sitiosUniones, unionEn, type Uniones } from "./uniones.ts";

export interface Marca {
  p: Vec2;
  texto?: string;
}

export interface Eventos2D {
  /** Un clic (o doble clic) en el punto p (m), con la tolerancia de elegir en m. */
  clic?: (p: Vec2, radio: number, ctrl: boolean, doble: boolean) => void;
  /** VC5: el cursor quieto en p (m), con la tolerancia de elegir; null, cuando sale de la vista. Quien lo recibe da la sonda (`ponerSonda`). */
  pasar?: (p: Vec2 | null, radio: number) => void;
  /** Una ventana de elegir, en m. */
  ventana?: (caja: [number, number, number, number], modo: "dentro" | "toca", ctrl: boolean) => void;
}

/**
 * Lo que dibuja con el ratón en una planta (V2c, `app/src/dibujo/controlador.ts`): recibe el cursor,
 * los clics y la ventana en m (con el radio de enganche en m), y pinta encima del dibujo. Un clic o una
 * ventana que no usa (con Elegir) va a `eventos`, como siempre.
 */
export interface Dibujo2D {
  pasar(p: Vec2, radio: number, mayus: boolean, cliente: readonly [number, number]): void;
  salir(): void;
  /** true si el clic es suyo. */
  clic(p: Vec2, radio: number, ctrl: boolean, doble: boolean): boolean;
  /** true si la ventana es suya. */
  ventana(caja: [number, number, number, number], ctrl?: boolean): boolean;
  /** V2c-3: al pulsar, true si coge algo que se arrastra (un vértice de lo elegido); al soltar tras moverse, va a `clic`. */
  agarrar?(p: Vec2, radio: number): boolean;
  /** El clic derecho sin arrastrar; true si es suyo. */
  derecho?(): boolean;
  /** El punto que se usaría (enganchado) y lo que dice la barra de estado. */
  cursor(): { p: Vec2; texto: string } | null;
  pintar(ctx: CanvasRenderingContext2D, aPx: (q: Vec2) => [number, number], c: Colores): void;
  /**
   * Para medir (la barra de la vista): el punto de p con los enganches del modelo, el ortogonal desde
   * `ultimo` (F8 o Mayús) y lo que dice la barra de estado; null, sin índice (se engancha a lo dibujado).
   */
  enganche?(p: Vec2, radio: number, ultimo: Vec2 | null, mayus: boolean): PuntoMedido | null;
}

/** Un punto para medir: dónde, el enganche (su marcador) y lo que dice la barra de estado. */
export interface PuntoMedido {
  p: Vec2;
  tipo: TipoEnganche | null;
  texto: string | null;
}

const NOMBRE_ENGANCHE_ESCENA = { vertice: "Vértice", medio: "Punto medio", cercano: "Cercano" } as const;

export interface Camara2D {
  cx: number;
  cy: number;
  escala: number;
  /** Era el encuadre automático (nadie la había movido): la vista que la recupera sigue encuadrándose sola (UI-46). */
  ajustada?: boolean;
}

/** M-26: cuántas veces tiene que crecer la escena para que la vista ajustada no la siga. */
const SALTO_ENCUADRE = 5;

/** El lado mayor de una caja (con el encuadre mínimo), m. */
const lado = (c: readonly [number, number, number, number]) => Math.max(ENCUADRE_MINIMO, c[2] - c[0], c[3] - c[1]);

/** Márgenes del encuadre completo, px: el carril de plantas, la cabecera y la barra de la vista. */
export interface Margenes {
  izq: number;
  arriba: number;
  der: number;
  abajo: number;
}

/** La escena no tiene nada dibujado (una planta nueva). */
export const escenaVacia = (e: EscenaPreparada): boolean => !e.glifos.length && e.capas.every((c) => !c.segmentos.length && !c.abanicos.length);

/** Radio de enganche, px (el de `src/editor/dibujo/enganches.ts`). */
const RADIO_ENGANCHE = 10;

/** V2c-4: el color y la opacidad de la plantilla DXF por tema, y el menor texto suyo que se dibuja, px. */
const COLOR_PLANTILLA = { light: { c: "#6b7280", a: 0.6 }, dark: { c: "#9ca3af", a: 0.5 } } as const;
const TEXTO_MINIMO = 5;

export class Vista2D extends Vista {
  private readonly escena3 = new Scene();
  private readonly cam = new OrthographicCamera(-1, 1, 1, -1, -10, 10);
  private readonly rejilla = new Rejilla2D();
  /** Los nombres de los ejes del icono del origen (planta: X, Y; alzado: X, Y o −X, −Y y Z si va según una de ellas, si no u, z). */
  nombresEjes: readonly [string, string] = ["X", "Y"];
  /**
   * En un alzado según X o Y: la coordenada global en u = 0 y su sentido a lo largo de u (±1). El
   * cursor y lo medido la dan a ella, y el icono va donde vale 0. Sin él, u desde el principio del eje.
   */
  coordU: { base: number; signo: 1 | -1 } | null = null;
  private escena: EscenaPreparada | null = null;
  private capas: Capas2D | null = null;
  private resaltado: Eleccion | null = null;
  private resaltadoG: Group | null = null;
  private readonly matResaltado = MATERIALES;
  private marcas: Marca[] = [];
  /** VC5: lo que dice el punto bajo el cursor quieto, como la sonda del 3D. */
  private sonda: { p: Vec2; lineas: string[] } | null = null;
  private pausaSonda = 0;
  private elegidos: ReadonlySet<string> = new Set();
  /** Las uniones de los extremos de vigas y barras, en las coordenadas de la vista (`uniones.ts`). */
  private uniones: Uniones<Vec2> | null = null;
  private cx = 0;
  private cy = 0;
  private s = 0;
  private encuadrada = false;
  margenes: Margenes = { izq: 24, arriba: 24, der: 24, abajo: 24 };
  eventos: Eventos2D = {};
  /** V2c: lo que dibuja con el ratón (sólo en las plantas editables). */
  dibujo: Dibujo2D | null = null;
  /** Medir: el modo (null, sin medir), los puntos puestos, si está terminada, y el punto del cursor. */
  private medirModo: ModoMedir | null = null;
  private medida: { puntos: Vec2[]; terminada: boolean } = { puntos: [], terminada: false };
  private medirCursor: PuntoMedido | null = null;
  /** Texto del cursor para la barra de estado (planta: x, y; alzado: u, z). */
  // R-24: decimales fijos, al mm (lo enganchado puede no ser de cm redondos; con cifras significativas salían mezclados)
  formatoCursor: (q: Vec2) => string = (q) => {
    const [nx, ny] = this.nombresEjesCortos();
    return `${nx} ${fmt(this.globalU(q[0]), 3)} · ${ny} ${fmt(q[1], 3)} m`;
  };
  /** La coordenada horizontal del modelo en la global (en un alzado según X o Y) o tal cual. */
  private globalU(u: number): number {
    return this.coordU ? this.coordU.base + this.coordU.signo * u : u;
  }
  /** Los nombres de los ejes en minúscula y sin el signo, para el cursor y lo medido. */
  private nombresEjesCortos(): [string, string] {
    return this.nombresEjes.map((n) => n.replace("−", "").toLowerCase()) as [string, string];
  }
  /** Rótulos que no cupieron en el último fotograma. */
  omitidos = 0;
  /**
   * Una herramienta de dibujo activa: la vista no se mueve sola entre dos colocaciones (dos clics en el
   * mismo píxel son el mismo punto), salvo para enseñar lo que se ha puesto fuera de ella (por teclado).
   */
  dibujando = false;
  /** La última escena que hubo: al recompilar lo dibujado, la vista se queda sin ninguna un momento. */
  private ultima: EscenaPreparada | null = null;
  private temaCapas: string | null = null;
  /** Los rótulos de las isolíneas de la escena, con la escala en que se colocaron. */
  private isolineas: { lineas: EscenaPreparada["lineasRotuladas"]; s: number; textos: Texto[] } | null = null;
  /** V2c-4: la plantilla DXF de la planta y sus líneas, con el tema con que se pintaron. */
  private plantilla: GeometriaPlantilla | null = null;
  private plantillaL: LineSegments | null = null;
  private temaPlantilla: string | null = null;

  constructor(entorno: Entorno, camara?: Camara2D | null) {
    super(entorno);
    this.escena3.add(this.rejilla.objeto);
    if (camara && camara.escala > 0) {
      ({ cx: this.cx, cy: this.cy, escala: this.s } = camara);
      this.encuadrada = true;
      this.ajustada = !!camara.ajustada;
    }
  }

  get escala(): number {
    return this.s;
  }

  camara(): Camara2D {
    return { cx: this.cx, cy: this.cy, escala: this.s, ...(this.ajustada ? { ajustada: true } : {}) };
  }

  /** Del modelo a px de la vista, y al revés. */
  aPx(q: Vec2): [number, number] {
    return [(q[0] - this.cx) * this.s + this.rect.w / 2, this.rect.h / 2 - (q[1] - this.cy) * this.s];
  }

  aModelo(x: number, y: number): Vec2 {
    return [this.cx + (x - this.rect.w / 2) / this.s, this.cy - (y - this.rect.h / 2) / this.s];
  }

  ponerEscena(e: EscenaPreparada | null): void {
    if (e === this.escena) return;
    // Lo primero que se dibuja en una planta vacía no mueve la vista (si se ve)
    const veniaVacia = !!this.escena && escenaVacia(this.escena);
    const antes = this.escena;
    const previa = antes ?? this.ultima;
    this.escena = e;
    if (e) this.ultima = e;
    this.reconstruir();
    if (!e) return this.entorno.pintar();
    // Lo caro del primer fotograma de una escena grande (en Diagramas del edificio objetivo, 17
    // materiales nuevos y sus búferes), en una tarea propia, que suele llegar antes del fotograma:
    // con el commit de React y el fotograma pasaba de 50 ms
    window.setTimeout(() => {
      if (this.escena === e) this.entorno.preparar(this.escena3, this.cam);
    }, 0);
    // M-26: un objeto muy lejos (un pilar tecleado a 1 km) no reencuadra la vista ajustada: el edificio
    // se quedaba en unos píxeles, y al deshacer volvía a saltar. La vista se queda donde estaba (deja de
    // ser el encuadre automático: F encuadra todo) y la sensatez del modelo avisa del objeto lejano.
    if (this.ajustada && antes && !veniaVacia && !escenaVacia(e) && lado(e.caja) > SALTO_ENCUADRE * lado(antes.caja)) this.ajustada = false;
    if (this.dibujando && previa && this.encuadrada && this.s > 0) {
      const seVe = (c: readonly [number, number, number, number]) => {
        const [x0, y0, x1, y1] = [...this.aModelo(0, this.rect.h), ...this.aModelo(this.rect.w, 0)];
        return c[0] >= x0 && c[1] >= y0 && c[2] <= x1 && c[3] <= y1;
      };
      // Desde aquí la vista es de quien dibuja: tampoco salta al dejar la herramienta (F la encuadra)
      const suelta = !escenaVacia(e) && this.ajustada;
      if (escenaVacia(e) || seVe(e.cajaPiezas) || (!escenaVacia(previa) && !seVe(previa.cajaPiezas))) {
        if (suelta) this.ajustada = false;
        return this.entorno.pintar();
      }
      return this.encuadrar();
    }
    if (!this.encuadrada || this.s <= 0 || (this.ajustada && !veniaVacia)) this.encuadrar();
    else {
      // ¿Se sigue viendo algo de la escena nueva?
      const [x0, y0] = this.aModelo(0, this.rect.h);
      const [x1, y1] = this.aModelo(this.rect.w, 0);
      const [a0, b0, a1, b1] = e.caja;
      if (a1 < x0 || a0 > x1 || b1 < y0 || b0 > y1) this.encuadrar();
      else this.entorno.pintar();
    }
  }

  /** V2c-4: la plantilla DXF de la planta (null: ninguna). */
  ponerPlantilla(g: GeometriaPlantilla | null): void {
    if (g === this.plantilla) return;
    this.plantilla = g;
    this.reconstruirPlantilla();
    this.entorno.pintar();
  }

  private reconstruirPlantilla(): void {
    if (this.plantillaL) {
      this.escena3.remove(this.plantillaL);
      this.plantillaL.geometry.dispose();
      this.plantillaL = null;
    }
    const g = this.plantilla;
    const tema = this.entorno.tema();
    this.temaPlantilla = tema;
    if (!g || !g.posiciones.length) return;
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(g.posiciones, 3));
    const { c, a } = COLOR_PLANTILLA[tema];
    const k = new Color().setStyle(c);
    const n = g.posiciones.length / 3;
    const col = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) col.set([k.r, k.g, k.b, a], 4 * i);
    geo.setAttribute("color", new BufferAttribute(col, 4));
    const l = new LineSegments(sinEsfera(geo), MATERIAL_LINEAS);
    // Delante de la rejilla; con una escena, encima de su relleno de fondo (`render`, V2c4-6)
    l.renderOrder = -500;
    l.frustumCulled = false;
    this.plantillaL = l;
    this.escena3.add(l);
  }

  ponerResaltado(r: Eleccion | null): void {
    if (r === this.resaltado) return;
    this.resaltado = r;
    this.reconstruirResaltado();
    this.entorno.pintar();
  }

  /** VC5: la sonda (un punto y sus líneas) o ninguna. */
  ponerSonda(s: { p: Vec2; lineas: string[] } | null): void {
    if (s === this.sonda) return;
    this.sonda = s;
    this.entorno.pintar();
  }

  ponerMarcas(m: Marca[] | undefined): void {
    this.marcas = m ?? [];
    this.entorno.pintar();
  }

  ponerElegidos(ids: ReadonlySet<string>): void {
    this.elegidos = ids;
    this.entorno.pintar();
  }

  ponerUniones(u: Uniones<Vec2> | null): void {
    this.uniones = u;
    this.entorno.pintar();
  }

  private sitiosUniones() {
    return this.uniones ? sitiosUniones(this.uniones, (q) => this.aPx(q), this.rect.w, this.rect.h) : [];
  }

  /** Las capas dependen del tema (la pintura de los estilos neutros). */
  private reconstruir(): void {
    if (this.capas) {
      this.escena3.remove(this.capas.grupo);
      this.capas.liberar();
      this.capas = null;
    }
    this.temaCapas = this.entorno.tema();
    if (this.escena) {
      const orden = { n: 0 };
      this.capas = new Capas2D(this.escena, this.entorno.tema(), orden);
      this.escena3.add(this.capas.grupo);
    }
    this.reconstruirResaltado();
  }

  private reconstruirResaltado(): void {
    if (this.resaltadoG) {
      this.escena3.remove(this.resaltadoG);
      this.resaltadoG.traverse((o) => (o as { geometry?: { dispose(): void } }).geometry?.dispose());
      this.resaltadoG = null;
    }
    const r = this.resaltado;
    if (!r || !this.escena) return;
    const g = new Group();
    const acento = this.entorno.colores().seleccion;
    const orden = { n: 100000 };
    if (r.objetos.length === 1) for (const m of relleno(r.abanicos, r.caja, acento, 0.22, orden, this.matResaltado)) g.add(m);
    const l = trazo(r.segmentos, acento, 3, orden, this.matResaltado, undefined, 0.85);
    if (l) g.add(l);
    // Sus coordenadas son respecto a su origen; las de la escena, respecto al suyo
    g.position.set(r.origen[0] - this.escena.origen[0], r.origen[1] - this.escena.origen[1], 0);
    this.resaltadoG = g;
    this.escena3.add(g);
  }

  /** Encuadra la escena entera o, con `caja` (AB: una zona de refuerzo), esa caja del modelo (m). */
  encuadrar(caja?: readonly [number, number, number, number]): void {
    const e = this.escena;
    if (!e || this.rect.w < 2) {
      this.encuadrada = false;
      return;
    }
    // Lo dibujado, sin los ejes ni las cotas ni los niveles: un pórtico que no llega al final de su eje
    // se encuadra a él (`cajaEncuadre`)
    let [x0, y0, x1, y1] = caja ?? (escenaVacia(e) ? CAJA_VACIA : e.cajaEncuadre);
    if (!caja) {
      // Un pilar solo no llena la vista
      const [dx, dy] = [Math.max(0, ENCUADRE_MINIMO - (x1 - x0)) / 2, Math.max(0, ENCUADRE_MINIMO - (y1 - y0)) / 2];
      [x0, y0, x1, y1] = [x0 - dx, y0 - dy, x1 + dx, y1 + dy];
    }
    // En una vista baja o estrecha (el panel de abajo abierto a 1366 × 768), los márgenes para lo que
    // flota no se comen más del 30 % del lado: mejor algo bajo un chip que un dibujo diminuto (con la
    // cabecera en varias líneas, el 45 % del alto: taparía medio muro)
    // Con ejes, sitio además para sus burbujas, que van pegadas al borde (`pegarBurbujas`)
    const b = !caja && e.glifos.some((g) => g.estilo === "eje-burbuja") ? SITIO_BURBUJAS : 0;
    const m0 = { izq: this.margenes.izq + b, der: this.margenes.der + b, arriba: this.margenes.arriba + b, abajo: this.margenes.abajo + b };
    const fy = Math.min(1, ((this.margenes.arriba > 60 ? 0.45 : 0.3) * this.rect.h) / Math.max(1, m0.arriba + m0.abajo));
    const fx = Math.min(1, (0.3 * this.rect.w) / Math.max(1, m0.izq + m0.der));
    const m = { izq: m0.izq * fx, der: m0.der * fx, arriba: m0.arriba * fy, abajo: m0.abajo * fy };
    const w = Math.max(20, this.rect.w - m.izq - m.der);
    const h = Math.max(20, this.rect.h - m.arriba - m.abajo);
    this.s = Math.min(w / Math.max(1e-6, x1 - x0), h / Math.max(1e-6, y1 - y0));
    // El centro de la caja, en el centro del hueco que dejan los márgenes
    this.cx = (x0 + x1) / 2 - (m.izq - m.der) / 2 / this.s;
    this.cy = (y0 + y1) / 2 + (m.arriba - m.abajo) / 2 / this.s;
    this.encuadrada = true;
    // Una caja elegida no es el encuadre automático: una escena nueva no la deshace
    this.ajustada = !caja;
    this.camaraCambiada();
  }

  /** Otro tamaño o sitio de la vista (un panel que se pliega): lo dibujado se queda en el mismo píxel de la pantalla. */
  override mantener(antes: Rect): boolean {
    if (!this.dibujando || !this.encuadrada || this.s <= 0) return false;
    const r = this.rect;
    this.cx += (r.x + r.w / 2 - (antes.x + antes.w / 2)) / this.s;
    this.cy -= (r.y + r.h / 2 - (antes.y + antes.h / 2)) / this.s;
    return true;
  }

  protected desplazar(dx: number, dy: number): void {
    if (this.s <= 0) return;
    this.cx -= dx / this.s;
    this.cy += dy / this.s;
  }

  protected orbitar(dx: number, dy: number): void {
    // Una vista plana no orbita: desplaza
    this.desplazar(dx, dy);
  }

  protected acercar(factor: number, x: number, y: number): void {
    if (this.s <= 0) return;
    const q = this.aModelo(x, y);
    this.s = Math.max(0.05, Math.min(5000, this.s * factor));
    // El punto bajo el cursor se queda bajo el cursor
    this.cx = q[0] - (x - this.rect.w / 2) / this.s;
    this.cy = q[1] + (y - this.rect.h / 2) / this.s;
  }

  protected clic(x: number, y: number, ctrl: boolean, doble: boolean): void {
    if (this.s <= 0) return;
    if (this.medirModo) return this.clicMedir(x, y, doble);
    const p = this.aModelo(x, y);
    // La herramienta «Uniones»: un clic en la marca de un extremo es suyo
    if (this.uniones?.activa && this.uniones.alClic) {
      const m = unionEn(this.sitiosUniones(), x, y);
      if (m) return this.uniones.alClic(m);
    }
    if (this.dibujo?.clic(p, RADIO_ENGANCHE / this.s, ctrl, doble)) return;
    this.eventos.clic?.(p, RADIO_CLIC / this.s, ctrl, doble);
  }

  protected soltarVentana(c: [number, number, number, number], modo: "dentro" | "toca", ctrl: boolean): void {
    if (this.s <= 0) return;
    const [a, b] = [this.aModelo(c[0], c[3]), this.aModelo(c[2], c[1])];
    if (this.dibujo?.ventana([a[0], a[1], b[0], b[1]], ctrl)) return;
    this.eventos.ventana?.([a[0], a[1], b[0], b[1]], modo, ctrl);
  }

  /** V2c-3: lo que se arrastra desde un vértice cogido (px de la pulsación y si se ha movido). */
  private asa: { x0: number; y0: number; movido: boolean } | null = null;

  override pointerdown(e: PointerEvent, x: number, y: number): void {
    if (e.button === 0 && this.s > 0 && !this.medirModo && this.dibujo?.agarrar?.(this.aModelo(x, y), RADIO_ENGANCHE / this.s)) {
      this.alActivar?.();
      this.asa = { x0: x, y0: y, movido: false };
      this.entorno.pintar();
      return;
    }
    super.pointerdown(e, x, y);
  }

  override pointermove(e: PointerEvent, x: number, y: number): void {
    const a = this.asa;
    if (!a) return super.pointermove(e, x, y);
    if (!a.movido && Math.hypot(x - a.x0, y - a.y0) > 4) a.movido = true;
    this.pasar(x, y, e);
  }

  override pointerup(e: PointerEvent, x: number, y: number): void {
    const a = this.asa;
    if (!a) return super.pointerup(e, x, y);
    this.asa = null;
    // Arrastrado, se deja donde se suelta; con un clic, queda cogido hasta el clic siguiente
    if (a.movido) this.clic(x, y, e.ctrlKey || e.metaKey, false);
  }

  protected override pasar(x: number, y: number, e?: PointerEvent): void {
    // VC5: con el cursor quieto, lo que hay debajo (no mientras se mide o se dibuja)
    if (this.eventos.pasar && !this.medirModo && !this.dibujo && this.s > 0) {
      clearTimeout(this.pausaSonda);
      const q = this.aModelo(x, y);
      const radio = RADIO_CLIC / this.s;
      this.pausaSonda = window.setTimeout(() => this.eventos.pasar?.(q, radio), PAUSA_SONDA);
    }
    if (this.medirModo) {
      if (this.s <= 0 || !this.escena) return;
      this.medirCursor = this.puntoMedir(x, y, !!e?.shiftKey);
      this.entorno.pintar();
      return;
    }
    if (!this.dibujo || this.s <= 0 || !this.escena) return;
    this.dibujo.pasar(this.aModelo(x, y), RADIO_ENGANCHE / this.s, !!e?.shiftKey, [e?.clientX ?? 0, e?.clientY ?? 0]);
    this.entorno.pintar();
  }

  protected override clicDerecho(): void {
    if (this.medirModo) {
      if (this.terminarMedida()) this.entorno.pintar();
      return;
    }
    if (this.dibujo?.derecho?.()) this.entorno.pintar();
  }

  override salir(): void {
    clearTimeout(this.pausaSonda);
    if (this.eventos.pasar) this.eventos.pasar(null, 0);
    if (this.sonda) this.ponerSonda(null);
    if (this.medirModo) {
      this.medirCursor = null;
      this.entorno.pintar();
      return;
    }
    if (!this.dibujo) return;
    this.dibujo.salir();
    this.entorno.pintar();
  }

  /** VC5: la sonda, como la del 3D: un punto y un recuadro con sus líneas, dentro de la vista. */
  private dibujarSonda(ctx: CanvasRenderingContext2D): void {
    const so = this.sonda;
    if (!so || !so.lineas.length) return;
    const q = this.aPx(so.p);
    const col = this.entorno.colores();
    const anchos = so.lineas.map((t, i) => this.entorno.medir(t, 11, i === 0));
    const [w, h] = [Math.max(...anchos) + 16, so.lineas.length * 15 + 8];
    let [bx, by] = [q[0] + 12, q[1] - h - 8];
    if (bx + w > this.rect.w - 4) bx = q[0] - 12 - w;
    if (by < 4) by = q[1] + 12;
    ctx.save();
    ctx.beginPath();
    ctx.arc(q[0], q[1], 3.5, 0, 2 * Math.PI);
    ctx.fillStyle = col.acento;
    ctx.fill();
    ctx.strokeStyle = col.fondo;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = col.panel;
    ctx.globalAlpha = 0.96;
    ctx.fillRect(bx, by, w, h);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = col.borde;
    ctx.lineWidth = 1;
    ctx.strokeRect(bx + 0.5, by + 0.5, w - 1, h - 1);
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    so.lineas.forEach((t, i) => {
      ctx.font = fuente(11, i === 0);
      ctx.fillStyle = i === 0 ? col.texto : col.textoSuave;
      ctx.fillText(t, bx + 8, by + 4 + 7.5 + 15 * i);
    });
    ctx.restore();
  }

  /** Pinta en el siguiente fotograma (el dibujo cambia sin un evento de la vista: una tecla). */
  repintar(): void {
    this.entorno.pintar();
  }

  cursor(x: number, y: number): string | null {
    if (this.s <= 0 || !this.escena) return null;
    if (this.medirModo) return this.cursorMedir(x, y);
    const d = this.dibujo?.cursor();
    if (d) return `${this.formatoCursor(d.p)}${d.texto ? ` · ${d.texto}` : ""}`;
    return this.formatoCursor(this.aModelo(x, y));
  }

  render(r: WebGLRenderer): void {
    // La primera escena pudo llegar antes de que la vista tuviera tamaño
    if (this.escena && (!this.encuadrada || this.s <= 0)) this.encuadrar();
    if (!this.escena || !this.capas || this.s <= 0) return;
    if (this.temaCapas !== this.entorno.tema()) this.reconstruir();
    const { w, h } = this.rect;
    const o = this.escena.origen;
    const c = this.cam;
    c.left = -w / 2 / this.s;
    c.right = w / 2 / this.s;
    c.top = h / 2 / this.s;
    c.bottom = -h / 2 / this.s;
    c.position.set(this.cx - o[0], this.cy - o[1], 5);
    c.updateProjectionMatrix();
    this.capas.encuadre(w, h, this.s);
    if (this.fondo.rejilla) {
      const [a, b] = [this.aModelo(0, h), this.aModelo(w, 0)];
      this.rejilla.actualizar([a[0], a[1], b[0], b[1]], o, this.s, this.entorno.colores().texto, this.entorno.tema(), this.fondo.tenue, escenaVacia(this.escena));
    } else this.rejilla.ocultar();
    if (this.temaPlantilla !== this.entorno.tema()) this.reconstruirPlantilla();
    if (this.plantillaL && this.plantilla) {
      this.plantillaL.position.set(this.plantilla.origen[0] - o[0], this.plantilla.origen[1] - o[1], 0);
      this.plantillaL.renderOrder = this.capas.ordenPlantilla;
    }
    r.render(this.escena3, c);
  }

  /** V2c-4: los textos de la plantilla que se ven y miden al menos `TEXTO_MINIMO` px. */
  private textosPlantilla(ctx: CanvasRenderingContext2D): void {
    const ts = this.plantilla?.textos;
    if (!ts?.length) return;
    const { w, h } = this.rect;
    const tema = this.entorno.tema();
    ctx.save();
    ctx.fillStyle = COLOR_PLANTILLA[tema].c;
    ctx.globalAlpha = Math.min(1, COLOR_PLANTILLA[tema].a + 0.2);
    for (const t of ts) {
      const tam = t.altura * this.s;
      if (tam < TEXTO_MINIMO) continue;
      const [x, y] = this.aPx([t.x, t.y]);
      const lineas = t.texto.split("\n");
      const largo = tam * Math.max(...lineas.map((l) => l.length)) + tam * lineas.length * 1.7;
      if (x < -largo || y < -largo || x > w + largo || y > h + largo) continue;
      ctx.save();
      ctx.translate(x, y);
      if (t.giro) ctx.rotate(-t.giro);
      ctx.font = fuente(Math.min(tam, 400), false);
      ctx.textAlign = t.h === 0 ? "left" : t.h === 1 ? "center" : "right";
      ctx.textBaseline = t.v === 0 ? "alphabetic" : t.v === 1 ? "bottom" : t.v === 2 ? "middle" : "top";
      // Las líneas de un MTEXT, una debajo de otra desde su anclaje
      const paso = tam * 1.667;
      const y0 = t.v === 3 ? 0 : t.v === 2 ? (-(lineas.length - 1) * paso) / 2 : -(lineas.length - 1) * paso;
      lineas.forEach((l, i) => ctx.fillText(l, 0, y0 + i * paso));
      ctx.restore();
    }
    ctx.restore();
  }

  superponer(ctx: CanvasRenderingContext2D): void {
    const e = this.escena;
    if (!e || this.s <= 0) {
      this.dibujarVentana(ctx);
      return;
    }
    const col = this.entorno.colores();
    const tema = this.entorno.tema();
    const px = (q: Vec2) => this.aPx(q);
    this.textosPlantilla(ctx);
    if (this.fondo.rejilla) this.dibujarOrigen(ctx);
    const pegadas = pegarBurbujas(e.glifos, e.textos, px, this.rect.w, this.rect.h, this.margenes);
    const burbujas = ralearBurbujas(pegadas.glifos, pegadas.textos, px, this.elegidos);
    for (const g of pegadas.glifos) if (!burbujas.ocultos.has(g)) this.glifo(ctx, g, tema, col.fondo);
    const acento = col.acento;
    if (this.resaltado) {
      ctx.strokeStyle = acento;
      ctx.lineWidth = 2.5;
      for (const q of this.resaltado.puntos) {
        const [x, y] = this.aPx(q);
        ctx.beginPath();
        ctx.arc(x, y, 10, 0, 2 * Math.PI);
        ctx.stroke();
      }
    }
    // Rótulos
    // Los de las isolíneas: sólo cambian con la escala (al desplazar la vista, no)
    if (this.isolineas?.lineas !== e.lineasRotuladas || this.isolineas.s !== this.s) this.isolineas = { lineas: e.lineasRotuladas, s: this.s, textos: rotulosLineas(e.lineasRotuladas, this.s, (t, tam) => this.entorno.medir(t, tam, false)) };
    const isolineas = this.isolineas.textos;
    const { puestos, omitidos } = colocarRotulos(isolineas.length ? [...burbujas.textos, ...isolineas] : burbujas.textos, px, this.rect.w, this.rect.h, this.entorno.medir, this.s, this.elegidos, burbujas.obstaculos);
    this.omitidos = omitidos;
    ctx.textBaseline = "alphabetic";
    for (const p of puestos) {
      ctx.save();
      ctx.translate(p.x, p.y);
      if (p.t.giro) ctx.rotate((-p.t.giro * Math.PI) / 180);
      if (p.fondo) {
        ctx.globalAlpha = 0.85;
        ctx.fillStyle = col.fondo;
        ctx.fillRect(p.fondo[0] - p.x, p.fondo[1] - p.y, p.fondo[2], p.fondo[3]);
        ctx.globalAlpha = 1;
      }
      ctx.font = fuente(p.tam, !!p.t.negrita);
      ctx.textAlign = p.ancla === "inicio" ? "left" : p.ancla === "medio" ? "center" : "right";
      const elegido = p.t.objeto !== undefined && this.elegidos.has(p.t.objeto);
      textoConHalo(ctx, p.t.texto, 0, 0, elegido ? col.seleccion : p.t.color ? legible(p.t.color, col.fondo) : col.texto, col.fondo);
      ctx.restore();
    }
    if (this.uniones) for (const m of this.sitiosUniones()) pintarUnion(ctx, m.x, m.y, m.marca.estado, { activa: this.uniones.activa, elegida: this.elegidos.has(m.marca.id), tema, col });
    this.dibujarSonda(ctx);
    // Las marcas de la pantalla (el punto pulsado en Losas…)
    for (const m of this.marcas) {
      const [x, y] = this.aPx(m.p);
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, 2 * Math.PI);
      ctx.fillStyle = acento;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = col.fondo;
      ctx.stroke();
      if (m.texto) {
        ctx.font = `600 12px "Geist Mono", ui-monospace, monospace`;
        ctx.textAlign = "left";
        // R-26: sobre una caja del fondo con el borde del acento, como los extremos rotulados (sólo el
        // halo se perdía sobre las bandas rojas o encima de un eje)
        const w = ctx.measureText(m.texto).width;
        const [bx, by, bw, bh] = [x + 6, y - 21, w + 7, 18];
        ctx.fillStyle = col.fondo;
        ctx.fillRect(bx, by, bw, bh);
        ctx.lineWidth = 1;
        ctx.strokeStyle = acento;
        ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
        textoConHalo(ctx, m.texto, x + 9.5, y - 8, acento, col.fondo);
      }
    }
    if (this.dibujo) {
      ctx.save();
      this.dibujo.pintar(ctx, px, col);
      ctx.restore();
    }
    if (this.medirModo) {
      ctx.save();
      this.pintarMedida(ctx, col);
      ctx.restore();
    }
    this.dibujarVentana(ctx);
  }

  // ─── Medir ──────────────────────────────────────────────────────────────────────────────────

  /** Empieza a medir distancias o áreas (null: deja de medir). Cambiar de modo borra lo medido. */
  ponerMedir(modo: ModoMedir | null): void {
    if (modo === this.medirModo) return;
    this.medirModo = modo;
    this.medida = { puntos: [], terminada: false };
    this.medirCursor = null;
    // Lo que la herramienta de dibujo tenía bajo el cursor (su marcador, su borrador) se quita
    if (modo) this.dibujo?.salir();
    this.entorno.pintar();
  }

  /** Los puntos puestos y si la medida está terminada (para las pruebas). */
  get medicion(): { modo: ModoMedir | null; puntos: readonly Vec2[]; terminada: boolean } {
    return { modo: this.medirModo, puntos: this.medida.puntos, terminada: this.medida.terminada };
  }

  /** Esc, Intro y Retroceso con Medir: true si la tecla fue suya (Esc sin nada medido, no: sale de Medir). */
  teclaMedir(tecla: string): boolean {
    if (!this.medirModo) return false;
    const m = this.medida;
    if (tecla === "Escape") {
      if (!m.puntos.length) return false;
      this.medida = { puntos: [], terminada: false };
    } else if (tecla === "Enter") {
      if (!this.terminarMedida()) return false;
    } else if (tecla === "Backspace") {
      if (m.terminada || !m.puntos.length) return false;
      m.puntos.pop();
    } else return false;
    this.entorno.pintar();
    return true;
  }

  /** El punto del cursor (px) para medir: con el índice del modelo, o con lo dibujado, o el cursor. */
  private puntoMedir(x: number, y: number, mayus: boolean): PuntoMedido {
    const q = this.aModelo(x, y);
    const radio = RADIO_ENGANCHE / this.s;
    const m = this.medida;
    const ultimo = !m.terminada && m.puntos.length ? m.puntos[m.puntos.length - 1]! : null;
    const d = this.dibujo?.enganche?.(q, radio, ultimo, mayus);
    if (d) return d;
    const e = engancharEscena(this.escena, q, radio, this.plantilla);
    if (e) return { p: e.p, tipo: e.tipo, texto: NOMBRE_ENGANCHE_ESCENA[e.tipo] };
    if (ultimo && mayus) {
      // Ortogonal: en horizontal o en vertical, lo que más se aleja
      const horizontal = Math.abs(q[0] - ultimo[0]) >= Math.abs(q[1] - ultimo[1]);
      return { p: horizontal ? [q[0], ultimo[1]] : [ultimo[0], q[1]], tipo: null, texto: "ortogonal" };
    }
    return { p: q, tipo: null, texto: null };
  }

  private clicMedir(x: number, y: number, doble: boolean): void {
    if (this.medida.terminada) {
      // El doble clic que terminó llega tras sus dos clics: no empieza otra
      if (doble) return;
      this.medida = { puntos: [], terminada: false };
    }
    const ps = this.medida.puntos;
    // El punto es el que se ve bajo el cursor (con el Mayús de cuando se movió), si sigue ahí (la
    // vista se pudo desplazar arrastrando sin pasar)
    const c = this.medirCursor;
    const cp = c && this.aPx(c.p);
    const q = (cp && Math.hypot(cp[0] - x, cp[1] - y) <= RADIO_ENGANCHE + 2 ? c! : (this.medirCursor = this.puntoMedir(x, y, false))).p;
    const igual = (a: Vec2 | undefined) => !!a && Math.hypot(a[0] - q[0], a[1] - q[1]) * this.s < 3;
    if (doble) this.terminarMedida();
    else if (this.medirModo === "area" && ps.length >= 3 && igual(ps[0])) this.terminarMedida();
    else if (!igual(ps[ps.length - 1])) ps.push(q);
    this.entorno.pintar();
  }

  /** Termina la medida si tiene puntos bastantes (2 una distancia, 3 un área); true si la terminó. */
  private terminarMedida(): boolean {
    const m = this.medida;
    if (m.terminada || m.puntos.length < (this.medirModo === "area" ? 3 : 2)) return false;
    m.terminada = true;
    return true;
  }

  /** Los puntos que se miden ahora: los puestos y, si sigue abierta, el del cursor. */
  private puntosMedida(): Vec2[] {
    const m = this.medida;
    const c = this.medirCursor;
    if (m.terminada || !c || !m.puntos.length) return m.puntos;
    const u = m.puntos[m.puntos.length - 1]!;
    return u[0] === c.p[0] && u[1] === c.p[1] ? m.puntos : [...m.puntos, c.p];
  }

  /** Lo que dice la barra de estado con Medir. */
  private cursorMedir(x: number, y: number): string {
    const c = this.medirCursor;
    const base = this.formatoCursor(c?.p ?? this.aModelo(x, y)) + (c?.texto ? ` · ${c.texto}` : "");
    const modo = this.medirModo!;
    const ps = this.puntosMedida();
    // Lo que no cabe en la pista del botón (UI2-13): las teclas, aquí
    if (ps.length < 2)
      return `${base} · ${modo === "area" ? "Medir área: clic en cada vértice; un clic en el primero, doble clic o Intro lo cierra" : "Medir distancia: clic en cada punto; Mayús, ortogonal; doble clic o Intro termina"} · Retroceso, quitar el último · Esc, borrar`;
    const r = medir(modo, ps);
    const [nx, ny] = this.nombresEjesCortos();
    const dx = r.dx * (this.coordU?.signo ?? 1);
    if (modo === "area") return `${base} · área ${r.area === null ? "—" : `${fmt(r.area, 3)} m²`} · perímetro ${fmt(r.total, 3)} m${r.seCruza ? " · el contorno se cruza" : ""}`;
    return `${base} · ${r.tramos.length > 1 ? `total ${fmt(r.total, 3)} m · último tramo ${fmt(r.tramos[r.tramos.length - 1]!, 3)} m` : `${fmt(r.total, 3)} m · Δ${nx} ${fmt(dx, 3)} · Δ${ny} ${fmt(r.dy, 3)}`}`;
  }

  /** Lo medido: la polilínea o el polígono, sus tramos y el resumen, y el marcador del enganche. */
  private pintarMedida(ctx: CanvasRenderingContext2D, col: Colores): void {
    const modo = this.medirModo!;
    const m = this.medida;
    const ps = this.puntosMedida();
    const px = ps.map((q) => this.aPx(q));
    const acento = col.acento;
    if (ps.length >= 2) {
      const r = medir(modo, ps);
      ctx.lineJoin = "round";
      ctx.beginPath();
      px.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      if (modo === "area" && ps.length >= 3) {
        ctx.closePath();
        ctx.globalAlpha = 0.14;
        ctx.fillStyle = acento;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.lineWidth = 4;
      ctx.strokeStyle = col.fondo;
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.strokeStyle = acento;
      if (!m.terminada) ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      // Cada tramo con su longitud, si cabe (en una distancia de un tramo, ya lo dice el resumen)
      const n = r.tramos.length;
      if (n > 1 || modo === "area")
        for (let i = 0; i < n; i++) {
          const [a, b] = [px[i]!, px[(i + 1) % px.length]!];
          const texto = fmt(r.tramos[i]!, 2);
          if (Math.hypot(b[0] - a[0], b[1] - a[1]) < this.entorno.medir(texto, 11, false) + 16) continue;
          etiqueta(ctx, texto, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, col, false);
        }
      // El resumen: en un área, en su centroide; en una distancia, junto al último punto
      const [nx, ny] = this.nombresEjesCortos();
      const dx = r.dx * (this.coordU?.signo ?? 1);
      if (modo === "area" && r.area !== null && r.centroide) {
        const [x, y] = this.aPx(r.centroide);
        etiqueta(ctx, `${fmt(r.area, 2)} m²`, x, y - 9, col, true);
        etiqueta(ctx, `P ${fmt(r.total, 2)} m${r.seCruza ? " · se cruza" : ""}`, x, y + 10, col, false);
      } else if (modo === "distancia") {
        const [x, y] = px[px.length - 1]!;
        const lineas = n > 1 ? [`Total ${fmt(r.total, 3)} m`] : [`${fmt(r.total, 3)} m`, `Δ${nx} ${fmt(dx, 3)} · Δ${ny} ${fmt(r.dy, 3)}`];
        lineas.forEach((t, i) => etiqueta(ctx, t, x + 14, y - 22 + i * 19, col, i === 0, "inicio"));
      }
    }
    // Los puntos puestos
    ctx.fillStyle = acento;
    for (const [x, y] of px.slice(0, m.puntos.length)) ctx.fillRect(x - 3, y - 3, 6, 6);
    // El marcador del enganche, o una cruz pequeña en el cursor
    const c = this.medirCursor;
    if (!c) return;
    const [x, y] = this.aPx(c.p);
    if (c.tipo) marcador(ctx, c.tipo, [x, y], col);
    else {
      ctx.strokeStyle = acento;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x - 6, y);
      ctx.lineTo(x + 6, y);
      ctx.moveTo(x, y - 6);
      ctx.lineTo(x, y + 6);
      ctx.stroke();
    }
  }

  /** El icono de los ejes en el origen o, si no se ve, en la esquina de abajo a la izquierda. */
  private dibujarOrigen(ctx: CanvasRenderingContext2D): void {
    const [x, y] = this.aPx([this.coordU ? -this.coordU.base * this.coordU.signo : 0, 0]);
    const { w, h } = this.rect;
    const dentro = x >= 12 && x <= w - 50 && y >= 50 && y <= h - 12;
    const [ix, iy] = dentro ? [x, y] : [this.margenes.izq + 14, h - this.margenes.abajo - 6];
    iconoEjes(ctx, ix, iy, dentro, this.nombresEjes, this.entorno.tema(), this.entorno.colores().fondo, this.fondo.tenue);
  }

  private glifo(ctx: CanvasRenderingContext2D, g: Glifo, tema: "light" | "dark", fondo: string): void {
    const p = pintura(g.estilo, tema);
    const [x, y] = this.aPx(g.p);
    if (x < -40 || y < -40 || x > this.rect.w + 40 || y > this.rect.h + 40) return;
    ctx.save();
    ctx.lineJoin = "round";
    const rellenar = () => {
      if (!p.fill || p.fill === "none") return;
      ctx.globalAlpha = p.opacity ?? 1;
      ctx.fillStyle = p.fill;
      ctx.fill();
      ctx.globalAlpha = 1;
    };
    const trazar = () => {
      if (!p.stroke) return;
      ctx.strokeStyle = p.stroke;
      ctx.lineWidth = p.sw ?? 1;
      ctx.stroke();
    };
    if (g.tipo === "marca") {
      const r = g.radio;
      ctx.beginPath();
      if (g.forma === "circulo") ctx.arc(x, y, r, 0, 2 * Math.PI);
      else if (g.forma === "cuadrado") ctx.rect(x - r, y - r, 2 * r, 2 * r);
      else {
        ctx.moveTo(x, y - r);
        ctx.lineTo(x + r, y + r * 0.8);
        ctx.lineTo(x - r, y + r * 0.8);
        ctx.closePath();
      }
      rellenar();
      trazar();
    } else if (g.d) {
      const l = Math.hypot(g.d[0], g.d[1]) || 1;
      const [ux, uy] = [g.d[0] / l, -g.d[1] / l];
      const [ex, ey] = [x + ux * 30, y + uy * 30];
      const [nx, ny] = [-uy, ux];
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(ex, ey);
      ctx.moveTo(ex - ux * 8 + nx * 5, ey - uy * 8 + ny * 5);
      ctx.lineTo(ex, ey);
      ctx.lineTo(ex - ux * 8 - nx * 5, ey - uy * 8 - ny * 5);
      trazar();
    } else {
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, 2 * Math.PI);
      ctx.fillStyle = fondo;
      ctx.fill();
      ctx.strokeStyle = p.stroke ?? "#000";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      if (g.abajo === false) {
        ctx.moveTo(x - 5, y - 5);
        ctx.lineTo(x + 5, y + 5);
        ctx.moveTo(x + 5, y - 5);
        ctx.lineTo(x - 5, y + 5);
        ctx.stroke();
      } else {
        ctx.arc(x, y, 2.6, 0, 2 * Math.PI);
        ctx.fillStyle = p.stroke ?? "#000";
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /**
   * Para el banco de Chrome (criterio 1 de I2): el sha256 de los búferes de la escena que pinta (los
   * segmentos y los abanicos de cada capa, en orden), lo elegido y el encuadre.
   */
  async depuracion(): Promise<{ tipo: "2d"; capas: number; sha256: string | null; elegidos: string[]; escala: number; centro: Vec2; omitidos: number; plantilla: number }> {
    const e = this.escena;
    let sha: string | null = null;
    if (e) {
      const partes = e.capas.flatMap((c) => [c.segmentos, c.abanicos]);
      const n = partes.reduce((s, x) => s + x.byteLength, 0);
      const b = new Uint8Array(n);
      let o = 0;
      for (const x of partes) {
        b.set(new Uint8Array(x.buffer, x.byteOffset, x.byteLength), o);
        o += x.byteLength;
      }
      sha = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", b)), (x) => x.toString(16).padStart(2, "0")).join("");
    }
    return { tipo: "2d", capas: e?.capas.length ?? 0, sha256: sha, elegidos: [...this.elegidos], escala: this.s, centro: [this.cx, this.cy], omitidos: this.omitidos, plantilla: (this.plantilla?.posiciones.length ?? 0) / 6 };
  }

  liberar(): void {
    this.capas?.liberar();
    this.capas = null;
    this.plantilla = null;
    this.reconstruirPlantilla();
    this.resaltado = null;
    this.reconstruirResaltado();
  }
}

/** Un número de medir en una etiqueta del fondo con el borde del acento (llena, la del resumen). */
export function etiqueta(ctx: CanvasRenderingContext2D, texto: string, x: number, y: number, col: Colores, lleno: boolean, ancla: "medio" | "inicio" = "medio"): void {
  ctx.font = `${lleno ? 600 : 500} 11px "Geist Mono", ui-monospace, monospace`;
  const w = ctx.measureText(texto).width + 10;
  const h = 17;
  const x0 = ancla === "medio" ? x - w / 2 : x;
  ctx.fillStyle = lleno ? col.acento : col.fondo;
  ctx.fillRect(x0, y - h / 2, w, h);
  ctx.lineWidth = 1;
  ctx.strokeStyle = col.acento;
  ctx.strokeRect(x0 + 0.5, y - h / 2 + 0.5, w - 1, h - 1);
  ctx.fillStyle = lleno ? col.fondo : col.acento;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(texto, x0 + w / 2, y + 0.5);
}

/**
 * El color de un rótulo que trae el suyo de la escena (los picos del armado en azul o rojo oscuros),
 * legible sobre el fondo: en el tema oscuro, un color oscuro se aclara hacia el blanco (como hace el 3D
 * con sus rótulos); en el claro, tal cual.
 */
function legible(color: string, fondo: string): string {
  const lum = (c: Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  const f = new Color(fondo);
  if (lum(f) > 0.4) return color;
  const c = new Color(color);
  return lum(c) >= 0.45 ? color : `#${c.lerp(new Color("#ffffff"), 0.55).getHexString()}`;
}
