/**
 * Fase IN2 (`docs/fem3d/incendio.md` §8): de cada pieza de hormigón armado, las secciones que se comprueban
 * por las tablas del anejo C del DB SI (`hormigon.ts`), con su armado, su recubrimiento y lo cargada que está:
 *
 *  - **pilares** (C.2): el lado menor y todas las barras; una pieza traccionada en incendio no se comprueba
 *    (C.2.2(3): como acero revestido);
 *  - **vigas** (C.3): cada zona del vano con su armadura inferior. Tres caras expuestas con un forjado encima y
 *    las cuatro sin él. Una viga plana dentro de una losa maciza, por los dos lados, como losa en una
 *    dirección (C.2.3.3(4));
 *  - **losas** (C.4, en una dirección salvo que se escriba su relación de luces) y **reticulares** (C.5);
 *  - **muros** (C.2): las verticales de la cara expuesta; las dos caras, salvo la que da al terreno.
 *
 * El μfi de la tabla C.1 es Efi,d/Rfi,d,0 (SI 6 §6), con el resistente en frío y sin coeficientes de
 * seguridad: al menos 1,15 veces el de cálculo, porque manda el acero.
 */
import type { Consultas } from "../../compilador/consultas.ts";
import type { ModeloFisico, Vec2 } from "../../compilador/fisico.ts";
import { puntoEnRegion } from "../../compilador/poligonos.ts";
import { areaBarra, ARMADURAS_FORJADO, cercosEnPilar, SECCIONES_PILAR, type ArmadoForjado, type ArmadoTramoPilar, type ArmadoVanoViga, type BarrasCara, type DatosArmado, DATOS_ARMADO } from "../armado.ts";
import type { ArmadoMuro } from "../armadoMuros.ts";
import { cubre, type ComprobacionLosa } from "../comprobar/losas.ts";
import type { ComprobacionVano } from "../comprobar/vigas.ts";
import type { DemandasLosa, EstacionLosa } from "../demandas/losas.ts";
import { carasTierras } from "../demandas/muros.ts";
import { demandasPilarIncendio, type DemandasTramo } from "../demandas/pilares.ts";
import type { DemandasVano, DemandasViga } from "../demandas/vigas.ts";
import { forjadoSobre } from "../demandas/vigasAcero.ts";
import { recorrerVano } from "../madera/comprobar.ts";
import type { ContextoIncendio, Exigencia } from "./exigencia.ts";
import { exigenciaDe } from "./exigencia.ts";
import { incendioHormigon, type BarraFuego, type SeccionFuego } from "./hormigon.ts";
import { combinacionesIncendio, porEnsayo, proteccionDe, sinComprobar, type ResultadoIncendio } from "./resultado.ts";

/** Rfi,d,0 frente al resistente de cálculo: el acero deja de llevar su γs. */
export const RESISTENTE_EN_FRIO = 1.15;
/** Sin las combinaciones de incendio, la parte de un esfuerzo de ELU que como mucho hay en incendio: todas sus cargas, entre el γG. */
const PARTE_ELU = 1 / 1.35;
/** Parte de la armadura superior de los apoyos que sigue por el vano desde R 90: de la necesaria (C.2.3.1, C.2.3.3(2)) y, sobre pilares, de la que hay (C.2.3.3(3), C.2.3.4(2)). */
export const PARTE_NECESARIA = 0.25;
export const PARTE_SOBRE_PILARES = 0.2;

const mm = (x: number) => 1000 * x;
const pct = (x: number) => `${Math.floor(100 * x)} %`;
const recubrimientoDe = (d: DatosArmado | undefined) => d?.recubrimiento ?? DATOS_ARMADO.recubrimiento;
const calizo = (inc: ContextoIncendio | undefined) => inc?.obra?.aridos === "calizos";

// ─── Pilares ────────────────────────────────────────────────────────────────────────────────────

/** Axil de tracción en incendio desde el que un pilar ya no va por las tablas, kN. */
const TRACCION_NULA = 1;

