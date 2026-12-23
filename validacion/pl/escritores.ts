/** Una lámina de prueba con todo lo que saben los escritores: `bun validacion/pl/escritores.ts <carpeta>`. */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { dxfLaminas } from "../../src/planos/dxf.ts";
import * as ttf from "../../src/planos/fuentes/arimoTtf.ts";
import { pdfLaminas } from "../../src/planos/pdf.ts";
import { svgLamina } from "../../src/planos/svg.ts";
import { laminasPrueba } from "../../src/planos/prueba.ts";

const d = process.argv[2]!;
const ls = laminasPrueba();
writeFileSync(join(d, "escritores.dxf"), dxfLaminas(ls));
writeFileSync(join(d, "escritores-sueltos.dxf"), dxfLaminas(ls, { sueltos: true }));
writeFileSync(join(d, "escritores.pdf"), pdfLaminas(ls, ttf, "Prueba γ"));
writeFileSync(join(d, "escritores.svg"), svgLamina(ls[0]!));
