/**
 * CO6 · DOM (`docs/fem3d/comprobaciones.md` §8.10 y §8.14): el espacio Comprobación. La tabla es la del
 * pedido `comprobaciones` del worker (lo de comprobar del agente); «Proponer» pide `armar` y escribe
 * el armado en el proyecto con la operación `armado` (y, al entrar, lo que falta se propone solo, una
 * vez por cálculo); un clic abre la ficha con las filas del módulo y un doble clic, el banco de armado;
 * y cambiar el armado en el banco vuelve a comprobar esa pieza, sin recalcular.
 */
import { barrasDe } from "../../../src/comprobaciones/armado.ts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { useState } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";
import { edificioObjetivoLosas } from "../../../validacion/c2/modelos.ts";
import { VERSION_ESQUEMA, type Proyecto } from "../../../src/agente/proyecto.ts";
import type { AccionCaso, ModeloFisico } from "../../../src/compilador/fisico.ts";
import { sha256 } from "../../../src/compilador/huella.ts";
import { aplicar, type Operacion } from "../../../src/editor/operaciones.ts";
import { iniciarNucleo } from "../../../src/nucleo/index.ts";
import { Atendedor } from "../../../src/visor/atender.ts";
import type { DatosComprobaciones, DatosPortico, FichaComprobacion } from "../../../src/visor/comprobaciones.ts";
import { paradasDe } from "../../../src/visor/recorrido.ts";
import { despiecePortico } from "../../../src/comprobaciones/despieceVigas.ts";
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
const ACCIONES: Record<string, AccionCaso> = {
  G: { tipo: "G" },
  Q: { tipo: "Q", psi: "uso-A" },
  Vx: { tipo: "W", psi: "viento", direccion: "X", signo: 1, familia: "viento" },
  Vy: { tipo: "W", psi: "viento", direccion: "Y", signo: 1, familia: "viento" },
};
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
  const f = edificioObjetivoLosas(2, 2, 2);
  const modelo: ModeloFisico = { ...f, casos: f.casos.map((c) => ({ ...c, accion: ACCIONES[c.id]! })) };
  inicial = { esquema: VERSION_ESQUEMA, modelo };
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
      <ContextoVistas.Provider value={useEstadoVistas("test-comprobacion")}>{children}</ContextoVistas.Provider>
    </ContextoPaneles.Provider>
  );
}

/** El proyecto abierto: el mismo entre montajes; otro objeto es volver a abrirlo. */
const abierto = { fuente: { tipo: "texto", nombre: "obra.json" } };

interface Registro {
  /** §8.14: que el programa proponga solo lo que falta (en las pruebas de lo demás, no). */
  automatico: boolean;
  /** §8.66: se entra desde «Volver a armar toda la obra…» del menú «Calculado». */
  rearmar?: boolean;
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
  const [rearmar, setRearmar] = useState(!!reg.rearmar);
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
        {/* Como la app: con otro modelo que el calculado, lo que se ve en su lugar */}
        <ModoComprobacion automatico={reg.automatico} rearmar={rearmar} onRearmar={() => setRearmar(false)} espera={JSON.stringify(p.modelo.pilares) !== JSON.stringify(inicial.modelo.pilares) ? <p data-espera>Los resultados eran de otra versión</p> : null} />
      </div>
    </ContextoVisor.Provider>
  );
}

