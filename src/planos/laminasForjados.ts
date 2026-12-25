/**
 * Fase PL, PL3: qué láminas lleva el armado de los forjados de una planta y qué dicen sus cuadros.
 *
 * De cada cara, sus dos direcciones en una lámina si son pocos refuerzos, no se cruzan (sobre un pilar
 * no se sabe de cuál es cada cota) y sus rótulos caben sin pisarse; si no, una por dirección (PL-b). Los cercos y el punzonamiento, en la suya. La armadura base
 * no se dibuja: va en su cuadro (PL-h).
 */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ObraProyecto } from "../agente/obra.ts";
import { DATOS_ARMADO, textoBarrasForjado, type ArmaduraForjado } from "../comprobaciones/armado.ts";
import { pesoBarra } from "../comprobaciones/despieceVigas.ts";
import type { RefuerzoDespiezado } from "../comprobaciones/despieceLosas.ts";
import type { PunzonamientoComprobado } from "../comprobaciones/punzonamiento.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { inclinacionFisico } from "../compilador/inclinacion.ts";
import type { Primitiva } from "./dibujo.ts";
import { clavePunzonamiento, claveLosa } from "./estado.ts";
import type { Cuadro, FilaCuadro } from "./formato.ts";
import { textoPendiente } from "./replanteo.ts";
import { sePisan } from "./rotulos.ts";
import { dibujoCercos, dibujoRefuerzos, losasDespiezadas, patillaDeObra, type ArmadoDibujado, type LosaDespiezada } from "./forjados.ts";

/** Con más refuerzos en una cara, cada dirección va en su lámina. */
export const REFUERZOS_JUNTOS = 12;

export interface LaminaForjado {
  id: string;
  titulo: string;
  /** Lo que dice de ella el replanteo de su planta. */
  corto: string;
  dibujado: ArmadoDibujado;
  cuadros: Cuadro[];
  avisos: string[];
  /** Las claves de lo que dibuja, para saber si es definitiva (`motivosPiezas`). */
  piezas: string[];
}

type Contexto = { f: ModeloFisico; armado?: ArmadoProyecto | undefined; obra?: ObraProyecto | undefined; planta: string; nombre: string; escala: number; /** Con el acero de sus refuerzos (`planos.despiece`). */ despiece?: boolean; material: (id: string) => string };

const cm = (x: number) => String(Math.round(x * 100 + 1e-6));
const dato = (nombre: string, valor: string): FilaCuadro => ({ tipo: "dato", nombre, valor });

