/**
 * Los ejemplos de la app (`ejemplos/app/`, de `scripts/ejemplos-app.ts`): obras enteras para ver cómo se mete
 * cada cosa y para probar el programa. Se leen sin errores, tienen los datos de la obra y el emplazamiento, con el
 * viento y el sismo del programa; entre todos usan cada herramienta; y los pequeños compilan, calculan con
 * equilibrio y cumplen.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { compilar } from "../compilador/compilar.ts";
import { Consultas } from "../compilador/consultas.ts";
import { comprobarBarras } from "../comprobaciones/barras.ts";
import { contextosDe } from "../comprobaciones/madera/comprobar.ts";
import { comprobarPilares } from "../comprobaciones/pilares.ts";
import { comprobarVigas } from "../comprobaciones/vigas.ts";
import { comprobarViguetas } from "../comprobaciones/viguetas.ts";
import { calcular } from "../motor/calcular.ts";
import { TABLA_3_8 } from "../normas/cteNieve.ts";
import { iniciarNucleo } from "../nucleo/index.ts";
import { leerProyecto, type Proyecto } from "./proyecto.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
const EJEMPLOS = ["casa", "vivienda", "pareadas", "pueblo", "madera", "nave", "cultural", "edificio"];
/** En Sigüenza y en Burgos no hay sismo que calcular (ab < 0,04 g). */
const SIN_SISMO = ["pueblo", "madera"];
const texto = (k: string) => readFileSync(join(RAIZ, "ejemplos", "app", `${k}.json`), "utf8");
const leer = (k: string) => leerProyecto(texto(k));
const proyecto = (k: string): Proyecto => {
  const l = leer(k);
  if (!l.valido) throw new Error(`${k}: ${l.diagnosticos.map((d) => d.mensaje).join(" ")}`);
  return l.proyecto;
};

beforeAll(async () => {
  await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));
});

