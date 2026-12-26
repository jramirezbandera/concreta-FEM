/** PL5 (`docs/fem3d/planos.md` §15): el banco de detalles constructivos: cuándo toca cada uno, su dibujo y sus láminas. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { ArmadoProyecto } from "../../agente/armaduraBase.ts";
import type { Losa, ModeloFisico, Vec2 } from "../../compilador/fisico.ts";
import { limpiarPlanos } from "../datos.ts";
import { esquinasTexto, mPorMm, type Dibujo } from "../dibujo.ts";
import { dxfLaminas } from "../dxf.ts";
import { juegoPlanos, type ProyectoPlanos } from "../juego.ts";
import { sePisan } from "../rotulos.ts";
import { cambiarDetalle, DETALLES, FAMILIAS, listaDetalles } from "./catalogo.ts";
import { laminasDetalles } from "./laminas.ts";
import { cajasTextos, Lapiz } from "./lapiz.ts";

const ejemplo = (n: string) => JSON.parse(readFileSync(`validacion/ejemplos/app/${n}.json`, "utf8")) as ProyectoPlanos;
const tocan = (p: ProyectoPlanos) => Object.fromEntries(listaDetalles(p).flatMap((x) => (x.motivo ? [[x.id, x.motivo]] : [])));

const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
/** Un edificio de 3 × 3 pilares a 6 m, de una planta sobre la cimentación. */
function edificio(cambios: Partial<ModeloFisico> = {}, armado?: ArmadoProyecto): ProyectoPlanos {
  const modelo: ModeloFisico = {
    plantas: [{ id: "N1", altura: 3 }, { id: "CIM", altura: 3 }] as unknown as ModeloFisico["plantas"],
    materiales: [{ id: "HA", tipo: "hormigon", fck: 30 }, { id: "S", tipo: "acero", fy: 275 }] as unknown as ModeloFisico["materiales"],
    secciones: [
      { id: "P30", forma: "rectangular", b: 0.3, h: 0.3, material: "HA" },
      { id: "P40", forma: "rectangular", b: 0.4, h: 0.4, material: "HA" },
      { id: "V30", forma: "rectangular", b: 0.3, h: 0.3, material: "HA" },
      { id: "V50", forma: "rectangular", b: 0.3, h: 0.5, material: "HA" },
      { id: "AC", forma: "rectangular", b: 0.2, h: 0.2, material: "S" },
    ] as unknown as ModeloFisico["secciones"],
    pilares: [0, 6, 12].flatMap((x) => [0, 6, 12].map((y) => ({ id: `P${x}-${y}`, x, y, desde: "CIM", hasta: "N1", seccion: "P30" }))),
    vigas: [],
    casos: [],
    cargas: [],
    ...cambios,
  } as ModeloFisico;
  return { modelo, ...(armado ? { armado } : {}) };
}
const losa = (id: string, c: Vec2[], x: Partial<Losa> = {}): Losa => ({ id, planta: "N1", contorno: c, espesor: 0.3, material: "HA", ...x });
const RET = { intereje: 0.8, nervio: 0.12, capa: 0.05 };

