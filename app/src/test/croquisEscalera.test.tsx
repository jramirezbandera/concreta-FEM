// Los dibujos de una escalera en la app, con cada forma y cada apoyo del rellano (ES3, `docs/fem3d/escaleras.md` §12 y §14).
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Escalera } from "../../../src/compilador/fisico.ts";
import { SeccionEscaleraCroquis } from "../editor/CroquisEscalera.tsx";
import { CroquisEscaleraArmada } from "../editor/CroquisEscaleraArmada.tsx";

const base = { id: "ES1", desde: "P0", hasta: "P1", inicio: [0, 0], direccion: 0, giro: "izquierda", ancho: 1, huella: 0.28, canto: 0.16, material: "HA", solado: 1, uso: 3 };
const murete = (en: string) => ({ en, apoyo: "murete", espesor: 0.12, material: "LP" });
const muro = (en: string) => ({ en, apoyo: "muro", muros: ["M1"] });
const viga = (en: string) => ({ en, apoyo: "viga", pilares: ["A", "B"], b: 0.25, h: 0.35 });
const CASOS: [string, object, number][] = [
  ...["fondo", "arranque", "lados"].flatMap((en) => [murete(en), muro(en), ...(en === "lados" ? [] : [viga(en)])].map((rellano): [string, object, number] => [`U, ${rellano.apoyo} en ${en}`, { forma: "U", ojo: 0.1, tabicas: [9, 9], rellano }, 2])),
  ["L, murete", { forma: "L", tabicas: [9, 8], rellano: murete("fondo") }, 2],
  ["L, muro", { forma: "L", tabicas: [9, 8], rellano: muro("fondo") }, 2],
  ["C, murete", { forma: "C", tabicas: [6, 6, 6], rellano: murete("fondo") }, 3],
  ["C, muro", { forma: "C", tabicas: [6, 5, 7], rellano: muro("fondo") }, 3],
  ["recta", { forma: "recta", tabicas: [17] }, 1],
  ["recta con rellano", { forma: "recta", tabicas: [9, 9], rellano: muro("fondo") }, 1],
];

describe.each(CASOS)("los dibujos de una escalera %s", (_n, x, cortes) => {
  const e = { ...base, ...x } as unknown as Escalera;
  const b = (diametro: number, separacion: number) => ({ diametro, separacion });
  it("las medidas y el armado se dibujan enteros", () => {
    const g = { tipo: "escaleras", escalera: e, pisos: [{ abajo: "P0", arriba: "P1", alto: 3 }], fck: 25, fyk: 500 } as unknown as Parameters<typeof CroquisEscaleraArmada>[0]["g"];
    const { container } = render(
      <>
        <SeccionEscaleraCroquis e={e} alto={3} />
        <CroquisEscaleraArmada g={g} armado={{ inferior: b(10, 200), superior: b(10, 200), reparto: b(8, 200) }} datos={{ recubrimiento: 30 }} activo={null} />
      </>,
    );
    expect(container.querySelectorAll('[data-croquis-armado="escaleras"] svg')).toHaveLength(cortes);
    expect(container.innerHTML).not.toMatch(/NaN|undefined|Infinity/);
    const conMurete = !!e.rellano && e.rellano.apoyo === "murete" && e.rellano.en !== "lados";
    const lineas = container.querySelectorAll('[data-croquis-armado="escaleras"] path.cq-borde').length;
    // El murete se ve en cada corte que llega a él, y con otro apoyo no hay ninguno
    if (!conMurete) expect(lineas).toBe(0);
    else expect(lineas).toBe(e.forma === "C" ? 4 : e.rellano!.en === "arranque" ? 1 : 2);
  });
});
