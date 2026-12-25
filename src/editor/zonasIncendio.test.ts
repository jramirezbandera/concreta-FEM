/**
 * Las zonas de incendio dibujadas (IN-h): se eligen con un clic en su rótulo o en su contorno sin tapar a
 * las piezas, se cambian, se mueven sus vértices y se quitan, sin tocar nada más de la obra.
 */
import { describe, expect, it } from "vitest";
import { edificioMadera } from "../../validacion/md/modelos.ts";
import type { ObraProyecto } from "../agente/obra.ts";
import { VERSION_ESQUEMA, type Proyecto } from "../agente/proyecto.ts";
import { vistaModelo } from "../agente/render/modelo.ts";
import type { Vec2 } from "../compilador/fisico.ts";
import { elegir, elegirVentana, objetoEn, RADIO_CLIC, resaltar } from "../visor/escena.ts";
import { aplicar, type Operacion } from "./operaciones.ts";
import { asasZonaIncendio, cambiarZonaIncendio, idZonaIncendio, leerIdZonaIncendio, moverAsaZona, quitarZonasIncendio, zonasDePlanta } from "./zonasIncendio.ts";

const A: Vec2[] = [[-1, -1], [2, -1], [2, 6], [-1, 6]];
const B: Vec2[] = [[2, -1], [5, -1], [5, 6], [2, 6]];
const obra = (): ObraProyecto => ({ uso: "A", incendio: { resistencia: 30, zonas: [{ id: "Garaje", planta: "P1", contorno: A, resistencia: 120 }, { id: "Local", planta: "P1", contorno: B, resistencia: 90 }] } });
const proyecto = (): Proyecto => ({ esquema: VERSION_ESQUEMA, modelo: edificioMadera(), obra: obra() });
const hecho = (p: Proyecto, o: Operacion): Proyecto => {
  const r = aplicar(p, o);
  if (!r.ok) throw new Error(JSON.stringify(r.errores));
  return r.proyecto;
};
const [G, L] = [idZonaIncendio("Garaje"), idZonaIncendio("Local")];
/** 50 px/m. */
const RADIO = RADIO_CLIC / 50;

describe("elegir una zona de incendio", () => {
  const p = proyecto();
  const d = { huella: "0".repeat(64) };
  const e = vistaModelo(p.modelo, "P1", d, { zonasIncendio: p.obra!.incendio!.zonas! });
  const sin = vistaModelo(p.modelo, "P1", d);
  const rotulo = e.primitivas.find((x) => x.tipo === "texto" && x.objeto === G);
  const q = rotulo?.tipo === "texto" ? rotulo.p : ([NaN, NaN] as Vec2);

  it("por su rótulo; otro clic en el mismo sitio da lo que hay debajo, y otro, la zona", () => {
    expect(objetoEn(e, q, RADIO)).toBe(G);
    const debajo = objetoEn(sin, q, RADIO);
    expect(debajo).not.toBeNull();
    expect(objetoEn(e, q, RADIO, undefined, G)).toBe(debajo);
    expect(objetoEn(e, q, RADIO, undefined, debajo!)).toBe(G);
    expect(elegir(e, q, RADIO)!.objeto).toBe(G);
    const r = resaltar(e, [L])!; // su caja, respecto al origen de la escena
    expect([r.caja[0] + r.origen[0], r.caja[1] + r.origen[1], r.caja[2] + r.origen[0], r.caja[3] + r.origen[1]]).toEqual([2, -1, 5, 6]);
  });

  it("por su contorno, detrás de las piezas y delante de los forjados", () => {
    // Fuera del edificio, sólo está la zona
    expect(objetoEn(e, [-1, 3], RADIO)).toBe(G);
    // En una pieza, la pieza; y después, las zonas, una a una
    const viga = p.modelo.vigas!.find((v) => v.planta === "P1" && v.puntos[0]![1] === v.puntos.at(-1)![1])!;
    const y = viga.puntos[0]![1];
    const z = [{ id: "Z", planta: "P1", contorno: [[-1, y], [9, y], [9, y + 1.2], [-1, y + 1.2]] as Vec2[], resistencia: 60 as const }];
    const ez = vistaModelo(p.modelo, "P1", d, { zonasIncendio: z });
    const x = (viga.puntos[0]![0] + viga.puntos.at(-1)![0]) / 2 + 0.13;
    const pieza = objetoEn(sin, [x, y], RADIO)!;
    expect(pieza).not.toBeNull();
    expect(objetoEn(ez, [x, y], RADIO)).toBe(pieza);
    expect(objetoEn(ez, [x, y], RADIO, undefined, pieza)).toBe("Z/ZI");
    expect(objetoEn(ez, [x, y], RADIO, undefined, "Z/ZI")).toBe(pieza);
    // Sobre un forjado, la zona
    const forjado = [...(p.modelo.panos ?? []), ...(p.modelo.losas ?? [])].map((f) => f.id);
    let vistos = 0;
    for (let t = 0.05; t < 5; t += 0.1) {
      const aqui = objetoEn(sin, [2, t], RADIO);
      if (aqui && forjado.includes(aqui)) {
        vistos++;
        expect([G, L]).toContain(objetoEn(e, [2, t], RADIO));
      }
    }
    expect(vistos).toBeGreaterThan(5);
  });

  it("no por dentro, ni con una ventana: el resto se elige como sin zonas", () => {
    let n = 0;
    for (let x = -0.85; x < 4.9; x += 0.31)
      for (let y = -0.85; y < 5.9; y += 0.29) {
        const o = objetoEn(e, [x, y], RADIO);
        if (o === G || o === L) continue;
        n++;
        expect(o).toBe(objetoEn(sin, [x, y], RADIO));
      }
    expect(n).toBeGreaterThan(300);
    for (const modo of ["dentro", "toca"] as const) expect(elegirVentana(e, [-3, -3, 9, 9], modo)).toEqual(elegirVentana(sin, [-3, -3, 9, 9], modo));
  });
});

