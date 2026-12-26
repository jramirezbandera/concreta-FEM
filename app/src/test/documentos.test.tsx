/**
 * Fase PL (`docs/fem3d/planos.md`): la pestaña Documentos. La lista de láminas con su borrador, la
 * lámina elegida, lo que se descarga (los bytes de los escritores, los de `fem planos`), los datos del
 * cajetín y que nada se descarga mientras no se sabe si es un borrador.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useMemo, useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { iniciarNucleo } from "../../../src/nucleo/index.ts";
import { sha256 } from "../../../src/compilador/huella.ts";
import type { Proyecto } from "../../../src/agente/proyecto.ts";
import { aplicar, type Operacion } from "../../../src/editor/operaciones.ts";
import { DETALLES } from "../../../src/planos/detalles/catalogo.ts";
import { dxfLaminas } from "../../../src/planos/dxf.ts";
import { negritaTtf, regularTtf } from "../../../src/planos/fuentes/arimoTtf.ts";
import { juegoPlanos } from "../../../src/planos/juego.ts";
import { pdfLaminas } from "../../../src/planos/pdf.ts";
import { Atendedor } from "../../../src/visor/atender.ts";
import type { Pedido } from "../../../src/visor/protocolo.ts";
import type { EstadoSesion } from "../../../src/visor/sesion.ts";
import { ContextoPaneles, useAlmacenPaneles } from "../armazon/paneles.ts";
import { ContextoVisor } from "../contexto.ts";
import { agruparLaminas, EspacioDocumentos, olvidarLamina } from "../pantallas/Documentos.tsx";
import { cajetinDePrueba } from "../../../src/pruebas/cajetinDePrueba.ts";
import { cajetinGuardado, olvidarCajetin } from "../sesion/cajetin.ts";
import type { ClienteSesion } from "../sesion/cliente.ts";
import type { Edicion, ProyectoAbierto } from "../sesion/useProyecto.ts";

const RAIZ = join(__dirname, "..", "..", "..");
const PROYECTO = JSON.parse(readFileSync(join(RAIZ, "validacion", "ejemplos", "app", "ejemplo.json"), "utf8")) as Proyecto;

let at: Atendedor;
let estado: EstadoSesion;
/** Lo descargado: [nombre, bytes]. */
let sacado: [string, Uint8Array][] = [];
let blob: Blob | null = null;

beforeAll(async () => {
  Object.defineProperty(window, "innerWidth", { value: 1600, configurable: true });
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  URL.createObjectURL = (b) => ((blob = b as Blob), "blob:x");
  URL.revokeObjectURL = () => {};
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    const nombre = this.download;
    // (el Blob es de jsdom: lo lee su FileReader)
    const f = new FileReader();
    f.onload = () => sacado.push([nombre, new Uint8Array(f.result as ArrayBuffer)]);
    f.readAsArrayBuffer(blob!);
  });
  const wasm = readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm"));
  await iniciarNucleo(wasm);
  at = new Atendedor(sha256(new Uint8Array(wasm)));
  const a = await at.atender({ tipo: "abrir", texto: JSON.stringify(PROYECTO) });
  if (!a.ok) throw new Error("no abre");
  estado = a.valor as EstadoSesion;
}, 120_000);
afterEach(() => {
  cleanup();
  sacado = [];
  localStorage.clear();
  olvidarLamina();
});

const cliente = (o: { espera?: Promise<void> } = {}) =>
  ({
    motor: at.motor,
    huella: estado.huella,
    pedir: async (p: Pedido) => {
      if (p.tipo === "planos-estado") await o.espera;
      const r = await at.atender(p);
      return r.ok ? { ok: true, valor: r.valor, ms: 0 } : { ok: false, diagnosticos: r.diagnosticos, ms: 0 };
    },
  }) as unknown as ClienteSesion;

let ultimo: Proyecto = PROYECTO;
function Pantalla({ cl, inicial = PROYECTO }: { cl: ClienteSesion; inicial?: Proyecto }) {
  const [p, setP] = useState(inicial);
  ultimo = p;
  const edicion = useMemo(
    () =>
      ({
        proyecto: p,
        editar: (o: Operacion) => {
          const r = aplicar(p, o);
          if (r.ok) setP(r.proyecto);
          return r;
        },
      }) as unknown as Edicion,
    [p],
  );
  const proyecto: ProyectoAbierto = { fase: "listo", estado, cliente: cl, fuente: { tipo: "texto", nombre: "x.json" }, desactualizado: false, errores: [], motivoGuardados: null, tiempos: {}, version: 1, abrirOrigen() {}, abrirTexto() {}, recalcular() {}, edicion };
  return (
    <ContextoPaneles.Provider value={useAlmacenPaneles()}>
      <ContextoVisor.Provider value={{ proyecto, planta: null, setPlanta() {}, seleccion: null, setSeleccion() {}, elegidos: [], setElegidos() {}, espacio: "documentos", modo: "losas", irA() {}, tablaPedida: null, pedirTabla() {} }}>
        <EspacioDocumentos />
      </ContextoVisor.Provider>
    </ContextoPaneles.Provider>
  );
}

