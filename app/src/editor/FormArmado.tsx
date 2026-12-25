/**
 * El armado de una parte como formulario (Comprobación, `docs/fem3d/comprobaciones.md` §8.55).
 *
 * - **No hay «Aplicar»:** cada cambio se guarda solo (`useBorrador`): al elegir un diámetro, al salir de
 *   un número o al dejar de teclear, y la pieza se vuelve a comprobar. Cada uno es un paso de deshacer.
 *   Lo que no vale no se guarda, y se dice al salir del campo.
 * - **Lo que se escribe es del usuario:** queda con el candado puesto (`fijas` en el proyecto) y
 *   «Proponer» lo respeta. Un clic en el candado lo suelta, o fija lo que ha propuesto el programa.
 * - **El de un vano de viga** (`FormVano`) va como el dibujo: la superior y los cercos en tres columnas,
 *   las de los dos apoyos y el centro, y lo corrido a lo largo.
 */
import { Lock, LockOpen } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { armadoDeBorrador, borradorArmado, completar, DIAMETROS_BARRA, estaFijo, fijarCambios, vaciarSinPrimero, type CampoArmado, type GrupoArmado } from "../../../src/editor/armadoBarras.ts";
import { Grupo } from "../componentes/Grupo.tsx";

export type Elemento = NonNullable<GrupoArmado["elemento"]>;

/** Lo que resalta un grupo en el croquis: la ruta de su objeto en el armado (o la de su primer campo, si van en la raíz). */
export const rutaGrupo = (g: GrupoArmado) => g.ruta || g.campos[0]!.ruta;
/** Todas las rutas por las que el croquis nombra un grupo (`data-ruta`). */
const rutasGrupo = (g: GrupoArmado) => [g.ruta, ...g.campos.map((c) => c.ruta)].filter(Boolean).join(" ");

/** Cuánto se espera a que se deje de teclear un número antes de guardarlo, ms. */
const ESPERA = 700;

interface Edicion {
  borrador: Readonly<Record<string, string>>;
  /** `ya`: se guarda en el acto (una lista); si no, al dejar de teclear o al salir del campo. */
  cambiar: (ruta: string, v: string, ya?: boolean) => void;
  /** Guarda lo que quede por guardar, y dice lo que no vale (al salir del campo, con Intro). */
  confirmar: () => void;
  error: string | null;
}

/**
 * Lo que se escribe del armado de una parte. `armado` es el del proyecto en este momento (no el de la
 * última comprobación, que llega después); si cambia (otra propuesta, deshacer), los campos lo siguen,
 * menos el que se esté escribiendo.
 */
export function useBorrador({ de, armado, grupos, guardar }: { /** De qué parte es: al cambiar de una a otra, lo que no valía de la de antes se deja. */ de: string; armado: Record<string, unknown> | undefined; grupos: readonly GrupoArmado[]; guardar: (nuevo: Record<string, unknown>, que: string) => string | null }): Edicion {
  const clave = JSON.stringify(armado ?? null);
  const delProyecto = useMemo(() => borradorArmado(armado, grupos), [clave, grupos]); // eslint-disable-line react-hooks/exhaustive-deps -- por su contenido
  const [borrador, ponerBorrador] = useState(delProyecto);
  const [error, setError] = useState<string | null>(null);
  const vivo = useRef(borrador);
  const sucios = useRef(new Set<string>());
  const espera = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const poner = (b: Record<string, string>) => {
    vivo.current = b;
    ponerBorrador(b);
  };
  const antes = useRef(de);
  useLayoutEffect(() => {
    if (antes.current !== de) sucios.current.clear();
    antes.current = de;
    const b = { ...delProyecto };
    for (const k of sucios.current) if (vivo.current[k] !== undefined) b[k] = vivo.current[k]!;
    // Al abrir (y si llega lo mismo que hay escrito) no se pinta otra vez: con el banco de un muro cuesta
    if (JSON.stringify(b) !== JSON.stringify(vivo.current)) poner(b);
    if (!sucios.current.size) setError(null);
  }, [delProyecto, de]);
  const guardarYa = (final: boolean) => {
    clearTimeout(espera.current);
    if (!sucios.current.size) return;
    const b = final ? vaciarSinPrimero(grupos, vivo.current) : vivo.current;
    const r = armadoDeBorrador(armado, grupos, b);
    if (!r.ok) return final ? setError(r.error) : undefined;
    const nuevo = fijarCambios(armado, r.armado, grupos);
    const igual = JSON.stringify(nuevo) === JSON.stringify(armado ?? {});
    const cambiados = grupos.filter((g) => g.campos.some((c) => sucios.current.has(c.ruta)));
    const e = igual ? null : guardar(nuevo, cambiados.length === 1 ? cambiados[0]!.titulo.toLowerCase() : "");
    // Lo que el proyecto rechaza se dice al salir del campo: a medio teclear («1» de «16») aún no es un error
    if (e) return final ? setError(e) : undefined;
    sucios.current.clear();
    setError(null);
    if (igual || final) poner({ ...b });
  };
  const ultimo = useRef(guardarYa);
  ultimo.current = guardarYa;
  // Al cerrar la ficha con algo recién tecleado, se guarda
  useEffect(() => () => ultimo.current(false), []);
  return {
    borrador,
    cambiar: (ruta, v, ya = false) => {
      const antes = vivo.current;
      const b = completar(grupos, { ...antes, [ruta]: v }, ruta);
      for (const k of Object.keys(b)) if (b[k] !== antes[k]) sucios.current.add(k);
      sucios.current.add(ruta);
      poner(b);
      setError(null);
      clearTimeout(espera.current);
      if (ya) guardarYa(true);
      else espera.current = setTimeout(() => ultimo.current(false), ESPERA);
    },
    confirmar: () => guardarYa(true),
    error,
  };
}

