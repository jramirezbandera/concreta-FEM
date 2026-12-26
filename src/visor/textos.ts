/** Los números y los textos como se enseñan al ingeniero, en la app y en las hojas (`src/hojas/`). */
const MENOS = "−";
const MILES = " ";

/** `v` con `dec` decimales. */
export function fmt(v: number | null | undefined, dec = 2): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  if (!Number.isFinite(v)) return v > 0 ? "∞" : `${MENOS}∞`;
  const t = Math.abs(v).toFixed(dec);
  const [ent, frac] = t.split(".");
  const conMiles = ent!.length > 4 ? ent!.replace(/\B(?=(\d{3})+(?!\d))/g, MILES) : ent!;
  const cero = Number(t) === 0;
  return `${v < 0 && !cero ? MENOS : ""}${conMiles}${frac ? `,${frac}` : ""}`;
}

/** Un código interno de la investigación o de una fase (C1-d, RV-a, H43, E5, D4, CY3, fase LV…). */
export const CODIGO_INTERNO = /^(?:fase\s+)?(?:[A-Z]{1,3}\d{0,2}-[a-z0-9]{1,2}|H\d{2}|E[1-7]|D[1-9]|CY\d|LV\d?|AU-\d+|SP-\d+)$/;

/** Lo de dentro de unos paréntesis es sólo una lista de códigos internos («C1-d», «H52, C2-a, G-4»). */
export const soloCodigos = (dentro: string): boolean => {
  const partes = dentro.split(/\s*[,;]\s*|\s+y\s+/).filter(Boolean);
  return partes.length > 0 && partes.every((x) => CODIGO_INTERNO.test(x));
};

/** Las órdenes de la CLI que tienen su sitio en la app. */
const ORDENES: [RegExp, string][] = [
  [/,? con «fem consultar pieza»/g, ", en Resultados · Diagramas"],
  [/«fem armar» (l[oae]s?) propone/g, "«Proponer» $1 pone"],
  [/propóngalo con «?fem armar»?/g, "pulse «Proponer»"],
  [/«fem armar»/g, "«Proponer»"],
  [/«fem validar» los da todos/g, "Diagnósticos los da todos"],
  [/\s*\((?:de |con |en )?«fem [^»]*»\)/g, ""],
  [/,? (?:de|con|en) «fem [^»]*»/g, ""],
];

/**
 * Un texto que viene del motor, del compilador o de las vistas de la CLI, como se enseña en la app
 * (UI-43 y UI-44): sin los códigos internos entre paréntesis («(C1-d)», «(H52, C2-a, G-4)»), sin
 * las órdenes de la CLI, con «la tolerancia de unión» por ε_snap y con coma decimal. Para el agente
 * y en el informe esos códigos dicen de dónde sale cada hipótesis; al ingeniero en la app, no.
 */
/**
 * UI2-7: las descripciones de las comprobaciones que vienen sin tildes y con «>=» (las de los
 * módulos copiados, que no se editan, y las que los imitan). Sólo palabras que sin tilde no existen.
 */
const SIN_TILDE: Readonly<Record<string, string>> = {
  cuantia: "cuantía", flexion: "flexión", seccion: "sección", separacion: "separación", torsion: "torsión", compresion: "compresión",
  traccion: "tracción", fisuracion: "fisuración", maxima: "máxima", maximo: "máximo", minima: "mínima", minimo: "mínimo",
  geometrica: "geométrica", mecanica: "mecánica", diametro: "diámetro", limite: "límite", critico: "crítico", caracteristica: "característica", instantanea: "instantánea", perimetro: "perímetro",
};
// Ni dentro de un código («torsion-separacion») ni de una ruta
const RE_SIN_TILDE = new RegExp(`(?<![\\w/-])(${Object.keys(SIN_TILDE).join("|")})(?![\\w/-])`, "gi");
const conTildes = (t: string): string =>
  t
    .replace(RE_SIN_TILDE, (w) => {
      const c = SIN_TILDE[w.toLowerCase()]!;
      return w[0] === w[0]!.toUpperCase() ? c[0]!.toUpperCase() + c.slice(1) : c;
    })
    .replace(/>=/g, "≥")
    .replace(/<=/g, "≤");

/**
 * El fichero, la CLI y los mensajes del compilador llaman «paño» a un forjado unidireccional (`panos`). En la app,
 * los paños son los de una cubierta (faldones y fachadas), y ése es un forjado; los de la malla, recuadros.
 */
const sinPanos = (t: string): string =>
  t
    .replace(/esquinas de los paños/g, "esquinas de los recuadros")
    .replace(/rejilla por paño/g, "rejilla por tramo")
    .replace(/losas (ni|o|y) paños unidireccionales/g, "losas $1 forjados unidireccionales")
    .replace(/(?:las )?losas (?:ni|o|y) (?:los )?paños/g, (x) => (x.startsWith("las ") ? "los forjados" : "forjados"))
    .replace(/(?<![«\p{L}])(p|P)año(s?)(?!\p{L}| entre refuerzos)/gu, (_, p: string, s: string) => `${p === "P" ? "F" : "f"}orjado${s}`);

export function textoApp(t: string): string {
  let r = sinPanos(conTildes(t));
  for (const [a, b] of ORDENES) r = r.replace(a, b);
  // Dónde va en el fichero: «(armado.zapatas)»
  r = r.replace(/\s*\(`?(armado|obra)(\.[\w<>-]+)+`?\)/g, "");
  r = r.replace(/\s*\(([^()]*)\)/g, (todo, dentro: string) => {
    if (soloCodigos(dentro)) return "";
    // «(D2; P1, P2)»: sólo el código del principio
    const m = /^([^;]+);\s*(.*)$/.exec(dentro);
    if (m && CODIGO_INTERNO.test(m[1]!.trim())) return todo.replace(dentro, m[2]!);
    return todo;
  });
  return r
    // (una ecuación del Código no es un número: «Cond. 5.38a»)
    .replace(/ a ε_snap/g, " a menos de la tolerancia de unión")
    .replace(/ε_snap/g, "la tolerancia de unión")
    .replace(/recuperad([oa]s?) por SPR/g, "suavizad$1")
    .replace(/(?<!Cond\. )(?<!Cond\. \d\.?)(?<!Cond\. \d\.\d)\d+(?:\.\d+)+/g, (n) => (n.split(".").length > 2 ? n : n.replace(".", ",")));
}