export function incendioTramoHormigon(q: Consultas, pilar: string, t: DemandasTramo, k: number, a: ArmadoTramoPilar | undefined, datos: DatosArmado | undefined, inc: ContextoIncendio, e: Exigencia): ResultadoIncendio {
  const prot = proteccionDe(inc, pilar, "pilares");
  if (prot?.tipo === "ensayo") return porEnsayo(e, prot);
  const s = t.seccion;
  if (s.forma !== "rectangular" && s.forma !== "circular") return sinComprobar(e, "su sección no es rectangular ni circular");
  if (!a) return sinComprobar(e, "no tiene armado");
  const di = demandasPilarIncendio(q, pilar);
  const ti = di.valido ? di.valor.tramos[k] : undefined;
  if (!ti) return sinComprobar(e, "no hay combinaciones de incendio");
  // En las demandas, N > 0 tracciona
  const partes = ti.trozos ?? [ti];
  if (partes.some((x) => [...x.cabeza.demandas, ...(x.centro?.demandas ?? []), ...(x.interior ?? []), ...x.base.demandas].some((d) => d.esfuerzos[0]! > TRACCION_NULA))) return sinComprobar(e, "en incendio trabaja a tracción, y el DB SI pide comprobarlo como acero revestido (C.2.2(3))");
  const lado = s.forma === "circular" ? mm(s.D) : mm(Math.min(s.b, s.h));
  const cerco = Math.min(...SECCIONES_PILAR.map((x) => cercosEnPilar(a, x).diametro));
  const grupos = s.forma === "circular" ? (a.anillo ? [a.anillo] : []) : [...(a.esquinas ? [{ n: 4, diametro: a.esquinas }] : []), ...(a.caraB ? [{ n: 2 * a.caraB.n, diametro: a.caraB.diametro }] : []), ...(a.caraH ? [{ n: 2 * a.caraH.n, diametro: a.caraH.diametro }] : [])];
  const barras: BarraFuego[] = grupos.filter((g) => g.n > 0).map((g) => ({ As: g.n * areaBarra(g.diametro), eje: recubrimientoDe(datos) + cerco + g.diametro / 2 }));
  if (!barras.length) return sinComprobar(e, "no tiene barras");
  const area = s.forma === "circular" ? (Math.PI * mm(s.D) ** 2) / 4 : mm(s.b) * mm(s.h);
  const avisos: string[] = [];
  // C.2.2(2): con más del 2 % y más de R 90, la armadura en todas las caras
  if (s.forma === "rectangular" && e.resistencia > 90 && barras.reduce((x, y) => x + y.As, 0) > 0.02 * area && !!a.caraB?.n !== !!a.caraH?.n) avisos.push("Con más del 2 % de armadura y más de R 90, las barras tienen que ir repartidas en las cuatro caras (C.2.2(2)), y dos no llevan intermedias.");
  if (lado < 250) avisos.push("Un pilar hecho en obra de menos de 250 mm de lado no entra en las tablas del DB SI sin más (llamada 2 de la tabla C.2).");
  return incendioHormigon([{ tipo: "soporte", b: lado, barras, avisos }], e, prot);
}

// ─── Vigas ──────────────────────────────────────────────────────────────────────────────────────

/** Las barras de una cara en una zona del vano: la superior de un apoyo puede ser otra que la corrida. */
const inferiorDeZona = (a: ArmadoVanoViga, _zona: string): BarrasCara => a.inferior;
const superiorDeZona = (a: ArmadoVanoViga, zona: string): BarrasCara => (zona === "inicio" ? a.superiorInicio : zona === "fin" ? a.superiorFin : undefined) ?? a.superior;
const gruposDe = (b: BarrasCara): readonly BarrasCara[] => [b];

/** El punto y la dirección a s m del principio de una polilínea. */
function puntoEn(puntos: readonly Vec2[], s: number): { p: Vec2; u: Vec2 } {
  let r = s;
  for (let i = 1; i < puntos.length; i++) {
    const [a, b] = [puntos[i - 1]!, puntos[i]!];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (r <= l || i === puntos.length - 1) {
      const u: Vec2 = [(b[0] - a[0]) / (l || 1), (b[1] - a[1]) / (l || 1)];
      return { p: [a[0] + r * u[0], a[1] + r * u[1]], u };
    }
    r -= l;
  }
  return { p: puntos[0]!, u: [1, 0] };
}

/** C.2.3.3(4): una viga no más alta que las losas macizas que tiene a los dos lados sólo da al fuego por debajo. */
export function vigaEnLosa(m: ModeloFisico, viga: string, desde: number, hasta: number, b: number, h: number): boolean {
  const v = m.vigas?.find((x) => x.id === viga);
  if (!v || v.posicion === "peraltada") return false;
  const losas = (m.losas ?? []).filter((l) => l.planta === v.planta && !l.reticular && l.espesor >= h - 1e-6);
  if (!losas.length) return false;
  return [0.1, 0.3, 0.5, 0.7, 0.9].every((f) => {
    const { p, u } = puntoEn(v.puntos, desde + f * (hasta - desde));
    return [1, -1].every((lado) => losas.some((l) => puntoEnRegion([p[0] - lado * (b / 2 + 0.1) * u[1], p[1] + lado * (b / 2 + 0.1) * u[0]], { contorno: l.contorno, huecos: l.huecos ?? [] })));
  });
}

