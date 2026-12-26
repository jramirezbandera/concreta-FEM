/**
 * Auditoría 5, R3 (`docs/fem3d/auditoria-5.md` §11): la armadura de punzonamiento que se propone en los
 * ejemplos de la app, con la disposición de sus cercos (separación tangencial y sección mínima de rama).
 *
 *   bun validacion/au5/punzonamiento.ts [raíz del repositorio] [proyecto.json …]
 *
 * Con otra raíz (un árbol de trabajo en el commit de antes) mide con su código: lo de antes. De cada
 * unión que lleva cercos o no cumple: lo propuesto, los perímetros, la peor separación tangencial
 * frente a su límite (calculada aquí, también para el código de antes, que no la comprobaba) y si
 * cumple. Al final, cuántas uniones cargan una cara sólo por el sismo (F09).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const RAIZ = process.argv[2] && !process.argv[2].endsWith(".json") ? process.argv[2] : join(import.meta.dirname, "..", "..");
const I = (p: string) => import(pathToFileURL(join(RAIZ, "src", p)).href);
const { iniciarNucleo } = await I("nucleo/index.ts");
const { compilar } = await I("compilador/compilar.ts");
const { calcular } = await I("motor/calcular.ts");
const { Consultas } = await I("compilador/consultas.ts");
const { comprobarLosas, armadoPropuestoLosas } = await I("comprobaciones/losas.ts");
const { comprobarPunzonamientos } = await I("comprobaciones/punzonamiento.ts");
const { demandasPunzonamiento } = await I("comprobaciones/demandas/punzonamiento.ts");
const { perimetroADistancia } = await I("comprobaciones/concreta/lib/calculations/punchingGeometria.ts");
const { geometria } = await I("comprobaciones/comprobar/punzonamiento.ts");
const { modeloCalculo } = await I("agente/cimentacionCalculo.ts");
await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));

const ok = <T>(r: { valido: boolean; valor?: T; diagnosticos?: unknown }): T => {
  if (!r.valido) throw new Error(JSON.stringify((r.diagnosticos as { severidad: string }[]).filter((d) => d.severidad === "error")).slice(0, 600));
  return r.valor as T;
};
const vale = (r: any) => {
  if (!r.valido) throw new Error(JSON.stringify(r.diagnosticos).slice(0, 400));
  return r;
};
const lados = { interior: 4, borde: 3, esquina: 2 } as Record<string, number>;
const ficheros = process.argv.slice(2).filter((a) => a.endsWith(".json"));
const proyectos = ficheros.length ? ficheros : ["1022", "edificio", "ejemplo", "muestrario", "nucleo", "vivienda", "viviendas"].map((n) => join(import.meta.dirname, "..", "..", "validacion", "ejemplos", "app", `${n}.json`));
for (const ruta of proyectos) {
  const p = JSON.parse(readFileSync(ruta, "utf8"));
  const datos = p.obra?.armado;
  // Con las zapatas en el cálculo, el modelo que se calcula (como la CLI)
  const mc = modeloCalculo(p);
  if (mc.cimentacion) p.modelo = mc.modelo;
  const c = vale(compilar(p.modelo, p.opciones ?? {}));
  const m = vale(calcular(c.modelo));
  const q = new Consultas(p.modelo, c, m.casos, p.opciones ?? {}, m.modal);
  const losas = armadoPropuestoLosas(ok<any>(comprobarLosas(q, undefined, datos, { proponer: true })), undefined);
  const r = ok<any>(comprobarPunzonamientos(q, losas, undefined, datos, { proponer: true, filas: true }));
  const D = ok<any>(demandasPunzonamiento(q)).demandas;
  // F09: uniones con alguna combinación que carga la cara contraria a la de su parte estática
  const ambas = D.filter((d: any) => d.combos.some((x: any) => Math.abs(x.Fz) < x.aFz - 1)).length;
  const conCercos = r.pilares.filter((x: any) => x.armadura);
  console.log(`\n## ${ruta.split(/[\\/]/).pop()}: ${r.pilares.length} uniones, ${r.pilares.filter((x: any) => x.cumple).length} cumplen, ${conCercos.length} con cercos; con una cara cargada sólo por el sismo: ${ambas}`);
  for (const x of r.pilares) {
    if (!x.armadura && x.cumple) continue;
    let st = "";
    if (x.armadura && x.perimetros) {
      // La peor separación tangencial, calculada aquí (el código de antes no la comprobaba)
      const d = D.find((y: any) => y.pilar === x.pilar && y.planta === x.planta);
      const area = x.cara === "superior" ? (d.areas.inferior ?? d.areas.superior) : (d.areas.superior ?? d.areas.inferior);
      const g = geometria(d, area, x.d / 1000);
      const n = lados[x.posicion]! * x.armadura.ramas;
      let peor = 0;
      let donde = "";
      for (let i = 0; i < x.perimetros; i++) {
        const r = 0.5 * x.d + i * x.armadura.separacion;
        const lim = r <= 2 * x.d + 1e-9 ? 1.5 * x.d : 2 * x.d;
        const s = perimetroADistancia({ cx: g.cx, cy: g.cy, circular: g.circular, position: g.posicion }, r) / n;
        if (s / lim > peor) [peor, donde] = [s / lim, `st ${s.toFixed(0)} ≤ ${lim.toFixed(0)} mm a r = ${r.toFixed(0)}`];
      }
      st = ` · ${n} ramas, ${x.perimetros} perímetros; ${donde} (${peor.toFixed(2)})`;
    }
    const manda = x.manda ? ` manda ${x.manda.id} ${x.manda.aprovechamiento?.toFixed?.(3) ?? x.manda.aprovechamiento}` : "";
    console.log(`  ${x.pilar}/${x.planta} ${x.posicion ?? "-"} ${x.texto ?? "sin cercos"} ${x.cumple ? "cumple" : "NO CUMPLE"}${manda}${st}${x.pendientes?.length ? ` · ${x.pendientes.map((p: any) => p.motivo).join("; ")}` : ""}`);
  }
}