/** `pestana`: la que se pulsa al entrar (por defecto, Pilares; null, ninguna: se elige cualquier pieza). */
function montar(automatico = false, pestana: string | null = "Pilares", entrada?: string[], proyecto: Proyecto = inicial, rearmar = false): Registro & { desmontar: () => void } {
  const reg: Registro & { desmontar: () => void } = { automatico, pedidos: [], ediciones: [], elegidos: [], proyecto, rearmar, desmontar() {}, ...(entrada ? { entrada } : {}) };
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

describe("Comprobación sin pestaña", () => {
  const pulsada = (nombre: string) => within(screen.getByRole("group", { name: "Qué se comprueba" })).getByRole("button", { name: nombre }).getAttribute("aria-pressed");

  it("tipoDeElegido: pilar, viga, losa (y sus refuerzos), la unión de un pilar con una losa; lo demás, ninguno", () => {
    const m = { pilares: [{ id: "P1" }], vigas: [{ id: "V1" }], losas: [{ id: "L1" }] };
    expect(tipoDeElegido("P1", m)).toBe("pilares");
    expect(tipoDeElegido("V1", m)).toBe("vigas");
    expect(tipoDeElegido("L1", m)).toBe("losas");
    expect(tipoDeElegido("L1/R3", m)).toBe("losas");
    expect(tipoDeElegido("P1/N2", m)).toBe("punzonamiento");
    expect(tipoDeElegido("M1", m)).toBeNull();
    expect(tipoDeElegido(undefined, m)).toBeNull();
  });

  it("por defecto ninguna pestaña; elegir una pieza lleva a la suya, y otro clic en ella la suelta (y lo elegido)", async () => {
    const reg = montar(false, null);
    for (const t of ["Pilares", "Vigas", "Losas", "Punzonamiento"]) expect(pulsada(t)).toBe("false");
    expect(document.querySelector("[data-comprobacion-libre]")).not.toBeNull();
    expect(document.querySelector("[data-tabla-comprobacion]")).toBeNull();
    const viga = inicial.modelo.vigas![0]!.id;
    reg.elegir!([viga]);
    await waitFor(() => expect(pulsada("Vigas")).toBe("true"));
    await waitFor(() => expect(document.querySelector("[data-tabla-comprobacion] th")!.textContent).toBe("Viga"), { timeout: 60_000 });
    // Su comprobación, abierta en el banco de armado
    await waitFor(() => expect(reg.pedidos.some((x) => x.tipo === "comprobacion" && x.de === "vigas" && x.clave.startsWith(`${viga}`))).toBe(true), { timeout: 60_000 });
    fireEvent.click(within(screen.getByRole("group", { name: "Qué se comprueba" })).getByRole("button", { name: "Vigas" }));
    expect(pulsada("Vigas")).toBe("false");
    expect(reg.elegidos.at(-1)).toEqual([]);
    expect(document.querySelector("[data-comprobacion-libre]")).not.toBeNull();
    reg.desmontar();
  }, 120_000);

  it("se entra con lo elegido en otro espacio: en su pestaña y con su comprobación", async () => {
    const pilar = inicial.modelo.pilares![0]!.id;
    const reg = montar(false, null, [pilar]);
    expect(pulsada("Pilares")).toBe("true");
    await waitFor(() => expect(reg.pedidos.some((x) => x.tipo === "comprobacion" && x.de === "pilares" && x.clave.startsWith(`${pilar}`))).toBe(true), { timeout: 60_000 });
    reg.desmontar();
  }, 120_000);
});

describe("CO6 · DOM: Comprobación", () => {
  it("§8.14: al entrar, lo que no tiene armado se propone solo en toda la obra (un paso de deshacer), una vez por cálculo", async () => {
    const reg = montar(true);
    await waitFor(() => expect(reg.ediciones.length).toBe(1), { timeout: 180_000 });
    expect(reg.pedidos.filter((p) => p.tipo === "armar").map((p) => p.tipo === "armar" && [p.tipos.join(), p.soloSinArmado])).toEqual([["pilares,vigas,losas,punzonamiento,muros", true]]);
    expect(reg.ediciones[0]!.etiqueta).toBe("Armado propuesto: lo que falta en la obra");
    const a = reg.proyecto.armado!;
    for (const k of ["pilares", "vigas", "forjados"] as const) expect(Object.keys(a[k] ?? {}).length, k).toBeGreaterThan(0);
    await waitFor(() => expect(document.querySelector("[data-propuesta]")!.textContent).toContain("Armado propuesto por el programa"));
    await waitFor(() => expect(filasTabla().every((tr) => celdas(tr).at(-1) !== "Sin armado")).toBe(true), { timeout: 60_000 });
    // Otra vez en el espacio con el mismo cálculo y sin armado (deshecho): no vuelve a proponerlo solo
    reg.desmontar();
    const otra = montar(true);
    await waitFor(() => expect(filasTabla().length).toBeGreaterThan(0));
    expect(filasTabla().every((tr) => celdas(tr).at(-1) === "Sin armado")).toBe(true);
    await new Promise((r) => setTimeout(r, 300));
    expect(otra.pedidos.some((p) => p.tipo === "armar")).toBe(false);
    expect(otra.ediciones.length).toBe(0);
    // Sin sitio donde guardarse (un ejemplo), abrirlo otra vez lo deja como estaba, así que se vuelve a proponer
    otra.desmontar();
    abierto.fuente = { ...abierto.fuente };
    const reabierto = montar(true);
    await waitFor(() => expect(reabierto.ediciones.length).toBe(1), { timeout: 180_000 });
  }, 240_000);

  it("§8.65: «Proponer», en la barra: vuelve a proponer todo el tipo desde la pestaña «Armado» y enseña la tabla", async () => {
    const reg = montar();
    await waitFor(() => expect(filasTabla().length).toBeGreaterThan(0));
    fireEvent.click(screen.getByRole("tab", { name: /^Armado/ }));
    await waitFor(() => expect(document.querySelector("[data-tabla-comprobacion]")).toBeNull());
    const abrir = () => fireEvent.click(screen.getByRole("button", { name: "Proponer armado" }));
    abrir();
    fireEvent.click(screen.getByRole("menuitem", { name: "Todos los pilares…" }));
    await waitFor(() => expect(reg.ediciones.length).toBe(1), { timeout: 60_000 });
    expect(reg.pedidos.some((p) => p.tipo === "armar" && p.tipos.join() === "pilares" && !p.soloSinArmado && !p.ids)).toBe(true);
    // Lo propuesto se lee encima de la tabla
    await waitFor(() => expect(document.querySelector("[data-propuesta]")!.textContent).toContain("con propuesta"));
    expect(filasTabla().length).toBeGreaterThan(0);
    // Con todo ya armado, pregunta antes de sustituir
    await waitFor(() => expect((screen.getByRole("button", { name: "Proponer armado" }) as HTMLButtonElement).disabled).toBe(false));
    await waitFor(() => expect(filasTabla().every((tr) => celdas(tr).at(-1) !== "Sin armado")).toBe(true), { timeout: 60_000 });
    abrir();
    fireEvent.click(screen.getByRole("menuitem", { name: "Todos los pilares…" }));
    await waitFor(() => expect(document.querySelector("[data-sustituir]")).not.toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(reg.ediciones.length).toBe(1);
  }, 240_000);

  it("§8.66: «Volver a armar toda la obra», desde el menú del cálculo: pregunta, no compite con la propuesta sola y rehace todos los tipos", async () => {
    abierto.fuente = { ...abierto.fuente };
    const reg = montar(true, null, undefined, inicial, true);
    await waitFor(() => expect(document.querySelector("[data-sustituir-obra]")).not.toBeNull());
    // Con la pregunta abierta, el programa no propone lo que falta por su cuenta
    await new Promise((r) => setTimeout(r, 1500));
    expect(reg.pedidos.some((p) => p.tipo === "armar")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Volver a armar" }));
    await waitFor(() => expect(reg.ediciones.length).toBe(1), { timeout: 180_000 });
    expect(document.querySelector("[data-sustituir-obra]")).toBeNull();
    expect(reg.ediciones[0]!.etiqueta).toBe("Armado propuesto: toda la obra");
    const armar = reg.pedidos.filter((p) => p.tipo === "armar");
    expect(armar.map((p) => p.tipo === "armar" && [p.tipos.join(), !!p.soloSinArmado, p.ids])).toEqual([["pilares,vigas,losas,punzonamiento,muros", false, undefined]]);
    await new Promise((r) => setTimeout(r, 500));
    expect(reg.ediciones.length).toBe(1);
  }, 240_000);

  it("sin armado nada cumple; «Todo» propone y escribe el armado, y la tabla es la del worker con él", async () => {
    const reg = montar();
    const sin = await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de: "pilares" });
    await waitFor(() => expect(filasTabla().length).toBe(sin.partes.length));
    expect(filasTabla().every((tr) => celdas(tr).at(-1) === "Sin armado")).toBe(true);
    expect(document.querySelector("[data-resumen-comprobacion]")!.textContent).toContain(`0 de ${sin.partes.length} tramos cumplen`);

    fireEvent.click(screen.getByRole("button", { name: "Todo" }));
    await waitFor(() => expect(reg.ediciones.length).toBe(1), { timeout: 60_000 });
    expect(reg.pedidos.some((p) => p.tipo === "armar" && p.tipos.join() === "pilares" && !p.soloSinArmado)).toBe(true);
    expect(reg.ediciones[0]!.op.op).toBe("armado");
    const armado = reg.proyecto.armado!;
    expect(Object.keys(armado.pilares ?? {}).length).toBeGreaterThan(0);
    expect(armado.vigas).toBeUndefined();
    // La tabla, la del worker con el armado del proyecto
    const con = await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de: "pilares", armado: { pilares: armado.pilares! } });
    await waitFor(() => expect(celdas(filasTabla()[0]!)[3]).toBe(con.partes[0]!.texto));
    filasTabla().forEach((tr, i) => {
      const c = celdas(tr);
      const p = con.partes[i]!;
      expect(c[0]).toBe(p.pieza);
      expect(c[3]).toBe(p.texto);
      expect(c[4]).toBe(p.aprovechamiento === null ? "—" : fmt(p.aprovechamiento, 2));
      expect(c.at(-1)).toBe(p.cumple ? "Cumple" : "No cumple");
    });
    expect(con.partes.every((p) => p.cumple)).toBe(true);
    expect(document.querySelector("[data-propuesta]")!.textContent).toContain(`${con.partes.length} de ${con.partes.length} con propuesta`);

    // CO6-b: con armado ya escrito, «Todo» pregunta; «Cancelar» no toca nada y «Sustituir» propone
    fireEvent.click(screen.getByRole("button", { name: "Todo" }));
    const aviso = await waitFor(() => document.querySelector("[data-sustituir]")!);
    expect(aviso.textContent).toContain(`${con.partes.length} de ${con.partes.length} tramos ya tienen armado`);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(document.querySelector("[data-sustituir]")).toBeNull();
    expect(reg.ediciones.length).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Todo" }));
    await waitFor(() => document.querySelector("[data-sustituir]")!);
    fireEvent.click(screen.getByRole("button", { name: "Sustituir" }));
    await waitFor(() => expect(reg.ediciones.length).toBe(2), { timeout: 60_000 });
    expect(reg.pedidos.filter((p) => p.tipo === "armar" && !p.soloSinArmado).length).toBe(2);
    // «Sólo lo que falta» desde la pregunta: con todo armado, no cambia nada
    fireEvent.click(screen.getByRole("button", { name: "Todo" }));
    await waitFor(() => document.querySelector("[data-sustituir]")!);
    fireEvent.click(screen.getByRole("button", { name: "Sólo lo que falta" }));
    await waitFor(() => expect(reg.ediciones.length).toBe(3), { timeout: 60_000 });
    expect(reg.proyecto.armado!.pilares).toEqual(armado.pilares);
    expect(document.querySelector("[data-propuesta]")!.textContent).toContain(`0 de ${con.partes.length} con propuesta, ${con.partes.length} con el suyo`);
  }, 120_000);

  it("un clic abre la ficha con las filas del módulo y elige la pieza; cambiar el armado vuelve a comprobar sólo esa pieza; «Quitar» lo deja sin armado", async () => {
    const reg = montar();
    await waitFor(() => expect(filasTabla().length).toBeGreaterThan(0));
    fireEvent.click(screen.getByRole("button", { name: "Lo que falta" }));
    await waitFor(() => expect(reg.ediciones.length).toBe(1), { timeout: 60_000 });
    const armado = () => ({ pilares: reg.proyecto.armado!.pilares! });
    await waitFor(() => expect(celdas(filasTabla()[0]!).at(-1)).toBe("Cumple"));
    const fila = filasTabla()[0]!;
    const pieza = celdas(fila)[0]!;
    fireEvent.click(fila);
    expect(reg.elegidos.at(-1)).toEqual([pieza]);
    // Un clic elige (la tabla sigue a la vista); el doble clic abre abajo el banco de armado
    expect(document.querySelector("[data-banco-armado]")).toBeNull();
    fireEvent.doubleClick(fila);
    await waitFor(() => expect(document.querySelector('[data-banco-armado][data-tipo="pilares"]')).toBeTruthy(), { timeout: 60_000 });
    // §8.14 y CO1-f: junto a la sección, el tramo en alzado con sus zonas de cercos y las envolventes de N, My y Mz
    const zonasDibujadas = [...document.querySelectorAll("[data-alzado-pilar] [data-zona-pilar]")].map((x) => x.getAttribute("data-zona-pilar"));
    expect(zonasDibujadas.length).toBeGreaterThanOrEqual(2);
    expect(zonasDibujadas[0]).toBe("pie");
    expect(zonasDibujadas.at(-1)).toBe("cabeza");
    await waitFor(() => expect([...document.querySelectorAll("[data-esfuerzo-pilar]")].map((x) => x.getAttribute("data-esfuerzo-pilar"))).toEqual(["N", "My", "Mz"]), { timeout: 60_000 });
    expect(reg.pedidos.some((p) => p.tipo === "esfuerzos-pilar" && p.pilar === pieza)).toBe(true);
    // Los cercos de los extremos, en su grupo del formulario (vacío: los del centro)
    expect(screen.getByLabelText("Cercos junto al pie: cada (mm)")).toBeTruthy();
    expect(screen.getByLabelText("Cercos junto a la cabeza: Ø")).toBeTruthy();
    const pestana = (nombre: RegExp) => fireEvent.click(screen.getByRole("tab", { name: nombre }));
    const tabla = await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de: "pilares", armado: armado() });
    const ficha = await pedir<FichaComprobacion>({ tipo: "comprobacion", de: "pilares", clave: tabla.partes[0]!.clave, armado: armado() });
    await waitFor(() => expect(within(document.querySelector("[data-filas-modulo][data-ancha]")!).getAllByRole("row").length).toBe(ficha.filas.length + 1));
    // UI2-29: en Propiedades, sólo la que manda y las que no cumplen (todas, en el banco)
    const resumen = document.querySelector("[data-filas-modulo][data-resumen]");
    const enResumen = ficha.filas.filter((f) => ficha.manda?.id === f.id || (!f.informativa && f.estado !== "ok")).length;
    expect(resumen ? within(resumen as HTMLElement).getAllByRole("row").length - 1 : 0).toBe(Math.min(6, enResumen));
    expect(document.querySelector("[data-estado-ficha]")!.textContent).toBe("Cumple");
    // En el banco, las comprobaciones a lo ancho (dónde y con qué combinación) y los esfuerzos del tramo con la combinación de cada pésimo
    const ancha = document.querySelector("[data-banco-armado] [data-filas-modulo][data-ancha]")!;
    expect(within(ancha as HTMLElement).getAllByRole("columnheader").map((x) => x.textContent)).toEqual(["Comprobación", "Valor", "Límite", "Dónde", "Combinación", "Aprov."]);
    // JU1: un clic en la que manda la despliega debajo, con lo solicitado por hipótesis; otro la pliega
    const abrir = ancha.querySelector<HTMLButtonElement>("tr[data-manda] .ju-abrir")!;
    fireEvent.click(abrir);
    expect(abrir.getAttribute("aria-expanded")).toBe("true");
    await waitFor(() => expect(ancha.querySelectorAll("[data-desglose] tbody tr").length).toBeGreaterThan(0), { timeout: 60_000 });
    fireEvent.click(abrir);
    expect(ancha.querySelector("[data-justificacion]")).toBeNull();
    // JU6: la hoja en PDF de la pieza, con el armado que se ve
    const bajados: Blob[] = [];
    const [crear, revocar] = [URL.createObjectURL, URL.revokeObjectURL];
    URL.createObjectURL = (b) => (bajados.push(b as Blob), "blob:hoja");
    URL.revokeObjectURL = () => {};
    fireEvent.click(document.querySelector("[data-hoja-pdf]")!);
    fireEvent.click(screen.getByRole("menuitem", { name: "Con las que mandan" }));
    await waitFor(() => expect(bajados).toHaveLength(1), { timeout: 60_000 });
    expect(bajados[0]!.type).toBe("application/pdf");
    expect(reg.pedidos.find((p) => p.tipo === "hojas")).toMatchObject({ de: "pilares", claves: [tabla.partes[0]!.clave], alcance: "mandan", armado: armado() });
    [URL.createObjectURL, URL.revokeObjectURL] = [crear, revocar];
    await waitFor(() => expect(document.querySelectorAll("[data-ternas-tramo] tbody tr").length).toBe(8), { timeout: 60_000 });
    expect(document.querySelector('[data-ternas-tramo] [data-terna="cabeza N-"]')!.textContent).toMatch(/ELU/);
    // §8.11: el croquis de la sección, con las barras del armado, que sigue a lo que se escribe; §8.55: se guarda solo y queda fijado
    const planta = tabla.partes[0]!.clave.split("/")[1]!;
    const suyoAhora = () => reg.proyecto.armado!.pilares![pieza]![planta]!;
    const dibujadas = () => document.querySelectorAll(`[data-banco-armado] [data-croquis-armado="pilar"] .ca-barra`).length;
    const suyo = ficha.armado.tipo === "pilares" ? ficha.armado.armado! : undefined;
    expect(dibujadas()).toBe(barrasDe(suyo!));
    const porCara = screen.getByLabelText("Intermedias en cada cara h: por cara") as HTMLInputElement;
    const diametroCara = screen.getByLabelText("Intermedias en cada cara h: Ø") as HTMLSelectElement;
    fireEvent.change(porCara, { target: { value: "3" } });
    fireEvent.change(diametroCara, { target: { value: "12" } });
    const conCara = barrasDe({ ...suyo!, caraH: { n: 3, diametro: 12 } });
    await waitFor(() => expect(dibujadas()).toBe(conCara));
    fireEvent.blur(porCara);
    // Escrito y con su candado; soltarlo es otro cambio, y no toca las barras
    expect(suyoAhora()).toMatchObject({ caraH: { n: 3, diametro: 12 }, fijas: ["caraH"] });
    fireEvent.click(screen.getByRole("button", { name: "Intermedias en cada cara h: fijada por usted" }));
    expect(suyoAhora()).toMatchObject({ caraH: { n: 3, diametro: 12 } });
    expect(suyoAhora().fijas).toBeUndefined();
    // Los cercos, a 400 mm: deja de cumplir
    const sep = screen.getByLabelText("Cercos: cada (mm)") as HTMLInputElement;
    expect(sep.value).toBe(String(ficha.armado.tipo === "pilares" ? ficha.armado.armado!.cercos.separacion : ""));
    const antes = reg.pedidos.length;
    const previas = reg.ediciones.length;
    fireEvent.change(sep, { target: { value: "400" } });
    // Al salir del campo se guarda (y, si no se sale, al dejar de teclear)
    fireEvent.blur(sep);
    expect(reg.ediciones.length).toBe(previas + 1);
    expect(suyoAhora().fijas).toEqual(["cercos"]);
    expect(document.querySelector("[data-fijadas]")!.textContent).toContain("1 armadura fijada");
    expect(reg.proyecto.armado!.pilares![pieza]![planta!]!.cercos.separacion).toBe(400);
    await waitFor(() => expect(document.querySelector("[data-estado-ficha]")!.textContent).toBe("No cumple"));
    pestana(/^Comprobaciones/);
    await waitFor(() => expect(celdas(filasTabla()[0]!).at(-1)).toBe("No cumple"));
    // «Editar el armado», en Propiedades, vuelve al banco
    fireEvent.click(screen.getByRole("button", { name: "Editar el armado" }));
    await waitFor(() => expect(document.querySelector("[data-banco-armado]")).toBeTruthy());
    // Sin recalcular: las comprobaciones y la planta por colores (CO6-d), con el armado nuevo
    const tras = reg.pedidos.slice(antes);
    expect(tras.every((p) => ["comprobaciones", "nudos", "comprobacion", "escena", "elegir", "esfuerzos-pilar"].includes(p.tipo)), tras.map((p) => p.tipo).join()).toBe(true);
    expect(tras.some((p) => p.tipo === "escena" && p.vista.vista === "comprobacion" && p.vista.armado?.pilares?.[pieza]?.[planta!]?.cercos.separacion === 400)).toBe(true);
    const otra = await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de: "pilares", armado: armado() });
    expect(otra.comprobadas).toBe(0);
    expect(otra.partes.filter((p) => !p.cumple).every((p) => p.pieza === pieza)).toBe(true);
    // Un dato que no vale no se escribe, y se dice
    const finales = reg.ediciones.length;
    fireEvent.change(screen.getByLabelText("Cercos: cada (mm)"), { target: { value: "" } });
    fireEvent.blur(screen.getByLabelText("Cercos: cada (mm)"));
    expect(reg.ediciones.length).toBe(finales);
    expect(screen.getByText(/Falta «cada \(mm\)» en «Cercos»/)).toBeTruthy();
    // Quitar
    fireEvent.click(screen.getByRole("button", { name: "Quitar" }));
    expect(reg.ediciones.length).toBe(finales + 1);
    expect(reg.proyecto.armado!.pilares![pieza]?.[planta!]).toBeUndefined();
    await waitFor(() => expect(document.querySelector("[data-estado-ficha]")!.textContent).toBe("Sin armado"));
  }, 120_000);

  it("las losas y el punzonamiento: «Toda la obra» arma los cuatro tipos y cada pestaña da su tabla", async () => {
    const reg = montar();
    await waitFor(() => expect(filasTabla().length).toBeGreaterThan(0));
    fireEvent.click(screen.getByRole("button", { name: "Toda la obra" }));
    await waitFor(() => expect(reg.ediciones.length).toBe(1), { timeout: 120_000 });
    const a = reg.proyecto.armado!;
    expect(Object.keys(a.pilares ?? {}).length).toBeGreaterThan(0);
    expect(Object.keys(a.vigas ?? {}).length).toBeGreaterThan(0);
    expect(Object.keys(a.forjados ?? {}).length).toBeGreaterThan(0);
    for (const [nombre, de] of [["Vigas", "vigas"], ["Losas", "losas"], ["Punzonamiento", "punzonamiento"]] as const) {
      fireEvent.click(within(screen.getByRole("group", { name: "Qué se comprueba" })).getByRole("button", { name: nombre }));
      const t = await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de, armado: de === "vigas" ? { vigas: a.vigas! } : de === "losas" ? { forjados: a.forjados! } : { forjados: a.forjados!, ...(a.punzonamiento ? { punzonamiento: a.punzonamiento } : {}) } });
      if (!t.partes.length) continue;
      await waitFor(() => {
        expect(filasTabla().length).toBe(t.partes.length);
        expect(celdas(filasTabla()[0]!)[0]).toBe(t.partes[0]!.pieza);
      });
      filasTabla().forEach((tr, i) => expect(celdas(tr).at(-1), `${de} ${t.partes[i]!.clave}`).toBe(t.partes[i]!.origen === "no-aplica" ? "No se comprueba" : t.partes[i]!.cumple ? "Cumple" : t.partes[i]!.origen === "sin-armado" ? "Sin armado" : !t.partes[i]!.fallan && t.partes[i]!.pendientes.length ? "Sin comprobar" : "No cumple"));
    }
    // §8.11: la planta pide el armado dibujado (por defecto), y con «Aprovechamiento», sólo los colores
    expect(reg.pedidos.some((p) => p.tipo === "escena" && p.vista.vista === "comprobacion" && p.vista.dibujo === "armado")).toBe(true);
    // Los refuerzos de una losa, en su ficha: se eligen en la planta y se quitan
    const conRefuerzos = Object.entries(a.forjados ?? {}).find(([, f]) => f.refuerzos?.length);
    expect(conRefuerzos).toBeTruthy();
    const [losa, suyo] = conRefuerzos!;
    fireEvent.click(within(screen.getByRole("group", { name: "Qué se comprueba" })).getByRole("button", { name: "Losas" }));
    await waitFor(() => expect(filasTabla().some((tr) => celdas(tr)[0] === losa)).toBe(true));
    fireEvent.doubleClick(filasTabla().find((tr) => celdas(tr)[0] === losa)!);
    await waitFor(() => expect(document.querySelectorAll('[data-lista-armado="refuerzos"] .elemento-armado').length).toBe(suyo.refuerzos!.length), { timeout: 60_000 });
    expect(document.querySelector('[data-croquis-armado="losa"]')).toBeTruthy();
    // La armadura base, en una tabla: una fila por dirección (nervios y, si los hay, ábacos), con la inferior y la superior en columnas
    expect(document.querySelectorAll("[data-base-losa] tbody tr").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByLabelText(/X inferior: Ø$/)).toBeTruthy();
    const primero = document.querySelector('[data-lista-armado="refuerzos"] .elemento-armado') as HTMLElement;
    fireEvent.click(within(primero).getAllByRole("button")[0]!);
    expect(reg.elegidos.at(-1)).toEqual([`${losa}/R1`]);
    await waitFor(() => expect(document.querySelector('[data-lista-armado="refuerzos"] .elemento-armado[data-on]')).toBeTruthy());
    const antes = reg.ediciones.length;
    fireEvent.click(within(document.querySelector('[data-lista-armado="refuerzos"] .elemento-armado') as HTMLElement).getByRole("button", { name: /^Quitar: R1 / }));
    expect(reg.ediciones.length).toBe(antes + 1);
    expect(reg.proyecto.armado!.forjados![losa]!.refuerzos?.length ?? 0).toBe(suyo.refuerzos!.length - 1);
    // Los de detrás cambian de número: tras quitar uno, lo elegido es la losa
    expect(reg.elegidos.at(-1)).toEqual([losa]);
    // §8.12: con uno elegido, Supr lo quita (un paso de deshacer)
    const quedan = reg.proyecto.armado!.forjados![losa]!.refuerzos?.length ?? 0;
    if (quedan) {
      await waitFor(() => expect(document.querySelectorAll('[data-lista-armado="refuerzos"] .elemento-armado').length).toBe(quedan), { timeout: 60_000 });
      fireEvent.click(within(document.querySelector('[data-lista-armado="refuerzos"] .elemento-armado') as HTMLElement).getAllByRole("button")[0]!);
      expect(reg.elegidos.at(-1)).toEqual([`${losa}/R1`]);
      const n = reg.ediciones.length;
      fireEvent.keyDown(window, { key: "Delete" });
      expect(reg.ediciones.length).toBe(n + 1);
      expect(reg.proyecto.armado!.forjados![losa]!.refuerzos?.length ?? 0).toBe(quedan - 1);
      expect(reg.elegidos.at(-1)).toEqual([losa]);
    }
    // «Añadir» pone la herramienta (lo dice sobre la planta) y Esc la suelta
    const anadir = screen.getByRole("combobox", { name: "Añadir a una losa" }) as HTMLSelectElement;
    fireEvent.change(anadir, { target: { value: "x-sup" } });
    await waitFor(() => expect(anadir.value).toBe("x-sup"));
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(anadir.value).toBe(""));
    // Lo que se ve: todo, una cara o los cercos
    fireEvent.click(within(screen.getByRole("group", { name: "Se ve" })).getByRole("button", { name: "Cercos" }));
    await waitFor(() => expect(reg.pedidos.some((p) => p.tipo === "escena" && p.vista.vista === "comprobacion" && p.vista.cara === "cercos")).toBe(true));
  }, 240_000);

  it("§8.13: con una viga elegida, su banco de armado dibuja el despiece de su pórtico: el de `despiecePortico` con el armado del proyecto; sigue a lo que se escribe y un clic en otro vano lo elige", async () => {
    const reg = montar();
    await waitFor(() => expect(filasTabla().length).toBeGreaterThan(0));
    fireEvent.click(within(screen.getByRole("group", { name: "Qué se comprueba" })).getByRole("button", { name: "Vigas" }));
    await waitFor(() => expect(document.querySelector("[data-tabla-comprobacion] th")!.textContent).toBe("Viga"));
    fireEvent.click(screen.getByRole("button", { name: "Todo" }));
    await waitFor(() => expect(reg.ediciones.length).toBe(1), { timeout: 120_000 });
    const vigas = reg.proyecto.armado!.vigas!;
    // Una viga de más de un vano, para cambiar de uno a otro
    const t = await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de: "vigas", armado: { vigas } });
    const parte = t.partes.find((p) => t.partes.filter((x) => x.pieza === p.pieza).length > 1) ?? t.partes[0]!;
    await waitFor(() => expect(filasTabla().length).toBe(t.partes.length));
    fireEvent.doubleClick(filasTabla()[t.partes.indexOf(parte)]!);
    await waitFor(() => expect(document.querySelector("[data-despiece-portico]")).toBeTruthy(), { timeout: 60_000 });
    expect(reg.pedidos.some((p) => p.tipo === "portico" && p.viga === parte.pieza)).toBe(true);
    const dp = await pedir<DatosPortico>({ tipo: "portico", viga: parte.pieza });
    const armados = Object.fromEntries(dp.portico.vanos.map((v) => [v.clave, vigas[v.viga]?.[v.vano]]));
    const d = despiecePortico(dp.portico, armados, dp.despiece);
    const raiz = document.querySelector("[data-despiece-portico]")!;
    // El torsor y el axil del vano elegido, con su combinación, y sus curvas entre las de «Esfuerzos»
    await waitFor(() => expect(document.querySelector("[data-esfuerzos-vano]")?.textContent).toMatch(/Torsor: .*Axil: /), { timeout: 60_000 });
    expect(document.querySelectorAll("[data-esfuerzos-vano] tr[data-extremo]").length).toBe(4);
    expect(within(screen.getByRole("group", { name: "Esfuerzos bajo el despiece" })).getAllByRole("checkbox").length).toBe(5);
    expect(raiz.getAttribute("data-despiece-portico")).toBe(dp.portico.id);
    expect([...raiz.querySelectorAll("[data-barra] .dp-rotulo")].map((x) => x.textContent)).toEqual(d.barras.map((b) => `${b.n}Ø${b.diametro} L=${fmt(b.largo, 2)}`));
    expect(raiz.querySelector("[data-tabla-despiece]")!.querySelectorAll("tbody tr")).toHaveLength(d.medicion.length);
    expect(raiz.querySelector(`[data-vano="${parte.clave}"]`)!.hasAttribute("data-on")).toBe(true);
    // §8.14: bajo el despiece, la envolvente de momentos de ELU del pórtico; la de cortantes, al marcarla
    await waitFor(() => expect(document.querySelector('[data-despiece-portico] [data-esfuerzo="My"]')).toBeTruthy(), { timeout: 60_000 });
    expect(reg.pedidos.some((p) => p.tipo === "esfuerzos-portico" && p.viga === parte.pieza)).toBe(true);
    // §8.24: con ella, el área capaz del armado; si el pórtico entero cumple, la envolvente no pasa de ella
    expect(document.querySelector('[data-despiece-portico] [data-capaz="My"] path')).toBeTruthy();
    // §8.26: dentro de cada apoyo con ancho, su banda (allí no se comprueba) y la línea de la armadura que lo atraviesa
    expect(document.querySelectorAll('[data-despiece-portico] [data-esfuerzo="My"] [data-esf-apoyo]')).toHaveLength(dp.portico.apoyos.filter((a) => a.caras[1] - a.caras[0] > 1e-6).length);
    expect(document.querySelector('[data-despiece-portico] [data-esfuerzo="My"] [data-capaz-apoyos] path')).toBeTruthy();
    expect(document.querySelector('[data-despiece-portico] [data-esfuerzo="My"] [data-nota-apoyos]')?.textContent).toContain("se comprueba en la cara");
    if (dp.portico.vanos.every((v) => t.partes.find((p) => p.clave === v.clave)?.cumple)) expect(document.querySelectorAll('[data-despiece-portico] [data-esfuerzo="My"] [data-capaz-fuera]')).toHaveLength(0);
    expect(document.querySelector('[data-despiece-portico] [data-esfuerzo="Vz"]')).toBeNull();
    fireEvent.click(within(screen.getByRole("group", { name: "Esfuerzos bajo el despiece" })).getByLabelText("V"));
    expect(document.querySelector('[data-despiece-portico] [data-esfuerzo="Vz"]')).toBeTruthy();
    // §8.55: el armado del vano, en columnas; lo que se escribe se guarda solo, queda fijado y el despiece lo sigue
    const suya = d.barras.find((b) => b.cara === "inferior" && b.origen.some((o) => o.clave === parte.clave))!;
    const otro = suya.diametro === 25 ? 20 : 25;
    const vano = Number(parte.clave.split("/")[1]);
    fireEvent.change(screen.getByLabelText("Inferior, en todo el vano: Ø"), { target: { value: String(otro) } });
    const rotulo = () => raiz.querySelector(`[data-barra="${suya.marca}"] .dp-rotulo`)!.textContent;
    await waitFor(() => expect(rotulo()).toMatch(new RegExp(`^${suya.n}Ø${otro} L=`)));
    expect(reg.ediciones.length).toBe(2);
    expect(reg.proyecto.armado!.vigas![parte.pieza]![vano]).toMatchObject({ inferior: { n: suya.n, diametro: otro }, fijas: ["inferior"] });
    // Pinchar la barra en el dibujo abre su editor ahí mismo: cambia esa armadura en los vanos que cruza
    fireEvent.click(raiz.querySelector(`[data-barra="${suya.marca}"]`)!);
    const editor = () => document.querySelector<HTMLElement>("[data-editor-barra]");
    expect(editor()!.dataset.editorBarra).toBe("inferior");
    fireEvent.change(within(editor()!).getByLabelText("Inferior: Ø"), { target: { value: String(suya.diametro) } });
    await waitFor(() => expect(rotulo()).toMatch(new RegExp(`^${suya.n}Ø${suya.diametro} L=`)));
    for (const o of suya.origen) expect(reg.proyecto.armado!.vigas![dp.portico.vanos.find((v) => v.clave === o.clave)!.viga]![Number(o.clave.split("/")[1])]!.fijas).toContain("inferior");
    fireEvent.keyDown(editor()!, { key: "Escape" });
    expect(editor()).toBeNull();
    // La corrida superior: el mismo cambio en todos los vanos que cruza, o sólo en el del clic
    const corrida = d.barras.find((b) => b.papel === "corrida" && b.origen.some((o) => o.clave === parte.clave))!;
    fireEvent.click(raiz.querySelector(`[data-barra="${corrida.marca}"]`)!);
    const n = within(editor()!).getByLabelText("Superior corrida: barras") as HTMLInputElement;
    expect(document.activeElement).toBe(n);
    fireEvent.change(n, { target: { value: String(corrida.n + 1) } });
    fireEvent.blur(n);
    const superior = (clave: string) => reg.proyecto.armado!.vigas![dp.portico.vanos.find((v) => v.clave === clave)!.viga]![Number(clave.split("/")[1])]!.superior.n;
    expect(corrida.origen.map((o) => superior(o.clave))).toEqual(corrida.origen.map(() => corrida.n + 1));
    fireEvent.click(within(editor()!).getByRole("button", { name: "Cerrar" }));
    // Un clic en otro vano del pórtico lo elige: su ficha y su banda
    const otra = dp.portico.vanos.find((v) => v.clave !== parte.clave && t.partes.some((p) => p.clave === v.clave));
    if (otra) {
      fireEvent.click(raiz.querySelector(`[data-vano="${otra.clave}"]`)!);
      await waitFor(() => expect(document.querySelector("[data-despiece-portico]")!.querySelector(`[data-vano="${otra.clave}"]`)!.hasAttribute("data-on")).toBe(true), { timeout: 60_000 });
      expect(reg.elegidos.at(-1)).toEqual([otra.viga]);
      // El formulario, ya del otro vano
      await waitFor(() => expect((screen.getByLabelText("Inferior, en todo el vano: barras") as HTMLInputElement).value).toBe(String(reg.proyecto.armado!.vigas![otra.viga]![otra.vano]!.inferior.n)), { timeout: 60_000 });
    }
  }, 240_000);
});