/** Las láminas del armado de los forjados de una planta. */
export function laminasForjados(c: Contexto, punzonamiento: readonly PunzonamientoComprobado[]): LaminaForjado[] {
  const losas = losasDespiezadas(c.f, c.armado, c.planta, c.obra?.armado);
  const de = (as: readonly ArmaduraForjado[]) => losas.flatMap(({ l, despiece }) => despiece.refuerzos.filter((r) => as.includes(r.x.armadura) && r.lineas.length).map((r) => ({ l, r })));
  const r: LaminaForjado[] = [];
  for (const cara of ["inf", "sup"] as const) {
    const [x, y] = [`x-${cara}`, `y-${cara}`] as [ArmaduraForjado, ArmaduraForjado];
    const hay = [x, y].filter((a) => de([a]).length);
    if (!hay.length) continue;
    const cruzan = hay.length === 2 && de([x]).some((a) => de([y]).some((b) => sePisan(a.r.x.zona, b.r.x.zona)));
    const juntas = hay.length === 2 && !cruzan && de(hay).length <= REFUERZOS_JUNTOS ? dibujoRefuerzos(c.f, c.planta, c.escala, losas, hay) : null;
    const grupos: [ArmaduraForjado[], ArmadoDibujado][] = juntas && !juntas.pisan ? [[hay, juntas]] : hay.map((a) => [[a], dibujoRefuerzos(c.f, c.planta, c.escala, losas, [a])]);
    const nombreCara = cara === "inf" ? "inferiores" : "superiores";
    for (const [as, dibujado] of grupos) {
      const suyos = de(as);
      const direccion = as.length === 2 ? "" : ` en ${as[0]![0]!.toUpperCase()}`;
      const ids = [...new Set(suyos.map((q) => q.l.id))];
      r.push({
        id: `forjado-${c.planta}-${as.join("-")}`,
        titulo: `${c.nombre}: refuerzos ${nombreCara}${direccion}`,
        corto: `Refuerzos ${nombreCara}${direccion}`,
        dibujado,
        cuadros: cuadrosRefuerzos(c, losas, suyos.map((q) => q.r), as),
        avisos: [
          ...dibujado.avisos,
          ...losas.filter(({ l }) => ids.includes(l.id)).flatMap(({ l, despiece }) => [...new Set(despiece.avisos.filter((a) => as.includes(a.armadura)).map((a) => `${l.id}: ${a.texto}`))]),
        ],
        piezas: ids.map(claveLosa),
      });
    }
  }
  const conCercos = losas.filter(({ l }) => c.armado?.forjados?.[l.id]?.cercos?.length).map(({ l }) => l.id);
  const punz = punzonamiento.filter((p) => p.planta === c.planta && p.armadura && p.perimetros);
  if (conCercos.length || punz.length) {
    const dibujado = dibujoCercos(c.f, c.armado, c.planta, c.escala, punz);
    const que = conCercos.length && punz.length ? "cercos y punzonamiento" : punz.length ? "punzonamiento" : "cercos";
    r.push({
      id: `forjado-${c.planta}-cercos`,
      titulo: `${c.nombre}: ${que}`,
      corto: que[0]!.toUpperCase() + que.slice(1),
      dibujado,
      cuadros: cuadrosCercos(c, losas, conCercos.length > 0, punz.length > 0),
      avisos: dibujado.avisos,
      piezas: [...conCercos.map(claveLosa), ...punz.map((p) => clavePunzonamiento(p.pilar, p.planta))],
    });
  }
  return r;
}

const NOMBRES: Record<ArmaduraForjado, string> = { "x-inf": "inferior X", "y-inf": "inferior Y", "x-sup": "superior X", "y-sup": "superior Y" };

function datosForjado(c: Contexto, losas: readonly LosaDespiezada[]): FilaCuadro[] {
  const d = { ...DATOS_ARMADO, ...c.obra?.armado };
  const inc = inclinacionFisico(c.f);
  return [
    dato("Planta", c.nombre),
    ...losas.map(({ l }) => dato(`Forjado ${l.id}`, `canto ${cm(l.espesor)} cm${inc.plano(l.id) ? `, inclinado ${textoPendiente(inc.plano(l.id)!.pendiente)}` : ""}`)),
    dato("Hormigón", [...new Set(losas.map(({ l }) => c.material(l.material)))].sort().join(", ")),
    dato("Acero de armar", `B ${d.fyk} S`),
    dato("Recubrimiento", `${d.recubrimiento} mm`),
  ];
}

/** El símbolo de un forjado inclinado, con lo que dice, en todos los planos en que se ve. */
export const SIMBOLO_PENDIENTE: Primitiva[] = [
  { tipo: "linea", capa: "pendiente", puntos: [[0, 3.6], [10, 3.6]] },
  { tipo: "linea", capa: "pendiente", puntos: [[7.4, 4.5], [10, 3.6], [7.4, 2.7]] },
  { tipo: "circulo", capa: "simbolos", c: [5, 1], r: 0.7 },
];
export const TEXTO_PENDIENTE = "Forjado inclinado: la flecha sube, con su pendiente; los círculos, la cota de su cara superior en ese punto, en m";
const simboloPendiente = (losas: readonly LosaDespiezada[]): FilaCuadro[] => (losas.some(({ l }) => l.plano) ? [{ tipo: "simbolo", dibujo: SIMBOLO_PENDIENTE, texto: TEXTO_PENDIENTE }] : []);

/** Hacia dónde va X en cada losa, si no va según la horizontal del plano. */
function notaDireccion(losas: readonly LosaDespiezada[]): string[] {
  const giradas = losas.filter(({ l }) => Math.abs(l.eje1 ?? 0) > 1e-6);
  if (!giradas.length) return [];
  return [`X es la dirección del eje 1 de la losa, e Y, la perpendicular: ${giradas.map(({ l }) => `en ${l.id}, X va a ${String(Math.round((l.eje1 ?? 0) * 10) / 10).replace(".", ",")}° de la horizontal`).join("; ")}.`];
}

