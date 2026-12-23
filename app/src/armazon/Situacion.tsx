/**
 * «Situación», en el navegador: dónde está lo que se ve, con un solo esquema según la vista activa
 * (decisión del usuario). En una vista de planta (y en el 3D), el alzado esquemático del edificio (la
 * silueta de su lado largo con las piezas del modelo, sobre el terreno, con cada planta en su cota),
 * con su planta resaltada; en un alzado, la planta
 * esquemática (los ejes de replanteo, los pilares y los contornos de los forjados), con su eje
 * resaltado y las flechas de corte hacia donde se mira. Lo de las otras vistas abiertas, más tenue.
 *
 * Es también un navegador: un clic en una planta la enseña en planta y uno en un eje enseña su
 * alzado, en la vista activa si es de ese tipo o, si no, en otra abierta que lo sea (como «Planta» y
 * «Alzado» de la barra), y si no hay ninguna, la vista activa pasa a serlo.
 *
 * Lo elegido (pilares y vigas, también por un id derivado como «P3/Z») se remarca en la planta
 * esquemática, para ver dónde está.
 */
import { useMemo, type KeyboardEvent } from "react";
import { cotasPlantas } from "../../../src/compilador/cotas.ts";
import type { ModeloFisico, Vec2 } from "../../../src/compilador/fisico.ts";
import { inclinacionFisico, puntosBarraInclinada } from "../../../src/compilador/inclinacion.ts";
import { useVisor } from "../contexto.ts";
import { Seccion } from "../componentes/comunes.tsx";
import { cota, fmt } from "../fmt.ts";
import { useVistas, vistasDe, type EstadoVista, type TipoVista } from "../vistas/estado.ts";
import { ejePorDefecto } from "../vistas/Zona.tsx";
import { Vacio } from "../componentes/Vacio.tsx";

type Eje = { id: string; nombre?: string; desde: Vec2; hasta: Vec2 };

/** Lo que enseña cada vista abierta, resuelto como en `CeldaVista` (planta y eje por defecto). */
function vistasResueltas(vistas: readonly EstadoVista[], n: number, plantas: readonly { id: string }[], ejes: readonly Eje[]) {
  return vistas.slice(0, n).map((v, i) => ({
    tipo: v.tipo,
    planta: v.tipo === "3d" ? (plantas.some((p) => p.id === v.planta3d) ? v.planta3d! : null) : plantas.some((p) => p.id === v.planta) ? v.planta! : (plantas[0]?.id ?? null),
    eje: ejes.some((x) => x.id === v.eje) ? v.eje! : ejePorDefecto(ejes, vistas.slice(0, i).filter((x) => x.tipo === "alzado").length),
  }));
}

const alPulsar = (f: () => void) => ({
  role: "button" as const,
  tabIndex: 0,
  onClick: f,
  onKeyDown: (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      f();
    }
  },
});

