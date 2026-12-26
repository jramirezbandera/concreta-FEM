/**
 * Un edificio de viviendas en Córdoba, el grande de los ejemplos: 60 × 15 m con dos portales, planta baja de
 * locales, cuatro de viviendas con balcones y un ático retranqueado, sobre un garaje de 60 × 31 m.
 *
 *  - Forjados reticulares con ábacos y zunchos, y la planta baja maciza, que recibe el empuje de las tierras y de la
 *    rampa; setenta y tantos pilares, que bajan de sección hacia arriba. Los de
 *    fachada tienen 30 cm de fondo, como el zuncho: el pilar, la viga y el borde del forjado, en la misma cara.
 *  - El garaje, con su muro de sótano y el empuje del terreno, una rampa entre dos filas de pilares y una losa de
 *    cimentación.
 *  - En cada portal, una pantalla, el hueco del ascensor y la escalera, que apoya en la pantalla.
 *  - R 90 en las viviendas, R 120 en el garaje y en un local de más riesgo.
 *
 * Sirve también para medir: es el modelo más grande de los que se abren desde el inicio.
 */
import { empujesDesdeTerreno } from "../../src/editor/muros.ts";
import { abacos, ARMADO_OBRA, caso, casos, ejes, enViga, escalera, hacer, rect, rectangular, superficie, TERRENO, zunchos, type J } from "./comun.ts";

const XS = Array.from({ length: 13 }, (_, i) => 5 * i);
/** Las filas de la torre y las del garaje que quedan detrás. */
const [Y1, Y2, Y3, Y4, Y5, Y6] = [0, 5.4, 9.6, 15, 20.3, 25.6];
const [LARGO, FONDO] = [60, 31];
/** La cara de fuera de las fachadas respecto a sus ejes, m. */
const CARA = 0.15;
/** El vano de cada portal, por su eje de la izquierda. */
const PORTALES = [15, 40];
/** Lo que mide la pantalla de cada uno, m: empieza a `CARA` de su eje. */
const PANTALLA = 6;
const TORRE = ["N1", "N2", "N3", "N4", "ATI"];
/** La rampa: de la planta baja al garaje, al 18 %. */
const RAMPA = [35, 53.9] as const;
/** Los pilares que lleva a los lados: lejos de los dos extremos, para que no queden cortos. */
const PILARES_RAMPA = [35, 42, 48, 55];

