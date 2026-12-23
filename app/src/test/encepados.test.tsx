/**
 * EP3 · DOM: los encepados en la app. En Comprobación, su pestaña (sólo si la obra los lleva), con el
 * micropilote delante, «Todo», el banco con su croquis y su formulario, y el aviso sin el terreno; y la
 * ficha de uno o varios encepados en Modelo.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { useState } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { edificioZapatas } from "../../../validacion/co/modelosZapatas.ts";
import type { ObraProyecto } from "../../../src/agente/obra.ts";
import { idEncepado } from "../../../src/editor/encepados.ts";
import { VERSION_ESQUEMA, type Proyecto } from "../../../src/agente/proyecto.ts";
import { sha256 } from "../../../src/compilador/huella.ts";
import { aplicar, type Operacion } from "../../../src/editor/operaciones.ts";
import { iniciarNucleo } from "../../../src/nucleo/index.ts";
import { Atendedor } from "../../../src/visor/atender.ts";
import type { DatosComprobaciones } from "../../../src/visor/comprobaciones.ts";
import type { Pedido } from "../../../src/visor/protocolo.ts";
import type { EstadoSesion } from "../../../src/visor/sesion.ts";
import { ContextoPaneles, useAlmacenPaneles } from "../armazon/paneles.ts";
import { ContextoVisor } from "../contexto.ts";
import { FichaEncepados } from "../editor/FichaEncepado.tsx";
import { CroquisEncepadoCorrido } from "../editor/CroquisEncepadoCorrido.tsx";
import { FichaEncepadoCorrido } from "../editor/FichaEncepadoCorrido.tsx";
import { medianera } from "../../../validacion/mu/modelosCorrida.ts";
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

const OBRA: ObraProyecto = {
  terreno: { cota: 0, nivelFreatico: 4, capas: [{ espesor: 2, tipo: "granular", rflim: 0, nspt: 12, E: 10000 }, { espesor: 20, tipo: "cohesivo", rflim: 0.12, nspt: 20, su: 120, E: 25000 }] },
  micropilotes: { inyeccion: "IU" },
};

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
  const modelo = edificioZapatas();
  inicial = { esquema: VERSION_ESQUEMA, modelo, obra: OBRA, armado: { encepados: { P1: {}, P5: {} } } };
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
      <ContextoVistas.Provider value={useEstadoVistas("test-comprobacion-encepados")}>{children}</ContextoVistas.Provider>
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

const barra = () => within(screen.getByRole("group", { name: "Qué se comprueba" }));

describe("EP3 · DOM: Comprobación", () => {
  it("tipoDeElegido: un encepado («P1/E»), la suya", () => {
    expect(tipoDeElegido("P1/E", { pilares: [{ id: "P1" }] })).toBe("encepados");
    expect(tipoDeElegido("P1", { pilares: [{ id: "P1" }] })).toBe("pilares");
  });

  it("sin encepados no hay pestaña", () => {
    const { armado: _a, ...sin } = inicial;
    const reg = montar(false, null, undefined, sin);
    expect(barra().queryByRole("button", { name: "Encepados" })).toBeNull();
    reg.desmontar();
  });

  it("«Todo» propone el micropilote y los encepados; la tabla es la del worker, y el banco los dibuja y los cambia", async () => {
    const reg = montar(false, "Encepados");
    await waitFor(() => expect(filasTabla().length).toBe(3), { timeout: 60_000 });
    expect(filasTabla().map((f) => celdas(f)[0])).toEqual(["Micropilote", "P1", "P5"]);
    fireEvent.click(screen.getByRole("button", { name: "Todo" }));
    await waitFor(() => expect(reg.ediciones.length).toBe(1), { timeout: 60_000 });
    const a = reg.proyecto.armado!;
    expect(a.micropilote).toMatchObject({ longitud: expect.any(Number) });
    const con = await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de: "encepados", armado: a });
    await waitFor(() => expect(filasTabla().map((f) => celdas(f)[3])).toEqual(con.partes.map((p) => p.texto)), { timeout: 60_000 });
    expect(filasTabla().map((f) => celdas(f)[4])).toEqual(con.partes.map((p) => fmt(p.aprovechamiento!, 2)));
    // Elegido en la planta por su encepado: su banco, con tantos micropilotes como lleva
    reg.elegir!([idEncepado("P5")]);
    await waitFor(() => expect(document.querySelectorAll('[data-banco-armado] [data-croquis-armado="encepado"] [data-micropilote]')).toHaveLength(a.encepados!.P5!.n!), { timeout: 60_000 });
    const canto = screen.getByLabelText("Canto: h (m)") as HTMLInputElement;
    fireEvent.change(canto, { target: { value: "1,1" } });
    fireEvent.blur(canto);
    await waitFor(() => expect(reg.proyecto.armado!.encepados!.P5).toEqual({ ...a.encepados!.P5, h: 1.1, fijas: ["h"] }));
    expect(reg.proyecto.armado!.encepados!.P1).toEqual(a.encepados!.P1);
    // El micropilote de la obra: el terreno con sus capas, y su longitud
    fireEvent.click(document.querySelector('[data-clave="Micropilote"]')!);
    await waitFor(() => expect(document.querySelectorAll('[data-banco-armado] [data-croquis-armado="micropilote"] [data-capa]')).toHaveLength(2), { timeout: 60_000 });
    expect((screen.getByLabelText("Longitud: bajo el encepado (m)") as HTMLInputElement).value).toBe(String(a.micropilote!.longitud).replace(".", ","));
    reg.desmontar();
  }, 120_000);

  it("sin el terreno, lo dice con el acceso a Datos de la obra, y no propone nada solo", async () => {
    const reg = montar(true, "Encepados", undefined, { ...inicial, obra: {} });
    await waitFor(() => expect(document.querySelector("[data-sin-terreno]")).toBeTruthy(), { timeout: 60_000 });
    expect(within(document.querySelector("[data-sin-terreno]")!).getByRole("button", { name: "Datos de la obra" })).toBeTruthy();
    expect(document.querySelector("[data-tabla-comprobacion]")!.textContent).not.toMatch(/obra\.|armado\.|fem /);
    expect(reg.pedidos.filter((p) => p.tipo === "armar").every((p) => p.tipo === "armar" && !p.tipos.includes("encepados"))).toBe(true);
    reg.desmontar();
  }, 60_000);
});

describe("EP3 · DOM: la ficha en Modelo", () => {
  const ficha = (encepados: NonNullable<Proyecto["armado"]>["encepados"]) => {
    const proyecto: Proyecto = { ...inicial, armado: { encepados } } as Proyecto;
    const ids = Object.keys(encepados!).map(idEncepado);
    const editar = vi.fn((_o: Operacion, _e: string) => ({ ok: true as const }));
    render(
      <ContextoVisor.Provider value={{ proyecto: { edicion: { proyecto, editar } }, elegidos: ids, setElegidos: vi.fn() } as never}>
        <FichaEncepados ids={ids} />
      </ContextoVisor.Provider>,
    );
    return (i: number) => (editar.mock.calls[i]![0] as { armado: NonNullable<Proyecto["armado"]> | null }).armado?.encepados;
  };

  it("uno: cuántos micropilotes y su canto quedan fijados, y se dibuja", () => {
    const de = ficha({ P1: { n: 3, separacion: 0.75, h: 0.8 } });
    expect(document.querySelectorAll('[data-croquis-armado="encepado"] [data-micropilote]')).toHaveLength(3);
    fireEvent.click(screen.getByRole("radio", { name: "4" }));
    expect(de(0)).toEqual({ P1: { n: 4, separacion: 0.75, h: 0.8, fijas: ["n"] } });
    const canto = screen.getByLabelText("Canto") as HTMLInputElement;
    fireEvent.change(canto, { target: { value: "1" } });
    fireEvent.blur(canto);
    expect(de(1)).toEqual({ P1: { n: 3, separacion: 0.75, h: 1, fijas: ["h"] } });
  });

  it("varios: lo distinto sale «varios» y lo escrito va a todos", () => {
    const de = ficha({ P1: { n: 3, h: 0.8 }, P5: { n: 4, h: 0.8 } });
    expect(screen.getAllByRole("radio").filter((r) => r.getAttribute("aria-checked") === "true").map((r) => r.textContent)).toEqual(["0°"]);
    expect((screen.getByLabelText("Canto") as HTMLInputElement).value).toBe("0,8");
    fireEvent.click(screen.getByRole("radio", { name: "90°" }));
    expect(de(0)).toMatchObject({ P1: { n: 3, giro: 90 }, P5: { n: 4, giro: 90 } });
  });
});

describe("EP4 · DOM: el encepado corrido de un muro", () => {
  const E = { filas: "tresbolillo", separacion: 1.6, entreFilas: 0.6, h: 0.6, inferior: { diametro: 16, n: 5 }, superior: { diametro: 16, n: 5 }, transversal: { diametro: 12, n: 4 }, cercos: { diametro: 10, separacion: 200, ramas: 4 }, caras: { diametro: 10, separacion: 150 } } as const;

  it("la pestaña y la fila son las de los encepados", () => {
    expect(tipoDeElegido("M1/EC", { muros: [{ id: "M1" }] })).toBe("encepados");
    expect(tipoDeElegido("M1", { muros: [{ id: "M1" }] })).toBe("muros");
  });

  it("la ficha en Modelo: se dibuja con sus micropilotes, y lo escrito va al proyecto y queda fijado", () => {
    const modelo = medianera();
    const proyecto = { esquema: VERSION_ESQUEMA, modelo, obra: OBRA, armado: { encepadosCorridos: { M: E } } } as unknown as Proyecto;
    const editar = vi.fn((_o: Operacion, _e: string) => ({ ok: true as const }));
    render(
      <ContextoVisor.Provider value={{ proyecto: { edicion: { proyecto, editar } }, elegidos: ["M/EC"], setElegidos: vi.fn() } as never}>
        <FichaEncepadoCorrido id="M/EC" />
      </ContextoVisor.Provider>,
    );
    const de = (i: number) => (editar.mock.calls[i]![0] as { armado: NonNullable<Proyecto["armado"]> }).armado.encepadosCorridos!.M;
    const n = document.querySelectorAll('[data-croquis-armado="encepadoCorrido"] [data-micropilote]').length;
    expect(n).toBeGreaterThan(4);
    expect(screen.getByText(`${n} en total`)).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Izquierda" }));
    expect(de(0)).toMatchObject({ lindero: "izquierda" });
    fireEvent.click(screen.getByRole("radio", { name: "Solera" }));
    expect(de(1)).toMatchObject({ solera: true });
    fireEvent.click(screen.getByRole("radio", { name: "Dos filas" }));
    expect(de(2)).toMatchObject({ filas: 2, fijas: ["filas"] });
    fireEvent.click(screen.getByRole("button", { name: /Quitar/ }));
    expect((editar.mock.calls[3]![0] as { armado: unknown }).armado).toBeNull();
  });

  it("el croquis: los micropilotes con lo que cargan, y la sección con sus barras", () => {
    const g = { tipo: "encepadoCorrido", puntos: [[0, 0], [4, 0]], espesor: 0.3, puertas: [[1.5, 2.5]], anillos: [[[-0.6, -0.6], [4.6, -0.6], [4.6, 0.6], [-0.6, 0.6]]], micropilotes: [0, 2, 4].map((x) => ({ punto: [x, 0], s: x, maxima: 100 + x, minima: 20 })), perforacion: 180, resiste: { compresion: 300, traccion: 100 } } as never;
    const { container, rerender } = render(<CroquisEncepadoCorrido g={g} armado={E as never} recubrimiento={50} activo={null} />);
    expect([...container.querySelectorAll("[data-micropilote] text")].map((t) => t.textContent)).toEqual(["100", "102", "104"]);
    expect(container.querySelectorAll('circle[data-grupo="inferior"]')).toHaveLength(5);
    expect(container.textContent).toContain("A través: 4Ø12");
    rerender(<CroquisEncepadoCorrido g={g} armado={{}} recubrimiento={50} activo={null} />);
    expect(container.textContent).toMatch(/Sin medidas/);
  });
});
