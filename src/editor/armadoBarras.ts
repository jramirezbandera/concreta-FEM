/**
 * Fase CO6 (`docs/fem3d/comprobaciones.md` §8.10): el armado en barras de una pieza (un tramo de
 * pilar, un vano de viga, una losa, la armadura de punzonamiento de una unión o una zapata) como un formulario:
 * sus campos por grupos, el borrador en texto y el dato del proyecto que sale de él. Puro: lo usa la
 * ficha de Resultados · Comprobación; que el dato valga lo decide la operación `armado`.
 *
 * De los refuerzos y los cercos de nervio de una losa (rectángulos en sus ejes) edita las barras y
 * los quita (§8.11); la zona de cada uno se propone, y aquí se conserva.
 */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ArmadoParte, TipoComprobacion } from "../visor/comprobaciones.ts";
import { cercosPorMetro } from "../comprobaciones/armado.ts";

export interface CampoArmado {
  /** La ruta del valor en el armado de la pieza («caraB.n», «base.x-inf.diametro»). */
  ruta: string;
  etiqueta: string;
  /** Un sí o un no (vacío, automático), un número de barras, un diámetro (mm, de la serie), una medida en mm o, en una zapata, en m. */
  clase: "n" | "diametro" | "mm" | "m" | "siNo";
  /** Puede quedar vacío aunque su grupo esté. */
  opcional?: boolean;
  /** Lo que vale vacío (las ramas de un cerco: 2): se enseña en gris en el campo. */
  defecto?: string;
}

export interface GrupoArmado {
  titulo: string;
  /** Todo vacío, el grupo no está en el armado. */
  opcional?: boolean;
  /** La ruta del objeto del grupo (vacía: sus campos van en la raíz). */
  ruta: string;
  campos: CampoArmado[];
  /** Un elemento de una lista de la losa (un refuerzo o una zona de cercos): cuál, para elegirlo en la planta y quitarlo. */
  elemento?: { lista: "refuerzos" | "cercos"; indice: number };
  /** Cuándo conviene cambiarlo, para el tooltip de su título. */
  ayuda?: string;
  /** Lo que no se edita de él: el largo de sus barras por el ancho que cubre («2,40 × 1,44 m»). */
  nota?: string;
}

/** El id con el que se elige en las vistas un refuerzo («L1/R3») o una zona de cercos («L1/C2») de una losa: su índice desde 1. */
export const idElemento = (losa: string, e: NonNullable<GrupoArmado["elemento"]>): string => `${losa}/${e.lista === "refuerzos" ? "R" : "C"}${e.indice + 1}`;

/** La losa y el elemento de un id de `idElemento`; null si no lo es. */
export function elementoDeId(id: string): { losa: string; lista: "refuerzos" | "cercos"; indice: number } | null {
  const m = /^(.+)\/([RC])(\d+)$/.exec(id);
  return m ? { losa: m[1]!, lista: m[2] === "R" ? "refuerzos" : "cercos", indice: Number(m[3]) - 1 } : null;
}

export const DIAMETROS_BARRA = [6, 8, 10, 12, 16, 20, 25, 32] as const;

/** D1: cuándo forzar el sí o el no de un muro. */
export const AYUDA_PANTALLA = "Sí: espesor, mallas y cercos de borde de la NCSE-02. Fuércelo en un sótano corto que se lleve mucho sismo.";

const barras = (ruta: string, titulo: string, opcional = false, n = "barras"): GrupoArmado => ({
  titulo,
  ruta,
  ...(opcional ? { opcional } : {}),
  campos: [
    { ruta: `${ruta}.n`, etiqueta: n, clase: "n" },
    { ruta: `${ruta}.diametro`, etiqueta: "Ø", clase: "diametro" },
  ],
});
const cercos = (ruta: string, titulo: string, opcional = false, ramas = true): GrupoArmado => ({
  titulo,
  ruta,
  ...(opcional ? { opcional } : {}),
  campos: [
    { ruta: `${ruta}.diametro`, etiqueta: "Ø", clase: "diametro" },
    { ruta: `${ruta}.separacion`, etiqueta: "cada (mm)", clase: "mm" },
    ...(ramas ? [{ ruta: `${ruta}.ramas`, etiqueta: "ramas", clase: "n" as const, opcional: true, defecto: "2" }] : []),
  ],
});

