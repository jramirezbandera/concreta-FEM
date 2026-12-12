/**
 * L2, las costuras: qué pasa cuando un lado de la rampa no encuentra con qué coserse.
 * Para cada escenario: diagnósticos, componentes conexas, nudos de la rampa compartidos con cada planta,
 * cuántos nudos del lado bajo quedan libres (sin compartir, sin restricción y sin apoyo), y la flecha.
 */
import type { ModeloFisico, Vec2 } from "../../../../src/compilador/fisico.ts";
import { H, rampa, T_LOSA, X0, X1, Y0, Y1 } from "../../../../src/pruebas/rampas.ts";
import { informe, iniciar } from "./util.ts";

await iniciar();

// 0. control
informe("0. control (rampa de prueba)", rampa());

// 1. sin losa abajo y SIN apoyo lineal: el lado bajo, en la cota de P0, donde no hay nada
{
  const f = rampa({ sinLosaAbajo: true });
  informe("1. lado bajo en la cota de P0 sin losa, viga ni apoyo", { ...f, apoyosLineales: [] });
}

// 2. la losa de abajo no llega a la costura (L0 sólo de x = 6 a 12): la costura cae fuera de L0
{
  const f = rampa();
  const losas = f.losas!.map((l) => (l.id === "L0" ? { ...l, contorno: [[6, 0], [12, 0], [12, 8], [6, 8]] as Vec2[] } : l));
  informe("2. la losa de abajo no llega al arranque (L0 de x=6 a 12; la rampa arranca en x=3)", { ...f, losas });
}

// 2b. la losa de abajo llega sólo a media costura (L0 de y=0 a 4; la costura va de y=2 a 6)
{
  const f = rampa();
  const losas = f.losas!.map((l) => (l.id === "L0" ? { ...l, contorno: [[0, 0], [12, 0], [12, 4], [0, 4]] as Vec2[] } : l));
  informe("2b. la losa de abajo cubre media costura (L0 de y=0 a 4)", { ...f, losas });
}

// 3. plano de 3 puntos, alabeado respecto a los lados: ningún lado en cota (sólo dos vértices tocan las cotas)
{
  const f = rampa();
  const losas = f.losas!.map((l) =>
    l.id === "R"
      ? {
          ...l,
          // z = 3 en (3,2), 6 en (9,6): pendiente también según y
          plano: [
            { x: X0, y: Y0, planta: "P0" },
            { x: X1, y: Y1 },
            { x: X1, y: Y0, dz: -1.5 },
          ] as [never, never, never],
          eje1: (Math.atan2(0.375, 0.25) * 180) / Math.PI,
        }
      : l,
  );
  informe("3. plano de 3 puntos sesgado: sólo un vértice en cada cota, ningún lado", { ...f, losas } as ModeloFisico);
}

// 4. rampa en paralelogramo (sesgada en planta): el lado bajo no es una horizontal del plano
{
  const f = rampa();
  const cont: Vec2[] = [[X0, Y0], [X1, Y0], [X1, Y1], [X0 + 1, Y1]];
  const losas = f.losas!.map((l) => (l.id === "R" ? { ...l, contorno: cont } : l.id === "L1" ? { ...l, huecos: [cont] } : l));
  informe("4. rampa con el lado bajo oblicuo (de (3,2) a (4,6)): sólo un vértice llega a P0", { ...f, losas });
}

// 5. la rampa de la planta más baja con losa a la cimentación (P0 → C), sin nada en C
{
  const f = rampa();
  const losas = [
    { id: "L0", planta: "P0", material: "H", espesor: T_LOSA, contorno: [[0, 0], [12, 0], [12, 8], [0, 8]] as Vec2[], huecos: [[[X0, Y0], [X1, Y0], [X1, Y1], [X0, Y1]] as Vec2[]] },
    { id: "R", planta: "P0", material: "H", espesor: T_LOSA, contorno: [[X0, Y0], [X1, Y0], [X1, Y1], [X0, Y1]] as Vec2[], plano: [{ x: X1, y: 4 }, { x: X0, y: 4, planta: "C" }] as [never, never] },
  ];
  const base: ModeloFisico = { ...f, plantas: [{ id: "P0", altura: null }, { id: "C", altura: H }], pilares: f.pilares!.map((p) => ({ ...p, hasta: "P0" })), losas, cargas: [] } as ModeloFisico;
  informe("5. rampa de P0 a la cimentación C, sin losa ni apoyo en C", base, "R", 0, H);
  informe("5b. igual, con un apoyo lineal en C sobre el arranque", { ...base, apoyosLineales: [{ id: "AL", planta: "C", puntos: [[X0, Y0], [X0, Y1]], coartados: [true, true, true, false, false, false] }] } as ModeloFisico, "R", 0, H);
  // 5c. sobre una losa de cimentación
  const lc = { id: "LC", planta: "C", material: "H", espesor: 0.5, contorno: [[0, 0], [12, 0], [12, 8], [0, 8]] as Vec2[], cimentacion: { balasto: 30000 } };
  informe("5c. igual, con una losa de cimentación en C", { ...base, losas: [...losas, lc] } as ModeloFisico, "R", 0, H);
}

// 6. dos rampas en una planta
{
  const f = rampa();
  const c2: Vec2[] = [[X0, 6.5], [X1, 6.5], [X1, 7.5], [X0, 7.5]];
  const losas = [
    ...f.losas!.map((l) => (l.id === "L1" ? { ...l, huecos: [...(l.huecos ?? []), c2] } : l)),
    { id: "R2", planta: "P1", material: "H", espesor: T_LOSA, contorno: c2, plano: [{ x: X0, y: 7 }, { x: X1, y: 7, planta: "P0" }] as [never, never] },
  ];
  informe("6. dos rampas en la planta (la segunda, en sentido contrario)", { ...f, losas } as ModeloFisico);
  informe("6'. (la segunda rampa)", { ...f, losas } as ModeloFisico, "R2");
}

// 7. rampa entre plantas no contiguas (de P1 a C: 6 m en una losa)
{
  const f = rampa();
  const losas = f.losas!.map((l) => (l.id === "R" ? { ...l, plano: [{ x: X1, y: 4 }, { x: X0, y: 4, planta: "C" }] as [never, never] } : l));
  informe("7. rampa de P1 a C (dos plantas)", { ...f, losas } as ModeloFisico);
}

// 8. la tolerancia: el punto bajo del plano, 0,5 mm por encima / por debajo de la cota de P0
for (const dz of [5e-7, 2e-6, 5e-4, -2e-6, -5e-4]) {
  const f = rampa();
  const losas = f.losas!.map((l) => (l.id === "R" ? { ...l, plano: [{ x: X1, y: 4 }, { x: X0, y: 4, planta: "P0", dz }] as [never, never] } : l));
  informe(`8. punto bajo del plano a dz=${dz} m de la cota de P0`, { ...f, losas } as ModeloFisico);
}
void Y0;
void Y1;