type Cambio = (ruta: string, v: string, ya?: boolean) => void;

/** Un campo de una armadura: una lista de diámetros, un número o un sí/no. */
export function CampoBarras({ c, nombre, valor, onCambio, vacio }: { c: CampoArmado; nombre: string; valor: string; onCambio: Cambio; /** Lo que vale vacío, en gris. */ vacio?: string | undefined }) {
  const gris = vacio ?? c.defecto;
  if (c.clase === "siNo")
    return (
      <select className="sel denso" aria-label={nombre} value={valor} onChange={(e) => onCambio(c.ruta, e.target.value, true)}>
        <option value="">Automático{c.defecto ? `: ${c.defecto}` : ""}</option>
        <option value="si">Sí</option>
        <option value="no">No</option>
      </select>
    );
  if (c.clase === "filas")
    return (
      <select className="sel denso" data-vacio={valor === "" || undefined} aria-label={nombre} value={valor} onChange={(e) => onCambio(c.ruta, e.target.value, true)}>
        {valor === "" && <option value="">—</option>}
        <option value="1">Una fila</option>
        <option value="tresbolillo">Tresbolillo</option>
        <option value="2">Dos filas</option>
      </select>
    );
  if (c.clase === "diametro")
    return (
      <select className="sel denso campo-diametro" data-vacio={valor === "" || undefined} aria-label={nombre} value={valor} onChange={(e) => onCambio(c.ruta, e.target.value, true)}>
        <option value="">{gris ?? "—"}</option>
        {(c.diametros ?? DIAMETROS_BARRA).map((d) => (
          <option key={d} value={String(d)}>
            {d}
          </option>
        ))}
      </select>
    );
  return <input className={`sel denso ${c.clase === "mm" ? "campo-mm" : "campo-n"}`} inputMode="decimal" aria-label={nombre} placeholder={gris} title={gris ? `Vacío, ${gris}` : undefined} value={valor} onChange={(e) => onCambio(c.ruta, e.target.value)} />;
}

/** Los campos de un grupo, en línea, con el nombre de cada uno. */
export function CamposGrupo({ g, borrador, onCambio }: { g: GrupoArmado; borrador: Readonly<Record<string, string>>; onCambio: Cambio }) {
  return (
    <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
      {g.campos.map((c) => (
        <label key={c.ruta} className="flex items-center gap-1 text-[12px] text-text-secondary">
          {c.etiqueta}
          <CampoBarras c={c} nombre={c.clase === "siNo" ? g.titulo : `${g.titulo}: ${c.etiqueta}`} valor={borrador[c.ruta] ?? ""} onCambio={onCambio} />
        </label>
      ))}
    </div>
  );
}

