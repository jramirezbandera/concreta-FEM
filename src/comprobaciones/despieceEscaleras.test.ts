import { describe, expect, it } from "vitest";
import type { Escalera, ModeloFisico, Vec2 } from "../compilador/fisico.ts";
import { distanciaABorde, puntoEnPoligono } from "../compilador/poligonos.ts";
import { seccionEscalera } from "../compilador/seccionEscalera.ts";
import type { ArmadoEscalera } from "./armado.ts";
import { apoyoArranque, type ApoyoArranque, datosDespieceEscalera, despieceEscalera, ESPERA_RECTA } from "./despieceEscaleras.ts";

const base = { id: "ES1", desde: "PB", hasta: "N1", inicio: [0, 0], direccion: 0, ancho: 1, huella: 0.28, canto: 0.16, material: "HA-25", solado: 1, uso: 3 } as const;
const escaleras: Record<string, Escalera> = {
  recta: { ...base, forma: "recta", tabicas: [9] } as unknown as Escalera,
  "recta con rellano": { ...base, forma: "recta", tabicas: [9, 9], meseta: 1.2, rellano: { en: "fondo", apoyo: "murete", espesor: 0.12, material: "LP" } } as unknown as Escalera,
  U: { ...base, forma: "U", giro: "izquierda", ojo: 0.1, tabicas: [9, 9], rellano: { en: "fondo", apoyo: "murete", espesor: 0.12, material: "LP" } } as unknown as Escalera,
  "U desigual": { ...base, forma: "U", giro: "izquierda", tabicas: [11, 6], meseta: 1.4, rellano: { en: "lados", apoyo: "murete", espesor: 0.12, material: "LP" } } as unknown as Escalera,
  C: { ...base, forma: "C", giro: "izquierda", tabicas: [6, 6, 6], rellano: { en: "fondo", apoyo: "murete", espesor: 0.12, material: "LP" } } as unknown as Escalera,
  "C con el de en medio corto": { ...base, forma: "C", giro: "derecha", tabicas: [8, 3, 7], rellano: { en: "fondo", apoyo: "murete", espesor: 0.12, material: "LP" } } as unknown as Escalera,
  L: { ...base, forma: "L", giro: "derecha", tabicas: [8, 10], rellano: { en: "fondo", apoyo: "murete", espesor: 0.12, material: "LP" } } as unknown as Escalera,
};
const armado: ArmadoEscalera = { inferior: { diametro: 12, separacion: 150 }, superior: { diametro: 10, separacion: 200 }, reparto: { diametro: 8, separacion: 200 } };
const altoDe = (e: Escalera) => 0.17 * e.tabicas.reduce((a, b) => a + b, 0);
const de = (e: Escalera, a = armado, apoyo?: ApoyoArranque) => {
  const datos = datosDespieceEscalera(e, 25);
  return { datos, ...despieceEscalera(e, [{ abajo: "PB", arriba: "N1", alto: altoDe(e), ...(apoyo ? { apoyo } : {}) }], a, datos) };
};

