/**
 * MU5 (§16 de `docs/fem3d/muros.md`): el cuadro de despiece de un muro o de su zapata corrida. Cada
 * posición con su marca, su forma (a escala, con lo que mide cada tramo en cm), su Ø, cuántas hay, su
 * largo, el total y los kg; al pie, el acero por diámetro. Sigue a lo que se escribe en el armado, y la
 * posición del campo con el foco se resalta.
 */
import type { Despiece, FormaBarra, PosicionDespiece } from "../../../src/comprobaciones/despieceMuros.ts";
import type { ReactNode } from "react";
import { fmt } from "../fmt.ts";

/** La forma de una barra, en un recuadro de w × h px: sus tramos con su largo en cm. */
export function Forma({ f, papel }: { f: FormaBarra; papel: PosicionDespiece["papel"] }) {
  if (papel === "cercos") return <span className="txt">cerco, {fmt(f.tramos[0]! * 100, 0)} cm de desarrollo</span>;
  // La dirección de cada tramo, girando a la izquierda (arriba en el dibujo) con cada giro; el más largo, en horizontal
  const mayor = f.tramos.indexOf(Math.max(...f.tramos));
  let ang = -f.giros.slice(0, mayor).reduce((a, x) => a + x, 0);
  const dirs = f.tramos.map((_, i) => {
    const d: [number, number] = [Math.cos(ang), Math.sin(ang)];
    ang += f.giros[i] ?? 0;
    return d;
  });
  // La escala, de lo que mide de verdad; cada tramo, al menos de 6 px (una patilla se ve)
  const extension = (k: number, minimo: number) => {
    const p: [number, number][] = [[0, 0]];
    f.tramos.forEach((l, i) => {
      const [x, y] = p[p.length - 1]!;
      const d = Math.max(l * k, minimo);
      p.push([x + d * dirs[i]![0], y + d * dirs[i]![1]]);
    });
    return p;
  };
  const real = extension(1, 0);
  const [rx, ry] = [Math.max(...real.map((q) => q[0])) - Math.min(...real.map((q) => q[0])), Math.max(...real.map((q) => q[1])) - Math.min(...real.map((q) => q[1]))];
  // Doblada en planta (una U de un núcleo), más alta
  const [w, h] = [150, ry > 0.15 * rx ? 64 : 34];
  const [anchoUtil, altoUtil] = [w - 44, h - 18];
  let k = Math.min(anchoUtil / Math.max(rx, 1e-6), altoUtil / Math.max(ry, 1e-6));
  let p = extension(k, 6);
  // Con los mínimos puede pasarse: se encoge hasta caber
  for (let i = 0; i < 4; i++) {
    const [ex, ey] = [Math.max(...p.map((q) => q[0])) - Math.min(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1])) - Math.min(...p.map((q) => q[1]))];
    const c = Math.min(anchoUtil / Math.max(ex, 1e-6), altoUtil / Math.max(ey, 1e-6), 1);
    if (c >= 1) break;
    k *= c;
    p = extension(k, 6);
  }
  const [x0, x1, y0, y1] = [Math.min(...p.map((q) => q[0])), Math.max(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[1]))];
  const [ox, oy] = [(w - (x1 - x0)) / 2 - x0, (h - (y1 - y0)) / 2 + y1 + 4];
  const pts = p.map((q): [number, number] => [ox + q[0], oy - q[1]]);
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Forma de la barra" className="despiece-forma">
      <polyline points={pts.map((q) => q.join(",")).join(" ")} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" />
      {f.tramos.map((l, i) => {
        const [a, b] = [pts[i]!, pts[i + 1]!];
        const largo = Math.hypot(b[0] - a[0], b[1] - a[1]);
        // Un tramo largo, rotulado a su lado; uno corto (una patilla), junto a su punta, hacia fuera de la barra
        if (largo >= 20) {
          const [nx, ny] = [(a[1] - b[1]) / largo, (b[0] - a[0]) / largo];
          const lado = ny <= 0 ? 1 : -1;
          return (
            <text key={i} x={(a[0] + b[0]) / 2 + 7 * nx * lado} y={(a[1] + b[1]) / 2 + 7 * ny * lado + 4} textAnchor="middle" fontSize={11} fill="currentColor">
              {fmt(l * 100, 0)}
            </text>
          );
        }
        const fuera = i === 0 ? -1 : i === f.tramos.length - 1 ? 1 : 0;
        if (!fuera) return null;
        // Más allá de la punta, en la dirección del tramo
        const q = fuera < 0 ? a : b;
        const [dx, dy] = [((b[0] - a[0]) / (largo || 1)) * fuera, ((b[1] - a[1]) / (largo || 1)) * fuera];
        const horizontal = Math.abs(dx) >= Math.abs(dy);
        return (
          <text
            key={i}
            x={horizontal ? q[0] + 3 * Math.sign(dx) : q[0]}
            y={horizontal ? q[1] + 4 : dy < 0 ? q[1] - 3 : q[1] + 11}
            textAnchor={horizontal ? (dx < 0 ? "end" : "start") : "middle"}
            fontSize={11}
            fill="currentColor"
          >
            {fmt(l * 100, 0)}
          </text>
        );
      })}
    </svg>
  );
}

const resaltada = (origen: string, activo: string | null) => !!activo && (origen === activo || activo.startsWith(`${origen}.`) || origen.startsWith(`${activo}.`));

/** El despiece barra a barra, plegado bajo el croquis: lo que manda es el dibujo del armado. */
export function DespiecePlegado({ children }: { children: ReactNode }) {
  return (
    <details className="dm-todo" data-despiece-plegado>
      <summary>Despiece barra a barra</summary>
      {children}
    </details>
  );
}

export function CuadroDespiece({ d, activo, vacio }: { d: Despiece; activo: string | null; vacio: string }) {
  return (
    <div className="despiece-cuadro" data-cuadro-despiece>
      {d.posiciones.length > 0 ? (
        <table className="tb despiece-tabla">
          <thead>
            <tr>
              <th>Pos.</th>
              <th className="txt">Armadura</th>
              <th className="txt">Forma (cm)</th>
              <th>Ø</th>
              <th>Nº</th>
              <th>Largo (m)</th>
              <th>Total (m)</th>
              <th>kg</th>
            </tr>
          </thead>
          <tbody>
            {d.posiciones.map((p) => {
              const f = d.medicion[p.marca - 1]!;
              return (
                <tr key={p.marca} data-on={resaltada(p.origen, activo) || undefined} data-posicion={p.papel}>
                  <td>{p.marca}</td>
                  <td className="txt">{p.que}</td>
                  <td>
                    <Forma f={p.forma} papel={p.papel} />
                  </td>
                  <td>{p.diametro}</td>
                  <td>{p.n}</td>
                  <td>{fmt(p.largo, 2)}</td>
                  <td>{fmt(f.total, 2)}</td>
                  <td>{fmt(f.kg, 1)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            {d.acero.porDiametro.map((x) => (
              <tr key={x.diametro}>
                <td colSpan={7} className="txt">
                  Ø{x.diametro}
                </td>
                <td>{fmt(x.kg, 1)}</td>
              </tr>
            ))}
            <tr>
              <td colSpan={7} className="txt">
                Total
              </td>
              <td>{fmt(d.acero.total, 1)}</td>
            </tr>
          </tfoot>
        </table>
      ) : (
        <p className="nota">{vacio}</p>
      )}
      {d.avisos.map((a) => (
        <p key={a} className="msj warn" data-aviso-despiece>
          {a}
        </p>
      ))}
    </div>
  );
}
