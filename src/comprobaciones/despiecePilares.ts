/**
 * Fase PL, PL4 (`docs/fem3d/planos.md` §13): el despiece de un pilar. Del armado de sus tramos (el dato
 * del proyecto) salen, tramo a tramo, sus barras con su largo, las esperas de su arranque y sus cercos.
 *
 * Puro y sin números de cálculo. Coloca lo que dice el armado con estas reglas de obra (PL4-a…PL4-e, por
 * confirmar por el usuario), que sólo alargan las barras:
 *
 *  - **Las barras de un tramo** van de la cara superior del forjado de abajo a la del de arriba más su
 *    solape con las del tramo de encima. El solape es el del pie del tramo de encima (`solapesPilar`, el de
 *    la comprobación), y al menos el anclaje recto de la barra que sube.
 *  - **Las que no siguen** (el último tramo, una cara con más barras que la de encima) acaban a un
 *    recubrimiento de la cara superior, con una patilla de 10 Ø o, si no se anclan rectas en el canto del
 *    forjado, de 0,7·lb menos ese canto.
 *  - **Las que faltan** en el tramo de encima (más barras en una cara) arrancan de éste, ancladas lb por
 *    debajo del forjado.
 *  - **Un cambio de sección:** si cada barra se desplaza como mucho 1/6 del canto del forjado, las de abajo
 *    se doblan en él; si no, acaban con patilla y las de encima llevan sus propias esperas.
 *  - **Las esperas del arranque,** de la parrilla de la cimentación (su canto menos su recubrimiento) al
 *    solape por encima de ella, con la misma patilla que las de los muros.
 *  - **Los cercos,** los del tramo libre, con las zonas de la comprobación (`alzadoPilar`). Los del nudo y
 *    los de montaje de las esperas no se cuentan. Con cada uno van sus interiores (`interiores.ts`).
 *
 * Los largos de anclajes, solapes y patillas, al alza a 5 cm; el de cada barra, al cm.
 */
import type { ArmadoTramoPilar, Cercos } from "./armado.ts";
import { alzadoPilar } from "./dibujoArmado.ts";
import { alModulo, conPatillas, patillaMinima, type FormaBarra } from "./despieceMuros.ts";
import { desarrolloPieza, interioresPilar } from "./interiores.ts";
import { ANCLAJE_CON_PATILLA, BARRA_MAXIMA, desarrolloCerco, pesoBarra } from "./despieceVigas.ts";

/** Lo más que se dobla una barra en un cambio de sección, en partes del canto en que se dobla. */
export const PENDIENTE_DOBLADO = 1 / 6;

export type SeccionTramo = { b: number; h: number } | { D: number };

/** Un tramo de un pilar, de la planta de su base a la de su cabeza. */
export interface TramoDespiece {
  /** «P1/N2». */
  clave: string;
  /** mm; sin ella, no es de hormigón armado y no se despieza. */
  seccion?: SeccionTramo;
  armado?: Partial<ArmadoTramoPilar>;
  /** Entre las caras superiores de los dos forjados y entre las caras de los nudos, m. */
  altura: number;
  libre: number;
  /** El solape de cada diámetro en el pie y su anclaje recto, m, con el hormigón del tramo. */
  solapes: Readonly<Record<number, number>>;
  anclajes: Readonly<Record<number, number>>;
  /** La zona densificada que pide el sismo junto a cada nudo, m. */
  zonaSismo?: number;
  /** Lo que se desplaza en planta cada esquina de su sección hasta la del tramo de encima, m (la mayor). */
  desplaza?: number;
}

/** Dónde arranca: el canto de lo que tiene debajo y su recubrimiento, m. */
export interface ArranquePilar {
  /** «la zapata», «la losa de cimentación»… */
  en: string;
  /** Infinity, sobre un muro o un pilar que sigue hacia abajo: se anclan rectas. */
  canto: number;
  recubrimiento: number;
}

export type GrupoTramo = "esquinas" | "caraB" | "caraH" | "anillo";

export interface BarrasTramo {
  grupo: GrupoTramo;
  n: number;
  diametro: number;
  forma: FormaBarra;
  /** m, al cm. */
  largo: number;
  /** Por qué no es la barra corriente del tramo. */
  que?: "acaba" | "espera" | "doblada";
  /** Lo que mide su patilla (la última), m. */
  patilla?: number;
}

export interface CercosTramo {
  zona: "pie" | "centro" | "cabeza";
  /** Lo que mide la zona, m. */
  largo: number;
  n: number;
  cercos: Cercos;
  /** El desarrollo de cada uno con sus ganchos, m. */
  desarrollo: number;
  /** Lo que acompaña a cada cerco: los interiores y las horquillas, cuántos en cada nivel y su desarrollo, m. */
  interiores?: { tipo: "cerco" | "horquilla"; n: number; desarrollo: number }[];
}

