/** JU (`docs/fem3d/justificacion.md`): un ejemplo abierto en el worker y armado, para justificar sus comprobaciones. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ObraProyecto } from "../agente/obra.ts";
import { VERSION_ESQUEMA } from "../agente/proyecto.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { sha256 } from "../compilador/huella.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { Atendedor } from "../visor/atender.ts";
import type { DatosComprobaciones, DatosJustificacion, FichaComprobacion, FilaModulo } from "../visor/comprobaciones.ts";
import type { Pedido } from "../visor/protocolo.ts";
import type { Sesion } from "../visor/sesion.ts";

const RAIZ = join(import.meta.dirname, "..", "..");

export type TipoJustificado = "vigas" | "pilares" | "punzonamiento" | "losas" | "muros" | "zapatas" | "encepados" | "escaleras";

/** Las que salen de una combinación pero no de los esfuerzos de una sección: reglas de armado, esbelteces y las que ya van en unidades de otra cosa. */
const SIN_ESFUERZOS: Partial<Record<TipoJustificado, RegExp>> = {
  vigas: /(^|\/)(sup-)?empotramiento$|(^|\/)s[yz]$/,
  pilares: /(^|\/)s[yz]$/,
  // (y, en una corrida, lo que junta un tramo entero o dos: suma ventanas, y no sale de una sección)
  zapatas: /(^|\/)(cuantia-min|separacion|diametro-min|pilar-acero)|^comun:|-T\d+:presion$|:(solido-|traccion-superior|arranque-)/,
  losas: /(^|\/)(rho-w-min|stirrup-spacing-max|slab-stirrup)/,
};

/**
 * Justifica todas las filas de unos tipos y dice las que no llegan a su número, las que no tienen desarrollo y las que
 * salen de una combinación sin decir qué pone cada hipótesis.
 */
export async function justificarTodas({ fichas, justificar }: Pick<Awaited<ReturnType<typeof abrirArmado>>, "fichas" | "justificar">, tipos: readonly TipoJustificado[], o: { desglose?: (de: TipoJustificado, f: FichaComprobacion, fila: FilaModulo) => boolean; solo?: (fila: FilaModulo) => boolean } = {}) {
  const malas: string[] = [];
  const cuenta: Record<string, number> = {};
  const vistas = new Set<string>();
  let conSismo = 0;
  for (const de of tipos)
    for (const f of await fichas(de))
      for (const fila of o.solo ? f.filas.filter(o.solo) : f.filas) {
        const clase = f.origen === "acero" || f.origen === "madera" || f.origen === "fabrica" ? `${de}:${f.origen}` : f.armado.tipo === de ? de : `${de}:${f.armado.tipo}`;
        cuenta[clase] = (cuenta[clase] ?? 0) + 1;
        vistas.add(`${clase}/${fila.id}`);
        const donde = `${f.clave} ${fila.lugar ?? ""} ${fila.id}`;
        const r = await justificar(de, f.clave, fila);
        if (!r.ok) {
          malas.push(`${donde}: ${r.diagnosticos[0]!.mensaje}`);
          continue;
        }
        const j = r.valor as DatosJustificacion;
        if (j.solicitacion?.amplitud) conSismo++;
        if (j.sinDesarrollo || !j.bloques.length) {
          // Una flecha sin valor (una cara sin armadura) no tiene nada que desarrollar
          if (fila.aprovechamiento !== null) malas.push(`${donde}: sin desarrollo`);
          continue;
        }
        const pide = o.desglose ? o.desglose(de, f, fila) : fila.comb !== undefined && !fila.regla && !SIN_ESFUERZOS[de]?.test(fila.id);
        if (pide && !j.solicitacion) malas.push(`${donde}: sin desglose`);
        const u = j.bloques.flatMap((b) => b.pasos).at(-1);
        if (u?.simbolo === "η" && !fila.informativa && fila.aprovechamiento !== null && !(Math.abs(u.num - fila.aprovechamiento) <= 1e-6 * Math.max(1, fila.aprovechamiento))) malas.push(`${donde}: acaba en ${u.num} y es ${fila.aprovechamiento}`);
      }
  return { malas, cuenta, vistas, conSismo };
}

/**
 * El ejemplo de la aplicación (o un proyecto dado), calculado por el worker y con lo de `armar` propuesto (por este orden: el punzonamiento
 * va con las losas).
 */
export async function abrirArmado(nombre: string | { modelo: ModeloFisico; obra?: ObraProyecto; armado?: ArmadoProyecto }, armar: readonly TipoJustificado[] = ["pilares", "vigas", "losas", "punzonamiento"]) {
  const wasm = readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm"));
  await iniciarNucleo(wasm);
  const nucleo = sha256(new Uint8Array(wasm));
  const texto = typeof nombre === "string" ? readFileSync(join(RAIZ, "validacion", "ejemplos", "app", `${nombre}.json`), "utf8") : JSON.stringify({ esquema: VERSION_ESQUEMA, ...nombre });
  const at = new Atendedor(nucleo);
  const pedir = async <T>(p: Pedido): Promise<T> => {
    const r = await at.atender(p, () => {});
    if (!r.ok) throw new Error(r.diagnosticos.map((x) => x.mensaje).join(" · "));
    return r.valor as T;
  };
  await pedir({ tipo: "abrir", texto });
  await pedir({ tipo: "calcular" });
  let armado: ArmadoProyecto | undefined = JSON.parse(texto).armado;
  for (const t of armar) armado = (await pedir<{ armado: ArmadoProyecto }>({ tipo: "armar", tipos: [t], ...(armado ? { armado } : {}), soloSinArmado: true })).armado;
  const fichas = async (de: TipoJustificado) => {
    const r: FichaComprobacion[] = [];
    for (const p of (await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de, armado })).partes) r.push(await pedir<FichaComprobacion>({ tipo: "comprobacion", de, clave: p.clave, armado }));
    return r;
  };
  const justificar = (de: TipoJustificado, clave: string, fila: FilaModulo) => at.atender({ tipo: "justificacion", de, clave, fila, armado }, () => {});
  /** La sesión del worker, para lo que no va por pedidos. */
  const sesion = () => (at as unknown as { sesion: Sesion }).sesion;
  return { pedir, fichas, justificar, armado, sesion };
}
