/**
 * Lo común a los ejemplos de la app (`scripts/ejemplos-app.ts`): cada obra se escribe con las piezas en
 * planta y lo demás (escaleras con su hueco, zunchos, ábacos, faldones, fachadas, zapatas, vigas de
 * cimentación) lo ponen las mismas operaciones que las herramientas de la app, así que lo que se ve es lo
 * que saldría dibujándolo.
 */
import type { Proyecto } from "../../src/agente/proyecto.ts";
import type { Escalera, Vec2 } from "../../src/compilador/fisico.ts";
import { operacionAbacos, proponerAbacosLuces } from "../../src/editor/abacos.ts";
import { crearEscalera, datosEscalera, situarEscalera, type PlantillaEscalera } from "../../src/editor/escaleras.ts";
import { crearFachadas, proponerFachadas } from "../../src/editor/fachadas.ts";
import { crearFaldones, proponerFaldones } from "../../src/editor/faldones.ts";
import { aplicar, type Operacion } from "../../src/editor/operaciones.ts";
import { operacionVigasBorde, proponerVigasBorde } from "../../src/editor/vigasBorde.ts";
import { vigaCimentacionNueva } from "../../src/editor/vigasCimentacion.ts";
import { CATALOGO_ACERO, esSerieI } from "../../src/secciones/catalogoAcero.ts";

// biome-ignore lint: el proyecto se escribe como JSON
export type J = any;

/** Lo común a las armaduras y al terreno de los ejemplos (de ejemplo, no de un estudio). */
export const ARMADO_OBRA = { fyk: 500, recubrimiento: 30, exposicion: "XC2", flechaActiva: 400, recubrimientoZapatas: 50, recubrimientoTierras: 40 };
export const TERRENO = { tensionAdmisible: 200, pesoEspecifico: 18, rozamiento: 0.5, tierras: 0.5 };

export const ARTICULADA = [false, false, false, false, true, true];
/** Los dos extremos articulados; uno, además, suelto a torsión para que la pieza no gire sobre sí misma. */
export const BIARTICULADA = { inicio: ARTICULADA, fin: [false, false, false, true, true, true] };

export const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

export function hacer(p: J, op: Operacion | null | undefined, que: string): J {
  if (!op) return p;
  const a = aplicar(p as Proyecto, op);
  if (!a.ok) throw new Error(`${que}: ${a.errores.map((x) => x.mensaje).join(" ")}`);
  return a.proyecto;
}

/** «Con zunchos» de la herramienta Forjado: una viga de 30 (o de `b`) por el canto en cada borde libre. */
export function zunchos(p: J, b = 0.3, losas?: readonly string[]): J {
  for (const l of [...(p.modelo.losas ?? [])]) {
    if (l.cimentacion || (losas && !losas.includes(l.id))) continue;
    const pr = proponerVigasBorde(p.modelo, l.id, b, l.espesor);
    if ("error" in pr) {
      // Todo su borde lleva ya viga o muro
      if (pr.cerrada) continue;
      throw new Error(`zunchos de ${l.id}: ${pr.error}`);
    }
    p = hacer(p, operacionVigasBorde(p.modelo, pr), l.id);
  }
  return p;
}

/** «Con ábacos»: los de cada pilar que llega a los reticulares, según las luces de sus lados. */
export function abacos(p: J, losas?: readonly string[]): J {
  for (const l of [...(p.modelo.losas ?? [])]) {
    if (!l.reticular || (losas && !losas.includes(l.id))) continue;
    const pr = proponerAbacosLuces(p.modelo, l.id);
    if ("error" in pr) throw new Error(`${l.id}: ${pr.error}`);
    p = hacer(p, operacionAbacos(p.modelo, pr), l.id);
  }
  return p;
}