export function Situacion() {
  const { proyecto, elegidos } = useVisor();
  const vistas = useVistas();
  const e = proyecto.estado!;
  const m = proyecto.edicion?.proyecto.modelo;
  const n = vistasDe(vistas.disposicion);
  const rs = vistasResueltas(vistas.vistas, n, e.plantas, e.ejes);
  const act = rs[vistas.activa] ?? rs[0]!;

  /** Enseña algo en la vista activa si es de su tipo, en otra abierta que lo sea o, si no, en la activa. */
  const ir = (tipo: Exclude<TipoVista, "3d">, cambio: Partial<EstadoVista>) => {
    let i = vistas.activa;
    if (vistas.vistas[i]!.tipo !== tipo) {
      const otra = vistas.vistas.slice(0, n).findIndex((v) => v.tipo === tipo);
      if (otra >= 0) i = otra;
    }
    vistas.poner(i, { tipo, ...cambio });
    vistas.activar(i);
  };

  const valor = act.tipo === "planta" ? `Planta ${act.planta ?? ""}` : act.tipo === "alzado" ? `Alzado ${act.eje ?? ""}` : act.planta ? `3D · ${act.planta}` : "3D";
  // Lo que enseñan las otras vistas abiertas
  const otras = rs.filter((_, i) => i !== vistas.activa);
  const plantasOtras = new Set(otras.filter((r) => r.tipo !== "alzado" && r.planta).map((r) => r.planta!));
  const ejesOtros = new Set(otras.filter((r) => r.tipo === "alzado" && r.eje).map((r) => r.eje!));
  const plantaActiva = act.tipo !== "alzado" ? act.planta : null;
  const ejeActivo = act.tipo === "alzado" ? act.eje : null;

  if (!e.plantas.length) return null;
  // Un esquema, el que sitúa lo que se ve: en un alzado, la planta con los ejes; en una planta (o en
  // el 3D, que se filtra por plantas), el alzado con las plantas.
  const enAlzado = act.tipo === "alzado";
  return (
    <Seccion titulo="Situación" valor={valor}>
      <div className="situacion">
        {enAlzado ? (
          <PlantaEsquema ejes={e.ejes} modelo={m} activo={ejeActivo} otros={ejesOtros} elegidos={idsElegidos(elegidos)} onEje={(x) => ir("alzado", { eje: x })} />
        ) : (
          <AlzadoEsquema plantas={e.plantas} modelo={m} activa={plantaActiva} otras={plantasOtras} onPlanta={(p) => ir("planta", { planta: p })} />
        )}
      </div>
    </Seccion>
  );
}

// ─── El alzado esquemático ──────────────────────────────────────────────────────────────────────

/** Ancho del dibujo: a la izquierda, el id de cada planta; a la derecha, su cota; en medio, el edificio. */
const WA = 186;
/** Ancho de una letra de los rótulos (Geist Mono de 11 px). */
const LETRA = 6.6;
const MAX_ID = 6;
const MIN_FILA = 17;
const MAX_ALTO = 160;
/** Lo más que mide 1 m, y lo menos que mide el edificio a lo ancho (una torre esbelta). */
const PX_M = 26;
const MIN_ANCHO = 40;
const ARRIBA = 11;
/**
 * Lo que se lee a este tamaño: la separación de los pilares que se dibujan (en un edificio grande, unos
 * cuantos de sus alineaciones), el hueco que parte en dos el cuerpo de una planta, el menor trozo de
 * forjado y las barras que caben (más, una cercha o una cubierta entera, serían una mancha).
 */
const PASO_PILARES = 12;
const HUECO_CUERPO = 26;
const MIN_TROZO = 5;
const MAX_BARRAS = 12;

export type PlantaEsq = { id: string; nombre?: string; cota: number | null; altura: number | null };
export type P2 = readonly [number, number];

/** Lo que se ve del edificio en cada planta y entre ellas, en las coordenadas del dibujo. */
export interface Silueta {
  /** Lo que ocupa el edificio a lo ancho del dibujo. */
  ancho: P2;
  /** Por planta: los trozos de sus forjados (o de sus vigas, si no tiene) y sus forjados inclinados, con lo que ocupan (`techos`). */
  niveles: Map<string, { losas: P2[]; vigas: P2[]; inclinados: string[]; techos: P2[] }>;
  /** El cuerpo del edificio: entre cada dos plantas, hasta donde llegan sus pilares y sus muros. */
  cuerpo: string[];
  muros: string[];
  pilares: string[];
  barras: string[];
  /** Lo construido bajo rasante, que no es terreno. */
  bajoRasante: P2 | null;
  /** Lo más alto de los forjados inclinados y de las barras, que pasan de la cota de su planta. */
  yMin: number;
}

/** Intervalos unidos: los que se tocan o quedan a menos de `hueco`, uno solo. */
function unir(xs: readonly P2[], hueco: number): P2[] {
  const r: [number, number][] = [];
  for (const [a, b] of [...xs].sort((p, q) => p[0] - q[0])) {
    const u = r[r.length - 1];
    if (u && a <= u[1] + hueco) u[1] = Math.max(u[1], b);
    else r.push([a, b]);
  }
  return r;
}