/** ¿Recibe el vano alguna carga concentrada: otra viga, un pilar que arranca de ella o una puntual? (C.2.1(2): la corrección por μfi < 0,6 es para cargas repartidas.) */
export function conCargaConcentrada(m: ModeloFisico, viga: string, desde: number, hasta: number): boolean {
  const v = m.vigas?.find((x) => x.id === viga);
  if (!v) return false;
  const dentro = (p: readonly number[]) => {
    let s0 = 0;
    for (let i = 1; i < v.puntos.length; i++) {
      const [a, b] = [v.puntos[i - 1]!, v.puntos[i]!];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const t = l > 0 ? ((p[0]! - a[0]) * (b[0] - a[0]) + (p[1]! - a[1]) * (b[1] - a[1])) / l : -1;
      if (t >= 0 && t <= l && s0 + t > desde + 0.05 && s0 + t < hasta - 0.05 && Math.hypot(p[0]! - a[0] - (t * (b[0] - a[0])) / l, p[1]! - a[1] - (t * (b[1] - a[1])) / l) < 0.15) return true;
      s0 += l;
    }
    return false;
  };
  return (
    (m.vigas ?? []).some((x) => x.id !== viga && x.planta === v.planta && (dentro(x.puntos[0]!) || dentro(x.puntos[x.puntos.length - 1]!))) ||
    (m.pilares ?? []).some((p) => p.desde === v.planta && dentro([p.x, p.y])) ||
    (m.barras ?? []).some((x) => [x.inicio, x.fin].some((y) => y.planta === v.planta && dentro([y.x, y.y]))) ||
    (m.cargas ?? []).some((c) => c.tipo === "puntual" && c.planta === v.planta && dentro([c.x, c.y]))
  );
}

