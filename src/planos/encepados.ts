/**
 * Fase PL, PL4 (`docs/fem3d/planos.md` §13): el detalle de los encepados de micropilotes de los pilares
 * (su planta con los tirantes y su sección) y el de los corridos de los muros (su sección). Dónde van los
 * micropilotes, el contorno y los tirantes lo dicen las funciones de la comprobación.
 */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ObraProyecto } from "../agente/obra.ts";
import { DATOS_ARMADO } from "../comprobaciones/armado.ts";
import { encepadoCorridoCompleto, seccionCorrido, type EncepadoCorridoCompleto } from "../comprobaciones/armadoEncepadoCorrido.ts";
import { encepadoCompleto, posicionesMicropilotes, type BarrasEncepado, type EncepadoCompleto } from "../comprobaciones/armadoEncepados.ts";
import { plantaEncepado } from "../comprobaciones/comprobar/encepados.ts";
import { tirantesEncepado } from "../comprobaciones/dibujoEncepado.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { encepadosDibujo } from "../editor/encepados.ts";
import { dibujosCorridos } from "../editor/encepadosCorridos.ts";
import { geometriaZapata } from "../editor/zapatas.ts";
import type { OrigenPlano, Vec2 } from "./dibujo.ts";
import { claveEncepado } from "./estado.ts";
import { renglones } from "./formato.ts";
import { Lienzo } from "./lienzo.ts";
import { comoNumeros, type Detalle } from "./zapatas.ts";

const H = { titulo: 3.2, medidas: 2.2, texto: 1.8 } as const;
const metros = (x: number) => x.toFixed(2).replace(".", ",");
const mmACm = (x: number) => (x / 10).toFixed(1).replace(/\.0$/, "").replace(".", ",");
const cada = (b: BarrasEncepado) => `Ø${b.diametro}c/${mmACm(b.separacion)}`;

export interface EncepadoPlano {
  tipo: "encepado";
  ids: string[];
  e: EncepadoCompleto;
  pilar: { cx: number; cy: number; circular: boolean };
  /** En los ejes del pilar, m. */
  contorno: Vec2[];
  micropilotes: Vec2[];
  tirantes: Vec2[][];
  /** Grados; NaN, los de cada pilar. */
  giro: number;
  perforacion: number;
  recubrimiento: number;
  piezas: string[];
  de: Extract<OrigenPlano, { tipo: "armado" }>;
}

export interface EncepadoMuroPlano {
  tipo: "corrido";
  ids: string[];
  e: EncepadoCorridoCompleto;
  espesor: number;
  seccion: { filas: number[]; y0: number; y1: number; b: number };
  micropilotes: number;
  perforacion: number;
  recubrimiento: number;
  piezas: string[];
  de: Extract<OrigenPlano, { tipo: "armado" }>;
}