/** Los trozos que se leen: unidos y sin los de un par de píxeles, salvo que no haya otra cosa. */
function trozos(xs: readonly P2[]): P2[] {
  const t = unir(xs, 2.5);
  const grandes = t.filter(([a, b]) => b - a >= MIN_TROZO);
  return grandes.length ? grandes : t;
}

export const n1 = (v: number) => v.toFixed(1);
const trazo = (c: readonly P2[]) => `M${c.map((p) => `${n1(p[0])} ${n1(p[1])}`).join("L")}`;
export const caja = (a: number, b: number, y0: number, y1: number) => `M${n1(a)} ${n1(y0)}H${n1(b)}V${n1(y1)}H${n1(a)}Z`;

/**
 * La silueta del edificio vista por su lado largo, con las piezas del modelo: el cuerpo entre cada dos
 * plantas, cada forjado con lo que ocupa, los forjados inclinados por su pendiente y unos cuantos
 * pilares. Es un esquema: lo que a este tamaño se amontona (todos los pilares de un edificio grande,
 * una cercha) no se dibuja.
 */
export function silueta(m: ModeloFisico, yDe: (z: number) => number, porM: number, [X0, X1]: P2): Silueta | null {
  const cotas = cotasPlantas(m.plantas);
  const indice = new Map(m.plantas.map((p, i) => [p.id, i]));
  const forjados = [...(m.losas ?? []), ...(m.panos ?? [])].filter((f) => f.contorno.length >= 3);
  const pts: Vec2[] = [
    ...(m.pilares ?? []).map((p) => [p.x, p.y] as Vec2),
    ...(m.vigas ?? []).flatMap((v) => v.puntos),
    ...(m.muros ?? []).flatMap((w) => w.puntos),
    ...forjados.flatMap((f) => f.contorno),
    ...(m.barras ?? []).flatMap((b) => [[b.inicio.x, b.inicio.y] as Vec2, [b.fin.x, b.fin.y] as Vec2]),
  ];
  if (!pts.length) return null;
  const limites = [0, 1].map((j) => [pts.reduce((v, p) => Math.min(v, p[j]!), Infinity), pts.reduce((v, p) => Math.max(v, p[j]!), -Infinity)] as const);
  const inc = inclinacionFisico(m);
  // Se mira el lado largo o, con forjados inclinados, el lado en que se ve su pendiente
  const planos = forjados.flatMap((f) => inc.plano(f.id) ?? []);
  const pendiente = [planos.reduce((v, p) => v + Math.abs(p.gx), 0), planos.reduce((v, p) => v + Math.abs(p.gy), 0)] as const;
  const [a0, a1] = Math.abs(pendiente[0] - pendiente[1]) > 1e-6 ? pendiente : [limites[0]![1] - limites[0]![0], limites[1]![1] - limites[1]![0]];
  const j = a1 > a0 ? 1 : 0;
  const [u0, u1] = limites[j]!;
  const largo = Math.max(u1 - u0, 1e-6);
  const ancho = Math.min(X1 - X0, Math.max(MIN_ANCHO, largo * porM));
  const izq = (X0 + X1 - ancho) / 2;
  const x = (p: Vec2) => izq + ((p[j]! - u0) / largo) * ancho;

  const cotaDe = (planta: string) => cotas[indice.get(planta) ?? -1] ?? null;
  const r: Silueta = { ancho: [izq, izq + ancho], niveles: new Map(m.plantas.map((p) => [p.id, { losas: [], vigas: [], inclinados: [], techos: [] }])), cuerpo: [], muros: [], pilares: [], barras: [], bajoRasante: null, yMin: Infinity };

  // ── Los forjados
  const cubiertas: string[] = [];
  for (const [id, nivel] of r.niveles) {
    const z = cotaDe(id);
    if (z === null) continue;
    const inclinados: P2[][] = [];
    for (const f of forjados) {
      if (f.planta !== id) continue;
      if (!inc.plano(f.id)) {
        const xs = f.contorno.map(x);
        nivel.losas.push([Math.min(...xs), Math.max(...xs)]);
        continue;
      }
      const c = f.contorno.map((p) => [x(p), yDe(inc.cotaLosa(f.id, p[0], p[1]) ?? z)] as P2);
      nivel.techos.push([Math.min(...c.map((p) => p[0])), Math.max(...c.map((p) => p[0]))]);
      // Dos que se ven en el mismo sitio (los graderíos de salas iguales), una vez
      if (inclinados.some((o) => c.every((p) => o.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 8)))) continue;
      inclinados.push(c);
      r.yMin = Math.min(r.yMin, ...c.map((p) => p[1]));
      // Bajo una cubierta que sube de su planta, también es edificio
      if (c.every((p) => p[1] <= yDe(z) + 0.5)) {
        const xs = c.map((p) => p[0]);
        cubiertas.push(`${trazo([...c].sort((p, q) => p[0] - q[0]))}L${n1(Math.max(...xs))} ${n1(yDe(z))}L${n1(Math.min(...xs))} ${n1(yDe(z))}Z`);
      }
    }
    nivel.inclinados = inclinados.map((c) => `${trazo(c)}Z`);
    nivel.losas = trozos(nivel.losas);
    // Las vigas, donde no hay forjado que las tape (un pórtico, una pérgola)
    if (!nivel.losas.length && !inclinados.length)
      nivel.vigas = trozos((m.vigas ?? []).filter((v) => v.planta === id).flatMap((v) => v.puntos.slice(1).map((q, i) => [Math.min(x(q), x(v.puntos[i]!)), Math.max(x(q), x(v.puntos[i]!))] as P2)));
  }

  // ── Los pilares que se dibujan: los de los extremos y, de los demás, las alineaciones con más tramos
  const pilares = (m.pilares ?? []).flatMap((p) => {
    const [i, k] = [indice.get(p.hasta), indice.get(p.desde)];
    return i === undefined || k === undefined || k <= i ? [] : [{ u: x([p.x, p.y]), i, k, p: [p.x, p.y] as Vec2 }];
  });
  const peso = new Map<number, number>();
  for (const p of pilares) peso.set(Math.round(p.u * 2) / 2, (peso.get(Math.round(p.u * 2) / 2) ?? 0) + p.k - p.i);
  const us = [...peso.keys()].sort((a, b) => a - b);
  const elegidas: number[] = [];
  for (const u of [us[0], us[us.length - 1], ...[...us].sort((a, b) => peso.get(b)! - peso.get(a)! || a - b)]) if (u !== undefined && elegidas.every((e) => Math.abs(e - u) >= PASO_PILARES)) elegidas.push(u);
  const trazos = new Set<string>();
  for (const p of pilares) {
    const u = elegidas.find((e) => Math.abs(e - p.u) <= 1);
    if (u === undefined) continue;
    const id = m.plantas[p.i]!.id;
    trazos.add(trazo([[u, yDe(cotas[p.k]!)], [u, yDe(cotas[p.i]! + Math.max(0, inc.subida(indice.get(id)!, p.p[0], p.p[1])))]]));
  }
  r.pilares = [...trazos];

  // ── El cuerpo entre cada dos plantas, y los muros
  const bajo: P2[] = [];
  const muros = (m.muros ?? []).flatMap((w) => {
    const [i, k] = [indice.get(w.hasta), indice.get(w.desde)];
    return i === undefined || k === undefined || k <= i ? [] : w.puntos.slice(1).map((q, n) => ({ i, k, t: [Math.min(x(q), x(w.puntos[n]!)), Math.max(x(q), x(w.puntos[n]!))] as P2 }));
  });
  for (let i = 0; i + 1 < m.plantas.length; i++) {
    const [z0, z1] = [cotas[i]!, cotas[i + 1]!];
    const en = <T extends { i: number; k: number }>(o: T) => o.i <= i && o.k > i;
    const soportes = [...pilares.filter(en).map((p) => [p.u, p.u] as P2), ...muros.filter(en).map((w) => w.t)];
    const [a0, b0] = [Math.min(...soportes.map((t) => t[0])), Math.max(...soportes.map((t) => t[1]))];
    // Dos soportes lejanos son el mismo cuerpo si los une el forjado o la viga de encima
    const { losas, vigas, techos } = r.niveles.get(m.plantas[i]!.id)!;
    const techo = [...losas, ...vigas, ...techos].map(([a, b]) => [Math.max(a, a0), Math.min(b, b0)] as P2).filter(([a, b]) => b > a);
    const t = unir([...soportes, ...techo], HUECO_CUERPO).filter(([a, b]) => b - a > 1);
    r.cuerpo.push(...t.map(([a, b]) => caja(a, b, yDe(z0), yDe(z1))));
    // De canto se ve su espesor: al menos, un trazo
    r.muros.push(...unir(muros.filter(en).map(({ t: [a, b] }) => (b - a < 2.4 ? [(a + b) / 2 - 1.2, (a + b) / 2 + 1.2] : [a, b]) as P2), 0.5).map(([a, b]) => caja(a, b, yDe(z0), yDe(z1))));
    if (z1 < -1e-6) bajo.push(...t);
  }
  r.cuerpo.push(...cubiertas);
  if (bajo.length) r.bajoRasante = [Math.min(...bajo.map((t) => t[0])), Math.max(...bajo.map((t) => t[1]))];

  const barras = new Set<string>();
  let cima = r.yMin;
  for (const b of m.barras ?? []) {
    const q = puntosBarraInclinada(m.plantas, b, inc);
    if (!q) continue;
    barras.add(trazo(q.map((p) => [x([p[0], p[1]]), yDe(p[2])])));
    cima = Math.min(cima, ...q.map((p) => yDe(p[2])));
  }
  // Una cubierta de barras también sube por encima de la cota de su planta
  if (barras.size <= MAX_BARRAS) [r.barras, r.yMin] = [[...barras], cima];
  return r;
}