export function incendioVanoHormigon(q: Consultas, d: DemandasViga, v: DemandasVano, a: ArmadoVanoViga | undefined, c: ComprobacionVano | null, datos: DatosArmado | undefined, inc: ContextoIncendio, e: Exigencia): ResultadoIncendio | undefined {
  // Sobre una losa de cimentación no hay fuego debajo
  if (v.sobreCimentacion) return undefined;
  const prot = proteccionDe(inc, d.viga, "vigas");
  if (prot?.tipo === "ensayo") return porEnsayo(e, prot);
  const sc = d.seccion;
  if (sc.forma !== "rectangular") return sinComprobar(e, "su sección no es rectangular");
  if (!a) return sinComprobar(e, "no tiene armado");
  const cj = combinacionesIncendio(q);
  if (!cj.valido) return sinComprobar(e, `no hay combinaciones de incendio (${cj.diagnosticos.map((x) => x.mensaje).join(" ")})`);
  /** De cada zona, el mayor momento en incendio de cada signo. */
  const Mfi: Record<string, { inf: number; sup: number }> = {};
  const r = recorrerVano(q, d.viga, v.indice, cj.valor, d.axilSinValor, (z, x) => {
    const m = (Mfi[z] ??= { inf: 0, sup: 0 });
    m.inf = Math.max(m.inf, x.esfuerzos[4]!);
    m.sup = Math.max(m.sup, -x.esfuerzos[4]!);
  });
  if (!r.valido) return sinComprobar(e, "sus esfuerzos no se pueden leer");
  const [b, h] = [mm(sc.b), mm(sc.h)];
  const plana = vigaEnLosa(q.fisico, d.viga, v.desde, v.hasta, sc.b, sc.h);
  const escritas = inc.piezas?.[d.viga]?.caras;
  const arriba = escritas ? escritas.includes("superior") : !forjadoSobre(q, d.viga, v.desde, v.hasta);
  const tipo = plana && !escritas ? "losaUnaDireccion" : arriba ? "vigaTodasCaras" : "vigaTresCaras";
  const concentrada = conCargaConcentrada(q.fisico, d.viga, v.desde, v.hasta);
  const cerco = Math.min(...[a.cercos, a.cercosInicio, a.cercosFin].flatMap((x) => (x ? [x.diametro] : [])));
  const util = (zona: string, cara: "inf" | "sup", filas = /-(bending|flexotraccion)$/) => c?.filas.reduce((m, f) => (f.zona === zona && f.id.startsWith(`${zona}/${cara}-`) && filas.test(f.id) ? Math.max(m, f.aprovechamiento) : m), 0) ?? 0;
  // Desde R 90, la superior corrida: un cuarto de la necesaria en los apoyos, hasta el tercio de la luz
  const corrida = a.superior.n * areaBarra(a.superior.diametro);
  let sinNegativos: string | undefined;
  for (const zona of ["inicio", "fin"] as const) {
    const As = gruposDe(superiorDeZona(a, zona)).reduce((x, g) => x + g.n * areaBarra(g.diametro), 0);
    const pide = PARTE_NECESARIA * As * Math.min(1, util(zona, "sup"));
    if (corrida < pide - 1e-6) sinNegativos = `la superior corrida es el ${pct(corrida / (pide / PARTE_NECESARIA))} de la necesaria en el apoyo, y desde R 90 ha de seguir al menos el 25 % (C.2.3.1)`;
  }
  const seccionDe = (z: DemandasVano["zonas"][number], cara: "inf" | "sup"): SeccionFuego => {
    const grupos = gruposDe(cara === "inf" ? inferiorDeZona(a, z.zona) : superiorDeZona(a, z.zona));
    const elu = cara === "inf" ? z.positivo.valor : -z.negativo.valor;
    // El resistente de la zona, del momento de ELU y su aprovechamiento
    const u = util(z.zona, cara, /-bending$/);
    const conAxil = util(z.zona, cara, /-flexotraccion$/);
    const mufi = Math.max(u > 0 && Number.isFinite(u) && elu > 0 ? ((Mfi[z.zona]?.[cara] ?? 0) * u) / (RESISTENTE_EN_FRIO * elu) : 0, Number.isFinite(conAxil) ? (PARTE_ELU * conAxil) / RESISTENTE_EN_FRIO : 1);
    return {
      tipo,
      b: tipo === "losaUnaDireccion" ? h : b,
      h,
      // Las corridas llevan las dos barras de esquina
      barras: grupos.map((g, i) => ({ As: g.n * areaBarra(g.diametro), eje: recubrimientoDe(datos) + cerco + g.diametro / 2, ...(i === 0 ? { esquina: Math.min(1, 2 / g.n) } : {}) })),
      mufi: concentrada ? Math.max(0.6, mufi) : mufi,
      ...(calizo(inc) ? { aridoCalizo: true } : {}),
      ...(sinNegativos ? { sinNegativos } : {}),
    };
  };
  // La tabla es de la armadura inferior traccionada. En un voladizo, o con la cara de arriba al fuego, la que
  // tracciona y se calienta es también la superior: sus barras de esquina están a esa distancia de los lados
  const superior = arriba || !!v.flecha?.voladizo;
  return incendioHormigon(
    v.zonas.flatMap((z) => [seccionDe(z, "inf"), ...(superior && -z.negativo.valor > 0 ? [seccionDe(z, "sup")] : [])]),
    e,
    prot,
  );
}

// ─── Losas ──────────────────────────────────────────────────────────────────────────────────────