describe("los dibujos", () => {
  it("ninguno pisa sus textos, ni tiene un número que no lo es, ni nombra una obra", () => {
    expect(new Set(DETALLES.map((x) => x.id)).size).toBe(DETALLES.length);
    expect(new Set(DETALLES.map((x) => x.nombre)).size).toBe(DETALLES.length);
    // Por familias, en su orden
    expect(DETALLES.map((x) => FAMILIAS.indexOf(x.familia))).toEqual(DETALLES.map((x) => FAMILIAS.indexOf(x.familia)).sort((a, b) => a - b));
    for (const x of DETALLES) {
      const { dibujo, ancho, alto } = x.dibujar(x.id, x.nombre);
      const ts = cajasTextos(dibujo);
      expect(ts.length, x.id).toBeGreaterThan(3);
      for (let a = 0; a < ts.length; a++) for (let b = a + 1; b < ts.length; b++) expect(sePisan(ts[a]!.e, ts[b]!.e), `${x.id}: «${ts[a]!.texto}» y «${ts[b]!.texto}»`).toBe(false);
      for (const n of [ancho, alto, ...dibujo.primitivas.flatMap((p) => (p.tipo === "linea" ? p.puntos.flat() : p.tipo === "rayado" || p.tipo === "relleno" ? p.anillos.flat(2) : p.tipo === "circulo" ? [...p.c, p.r] : []))]) expect(Number.isFinite(n), x.id).toBe(true);
      // Caben dos por fila en un A2 y uno en un A3
      expect(ancho, x.id).toBeLessThan(230);
      expect(alto, x.id).toBeLessThan(180);
      // Genéricos: sin un armado concreto (8Ø16, Ø12/150)
      for (const t of ts) expect(t.texto, x.id).not.toMatch(/\d+ ?Ø ?\d|Ø ?\d+ ?[/a] ?\d/);
    }
  });

  it("ninguna línea de un rótulo cruza el texto de otro", () => {
    const corta = (a: Vec2, b: Vec2, e: Vec2[]) => {
      const g = (p: Vec2, q: Vec2, r: Vec2) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
      return e.some((c, i) => g(a, b, c) !== g(a, b, e[(i + 1) % 4]!) && g(c, e[(i + 1) % 4]!, a) !== g(c, e[(i + 1) % 4]!, b));
    };
    for (const x of DETALLES) {
      const { dibujo } = x.dibujar(x.id, x.nombre);
      const ts = dibujo.primitivas.flatMap((p) => (p.tipo === "texto" && p.h < 2 && p.h > 1.7 ? [{ t: p.texto, e: esquinasTexto(p, mPorMm(dibujo.escala)) }] : []));
      for (const p of dibujo.primitivas) if (p.tipo === "linea" && p.capa === "simbolos" && p.puntos.length === 3) for (const q of ts) for (let i = 0; i < 2; i++) expect(corta(p.puntos[i]! as Vec2, p.puntos[i + 1]! as Vec2, q.e), `${x.id}: «${q.t}»`).toBe(false);
    }
  });
});

describe("ninguna barra empuja hacia el vacío", () => {
  /** Los rincones del hormigón cortado (sus vértices entrantes). */
  const rincones = (d: Dibujo) =>
    d.primitivas.flatMap((p) => {
      if (p.tipo !== "rayado") return [];
      const a = p.anillos[0]!;
      const area = a.reduce((s, q, i) => s + q[0] * a[(i + 1) % a.length]![1] - a[(i + 1) % a.length]![0] * q[1], 0);
      return a.filter((q, i) => {
        const [u, v] = [a[(i + a.length - 1) % a.length]!, a[(i + 1) % a.length]!];
        return ((q[0] - u[0]) * (v[1] - q[1]) - (q[1] - u[1]) * (v[0] - q[0])) * area < -1e-6;
      });
    });
  /** Las barras que doblan a menos de `r` m de un rincón, rodeándolo. */
  const rodean = (d: Dibujo, r: number) =>
    rincones(d).flatMap((q) =>
      d.primitivas.filter((p) => {
        if (p.tipo !== "linea" || (p.capa !== "armadura" && p.capa !== "reparto")) return false;
        let giro = 0;
        for (let i = 1; i + 1 < p.puntos.length; i++) {
          const [a, b, c] = [p.puntos[i - 1]!, p.puntos[i]!, p.puntos[i + 1]!];
          if (Math.hypot(b[0] - q[0], b[1] - q[1]) > r) continue;
          // Con el rincón por dentro del doblez: por fuera, la barra empuja hacia el hormigón
          const [la, lc] = [Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(c[0] - b[0], c[1] - b[1])];
          if (((a[0] - b[0]) / la + (c[0] - b[0]) / lc) * (q[0] - b[0]) + ((a[1] - b[1]) / la + (c[1] - b[1]) / lc) * (q[1] - b[1]) <= 0) continue;
          giro += Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]));
        }
        return Math.abs(giro) > 0.35;
      }),
    );
  it("en ningún detalle dobla una barra siguiendo un rincón", () => {
    // La prueba ve lo que busca: una barra que rodea el rincón de una L
    const l = new Lapiz(20);
    l.corte([[0, 0], [1, 0], [1, 0.3], [0.3, 0.3], [0.3, 1], [0, 1]]);
    l.barra([[1, 0.265], [0.265, 0.265], [0.265, 1]]);
    expect(rodean(l.dibujo("x", "x").dibujo, 0.09)).toHaveLength(1);
    let n = 0;
    for (const x of DETALLES) {
      const { dibujo } = x.dibujar(x.id, x.nombre);
      n += rincones(dibujo).length;
      expect(rodean(dibujo, 0.09), x.id).toEqual([]);
    }
    expect(n).toBeGreaterThan(20);
  });

  it("en un salto de cota, las que doblan recorren la viga de cara a cara", () => {
    for (const [id, alto] of [["salto-menor", 0.42], ["salto-mayor", 0.67]] as const) {
      const { dibujo } = DETALLES.find((x) => x.id === id)!.dibujar(id, id);
      const largas = dibujo.primitivas.filter((p) => p.tipo === "linea" && p.capa === "armadura" && p.puntos.some((a, i) => i > 0 && Math.abs(a[0] - p.puntos[i - 1]![0]) < 1e-9 && Math.abs(a[1] - p.puntos[i - 1]![1]) > 0.6 * alto));
      expect(largas, id).toHaveLength(2);
    }
  });
});

