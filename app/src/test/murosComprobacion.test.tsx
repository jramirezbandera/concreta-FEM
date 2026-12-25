/**
 * MU5 · DOM: los muros y sus zapatas corridas en Comprobación. La pestaña «Muros» (su tabla, la del
 * worker, y el banco con el alzado desarrollado del muro y su formulario) y la zapata corrida como una
 * fila de «Zapatas» (su croquis y su formulario). Con la medianera de MU4 (`validacion/mu`).
 */
import { CroquisPunzonamiento } from "../editor/CroquisArmado.tsx";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { useState } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";
import { medianera, OBRA_CORRIDA } from "../../../validacion/mu/modelosCorrida.ts";
import { VERSION_ESQUEMA, type Proyecto } from "../../../src/agente/proyecto.ts";
import { carasMuro } from "../../../src/comprobaciones/carasMuro.ts";
import { sha256 } from "../../../src/compilador/huella.ts";
import { aplicar, type Operacion } from "../../../src/editor/operaciones.ts";
import { iniciarNucleo } from "../../../src/nucleo/index.ts";
import { Atendedor } from "../../../src/visor/atender.ts";
import type { DatosComprobaciones } from "../../../src/visor/comprobaciones.ts";
import type { Pedido } from "../../../src/visor/protocolo.ts";
import type { EstadoSesion } from "../../../src/visor/sesion.ts";
import { ContextoPaneles, useAlmacenPaneles } from "../armazon/paneles.ts";
import { ContextoVisor } from "../contexto.ts";
import { fmt } from "../fmt.ts";
import { ModoComprobacion, tipoDeElegido } from "../pantallas/Comprobacion.tsx";
import type { ClienteSesion } from "../sesion/cliente.ts";
import type { ProyectoAbierto } from "../sesion/useProyecto.ts";
import { ThemeProvider } from "../tema/ThemeProvider.tsx";
import { ContextoVistas, useEstadoVistas } from "../vistas/estado.ts";

const RAIZ = join(import.meta.dirname, "..", "..", "..");
let at: Atendedor;
let estado: EstadoSesion;
let inicial: Proyecto;