export function edificio(): J {
  const enPantalla = (x: number, y: number) => y === Y3 && PORTALES.some((x0) => x >= x0 && x <= x0 + PANTALLA - CARA);
  /** Las secciones de abajo arriba: la de los interiores y la de los de fachada. */
  const TRAMOS: [string, string, string][] = [["PB", "P50x50", "P30x50"], ["N1", "P50x50", "P30x50"], ["N2", "P40x40", "P30x40"], ["N3", "P40x40", "P30x40"], ["N4", "P30x30", "P30x30"], ["ATI", "P30x30", "P30x30"]];
  const pilares: J[] = [];
  const poner = (x: number, y: number, mas: J) => pilares.push({ id: `P${pilares.length + 1}`, x, y, ...mas });
  for (const [j, y] of [Y4, Y3, Y2, Y1].entries())
    for (const x of XS) {
      if (enPantalla(x, y)) continue;
      // Los de fachada, a lo largo de ella; los de esquina, de 30 x 30 en toda la altura. Los de los ejes de cada portal,
      // de 40 a lo ancho hasta arriba: junto a la escalera y la pantalla no cambian de sección. En la cubierta y el casetón,
      // los de la fila del ático quedan en la fachada, con 30 de fondo; en el garaje, donde más carga llevan, 10 cm más
      const [lateral, larga] = [x === 0 || x === LARGO, y === Y1 || y === Y4];
      const enMuro = lateral || y === Y1;
      const casetones = j === 2 && PORTALES.some((x0) => x >= x0 && x <= x0 + PANTALLA - CARA);
      const dePortal = PORTALES.some((x0) => x === x0 || x === x0 + 5);
      const tramos = lateral && larga ? [] : TRAMOS.filter(([pl]) => pl !== "PB" || !enMuro).map(([planta, interior, fachada]) => ({ planta, seccion: dePortal ? (planta === "PB" ? (larga ? "P40x40" : "P50x40") : larga ? "P30x40" : "P40x40") : lateral || larga ? fachada : interior }));
      // El punto fijo, en la cara de la fachada: si el pilar cambia de fondo, crece hacia dentro (los laterales van
      // girados 90°, y su cara «superior» mira a -X)
      const [cara, lado] = [y === Y1 ? "inferior" : "superior", x === 0 ? "izquierda" : "derecha"];
      const fijo = lateral && larga ? `esquina-${cara}-${lado}` : larga ? `mitad-${cara}` : lateral ? `mitad-${x === 0 ? "superior" : "inferior"}` : null;
      poner(!lateral ? x : x === 0 ? -CARA : LARGO + CARA, !larga ? y : y === Y1 ? -CARA : Y4 + CARA, {
        ...(fijo ? { fijo } : {}),
        ...(lateral && !larga ? { giro: 90 } : {}),
        desde: enMuro ? "PB" : "SOT",
        // El ático se retranquea de la calle
        hasta: j === 3 ? "ATI" : casetones ? "CAS" : "CUB",
        seccion: dePortal ? "P30x40" : "P30x30",
        ...(tramos.length ? { tramos } : {}),
        ...(enMuro ? { base: "ninguno" } : {}),
      });
    }
  for (const y of [Y5, Y6]) for (const x of [...XS.slice(1, -1).filter((x) => x < 35), ...PILARES_RAMPA]) poner(x, y, { desde: "SOT", hasta: "PB", seccion: "P40x40" });

  const huecosAscensor = PORTALES.map((x0) => rect(x0 + 3.05, 7.7, x0 + 4.55, Y3));
  // Las rejillas de ventilación del garaje, al patio inglés del fondo
  const ventilacion = [15, 43].map((x) => ({ desde: LARGO + FONDO + x, hasta: LARGO + FONDO + x + 2, z0: 1.6, z1: 2.2 }));
  const muros: J[] = [
    { id: "M1", nombre: "Muro de sótano", puntos: [...rect(0, 0, LARGO, FONDO), [0, 0]], desde: "SOT", hasta: "PB", espesor: 0.3, material: "HA-30", huecos: ventilacion },
    // En cada portal, la pantalla en la que apoya la escalera
    ...PORTALES.map((x0, k) => ({ id: `M${2 + k}`, nombre: `Pantalla del portal ${k + 1}`, puntos: [[x0 - CARA, Y3], [x0 + PANTALLA - CARA, Y3]], desde: "SOT", hasta: "CAS", espesor: 0.3, material: "HA-30" })),
  ];

  const viga = (id: string, puntos: number[][], mas: J = {}): J => ({ id, planta: "PB", puntos, seccion: "V40x60", ...mas });
  const [R0, R1] = RAMPA;
  /** Los puntos de una viga a lo largo de la rampa: sus extremos y los pilares de en medio. */
  const largo = [R0, 42, 48, R1];
  const vigas: J[] = [
    // El hueco de la rampa en la planta baja, y las vigas que la llevan por debajo, de pilar a pilar
    ...[Y5, Y6].flatMap((y, j) => [viga(`HR${j + 1}`, PILARES_RAMPA.map((x) => [x, y]), { nivel: "planta" }), viga(`RA${j + 1}`, largo.map((x) => [x, y]), { nivel: "rampa", seccion: "V40x50" })]),
    viga("HR3", [[R0, Y5], [R0, Y6]]),
    viga("HR4", [[R1, Y5], [R1, Y6]]),
  ];

  const RET = (canto: number) => ({ espesor: canto, material: "HA-30", reticular: { intereje: 0.8, nervio: 0.12, capa: 0.05, caseton: "hormigon" } });
  // Los balcones, de 1,30 m, en tres tramos de la fachada
  const balcones: [number, number][] = [[5.8, 14.6], [22.6, 37], [45.8, 54.6]];
  const VUELO = -1.45;
  const conBalcones = [[-CARA, -CARA], ...balcones.flatMap(([a, b]) => [[a, -CARA], [a, VUELO], [b, VUELO], [b, -CARA]]), [LARGO + CARA, -CARA], [LARGO + CARA, Y4 + CARA], [-CARA, Y4 + CARA]];
  // Los nervios, contados desde el borde de los balcones: así casan con la fachada, y los de todas las plantas entre sí
  const conPaso = (canto: number) => ({ ...RET(canto), reticular: { ...RET(canto).reticular, paso: [5.4, 0.25] } });
  // Uno por planta: cada una lleva después sus ábacos
  const reticular = () => conPaso(0.3);
  const torre = (planta: string): J => ({ id: `L-${planta}`, planta, contorno: planta === "ATI" ? rect(-CARA, -CARA, LARGO + CARA, Y4 + CARA) : conBalcones, huecos: huecosAscensor, ...reticular() });

  let p: J = {
    esquema: "concreta-fem/proyecto@1",
    nombre: "Edificio de viviendas con garaje",
    descripcion:
      "Sesenta metros de fachada en Córdoba: locales en planta baja, cuatro plantas de viviendas, ático retranqueado y un garaje bajo toda la parcela. Es el modelo grande, para ver cómo responde el programa: forjados reticulares con ábacos, la planta baja maciza, pilares que cambian de sección, los de fachada enrasados con su viga, muro de sótano, pantallas, escaleras de sótano a ático, la rampa del garaje, losa de cimentación y zonas de incendio. Las cargas y el terreno son de ejemplo, no de un estudio.",
    modelo: {
      plantas: [
        { id: "CAS", nombre: "Casetones", tipo: "cubierta", altura: null },
        { id: "CUB", nombre: "Cubierta", tipo: "cubierta", altura: 2.4 },
        { id: "ATI", nombre: "Ático", altura: 3 },
        { id: "N4", nombre: "Planta cuarta", altura: 3 },
        { id: "N3", nombre: "Planta tercera", altura: 3 },
        { id: "N2", nombre: "Planta segunda", altura: 3 },
        { id: "N1", nombre: "Planta primera", altura: 3 },
        { id: "PB", nombre: "Planta baja", altura: 3.3, diafragma: "ninguno" },
        { id: "SOT", nombre: "Garaje", tipo: "sotano", altura: 3 },
      ],
      materiales: [{ id: "HA-30", tipo: "hormigon", fck: 30 }],
      secciones: [["P30x30", 0.3, 0.3], ["P40x40", 0.4, 0.4], ["P50x50", 0.5, 0.5], ["P30x40", 0.3, 0.4], ["P30x50", 0.3, 0.5], ["P50x40", 0.5, 0.4], ["V40x50", 0.4, 0.5], ["V40x60", 0.4, 0.6]].map(([id, b, h]) => rectangular(id as string, "HA-30", b as number, h as number)),
      pilares,
      vigas,
      muros,
      losas: [
        { id: "L-SOT", nombre: "Losa de cimentación", planta: "SOT", contorno: rect(-0.5, -0.5, LARGO + 0.5, FONDO + 0.5), espesor: 0.8, material: "HA-30", cimentacion: { balasto: 20000, tensionAdmisible: 150 } },
        { id: "L-PB", nombre: "Planta baja", planta: "PB", contorno: rect(0, 0, LARGO, FONDO), huecos: [...huecosAscensor, rect(R0, Y5, R1, Y6)], espesor: 0.4, material: "HA-30" },
        { id: "RAMPA", nombre: "Rampa del garaje", planta: "PB", contorno: rect(R0, Y5, R1, Y6), espesor: 0.2, material: "HA-30", plano: [{ x: R0, y: Y5 }, { x: R1, y: Y5, planta: "SOT" }] },
        ...TORRE.map(torre),
        { id: "L-CUB", planta: "CUB", contorno: rect(-CARA, Y2 - CARA, LARGO + CARA, Y4 + CARA), huecos: huecosAscensor, ...reticular() },
        ...PORTALES.map((x0, k) => ({ id: `L-CAS${k + 1}`, nombre: `Casetón ${k + 1}`, planta: "CAS", contorno: rect(x0 - CARA, Y2 - CARA, x0 + PANTALLA - CARA, Y3), espesor: 0.2, material: "HA-30" })),
      ],
      ejes: ejes(XS, [Y1, Y2, Y3, Y4, Y5, Y6, FONDO], 2.5),
      casos: casos(
        { id: "ET", nombre: "Empuje del terreno", accion: { tipo: "G", permanente: "empuje" } },
        caso("Q", "Uso, viviendas", "Q", "uso-A"),
        // El garaje, con los locales: el CTE les da los mismos ψ. La nieve de Córdoba (0,2 kN/m²) queda por debajo del
        // mantenimiento y no van a la vez. Cada caso de más dobla las combinaciones, y aquí son muchas piezas
        caso("QC", "Uso, locales, patio y garaje", "Q", "uso-C"),
        caso("M", "Mantenimiento de la cubierta", "Q", "uso-G1"),
      ),
      cargas: [
        superficie("CM", "SOT", { losa: "L-SOT" }, 1), superficie("QC", "SOT", { losa: "L-SOT" }, 2),
        superficie("CM", "PB", { losa: "L-PB" }, 2.5), superficie("QC", "PB", { losa: "L-PB" }, 5),
        superficie("CM", "PB", { losa: "RAMPA" }, 1), superficie("QC", "PB", { losa: "RAMPA" }, 2),
        ...TORRE.flatMap((n) => [superficie("CM", n, { losa: `L-${n}` }, 2), superficie("Q", n, { losa: `L-${n}` }, 2)]),
        superficie("CM", "CUB", { losa: "L-CUB" }, 2.5), superficie("M", "CUB", { losa: "L-CUB" }, 1),
        ...[1, 2].flatMap((k) => [superficie("CM", "CAS", { losa: `L-CAS${k}` }, 1.5), superficie("M", "CAS", { losa: `L-CAS${k}` }, 1)]),
        // El cerramiento del ático, retranqueado, en su forjado
        { tipo: "lineal", id: "CM-retranqueo", caso: "CM", planta: "ATI", puntos: [[0, Y2], [LARGO, Y2]], q: [0, 0, -6] },
      ],
      acciones: {
        emplazamiento: { ine: "14021", municipio: "Córdoba", altitud: 110 },
        viento: { zona: "A", aspereza: "IV" },
        sismo: { terreno: "II", mu: 2 },
      },
    },
    obra: {
      uso: "A",
      materiales: { forjados: "HA-30", pilares: "HA-30", muros: "HA-30", zapatas: "HA-30" },
      armado: ARMADO_OBRA,
      terreno: { ...TERRENO, tensionAdmisible: 150 },
      incendio: { resistencia: 90, plantas: { PB: 120 }, zonas: [{ id: "Local 1", planta: "N1", contorno: rect(0, 0, 15, Y4), resistencia: 120 }] },
    },
    planos: { promotor: "Promotora de ejemplo", situacion: "Córdoba", documento: "Proyecto de ejecución", formato: "A1", escala: 100 },
    vistas: [
      { nombre: "Garaje y rampa", tipo: "3d", modo3d: "translucido", color3d: "tipo", filtro: { desde: "SOT", hasta: "PB" } },
      { nombre: "Fachada a la calle", tipo: "alzado", eje: "1", modoAlzado: "solido" },
    ],
  };
  const e = empujesDesdeTerreno(p.modelo, "M1", "derecho", "ET", { gamma: 19, phi: 28, altura: 3, q: 10, coeficiente: "reposo" }, true);
  if (!e.ok) throw new Error(e.mensaje);
  p = hacer(p, e.operacion, "empuje");
  p = zunchos(p, 0.3, p.modelo.losas.map((l: J) => l.id).filter((id: string) => id !== "RAMPA"));
  // Las fachadas, de fábrica, y los petos de los balcones y de la terraza del ático, en los zunchos del borde
  for (const n of TORRE.slice(0, -1)) {
    // La viga de la fachada sigue por detrás de los balcones
    const y = p.modelo.vigas.find((v: J) => v.id === `Z-${n}-1`).puntos[0][1];
    balcones.forEach(([a, b], i) => p.modelo.vigas.push(viga(`VF-${n}-${i + 1}`, [[a + CARA, y], [b - CARA, y]], { planta: n, seccion: "V30x30" })));
  }
  for (const v of p.modelo.vigas) {
    if (!TORRE.includes(v.planta)) continue;
    const y = Math.max(...v.puntos.map((q: number[]) => q[1]));
    const [x0, x1] = [Math.min(...v.puntos.map((q: number[]) => q[0])), Math.max(...v.puntos.map((q: number[]) => q[0]))];
    const peto = y < 0.1 && (v.planta === "ATI" || Math.min(...v.puntos.map((q: number[]) => q[1])) < -0.5);
    if (peto || y > 14 || y < 0.1 || x1 < 0.1 || x0 > LARGO - 0.1) p.modelo.cargas.push(enViga("CM", v.id, peto ? 2.5 : 7));
  }
  for (const [k, x0] of PORTALES.entries())
    p = escalera(p, "SOT", [[x0 + 0.55, 6.185], [x0 + 0.55, 8], [x0 + 2.75, 6.185]], { forma: "U", desde: "SOT", hasta: "CUB", ancho: 1.05, ojo: 0.1, huella: 0.28, tabicas: [9, 9], solado: 1.2, uso: 3, apoyo: "muro", muros: [`M${2 + k}`], deslizante: true, izquierdo: { tipo: "barandilla", peso: 0.5 } });
  // Entre la escalera y el ascensor, un solo zuncho seguido
  for (const v of p.modelo.vigas) v.puntos = v.puntos.map(([x, y]: number[]) => [PORTALES.some((x0) => Math.abs(x! - x0 - 2.75) < 0.01) ? Math.round((x! + 0.15) * 1000) / 1000 : x, y]);
  // La salida del garaje al patio, en L
  p = escalera(p, "SOT", [[6, 26.6], [6, 28], [7.2, 26.6]], { forma: "L", desde: "SOT", hasta: "PB", ancho: 1.2, huella: 0.28, tabicas: [9, 9], solado: 1.2, uso: 5, apoyo: "murete", espesor: 0.24, deslizante: true });
  // Alrededor de cada portal, donde las pantallas concentran su carga, el forjado va macizo; y en los demás pilares, sus ábacos
  for (const l of p.modelo.losas) if (l.reticular) {
    l.reticular.abacos = PORTALES.map((x0) => rect(x0 - 1.4, l.id === "L-CUB" ? Y2 - CARA : 3.4, x0 + PANTALLA + 1.4, 11.4));
  }
  return abacos(p);
}
