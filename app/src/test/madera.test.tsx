/**
 * MD1 e IN1 · DOM (`docs/fem3d/madera.md`, `incendio.md`): las piezas de madera en Comprobación, con la
 * resistencia al fuego en su columna, aparte del estado; y el revestimiento de una pieza, desde su ficha.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { useState } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";
import { edificioMadera } from "../../../validacion/md/modelos.ts";
import { VERSION_ESQUEMA, type Proyecto } from "../../../src/agente/proyecto.ts";
import { sha256 } from "../../../src/compilador/huella.ts";
import { aplicar, type Operacion } from "../../../src/editor/operaciones.ts";
import { iniciarNucleo } from "../../../src/nucleo/index.ts";
import { Atendedor } from "../../../src/visor/atender.ts";
import type { DatosComprobaciones } from "../../../src/visor/comprobaciones.ts";
import { mandaDe } from "../../../src/visor/incendioParte.ts";
import type { Pedido } from "../../../src/visor/protocolo.ts";
import type { EstadoSesion } from "../../../src/visor/sesion.ts";
import { ContextoPaneles, useAlmacenPaneles } from "../armazon/paneles.ts";
import { ContextoVisor } from "../contexto.ts";
import { ModoComprobacion } from "../pantallas/Comprobacion.tsx";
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
  inicial = { esquema: VERSION_ESQUEMA, modelo: edificioMadera(), obra: { incendio: { resistencia: 30, plantas: { P1: 60 } } } };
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
      <ContextoVistas.Provider value={useEstadoVistas("test-madera")}>{children}</ContextoVistas.Provider>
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
  editarProyecto?: (op: Operacion) => void;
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
  reg.editarProyecto = (op) => void edicion.editar(op, "prueba");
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

const incendioDe = (tr: HTMLElement) => within(tr).getAllByRole("cell").at(-2)!.textContent;
const NOMBRE = { cumple: "Llega sola", protegida: "Protegida", "necesita-proteccion": "Proteger", "sin-comprobar": "Sin comprobar" } as const;

describe("MD1 e IN1 · DOM", () => {
  it("la columna del incendio es la del worker y la que no llega sale como «Necesita protección», no como que no cumple", async () => {
    const reg = montar(false, "Pilares");
    await waitFor(() => expect(filasTabla().length).toBeGreaterThan(0), { timeout: 20_000 });
    const pd = reg.pedidos.find((p) => p.tipo === "comprobaciones")!;
    const d = await pedir<DatosComprobaciones>(pd);
    expect(d.partes.some((p) => p.incendio?.estado === "necesita-proteccion")).toBe(true);
    expect(d.partes.some((p) => p.incendio?.estado === "cumple")).toBe(true);
    filasTabla().forEach((tr, i) => {
      const p = d.partes[i]!;
      expect(incendioDe(tr)).toContain(NOMBRE[p.incendio!.estado]);
      expect(incendioDe(tr)).toContain(`R ${p.incendio!.exigida}`);
      expect(within(tr).getAllByRole("cell").at(-1)!.textContent).toBe(!p.cumple ? "No cumple" : p.incendio!.estado === "necesita-proteccion" ? "Necesita protección" : "Cumple");
    });
    expect(screen.getAllByText("Necesitan protección").length).toBeGreaterThan(0);
    // Donde el incendio es lo más justo, manda en la tabla; y en el banco sale delante, con su R, y con las de en frío detrás
    const i = d.partes.findIndex((p) => mandaDe(p).manda?.incendio);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(filasTabla()[i]!.textContent).toContain(`Incendio, R ${d.partes[i]!.incendio!.exigida}: `);
    fireEvent.click(filasTabla()[i]!);
    const fuego = await waitFor(() => {
      const xs = [...document.querySelectorAll<HTMLElement>("tr[data-incendio-fila]")];
      expect(xs.length).toBeGreaterThan(0);
      return xs;
    }, { timeout: 20_000 });
    expect(fuego[0]!.hasAttribute("data-manda")).toBe(true);
    expect(fuego[0]!.textContent).toContain(mandaDe(d.partes[i]!).manda!.comb ?? "");
    reg.desmontar();
  }, 120_000);

  it("la ficha dibuja la sección con lo que queda tras el incendio, y un sistema ensayado la deja protegida sin tocar las comprobaciones", async () => {
    const reg = montar(false, "Pilares");
    await waitFor(() => expect(filasTabla().length).toBeGreaterThan(0), { timeout: 20_000 });
    const fila = () => filasTabla().find((tr) => within(tr).getAllByRole("cell")[0]!.textContent === "S1" && incendioDe(tr)!.includes("R 60"))!;
    const antes = within(fila()).getAllByRole("cell").slice(4, 6).map((c) => c.textContent);
    fireEvent.click(fila());
    await waitFor(() => expect(screen.getAllByRole("img", { name: /tras 60 minutos de incendio quedan/ }).length).toBeGreaterThan(0), { timeout: 20_000 });
    act(() => {
      reg.editarProyecto!({ op: "armado", armado: { ...reg.proyecto.armado, incendio: { S1: { proteccion: { tipo: "ensayo", resistencia: 60 } } } } });
    });
    await waitFor(() => expect(document.querySelector("[data-incendio]")?.getAttribute("data-incendio")).toBe("protegida"), { timeout: 20_000 });
    await waitFor(() => expect(incendioDe(fila())).toContain("Protegida"), { timeout: 20_000 });
    expect(within(fila()).getAllByRole("cell").slice(4, 6).map((c) => c.textContent)).toEqual(antes);
    reg.desmontar();
  }, 120_000);

  it("las viguetas de un forjado, en la pestaña de las vigas: sin pórtico, con su resistencia y la carga compartida", async () => {
    const reg = montar(false, "Vigas");
    const fila = () => filasTabla().find((tr) => within(tr).getAllByRole("cell")[0]!.textContent === "F1");
    await waitFor(() => expect(fila()).toBeTruthy(), { timeout: 20_000 });
    // Todo es de madera: ni proponer armado, ni una pestaña que lo nombre
    expect(document.querySelector("[data-barra-proponer]")).toBeNull();
    expect(screen.queryByRole("tab", { name: /Armado/ })).toBeNull();
    expect(incendioDe(fila()!)).toContain("Proteger");
    fireEvent.click(fila()!);
    fireEvent.click(await waitFor(() => screen.getByRole("button", { name: "Sección, pandeo e incendio" }), { timeout: 20_000 }));
    const casilla = await waitFor(() => screen.getAllByLabelText(/El tablero reparte la carga/)[0] as HTMLInputElement, { timeout: 20_000 });
    expect(reg.pedidos.some((p) => p.tipo === "portico" || p.tipo === "esfuerzos-portico")).toBe(false);
    fireEvent.click(casilla);
    fireEvent.click(screen.getAllByRole("button", { name: "Aplicar" })[0]!);
    await waitFor(() => expect(reg.proyecto.armado?.madera).toEqual({ F1: { cargaCompartida: true } }), { timeout: 20_000 });
    reg.desmontar();
    // Entrando con el forjado elegido en otro espacio, se abre en la pestaña de las vigas
    const otro = montar(false, null, ["F1"]);
    await waitFor(() => expect(within(screen.getByRole("group", { name: "Qué se comprueba" })).getByRole("button", { name: "Vigas" }).getAttribute("aria-pressed")).toBe("true"), { timeout: 5_000 });
    otro.desmontar();
  }, 120_000);

  it("§8.59: probar otra sección enseña sus comprobaciones con los esfuerzos del cálculo, y usarla la escribe sólo en esa viga", async () => {
    const reg = montar(false, "Vigas");
    const fila = () => filasTabla().find((tr) => within(tr).getAllByRole("cell")[0]!.textContent === "P1-X0");
    await waitFor(() => expect(fila()).toBeTruthy(), { timeout: 20_000 });
    fireEvent.click(fila()!);
    fireEvent.click(await waitFor(() => screen.getByRole("button", { name: "Sección, pandeo e incendio" }), { timeout: 20_000 }));
    // Una pieza de madera no se arma: ni la pestaña ni el dibujo hablan de armado
    expect(screen.getByRole("tab", { name: "Pórtico" })).toBeTruthy();
    expect(document.querySelector("[data-banco-armado]")!.textContent).not.toMatch(/no se arma|Proponer armado/);
    fireEvent.click(await waitFor(() => screen.getByRole("button", { name: "Probar otra" }), { timeout: 20_000 }));
    const otra = () => [...document.querySelectorAll<HTMLElement>(".probar-tabla tbody tr")].find((tr) => tr.textContent!.startsWith("140 × 400"));
    await waitFor(() => expect(otra()?.querySelector("td:last-child")!.textContent).toMatch(/^0,\d\d/), { timeout: 20_000 });
    expect(document.querySelector(".probar-tabla tr[data-suya]")!.textContent).toContain("140 × 320 actual");
    fireEvent.click(otra()!);
    expect(document.querySelector("[data-banda-probar]")!.textContent).toContain("Probando 140 × 400");
    expect(document.querySelector(".banco-cabecera")!.textContent).toContain("140 × 400");
    // Nada escrito hasta usarla
    expect(reg.ediciones).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Usar en P1-X0 y recalcular" }));
    const m = reg.proyecto.modelo;
    const nueva = m.vigas!.find((v) => v.id === "P1-X0")!.seccion;
    expect(m.secciones.find((s) => s.id === nueva)).toMatchObject({ forma: "rectangular", b: 0.14, h: 0.4, material: "GL24h" });
    expect(m.vigas!.filter((v) => v.seccion === nueva)).toHaveLength(1);
    expect(reg.ediciones).toHaveLength(1);
    reg.desmontar();
  }, 120_000);
});
