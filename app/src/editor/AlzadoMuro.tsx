/**
 * El armado de un muro en su banco (`docs/fem3d/planos.md` §16): el mismo alzado que va en los planos
 * (`src/planos/alzadoMuro.ts`), tramo a tramo, a la escala que cabe. Un clic en una barra lleva a su campo.
 */
import { useEffect, useMemo, useState } from "react";
import type { ArmadoMuro } from "../../../src/comprobaciones/armadoMuros.ts";
import { CARAS_POR_DEFECTO } from "../../../src/comprobaciones/carasMuro.ts";
import type { Despiece } from "../../../src/comprobaciones/despieceMuros.ts";
import { carasAlzado, detalleArmado } from "../../../src/planos/alzadoMuro.ts";
import { cuerpo, partesCota, type Primitiva, type Vec2 } from "../../../src/planos/dibujo.ts";
import { MARGEN_ALZADO, trozosMuro, type MuroPlano } from "../../../src/planos/muros.ts";
import type { GeometriaParte } from "../../../src/visor/comprobaciones.ts";
import { ru } from "./CroquisArmado.tsx";
import { MandosTramo } from "./DespieceMuro.tsx";

type GeometriaMuro = Extract<GeometriaParte, { tipo: "muros" }>;

/** px por mm de papel: con ella, los textos de 1,8 mm se leen como los de la app. */
const PX = 4.4;
/** Lo que mide el banco a lo ancho, px, y lo que ocupan los lados del alzado, mm. */
const ANCHO = 580;
const LADOS = MARGEN_ALZADO + 10;
/** El alzado empieza bajo su título, que aquí lo dice la cabecera, mm. */
const DESDE = 9;

export function AlzadoMuro({ g, armado, recubrimiento, activo, d }: { g: GeometriaMuro & { despiece: NonNullable<GeometriaMuro["despiece"]> }; armado: Partial<ArmadoMuro> | undefined; recubrimiento: number; activo: string | null; d: Despiece }) {
  const [tramo, setTramo] = useState(0);
  const i = Math.min(tramo, g.tramos.length - 1);
  const caras = g.despiece.geometria.caras ?? CARAS_POR_DEFECTO;
  // El campo de un refuerzo o de un dintel lleva a su tramo
  useEffect(() => {
    const r = /^refuerzos\.(\d+)/.exec(activo ?? "")?.[1];
    const y = r === undefined ? undefined : armado?.refuerzos?.[Number(r)]?.s;
    const h = /^dinteles\.[^.]*:H(\d+)/.exec(activo ?? "")?.[1];
    const s = y ?? (h === undefined ? undefined : ([g.huecos[Number(h) - 1]?.desde, g.huecos[Number(h) - 1]?.hasta] as const));
    if (s?.[0] === undefined || s[1] === undefined) return;
    const medio = (s[0] + s[1]) / 2;
    const k = g.tramos.findIndex(([a, b]) => medio >= a - 1e-6 && medio <= b + 1e-6);
    if (k >= 0) setTramo(k);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- al cambiar de campo, no con cada tecla
  }, [activo]);
  const dibujos = useMemo(() => {
    const m = { g: g.despiece.geometria, armado: armado ?? {}, despiece: d, tramos: g.tramos, zBase: g.zBase, recubrimiento, ejes: g.despiece.ejes ?? [] } as unknown as MuroPlano;
    const [a, b] = g.tramos[i]!;
    // Lo que cabe a lo ancho; un tramo muy largo o un muro muy alto se desplaza
    const escala = Math.min(150, Math.max(40, ((b - a) * 1000) / (ANCHO / PX - LADOS), (g.alto * 1000) / 110));
    const trozos = trozosMuro(m, 1e6, escala);
    return carasAlzado(trozos[i]!).map((cara) => ({ cara, x: detalleArmado(trozos[i]!, trozos, (p) => p, cara) }));
  }, [g, armado, d, recubrimiento, i]);
  return (
    <figure className="alzado-muro" data-croquis-armado="muros" data-alzado-muro>
      <MandosTramo g={g} tramo={i} onTramo={setTramo} />
      {dibujos.map(({ cara, x }) => (
        <div key={cara ?? "las-dos"} className="am-hoja">
          {cara && <h5>Cara {caras[cara]}</h5>}
          <Dibujo primitivas={x.dibujo.primitivas} k={x.dibujo.escala / 1000} caja={x.dibujo.caja} activo={activo} titulo={`Alzado del tramo ${i + 1}${cara ? `, cara ${caras[cara]}` : ""}`} />
        </div>
      ))}
      <p className="nota">Visto desde la cara {caras.derecha}. Las flechas dicen que la parrilla va en todo el largo y en todo el alto{armado?.refuerzos?.length ? "; las de un refuerzo, a trazos, sólo su ancho" : ""}.</p>
    </figure>
  );
}

function Dibujo({ primitivas, k, caja, activo, titulo }: { primitivas: readonly Primitiva[]; k: number; caja: readonly [number, number, number, number]; activo: string | null; titulo: string }) {
  const [x0, x1, alto] = [caja[0] / k - 1, caja[2] / k + 1, -caja[1] / k + 1 - DESDE];
  const P = (q: Vec2) => `${(q[0] / k).toFixed(2)} ${(-q[1] / k).toFixed(2)}`;
  const texto = (t: Extract<Primitiva, { tipo: "texto" }>, key: string) => {
    const dy = t.anclaV === "medio" ? t.h / 2 : t.anclaV === "arriba" ? t.h : 0;
    return (
      <text key={key} transform={`translate(${P(t.p)})${t.giro ? ` rotate(${-t.giro})` : ""}`} y={dy} style={{ fontSize: `${cuerpo(t.h)}px` }} textAnchor={t.anclaH === "centro" ? "middle" : t.anclaH === "derecha" ? "end" : "start"} fontWeight={t.negrita ? 700 : undefined}>
        {t.texto}
      </text>
    );
  };
  return (
    <svg viewBox={`${x0} ${DESDE} ${x1 - x0} ${alto}`} style={{ width: (x1 - x0) * PX, height: alto * PX }} role="img" aria-label={titulo}>
      {primitivas.map((p, n) => {
        const ruta = p.de?.tipo === "armado" ? p.de.ruta : undefined;
        const de = { ...(ruta ? { ...ru(activo, [ruta]), "data-grupo": ruta.split(".")[0] } : {}), "data-capa": p.capa };
        if (p.tipo === "linea")
          return (
            <g key={n} className="am" {...de}>
              {ruta && <path d={`M${p.puntos.map(P).join("L")}${p.cerrada ? "Z" : ""}`} className="am-toque" />}
              <path d={`M${p.puntos.map(P).join("L")}${p.cerrada ? "Z" : ""}`} />
            </g>
          );
        if (p.tipo === "circulo") return <g key={n} className="am" {...de}><circle cx={p.c[0] / k} cy={-p.c[1] / k} r={p.r / k} /></g>;
        if (p.tipo === "texto") return <g key={n} className="am" {...de}>{texto(p, "t")}</g>;
        if (p.tipo !== "cota") return null;
        const c = partesCota(p, k);
        return (
          <g key={n} className="am" {...de}>
            {c.lineas.map((l, j) => <path key={j} d={`M${l.map(P).join("L")}`} />)}
            {texto(c.texto, "t")}
          </g>
        );
      })}
    </svg>
  );
}
