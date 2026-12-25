/**
 * Fase PL: por qué la lámina de una planta no es definitiva (sale con «BORRADOR»): no hay resultados
 * de este modelo, no hay nada armado o alguna de sus piezas no cumple o está sin comprobar. Sale de las
 * mismas comprobaciones que el informe de revisión (`ComprobacionesInforme`).
 */
import { deIdPunta } from "../comprobaciones/armado.ts";
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ComprobacionesInforme } from "../agente/informe.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";

/** Por planta (o de todas, con «*»), sus motivos. De cada pieza armada, además, cómo está (`claveViga`, `claveLosa`, `clavePilar`…): su lámina sólo depende de ellos. */
export type MotivosBorrador = Record<string, string[]>;
export const claveViga = (id: string) => `viga ${id}`;
export const claveBarra = (id: string) => `barra ${id}`;
export const claveLosa = (id: string) => `losa ${id}`;
export const clavePunzonamiento = (pilar: string, planta: string) => `punzonamiento ${pilar}/${planta}`;
/** De las demás piezas armadas, por el tipo de su comprobación. */
export const clavePilar = (id: string) => `pilar ${id}`;
export const claveZapata = (id: string) => `zapata ${id}`;
export const claveCorrida = (id: string) => `zapata corrida ${id}`;
export const claveMuro = (id: string) => `muro ${id}`;
export const claveEscalera = (id: string) => `escalera ${id}`;
export const claveAtado = (id: string) => `atado ${id}`;
export const claveEncepado = (id: string) => `encepado ${id}`;
const CLAVES: Readonly<Record<string, (id: string) => string>> = { losas: claveLosa, pilares: clavePilar, zapatas: claveZapata, zapatasCorridas: claveCorrida, muros: claveMuro, escaleras: claveEscalera, vigasCimentacion: claveAtado, encepados: claveEncepado };
export const FALLA = "No cumple.";
export const PENDIENTE = "Sin armar o sin comprobar.";

export function motivosBorrador(f: ModeloFisico, armado: ArmadoProyecto | undefined, comprobaciones: ComprobacionesInforme | null | "sin-resultados"): MotivosBorrador {
  if (comprobaciones === "sin-resultados") return { "*": ["El modelo no está calculado."] };
  if (!comprobaciones) return { "*": ["No hay nada armado ni comprobado."] };
  const orden = f.plantas.map((p) => p.id);
  const entre = (x: { desde: string; hasta: string }) => orden.slice(orden.indexOf(x.hasta), orden.indexOf(x.desde) + 1);
  const pilar = (id: string) => (f.pilares ?? []).find((p) => p.id === id);
  const plantasDe = (tipo: string, de: string): string[] => {
    // CO4-9: la punta de un muro, las de su muro
    const pieza = tipo === "punzonamiento" ? (deIdPunta(de)?.muro ?? de) : de;
    if (tipo === "zapatas" || tipo === "vigasCimentacion" || tipo === "encepados") {
      const p = pilar(pieza) ?? pilar(armado?.vigasCimentacion?.[pieza]?.de ?? "") ?? pilar(armado?.zapatasCombinadas?.[pieza]?.pilares[0] ?? "");
      // EP4: el encepado corrido de un muro, en la planta de su base
      const w = p ? undefined : (f.muros ?? []).find((x) => x.id === pieza);
      return p ? [p.desde] : w ? [w.desde] : [];
    }
    const e = (f.escaleras ?? []).find((x) => x.id === pieza);
    if (e) return entre(e);
    const m = (f.muros ?? []).find((x) => x.id === pieza);
    if (m) return tipo === "zapatasCorridas" ? [m.desde] : entre(m);
    const p = pilar(pieza);
    if (p) return entre(p);
    const b = (f.barras ?? []).find((x) => x.id === pieza);
    if (b) return [b.inicio.planta, b.fin.planta];
    const x = [...(f.vigas ?? []), ...(f.losas ?? []), ...(f.panos ?? [])].find((y) => y.id === pieza);
    return x ? [x.planta] : [];
  };
  const vigas = new Set((f.vigas ?? []).map((v) => v.id));
  const panos = new Set((f.panos ?? []).map((p) => p.id));
  const barras = new Set((f.barras ?? []).map((b) => b.id));
  const malas = new Map<string, string>();
  const mal = new Map<string, { fallan: Set<string>; pendientes: Set<string> }>();
  for (const { tipo, partes } of comprobaciones.tipos)
    for (const x of partes) {
      if (x.cumple || x.origen === "no-aplica") continue;
      const todas = plantasDe(tipo, x.pieza);
      // «N1 → N2» o «N2 · L1»: sólo las plantas de esa parte
      const nombradas = todas.filter((id) => x.parte.split(/ → | · /).includes(id));
      // Sin cumplir y sin nada pendiente, falla; si no, está sin armar o sin comprobar
      const falla = x.origen !== "sin-armado" && x.pendientes.length === 0;
      const claves = tipo === "vigas" && vigas.has(x.pieza) ? [claveViga(x.pieza)] : tipo === "vigas" && panos.has(x.pieza) ? [claveLosa(x.pieza)] : tipo === "vigas" && barras.has(x.pieza) ? [claveBarra(x.pieza)] : tipo === "punzonamiento" ? nombradas.map((id) => clavePunzonamiento(x.pieza, id)) : CLAVES[tipo] ? [CLAVES[tipo](x.pieza)] : [];
      for (const c of claves) if (malas.get(c) !== FALLA) malas.set(c, falla ? FALLA : PENDIENTE);
      for (const id of nombradas.length ? nombradas : todas.length ? todas : ["*"]) {
        const m = mal.get(id) ?? { fallan: new Set<string>(), pendientes: new Set<string>() };
        m[falla ? "fallan" : "pendientes"].add(x.pieza);
        mal.set(id, m);
      }
    }
  const r: MotivosBorrador = {};
  for (const [id, m] of mal) {
    for (const x of m.fallan) m.pendientes.delete(x);
    r[id] = textos([...m.fallan], [...m.pendientes]);
  }
  for (const [clave, t] of malas) r[clave] = [t];
  return r;
}

const lista = (s: readonly string[]) => `${s.slice(0, 8).join(", ")}${s.length > 8 ? ` y ${s.length - 8} más` : ""}`;
const textos = (fallan: readonly string[], pendientes: readonly string[]) => [...(fallan.length ? [`No cumplen: ${lista(fallan)}.`] : []), ...(pendientes.length ? [`Sin armar o sin comprobar: ${lista(pendientes)}.`] : [])];

/** Por qué no es definitiva una lámina que sólo dibuja estas vigas. */
export const motivosVigas = (m: Readonly<MotivosBorrador> | undefined, vigas: readonly string[]): string[] => motivosPiezas(m, vigas.map(claveViga));

/** Por qué no es definitiva una lámina que sólo dibuja estas piezas, por sus claves. */
export function motivosPiezas(m: Readonly<MotivosBorrador> | undefined, claves: readonly string[]): string[] {
  if (m?.["*"]?.length) return m["*"];
  // De una viga o una losa, su nombre; de un punzonamiento, lo que es
  const nombre = (c: string) => c.replace(/^(viga|barra|losa|pilar|muro|escalera) /, "").replace(/^atado /, "viga de cimentación ").replace(/^(zapata|zapata corrida|encepado) /, "$1 de ").replace(/^punzonamiento (.*)\/[^/]*$/, "punzonamiento de $1");
  const de = (t: string) => claves.filter((c) => m?.[c]?.[0] === t).map(nombre);
  return textos(de(FALLA), de(PENDIENTE));
}
