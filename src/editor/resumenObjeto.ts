/**
 * Lo que define a un objeto, en una línea, para la cabecera de su ficha (interfaz v5, §3.1): «P40x40 ·
 * HA-30 · de PB a CUB (6,20 m)». Sale del modelo, sin calcular nada.
 */
import { cotasPlantas } from "../compilador/cotas.ts";
import { esFabrica, textoFabrica } from "../compilador/fabrica.ts";
import { nombreChapa } from "../compilador/vigueta.ts";
import { geometriaFachada } from "../compilador/fachadas.ts";
import { pisosEscalera } from "../compilador/plantaEscalera.ts";
import { geometriaFaldon } from "../compilador/faldones.ts";
import type { ApoyoFisico, ApoyoLineal, Barra, CargaFisica, Escalera, Fachada, Faldon, Losa, ModeloFisico, Muro, PanoUnidireccional, Pilar, Vec2, Viga } from "../compilador/fisico.ts";
import type { NombreTabla } from "./tablas.ts";

const num = (v: number, d = 2) => (d ? v.toFixed(d).replace(/\.?0+$/, "") : v.toFixed(0)).replace(".", ",");
const fijo = (v: number) => v.toFixed(2).replace(".", ",");
const largo = (ps: readonly Vec2[]) => ps.slice(1).reduce((L, p, i) => L + Math.hypot(p[0] - ps[i]![0], p[1] - ps[i]![1]), 0);
const area = (ps: readonly Vec2[]) => Math.abs(ps.reduce((a, p, i) => { const q = ps[(i + 1) % ps.length]!; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
const tramos = (n: number) => (n > 1 ? ` en ${n} tramos` : "");

/** Lo que sujeta un apoyo, en palabras. */
export function textoCoartados(c: readonly boolean[]): string {
  const t = c.map((x) => (x ? "1" : "0")).join("");
  const conocido: Record<string, string> = { "111111": "empotrado", "111000": "articulado", "001000": "sólo vertical", "000000": "no sujeta nada" };
  if (conocido[t]) return conocido[t];
  const ejes = ["X", "Y", "Z"];
  const [des, gir] = [ejes.filter((_, i) => c[i]), ejes.filter((_, i) => c[i + 3])];
  return [des.length && `sujeta ${des.join(", ")}`, gir.length && `no gira en ${gir.join(", ")}`].filter(Boolean).join("; ");
}

export function resumenObjeto(m: ModeloFisico, tabla: NombreTabla, o: { id: string }): string | null {
  const seccion = (id: string) => {
    const s = m.secciones.find((x) => x.id === id);
    return s ? `${id} · ${s.material}` : id;
  };
  const cotas = cotasPlantas(m.plantas);
  const cota = (id: string) => cotas[m.plantas.findIndex((p) => p.id === id)] ?? null;
  const entre = (a: string, b: string) => {
    const [za, zb] = [cota(a), cota(b)];
    return `de ${a} a ${b}${za !== null && zb !== null ? ` (${fijo(zb - za)} m)` : ""}`;
  };
  const texto = (() => {
  switch (tabla) {
    case "pilares": {
      const p = o as unknown as Pilar;
      return `${seccion(p.seccion)} · ${entre(p.desde, p.hasta)}`;
    }
    case "vigas": {
      const v = o as unknown as Viga;
      return `${seccion(v.seccion)} · ${fijo(largo(v.puntos))} m${tramos(v.puntos.length - 1)} · en ${v.planta}`;
    }
    case "barras": {
      const b = o as unknown as Barra;
      const altura = (dz: number | undefined) => (dz ? ` ${dz > 0 ? "+" : "−"}${fijo(Math.abs(dz))}` : "");
      const [za, zb] = [cota(b.inicio.planta), cota(b.fin.planta)];
      const L = za !== null && zb !== null ? ` · ${fijo(Math.hypot(b.fin.x - b.inicio.x, b.fin.y - b.inicio.y, zb + (b.fin.dz ?? 0) - za - (b.inicio.dz ?? 0)))} m` : "";
      return `${seccion(b.seccion)}${L} · de ${b.inicio.planta}${altura(b.inicio.dz)} a ${b.fin.planta}${altura(b.fin.dz)}`;
    }
    case "muros":
    case "murosFabrica": {
      const w = o as unknown as Muro;
      const mat = m.materiales.find((x) => x.id === w.material);
      return `${num(w.espesor * 100, 1)} cm · ${esFabrica(mat) ? textoFabrica(mat) : w.material} · ${fijo(largo(w.puntos))} m${tramos(w.puntos.length - 1)} · ${entre(w.desde, w.hasta)}`;
    }
    case "forjados": {
      const f = o as unknown as Partial<Losa> & Partial<PanoUnidireccional> & { planta: string; contorno: Vec2[] };
      const a = area(f.contorno) - (f.huecos ?? []).reduce((s, h) => s + area(h as Vec2[]), 0);
      const que = f.espesor !== undefined ? `canto ${num(f.espesor * 100, 1)} cm · ${f.material}` : f.chapa ? `chapa ${nombreChapa(f.chapa)} · ${f.chapa.material}` : f.vigueta ? `viguetas de ${num(f.vigueta.bovedilla * 100, 1)}+${num(f.vigueta.capa * 100, 1)} cada ${num((f.intereje ?? 0) * 100, 1)} cm · ${f.vigueta.material}` : f.seccion ? seccion(f.seccion) : "";
      return [que, `${num(a, 1)} m²`, `en ${f.planta}`].filter(Boolean).join(" · ");
    }
    case "escaleras": {
      const e = o as unknown as Escalera;
      const nt = e.tabicas.reduce((a, b) => a + b, 0);
      // «18 tabicas de 16,7» o, con plantas distintas, «24 tabicas de 16,7 y 18 de 17»
      const pisos = [...new Set(pisosEscalera(m, e).map((x) => { const n = x.e.tabicas.reduce((a, b) => a + b, 0); return `${n}|${num((100 * (x.z1 - x.z0)) / n, 1)}`; }))].map((x) => x.split("|"));
      const iguales = new Set(pisos.map((x) => x[0])).size < 2;
      const tabicas = iguales ? `${pisos[0]?.[0] ?? nt} tabicas${pisos.length ? ` de ${pisos.map((x) => x[1]).join(" y ")}` : ""}` : pisos.map((x, i) => `${x[0]}${i ? "" : " tabicas"} de ${x[1]}`).join(" y ");
      const forma = { recta: "Recta", L: "En L", U: "De ida y vuelta", C: "En C" }[e.forma];
      const ligera = e.peso === undefined ? "" : m.materiales.find((x) => x.id === e.material)?.tipo === "acero" ? " metálica" : " de madera";
      return `${forma}${ligera} · ${tabicas} y huella de ${num(e.huella * 100, 1)} cm · ${num(e.ancho)} m de ancho · ${entre(e.desde, e.hasta)}`;
    }
    case "faldones": {
      const f = o as unknown as Faldon;
      const g = geometriaFaldon(m, f);
      return g.ok ? `${f.abierta ? "Porche · " : ""}${num(g.valor.pendiente, 1)}° (${num(Math.tan((g.valor.pendiente * Math.PI) / 180) * 100, 0)} %) · ${num(g.valor.areaReal, 1)} m² · en ${f.planta}` : `En ${f.planta}`;
    }
    case "fachadas": {
      const f = o as unknown as Fachada;
      const g = geometriaFachada(m, f);
      const donde = f.desde === f.planta ? `sobre ${f.planta}` : `de ${f.desde} a ${f.planta}`;
      return g.ok ? `${num(g.valor.L)} m · ${num(g.valor.pared.area, 1)} m² · ${donde}${f.huecos ? ` · ${num(f.huecos, 1)} m² de huecos` : ""}` : donde.replace(/^./, (c) => c.toUpperCase());
    }
    case "apoyos": {
      const a = o as unknown as ApoyoFisico;
      return `${textoCoartados(a.coartados)} · en ${a.planta}`.replace(/^./, (c) => c.toUpperCase());
    }
    case "apoyosLineales": {
      const a = o as unknown as ApoyoLineal;
      return `${textoCoartados(a.coartados)} · ${fijo(largo(a.puntos))} m${tramos(a.puntos.length - 1)} · en ${a.planta}`.replace(/^./, (c) => c.toUpperCase());
    }
    case "cargas": {
      const c = o as unknown as CargaFisica;
      const caso = m.casos.find((x) => x.id === c.caso);
      return `En el caso ${c.caso}${caso?.nombre ? ` · ${caso.nombre}` : ""}`;
    }
    default:
      return null;
  }
  })();
  // El número y su unidad no se separan al partir la línea
  return texto && texto.replace(/(\d) (m²|cm|m)(?![\p{L}])/gu, "$1\u00a0$2");
}
