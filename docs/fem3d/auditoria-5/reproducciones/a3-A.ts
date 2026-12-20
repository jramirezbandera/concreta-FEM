import { readFileSync } from "node:fs";
import { iniciarNucleo } from "./src/nucleo/index.ts";
import { compilar } from "./src/compilador/compilar.ts";
import { calcular } from "./src/motor/calcular.ts";
import { Consultas } from "./src/compilador/consultas.ts";
await iniciarNucleo(readFileSync("src/nucleo/pkg/nucleo_bg.wasm"));

function ok(r) { if (!r.valido) throw Error(JSON.stringify(r.diagnosticos)); return r; }
function pilar(casos, cargas) {
  const f = {
    plantas: [{ id: "P1", altura: null, diafragma: "ninguno" },
              { id: "C", tipo: "sotano", altura: 3 }],
    materiales: [{ id: "HA", tipo: "hormigon", fck: 25, peso: 0 }],
    secciones: [{ id: "p", material: "HA", forma: "rectangular", b: 0.3, h: 0.4 }],
    pilares: [{ id: "A", x: 0, y: 0, desde: "C", hasta: "P1", seccion: "p" }],
    acciones: { imperfeccion: { aplicar: false } },
    casos,
    cargas: cargas.map(([caso,x,z,planta="P1",my=0,y=0],i) =>
      ({ tipo:"puntual", id:"h"+i, caso, planta, x:0, y:0, F:[x,y,z], M:[0,0,my] }))
  };
  const r = ok(compilar(f));
  const m = ok(calcular(r.modelo));
  const c = new Consultas(f, r, m.casos, {});
  return {r, m, c};
}
import {comprobarPilares,armadoPropuesto} from "./src/comprobaciones/pilares.ts";
import {demandasPilar} from "./src/comprobaciones/demandas/pilares.ts";
import {demandasZapata} from "./src/comprobaciones/demandas/zapatas.ts";
import {proponerZapata} from "./src/comprobaciones/armar/zapatas.ts";
import {datosZapata} from "./src/comprobaciones/comprobar/zapatas.ts";
for(const T of [0,100,300]) {
 const {r,c}=pilar([{id:"G",accion:{tipo:"G"}}],[["G",0,-300,"P1",T]]);
 const t=ok(demandasPilar(c,"A")).valor.tramos[0];
 const p=ok(comprobarPilares(c,undefined,undefined,{proponer:true,filas:true}));
 const a=armadoPropuesto(p.valor);
 const q=ok(comprobarPilares(c,a,undefined,{filas:true}));
 const v=q.valor.pilares[0].tramos[0];
 console.log(T,t.base.demandas[0].esfuerzos,JSON.stringify(a),v.cumple,v.aprovechamiento,v.pendientes,
 v.filas.filter(x=>x.id.includes('torsion')),[...r.diagnosticos,...p.diagnosticos,...q.diagnosticos].map(x=>x.codigo));
 const dz=ok(demandasZapata(c,"A"));
 const z=proponerZapata(dz.valor,undefined,datosZapata(25,undefined,{tensionAdmisible:250,rozamiento:0.5,tierras:0}));
 console.log(ok(c.reacciones("A")).valor.resultante,dz.valor.porCaso(0.5),z.comprobacion.cumple,
 JSON.stringify(z.zapata),z.comprobacion.pendientes,dz.diagnosticos);
}