/** La herramienta Escalera: la esquina del primer peldaño, hacia dónde sube y a qué lado queda; con su hueco y sus vigas. */
export function escalera(p: J, planta: string, clics: readonly [Vec2, Vec2, Vec2], t: PlantillaEscalera, mas: Partial<Escalera> = {}): J {
  const d = datosEscalera(p.modelo, planta, t, p.obra);
  if ("error" in d) throw new Error(`escalera: ${d.error}`);
  const e = situarEscalera(d.e, ...clics);
  if (!e) throw new Error("escalera: los dos primeros puntos coinciden");
  const r = crearEscalera(p.modelo, { ...e, ...mas }, t, d.materiales);
  for (const a of r.avisos) console.log(`  ${r.id}: ${a}`);
  return hacer(p, r.operacion, r.id);
}

/** «Cubierta ligera»: los faldones y las fachadas que el programa ve en las barras. */
export function cubierta(p: J, conFachadas = true): J {
  const fs = proponerFaldones(p.modelo);
  for (const f of fs) if (f.problema) throw new Error(`faldón: ${f.problema}`);
  if (fs.length) p = hacer(p, crearFaldones(p.modelo, fs).operacion, "faldones");
  if (!conFachadas) return p;
  const xs = proponerFachadas(p.modelo);
  if (xs.length) p = hacer(p, crearFachadas(p.modelo, xs).operacion, "fachadas");
  return p;
}

/** «Viga de cimentación»: un clic en cada pilar; centradora si a una zapata de lindero le falta. */
export function vigasCimentacion(p: J, pares: readonly (readonly [string, string])[]): J {
  for (const [a, b] of pares) {
    const r = vigaCimentacionNueva(p.modelo, p.armado, a, b);
    if (!r.ok) throw new Error(`${a}–${b}: ${r.mensaje}`);
    p = hacer(p, r.operacion, `${a}–${b}`);
  }
  return p;
}

/** Una sección de acero del catálogo por su nombre («HEB200», «CHS114.3x5»). */
export function perfil(id: string, material = "S275"): J {
  const e = CATALOGO_ACERO.find((x) => x.id === id);
  if (!e) throw new Error(`${id} no está en el catálogo`);
  return esSerieI(e.serie) ? { id, material, forma: "I", perfil: e.perfil } : { id, material, forma: "perfil", serie: e.serie, perfil: e.perfil };
}

export const rectangular = (id: string, material: string, b: number, h: number): J => ({ id, material, forma: "rectangular", b, h });

/** Los casos de siempre: el peso propio (sólo del programa), las cargas muertas y los que se pidan. */
export const casos = (...mas: J[]): J[] => [
  { id: "G", nombre: "Peso propio", pesoPropio: true, accion: { tipo: "G" } },
  { id: "CM", nombre: "Cargas muertas", accion: { tipo: "G" } },
  ...mas,
];
export const caso = (id: string, nombre: string, tipo: string, psi: string): J => ({ id, nombre, accion: { tipo, psi } });

/** Superficie sobre un forjado entero: `de` es `{ losa }`, `{ pano }` o `{ faldon }`. */
export const superficie = (caso_: string, planta: string, de: J, q: number, mas: J = {}): J => {
  const f = de.losa ?? de.pano ?? de.faldon;
  return { tipo: "superficie", id: `${caso_}-${f}`, caso: caso_, planta, ...de, q: [0, 0, -q], ...mas };
};
export const enViga = (caso_: string, viga: string, q: number, mas: J = {}): J => ({ tipo: "viga", id: `${caso_}-${viga}`, caso: caso_, viga, ejes: "global", q: [0, 0, -q], ...mas });

/** Ejes de replanteo por sus coordenadas: letras según Y (cada x) y números según X (cada y). */
export function ejes(xs: readonly number[], ys: readonly number[], vuelo = 1.5): J[] {
  const [x0, x1, y0, y1] = [Math.min(...xs) - vuelo, Math.max(...xs) + vuelo, Math.min(...ys) - vuelo, Math.max(...ys) + vuelo];
  return [
    ...xs.map((x, i) => ({ id: String.fromCharCode(65 + i), desde: [x, y0], hasta: [x, y1] })),
    ...ys.map((y, i) => ({ id: String(i + 1), desde: [x0, y], hasta: [x1, y] })),
  ];
}
