/**
 * Un armado cualquiera para todas las piezas de un modelo: para probar lo que se dibuja (planos, 3D), que
 * no depende de que cumpla.
 */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { Proyecto } from "../agente/proyecto.ts";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import { cotasPlantas } from "../compilador/cotas.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { porticosDe } from "../comprobaciones/porticos.ts";
import { geometriaZapata } from "../editor/zapatas.ts";

/** Las consultas de un modelo compilado, sin sus resultados: la geometría no los necesita. */
export const consultasDePrueba = (m: ModeloFisico, opciones?: Proyecto["opciones"]) => {
  const c = compilar(m, opciones);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
  return new Consultas(m, c, new Array(c.modelo.casos.length) as never, opciones ?? {});
};
const b = (diametro: number, separacion: number) => ({ diametro, separacion });

/** Un armado para todos los pilares, los muros y su cimentación: lo que se dibuja no depende de que cumpla. */
export function armadoDePrueba(f: ModeloFisico): ArmadoProyecto {
  const plantas = f.plantas.map((p) => p.id);
  const cotas = cotasPlantas(f.plantas);
  const hormigon = (s: string) => {
    const x = f.secciones.find((y) => y.id === s);
    return x && x.forma === "rectangular" && f.materiales.find((m) => m.id === x.material)?.tipo === "hormigon";
  };
  const pilares: Record<string, object> = {};
  for (const p of f.pilares ?? []) if (hormigon(p.seccion)) pilares[p.id] = Object.fromEntries(plantas.slice(plantas.indexOf(p.hasta), plantas.indexOf(p.desde)).map((c, i) => [c, { esquinas: 16, caraB: { n: 1 + (i % 2), diametro: 12 }, caraH: { n: 1, diametro: 12 }, cercos: b(8, 150), ...(i ? { cercosPie: b(8, 100) } : {}) }]));
  const muros: Record<string, object> = {};
  for (const w of f.muros ?? []) {
    const z = cotas[plantas.indexOf(w.desde)]!;
    muros[w.id] = {
      vertical: { izquierda: b(10, 200), derecha: b(12, 200) },
      horizontal: { izquierda: b(10, 150), derecha: b(10, 200) },
      refuerzos: [{ direccion: "vertical", cara: "izquierda", s: [0, 1], z: [z, z + 1.2], barras: b(12, 200) }, { direccion: "vertical", cara: "derecha", s: [0.2, 1.2], z: [z + 0.4, z + 1.5], barras: b(16, 200) }],
      horquillas: { diametro: 6, porM2: 4 },
      dinteles: Object.fromEntries((w.huecos ?? []).map((_, i) => [`${w.id}:H${i + 1}`, { inferior: { n: 2, diametro: 16 }, superior: { n: 2, diametro: 12 }, cercos: b(8, 150) }])),
    };
  }
  const ultima = plantas[plantas.length - 1]!;
  const enMuro = (x: number, y: number) => (f.muros ?? []).some((w) => w.puntos.slice(1).some((q, i) => {
    const a = w.puntos[i]!;
    const [dx, dy] = [q[0]! - a[0]!, q[1]! - a[1]!];
    const t = Math.min(1, Math.max(0, ((x - a[0]!) * dx + (y - a[1]!) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - a[0]! - t * dx, y - a[1]! - t * dy) < 0.5;
  }));
  const zapatas = Object.fromEntries((f.pilares ?? []).filter((p) => p.desde === ultima && geometriaZapata(f, p.id) && !enMuro(p.x, p.y)).map((p, i) => [p.id, { B: 2 + 0.25 * (i % 3), L: 2, h: 0.5, inferior: { x: b(16, 200), y: b(16, 225) } }]));
  const zapatasCorridas = Object.fromEntries((f.muros ?? []).map((w) => [w.id, { vueloIzquierda: 0.6, vueloDerecha: 0.4, h: 0.5, inferior: { transversal: b(12, 200), longitudinal: b(12, 250) } }]));
  return { pilares, muros, zapatas, zapatasCorridas } as unknown as ArmadoProyecto;
}

/** El mismo, también con las vigas y las losas: las consultas dicen cuántos vanos tiene cada viga. */
export function armadoEnteroDePrueba(f: ModeloFisico, q: Consultas): ArmadoProyecto {
  const vigas: Record<string, object[]> = {};
  for (const p of porticosDe(q))
    for (const v of p.vanos) {
      if (!v.geometria) continue;
      (vigas[v.viga] ??= [])[v.vano] = { inferior: { n: 3, diametro: 16 }, superior: { n: 2, diametro: 12 }, refuerzoInicio: { n: 2, diametro: 16 }, refuerzoFin: { n: 1, diametro: 16 }, refuerzoInferior: { n: 1, diametro: 12 }, cercos: { diametro: 8, separacion: 200, ramas: 3 }, cercosInicio: { diametro: 8, separacion: 100 } };
    }
  const forjados = Object.fromEntries((f.losas ?? []).map((l) => {
    const de = l.reticular ? { n: 1, diametro: 12 } : b(10, 200);
    const c = l.contorno.reduce((t, p) => [t[0] + p[0]! / l.contorno.length, t[1] + p[1]! / l.contorno.length] as [number, number], [0, 0] as [number, number]);
    const g = ((l.eje1 ?? 0) * Math.PI) / 180;
    const [x, y] = [c[0] * Math.cos(g) + c[1] * Math.sin(g), -c[0] * Math.sin(g) + c[1] * Math.cos(g)];
    const zona = (armadura: string) => ({ armadura, s: armadura[0] === "x" ? [x - 2, x + 2] : [y - 2, y + 2], t: armadura[0] === "x" ? [y - 1, y + 1] : [x - 1, x + 1], barras: l.reticular ? { n: 1, diametro: 16 } : b(12, 200), ...(l.reticular ? { en: "nervios" } : {}) });
    return [l.id, { base: { "x-inf": de, "x-sup": de, "y-inf": de, "y-sup": de }, refuerzos: [zona("x-inf"), zona("y-sup")] }];
  }));
  return { ...armadoDePrueba(f), vigas, forjados } as unknown as ArmadoProyecto;
}
