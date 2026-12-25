/**
 * JU5 (`docs/fem3d/justificacion.md` §10): el desarrollo de las comprobaciones de una pieza de madera, CTE DB SE-M:
 * los estados límite últimos de su sección en los dos ejes y sus tres flechas. Los números, los de `prepararSeccion` y
 * `flechasMadera`, que son los que comprueban.
 */
import type { OrigenFlechaMadera } from "../madera/comprobar.ts";
import type { OrigenMadera } from "../madera/pieza.ts";
import { FILAS_MADERA, KCR, KM, kForma, moduloTorsion, type FilaMadera } from "../madera/seccion.ts";
import { RUIDO_FLECHA, type DesarrolloAcero } from "./acero.ts";
import { Desarrollo } from "./desarrollo.ts";

const M = "CTE DB SE-M ";
const uso = { que: "Aprovechamiento" };
const MINIMO = 1e-6;
const DURACION: Record<string, string> = { permanente: "permanente", larga: "larga", media: "media", corta: "corta", instantanea: "instantánea" };

/** Por fila: las componentes que solicitan. */
const COLUMNAS: Record<FilaMadera, number[]> = {
  flexion: [4, 5],
  flexotraccion: [0, 4, 5],
  flexocompresion: [0, 4, 5],
  "pandeo-y": [0, 4, 5],
  "pandeo-z": [0, 4, 5],
  vuelco: [0, 4],
  "cortante-z": [2],
  "cortante-y": [1],
  torsion: [3],
  "cortante-torsion": [1, 2, 3],
};

