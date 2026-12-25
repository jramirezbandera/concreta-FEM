/**
 * Fase PL, PL2 (`docs/fem3d/planos.md` §9): los pórticos, repartidos en láminas. En el orden de su
 * número y por estantes: uno va en el primer hueco de su planta en que cabe. Cada planta empieza hoja,
 * salvo que lo suyo quepa entero en lo que le sobra a la anterior. Las secciones de los vanos de la hoja,
 * sin repetir, van en la columna de los cuadros.
 */
import type { Ventana } from "./dibujo.ts";
import { cajaPrimitivas, mPorMm } from "./dibujo.ts";
import { hoja, ponerCuadros, type Cuadro, type Papel } from "./formato.ts";
import { claveVista, destinos, sitioLibre, type Vistas } from "./hojas.ts";
import { dibujoPortico, dibujoSecciones, idPortico, letraSeccion, partirPortico, seccionesDe, type GrupoPorticos, type ParteDibujo, type SeccionPlano } from "./porticos.ts";

/** Entre dos pórticos, y del dibujo al marco, mm. */
const CALLE = 9;
const AIRE = 5;

interface Pieza {
  g: GrupoPorticos;
  parte: ParteDibujo;
  ancho: number;
  alto: number;
  secciones: SeccionPlano[];
}

interface Estante {
  y: number;
  alto: number;
  x: number;
}

interface HojaPorticos {
  plantas: string[];
  estantes: Estante[];
  puestas: (Pieza & { x: number; y: number })[];
  secciones: Map<string, SeccionPlano>;
}

export interface LaminaPorticos {
  id: string;
  plantas: string[];
  ventanas: Ventana[];
  grupos: GrupoPorticos[];
  cuadros: Cuadro[];
}

export interface RepartoPorticos {
  hojas: LaminaPorticos[];
  /** Los que no se han podido dibujar (un vano más largo que la hoja). */
  fuera: GrupoPorticos[];
  avisos: string[];
}

/** Las vistas que el usuario ha pasado a otra lámina, y cómo se llaman éstas: por su primera planta y su número entre las de ella. */
export interface PasePorticos {
  grupo: string;
  id: (planta: string, n: number) => string;
  vistas: Vistas;
}

