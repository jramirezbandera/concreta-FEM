/**
 * ES3 (`docs/fem3d/escaleras.md` §12): el plano de una escalera. A la izquierda, su planta con los peldaños; al lado,
 * la sección de cada tramo con su rellano y sus barras, una debajo de otra; al pie, el despiece. Si hay plantas de distinta altura, un
 * dibujo de cada una.
 */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ObraProyecto } from "../agente/obra.ts";
import type { ArmadoEscalera } from "../comprobaciones/armado.ts";
import { apoyoArranque, bajoLosa, datosDespieceEscalera, despieceEscalera, type BarraCorte, type CorteEscalera, type PisoDespiezado } from "../comprobaciones/despieceEscaleras.ts";
import type { Escalera, ModeloFisico } from "../compilador/fisico.ts";
import { pisosEscalera, plantaEscalera, sePuedeDibujar } from "../compilador/plantaEscalera.ts";
import { anchoTexto, type OrigenPlano, type Vec2 } from "./dibujo.ts";
import { celdasDespiece } from "./formas.ts";
import { COLUMNA } from "./formato.ts";
import { Lienzo } from "./lienzo.ts";
import type { Detalle } from "./zapatas.ts";

export const ESCALAS_ESCALERA = [25, 50] as const;
const H = { titulo: 3.2, medidas: 2.2, texto: 1.8 } as const;
const R_MARCA = 1.9;
const metros = (x: number) => x.toFixed(2).replace(".", ",");
const cm = (x: number) => (100 * x).toFixed(1).replace(/\.0$/, "").replace(".", ",");

export interface EscaleraPlano {
  e: Escalera;
  armado: ArmadoEscalera;
  /** Las plantas de la misma altura, con sus secciones y sus barras. */
  piso: PisoDespiezado;
  /** «ES1», o «ES1 de C a N1» si no todas las plantas son iguales. */
  nombre: string;
  /** Entre qué plantas: sus nombres los pone la lámina. */
  entre: [string, string][];
  avisos: string[];
  de: OrigenPlano;
}

export function escalerasPlano(f: ModeloFisico, armado: ArmadoProyecto | undefined, obra: ObraProyecto | undefined): { escaleras: EscaleraPlano[]; sin: string[] } {
  const escaleras: EscaleraPlano[] = [];
  const sin: string[] = [];
  for (const e of f.escaleras ?? []) {
    const a = armado?.escaleras?.[e.id];
    const subidas = sePuedeDibujar(e) ? pisosEscalera(f, e) : [];
    if (!a || !subidas.length) {
      sin.push(e.id);
      continue;
    }
    const m = f.materiales.find((x) => x.id === e.material);
    const pisos = subidas.map((x) => ({ abajo: x.abajo, arriba: x.arriba, alto: x.z1 - x.z0, escalera: x.e, apoyo: apoyoArranque(f, x.e, x.abajo) }));
    const d = despieceEscalera(e, pisos, a, datosDespieceEscalera(e, m?.tipo === "hormigon" ? m.fck : 25, obra?.armado as Parameters<typeof datosDespieceEscalera>[2]));
    d.pisos.forEach((piso, i) => {
      const entre = piso.entre.map((x) => x.split(" → ") as [string, string]);
      const nombre = `${e.nombre ?? e.id}${d.pisos.length > 1 ? ` (${entre[0]![0]} a ${entre[entre.length - 1]![1]})` : ""}`;
      escaleras.push({ e: piso.escalera, armado: a, piso, nombre, entre, avisos: i ? [] : d.despiece.avisos, de: { tipo: "armado", de: "escaleras", partes: [{ pieza: e.id, clave: e.id }] } });
    });
  }
  return { escaleras, sin };
}

