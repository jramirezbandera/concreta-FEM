/**
 * Fase PL, PL5 (`docs/fem3d/planos.md` §14.2): el cajetín propio. Se lee de un DXF: el bloque con más atributos
 * de los que el programa sabe rellenar (`PROYECTO1`, `PLANO1`, `NUMERO`, `ESCALA`…). Se guarda ya
 * convertido, en mm de papel, y en cada lámina se rellenan sus atributos.
 *
 * Los textos van con la letra del programa, que es la que lleva el PDF. Un atributo que no cabe en
 * su casilla se escribe más pequeño. No va en el proyecto: es del estudio, no de la obra. Puro.
 */
import { esDwg } from "../dwg/lector.ts";
import { aplanarDxf } from "../dxf/aplanar.ts";
import { ErrorDxf, leerDxf, num, texto, tiene, type Bloque, type Dxf, type Entidad } from "../dxf/lector.ts";
import { anchoTexto, type AnclaH, type AnclaV, type Primitiva, type Vec2 } from "./dibujo.ts";
import { renglones } from "./formato.ts";

/** Lo que el programa sabe poner en un cajetín. */
export const DATOS_CAJETIN = ["obra", "situacion", "promotor", "tecnico", "colegiado", "titulo", "numero", "escala", "formato", "fecha", "expediente", "documento"] as const;
export type DatoCajetin = (typeof DATOS_CAJETIN)[number];

interface TextoCajetin {
  p: Vec2;
  h: number;
  texto: string;
  giro?: number;
  anclaH?: AnclaH;
  anclaV?: AnclaV;
  negrita?: boolean;
}

interface CampoCajetin extends Omit<TextoCajetin, "texto"> {
  dato: DatoCajetin;
  /** Lo que puede ocupar a lo largo, mm. */
  ancho: number;
}

export interface CajetinPropio {
  /** El bloque del que sale. */
  nombre: string;
  /** mm; el origen, abajo a la izquierda. */
  ancho: number;
  alto: number;
  lineas: Vec2[][];
  rellenos: Vec2[][][];
  /** La firma (lo que sale de un bloque que se llama así): no va en un borrador. */
  firma: Vec2[][];
  textos: TextoCajetin[];
  campos: CampoCajetin[];
}

/** Cómo se suelen llamar los atributos de cada dato (sin tildes, espacios ni el número de su renglón). */
const NOMBRES: Record<DatoCajetin, readonly string[]> = {
  obra: ["OBRA", "PROYECTO", "NOMBREPROYECTO", "NOMBREOBRA"],
  situacion: ["SITUACION", "DIRECCION", "EMPLAZAMIENTO", "LOCALIZACION"],
  promotor: ["PROMOTOR", "PROPIEDAD", "CLIENTE", "PETICIONARIO"],
  tecnico: ["TECNICO", "ARQUITECTO", "AUTOR", "INGENIERO", "REDACTOR"],
  colegiado: ["COLEGIADO", "NCOLEGIADO"],
  titulo: ["PLANO", "TITULO", "CONTENIDO", "DESCRIPCION", "NOMBREPLANO"],
  numero: ["NUMERO", "LAMINA", "HOJA", "NPLANO", "NUMEROPLANO", "NUM"],
  escala: ["ESCALA", "ESCALAS"],
  formato: ["FORMATO"],
  fecha: ["FECHA"],
  expediente: ["EXPEDIENTE", "NPROYECTO", "NEXPEDIENTE", "REFERENCIA", "NUMEROPROYECTO"],
  documento: ["TIPO", "DOCUMENTO", "FASE"],
};

export function datoDeEtiqueta(etiqueta: string): DatoCajetin | null {
  const t = etiqueta.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/\d+$/, "");
  return DATOS_CAJETIN.find((d) => NOMBRES[d].includes(t)) ?? null;
}

/** Lo más grande que puede ser, mm: más es una hoja entera. */
const MAXIMO: Vec2 = [260, 150];
const RELLENO = "\u0000relleno ";
const FIRMA = "\u0000firma";