export function encepadosPlano(f: ModeloFisico, armado: ArmadoProyecto | undefined, obra: ObraProyecto | undefined): { encepados: (EncepadoPlano | EncepadoMuroPlano)[]; sin: string[] } {
  const enc = encepadosDibujo(armado, obra);
  const sin: string[] = [];
  if (!enc) return { encepados: [], sin };
  const recubrimiento = obra?.armado?.recubrimientoZapatas ?? DATOS_ARMADO.recubrimientoZapatas;
  const r = new Map<string, EncepadoPlano | EncepadoMuroPlano>();
  const poner = (clave: string, x: EncepadoPlano | EncepadoMuroPlano) => {
    const ya = r.get(clave);
    if (!ya) return void r.set(clave, x);
    ya.ids.push(...x.ids);
    ya.piezas.push(...x.piezas);
    ya.de = { ...ya.de, partes: [...ya.de.partes, ...x.de.partes] };
    if (ya.tipo === "encepado" && x.tipo === "encepado" && Math.abs(ya.giro - x.giro) > 1e-6) ya.giro = NaN;
  };
  for (const id of Object.keys(enc.encepados).sort(comoNumeros)) {
    const e = enc.encepados[id]!;
    const g = geometriaZapata(f, id);
    if (!g) continue;
    const geo = encepadoCompleto(e) ? { ...e, giro: e.giro ?? (0 as const) } : null;
    const c = geo && plantaEncepado(g, geo, enc.micropilote?.placa, enc.perforacion);
    if (!geo || !c) {
      sin.push(`encepado de ${id}`);
      continue;
    }
    const contorno = c.map((q): [number, number] => [q[0]!, q[1]!]);
    const micropilotes = posicionesMicropilotes(geo);
    const { fijas: _, ...medidas } = geo;
    poner(JSON.stringify([Object.entries(medidas).sort(([a], [b]) => (a < b ? -1 : 1)), g.cx, g.cy, g.circular]), { tipo: "encepado", ids: [id], e: geo, pilar: { cx: g.cx, cy: g.cy, circular: g.circular }, contorno, micropilotes, tirantes: tirantesEncepado(geo, micropilotes, contorno, enc.perforacion, recubrimiento), giro: g.giro, perforacion: enc.perforacion, recubrimiento, piezas: [claveEncepado(id)], de: { tipo: "armado", de: "encepados", partes: [{ pieza: id, clave: id }] } });
  }
  const dibujos = dibujosCorridos(f, enc);
  for (const id of Object.keys(enc.corridos ?? {}).sort(comoNumeros)) {
    const e = enc.corridos![id]!;
    const w = (f.muros ?? []).find((m) => m.id === id);
    const d = dibujos.get(id);
    if (!w) continue;
    if (!encepadoCorridoCompleto(e) || !d) {
      sin.push(`encepado de ${id}`);
      continue;
    }
    poner(`corrido ${id}`, { tipo: "corrido", ids: [id], e, espesor: w.espesor, seccion: seccionCorrido(w.espesor, e, enc.perforacion, enc.micropilote?.placa), micropilotes: d.micropilotes.length, perforacion: enc.perforacion, recubrimiento, piezas: [claveEncepado(id)], de: { tipo: "armado", de: "encepados", partes: [{ pieza: id, clave: `EC:${id}` }] } });
  }
  return { encepados: [...r.values()], sin };
}

const IZQ = 11;
/** Lo que se dibuja de un micropilote bajo su encepado, mm de papel. */
const BAJO = 9;

/** Los micropilotes de una sección, cortados. */
function micropilotesSeccion(l: Lienzo, us: readonly number[], v: number, ancho: number): void {
  for (const u of us) {
    for (const s of [-1, 1]) l.linea("cimentacion", [[u + (s * ancho) / 2, v], [u + (s * ancho) / 2, v + BAJO]]);
    l.linea("ejes", [[u, v - 1.5], [u, v + BAJO + 2]]);
    l.rotura(u - ancho / 2, u + ancho / 2, v + BAJO);
  }
}

