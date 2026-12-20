// Las combinaciones de los modelos del repositorio y de 400 listas de casos al azar, con un sha256 por lista:
// la misma salida antes y después de R0.   bun docs/fem3d/auditoria-5/combinaciones.ts > salida.txt
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { generarCombinaciones, type CasoCarga } from "../../../src/combinaciones/generador.ts";
import { psiDe, PSI_NOMBRES } from "../../../src/combinaciones/psi.ts";
import { resolverOpciones } from "../../../src/compilador/fisico.ts";
import { fisicoResuelto } from "../../../src/compilador/validar.ts";

function linea(nombre: string, casos: CasoCarga[], opciones = {}) {
  const t = performance.now();
  let texto: string;
  try {
    const c = generarCombinaciones(casos, opciones);
    const n: Record<string, number> = {};
    for (const x of c) n[x.situacion] = (n[x.situacion] ?? 0) + 1;
    const h = createHash("sha256").update(JSON.stringify(c.map((x) => [x.id, x.etiqueta, x.duracion, Array.from(x.factores)]))).digest("hex").slice(0, 16);
    texto = `${c.length} ${h} ${JSON.stringify(n)}`;
  } catch (e) {
    texto = `ERROR ${(e as Error).message}`;
  }
  console.log(`${nombre}: ${casos.length} casos → ${texto}`);
  if (performance.now() - t > 300) console.error(`${nombre}: ${Math.round(performance.now() - t)} ms`);
}

const sismo: CasoCarga[] = (["X", "Y"] as const).flatMap((d) => ["+e", "-e"].map((e): CasoCarga => ({ id: `E${d}${e}`, tipo: "E", direccion: d, familia: `E${d}` })));
const rutas = [
  ...readdirSync("ejemplos/app").filter((f) => f.endsWith(".json")).map((f) => `ejemplos/app/${f}`),
  ...["ejemplos/muestrario", "ejemplos/vivienda", ".claude/skills/fem", "validacion/a2/agente/1022", "validacion/a2/agente/edificio", "validacion/a2/agente/nucleo"].flatMap((d) => [`${d}/proyecto.json`, `${d}/ejemplo.json`]).filter((f) => existsSync(f)),
  ...process.argv.slice(2),
];
for (const r of rutas) {
  const p = JSON.parse(readFileSync(r, "utf8"));
  const f = fisicoResuelto(p.modelo, resolverOpciones(p.opciones ?? {}));
  if (f.casos.some((c) => !c.accion)) continue;
  const casos = f.casos.map((c): CasoCarga => {
    const { psi, inclinacion: _, ...a } = c.accion!;
    return { ...a, ...(psi !== undefined ? { psi: psiDe(psi) } : {}), ...(a.tipo === "Q" && a.familia === undefined && typeof psi === "string" ? { simultaneo: psi } : {}), id: c.id };
  });
  linea(r.split(/[\\/]/).slice(-2).join("/"), f.acciones?.sismo ? [...casos, ...sismo] : casos);
}

let s = 12345;
const azar = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
const uno = <T>(l: readonly T[]): T => l[Math.floor(azar() * l.length)]!;
for (let k = 0; k < 400; k++) {
  const casos: CasoCarga[] = [];
  const n = 1 + Math.floor(azar() * 8);
  for (let i = 0; i < n; i++) {
    const tipo = uno(["G", "Q", "Q", "Q", "S", "W", "T", "A"] as const);
    const c: CasoCarga = { id: `${tipo}${i}`, tipo };
    if (tipo === "G") c.permanente = uno(["peso", "empuje", "agua"] as const);
    if (tipo === "Q" || tipo === "S" || tipo === "W" || tipo === "T") {
      const nombre = uno(PSI_NOMBRES);
      c.psi = psiDe(nombre);
      if (azar() < 0.3) c.familia = `${tipo}-f`;
      else if (tipo === "Q" && azar() < 0.8) c.simultaneo = nombre;
    }
    if (tipo === "W") Object.assign(c, { direccion: uno(["X", "Y"] as const), signo: uno([1, -1] as const) });
    casos.push(c);
  }
  if (azar() < 0.3) casos.push(...sismo);
  if (azar() < 0.5) for (const o of casos.filter((c) => c.tipo === "G" || c.tipo === "Q" || c.tipo === "S").slice(0, 2)) casos.push({ id: `N${o.id}`, tipo: "N", derivadoDe: o.id, direccion: uno(["X", "Y"] as const), ...(azar() < 0.4 ? { signo: uno([1, -1] as const) } : {}) });
  linea(`azar-${k}`, casos, { perfil: uno(["cte", "cype"] as const), incendio: azar() < 0.3 });
}
