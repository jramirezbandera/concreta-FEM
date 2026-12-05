/**
 * La forma de una sección en su plano, para dibujarla: el sólido del 3D (`visor/solido.ts`) y la huella
 * de los pilares de acero en planta (`agente/render/modelo.ts`). Sale del visor para que la planta no
 * dependa de él.
 */
import type { Seccion, Vec2 } from "../compilador/fisico.ts";

/** Lados del polígono de una sección circular. */
export const LADOS_CIRCULO = 32;
/** Lado de la barra fina de una sección sin forma, m. */
export const LADO_SIN_FORMA = 0.05;

/**
 * Polígono de una sección (antihorario) en (v, u): v según el ancho b, u según el canto h, con su
 * caja centrada en el origen. Con el área de la sección (cabecera); null si no se puede dibujar.
 * Una sección hueca (un tubo, el cajón de dos UPN) lleva además su `hueco`, en sentido horario.
 */
export function formaSeccion(s: Seccion): { poligono: Vec2[]; hueco?: Vec2[]; h: number; b: number; sinForma: boolean } | null {
  const rect = (b: number, h: number): Vec2[] => [
    [-b / 2, -h / 2],
    [b / 2, -h / 2],
    [b / 2, h / 2],
    [-b / 2, h / 2],
  ];
  switch (s.forma) {
    case "rectangular":
      return s.b > 0 && s.h > 0 ? { poligono: rect(s.b, s.h), h: s.h, b: s.b, sinForma: false } : null;
    case "circular": {
      if (!(s.D > 0)) return null;
      const n = LADOS_CIRCULO;
      const r = (s.D / 2) * Math.sqrt(Math.PI / ((n / 2) * Math.sin((2 * Math.PI) / n)));
      return { poligono: Array.from({ length: n }, (_, i) => [r * Math.cos((2 * Math.PI * i) / n), r * Math.sin((2 * Math.PI * i) / n)] as Vec2), h: s.D, b: s.D, sinForma: false };
    }
    case "I": {
      const [h, b, tf] = [s.perfil.h * 1e-3, s.perfil.b * 1e-3, s.perfil.tf * 1e-3];
      if (!(h > 2 * tf && b > 0 && tf > 0)) return null;
      // El alma que da el área del catálogo (sin acuerdos)
      const twA = (s.perfil.A * 1e-4 - 2 * b * tf) / (h - 2 * tf);
      const tw = twA > 0 && twA <= b ? twA : s.perfil.tw * 1e-3;
      const [B, H, w] = [b / 2, h / 2, tw / 2];
      return {
        poligono: [
          [-B, -H],
          [B, -H],
          [B, -H + tf],
          [w, -H + tf],
          [w, H - tf],
          [B, H - tf],
          [B, H],
          [-B, H],
          [-B, H - tf],
          [-w, H - tf],
          [-w, -H + tf],
          [-B, -H + tf],
        ],
        h,
        b,
        sinForma: false,
      };
    }
    case "perfil": {
      // Las medidas del catálogo, con el espesor que da su área (sin acuerdos ni radios de esquina)
      const [h, b, tf, tw, A] = [s.perfil.h * 1e-3, s.perfil.b * 1e-3, s.perfil.tf * 1e-3, s.perfil.tw * 1e-3, s.perfil.A * 1e-4];
      if (!(h > 0 && b > 0 && tf > 0 && tw > 0 && A > 0)) return null;
      const [B, H] = [b / 2, h / 2];
      const horario = (p: Vec2[]) => [...p].reverse();
      switch (s.serie) {
        case "CHS": {
          const n = LADOS_CIRCULO;
          const k = Math.sqrt(Math.PI / ((n / 2) * Math.sin((2 * Math.PI) / n)));
          // El radio interior que da el área (el del catálogo, si no sale)
          const ri2 = H * H - A / Math.PI;
          const ri = ri2 > 0 && ri2 < H * H ? Math.sqrt(ri2) : H - tw;
          const aro = (r: number) => Array.from({ length: n }, (_, i) => [k * r * Math.cos((2 * Math.PI * i) / n), k * r * Math.sin((2 * Math.PI * i) / n)] as Vec2);
          return { poligono: aro(H), ...(ri > 0 ? { hueco: horario(aro(ri)) } : {}), h, b, sinForma: false };
        }
        case "SHS":
        case "RHS":
        case "2UPN": {
          // Paredes k·tw y k·tf con el área de la tabla: 4·tw·tf·k² − 2·(b·tf + h·tw)·k + A = 0
          const m = b * tf + h * tw;
          const disc = m * m - 4 * tw * tf * A;
          const k = disc >= 0 ? (m - Math.sqrt(disc)) / (4 * tw * tf) : 1;
          const [ew, ef] = k > 0 && 2 * k * tw < b && 2 * k * tf < h ? [k * tw, k * tf] : [tw, tf];
          return { poligono: rect(b, h), ...(2 * ew < b && 2 * ef < h ? { hueco: horario(rect(b - 2 * ew, h - 2 * ef)) } : {}), h, b, sinForma: false };
        }
        case "UPN": {
          // El alma, a la izquierda, con el espesor que da el área
          const twA = (A - 2 * b * tf) / (h - 2 * tf);
          const w = twA > 0 && twA <= b ? twA : tw;
          if (!(h > 2 * tf)) return null;
          return {
            poligono: [
              [-B, -H],
              [B, -H],
              [B, -H + tf],
              [-B + w, -H + tf],
              [-B + w, H - tf],
              [B, H - tf],
              [B, H],
              [-B, H],
            ],
            h,
            b,
            sinForma: false,
          };
        }
        case "L": {
          // Lados b y h con el espesor que da el área: t·(b + h − t) = A
          const disc = (b + h) ** 2 - 4 * A;
          const tA = disc >= 0 ? (b + h - Math.sqrt(disc)) / 2 : tw;
          const t = tA > 0 && tA < Math.min(b, h) ? tA : tw;
          return {
            poligono: [
              [-B, -H],
              [B, -H],
              [B, -H + t],
              [-B + t, -H + t],
              [-B + t, H],
              [-B, H],
            ],
            h,
            b,
            sinForma: false,
          };
        }
      }
      return null;
    }
    case "T": {
      const { bf, hf, bw, h } = s;
      if (!(bf > 0 && hf > 0 && bw > 0 && h > hf)) return null;
      const H = h / 2;
      return {
        poligono: [
          [-bw / 2, -H],
          [bw / 2, -H],
          [bw / 2, H - hf],
          [bf / 2, H - hf],
          [bf / 2, H],
          [-bf / 2, H],
          [-bf / 2, H - hf],
          [-bw / 2, H - hf],
        ],
        h,
        b: bf,
        sinForma: false,
      };
    }
    case "general":
      if (s.b !== undefined && s.h !== undefined && s.b > 0 && s.h > 0) return { poligono: rect(s.b, s.h), h: s.h, b: s.b, sinForma: false };
      return { poligono: rect(LADO_SIN_FORMA, LADO_SIN_FORMA), h: LADO_SIN_FORMA, b: LADO_SIN_FORMA, sinForma: true };
  }
}