export function detalleEncepado(x: EncepadoPlano, escala: number): Detalle {
  const l = new Lienzo(escala);
  const { e, contorno: c } = x;
  const [x0, x1, y0, y1] = [Math.min(...c.map((q) => q[0])), Math.max(...c.map((q) => q[0])), Math.min(...c.map((q) => q[1])), Math.max(...c.map((q) => q[1]))];
  const [X, Y, h] = [l.mm(x1 - x0), l.mm(y1 - y0), l.mm(e.h)];
  let v = 0;
  for (const t of renglones(`Encepado${x.ids.length > 1 ? "s" : ""} de ${x.ids.join(" = ")}`, H.titulo, Math.max(X + 14, 66), true)) {
    l.texto(t, 0, v, H.titulo, { negrita: true });
    v += H.titulo + 1.4;
  }
  l.texto(`${metros(x1 - x0)} × ${metros(y1 - y0)}, canto ${metros(e.h)} m. ${e.n} micropilotes`, 0, v, H.medidas);
  v += H.medidas + 3;
  // ─── La planta ───
  const V0 = v + Y;
  const p = (q: readonly number[]): [number, number] => [IZQ + l.mm(q[0]! - x0), V0 - l.mm(q[1]! - y0)];
  l.linea("forjados", c.map(p), true);
  const { cx, cy, circular } = x.pilar;
  const pilar = (circular ? Array.from({ length: 24 }, (_, i) => [(cx / 2) * Math.cos((i * Math.PI) / 12), (cx / 2) * Math.sin((i * Math.PI) / 12)]) : [[-cx / 2, -cy / 2], [cx / 2, -cy / 2], [cx / 2, cy / 2], [-cx / 2, cy / 2]]).map(p);
  l.linea("pilares", pilar, true);
  l.rayado([pilar]);
  for (const m of x.micropilotes) {
    const [u, w] = p(m);
    const r = l.mm(x.perforacion / 2000);
    l.circulo("cimentacion", u, w, r);
    l.linea("ejes", [[u - r - 1.2, w], [u + r + 1.2, w]]);
    l.linea("ejes", [[u, w - r - 1.2], [u, w + r + 1.2]]);
  }
  l.marcar(x.de, () => x.tirantes.forEach((b) => l.linea("armadura", b.map(p))));
  // Sus cotas: de borde a micropilote y entre ellos
  const cadena = (i: 0 | 1) => {
    const [a, b] = i ? [y0, y1] : [x0, x1];
    const cortes = [a, ...new Set(x.micropilotes.map((m) => Math.round(m[i] * 1000) / 1000)), b].sort((q, r) => q - r).filter((q, j, xs) => j === 0 || q - xs[j - 1]! > 5e-3);
    for (let j = 1; j < cortes.length; j++) {
      const [s, t] = [cortes[j - 1]!, cortes[j]!];
      if (i) l.cota(p([x0, s]), p([x0, t]), [IZQ - 4.4, V0], metros(t - s));
      else l.cota(p([s, y0]), p([t, y0]), [IZQ, V0 + 4.4], metros(t - s));
    }
  };
  cadena(0);
  cadena(1);
  // ─── La sección, según x ───
  const S0 = V0 + 4.4 + 5 + 9;
  l.rect("forjados", IZQ, S0, X, h);
  const [u0, u1] = [p([-cx / 2, 0])[0], p([cx / 2, 0])[0]];
  for (const u of [u0, u1]) l.linea("pilares", [[u, S0], [u, S0 - 9]]);
  l.rotura(u0, u1, S0 - 9);
  const us = [...new Set(x.micropilotes.map((m) => Math.round(m[0] * 1000)))].map((q) => p([q / 1000, 0])[0]);
  micropilotesSeccion(l, us, S0 + h, l.mm(x.perforacion / 1000));
  const rec = Math.max(l.mm(x.recubrimiento / 1000), 1);
  const [a, b] = [IZQ + rec, IZQ + X - rec];
  l.marcar(x.de, () => {
    const paso = Math.max(l.mm(e.cercos.separacion / 1000), 1.2);
    for (let u = a + 0.8; u <= b - 0.5; u += paso) l.linea("cercos", [[u, S0 + rec], [u, S0 + h - rec]]);
    const sube = Math.min(0.35 * h, 9);
    l.linea("armadura", [[a, S0 + h - rec - sube], [a, S0 + h - rec], [b, S0 + h - rec], [b, S0 + h - rec - sube]]);
    if (e.superior.n > 0) l.linea("armadura", [[a, S0 + rec], [b, S0 + rec]]);
  });
  l.cota([IZQ, S0], [IZQ, S0 + h], [IZQ - 4.4, S0], metros(e.h));
  let y = S0 + h + BAJO + 3.4;
  const banda = e.n === 2 ? "" : " por banda";
  l.marcar(x.de, () => {
    for (const t of [
      `Tirantes: ${e.inferior.nx}Ø${e.inferior.diametro}${e.inferior.ny !== undefined && e.inferior.ny !== e.inferior.nx ? ` según x y ${e.inferior.ny}Ø${e.inferior.diametro} según y,` : ""}${banda}`,
      ...(e.superior.n > 0 ? [`Superior: ${e.superior.n}Ø${e.superior.diametro}${banda}`] : []),
      `Cercos: c${cada(e.cercos)}${e.cercos.ramas && e.cercos.ramas !== 2 ? ` de ${e.cercos.ramas} ramas` : ""}${banda}`,
      `Caras laterales: ${cada(e.caras)}`,
      `Malla de arriba y de abajo: ${cada(e.malla)}`,
    ]) {
      l.texto(t, IZQ, y, H.texto);
      y += 2.9;
    }
  });
  if (Number.isNaN(x.giro)) l.texto("Cada uno, girado con su pilar", IZQ, y, H.texto);
  else if (Math.abs(x.giro % 180) > 0.01) l.texto(`Girado ${x.giro.toFixed(1).replace(/\.0$/, "").replace(".", ",")}° en la planta`, IZQ, y, H.texto);
  return l.dibujo(`encepado-${x.ids[0]}`);
}