/** El candado de una armadura: puesto, es del usuario y «Proponer» no la toca. */
export function Candado({ fijo, que, onCambio }: { fijo: boolean | null; que: string; onCambio: (si: boolean) => void }) {
  if (fijo === null) return null;
  return (
    <button
      type="button"
      className="candado"
      aria-pressed={fijo}
      aria-label={`${que}: ${fijo ? "fijada por usted" : "del programa"}`}
      title={fijo ? "Fijada: la ha puesto usted y «Proponer» la respeta. Un clic la suelta" : "Suelta: «Proponer» puede cambiarla. Un clic la fija como está"}
      onClick={() => onCambio(!fijo)}
    >
      {fijo ? <Lock size={12} strokeWidth={2.2} aria-hidden /> : <LockOpen size={12} strokeWidth={1.8} aria-hidden />}
    </button>
  );
}

interface PropsForm {
  grupos: readonly GrupoArmado[];
  /** El armado del proyecto, para saber qué es del usuario. */
  armado: unknown;
  borrador: Readonly<Record<string, string>>;
  onCambio: Cambio;
  onSalir: () => void;
  onFijar: (g: GrupoArmado, si: boolean) => void;
  activo: string | null;
  onActivo: (grupo: string | null) => void;
}

/** Al salir de un campo hacia fuera del grupo, o con Intro, se guarda lo que quede. */
const alSalir = (onSalir: () => void) => ({
  onBlur: () => onSalir(),
  onKeyDown: (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") onSalir();
  },
});

/**
 * El armado de un vano de viga, como se ve en el despiece: de izquierda a derecha, el apoyo de un lado,
 * el centro y el del otro. Lo que un apoyo no tiene propio va en gris, con lo del centro.
 */
export function FormVano({ grupos, armado, borrador, onCambio, onSalir, onFijar, activo, onActivo, apoyos, invertida }: PropsForm & { /** Los dos apoyos, de izquierda a derecha (null, la punta de un voladizo). */ apoyos: readonly [string | null, string | null]; /** La viga va dibujada al revés que el pórtico: su inicio está a la derecha. */ invertida: boolean }) {
  const de = (ruta: string) => grupos.find((g) => g.ruta === ruta)!;
  const [izq, der] = invertida ? (["Fin", "Inicio"] as const) : (["Inicio", "Fin"] as const);
  const celda = (g: GrupoArmado, centro?: string, nota?: string) => (
    <div className="celda-armado" data-rutas={rutasGrupo(g)} data-on={activo === g.ruta || undefined} onMouseEnter={() => onActivo(g.ruta)} onFocus={() => onActivo(g.ruta)} {...alSalir(onSalir)}>
      <span>
        {g.campos.map((c) => {
          const campo = c.ruta.split(".").at(-1)!;
          const vacio = centro ? borrador[`${centro}.${campo}`] || c.defecto : undefined;
          return (
            <label key={c.ruta} data-campo={campo}>
              {campo === "diametro" ? <i>Ø</i> : campo === "separacion" ? <i>/</i> : campo === "ramas" ? <i>ramas</i> : null}
              <CampoBarras c={c} nombre={`${g.titulo}: ${c.etiqueta}`} valor={borrador[c.ruta] ?? ""} onCambio={onCambio} vacio={vacio} />
              {campo === "n" && g.ruta === "piel" ? <i>por cara</i> : null}
            </label>
          );
        })}
        <Candado fijo={estaFijo(armado, g)} que={g.titulo} onCambio={(si) => onFijar(g, si)} />
      </span>
      {nota && <small>{nota}</small>}
    </div>
  );
  /**
   * La superior de un apoyo: su refuerzo, que se suma a las corridas; o la entera, si el programa la ha
   * propuesto de otro diámetro (las corridas no llegan a ella). Vaciarla deja sitio al refuerzo.
   */
  const deApoyo = (l: "Inicio" | "Fin") => {
    const entera = !!(borrador[`superior${l}.n`] ?? "").trim() || !!(borrador[`superior${l}.diametro`] ?? "").trim();
    return celda(de(`${entera ? "superior" : "refuerzo"}${l}`), undefined, entera ? "en total, sin las corridas" : undefined);
  };
  const nombre = (k: 0 | 1) => (apoyos[k] ? `Junto a ${apoyos[k]}` : "En la punta");
  return (
    <div className="form-vano" data-form-armado onMouseLeave={() => onActivo(null)}>
      <div className="form-vano-cabeza">
        <span>{nombre(0)}</span>
        <span>Centro</span>
        <span>{nombre(1)}</span>
      </div>
      <h5 data-cara="superior">
        Superior corrida <small>en todo el vano</small>
      </h5>
      <div className="form-vano-fila una">{celda(de("superior"))}</div>
      <h5 data-cara="superior">
        Refuerzo superior <small>además de la corrida; opcional</small>
      </h5>
      <div className="form-vano-fila">
        {deApoyo(izq)}
        <span />
        {deApoyo(der)}
      </div>
      <h5 data-cara="inferior">
        Inferior corrida <small>en todo el vano</small>
      </h5>
      <div className="form-vano-fila una">{celda(de("inferior"))}</div>
      <h5 data-cara="inferior">
        Refuerzo inferior <small>además de la corrida; opcional</small>
      </h5>
      <div className="form-vano-fila">
        <span />
        {celda(de("refuerzoInferior"))}
        <span />
      </div>
      <h5 data-cara="cercos">
        {borrador["inferior.n"]?.trim() === "1" && borrador["superior.n"]?.trim() === "1" ? (
          <>
            Ganchos <small>de una rama: abrazan la barra de arriba y la de abajo</small>
          </>
        ) : (
          "Cercos"
        )}
      </h5>
      <div className="form-vano-fila">
        {celda(de(`cercos${izq}`), "cercos")}
        {celda(de("cercos"))}
        {celda(de(`cercos${der}`), "cercos")}
      </div>
      <h5 data-cara="piel">
        De piel <small>en cada cara lateral; opcional</small>
      </h5>
      <div className="form-vano-fila una">{celda(de("piel"))}</div>
    </div>
  );
}

