/**
 * Informe de revisión (A3, regla A3 de `docs/fem3d/agente.md`): lo que el ingeniero revisa antes de
 * dar por bueno un resultado (sin firma: decisión del usuario, 2026-11-05). Va ligado a la huella:
 * si el modelo cambia, deja de valer.
 *
 * Contiene las comprobaciones de sensatez con sus avisos, el resumen del modelo, las cargas por
 * planta, el desglose del peso propio, la bajada tributaria, las hipótesis y los avisos del
 * compilador y del cálculo. Se arma como un documento (`Bloque[]`) y se escribe en Markdown y en
 * HTML. No lleva fecha ni nada que no salga del proyecto y de su cálculo, así que es determinista y
 * su sha256 se puede reproducir.
 *
 * Puro: entran los datos y salen textos.
 */
import { resolverOpciones } from "../compilador/fisico.ts";
import { sha256 } from "../compilador/huella.ts";
import type { Diagnostico } from "../motor/diagnosticos.ts";
import type { ModosAgente, Resumen, SegundoOrdenAgente, SismoAgente } from "./consultas.ts";
import type { VientoCalculado } from "../compilador/viento.ts";
import { gruposDecisiones } from "../compilador/motivosViento.ts";
import { cpeNeto } from "../compilador/vientoCaras.ts";
import { fraccionInclinacion, type ImperfeccionCalculada } from "../compilador/imperfeccion.ts";
import type { ResultadoIncendio } from "../comprobaciones/incendio/resultado.ts";
import type { Proyecto } from "./proyecto.ts";
import { num, separacion, type Comprobacion, type SensatezModelo } from "./sensatez.ts";
import type { SensatezResultados } from "./sensatezResultados.ts";

export type Bloque =
  | { tipo: "titulo"; nivel: 1 | 2 | 3; texto: string }
  | { tipo: "parrafo"; texto: string }
  | { tipo: "lista"; items: string[] }
  | { tipo: "tabla"; cabecera: string[]; filas: string[][]; numericas?: number[] }
  /** Figura (A4): su SVG va en el HTML; en el Markdown, su título y el sha256 del SVG. */
  | { tipo: "figura"; titulo: string; svg: string };

/** Avisos que se listan de cada comprobación en el informe; del resto se dice cuántos hay. */
export const AVISOS_POR_COMPROBACION = 25;
/** Tramos de pilar de la bajada tributaria que se listan (los que más se separan). */
export const TRAMOS_TRIBUTARIA = 12;

/** Reacciones de un objeto con base (pilar, muro, apoyo o apoyo lineal) en su punto, por caso: [Fx, Fy, Fz, Mx, My, Mz] (6·nc). */
export interface ReaccionBase {
  id: string;
  tipo: "pilar" | "muro" | "apoyo" | "apoyo lineal" | "losa de cimentación";
  punto: readonly number[];
  R: ArrayLike<number>;
  /** MU2: en un muro, la reacción vertical por metro de la base de cada tramo, por caso (kN/m, > 0 comprime): la media y la ventana de 1 m de más compresión. */
  porMetro?: { tramo: number; largo: number; media: ArrayLike<number>; maximo: ArrayLike<number> }[];
}

/** Partes de comprobación que se listan en el informe (las que no cumplen o no tienen armado primero); del resto se dice cuántas hay. */
export const PARTES_COMPROBACION = 40;

/** Una parte comprobada (un tramo de pilar, un vano, una losa, una unión de pilar y losa, una zapata), la de la tabla de Comprobación. */
export interface ParteInforme {
  /** «N1 → N2», «vano 1 · P1 – P2», «maciza», «N2 · L1», «centrada». */
  parte: string;
  pieza: string;
  origen: "proyecto" | "propuesto" | "sin-armado" | "sin-armadura" | "no-aplica" | "acero" | "madera" | "fabrica";
  texto?: string;
  cumple: boolean;
  aprovechamiento: number | null;
  /** La comprobación que manda, con su artículo, su combinación y dónde. */
  manda?: { descripcion: string; articulo: string; comb?: string; lugar?: string };
  /** Lo que queda sin comprobar, en palabras. */
  pendientes: readonly string[];
  /** Fase IN: su resistencia al fuego, si se le pide alguna. */
  incendio?: ResultadoIncendio;
}

/**
 * CO6: las comprobaciones del armado del proyecto (`fem comprobar`, la pestaña Comprobación), por tipo
 * y en el orden del modelo, y los avisos de las comprobaciones.
 */
export interface ComprobacionesInforme {
  /** `vigasCimentacion` (CO5-j): las centradoras y las de atado, que se comprueban con las zapatas. */
  tipos: { tipo: "pilares" | "vigas" | "losas" | "punzonamiento" | "muros" | "zapatas" | "zapatasCorridas" | "vigasCimentacion" | "encepados" | "escaleras"; partes: readonly ParteInforme[] }[];
  avisos: readonly string[];
}

export interface DatosInforme {
  proyecto: Proyecto;
  /** Cargas en cimentación: las reacciones de cada pilar, muro y apoyo con base, en el orden del modelo. */
  cimentacion: readonly ReaccionBase[];
  huella: string;
  /** sha256 del núcleo WASM con el que se calculó. */
  motor: string;
  resumen: Resumen;
  hipotesis: readonly string[];
  /** Avisos del compilador y del cálculo (ya con ids físicos). */
  diagnosticos: readonly Diagnostico[];
  /** Equilibrio de cada caso (relativo). */
  equilibrio: readonly { id: string; fuerzas: number; momentos: number }[];
  modelo: SensatezModelo;
  resultados: SensatezResultados;
  /** Figuras del render (A4): la planta del modelo y la uz de las losas de cada planta. */
  figuras?: readonly { titulo: string; svg: string }[];
  /** VS4: las acciones del programa, si las hay: el viento por plantas, las masas y los modos, y el sismo por espectros. */
  programa?: { viento: VientoCalculado | null; modos: ModosAgente | null; sismo: SismoAgente | null; imperfeccion?: ImperfeccionCalculada | null; segundoOrden?: SegundoOrdenAgente | null };
  /** CO6: las comprobaciones del armado del proyecto (sólo si tiene armado). `"pendiente"`: sólo en la Revisión de la app, mientras se comprueban. */
  comprobaciones?: ComprobacionesInforme | "pendiente";
}

const NOMBRE_TIPO: Record<ComprobacionesInforme["tipos"][number]["tipo"], string> = { pilares: "Pilares (tramos)", encepados: "Encepados de micropilotes", vigas: "Vigas (vanos)", losas: "Losas", punzonamiento: "Punzonamiento (uniones)", muros: "Muros", zapatas: "Zapatas", zapatasCorridas: "Zapatas corridas", vigasCimentacion: "Vigas de cimentación", escaleras: "Escaleras" };

type EstadoParte = "sin comprobar" | "no se comprueba" | "sin armado" | "no cumple" | "cumple, con algo sin comprobar" | "cumple";

