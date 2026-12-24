/**
 * Dos partes de la ficha de un forjado en Propiedades (2026-10-28, a petición del usuario: los
 * multiplicadores «no se entienden ni se sabe cómo cambiarlos» y el peso propio «se podría calcular»):
 *
 * - el peso propio: cómo sale el pp que se usa (el hormigón y el casetón o la bovedilla, con sus
 *   números) y, si hay uno escrito, que manda él y cómo volver al calculado. Desde la revisión del
 *   usuario del 2026-11-05: qué manda (el pp escrito, el relleno dado o el estimado) y su
 *   procedencia, que lo estimado es un peso específico aparente equivalente de predimensionamiento,
 *   y, en un reticular con ábacos, su peso medio, sólo como dato;
 * - la rigidez del aligerado de un reticular: «calculada» (los ocho multiplicadores que usa el cálculo,
 *   con su nombre) o «la mía» (los ocho, rellenos con los calculados para cambiar el que se quiera).
 *
 * Lo que escriben va por `escribir`, como un campo más (un paso de deshacer).
 */
import { Mas } from "../componentes/Mas.tsx";
import { Plegado } from "../componentes/Plegado.tsx";
import { abacosLosa, ladosAbacos, pilaresEnLosa } from "../../../src/compilador/abacos.ts";
import { fijarAbacosPilares, toleranciaAbacos } from "../../../src/editor/abacos.ts";
import { desnivelEnrasado, forjadosParaEnrasar, type Enrase } from "../../../src/editor/desnivel.ts";
import { useVisor } from "../contexto.ts";
import { useEffect, useMemo, useState } from "react";
import { gammaMaterial } from "../../../src/agente/sensatez.ts";
import { pesoMedioConMacizo } from "../../../src/compilador/pesoForjado.ts";
import { longitudCaracteristica } from "../../../src/compilador/cimentacion.ts";
import { MALLA_CIMENTACION } from "../../../src/compilador/fisico.ts";
import { materialElastico } from "../../../src/compilador/secciones.ts";
import { fraccionAbacos, MULTIPLICADORES, rigidezAligerado, textoMultiplicadores, type RigidezAligerado } from "../../../src/editor/ficha.ts";
import { desglosePesoFila, leerBalasto, leerProcedencia, ppObligatorio, tipologiaFila, type Contexto } from "../../../src/editor/tablas.ts";
import { leerNumero, type Fila } from "../../../src/editor/celdas.ts";
import type { MultiplicadoresLamina } from "../../../src/elementos/lamina.ts";
import { Grupo } from "../componentes/Grupo.tsx";
import { baseDeLosa, barrasDeBorrador, borradorDe, DIAMETROS_BASE, NOMBRE_ARMADURA, ponerBaseLosa, SEPARACIONES_BASE, soltarBaseLosa, type BorradorBase } from "../../../src/editor/baseLosa.ts";
import { ARMADURAS_FORJADO } from "../../../src/comprobaciones/armado.ts";
import { useAlCambiar } from "./useAlCambiar.ts";

/** Un número a la española con `d` decimales como mucho («0,126», «25»). */
const n = (v: number, d = 3) => String(Number(v.toFixed(d))).replace(".", ",");

interface Props {
  /** El forjado (para sus ábacos ya resueltos en el modelo). */
  id?: string;
  fila: Fila;
  ctx: Contexto;
  /** Escribe un campo de la fila (como si se tecleara). */
  escribir: (clave: string, valor: string) => void;
  /** El error del último intento en cada campo. */
  errores: Readonly<Record<string, string>>;
}

// ─── Ábacos en los pilares ──────────────────────────────────────────────────────────────────────

/**
 * AC: los ábacos de «ábacos en pilares» siguen a sus pilares y no se eligen uno a uno; «Fijar como
 * polígonos» los deja en la columna «ábacos» tal como los calcula el compilador (`fijarAbacosPilares`).
 * Dice a cuántos pilares va la medida fija y cuántos llevan uno dibujado, que manda.
 */