/** Las herramientas de Modelo y de Cargas (y lo que se elige con ellas), y cómo se ve en un proyecto que se han usado. */
const HERRAMIENTAS: Record<string, (p: Proyecto) => unknown> = {
  "Plantas: un sótano": ({ modelo: m }) => m.plantas.some((x) => x.tipo === "sotano"),
  Ejes: ({ modelo: m }) => m.ejes?.length,
  "Pilar rectangular, circular y de acero": ({ modelo: m }) => m.pilares?.length,
  "Pilar girado": ({ modelo: m }) => m.pilares?.some((x) => x.giro && x.giro % 90),
  "Pilar con la cara o la esquina fija": ({ modelo: m }) => m.pilares?.some((x) => x.fijo?.startsWith("mitad")) && m.pilares.some((x) => x.fijo?.startsWith("esquina")),
  "Pilar que cambia de sección": ({ modelo: m }) => m.pilares?.some((x) => x.tramos?.length),
  "Sección circular": ({ modelo: m }) => m.secciones?.some((x) => x.forma === "circular"),
  "Perfiles de acero": ({ modelo: m }) => m.secciones?.some((x) => x.forma === "I") && m.secciones.some((x) => x.forma === "perfil"),
  Madera: ({ modelo: m }) => m.materiales.some((x) => x.tipo === "madera"),
  "Muro de hormigón con huecos": ({ modelo: m }) => m.muros?.some((x) => x.huecos?.length && m.materiales.some((y) => y.id === x.material && y.tipo === "hormigon")),
  "Muro de carga de fábrica": ({ modelo: m }) => m.muros?.some((x) => m.materiales.some((y) => y.id === x.material && y.tipo === "fabrica")),
  "Viga peraltada": ({ modelo: m }) => m.vigas?.some((x) => x.posicion === "peraltada"),
  "Uniones articuladas": ({ modelo: m }) => m.vigas?.some((x) => x.liberaciones),
  Barra: ({ modelo: m }) => m.barras?.some((x) => x.soloTraccion) && m.barras.some((x) => x.inicio.dz || x.fin.dz),
  "Correas que descansan": ({ modelo: m }) => m.barras?.some((x) => x.descansa),
  "Forjado: losa maciza": ({ modelo: m }) => m.losas?.some((x) => !x.reticular && !x.cimentacion),
  "Forjado: reticular": ({ modelo: m }) => m.losas?.some((x) => x.reticular),
  Ábaco: ({ modelo: m }) => m.losas?.some((x) => x.reticular?.abacos?.length),
  "Forjado: viguetas de hormigón": ({ modelo: m }) => m.panos?.some((x) => x.vigueta),
  "Forjado: viguetas metálicas o de madera": ({ modelo: m }) => m.panos?.some((x) => x.seccion),
  "Forjado: chapa colaborante": ({ modelo: m }) => m.panos?.some((x) => x.chapa),
  "Losa de cimentación": ({ modelo: m }) => m.losas?.some((x) => x.cimentacion),
  Hueco: ({ modelo: m }) => m.losas?.some((x) => x.huecos?.length),
  "Inclinar: una cubierta": ({ modelo: m }) => m.losas?.some((x) => x.plano && x.plano.every((q) => !q.planta)),
  "Inclinar: una rampa": ({ modelo: m }) => m.losas?.some((x) => x.plano?.some((q) => q.planta)),
  "Forjado con desnivel": ({ modelo: m }) => m.losas?.some((x) => x.desnivel),
  "Escalera recta": ({ modelo: m }) => m.escaleras?.some((x) => x.forma === "recta"),
  "Escalera en L": ({ modelo: m }) => m.escaleras?.some((x) => x.forma === "L"),
  "Escalera de ida y vuelta": ({ modelo: m }) => m.escaleras?.some((x) => x.forma === "U"),
  "Escalera en C": ({ modelo: m }) => m.escaleras?.some((x) => x.forma === "C"),
  "Escalera ligera": ({ modelo: m }) => m.escaleras?.some((x) => x.peso !== undefined),
  "Rellano en murete, en muro y en viga": ({ modelo: m }) => m.escaleras?.some((x) => x.rellano),
  "Cubierta ligera: faldones": ({ modelo: m }) => m.faldones?.length,
  "Cubierta ligera: un porche abierto": ({ modelo: m }) => m.faldones?.some((x) => x.abierta),
  "Cubierta ligera: fachadas": ({ modelo: m }) => m.fachadas?.length,
  "Fachada con un portón": ({ modelo: m }) => m.fachadas?.some((x) => x.huecos),
  Apoyo: ({ modelo: m }) => m.apoyos?.length,
  "Apoyo lineal": ({ modelo: m }) => m.apoyosLineales?.length,
  Zapata: ({ armado: a }) => Object.keys(a?.zapatas ?? {}).length,
  "Zapata de medianera y de esquina": ({ armado: a }) => Object.values(a?.zapatas ?? {}).some((z) => z.linderos?.length === 1) && Object.values(a?.zapatas ?? {}).some((z) => z.linderos?.length === 2),
  "Zapata corrida": ({ armado: a }) => Object.values(a?.zapatasCorridas ?? {}).some((z) => z.lindero),
  "Viga de cimentación": ({ armado: a }) => Object.keys(a?.vigasCimentacion ?? {}).length,
  Encepado: ({ armado: a }) => Object.keys(a?.encepados ?? {}).length,
  "Zona de incendio": ({ obra: o }) => o?.incendio?.zonas?.length,
  "Carga puntual con momento": ({ modelo: m }) => m.cargas?.some((x) => x.tipo === "puntual" && x.M),
  "Carga lineal": ({ modelo: m }) => m.cargas?.some((x) => x.tipo === "lineal"),
  "Carga de superficie": ({ modelo: m }) => m.cargas?.some((x) => x.tipo === "superficie"),
  "Carga por elemento: en una viga, un pilar y una barra": ({ modelo: m }) => ["viga", "pilar", "barra"].every((t) => m.cargas?.some((x) => x.tipo === t)),
  "Carga de borde": ({ modelo: m }) => m.cargas?.some((x) => x.tipo === "borde"),
  Empuje: ({ modelo: m }) => m.cargas?.some((x) => x.tipo === "empuje"),
  Viento: ({ modelo: m }) => m.acciones?.viento,
  Nieve: ({ modelo: m }) => m.casos.some((x) => x.accion?.tipo === "S"),
  Sismo: ({ modelo: m }) => m.acciones?.sismo,
  "Sismo con el terreno por estratos": ({ modelo: m }) => Array.isArray(m.acciones?.sismo?.terreno),
  "Vistas guardadas": ({ vistas: v }) => v?.length,
  "Datos del cajetín": ({ planos: x }) => x?.promotor,
};