/** El incendio de una losa maciza o reticular; undefined si va sobre el terreno. */
export function incendioLosaHormigon(q: Consultas, d: DemandasLosa, a: ArmadoForjado | undefined, c: ComprobacionLosa | null, datos: DatosArmado | undefined, inc: ContextoIncendio, e: Exigencia): ResultadoIncendio | undefined {
  if (d.cimentacion) return undefined;
  const prot = proteccionDe(inc, d.losa, "losas");
  if (prot?.tipo === "ensayo") return porEnsayo(e, prot);
  if (!a || !c) return sinComprobar(e, "no tiene armado");
  const cj = combinacionesIncendio(q);
  if (!cj.valido) return sinComprobar(e, `no hay combinaciones de incendio (${cj.diagnosticos.map((x) => x.mensaje).join(" ")})`);
  const losa = q.fisico.losas?.find((l) => l.id === d.losa);
  // El μfi: de cada estación, su momento en incendio frente al resistente de lo que la arma
  const clave = (arm: string, seccion: string, refs: readonly number[]) => `${arm}|${seccion}|${refs.join(",")}`;
  const MRd = new Map<string, number>();
  for (const f of c.filas) if (f.resistente !== undefined && f.armadura?.endsWith("inf")) MRd.set(clave(f.armadura, f.seccion, f.refuerzos), Math.min(MRd.get(clave(f.armadura, f.seccion, f.refuerzos)) ?? Infinity, f.resistente));
  let mufi = 0;
  for (const x of d.direcciones) {
    const arm = x.direccion === 1 ? "x-inf" : "y-inf";
    const porFranja = new Map<string, EstacionLosa[]>();
    for (const s of x.estaciones) if (s.inferior > 0) (porFranja.get(s.franja) ?? porFranja.set(s.franja, []).get(s.franja)!).push(s);
    for (const [franja, es] of porFranja) {
      const w = q.armadoFranja(franja, cj.valor.factores);
      for (const s of es) {
        const refs = (a.refuerzos ?? []).flatMap((r, i) => (r.armadura === arm && cubre(r, s) ? [i] : []));
        const m = MRd.get(clave(arm, s.seccion, refs));
        if (m === undefined || !(m > 0)) continue;
        // Con tracción de membrana (o si no se leen), lo de ELU entre el γG: nunca menos que lo de incendio
        const M = w.valido && !s.axil ? w.valor[s.indice]!.inferior : PARTE_ELU * s.inferior;
        mufi = Math.max(mufi, M / (RESISTENTE_EN_FRIO * m));
      }
    }
  }
  for (const f of c.filas) if (d.inclinada && f.resistente !== undefined && f.armadura?.endsWith("inf") && Number.isFinite(f.aprovechamiento)) mufi = Math.max(mufi, (PARTE_ELU * f.aprovechamiento) / RESISTENTE_EN_FRIO);
  // La barra inferior más cercana a la cara: la dirección X va por fuera
  const phi = Math.min(a.base["x-inf"].diametro, ...(a.refuerzos ?? []).filter((r) => r.armadura === "x-inf").map((r) => r.barras.diametro));
  const barras: BarraFuego[] = [{ As: 1, eje: recubrimientoDe(datos) + phi / 2 }];
  const sinNegativos = superiorCorrida(d, a, c);
  const luces = inc.piezas?.[d.losa]?.relacionLuces;
  return incendioHormigon(
    [
      {
        ...(d.reticular
          ? { tipo: "forjadoBidireccional" as const, b: mm(d.reticular.nervio), casetonResistente: ["hormigon", "ceramica"].includes(losa?.reticular?.caseton ?? "hormigon") }
          : { tipo: luces !== undefined && luces <= 2 ? ("losaDosDirecciones" as const) : ("losaUnaDireccion" as const), b: mm(d.espesor), ...(luces !== undefined ? { relacionLuces: luces } : {}) }),
        h: mm(d.espesor),
        techo: true,
        barras,
        mufi,
        ...(calizo(inc) ? { aridoCalizo: true } : {}),
        ...(sinNegativos ? { sinNegativos } : {}),
      },
    ],
    e,
    prot,
  );
}

/** Desde R 90, la armadura superior que sigue por todo el vano (la base) frente a la de los apoyos, por dirección. */
function superiorCorrida(d: DemandasLosa, a: ArmadoForjado, c: ComprobacionLosa): string | undefined {
  const s = d.reticular ? mm(d.reticular.intereje) : 1000;
  /** mm² por metro. */
  const As = (b: { n?: number; diametro: number; separacion?: number }) => (b.n !== undefined ? (b.n * areaBarra(b.diametro) * 1000) / s : (areaBarra(b.diametro) * 1000) / (b.separacion ?? Infinity));
  const sobrePilares = d.abacos.length > 0 || d.direcciones.some((x) => x.estaciones.some((y) => y.tipo === "cara"));
  const sobreLineas = d.direcciones.some((x) => x.estaciones.some((y) => y.tipo === "apoyo"));
  let peor: { parte: number; pide: string; arm: string } | null = null;
  for (const arm of ARMADURAS_FORJADO) {
    if (!arm.endsWith("sup")) continue;
    const base = As(a.base[arm]);
    for (const f of c.filas) {
      if (f.armadura !== arm || f.resistente === undefined) continue;
      const hay = (f.seccion === "abaco" && a.abacos ? As(a.abacos[arm]) : base) + f.refuerzos.reduce((x, i) => x + As(a.refuerzos![i]!.barras), 0);
      const necesaria = hay * Math.min(1, f.aprovechamiento);
      const mirar = (parte: number, minimo: number, pide: string) => {
        if (parte < minimo - 1e-9 && (!peor || parte / minimo < peor.parte)) peor = { parte: parte / minimo, pide, arm };
      };
      if (sobreLineas && necesaria > 0) mirar(base / necesaria, PARTE_NECESARIA, `la superior corrida (${arm}) es el ${pct(base / necesaria)} de la necesaria en los apoyos, y desde R 90 ha de seguir al menos el 25 %`);
      if (sobrePilares) mirar(base / hay, PARTE_SOBRE_PILARES, `la superior corrida (${arm}) es el ${pct(base / hay)} de la que hay sobre los pilares, y desde R 90 ha de seguir al menos el 20 %`);
    }
  }
  return peor ? `${(peor as { pide: string }).pide} (${d.reticular ? "C.2.3.4(2)" : "C.2.3.3"})` : undefined;
}

