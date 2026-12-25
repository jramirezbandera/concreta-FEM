/**
 * Las estampas que pide la pantalla de inicio: un worker mientras hay alguna por hacer, y lo ya hecho
 * guardado mientras dura la página (volver al inicio no las rehace). La clave lleva la revisión del proyecto,
 * así que uno cambiado se vuelve a dibujar.
 */
import { useEffect, useState } from "react";
import type { Estampa } from "./estampa.ts";
import type { PedidoEstampa, RespuestaEstampa } from "./estampa.worker.ts";

const hechas = new Map<string, Promise<Estampa | null>>();
/** Lo que falta por dibujar, de una en una: la de la portada y, después, de la más corta a la más larga (un edificio grande no hace esperar a los demás). */
const cola: { texto: string; portada: boolean; res: (e: Estampa | null) => void }[] = [];
let actual: ((e: Estampa | null) => void) | null = null;
let worker: Worker | null = null;
let reposo: ReturnType<typeof setTimeout> | undefined;

function cerrar(): void {
  clearTimeout(reposo);
  worker?.terminate();
  worker = null;
  actual?.(null);
  actual = null;
}

function seguir(): void {
  if (actual) return;
  clearTimeout(reposo);
  if (!cola.length) {
    // Sin nada que hacer un rato, se cierra y suelta su memoria
    if (worker) reposo = setTimeout(cerrar, 3_000);
    return;
  }
  if (!worker) {
    worker = new Worker(new URL("./estampa.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<RespuestaEstampa>) => {
      actual?.(e.data.estampa);
      actual = null;
      seguir();
    };
    // Si se cae con uno, ése se queda sin dibujo y sigue con los demás
    worker.onerror = () => {
      cerrar();
      seguir();
    };
  }
  cola.sort((a, b) => Number(b.portada) - Number(a.portada) || a.texto.length - b.texto.length);
  const x = cola.shift()!;
  actual = x.res;
  worker.postMessage({ texto: x.texto } satisfies PedidoEstampa);
}

function hacer(texto: string, portada: boolean): Promise<Estampa | null> {
  // Sin workers (jsdom en las pruebas): sin dibujo
  if (typeof Worker === "undefined") return Promise.resolve(null);
  return new Promise((res) => {
    cola.push({ texto, portada, res });
    seguir();
  });
}

/** La estampa de `clave`: `undefined` mientras se hace, null si no hay (no es válido, o sin worker). */
export function useEstampa(clave: string, cargar: () => Promise<string | null>, portada = false): Estampa | null | undefined {
  const [r, setR] = useState<{ clave: string; estampa: Estampa | null } | null>(null);
  useEffect(() => {
    let vivo = true;
    let p = hechas.get(clave);
    if (!p) {
      p = cargar().then((t) => (t === null ? null : hacer(t, portada)), () => null);
      hechas.set(clave, p);
      // Lo que no salió (un ejemplo sin conexión, un fallo del worker) no se recuerda
      void p.then((e) => {
        if (!e) hechas.delete(clave);
      });
    }
    void p.then((estampa) => {
      if (vivo) setR({ clave, estampa });
    });
    return () => {
      vivo = false;
    };
    // `cargar` es otra función en cada pintado; lo que cambia de verdad es la clave
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave]);
  return r?.clave === clave ? r.estampa : undefined;
}
