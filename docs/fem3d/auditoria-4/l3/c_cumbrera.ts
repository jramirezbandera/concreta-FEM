/**
 * L3, pregunta «la cumbrera»: una franja acaba donde acaba su losa. ¿Hay estación en el borde que dos
 * faldones comparten? Se mide el momento de la franja más cercano a la cumbrera frente al corte directo
 * del motor por la recta de la cumbrera (fuerzas nodales de las láminas del faldón A, exacto) y, con un
 * apoyo lineal bajo la cumbrera, frente a la viga continua de dos vanos (−w·L²/8).
 *
 * Cubierta a dos aguas en flexión cilíndrica: A (x de 0 a 6) y B (de 6 a 12), de 4 m de ancho, apoyada
 * en sus aleros (apoyos lineales, sólo uno sujeta ux) y, bajo la cumbrera, en: un apoyo lineal (uz), un
 * muro, una viga de acero (sin ancho, por su eje) sobre dos pilares, una viga de hormigón (LV, con su
 * ancho) o nada.
 */
import type { ModeloFisico } from "../../../../src/compilador/fisico.ts";
import { Cortes } from "../../../../src/motor/cortes.ts";
import { nucleo, resolver, tabla } from "./comun.ts";

await nucleo();
const [L, B, t] = [6, 4, 0.25];
type Bajo = "apoyo" | "muro" | "acero" | "hormigon" | "nada";

function modelo(p: number, bajo: Bajo): ModeloFisico {
  const losa = (id: string, x0: number, x1: number, plano: unknown) => ({ id, planta: "N1", material: "H", espesor: t, contorno: [[x0, 0], [x1, 0], [x1, B], [x0, B]] as [number, number][], ...(p ? { plano } : {}) });
  const conPilares = bajo === "acero" || bajo === "hormigon";
  return {
    plantas: [{ id: "N1", altura: null, diafragma: "ninguno" }, { id: "N0", altura: 3 }],
    materiales: [{ id: "H", tipo: "hormigon", fck: 25 }, { id: "S", tipo: "acero" }],
    secciones: [
      { id: "p", material: "H", forma: "rectangular", b: 0.3, h: 0.3 },
      { id: "v", material: "H", forma: "rectangular", b: 0.3, h: 0.6 },
      // una viga de acero muy rígida (para que haga de apoyo): HEB 600 aproximado
      { id: "HEB", material: "S", forma: "general", A: 2.7e-2, Iy: 1.71e-3, Iz: 1.35e-4, J: 6.67e-6 },
    ],
    pilares: conPilares ? [{ id: "P1", x: L, y: 0, desde: "N0", hasta: "N1", seccion: "p" }, { id: "P2", x: L, y: B, desde: "N0", hasta: "N1", seccion: "p" }] : [],
    ...(conPilares ? { vigas: [{ id: "VC", planta: "N1", puntos: [[L, 0], [L, B]], seccion: bajo === "acero" ? "HEB" : "v" }] } : {}),
    ...(bajo === "muro" ? { muros: [{ id: "M", puntos: [[L, 0], [L, B]], desde: "N0", hasta: "N1", espesor: 0.25, material: "H" }] } : {}),
    losas: [losa("A", 0, L, [{ x: 0, y: 0 }, { x: L, y: 0, dz: p * L }]), losa("B", L, 2 * L, [{ x: 2 * L, y: 0 }, { x: L, y: 0, dz: p * L }])],
    apoyosLineales: [
      { id: "aleroA", planta: "N1", puntos: [[0, 0], [0, B]], coartados: [true, true, true, false, false, false] },
      { id: "aleroB", planta: "N1", puntos: [[2 * L, 0], [2 * L, B]], coartados: [false, false, true, false, false, false] },
      ...(bajo === "apoyo" ? [{ id: "cumbrera", planta: "N1", puntos: [[L, 0], [L, B]] as [number, number][], coartados: [false, false, true, false, false, false] as [boolean, boolean, boolean, boolean, boolean, boolean] }] : []),
    ],
    casos: [{ id: "G", pesoPropio: true }, { id: "CM" }],
    cargas: ["A", "B"].map((l) => ({ tipo: "superficie" as const, id: `cm-${l}`, caso: "CM", planta: "N1", losa: l, q: [0, 0, -5] as [number, number, number], medida: "proyeccion" as const })),
  } as ModeloFisico;
}

const filas: (string | number)[][] = [];
for (const h of [0.75, 0.25])
  for (const bajo of ["apoyo", "muro", "acero", "hormigon", "nada"] as Bajo[])
    for (const p of [0, 0.3, 1.0]) {
      if (bajo === "nada" && p === 0) continue;
      let R;
      try {
        R = resolver(modelo(p, bajo), { tamanoMalla: h });
      } catch (e) {
        filas.push([h, bajo, `${p * 100} %`, "no compila: " + String((e as Error).message).slice(0, 60)]);
        continue;
      }
      const k = 1; // CM, 5 kN/m² en proyección
      const fr = R.ef.franjas("A").filter((x) => x.direccion === 1);
      // El momento más negativo que lee cada franja, y su estación más cercana a la cumbrera
      let [leido, sUlt, tipoUlt] = [0, -Infinity, ""];
      let hayEnCumbrera = false;
      const avisos = new Set<string>();
      let ancho = 0;
      for (const x of fr) {
        const r = R.ef.estaciones(x.id)!;
        for (const d of r.diagnosticos) avisos.add(d.codigo);
        const es = r.estaciones.filter((e) => e.valido);
        for (const e of es) {
          for (const d of e.diagnosticos) avisos.add(d.codigo);
          if (e.s > sUlt) [sUlt, tipoUlt] = [e.s, e.tipo];
          if (Math.abs(e.s - L) < 1e-6) hayEnCumbrera = true;
        }
        // la media de las franjas (flexión cilíndrica): la última estación de cada una
        const u = es[es.length - 1]!;
        leido += u.medios[3 * k]! * u.anchoEnLosa;
        ancho += u.anchoEnLosa;
      }
      leido /= ancho;
      // El corte directo por la cumbrera, del lado de A (fuerzas nodales de las láminas de A)
      const zc = Math.max(...R.r.modelo.nudos.map((n) => n.z));
      const kd = Math.hypot(1, p);
      const corte = new Cortes(R.r.modelo).cortar({ origen: [L, 0, zc], x: [1 / kd, 0, p / kd], vz: [-p / kd, 0, 1 / kd], y: [0, B], z: [0, 0], soloLaminas: true, metodo: "fuerzas-nodales" }, R.casos);
      const directo = corte.valido ? corte.esfuerzos[6 * k + 4]! / B : NaN;
      const viga = bajo === "apoyo" ? (-5 * L * L) / 8 : NaN;
      filas.push([h, bajo, `${p * 100} %`, hayEnCumbrera ? "sí" : "no", `${sUlt.toFixed(3)} (${tipoUlt})`, leido, directo, Number.isNaN(viga) ? "" : viga, `${((leido / directo - 1) * 100).toFixed(1)} %`, [...avisos].join(",")]);
    }
tabla(["h", "bajo la cumbrera", "pendiente", "¿estación en s = 6?", "última estación", "mx leído", "mx corte directo", "−wL²/8", "leído/directo − 1", "avisos de las franjas"], filas);