const ARMADURAS = [
  ["x-inf", "X inferior"],
  ["x-sup", "X superior"],
  ["y-inf", "Y inferior"],
  ["y-sup", "Y superior"],
] as const;

/** Los grupos de campos del armado de una parte, según lo que es. */
export function gruposArmado(p: ArmadoParte): GrupoArmado[] {
  if (p.tipo === "pilares") {
    // CO1-f: los cercos del centro del tramo y, si son otros, los de junto al pie y junto a la cabeza
    const zonas = [cercos("cercos", "Cercos", false, false), cercos("cercosPie", "Cercos junto al pie", true, false), cercos("cercosCabeza", "Cercos junto a la cabeza", true, false)];
    if (p.circular || p.armado?.anillo) return [barras("anillo", "Barras del anillo"), ...zonas];
    return [
      { titulo: "Esquinas (4 barras)", ruta: "", campos: [{ ruta: "esquinas", etiqueta: "Ø", clase: "diametro" }] },
      barras("caraB", "Intermedias en cada cara b", true, "por cara"),
      barras("caraH", "Intermedias en cada cara h", true, "por cara"),
      ...zonas,
    ];
  }
  if (p.tipo === "vigas")
    return [
      barras("inferior", "Inferior, en todo el vano"),
      barras("superior", "Superior, corrida"),
      barras("superiorInicio", "Superior junto al apoyo de inicio", true),
      barras("superiorFin", "Superior junto al apoyo del fin", true),
      cercos("cercos", "Cercos"),
      cercos("cercosInicio", "Cercos junto al apoyo de inicio", true),
      cercos("cercosFin", "Cercos junto al apoyo del fin", true),
      barras("piel", "Piel, en cada cara lateral", true, "por cara"),
    ];
  if (p.tipo === "punzonamiento")
    return [
      {
        titulo: "Cercos por perímetros",
        ruta: "",
        // (en un pilar de acero, la unión puede llevar sólo la placa)
        ...(p.acero ? { opcional: true } : {}),
        campos: [
          { ruta: "diametro", etiqueta: "Ø", clase: "diametro" },
          { ruta: "ramas", etiqueta: "ramas por cara", clase: "n" },
          { ruta: "separacion", etiqueta: "cada (mm)", clase: "mm" },
        ],
      },
      ...(p.acero
        ? [
            {
              titulo: "Placa del pilar de acero",
              ruta: "placa",
              opcional: true,
              campos: [
                { ruta: "placa.a", etiqueta: "según h (mm)", clase: "mm" as const },
                { ruta: "placa.b", etiqueta: "según b (mm)", clase: "mm" as const },
                { ruta: "placa.t", etiqueta: "espesor (mm)", clase: "mm" as const },
                { ruta: "placa.cruceta", etiqueta: "cruceta UPN", clase: "n" as const, opcional: true, defecto: "sin ella" },
              ],
            },
          ]
        : []),
    ];
  if (p.tipo === "zapatas") {
    // CO5: las dimensiones y las parrillas (la posición —linderos, vigas centradoras—, el hormigón y las tierras se conservan: se editan en Modelo)
    const parrilla = (cara: "inferior" | "superior", que: string, opcional: boolean): GrupoArmado[] =>
      (["x", "y"] as const).map((k) => ({
        titulo: `${que} según ${k} (paralelas a ${k === "x" ? "B" : "L"})`,
        ruta: `${cara}.${k}`,
        ...(opcional ? { opcional } : {}),
        campos: [
          { ruta: `${cara}.${k}.diametro`, etiqueta: "Ø", clase: "diametro" as const },
          { ruta: `${cara}.${k}.separacion`, etiqueta: "cada (mm)", clase: "mm" as const },
        ],
      }));
    return [
      {
        titulo: "Dimensiones",
        ruta: "",
        campos: [
          { ruta: "B", etiqueta: "B (m)", clase: "m" },
          { ruta: "L", etiqueta: "L (m)", clase: "m" },
          { ruta: "h", etiqueta: "canto (m)", clase: "m" },
        ],
      },
      ...parrilla("inferior", "Parrilla inferior,", false),
      ...parrilla("superior", "Parrilla superior,", true),
    ];
  }
  if (p.tipo === "zapataCombinada")
    // ZC: las dimensiones, el centro a lo largo y las armaduras (los pilares, el lindero, el hormigón y las tierras, en Modelo)
    return [
      {
        titulo: "Dimensiones",
        ruta: "",
        campos: [
          { ruta: "L", etiqueta: "L, a lo largo (m)", clase: "m" },
          { ruta: "B", etiqueta: "B, a lo ancho (m)", clase: "m" },
          { ruta: "h", etiqueta: "canto (m)", clase: "m" },
        ],
      },
      ...(p.armado?.lindero ? [] : [{ titulo: "Posición", ruta: "", campos: [{ ruta: "centro", etiqueta: "centro desde el primer pilar (m)", clase: "m" as const, opcional: true }] }]),
      { titulo: "Inferior a lo largo (x)", ruta: "inferior.x", campos: [{ ruta: "inferior.x.diametro", etiqueta: "Ø", clase: "diametro" as const }, { ruta: "inferior.x.separacion", etiqueta: "cada (mm)", clase: "mm" as const }] },
      { titulo: "Inferior a lo ancho (y)", ruta: "inferior.y", campos: [{ ruta: "inferior.y.diametro", etiqueta: "Ø", clase: "diametro" as const }, { ruta: "inferior.y.separacion", etiqueta: "cada (mm)", clase: "mm" as const }] },
      { titulo: "Superior a lo largo", ruta: "superior", opcional: true, campos: [{ ruta: "superior.diametro", etiqueta: "Ø", clase: "diametro" as const }, { ruta: "superior.separacion", etiqueta: "cada (mm)", clase: "mm" as const }] },
    ];
  if (p.tipo === "muros") {
    // MU5: la parrilla de cada dirección y cara, β del pandeo, las horquillas, y las barras de los refuerzos
    // y de los dinteles con armado propio (sus rectángulos y sus ids, del modelo: se conservan)
    const barrasMuro = (ruta: string, titulo: string): GrupoArmado => ({ titulo, ruta, campos: [{ ruta: `${ruta}.diametro`, etiqueta: "Ø", clase: "diametro" }, { ruta: `${ruta}.separacion`, etiqueta: "cada (mm)", clase: "mm" }] });
    const m2 = (x: unknown) => (Array.isArray(x) && x.length === 2 && x.every((v) => typeof v === "number") ? `${x[0].toFixed(2).replace(".", ",")}–${x[1].toFixed(2).replace(".", ",")}` : "?");
    const refuerzos: GrupoArmado[] = (p.armado?.refuerzos ?? []).map((r, i) => ({
      ...barrasMuro(`refuerzos.${i}.barras`, `R${i + 1} · ${r.direccion}, cara ${r.cara}`),
      nota: `s ${m2(r.s)} m · z ${m2(r.z)} m`,
    }));
    const dinteles: GrupoArmado[] = Object.keys(p.armado?.dinteles ?? {}).flatMap((id) => [
      { titulo: `Dintel ${id}, inferior`, ruta: `dinteles.${id}.inferior`, campos: [{ ruta: `dinteles.${id}.inferior.n`, etiqueta: "n", clase: "n" as const }, { ruta: `dinteles.${id}.inferior.diametro`, etiqueta: "Ø", clase: "diametro" as const }] },
      { titulo: `Dintel ${id}, superior`, ruta: `dinteles.${id}.superior`, campos: [{ ruta: `dinteles.${id}.superior.n`, etiqueta: "n", clase: "n" as const }, { ruta: `dinteles.${id}.superior.diametro`, etiqueta: "Ø", clase: "diametro" as const }] },
      { titulo: `Dintel ${id}, cercos`, ruta: `dinteles.${id}.cercos`, campos: [{ ruta: `dinteles.${id}.cercos.diametro`, etiqueta: "Ø", clase: "diametro" as const }, { ruta: `dinteles.${id}.cercos.separacion`, etiqueta: "cada (mm)", clase: "mm" as const }, { ruta: `dinteles.${id}.cercos.ramas`, etiqueta: "ramas", clase: "n" as const, opcional: true, defecto: "2" }] },
    ]);
    return [
      barrasMuro("vertical.izquierda", "Vertical, cara izquierda"),
      barrasMuro("vertical.derecha", "Vertical, cara derecha"),
      barrasMuro("horizontal.izquierda", "Horizontal, cara izquierda"),
      barrasMuro("horizontal.derecha", "Horizontal, cara derecha"),
      { titulo: "Pandeo", ruta: "", campos: [{ ruta: "beta", etiqueta: "β", clase: "m", opcional: true, defecto: "1" }] },
      ...(p.pantalla || p.armado?.pantalla !== undefined
        ? [{
            titulo: "Pantalla frente al sismo",
            ruta: "",
            campos: [{ ruta: "pantalla", etiqueta: "", clase: "siNo" as const, opcional: true, ...(p.pantalla ? { defecto: p.pantalla.automatica ? "sí" : "no" } : {}) }],
            nota: p.pantalla ? p.pantalla.motivo : "Con el sismo de esta obra no se piden las reglas de las pantallas.",
            ayuda: AYUDA_PANTALLA,
          }]
        : []),
      { titulo: "Horquillas", ruta: "horquillas", opcional: true, campos: [{ ruta: "horquillas.diametro", etiqueta: "Ø", clase: "diametro" }, { ruta: "horquillas.porM2", etiqueta: "por m²", clase: "m" }] },
      { titulo: "Cercos de borde (sismo)", ruta: "cercosBorde", opcional: true, campos: [{ ruta: "cercosBorde.diametro", etiqueta: "Ø", clase: "diametro" }, { ruta: "cercosBorde.separacion", etiqueta: "cada (mm)", clase: "mm" }] },
      ...refuerzos,
      ...dinteles,
    ];
  }
  if (p.tipo === "zapataCorrida") {
    // MU5: el canto, los vuelos (los de cada tramo, si los tiene) y las parrillas (el lindero, el reparto, las
    // centradoras, el hormigón y las tierras se conservan: se editan en Modelo)
    const barras = (ruta: string, titulo: string, opcional = false): GrupoArmado => ({ titulo, ruta, ...(opcional ? { opcional } : {}), campos: [{ ruta: `${ruta}.diametro`, etiqueta: "Ø", clase: "diametro" }, { ruta: `${ruta}.separacion`, etiqueta: "cada (mm)", clase: "mm" }] });
    const lindero = p.armado?.lindero;
    const vuelos = (raiz: string): CampoArmado[] => [
      ...(lindero === "izquierda" ? [] : [{ ruta: `${raiz}vueloIzquierda`, etiqueta: "vuelo izquierdo (m)", clase: "m" as const }]),
      ...(lindero === "derecha" ? [] : [{ ruta: `${raiz}vueloDerecha`, etiqueta: "vuelo derecho (m)", clase: "m" as const }]),
    ];
    if (p.armado?.comun)
      return [
        { titulo: "Dimensiones", ruta: "", campos: [{ ruta: "comun.vuelo", etiqueta: "vuelo (m)", clase: "m" }, { ruta: "h", etiqueta: "canto (m)", clase: "m" }] },
        barras("inferior.transversal", "Inferior, en una dirección"),
        barras("inferior.longitudinal", "Inferior, en la otra"),
        barras("superior", "Superior, en las dos", true),
      ];
    const tramos: GrupoArmado[] = Object.keys(p.armado?.tramos ?? {}).map((n) => ({ titulo: `Tramo ${n}`, ruta: `tramos.${n}`, campos: vuelos(`tramos.${n}.`).map((c) => ({ ...c, opcional: true })) }));
    return [
      { titulo: "Dimensiones", ruta: "", campos: [...vuelos(""), { ruta: "h", etiqueta: "canto (m)", clase: "m" }] },
      ...tramos,
      barras("inferior.transversal", "Inferior, a través del muro"),
      barras("inferior.longitudinal", "Inferior, a lo largo"),
      barras("superior", "Superior, a lo largo", true),
    ];
  }
  if (p.tipo === "vigasCimentacion")
    // CO5-j: la sección y el armado corrido de la viga (los pilares que une y si es centradora, en Modelo)
    return [
      {
        titulo: "Sección",
        ruta: "",
        campos: [
          { ruta: "b", etiqueta: "ancho b (m)", clase: "m" },
          { ruta: "h", etiqueta: "canto h (m)", clase: "m" },
        ],
      },
      barras("armado.inferior", "Inferior, corrida"),
      barras("armado.superior", "Superior, corrida"),
      cercos("armado.cercos", "Cercos"),
      barras("armado.piel", "Piel, en cada cara lateral", true, "por cara"),
    ];
  // Una losa: la base de cada armadura (parrilla de una maciza: Ø y separación; montaje de los nervios de un reticular: n por nervio) y, en un reticular, la parrilla de los ábacos
  const base = (raiz: string, que: string, porNervio: boolean, opcional: boolean): GrupoArmado[] =>
    ARMADURAS.map(([k, nombre]) => ({
      titulo: `${que} ${nombre}`,
      ruta: `${raiz}.${k}`,
      ...(opcional ? { opcional } : {}),
      campos: [{ ruta: `${raiz}.${k}.diametro`, etiqueta: "Ø", clase: "diametro" as const }, porNervio ? { ruta: `${raiz}.${k}.n`, etiqueta: "por nervio", clase: "n" as const } : { ruta: `${raiz}.${k}.separacion`, etiqueta: "cada (mm)", clase: "mm" as const }],
    }));
  const m2 = (x: unknown) => (Array.isArray(x) && x.length === 2 && x.every((v) => typeof v === "number") ? (x[1] - x[0]).toFixed(2).replace(".", ",") : "?");
  const refuerzos: GrupoArmado[] = (p.armado?.refuerzos ?? []).map((r, indice) => {
    const nombre = ARMADURAS.find(([k]) => k === r.armadura)?.[1] ?? String(r.armadura);
    const porNervio = r.en === "nervios";
    return {
      titulo: `R${indice + 1} · ${nombre}${r.en ? ` · ${r.en === "abacos" ? "ábacos" : "nervios"}` : ""}`,
      ruta: `refuerzos.${indice}.barras`,
      campos: [{ ruta: `refuerzos.${indice}.barras.diametro`, etiqueta: "Ø", clase: "diametro" as const }, porNervio ? { ruta: `refuerzos.${indice}.barras.n`, etiqueta: "por nervio", clase: "n" as const } : { ruta: `refuerzos.${indice}.barras.separacion`, etiqueta: "cada (mm)", clase: "mm" as const }],
      elemento: { lista: "refuerzos" as const, indice },
      nota: `${m2(r.s)} × ${m2(r.t)} m`,
    };
  });
  // CO3-l: los de los ábacos y los de una maciza llevan sus ramas por metro de ancho (obligatorias)
  const zonas: GrupoArmado[] = (p.armado?.cercos ?? []).map((c, indice) => {
    const porMetro = cercosPorMetro(c, !!p.reticular);
    const dir = c.direccion === "y" ? "Y" : "X";
    const g = cercos(`cercos.${indice}.cercos`, `C${indice + 1} · ${porMetro ? (p.reticular ? `ábacos ${dir}` : dir) : `nervios ${dir}`}`, false, !porMetro);
    return {
      ...g,
      campos: porMetro ? [...g.campos, { ruta: `cercos.${indice}.cercos.ramas`, etiqueta: "ramas por metro", clase: "n" as const }] : g.campos,
      elemento: { lista: "cercos" as const, indice },
      nota: `${m2(c.s)} × ${m2(c.t)} m`,
    };
  });
  return [...(p.reticular ? [...base("base", "Nervios,", true, false), ...base("abacos", "Ábacos,", false, true)] : base("base", "Base", false, false)), ...refuerzos, ...zonas];
}

