/**
 * L2, uniones en falso y uniones perdidas: vigas en las costuras, pilares en las esquinas, la huella que
 * pisa sólo en parte, un muro al lado, el hueco mal dibujado o sin dibujar.
 */
import type { ModeloFisico, Vec2 } from "../../../../src/compilador/fisico.ts";
import { rampa, X0, X1, Y0, Y1 } from "../../../../src/pruebas/rampas.ts";
import { informe, iniciar } from "./util.ts";

await iniciar();

const R = (x0: number, x1: number, y0: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

informe("a. vigas en las dos costuras", rampa({ vigas: true }));
informe("a2. vigas y pilares a los lados", rampa({ vigas: true, pilaresLado: true }));

// b. pilares en las cuatro esquinas de la rampa, de C a P1
{
  const f = rampa();
  const pilares = [...f.pilares!, ...([[X0, Y0], [X0, Y1], [X1, Y0], [X1, Y1]] as Vec2[]).map((q, i) => ({ id: `Q${i + 1}`, x: q[0], y: q[1], desde: "C", hasta: "P1", seccion: "p" }))];
  informe("b. pilares en las cuatro esquinas de la rampa", { ...f, pilares });
  informe("b2. igual, con vigas en las costuras", { ...rampa({ vigas: true }), pilares });
}

// c. un pilar cuya huella pisa la rampa sólo 5 cm (eje 10 cm fuera, a media altura)
{
  const f = rampa();
  const pilares = [...f.pilares!, { id: "PX", x: 6, y: Y0 - 0.1, desde: "C", hasta: "P1", seccion: "p" }];
  informe("c. pilar con el eje 10 cm fuera de la rampa (la pisa 5 cm), a media altura", { ...f, pilares });
  const pilares2 = [...f.pilares!, { id: "PX", x: 6, y: Y0 - 0.151, desde: "C", hasta: "P1", seccion: "p" }];
  informe("c2. pilar a 1 mm de la rampa (no la toca)", { ...f, pilares: pilares2 });
  // un pilar dentro de la rampa
  const pilares3 = [...f.pilares!, { id: "PX", x: 6, y: 4, desde: "C", hasta: "P1", seccion: "p" }];
  informe("c3. pilar en medio de la rampa (atraviesa L0 y el hueco de L1)", { ...f, pilares: pilares3 });
  // un pilar que nace en P0 y sube, en medio de la rampa (kb = k+1 = P0, kh = P1): cruza
  const pilares4 = [...f.pilares!, { id: "PX", x: 6, y: 4, desde: "P0", hasta: "P1", seccion: "p" }];
  informe("c4. pilar apeado en L0 que sube a P1 por medio de la rampa", { ...f, pilares: pilares4 });
  // un pilar que acaba en P0 bajo la rampa, junto al arranque (la rampa pasa a 5 cm sobre su cabeza)
  const pilares5 = [...f.pilares!, { id: "PX", x: X0 + 0.1, y: 4, desde: "C", hasta: "P0", seccion: "p" }];
  informe("c5. pilar que acaba en P0 a 10 cm del arranque (la rampa, 5 cm sobre su cabeza)", { ...f, pilares: pilares5 });
}

// d. un muro lateral a lo largo del borde de la rampa, de C a P1
{
  const f = rampa();
  const muros = [{ id: "M", puntos: [[X0, Y0], [X1, Y0]] as Vec2[], desde: "C", hasta: "P1", espesor: 0.3, material: "H" }];
  informe("d. muro lateral por el borde y = 2 de la rampa, de C a P1", { ...f, muros } as ModeloFisico);
  // el muro bajo el arranque (la rampa arranca de la cabeza de un muro de C a P0, sin losa en P0)
  const g = rampa({ sinLosaAbajo: true });
  const muros2 = [{ id: "M", puntos: [[X0, Y0], [X0, Y1]] as Vec2[], desde: "C", hasta: "P0", espesor: 0.3, material: "H" }];
  informe("d2. la rampa arranca de la cabeza de un muro (C a P0), sin losa en P0 ni apoyo lineal", { ...g, apoyosLineales: [], muros: muros2 } as ModeloFisico);
  // la rampa llega arriba a un muro que sube (de P0 a P1) por su lado alto
  const muros3 = [{ id: "M", puntos: [[X1, 0], [X1, 8]] as Vec2[], desde: "C", hasta: "P1", espesor: 0.3, material: "H" }];
  informe("d3. un muro de C a P1 por el lado alto de la rampa (x = 9)", { ...f, muros: muros3 } as ModeloFisico);
}

// e. el hueco de la losa de arriba, sin dibujar / más grande / más pequeño
{
  const f = rampa();
  const con = (huecos: Vec2[][]) => ({ ...f, losas: f.losas!.map((l) => (l.id === "L1" ? { ...l, huecos } : l)) });
  informe("e. sin el hueco en L1 (la rampa y la losa, solapadas en planta)", con([]));
  informe("e2. el hueco, 2 cm mayor por cada lado", con([R(X0 - 0.02, X1 + 0.02, Y0 - 0.02, Y1 + 0.02)]));
  informe("e3. el hueco, 10 cm mayor por cada lado (la rampa no toca L1)", con([R(X0 - 0.1, X1 + 0.1, Y0 - 0.1, Y1 + 0.1)]));
  informe("e4. el hueco, 10 cm mayor sólo por el lado alto (x = 9,1)", con([R(X0, X1 + 0.1, Y0, Y1)]));
  informe("e5. el hueco, 50 cm menor por el lado bajo (la rampa pasa bajo L1 de x = 3 a 3,5)", con([R(X0 + 0.5, X1, Y0, Y1)]));
}