/** Los rellenos sólidos (HATCH), como polilíneas, arcos y curvas en una capa suya: así pasan por los bloques anidados con todo lo demás. */
function conRellenos(dxf: Dxf, avisar: (s: string) => void): Dxf {
  let n = 0;
  const entidad = (tipo: string, capa: string, pares: [number, number | string][]): Entidad => ({ tipo, capa, codigos: pares.map((q) => q[0]), valores: pares.map((q) => String(q[1])) });
  const de = (e: Entidad): Entidad[] => {
    if (e.tipo !== "HATCH") return [e];
    if (num(e, 70) !== 1) {
      avisar("Los rayados con trama no se dibujan; sólo los rellenos.");
      return [];
    }
    const capa = `${RELLENO}${n++}`;
    const r: Entidad[] = [];
    let i = e.codigos.indexOf(91);
    const lee = (c: number): number => {
      while (i < e.codigos.length && e.codigos[i] !== c) i++;
      return Number.parseFloat(e.valores[i++] ?? "0");
    };
    const si = (c: number): number | null => (e.codigos[i] === c ? Number.parseFloat(e.valores[i++]!) : null);
    if (i < 0) return [];
    const extra: [number, number][] = tiene(e, 210) ? [[210, num(e, 210)], [220, num(e, 220)], [230, num(e, 230, 1)]] : [];
    const contornos = lee(91);
    for (let k = 0; k < contornos && i < e.codigos.length; k++) {
      if (lee(92) & 2) {
        lee(72);
        lee(73);
        const pares: [number, number][] = [[70, 1], ...extra];
        for (let v = lee(93); v > 0; v--) {
          pares.push([10, lee(10)], [20, lee(20)]);
          const b = si(42);
          if (b !== null) pares.push([42, b]);
        }
        r.push(entidad("LWPOLYLINE", capa, pares));
        continue;
      }
      for (let v = lee(93); v > 0; v--) {
        const t = lee(72);
        if (t === 1) r.push(entidad("LINE", capa, [[10, lee(10)], [20, lee(20)], [11, lee(11)], [21, lee(21)]]));
        else if (t === 2) {
          const [x, y, R, a, b, anti] = [lee(10), lee(20), lee(40), lee(50), lee(51), lee(73)];
          // (los de sentido horario llevan los ángulos cambiados de signo)
          const entero = Math.abs(b - a) >= 360 - 1e-9;
          r.push(entidad(entero ? "CIRCLE" : "ARC", capa, [[10, x], [20, y], [40, R], [50, anti ? a : -b], [51, anti ? b : -a]]));
        } else if (t === 3) {
          const [x, y, mx, my, q, a, b, anti] = [lee(10), lee(20), lee(11), lee(21), lee(40), lee(50), lee(51), lee(73)];
          const g = Math.PI / 180;
          r.push(entidad("ELLIPSE", capa, [[10, x], [20, y], [11, mx], [21, my], [40, q], [41, (anti ? a : -b) * g], [42, (anti ? b : -a) * g]]));
        } else if (t === 4) {
          const pares: [number, number][] = [[71, lee(94)]];
          lee(73);
          lee(74);
          const [nudos, puntos] = [lee(95), lee(96)];
          for (let j = 0; j < nudos; j++) pares.push([40, lee(40)]);
          for (let j = 0; j < puntos; j++) {
            pares.push([10, lee(10)], [20, lee(20)]);
            const w = si(42);
            if (w !== null) pares.push([41, w]);
          }
          r.push(entidad("SPLINE", capa, pares));
        } else return r;
      }
    }
    return r;
  };
  const bloques = new Map([...dxf.bloques].map(([k, b]): [string, Bloque] => [k, { ...b, entidades: /firma/i.test(k) ? b.entidades.filter((e) => e.tipo !== "HATCH").map((e) => ({ ...e, capa: FIRMA })) : b.entidades.flatMap(de) }]));
  return { ...dxf, bloques };
}

