/**
 * Fase AE (`docs/fem3d/acero.md`): el edificio de acero de las pruebas de las comprobaciones.
 *
 * Dos plantas de 12 × 5 m con seis pilares HEB 200 empotrados:
 *  - P1 (a 4 m): vigas IPE 300 según X (dos vanos de 6 m cada una) e IPE 240 según Y, con una losa
 *    maciza de 15 cm encima: sujeta el ala superior de las vigas y hace de diafragma;
 *  - CUB (a 7,5 m): las mismas vigas sin forjado (cubierta ligera, con sus cargas en las vigas) y sin
 *    diafragma: el ala superior vuelca con la luz y las vigas llevan su axil;
 *  - arriostramientos: una cruz de angulares L 80×8 sólo a tracción en el plano y = 0, una diagonal
 *    de tubo SHS 100×5 en el plano x = 12, un tubo circular en el plano de la cubierta y un cajón de
 *    dos UPN de montante entre las dos vigas del plano y = 5.
 *
 * Con peso propio, cargas muertas, sobrecarga de uso y viento en las dos direcciones.
 */
import type { CargaFisica, ModeloFisico, Seccion } from "../../src/compilador/fisico.ts";
import { CATALOGO_ACERO, esSerieI } from "../../src/secciones/catalogoAcero.ts";

/** La sección de un perfil del catálogo por su id («HEB200», «SHS100x5»). */
export function seccionCatalogo(id: string, material = "S275"): Seccion {
  const e = CATALOGO_ACERO.find((x) => x.id === id);
  if (!e) throw new Error(`${id} no está en el catálogo`);
  return esSerieI(e.serie) ? { id, material, forma: "I", perfil: e.perfil } : { id, material, forma: "perfil", serie: e.serie, perfil: e.perfil };
}

export interface VarianteAcero {
  /** El acero de todo («S275» por defecto). */
  acero?: string;
  /** Multiplica las cargas de la cubierta (1 por defecto). */
  cubierta?: number;
  /** Sin el segundo orden global. */
  sinSegundoOrden?: boolean;
}

export function edificioAcero(v: VarianteAcero = {}): ModeloFisico {
  const S = v.acero ?? "S275";
  const k = v.cubierta ?? 1;
  const XS = [0, 6, 12];
  const YS = [0, 5];
  const articulada = { inicio: [false, false, false, false, true, true], fin: [false, false, false, true, true, true] } as const;
  const pilares = XS.flatMap((x, i) => YS.map((y, j) => ({ id: `S${2 * i + j + 1}`, x, y, desde: "C", hasta: "CUB", seccion: "HEB200" })));
  const vigas = ["P1", "CUB"].flatMap((planta) => [
    ...YS.map((y, j) => ({ id: `${planta}-X${j}`, planta, puntos: XS.map((x) => [x, y] as [number, number]), seccion: "IPE300" })),
    ...XS.map((x, i) => ({ id: `${planta}-Y${i}`, planta, puntos: YS.map((y) => [x, y] as [number, number]), seccion: "IPE240" })),
  ]);
  const cargas: CargaFisica[] = [
    { tipo: "superficie", id: "cm-P1", caso: "CM", planta: "P1", losa: "L-P1", q: [0, 0, -1.5] },
    { tipo: "superficie", id: "q-P1", caso: "Q", planta: "P1", losa: "L-P1", q: [0, 0, -2] },
  ];
  for (const viga of vigas.filter((x) => x.planta === "CUB")) {
    const ancho = viga.id.includes("-X") ? 2.5 : viga.id === "CUB-Y1" ? 3 : 1.5;
    cargas.push({ tipo: "viga", id: `cm-${viga.id}`, caso: "CM", viga: viga.id, ejes: "global", q: [0, 0, -0.6 * ancho * k] });
    cargas.push({ tipo: "viga", id: `q-${viga.id}`, caso: "Q", viga: viga.id, ejes: "global", q: [0, 0, -1 * ancho * k] });
  }
  for (const [planta, f] of [["P1", 1], ["CUB", 0.6]] as const) {
    for (const y of YS) cargas.push({ tipo: "puntual", id: `wx-${planta}-${y}`, caso: "WX", planta, x: 0, y, F: [14 * f, 0, 0] });
    for (const x of XS) cargas.push({ tipo: "puntual", id: `wy-${planta}-${x}`, caso: "WY", planta, x, y: 0, F: [0, 10 * f, 0] });
  }
  return {
    plantas: [
      { id: "CUB", altura: null, diafragma: "ninguno" },
      { id: "P1", altura: 3.5 },
      { id: "C", altura: 4 },
    ],
    materiales: [
      { id: S, tipo: "acero" },
      { id: "HA-25", tipo: "hormigon", fck: 25 },
    ],
    secciones: ["HEB200", "IPE300", "IPE240", "SHS100x5", "L80x8", "CHS139.7x5", "2UPN120"].map((id) => seccionCatalogo(id, S)),
    pilares,
    vigas,
    losas: [{ id: "L-P1", planta: "P1", contorno: [[0, 0], [12, 0], [12, 5], [0, 5]], espesor: 0.15, material: "HA-25" }],
    barras: [
      { id: "X1", inicio: { planta: "C", x: 0, y: 0 }, fin: { planta: "P1", x: 6, y: 0 }, seccion: "L80x8", soloTraccion: true, liberaciones: { inicio: [...articulada.inicio], fin: [...articulada.fin] } },
      { id: "X2", inicio: { planta: "C", x: 6, y: 0 }, fin: { planta: "P1", x: 0, y: 0 }, seccion: "L80x8", soloTraccion: true, liberaciones: { inicio: [...articulada.inicio], fin: [...articulada.fin] } },
      { id: "D1", inicio: { planta: "C", x: 12, y: 0 }, fin: { planta: "P1", x: 12, y: 5 }, seccion: "SHS100x5", liberaciones: { inicio: [...articulada.inicio], fin: [...articulada.fin] } },
      { id: "H1", inicio: { planta: "CUB", x: 0, y: 0 }, fin: { planta: "CUB", x: 6, y: 5 }, seccion: "CHS139.7x5", liberaciones: { inicio: [...articulada.inicio], fin: [...articulada.fin] } },
      { id: "M1", inicio: { planta: "P1", x: 3, y: 5 }, fin: { planta: "CUB", x: 3, y: 5 }, seccion: "2UPN120" },
    ],
    casos: [
      { id: "G", pesoPropio: true, accion: { tipo: "G" } },
      { id: "CM", accion: { tipo: "G" } },
      { id: "Q", accion: { tipo: "Q", psi: "uso-A" } },
      { id: "WX", accion: { tipo: "W", direccion: "X", familia: "viento", psi: "viento" } },
      { id: "WY", accion: { tipo: "W", direccion: "Y", familia: "viento", psi: "viento" } },
    ],
    cargas,
    ...(v.sinSegundoOrden ? { acciones: { segundoOrden: { amplificar: false } } } : {}),
  };
}