const caja = (puntos: [number, number][], capa: Extract<Primitiva, { tipo: "linea" }>["capa"]): Primitiva => ({ tipo: "linea", capa, puntos });

function cuadrosRefuerzos(c: Contexto, losas: readonly LosaDespiezada[], rs: readonly RefuerzoDespiezado[], as: readonly ArmaduraForjado[]): Cuadro[] {
  const inferior = as[0]!.endsWith("inf");
  const base = losas.flatMap(({ l }) => {
    const b = c.armado?.forjados?.[l.id]?.base;
    const ab = c.armado?.forjados?.[l.id]?.abacos;
    return as.flatMap((a) => [
      ...(b?.[a] ? [dato(`${l.id}, ${NOMBRES[a]}`, `${textoBarrasForjado(b[a])}${l.reticular ? " en cada nervio" : ""}`)] : []),
      ...(ab?.[a] ? [dato(`${l.id}, ábacos, ${NOMBRES[a]}`, textoBarrasForjado(ab[a]))] : []),
    ]);
  });
  const porNervio = rs.some((r) => r.barras.n !== undefined);
  const aSeparacion = rs.some((r) => r.barras.n === undefined);
  const s = inferior ? 1 : -1;
  const y0 = inferior ? 1 : 3.5;
  const simbolos: FilaCuadro[] = [
    ...(rs.some((r) => r.lineas.some((l) => l.tramos.some((t) => t.patillas.some((p) => p > 0)))) ? [{ tipo: "simbolo" as const, dibujo: [caja([[0, y0 + s * 2], [0, y0], [10, y0]], "armadura")], texto: `Barra con patilla, dibujada abatida: es vertical, hacia ${inferior ? "arriba" : "abajo"}` }] : []),
    ...(porNervio ? [{ tipo: "simbolo" as const, dibujo: [0.5, 2.5, 4.5].flatMap((y): Primitiva[] => [caja([[0, y], [10, y]], "armadura"), { tipo: "circulo", capa: "reparto", c: [5, y], r: 0.5 }]).concat([caja([[5, 0.5], [5, 4.5]], "reparto")]), texto: "Las barras de un refuerzo, una línea en cada nervio que lo lleva" }] : []),
    ...(aSeparacion ? [{ tipo: "simbolo" as const, dibujo: [caja([[0, 2.5], [10, 2.5]], "armadura"), caja([[5, 0], [5, 5]], "reparto"), caja([[4.2, 0], [5.8, 0]], "reparto"), caja([[4.2, 5], [5.8, 5]], "reparto"), { tipo: "circulo" as const, capa: "reparto" as const, c: [5, 2.5] as [number, number], r: 0.5 }], texto: "Una de las barras y, en perpendicular, el ancho en que se reparten todas" }] : []),
  ];
  const diametros = [...new Set(rs.map((r) => r.diametro))].sort((a, b) => a - b);
  const conPatilla = diametros.filter((o) => rs.some((r) => r.diametro === o && r.lineas.some((l) => l.tramos.some((t) => t.patillas.some((p) => p > 0)))));
  const total = rs.reduce((q, r) => q + r.kg, 0);
  const n = (x: number) => x.toFixed(x < 100 ? 1 : 0).replace(".", ",");
  const notas = [
    "Los refuerzos se suman a la armadura base, que no se dibuja.",
    "Escala de la planta, la del cajetín. Las cotas de la planta, en m; las de las barras, en cm.",
    "L es el largo de cada barra con sus patillas. La cota junto a una barra: lo que pasa a cada lado de los ejes que cruza o, si no cruza ninguno, lo que le falta hasta ellos.",
    ...(porNervio ? ["«3 nervios: 1Ø12» es una barra de Ø12 en cada uno de los tres nervios."] : []),
    ...(rs.some((r) => r.solape) ? ["Las barras de más de 12 m van en piezas iguales, con el solape de su rótulo."] : []),
    ...(losas.some(({ l }) => l.plano) ? ["En los forjados inclinados, L es la longitud real; las cotas de las barras, en planta. Una barra que pasa de un faldón a otro se dobla en el cambio de pendiente."] : []),
    ...notaDireccion(losas),
  ];
  return [
    { titulo: "Datos del forjado", filas: datosForjado(c, losas) },
    ...(base.length ? [{ titulo: "Armadura base, no dibujada", filas: base }] : []),
    { titulo: "Símbolos", filas: simbolos.length ? [...simbolos, ...simboloPendiente(losas)] : [{ tipo: "simbolo", dibujo: [caja([[0, 2.5], [10, 2.5]], "armadura")], texto: "Barra de refuerzo" }] },
    ...(conPatilla.length ? [{ titulo: "Patillas, salvo otra en su rótulo", filas: conPatilla.map((o) => dato(`Ø${o}`, `${cm(patillaDeObra(o))} cm`)) }] : []),
    ...(!c.despiece ? [] : [{
      titulo: "Acero de estos refuerzos",
      filas: [
        { tipo: "tabla", cabecera: true, celdas: ["Ø", "Barras", "Metros", "kg"] },
        ...diametros.map((o): FilaCuadro => {
          const suyos = rs.filter((r) => r.diametro === o);
          const kg = suyos.reduce((q, r) => q + r.kg, 0);
          return { tipo: "tabla", celdas: [`Ø${o}`, String(suyos.reduce((q, r) => q + r.n, 0)), n(kg / pesoBarra(o)), n(kg)] };
        }),
        { tipo: "tabla", celdas: ["Total", "", "", n(total)] },
      ] as FilaCuadro[],
    }]),
    { titulo: "Notas", filas: notas.map((texto) => ({ tipo: "nota", texto })) },
  ];
}

