/**
 * Propiedades de las zapatas elegidas en Modelo (CO5). La zapata es un dato de `armado.zapatas`, fuera
 * del modelo (CO-j): cambiarla no recalcula.
 *
 * - Una: su posición (centrada, medianera o de esquina, con el lado del lindero nombrado como se ve
 *   en la planta), sus vigas centradoras al pilar interior, sus medidas (vacías, las propone
 *   Comprobación), su hormigón y las tierras que lleva encima. Sus parrillas se ven y se editan en
 *   Comprobación.
 * - Varias: cuántas y «Quitar».
 *
 * Cada cambio es un paso de deshacer.
 */
import { Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { LINDEROS, textoBarrasZapata, type Lindero } from "../../../src/comprobaciones/armado.ts";
import { candidatosCentradora, conMedidas, geometriaZapata, leerIdZapata, nombreLindero, operacionZapatas, tipoZapata, zapataCambiada, type GeometriaZapata, type TipoZapata, type Zapata } from "../../../src/editor/zapatas.ts";
import { IcZapata } from "../armazon/iconos.tsx";
import { Cabecera, Seccion } from "../componentes/comunes.tsx";
import { useVisor } from "../contexto.ts";
import { NumeroCampo, Segmentado } from "../dibujo/Plantilla.tsx";
import { fmt, textoApp } from "../fmt.ts";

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
  if (pilares.length > 1)
    return (
      <div role="region" aria-label="Zapatas elegidas">
        <Cabecera icono={IcZapata} tipo="Zapatas" titulo={`${pilares.length} zapatas`} detalle={pilares.join(", ")} />
        <div className="flex gap-2 px-3.5 py-2">{quitar}</div>
        {error && <p className="msj fail">{error}</p>}
      </div>
    );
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
      <Cabecera icono={IcZapata} tipo="Zapata" titulo={`Zapata de ${pilar}`} detalle={g ? `En ${g.planta}, bajo ${pilar}. No entra en el cálculo: el pilar va empotrado en su base.` : `${pilar} no tiene una sección rectangular o circular en su base: su zapata no se comprueba.`} />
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
