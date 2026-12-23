/**
 * Fase PL: una lámina como SVG, para verla en la app. Sale de `enPapel`, como el PDF: las mismas
 * líneas y los mismos textos, en mm. Las líneas de una capa van en un solo trazo, así que una planta
 * de miles de casetones son unas pocas etiquetas.
 */
import { cuerpo, defCapa, enPapel, TRAZOS, type Capa, type GrupoPapel, type Lamina, type Vec2 } from "./dibujo.ts";

const n = (x: number) => String(Math.round(x * 1000) / 1000);
const escapar = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function svgLamina(l: Lamina): string {
  const y = (v: number) => l.alto - v;
  const d = (ps: readonly Vec2[], cerrada?: boolean) => `M${ps.map((p) => `${n(p[0])} ${n(y(p[1]))}`).join("L")}${cerrada ? "Z" : ""}`;
  const color = (c: Capa) => {
    const g = Math.round((defCapa(c).gris ?? 0) * 255);
    return `rgb(${g},${g},${g})`;
  };
  const cuerpoGrupo = (g: GrupoPapel): string => {
    const trazos = new Map<Capa, string[]>();
    const rellenos: string[] = [];
    const textos: string[] = [];
    const trazo = (c: Capa, t: string) => trazos.get(c)?.push(t) ?? trazos.set(c, [t]);
    for (const p of g.primitivas) {
      if (p.tipo === "linea") trazo(p.capa, d(p.puntos, p.cerrada));
      else if (p.tipo === "circulo") trazo(p.capa, `M${n(p.c[0] - p.r)} ${n(y(p.c[1]))}a${n(p.r)} ${n(p.r)} 0 1 0 ${n(2 * p.r)} 0a${n(p.r)} ${n(p.r)} 0 1 0 ${n(-2 * p.r)} 0Z`);
      else if (p.tipo === "relleno") rellenos.push(`<path d="${p.anillos.map((a) => d(a, true)).join("")}" fill="${color(p.capa)}" fill-rule="evenodd"/>`);
      else {
        const dy = p.anclaV === "medio" ? p.h / 2 : p.anclaV === "arriba" ? p.h : 0;
        const giro = p.giro ? ` rotate(${n(-p.giro)})` : "";
        const ancla = p.anclaH === "centro" ? ' text-anchor="middle"' : p.anclaH === "derecha" ? ' text-anchor="end"' : "";
        textos.push(`<text transform="translate(${n(p.p[0])} ${n(y(p.p[1]))})${giro}"${dy ? ` y="${n(dy)}"` : ""} font-size="${n(cuerpo(p.h))}"${ancla}${p.negrita ? ' font-weight="700"' : ""} fill="${color(p.capa)}">${escapar(p.texto)}</text>`);
      }
    }
    const lineas = [...trazos].map(([c, t]) => {
      const x = defCapa(c);
      return `<path d="${t.join("")}" stroke="${color(c)}" stroke-width="${x.pluma}"${x.linea ? ` stroke-dasharray="${TRAZOS[x.linea].join(" ")}"` : ""}/>`;
    });
    return `${rellenos.join("")}${lineas.join("")}${textos.join("")}`;
  };
  const defs: string[] = [];
  const grupos = enPapel(l).map((g, i) => {
    if (!g.recorte) return `<g>${cuerpoGrupo(g)}</g>`;
    const [x, y0, w, h] = g.recorte;
    const id = `r-${l.id.replace(/[^\w-]/g, "_")}-${i}`;
    defs.push(`<clipPath id="${id}"><rect x="${n(x)}" y="${n(y(y0 + h))}" width="${n(w)}" height="${n(h)}"/></clipPath>`);
    return `<g clip-path="url(#${id})">${cuerpoGrupo(g)}</g>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${l.ancho} ${l.alto}" font-family="Arimo, Arial, 'Liberation Sans', sans-serif" fill="none" stroke-linecap="round" stroke-linejoin="round"><defs>${defs.join("")}</defs><rect width="${l.ancho}" height="${l.alto}" fill="#fff"/>${grupos.join("")}</svg>`;
}
