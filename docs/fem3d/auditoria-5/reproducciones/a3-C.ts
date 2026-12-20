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
  f.cargas.push({id:"lin",caso:"Q",tipo:"pilar",pilar:"A",ejes:"global",q:[0,0,1800],qb:[0,0,-1800]});
  const r = ok(compilar(f));
  const m = ok(calcular(r.modelo));
  const c = new Consultas(f, r, m.casos, {});
  return {r, m, c};
}
import {comprobarPilares,armadoPropuesto} from "./src/comprobaciones/pilares.ts";
import {demandasPilar} from "./src/comprobaciones/demandas/pilares.ts";
import {comprobarTramo} from "./src/comprobaciones/comprobar/pilares.ts";
import {armadoPilar} from "./src/comprobaciones/armado.ts";
const {c}=pilar([{id:"G",accion:{tipo:"G"}},{id:"Q",accion:{tipo:"Q",psi:"uso-A"}}],[["G",0,-300]]);
const t=ok(demandasPilar(c,"A")).valor.tramos[0];
const p=ok(comprobarPilares(c,undefined,undefined,{proponer:true,filas:true}));
const a=armadoPropuesto(p.valor).A.P1;
console.log(JSON.stringify(a),p.valor.resumen,[t.base,t.centro,t.cabeza].map(e=>e.demandas.map(x=>x.esfuerzos[0])));
for(const rev of [false,true]) {
 const u=structuredClone(t);
 if(rev) for(const e of [u.base,u.centro,u.cabeza]) e.demandas.reverse();
 const x=comprobarTramo(u,armadoPilar(a));
 console.log(rev,x.cumple,x.pendientes,x.filas.filter(f=>f.estado==="fail").map(f=>[f.id,f.extremo,f.aprovechamiento]));
}