export function FijarAbacos({ losa }: { losa: string }) {
  const { proyecto } = useVisor();
  const ed = proyecto.edicion;
  const [error, setError] = useState<string | null>(null);
  const modelo = ed?.proyecto.modelo;
  const tolerancia = toleranciaAbacos(ed?.proyecto.opciones);
  const reparto = useMemo(() => {
    const l = modelo?.losas?.find((x) => x.id === losa);
    const lados = ladosAbacos(l?.reticular?.abacosPilares);
    if (!modelo || !l || !lados) return null;
    try {
      const r = abacosLosa(modelo, l, tolerancia);
      return r && { lados, iguales: r.enPilares.length, propios: pilaresEnLosa(modelo, l).length - r.enPilares.length, unidos: r.unidos.length };
    } catch {
      return null; // un modelo mal formado: lo dice el validador
    }
  }, [modelo, losa, tolerancia]);
  if (!ed) return null;
  const medida = reparto?.lados.map((x) => String(x).replace(".", ",")).join(" × ");
  const fijar = () => {
    const r = fijarAbacosPilares(ed.proyecto.modelo, losa, toleranciaAbacos(ed.proyecto.opciones));
    if (!r.ok) return setError(r.mensaje);
    const a = ed.editar(r.operacion, `Fijar los ábacos de ${losa}`);
    setError(a.ok ? null : a.errores.map((e) => e.mensaje).join(" "));
  };
  return (
    <div className="px-3.5 py-2">
      {reparto && (
        <ul className="nota mb-2 list-disc pl-4" aria-label="Los ábacos de este forjado">
          <li>
            {reparto.iguales === 1 ? "1 pilar" : `${reparto.iguales} pilares`} con un ábaco de {medida} m, centrado. Es una medida fija: no depende de la luz.
          </li>
          {reparto.propios > 0 && <li>{reparto.propios === 1 ? "1 pilar lleva" : `${reparto.propios} pilares llevan`} un ábaco dibujado, con su propia medida.</li>}
          {reparto.unidos > 0 && <li>Los que se tocan o casi se unen en un rectángulo: {reparto.unidos === 1 ? "1 unión" : `${reparto.unidos} uniones`}.</li>}
        </ul>
      )}
      <p className="nota mb-2">Según la luz: herramienta Ábaco, «En todos los pilares…». Para retocarlos uno a uno, fíjelos: dejan de seguir a los pilares.</p>
      <button type="button" className="btn" onClick={fijar}>
        Fijar como polígonos
      </button>
      {error && <p className="msj fail">{error}</p>}
    </div>
  );
}

// ─── Cota (fase DN) ─────────────────────────────────────────────────────────────────────────────

/**
 * El desnivel del forjado: dónde quedan sus dos caras respecto a la cota de la planta, y «Enrasar con…»
 * otro forjado de su planta, por arriba (la misma cara superior) o por abajo (la misma cara inferior).
 * Escribe el número con los cantos de ahora (DN-c: una orden, no un modo), como si se tecleara.
 */
