/**
 * Fase PL (`docs/fem3d/planos.md` §2): cuántas láminas salen de un proyecto y si caben, antes de
 * escribir nada: las plantas por formato y escala, los pórticos colocados en láminas y los grupos de
 * pilares iguales del cuadro.
 *
 *   bun validacion/pl/medir.ts <proyecto.json> [...] > validacion/pl/out_medir.txt
 *
 * Es una estimación: el alto de cada pórtico sale de las filas de su despiece con las medidas de papel
 * de aquí abajo, y la colocación es por estantes (los más altos primero).
 */
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { Proyecto } from "../../src/agente/proyecto.ts";
import { compilar } from "../../src/compilador/compilar.ts";
import { Consultas } from "../../src/compilador/consultas.ts";
import { despiecePortico, filasBarras } from "../../src/comprobaciones/despieceVigas.ts";
import { armadoPropuesto, comprobarPilares } from "../../src/comprobaciones/pilares.ts";
import { datosDespiece, porticosDe } from "../../src/comprobaciones/porticos.ts";
import { armadoPropuestoVigas, comprobarVigas } from "../../src/comprobaciones/vigas.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";

/** Lo que queda para dibujar en cada formato, mm: el papel menos márgenes, cajetín y franja de cuadros. */
const FORMATOS = { A3: [380, 205], A2: [555, 300], A1: [800, 470] } as const;
/** Lo mismo con los cuadros generales en su propia lámina: el cajetín, en una esquina que las plantas no tapan. */
const SIN_FRANJA = { A3: [380, 270], A2: [555, 385], A1: [800, 555] } as const;
/** Alto de papel de lo que no depende del canto: título, secciones, luces, cortes de pilar y cercos, mm. */
const FIJO = 52;
const FILA = 5;
const HUECO = 10;

const RAIZ = join(import.meta.dirname, "..", "..");
await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));

/** Láminas que ocupan unos rectángulos (mm) en una zona, por estantes; los que no caben a lo ancho, aparte. */
function laminas(rs: [number, number][], [W, H]: readonly [number, number]): { n: number; noCaben: number; llena: number } {
  const caben = rs.filter((r) => r[0] <= W && r[1] <= H).sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const hojas: { y: number; estantes: { x: number; h: number }[] }[] = [];
  for (const [w, h] of caben) {
    let puesto = false;
    for (const l of hojas) {
      const e = l.estantes.find((x) => x.h >= h && x.x + w <= W);
      if (e) e.x += w + HUECO;
      else if (l.y + h <= H) {
        l.estantes.push({ x: w + HUECO, h });
        l.y += h + HUECO;
      } else continue;
      puesto = true;
      break;
    }
    if (!puesto) hojas.push({ y: h + HUECO, estantes: [{ x: w + HUECO, h }] });
  }
  const area = caben.reduce((s, r) => s + r[0] * r[1], 0);
  return { n: hojas.length, noCaben: rs.length - caben.length, llena: hojas.length ? area / (hojas.length * W * H) : 0 };
}

for (const ruta of process.argv.slice(2)) {
  const p = JSON.parse(readFileSync(ruta, "utf8")) as Proyecto;
  const f = p.modelo;
  const c = compilar(f);
  if (!c.valido) throw new Error("no compila");
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error("no calcula");
  const q = new Consultas(f, c, r.casos, {}, r.modal);
  console.log(`== ${basename(ruta)}: ${f.plantas.length} plantas, ${f.pilares?.length ?? 0} pilares, ${f.vigas?.length ?? 0} vigas, ${f.losas?.length ?? 0} losas, ${f.panos?.length ?? 0} paños, ${f.muros?.length ?? 0} muros`);

  const ps = [...(f.pilares ?? []).map((x) => [x.x, x.y]), ...(f.losas ?? []).flatMap((l) => l.contorno), ...(f.vigas ?? []).flatMap((v) => v.puntos)] as [number, number][];
  const [w, h] = [0, 1].map((k) => Math.max(...ps.map((x) => x[k]!)) - Math.min(...ps.map((x) => x[k]!))) as [number, number];
  const m = 4; // ejes, burbujas y cotas alrededor, m a 1:50
  const cabe = (fs: Record<string, readonly [number, number]>) =>
    Object.entries(fs).map(([n, [W, H]]) => {
      const e = [50, 75, 100, 150, 200].find((s) => { const [a, b] = [(w * 1000) / s + m * 20, (h * 1000) / s + m * 20]; return (a <= W && b <= H) || (b <= W && a <= H); });
      return `${n} 1:${e ?? "—"}`;
    }).join(", ");
  console.log(`  planta de ${w.toFixed(1)} × ${h.toFixed(1)} m: la mayor escala que cabe, ${cabe(FORMATOS)}; sin la franja de cuadros, ${cabe(SIN_FRANJA)}`);

  const rv = comprobarVigas(q, undefined, p.obra?.armado, { proponer: true });
  if (rv.valido) {
    const vigas = armadoPropuestoVigas(rv.valor, p.armado?.vigas as never);
    const por = porticosDe(q);
    const medidas = por.map((x) => {
      const d = despiecePortico(x, Object.fromEntries(x.vanos.map((v) => [v.clave, vigas[v.viga]?.[v.vano]])), datosDespiece(x, p.obra?.armado));
      const filas = new Set(filasBarras(d.barras, 0).values()).size + 2;
      return { L: x.x[1] - x.x[0], canto: Math.max(...x.vanos.map((v) => v.geometria?.h ?? v.canto ?? 300)) / 1000, filas };
    });
    const firma = new Set(por.map((x) => JSON.stringify([x.vanos.map((v) => [v.seccion, Math.round((v.hasta - v.desde) * 100), (v.invertida ? [...(vigas[v.viga] ?? [])].reverse() : vigas[v.viga] ?? [])[v.vano]])])));
    console.log(`  ${por.length} pórticos (${firma.size} distintos), el mayor de ${Math.max(...medidas.map((x) => x.L)).toFixed(1)} m; más de 25 m: ${medidas.filter((x) => x.L > 25).length}`);
    for (const s of [50, 100]) console.log(`    a 1:${s}: ${Object.entries(FORMATOS).map(([n, z]) => { const l = laminas(medidas.map((x) => [(x.L * 1000) / s, FIJO + (x.canto * 1000) / s + x.filas * FILA]), z); return `${n} ${l.n} láminas (${Math.round(l.llena * 100)} % lleno${l.noCaben ? `, ${l.noCaben} no caben` : ""})`; }).join("; ")}`);
  } else console.log("  vigas: no se proponen");

  const rp = comprobarPilares(q, undefined, p.obra?.armado, { proponer: true });
  if (rp.valido) {
    const a = armadoPropuesto(rp.valor, p.armado?.pilares as never) as Record<string, unknown>;
    const g = new Set((f.pilares ?? []).map((x) => JSON.stringify([x.seccion, x.base ?? null, x.desde ?? null, x.hasta ?? null, x.tramos ?? null, a[x.id] ?? null])));
    console.log(`  cuadro de pilares: ${f.pilares?.length ?? 0} pilares en ${g.size} grupos iguales`);
  }
}