export function desarrolloMadera(o: OrigenMadera): DesarrolloAcero {
  const { sec, w } = o;
  const x = sec.entrada;
  const g = x.grado;
  const id = FILAS_MADERA[w.fila]!;
  const [N, Vy, Vz, T, My, Mz] = w.esfuerzos as [number, number, number, number, number, number];
  const d = new Desarrollo();
  const [hayY, hayZ] = [Math.abs(My) > MINIMO, Math.abs(Mz) > MINIMO];
  const flexion = !/cortante|torsion$/.test(id) || id === "flexotraccion";
  const soloY = id === "vuelco";
  const comprime = N < -MINIMO;

  d.bloque("Solicitación");
  if (flexion) {
    if (id !== "flexion" && (!soloY || comprime)) d.dato("N", "N_{Ed}", Math.abs(N), "kN", { que: N > 0 ? "Tracción" : "Compresión" });
    if (hayY) d.dato("My", "M_{y,Ed}", Math.abs(My), "kN·m", { que: "En el plano del canto" });
    if (hayZ && !soloY) d.dato("Mz", "M_{z,Ed}", Math.abs(Mz), "kN·m", { que: "En el plano del ancho" });
  } else {
    if (id !== "torsion" && id !== "cortante-y") d.dato("Vz", "V_{z,Ed}", Math.abs(Vz), "kN", { que: "Según el canto" });
    if (id === "cortante-y" || (id === "cortante-torsion" && Math.abs(Vy) > MINIMO)) d.dato("Vy", "V_{y,Ed}", Math.abs(Vy), "kN", { que: "Según el ancho" });
    if (id !== "cortante-z" && id !== "cortante-y") d.dato("T", "T_{Ed}", Math.abs(T), "kN·m");
  }

  d.bloque("Sección y material");
  d.dato("b", "b", x.b, "mm", { que: "Ancho" });
  d.dato("h", "h", x.h, "mm", { que: "Canto" });
  d.dato("km", "k_{mod}", w.factor?.kmod ?? 1, "", { que: `Con la carga de menor duración de la combinación${w.factor ? `, ${DURACION[w.factor.duracion]}` : ""}`, articulo: `${M}tabla 2.4` });
  d.dato("gM", "γ_{M}", w.factor?.gammaM ?? 1, "", { articulo: `${M}tabla 2.3`, ...(w.factor?.gammaM === 1 ? { nota: "1 en las situaciones extraordinarias y con el sismo" } : {}) });
  if (x.ksys) d.dato("ks", "k_{sys}", x.ksys, "", { que: "Las piezas trabajan unidas por el tablero", articulo: `${M}2.2.1.2(4)` });
  const f = `${x.ksys ? "ks*" : ""}km`;
  const resistencia = (idf: string, nombre: string, fk: number, que: string, kh?: number) => {
    d.dato(`${idf}k`, `f_{${nombre},k}`, fk, "N/mm²", { que });
    if (kh !== undefined && kh !== 1) {
      d.dato(`kh${idf}`, "k_{h}", kh, "", { que: "Una pieza pequeña resiste algo más a flexión", articulo: `${M}2.2.1.2(2)` });
      return d.paso(idf, `f_{${nombre},d}`, `${f}*kh${idf}*${idf}k/gM`, "N/mm²");
    }
    return d.paso(idf, `f_{${nombre},d}`, `${f}*${idf}k/gM`, "N/mm²", { articulo: `${M}(2.6)` });
  };
  const flexionY = () => {
    if (!hayY) return;
    resistencia("fmy", "m,y", g.fm_k, "Resistencia a flexión", sec.khY);
    d.paso("Wy", "W_{y}", "b*h^2/6", "mm³");
    d.paso("sy", "σ_{m,y}", "10^6*My/Wy", "N/mm²");
  };
  const flexionZ = () => {
    if (!hayZ) return;
    resistencia("fmz", "m,z", g.fm_k, "Resistencia a flexión de lado", sec.khZ);
    d.paso("Wz", "W_{z}", "h*b^2/6", "mm³");
    d.paso("sz", "σ_{m,z}", "10^6*Mz/Wz", "N/mm²");
  };
  /** Los términos de flexión: en un plano entero y en el otro por km. */
  const y = hayY ? "sy/fmy" : "";
  const z = hayZ ? "sz/fmz" : "";
  const con = (a: string, k: string) => [a, k && `${KM}*${k}`].filter(Boolean).join(" + ");
  const esviada = y && z ? `max(${con(y, z)}, ${con(z, y)})` : y || z;
  const mas = (s: string) => (s ? ` + ${s}` : "");
  const compresion = () => {
    resistencia("fc", "c,0", g.fc0_k, "Resistencia a compresión según la fibra");
    d.paso("sc", "σ_{c}", "1000*N/(b*h)", "N/mm²");
  };
  const E = () => d.dato("E", "E_{0,k}", 1000 * g.E0_05, "N/mm²", { que: "Módulo de elasticidad característico" });
  const pandeo = (eje: "y" | "z", rel: number, chi: number, Lk: number) => {
    d.bloque(eje === "y" ? "Pandeo en el plano del canto" : "Pandeo en el plano del ancho");
    d.dato("Lk", "L_{k}", Lk, "mm", { que: "Longitud de pandeo" });
    E();
    d.paso("la", "λ", `Lk/(${eje === "y" ? "h" : "b"}/sqrt(12))`, "", { que: "Esbeltez mecánica" });
    d.paso("rel", "λ_{rel}", "la/pi*sqrt(fck/E)", "", { articulo: `${M}(6.23)`, modulo: rel });
    if (rel <= 0.3) d.dato("chi", "χ_{c}", chi, "", { que: "Sin reducción: la esbeltez no pasa de 0,3", articulo: `${M}6.3.2.2` });
    else {
      d.dato("be", "β_{c}", g.type === "glulam" ? 0.1 : 0.2, "", { que: g.type === "glulam" ? "Madera laminada" : "Madera maciza" });
      d.paso("kv", "k_{v}", "0.5*(1 + be*(rel - 0.3) + rel^2)", "", { articulo: `${M}(6.29)` });
      d.paso("chi", "χ_{c}", "min(1, 1/(kv + sqrt(kv^2 - rel^2)))", "", { que: "Reducción por pandeo", articulo: `${M}(6.27)`, modulo: chi });
    }
  };
  const cortante = (eje: "y" | "z") => {
    d.paso(`t${eje}`, `τ_{${eje}}`, `1.5*1000*V${eje}/(${KCR}*b*h)`, "N/mm²", { nota: "Las fendas dejan trabajando el 67 % de la sección (kcr)", articulo: `${M}6.1.8` });
  };
  const torsion = () => {
    d.dato("Wt", "W_{tor}", moduloTorsion(x.b, x.h), "mm³", { que: "Módulo resistente a torsión de un rectángulo" });
    d.paso("tt", "τ_{tor}", "10^6*T/Wt", "N/mm²");
    d.paso("kf", "k_{forma}", "min(1 + 0.15*max(b, h)/min(b, h), 2)", "", { articulo: `${M}(6.15)`, modulo: kForma(x.b, x.h) });
  };
  const cerrar = (formula: string, articulo?: string, extra: Partial<DesarrolloAcero> = {}): DesarrolloAcero => ({ d, u: d.paso("u", "η", formula, "", { ...uso, ...(articulo ? { articulo: `${M}${articulo}` } : {}), modulo: w.u }), de: { columnas: COLUMNAS[id].filter((k) => (k !== 0 || Math.abs(N) > MINIMO) && (k !== 5 || hayZ) && (k !== 1 || id === "cortante-y" || Math.abs(Vy) > MINIMO)), esfuerzos: w.esfuerzos }, ...extra });

  switch (id) {
    case "flexion":
      flexionY();
      flexionZ();
      d.bloque("Comprobación", hayY && hayZ ? { nota: "En una sección rectangular, la flexión del otro plano cuenta por 0,7." } : {});
      return cerrar(esviada, "6.1.7");
    case "flexotraccion":
      resistencia("ft", "t,0", g.ft0_k, "Resistencia a tracción según la fibra");
      d.paso("st", "σ_{t}", "1000*N/(b*h)", "N/mm²");
      flexionY();
      flexionZ();
      d.bloque("Comprobación");
      return cerrar(`st/ft${mas(esviada)}`, "6.2.2");
    case "flexocompresion":
      compresion();
      flexionY();
      flexionZ();
      d.bloque("Comprobación", { nota: "La compresión va al cuadrado: la sección se deforma antes de romper." });
      return cerrar(`(sc/fc)^2${mas(esviada)}`, "6.2.3");
    case "pandeo-y":
    case "pandeo-z": {
      const enY = id === "pandeo-y";
      compresion();
      flexionY();
      flexionZ();
      pandeo(enY ? "y" : "z", enY ? sec.lambdaRelY : sec.lambdaRelZ, enY ? sec.chiY : sec.chiZ, enY ? x.Lky : x.Lkz);
      d.bloque("Comprobación");
      const m = enY ? con(y, z) : con(z, y);
      return cerrar(`sc/(chi*fc)${mas(m)}`, "6.3.2");
    }
    case "vuelco": {
      const lado = My >= 0 ? 0 : 1;
      flexionY();
      if (comprime) compresion();
      d.bloque("Vuelco", { nota: `Se comprime el borde ${lado ? "inferior" : "superior"}.` });
      d.dato("lc", "L", lado ? x.lcrInf : x.lcrSup, "mm", { que: "Entre los puntos que sujetan ese borde de lado" });
      d.paso("lef", "L_{ef}", "lc + 2*h", "mm", { que: "Con la carga en ese borde", articulo: `${M}tabla 6.2` });
      if (!d.tiene("E")) E();
      d.paso("sm", "σ_{m,crít}", "0.78*b^2*E/(h*lef)", "N/mm²", { articulo: `${M}(6.32)` });
      d.paso("rm", "λ_{rel,m}", "sqrt(fmyk/sm)", "", { modulo: sec.lambdaM[lado] });
      const l = sec.lambdaM[lado];
      if (l <= 0.75) d.dato("kc", "k_{crít}", 1, "", { que: "No vuelca: la esbeltez no pasa de 0,75", articulo: `${M}6.3.3.3` });
      else d.paso("kc", "k_{crít}", l <= 1.4 ? "1.56 - 0.75*rm" : "1/rm^2", "", { que: "Reducción por vuelco", articulo: `${M}6.3.3.3`, modulo: sec.kcrit[lado] });
      if (comprime) {
        // El pandeo de lado, con sus símbolos ya puestos
        d.bloque("Pandeo en el plano del ancho");
        d.dato("Lk", "L_{k}", x.Lkz, "mm", { que: "Longitud de pandeo" });
        d.paso("rel", "λ_{rel}", "Lk/(b/sqrt(12))/pi*sqrt(fck/E)", "", { articulo: `${M}(6.23)`, modulo: sec.lambdaRelZ });
        if (sec.lambdaRelZ <= 0.3) d.dato("chi", "χ_{c}", sec.chiZ, "", { que: "Sin reducción" });
        else {
          d.dato("be", "β_{c}", g.type === "glulam" ? 0.1 : 0.2);
          d.paso("kv", "k_{v}", "0.5*(1 + be*(rel - 0.3) + rel^2)", "", { articulo: `${M}(6.29)` });
          d.paso("chi", "χ_{c}", "min(1, 1/(kv + sqrt(kv^2 - rel^2)))", "", { articulo: `${M}(6.27)`, modulo: sec.chiZ });
        }
        d.bloque("Comprobación");
        return cerrar("(sy/(kc*fmy))^2 + sc/(chi*fc)", "(6.43)");
      }
      d.bloque("Comprobación");
      return cerrar("sy/(kc*fmy)", "(6.40)");
    }
    case "cortante-z":
    case "cortante-y": {
      const eje = id === "cortante-z" ? "z" : "y";
      resistencia("fv", "v", g.fv_k, "Resistencia a cortante");
      d.bloque("Comprobación");
      cortante(eje);
      return cerrar(`t${eje}/fv`, "6.1.8");
    }
    case "torsion":
      resistencia("fv", "v", g.fv_k, "Resistencia a cortante");
      d.bloque("Comprobación");
      torsion();
      return cerrar("tt/(kf*fv)", "(6.14)");
    case "cortante-torsion": {
      resistencia("fv", "v", g.fv_k, "Resistencia a cortante");
      d.bloque("Comprobación", { nota: "La norma no da una regla para los dos a la vez: se suman, que es del lado de la seguridad." });
      cortante("z");
      if (d.tiene("Vy")) cortante("y");
      torsion();
      return cerrar(d.tiene("Vy") ? "tt/(kf*fv) + max(tz, ty)/fv" : "tt/(kf*fv) + tz/fv");
    }
  }
}

