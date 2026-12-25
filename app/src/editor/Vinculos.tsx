/**
 * Los vínculos de una pieza como controles dibujados (interfaz v5, §3.4), en su ficha y en las
 * plantillas de dibujo: la base de un pilar o un muro, lo que sujeta un apoyo y las uniones de los
 * extremos de una viga o una barra. Escriben las mismas celdas que la tabla («articulado», «001000»).
 */
import type { ReactNode } from "react";
import type { Seis } from "../../../src/motor/modelo.ts";
import type { Fila } from "../../../src/editor/celdas.ts";
import { COARTADOS } from "../../../src/editor/dibujo/piezas.ts";
import { textoCoartados } from "../../../src/editor/resumenObjeto.ts";
import { DEF_TABLAS, type Contexto, type NombreTabla } from "../../../src/editor/tablas.ts";
import { Grupo } from "../componentes/Grupo.tsx";
import { Mas } from "../componentes/Mas.tsx";

/** El símbolo de un vínculo, como en un esquema de estructuras. */
function Simbolo({ que }: { que: "empotrado" | "articulado" | "ninguno" | "uz" | "losa" }) {
  const suelo = (y: number) => (
    <>
      <path d={`M5 ${y}h22`} />
      <path d={`M8 ${y}l-3 4M13 ${y}l-3 4M18 ${y}l-3 4M23 ${y}l-3 4`} strokeWidth={1} />
    </>
  );
  return (
    <svg width="32" height="28" viewBox="0 0 32 28" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {que === "empotrado" && (
        <>
          <path d="M16 3v18" strokeWidth={3} />
          {suelo(21)}
        </>
      )}
      {que === "articulado" && (
        <>
          <path d="M16 3v5" strokeWidth={3} />
          <path d="M16 10l6 11H10z" />
          {suelo(21)}
        </>
      )}
      {que === "uz" && (
        <>
          <path d="M16 3v3" strokeWidth={3} />
          <path d="M16 8l6 9H10z" />
          <circle cx="12.5" cy="19.5" r="1.8" />
          <circle cx="19.5" cy="19.5" r="1.8" />
          <path d="M5 23h22" />
        </>
      )}
      {que === "ninguno" && (
        <>
          <path d="M16 3v13" strokeWidth={3} />
          <path d="M4 17h24M4 22h24" />
        </>
      )}
      {que === "losa" && (
        <>
          <path d="M16 3v12" strokeWidth={3} />
          <path d="M3 16h26v5H3z" />
          <path d="M7 24h2M13 24h2M19 24h2M25 24h1" strokeWidth={1} />
        </>
      )}
    </svg>
  );
}

function Opcion({ activa, onClick, simbolo, children, clave }: { activa: boolean; onClick: () => void; simbolo: ReactNode; children: ReactNode; clave?: string }) {
  return (
    <button type="button" role="radio" aria-checked={activa} data-clave={activa ? clave : undefined} onClick={onClick}>
      {simbolo}
      <span>{children}</span>
    </button>
  );
}

const TEXTO_BASE: Readonly<Record<string, readonly [string, string]>> = {
  empotrado: ["Empotrada", "No se desplaza ni gira: lleva momento a la cimentación."],
  articulado: ["Articulada", "No se desplaza, pero gira: sin momento en la cimentación."],
  ninguno: ["Apeada", "Nace sobre una viga, un forjado, un muro u otro pilar."],
  losa: ["En la losa", "Se apoya en la losa de cimentación, que va sobre el terreno."],
};

/** La base de un pilar o un muro. La de por defecto (empotrada, o en la losa de cimentación de debajo) se guarda vacía, como en la tabla. */
export function BaseVinculo({ tabla, fila, ctx, escribir, errores }: { tabla: NombreTabla; fila: Fila; ctx: Contexto; escribir: (clave: string, valor: string) => void; errores: Readonly<Record<string, string>> }) {
  const opciones = DEF_TABLAS[tabla].columnas.find((c) => c.clave === "base")?.opciones?.(ctx, fila) ?? [];
  const enLosa = /losa/.test(opciones.find((o) => o.valor === "")?.texto ?? "");
  const defecto = enLosa ? "losa" : "empotrado";
  const valor = (fila.base ?? "").trim() || defecto;
  return (
    <div className="v5-vinculo">
      <Grupo rol="radiogroup" etiqueta="Base" className="v5-simbolos">
        {[...(enLosa ? ["losa"] : []), "empotrado", "articulado", "ninguno"].map((v) => (
          <Opcion key={v} activa={valor === v} clave="base" onClick={() => escribir("base", v === defecto ? "" : v)} simbolo={<Simbolo que={v as "losa"} />}>
            {TEXTO_BASE[v]![0]}
          </Opcion>
        ))}
      </Grupo>
      {errores.base ? <p className="error">{errores.base}</p> : <p className="v5-ayuda">{TEXTO_BASE[valor]?.[1] ?? valor}</p>}
    </div>
  );
}

/**
 * De dónde nace un muro de fábrica: del cimiento o de otra pieza. Sin «empotrada» ni «articulada», porque
 * no lleva momento a su base (FA-a): las dos son lo mismo en él.
 */
