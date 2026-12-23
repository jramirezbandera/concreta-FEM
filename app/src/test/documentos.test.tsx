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
import { dxfLaminas } from "../../../src/planos/dxf.ts";
import { negritaTtf, regularTtf } from "../../../src/planos/fuentes/arimoTtf.ts";
import { juegoPlanos } from "../../../src/planos/juego.ts";
import { pdfLaminas } from "../../../src/planos/pdf.ts";
import { Atendedor } from "../../../src/visor/atender.ts";
import type { Pedido } from "../../../src/visor/protocolo.ts";
import type { EstadoSesion } from "../../../src/visor/sesion.ts";
import { ContextoPaneles, useAlmacenPaneles } from "../armazon/paneles.ts";
import { ContextoVisor } from "../contexto.ts";
import { EspacioDocumentos } from "../pantallas/Documentos.tsx";
import type { ClienteSesion } from "../sesion/cliente.ts";
import type { Edicion, ProyectoAbierto } from "../sesion/useProyecto.ts";

const RAIZ = join(__dirname, "..", "..", "..");
const PROYECTO = JSON.parse(readFileSync(join(RAIZ, "ejemplos", "app", "ejemplo.json"), "utf8")) as Proyecto;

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
  it("lista las láminas y dibuja la elegida", async () => {
    render(<Pantalla cl={cliente()} />);
    const j = juegoPlanos(PROYECTO, SIN_CALCULAR);
    await waitFor(() => expect(document.querySelectorAll(".fila-lamina").length).toBe(j.laminas.length));
    expect(await screen.findByRole("img", { name: new RegExp(`Lámina ${j.laminas[0]!.numero}`) })).toBeTruthy();
    fireEvent.click(document.querySelectorAll(".fila-lamina")[1]!);
    const hoja = await screen.findByRole("img", { name: new RegExp(`Lámina ${j.laminas[1]!.numero}`) });
    expect(hoja.querySelector("svg")!.textContent).toContain(j.laminas[1]!.numero);
    // Sin calcular, todas son un borrador y se dice por qué
    await screen.findByText("El modelo no está calculado.");
    expect(screen.getAllByRole("img", { name: "Borrador" }).length).toBe(j.laminas.length);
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
      expect(screen.getByText("Forjados")).toBeTruthy();
      const forjado = [...document.querySelectorAll<HTMLElement>(".fila-lamina")].find((x) => /Superiores X · /.test(x.textContent!))!;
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