describe("§8.60 · DOM: el cuadro con el panel de abajo maximizado", () => {
  it("al pedirlo, y al volver a Pilares con él puesto, el panel deja de taparlo", async () => {
    montar();
    await waitFor(() => expect(filasTabla().length).toBeGreaterThan(0));
    const tipo = (n: string) => fireEvent.click(within(screen.getByRole("group", { name: "Qué se comprueba" })).getByRole("button", { name: n }));
    const maximizar = () => fireEvent.click(screen.getByRole("button", { name: /^Maximizar/ }));
    maximizar();
    expect(screen.queryByRole("button", { name: /^Maximizar/ })).toBeNull();
    fireEvent.click(within(screen.getByRole("group", { name: "Ver" })).getByRole("button", { name: "Cuadro" }));
    await waitFor(() => expect(document.querySelector("[data-cuadro-pilares]")).not.toBeNull());
    expect(screen.getByRole("button", { name: /^Maximizar/ })).toBeTruthy();
    tipo("Vigas");
    maximizar();
    tipo("Pilares");
    await waitFor(() => expect(screen.getByRole("button", { name: /^Maximizar/ })).toBeTruthy());
  }, 120_000);
});

describe("§8.68 · DOM: de una pieza a otra sin salir del banco", () => {
  const flecha = (n: string) => screen.getByRole("button", { name: n }) as HTMLButtonElement;
  const sitio = () => document.querySelector("[data-pasos]")?.textContent;

  it("en las vigas, las flechas van de pórtico en pórtico, con el número de los planos, y el foco sigue en ellas", async () => {
    const r = await pedir<{ armado: Proyecto["armado"] }>({ tipo: "armar", tipos: ["vigas"] });
    montar(false, "Vigas", undefined, { ...inicial, armado: r.armado! });
    const t = await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de: "vigas", armado: r.armado! });
    await waitFor(() => expect(filasTabla().length).toBe(t.partes.length), { timeout: 60_000 });
    const paradas = paradasDe(t.partes, t.porticos);
    expect(paradas.length).toBeGreaterThan(1);
    fireEvent.doubleClick(filasTabla()[t.partes.findIndex((p) => p.clave === paradas[0]!.claves[0])]!);
    await waitFor(() => expect(sitio()).toBe(paradas[0]!.sitio), { timeout: 60_000 });
    expect(flecha("Anterior").disabled).toBe(true);
    for (const x of paradas.slice(1)) {
      fireEvent.click(flecha("Siguiente"));
      await waitFor(() => expect(sitio()).toBe(x.sitio));
      const viga = t.partes.find((p) => p.clave === x.claves[0])!.pieza;
      const dp = await pedir<DatosPortico>({ tipo: "portico", viga });
      await waitFor(() => expect(document.querySelector("[data-despiece-portico]")?.getAttribute("data-despiece-portico")).toBe(dp.portico.id), { timeout: 60_000 });
      await waitFor(() => expect((document.activeElement as HTMLElement).dataset.paso).toBeDefined());
    }
    expect(flecha("Siguiente").disabled).toBe(true);
    fireEvent.click(flecha("Anterior"));
    await waitFor(() => expect(sitio()).toBe(paradas[paradas.length - 2]!.sitio));
  }, 240_000);
});