/** El armado de una losa sin uno de sus refuerzos o de sus zonas de cercos. */
export function sinElemento<T extends { refuerzos?: unknown[]; cercos?: unknown[] }>(armado: T, e: NonNullable<GrupoArmado["elemento"]>): T {
  const a = structuredClone(armado);
  const lista = (a[e.lista] ?? []).filter((_, i) => i !== e.indice);
  if (lista.length) a[e.lista] = lista;
  else delete a[e.lista];
  return a;
}

const leer = (o: unknown, ruta: string): unknown => ruta.split(".").reduce<unknown>((x, k) => (x && typeof x === "object" ? (x as Record<string, unknown>)[k] : undefined), o);

function escribir(o: Record<string, unknown>, ruta: string, v: unknown): void {
  const claves = ruta.split(".");
  let x = o;
  for (const k of claves.slice(0, -1)) x = (x[k] && typeof x[k] === "object" ? x[k] : (x[k] = {})) as Record<string, unknown>;
  const k = claves[claves.length - 1]!;
  if (v === undefined) delete x[k];
  else x[k] = v;
}

/** El borrador de un armado: el texto de cada campo, por su ruta (vacío, lo que no está). */
export function borradorArmado(armado: unknown, grupos: readonly GrupoArmado[]): Record<string, string> {
  const b: Record<string, string> = {};
  for (const g of grupos)
    for (const c of g.campos) {
      const v = leer(armado, c.ruta);
      b[c.ruta] = typeof v === "number" ? String(v).replace(".", ",") : typeof v === "boolean" ? (v ? "si" : "no") : "";
    }
  return b;
}