describe("cambiarla y quitarla", () => {
  it("el nombre y la resistencia, sin tocar lo demás; un nombre repetido no entra", () => {
    const p = proyecto();
    expect(leerIdZonaIncendio(p.obra, G)?.resistencia).toBe(120);
    expect(leerIdZonaIncendio(p.obra, "Garaje")).toBeNull();
    expect(leerIdZonaIncendio(p.obra, "Otra/ZI")).toBeNull();
    expect(zonasDePlanta(p.obra, "P1")).toHaveLength(2);
    expect(zonasDePlanta(p.obra, "CUB")).toEqual([]);
    const n = hecho(p, cambiarZonaIncendio(p.obra, "Garaje", { id: "Taller", resistencia: 60 }));
    expect(n.obra).toEqual({ uso: "A", incendio: { resistencia: 30, zonas: [{ id: "Taller", planta: "P1", contorno: A, resistencia: 60 }, obra().incendio!.zonas![1]] } });
    expect(n.modelo).toEqual(p.modelo);
    expect(aplicar(p, cambiarZonaIncendio(p.obra, "Garaje", { id: "Local" })).ok).toBe(false);
  });

  it("al quitar la última se van los campos vacíos", () => {
    const p = proyecto();
    const r = quitarZonasIncendio(p.obra, [G]);
    expect(r.etiqueta).toBe("Quitar la zona de incendio «Garaje»");
    expect(hecho(p, r.operacion).obra!.incendio!.zonas!.map((z) => z.id)).toEqual(["Local"]);
    expect(hecho(p, quitarZonasIncendio(p.obra, [G, L]).operacion).obra).toEqual({ uso: "A", incendio: { resistencia: 30 } });
    const solo: ObraProyecto = { uso: "A", incendio: { zonas: obra().incendio!.zonas! } };
    expect(hecho({ ...p, obra: solo }, quitarZonasIncendio(solo, [G, L]).operacion).obra).toEqual({ uso: "A" });
  });

  it("sus vértices se mueven de uno en uno, y no sobre otro", () => {
    const p = proyecto();
    const as = asasZonaIncendio(p.obra, [G, "V1"], "P1");
    expect(as.map((a) => a.p)).toEqual(A);
    expect(asasZonaIncendio(p.obra, [G], "CUB")).toEqual([]);
    const r = moverAsaZona(p.obra, as[2]!, [2.5, 6.5]);
    if (!r.ok) throw new Error(r.mensaje);
    const zs = hecho(p, r.operacion).obra!.incendio!.zonas!;
    expect(zs[0]!.contorno).toEqual([A[0], A[1], [2.5, 6.5], A[3]]);
    expect(zs[1]!.contorno).toEqual(B);
    expect(moverAsaZona(p.obra, as[2]!, [2, -1]).ok).toBe(false);
  });
});