export function CotaForjado({ id, fila, ctx, escribir }: Props) {
  const otros = useMemo(() => (id ? forjadosParaEnrasar(ctx.modelo, id) : []), [id, ctx.modelo]);
  const [con, setCon] = useState("");
  const [error, setError] = useState<string | null>(null);
  const elegido = otros.some((o) => o.id === con) ? con : (otros[0]?.id ?? "");
  const d = Number((fila.desnivel ?? "").trim().replace(",", ".") || "0");
  const e = Number((fila.espesor ?? "").replace(",", "."));
  const m = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${n(Math.abs(v), 3)} m`;
  const enrasar = (como: Enrase) => {
    if (!id || !elegido) return;
    const r = desnivelEnrasado(ctx.modelo, id, elegido, como);
    if (!r.ok) return setError(r.mensaje);
    setError(null);
    escribir("desnivel", r.desnivel === 0 ? "" : n(r.desnivel, 9));
  };
  return (
    <div className="nota" data-testid="cota-forjado">
      {Number.isFinite(d) && (
        <p>
          Cara superior a {d === 0 ? "la cota de la planta" : `${m(d)} de la cota`}
          {e > 0 ? `; la inferior, a ${m(d - e)}` : ""}.
        </p>
      )}
      {otros.length > 0 && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <span>Enrasar con</span>
          <select className="rounded border border-border-main bg-bg-primary px-1 py-px text-[12px]" aria-label="Forjado con el que enrasar" value={elegido} onChange={(ev) => setCon(ev.target.value)}>
            {otros.map((o) => (
              <option key={o.id} value={o.id}>
                {o.id}
                {o.toca ? "" : " (no toca su borde)"}
              </option>
            ))}
          </select>
          <button type="button" className="btn" onClick={() => enrasar("arriba")} title="La misma cara superior que el otro forjado">
            Por arriba
          </button>
          <button type="button" className="btn" onClick={() => enrasar("abajo")} title="La misma cara inferior que el otro forjado (una maciza junto a un reticular más grueso)">
            Por abajo
          </button>
        </div>
      )}
      {error && <p className="msj fail">{error}</p>}
    </div>
  );
}

// ─── Peso propio ────────────────────────────────────────────────────────────────────────────────

/** Lo que da `calcular`, calculado tras pintar (null hasta entonces y mientras cambian las dependencias). */
function useDespues<T>(calcular: () => T | null, deps: readonly unknown[]): T | null {
  const [v, setV] = useState<{ deps: readonly unknown[]; valor: T | null } | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setV({ deps, valor: calcular() }), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- las dependencias las da quien llama
  }, deps);
  return v && v.deps.length === deps.length && v.deps.every((x, i) => x === deps[i]) ? v.valor : null;
}

export function PesoForjado({ id, fila, ctx, escribir }: Props) {
  const tipo = (fila.tipo ?? "").trim().toLowerCase() || "maciza";
  const d = desglosePesoFila(fila, ctx);
  const texto = (fila.pp ?? "").trim();
  const escrito = texto ? Number(texto.replace(",", ".")) : undefined;
  const conRelleno = !!(fila.relleno ?? "").trim();
  const pr = (fila.procedencia ?? "").trim() ? leerProcedencia(fila.procedencia!) : undefined;
  const procedencia = pr && typeof pr !== "string" ? `${pr.origen === "fabricante" ? "de fabricante" : pr.origen === "usuario" ? "del usuario" : "estimado"}${pr.fuente ? `: ${pr.fuente}` : ""}` : null;
  // El peso medio con los ábacos, sólo como dato (con los del modelo, también los de los pilares)
  // Es sólo un dato y cuesta ~13 ms en el reticular de 7 plantas (los ábacos de los pilares): después de
  // pintar, fuera de la tarea que escribe la celda (banco de V2b)
  const f = useDespues(() => (tipo === "reticular" && id ? fraccionAbacos(ctx.modelo, id) : null), [tipo, id, ctx.modelo]);
  const mat = ctx.modelo.materiales.find((x) => x.id === (fila.material ?? "").trim());
  const canto = Number((fila.espesor ?? "").replace(",", "."));
  const conEscrito = escrito !== undefined && Number.isFinite(escrito);
  const medio = (pp: number) =>
    f !== null && mat && canto > 0 ? (
      <Mas etiqueta="Peso medio con los ábacos">
        <p data-testid="peso-medio">
          {n(pesoMedioConMacizo(pp, gammaMaterial(mat) * canto, f), 2)} kN/m² con los ábacos ({n(100 * f, 1)} % del área), sólo como dato. El cálculo pesa cada zona con lo suyo: repartir este medio contaría los ábacos dos veces.
        </p>
      </Mas>
    ) : null;
  // Sin cálculo posible (casetón «perdido», vigueta que no es una T) pero con el pp escrito: manda él
  if (!d && conEscrito)
    return (
      <div className="nota" data-testid="peso-forjado">
        <p>
          Manda el escrito, {n(escrito!, 2)} kN/m²{procedencia ? ` (${procedencia})` : ""}
          {tipo === "reticular" ? ", en la zona aligerada (los ábacos, γ·canto)" : ""}.
        </p>
        {medio(escrito!)}
      </div>
    );
  if (!d) {
    if (!ppObligatorio(fila, ctx)) return null;
    return (
      <p className="nota">
        {tipo === "reticular" ? "Con un casetón perdido de otro material" : tipologiaFila(fila, ctx) === "madera" ? "Con viguetas de madera" : tipologiaFila(fila, ctx) === "metalica" ? "Con viguetas metálicas sin su capa de hormigón (0 si no llevan)" : "Con esa vigueta"} el peso propio no sale solo: escríbalo
        {tipo === "unidireccional" ? (tipologiaFila(fila, ctx) === "madera" ? ", con el tablero" : ", con las bovedillas") : ", o dé el relleno de su ficha"}.
      </p>
    );
  }
  const pieza = tipo === "reticular" ? "casetón" : "bovedilla";
  const relleno =
    d.metodo === "piezas"
      ? `relleno dado por piezas, ${n(d.piezas!.pesoPieza)} kg × ${n(d.piezas!.piezasM2)} piezas/m² × g = ${n(d.relleno)} kN/m²`
      : d.pesoHueco > 0
        ? `${d.metodo === "aparente" ? "relleno dado" : `${pieza} estimado`}, ${n(d.pesoHueco)} kN/m³ aparente equivalente × ${n(d.hueco)} m³/m² de hueco`
        : `el ${pieza} no pesa`;
  return (
    <div className="nota" data-testid="peso-forjado">
      {tipo === "maciza" || tipo === "cimentacion" ? (
        <p>
          Peso propio: γ·canto = {n(d.gamma)} × {n(d.hormigon)} = <b>{n(d.pp, 2)} kN/m²</b>.
        </p>
      ) : (
        <>
          <p>
            Peso propio{tipo === "reticular" ? " de lo aligerado" : ""}: {d.perfiles ? `perfiles ${n(d.perfiles, 2)} + ` : ""}hormigón {n(d.gamma)} kN/m³ × {n(d.hormigon)} m³/m² + {d.chapa !== undefined ? `chapa ${n(d.chapa, 2)}` : relleno} = <b>{n(d.pp, 2)} kN/m²</b>
            {tipo === "reticular" ? `; los ábacos, macizos: ${n(d.gamma)} × canto.` : "."}
          </p>
          {d.metodo === "estimado" && d.pesoHueco > 0 && !conEscrito && (
            <Mas etiqueta="Peso estimado: qué es">
              <p data-testid="peso-estimado">
                El {n(d.pesoHueco)} kN/m³ es un peso específico aparente equivalente (kN por m³ del hueco entre nervios, no la densidad del material de la pieza), estimado para predimensionar: no es un peso certificado ni de norma. Con la ficha del fabricante, escriba su relleno.
              </p>
            </Mas>
          )}
          {d.metodo !== "estimado" && !conEscrito && procedencia && <p className="mt-1">El relleno es {procedencia}.</p>}
        </>
      )}
      {conEscrito && (
        <p className="mt-1">
          Manda el escrito, {n(escrito!, 2)} kN/m²{procedencia ? ` (${procedencia})` : ""}
          {tipo === "reticular" ? ", en la zona aligerada (los ábacos, γ·canto)" : ""}
          {conRelleno ? "; el relleno no se usa: no se suman" : ""}.{" "}
          <button type="button" className="text-accent hover:underline" onClick={() => escribir("pp", "")}>
            Usar el calculado
          </button>
        </p>
      )}
      {medio(conEscrito ? escrito! : d.pp)}
    </div>
  );
}

// ─── Terreno de una losa de cimentación (LC2) ───────────────────────────────────────────────────

/**
 * Lo que sale del balasto de una losa de cimentación: su longitud característica l = (D/k)^¼ y el
 * tamaño de malla que le da el cálculo, l/4 como mucho (LC-e), con lo que es cada cosa.
 */
export function TerrenoForjado({ fila, ctx }: Props) {
  const tipo = (fila.tipo ?? "").trim().toLowerCase();
  if (tipo !== "cimentacion") return null;
  const k = leerBalasto((fila.balasto ?? "").trim() || "x");
  const t = Number((fila.espesor ?? "").replace(",", "."));
  const mat = ctx.modelo.materiales.find((x) => x.id === (fila.material ?? "").trim());
  if (typeof k === "string" || !(t > 0) || !mat) return <p className="nota">Con el canto, el material y el balasto, aquí sale la longitud característica de la losa y el tamaño de su malla.</p>;
  const { E, G } = materialElastico(mat).elastico;
  const l = longitudCaracteristica({ E, nu: E / (2 * G) - 1, t }, k);
  return (
    <div className="nota" data-testid="terreno-forjado">
      <p>
        Longitud característica l = (D/k)^¼ = <b>{n(l, 2)} m</b>: a esa distancia de un pilar, su carga ya se ha repartido en el terreno.
      </p>
      <p className="mt-1">Malla de l/{MALLA_CIMENTACION} = {n(l / MALLA_CIMENTACION, 2)} m como mucho.</p>
      <Mas>
        <p>Cada nudo lleva un muelle con k por su área (Winkler). El cálculo es lineal: si alguno queda a tracción (despega) se avisa y ahí no vale. La tensión del terreno, en Resultados · Losas, «σ terreno».</p>
      </Mas>
    </div>
  );
}

// ─── Rigidez del aligerado ──────────────────────────────────────────────────────────────────────

export function RigidezAligeradoPanel({ fila, ctx, escribir, errores, rigidez }: Props & { rigidez: "uniforme" | "bruta" }) {
  const r = rigidezAligerado(fila, ctx, rigidez);
  if (!r)
    return (
      <p className="nota">
        Con el canto, el intereje, el nervio, la capa y el material, aquí sale la rigidez de la zona aligerada frente a una losa maciza del mismo canto.
      </p>
    );
  const mia = r.modo === "dada";
  return (
    <div className="mx-3.5 mb-2" data-testid="rigidez-aligerado">
      <Grupo rol="radiogroup" etiqueta="Rigidez del aligerado" className="seg mb-1.5">
        <button type="button" role="radio" aria-checked={!mia} data-on={!mia} onClick={() => mia && escribir("multiplicadores", "")}>
          Calculada
        </button>
        <button type="button" role="radio" aria-checked={mia} data-on={mia} onClick={() => !mia && escribir("multiplicadores", textoMultiplicadores(r.calculados))}>
          La mía
        </button>
      </Grupo>
      <p className="text-[12px] leading-snug text-text-secondary mb-1.5">
        Cada número multiplica la rigidez de la losa maciza del mismo canto (1 = maciza).
        {mia ? " Cambie el que quiera; vacío o 1 es la maciza." : " Para cambiar alguno, pase a «La mía»: empieza con éstos."}
      </p>
      <TablaMultiplicadores r={r} mia={mia} escribir={escribir} />
      {errores.multiplicadores && <p className="error">{errores.multiplicadores}</p>}
      <Mas etiqueta="Cómo se aplican">
      <p className="text-[12px] leading-snug text-text-secondary">
        {mia ? (
          <>
            Van sobre la maciza con el ν del hormigón ({n(r.nu, 2)}), los ábacos son macizos (1) y las vigas planas a sus lados no se rebajan.
          </>
        ) : r.rigidez === "uniforme" ? (
          <>
            Rigidez «uniforme»: la flexión, ½ de la maciza en las dos direcciones, y la torsión, ½ con el G del hormigón, en lo aligerado y en los ábacos; el axil y los cortantes, los de la T del nervio (en los ábacos, macizos). Sin efecto Poisson
            (ν = 0, como un emparrillado). Las vigas planas a sus lados van con la flexión ×0,6.
          </>
        ) : (
          <>Los de la T bruta del nervio (opción «bruta»), sin efecto Poisson (ν = 0, como un emparrillado); los ábacos, macizos.</>
        )}
      </p>
      </Mas>
    </div>
  );
}

function TablaMultiplicadores({ r, mia, escribir }: { r: RigidezAligerado; mia: boolean; escribir: Props["escribir"] }) {
  return (
    <table className="w-full text-[12px] tabular-nums" aria-label="Multiplicadores del aligerado">
      <thead>
        <tr className="text-text-secondary text-[11px]">
          <th className="text-left font-normal py-0.5">rigidez a</th>
          <th className="text-right font-normal">{mia ? "calculado" : "valor"}</th>
          {mia && <th className="text-right font-normal pl-2">el suyo</th>}
        </tr>
      </thead>
      <tbody>
        {MULTIPLICADORES.map((m) => (
          <tr key={m.clave} title={m.que} className="border-t border-border-sub">
            <td className="py-0.5">
              {m.nombre} <span className="font-mono text-[11px] text-text-secondary">{m.clave}</span>
            </td>
            <td className={`text-right ${mia ? "text-text-secondary" : ""}`}>{n(r.calculados[m.clave])}</td>
            {mia && (
              <td className="text-right pl-2">
                <CeldaMultiplicador clave={m.clave} r={r} escribir={escribir} />
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Un multiplicador de «la mía»: al salir o con Intro se escriben los ocho (los no escritos, 1). */
function CeldaMultiplicador({ clave, r, escribir }: { clave: keyof MultiplicadoresLamina; r: RigidezAligerado; escribir: Props["escribir"] }) {
  const actual = r.dados[clave];
  const [texto, setTexto] = useState<string | null>(null);
  useEffect(() => setTexto(null), [actual]);
  const mostrado = texto ?? (actual === undefined ? "" : n(actual, 4));
  const leido = mostrado.trim() === "" ? 1 : leerNumero(mostrado);
  const v = typeof leido === "number" ? leido : NaN;
  const mal = !(v > 0 && v <= 100);
  const poner = () => {
    if (texto === null || mal) return;
    escribir("multiplicadores", textoMultiplicadores({ ...r.usados, [clave]: v }));
  };
  return (
    <input
      className="sel denso w-[64px] text-right"
      value={mostrado}
      placeholder="1"
      data-error={mal}
      aria-label={`multiplicador ${clave}`}
      aria-invalid={mal}
      title={mal ? (typeof leido === "string" ? `${leido}: un número en (0, 100]` : "Un número en (0, 100]") : undefined}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={poner}
      onKeyDown={(e) => {
        if (e.key === "Enter") poner();
        if (e.key === "Escape") setTexto(null);
      }}
    />
  );
}

// ─── Armado base ────────────────────────────────────────────────────────────────────────────────

/**
 * La armadura base de la losa (2026-12-05, a petición del usuario: «es importante que en el forjado se
 * pueda definir el armado base, para que luego se respete en el armado»). Escrita aquí, es del
 * usuario (`baseFija`): «Proponer» en Comprobación la conserva y sólo añade refuerzos y cercos. En un
 * reticular con ábacos, también la parrilla de los ábacos (opcional: sin ella, la propone el programa).
 */
export function ArmadoBaseForjado({ losa, fila }: { losa: string; fila: Fila }) {
  const { proyecto } = useVisor();
  const ed = proyecto.edicion;
  const tipo = (fila.tipo ?? "").trim().toLowerCase() || "maciza";
  const reticular = tipo === "reticular";
  const conAbacos = reticular && !!((fila.abacos ?? "").trim() || (fila.abacosPilares ?? "").trim());
  const actual = baseDeLosa(ed?.proyecto.armado, losa);
  const clave = JSON.stringify([actual.base, actual.abacos, reticular]);
  const [base, setBase] = useState<BorradorBase>(() => borradorDe(actual.base, reticular));
  const [abacos, setAbacos] = useState<BorradorBase>(() => borradorDe(actual.abacos, false));
  const [error, setError] = useState<string | null>(null);
  useAlCambiar([clave], () => {
    setBase(borradorDe(actual.base, reticular));
    setAbacos(borradorDe(actual.abacos, false));
    setError(null);
  });
  if (!ed || tipo === "unidireccional") return null;
  const aplicar = () => {
    const b = barrasDeBorrador(base, reticular, reticular ? "los nervios," : "la base");
    if (!b.ok) return setError(b.error);
    if ("vacio" in b) return setError("Escribe la base de las cuatro armaduras (o «Que la proponga el programa»).");
    const ab = conAbacos ? barrasDeBorrador(abacos, false, "la parrilla de los ábacos,") : null;
    if (ab && !ab.ok) return setError(ab.error);
    const r = ed.editar({ op: "armado", armado: ponerBaseLosa(ed.proyecto.armado, losa, b.barras, ab && "barras" in ab ? ab.barras : undefined) }, `Armado base de ${losa}`);
    setError(r.ok ? null : r.errores.map((e) => e.mensaje).join(" "));
  };
  const soltar = () => {
    const r = ed.editar({ op: "armado", armado: soltarBaseLosa(ed.proyecto.armado, losa) ?? null }, `Armado base de ${losa}: la propone el programa`);
    setError(r.ok ? null : r.errores.map((e) => e.mensaje).join(" "));
  };
  const igualar = (b: BorradorBase, set: (x: BorradorBase) => void) => set(Object.fromEntries(ARMADURAS_FORJADO.map((k) => [k, { ...b["x-inf"] }])) as BorradorBase);
  const tabla = (b: BorradorBase, set: (x: BorradorBase) => void, porNervio: boolean, titulo: string) => (
    <table className="tb tabla-base-losa" data-testid={porNervio || titulo === "Base" ? "base-losa" : "abacos-losa"}>
      <thead>
        <tr>
          <th>{titulo}</th>
          {porNervio && <th title="Barras por nervio">n</th>}
          <th>Ø</th>
          {!porNervio && <th title="Separación entre barras, mm">cada (mm)</th>}
        </tr>
      </thead>
      <tbody>
        {ARMADURAS_FORJADO.map((k) => {
          const cuanto = (
            <td key="c">
              <input className="sel denso" style={{ width: "4.5em" }} inputMode="numeric" value={b[k].cuanto} aria-label={`${titulo} ${NOMBRE_ARMADURA[k]}: ${porNervio ? "barras por nervio" : "separación"}`} list={porNervio ? undefined : "separaciones-base"} onChange={(e) => set({ ...b, [k]: { ...b[k], cuanto: e.target.value } })} onKeyDown={(e) => e.key === "Enter" && aplicar()} />
            </td>
          );
          const opciones = [...new Set([...DIAMETROS_BASE.map(String), ...(b[k].diametro && !DIAMETROS_BASE.map(String).includes(b[k].diametro) ? [b[k].diametro] : [])])];
          return (
            <tr key={k}>
              <td className="txt">{NOMBRE_ARMADURA[k]}</td>
              {porNervio && cuanto}
              <td>
                <select className="sel denso" style={{ width: "5.5em" }} value={b[k].diametro} aria-label={`${titulo} ${NOMBRE_ARMADURA[k]}: diámetro`} onChange={(e) => set({ ...b, [k]: { ...b[k], diametro: e.target.value } })}>
                  <option value="">—</option>
                  {opciones.map((d) => (
                    <option key={d} value={d}>
                      Ø{d}
                    </option>
                  ))}
                </select>
              </td>
              {!porNervio && cuanto}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
  const resto = actual.refuerzos + actual.cercos;
  return (
    <Plegado titulo="Armado base" valor={actual.fija ? "el suyo" : actual.base ? "propuesto" : "lo propone el programa"} abierto={!!error}>
      <div className="nota" data-testid="armado-base-forjado">
        <p>
          {actual.fija
            ? "Tuya: «Proponer» en Comprobación la conserva y sólo añade refuerzos y cercos."
            : actual.base
              ? "Propuesta por el programa. Si la cambias, pasa a ser tuya y «Proponer» la respetará."
              : "Sin escribir: la propone el programa. Escrita aquí, «Proponer» la respeta y sólo añade refuerzos y cercos."}
          {resto > 0 && ` La losa tiene ${actual.refuerzos ? `${actual.refuerzos} refuerzo${actual.refuerzos > 1 ? "s" : ""}` : ""}${actual.refuerzos && actual.cercos ? " y " : ""}${actual.cercos ? `${actual.cercos} zona${actual.cercos > 1 ? "s" : ""} de cercos` : ""}, que se conservan.`}
        </p>
        <datalist id="separaciones-base">
          {SEPARACIONES_BASE.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        {tabla(base, setBase, reticular, reticular ? "Nervios" : "Base")}
        <button type="button" className="btn" onClick={() => igualar(base, setBase)} title="Copia la X inferior en las otras tres">
          Igual en las cuatro
        </button>
        {conAbacos && (
          <>
            {tabla(abacos, setAbacos, false, "Ábacos")}
            <p>La parrilla de los ábacos es opcional: vacía, la propone el programa.</p>
          </>
        )}
        <div className="flex gap-2">
          <button type="button" className="btn btn-p" onClick={aplicar}>
            Aplicar
          </button>
          {actual.fija && (
            <button type="button" className="btn" onClick={soltar} title="La base vuelve a ser del programa: «Proponer» la elige otra vez">
              Que la proponga el programa
            </button>
          )}
        </div>
        {error && <p className="msj fail">{error}</p>}
      </div>
    </Plegado>
  );
}