export function AlzadoEsquema({ plantas, modelo, activa, otras, onPlanta }: { plantas: readonly PlantaEsq[]; modelo?: ModeloFisico | undefined; activa: string | null; otras: ReadonlySet<string>; onPlanta: (id: string) => void }) {
  const { ys, yFin, y0, alto, dibujo, yRasante, X } = useMemo(() => {
    // La altura de una planta es la que hay hasta la de encima (`Planta.altura`, como `cotasPlantas`):
    // la fila entre dos forjados es la altura del de abajo, y la de la planta de arriba no se dibuja.
    const total = plantas.reduce((s, p, i) => s + (i > 0 ? (p.altura ?? 0) : 0), 0);
    const k = total > 0 ? Math.min(PX_M, MAX_ALTO / total) : PX_M;
    const ys: number[] = [];
    plantas.forEach((p, i) => ys.push(i === 0 ? ARRIBA : ys[i - 1]! + Math.max(MIN_FILA, (p.altura ?? 0) * k)));
    const yFin = ys[ys.length - 1] ?? ARRIBA;
    // De una cota a su sitio: lineal entre dos plantas (dos muy juntas se separan para que se lean)
    const yDe = (z: number): number => {
      const n = plantas.length;
      if (z >= plantas[0]!.cota!) return ys[0]! - (z - plantas[0]!.cota!) * k;
      for (let i = 1; i < n; i++) {
        const [za, zb] = [plantas[i - 1]!.cota!, plantas[i]!.cota!];
        if (z >= zb) return za > zb ? ys[i]! - ((z - zb) / (za - zb)) * (ys[i]! - ys[i - 1]!) : ys[i]!;
      }
      return yFin + (plantas[n - 1]!.cota! - z) * k;
    };
    // El edificio, en lo que dejan los rótulos
    const letras = (f: (p: PlantaEsq) => string) => plantas.reduce((v, p) => Math.max(v, f(p).length), 0);
    const X: P2 = [5 + Math.min(MAX_ID, letras((p) => p.id)) * LETRA + 12, WA - 4 - letras((p) => cota(p.cota)) * LETRA - 12];
    const conCotas = plantas.length > 0 && plantas.every((p) => p.cota !== null);
    const zMin = plantas[plantas.length - 1]?.cota ?? null;
    const zMax = plantas[0]?.cota ?? null;
    const dibujo = conCotas && modelo ? silueta(modelo, yDe, k, X) : null;
    // Una cubierta inclinada sube por encima de la cota de su planta
    const y0 = Math.min(0, (dibujo?.yMin ?? 0) - 4);
    return { ys, yFin, y0, alto: yFin + 13 - y0, dibujo, yRasante: conCotas && zMin! <= 1e-6 && zMax! >= -1e-6 ? yDe(0) : null, X };
  }, [plantas, modelo]);
  const ultima = plantas.length - 1;
  const hueco = dibujo?.bajoRasante;
  const [N0, N1] = [X[0] - 6, X[1] + 6];
  return (
    <svg className="sit-alzado" viewBox={`0 ${n1(y0)} ${WA} ${n1(alto)}`} width={WA} height={alto} role="group" aria-label="Alzado esquemático: las plantas">
      <g pointerEvents="none">
        {/* El terreno, desde la rasante (la ±0,00) hasta debajo de la cimentación, sin lo construido */}
        {yRasante !== null && <path className="sit-tierra" d={hueco && yFin > yRasante ? `M${n1(N0)} ${n1(yRasante)}H${n1(hueco[0])}V${n1(yFin)}H${n1(hueco[1])}V${n1(yRasante)}H${n1(N1)}V${n1(yFin + 7)}H${n1(N0)}Z` : caja(N0, N1, yRasante, yFin + 7)} />}
        {dibujo && (
          <>
            <path className="sit-cuerpo" d={dibujo.cuerpo.join("")} />
            <path className="sit-muro" d={dibujo.muros.join("")} />
            <path className="sit-pilar" d={dibujo.pilares.join("")} />
            <path className="sit-barra" d={dibujo.barras.join("")} />
          </>
        )}
        {yRasante !== null && <path className="sit-rasante" d={hueco && yFin > yRasante ? `M${n1(N0)} ${n1(yRasante)}H${n1(hueco[0])}M${n1(hueco[1])} ${n1(yRasante)}H${n1(N1)}` : `M${n1(N0)} ${n1(yRasante)}H${n1(N1)}`} />}
      </g>
      {plantas.map((p, i) => {
        const y = ys[i]!;
        const id = p.id.length > MAX_ID ? `${p.id.slice(0, MAX_ID - 1)}…` : p.id;
        // El tramo bajo esta planta: la altura de la de debajo
        const bajo = i < ultima ? plantas[i + 1]!.altura : null;
        // Se pulsa en toda la fila, hasta la mitad de cada tramo
        const [ya, yb] = [i === 0 ? y0 : (ys[i - 1]! + y) / 2, i === ultima ? yFin + 13 : (y + ys[i + 1]!) / 2];
        const s = dibujo?.niveles.get(p.id);
        return (
          <g key={p.id} className="sit-nivel" data-activa={p.id === activa || undefined} data-otra={(p.id !== activa && otras.has(p.id)) || undefined} aria-label={`Ver la planta ${p.id}`} aria-pressed={p.id === activa} {...alPulsar(() => onPlanta(p.id))}>
            <title>{`Ver ${p.id} en planta${p.nombre ? ` · ${p.nombre}` : ""} · cota ${cota(p.cota)}${bajo ? ` · tramo de debajo ${fmt(bajo, 2)} m` : ""}`}</title>
            <rect className="sit-toque" x={0} y={ya} width={WA} height={yb - ya} />
            <rect className="sit-banda" x={0.5} y={y - 8} width={WA - 1} height={16} rx={4} />
            <line className="sit-linea" x1={N0} y1={y} x2={N1} y2={y} />
            {s && s.inclinados.length > 0 && <path className="sit-inclinado" d={s.inclinados.join("")} />}
            {s?.vigas.map(([a, b]) => <rect key={`v${a}`} className="sit-viga" x={a} y={y - 1} width={Math.max(b - a, 2)} height={2} />)}
            {s?.losas.map(([a, b]) => <rect key={`l${a}`} className="sit-forjado" x={a - 1} y={y - 1.5} width={b - a + 2} height={3} rx={0.75} />)}
            <text className="sit-id" x={5} y={y + 4}>
              {id}
            </text>
            <text className="sit-cota" x={WA - 4} y={y + 4}>
              {cota(p.cota)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// ─── La planta esquemática ──────────────────────────────────────────────────────────────────────

const WP = 200;
const MAX_ALTO_PLANTA = 170;
const PAD = 13;
const R_BURBUJA = 5.5;
/** Con más ejes que éstos, sólo se ven los que caben con su burbuja; con más pilares, más pequeños. */
const MAX_EJES = 20;
const MAX_PILARES = 60;

/** Los ids de las piezas elegidas: el id entero y, en uno derivado («P3/Z», «P3/N1»), la pieza de delante. */
export function idsElegidos(elegidos: readonly string[]): ReadonlySet<string> {
  const s = new Set<string>();
  for (const id of elegidos) {
    s.add(id);
    const i = id.indexOf("/");
    if (i > 0) s.add(id.slice(0, i));
  }
  return s;
}

interface ModeloEsquema {
  pilares?: readonly { id: string; x: number; y: number }[];
  vigas?: readonly { id: string; puntos: readonly Vec2[] }[];
  losas?: readonly { planta: string; contorno: readonly Vec2[] }[];
  panos?: readonly { planta: string; contorno: readonly Vec2[] }[];
}

export function PlantaEsquema({ ejes, modelo, activo, otros, elegidos = new Set(), onEje }: { ejes: readonly Eje[]; modelo: ModeloEsquema | undefined; activo: string | null; otros: ReadonlySet<string>; elegidos?: ReadonlySet<string>; onEje: (id: string) => void }) {
  const forjados = [...(modelo?.losas ?? []), ...(modelo?.panos ?? [])].filter((f) => f.contorno.length >= 3);
  const pilares = modelo?.pilares ?? [];
  const pts: Vec2[] = [...ejes.flatMap((x) => [x.desde, x.hasta]), ...pilares.map((p) => [p.x, p.y] as Vec2), ...forjados.flatMap((f) => f.contorno)];
  if (!pts.length) return <Vacio titulo="Sin ejes ni piezas">La planta esquemática sale al dibujarlos.</Vacio>;
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  const bw = Math.max(x1 - x0, 1e-6);
  const bh = Math.max(y1 - y0, 1e-6);
  const k = Math.min((WP - 2 * PAD) / bw, (MAX_ALTO_PLANTA - 2 * PAD) / bh);
  const alto = Math.max(bh * k + 2 * PAD, 48);
  // Centrado en lo que sobra
  const ox = (WP - bw * k) / 2;
  const oy = (alto - bh * k) / 2;
  const px = (p: Vec2): [number, number] => [ox + (p[0] - x0) * k, alto - oy - (p[1] - y0) * k];
  const lado = pilares.length > MAX_PILARES ? 2.4 : 3.5;
  const camino = (c: readonly Vec2[]) => `M${c.map((p) => px(p).map((v) => v.toFixed(1)).join(" ")).join("L")}Z`;
  // Los ejes del alzado activo, encima
  const orden = [...ejes].sort((a, b) => Number(a.id === activo) - Number(b.id === activo));
  // Las burbujas, antes del primer punto o, si pisa otra, después del último; si también, sin burbuja
  // (el eje sigue con su nombre al pasar el ratón). La del eje activo, la primera. Con muchos ejes, a un
  // solo lado, y los que se quedan sin burbuja no se dibujan hasta pasar el ratón: si no, son una trama.
  const denso = ejes.length > MAX_EJES;
  const burbujas = new Map<string, [number, number]>();
  for (const x of [...orden].reverse()) {
    const [a, b] = [px(x.desde), px(x.hasta)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [ux, uy] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const d = R_BURBUJA + 2;
    const libre = (c: [number, number]) => [...burbujas.values()].every((o) => Math.hypot(o[0] - c[0], o[1] - c[1]) >= 2 * R_BURBUJA + 0.5);
    const c = ([[a[0] - ux * d, a[1] - uy * d], [b[0] + ux * d, b[1] + uy * d]] as [number, number][]).slice(0, denso ? 1 : 2).find(libre);
    if (c) burbujas.set(x.id, c);
  }
  return (
    <svg className="sit-planta" viewBox={`0 0 ${WP} ${alto}`} width={WP} height={alto} role="group" aria-label="Planta esquemática: los ejes">
      {/* Los forjados de todas las plantas, como una mancha con su contorno: los bordes debajo y los rellenos encima */}
      {["sit-losa-borde", "sit-losa"].map((clase) => (
        <g key={clase} className={clase}>
          {forjados.map((f, i) => (
            <path key={i} d={camino(f.contorno)} />
          ))}
        </g>
      ))}
      {pilares.map((p) => {
        const [x, y] = px([p.x, p.y]);
        return <rect key={p.id} className="sit-pil" x={x - lado / 2} y={y - lado / 2} width={lado} height={lado} />;
      })}
      {orden.map((x) => {
        const [a, b] = [px(x.desde), px(x.hasta)];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const [ux, uy] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
        const c = burbujas.get(x.id);
        // Hacia donde se mira en el alzado (u de desde a hasta, a la derecha de la pantalla): en planta,
        // a la izquierda de la directriz; en el SVG (y hacia abajo), (uy, −ux)
        const [nx, ny] = [uy, -ux];
        const es = x.id === activo;
        const nombre = x.nombre ?? x.id;
        return (
          <g key={x.id} className="sit-eje" data-activo={es || undefined} data-otro={(!es && otros.has(x.id)) || undefined} data-oculto={(denso && !c) || undefined} aria-label={`Ver el alzado del eje ${nombre}`} aria-pressed={es} {...alPulsar(() => onEje(x.id))}>
            <title>{`Alzado del eje ${nombre}`}</title>
            <line className="sit-eje-toque" x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />
            <line className="sit-eje-linea" x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />
            {es &&
              [a, b].map(([qx, qy], j) => {
                // Las flechas de corte: de cada extremo, hacia donde se mira
                const [tx, ty] = [qx + nx * 8, qy + ny * 8];
                const [bx, by] = [qx + nx * 4.5, qy + ny * 4.5];
                const f = (v: number) => v.toFixed(1);
                return <path key={j} className="sit-corte" d={`M${f(qx)} ${f(qy)}L${f(tx)} ${f(ty)}M${f(tx)} ${f(ty)}L${f(bx + ux * 2.6)} ${f(by + uy * 2.6)}L${f(bx - ux * 2.6)} ${f(by - uy * 2.6)}Z`} />;
              })}
            {c && <circle className="sit-burbuja" cx={c[0]} cy={c[1]} r={R_BURBUJA} />}
            {c && (
              <text className="sit-burbuja-txt" x={c[0]} y={c[1] + 2.6}>
                {nombre.length > 2 ? nombre.slice(0, 2) : nombre}
              </text>
            )}
          </g>
        );
      })}
      {/* Lo elegido, encima de todo: las vigas por su eje y los pilares con un halo */}
      <g className="sit-elegidos" pointerEvents="none">
        {(modelo?.vigas ?? [])
          .filter((v) => elegidos.has(v.id) && v.puntos.length >= 2)
          .map((v) => (
            <polyline key={v.id} className="sit-viga-elegida" points={v.puntos.map((q) => px(q).map((c) => c.toFixed(1)).join(",")).join(" ")} />
          ))}
        {pilares
          .filter((p) => elegidos.has(p.id))
          .map((p) => {
            const [x, y] = px([p.x, p.y]);
            return (
              <g key={p.id} className="sit-pil-elegido" data-pilar={p.id}>
                <circle className="sit-pil-halo" cx={x} cy={y} r={6} />
                <rect className="sit-pil-marca" x={x - 2.75} y={y - 2.75} width={5.5} height={5.5} />
              </g>
            );
          })}
      </g>
    </svg>
  );
}
