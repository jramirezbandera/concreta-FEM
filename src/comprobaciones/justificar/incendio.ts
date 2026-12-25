/**
 * Fase JU (`docs/fem3d/incendio.md` §11): el desarrollo de las comprobaciones de incendio. No se vuelve a comprobar la
 * pieza: cada fila lleva apuntado de qué ha salido (`../origenFila.ts`), y el desarrollo rehace su cuenta y tiene que
 * llegar a su número.
 */
import type { Consultas, Respuesta } from "../../compilador/consultas.ts";
import { BANDAS_MUFI } from "../concreta/lib/incendio/anejoD.ts";
import { dec } from "../concreta/lib/units/format.ts";
import { LAMBDA_YESO, type OrigenTablaD } from "../incendio/acero.ts";
import { EQUIVALENCIA_YESO, MUFI_MINIMO, type OrigenTablaC } from "../incendio/hormigon.ts";
import type { OrigenEnsayo } from "../incendio/resultado.ts";
import type { OrigenFuegoMadera, OrigenSinSeccion } from "../madera/incendio.ts";
import { origenDe } from "../origenFila.ts";
import { Desarrollo, NoCuadra } from "./desarrollo.ts";
import { conError, type Justificacion } from "./index.ts";
import { desarrolloMadera, quemado } from "./madera.ts";
import { igualUso } from "./origen.ts";
import { combinacionIncendioDe, desglosar, solicitacionPieza, type Solicitacion } from "./solicitacion.ts";

const uso = { que: "Lo que se pide entre lo que hay" };

function deTablaC(o: OrigenTablaC): Desarrollo {
  const { s, pide, clase } = o;
  const d = new Desarrollo();
  const calizo = !!s.aridoCalizo && pide.tabla !== "C.2";
  const minimo = (id: string, nombre: string, tabla: number, que: string) => {
    const deTabla = `Tabla ${pide.tabla}, R ${clase}, ${pide.opcion}`;
    if (!calizo) d.dato(id, nombre, tabla, "mm", { que: `${que}. ${deTabla}` });
    else {
      d.dato(`${id}t`, `${nombre.replace("}", ",tabla}")}`, tabla, "mm", { que: `${que}. ${deTabla}` });
      d.paso(id, nombre, `0.9*${id}t`, "mm", { que: "Con áridos calizos, un 10 % menos", articulo: "CTE DB SI C.2.1(3)", ruido: 0.051, modulo: id === "bmin" ? pide.b! : pide.am });
    }
  };
  if (o.fila === "negativos") {
    d.bloque("La armadura superior corrida", { nota: `${s.sinNegativos![0]!.toUpperCase()}${s.sinNegativos!.slice(1)}. Por eso la pieza no pasa de R 60, aunque su sección llegue por la tabla.` });
    return d;
  }
  if (o.fila === "eje") {
    d.bloque("Lo que pide la tabla", { nota: "La tabla pide una distancia mínima del eje de las barras a la cara que da al fuego: es lo que tarda en calentarse el acero." });
    minimo("amin", "a_{mín}", pide.amTabla, "Distancia mínima al eje");
    d.bloque("Lo que hay");
    const n = s.barras.length;
    const terminos: string[] = [];
    s.barras.forEach((b, i) => {
      const k = n > 1 ? String(i + 1) : "";
      if (n > 1) d.dato(`A${i}`, `A_{s${k}}`, b.As, "mm²", { que: `Grupo de barras ${k}` });
      d.dato(`a${i}`, `a_{s${k}}`, b.eje, "mm", { que: "Recubrimiento, armadura que lleva por fuera y medio diámetro" });
      if (o.estrecha && b.esquina) d.dato(`e${i}`, `ξ_{${k || "e"}}`, b.esquina, "", { que: "La parte de esas barras que va en las esquinas" });
      const a = `a${i}${o.mortero ? ` + ${EQUIVALENCIA_YESO}*mo` : ""}${o.estrecha && b.esquina ? ` - 10*e${i}` : ""}`;
      terminos.push(n > 1 ? `A${i}*${a === `a${i}` ? a : `(${a})`}` : a);
    });
    if (o.mortero) d.dato("mo", "e_{m}", o.mortero, "mm", { que: "Mortero de yeso: vale 1,8 veces su espesor", articulo: "CTE DB SI C.2.4(2)" });
    d.paso("as", "a_{s}", n > 1 ? `(${terminos.join(" + ")})/(${s.barras.map((_, i) => `A${i}`).join(" + ")})` : terminos[0]!, "mm", { que: `${n > 1 ? "La media, pesada con su área" : "Con sus correcciones"}${o.estrecha ? "; las de las esquinas de una viga estrecha pierden 10 mm" : ""}`, articulo: "CTE DB SI (C.1)" });
    if (s.mufi !== undefined) {
      d.dato("mu", "μ_{fi}", s.mufi, "", { que: "Lo que trabaja en el incendio frente a lo que resiste en frío", articulo: "CTE DB SI 6, 6.1" });
      d.paso("Da", "Δa_{s}", `-50*max(0, mu - ${MUFI_MINIMO})`, "mm", { que: "Cuanto más cargada, menos tarda en fallar", nota: "Por encima de 0,6 se sigue la pendiente de la tabla; por debajo de 0,5 no se toma la mejora", articulo: "CTE DB SI tabla C.1" });
    }
    d.paso("am", "a_{m}", s.mufi !== undefined ? "as + Da" : "as", "mm", { que: "La que se compara, a la décima", modulo: o.eje, ruido: 0.101 });
    d.bloque("Comprobación");
    d.paso("u", "η", "amin/am", "", uso);
    return d;
  }
  if (o.fila === "area") {
    d.bloque("Lo que pide la norma", { nota: "Con el fuego por las cuatro caras, la viga tiene que tener además un área mínima." });
    minimo("bmin", "b_{mín}", pide.bTabla!, "Ancho mínimo");
    d.paso("Amin", "A_{mín}", "2*bmin^2/100", "cm²", { articulo: "CTE DB SI C.2.3.2" });
    d.dato("b", "b", s.b, "mm");
    d.dato("h", "h", s.h ?? 0, "mm");
    d.paso("A", "A", "b*h/100", "cm²");
    d.bloque("Comprobación");
    d.paso("u", "η", "Amin/A", "", uso);
    return d;
  }
  d.bloque("Lo que pide la tabla", { nota: pide.tabla === "C.2" ? "Una pieza delgada se calienta entera." : "La tabla da varias parejas de ancho y distancia al eje: vale cualquiera de ellas." });
  minimo("bmin", "b_{mín}", pide.bTabla!, "Dimensión mínima");
  d.dato("b", "b", s.b, "mm", { que: "La que hay" });
  d.bloque("Comprobación");
  d.paso("u", "η", "bmin/b", "", uso);
  return d;
}

