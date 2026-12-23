/** Fase PL, PL4: las vigas de cimentación (centradoras y de atado), como pórticos de un vano entre sus dos zapatas. */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ObraProyecto } from "../agente/obra.ts";
import { conRefuerzos } from "../comprobaciones/armado.ts";
import { despiecePortico } from "../comprobaciones/despieceVigas.ts";
import { datosDespiece } from "../comprobaciones/porticos.ts";
import { datosAtado, porticoVigaCimentacion, vigaCompleta } from "../comprobaciones/vigasAtado.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { geometriaVigaCimentacion } from "../editor/vigasCimentacion.ts";
import type { ParteOrigen } from "./dibujo.ts";
import type { PorticoNumerado } from "./porticos.ts";
import { comoNumeros } from "./zapatas.ts";

/** Las armadas, y de cada una (por el id de su pórtico, «CIM/2») la parte de Comprobación que es. */
export function vigasCimentacionPlano(f: ModeloFisico, armado: ArmadoProyecto | undefined, obra: ObraProyecto | undefined): { vigas: PorticoNumerado[]; partes: Map<string, ParteOrigen[]>; sin: string[] } {
  const vigas: PorticoNumerado[] = [];
  const partes = new Map<string, ParteOrigen[]>();
  const sin: string[] = [];
  const perforacion = obra?.micropilotes?.perforacion;
  Object.keys(armado?.vigasCimentacion ?? {}).sort(comoNumeros).forEach((id, i) => {
    const v = armado!.vigasCimentacion![id]!;
    const g = geometriaVigaCimentacion(f, armado, id, perforacion);
    if (!g || !g.banda.length) return;
    if (!vigaCompleta(v)) return void sin.push(`viga de cimentación ${id}`);
    const nombre = v.material ?? obra?.materiales?.zapatas ?? "HA-25";
    const m = f.materiales.find((x) => x.id === nombre);
    const fck = m?.tipo === "hormigon" ? m.fck : Number(/^HA-?(\d+)/.exec(nombre)?.[1] ?? 25);
    const clave = `VC:${v.de}>${v.a}`;
    const p = porticoVigaCimentacion({ clave, id, de: v.de, a: v.a, planta: g.planta, luz: g.luz, caras: g.caras, fuera: g.fuera, seccion: { b: v.b * 1000, h: v.h * 1000 }, fck });
    const armados = { [clave]: conRefuerzos(v.armado) };
    vigas.push({ planta: g.planta, numero: i + 1, titulo: `Viga ${id}, ${g.centradora ? "centradora" : "de atado"}, entre ${v.de} y ${v.a}`, portico: p, despiece: despiecePortico(p, armados, datosDespiece(p, datosAtado(obra?.armado))), armados, armado: true });
    partes.set(`${g.planta}/${i + 1}`, [{ pieza: id, clave }]);
  });
  return { vigas, partes, sin };
}