describe("cuándo toca cada uno", () => {
  it("los pilares: de borde, de esquina e interiores, por el forjado que tienen alrededor", () => {
    const p = edificio({ losas: [losa("L", rect(0, 0, 12, 12), { reticular: RET })] });
    const t = tocan(p);
    expect(t["abaco-central"]).toBe("P6-6");
    expect(t["abaco-borde"]).toBe("P0-6, P6-0, P6-12 y P12-6");
    expect(t["abaco-esquina"]).toBe("P0-0, P0-12, P12-0 y P12-12");
    expect(t["coronacion-interior"]).toBe("P6-6");
    expect(t["coronacion-fachada"]).toBe("P0-0, P0-12, P0-6 y 5 más");
    expect(t["pilar-arranque"]).toBe("P0-0, P0-6, P0-12 y 6 más");
    // No hay tramos que sigan, ni huecos, ni cercos en los nervios
    for (const id of ["pilar-interior", "pilar-cambio", "reticular-hueco", "reticular-cercos", "maciza-seccion", "acero-placa"]) expect(t[id], id).toBeUndefined();
    // Dos losas que se tocan sobre un pilar no lo hacen de borde
    const dos = tocan(edificio({ losas: [losa("A", rect(0, 0, 6, 12)), losa("B", rect(6, 0, 12, 12))] }));
    expect(dos["coronacion-interior"]).toBe("P6-6");
  });

  it("un pilar que sigue, con otra sección, y el de acero", () => {
    const plantas = [{ id: "N2", altura: 3 }, { id: "N1", altura: 3 }, { id: "CIM", altura: 3 }] as unknown as ModeloFisico["plantas"];
    const pilares = [
      { id: "A", x: 0, y: 0, desde: "CIM", hasta: "N2", seccion: "P40", tramos: [{ planta: "N2", seccion: "P30" }] },
      { id: "B", x: 6, y: 0, desde: "CIM", hasta: "N2", seccion: "P30" },
      { id: "C", x: 12, y: 0, desde: "CIM", hasta: "N2", seccion: "AC" },
    ];
    const t = tocan(edificio({ plantas, pilares }));
    expect(t["pilar-cambio"]).toBe("A");
    expect(t["pilar-fachada"]).toBe("A y B");
    expect(t["acero-placa"]).toBe("C");
    expect(t["pilar-cercos"]).toBe("A y B");
  });

  it("los muros: esquina, te, lo que arranca en ellos y lo que llevan dentro", () => {
    const plantas = [{ id: "N1", altura: 3 }, { id: "PB", altura: 3 }, { id: "CIM", altura: 3 }] as unknown as ModeloFisico["plantas"];
    const muro = (id: string, puntos: Vec2[], x: object = {}) => ({ id, puntos, desde: "CIM", hasta: "PB", espesor: 0.3, material: "HA", ...x });
    const pilar = (id: string, x: number, y: number, desde: string) => ({ id, x, y, desde, hasta: "N1", seccion: "P30" });
    const t = tocan(
      edificio({
        plantas,
        muros: [muro("L", [[0, 0], [6, 0], [6, 6]]), muro("T", [[3, 0], [3, 4]]), muro("E", [[0, 0], [0, 6]]), muro("RECTO", [[20, 0], [26, 0]])] as unknown as ModeloFisico["muros"],
        pilares: [pilar("ENCIMA", 1, 0, "PB"), pilar("DENTRO", 5, 0, "CIM"), pilar("LEJOS", 12, 12, "CIM")],
      }),
    );
    // (L y E comparten extremo; E está después)
    expect(t["muro-esquina"]).toBe("L");
    expect(t["muro-te"]).toBe("T");
    expect(t["muro-cimiento"]).toBe("L, T, E y RECTO");
    expect(t["pilar-muro"]).toBe("ENCIMA");
    expect(t["pilar-embebido"]).toBe("DENTRO");
    expect(t["pilar-arranque"]).toBe("DENTRO y LEJOS");
  });

  it("los encuentros de forjados: por su salto y por su tipo", () => {
    const dos = (a: Partial<Losa>, b: Partial<Losa>, x = 6) => tocan(edificio({ losas: [losa("A", rect(0, 0, 6, 12), a), losa("B", rect(x, 0, 12, 12), b)] }));
    expect(dos({}, { desnivel: -0.12 })["salto-menor"]).toBe("A con B");
    expect(dos({}, { desnivel: -0.12 })["salto-mayor"]).toBeUndefined();
    expect(dos({}, { desnivel: -0.4 })["salto-mayor"]).toBe("A con B");
    // Con una viga por medio, también; lejos, no
    expect(dos({}, { desnivel: -0.12 }, 6.3)["salto-menor"]).toBe("A con B");
    expect(dos({}, { desnivel: -0.12 }, 7)["salto-menor"]).toBeUndefined();
    expect(dos({ reticular: RET }, {})["reticular-maciza"]).toBe("A con B");
    expect(dos({}, {})["reticular-maciza"]).toBeUndefined();
  });

  it("las vigas que se siguen con otro canto, sobre un pilar o fuera de él", () => {
    const v = (id: string, a: Vec2, b: Vec2, seccion: string) => ({ id, planta: "N1", puntos: [a, b], seccion });
    const t = tocan(edificio({ vigas: [v("V1", [0, 0], [6, 0], "V50"), v("V2", [12, 0], [6, 0], "V30"), v("V3", [0, 6], [3, 6], "V50"), v("V4", [3, 6], [6, 6], "V30"), v("V5", [6, 0], [6, 6], "V30")] }));
    expect(t["viga-canto"]).toBe("V1 con V2");
    expect(t["viga-escalon-abajo"]).toBe("V3 con V4");
    expect(t["viga-escalon-arriba"]).toBeUndefined();
  });

  it("la cimentación, por su armado", () => {
    const t = tocan(edificio({}, { zapatas: { "P0-0": { linderos: ["-x"], centradoras: ["P6-0"] }, "P6-0": {} }, vigasCimentacion: { VC1: { de: "P6-0", a: "P12-0" } }, encepados: { "P12-0": {} } } as unknown as ArmadoProyecto));
    expect(t["zapata-centradora"]).toBe("P0-0");
    expect(t["zapata-atado"]).toBe("VC1");
    expect(t["micropilote-encepado"]).toBe("P12-0");
  });

  it("los forjados de viguetas: por su vigueta y por la viga en que apoyan", () => {
    const V = { ancho: 0.12, bovedilla: 0.25, capa: 0.05, material: "HA" };
    const pano = (id: string, x0: number, x1: number, o: object = {}) => ({ id, planta: "N1", contorno: rect(x0, 0, x1, 12), direccion: 0, intereje: 0.7, vigueta: V, ...o });
    const viga = (id: string, x: number, seccion: string) => ({ id, planta: "N1", puntos: [[x, 0], [x, 12]], seccion });
    const con = (panos: object[], o: object = {}) => tocan(edificio({ panos, vigas: [viga("V0", 0, "V30"), viga("V6", 6, "V30"), viga("V9", 9, "V50"), viga("V12", 12, "V30")], ...o } as unknown as Partial<ModeloFisico>));
    const t = con([pano("F1", 0, 6), pano("F2", 6, 12, { huecos: [rect(10, 2, 11, 3)] })]);
    expect(t["viguetas-seccion"]).toBe("F1 y F2");
    expect(t["viguetas-brochal"]).toBe("F2");
    // Las de los extremos no: el forjado no sigue
    expect(t["viguetas-plana"]).toBe("V6");
    expect(t["viguetas-canto"]).toBe("V9");
    // Con las viguetas a lo largo de las vigas, ninguna las recibe
    expect(con([pano("F1", 0, 12, { direccion: 90 })])["viguetas-plana"]).toBeUndefined();
    for (const id of ["viguetas-metalicas", "chapa-apoyo", "madera-estribo"]) expect(t[id], id).toBeUndefined();
    const m = con([pano("F1", 0, 6, { vigueta: undefined, seccion: "AC" }), pano("F2", 6, 12, { vigueta: undefined, intereje: 1, chapa: { perfil: "MT-60", espesor: 1, canto: 0.12, material: "HA" } })]);
    expect(m["viguetas-metalicas"]).toBe("F1");
    expect(m["chapa-apoyo"]).toBe("F2");
    expect(m["viguetas-seccion"]).toBeUndefined();
    // Una placa, dada por su sección rectangular, no es un forjado de viguetas
    expect(con([pano("F1", 0, 6, { vigueta: undefined, seccion: "V30" })])["viguetas-seccion"]).toBeUndefined();
  });

  it("el punzonamiento, por su armado", () => {
    const t = tocan(edificio({}, { punzonamiento: { "P6-6": { N1: { diametro: 8, ramas: 3, separacion: 150 } } }, placas: { "P0-0": { N1: { a: 300, b: 300, t: 20 } }, "P0-6": { N1: { a: 300, b: 300, t: 20, cruceta: 160 } } } } as unknown as ArmadoProyecto));
    expect(t["punz-cercos"]).toBe("P6-6");
    expect(t["punz-cruceta"]).toBe("P0-6");
  });

  it("la madera: el pie, la cumbrera, el alero y dónde apoyan las viguetas", () => {
    const materiales = [{ id: "HA", tipo: "hormigon", fck: 30 }, { id: "M", tipo: "madera", clase: "GL24h" }];
    const secciones = [{ id: "E", forma: "rectangular", b: 0.12, h: 0.24, material: "M" }];
    const barra = (id: string, a: number[], b: number[]) => ({ id, inicio: { planta: "N1", x: a[0], y: a[1], dz: a[2] }, fin: { planta: "N1", x: b[0], y: b[1], dz: b[2] }, seccion: "E" });
    const muro = { id: "M1", puntos: [[0, 0], [0, 12]], desde: "CIM", hasta: "N1", espesor: 0.3, material: "HA" };
    const base = { materiales, secciones, muros: [muro], pilares: [{ id: "P", x: 6, y: 6, desde: "CIM", hasta: "N1", seccion: "E" }] } as unknown as Partial<ModeloFisico>;
    const t = tocan(edificio({ ...base, barras: [barra("B1", [0, 3, 0], [6, 3, 2]), barra("B2", [6, 3, 2], [12, 3, 0]), barra("CORREA", [6, 0, 2], [6, 12, 2])] } as unknown as Partial<ModeloFisico>));
    expect(t["madera-pie"]).toBe("P");
    expect(t["madera-cumbrera"]).toBe("B1");
    expect(t["madera-alero"]).toBe("B1");
    const viga = { id: "V", planta: "N1", puntos: [[6, 0], [6, 12]], seccion: "E", posicion: "descolgada" };
    const pano = { id: "F", planta: "N1", contorno: rect(0, 0, 6, 12), direccion: 0, intereje: 0.5, seccion: "E", pp: 0.4 };
    const u = tocan(edificio({ ...base, vigas: [viga], panos: [pano] } as unknown as Partial<ModeloFisico>));
    expect(u["madera-muro"]).toBe("F");
    expect(u["madera-estribo"]).toBe("F");
    // Con la viga debajo de las viguetas, no cuelgan
    expect(tocan(edificio({ ...base, vigas: [{ ...viga, posicion: "bajo-forjado" }], panos: [pano] } as unknown as Partial<ModeloFisico>))["madera-estribo"]).toBeUndefined();
  });

  it("los que el modelo no dice, nunca solos", () => {
    const solos = new Set(["1022", "edificio", "ejemplo", "madera", "muestrario", "nucleo", "vivienda", "viviendas"].flatMap((n) => Object.keys(tocan(ejemplo(n)))));
    for (const id of ["zapatas-nivel", "losa-arriostramiento", "foso-ascensor", "viga-hueco", ...DETALLES.filter((x) => x.familia === "Piscinas" || x.familia === "Reformas").map((x) => x.id), "escalera-arranque", "escalera-entrega", "escalera-rellano", "escalera-seccion"]) expect(solos.has(id), id).toBe(false);
    expect(solos.size).toBeGreaterThan(18);
  });
});

