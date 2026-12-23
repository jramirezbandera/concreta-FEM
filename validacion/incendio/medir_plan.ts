/**
 * Lo medido para el plan del incendio (docs/fem3d/incendio.md): hasta qué R llegan solas las piezas de unos
 * proyectos con su armado escrito, con las tablas de los anejos C y D del DB SI que ya tiene Concreta
 * (`src/lib/incendio`, importadas de la ruta que se le da, sin copiarlas).
 *
 *   bun validacion/incendio/medir_plan.ts "<ruta de concreta-v2>" <proyecto.json>…    escribe out_plan.txt
 *
 * μfi = 0,6 en todo (sin la corrección de la tabla C.1 en el hormigón). Las vigas, con tres caras expuestas;
 * las losas macizas, en dos direcciones; los nervios, sin contar un cerco.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";

const [RUTA, ...FICH] = process.argv.slice(2);
const lib = (f: string) => import(pathToFileURL(join(RUTA!, "src/lib/incendio", f)).href);
const { resistenciaHormigon, entradaHormigonInicial } = await lib("anejoC.ts");
const { coeficienteD1 } = await lib("anejoD.ts");
const out: string[] = [];
const log = (l = "") => void (out.push(l), console.log(l));
const CLASES = [0, 30, 60, 90, 120, 180, 240];

for (const f of FICH) {
  const p = JSON.parse(readFileSync(f, "utf8")), m = p.modelo ?? p.fisico ?? p, a = p.armado ?? {}, r = p.obra?.armado?.recubrimiento ?? 30;
  const sec = new Map<string, any>(m.secciones.map((s: any) => [s.id, s])), mat = new Map<string, any>(m.materiales.map((s: any) => [s.id, s]));
  const cuenta: Record<string, number[]> = {};
  const peor: Record<string, string> = {};
  const poner = (t: string, id: string, e: any) => {
    const q = resistenciaHormigon({ ...entradaHormigonInicial(), rnom: r, mufi: 0.6, ...e });
    const R = q.alcanza ?? 0, c = (cuenta[t] ??= CLASES.map(() => 0));
    if (c.every((x, i) => CLASES[i]! > R - 1 || x === 0) && !c.slice(0, CLASES.indexOf(R) + 1).some((x) => x > 0)) peor[t] = `${id}: R ${R}, ${e.b ?? e.h} mm, eje a ${q.am} mm`;
    c[CLASES.indexOf(R)]!++;
  };
  for (const [id, ts] of Object.entries<any>(a.pilares ?? {})) {
    const s = sec.get(m.pilares.find((x: any) => x.id === id).seccion);
    for (const [k, t] of Object.entries<any>(ts)) if (s.b ?? s.D) poner("pilares", `${id}/${k}`, { tipo: "soporte", b: 1000 * Math.min(s.b ?? s.D, s.h ?? s.D), dCerco: t.cercos.diametro, dBarra: t.esquinas ?? t.barras?.diametro ?? 12 });
  }
  for (const [id, vs] of Object.entries<any>(a.vigas ?? {})) {
    const s = sec.get(m.vigas.find((x: any) => x.id === id).seccion);
    vs.forEach((v: any, i: number) => v && s.b && poner("vigas", `${id}/${i}`, { tipo: "vigaTresCaras", b: 1000 * s.b, h: 1000 * s.h, dCerco: v.cercos.diametro, dBarra: v.inferior.diametro }));
  }
  for (const [id, l] of Object.entries<any>(a.forjados ?? {})) {
    const L = m.losas.find((x: any) => x.id === id), b = l.base["x-inf"];
    if (L.reticular) poner("reticulares", id, { tipo: "forjadoBidireccional", b: 1000 * (L.reticular.nervio ?? L.reticular.bw ?? 0.12), h: 1000 * L.espesor, dBarra: b.diametro, entrevigadoProtegido: false });
    else poner("losas macizas", id, { tipo: "losaDosDirecciones", relacionLuces: 1, b: 1000 * L.espesor, h: 1000 * L.espesor, dBarra: b.diametro });
  }
  for (const [id, w] of Object.entries<any>(a.muros ?? {})) {
    const W = m.muros.find((x: any) => x.id === id), b = Object.values<any>(w).find((x) => x?.diametro) ?? { diametro: 10 };
    poner("muros", id, { tipo: "muroDosCaras", b: 1000 * W.espesor, dBarra: b.diametro });
  }
  log(`\n## ${basename(f, ".json") === "proyecto" ? basename(join(f, "..")) : basename(f, ".json")} (recubrimiento ${r} mm)`);
  for (const [t, c] of Object.entries(cuenta)) log(`  ${t.padEnd(14)} ${c.map((n, i) => (n ? `${CLASES[i] ? `R ${CLASES[i]}` : "ni R 30"}: ${n}` : "")).filter(Boolean).join("; ")}. La menor, ${peor[t]}`);
  // Acero: Am/V con el contorno a cuatro caras y d/λp para R 30, R 60 y R 90
  const usadas = new Set([...m.pilares, ...(m.vigas ?? []), ...(m.barras ?? [])].flatMap((x: any) => [x.seccion, ...Object.values(x.tramos ?? {})]));
  for (const id of usadas) {
    const s = sec.get(id as string);
    if (!s?.perfil || mat.get(s.material)?.tipo !== "acero") continue;
    const q = s.perfil, tubo = s.serie === "CHS", per = tubo ? Math.PI * q.h : 2 * q.h + 4 * q.b - 2 * q.tw, am = Math.round((per / (100 * q.A)) * 1000);
    log(`  ${String(id).padEnd(12)} Am/V ${am} m⁻¹; d/λp (μfi 0,60–0,70 / 0,40–0,50): ${[30, 60, 90].map((R) => `R ${R} ${[0, 2].map((i) => coeficienteD1(R, am, i)?.toFixed(2) ?? "—").join(" / ")}`).join("; ")} m²K/W; con placa de yeso (λ 0,25), R 60: ${Math.ceil((1000 * 0.25 * (coeficienteD1(60, am, 0) ?? NaN)) / 12.5) * 12.5} mm`);
  }
}
writeFileSync(join(import.meta.dirname, "out_plan.txt"), out.join("\n").trimStart() + "\n");
