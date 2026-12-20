import { readFileSync } from "node:fs";
import { iniciarNucleo } from "./src/nucleo/index.ts";
import { compilar } from "./src/compilador/compilar.ts";
import { calcular } from "./src/motor/calcular.ts";
import { Consultas } from "./src/compilador/consultas.ts";
await iniciarNucleo(readFileSync("src/nucleo/pkg/nucleo_bg.wasm"));

const A = { tipo: "Q", psi: "uso-A" };
const par = familia => [0, 1].map(() => ({ ...A, familia }));
function exigir(r) {
  if (!r.valido) throw Error(JSON.stringify(r.diagnosticos));
  return r;
}
function ensayo(nombre, variables, total = 320) {
  const casos = [{ id: "G", accion: { tipo: "G" } },
    ...variables.map((accion, i) => ({ id: "Q" + i, accion }))];
  const f = {
    plantas: [{ id: "P1", altura: null, diafragma: "ninguno" },
              { id: "C", tipo: "sotano", altura: 3 }],
    materiales: [{ id: "HA", tipo: "hormigon", fck: 25, peso: 0 }],
    secciones: [{ id: "p", material: "HA", forma: "rectangular", b: 0.3, h: 0.4 }],
    pilares: [{ id: "A", x: 0, y: 0, desde: "C", hasta: "P1", seccion: "p" }],
    acciones: { imperfeccion: { aplicar: false } },
    casos,
    cargas: casos.map(({ id }, i) => ({
      tipo: "puntual", id: "h" + i, caso: id, planta: "P1", x: 0, y: 0,
      F: [0, 0, i ? -total / variables.length : -100]
    }))
  };
  const r = exigir(compilar(f));
  const m = exigir(calcular(r.modelo));
  const c = new Consultas(f, r, m.casos, {});
  const N = exigir(c.pilar("A")).valor[0].base.esfuerzos;
  for (const s of ["ELU-PT", "ELS-CP"]) {
    const resp = c.combinacionesGeneradas({ situaciones: [s] });
    if (!resp.valido) { console.log(nombre, s, resp.diagnosticos); continue; }
    const filas = resp.valor.map(x => ({
      kN: x.factores.reduce((v, k, i) => v - k * N[6*i], 0),
      etiqueta: x.etiqueta
    })).sort((a,b) => b.kN - a.kN);
    console.log(nombre, s, filas.length, filas[0]?.kN.toFixed(2), filas[0]?.etiqueta);
  }
}
for (const n of [1, 2, 32]) ensayo("F01-" + n, Array(n).fill(A));
ensayo("F03", [{ tipo: "Q", psi: "uso-G" }, { tipo: "S", psi: "nieve-hasta-1000" }]);
ensayo("F04-control", par("alternativas"));
ensayo("F04", par("=alternativas"));
ensayo("F05-control", [A, A], 200);
ensayo("F05", [A, { tipo: "Q", psi: { psi0: 0.7, psi1: 0.5, psi2: 0.3 } }], 200);