/** Los anillos de unos segmentos sueltos, uniendo los que se tocan. */
function anillos(segs: readonly (readonly [Vec2, Vec2])[], tol: number): Vec2[][] {
  const r: Vec2[][] = [];
  const libres = new Set(segs.map((_, i) => i));
  const cerca = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= tol;
  for (const i of [...libres]) {
    if (!libres.delete(i)) continue;
    const ps: Vec2[] = [segs[i]![0], segs[i]![1]];
    for (;;) {
      const fin = ps[ps.length - 1]!;
      if (ps.length > 2 && cerca(fin, ps[0]!)) break;
      let sigue: Vec2 | null = null;
      for (const j of libres) {
        const [a, b] = segs[j]!;
        const x = cerca(a, fin) ? b : cerca(b, fin) ? a : null;
        if (!x) continue;
        libres.delete(j);
        sigue = x;
        break;
      }
      if (!sigue) break;
      ps.push(sigue);
    }
    if (ps.length > 3) r.push(ps.slice(0, -1));
  }
  return r;
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** El cajetín de un DXF, y lo que conviene saber de él. Lanza `ErrorDxf`, con el motivo, si no hay ninguno que valga. */
export function leerCajetin(bytes: Uint8Array): { cajetin: CajetinPropio; avisos: string[] } {
  if (esDwg(bytes)) throw new ErrorDxf("El cajetín se lee de un DXF, no de un DWG: guarde el dibujo como DXF y cárguelo.");
  const avisos: string[] = [];
  const avisar = (s: string) => void (avisos.includes(s) || avisos.push(s));
  const leido = leerDxf(bytes);
  const atributos = (b: Bloque) => b.entidades.filter((e) => e.tipo === "ATTDEF" && !(num(e, 70) & 1));
  const suyos = (b: Bloque) => new Set(atributos(b).map((e) => datoDeEtiqueta(texto(e, 2))).filter((x) => x));
  const puesto = new Set(leido.entidades.flatMap((e) => (e.tipo === "INSERT" ? [texto(e, 2)] : [])));
  // El que está puesto en el dibujo, delante; luego, el que más datos lleva
  const candidatos = [...leido.bloques.values()].filter((b) => suyos(b).has("titulo") || suyos(b).has("numero")).sort((a, b) => Number(puesto.has(b.nombre)) - Number(puesto.has(a.nombre)) || suyos(b).size - suyos(a).size);
  const bloque = candidatos[0];
  if (!bloque) throw new ErrorDxf("No hay ningún bloque de cajetín: tiene que ser un bloque con atributos, y al menos PLANO1 o NUMERO.");
  const dxf = conRellenos(leido, avisar);
  const b = dxf.bloques.get(bloque.nombre)!;
  const d = aplanarDxf({ ...dxf, entidades: [{ tipo: "INSERT", capa: "0", codigos: [2, 10, 20], valores: [b.nombre, String(b.base[0]), String(b.base[1])] }] });
  for (const a of d.avisos) avisar(a);
  const capaDe = (g: number) => d.capas[d.grupos[2 * g]!]!;
  const segs: { capa: string; s: [Vec2, Vec2] }[] = [];
  for (const [xs, gs] of [[d.lineas, d.grupoLineas], [d.curvas, d.grupoCurvas]] as const)
    gs.forEach((g, i) => {
      const c = capaDe(g);
      if (!c.oculta) segs.push({ capa: c.nombre, s: [[xs[4 * i]!, xs[4 * i + 1]!], [xs[4 * i + 2]!, xs[4 * i + 3]!]] });
    });
  if (!segs.length) throw new ErrorDxf(`El bloque «${b.nombre}» no tiene ninguna línea.`);
  const [X, Y] = [0, 1].map((k) => segs.flatMap((q) => [q.s[0][k]!, q.s[1][k]!]));
  const ext = (v: readonly number[], f: (a: number, x: number) => number) => v.reduce((a, q) => f(a, q));
  const [x0, x1, y0, y1] = [ext(X!, Math.min), ext(X!, Math.max), ext(Y!, Math.min), ext(Y!, Math.max)];
  // En mm, en cm o en m: el que lo deja entre 5 y 50 cm de ancho
  const k = 10 ** (2 - Math.floor(Math.log10((x1 - x0) / 5) + 1e-9) - 1);
  const [ancho, alto] = [r3((x1 - x0) * k), r3((y1 - y0) * k)];
  if (!(ancho > 0) || ancho > MAXIMO[0] || alto > MAXIMO[1]) throw new ErrorDxf(`El bloque «${b.nombre}» mide ${Math.round(ancho)} × ${Math.round(alto)} mm: parece la hoja entera. El cajetín tiene que ser un bloque aparte, de ${MAXIMO[0]} × ${MAXIMO[1]} mm como mucho.`);
  const mm = (q: Vec2): Vec2 => [r3((q[0] - x0) * k), r3((q[1] - y0) * k)];

  // Las líneas seguidas de una misma capa, juntas
  const lineas: Vec2[][] = [];
  const firma: Vec2[][] = [];
  const deRelleno = new Map<string, [Vec2, Vec2][]>();
  let anterior = "";
  for (const { capa, s } of segs) {
    const [a, c] = [mm(s[0]), mm(s[1])];
    if (capa.startsWith(RELLENO)) {
      deRelleno.set(capa, [...(deRelleno.get(capa) ?? []), [a, c]]);
      continue;
    }
    const suyas = capa === FIRMA ? firma : lineas;
    const u = suyas[suyas.length - 1];
    const fin = u?.[u.length - 1];
    if (capa === anterior && fin && fin[0] === a[0] && fin[1] === a[1]) u!.push(c);
    else suyas.push([a, c]);
    anterior = capa;
  }
  const rellenos = [...deRelleno.values()].map((s) => anillos(s, 0.005)).filter((x) => x.length);

  const H: AnclaH[] = ["izquierda", "centro", "derecha"];
  const V: AnclaV[] = ["base", "base", "medio", "arriba"];
  const comun = (h: number, v: number, giro: number): Pick<TextoCajetin, "anclaH" | "anclaV" | "giro"> => ({ ...(h ? { anclaH: H[h]! } : {}), ...(v > 1 ? { anclaV: V[v]! } : {}), ...(Math.abs(giro) > 1e-6 ? { giro: (giro * 180) / Math.PI } : {}) });
  const textos: TextoCajetin[] = d.textos.filter((t) => !capaDe(t.grupo).oculta).flatMap((t) =>
    t.texto.split("\n").filter((x) => x.trim()).map((x, i) => ({ p: mm([t.x + Math.sin(t.giro) * t.altura * 1.6 * i, t.y - Math.cos(t.giro) * t.altura * 1.6 * i]), h: r3(t.altura * k), texto: x.trim(), ...comun(t.h, t.v, t.giro) })),
  );

  const campos: CampoCajetin[] = [];
  for (const e of atributos(b)) {
    const etiqueta = texto(e, 2);
    const dato = datoDeEtiqueta(etiqueta);
    const [ah, av] = [num(e, 72), num(e, 74)];
    const alineado = (ah !== 0 || av !== 0) && ah !== 3 && ah !== 5 && tiene(e, 11);
    const p = mm(alineado ? [num(e, 11), num(e, 21)] : [num(e, 10), num(e, 20)]);
    const t: Omit<TextoCajetin, "texto"> = { p, h: r3(num(e, 40, 1) * k), ...comun(ah === 1 || ah === 4 ? 1 : ah === 2 ? 2 : 0, ah === 4 ? 2 : alineado ? av : 0, (num(e, 50) * Math.PI) / 180), ...(/medio|medium|bold|negr|fuerte|t[ií]tulo/i.test(texto(e, 7)) ? { negrita: true } : {}) };
    if (dato) campos.push({ dato, ancho: 0, ...t });
    else {
      const valor = texto(e, 1).trim();
      avisar(`El atributo «${etiqueta}» no es de los que rellena el programa: ${valor ? `sale siempre «${valor}»` : "sale en blanco"}.`);
      if (valor) textos.push({ ...t, texto: valor });
    }
  }
  // Lo que puede ocupar cada uno: hasta la raya o el rótulo de al lado
  const verticales = lineas.flatMap((l) => l.slice(1).map((q, i) => [l[i]!, q] as const)).filter(([a, c]) => Math.abs(a[0] - c[0]) < 0.05);
  for (const c of campos) {
    const ym = c.p[1] + (c.anclaV === "arriba" ? -c.h / 2 : c.anclaV === "medio" ? 0 : c.h / 2);
    const rayas = verticales.flatMap(([a, q]) => (Math.min(a[1], q[1]) < ym && Math.max(a[1], q[1]) > ym ? [a[0]] : []));
    const vecinos = [...textos, ...campos].filter((o) => o !== c && Math.abs(o.p[1] + o.h / 2 - ym) < (o.h + c.h) / 2 && (o.anclaH ?? "izquierda") === "izquierda").map((o) => o.p[0] - 1);
    const izq = Math.max(0, ...rayas.filter((x) => x < c.p[0] - 0.1)) + 1;
    const der = Math.min(ancho, ...rayas.filter((x) => x > c.p[0] + 0.1), ...vecinos.filter((x) => x > c.p[0] + 0.1)) - 1;
    c.ancho = r3(Math.max(2, c.anclaH === "derecha" ? c.p[0] - izq : c.anclaH === "centro" ? 2 * Math.min(c.p[0] - izq, der - c.p[0]) : der - c.p[0]));
  }
  return { cajetin: { nombre: b.nombre, ancho, alto, lineas, rellenos, firma, textos, campos }, avisos };
}

/** Un cajetín guardado, si tiene su forma. */
export function esCajetin(x: unknown): x is CajetinPropio {
  const c = x as CajetinPropio | null;
  return !!c && typeof c === "object" && c.ancho > 0 && c.ancho <= MAXIMO[0] && c.alto > 0 && c.alto <= MAXIMO[1] && [c.lineas, c.rellenos, c.firma, c.textos, c.campos].every(Array.isArray) && c.campos.every((q) => DATOS_CAJETIN.includes(q.dato));
}

/** El cajetín de una lámina, con su esquina de abajo a la izquierda en `o`. */
export function dibujarCajetin(c: CajetinPropio, o: Vec2, datos: Partial<Record<DatoCajetin, string>>, firmado = true): Primitiva[] {
  const en = (q: Vec2): Vec2 => [q[0] + o[0], q[1] + o[1]];
  const P: Primitiva[] = [
    ...c.rellenos.map((r): Primitiva => ({ tipo: "relleno", capa: "texto", anillos: r.map((a) => a.map(en)) })),
    ...[...c.lineas, ...(firmado ? c.firma : [])].map((l): Primitiva => ({ tipo: "linea", capa: "marcoFino", puntos: l.map(en) })),
    // Un «FORMATO A3» fijo del dibujo del que sale dice el de esta hoja
    ...c.textos.map(({ p, texto: t, ...q }): Primitiva => ({ tipo: "texto", capa: "texto", p: en(p), texto: datos.formato ? t.replace(/^(formato\s+)A\d$/i, `$1${datos.formato}`) : t, ...q })),
  ];
  for (const dato of DATOS_CAJETIN) {
    const suyos = c.campos.filter((q) => q.dato === dato).sort((a, b) => b.p[1] - a.p[1]);
    const valor = datos[dato]?.trim();
    if (!suyos.length || !valor) continue;
    const ancho = Math.min(...suyos.map((q) => q.ancho));
    let f = 1;
    const partir = () => renglones(valor, suyos[0]!.h * f, ancho, suyos[0]!.negrita);
    // (los renglones se parten por palabras; una palabra más larga que la casilla, también encoge)
    const cabe = (r: string[]) => r.length <= suyos.length && valor.split(/\s+/).every((w) => anchoTexto(w, suyos[0]!.h * f, suyos[0]!.negrita) <= ancho);
    let r = partir();
    while (!cabe(r) && f > 0.5) {
      f -= 0.05;
      r = partir();
    }
    if (r.length > suyos.length) {
      r = r.slice(0, suyos.length);
      r[r.length - 1] = `${r[r.length - 1]!.replace(/.$/, "")}…`;
    }
    r.forEach((t, i) => {
      const { dato: _d, ancho: _a, p, h, ...q } = suyos[i]!;
      P.push({ tipo: "texto", capa: "texto", p: en(p), texto: t, h: h * f, ...q });
    });
  }
  return P;
}
