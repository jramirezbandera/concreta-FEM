/** Fase PL, PL4: las vigas de cimentación (centradoras y de atado), como pórticos de un vano entre sus dos zapatas. */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ObraProyecto } from "../agente/obra.ts";
import { conRefuerzos, type ArmadoVanoViga } from "../comprobaciones/armado.ts";
import { despiecePortico } from "../comprobaciones/despieceVigas.ts";
import { datosDespiece } from "../comprobaciones/porticos.ts";
import { datosAtado, porticoVigaCimentacion, vigaCompleta } from "../comprobaciones/vigasAtado.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { centradorasCorridas, geometriaVigaCimentacion, type GeometriaVigaCimentacion } from "../editor/vigasCimentacion.ts";
import type { ParteOrigen } from "./dibujo.ts";
import { claveAtado, claveCorrida } from "./estado.ts";
import type { PorticoNumerado } from "./porticos.ts";
import { comoNumeros } from "./zapatas.ts";

export interface VigasCimentacionPlano {
  vigas: PorticoNumerado[];
  /** Por el id de su pórtico («CIM/2»), la parte de Comprobación que es; las de una zapata corrida no llevan (se cambian con ella). */
  partes: Map<string, ParteOrigen[]>;
  /** Por el id de la viga: la pieza de la que depende el «BORRADOR» y su hormigón. */
  datos: Map<string, { pieza: string; material: string }>;
  sin: string[];
}

/** Las armadas: las del proyecto y, detrás, las centradoras de las zapatas corridas de los muros. */
export function vigasCimentacionPlano(f: ModeloFisico, armado: ArmadoProyecto | undefined, obra: ObraProyecto | undefined): VigasCimentacionPlano {
  const vigas: PorticoNumerado[] = [];
  const partes = new Map<string, ParteOrigen[]>();
  const datos: VigasCimentacionPlano["datos"] = new Map();
  const sin: string[] = [];
  const perforacion = obra?.micropilotes?.perforacion;
  let numero = 0;
  const poner = (id: string, clave: string, g: GeometriaVigaCimentacion, v: { b: number; h: number; armado: ArmadoVanoViga; material?: string }, titulo: string, partesSuyas?: ParteOrigen[]) => {
    const n = ++numero;
    const nombre = v.material ?? obra?.materiales?.zapatas ?? "HA-25";
    const m = f.materiales.find((x) => x.id === nombre);
    const fck = m?.tipo === "hormigon" ? m.fck : Number(/^HA-?(\d+)/.exec(nombre)?.[1] ?? 25);
    const p = porticoVigaCimentacion({ clave, id, de: g.de, a: g.a, planta: g.planta, luz: g.luz, caras: g.caras, fuera: g.fuera, seccion: { b: v.b * 1000, h: v.h * 1000 }, fck });
    const armados = { [clave]: conRefuerzos(v.armado) };
    vigas.push({ planta: g.planta, numero: n, titulo, portico: p, despiece: despiecePortico(p, armados, datosDespiece(p, datosAtado(obra?.armado))), armados, armado: true });
    datos.set(id, { pieza: g.corrida ? claveCorrida(g.de) : claveAtado(id), material: nombre });
    if (partesSuyas) partes.set(`${g.planta}/${n}`, partesSuyas);
  };
  for (const id of Object.keys(armado?.vigasCimentacion ?? {}).sort(comoNumeros)) {
    const v = armado!.vigasCimentacion![id]!;
    const g = geometriaVigaCimentacion(f, armado, id, perforacion);
    if (!g || !g.banda.length) continue;
    const clave = `VC:${v.de}>${v.a}`;
    if (vigaCompleta(v)) poner(id, clave, g, v, `Viga ${id}, ${g.centradora ? "centradora" : "de atado"}, entre ${v.de} y ${v.a}`, [{ pieza: id, clave }]);
    else sin.push(`viga de cimentación ${id}`);
  }
  for (const g of centradorasCorridas(f, armado, perforacion)) {
    const z = armado!.zapatasCorridas![g.de]!;
    const v = z.centradoras![g.a]!;
    if (!g.banda.length) continue;
    const id = `${g.de}–${g.a}`;
    if (v.b === undefined || v.h === undefined || !v.armado) sin.push(`viga centradora ${id}`);
    else poner(id, `VC:${g.de}>${g.a}`, g, { b: v.b, h: v.h, armado: v.armado, ...(z.material !== undefined ? { material: z.material } : {}) }, `Viga centradora de la zapata de ${g.de} a ${g.a}`);
  }
  return { vigas, partes, datos, sin };
}
