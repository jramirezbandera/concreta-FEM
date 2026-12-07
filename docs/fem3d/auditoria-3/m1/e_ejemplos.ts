// Los ejemplos con muros: avisos muro/ajuste, franjas sin estaciones, estaciones no válidas o por campos donde debían ser nodales
import { readFileSync, readdirSync } from "node:fs";
import { nucleo } from "./lib.ts";
import { calcular } from "D:/PROGRAMACION/Concreta FEM/src/motor/calcular.ts";
import { casosValidos } from "D:/PROGRAMACION/Concreta FEM/src/pruebas/comparar.ts";
import { compilar } from "D:/PROGRAMACION/Concreta FEM/src/compilador/compilar.ts";
import { Consultas } from "D:/PROGRAMACION/Concreta FEM/src/compilador/consultas.ts";
await nucleo();
const R = "D:/PROGRAMACION/Concreta FEM/ejemplos/";
const fs = [...readdirSync(R + "app").filter((x) => x.endsWith(".json")).map((x) => R + "app/" + x)];
for (const fichero of fs) {
  const p = JSON.parse(readFileSync(fichero, "utf8"));
  const f = p.modelo;
  if (!f?.muros?.length) continue;
  const op = p.opciones ?? {};
  const c: any = compilar(f, op);
  if (!c.valido) { console.log(fichero, "no compila"); continue; }
  console.log("\n##", fichero.replace(R, ""), "muros:", f.muros.map((m: any) => m.id).join(","));
  console.log("  ajustes:", c.diagnosticos.filter((d: any) => d.codigo === "muro/ajuste").map((d: any) => d.mensaje));
  const res: any = calcular(c.modelo);
  const q = new Consultas(f, c, res.casos, op, res.modal);
  const nc = q.casos.length;
  const unit = [Array.from({ length: (q as any).fisico.casos.length }, (_, i) => (i === 0 ? 1 : 0))];
  for (const m of f.muros) {
    const fr = q.franjasMuro(m.id);
    if (!fr.valido) { console.log("  ", m.id, "franjas no válidas"); continue; }
    let sin = 0, noval = 0, campos = 0, tot = 0;
    const tiposCampos = new Set<string>();
    for (const x of fr.valor) {
      const e = q.franjaMuro(x.id);
      if (!e.valido) { console.log("   franja no válida", x.id); continue; }
      const es = e.valor.estaciones;
      tot += es.length;
      if (!es.length) sin++;
      for (const y of es) { if (!y.valido) noval++; if (y.lado !== 0 && y.metodo === "campos") { campos++; tiposCampos.add(`${x.id}:${y.tipo}@${y.l.toFixed(2)}`); } }
    }
    const pb = q.perfilBaseMuro(m.id);
    console.log(`  ${m.id}: ${fr.valor.length} franjas, ${tot} estaciones, ${sin} franjas sin estaciones, ${noval} no válidas, ${campos} de cara por campos ${[...tiposCampos].slice(0, 6).join(" ")}; base: ${pb.valido ? pb.valor.map((t: any) => (t.valido ? "ok" : "NO")).join(",") : "no"}; base del muro: ${m.base ?? "empotrado"}`);
  }
}