/**
 * El armado que dice un borrador, sobre el que había (lo que el formulario no edita, se conserva). Un
 * grupo opcional entero vacío no está; en los demás, lo que falta es un error.
 */
export function armadoDeBorrador(previo: unknown, grupos: readonly GrupoArmado[], borrador: Readonly<Record<string, string>>): { ok: true; armado: Record<string, unknown> } | { ok: false; error: string } {
  // (por JSON, como `armadoParcial`: sin objetos compartidos entre dos armaduras)
  const a = JSON.parse(JSON.stringify(previo ?? {})) as Record<string, unknown>;
  for (const g of grupos) {
    const textos = g.campos.map((c) => (borrador[c.ruta] ?? "").trim());
    if (g.opcional && textos.every((t) => t === "")) {
      if (g.ruta) escribir(a, g.ruta, undefined);
      else for (const c of g.campos) escribir(a, c.ruta, undefined);
      continue;
    }
    for (const [i, c] of g.campos.entries()) {
      const t = textos[i]!;
      if (t === "") {
        if (!c.opcional) return { ok: false, error: `Falta «${c.etiqueta}» en «${g.titulo}».` };
        escribir(a, c.ruta, undefined);
        continue;
      }
      if (c.clase === "siNo") {
        escribir(a, c.ruta, t === "si");
        continue;
      }
      const v = Number(t.replace(",", "."));
      if (!Number.isFinite(v)) return { ok: false, error: `«${t}» no es un número («${c.etiqueta}» en «${g.titulo}»).` };
      escribir(a, c.ruta, v);
    }
  }
  return { ok: true, armado: a };
}

