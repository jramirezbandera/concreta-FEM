/**
 * JU6 (`docs/fem3d/justificacion.md` §11): la hoja en PDF de la pieza del banco de armado, con sus comprobaciones y
 * su desarrollo. La hace el worker, con el armado que se ve.
 */
import { ChevronDown, FileText } from "lucide-react";
import { useState } from "react";
import type { AlcanceHoja } from "../../../src/visor/hojas.ts";
import { MenuFlotante } from "../armazon/Disposicion.tsx";
import { useVisor } from "../contexto.ts";
import { textoApp } from "../fmt.ts";
import { descargar } from "../sesion/origen.ts";
import type { ConQueJustificar } from "./Justificacion.tsx";

/** Un nombre de fichero, de unos textos cualesquiera. */
export const nombreHoja = (...partes: (string | undefined)[]): string =>
  `${partes.filter((x): x is string => !!x?.trim()).map((x) => x.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim()).join(" - ")}.pdf`;

export function HojaPieza({ con, clave, obra, onError }: { con: ConQueJustificar; clave: string; obra?: string | undefined; onError: (e: string | null) => void }) {
  const { proyecto } = useVisor();
  const [haciendo, setHaciendo] = useState(false);
  const pedir = async (alcance: AlcanceHoja) => {
    if (!proyecto.cliente || !con || haciendo) return;
    setHaciendo(true);
    onError(null);
    try {
      const r = await proyecto.cliente.pedir({ tipo: "hojas", ...con, claves: [clave], alcance, ...(obra ? { obra } : {}) });
      if (r.ok) descargar((r.valor as { bytes: Uint8Array<ArrayBuffer> }).bytes, nombreHoja(obra, clave), "application/pdf");
      else if (r.diagnosticos[0]?.codigo !== "visor/cancelado") onError(r.diagnosticos.map((d) => textoApp(d.mensaje)).join(" "));
    } catch {
      onError("El proyecto ha cambiado mientras se hacía la hoja: vuelva a pedirla.");
    } finally {
      setHaciendo(false);
    }
  };
  return (
    <MenuFlotante
      etiqueta="Hoja en PDF"
      boton={({ abierto, alternar, ref }) => (
        <button ref={ref} type="button" className="btn" data-hoja-pdf aria-haspopup="menu" aria-expanded={abierto} aria-busy={haciendo || undefined} disabled={!con || haciendo} title="Hoja en PDF: las comprobaciones de esta pieza, desarrolladas paso a paso" onClick={alternar}>
          <FileText size={14} strokeWidth={1.8} aria-hidden /> Hoja en PDF <ChevronDown size={11} aria-hidden />
        </button>
      )}
    >
      <button type="button" onClick={() => void pedir("mandan")} title="De cada clase de comprobación, la que manda, y todas las que no cumplen">
        Con las que mandan
      </button>
      <button type="button" onClick={() => void pedir("todas")} title="Todas, una detrás de otra: en un muro o una losa son muchas páginas">
        Con todas las comprobaciones
      </button>
    </MenuFlotante>
  );
}