/** El estado de una parte en palabras (el de la tabla de Comprobación). */
export function estadoParte(x: ParteInforme): EstadoParte {
  if (x.origen === "no-aplica") return "no se comprueba";
  if (x.origen === "sin-armado") return "sin armado";
  if (x.origen === "fabrica" && !x.cumple && x.aprovechamiento === null) return "sin comprobar";
  if (!x.cumple) return "no cumple";
  return x.pendientes.length ? "cumple, con algo sin comprobar" : "cumple";
}

const ESTADO: Record<Comprobacion["estado"], string> = { bien: "bien", avisos: "AVISOS", "no-aplica": "no aplica", pendiente: "pendiente" };
const kN = (x: number) => num(x, 4);
const pct = (x: number) => `${num(100 * x, 1)} %`;

export function documentoInforme(d: DatosInforme): Bloque[] {
  const b: Bloque[] = [];
  const titulo = (nivel: 1 | 2 | 3, texto: string) => b.push({ tipo: "titulo", nivel, texto });
  const parrafo = (texto: string) => b.push({ tipo: "parrafo", texto });
  const comprobaciones = [...d.modelo.comprobaciones, ...d.resultados.comprobaciones];
  const conAvisos = comprobaciones.filter((c) => c.estado === "avisos");
  const nAvisos = conAvisos.reduce((s, c) => s + c.avisos.length, 0);
  const otros = d.diagnosticos.filter((x) => x.severidad !== "info");
  // Sólo en la Revisión de la app, mientras llega el peso propio calculado (el informe final no lo lleva)
  const pendientes = comprobaciones.filter((c) => c.estado === "pendiente");
  const yPendientes = pendientes.length ? ` Pendiente: ${pendientes.map((c) => c.titulo.toLowerCase()).join("; ")}.` : "";

  // P-31: el veredicto, lo primero; la huella y el núcleo, al final (Identidad), que al ingeniero no le dicen nada al abrirlo
  titulo(1, `Informe de revisión${d.proyecto.nombre ? `: ${d.proyecto.nombre}` : ""}`);

  titulo(2, "Veredicto");
  const eq = Math.max(0, ...d.equilibrio.map((e) => Math.max(e.fuerzas, e.momentos)));
  b.push({
    tipo: "lista",
    items: [
      conAvisos.length ? `${nAvisos} ${nAvisos === 1 ? "aviso" : "avisos"} de sensatez en ${conAvisos.length} de ${comprobaciones.length} comprobaciones: ${conAvisos.map((c) => c.titulo.toLowerCase()).join("; ")}.${yPendientes}` : `Ningún aviso de sensatez en las ${comprobaciones.length} comprobaciones (${comprobaciones.filter((c) => c.estado === "no-aplica").length} no aplican a este modelo).${yPendientes}`,
      otros.length ? `${otros.length} ${otros.length === 1 ? "aviso" : "avisos"} del compilador y del cálculo (al final).` : "Ningún aviso del compilador ni del cálculo.",
      `Equilibrio de cargas y reacciones: ${num(eq, 2)} relativo como máximo (tiene que ser ≤ 1e-9).`,
      ...(d.comprobaciones === "pendiente" ? ["Comprobaciones del armado: en curso."] : d.comprobaciones ? [veredictoArmado(d.comprobaciones)] : []),
    ],
  });

  titulo(2, "Comprobaciones de sensatez");
  parrafo("Son avisos de orden de magnitud sobre el modelo, no comprobaciones de norma. Un aviso puede ser legítimo (una transición, un voladizo): el ingeniero lo revisa y decide.");
  parrafo(`Casos gravitatorios: ${d.resultados.gravedad.join(", ") || "ninguno"}. Combinaciones: flechas, ${d.resultados.combinaciones.flechas}; desplomes, ${d.resultados.combinaciones.desplomes}; axil reducido, ${d.resultados.combinaciones.axil}.`);
  b.push({ tipo: "tabla", cabecera: ["Comprobación", "Avisa si", "Estado", "Lo peor"], filas: comprobaciones.map((c) => [c.titulo, c.umbral, c.estado === "avisos" ? `${ESTADO.avisos} (${c.avisos.length})` : ESTADO[c.estado], c.peor ?? "—"]) });
  if (conAvisos.length) {
    titulo(3, "Avisos");
    for (const c of conAvisos) {
      parrafo(`${c.titulo} (${c.codigo}):`);
      const items = c.avisos.slice(0, AVISOS_POR_COMPROBACION).map((a) => a.mensaje);
      if (c.avisos.length > AVISOS_POR_COMPROBACION) items.push(`… y ${c.avisos.length - AVISOS_POR_COMPROBACION} más.`);
      b.push({ tipo: "lista", items });
    }
  }

  // ─── Modelo ────────────────────────────────────────────────────────────────────────────────
  const r = d.resumen;
  titulo(2, "Modelo");
  parrafo(
    `Objetos: ${Object.entries(r.objetos)
      .map(([k, v]) => `${v} ${k}`)
      .join(", ")}. Modelo analítico: ${r.analitico.nudos} nudos, ${r.analitico.barras} barras y ${r.analitico.laminas} láminas.`,
  );
  b.push({
    tipo: "tabla",
    cabecera: ["Planta", "Cota (m)", "Altura desde la de debajo (m)", "Diafragma", "Tramos de pilar", "Vigas", "Losas y paños (m²)", "Muros"],
    numericas: [1, 2],
    // La altura de una planta es la de su tramo de debajo, como en la app (el resumen da la que hay hasta la de encima)
    filas: r.plantas.map((p, i) => [
      p.id,
      num(p.cota, 4),
      r.plantas[i + 1]?.altura == null ? "—" : num(r.plantas[i + 1]!.altura!, 4),
      p.diafragma === "rigido" ? "rígido" : "ninguno",
      p.pilares
        ? Object.entries(p.pilares)
            .map(([s, n]) => `${n} ${s}`)
            .join(", ")
        : "—",
      p.vigas ? `${p.vigas.n} (${num(p.vigas.m)} m)` : "—",
      [...(p.losas ?? []).map((l) => `${l.id} ${l.tipo} e = ${num(l.espesor)}: ${num(l.m2, 4)}`), ...(p.panos ?? []).map((x) => `${x.id}: ${num(x.m2, 4)}`)].join("; ") || "—",
      p.muros ? `${p.muros.n} (${num(p.muros.m)} m)` : "—",
    ]),
  });
  const op = resolverOpciones(d.proyecto.opciones);
  parrafo(
    `Opciones efectivas: ε_geom ${num(op.epsGeom)} m, ε_snap ${num(op.epsSnap)} m, zona rígida ${num(op.factorZonaRigida)} (pilares ${num(op.factorZonaRigidaPilares)}), nudos del forjado en su ${op.planoForjado === "superior" ? "cara superior" : "plano medio"}, vigas planas en un reticular ×${num(op.rigidezVigasPlanas)} en flexión, cortante ${op.cortante ? "sí" : "no"}, malla ${num(op.tamanoMalla)} m, rejilla ${op.rejilla ? "sí" : "no"}, torsión de equilibrio ${op.torsionEquilibrio ? "sí" : "no"}, modificadores ${JSON.stringify(op.modificadores)}.`,
  );

  // ─── Cargas ────────────────────────────────────────────────────────────────────────────────
  titulo(2, "Cargas");
  b.push({
    tipo: "tabla",
    cabecera: ["Caso", "Acción", "Peso propio", "ΣFx (kN)", "ΣFy (kN)", "ΣFz (kN)"],
    numericas: [3, 4, 5],
    filas: r.casos.map((c) => [c.id, c.accion ?? "—", c.pesoPropio ? "sí" : "—", kN(c.F[0]!), kN(c.F[1]!), kN(c.F[2]!)]),
  });
  const casos = r.casos.map((c) => c.id);
  titulo(3, "Carga vertical por planta");
  parrafo("Lo que recibe cada planta (kN, hacia abajo positivo; los tramos de pilar y de muro, en la planta de su cabeza) y, entre paréntesis, por m² de sus losas y paños.");
  const area = (id: string) => (r.plantas.find((p) => p.id === id)!.losas ?? []).reduce((s, l) => s + l.m2, 0) + (r.plantas.find((p) => p.id === id)!.panos ?? []).reduce((s, x) => s + x.m2, 0);
  b.push({
    tipo: "tabla",
    cabecera: ["Planta", ...casos],
    numericas: casos.map((_, i) => i + 1),
    filas: r.plantas.map((p) => [p.id, ...casos.map((c) => (p.cargas[c] ? `${kN(p.cargas[c])}${area(p.id) > 0 ? ` (${num(p.cargas[c] / area(p.id))})` : ""}` : "—"))]),
  });
  const hz = r.plantas.filter((p) => p.horizontales);
  if (hz.length) {
    titulo(3, "Carga horizontal por planta");
    const ch = casos.filter((c) => hz.some((p) => p.horizontales![c]));
    b.push({
      tipo: "tabla",
      cabecera: ["Planta", ...ch.map((c) => `${c}: ΣFx, ΣFy (kN)`)],
      filas: r.plantas.map((p) => [p.id, ...ch.map((c) => (p.horizontales?.[c] ? `${kN(p.horizontales[c][0])}; ${kN(p.horizontales[c][1])}` : "—"))]),
    });
  }

  // ─── Viento y sismo del programa (VS4) ──────────────────────────────────────────────────────
  const pg = d.programa;
  if (pg && (pg.viento || pg.modos || pg.sismo || pg.segundoOrden || pg.imperfeccion)) {
    titulo(2, pg.viento || pg.modos || pg.sismo || !pg.imperfeccion ? "Viento y sismo del programa" : "Imperfección global y segundo orden");
    if (pg.viento) {
      const v = pg.viento;
      titulo(3, "Viento (DB SE-AE)");
      if (v.caras) {
        const c = v.caras;
        const conHuecos = c.caras.some((x) => x.casos.some((k) => k.cpi));
        parrafo(`qb = ${num(v.qb, 3)} kN/m² (${v.qbOrigen === "zona" ? `zona ${v.zona}` : v.qbOrigen === "dada" ? "escrita" : "simplificada"}), aspereza ${v.aspereza}, rasante a ${num(v.rasante)} m. Presión de los faldones y las fachadas por zonas (Anejo D.3): qe·cpe, positiva contra la cara y negativa hacia fuera. En cada zona, con el coeficiente de 10 m² y el de 1 m²; cada pieza lleva el de su área de influencia. ${c.caras.some((x) => x.forjado) ? "En los forjados inclinados, un solo coeficiente, el del área que recogen. " : ""}La resultante cuenta además, en los aleros, la presión de la fachada de debajo.${conHuecos ? " Con los grandes huecos abiertos, a cada zona se le resta la presión interior, cpi." : c.caras.some((x) => !x.abierta) ? " Edificio cerrado, sin presión interior." : ""}${c.caras.some((x) => x.abierta) ? " En los porches, lo que suman las dos caras del tablero: positiva hacia abajo." : ""}`);
        b.push({
          tipo: "tabla",
          cabecera: ["Caras", "Qué ha tomado el programa", "Por qué", "Artículo", "Supuesto por revisar"],
          numericas: [],
          filas: [
            ...gruposDecisiones(c.caras).flatMap((g) => g.decisiones.map((x) => [g.ids.join(", "), x.que, x.porque, x.norma ?? "—", x.revisar ? "sí" : "—"])),
            ...c.motivos.map((x) => [`Los ${v.casos.length} casos`, x.que, x.porque, x.norma ?? "—", "—"]),
          ],
        });
        b.push({
          tipo: "tabla",
          cabecera: ["Cara", "Casos", "h (m)", "qe (kN/m²)", "Tabla", "Zonas: cpe (10 m² / 1 m²) → kN/m²", "Resultante Fx / Fy / Fz (kN)"],
          numericas: [2, 3],
          filas: c.caras.flatMap((x) => {
            // Los casos que dan lo mismo en la cara, en una fila
            const filas = new Map<string, { casos: string[]; resto: string[] }>();
            c.variantes.forEach((va, i) => {
              const k = x.casos[i]!;
              const zonas = k.zonas.map((z) => `${z.zona} ${num(z.cpe10)}${z.cpe1 !== z.cpe10 ? ` / ${num(z.cpe1)}` : ""} → ${num(cpeNeto(z, k) * x.qe)}${z.cpe1 !== z.cpe10 ? ` / ${num(cpeNeto(z, k, "cpe1") * x.qe)}` : ""}`).join("; ") + (k.cpi ? `; cpi ${num(k.cpi)}` : "");
              const resto = [k.tabla, zonas, k.F.map((f) => kN(f)).join(" / ")];
              const clave = resto.join("|");
              const ya = filas.get(clave);
              if (ya) ya.casos.push(...va.casos);
              else filas.set(clave, { casos: [...va.casos], resto });
            });
            return [...filas.values()].map((f) => [x.id, f.casos.join(", "), num(x.h), num(x.qe, 3), ...f.resto]);
          }),
        });
      }
      if (!v.caras || v.x.plantas.length + v.y.plantas.length > 0) parrafo(`${v.caras ? "En los forjados con diafragma rígido: " : ""}qb = ${num(v.qb, 3)} kN/m² (${v.qbOrigen === "zona" ? `zona ${v.zona}` : v.qbOrigen === "dada" ? "escrita" : "simplificada"}), aspereza ${v.aspereza}, rasante a ${num(v.rasante)} m, altura ${num(v.altura)} m. Según X: esbeltez ${num(v.x.esbeltez)}, cp = ${num(v.x.cp)}, cs = ${num(v.x.cs)}, e = ${num(v.x.e)} m; según Y: ${num(v.y.esbeltez)}, ${num(v.y.cp)}, ${num(v.y.cs)}, ${num(v.y.e)} m. Casos ${v.casos.join(", ")}: una fuerza por planta en el centro de su banda, desplazada ±e.`);
      if (!v.caras || v.x.plantas.length + v.y.plantas.length > 0) b.push({
        tipo: "tabla",
        cabecera: ["Planta", "z (m)", "ce", "qe (kN/m²)", "Área X (m²)", "F según X (kN)", "Área Y (m²)", "F según Y (kN)"],
        numericas: [1, 2, 3, 4, 5, 6, 7],
        filas: v.x.plantas.map((p, i) => {
          const py = v.y.plantas[i];
          return [p.planta, num(p.z), num(p.ce, 3), num(p.qe, 3), `${num(p.area, 4)}${p.dada ? " (escrita)" : ""}`, kN(p.F), py ? num(py.area, 4) : "—", py ? kN(py.F) : "—"];
        }),
      });
    }
    if (pg.modos) {
      const m = pg.modos;
      titulo(3, "Masas y modos de vibración (NCSE-02)");
      parrafo(`Masa que vibra: ${num(m.masas.plantas)} t (peso sísmico ${kN(m.peso)} kN); al terreno, ${num(m.masas.terreno)} t; repartida por su cota, ${num(m.masas.repartida)} t. ${m.masaResidual ? `La masa está en los nudos, porque hay forjados sin diafragma rígido: ${m.numeroDeModos} modos, que mueven el ${pct(1 - m.masaResidual[0])} de ella según X y el ${pct(1 - m.masaResidual[1])} según Y; el resto entra como una respuesta estática con la mayor aceleración del espectro.` : `${m.numeroDeModos} modos (tres por planta con masa).`}`);
      b.push({ tipo: "tabla", cabecera: ["Planta", "Cota (m)", "Masa (t)", "CM x (m)", "CM y (m)", "Radio de giro (m)"], numericas: [1, 2, 3, 4, 5], filas: m.plantas.map((p) => [p.planta, num(p.cota), num(p.masa), num(p.cm[0]), num(p.cm[1]), num(p.radioDeGiro)]) });
      b.push({
        tipo: "tabla",
        cabecera: ["Modo", "T (s)", "f (Hz)", "Masa X", "Masa Y", "Giro", "Σ X", "Σ Y"],
        numericas: [1, 2, 3, 4, 5, 6, 7],
        filas: m.modos.map((x) => [String(x.modo), num(x.T, 3), num(x.f, 3), pct(x.masaEfectiva[0]), pct(x.masaEfectiva[1]), pct(x.masaEfectiva[2]), pct(x.acumulada[0]), pct(x.acumulada[1])]),
      });
      if (m.omitidos) parrafo(`… y ${m.omitidos} modos más, de menor periodo.`);
    }
    if (pg.sismo) {
      const s = pg.sismo;
      const em = s.emplazamiento;
      titulo(3, "Sismo por espectros de respuesta (NCSE-02, art. 3.6.2)");
      parrafo(`Emplazamiento: ab = ${num(em.ab, 3)} g, K = ${num(em.K, 2)}, importancia ${em.importancia} (ρ = ${num(em.rho, 2)}), terreno ${em.terreno} (C = ${num(em.C, 3)}, S = ${num(em.S, 4)}): ac = ${num(em.ac, 4)} g, TA = ${num(em.TA, 3)} s, TB = ${num(em.TB, 3)} s. Ω = ${num(s.omega)} % (ν = ${num(s.nu, 3)}); regla ${s.regla === "cqc" ? "cuadrática completa" : "del art. 3.6.2.4 (raíz de la suma de los cuadrados, modos a menos del 10 % en valor absoluto)"}; excentricidad accidental ${num(s.excentricidad, 3)} de la dimensión de la planta. Casos ${s.casos.join(", ")}, en las combinaciones de la situación sísmica.`);
      b.push({
        tipo: "tabla",
        cabecera: ["Dirección", "μ", "β", "Modo dominante", "T (s)", "Masa del dominante", "Cortante en la base (kN)", "Entre el peso", "Desplazamiento máx. (mm, por μ)", "θ máx."],
        numericas: [1, 2, 4, 5, 6, 7, 8, 9],
        filas: s.direcciones.map((x) => [x.eje, num(x.mu), num(x.beta, 3), String(x.dominante.modo), num(x.dominante.T, 3), pct(x.dominante.masaEfectiva), kN(x.cortanteBasal), num(x.coeficienteSismico, 4), num(1000 * x.desplazamientoMaximo, 1), num(x.thetaMaxima, 3)]),
      });
      const con = s.conEscaleras;
      if (con) parrafo(`${con.escaleras.length === 1 ? `La escalera ${con.escaleras[0]} va unida` : `Las escaleras ${con.escaleras.join(", ")} van unidas`} a los forjados (NCSE-02, 4.2.4): el sismo se calcula también con ${con.escaleras.length === 1 ? "ella" : "ellas"} dentro, y cada pieza se comprueba con los dos cálculos. Así, ${con.direcciones.map((x) => `según ${x.eje}, T = ${num(x.T, 3)} s y ${kN(x.cortanteBasal)} kN en la base`).join("; ")}. Lo que sigue es sin ${con.escaleras.length === 1 ? "ella" : "ellas"}.`);
      for (const x of s.direcciones) {
        parrafo(`Según ${x.eje}, de arriba abajo (V: cortante combinado bajo la planta; F: su fuerza equivalente, la combinación de las de cada modo; par: el de la excentricidad; θ del art. 3.8${x.mesetaLarga ? "; α = 2,5 por encima de TB, art. 2.4" : ""}):`);
        b.push({
          tipo: "tabla",
          cabecera: ["Planta", "Cota (m)", "Masa (t)", "V (kN)", "F (kN)", "e (m)", "Par (kN·m)", "u·μ (mm)", "Deriva·μ (mm)", "θ"],
          numericas: [1, 2, 3, 4, 5, 6, 7, 8, 9],
          filas: x.plantas.map((p) => [p.plantas.join(" / "), num(p.cota), num(p.masa), kN(p.cortante), kN(p.fuerza), num(p.excentricidad), kN(p.par), num(1000 * p.desplazamiento, 1), num(1000 * p.deriva, 1), num(p.theta, 3)]),
        });
        if (x.simplificado.length) parrafo(`Para contrastar, el método simplificado (art. 3.7): ${x.simplificado.map((y) => `con ${y.periodo} (TF = ${num(y.TF, 3)} s, ${y.modos} ${y.modos === 1 ? "modo" : "modos"}), ${kN(y.cortanteBasal)} kN (el modal, ×${num(y.frente, 3)})`).join("; ")}.`);
      }
    }
    // IG: la imperfección geométrica global
    if (pg.imperfeccion) {
      const i = pg.imperfeccion;
      titulo(3, "Imperfección geométrica global (CE Anejo 19 §5.2)");
      parrafo(
        `Una inclinación de toda la estructura, θ = ${fraccionInclinacion(i.inclinacion)} (${num(i.inclinacion * 1000, 3)} mm/m)` +
          (i.origen === "escrita" ? ", escrita en las acciones" : `: θ₀·α_h·α_m con θ₀ = 1/200, α_h = ${num(i.alfaH, 3)} (altura del edificio, ${num(i.altura)} m) y α_m = ${num(i.alfaM, 3)} (${String(i.elementos)} pilares y muros bajo ${i.planta}, la planta que menos tiene)`) +
          `. Va como fuerzas horizontales θ·P en cada nudo (P, la carga vertical de cada caso en él), en los casos ${i.casos.map((c) => c.id).join(", ")}, que entran en las combinaciones de ELU persistentes y accidentales con el factor de su caso de origen: en el sentido del viento de la combinación o, sin viento, en una combinación por dirección y sentido. Como hipótesis horizontales, llevan su coeficiente de estabilidad global (abajo).`,
      );
    }
    // SO: el segundo orden global
    if (pg.segundoOrden) {
      const so = pg.segundoOrden;
      titulo(3, "Segundo orden global (P-Δ)");
      parrafo(
        `Coeficiente de estabilidad global de cada hipótesis horizontal en cada combinación, γz = 1 / (1 − Q), con Q = Σ γ_k·M_Pδ,k / M_H: M_H es el momento volcador de la hipótesis respecto al nivel sin desplazamientos horizontales (${((zs) => (zs.length > 1 ? `z₀ según la hipótesis, de ${num(Math.min(...zs))} a ${num(Math.max(...zs))} m: el más alto bajo el que sus desplazamientos son despreciables` : `z₀ = ${num(zs[0] ?? so.z0)} m`))([...new Set(so.hipotesis.map((h) => h.z0))])}) y M_Pδ,k el de las cargas verticales del caso ${so.gravitatorios.join(", ")} en sus desplazamientos (los del sismo, por μ), con los desplazamientos del cálculo multiplicados por ${num(so.multiplicador, 1)}. ${so.amplificar ? "En cada combinación, el factor de la hipótesis va multiplicado por su γz (esfuerzos y desplazamientos), y los pilares se comprueban como intraslacionales (β = 1)." : "Desactivado: las combinaciones son de primer orden y, si la estructura es traslacional, los pilares necesitan β > 1."}`,
      );
      b.push({
        tipo: "tabla",
        cabecera: ["Hipótesis", "V en la base (kN)", "M_H (kN·m)", ...so.gravitatorios.map((g) => `C de ${g}`), "Q máx.", "γz máx.", "En"],
        numericas: [1, 2, ...so.gravitatorios.map((_, i) => i + 3), so.gravitatorios.length + 3, so.gravitatorios.length + 4],
        filas: so.hipotesis.map((h) => {
          const m = so.maximos.find((x) => x.caso === h.caso);
          return [h.caso, kN(h.V), kN(h.MH), ...so.gravitatorios.map((g) => num(h.C[g] ?? 0, 4)), m ? num(m.Q, 3) : "—", m ? (m.coeficiente === null ? "∞" : num(m.coeficiente, 3)) : "—", m?.combinacion ?? "—"];
        }),
      });
      const deOtra = so.hipotesis.filter((h) => h.referencia);
      if (deOtra.length) parrafo(`En ${deOtra.map((h) => h.caso).join(", ")}, que empujan y tiran de la cubierta, los C son los de la imperfección global en su dirección: miden la rigidez de la estructura, que no depende de cómo sople el viento.`);
      if (so.sinCarga.length) parrafo(`Sin carga horizontal (no se amplifican): ${so.sinCarga.join(", ")}.`);
      if (so.sinMomento?.length) parrafo(`Mueven la estructura sin momento volcador, fuera del método (no se amplifican): ${so.sinMomento.join(", ")}.`);
    }
  }

  // ─── Cargas en cimentación ─────────────────────────────────────────────────────────────────
  if (d.cimentacion.length) {
    titulo(2, "Cargas en cimentación");
    parrafo(
      "Reacciones en la base de cada pilar, muro y apoyo, por caso, en ejes globales: fuerzas en kN y momentos en kN·m respecto al punto de la base (en un muro, el centro de sus nudos de la base). Fz > 0 es hacia arriba: el pilar comprime la cimentación. La carga que transmite cada pieza a su cimentación es la reacción cambiada de signo.",
    );
    const sumas = casos.map((_, k) => d.cimentacion.reduce((s, x) => s + x.R[6 * k + 2]!, 0));
    b.push({
      tipo: "tabla",
      cabecera: ["Objeto", "x (m)", "y (m)", ...casos.map((c) => `Fz ${c} (kN)`)],
      numericas: [1, 2, ...casos.map((_, i) => i + 3)],
      filas: [
        ...d.cimentacion.map((x) => [x.tipo === "pilar" ? x.id : `${x.id} (${x.tipo})`, num(x.punto[0]!, 4), num(x.punto[1]!, 4), ...casos.map((_, k) => kN(x.R[6 * k + 2]!))]),
        ["Total", "", "", ...sumas.map(kN)],
      ],
    });
    // MU2: la base de los muros por metro (la zapata corrida no se dimensiona con la media: MU-i)
    const muros = d.cimentacion.flatMap((x) => (x.porMetro ?? []).map((t) => ({ id: x.id, ...t })));
    if (muros.length) {
      titulo(3, "Muros: reacción vertical por metro de la base");
      parrafo("Por tramo de muro y caso, en kN/m (> 0, el muro comprime su cimentación): la media del tramo (Fz entre su largo) y la ventana de 1 m con más compresión. Junto a las esquinas y los huecos la base no reparte uniforme, así que la zapata corrida se comprueba con la ventana, no con la media.");
      b.push({
        tipo: "tabla",
        cabecera: ["Muro · tramo", "Largo (m)", ...casos.map((c) => `${c}: media / 1 m`)],
        numericas: [1, ...casos.map((_, i) => i + 2)],
        filas: muros.map((t) => [`${t.id} · T${t.tramo}`, num(t.largo, 3), ...casos.map((_, k) => `${kN(t.media[k]!)} / ${kN(t.maximo[k]!)}`)]),
      });
    }
    casos.forEach((c, k) => {
      if (!d.cimentacion.some((x) => [0, 1, 2, 3, 4, 5].some((i) => x.R[6 * k + i] !== 0))) return;
      titulo(3, `Caso ${c}`);
      b.push({
        tipo: "tabla",
        cabecera: ["Objeto", "Fx", "Fy", "Fz", "Mx", "My", "Mz"],
        numericas: [1, 2, 3, 4, 5, 6],
        filas: d.cimentacion.map((x) => [x.tipo === "pilar" ? x.id : `${x.id} (${x.tipo})`, ...[0, 1, 2, 3, 4, 5].map((i) => kN(x.R[6 * k + i]!))]),
      });
    });
  }

  // ─── Terreno bajo las losas de cimentación (LC2) ───────────────────────────────────────────
  const ter = d.resultados.terreno;
  if (ter && ter.losas.length) {
    titulo(2, "Terreno bajo las losas de cimentación");
    parrafo(
      `Cada nudo de la losa lleva un muelle vertical con k por su área (Winkler; cálculo lineal). σ = k·asiento, en kN/m² y positiva en compresión; el asiento, en mm. Despega donde algún muelle queda a tracción, que el terreno no da: ahí el cálculo no vale. Distorsión angular: la mayor diferencia de asiento entre dos pilares que arrancan en la losa entre su distancia. Combinaciones: ${ter.combinaciones}. La comprobación geotécnica (DB SE-C) es aparte.`,
    );
    b.push({
      tipo: "tabla",
      cabecera: ["Losa", "k (kN/m³)", "Área (m²)", "σ máx. (kN/m²)", "En", "Admisible (kN/m²)", "σ mín. (kN/m²)", "Asiento máx. (mm)", "Despegue (m²)", "Distorsión angular"],
      numericas: [1, 2, 3, 5, 6, 7, 8],
      filas: ter.losas.map((x) => [
        x.losa,
        String(Math.round(x.balasto)),
        num(x.area, 4),
        num(x.sigmaMax.v, 4),
        x.sigmaMax.comb,
        x.tensionAdmisible === undefined ? "—" : `${num(x.tensionAdmisible, 4)}${x.sigmaMax.v > x.tensionAdmisible ? " (la pasa)" : ""}`,
        num(x.sigmaMin.v, 4),
        num(1000 * x.asientoMax.v, 3),
        x.despegue ? `${num(x.despegue.area, 3)} (${pct(x.despegue.fraccion)}, ${x.despegue.comb})` : "0",
        x.distorsion ? `${x.distorsion.v > 0 ? `1/${Math.round(1 / x.distorsion.v)}` : "0"} (${x.distorsion.entre.join("–")}, ${x.distorsion.comb})` : "—",
      ]),
    });
  }

  // ─── Comprobaciones del armado (CO6) ───────────────────────────────────────────────────────
  if (d.comprobaciones === "pendiente") {
    titulo(2, "Comprobaciones del armado");
    parrafo("Comprobando el armado del proyecto…");
  } else if (d.comprobaciones) seccionComprobaciones(d.comprobaciones, b);

  // ─── Peso propio ───────────────────────────────────────────────────────────────────────────
  const pp = d.modelo.pesoPropio;
  if (pp) {
    titulo(2, "Peso propio");
    parrafo(
      `Caso ${pp.caso}. Lo esperado es Σ V·γ por tipo de pieza (losas y paños con su pp), calculado sin la malla, menos los solapes que el compilador no cuenta dos veces (C2-g y C3-g, estimados por la huella de las vigas y los muros dentro de las losas). Lo calculado es el caso de peso propio compilado sin las demás cargas. kN.${pp.pendiente ? " Lo calculado está en curso." : ""}`,
    );
    // Fase BN: la columna de las barras, sólo si el modelo tiene alguna
    const conBarras = pp.total.barras !== undefined;
    const filas = [...pp.plantas.filter((x) => x.esperado || x.calculado), { ...pp.total, planta: "Total" }].map((x) => [
      x.planta,
      kN(x.pilares),
      kN(x.vigas),
      kN(x.losas),
      kN(x.panos),
      kN(x.muros),
      ...(conBarras ? [kN(x.barras ?? 0)] : []),
      kN(-x.solapes),
      kN(x.esperado),
      x.calculado === null ? (pp.pendiente ? "…" : "—") : kN(x.calculado),
      x.calculado === null || !(x.esperado || x.calculado) ? (pp.pendiente ? "…" : "—") : `${num(((x.calculado - x.esperado) / Math.max(x.esperado, x.calculado)) * 100, 2)} %`,
    ]);
    b.push({
      tipo: "tabla",
      cabecera: ["Planta", "Pilares", "Vigas", "Losas", "Paños", "Muros", ...(conBarras ? ["Barras"] : []), "Solapes", "Esperado", "Calculado", "Diferencia"],
      numericas: conBarras ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] : [1, 2, 3, 4, 5, 6, 7, 8, 9],
      filas,
    });
  }

  // ─── Bajada tributaria ─────────────────────────────────────────────────────────────────────
  const t = d.resultados.tributaria;
  if (t.length) {
    titulo(2, "Bajada por áreas tributarias");
    const comparables = t.filter((x) => x.cociente !== null);
    const enMuro = t.filter((x) => x.enMuro).length;
    parrafo(
      `Axil de compresión en la cabeza de cada tramo de pilar con la suma de los casos gravitatorios (${d.resultados.gravedad.join(" + ")}), frente a su bajada por áreas tributarias (Voronoi de pilares y muros por planta, cada carga donde cae). Se comparan ${comparables.length} de ${t.length} tramos${enMuro ? `; ${enMuro} están embebidos en un muro` : ""}. Los que más se separan:`,
    );
    const orden = [...comparables].sort((a, b) => separacion(b.cociente!) - separacion(a.cociente!)).slice(0, TRAMOS_TRIBUTARIA);
    b.push({ tipo: "tabla", cabecera: ["Pilar", "Planta (cabeza)", "Axil (kN)", "Bajada (kN)", "Axil / bajada"], numericas: [2, 3, 4], filas: orden.map((x) => [x.pilar, x.planta, kN(x.axil), kN(x.bajada), num(x.cociente!)]) });
  }

  if (d.figuras?.length) {
    titulo(2, "Figuras");
    parrafo("La planta del modelo y el desplazamiento vertical de las losas de cada planta, en la combinación de las flechas. Las figuras van en el informe HTML; aquí, el sha256 de cada SVG. Todas las vistas, con «fem render».");
    for (const x of d.figuras) b.push({ tipo: "figura", titulo: x.titulo, svg: x.svg });
  }

  // ─── Hipótesis y avisos ────────────────────────────────────────────────────────────────────
  titulo(2, "Hipótesis de modelado");
  b.push({ tipo: "lista", items: d.hipotesis.length ? [...d.hipotesis] : ["Ninguna."] });
  titulo(2, "Avisos del compilador y del cálculo");
  if (!otros.length) parrafo("Ninguno.");
  else {
    const porCodigo = new Map<string, Diagnostico[]>();
    for (const x of otros) porCodigo.set(x.codigo, [...(porCodigo.get(x.codigo) ?? []), x]);
    const items: string[] = [];
    for (const [codigo, xs] of porCodigo) {
      for (const x of xs.slice(0, AVISOS_POR_COMPROBACION)) items.push(`${codigo}: ${x.mensaje}`);
      if (xs.length > AVISOS_POR_COMPROBACION) items.push(`${codigo}: … y ${xs.length - AVISOS_POR_COMPROBACION} más.`);
    }
    b.push({ tipo: "lista", items });
  }

  titulo(2, "Identidad");
  b.push({
    tipo: "lista",
    items: [
      `Huella del modelo: ${d.huella}`,
      `Esquema: ${d.proyecto.esquema}. Núcleo de cálculo: sha256 ${d.motor.slice(0, 16)}…`,
      "Este informe vale sólo para esta huella: si el proyecto cambia, la huella cambia y hay que volver a revisarlo.",
    ],
  });

  return b;
}

