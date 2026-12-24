/**
 * Fase PL, PL5 (`docs/fem3d/planos.md` §14): la primera lámina del juego. Los cuadros de la obra entera
 * (hormigones, aceros y madera, coeficientes, anclajes y solapes, cargas de cada planta, viento, nieve,
 * sismo, terreno y normas) y el índice de láminas.
 *
 * Todo sale del modelo y de los datos de la obra. Del hormigón, lo que el cálculo no usa (consistencia,
 * árido, control) tiene un valor por defecto, y la lámina dice cuáles son para que se confirmen. El
 * recubrimiento es el que se ha usado al comprobar: si la durabilidad pide más, se avisa. Puro.
 */
import { ppDePano, ppLosa } from "../agente/sensatez.ts";
import { PSI_NOMBRES, psiDe, type PsiNombrado } from "../combinaciones/psi.ts";
import { DATOS_ARMADO } from "../comprobaciones/armado.ts";
import { tablaAnclajes } from "../comprobaciones/concreta/lib/materiales/anclajes.ts";
import { dosificacion, recubrimientoDurabilidad } from "../comprobaciones/concreta/lib/materiales/derive.ts";
import { CONSISTENCIAS, DELTA_CDEV, FCTK_005, GAMMA_MATERIALES, TIPIFICACION_HORMIGON_LIMPIEZA } from "../comprobaciones/concreta/lib/materiales/tablasCE.ts";
import { getGammaM, TIMBER_GRADES } from "../comprobaciones/concreta/data/timberGrades.ts";
import { CLASE_SERVICIO_DEFECTO } from "../comprobaciones/madera/datos.ts";
import { cotasPlantas } from "../compilador/cotas.ts";
import { emplazamientoDe, provinciaEmplazamiento } from "../compilador/emplazamiento.ts";
import { materialDePano } from "../compilador/vigueta.ts";
import { AVISO_FABRICANTE } from "../secciones/chapas.ts";
import type { CargaFisica } from "../compilador/fisico.ts";
import { esFabrica, murosDeFabrica } from "../compilador/fabrica.ts";
import { FABRICA_DEFECTO } from "../comprobaciones/fabrica/datos.ts";
import { fkFabrica, NOMBRE_PIEZA_FABRICA } from "../normas/cteFabrica.ts";
import { gammaFabrica } from "../normas/cteFabricaCalculo.ts";
import { nieveObra } from "../compilador/nieve.ts";
import { calcularSismo } from "../compilador/sismo.ts";
import { calcularViento } from "../compilador/viento.ts";
import { ZONAS_EOLICAS } from "../normas/cteViento.ts";
import { DATOS_HORMIGON, ELEMENTOS_HORMIGON, NOMBRE_ELEMENTO, type ElementoHormigon } from "./datosHormigon.ts";
import type { ProyectoPlanos } from "./juego.ts";
import { conSigno } from "./replanteo.ts";
import type { Tabla } from "./tablas.ts";

const num = (x: number, d = 2): string => String(Number(x.toFixed(d))).replace(".", ",").replace("-", "−");
const fijo = (x: number, d: number): string => x.toFixed(d).replace(".", ",").replace("-", "−");
const unicos = <T>(xs: readonly T[]): T[] => [...new Set(xs)];

/** El límite elástico de un material de acero, por su nombre; null si no lo dice. */
const grado = (id: string): number | null => {
  const m = /S\s?(\d{3})/.exec(id);
  return m ? Number(m[1]) : null;
};

