/**
 * Worker de las estampas del inicio: lee cada proyecto y hace su sólido fuera del hilo principal (~1 s
 * en el edificio de 7 plantas). Una por mensaje, sin el núcleo de cálculo.
 */
import { hacerEstampa, type Estampa } from "./estampa.ts";

export type PedidoEstampa = { texto: string };
export type RespuestaEstampa = { estampa: Estampa | null };

interface AmbitoWorker {
  onmessage: ((e: MessageEvent<PedidoEstampa>) => void) | null;
  postMessage(m: RespuestaEstampa, transferir?: Transferable[]): void;
}

const ambito = globalThis as unknown as AmbitoWorker;

ambito.onmessage = (e) => {
  const { texto } = e.data;
  try {
    const estampa = hacerEstampa(texto);
    ambito.postMessage({ estampa }, estampa ? [estampa.triangulos.buffer, estampa.tipo.buffer, estampa.aristas.buffer] : []);
  } catch {
    // Un proyecto a medias que el dibujo no admite: sale sin estampa, y se abre igual
    ambito.postMessage({ estampa: null });
  }
};