export function detalleEscalera(x: EscaleraPlano, escala: number, nombre: (planta: string) => string): Detalle {
  const l = new Lienzo(escala);
  const { e } = x;
  l.texto(`Escalera ${x.nombre}`, 0, 0, H.titulo, { negrita: true });
  l.texto(`${tramosPlantas(x.entre, nombre)}. Losa de ${cm(e.canto)} cm, ${e.tabicas.join(" + ")} tabicas por planta`, 0, H.titulo + 1.6, H.medidas);
  const V = H.titulo + H.medidas + 8;
  const planta = dibujarPlanta(l, e, V);
  let v = V;
  let derecha = planta.ancho;
  const U = planta.ancho + 14;
  // Una sección debajo de otra: a lo ancho no cabrían a 1:25 en una hoja corriente
  for (const c of x.piso.cortes) {
    const r = dibujarCorte(l, x, c, x.piso.tabica, U, v);
    derecha = Math.max(derecha, U + r.ancho);
    v += r.alto + 7;
  }
  v = Math.max(v, V + planta.alto + 9);
  const columnas = Math.max(1, Math.min(x.piso.posiciones.length, Math.floor((derecha + 6) / COLUMNA)));
  l.texto("Despiece", 0, v, H.medidas, { negrita: true });
  celdasDespiece(l, x.piso.posiciones, 0, v + H.medidas + 3, columnas, (p) => ({ ...x.de, ruta: p.origen }) as OrigenPlano);
  return l.dibujo(`escalera-${e.id}-${x.entre[0]![0]}`);
}

/** «De Cimentación a Planta 2»; con otras alturas por medio, cada trozo. */
function tramosPlantas(entre: readonly [string, string][], nombre: (planta: string) => string): string {
  const r: [string, string][] = [];
  for (const [a, b] of entre) {
    const u = r[r.length - 1];
    if (u && u[1] === a) u[1] = b;
    else r.push([a, b]);
  }
  const t = r.map(([a, b]) => `de ${nombre(a)} a ${nombre(b)}`).join(" y ");
  return t[0]!.toUpperCase() + t.slice(1);
}

