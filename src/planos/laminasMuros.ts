/** Fase PL, PL4 (`docs/fem3d/planos.md` §13): los muros de hormigón repartidos en láminas, con su despiece. */
import { DATOS_ARMADO } from "../comprobaciones/armado.ts";
import { claveMuro } from "./estado.ts";
import { enEstantes } from "./estantes.ts";
import type { Cuadro, FilaCuadro, Papel } from "./formato.ts";
import { colocarEnHojas, huecoDibujo } from "./hojas.ts";
import type { ProyectoPlanos } from "./juego.ts";
import { cuadroAcero, type LaminaSuelta } from "./laminasPilares.ts";
import { textoGrado } from "./materiales.ts";
import { cuadroEsquema, detalleDespiece, detalleTrozo, escalaMuro, porCaras, murosPlano, seccionMuro, trozosMuro, type MuroPlano } from "./muros.ts";

const dato = (nombre: string, valor: string): FilaCuadro => ({ tipo: "dato", nombre, valor });

export function laminasMuros(p: ProyectoPlanos, formato: Papel, material: (id: string) => string, nombre: (planta: string) => string): { laminas: LaminaSuelta[]; avisos: string[] } {
  const f = p.modelo;
  const { muros, sin } = murosPlano(f, p.armado, p.obra);
  const avisos = sin.length ? [`Muros sin armado, sin dibujar: ${sin.join(", ")}.`] : [];
  if (!muros.length) return { laminas: [], avisos };
  const { W, H } = huecoDibujo(formato);
  const piezas = muros.flatMap((m) => {
    const escala = escalaMuro(m, H);
    const trozos = trozosMuro(m, W, escala);
    return [
      ...trozos.flatMap((q) =>
        // Un alzado con las dos caras o, si lleva muchas barras, uno de cada cara
        (porCaras(q, trozos) ? (["derecha", "izquierda"] as const) : [null]).flatMap((cara) => {
          // Con su despiece debajo; si no caben juntos, uno detrás de otro
          const junto = detalleTrozo(q, trozos, nombre, true, cara);
          return junto.alto <= H && junto.ancho <= W ? [{ m, cara, escala, d: junto }] : [{ m, cara, escala, d: detalleTrozo(q, trozos, nombre, false, cara) }, { m, cara, escala, d: detalleDespiece(q, trozos, cara) }];
        }),
      ),
      { m, cara: null, escala: 20, d: seccionMuro(m) },
    ];
  });
  const reparto = enEstantes(piezas.map((x) => x.d), W, H, 11);
  for (const m of new Set(reparto.fuera.map((i) => piezas[i]!.m))) avisos.push(`El muro ${m.g.muro} no cabe en la hoja: usa un formato mayor.`);
  const puestos = new Set<string>();
  const laminas = reparto.hojas.map((h, i): LaminaSuelta => {
    const suyos = [...new Set(h.map((x) => piezas[x.i]!.m))];
    const nuevos = suyos.filter((m) => !puestos.has(m.g.muro));
    nuevos.forEach((m) => puestos.add(m.g.muro));
    const kg = new Map<number, number>();
    for (const m of nuevos) for (const a of m.despiece.acero.porDiametro) kg.set(a.diametro, (kg.get(a.diametro) ?? 0) + a.kg);
    const escalas = [...new Set(h.map((x) => piezas[x.i]!.escala))].sort((a, b) => b - a);
    return {
      id: `muros-${i + 1}`,
      tipo: "muros",
      titulo: `Muros: ${suyos.map((m) => m.g.muro).join(", ")}${reparto.hojas.length > 1 ? ` (${i + 1} de ${reparto.hojas.length})` : ""}`,
      escala: escalas.map((e) => `1:${e}`).join(", "),
      ventanas: colocarEnHojas(h, piezas.map((x) => x.d), formato),
      cuadros: cuadros(p, suyos, nuevos, h.some((x) => piezas[x.i]!.cara), escalas, kg, material),
      avisos: nuevos.flatMap((m) => m.despiece.avisos.map((a) => `Muro ${m.g.muro}: ${a}`)),
      piezas: suyos.map((m) => claveMuro(m.g.muro)),
    };
  });
  return { laminas, avisos };
}

function cuadros(p: ProyectoPlanos, suyos: readonly MuroPlano[], nuevos: readonly MuroPlano[], caras: boolean, escalas: readonly number[], kg: ReadonlyMap<number, number>, material: (id: string) => string): Cuadro[] {
  const d = { ...DATOS_ARMADO, ...p.obra?.armado };
  const refuerzos = suyos.some((m) => m.armado.refuerzos?.length);
  const notas = [
    `${escalas.some((e) => e > 20) ? `Alzados, a ${escalas.filter((e) => e > 20).map((e) => `1:${e}`).join(" y ")}${escalas.includes(20) ? "; secciones, a 1:20" : ""}` : "Secciones, a 1:20"}. Medidas en m; las barras, en cm.`,
    "En cada alzado, una barra de cada posición, con su número. Debajo o al lado, el despiece del tramo: cuántas lleva, dónde van y su forma.",
    "Las horizontales van por fuera de las verticales. En cada esquina, las de la cara de fuera se solapan con una pieza en L; las de la de dentro cruzan hasta la cara de fuera del otro tramo. La pieza se cuenta en el tramo que llega a la esquina.",
    ...(caras ? ["Los tramos con muchas barras llevan un alzado por cara, los dos vistos desde el mismo lado. Los dinteles y los cercos van en el primero."] : []),
    ...(refuerzos ? ["Recuadro a trazos: un refuerzo. Son barras que se añaden a la parrilla sólo en esa zona, porque ahí la parrilla sola no basta. Salen del recuadro lo que piden para anclarse."] : []),
  ];
  return [
    { titulo: "Datos de los muros", filas: [dato("Hormigón", [...new Set(suyos.map((m) => material(m.muro.material)))].sort().join(", ")), dato("Acero de armar", textoGrado(d.fyk)), dato("Recubrimiento", `${d.recubrimiento} mm${d.recubrimientoTierras !== undefined ? `; contra el terreno, ${d.recubrimientoTierras} mm` : ""}`), dato("Exposición", d.exposicion)] },
    cuadroEsquema(p.modelo, suyos.map((m) => m.g.muro)),
    { titulo: "Notas", filas: notas.map((texto) => ({ tipo: "nota", texto })) },
    ...(nuevos.length ? [cuadroAcero(`Acero de ${nuevos.map((m) => m.g.muro).join(", ")}`, kg)] : []),
  ];
}