// ─── Markdown y HTML ────────────────────────────────────────────────────────────────────────────

const celdaMd = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");

/** La línea del veredicto: cuántas partes no cumplen o no tienen armado, por tipo. */
function veredictoArmado(c: ComprobacionesInforme): string {
  const comprobadas = c.tipos.flatMap((t) => t.partes).filter((x) => x.origen !== "no-aplica").length;
  const mal = c.tipos
    .map((t) => {
      const no = t.partes.filter((x) => estadoParte(x) === "no cumple").length;
      const sin = t.partes.filter((x) => estadoParte(x) === "sin armado").length;
      const que = [no ? `${no} no ${no === 1 ? "cumple" : "cumplen"}` : "", sin ? `${sin} sin armado` : ""].filter(Boolean);
      return que.length ? `${NOMBRE_TIPO[t.tipo].toLowerCase()}, ${que.join(" y ")}` : "";
    })
    .filter(Boolean);
  return mal.length ? `Comprobaciones del armado (${comprobadas} partes): ${mal.join("; ")}.` : `Comprobaciones del armado: cumplen las ${comprobadas} partes.`;
}

/** La sección de las comprobaciones del armado: el resumen por tipo, lo que no cumple y los avisos. */
function seccionComprobaciones(c: ComprobacionesInforme, b: Bloque[]): void {
  b.push({ tipo: "titulo", nivel: 2, texto: "Comprobaciones del armado" });
  b.push({
    tipo: "parrafo",
    texto:
      "Las del armado del proyecto, con los módulos de comprobación de Concreta (Código Estructural; las zapatas, también el DB SE-C): los mismos números que «fem comprobar» y que la pestaña Comprobación de la app. El aprovechamiento de cada parte es el de la comprobación que manda. Una parte «sin armado» es una a la que el proyecto no le da armado, y no se da por comprobada." +
      " La capacidad estructural de los muros, las zapatas y las vigas de cimentación va con las combinaciones del DB SE de todo el edificio, el formato general que admite el DB SE-C (§2.4.1(4)), y no con su γE = 1,6 de la tabla 2.1, que es el formato alternativo para un elemento calculado aparte con los valores representativos de las acciones. El terreno (hundimiento, deslizamiento y vuelco) va con los coeficientes del DB SE-C.",
  });
  const fila = (t: ComprobacionesInforme["tipos"][number]) => {
    const n = (e: EstadoParte) => t.partes.filter((x) => estadoParte(x) === e).length;
    let peor: ParteInforme | null = null;
    for (const x of t.partes) if (x.aprovechamiento !== null && x.origen !== "no-aplica" && (!peor || x.aprovechamiento > (peor.aprovechamiento ?? -Infinity))) peor = x;
    return [
      NOMBRE_TIPO[t.tipo],
      String(t.partes.length),
      String(n("cumple") + n("cumple, con algo sin comprobar")),
      String(n("no cumple")),
      String(n("sin armado")),
      String(n("cumple, con algo sin comprobar") + n("sin comprobar")),
      String(n("no se comprueba")),
      peor ? `${num(peor.aprovechamiento!, 3)} (${peor.pieza}, ${peor.parte}${peor.manda ? `: ${peor.manda.descripcion}` : ""})` : "—",
    ];
  };
  b.push({ tipo: "tabla", cabecera: ["Tipo", "Partes", "Cumplen", "No cumplen", "Sin armado", "Con algo sin comprobar", "No se comprueban", "Peor aprovechamiento"], numericas: [1, 2, 3, 4, 5, 6], filas: c.tipos.map(fila) });
  // Lo que no cumple, primero; luego lo que no tiene armado y lo que tiene algo sin comprobar
  const orden: Record<EstadoParte, number> = { "no cumple": 0, "sin comprobar": 1, "sin armado": 2, "cumple, con algo sin comprobar": 3, "no se comprueba": 4, cumple: 5 };
  const malas = c.tipos
    .flatMap((t, i) => t.partes.map((x, j) => ({ t: t.tipo, x, i, j, e: estadoParte(x) })))
    .filter((y) => y.e !== "cumple" && y.e !== "no se comprueba")
    .sort((a, z) => orden[a.e] - orden[z.e] || (z.x.aprovechamiento ?? 0) - (a.x.aprovechamiento ?? 0) || a.i - z.i || a.j - z.j);
  if (malas.length) {
    b.push({ tipo: "titulo", nivel: 3, texto: "Lo que no cumple, sin armado o con algo sin comprobar" });
    b.push({
      tipo: "tabla",
      cabecera: ["Tipo", "Pieza", "Parte", "Armado", "Estado", "Aprovechamiento", "Manda", "Combinación", "Sin comprobar"],
      numericas: [5],
      filas: malas.slice(0, PARTES_COMPROBACION).map(({ t, x, e }) => [
        NOMBRE_TIPO[t],
        x.pieza,
        x.parte,
        x.texto ?? "—",
        e,
        x.aprovechamiento === null ? "—" : num(x.aprovechamiento, 3),
        x.manda ? `${x.manda.descripcion} (${x.manda.articulo})${x.manda.lugar ? `, ${x.manda.lugar}` : ""}` : "—",
        x.manda?.comb ?? "—",
        x.pendientes.length ? x.pendientes.join("; ") : "—",
      ]),
    });
    if (malas.length > PARTES_COMPROBACION) b.push({ tipo: "parrafo", texto: `… y ${malas.length - PARTES_COMPROBACION} más (todas, con «fem comprobar --todos»).` });
  }
  const deMadera = c.tipos.some((t) => t.partes.some((x) => x.origen === "madera"));
  if (deMadera)
    b.push({
      tipo: "parrafo",
      texto: "Las piezas de madera se comprueban con el DB SE-M (2019) y los valores de las UNE-EN 338:2016 y 14080:2013. No se comprueban las uniones ni los herrajes, la compresión perpendicular a la fibra en los apoyos, los rebajes y entalladuras, el tablero de los forjados, ni su vibración. De las viguetas de cada forjado se da la peor.",
    });
  seccionIncendio(c, deMadera, b);
  if (c.avisos.length) {
    b.push({ tipo: "titulo", nivel: 3, texto: "Avisos de las comprobaciones" });
    const items = c.avisos.slice(0, AVISOS_POR_COMPROBACION);
    if (c.avisos.length > AVISOS_POR_COMPROBACION) items.push(`… y ${c.avisos.length - AVISOS_POR_COMPROBACION} más.`);
    b.push({ tipo: "lista", items: [...items] });
  }
}