/** La planta, con el primer tramo hacia arriba. */
function dibujarPlanta(l: Lienzo, e: Escalera, v0: number): { ancho: number; alto: number } {
  const p = plantaEscalera({ ...e, inicio: [0, 0], direccion: 90 });
  const xs = p.huella.map((q) => q[0]);
  const ys = p.huella.map((q) => q[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const IZQ = 12;
  const q = (a: Vec2): [number, number] => [IZQ + l.mm(a[0] - x0), v0 + l.mm(y1 - a[1])];
  for (const a of [...p.tramos, ...(p.rellano ? [p.rellano] : [])]) l.linea("forjados", a.map(q), true);
  const punto = (s: (typeof p.subidas)[number], d: number, t: number): Vec2 => [s.origen[0] + d * s.d[0] - t * s.d[1], s.origen[1] + d * s.d[1] + t * s.d[0]];
  let k = 0;
  const camino: Vec2[] = [];
  p.subidas.forEach((s, j) => {
    for (let i = 1; i < s.tabicas - 1; i++) l.linea("huecos", [q(punto(s, i * e.huella, -e.ancho / 2)), q(punto(s, i * e.huella, e.ancho / 2))]);
    // El primero y el último peldaño del tramo, con su número
    for (const i of [0, s.tabicas - 2]) l.texto(String(k + i + 1), ...q(punto(s, (i + 0.5) * e.huella, -e.ancho / 2 + 0.14)), H.texto, { h: "centro", v: "medio" });
    k += s.tabicas;
    const sigue = p.subidas[j + 1];
    camino.push(punto(s, 0, 0), punto(s, s.largo + (sigue && e.forma !== "recta" ? p.meseta / 2 : 0), 0));
    if (sigue && e.forma === "U") camino.push([sigue.origen[0] - (sigue.d[0] * p.meseta) / 2, sigue.origen[1] - (sigue.d[1] * p.meseta) / 2]);
  });
  l.linea("simbolos", camino.map(q));
  const [ini, fin] = [q(camino[0]!), q(camino[camino.length - 1]!)];
  l.circulo("simbolos", ini[0], ini[1], 0.8);
  const d = p.subidas[p.subidas.length - 1]!.d;
  const ala = (s: number): [number, number] => [fin[0] - 3 * d[0] + s * d[1], fin[1] + 3 * d[1] + s * d[0]];
  l.linea("simbolos", [ala(1), fin, ala(-1)]);
  // Las medidas: a lo ancho, abajo; a lo largo, a la izquierda
  const cadena = (cs: number[], enX: boolean, por: number) => {
    const o = [...new Set(cs.map((c) => Math.round(c * 1000) / 1000))].sort((a, b) => a - b);
    for (let i = 1; i < o.length; i++) {
      const [a, b] = [o[i - 1]!, o[i]!];
      if (b - a < 0.02) continue;
      if (enX) l.cota(q([a, y0]), q([b, y0]), [IZQ, v0 + l.mm(y1 - y0) + por], metros(b - a));
      else l.cota(q([x0, a]), q([x0, b]), [IZQ - por, v0], metros(b - a));
    }
  };
  const bordes = (i: 0 | 1) => [...p.tramos.flat(), ...(p.rellano ?? [])].map((a) => a[i]);
  cadena(bordes(0), true, 5);
  cadena(bordes(1), false, 5);
  const abajo = v0 + l.mm(y1 - y0) + 10;
  const r = e.rellano;
  const apoya = !r ? null : r.apoyo === "murete" ? `El rellano apoya en un murete de ${cm(r.espesor)} cm` : r.apoyo === "muro" ? `El rellano apoya en ${r.muros.join(", ")}` : `El rellano apoya en una viga de ${cm(r.b)} × ${cm(r.h)} cm`;
  if (apoya) l.texto(apoya, 0, abajo, H.texto);
  return { ancho: Math.max(IZQ + l.mm(x1 - x0), apoya ? anchoTexto(apoya, H.texto) : 0), alto: l.mm(y1 - y0) + (apoya ? 13 : 9) };
}

/** Una sección con sus barras: las de abajo se rotulan por debajo y las de arriba, por encima de los peldaños. */
function dibujarCorte(l: Lienzo, x: EscaleraPlano, c: CorteEscalera, tabica: number, u0: number, v0: number): { ancho: number; alto: number } {
  const { e } = x;
  const todos = [...c.hormigon, ...c.barras.flatMap((b) => b.puntos)];
  const [x0, x1] = [Math.min(...todos.map((p) => p[0])), Math.max(...todos.map((p) => p[0]))];
  const [z0, z1] = [Math.min(...todos.map((p) => p[1])), Math.max(...todos.map((p) => p[1]))];
  // A la izquierda van los rótulos de arriba, y encima, los del rellano
  const rotulo = (b: BarraCorte) => `${b.n}Ø${b.diametro}c/${b.separacion / 10}`;
  const hueco = Math.max(...c.barras.map((b) => anchoTexto(rotulo(b), H.texto))) + 9;
  const arriba = 14;
  const q = (p: Vec2): [number, number] => [u0 + hueco + l.mm(p[0] - x0), v0 + arriba + l.mm(z1 - p[1])];
  l.texto(c.nombre, u0, v0, H.medidas, { negrita: true });
  l.linea("forjados", c.hormigon.map(q), true);
  // Lo que hay donde arranca y donde llega
  if (c.borde !== null) {
    // El forjado, a la izquierda y cortado
    const izq = x0 - 0.05;
    l.linea("forjados", [q([izq, 0]), q([0, 0])]);
    l.linea("forjados", [q([0, Math.min(...c.hormigon.filter((p) => p[0] === 0).map((p) => p[1]))]), q([0, -c.borde]), q([izq, -c.borde])]);
  } else if (c.arranca !== null) {
    const [a, b] = [q([-0.25, c.arranca]), q([c.hormigon[0]![0] + 0.2, c.arranca])];
    l.linea("forjados", [a, b]);
    l.rayado([[a, b, [b[0], b[1] + 2.5], [a[0], a[1] + 2.5]]]);
  }
  if (c.llega) l.linea("forjados", [q(c.llega), q([Math.max(x1, c.llega[0] + 0.3), c.llega[1]])]);
  const r = e.rellano;
  const cajas: [number, number, number, number][] = [];
  if (c.rellano && r) {
    const [xa, xb] = c.rellano;
    const ancho = r.apoyo === "murete" ? r.espesor : r.apoyo === "viga" ? r.b : 0;
    const deB = c.nombre.startsWith("Rellano");
    const xm = r.en === "arranque" ? (deB ? null : xa) : r.en === "fondo" ? (deB ? xa + ancho / 2 : xb - ancho / 2) : null;
    if (xm !== null && ancho > 0) {
      const [za, zc] = [bajoLosa(c, xm - ancho / 2), bajoLosa(c, xm + ancho / 2)];
      const zb = Math.min(za, zc);
      const largo = r.apoyo === "viga" ? r.h - e.canto : Math.min(0.5, Math.max(0.2, zb - z0));
      const [a, a2, b] = [q([xm - ancho / 2, za]), q([xm + ancho / 2, zc]), q([xm + ancho / 2, zb - largo])];
      l.linea(r.apoyo === "viga" ? "vigas" : "muros", [a, [a[0], b[1]]]);
      l.linea(r.apoyo === "viga" ? "vigas" : "muros", [a2, b]);
      if (r.apoyo === "viga") l.linea("vigas", [[a[0], b[1]], b]);
      else l.rotura(a[0], b[0], b[1]);
      cajas.push([a[0], a[1], b[0], b[1] + 1]);
    }
  }
  const libre = (k: [number, number, number, number]) => cajas.every((o) => k[0] > o[2] || k[2] < o[0] || k[1] > o[3] || k[3] < o[1]);
  l.marcar({ ...x.de, ruta: "reparto" } as OrigenPlano, () => {
    for (const p of c.puntos) l.punto(...q(p.p), p.diametro);
  });
  const h = c.hormigon.map(q);
  const dentro = (u: number, v: number) => h.reduce((s, a, i) => { const b = h[(i + 1) % h.length]!; return a[1] > v !== b[1] > v && u < a[0] + ((v - a[1]) * (b[0] - a[0])) / (b[1] - a[1]) ? !s : s; }, false);
  for (const b of c.barras) {
    const de = { ...x.de, ruta: b.origen } as OrigenPlano;
    const ps = b.puntos.map(q);
    l.marcar(de, () => l.linea("armadura", ps));
    // El rótulo, fuera del hormigón: desde el trozo más largo, en perpendicular
    const i = ps.slice(1).reduce((m, p, j) => (Math.hypot(p[0] - ps[j]![0], p[1] - ps[j]![1]) > Math.hypot(ps[m + 1]![0] - ps[m]![0], ps[m + 1]![1] - ps[m]![1]) ? j : m), 0);
    const [a, z] = [ps[i]!, ps[i + 1]!];
    const L = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1;
    const abajo = b.origen === "inferior";
    let n: [number, number] = [-(z[1] - a[1]) / L, (z[0] - a[0]) / L];
    if (n[1] > 0 !== abajo) n = [-n[0], -n[1]];
    const t = rotulo(b);
    const w = anchoTexto(t, H.texto);
    const sitios = [8, 12, 16, 20].flatMap((d) => [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8].map((k) => ({ d, k })));
    const puesto = sitios.map(({ d, k }) => {
      const pie: [number, number] = [a[0] + k * (z[0] - a[0]), a[1] + k * (z[1] - a[1])];
      const m: [number, number] = [pie[0] + d * n[0], pie[1] + d * n[1]];
      const caja: [number, number, number, number] = abajo ? [m[0] - R_MARCA - 0.4, m[1] - R_MARCA - 0.4, m[0] + R_MARCA + 1.6 + w, m[1] + R_MARCA + 0.4] : [m[0] - R_MARCA - 1.6 - w, m[1] - R_MARCA - 0.4, m[0] + R_MARCA + 0.4, m[1] + R_MARCA + 0.4];
      return { pie, m, caja };
    });
    const fuera = (k: [number, number, number, number]) => [0, 0.25, 0.5, 0.75, 1].every((s) => !dentro(k[0] + s * (k[2] - k[0]), k[1]) && !dentro(k[0] + s * (k[2] - k[0]), k[3]));
    const s = puesto.find((y) => libre(y.caja) && fuera(y.caja)) ?? puesto.find((y) => libre(y.caja)) ?? puesto[0]!;
    cajas.push(s.caja);
    l.marcar(de, () => {
      l.linea("simbolos", [s.pie, [s.m[0] - R_MARCA * n[0], s.m[1] - R_MARCA * n[1]]]);
      l.circulo("simbolos", s.m[0], s.m[1], R_MARCA);
      l.texto(String(b.marca), s.m[0], s.m[1], H.texto, { h: "centro", v: "medio", negrita: true });
      l.texto(t, abajo ? s.m[0] + R_MARCA + 1.2 : s.m[0] - R_MARCA - 1.2, s.m[1], H.texto, { h: abajo ? "izquierda" : "derecha", v: "medio" });
    });
  }
  // Las medidas, debajo y a la derecha
  const base = Math.max(v0 + arriba + l.mm(z1 - z0), ...cajas.map((k) => k[3])) + 5;
  const cadena: [number, number, string][] = [];
  const tramo = (xo: number, n: number) => cadena.push([xo, xo + (n - 1) * e.huella, `${n - 1} × ${cm(e.huella)} = ${metros((n - 1) * e.huella)}`]);
  const [n1, n2] = [e.tabicas[0]!, e.tabicas[1] ?? 0];
  if (c.arranca !== null) tramo(0, n1);
  if (c.rellano) cadena.push([c.rellano[0], c.rellano[1], metros(c.rellano[1] - c.rellano[0])]);
  if (c.llega && n2) tramo(c.llega[0] - (n2 - 1) * e.huella, n2);
  const pieZ = Math.min(...c.hormigon.map((p) => p[1]));
  for (const [a, b, t] of cadena) l.cota(q([a, pieZ]), q([b, pieZ]), [u0, base], t);
  const der = Math.max(u0 + hueco + l.mm(x1 - x0), ...cajas.map((k) => k[2])) + 6;
  const zs: [number, number, number][] = [];
  if (c.arranca !== null) zs.push([c.arranca, c.arranca + n1 * tabica, n1]);
  if (c.llega && n2) zs.push([c.llega[1] - n2 * tabica, c.llega[1], n2]);
  const xd = Math.max(...c.hormigon.map((p) => p[0]));
  for (const [a, b, n] of zs) l.cota(q([xd, a]), q([xd, b]), [der, v0], `${n} × ${cm(tabica)} = ${metros(b - a)}`);
  // El canto de la losa, en perpendicular, a un cuarto del primer tramo que se vea
  const m = tabica / e.huella;
  const g = Math.hypot(1, m);
  const xo = c.arranca !== null ? 0 : c.llega![0] - (n2 - 1) * e.huella;
  const zo = c.arranca !== null ? 0 : c.llega![1] - n2 * tabica;
  const xc = xo + 0.82 * ((c.arranca !== null ? n1 : n2) - 1) * e.huella;
  const [A, B]: [Vec2, Vec2] = [[xc, zo + m * (xc - xo)], [xc + (e.canto * m) / g, zo + m * (xc - xo) - e.canto / g]];
  const [pa, pb] = [q(A), q(B)];
  l.cota(pa, pb, pa, cm(e.canto), 1.8, true);
  return { ancho: der + 4 - u0, alto: base + 4 - v0 };
}