describe("los ejemplos de la app", () => {
  it("son los de scripts/ejemplos-app.ts, sin ninguno de más", () => {
    expect(readdirSync(join(RAIZ, "ejemplos", "app")).filter((f) => f.endsWith(".json")).sort()).toEqual(EJEMPLOS.map((k) => `${k}.json`).sort());
  });

  it("entre todos usan todas las herramientas", () => {
    const ps = EJEMPLOS.map(proyecto);
    expect(Object.entries(HERRAMIENTAS).filter(([, f]) => !ps.some((p) => f(p))).map(([k]) => k)).toEqual([]);
  });

  it.each(EJEMPLOS)("%s: se lee sin errores, con la obra, el emplazamiento y las acciones del programa", (k) => {
    expect(leer(k).diagnosticos.filter((d) => d.severidad === "error")).toEqual([]);
    const { modelo: f, obra, nombre, descripcion } = proyecto(k);
    expect(nombre).toBeTruthy();
    expect(descripcion?.length, "descripción").toBeGreaterThan(80);
    expect(f.acciones?.emplazamiento?.municipio, "emplazamiento").toBeTruthy();
    expect(f.acciones?.viento?.aspereza, "viento").toBeDefined();
    if (!SIN_SISMO.includes(k)) {
      expect(f.acciones?.emplazamiento?.ine).toMatch(/^\d{5}$/);
      expect(f.acciones?.sismo?.terreno, "sismo").toBeDefined();
      expect(f.acciones?.sismo?.mu, "ductilidad").toBeDefined();
    }
    // Ningún caso de viento ni de sismo a mano: los hace el programa
    expect(f.casos.filter((c) => c.accion?.tipo === "W" || c.accion?.tipo === "E").map((c) => c.id)).toEqual([]);
    // Todos los casos con su acción, y el peso propio sin cargas del usuario
    expect(f.casos.filter((c) => !c.accion).map((c) => c.id)).toEqual([]);
    const pp = f.casos.find((c) => c.pesoPropio)?.id;
    expect(pp).toBeDefined();
    expect((f.cargas ?? []).filter((c) => c.caso === pp).map((c) => c.id)).toEqual([]);
    expect(obra?.uso).toBeDefined();
    expect(obra?.terreno?.tensionAdmisible).toBeGreaterThan(0);
    expect(obra?.armado?.recubrimiento).toBeGreaterThan(0);
  });

  const calcularlo = (k: string) => {
    const p = proyecto(k);
    const c = compilar(p.modelo, p.opciones);
    expect(c.diagnosticos.filter((d) => d.severidad === "error")).toEqual([]);
    if (!c.valido) throw new Error(k);
    const r = calcular(c.modelo);
    if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join(" "));
    return { p, q: new Consultas(p.modelo, c, r.casos, p.opciones ?? {}, r.modal) };
  };

  it.each(["casa", "pueblo", "madera", "nave", "cultural"])("%s: calcula, y sus pilares, vigas, barras y viguetas de acero y de madera cumplen", (k) => {
    const { p, q } = calcularlo(k);
    const ids = q.fisico.casos.map((x) => x.id);
    expect(ids.some((x) => x.startsWith("W+X")), "viento").toBe(true);
    expect(ids.includes("EX+e"), "sismo").toBe(!SIN_SISMO.includes(k));
    const op = contextosDe(p.obra, p.armado);
    const [x, v, b, g] = [comprobarPilares(q, undefined, undefined, op), comprobarVigas(q, undefined, undefined, op), comprobarBarras(q, op), comprobarViguetas(q, op)];
    if (!x.valido || !v.valido || !b.valido || !g.valido) throw new Error("no comprueba");
    // Los de hormigón van sin armar: en la app los propone Comprobación
    const piezas = [...x.valor.pilares.flatMap((y) => y.tramos), ...v.valor.vigas.flatMap((y) => y.vanos), ...b.valor.barras, ...g.valor.panos].filter((y) => "origen" in y && (y.origen === "acero" || y.origen === "madera"));
    expect(piezas.filter((y) => !y.cumple || y.pendientes.length)).toEqual([]);
    if (k === "madera" || k === "nave") expect(piezas.length).toBeGreaterThan(80);
  }, 240_000);

  it("madera: la nieve de cada faldón es la de Burgos", () => {
    const nieve = (proyecto("madera").modelo.cargas ?? []).filter((c) => c.caso === "S");
    expect(nieve.length).toBeGreaterThan(0);
    expect(nieve.map((c) => ("q" in c ? c.q : null))).toEqual(nieve.map(() => [0, 0, -TABLA_3_8["09"]!.sk]));
  });
});