class SinTamano {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeAll(async () => {
  globalThis.ResizeObserver ??= SinTamano as unknown as typeof ResizeObserver;
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  const wasm = readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm"));
  await iniciarNucleo(wasm);
  at = new Atendedor(sha256(new Uint8Array(wasm)));
  inicial = { esquema: VERSION_ESQUEMA, modelo: medianera(), obra: OBRA_CORRIDA };
  const a = await at.atender({ tipo: "abrir", texto: JSON.stringify(inicial) });
  expect(a.ok).toBe(true);
  const c = await at.atender({ tipo: "calcular" });
  if (!c.ok) throw new Error("no calcula");
  estado = c.valor as EstadoSesion;
}, 120_000);

const pedir = async <T,>(p: Pedido): Promise<T> => {
  const r = await at.atender(p);
  if (!r.ok) throw new Error("pedido");
  return r.valor as T;
};

function Paneles({ children }: { children: React.ReactNode }) {
  return (
    <ContextoPaneles.Provider value={useAlmacenPaneles()}>
      <ContextoVistas.Provider value={useEstadoVistas("test-comprobacion-muros")}>{children}</ContextoVistas.Provider>
    </ContextoPaneles.Provider>
  );
}

/** El proyecto abierto: el mismo entre montajes; otro objeto es volver a abrirlo. */
const abierto = { fuente: { tipo: "texto", nombre: "obra.json" } };

interface Registro {
  /** §8.14: que el programa proponga solo lo que falta (en las pruebas de lo demás, no). */
  automatico: boolean;
  pedidos: Pedido[];
  ediciones: { op: Operacion; etiqueta: string }[];
  elegidos: string[][];
  proyecto: Proyecto;
  /** Lo elegido al entrar (en otro espacio). */
  entrada?: string[];
  /** Elegir como en una vista. */
  elegir?: (ids: string[]) => void;
}

/** La pantalla con un proyecto que se edita de verdad (la operación `armado` del editor). */
function Montada({ reg }: { reg: Registro }) {
  const [p, setP] = useState(reg.proyecto);
  const [elegidos, setEl] = useState<string[]>(reg.entrada ?? []);
  reg.elegir = (ids) => act(() => setEl(ids));
  const [cliente] = useState(
    () =>
      ({
        motor: at.motor,
        huella: estado.huella,
        pedir: async (x: Pedido) => {
          reg.pedidos.push(x);
          const r = await at.atender(x);
          return r.ok ? { ok: true, valor: r.valor, ms: 0 } : { ok: false, diagnosticos: r.diagnosticos, ms: 0 };
        },
      }) as unknown as ClienteSesion,
  );
  const edicion = {
    proyecto: p,
    editar: (op: Operacion, etiqueta: string) => {
      reg.ediciones.push({ op, etiqueta });
      const r = aplicar(p, op);
      if (r.ok) {
        reg.proyecto = r.proyecto;
        setP(r.proyecto);
      }
      return r;
    },
  };
  const proyecto = { fase: "listo", estado, cliente, fuente: abierto.fuente, desactualizado: false, errores: [], motivoGuardados: null, tiempos: {}, version: 1, abrirOrigen() {}, abrirTexto() {}, recalcular() {}, edicion } as unknown as ProyectoAbierto;
  return (
    <ContextoVisor.Provider
      value={{
        proyecto,
        planta: estado.plantas[0]!.id,
        setPlanta() {},
        seleccion: null,
        setSeleccion() {},
        elegidos,
        setElegidos: (ids) => {
          reg.elegidos.push(ids);
          setEl(ids);
        },
        espacio: "comprobacion",
        modo: "losas",
        irA() {},
        tablaPedida: null,
        pedirTabla() {},
      }}
    >
      <div style={{ display: "flex" }}>
        <ModoComprobacion automatico={reg.automatico} />
      </div>
    </ContextoVisor.Provider>
  );
}

/** `pestana`: la que se pulsa al entrar (por defecto, Pilares; null, ninguna: se elige cualquier pieza). */
function montar(automatico = false, pestana: string | null = "Pilares", entrada?: string[], proyecto: Proyecto = inicial): Registro & { desmontar: () => void } {
  const reg: Registro & { desmontar: () => void } = { automatico, pedidos: [], ediciones: [], elegidos: [], proyecto, desmontar() {}, ...(entrada ? { entrada } : {}) };
  // El panel de abajo recuerda su pestaña: cada prueba empieza en la tabla
  localStorage.clear();
  const { unmount } = render(
    <ThemeProvider>
      <Paneles>
        <Montada reg={reg} />
      </Paneles>
    </ThemeProvider>,
  );
  reg.desmontar = unmount;
  if (pestana) fireEvent.click(within(screen.getByRole("group", { name: "Qué se comprueba" })).getByRole("button", { name: pestana }));
  return reg;
}

const filasTabla = () => within(document.querySelector("[data-tabla-comprobacion]")!).getAllByRole("row").slice(1);
const celdas = (tr: HTMLElement) => within(tr).getAllByRole("cell").map((c) => c.textContent);

describe("MU5 · DOM: muros y zapatas corridas", () => {
  it("tipoDeElegido: un muro, su pestaña; su zapata corrida («M/ZK»), la de las zapatas", () => {
    const m = { muros: [{ id: "M" }] };
    expect(tipoDeElegido("M", m)).toBe("muros");
    expect(tipoDeElegido("M/ZK", m)).toBe("zapatas");
    expect(tipoDeElegido("N/ZK", m)).toBeNull();
    // CO4-9: su punta y la unión de ella con la losa de una planta
    expect(tipoDeElegido("M:inicio", m)).toBe("punzonamiento");
    expect(tipoDeElegido("M:fin/N1", m)).toBe("punzonamiento");
    expect(tipoDeElegido("N:fin", m)).toBeNull();
  });

  it("el croquis de la punta de un muro: el muro, el perímetro crítico abierto y sus cercos", () => {
    const g = { tipo: "punzonamiento" as const, d: 208, perimetros: 2, alcance: 254, posicion: "borde", punta: { muro: "M", punto: [2, 3] as [number, number], u: [0, 1] as [number, number], espesor: 0.25, lado: 0.25 } };
    const { container } = render(<CroquisPunzonamiento g={g} armado={{ diametro: 8, ramas: 2, separacion: 150 }} activo={null} />);
    expect(container.querySelectorAll("path.ca-critico")).toHaveLength(1);
    expect(container.querySelectorAll("path.ca-cerco")).toHaveLength(2);
    expect(container.textContent).toMatch(/Punta de muro: cuentan el frente y 25 cm de cada cara/);
  });

  it("«Muros»: «Todo» propone su armado; la tabla es la del worker, y el banco dibuja el alzado y lo cambia", async () => {
    const reg = montar(false, "Muros");
    await waitFor(() => expect(filasTabla().length).toBe(1), { timeout: 60_000 });
    expect(celdas(filasTabla()[0]!)[0]).toBe("M");
    fireEvent.click(screen.getByRole("button", { name: "Todo" }));
    await waitFor(() => expect(reg.ediciones.length).toBe(1), { timeout: 120_000 });
    const muros = reg.proyecto.armado!.muros!;
    expect(Object.keys(muros)).toEqual(["M"]);
    const con = await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de: "muros", armado: { muros } });
    await waitFor(() => expect(celdas(filasTabla()[0]!)[3]).toBe(con.partes[0]!.texto), { timeout: 60_000 });
    expect(celdas(filasTabla()[0]!)[4]).toBe(con.partes[0]!.aprovechamiento === null ? "—" : fmt(con.partes[0]!.aprovechamiento, 2));
    // El banco: el alzado desarrollado con sus barras y el formulario de la parrilla
    fireEvent.doubleClick(filasTabla()[0]!);
    await waitFor(() => expect(document.querySelector('[data-banco-armado] [data-croquis-armado="muros"]')).toBeTruthy(), { timeout: 60_000 });
    const verticales = () => document.querySelectorAll('[data-despiece-muro] .dm-barras[data-grupo="vertical"] line:not(.dm-toque)').length;
    // Las caras, por su nombre (el del forjado o el de las tierras), no por el lado en que se dibujó
    const nombre = carasMuro(medianera(), medianera().muros![0]!).izquierda;
    fireEvent.click(screen.getByRole("radio", { name: new RegExp(`^${nombre}$`, "i") }));
    const antes = verticales();
    expect(antes).toBeGreaterThan(0);
    const sep = screen.getByLabelText(`Vertical, cara ${nombre}: cada (mm)`) as HTMLInputElement;
    expect(sep.value).toBe(String(muros.M!.vertical.izquierda.separacion));
    // JU5: el desarrollo de una fila, que en la app se llama por el nombre de su cara y en el worker por su lado
    const deSuCara = () => [...document.querySelectorAll<HTMLButtonElement>("[data-banco-armado] .ju-abrir")].find((b) => b.closest("tr")!.textContent!.includes(`cara ${nombre}`));
    await waitFor(() => expect(deSuCara()).toBeTruthy(), { timeout: 60_000 });
    const abrir = deSuCara()!;
    fireEvent.click(abrir);
    const desarrollo = () => document.querySelector("[data-banco-armado] [data-justificacion]")!;
    await waitFor(() => expect(desarrollo().querySelectorAll(".ju-bloque").length).toBeGreaterThan(1), { timeout: 60_000 });
    expect(desarrollo().textContent).not.toMatch(/ha cambiado|cara (izquierda|derecha)/);
    fireEvent.click(abrir);
    // §16: bajo el croquis, su despiece; sin zapata corrida, sin esperas, y lo dice
    const filasDespiece = () => [...document.querySelectorAll("[data-despiece-muro] tr.dm-fila")];
    const nDespiece = (papel: string) => filasDespiece().filter((tr) => tr.getAttribute("data-posicion") === papel).reduce((t, tr) => t + Number(tr.querySelectorAll("td")[5]!.textContent), 0);
    const nAntes = nDespiece("vertical");
    expect(nAntes).toBeGreaterThan(0);
    expect(nDespiece("espera")).toBe(0);
    expect(document.querySelector("[data-aviso-despiece]")?.textContent).toContain("esperas");
    // §17: cada fila de la tabla tiene su número en el alzado, sobre una de sus barras; elegirla las resalta
    const marcas = () => [...document.querySelectorAll("[data-marca]")].map((m) => m.getAttribute("data-marca"));
    expect(marcas()).toEqual(filasDespiece().map((tr) => tr.querySelector("td")!.textContent));
    fireEvent.click(filasDespiece()[0]!);
    expect(document.querySelectorAll(".dm-barras[data-on]")).toHaveLength(1);
    expect(document.querySelector(".dm-marca[data-on]")!.getAttribute("data-marca")).toBe(marcas()[0]);
    fireEvent.change(sep, { target: { value: "100" } });
    await waitFor(() => expect(verticales()).toBeGreaterThan(antes));
    // El despiece sigue a lo que se escribe; al salir del campo se guarda, con su candado (§8.55)
    expect(nDespiece("vertical")).toBeGreaterThan(nAntes);
    fireEvent.blur(sep);
    expect(reg.ediciones.length).toBe(2);
    expect(reg.proyecto.armado!.muros!.M!.vertical.izquierda.separacion).toBe(100);
    expect(reg.proyecto.armado!.muros!.M!.fijas).toEqual(["vertical.izquierda"]);
    reg.desmontar();
  }, 240_000);