export function detalleEncepadoMuro(x: EncepadoMuroPlano, escala: number): Detalle {
  const l = new Lienzo(escala);
  const { e, seccion: s } = x;
  const [W, h] = [l.mm(s.b), l.mm(e.h)];
  l.texto(`Encepado del muro ${x.ids[0]}`, 0, 0, H.titulo, { negrita: true });
  l.texto(`Ancho ${metros(s.b)}, canto ${metros(e.h)} m. ${x.micropilotes} micropilotes`, 0, H.titulo + 1.4, H.medidas);
  const S0 = H.titulo + H.medidas + 4.4 + 12;
  const U = (y: number) => IZQ + l.mm(y - s.y0);
  l.rect("forjados", IZQ, S0, W, h);
  const [m0, m1] = [U(-x.espesor / 2), U(x.espesor / 2)];
  for (const u of [m0, m1]) l.linea("muros", [[u, S0], [u, S0 - 12]]);
  l.rotura(m0, m1, S0 - 12);
  micropilotesSeccion(l, s.filas.map(U), S0 + h, l.mm(x.perforacion / 1000));
  const rec = Math.max(l.mm(x.recubrimiento / 1000), 1);
  const [a, b] = [IZQ + rec, IZQ + W - rec];
  l.marcar(x.de, () => {
    l.rect("cercos", a, S0 + rec, b - a, h - 2 * rec);
    const fila = (q: { diametro: number; n: number }, v: number) => {
      for (let i = 0; i < q.n; i++) l.punto(a + 0.8 + ((b - a - 1.6) * i) / Math.max(1, q.n - 1), v, q.diametro);
    };
    fila(e.inferior, S0 + h - rec - 0.8);
    fila(e.superior, S0 + rec + 0.8);
    for (let z = rec + l.mm(e.caras.separacion / 1000); z < h - rec - 1.5; z += Math.max(l.mm(e.caras.separacion / 1000), 1)) for (const u of [a + 0.8, b - 0.8]) l.punto(u, S0 + z, e.caras.diametro);
  });
  const cortes = [s.y0, ...s.filas, s.y1].sort((p, q) => p - q);
  for (let i = 1; i < cortes.length; i++) if (cortes[i]! - cortes[i - 1]! > 5e-3) l.cota([U(cortes[i - 1]!), S0 + h + BAJO], [U(cortes[i]!), S0 + h + BAJO], [IZQ, S0 + h + BAJO + 5], metros(cortes[i]! - cortes[i - 1]!), H.texto, true);
  l.cota([IZQ, S0], [IZQ, S0 + h], [IZQ - 4.4, S0], metros(e.h));
  let y = S0 + h + BAJO + 7.6;
  l.marcar(x.de, () => {
    for (const t of [
      `${e.filas === 1 ? "Una fila" : e.filas === 2 ? "Dos filas" : "Al tresbolillo"}, cada ${metros(e.separacion)} m como mucho`,
      `Inferior: ${e.inferior.n}Ø${e.inferior.diametro}. Superior: ${e.superior.n}Ø${e.superior.diametro}`,
      `Cercos: c${cada(e.cercos)}${e.cercos.ramas && e.cercos.ramas !== 2 ? ` de ${e.cercos.ramas} ramas` : ""}`,
      `Caras laterales: ${cada(e.caras)}`,
      ...(e.transversal ? [`Sobre cada micropilote, a través: ${e.transversal.n}Ø${e.transversal.diametro}${e.transversal.superior ? ` abajo y ${e.transversal.superior}Ø${e.transversal.diametro} arriba` : ""}`] : []),
    ]) {
      l.texto(t, IZQ, y, H.texto);
      y += 2.9;
    }
  });
  return l.dibujo(`encepado-${x.ids[0]}`);
}