export function repartirPorticos(grupos: readonly GrupoPorticos[], formato: Papel, cuadros: (grupos: readonly GrupoPorticos[], partidos: boolean) => Cuadro[], recubrimiento: number, nombre: (planta: string) => string, pase: PasePorticos): RepartoPorticos {
  const h = hoja(formato, "columna");
  const [X, Y] = [h.dibujo[0] + AIRE, h.dibujo[1] + AIRE];
  const [W, Hh] = [h.dibujo[2] - 2 * AIRE, h.dibujo[3] - 2 * AIRE];
  const [cx, cy, cw, ch] = h.columnas[0]!;
  const fuera: GrupoPorticos[] = [];
  const porPlanta = new Map<string, Pieza[]>();
  for (const g of grupos) {
    // (los rótulos de las puntas pueden salirse un poco de la viga: se prueba con menos si no cabe)
    let piezas: Pieza[] | null = null;
    for (const util of [W - 4, W - 12, W - 24]) {
      const partes = partirPortico(g.primero.portico, util);
      if (!partes) break;
      const x = partes.map((parte): Pieza => {
        const d = dibujoPortico(g, parte, () => "M", nombre);
        return { g, parte, ancho: d.ancho, alto: d.alto, secciones: seccionesDe(g.primero, parte) };
      });
      if (x.every((p) => p.ancho <= W && p.alto <= Hh)) {
        piezas = x;
        break;
      }
    }
    if (!piezas) {
      fuera.push(g);
      continue;
    }
    const de = porPlanta.get(g.primero.planta);
    if (de) de.push(...piezas);
    else porPlanta.set(g.primero.planta, piezas);
  }

  /** Lo que queda para las secciones bajo los cuadros de la columna (los de todos los pórticos, los más largos). */
  const deTodos = ponerCuadros(cuadros(grupos, true), h.columnas).primitivas;
  const libre = (deTodos.length ? cajaPrimitivas(deTodos, 1)[1] : cy + ch) - 6 - cy - 2;
  const cabenSecciones = (ho: HojaPorticos, p: Pieza) => {
    const s = new Map(ho.secciones);
    for (const x of p.secciones) s.set(x.clave, x);
    return dibujoSecciones([...s.values()], cw - 6, recubrimiento, "").alto <= libre;
  };
  const poner = (ho: HojaPorticos, p: Pieza): boolean => {
    const plantas = ho.plantas.includes(p.g.primero.planta) ? ho.plantas : [...ho.plantas, p.g.primero.planta];
    // (la primera de una hoja entra aunque sus secciones sean muchas)
    if (ho.puestas.length && !cabenSecciones(ho, p)) return false;
    let e = ho.estantes.find((s, i) => s.x + p.ancho <= W && (p.alto <= s.alto || (i === ho.estantes.length - 1 && s.y + p.alto <= Hh)));
    if (!e) {
      const u = ho.estantes[ho.estantes.length - 1];
      const y = u ? u.y + u.alto + CALLE : 0;
      if (y + p.alto > Hh) return false;
      ho.estantes.push((e = { y, alto: 0, x: 0 }));
    }
    e.alto = Math.max(e.alto, p.alto);
    ho.puestas.push({ ...p, x: e.x, y: e.y });
    e.x += p.ancho + CALLE;
    for (const x of p.secciones) ho.secciones.set(x.clave, x);
    ho.plantas = plantas;
    return true;
  };
  const copia = (ho: HojaPorticos): HojaPorticos => ({ plantas: [...ho.plantas], estantes: ho.estantes.map((e) => ({ ...e })), puestas: [...ho.puestas], secciones: new Map(ho.secciones) });
  const hojas: HojaPorticos[] = [];
  for (const piezas of porPlanta.values()) {
    const ultima = hojas[hojas.length - 1];
    if (ultima) {
      const prueba = copia(ultima);
      if (piezas.every((p) => poner(prueba, p))) {
        hojas[hojas.length - 1] = prueba;
        continue;
      }
    }
    const suyas: HojaPorticos[] = [];
    for (const p of piezas) {
      // Una parte, en la hoja de la anterior o detrás
      const anterior = p.parte.i > 1 ? suyas.findIndex((ho) => ho.puestas.some((y) => y.g === p.g && y.parte.i === p.parte.i - 1)) : 0;
      if (suyas.some((ho, i) => i >= anterior && poner(ho, p))) continue;
      const nueva: HojaPorticos = { plantas: [], estantes: [], puestas: [], secciones: new Map() };
      poner(nueva, p);
      suyas.push(nueva);
    }
    hojas.push(...suyas);
  }

  // Cada hoja, con su nombre; y las vistas que el usuario pasa a otra
  const veces = new Map<string, number>();
  const conId = hojas.map((h) => {
    const n = (veces.get(h.plantas[0]!) ?? 0) + 1;
    veces.set(h.plantas[0]!, n);
    return { id: pase.id(h.plantas[0]!, n), h };
  });
  const avisos: string[] = [];
  if (pase.vistas) {
    const a = destinos(pase.grupo, pase.vistas, conId, (): HojaPorticos => ({ plantas: [], estantes: [], puestas: [], secciones: new Map() }));
    for (const { id, h } of [...conId])
      for (const p of [...h.puestas]) {
        const d = a(claveVista(pase.grupo, idPortico(p.g, p.parte)));
        if (!d || d.id === id) continue;
        const s = d.h.puestas.length && !cabenSecciones(d.h, p) ? null : sitioLibre(d.h.puestas, p.ancho, p.alto, W, Hh, CALLE);
        if (!s) {
          avisos.push(`${p.g.primero.titulo ?? `El pórtico ${p.g.primero.numero} de ${nombre(p.g.primero.planta)}`} no cabe en la lámina a la que se ha pasado, y se queda en la suya.`);
          continue;
        }
        h.puestas.splice(h.puestas.indexOf(p), 1);
        d.h.puestas.push({ ...p, ...s });
        for (const x of [h, d.h]) {
          x.secciones = new Map(x.puestas.flatMap((y) => y.secciones.map((z) => [z.clave, z] as const)));
          x.plantas = [...new Set(x.puestas.map((y) => y.g.primero.planta))];
        }
      }
  }

  return {
    fuera,
    avisos,
    hojas: conId.filter((x) => x.h.puestas.length).map(({ id, h: ho }, i): LaminaPorticos => {
      const claves = [...ho.secciones.keys()];
      const letra = (c: string) => letraSeccion(claves.indexOf(c));
      const ventanas = ho.puestas.map((p): Ventana => {
        const d = dibujoPortico(p.g, p.parte, letra, nombre);
        const [x0, y0, x1, y1] = d.dibujo.caja;
        // Un milímetro de aire alrededor: el grueso de las líneas del borde
        return { dibujo: d.dibujo, rect: [X + p.x - 1, Y + Hh - p.y - d.alto - 1, d.ancho + 2, d.alto + 2], centro: [(x0 + x1) / 2, (y0 + y1) / 2] };
      });
      const suyos = [...new Set(ho.puestas.map((p) => p.g))];
      const cs = cuadros(suyos, ho.puestas.some((p) => p.parte.de > 1));
      if (claves.length) {
        const k = mPorMm(20);
        const s = dibujoSecciones([...ho.secciones.values()], cw - 6, recubrimiento, `secciones-${i + 1}`);
        const c = ponerCuadros(cs, h.columnas);
        const y = (c.primitivas.length ? cajaPrimitivas(c.primitivas, 1)[1] : cy + ch) - 6;
        const alto = Math.min(s.alto, y - cy - 1);
        ventanas.push({ dibujo: s.dibujo, rect: [cx + 2, y - alto - 1, cw - 4, alto + 2], centro: [((cw - 6) / 2) * k, (-alto / 2) * k] });
      }
      return { id, plantas: ho.plantas, ventanas, grupos: suyos, cuadros: cs };
    }),
  };
}