function cuadrosCercos(c: Contexto, losas: readonly LosaDespiezada[], cercos: boolean, punz: boolean): Cuadro[] {
  const zonas = losas.flatMap(({ l }) => (c.armado?.forjados?.[l.id]?.cercos ?? []).map((z) => ({ l, z })));
  const enNervios = zonas.some(({ l, z }) => l.reticular && z.en !== "abacos");
  const porMetro = zonas.some(({ l, z }) => !l.reticular || z.en === "abacos");
  const simbolos: FilaCuadro[] = [
    ...(cercos && enNervios ? [{ tipo: "simbolo" as const, dibujo: [1, 3, 5, 7, 9].map((x) => caja([[x, 1.5], [x, 3.5]], "cercos")), texto: "Cercos de un nervio, uno a uno" }] : []),
    ...(cercos && porMetro ? [{ tipo: "simbolo" as const, dibujo: [1, 3, 5, 7, 9].flatMap((x) => [1, 2.5, 4].map((y): Primitiva => ({ tipo: "circulo", capa: "cercos", c: [x, y], r: 0.35 }))), texto: "Ramas de los cercos de una zona maciza" }] : []),
    ...(punz ? [{ tipo: "simbolo" as const, dibujo: [1.2, 1.9].map((r): Primitiva => ({ tipo: "circulo", capa: "cercos", c: [5, 2.5], r })), texto: "Perímetros de cercos de punzonamiento" }] : []),
  ];
  const notas = [
    "Las cotas de la planta, en m; las de los cercos, en cm: lo que hay del eje más cercano a la zona o lo que pasa de él.",
    ...(enNervios ? ["«5 cØ6c/15 (2R) en 3 nervios» son cinco cercos de Ø6 y dos ramas, cada 15 cm, en cada uno de los tres nervios."] : []),
    ...(punz ? ["Punzonamiento: en cada perímetro, sus ramas repartidas por igual a lo largo de él, no en cruz. La distancia del primero, desde la cara del pilar o de su placa."] : []),
    ...notaDireccion(losas),
  ];
  return [
    { titulo: "Datos del forjado", filas: datosForjado(c, losas) },
    { titulo: "Símbolos", filas: [...simbolos, ...simboloPendiente(losas)] },
    { titulo: "Notas", filas: notas.map((texto) => ({ tipo: "nota", texto })) },
  ];
}
