/**
 * Un grupo plegado de Propiedades, con lo que vale a la vista en su título: así se sabe qué hay sin
 * abrirlo. Se abre solo cuando algo suyo pide atención (falta, da error o no está como por defecto).
 */
import { useEffect, useState, type ReactNode } from "react";

export function Plegado({ titulo, abierto = false, valor, children }: { titulo: string; abierto?: boolean; valor?: string | null; children: ReactNode }) {
  const [abierta, setAbierta] = useState(abierto);
  useEffect(() => {
    if (abierto) setAbierta(true);
  }, [abierto]);
  return (
    <details className="campo-plegado" open={abierta} onToggle={(e) => setAbierta(e.currentTarget.open)}>
      <summary className="campo-grupo" data-valor={valor || undefined}>
        {titulo}
      </summary>
      <div className="form-sub">{children}</div>
    </details>
  );
}