const ESTADO_INCENDIO: Record<ResultadoIncendio["estado"], string> = { cumple: "llega sola", protegida: "protegida", "necesita-proteccion": "necesita protección", "sin-comprobar": "sin comprobar" };

/** Fase IN: la resistencia al fuego de cada pieza a la que se le pide alguna. Con madera y sin ninguna escrita, una línea. */
function seccionIncendio(c: ComprobacionesInforme, deMadera: boolean, b: Bloque[]): void {
  const con = c.tipos.flatMap((t) => t.partes.filter((x) => x.incendio).map((x) => ({ t: t.tipo, x, r: x.incendio! })));
  if (!con.length) {
    if (deMadera) b.push({ tipo: "parrafo", texto: "La resistencia al fuego no se ha comprobado: el proyecto no pide ninguna R." });
    return;
  }
  b.push({ tipo: "titulo", nivel: 2, texto: "Resistencia al fuego" });
  b.push({
    tipo: "parrafo",
    texto:
      "Con las combinaciones de la situación de incendio (DB SE 4.4) y la R que pide el proyecto. La madera, por el método de la sección reducida del DB SI (anejo E); el hormigón, por las tablas del anejo C, con su armado y su recubrimiento, y sólo la capacidad portante (R): el espesor que un forjado o un muro necesita para compartimentar (EI) no se mira; el acero, por la tabla D.1 del anejo D: el aislamiento d/λp que necesita cada perfil. El espesor de un revestimiento es orientativo: vale el de su marcado CE o su ensayo. Va aparte de las comprobaciones de arriba: una pieza que necesita protección puede cumplir como estructura. No se comprueban las uniones (en el acero van protegidas como las piezas que unen) ni los forjados de viguetas que no son de madera.",
  });
  const n = (t: string, e: ResultadoIncendio["estado"]) => String(con.filter((y) => y.t === t && y.r.estado === e).length);
  b.push({ tipo: "tabla", cabecera: ["Tipo", "Con R pedida", "Llegan solas", "Protegidas", "Necesitan protección", "Sin comprobar"], numericas: [1, 2, 3, 4, 5], filas: c.tipos.filter((t) => con.some((y) => y.t === t.tipo)).map((t) => [NOMBRE_TIPO[t.tipo], String(con.filter((y) => y.t === t.tipo).length), n(t.tipo, "cumple"), n(t.tipo, "protegida"), n(t.tipo, "necesita-proteccion"), n(t.tipo, "sin-comprobar")]) });
  const orden: Record<ResultadoIncendio["estado"], number> = { "necesita-proteccion": 0, "sin-comprobar": 1, protegida: 2, cumple: 3 };
  const filas = con.filter((y) => y.r.estado !== "cumple").sort((a, z) => orden[a.r.estado] - orden[z.r.estado]);
  if (filas.length)
    b.push({
      tipo: "tabla",
      cabecera: ["Tipo", "Pieza", "Parte", "Sección", "R pedida", "Estado", "Detalle"],
      filas: filas.slice(0, PARTES_COMPROBACION).map(({ t, x, r }) => [NOMBRE_TIPO[t], x.pieza, x.parte, x.texto ?? "—", `R ${r.exigida}${r.origen === "obra" ? "" : ` (${r.origen === "pieza" ? "de la pieza" : `${r.origen} ${r.nombre ?? ""}`.trim()})`}`, ESTADO_INCENDIO[r.estado], r.texto]),
    });
  const avisos = new Map<string, string[]>();
  for (const y of con) for (const a of y.r.avisos ?? []) avisos.set(a, [...(avisos.get(a) ?? []), y.t === "pilares" || y.t === "vigas" ? `${y.x.pieza} (${y.x.parte})` : y.x.pieza]);
  if (avisos.size) b.push({ tipo: "lista", items: [...avisos].map(([a, ps]) => `${a} ${ps.slice(0, 6).join(", ")}${ps.length > 6 ? ` y ${ps.length - 6} más` : ""}.`) });
  if (filas.length > PARTES_COMPROBACION) b.push({ tipo: "parrafo", texto: `… y ${filas.length - PARTES_COMPROBACION} más (todas, con «fem comprobar --todos»).` });
}