/**
 * El armado que dice un borrador a medias, para dibujarlo mientras se escribe: lo que no es un número
 * o falta, no está (no es un dato del proyecto: no se valida ni se guarda).
 */
export function armadoParcial(previo: unknown, grupos: readonly GrupoArmado[], borrador: Readonly<Record<string, string>>): Record<string, unknown> {
  // (por JSON: `structuredClone` conserva los objetos compartidos, y dos armaduras que fueran el mismo objeto se pisarían al escribir)
  const a = JSON.parse(JSON.stringify(previo ?? {})) as Record<string, unknown>;
  for (const g of grupos) {
    const textos = g.campos.map((c) => (borrador[c.ruta] ?? "").trim());
    if (g.ruta && textos.every((t) => t === "")) {
      escribir(a, g.ruta, undefined);
      continue;
    }
    for (const [i, c] of g.campos.entries()) {
      if (c.clase === "siNo") {
        escribir(a, c.ruta, textos[i] ? textos[i] === "si" : undefined);
        continue;
      }
      const v = textos[i] === "" ? NaN : Number(textos[i]!.replace(",", "."));
      escribir(a, c.ruta, Number.isFinite(v) ? v : undefined);
    }
  }
  return a;
}

/** Qué parte es, para escribir su armado: la pieza, la planta (de la cabeza del tramo o de la losa) y la clave de la tabla («V3/0»: el vano). */
export interface ParteArmada {
  pieza: string;
  planta?: string;
  clave: string;
  /** CO5-j: una viga de cimentación (en la pestaña de las zapatas): su id en el proyecto, si está, y los pilares que une. */
  armado?: { tipo: string; id?: string; de?: string; a?: string };
}