  it("«Zapatas»: la corrida del muro es una fila más; «Todo» la propone (con el muro armado) y su banco la dibuja y la cambia", async () => {
    const reg = montar(false, "Zapatas");
    await waitFor(() => expect(filasTabla().length).toBe(4), { timeout: 60_000 });
    expect(filasTabla().map((tr) => celdas(tr)[0])).toContain("M");
    fireEvent.click(screen.getByRole("button", { name: "Todo" }));
    await waitFor(() => expect(reg.ediciones.length).toBe(1), { timeout: 180_000 });
    const corridas = reg.proyecto.armado!.zapatasCorridas!;
    expect(Object.keys(corridas)).toEqual(["M"]);
    const fila = () => filasTabla().find((tr) => celdas(tr)[0] === "M")!;
    const con = await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de: "zapatas", armado: reg.proyecto.armado!, obraZapatas: { terreno: OBRA_CORRIDA.terreno!, hormigon: OBRA_CORRIDA.materiales!.zapatas! } });
    const p = con.partes.find((x) => x.clave === "ZK:M")!;
    await waitFor(() => expect(celdas(fila())[3]).toBe(p.texto), { timeout: 60_000 });
    fireEvent.doubleClick(fila());
    await waitFor(() => expect(document.querySelector('[data-banco-armado] [data-croquis-armado="zapataCorrida"]')).toBeTruthy(), { timeout: 60_000 });
    // §16: su despiece, con las barras de lado a lado de la zapata
    expect([...document.querySelectorAll("[data-cuadro-despiece] tbody tr")].some((tr) => tr.querySelectorAll("td")[1]?.textContent?.startsWith("transversal"))).toBe(true);
    const h = screen.getByLabelText("Dimensiones: canto (m)") as HTMLInputElement;
    expect(h.value).toBe(String(corridas.M!.h).replace(".", ","));
    fireEvent.change(h, { target: { value: "0,9" } });
    fireEvent.blur(h);
    expect(reg.ediciones.length).toBe(2);
    expect(reg.proyecto.armado!.zapatasCorridas!.M!.h).toBe(0.9);
    reg.desmontar();
  }, 300_000);

  it("lo escrito nada más aparecer el banco no se pierde (antes, un efecto tardío reponía el borrador del proyecto)", async () => {
    const reg = montar(false, "Zapatas");
    await waitFor(() => expect(filasTabla().length).toBe(4), { timeout: 60_000 });
    fireEvent.click(screen.getByRole("button", { name: "Todo" }));
    await waitFor(() => expect(reg.ediciones.length).toBe(1), { timeout: 180_000 });
    const fila = () => filasTabla().find((tr) => celdas(tr)[0] === "M")!;
    const canto = () => document.querySelector<HTMLInputElement>('input[aria-label="Dimensiones: canto (m)"]');
    // Se escribe en cuanto el campo está en la página: antes de los efectos de ese mismo render
    let escrito = false;
    const obs = new MutationObserver(() => {
      if (escrito || !canto()) return;
      escrito = true;
      fireEvent.change(canto()!, { target: { value: "0,9" } });
    });
    obs.observe(document.body, { childList: true, subtree: true });
    fireEvent.doubleClick(fila());
    await waitFor(() => expect(escrito).toBe(true), { timeout: 60_000 });
    obs.disconnect();
    await act(async () => {});
    expect(canto()!.value).toBe("0,9");
    fireEvent.blur(canto()!);
    expect(reg.proyecto.armado!.zapatasCorridas!.M!.h).toBe(0.9);
    reg.desmontar();
  }, 300_000);
});