function deTablaD(o: OrigenTablaD): Desarrollo {
  const d = new Desarrollo();
  d.bloque("Lo deprisa que se calienta el perfil");
  d.dato("p", "p", o.perimetro, "mm", { que: `Perímetro que da al fuego, ${o.forma === "cajon" ? "en cajón" : "siguiendo el contorno"}` });
  d.dato("A", "A", o.A, "cm²", { que: "Área del perfil" });
  d.paso("m", "A_{m}/V", "10*p/A", "m^{−1}", { que: "Masividad, redondeada por exceso", articulo: "CTE DB SI D.2.1", modulo: o.masividad, ruido: 1 });
  d.bloque("Lo cargado que está", { nota: o.carga.descripcion ? `Lo da la comprobación de ${o.carga.descripcion}, hecha con las combinaciones de incendio y sin coeficientes de seguridad.` : "No lleva esfuerzos que cuenten en el incendio." });
  d.dato("mu", "μ_{fi}", o.carga.mufi, "", { que: "Lo que trabaja en el incendio frente a lo que resiste en frío", articulo: "CTE DB SI 6, 6.1" });
  d.bloque("Aislamiento", { nota: o.pide > 0 ? "Se toma el mayor de los que pide la tabla para esa resistencia y las menores." : "Con esa masividad y esa carga, la tabla no pide revestir el perfil." });
  d.dato("np", "(d/λ_{p})_{mín}", o.pide, "m²K/W", { que: `Para R ${o.clase}, en la fila de ${o.entrada} m⁻¹ y la columna ${BANDAS_MUFI[o.banda]}`, articulo: "CTE DB SI tabla D.1" });
  if (o.pide === 0) {
    d.dato("u", "η", 0, "", { que: "No le hace falta nada" });
    return d;
  }
  if (!o.aporta) {
    d.bloque("Comprobación", { nota: "El perfil va sin ningún revestimiento que cuente: hace falta uno que dé ese valor." });
    return d;
  }
  if (o.placa !== undefined) {
    d.dato("e", "d", o.placa, "mm", { que: o.revestimiento! });
    d.dato("la", "λ_{p}", LAMBDA_YESO, "W/(m·K)", { que: "Conductividad de la placa de yeso" });
    d.paso("ap", "d/λ_{p}", "e/1000/la", "m²K/W", { modulo: o.aporta });
  } else d.dato("ap", "d/λ_{p}", o.aporta, "m²K/W", { que: o.revestimiento! });
  if (o.seCae !== undefined) {
    d.bloque("Comprobación", { nota: `El revestimiento se cae a los ${dec(o.seCae, 0)} minutos, según lo escrito: desde ahí no cuenta y no se llega a R ${o.clase}.` });
    return d;
  }
  d.bloque("Comprobación");
  d.paso("u", "η", "np/ap", "", uso);
  return d;
}