describe("§8.60 · DOM: el cuadro de pilares", () => {
  const casilla = (clave: string) => document.querySelector<HTMLElement>(`[data-casilla="${clave}"]`)!;
  const enCuadro = (d: DatosComprobaciones) => d.partes.map((p) => p.clave).sort();
  const armados = (reg: Registro) => reg.proyecto.armado!.pilares!;
  const abrir = async <R extends Registro>(reg: R): Promise<R> => {
    fireEvent.click(within(screen.getByRole("group", { name: "Ver" })).getByRole("button", { name: "Cuadro" }));
    await waitFor(() => expect(document.querySelector("[data-cuadro-pilares]")).not.toBeNull());
    fireEvent.click(screen.getByRole("checkbox", { name: "Los iguales, juntos" }));
    await waitFor(() => expect(document.querySelector("[data-casilla] .cp-estado b")!.textContent).not.toBe(""), { timeout: 60_000 });
    return reg;
  };

  it("una casilla por tramo comprobado, con su armado y su aprovechamiento; con «los iguales, juntos», los mismos en menos columnas", async () => {
    const r = await pedir<{ armado: Proyecto["armado"] }>({ tipo: "armar", tipos: ["pilares"] });
    const reg = await abrir(montar(false, "Pilares", undefined, { ...inicial, armado: r.armado! }));
    const d = await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de: "pilares", armado: r.armado! });
    const vistas = [...document.querySelectorAll<HTMLElement>("[data-casilla]")];
    expect(vistas.map((x) => x.dataset.casilla).sort()).toEqual(enCuadro(d));
    for (const p of d.partes) {
      const x = casilla(p.clave);
      expect(x.querySelector(".cp-estado b")!.textContent).toBe(fmt(p.aprovechamiento!, 2));
      expect(x.textContent).toContain(`cØ${armados(reg)[p.pieza]![p.planta!]!.cercos.diametro}/`);
      // Una barra dibujada por cada barra
      expect(x.querySelectorAll(".ca-barra")).toHaveLength(barrasDe(armados(reg)[p.pieza]![p.planta!]!));
    }
    const columnas = () => document.querySelectorAll('[data-cuadro-pilares] [role="columnheader"]').length;
    const sueltas = columnas();
    fireEvent.click(screen.getByRole("checkbox", { name: "Los iguales, juntos" }));
    expect(columnas()).toBeLessThanOrEqual(sueltas);
    // Se vuelve a las vistas, y el cuadro se va
    fireEvent.click(within(screen.getByRole("group", { name: "Ver" })).getByRole("button", { name: "Vistas" }));
    expect(document.querySelector("[data-cuadro-pilares]")).toBeNull();
    reg.desmontar();
  }, 120_000);

  it("se eligen varios y lo escrito va a todos en un paso; copiar, pegar, igualar y quitar con el teclado", async () => {
    const r = await pedir<{ armado: Proyecto["armado"] }>({ tipo: "armar", tipos: ["pilares"] });
    const reg = await abrir(montar(false, "Pilares", undefined, { ...inicial, armado: r.armado! }));
    const claves = [...document.querySelectorAll<HTMLElement>("[data-casilla]")].map((x) => x.dataset.casilla!);
    // De la primera fila, dos pilares seguidos: con un clic y Mayús
    const fila = [...document.querySelectorAll<HTMLElement>(".cp-fila")][0]!;
    const [a, b, c] = [...fila.querySelectorAll<HTMLElement>("[data-casilla]")].map((x) => x.dataset.casilla!) as [string, string, string];
    fireEvent.pointerDown(casilla(a), { button: 0 });
    fireEvent.pointerDown(casilla(b), { button: 0, shiftKey: true });
    expect(document.querySelector("[data-elegidos]")!.getAttribute("data-elegidos")).toBe("2");
    const de = (cl: string) => armados(reg)[cl.split("/")[0]!]![cl.split("/")[1]!]!;
    const antes = structuredClone(armados(reg));
    fireEvent.change(screen.getByRole("combobox", { name: "Esquinas (4 barras): Ø" }), { target: { value: "25" } });
    expect(reg.ediciones).toHaveLength(1);
    for (const x of claves) expect(de(x)).toEqual(x === a || x === b ? { ...antes[x.split("/")[0]!]![x.split("/")[1]!], esquinas: 25, fijas: ["esquinas"] } : antes[x.split("/")[0]!]![x.split("/")[1]!]);
    // Se vuelve a comprobar, y su casilla lo dice
    const d = await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de: "pilares", armado: reg.proyecto.armado! });
    await waitFor(() => expect(casilla(a).querySelector(".cp-estado b")!.textContent).toBe(fmt(d.partes.find((p) => p.clave === a)!.aprovechamiento!, 2)), { timeout: 60_000 });

    // Ctrl+C en el último elegido, Ctrl+V en otro
    const rejilla = screen.getByRole("grid");
    fireEvent.keyDown(rejilla, { key: "c", ctrlKey: true });
    fireEvent.pointerDown(casilla(c), { button: 0 });
    fireEvent.keyDown(rejilla, { key: "v", ctrlKey: true });
    const sinFijas = (x: object) => ({ ...x, fijas: undefined });
    expect(sinFijas(de(c))).toEqual(sinFijas(de(b)));

    // Igualar toda la planta al elegido
    fireEvent.click(within(fila).getByRole("rowheader"));
    expect(Number(document.querySelector("[data-elegidos]")!.getAttribute("data-elegidos"))).toBe(fila.querySelectorAll("[data-casilla]").length);
    fireEvent.click(screen.getByRole("button", { name: /^Igualar/ }));
    for (const x of [...fila.querySelectorAll<HTMLElement>("[data-casilla]")]) expect(sinFijas(de(x.dataset.casilla!))).toEqual(sinFijas(de(c)));

    // Con las flechas al tramo de abajo, y Supr lo deja sin armado
    fireEvent.pointerDown(casilla(a), { button: 0 });
    fireEvent.keyDown(rejilla, { key: "ArrowDown" });
    const abajo = document.querySelector<HTMLElement>("[data-principal]")!.dataset.casilla!;
    expect(abajo.split("/")[0]).toBe(a.split("/")[0]);
    expect(abajo).not.toBe(a);
    fireEvent.keyDown(rejilla, { key: "Delete" });
    expect(armados(reg)[abajo.split("/")[0]!]?.[abajo.split("/")[1]!]).toBeUndefined();
    await waitFor(() => expect(casilla(abajo).textContent).toContain("sin armado"));
    reg.desmontar();
  }, 180_000);

  it("de un pilar a otro, Propiedades no pasa por el resumen: el nombre y el aprovechamiento nuevos, al momento, y lo de antes atenuado hasta que llega", async () => {
    const r = await pedir<{ armado: Proyecto["armado"] }>({ tipo: "armar", tipos: ["pilares"] });
    const reg = await abrir(montar(false, "Pilares", undefined, { ...inicial, armado: r.armado! }));
    const d = await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de: "pilares", armado: r.armado! });
    const [a, b] = [d.partes[0]!, d.partes.find((p) => p.pieza !== d.partes[0]!.pieza)!];
    const cuerpo = () => document.querySelector<HTMLElement>(".ficha-cuerpo");
    fireEvent.pointerDown(casilla(a.clave), { button: 0 });
    await waitFor(() => expect(cuerpo()?.dataset.ficha).toBe(a.clave));
    await waitFor(() => expect(cuerpo()!.querySelector("svg")).not.toBeNull());
    // En ningún pintado aparece el resumen del tipo ni se vacía el panel
    let resumen = 0;
    let vacio = 0;
    const mirar = new MutationObserver(() => {
      if (screen.queryByText("Las más justas")) resumen++;
      if (!cuerpo()?.querySelector("svg")) vacio++;
    });
    mirar.observe(document.body, { childList: true, subtree: true });
    fireEvent.pointerDown(casilla(b.clave), { button: 0 });
    // Ya, sin esperar al worker
    const panel = document.querySelector("[data-estado-ficha]")!.closest("aside, section, div:has(> .ficha-cuerpo)")!;
    expect(panel.textContent).toContain(b.pieza);
    expect(panel.textContent).toContain(fmt(b.aprovechamiento!, 2));
    expect(cuerpo()!.dataset).toMatchObject({ ficha: a.clave, llegando: "true" });
    expect(cuerpo()!.hasAttribute("inert")).toBe(true);
    await waitFor(() => expect(cuerpo()!.dataset.ficha).toBe(b.clave));
    expect(cuerpo()!.dataset.llegando).toBeUndefined();
    mirar.disconnect();
    expect({ resumen, vacio }).toEqual({ resumen: 0, vacio: 0 });
    reg.desmontar();
  }, 120_000);

  it("al cambiar una sección, el cuadro sigue con lo elegido y sin aprovechamientos; las vistas, no", async () => {
    const r = await pedir<{ armado: Proyecto["armado"] }>({ tipo: "armar", tipos: ["pilares"] });
    const reg = await abrir(montar(false, "Pilares", undefined, { ...inicial, armado: r.armado! }));
    const cl = document.querySelector<HTMLElement>("[data-casilla]")!.dataset.casilla!;
    fireEvent.pointerDown(casilla(cl), { button: 0 });
    const campo = document.querySelector<HTMLSelectElement>("[data-tira-cuadro] select")!;
    const otra = [...campo.options].map((o) => o.value).find((v) => v !== campo.value && reg.proyecto.modelo.secciones.some((x) => x.id === v))!;
    expect(otra).toBeTruthy();
    const pedidos = reg.pedidos.length;
    fireEvent.change(campo, { target: { value: otra } });
    expect(document.querySelector("[data-espera]")).toBeNull();
    expect(document.querySelector<HTMLElement>("[data-principal]")!.dataset.casilla).toBe(cl);
    expect(casilla(cl).querySelector(".cp-estado b")?.textContent ?? "").toBe("");
    expect(screen.getByText(/los aprovechamientos salen al calcular/)).toBeTruthy();
    // Nada se pide al worker con el modelo de antes
    expect(reg.pedidos).toHaveLength(pedidos);
    fireEvent.click(within(screen.getByRole("group", { name: "Ver" })).getByRole("button", { name: "Vistas" }));
    expect(document.querySelector("[data-espera]")).not.toBeNull();
    reg.desmontar();
  }, 120_000);
});

