/** Los nudos en Comprobación (`docs/fem3d/nudos.md`): la tabla, con lo que falla delante, y el dibujo del elegido. */
import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";
import { revisarNudo, type CapaNudo, type P2 } from "../../../src/comprobaciones/nudos.ts";
import type { DatosNudos, NudoVista } from "../../../src/visor/nudos.ts";
import { PanelNudos } from "../pantallas/Nudos.tsx";

class SinTamano {
  observe() {}
  unobserve() {}
  disconnect() {}
}
beforeAll(() => {
  globalThis.ResizeObserver ??= SinTamano as unknown as typeof ResizeObserver;
});

const capa = (u: P2, viga: string, vs: number[], z = 1000): CapaNudo => ({ u, vigas: [viga], barras: vs.map((v, i) => ({ id: i + 10 * u[1], d: 16, v, z, lo: -106, hi: 106, s: [-2000, 2000] as const })) });
const esquinas: { p: P2; d: number }[] = ([[-106, -106], [106, -106], [106, 106], [-106, 106], [106, 0], [-106, 0]] as const).map((p) => ({ p, d: 12 }));
function nudo(pilar: string, capas: CapaNudo[], x: Partial<NudoVista> = {}): NudoVista {
  const r = revisarNudo({ superior: capas, inferior: [], verticales: () => esquinas });
  return { clave: `${pilar}/N1`, pilar, planta: "N1", vigas: capas.map((c) => c.vigas[0]!), resumen: "", notas: [], barras: "", resuelto: null, centro: [0, 0, 3], contorno: [[-150, -150], [150, -150], [150, 150], [-150, 150]], verticales: { superior: esquinas, inferior: [] }, ...r, ...x };
}
const DATOS: DatosNudos = {
  sinArmado: false,
  avisos: [],
  nudos: [nudo("P1", [capa([1, 0], "V1", [-80, 80])]), nudo("P2", [capa([1, 0], "V1", [-106, -53, 0, 53, 106]), capa([0, 1], "V2", [-60, 60])], { resumen: "V1, arriba: caben 4 de 5", notas: [{ mal: true, texto: "Arriba, V1: sólo caben 4 de sus 5 barras entre las del pilar." }] })],
};

function Panel({ datos, ver }: { datos: DatosNudos; ver?: (n: NudoVista) => void }) {
  const [clave, setClave] = useState<string | null>(null);
  return <PanelNudos datos={datos} cargando={false} clave={clave} elegir={(n) => setClave(n.clave)} ver3D={(n) => ver?.(n)} />;
}

describe("los nudos", () => {
  it("lo que no cabe va delante, y el filtro deja sólo eso", () => {
    render(<Panel datos={DATOS} />);
    expect(DATOS.nudos.map((n) => n.estado)).toEqual(["cabe", "no-cabe"]);
    const filas = () => within(document.querySelector<HTMLElement>("[data-tabla-nudos] tbody")!).getAllByRole("row");
    expect(filas().map((f) => f.querySelector("td")!.textContent)).toEqual(["P2", "P1"]);
    expect(document.querySelector("[data-resumen-nudos]")!.textContent).toBe("en 1 no caben · 2 nudos");
    fireEvent.click(screen.getByRole("checkbox"));
    expect(filas()).toHaveLength(1);
  });
  it("el elegido: sus barras, una a una, con las que no caben en rojo, y por qué", () => {
    const vistos: string[] = [];
    render(<Panel datos={DATOS} ver={(n) => vistos.push(n.clave)} />);
    fireEvent.click(screen.getByText("P2"));
    const c = document.querySelector<HTMLElement>('[data-croquis-nudo="P2/N1"]')!;
    const capas = [...c.querySelectorAll(".nudo-capa")];
    expect(capas.map((x) => x.querySelectorAll("line").length).sort()).toEqual([2, 5]);
    expect(capas.filter((x) => x.hasAttribute("data-mal")).map((x) => x.querySelectorAll("line").length)).toEqual([5]);
    expect(c.querySelectorAll('[data-cara="superior"] circle')).toHaveLength(6);
    expect(screen.getByText(/sólo caben 4 de sus 5 barras/)).toBeTruthy();
    expect(document.querySelector("[data-remedios]")!.textContent).toMatch(/no impide nada.*segunda capa.*agrupadas/s);
    fireEvent.click(screen.getByText("Ver en 3D"));
    expect(vistos).toEqual(["P2/N1"]);
  });
  it("uno dado por resuelto: sale aparte, no cuenta y se puede deshacer", () => {
    const dados: [string, boolean][] = [];
    const con = (resuelto: NudoVista["resuelto"]) => <PanelNudos datos={{ ...DATOS, nudos: DATOS.nudos.map((n) => (n.estado === "cabe" ? n : { ...n, resuelto })) }} cargando={false} clave="P2/N1" elegir={() => {}} ver3D={() => {}} resolver={(n, si) => dados.push([n.clave, si])} />;
    const v = render(con(null));
    fireEvent.click(screen.getByText("Ya resuelto"));
    v.rerender(con("si"));
    expect(document.querySelector("[data-resumen-nudos]")!.textContent).toBe("nada que resolver · 1 resuelto · 2 nudos");
    expect(document.querySelector("[data-remedios]")).toBeNull();
    fireEvent.click(screen.getByText("Volver a avisar"));
    expect(dados).toEqual([["P2/N1", true], ["P2/N1", false]]);
    v.rerender(con("cambiado"));
    expect(screen.getByText(/sus barras han cambiado/)).toBeTruthy();
    expect(screen.getByText("Ya resuelto")).toBeTruthy();
  });
  it("sin armado, dice lo que falta", () => {
    render(<Panel datos={{ nudos: [], avisos: [], sinArmado: true }} />);
    expect(screen.getByText(/Hace falta el armado/)).toBeTruthy();
  });
});
