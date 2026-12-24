/**
 * Fase PL, PL5 (`docs/fem3d/planos.md` §14.3): lo que el usuario retoca a mano en los planos y se
 * conserva al rehacerlos: los rótulos que mueve y las láminas que quita. Se guarda en `planos` del
 * proyecto, fuera de la huella.
 *
 * Un rótulo se nombra por lo que rotula (una pieza, un refuerzo, unas barras), no por su sitio ni su
 * texto: si la pieza sigue, sigue movido; si desaparece, no pasa nada. Puro.
 */
import type { PlanosProyecto } from "./datos.ts";
import { enPapel, esquinasTexto, mPorMm, type Caja, type Dibujo, type Lamina, type Primitiva, type TextoPlano, type Vec2 } from "./dibujo.ts";
import { claveOrigen } from "./zonas.ts";

/** Lo que puede separar dos textos seguidos de la misma pieza para ser un solo rótulo, y desde cuándo lleva una línea a su sitio, mm. */
const MISMO = 4;
const CON_LINEA = 7;

/** Lo que ocupan unos textos con un margen, mm: [x0, y0, x1, y1]. */
function cajaDe(ts: readonly TextoPlano[], k: number, margen: number): Caja {
  const e = ts.flatMap((t) => esquinasTexto(t, k, margen));
  const [xs, ys] = [e.map((q) => q[0]), e.map((q) => q[1])];
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** Los rótulos de un dibujo: sus textos, juntos los que van seguidos y son de lo mismo. */
export function rotulosDibujo(d: Dibujo, ambito: string): Map<string, TextoPlano[]> {
  const k = mPorMm(d.escala);
  const r = new Map<string, TextoPlano[]>();
  const veces = new Map<string, number>();
  let clave = "";
  let ultimo = null as { de: string; caja: Caja } | null;
  for (const p of d.primitivas) {
    if (p.tipo !== "texto" || !p.de) continue;
    const de = claveOrigen(p.de);
    const caja = cajaDe([p], k, 0);
    const u = ultimo?.caja;
    if (ultimo?.de !== de || !u || Math.max(caja[0] - u[2], u[0] - caja[2], caja[1] - u[3], u[1] - caja[3]) > MISMO * k) {
      const n = veces.get(de) ?? 0;
      veces.set(de, n + 1);
      clave = `${ambito}|${de}${n ? `|${n + 1}` : ""}`;
      r.set(clave, []);
    }
    r.get(clave)!.push(p);
    ultimo = { de, caja };
  }
  return r;
}

const centro = (ts: readonly TextoPlano[], k: number): Vec2 => {
  const [x0, y0, x1, y1] = cajaDe(ts, k, 0);
  return [(x0 + x1) / 2, (y0 + y1) / 2];
};

/** El punto del borde de un rótulo que mira hacia `q`. */
function borde(ts: readonly TextoPlano[], k: number, q: Vec2): Vec2 {
  const [x0, y0, x1, y1] = cajaDe(ts, k, 0.6);
  return [Math.max(x0, Math.min(x1, q[0])), Math.max(y0, Math.min(y1, q[1]))];
}

/** Los recuadros de un rótulo (el del número de un pórtico): las líneas cerradas y pequeñas de lo mismo que rodean uno de sus textos. */
function recuadros(d: Dibujo, ts: readonly TextoPlano[], k: number): [Primitiva, Primitiva & { tipo: "linea" }][] {
  const de = claveOrigen(ts[0]!.de!);
  const centros = ts.map((t) => centro([t], k));
  return d.primitivas.flatMap((p): [Primitiva, Primitiva & { tipo: "linea" }][] => {
    if (p.tipo !== "linea" || !p.cerrada || !p.de || claveOrigen(p.de) !== de) return [];
    const [xs, ys] = [p.puntos.map((q) => q[0]), p.puntos.map((q) => q[1])];
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    return x1 - x0 < 12 * k && y1 - y0 < 12 * k && centros.some((c) => c[0] > x0 && c[0] < x1 && c[1] > y0 && c[1] < y1) ? [[p, p]] : [];
  });
}

function mover(d: Dibujo, ambito: string, movidos: NonNullable<PlanosProyecto["movidos"]>): Dibujo {
  const k = mPorMm(d.escala);
  const cambia = new Map<Primitiva, Primitiva>();
  const lineas: Primitiva[] = [];
  for (const [clave, ts] of rotulosDibujo(d, ambito)) {
    const v = movidos[clave];
    const nuevos = ts.map((t): TextoPlano => ({ ...t, rotulo: clave, ...(v ? { p: [t.p[0] + v[0] * k, t.p[1] + v[1] * k] as Vec2 } : {}) }));
    ts.forEach((t, i) => cambia.set(t, nuevos[i]!));
    if (v) for (const [p, q] of recuadros(d, ts, k)) cambia.set(p, { ...q, puntos: q.puntos.map((x): Vec2 => [x[0] + v[0] * k, x[1] + v[1] * k]) });
    // Lejos de su sitio, una línea fina hasta él
    if (v && Math.hypot(v[0], v[1]) > CON_LINEA) {
      const c = centro(ts, k);
      const b = borde(nuevos, k, c);
      if (Math.hypot(b[0] - c[0], b[1] - c[1]) > k) lineas.push({ tipo: "linea", capa: "cotas", puntos: [b, c], ...(ts[0]!.de ? { de: ts[0]!.de } : {}) });
    }
  }
  return { ...d, primitivas: [...d.primitivas.map((p) => cambia.get(p) ?? p), ...lineas] };
}

/** El número de una lámina mientras se montan, si se van a quitar algunas: con una marca, para cambiarlo sin tocar otro texto. */
export const MARCA_NUMERO = "\uE000";
const NUMEROS = /\uE000E-\d+/g;

/**
 * Las láminas con lo que el usuario ha retocado: sin las que quita (las demás, numeradas seguidas) y con
 * sus rótulos donde los puso. `ambitos`: de qué es cada dibujo que no es de su clase entera.
 */
export function aplicarAjustes(laminas: readonly Lamina[], planos: PlanosProyecto | undefined, ambitos: ReadonlyMap<Dibujo, string>, numero: (n: number) => string): { laminas: Lamina[]; quitadas: { id: string; titulo: string }[] } {
  const fuera = new Set(planos?.quitadas ?? []);
  const quedan = laminas.filter((l) => !fuera.has(l.id));
  const nuevo = new Map(quedan.map((l, i) => [l.numero, numero(i + 1)]));
  // Lo que cita una lámina que ya no está, con una raya
  const renumerar = (t: string) => (t.includes(MARCA_NUMERO) ? t.replace(NUMEROS, (n) => nuevo.get(n) ?? "—") : t);
  const textos = (ps: readonly Primitiva[]): Primitiva[] => (fuera.size ? ps.map((p) => (p.tipo === "texto" && p.texto.includes(MARCA_NUMERO) ? { ...p, texto: renumerar(p.texto) } : p)) : [...ps]);
  const hechos = new Map<Dibujo, Dibujo>();
  const deDibujo = (d: Dibujo, l: Lamina): Dibujo => {
    let r = hechos.get(d);
    if (!r) {
      r = mover(d, ambitos.get(d) ?? l.tipo, planos?.movidos ?? {});
      hechos.set(d, (r = { ...r, primitivas: textos(r.primitivas) }));
    }
    return r;
  };
  return {
    laminas: quedan.map((l) => ({ ...l, numero: renumerar(l.numero), titulo: renumerar(l.titulo), avisos: l.avisos.map(renumerar), papel: textos(l.papel), ventanas: l.ventanas.map((v) => ({ ...v, dibujo: deDibujo(v.dibujo, l) })) })),
    quitadas: laminas.filter((l) => fuera.has(l.id)).map(({ id, titulo }) => ({ id, titulo })),
  };
}

// ─── Para moverlos en la app ────────────────────────────────────────────────────────────────

/** Un rótulo de una lámina: lo que ocupa cada texto (cuatro esquinas) en mm, con la y hacia abajo (la del SVG). */
export interface RotuloLamina {
  clave: string;
  cajas: number[][];
}

export function rotulosLamina(l: Lamina): RotuloLamina[] {
  const r = new Map<string, RotuloLamina>();
  for (const g of enPapel(l)) {
    if (!g.recorte) continue;
    const [x0, y0, w, h] = g.recorte;
    for (const p of g.primitivas) {
      if (p.tipo !== "texto" || !p.rotulo || p.p[0] < x0 || p.p[0] > x0 + w || p.p[1] < y0 || p.p[1] > y0 + h) continue;
      let z = r.get(p.rotulo);
      if (!z) r.set(p.rotulo, (z = { clave: p.rotulo, cajas: [] }));
      z.cajas.push(esquinasTexto(p, 1, 0.8).flatMap(([x, y]) => [Math.round(x * 100) / 100, Math.round((l.alto - y) * 100) / 100]));
    }
  }
  return [...r.values()];
}

/** Los movidos con uno más: `d`, lo que se mueve desde donde está ahora, mm de papel con la y hacia abajo; null, a su sitio. */
export function moverRotulo(movidos: PlanosProyecto["movidos"], clave: string, d: Vec2 | null): NonNullable<PlanosProyecto["movidos"]> {
  const { [clave]: antes, ...resto } = movidos ?? {};
  if (!d) return resto;
  const v: [number, number] = [Math.round(((antes?.[0] ?? 0) + d[0]) * 10) / 10, Math.round(((antes?.[1] ?? 0) - d[1]) * 10) / 10];
  return Math.hypot(v[0], v[1]) < 0.3 ? resto : { ...resto, [clave]: v };
}
