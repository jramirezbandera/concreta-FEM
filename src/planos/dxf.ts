/**
 * Fase PL (`docs/fem3d/planos.md` §3.3): las láminas, a un DXF 2018 (AC1032) entero, sin plantilla.
 *
 * - **Espacio modelo:** cada dibujo, en metros y a tamaño real, uno al lado de otro. El primero está en
 *   sus coordenadas; los demás, corridos en X un número entero de decenas de metros.
 * - **Una presentación por lámina,** en mm, con su formato y una ventana a escala por cada trozo de
 *   dibujo, bloqueada y en una capa que no se imprime.
 * - **Se puede editar:** las cotas son cotas (con su bloque, para el programa que no las rehace), los
 *   rayados son sombreados y las piezas, polilíneas.
 * - Los tipos de línea van en mm de papel (`PSLTSCALE`), y la letra es Arial, con las anchuras de la del PDF.
 *
 * El color de cada capa es el de su pluma (`CAPAS`): se traza con una tabla de plumas por color.
 */
import { cajaDe, CAPAS, defCapa, mPorMm, partesCota, TRAZOS, type Capa, type DefCapa, type Dibujo, type Lamina, type Primitiva, type TextoPlano, type Vec2 } from "./dibujo.ts";

const ESTILO = "EST";
const ESTILO_NEGRITA = "EST-NEGRITA";
const CAPA_VENTANA = "EST-VENTANA";
/** Separación entre dos dibujos del espacio modelo, m. */
const CALLE = 10;
/** Entre dos dibujos de una misma lámina, m. */
const ENTRE = 2;

export interface OpcionesDxf {
  /** Sólo los dibujos, en el espacio modelo: para pegarlos en una lámina propia. */
  sueltos?: boolean;
  /** La tabla de plumas de las presentaciones; sin ella, la de blanco y negro que traen los CAD, con el grueso de cada capa. */
  plumas?: string;
}

/** Los dibujos de unas láminas, sin repetir, con lo que se corre cada uno en el espacio modelo. */
export function colocarDibujos(laminas: readonly Lamina[]): Map<Dibujo, Vec2> {
  const r = new Map<Dibujo, Vec2>();
  let x: number | null = null;
  // Los de una lámina, uno debajo de otro; los de la siguiente, a su derecha
  for (const l of laminas) {
    const suyos = [...new Set(l.ventanas.map((v) => v.dibujo))].filter((d) => !r.has(d));
    if (!suyos.length) continue;
    const x0 = Math.min(...suyos.map((d) => d.caja[0]));
    const dx: number = x === null ? 0 : Math.ceil((x - x0) / 10) * 10;
    let y: number | null = null;
    for (const d of suyos) {
      const dy: number = y === null ? 0 : Math.floor(y - d.caja[3]);
      r.set(d, [dx, dy]);
      y = d.caja[1] + dy - ENTRE;
    }
    x = Math.max(...suyos.map((d) => d.caja[2])) + dx + CALLE;
  }
  return r;
}