export interface DespieceTramo {
  clave: string;
  /** Las que arrancan en él; las suyas que salen del forjado de arriba para el de encima van en `esperas`. */
  barras: BarrasTramo[];
  /** Esperas propias del tramo de encima, ancladas en éste. */
  esperas: BarrasTramo[];
  /** De arriba abajo. */
  cercos: CercosTramo[];
  /** Lo que suben sus barras por encima del forjado de arriba, m (0 si no sube ninguna). */
  solape: number;
}

export interface DespiecePilar {
  /** De abajo arriba. */
  tramos: DespieceTramo[];
  /** Las del arranque. */
  esperas: BarrasTramo[];
  acero: { diametro: number; kg: number }[];
  avisos: string[];
}

const cm = (x: number) => Math.round(x * 100) / 100;
const f2 = (x: number) => x.toFixed(2).replace(".", ",");
type Grupos = Partial<Record<GrupoTramo, { n: number; diametro: number; caras: number }>>;

/** Las barras de cada grupo: cuántas en cada cara (o en total) y en cuántas caras. */
function gruposDe(a: Partial<ArmadoTramoPilar> | undefined): Grupos {
  const r: Grupos = {};
  if (a?.anillo?.n && a.anillo.diametro > 0) r.anillo = { n: a.anillo.n, diametro: a.anillo.diametro, caras: 1 };
  if (a?.esquinas && a.esquinas > 0) r.esquinas = { n: 4, diametro: a.esquinas, caras: 1 };
  if (a?.caraB?.n && a.caraB.diametro > 0) r.caraB = { n: a.caraB.n, diametro: a.caraB.diametro, caras: 2 };
  if (a?.caraH?.n && a.caraH.diametro > 0) r.caraH = { n: a.caraH.n, diametro: a.caraH.diametro, caras: 2 };
  return r;
}

const GRUPOS: readonly GrupoTramo[] = ["anillo", "esquinas", "caraB", "caraH"];

/** Junta las barras de un grupo que son iguales en todo. */
function junta(xs: readonly BarrasTramo[]): BarrasTramo[] {
  const r: BarrasTramo[] = [];
  for (const x of xs) {
    const ya = r.find((y) => y.grupo === x.grupo && y.diametro === x.diametro && y.largo === x.largo && y.que === x.que && y.patilla === x.patilla);
    if (ya) ya.n += x.n;
    else r.push({ ...x });
  }
  return r;
}

