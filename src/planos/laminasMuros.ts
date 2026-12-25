/**
 * Fase PL, PL4 (`docs/fem3d/planos.md` §13 y §16): los muros de hormigón repartidos en láminas. Primero las del
 * armado: cada tramo con sus parrillas y sus refuerzos, y una sección. Detrás, sólo si se piden
 * (`planos.despiece`), las del despiece, con las barras numeradas y su forma.
 */
import { DATOS_ARMADO } from "../comprobaciones/armado.ts";
import { carasAlzado, detalleArmado } from "./alzadoMuro.ts";
import type { Dibujo } from "./dibujo.ts";
import { claveMuro } from "./estado.ts";
import { enEstantes } from "./estantes.ts";
import type { Cuadro, FilaCuadro, Papel } from "./formato.ts";
import { colocarEnHojas, huecoDibujo, recolocar } from "./hojas.ts";
import type { ProyectoPlanos } from "./juego.ts";
import { cuadroAcero, type LaminaSuelta } from "./laminasPilares.ts";
import { textoGrado } from "./materiales.ts";
import { cuadroEsquema, detalleDespiece, detalleTrozo, escalaMuro, porCaras, murosPlano, seccionMuro, trozosMuro, type MuroPlano } from "./muros.ts";

const dato = (nombre: string, valor: string): FilaCuadro => ({ tipo: "dato", nombre, valor });

interface Pieza {
  m: MuroPlano;
  /** Lleva un alzado por cara. */
  caras: boolean;
  escala: number;
  d: { dibujo: Dibujo; ancho: number; alto: number };
}

export function laminasMuros(p: ProyectoPlanos, formato: Papel, material: (id: string) => string, nombre: (planta: string) => string): { laminas: LaminaSuelta[]; avisos: string[] } {
  const { muros, sin } = murosPlano(p.modelo, p.armado, p.obra);
  const avisos = sin.length ? [`Muros sin armado, sin dibujar: ${sin.join(", ")}.`] : [];
  if (!muros.length) return { laminas: [], avisos };
  const { W, H } = huecoDibujo(formato);
  const de = (m: MuroPlano) => {
    const escala = escalaMuro(m, H);
    return { escala, trozos: trozosMuro(m, W, escala) };
  };
  const armado = muros.flatMap((m): Pieza[] => {
    const { escala, trozos } = de(m);
    return [...trozos.flatMap((q) => carasAlzado(q).map((cara): Pieza => ({ m, caras: !!cara, escala, d: detalleArmado(q, trozos, nombre, cara) }))), { m, caras: false, escala: 20, d: seccionMuro(m) }];
  });
  const despiece = !p.planos?.despiece
    ? []
    : muros.flatMap((m): Pieza[] => {
        const { escala, trozos } = de(m);
        return [
          ...trozos.flatMap((q) =>
            // Un alzado con las dos caras o, si lleva muchas barras, uno de cada cara
            (porCaras(q, trozos) ? (["derecha", "izquierda"] as const) : [null]).flatMap((cara): Pieza[] => {
              // Con su despiece debajo; si no caben juntos, uno detrás de otro
              const junto = detalleTrozo(q, trozos, nombre, true, cara);
              const ds = junto.alto <= H && junto.ancho <= W ? [junto] : [detalleTrozo(q, trozos, nombre, false, cara), detalleDespiece(q, trozos, cara)];
              return ds.map((d) => ({ m, caras: !!cara, escala, d }));
            }),
          ),
          ...(m.despiece.posiciones.some((x) => !x.sitios?.length) ? [{ m, caras: false, escala: 20, d: seccionMuro(m, true) }] : []),
        ];
      });
  const fuera = new Set<MuroPlano>();
  const laminas = ([[armado, false], [despiece, true]] as const).flatMap(([piezas, numeradas]) => {
    const reparto = enEstantes(piezas.map((x) => x.d), W, H, 11);
    for (const i of reparto.fuera) fuera.add(piezas[i]!.m);
    const puestos = new Set<string>();
    const grupo = numeradas ? "muros-despiece" : "muros";
    return recolocar(reparto.hojas, piezas.map((x) => x.d), grupo, p.planos?.vistas, formato, avisos, (i) => `Una vista del muro ${piezas[i]!.m.g.muro}`).map(({ id, h }, i, hojas): LaminaSuelta => {
      const suyos = [...new Set(h.map((x) => piezas[x.i]!.m))];
      const nuevos = suyos.filter((m) => !puestos.has(m.g.muro));
      nuevos.forEach((m) => puestos.add(m.g.muro));
      const escalas = [...new Set(h.map((x) => piezas[x.i]!.escala))].sort((a, b) => b - a);
      const caras = h.some((x) => piezas[x.i]!.caras);
      return {
        id,
        grupo,
        tipo: "muros",
        titulo: `${numeradas ? "Despiece de los muros" : "Muros"}: ${suyos.map((m) => m.g.muro).join(", ")}${hojas.length > 1 ? ` (${i + 1} de ${hojas.length})` : ""}`,
        escala: escalas.map((e) => `1:${e}`).join(", "),
        ventanas: colocarEnHojas(h, piezas.map((x) => x.d), formato),
        cuadros: [...cuadros(p, suyos, escalas, numeradas ? notasDespiece(suyos, caras) : notasArmado(suyos, caras), material, numeradas), ...(numeradas && nuevos.length ? [cuadroAcero(`Acero de ${nuevos.map((m) => m.g.muro).join(", ")}`, kilos(nuevos))] : [])],
        avisos: numeradas ? [] : nuevos.flatMap((m) => m.despiece.avisos.map((a) => `Muro ${m.g.muro}: ${a}`)),
        piezas: suyos.map((m) => claveMuro(m.g.muro)),
      };
    });
  });
  for (const m of fuera) avisos.push(`El muro ${m.g.muro} no cabe en la hoja: usa un formato mayor.`);
  return { laminas, avisos };
}