export function BaseFabrica({ fila, escribir, errores }: { fila: Fila; escribir: (clave: string, valor: string) => void; errores: Readonly<Record<string, string>> }) {
  const apeado = (fila.base ?? "").trim() === "ninguno";
  return (
    <div className="v5-vinculo">
      <Grupo rol="radiogroup" etiqueta="Arranque" className="v5-simbolos">
        <Opcion activa={!apeado} clave="base" onClick={() => apeado && escribir("base", "")} simbolo={<Simbolo que="articulado" />}>
          En el cimiento
        </Opcion>
        <Opcion activa={apeado} clave="base" onClick={() => escribir("base", "ninguno")} simbolo={<Simbolo que="ninguno" />}>
          Sobre otra pieza
        </Opcion>
      </Grupo>
      {errores.base ? <p className="error">{errores.base}</p> : <p className="v5-ayuda">{apeado ? "Nace sobre un forjado, una viga u otro muro, que recibe su peso y sus cargas." : "Baja a la cimentación sin momento."}</p>}
    </div>
  );
}

const PRESETS: readonly (readonly [keyof typeof COARTADOS, string, "empotrado" | "articulado" | "uz"])[] = [
  ["empotrado", "Empotrado", "empotrado"],
  ["articulado", "Articulado", "articulado"],
  ["uz", "Sólo vertical", "uz"],
];
const GDL = ["ux", "uy", "uz", "rx", "ry", "rz"] as const;
const EJES = ["X", "Y", "Z"] as const;

/** Lo que sujeta un apoyo: los tres típicos y, en «Uno a uno», los seis movimientos. */
export function ControlCoartados({ valor, onCambio, clave }: { valor: Seis<boolean>; onCambio: (v: Seis<boolean>) => void; clave?: string }) {
  const preset = PRESETS.find(([k]) => COARTADOS[k].every((x, i) => x === valor[i]))?.[0];
  const alternar = (i: number) => onCambio(valor.map((x, j) => (j === i ? !x : x)) as unknown as Seis<boolean>);
  const texto = textoCoartados(valor);
  return (
    <div className="v5-vinculo">
      <Grupo rol="radiogroup" etiqueta="coacciona" className="v5-simbolos">
        {PRESETS.map(([k, nombre, s]) => (
          <Opcion key={k} activa={preset === k} clave={clave} onClick={() => onCambio(COARTADOS[k])} simbolo={<Simbolo que={s} />}>
            {nombre}
          </Opcion>
        ))}
      </Grupo>
      <div className="v5-gdl" role="group" aria-label="GDL coartados">
        {(["No se desplaza en", "No gira alrededor de"] as const).map((t, fila) => (
          <div key={t}>
            <span>{t}</span>
            {EJES.map((e, k) => {
              const i = fila * 3 + k;
              return (
                <button key={e} type="button" aria-label={GDL[i]} aria-pressed={valor[i]} data-clave={clave && !preset && i === 0 ? clave : undefined} onClick={() => alternar(i)}>
                  {e}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <p className="v5-ayuda">{preset ? "En los ejes de la planta: X, Y y Z hacia arriba." : `${texto.charAt(0).toUpperCase()}${texto.slice(1)}. En los ejes de la planta.`}</p>
    </div>
  );
}

/** «111000» → seis booleanos; null si no son seis cifras. */
const seis = (t: string): Seis<boolean> | null => (/^[01]{6}$/.test(t.trim()) ? ([...t.trim()].map((c) => c === "1") as unknown as Seis<boolean>) : null);

/** Lo que sujeta un apoyo del modelo (la celda `coartados`). */
export function CoartadosFicha({ fila, escribir, errores }: { fila: Fila; escribir: (clave: string, valor: string) => void; errores: Readonly<Record<string, string>> }) {
  return (
    <>
      <ControlCoartados clave="coartados" valor={seis(fila.coartados ?? "") ?? COARTADOS.uz} onCambio={(v) => escribir("coartados", v.map((x) => (x ? "1" : "0")).join(""))} />
      {errores.coartados && <p className="error">{errores.coartados}</p>}
    </>
  );
}

/** Los extremos de una viga o una barra, dibujados: empotrado (cuadrado), articulado (círculo) u otra unión (rombo). Un clic en uno lo cambia. */
export function UnionesEsquema({ fila, escribir }: { fila: Fila; escribir: (clave: string, valor: string) => void }) {
  const extremo = (clave: "libInicio" | "libFin", x: number, nombre: string) => {
    const v = (fila[clave] ?? "").trim();
    const giros = v.slice(4) === "11";
    const rigida = !v || /^0+$/.test(v);
    return (
      <g className="v5-union" onClick={() => escribir(clave, rigida ? "000011" : "")}>
        <title>{`${nombre}: un clic lo ${rigida ? "articula" : "empotra"}`}</title>
        <rect x={x - 16} y={4} width={32} height={36} fill="transparent" stroke="none" />
        {rigida ? <rect x={x - 5} y={17} width={10} height={10} className="v5-union-rigida" /> : giros ? <circle cx={x} cy={22} r={5.5} className="v5-union-libre" /> : <path d={`M${x} 15l7 7-7 7-7-7z`} className="v5-union-otra" />}
        <text x={x} y={52} textAnchor={x < 100 ? "start" : "end"} dx={x < 100 ? -16 : 16}>
          {nombre}
        </text>
      </g>
    );
  };
  return (
    <div className="v5-vinculo">
      <svg className="v5-uniones" viewBox="0 0 304 58" role="img" aria-label="Uniones de los extremos">
        <path d="M20 6v32M284 6v32" className="v5-union-nudo" />
        <path d="M32 22h240" className="v5-union-pieza" />
        {extremo("libInicio", 34, "Inicio")}
        {extremo("libFin", 270, "Fin")}
      </svg>
      <Mas>
        <p className="v5-ayuda">Empotrada: pasa el momento a lo que llega al nudo. Articulada: gira sin pasar momento. El inicio es el primer punto con que se dibujó.</p>
      </Mas>
    </div>
  );
}