/** La fila de un elemento de una losa (un refuerzo o una zona de cercos), en su tabla. */
function FilaElemento({ g, on, armado, borrador, onCambio, onSalir, onFijar, onElemento, onQuitar, refFila }: Pick<PropsForm, "armado" | "borrador" | "onCambio" | "onSalir" | "onFijar"> & { g: GrupoArmado; on: boolean; onElemento?: ((e: Elemento) => void) | undefined; onQuitar?: ((e: Elemento) => void) | undefined; refFila?: React.Ref<HTMLTableRowElement> | undefined }) {
  const e = g.elemento!;
  // «R3 · X superior · ábacos», «C1 · nervios X»: su número y lo que es
  const [id, ...que] = g.titulo.split(" · ");
  const cara = e.lista === "cercos" ? "cercos" : /inferior/.test(g.titulo) ? "inferior" : "superior";
  return (
    <tr ref={refFila} className="elemento-armado" data-on={on || undefined} data-cara={cara}>
      <td className="et">
        <button type="button" className="mono" title={`${g.titulo}: elegirlo en la planta`} onClick={() => onElemento?.(e)}>
          <i aria-hidden />
          {id}
        </button>
      </td>
      <td className="txt">{que.join(" · ")}</td>
      <td title="Largo de las barras × ancho que cubren">{g.nota}</td>
      <td className="txt" {...alSalir(onSalir)}>
        <CamposGrupo g={g} borrador={borrador} onCambio={onCambio} />
      </td>
      <td>
        <span className="inline-flex items-center gap-1">
          <Candado fijo={estaFijo(armado, g)} que={g.titulo} onCambio={(si) => onFijar(g, si)} />
          <button type="button" className="px-1 text-text-tertiary hover:text-state-fail" aria-label={`Quitar: ${g.titulo}`} title="Quitarlo del armado" onClick={() => onQuitar?.(e)}>
            ×
          </button>
        </span>
      </td>
    </tr>
  );
}

/** El orden de una armadura en las tablas: por cara y, dentro, por dirección. */
const ordenArmadura = (g: GrupoArmado) => (/inferior/.test(g.titulo) ? 0 : 2) + (/ Y /.test(`${g.titulo} `) ? 1 : 0);