/** Los hormigones de cada elemento: sus ids y su fck. */
export function hormigonesObra(p: ProyectoPlanos): Map<ElementoHormigon, { id: string; fck: number }[]> {
  const f = p.modelo;
  const deSeccion = (id: string) => f.secciones.find((s) => s.id === id)?.material;
  const losas = f.losas ?? [];
  const a = p.armado;
  const propios = [a?.zapatas, a?.zapatasCombinadas, a?.zapatasCorridas, a?.vigasCimentacion, a?.encepados, a?.encepadosCorridos].flatMap((x) => Object.values(x ?? {}) as { material?: string }[]);
  const ids: Record<ElementoHormigon, (string | undefined)[]> = {
    cimentacion: [...losas.filter((l) => l.cimentacion).map((l) => l.material), ...propios.map((z) => z.material ?? p.obra?.materiales?.zapatas ?? "HA-25")],
    muros: (f.muros ?? []).map((m) => m.material),
    pilares: (f.pilares ?? []).flatMap((x) => [...(x.tramos ?? []).map((t) => deSeccion(t.seccion)), deSeccion(x.seccion)]),
    forjados: [...losas.filter((l) => !l.cimentacion).map((l) => l.material), ...(f.panos ?? []).map((x) => materialDePano(f, x)?.id), ...(f.vigas ?? []).map((v) => deSeccion(v.seccion))],
  };
  const r = new Map<ElementoHormigon, { id: string; fck: number }[]>();
  for (const e of ELEMENTOS_HORMIGON) {
    const suyos = unicos(ids[e].filter((x): x is string => !!x)).flatMap((id) => {
      const m = f.materiales.find((x) => x.id === id);
      if (m) return m.tipo === "hormigon" ? [{ id, fck: m.fck }] : [];
      const n = /^HA-?(\d+)/.exec(id);
      return n ? [{ id, fck: Number(n[1]) }] : [];
    });
    if (suyos.length) r.set(e, suyos.sort((x, y) => x.fck - y.fck));
  }
  return r;
}

function tablaHormigon(p: ProyectoPlanos, avisos: string[]): Tabla | null {
  const h = p.obra?.hormigon ?? {};
  const d = { ...DATOS_ARMADO, ...p.obra?.armado };
  const hs = hormigonesObra(p);
  if (!hs.size) return null;
  const arido = h.arido ?? DATOS_HORMIGON.arido;
  const control = h.control ?? DATOS_HORMIGON.control;
  const vidaUtil = h.vidaUtil ?? DATOS_HORMIGON.vidaUtil;
  // Sin el cemento, las tablas de recubrimiento se leen por la fila que más pide
  const opciones = { vidaUtil, cemento: h.cemento ?? ("CEM II/A-S" as const), nivelControlEjecucion: control === "intenso" ? ("in_situ_intenso" as const) : ("normal" as const) };
  const conZapatas = [p.armado?.zapatas, p.armado?.zapatasCombinadas, p.armado?.zapatasCorridas, p.armado?.vigasCimentacion, p.armado?.encepados, p.armado?.encepadosCorridos].some((x) => Object.keys(x ?? {}).length);
  const conLosaC = (p.modelo.losas ?? []).some((l) => l.cimentacion);
  const conTierras = (p.modelo.cargas ?? []).some((c) => c.tipo === "empuje");
  const filas: string[][] = [];
  for (const [e, suyos] of hs) {
    const clases = h.exposicion?.[e] ?? [d.exposicion];
    const dosis = dosificacion(clases, "armado");
    const letra = CONSISTENCIAS[h.consistencia?.[e] ?? DATOS_HORMIGON.consistencia[e]];
    const rec: [number, string][] = e === "cimentacion" ? [...(conZapatas ? [[d.recubrimientoZapatas, conLosaC ? "zapatas" : ""] as [number, string]] : []), ...(conLosaC ? [[d.recubrimiento, conZapatas ? "losas" : ""] as [number, string]] : [])] : [[d.recubrimiento, ""], ...(e === "muros" && conTierras && d.recubrimientoTierras !== undefined ? [[d.recubrimientoTierras, "contra el terreno"] as [number, string]] : [])];
    for (const { fck } of suyos) {
      filas.push([
        NOMBRE_ELEMENTO[e],
        `HA-${num(fck, 0)}/${letra.letra}/${num(arido, 0)}/${clases.join("+")}`,
        letra.etiqueta,
        dosis.acMax === null ? "—" : fijo(dosis.acMax, 2),
        dosis.cementoMin === null ? "—" : String(dosis.cementoMin),
        rec.map(([x, que]) => `${x}${que ? ` ${que}` : ""}`).join("\n"),
        fijo(fck / GAMMA_MATERIALES.hormigon.persistente, 1),
      ]);
      if (dosis.fckMin !== null && fck < dosis.fckMin) avisos.push(`${NOMBRE_ELEMENTO[e]}: con la exposición ${clases.join(" + ")}, el Código Estructural espera al menos ${dosis.fckMin} N/mm² (tabla 43.2.1.b), y es de ${num(fck, 0)}.`);
      const r = recubrimientoDurabilidad(clases, fck, "armado", opciones);
      if (r.indeterminadas.length) avisos.push(`${NOMBRE_ELEMENTO[e]}: para la exposición ${r.indeterminadas.join(" + ")} la norma no da el recubrimiento${h.cemento ? ` con ${h.cemento}` : " sin decir el cemento"}: hay que fijarlo.`);
      else if (r.cmin !== null) {
        // CE 44.2.1.1: el mínimo, también por el árido (0,8·TM), más el margen del control
        const pide = Math.ceil((Math.max(r.cmin + r.sobreespesorXM, 0.8 * arido) + DELTA_CDEV[opciones.nivelControlEjecucion]) / 5) * 5;
        for (const [x, que] of rec) if (x < pide) avisos.push(`${NOMBRE_ELEMENTO[e]}${que ? ` (${que})` : ""}: el recubrimiento de ${x} mm es menor que los ${pide} mm que pide la durabilidad (CE 44.2.1.1).`);
      }
    }
  }
  const limpieza = hs.has("cimentacion");
  if (limpieza) filas.push(["Limpieza", TIPIFICACION_HORMIGON_LIMPIEZA, "—", "—", "150", "—", "—"]);
  const supuestos = [
    ...([...hs.keys()].some((e) => h.consistencia?.[e] === undefined) ? ["la consistencia"] : []),
    ...(h.arido === undefined ? [`el árido de ${arido} mm`] : []),
    ...(h.control === undefined ? ["el control normal de la ejecución"] : []),
    ...([...hs.keys()].some((e) => !h.exposicion?.[e]) && p.obra?.armado?.exposicion === undefined ? [`la exposición ${d.exposicion}`] : []),
  ];
  if (supuestos.length) avisos.push(`Del hormigón se han supuesto ${lista(supuestos)}: confírmelo en Datos de la obra, «Hormigón en los planos».`);
  return {
    titulo: "Hormigón",
    columnas: [{ titulo: "Elemento", ancho: 30 }, { titulo: "Tipificación", ancho: 42 }, { titulo: "Consistencia", ancho: 24, centro: true }, { titulo: "a/c máx.", ancho: 17, centro: true }, { titulo: "Cemento mín. kg/m³", ancho: 28, centro: true }, { titulo: "Recubrimiento nominal, mm", ancho: 34, centro: true }, { titulo: "fcd N/mm²", ancho: 20, centro: true }],
    filas,
    notas: [
      `Control de la ejecución ${control}: margen de recubrimiento de ${DELTA_CDEV[opciones.nivelControlEjecucion]} mm (CE tabla 43.4.1). Control del hormigón estadístico. Vida útil de proyecto: ${vidaUtil} años.${h.cemento ? ` Cemento: ${h.cemento}.` : ""}`,
      ...(limpieza ? ["Contra el terreno, sin encofrar ni hormigón de limpieza, el recubrimiento mínimo es de 70 mm (CE 44.2.1.1)."] : []),
    ],
  };
}

