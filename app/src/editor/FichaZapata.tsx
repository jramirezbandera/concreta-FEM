/**
 * Propiedades de las zapatas elegidas en Modelo (CO5). La zapata es un dato de `armado.zapatas`, fuera
 * del modelo (CO-j): cambiarla no recalcula.
 *
 * - Una: su posición (centrada, medianera o de esquina, con el lado del lindero nombrado como se ve
 *   en la planta), sus vigas centradoras al pilar interior, sus medidas (vacías, las propone
 *   Comprobación), su hormigón y las tierras que lleva encima. Sus parrillas se ven y se editan en
 *   Comprobación.
 * - Varias (2026-12-05): lo que tienen en común (el tipo y el lindero, las medidas, el hormigón y las
 *   tierras), con «varios» donde no lo es; lo que se escribe va a todas, en un paso de deshacer. Las
 *   vigas centradoras son de cada pilar: se eligen con una sola. «Unir en una combinada» (ZC-a) las
 *   cambia por una zapata combinada, si sus pilares están alineados.
 * - Una combinada (ZC): sus pilares, el lindero de un extremo o el centro, sus medidas, su hormigón y
 *   sus tierras; «Separar» la deshace en aisladas sin medidas.
 *
 * Cada cambio es un paso de deshacer.
 */