/** El armado del proyecto con el de una parte puesto (o quitado, con null): lo que se le da a la operación `armado`. */
export function ponerArmado(previo: ArmadoProyecto | undefined, tipo: TipoComprobacion, p: ParteArmada, valor: object | null): ArmadoProyecto {
  const a = structuredClone(previo ?? {}) as ArmadoProyecto & Record<string, unknown>;
  const porPlanta = (bloque: "pilares" | "punzonamiento" | "placas", valor: object | null) => {
    const b = ((a[bloque] as Record<string, Record<string, unknown>> | undefined) ?? (a[bloque] = {} as never)) as Record<string, Record<string, unknown>>;
    const suyo = (b[p.pieza] ??= {});
    if (valor) suyo[p.planta!] = valor;
    else delete suyo[p.planta!];
    if (!Object.keys(suyo).length) delete b[p.pieza];
  };
  if (tipo === "pilares") porPlanta("pilares", valor);
  else if (tipo === "punzonamiento") {
    // PA: los cercos y la placa de un pilar de acero se escriben juntos y van en dos bloques
    const { placa, ...cercos } = (valor ?? {}) as { placa?: object };
    porPlanta("punzonamiento", Object.keys(cercos).length ? cercos : null);
    porPlanta("placas", placa ?? null);
  }
  else if (tipo === "losas") {
    const b = (a.forjados ??= {}) as Record<string, unknown>;
    if (valor) b[p.pieza] = valor;
    else delete b[p.pieza];
  } else if (tipo === "zapatas" && p.armado?.tipo === "vigasCimentacion") {
    // CO5-j: la viga entera (su sección y su armado); quitarla deja los pilares que une y su hormigón, que son de Modelo.
    // Una centradora que aún no estaba en el proyecto entra con el primer id libre
    const b = (a.vigasCimentacion ??= {}) as unknown as Record<string, Record<string, unknown>>;
    let id = p.armado.id;
    if (id === undefined) for (let n = 1; b[(id = `VC${n}`)]; n++);
    const previa = b[id];
    const posicion = { de: previa?.de ?? p.armado.de, a: previa?.a ?? p.armado.a, ...(previa?.material !== undefined ? { material: previa.material } : {}) };
    if (valor) b[id] = { ...valor, ...posicion };
    else if (previa) b[id] = posicion;
  } else if (tipo === "muros") {
    // MU5: el armado del muro entero
    const b = (a.muros ??= {}) as Record<string, unknown>;
    if (valor) b[p.pieza] = valor;
    else delete b[p.pieza];
  } else if (tipo === "zapatas" && p.armado?.tipo === "zapataCorrida") {
    // MU5: la zapata corrida de un muro; quitar su armado deja su lindero, su reparto, sus centradoras, su hormigón y sus tierras (son de Modelo)
    const b = (a.zapatasCorridas ??= {}) as unknown as Record<string, Record<string, unknown>>;
    const previa = b[p.pieza];
    const posicion = previa ? Object.fromEntries(Object.entries(previa).filter(([k]) => POSICION_CORRIDA.includes(k))) : {};
    const limpia = valor ? Object.fromEntries(Object.entries(valor).filter(([k, v]) => !((k === "inferior" || k === "superior" || k === "tramos") && v && typeof v === "object" && !Object.keys(v).length))) : null;
    if (limpia) b[p.pieza] = limpia;
    else if (Object.keys(posicion).length) b[p.pieza] = posicion;
    else delete b[p.pieza];
  } else if (tipo === "zapatas" && p.armado?.tipo === "zapataCombinada" && p.armado.id) {
    // ZC: la combinada; quitar su armado deja sus pilares, su lindero, su hormigón y sus tierras (son de Modelo)
    const b = (a.zapatasCombinadas ??= {}) as unknown as Record<string, Record<string, unknown>>;
    const previa = b[p.armado.id];
    const posicion = previa ? Object.fromEntries(Object.entries(previa).filter(([k]) => POSICION_COMBINADA.includes(k))) : {};
    const limpia = valor ? Object.fromEntries(Object.entries(valor).filter(([, v]) => !(v && typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length))) : null;
    if (limpia) b[p.armado.id] = { ...limpia, ...posicion };
    else if (Object.keys(posicion).length) b[p.armado.id] = posicion;
  } else if (tipo === "zapatas") {
    // CO5: quitar una zapata deja su posición (linderos, vigas centradoras, hormigón y tierras), que es de Modelo
    const b = (a.zapatas ??= {}) as Record<string, unknown>;
    const previa = b[p.pieza] as Record<string, unknown> | undefined;
    const posicion = previa ? Object.fromEntries(Object.entries(previa).filter(([k]) => POSICION_ZAPATA.includes(k))) : {};
    // Una parrilla sin ninguna de sus dos direcciones (la superior vaciada en el formulario), fuera
    const limpia = valor ? Object.fromEntries(Object.entries(valor).filter(([k, v]) => !((k === "inferior" || k === "superior") && v && typeof v === "object" && !Object.keys(v).length))) : null;
    if (limpia) b[p.pieza] = limpia;
    else if (Object.keys(posicion).length) b[p.pieza] = posicion;
    else delete b[p.pieza];
  } else {
    const vano = Number(p.clave.slice(p.pieza.length + 1));
    const b = (a.vigas ??= {}) as Record<string, (object | null)[]>;
    const lista = (b[p.pieza] ??= []);
    while (lista.length <= vano) lista.push(null);
    lista[vano] = valor;
    while (lista.length && lista[lista.length - 1] === null) lista.pop();
    if (!lista.length) delete b[p.pieza];
  }
  for (const k of ["pilares", "vigas", "forjados", "punzonamiento", "placas", "muros", "zapatas", "vigasCimentacion", "zapatasCombinadas", "zapatasCorridas"] as const) if (a[k] && !Object.keys(a[k]!).length) delete a[k];
  return a;
}

/** MU5: lo de una zapata corrida que no es su armado: su lindero, su reparto, sus centradoras, su hormigón y sus tierras (se editan en Modelo; quitar el armado los deja). */
export const POSICION_CORRIDA: readonly string[] = ["lindero", "reparto", "centradoras", "material", "tierras"];

/** ZC: lo de una combinada que no es su armado: sus pilares, su lindero, su hormigón y sus tierras (se editan en Modelo). */
export const POSICION_COMBINADA: readonly string[] = ["pilares", "lindero", "material", "tierras"];

/** CO5: lo de una zapata que no es su armado: su posición, su hormigón y sus tierras (se editan en Modelo; quitar el armado los deja). */
export const POSICION_ZAPATA: readonly string[] = ["linderos", "centradoras", "material", "tierras"];