function kilos(ms: readonly MuroPlano[]): Map<number, number> {
  const kg = new Map<number, number>();
  for (const m of ms) for (const a of m.despiece.acero.porDiametro) kg.set(a.diametro, (kg.get(a.diametro) ?? 0) + a.kg);
  return kg;
}

/** El solape de las verticales de cada diámetro en las plantas (o con sus esperas), en cm. */
function solapes(ms: readonly MuroPlano[]): string {
  const r = new Map<number, number>();
  for (const m of ms)
    for (const x of m.despiece.posiciones) {
      if (x.papel !== "vertical" && x.papel !== "espera") continue;
      for (const s of x.sitios ?? []) {
        // La que pasa de una planta (o de la base) y acaba antes de la siguiente
        const z = [...m.g.plantas].reverse().find((q) => q.z < s.hasta - 1e-6 && q.z > s.desde + 1e-6)?.z;
        if (z !== undefined) r.set(x.diametro, Math.max(r.get(x.diametro) ?? 0, s.hasta - z));
      }
    }
  return [...r].sort((a, b) => a[0] - b[0]).map(([o, l]) => `Ø${o}, ${Math.round(l * 100)} cm`).join("; ");
}

const DE_CARAS = "vistos los dos desde el mismo lado";
const notasArmado = (suyos: readonly MuroPlano[], caras: boolean): string[] => [
  "De la parrilla de cada cara se dibujan una barra vertical y una horizontal. Las flechas que las cruzan dicen que van en todo el largo y en todo el alto.",
  ...(suyos.some((m) => m.armado.refuerzos?.length) ? ["Recuadro a trazos: un refuerzo. Sus barras se suman a la parrilla sólo en el ancho de su flecha. L es el largo de cada una, en cm, con lo que sale del recuadro para anclarse."] : []),
  "Las horizontales van por fuera de las verticales. En las esquinas, las de la cara de fuera se solapan con una pieza en L, y las de dentro cruzan hasta la cara de fuera del otro tramo.",
  ...(suyos.some((m) => m.g.zapata) ? ["Las esperas de la cimentación, del diámetro y a la separación de las verticales de su cara."] : []),
  ...(caras ? [`Los tramos con muchos refuerzos llevan un alzado por cara, ${DE_CARAS}.`] : []),
];
const notasDespiece = (suyos: readonly MuroPlano[], caras: boolean): string[] => [
  "En cada alzado, una barra de cada posición, con su número. Debajo o al lado, el despiece del tramo: cuántas lleva, dónde van y su forma.",
  "La pieza en L de una esquina se cuenta en el tramo que llega a ella.",
  ...(caras ? [`Los tramos con muchas barras llevan un alzado por cara, ${DE_CARAS}. Los dinteles y los cercos van en el primero.`] : []),
  ...(suyos.some((m) => m.armado.refuerzos?.length) ? ["Recuadro a trazos: un refuerzo. Salen del recuadro lo que piden para anclarse."] : []),
];

function cuadros(p: ProyectoPlanos, suyos: readonly MuroPlano[], escalas: readonly number[], notas: readonly string[], material: (id: string) => string, numeradas: boolean): Cuadro[] {
  const d = { ...DATOS_ARMADO, ...p.obra?.armado };
  const alzados = escalas.filter((e) => e > 20).map((e) => `1:${e}`).join(" y ");
  const solape = numeradas ? "" : solapes(suyos);
  const medidas = `${alzados ? `Alzados, a ${alzados}${escalas.includes(20) ? "; secciones, a 1:20" : ""}` : "Secciones, a 1:20"}. Medidas en m; las barras, en cm.`;
  return [
    { titulo: "Datos de los muros", filas: [dato("Hormigón", [...new Set(suyos.map((m) => material(m.muro.material)))].sort().join(", ")), dato("Acero de armar", textoGrado(d.fyk)), dato("Recubrimiento", `${d.recubrimiento} mm${d.recubrimientoTierras !== undefined ? `; contra el terreno, ${d.recubrimientoTierras} mm` : ""}`), dato("Exposición", d.exposicion), ...(solape ? [dato("Solape de verticales", solape)] : [])] },
    cuadroEsquema(p.modelo, suyos.map((m) => m.g.muro)),
    { titulo: "Notas", filas: [medidas, ...notas].map((texto) => ({ tipo: "nota", texto })) },
  ];
}
