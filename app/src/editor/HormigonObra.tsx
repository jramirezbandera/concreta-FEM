/**
 * «Datos de la obra» · Hormigón en los planos (PL5): la consistencia, el árido, la exposición, el
 * cemento y el control. Vacío, lo de por defecto, que se enseña en gris.
 */
import { CLASES_EXPOSICION, CONSISTENCIAS_OBRA, ARIDOS_OBRA, CEMENTOS, DATOS_HORMIGON, ELEMENTOS_HORMIGON, NOMBRE_ELEMENTO, type ElementoHormigon, type HormigonObra } from "../../../src/planos/datosHormigon.ts";
import { Etiqueta } from "./Emplazamiento.tsx";

type De<T> = Record<ElementoHormigon, T>;
export interface BorradorHormigon {
  exposicion: De<string>;
  consistencia: De<string>;
  arido: string;
  cemento: string;
  control: string;
  vidaUtil: string;
}

const de = <T,>(f: (e: ElementoHormigon) => T) => Object.fromEntries(ELEMENTOS_HORMIGON.map((e) => [e, f(e)])) as De<T>;

export const borradorHormigon = (h: HormigonObra | undefined): BorradorHormigon => ({
  exposicion: de((e) => h?.exposicion?.[e]?.join(" + ") ?? ""),
  consistencia: de((e) => h?.consistencia?.[e] ?? ""),
  arido: h?.arido === undefined ? "" : String(h.arido),
  cemento: h?.cemento ?? "",
  control: h?.control ?? "",
  vidaUtil: h?.vidaUtil === undefined ? "" : String(h.vidaUtil),
});

export function leerHormigon(b: BorradorHormigon): { valor: HormigonObra | null } | { error: string } {
  const r: HormigonObra = {};
  const exposicion: NonNullable<HormigonObra["exposicion"]> = {};
  const consistencia: NonNullable<HormigonObra["consistencia"]> = {};
  for (const e of ELEMENTOS_HORMIGON) {
    const cs = b.exposicion[e].toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
    const mala = cs.find((c) => !(CLASES_EXPOSICION as readonly string[]).includes(c));
    if (mala) return { error: `Exposición de ${NOMBRE_ELEMENTO[e].toLowerCase()}: «${mala}» no es una clase del Código Estructural (XC2, XS1…).` };
    if (cs.length) exposicion[e] = CLASES_EXPOSICION.filter((c) => cs.includes(c));
    if (b.consistencia[e]) consistencia[e] = b.consistencia[e] as NonNullable<(typeof consistencia)[ElementoHormigon]>;
  }
  if (Object.keys(consistencia).length) r.consistencia = consistencia;
  if (Object.keys(exposicion).length) r.exposicion = exposicion;
  if (b.arido) r.arido = Number(b.arido);
  if (b.cemento) r.cemento = b.cemento as NonNullable<HormigonObra["cemento"]>;
  if (b.control) r.control = b.control as NonNullable<HormigonObra["control"]>;
  if (b.vidaUtil) r.vidaUtil = Number(b.vidaUtil) as 50 | 100;
  return { valor: Object.keys(r).length ? r : null };
}

export const HORMIGON_POR_DEFECTO = "Lo de por defecto";
/** Lo puesto, en una línea. */
export function resumenHormigon(b: BorradorHormigon): string {
  const n = [...Object.values(b.exposicion), ...Object.values(b.consistencia), b.arido, b.cemento, b.control, b.vidaUtil].filter(Boolean).length;
  return n ? [b.arido && `árido ${b.arido}`, b.cemento, b.control && `control ${b.control}`].filter(Boolean).join(" · ") || "Exposición y consistencia" : HORMIGON_POR_DEFECTO;
}

const CONSISTENCIA: Record<string, string> = { seca: "Seca", plastica: "Plástica", blanda: "Blanda", fluida: "Fluida", liquida: "Líquida" };

export function CamposHormigon({ h, porDefecto, onCambio }: { h: BorradorHormigon; /** La exposición de las armaduras de la obra. */ porDefecto: string; onCambio: (h: BorradorHormigon) => void }) {
  const lista = (id: string, valor: string, vacio: string, opciones: readonly (readonly [string, string])[], poner: (v: string) => void) => (
    <select id={id} className="sel" value={valor} onChange={(x) => poner(x.target.value)}>
      <option value="">{vacio} (por defecto)</option>
      {/* (un valor del fichero que no está en la lista no se pierde) */}
      {(valor && !opciones.some(([v]) => v === valor) ? [[valor, valor] as const, ...opciones] : opciones).map(([v, n]) => (
        <option key={v} value={v}>
          {n}
        </option>
      ))}
    </select>
  );
  return (
    <div className="acc-form">
      {ELEMENTOS_HORMIGON.map((e, i) => (
        <div key={e} className="contents">
          <Etiqueta htmlFor={`o-hor-exp-${e}`} ayuda={i === 0 ? "Sus clases de exposición (XC2, o XC4 + XS1) y su consistencia." : undefined}>
            {NOMBRE_ELEMENTO[e]}
          </Etiqueta>
          <span className="flex flex-wrap items-center gap-2">
            <input id={`o-hor-exp-${e}`} className="sel w-32" aria-label={`Exposición de ${NOMBRE_ELEMENTO[e].toLowerCase()}`} value={h.exposicion[e]} placeholder={porDefecto} onChange={(x) => onCambio({ ...h, exposicion: { ...h.exposicion, [e]: x.target.value } })} />
            {lista(`o-hor-con-${e}`, h.consistencia[e], CONSISTENCIA[DATOS_HORMIGON.consistencia[e]]!, CONSISTENCIAS_OBRA.map((c) => [c, CONSISTENCIA[c]!] as const), (v) => onCambio({ ...h, consistencia: { ...h.consistencia, [e]: v } }))}
          </span>
        </div>
      ))}
      <Etiqueta htmlFor="o-hor-arido">Tamaño máximo del árido</Etiqueta>
      {lista("o-hor-arido", h.arido, `${DATOS_HORMIGON.arido} mm`, ARIDOS_OBRA.map((a) => [String(a), `${a} mm`] as const), (arido) => onCambio({ ...h, arido }))}
      <Etiqueta htmlFor="o-hor-cemento" ayuda="Cambia el recubrimiento que pide la durabilidad. Sin decirlo, se mira el caso peor y el cuadro no lo nombra.">
        Cemento
      </Etiqueta>
      {lista("o-hor-cemento", h.cemento, "Sin decir", CEMENTOS.map((c) => [c, c] as const), (cemento) => onCambio({ ...h, cemento }))}
      <Etiqueta htmlFor="o-hor-control" ayuda="Con control intenso, el margen del recubrimiento baja de 10 a 5 mm (tabla 43.4.1).">
        Control de la ejecución
      </Etiqueta>
      {lista("o-hor-control", h.control, "Normal", [["normal", "Normal"], ["intenso", "Intenso"]], (control) => onCambio({ ...h, control }))}
      <Etiqueta htmlFor="o-hor-vida">Vida útil</Etiqueta>
      {lista("o-hor-vida", h.vidaUtil, "50 años", [["50", "50 años"], ["100", "100 años"]], (vidaUtil) => onCambio({ ...h, vidaUtil }))}
    </div>
  );
}