export function despiecePilar(tramos: readonly TramoDespiece[], arranque: ArranquePilar | null, recubrimiento: number): DespiecePilar {
  const rec = recubrimiento / 1000;
  const avisos: string[] = [];
  const barra = (grupo: GrupoTramo, n: number, diametro: number, recto: number, p0: number, p1: number, que?: BarrasTramo["que"]): BarrasTramo => {
    const forma = conPatillas(recto, p0, p1);
    const largo = cm(forma.tramos.reduce((s, x) => s + x, 0));
    if (largo > BARRA_MAXIMA + 1e-9) avisos.push(`Una barra Ø${diametro} de ${f2(largo)} m pasa de ${BARRA_MAXIMA} m: hay que empalmarla.`);
    return { grupo, n, diametro, forma, largo, ...(que ? { que } : {}), ...(p0 || p1 ? { patilla: p1 || p0 } : {}) };
  };
  const mayor = (g: Grupos) => Math.max(0, ...Object.values(g).map((x) => x.diametro));
  const rs: DespieceTramo[] = tramos.map((t) => ({ clave: t.clave, barras: [], esperas: [], cercos: [], solape: 0 }));

  // ─── Las esperas del arranque ───
  const esperas: BarrasTramo[] = [];
  const primero = tramos[0];
  const g0 = gruposDe(primero?.armado);
  if (primero?.seccion && Object.keys(g0).length) {
    const recto = arranque ? arranque.canto - arranque.recubrimiento : 0;
    if (!arranque || !(recto > 0)) avisos.push("No se sabe el canto de lo que tiene debajo: las esperas de su arranque no se despiezan.");
    else {
      const sp = alModulo(primero.solapes[mayor(g0)] ?? 0);
      for (const k of GRUPOS) {
        const x = g0[k];
        if (!x) continue;
        const lb = primero.anclajes[x.diametro] ?? 0;
        const pata = lb > recto ? Math.max(alModulo(ANCLAJE_CON_PATILLA * lb - recto), patillaMinima(x.diametro)) : patillaMinima(x.diametro);
        esperas.push(Number.isFinite(recto) ? barra(k, x.n * x.caras, x.diametro, recto + sp, pata, 0, "espera") : barra(k, x.n * x.caras, x.diametro, alModulo(lb) + sp, 0, 0, "espera"));
      }
    }
  }

  tramos.forEach((t, i) => {
    const r = rs[i]!;
    const g = gruposDe(t.armado);
    if (!t.seccion || !Object.keys(g).length) return;
    const arriba = tramos[i + 1];
    const gA = arriba?.seccion ? gruposDe(arriba.armado) : {};
    const sigue = Object.keys(gA).length > 0;
    const canto = Math.max(t.altura - t.libre, 0);
    // ¿Llegan las barras de abajo a las de arriba? La misma forma, y sin desplazarse más de lo que se doblan
    const mismaForma = !!arriba?.seccion && "D" in t.seccion === "D" in arriba.seccion;
    const d = t.desplaza ?? 0;
    const dobla = d > 0.005;
    const llega = sigue && mismaForma && (!dobla || d <= canto * PENDIENTE_DOBLADO + 1e-9);
    const spA = sigue ? alModulo(arriba!.solapes[mayor(gA)] ?? 0) : 0;
    const recto = canto - rec;
    for (const k of GRUPOS) {
      const [x, y] = [g[k], gA[k]];
      if (!x && !y) continue;
      const pasan = llega && x && y ? Math.min(x.n, y.n) : 0;
      if (x && pasan) {
        const sp = Math.max(spA, alModulo(t.anclajes[x.diametro] ?? 0));
        r.barras.push(barra(k, pasan * x.caras, x.diametro, t.altura + sp, 0, 0, dobla ? "doblada" : undefined));
        r.solape = Math.max(r.solape, sp);
      }
      if (x && x.n > pasan) {
        const lb = t.anclajes[x.diametro] ?? 0;
        const pata = lb > recto ? Math.max(alModulo(ANCLAJE_CON_PATILLA * lb - recto), patillaMinima(x.diametro)) : patillaMinima(x.diametro);
        r.barras.push(barra(k, (x.n - pasan) * x.caras, x.diametro, t.altura - rec, 0, pata, sigue ? "acaba" : undefined));
      }
      if (y && y.n > pasan) {
        const lb = alModulo(t.anclajes[y.diametro] ?? 0);
        r.esperas.push(barra(k, (y.n - pasan) * y.caras, y.diametro, lb + spA, 0, 0, "espera"));
        r.solape = Math.max(r.solape, spA);
      }
    }
    r.barras = junta(r.barras);
    r.esperas = junta(r.esperas);

    // ─── Los cercos ───
    if (!(t.libre > 0)) return;
    const al = alzadoPilar(t.seccion, t.libre, t.armado, t.solapes, t.zonaSismo);
    const desarrollo = (c: Cercos) =>
      cm("D" in t.seccion! ? (Math.PI * Math.max(t.seccion.D - 2 * recubrimiento - c.diametro, 0) + 2 * Math.max(10 * c.diametro, 70)) / 1000 : desarrolloCerco(t.seccion!, c, recubrimiento));
    // (dónde van las barras lo dice el cerco del centro, como en la comprobación; su largo, el Ø de cada zona)
    const piezas = interioresPilar(t.seccion, t.armado, recubrimiento)?.piezas ?? [];
    const deDentro = (c: Cercos) => {
      const xs: NonNullable<CercosTramo["interiores"]> = [];
      for (const p of piezas) {
        const l = cm(desarrolloPieza(p, t.seccion as { b: number; h: number }, c.diametro, recubrimiento));
        const ya = xs.find((x) => x.tipo === p.tipo && x.desarrollo === l);
        if (ya) ya.n++;
        else xs.push({ tipo: p.tipo, n: 1, desarrollo: l });
      }
      return xs.length ? { interiores: xs } : {};
    };
    for (const z of [...al.zonas].reverse()) if (z.cercos && z.posiciones.length) r.cercos.push({ zona: z.zona, largo: z.hasta - z.desde, n: z.posiciones.length, cercos: z.cercos, desarrollo: desarrollo(z.cercos), ...deDentro(z.cercos) });
  });

  // ─── El acero ───
  const por = new Map<number, number>();
  const pesa = (n: number, o: number, l: number) => por.set(o, (por.get(o) ?? 0) + n * l * pesoBarra(o));
  for (const b of [...esperas, ...rs.flatMap((r) => [...r.barras, ...r.esperas])]) pesa(b.n, b.diametro, b.largo);
  for (const c of rs.flatMap((r) => r.cercos)) {
    pesa(c.n, c.cercos.diametro, c.desarrollo);
    for (const x of c.interiores ?? []) pesa(c.n * x.n, c.cercos.diametro, x.desarrollo);
  }
  return { tramos: rs, esperas: junta(esperas), acero: [...por].sort((a, b) => a[0] - b[0]).map(([diametro, kg]) => ({ diametro, kg })), avisos: [...new Set(avisos)] };
}
