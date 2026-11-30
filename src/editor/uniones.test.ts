import { describe, expect, it } from "vitest";
import { compilar } from "../compilador/compilar.ts";
import type { ModeloFisico } from "../compilador/fisico.ts";
import { porticoArriostrado } from "../pruebas/barras.ts";
import { VERSION_ESQUEMA, type Proyecto } from "../agente/proyecto.ts";
import { aplicar } from "./operaciones.ts";
import { DEF_TABLAS, contexto } from "./tablas.ts";
import { alternarUnion, estadoUnion, marcasUniones, ponerUniones, textoLiberacion, unionesDe } from "./uniones.ts";

const F = false;
const T = true;

describe("uniones de vigas y barras", () => {
  const m = porticoArriostrado() as ModeloFisico;
  const proyecto: Proyecto = { esquema: VERSION_ESQUEMA, modelo: m };
  const viga = m.vigas![0]!;
  const barra = m.barras![0]!;

  it("el estado de un extremo, de sus liberaciones", () => {
    expect(estadoUnion(undefined)).toBe("empotrada");
    expect(estadoUnion([F, F, F, F, F, F])).toBe("empotrada");
    expect(estadoUnion([F, F, F, F, T, T])).toBe("articulada");
    expect(estadoUnion([F, F, F, T, T, T])).toBe("articulada");
    expect(estadoUnion([F, F, F, F, T, F])).toBe("otra");
    expect(estadoUnion([T, F, F, F, T, T])).toBe("otra");
    expect(textoLiberacion([F, F, F, T, T, T])).toBe("T, My y Mz");
    expect(textoLiberacion(undefined)).toBe("nada");
  });

  it("las marcas: dos por pieza, en su extremo y hacia dentro, con su estado", () => {
    const ms = marcasUniones(m);
    expect(ms.length).toBe(2 * ((m.vigas?.length ?? 0) + (m.barras?.length ?? 0)));
    const [i, j] = ms.filter((x) => x.id === barra.id);
    expect([i!.estado, j!.estado]).toEqual(["articulada", "articulada"]);
    expect(i!.p.slice(0, 2)).toEqual([barra.inicio.x, barra.inicio.y]);
    expect(i!.hacia).toEqual(j!.p);
    expect(j!.p[2]).toBeGreaterThan(i!.p[2]);
    expect(i!.plantas).toEqual([barra.inicio.planta, barra.fin.planta]);
    const v = ms.filter((x) => x.id === viga.id);
    expect(v.map((x) => x.estado)).toEqual(["empotrada", "empotrada"]);
    expect(v[0]!.p.slice(0, 2)).toEqual(viga.puntos[0]);
    expect(v[1]!.p.slice(0, 2)).toEqual(viga.puntos[viga.puntos.length - 1]);
  });

  it("articular un extremo de una viga y volver deja el modelo como estaba", () => {
    const o = ponerUniones(m, [{ id: viga.id, fin: "articulada" }])!;
    const a = aplicar(proyecto, o);
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    const v = a.proyecto.modelo.vigas!.find((x) => x.id === viga.id)!;
    expect(v.liberaciones).toEqual({ fin: [F, F, F, F, T, T] });
    expect(unionesDe(a.proyecto.modelo, [viga.id])[0]).toMatchObject({ inicio: "empotrada", fin: "articulada" });
    // Es lo que escribe la tabla
    expect(DEF_TABLAS.vigas.fila(v as never, contexto(a.proyecto.modelo)).libFin).toBe("000011");
    // Y compila
    expect(compilar(a.proyecto.modelo).diagnosticos.filter((d) => d.severidad === "error")).toEqual([]);
    const b = aplicar(a.proyecto, ponerUniones(a.proyecto.modelo, [{ id: viga.id, fin: "empotrada" }])!);
    expect(b.ok && JSON.stringify(b.proyecto.modelo.vigas)).toBe(JSON.stringify(m.vigas));
    expect(b.ok && "liberaciones" in b.proyecto.modelo.vigas!.find((x) => x.id === viga.id)!).toBe(false);
  });

  it("articular conserva la torsión liberada; empotrar la quita; lo que no cambia no da operación", () => {
    expect(ponerUniones(m, [{ id: barra.id, inicio: "articulada", fin: "articulada" }])).toBeNull();
    expect(ponerUniones(m, [{ id: viga.id, inicio: "empotrada" }])).toBeNull();
    expect(ponerUniones(m, [{ id: "no-existe", inicio: "articulada" }])).toBeNull();
    const a = aplicar(proyecto, ponerUniones(m, [{ id: barra.id, fin: "empotrada" }])!);
    expect(a.ok && a.proyecto.modelo.barras!.find((x) => x.id === barra.id)!.liberaciones).toEqual({ inicio: barra.liberaciones!.inicio });
  });

  it("varias a la vez, un lote; el clic en una marca alterna", () => {
    const ids = [viga.id, barra.id];
    const o = ponerUniones(m, ids.map((id) => ({ id, inicio: "articulada" as const, fin: "empotrada" as const })))!;
    expect(o.op).toBe("lote");
    const a = aplicar(proyecto, o);
    expect(a.ok && unionesDe(a.proyecto.modelo, ids).map((x) => [x.inicio, x.fin])).toEqual([["articulada", "empotrada"], ["articulada", "empotrada"]]);
    expect(alternarUnion({ id: "V", extremo: "fin", estado: "empotrada" })).toEqual({ id: "V", fin: "articulada" });
    expect(alternarUnion({ id: "V", extremo: "inicio", estado: "articulada" })).toEqual({ id: "V", inicio: "empotrada" });
    expect(alternarUnion({ id: "V", extremo: "inicio", estado: "otra" })).toEqual({ id: "V", inicio: "empotrada" });
  });
});