const lista = (xs: readonly string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}` : (xs[0] ?? ""));

function tablaAceros(p: ProyectoPlanos): Tabla | null {
  const f = p.modelo;
  const fyk = p.obra?.armado?.fyk ?? DATOS_ARMADO.fyk;
  const usados = new Set([...(f.pilares ?? []).flatMap((x) => [x.seccion, ...(x.tramos ?? []).map((t) => t.seccion)]), ...(f.vigas ?? []).map((v) => v.seccion), ...(f.barras ?? []).map((b) => b.seccion), ...(f.panos ?? []).map((x) => x.seccion)].map((id) => f.secciones.find((s) => s.id === id)?.material));
  const de = (t: "acero" | "madera") => f.materiales.filter((m) => m.tipo === t && usados.has(m.id));
  const filas: string[][] = hormigonesObra(p).size ? [["Armaduras", `B ${fyk} S`, `fyk = ${fyk} N/mm²`, `γs = ${num(GAMMA_MATERIALES.armaduraPasiva.persistente)}; fyd = ${fijo(fyk / GAMMA_MATERIALES.armaduraPasiva.persistente, 0)} N/mm²`]] : [];
  for (const m of de("acero")) {
    const fy = grado(m.id);
    filas.push(["Perfiles", m.id, fy ? `fy = ${fy} N/mm² (hasta 16 mm)` : "—", `γM0 = γM1 = ${num(GAMMA_MATERIALES.aceroEstructural.persistente)}; γM2 = 1,25`]);
  }
  for (const m of de("madera")) {
    if (m.tipo !== "madera") continue;
    const g = TIMBER_GRADES.find((x) => x.id === m.clase);
    filas.push(["Madera", m.clase, g ? `fm,k = ${num(g.fm_k)} N/mm²` : "—", `${g ? `γM = ${num(getGammaM(g.type))}; ` : ""}clase de servicio ${p.obra?.madera?.claseServicio ?? CLASE_SERVICIO_DEFECTO}`]);
  }
  const [conAcero, conMadera] = [filas.some((x) => x[0] !== "Madera"), filas.some((x) => x[0] === "Madera")];
  return filas.length ? { titulo: conAcero && conMadera ? "Aceros y madera" : conMadera ? "Madera" : "Aceros", columnas: [{ titulo: "Uso", ancho: 26 }, { titulo: "Designación", ancho: 30 }, { titulo: "Resistencia", ancho: 48 }, { titulo: "Coeficientes", ancho: 60 }], filas } : null;
}

/** FA3: los muros de carga de fábrica: sus piezas, su mortero y lo que se exige a su ejecución. */
function tablaFabrica(p: ProyectoPlanos, avisos: string[]): Tabla | null {
  const f = p.modelo;
  const suyos = murosDeFabrica(f);
  const usados = f.materiales.filter(esFabrica).filter((m) => (f.muros ?? []).some((w) => suyos.has(w.id) && w.material === m.id));
  if (!usados.length) return null;
  const control = p.obra?.fabrica?.control ?? FABRICA_DEFECTO.control;
  const ejecucion = p.obra?.fabrica?.ejecucion ?? FABRICA_DEFECTO.ejecucion;
  if (!p.obra?.fabrica?.control || !p.obra.fabrica.ejecucion) avisos.push(`De la fábrica se han supuesto el control ${control} de las piezas y la ejecución ${ejecucion}, o uno de los dos: confírmelo en Datos de la obra.`);
  return {
    titulo: "Muros de carga de fábrica",
    columnas: [{ titulo: "Material", ancho: 30 }, { titulo: "Pieza", ancho: 52 }, { titulo: "fb N/mm²", ancho: 20, centro: true }, { titulo: "Mortero", ancho: 20, centro: true }, { titulo: "fk N/mm²", ancho: 20, centro: true }, { titulo: "Muros (espesor, cm)", ancho: 56 }],
    filas: usados.map((m) => [
      m.id,
      NOMBRE_PIEZA_FABRICA[m.pieza].replace(/^./, (x) => x.toUpperCase()),
      m.fb === undefined ? "—" : num(m.fb),
      m.fm === undefined ? "—" : `M ${num(m.fm)}`,
      num(fkFabrica(m)!),
      (f.muros ?? []).filter((w) => w.material === m.id).map((w) => `${w.id} (${num(100 * w.espesor)})`).sort((a, b) => a.localeCompare(b, "es", { numeric: true })).join(", "),
    ]),
    notas: [
      `Control de fabricación de las piezas, categoría ${control}; ejecución, categoría ${ejecucion}: γM = ${num(gammaFabrica(control, ejecucion))} (DB SE-F, tabla 4.8).`,
      "Los muros de fábrica llevan cargas verticales y no arriostran la estructura. Los dinteles de sus huecos no están calculados.",
    ],
  };
}

const DIAMETROS_TABLA = [8, 10, 12, 16, 20, 25, 32];

function tablaDeAnclajes(p: ProyectoPlanos): Tabla | null {
  const fyk = p.obra?.armado?.fyk ?? DATOS_ARMADO.fyk;
  const fcks = unicos([...hormigonesObra(p).values()].flat().map((h) => h.fck)).filter((x) => FCTK_005[x] !== undefined).sort((a, b) => a - b).slice(0, 3);
  if (!fcks.length) return null;
  const ts = fcks.map((fck) => tablaAnclajes(fck, fyk, DIAMETROS_TABLA));
  return {
    titulo: "Longitudes de anclaje y de solape, en cm",
    columnas: [{ titulo: "Ø", ancho: 12, centro: true }, ...fcks.flatMap((x) => [{ titulo: `HA-${x} anclaje I`, ancho: 18, centro: true as const }, { titulo: `HA-${x} anclaje II`, ancho: 18, centro: true as const }, { titulo: `HA-${x} solape I`, ancho: 18, centro: true as const }, { titulo: `HA-${x} solape II`, ancho: 18, centro: true as const }])],
    filas: DIAMETROS_TABLA.map((o, i) => [`Ø${o}`, ...ts.flatMap((t) => [t.anclaje.I[i]!, t.anclaje.II[i]!, t.solape.I[i]!, t.solape.II[i]!].map(String))]),
    notas: [
      "Para las barras que no llevan su largo en los planos. En prolongación recta y con la barra a su límite elástico (CE Anejo 19 §8.4 y §8.7). Solapando más de la mitad de las barras en una misma sección (α6 = 1,5).",
      "I, adherencia buena: barras verticales, las de piezas de hasta 25 cm de canto y las de los 25 cm de abajo de las demás. II, las otras. En piezas de más de 60 cm, sólo son de II los 30 cm de arriba.",
      "En tracción, con patilla y un recubrimiento lateral de más de 3Ø, el anclaje se multiplica por 0,7.",
    ],
  };
}

type Clase = "G" | "Q" | "S";
const vertical = (c: Extract<CargaFisica, { q: unknown }>): number => -c.q[2];

function tablaCargas(p: ProyectoPlanos, nombre: (planta: string) => string): Tabla | null {
  const f = p.modelo;
  const cotas = cotasPlantas(f.plantas);
  const claseDe = (caso: string): Clase | null => {
    const c = f.casos.find((x) => x.id === caso);
    const t = c?.accion?.tipo;
    return t === "G" ? (c!.accion!.permanente && c!.accion!.permanente !== "peso" ? null : "G") : t === "Q" || t === "S" ? t : !t && c?.pesoPropio ? "G" : null;
  };
  const filas: string[][] = [];
  let zonas = false;
  let inclinadas = false;
  const suma = (xs: readonly number[]) => xs.map((x) => fijo(x, 2)).join(" + ");
  f.plantas.forEach((pl, k) => {
    const piezas = [
      ...(f.losas ?? []).filter((l) => l.planta === pl.id).map((l) => {
        const m = f.materiales.find((x) => x.id === l.material);
        const w = m && ppLosa(l, m);
        if (l.plano) inclinadas = true;
        return { id: l.id, pp: w ? `${fijo(w.pp, 2)}${Math.abs(w.pp - w.ppAbaco) > 0.005 ? ` (ábacos, ${fijo(w.ppAbaco, 2)})` : ""}` : "—" };
      }),
      ...(f.panos ?? []).filter((x) => x.planta === pl.id).map((x) => {
        const w = ppDePano(f, x);
        if (x.plano) inclinadas = true;
        return { id: x.id, pp: w === undefined ? "—" : fijo(w, 2) };
      }),
      ...(f.faldones ?? []).filter((x) => x.planta === pl.id).map((x) => ((inclinadas = true), { id: x.id, pp: "—" })),
    ];
    const superficies = (f.cargas ?? []).flatMap((c) => (c.tipo === "superficie" && c.planta === pl.id && Math.abs(c.q[2]) > 1e-9 ? [c] : []));
    /** Lo que lleva cada forjado de cada clase: en todo él y en zonas. */
    const de = (id: string, clase: Clase): string => {
      const suyas = superficies.filter((c) => claseDe(c.caso) === clase && [c.losa ?? c.pano ?? c.faldon ?? id].includes(id));
      const enTodo = suyas.filter((c) => !c.zona).map(vertical);
      const enZonas = unicos(suyas.filter((c) => c.zona).map(vertical)).sort((a, b) => a - b);
      if (enZonas.length) zonas = true;
      return [suma(enTodo), ...(enZonas.length ? [`en zonas, ${enZonas.length > 3 ? `${fijo(enZonas[0]!, 2)} a ${fijo(enZonas[enZonas.length - 1]!, 2)}` : enZonas.map((x) => fijo(x, 2)).join(" y ")}`] : [])].filter(Boolean).join("; ") || "—";
    };
    // Los forjados con lo mismo, en una fila
    const grupos = new Map<string, string[]>();
    for (const x of piezas) {
      const clave = JSON.stringify([x.pp, de(x.id, "G"), de(x.id, "Q"), de(x.id, "S")]);
      grupos.set(clave, [...(grupos.get(clave) ?? []), x.id]);
    }
    const losasDe = new Set((f.losas ?? []).filter((l) => l.planta === pl.id).map((l) => l.id));
    const vigasDe = new Set((f.vigas ?? []).filter((v) => v.planta === pl.id).map((v) => v.id));
    const lineales = unicos(
      (f.cargas ?? []).flatMap((c) => {
        const enElla = (c.tipo === "lineal" && c.planta === pl.id) || (c.tipo === "borde" && losasDe.has(c.losa)) || (c.tipo === "viga" && vigasDe.has(c.viga));
        return enElla && "q" in c && claseDe(c.caso) !== null && c.q[2] < -1e-9 ? [Number(vertical(c).toFixed(2)), ...("qb" in c && c.qb ? [Number((-c.qb[2]).toFixed(2))] : [])] : [];
      }),
    ).filter((x) => x > 0).sort((a, b) => a - b);
    const textoLineales = !lineales.length ? "—" : lineales.length > 4 ? `${fijo(lineales[0]!, 2)} a ${fijo(lineales[lineales.length - 1]!, 2)}` : lineales.map((x) => fijo(x, 2)).join("; ");
    let primera = true;
    for (const [clave, ids] of grupos) {
      filas.push([primera ? `${nombre(pl.id)}\n${conSigno(cotas[k]!)}` : "", ids.join(", "), ...(JSON.parse(clave) as string[]), primera ? textoLineales : ""]);
      primera = false;
    }
    if (!grupos.size && lineales.length) filas.push([`${nombre(pl.id)}\n${conSigno(cotas[k]!)}`, "—", "—", "—", "—", "—", textoLineales]);
  });
  if (!filas.length) return null;
  const usos = unicos(f.casos.flatMap((c) => (c.accion?.tipo === "Q" && typeof c.accion.psi === "string" ? [TEXTO_PSI[c.accion.psi] ?? c.accion.psi] : [])));
  return {
    titulo: "Cargas de cada planta, en kN/m² (valores característicos)",
    columnas: [{ titulo: "Planta", ancho: 34 }, { titulo: "Forjados", ancho: 34 }, { titulo: "Peso propio", ancho: 28, centro: true }, { titulo: "Cargas muertas", ancho: 30, centro: true }, { titulo: "Uso", ancho: 26, centro: true }, { titulo: "Nieve", ancho: 20, centro: true }, { titulo: "Lineales, kN/m", ancho: 28, centro: true }],
    filas,
    notas: [
      ...(usos.length ? [`Sobrecargas de uso: ${usos.join("; ")}.`] : []),
      "Las lineales: cerramientos, petos y tabiques sobre vigas y forjados. El peso propio de vigas, pilares y muros va aparte.",
      ...((f.panos ?? []).some((x) => x.chapa) ? [`Forjados de chapa colaborante. ${AVISO_FABRICANTE}.`] : []),
      ...(zonas ? ["«En zonas»: sólo en una parte del forjado."] : []),
      ...(inclinadas ? ["En los forjados inclinados, el uso y la nieve van por metro cuadrado en planta, y lo demás, por metro cuadrado de forjado."] : []),
    ],
  };
}

const TEXTO_PSI: Partial<Record<PsiNombrado, string>> = {
  "uso-A": "categoría A (residencial)",
  "uso-B": "categoría B (administrativo)",
  "uso-C": "categoría C (acceso al público)",
  "uso-D": "categoría D (comercial)",
  "uso-E": "categoría E (aparcamiento)",
  "uso-G1": "categoría G1 (cubierta sólo para conservación, de menos de 20°)",
  "uso-G2": "categoría G2 (cubierta sólo para conservación)",
  "nieve-hasta-1000": "Nieve, hasta 1 000 m de altitud",
  "nieve-mas-de-1000": "Nieve, por encima de 1 000 m",
  viento: "Viento",
  temperatura: "Temperatura",
};

function tablaAcciones(p: ProyectoPlanos): Tabla {
  const f = p.modelo;
  const filas: string[][] = [];
  const e = emplazamientoDe(f);
  const prov = provinciaEmplazamiento(e);
  if (e?.municipio || prov) filas.push(["Emplazamiento", `${[e?.municipio, prov && prov.nombre !== e?.municipio ? prov.nombre : ""].filter(Boolean).join(", ")}${e?.altitud !== undefined ? `. Altitud, ${num(e.altitud, 0)} m` : ""}`]);
  const aMano = (t: "W" | "E" | "S") => f.casos.filter((c) => c.accion?.tipo === t && (f.cargas ?? []).some((x) => x.caso === c.id)).map((c) => c.id);
  const v = calcularViento(f)?.viento;
  const w = aMano("W");
  if (v)
    filas.push([
      "Viento (DB SE-AE 3.3)",
      `${v.qbOrigen === "zona" ? `Zona ${v.zona}, vb = ${ZONAS_EOLICAS[v.zona].vb} m/s. ` : ""}Presión dinámica qb = ${num(v.qb)} kN/m². Aspereza ${v.aspereza}.${[v.x, v.y].some((d) => d.plantas.length) ? ` Coeficientes de presión y de succión: según X, ${num(v.x.cp)} y ${num(v.x.cs)}; según Y, ${num(v.y.cp)} y ${num(v.y.cs)}.` : ""}${v.caras ? " En la cubierta y las fachadas ligeras, por las zonas del Anejo D." : ""}`,
    ]);
  else filas.push(["Viento", w.length ? `Con sus cargas escritas, en los casos ${w.join(", ")}.` : "No se ha considerado."]);
  const n = nieveObra(f).nieve;
  const s = aMano("S");
  if (n?.sk != null) filas.push(["Nieve (DB SE-AE 3.5)", `Sobre un terreno horizontal, sk = ${num(n.sk)} kN/m²${n.zona ? ` (zona ${n.zona})` : ""}.${s.length ? "" : " No hay cargas de nieve."}`]);
  else filas.push(["Nieve", s.length ? `Con sus cargas escritas, en ${s.join(", ")}.` : "No se ha considerado."]);
  const x = calcularSismo(f)?.espectro;
  const es = aMano("E");
  if (x) {
    const z = x.emplazamiento;
    const importancia = x.importancia === "especial" ? "especial" : "normal";
    filas.push([
      "Sismo (NCSE-02)",
      `ab = ${num(z.ab, 3)}·g; K = ${num(z.K)}. Terreno ${x.terreno}, C = ${num(z.C)}. Importancia ${importancia}. S = ${num(z.S)}; ac = ${num(z.ac, 3)}·g. Ductilidad ${x.mu[0] === x.mu[1] ? `μ = ${num(x.mu[0])}` : `μ = ${num(x.mu[0])} según X y ${num(x.mu[1])} según Y`}; amortiguamiento, ${num(x.omega)} %. Análisis modal espectral.`,
    ]);
  } else filas.push(["Sismo", es.length ? `Con sus cargas escritas, en los casos ${es.join(", ")}.` : "No se ha considerado."]);
  const t = p.obra?.terreno;
  if (t?.tensionAdmisible) filas.push(["Terreno", `Tensión admisible, ${num(t.tensionAdmisible, 0)} kPa${t.tensionAdmisibleSismo ? ` (con sismo, ${num(t.tensionAdmisibleSismo, 0)})` : ""}. Tierras sobre las zapatas, ${num(t.pesoEspecifico ?? 18)} kN/m³. Debe confirmarse con el estudio geotécnico.`]);
  const balastos = unicos((f.losas ?? []).flatMap((l) => (l.cimentacion ? [l.cimentacion.balasto] : [])));
  if (balastos.length) filas.push(["Balasto de las losas", balastos.map((b) => `${num(b, 0)} kN/m³`).join("; ")]);
  const i = p.obra?.incendio;
  if (i && (i.resistencia || Object.keys(i.plantas ?? {}).length || i.zonas?.length)) {
    const porPlanta = Object.entries(i.plantas ?? {}).map(([id, r]) => `${f.plantas.find((q) => q.id === id)?.nombre ?? id}, R ${r}`);
    filas.push(["Resistencia al fuego (DB SI 6)", [i.resistencia ? `R ${i.resistencia}` : "", ...porPlanta, ...(i.zonas?.length ? ["y la de sus zonas"] : [])].filter(Boolean).join("; ")]);
  }
  return { titulo: "Acciones y terreno", sinCabecera: true, columnas: [{ titulo: "", ancho: 42 }, { titulo: "", ancho: 150 }], filas };
}

function tablaCoeficientes(p: ProyectoPlanos): Tabla {
  const f = p.modelo;
  const tipos = new Set(f.casos.map((c) => c.accion?.tipo));
  const empuje = f.casos.some((c) => c.accion?.tipo === "G" && c.accion.permanente && c.accion.permanente !== "peso");
  const conViento = tipos.has("W") || !!calcularViento(f)?.viento;
  const psis = unicos([...f.casos.flatMap((c) => (typeof c.accion?.psi === "string" ? [c.accion.psi] : [])), ...(conViento ? (["viento"] as const) : [])]).sort((a, b) => PSI_NOMBRES.indexOf(a) - PSI_NOMBRES.indexOf(b));
  const filas: string[][] = [
    ["Permanentes", "1,35", "0,80", "—", "—", "—"],
    ...(empuje ? [["Empuje del terreno", "1,35", "0,70", "—", "—", "—"]] : []),
    ...psis.map((k) => {
      const v = psiDe(k);
      const t = TEXTO_PSI[k] ?? k;
      return [t.startsWith("categoría") ? `Uso, ${t}` : t, "1,50", "0", num(v.psi0), num(v.psi1), num(v.psi2)];
    }),
  ];
  return {
    titulo: "Coeficientes de las acciones (DB SE, tablas 4.1 y 4.2)",
    columnas: [{ titulo: "Acción", ancho: 80 }, { titulo: "γ desf.", ancho: 20, centro: true }, { titulo: "γ fav.", ancho: 20, centro: true }, { titulo: "ψ0", ancho: 14, centro: true }, { titulo: "ψ1", ancho: 14, centro: true }, { titulo: "ψ2", ancho: 14, centro: true }],
    filas,
    notas: ["Resistencia, en situación persistente o transitoria. En la extraordinaria y en la sísmica, las acciones van con γ = 1."],
  };
}

function tablaNormas(p: ProyectoPlanos): Tabla {
  const f = p.modelo;
  const tipos = new Set(f.materiales.map((m) => m.tipo));
  const cimenta = [p.armado?.zapatas, p.armado?.zapatasCombinadas, p.armado?.zapatasCorridas, p.armado?.encepados, p.armado?.encepadosCorridos].some((x) => Object.keys(x ?? {}).length) || (f.losas ?? []).some((l) => l.cimentacion);
  const r: [string, string][] = [
    ["Bases y acciones", "CTE DB SE y DB SE-AE"],
    ...(hormigonesObra(p).size ? [["Hormigón", "Código Estructural (RD 470/2021), Anejo 19"] as [string, string]] : []),
    ...(tipos.has("acero") ? [["Acero", "Código Estructural (RD 470/2021), Anejo 22"] as [string, string]] : []),
    ...(tipos.has("madera") ? [["Madera", "CTE DB SE-M"] as [string, string]] : []),
    ...(murosDeFabrica(f).size ? [["Fábrica", "CTE DB SE-F"] as [string, string]] : []),
    ...(cimenta ? [["Cimentación", "CTE DB SE-C"] as [string, string]] : []),
    ...(calcularSismo(f)?.espectro ? [["Sismo", "NCSE-02 (RD 997/2002)"] as [string, string]] : []),
    ...(p.obra?.incendio?.resistencia ? [["Incendio", "CTE DB SI, sección SI 6"] as [string, string]] : []),
  ];
  return { titulo: "Normas aplicadas", sinCabecera: true, columnas: [{ titulo: "", ancho: 42 }, { titulo: "", ancho: 150 }], filas: r };
}

/** Los cuadros de la obra, en su orden, y lo que conviene revisar de ellos. */
export function tablasGenerales(p: ProyectoPlanos, nombre: (planta: string) => string): { tablas: Tabla[]; avisos: string[] } {
  const avisos: string[] = [];
  const hormigon = tablaHormigon(p, avisos);
  const tablas = [hormigon, tablaAceros(p), tablaFabrica(p, avisos), tablaDeAnclajes(p), tablaCargas(p, nombre), tablaAcciones(p), tablaCoeficientes(p), tablaNormas(p)].filter((t): t is Tabla => !!t);
  return { tablas, avisos: unicos(avisos) };
}