/** Lo que lleva la sección de una fila de madera, por hipótesis. */
function solicitacion(q: Consultas, pieza: string, planta: string | undefined, o: OrigenFuegoMadera, columnas: number[], esfuerzos: readonly number[]): Solicitacion | null {
  const c = combinacionIncendioDe(q, o.w.comb);
  if (!c || !columnas.length) return null;
  const { lugar, s, trozo } = o.donde;
  const id = o.donde.pieza ?? pieza;
  const m = (x: number) => `${x.toFixed(2).replace(".", ",")} m`;
  if (q.fisico.pilares?.some((p) => p.id === id)) {
    const t = q.pilar(id);
    const tramo = t.valido ? t.valor.find((x) => x.planta === planta) : undefined;
    const x = trozo ? tramo?.trozos?.[trozo - 1] : tramo;
    if (!x) return null;
    if (s !== undefined) return solicitacionPieza(q, id, c, x.base.s + s, columnas, esfuerzos, `a ${m(s)} de su base`);
    const e = x[lugar as "base" | "centro" | "cabeza"];
    return e ? desglosar(q, c, columnas, lugar === "centro" ? "a media altura" : `en la ${lugar}`, (uno) => q.combinar(e.esfuerzos, 6, uno), esfuerzos) : null;
  }
  if (q.fisico.barras?.some((x) => x.id === id)) {
    const b = q.barra(id);
    if (!b.valido) return null;
    const donde = s !== undefined ? `a ${m(s)} de su inicio` : lugar === "centro" ? "en el centro" : `en el ${lugar}`;
    return solicitacionPieza(q, id, c, s !== undefined ? b.valor.inicio.s + s : b.valor[lugar as "inicio"].s, columnas, esfuerzos, donde);
  }
  return s === undefined ? null : solicitacionPieza(q, id, c, s, columnas, esfuerzos, `${o.donde.pieza ? `en ${id}, ` : ""}s = ${m(s)}`);
}

/** La de una fila de incendio (`fila`, la viva: la que lleva apuntado su origen). `planta`, la del tramo si es de un pilar. */
export function justificarIncendio(q: Consultas, pieza: string, planta: string | undefined, fila: { aprovechamiento: number | null }): Respuesta<Justificacion> {
  return conError(() => {
    const o = origenDe<OrigenFuegoMadera | OrigenSinSeccion | OrigenTablaC | OrigenTablaD | OrigenEnsayo>(fila);
    if (!o) return null;
    if (o.que === "madera") {
      const r = desarrolloMadera(o);
      if (r.u === null || !igualUso(r.u, fila.aprovechamiento)) throw new NoCuadra(`el desarrollo da ${r.u} y la comprobación, ${fila.aprovechamiento}`);
      const s = r.de ? solicitacion(q, pieza, planta, o, r.de.columnas, r.de.esfuerzos) : null;
      return { ...(s ? { solicitacion: s } : {}), bloques: r.d.bloques, ...(r.limita ? { limita: r.limita } : {}) };
    }
    if (o.que === "fuego-sin-seccion") {
      const d = new Desarrollo();
      quemado(d, o.fuego, o.residual);
      return { bloques: d.bloques };
    }
    if (o.que === "fuego-ensayo") {
      const d = new Desarrollo();
      d.bloque("El ensayo", { nota: "No se calcula: vale lo que da el ensayo del sistema, montado como dice su informe." });
      d.dato("R", "R_{ensayo}", o.da, "min", { que: `${o.sistema[0]!.toUpperCase()}${o.sistema.slice(1)}` });
      d.dato("Rp", "R_{pedida}", o.pide, "min");
      d.paso("u", "η", "Rp/R", "", uso);
      return { bloques: d.bloques };
    }
    const d = o.que === "fuego-hormigon" ? deTablaC(o) : deTablaD(o);
    if (fila.aprovechamiento !== null && !(d.tiene("u") && igualUso(d.valor("u"), fila.aprovechamiento))) throw new NoCuadra(`el desarrollo da ${d.tiene("u") ? d.valor("u") : "nada"} y la comprobación, ${fila.aprovechamiento}`);
    return { bloques: d.bloques };
  });
}
