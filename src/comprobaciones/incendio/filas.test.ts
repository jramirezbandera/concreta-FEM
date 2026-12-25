/**
 * Las comprobaciones de incendio una a una (`docs/fem3d/incendio.md` §11): lo que dice cada fila es lo que dice el
 * resultado del que sale, y la opción de la tabla que se enseña es una por la que la sección pasa.
 */
import { expect, it } from "vitest";
import { seccionCatalogo } from "../../../validacion/ae/modelos.ts";
import type { ClaseR, TipoHormigon } from "../concreta/lib/incendio/anejoC.ts";
import { incendioAcero } from "./acero.ts";
import { filasDeIncendio } from "./filas.ts";
import { clasesHormigon, incendioHormigon, type SeccionFuego } from "./hormigon.ts";
import { porEnsayo } from "./resultado.ts";

function azar(semilla: number) {
  let s = semilla >>> 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
}
const CLASES = [30, 60, 90, 120, 180, 240] as const;
const TIPOS: TipoHormigon[] = ["soporte", "muroUnaCara", "muroDosCaras", "vigaTresCaras", "vigaTodasCaras", "losaUnaDireccion", "losaDosDirecciones", "forjadoBidireccional"];

it("hormigón: las filas cumplen si y sólo si la tabla deja pasar esa clase", () => {
  const r = azar(7);
  const cuenta = { ok: 0, fail: 0 };
  for (let i = 0; i < 6000; i++) {
    const tipo = TIPOS[i % TIPOS.length]!;
    const s: SeccionFuego = {
      tipo,
      b: Math.round(80 + 400 * r()),
      h: Math.round(150 + 500 * r()),
      barras: Array.from({ length: 1 + Math.floor(3 * r()) }, () => ({ As: 100 + 900 * r(), eje: 15 + 70 * r(), ...(tipo.startsWith("viga") ? { esquina: r() } : {}) })),
      ...(tipo === "soporte" || tipo.startsWith("muro") ? {} : { mufi: 0.3 + 0.5 * r() }),
      ...(tipo === "losaDosDirecciones" ? { relacionLuces: 1 + 1.5 * r() } : {}),
      ...(r() < 0.3 ? { aridoCalizo: true } : {}),
      ...(r() < 0.2 ? { sinNegativos: "la superior corrida no llega" } : {}),
    };
    const clase: ClaseR = CLASES[Math.floor(6 * r())]!;
    const prot = r() < 0.3 ? ({ tipo: "guarnecido", espesor: 15 } as const) : null;
    const filas = filasDeIncendio(incendioHormigon([s], { resistencia: clase, origen: "obra" }, prot));
    const pasa = clasesHormigon(s, prot?.espesor ?? 0).find((p) => p.clase === clase)!.cumple;
    expect(filas.length, JSON.stringify(s)).toBeGreaterThan(0);
    expect(filas.every((f) => f.estado === "ok"), `R ${clase} ${JSON.stringify(s)} ${JSON.stringify(filas)}`).toBe(pasa);
    for (const f of filas) if (f.aprovechamiento !== null) expect(f.aprovechamiento <= 1 + 1e-12, JSON.stringify(f)).toBe(f.estado === "ok");
    cuenta[pasa ? "ok" : "fail"]++;
  }
  expect(Math.min(cuenta.ok, cuenta.fail)).toBeGreaterThan(500);
});

it("acero: la fila dice lo mismo que el resultado, revestido o no", () => {
  const cuenta: Record<string, number> = {};
  for (const perfil of ["IPE240", "HEB200", "HEB300"])
    for (const resistencia of [30, 60, 90, 120] as const)
      for (const mufi of [0.35, 0.45, 0.65])
        for (const prot of [null, { tipo: "yeso", clase: "F", espesor: 15 }, { tipo: "yeso", clase: "F", espesor: 40 }, { tipo: "yeso", clase: "F", espesor: 40, fallo: 50 }, { tipo: "aislamiento", dLambda: 0.12 }] as const) {
          const r = incendioAcero(seccionCatalogo(perfil), { resistencia, origen: "obra" }, ["arriba", "abajo", "izquierda", "derecha"] as never, prot as never, { mufi });
          const [f, ...mas] = filasDeIncendio(r);
          if (r.estado === "sin-comprobar") {
            expect(f).toBeUndefined();
            continue;
          }
          expect(mas).toEqual([]);
          expect(f!.estado === "ok", JSON.stringify([perfil, resistencia, mufi, prot, r, f])).toBe(r.estado !== "necesita-proteccion");
          cuenta[r.estado] = (cuenta[r.estado] ?? 0) + 1;
        }
  expect(Object.keys(cuenta).sort()).toEqual(["cumple", "necesita-proteccion", "protegida"].filter((k) => cuenta[k]));
  expect(cuenta["protegida"] ?? 0).toBeGreaterThan(5);
  expect(cuenta["necesita-proteccion"] ?? 0).toBeGreaterThan(5);
});

it("un sistema ensayado: la R del ensayo frente a la que se pide", () => {
  const de = (da: 60 | 90) => filasDeIncendio(porEnsayo({ resistencia: 90, origen: "obra" }, { tipo: "ensayo", resistencia: da }));
  expect(de(90)).toMatchObject([{ id: "incendio/ensayo", estado: "ok", aprovechamiento: 1, regla: true }]);
  expect(de(60)).toMatchObject([{ estado: "fail", aprovechamiento: 1.5 }]);
});