export function markdown(doc: readonly Bloque[]): string {
  const r: string[] = [];
  for (const x of doc) {
    if (x.tipo === "titulo") r.push(`${"#".repeat(x.nivel)} ${x.texto}`);
    else if (x.tipo === "parrafo") r.push(x.texto);
    else if (x.tipo === "lista") r.push(x.items.map((i) => `- ${i}`).join("\n"));
    else if (x.tipo === "figura") r.push(`Figura: ${x.titulo}. SVG, sha256 ${sha256(x.svg)}.`);
    else {
      const sep = x.cabecera.map((_, i) => (x.numericas?.includes(i) ? "---:" : "---"));
      r.push([x.cabecera, sep, ...x.filas].map((f) => `| ${f.map(celdaMd).join(" | ")} |`).join("\n"));
    }
    r.push("");
  }
  return r.join("\n");
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const CSS = `:root{--fondo:#fff;--texto:#1d1f23;--suave:#5b616e;--linea:#d9dce3;--cabecera:#f3f4f7;--aviso:#9a5b00;--aviso-fondo:#fff4e0;--bien:#1f6f3f}
@media (prefers-color-scheme:dark){:root{--fondo:#16181c;--texto:#e6e8ec;--suave:#a2a8b4;--linea:#33373f;--cabecera:#20232a;--aviso:#ffb547;--aviso-fondo:#2e2412;--bien:#6fcf97}}
*{box-sizing:border-box}body{margin:0;background:var(--fondo);color:var(--texto);font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:1100px;margin:0 auto;padding:24px 16px 64px}h1{font-size:1.6em;margin:.2em 0 .6em}h2{font-size:1.25em;margin:1.8em 0 .5em;padding-bottom:.2em;border-bottom:1px solid var(--linea)}h3{font-size:1.05em;margin:1.3em 0 .4em}
p,li{max-width:80ch}ul{padding-left:1.3em}li{margin:.2em 0}.tabla{overflow-x:auto;margin:.6em 0}table{border-collapse:collapse;font-size:.92em}th,td{border:1px solid var(--linea);padding:4px 8px;vertical-align:top;text-align:left}
th{background:var(--cabecera);font-weight:600}td.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}.avisos{color:var(--aviso);background:var(--aviso-fondo);font-weight:600}.bien{color:var(--bien)}code{font-size:.92em}
figure{margin:1em 0 1.6em}figure svg{display:block;max-width:100%;height:auto;border:1px solid var(--linea)}figcaption{color:var(--suave);font-size:.92em;margin-bottom:.4em}`;

export function html(doc: readonly Bloque[]): string {
  const titulo = doc.find((x) => x.tipo === "titulo" && x.nivel === 1);
  const r: string[] = [];
  for (const x of doc) {
    if (x.tipo === "titulo") r.push(`<h${x.nivel}>${esc(x.texto)}</h${x.nivel}>`);
    else if (x.tipo === "parrafo") r.push(`<p>${esc(x.texto)}</p>`);
    else if (x.tipo === "lista") r.push(`<ul>${x.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`);
    else if (x.tipo === "figura") r.push(`<figure><figcaption>${esc(x.titulo)}</figcaption>\n${x.svg}</figure>`);
    else {
      const celda = (s: string, i: number) => {
        const clase = [x.numericas?.includes(i) ? "n" : "", s.startsWith("AVISOS") ? "avisos" : s === "bien" ? "bien" : ""].filter(Boolean).join(" ");
        return `<td${clase ? ` class="${clase}"` : ""}>${esc(s)}</td>`;
      };
      r.push(`<div class="tabla"><table><thead><tr>${x.cabecera.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${x.filas.map((f) => `<tr>${f.map(celda).join("")}</tr>`).join("")}</tbody></table></div>`);
    }
  }
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titulo && titulo.tipo === "titulo" ? titulo.texto : "Informe de revisión")}</title>
<style>${CSS}</style>
</head>
<body><main>
${r.join("\n")}
</main></body>
</html>
`;
}