describe.each(Object.entries(escaleras))("despiece de una escalera: %s", (_n, e) => {
  it("cada barra va dentro del hormigón, con su recubrimiento, o del forjado en que se ancla", () => {
    const { pisos, datos } = de(e);
    for (const k of pisos[0]!.cortes) {
      expect(k.hormigon.reduce((s, p, i) => { const q = k.hormigon[(i + 1) % k.hormigon.length]!; return s + p[0] * q[1] - q[0] * p[1]; }, 0)).toBeGreaterThan(0);
      for (const b of k.barras)
        for (let i = 1; i < b.puntos.length; i++)
          for (let s = 0; s <= 40; s++) {
            const p: Vec2 = [0, 1].map((j) => b.puntos[i - 1]![j]! + (s / 40) * (b.puntos[i]![j]! - b.puntos[i - 1]![j]!)) as unknown as Vec2;
            // En el cimiento o el forjado de abajo, y en el de arriba
            if (k.arranca !== null && p[1] <= k.arranca + datos.recubrimiento / 1000 + b.diametro / 1000) continue;
            if (k.llega && p[0] >= k.llega[0] - datos.recubrimiento / 1000 - 1e-6 && p[1] <= k.llega[1]) continue;
            expect(puntoEnPoligono(p, k.hormigon), `${k.nombre}: ${b.que} en ${p}`).toBe(true);
            // (junto al arranque y a la llegada, los bordes son los del forjado, no una cara)
            if (b.papel === "espera" || (k.arranca !== null && p[1] < k.arranca + 0.12) || (k.llega && p[0] > k.llega[0] - 0.12)) continue;
            expect(distanciaABorde(p, k.hormigon) * 1000, `${k.nombre}: ${b.que} en ${p}`).toBeGreaterThan(datos.recubrimiento + b.diametro / 2 - 0.5);
          }
      for (const { p } of k.puntos) expect(puntoEnPoligono(p, k.hormigon), `${k.nombre}: reparto en ${p}`).toBe(true);
    }
  });

  it("las que cruzan un rincón tienen su anclaje más allá de él", () => {
    const { pisos, datos } = de(e);
    const s = seccionEscalera(e, altoDe(e));
    if (!s.quiebros.length) return;
    const k = pisos[0]!.cortes[0]!;
    const b = k.barras.find((x) => x.que === "de abajo, primer tramo")!;
    // Desde la vertical del rincón de abajo hasta la punta
    let l = 0;
    for (let i = b.puntos.length - 1; i > 0; i--) {
      const [p, q] = [b.puntos[i - 1]!, b.puntos[i]!];
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const x = s.quiebros[0]![0][0];
      l += p[0] >= x ? L : q[0] > x ? (L * (q[0] - x)) / (q[0] - p[0]) : 0;
    }
    expect(l).toBeGreaterThan(datos.anclaje(12, "inferior") * 0.95);
  });
});