/**
 * El formulario del armado de una parte: el borrador, por grupos. En una losa, la armadura base va en
 * una tabla (una fila por dirección; inferior y superior, en columnas) y los refuerzos y las zonas de
 * cercos, en otras dos, una fila cada uno: un clic en su número lo elige en la planta, y la «×» lo quita.
 */
export function FormArmado({ grupos, armado, borrador, onCambio, onSalir, onFijar, activo, onActivo, elegido = null, onElemento, onQuitar }: PropsForm & { elegido?: Elemento | null; onElemento?: (e: Elemento) => void; onQuitar?: (e: Elemento) => void }) {
  const fijos = grupos.filter((g) => !g.elemento);
  const [verCara, setVerCara] = useState<"todas" | "inferior" | "superior">("todas");
  const refuerzos = grupos.filter((g) => g.elemento?.lista === "refuerzos");
  const cercos = grupos.filter((g) => g.elemento?.lista === "cercos");
  const elegidoRef = useRef<HTMLTableRowElement>(null);
  // Los refuerzos y los cercos, en dos pestañas: una lista a la vez
  const [listaVista, setListaVista] = useState<"refuerzos" | "cercos">("refuerzos");
  const lista = (listaVista === "refuerzos" ? refuerzos.length : cercos.length) ? listaVista : refuerzos.length ? "refuerzos" : "cercos";
  // El elegido en la planta, a la vista (en su pestaña)
  useEffect(() => {
    if (elegido) setListaVista(elegido.lista);
  }, [elegido?.lista, elegido?.indice]); // eslint-disable-line react-hooks/exhaustive-deps -- al cambiar lo elegido
  useEffect(() => {
    elegidoRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [elegido?.lista, elegido?.indice, lista]);
  // Una losa: sus grupos fijos son «base.x-inf», «abacos.y-sup»…: en una tabla, por dirección y cara
  const deLosa = fijos.length > 0 && fijos.every((g) => /^(base|abacos)\.[xy]-(inf|sup)$/.test(g.ruta));
  const esOn = (g: GrupoArmado) => elegido?.lista === g.elemento!.lista && elegido.indice === g.elemento!.indice;
  const comunes = { armado, borrador, onCambio, onSalir, onFijar };
  const candado = (g: GrupoArmado) => <Candado fijo={estaFijo(armado, g)} que={g.titulo} onCambio={(si) => onFijar(g, si)} />;
  const esActivo = (g: GrupoArmado) => (activo !== null && rutasGrupo(g).split(" ").includes(activo)) || undefined;
  const tablaElementos = (lista: "refuerzos" | "cercos", gs: readonly GrupoArmado[]) => (
    <div data-lista-armado={lista} className="min-w-0">
      <div className="titulo-lista">
        <Grupo rol="tablist" etiqueta="Refuerzos y cercos de la losa" className="pestanas-lista">
          {(["refuerzos", "cercos"] as const).map((l) => {
            const n = (l === "refuerzos" ? refuerzos : cercos).length;
            return n ? (
              <button key={l} type="button" role="tab" aria-selected={l === lista} data-on={l === lista || undefined} onClick={() => setListaVista(l)}>
                {l === "refuerzos" ? "Refuerzos" : "Cercos"} · {n}
              </button>
            ) : null;
          })}
        </Grupo>
        {lista === "refuerzos" && (
          <span role="group" aria-label="Refuerzos que se ven en la lista" className="seg">
            {(["todas", "inferior", "superior"] as const).map((c) => (
              <button key={c} type="button" data-on={verCara === c || undefined} aria-pressed={verCara === c} onClick={() => setVerCara(c)}>
                {c === "todas" ? "Todos" : c === "inferior" ? "Inferiores" : "Superiores"}
              </button>
            ))}
          </span>
        )}
      </div>
      <table className="tb tabla-armado">
        <thead>
          <tr>
            <th>N.º</th>
            <th>{lista === "refuerzos" ? "Armadura" : "De"}</th>
            <th title="Largo de las barras × ancho que cubren">Zona</th>
            <th>{lista === "refuerzos" ? "Barras" : "Cercos"}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {(lista === "refuerzos" ? [...gs].sort((a, b) => ordenArmadura(a) - ordenArmadura(b)).filter((g) => verCara === "todas" || (verCara === "inferior") === /inferior/.test(g.titulo)) : gs).map((g) => (
            <FilaElemento key={g.ruta} g={g} on={esOn(g)} {...comunes} onElemento={onElemento} onQuitar={onQuitar} refFila={esOn(g) ? elegidoRef : undefined} />
          ))}
        </tbody>
      </table>
    </div>
  );
  return (
    <div className={`px-3.5 pb-1${deLosa ? " form-losa" : ""}`} data-form-armado onMouseLeave={() => onActivo(null)} onBlur={() => onActivo(null)}>
      {deLosa ? (
        <table className="tb tabla-armado tabla-base" data-base-losa>
          <thead>
            <tr>
              <th>Armadura base</th>
              <th>
                <i data-cara="inferior" aria-hidden /> Inferior
              </th>
              <th>
                <i data-cara="superior" aria-hidden /> Superior
              </th>
            </tr>
          </thead>
          <tbody>
            {[...new Set(fijos.map((g) => g.ruta.split(".")[0]!))].flatMap((raiz) =>
              (["x", "y"] as const).map((dir) => {
                const de = (cara: "inf" | "sup") => fijos.find((g) => g.ruta === `${raiz}.${dir}-${cara}`);
                const primero = de("inf") ?? de("sup");
                if (!primero) return null;
                // «Nervios, X inferior» → «Nervios X»; «Base X inferior» → «Base X»
                const nombre = `${primero.titulo.split(/[ ,]/)[0]} ${dir.toUpperCase()}`;
                return (
                  <tr key={`${raiz}.${dir}`}>
                    <td className="et">
                      {nombre}
                      {primero.opcional && <small>opcional</small>}
                    </td>
                    {(["inf", "sup"] as const).map((cara) => {
                      const g = de(cara);
                      return (
                        <td key={cara} className="txt" data-rutas={g ? rutasGrupo(g) : undefined} data-on={(g && esActivo(g)) || undefined} onMouseEnter={() => g && onActivo(rutaGrupo(g))} onFocus={() => g && onActivo(rutaGrupo(g))} {...alSalir(onSalir)}>
                          {g ? (
                            <span className="inline-flex items-center gap-1.5">
                              <CamposGrupo g={g} borrador={borrador} onCambio={onCambio} />
                              {candado(g)}
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              }),
            )}
          </tbody>
        </table>
      ) : (
        <div className="grupos-armado">
          {fijos.map((g) => (
            <div key={g.titulo} className="grupo-armado" data-rutas={rutasGrupo(g)} data-on={esActivo(g)} onMouseEnter={() => onActivo(rutaGrupo(g))} onFocus={() => onActivo(rutaGrupo(g))} {...alSalir(onSalir)}>
              <div className="flex items-center gap-1.5 text-[12px] text-text-secondary">
                <span {...(g.ayuda ? { title: g.ayuda } : {})}>{g.titulo}</span>
                {g.opcional && <small className="text-text-tertiary">(opcional)</small>}
                {candado(g)}
              </div>
              <CamposGrupo g={g} borrador={borrador} onCambio={onCambio} />
              {g.nota && !g.elemento && !g.ruta && <p className="mt-0.5 max-w-[44ch] text-[12px] text-text-tertiary">{g.nota}</p>}
            </div>
          ))}
        </div>
      )}
      {(refuerzos.length > 0 || cercos.length > 0) && <div className="listas-armado">{tablaElementos(lista, lista === "refuerzos" ? refuerzos : cercos)}</div>}
    </div>
  );
}

/** Lleva a los campos de una armadura del dibujo: el primero, con el foco y a la vista. false si no hay campos suyos. */
export function irACampos(raiz: ParentNode | null | undefined, rutas: readonly string[]): boolean {
  for (const r of rutas) {
    const el = raiz?.querySelector<HTMLElement>(`[data-form-armado] [data-rutas~="${r}"]`);
    const campo = el?.querySelector<HTMLElement>("input, select");
    if (!el || !campo) continue;
    el.scrollIntoView?.({ block: "nearest" });
    campo.focus({ preventScroll: true });
    if (campo instanceof HTMLInputElement) campo.select();
    return true;
  }
  return false;
}