describe("CO5 · DOM: las zapatas en Comprobación", () => {
  const conTerreno = (): Proyecto => ({ ...inicial, obra: { terreno: { tensionAdmisible: 250 } } });

  it("sin la tensión admisible, la pestaña lo dice con el acceso a Datos de la obra, y «toda la obra» no las propone", async () => {
    const reg = montar(false, "Zapatas");
    await waitFor(() => expect(filasTabla().length).toBeGreaterThan(0), { timeout: 60_000 });
    expect(document.querySelector("[data-tabla-comprobacion] [data-sin-tension], [data-sin-tension]")).toBeTruthy();
    expect(filasTabla().every((tr) => celdas(tr).at(-1) === "Sin armado")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Toda la obra" }));
    await waitFor(() => expect(reg.pedidos.some((p) => p.tipo === "armar")).toBe(true));
    const armar = reg.pedidos.find((p) => p.tipo === "armar")!;
    expect(armar.tipo === "armar" && armar.tipos.includes("zapatas")).toBe(false);
    await waitFor(() => expect(reg.ediciones.length).toBe(1), { timeout: 120_000 });
    reg.desmontar();
  }, 240_000);

  it("los cantos de la obra (§8.70): los que se piden van a todas en un paso, y quedan escritos en la obra", async () => {
    const reg = montar(false, "Zapatas", undefined, conTerreno());
    await waitFor(() => expect(document.querySelector("[data-cantos-zapatas]")).toBeTruthy(), { timeout: 60_000 });
    expect(document.querySelector("[data-cantos-zapatas]")!.textContent).toContain("sin zapatas dimensionadas");
    const aplicar = () => screen.getByRole("button", { name: "Aplicar a todas" }) as HTMLButtonElement;
    fireEvent.change(screen.getByLabelText("Cantos distintos de las zapatas"), { target: { value: "lista" } });
    // Sin decir cuáles, no se aplica
    expect(aplicar().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Cantos de las zapatas, en metros"), { target: { value: "90" } });
    fireEvent.click(aplicar());
    await waitFor(() => expect(reg.ediciones.length).toBe(1), { timeout: 120_000 });
    expect(reg.proyecto.obra!.armado!.cantosZapatas).toEqual([0.9]);
    expect(reg.proyecto.obra!.terreno!.tensionAdmisible).toBe(250);
    const z = Object.values(reg.proyecto.armado!.zapatas!);
    expect(z.length).toBe(filasTabla().length);
    expect(z.every((x) => x.h === 0.9)).toBe(true);
    await waitFor(() => expect(document.querySelector("[data-cantos-hay]")!.textContent).toBe(`0,90 m en ${z.length}`), { timeout: 60_000 });
    reg.desmontar();
  }, 240_000);

  it("con el terreno de la obra: «Todo» las propone, la tabla es la del worker, y el banco dibuja la zapata y la cambia", async () => {
    const reg = montar(false, "Zapatas", undefined, conTerreno());
    await waitFor(() => expect(filasTabla().length).toBeGreaterThan(0), { timeout: 60_000 });
    expect(document.querySelector("[data-sin-tension]")).toBeNull();
    // El terreno va en el pedido
    expect(reg.pedidos.some((p) => p.tipo === "comprobaciones" && p.de === "zapatas" && p.obraZapatas?.terreno?.tensionAdmisible === 250)).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Todo" }));
    await waitFor(() => expect(reg.ediciones.length).toBe(1), { timeout: 120_000 });
    const zapatas = reg.proyecto.armado!.zapatas!;
    expect(Object.keys(zapatas).length).toBe(filasTabla().length);
    const con = await pedir<DatosComprobaciones>({ tipo: "comprobaciones", de: "zapatas", armado: { zapatas }, obraZapatas: { terreno: { tensionAdmisible: 250 } } });
    await waitFor(() => expect(celdas(filasTabla()[0]!)[3]).toBe(con.partes[0]!.texto), { timeout: 60_000 });
    filasTabla().forEach((tr, i) => {
      const c = celdas(tr);
      const p = con.partes[i]!;
      expect(c[0]).toBe(p.pieza);
      expect(c[1]).toBe(p.parte);
      expect(c[2]).toBe(p.planta);
      expect(c[4]).toBe(p.aprovechamiento === null ? "—" : fmt(p.aprovechamiento, 2));
    });
    // El banco: el croquis de la zapata, su posición (de Modelo) y su formulario
    const p0 = con.partes[0]!;
    fireEvent.doubleClick(filasTabla()[0]!);
    await waitFor(() => expect(document.querySelector('[data-banco-armado] [data-croquis-armado="zapatas"]')).toBeTruthy(), { timeout: 60_000 });
    expect(document.querySelector("[data-posicion-zapata]")!.textContent).toContain("Su posición, en Modelo");
    const B = screen.getByLabelText("Dimensiones: B (m)") as HTMLInputElement;
    expect(B.value).toBe(String(zapatas[p0.pieza]!.B).replace(".", ","));
    const lineas = () => document.querySelectorAll('[data-croquis-armado="zapatas"] line.ca-linea').length;
    const antes = lineas();
    expect(antes).toBeGreaterThan(0);
    // Más grande: el dibujo lo sigue, y al salir del campo se guarda
    fireEvent.change(B, { target: { value: "4" } });
    await waitFor(() => expect(lineas()).toBeGreaterThan(antes));
    fireEvent.blur(B);
    expect(reg.ediciones.length).toBe(2);
    expect(document.querySelector("[data-banco-armado] .msj.fail")?.textContent ?? "").toBe("");
    expect(reg.proyecto.armado!.zapatas![p0.pieza]!.B).toBe(4);
    // «Quitar» deja la zapata sin medidas (y su posición, si la tuviera)
    fireEvent.click(screen.getByRole("button", { name: "Quitar" }));
    expect(reg.ediciones.length).toBe(3);
    expect(reg.proyecto.armado!.zapatas?.[p0.pieza]).toBeUndefined();
    await waitFor(() => expect(document.querySelector("[data-estado-ficha]")!.textContent).toBe("Sin armado"), { timeout: 60_000 });
    reg.desmontar();
  }, 240_000);
});