export function dxfLaminas(laminas: readonly Lamina[], op: OpcionesDxf = {}): string {
  const o: string[] = [];
  let siguiente = 0x20;
  const H = () => (siguiente++).toString(16).toUpperCase();
  const f = (x: number) => {
    const t = x.toFixed(9).replace(/\.?0+$/, "");
    return t === "-0" ? "0" : t;
  };
  let salida = o;
  /** Pares código–valor; los códigos de reales, siempre con punto decimal. */
  const p = (...xs: (string | number)[]) => {
    for (let i = 0; i < xs.length; i += 2) {
      const c = xs[i] as number;
      const v = xs[i + 1]!;
      const real = (c >= 10 && c < 60) || (c >= 110 && c < 150) || (c >= 210 && c < 240);
      const t = typeof v === "number" ? f(v) : v;
      salida.push(String(c).padStart(3), real && !t.includes(".") ? `${t}.0` : t);
    }
  };

  const dibujos = colocarDibujos(laminas);
  const hojas = op.sueltos ? [] : laminas.map((l) => ({ l, br: H(), lay: H() }));
  // Sin láminas, una presentación vacía: un DXF de esta versión tiene al menos una
  const vacia = hojas.length ? null : { br: H(), lay: H() };
  const h = { vport: H(), ltype: H(), layer: H(), style: H(), view: H(), ucs: H(), appid: H(), dim: H(), br: H(), raiz: H(), grupos: H(), presentaciones: H(), modelo: H(), layModelo: H(), estilo: H(), negrita: H() };
  const escalas = [...new Set([...dibujos.keys()].map((d) => d.escala))].sort((a, b) => a - b);

  // ─── Entidades: se escriben antes que las tablas, que necesitan los bloques de las cotas ───
  const bloques: { nombre: string; br: string; lineas: string[] }[] = [];
  interface Espacio {
    br: string;
    papel: boolean;
    k: number;
    d: Vec2;
    escala: number;
  }
  const entidad = (tipo: string, e: Pick<Espacio, "br" | "papel">, capa: string, clase: string) => {
    p(0, tipo, 5, H(), 330, e.br, 100, "AcDbEntity");
    if (e.papel) p(67, 1);
    p(8, capa, 100, clase);
  };
  const linea = (e: Espacio, capa: string, ps: readonly Vec2[], cerrada = false) => {
    const q = ps.map(([x, y]): Vec2 => [x + e.d[0], y + e.d[1]]);
    if (q.length === 2 && !cerrada) {
      entidad("LINE", e, capa, "AcDbLine");
      p(10, q[0]![0], 20, q[0]![1], 30, 0, 11, q[1]![0], 21, q[1]![1], 31, 0);
      return;
    }
    entidad("LWPOLYLINE", e, capa, "AcDbPolyline");
    p(90, q.length, 70, cerrada ? 1 : 0, 43, 0);
    for (const [x, y] of q) p(10, x, 20, y);
  };
  const texto = (e: Espacio, t: TextoPlano) => {
    entidad("TEXT", e, defCapa(t.capa).nombre, "AcDbText");
    const [x, y] = [t.p[0] + e.d[0], t.p[1] + e.d[1]];
    const ha = t.anclaH === "centro" ? 1 : t.anclaH === "derecha" ? 2 : 0;
    const va = t.anclaV === "medio" ? 2 : t.anclaV === "arriba" ? 3 : 0;
    p(10, x, 20, y, 30, 0, 40, t.h * e.k, 1, t.texto.replace(/%%/g, "% %"), 50, t.giro ?? 0, 7, t.negrita ? ESTILO_NEGRITA : ESTILO, 72, ha);
    if (ha || va) p(11, x, 21, y, 31, 0);
    p(100, "AcDbText", 73, va);
  };
  const sombreado = (e: Espacio, x: Extract<Primitiva, { tipo: "relleno" | "rayado" }>) => {
    entidad("HATCH", e, defCapa(x.capa).nombre, "AcDbHatch");
    const solido = x.tipo === "relleno";
    p(10, 0, 20, 0, 30, 0, 210, 0, 220, 0, 230, 1, 2, solido ? "SOLID" : "_USER", 70, solido ? 1 : 0, 71, 0, 91, x.anillos.length);
    x.anillos.forEach((a, i) => {
      p(92, i ? 2 : 3, 72, 0, 73, 1, 93, a.length);
      for (const [u, v] of a) p(10, u + e.d[0], 20, v + e.d[1]);
      p(97, 0);
    });
    p(75, 0, 76, solido ? 1 : 0);
    if (!solido) {
      const paso = (x as { paso: number }).paso * e.k;
      const g = (x as { angulo: number }).angulo;
      const a = (g * Math.PI) / 180;
      p(52, g, 41, paso, 77, 0, 78, 1, 53, g, 43, 0, 44, 0, 45, -Math.sin(a) * paso, 46, Math.cos(a) * paso, 79, 0);
    }
    p(98, 0);
  };
  const cota = (e: Espacio, c: Extract<Primitiva, { tipo: "cota" }>) => {
    const x = partesCota(c, e.k);
    const nombre = `*D${bloques.length + 1}`;
    const br = H();
    const antes = salida;
    salida = [];
    const dentro: Espacio = { ...e, br, papel: false };
    for (const l of x.lineas) linea(dentro, defCapa(c.capa).nombre, l);
    texto(dentro, x.texto);
    bloques.push({ nombre, br, lineas: salida });
    salida = antes;
    entidad("DIMENSION", e, defCapa(c.capa).nombre, "AcDbDimension");
    const L = Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1]);
    // La cifra, «<>» si es la que pondría el CAD: así sigue a la cota al editarla
    const propia = c.texto !== L.toFixed(2).replace(".", ",");
    p(280, 0, 2, nombre, 10, x.q[0] + e.d[0], 20, x.q[1] + e.d[1], 30, 0, 11, x.texto.p[0] + e.d[0], 21, x.texto.p[1] + e.d[1], 31, 0, 70, 1 + 32 + (c.cifra ? 128 : 0), 1, propia ? c.texto : "", 71, 5, 42, L, 3, `EST-${e.escala}`);
    p(100, "AcDbAlignedDimension", 13, c.a[0] + e.d[0], 23, c.a[1] + e.d[1], 33, 0, 14, c.b[0] + e.d[0], 24, c.b[1] + e.d[1], 34, 0);
  };
  const primitivas = (e: Espacio, ps: readonly Primitiva[]) => {
    for (const x of ps) {
      const capa = defCapa(x.capa).nombre;
      if (x.tipo === "linea") linea(e, capa, x.puntos, x.cerrada);
      else if (x.tipo === "circulo") {
        entidad("CIRCLE", e, capa, "AcDbCircle");
        p(10, x.c[0] + e.d[0], 20, x.c[1] + e.d[1], 30, 0, 40, x.r);
      } else if (x.tipo === "texto") texto(e, x);
      else if (x.tipo === "cota") cota(e, x);
      else sombreado(e, x);
    }
  };
  const ventana = (br: string, id: number, rect: readonly number[], centro: Vec2, altoVista: number) => {
    entidad("VIEWPORT", { br, papel: true }, CAPA_VENTANA, "AcDbViewport");
    p(10, rect[0]! + rect[2]! / 2, 20, rect[1]! + rect[3]! / 2, 30, 0, 40, rect[2]!, 41, rect[3]!, 68, id, 69, id, 12, centro[0], 22, centro[1], 13, 0, 23, 0, 14, 10, 24, 10, 15, 10, 25, 10, 16, 0, 26, 0, 36, 1, 17, 0, 27, 0, 37, 0);
    // 90: siempre encendida y, si es de un dibujo, con la escala bloqueada
    p(42, 50, 43, 0, 44, 0, 45, altoVista, 50, 0, 51, 0, 72, 1000, 90, id === 1 ? 32864 : 49248, 1, "", 281, 0, 71, 1, 74, 0, 110, 0, 120, 0, 130, 0, 111, 1, 121, 0, 131, 0, 112, 0, 122, 1, 132, 0, 79, 0, 146, 0, 170, 0);
  };

  const enModelo: string[] = [];
  salida = enModelo;
  for (const [d, corrido] of dibujos) primitivas({ br: h.modelo, papel: false, k: mPorMm(d.escala), d: corrido, escala: d.escala }, d.primitivas);
  const enHoja = hojas.map(({ l, br }) => {
    const xs: string[] = [];
    salida = xs;
    ventana(br, 1, [0, 0, l.ancho, l.alto], [l.ancho / 2, l.alto / 2], l.alto);
    l.ventanas.forEach((v, i) => {
      const [dx, dy] = dibujos.get(v.dibujo)!;
      ventana(br, i + 2, v.rect, [v.centro[0] + dx, v.centro[1] + dy], v.rect[3] * mPorMm(v.dibujo.escala));
    });
    primitivas({ br, papel: true, k: 1, d: [0, 0], escala: 1 }, l.papel);
    return xs;
  });

  // ─── El fichero ───
  const cuerpo: string[] = [];
  salida = cuerpo;
  p(0, "SECTION", 2, "CLASSES", 0, "ENDSEC", 0, "SECTION", 2, "TABLES");
  const tabla = (nombre: string, id: string, cuantos: number, dentro: () => void) => {
    p(0, "TABLE", 2, nombre, 5, id, 330, "0", 100, "AcDbSymbolTable", 70, cuantos);
    if (nombre === "DIMSTYLE") p(100, "AcDbDimStyleTable", 71, 0);
    dentro();
    p(0, "ENDTAB");
  };
  const registro = (tipo: string, id: string, duena: string, clase: string, nombre: string, marca = 0) => p(0, tipo, tipo === "DIMSTYLE" ? 105 : 5, id, 330, duena, 100, "AcDbSymbolTableRecord", 100, clase, 2, nombre, 70, marca);
  const cajas = [...dibujos].map(([d, [dx, dy]]) => [[d.caja[0] + dx, d.caja[1] + dy], [d.caja[2] + dx, d.caja[3] + dy]] as Vec2[]);
  const todo = cajas.length ? cajaDe(cajas.flat()) : [0, 0, 1, 1];
  const [ancho, alto] = [todo[2]! - todo[0]!, todo[3]! - todo[1]!];
  tabla("VPORT", h.vport, 1, () => {
    registro("VPORT", H(), h.vport, "AcDbViewportTableRecord", "*Active");
    p(10, 0, 20, 0, 11, 1, 21, 1, 12, (todo[0]! + todo[2]!) / 2, 22, (todo[1]! + todo[3]!) / 2, 13, 0, 23, 0, 14, 1, 24, 1, 15, 1, 25, 1, 16, 0, 26, 0, 36, 1, 17, 0, 27, 0, 37, 0, 40, Math.max(alto, ancho / 1.7) * 1.05, 41, 1.7, 42, 50, 43, 0, 44, 0, 50, 0, 51, 0, 71, 0, 72, 1000, 73, 1, 74, 3, 75, 0, 76, 0, 77, 0, 78, 0);
  });
  const lineas: [string, string, number[]][] = [
    ["ByBlock", "", []],
    ["ByLayer", "", []],
    ["Continuous", "", []],
    ["EST-EJE", "Eje, mm de papel ___ . ___", TRAZOS.eje],
    ["EST-TRAZOS", "Trazos, mm de papel __ __ __", TRAZOS.trazos],
  ];
  tabla("LTYPE", h.ltype, lineas.length, () => {
    for (const [nombre, que, t] of lineas) {
      registro("LTYPE", H(), h.ltype, "AcDbLinetypeTableRecord", nombre);
      p(3, que, 72, 65, 73, t.length, 40, t.reduce((a, b) => a + b, 0));
      t.forEach((x, i) => p(49, i % 2 ? -x : x, 74, 0));
    }
  });
  const capas = Object.values(CAPAS) as DefCapa[];
  tabla("LAYER", h.layer, capas.length + 3, () => {
    const capa = (nombre: string, color: number, tipo: string, pluma: number, imprime = true) => {
      registro("LAYER", H(), h.layer, "AcDbLayerTableRecord", nombre);
      p(62, color, 6, tipo);
      if (!imprime) p(290, 0);
      p(370, pluma);
    };
    capa("0", 7, "Continuous", -3);
    capa("Defpoints", 7, "Continuous", -3, false);
    capa(CAPA_VENTANA, 8, "Continuous", 5, false);
    for (const c of capas) capa(c.nombre, c.color, c.linea === "eje" ? "EST-EJE" : c.linea === "trazos" ? "EST-TRAZOS" : "Continuous", Math.round(c.pluma * 100));
  });
  tabla("STYLE", h.style, 3, () => {
    for (const [nombre, id, fichero] of [["Standard", H(), "arial.ttf"], [ESTILO, h.estilo, "arial.ttf"], [ESTILO_NEGRITA, h.negrita, "arialbd.ttf"]] as const) {
      registro("STYLE", id, h.style, "AcDbTextStyleTableRecord", nombre);
      p(40, 0, 41, 1, 50, 0, 71, 0, 42, 2.5, 3, fichero, 4, "");
    }
  });
  tabla("VIEW", h.view, 0, () => {});
  tabla("UCS", h.ucs, 0, () => {});
  tabla("APPID", h.appid, 1, () => registro("APPID", H(), h.appid, "AcDbRegAppTableRecord", "ACAD"));
  tabla("DIMSTYLE", h.dim, escalas.length + 1, () => {
    for (const [nombre, k] of [["Standard", 1], ...escalas.map((e) => [`EST-${e}`, mPorMm(e)] as [string, number])] as [string, number][]) {
      registro("DIMSTYLE", H(), h.dim, "AcDbDimStyleTableRecord", nombre);
      // Escala del papel, marcas oblicuas, la cifra encima y alineada, dos decimales con coma
      p(40, k, 41, 1, 42, 1, 44, 1, 140, 1.8, 141, 0, 142, 1, 147, 0.7, 73, 0, 74, 0, 77, 1, 172, 1, 271, 2, 272, 2, 277, 2, 278, 44, 340, h.estilo);
    }
  });
  const papel = [...hojas.map((x) => ({ br: x.br, lay: x.lay })), ...(vacia ? [vacia] : [])];
  const espacios = [{ nombre: "*Model_Space", br: h.modelo, lay: h.layModelo }, ...papel.map((x, i) => ({ nombre: i ? `*Paper_Space${i - 1}` : "*Paper_Space", ...x }))];
  tabla("BLOCK_RECORD", h.br, espacios.length + bloques.length, () => {
    for (const b of [...espacios, ...bloques.map((x) => ({ nombre: x.nombre, br: x.br, lay: "0" }))]) p(0, "BLOCK_RECORD", 5, b.br, 330, h.br, 100, "AcDbSymbolTableRecord", 100, "AcDbBlockTableRecord", 2, b.nombre, 340, b.lay, 70, 0, 280, 1, 281, 0);
  });
  p(0, "ENDSEC", 0, "SECTION", 2, "BLOCKS");
  const bloque = (nombre: string, br: string, deHoja: boolean, marca: number, dentro: readonly string[] | null) => {
    p(0, "BLOCK", 5, H(), 330, br, 100, "AcDbEntity");
    if (deHoja) p(67, 1);
    p(8, "0", 100, "AcDbBlockBegin", 2, nombre, 70, marca, 10, 0, 20, 0, 30, 0, 3, nombre, 1, "");
    if (dentro) for (const x of dentro) cuerpo.push(x);
    p(0, "ENDBLK", 5, H(), 330, br, 100, "AcDbEntity");
    if (deHoja) p(67, 1);
    p(8, "0", 100, "AcDbBlockEnd");
  };
  // Lo de la primera hoja va en ENTITIES; lo de las demás, en su bloque
  espacios.forEach((b, i) => bloque(b.nombre, b.br, i > 0, 0, i > 1 ? enHoja[i - 1]! : null));
  for (const b of bloques) bloque(b.nombre, b.br, false, 1, b.lineas);
  p(0, "ENDSEC", 0, "SECTION", 2, "ENTITIES");
  for (const x of enModelo) cuerpo.push(x);
  for (const x of enHoja[0] ?? []) cuerpo.push(x);
  p(0, "ENDSEC", 0, "SECTION", 2, "OBJECTS");
  p(0, "DICTIONARY", 5, h.raiz, 330, "0", 100, "AcDbDictionary", 281, 1, 3, "ACAD_GROUP", 350, h.grupos, 3, "ACAD_LAYOUT", 350, h.presentaciones);
  p(0, "DICTIONARY", 5, h.grupos, 330, h.raiz, 100, "AcDbDictionary", 281, 1);
  const nombres = [...hojas.map((x) => x.l.numero), ...(vacia ? ["Presentación1"] : [])];
  p(0, "DICTIONARY", 5, h.presentaciones, 330, h.raiz, 100, "AcDbDictionary", 281, 1, 3, "Model", 350, h.layModelo);
  papel.forEach((x, i) => p(3, nombres[i]!, 350, x.lay));
  const presentacion = (nombre: string, id: string, br: string, orden: number, w: number, a: number, formato = "A3") => {
    p(0, "LAYOUT", 5, id, 330, h.presentaciones, 100, "AcDbPlotSettings", 1, "", 2, "none_device", 4, `ISO_full_bleed_${formato}_(${w.toFixed(2)}_x_${a.toFixed(2)}_MM)`, 6, "");
    p(40, 0, 41, 0, 42, 0, 43, 0, 44, w, 45, a, 46, 0, 47, 0, 48, 0, 49, 0, 140, 0, 141, 0, 142, 1, 143, 1, 70, orden ? 688 : 1712, 72, 1, 73, 0, 74, orden ? 5 : 1, 7, op.plumas ?? "monochrome.ctb", 75, 16, 76, 0, 77, 2, 78, 300, 147, 1, 148, 0, 149, 0);
    p(100, "AcDbLayout", 1, nombre, 70, 1, 71, orden, 10, 0, 20, 0, 11, w, 21, a, 12, 0, 22, 0, 32, 0, 14, 0, 24, 0, 34, 0, 15, w, 25, a, 35, 0, 146, 0, 13, 0, 23, 0, 33, 0, 16, 1, 26, 0, 36, 0, 17, 0, 27, 1, 37, 0, 76, 0, 330, br);
  };
  presentacion("Model", h.layModelo, h.modelo, 0, 420, 297);
  papel.forEach((x, i) => presentacion(nombres[i]!, x.lay, x.br, i + 1, hojas[i]?.l.ancho ?? 420, hojas[i]?.l.alto ?? 297, hojas[i]?.l.formato));
  p(0, "ENDSEC", 0, "EOF");

  // La cabecera, al final: lleva el siguiente manejador libre
  const cabecera: string[] = [];
  salida = cabecera;
  p(0, "SECTION", 2, "HEADER", 9, "$ACADVER", 1, "AC1032", 9, "$DWGCODEPAGE", 3, "ANSI_1252", 9, "$INSUNITS", 70, 6, 9, "$MEASUREMENT", 70, 1, 9, "$LUNITS", 70, 2, 9, "$LUPREC", 70, 3, 9, "$LTSCALE", 40, 1, 9, "$PSLTSCALE", 70, 1, 9, "$LWDISPLAY", 290, 0);
  p(9, "$EXTMIN", 10, todo[0]!, 20, todo[1]!, 30, 0, 9, "$EXTMAX", 10, todo[2]!, 20, todo[3]!, 30, 0, 9, "$TILEMODE", 70, hojas.length ? 0 : 1, 9, "$HANDSEED", 5, siguiente.toString(16).toUpperCase(), 0, "ENDSEC");
  return `${cabecera.join("\r\n")}\r\n${cuerpo.join("\r\n")}\r\n`;
}

export type { Capa };