const SIN_CALCULAR = { borrador: { "*": ["El modelo no está calculado."] } };
const TTF = { regularTtf, negritaTtf };

describe("PL · la pestaña Documentos", () => {
  it("la lista va por apartados, con el forjado de cada planta en el suyo y ningún nombre perdido", () => {
    const l = (tipo: "replanteo" | "forjados" | "porticos" | "cubiertas" | "perfiles", titulo: string) => ({ tipo, titulo });
    const g = agruparLaminas([
      l("replanteo", "Replanteo de cimentación (zona 1 de 2)"),
      l("replanteo", "Replanteo: Planta baja"),
      l("cubiertas", "Cubierta: FA1 y FA2"),
      l("perfiles", "Tabla de perfiles"),
      l("forjados", "Planta baja: refuerzos inferiores en X"),
      l("forjados", "Planta baja: cercos (zona 2 de 2)"),
      l("forjados", "Cubierta: refuerzos superiores en Y"),
      l("forjados", "Otra cosa"),
      l("porticos", "Pórticos: Planta baja, 1 a 4"),
    ]);
    expect(g.map((x) => [x.nombre, x.laminas.map((y) => y.texto)])).toEqual([
      ["Replanteo", ["Cimentación (zona 1 de 2)", "Planta baja"]],
      ["Cubierta", ["FA1 y FA2"]],
      ["Perfiles y escuadrías", ["Tabla de perfiles"]],
      ["Forjado de Planta baja", ["Inferiores en X", "Cercos (zona 2 de 2)"]],
      ["Forjado de Cubierta", ["Superiores en Y"]],
      ["Forjados", ["Otra cosa"]],
      ["Pórticos", ["Planta baja, 1 a 4"]],
    ]);
  });

  it("lista las láminas y dibuja la elegida", async () => {
    render(<Pantalla cl={cliente()} />);
    const j = juegoPlanos(PROYECTO, SIN_CALCULAR);
    await waitFor(() => expect(document.querySelectorAll(".fila-lamina").length).toBe(j.laminas.length));
    expect(await screen.findByRole("img", { name: new RegExp(`Lámina ${j.laminas[0]!.numero}`) })).toBeTruthy();
    fireEvent.click(document.querySelectorAll(".fila-lamina")[1]!);
    const hoja = await screen.findByRole("img", { name: new RegExp(`Lámina ${j.laminas[1]!.numero}`) });
    expect(hoja.querySelector("svg")!.textContent).toContain(j.laminas[1]!.numero);
    // Sin calcular, todas menos los datos generales y los detalles son un borrador y se dice por qué
    await screen.findByText("El modelo no está calculado.");
    expect(screen.getAllByRole("img", { name: "Borrador" }).length).toBe(j.laminas.filter((l) => l.tipo !== "generales" && l.tipo !== "detalles").length);
  });

  it("con el modelo calculado y su armado, los forjados y los pórticos van en su apartado", async () => {
    const vano = { inferior: { n: 3, diametro: 16 }, superior: { n: 3, diametro: 16 }, cercos: { diametro: 8, separacion: 100 } };
    const vigas = Object.fromEntries(PROYECTO.modelo.vigas!.map((v) => [v.id, v.puntos.slice(1).map(() => vano)]));
    const M = { diametro: 10, separacion: 200 };
    const forjados = Object.fromEntries(PROYECTO.modelo.losas!.map((l) => [l.id, { base: { "x-inf": M, "x-sup": M, "y-inf": M, "y-sup": M }, refuerzos: [{ armadura: "x-sup", s: [0, 1.5], t: [1, 3], barras: { diametro: 12, separacion: 200 } }] }]));
    const armado = { ...PROYECTO, armado: { vigas, forjados } } as Proyecto;
    const [antes, de] = [at, estado];
    try {
      at = new Atendedor(antes.motor);
      const a = await at.atender({ tipo: "abrir", texto: JSON.stringify(armado) });
      const c = await at.atender({ tipo: "calcular" });
      expect(a.ok && c.ok).toBe(true);
      estado = { ...(c.ok ? (c.valor as EstadoSesion) : de), calculado: true } as EstadoSesion;
      render(<Pantalla cl={cliente()} inicial={armado} />);
      const fila = await waitFor(() => {
        const f = [...document.querySelectorAll<HTMLElement>(".fila-lamina")].find((x) => /^Pórticos: /.test(x.querySelector("[title]")!.getAttribute("title")!));
        expect(f).toBeTruthy();
        return f!;
      });
      expect(screen.getByText("Replanteo")).toBeTruthy();
      expect(screen.getByText("Pórticos")).toBeTruthy();
      const planta = PROYECTO.modelo.losas![0]!.planta;
      const nombre = PROYECTO.modelo.plantas.find((x) => x.id === planta)!.nombre ?? planta;
      expect(screen.getByText(`Forjado de ${nombre}`)).toBeTruthy();
      const forjado = [...document.querySelectorAll<HTMLElement>(".fila-lamina")].find((x) => /Superiores/.test(x.textContent!))!;
      fireEvent.click(forjado);
      const suya = await screen.findByRole("img", { name: new RegExp(`Lámina ${forjado.querySelector(".mono")!.textContent!}`) });
      await waitFor(() => expect(suya.querySelector("svg")!.textContent).toMatch(/10Ø12c\/20 L=\d+/));
      fireEvent.click(fila);
      const numero = fila.querySelector(".mono")!.textContent!;
      const hoja = await screen.findByRole("img", { name: new RegExp(`Lámina ${numero}`) });
      await waitFor(() => expect(hoja.querySelector("svg")!.textContent).toContain("Pórtico 1"));
    } finally {
      [at, estado] = [antes, de];
    }
  }, 60_000);

  it("un clic en una barra de la lámina la cambia en la obra, y la lámina se rehace", async () => {
    const vano = { inferior: { n: 3, diametro: 16 }, superior: { n: 3, diametro: 16 }, cercos: { diametro: 8, separacion: 100 } };
    const vigas = Object.fromEntries(PROYECTO.modelo.vigas!.map((v) => [v.id, v.puntos.slice(1).map(() => vano)]));
    const M = { diametro: 10, separacion: 200 };
    const losa = PROYECTO.modelo.losas![0]!.id;
    const forjados = { [losa]: { base: { "x-inf": M, "x-sup": M, "y-inf": M, "y-sup": M }, refuerzos: [{ armadura: "x-sup", s: [0, 1.5], t: [1, 3], barras: { diametro: 12, separacion: 200 } }] } };
    const plantas = PROYECTO.modelo.plantas.map((x) => x.id);
    const pilares = Object.fromEntries(PROYECTO.modelo.pilares!.map((x) => [x.id, Object.fromEntries(plantas.slice(plantas.indexOf(x.hasta), plantas.indexOf(x.desde)).map((c) => [c, { esquinas: 16, cercos: { diametro: 8, separacion: 150 } }]))]));
    const zapatas = Object.fromEntries(PROYECTO.modelo.pilares!.map((x) => [x.id, { B: 1.5, L: 1.5, h: 0.5, inferior: { x: { diametro: 12, separacion: 150 }, y: { diametro: 12, separacion: 150 } } }]));
    const armado = { ...PROYECTO, armado: { vigas, forjados, pilares, zapatas } } as unknown as Proyecto;
    const [antes, de] = [at, estado];
    Element.prototype.setPointerCapture ??= () => {};
    Element.prototype.hasPointerCapture ??= () => false;
    try {
      at = new Atendedor(antes.motor);
      const a = await at.atender({ tipo: "abrir", texto: JSON.stringify(armado) });
      const c = await at.atender({ tipo: "calcular" });
      expect(a.ok && c.ok).toBe(true);
      estado = { ...(c.ok ? (c.valor as EstadoSesion) : de), calculado: true } as EstadoSesion;
      render(<Pantalla cl={cliente()} inicial={armado} />);
      const abrir = async (que: RegExp) => {
        const fila = await waitFor(() => {
          const f = [...document.querySelectorAll<HTMLElement>(".fila-lamina")].find((x) => que.test(x.querySelector("[title]")!.getAttribute("title")!));
          expect(f).toBeTruthy();
          return f!;
        });
        fireEvent.click(fila);
        return screen.findByRole("img", { name: new RegExp(`Lámina ${fila.querySelector(".mono")!.textContent!}`) });
      };
      const rotulo = (hoja: HTMLElement, que: RegExp) => [...hoja.querySelectorAll("text")].find((x) => que.test(x.textContent!));
      /** Sin tamaño (jsdom), la hoja va a 1 px por mm desde su esquina. */
      const pinchar = (hoja: HTMLElement, t: Element) => {
        const [, x, y] = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(t.getAttribute("transform")!)!;
        const en = { clientX: Number(x), clientY: Number(y), button: 0, pointerId: 1 };
        fireEvent.pointerDown(hoja, en);
        fireEvent.pointerUp(hoja, en);
      };
      // Un refuerzo de la losa
      const hoja = await abrir(/refuerzos superiores/);
      await waitFor(() => expect(rotulo(hoja, /Ø12c\/20/)).toBeTruthy());
      pinchar(hoja, rotulo(hoja, /Ø12c\/20/)!);
      fireEvent.change(await screen.findByRole("combobox", { name: /Diámetro|Ø/ }), { target: { value: "16" } });
      expect(ultimo.armado!.forjados![losa]!.refuerzos![0]).toMatchObject({ barras: { diametro: 16, separacion: 200 }, fijo: true });
      await waitFor(() => expect(rotulo(hoja, /Ø16c\/20/)).toBeTruthy());
      // La inferior de un vano, en su pórtico y en los iguales: todos tienen el mismo armado
      const alzado = await abrir(/^Pórticos: /);
      expect(screen.queryByRole("dialog")).toBeNull();
      await waitFor(() => expect(rotulo(alzado, /^3Ø16 L=/)).toBeTruthy());
      const barra = [...alzado.querySelectorAll("text")].filter((x) => /^3Ø16 L=/.test(x.textContent!)).pop()!;
      pinchar(alzado, barra);
      const editor = await screen.findByRole("dialog");
      const n = editor.querySelector<HTMLInputElement>("input.campo-n")!;
      fireEvent.change(n, { target: { value: "5" } });
      fireEvent.keyDown(n, { key: "Enter" });
      const conCinco = Object.values(ultimo.armado!.vigas!).flatMap((v) => v.filter((x) => x && Object.values(x).some((y) => (y as { n?: number } | null)?.n === 5)));
      expect(conCinco.length).toBeGreaterThan(0);
      await waitFor(() => expect(rotulo(alzado, /^5Ø16 L=/)).toBeTruthy());
      // Todos los que se dibujaban juntos han cambiado con él: ninguno se separa
      const igual = /igual/.test(editor.textContent!);
      if (igual) expect(conCinco.length).toBeGreaterThan(1);
      fireEvent.keyDown(n, { key: "Escape" });
      expect(screen.queryByRole("dialog")).toBeNull();
      // Y quitar el refuerzo
      const otra = await abrir(/refuerzos superiores/);
      await waitFor(() => expect(rotulo(otra, /Ø16c\/20/)).toBeTruthy());
      pinchar(otra, rotulo(otra, /Ø16c\/20/)!);
      fireEvent.click(await screen.findByRole("button", { name: "Quitar el refuerzo" }));
      expect(ultimo.armado!.forjados![losa]!.refuerzos ?? []).toHaveLength(0);
      expect(screen.queryByRole("dialog")).toBeNull();
      // El cuadro de pilares: el Ø de las esquinas, en todos los que se dibujan juntos
      const cuadro = await abrir(/^Cuadro de pilares/);
      await waitFor(() => expect(rotulo(cuadro, /^4Ø16/)).toBeTruthy());
      pinchar(cuadro, rotulo(cuadro, /^4Ø16/)!);
      fireEvent.change(await screen.findByRole("combobox", { name: /^Esquinas/ }), { target: { value: "20" } });
      const conVeinte = () => Object.values(ultimo.armado!.pilares!).filter((x) => Object.values(x).some((t) => t.esquinas === 20));
      expect(conVeinte().length).toBeGreaterThan(1);
      expect(conVeinte().every((x) => Object.values(x).some((t) => t.fijas?.includes("esquinas")))).toBe(true);
      await waitFor(() => expect(rotulo(cuadro, /^4Ø20/)).toBeTruthy());
      // Y una zapata, sólo en una: se dibuja aparte de sus iguales
      const zs = await abrir(/^Cimentación: detalles/);
      await waitFor(() => expect(rotulo(zs, /^\d+Ø12c\/15 L=/)).toBeTruthy());
      pinchar(zs, rotulo(zs, /^\d+Ø12c\/15 L=/)!);
      fireEvent.change(await screen.findByRole("combobox", { name: "Qué se cambia" }), { target: { value: "Parrilla inferior, según x (paralelas a B)" } });
      fireEvent.click(document.querySelector(".editor-barra input[type=checkbox]")!);
      fireEvent.change(screen.getByRole("combobox", { name: /según x.*Ø/ }), { target: { value: "16" } });
      expect(Object.values(ultimo.armado!.zapatas!).filter((x) => x.inferior!.x!.diametro === 16)).toHaveLength(1);
      await waitFor(() => expect(rotulo(zs, /^\d+Ø16c\/15 L=/)).toBeTruthy());
    } finally {
      [at, estado] = [antes, de];
    }
  }, 60_000);

  it("descarga lo que dan los escritores: todas o la elegida", async () => {
    render(<Pantalla cl={cliente()} />);
    const j = juegoPlanos(PROYECTO, SIN_CALCULAR);
    const boton = (n: string) => screen.getByRole("button", { name: n }) as HTMLButtonElement;
    await waitFor(() => expect(boton("PDF de todas las láminas").disabled).toBe(false));
    const pulsar = async (n: string) => {
      const antes = sacado.length;
      await waitFor(() => expect(boton(n).disabled).toBe(false));
      fireEvent.click(boton(n));
      await waitFor(() => expect(sacado.length).toBe(antes + 1));
      return sacado[antes]!;
    };
    const [nPdf, pdf] = await pulsar("PDF de todas las láminas");
    expect(nPdf).toBe(`${PROYECTO.nombre!.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim()} - planos.pdf`);
    expect(Buffer.from(pdf).equals(Buffer.from(pdfLaminas(j.laminas, TTF, PROYECTO.nombre)))).toBe(true);
    const [, dxf] = await pulsar("DXF de todas las láminas");
    expect(new TextDecoder().decode(dxf)).toBe(dxfLaminas(j.laminas));
    const [nUna, una] = await pulsar("DXF de esta lámina");
    expect(nUna).toMatch(/ - E-01\.dxf$/);
    expect(new TextDecoder().decode(una)).toBe(dxfLaminas(j.laminas.slice(0, 1)));
  });

  it("quitar una lámina la deja en «Quitadas», y se vuelve a poner", async () => {
    render(<Pantalla cl={cliente()} />);
    const filas = () => [...document.querySelectorAll<HTMLElement>(".fila-lamina:not(.quitada)")].map((x) => x.querySelector("[title]")!.getAttribute("title"));
    await waitFor(() => expect(filas().length).toBeGreaterThan(2));
    const antes = filas();
    fireEvent.click(document.querySelectorAll(".fila-lamina")[1]!);
    await screen.findByRole("img", { name: /Lámina E-02/ });
    fireEvent.click(screen.getByRole("button", { name: "Quitar esta lámina" }));
    await waitFor(() => expect(filas()).toEqual(antes.filter((_, i) => i !== 1)));
    expect(ultimo.planos?.quitadas).toHaveLength(1);
    fireEvent.click(document.querySelector(".quitada")!);
    await waitFor(() => expect(filas()).toEqual(antes));
    expect(ultimo.planos).toBeUndefined();
  });

  it("el despiece no va si no se pide, y su casilla se guarda", async () => {
    render(<Pantalla cl={cliente()} />);
    const casilla = async () => (await screen.findByRole("checkbox", { name: "Con despiece" })) as HTMLInputElement;
    expect((await casilla()).checked).toBe(false);
    fireEvent.click(await casilla());
    await waitFor(() => expect(ultimo.planos).toEqual({ despiece: true }));
    fireEvent.click(await casilla());
    await waitFor(() => expect(ultimo.planos).toBeUndefined());
  });

  it("un detalle constructivo se quita y otro se añade con su casilla", async () => {
    render(<Pantalla cl={cliente()} />);
    const casilla = async (n: RegExp) => (await screen.findByRole("checkbox", { name: n, hidden: true })) as HTMLInputElement;
    await waitFor(() => expect(document.querySelector(".fila-detalle")).toBeTruthy());
    const quitar = screen.getAllByRole("checkbox", { hidden: true }).find((x) => (x as HTMLInputElement).checked && x.closest(".fila-detalle")) as HTMLInputElement;
    const nombre = quitar.closest("label")!.querySelector("span")!.firstChild!.textContent!;
    // Dice por qué toca y en qué lámina está
    expect(quitar.closest("label")!.querySelector("small")!.textContent).not.toBe("");
    expect(quitar.closest(".fila-detalle")!.querySelector("button")!.textContent).toMatch(/^E-\d+$/);
    fireEvent.click(quitar);
    await waitFor(() => expect(ultimo.planos?.detalles?.quitados).toHaveLength(1));
    const otra = async () => casilla(new RegExp(`^${nombre}`));
    await waitFor(async () => expect((await otra()).checked).toBe(false));
    fireEvent.click(await casilla(/^Arranque de escalera/));
    await waitFor(() => expect(ultimo.planos?.detalles?.anadidos).toEqual(["escalera-arranque"]));
    await waitFor(async () => expect((await casilla(/^Arranque de escalera/)).checked).toBe(true));
    // Y vuelta: no queda nada escrito
    fireEvent.click(await casilla(/^Arranque de escalera/));
    await waitFor(() => expect(ultimo.planos?.detalles?.anadidos).toBeUndefined());
    await waitFor(async () => expect((await casilla(/^Arranque de escalera/)).checked).toBe(false));
    fireEvent.click(await otra());
    await waitFor(() => expect(ultimo.planos).toBeUndefined());
  });

  it("un alzado se añade con su casilla y otro por una línea marcada en la planta", async () => {
    Element.prototype.setPointerCapture ??= () => {};
    Element.prototype.hasPointerCapture ??= () => false;
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1000);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(700);
    try {
      render(<Pantalla cl={cliente()} />);
      const casilla = async () => (await waitFor(() => {
        const c = document.querySelector(".lista-alzados .fila-detalle input");
        expect(c).toBeTruthy();
        return c;
      })) as HTMLInputElement;
      fireEvent.click(await casilla());
      await waitFor(() => expect(ultimo.planos?.alzados?.anadidos).toHaveLength(1));
      await waitFor(() => expect(document.querySelector(".lista-alzados .fila-detalle button")?.textContent).toMatch(/^E-\d+$/));
      fireEvent.click(await casilla());
      await waitFor(() => expect(ultimo.planos).toBeUndefined());
      fireEvent.click(await screen.findByRole("button", { name: /^Por una línea en planta/ }));
      await screen.findByText(/^Marque dos puntos en la planta/);
      const hoja = document.querySelector(".hoja-plano")!;
      const clic = (x: number, y: number) => {
        fireEvent.pointerDown(hoja, { button: 0, clientX: x, clientY: y, pointerId: 1 });
        fireEvent.pointerUp(hoja, { button: 0, clientX: x, clientY: y, pointerId: 1 });
      };
      clic(300, 200);
      expect(ultimo.planos).toBeUndefined();
      clic(300, 420);
      await waitFor(() => expect(ultimo.planos?.alzados?.lineas).toHaveLength(1));
      const l = ultimo.planos!.alzados!.lineas![0]!;
      expect(l.id).toBe("S1");
      // Recta en el papel, recta en el modelo, y hacia abajo
      expect(l.hasta[0]).toBe(l.desde[0]);
      expect(l.hasta[1]).toBeLessThan(l.desde[1]);
      fireEvent.click(await screen.findByRole("button", { name: "Quitar la línea S1" }));
      await waitFor(() => expect(ultimo.planos).toBeUndefined());
    } finally {
      vi.mocked(Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth")!.get!).mockRestore();
      vi.mocked(Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientHeight")!.get!).mockRestore();
    }
  });

  it("un rótulo se arrastra, se queda movido y con doble clic vuelve a su sitio", async () => {
    Element.prototype.setPointerCapture ??= () => {};
    const captura = vi.spyOn(Element.prototype as { hasPointerCapture: (n: number) => boolean }, "hasPointerCapture");
    render(<Pantalla cl={cliente()} />);
    await waitFor(() => expect(document.querySelectorAll(".fila-lamina").length).toBeGreaterThan(2));
    fireEvent.click(document.querySelectorAll(".fila-lamina")[2]!);
    const hoja = await screen.findByRole("img", { name: /Lámina E-03/ });
    const id = PROYECTO.modelo.pilares![0]!.id;
    const sitio = () => /translate\(([-\d.]+) ([-\d.]+)\)/.exec([...hoja.querySelectorAll("text")].find((x) => x.textContent === id)!.getAttribute("transform")!)!.slice(1).map(Number) as [number, number];
    await waitFor(() => expect(sitio()).toBeTruthy());
    const [x, y] = sitio();
    const arrastrar = (dx: number, dy: number) => {
      captura.mockReturnValue(true);
      fireEvent.pointerDown(hoja, { clientX: x + 0.5, clientY: y - 0.5, button: 0, pointerId: 1 });
      fireEvent.pointerMove(hoja, { clientX: x + 0.5 + dx, clientY: y - 0.5 + dy, pointerId: 1 });
      fireEvent.pointerUp(hoja, { clientX: x + 0.5 + dx, clientY: y - 0.5 + dy, button: 0, pointerId: 1 });
      captura.mockReturnValue(false);
    };
    fireEvent.click(screen.getByRole("button", { name: /Mover rótulos/ }));
    arrastrar(10, 6);
    await waitFor(() => expect(sitio()[0]).toBeCloseTo(x + 10, 1));
    expect(sitio()[1]).toBeCloseTo(y + 6, 1);
    expect(Object.values(ultimo.planos!.movidos!)).toEqual([[10, -6]]);
    fireEvent.doubleClick(hoja, { clientX: x + 10.5, clientY: y + 5.5 });
    await waitFor(() => expect(sitio()[0]).toBeCloseTo(x, 1));
    expect(ultimo.planos).toBeUndefined();
    captura.mockRestore();
  });

  it("un cuadro se arrastra o se mueve con las flechas, y una vista se pasa a una lámina nueva y vuelve", async () => {
    Element.prototype.setPointerCapture ??= () => {};
    const captura = vi.spyOn(Element.prototype as { hasPointerCapture: (n: number) => boolean }, "hasPointerCapture");
    render(<Pantalla cl={cliente()} />);
    await waitFor(() => expect(document.querySelectorAll(".fila-lamina").length).toBeGreaterThan(2));
    const antes = document.querySelectorAll(".fila-lamina").length;
    // La última es de detalles constructivos
    fireEvent.click(document.querySelectorAll(".fila-lamina")[antes - 1]!);
    const hoja = await screen.findByRole("img", { name: /Detalles constructivos/ });
    fireEvent.click(screen.getByRole("button", { name: /Mover vistas y cuadros/ }));
    const bloques = () => [...hoja.querySelectorAll<SVGRectElement>("rect.bloque")];
    await waitFor(() => expect(bloques().length).toBeGreaterThan(2));
    const de = (b: SVGRectElement) => ["x", "y", "width", "height"].map((k) => Number(b.getAttribute(k))) as [number, number, number, number];
    const pulsar = (x: number, y: number, dx = 0, dy = 0) => {
      captura.mockReturnValue(true);
      fireEvent.pointerDown(hoja, { clientX: x, clientY: y, button: 0, pointerId: 1 });
      if (dx || dy) fireEvent.pointerMove(hoja, { clientX: x + dx, clientY: y + dy, pointerId: 1 });
      fireEvent.pointerUp(hoja, { clientX: x + dx, clientY: y + dy, button: 0, pointerId: 1 });
      captura.mockReturnValue(false);
    };
    // El último es un cuadro: se arrastra hacia la izquierda, y las flechas lo llevan de milímetro en milímetro
    const cuadro = de(bloques().at(-1)!);
    pulsar(cuadro[0] + 5, cuadro[1] + 3, -20, 8);
    await waitFor(() => expect(Object.entries(ultimo.planos?.movidos ?? {})).toEqual([[expect.stringMatching(/^cuadro\|/), [-20, -8]]]));
    fireEvent.keyDown(hoja, { key: "ArrowUp" });
    await waitFor(() => expect(Object.values(ultimo.planos!.movidos!)).toEqual([[-20, -7]]));
    fireEvent.click(screen.getByRole("button", { name: /Lo movido, a su sitio \(1\)/ }));
    await waitFor(() => expect(ultimo.planos).toBeUndefined());
    // La primera es una vista: a una lámina nueva, que es la que se mira
    const vista = de(bloques()[0]!);
    pulsar(vista[0] + 3, vista[1] + 3);
    fireEvent.change(await screen.findByLabelText("Pasar la vista a otra lámina"), { target: { value: "detalles+1" } });
    await waitFor(() => expect(document.querySelectorAll(".fila-lamina").length).toBe(antes + 1));
    expect(Object.values(ultimo.planos!.vistas!)).toEqual(["detalles+1"]);
    await waitFor(() => expect(bloques().filter((b) => de(b)[0] < 400).length).toBeGreaterThan(0));
    const suya = de(bloques()[0]!);
    pulsar(suya[0] + 3, suya[1] + 3);
    fireEvent.change(await screen.findByLabelText("Pasar la vista a otra lámina"), { target: { value: "suya" } });
    await waitFor(() => expect(document.querySelectorAll(".fila-lamina").length).toBe(antes));
    expect(ultimo.planos).toBeUndefined();
    captura.mockRestore();
  });

  it("una vista que no cabe en la lámina elegida se queda donde está, y se dice", async () => {
    Element.prototype.setPointerCapture ??= () => {};
    // Con todos los detalles puestos hay varias láminas llenas
    const inicial = { ...PROYECTO, planos: { detalles: { anadidos: DETALLES.map((x) => x.id) } } };
    render(<Pantalla cl={cliente()} inicial={inicial} />);
    const filas = () => [...document.querySelectorAll(".fila-lamina")];
    await waitFor(() => expect(filas().length).toBeGreaterThan(8));
    fireEvent.click(filas().at(-2)!);
    const hoja = await screen.findByRole("img", { name: /Detalles constructivos/ });
    fireEvent.click(screen.getByRole("button", { name: /Mover vistas y cuadros/ }));
    await waitFor(() => expect(hoja.querySelectorAll("rect.bloque").length).toBeGreaterThan(2));
    const b = hoja.querySelector("rect.bloque")!;
    const [x, y] = [Number(b.getAttribute("x")) + 3, Number(b.getAttribute("y")) + 3];
    fireEvent.pointerDown(hoja, { clientX: x, clientY: y, button: 0, pointerId: 1 });
    fireEvent.pointerUp(hoja, { clientX: x, clientY: y, button: 0, pointerId: 1 });
    fireEvent.change(await screen.findByLabelText("Pasar la vista a otra lámina"), { target: { value: "detalles-1" } });
    expect((await screen.findByText(/^No cabe en E-\d+: sigue aquí/)).textContent).toMatch(/Elija otra/);
    expect(ultimo).toEqual(inicial);
  });

  it("el cajetín propio se carga de un DXF, se queda en el navegador y se quita", async () => {
    render(<Pantalla cl={cliente()} />);
    const hoja = await screen.findByRole("img", { name: /Lámina E-01/ });
    const cargar = (bytes: Uint8Array) => {
      const f = new File([], "suyo.dxf");
      Object.defineProperty(f, "arrayBuffer", { value: async () => bytes.buffer });
      fireEvent.change(screen.getByLabelText("Fichero del cajetín"), { target: { files: [f] } });
    };
    cargar(new TextEncoder().encode("0\nSECTION\n2\nENTITIES\n0\nENDSEC\n0\nEOF\n"));
    expect((await screen.findByRole("alert")).textContent).toMatch(/ningún bloque de cajetín/);
    cargar(cajetinDePrueba(1));
    await waitFor(() => expect(hoja.querySelector("svg")!.textContent).toContain("FORMATO A2"));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("Con el suyo, de suyo.dxf")).toBeTruthy();
    // En el navegador, no en el proyecto
    expect(ultimo).toEqual(PROYECTO);
    olvidarCajetin();
    expect(cajetinGuardado()?.cajetin.ancho).toBe(140);
    fireEvent.click(screen.getByRole("button", { name: "Quitar" }));
    await waitFor(() => expect(hoja.querySelector("svg")!.textContent).not.toContain("FORMATO A2"));
    expect(localStorage.getItem("fem.cajetin")).toBeNull();
  });

  it("no se descarga nada hasta saber si es un borrador", async () => {
    let seguir = () => {};
    render(<Pantalla cl={cliente({ espera: new Promise((r) => (seguir = r)) })} />);
    await waitFor(() => expect(document.querySelectorAll(".fila-lamina").length).toBeGreaterThan(0));
    const b = () => screen.getByRole("button", { name: "PDF de todas las láminas" }) as HTMLButtonElement;
    expect(b().disabled).toBe(true);
    expect(screen.getByText("Comprobando el armado…")).toBeTruthy();
    await act(async () => seguir());
    await waitFor(() => expect(b().disabled).toBe(false));
  });

  it("los datos del cajetín y la hoja quedan en el proyecto y salen en la lámina", async () => {
    render(<Pantalla cl={cliente()} />);
    const campo = await screen.findByRole("textbox", { name: "Promotor" });
    fireEvent.change(campo, { target: { value: "Promotora de prueba" } });
    fireEvent.blur(campo);
    expect(ultimo.planos).toEqual({ promotor: "Promotora de prueba" });
    await waitFor(() => expect(document.querySelector(".hoja-plano svg")!.textContent).toContain("Promotora de prueba"));
    fireEvent.change(screen.getByRole("combobox", { name: "Formato" }), { target: { value: "A3" } });
    expect(ultimo.planos).toEqual({ promotor: "Promotora de prueba", formato: "A3" });
    fireEvent.change(screen.getByRole("combobox", { name: "Formato" }), { target: { value: "" } });
    expect(ultimo.planos).toEqual({ promotor: "Promotora de prueba" });
    // Una tabla de plumas que no vale se dice y no se guarda
    const plumas = screen.getByRole("textbox", { name: "Tabla de plumas" });
    fireEvent.change(plumas, { target: { value: "C:/x.ctb" } });
    fireEvent.blur(plumas);
    expect((await screen.findByRole("alert")).textContent).toMatch(/\.ctb/);
    expect(ultimo.planos).toEqual({ promotor: "Promotora de prueba" });
  });
});