/** Las tres flechas del DB SE 4.3.3.1, con la fluencia de la madera. */
export function desarrolloFlechaMadera(o: OrigenFlechaMadera): DesarrolloAcero | null {
  const { f, tipo, kdef } = o;
  const j = f.s.indexOf(o.s);
  if (j < 0) return null;
  const d = new Desarrollo();
  const mm = (x: number) => 1000 * x;
  const c = f.caracteristica.find((x) => x.comb === o.comb);
  d.bloque("Flecha", { nota: `La elástica del cálculo, ${f.voladizo ? "respecto a su apoyo" : "respecto a la recta entre sus apoyos"}, y lo que la madera fluye con el tiempo.` });
  if (tipo !== "confort") d.dato("kd", "k_{def}", kdef, "", { que: "Lo que añade la fluencia", articulo: `${M}tabla 7.1` });
  if (tipo === "apariencia") {
    const cp = f.cuasipermanente.find((x) => x.comb === o.comb);
    if (!cp) return null;
    d.dato("dcp", "δ_{cp}", mm(cp.relativa[j]!), "mm", { que: "Con la combinación casi permanente" });
    d.paso("def", "δ", "(1 + kd)*abs(dcp)", "mm", { modulo: mm(o.valor), ruido: RUIDO_FLECHA });
  } else {
    if (!c) return null;
    d.dato("dc", "δ_{c}", mm(c.relativa[j]!), "mm", { que: "Con la combinación característica" });
    if (tipo === "confort") {
      const g = f.permanente?.relativa[j] ?? 0;
      d.dato("dg", "δ_{G}", mm(g), "mm", { que: "La de las cargas permanentes, que no cuenta" });
      d.paso("def", "δ", "abs(dc - dg)", "mm", { que: "La de las variables", modulo: mm(o.valor), ruido: RUIDO_FLECHA });
    } else {
      const pp = f.pesoPropio?.relativa[j] ?? 0;
      const abajo = c.relativa[j]! - pp + Math.max(0, ...f.cuasipermanente.map((x) => kdef * x.relativa[j]!));
      const signo = Math.abs(abajo - o.valor) <= 1e-12 + 1e-9 * Math.abs(o.valor) ? 1 : -1;
      const cp = f.cuasipermanente.reduce<number>((m, x) => Math.max(m, signo * x.relativa[j]!), 0);
      d.dato("dpp", "δ_{pp}", mm(pp), "mm", { que: "La del peso propio: ya estaba al construir lo de encima" });
      d.dato("dcp", "δ_{cp}", mm(signo * cp), "mm", { que: "La casi permanente que más fluye hacia ese lado" });
      d.paso("def", "δ", "abs(dc - dpp + kd*dcp)", "mm", { que: "Lo que se mueve después", modulo: mm(o.valor), ruido: RUIDO_FLECHA });
    }
  }
  d.dato("L", "L", mm(f.luz), "mm", { que: f.voladizo ? "El doble del vuelo" : "Luz", ...(f.voladizo ? { articulo: "CTE DB SE 4.3.3.1(4)" } : {}) });
  d.paso("adm", "δ_{adm}", `L/${o.denominador}`, "mm", { articulo: `CTE DB SE 4.3.3.1(${tipo === "integridad" ? 1 : tipo === "confort" ? 2 : 3})` });
  return { d, u: d.paso("u", "η", "def/adm", "", uso) };
}
