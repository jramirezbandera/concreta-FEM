/**
 * Fase AE (`docs/fem3d/acero.md`): el catálogo de acero entero. Los perfiles que no son en I
 * (`perfilesOtros.ts`, generado de las copias de Concreta) frente a su geometría escrita aparte, las
 * propiedades de barra, el polígono del sólido (con el área de la tabla) y su paso a las secciones de
 * las comprobaciones.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { texto } from "../../scripts/generar-perfiles.ts";
import type { Seccion } from "../compilador/fisico.ts";
import { perfilAcero, traccionSimple } from "../comprobaciones/acero/perfil.ts";
import { barridoEspacio, formaSeccion, volumen, type Cara } from "../visor/solido.ts";
import { buscarPerfiles, seccionDeEntrada, CATALOGO_ACERO, entradaAcero, entradaDePerfil, entradaDeSeccion, entradasDeSerie, esSerieI, parecidoEnSerie, SERIES_ACERO, SERIES_OTRAS, type EntradaAcero } from "./catalogoAcero.ts";
import { perfilSerie } from "./seccion3D.ts";

const seccion = (e: EntradaAcero, material = "S275"): Seccion => (esSerieI(e.serie) ? { id: e.id, material, forma: "I", perfil: e.perfil } : { id: e.id, material, forma: "perfil", serie: e.serie, perfil: e.perfil });
const otros = CATALOGO_ACERO.filter((e) => !esSerieI(e.serie));
const area = (p: readonly (readonly [number, number])[]) => p.reduce((s, a, i) => s + a[0] * p[(i + 1) % p.length]![1] - p[(i + 1) % p.length]![0] * a[1], 0) / 2;

describe("AE: el catálogo de acero", () => {
  it("las diez series, con sus tamaños, e ids únicos", () => {
    expect(SERIES_ACERO).toEqual(["IPE", "HEA", "HEB", "IPN", "UPN", "2UPN", "SHS", "RHS", "CHS", "L"]);
    expect(SERIES_OTRAS.map((s) => entradasDeSerie(s).length)).toEqual([16, 16, 31, 27, 19, 45]);
    expect(new Set(CATALOGO_ACERO.map((e) => e.id)).size).toBe(CATALOGO_ACERO.length);
    expect(entradaAcero("SHS", "100x5")?.nombre).toBe("SHS 100×5");
    expect(entradaAcero("CHS", "139.7x5")?.nombre).toBe("CHS Ø139,7×5");
    expect(entradaAcero("RHS", "200x100x6")?.id).toBe("RHS200x100x6");
    expect(entradaAcero("L", "80x8")?.perfil.A).toBe(12.27);
    expect(entradaAcero("IPE", "300")?.id).toBe("IPE300");
  });

  it("el fichero generado es el que sale de las copias de Concreta", () => {
    const escrito = readFileSync(join(import.meta.dirname, "perfilesOtros.ts"), "utf8").replace(/\r\n/g, "\n");
    expect(escrito).toBe(texto());
  });

  it("un perfil es del catálogo si sus ocho valores son los de una entrada de su serie", () => {
    for (const e of CATALOGO_ACERO) {
      const s = seccion(e);
      if (s.forma !== "I" && s.forma !== "perfil") throw new Error("no");
      expect(entradaDeSeccion(s)?.id, e.id).toBe(e.id);
    }
    const shs = entradaAcero("SHS", "100x5")!;
    expect(entradaDePerfil({ ...shs.perfil, A: 19 }, "SHS")).toBeUndefined();
    // Un tubo cuadrado no es un perfil en I, ni un RHS
    expect(entradaDePerfil(shs.perfil)).toBeUndefined();
    expect(entradaDePerfil(shs.perfil, "RHS")).toBeUndefined();
    expect(parecidoEnSerie("HEB", entradaAcero("IPE", "300")!.perfil.Iy)?.id).toBe("HEB220");
  });

  it.each(otros.map((e) => [e.id, e] as const))("%s frente a su geometría", (_id, e) => {
    const cm = 0.1;
    const p = e.perfil;
    const [h, b, tf, tw] = [p.h * cm, p.b * cm, p.tf * cm, p.tw * cm];
    const entre = (x: number, min: number, max: number, que: string) => {
      expect(x, que).toBeGreaterThan(min);
      expect(x, que).toBeLessThan(max);
    };
    switch (e.serie) {
      case "CHS": {
        // El tubo circular es exacto
        const d = h - 2 * tw;
        entre(p.A / ((Math.PI * (h * h - d * d)) / 4), 0.9999, 1.0001, "A");
        entre(p.Iy / ((Math.PI * (h ** 4 - d ** 4)) / 64), 0.9999, 1.0001, "Iy");
        expect(p.Iz).toBe(p.Iy);
        entre(p.It / (2 * p.Iy), 0.9999, 1.0001, "It");
        break;
      }
      case "SHS":
      case "RHS": {
        // Las esquinas redondeadas quitan área e inercia a la caja de esquinas vivas
        const [bi, hi] = [b - 2 * tw, h - 2 * tf];
        entre(p.A / (b * h - bi * hi), 0.9, 1.0, "A");
        entre(p.Iy / ((b * h ** 3 - bi * hi ** 3) / 12), 0.86, 1.0, "Iy");
        entre(p.Iz / ((h * b ** 3 - hi * bi ** 3) / 12), 0.86, 1.0, "Iz");
        // Bredt con la línea media de esquinas vivas (la tabla añade la torsión de las paredes: un 2–4 % más)
        entre(p.It / ((2 * tw * ((b - tw) * (h - tw)) ** 2) / (b + h - 2 * tw)), 0.8, 1.06, "It");
        expect(p.Iy).toBeGreaterThanOrEqual(p.Iz);
        break;
      }
      case "UPN": {
        const hw = h - 2 * tf;
        entre(p.A / (2 * b * tf + hw * tw), 0.93, 1.12, "A");
        entre(p.Iy / ((b * h ** 3 - (b - tw) * hw ** 3) / 12), 0.9, 1.12, "Iy");
        expect(p.Iy).toBeGreaterThan(p.Iz);
        break;
      }
      case "2UPN": {
        // Dos UPN: el doble de área y de Iy que el UPN de su tamaño
        const u = entradaAcero("UPN", e.tamano)!.perfil;
        entre(p.A / (2 * u.A), 0.9999, 1.0001, "A");
        entre(p.Iy / (2 * u.Iy), 0.9999, 1.0001, "Iy");
        expect(p.b).toBe(2 * u.b);
        // Iz, entre el de las dos almas pegadas a los bordes y el de la caja entera
        entre(p.Iz / (2 * u.Iz), 1.5, 40, "Iz");
        entre(p.It / u.It, 20, 2000, "It");
        break;
      }
      case "L":
        entre(p.A / (tw * (2 * b - tw)), 0.98, 1.08, "A");
        // La inercia del eje paralelo a un lado, de la L de esquinas vivas
        {
          const A = tw * (2 * b - tw);
          const e0 = (b * tw * (b / 2) + (b - tw) * tw * (tw / 2)) / A;
          const I = (tw * b ** 3) / 12 + b * tw * (b / 2 - e0) ** 2 + ((b - tw) * tw ** 3) / 12 + (b - tw) * tw * (e0 - tw / 2) ** 2;
          entre(p.Iy / I, 0.93, 1.07, "Iy");
        }
        expect(p.Iz).toBe(p.Iy);
        break;
      default:
        throw new Error(e.serie);
    }
    expect(p.It).toBeGreaterThan(0);
  });

  it("las propiedades de barra: las de la tabla en m, y áreas de cortante menores que el área", () => {
    for (const e of otros) {
      if (esSerieI(e.serie)) continue;
      const s = perfilSerie(e.serie, e.perfil);
      expect(s.A).toBeCloseTo(e.perfil.A * 1e-4, 14);
      expect(s.Iy).toBeCloseTo(e.perfil.Iy * 1e-8, 14);
      expect(s.Iz).toBeCloseTo(e.perfil.Iz * 1e-8, 14);
      expect(s.J).toBeCloseTo(e.perfil.It * 1e-8, 14);
      for (const Av of [s.Avy!, s.Avz!]) {
        expect(Av, e.id).toBeGreaterThan(0.1 * s.A);
        expect(Av, e.id).toBeLessThan(1.1 * s.A);
      }
    }
  });

  it("el polígono del sólido tiene el área de la tabla, y los tubos y el cajón, su hueco", () => {
    for (const e of CATALOGO_ACERO) {
      const fs = formaSeccion(seccion(e))!;
      expect(fs, e.id).not.toBeNull();
      const hueca = e.serie === "SHS" || e.serie === "RHS" || e.serie === "CHS" || e.serie === "2UPN";
      expect(!!fs.hueco, e.id).toBe(hueca);
      // El contorno, antihorario; el hueco, horario
      expect(area(fs.poligono), e.id).toBeGreaterThan(0);
      if (fs.hueco) expect(area(fs.hueco), e.id).toBeLessThan(0);
      const A = area(fs.poligono) + (fs.hueco ? area(fs.hueco) : 0);
      expect(Math.abs(A / (e.perfil.A * 1e-4) - 1), e.id).toBeLessThan(1e-9);
      // Dentro de su caja b × h (el circular, un polígono con el área del círculo: sus vértices salen un 0,4 %)
      const holgura = e.serie === "CHS" ? 1.005 : 1 + 1e-12;
      for (const [v, u] of fs.poligono) {
        expect(Math.abs(v)).toBeLessThanOrEqual(((e.perfil.b * 1e-3) / 2) * holgura);
        expect(Math.abs(u)).toBeLessThanOrEqual(((e.perfil.h * 1e-3) / 2) * holgura);
      }
    }
  });

  it("barrido en el espacio, cada perfil es una superficie cerrada de volumen A·L", () => {
    for (const id of ["SHS100x5", "RHS200x100x6", "CHS139.7x5", "2UPN200", "UPN200", "L80x8", "IPE300"]) {
      const e = CATALOGO_ACERO.find((x) => x.id === id)!;
      const fs = formaSeccion(seccion(e))!;
      const caras: Cara[] = [];
      barridoEspacio(fs.poligono, [1, 2, 3], [4, 2, 7], [0, 1, 0], [-0.8, 0, 0.6], caras, fs.hueco);
      const V = e.perfil.A * 1e-4 * 5;
      expect(Math.abs(volumen(caras) / V - 1), id).toBeLessThan(1e-9);
      // Cerrada: el volumen no depende del origen
      expect(Math.abs(volumen(caras, [50, -20, 30]) / V - 1), id).toBeLessThan(1e-7);
    }
  });

  it("los tubos y el cajón pasan a las comprobaciones; el UPN y el angular, sólo a tracción", () => {
    const S275 = { id: "S275", tipo: "acero" } as const;
    for (const e of otros) {
      const p = perfilAcero(seccion(e), S275);
      if (e.serie === "UPN" || e.serie === "L") {
        expect("motivo" in p ? p.motivo : "", e.id).toContain("sólo se comprueba a tracción");
        const t = traccionSimple(seccion(e), S275)!;
        expect(t.A).toBeCloseTo(100 * e.perfil.A, 9);
        expect(t.fy).toBe(Math.max(e.perfil.tf, e.perfil.tw) > 16 ? 265 : 275);
      } else {
        expect("motivo" in p ? p.motivo : "", e.id).toBe("");
        expect(traccionSimple(seccion(e), S275)).toBeNull();
        if (!("motivo" in p)) expect(p.texto).toBe(`${e.nombre} · S275`);
      }
    }
  });

  it("`fem perfil`: un perfil por su nombre como se escribe, o los de una serie, como sección del modelo", () => {
    for (const [escrito, id] of [["heb 200", "HEB200"], ["SHS 100×5", "SHS100x5"], ["CHS Ø139,7x5", "CHS139.7x5"], ["2upn200", "2UPN200"], ["L 80x8", "L80x8"], ["RHS200*100*6", "RHS200x100x6"]] as const) {
      expect(buscarPerfiles(escrito).map((e) => e.id), escrito).toEqual([id]);
    }
    // Una serie da los suyos y no los de otra que empieza igual o la contiene
    expect(buscarPerfiles("UPN").every((e) => e.serie === "UPN")).toBe(true);
    expect(buscarPerfiles("UPN")).toHaveLength(entradasDeSerie("UPN").length);
    expect(buscarPerfiles("2UPN")).toHaveLength(entradasDeSerie("2UPN").length);
    expect(buscarPerfiles("L")).toHaveLength(entradasDeSerie("L").length);
    expect(buscarPerfiles("SHS 100").every((e) => e.id.startsWith("SHS100"))).toBe(true);
    expect(buscarPerfiles("SHS 100").length).toBeGreaterThan(1);
    // Lo que no está no se inventa
    expect(buscarPerfiles("W14x90")).toEqual([]);
    expect(buscarPerfiles("")).toEqual([]);
    // La sección que se copia en el modelo es del catálogo: su entrada es la misma
    for (const e of CATALOGO_ACERO) {
      const sec = seccionDeEntrada(e, "S355");
      expect(sec.id).toBe(e.id);
      expect(sec.material).toBe("S355");
      expect(entradaDeSeccion(sec)).toBe(e);
    }
  });
});