describe("despiece de una escalera", () => {
  it("cuenta las barras y su acero", () => {
    const { despiece } = de(escaleras.U!);
    const [i] = despiece.posiciones.filter((p) => p.que === "de abajo, primer tramo");
    // 1 m, 30 mm de recubrimiento, a 150: (1000 − 60 − 12) / 150 = 6,2 → 8
    expect([i!.n, i!.diametro]).toEqual([8, 12]);
    // El reparto: 9 tabicas, 8 huellas de 0,28 con su pendiente, a 200, en dos caras y dos tramos
    const l = 8 * Math.hypot(0.28, 0.17);
    const n = 2 * 2 * (Math.ceil((l - 0.06 - 0.008) / 0.2) + 1);
    expect(despiece.posiciones.find((p) => p.que.startsWith("reparto"))!.n).toBe(n);
    expect(despiece.acero.total).toBeCloseTo(despiece.posiciones.reduce((s, p) => s + (p.n * p.largo * Math.PI * p.diametro ** 2 * 7850) / 4e6, 0), 1);
  });
  it("dos plantas iguales llevan el doble; con otra altura, sus barras aparte", () => {
    const e = escaleras.U!;
    const datos = datosDespieceEscalera(e, 25);
    const una = despieceEscalera(e, [{ abajo: "PB", arriba: "N1", alto: 3 }], armado, datos);
    const dos = despieceEscalera(e, [{ abajo: "PB", arriba: "N1", alto: 3 }, { abajo: "N1", arriba: "N2", alto: 3 }], armado, datos);
    expect(dos.despiece.acero.total).toBeCloseTo(2 * una.despiece.acero.total, 9);
    expect(dos.pisos).toHaveLength(1);
    const tres = despieceEscalera(e, [{ abajo: "PB", arriba: "N1", alto: 3 }, { abajo: "N1", arriba: "N2", alto: 2.8 }], armado, datos);
    expect(tres.pisos).toHaveLength(2);
  });
  it("si desliza en la llegada, nada cruza esa junta", () => {
    const { pisos } = de({ ...escaleras.U!, deslizante: true } as Escalera);
    const k = pisos[0]!.cortes[1]!;
    for (const b of k.barras) for (const p of b.puntos) expect(p[0]).toBeLessThan(k.llega![0]);
    expect(k.barras.some((b) => b.papel === "entrega")).toBe(false);
  });
  it("las esperas entran en el forjado del arranque", () => {
    const { pisos } = de(escaleras.L!);
    const zs = pisos[0]!.cortes[0]!.barras.filter((b) => b.papel === "espera").map((b) => Math.min(...b.puntos.map((p) => p[1])));
    expect(zs).toEqual([-ESPERA_RECTA, -ESPERA_RECTA]);
  });
  it("en un forjado delgado, las esperas no pasan de su canto y doblan antes", () => {
    const largo = (apoyo?: ApoyoArranque) => de(escaleras.U!, armado, apoyo).pisos[0]!.cortes[0]!.barras.filter((b) => b.papel === "espera").map((b) => [Math.min(...b.puntos.map((p) => p[1])), b.puntos[1]![0] - b.puntos[0]![0]] as const);
    const grueso = largo();
    // 0,15 de canto, 30 mm de recubrimiento y la barra (Ø12 abajo y Ø10 arriba): 10 y 11 cm rectos
    largo({ canto: 0.15, borde: false }).forEach(([z, patilla], i) => {
      expect(z).toBeCloseTo([-0.1, -0.11][i]!, 9);
      expect(patilla).toBeGreaterThanOrEqual(grueso[i]![1]);
    });
    expect(largo({ canto: 0.3, borde: false })).toEqual(grueso);
  });
  it.each([0.15, 0.2, 0.3])("desde el borde de un hueco, con un forjado de %f m, las esperas quedan en él y en la losa", (canto) => {
    for (const e of Object.values(escaleras)) {
      const { pisos, datos } = de(e, armado, { canto, borde: true });
      const k = pisos[0]!.cortes[0]!;
      expect(k.borde).toBe(canto);
      const c = datos.recubrimiento / 1000;
      for (const b of k.barras) {
        for (let i = 1; i < b.puntos.length; i++)
          for (let s = 0; s <= 40; s++) {
            const [x, z] = [0, 1].map((j) => b.puntos[i - 1]![j]! + (s / 40) * (b.puntos[i]![j]! - b.puntos[i - 1]![j]!)) as [number, number];
            if (x > 0.02 && !(k.llega && x > k.llega[0] - c - 1e-6)) expect(puntoEnPoligono([x, z], k.hormigon), `${b.que} en ${x}, ${z}`).toBe(true);
            if (x < -0.02) {
              expect(b.papel).toBe("espera");
              expect(z).toBeLessThan(-c);
              expect(z).toBeGreaterThan(-canto + c);
            }
          }
      }
      // Lo que hay en el forjado, contado desde su canto, ancla la barra
      for (const b of k.barras.filter((y) => y.papel === "espera")) {
        const [p, q] = [b.puntos[0]!, b.puntos[1]!];
        const dentro = Math.max(0, -q[0]) * Math.hypot(1, 0.17 / 0.28) + Math.min(0, q[0]) - p[0];
        expect(dentro).toBeGreaterThanOrEqual(0.7 * datos.anclaje(b.diametro, b.origen) - 1e-9);
      }
      for (const { p } of k.puntos) expect(puntoEnPoligono(p, k.hormigon)).toBe(true);
    }
  });
  it("sabe si arranca del cimiento, sobre un forjado o de su borde", () => {
    const e = escaleras.U!;
    const contorno = [[-3, -3], [6, -3], [6, 5], [-3, 5]];
    const hueco = [[0, -0.5], [3.24, -0.5], [3.24, 1.6], [0, 1.6]];
    const m = (losa: object, vigas: object[] = []) => ({ plantas: [], materiales: [], secciones: [{ id: "z", material: "HA", forma: "rectangular", b: 0.3, h: 0.35 }], losas: [{ id: "L", planta: "N1", espesor: 0.22, contorno, ...losa }], vigas }) as unknown as ModeloFisico;
    expect(apoyoArranque(m({}), e, "PB")).toBeNull();
    expect(apoyoArranque(m({}), e, "N1")).toEqual({ canto: 0.22, borde: false });
    expect(apoyoArranque(m({ huecos: [hueco] }), e, "N1")).toEqual({ canto: 0.22, borde: true });
    // El hueco dibujado por los ejes de sus zunchos: detrás está la viga
    const porEjes = hueco.map(([x, y]) => [x === 0 ? -0.15 : x, y]);
    expect(apoyoArranque(m({ huecos: [porEjes] }, [{ id: "Z", planta: "N1", seccion: "z", puntos: [[-0.15, -0.5], [-0.15, 1.6]] }]), e, "N1")).toEqual({ canto: 0.35, borde: true });
  });
});