// ─── Muros ──────────────────────────────────────────────────────────────────────────────────────

/** La mayor R que se le pide a un muro, planta a planta (la de cada altura es la de la planta a la que llega). */
export function exigenciaMuro(m: ModeloFisico, inc: ContextoIncendio | undefined, muro: string): Exigencia | null {
  const w = m.muros?.find((x) => x.id === muro);
  if (!w) return null;
  const k = (id: string) => m.plantas.findIndex((p) => p.id === id);
  let peor: Exigencia | null = null;
  // Las plantas, de arriba abajo: de la cabeza hasta la de encima de la base
  for (let i = k(w.hasta); i >= 0 && i < k(w.desde); i++) {
    const e = exigenciaDe(m, inc, muro, { planta: m.plantas[i]!.id });
    if (e && e.resistencia > 0 && (!peor || e.resistencia > peor.resistencia)) peor = e;
  }
  return peor;
}

/** El tramo de un muro cuya base tira en alguna combinación de incendio, si lo hay (la suma de sus franjas verticales). */
function tramoTraccionado(q: Consultas, muro: string): number | null {
  const cj = combinacionesIncendio(q);
  const fr = q.franjasMuro(muro);
  if (!cj.valido || !fr.valido) return null;
  const N = new Map<number, number[]>();
  for (const f of fr.valor) {
    if (f.direccion !== "vertical") continue;
    const d = q.demandasFranjaMuro(f.id, cj.valor.factores);
    const est = q.franjaMuro(f.id);
    if (!d.valido || !est.valido) continue;
    // Sobre una puerta la franja no llega a la base
    const [e0, base] = [est.valor.estaciones[0], d.valor[0]];
    if (!e0 || !base?.valido || Math.abs(e0.l - f.l0) > 1e-6) continue;
    const suma = N.get(f.tramo) ?? N.set(f.tramo, cj.valor.factores.map(() => 0)).get(f.tramo)!;
    cj.valor.factores.forEach((_, k) => (suma[k]! += base.nMas[k]! * e0.anchoEnMuro));
  }
  for (const [t, ns] of [...N].sort((x, y) => x[0] - y[0])) if (ns.some((n) => n > TRACCION_NULA)) return t;
  return null;
}

export function incendioMuroHormigon(q: Consultas, muro: string, a: ArmadoMuro | undefined, datos: DatosArmado | undefined, inc: ContextoIncendio, e: Exigencia): ResultadoIncendio {
  const prot = proteccionDe(inc, muro, "muros");
  if (prot?.tipo === "ensayo") return porEnsayo(e, prot);
  if (!a) return sinComprobar(e, "no tiene armado");
  const w = q.fisico.muros!.find((x) => x.id === muro)!;
  const tierras = carasTierras(q.fisico, muro);
  const escritas = inc.piezas?.[muro]?.caras;
  const caras = (["izquierda", "derecha"] as const).filter((c) => (escritas ? escritas.includes(c) : !tierras.includes(c)));
  // Con tierra a los dos lados no hay fuego (un muro enterrado): no se le pide nada que comprobar
  if (!caras.length) return sinComprobar(e, "ninguna de sus caras da al fuego: revise sus caras expuestas");
  const tira = tramoTraccionado(q, muro);
  if (tira !== null) return sinComprobar(e, `en incendio, su tramo ${tira + 1} trabaja a tracción, y el DB SI pide comprobarlo como acero revestido (C.2.2(3))`);
  return incendioHormigon(
    caras.map((c): SeccionFuego => ({
      tipo: caras.length === 2 ? "muroDosCaras" : "muroUnaCara",
      b: mm(w.espesor),
      // Las verticales van por dentro de las horizontales (MU3-a)
      barras: [{ As: 1, eje: recubrimientoDe(datos) + a.horizontal[c].diametro + a.vertical[c].diametro / 2 }],
    })),
    e,
    prot,
  );
}