describe("en los planos", () => {
  const p = ejemplo("muestrario");
  const de = (planos: ProyectoPlanos["planos"]) => juegoPlanos({ ...p, planos: { ...p.planos, ...planos } });
  const dibujados = (j: ReturnType<typeof juegoPlanos>) => j.laminas.filter((l) => l.tipo === "detalles").flatMap((l) => l.ventanas.map((v) => v.dibujo.id.replace("detalle-", "")));

  it("van los últimos y en el índice, cada uno una vez y en la lámina que dice la lista", () => {
    const j = de({});
    const puestos = j.detalles.filter((x) => x.puesto);
    expect(puestos.every((x) => x.motivo)).toBe(true);
    expect(dibujados(j).sort()).toEqual(puestos.map((x) => x.id).sort());
    const primera = j.laminas.findIndex((l) => l.tipo === "detalles");
    expect(j.laminas.slice(primera).every((l) => l.tipo === "detalles")).toBe(true);
    for (const x of j.detalles) expect(!!x.lamina, x.id).toBe(x.puesto);
    for (const x of puestos) expect(j.laminas.find((l) => l.id === x.lamina!.id)!.ventanas.some((v) => v.dibujo.id === `detalle-${x.id}`)).toBe(true);
    const indice = j.laminas.filter((l) => l.tipo === "generales").flatMap((l) => l.papel.flatMap((q) => (q.tipo === "texto" ? [q.texto] : [])));
    for (const l of j.laminas.slice(primera)) expect(indice).toContain(l.numero);
    // La única duda es si es un borrador: son genéricos
    expect(j.laminas.slice(primera).every((l) => !l.borrador.length)).toBe(true);
  });

  it("se quitan y se añaden, y sólo queda escrito lo que se aparta de lo que toca", () => {
    const j = de({});
    const x = j.detalles.find((y) => y.id === "muro-esquina")!;
    const z = j.detalles.find((y) => y.id === "escalera-arranque")!;
    const quitado = cambiarDetalle(undefined, x, false);
    expect(quitado).toEqual({ quitados: ["muro-esquina"] });
    const los2 = cambiarDetalle(quitado, z, true);
    expect(los2).toEqual({ quitados: ["muro-esquina"], anadidos: ["escalera-arranque"] });
    const d = dibujados(de({ detalles: los2 }));
    expect(d).not.toContain("muro-esquina");
    expect(d).toContain("escalera-arranque");
    expect(d).toHaveLength(j.detalles.filter((y) => y.puesto).length);
    // De vuelta, nada escrito
    const nada = cambiarDetalle(cambiarDetalle(los2, x, true), z, false);
    expect(nada).toEqual({});
    expect(limpiarPlanos({ detalles: nada })).toBeUndefined();
    expect(limpiarPlanos({ detalles: { quitados: [], anadidos: ["escalera-arranque"] } })).toEqual({ detalles: { anadidos: ["escalera-arranque"] } });
    expect(dxfLaminas(de({ detalles: nada }).laminas)).toBe(dxfLaminas(j.laminas));
    // Todos fuera: ni una lámina suya
    expect(dibujados(de({ detalles: { quitados: DETALLES.map((y) => y.id) } }))).toEqual([]);
  });

  it("un nombre que no existe se avisa", () => {
    expect(de({ detalles: { anadidos: ["no-es"] } }).avisos.join(" ")).toMatch(/ningún detalle constructivo con ese nombre: no-es/);
  });

  it("todos, en cualquier hoja: ninguno fuera ni pisado", () => {
    const todos = DETALLES.map((x) => ({ ...x, motivo: null, puesto: true }));
    for (const f of ["A3", "A2", "A1", "A0"] as const) {
      const { laminas, avisos } = laminasDetalles(todos, { formato: f });
      expect(avisos, f).toEqual([]);
      expect(laminas.flatMap((l) => l.ventanas)).toHaveLength(DETALLES.length);
      for (const l of laminas) {
        const r = l.ventanas.map((v) => v.rect);
        for (let a = 0; a < r.length; a++) for (let b = a + 1; b < r.length; b++) expect(r[a]![0] + r[a]![2] <= r[b]![0] || r[b]![0] + r[b]![2] <= r[a]![0] || r[a]![1] + r[a]![3] <= r[b]![1] || r[b]![1] + r[b]![3] <= r[a]![1], `${f} ${l.id}`).toBe(true);
      }
      if (f === "A2") expect(laminas.length).toBeLessThanOrEqual(8);
    }
  });
});