import { Combine, Split, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { LINDEROS, textoBarrasZapata, type Lindero } from "../../../src/comprobaciones/armado.ts";
import { combinadaCambiada, conMedidasCombinada, geometriaCombinada, idCombinada, leerIdCombinada, operacionCombinadas, separarCombinada, unirZapatas, type ZapataCombinada } from "../../../src/editor/combinadas.ts";
import { idZapata } from "../../../src/editor/zapatas.ts";
import { candidatosCentradora, comunZapatas, conMedidas, geometriaZapata, leerIdZapata, linderosDeTipo, nombreLindero, operacionZapatas, tipoZapata, VARIOS, zapataCambiada, zapatasCambiadas, type GeometriaZapata, type TipoZapata, type Zapata } from "../../../src/editor/zapatas.ts";
import { IcZapata } from "../armazon/iconos.tsx";
import { Cabecera, Seccion } from "../componentes/comunes.tsx";
import { useVisor } from "../contexto.ts";
import { NumeroCampo, Segmentado } from "../dibujo/Plantilla.tsx";
import { fmt, textoApp } from "../fmt.ts";
import { balastoCalculo } from "../../../src/agente/cimentacionCalculo.ts";

/** Las esquinas: los dos linderos contiguos de cada una. */
const ESQUINAS: readonly [Lindero, Lindero][] = [
  ["+x", "+y"],
  ["-x", "+y"],
  ["-x", "-y"],
  ["+x", "-y"],
];

const claveEsquina = (ls: readonly Lindero[]) => ESQUINAS.findIndex((e) => e.every((l) => ls.includes(l)));

export function FichaZapatas({ ids }: { ids: string[] }) {
  const { proyecto, setElegidos } = useVisor();
  const ed = proyecto.edicion;
  const [error, setError] = useState<string | null>(null);
  if (!ed) return null;
  const m = ed.proyecto.modelo;
  const armado = ed.proyecto.armado;
  const pilares = ids.map((id) => leerIdZapata(m, armado, id)).filter((p): p is string => p !== null);
  if (!pilares.length) return null;
  const editar = (cambios: Record<string, Zapata | null>, etiqueta: string) => {
    const a = ed.editar(operacionZapatas(armado, cambios), etiqueta);
    if (!a.ok) return setError(a.errores.map((e) => textoApp(e.mensaje)).join(" "));
    setError(null);
    return true;
  };
  const quitar = (
    <button
      type="button"
      className="btn"
      onClick={() => {
        if (editar(Object.fromEntries(pilares.map((p) => [p, null])), pilares.length > 1 ? `Quitar ${pilares.length} zapatas` : `Quitar la zapata de ${pilares[0]}`)) setElegidos([]);
      }}
      title="Quita la zapata del proyecto: el pilar sigue empotrado en el cálculo, pero ya no se comprueba su cimentación"
    >
      <Trash2 size={14} aria-hidden="true" /> {pilares.length > 1 ? `Quitar las ${pilares.length}` : "Quitar la zapata"}
    </button>
  );
  if (pilares.length > 1) {
    const zs = Object.fromEntries(pilares.map((p) => [p, armado!.zapatas![p]!]));
    const unir = (
      <button
        type="button"
        className="btn"
        onClick={() => {
          const r = unirZapatas(m, armado, pilares);
          if (!r.ok) return setError(r.mensaje);
          const a = ed.editar(r.operacion, `Unir ${pilares.join(", ")} en la zapata combinada ${r.id}`);
          if (!a.ok) return setError(a.errores.map((e) => textoApp(e.mensaje)).join(" "));
          setError(null);
          setElegidos([idCombinada(r.id)]);
        }}
        title="Unir en una combinada: una sola zapata rectangular bajo todos estos pilares, si están alineados (como mucho 15°). Sus medidas y su armado los propone Comprobación"
      >
        <Combine size={14} aria-hidden="true" /> Unir en una combinada
      </button>
    );
    return (
      <FichaVarias
        pilares={pilares}
        zs={zs}
        quitar={<>{unir}{quitar}</>}
        error={error}
        cambiar={(c, etiqueta) => {
          const r = zapatasCambiadas(zs, c);
          if (!r.ok) return setError(r.mensaje);
          editar(r.zapatas, `${etiqueta} (${pilares.length} zapatas)`);
        }}
      />
    );
  }
  const p = pilares[0]!;
  const z = armado!.zapatas![p]!;
  const g = geometriaZapata(m, p);
  return <FichaUna pilar={p} z={z} g={g} quitar={quitar} error={error} cambiar={(c, etiqueta) => {
    const r = zapataCambiada(z, c);
    if (!r.ok) return setError(r.mensaje);
    editar({ [p]: r.zapata }, etiqueta);
  }} />;
}

function FichaUna({ pilar, z, g, quitar, error, cambiar }: { pilar: string; z: Zapata; g: GeometriaZapata | null; quitar: ReactNode; error: string | null; cambiar: (c: Partial<Zapata>, etiqueta: string) => void }) {
  const { proyecto } = useVisor();
  const ed = proyecto.edicion!;
  const m = ed.proyecto.modelo;
  const obra = ed.proyecto.obra;
  // ZT: con la cimentación en el cálculo, la zapata entra en él (si tiene sus tres medidas)
  const k = balastoCalculo(ed.proyecto.armado);
  const tipo = tipoZapata(z);
  const ls = z.linderos ?? [];
  const nombre = (l: Lindero) => (g ? `${nombreLindero(g, l)} (${l})` : l);
  const ponerTipo = (t: TipoZapata) => {
    if (t === tipo) return;
    const linderos: Lindero[] = t === "centrada" ? [] : t === "medianera" ? [ls[0] ?? "+x"] : ls.length === 2 ? [...ls] : [...(ESQUINAS.find((e) => e.includes(ls[0] ?? "+x")) ?? ESQUINAS[0]!)];
    cambiar({ linderos }, `Zapata de ${pilar}: ${t}`);
  };
  const candidatos = candidatosCentradora(m, pilar);
  const hormigones = m.materiales.filter((x) => x.tipo === "hormigon");
  const dePorObra = obra?.materiales?.zapatas;
  const [dims, setDims] = useState<{ B?: number; L?: number; h?: number }>({});
  const medidas = { B: dims.B ?? z.B, L: dims.L ?? z.L, h: dims.h ?? z.h };
  const medida = (k: "B" | "L" | "h", v: number | undefined) => {
    const n = { ...medidas, [k]: v };
    const todas = n.B !== undefined && n.L !== undefined && n.h !== undefined;
    const ninguna = n.B === undefined && n.L === undefined && n.h === undefined;
    if (todas || ninguna) {
      setDims({});
      cambiar({ B: n.B, L: n.L, h: n.h }, `Medidas de la zapata de ${pilar}`);
    } else setDims({ B: n.B, L: n.L, h: n.h });
  };
  const incompletas = dims.B !== undefined || dims.L !== undefined || dims.h !== undefined;
  return (
    <div role="region" aria-label={`Zapata de ${pilar}`}>
      <Cabecera icono={IcZapata} tipo="Zapata" titulo={`Zapata de ${pilar}`} detalle={g ? `En ${g.planta}, bajo ${pilar}. ${k !== null ? `Con las zapatas en el cálculo (balasto ${fmt(k, 0)} kN/m³), entra en él sobre el terreno si tiene B, L y h: cambiar sus medidas pide recalcular.` : "No entra en el cálculo: el pilar va empotrado en su base."}` : `${pilar} no tiene una sección rectangular o circular en su base: su zapata no se comprueba.`} />
      <Seccion titulo="Posición" valor={tipo}>
        <div className="py-1">
          <Segmentado
            etiqueta="tipo"
            valor={tipo}
            opciones={[
              ["centrada", "Centrada"],
              ["medianera", "Medianera"],
              ["esquina", "Esquina"],
            ]}
            onCambio={ponerTipo}
            ayuda={tipo === "centrada" ? "El pilar en el centro de la zapata." : "El lado del lindero: la cara del pilar que queda en el borde de la zapata."}
          />
          {tipo === "medianera" && (
            <label className="campo">
              <span>Lindero</span>
              <select className="sel w-full" value={ls[0]} onChange={(x) => cambiar({ linderos: [x.target.value as Lindero] }, `Lindero de la zapata de ${pilar}`)}>
                {LINDEROS.map((l) => (
                  <option key={l} value={l}>
                    {nombre(l)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {tipo === "esquina" && (
            <label className="campo">
              <span>Esquina</span>
              <select className="sel w-full" value={claveEsquina(ls)} onChange={(x) => cambiar({ linderos: [...ESQUINAS[Number(x.target.value)]!] }, `Esquina de la zapata de ${pilar}`)}>
                {ESQUINAS.map((e, i) => (
                  <option key={i} value={i}>
                    {e.map(nombre).join(" y ")}
                  </option>
                ))}
              </select>
            </label>
          )}
          {ls.map((_, i) => (
            <label key={i} className="campo">
              <span>{ls.length > 1 ? `Centradora ${i + 1}` : "Viga centradora"}</span>
              <select
                className="sel w-full"
                value={z.centradoras?.[i] ?? ""}
                onChange={(x) => {
                  const c = [...(z.centradoras ?? [])];
                  if (x.target.value) c[i] = x.target.value;
                  else c.splice(i, 1);
                  cambiar({ centradoras: c.filter(Boolean) }, `Centradora de la zapata de ${pilar}`);
                }}
                title="La viga que va al pilar interior y se lleva la excentricidad de la zapata en su dirección"
              >
                <option value="">Ninguna</option>
                {candidatos.map((c) => (
                  <option key={c.id} value={c.id} disabled={(z.centradoras ?? []).includes(c.id) && z.centradoras?.[i] !== c.id}>
                    A {c.id} · {fmt(c.distancia, 2)} m
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </Seccion>
      <Seccion titulo="Medidas" valor={conMedidas(z) ? `${fmt(z.B, 2)} × ${fmt(z.L, 2)} × ${fmt(z.h, 2)} m` : "las propone Comprobación"}>
        <div className="py-1">
          <NumeroCampo etiqueta="B" unidad="m" valor={medidas.B} vacio="la propuesta" onCambio={(v) => medida("B", v)} ayuda="El lado según el canto h del pilar (con giro 0, según X)." />
          <NumeroCampo etiqueta="L" unidad="m" valor={medidas.L} vacio="la propuesta" onCambio={(v) => medida("L", v)} ayuda="El lado a 90°." />
          <NumeroCampo etiqueta="h" unidad="m" valor={medidas.h} vacio="la propuesta" onCambio={(v) => medida("h", v)} ayuda="El canto. Las tres medidas van juntas; vacías, las propone Comprobación." />
          {incompletas && <p className="msj warn">Faltan medidas: las tres van juntas.</p>}
        </div>
      </Seccion>
      <Seccion titulo="Hormigón y tierras">
        <div className="py-1">
          <label className="campo">
            <span>Hormigón</span>
            <select className="sel w-full" value={z.material ?? ""} onChange={(x) => cambiar({ material: x.target.value || undefined }, `Hormigón de la zapata de ${pilar}`)}>
              <option value="">{dePorObra ? `El de la obra (${dePorObra})` : "El de la obra (HA-25 si no hay)"}</option>
              {hormigones.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.id}
                </option>
              ))}
            </select>
          </label>
          <NumeroCampo etiqueta="Tierras encima" unidad="m" valor={z.tierras} cero vacio={obra?.terreno?.tierras !== undefined ? `las de la obra (${fmt(obra.terreno.tierras, 2)} m)` : "las de la obra"} onCambio={(v) => cambiar({ tierras: v }, `Tierras sobre la zapata de ${pilar}`)} ayuda="El espesor de tierras sobre su cara superior; vacío, el de Datos de la obra." />
        </div>
      </Seccion>
      <Seccion titulo="Parrillas" valor={z.inferior ? "en Comprobación" : "sin armar"}>
        <p className="nota">
          {z.inferior ? `Inferior: x ${textoBarrasZapata(z.inferior.x)}, y ${textoBarrasZapata(z.inferior.y)}.` : "Sin parrillas."}
          {z.superior ? ` Superior: x ${textoBarrasZapata(z.superior.x)}, y ${textoBarrasZapata(z.superior.y)}.` : ""} Se proponen y se cambian en Comprobación · Zapatas.
        </p>
      </Seccion>
      <div className="flex gap-2 px-3.5 py-2">{quitar}</div>
      {error && <p className="msj fail">{error}</p>}
    </div>
  );
}

/** Varias zapatas: lo común, y lo que se escribe, a todas. */
function FichaVarias({ pilares, zs, quitar, error, cambiar }: { pilares: string[]; zs: Record<string, Zapata>; quitar: ReactNode; error: string | null; cambiar: (c: Partial<Zapata> | ((z: Zapata) => Partial<Zapata>), etiqueta: string) => void }) {
  const { proyecto } = useVisor();
  const ed = proyecto.edicion!;
  const m = ed.proyecto.modelo;
  const obra = ed.proyecto.obra;
  const lista = pilares.map((p) => zs[p]!);
  const c = comunZapatas(lista);
  // Los linderos se nombran como se ven en la planta si todos los pilares tienen el mismo giro
  const geos = pilares.map((p) => geometriaZapata(m, p));
  const g0 = geos[0];
  const mismoGiro = g0 && geos.every((g) => g && Math.abs(g.giro - g0.giro) < 1e-9);
  const nombre = (l: Lindero) => (mismoGiro ? `${nombreLindero(g0, l)} (${l})` : l);
  const ponerTipo = (t: TipoZapata) => cambiar((z) => ({ linderos: linderosDeTipo(z, t) }), `Zapatas: ${t}`);
  const hormigones = m.materiales.filter((x) => x.tipo === "hormigon");
  const dePorObra = obra?.materiales?.zapatas;
  // Las medidas van juntas: lo escrito espera hasta que cada zapata tenga las tres (o ninguna)
  const [dims, setDims] = useState<Partial<Record<"B" | "L" | "h", number | undefined>>>({});
  const mostrada = (k: "B" | "L" | "h") => (k in dims ? dims[k] : c[k] === VARIOS ? undefined : c[k]);
  const vacio = (k: "B" | "L" | "h") => (!(k in dims) && c[k] === VARIOS ? "varios" : "la propuesta");
  const medida = (k: "B" | "L" | "h", v: number | undefined) => {
    const n = { ...dims, [k]: v };
    const de = (z: Zapata) => ({ B: "B" in n ? n.B : z.B, L: "L" in n ? n.L : z.L, h: "h" in n ? n.h : z.h });
    const valen = lista.every((z) => {
      const t = de(z);
      const todas = t.B !== undefined && t.L !== undefined && t.h !== undefined;
      return todas || (t.B === undefined && t.L === undefined && t.h === undefined);
    });
    if (valen) {
      setDims({});
      cambiar(de, "Medidas de las zapatas");
    } else setDims(n);
  };
  const ls = c.linderos === VARIOS ? null : c.linderos;
  const conCentradoras = lista.filter((z) => z.centradoras?.length).length;
  const textoMedida = (k: "B" | "L" | "h") => (c[k] === VARIOS ? "varios" : c[k] === undefined ? "—" : fmt(c[k] as number, 2));
  return (
    <div role="region" aria-label="Zapatas elegidas">
      <Cabecera icono={IcZapata} tipo="Zapatas" titulo={`${pilares.length} zapatas`} detalle={pilares.join(", ")} />
      <Seccion titulo="Posición" valor={c.tipo === VARIOS ? "varios" : c.tipo}>
        <div className="py-1">
          <Segmentado
            etiqueta="tipo"
            valor={(c.tipo === VARIOS ? "" : c.tipo) as TipoZapata}
            opciones={[
              ["centrada", "Centrada"],
              ["medianera", "Medianera"],
              ["esquina", "Esquina"],
            ]}
            onCambio={ponerTipo}
            ayuda={c.tipo === VARIOS ? "Son de varios tipos: elegir uno lo pone en todas (cada una conserva su lindero si lo tenía)." : undefined}
          />
          {c.tipo === "medianera" && (
            <label className="campo">
              <span>Lindero</span>
              <select className="sel w-full" value={ls?.[0] ?? ""} onChange={(x) => cambiar({ linderos: [x.target.value as Lindero] }, "Lindero de las zapatas")}>
                {!ls && <option value="">Varios</option>}
                {LINDEROS.map((l) => (
                  <option key={l} value={l}>
                    {nombre(l)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {c.tipo === "esquina" && (
            <label className="campo">
              <span>Esquina</span>
              <select className="sel w-full" value={ls ? claveEsquina(ls) : ""} onChange={(x) => cambiar({ linderos: [...ESQUINAS[Number(x.target.value)]!] }, "Esquina de las zapatas")}>
                {!ls && <option value="">Varias</option>}
                {ESQUINAS.map((e, i) => (
                  <option key={i} value={i}>
                    {e.map(nombre).join(" y ")}
                  </option>
                ))}
              </select>
            </label>
          )}
          {conCentradoras > 0 && <p className="nota">{conCentradoras === 1 ? "Una lleva" : `${conCentradoras} llevan`} viga centradora: las centradoras se eligen zapata a zapata.</p>}
        </div>
      </Seccion>
      <Seccion titulo="Medidas" valor={c.B === undefined && c.L === undefined && c.h === undefined ? "las propone Comprobación" : `${(["B", "L", "h"] as const).map(textoMedida).join(" × ")} m`}>
        <div className="py-1">
          <NumeroCampo etiqueta="B" unidad="m" valor={mostrada("B")} vacio={vacio("B")} onCambio={(v) => medida("B", v)} ayuda="El lado según el canto h del pilar (con giro 0, según X). Lo escrito va a todas." />
          <NumeroCampo etiqueta="L" unidad="m" valor={mostrada("L")} vacio={vacio("L")} onCambio={(v) => medida("L", v)} ayuda="El lado a 90°. Lo escrito va a todas." />
          <NumeroCampo etiqueta="h" unidad="m" valor={mostrada("h")} vacio={vacio("h")} onCambio={(v) => medida("h", v)} ayuda="El canto. Las tres medidas de cada zapata van juntas; vacías, las propone Comprobación." />
          {Object.keys(dims).length > 0 && <p className="msj warn">Faltan medidas: alguna zapata se quedaría sin las tres.</p>}
        </div>
      </Seccion>
      <Seccion titulo="Hormigón y tierras">
        <div className="py-1">
          <label className="campo">
            <span>Hormigón</span>
            <select className="sel w-full" value={c.material === VARIOS ? "__varios__" : (c.material ?? "")} onChange={(x) => cambiar({ material: x.target.value || undefined }, "Hormigón de las zapatas")}>
              {c.material === VARIOS && (
                <option value={"__varios__"} disabled>
                  Varios
                </option>
              )}
              <option value="">{dePorObra ? `El de la obra (${dePorObra})` : "El de la obra (HA-25 si no hay)"}</option>
              {hormigones.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.id}
                </option>
              ))}
            </select>
          </label>
          <NumeroCampo etiqueta="Tierras encima" unidad="m" valor={c.tierras === VARIOS ? undefined : c.tierras} cero vacio={c.tierras === VARIOS ? "varias" : obra?.terreno?.tierras !== undefined ? `las de la obra (${fmt(obra.terreno.tierras, 2)} m)` : "las de la obra"} onCambio={(v) => cambiar({ tierras: v }, "Tierras sobre las zapatas")} ayuda="El espesor de tierras sobre su cara superior; vacío, el de Datos de la obra. Lo escrito va a todas." />
        </div>
      </Seccion>
      <div className="flex gap-2 px-3.5 py-2">{quitar}</div>
      {error && <p className="msj fail">{error}</p>}
    </div>
  );
}

/** ZC: una zapata combinada elegida en Modelo (`<id>/ZC`). */
export function FichaCombinada({ id: idSel }: { id: string }) {
  const { proyecto, setElegidos } = useVisor();
  const ed = proyecto.edicion;
  const [error, setError] = useState<string | null>(null);
  const [dims, setDims] = useState<{ L?: number; B?: number; h?: number }>({});
  if (!ed) return null;
  const m = ed.proyecto.modelo;
  const armado = ed.proyecto.armado;
  const obra = ed.proyecto.obra;
  const id = leerIdCombinada(armado, idSel);
  if (!id) return null;
  const z = armado!.zapatasCombinadas![id]!;
  const g = geometriaCombinada(m, id, z);
  const editar = (op: Parameters<typeof ed.editar>[0], etiqueta: string) => {
    const a = ed.editar(op, etiqueta);
    if (!a.ok) return setError(a.errores.map((e) => textoApp(e.mensaje)).join(" ")), false;
    setError(null);
    return true;
  };
  const cambiar = (c: Partial<ZapataCombinada>, etiqueta: string) => {
    const r = combinadaCambiada(z, c);
    if (!r.ok) return setError(r.mensaje);
    editar(operacionCombinadas(armado, { [id]: r.zapata }), etiqueta);
  };
  const medidas = { L: dims.L ?? z.L, B: dims.B ?? z.B, h: dims.h ?? z.h };
  const medida = (k: "L" | "B" | "h", v: number | undefined) => {
    const n = { ...medidas, [k]: v };
    const todas = n.L !== undefined && n.B !== undefined && n.h !== undefined;
    const ninguna = n.L === undefined && n.B === undefined && n.h === undefined;
    if (todas || ninguna) {
      setDims({});
      cambiar({ L: n.L, B: n.B, h: n.h }, `Medidas de la zapata combinada ${id}`);
    } else setDims(n);
  };
  const incompletas = dims.L !== undefined || dims.B !== undefined || dims.h !== undefined;
  const primero = z.pilares[0]!;
  const ultimo = z.pilares[z.pilares.length - 1]!;
  const posicion = z.lindero ?? "libre";
  const hormigones = m.materiales.filter((x) => x.tipo === "hormigon");
  const dePorObra = obra?.materiales?.zapatas;
  return (
    <div role="region" aria-label={`Zapata combinada ${id}`}>
      <Cabecera icono={IcZapata} tipo="Zapata combinada" titulo={id} detalle={g ? `En ${g.planta}, bajo ${z.pilares.join(", ")}. ${balastoCalculo(armado) !== null ? `Con las zapatas en el cálculo (balasto ${fmt(balastoCalculo(armado)!, 0)} kN/m³), entra en él sobre el terreno si tiene L, B y h: cambiar sus medidas pide recalcular.` : "No entra en el cálculo: los pilares van empotrados en su base."}` : `Sus pilares (${z.pilares.join(", ")}) ya no están alineados o no arrancan en la misma planta: no se comprueba.`} />
      <Seccion titulo="Pilares" valor={z.pilares.join(" – ")}>
        <p className="nota">A lo largo, de {primero} a {ultimo}: L va según esa recta y B, a 90°. Para cambiar los pilares, «Separar» y volver a unir.</p>
      </Seccion>
      <Seccion titulo="Posición" valor={posicion === "libre" ? (z.centro !== undefined ? "centro dado" : "en la resultante") : "con lindero"}>
        <div className="py-1">
          <Segmentado
            etiqueta="lindero"
            valor={posicion}
            opciones={[
              ["libre", "Sin lindero"],
              ["inicio", `En ${primero}`],
              ["fin", `En ${ultimo}`],
            ]}
            onCambio={(v) => cambiar({ lindero: v === "libre" ? undefined : v }, `Lindero de la zapata combinada ${id}`)}
            ayuda="Con lindero, la zapata acaba enrasada con la cara de fuera del pilar de ese extremo. Sin él, centrada en la resultante de las cargas de sus pilares, o donde se diga."
          />
          {posicion === "libre" && (
            <NumeroCampo
              etiqueta="Centro"
              unidad="m"
              valor={z.centro}
              cero
              vacio={g && !g.provisional ? `en la resultante (${fmt(g.centro, 2)})` : "en la resultante"}
              onCambio={(v) => cambiar({ centro: v }, `Centro de la zapata combinada ${id}`)}
              ayuda={`El centro a lo largo, en metros desde el eje de ${primero} hacia ${ultimo}. Vacío, el de la resultante de las cargas permanentes y variables.`}
            />
          )}
        </div>
      </Seccion>
      <Seccion titulo="Medidas" valor={conMedidasCombinada(z) ? `${fmt(z.L, 2)} × ${fmt(z.B, 2)} × ${fmt(z.h, 2)} m` : "las propone Comprobación"}>
        <div className="py-1">
          <NumeroCampo etiqueta="L" unidad="m" valor={medidas.L} vacio="la propuesta" onCambio={(v) => medida("L", v)} ayuda="El largo, según la recta de los pilares." />
          <NumeroCampo etiqueta="B" unidad="m" valor={medidas.B} vacio="la propuesta" onCambio={(v) => medida("B", v)} ayuda="El ancho, a 90°." />
          <NumeroCampo etiqueta="h" unidad="m" valor={medidas.h} vacio="la propuesta" onCambio={(v) => medida("h", v)} ayuda="El canto. Las tres medidas van juntas; vacías, las propone Comprobación." />
          {incompletas && <p className="msj warn">Faltan medidas: las tres van juntas.</p>}
        </div>
      </Seccion>
      <Seccion titulo="Hormigón y tierras">
        <div className="py-1">
          <label className="campo">
            <span>Hormigón</span>
            <select className="sel w-full" value={z.material ?? ""} onChange={(x) => cambiar({ material: x.target.value || undefined }, `Hormigón de la zapata combinada ${id}`)}>
              <option value="">{dePorObra ? `El de la obra (${dePorObra})` : "El de la obra (HA-25 si no hay)"}</option>
              {hormigones.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.id}
                </option>
              ))}
            </select>
          </label>
          <NumeroCampo etiqueta="Tierras encima" unidad="m" valor={z.tierras} cero vacio={obra?.terreno?.tierras !== undefined ? `las de la obra (${fmt(obra.terreno.tierras, 2)} m)` : "las de la obra"} onCambio={(v) => cambiar({ tierras: v }, `Tierras sobre la zapata combinada ${id}`)} ayuda="El espesor de tierras sobre su cara superior; vacío, el de Datos de la obra." />
        </div>
      </Seccion>
      <Seccion titulo="Armado" valor={z.inferior ? "en Comprobación" : "sin armar"}>
        <p className="nota">
          {z.inferior ? `Inferior: a lo largo ${textoBarrasZapata(z.inferior.x)}, a lo ancho ${textoBarrasZapata(z.inferior.y)}.` : "Sin armar."}
          {z.superior ? ` Superior a lo largo: ${textoBarrasZapata(z.superior)}.` : ""} Se propone y se cambia en Comprobación · Zapatas.
        </p>
      </Seccion>
      <div className="flex gap-2 px-3.5 py-2">
        <button
          type="button"
          className="btn"
          onClick={() => {
            if (editar(separarCombinada(armado, id), `Separar la zapata combinada ${id}`)) setElegidos(z.pilares.map(idZapata));
          }}
          title="Separar: cada pilar vuelve a su zapata aislada, sin medidas (las propone Comprobación)"
        >
          <Split size={14} aria-hidden="true" /> Separar
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            if (editar(operacionCombinadas(armado, { [id]: null }), `Quitar la zapata combinada ${id}`)) setElegidos([]);
          }}
          title="Quita la zapata combinada: los pilares siguen empotrados en el cálculo, pero sin zapata no se comprueba su cimentación"
        >
          <Trash2 size={14} aria-hidden="true" /> Quitar
        </button>
      </div>
      {error && <p className="msj fail">{error}</p>}
    </div>
  );
}
