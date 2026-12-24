/**
 * Fase UN4 (`docs/fem3d/unidireccionales.md` §6): la chapa de un forjado colaborante, en Propiedades y en
 * la plantilla de Forjado. Se elige del catálogo; aquí se ve lo que da su ficha, se cambia su acero y,
 * si es otra, se copian los datos de la suya.
 */
import { useState } from "react";
import type { FichaChapa } from "../../../src/compilador/fisico.ts";
import { AVISO_FABRICANTE, fichaDeChapa, perfilChapa } from "../../../src/secciones/chapas.ts";
import { CAMPOS_FICHA, comoOtra, type ChapaEscrita } from "../../../src/editor/chapas.ts";
import { BloqueCalculado } from "../componentes/ficha.tsx";
import { Mas } from "../componentes/Mas.tsx";
import { Plegado } from "../componentes/Plegado.tsx";
import { NumeroCampo } from "../dibujo/Plantilla.tsx";
import { fmt } from "../fmt.ts";

const n = (v: number) => fmt(v, Number.isInteger(v) ? 0 : 3).replace(/(,\d*?)0+$/, "$1").replace(/,$/, "");

/** Un texto que se escribe al salir del campo (el nombre o la fuente de una chapa propia). */
function Texto({ etiqueta, valor, onCambio }: { etiqueta: string; valor: string; onCambio: (v: string) => void }) {
  return (
    <label className="campo campo-ancho">
      <span className="campo-nombre">{etiqueta}</span>
      <input key={valor} className="sel" aria-label={etiqueta} defaultValue={valor} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== valor && onCambio(e.target.value.trim().replace(/[{};]/g, ","))} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
    </label>
  );
}

/** m y k van juntas: con una sola no se escribe nada, y se dice cuál falta. */
function RasanteChapa({ f, onCambio }: { f: FichaChapa; onCambio: (f: FichaChapa) => void }) {
  const [v, setV] = useState<{ m?: number | undefined; k?: number | undefined }>({ m: f.m, k: f.k });
  const poner = (x: typeof v) => {
    setV(x);
    if ((x.m === undefined) !== (x.k === undefined)) return;
    const { m: _m, k: _k, deducidos: _d, ...resto } = f;
    onCambio({ ...resto, ...(x.m !== undefined && x.k !== undefined ? { m: x.m, k: x.k } : {}) });
  };
  return (
    <>
      {CAMPOS_FICHA.filter((x) => x.opcional).map((x) => (
        <NumeroCampo key={x.clave} etiqueta={x.nombre} unidad={x.unidad} ayuda={x.ayuda} valor={v[x.clave as "m" | "k"]} vacio="sin dato" onCambio={(n) => poner({ ...v, [x.clave]: n })} />
      ))}
      {(v.m === undefined) !== (v.k === undefined) && <p className="msj warn">Falta {v.m === undefined ? "m" : "k"}: van las dos juntas.</p>}
    </>
  );
}

export function DatosChapa({ c, onCambio }: { c: ChapaEscrita; onCambio: (c: ChapaEscrita) => void }) {
  const f = fichaDeChapa(c);
  if (!f) return null;
  const propia = c.ficha;
  const fabricante = perfilChapa(c.perfil)?.fabricante;
  return (
    <>
      <p className="nota">
        {propia ? "Con los datos de su ficha" : fabricante} · {n(f.peso)} kg/m² · acero de {n(c.fyp ?? f.fyp)} N/mm².
        {f.m === undefined || f.k === undefined ? " Sin m y k: el rasante quedará sin comprobar." : ""}
      </p>
      <p className="msj warn" data-testid="aviso-fabricante">{AVISO_FABRICANTE}.</p>
      {f.deducidos && (
        <Mas etiqueta="De dónde salen m y k">
          <p>
            La ficha ({f.fuente}) no publica las constantes m y k del rasante, ni el centro de gravedad. Las que usa el programa se han sacado de sus tablas de sobrecargas, que reproducen. Si el fabricante le da las suyas, escríbalas en «Datos de la chapa».
          </p>
        </Mas>
      )}
      <Plegado titulo="Datos de la chapa" valor={propia ? "los suyos" : "los de su ficha"} abierto={!!propia}>
        <div className="datos-chapa">
        {!propia && <NumeroCampo etiqueta="Acero, si es otro" unidad="N/mm²" valor={c.fyp} vacio={n(f.fyp)} onCambio={(fyp) => onCambio({ perfil: c.perfil, espesor: c.espesor, ...(fyp ? { fyp } : {}), })} />}
        {propia ? (
          <>
            <Texto etiqueta="Nombre" valor={c.perfil} onCambio={(perfil) => onCambio({ ...c, perfil })} />
            <Texto etiqueta="Fabricante y fecha" valor={propia.fuente} onCambio={(fuente) => onCambio({ ...c, ficha: { ...propia, fuente } })} />
            <div className="campos-tres de-dos">
              <NumeroCampo etiqueta="Espesor" unidad="mm" valor={c.espesor} onCambio={(v) => v && onCambio({ ...c, espesor: v })} />
              {CAMPOS_FICHA.filter((x) => !x.opcional).map((x) => (
                <NumeroCampo
                  key={x.clave}
                  etiqueta={x.nombre}
                  unidad={x.unidad}
                  ayuda={x.ayuda}
                  valor={propia[x.clave]}
                  onCambio={(v) => v && onCambio({ ...c, ficha: { ...propia, [x.clave]: v } })}
                />
              ))}
              <RasanteChapa f={propia} onCambio={(ficha) => onCambio({ ...c, ficha })} />
            </div>
          </>
        ) : (
          <>
            <BloqueCalculado titulo="Los de su ficha" filas={CAMPOS_FICHA.filter((x) => f[x.clave] !== undefined).map((x) => ({ simbolo: x.simbolo, que: x.nombre, valor: `${n(f[x.clave]!)} ${x.unidad}` }))} />
            <button type="button" className="btn" onClick={() => onCambio(comoOtra(c))}>
              Es otra chapa: escribir su ficha
            </button>
          </>
        )}
        </div>
      </Plegado>
    </>
  );
}
