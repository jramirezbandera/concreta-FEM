/**
 * El juego de planos de un proyecto, a una carpeta: `bun validacion/pl/sacar.ts <proyecto.json> <carpeta> [nombre]`.
 * Los pórticos sólo necesitan la compilación (sus apoyos y sus vanos), así que no se calcula: el armado, el del proyecto.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import { Consultas } from "../../src/compilador/consultas.ts";
import { dxfLaminas } from "../../src/planos/dxf.ts";
import * as ttf from "../../src/planos/fuentes/arimoTtf.ts";
import { juegoPlanos } from "../../src/planos/juego.ts";
import { pdfLaminas } from "../../src/planos/pdf.ts";
import { svgLamina } from "../../src/planos/svg.ts";

const [, , ruta, carpeta, nombre = "planos"] = process.argv;
const p = JSON.parse(readFileSync(ruta!, "utf8"));
const c = compilar(p.modelo, p.opciones);
const consultas = c.valido ? new Consultas(p.modelo, c, new Array(c.modelo.casos.length) as never, p.opciones) : undefined;
const t = [performance.now()];
const j = juegoPlanos(p, consultas ? { consultas } : {});
t.push(performance.now());
const dxf = dxfLaminas(j.laminas, p.planos?.plumas ? { plumas: p.planos.plumas } : {});
t.push(performance.now());
const pdf = pdfLaminas(j.laminas, ttf, p.nombre ?? "");
t.push(performance.now());
const svg = svgLamina(j.laminas[0]!);
t.push(performance.now());
writeFileSync(join(carpeta!, `${nombre}.dxf`), dxf);
writeFileSync(join(carpeta!, `${nombre}.pdf`), pdf);
writeFileSync(join(carpeta!, `${nombre}.svg`), svg);
console.log(nombre, `${j.formato} 1:${j.escala}`, j.laminas.map((l) => `${l.numero} ${l.titulo}`).join(" | "));
console.log("  ms: juego, dxf, pdf, svg", t.slice(1).map((x, i) => Math.round(x - t[i]!)).join(", "), "· KB", [dxf.length, pdf.length, svg.length].map((x) => Math.round(x / 1024)).join(", "));
for (const a of [...j.avisos, ...j.laminas.flatMap((l) => l.avisos.map((x) => `${l.numero}: ${x}`))].slice(0, 25)) console.log("  !", a);
