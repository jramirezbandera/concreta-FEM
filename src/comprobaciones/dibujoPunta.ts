/**
 * CO4-9: la punta de un muro, dibujada: su área cargada y el contorno a una distancia de sus caras, abierto
 * hacia el muro (el perímetro crítico, a 2·d, y los de cercos). La planta, el 3D, el alzado y los planos
 * usan el mismo.
 */
import type { Vec2 } from "../compilador/fisico.ts";
import type { PuntaDibujada } from "./punzonamiento.ts";

const en = (p: PuntaDibujada, s: number, t: number): Vec2 => [p.punto[0] + s * p.u[0] - t * p.u[1], p.punto[1] + s * p.u[1] + t * p.u[0]];

/** El área cargada: el espesor del muro y lo que cuenta a lo largo de él desde la punta. */
export const huellaPunta = (p: PuntaDibujada): Vec2[] => [en(p, 0, -p.espesor / 2), en(p, p.lado, -p.espesor / 2), en(p, p.lado, p.espesor / 2), en(p, 0, p.espesor / 2)];

/** El contorno a `r` m de las caras: una cara del muro, el arco, el frente, el otro arco y la otra cara. */
export function contornoPunta(p: PuntaDibujada, r: number, trozos = 8): Vec2[] {
  const b = p.espesor / 2;
  const q: Vec2[] = [en(p, p.lado, b + r)];
  for (let i = 0; i <= trozos; i++) {
    const t = (i * Math.PI) / (2 * trozos);
    q.push(en(p, -r * Math.sin(t), b + r * Math.cos(t)));
  }
  for (let i = trozos; i >= 0; i--) {
    const t = (i * Math.PI) / (2 * trozos);
    q.push(en(p, -r * Math.sin(t), -b - r * Math.cos(t)));
  }
  q.push(en(p, p.lado, -b - r));
  return q;
}

/** El centro de la punta en su frente. */
export const centroPunta = (p: PuntaDibujada): Vec2 => en(p, p.lado / 2, 0);
